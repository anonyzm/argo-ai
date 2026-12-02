// Пиксель-арт таверны, персонажи, выбор скина и фоновая музыка. Без ассетов: всё рисуется и синтезируется в браузере.
import { BROWS, EYES, NOSES, MOUTHS, MARKS, FACIAL_HAIR, HAIRSTYLES } from './faces.js';

// ---------- персонажи ----------

const SKINS = ['#f2c9a0', '#e0ac7e', '#c68a5a', '#8d5a3a', '#f5d9bf'];
const HAIRS = ['#2b1d0e', '#5a3418', '#c8a050', '#8a8a8a', '#a8402a', '#e8dcc0', '#1f1a2e'];
const CLOTHES = [['#2f6b8a', '#1f4a60'], ['#8a2f2f', '#5a1d1d'], ['#3f6b2f', '#2a4a1f'], ['#6b4a8a', '#4a3060'],
  ['#8a6b2f', '#60481d'], ['#2f3f7a', '#1d284f'], ['#7a5a3a', '#503820'], ['#4a7a72', '#2f504a']];
const HATS = ['#5a3418', '#2f2f3a', '#7a2f2f', '#3f5a2f', '#5a4a7a'];
// офис: рубашки и пиджаки, отделка B по центру — галстук или планка
const SUITS = [['#dfe3ea', '#aab0bc'], ['#8aaed0', '#5a7ea0'], ['#4a5060', '#30343e'], ['#2a3450', '#1a2238'],
  ['#c8b89a', '#9a8a6e'], ['#3a3a3e', '#232326'], ['#6f8f72', '#4e6a52'], ['#a0606a', '#704048']];
const TIES = ['#c03040', '#3050a0', '#40806a', '#e8e8e8', '#6a4a8a'];
const HEADPHONES = ['#2a2f38', '#e8ecef', '#d04040', '#3a6ad0'];

const IRISES = ['#3a6ad0', '#3f8a4a', '#6a4220', '#7a7a8a', '#9a6a20'];

