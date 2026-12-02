// Пиксель-арт офиса — второй скин. Координаты как в pixel.js: пиксели сцены, шаг 0.5 — настоящий пиксель.
import { shade, hash } from './pixel.js';

export function officeWall(ctx, x0, y0, w, h) {
  ctx.fillStyle = '#c9d2da'; ctx.fillRect(x0, y0, w, h);
  ctx.fillStyle = '#bcc6cf'; for (let x = x0 + 20; x < x0 + w; x += 40) ctx.fillRect(x, y0, 0.5, h - 22); // стыки панелей
  ctx.fillStyle = '#d6dee5'; for (let x = x0 + 20.5; x < x0 + w; x += 40) ctx.fillRect(x, y0, 0.5, h - 22);
  ctx.fillStyle = '#7d8c9a'; ctx.fillRect(x0, y0 + h - 22, w, 22); // нижняя панель
  ctx.fillStyle = '#8f9dab'; ctx.fillRect(x0, y0 + h - 22, w, 0.5);
  ctx.fillStyle = '#5e6c7a'; ctx.fillRect(x0, y0 + h - 23, w, 1); // молдинг
  ctx.fillStyle = '#3e4854'; ctx.fillRect(x0, y0 + h - 3, w, 3); // плинтус
  ctx.fillStyle = '#56626e'; ctx.fillRect(x0, y0 + h - 3, w, 0.5);
}

export function carpet(ctx, x0, y0, w, h) {
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 16) { // ковровая плитка
    const r = hash(`c${x},${y}`);
    const c = ((x / 16 + y / 8) % 2) ? '#4a5568' : '#47526a';
    ctx.fillStyle = c; ctx.fillRect(x0 + x, y0 + y, 16, 8);
    ctx.fillStyle = shade(c, -10);
    for (let k = 0; k < 5; k++) ctx.fillRect(x0 + x + (r >>> (k * 3)) % 15, y0 + y + (r >>> (k * 2 + 5)) % 7, 0.5, 0.5); // ворс
    ctx.fillStyle = shade(c, -16); ctx.fillRect(x0 + x, y0 + y, 16, 0.5); ctx.fillRect(x0 + x, y0 + y, 0.5, 8);
  }
}

/** Окно на дневной город: облака плывут, в домах мигают окна. */
export function cityWindow(ctx, x, y, w, h, t) {
  ctx.fillStyle = '#e8ecef'; ctx.fillRect(x, y, w, h);
  ctx.save(); ctx.beginPath(); ctx.rect(x + 2, y + 2, w - 4, h - 4); ctx.clip();
  ctx.fillStyle = '#8cc4ea'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  ctx.fillStyle = '#a8d4f2'; ctx.fillRect(x + 2, y + h / 2, w - 4, h / 2);
  for (let k = 0; k < 2; k++) {
    const cx = x + ((t / 300 + k * 31) % (w + 16)) - 12, cy = y + 6 + k * 7;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(cx, cy, 10, 2); ctx.fillRect(cx + 2, cy - 1.5, 5, 1.5);
  }
  for (let bx = x + 2, k = 0; bx < x + w - 2; k++) {
    const r = hash(`b${x}${k}`), bw = 6 + r % 6, bh = 10 + (r >>> 4) % (h / 2);
    const c = ['#5a7a9a', '#6a88a6', '#4e6c8a'][k % 3];
    ctx.fillStyle = c; ctx.fillRect(bx, y + h - 2 - bh, bw, bh);
    for (let wy = y + h - bh; wy < y + h - 4; wy += 3) for (let wx = bx + 1; wx < bx + bw - 1; wx += 2) {
      ctx.fillStyle = hash(`${wx}${wy}${Math.floor(t / 4000)}`) % 5 ? shade(c, 20) : '#f0e090';
      ctx.fillRect(wx, wy, 1, 1);
    }
    bx += bw + 1;
  }
  ctx.restore();
  ctx.fillStyle = '#e8ecef'; ctx.fillRect(x + w / 2 - 1, y, 2, h); // импост
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (let k = 0; k < 6; k++) ctx.fillRect(x + 6 + k, y + 4 + k * 2, 3, 0.5); // блик
  ctx.fillStyle = '#b8c0c8'; ctx.fillRect(x - 1, y + h - 1, w + 2, 2); // подоконник
}

