// ===== Patternflow pattern =====
// Title:   Borrowed Light
// Family:  light
// Fabric:  fields
// Idea:    Two stones of the kind that show a landscape when they are cut and polished, one resting on the other. Half of the light in them is the apricot of a low sun and half the blue-green of dusk. The two are pulled opposite ways and seep from stone to stone, so that hills rise, sink and trade places with the sky.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 717; two lights as two gases in a closed box: neither is made or lost, one is heavy when the other is buoyant, and a narrow gap lets a little of them from stone to stone
// Round:   717
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Stones=1..4, Part=-1..1, Lean=-1..1
// Knob 1: Cut. How the stones are parted. At 0 one lies on the other; at -1 two long ones stand side by side; at 1 there are four, two by two.
// Knob 2: Stones. How many there are, from one to four in a pile. A new one slides in from the end.
// Knob 3: Part. How the two lights part. At 0 they lie over and under each other and mix where they meet; at -1 they part to the left and the right; at 1 they keep clear of each other, with a shadow between.
// Knob 4: Lean. Which way the pile leans. At -1 to the left, at 1 to the right; near the middle it stands, and sways a little.
// Buttons: K1 tap opens the stones into one: the gaps close for a moment, and the two lights rush past each other to the other side.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const CW = 22, CH = 52, Y0 = 12, ST = CW + 1, CELLS = ST * (CH + 1), ONE = 262144; // the stones in cells of two LEDs, the row it starts at, a row of the grid, how much of each light a cell holds when it is spread evenly
const WARM = [0x000000, 0x1c1512, 0x463426, 0x8e6a4c, 0xcc9c76, 0xe4ba98, 0xf2d8be]; // what a level of the one light looks like
const COOL = [0x000000, 0x061216, 0x0f2830, 0x1f4651, 0x386874, 0x5c8a96, 0x90b2ba]; // and of the other
const BOTH = [0x000000, 0x1c1315, 0x402a2c, 0x825856, 0xbc8c82, 0xdab2a4, 0xecd4c6]; // and where there is as much of the one as of the other
const SOFT = 26, INV = Math.floor(131072 / SOFT); // how wide every edge is, eighths of an LED, and one over it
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
const ROUND = Int32Array.from({ length: 1025 }, (_, i) => Math.floor(Math.sqrt(1048576 - (1024 - i) * (1024 - i)))); // the outline of a stone from its end to its middle
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };

