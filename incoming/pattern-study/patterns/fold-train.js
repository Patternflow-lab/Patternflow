// ===== Patternflow pattern =====
// Title:   Fold Train
// Family:  foldtrain
// Idea:    A cut through a pile of rock beds squeezed from the side, where stiff limestone beds between soft shales buckle at the wavelength Biot's theory picks, the folds grow taller and tighter as the shortening builds, sprout small parasitic folds on their hinges and curl into rounded ptygmatic folds, until the youngest package locks up and a flat new one settles on top while the folded ones sink.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Biot's buckling of a stiff layer in a viscous matrix (Maurice Biot, 1961, year from memory), the fold geometry of parasitic, similar and ptygmatic folds from structural geology texts; the inverse-map drawing and the pile that locks up and sinks original, pattern round 334
// Round:   334
// ===============================
// @matrix 64x128
// @knobs Stiffness=-1..1, Squeeze=0..3, Shear=-1..1, Strata=-1..1
//
// Knob 1: Stiffness. How much stiffer the hard beds are than the soft ones round them: 4 times at -1, about 15 at the opening 0, 60 at 1. It sets the size and the shape of the folds together. The wavelength goes with the cube root of the ratio (Biot), so once squeezed the folds run 16 to 32 LEDs from crest to crest at -1 and 45 to 63 at 1. The profile goes from the round sine at -1 to the pointed chevron, straight limbs and sharp hinges, at 0.5, and to the flat-topped box fold at 1. The opening is a rounded chevron, and each package leans a little its own way from there.
// Knob 2: Squeeze. How far the pile is shortened, as the share of its length each package gives up at most: 0.08 at 0, 0.44 at the opening 2, 0.62 at 3, then scaled by 0.5 to 1.2 for each package, and the oldest beds creep on towards 0.86. The folds grow as the square root of it and the waves shorten by half of it. At 0 they are gentle waves 2 to 4 LEDs high; at 3 they stand up to 15 LEDs high with limbs nearly upright, and in the oldest packages they round into ptygmatic folds.
// Knob 3: Shear. Simple shear laid over the squeeze, leaning every hinge line. At 0, the opening, the folds stand upright and symmetric. Towards 1 the hinges lean to the left going down (Z folds), towards -1 to the right (S folds), up to about 40 degrees, held back where the limbs are steep enough to turn over. The fold trains also slide sideways at paces of their own, up to 0.4 LED a second, at every setting.
// Knob 4: Strata. How the pile is bedded: how many hard beds a package has and how thick they are. At -1 there is one, 8 to 12 LEDs thick, and the folds are long; at 0.06, the opening, three of 6 to 9 LEDs; at 1 five of 4 to 5.5 LEDs, a finely banded pile with small folds. Turning it lays every package's beds again at once. A package keeps its height.
//
// The rock. Hard beds are bone limestone, sandstone and pale siltstone, each edged with a dark line; the soft ones are ochre, rust, brick, slate and dark shale, and most packages carry one teal marker bed. Neighbouring beds always differ in lightness, a bed is a little lighter at its top than its bottom, and a thick one has a faint bedding line in its middle.
//
// The picture. The panel is the cross-section and every LED asks which bed it is in: Y = y - u(x, y), where u is how far the folding has moved that bit of rock down, and the bed table is read at Y. u comes from the package the LED sits in, blended into the next one over 40 rows. A package folds at the wavelength its hardest bed gives, L0 = 4 x thickness x (viscosity ratio / 6)^(1/3), shrunk to L0 (1 - 0.5 e) by the shortening e, with the height A = 0.2 L0 sqrt(e (2 - e)) that keeps a bed's length. Over the main fold lies a second, longer one (1.8 to 2.8 times the wavelength, a third to a half the height), a row factor of 0.65 to 1.35 that makes the folds taller in some beds than in others, and from e = 0.3 a train of small folds, nine LEDs long and strongest at the hinges. From e = 0.58 the profile rounds and the height grows by up to 1.8 times: the ptygmatic stage.
//
// The time. Each package is squeezed by the same law, e = 0.02 + Squeeze x its own factor x (1 - exp(-t / 16 s) + 0.25 (1 - exp(-t / 220 s))), so it grows fast, locks and then creeps. When the youngest package has made 0.9 of the first term, about 35 s after it came, it is locked: a flat package with its own beds, colours and fold phase is laid above the panel, and the whole pile sinks by its thickness over 16 s. Seven packages are kept and the oldest is let go. The panel opens with the youngest package a quarter of the way along, the next at 0.62 and the older ones locked, so folds are there from the first frame and keep growing.
//
// The device twin, fold-train.h, draws the same frames: the cosine and the fold profiles are tables built at load, a LED reads them and multiplies, the clocks count microseconds, the beds come from a package's seed by xorshift, and each package takes five 32-bit random draws, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const NP = 7;
const Q24 = 16777216;
const TAU_US = 16000000;
const TAU2_US = 220000000;
const SINK_US = 16000000;
const LOCK = 15099494;
const TRANS = 40;

