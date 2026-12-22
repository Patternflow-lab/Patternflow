// ===== Patternflow pattern =====
// Title:   Metameric Pairs
// Family:  metamerism
// Idea:    A belt of colour chips rises through the panel, each chip a left half and a right half that meet at a hard vertical seam, the two halves being different reflectance spectra that give one and the same colour under one particular lamp, so that as a blackbody lamp wanders between 2300 K and 12000 K the seams close and open chip by chip, each at its own matching temperature.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: metamerism in colorimetry: the matching experiments behind Grassmann's laws (1853) and Maxwell's colour box, the metameric black of a spectrum (Schrodinger, 1920; Wyszecki, 1953), the colour-matching functions as the multi-lobe Gaussian fit of Wyman, Sloan and Shirley (2013), Planck's law for the lamp and a Bradford von Kries scaling for the eye, from memory. The chip belt, the matching lamp of each pair and the search for a pair whose seam opens wide are original, pattern round 311
// Round:   311
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Lamp=0..4, Gap=-1..1, Belt=0.04..0.12
//
// Knob 1: Hue. Slides the arc of hues the belt draws from once round the wheel over the range. The arc is 0.82 of the wheel wide, so a stretch of about 65 degrees is always missing, and at 0 that stretch sits on red. The whole arc also creeps one turn in 200 s, and each chip wobbles by 3 to 8 percent of the wheel on a period of 100 to 180 s.
// Knob 2: Lamp. 0 to 4, opening at 2. The colour temperature the lamp wanders around, on a log scale: 2300 K at 0, 5250 K at 2, 12000 K at 4. The wander is half the scale either way, three sines of 52, 33 and 123 s pushed toward their ends, so the lamp dwells warm or cold and crosses the middle in a few seconds. It is folded back at the ends. At 0 the lamp stays between 2300 and 5250 K, at 4 between 5250 and 12000 K, and at 2 it sweeps all of it.
// Knob 3: Gap. -1 to 1, opening at 0. How far apart the two halves of a chip are in spectrum. At -1 they are the same spectrum and no seam ever opens. At -0.5 about a quarter of the chips show a seam of 15 panel code values or more at any moment, at 0 half of them, and at 1 six in ten. Above 0 the difference is already the most the pigments allow, so the knob raises their floor by up to 22 percent and lowers their top by 10, which leaves the difference more room: the seams widen and the chips pale a little.
// Knob 4: Belt. 0.04 to 0.12, opening at 0.06. How fast the chips rise: 50 LED a second times the knob, so 2 LED a second at 0.04, 3 at the opening and 6 at 0.12. The speed breathes by up to a third on two rhythms of 17 and 7 s.
//
// The model. Reflectance is 31 numbers, one every 10 nm from 400 to 700 nm. A chip has a base spectrum of two plateaus, a floor of 0.14 to 0.20 and a top of 0.50 to 0.62, joined by edges 26 to 42 nm wide and put where its hue wants them. Its difference is 3 to 5 random bumps of 14 to 44 nm. The bumps are pushed onto the null space of the 3 by 31 matrix of lamp power times colour-matching function, by Gram-Schmidt, for the chip's own matching lamp, and masked to the wavelengths where the base has room to move. What is left is a metameric black. The left half is the base plus a times it and the right half the base minus a times it, with a the largest value that keeps both inside 0.04 to 0.95, so under the matching lamp the two halves have the same tristimulus values.
// The matching lamp of a chip is a blackbody of 2300 to 2800 K (60 percent of the chips) or of 9500 to 11800 K, never four of a kind in a row. Its difference is searched for: 3 starts of 20 random differences and 100 one-bump nudges of the best, scored by the size of the seam in panel code values under a 4500 K lamp and, at a quarter of the weight, under 11000 K for a warm chip or 2500 K for a cold one. Each score is capped at 60. About one chip in six is a weak one with its difference cut to 0.12 to 0.30, so some seam stays nearly shut whatever the lamp does.
// Each frame, the lamp's power comes from Planck's law at its temperature. The tristimulus values of a half are the sums of power times reflectance times colour-matching function over the 31 samples, divided by the sum for a perfect white. A Bradford von Kries scaling takes the lamp's white 95 percent of the way to D65, the matrix gives linear sRGB, and a colour outside the gamut is pulled toward the grey of its luminance. Chroma is then pushed out by 1.55, the way a lit surface looks richer than its measured values. The two halves share one exposure, set by their mean, so a light hue shows brighter than a dark one. The seam is zero at the matching temperature and grows with the distance from it in mired, a million over the kelvin, so per kelvin it grows faster where the lamp is warm.
// Chips are 12 to 14 LED tall and 56 wide, 3 to 4 LED apart, with the seam 27 to 36 LED from the left edge. The gaps and the margins show the lamp's own white, unadapted, at about 44 of 255, so the lamp is seen to change as well. A slow wave of 2.8 LED, 76 LED long, runs along the belt, so neighbours come closer and part again and no two edges line up twice. A new chip is made below the panel as the last one rises, its hue stepped 0.2 to 0.8 of the wheel from the last. The opening belt is dressed: the lamp starts at 2900 K, and 5 of its 12 chips are matched warm, so 3 or 4 seams are open on the first frame and 2 to 4 are nearly shut.

