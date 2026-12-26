// ===== Patternflow pattern =====
// Title:   Borrowed Light
// Family:  light
// Fabric:  fields
// Idea:    Two panes of light, one over the other, with a narrow gap between them. Half of the light is the apricot of a low sun and half the blue-green of dusk. The two are pulled opposite ways and seep through the gap, so that the panes slowly trade colours, with a skyline in each that rises, sinks and turns over.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 717; two lights as two gases in a closed box: neither is made or lost, one is heavy when the other is buoyant, and a narrow gap lets a little of them from pane to pane
// Round:   717
// ===============================
// @matrix 64x128
// @knobs Bars=-1..1, Panes=1..4, Part=-1..1, Weight=-1..1
// Knob 1: Bars. How the dark bars part the light. At 0 they are level, and the panes lie one over the other; at -1 upright, and they stand side by side; at 1 both, four in a window.
// Knob 2: Panes. How many there are, from one to four. A new one slides in from the end.
// Knob 3: Part. How the two lights part. At 0 they lie over and under each other and mix where they meet; at -1 they part to the left and the right; at 1 they keep clear of each other, with a shadow between.
// Knob 4: Weight. Who has more. At -1 the dusk has most of the light and the lower pane most of the room; at 1 the low sun and the upper pane; near the middle they share.
// Buttons: K1 tap opens the panes into one: the bars melt away for a moment, and the two lights rush past each other to the other side.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const CW = 22, CH = 52, Y0 = 12, ST = CW + 1, CELLS = ST * (CH + 1), ONE = 262144; // the light in cells of two LEDs, the row it starts at, a row of the grid, how much of each light a cell holds when it is spread evenly
const WARM = [0x000000, 0x1c1512, 0x463426, 0x8e6a4c, 0xcc9c76, 0xe4ba98, 0xf2d8be]; // what a level of the one light looks like
const COOL = [0x000000, 0x061216, 0x0f2830, 0x1f4651, 0x386874, 0x5c8a96, 0x90b2ba]; // and of the other
const BOTH = [0x000000, 0x1c1315, 0x402a2c, 0x825856, 0xbc8c82, 0xdab2a4, 0xecd4c6]; // and where there is as much of the one as of the other
const SOFT = 32, INV = Math.floor(131072 / SOFT); // how wide every edge is, eighths of an LED, and one over it
const BODY = 5760, CORNER = 32, STRIDE = Math.floor(11534336 / BODY); // half the width of a pane, 256ths of an LED; how round its corners are, eighths; cells to the LED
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
const TONE = Int32Array.from({ length: 1024 }, (_, i) => Math.min(1023, Math.floor((i * 1050) / (i + 200)))); // how bright a cell with so much light looks: twice the light is less than twice as bright
const ROUND = Int32Array.from({ length: 1025 }, (_, i) => 2048 - 2 * Math.floor(Math.sqrt(1048576 - (1024 - i) * (1024 - i)))); // how much of a row a round corner takes, by how far in the row is
const PART = Int32Array.from({ length: 1024 }, (_, i) => Math.min(65535, Math.floor(1048576 / (i * 16 + 8)))); // one over a light
const EDGE = Int32Array.from({ length: 1024 }, (_, i) => (((i * i) >> 10) * (3072 - 2 * i)) >> 10); // how the light falls off across an edge
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

