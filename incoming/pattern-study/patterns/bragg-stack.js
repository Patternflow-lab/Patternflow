// ===== Patternflow pattern =====
// Title:   Bragg Stack
// Family:  braggstack
// Idea:    The electric field inside a mirror of 54 quarter-wave layers, wavelength across and depth down, is solved layer by layer with the transfer-matrix method for every column and row of the panel, so a dark wedge opens where the stop band is and the light dies out in it, standing waves ripple through the side lobes, and a thick spacer slipped into the stack lights a thin cavity line that is brightest at the spacer's own depth, while every layer wanders a little and the window pans.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the stop band of a periodic stack of layers (Lord Rayleigh, 1887), Bragg's law (William Lawrence Bragg, 1913), the characteristic matrix of a layer and the transfer-matrix method for multilayers (Florin Abeles, 1950, and Max Born and Emil Wolf, Principles of Optics, 1959, years from memory), the cavity between two mirrors (Charles Fabry and Alfred Perot, 1899), the chirped mirror (Robert Szipocs and colleagues, 1994, year from memory), the damped oscillator pushed by random kicks that drives the slow wander (George Uhlenbeck and Leonard Ornstein, 1930, year from memory), original, pattern round 321
// Round:   321
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Contrast=1.2..3, Chirp=-1..1, Spacer=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the grey axis once with its brightness kept. At 0 the field runs from a near-black teal ground through deep blue-teal and ice cyan to pale gold and cream, and the gold is where the field is strongly enhanced: the beads along the band edges and the hot spot of the cavity.
// Knob 2: Contrast. 1.2 to 3, opening at 2. The index step between the two materials. The low index is 1.45 and the high index is 1.45 + 0.28 k, so the step is 0.34 at the left end, 0.56 at the opening and 0.84 at the right end. A small step makes a narrow stop band that the field enters deeply before it dies. A big step makes a wide band, a field that is gone within a few layers, and closely packed side lobes. The step also breathes by up to a fifth on a slow oscillator of its own.
// Knob 3: Chirp. -1 to 1, opening at 0. The layers get thicker with depth for positive values and thinner for negative ones, by 0.1 k at each end of the stack, so 20 per cent from the first layer to the last at the ends of the knob. At 0 the stack is uniform apart from its own wander and the dark wedge stands upright. Away from 0 each wavelength goes in until it reaches the layers that are a quarter wave for it, so one edge of the dark region leans and the region widens with depth. A slow oscillator adds a lean of its own, up to 0.026, and eight smooth bends of the thickness add up to 0.055 each.
// Knob 4: Spacer. -1 to 1, opening at 0.06. How much thicker than a quarter wave one low-index layer is, as x quarter waves extra. None at -1. At -0.47 it is 0.5, a thin extra layer that lights a faint line near the short-wavelength edge of the band. At 0.06 it is 1, a half-wave spacer, the cavity of a microcavity laser, and the line stands in the middle of the band. At 1 it is 3, a whole wave, which holds two cavity modes. The thickness drifts by up to a quarter of itself, which slides the line across the band, and the spacer's place wanders between the fifth and the eleventh layer.
//
// The model. A plane wave of one wavelength comes down from air (n = 1) onto 54 layers, high index first and then alternately low, standing on glass (n = 1.52). Every layer has a 2 x 2 characteristic matrix. The stack is solved from the substrate up with the transmitted wave fixed at 1, and at each layer the field is split into a down wave b and an up wave a, so that inside a layer E(u) = a exp(i d) + b exp(-i d), where d = 2 pi f n u is the phase at the distance u from the back of the layer and f is the design wavelength over the wavelength. The panel reads the field at the centre of each of its 128 rows by stepping the two waves down one row at a time, and the intensity |E|^2 is divided by the incident one. Before the chirp, the errors and the spacer stretch it, a layer is a quarter wave at f = 1. The high-index layers have an imaginary part, the loss, of 0.005 to 0.023 that wanders; it keeps the cavity line at least about a column wide.
// The wander. No clock steers anything. Sixteen oscillators, each a damped oscillator (damping ratio 0.3, a swing of 27 to 71 s) pushed by random kicks, take the contrast, the ramp, the loss, the spacer's thickness and place, eight smooth bends of the thickness, the pan of the window, the thickness of all layers together and the low index. In addition each of the 54 layers has a thickness error of 0.20 and an index error of 0.12, each on two sine waves of its own with periods of 15 to 90 s. A mirror's field map has only a few large shapes, the band edges, the lean and the line, and they come back whatever the oscillators do. The per-layer errors move the beads along the band edges and the stripes of the side lobes in a different way every time, and they are what keeps the picture from coming back to an earlier state. The layer count is fixed and every change in thickness is continuous. The spacer is not a jump from layer to layer. Its extra thickness is shared between the two nearest low-index layers by 1 - |distance|, so a line slides while the spacer is between two layers.
// What is drawn. Wavelength runs across, 0.90 of the design wavelength in 64 columns (about 0.60 to 1.50, panning by 0.03), with three wavelengths to a column and a blur over 1.3 columns. Depth runs down at 0.05 of the design wavelength a row, so the panel holds the top 6.4 of it, about 43 of the 54 layers, and the rest is solved but lies below the panel. Brightness is 1 / (1 + (0.85 / I)^1.2) of the intensity, 0.85 being a little above the level of a plain transmitted wave, plus a faint ramp in the logarithm of I over seven decades that keeps the evanescent field visible as it dies. A ramp turns brightness into colour, and the hue knob turns the ramp with its brightest channel kept, so the picture is as bright at any hue. The ground carries a faint tint by layer, the high-index ones lighter.
// The check. With the wander, the errors and the loss switched off, the solver in this file puts the half-width of the stop band, taken where the transmitted power is a half, at 0.0724, 0.1123 and 0.1552 in relative frequency for the steps 0.34, 0.56 and 0.84, centred within 0.006 of 1. The textbook half-width of an infinite stack, (2 / pi) asin((nH - nL) / (nH + nL)), is 0.0662, 0.1035 and 0.1442. The finite stack's side lobes put the half-power points about 9 per cent outside the gap. A half-wave spacer in layer 7 puts the transmission peak at f = 0.998 and the largest field at the spacer in the column of f = 0.993, a column being 0.014 wide, where the textbook has 1. A spacer 0.5 thick moves the peak to f = 1.057 and one 1.617 thick to f = 0.94.
// Where it departs from the physics. The loss is larger than a thin film has it, so that a line is not narrower than a column. The thickness and index errors are large, 20 and 12 per cent, and they wander in time, which a real stack's do not. The depth axis is fixed at 0.05 of the design wavelength a row, so a thicker stack pushes everything below it down the panel. A real spacer is placed once.