export function ceilingLamp(ctx, x, y, w, on = true) {
  ctx.fillStyle = '#9aa4ae'; ctx.fillRect(x, y, w, 2);
  ctx.fillStyle = on ? '#fbfbf2' : '#c8ccd0'; ctx.fillRect(x + 1, y + 2, w - 2, 1);
  if (on) {
    ctx.fillStyle = 'rgba(255,255,235,0.07)';
    ctx.beginPath(); ctx.moveTo(x, y + 3); ctx.lineTo(x + w, y + 3); ctx.lineTo(x + w + 14, y + 60); ctx.lineTo(x - 14, y + 60); ctx.fill();
  }
}

export function plant(ctx, x, y) { // y — низ горшка
  ctx.fillStyle = '#b85c38'; ctx.fillRect(x, y - 7, 10, 7);
  ctx.fillStyle = '#d07850'; ctx.fillRect(x, y - 7, 10, 1); ctx.fillRect(x + 1, y - 6, 1, 6);
  ctx.fillStyle = '#8a4428'; ctx.fillRect(x + 8.5, y - 6, 1, 6);
  for (const [dx, dy, c] of [[1, -12, '#3f7a3a'], [5, -16, '#4f8f45'], [-2, -9, '#356a32'], [7, -11, '#3f7a3a'], [3, -10, '#5aa050'], [9, -14, '#4f8f45']]) {
    ctx.fillStyle = c; ctx.fillRect(x + dx, y - 7 + dy, 3, 2); ctx.fillRect(x + dx + 1, y - 7 + dy + 2, 1, -dy - 2);
  }
}

export function waterCooler(ctx, x, y, t) { // y — пол
  ctx.fillStyle = '#e4e8ec'; ctx.fillRect(x, y - 18, 10, 18);
  ctx.fillStyle = '#c4cad0'; ctx.fillRect(x + 8.5, y - 18, 1.5, 18);
  ctx.fillStyle = '#3a6ad0'; ctx.fillRect(x + 2, y - 12, 1.5, 1); ctx.fillStyle = '#d04040'; ctx.fillRect(x + 6, y - 12, 1.5, 1); // краники
  ctx.fillStyle = '#7ab8e8'; ctx.fillRect(x + 1, y - 30, 8, 12); ctx.fillRect(x + 3, y - 31, 4, 1);
  ctx.fillStyle = '#a8d4f2'; ctx.fillRect(x + 2, y - 29, 1, 10);
  const b = (t / 60) % 40;
  if (b < 12) { ctx.fillStyle = '#e8f6ff'; ctx.fillRect(x + 5, y - 19 - b, 1, 1); } // пузырь
}

/** Настенные часы с настоящим временем. */
export function clock(ctx, x, y) {
  ctx.fillStyle = '#3e4854'; ctx.fillRect(x - 5, y - 4, 10, 8); ctx.fillRect(x - 4, y - 5, 8, 10);
  ctx.fillStyle = '#f4f4ee'; ctx.fillRect(x - 4, y - 3, 8, 6); ctx.fillRect(x - 3, y - 4, 6, 8);
  const d = new Date(), hand = (a, len, c) => {
    ctx.fillStyle = c;
    for (let k = 0; k <= len; k += 0.5) ctx.fillRect(x + Math.round(Math.sin(a) * k * 2) / 2 - 0.25, y - Math.round(Math.cos(a) * k * 2) / 2 - 0.25, 0.5, 0.5);
  };
  hand(((d.getHours() % 12) + d.getMinutes() / 60) * Math.PI / 6, 2, '#20242c');
  hand(d.getMinutes() * Math.PI / 30, 3.5, '#20242c');
  hand(d.getSeconds() * Math.PI / 30, 3.5, '#d04040');
}

