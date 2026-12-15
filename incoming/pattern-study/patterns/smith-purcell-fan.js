// ===== Patternflow pattern =====
// Title:   Smith-Purcell Fan
// Family:  smithpurcell
// Idea:    An electron beam skims over a steel comb along the bottom of the panel as short blue-white bunches, every tooth it passes sends light up, and the teeth interfere into a fan of narrow spectral beams that leave the comb at their own angles, repeat at steeper angles in higher orders, shimmer with packets of light, and swing across the panel as the beam energy drifts.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Smith-Purcell radiation, Steve Smith and Edward Purcell (1953), with the grating relation lambda = (d / n)(1 / beta - cos theta) and the N-tooth array factor; the evanescent field of a fast electron, which falls off as exp(-2 pi z / (beta gamma lambda)); the coherent lines of a bunched beam at lambda = L / (beta h) for whole h; the colour response is a three-lobe curve written for this pattern; pattern round 281
// Round:   281
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Energy=0.3..5, Period=-1..1, Bunching=-1..1
//
// Knob 1: Hue. Turns the colours of the fan once round the wheel while the comb and the electrons stay steel and blue-white. At 0, where it opens, the colours are the physical ones, violet nearest the forward direction (right) and red nearest the backward one (left) in every order; at 0.5 every colour is turned half way round, so red beams read as cyan and green ones as magenta; at 1 it is back at the start.
// Knob 2: Energy. The beam energy in units of 100 keV, 0.3 to 5, opening at 2 (200 keV, speed 0.70 c). It sets 1 / beta and so every beam swings: at 5 (500 keV, beta 0.86) the first order has swept to the right edge and the rest are crowded backward, at 0.3 (30 keV, beta 0.33) the first order is infrared and only closely spaced higher orders are left. The bunches run faster too, 19 LED a second at 0.3 and 37 at 5, and the glow clinging to the teeth grows thicker with energy. A drift of about 20 percent of the energy rides on top of the knob, less at low energy.
// Knob 3: Period. The tooth spacing d: 3.7 LED (0.41 micrometre, 18 teeth) at -1, 4.7 LED (0.52 micrometre, 14 teeth) at 0 where it opens, and 6.6 LED (0.72 micrometre, 10 teeth) at 1. The comb is redrawn with that many teeth. A wider period brings more orders into view, so the beams crowd and mix to pastel where two orders meet, and with fewer teeth each beam grows wider.
// Knob 4: Bunching. How tightly the electrons keep step, -1 to 1, opening at 0.06. At 1 the bunches are tight bright streaks, evenly spaced about 16 LED apart, the bunch lines are at full strength and the beams are sharp. At 0 the streaks have grown tails, the lines are half as strong and timing jitter has smeared them, violet first. At -1 the lines are gone and the beam is a smooth stream of single electrons: only the faint continuous rainbow is left, blurred.
//
// The model. Electrons run just above a grating of period d at speed beta c, and radiate at angle theta from their direction the wavelength lambda that makes the light of neighbouring teeth arrive in step,
// n lambda = d (1 / beta - cos theta). At one angle and one wavelength the brightness is the array factor |sum over the teeth of a_j exp(i (j psi + phi_j))| squared over (sum a_j) squared,
// psi = 2 pi d (cos theta - 1 / beta) / lambda, a_j the charge that sits at tooth j and phi_j the timing error of the bunch there turned into phase, 2 pi sigma delta_j / lambda, so the short wavelengths lose their
// coherence first. A single electron radiates all wavelengths, a faint continuous rainbow in every order; the panel sums 24 wavelengths of it into RGB. A train of bunches a distance L apart radiates
// coherently only at lambda = L / (beta h), whole h: bright lines, each its own colour, each in all its orders, weighted by the evanescent field exp(-2 pi z / (beta gamma lambda)) at height z.
// Both go into one table over cos theta once a frame and every LED reads it by its own angle. Below 390 nm the table keeps a dim violet, the way a fluorescent screen would show the ultraviolet.
// The beam is taken as thinner toward the ends of the comb, which keeps the side lobes of the array low.
// What is drawn and not modelled: the fan is a polar plot about the middle of the comb with the angle stretched two times sideways so that it reaches the top corners and drifts a little; the packets
// of light that run out along the beams, 27 rays by 9 stretches each wandering on its own, and the slow waves on top; the charge a_j follows the bunches drawn on the comb; the drifts of the energy
// and of L, sines of 13 to 187 seconds plus a random walk each, and of every line's strength, so the colours sweep along the fan and the picture does not come back.

