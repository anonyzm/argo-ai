import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ZodError } from 'zod';
import { bus, initDb } from './db.ts';
import { buildMcp } from './mcp.ts';
import * as room from './room.ts';

export const app = express();
app.use(express.json({ limit: '1mb' }));

// MCP без сессий: каждый запрос — свой сервер, состояние в Postgres. Готово к нескольким репликам.
app.post('/mcp', async (req, res) => {
  const server = buildMcp();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all('/mcp', (_req, res) => {
  res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
});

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
  return new Promise<import('node:http').Server>((resolve) => {
    const srv = app.listen(port, () => { console.log(`Argo: ${room.PUBLIC_URL} (MCP: ${room.PUBLIC_URL}/mcp)`); resolve(srv); });
  });
}

if (import.meta.main) await start();
