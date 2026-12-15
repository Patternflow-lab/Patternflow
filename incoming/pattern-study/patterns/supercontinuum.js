// ===== Patternflow pattern =====
// Title:   Supercontinuum
// Family:  supercontinuum
// Idea:    A narrow pulse enters the top of each of two optical fibres stacked on the panel and runs down it one row of spectrum per step of distance, a generalised nonlinear Schrodinger equation solved by split-step Fourier with third-order dispersion and a Raman response, so the line widens, breaks into solitons that slide off towards the red as the Raman effect pulls them and throws a blue dispersive wave the other way, a rainbow fan that arches and branches, while every change of the pump runs down the fibre as a front that bends the strands it passes.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Supercontinuum generation in photonic crystal fiber (Jinendra Ranka, Robert Windeler and Andrew Stentz, 2000); soliton self-frequency shift (Mitschke and Mollenauer, 1986; Gordon, 1986); generalized nonlinear Schrodinger equation (Govind Agrawal)
// Round:   302
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pump=1..5, Dispersion=3..9, Noise=0..1
//
// Knob 1: Hue. Turns the wavelength-to-colour map round the wheel. At 0 the pump line is green, the blue dispersive wave runs cyan to violet on its left and the solitons slide through yellow and orange into pink on its right. The map also turns slowly round the whole wheel on its own, once in about four minutes, and the lower fibre is tinted a little apart from the upper.
// Knob 2: Pump. 1 to 5, opening at 2. How hard the pulse is pumped, as a soliton order from 3.8 at 1 to 5.5 at 5, with a breathing of about a fifth on top. A weaker pump leaves two or three strands under one long arch to the red; a stronger one splits the line sooner into four or five and throws the arch wider.
// Knob 3: Dispersion. 3 to 9, opening at 3 (the minimum). How far the zero of the fibre's dispersion sits from the pump, in the blue. Close, the blue arm is bright and the fastest soliton curls over into an arch that ends running straight down; far out, the blue arm fades and the soliton runs on as a straight diagonal into the red.
// Knob 4: Noise. 0 to 1, opening near the bottom (0.06). The roughness and chirp of the input pulse. Up to about a half the fan stays smooth and only its top changes shape; past three quarters the noise seeds break each strand into a bundle of hairs that splits, merges and reforms as the seed drifts.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, log, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (v) => v - floor(v);

// ---- the fibre ------------------------------------------------------------
// Dimensionless units: T0 = 1 for the pulse and L_D = 1 for the distance, beta2 = -1 (anomalous) and gamma = 1, so the pulse
// N sech(T) is a soliton of order N. T is the retarded time and the field is A(T) = sum A_nu exp(+i nu T), so a positive nu is
// the red side of the pump. The generalised equation is, in the spectrum, dA/dz = i phi(nu) A with phi'' = beta2(nu) = -1 - g(nu)/nuZ,
// the third-order dispersion with its zero at nu = -nuZ, and in time dA/dz = i [(1 - fR)|A|^2 A + fR A (h * |A|^2)] with the
// Blow-Wood Raman response h (tau1 = 0.43, tau2 = 1.13 as in Dudley's review; fR is raised from silica's 0.18 to 0.55 so that
// the solitons travel far enough to cross a 64-column panel). Split-step Fourier, 256 samples of time over a window of 50 and a
// spectrum window of 32 wide, nu from -13 to +19 round the pump, two LED columns to each unit of nu, the pump at column 26.
const NT = 256, LOGN = 8;
const SPAN = 32, TW = (TAU * NT) / SPAN, DT = TW / NT, DNU = TAU / TW;
const NUC = 3, NULO = NUC - SPAN / 2, XS = W / SPAN;
const TAU1 = 0.43, TAU2 = 1.13, FR0 = 0.55;
const NF = 2;                 // fibres stacked on the panel, the top one and the bottom one
const ZQ = 1.4;               // the distance grows as the row to this power, so the first rows go slowly and the line has room to widen
const ZLEN = 3.0;             // length of a fibre in units of L_D
const DELAY = 9;              // seconds a change of the pump takes to run from the top of a fibre to its far end
const PERIOD = 0.33;          // seconds a new picture of both fibres takes to compute, and so how often one arrives
const NIMG = 4;               // pictures kept, the newest and the one it slides in from
const NH = Math.ceil(DELAY / 0.33) + 3;     // steps of a fibre's history kept
const GEDGE = 30;             // how hard the spectrum's edges are damped, per unit of distance

