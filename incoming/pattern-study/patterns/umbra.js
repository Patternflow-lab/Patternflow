// ===== Patternflow pattern =====
// Title:   Umbra
// Family:  shadow
// Idea:    A soft folded surface lies under one low lamp. Each fold comes up to a keen edge, glows on the side the lamp can see and drops into black on the other, and the edges and the shadows they throw wander slowly over one another.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 691; a height field folded along a warped phase, with the dark over each place carried away from the lamp LED by LED for the lamp's lower and upper rim, and a damped wave where it is pushed
// Round:   691
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Folds=0..4, Low=-1..1, Lamp=-1..1
//
// Knob 1: Bend. How far each edge winds: ruled nearly straight at -1, looping from side to side at 1.
// Knob 2: Folds. How close they lie: one broad fold over the whole panel at 0, narrow pleats at 4.
// Knob 3: Low. How low the lamp hangs: high and the shadows short at -1, down by the surface at 1, where only the crests catch it.
// Knob 4: Lamp. Walks the lamp round the surface, most of half a turn back at -1 and as far on at 1.
// Buttons: K1 tap pushes the surface in at one place, and a ring runs out over the folds and dies away in some ten seconds.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // microseconds, 60 ticks a second
const GW = 19, GH = 35; // the ground is worked out at every fourth LED, and a cubic curve goes through those
const PW = 34, PH = 66; // the wave runs on every other LED, with one more all round
// what the lamp gives, from the edge of a shadow to a face square to it, and the little light there is in the shadow
const LIGHT = [0x000000, 0x2c0e08, 0x9a4418, 0xf0983c, 0xffdc98, 0xfffaec];
const DARK = [0x000000, 0x042630, 0x0e5460, 0x2c8c90];
const GAIN = 225, FILL = 120, BACK = 150;
const RIM = 46; // half of how tall the lamp is, 512ths of an LED for every LED away
// how far the clocks go in a tick, 2^32 to a turn
const PACE = [560000, -459000, 480000, 344000, -570000, 390000, 640000, 355000, 310000, -470000, 505000], CLOCKS = PACE.length;

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int16Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), s = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = s, SIN[i + 512] = -s;
}
// the sine of an angle in 65536ths of a turn
const sin16 = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos16 = (a) => sin16(a + 16384);
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
// e to the minus v, v in 4096ths, Q14
const EXP = new Uint16Array(1024);
for (let i = 0, e = 4194304; i < 1024; i++) EXP[i] = e >> 8, e -= (e >> 8) * 1016 >> 8;
const fade = (v) => { const i = Math.min(1022, v >> 6); return EXP[i] + (((EXP[i + 1] - EXP[i]) * (v & 63)) >> 6); };
// how square a slope lies to one straight above it, by its square in 128ths, Q14; and one over the depth of a shadow's soft edge
const FLAT = Uint16Array.from({ length: 2048 }, (_, i) => Math.floor(4194304 / root(65536 + i * 512 + 256)));
const EDGE = Uint16Array.from({ length: 512 }, (_, i) => Math.floor(4194304 / (i * 32 + 420)));
// a colour between two, 256 to the whole way, and one from a row of them
const blend = (a, b, t) => { let c = 0; for (let s = 16; s >= 0; s -= 8) c = c * 256 + ((((a >> s) & 255) * (256 - t) + ((b >> s) & 255) * t) >> 8); return c; };
function pot(P, v) { const n = P.length - 1, k = Math.min(n - 1, (v * n) >> 8); return blend(P[k], P[k + 1], clip(v * n - k * 256, 0, 256)); }
const KEY = Uint32Array.from({ length: 256 }, (_, i) => pot(LIGHT, i)), DIM = Uint32Array.from({ length: 256 }, (_, i) => pot(DARK, i));
// the four places round an LED, by how far it is from the second: 384ths
const CUBE = [[64, 256, 64, 0], [27, 235, 121, 1], [8, 184, 184, 8], [1, 121, 235, 27]];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const newState = () => ({
  ph: new Uint32Array(CLOCKS), acc: 0, want: [0, 512, 0, 15], is: [0, 512, 0, 15], ring: 0, lx: 0, ly: 0, low: 0,
  U: new Int32Array(GW * GH), K: new Int32Array(GW * GH), G: new Int32Array(GW * GH), F: new Int32Array(514),
  h: new Int16Array(N), A: new Int16Array(N), B: new Int16Array(N), wz: new Int32Array(PW * PH), wv: new Int32Array(PW * PH),
});
const wander = (s, i, by) => (sin16(s.ph[i] >>> 16) * by) >> 14;
function follow(s, by) {
  for (let i = 0; i < 4; i++) { const r = i === 1 ? 2 * by : by; s.is[i] += clip(s.want[i] - s.is[i], -r, r); }
}
// the push: a soft hollow somewhere in the middle of the panel
function push(s) {
  const cx = 9 + (((rnd32() >>> 16) * 16) >> 16), cy = 17 + (((rnd32() >>> 16) * 32) >> 16);
  s.ring = 720;
  for (let y = 1; y < PH - 1; y++) for (let x = 1; x < PW - 1; x++) {
    const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
    if (d < 100) s.wz[y * PW + x] = Math.max(-5000000, s.wz[y * PW + x] - fade(d * 450) * 230);
  }
}
function ripple(s) {
  const { wz, wv } = s, late = s.ring <= 240, drag = late ? 5 : 7;
  s.ring--;
  for (let y = 1; y < PH - 1; y++) wz[y * PW] = wz[y * PW + 1], wz[y * PW + PW - 1] = wz[y * PW + PW - 2];
  for (let x = 1; x < PW - 1; x++) wz[x] = wz[PW + x], wz[(PH - 1) * PW + x] = wz[(PH - 2) * PW + x];
  for (let y = 1; y < PH - 1; y++) for (let x = 1, o = y * PW + 1; x < PW - 1; x++, o++) wv[o] += ((wz[o - 1] + wz[o + 1] + wz[o - PW] + wz[o + PW] - 4 * wz[o]) >> 6) - (wv[o] >> drag);
  for (let y = 1; y < PH - 1; y++) for (let x = 1, o = y * PW + 1; x < PW - 1; x++, o++) wz[o] += wv[o] - (late ? wz[o] >> 6 : 0);
  if (!s.ring) wz.fill(0), wv.fill(0);
}
function step(s) {
  follow(s, 6);
  for (let k = 0; k < CLOCKS; k++) s.ph[k] = s.ph[k] + PACE[k];
  if (s.ring) ripple(s);
}
// the height of every LED, 512 to an LED
const cu = new Int32Array(GW), ck = new Int32Array(GW), cg = new Int32Array(GW);
function land(s) {
  const [k1, k2, k3, k4] = s.is, { ph, U, K, G, F, h, wz } = s;
  const gap = 150 - ((k2 * 100) >> 9) + (k2 > 512 ? ((k2 - 512) * 72) >> 9 : 0); // LEDs from one fold to the next: 150, 50, 22
  const side = Math.min(16, (gap * 80) >> 8), wind = 256 + ((k1 * 230) >> 8), up = side * 850;
  // a fold from its edge to the bottom between two of them: it falls away steeply from the edge and is round at the bottom
  const most = 16384 + fade(((gap * 4096) / side) | 0);
  for (let i = 0; i <= 512; i++) {
    const e = (i * gap) >> 1, d = root(e * e + 262144);
    F[i] = (((fade(((d * 8) / side) | 0) + fade(((Math.max(0, gap * 512 - d) * 8) / side) | 0)) * 16384) / most) | 0;
  }
  F[513] = F[512];
  const lean = 3600 + wander(s, 0, 5200) + wander(s, 1, 2600), ca = cos16(lean), sa = sin16(lean), often = (233017 / gap) | 0, along = (((ph[8] >>> 16) * 8) / 9) | 0;
  const p2 = ph[2] >>> 16, p3 = ph[3] >>> 16, p4 = ph[4] >>> 16, p5 = ph[5] >>> 16, p6 = ph[6] >>> 16, p7 = ph[7] >>> 16;
  for (let j = 0, o = 0; j < GH; j++) for (let i = 0; i < GW; i++, o++) {
    // across the folds and along them, 64 to an LED
    const X = i * 4 - 36, Y = j * 4 - 68, a = (X * ca + Y * sa) >> 8, b = (Y * ca - X * sa) >> 8;
    const m = ((((17 * sin16(b * 5 + p2) + 8 * sin16(b * 10 + p3)) >> 8) * wind) >> 8) + ((5 * sin16(a * 8 + p7)) >> 8);
    U[o] = (((a - m) * often) >> 8) + along;
    K[o] = (up * (22000 + ((9000 * sin16(b * 6 + a * 3 + p4)) >> 14))) >> 15;
    G[o] = (3200 * sin16((X * 10 + Y * 7) * 64 + p5) + 2700 * sin16((Y * 11 - X * 5) * 64 + p6) + 600 * sin16(b * 27 + a * 11 + 2 * p7 - p6)) >> 14;
  }
  for (let y = 0, o = 0; y < H; y++) {
    const [w0, w1, w2, w3] = CUBE[y & 3];
    for (let i = 0, r = (y >> 2) * GW; i < GW; i++, r++) {
      cu[i] = (w0 * U[r] + w1 * U[r + GW] + w2 * U[r + 2 * GW] + w3 * U[r + 3 * GW]) >> 8;
      ck[i] = (w0 * K[r] + w1 * K[r + GW] + w2 * K[r + 2 * GW] + w3 * K[r + 3 * GW]) >> 8;
      cg[i] = (w0 * G[r] + w1 * G[r + GW] + w2 * G[r + 2 * GW] + w3 * G[r + 3 * GW]) >> 8;
    }
    for (let x = 0; x < W; x++, o++) {
      const [v0, v1, v2, v3] = CUBE[x & 3], i = x >> 2;
      let p = ((v0 * cu[i] + v1 * cu[i + 1] + v2 * cu[i + 2] + v3 * cu[i + 3]) >> 9) & 65535;
      if (p > 32768) p = 65536 - p;
      const n = p >> 6, f = F[n] + (((F[n + 1] - F[n]) * (p & 63)) >> 6);
      h[o] = ((f * ((v0 * ck[i] + v1 * ck[i + 1] + v2 * ck[i + 2] + v3 * ck[i + 3]) >> 10)) >> 13) + ((v0 * cg[i] + v1 * cg[i + 1] + v2 * cg[i + 2] + v3 * cg[i + 3]) >> 9);
    }
  }
  if (s.ring) for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const q = (1 + (y >> 1)) * PW + 1 + (x >> 1), r = q + (y & 1) * PW, e = x & 1;
    h[o] = clip(h[o] + ((wz[q] + wz[q + e] + wz[r] + wz[r + e]) >> 10), -30000, 30000);
  }
  const from = lean + 23768 + wander(s, 9, 9000) + wander(s, 10, 5000) + ((k4 * 30000) >> 8);
  s.lx = cos16(from), s.ly = sin16(from), s.low = 215 - ((k3 * (k3 < 0 ? 190 : 110)) >> 8);
}
// how high the dark stands over every LED: over B the top of the lamp shows, and over A all of it. Each LED takes it from the two before it on the lamp's side, whichever is higher of the ground there and the dark
function cast(s) {
  const { h, A, B, lx, ly, low } = s, sideways = Math.abs(lx) > Math.abs(ly), d = Math.abs(sideways ? lx : ly);
  const da = (((low - RIM) * 16384) / d) | 0, db = (((low + RIM) * 16384) / d) | 0, slip = (((sideways ? ly : lx) * 256) / d) | 0, f = slip & 255, k = slip >> 8;
  const n = sideways ? W : H, m = sideways ? H : W, sp = sideways ? 1 : W, sj = sideways ? W : 1, dir = (sideways ? lx : ly) > 0 ? 1 : -1;
  let p = dir > 0 ? n - 1 : 0;
  for (let j = 0; j < m; j++) A[p * sp + j * sj] = B[p * sp + j * sj] = -16384;
  for (let i = 1; i < n; i++) {
    const back = p * sp;
    p -= dir;
    let q = back + clip(k, 0, m - 1) * sj, a0 = Math.max(A[q], h[q]), b0 = Math.max(B[q], h[q]);
    for (let j = 0, o = p * sp; j < m; j++, o += sj) {
      q = back + clip(j + k + 1, 0, m - 1) * sj;
      const a1 = Math.max(A[q], h[q]), b1 = Math.max(B[q], h[q]);
      A[o] = a0 + (((a1 - a0) * f) >> 8) - da, B[o] = b0 + (((b1 - b0) * f) >> 8) - db;
      a0 = a1, b0 = b1;
    }
  }
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  if (first) { follow(s, 2048); for (let k = 0; k < CLOCKS; k++) s.ph[k] = rnd32(); }
  if (input && input.btnPressed && input.btnPressed[0]) push(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  land(s), cast(s);
}
export function draw(display, params) {
  const { h, A, B, lx, ly, low } = params.st;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    // how steep it is, 1024 to straight up at one in one, and how much of that is away from the lamp
    const gx = clip(x === 0 ? 2 * (h[o + 1] - h[o]) : x === W - 1 ? 2 * (h[o] - h[o - 1]) : h[o + 1] - h[o - 1], -8191, 8191);
    const gy = clip(y === 0 ? 2 * (h[o + W] - h[o]) : y === H - 1 ? 2 * (h[o] - h[o - W]) : h[o + W] - h[o - W], -8191, 8191);
    const g = (gx * lx + gy * ly) >> 14, flat = FLAT[Math.min(2047, (gx * gx + gy * gy) >> 13)], over = h[o] - B[o] + 130;
    const seen = over <= 0 ? 0 : Math.min(256, (over * EDGE[Math.min(511, (A[o] - B[o]) >> 5)]) >> 14); // how much of the lamp shows
    const a = KEY[Math.min(255, (((Math.max(0, 2 * low - g) * flat) >> 14) * seen * GAIN) >> 18)], b = DIM[Math.min(255, (((Math.max(0, g + FILL) * flat) >> 14) * (320 - seen) * BACK) >> 18)];
    const r = Math.min(255, (a >> 16) + (b >> 16)), e = Math.min(255, ((a >> 8) & 255) + ((b >> 8) & 255)), u = Math.min(255, (a & 255) + (b & 255));
    if (r > 15 || e > 15 || u > 15) display.setPixel(x, y, r, e, u);
  }
}