// cosine in Q14, 512 steps a turn; the round fold profile
const COS = new Int16Array(512);
for (let i = 0; i < 512; i++) COS[i] = Math.round(Math.cos((i * 2 * Math.PI) / 512) * 16384);
// the chevron and the box fold, crests at 0, smoothed a little and brought back to 1
const PC = new Int16Array(512);
const PB = new Int16Array(512);
let MXC = 0.64;
let MXB = 2.0;
{
  const tri = new Float64Array(512);
  const box = new Float64Array(512);
  for (let i = 0; i < 512; i++) {
    const f = i / 512;
    const d = f < 0.5 ? f : 1 - f;
    tri[i] = 1 - 4 * d;
    const b = (2.0 * COS[i]) / 16384;
    box[i] = b < -1 ? -1 : b > 1 ? 1 : b;
  }
  const smooth = (src, r, dst) => {
    const t = new Float64Array(512);
    let m = 0;
    for (let i = 0; i < 512; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += src[(i + j) & 511];
      t[i] = s / (2 * r + 1);
      m = Math.max(m, Math.abs(t[i]));
    }
    for (let i = 0; i < 512; i++) dst[i] = Math.round((t[i] / m) * 16384);
    let sl = 0;
    for (let i = 0; i < 512; i++) sl = Math.max(sl, Math.abs(dst[(i + 1) & 511] - dst[(i + 511) & 511]) / 2);
    return (sl * 512) / (2 * Math.PI) / 16384;
  };
  MXC = smooth(tri, 22, PC);
  MXB = smooth(box, 8, PB);
}
// the hinge envelope of the small folds: 1 at the hinges, 0.15 on the limbs
const ENV = new Uint8Array(512);
for (let i = 0; i < 512; i++) ENV[i] = Math.round(255 * (0.15 + 0.85 * (0.5 + 0.5 * (COS[(2 * i) & 511] / 16384))));
// the wavelength factor (ratio / 6)^(1/3) for the ratio 4 x 15^u, u in 33 steps from the soft end to the stiff one
const FR = new Float32Array(33);
for (let i = 0; i < 33; i++) FR[i] = Math.pow((4 * Math.pow(15, i / 32)) / 6, 1 / 3);

// the rock: hard beds 0..2, soft beds 3..7, the marker 8
const PAL = [
  [226, 216, 192], [206, 178, 128], [150, 164, 172],
  [180, 140, 76], [140, 70, 50], [94, 48, 46], [84, 104, 120], [50, 54, 68],
  [72, 140, 130],
];
const LUM = [220, 180, 168, 135, 90, 58, 105, 50, 120];
const SOFT = [3, 4, 5, 6, 7];
const HARD = [0, 1, 0, 2];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// xorshift32, the generator the beds are laid from
const xs = (r) => {
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  return r >>> 0;
};

function newState() {
  return {
    n: 0,
    seed: new Uint32Array(NP), top: new Int32Array(NP), h: new Int32Array(NP), phi: new Int32Array(NP),
    phi2: new Int32Array(NP), phi3: new Int32Array(NP), jit: new Int32Array(NP), hc: new Int32Array(NP),
    soff: new Int32Array(NP), r2q: new Int32Array(NP), a2q: new Int32Array(NP), psi: new Int32Array(NP), lamM: new Int32Array(NP), ef: new Int32Array(NP), vel: new Int32Array(NP),
    pd1: new Float32Array(NP), pd2: new Float32Array(NP), pd3: new Float32Array(NP), sink16: 0,
    prog: new Int32Array(NP), prog2: new Int32Array(NP),
    tab: new Uint8Array(1024 * 3), stq: -1,
    pt: new Int16Array(NP * 512), ptKey: new Int32Array(NP),
    x1: new Int16Array(NP * W), x2: new Int16Array(NP * W), x3: new Int16Array(NP * W),
    sinkFrom: 0, sinkTo: 0, sinkT: 0, sinking: false,
    k1q: 16, emax: 0.45, k3: 0,
    // per package, this frame
    a16: new Int32Array(NP), b16: new Int32Array(NP), c16: new Int32Array(NP), gam: new Float32Array(NP),
    qt: new Float32Array(NP), qt2: new Float32Array(NP), qt3: new Float32Array(NP), qm: new Float32Array(NP),
    mid: new Float32Array(NP), bot: new Float32Array(NP),
  };
}

