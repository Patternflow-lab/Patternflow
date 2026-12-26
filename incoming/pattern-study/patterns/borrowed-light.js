// ===== Patternflow pattern =====
// Title:   Borrowed Light
// Family:  light
// Fabric:  fields
// Idea:    Evening light falls through a window and lies on the floor, half of it apricot from the sun and half sea-green from the sky. The two lean opposite ways and seep past the bars, so that the panes slowly trade colours, and turn rose where the two meet.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 717; two lights as two gases in a closed window: neither is made or lost, one is heavy when the other is buoyant, and the bars let a little of them through
// Round:   717
// ===============================
// @matrix 64x128
// @knobs Bars=-1..1, Panes=1..4, Part=-1..1, Slant=-1..1
// Knob 1: Bars. How the window is barred. At 0 it is a cross; at -1 only the upright bars are left and the panes stand side by side; at 1 only the level ones, and the panes lie one over the other.
// Knob 2: Panes. How many the bars cut it into, from one to four. A new one slides in from the end.
// Knob 3: Part. Whether the two lights keep apart. At -1 they go about together, one rose light that wanders through the panes; at 1 each has a pane to itself until they change over.
// Knob 4: Slant. Where the light comes from. At -1 it lies over to the other side, short and sharp; at 1 it is low, and lies long, thin and soft.
// Buttons: K1 tap opens the window: the bars melt away for a moment, and the two lights rush past each other to the other side.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const CW = 22, CH = 52, Y0 = 12, ST = CW + 1, CELLS = ST * (CH + 1), ONE = 262144; // the window in cells of two LEDs, the row it starts at, a row of the grid, how much of each light a cell holds when it is spread evenly
const WARM = [0x000000, 0x1e1510, 0x4c3322, 0x986c48, 0xd8a072, 0xecbe94, 0xf8dab8]; // what a level of the one light looks like
const COOL = [0x000000, 0x061a19, 0x123d3d, 0x246966, 0x4c9b8f, 0x88c1b4, 0xc0ddd0]; // and of the other
const BOTH = [0x000000, 0x1d1020, 0x42273f, 0x844c66, 0xbc7c90, 0xdaaab0, 0xecd0cc]; // and where there is as much of the one as of the other
const VEIL = 17; // how uneven the light is, 256ths for each of six waves
const GO = [2210000, 1370000, 1890000, 1130000, 990000, 830000]; // the slow angles

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const near = (a) => SIN[(a >> 6) & 1023]; // the same to the nearest entry
const ramp = (S) => Uint32Array.from({ length: 1024 }, (_, i) => {
  const n = (i * 6) >> 10, f = i * 6 - n * 1024;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = (c << 8) | (p + (((q - p) * f) >> 10)); }
  return c;
});
const HOT = ramp(WARM), COLD = ramp(COOL), ROSE = ramp(BOTH);
const TONE = Int32Array.from({ length: 1024 }, (_, i) => Math.min(1023, Math.floor((i * 980) / (i + 130)))); // how bright a cell with so much light looks: twice the light is less than twice as bright
const PART = Int32Array.from({ length: 1024 }, (_, i) => Math.min(65535, Math.floor(1048576 / (i * 16 + 8)))); // one over a light
const EDGE = Int32Array.from({ length: 1024 }, (_, i) => (((i * i) >> 10) * (3072 - 2 * i)) >> 10); // how the light falls off across an edge
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