// Спрайт 28×28 клеток; при px=1 клетка — полпикселя холста (холсты рисуются с двойной плотностью).
// Здесь голова без черт лица и волос: их кладут слоями из faces.js.
// O контур · S/s/a кожа (тон/тень/блик) · C/c/D одежда (тон/блик/тень) · B отделка
const BODY = [
  '..........OOOOOOOO..........',
  '........OOSSSSSSSSOO........',
  '.......OSSSSSSSSaaSSO.......',
  '......OSSSSSSSSSSSaSSO......',
  '......OSSSSSSSSSSSSSSO......',
  '......OSSSSSSSSSSSSSSO......',
  '.....OOSSSSSSSSSSSSSSOO.....',
  '....OSsSSSSSSSSSSSSSSsSO....',
  '....OSsSSSSSSSSSSSSSSsSO....',
  '.....OOSSSSSSSSSSSSSSOO.....',
  '......OsSSSSSSSSSSSSsO......',
  '......OsSSSSSSSSSSSSsO......',
  '.......OsSSSSSSSSSSsO.......',
  '........OOsSSSSSSsOO........',
  '..........OsSSSSsO..........',
  '.......ODDDsSSSSsDDDO.......',
  '....OODCCCCCsSSsCCCCCDOO....',
  '...ODCCCCCCCBssBCCCCCCCDO...',
  '..ODCCcCCCCCBBBBCCCCCcCCDO..',
  '..ODCcCCCCCCBBBBCCCCCCcCDO..',
  '.ODCCcCCCCCCBBBBCCCCCCcCCDO.',
  '.ODCCcCCCCCCBBBBCCCCCCcCCDO.',
  'SSODCcCCCCCCBBBBCCCCCCcCDOSS',
  'SSODCcCCCCCCBBBBCCCCCCcCDOSS',
  'ssODCcCCCCCCBBBBCCCCCCcCDOss',
  '.ODDCcCCCCCCBBBBCCCCCCcCDDO.',
  '.ODDDCCCCCCCBBBBCCCCCCCDDDO.',
  '.ODDDDDDDDDDBBBBDDDDDDDDDDO.',
];
// Наложения: [первая строка, строки]. «.» не рисуем. K/k шляпа, G/g золото, R рубин, U сапфир, Y/f перо.
const OVERLAYS = {
  crown: [-6, [
    '........G....GG....G........',
    '........GG..GGGG..GG........',
    '........GGgGGGGGGgGG........',
    '........GGGGGGGGGGGG........',
    '........GgRgGUUGgRgG........',
    '........gGGGGGGGGGGg........']],
  hood: [0, [
    '........OOOOOOOOOOOO........',
    '......OOKKKKKKKKKKKKOO......',
    '.....OKKKKKKKKKKKKKKkKO.....',
    '....OKKKKKKKKKKKKKKKKkKO....',
    '....OKKKKKKKKKKKKKKKKkKO....',
    '...OKKKk............kKKKO...',
    '...OKKKk............kKKKO...',
    '...OKKKk............kKKKO...',
    '...OKKKk............kKKKO...',
    '...OKKKk............kKKKO...',
    '...OKKKk............kKKKO...',
    '...OKKKKk..........kKKKKO...',
    '....OKKKKKk......kKKKKKO....',
    '....OKKKKKKk....kKKKKKKO....']],
  cap: [-4, [
    '..........OOOOOOOO..........',
    '........OOKKKKKKKKOO........',
    '.......OKKKKKKKKKKkKO.......',
    '......OKKKKKKKKKKKKkKO......',
    '......OkkkkkkkkkkkkkkO......',
    '....OOKKKKKKKKKKKKKKKKKKO...']],
  feather: [-6, [
    '....................YY......',
    '...................YfY......',
    '..........OOOOOOOOYfY.......',
    '........OOKKKKKKKYfYO.......',
    '.......OKKKKKKKKKYfKKO......',
    '......OKKKKKKKKKKKKkKO......',
    '...OOkkkkkkkkkkkkkkkkkkOO...',
    '....OOOOOOOOOOOOOOOOOOOO....']],
  headset: [-2, [ // офисная гарнитура ведущего: дуга, амбушюры, микрофон
    '..........OOOOOOOO..........',
    '........OOKKKKKKKKOO........',
    '.......OKO........OKO.......',
    '......OKO..........OKO......',
    '.....OKO............OKO.....',
    '.....OKO............OKO.....',
    '.....OKO............OKO.....',
    '....OKKKO..........OKKKO....',
    '...OKkKKO..........OKKkKO...',
    '...OKkKKO..........OKKkKO...',
    '...OKkKKO..........OKKkKO...',
    '....OKKKO..........OkOOO....',
    '.....OOO...........Ok.......',
    '...................OkOOO....',
    '....................OOkGO...',
    '.......................OO...']],
  phones: [-2, [ // наушники
    '..........OOOOOOOO..........',
    '........OOKKKKKKKKOO........',
    '.......OKO........OKO.......',
    '......OKO..........OKO......',
    '.....OKO............OKO.....',
    '.....OKO............OKO.....',
    '.....OKO............OKO.....',
    '....OKKKO..........OKKKO....',
    '...OKkKKO..........OKKkKO...',
    '...OKkKKO..........OKKkKO...',
    '...OKkKKO..........OKKkKO...',
    '....OKKKO..........OKKKO....',
    '.....OOO............OOO.....']],
};
for (const [k, [, rows]] of Object.entries(OVERLAYS)) console.assert(rows.every((r) => r.length === 28), k);

// ---------- скин ----------
// Скин — только оформление: таверна или офис. Выбор живёт в браузере зрителя.