// a package's own fields: five random draws in a fixed order, the rest from its seed; the caller says where it sits
function makePkg(st, i) {
  st.seed[i] = rnd32() | 1;
  st.phi[i] = rnd32() >>> 23;
  st.jit[i] = 200 + (rnd32() >>> 25);
  st.h[i] = 40 + (rnd32() >>> 28);
  st.phi2[i] = rnd32() >>> 23;
  const h1 = xs(st.seed[i] ^ 0x9e3779b9);
  const h2 = xs(h1);
  const h3 = xs(h2);
  st.soff[i] = ((h1 >>> 24) % 13) - 6;
  st.r2q[i] = 29 + (((h1 >>> 16) & 255) >> 4);
  st.a2q[i] = 77 + ((((h1 >>> 8) & 255) * 51) >> 8);
  st.phi3[i] = h2 >>> 23;
  st.psi[i] = (h2 >>> 14) & 511;
  st.lamM[i] = 36 + (h2 & 63);
  st.ef[i] = 128 + (((h3 >>> 24) * 179) >> 8);
  st.vel[i] = (h3 & 255) - 128;
  st.pd1[i] = 0;
  st.pd2[i] = 0;
  st.pd3[i] = 0;
}

// the beds of package p, from its seed and the Strata step, written into the ring of half-LED steps;
// `below` is the colour of the bed under it, which this package's last bed must not match; returns its own first
function fillPkg(st, p, below) {
  let r = st.seed[p];
  const next = () => {
    r = xs(r);
    return r;
  };
  const Hh = st.h[p] * 2;
  const stq = st.stq;
  const nC = 1 + ((stq * 9) >> 6);
  const hc0 = 20 - ((stq * 95) >> 8);
  const cth = [0, 0, 0, 0, 0];
  let sumC = 0;
  let hmax = 0;
  for (let i = 0; i < nC; i++) {
    const t = (hc0 * (13 + (next() >>> 29))) >> 4;
    cth[i] = t;
    sumC += t;
    if (t > hmax) hmax = t;
  }
  st.hc[p] = hmax;
  const M = Hh - sumC;
  const gw = [0, 0, 0, 0, 0, 0];
  let wsum = 0;
  for (let g = 0; g <= nC; g++) {
    gw[g] = 2 + (next() >>> 30);
    wsum += gw[g];
  }
  // the beds from the top: start, end, colour, hard
  const bs = [];
  const be = [];
  const bc = [];
  const bh = [];
  let pos = 0;
  let used = 0;
  for (let g = 0; g <= nC; g++) {
    const G = g < nC ? Math.floor((M * gw[g]) / wsum) : M - used;
    used += G;
    const m = G < 14 ? 1 : G < 28 ? 2 : 3;
    let done = 0;
    for (let k = 0; k < m; k++) {
      const t = k === m - 1 ? G - done : Math.floor(G / m);
      done += t;
      bs.push(pos);
      be.push(pos + t);
      bh.push(0);
      pos += t;
    }
    if (g < nC) {
      bs.push(pos);
      be.push(pos + cth[g]);
      bh.push(1);
      pos += cth[g];
    }
  }
  const nb = bs.length;
  let prev = -1;
  for (let k = 0; k < nb; k++) {
    let c;
    if (bh[k]) c = HARD[next() >>> 30];
    else {
      c = SOFT[next() % 5];
      for (let tries = 0; tries < 5; tries++) {
        const clash = (o) => o >= 0 && (c === o || Math.abs(LUM[c] - LUM[o]) < 40);
        if (!clash(prev) && !(k === nb - 1 && clash(below))) break;
        c = SOFT[(SOFT.indexOf(c) + 1) % 5];
      }
    }
    bc.push(c);
    prev = c;
  }
  if (next() >>> 28 < 14) {
    const k = next() % nb;
    if (!bh[k] && k > 0 && k < nb - 1) bc[k] = 8;
  }
  const tab = st.tab;
  const base = st.top[p] * 2;
  for (let k = 0; k < nb; k++) {
    const a = bs[k];
    const b = be[k];
    const col = PAL[bc[k]];
    const hard = bh[k];
    // a thick bed gets a faint bedding line somewhere in its middle
    const lam = b - a >= 12 ? a + (((b - a) * (5 + (next() >>> 30))) >> 4) : -1;
    for (let t = a; t < b; t++) {
      const tt = (((t - a) * 256) / (b - a)) | 0;
      let shade = 280 - ((tt * 48) >> 8);
      if (hard) {
        shade = (shade * 230) >> 8;
        if (t - a < 2 || b - 1 - t < 2) shade = (shade * 141) >> 8;
      }
      if (t === lam) shade = (shade * 214) >> 8;
      const o = ((base + t) & 1023) * 3;
      for (let c = 0; c < 3; c++) {
        const v = (col[c] * shade) >> 8;
        tab[o + c] = v > 255 ? 255 : v;
      }
    }
  }
  return bc[0];
}

