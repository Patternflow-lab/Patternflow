// ===== Patternflow pattern =====
// Title:   Flavor Map
// Family:  neutrinoosc
// Idea:    A muon neutrino leaves the top of the panel and flies down through shells of rock of changing density, energy running across from about 0.7 to 13 GeV and baseline down, and every LED is coloured by the chance of finding it as muon, electron or tau, so the ink-indigo muon turns amber tau and teal electron in fringes that fan out of the source, tilt, fold and break into teal patches where the matter resonance meets a dense shell, while the mixing angles, the CP phase and the density of every shell drift on rates that never meet.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: neutrino flavour oscillation (Bruno Pontecorvo, 1957; Ziro Maki, Masami Nakagawa and Shoichi Sakata, 1962) with the matter effect (Lincoln Wolfenstein, 1978; Stanislav Mikheyev and Alexei Smirnov, 1985), through shells of Earth after the Preliminary Reference Earth Model (Adam Dziewonski and Don Anderson, 1981); pattern round 306
// Round:   308
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Matter=2..8, Mixing=-1..1, Splitting=-1..1
//
// Knob 1: Hue. Turns the three flavour colours round the wheel together. At 0 the muon is an ink indigo that is nearly black, the tau a warm amber coral and the electron a luminous teal-green, and a mixture is the light of its parts added on a dark ground; each colour also wanders a little round where the knob puts it.
// Knob 2: Matter. The density of the rock as rho times Ye in g/cm3, from 2 at the opening, which is mantle, to 8, which is past the core (about 5.5). Every shell of the path wanders on its own, from a quarter to four times 1.3 times the knob. At 2 the fringes bend gently and a teal patch of the MSW resonance shows in the densest shells; at 8 each shell sits near the resonance, which is at about 14 GeV divided by the density, and the fan breaks into a checker of teal, indigo and amber.
// Knob 3: Mixing. The reactor angle theta13, 15 degrees at the opening 0, 10.6 at -1 and 21.3 at 1 (nature has 8.5). It sets how much of the muon can turn electron. At -1 the picture is mostly an indigo and amber swing with a thin teal seam; at 1 the teal patches grow wide and fill the dense shells.
// Knob 4: Splitting. The big mass splitting Dm31^2, 2.5e-3 eV^2 at the opening 0 (nature has 2.5), 1.8e-3 at -1 and 3.4e-3 at 1. The phase of every fringe goes with it. At -1 the fan opens into a few broad bands; at 1 the fringes crowd 1.9 times closer than at -1 and the finest fade into a lilac haze at the lower left. The resonance energy goes with it.

