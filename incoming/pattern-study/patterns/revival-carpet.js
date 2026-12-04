// ===== Patternflow pattern =====
// Title:   Revival Carpet
// Family:  jaynescummings
// Idea:    One excited atom coupled to a coherent light field gives an inversion that collapses within a Rabi period and revives at 2 pi sqrt(n) over g, drawn as one carpet with the mean photon number across the panel and time down it, so a wedge of collapse and curved revival stems bend between thin Rabi stripes of lime and violet while the window slides on into the later, overlapping and fractional revivals, until the atom is excited anew and a fresh carpet is drawn from its first collapse.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Jaynes-Cummings model of one two-level atom in one quantised field mode (E. T. Jaynes and F. W. Cummings 1963), the collapse of its Rabi oscillation (F. W. Cummings 1965), its periodic revival (J. H. Eberly, N. B. Narozhny and J. J. Sanchez-Mondragon 1980) and the first sighting of one in a one-atom maser (G. Rempe, H. Walther and N. Klein 1987), the Poisson photon number law of a coherent state (R. J. Glauber 1963), all from memory; simplified: the exact sum over photon numbers with no cavity loss and no atomic decay, the mean photon number runs across the panel on a slowly rippling scale, time is in units of 1/g, and the shimmer of light over the carpet is the pattern's own
// Round:   326
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.5..4, Photons=-1..1, Detuning=0..1.6
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the palette round the colour wheel with its brightness kept; at 0 the inversion +1 is lime-white, -1 a deep violet and 0 a dark slate.
// Knob 2: Speed. 0.5 to 4, opening at 2. How fast the window of time slides down the carpet, from 3.2 LED a second at 0.5 to 8.8 at 4, so the stripes climb the panel and the revival stems pass through; the atom is excited anew every 56 to 97 seconds at the opening, every 98 to 169 at 0.5 and every 35 to 62 at 4.
// Knob 3: Photons. -1 to 1, opening at 0. How far the mean photon number runs across the panel, from 7 at the right edge at -1 to 9 at the opening and 16 at 1; the more photons, the later and the more crowded the revivals and the wider the quiet wedge of the collapse.
// Knob 4: Detuning. 0 to 1.6, opening at 0.06. The atom's detuning from the field in units of g: at 0 the Rabi oscillation swings the inversion fully from +1 to -1, and turning it up makes the stripes faster and shallower and lifts the baseline towards +1 on the low photon side, where the atom stays mostly excited; the detuning also swells by up to 0.6 on its own every 83 seconds.
//
// The model. An atom in its excited state meets a coherent field of mean photon number nbar, so the
// photon number n is Poisson, P_n = nbar^n e^(-nbar) / n!. The atom flips at the Rabi frequency
// Omega_n = sqrt(Delta^2 + 4 g^2 (n + 1)) of its own photon number, and the inversion is
//   W(nbar, t) = sum_n P_n [ Delta^2 / Omega_n^2 + (4 g^2 (n + 1) / Omega_n^2) cos(Omega_n t) ].
// Resonant, every term is cos(2 g t sqrt(n + 1)): the frequencies spread by about g over the Poisson
// width, so the sum collapses in about 1 / g whatever nbar is, and since sqrt(n + 1) is nearly linear
// in n the terms fall back in step at t_R = 2 pi sqrt(nbar) / g, after 2 nbar Rabi cycles, the revival.
// Its curvature spreads each revival wider than the last until they overlap, and between them the
// fractional revivals leave the forks and feathers the carpet is made of.
// The panel: x is nbar, from about 0.35 at the left edge (a few to 3 as it wanders) to the Photons
// value at the right, on a scale that swells and thins slowly from place to place; y is time, 0.14 / g
// per LED row, so a Rabi cycle is about 7 rows at the right edge and a vacuum cycle at the left 19.
// Lines of equal time lean up to the right by 0.35 row a column. The window of time slides down the
// carpet. It starts just above t = 0, where the atom was prepared (W = 1 on the whole line); the phase
// of every photon number is carried folded into 0..2 pi and advanced by Omega_n each frame, so a long
// run keeps full precision, and each row is that phase rotated by Omega_n times the row's time. The
// sum over n is done for every LED, 20 to 40 terms each, with the cosines laid down once per row.
// When the t = 0 line has climbed 150 to 380 rows above the top edge the atom is excited anew: a second carpet, with its
// own t = 0 line, rises from the bottom edge, and above that line the first fades into the quiet
// mirror image the new carpet has at negative time (the inversion is even in t), so the line is a
// bright band with a collapse on either side and a new set of revivals opening below.
// The shimmer: thirty slow plane waves of 28 to 110 LED and 9 to 45 s, summed, warm and brighten the
// palette where they crest and cool and dim it in the troughs. The Photons range, the detuning and
// the scale of nbar breathe slowly on periods that do not divide each other (67, 109, 83, 151, 89 s).