export function glassDoor(ctx, x, y, w, h, busy) {
  ctx.fillStyle = '#5e6c7a'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#a8c8dc'; ctx.fillRect(x + 3, y + 3, w - 6, h - 3);
  ctx.fillStyle = '#c4dcea'; for (let k = 0; k < 10; k++) ctx.fillRect(x + 6 + k, y + 8 + k * 2, 2, 0.5); // блик
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x + 3, y + h * 0.45, w - 6, 3); // матовая полоса
  ctx.fillStyle = '#d8dde2'; ctx.fillRect(x + w - 8, y + h * 0.4, 1.5, 12);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x + w - 8, y + h * 0.4, 0.5, 12);
  // табло над дверью: красное — идёт встреча, зелёное — свободно
  ctx.fillStyle = '#2a2f38'; ctx.fillRect(x + w / 2 - 6, y - 7, 12, 5);
  ctx.fillStyle = busy ? '#e04040' : '#40c060'; ctx.fillRect(x + w / 2 - 5, y - 6, 10, 3);
  ctx.fillStyle = busy ? 'rgba(255,80,80,0.15)' : 'rgba(80,220,120,0.12)'; ctx.fillRect(x + w / 2 - 10, y - 10, 20, 11);
}

export function whiteboardFrame(ctx, x, y, w, h) {
  ctx.fillStyle = '#9aa4ae'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#fbfcfd'; ctx.fillRect(x + 1.5, y + 1.5, w - 3, h - 3);
  ctx.fillStyle = '#7d8a96'; ctx.fillRect(x + 6, y + h, w - 12, 1.5); // полочка
  for (const [dx, c] of [[12, '#d04040'], [18, '#3a6ad0'], [24, '#20242c']]) { ctx.fillStyle = c; ctx.fillRect(x + dx, y + h - 0.5, 4, 1); }
}

/** Переговорный стол: светлая столешница на металлических ногах. */
export function desk(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x + 2, y + h + 12, w - 4, 1.5);
  ctx.fillStyle = '#e2ddd2'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#f4f0e8'; ctx.fillRect(x, y, w, 0.5);
  ctx.fillStyle = '#d4cec0'; for (let k = 4; k < h; k += 4) ctx.fillRect(x, y + k, w, 0.5);
  ctx.fillStyle = '#9a948a'; ctx.fillRect(x, y + h, w, 2); // кромка
  ctx.fillStyle = '#5a616c'; ctx.fillRect(x + 4, y + h + 2, w - 8, 3); // царга
  ctx.fillStyle = '#6e7580'; ctx.fillRect(x + 4, y + h + 2, w - 8, 0.5);
  for (const lx of [x + 6, x + w - 9]) {
    ctx.fillStyle = '#8a9099'; ctx.fillRect(lx, y + h + 5, 2, 8);
    ctx.fillStyle = '#b0b6be'; ctx.fillRect(lx, y + h + 5, 0.5, 8);
    ctx.fillStyle = '#5a616c'; ctx.fillRect(lx - 2, y + h + 12.5, 6, 1);
  }
}

/** Ноутбук крышкой к зрителю; включён — светится логотип и экран подсвечивает лицо. */
export function laptop(ctx, x, y, on) {
  ctx.fillStyle = '#7d848e'; ctx.fillRect(x - 1, y - 1, 10, 1);
  ctx.fillStyle = '#b8bec6'; ctx.fillRect(x, y - 7, 8, 6);
  ctx.fillStyle = '#d0d5db'; ctx.fillRect(x, y - 7, 8, 0.5); ctx.fillRect(x, y - 7, 0.5, 6);
  ctx.fillStyle = on ? '#f4f8ff' : '#9aa0a8'; ctx.fillRect(x + 3.5, y - 4.5, 1, 1);
  if (on) { ctx.fillStyle = 'rgba(160,200,255,0.10)'; ctx.fillRect(x - 2, y - 14, 12, 7); }
}