export let SKIN = (() => { try { return localStorage.getItem('argo-skin') === 'tavern' ? 'tavern' : 'office'; } catch { return 'office'; } })();
const SKIN_RU = { tavern: 'таверна', office: 'офис' };

function applySkin() {
  document.documentElement.dataset.skin = SKIN;
  // подписи под скин: data-office хранит офисный вариант, исходный текст — таверна
  document.querySelectorAll('[data-office]').forEach((el) => {
    el.dataset.tavern ??= el.textContent;
    el.textContent = SKIN === 'office' ? el.dataset.office : el.dataset.tavern;
  });
}
applySkin();

/** Кнопка смены скина; onChange — перерисовать то, что рисуется не каждый кадр. */
export function setupSkin(button, onChange = () => {}) {
  const render = () => { button.textContent = `◐ ${SKIN_RU[SKIN]}`; };
  button.title = 'Сменить оформление: таверна / офис';
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    SKIN = SKIN === 'office' ? 'tavern' : 'office';
    try { localStorage.setItem('argo-skin', SKIN); } catch {}
    applySkin(); render(); onChange();
  });
  render();
}

export function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

/** Внешность по имени: одинаковая в зале и в комнате. */
export function lookOf(name, role, human = false) {
  const h = hash(name);
  const pick = (arr, shift) => arr[(h >>> shift) % arr.length];
  // черты лица — по отдельному хешу на каждую часть, чтобы сочетания не повторялись
  const part = (arr, key, plain = 0) => { const k = hash(`${name}#${key}`) % (arr.length + plain); return arr[k < arr.length ? k : 0]; };
  const face = {
    skin: pick(SKINS, 1), iris: part(IRISES, 'iris'), brows: part(BROWS, 'brows'), eyes: part(EYES, 'eyes'), nose: part(NOSES, 'nose'),
    mouth: part(MOUTHS, 'mouth'), marks: part(MARKS, 'marks', 6), facial: part(FACIAL_HAIR, 'facial', 5), hairstyle: part(HAIRSTYLES, 'hair'),
  };
  if (human) return { ...face, hair: '#3a3a3a', cloth: ['#6b6b6b', '#454545'], hat: 'hood', hatColor: '#4a4a52', trim: '#8a7a5a' };
  if (SKIN === 'office') return {
    ...face, hair: pick(HAIRS, 4), cloth: pick(SUITS, 8),
    hat: role === 'admin' ? 'headset' : [null, null, 'phones', null][(h >>> 12) % 4],
    hatColor: role === 'admin' ? '#2a2f38' : pick(HEADPHONES, 16), trim: role === 'admin' ? '#e8c040' : pick(TIES, 20),
  };
  return {
    ...face, hair: pick(HAIRS, 4), cloth: pick(CLOTHES, 8),
    hat: role === 'admin' ? 'crown' : [null, 'hood', 'cap', 'feather', null][(h >>> 12) % 5],
    hatColor: pick(HATS, 16), trim: role === 'admin' ? '#e8c040' : '#c8a868',
  };
}

/**
 * Рисует сидящего персонажа (верх туловища) в пикселях холста.
 * pose: { mouth: открыт рот, hand: поднята рука, sleep: спит, px: размер пикселя }
 */
