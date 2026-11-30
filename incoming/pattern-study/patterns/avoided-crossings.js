// ===== Patternflow pattern =====
// Title:   Avoided Crossings
// Family:  levelrepulsion
// Idea:    Eleven energy levels of a random symmetric matrix that is swept through a family of Hamiltonians are drawn as a braid of bright strands falling down the panel, and up to five coloured quantum states released on different levels are evolved by the Schroedinger equation along them, so that at every near-miss of two strands the coloured light either follows the bend or jumps the gap and splits between the two, in the proportion Landau and Zener worked out.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Level repulsion and avoided crossings (John von Neumann and Eugene Wigner, 1929); Landau-Zener transition (Lev Landau, Clarence Zener, 1932); Pechukas-Yukawa level dynamics (Philip Pechukas, 1983), from memory, pattern round 293
// Round:   295
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Sweep=0.4..6, Coupling=-1..1, Packets=-1..1
//
// Knob 1: Hue. Where the colours start on the wheel. At 0 the first state is cyan, the second magenta, the third gold, the fourth violet and the fifth mint, over blue-white strands on an indigo ground; the five turn together round the wheel as the knob goes to 1, and the strands and the ground stay blue.
// Knob 2: Sweep. How fast the control parameter phi is swept, in model units: 0.012 per unit of time at 0.4, 0.1 at the opening 2 and 0.42 at 6, which sets the Landau-Zener balance. At 0.4 a state keeps to its own strand through the wide gaps and splits only at the narrow ones; at 2 it is split at most near-misses, the light cutting across from one strand to the next; at 6 it hardly follows a strand at all and its colour spreads over several. The strands do not change with it. The film also scrolls a little faster, 2.9 rows a second at 0.4, 5.5 at the opening and 8.5 at 6.
// Knob 3: Coupling. How large the off-diagonal elements of the matrix are against the diagonal ones, 0.10 at -1, 0.45 at the opening 0 and 2.0 at 1 times the scale at which the matrix is a plain Gaussian orthogonal one (that is at 0.53). Small, the strands are nearly the cosine curves of uncoupled levels and cross in sharp X shapes with tiny gaps; large, they are the levels of a random symmetric matrix, evenly spread, wavy and held apart, with gaps as wide as the spacing between strands.
// Knob 4: Packets. How many coloured states are alive, 1 at -1, 3 at the opening and 5 at 1. A new one is released on a level the others hold least, and a state that has spread over most of the levels, or has lived 200 to 820 rows, fades out over 48 rows and is released again on another level.

const W = 64, H = 128, N = 11, NP = 5, RB = 256, NM = 4, NE = (N * (N + 1)) / 2, DPHI = 0.05, NU = 1.381, ETA = 0.55, HMAX = 0.4;
const { floor, ceil, round, min, max, abs, exp, sqrt, sin, cos, tanh, random, log } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  for (let k = 0; k < 3; k++) out[k] = rgb[k];
}
// Yellow and lime read as mustard and olive on the panel unless they are pale and bright.
function clean(h, s, v, out) {
  const hh = h - floor(h), w = sm(0.14, 0.2, hh) * (1 - sm(0.26, 0.34, hh));
  hsv(h, s * (1 - 0.4 * w), cl(v + 0.1 * w, 0, 1), out);
}

