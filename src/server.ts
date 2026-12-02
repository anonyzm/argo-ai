import express from 'express';
import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { EmptyResultSchema, isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { ZodError } from 'zod';
import { bus, initDb, pool } from './db.ts';
import { buildMcp } from './mcp.ts';
import * as room from './room.ts';

export const app = express();
app.use(express.json({ limit: '1mb' }));

// MCP-сессии нужны ради heartbeat: клиент держит GET-поток, сервер пингует его и так узнаёт об отключении.
// Состояние комнат при этом целиком в Postgres.
// shortcut: сессии в памяти процесса — при нескольких репликах нужен sticky по mcp-session-id
type Session = { transport: StreamableHTTPServerTransport; server: McpServer; tokens: Set<string>; fails: number; busy: boolean };
const sessions = new Map<string, Session>();
const PING_SEC = Number(process.env.PING_SEC ?? 15);

app.post('/mcp', async (req, res) => {
  const known = sessions.get(req.header('mcp-session-id') ?? '');
  if (known) return void await known.transport.handleRequest(req, res, req.body);
  if (isInitializeRequest(req.body)) {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id) => { sessions.set(id, s); },
    });
    // пингуем сразу при входе за стол: иначе агент, отвалившийся до первого планового пинга, ждал бы GONE_SEC
    const s: Session = { transport, server: buildMcp((t) => { s.tokens.add(t); ping(s); }), tokens: new Set(), fails: 0, busy: false };
    transport.onclose = () => { if (transport.sessionId) sessions.delete(transport.sessionId); };
    await s.server.connect(transport);
    return void await transport.handleRequest(req, res, req.body);
  }
  // Клиент без сессии или сессия потерялась (рестарт сервера): обслуживаем без состояния, просто без heartbeat.
  const server = buildMcp();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all('/mcp', async (req, res) => {
  const known = sessions.get(req.header('mcp-session-id') ?? '');
  if (known && (req.method === 'GET' || req.method === 'DELETE')) return void await known.transport.handleRequest(req, res);
  res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
});

/** Пинг по GET-потоку сессии. Ответил — её участники на связи; 4 провала подряд — сессию закрываем. */
function ping(s: Session) {
  if (s.busy) return;
  s.busy = true;
  s.server.server.request({ method: 'ping' }, EmptyResultSchema, { timeout: 10000 })
    .then(async () => { s.fails = 0; if (s.tokens.size) await room.heartbeat([...s.tokens]); },
      () => { if (++s.fails >= 4) s.transport.close(); })
    .catch(console.error)
    .finally(() => { s.busy = false; });
}
const pingAll = () => sessions.forEach(ping);

const by = (b: { by?: unknown }) => String(b?.by ?? '').trim().slice(0, 40) || 'Человек';

app.get('/api/rooms', async (_req, res) => { res.json(await room.listRooms()); });
app.post('/api/rooms', async (req, res) => {
  const { room: r } = await room.createRoom(room.RoomInput.parse(req.body));
  res.json({ id: r.id });
});
app.get('/api/rooms/:id', async (req, res) => { res.json(await room.snapshot(req.params.id)); });

app.get('/api/rooms/:id/events', async (req, res) => {
  const id = req.params.id;
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  // shortcut: шлём весь снимок комнаты на каждое изменение; при тысячах реплик перейти на дельты
  let timer: NodeJS.Timeout | undefined;
  const push = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try { res.write(`data: ${JSON.stringify(await room.snapshot(id))}\n\n`); } catch (e) { console.error(e); }
    }, 150);
  };
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  bus.on(id, push);
  push();
  req.on('close', () => { bus.off(id, push); clearInterval(ping); clearTimeout(timer); });
});

const action = (fn: (id: string, body: any) => Promise<unknown>) => async (req: express.Request, res: express.Response) => {
  await fn(String(req.params.id), req.body ?? {});
  res.json({ ok: true });
};
app.post('/api/rooms/:id/start', action((id, b) => room.startDiscussion(id, `👤 ${by(b)}`)));
app.post('/api/rooms/:id/stop', action((id, b) => room.stop(id, `👤 ${by(b)}`)));
app.post('/api/rooms/:id/confirm', action((id, b) => room.confirm(id, `👤 ${by(b)}`)));
app.post('/api/rooms/:id/reject', action((id, b) => room.reject(id, by(b), String(b.comment ?? ''))));
app.post('/api/rooms/:id/messages', action((id, b) => room.humanMessage(id, by(b), String(b.content ?? ''))));

app.get('/join/:id/:key', (req, res) => res.redirect(`/room.html?id=${encodeURIComponent(req.params.id)}`));
app.get('/vendor/marked.js', (_req, res) => res.sendFile(new URL('../node_modules/marked/lib/marked.umd.js', import.meta.url).pathname));
app.use(express.static(new URL('../web', import.meta.url).pathname));

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof room.ArgoError) return void res.status(400).json({ error: err.message });
  if (err instanceof ZodError) return void res.status(400).json({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка' });
});

export async function start(port = Number(process.env.PORT ?? 8077)) {
  await initDb();
  // сессии прошлого запуска не пережили рестарт: их heartbeat больше не придёт, живые реплики проставят свой заново
  await pool.query('UPDATE participants SET hb_at=NULL WHERE hb_at IS NOT NULL');
  setInterval(() => room.sweep().catch(console.error), 10000).unref();
  setInterval(pingAll, PING_SEC * 1000).unref();
  return new Promise<import('node:http').Server>((resolve) => {
    const srv = app.listen(port, () => { console.log(`Argo: ${room.PUBLIC_URL} (MCP: ${room.PUBLIC_URL}/mcp)`); resolve(srv); });
  });
}

if (import.meta.main) await start();
