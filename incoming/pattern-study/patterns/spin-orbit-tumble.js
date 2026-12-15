// ===== Patternflow pattern =====
// Title:   Spin-Orbit Tumble
// Family:  spinorbit
// Idea:    Three oblong bodies on eccentric Kepler orbits of different sizes turn under the tide of one planet, drawn above as bodies with the line to the planet and their long axis, while below their spin state rides a Poincare section of the spin-orbit map whose resonance islands stand as rings of teal and lilac in a sea of scattered amber and rose points, so each body is locked in an island or tumbling through the sea until a random kick sends it from one to the other.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 304; after the spin-orbit model of an oblong satellite on a Kepler orbit and its surface of section (Jack Wisdom, Stanton Peale and Francois Mignard, 1984, on the tumbling of Hyperion), with the resonance picture of Peter Goldreich and Peale (1966), from memory
// Round:   306
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Eccentricity=0..3, Elongation=-1..1, Kick=0..0.25
//
// Knob 1: Hue. Turns the whole colour scheme round the wheel: the teal and lilac of the locked bodies and rings and the rose and amber of the tumbling ones move together, and the planet, the orbits and the mist go with them. At 0 the rings run from teal at an island's middle to lilac at its rim and the sea is rose and amber.
// Knob 2: Eccentricity. 0 to 3, opening at 2. The orbits' eccentricity e is 0.4 times (knob / 3) to the power 3.4, so 0 is a circle, 1 is 0.01, 2 is 0.10 and 3 is 0.40, and a wander of a few hundredths rides on it. A circle leaves only the 1:1 island and level rows of points; as the orbits stretch, the other islands appear and widen, then drown in the sea.
// Knob 3: Elongation. -1 to 1, opening at 0. How oblong the bodies are, which is the strength w0 = sqrt(3 (B - A) / C) of the tide on them: 0.25 at -1, 0.68 at 0 and 1.30 at 1, with a wander of 0.07. Low, the bodies are nearly round and keep the spin they were given; high, they are needles that the planet locks into a wide 1:1 island or throws into the sea.
// Knob 4: Kick. 0 to 0.25, opening at 0.06. How hard the spin is jolted. Each body is kicked at random, about every 40 s at the opening value, every 10 s at the top and never at 0, by up to 1.1 turns an orbit at the top, and it jumps from one island to another or into the sea; the points in the section jitter too, so the rings fuzz as the knob goes up.

const W = 64, H = 128, NPX = W * H;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// How it works. The spin angle th of a body, from the line of apsides, turns under the tide of the planet:
//   th'' = -(w0^2 / 2) (a / r)^3 sin 2 (th - f),   w0^2 = 3 (B - A) / C,
// with the mean motion as the unit, so an orbit lasts 2 pi and p = th' is the spin in turns an orbit. The orbit is
// a Kepler ellipse; f and r come from the Kepler equation, by Newton's method for the live bodies and through
// the eccentric anomaly E for the section. The section is the map from one perihelion to the next, 96 leapfrog
// steps with E for the clock. Each step is a shear, so the map keeps area exactly and the islands stay closed
// rings. 40 trajectories run on it, each leaving a 2 x 2 point at (th mod pi, p) every perihelion, th shifted by
// half of pi so that the islands, which all sit at th = 0, stand in the middle. The 3 live bodies are stepped in
// time and add bright points of their own at perihelion, and a head with a tail between. A point is coloured by
// the finite-time Lyapunov exponent of its trajectory, from the tangent map: small is a ring (teal to lilac),
// large is chaos (rose to amber). The islands get rings, one for every 0.4 of their width w0 sqrt(G_k(e)), G_k the
// Hansen coefficient; the other trajectories go where there is room.
// The picture does not return: the bodies go round in 7.0, 11.3 and 17.9 s, e and w0 wander, the orbits sway,
// trajectories are replaced at random, and a mist of slow lights lies behind.

