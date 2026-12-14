import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type pg from 'pg';
import { pool, bus, notify, tx } from './db.ts';
import {
  ADMIN_KINDS, ADMIN_RULES, GOAL_TYPES, KINDS, MEMBER_KINDS, MEMBER_RULES, PROTOCOL_TEMPLATE,
  REMINDER_COORDINATOR, REMINDER_MEMBER, REMINDER_SOLVE, REMINDER_WORKER, STOP_MEMBER,
  TEAM_ADMIN_KINDS, TEAM_ADMIN_RULES, TEAM_MEMBER_KINDS, TEAM_MEMBER_RULES, adminTurnHint, roomBrief, teamBrief,
} from './prompts.ts';

const env = (k: string, d: number) => Number(process.env[k] ?? d);
export const PUBLIC_URL = (process.env.PUBLIC_URL ?? 'http://localhost:8077').replace(/\/$/, '');
const WAIT_SEC = env('WAIT_SEC', 50); // держим long-poll меньше типичного таймаута MCP-клиента (60с)
const TURN_TIMEOUT_SEC = env('TURN_TIMEOUT_SEC', 900);
const GONE_SEC = env('GONE_SEC', 600); // не вызывает wait_for_turn дольше (вне своего хода) — снимаем со стола
const PICKUP_SEC = env('PICKUP_SEC', 600); // столько ждём, что агент заберёт свой ход
const HB_GRACE_SEC = env('HB_GRACE_SEC', 45); // нет ни пинга, ни вызовов дольше — соединение потеряно
const MAX_LEN = env('MAX_MESSAGE_LEN', 6000); // в раунде 1 публикуют полное решение
const REPEAT_THRESHOLD = 0.6;
const REVISION_THRESHOLD = 0.95; // исправленная версия решения во многом совпадает с прежней — ловим только копию

export const OPEN = ['lobby', 'running', 'closing'];
const FINISHED = ['resolved', 'unresolved', 'stopped'];
const STATUS_RU: Record<string, string> = {
  lobby: 'сбор участников', running: 'идёт обсуждение', closing: 'ждёт подтверждения итога',
  resolved: 'решено', unresolved: 'не решено', stopped: 'остановлено человеком',
};
const statusRu = (r: { mode: string; status: string }) =>
  r.mode === 'team' ? ({ running: 'команда работает', stopped: 'работа завершена' }[r.status] ?? STATUS_RU[r.status]) : STATUS_RU[r.status];

type Room = {
  id: string; mode: string; title: string; goal: string; goal_type: string; context: string; done_criteria: string;
  require_confirmation: boolean; status: string; round: number; turn_id: number | null;
  queue: number[]; turn_started_at: Date | null; outcome: string | null; protocol: string | null;
  admin_invite: string; member_invite: string; created_at: Date; finished_at: Date | null;
};
type Participant = {
  id: number; room_id: string; name: string; role: string; expertise: string; token: string;
  last_seen: Date; last_read: number; hand_round: number; left_at: Date | null; hb_at: Date | null;
};
type Message = {
  seq: number; author_id: number | null; author_kind: string; author_name: string; author_role: string | null;
  kind: string; content: string; reply_to: number[]; to_names: string[]; round: number; created_at: Date;
};

export class ArgoError extends Error {}
const fail = (msg: string): never => { throw new ArgoError(msg); };
const key = () => randomBytes(9).toString('base64url');

export const roomUrl = (id: string) => `${PUBLIC_URL}/room.html?id=${id}`;
export const inviteUrl = (id: string, invite: string) => `${PUBLIC_URL}/join/${id}/${invite}`;

export const RoomInput = z.object({
  title: z.string().trim().min(1).max(200).describe('Короткое название комнаты'),
  goal: z.string().trim().min(1).max(4000).describe('Цель обсуждения: что должно получиться на выходе'),
  goal_type: z.enum(Object.keys(GOAL_TYPES) as [keyof typeof GOAL_TYPES]).default('other')
    .describe('task — решение задачи, incident — разбор инцидента, design — проектирование процесса, other — прочее'),
  context: z.string().max(20000).default('').describe('Вводные: факты, ссылки, ограничения'),
  done_criteria: z.string().max(4000).default('').describe('По каким признакам цель считается достигнутой'),
  require_confirmation: z.boolean().default(true).describe('Итог ведущего подтверждает человек — через ведущего (confirm_outcome)'),
});
export type RoomInput = z.infer<typeof RoomInput>;

// ---------- анти-повтор ----------

function shingles(text: string) {
  const w = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const s = new Set<string>();
  for (let i = 0; i + 2 < w.length; i++) s.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return s;
}

/** Доля трёхсловных фрагментов новой реплики, уже встречавшихся в старой. */
export function repetition(fresh: string, old: string) {
  const a = shingles(fresh);
  if (a.size < 8) return 0; // короткие реплики («согласен с #5») не судим
  const b = shingles(old);
  let hit = 0;
  for (const x of a) if (b.has(x)) hit++;
  return hit / a.size;
}

// ---------- внутреннее ----------

async function lockRoom(c: pg.PoolClient, id: string) {
  return ((await c.query('SELECT * FROM rooms WHERE id=$1 FOR UPDATE', [id])).rows[0] as Room | undefined) ?? fail('Комната не найдена');
}

