import pg from 'pg';
import { EventEmitter } from 'node:events';
import { createPgConfig } from '@electric-sql/pglite/node-postgres';

// DATABASE_URL задан — внешний Postgres (docker compose). Нет — встроенный PGlite: Postgres в процессе,
// база в папке ARGO_DATA (memory:// — в памяти). Пул у PGlite на одно соединение, транзакции идут по очереди.
// Сборка exe кладёт сюда wasm-модули и fsBundle PGlite, которые иначе ищутся рядом с пакетом.
const EMBEDDED_OPTS = (globalThis as { ARGO_PGLITE?: object }).ARGO_PGLITE ?? {};
export const embedded = !process.env.DATABASE_URL;
export const pool = new pg.Pool(embedded
  ? createPgConfig(process.env.ARGO_DATA ?? './argo-data', EMBEDDED_OPTS)
  : { connectionString: process.env.DATABASE_URL });

// Событие с id комнаты при любом изменении в ней. Источник — Postgres LISTEN/NOTIFY,
// поэтому будит ожидающих на всех репликах сервера. Встроенный PGlite — один процесс, будим напрямую.
export const bus = new EventEmitter();
bus.setMaxListeners(0);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS rooms (
  id text PRIMARY KEY,
  title text NOT NULL,
  goal text NOT NULL,
  goal_type text NOT NULL DEFAULT 'other',
  context text NOT NULL DEFAULT '',
  done_criteria text NOT NULL DEFAULT '',
  require_confirmation boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'lobby', -- lobby|running|closing|resolved|unresolved|stopped
  round int NOT NULL DEFAULT 0,
  turn_id int,
  queue int[] NOT NULL DEFAULT '{}',
  turn_started_at timestamptz,
  outcome text,
  protocol text,
  admin_invite text NOT NULL,
  member_invite text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE TABLE IF NOT EXISTS participants (
  id serial PRIMARY KEY,
  room_id text NOT NULL REFERENCES rooms(id),
  name text NOT NULL,
  role text NOT NULL, -- admin|member
  expertise text NOT NULL DEFAULT '',
  token text NOT NULL UNIQUE,
  last_seen timestamptz NOT NULL DEFAULT now(),
  last_read int NOT NULL DEFAULT 0,
  hand_round int NOT NULL DEFAULT 0,
  UNIQUE (room_id, name)
);
CREATE TABLE IF NOT EXISTS messages (
  room_id text NOT NULL REFERENCES rooms(id),
  seq int NOT NULL,
  author_id int REFERENCES participants(id),
  author_kind text NOT NULL, -- agent|human|system
  author_name text NOT NULL,
  kind text NOT NULL,
  content text NOT NULL,
  reply_to int[] NOT NULL DEFAULT '{}',
  round int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, seq)
);
ALTER TABLE participants ADD COLUMN IF NOT EXISTS left_at timestamptz;
ALTER TABLE participants ADD COLUMN IF NOT EXISTS hb_at timestamptz;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'debate'; -- debate|team
ALTER TABLE messages ADD COLUMN IF NOT EXISTS to_names text[] NOT NULL DEFAULT '{}'; -- team: адресаты поручения, пусто — всем`;

let listener: pg.PoolClient | undefined;

export async function initDb() {
  await pool.query(SCHEMA);
  if (embedded) return;
  listener = await pool.connect();
  listener.on('notification', (n) => n.payload && bus.emit(n.payload));
  // shortcut: потеря LISTEN-соединения роняет процесс, перезапуск — на docker/k8s
  listener.on('error', (e) => { console.error('LISTEN connection lost', e); process.exit(1); });
  await listener.query('LISTEN argo');
}

export async function closeDb() {
  listener?.release();
  await pool.end();
}

export const notify = async (roomId: string) => {
  if (embedded) bus.emit(roomId);
  else await pool.query(`SELECT pg_notify('argo', $1)`, [roomId]);
};

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
