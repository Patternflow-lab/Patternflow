// ===== Patternflow pattern =====
// Title:   Boule Pull
// Family:  czochralski
// Idea:    A single-crystal boule is pulled up out of a glowing crucible of melt while the scene scrolls so the growth boundary stays near the bottom third, and a feedback loop on the melt's heat thins the rod to a Dash neck, flares it into a shoulder, holds a body whose width drifts and is caught, and now and then pinches it back to a waist, while its heat fades from white-orange through red to steel and bowl-shaped striations stack up in it, spaced by the pull and bent by the spin.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 305; after the crystal-pulling method (Jan Czochralski, 1916) and the thin neck that lets dislocations grow out of the seed (William Dash, 1958), with the diameter held by a feedback on melt temperature
// Round:   307
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pull=1.6..6, Spin=0.6..3.6, Wander=0.02..0.3
//
// Knob 1: Hue. Turns the heat colours from orange back through red and violet to blue-white, the cold steel half a turn behind them. At 0 the melt is white-orange and the rod cools through red to blue-grey steel; at 0.5 the heat is magenta and at 1 blue-white, with the steel gone warm grey.
// Knob 2: Pull. 1.6 to 6 LEDs a second, opening at 2. How fast the rod is drawn up, so how fast the scene scrolls. The stripes lie one rotation apart, and a turn takes less time at a faster pull, so they sit 5 LEDs apart at 1.6, 6 at the opening and 12 at 6. A faster pull thins the body from 20 LEDs of radius to 14 and lets the heat run farther up the rod.
// Knob 3: Spin. 0.6 to 3.6 turns a minute, opening at 0.6. How fast the crucible turns, which sets how fast the melt's surface swirls, and with it how far the growth boundary bows down into the melt and how deep the bowls of the stripes are, 5 LEDs at the edge of the body at 0.6 and 12 at 3.6, with the stripes leaning more as it climbs.
// Knob 4: Wander. 0.02 to 0.3, opening at 0.06. How hard the heat in the melt is disturbed. At 0.02 the body drifts a LED or two either side of its width, the stripes are faint and the melt only stirs. At 0.3 the radius wanders up to 6 LEDs either side before the loop pulls it back, the stripes deepen and gather where two beats meet, and the melt boils in bright patches.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const CX = 32;            // the axis of the rod
const YI = 88;            // row of the growth boundary on the axis; the scene scrolls so it stays here
const YS = 93;            // row of the melt's free surface
const YW = 80;            // top of the crucible wall
const DZ = 0.5;           // LEDs of rod between two entries of the history
const NH = 360;           // entries kept, 180 LEDs of rod, the panel shows 105
const ZPRE = 66;          // LEDs of rod already pulled when the first frame is drawn
const R_SEED = 7;         // radius of the seed crystal
const R_REF = 20;         // the radius the bowl depth is quoted at
const KD = 0.4;           // damping of the diameter loop
const T_STRIPE = 3.3;     // seconds a rotation takes at the slowest pull, and so the stripe spacing; it shortens as the pull quickens
const SPIN_LO = 0.6, SPIN_HI = 3.6;
const RM = 28;            // radius of the melt in LEDs, for the swirl's foreshortening
const NA = 40, NB = 16;   // the swirl's noise lattice: round the crucible, and down into the melt

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const atanh = (x) => 0.5 * Math.log((1 + x) / (1 - x));
const gs = (st) => sqrt(-2 * Math.log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));
// one step of a unit-variance Ornstein-Uhlenbeck process that forgets in tau seconds
const ou = (st, z, d, tau) => {
  const a = exp(-d / tau);
  return z * a + sqrt(1 - a * a) * gs(st);
};