export function drawPatron(ctx, x, y, look, pose = {}) {
  const u = (pose.px ?? 1) / 2; // клетка спрайта
  const sk = look.skin;
  const colors = {
    O: '#20140c', H: look.hair, h: shade(look.hair, -35), j: shade(look.hair, 45),
    S: sk, s: shade(sk, -28), z: shade(sk, -55), a: shade(sk, 22), n: shade(sk, -85), q: shade(sk, -55),
    E: pose.sleep ? shade(sk, -60) : '#1a1010', W: pose.sleep ? sk : '#ffffff', I: pose.sleep ? sk : look.iris,
    m: shade(sk, -45), M: '#5a1414', T: '#f2eedc', l: '#a84040', r: '#d86a5a', x: '#a85050', v: '#6a4a8a', d: '#5a4a3a',
    P: '#161616', F: '#2a2a30', L: 'rgba(190,224,240,0.45)', w: '#ffffff',
    C: look.cloth[0], c: shade(look.cloth[0], 30), D: look.cloth[1], B: look.trim,
    K: look.hatColor, k: shade(look.hatColor, -30), G: '#f0c838', g: '#b08a20', R: '#c02030', U: '#3a6ad0', Y: '#f0f0e0', f: '#b8b8a0',
  };
  const rect = (c, cx, cy, w, h) => { ctx.fillStyle = c; ctx.fillRect(x + cx * u, y + cy * u, w * u, h * u); };
  const paint = ([top, rows], col = 0, from = -99) => rows.forEach((row, ry) => {
    if (top + ry >= from) [...row].forEach((ch, rx) => { if (ch !== '.') rect(colors[ch], col + rx, top + ry, 1, 1); });
  });
  paint([0, BODY]);
  for (const f of [look.marks, look.nose, pose.mouth ? look.mouth.o : look.mouth.c, look.brows, look.eyes]) paint(f, 8);
  paint(look.facial);
  const onTop = !look.hat || look.hat === 'headset' || look.hat === 'phones'; // наушники причёску не прячут
  paint(look.hairstyle, 0, look.hat === 'hood' ? 14 : onTop ? -99 : 0); // под шляпой макушку не видно
  if (look.hat) paint(OVERLAYS[look.hat]);
  if (pose.hand) { // поднятая рука справа
    rect(colors.O, 27, -1, 6, 23);
    rect(look.skin, 28, 0, 4, 5); rect(colors.s, 31, 0, 1, 5);
    rect(colors.O, 25, 1, 2, 4); rect(look.skin, 26, 2, 1, 2);
    rect(look.trim, 28, 5, 4, 1);
    rect(look.cloth[0], 28, 6, 4, 15); rect(look.cloth[1], 30, 6, 2, 15);
  }
}
export const PATRON_W = 14;

export function shade(hex, d) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, v + d));
  return `#${((c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).padStart(6, '0')}`;
}

// ---------- обстановка ----------
// Координаты в пикселях сцены; шаг 0.5 — это настоящий пиксель холста двойной плотности.

export function stoneWall(ctx, x0, y0, w, h, base = '#3a3442') {
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  ctx.fillStyle = shade(base, -16); // раствор
  ctx.fillRect(x0, y0, w, h);
  for (let y = 0; y < h; y += 8) {
    const off = (y / 8) % 2 ? 8 : 0;
    for (let x = -off; x < w; x += 16) {
      const r = hash(`${x},${y}`);
      const c = shade(base, (r % 13) - 6);
      const bx = x0 + x + 0.5, by = y0 + y + 0.5;
      ctx.fillStyle = c; ctx.fillRect(bx, by, 15, 7);
      ctx.fillStyle = shade(c, 16); ctx.fillRect(bx, by, 15, 0.5); ctx.fillRect(bx, by, 0.5, 7);
      ctx.fillStyle = shade(c, -14); ctx.fillRect(bx, by + 6.5, 15, 0.5); ctx.fillRect(bx + 14.5, by, 0.5, 7);
      ctx.fillStyle = shade(c, 8); ctx.fillRect(bx + 2 + (r >>> 5) % 10, by + 1.5 + (r >>> 9) % 4, 0.5, 0.5);
      if (r % 7 === 0) { // трещина
        const cx = bx + 3 + (r >>> 8) % 8;
        ctx.fillStyle = shade(c, -24); ctx.fillRect(cx, by + 1.5, 2, 0.5); ctx.fillRect(cx + 1.5, by + 2, 0.5, 2); ctx.fillRect(cx + 2, by + 4, 1, 0.5);
      }
      if (r % 11 === 0) { ctx.fillStyle = '#3e5a36'; ctx.fillRect(bx + (r >>> 4) % 10, by + 6, 3, 0.5); ctx.fillRect(bx + 1 + (r >>> 4) % 10, by + 5.5, 1, 0.5); } // мох
    }
  }
  ctx.restore();
}