// -- kernel begin --
// Cyclic Jacobi eigenvalues of a real symmetric n x n matrix a (destroyed). d gets the eigenvalues, v the eigenvectors as columns.
function jacobi(a, n, d, v) {
  for (let i = 0; i < n * n; i++) v[i] = 0;
  for (let i = 0; i < n; i++) v[i * n + i] = 1;
  for (let sweep = 0; sweep < 14; sweep++) {
    let off = 0;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) off += a[p * n + q] * a[p * n + q];
    if (off < 1e-24) break;
    for (let p = 0; p < n - 1; p++)
      for (let q = p + 1; q < n; q++) {
        const apq = a[p * n + q];
        if (abs(apq) < 1e-300) continue;
        const th = (a[q * n + q] - a[p * n + p]) / (2 * apq);
        const t = (th >= 0 ? 1 : -1) / (abs(th) + sqrt(th * th + 1)), c = 1 / sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const x = a[k * n + p], y = a[k * n + q];
          a[k * n + p] = c * x - s * y;
          a[k * n + q] = s * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = a[p * n + k], y = a[q * n + k];
          a[p * n + k] = c * x - s * y;
          a[q * n + k] = s * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = v[k * n + p], y = v[k * n + q];
          v[k * n + p] = c * x - s * y;
          v[k * n + q] = s * x + c * y;
        }
      }
  }
  for (let i = 0; i < n; i++) d[i] = a[i * n + i];
}
// One Runge-Kutta step of i d(psi)/dt = H psi for the state at re[o..o+n), im[o..o+n), with H real symmetric and given
// at the start (Ha), the middle (Hb) and the end (Hc) of the step h.
const R0 = new Float64Array(16), I0 = new Float64Array(16), TR = new Float64Array(16), TI = new Float64Array(16);
const K1R = new Float64Array(16), K1I = new Float64Array(16), K2R = new Float64Array(16), K2I = new Float64Array(16);
const K3R = new Float64Array(16), K3I = new Float64Array(16), K4R = new Float64Array(16), K4I = new Float64Array(16);
function deriv(Hm, n, re, im, dr, di) {
  for (let i = 0; i < n; i++) {
    let a = 0, b = 0;
    const r = i * n;
    for (let j = 0; j < n; j++) {
      const h = Hm[r + j];
      a += h * im[j];
      b += h * re[j];
    }
    dr[i] = a;
    di[i] = -b;
  }
}
function rk4(re, im, o, n, Ha, Hb, Hc, h) {
  const h2 = 0.5 * h;
  for (let i = 0; i < n; i++) {
    R0[i] = re[o + i];
    I0[i] = im[o + i];
  }
  deriv(Ha, n, R0, I0, K1R, K1I);
  for (let i = 0; i < n; i++) {
    TR[i] = R0[i] + h2 * K1R[i];
    TI[i] = I0[i] + h2 * K1I[i];
  }
  deriv(Hb, n, TR, TI, K2R, K2I);
  for (let i = 0; i < n; i++) {
    TR[i] = R0[i] + h2 * K2R[i];
    TI[i] = I0[i] + h2 * K2I[i];
  }
  deriv(Hb, n, TR, TI, K3R, K3I);
  for (let i = 0; i < n; i++) {
    TR[i] = R0[i] + h * K3R[i];
    TI[i] = I0[i] + h * K3I[i];
  }
  deriv(Hc, n, TR, TI, K4R, K4I);
  const h6 = h / 6;
  for (let i = 0; i < n; i++) {
    re[o + i] = R0[i] + h6 * (K1R[i] + 2 * K2R[i] + 2 * K3R[i] + K4R[i]);
    im[o + i] = I0[i] + h6 * (K1I[i] + 2 * K2I[i] + 2 * K3I[i] + K4I[i]);
  }
}
// -- kernel end --

// Packet colours at Hue 0: cyan, magenta, gold, violet, mint.
const HUES = [0.53, 0.89, 0.125, 0.72, 0.4];
// Tables by perpendicular distance from a strand in sixteenths of an LED (the strand's core, the packet glow and the faint
// ambient light round it), and the soft shoulder the summed light goes through.
const NL = 12 * 16 + 1, CORE = new Float32Array(NL), GLOW = new Float32Array(NL), AMB = new Float32Array(NL), TONE = new Uint8Array(2049);
for (let i = 0; i < NL; i++) {
  const d = i / 16;
  CORE[i] = 1 - sm(0.7, 1.9, d);
  GLOW[i] = exp((-d * d) / 16) * 0.64;
  AMB[i] = 0.06 * exp((-d * d) / 40);
}
for (let i = 0; i < 2049; i++) TONE[i] = round(255 * (1 - exp((-1.05 * i) / 512)));

