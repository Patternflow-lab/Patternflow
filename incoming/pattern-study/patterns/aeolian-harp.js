// ===== Patternflow pattern =====
// Title:   Aeolian Harp
// Family:  windharp
// Idea:    Wind across a taut wire sheds eddies at a rate set by the wind's speed, and the wire locks onto whichever of its harmonics lies nearest that rate, so as the wind rises and falls each string of the harp jumps from one standing wave to the next, one loop, two, three, holding each a little past where it should let go, the thin strings singing high while the thick ones sing low.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 639; vortex-induced vibration and lock-in (Strouhal, 1878)
// Round:   639
// ===============================
// @matrix 64x128
// @knobs Gauge=-1..1, Strings=0..4, Strobe=-1..1, Tension=-1..1
//
// Knob 1: Gauge. How the strings' thicknesses are graded. At -1 every string is the same wire, so
// they all sing the same harmonic and hop together as each gust reaches them; towards 1 they run
// from thin on one side to thick on the other, and the thin ones sing high with many loops while
// the thick ones sing low.
// Knob 2: Strings. How many strings the frame holds: 3, 4, 5, 6 or 8.
// Knob 3: Strobe. The light on the harp. At -1 a steady lamp, and each string blurs into a row of
// spindles, one a loop, brightest at the edges where the wire turns; at 1 a strobe a hair off the
// strings' pitch, and each string shows as one sharp wire slowly waving through its loops, some
// forwards and some back.
// Knob 4: Tension. How tight the strings are. At -1 they are slack: the same wind reaches high
// harmonics and the loops swing wide; at 1 they are tight, sing low and narrow, and a light wind
// leaves them still.
//
// The wind is not a knob. It rises and falls over minutes, gusts sweep across the harp from the
// left so the strings answer one after another, now and then a squall drives them all into high
// harmonics, and in a lull they fall silent. Each string sheds eddies at a rate that goes with the
// wind over its thickness and sings the harmonic of its fundamental nearest that rate, keeping it
// until the rate is three quarters of a harmonic away. The new harmonic rings up over a second
// while the old one dies away.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 360; // ticks of wind before the panel opens
const Y0 = 6, Y1 = 121, L = Y1 - Y0; // where the strings are held
const NS = 8; // string slots
const NG = 6; // gust slots
const NL = 16; // leaf slots
const MM = 9; // highest harmonic
const HOLD = 24; // ticks a new harmonic has to be wanted before the string takes it
const COUNT = [3, 4, 5, 6, 8];
const MASK = 0x0fffffff; // phase accumulators, 4096 to the turn in Q16

// a colour for each harmonic, low and warm to high and cool; 0 is the still wire
// dry leaves the gusts carry
const LEAF = [[0, 0, 0], [230, 140, 50], [190, 90, 36], [240, 190, 90]];
const PAL = [
  [92, 96, 112], [255, 92, 36], [255, 160, 28], [236, 224, 52], [120, 232, 72],
  [40, 224, 176], [40, 176, 255], [88, 104, 255], [184, 84, 255], [255, 96, 212],
];

const tdiv = (a, b) => Math.trunc(a / b);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const ihash = (v) => {
  let x = v | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
};
function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}
// 2 to the power e/256, Q8
function expq(e) {
  const ip = e >> 8, f = e & 255;
  const m = 256 + ((f * (172 + ((84 * f) >> 8))) >> 8);
  return ip >= 0 ? m << ip : m >> -ip;
}

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];

// a smooth step from 0 to 256 over 256 steps, for the clouds
const SMOOTH = new Int32Array(256);
for (let t = 0; t < 256; t++) SMOOTH[t] = (t * t * (768 - 2 * t)) >> 16;
// each harmonic's shape along the string, Q14
const SHAPE = new Int32Array((MM + 1) * (L + 1));
for (let m = 1; m <= MM; m++)
  for (let s = 0; s <= L; s++) SHAPE[m * (L + 1) + s] = sn(tdiv(m * s * 2048, L));
// where a wire turning at the edges of its swing spends its time: the arcsine law, Q12,
// from -1 to 1 of the swing in 2048 steps
const ACDF = new Int32Array(2049);
for (let i = 0; i <= 2048; i++) {
  // asin by bisection on the sine table, so both twins agree to the step
  const z = ((i - 1024) * 16384) >> 10; // Q14
  let lo = -1024, hi = 1024; // angle, 4096 to the turn
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (sn(mid) < z) lo = mid;
    else hi = mid;
  }
  ACDF[i] = 2048 + tdiv(hi * 4096, 2048);
  if (ACDF[i] < 0) ACDF[i] = 0;
  if (ACDF[i] > 4096) ACDF[i] = 4096;
}

