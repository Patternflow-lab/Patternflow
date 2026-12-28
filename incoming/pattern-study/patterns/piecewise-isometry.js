// ===== Patternflow pattern =====
// Title:   Piecewise Isometry
// Family:  isometry
// Idea:    One sheet of light, and two round plates larger than the panel that take turns to turn. Each cuts the sheet along its rim and carries off what is inside it, and the next cuts across what the last one left. Nothing is ever stretched, so every piece keeps its size and its own slope of light, only lying another way, and there is exactly as much light as there was before the first cut
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 765, sheet 767; piecewise isometries (A. Goetz, 1996 and after) and mixing by cutting and shuffling (J. Ottino, R. Lueptow and others, 2010 and after), both from memory
// Round:   767
// ===============================
// @matrix 64x128
// @knobs Turn=-1..1, Folds=0..4, Meet=-1..1, Light=0..1
// Buttons: K1 tap brings the next plate at once and farther in, so that it cuts across the middle, and gives it a quarter of a turn
//
// Knob 1: turns the whole picture under the hand, a quarter turn each way
// Knob 2: how often the light rises and falls across the sheet. All the way down a piece is one long slope, and all the way up there are three or four to a piece, and every piece has them lying its own way. The plates come a little farther in with them, so that the cuts are not lost among them
// Knob 3: how far in the plates come. All the way down their rims only touch the corners and the sheet is nearly whole, and all the way up they meet in the middle and cut it across
// Knob 4: the light, from none to all
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, M = 9, ONE = 4096, MOST = 64; // the last nine turns are kept, 4096 is all of one, and a line across the panel is in so many stretches at most
const BEAT = 2600, NEXT = 2028, SNAP = 1600; // a plate takes 2.6 s and the other starts while it slows, and a tap's takes 1.6 s
const ROUND = 24576, REACH = 35840, ROWS = 3, MANY = 12288; // a plate goes 135 degrees, it is 140 LEDs from its middle to its rim, and a row of LEDs is asked along three lines
const STEEP = [14, 17, 22, 33, 48]; // how much the light rises in an LED, of 1024 from none to all
const DYE = [ // for each, seven steps from none to all
  0, 0, 0, 10, 14, 22, 34, 44, 62, 92, 96, 104, 190, 158, 134, 250, 214, 184, 255, 250, 240,
  0, 0, 0, 20, 14, 10, 74, 54, 30, 160, 116, 58, 232, 184, 110, 255, 228, 176, 255, 251, 236,
  0, 0, 0, 8, 0, 34, 40, 10, 110, 110, 60, 210, 216, 130, 230, 255, 206, 226, 255, 250, 250,
  0, 0, 0, 0, 14, 24, 0, 52, 72, 30, 120, 120, 180, 170, 110, 255, 212, 140, 255, 250, 228,
  0, 0, 0, 14, 14, 18, 50, 50, 58, 108, 106, 112, 176, 172, 170, 232, 226, 216, 255, 252, 246,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
function root(s, v) { // the whole part of a square root, out of a table of 256
  if (!v) return 0;
  const z = Math.clz32(v) & 30, w = (v << z) >>> 0, i = w >>> 24, a = s.roots[i];
  return (a + (((s.roots[i + 1] - a) * ((w >>> 8) & 65535)) >> 16)) >> (z >> 1);
}
export function setup(params) {
  const word = (n) => new Int32Array(n), cuts = () => ({ from: word(MOST), to: word(MOST), x: word(MOST), y: word(MOST), c: word(MOST), q: word(MOST) });
  const s = params.st = { sine: word(257), roots: word(257), ink: new Uint8Array(6144), sum: word(W * 3), k: new Int32Array([0, 512, 0, 15]), plate: word(M), at: word(M), ms: word(M), far: word(M), cx: word(M), cy: word(M), c: word(M), q: word(M), now: cuts(), then: cuts(), first: 1, lit: -1, us: 0, go: 0, clock: 0, head: 0, wait: 0, hold: 0, owe: 0, side: 0, n: 0, gx: 0, gy: 0, cos: 0, sin: 0, base: 0, step: word(4), dice: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0, x = 268435456, y = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 257; i++) { // 4096 times the square root of i, a bit at a time
    let v = i * 16777216, r = 0;
    for (let b = 4294967296; b >= 1; b /= 4) if (v >= r + b) v -= r + b, r = r / 2 + b; else r /= 2;
    s.roots[i] = r;
  }
  s.head = draw16(s), s.clock = draw16(s) * 16, s.side = draw16(s) >> 15;
  for (let i = 0; i < M; i++) begin(s, s.side), s.side ^= 1, s.ms[0] = BEAT; // it opens as if it had been at it for a while
  s.ms[0] = 700, s.wait = NEXT - 700;
}
function begin(s, plate) { // plates 0 and 1 are the two, and 2 is one of them brought by a tap
  for (let i = M - 1; i > 0; i--) s.plate[i] = s.plate[i - 1], s.at[i] = s.at[i - 1], s.ms[i] = s.ms[i - 1], s.far[i] = s.far[i - 1];
  s.plate[0] = plate, s.ms[0] = 0, s.far[0] = 3300 + (draw16(s) >> 5); // no two turns go quite as far, from eight tenths to a third over
  if (plate === 2) s.at[0] = (div(s.clock, 3) + s.side * 32768) & 65535; // it stays where it came in
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (input && input.btnPressed && input.btnPressed[0]) s.owe = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const real = div(s.us, 1000), up = steep(s), f = Math.min(3, s.k[1] >> 8), most = real * 1050 || 1;
  const { step } = s, weigh = [((up + 3072) * 120) >> 8, (STEEP[f + 1] - STEEP[f]) * 260 + ((up * 52) >> 8), (up * 116) >> 8, 0]; // how far the light goes past an LED for a 256th of a knob
  let far = 0;
  for (let i = 0; i < 4; i++) {
    const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i];
    if (s.first) s.k[i] = w, step[i] = 0; else step[i] = div(d * real, 160) || (real ? Math.sign(d) : 0);
    far += Math.abs(step[i]) * weigh[i];
  }
  for (let i = 0; i < 4; i++) s.k[i] += far > most && weigh[i] ? div(step[i] * most, far) : step[i]; // the picture follows the hand as fast as it can without a flicker
  const slow = div(Math.min(far, most) * 256, most), quick = (Math.min(4096, div(div(1500000000, up) * 256, REACH)) * (1024 - slow * 3)) >> 10; // and the plates wait for the hand
  s.first = 0;
  s.us -= real * 1000, s.clock = (s.clock + real) | 0;
  s.go += real * quick; // the oftener the light falls the slower a plate turns, so that no LED flickers
  const ms = s.go >> 12;
  s.go &= 4095, s.wait -= ms, s.hold = Math.max(0, s.hold - ms);
  for (let i = 0; i < M; i++) s.ms[i] = Math.min(BEAT, s.ms[i] + ms);
  if (s.wait <= 0) begin(s, s.side), s.side ^= 1, s.wait += NEXT;
  if (s.owe && !s.hold) begin(s, 2), s.side ^= 1, s.owe = 0, s.hold = SNAP, s.wait = Math.max(s.wait, SNAP); // the two wait for it
}
function steep(s) { // 256 to one of the 1024, in an LED
  const f = Math.min(3, s.k[1] >> 8);
  return STEEP[f] * 256 + (STEEP[f + 1] - STEEP[f]) * (s.k[1] - f * 256);
}
function lay(s) { // where every plate is now, and how far round
  const { k } = s, t = div(s.clock, 3), edge = 480 - ((Math.max(0, k[1] - 512) * 15) >> 5), past = edge - (k[2] < 0 ? k[2] : (k[2] * (edge - 64)) >> 8), far = (REACH >> 4) - past + (wave(s, div(s.clock, 5)) >> 7); // a rim comes 46 LEDs past the middle, 30 or 4, less where there are many folds, and the line they stand on goes round in three minutes and a quarter
  let later = 0;
  s.n = 0;
  for (let i = 0; i < M && later < MANY; i++) {
    const tap = s.plate[i] === 2, on = tap ? s.at[i] : t + s.plate[i] * 32768, off = tap ? (REACH >> 4) - 128 : far, u = clip(div(s.ms[i] * ONE, tap ? SNAP : BEAT), 0, ONE), e = (((u * u) >> 12) * (3 * ONE - 2 * u)) >> 12;
    const a = ((((tap ? 16384 : (ROUND * s.far[i]) >> 12) * e) >> 12) * Math.min(ONE, MANY - later)) >> 12;
    s.cx[i] = 8192 + ((off * wave(s, on)) >> 10), s.cy[i] = 16384 - ((off * wave(s, on + 16384)) >> 10), s.c[i] = wave(s, a + 16384), s.q[i] = -wave(s, a);
    later += e, s.n++;
  }
  const g = s.head + s.clock, up = steep(s);
  s.cos = wave(s, k[0] * 64 + 16384), s.sin = wave(s, k[0] * 64);
  s.gx = (wave(s, g + 16384) * up) >> 14, s.gy = (wave(s, g) * up) >> 14, s.base = 512 + div(s.clock, 12);
}
function line(s, y) { // along one line across the panel, which piece each stretch of it is in, and where that piece lay in the sheet
  let a = s.now, b = s.then, n = 1;
  a.from[0] = 0, a.to[0] = W * 256, a.c[0] = s.cos, a.q[0] = s.sin, a.x[0] = 8192 - ((8192 * s.cos + (y - 16384) * s.sin) >> 14), a.y[0] = 16384 + (((y - 16384) * s.cos - 8192 * s.sin) >> 14);
  for (let i = 0; i < s.n; i++) { // every turn is taken back, from the last to the first
    const cx = s.cx[i], cy = s.cy[i], r = REACH, c = s.c[i], q = s.q[i];
    let m = 0;
    for (let j = 0; j < n; j++) {
      const from = a.from[j], to = a.to[j], x = a.x[j], y = a.y[j], u = a.c[j], v = a.q[j], dx = x - cx, dy = y - cy, off = (dx * v - dy * u) >> 14;
      let t0 = to, t1 = to;
      if (off < r && off > -r) { // it goes through the plate, from t0 to t1
        const mid = -((dx * u + dy * v) >> 14), h = root(s, r * r - off * off);
        t0 = clip(mid - h, from, to), t1 = clip(mid + h, from, to);
      }
      const keep = (g0, g1) => { if (g1 > g0 && m < MOST) b.from[m] = g0, b.to[m] = g1, b.x[m] = x, b.y[m] = y, b.c[m] = u, b.q[m] = v, m++; };
      if (t1 <= t0) { keep(from, to); continue; }
      keep(from, t0);
      if (m < MOST) b.from[m] = t0, b.to[m] = t1, b.x[m] = cx + ((dx * c - dy * q + 8192) >> 14), b.y[m] = cy + ((dx * q + dy * c + 8192) >> 14), b.c[m] = (u * c - v * q + 8192) >> 14, b.q[m] = (u * q + v * c + 8192) >> 14, m++;
      keep(t1, to);
    }
    const w = a; a = b, b = w, n = m;
  }
  const { sum, ink, gx, gy } = s;
  for (let j = 0; j < n; j++) {
    const from = a.from[j], to = a.to[j], step = (a.c[j] * gx + a.q[j] * gy) >> 14; // the light along it rises evenly, 256 to one of the 1024
    let x = from >> 8, v = (((a.x[j] - 8192) * gx + (a.y[j] - 16384) * gy) >> 8) + ((step * (2 * x + 1)) >> 1) + s.base * 256;
    for (; x * 256 < to; x++, v += step) {
      const w = Math.min(to, x * 256 + 256) - Math.max(from, x * 256), i = ((v >> 8) & 2047) * 3;
      sum[x * 3] += ink[i] * w, sum[x * 3 + 1] += ink[i + 1] * w, sum[x * 3 + 2] += ink[i + 2] * w;
    }
  }
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (DYE[l * 21 + i] * (256 - f) + DYE[l * 21 + 21 + i] * f) >> 8;
  for (let i = 0; i < 2048; i++) { // it rises for fifteen sixteenths of the way and falls in the last, so a piece is a plane with one edge to it
    const u = i < 1920 ? div(i * 1023, 1920) : ((2048 - i) * 1023) >> 7, v = (u * (700 + ((u * 324) >> 10))) >> 10, j = div(v, 171), h = div((v - j * 171) * 256, 171); // a little darker in the middle
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = (one(j * 3 + z) * (256 - h) + one(j * 3 + 3 + z) * h) >> 8;
  }
}
export function draw(display, params) {
  const s = params.st, { sum } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  lay(s);
  for (let y = 0; y < H; y++) {
    sum.fill(0);
    for (let i = 0; i < ROWS; i++) line(s, y * 256 + 43 + i * 85);
    for (let x = 0; x < W; x++) display.setPixel(x, y, div(sum[x * 3], ROWS * 256), div(sum[x * 3 + 1], ROWS * 256), div(sum[x * 3 + 2], ROWS * 256));
  }
}