const W = 64, H = 128;
const { floor, min, max, abs, exp, log, sqrt, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const DEG = PI / 180;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

// A muon neutrino born at the source crosses rock and is found, after a baseline L, as electron, muon or tau with chances that depend on
// its energy E. With three flavours the state turns under H = (1/2E) U diag(0, Dm21^2, Dm31^2) U^dagger + diag(V, 0, 0), where U is the
// PMNS matrix (three angles and the CP phase) and V the potential of the electrons in the rock. Here x is E on a log scale, y is L from
// the source at the top, and each LED is the light of the three flavour colours in the proportions of their chances. Each of the 64
// energies is solved exactly, three Hermitian eigenvectors by Jacobi rotations, once a frame for each shell of rock; every row after that is
// a few sums. The small splitting is drawn larger than nature's so that its slow fringe fits the panel.
//
// The units are kilometres and GeV. A mass splitting D (eV^2) gives the phase rate K / E in 1/km with K = 2.534 D, and the matter potential
// is V = 3.87e-4 rho Ye in 1/km. L is the baseline in km.
const EMIN = 0.7, EMAX = 13;
const KS = 2.534 * 2.5e-3;      // 1/km GeV, for the big splitting of 2.5e-3 eV^2, which the Splitting knob scales
const VM = 3.87e-4;             // 1/km per g/cm3 of rho Ye
const LMEAN = 5000;             // km down the whole panel, before it breathes
const KAPPA = 0.9;              // energy and baseline blur, in LEDs, that keeps the fast fringes from aliasing

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// flavour colours: hue, saturation, value (electron, muon, tau). Teal-green, ink indigo that is nearly black, amber coral;
// the shoulder below keeps all three under about 200 as sent.
const FL = [[0.44, 0.5, 0.95], [0.68, 0.7, 0.2], [0.07, 0.56, 0.64]];
const EBOOST = 1.7;               // the electron weighs this much more in the mix, since its chance is small
const VIBE = 0.1;                 // how hard a washed-out mix is pulled back toward its full colour
const TINT = 0.3;                 // how much of the neutral that is left goes to the muon colour
const CAP = 0.95;                 // a channel is pressed softly toward this, so no area clips
// the colour weights are the probabilities to the power 1.5 (p sqrt p), so a flavour that leads shows

// ---- a Hermitian 3x3 by Jacobi rotations ------------------------------------
// H is hr + i hi (row major), the eigenvectors come out as the columns of vr + i vi.
const hr = new Float64Array(9), hi = new Float64Array(9), vr = new Float64Array(9), vi = new Float64Array(9);
const PQ = [[0, 1], [0, 2], [1, 2]];
function jacobi() {
  vr.fill(0); vi.fill(0);
  vr[0] = vr[4] = vr[8] = 1;
  for (let sweep = 0; sweep < 8; sweep++) {
    const off = hr[1] * hr[1] + hi[1] * hi[1] + hr[2] * hr[2] + hi[2] * hi[2] + hr[5] * hr[5] + hi[5] * hi[5];
    const dia = abs(hr[0]) + abs(hr[4]) + abs(hr[8]);
    if (off < 1e-22 * (dia * dia + 1e-30)) break;
    for (let pi = 0; pi < 3; pi++) {
      const p = PQ[pi][0], q = PQ[pi][1];
      const cre = hr[p * 3 + q], cim = hi[p * 3 + q], m = sqrt(cre * cre + cim * cim);
      if (m < 1e-30) continue;
      const er = cre / m, ei = cim / m;
      const zeta = (hr[q * 4] - hr[p * 4]) / (2 * m);
      const t = (zeta >= 0 ? 1 : -1) / (abs(zeta) + sqrt(1 + zeta * zeta));
      const c = 1 / sqrt(1 + t * t), s = t * c;
      // G = Phi R: G_pp = c, G_pq = s, G_qp = -s e^{-i phi}, G_qq = c e^{-i phi}
      const gpr = c, gpi = 0, gqr = s, gqi = 0;
      const hpr = -s * er, hpi = s * ei, hqr = c * er, hqi = -c * ei;   // G_qp, G_qq
      // columns p and q of H and V
      for (let i = 0; i < 3; i++) {
        const ip = i * 3 + p, iq = i * 3 + q;
        let ar = hr[ip], ai = hi[ip], br = hr[iq], bi = hi[iq];
        hr[ip] = ar * gpr + br * hpr - bi * hpi;
        hi[ip] = ai * gpr + br * hpi + bi * hpr;
        hr[iq] = ar * gqr + br * hqr - bi * hqi;
        hi[iq] = ai * gqr + br * hqi + bi * hqr;
        ar = vr[ip]; ai = vi[ip]; br = vr[iq]; bi = vi[iq];
        vr[ip] = ar * gpr + br * hpr - bi * hpi;
        vi[ip] = ai * gpr + br * hpi + bi * hpr;
        vr[iq] = ar * gqr + br * hqr - bi * hqi;
        vi[iq] = ai * gqr + br * hqi + bi * hqr;
      }
      // rows p and q of H, with the conjugate of G
      for (let j = 0; j < 3; j++) {
        const pj = p * 3 + j, qj = q * 3 + j;
        const ar = hr[pj], ai = hi[pj], br = hr[qj], bi = hi[qj];
        hr[pj] = gpr * ar + hpr * br + hpi * bi;
        hi[pj] = gpr * ai + hpr * bi - hpi * br;
        hr[qj] = gqr * ar + hqr * br + hqi * bi;
        hi[qj] = gqr * ai + hqr * bi - hqi * br;
      }
      hr[p * 3 + q] = hr[q * 3 + p] = 0; hi[p * 3 + q] = hi[q * 3 + p] = 0;
      hi[p * 4] = hi[q * 4] = 0;
    }
  }
}

// ---- the oscillation at each energy column and in each layer of rock ------------
// The Earth along the path is NL shells, each with its own length and its own density. In a shell the Hamiltonian is constant, so the state
// is a sum of three eigenstates turning at their own rates, and the chance of flavour a is P_a = D_a + sum over the three pairs of
// A cos(w l) + B sin(w l), with l the distance into the shell. What a shell hands on is the density matrix, not one amplitude, so that
// fringes too fine for the panel (a neutrino of a slightly different energy is in another phase) can fade out as they should: each
// coherence between two eigenstates is damped by the spread of its phase over one column of energy.
const NL = 10;
const NPAIR = 3;
const NQ = NL * W;
const D0 = new Float64Array(NQ * 3);   // the average probability of each flavour
const CA = new Float64Array(NQ * 9), CB = new Float64Array(NQ * 9); // cos and sin coefficients: [shell, column][flavour][pair]
const OM = new Float64Array(NQ * 3);   // eigenvalue differences of each pair
const DOM = new Float64Array(NQ * 3);  // their change from one column to the next
const ACC = new Float64Array(NQ);      // how far the phase has already run with energy by the start of the shell, rad per column
const EN = new Float64Array(W);
for (let x = 0; x < W; x++) EN[x] = EMIN * pow(EMAX / EMIN, (x + 0.5) / W);   // the Drifts move this window
const BR = new Float64Array(9), BI = new Float64Array(9), ORD = [0, 1, 2];
const RHR = new Float64Array(W * 9), RHI = new Float64Array(W * 9);   // density matrix per column, flavour basis
const VSR = new Float64Array(W * 9), VSI = new Float64Array(W * 9);   // eigenvectors per column, sorted by eigenvalue
const LS = new Float64Array(W * 3);
const TR = new Float64Array(9), TI = new Float64Array(9), RR = new Float64Array(9), RI = new Float64Array(9);

function solve(S) {
  const s12 = sin(S.t12), c12 = cos(S.t12), s13 = sin(S.t13), c13 = cos(S.t13), s23 = sin(S.t23), c23 = cos(S.t23);
  const er = cos(S.dcp), ei = sin(S.dcp);
  // U columns 2 and 3 (mass states) in the flavour rows e, mu, tau: re and im
  const u2r = [s12 * c13, c12 * c23 - s12 * s23 * s13 * er, -c12 * s23 - s12 * c23 * s13 * er];
  const u2i = [0, -s12 * s23 * s13 * ei, -s12 * c23 * s13 * ei];
  const u3r = [s13 * er, s23 * c13, c23 * c13];
  const u3i = [-s13 * ei, 0, 0];
  const al = S.alpha;
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    // al u2_a conj(u2_b) + u3_a conj(u3_b)
    BR[a * 3 + b] = al * (u2r[a] * u2r[b] + u2i[a] * u2i[b]) + u3r[a] * u3r[b] + u3i[a] * u3i[b];
    BI[a * 3 + b] = al * (u2i[a] * u2r[b] - u2r[a] * u2i[b]) + u3i[a] * u3r[b] - u3r[a] * u3i[b];
  }
  const k2 = 0.5 * KAPPA * KAPPA;
  RHR.fill(0); RHI.fill(0); ACC.fill(0);
  for (let x = 0; x < W; x++) RHR[x * 9 + 4] = 1;
  for (let j = 0; j < NL; j++) {
    const V = VM * S.rho[j], ell = S.ell[j];
    for (let x = 0; x < W; x++) {
      const sc = S.kbig / EN[x];
      for (let i = 0; i < 9; i++) { hr[i] = sc * BR[i]; hi[i] = sc * BI[i]; }
      hr[0] += V;
      jacobi();
      // sort the eigenvalues, smallest first
      let o0 = 0, o1 = 1, o2 = 2, tt;
      if (hr[o0 * 4] > hr[o1 * 4]) { tt = o0; o0 = o1; o1 = tt; }
      if (hr[o1 * 4] > hr[o2 * 4]) { tt = o1; o1 = o2; o2 = tt; }
      if (hr[o0 * 4] > hr[o1 * 4]) { tt = o0; o0 = o1; o1 = tt; }
      ORD[0] = o0; ORD[1] = o1; ORD[2] = o2;
      for (let k = 0; k < 3; k++) {
        LS[x * 3 + k] = hr[ORD[k] * 4];
        for (let a = 0; a < 3; a++) { VSR[x * 9 + a * 3 + k] = vr[a * 3 + ORD[k]]; VSI[x * 9 + a * 3 + k] = vi[a * 3 + ORD[k]]; }
      }
      for (let p = 0; p < NPAIR; p++) OM[(j * W + x) * 3 + p] = LS[x * 3 + PQ[p][0]] - LS[x * 3 + PQ[p][1]];
    }
    for (let x = 0; x < W; x++) {
      const xa = max(x - 1, 0), xb = min(x + 1, W - 1), q = j * W + x;
      let top = 0;
      for (let p = 0; p < NPAIR; p++) {
        const dv = (OM[(j * W + xb) * 3 + p] - OM[(j * W + xa) * 3 + p]) / (xb - xa);
        DOM[q * 3 + p] = dv;
        if (abs(dv) > top) top = abs(dv);
      }
      if (j + 1 < NL) ACC[q + W] = ACC[q] + top * ell;
    }
    for (let x = 0; x < W; x++) {
      const q = j * W + x, o = x * 9;
      // R = V^dagger rho V, the density matrix in the eigenbasis of this shell
      for (let a = 0; a < 3; a++) for (let k = 0; k < 3; k++) {
        let tr = 0, ti = 0;
        for (let b = 0; b < 3; b++) {
          const pr = RHR[o + a * 3 + b], pi = RHI[o + a * 3 + b], wr = VSR[o + b * 3 + k], wi = VSI[o + b * 3 + k];
          tr += pr * wr - pi * wi; ti += pr * wi + pi * wr;
        }
        TR[a * 3 + k] = tr; TI[a * 3 + k] = ti;
      }
      for (let m = 0; m < 3; m++) for (let k = 0; k < 3; k++) {
        let rr = 0, ri = 0;
        for (let a = 0; a < 3; a++) {
          const vre = VSR[o + a * 3 + m], vim = -VSI[o + a * 3 + m], tr = TR[a * 3 + k], ti = TI[a * 3 + k];
          rr += vre * tr - vim * ti; ri += vre * ti + vim * tr;
        }
        RR[m * 3 + k] = rr; RI[m * 3 + k] = ri;
      }
      for (let a = 0; a < 3; a++) {
        let d = 0;
        for (let k = 0; k < 3; k++) d += RR[k * 4] * (VSR[o + a * 3 + k] * VSR[o + a * 3 + k] + VSI[o + a * 3 + k] * VSI[o + a * 3 + k]);
        D0[q * 3 + a] = d;
        for (let p = 0; p < NPAIR; p++) {
          const m = PQ[p][0], k = PQ[p][1];
          // R_mk v_am conj(v_ak)
          const gr = VSR[o + a * 3 + m] * VSR[o + a * 3 + k] + VSI[o + a * 3 + m] * VSI[o + a * 3 + k];
          const gi = VSI[o + a * 3 + m] * VSR[o + a * 3 + k] - VSR[o + a * 3 + m] * VSI[o + a * 3 + k];
          const xr = RR[m * 3 + k] * gr - RI[m * 3 + k] * gi, xi = RR[m * 3 + k] * gi + RI[m * 3 + k] * gr;
          CA[q * 9 + a * 3 + p] = 2 * xr;
          CB[q * 9 + a * 3 + p] = 2 * xi;
        }
      }
      // what leaves the shell: each coherence has turned by its own phase and lost the part that the spread of energy washes out
      for (let p = 0; p < NPAIR; p++) {
        const m = PQ[p][0], k = PQ[p][1], w = OM[q * 3 + p], dw = abs(DOM[q * 3 + p]), A = ACC[q];
        const f = exp(-k2 * (2 * A * dw * ell + dw * dw * ell * ell)), cs = cos(w * ell) * f, sn = sin(w * ell) * f;
        const rr = RR[m * 3 + k], ri = RI[m * 3 + k];
        RR[m * 3 + k] = rr * cs + ri * sn; RI[m * 3 + k] = ri * cs - rr * sn;
        RR[k * 3 + m] = RR[m * 3 + k]; RI[k * 3 + m] = -RI[m * 3 + k];
      }
      // rho = V R V^dagger
      for (let a = 0; a < 3; a++) for (let k = 0; k < 3; k++) {
        let tr = 0, ti = 0;
        for (let m = 0; m < 3; m++) {
          const vre = VSR[o + a * 3 + m], vim = VSI[o + a * 3 + m];
          tr += vre * RR[m * 3 + k] - vim * RI[m * 3 + k]; ti += vre * RI[m * 3 + k] + vim * RR[m * 3 + k];
        }
        TR[a * 3 + k] = tr; TI[a * 3 + k] = ti;
      }
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        let rr = 0, ri = 0;
        for (let k = 0; k < 3; k++) {
          const wr = VSR[o + b * 3 + k], wi = -VSI[o + b * 3 + k];
          rr += TR[a * 3 + k] * wr - TI[a * 3 + k] * wi; ri += TR[a * 3 + k] * wi + TI[a * 3 + k] * wr;
        }
        RHR[o + a * 3 + b] = rr; RHI[o + a * 3 + b] = ri;
      }
    }
  }
}

