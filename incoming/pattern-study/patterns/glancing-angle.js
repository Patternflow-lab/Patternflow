// @matrix 64x128
// @knobs Lamps=-1..1, Graze=0..4, Soak=-1..1, Tint=0..1
const W = 64, H = 128, R = 176, OPEN = 12;
const LIGHT = [
  0,0,0, 46,0,96, 128,22,220, 206,110,255, 255,236,255,   0,0,0, 96,6,0, 226,44,0, 255,150,24, 255,244,206,
  0,0,0, 78,0,44, 214,8,92, 255,96,132, 255,232,226,     0,0,0, 84,34,0, 222,120,0, 255,196,54, 255,250,214,
  0,0,0, 84,0,8, 226,10,18, 255,110,84, 255,232,220,     0,0,0, 34,30,40, 128,122,136, 214,208,206, 255,252,242,
  0,0,0, 0,14,96, 10,70,224, 84,172,255, 232,248,255,    0,0,0, 0,56,40, 0,170,104, 116,240,160, 240,255,226,
  0,0,0, 26,28,36, 104,108,124, 200,202,208, 255,253,246, 0,0,0, 26,28,36, 104,108,124, 200,202,208, 255,253,246,
];
const STOP = [0, 70, 150, 212, 255];
const GRAZE = [200, 640, 1700, 2500, 3600];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
export function setup(params) {
  const s = params.st = { heat: new Uint8Array(W * R), hue: new Uint8Array(W * R), ink: new Uint8Array(1536), row: new Uint8Array(W * 2), k: new Int32Array(4), first: 1, lit: -1, dice: 0, us: 0, top: R, goal: R * 256, side: 0, soon: 5000, rush: 0, cool: 0, wave: 0, owe: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  s.side = draw16(s) & 1;
  for (let i = 0; i < W; i++) s.heat[i] = 1; // R mod R is row 0
}
const cell = (x, y) => (y % R) * W + (x & 63);
function drop(s) {
  const { heat, hue } = s;
  const duty = s.k[0] <= 0 ? (s.side ? 256 + s.k[0] : 0) : (s.side ? 256 : s.k[0]);
  const a = (draw16(s) & 255) < duty ? 1 : 0; // which lamp
  const g = Math.min(3, s.k[1] >> 8);
  let slope = GRAZE[g] + (((GRAZE[g + 1] - GRAZE[g]) * (s.k[1] - g * 256)) >> 8);
  slope = (slope * (224 + (draw16(s) & 63))) >> 8;
  const dx = (slope > 256 ? 256 : slope) * (a ? 1 : -1), dy = slope > 256 ? div(65536, slope) : 256;
  let x = draw16(s) & 16383, y = (s.top + 2) * 256, cx = x >> 8, cy = s.top + 2;
  for (let i = 0; i < 900; i++) {
    const nx = (x + dx) & 16383, ny = y - dy, ix = nx >> 8, iy = ny >> 8;
    if (iy < s.top - 110 || heat[cell(ix, iy)]) break;
    x = nx, y = ny, cx = ix, cy = iy;
  }
  for (let h = 0; h < 2; h++) {
    let best = -1, bx = cx, by = cy;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      if (heat[cell(cx + i, cy + j)]) continue;
      let c = !i && !j ? 1 : 0;
      for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) if (heat[cell(cx + i + u, cy + j + v)]) c += 2;
      if (c > best) best = c, bx = cx + i, by = cy + j;
    }
    if (bx === cx && by === cy) break;
    cx = bx, cy = by;
  }
  let sum = a * 510, n = 2;
  for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const z = cell(cx + u, cy + v); if (heat[z]) sum += hue[z], n++; }
  const z = cell(cx, cy);
  heat[z] = 255, hue[z] = div(sum, n);
  while (cy > s.top) { s.top++; const c = ((s.top + 5) % R) * W; for (let i = 0; i < W; i++) heat[c + i] = 0; }
}
function step(s, d) {
  if ((s.soon -= d) < 0) s.soon += 5000 + (draw16(s) >> 4), s.side ^= 1;
  const v = s.rush > 0 ? 3600 : 1250; s.rush -= d; // 256ths of a row a millisecond... per 1000
  s.goal += div(d * v, 1000);
  const late = s.goal - s.top * 256;
  s.owe += d * clip(300 + (late >> 1), 0, 1600);
  for (let n = 0; s.owe > 1000 && n < 60; n++) s.owe -= 1000, drop(s);
  if (s.owe > 1000) s.owe = 1000;
  s.cool += d * 260; const c = div(s.cool, 1000); s.cool -= c * 1000;
  for (let y = 0; y < 40; y++) { const b = ((s.top + 3 - y) % R) * W; for (let i = b; i < b + W; i++) if (s.heat[i] > 1) s.heat[i] = Math.max(1, s.heat[i] - c); }
  if (s.wave) { s.wave += d; if (s.wave > 1600) s.wave = 0; }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], first = s.first;
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); if (!first && i < 2 && Math.abs(d) > 6) s.rush = 900; }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.us, 1000); s.us -= d * 1000;
  if (first) { s.first = 0; for (let i = 0; i < 1100; i++) step(s, 33); }
  if (input && input.btnPressed && input.btnPressed[0]) s.side ^= 1, s.soon = 5000 + (draw16(s) >> 4), s.rush = 1400, s.wave = 1;
  step(s, d);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 30 + i] * (256 - f) + LIGHT[l * 30 + 30 + i] * f) >> 8;
  for (let p = 0; p < 2; p++) for (let i = 0, j = 0; i < 256; i++) { while (j < 3 && i > STOP[j + 1]) j++; const h = div((i - STOP[j]) * 256, STOP[j + 1] - STOP[j]); for (let z = 0; z < 3; z++) s.ink[(p * 256 + i) * 3 + z] = (one(p * 15 + j * 3 + z) * (256 - h) + one(p * 15 + j * 3 + 3 + z) * h) >> 8; }
}
export function draw(display, params) {
  const s = params.st, { heat, hue, ink, row } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const skin = 214 + ((s.k[2] * (s.k[2] < 0 ? 110 : 28)) >> 8), body = s.k[2] < 0 ? 20 + ((s.k[2] * 20) >> 8) : 20 + ((s.k[2] * 30) >> 8);
  let a = 0, b = W; row.fill(255);
  const base = s.goal >> 8;
  for (let y = H - 1; y >= 0; y--) {
    const d = H - 1 - y, yy = base + OPEN - d, far = 256 - ((d * 118) >> 7), ring = s.wave ? clip(70 - Math.abs(d - (s.wave >> 3)) * 5, 0, 70) : 0;
    for (let x = 0; x < W; x++) {
      const z = (yy % R) * W + x, h = yy > s.top + 4 ? 0 : heat[z];
      if (!h) { row[b + x] = 255; display.setPixel(x, y, 0, 0, 0); continue; }
      const L = ((row[a + x] * 2 + row[a + ((x + 1) & 63)] + row[a + ((x + 63) & 63)]) >> 2) * skin >> 8;
      row[b + x] = L;
      let v = ((body + ((L * L) >> 8) + ((L * 60) >> 8)) * far) >> 8; v += (ring * L) >> 7; if (h > v) v = h; if (v > 255) v = 255;
      const m = hue[z], i = v * 3, o = 768 + i;
      display.setPixel(x, y, (ink[i] * (255 - m) + ink[o] * m) >> 8, (ink[i + 1] * (255 - m) + ink[o + 1] * m) >> 8, (ink[i + 2] * (255 - m) + ink[o + 2] * m) >> 8);
    }
    const t = a; a = b, b = t;
  }
}