const W = 64, H = 128, NL = 31;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, tanh, pow } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (v) => v - floor(v);

const TMIN = 2300, TMAX = 12000;
const LNLO = log(TMIN), LNSPAN = log(TMAX) - LNLO;
const CHROMA = 1.55;      // the push of chroma every colour gets before it is shown
const ADAPT = 0.95;       // how far the eye takes the lamp's white toward D65
const LEVEL0 = 0.065, LEVEL1 = 0.31;   // the strongest linear channel of a chip, from LEVEL0 for a dark hue to LEVEL0 + LEVEL1 for a light one
const LAMPK = 1.2;        // the wander is pushed toward its ends: the lamp dwells warm or cold and crosses the middle in a few seconds
const LAMPA = 0.5;        // how far the wander takes the lamp either side of its centre, of the 2300 to 12000 K scale
const HUEDRIFT = 0.005;  // turns of the wheel a second that the whole arc of hues creeps round
const WA = 2.8, WL = 76, WT = 0.35;   // the belt's wave: amplitude and wavelength in LED, and rad a second
const ARC = 0.82;         // the share of the hue wheel the belt draws from
const X0 = 4, X1 = 60;    // the chips run from column 4 to 59
const WASH = 44;          // the strongest channel of the lamp's wash in the gaps and margins, of 255
const NCAND = 20, NNUDGE = 100, NREST = 3;   // random differences tried for a new chip, nudges of the best, and starts
const CAPDE = 60;         // a seam wider than this in panel code values earns no more

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---- colour science -------------------------------------------------------
const LAM = new Float64Array(NL), CX = new Float64Array(NL), CY = new Float64Array(NL), CZ = new Float64Array(NL);
(function () {
  const g = (l, m, s1, s2) => { const t = (l - m) / (l < m ? s1 : s2); return exp(-0.5 * t * t); };
  for (let i = 0; i < NL; i++) {
    const l = 400 + 10 * i;
    LAM[i] = l;
    CX[i] = 1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    CY[i] = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
    CZ[i] = 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8);
  }
})();
const D65 = [0.9505, 1, 1.089];
const MB = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296];
const MBI = [0.9869929, -0.1470543, 0.1599627, 0.4323053, 0.5183603, 0.0492912, -0.0085287, 0.0400428, 0.9684867];
const LW = [0, 0, 0];
for (let k = 0; k < 3; k++) LW[k] = MB[k * 3] * D65[0] + MB[k * 3 + 1] * D65[1] + MB[k * 3 + 2] * D65[2];