function newState() {
  return {
    rs: 1,
    init: 0,
    acc: 0,
    tk: 0,
    w1: 0, w2: 0, w3: 0, // the weather's three slow phases
    sq: 0, // ticks to the next squall
    U: 0, // the wind, Q8
    cx: 0, cx2: 0, // how far the two cloud layers have blown, Q8 LEDs
    M: new Int32Array(NS), A: new Int32Array(NS), // harmonic and swing, Q8 LEDs
    M2: new Int32Array(NS), A2: new Int32Array(NS), // the harmonic dying away
    P: new Int32Array(NS), P2: new Int32Array(NS), // strobe phases, Q16 of a turn
    R: new Int32Array(NS), // shedding rate in harmonics, Q8
    Q: new Int32Array(NS), QT: new Int32Array(NS), // the harmonic the wind is pulling towards, and for how long
    GX: new Int32Array(NG), GV: new Int32Array(NG), GA: new Int32Array(NG), GW: new Int32Array(NG),
    LX: new Int32Array(NL), LY: new Int32Array(NL), LV: new Int32Array(NL), LP: new Int32Array(NL), LC: new Int32Array(NL),
    F: new Uint8Array(N * 3),
    lat: new Int32Array(64 + 180), // the clouds' lattice
    c0: new Int32Array(6), c1: new Int32Array(10), // one row of it, each layer
    lr: new Int32Array(256), lg: new Int32Array(256), lb: new Int32Array(256), // cloud colour by density
    k1: 0, k2: 512, k3: 0, k4: 15,
  };
}

function rnd(s) {
  let x = s.rs >>> 0;
  x = (x ^ (x << 13)) >>> 0;
  x = (x ^ (x >>> 17)) >>> 0;
  x = (x ^ (x << 5)) >>> 0;
  s.rs = x;
  return x;
}
const rndi = (s, k) => (((rnd(s) >>> 16) * k) >>> 16);

const count = (s) => COUNT[(s.k2 + 128) >> 8];
// string i of n: centre, Q8
const xat = (i, n) => tdiv(((2 * i + 1) * W) << 8, 2 * n);
// thickness, Q8
function gauge(s, i, n) {
  const sp = (s.k1 + 256) >> 1;
  const p = tdiv((2 * i - (n - 1)) << 8, n - 1);
  let d = expq((((sp * p) >> 8) * 230) >> 8);
  const jit = ((ihash(i * 977 + 3) >>> 24) & 31) - 16;
  return (d * (256 + jit)) >> 8;
}

function weather(s) {
  s.w1 = (s.w1 + 25861) & MASK;
  s.w2 = (s.w2 + 63013) & MASK;
  s.w3 = (s.w3 + 152694) & MASK;
  let u = 330 + ((200 * sn(s.w1 >> 16) + 130 * sn(s.w2 >> 16) + 70 * sn(s.w3 >> 16)) >> 14);
  s.U = u < 0 ? 0 : u;
  // the clouds go with the wind, the high ones faster
  s.cx = (s.cx + 8 + ((s.U * 8) >> 8)) & 0x3fffffff;
  s.cx2 = (s.cx2 + 14 + ((s.U * 12) >> 8)) & 0x3fffffff;
  // gusts start at the left edge, more often in a strong wind
  if (rndi(s, 60000) < s.U + 64) {
    for (let g = 0; g < NG; g++)
      if (s.GA[g] === 0) {
        s.GX[g] = -24 << 8;
        s.GV[g] = tdiv((12 + rndi(s, 10) + (s.U >> 4)) << 8, 60);
        s.GA[g] = ((40 + rndi(s, 140)) * (128 + s.U)) >> 8;
        s.GW[g] = 8 + rndi(s, 14);
        leaves(s, g, s.GA[g] >> 7);
        break;
      }
  }
  // now and then a squall: wide, strong and slow
  if (--s.sq <= 0) {
    s.sq = 9000 + rndi(s, 9000);
    for (let g = 0; g < NG; g++)
      if (s.GA[g] === 0) {
        s.GX[g] = -48 << 8;
        s.GV[g] = tdiv((8 + rndi(s, 5)) << 8, 60);
        s.GA[g] = 300 + rndi(s, 200);
        s.GW[g] = 30 + rndi(s, 14);
        leaves(s, g, 6 + rndi(s, 5));
        break;
      }
  }
  for (let g = 0; g < NG; g++) {
    if (s.GA[g] === 0) continue;
    s.GX[g] += s.GV[g];
    if (s.GX[g] > (W + 48) << 8) s.GA[g] = 0;
  }
  // the leaves ride their gust across, fluttering and sinking a little
  for (let l = 0; l < NL; l++) {
    if (s.LC[l] === 0) continue;
    s.LX[l] += s.LV[l];
    s.LP[l] = (s.LP[l] + 70) & 4095;
    s.LY[l] += 3 + ((sn(s.LP[l]) * 44) >> 14);
    if (s.LY[l] < Y0 << 8) s.LY[l] = Y0 << 8;
    if (s.LY[l] > Y1 << 8) s.LY[l] = Y1 << 8;
    if (s.LX[l] > (W + 2) << 8) s.LC[l] = 0;
  }
}