const ints = (n) => new Int32Array(n);
const gas = () => ({ h: ints(CELLS), fx: ints(CELLS), fy: ints(CELLS) });
const newState = () => ({
  acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(6), warm: gas(), cool: gas(), tx: ints(CELLS), ty: ints(CELLS), px: ints(ST), py: ints(CH + 1),
  rows: ints(3), cols: ints(3), rowDim: ints(3), colDim: ints(3), wx: 0, wy: 256, open: 0, ajar: 0, kick: 0, ax: 0, ay: 0, lit: ints(CELLS), hue: ints(CELLS), row: ints(CW + 1), tint: ints(CW + 1),
});
function place(s) { // where the bars lie, and how much each lets through
  const { k, ph, rows, cols, rowDim, colDim, px, py } = s, up = Math.max(0, -k[0]), shut = 256 - s.ajar, level = 256 - up, post = 256 - Math.max(0, k[0]);
  s.wx = up + ((level * post) >> 9), s.wy = level; // the way from pane to pane
  let sum = 0, at = 0;
  const own = [385, 220, 300, 250].map((v, i) => { const w = (v * clip(k[1] - i * 256, 0, 256)) >> 8, q = w + ((w * sin((ph[4] >>> 16) + i * 23000)) >> 17); sum += q; return q; });
  for (let j = 0; j < 3; j++) {
    at += own[j];
    const f = Math.floor((2048 * at) / sum) - 1024, d = clip(k[1] - (j + 1) * 256, 0, 256); // 1024ths of the way from the middle to the edge
    rows[j] = f, rowDim[j] = (((d * level) >> 8) * shut) >> 8;
    cols[j] = mix(-130, f, up), colDim[j] = ((j ? (d * up) >> 8 : mix(post, d, up)) * shut) >> 8;
  }
  const way = (at, half, bars, dim) => { // through the side of a cell that many LEDs from the middle
    let w = 256;
    for (let j = 0; j < 3; j++) w = Math.min(w, 256 - ((clip(320 - (Math.abs(at * 256 - ((bars[j] * half) >> 2)) >> 2), 0, 256) * dim[j]) >> 8));
    return 40 + ((w * 210) >> 8);
  };
  for (let x = 1; x < CW; x++) px[x] = way(x * 2 - CW, CW, cols, colDim);
  for (let y = 1; y < CH; y++) py[y] = way(y * 2 - CH, CH, rows, rowDim);
}
function flow(s, { h, fx, fy }, across, along, way) { // one light moves a tick: what is on its way already, the push of the fuller cell, and the pull
  const { px, py, tx, ty } = s, gx = (across * s.wx + along * s.wy) >> 8, gy = (across * s.wy + along * s.wx) >> 8;
  for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) {
    if (x) { const a = h[i - 1], b = h[i], o = px[x]; fx[i] = ((fx[i] + (((a - b) * 122) >> 10) + ((((a + b) >> 5) * gx) >> 10)) * o) >> 8, tx[i] = fx[i] + ((((a - b) >> 5) * o) >> 8); }
    if (y) { const a = h[i - ST], b = h[i], o = py[y]; fy[i] = ((fy[i] + (((a - b) * 122) >> 10) + ((((a + b) >> 5) * gy) >> 10)) * o) >> 8, ty[i] = fy[i] + ((((a - b) >> 5) * o) >> 8); }
  }
  for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) h[i] += tx[i] - tx[i + 1] + ty[i] - ty[i + ST];
  s.ax = (s.ax + gx * way) & 65535, s.ay = (s.ay + gy * way) & 65535; // how far they have been carried
}
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 6; i++) ph[i] += GO[i];
  s.open -= (s.open >> 6) + (s.open > 0 ? 1 : 0), s.ajar += (s.open - s.ajar) >> 3, s.kick -= s.kick >> 5;
  const p = ph[0] >>> 16, q = ph[1] >>> 16, kick = s.kick >> 4, apart = Math.max(0, k[2]), along = Math.max(0, -k[2]);
  const wave = (p, q) => { const v = ((sin(p) * 3 + sin(q) * 2) * 3) >> 9; return mix(v, clip(v * 6, -420, 420), apart); }; // how a light is pulled, Q14
  const u = wave(p, q), a = mix(u, u >> 1, along), b = mix(-wave(p - 6000, q + 5000), a, along);
  flow(s, s.warm, a + kick, sin(ph[2] >>> 16) >> 7, 1);
  flow(s, s.cool, b - kick, sin(ph[3] >>> 16) >> 7, -1);
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < 6; i++) s.ph[i] = hash(seed + i);
    s.k.set(s.want);
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) s.warm.h[y * ST + x] = s.cool.h[y * ST + x] = ONE;
    place(s);
    for (let i = 0; i < 300; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) {
    let less = 0;
    for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) less += (x * 2 - 21) * s.wx + (y * 2 - 51) * s.wy > 0 ? s.warm.h[i] >> 10 : -(s.warm.h[i] >> 10);
    s.open = 256, s.kick = less > 0 ? -6000 : 6000;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (s.acc >= TICK) place(s);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, ph, rows, cols, rowDim, colDim, row, tint, lit, hue, ax, ay } = s, warm = s.warm.h, cool = s.cool.h;
  const wash = 330 + k[2] + Math.max(0, k[2]), full = 270 + ((Math.min(0, k[2]) * 60) >> 8), w0 = ph[5] >>> 16, w1 = ph[3] >>> 15, w2 = ph[4] >>> 14, w3 = ph[2] >>> 15;
  for (let y = 0, i = 0; y < CH; y++, i++) { // the light is a little uneven, as through old glass, and the unevenness goes where the light goes
    const by = sin(y * 2300 - ay + w3), cy = y * 5900 - ay * 2, far = full - y;
    for (let x = 0; x < CW; x++, i++) {
      const bx = near(x * 1900 + y * 700 - ax + w2), p = near(x * 2100 + y * 2300 - ax - ay + by + w2), q = near(cy - x * 1700 + bx * 2 - w3), r = near(x * 5100 + y * 7300 - ax * 2 - ay * 2 + (by << 1) - w2);
      const a = Math.max(0, warm[i]) >> 8, b = Math.max(0, cool[i]) >> 8;
      lit[i] = (((a + b) * (256 + (((p * 2 + q * 3 + r) * VEIL) >> 14))) >> 9) * far;
      hue[i] = clip(128 + (((((a * PART[Math.min(1023, (a + b) >> 4)]) >> 12) - 128) * wash) >> 8) + (((q * 2 - p * 2 + r) * 10) >> 14), 0, 256);
    }
  }
  const sway = ((sin(ph[5] >>> 16) * 3 + sin(ph[3] >>> 16)) * 3) >> 7, thin = 22 - ((Math.max(0, k[1] - 512) * 12) >> 9); // the sun moves on, and the more bars the thinner
  const lean = 2450 + sway + (k[3] < 0 ? k[3] * 22 : k[3] * 9), body = 4600 - ((Math.max(0, Math.abs(lean) - 2048) * 115) >> 8), low = Math.max(0, k[3]), high = Math.max(0, -k[3]); // how far it leans at the ends and half its width, 256ths of an LED
  for (let y = 0; y < H; y++) {
    const v = y - Y0, soft = mix(mix(6, 5, high), 24, low) + ((clip(v, 0, 103) * mix(mix(10, 5, high), 80, low)) >> 7), inv = Math.floor(131072 / soft); // how wide its edge is here, eighths of an LED: it blurs with the way it has come
    const edge = (d) => EDGE[clip(512 + ((d * inv) >> 8), 0, 1023)];
    let ey = edge(Math.min(v * 8 + 4, 828 - v * 8));
    for (let j = 0; j < 3; j++) if (rowDim[j]) ey = Math.min(ey, 1024 - (((1024 - edge((Math.abs(v * 256 - 13184 - rows[j] * 13) >> 5) - thin)) * rowDim[j]) >> 8));
    if (ey < 60) continue; // under what the panel shows, however much light there is
    const cy = clip(v, 0, CH * 2 - 1), r0 = clip((cy - 1) >> 1, 0, CH - 1) * ST, r1 = clip((cy + 1) >> 1, 0, CH - 1) * ST, a = cy & 1 ? r0 : r1, b = cy & 1 ? r1 : r0; // two rows of cells, three parts to one
    for (let x = 0; x < CW; x++) row[x] = (lit[a + x] * 3 + lit[b + x]) >> 2, tint[x] = hue[a + x] * 3 + hue[b + x] - 512;
    row[CW] = row[CW - 1], tint[CW] = tint[CW - 1];
    const half = (body * (1024 + (y - 64) * 3)) >> 10, mid = 8064 - ((lean * (y * 2 - 127)) >> 7), step = Math.floor(11534336 / half), wl = (sin(y * 800 + w1) + sin(y * 1300 - w0)) >> 13, wr = (sin(y * 700 - w1) + sin(y * 1400 + w0)) >> 13;
    for (let x = 0; x < W; x++) {
      const u = x * 256 - mid, d = ((half - Math.abs(u)) >> 5) + (u < 0 ? wl : wr);
      let ex = edge(d);
      if (ex < 60) continue;
      for (let j = 0; j < 3; j++) if (colDim[j]) ex = Math.min(ex, 1024 - (((1024 - edge((Math.abs(u - ((cols[j] * half) >> 10)) >> 5) - thin + 4)) * colDim[j]) >> 8));
      const at = clip((((u + half) * step) >> 16) - 8, 0, 335), c0 = at >> 4, f = at & 15, l = row[c0] + (((row[c0 + 1] - row[c0]) * f) >> 4);
      const n = (((TONE[clip(l >> 10, 0, 1023)] * ex) >> 10) * ey) >> 10;
      if (n < 60) continue;
      const t = tint[c0] + (((tint[c0 + 1] - tint[c0]) * f) >> 4), c = (t < 0 ? COLD : HOT)[n], m = ROSE[n], w = Math.abs(t) >> 1; // rose where they meet
      display.setPixel(x, y, mix(m >> 16, c >> 16, w), mix((m >> 8) & 255, (c >> 8) & 255, w), mix(m & 255, c & 255, w));
    }
  }
}