const ints = (n) => new Int32Array(n);
const gas = () => ({ h: ints(CELLS), fx: ints(CELLS), fy: ints(CELLS) });
const newState = () => ({
  acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(6), warm: gas(), cool: gas(), tx: ints(CELLS), ty: ints(CELLS), px: ints(ST), py: ints(CH + 1), sx: ints(ST), sy: ints(CH + 1),
  rows: ints(3), cols: ints(3), rowDim: ints(3), colDim: ints(3), wx: 0, wy: 256, open: 0, ajar: 0, kick: 0, ax: 0, ay: 0, lit: ints(CELLS), hue: ints(CELLS), row: ints(CW + 1), tint: ints(CW + 1),
});
function place(s) { // where the bars lie, and how much each lets through
  const { k, ph, rows, cols, rowDim, colDim, px, py, sx, sy } = s, up = Math.max(0, -k[0]), shut = 256 - s.ajar, level = 256 - up, post = Math.max(0, k[0]);
  s.wx = up + ((level * post) >> 9), s.wy = level; // the way from pane to pane
  let sum = 0, at = 0;
  const own = [385, 220, 300, 250].map((v, i) => { const w = (v * clip(k[1] - i * 256, 0, 256)) >> 8, q = w + ((w * 3 * sin((ph[4] >>> 16) + i * 23000)) >> 17); sum += q; return q; });
  for (let j = 0; j < 3; j++) {
    at += own[j];
    const g = Math.floor((2048 * at) / sum) - 1024, f = g + ((k[3] * (1024 - ((g * g) >> 10)) * 3) >> 11), d = clip(k[1] - (j + 1) * 256, 0, 256); // 1024ths of the way from the middle to the edge
    rows[j] = f, rowDim[j] = (((d * level) >> 8) * shut) >> 8;
    cols[j] = mix(-130, f, up), colDim[j] = ((j ? (d * up) >> 8 : mix(post, d, up)) * shut) >> 8;
  }
  const way = (at, half, bars, dim) => { // through the side of a cell that many LEDs from the middle
    let w = 256;
    for (let j = 0; j < 3; j++) w = Math.min(w, 256 - ((clip(320 - (Math.abs(at * 256 - ((bars[j] * half) >> 2)) >> 2), 0, 256) * dim[j]) >> 8));
    return 16 + ((w * 234) >> 8);
  };
  const q = Math.max(s.wx, -k[2]); // how much of the way is sideways: light spreads four times as fast across its way as along it, and so the line where the two meet stays a line
  for (let x = 1; x < CW; x++) px[x] = way(x * 2 - CW, CW, cols, colDim), sx[x] = (px[x] * (1024 - q * 3)) >> 8;
  for (let y = 1; y < CH; y++) py[y] = way(y * 2 - CH, CH, rows, rowDim), sy[y] = (py[y] * (256 + q * 3)) >> 8;
}
const cross = (a, b, pull, open, f) => clip(((f + ((a - b) >> 3) + ((((a + b) >> 5) * pull) >> 10)) * open) >> 8, (b >> 5) - (b >> 2), (a >> 2) - (a >> 5)); // what is on its way over one side: what was already, the push of the fuller cell, and the pull, but never more than a cell has to give
function flow(s, { h, fx, fy }, across, along, aside, way) { // one light moves a tick
  const { px, py, sx, sy, tx, ty } = s, gx = ((across * s.wx * 2 + along * s.wy) >> 8) + aside, gy = (across * s.wy + along * s.wx) >> 8;
  for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) {
    if (x) { const a = h[i - 1], b = h[i], o = px[x]; fx[i] = cross(a, b, gx, o, fx[i]), tx[i] = fx[i] + ((((a - b) >> 5) * sx[x]) >> 8); }
    if (y) { const a = h[i - ST], b = h[i], o = py[y]; fy[i] = cross(a, b, gy, o, fy[i]), ty[i] = fy[i] + ((((a - b) >> 5) * sy[y]) >> 8); }
  }
  for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) h[i] += tx[i] - tx[i + 1] + ty[i] - ty[i + ST];
  s.ax = (s.ax + gx * way) & 65535, s.ay = (s.ay + gy * way) & 65535; // how far they have been carried
}
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 6; i++) ph[i] += GO[i];
  s.open -= (s.open >> 6) + (s.open > 0 ? 1 : 0), s.ajar += (s.open - s.ajar) >> 2, s.kick -= s.kick >> 5;
  const p = ph[0] >>> 16, q = ph[1] >>> 16, kick = s.kick >> 4, apart = 30 + ((Math.max(0, k[2]) * 226) >> 8), aside = Math.max(0, -k[2]);
  const wave = (p, q) => { const v = ((sin(p) * 3 + sin(q) * 2) * 3) >> 9; return mix(v, clip(v * 6, -240, 240), apart); }; // how a light is pulled, Q14
  const u = wave(p, q), v = -wave(p - 6000, q + 5000), a = mix(u, u >> 2, aside), b = mix(v, v >> 2, aside);
  flow(s, s.warm, a + kick, sin(ph[2] >>> 16) >> 8, (u * aside) >> 7, 1);
  flow(s, s.cool, b - kick, sin(ph[3] >>> 16) >> 8, (v * aside) >> 7, -1);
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
    s.open = 256, s.kick = less > 0 ? -7000 : 7000;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (s.acc >= TICK) place(s);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, ph, rows, cols, rowDim, colDim, row, tint, lit, hue, ax, ay } = s, warm = s.warm.h, cool = s.cool.h;
  const wash = 330 + Math.max(0, k[2]) * 2, grain = 9 - (Math.max(s.wx, -k[2]) >> 5), full = 270, w0 = ph[5] >>> 16, w1 = ph[3] >>> 15, w2 = ph[4] >>> 14, w3 = ph[2] >>> 15;
  for (let y = 0, i = 0; y < CH; y++, i++) { // the light is a little uneven, as in smoke, and the unevenness goes where the light goes
    const by = sin(y * 2300 - ay + w3), cy = y * 5900 - ay * 2, far = full - y;
    for (let x = 0; x < CW; x++, i++) {
      const bx = near(x * 1900 + y * 700 - ax + w2), p = near(x * 2100 + y * 2300 - ax - ay + by + w2), q = near(cy - x * 1700 + bx * 2 - w3), r = near(x * 5100 + y * 7300 - ax * 2 - ay * 2 + (by << 1) - w2);
      const a = Math.max(0, warm[i]) >> 8, b = Math.max(0, cool[i]) >> 8;
      lit[i] = TONE[clip(((((a + b) * (256 + (((p * 2 + q * 3 + r) * VEIL) >> 14))) >> 9) * far) >> 10, 0, 1023)];
      hue[i] = clip(128 + (((((a * PART[Math.min(1023, (a + b) >> 4)]) >> 12) - 128) * wash) >> 8) + (((q * 2 - p * 2 + r) * grain) >> 14) + ((k[3] * 110) >> 8), 0, 256);
    }
  }
  const thin = 22 - ((Math.max(0, k[1] - 512) * 12) >> 9); // the more bars the thinner
  const slide = (sin(ph[5] >>> 16) * 3 + sin(ph[3] >>> 16)) >> 7, post = [0, 1, 2].map((j) => (cols[j] * BODY) >> 10); // how far the panes have drifted apart to the sides, and where the upright bars are, 256ths of an LED
  const edge = (d) => EDGE[clip(512 + ((d * INV) >> 8), 0, 1023)];
  for (let y = 0; y < H; y++) {
    const v = y - Y0;
    let up = v * 8 + 4, down = 828 - v * 8, side = 256, ey = edge(Math.min(up, down)); // how far it is to the ends of the pane this row is in, and which way that one drifts
    for (let j = 0; j < 3; j++) if (rowDim[j]) {
      const d = (v * 256 - 13184 - rows[j] * 13) >> 5, far = Math.abs(d) - thin, end = far + 256 - rowDim[j];
      ey = Math.min(ey, 1024 - (((1024 - edge(far)) * rowDim[j]) >> 8));
      if (d < 0) down = Math.min(down, end); else up = Math.min(up, end);
      side = (side * (256 - ((rowDim[j] * clip(16 + (d >> 1), 0, 32)) >> 4))) >> 8;
    }
    if (ey < 60) continue; // under what the panel shows, however much light there is
    const cy = clip(v, 0, CH * 2 - 1), r0 = clip((cy - 1) >> 1, 0, CH - 1) * ST, r1 = clip((cy + 1) >> 1, 0, CH - 1) * ST, a = cy & 1 ? r0 : r1, b = cy & 1 ? r1 : r0; // two rows of cells, three parts to one
    for (let x = 0; x < CW; x++) row[x] = ((lit[a + x] * 3 + lit[b + x]) * ey) >> 10, tint[x] = hue[a + x] * 3 + hue[b + x] - 512;
    row[CW] = row[CW - 1], tint[CW] = tint[CW - 1];
    const cut = ROUND[clip(Math.min(up, down) * (1024 / CORNER), 0, 1024)], half = BODY - cut, mid = 8064 + ((slide * side) >> 8), wl = (sin(y * 800 + w1) + sin(y * 1300 - w0)) >> 13, wr = (sin(y * 700 - w1) + sin(y * 1400 + w0)) >> 13;
    for (let x = 0; x < W; x++) {
      const u = x * 256 - mid, d = ((half - Math.abs(u)) >> 5) + (u < 0 ? wl : wr);
      let ex = edge(d);
      if (ex < 60) continue;
      for (let j = 0; j < 3; j++) if (colDim[j]) ex = Math.min(ex, 1024 - (((1024 - edge(((Math.abs(u - post[j]) - cut) >> 5) - thin + 4)) * colDim[j]) >> 8));
      const at = clip((((u + BODY) * STRIDE) >> 16) - 8, 0, 335), c0 = at >> 4, f = at & 15, l = row[c0] + (((row[c0 + 1] - row[c0]) * f) >> 4);
      const n = (l * ex) >> 12;
      if (n < 60) continue;
      const t = tint[c0] + (((tint[c0 + 1] - tint[c0]) * f) >> 4), c = (t < 0 ? COLD : HOT)[n], m = ROSE[n], w = t < 0 ? Math.min(256, -t) : t >> 1; // rose where they meet
      display.setPixel(x, y, mix(m >> 16, c >> 16, w), mix((m >> 8) & 255, (c >> 8) & 255, w), mix(m & 255, c & 255, w));
    }
  }
}