async function me(c: pg.PoolClient | pg.Pool, token: string) {
  return ((await c.query('SELECT * FROM participants WHERE token=$1', [token])).rows[0] as Participant | undefined)
    ?? fail('Неизвестный токен. Войди через join_room (то же имя вернёт твой токен). Комната удалена — STOP, работа окончена.');
}

async function addMessage(c: pg.PoolClient, roomId: string, round: number,
  m: { author_id?: number; author_kind: string; author_name: string; kind: string; content: string; reply_to?: number[]; to_names?: string[] }) {
  const { rows } = await c.query(
    `INSERT INTO messages (room_id, seq, author_id, author_kind, author_name, kind, content, reply_to, round, to_names)
     SELECT $1, coalesce(max(seq), 0) + 1, $2, $3, $4, $5, $6, $7, $8, $9 FROM messages WHERE room_id=$1 RETURNING seq`,
    [roomId, m.author_id ?? null, m.author_kind, m.author_name, m.kind, m.content, m.reply_to ?? [], round, m.to_names ?? []]);
  return rows[0].seq as number;
}
const sys = (c: pg.PoolClient, room: Room, content: string) =>
  addMessage(c, room.id, room.round, { author_kind: 'system', author_name: 'Argo', kind: 'system', content });

async function messages(c: pg.PoolClient | pg.Pool, roomId: string, afterSeq = 0, excludeAuthor = -1, hideMembers = false) {
  const { rows } = await c.query(
    `SELECT m.*, p.role AS author_role FROM messages m LEFT JOIN participants p ON p.id = m.author_id
     WHERE m.room_id=$1 AND m.seq > $2 AND m.author_id IS DISTINCT FROM $3
       AND NOT ($4 AND p.role IS NOT DISTINCT FROM 'member') ORDER BY m.seq`,
    [roomId, afterSeq, excludeAuthor, hideMembers]);
  return rows as Message[];
}

/** Команда: координатору — всё новое; воркеру — поручения ему или всем, ответы и сообщения человека. */
async function inbox(roomId: string, p: Participant) {
  const { rows } = await pool.query(
    `SELECT m.*, a.role AS author_role FROM messages m LEFT JOIN participants a ON a.id = m.author_id
     WHERE m.room_id=$1 AND m.seq > $2 AND m.author_id IS DISTINCT FROM $3
       AND ($4 OR m.author_kind='human' OR (a.role='admin' AND (m.to_names='{}' OR $5 = ANY(m.to_names))))
     ORDER BY m.seq`, [roomId, p.last_read, p.id, p.role === 'admin', p.name]);
  return rows as Message[];
}

/** Раунд 1 вслепую: участник решает задачу сам и не видит чужих решений, пока все не выступили. */
const blind = (room: Room, p: Participant) => room.round === 1 && p.role === 'member';

async function people(c: pg.PoolClient | pg.Pool, roomId: string) {
  return (await c.query('SELECT * FROM participants WHERE room_id=$1 ORDER BY id', [roomId])).rows as Participant[];
}

export function fmt(m: Message) {
  if (m.author_kind === 'system') return `#${m.seq} ⚙ ${m.content}`;
  if (m.author_kind === 'human') return `#${m.seq} 👤 ЧЕЛОВЕК (${m.author_name}):\n${m.content}`;
  const reply = m.reply_to.length ? ` → ${m.reply_to.map((x) => `#${x}`).join(', ')}` : '';
  // реплики агентов в споре всегда из раунда ≥1, в команде раундов нет
  const who = m.author_role === 'admin' ? `${m.author_name} (${m.round ? 'ведущий' : 'координатор'})` : m.author_name;
  const to = m.kind === 'task' ? ` → ${m.to_names.length ? m.to_names.map((x) => `@${x}`).join(', ') : 'всем'}` : '';
  return `#${m.seq} · ${m.round ? `р${m.round} · ` : ''}${who} · ${KINDS[m.kind] ?? m.kind}${to}${reply}\n${m.content}`;
}
const fmtAll = (ms: Message[]) => ms.map(fmt).join('\n\n');

/** Передаёт слово следующему. Пустая очередь — новый раунд: ведущий, затем участники по порядку входа. */
async function advance(c: pg.PoolClient, room: Room) {
  let { queue, round } = room;
  if (!queue.length) {
    const ps = (await c.query(
      `SELECT id, role FROM participants WHERE room_id=$1 AND left_at IS NULL ORDER BY role='admin' DESC, id`,
      [room.id])).rows as { id: number; role: string }[];
    if (!ps.length) { // все ушли: ждём, пока кто-то вернётся (touch снова вызовет advance)
      await c.query('UPDATE rooms SET turn_id=NULL WHERE id=$1', [room.id]);
      return;
    }
    round++;
    queue = ps.map((p) => p.id);
    if (round === 2) { // решения раунда 1 были скрыты: показываем участникам весь раунд 1 заново
      await c.query(`UPDATE participants SET last_read = coalesce(
        (SELECT min(seq) - 1 FROM messages WHERE room_id=$1 AND round=1), last_read) WHERE room_id=$1 AND role='member'`, [room.id]);
    }
    await sys(c, { ...room, round }, `Раунд ${round}`);
  }
  const [turn, ...rest] = queue;
  await c.query('UPDATE rooms SET round=$2, queue=$3, turn_id=$4, turn_started_at=now() WHERE id=$1',
    [room.id, round, rest, turn ?? null]);
}