// ---- colour ---------------------------------------------------------------
// The heat ramp: T 0 is steel, 0.2 a dull red, 0.42 red-orange, 0.62 orange, 0.8 yellow-orange, 1 near white.
// Each key is hue offset, saturation, value; the knob adds to the hue and the steel sits half a turn off.
const KEYS = [
  [0, 0.55, 0.28, 0.3], [0.09, 0.58, 0.3, 0.32], [0.2, -0.03, 0.97, 0.52], [0.42, 0.0, 1, 0.85],
  [0.62, 0.032, 0.97, 1], [0.8, 0.068, 0.8, 1], [1, 0.1, 0.28, 1],
];
const lut = new Float32Array(256 * 3);
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  out[o + 1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  out[o + 2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
const kc = new Float32Array(KEYS.length * 3);
function buildLut(hue) {
  const base = 0.04 - 0.5 * hue;   // the knob turns the heat back through red and violet to blue
  for (let k = 0; k < KEYS.length; k++) hsv(base + KEYS[k][1], KEYS[k][2], KEYS[k][3], kc, k * 3);
  for (let i = 0; i < 256; i++) {
    const T = i / 255;
    let k = 0;
    while (k < KEYS.length - 2 && T > KEYS[k + 1][0]) k++;
    const f = cl((T - KEYS[k][0]) / (KEYS[k + 1][0] - KEYS[k][0]), 0, 1), s = f * f * (3 - 2 * f);
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = 255 * (kc[k * 3 + c] + (kc[(k + 1) * 3 + c] - kc[k * 3 + c]) * s);
  }
}

// ---- the crucible: fixed shapes, worked out once ---------------------------
function sdfRR(px, py, x0, y0, x1, y1, r) {
  const qx = abs(px - (x0 + x1) / 2) - ((x1 - x0) / 2 - r), qy = abs(py - (y0 + y1) / 2) - ((y1 - y0) / 2 - r);
  const ax = max(qx, 0), ay = max(qy, 0);
  return sqrt(ax * ax + ay * ay) + min(max(qx, qy), 0) - r;
}
const WALL = new Float32Array(NPX);   // how much of the LED the crucible wall covers
const MELT = new Float32Array(NPX);   // how much the melt covers
const MT = new Float32Array(NPX);     // the melt's heat there before the swirl
const AZ = new Float32Array(NPX);     // the azimuth of the melt surface seen at that column, radians
const DEP = new Float32Array(NPX);    // rows below the melt surface
const WT = new Float32Array(NPX);     // the wall's heat
(function buildCrucible() {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, px = x + 0.5, py = y + 0.5;
      const so = max(sdfRR(px, py, 0, YW - 40, 64, 128, 17), YW - py);
      const si = sdfRR(px, py, 3, YW - 40, 61, 124, 13);
      const out = cl(0.5 - so, 0, 1), inn = cl(0.5 - si, 0, 1);
      MELT[p] = inn * cl(py - YS + 0.5, 0, 1);
      WALL[p] = max(0, out - inn);
      const dx = px - CX, dep = max(py - YS, 0);
      DEP[p] = dep;
      AZ[p] = Math.asin(cl(dx / RM, -0.97, 0.97));
      MT[p] = 0.62 - 0.0055 * dep - 0.1 * sstep(14, 29, abs(dx)) - 0.1 * sstep(10, 30, dep) * sstep(10, 29, abs(dx));
      WT[p] = py < YS ? 0.2 + 0.2 * sstep(YS - 14, YS, py) : 0.42 - 0.06 * sstep(YS, 124, py);
    }
})();

export function setup(params) {
  const f32 = (n) => new Float32Array(n);
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0, seed: 0,
    k: [0, 2, SPIN_LO, 0.06], ks: [0, 2, SPIN_LO, 0.06], hueBuilt: -9,
    // the rod: how far it has been pulled, its radius, the radius the loop is told to hold, the heat the loop sets
    z: 0, R: R_SEED, Rt: 3.6, Th: 0, v: 2, neck: 1, kw: 0,
    slope: 0, stage: 0, rn: 3.3, zNeck: 22, tNext: 0, zHold: 0,
    d1: 0, d2: 0, th2: 1.3, th3: 2.1, zr: 1, zi: 0, w2: 0, th4: 0, am: 0, pw: 0, kap: 0.0075, e: 0, S: 0,
    // what the rod remembers of each stretch: radius, bowl curvature, lean, stripe
    hR: f32(NH).fill(R_SEED), hK: f32(NH).fill(0.003), hE: f32(NH), hS: f32(NH),
    swirl: 0, noise: f32(NA * NB),
  };
  for (let i = 0; i < st.noise.length; i++) st.noise[i] = rnd(st) * 2 - 1;
  st.seed = (rnd(st) * 4294967296) | 0;
  st.zr = gs(st); st.zi = gs(st); st.th2 = rnd(st) * TAU; st.th3 = rnd(st) * TAU;
  st.d1 = gs(st); st.d2 = gs(st);
  params.st = st;
}