// ---- the drifts: smooth random motions that pull back to the middle ----------------
// Each is a damped oscillator kicked by noise, so it wanders without a period and without a corner in it, and no two share a rate.
// What they move, in the order of the list z: one density for the whole path; one density for each shell; then theta23, theta13,
// theta12, the CP phase, the small splitting, the length of the path and the jitter of the big splitting; the hue, the weight and the
// saturation of each flavour colour; the weight of the electron; the centre and the width of the energy window; four settings of the
// finish; the length of each shell; and ten swells of light across the energy and ten down the baseline, as the flux of a beam would give.
const NM = NL + 1;
const HAMP = [0.03, 0.02, 0.02];       // how far each flavour hue may wander, in turns
const NG = 10;                         // swells of light, each way
const GAMP = 0.1;                      // how strong they are, in ln of the brightness
const NZ = NM + 7 + 7 + 5 + 4 + NL + 2 * NG;
const ZPER = [65, 38, 45, 52, 41, 59, 49, 56, 40, 63, 47, 56, 47, 65, 34, 50, 40, 72, 58, 44, 61, 37, 52, 66, 46, 55, 42, 60, 49, 38, 64, 45, 57, 51, 48, 39, 62, 53, 44, 59, 41, 67, 50, 46, 71, 58, 83, 64, 76, 52, 68, 79, 55, 86, 61, 73, 57, 69, 75, 63, 81, 54, 66, 77];  // seconds of the swing of each
function gs() {
  return sqrt(-2 * log(Math.random() + 1e-12)) * cos(TAU * Math.random());
}
// a limit that is straight in the middle and holds near +-2.2
const lim = (z) => z / pow(1 + pow(abs(z) / 2.2, 4), 0.25);