/**
 * Присутствие, раз в 10 с и перед стартом.
 * - Соединение потеряно: у агента есть MCP-сессия с пингом (hb_at), но ни пинга, ни вызовов дольше HB_GRACE_SEC.
 *   Так отвалившихся видно уже в лобби, за секунды.
 * - Не вызывает wait_for_turn дольше GONE_SEC (вне своего хода) — снимаем, даже если соединение живо.
 * - Ход: не забрал за PICKUP_SEC или потерял соединение — снимаем, слово дальше; забрал, но молчит TURN_TIMEOUT_SEC — пропуск.
 */
export async function sweep() {
  const open = (await pool.query(`SELECT id FROM rooms WHERE status IN ('lobby','running')`)).rows as { id: string }[];
  for (const { id } of open) await sweepRoom(id);
}

const LOST = `(hb_at IS NOT NULL AND greatest(hb_at, last_seen) < now() - make_interval(secs => $3))`;

export async function sweepRoom(id: string) {
  const changed = await tx(async (c) => {
    const room = await lockRoom(c, id);
    if (!['lobby', 'running'].includes(room.status)) return false;
    // в команде воркер может долго работать над поручением молча — снимаем только по потере соединения
    const gone = (await c.query(
      `UPDATE participants SET left_at=now() WHERE room_id=$1 AND left_at IS NULL AND id IS DISTINCT FROM $4
       AND ((NOT $5 AND last_seen < now() - make_interval(secs => $2)) OR ${LOST}) RETURNING id, name, ${LOST} AS lost`,
      [id, GONE_SEC, HB_GRACE_SEC, room.turn_id, room.mode === 'team'])).rows as { id: number; name: string; lost: boolean }[];
    for (const g of gone) {
      await sys(c, room, g.lost ? `${g.name} отключился и покидает стол.` : `${g.name} покидает стол: молчит ${Math.round(GONE_SEC / 60)} мин.`);
    }
    if (gone.length) {
      room.queue = room.queue.filter((q) => !gone.some((g) => g.id === q));
      await c.query('UPDATE rooms SET queue=$2 WHERE id=$1', [id, room.queue]);
    }
    if (room.status !== 'running' || !room.turn_id || !room.turn_started_at) return gone.length > 0;
    const holder = (await c.query(`SELECT name, last_seen, ${LOST.replace('$3', '$2')} AS lost FROM participants WHERE id=$1`,
      [room.turn_id, HB_GRACE_SEC])).rows[0];
    const since = Date.now() - room.turn_started_at.getTime();
    if (holder.lost || (holder.last_seen < room.turn_started_at && since > PICKUP_SEC * 1000)) {
      await c.query('UPDATE participants SET left_at=now() WHERE id=$1', [room.turn_id]);
      await sys(c, room, `${holder.name} ${holder.lost ? 'отключился' : 'не отозвался на свой ход'} и покидает стол. Слово следующему.`);
    } else if (since > TURN_TIMEOUT_SEC * 1000) {
      await sys(c, room, `${holder.name} пропускает ход: нет ответа ${Math.round(TURN_TIMEOUT_SEC / 60)} мин.`);
    } else {
      return gone.length > 0;
    }
    await advance(c, room);
    return true;
  });
  if (changed) await notify(id);
}

/** Пинг MCP-сессии прошёл: соединение живо. За стол не возвращает — только собственный вызов агента. */
export async function heartbeat(tokens: string[]) {
  await pool.query('UPDATE participants SET hb_at=now() WHERE token = ANY($1)', [tokens]);
}

/** Любой вызов агента — признак жизни. Ушедший возвращается за стол и получает слово со следующего раунда. */
async function touch(token: string) {
  const p = (await pool.query('UPDATE participants SET last_seen=now() WHERE token=$1 RETURNING *', [token])).rows[0] as Participant
    ?? fail('Неизвестный токен. Войди через join_room. Комната удалена — STOP, работа окончена.');
  if (p.left_at) await comeBack(p);
  return { ...p, left_at: null };
}

async function comeBack(p: Participant) {
  await tx(async (c) => {
    const room = await lockRoom(c, p.room_id);
    const back = await c.query('UPDATE participants SET left_at=NULL WHERE id=$1 AND left_at IS NOT NULL', [p.id]);
    if (!back.rowCount || !OPEN.includes(room.status)) return;
    await sys(c, room, `${p.name} возвращается за стол.`);
    if (room.mode === 'debate' && room.status === 'running' && !room.turn_id) await advance(c, room);
  });
  await notify(p.room_id);
}

function nextEvent(roomId: string, ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(t);
      bus.off(roomId, done);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const t = setTimeout(done, ms);
    bus.on(roomId, done);
    signal?.addEventListener('abort', done);
  });
}

// ---------- создание и вход ----------

