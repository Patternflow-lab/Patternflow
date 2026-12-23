// ===== Patternflow pattern =====
// Title:   Filigree
// Family:  sim
// Idea:    One loop of light, folded over on itself again and again until it is lace.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 684
// Round:   684
// ===============================
// @matrix 64x128
// @knobs Folds=-1..1, Weave=0..4, Open=-1..1, Side=-1..1
//
// Knob 1: Folds.
// Knob 2: Weave.
// Knob 3: Open.
// Knob 4: Side.
// Buttons: K1 tap

const W = 64, H = 128, N = W * H, CELLS = N / 4;
const TICK = 33333; // microseconds
const CHAINS = 200, SKIP = 6, KEEP = 34; // points dropped into the map each tick, folds before one is seen, folds it is then seen for
const FULL = 65535, SWELL = 60;
const RATE = [1140000, 1890000, 1400000, 2330000, 990000, 1640000, 1610000, 2670000, 1300000, 2010000]; // the slow clocks, 2^32 to a turn
const GOAL = 330000, GOLD = [255, 196, 120], ROSE = [230, 40, 90];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int16Array(2048); // Q14, Bhaskara's rational sine
for (let i = 0; i < 1024; i++) {
  const v = i * (1024 - i), q = Math.floor((v * 65536) / (5 * 1048576 / 4 - v)); // 16 v / (5 pi^2 - 4 v), with half a turn 1024
  SIN[i] = Math.min(16384, q);
  SIN[i + 1024] = -SIN[i];
}
const HUE = new Uint32Array(33), TONE = new Uint32Array(1024);
for (let i = 0; i <= 32; i++) HUE[i] = [0, 1, 2].reduce((c, k) => c * 256 + ROSE[k] + (((GOLD[k] - ROSE[k]) * i) >> 5), 0);
for (let i = 0, e = 16777216; i < 1024; i++) {
  // light by the points an LED holds: e falls away, and a fold is whiter than a veil
  const v = 65536 - (e >> 8), l = Math.floor((v * Math.floor(Math.sqrt(v * 65536))) / 65536), w = Math.max(0, l - 39322) >> 7, h = (w * w * 179) >> 16;
  TONE[i] = (((Math.min(255, (l * 9) >> 11) * (255 - h)) >> 8) << 8) | h;
  e -= Math.floor((e * 171) / 16384);
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function next(s) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  return (s.rs = r);
}
function newState() {
  return { rs: 1, acc: 0, D: new Uint16Array(N), M: new Uint16Array(CELLS), C: new Uint16Array(CELLS), ph: new Uint32Array(10), a: 0, b: 0, c: 0, e: 0, g: 256, sum: 0, k: [0, 512, 0, 15], turn: 0, spin: 0, goal: 0, quick: 8 };
}
const wander = (s, i, by) => ((SIN[s.ph[i] >>> 21] * 5 + SIN[s.ph[i + 1] >>> 21] * 3) * by) >> 17; // up to by, either way
// one point of light, shared between the four LEDs it falls among
function drop(s, x, y, z, V) {
  const u = 252 + ((y * V.uy + z * V.uz) >> 17), v = 508 + ((x * V.vx) >> 14); // 8ths of an LED
  if (u < 0 || v < 0 || u >= 504 || v >= 1016) return;
  const { D, M, C } = s, i = u >> 3, j = v >> 3, f = u & 7, g = v & 7, o = j * W + i, q = (j >> 1) * 32 + (i >> 1);
  let t = D[o] + (8 - f) * (8 - g);
  D[o] = t > FULL ? FULL : t;
  t = D[o + 1] + f * (8 - g);
  D[o + 1] = t > FULL ? FULL : t;
  t = D[o + W] + (8 - f) * g;
  D[o + W] = t > FULL ? FULL : t;
  t = D[o + W + 1] + f * g;
  D[o + W + 1] = t > FULL ? FULL : t;
  if (M[q] < 65000) M[q] += 16, C[q] += clip(8 + ((z * V.h) >> 22), 0, 16);
}
function step(s) {
  const { D, M, C, ph } = s, k = s.k;
  for (let i = 0; i < 10; i++) ph[i] = ph[i] + RATE[i];
  // a tap turns the lace half way round, on a soft spring
  s.spin += ((s.goal - s.turn) - s.spin * 64) >> 10, s.turn += s.spin; // 256ths of a 2048th of a turn
  // the quicker it turns the sooner the light it has left behind goes out
  const q = clip(8 + (Math.abs(s.spin) >> 8), 8, 32);
  s.quick = q;
  for (let i = 0; i < N; i++) D[i] -= (D[i] * q + 255) >> 8;
  for (let i = 0; i < CELLS; i++) M[i] -= (M[i] * q + 255) >> 8, C[i] -= (C[i] * q + 255) >> 8;
  // the four numbers of the map, 4096 to one
  const a = 7900 + k[0] * 8 + wander(s, 0, 700), b = 8100 + (k[1] - 512) * 4 + wander(s, 2, 700), c = -6900 + wander(s, 4, 500), e = 2000 + k[2] * 9 + wander(s, 6, 500);
  const th = (k[3] * 2 + wander(s, 8, 200) + (s.turn >> 8)) & 2047;
  const wide = 4096 + Math.abs(e), tall = 4096 + Math.abs(c), side = Math.abs(SIN[th]), fit = Math.floor((Math.floor(7077888 / wide) * 16384) / (16384 + ((side * SWELL) >> 8)));
  const V = { uy: (SIN[(th + 512) & 2047] * fit) >> 14, uz: (SIN[th] * fit) >> 14, vx: Math.floor(1769472 / tall), h: Math.floor(8388608 / wide) };
  for (let n = 0; n < CHAINS; n++) {
    const r = next(s), q = next(s);
    const A = ((a + (r & 31) - 16) * 5215) >> 12, B = ((b + ((r >>> 5) & 31) - 16) * 5215) >> 12;
    let x = ((r >>> 16) - 32768), y = (q >>> 17) - 16384;
    for (let i = -SKIP; i < KEEP; i++) {
      const p = SIN[((A * y) >> 18) & 2047] + ((c * SIN[(((A * x) >> 18) + 512) & 2047]) >> 12), w = SIN[((B * x) >> 18) & 2047] + ((e * SIN[(((B * y) >> 18) + 512) & 2047]) >> 12);
      if (i >= 0) drop(s, p, w, y, V);
      x = p, y = w;
    }
  }
}
// the whole picture is kept near one brightness: a loose lace burns no brighter than a close one
function expose(s) { s.g = clip(s.g + clip((GOAL - s.sum) >> 12, -4, 4), 180, 420); }
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 10; i++) s.ph[i] = next(s);
    for (let i = 0; i < 120; i++) step(s);
    for (let i = 0; i < 40; i++) { s.sum = 0; for (let n = 0; n < N; n++) s.sum += TONE[Math.min(1023, (s.D[n] * s.g) >>> 14)] >> 8; expose(s); }
  }
  s.k = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  if (input && input.btnPressed && input.btnPressed[0]) s.goal += 262144;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s), expose(s);
}
export function draw(display, params) {
  const st = params.st, { D, M, C, g } = st, gain = (g * st.quick) >> 3;
  let sum = 0;
  for (let j = 0, q = 0; j < H; j += 2) for (let i = 0; i < W; i += 2, q++) {
    if (!M[q]) continue;
    const col = HUE[Math.min(32, Math.floor((C[q] * 32) / M[q]))];
    for (let n = 0; n < 4; n++) {
      const x = i + (n & 1), y = j + (n >> 1), t = TONE[Math.min(1023, (D[y * W + x] * gain) >>> 14)], l = t >> 8, w = t & 255;
      sum += l;
      if (l < 8) continue;
      const rb = (((col & 0xff00ff) * l) >>> 8) & 0xff00ff, g = ((((col >> 8) & 255) * l) >> 8) + w;
      display.setPixel(x, y, (rb >> 16) + w, g, (rb & 255) + w);
    }
  }
  st.sum = sum;
}