export function setup(params) {
  const S = { init: false, k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], z: new Float64Array(NZ), v: new Float64Array(NZ), t12: 0, t13: 0, t23: 0, dcp: 0, alpha: 0.07, kbig: KS, rho: new Float64Array(NL), ell: new Float64Array(NL), bnd: new Float64Array(NL + 1), span: LMEAN, fh: new Float64Array(3), fg: new Float64Array(3), fs: new Float64Array(3), eb: EBOOST, gg: 1, gx: new Float64Array(W), gy: new Float64Array(H), vibe: VIBE, tint: TINT, gam: 0.5 };
  for (let i = 0; i < NZ; i++) S.z[i] = 0.5 * gs();
  // it opens on a path through the Earth: crust and mantle, then the core, then mantle again
  const earth = [-0.69, -0.28, 0.14, 0.5, 0.53, 0.5, 0.4, 0.1, -0.19, -0.41];
  S.z[0] = 0.3;
  for (let j = 0; j < NL; j++) S.z[1 + j] = earth[j] + 0.1 * gs();
  params.st = S;
}

function walk(S, d) {
  const z = S.z, v = S.v;
  for (let i = 0; i < NZ; i++) {
    const w = TAU / ZPER[i], zt = 0.45;
    v[i] += (-w * w * z[i] - 2 * zt * w * v[i]) * d + 2 * sqrt(zt * w * w * w) * sqrt(d) * gs();
    z[i] += v[i] * d;
  }
}