export function setup(params) {
  const ent = new Float64Array(NM * NE * 9);
  // Every entry of the four matrices is a sum of three cosines with their own periods of 450 to 4200 rows and phases, so
  // nothing in the Hamiltonian repeats; each sum has variance 1.
  for (let e = 0; e < NM * NE; e++) {
    const w = [0.5 + random(), 0.5 + random(), 0.5 + random()], nrm = sqrt(2 / (w[0] * w[0] + w[1] * w[1] + w[2] * w[2]));
    for (let j = 0; j < 3; j++) {
      ent[e * 9 + j * 3] = 6.2832 / exp(log(450) + (log(4200) - log(450)) * random());
      ent[e * 9 + j * 3 + 1] = 6.2832 * random();
      ent[e * 9 + j * 3 + 2] = w[j] * nrm;
    }
  }
  params.s = {
    init: false, n: 0, u: 0, t: 0, k: [0, 2, 0, 0.06],
    ent, mat: Array.from({ length: NM }, () => new Float64Array(N * N)), mat0: Array.from({ length: NM }, () => new Float64Array(N * N)),
    Ha: new Float64Array(N * N), Hb: new Float64Array(N * N), Hc: new Float64Array(N * N), Hw: new Float64Array(N * N),
    ev: new Float64Array(N), V: new Float64Array(N * N), ord: new Int32Array(N), evs: new Float64Array(N), Vs: new Float64Array(N * N),
    g: 0.45, v: 0.1, nc: 3.1, wid: 8, ec: 0, rms: 1.2,
    re: new Float64Array(NP * N), im: new Float64Array(NP * N), on: new Uint8Array(NP), age: new Float64Array(NP), life: new Float64Array(NP), cw: new Float64Array(NP),
    X: new Float32Array(RB * N), Q: new Float32Array(RB * NP * N), pk: new Float64Array(NP * N),
    rb: new Float32Array(W * 3), cols: new Float64Array(NP * 3), xk: new Float64Array(N), sk: new Float64Array(N), ck: new Float64Array(N * 3), tk: new Float64Array(N),
  };
}

function rowMatrices(S, n, g) {
  const E = S.ent, M = S.mat;
  let e = 0;
  for (let i = 0; i < N; i++)
    for (let j = i; j < N; j++, e++) {
      const sc = i === j ? 1 : g * 0.7071;
      for (let t = 0; t < NM; t++) {
        const b = (t * NE + e) * 9;
        const x = sc * (E[b + 2] * cos(E[b] * n + E[b + 1]) + E[b + 5] * cos(E[b + 3] * n + E[b + 4]) + E[b + 8] * cos(E[b + 6] * n + E[b + 7]));
        M[t][i * N + j] = x;
        M[t][j * N + i] = x;
      }
    }
}
// H(phi) = A cos(phi) + B sin(phi) + 0.55 (C cos(1.381 phi) + D sin(1.381 phi)): at coupling 1 each of them is a random
// symmetric matrix of the Gaussian orthogonal ensemble, so is the sum, at every phi. Between one row and the next the four
// matrices change a little (the drift); lam goes from 0 to 1 across the step so that H has no jump at a row.
function buildH(S, phi, lam, out) {
  const c1 = cos(phi), s1 = sin(phi), c2 = ETA * cos(NU * phi), s2 = ETA * sin(NU * phi), l0 = 1 - lam;
  const A = S.mat[0], B = S.mat[1], C = S.mat[2], D = S.mat[3], A0 = S.mat0[0], B0 = S.mat0[1], C0 = S.mat0[2], D0 = S.mat0[3];
  for (let i = 0; i < N; i++)
    for (let j = i; j < N; j++) {
      const p = i * N + j, x = lam * (A[p] * c1 + B[p] * s1 + C[p] * c2 + D[p] * s2) + l0 * (A0[p] * c1 + B0[p] * s1 + C0[p] * c2 + D0[p] * s2);
      out[p] = x;
      out[j * N + i] = x;
    }
}

// Release packet j on the level that the others hold least, from the eigenvectors of the row just drawn.
function seed(S, j, fresh) {
  const pk = S.pk;
  let best = 0, bs = 1e9;
  for (let k = 0; k < N; k++) {
    let occ = 0;
    for (let q = 0; q < NP; q++) if (q !== j && S.on[q]) occ += pk[q * N + k] * S.cw[q];
    const sc = occ + 0.5 * random() + (k === 0 || k === N - 1 ? 0.25 : 0);
    if (sc < bs) {
      bs = sc;
      best = k;
    }
  }
  for (let i = 0; i < N; i++) {
    S.re[j * N + i] = S.Vs[i * N + best];
    S.im[j * N + i] = 0;
  }
  S.on[j] = 1;
  S.age[j] = 0;
  S.life[j] = fresh ? 200 + 500 * random() : 260 + 560 * random();
}