// every package into the ring, the lowest first, then the ring softened one step either way
function fillRing(st) {
  let below = -1;
  for (let p = st.n - 1; p >= 0; p--) below = fillPkg(st, p, below);
  const tab = st.tab;
  const p0 = [tab[0], tab[1], tab[2]];
  let a = tab[1023 * 3], b = tab[1023 * 3 + 1], c = tab[1023 * 3 + 2];
  for (let i = 0; i < 1024; i++) {
    const o = i * 3;
    const n = (i + 1) & 1023;
    const nr = n === 0 ? p0[0] : tab[n * 3];
    const ng = n === 0 ? p0[1] : tab[n * 3 + 1];
    const nb = n === 0 ? p0[2] : tab[n * 3 + 2];
    const r0 = tab[o], g0 = tab[o + 1], b0 = tab[o + 2];
    tab[o] = (a + 2 * r0 + nr) >> 2;
    tab[o + 1] = (b + 2 * g0 + ng) >> 2;
    tab[o + 2] = (c + 2 * b0 + nb) >> 2;
    a = r0;
    b = g0;
    c = b0;
  }
  for (let i = 0; i < NP; i++) st.ptKey[i] = -1;
}

const INIT_PROG = [4194304, 10401873, Q24, Q24, Q24, Q24];
const INIT_PROG2 = [0, 1342177, 5033164, 8388608, 11744051, 15099494];

function start(st) {
  st.n = 6;
  let top = -24;
  for (let i = 0; i < 6; i++) {
    makePkg(st, i);
    st.top[i] = top;
    top += st.h[i];
    st.prog[i] = INIT_PROG[i];
    st.prog2[i] = INIT_PROG2[i];
  }
  st.stq = 17;
  fillRing(st);
}

// the youngest package has locked: a flat one above it, and the whole pile sinks by its thickness
function settle(st) {
  const keep = st.n < NP ? st.n : NP - 1;
  for (let i = keep - 1; i >= 0; i--) {
    st.seed[i + 1] = st.seed[i];
    st.top[i + 1] = st.top[i];
    st.h[i + 1] = st.h[i];
    st.phi[i + 1] = st.phi[i];
    st.phi2[i + 1] = st.phi2[i];
    st.phi3[i + 1] = st.phi3[i];
    st.jit[i + 1] = st.jit[i];
    st.hc[i + 1] = st.hc[i];
    st.soff[i + 1] = st.soff[i];
    st.r2q[i + 1] = st.r2q[i];
    st.a2q[i + 1] = st.a2q[i];
    st.psi[i + 1] = st.psi[i];
    st.lamM[i + 1] = st.lamM[i];
    st.ef[i + 1] = st.ef[i];
    st.vel[i + 1] = st.vel[i];
    st.pd1[i + 1] = st.pd1[i];
    st.pd2[i + 1] = st.pd2[i];
    st.pd3[i + 1] = st.pd3[i];
    st.prog[i + 1] = st.prog[i];
    st.prog2[i + 1] = st.prog2[i];
  }
  st.n = keep + 1;
  const above = st.top[1];
  makePkg(st, 0);
  st.top[0] = above - st.h[0];
  st.prog[0] = 1677721;
  st.prog2[0] = 0;
  st.sinkFrom = st.sinkTo;
  st.sinkTo += st.h[0];
  st.sinkT = 0;
  st.sinking = true;
  fillRing(st);
}