export function planks(ctx, x0, y0, w, h) {
  for (let y = 0; y < h; y += 6) {
    ctx.fillStyle = (y / 6) % 2 ? '#5a3a22' : '#62402a';
    ctx.fillRect(x0, y0 + y, w, 6);
    ctx.fillStyle = '#74503a'; ctx.fillRect(x0, y0 + y, w, 0.5); // кромка доски
    ctx.fillStyle = '#4a2e1a';
    for (let x = 0; x < w; x += 9) { // волокна
      const r = hash(`${x}:${y}`);
      ctx.fillRect(x0 + x + (r % 5), y0 + y + 1.5 + ((r >>> 3) % 3), 3 + ((r >>> 6) % 6), 0.5);
    }
    ctx.fillStyle = '#3e2716'; ctx.fillRect(x0, y0 + y + 5, w, 1);
    for (let x = (y * 7) % 40; x < w; x += 40) {
      ctx.fillStyle = '#3e2716'; ctx.fillRect(x0 + x, y0 + y, 1, 5);
      ctx.fillStyle = '#9a9aa4'; ctx.fillRect(x0 + x + 1.5, y0 + y + 1, 0.5, 0.5); ctx.fillRect(x0 + x + 1.5, y0 + y + 3.5, 0.5, 0.5); // гвозди
    }
  }
}

export function flame(ctx, x, y, t, size = 1) {
  const f = Math.sin(t / 90 + x) > 0 ? 1 : 0;
  const sway = Math.sin(t / 60 + x * 3) > 0 ? 0.5 : -0.5; // кончик колышется
  const h = 3 * size + f, w = 2 * size + 1, l = x - size;
  const layer = (c, inset, top) => {
    ctx.fillStyle = c;
    ctx.fillRect(l + inset, y - h + top, w - 2 * inset, h - top);
    ctx.fillRect(x + sway * (inset ? 0 : 1), y - h + top - 0.5, 1, 0.5); // язычок
  };
  layer('#c8401a', 0, 0.5);
  layer('#ff8a20', 0.5, 1);
  layer('#ffd050', size / 2 + 0.5, size + 0.5);
  ctx.fillStyle = '#fff6d0'; ctx.fillRect(x, y - size, 1, size); // сердцевина
}

export function candle(ctx, x, y, t, lit = true) {
  ctx.fillStyle = '#8a6a2a'; ctx.fillRect(x - 1, y - 1, 5, 1); // подсвечник
  ctx.fillStyle = '#d8b060'; ctx.fillRect(x - 1, y - 1, 5, 0.5);
  ctx.fillStyle = '#efe6c8'; ctx.fillRect(x, y - 5, 3, 4);
  ctx.fillStyle = '#cfc2a0'; ctx.fillRect(x + 2, y - 5, 1, 4);
  ctx.fillStyle = '#fffaf0'; ctx.fillRect(x + 0.5, y - 5, 0.5, 3);
  ctx.fillStyle = '#efe6c8'; ctx.fillRect(x - 0.5, y - 5, 0.5, 1.5); ctx.fillRect(x + 3, y - 4.5, 0.5, 1); // потёки воска
  ctx.fillStyle = '#2a1a0a'; ctx.fillRect(x + 1, y - 6, 1, 1);
  if (lit) {
    flame(ctx, x + 1, y - 6, t);
    ctx.fillStyle = 'rgba(255,200,90,0.10)';
    ctx.beginPath(); ctx.arc(x + 1.5, y - 7, 14, 0, 7); ctx.fill();
  }
}