// the power of a blackbody of T kelvin at the 31 wavelengths, 1 at its largest
function planck(T, S) {
  let m = 0;
  for (let i = 0; i < NL; i++) {
    const l = LAM[i] * 1e-9;
    const v = 1 / (l * l * l * l * l * (exp(1.4388e-2 / (l * T)) - 1));
    S[i] = v;
    if (v > m) m = v;
  }
  for (let i = 0; i < NL; i++) S[i] /= m;
}
// XYZ of a reflectance under a lamp, a perfect white having Y = 1
function xyzOf(S, R, o) {
  let x = 0, y = 0, z = 0, w = 0;
  for (let i = 0; i < NL; i++) {
    const s = S[i], sr = s * R[i];
    w += s * CY[i]; x += sr * CX[i]; y += sr * CY[i]; z += sr * CZ[i];
  }
  o[0] = x / w; o[1] = y / w; o[2] = z / w;
}
function whiteOf(S, o) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < NL; i++) { x += S[i] * CX[i]; y += S[i] * CY[i]; z += S[i] * CZ[i]; }
  o[0] = x / y; o[1] = 1; o[2] = z / y;
}
// the von Kries gains, in Bradford cone space, that take the lamp's white a share d of the way to D65
function gainsOf(Wl, d, g) {
  for (let k = 0; k < 3; k++) {
    const lc = MB[k * 3] * Wl[0] + MB[k * 3 + 1] * Wl[1] + MB[k * 3 + 2] * Wl[2];
    g[k] = d * (LW[k] / lc) + (1 - d);
  }
}
function adapt(xyz, g, o) {
  const a0 = g[0] * (MB[0] * xyz[0] + MB[1] * xyz[1] + MB[2] * xyz[2]);
  const a1 = g[1] * (MB[3] * xyz[0] + MB[4] * xyz[1] + MB[5] * xyz[2]);
  const a2 = g[2] * (MB[6] * xyz[0] + MB[7] * xyz[1] + MB[8] * xyz[2]);
  o[0] = MBI[0] * a0 + MBI[1] * a1 + MBI[2] * a2;
  o[1] = MBI[3] * a0 + MBI[4] * a1 + MBI[5] * a2;
  o[2] = MBI[6] * a0 + MBI[7] * a1 + MBI[8] * a2;
}
const OETF = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1 / 2.4) - 0.055);
// linear sRGB of an XYZ into out[0..2], an out-of-gamut colour pulled toward its grey of the same luminance
function linRGB(xyz, out) {
  let r = 3.2406 * xyz[0] - 1.5372 * xyz[1] - 0.4986 * xyz[2];
  let g = -0.9689 * xyz[0] + 1.8758 * xyz[1] + 0.0415 * xyz[2];
  let b = 0.0557 * xyz[0] - 0.204 * xyz[1] + 1.057 * xyz[2];
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const lo = min(r, g, b);
  if (lo < 0 && y > 1e-6) { const t = y / (y - lo); r = y + (r - y) * t; g = y + (g - y) * t; b = y + (b - y) * t; }
  out[0] = max(0, r); out[1] = max(0, g); out[2] = max(0, b);
}
// the chroma of a colour pushed out from its grey by CHROMA, the way a lit surface looks richer than its measured values
function richer(c) {
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  c[0] = max(0, y + (c[0] - y) * CHROMA); c[1] = max(0, y + (c[1] - y) * CHROMA); c[2] = max(0, y + (c[2] - y) * CHROMA);
}
function encode(c, e, out, at) {
  let r = c[0] * e, g = c[1] * e, b = c[2] * e;
  const hi = max(r, g, b);
  if (hi > 1) { r /= hi; g /= hi; b /= hi; }
  out[at] = OETF(r) * 255;
  out[at + 1] = OETF(g) * 255;
  out[at + 2] = OETF(b) * 255;
}
// the two halves of a chip as the panel shows them, 0..255 as floats, under a lamp of power S and von Kries gains g.
// Both halves take one exposure, set by the mean of the two, so a light hue is shown brighter than a dark one.
const xP = [0, 0, 0], xQ = [0, 0, 0], lA = [0, 0, 0], lB = [0, 0, 0];
function rgbPair(S, g, rl, rr, oA, oB, lv) {
  xyzOf(S, rl, xP); adapt(xP, g, xQ); linRGB(xQ, lA); richer(lA);
  xyzOf(S, rr, xP); adapt(xP, g, xQ); linRGB(xQ, lB); richer(lB);
  const mr = 0.5 * (lA[0] + lB[0]), mg = 0.5 * (lA[1] + lB[1]), mb = 0.5 * (lA[2] + lB[2]);
  const mm = max(mr, mg, mb, 1e-4), q = (0.2126 * mr + 0.7152 * mg + 0.0722 * mb) / mm;
  // red and orange lose their colour to brown when dark, so they are lifted by up to half
  const warm = cl(((mr - mg) / mm) * (1 - mb / mm), 0, 1);
  const e = (LEVEL0 + LEVEL1 * q) * (1 + 0.5 * warm) / mm * lv;
  encode(lA, e, oA, 0);
  encode(lB, e, oB, 0);
}