const W = 64, H = 128;
const { floor, abs, exp, sqrt, sin, cos, min, max, pow, PI, ceil } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (v) => {
  const t = v < 0 ? 0 : v > 1 ? 1 : v;
  return t * t * (3 - 2 * t);
};
const rnd = () => Math.random();
const OPEN = [0, 2, 0, 0.06];

const NN = 48; // photon numbers kept, 0 to 47
const NLO = 0.35; // mean photon number at the left edge when it does not wander
const ROWDU = 0.14; // time per LED row, in 1/g
const SS = 4; // table rows per LED row
const SHEAR = 0.35; // rows of time per column across the panel
const PAD = 14; // table rows (LED) past the panel on each side, for the shear
const FADE0 = 4, FADE1 = 30; // rows above a new t = 0 line where the first carpet is fully gone, and fully there

// ---- colour ------------------------------------------------------------------------------
// Hue turns the palette round the wheel with its luma kept (a rotation in YIQ).
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = 0.299 + 0.956 * ri0 + 0.621 * rq0; m01 = 0.587 + 0.956 * ri1 + 0.621 * rq1; m02 = 0.114 + 0.956 * ri2 + 0.621 * rq2;
  m10 = 0.299 - 0.272 * ri0 - 0.647 * rq0; m11 = 0.587 - 0.272 * ri1 - 0.647 * rq1; m12 = 0.114 - 0.272 * ri2 - 0.647 * rq2;
  m20 = 0.299 - 1.106 * ri0 + 1.703 * rq0; m21 = 0.587 - 1.106 * ri1 + 1.703 * rq1; m22 = 0.114 - 1.106 * ri2 + 1.703 * rq2;
}
// stops from -1 to +1: deep violet, violet, dark slate, lime, lime-white
const STOPS = [
  [-1.0, [100, 34, 186]],
  [-0.45, [74, 42, 138]],
  [0.0, [46, 56, 90]],
  [0.5, [112, 184, 64]],
  [1.0, [200, 232, 192]],
];
const LUTN = 1024;
const LR = new Float32Array(LUTN), LG = new Float32Array(LUTN), LB = new Float32Array(LUTN);
let lutDone = false;
function buildLut() {
  for (let k = 0; k < LUTN; k++) {
    const w = -1.04 + (2.08 * k) / (LUTN - 1);
    // small values are stretched so that the faint ripples of a collapse still show
    const v = cl(w, -1, 1);
    const sh = v < 0 ? -pow(-v, 0.55) : pow(v, 0.55);
    let j = 0;
    while (j < STOPS.length - 2 && sh > STOPS[j + 1][0]) j++;
    const a = STOPS[j], b = STOPS[j + 1];
    const f = cl((sh - a[0]) / (b[0] - a[0]), 0, 1);
    LR[k] = a[1][0] + (b[1][0] - a[1][0]) * f;
    LG[k] = a[1][1] + (b[1][1] - a[1][1]) * f;
    LB[k] = a[1][2] + (b[1][2] - a[1][2]) * f;
  }
  lutDone = true;
}
// the palette is turned by Hue, and a slow shimmer that differs from place to place warms and
// brightens it in one place and cools and dims it in another: HB steps of the shimmer field
const HB = 40, FS = 2.4, HAMP = 0.035, GAMP = 0.28;
const RM = new Float32Array(HB * 9);
function buildRot(h) {
  for (let b = 0; b < HB; b++) {
    const f = -FS + (2 * FS * b) / (HB - 1), g = max(0.66, 1 + GAMP * f);
    setHue(h + HAMP * f);
    RM.set([m00 * g, m01 * g, m02 * g, m10 * g, m11 * g, m12 * g, m20 * g, m21 * g, m22 * g], b * 9);
  }
}