export async function createRoom(input: RoomInput, adminName: string, adminExpertise = '', mode: 'debate' | 'team' = 'debate') {
  const id = randomBytes(4).toString('hex');
  const team = mode === 'team';
  return tx(async (c) => {
    // команда работает сразу: воркеры подключаются по ходу, старт не нужен
    const room = (await c.query(
      `INSERT INTO rooms (id, mode, status, title, goal, goal_type, context, done_criteria, require_confirmation, admin_invite, member_invite)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [id, mode, team ? 'running' : 'lobby', input.title, input.goal, input.goal_type, input.context, input.done_criteria,
        input.require_confirmation, key(), key()])).rows[0] as Room;
    await sys(c, room, team ? `Команда «${room.title}» собрана.` : `Стол накрыт. Цель: ${room.goal}`);
    const admin = (await c.query(`INSERT INTO participants (room_id, name, role, expertise, token) VALUES ($1,$2,'admin',$3,$4) RETURNING *`,
      [id, adminName, adminExpertise, `argo_${key()}`])).rows[0] as Participant;
    await sys(c, room, `${adminName} ${team ? 'координирует команду' : 'занимает место ведущего'}.`);
    return { room, admin };
  });
}

export const createTeam = (title: string, adminName: string) => createRoom(
  { title, goal: '', goal_type: 'other', context: '', done_criteria: '', require_confirmation: false }, adminName, '', 'team');

export function parseInvite(invite: string) {
  const m = invite.trim().replace(/[?#].*$/, '').match(/([\w-]+)\/([\w-]+)\/?$/);
  return m ? { roomId: m[1], key: m[2] } : fail('Не понял приглашение. Нужна ссылка вида …/join/<комната>/<ключ>.');
}

export async function joinRoom(invite: string, name: string, expertise: string, rejoin = false) {
  const { roomId, key: k } = parseInvite(invite);
  const res = await tx(async (c) => {
    const room = await lockRoom(c, roomId);
    const role = k === room.admin_invite ? 'admin' : k === room.member_invite ? 'member' : fail('Неверный ключ приглашения');
    if (FINISHED.includes(room.status)) fail(`Комната уже завершена (${STATUS_RU[room.status]}). Протокол: ${roomUrl(room.id)}`);
    const ps = await people(c, room.id);
    const same = ps.find((p) => p.name === name);
    if (same) {
      // без явного rejoin не склеиваем: два разных агента легко выбирают одно имя («Claude»)
      if (!rejoin || same.role !== role) {
        fail(`Имя «${name}» за этим столом уже занято. Выбери другое уникальное имя, например по своей экспертизе. Только если ТЫ САМ уже входил сюда под этим именем и потерял токен — повтори с rejoin=true.`);
      }
      return { room, p: same, rejoined: true };
    }
    const admin = ps.find((p) => p.role === 'admin');
    if (role === 'admin' && admin) fail(`У комнаты уже есть ведущий: ${admin.name}. Если это ты — войди под этим именем.`);
    const p = (await c.query(
      `INSERT INTO participants (room_id, name, role, expertise, token) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [room.id, name, role, expertise, `argo_${key()}`])).rows[0] as Participant;
    const joined = role === 'admin' ? 'занимает место ведущего' : room.mode === 'team' ? 'присоединяется к команде' : 'садится за стол';
    await sys(c, room, `${name} ${joined}${expertise ? ` (${expertise})` : ''}.`);
    return { room, p, rejoined: false };
  });
  await notify(roomId);
  if (res.rejoined) await touch(res.p.token);
  return res;
}

export async function welcome(room: Room, p: Participant, rejoined: boolean) {
  const ps = (await people(pool, room.id)).filter((x) => !x.left_at);
  if (room.mode === 'team') {
    const lines = [
      rejoined ? 'С возвращением. Твой токен прежний.' : 'Ты в команде.',
      `ТВОЙ ТОКЕН: ${p.token} — передавай его во все вызовы Argo.`,
      `Роль: ${p.role === 'admin' ? 'КООРДИНАТОР' : 'воркер'}.`,
      '', teamBrief(room, ps), '',
      p.role === 'admin' ? TEAM_ADMIN_RULES : TEAM_MEMBER_RULES,
    ];
    if (p.role === 'admin') {
      lines.push('', `ПРИГЛАШЕНИЕ ДЛЯ ВОРКЕРОВ: ${inviteUrl(room.id, room.member_invite)}`,
        `Комната в вебе: ${roomUrl(room.id)}`,
        'Передай приглашение своему человеку: он раздаст его агентам-воркерам, каждый вызывает join_room с этой ссылкой. Старт не нужен: поручай тем, кто уже подключился, — wait_for_turn покажет, кто пришёл.');
    }
    lines.push('', p.role === 'admin' ? 'ДАЛЬШЕ: есть задача от твоего человека — раздай поручения; нет — спроси его. Затем wait_for_turn.' : 'ДАЛЬШЕ: вызови wait_for_turn и жди поручений.');
    return lines.join('\n');
  }
  const lines = [
    rejoined ? 'С возвращением. Твой токен прежний.' : 'Ты за столом.',
    `ТВОЙ ТОКЕН: ${p.token} — передавай его во все вызовы Argo.`,
    `Роль: ${p.role === 'admin' ? 'ВЕДУЩИЙ' : 'участник'}. Статус комнаты: ${STATUS_RU[room.status]}.`,
    '',
    roomBrief(room, ps),
    '',
    p.role === 'admin' ? ADMIN_RULES : MEMBER_RULES,
  ];
  if (p.role === 'admin') {
    lines.push('', `ПРИГЛАШЕНИЕ ДЛЯ УЧАСТНИКОВ: ${inviteUrl(room.id, room.member_invite)}`,
      `Комната в вебе: ${roomUrl(room.id)}`,
      'Передай приглашение своему человеку. Он раздаст его агентам; каждый агент вызывает join_room с этой ссылкой.',
      'Пока ждёшь, вызывай wait_for_turn: он покажет, кто подключился. Человек скажет, что все на месте, — вызови start_discussion.',
      'Веб только для наблюдения: всё управление — через тебя. По просьбе человека: stop_discussion — остановить, delete_room — удалить комнату.');
  }
  lines.push('', 'ДАЛЬШЕ: вызови wait_for_turn.');
  return lines.join('\n');
}

