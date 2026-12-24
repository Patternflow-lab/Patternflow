// ===== Patternflow pattern =====
// Title:   Umbra
// Family:  shadow
// Idea:    A soft folded surface lies under one low lamp. Each fold comes up to a keen edge and burns pale along it, sinks to ember down the side the lamp can see, and past the edge drops into black and a little teal, and the edges and their shadows wander slowly over one another.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 691; a height field folded along a warped phase, with the dark over each place carried away from the lamp step by step for the lamp's lower and upper rim, and a damped wave where it is pushed
// Round:   691
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Folds=0..4, Low=-1..1, Lamp=-1..1
//
// Knob 1: Bend. How far each edge winds: ruled nearly straight at -1, looping from side to side at 1.
// Knob 2: Folds. How close they lie: one or two broad ones at 0, narrow pleats at 4.
// Knob 3: Low. How low the lamp hangs: high and the shadows short at -1, down by the surface at 1, where only the crests catch it.
// Knob 4: Lamp. Walks the lamp round the surface, most of half a turn back at -1 and as far on at 1.
// Buttons: K1 tap pushes the surface in at one place, and a ring runs out over the folds and dies away in some ten seconds.

const TICK = 16667; // microseconds, 60 ticks a second
const GW = 12, GH = 20; // the lie of the folds is worked out at every eighth LED, and a cubic curve goes through those
const CW = 33, CH = 65, N = CW * CH; // the ground and its light at every other one, in the corner between four LEDs
const PW = CW + 2, PH = CH + 2; // and the wave, with one more all round
// what the lamp gives, from the edge of a shadow to a crest square to it, and the little light there is in the shadow
const LIGHT = [0x000000, 0x2c0e08, 0x9a4418, 0xee983c, 0xfadc98, 0xfffaec];
const DARK = [0x000000, 0x022630, 0x0c5460, 0x2c8c90];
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
for (let i = 0, e = 4194304; i < 1024; i++) EXP[i] = e >> 8, e -= ((e >> 8) * 1016) >> 8;
const fade = (v) => { const i = Math.min(1022, v >> 6); return EXP[i] + (((EXP[i + 1] - EXP[i]) * (v & 63)) >> 6); };
// how square a slope lies to one straight above it, by its square in 128ths, Q14; and one over the depth of a shadow's soft edge
const FLAT = Uint16Array.from({ length: 2048 }, (_, i) => Math.floor(4194304 / root(65536 + i * 512 + 256)));
const EDGE = Uint16Array.from({ length: 512 }, (_, i) => Math.floor(4194304 / (i * 32 + 420)));
// a colour between two, 256 to the whole way, and one from a row of them
const blend = (a, b, t) => { let c = 0; for (let s = 16; s >= 0; s -= 8) c = c * 256 + ((((a >> s) & 255) * (256 - t) + ((b >> s) & 255) * t) >> 8); return c; };
function pot(P, v) { const n = P.length - 1, k = Math.min(n - 1, (v * n) >> 8); return blend(P[k], P[k + 1], clip(v * n - k * 256, 0, 256)); }
const KEY = Uint32Array.from({ length: 256 }, (_, i) => pot(LIGHT, i)), DIM = Uint32Array.from({ length: 256 }, (_, i) => pot(DARK, i));
const CUBE = [[64, 256, 64, 0], [27, 235, 121, 1], [8, 184, 184, 8], [1, 121, 235, 27]]; // what the four places round one of those between count for, 384ths
const SHARE = [0, 256, 128, 85, 64]; // one over how many, 256ths

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const newState = () => ({
  ph: new Uint32Array(CLOCKS).map(rnd32), acc: 0, want: [0, 512, 0, 15], is: [0, 512, 0, 15], ring: 0, lx: 0, ly: 0, low: 0,
  U: new Int32Array(GW * GH), K: new Int32Array(GW * GH), G: new Int32Array(GW * GH), F: new Int32Array(514), R: new Int32Array(513),
  P: new Int16Array(N), h: new Int16Array(N), T: new Int16Array(N), A: new Int16Array(N), B: new Int16Array(N), L: new Uint8Array(N), M: new Uint8Array(N),
  wz: new Int32Array(PW * PH), wv: new Int32Array(PW * PH),
});
const wander = (s, i, by) => (sin16(s.ph[i] >>> 16) * by) >> 14;
// the push: a soft hollow somewhere in the middle of the panel
function push(s) {
  const cx = 9 + (((rnd32() >>> 16) * 16) >> 16), cy = 17 + (((rnd32() >>> 16) * 32) >> 16);
  s.ring = 720;
  for (let y = 1; y < PH - 1; y++) for (let x = 1; x < PW - 1; x++) {
    const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
    if (d < 180) s.wz[y * PW + x] = Math.max(-7000000, s.wz[y * PW + x] - fade(d * 250) * 420);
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
  for (let i = 0; i < 4; i++) { const r = i === 1 ? 12 : 6; s.is[i] += clip(s.want[i] - s.is[i], -r, r); }
  for (let k = 0; k < CLOCKS; k++) s.ph[k] = s.ph[k] + PACE[k];
  if (s.ring) ripple(s);
}
// the height of the ground, 512 to an LED
const cu = new Int32Array(GW), ck = new Int32Array(GW), cg = new Int32Array(GW);
function land(s) {
  const [k1, k2, k3, k4] = s.is, { ph, U, K, G, F, R, P, h, T, wz } = s;
  const gap = 92 - ((k2 * 42) >> 9) + (k2 > 512 ? ((k2 - 512) * 14) >> 9 : 0); // LEDs from one fold to the next: 92, 50, 22
  const side = Math.min(16, (gap * 80) >> 8), wind = 256 + ((k1 * 230) >> 8), tall = side * 1050;
  // a fold from its edge to the bottom between two of them: it falls away steeply from the edge and is round at the bottom
  const most = 16384 + fade(((gap * 4096) / side) | 0);
  for (let i = 0; i <= 512; i++) {
    const e = (i * gap) >> 1, d = root(e * e + 262144);
    F[i] = (((fade(((d * 8) / side) | 0) + fade(((Math.max(0, gap * 512 - d) * 8) / side) | 0)) * 16384) / most) | 0;
  }
  F[513] = F[512];
  // and part of the way down each side a low second one, for the wide folds only
  const small = clip(gap - 22, 0, 28);
  for (let i = 0; i <= 512; i++) { const d = Math.abs(i - 320); R[i] = d < 180 ? ((((16384 + cos16((d * 32768 / 180) | 0)) >> 3) * small) / 28) | 0 : 0; }
  const lean = 1200 + wander(s, 0, 4200) + wander(s, 1, 2000), ca = cos16(lean), sa = sin16(lean), often = (233017 / gap) | 0, along = (((ph[8] >>> 16) * 8) / 9) | 0;
  const p2 = ph[2] >>> 16, p3 = ph[3] >>> 16, p4 = ph[4] >>> 16, p5 = ph[5] >>> 16, p6 = ph[6] >>> 16, p7 = ph[7] >>> 16;
  for (let j = 0, o = 0; j < GH; j++) for (let i = 0; i < GW; i++, o++) {
    // across the folds and along them, 64 to an LED
    const X = i * 8 - 40, Y = j * 8 - 72, a = (X * ca + Y * sa) >> 8, b = (Y * ca - X * sa) >> 8;
    const m = ((((17 * sin16(b * 5 + p2) + 8 * sin16(b * 10 + p3)) >> 8) * wind) >> 8) + ((5 * sin16(a * 8 + p7)) >> 8);
    U[o] = (((a - m) * often) >> 8) + along;
    K[o] = (tall * (22000 + ((9000 * sin16(b * 6 + a * 3 + p4)) >> 14))) >> 15;
    G[o] = (1700 * sin16((X * 10 + Y * 7) * 64 + p5) + 1400 * sin16((Y * 11 - X * 5) * 64 + p6)) >> 14;
  }
  const top = (1152 / gap) | 0; // how far from its edge a fold still counts as at its full height for the shadow it throws
  for (let y = 0, o = 0; y < CH; y++) {
    const [w0, w1, w2, w3] = CUBE[y & 3];
    for (let i = 0, r = (y >> 2) * GW; i < GW; i++, r++) {
      cu[i] = (w0 * U[r] + w1 * U[r + GW] + w2 * U[r + 2 * GW] + w3 * U[r + 3 * GW]) >> 8;
      ck[i] = (w0 * K[r] + w1 * K[r + GW] + w2 * K[r + 2 * GW] + w3 * K[r + 3 * GW]) >> 8;
      cg[i] = (w0 * G[r] + w1 * G[r + GW] + w2 * G[r + 2 * GW] + w3 * G[r + 3 * GW]) >> 8;
    }
    for (let x = 0; x < CW; x++, o++) {
      const [v0, v1, v2, v3] = CUBE[x & 3], i = x >> 2;
      const p = P[o] = ((v0 * cu[i] + v1 * cu[i + 1] + v2 * cu[i + 2] + v3 * cu[i + 3]) << 7) >> 16; // how far through a fold, 65536 to the next, from -32768; its edge is at 0
      const q = Math.abs(p), n = q >> 6, f = F[n] + (((F[n + 1] - F[n]) * (q & 63)) >> 6);
      const k = (v0 * ck[i] + v1 * ck[i + 1] + v2 * ck[i + 2] + v3 * ck[i + 3]) >> 10, g = (v0 * cg[i] + v1 * cg[i + 1] + v2 * cg[i + 2] + v3 * cg[i + 3]) >> 9;
      h[o] = ((f * k) >> 13) + g + ((R[n] * (g + 1700)) >> 13); // the low one rises and sinks with the swell under it
      T[o] = n < top ? ((F[top] * k) >> 13) + g : h[o];
    }
  }
  if (s.ring) for (let y = 0, o = 0; y < CH; y++) for (let x = 0; x < CW; x++, o++) {
    const w = (wz[(y + 1) * PW + x + 1] * 3) >> 9;
    h[o] = clip(h[o] + w, -30000, 30000), T[o] = clip(T[o] + w, -30000, 30000);
  }
  // the lamp keeps to one side of the folds, so that each has a bright face and a dark one
  const from = lean + 27500 + wander(s, 9, 5000) + wander(s, 10, 2600) + ((k4 * 30000) >> 8);
  s.lx = cos16(from), s.ly = sin16(from), s.low = 140 - ((k3 * (k3 < 0 ? 150 : 50)) >> 8);
}
// how high the dark stands over the ground: over B the top of the lamp shows, and over A all of it. Each place takes it from the two before it on the lamp's side, whichever is higher of the ground there and the dark
function cast(s) {
  const { T, A, B, lx, ly, low } = s, sideways = Math.abs(lx) > Math.abs(ly), d = Math.abs(sideways ? lx : ly);
  const da = (((low - RIM) * 32768) / d) | 0, db = (((low + RIM) * 32768) / d) | 0, slip = (((sideways ? ly : lx) * 256) / d) | 0, f = slip & 255, k = slip >> 8;
  const n = sideways ? CW : CH, m = sideways ? CH : CW, sp = sideways ? 1 : CW, sj = sideways ? CW : 1, dir = (sideways ? lx : ly) > 0 ? 1 : -1;
  let p = dir > 0 ? n - 1 : 0;
  for (let j = 0; j < m; j++) A[p * sp + j * sj] = B[p * sp + j * sj] = -16384;
  for (let i = 1; i < n; i++) {
    const back = p * sp;
    p -= dir;
    let q = back + clip(k, 0, m - 1) * sj, a0 = Math.max(A[q], T[q]), b0 = Math.max(B[q], T[q]);
    for (let j = 0, o = p * sp; j < m; j++, o += sj) {
      q = back + clip(j + k + 1, 0, m - 1) * sj;
      const a1 = Math.max(A[q], T[q]), b1 = Math.max(B[q], T[q]);
      A[o] = a0 + (((a1 - a0) * f) >> 8) - da, B[o] = b0 + (((b1 - b0) * f) >> 8) - db;
      a0 = a1, b0 = b1;
    }
  }
}
// whether a fold's edge runs between two places
const apart = (a, b) => (a ^ b) < 0 && Math.abs(a) + Math.abs(b) < 32768;
// how much light there is on each place, the lamp's and the little in the shadow. The slope is read on its own side of an edge
function light(s) {
  const { F, P, h, A, B, L, M, lx, ly, low } = s;
  for (let y = 0, o = 0; y < CH; y++) for (let x = 0; x < CW; x++, o++) {
    const p = P[o], l = x > 0 && !apart(p, P[o - 1]) ? 1 : 0, r = x < CW - 1 && !apart(p, P[o + 1]) ? 1 : 0, u = y > 0 && !apart(p, P[o - CW]) ? CW : 0, d = y < CH - 1 && !apart(p, P[o + CW]) ? CW : 0;
    // 1024 to one in one. With an edge right beside the end of the panel there is nothing left on this side of it, and the far side turned about stands in
    const gx = clip(l | r ? (h[o + r] - h[o - l]) >> (l & r) : x === 0 ? h[o + 1] - h[o + 2] : x === CW - 1 ? h[o - 2] - h[o - 1] : 0, -8191, 8191);
    const gy = clip(u | d ? (h[o + d] - h[o - u]) >> (u && d ? 1 : 0) : y === 0 ? h[o + CW] - h[o + 2 * CW] : y === CH - 1 ? h[o - 2 * CW] - h[o - CW] : 0, -8191, 8191);
    const g = (gx * lx + gy * ly) >> 14, flat = FLAT[Math.min(2047, (gx * gx + gy * gy) >> 13)], over = h[o] - B[o] + 130;
    const seen = over <= 0 ? 0 : Math.min(256, (over * EDGE[Math.min(511, (A[o] - B[o]) >> 5)]) >> 14); // how much of the lamp shows
    const f = F[Math.abs(p) >> 6], near = 84 + ((((f * f) >> 14) * 168) >> 14); // and the crests are worn pale
    const a = L[o] = (Math.min(255, (((Math.max(0, 2 * low - g) * flat) >> 14) * seen * 270) >> 18) * near) >> 8;
    M[o] = Math.min(255 - a, (((Math.max(0, g - 300) * flat) >> 14) * (320 - seen) * 230) >> 18);
  }
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  if (input && input.btnPressed && input.btnPressed[0]) push(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  land(s), cast(s), light(s);
}
export function draw(display, params) {
  const { P, L, M } = params.st;
  const put = (x, y, l, m) => { const c = KEY[l] + DIM[m]; if ((l | m) > 7) display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); };
  for (let y = 0; y < CH - 1; y++) for (let x = 0; x < CW - 1; x++) {
    const o = y * CW + x, X = 2 * x, Y = 2 * y, la = L[o], lb = L[o + 1], lc = L[o + CW], ld = L[o + CW + 1], ma = M[o], mb = M[o + 1], mc = M[o + CW], md = M[o + CW + 1];
    const pa = P[o], pb = P[o + 1], pc = P[o + CW], pd = P[o + CW + 1];
    if (!apart(pa, pb) && !apart(pa, pc) && !apart(pa, pd)) {
      put(X, Y, (9 * la + 3 * (lb + lc) + ld) >> 4, (9 * ma + 3 * (mb + mc) + md) >> 4), put(X + 1, Y, (9 * lb + 3 * (la + ld) + lc) >> 4, (9 * mb + 3 * (ma + md) + mc) >> 4);
      put(X, Y + 1, (9 * lc + 3 * (la + ld) + lb) >> 4, (9 * mc + 3 * (ma + md) + mb) >> 4), put(X + 1, Y + 1, (9 * ld + 3 * (lb + lc) + la) >> 4, (9 * md + 3 * (mb + mc) + ma) >> 4);
      continue;
    }
    // the edge of a fold runs between these four: the light of either side, and each LED by how much of it lies on which
    const a = pa < 0 ? 0 : 1, b = pb < 0 ? 0 : 1, c = pc < 0 ? 0 : 1, d = pd < 0 ? 0 : 1, n = a + b + c + d, l = a * la + b * lb + c * lc + d * ld, m = a * ma + b * mb + c * mc + d * md;
    const l1 = (l * SHARE[n]) >> 8, m1 = (m * SHARE[n]) >> 8, l0 = ((la + lb + lc + ld - l) * SHARE[4 - n]) >> 8, m0 = ((ma + mb + mc + md - m) * SHARE[4 - n]) >> 8;
    const gx = Math.abs(pb + pd - pa - pc), gy = Math.abs(pc + pd - pa - pb), per = (4194304 / Math.max(64, gx > gy ? gx + ((gy * 3) >> 3) : gy + ((gx * 3) >> 3))) | 0; // LEDs to the phase
    const side = (x, y, p) => { const t = clip(128 + ((clip(p >> 4, -8191, 8191) * per) >> 14) * 3, 0, 256); put(x, y, l0 + (((l1 - l0) * t) >> 8), m0 + (((m1 - m0) * t) >> 8)); };
    side(X, Y, 9 * pa + 3 * (pb + pc) + pd), side(X + 1, Y, 9 * pb + 3 * (pa + pd) + pc), side(X, Y + 1, 9 * pc + 3 * (pa + pd) + pb), side(X + 1, Y + 1, 9 * pd + 3 * (pb + pc) + pa);
  }
}