const W = 64, H = 128;
const { floor, abs, exp, sin, cos, sqrt, log, pow, tanh, PI, min, max } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const L = 54;                  // layers, 27 pairs
const DZ = 0.05;               // depth of one row, in design wavelengths: the panel shows the top 6.4 of the stack
const SUB = 3;                 // wavelengths averaged in one column
const NSAMP = W * SUB;
const PAD = 3;                 // wavelengths solved beyond each edge for the blur
const KER = [1, 2, 3, 4, 3, 2, 1];   // spectral blur over the wavelengths, 7 taps, a third of a column each
const KSUM = 16;
const N_LOW = 1.45;            // silica
const N_SUB = 1.52;            // glass below the stack
const SPAN = 0.90;             // wavelength span of the panel, in design wavelengths
const IC = 0.85, GAM = 1.2;    // brightness = 1 / (1 + (IC / I)^GAM): half at I = 0.85, a little above the level of a plain transmitted wave
const CAP = 196;               // the strongest channel is held under this
const FLOOR = 0.2, TINT = 0.045;
const EVAN = 0.14, LOG10E = Math.LOG10E;
const CHIRPMAX = 0.16;         // the layers never stray further than this from a quarter wave, by the chirp
const NM = 8;                  // smooth modes of the thickness, cos(pi m u) down the stack
const NJIT = 0.12;             // the same for the index of each layer
const SIG = 0.20;              // spread of the thickness error of each layer