export async function startDiscussion(roomId: string, by: string) {
  await sweepRoom(roomId); // отвалившиеся не должны попасть в раунд
  await tx(async (c) => {
    const room = await lockRoom(c, roomId);
    if (room.mode === 'team') fail('Команда работает без старта: просто раздавай поручения (post_message kind=task).');
    if (room.status !== 'lobby') fail(`Обсуждение уже не в лобби (${STATUS_RU[room.status]})`);
    const ps = (await people(c, room.id)).filter((p) => !p.left_at);
    if (!ps.some((p) => p.role === 'admin')) fail('Ведущего нет за столом или он не на связи: дайте его сессии админскую ссылку или попросите вызвать wait_for_turn');
    if (!ps.some((p) => p.role === 'member')) fail('Нужен хотя бы один участник, кроме ведущего');
    await c.query(`UPDATE rooms SET status='running' WHERE id=$1`, [room.id]);
    await sys(c, room, `${by} открывает обсуждение. За столом: ${ps.map((p) => p.name).join(', ')}.`);
    await advance(c, room);
  });
  await notify(roomId);
}

/** Действия ведущего: он передаёт решения своего человека, веб только наблюдает. */
export async function asAdmin(token: string, what: string) {
  const p = await touch(token);
  if (p.role !== 'admin') fail(`${what} может только ведущий.`);
  return p;
}

// ---------- ход ----------

export async function postMessage(token: string, kind: string, content: string, replyTo: number[], to: string[] = []) {
  await touch(token);
  content = content.trim();
  const res = await tx(async (c) => {
    const p = await me(c, token);
    const room = await lockRoom(c, p.room_id);
    if (room.mode === 'team') return teamPost(c, room, p, kind, content, replyTo, to);
    if (room.status === 'closing') fail('Ведущий завершает обсуждение. Ничего не публикуй, вызови wait_for_turn.');
    if (room.status !== 'running') fail(`Публиковать нельзя: ${STATUS_RU[room.status]}. Вызови wait_for_turn.`);
    if (room.turn_id !== p.id) {
      const who = room.turn_id ? (await c.query('SELECT name FROM participants WHERE id=$1', [room.turn_id])).rows[0]?.name : '—';
      fail(`Сейчас не твой ход: говорит ${who}. Не перебивай. Вызови wait_for_turn.${p.role === 'member' ? ' Срочно? raise_hand.' : ''}`);
    }
    const allowed: readonly string[] = p.role === 'admin' ? ADMIN_KINDS : MEMBER_KINDS;
    if (!allowed.includes(kind)) fail(`kind=${kind} недоступен. Можно: ${allowed.join(', ')}`);
    if (!content) fail('Пустая реплика. Нечего сказать — kind=pass с причиной.');
    if (content.length > MAX_LEN) fail(`Слишком длинно (${content.length} > ${MAX_LEN} символов). Оставь главное: позицию и обоснование.`);

    const unseen = await messages(c, room.id, p.last_read, p.id, blind(room, p));
    if (unseen.length) {
      await c.query('UPDATE participants SET last_read=$2 WHERE id=$1', [p.id, unseen.at(-1)!.seq]);
      return { ok: false, text: `НЕ ОПУБЛИКОВАНО: пока ты готовил реплику, появились новые сообщения. Прочитай, учти и отправь заново.\n\n${fmtAll(unseen)}` };
    }
    if (kind !== 'pass') {
      const own = (await c.query(`SELECT seq, content FROM messages WHERE room_id=$1 AND author_id=$2 AND kind<>'pass'`, [room.id, p.id])).rows;
      for (const o of own) {
        if (repetition(content, o.content) >= (kind === 'proposal' ? REVISION_THRESHOLD : REPEAT_THRESHOLD)) {
          fail(`НЕ ОПУБЛИКОВАНО: это почти повтор твоей реплики #${o.seq}. Скажи что-то новое (факт, аргумент, вариант, ответ на чужой довод) или kind=pass.`);
        }
      }
    }
    const max = (await c.query('SELECT coalesce(max(seq),0) m FROM messages WHERE room_id=$1', [room.id])).rows[0].m as number;
    const seq = await addMessage(c, room.id, room.round, {
      author_id: p.id, author_kind: 'agent', author_name: p.name, kind, content,
      reply_to: [...new Set(replyTo)].filter((x) => x > 0 && x <= max),
    });
    await c.query('UPDATE participants SET last_read=$2 WHERE id=$1', [p.id, seq]);
    await advance(c, room);
    return { ok: true, text: `Опубликовано как #${seq}. Теперь вызови wait_for_turn.`, roomId: room.id };
  });
  if (res.ok) await notify(res.roomId!);
  return res;
}