const ints = (n) => new Int32Array(n);
const gas = () => ({ h: ints(CELLS), fx: ints(CELLS), fy: ints(CELLS) });
const newState = () => ({
  acc: 0, first: 1, k: ints(4), want: ints(4), ph: new Uint32Array(6), warm: gas(), cool: gas(), tx: ints(CELLS), ty: ints(CELLS), px: ints(ST), py: ints(CH + 1),
  rows: ints(3), cols: ints(3), rowDim: ints(3), colDim: ints(3), wx: 0, wy: 256, open: 0, ajar: 0, kick: 0, ax: 0, ay: 0, lit: ints(CELLS), hue: ints(CELLS), row: ints(CW + 1), tint: ints(CW + 1),
});
function place(s) { // where the gaps lie, and how much each lets through
  const { k, ph, rows, cols, rowDim, colDim, px, py } = s, up = Math.max(0, -k[0]), shut = 256 - s.ajar, level = 256 - up, post = Math.max(0, k[0]);
  s.wx = up + ((level * post) >> 9), s.wy = level; // the way from stone to stone
  let sum = 0, at = 0;
  const own = [360, 240, 300, 250].map((v, i) => { const w = (v * clip(k[1] - i * 256, 0, 256)) >> 8, q = w + ((w * sin((ph[4] >>> 16) + i * 23000)) >> 16); sum += q; return q; });
  for (let j = 0; j < 3; j++) {
    at += own[j];
    const f = Math.floor((2048 * at) / sum) - 1024, d = clip(k[1] - (j + 1) * 256, 0, 256); // 1024ths of the way from the middle to the edge
    rows[j] = f, rowDim[j] = (((d * level) >> 8) * shut) >> 8;
    cols[j] = mix(-130, f, up), colDim[j] = ((j ? (d * up) >> 8 : mix(post, d, up)) * shut) >> 8;
  }
  const way = (at, half, gaps, dim) => { // through the side of a cell that many LEDs from the middle
    let w = 256;
    for (let j = 0; j < 3; j++) w = Math.min(w, 256 - ((clip(320 - (Math.abs(at * 256 - ((gaps[j] * half) >> 2)) >> 2), 0, 256) * dim[j]) >> 8));
    return 16 + ((w * 234) >> 8);
  };
  for (let x = 1; x < CW; x++) px[x] = way(x * 2 - CW, CW, cols, colDim);
  for (let y = 1; y < CH; y++) py[y] = way(y * 2 - CH, CH, rows, rowDim);
}
const cross = (a, b, pull, open, f) => clip(((f + ((a - b) >> 3) + ((((a + b) >> 5) * pull) >> 10)) * open) >> 8, (b >> 5) - (b >> 2), (a >> 2) - (a >> 5)); // what is on its way over one side: what was already, the push of the fuller cell, and the pull, but never more than a cell has to give
function flow(s, { h, fx, fy }, across, along, aside, way) { // one light moves a tick
  const { px, py, tx, ty } = s, gx = ((across * s.wx + along * s.wy) >> 8) + aside, gy = (across * s.wy + along * s.wx) >> 8;
  for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) {
    if (x) { const a = h[i - 1], b = h[i], o = px[x]; fx[i] = cross(a, b, gx, o, fx[i]), tx[i] = fx[i] + ((((a - b) >> 5) * o) >> 8); }
    if (y) { const a = h[i - ST], b = h[i], o = py[y]; fy[i] = cross(a, b, gy, o, fy[i]), ty[i] = fy[i] + ((((a - b) >> 5) * o) >> 8); }
  }
  for (let y = 0, i = 0; y < CH; y++, i++) for (let x = 0; x < CW; x++, i++) h[i] += tx[i] - tx[i + 1] + ty[i] - ty[i + ST];
  s.ax = (s.ax + gx * way) & 65535, s.ay = (s.ay + gy * way) & 65535; // how far they have been carried
}
function step(s) {
  const { k, ph } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 6; i++) ph[i] += GO[i];
  s.open -= (s.open >> 6) + (s.open > 0 ? 1 : 0), s.ajar += (s.open - s.ajar) >> 2, s.kick -= s.kick >> 5;
  const p = ph[0] >>> 16, q = ph[1] >>> 16, kick = s.kick >> 4, apart = Math.max(0, k[2]), aside = Math.max(0, -k[2]);
  const wave = (p, q) => { const v = ((sin(p) * 3 + sin(q) * 2) * 3) >> 9; return mix(v, clip(v * 6, -420, 420), apart); }; // how a light is pulled, Q14
  const u = wave(p, q), v = -wave(p - 6000, q + 5000), a = mix(u, u >> 2, aside), b = mix(v, v >> 2, aside);
  flow(s, s.warm, a + kick, sin(ph[2] >>> 16) >> 7, (u * aside) >> 7, 1);
  flow(s, s.cool, b - kick, sin(ph[3] >>> 16) >> 7, (v * aside) >> 7, -1);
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
  const wash = 330 + Math.max(0, k[2]) * 2, full = 270, w0 = ph[5] >>> 16, w1 = ph[3] >>> 15, w2 = ph[4] >>> 14, w3 = ph[2] >>> 15;
  for (let y = 0, i = 0; y < CH; y++, i++) { // the light is a little uneven, as in smoke, and the unevenness goes where the light goes
    const by = sin(y * 2300 - ay + w3), cy = y * 5900 - ay * 2, far = full - y;
    for (let x = 0; x < CW; x++, i++) {
      const bx = near(x * 1900 + y * 700 - ax + w2), p = near(x * 2100 + y * 2300 - ax - ay + by + w2), q = near(cy - x * 1700 + bx * 2 - w3), r = near(x * 5100 + y * 7300 - ax * 2 - ay * 2 + (by << 1) - w2);
      const a = Math.max(0, warm[i]) >> 8, b = Math.max(0, cool[i]) >> 8;
      lit[i] = TONE[clip(((((a + b) * (256 + (((p * 2 + q * 3 + r) * VEIL) >> 14))) >> 9) * far) >> 10, 0, 1023)];
      hue[i] = clip(128 + (((((a * PART[Math.min(1023, (a + b) >> 4)]) >> 12) - 128) * wash) >> 8) + (((q * 2 - p * 2 + r) * 10) >> 14), 0, 256);
    }
  }
  const sway = (sin(ph[5] >>> 16) * 3 + sin(ph[3] >>> 16)) >> 6, thin = 22 - ((Math.max(0, k[1] - 512) * 12) >> 9); // it is never quite still, and the more gaps the thinner
  const lean = sway + k[3] * 12, tilt = Math.abs(lean), body = 6000 - (tilt >> 1); // how far it leans at the ends and half its width, 256ths of an LED
  const stone = Math.floor((body << 8) / (256 + colDim[0] + colDim[1] + colDim[2])), bend = clip(stone >> 4, 60, 300); // half the width of one stone, and over how many eighths of an LED its ends are round
  const edge = (d) => EDGE[clip(512 + ((d * INV) >> 8), 0, 1023)];
  for (let y = 0; y < H; y++) {
    const v = y - Y0;
    let up = v * 8 + 4, down = 828 - v * 8, ey = edge(Math.min(up, down)); // how far it is to the ends of the stone this row is in
    for (let j = 0; j < 3; j++) if (rowDim[j]) {
      const d = (v * 256 - 13184 - rows[j] * 13) >> 5, far = Math.abs(d) - thin, open = far + 256 - rowDim[j];
      ey = Math.min(ey, 1024 - (((1024 - edge(far)) * rowDim[j]) >> 8));
      if (d < 0) down = Math.min(down, open); else up = Math.min(up, open);
    }
    if (ey < 60) continue; // under what the panel shows, however much light there is
    const cy = clip(v, 0, CH * 2 - 1), r0 = clip((cy - 1) >> 1, 0, CH - 1) * ST, r1 = clip((cy + 1) >> 1, 0, CH - 1) * ST, a = cy & 1 ? r0 : r1, b = cy & 1 ? r1 : r0; // two rows of cells, three parts to one
    for (let x = 0; x < CW; x++) row[x] = ((lit[a + x] * 3 + lit[b + x]) * ey) >> 10, tint[x] = hue[a + x] * 3 + hue[b + x] - 512;
    row[CW] = row[CW - 1], tint[CW] = tint[CW - 1];
    const tall = clip((up + down) >> 1, 8, bend), side = 200 + ((ROUND[clip(Math.floor((Math.min(up, down) << 10) / tall), 0, 1024)] * 824) >> 10), cut = (stone * (1024 - ((side * (760 + Math.floor((264 * tall) / bend))) >> 10))) >> 10; // how much narrower the stone is here; a flat one is narrow all over
    const wide = (body * (1024 + (((y - 64) * tilt) >> 10))) >> 10, half = wide - cut, mid = 8064 - ((lean * (y * 2 - 127)) >> 7), step = Math.floor(11534336 / wide), wl = (sin(y * 800 + w1) + sin(y * 1300 - w0)) >> 13, wr = (sin(y * 700 - w1) + sin(y * 1400 + w0)) >> 13;
    for (let x = 0; x < W; x++) {
      const u = x * 256 - mid, d = ((half - Math.abs(u)) >> 5) + (u < 0 ? wl : wr);
      let ex = edge(d);
      if (ex < 60) continue;
      for (let j = 0; j < 3; j++) if (colDim[j]) ex = Math.min(ex, 1024 - (((1024 - edge(((Math.abs(u - ((cols[j] * wide) >> 10)) - cut) >> 5) - thin + 4)) * colDim[j]) >> 8));
      const at = clip((((u + wide) * step) >> 16) - 8, 0, 335), c0 = at >> 4, f = at & 15, l = row[c0] + (((row[c0 + 1] - row[c0]) * f) >> 4);
      const n = (l * ex) >> 12;
      if (n < 60) continue;
      const t = tint[c0] + (((tint[c0 + 1] - tint[c0]) * f) >> 4), c = (t < 0 ? COLD : HOT)[n], m = ROSE[n], w = t < 0 ? Math.min(256, -t) : t >> 1; // rose where they meet
      display.setPixel(x, y, mix(m >> 16, c >> 16, w), mix((m >> 8) & 255, (c >> 8) & 255, w), mix(m & 255, c & 255, w));
    }
  }
}