// the world at this moment, from the knobs and the drifts
function shape(S) {
  const k = S.ks, z = S.z;
  for (let j = 0; j < NL; j++) S.rho[j] = min(1.3 * k[1] * exp(0.45 * lim(z[0]) + 1.0 * (1 + 0.7 * j / (NL - 1)) * lim(z[1 + j])), 40);
  S.t23 = (45 + 9 * lim(z[NM])) * DEG;
  S.t13 = 15 * exp(0.35 * k[2]) * exp(0.25 * lim(z[NM + 1])) * DEG;
  S.t12 = (33.4 + 3.5 * lim(z[NM + 2])) * DEG;
  S.dcp = -1.2 + 1.8 * lim(z[NM + 3]);
  S.alpha = 0.07 * exp(0.4 * lim(z[NM + 4]));
  S.span = LMEAN * exp(0.1 * lim(z[NM + 5]));
  for (let f = 0; f < 3; f++) {
    S.fh[f] = HAMP[f] * lim(z[NM + 7 + f]);
    S.fg[f] = exp(0.15 * lim(z[NM + 10 + f]));
  }
  S.eb = EBOOST * exp(0.2 * lim(z[NM + 13]));
  for (let f = 0; f < 3; f++) S.fs[f] = cl(0.94 - 0.07 * lim(z[NM + 14 + f]) / 2.2, 0.8, 1);
  S.gg = exp(0.1 * lim(z[NM + 19]));
  S.vibe = max(VIBE + 0.08 * lim(z[NM + 20]), 0);
  S.tint = max(TINT + 0.1 * lim(z[NM + 21]), 0);
  S.gam = 0.5 + 0.03 * lim(z[NM + 22]);
  // how long each shell is: its share of the path
  let tw = 0;
  for (let j = 0; j < NL; j++) tw += exp(0.55 * lim(z[NM + 23 + j]));
  for (let j = 0; j < NL; j++) {
    S.ell[j] = S.span * exp(0.55 * lim(z[NM + 23 + j])) / tw;
    S.bnd[j + 1] = S.bnd[j] + S.ell[j];
  }
  for (let x = 0; x < W; x++) {
    let a = 0;
    for (let m = 1; m <= NG; m++) a += GAMP * lim(z[NM + 23 + NL + m - 1]) * cos(PI * m * (x + 0.5) / W);
    S.gx[x] = exp(a);
  }
  for (let y = 0; y < H; y++) {
    let a = 0;
    for (let m = 1; m <= NG; m++) a += GAMP * lim(z[NM + 23 + NL + NG + m - 1]) * cos(PI * m * (y + 0.5) / H);
    S.gy[y] = exp(a);
  }
  // the window of energy: where it sits and how wide it is, in ln E
  const lc = 0.1 * lim(z[NM + 17]), lw = 0.18 * lim(z[NM + 18]), ln0 = log(EMIN) + lc - lw, lw2 = log(EMAX / EMIN) + 2 * lw;
  for (let x = 0; x < W; x++) EN[x] = exp(ln0 + lw2 * (x + 0.5) / W);
  S.kbig = KS * exp(0.32 * k[3] + 0.08 * lim(z[NM + 6]));
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const S = params.st, kv = (input && input.knobValues) || S.k;
  S.k = [cl(kv[0], 0, 1), cl(kv[1], 2, 8), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!S.init) { S.init = true; S.ks = S.k.slice(); }
  const a = 1 - exp(-d / 0.2);
  for (let i = 0; i < 4; i++) S.ks[i] += (S.k[i] - S.ks[i]) * (i === 0 ? 1 : a);
  walk(S, d);
  shape(S);
  solve(S);
}