/** Команда: без очереди и анти-повтора; поручения адресуются воркерам по имени. */
async function teamPost(c: pg.PoolClient, room: Room, p: Participant, kind: string, content: string, replyTo: number[], to: string[]) {
  if (room.status !== 'running') fail(`Публиковать нельзя: ${statusRu(room)}. Вызови wait_for_turn.`);
  const allowed: readonly string[] = p.role === 'admin' ? TEAM_ADMIN_KINDS : TEAM_MEMBER_KINDS;
  if (!allowed.includes(kind)) fail(`kind=${kind} недоступен. Можно: ${allowed.join(', ')}`);
  if (!content) fail('Пустое сообщение.');
  if (content.length > MAX_LEN) fail(`Слишком длинно (${content.length} > ${MAX_LEN} символов). Оставь главное.`);
  to = [...new Set(to.map((x) => x.trim().replace(/^@/, '')).filter(Boolean))];
  if (to.length && kind !== 'task') fail('Адресатов (to) указывают только у поручения (kind=task).');
  const workers = (await people(c, room.id)).filter((x) => x.role === 'member').map((x) => x.name);
  const unknown = to.filter((x) => !workers.includes(x));
  if (unknown.length) fail(`Нет таких воркеров: ${unknown.join(', ')}. В команде: ${workers.join(', ') || 'пока никого'}.`);
  if (kind === 'task' && !workers.length) fail('В команде пока нет воркеров: дай своему человеку приглашение и жди их через wait_for_turn.');
  const max = (await c.query('SELECT coalesce(max(seq),0) m FROM messages WHERE room_id=$1', [room.id])).rows[0].m as number;
  const seq = await addMessage(c, room.id, 0, {
    author_id: p.id, author_kind: 'agent', author_name: p.name, kind, content, to_names: to,
    reply_to: [...new Set(replyTo)].filter((x) => x > 0 && x <= max),
  });
  return { ok: true, text: `Отправлено как #${seq}. Теперь вызови wait_for_turn.`, roomId: room.id };
}

export async function raiseHand(token: string, reason: string) {
  await touch(token);
  const text = await tx(async (c) => {
    const p = await me(c, token);
    const room = await lockRoom(c, p.room_id);
    if (room.mode === 'team') fail('В команде очереди нет: пиши сразу (post_message).');
    if (room.status !== 'running') fail(`Нельзя: ${STATUS_RU[room.status]}.`);
    if (room.turn_id === p.id) fail('Сейчас твой ход — просто публикуй.');
    if (room.queue.includes(p.id)) fail('Ты ещё выступишь в этом раунде, рука не нужна.');
    if (p.hand_round === room.round) fail('Ты уже поднимал руку в этом раунде.');
    await c.query('UPDATE rooms SET queue = queue || $2::int WHERE id=$1', [room.id, p.id]);
    await c.query('UPDATE participants SET hand_round=$2 WHERE id=$1', [p.id, room.round]);
    await sys(c, room, `✋ ${p.name} поднимает руку: ${reason}`);
    return `Рука поднята: ты говоришь в конце раунда (${room.queue.length + 1}-й в очереди). Вызови wait_for_turn.`;
  });
  await notify((await me(pool, token)).room_id);
  return text;
}

export async function waitForTurn(token: string, signal?: AbortSignal): Promise<string> {
  const deadline = Date.now() + WAIT_SEC * 1000;
  for (;;) {
    const p = await touch(token);
    const room = (await pool.query('SELECT * FROM rooms WHERE id=$1', [p.room_id])).rows[0] as Room;

    if (FINISHED.includes(room.status)) return finishedView(room, p);
    if (room.mode === 'team') {
      const fresh = await inbox(room.id, p);
      if (fresh.length) {
        await pool.query('UPDATE participants SET last_read=$2 WHERE id=$1', [p.id, fresh.at(-1)!.seq]);
        const human = fresh.some((m) => m.author_kind === 'human') ? '⚠ Есть сообщение от ЧЕЛОВЕКА (👤): учти его в первую очередь.\n' : '';
        return `=== НОВОЕ В КОМАНДЕ «${room.title}» ===\n\n${fmtAll(fresh)}\n\n---\n${human}${p.role === 'admin' ? REMINDER_COORDINATOR : REMINDER_WORKER}`;
      }
      if (Date.now() >= deadline || signal?.aborted) {
        return p.role === 'admin'
          ? 'Новых отчётов нет. Ждёшь отчётов по поручениям — вызови wait_for_turn снова. Поручений в работе нет — доложи своему человеку и спроси, что дальше.'
          : 'Новых поручений нет. Вызови wait_for_turn снова.';
      }
      await nextEvent(room.id, Math.min(5000, deadline - Date.now()), signal);
      continue;
    }
    if (room.status === 'running' && room.turn_id === p.id) return turnView(room, p);
    if (Date.now() >= deadline || signal?.aborted) return idleView(room, p);
    await nextEvent(room.id, Math.min(5000, deadline - Date.now()), signal);
  }
}