// One more row of the picture: sweep phi on by DPHI, carry every live state across with Runge-Kutta, diagonalise, record.
function stepRow(S) {
  const n1 = S.n + 1, phi0 = S.n * DPHI, phi1 = n1 * DPHI;
  const sw = S.mat0;
  S.mat0 = S.mat;
  S.mat = sw;
  rowMatrices(S, n1, S.g);
  const v = S.v, tau = DPHI / v;
  let any = 0;
  for (let j = 0; j < NP; j++) any += S.on[j];
  if (any && S.n > 0) {
    const m = cl(ceil((tau * S.wid) / HMAX), 1, 240), h = tau / m, dp = h * v;
    let Ha = S.Ha, Hb = S.Hb, Hc = S.Hc;
    buildH(S, phi0, 0, Ha);
    for (let s = 0; s < m; s++) {
      buildH(S, phi0 + (s + 0.5) * dp, (s + 0.5) / m, Hb);
      buildH(S, phi0 + (s + 1) * dp, (s + 1) / m, Hc);
      for (let j = 0; j < NP; j++) if (S.on[j]) rk4(S.re, S.im, j * N, N, Ha, Hb, Hc, h);
      const t = Ha;
      Ha = Hc;
      Hc = t;
    }
    for (let j = 0; j < NP; j++) {
      if (!S.on[j]) continue;
      let nr = 0;
      for (let i = 0; i < N; i++) nr += S.re[j * N + i] * S.re[j * N + i] + S.im[j * N + i] * S.im[j * N + i];
      nr = 1 / sqrt(nr);
      for (let i = 0; i < N; i++) {
        S.re[j * N + i] *= nr;
        S.im[j * N + i] *= nr;
      }
    }
  }
  S.n = n1;
  buildH(S, phi1, 1, S.Hw);
  jacobi(S.Hw, N, S.ev, S.V);
  const ord = S.ord, ev = S.ev;
  for (let i = 0; i < N; i++) ord[i] = i;
  ord.sort((a, b) => ev[a] - ev[b]);
  let mean = 0;
  for (let k = 0; k < N; k++) {
    S.evs[k] = ev[ord[k]];
    mean += S.evs[k];
    for (let i = 0; i < N; i++) S.Vs[i * N + k] = S.V[i * N + ord[k]];
  }
  mean /= N;
  let ss = 0;
  for (let k = 0; k < N; k++) ss += (S.evs[k] - mean) * (S.evs[k] - mean);
  const rms = sqrt(ss / N);
  const a = S.n < 3 ? 1 : 0.04;
  S.ec += (mean - S.ec) * a;
  S.rms += (rms - S.rms) * a;
  S.wid = 1.15 * (S.evs[N - 1] - S.evs[0]) + 0.5;
  // Populations of each state in each adiabatic level, and the lifetime of the states.
  const slot = (n1 % RB) * NP * N, pk = S.pk;
  for (let j = 0; j < NP; j++) {
    const live = S.on[j];
    let ipr = 0;
    if (live) {
      for (let k = 0; k < N; k++) {
        let pr = 0, pi = 0;
        for (let i = 0; i < N; i++) {
          pr += S.re[j * N + i] * S.Vs[i * N + k];
          pi += S.im[j * N + i] * S.Vs[i * N + k];
        }
        const p = pr * pr + pi * pi;
        pk[j * N + k] = p;
        ipr += p * p;
      }
      S.age[j]++;
      if (ipr < 0.3 && S.age[j] > 40 && S.life[j] - S.age[j] > 48) S.life[j] = S.age[j] + 48;
    }
    const want = cl((S.nc - j - 0.15) / 0.85, 0, 1);
    S.cw[j] += (want - S.cw[j]) * 0.25;
    if (live && (S.age[j] >= S.life[j] || (want === 0 && S.cw[j] < 0.01))) S.on[j] = 0;
    if (!S.on[j] && want > 0) seed(S, j, false);
    const w = S.on[j] ? S.cw[j] * sm(0, 26, S.age[j]) * (1 - sm(S.life[j] - 48, S.life[j], S.age[j])) : 0;
    for (let k = 0; k < N; k++) S.Q[slot + j * N + k] = S.on[j] ? w * pk[j * N + k] : 0;
  }
  // Energy runs across the panel on the unfolded scale: each energy is replaced by the share of levels below it, the
  // Gaussian share for a weakly coupled matrix and the semicircle's for a strongly coupled one, which spaces the strands
  // evenly and leaves their gaps in units of the mean spacing.
  const xs = (n1 % RB) * N, rho = ((N - 1) * S.g * S.g) / 2, mx = rho / (1 + rho);
  for (let k = 0; k < N; k++) {
    const z = (S.evs[k] - S.ec) / S.rms, fg = 1 / (1 + exp(-1.702 * z)), uu = cl(0.5 * z, -1, 1);
    const fs = 0.5 + (uu * sqrt(1 - uu * uu) + Math.asin(uu)) / 3.14159265 + 0.03 * tanh(abs(0.5 * z) - 1) * (z > 0 ? 1 : -1) * (abs(z) > 2 ? 1 : 0);
    S.X[xs + k] = 32 + 30.5 * (2 * ((1 - mx) * fg + mx * fs) - 1);
  }
}