const W = 64, H = 128;
const { floor, ceil, sqrt, exp, sin, cos, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7321;

// ---- geometry, in LED
const AX = 32, AY = 124;        // the apex of the fan, the middle of the comb (y runs down)
const SX = 2.0;                 // the angle picture is stretched this much sideways
const GT = 118;                 // the first row of the teeth
const GB = 124;                 // the first row of the base bar
const BY = 114.6;               // the height of the beam axis
const NM = 110;                 // nanometres per LED, so d = 110 times the period in LED
const L0 = 3000;                // bunch spacing in nm, drifting
const NU = 384;                 // bins of cos theta from -1 to 1
const NC = 24;                  // wavelengths of the continuum
const NT_MAX = 24;
const MAXLINE = 14;

// ---- slow waves of brightness that run out along the beams, each its own wavelength, speed and angular grain
const NWV = 8;
const WL = new Float32Array(NWV), WU = new Float32Array(NWV), WT = new Float32Array(NWV), WP = new Float32Array(NWV), WA = new Float32Array(NWV);

// ---- and a shimmer: 27 rays by 9 stretches of every ray, each node wandering on its own, a few seconds a time
const GU = 27, GRN = 9, GR = 26, SHIM = 0.5;
// ---- and faint clouds in the dark: a coarse grid of 12 LED, every node on its own
const CX = 7, CY = 12, CS = 12;

// ---- colour of one wavelength: three soft lobes of my own, a white-balanced eye
const lobe = (l, mu, s) => { const d = (l - mu) / s; return exp(-0.5 * d * d); };
function spec(l, o) {
  const r = 1.0 * lobe(l, 622, 46) + 0.5 * lobe(l, 410, 28);
  const g = 1.0 * lobe(l, 535, 40);
  const b = 1.0 * lobe(l, 450, 32) + 0.3 * lobe(l, 395, 30);
  const w = sm(335, 395, l) * (1 - sm(710, 790, l)) * (0.72 + 0.28 * exp(-0.5 * ((l - 570) / 120) * ((l - 570) / 120)));
  // below 390 nm the eye gives up; the picture keeps a dim violet there, as a fluorescent screen would
  const uv = sm(270, 340, l) * (1 - sm(380, 400, l)) * 0.5;
  o[0] = r * w + 0.5 * uv; o[1] = g * w + 0.1 * uv; o[2] = b * w + 1.0 * uv;
}

const CONT = [];     // the continuum samples: wavelength and colour
for (let i = 0; i < NC; i++) {
  const l = 290 + (i / (NC - 1)) * 470, c = [0, 0, 0];
  spec(l, c);
  CONT.push({ l, c });
}

export function setup(params) {
  // the pulse waves, drawn here so that the run's own generator picks them
  for (let i = 0; i < NWV; i++) {
    WL[i] = 1 / (30 + 100 * Math.random());
    WU[i] = (i < 4 ? 1 + 3 * Math.random() : 3 + 9 * Math.random()) * (Math.random() < 0.5 ? -1 : 1);
    WT[i] = 2.5 + 7.5 * Math.random();
    WP[i] = TAU * Math.random();
    WA[i] = 0.05 + 0.04 * Math.random();
  }
  const st = {
    t: 0, k: null, first: true,
    ph: [], ou: [0, 0], bun: [], gapNext: 20,
    dl: new Float32Array(NT_MAX), aw: new Float32Array(NT_MAX),
    Ar: new Float32Array(NT_MAX), Ai: new Float32Array(NT_MAX),
    cR: new Float32Array(NU + 1), cG: new Float32Array(NU + 1), cB: new Float32Array(NU + 1),
    tR: new Float32Array(NU), tG: new Float32Array(NU), tB: new Float32Array(NU),
    lines: [], colX: new Int16Array(W), colE: new Int8Array(W),
    beta: 0.7, invb: 1.43, bg: 1, sx: SX, p: 5.4, q: 0.5, Lam: L0, v: 30,
    tw: new Float32Array(NWV), gn: new Float32Array(GU * GRN), gt: new Float32Array(GU * GRN), cn: new Float32Array(CX * CY), ct: new Float32Array(CX * CY),
    sph: [], teeth: [],
    sA: new Float32Array(W * 3), prox: new Float32Array(W),
    rs: new Float32Array(W * 3),
  };
  for (let i = 0; i < 14; i++) st.ph.push(TAU * Math.random());
  for (let i = 0; i < NT_MAX; i++) st.dl[i] = gauss() * 0.5;
  for (let i = 0; i < CX * CY; i++) { st.cn[i] = gauss(); st.ct[i] = 4 + 5 * Math.random(); }
  for (let i = 0; i < GU * GRN; i++) { st.gn[i] = gauss(); st.gt[i] = 3 + 4 * Math.random(); }
  for (let i = 0; i < 8; i++) st.sph.push(TAU * Math.random());
  for (let i = 0; i < MAXLINE; i++) st.lines.push({ l: 0, amp: 0, c: [0, 0, 0] });
  params.s = st;
}

// the beam is brightest over the middle of the comb and thinner toward its ends, which keeps the side lobes of the array low
const tap = (x) => exp(-0.5 * ((x - 32) / 23) * ((x - 32) / 23));

function betaOf(T) {  // T in keV
  const g = 1 + T / 511;
  return sqrt(1 - 1 / (g * g));
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
  } else {
    const al = 1 - exp(-d / 0.2);
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  }
  if (S.first) {
    S.first = false;
    S.t = 30 + 400 * Math.random();
    S.ou[0] = 0.05 * gauss(); S.ou[1] = 0.04 * gauss();
    prepare(S, 0.0);
    // bunches already on their way across the comb
    let x = -4 + 20 * Math.random();
    while (x < 80) { S.bun.push({ x, a: 0.9 + 0.2 * Math.random() }); x += S.Lam / (NM * 1.7) * (1 + 0.1 * gauss()); }
    S.gapNext = S.Lam / (NM * 1.7);
  }
  let acc = d;
  while (acc > 1e-9) { const h = acc > 0.05 ? 0.05 : acc; step(S, h); acc -= h; }
  build(S);
}