export function mug(ctx, x, y) {
  ctx.fillStyle = '#8a6a3a'; ctx.fillRect(x, y - 5, 4, 5);
  ctx.fillStyle = '#b08c50'; ctx.fillRect(x + 0.5, y - 5, 0.5, 5);
  ctx.fillStyle = '#5a4020'; ctx.fillRect(x + 3.5, y - 5, 0.5, 5);
  ctx.fillStyle = '#4a4a52'; ctx.fillRect(x, y - 4, 4, 0.5); ctx.fillRect(x, y - 1.5, 4, 0.5); // обручи
  ctx.fillStyle = '#6a4a22'; ctx.fillRect(x + 4, y - 4.5, 1.5, 0.5); ctx.fillRect(x + 5, y - 4.5, 0.5, 3); ctx.fillRect(x + 4, y - 2, 1.5, 0.5);
  ctx.fillStyle = '#f5efe0'; ctx.fillRect(x - 0.5, y - 6, 5, 1); ctx.fillRect(x + 0.5, y - 6.5, 2.5, 0.5); ctx.fillRect(x + 1, y - 5, 0.5, 1); // пена
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 0.5, y - 6, 1, 0.5);
}

export function table(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 2, y + h + 12, w - 4, 1.5); // тень на полу
  ctx.fillStyle = '#8a5a30'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#b8804a'; ctx.fillRect(x, y, w, 0.5);
  ctx.fillStyle = '#a06a3a'; ctx.fillRect(x, y + 0.5, w, 0.5);
  ctx.fillStyle = '#6e4624';
  for (let k = 3; k < h; k += 3) ctx.fillRect(x, y + k, w, 0.5); // доски столешницы
  ctx.fillStyle = '#76502c';
  for (let k = 0; k < w; k += 7) { const r = hash(`t${k}`); ctx.fillRect(x + k + r % 4, y + 1.5 + ((r >>> 4) % (h - 2)), 3 + ((r >>> 8) % 5), 0.5); }
  ctx.fillStyle = '#5a3418'; ctx.fillRect(x, y + h, w, 5);
  ctx.fillStyle = '#6a4020'; ctx.fillRect(x, y + h, w, 0.5);
  ctx.fillStyle = '#44260f'; ctx.fillRect(x, y + h + 4, w, 1);
  for (const lx of [x + 3, x + w - 6]) {
    ctx.fillStyle = '#3e2410'; ctx.fillRect(lx, y + h + 5, 3, 8);
    ctx.fillStyle = '#5a3418'; ctx.fillRect(lx, y + h + 5, 0.5, 8);
  }
}