// ---- the base spectrum of a chip, by hue ------------------------------------
// each row: hue position, then the edges of two plateaus in nm (the second is off the end of the range when not wanted)
const ANC = [
  [0.00, 596, 900, 950, 960],   // red
  [0.10, 575, 900, 950, 960],   // orange
  [0.20, 540, 900, 950, 960],   // yellow
  [0.30, 508, 600, 950, 960],   // lime
  [0.40, 488, 568, 950, 960],   // green
  [0.50, 440, 535, 950, 960],   // teal
  [0.60, 300, 515, 950, 960],   // azure
  [0.70, 300, 480, 950, 960],   // blue
  [0.80, 300, 460, 650, 900],   // violet
  [0.90, 300, 490, 590, 900],   // magenta
  [1.00, 300, 300, 596, 900],   // the short plateau has shrunk away: red again
];
const EDG = [0, 0, 0, 0];
function baseSpec(u, lo, hi, w, R) {
  u = frac(u);
  let k = 0;
  while (k < ANC.length - 2 && u > ANC[k + 1][0]) k++;
  const a = ANC[k], b = ANC[k + 1], f = (u - a[0]) / (b[0] - a[0]);
  for (let j = 0; j < 4; j++) EDG[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * f;
  for (let i = 0; i < NL; i++) {
    const l = LAM[i];
    const p1 = sstep(EDG[0] - w, EDG[0] + w, l) * (1 - sstep(EDG[1] - w, EDG[1] + w, l));
    const p2 = sstep(EDG[2] - w, EDG[2] + w, l) * (1 - sstep(EDG[3] - w, EDG[3] + w, l));
    R[i] = lo + (hi - lo) * min(1, p1 + p2);
  }
}
// the metameric black of a chip for its matching lamp, written into out and scaled to a largest value of 1:
// bumps v pushed onto the null space of lamp power x colour-matching function x rho, so that rho * v changes no
// tristimulus value under that lamp; rho is 0 where the base is too near 0.04 or 0.95 to move and 1 where it is free.
// Returns the largest a that keeps base +- a * out inside 0.04 .. 0.95, at most 1.
const RHO = new Float64Array(NL);
const QQ = [new Float64Array(NL), new Float64Array(NL), new Float64Array(NL)];
const CMF = [CX, CY, CZ];
function deltaOf(P, base, out) {
  for (let i = 0; i < NL; i++) RHO[i] = sstep(0, 0.3, min(base[i] - 0.04, 0.95 - base[i]));
  for (let k = 0; k < 3; k++) {
    const q = QQ[k], c = CMF[k];
    for (let j = 0; j < NL; j++) q[j] = P.S[j] * c[j] * RHO[j];
    for (let a = 0; a < k; a++) {
      let d = 0;
      for (let j = 0; j < NL; j++) d += q[j] * QQ[a][j];
      for (let j = 0; j < NL; j++) q[j] -= d * QQ[a][j];
    }
    let nn = 0;
    for (let j = 0; j < NL; j++) nn += q[j] * q[j];
    nn = sqrt(nn);
    const inv = nn > 1e-5 ? 1 / nn : 0;
    for (let j = 0; j < NL; j++) q[j] *= inv;
  }
  for (let j = 0; j < NL; j++) out[j] = P.v[j];
  for (let k = 0; k < 3; k++) {
    let s = 0;
    for (let j = 0; j < NL; j++) s += out[j] * QQ[k][j];
    for (let j = 0; j < NL; j++) out[j] -= s * QQ[k][j];
  }
  let mx = 0;
  for (let j = 0; j < NL; j++) { out[j] *= RHO[j]; mx = max(mx, abs(out[j])); }
  if (mx < 1e-6) { out.fill(0); return 0; }
  let a = 1e9;
  for (let j = 0; j < NL; j++) {
    out[j] /= mx;
    const v = abs(out[j]);
    if (v > 1e-9) a = min(a, max(0, min(base[j] - 0.04, 0.95 - base[j])) / v);
  }
  return min(1, a);
}

// a wider difference needs pigments with room to move: the floor of a base spectrum rises and its top falls as Gap goes up
const pLo = (k) => exp(0.2 * k);
const pHi = (k) => exp(-0.5 * min(k, 0) - 0.1 * max(k, 0));

// the first belt: 1 for a chip matched to a warm lamp, 0 for a cold one. The lamp starts warm, so the cold ones open wide and the warm ones are the shut seams.
const OPEN = [0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1];

// ---- state ------------------------------------------------------------------
const bC = new Float64Array(NL), dC = new Float64Array(NL), rL = new Float64Array(NL), rR = new Float64Array(NL);
const cA = [0, 0, 0], cB = [0, 0, 0];
const bV = new Float64Array(NL), rV = new Float64Array(NL), pA = new Float64Array(NL), pB = new Float64Array(NL), qA = [0, 0, 0], qB = [0, 0, 0];

export function setup(params) {
  const st = {
    init: false, time: 0, rs: 0x9e3779b1,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    pairs: [], since: 0, hu: 0.3, run: 0, lastWarm: false,
    S: new Float64Array(NL),
    base: new Float64Array(NL), rl: new Float64Array(NL), rr: new Float64Array(NL),
    wash: [0, 0, 0],
    rowP: new Int16Array(H), rowC: new Float32Array(H),
  };
  params.st = st;
}

// one smooth random bump, 14 to 44 nm wide, added to v
function bump(st, v, amp) {
  const cen = 405 + rnd(st) * 300, wd = 14 + rnd(st) * 30, sg = rnd(st) < 0.5 ? -1 : 1, hh = amp * (0.4 + 0.6 * rnd(st));
  for (let j = 0; j < NL; j++) { const t = (LAM[j] - cen) / wd; v[j] += sg * hh * exp(-0.5 * t * t); }
}

// a fresh chip with its top edge at y
function makePair(st, y, force) {
  const P = {
    y, h: 12 + floor(rnd(st) * 2.4), gap: 3 + floor(rnd(st) * 2),
    hueRel: 0,
    lo: 0.14 + 0.06 * rnd(st), hi: 0.5 + 0.12 * rnd(st), w: 13 + 8 * rnd(st),
    flip: rnd(st) < 0.5, seam: 32 + floor((rnd(st) - 0.5) * 9),
    m: 1, lv: 0.68 + 0.64 * rnd(st), pu: 0.9 + 0.25 * rnd(st), gr: rnd(st) - 0.5, dr: 0.03 + 0.05 * rnd(st), ph: 6.283 * rnd(st), om: 0.035 + 0.03 * rnd(st), c: new Float64Array(6), ya: y, yb: y, v: new Float64Array(NL), S: new Float64Array(NL), tref: 5000,
  };
  // each chip's hue steps on from the last by 0.2 to 0.8 of the wheel, so neighbours differ and the order never settles into a cycle
  st.hu = frac(st.hu + 0.2 + 0.6 * rnd(st));
  P.hueRel = (st.hu - 0.5) * ARC;
  // two clusters of matching lamps, half warm (2300 to 2800 K) and half cold (9500 to 11800 K), never four of one in a row
  const warm = force !== undefined ? force === 1 : st.run >= 3 ? !st.lastWarm : rnd(st) < 0.6;
  st.run = warm === st.lastWarm ? st.run + 1 : 1;
  st.lastWarm = warm;
  const mired = warm ? 357 + 78 * rnd(st) : 85 + 20 * rnd(st);
  P.tref = 1e6 / mired;
  // about one chip in six has a weak difference, never two in a row
  st.since++;
  if (st.since >= 4 && (st.since >= 6 || rnd(st) < 0.4)) { P.m = 0.12 + 0.18 * rnd(st); st.since = 0; }
  else P.m = 0.9 + 0.1 * rnd(st);
  P.h = P.h | 0;
  planck(P.tref, P.S);
  // the two lamps its seam is tried under: a lamp of 5300 K, where the wander spends most of its time, and the far end on the other side of it
  const wv = [0, 0, 0];
  planck(4500, pA); whiteOf(pA, wv); gainsOf(wv, ADAPT, qA);
  planck(mired > 190 ? 11000 : 2500, pB); whiteOf(pB, wv); gainsOf(wv, ADAPT, qB);
  baseSpec(st.ks[0] + 0.5 + P.hueRel, P.lo * P.pu * pLo(st.ks[2]), P.hi * pHi(st.ks[2]), P.w, bC);
  // three starts, each a few random differences and then the best of them nudged by one bump at a time while its seam widens
  let best = -1;
  for (let r = 0; r < NREST; r++) {
    let rb = -1;
    for (let c = 0; c < NCAND + NNUDGE; c++) {
      if (c < NCAND) {
        P.v.fill(0);
        const nb = 3 + floor(rnd(st) * 3);
        for (let b = 0; b < nb; b++) bump(st, P.v, 1);
      } else {
        P.v.set(rV);
        bump(st, P.v, 0.35);
      }
      const a = deltaOf(P, bC, dC);
      if (a <= 0) continue;
      for (let j = 0; j < NL; j++) { rL[j] = bC[j] + a * dC[j]; rR[j] = bC[j] - a * dC[j]; }
      let sc = 0;
      for (let s = 0; s < 2; s++) {
        rgbPair(s ? pB : pA, s ? qB : qA, rL, rR, cA, cB, 1);
        sc += (s ? 0.25 : 1) * min(CAPDE, sqrt((cA[0] - cB[0]) ** 2 + (cA[1] - cB[1]) ** 2 + (cA[2] - cB[2]) ** 2));
      }
      if (sc > rb) { rb = sc; rV.set(P.v); }
    }
    if (rb > best) { best = rb; bV.set(rV); }
  }
  P.v.set(bV);
  return P;
}

// the belt: new chips are made below the panel as the last one rises
function feed(st) {
  const ps = st.pairs;
  for (;;) {
    let bottom = -4;
    for (let i = 0; i < ps.length; i++) bottom = max(bottom, ps[i].y + ps[i].h);
    const gap = ps.length ? ps[ps.length - 1].gap : 3;
    const top = bottom + gap;
    if (top > H + 6) break;
    ps.push(makePair(st, top));
  }
}

// the lamp's place on its scale, 0 at 2300 K and 1 at 12000 K
function lampX(st, f) {
  const t = st.time;
  const w = 0.5 * sin(0.12 * t - 1.3) + 0.3 * sin(0.19 * t + 0.3) + 0.2 * sin(0.051 * t - 1.0);
  const x = f + LAMPA * tanh(LAMPK * w) / tanh(LAMPK), m = x - 2 * floor(x / 2);
  return m > 1 ? 2 - m : m;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0.04, 0.12)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    st.time = 0;
    // the opening belt: chips from just above the top edge down past the bottom
    st.pairs.length = 0;
    let y = -7;
    for (let i = 0; i < 12 && y < H + 6; i++) {
      const P = makePair(st, y, OPEN[i]);
      st.pairs.push(P);
      y += P.h + P.gap;
    }
    st.rs = (st.rs ^ ((Math.random() * 4294967296) >>> 0)) >>> 0;
  }
  const a = 1 - exp(-d / 0.25);
  for (let i = 0; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.time += d;
  const t = st.time;
  const sp = 50 * st.ks[3] * (1 + 0.2 * sin(0.37 * t + 0.8) + 0.12 * sin(0.91 * t + 2.1));
  const ps = st.pairs;
  for (let i = 0; i < ps.length; i++) ps[i].y -= sp * d;
  while (ps.length && ps[0].y + ps[0].h < -2) ps.shift();
  feed(st);
}