// ---- the pulled rod --------------------------------------------------------
function keep(st) {
  while (st.kw * DZ <= st.z) {
    const i = st.kw % NH;
    st.hR[i] = st.R; st.hK[i] = st.kap; st.hE[i] = st.e; st.hS[i] = st.S;
    st.kw++;
  }
}

// one step of the pull, h seconds long
function stepRod(st, h) {
  const vk = st.ks[1], wn = st.ks[3];
  const k3 = cl((st.ks[2] - SPIN_LO) / (SPIN_HI - SPIN_LO), 0, 1);
  const Rb = R_REF - 1.4 * (vk - 1.6);
  st.t += h;

  // the pull rate: the knob, and faster while the neck is made
  const necking = st.stage === 0 || st.stage === 3 || st.stage === 4 ? 1 : 0;
  st.neck += (necking - st.neck) * (1 - exp(-h / 1.1));
  const vT = vk * (1 + 0.65 * st.neck);
  st.v += (vT - st.v) * (1 - exp(-h / 0.5));
  const dz = st.v * h;

  // the programme: neck, shoulder, body, and at random a neck again
  let goal = Rb;
  switch (st.stage) {
    case 0: goal = st.rn; if (st.z >= st.zNeck) st.stage = 1; break;
    case 1: if (st.Rt >= Rb - 0.05) { st.stage = 2; st.tNext = st.z + 230 + 380 * rnd(st); } break;
    case 2: if (st.z >= st.tNext) { st.stage = 3; st.rn = Rb * (0.42 + 0.14 * rnd(st)); } break;
    case 3: goal = st.rn; if (st.Rt <= st.rn + 0.05) { st.stage = 4; st.zHold = st.z + 10 + 9 * rnd(st); } break;
    default: goal = st.rn; if (st.z >= st.zHold) st.stage = 1;
  }
  const dRt = cl(goal - st.Rt, -0.8 * dz, 0.62 * dz);
  st.Rt += dRt;

  // the loop: the radius error sets a melt temperature, which the melt follows with a lag of 1.6 s, and the temperature sets how fast
  // the rod widens or thins as it is pulled. The disturbance is heat the loop does not see.
  st.d1 = ou(st, st.d1, dz, 16);
  st.d2 = ou(st, st.d2, dz, 55);
  const D = st.d1 + 0.7 * st.d2 + 0.5 * sin(TAU * st.z / 61);
  const wv = (0.08 + 1.2 * wn) / sqrt(1 + 0.3 * (st.v - 1.6));
  const ref = dRt / max(dz, 1e-6);
  const cmd = cl(0.14 * (st.Rt - st.R) - KD * (st.slope - ref) + atanh(ref), -1.6, 1.6);
  st.Th += (-cmd - st.Th) * (1 - exp(-h / 1.6));
  st.slope = tanh(-st.Th + wv * D);
  st.R = cl(st.R + dz * st.slope, st.stage === 2 ? 0.62 * Rb : 2.4, min(Rb + 6, 24.5));
  st.z += dz;

  // the stripes: one rotation apart, with a second beat that does not divide it
  const T0 = T_STRIPE * (1.6 / vk) ** 0.4;
  // the rotation beat is an oscillator that is shaken: it holds a period of T0 but its strength and phase wander, so no two stripes match
  const fo = exp(-h / (2.2 * T0)), go = sqrt(1 - fo * fo), ang = TAU * h / T0, ca = cos(ang), sa = sin(ang);
  const nr = fo * (st.zr * ca - st.zi * sa) + go * gs(st), ni = fo * (st.zr * sa + st.zi * ca) + go * gs(st);
  st.zr = nr; st.zi = ni;
  st.th2 += TAU * h / (T0 * 1.618);
  st.th3 += TAU * h / 31;
  st.th2 %= TAU; st.th3 %= TAU;
  const b = 0.3 + 3.2 * wn;
  st.w2 = ou(st, st.w2, h, 2.2);
  st.th4 += TAU * h / (T0 * 0.74 * (1 + 0.35 * st.w2));
  st.th4 %= TAU;
  const raw = (0.85 * st.zr + b * sin(st.th2) + 0.55 * sin(st.th4)) / (1 + 0.6 * b + 0.3);
  const pitch = st.v * T0;
  // every turn of the crystal leaves its own strength of stripe
  st.am = ou(st, st.am, h, 0.9 * T0);
  st.S = tanh(2.8 * raw * (0.8 + 0.2 * sin(st.th3)) * cl(0.85 + 0.6 * st.am, 0.25, 1.5)) * sstep(3, 5.6, pitch) * (0.8 + 0.8 * (wn - 0.02) / 0.28);
  st.pw = ou(st, st.pw, h, 40);

  // the bowl of the growth boundary and its lean
  // (the curvature changes at most 0.0008 a LED of rod, and the lean follows the length pulled, so the stripes never fold over each other)
  const cb = 5 + 7 * k3;
  st.kap += cl(cb / (R_REF * R_REF) - st.kap, -0.0008 * dz, 0.0008 * dz);
  st.e = (0.6 + 2.4 * k3) * (0.6 * sin(TAU * st.z / 45 + 0.7) + 0.4 * sin(TAU * st.z / 71 + 2.2));
  keep(st);
  st.swirl += h * st.ks[2] / 60;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, SPIN_LO, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 1.6, 6), cl(kv[2], SPIN_LO, SPIN_HI), cl(kv[3], 0.02, 0.3)];
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.rn = 3 + 0.9 * rnd(st);
    st.Rt = st.rn;
    st.v = st.ks[1] * 1.65;
    st.kap = (5 + 7 * cl((st.ks[2] - SPIN_LO) / (SPIN_HI - SPIN_LO), 0, 1)) / (R_REF * R_REF);
    // the first picture is already a rod: the neck, the shoulder and some body have been pulled with these knobs
    for (let f = 0; f < 6000 && st.z < ZPRE; f++) stepRod(st, 1 / 30);
    st.swirl = rnd(st);
  }
  const d = cl(dt || 0, 0, 0.1);
  // the melt's cells forget themselves in about eight seconds, each its own way, so the swirl boils and is never the same twice
  if (d > 0) {
    const f = exp(-d / 8), g = sqrt(1 - f * f) * 0.62, nz = st.noise;
    for (let i = 0; i < nz.length; i++) nz[i] = nz[i] * f + g * gs(st);
  }
  const a = 1 - exp(-d / 0.25);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  if (d > 0) {
    const n = Math.ceil(d * 40), h = d / n;
    for (let i = 0; i < n; i++) stepRod(st, h);
  }
}