const NB = 3, NE = 40, NS = 96, NDOT = 5200, NTK = 20, NHIST = 96, NOU = 8;
const TB = [7.0, 11.3, 17.9];            // seconds an orbit takes
const SZB = [0.535, 0.736, 1];           // the orbit sizes that Kepler's third law gives those periods
const UB = [0.12, 0.5, 0.88];            // where each body sits in the colour arc
const LB = [8.4, 9.8, 11];               // body length in LEDs
const PSI0 = [0.35, 1.95, -1.5];         // where each orbit's perihelion points, radians from the right
const SWA = [0.55, 0.5, 0.45], SWW = [0.043, 0.037, 0.029];
const SWB = [0.3, 0.3, 0.3], SWV = [0.071, 0.059, 0.083];
const CX = 32, CY = 41.5, YMAXO = 84;    // the planet and the last row of the orbit plane
const SYT = 86, SYB = 125, PLO = -0.1, PHI = 3.0;   // the section: rows for p = PHI and p = PLO
const OUT = [64, 82, 38, 42, 34, 70, 58, 46];
const MS = 12.8, MX = 6, MY = 11, NMIST = MX * MY, A_MIST = 0.2;
const KICKRATE = 0.1;                    // a body is kicked this often a second at full strength

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function rndk(st) {
  let t = (st.rk = (st.rk + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;
const gk = (st) => (rndk(st) + rndk(st) + rndk(st) - 1.5) * 2;

export function setup(params) {
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0, rk: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ke: 0.1, kw: 0.68, kk: 0.24, e: 0.1, w0: 0.68, burst: 0, nch: 10, mapAcc: 0, ei: 0, dn: 0, dh: 0,
    ou: new Float64Array(NOU), H0: 0.5, hw: new Float32Array(4),
    tdt: new Float64Array(NS), tF: new Float64Array(NS), tC: new Float64Array(NS), tS: new Float64Array(NS),
    eth: new Float64Array(NE), ep: new Float64Array(NE), edx: new Float64Array(NE), edp: new Float64Array(NE),
    elam: new Float64Array(NE), ek: new Int8Array(NE), eoff: new Float32Array(NE), edorm: new Int16Array(NE), dk: new Float32Array(6), epm: new Float32Array(NE), epv: new Float32Array(NE), ecc: new Float32Array(NE), ecs: new Float32Array(NE), eu: new Float32Array(NE), eage: new Int32Array(NE), elife: new Int32Array(NE),
    ddx: new Int16Array(NDOT), ddy: new Int16Array(NDOT), dt0: new Float32Array(NDOT), du: new Float32Array(NDOT),
    dc: new Float32Array(NDOT), dw: new Float32Array(NDOT), dtau: new Float32Array(NDOT),
    bod: [], psi: new Float64Array(NB), sw: new Float32Array(NB * 4), mw: new Float32Array(NMIST * 4), mc: new Float32Array(NMIST * 3),
    lo: new Float32Array(24 * 3), lc: new Float32Array(24 * 3),
    BR: new Float32Array(NPX), BG: new Float32Array(NPX), BB: new Float32Array(NPX),
  };
  for (let i = 0; i < NOU; i++) st.ou[i] = gs(st);
  for (let i = 0; i < NB * 4; i++) st.sw[i] = rnd(st) * TAU;
  for (let i = 0; i < st.mw.length; i += 2) { st.mw[i] = 0.05 + 0.26 * rnd(st); st.mw[i + 1] = rnd(st) * TAU; }
  for (let i = 0; i < 4; i++) st.hw[i] = rnd(st) * TAU;
  const p0 = [1.0, 1.5, 2.0];
  for (let i = 0; i < NB; i++) {
    const tau = rnd(st) * TAU;
    st.bod.push({
      tau, E: tau, th: p0[i] * tau, p: p0[i] + 0.05 * gs(st), dth: 0.6 * TAU, dp: 0.8, lam: 0.1, c: 0, kf: 0, acc: 0, nt: 0, ht: 0,
      tk: new Float32Array(NTK * 2), hx: new Float32Array(NHIST), hy: new Float32Array(NHIST),
    });
  }
  params.st = st;
}

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
function palette(st) {
  const H0 = st.H0;
  for (let i = 0; i < 24; i++) {
    const u = i / 23;
    hsv(H0 + 0.27 * u, 0.86 - 0.3 * u, 1);
    st.lo[i * 3] = cr; st.lo[i * 3 + 1] = cg; st.lo[i * 3 + 2] = cb;
    hsv(H0 + 0.47 + 0.17 * u, 0.84 - 0.12 * u, 0.95);
    st.lc[i * 3] = cr; st.lc[i * 3 + 1] = cg; st.lc[i * 3 + 2] = cb;
  }
}
// the colour of a trajectory at place u of the arc and share c of chaos
function mixc(st, u, c) {
  const i = cl(u, 0, 1) * 23, i0 = min(22, floor(i)), f = i - i0, a = i0 * 3, b = a + 3, lo = st.lo, lc = st.lc;
  const or = lo[a] + (lo[b] - lo[a]) * f, og = lo[a + 1] + (lo[b + 1] - lo[a + 1]) * f, ob = lo[a + 2] + (lo[b + 2] - lo[a + 2]) * f;
  const xr = lc[a] + (lc[b] - lc[a]) * f, xg = lc[a + 1] + (lc[b + 1] - lc[a + 1]) * f, xb = lc[a + 2] + (lc[b + 2] - lc[a + 2]) * f;
  cr = or + (xr - or) * c; cg = og + (xg - og) * c; cb = ob + (xb - ob) * c;
}

// ---- the map --------------------------------------------------------------
// One perihelion to the next in 96 leapfrog steps, uniform in the eccentric anomaly E. For each step the table
// holds its length in time (E - e sin E, exact), and the true anomaly of its midpoint in time, from the Kepler
// equation, as cos 2f and sin 2f, and the strength of the tide there.
function buildTable(st) {
  const e = st.e, w = st.w0, se = sqrt(1 - e * e), { tdt, tF, tC, tS } = st;
  for (let j = 0; j < NS; j++) {
    const E0 = (TAU * j) / NS, E1 = (TAU * (j + 1)) / NS;
    const t0 = E0 - e * sin(E0), t1 = E1 - e * sin(E1), tm = 0.5 * (t0 + t1);
    let E = 0.5 * (E0 + E1);
    for (let k = 0; k < 5; k++) E -= (E - e * sin(E) - tm) / (1 - e * cos(E));
    const rho = 1 - e * cos(E), cf = (cos(E) - e) / rho, sf = (se * sin(E)) / rho;
    tdt[j] = t1 - t0;
    tC[j] = cf * cf - sf * sf;
    tS[j] = 2 * sf * cf;
    tF[j] = (-0.5 * w * w) / (rho * rho * rho);
  }
}

// a trajectory goes one map on, with its tangent vector (th in turns, p) kept unit length; the log of the
// stretch, averaged over the last ten maps, is its Lyapunov exponent
function mapTraj(st, i) {
  const { tdt, tF, tC, tS } = st;
  let th = st.eth[i], p = st.ep[i], dx = st.edx[i] * TAU, dp = st.edp[i];
  for (let j = 0; j < NS; j++) {
    const h = tdt[j];
    th += 0.5 * h * p; dx += 0.5 * h * dp;
    const sn = sin(2 * th), cn = cos(2 * th), a = tF[j];
    p += h * a * (sn * tC[j] - cn * tS[j]);
    dp += h * a * 2 * (cn * tC[j] + sn * tS[j]) * dx;
    th += 0.5 * h * p; dx += 0.5 * h * dp;
  }
  const nx = dx / TAU, nr = sqrt(nx * nx + dp * dp) + 1e-30;
  st.edx[i] = nx / nr; st.edp[i] = dp / nr;
  st.elam[i] = st.elam[i] * 0.9 + 0.1 * log(nr);
  st.eth[i] = th - TAU * floor(th / TAU);
  st.ep[i] = p + st.kk * 0.03 * gk(st);
  // where the points have lately been: the mean height, its spread, and how bunched the angle is
  const dpm = p - st.epm[i];
  st.epm[i] += 0.08 * dpm; st.epv[i] = 0.92 * st.epv[i] + 0.08 * dpm * dpm;
  st.ecc[i] = 0.92 * st.ecc[i] + 0.08 * cos(2 * th); st.ecs[i] = 0.92 * st.ecs[i] + 0.08 * sin(2 * th);
}

function addDot(st, th, p, u, c, w, tau) {
  let x = th / PI;
  x = x - floor(x) + 0.5;
  x -= floor(x);
  const y = SYB - ((p - PLO) / (PHI - PLO)) * (SYB - SYT);
  if (!(y >= SYT && y <= SYB)) return;
  const n = st.dh;
  st.ddx[n] = floor(x * 62.99); st.ddy[n] = floor(y);
  st.dt0[n] = st.t; st.du[n] = u; st.dc[n] = c; st.dw[n] = w; st.dtau[n] = tau;
  st.dh = (n + 1) % NDOT;
  if (st.dn < NDOT) st.dn++;
}

// The tide's term at the resonance p = k/2 is a pendulum of strength w0^2 G_k(e), G_k the Hansen coefficient of
// the eccentricity (Goldreich and Peale 1966), so that island is about w0 sqrt(G_k) wide each side of k/2.
function islands(st) {
  const e = st.e, e2 = e * e, w = st.w0, dk = st.dk;
  const G = [0, 3.5 * e - 7.6875 * e2 * e, 1 - 2.5 * e2 + 0.8125 * e2 * e2, 17.604 * e2 - 56.467 * e2 * e2, 33.3125 * e2 * e, 59.46 * e2 * e2];
  for (let k = 1; k <= 5; k++) dk[k] = min(0.7, w * sqrt(max(0, G[k])));
}

function initTraj(st, i, th, p, k, off, u) {
  st.eth[i] = th; st.ep[i] = p; st.edx[i] = 0.6; st.edp[i] = 0.8; st.elam[i] = 0.25;
  st.eu[i] = u >= 0 ? u : cl(0.1 + 0.8 * (p / 3.5) + 0.3 * (rnd(st) - 0.5), 0, 1);
  st.eage[i] = 0; st.elife[i] = 150 + floor(320 * rnd(st));
  st.epm[i] = p; st.epv[i] = 0.5; st.ecc[i] = 0; st.ecs[i] = 0;
  st.ek[i] = k; st.eoff[i] = off; st.edorm[i] = 0;
  for (let n = 0; n < 18; n++) mapTraj(st, i);
}

// A new trajectory goes either into an island that has fewer rings than its width asks for (one for each 0.4 of
// it, teal at its middle to lilac at its rim), on the ring that has the widest gap about it, or into the open: the height with the room, so that the
// rows that run level round the section stand 0.4 apart and never merge into a band. A row that has no room waits.
function seedTraj(st, i) {
  const dk = st.dk;
  let kb = 0, db = 0;
  for (let k = 1; k <= 5; k++) {
    let have = 0;
    for (let j = 0; j < NE; j++) if (j !== i && st.ek[j] === k) have++;
    const want = min(5, floor(dk[k] / 0.2 + 0.5)) - have;
    if (want > db) { db = want; kb = k; }
  }
  if (kb) {
    // the offsets of n rings spread over the island, each side, 0.2 or more apart; take the one farthest from the rings already there
    const n = min(5, floor(dk[kb] / 0.2 + 0.5));
    let bo = 0, bd = -1;
    for (let m = 1; m <= n; m++)
      for (let sg = -1; sg <= 1; sg += 2) {
        const o = (sg * dk[kb] * 0.88 * (m - 0.4)) / n;
        let md = 9;
        for (let j = 0; j < NE; j++) if (j !== i && st.ek[j] === kb) md = min(md, abs(o - st.eoff[j]));
        md += 0.01 * rnd(st);
        if (md > bd) { bd = md; bo = o; }
      }
    initTraj(st, i, 0.06 * (rnd(st) - 0.5), kb * 0.5 + bo, kb, bo, 0.1 + 0.8 * min(1, abs(bo) / dk[kb]));
    return;
  }
  for (let a = 0; a < 6; a++) {
    initTraj(st, i, rnd(st) * TAU, 0.05 + 2.85 * rnd(st), 0, 0, -1);
    if (st.elam[i] > 0.12) return;
    let ok = true;
    for (let j = 0; j < NE; j++)
      if (j !== i && st.ek[j] === 0 && st.edorm[j] === 0 && st.elam[j] < 0.12 && st.eage[j] > 12 && abs(st.epm[j] - st.epm[i]) < 0.42) { ok = false; break; }
    if (ok) return;
  }
  st.edorm[i] = 24;
}

// ---- the bodies -----------------------------------------------------------
function perihelion(st, b, i) {
  const nx = b.dth / TAU, nr = sqrt(nx * nx + b.dp * b.dp) + 1e-30;
  b.dth = (nx / nr) * TAU; b.dp /= nr;
  b.lam = b.lam * 0.6 + 0.4 * log(nr);
  addDot(st, b.th, b.p, UB[i], b.c, 1.5, 28);
}

function stepBody(st, b, i, d) {
  const e = st.e, w2 = st.w0 * st.w0, se = sqrt(1 - e * e);
  let rem = ((TAU / TB[i]) * (1 + 0.03 * st.ou[2 + i])) * d;
  while (rem > 1e-12) {
    const rho0 = 1 - e * cos(b.E);
    let h = min(rem, 0.03);
    const toB = (floor(b.tau / TAU + 1e-9) + 1) * TAU - b.tau;
    let cross = false;
    if (toB <= h + 1e-9) { h = max(toB, 1e-9); cross = true; }
    b.th += 0.5 * h * b.p; b.dth += 0.5 * h * b.dp;
    const tm = b.tau + 0.5 * h;
    let E = b.E + (0.5 * h) / rho0;
    for (let k = 0; k < 3; k++) E -= (E - e * sin(E) - tm) / (1 - e * cos(E));
    const rho = 1 - e * cos(E), cf = (cos(E) - e) / rho, sf = (se * sin(E)) / rho;
    const c2f = cf * cf - sf * sf, s2f = 2 * sf * cf, sn = sin(2 * b.th), cn = cos(2 * b.th), a0 = (-0.5 * w2) / (rho * rho * rho);
    b.p += h * a0 * (sn * c2f - cn * s2f);
    b.dp += h * a0 * 2 * (cn * c2f + sn * s2f) * b.dth;
    b.th += 0.5 * h * b.p; b.dth += 0.5 * h * b.dp;
    b.tau += h; rem -= h;
    E += (0.5 * h) / rho;
    for (let k = 0; k < 3; k++) E -= (E - e * sin(E) - b.tau) / (1 - e * cos(E));
    b.E = E;
    b.acc += h;
    if (b.acc >= 0.26) {
      b.acc -= 0.26;
      const q = (b.nt % NTK) * 2;
      b.tk[q] = b.E; b.tk[q + 1] = b.th;
      b.nt++;
    }
    if (cross) {
      b.tau = Math.round(b.tau / TAU) * TAU; b.E = b.tau;
      perihelion(st, b, i);
    }
  }
  b.th -= TAU * floor(b.th / TAU);
}

// ---- state ----------------------------------------------------------------
function advance(st, d) {
  st.t += d;
  const t = st.t;
  for (let i = 0; i < NOU; i++) st.ou[i] += (-st.ou[i] * d) / OUT[i] + sqrt((2 * d) / OUT[i]) * gs(st);
  const o = st.ou;
  st.e = cl(abs(st.ke + 0.035 * o[0]), 0, 0.53);
  st.w0 = cl(st.kw + 0.07 * o[1], 0.2, 1.42);
  buildTable(st);
  islands(st);
  st.H0 = 0.5 + st.k[0];
  for (let i = 0; i < NB; i++) {
    const q = i * 4, sw = st.sw;
    st.psi[i] = PSI0[i] + SWA[i] * sin(SWW[i] * t + sw[q]) + SWB[i] * sin(SWV[i] * t + sw[q + 1]);
  }
  // kicks and the bodies
  const kk = st.kk;
  for (let i = 0; i < NB; i++) {
    const b = st.bod[i];
    if (rndk(st) < KICKRATE * kk * d) {
      const u = rndk(st), sg = rndk(st) < 0.5 ? -1 : 1;
      b.p += sg * (0.22 + 0.9 * u) * pow(kk, 0.6);
      b.kf = 1;
    }
    if (b.p > 4.3 || b.p < -1) { b.p = 1 + 0.5 * floor(rnd(st) * 4) + 0.1 * gs(st); b.kf = 1; }
    stepBody(st, b, i, d);
    const cT = sstep(0.07, 0.32, b.lam);
    b.c += (cT - b.c) * (1 - exp(-d / 1.2));
    b.kf = max(0, b.kf - d / 0.9);
    // the head's place in the section, for the tail it leaves
    let x = b.th / PI;
    x = x - floor(x) + 0.5;
    x -= floor(x);
    const y = SYB - ((cl(b.p, PLO, PHI) - PLO) / (PHI - PLO)) * (SYB - SYT);
    b.ht = (b.ht + 1) % NHIST;
    b.hx[b.ht] = x * 62.99; b.hy[b.ht] = y;
  }
  // the points of the section
  let nch = 0;
  for (let i = 0; i < NE; i++) if (st.elam[i] > 0.2) nch++;
  st.nch = nch;
  st.burst = max(0, st.burst - d / 4);
  st.mapAcc += d * 66 * (1 + 4 * st.burst);
  while (st.mapAcc >= 1) {
    st.mapAcc -= 1;
    const i = st.ei;
    st.ei = (i + 1) % NE;
    if (st.edorm[i] > 0) {
      if (--st.edorm[i] === 0) seedTraj(st, i);
      continue;
    }
    // the rings of an island get two maps for each visit, so they close; the sea and the level rows get one
    const nm = st.ek[i] > 0 ? 2 : 1;
    for (let m = 0; m < nm; m++) {
      mapTraj(st, i);
      st.eage[i]++;
      const p = st.ep[i];
      if (st.eage[i] > st.elife[i] || p > 4.4 || p < -0.9) { seedTraj(st, i); break; }
      const c = sstep(0.07, 0.32, st.elam[i]);
      // the sea leaves a point only about every second time, so it stays open. A row running level lives short, so it stays a dotted line.
      const flat = st.ek[i] === 0 ? 1 - c : 0;
      if (rndk(st) < (1 - c + c * min(0.75, 15 / max(1, st.nch))) * (1 - 0.4 * flat))
        addDot(st, st.eth[i], p, st.eu[i], c, 0.95 - 0.3 * c - 0.4 * flat, 10 - 6 * c - 6.5 * flat);
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k = [cl(kv[0], 0, 1), cl(kv[1], 0, 3), cl(kv[2], -1, 1), cl(kv[3], 0, 0.25)];
  const tke = 0.4 * pow(k[1] / 3, 3.4), tkw = 0.25 + 1.05 * pow((k[2] + 1) / 2, 1.3), tkk = k[3] / 0.25;
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.k = k; st.ke = tke; st.kw = tkw; st.kk = tkk;
    st.e = st.ke; st.w0 = st.kw;
    buildTable(st); islands(st);
    for (let i = 0; i < NE; i++) { seedTraj(st, i); st.eage[i] = floor(rnd(st) * st.elife[i]); }
    // thirty seconds that have already gone by, so the section is full and the bodies have settled when the first frame shows
    for (let f = 0; f < 900; f++) advance(st, 1 / 30);
    return;
  }
  st.k = k;
  const a = 1 - exp(-d / 0.4);
  const pe = st.ke, pw = st.kw;
  st.ke += (tke - st.ke) * a; st.kw += (tkw - st.kw) * a; st.kk += (tkk - st.kk) * a;
  st.burst = min(1, st.burst + abs(st.ke - pe) / 0.05 + abs(st.kw - pw) / 0.2);
  advance(st, d);
}

// ---- drawing --------------------------------------------------------------
let BR, BG, BB;
function mx(p, r, g, b, k) {
  r *= k; g *= k; b *= k;
  if (r > BR[p]) BR[p] = r;
  if (g > BG[p]) BG[p] = g;
  if (b > BB[p]) BB[p] = b;
}
// a soft line from (x0, y0) to (x1, y1), half width hw, brightness k0 at the start and k1 at the end
function line(x0, y0, x1, y1, hw, r, g, b, k0, k1, glow) {
  const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy, pad = hw + 3;
  const xa = max(0, floor(min(x0, x1) - pad)), xb = min(W - 1, ceil(max(x0, x1) + pad));
  const ya = max(0, floor(min(y0, y1) - pad)), yb = min(YMAXO, ceil(max(y0, y1) + pad));
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const px = x + 0.5 - x0, py = y + 0.5 - y0;
      let t = L2 > 1e-9 ? (px * dx + py * dy) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - t * dx, ey = py - t * dy, dd = sqrt(ex * ex + ey * ey);
      let v = hw + 0.5 - dd;
      v = v < 0 ? 0 : v > 1 ? 1 : v;
      if (glow > 0 && dd < 3) { const q = 1 - dd / 3; v += glow * q * q; if (v > 1) v = 1; }
      if (v <= 0.004) continue;
      mx(y * W + x, r, g, b, (k0 + (k1 - k0) * t) * v);
    }
}
// an oblong body at (cx, cy), long axis toward (ca, sa), semi axes la and lb; its end toward the axis is the brighter
function body(cx, cy, ca, sa, la, lb, r, g, b, k) {
  const R = la + 2;
  const xa = max(0, floor(cx - R)), xb = min(W - 1, ceil(cx + R)), ya = max(0, floor(cy - R)), yb = min(YMAXO, ceil(cy + R));
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      const q2 = (u * u) / (la * la) + (v * v) / (lb * lb);
      if (q2 > 1.9) continue;
      const q = sqrt(q2), gr = sqrt((u * u) / (la * la * la * la) + (v * v) / (lb * lb * lb * lb)) + 1e-9;
      const de = q > 1e-4 ? ((1 - q) * q) / gr : 9;
      const cov = cl(de + 0.5, 0, 1);
      if (cov <= 0) continue;
      const tt = cl((u / la + 1) / 2, 0, 1), sh = 0.26 + 0.74 * pow(tt, 1.4), rim = 0.78 + 0.22 * cl(de / 1.6, 0, 1);
      const cu = (u - 0.62 * la) / 1.9, wh = 0.25 * tt * tt + 0.75 * exp(-(cu * cu + (v * v) / 3));
      const p = y * W + x, kk = sh * rim * k;
      BR[p] += (min(1, (r + (1 - r) * wh) * kk) - BR[p]) * cov;
      BG[p] += (min(1, (g + (1 - g) * wh) * kk) - BG[p]) * cov;
      BB[p] += (min(1, (b + (1 - b) * wh) * kk) - BB[p]) * cov;
    }
}
function disc(cx, cy, rad, r, g, b, k, glowR, glowK) {
  const R = rad + glowR;
  const xa = max(0, floor(cx - R)), xb = min(W - 1, ceil(cx + R)), ya = max(0, floor(cy - R)), yb = min(YMAXO, ceil(cy + R));
  for (let y = ya; y <= yb; y++)
    for (let x = xa; x <= xb; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dd = sqrt(dx * dx + dy * dy);
      if (dd > R) continue;
      const p = y * W + x;
      const gl = glowK * pow(1 - dd / R, 2.2);
      mx(p, r, g, b, gl);
      const cov = cl(rad + 0.5 - dd, 0, 1);
      if (cov > 0) {
        const lit = 0.62 + 0.38 * cl((-dx * 0.5 - dy * 0.6) / rad + 0.4, 0, 1);
        BR[p] += (min(1, r * k * lit) - BR[p]) * cov;
        BG[p] += (min(1, g * k * lit) - BG[p]) * cov;
        BB[p] += (min(1, b * k * lit) - BB[p]) * cov;
      }
    }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  BR = st.BR; BG = st.BG; BB = st.BB;
  const t = st.t, e = st.e, w0 = st.w0, H0 = st.H0, se = sqrt(1 - e * e), o = st.ou;
  palette(st);

  // ---- the mist: a lattice of slow lights, dimmer under the section so the points stand out
  const { mw, mc } = st;
  for (let i = 0; i < NMIST; i++) {
    const q = i * 4, v = 0.5 + 0.5 * sin(mw[q] * t + mw[q + 1]), h = 0.5 + 0.5 * sin(mw[q + 2] * t + mw[q + 3]);
    hsv(H0 + 0.04 + 0.3 * h, 0.9, A_MIST * (0.12 + 0.88 * v * v));
    mc[i * 3] = cr; mc[i * 3 + 1] = cg; mc[i * 3 + 2] = cb;
  }
  for (let y = 0; y < H; y++) {
    const my = y / MS, iy = min(MY - 2, floor(my)), fy0 = my - iy, fy = fy0 * fy0 * (3 - 2 * fy0), dim = y > 85 ? 0.55 : 1;
    for (let x = 0; x < W; x++) {
      const mx0 = x / MS, ix = min(MX - 2, floor(mx0)), fx0 = mx0 - ix, fx = fx0 * fx0 * (3 - 2 * fx0);
      const n0 = (iy * MX + ix) * 3, n1 = n0 + 3, n2 = n0 + MX * 3, n3 = n2 + 3;
      const w0_ = (1 - fx) * (1 - fy) * dim, w1 = fx * (1 - fy) * dim, w2 = (1 - fx) * fy * dim, w3 = fx * fy * dim, p = y * W + x;
      BR[p] = mc[n0] * w0_ + mc[n1] * w1 + mc[n2] * w2 + mc[n3] * w3;
      BG[p] = mc[n0 + 1] * w0_ + mc[n1 + 1] * w1 + mc[n2 + 1] * w2 + mc[n3 + 1] * w3;
      BB[p] = mc[n0 + 2] * w0_ + mc[n1 + 2] * w1 + mc[n2 + 2] * w2 + mc[n3 + 2] * w3;
    }
  }

  // ---- the orbit plane
  const breath = 1 + 0.035 * sin(t * 0.071 + 1.3) + 0.025 * sin(t * 0.113 + 0.4) + 0.02 * o[7] * 0.5;
  const A3 = min(28, 36.5 / (1 + e)) * breath;
  // bodies' look: how oblong, from nearly round at w0 0.25 to a needle at 1.3
  const asp = 0.8 - 0.5 * pow(cl((w0 - 0.25) / 1.05, 0, 1), 0.8);
  const pos = [];
  for (let i = 0; i < NB; i++) {
    const a = A3 * SZB[i], bb = a * se, psi = st.psi[i], cp = cos(psi), sp = sin(psi), b = st.bod[i];
    const X = (E) => { const xo = a * (cos(E) - e), yo = bb * sin(E); return CX + xo * cp - yo * sp; };
    const Y = (E) => { const xo = a * (cos(E) - e), yo = bb * sin(E); return CY - (xo * sp + yo * cp); };
    mixc(st, UB[i], b.c);
    const br = cr, bgc = cg, bbc = cb;
    // the orbit, brighter just behind the body
    hsv(H0 + 0.12, 0.45, 1);
    const orr = cr, org = cg, orb = cb;
    const NO = 72, M0 = b.tau;
    let px = X(0), py = Y(0);
    for (let j = 1; j <= NO; j++) {
      const E = (TAU * j) / NO, nx = X(E), ny = Y(E);
      let lag = (M0 - (E - e * sin(E))) % TAU;
      if (lag < 0) lag += TAU;
      const k = 0.34 + 0.55 * exp(-lag / 0.9);
      line(px, py, nx, ny, 0.75, orr + 0.2 * (br - orr) * exp(-lag / 0.9), org, orb, k, k, 0.1);
      px = nx; py = ny;
    }
    // the long axis at the last twenty places of the orbit, fading
    for (let n = 0; n < min(b.nt, NTK); n++) {
      const q = ((b.nt - 1 - n) % NTK) * 2, E = b.tk[q], th = b.tk[q + 1], x = X(E), y = Y(E);
      const ang = psi + th, ca = cos(ang), sa = -sin(ang), f = 1 - (n + 0.5) / NTK;
      line(x - ca * 2.6, y - sa * 2.6, x + ca * 2.6, y + sa * 2.6, 0.75, br, bgc, bbc, 0.62 * f * f, 0.62 * f * f, 0);
    }
    const E = b.E, bx = X(E), by = Y(E), ang = psi + b.th;
    pos.push([bx, by, cos(ang), -sin(ang), a, br, bgc, bbc]);
  }
  // the planet
  hsv(H0 + 0.1, 0.35, 1);
  disc(CX, CY, 3.6, cr, cg, cb, 0.7, 11, 0.3);
  // the line to the planet and the long axis
  for (let i = 0; i < NB; i++) {
    const [bx, by, ca, sa, a, br, bgc, bbc] = pos[i];
    const la = LB[i] / 2;
    const dx = CX - bx, dy = CY - by, dl = sqrt(dx * dx + dy * dy) + 1e-9, ux = dx / dl, uy = dy / dl;
    line(bx + ux * (la * 0.9), by + uy * (la * 0.9), CX - ux * 3.8, CY - uy * 3.8, 0.65, 0.85, 0.9, 1, 0.58, 0.4, 0);
    const ext = la + 7.5;
    line(bx - ca * ext, by - sa * ext, bx + ca * ext, by + sa * ext, 0.75, br, bgc, bbc, 0.4, 0.4, 0);
  }
  for (let i = 0; i < NB; i++) {
    const [bx, by, ca, sa, a, br, bgc, bbc] = pos[i], b = st.bod[i], la = LB[i] / 2;
    if (b.kf > 0) {
      const rr = 3 + (1 - b.kf) * 9;
      const NR = 18;
      for (let j = 0; j < NR; j++) {
        const a0 = (TAU * j) / NR, a1 = (TAU * (j + 1)) / NR;
        line(bx + rr * cos(a0), by + rr * sin(a0), bx + rr * cos(a1), by + rr * sin(a1), 0.6, 1, 1, 1, b.kf * 0.6, b.kf * 0.6, 0);
      }
    }
    body(bx, by, ca, sa, la, max(1.7, la * asp), br, bgc, bbc, 1);
  }

  // ---- the section
  const { ddx, ddy, dt0, du, dc, dw, dtau } = st;
  for (let n = 0; n < st.dn; n++) {
    const age = t - dt0[n];
    if (age > 3 * dtau[n]) continue;
    // a point holds its light a while, then goes
    const bri = dw[n] * (1 - exp(-age / 0.2)) * min(1, 1.7 * exp(-age / dtau[n]));
    if (bri < 0.2) continue;
    mixc(st, du[n], dc[n]);
    const x0 = ddx[n], y0 = ddy[n];
    for (let yy = 0; yy < 2; yy++)
      for (let xx = 0; xx < 2; xx++) {
        const p = (y0 + yy) * W + x0 + xx;
        BR[p] += cr * bri; BG[p] += cg * bri; BB[p] += cb * bri;
      }
  }
  // the live bodies: a head with a dark moat round it, and the tail it left over the last 1.6 s
  for (let i = 0; i < NB; i++) {
    const b = st.bod[i], x0 = floor(b.hx[b.ht]) - 2, y0 = floor(b.hy[b.ht]) - 2;
    for (let yy = 0; yy < 5; yy++)
      for (let xx = 0; xx < 5; xx++) {
        const xx2 = x0 + xx, yy2 = y0 + yy;
        if (xx2 < 0 || xx2 > 63 || yy2 < SYT - 1 || yy2 > 126) continue;
        const p = yy2 * W + xx2;
        BR[p] *= 0.25; BG[p] *= 0.25; BB[p] *= 0.25;
      }
  }
  for (let i = 0; i < NB; i++) {
    const b = st.bod[i];
    mixc(st, UB[i], b.c);
    for (let k = 14; k >= 1; k--) {
      const idx = (b.ht - k * 3 + NHIST * 2) % NHIST, f = 1 - k / 15, x0 = floor(b.hx[idx]), y0 = floor(b.hy[idx]);
      for (let yy = 0; yy < 2; yy++)
        for (let xx = 0; xx < 2; xx++) {
          const p = (y0 + yy) * W + min(62, x0) + xx;
          BR[p] = max(BR[p], cr * 0.7 * f); BG[p] = max(BG[p], cg * 0.7 * f); BB[p] = max(BB[p], cb * 0.7 * f);
        }
    }
    const x0 = floor(b.hx[b.ht]) - 1, y0 = floor(b.hy[b.ht]) - 1;
    for (let yy = 0; yy < 3; yy++)
      for (let xx = 0; xx < 3; xx++) {
        const xx2 = x0 + xx, yy2 = y0 + yy;
        if (xx2 < 0 || xx2 > 63 || yy2 < SYT - 1 || yy2 > 126) continue;
        const p = yy2 * W + xx2, ce = xx === 1 && yy === 1 ? 1 : 0.8;
        BR[p] = (cr + (1 - cr) * 0.6) * ce; BG[p] = (cg + (1 - cg) * 0.6) * ce; BB[p] = (cb + (1 - cb) * 0.6) * ce;
      }
  }

  // ---- out
  for (let p = 0; p < NPX; p++) {
    let r = BR[p], g = BG[p], b = BB[p];
    const m = max(r, g, b);
    if (m > 0.88) {
      const k = (0.88 + 0.1 * (1 - exp(-(m - 0.88) / 0.1))) / m;
      r *= k; g *= k; b *= k;
    }
    display.setPixel(p % W, (p / W) | 0, (r * 255 + 0.5) | 0, (g * 255 + 0.5) | 0, (b * 255 + 0.5) | 0);
  }
}
