// @matrix 64x128
// @knobs Lamps=-1..1, Graze=0..4, Soak=-1..1, Tint=0..1
const W = 64, H = 128, R = 176, OPEN = 14, FLY = 256, SHOW = 5, FAST = 150, SWEEP = 6, DIM = 58;
const LIGHT = [
  0,0,0, 38,30,58, 146,132,142, 236,222,204, 255,250,238,   0,0,0, 92,0,14, 236,14,14, 255,104,58, 255,228,206,
  0,0,0, 78,0,44, 214,8,92, 255,96,132, 255,232,226,   0,0,0, 4,30,54, 20,112,168, 130,208,236, 240,252,255,
  0,0,0, 70,28,0, 206,104,0, 255,190,60, 255,248,214,   0,0,0, 6,10,96, 26,52,226, 92,150,255, 226,240,255,
  0,0,0, 0,50,44, 0,160,120, 110,240,190, 236,255,240,   0,0,0, 40,0,92, 118,24,220, 196,120,255, 252,236,255,
  0,0,0, 38,30,58, 146,132,142, 236,222,204, 255,250,238,   0,0,0, 38,30,58, 146,132,142, 236,222,204, 255,250,238,
];
const STOP = [0, 70, 150, 212, 255];
const GRAZE = [300, 760, 1700, 2500, 3600];
const LEAN = [-430, 340, -120];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
export function setup(params) {
  const s = params.st = { heat: new Uint8Array(W * R), fly: new Int32Array(FLY * 5), at: 0, hue: new Uint8Array(W * R), ink: new Uint8Array(1536), row: new Uint8Array(W * 2), k: new Int32Array(4), first: 1, lit: -1, dice: 0, us: 0, top: R, goal: R * 256, side: 0, lean: 0, turn: 0, since: 0, on: new Int32Array(H), soon: 5000, rush: 0, cool: 0, wave: 0, owe: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  s.side = draw16(s) & 1, s.turn = draw16(s) % 3;
  for (let i = 0; i < W; i++) s.heat[i] = 2; // R mod R is row 0
}
const cell = (x, y) => (y % R) * W + (x & 63);
function leg(s) { // the other lamp takes over, from an angle of its own
  s.side ^= 1;
  const r = draw16(s) & 1023;
  s.turn = (s.turn + 1) % 3, s.lean = LEAN[s.turn] + (r >> 3) - 64, s.soon = 4200 + r * 4, s.since = 0;
}
const duties = (s) => (s.k[0] <= 0 ? (s.side ? 256 + s.k[0] : 0) : s.side ? 256 : s.k[0]); // how much of what comes in is from the second lamp
function drop(s) {
  const { heat, hue } = s, duty = duties(s);
  const a = (draw16(s) & 255) < duty ? 1 : 0; // which lamp
  const k = clip(s.k[1] + s.lean, 0, 1024), g = Math.min(3, k >> 8);
  let slope = GRAZE[g] + (((GRAZE[g + 1] - GRAZE[g]) * (k - g * 256)) >> 8);
  slope = (slope * (224 + (draw16(s) & 63))) >> 8;
  const dx = (slope > 256 ? 256 : slope) * (a ? 1 : -1), dy = slope > 256 ? div(65536, slope) : 256;
  let x = draw16(s) & 16383, y = (s.top + 2) * 256, cx = x >> 8, cy = s.top + 2;
  for (let i = 0; i < 900; i++) {
    const nx = (x + dx) & 16383, ny = y - dy, ix = nx >> 8, iy = ny >> 8;
    if (iy < s.top - 56 || heat[cell(ix, iy)]) break;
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
  hue[z] = div(sum, n);
  const f = s.at * 5; s.at = (s.at + 1) % FLY;
  if (s.fly[f + 4] > 0) heat[s.fly[f]] = 255;
  heat[z] = 1, s.fly[f] = z, s.fly[f + 1] = ((cx & 63) << 8) + 128, s.fly[f + 2] = cy * 256 + 128, s.fly[f + 3] = a ? dy : -dy, s.fly[f + 4] = s.first ? 1 : 300 + (draw16(s) & 127);
  while (cy > s.top) { s.top++; const c = ((s.top + 5) % R) * W; for (let i = 0; i < W; i++) heat[c + i] = 0; }
}
function step(s, d) {
  if ((s.soon -= d) < 0) leg(s);
  const v = s.rush > 0 ? 3000 : 1300; s.rush -= d; // 256ths of a row a millisecond... per 1000
  s.goal += div(d * v, 1000);
  const late = s.goal - s.top * 256;
  s.owe += d * clip(300 + (late >> 1), 0, 1600);
  for (let n = 0; s.owe > 1000 && n < 60; n++) s.owe -= 1000, drop(s);
  if (s.owe > 1000) s.owe = 1000;
  s.cool += d * 260; const c = div(s.cool, 1000); s.cool -= c * 1000;
  for (let y = 0; y < 64; y++) { const b = ((s.top + 3 - y) % R) * W; for (let i = b; i < b + W; i++) if (s.heat[i] > 2) s.heat[i] = Math.max(2, s.heat[i] - c); }
  for (let f = 0; f < FLY * 5; f += 5) if (s.fly[f + 4] > 0 && (s.fly[f + 4] -= d) <= 0) s.heat[s.fly[f]] = 255;
  s.since = Math.min(4000, s.since + d); // the light of the lamp that is on goes up the panel, and the other one's goes down behind it
  const duty = duties(s) << 6;
  for (let i = 0; i < H && i * SWEEP <= s.since; i++) { const far = duty - s.on[i]; s.on[i] += div(far * d, 420); }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], first = s.first;
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); if (!first && i < 2 && Math.abs(d) > 6) s.rush = 900; }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.us, 1000); s.us -= d * 1000;
  if (first) { for (let i = 0; i < 1100; i++) step(s, 33); s.first = 0; }
  if (input && input.btnPressed && input.btnPressed[0]) leg(s), s.rush = 1400;
  step(s, d);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 30 + i] * (256 - f) + LIGHT[l * 30 + 30 + i] * f) >> 8;
  for (let p = 0; p < 2; p++) for (let i = 0, j = 0; i < 256; i++) { while (j < 3 && i > STOP[j + 1]) j++; const h = div((i - STOP[j]) * 256, STOP[j + 1] - STOP[j]); for (let z = 0; z < 3; z++) s.ink[(p * 256 + i) * 3 + z] = (one(p * 15 + j * 3 + z) * (256 - h) + one(p * 15 + j * 3 + 3 + z) * h) >> 8; }
}
export function draw(display, params) {
  const s = params.st, { heat, hue, ink, row } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const skin = 230 + ((s.k[2] * (s.k[2] < 0 ? 120 : 12)) >> 8), body = s.k[2] < 0 ? 20 + ((s.k[2] * 20) >> 8) : 20 + ((s.k[2] * 14) >> 8);
  let a = 0, b = W; row.fill(255);
  const base = s.goal >> 8;
  for (let y = H - 1; y >= 0; y--) {
    const d = H - 1 - y, yy = base + OPEN - d, far = 256 - ((d * 92) >> 7), on = s.on[d] >> 6;
    for (let x = 0; x < W; x++) {
      const z = (yy % R) * W + x, h = yy > s.top + 4 ? 0 : heat[z];
      if (h < 2) {
        row[b + x] = 255;
        let g = 0, m = 0; for (let u = 1; u < 3 && !g; u++) { const q = ((yy - u + R) % R) * W + x; if (yy - u <= s.top + 4 && heat[q] > 1) m = hue[q], g = ((u < 2 ? 62 : 26) * far) >> 8, g = (g * (DIM + (((256 - DIM) * (m * on + (255 - m) * (256 - on))) >> 16))) >> 8; }
        const i = g * 3, o = 768 + i;
        display.setPixel(x, y, (ink[i] * (255 - m) + ink[o] * m) >> 8, (ink[i + 1] * (255 - m) + ink[o + 1] * m) >> 8, (ink[i + 2] * (255 - m) + ink[o + 2] * m) >> 8); continue;
      }
      const L = ((row[a + x] * 2 + row[a + ((x + 1) & 63)] + row[a + ((x + 63) & 63)]) >> 2) * skin >> 8;
      row[b + x] = L;
      let v = ((body + ((L * L) >> 9) + ((L * 148) >> 8)) * far) >> 8; const m = hue[z]; v = (v * (DIM + (((256 - DIM) * (m * on + (255 - m) * (256 - on))) >> 16))) >> 8; if (h > v) v = h; if (v > 255) v = 255;
      const i = v * 3, o = 768 + i;
      display.setPixel(x, y, (ink[i] * (255 - m) + ink[o] * m) >> 8, (ink[i + 1] * (255 - m) + ink[o + 1] * m) >> 8, (ink[i + 2] * (255 - m) + ink[o + 2] * m) >> 8);
    }
    const t = a; a = b, b = t;
  }
  let room = 14;
  for (let i = 0; i < FLY && room; i += SHOW) { // the grains on their way in
    const f = i * 5, t = s.fly[f + 4]; if (t <= 0) continue; room--;
    const dy = Math.abs(s.fly[f + 3]), sgn = s.fly[f + 3] > 0 ? 1 : -1;
    for (let q = 0; q < 6; q++) {
      const n = div((t + q * 7) * FAST, 1000), x = ((s.fly[f + 1] >> 8) - sgn * n) & 63, y = H - 1 - (base + OPEN - ((s.fly[f + 2] + n * dy) >> 8));
      if (y < 0 || y >= H) continue;
      const v = 168 - q * 26, i3 = (sgn > 0 ? 768 : 0) + v * 3;
      display.setPixel(x, y, ink[i3], ink[i3 + 1], ink[i3 + 2]);
    }
  }
}