/** Ночное окно со звёздами и луной. */
export function nightWindow(ctx, x, y, w, h, t) {
  ctx.fillStyle = '#2a1a10'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#16223e'; ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
  ctx.fillStyle = '#1e2e52'; ctx.fillRect(x + 3, y + h - 10, w - 6, 7);
  for (let k = 0; k < 7; k++) {
    const r = hash(`s${k}`);
    ctx.fillStyle = Math.sin(t / 400 + k * 2) > 0.3 ? '#ffffff' : '#8890b0';
    ctx.fillRect(x + 3.5 + r % (w - 7), y + 3.5 + (r >>> 8) % (h - 12), 0.5, 0.5);
  }
  const mx = x + w - 13, my = y + 7;
  ctx.fillStyle = 'rgba(240,240,208,0.12)'; ctx.beginPath(); ctx.arc(mx + 2.5, my + 2.5, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#f0f0d0'; ctx.fillRect(mx, my + 0.5, 5, 4); ctx.fillRect(mx + 0.5, my, 4, 5);
  ctx.fillStyle = '#c8c8a8'; ctx.fillRect(mx + 1, my + 1.5, 1, 1); ctx.fillRect(mx + 3, my + 3, 0.5, 0.5);
  ctx.fillStyle = '#2a1a10'; ctx.fillRect(x + w / 2 - 1, y + 3, 2, h - 6); ctx.fillRect(x + 3, y + h / 2 - 1, w - 6, 2); // переплёт
  ctx.fillStyle = '#4a3020'; ctx.fillRect(x - 1, y + h - 1, w + 2, 2); // подоконник
  ctx.fillStyle = '#6a4a30'; ctx.fillRect(x - 1, y + h - 1, w + 2, 0.5);
}

export function barrel(ctx, x, y) {
  ctx.fillStyle = '#6a4020'; ctx.fillRect(x, y, 18, 18);
  ctx.fillStyle = '#7a4c28'; ctx.fillRect(x + 1, y, 16, 18);
  ctx.fillStyle = '#4e2e14'; for (let k = 3; k < 18; k += 4) ctx.fillRect(x + k, y, 0.5, 18); // клёпки
  ctx.fillStyle = '#946038'; ctx.fillRect(x + 4.5, y, 1, 18);
  ctx.fillStyle = '#3a3a3a'; ctx.fillRect(x, y + 3, 18, 2); ctx.fillRect(x, y + 13, 18, 2);
  ctx.fillStyle = '#6a6a72'; ctx.fillRect(x, y + 3, 18, 0.5); ctx.fillRect(x, y + 13, 18, 0.5);
  ctx.fillStyle = '#2a1a10'; ctx.fillRect(x + 8, y + 7, 2, 2);
  ctx.fillStyle = '#8a8a8a'; ctx.fillRect(x + 8.5, y + 7.5, 1, 0.5); // кран
}

/** Холст двойной плотности: рисуем в пикселях сцены w×h, полпикселя — настоящий пиксель. */
export function setupCanvas(canvas, w, h) {
  canvas.width = w * 2; canvas.height = h * 2;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.scale(2, 2);
  return ctx;
}

// ---------- музыка ----------
// Тихая процедурная музыка под скин. Таверна: щипковая «лютня» перебирает аккорды в ре-дорийском, «свирель» ведёт мелодию.

const PROGRESSION = [[50, 57, 62, 65], [48, 55, 60, 64], [50, 57, 62, 65], [45, 52, 57, 60],
  [50, 57, 62, 65], [48, 55, 60, 64], [53, 60, 65, 69], [45, 52, 57, 64]];
const DORIAN = [62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81];
const ARP = [0, 1, 2, 3, 2, 1]; // 3/4, восьмыми
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
// Офис: лаунж-джаз в лифте — электропиано на ii–V–I–vi, бас, тихий хай-хэт со свингом, редкие ноты вибрафона.
const OFFICE_PROG = [[38, [53, 57, 60, 64]], [43, [53, 57, 59, 64]], [36, [52, 55, 59, 62]], [45, [55, 59, 60, 64]]];
const PENTA = [72, 74, 76, 79, 81, 84];

export function setupMusic(button) {
  let ac, out, noise, timer, nextTime = 0, step = 0, deg = 4;
  let on = (() => { try { return localStorage.getItem('argo-music') !== 'off'; } catch { return true; } })();
  const EIGHTH = 60 / 72 / 2, SWING = 60 / 84 / 2;

  function init() {
    ac = new AudioContext();
    out = ac.createGain();
    out.gain.value = 0.045; // еле слышно
    const verb = ac.createConvolver();
    const len = ac.sampleRate * 2;
    const ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    verb.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.35;
    out.connect(ac.destination); out.connect(verb); verb.connect(wet); wet.connect(ac.destination);
    noise = ac.createBuffer(1, Math.floor(ac.sampleRate / 10), ac.sampleRate);
    noise.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });
  }

  function keys(m, t, vel) { // электропиано: синус с колокольным призвуком
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    for (const [mul, amp] of [[1, 1], [2, 0.18], [7, 0.03]]) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = hz(m) * mul;
      const a = ac.createGain(); a.gain.value = amp;
      o.connect(a); a.connect(g); o.start(t); o.stop(t + 2.3);
    }
    g.connect(out);
  }

  function hat(t, vel) {
    const src = ac.createBufferSource(); src.buffer = noise;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const g = ac.createGain();
    g.gain.setValueAtTime(vel, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(hp); hp.connect(g); g.connect(out); src.start(t); src.stop(t + 0.06);
  }

  function officeStep() {
    const beat = step % 8, [root, chord] = OFFICE_PROG[Math.floor(step / 8) % OFFICE_PROG.length];
    if (beat === 0 || beat === 3) chord.forEach((n) => keys(n, nextTime, beat ? 0.11 : 0.15));
    if (beat === 0 || beat === 4) pluck(root + (beat ? 7 : 0), nextTime, 0.55);
    hat(nextTime, beat % 2 ? 0.05 : 0.09);
    if (beat % 2 === 0 && Math.random() < 0.22) keys(PENTA[Math.floor(Math.random() * PENTA.length)], nextTime, 0.09);
    nextTime += SWING * (beat % 2 ? 0.8 : 1.2); // свинг
  }

  function pluck(m, t, vel) {
    const g = ac.createGain();
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    for (const [type, mul, amp] of [['triangle', 1, 1], ['sine', 2, 0.35], ['sine', 3, 0.12]]) {
      const o = ac.createOscillator(); o.type = type; o.frequency.value = hz(m) * mul;
      const a = ac.createGain(); a.gain.value = amp;
      o.connect(a); a.connect(lp); o.start(t); o.stop(t + 1.7);
    }
    lp.connect(g); g.connect(out);
  }

  function pipe(m, t, dur) {
    const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = hz(m);
    const lfo = ac.createOscillator(); lfo.frequency.value = 5;
    const depth = ac.createGain(); depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(hz(m) * 0.004, t + dur * 0.6);
    lfo.connect(depth); depth.connect(o.frequency);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.07);
    g.gain.setValueAtTime(0.28, t + dur - 0.08);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.12);
    o.connect(g); g.connect(out);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.2); lfo.stop(t + dur + 0.2);
  }

  function schedule() {
    while (nextTime < ac.currentTime + 0.4) {
      if (SKIN === 'office') { officeStep(); step++; continue; }
      const bar = Math.floor(step / 6) % PROGRESSION.length, beat = step % 6;
      const chord = PROGRESSION[bar];
      pluck(chord[ARP[beat]] - (beat === 0 ? 12 : 0), nextTime, beat === 0 ? 0.5 : 0.3);
      // свирель: в половине тактов, фраза из 2–3 нот, тянется к аккордовым звукам
      if (beat % 2 === 0 && Math.floor(step / 24) % 2 === 1 && Math.random() < 0.8) {
        deg = Math.max(0, Math.min(DORIAN.length - 1, deg + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
        if (beat === 0) {
          const tones = chord.map((n) => n % 12);
          while (!tones.includes(DORIAN[deg] % 12) && deg > 0) deg--;
        }
        pipe(DORIAN[deg] + 12, nextTime, EIGHTH * (beat === 4 ? 2 : 1.9));
      }
      nextTime += EIGHTH * (beat === 0 ? 1.04 : 1); // лёгкое rubato
      step++;
    }
  }

  function play() {
    if (!ac) init();
    ac.resume();
    nextTime = ac.currentTime + 0.1;
    clearInterval(timer);
    timer = setInterval(schedule, 150);
  }
  function pause() { clearInterval(timer); ac?.suspend(); }

  function render() {
    button.textContent = on ? '♪ музыка' : '♪ тишина';
    button.setAttribute('aria-pressed', String(on));
  }
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    on = !on;
    try { localStorage.setItem('argo-music', on ? 'on' : 'off'); } catch {}
    on ? play() : pause();
    render();
  });
  // браузер разрешает звук только после жеста пользователя
  addEventListener('pointerdown', () => { if (on && !timer) play(); }, { once: true });
  render();
}