// the slow state: drifts of the energy and of the bunch spacing, the jitter of every tooth, the bunches
function step(S, dt) {
  S.t += dt;
  const t = S.t;
  // random walks that keep to a range
  S.ou[0] += -S.ou[0] * dt / 50 + 0.08 * sqrt(2 * dt / 50) * gauss();
  S.ou[1] += -S.ou[1] * dt / 70 + 0.05 * sqrt(2 * dt / 70) * gauss();
  for (let i = 0; i < CX * CY; i++) S.cn[i] += -S.cn[i] * dt / S.ct[i] + sqrt(2 * dt / S.ct[i]) * gauss();
  for (let i = 0; i < GU * GRN; i++) S.gn[i] += -S.gn[i] * dt / S.gt[i] + sqrt(2 * dt / S.gt[i]) * gauss();
  for (let j = 0; j < NT_MAX; j++) S.dl[j] += -S.dl[j] * dt / 5 + 0.55 * sqrt(2 * dt / 5) * gauss();
  prepare(S, dt);
  // bunches
  const sp = S.v * dt;
  const bun = S.bun;
  let mx = 1e9;
  for (let i = bun.length - 1; i >= 0; i--) {
    bun[i].x += sp;
    if (bun[i].x > W + 36) bun.splice(i, 1);
    else if (bun[i].x < mx) mx = bun[i].x;
  }
  if (bun.length === 0) mx = 1e9;
  if (mx >= S.gapNext - 3) {
    bun.push({ x: -3 + (mx < 1e8 ? mx - S.gapNext + 3 : 0), a: 0.88 + 0.24 * Math.random() });
    const lp = S.Lam / (NM * 1.7), jf = 0.03 + 0.34 * (1 - S.q) * (1 - S.q);
    S.gapNext = lp * (1 + jf * gauss());
    if (S.gapNext < 0.45 * lp) S.gapNext = 0.45 * lp;
  }
}