// the shimmer: NWV plane waves, each with a wavelength of 28 to 110 LED, its own heading and a
// period of 9 to 45 s, summed to a field of unit spread on a grid every 4 LED
const NWV = 30;
function shimmerWaves() {
  const a = [];
  for (let k = 0; k < NWV; k++) {
    const lam = 28 * pow(110 / 28, rnd()), dir = TAU * rnd(), per = 9 * pow(5, rnd());
    a.push({ kx: (cos(dir) * TAU) / lam, ky: (sin(dir) * TAU) / lam, om: (rnd() < 0.5 ? -1 : 1) * (TAU / per), ph: TAU * rnd() });
  }
  return a;
}
const GX = 17, GY = 33, HG = new Float32Array(GX * GY);
function shimmer(st) {
  const wv = st.wv, t = st.t, nrm = 1 / sqrt(NWV / 2);
  for (let j = 0; j < GY; j++)
    for (let i = 0; i < GX; i++) {
      const x = i * 4, y = j * 4;
      let f = 0;
      for (let k = 0; k < NWV; k++) f += cos(wv[k].kx * x + wv[k].ky * y + wv[k].om * t + wv[k].ph);
      HG[j * GX + i] = f * nrm;
    }
}

// ---- the carpet ---------------------------------------------------------------------------
function knobs(kv) {
  return {
    hue: (((+kv[0] || 0) % 1) + 1) % 1,
    spd: cl(+kv[1] || 0, 0.5, 4),
    pho: cl(+kv[2] || 0, -1, 1),
    det: cl(+kv[3] || 0, 0, 1.6),
  };
}

const P = new Float32Array(W * NN); // Poisson weights per column
const N0 = new Int32Array(W), N1 = new Int32Array(W);
const OM = new Float64Array(NN), AA = new Float64Array(NN), BB = new Float64Array(NN);
const TB = (H + 2 * PAD) * SS + 1; // table rows
const CT = [new Float32Array(TB * NN), new Float32Array(TB * NN)];
const FX = new Float32Array(W);

// the slow breathing of what the picture is built from
function rates(st, kn) {
  const t = st.t, ph = st.ph;
  st.nhi = 9 * pow(kn.pho < 0 ? 1.3 : 1.8, kn.pho) * (1 + 0.16 * sin((TAU * t) / 67 + ph[0]) + 0.1 * sin((TAU * t) / 109 + ph[1]));
  st.nlo = NLO + 1.3 * (1 + sin((TAU * t) / 151 + ph[3])) * (0.6 + 0.4 * sin((TAU * t) / 89 + ph[4]));
  const det = kn.det + 0.3 * (1 + sin((TAU * t) / 83 + ph[2]));
  const d2 = det * det;
  for (let n = 0; n < NN; n++) {
    const o2 = d2 + 4 * (n + 1);
    OM[n] = sqrt(o2);
    AA[n] = (4 * (n + 1)) / o2;
    BB[n] = d2 / o2;
  }
}

// the mean photon number does not run quite evenly across the panel: its density along x
// swells and thins in four slow waves that each keep their own period
const WV = [[1, 19], [1.7, 29], [2.6, 41], [3.9, 23]];
function poisson(st) {
  let s = 0;
  for (let x = 0; x < W; x++) {
    let w = 0;
    for (let k = 0; k < 4; k++) w += 0.32 * sin((TAU * WV[k][0] * x) / W + (TAU * st.t) / WV[k][1] + st.ph[5 + k]);
    FX[x] = s;
    s += exp(w);
  }
  const nlo = st.nlo, span = ((st.nhi - nlo) * (W / (W - 1))) / (FX[W - 1] + 1);
  for (let x = 0; x < W; x++) {
    const nb = nlo + span * FX[x];
    const row = x * NN;
    let p = exp(-nb);
    for (let n = 0; n < NN; n++) {
      if (n > 0) p *= nb / n;
      P[row + n] = p;
    }
    const sd = 4.6 * sqrt(nb);
    N0[x] = max(0, floor(nb - sd - 1));
    N1[x] = min(NN - 1, ceil(nb + sd + 3));
  }
}

// the cosine of every photon number's phase at every table row, row r being LED row
// r / SS - PAD, the layer's phase th[n] being that of the middle row (64)
function table(L, T) {
  const th = L.th;
  for (let n = 0; n < NN; n++) {
    const dph = (OM[n] * ROWDU) / SS;
    const ph0 = th[n] + OM[n] * ROWDU * (-PAD - 64);
    let c = cos(ph0), s = sin(ph0);
    const cd = cos(dph), sd = sin(dph), a = AA[n], b = BB[n];
    for (let r = 0; r < TB; r++) {
      T[r * NN + n] = a * c + b;
      const c2 = c * cd - s * sd;
      s = s * cd + c * sd;
      c = c2;
    }
  }
}
function newLayer(ys) {
  const th = new Float64Array(NN);
  const tc = (64 - ys) * ROWDU;
  for (let n = 0; n < NN; n++) {
    let p = (OM[n] * tc) % TAU;
    if (p < 0) p += TAU;
    th[n] = p;
  }
  return { th, ys };
}