// ---- the ramp from brightness to colour -------------------------------------------------
const STOPS = [
  [0.00, 8, 22, 30],
  [0.15, 14, 44, 56],
  [0.30, 20, 70, 90],
  [0.50, 40, 122, 146],
  [0.68, 96, 186, 200],
  [0.82, 178, 224, 214],
  [0.92, 224, 218, 166],
  [1.00, 240, 234, 204],
];
const NLUT = 256;
const BASE = new Float32Array((NLUT + 1) * 3);
(function fill() {
  for (let i = 0; i <= NLUT; i++) {
    const x = i / NLUT;
    let k = 0;
    while (k < STOPS.length - 2 && x > STOPS[k + 1][0]) k++;
    const a = STOPS[k], b = STOPS[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    for (let c = 0; c < 3; c++) BASE[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u;
  }
})();
const lut = new Float32Array((NLUT + 1) * 3);
let lutHue = -1;
// the base ramp turned about the grey axis (YIQ rotation), then scaled so that its brightest channel is what the base
// ramp's is, times CAP / 240: the strongest channel does not depend on the hue, and none passes CAP
function buildLut(h) {
  lutHue = h;
  const cs = cos(TAU * h), sn = sin(TAU * h);
  for (let i = 0; i <= NLUT; i++) {
    const r = BASE[i * 3], g = BASE[i * 3 + 1], b = BASE[i * 3 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const I = 0.596 * r - 0.274 * g - 0.322 * b;
    const Q = 0.211 * r - 0.523 * g + 0.312 * b;
    const I2 = cs * I - sn * Q, Q2 = sn * I + cs * Q;
    let r2 = max(0, y + 0.956 * I2 + 0.621 * Q2);
    let g2 = max(0, y - 0.272 * I2 - 0.647 * Q2);
    let b2 = max(0, y - 1.106 * I2 + 1.703 * Q2);
    const m = max(r2, g2, b2, 1e-6);
    const s = max(r, g, b) * (CAP / 240) / m;
    lut[i * 3] = r2 * s; lut[i * 3 + 1] = g2 * s; lut[i * 3 + 2] = b2 * s;
  }
}

// ---- noisy oscillators: the slow wander of the stack's parameters ---------------------------------
// Each is a damped oscillator pushed by random kicks, so it swings about its middle with a pace of its own,
// is smooth, and never comes back to the same state, whatever the other oscillators do.
const NO = 16;
const OSC_P = [34, 52, 29, 61, 43, 38, 67, 47, 31, 56, 41, 71, 36, 49, 58, 27];   // seconds a swing takes, about
const ZETA = 0.3;
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.7320508;
function stepOsc(st, dt) {
  const n = max(1, Math.ceil(dt / 0.02));
  const h = dt / n;
  for (let i = 0; i < NO; i++) {
    const w = TAU / OSC_P[i];
    const kick = sqrt(4 * ZETA * w * w * w) * sqrt(h);   // keeps the spread of x at 1
    let x = st.ox[i], v = st.ov[i];
    for (let k = 0; k < n; k++) {
      v += (-w * w * x - 2 * ZETA * w * v) * h + kick * gauss();
      x += v * h;
    }
    st.ox[i] = x; st.ov[i] = v;
  }
}
const bnd = (x) => tanh(x / 1.3);   // a swing held between -1 and 1

// ---- state --------------------------------------------------------------------------------
function initState(kv) {
  const st = {
    t: 0,
    k2: 2, k3: 0, k4: 0.06, hue: 0,
    snap: true,
    // layer data
    n: new Float64Array(L), kx: new Float64Array(L), d: new Float64Array(L), zb: new Float64Array(L + 1),
    r0: new Int32Array(L + 1),
    tint: new Float32Array(H),
    B: new Float32Array(W * H),
    smp: new Float32Array((NSAMP + 2 * PAD) * H),
    col: new Float64Array(H),
    ep: new Float64Array(L * 4), eq: new Float64Array(L * 4),
    ox: new Float64Array(NO), ov: new Float64Array(NO),
    am: new Float64Array(NM),
    // reporting
    dn: 0, chirp: 0, x: 0, p: 3, kH: 0.02, lamC: 1.06,
  };
  st.k2 = cl(isFinite(kv[1]) ? kv[1] : 2, 1.2, 3.0);
  st.k3 = cl(isFinite(kv[2]) ? kv[2] : 0, -1, 1);
  st.k4 = cl(isFinite(kv[3]) ? kv[3] : 0.06, -1, 1);
  st.hue = cl(+kv[0] || 0, 0, 1);
  for (let i = 0; i < NO; i++) { st.ox[i] = cl(0.7 * gauss(), -1.3, 1.3); st.ov[i] = 0.7 * gauss() * TAU / OSC_P[i]; }
  for (let j = 0; j < L; j++) {
    st.ep[j * 4] = TAU / (20 + 70 * Math.random()); st.ep[j * 4 + 1] = TAU * Math.random();
    st.ep[j * 4 + 2] = TAU / (20 + 70 * Math.random()); st.ep[j * 4 + 3] = TAU * Math.random();
    st.eq[j * 4] = TAU / (15 + 60 * Math.random()); st.eq[j * 4 + 1] = TAU * Math.random();
    st.eq[j * 4 + 2] = TAU / (15 + 60 * Math.random()); st.eq[j * 4 + 3] = TAU * Math.random();
  }
  return st;
}

// the Spacer knob as the extra thickness x, in quarter waves: none, thin, half wave at the opening, whole wave at the top
function spacerOf(k) {
  return k <= 0.06 ? (k + 1) / 1.06 : 1 + 2 * (k - 0.06) / 0.94;
}

// how far each oscillator takes its parameter: 0 contrast, 1 ramp, 2 loss, 3 spacer thickness, 4 to 11 the thickness modes,
// 12 spacer place, 13 pan, 14 thickness of every layer, 15 the low index
const AMP = [0.18, 0.026, 0.009, 0.25, 0.025, 0.032, 0.036, 0.048, 0.045, 0.032, 0.04, 0.055, 1.7, 0.028, 0.022, 0.06];

function drive(st) {
  const t = st.t;
  const o = st.ox;
  // index contrast breathes
  const dn = 0.28 * st.k2 * (1 + AMP[0] * bnd(o[0]));
  const nL = N_LOW + AMP[15] * bnd(o[15]);
  const nH = nL + dn;
  // the chirp: the knob, and a lean of its own
  const a1 = 0.1 * st.k3 + AMP[1] * bnd(o[1]);
  const chirp = 2 * a1;
  for (let m = 0; m < NM; m++) st.am[m] = AMP[4 + m] * bnd(o[4 + m]);
  // loss in the high-index layers
  const kH = 0.014 + AMP[2] * bnd(o[2]);
  // the spacer: thickness and place
  const xs = spacerOf(st.k4);
  const x = xs <= 0 ? 0 : max(0, xs * (1 + AMP[3] * bnd(o[3])));
  const p = 3.5 + AMP[12] * bnd(o[12]);
  const lamC = 1.08 + AMP[13] * bnd(o[13]);
  const gs = 1 + AMP[14] * bnd(o[14]);
  st.dn = dn; st.chirp = chirp; st.x = x; st.p = p; st.kH = kH; st.lamC = lamC;

  const { n, kx, d, zb } = st;
  zb[0] = 0;
  for (let j = 0; j < L; j++) {
    const hi = (j & 1) === 0;
    n[j] = (hi ? nH : nL) * (1 + NJIT * 0.7071 * (sin(st.eq[j * 4] * t + st.eq[j * 4 + 1]) + sin(st.eq[j * 4 + 2] * t + st.eq[j * 4 + 3])));
    kx[j] = hi ? kH : 0;
    const u = (j + 0.5) / L;
    let dev = a1 * (2 * u - 1);
    for (let m = 0; m < NM; m++) dev += st.am[m] * cos(PI * (m + 1) * u);
    dev = CHIRPMAX * tanh(dev / CHIRPMAX);
    let s = (1 + dev) * gs;
    if (!hi && x > 0) {
      const wq = 1 - abs((j - 1) / 2 - p);
      if (wq > 0) s *= 1 + x * wq;
    }
    s *= 1 + SIG * 0.7071 * (sin(st.ep[j * 4] * t + st.ep[j * 4 + 1]) + sin(st.ep[j * 4 + 2] * t + st.ep[j * 4 + 3]));
    d[j] = s / (4 * n[j]);
    zb[j + 1] = zb[j] + d[j];
  }
}

// ---- the field ----------------------------------------------------------------------------
function solve(st) {
  const { n, kx, d, zb, col, B, tint, smp } = st;
  const dz = DZ;
  // the rows whose centres fall in each layer, and the share of each row that is high-index
  {
    st.r0[0] = 0;
    for (let j = 1; j < L; j++) st.r0[j] = cl(Math.ceil(zb[j] / dz - 0.5), 0, H);
    st.r0[L] = cl(Math.ceil(zb[L] / dz - 0.5), 0, H);
    let jl = 0;
    for (let r = 0; r < H; r++) {
      const a = r * dz, b = a + dz;
      while (jl < L - 1 && zb[jl + 1] <= a) jl++;
      let cov = 0;
      for (let jj = jl; jj < L && zb[jj] < b; jj++) {
        if ((jj & 1) === 0) cov += min(b, zb[jj + 1]) - max(a, zb[jj]);
      }
      tint[r] = cov / dz;
    }
  }
  const acc = B;
  const lam0 = st.lamC - SPAN / 2, dl = SPAN / NSAMP;
  const nHi = n[0], kHi = kx[0], nLo = n[1];
  for (let s = -PAD; s < NSAMP + PAD; s++) {
    const f = 1 / (lam0 + (s + 0.5) * dl);
    // the rotation one row down, in a high-index and a low-index layer
    const phH = TAU * f * nHi * dz, phHi = TAU * f * kHi * dz;
    const mH = exp(phHi);
    const qHr = mH * cos(phH), qHi = -mH * sin(phH);             // e^{-i delta dz}: the down-row step of the up wave
    const iH = 1 / mH;
    const pHr = iH * cos(phH), pHi = iH * sin(phH);               // its inverse, for the down wave
    const phL = TAU * f * nLo * dz;
    const qLr = cos(phL), qLi = -sin(phL), pLr = qLr, pLi = -qLi;
    let Er = 1, Ei = 0, Hr = N_SUB, Hi = 0;
    for (let j = L - 1; j >= 0; j--) {
      const hi = (j & 1) === 0;
      const Yr = n[j], Yi = kx[j];
      const y2 = Yr * Yr + Yi * Yi;
      // a = (E - H / Y) / 2 is the up wave and b = (E + H / Y) / 2 the down wave, both at the back face of the layer
      const hyr = (Hr * Yr + Hi * Yi) / y2, hyi = (Hi * Yr - Hr * Yi) / y2;
      const ar = (Er - hyr) / 2, ai = (Ei - hyi) / 2, br = (Er + hyr) / 2, bi = (Ei + hyi) / 2;
      // rows inside the layer, first to last: u, the distance back from the front, falls by dz each row
      const ra = st.r0[j], rb = st.r0[j + 1];
      if (rb > ra) {
        const u0 = zb[j + 1] - (ra + 0.5) * dz;
        const dr = TAU * f * Yr * u0, di = TAU * f * Yi * u0;
        const m = exp(-di), im = 1 / m;
        const cs = cos(dr), sn = sin(dr);
        let Aar = m * cs, Aai = m * sn;           // e^{i delta(u)}
        let Abr = im * cs, Abi = -im * sn;        // e^{-i delta(u)}
        const qr = hi ? qHr : qLr, qi = hi ? qHi : qLi, pr = hi ? pHr : pLr, pi = hi ? pHi : pLi;
        for (let r = ra; r < rb; r++) {
          const er = ar * Aar - ai * Aai + br * Abr - bi * Abi;
          const ei = ar * Aai + ai * Aar + br * Abi + bi * Abr;
          col[r] = er * er + ei * ei;
          const t1 = Aar * qr - Aai * qi; Aai = Aar * qi + Aai * qr; Aar = t1;
          const t2 = Abr * pr - Abi * pi; Abi = Abr * pi + Abi * pr; Abr = t2;
        }
      }
      // the field at the front face of the layer
      const dd = TAU * f * Yr * d[j], de = TAU * f * Yi * d[j];
      const m = exp(-de), im = 1 / m;
      const cs = cos(dd), sn = sin(dd);
      const Aar = m * cs, Aai = m * sn, Abr = im * cs, Abi = -im * sn;
      Er = ar * Aar - ai * Aai + br * Abr - bi * Abi;
      Ei = ar * Aai + ai * Aar + br * Abi + bi * Abr;
      const tr = br * Abr - bi * Abi - (ar * Aar - ai * Aai), ti = br * Abi + bi * Abr - (ar * Aai + ai * Aar);
      Hr = Yr * tr - Yi * ti; Hi = Yr * ti + Yi * tr;
    }
    const inr = (Er + Hr) / 2, ini = (Ei + Hi) / 2;
    const inv = 1 / (inr * inr + ini * ini);
    for (let r = st.r0[L]; r < H; r++) col[r] = 1;    // below the stack the wave runs on in the glass, at the strength it was given
    const o = (s + PAD) * H;
    for (let r = 0; r < H; r++) smp[o + r] = col[r] * inv;
  }
  // the blur, and one column from every three samples
  for (let c = 0; c < W; c++) {
    const o = c * H, b = (SUB * c + 1) * H;
    for (let r = 0; r < H; r++) {
      let v = 0;
      for (let k = 0; k < 7; k++) v += KER[k] * smp[b + k * H + r];
      acc[o + r] = v / KSUM;
    }
  }
  // brightness, and under it a faint ramp in the logarithm over seven decades, which is where the evanescent field shows
  for (let i = 0; i < W * H; i++) {
    const I = acc[i] + 1e-9;
    const hill = 1 / (1 + pow(IC / I, GAM));
    let l = (log(I) * LOG10E + 7) / 7;
    l = l < 0 ? 0 : l > 1 ? 1 : l;
    acc[i] = hill + (1 - hill) * EVAN * l;
  }
}

// ---- hooks --------------------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let st = params.st;
  if (!st) st = params.st = initState(kv);
  const d = cl(dt || 0, 0, 0.25);
  const k2 = cl(isFinite(kv[1]) ? kv[1] : 2, 1.2, 3.0);
  const k3 = cl(isFinite(kv[2]) ? kv[2] : 0, -1, 1);
  const k4 = cl(isFinite(kv[3]) ? kv[3] : 0.06, -1, 1);
  const a = st.snap ? 1 : 1 - exp(-d / 0.25);
  st.k2 += (k2 - st.k2) * a; st.k3 += (k3 - st.k3) * a; st.k4 += (k4 - st.k4) * a;
  st.hue = cl(+kv[0] || 0, 0, 1);
  st.t += d;
  if (d > 0) stepOsc(st, d);
  drive(st);
  solve(st);
  st.snap = false;
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (abs(st.hue - lutHue) > 0.002) buildLut(st.hue);
  const B = st.B, tint = st.tint;
  for (let y = 0; y < H; y++) {
    const fl = FLOOR + TINT * (tint[y] - 0.5);
    const k = 1 - fl;
    for (let x = 0; x < W; x++) {
      const e = fl + k * B[x * H + y];
      const j = ((e * NLUT + 0.5) | 0) * 3;
      display.setPixel(x, y, (lut[j] + 0.5) | 0, (lut[j + 1] + 0.5) | 0, (lut[j + 2] + 0.5) | 0);
    }
  }
}