// k leaves just ahead of gust g, at its speed give or take an eighth
function leaves(s, g, k) {
  for (let l = 0; l < NL && k > 0; l++) {
    if (s.LC[l] !== 0) continue;
    s.LX[l] = -((2 + rndi(s, 16)) << 8);
    s.LY[l] = (Y0 + 4 + rndi(s, L - 8)) << 8;
    s.LV[l] = (s.GV[g] * (224 + rndi(s, 64))) >> 8;
    s.LP[l] = rndi(s, 4096);
    s.LC[l] = 1 + rndi(s, 3);
    k--;
  }
}

function strings(s) {
  const n = count(s);
  const f = expq((s.k4 * 230) >> 8); // the fundamental, Q8
  const ta = expq(-((s.k4 * 115) >> 8)); // slack strings swing wider
  const amax = tdiv((W << 8) * 102, n << 8); // 0.4 of the spacing, Q8 LEDs
  for (let i = 0; i < n; i++) {
    const x = xat(i, n);
    let u = s.U;
    for (let g = 0; g < NG; g++) {
      if (s.GA[g] === 0) continue;
      const dx = x - s.GX[g], w = s.GW[g];
      const b = 256 - tdiv(dx * dx, w * w * 256);
      if (b > 0) u += (s.GA[g] * b) >> 8;
    }
    const df = (gauge(s, i, n) * f) >> 8;
    let r = tdiv(u * 563, df < 32 ? 32 : df);
    if (r > 4095) r = 4095;
    s.R[i] = r;
    let m = s.M[i];
    if (r < 141) m = 0;
    else if (m === 0 || r < m * 256 - 192 || r > m * 256 + 192) {
      m = (r + 128) >> 8;
      m = m < 1 ? 1 : m > MM ? MM : m;
    }
    // a gust that only brushes past does not move it
    if (m !== s.M[i]) {
      if (m === s.Q[i]) s.QT[i]++;
      else {
        s.Q[i] = m;
        s.QT[i] = 0;
      }
      if (s.QT[i] < HOLD) m = s.M[i];
    } else s.QT[i] = 0;
    if (m !== s.M[i]) {
      if (s.A[i] > s.A2[i]) {
        s.M2[i] = s.M[i];
        s.A2[i] = s.A[i];
        s.P2[i] = s.P[i];
      }
      s.M[i] = m;
      s.A[i] = 0;
    }
    let tgt = 0;
    if (m > 0) {
      // past the top harmonic the wire stays on it
      const d = m === MM && r > MM * 256 ? 0 : r - m * 256;
      let lock = 256 - tdiv(d * d, 164);
      if (lock < 0) lock = 0;
      const wf = u > 256 ? 256 : u;
      tgt = (((((amax * lock) >> 8) * wf) >> 8) * tdiv(6 * 256, 5 + m)) >> 8;
      tgt = (tgt * ta) >> 8;
    }
    s.A[i] += (tgt - s.A[i]) >> 5;
    s.A2[i] = (s.A2[i] * 240) >> 8;
    // under the strobe each harmonic seems to turn at its own slow rate
    const v1 = (((s.M[i] * f * 97) >> 8) & 255) - 128;
    const v2 = (((s.M2[i] * f * 97) >> 8) & 255) - 128;
    s.P[i] = (s.P[i] + v1 * 5) & 0xffff;
    s.P2[i] = (s.P2[i] + v2 * 5) & 0xffff;
  }
}