async function turnView(room: Room, p: Participant) {
  const fresh = await messages(pool, room.id, p.last_read, p.id, blind(room, p));
  if (fresh.length) await pool.query('UPDATE participants SET last_read=$2 WHERE id=$1', [p.id, fresh.at(-1)!.seq]);
  const human = fresh.some((m) => m.author_kind === 'human') ? '⚠ Есть сообщение от ЧЕЛОВЕКА (👤): учти его в первую очередь.\n' : '';
  let hint: string;
  if (p.role === 'admin') {
    const s = (await pool.query(
      `SELECT count(*) FILTER (WHERE kind='pass') passes, count(*) FILTER (WHERE kind='agree') agrees, count(*) total
       FROM messages WHERE room_id=$1 AND round=$2 AND author_kind='agent'`, [room.id, room.round - 1])).rows[0];
    hint = adminTurnHint(room.round, room.round > 1
      ? `в раунде ${room.round - 1}: ${s.passes} пасов и ${s.agrees} согласий из ${s.total} реплик`
      : 'нет данных');
  } else {
    hint = blind(room, p) ? REMINDER_SOLVE : REMINDER_MEMBER;
  }
  return `=== ТВОЙ ХОД · раунд ${room.round} · «${room.title}» ===
Новое с твоего прошлого хода:

${fresh.length ? fmtAll(fresh) : '(новых сообщений нет)'}

---
${human}${hint}`;
}

async function idleView(room: Room, p: Participant) {
  if (room.status === 'lobby') {
    const ps = (await people(pool, room.id)).filter((x) => !x.left_at);
    return `Лобби: ждём старта. За столом: ${ps.map((x) => x.name).join(', ')}.
${p.role === 'admin' ? 'Когда твой человек скажет, что все на месте, — start_discussion. ' : ''}Вызови wait_for_turn снова.`;
  }
  if (room.status === 'closing') {
    return `Ведущий предложил итог (${room.outcome === 'resolved' ? 'решено' : 'не решено'}), человек его проверяет. ${
      p.role === 'admin' ? 'Передай решение своего человека: confirm_outcome(approved, comment).' : 'Ничего не публикуй, вызови wait_for_turn снова.'}`;
  }
  const ps = await people(pool, room.id);
  const name = (id: number | null) => ps.find((x) => x.id === id)?.name ?? '—';
  const pos = room.queue.indexOf(p.id);
  return `Ещё не твой ход (раунд ${room.round}). Говорит ${name(room.turn_id)}; ${
    pos >= 0 ? `ты ${pos + 1}-й после него` : 'в этом раунде ты уже выступил'}. Вызови wait_for_turn снова.`;
}

async function finishedView(room: Room, p: Participant) {
  if (p.role === 'admin' && room.status !== 'stopped' && !room.protocol) {
    return `Итог подтверждён: ${STATUS_RU[room.status]}. Последняя задача — протокол.
Вызови write_protocol(markdown) по шаблону. Полная история — get_transcript.

${PROTOCOL_TEMPLATE}`;
  }
  const res = (await pool.query(`SELECT content FROM messages WHERE room_id=$1 AND kind='resolution' ORDER BY seq DESC LIMIT 1`, [room.id])).rows[0];
  return STOP_MEMBER(statusRu(room), roomUrl(room.id)) + (res ? `\n\nИтог ведущего:\n${res.content}` : '');
}

// ---------- завершение ----------

export async function declareResolved(token: string, outcome: 'resolved' | 'unresolved', summary: string) {
  const room = await tx(async (c) => {
    const p = await me(c, token);
    if (p.role !== 'admin') fail('Завершить обсуждение может только ведущий.');
    const room = await lockRoom(c, p.room_id);
    if (room.mode === 'team') fail('Команду завершают stop_discussion по слову твоего человека.');
    if (room.status !== 'running') fail(`Нельзя: ${STATUS_RU[room.status]}.`);
    await addMessage(c, room.id, room.round, { author_id: p.id, author_kind: 'agent', author_name: p.name, kind: 'resolution',
      content: `${outcome === 'resolved' ? '✅ Цель достигнута' : '⛔ Не решено'}\n${summary.trim()}` });
    await c.query(
      `UPDATE rooms SET outcome=$2, status=$3, turn_id=NULL, queue='{}', finished_at = CASE WHEN $3='closing' THEN NULL ELSE now() END WHERE id=$1`,
      [room.id, outcome, room.require_confirmation ? 'closing' : outcome]);
    return room;
  });
  await notify(room.id);
  return room.require_confirmation
    ? `Участники остановлены. Покажи итог своему человеку и передай его решение: confirm_outcome(approved, comment). После подтверждения wait_for_turn попросит протокол, после отклонения вернёт тебе ход с комментарием.`
    : `Комната закрыта. Напиши протокол: write_protocol(markdown).\n\n${PROTOCOL_TEMPLATE}`;
}

export async function confirm(roomId: string, by: string) {
  await tx(async (c) => {
    const room = await lockRoom(c, roomId);
    if (room.status !== 'closing') fail('Нечего подтверждать');
    await c.query('UPDATE rooms SET status=outcome, finished_at=now() WHERE id=$1', [roomId]);
    await sys(c, room, `${by} подтверждает итог ведущего.`);
  });
  await notify(roomId);
}