// ---- drawing ----------------------------------------------------------------
const colA = [0, 0, 0], colB = [0, 0, 0], gt = [0, 0, 0], wt = [0, 0, 0];

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const ks = st.ks;
  const x = lampX(st, ks[1] / 4);
  const T = exp(LNLO + LNSPAN * x);
  const S = st.S;
  planck(T, S);
  whiteOf(S, wt);
  gainsOf(wt, ADAPT, gt);
  // the lamp's own colour, unadapted, as the wash in the gaps
  {
    const r = 3.2406 * wt[0] - 1.5372 * wt[1] - 0.4986 * wt[2];
    const g = -0.9689 * wt[0] + 1.8758 * wt[1] + 0.0415 * wt[2];
    const b = 0.0557 * wt[0] - 0.204 * wt[1] + 1.057 * wt[2];
    const hi = max(r, g, b);
    st.wash[0] = (pow(max(0, r / hi), 0.8) * WASH) | 0;
    st.wash[1] = (pow(max(0, g / hi), 0.8) * WASH) | 0;
    st.wash[2] = (pow(max(0, b / hi), 0.8) * WASH) | 0;
  }
  const strength = ks[2] >= 0 ? 1 : pow(1 + ks[2], 0.8);
  const ps = st.pairs, base = st.base, rl = st.rl, rr = st.rr;
  st.rowP.fill(-1);
  for (let p = 0; p < ps.length; p++) {
    const P = ps[p];
    // the belt is not rigid: a slow wave of 2.8 LED runs along it, so the chips come a little closer and part again as they rise
    P.ya = P.y + WA * sin(6.2832 * P.y / WL - WT * st.time);
    P.yb = P.y + P.h + WA * sin(6.2832 * (P.y + P.h) / WL - WT * st.time);
    if (P.ya > H || P.yb < 0) continue;
    // its two spectra
    baseSpec(ks[0] + 0.5 + HUEDRIFT * st.time + P.hueRel + P.dr * sin(P.om * st.time + P.ph), P.lo * P.pu * pLo(ks[2]), P.hi * pHi(ks[2]), P.w, base);
    const a = deltaOf(P, base, dC) * strength * P.m;
    for (let i = 0; i < NL; i++) { rl[i] = base[i] + a * dC[i]; rr[i] = base[i] - a * dC[i]; }
    rgbPair(S, gt, rl, rr, colA, colB, P.lv);
    const c0 = P.flip ? colB : colA, c1 = P.flip ? colA : colB;
    for (let i = 0; i < 3; i++) { P.c[i] = c0[i]; P.c[i + 3] = c1[i]; }
    const r0 = max(0, floor(P.ya)), r1 = min(H - 1, ceil(P.yb) - 1);
    for (let y = r0; y <= r1; y++) {
      const cov = min(y + 1, P.yb) - max(y, P.ya);
      if (cov > 0) { st.rowP[y] = p; st.rowC[y] = min(1, cov); }
    }
  }
  const wr = st.wash[0], wg = st.wash[1], wb = st.wash[2];
  for (let y = 0; y < H; y++) {
    const p = st.rowP[y];
    if (p < 0) {
      for (let xx = 0; xx < W; xx++) display.setPixel(xx, y, wr, wg, wb);
      continue;
    }
    const P = ps[p], c = P.c, cv = st.rowC[y], ic = 1 - cv;
    // a faint ramp down the chip, as if the lamp stood a little above or below it
    const sh = 1 + P.gr * cl((y + 0.5 - P.ya) / (P.yb - P.ya) - 0.5, -0.5, 0.5);
    for (let xx = 0; xx < W; xx++) {
      if (xx < X0 || xx >= X1) { display.setPixel(xx, y, wr, wg, wb); continue; }
      const o = xx < P.seam ? 0 : 3;
      display.setPixel(xx, y,
        min(255, (c[o] * sh * cv + wr * ic + 0.5) | 0), min(255, (c[o + 1] * sh * cv + wg * ic + 0.5) | 0), min(255, (c[o + 2] * sh * cv + wb * ic + 0.5) | 0));
    }
  }
}