// ---- drawing ---------------------------------------------------------------
let gR = 0, gK = 0, gE = 0, gS = 0;
// what the rod remembers at pulled length u
function rd(st, u) {
  const f = u / DZ;
  if (f >= st.kw - 1) { gR = st.R; gK = st.kap; gE = st.e; gS = st.S; return; }
  const i0 = floor(f), fr = f - i0;
  const a = ((i0 % NH) + NH) % NH, b = (a + 1) % NH;
  gR = st.hR[a] + (st.hR[b] - st.hR[a]) * fr;
  gK = st.hK[a] + (st.hK[b] - st.hK[a]) * fr;
  gE = st.hE[a] + (st.hE[b] - st.hE[a]) * fr;
  gS = st.hS[a] + (st.hS[b] - st.hS[a]) * fr;
}

// the heat of the rod above the growth boundary: a plateau of orange that falls away to steel
function heat(above, reach) {
  const a = max(above, 0) / reach;
  return 0.78 * exp(-(a ** 2.4));
}

// value noise on a hashed lattice: no table, no end, so what is pulled never repeats. It is read in the rod's own coordinates, so the
// stripes are stronger in one patch of the section and fade in another, and the patches go up with the stripes.
function hn(i, j, seed) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}
function vn(x, y, seed) {
  const fx = floor(x), fy = floor(y);
  let u = x - fx, v = y - fy;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hn(fx, fy, seed), b = hn(fx + 1, fy, seed), c = hn(fx, fy + 1, seed), d = hn(fx + 1, fy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// smooth value noise, periodic round the crucible
function swirlAt(noise, a, b) {
  const fa = floor(a), fb = floor(b);
  let u = a - fa, v = b - fb;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a0 = ((fa % NA) + NA) % NA, a1 = (a0 + 1) % NA, b0 = ((fb % NB) + NB) % NB, b1 = (b0 + 1) % NB;
  const n00 = noise[b0 * NA + a0], n10 = noise[b0 * NA + a1], n01 = noise[b1 * NA + a0], n11 = noise[b1 * NA + a1];
  return n00 + (n10 - n00) * u + (n01 - n00) * v + (n00 - n10 - n01 + n11) * u * v;
}

// big slow patches of the melt, blended from one time slice of hashed noise to the next
function coarse(x, y, k, f, seed) {
  const a = vn(x, y, seed + k * 7919), b = vn(x, y, seed + (k + 1) * 7919);
  return a + (b - a) * f * f * (3 - 2 * f);
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  if (abs(st.ks[0] - st.hueBuilt) > 1e-4) { buildLut(st.ks[0]); st.hueBuilt = st.ks[0]; }
  const zc = st.z;
  const vk = st.ks[1];
  const reach = 66 + 3 * vk;                    // how far up the rod its heat runs, in LEDs
  const Rnow = st.R, kNow = st.kap, eNow = st.e;
  const noise = st.noise;
  const pwr = 1 + 0.1 * st.pw;                    // the heater's power drifts a little
  const mot = 0.16 + 1.5 * st.ks[3];               // how strongly the melt mottles, with the heat disturbance
  const shim = 0.09 + 0.5 * st.ks[3];              // and how hard the heat shimmers
  const ph = st.swirl * TAU;
  const tk = floor(st.t / 5), cf = st.t / 5 - tk;
  const tk2 = floor(st.t / 4), cf2 = st.t / 4 - tk2;
  const sw = st.t * 0.045;

  for (let y = 0; y < H; y++) {
    const yc = y + 0.5, u0 = zc - (YI - yc);
    const above = YI - yc;
    rd(st, u0 + kNow * Rnow * Rnow);
    const Rrow = gR;
    const Tax = heat(above, reach) * pwr * (0.86 + 0.14 * cl(Rrow / 14, 0, 1));
    const lx0 = max(0, floor(CX - Rrow - 3)), lx1 = min(W - 1, floor(CX + Rrow + 3));
    for (let x = 0; x < W; x++) {
      const p = y * W + x, dx = x + 0.5 - CX, adx = abs(dx);
      // ground: a faint warm haze round the hot end, and the glow the rod throws on it
      let r = 0, g = 0, b = 0;
      if (yc < YS) {
        const hz = 0.05 * exp(-(YS - yc) / 22) * (1 - 0.5 * adx / 32);
        const ex = max(adx - Rrow, 0);
        const halo = 0.55 * Tax * Tax * exp(-ex / 4) * (above > -6 ? 1 : 0);
        const li = (floor(cl(0.3 + 0.3 * Tax, 0, 1) * 255)) * 3;
        const amp = hz + halo * 0.55;
        r = lut[li] * amp; g = lut[li + 1] * amp; b = lut[li + 2] * amp;
      }
      // the crucible wall
      const wc = WALL[p];
      if (wc > 0) {
        const T = WT[p] + 0.06 * swirlAt(noise, x * 0.3 + y * 0.11, y * 0.16 + st.t * 0.02);
        const li = floor(cl(T, 0, 1) * 255) * 3, k = 0.82;
        r += (lut[li] * k - r) * wc; g += (lut[li + 1] * k - g) * wc; b += (lut[li + 2] * k - b) * wc;
      }
      // the melt, with its surface turning
      const mc = MELT[p];
      if (mc > 0) {
        const dep = DEP[p];
        const sa = (AZ[p] + ph) / TAU * NA, sb = dep / 3.4 + sw;
        const n = cl(1.2 * swirlAt(noise, sa, sb) + 0.8 * swirlAt(noise, sa * 1.7 + 13.3, sb * 1.7 + 7.1), -1, 1);
        let T = MT[p] + mot * n * (1 - 0.55 * sstep(0, 30, dep)) + 0.1 * exp(-dep / 1.6);
        T += 0.12 * exp(-max(adx - Rnow, 0) / 9) * exp(-dep / 9) + 0.42 * coarse((AZ[p] + ph) * 3.4 + 30, dep / 7, tk, cf, st.seed);
        const li = floor(cl(T, 0.3, 1) * 255) * 3;
        r += (lut[li] - r) * mc; g += (lut[li + 1] - g) * mc; b += (lut[li + 2] - b) * mc;
      }
      // the liquid the rod stands in: a flare from the boundary down to the melt's surface
      if (x >= lx0 - 6 && x <= lx1 + 6 && yc < YS + 1 && yc > YI - 12) {
        const sx = dx < 0 ? -1 : 1;
        const yEdge = YI - kNow * Rnow * Rnow - eNow * Rnow / 18 * sx;
        const t = cl((yc - yEdge) / (YS - yEdge + 0.01), 0, 1);
        const hw = Rnow + 4.5 * t * sqrt(t);
        const yInt = YI - (kNow * dx * dx + eNow * dx / 18);
        const dyn = yc - yInt;
        const mcv = cl(hw - adx + 0.5, 0, 1) * cl(dyn + 0.5, 0, 1) * cl(YS + 1 - yc, 0, 1);
        if (mcv > 0) {
          const T = 0.7 + 0.1 * exp(-dyn / 3) + 0.3 * exp(-dyn * dyn / 2.6);
          const li = floor(cl(T, 0, 1) * 255) * 3;
          r += (lut[li] - r) * mcv; g += (lut[li + 1] - g) * mcv; b += (lut[li + 2] - b) * mcv;
        }
      }
      // the rod
      if (x >= lx0 && x <= lx1) {
        let u = u0;
        for (let it = 0; it < 3; it++) { rd(st, u); u = u0 + gK * dx * dx + gE * dx / 18; }
        rd(st, u);
        const distY = zc - u;
        const rw = gR + 1.1 * vn(u / 7, 3.3, st.seed ^ 55);   // the radius the loop holds is not quite the radius the rod has
        const cov = cl(rw - adx + 0.5, 0, 1) * cl(distY + 0.5, 0, 1);
        const dyn = -distY;
        const ln = exp(-dyn * dyn / 2.6);
        if (cov > 0 || ln > 0.02) {
          const rho = adx / max(gR, 2);
          const dcol = max(above - (kNow * dx * dx + eNow * dx / 18) * exp(-max(above, 0) / 18), 0);
          let Tb = heat(dcol, reach) * pwr * (1 + 0.14 * vn(dx / 14 + 50, u / 13, st.seed ^ 77) + 0.1 * coarse(dx / 15 + 60, yc / 14, tk, cf, st.seed ^ 91)) * (0.86 + 0.14 * cl(gR / 14, 0, 1)) * (1 - 0.2 * rho * rho);
          const S = gS * (1 + 0.55 * vn(dx / 6 + 100, u / 5, st.seed));
          const hot = sstep(0.15, 0.6, Tb);
          const T = Tb + (0.015 + 0.105 * hot) * S + 0.32 * ln;
          const br = (1 - (0.38 + 0.05 * (1 - hot)) * (1 - S) * 0.5) * (0.82 + 0.18 * (1 - rho * rho * rho * rho));
          const li = floor(cl(T, 0, 1) * 255) * 3;
          const rr = lut[li] * br, gg = lut[li + 1] * br, bb = lut[li + 2] * br;
          const cv = cov > 0 ? cov : 0;
          r += (rr - r) * cv; g += (gg - g) * cv; b += (bb - b) * cv;
        }
      }
      // heat shimmer: patches about 8 LEDs across that brighten and dim over a few seconds
      const sh = 1 + shim * coarse(x / 8 + 300, y / 8, tk2, cf2, st.seed ^ 5);
      display.setPixel(x, y, cl(r * sh, 0, 255) + 0.5 | 0, cl(g * sh, 0, 255) + 0.5 | 0, cl(b * sh, 0, 255) + 0.5 | 0);
    }
  }
}