// from the knobs and the clock: beta, d, the number of teeth, how bunched, the bunch spacing
function prepare(S, dt) {
  const k = S.k, t = S.t;
  const T = 100 * cl(k[1], 0.3, 5);
  const drift = 1 + 0.06 * sin(TAU * t / 71.3 + S.ph[0]) + 0.05 * sin(TAU * t / 113.7 + S.ph[1]) + 0.04 * sin(TAU * t / 187.1 + S.ph[2]) + 0.045 * sin(TAU * t / 23.3 + S.ph[8]) + 0.03 * sin(TAU * t / 13.1 + S.ph[9]) + S.ou[0];
  // the swing of 1 / beta shrinks where beta is small, so a slow beam is not swept through ten orders
  const ds = cl(pow(1.44 * betaOf(T), 1.4), 0.3, 1.6);
  const beta = betaOf(T * cl(1 + (drift - 1) * ds, 0.5, 1.6));
  S.beta = beta;
  S.invb = 1 / beta;
  S.bg = beta / sqrt(1 - beta * beta);
  S.p = max(3.7, 4.7 * pow(1.4, cl(k[2], -1, 1)));
  S.q = cl(0.5 + 0.5 * k[3], 0, 1);
  S.Lam = L0 * (1 + 0.05 * sin(TAU * t / 59.9 + S.ph[3]) + 0.04 * sin(TAU * t / 131.3 + S.ph[4]) + 0.05 * sin(TAU * t / 29.3 + S.ph[5]) + 0.04 * sin(TAU * t / 17.9 + S.ph[10]) + S.ou[1]);
  S.v = 8 + 34 * beta;
  S.sx = SX * (1 + 0.1 * sin(TAU * t / 101.9 + S.ph[11]) + 0.06 * sin(TAU * t / 37.7 + S.ph[7]));
}