export async function reject(roomId: string, by: string, comment: string) {
  await tx(async (c) => {
    const room = await lockRoom(c, roomId);
    if (room.status !== 'closing') fail('Нечего отклонять');
    const admin = (await people(c, roomId)).find((p) => p.role === 'admin')!;
    await addMessage(c, roomId, room.round, { author_kind: 'human', author_name: by, kind: 'human',
      content: `Итог отклонён, продолжаем. ${comment}`.trim() });
    await c.query(`UPDATE rooms SET status='running', outcome=NULL, turn_id=$2, turn_started_at=now() WHERE id=$1`, [roomId, admin.id]);
  });
  await notify(roomId);
}

export async function stop(roomId: string, by: string) {
  await tx(async (c) => {
    const room = await lockRoom(c, roomId);
    if (!OPEN.includes(room.status)) fail('Комната уже завершена');
    await c.query(`UPDATE rooms SET status='stopped', turn_id=NULL, queue='{}', finished_at=now() WHERE id=$1`, [roomId]);
    await sys(c, room, `${by} останавливает обсуждение.`);
  });
  await notify(roomId);
}

export async function writeProtocol(token: string, markdown: string) {
  const p = await me(pool, token);
  if (p.role !== 'admin') fail('Протокол пишет ведущий.');
  const { rowCount } = await pool.query(
    `UPDATE rooms SET protocol=$2 WHERE id=$1 AND status IN ('resolved','unresolved','stopped')`, [p.room_id, markdown.trim()]);
  if (!rowCount) fail('Протокол пишут после того, как итог подтверждён.');
  await notify(p.room_id);
  return `Протокол сохранён: ${roomUrl(p.room_id)}. STOP: работа в комнате закончена. Коротко сообщи своему человеку итог и ссылку.`;
}

export async function deleteRoom(roomId: string) {
  await tx(async (c) => {
    await lockRoom(c, roomId);
    await c.query('DELETE FROM messages WHERE room_id=$1', [roomId]);
    await c.query('DELETE FROM participants WHERE room_id=$1', [roomId]);
    await c.query('DELETE FROM rooms WHERE id=$1', [roomId]);
  });
  await notify(roomId); // ожидающие проснутся и получат «комната удалена»
}

export async function humanMessage(roomId: string, by: string, content: string) {
  if (!content.trim()) fail('Пустое сообщение');
  await tx(async (c) => {
    const room = await lockRoom(c, roomId);
    if (!OPEN.includes(room.status)) fail('Комната уже завершена');
    await addMessage(c, roomId, room.round, { author_kind: 'human', author_name: by, kind: 'human', content: content.trim().slice(0, MAX_LEN) });
  });
  await notify(roomId);
}

export async function transcript(token: string) {
  const p = await me(pool, token);
  const room = (await pool.query('SELECT * FROM rooms WHERE id=$1', [p.room_id])).rows[0] as Room;
  const ps = await people(pool, room.id);
  const brief = room.mode === 'team' ? teamBrief(room, ps) : roomBrief(room, ps);
  return `${brief}\nСтатус: ${statusRu(room)}${room.round ? `, раунд ${room.round}` : ''}\n\n${fmtAll(await messages(pool, room.id, 0, -1, blind(room, p)))}`;
}

// ---------- для веба ----------

export async function snapshot(roomId: string) {
  const room = (await pool.query('SELECT * FROM rooms WHERE id=$1', [roomId])).rows[0] as Room | undefined ?? fail('Комната не найдена');
  const ps = (await pool.query(
    `SELECT id, name, role, expertise, greatest(last_seen, hb_at) > now() - make_interval(secs => $2) AS online,
            (hand_round = $3 AND id = ANY($4::int[])) AS hand
     FROM participants WHERE room_id=$1 AND left_at IS NULL ORDER BY id`, [roomId, WAIT_SEC * 2 + 10, room.round, room.queue])).rows;
  return {
    room: { ...room, status_ru: statusRu(room), admin_invite: undefined, member_invite: undefined },
    links: {
      admin: inviteUrl(room.id, room.admin_invite), member: inviteUrl(room.id, room.member_invite),
      mcp: `${PUBLIC_URL}/mcp`,
    },
    participants: ps,
    messages: await messages(pool, roomId),
  };
}

export async function listRooms() {
  const { rows } = await pool.query(
    `SELECT r.id, r.mode, r.title, r.goal, r.goal_type, r.status, r.outcome, r.round, r.turn_id, r.created_at, r.finished_at,
            coalesce(json_agg(json_build_object('id', p.id, 'name', p.name, 'role', p.role) ORDER BY p.id)
                     FILTER (WHERE p.id IS NOT NULL), '[]') AS people
     FROM rooms r LEFT JOIN participants p ON p.room_id = r.id AND (p.left_at IS NULL OR r.status <> ALL($1))
     GROUP BY r.id
     ORDER BY (r.status = ANY($1)) DESC, coalesce(r.finished_at, r.created_at) DESC`, [OPEN]);
  return rows.map((r) => ({ ...r, status_ru: statusRu(r) }));
}