function warm(S) {
  S.init = true;
  S.n = 0;
  rowMatrices(S, 0, S.g);
  for (let t = 0; t < NM; t++) S.mat0[t].set(S.mat[t]);
  buildH(S, 0, 1, S.Hw);
  jacobi(S.Hw, N, S.ev, S.V);
  for (let i = 0; i < N; i++) S.ord[i] = i;
  S.ord.sort((a, b) => S.ev[a] - S.ev[b]);
  for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) S.Vs[i * N + k] = S.V[i * N + S.ord[k]];
  let mean = 0, ss = 0;
  for (let k = 0; k < N; k++) mean += S.ev[k] / N;
  for (let k = 0; k < N; k++) ss += (S.ev[k] - mean) * (S.ev[k] - mean);
  S.ec = mean;
  S.rms = sqrt(ss / N);
  // The first states are released a few rows apart, so they are in different parts of their lives when the picture opens.
  const births = [0, 30, 60, 85, 105], total = 250;
  for (let r = 0; r < total; r++) {
    for (let j = 0; j < NP; j++) if (r === births[j] && (S.nc - j - 0.15) / 0.85 > 0) {
      S.cw[j] = 1;
      seed(S, j, true);
    }
    stepRow(S);
  }
  S.u = S.n - 1;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  const sw = cl(kn[1], 0.4, 6), cp = cl(kn[2], -1, 1), pc = cl(kn[3], -1, 1);
  const vT = 0.1 * exp(1.3 * log(sw / 2)), gT = 0.45 * exp(1.5 * cp), nT = 3 + 2 * (pc - 0.06) * (pc < 0.06 ? 1 / 1.06 : 1 / 0.94);
  if (!S.init) {
    S.v = vT;
    S.g = gT;
    S.nc = nT;
    warm(S);
  }
  const a = 1 - exp(-d / 0.5);
  S.t += d;
  S.v += (vT - S.v) * a;
  S.g += (gT - S.g) * a;
  S.nc += (nT - S.nc) * a;
  const rate = 5.5 * exp(0.4 * log(sw / 2));
  S.u += rate * d;
  let guard = 0;
  while (S.n < ceil(S.u) + 1 && guard++ < 8) stepRow(S);
  if (S.n < ceil(S.u) + 1) S.u = S.n - 1;
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.init) return;
  const hb = S.k[0], cols = S.cols, rb = S.rb, X = S.X, Q = S.Q, xk = S.xk, sk = S.sk, ck = S.ck, tk = S.tk;
  const tmp = [0, 0, 0];
  for (let j = 0; j < NP; j++) {
    clean(HUES[j] + hb, 0.85, 1, tmp);
    cols[j * 3] = tmp[0];
    cols[j * 3 + 1] = tmp[1];
    cols[j * 3 + 2] = tmp[2];
  }
  // The strands are drawn dim and blue-white whatever Hue is, until a state sits on them; the ground is always indigo.
  const strand = [0, 0, 0], gnd = [0, 0, 0], gnd2 = [0, 0, 0];
  hsv(0.6, 0.38, 0.7, strand);
  hsv(0.67, 0.85, 0.3, gnd);
  hsv(0.74, 0.8, 0.26, gnd2);
  const u = S.u;
  for (let y = 0; y < H; y++) {
    const r = max(u - y, 1), i0 = floor(r), f = r - i0, a = i0 % RB, b = (i0 + 1) % RB;
    const ya = y / (H - 1);
    for (let k = 0; k < N; k++) {
      const x0 = X[a * N + k], x1 = X[b * N + k];
      xk[k] = x0 + (x1 - x0) * f;
      sk[k] = x1 - x0;
      let c0 = 0, c1 = 0, c2 = 0, tot = 0;
      for (let j = 0; j < NP; j++) {
        const q = Q[a * NP * N + j * N + k] * (1 - f) + Q[b * NP * N + j * N + k] * f;
        if (q > 0.002) {
          c0 += q * cols[j * 3];
          c1 += q * cols[j * 3 + 1];
          c2 += q * cols[j * 3 + 2];
          tot += q;
        }
      }
      // The packets' colours on one strand are averaged, and the strand is as bright as the population on it.
      const inv = tot > 0.002 ? 1 / tot : 0, I = min(1, tot);
      ck[k * 3] = c0 * inv * I;
      ck[k * 3 + 1] = c1 * inv * I;
      ck[k * 3 + 2] = c2 * inv * I;
      tk[k] = I;
    }
    // The ground: two slow ramps, so no part of the panel is bare.
    const gr = 0.7 + 0.3 * sin(ya * 3.1 + 0.4), g2 = 0.5 + 0.5 * ya;
    for (let x = 0; x < W; x++) {
      const gx = 1 - 0.5 * abs(x - 31.5) / 32;
      rb[x * 3] = (gnd[0] * gr + gnd2[0] * g2 * 0.5) * gx * 0.3;
      rb[x * 3 + 1] = (gnd[1] * gr + gnd2[1] * g2 * 0.5) * gx * 0.3;
      rb[x * 3 + 2] = (gnd[2] * gr + gnd2[2] * g2 * 0.5) * gx * 0.3;
    }
    for (let k = 0; k < N; k++) {
      const xc = xk[k], s = sk[k], iv = 1 / sqrt(1 + s * s), reach = 11 / iv;
      const xa = max(0, floor(xc - reach)), xb = min(W - 1, ceil(xc + reach));
      const c0 = ck[k * 3], c1 = ck[k * 3 + 1], c2 = ck[k * 3 + 2], I = tk[k];
      // Core: the strand itself, 2.5 LEDs wide; on a lit strand it is the packet colour lifted towards white.
      const t0 = strand[0] * 0.45 * (1 - I) + (c0 * 0.9 + 0.1 * I) * 1, t1 = strand[1] * 0.45 * (1 - I) + (c1 * 0.9 + 0.1 * I), t2 = strand[2] * 0.45 * (1 - I) + (c2 * 0.9 + 0.1 * I);
      for (let x = xa; x <= xb; x++) {
        const li = floor(abs(x + 0.5 - xc) * iv * 16);
        if (li >= NL) continue;
        const core = CORE[li], gl = GLOW[li], am = AMB[li], p = x * 3;
        rb[p] += t0 * core + c0 * gl + strand[0] * am;
        rb[p + 1] += t1 * core + c1 * gl + strand[1] * am;
        rb[p + 2] += t2 * core + c2 * gl + strand[2] * am;
      }
    }
    for (let x = 0; x < W; x++) {
      const p = x * 3;
      display.setPixel(x, y, TONE[min(2048, floor(rb[p] * 512))], TONE[min(2048, floor(rb[p + 1] * 512))], TONE[min(2048, floor(rb[p + 2] * 512))]);
    }
  }
}