// ---- the table of colour over cos theta
function build(S) {
  const { p, invb, q, Lam, bg } = S;
  const d = p * NM * (1 + 0.03 * sin(TAU * S.t / 83.1 + S.ph[6]) + 0.02 * sin(TAU * S.t / 47.3 + S.ph[7]));
  const nt = min(NT_MAX, ceil(W / p - 1e-6));
  // charge on each tooth: what the bunches sitting there carry
  let sumA = 0;
  const bun = S.bun, aw = S.aw;
  for (let j = 0; j < nt; j++) {
    const xj = (j + 0.5) * p;
    let a = 0.75;
    for (let i = 0; i < bun.length; i++) { const dx = xj - bun[i].x; if (dx > -9 && dx < 9) a += 0.8 * bun[i].a * exp(-dx * dx / 18); }
    aw[j] = a * tap(xj) * cl((W - j * p) / p, 0, 1);
    sumA += aw[j];
  }
  // lines: the bunch train radiates at lambda = L / (beta h)
  const sigma = 220 * (1 - q) * (1 - q);
  const lines = S.lines;
  let nl = 0;
  const E0 = 2 * PI * 45 / bg;
  const LB = Lam * invb;
  for (let h = 1; h < 80 && nl < MAXLINE; h++) {
    const l = LB / h;
    if (l < 290) break;
    if (l > 800) continue;
    const L = lines[nl++];
    L.l = l;
    spec(l, L.c);
    L.amp = pow(q, 1.15) * 1.6 * exp(-E0 * (1 / l - 1 / 700)) * exp(-(h / 22) * (h / 22)) * (0.62 + 0.38 * sin(TAU * S.t / (31 + 7.3 * (h % 7)) + 1.9 * h));
  }
  const Ar = S.Ar, Ai = S.Ai;
  const tR = S.tR, tG = S.tG, tB = S.tB;
  tR.fill(0); tG.fill(0); tB.fill(0);
  const du = 2 / NU;
  for (let li = 0; li < nl; li++) {
    const L = lines[li], lam = L.l;
    if (L.amp < 0.004) continue;
    for (let j = 0; j < nt; j++) {
      const ph = TAU * sigma * S.dl[j] / lam;
      Ar[j] = aw[j] * cos(ph); Ai[j] = aw[j] * sin(ph);
    }
    const kk = TAU * d / lam, nrm = L.amp / (sumA * sumA);
    for (let b = 0; b < NU; b++) {
      const psi = kk * (-1 + (b + 0.5) * du - invb);
      const c = cos(psi), s = sin(psi);
      let zr = 1, zi = 0, sr = 0, si = 0;
      for (let j = 0; j < nt; j++) {
        sr += Ar[j] * zr - Ai[j] * zi;
        si += Ar[j] * zi + Ai[j] * zr;
        const tz = zr * c - zi * s; zi = zr * s + zi * c; zr = tz;
      }
      const I = (sr * sr + si * si) * nrm;
      tR[b] += I * L.c[0]; tG[b] += I * L.c[1]; tB[b] += I * L.c[2];
    }
  }
  // the continuum of single electrons, every tooth the same
  const cw = (0.05 + 0.2 * (1 - q)) * 0.6;
  let sumU = 0;
  for (let j = 0; j < nt; j++) { Ar[j] = tap((j + 0.5) * p) * cl((W - j * p) / p, 0, 1); Ai[j] = 0; sumU += Ar[j]; }
  for (let ci = 0; ci < NC; ci++) {
    const lam = CONT[ci].l, cc = CONT[ci].c;
    const amp = cw * exp(-E0 * (1 / lam - 1 / 700)) / (sumU * sumU);
    const kk = TAU * d / lam;
    for (let b = 0; b < NU; b++) {
      const psi = kk * (-1 + (b + 0.5) * du - invb);
      const c = cos(psi), s = sin(psi);
      let zr = 1, zi = 0, sr = 0, si = 0;
      for (let j = 0; j < nt; j++) {
        sr += Ar[j] * zr;
        si += Ar[j] * zi;
        const tz = zr * c - zi * s; zi = zr * s + zi * c; zr = tz;
      }
      const I = (sr * sr + si * si) * amp;
      tR[b] += I * cc[0]; tG[b] += I * cc[1]; tB[b] += I * cc[2];
    }
  }
  // hue turn, then running sums for the box filter
  const a = TAU * S.k[0], ca = cos(a), sa = sin(a);
  const m00 = 0.213 + ca * 0.787 - sa * 0.213, m01 = 0.715 - ca * 0.715 - sa * 0.715, m02 = 0.072 - ca * 0.072 + sa * 0.928;
  const m10 = 0.213 - ca * 0.213 + sa * 0.143, m11 = 0.715 + ca * 0.285 + sa * 0.14, m12 = 0.072 - ca * 0.072 - sa * 0.283;
  const m20 = 0.213 - ca * 0.213 - sa * 0.787, m21 = 0.715 - ca * 0.715 + sa * 0.715, m22 = 0.072 + ca * 0.928 + sa * 0.072;
  const cR = S.cR, cG = S.cG, cB = S.cB;
  cR[0] = cG[0] = cB[0] = 0;
  for (let b = 0; b < NU; b++) {
    const r = tR[b], g = tG[b], bl = tB[b];
    cR[b + 1] = cR[b] + max(0, m00 * r + m01 * g + m02 * bl);
    cG[b + 1] = cG[b] + max(0, m10 * r + m11 * g + m12 * bl);
    cB[b + 1] = cB[b] + max(0, m20 * r + m21 * g + m22 * bl);
  }
  // the comb, column by column: which tooth, where in it
  const colX = S.colX, colE = S.colE;
  colX.fill(-1); colE.fill(0);
  for (let j = 0; j < nt; j++) {
    let l = Math.round(j * p + 0.27 * p), r = Math.round(j * p + 0.77 * p);
    if (r - l < 2) r = l + 2;
    for (let x = l; x < r && x < W; x++) if (x >= 0) { colX[x] = j; colE[x] = x === l ? -1 : x === r - 1 ? 1 : 0; }
  }
}

