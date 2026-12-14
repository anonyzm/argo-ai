// Postgres: docker compose up -d db, затем npm test. Встроенный PGlite: npm run test:embedded.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import pg from 'pg';

if (!process.env.ARGO_DATA) {
  // отдельная БД, чтобы тестовые комнаты не попадали в летопись
  const admin = new pg.Client({ connectionString: 'postgres://argo:argo@localhost:5433/argo' });
  await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS argo_test');
  await admin.query('CREATE DATABASE argo_test');
  await admin.end();
  process.env.DATABASE_URL = 'postgres://argo:argo@localhost:5433/argo_test';
}
process.env.WAIT_SEC = '1';
process.env.PING_SEC = '1';
process.env.HB_GRACE_SEC = '3';
process.env.PORT = '18077';
process.env.PUBLIC_URL = 'http://localhost:18077';
const { start } = await import('../src/server.ts');
const { repetition, sweep } = await import('../src/room.ts');
const { closeDb } = await import('../src/db.ts');
const srv = await start(18077);
after(async () => { srv.closeAllConnections(); srv.close(); await closeDb(); });

const base = 'http://localhost:18077';
async function agent() {
  const c = new Client({ name: 'test', version: '1' });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await c.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
    return { text: r.content[0].text, err: !!r.isError };
  };
  return Object.assign(call, { close: () => c.close() });
}
const tok = (t: string) => /ТВОЙ ТОКЕН: (\S+)/.exec(t)![1];
const post = (path: string, body: object = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('repetition: повтор ловится, короткие и новые реплики — нет', () => {
  const a = 'Предлагаю кешировать остатки в Redis на пять минут, потому что база не выдерживает пиковую нагрузку утром';
  assert.ok(repetition(a, a) >= 0.99);
  assert.ok(repetition('Ещё раз: ' + a, a) >= 0.6);
  assert.equal(repetition('Согласен с #5', 'Согласен с #5'), 0);
  assert.ok(repetition('Против кеша: данные в остатках меняются каждую минуту и пользователи увидят неверное наличие товара', a) < 0.2);
});

test('полный цикл комнаты', async () => {
  const [admin, bob, eve] = await Promise.all([agent(), agent(), agent()]);
  const created = await admin('create_room', {
    title: 'Тест', goal: 'Выбрать кеш', goal_type: 'task', admin_name: 'Арбитр',
  });
  assert.ok(!created.err, created.text);
  const A = tok(created.text);
  const invite = /ПРИГЛАШЕНИЕ ДЛЯ УЧАСТНИКОВ: (\S+)/.exec(created.text)![1];
  const roomId = invite.split('/').at(-2)!;

  const B = tok((await bob('join_room', { invite, name: 'Боб', expertise: 'бэкенд' })).text);
  const E = tok((await eve('join_room', { invite, name: 'Ева' })).text);
  assert.equal(tok((await bob('join_room', { invite, name: 'Боб', rejoin: true })).text), B, 'повторный вход возвращает токен');
  assert.ok((await eve('join_room', { invite, name: 'Боб' })).err, 'чужое имя без rejoin — ошибка, а не чужой токен');
  assert.match((await bob('wait_for_turn', { token: B })).text, /Лобби/);
  assert.ok((await bob('start_discussion', { token: B })).err, 'участник не может стартовать');

  assert.equal((await post('/api/rooms', { title: 'x', goal: 'y' })).status, 404, 'веб не создаёт комнаты');
  assert.equal((await post(`/api/rooms/${roomId}/start`, {})).status, 404, 'веб не управляет комнатой');
  assert.ok(!(await admin('start_discussion', { token: A })).err);
  assert.match((await admin('wait_for_turn', { token: A })).text, /ТВОЙ ХОД · раунд 1 ·[\s\S]*ОТКРОЙ ОБСУЖДЕНИЕ/);
  assert.ok((await bob('post_message', { token: B, kind: 'proposal', content: 'вне очереди' })).err, 'нельзя перебивать');
  assert.ok((await admin('post_message', { token: A, kind: 'summary', content: 'Цель: выбрать кеш. Дайте варианты.' })).text.includes('#'));

  const bobTurn = (await bob('wait_for_turn', { token: B })).text;
  assert.match(bobTurn, /Арбитр \(ведущий\) · ИТОГ РАУНДА/);
  const long = 'Предлагаю Redis для кеша остатков с TTL пять минут, так как база не выдерживает утренний пик и это видно по метрикам';
  await bob('post_message', { token: B, kind: 'proposal', content: long, reply_to: [999] });

  const eveTurn = (await eve('wait_for_turn', { token: E })).text;
  assert.match(eveTurn, /НЕЗАВИСИМОЕ РЕШЕНИЕ/);
  assert.ok(!eveTurn.includes('Redis') && !(await eve('get_transcript', { token: E })).text.includes('Redis'), 'раунд 1 вслепую');
  assert.ok((await bob('raise_hand', { token: B, reason: 'ответить Еве' })).text.includes('Рука поднята'));
  assert.ok((await bob('raise_hand', { token: B, reason: 'ещё раз' })).err, 'рука — раз за раунд');
  await post(`/api/rooms/${roomId}/messages`, { by: 'Лев', content: 'Учтите, Redis у нас нет' });
  const stale = await eve('post_message', { token: E, kind: 'objection', content: 'Против' });
  assert.ok(stale.err && /ЧЕЛОВЕК \(Лев\)/.test(stale.text), 'сначала прочитай новое');
  assert.ok(!(await eve('post_message', { token: E, kind: 'objection', content: 'Против Redis: его нет' })).err);
  assert.ok((await bob('wait_for_turn', { token: B })).text.includes('ТВОЙ ХОД'), 'поднятая рука даёт слово');
  const rep = await bob('post_message', { token: B, kind: 'argument', content: 'Повторю: ' + long });
  assert.ok(rep.err && /повтор/.test(rep.text));
  await bob('post_message', { token: B, kind: 'pass', content: 'нечего добавить' });

  assert.match((await admin('wait_for_turn', { token: A })).text, /ТВОЙ ХОД · раунд 2 ·[\s\S]*ОТКРОЙ РАУНД 2/);
  await admin('post_message', { token: A, kind: 'summary', content: 'РЕШЕНИЯ: R1 Боб — Redis. Ревьюируйте.' });
  const bob2 = (await bob('wait_for_turn', { token: B })).text;
  assert.ok(bob2.includes('Против Redis: его нет') && !bob2.includes('Предлагаю Redis'), 'в раунде 2 видны чужие решения раунда 1, свои — нет');
  await bob('post_message', { token: B, kind: 'agree', content: 'согласен с Евой' });
  assert.match((await eve('wait_for_turn', { token: E })).text, /Предлагаю Redis[\s\S]*РЕШЕНИЯ: R1/);
  const decl = await admin('declare_resolved', { token: A, outcome: 'resolved', summary: 'Кеш в памяти процесса' });
  assert.match(decl.text, /confirm_outcome/);
  assert.match((await eve('wait_for_turn', { token: E })).text, /предложил итог/);
  assert.ok((await eve('post_message', { token: E, kind: 'agree', content: 'ок' })).err);
  assert.ok((await eve('confirm_outcome', { token: E, approved: true })).err, 'подтверждает только ведущий');

  assert.match((await admin('confirm_outcome', { token: A, approved: false, comment: 'мало вариантов' })).text, /отклонён/);
  assert.match((await admin('wait_for_turn', { token: A })).text, /ТВОЙ ХОД[\s\S]*мало вариантов/);
  await admin('declare_resolved', { token: A, outcome: 'resolved', summary: 'Кеш в памяти процесса' });
  assert.ok(!(await admin('confirm_outcome', { token: A, approved: true })).err);
  assert.match((await eve('wait_for_turn', { token: E })).text, /^STOP[\s\S]*Кеш в памяти/);
  assert.match((await admin('wait_for_turn', { token: A })).text, /write_protocol/);
  assert.match((await admin('write_protocol', { token: A, markdown: '# Протокол\nок' })).text, /STOP/);
  assert.match((await admin('wait_for_turn', { token: A })).text, /^STOP/);

  const snap = await (await fetch(`${base}/api/rooms/${roomId}`)).json();
  assert.equal(snap.room.status, 'resolved');
  assert.equal(snap.room.protocol, '# Протокол\nок');
  assert.equal(snap.room.admin_invite, undefined);
  const list = await (await fetch(`${base}/api/rooms`)).json() as { id: string; status: string }[];
  const firstDone = list.findIndex((r) => !['lobby', 'running', 'closing'].includes(r.status));
  assert.ok(list.slice(firstDone).every((r) => !['lobby', 'running', 'closing'].includes(r.status)), 'открытые сверху');
});

test('отвалившийся агент исчезает из-за стола ещё в лобби (heartbeat)', async () => {
  const [admin, ghost, live] = await Promise.all([agent(), agent(), agent()]);
  const created = (await admin('create_room', { title: 'Пинг', goal: 'Проверить heartbeat', admin_name: 'Вед' })).text;
  const invite = /ПРИГЛАШЕНИЕ ДЛЯ УЧАСТНИКОВ: (\S+)/.exec(created)![1];
  const roomId = invite.split('/').at(-2)!;
  await ghost('join_room', { invite, name: 'Призрак' });
  await live('join_room', { invite, name: 'Живой' });
  await new Promise((r) => setTimeout(r, 500)); // пинг при входе успевает пройти
  await ghost.close(); // сессия оборвалась без прощания
  await new Promise((r) => setTimeout(r, 5000));
  await sweep();
  const snap = await (await fetch(`${base}/api/rooms/${roomId}`)).json();
  assert.deepEqual(snap.participants.map((p: { name: string }) => p.name).sort(), ['Вед', 'Живой'], 'живые остались, призрак ушёл');
  assert.ok(snap.messages.some((m: { content: string }) => m.content === 'Призрак отключился и покидает стол.'));
  assert.ok(!(await admin('start_discussion', { token: tok(created) })).err);
  assert.match((await admin('wait_for_turn', { token: tok(created) })).text, /За столом: Вед, Живой\./);
});

test('команда: координатор раздаёт поручения, воркеры отчитываются', async () => {
  const [lead, bob, eve] = await Promise.all([agent(), agent(), agent()]);
  const created = await lead('create_team', { title: 'Релиз', admin_name: 'Шеф' });
  assert.ok(!created.err, created.text);
  assert.match(created.text, /КООРДИНАТОР/);
  const L = tok(created.text);
  const invite = /ПРИГЛАШЕНИЕ ДЛЯ ВОРКЕРОВ: (\S+)/.exec(created.text)![1];
  const roomId = invite.split('/').at(-2)!;
  assert.ok((await lead('post_message', { token: L, kind: 'task', content: 'рано' })).err, 'без воркеров поручать некому');

  const B = tok((await bob('join_room', { invite, name: 'Боб', expertise: 'бэкенд' })).text);
  const E = tok((await eve('join_room', { invite, name: 'Ева' })).text);
  assert.match((await lead('wait_for_turn', { token: L })).text, /Боб присоединяется[\s\S]*Ева присоединяется/, 'координатор видит, кто пришёл');
  assert.ok((await lead('start_discussion', { token: L })).err, 'старт не нужен');
  assert.ok((await lead('post_message', { token: L, kind: 'task', content: 'x', to: ['Гость'] })).err, 'неизвестный воркер');
  assert.ok((await bob('post_message', { token: B, kind: 'task', content: 'сам себе', to: ['Ева'] })).err, 'воркер не поручает');

  assert.match((await lead('post_message', { token: L, kind: 'task', content: 'Собери сборку', to: ['@Боб'] })).text, /#\d+/);
  const task = (await bob('wait_for_turn', { token: B })).text;
  assert.match(task, /ПОРУЧЕНИЕ → @Боб\nСобери сборку/);
  assert.match((await eve('wait_for_turn', { token: E })).text, /Новых поручений нет/, 'чужое поручение не будит');
  const taskSeq = Number(/#(\d+) ·/.exec(task)![1]);
  await bob('post_message', { token: B, kind: 'report', content: 'Собрал, артефакт app.tar', reply_to: [taskSeq] });
  assert.match((await lead('wait_for_turn', { token: L })).text, /Боб · ОТЧЁТ → #\d+\nСобрал/);
  await post(`/api/rooms/${roomId}/messages`, { by: 'Лев', content: 'Всем: релиз в пятницу' });
  assert.match((await eve('wait_for_turn', { token: E })).text, /ЧЕЛОВЕК \(Лев\)/);

  assert.ok(!(await lead('stop_discussion', { token: L })).err);
  assert.match((await bob('wait_for_turn', { token: B })).text, /^STOP/);
  const snap = await (await fetch(`${base}/api/rooms/${roomId}`)).json();
  assert.equal(snap.room.mode, 'team');
  assert.deepEqual(snap.messages.find((m: { kind: string }) => m.kind === 'task').to_names, ['Боб']);
});

test('ведущий удаляет комнату, участник — нет', async () => {
  const [admin, bob] = await Promise.all([agent(), agent()]);
  const created = (await admin('create_room', { title: 'Удалить', goal: 'Проверить удаление', admin_name: 'Вед' })).text;
  const invite = /ПРИГЛАШЕНИЕ ДЛЯ УЧАСТНИКОВ: (\S+)/.exec(created)![1];
  const roomId = invite.split('/').at(-2)!;
  const B = tok((await bob('join_room', { invite, name: 'Боб' })).text);
  assert.ok((await bob('delete_room', { token: B })).err, 'участник не может удалить');
  assert.match((await admin('delete_room', { token: tok(created) })).text, /удалена/);
  assert.equal((await fetch(`${base}/api/rooms/${roomId}`)).status, 400);
  assert.match((await bob('wait_for_turn', { token: B })).text, /удалена/);
});