function tick(s) {
  weather(s);
  strings(s);
  s.tk++;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.w1 = rndi(s, 4096) << 16;
    s.w2 = rndi(s, 4096) << 16;
    s.w3 = rndi(s, 4096) << 16;
    s.sq = 3000 + rndi(s, 9000);
    for (let i = 0; i < NS; i++) {
      s.P[i] = rndi(s, 65536);
      s.P2[i] = rndi(s, 65536);
    }
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// value noise on a lattice of 2^b LEDs blown off by `off` (Q8): the frame's lattice into LAT
// from `base`, then the lattice columns of row y into COL
function cloudLattice(LAT, base, off, b, seed) {
  const ix0 = off >> (b + 8), nc = (W >> b) + 2, nr = (H >> b) + 2;
  for (let r = 0; r < nr; r++)
    for (let c = 0; c < nc; c++) LAT[base + r * nc + c] = ihash(((ix0 + c) & 0xfffff) * 73 + r * 7919 + seed) >>> 24;
}
function cloudCols(LAT, base, COL, y, b) {
  const nc = (W >> b) + 2, iy = y >> b, fy = SMOOTH[((y & ((1 << b) - 1)) << 8) >> b];
  const r0 = base + iy * nc, r1 = r0 + nc;
  for (let c = 0; c < nc; c++) COL[c] = LAT[r0 + c] + (((LAT[r1 + c] - LAT[r0 + c]) * fy) >> 8);
}

export function draw(display, params) {
  const s = params.st;
  const F = s.F;
  // the night behind the harp: two layers of moonlit cloud blowing past, the high one faster
  const cover = 112 + ((16 * sn((s.w1 >> 16) + 1300)) >> 14);
  const LAT = s.lat, C0 = s.c0, C1 = s.c1, LR = s.lr, LG = s.lg, LB = s.lb;
  for (let d = 0; d < 256; d++) {
    let c = (d - cover) * 2;
    c = c < 0 ? 0 : c > 256 ? 256 : c;
    LR[d] = (52 * c) >> 8;
    LG[d] = (60 * c) >> 8;
    LB[d] = (80 * c) >> 8;
  }
  cloudLattice(LAT, 0, s.cx, 4, 101);
  cloudLattice(LAT, 64, s.cx2, 3, 202);
  for (let y = 0; y < H; y++) {
    const r0 = 4 + (y >> 5), g0 = 6 + (y >> 5), b0 = 16 + (y >> 4);
    cloudCols(LAT, 0, C0, y, 4);
    cloudCols(LAT, 64, C1, y, 3);
    // along the row each layer steps linearly from one lattice column to the next
    let j0 = 0, f0 = (s.cx >> 4) & 255, a0 = C0[0], e0 = C0[1] - a0, v0 = (a0 << 8) + e0 * f0;
    let j1 = 0, f1 = (s.cx2 >> 3) & 255, a1 = C1[0], e1 = C1[1] - a1, v1 = (a1 << 8) + e1 * f1;
    for (let x = 0; x < W; x++) {
      const d = (3 * v0 + v1) >> 10;
      const o = (y * W + x) * 3;
      F[o] = r0 + LR[d];
      F[o + 1] = g0 + LG[d];
      F[o + 2] = b0 + LB[d];
      f0 += 16;
      if (f0 >= 256) {
        f0 -= 256;
        j0++;
        a0 = C0[j0];
        e0 = C0[j0 + 1] - a0;
        v0 = (a0 << 8) + e0 * f0;
      } else v0 += e0 * 16;
      f1 += 32;
      if (f1 >= 256) {
        f1 -= 256;
        j1++;
        a1 = C1[j1];
        e1 = C1[j1 + 1] - a1;
        v1 = (a1 << 8) + e1 * f1;
      } else v1 += e1 * 32;
    }
  }
  const n = count(s);
  const sig = (s.k3 + 256) >> 1; // 0 steady lamp .. 256 strobe
  for (let i = 0; i < n; i++) {
    const xc = xat(i, n);
    const d = gauge(s, i, n);
    const core = 60 + (d >> 2); // half the wire's width, Q8 LEDs
    const m = s.M[i], m2 = s.M2[i], a = s.A[i], a2 = s.A2[i];
    const c1 = PAL[m], c2 = PAL[m2];
    const p1 = s.P[i] >> 4, p2 = s.P2[i] >> 4;
    const s1 = sn(p1), s2 = sn(p2);
    for (let y = Y0; y <= Y1; y++) {
      const t = y - Y0;
      const e1 = m > 0 ? (a * SHAPE[m * (L + 1) + t]) >> 14 : 0;
      const e2 = m2 > 0 ? (a2 * SHAPE[m2 * (L + 1) + t]) >> 14 : 0;
      const q1 = e1 >> 2, q2 = e2 >> 2;
      const sw = e2 === 0 ? (e1 < 0 ? -e1 : e1) : isqrt(e1 * e1 + e2 * e2);
      const A = sw + core;
      const wt = tdiv((q1 * q1 + 1) * 256, q1 * q1 + q2 * q2 + 2);
      // the wire is silver where it barely moves and takes its harmonic's colour as it swings
      let sat = (sw * 171) >> 8;
      if (sat > 256) sat = 256;
      const cr = 150 + (((((c1[0] * wt + c2[0] * (256 - wt)) >> 8) - 150) * sat) >> 8);
      const cg = 156 + (((((c1[1] * wt + c2[1] * (256 - wt)) >> 8) - 156) * sat) >> 8);
      const cb = 170 + (((((c1[2] * wt + c2[2] * (256 - wt)) >> 8) - 170) * sat) >> 8);
      const inv = tdiv(1 << 20, A);
      const u = ((e1 * s1) >> 14) + ((e2 * s2) >> 14);
      const x0 = (xc - A - 448) >> 8, x1 = (xc + A + 448) >> 8;
      for (let x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const dx = (x << 8) + 128 - xc;
        let zp = ((dx + 128) * inv) >> 10, zm = ((dx - 128) * inv) >> 10;
        zp = zp < -1024 ? -1024 : zp > 1024 ? 1024 : zp;
        zm = zm < -1024 ? -1024 : zm > 1024 ? 1024 : zm;
        let blur = ((ACDF[zp + 1024] - ACDF[zm + 1024]) * 123) >> 8;
        if (blur > 256) blur = 256;
        let dl = dx - u;
        if (dl < 0) dl = -dl;
        let line = 256 - ((dl * 7) >> 3);
        if (line < 0) line = 0;
        const I = ((256 - sig) * blur + sig * line) >> 8;
        if (I <= 0) continue;
        const o = (y * W + x) * 3;
        const R = F[o] + ((cr * I) >> 8), G = F[o + 1] + ((cg * I) >> 8), B = F[o + 2] + ((cb * I) >> 8);
        F[o] = R > 255 ? 255 : R;
        F[o + 1] = G > 255 ? 255 : G;
        F[o + 2] = B > 255 ? 255 : B;
      }
    }
  }
  // the leaves, turning over as they go: flat, edge on, end on
  for (let l = 0; l < NL; l++) {
    if (s.LC[l] === 0) continue;
    const x = s.LX[l] >> 8, y = s.LY[l] >> 8;
    if (x < 0 || x >= W) continue;
    const c = LEAF[s.LC[l]], t = sn(s.LP[l] * 3);
    let o = (y * W + x) * 3;
    F[o] = c[0];
    F[o + 1] = c[1];
    F[o + 2] = c[2];
    if (t > 8192 && x + 1 < W) o += 3;
    else if (t < -8192) o += W * 3;
    else continue;
    F[o] = (c[0] * 200) >> 8;
    F[o + 1] = (c[1] * 200) >> 8;
    F[o + 2] = (c[2] * 200) >> 8;
  }
  // the frame that holds them, with a brass pin at each end of each string
  for (let x = 0; x < W; x++)
    for (let k = 0; k < 3; k++) {
      const shade = k === 0 ? 70 : k === 1 ? 104 : 58;
      for (const y of [Y0 - 3 + k, Y1 + 1 + k]) {
        const o = (y * W + x) * 3;
        F[o] = shade;
        F[o + 1] = (shade * 168) >> 8;
        F[o + 2] = (shade * 112) >> 8;
      }
    }
  for (let i = 0; i < n; i++) {
    const x = xat(i, n) >> 8;
    for (const y of [Y0 - 2, Y1 + 2]) {
      const o = (y * W + x) * 3;
      F[o] = 232;
      F[o + 1] = 196;
      F[o + 2] = 120;
    }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