function initState(kn) {
  const st = {
    t: 0,
    ph: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0].map(() => TAU * rnd()),
    hue: -1,
    nhi: 9,
    nlo: NLO,
    wv: shimmerWaves(),
    ly: [],
    gap: 150 + 230 * rnd(),
  };
  rates(st, kn);
  st.ly.push(newLayer(2 / ROWDU)); // the window opens 2 / g above t = 0
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || OPEN;
  const kn = knobs(kv);
  if (!params.st) params.st = initState(kn);
  const st = params.st;
  st.kn = kn;
  if (abs(kn.hue - st.hue) > 0.001) {
    buildRot(kn.hue);
    st.hue = kn.hue;
  }
  const d = cl(dt || 0, 0, 0.1);
  if (d > 0) {
    st.t += d;
    rates(st, kn);
    const rows = 2.4 + 1.6 * kn.spd; // LED rows a second
    const v = rows * ROWDU; // time a second, in 1/g
    for (const L of st.ly) {
      L.ys -= rows * d;
      for (let n = 0; n < NN; n++) {
        let p = L.th[n] + OM[n] * v * d;
        p -= TAU * floor(p / TAU);
        L.th[n] = p;
      }
    }
    // when the window has run on far enough, the atom is excited anew
    const last = st.ly[st.ly.length - 1];
    if (st.ly.length < 2 && last.ys < -st.gap) {
      st.ly.push(newLayer(H + 34));
      st.gap = 150 + 230 * rnd();
    }
    if (st.ly.length > 1 && st.ly[1].ys < -FADE0 - 16) st.ly.shift();
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  if (!lutDone) buildLut();
  if (st.hue < 0) {
    buildRot(0);
    st.hue = 0;
  }
  rates(st, st.kn || knobs(OPEN));
  poisson(st);
  shimmer(st);
  const two = st.ly.length > 1;
  table(st.ly[0], CT[0]);
  if (two) table(st.ly[1], CT[1]);
  const ysn = two ? st.ly[1].ys : 0;
  const k = (LUTN - 1) / 2.08, hs = (HB - 1) / (2 * FS);
  const A = CT[0], B = CT[1];
  for (let y = 0; y < H; y++) {
    const gy = y / 4, j0 = gy | 0, fy = gy - j0, j1 = min(GY - 1, j0 + 1);
    for (let x = 0; x < W; x++) {
      const gx = x / 4, i0 = gx | 0, fx = gx - i0, i1 = min(GX - 1, i0 + 1);
      const h = (HG[j0 * GX + i0] * (1 - fx) + HG[j0 * GX + i1] * fx) * (1 - fy) + (HG[j1 * GX + i0] * (1 - fx) + HG[j1 * GX + i1] * fx) * fy;
      const px = x * NN, n0 = N0[x], n1 = N1[x];
      const yp = y + 0.5 + SHEAR * (x - (W - 1) / 2);
      const r = (((yp + PAD) * SS) | 0) * NN;
      const wn = two ? sstep((yp - (ysn - FADE1)) / (FADE1 - FADE0)) : 0;
      let s = 0;
      if (wn < 1) {
        let q = 0;
        for (let n = n0; n <= n1; n++) q += P[px + n] * A[r + n];
        s = q * (1 - wn);
      }
      if (wn > 0) {
        let q = 0;
        for (let n = n0; n <= n1; n++) q += P[px + n] * B[r + n];
        s += q * wn;
      }
      const c = cl(((s + 1.04) * k + 0.5) | 0, 0, LUTN - 1);
      const b = cl(((h + FS) * hs + 0.5) | 0, 0, HB - 1) * 9;
      const lr = LR[c], lg = LG[c], lb = LB[c];
      display.setPixel(
        x, y,
        cl(RM[b] * lr + RM[b + 1] * lg + RM[b + 2] * lb, 0, 255) | 0,
        cl(RM[b + 3] * lr + RM[b + 4] * lg + RM[b + 5] * lb, 0, 255) | 0,
        cl(RM[b + 6] * lr + RM[b + 7] * lg + RM[b + 8] * lb, 0, 255) | 0,
      );
    }
  }
}