export function coffee(ctx, x, y, t) {
  ctx.fillStyle = '#f4f2ec'; ctx.fillRect(x, y - 4, 3.5, 4);
  ctx.fillStyle = '#d8d4ca'; ctx.fillRect(x + 3, y - 4, 0.5, 4);
  ctx.fillStyle = '#5a3a22'; ctx.fillRect(x + 0.5, y - 4, 2.5, 0.5);
  ctx.fillStyle = '#f4f2ec'; ctx.fillRect(x + 3.5, y - 3.5, 1, 0.5); ctx.fillRect(x + 4, y - 3.5, 0.5, 2); ctx.fillRect(x + 3.5, y - 1.5, 1, 0.5);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; // пар
  const s = Math.floor(t / 300) % 3;
  ctx.fillRect(x + 1 + (s === 1 ? 0.5 : 0), y - 5.5 - s * 0.5, 0.5, 1); ctx.fillRect(x + 2 - (s === 2 ? 0.5 : 0), y - 7 - s * 0.5, 0.5, 1);
}

export function officeChair(ctx, x, y) { // пустое кресло, y — сиденье
  ctx.fillStyle = '#2a2f38'; ctx.fillRect(x + 3, y - 11, 14, 11);
  ctx.fillStyle = '#3e4552'; ctx.fillRect(x + 3, y - 11, 14, 0.5); ctx.fillRect(x + 4, y - 10, 0.5, 9);
  ctx.fillStyle = '#20242c'; ctx.fillRect(x + 1, y, 18, 3);
  ctx.fillStyle = '#5a616c'; ctx.fillRect(x + 9, y + 3, 2, 5); ctx.fillRect(x + 3, y + 8, 14, 1);
}

/** Серверная стойка с мигающими диодами. */
export function serverRack(ctx, x, y, w, h, t) {
  ctx.fillStyle = '#1c2028'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#2e3440'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h);
  for (let k = 0, uy = y + 3; uy < y + h - 4; k++, uy += 5) {
    ctx.fillStyle = k % 3 ? '#2a303a' : '#343b48'; ctx.fillRect(x + 3, uy, w - 6, 4);
    ctx.fillStyle = '#1c2028'; for (let vx = x + 5; vx < x + w - 14; vx += 2) ctx.fillRect(vx, uy + 1, 1, 2); // решётка
    for (let d = 0; d < 3; d++) {
      const r = hash(`led${k}${d}`), blink = Math.floor(t / (90 + (r % 200))) % (2 + (r >>> 8) % 3);
      ctx.fillStyle = blink ? (d === 2 ? '#f0a030' : '#40e070') : '#1e3a28';
      ctx.fillRect(x + w - 11 + d * 2.5, uy + 1.5, 1, 1);
    }
  }
}

export function binders(ctx, x, y, n) { // y — полка
  const cols = ['#3a6ad0', '#d04040', '#40a060', '#e0b030', '#6a4a8a', '#3a8a9a'];
  for (let i = 0; i < n; i++) {
    const r = hash(`bn${x}${i}`), c = cols[r % cols.length], bh = 8 + (r >>> 4) % 3;
    ctx.fillStyle = c; ctx.fillRect(x + i * 4.5, y - bh, 4, bh);
    ctx.fillStyle = shade(c, 30); ctx.fillRect(x + i * 4.5, y - bh, 0.5, bh);
    ctx.fillStyle = '#f4f2ec'; ctx.fillRect(x + i * 4.5 + 1, y - bh + 2, 2, 2); // ярлык
  }
}