// ---- the picture
// the table's mean over cos theta from u - w to u + w, out of its running sum
function avg(c, u, w) {
  let a0 = (u - w + 1) * 0.5 * NU, a1 = (u + w + 1) * 0.5 * NU;
  if (a0 < 0) a0 = 0;
  if (a1 > NU) a1 = NU;
  if (a1 - a0 < 1e-6) return 0;
  const i0 = floor(a0), i1 = floor(a1 - 1e-9), f0 = a0 - i0, f1 = a1 - i1;
  return (c[i1] + (c[i1 + 1] - c[i1]) * f1 - c[i0] - (c[i0 + 1] - c[i0]) * f0) / (a1 - a0);
}
const lerp = (a, b, f) => a + (b - a) * f;

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, q = S.q, sx = S.sx;
  const { cR, cG, cB, colX, colE, bun } = S;
  const wb = 0.05 * pow(1 - q, 1.6);          // the smear of a ragged beam, in cos theta
  const hE = 0.75 + 0.75 * S.bg;                // how far the evanescent glow reaches, in rows
  const tw = S.tw;
  for (let i = 0; i < NWV; i++) tw[i] = t / WT[i];
  // per column: the glow under the bunches and the streaks on the beam row
  const prox = S.prox, sA = S.sA;
  const Lt = 4.2 + 5 * (1 - q), Ab = 0.8 + 0.5 * pow(q, 0.8);
  for (let x = 0; x < W; x++) {
    let pr = 0, sr = 0, sg = 0, sb = 0;
    const xc = x + 0.5;
    for (let i = 0; i < bun.length; i++) {
      const dx = xc - bun[i].x;
      if (dx > -40 && dx < 40) pr += bun[i].a * exp(-dx * dx / 70);
      let sv, hd;
      if (dx > 0) { sv = exp(-dx * dx / 1.6); hd = 1; }
      else { sv = exp(dx / Lt); hd = exp(dx / 1.6); }
      sv *= bun[i].a * Ab;
      if (sv > 0.002) {
        sr += sv * (0.15 + 0.78 * hd); sg += sv * (0.40 + 0.58 * hd); sb += sv * (1.0 - 0.03 * hd);
      }
    }
    prox[x] = pr;
    sA[x * 3] = sr; sA[x * 3 + 1] = sg; sA[x * 3 + 2] = sb;
  }
  const tm = (v) => (v <= 0 ? 0 : 1 - exp(-1.55 * v));
  for (let y = 0; y < H; y++) {
    const yy = y + 0.5, Y = AY - yy;
    const dyb = yy - BY, vb = exp(-dyb * dyb / 2.1);
    for (let x = 0; x < W; x++) {
      const xx = x + 0.5;
      let r = 0.012, g = 0.016, b = 0.04;
      {
        const gx = xx / CS, gy = yy / CS, ix = floor(gx), iy = floor(gy);
        let fx = gx - ix, fy = gy - iy;
        fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
        const o = iy * CX + ix, G = S.cn;
        const cv = (G[o] * (1 - fx) + G[o + 1] * fx) * (1 - fy) + (G[o + CX] * (1 - fx) + G[o + CX + 1] * fx) * fy;
        const c = max(0, 0.05 + 0.04 * cv);
        r += 0.45 * c; g += 0.7 * c; b += c;
      }
      if (y < GT + 1) {
        // ---- the fan
        const X = sx * (xx - AX), Yc = Y < 0.5 ? 0.5 : Y;
        const rr = sqrt(X * X + Yc * Yc), u = X / rr;
        const w = 0.5 * (sx * Yc * Yc + abs(X) * Yc) / (rr * rr * rr) + wb;
        const vR = avg(cR, u, w), vG = avg(cG, u, w), vB = avg(cB, u, w);
        let pul = 1;
        for (let i = 0; i < NWV; i++) pul += WA[i] * sin(TAU * (rr * WL[i] + WU[i] * u - tw[i]) + WP[i]);
        {
          // packets of light run out along the beams, each beam with its own: nodes on a ring of rays and distances
          const gu = (u + 1) * 0.5 * (GU - 1), gr = (rr - 11 * t) / GR;
          const iu = floor(gu), ir = floor(gr);
          let fu = gu - iu, fr2 = gr - ir;
          fu = fu * fu * (3 - 2 * fu); fr2 = fr2 * fr2 * (3 - 2 * fr2);
          const r0 = ((ir % GRN) + GRN) % GRN, r1 = (r0 + 1) % GRN, G = S.gn;
          const gv = (G[r0 * GU + iu] * (1 - fu) + G[r0 * GU + min(iu + 1, GU - 1)] * fu) * (1 - fr2) + (G[r1 * GU + iu] * (1 - fu) + G[r1 * GU + min(iu + 1, GU - 1)] * fu) * fr2;
          pul += SHIM * gv;
        }
        if (pul < 0.25) pul = 0.25;
        const fr = (0.5 + 0.5 * exp(-rr / 85)) * pul * sm(1, 9, Yc) * (0.45 + 0.55 * Yc / rr);
        let mx = max(vR, vG, vB) * fr;
        if (mx > 1e-6) {
          const sc = tm(pow(mx, 1.8) * 2.3) / mx * fr;
          r += vR * sc; g += vG * sc; b += vB * sc;
        }
        // two wide soft copies of the same light: the bloom round every beam, and a wash of the colours of its neighbourhood
        const hR = avg(cR, u, w + 0.07), hG = avg(cG, u, w + 0.07), hB = avg(cB, u, w + 0.07);
        const hs = tm(max(hR, hG, hB) * fr * 2) * 0.34;
        const hm = max(hR, hG, hB, 1e-6);
        const kR = avg(cR, u, w + 0.3), kG = avg(cG, u, w + 0.3), kB = avg(cB, u, w + 0.3);
        const ks = tm(max(kR, kG, kB) * fr * 2.5) * 0.08;
        const km = max(kR, kG, kB, 1e-6);
        const at = exp(-Yc / 46) * (0.55 + 0.45 * pul) * (0.5 + 0.5 * sm(-1, 0.8, u));   // the beam's own field, a violet-blue air above the comb
        r += hR / hm * hs * 0.5 + kR / km * ks + 0.012 + 0.06 * at; g += hG / hm * hs * 0.5 + kG / km * ks + 0.018 + 0.045 * at; b += hB / hm * hs * 0.5 + kB / km * ks + 0.04 * exp(-rr / 90) + 0.14 * at;
      }
      // ---- the beam and the glow
      const gl = prox[x];
      if (y >= 100) {
        const above = GT - yy;
        let ge = above > 0 ? exp(-above / hE) : 1;
        const gi = (0.1 + 0.7 * gl) * ge * 0.5;
        r += 0.06 * gi; g += 0.36 * gi; b += 0.95 * gi;
        const sv = vb;
        r += sA[x * 3] * sv; g += sA[x * 3 + 1] * sv; b += sA[x * 3 + 2] * sv;
      }
      // ---- the comb
      if (y >= GT) {
        const tid = colX[x];
        if (y < GB) {
          if (tid >= 0) {
            const e = colE[x], row = y - GT;
            let s = lerp(0.36, 0.2, row / 5);
            if (e < 0) s += 0.1; else if (e > 0) s -= 0.07;
            let fl = 0;
            if (row === 0) { s = 0.66; fl = 0.5 * gl; }
            else fl = 0.12 * gl;
            r = 0.78 * s + 0.1 * s * 0 + fl * 0.6; g = 0.9 * s + fl * 0.85; b = 1.08 * s + fl;
          } else {
            const gi = (0.3 + 0.9 * gl) * 0.5;
            r = 0.01 + 0.04 * gi; g = 0.014 + 0.2 * gi; b = 0.03 + 0.5 * gi;
          }
        } else {
          const row = y - GB;
          const s = row === 0 ? 0.3 : 0.15 - 0.012 * row;
          r = 0.75 * s + 0.01; g = 0.9 * s + 0.012; b = 1.1 * s + 0.02;
        }
      }
      display.setPixel(x, y, r > 1 ? 255 : (r * 255) | 0, g > 1 ? 255 : (g * 255) | 0, b > 1 ? 255 : (b * 255) | 0);
    }
  }
}