export function setup(params) {
  params.st = newState();
}

const clampf = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a, b, v) => {
  const t = clampf((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const wrap512 = (v) => (v >= 512 ? v - 512 : v < 0 ? v + 512 : v);

// this frame's numbers for every package: fold size and wavelength from the squeeze, the profile mix, the tilt, the sideways drift
function derive(st, us) {
  let sink = st.sinkTo;
  if (st.sinking) {
    const t = st.sinkT / SINK_US;
    sink = st.sinkFrom + (st.sinkTo - st.sinkFrom) * t * t * (3 - 2 * t);
  }
  st.sink16 = Math.floor(sink * 16 + 0.5);
  const dt = us / 1000000;
  for (let p = 0; p < st.n; p++) {
    const pr = st.prog[p] / Q24;
    const pr2 = st.prog2[p] / Q24;
    let e = 0.02 + ((st.emax * st.ef[p]) / 256) * (pr + 0.25 * pr2);
    if (e > 0.86) e = 0.86;
    let lam0 = 4 * (st.hc[p] * 0.5) * FR[st.k1q];
    lam0 = (lam0 < 14 ? 14 : lam0 > 66 ? 66 : lam0) * (st.jit[p] / 256);
    const lam = lam0 * (1 - 0.5 * e);
    const ptv = smoothstep(0.58, 0.82, e);
    let A = 0.2 * lam0 * Math.sqrt(e * (2 - e)) * (1 + 0.8 * ptv);
    if (A > 15) A = 15;
    const ptq = Math.floor(ptv * 15.99);
    const pf = ptq / 15;
    // this package's fold profile: the Stiffness step moved a little by its own offset, rounder as it tightens
    let kq = st.k1q + st.soff[p];
    kq = kq < 0 ? 0 : kq > 32 ? 32 : kq;
    const u = kq / 32;
    let wR = 0, wC = 0, wB = 0;
    if (u <= 0.75) {
      wC = u / 0.75;
      wR = 1 - wC;
    } else {
      wB = (u - 0.75) / 0.25;
      wC = 1 - wB;
    }
    const w8R = Math.floor(256 * (wR + pf * (1 - wR)) + 0.5);
    const w8C = Math.floor(256 * wC * (1 - pf) + 0.5);
    const w8B = 256 - w8R - w8C;
    const key = kq * 16 + ptq;
    if (st.ptKey[p] !== key) {
      st.ptKey[p] = key;
      const o = p * 512;
      for (let i = 0; i < 512; i++) st.pt[o + i] = (w8R * COS[i] + w8C * PC[i] + w8B * PB[i]) >> 8;
    }
    const mx = (w8R + w8C * MXC + w8B * MXB) / 256;
    const qr = 6.2831853 / lam;
    const a2 = st.a2q[p] / 256;
    const r2 = st.r2q[p] / 16;
    const cap = 1.0 / (A * qr * (mx + a2 / r2) + 0.001);
    st.gam[p] = st.k3 * (cap < 0.9 ? cap : 0.9);
    st.a16[p] = Math.floor(A * 16 + 0.5);
    st.c16[p] = Math.floor(a2 * A * 16 + 0.5);
    const pa = smoothstep(0.3, 0.55, e);
    st.b16[p] = Math.floor(0.22 * A * pa * 16 + 0.5);
    st.qt[p] = 512 / lam;
    st.qt3[p] = 512 / (lam * r2);
    st.qt2[p] = (512 / 9) / ((st.jit[p] / 256) * (1 - 0.25 * e));
    st.qm[p] = 512 / st.lamM[p];
    st.mid[p] = st.top[p] + st.h[p] * 0.5 + sink;
    st.bot[p] = st.top[p] + st.h[p] + sink;
    // each fold train slides sideways at its package's own pace, as a phase that is kept from one frame to the next
    const v = (st.vel[p] / 320) * dt;
    st.pd1[p] = wrap512(st.pd1[p] + st.qt[p] * v);
    st.pd2[p] = wrap512(st.pd2[p] + st.qt2[p] * v);
    st.pd3[p] = wrap512(st.pd3[p] + st.qt3[p] * v);
    const o1 = st.phi[p] + Math.floor(st.pd1[p]), o2 = st.phi2[p] + Math.floor(st.pd2[p]), o3 = st.phi3[p] + Math.floor(st.pd3[p]);
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - 32;
      st.x1[p * W + x] = (Math.floor(st.qt[p] * dx) + o1) & 511;
      st.x2[p * W + x] = (Math.floor(st.qt2[p] * dx) + o2) & 511;
      st.x3[p * W + x] = (Math.floor(st.qt3[p] * dx) + o3) & 511;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = clampf(kv[0], -1, 1);
  const k2 = clampf(kv[1], 0, 3);
  st.k3 = clampf(kv[2], -1, 1);
  const k4 = clampf(kv[3], -1, 1);
  st.k1q = Math.floor(((k1 + 1) / 2) * 32 + 0.5);
  st.emax = 0.08 + (0.54 * k2) / 3;
  const stq = Math.floor(((k4 + 1) / 2) * 32 + 0.5);
  if (st.n === 0) start(st);
  if (stq !== st.stq) {
    st.stq = stq;
    fillRing(st);
  }

  const us = Math.round(dt * 1e6);
  for (let p = 0; p < st.n; p++) {
    st.prog[p] += Math.floor(((Q24 - st.prog[p]) * us) / TAU_US);
    st.prog2[p] += Math.floor(((Q24 - st.prog2[p]) * us) / TAU2_US);
  }
  if (st.sinking) {
    st.sinkT += us;
    if (st.sinkT >= SINK_US) {
      st.sinkT = SINK_US;
      st.sinking = false;
    }
  } else if (st.prog[0] >= LOCK) settle(st);
  derive(st, us);
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  const n = st.n;
  const sink16 = st.sink16;
  const tab = st.tab;
  let j = 0;
  for (let y = 0; y < H; y++) {
    const yc = y + 0.5;
    while (j < n - 1 && yc >= st.bot[j] + TRANS / 2) j++;
    let wq = 0;
    if (j < n - 1 && yc > st.bot[j] - TRANS / 2) {
      const t = (yc - (st.bot[j] - TRANS / 2)) / TRANS;
      wq = Math.floor(t * t * (3 - 2 * t) * 256);
    }
    const pa = j;
    const pb = j + 1 < n ? j + 1 : j;
    const dya = yc - st.mid[pa];
    const dyb = yc - st.mid[pb];
    const ra1 = Math.floor(st.qt[pa] * st.gam[pa] * dya);
    const ra2 = Math.floor(st.qt2[pa] * st.gam[pa] * dya);
    const ra3 = Math.floor(st.qt3[pa] * st.gam[pa] * dya);
    const rb1 = Math.floor(st.qt[pb] * st.gam[pb] * dyb);
    const rb2 = Math.floor(st.qt2[pb] * st.gam[pb] * dyb);
    const rb3 = Math.floor(st.qt3[pb] * st.gam[pb] * dyb);
    const ga = 256 + ((COS[(st.psi[pa] + Math.floor(st.qm[pa] * dya)) & 511] * 90) >> 14);
    const gb = 256 + ((COS[(st.psi[pb] + Math.floor(st.qm[pb] * dyb)) & 511] * 90) >> 14);
    const oa = pa * 512, ob = pb * 512;
    const xa = pa * W, xb = pb * W;
    const aa = st.a16[pa], ba = st.b16[pa], ca = st.c16[pa];
    const ab = st.a16[pb], bb = st.b16[pb], cb = st.c16[pb];
    for (let x = 0; x < W; x++) {
      const i1 = (st.x1[xa + x] + ra1) & 511;
      let d = (aa * st.pt[oa + i1] + ca * COS[(st.x3[xa + x] + ra3) & 511]) >> 14;
      d = (d * ga) >> 8;
      if (ba) d += (((ba * ENV[i1]) >> 8) * COS[(st.x2[xa + x] + ra2) & 511]) >> 14;
      if (wq) {
        const j1 = (st.x1[xb + x] + rb1) & 511;
        let d2 = (ab * st.pt[ob + j1] + cb * COS[(st.x3[xb + x] + rb3) & 511]) >> 14;
        d2 = (d2 * gb) >> 8;
        if (bb) d2 += (((bb * ENV[j1]) >> 8) * COS[(st.x2[xb + x] + rb2) & 511]) >> 14;
        d = (d * (256 - wq) + d2 * wq) >> 8;
      }
      const Y16 = y * 16 + 8 - d - sink16;
      const o = ((Y16 >> 3) & 1023) * 3;
      display.setPixel(x, y, tab[o], tab[o + 1], tab[o + 2]);
    }
  }
}