// ---- FFT ------------------------------------------------------------------
const BR = new Uint16Array(NT), TC = new Float64Array(NT / 2), TS = new Float64Array(NT / 2);
for (let i = 0; i < NT; i++) {
  let r = 0;
  for (let b = 0; b < LOGN; b++) if (i & (1 << b)) r |= 1 << (LOGN - 1 - b);
  BR[i] = r;
}
for (let k = 0; k < NT / 2; k++) {
  TC[k] = cos((TAU * k) / NT);
  TS[k] = sin((TAU * k) / NT);
}
// In place and unnormalised. sg = -1 is the forward transform, exp(-i), and +1 the inverse, exp(+i).
function fft(re, im, sg) {
  for (let i = 0; i < NT; i++) {
    const j = BR[i];
    if (j > i) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= NT; len <<= 1) {
    const half = len >> 1, step = NT / len;
    for (let i = 0; i < NT; i += len) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const wr = TC[k], wi = sg * TS[k], a = i + j, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

// ---- tables ---------------------------------------------------------------
const NUB = new Float64Array(NT);   // the optical offset of each FFT bin from the pump
const TT = new Float64Array(NT);    // the time of each sample
for (let m = 0; m < NT; m++) {
  const k = m < NT / 2 ? m : m - NT;
  NUB[m] = NUC + k * DNU;
  TT[m] = k * DT;
}
// The Raman response in the spectrum: h(T) = K exp(-T/tau2) sin(T/tau1) for T > 0, with a unit area.
const HRr = new Float64Array(NT), HRi = new Float64Array(NT);
{
  const K = (TAU1 * TAU1 + TAU2 * TAU2) / (TAU1 * TAU2 * TAU2);
  for (let m = 0; m < NT; m++) {
    const k = m < NT / 2 ? m : m - NT, nu = k * DNU;
    const dr = 1 / (TAU2 * TAU2) - nu * nu + 1 / (TAU1 * TAU1), di = (2 * nu) / TAU2, d2 = dr * dr + di * di;
    HRr[m] = ((K / TAU1) * dr) / d2;
    HRi[m] = ((K / TAU1) * -di) / d2;
  }
}
// The edges of the spectrum are damped so that a soliton that reaches one leaves instead of wrapping round to the other.
const EDGE = new Float64Array(NT);
for (let m = 0; m < NT; m++) {
  const k = m < NT / 2 ? m : m - NT;
  EDGE[m] = sstep(0.88, 1, abs(k * DNU) / (SPAN / 2));
}
// Each LED column takes the spectrum bins round it, weighted by a gaussian of 0.7 of a column.
const KSIG = 0.7, KN = 16;
const KB = new Uint16Array(W * KN), KW = new Float64Array(W * KN), KC = new Uint8Array(W);
for (let c = 0; c < W; c++) {
  const xc = c + 0.5;
  let n = 0, s = 0;
  for (let m = 0; m < NT; m++) {
    const k = m < NT / 2 ? m : m - NT, xb = (NUC + k * DNU - NULO) * XS, d = xc - xb;
    if (abs(d) < 2.4 * KSIG && n < KN) {
      const w = exp(-(d * d) / (2 * KSIG * KSIG));
      KB[c * KN + n] = m;
      KW[c * KN + n] = w;
      s += w;
      n++;
    }
  }
  for (let j = 0; j < n; j++) KW[c * KN + j] /= s;
  KC[c] = n;
}

// ---- random ---------------------------------------------------------------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r) => (r() + r() + r() + r() - 2) * 1.7320508;

// ---- one fibre ------------------------------------------------------------
function newFiber(i) {
  const r = rng(7919 * (i + 1) + 31);
  const arr = () => new Float64Array(NT);
  const f = {
    i, r, Ar: arr(), Ai: arr(), ar: arr(), ai: arr(), Pr: arr(), Pi: arr(), Q: arr(), Dr: arr(), Di: arr(), S: arr(), wt: arr(),
    nr: arr(), ni: arr(), ou: [0, 0, 0, 0, 0, 0], ph: Array.from({ length: 12 }, () => r() * TAU), ref: 0, mx: 0,
    N: 1, C: 0, nuZ: 4, eps: 0, fr: FR0, h: 0, p: 0, ns: 3, zl: ZLEN, len: H / 2, kn: 1, frr: FR0, hp: 0, hN: new Float64Array(NH).fill(3), hF: new Float64Array(NH).fill(FR0), hZ: new Float64Array(NH).fill(4),
  };
  for (let n = 0; n < NT; n++) {
    f.nr[n] = gauss(r);
    f.ni[n] = gauss(r);
  }
  for (let j = 0; j < 6; j++) f.ou[j] = gauss(r);
  return f;
}

// The parameters of a fibre at time t: the pump, its chirp, where the zero of dispersion sits, how loud the input noise is.
// Each rides on a few sines that share no ratio and a random drift, so the same fan does not come back.
const OUT = [16, 19, 21, 14, 17, 18];   // time constants of the drifts, seconds
function fiberPar(f, k, t) {
  const ph = f.ph, ou = f.ou, i = f.i, s = 1 + 0.27 * i;
  const Nk = 3.8 + 1.7 * pow(cl((k[1] - 1) / 4, 0, 1), 0.7);
  const nn = Nk * (1 - 0.07 * i) * exp(0.14 * sin(TAU * 0.0431 * s * t + ph[0]) + 0.08 * sin(TAU * 0.0777 * s * t + ph[1]) + 0.16 * Math.tanh(ou[0]));
  f.N = min(5.7, 0.5 * (nn + 2.8 + sqrt((nn - 2.8) * (nn - 2.8) + 0.5)));
  const kn = cl(k[3], 0, 1);
  f.C = (1 + kn) * (0.6 * sin(TAU * 0.0273 * s * t + ph[2]) + 0.4 * sin(TAU * 0.0519 * s * t + ph[3]) + 0.6 * ou[1]);
  const nz = k[2] + 1.8 * i + 0.9 * sin(TAU * 0.0227 * s * t + ph[4]) + 0.7 * ou[2];
  f.nuZ = min(10.5, 0.5 * (nz + 2.4 + sqrt((nz - 2.4) * (nz - 2.4) + 1)));
  f.eps = 0.01 * exp(3.7 * kn);
  f.fr = FR0 * (1 + 0.12 * sin(TAU * 0.0173 * s * t + ph[5]) + 0.1 * ou[5]);
  f.p = 5.5 * Math.tanh((3.4 * sin(TAU * 0.0141 * s * t + ph[6]) + 2.4 * ou[4]) / 5.5);
  f.zl = ZLEN * (1 - 0.1 * i) * (1 + 0.16 * sin(TAU * 0.0201 * s * t + ph[7]) + 0.12 * ou[3]);
}
function fiberDrift(f, dt) {
  for (let j = 0; j < 6; j++) {
    const a = exp(-dt / OUT[j]);
    f.ou[j] = f.ou[j] * a + sqrt(1 - a * a) * gauss(f.r);
  }
  // the noise seed drifts slowly: a little of it is replaced all the time
  const b = exp(-dt / 11), c = sqrt(1 - b * b);
  for (let n = 0; n < NT; n++) {
    f.nr[n] = f.nr[n] * b + c * gauss(f.r);
    f.ni[n] = f.ni[n] * b + c * gauss(f.r);
  }
}

// e^{i phi} for a small phi: a Taylor series for phi / 4, squared twice.
function cis(phi, out) {
  phi = cl(phi, -4, 4);
  const q = phi * 0.25, q2 = q * q;
  let c = 1 - q2 * (0.5 - q2 * (1 / 24 - q2 / 720)), s = q * (1 - q2 * (1 / 6 - q2 * (1 / 120 - q2 / 5040)));
  let t = c * c - s * s;
  s = 2 * c * s;
  c = t;
  t = c * c - s * s;
  s = 2 * c * s;
  out[0] = t;
  out[1] = s;
}
const CI = [0, 0];
const PHI = new Float64Array(NT);
const GW = 1.5, GR = 0.25;
const GC = (nu) => 0.5 * (1 + GR) * nu - 0.5 * (1 - GR) * (sqrt(nu * nu + GW * GW) - GW);

// The step of distance that takes the pulse to row lr, cut into split steps no longer than 0.0125.
function rowStep(f, lr) {
  const n = f.len - 1, dz = f.zl * (pow(lr / n, ZQ) - pow((lr - 1) / n, ZQ));
  f.ns = max(1, Math.ceil(dz / 0.0125));
  f.h = dz / f.ns;
}

// The input pulse, the fibre's step operator and the first half-step of dispersion.
function fiberStart(f) {
  const { Ar, Ai, ar, ai, nr, ni, N, C, nuZ, eps, p } = f;
  rowStep(f, 1);
  const h = f.h;
  f.kn = 1;
  f.frr = f.fr;
  for (let n = 0; n < NT; n++) {
    const T = TT[n], e = exp(-abs(T)) , sech = 2 * e / (1 + e * e);
    const env = N * sech;
    const ph = -0.5 * C * T * T - (NUC - p) * T;
    const nz = eps * N * 2 / (exp(T / 4) + exp(-T / 4));
    const re = env * cos(ph) + nz * nr[n], im = env * sin(ph) + nz * ni[n];
    ar[n] = re;
    ai[n] = im;
  }
  fft(ar, ai, -1);
  fiberDisp(f, nuZ);
  for (let m = 0; m < NT; m++) {
    Ar[m] = ar[m];
    Ai[m] = ai[m];
    // the first half step
    cis(0.5 * h * PHI[m], CI);
    const xr = Ar[m] * CI[0] - Ai[m] * CI[1];
    Ai[m] = Ar[m] * CI[1] + Ai[m] * CI[0];
    Ar[m] = xr;
  }
}

// beta2(nu) = -1 - g(nu) / nuZ, with g(nu) = nu on the blue side and a quarter of that on the red, joined smoothly at the
// pump. Two integrals of it from the pump give the phase the dispersion adds to each bin in a unit of distance. This builds
// the step operator and the weights the picture draws the spectrum with for the zero of dispersion at nuZ.
function fiberDisp(f, nuZ) {
  const h = f.h, k0 = -NUC / DNU, b2 = (nu) => -1 - GC(nu) / nuZ;
  let pp = 0, ph = 0, bp = b2(NUC + k0 * DNU);
  PHI[(k0 + NT) % NT] = 0;
  f.wt[(k0 + NT) % NT] = abs(bp);
  for (let k = k0 + 1; k < NT / 2; k++) {
    const b = b2(NUC + k * DNU), pn = pp + 0.5 * (bp + b) * DNU;
    ph += 0.5 * (pp + pn) * DNU;
    pp = pn;
    bp = b;
    PHI[(k + NT) % NT] = ph;
    f.wt[(k + NT) % NT] = abs(b);
  }
  pp = 0; ph = 0; bp = b2(NUC + k0 * DNU);
  for (let k = k0 - 1; k >= -NT / 2; k--) {
    const b = b2(NUC + k * DNU), pn = pp - 0.5 * (bp + b) * DNU;
    ph -= 0.5 * (pp + pn) * DNU;
    pp = pn;
    bp = b;
    PHI[(k + NT) % NT] = ph;
    f.wt[(k + NT) % NT] = abs(b);
  }
  for (let m = 0; m < NT; m++) {
    f.wt[m] = (1 + 1.8 * sstep(1.5 - nuZ, -2 - nuZ, NUB[m])) / max(1, f.wt[m]);
    const g = EDGE[m] > 0 ? exp(-h * GEDGE * EDGE[m]) : 1;
    cis(h * PHI[m], CI);
    f.Dr[m] = CI[0] * g;
    f.Di[m] = CI[1] * g;
  }
}

// One split step: back to time, the Kerr and Raman phase, forward again, then the dispersion of a whole step.
function fiberStep(f) {
  const { Ar, Ai, ar, ai, Pr, Pi, Q, Dr, Di, h } = f, fr = f.frr, kn = f.kn;
  const inv = 1 / NT;
  for (let m = 0; m < NT; m++) {
    ar[m] = Ar[m];
    ai[m] = Ai[m];
  }
  fft(ar, ai, 1);
  for (let n = 0; n < NT; n++) {
    ar[n] *= inv;
    ai[n] *= inv;
    const p = ar[n] * ar[n] + ai[n] * ai[n];
    Q[n] = p;
    Pr[n] = p;
    Pi[n] = 0;
  }
  fft(Pr, Pi, -1);
  for (let m = 0; m < NT; m++) {
    const x = Pr[m] * HRr[m] - Pi[m] * HRi[m];
    Pi[m] = Pr[m] * HRi[m] + Pi[m] * HRr[m];
    Pr[m] = x;
  }
  fft(Pr, Pi, 1);
  const a1 = 1 - fr, a2 = fr * inv * h * kn, a3 = a1 * h * kn;
  for (let n = 0; n < NT; n++) {
    cis(a3 * Q[n] + a2 * Pr[n], CI);
    const x = ar[n] * CI[0] - ai[n] * CI[1];
    ai[n] = ar[n] * CI[1] + ai[n] * CI[0];
    ar[n] = x;
  }
  fft(ar, ai, -1);
  // the spectrum here is the one at the end of the step
  const S = f.S;
  for (let m = 0; m < NT; m++) {
    S[m] = ar[m] * ar[m] + ai[m] * ai[m];
    const x = ar[m] * Dr[m] - ai[m] * Di[m];
    Ai[m] = ar[m] * Di[m] + ai[m] * Dr[m];
    Ar[m] = x;
  }
}

// ---- state ----------------------------------------------------------------
export function setup(params) {
  const fibers = [];
  for (let i = 0; i < NF; i++) fibers.push(newFiber(i));
  params.st = {
    t: 0, init: false, k: [0, 2, 3, 0.06], fibers, row: 0,
    ring: Array.from({ length: NIMG }, () => new Float32Array(NPX)), head: 0, since: 0,
    done: 0, hd2: 0, len0: H / 2, sp: [Math.random() * TAU, Math.random() * TAU], sw: 0, hd: 0, hr: rng(4242), fogc: [0, 0, 0], hue: -9, hue1: -9, luts: [new Float32Array(W * 48 * 3), new Float32Array(W * 48 * 3)],
    pd: Array.from({ length: 8 }, () => Math.random() * TAU),
  };
}

// Computes rows of the next picture. A row is the spectrum of the pulse after one more step of the fibre.
function advance(st, rows) {
  const { fibers } = st;
  for (let n = 0; n < rows; n++) {
    if (st.row === 0) {
      // where the seam between the two fibres falls wanders, so neither has its length for long
      const t = st.t, q = st.sp;
      st.len0 = Math.round(cl(64 + 14 * (0.6 * sin(TAU * 0.0149 * t + q[0]) + 0.4 * sin(TAU * 0.0263 * t + q[1])) + 8 * Math.tanh(st.sw), 44, 84));
    }
    const r = st.row, fi = r < st.len0 ? 0 : 1, lr = r - (fi ? st.len0 : 0), f = fibers[fi], imgN = st.ring[(st.head + 1) % NIMG];
    f.len = fi ? H - st.len0 : st.len0;
    if (lr === 0) {
      fiberPar(f, st.k, st.t);
      fiberStart(f);
      f.hp = (f.hp + 1) % NH;
      f.hN[f.hp] = f.N;
      f.hF[f.hp] = f.fr;
      f.hZ[f.hp] = f.nuZ;
      // row 0 is the pulse as it goes in
      const { Ar, Ai, S } = f;
      for (let m = 0; m < NT; m++) S[m] = Ar[m] * Ar[m] + Ai[m] * Ai[m];
      f.mx = 0;
    } else {
      // the fibre's nonlinearity along its length follows the pump's history: a row farther down is as old as the distance to it,
      // so a swell of the pump runs down the fibre as a front and bends every strand it passes
      const q = ((DELAY * lr) / (f.len - 1)) / PERIOD, j = floor(q), w = q - j;
      const i0 = (f.hp - j + 2 * NH) % NH, i1 = (f.hp - j - 1 + 2 * NH) % NH;
      const nh = f.hN[i0] * (1 - w) + f.hN[i1] * w;
      f.kn = cl((nh * nh) / (f.N * f.N), 0.6, 1.6);
      f.frr = f.hF[i0] * (1 - w) + f.hF[i1] * w;
      rowStep(f, lr);
      fiberDisp(f, f.hZ[i0] * (1 - w) + f.hZ[i1] * w);
      for (let s = 0; s < f.ns; s++) fiberStep(f);
    }
    const S = f.S, o = r * W;
    for (let c = 0; c < W; c++) {
      let v = 0;
      for (let j = c * KN, e = j + KC[c]; j < e; j++) v += KW[j] * S[KB[j]] * f.wt[KB[j]];
      imgN[o + c] = v;
      if (lr >= 0.4 * f.len && v > f.mx) f.mx = v;
    }
    st.row++;
    if (lr === f.len - 1) finishFiber(st, fi);
    if (st.row >= H) {
      // the picture is whole: it becomes the newest
      st.row = 0;
      st.head = (st.head + 1) % NIMG;
      st.since = 0;
      st.done++;
      for (const g of fibers) fiberDrift(g, PERIOD);
      const as = exp(-PERIOD / 14);
      st.sw = st.sw * as + sqrt(1 - as * as) * gauss(st.hr);
    }
  }
}
// Once a fibre's rows are in: soften them a little along the distance and set them against the brightness reference.
const COL = new Float64Array(H);
function finishFiber(st, fi) {
  const f = st.fibers[fi], img = st.ring[(st.head + 1) % NIMG], r0 = fi ? st.len0 : 0, n = f.len;
  if (!(f.ref > 0)) f.ref = f.mx > 0 ? f.mx : 1;
  else if (f.mx > 0) f.ref += (f.mx - f.ref) * (1 - exp(-PERIOD / 1.5));
  const g = 1 / max(1e-12, f.ref);
  // a row brighter than the strands, the pulse as it goes in, is turned down to their level so it stays a thin line
  for (let lr = 0; lr < n; lr++) {
    const o = (r0 + lr) * W;
    let rm = 0;
    for (let c = 0; c < W; c++) rm = max(rm, img[o + c]);
    let k = rm > f.mx ? f.mx / rm : 1;
    k *= sstep(0, 3, lr + 0.5) * sstep(0, 6, n - 0.5 - lr);
    for (let c = 0; c < W; c++) img[o + c] *= k;
  }
  // and a light blur down the rows
  for (let c = 0; c < W; c++) {
    for (let lr = 0; lr < n; lr++) COL[lr] = img[(r0 + lr) * W + c];
    for (let lr = 0; lr < n; lr++) {
      const a = COL[lr > 0 ? lr - 1 : 0], b = COL[lr], d = COL[lr < n - 1 ? lr + 1 : lr];
      img[(r0 + lr) * W + c] = (0.25 * a + 0.5 * b + 0.25 * d) * g;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 3, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 1, 5), cl(kv[2], 3, 9), cl(kv[3], 0, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    advance(st, 2 * H);
    for (const im of st.ring) if (im !== st.ring[st.head]) im.set(st.ring[st.head]);
  }
  st.t += d;
  st.since += d;
  // a random drift of the hue on top of its sines
  const ah = exp(-d / 12);
  st.hd = st.hd * ah + sqrt(1 - ah * ah) * gauss(st.hr);
  st.hd2 = st.hd2 * ah + sqrt(1 - ah * ah) * gauss(st.hr);
  advance(st, max(4, Math.ceil((H * d) / PERIOD)));
}

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}
// A dim colour on the red-orange-yellow stretch of the wheel reads brown, so it is lifted and paled there.
function dim(h, s, v, out, o) {
  const c = frac(h), b = c > 0.9 ? sstep(0.9, 0.97, c) : 1 - sstep(0.12, 0.2, c);
  hsv(h, s * (1 - 0.5 * b), min(1, v * (1 + 1.1 * b * (1 - v))), out, o);
}
// The hue of each column, from violet on the left through blue, cyan, green, yellow and orange to red and crimson.
const HX = [0, 8, 16, 26, 34, 42, 50, 58, 64];
const HV = [0.77, 0.67, 0.53, 0.35, 0.17, 0.08, 0.0, -0.03, -0.07];
function colHue(c) {
  const x = c + 0.5;
  let i = 0;
  while (i < HX.length - 2 && x > HX[i + 1]) i++;
  const u = (x - HX[i]) / (HX[i + 1] - HX[i]);
  return HV[i] + (HV[i + 1] - HV[i]) * u * u * (3 - 2 * u);
}
const NB = 48;
// A faint mist over the whole panel, the spectrometer's own noise, so that no corner is dead black. It is a coarse grid of
// slow sines, each at a pace of its own, read between its nodes.
const FGX = 9, FGY = 17, FOGF = [], FOGP = [];
for (let i = 0; i < FGX * FGY; i++) {
  FOGF.push(0.021 + 0.0173 * ((i * 7919) % 13) / 13);
  FOGP.push(((i * 2654435761) % 4096) / 4096 * TAU);
}
const FXI = new Uint8Array(W), FXF = new Float32Array(W), FYI = new Uint8Array(H), FYF = new Float32Array(H);
for (let x = 0; x < W; x++) {
  FXI[x] = floor(x / 8);
  FXF[x] = (x % 8) / 8;
}
for (let y = 0; y < H; y++) {
  FYI[y] = floor(y / 8);
  FYF[y] = (y % 8) / 8;
}
const FOG = new Float32Array(FGX * FGY);
// what each column adds to the lean of the waves, as cos and sin, and the 2.4 power that sets the strand scale
const XC0 = new Float32Array(W), XS0 = new Float32Array(W), XC1 = new Float32Array(W), XS1 = new Float32Array(W), XC2 = new Float32Array(W), XS2 = new Float32Array(W), XC3 = new Float32Array(W), XS3 = new Float32Array(W);
for (let x = 0; x < W; x++) {
  const xk = x * 0.0127;
  XC0[x] = cos(xk * 3.1); XS0[x] = sin(xk * 3.1);
  XC1[x] = cos(xk * 4.3); XS1[x] = sin(xk * 4.3);
  XC2[x] = cos(xk * 5.9); XS2[x] = sin(xk * 5.9);
  XC3[x] = cos(xk * 1.7); XS3[x] = sin(xk * 1.7);
}
const P24 = new Float32Array(258);
for (let i = 0; i < 258; i++) P24[i] = pow(min(1, i / 256), 2.4);
const HROT = 0.004;    // turns of the colour wheel a second
const RS = 12, RM = 34, MK = 0.05;
function buildLut(lut, hue) {
  const tmp = [0, 0, 0];
  for (let c = 0; c < W; c++) {
    const h = colHue(c) + hue, ir = sstep(46, 64, c + 0.5);
    for (let j = 0; j < NB; j++) {
      const b = j / (NB - 1);
      const v = b * (1 - 0.45 * ir), sat = (0.9 - 0.12 * b * b) * (0.5 + 0.5 * sstep(0.04, 0.4, b));
      dim(h, sat, v, tmp, 0);
      // the brightest part of a strand whitens
      const w = 0.42 * pow(b, 4);
      const o = (c * NB + j) * 3;
      lut[o] = tmp[0] + (255 - tmp[0]) * w;
      lut[o + 1] = tmp[1] + (250 - tmp[1]) * w;
      lut[o + 2] = tmp[2] + (240 - tmp[2]) * w;
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  // the colour map turns slowly round its wheel on its own, and the knob sets where it starts; the lower fibre is tinted a little
  // differently from the upper, by an offset that wanders
  const t = st.t, hue = st.k[0] + HROT * t + 0.05 * sin(TAU * 0.0173 * t) + 0.04 * st.hd;
  const hue1 = hue + 0.22 * sin(TAU * 0.0113 * t) + 0.1 * st.hd2;
  if (abs(hue - st.hue) > 1.5e-3) {
    st.hue = hue;
    buildLut(st.luts[0], hue);
  }
  if (abs(hue1 - st.hue1) > 1.5e-3) {
    st.hue1 = hue1;
    buildLut(st.luts[1], hue1);
  }
  for (let i = 0; i < FGX * FGY; i++) FOG[i] = 0.055 + 0.035 * sin(TAU * FOGF[i] * t + FOGP[i]);
  hsv(0.66 + st.hue, 0.55, 1, st.fogc, 0);
  const { pd, luts, ring, head } = st, fc = st.fogc;
  // the picture is one step behind, so that it can slide from the one before to the newest
  const wgt = min(1, st.since / PERIOD), wa = 1 - wgt, imgA = ring[(head + NIMG - 1) % NIMG], imgB = ring[head];
  for (let y = 0; y < H; y++) {
    const lut = y < st.len0 ? luts[0] : luts[1];
    // packets of light run down the fibre: a few slow waves, none a multiple of another, each leaning a little to one side
    const a0 = TAU * (y / 37.1 - 0.23 * t) + pd[1], a1 = TAU * (y / 23.7 - 0.41 * t) + pd[2], a2 = TAU * (y / 15.3 + 0.17 * t) + pd[3], a3 = TAU * (y / 53.9 - 0.071 * t) + pd[4];
    const s0 = 0.11 * sin(a0), c0 = 0.11 * cos(a0), s1 = 0.09 * sin(a1), c1 = 0.09 * cos(a1), s2 = 0.07 * sin(a2), c2 = 0.07 * cos(a2), s3 = 0.07 * sin(a3), c3 = 0.07 * cos(a3);
    const fy = FYF[y], fyo = FYI[y] * FGX;
    for (let x = 0; x < W; x++) {
      const o = y * W + x, I = (imgA[o] * wa + imgB[o] * wgt) * 1.4;
      let b = 0;
      if (I > 4e-4) {
        // the strands read over 12 dB, and the mist between them over a longer, fainter stretch of the scale
        const d = 4.3429448 * log(I);
        b = P24[(cl((d + RS) / RS, 0, 1) * 256) | 0];
        b += MK * P24[(cl((d + RM) / RM, 0, 1) * 256) | 0] * (1 - b);
      }
      const fo = fyo + FXI[x], fx = FXF[x];
      const fa = ((FOG[fo] * (1 - fx) + FOG[fo + 1] * fx) * (1 - fy) + (FOG[fo + FGX] * (1 - fx) + FOG[fo + FGX + 1] * fx) * fy) * (1 - b);
      b *= 1 + s0 * XC0[x] + c0 * XS0[x] + s1 * XC1[x] - c1 * XS1[x] + s2 * XC2[x] + c2 * XS2[x] + s3 * XC3[x] - c3 * XS3[x];
      b = b > 1 ? 1 : b;
      const fb = b * (NB - 1), j = floor(fb), fj = fb - j, j2 = j < NB - 1 ? j + 1 : j;
      const l0 = (x * NB + j) * 3, l1 = (x * NB + j2) * 3;
      const r = lut[l0] + (lut[l1] - lut[l0]) * fj, g = lut[l0 + 1] + (lut[l1 + 1] - lut[l0 + 1]) * fj, bl = lut[l0 + 2] + (lut[l1 + 2] - lut[l0 + 2]) * fj;
      display.setPixel(x, y, min(255, r + fc[0] * fa), min(255, g + fc[1] * fa), min(255, bl + fc[2] * fa));
    }
  }
}
