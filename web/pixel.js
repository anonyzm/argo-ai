// Пиксель-арт таверны и фоновая музыка. Без ассетов: всё рисуется и синтезируется в браузере.

// ---------- персонажи ----------

const SKINS = ['#f2c9a0', '#e0ac7e', '#c68a5a', '#8d5a3a', '#f5d9bf'];
const HAIRS = ['#2b1d0e', '#5a3418', '#c8a050', '#8a8a8a', '#a8402a', '#e8dcc0', '#1f1a2e'];
const CLOTHES = [['#2f6b8a', '#1f4a60'], ['#8a2f2f', '#5a1d1d'], ['#3f6b2f', '#2a4a1f'], ['#6b4a8a', '#4a3060'],
  ['#8a6b2f', '#60481d'], ['#2f3f7a', '#1d284f'], ['#7a5a3a', '#503820'], ['#4a7a72', '#2f504a']];
const HATS = ['#5a3418', '#2f2f3a', '#7a2f2f', '#3f5a2f', '#5a4a7a'];

const BODY = [
  '....HHHHHH....',
  '...HHHHHHHH...',
  '..HHHHHHHHHH..',
  '..HSSSSSSSSH..',
  '..HSESSSSESH..',
  '..HSSSSSSSSH..',
  '...SSSMMSSS...',
  '....SSSSSS....',
  '..DCCCCCCCCD..',
  '.DCCCCBBCCCCD.',
  '.CCCCCBBCCCCC.',
  'SCCCCCBBCCCCCS',
  'SCCCCCBBCCCCCS',
  '.CCCCCBBCCCCC.',
];
// Наложения: [первая строка, строки]. «.» не рисуем.
const OVERLAYS = {
  crown: [-3, ['....G.GG.G....', '....GGGGGG....', '...GGRGGRGG...']],
  hood: [0, ['...KKKKKKKK...', '..KKKKKKKKKK..', '.KKKKKKKKKKKK.', '.KK........KK.', '.KK........KK.', '.KK........KK.', '..K........K..']],
  cap: [-2, ['....KKKKKK....', '...KKKKKKKK...', '..KKKKKKKKKKK.']],
  feather: [-3, ['..........F...', '....KKKKKF....', '...KKKKKKF....', '.KKKKKKKKKKKK.']],
  beard: [6, ['...HH....HH...', '...HHHHHHHH...', '....HHHHHH....']],
};

function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

/** Внешность по имени: одинаковая в зале и в комнате. */
export function lookOf(name, role, human = false) {
  const h = hash(name);
  const pick = (arr, shift) => arr[(h >>> shift) % arr.length];
  if (human) return { skin: pick(SKINS, 1), hair: '#3a3a3a', cloth: ['#6b6b6b', '#454545'], hat: 'hood', hatColor: '#4a4a52', beard: false, trim: '#8a7a5a' };
  return {
    skin: pick(SKINS, 1), hair: pick(HAIRS, 4), cloth: pick(CLOTHES, 8),
    hat: role === 'admin' ? 'crown' : [null, 'hood', 'cap', 'feather', null][(h >>> 12) % 5],
    hatColor: pick(HATS, 16), beard: (h >>> 20) % 3 === 0, trim: role === 'admin' ? '#e8c040' : '#c8a868',
  };
}

/**
 * Рисует сидящего персонажа (верх туловища) в пикселях холста.
 * pose: { mouth: открыт рот, hand: поднята рука, sleep: спит, px: размер пикселя }
 */
export function drawPatron(ctx, x, y, look, pose = {}) {
  const px = pose.px ?? 1;
  const colors = {
    H: look.hair, S: look.skin, E: pose.sleep ? shade(look.skin, -40) : '#1a1010', M: pose.mouth ? '#3a1010' : shade(look.skin, -30),
    C: look.cloth[0], D: look.cloth[1], B: look.trim, K: look.hatColor, G: '#f0c838', R: '#c02030', F: '#f0f0e0',
  };
  const paint = (rows, top) => rows.forEach((row, ry) => [...row].forEach((ch, rx) => {
    if (ch === '.') return;
    ctx.fillStyle = colors[ch];
    ctx.fillRect(x + rx * px, y + (top + ry) * px, px, px);
  }));
  paint(BODY, 0);
  if (look.beard) paint(OVERLAYS.beard[1], OVERLAYS.beard[0]);
  if (pose.mouth && look.beard) { ctx.fillStyle = colors.M; ctx.fillRect(x + 6 * px, y + 6 * px, 2 * px, px); }
  if (look.hat) paint(OVERLAYS[look.hat][1], OVERLAYS[look.hat][0]);
  if (pose.hand) {
    ctx.fillStyle = look.cloth[0];
    ctx.fillRect(x + 14 * px, y + 3 * px, 2 * px, 8 * px);
    ctx.fillStyle = look.skin;
    ctx.fillRect(x + 14 * px, y + 0 * px, 2 * px, 3 * px);
    ctx.fillRect(x + 13 * px, y + 1 * px, px, px);
  }
}
export const PATRON_W = 14;