// ---- drawing -----------------------------------------------------------------
const CRGB = new Float64Array(9);
const PHC = new Float64Array(3), PHS = new Float64Array(3), STC = new Float64Array(3), STS = new Float64Array(3);
const GC = new Float64Array(3), DP = new Float64Array(3);

export function draw(display, params) {
  const S = params.st;
  if (!S) return;
  if (!S.init) update(0, { knobValues: S.k }, params);
  const hue = S.ks[0];
  for (let f = 0; f < 3; f++) {
    hsv(FL[f][0] + hue + S.fh[f], FL[f][1] * S.fs[f], FL[f][2]);
    CRGB[f * 3] = pow(cr, 2.2) * S.fg[f]; CRGB[f * 3 + 1] = pow(cg, 2.2) * S.fg[f]; CRGB[f * 3 + 2] = pow(cb, 2.2) * S.fg[f];
  }
  // the tint: the muon colour, as sent
  const tr = pow(CRGB[3], S.gam), tg = pow(CRGB[4], S.gam), tb = pow(CRGB[5], S.gam);
  const dL = S.span / H, bnd = S.bnd;
  const k2 = 0.5 * KAPPA * KAPPA, eb = S.eb, vibe = S.vibe, tint = S.tint, gam = S.gam, gg = S.gg;
  for (let x = 0; x < W; x++) {
    const gx = S.gx[x];
    let jj = 0, jc = -1, e0 = 0, e1 = 0, e2 = 0, base = 0, acc = 0;
    for (let y = 0; y < H; y++) {
      const L = (y + 0.5) * dL;
      while (jj < NL - 1 && L >= bnd[jj + 1]) jj++;
      const j = jj, l = L - bnd[j];
      if (j !== jc) {
        jc = j;
        const q = j * W + x;
        base = q * 9; acc = ACC[q];
        e0 = D0[q * 3]; e1 = D0[q * 3 + 1]; e2 = D0[q * 3 + 2];
        for (let p = 0; p < 3; p++) {
          const w = OM[q * 3 + p];
          PHC[p] = cos(w * l); PHS[p] = sin(w * l);
          STC[p] = cos(w * dL); STS[p] = sin(w * dL);
          GC[p] = exp(-k2 * w * w * dL * dL);
          DP[p] = abs(DOM[q * 3 + p]);
        }
      }
      let pe = e0, pm = e1, pt = e2;
      for (let p = 0; p < 3; p++) {
        const q = k2 * (2 * acc * DP[p] * l + DP[p] * DP[p] * l * l);
        if (q < 14) {
          const g = GC[p] * exp(-q), c = PHC[p] * g, s = PHS[p] * g;
          pe += CA[base + p] * c + CB[base + p] * s;
          pm += CA[base + 3 + p] * c + CB[base + 3 + p] * s;
          pt += CA[base + 6 + p] * c + CB[base + 6 + p] * s;
        }
        // advance the phase one row
        const c0 = PHC[p], s0 = PHS[p];
        PHC[p] = c0 * STC[p] - s0 * STS[p];
        PHS[p] = s0 * STC[p] + c0 * STS[p];
      }
      pe = cl(pe, 0, 1); pm = cl(pm, 0, 1); pt = cl(pt, 0, 1);
      pe = pe * sqrt(pe) * eb; pm = pm * sqrt(pm); pt = pt * sqrt(pt);
      const sum = pe + pm + pt || 1;
      pe /= sum; pm /= sum; pt /= sum;
      const ex = gx * S.gy[y];
      let r = (pe * CRGB[0] + pm * CRGB[3] + pt * CRGB[6]) * ex;
      let g = (pe * CRGB[1] + pm * CRGB[4] + pt * CRGB[7]) * ex;
      let b = (pe * CRGB[2] + pm * CRGB[5] + pt * CRGB[8]) * ex;
      // sent values: encode the light, then pull a washed-out mix back toward its full colour, keeping its hue and its brightest channel
      r = pow(cl(r, 0, 1), gam) * gg; g = pow(cl(g, 0, 1), gam) * gg; b = pow(cl(b, 0, 1), gam) * gg;
      const top = max(r, g, b), low = min(r, g, b);
      if (top > 0.02) {
        const sat = 1 - low / top, k = min(1 + vibe * (1 - sat), 1 / max(sat, 0.05));
        r = top - (top - r) * k; g = top - (top - g) * k; b = top - (top - b) * k;
        // what is left of an even mix goes to the dark of the muon, so the neutral is a deep shade and not a grey
        const tw = tint * (1 - sat) * (1 - sat);
        r += (tr - r) * tw; g += (tg - g) * tw; b += (tb - b) * tw;
      }
      // the shoulder: no channel gets past CAP
      let u = r / CAP; u *= u; r /= sqrt(sqrt(1 + u * u));
      u = g / CAP; u *= u; g /= sqrt(sqrt(1 + u * u));
      u = b / CAP; u *= u; b /= sqrt(sqrt(1 + u * u));
      display.setPixel(x, y, (cl(r, 0, 1) * 255 + 0.5) | 0, (cl(g, 0, 1) * 255 + 0.5) | 0, (cl(b, 0, 1) * 255 + 0.5) | 0);
    }
  }
}
