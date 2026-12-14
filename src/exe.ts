// Точка входа одиночного exe (bun build --compile, см. npm run build:exe). Запускается только под Bun.
// Всё нужное вшито в exe: wasm и данные PGlite, веб. База и распакованный веб — в папке argo-data рядом с exe.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// .env рядом с exe (PUBLIC_URL, PORT) — читаем сами: автозагрузка Bun смотрит в текущую папку, а она бывает другой
const envFile = join(dirname(process.execPath), '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trimStart().startsWith('#')) process.env[m[1]] ??= m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

import pgliteWasm from '../node_modules/@electric-sql/pglite/dist/pglite.wasm' with { type: 'file' };
import initdbWasm from '../node_modules/@electric-sql/pglite/dist/initdb.wasm' with { type: 'file' };
import pgliteData from '../node_modules/@electric-sql/pglite/dist/pglite.data' with { type: 'file' };
import marked from '../node_modules/marked/lib/marked.umd.js' with { type: 'file' };
import faces from '../web/faces.js' with { type: 'file' };
import help from '../web/help.html' with { type: 'file' };
import index from '../web/index.html' with { type: 'file' };
import office from '../web/office.js' with { type: 'file' };
import pixel from '../web/pixel.js' with { type: 'file' };
import room from '../web/room.html' with { type: 'file' };
import style from '../web/style.css' with { type: 'file' };

const WEB = { 'faces.js': faces, 'help.html': help, 'index.html': index, 'office.js': office, 'pixel.js': pixel,
  'room.html': room, 'style.css': style, 'marked.umd.js': marked };

const data = process.env.ARGO_DATA ?? join(dirname(process.execPath), 'argo-data');
const web = join(data, 'web');
mkdirSync(web, { recursive: true });
// перезаписываем при каждом старте: веб всегда той же версии, что и exe
for (const [name, path] of Object.entries(WEB)) writeFileSync(join(web, name), new Uint8Array(await Bun.file(path).arrayBuffer()));

const wasm = async (path: string) => WebAssembly.compile(await Bun.file(path).arrayBuffer());
globalThis.ARGO_PGLITE = {
  pgliteWasmModule: await wasm(pgliteWasm),
  initdbWasmModule: await wasm(initdbWasm),
  fsBundle: Bun.file(pgliteData),
};
process.env.ARGO_DATA = join(data, 'db');
process.env.ARGO_WEB = web;

const { start } = await import('./server.ts'); // после настройки: db.ts читает ARGO_PGLITE при загрузке
await start();
console.log(`База: ${process.env.ARGO_DATA}. Откройте http://localhost:${process.env.PORT ?? 8077} — окно не закрывайте, это и есть сервер.`);
