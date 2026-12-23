// ===== Patternflow pattern =====
// Title:   Filigree
// Family:  sim
// Idea:    One loop of light, folded over on itself again and again until it is lace. The folds burn pale and the veils between them stay deep, blue at the back and amber at the front; the lace turns right round once in five minutes, nodding a little, while its loops slide through one another.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 684; where points settle under a two-dimensional sine map of the Clifford and de Jong kind, drawn as light, with the step before for depth
// Round:   684
// ===============================
// @matrix 64x128
// @knobs Folds=-1..1, Weave=0..4, Veil=-1..1, Turn=-1..1
//
// Knob 1: Folds. How often the loop is folded on its way up the panel: a few crossing threads at -1, tall pleats at 1.
// Knob 2: Weave. How often it is folded across: narrow leaves at 0, a round close mesh at 4.
// Knob 3: Veil. How much is drawn between the loops: two bare rings at -1, a full veil round a small dark eye at 1.
// Knob 4: Turn. Turns the lace by hand from where it has come to: a quarter turn one way at -1, a quarter the other way at 1.
// Buttons: K1 tap turns the lace half way round, on a soft spring, and it stays there until the next.

const W = 64, H = 128, N = W * H, CELLS = N / 4;
const TICK = 33333; // microseconds
const CHAINS = 160, SKIP = 6, KEEP = 36; // points dropped into the map each tick, folds before one is seen, folds it is then seen for
const FULL = 65535, SWELL = 56;
const RATE = [1090000, 1790000, 1340000, 2230000, 940000, 1560000, 1540000, 2540000, 1240000, 1910000, 1130000, 1810000, 477218]; // the slow clocks, 2^32 to a turn
const GOAL = 210000, HOT = 92;
// what a veil, a thread and a fold look like where the light is cool, between, and warm
const DYE = [[[0, 16, 78], [0, 104, 214], [168, 214, 255]], [[50, 4, 34], [226, 84, 96], [255, 214, 206]], [[84, 8, 0], [255, 124, 22], [255, 206, 128]]];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int16Array(2048); // Q14, Bhaskara's rational sine
for (let i = 0; i < 1024; i++) {
  const v = i * (1024 - i), q = Math.floor((v * 65536) / (5 * 1048576 / 4 - v)); // 16 v / (5 pi^2 - 4 v), with half a turn 1024
  SIN[i] = Math.min(16384, q);
  SIN[i + 1024] = -SIN[i];
}
const INK = new Uint32Array(17 * 128), TONE = new Uint8Array(1024);
for (let h = 0; h <= 16; h++) for (let l = 0; l < 128; l++) {
  const s = (h * h * (48 - 2 * h)) >> 4, n = s > 128 ? 1 : 0, f = s - 128 * n, m = l < 40 ? 0 : l < 92 ? 1 : 2, from = [0, 40, 92][m], wide = [40, 52, 35][m];
  let c = 0;
  for (let k = 0; k < 3; k++) {
    const at = (i) => (i < 0 ? 0 : DYE[n][i][k] * (128 - f) + DYE[n + 1][i][k] * f); // 128ths
    c = c * 256 + Math.floor((at(m - 1) * (wide - (l - from)) + at(m) * (l - from)) / (128 * wide));
  }
  INK[h * 128 + l] = c;
}
for (let i = 0, e = 16777216; i < 1024; i++) {
  // light by the points an LED holds: e falls away
  const v = 65536 - (e >> 8);
  TONE[i] = Math.min(127, Math.floor((v * Math.floor(Math.sqrt(v * 65536))) / 33554432));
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
  return { rs: 1, acc: 0, D: new Uint16Array(N), M: new Uint16Array(CELLS), C: new Uint16Array(CELLS), ph: new Uint32Array(13), g: 256, sum: 0, k: [0, 512, 0, 15], turn: 0, spin: 0, goal: 0, quick: 8 };
}
const wander = (s, i, by) => ((SIN[s.ph[i] >>> 21] * 5 + SIN[s.ph[i + 1] >>> 21] * 3) * by) >> 17; // up to by, either way
function step(s) {
  const { D, M, C, ph } = s, k = s.k;
  for (let i = 0; i < 13; i++) ph[i] = ph[i] + RATE[i];
  // a tap turns the lace half way round, on a soft spring
  s.spin += ((s.goal - s.turn) - s.spin * 64) >> 10, s.turn += s.spin; // 256ths of a 2048th of a turn
  // the quicker it turns the sooner the light it has left behind goes out
  const q = clip(8 + (Math.abs(s.spin) >> 8), 8, 32);
  s.quick = q;
  for (let i = 0; i < N; i++) D[i] -= (D[i] * q + 255) >> 8;
  for (let i = 0; i < CELLS; i++) M[i] -= (M[i] * q + 255) >> 8, C[i] -= (C[i] * q + 255) >> 8;
  // the four numbers of the map, 4096 to one
  const sway = wander(s, 0, 650), a = 8020 + k[0] * 6 + sway, b = 7960 + (k[1] - 512) * 4 + (sway >> 1) + wander(s, 2, 350), c = -6850 + wander(s, 4, 500), e = 1000 + k[2] * 9 + wander(s, 6, 1300);
  const th = (k[3] * 2 + wander(s, 8, 120) + (ph[12] >>> 21) + (s.turn >> 8)) & 2047, tip = wander(s, 10, 130) & 2047;
  const wide = 4096 + Math.abs(e), tall = 4096 + Math.abs(c), fit = Math.floor((Math.floor(7077888 / wide) * 16384) / (16384 + ((Math.abs(SIN[(th * 2) & 2047]) * SWELL) >> 8))); // seen from between it is widest
  const uy = (SIN[(th + 512) & 2047] * fit) >> 14, uz = (SIN[th] * fit) >> 14, down = SIN[tip], vx = (Math.floor(1769472 / tall) * SIN[(tip + 512) & 2047]) >> 11, vy = (uz * down) >> 14, vz = (uy * down) >> 14, hz = Math.floor(8388608 / wide);
  for (let n = 0; n < CHAINS; n++) {
    const r = next(s), q = next(s);
    const A = ((a + (r & 31) - 16) * 5215) >> 12, B = ((b + ((r >>> 5) & 31) - 16) * 5215) >> 12;
    let x = ((r >>> 16) - 32768), y = (q >>> 17) - 16384;
    for (let i = -SKIP; i < KEEP; i++) {
      const p = SIN[((A * y) >> 18) & 2047] + ((c * SIN[(((A * x) >> 18) + 512) & 2047]) >> 12), w = SIN[((B * x) >> 18) & 2047] + ((e * SIN[(((B * y) >> 18) + 512) & 2047]) >> 12);
      const z = y; // where it came from, across: its depth, and its colour
      x = p, y = w;
      if (i < 0) continue;
      const u = 252 + ((y * uy + z * uz) >> 17), v = 508 + ((x * vx + z * vz - y * vy) >> 17); // 8ths of an LED
      if (u < 0 || u >= 504 || v < 0 || v >= 1016) continue;
      // one point of light, shared between the four LEDs it falls among
      const f = u & 7, g = v & 7, o = (v >> 3) * W + (u >> 3);
      let t = D[o] + (8 - f) * (8 - g);
      D[o] = t > FULL ? FULL : t;
      t = D[o + 1] + f * (8 - g);
      D[o + 1] = t > FULL ? FULL : t;
      t = D[o + W] + (8 - f) * g;
      D[o + W] = t > FULL ? FULL : t;
      t = D[o + W + 1] + f * g;
      D[o + W + 1] = t > FULL ? FULL : t;
      if (i & 1) continue;
      const cell = (v >> 4) * 32 + (u >> 4);
      if (M[cell] < 65000) M[cell] += 32, C[cell] += clip(16 + ((z * hz) >> 21), 0, 32);
    }
  }
}
// the whole picture is kept near one brightness: a loose lace burns no brighter than a close one
function expose(s) { s.g = clip(s.g + clip((GOAL - s.sum) >> 11, -4, 4), 110, 500); }
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 13; i++) s.ph[i] = next(s);
    for (let i = 0; i < 120; i++) step(s);
    for (let i = 0; i < 60; i++) {
      s.sum = 0;
      for (let n = 0; n < N; n++) { const l = TONE[Math.min(1023, (s.D[n] * s.g) >>> 14)]; s.sum += l > HOT ? l * 5 - HOT * 4 : l; }
      expose(s);
    }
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
    // the colour is shared by four LEDs, and leans a little on the cells beside
    const m = M[q] * 4 + (M[q - 1] | 0) + (M[q + 1] | 0) + (M[q - 32] | 0) + (M[q + 32] | 0);
    if (!m) continue;
    const c = C[q] * 4 + (C[q - 1] | 0) + (C[q + 1] | 0) + (C[q - 32] | 0) + (C[q + 32] | 0), ink = Math.min(16, Math.floor((c * 16 + (m >> 1)) / m)) * 128;
    for (let n = 0; n < 4; n++) {
      const x = i + (n & 1), y = j + (n >> 1), o = y * W + x;
      const l = TONE[Math.min(1023, (((D[o] * 4 + (D[o - 1] | 0) + (D[o + 1] | 0) + (D[o - W] | 0) + (D[o + W] | 0)) >> 3) * gain) >>> 14)];
      if (l < 4) continue;
      sum += l > HOT ? l * 5 - HOT * 4 : l;
      const k = INK[ink + l];
      display.setPixel(x, y, k >> 16, (k >> 8) & 255, k & 255);
    }
  }
  st.sum = sum;
}