export function shade(hex, d) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, v + d));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

// ---------- обстановка ----------

export function stoneWall(ctx, x0, y0, w, h, base = '#3a3442') {
  ctx.fillStyle = base;
  ctx.fillRect(x0, y0, w, h);
  for (let y = 0; y < h; y += 8) {
    const off = (y / 8) % 2 ? 8 : 0;
    for (let x = -off; x < w; x += 16) {
      ctx.fillStyle = shade(base, ((hash(`${x},${y}`) % 13) - 6));
      ctx.fillRect(x0 + x + 1, y0 + y + 1, 14, 6);
    }
  }
}

export function planks(ctx, x0, y0, w, h) {
  for (let y = 0; y < h; y += 6) {
    ctx.fillStyle = (y / 6) % 2 ? '#5a3a22' : '#62402a';
    ctx.fillRect(x0, y0 + y, w, 6);
    ctx.fillStyle = '#3e2716';
    ctx.fillRect(x0, y0 + y + 5, w, 1);
    for (let x = (y * 7) % 40; x < w; x += 40) ctx.fillRect(x0 + x, y0 + y, 1, 5);
  }
}

export function flame(ctx, x, y, t, size = 1) {
  const f = Math.sin(t / 90 + x) > 0 ? 1 : 0;
  ctx.fillStyle = '#ff8a20';
  ctx.fillRect(x - size, y - 3 * size - f, 2 * size + 1, 3 * size + f);
  ctx.fillStyle = '#ffe070';
  ctx.fillRect(x, y - 2 * size, size, 2 * size);
}

export function candle(ctx, x, y, t, lit = true) {
  ctx.fillStyle = '#efe6c8';
  ctx.fillRect(x, y - 5, 3, 5);
  ctx.fillStyle = '#2a1a0a';
  ctx.fillRect(x + 1, y - 6, 1, 1);
  if (lit) {
    flame(ctx, x + 1, y - 6, t);
    ctx.fillStyle = 'rgba(255,200,90,0.10)';
    ctx.beginPath(); ctx.arc(x + 1, y - 7, 14, 0, 7); ctx.fill();
  }
}

export function mug(ctx, x, y) {
  ctx.fillStyle = '#8a6a3a'; ctx.fillRect(x, y - 5, 4, 5);
  ctx.fillStyle = '#f5efe0'; ctx.fillRect(x, y - 6, 4, 1);
  ctx.fillStyle = '#6a4a22'; ctx.fillRect(x + 4, y - 4, 1, 3);
}

export function table(ctx, x, y, w, h) {
  ctx.fillStyle = '#8a5a30'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#a06a3a'; ctx.fillRect(x, y, w, 1);
  ctx.fillStyle = '#5a3418'; ctx.fillRect(x, y + h, w, 5);
  ctx.fillStyle = '#3e2410'; ctx.fillRect(x + 3, y + h + 5, 3, 8); ctx.fillRect(x + w - 6, y + h + 5, 3, 8);
}

export function setupCanvas(canvas, w, h) {
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

// ---------- музыка ----------
// Тихая процедурная таверна: щипковая «лютня» перебирает аккорды в ре-дорийском, «свирель» ведёт мелодию.

const PROGRESSION = [[50, 57, 62, 65], [48, 55, 60, 64], [50, 57, 62, 65], [45, 52, 57, 60],
  [50, 57, 62, 65], [48, 55, 60, 64], [53, 60, 65, 69], [45, 52, 57, 64]];
const DORIAN = [62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81];
const ARP = [0, 1, 2, 3, 2, 1]; // 3/4, восьмыми
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export function setupMusic(button) {
  let ac, out, timer, nextTime = 0, step = 0, deg = 4;
  let on = (() => { try { return localStorage.getItem('argo-music') !== 'off'; } catch { return true; } })();
  const EIGHTH = 60 / 72 / 2;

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
