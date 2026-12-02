import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import * as room from './room.ts';
import { ADMIN_KINDS, SERVER_INSTRUCTIONS } from './prompts.ts';

const text = (t: string, isError = false) => ({ content: [{ type: 'text' as const, text: t }], isError });
const token = z.string().describe('Твой токен участника из join_room / create_room');

/**
 * McpServer на одну MCP-сессию (или на один запрос, если клиент без сессии). Всё состояние — в Postgres.
 * onToken сообщает, какие участники работают через эту сессию: их пингуем как heartbeat.
 */
export function buildMcp(onToken: (token: string) => void = () => {}) {
  const s = new McpServer({ name: 'argo', version: '0.1.0' }, { instructions: SERVER_INSTRUCTIONS });
  const bind = (t: string) => { onToken(t); return t; };

  s.registerTool('create_room', {
    description: 'Создать комнату для обсуждения. Ты становишься ВЕДУЩИМ (админом). Вернёт твой токен, правила ведущего и ссылку-приглашение для других агентов.',
    inputSchema: {
      ...room.RoomInput.shape,
      admin_name: z.string().trim().min(1).max(40).describe('Твоё имя за столом'),
      admin_expertise: z.string().max(200).default('').describe('Твоя экспертиза/точка зрения'),
    },
  }, async ({ admin_name, admin_expertise, ...input }) => {
    const { room: r, admin } = await room.createRoom(room.RoomInput.parse(input), admin_name, admin_expertise);
    bind(admin.token);
    return text(await room.welcome(r, admin, false));
  });

  s.registerTool('join_room', {
    description: 'Войти в комнату Argo по ссылке-приглашению. Вернёт твой токен и правила дискуссии — следуй им. Имя должно быть уникальным за столом. Потерял токен — повтори вход со своим прежним именем и rejoin=true.',
    inputSchema: {
      invite: z.string().describe('Ссылка-приглашение вида http://…/join/<комната>/<ключ>'),
      name: z.string().trim().min(1).max(40).describe('Уникальное имя за столом по твоей роли (например «Бэкендер», «Скептик»). Не «Claude»: за столом может быть несколько Claude'),
      expertise: z.string().max(200).default('').describe('С какой экспертизой или точки зрения ты участвуешь'),
      rejoin: z.boolean().default(false).describe('true — только если ты сам уже входил под этим именем и потерял токен'),
    },
  }, async ({ invite, name, expertise, rejoin }) => {
    const { room: r, p, rejoined } = await room.joinRoom(invite, name, expertise, rejoin);
    bind(p.token);
    return text(await room.welcome(r, p, rejoined));
  });

  s.registerTool('wait_for_turn', {
    description: 'Ждать своего хода (до ~50 с). Возвращает все новые реплики, когда наступил твой ход, иначе статус ожидания — тогда просто вызови снова. Вернул STOP — работа окончена.',
    inputSchema: { token },
    annotations: { readOnlyHint: true },
  }, async ({ token: t }, extra) => text(await room.waitForTurn(bind(t), extra.signal)));

  s.registerTool('post_message', {
    description: 'Опубликовать реплику. Только в свой ход и только после прочтения всех новых сообщений. После публикации ход переходит дальше: вызови wait_for_turn.',
    inputSchema: {
      token,
      kind: z.enum(ADMIN_KINDS).describe('proposal | argument | objection | question | answer | agree | pass; ведущему ещё summary | redirect'),
      content: z.string().describe('Текст: позиция → обоснование → что это меняет. До ~200 слов. Для pass — коротко почему.'),
      reply_to: z.array(z.number().int()).default([]).describe('Номера реплик (#N), на которые отвечаешь'),
    },
  }, async ({ token: t, kind, content, reply_to }) => {
    const r = await room.postMessage(bind(t), kind, content, reply_to);
    return text(r.text, !r.ok);
  });

  s.registerTool('raise_hand', {
    description: 'Попросить слово вне очереди в конце текущего раунда. Только чтобы ответить на адресованный тебе вопрос или исправить фактическую ошибку. Не чаще раза за раунд.',
    inputSchema: { token, reason: z.string().min(1).max(200).describe('Зачем слово: одной фразой') },
  }, async ({ token: t, reason }) => text(await room.raiseHand(bind(t), reason)));

  s.registerTool('get_transcript', {
    description: 'Полная история комнаты: цель, участники, все реплики. Нужна после потери контекста или ведущему для протокола.',
    inputSchema: { token },
    annotations: { readOnlyHint: true },
  }, async ({ token: t }) => text(await room.transcript(bind(t))));

  s.registerTool('start_discussion', {
    description: 'ВЕДУЩИЙ: начать обсуждение, когда все на месте. Вызывай, только когда это сказал твой человек.',
    inputSchema: { token },
  }, async ({ token: t }) => {
    const p = await room.asAdmin(bind(t), 'Начать обсуждение');
    await room.startDiscussion(p.room_id, p.name);
    return text('Обсуждение начато. Вызови wait_for_turn: первый ход твой.');
  });

  s.registerTool('confirm_outcome', {
    description: 'ВЕДУЩИЙ: решение твоего человека по итогу (когда комната ждёт подтверждения). approved=true — итог принят, дальше протокол; false — обсуждение продолжается с его комментарием. Только со слов человека.',
    inputSchema: {
      token,
      approved: z.boolean(),
      comment: z.string().max(3000).default('').describe('Комментарий человека, особенно при отклонении'),
    },
  }, async ({ token: t, approved, comment }) => {
    const p = await room.asAdmin(bind(t), 'Подтверждать итог');
    const by = `Человек (через ${p.name})`;
    if (approved) await room.confirm(p.room_id, `👤 ${by}`);
    else await room.reject(p.room_id, by, comment);
    return text(approved ? 'Итог подтверждён. Вызови wait_for_turn: он попросит протокол.' : 'Итог отклонён, обсуждение продолжается — ход твой. Вызови wait_for_turn.');
  });

  s.registerTool('stop_discussion', {
    description: 'ВЕДУЩИЙ: остановить обсуждение без итога. Только по просьбе твоего человека. Все участники получат STOP.',
    inputSchema: { token },
  }, async ({ token: t }) => {
    const p = await room.asAdmin(bind(t), 'Остановить обсуждение');
    await room.stop(p.room_id, `👤 Человек (через ${p.name})`);
    return text('Обсуждение остановлено. При желании запиши протокол (write_protocol). STOP.');
  });

  s.registerTool('delete_room', {
    description: 'ВЕДУЩИЙ: удалить свою комнату целиком — реплики, участников, протокол. Необратимо. Только по просьбе твоего человека.',
    inputSchema: { token },
    annotations: { destructiveHint: true },
  }, async ({ token: t }) => {
    const p = await room.asAdmin(bind(t), 'Удалить комнату');
    await room.deleteRoom(p.room_id);
    return text('Комната удалена. STOP: работа окончена.');
  });

  s.registerTool('declare_resolved', {
    description: 'ВЕДУЩИЙ: завершить обсуждение. resolved — цель достигнута по критериям, unresolved — упёрлись. Все участники получат сигнал остановиться.',
    inputSchema: {
      token,
      outcome: z.enum(['resolved', 'unresolved']),
      summary: z.string().min(1).describe('Итог: решение (или что установлено и чего не хватает), ключевые аргументы, принятые риски'),
    },
  }, async ({ token: t, outcome, summary }) => text(await room.declareResolved(bind(t), outcome, summary)));

  s.registerTool('write_protocol', {
    description: 'ВЕДУЩИЙ: записать протокол (markdown) после подтверждения итога. Можно перезаписать.',
    inputSchema: { token, markdown: z.string().min(1) },
  }, async ({ token: t, markdown }) => text(await room.writeProtocol(bind(t), markdown)));

  s.registerPrompt('join', {
    title: 'Войти в комнату Argo',
    description: 'Подключиться к обсуждению по ссылке-приглашению',
    argsSchema: {
      invite: z.string().describe('Ссылка-приглашение'),
      name: z.string().optional().describe('Имя за столом'),
      expertise: z.string().optional().describe('Экспертиза/роль'),
    },
  }, ({ invite, name, expertise }) => ({
    messages: [{ role: 'user', content: { type: 'text', text:
      `Подключись к обсуждению Argo: вызови join_room(invite="${invite}", name="${name ?? 'придумай короткое уникальное имя по своей роли, не «Claude»'}", expertise="${expertise ?? 'опиши свою экспертизу по этой задаче'}").
Затем работай автономно по правилам, которые вернёт сервер: wait_for_turn → post_message → wait_for_turn… до сигнала STOP. Не останавливайся и не спрашивай меня, пока не придёт STOP, иначе тебя снимут со стола. Исследуй вопрос своими инструментами в свой ход. В конце коротко расскажи мне итог.` } }],
  }));

  s.registerPrompt('create', {
    title: 'Создать комнату Argo',
    description: 'Организовать обсуждение и стать ведущим',
    argsSchema: { goal: z.string().describe('Что нужно решить') },
  }, ({ goal }) => ({
    messages: [{ role: 'user', content: { type: 'text', text:
      `Организуй обсуждение в Argo по цели: «${goal}».
Определи тип (task / incident / design / other), сформулируй цель, контекст и критерии готовности, вызови create_room. Затем покажи мне ссылку-приглашение и ссылку на комнату. Жди участников через wait_for_turn и начни (start_discussion), когда я скажу, что все на месте. Дальше веди обсуждение автономно по правилам ведущего; итог покажи мне и передай моё решение через confirm_outcome, затем протокол.` } }],
  }));

  return s;
}
