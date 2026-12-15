// ===== Patternflow pattern =====
// Title:   Noise Shaping
// Family:  noiseshaping
// Idea:    A one-bit delta-sigma modulator really runs, a feedback loop that turns a slowly wandering input into a stream of single bits whose density follows it, and the panel shows that one stream twice: on top as a raster of 2 x 2 LED bits that scrolls down, where the simple fractions the input drifts through lock into diagonal moire stripes and checkerboards, and below as a waterfall of the spectrum of the same bits on a log frequency axis, where the quantisation noise climbs toward the right and the input's partials are cool lines that weave through the quiet side.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: delta-sigma modulation, the one-bit converter that trades speed for resolution (Inose, Yasuda and Murakami, 1962, and Inose and Yasuda, 1963, from memory; a patent of C. C. Cutler's from 1954 on feedback coding is the older root, from memory); the first-order loop with its limit cycle (James Candy, 1974, from memory) and the idle tones that a constant input draws from it (Candy and Benjamin, 1981, from memory); the name noise shaping and the error-feedback form of a loop, y = x + NTF e (from memory of Norsworthy, Schreier and Temes, Delta-Sigma Data Converters, 1997); the rule of thumb that a one-bit loop holds while the high-frequency gain of its noise transfer function stays near 2 or below (Lee and Sodini, 1987, from memory). Original here: the three noise transfer functions (zeros at DC, no pole for order 1, a double pole at 0.41 for order 2, a triple pole at 0.6 for order 3, found by running the loop on a few thousand random inputs until none ran away), the blend between them, the wandering input, the one Hann window per column that is as long as it can be, and the colours; pattern round 317.
// Round:   317
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Order=1.2..3, Oversampling=16..34, Dither=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the whole palette round the wheel about the grey axis with its brightness kept. At 0 the ground is deep plum, the bits ice-blue, the spectrum runs from plum through rose to coral and the lines of the input are cool blue. The bits and the spectrum also drift a few degrees either way by themselves over minutes.
// Knob 2: Order. 1.2 to 3, opening at 2. The order of the loop, blended smoothly from first order toward third. Below the corner of the loop, near 0.06 cycles a bit, the noise floor climbs 20 dB a decade for order 1, 40 for order 2 and 60 for order 3. Low, the spectrum stays lit all the way left, the lines hide in the floor and the raster is full of crisp stripes and checkerboards; high, a dark quiet band opens on the left, the lines stand out of it and the raster is finer.
// Knob 3: Oversampling. 16 to 34, opening at 16. The converter's oversampling ratio, the bit steps the loop takes for each cycle of the band edge. It sets where the lines of the input sit in the spectrum, at about 0.39, 0.6 and 0.86 of the band edge, and how fast the whole input moves, every slow sine in it running 16 / ratio as fast. At 16 the lines stand high and the level sweeps through the fractions quickly; at 34 the lines crowd toward the dark side and the sweep is less than half as quick.
// Knob 4: Dither. 0 to 1, opening at 0.06. Random noise added at the quantiser, from a trace (0.03 of full scale) to 0.4. Low, the loop is deterministic and falls into its idle tones: the raster draws exact stripes and checkerboards and the spectrum grows bright lines at the fractions. High, the noise breaks the tones, the stripes dissolve into grain and the lines at the fractions sink into the floor.
//
// The model. The loop is written in error-feedback form. Each bit step it makes u = x + f, where x is the input and f is the filtered history of its own quantisation errors. The quantiser has one bit: y = +1 if u plus a little dither is not negative and -1 if it is. The error e = y - u goes back into the filter. The filter is the rational function NTF - 1, so the output is y = x + NTF e: the input passes untouched and the error is shaped by the noise transfer function, NTF = N(z) / D(z). Order 1 is N = 1 - z^-1 over D = 1, the classic first-order loop. Order 2 is (1 - z^-1)^2 over (1 - 0.41 z^-1)^2 and order 3 is (1 - z^-1)^3 over (1 - 0.6 z^-1)^3. Every zero sits at DC, so noise is pushed away from low frequencies, and the poles hold the gain at high frequencies near 2, which a one-bit quantiser can still keep in control. The Order knob lerps the coefficients of N and of D between neighbouring sets. In tests of 900 s at the harshest knobs the loop never ran away; the code clears its state at once if it ever does, as a converter's reset would. The loop takes 310 bit steps a second.
// The input is a signed number that is eased toward 0.56 above 0.4 and never reaches it, so the bit density stays between 0.22 and 0.78 and the raster is never empty. Its slow part is a level on three sines of 110, 190 and 71 s, shaped so that it lingers near the middle and now and then swings out to 1/3 or 2/3. On it ride two quicker drifts, 0.16 wide on sines of 7.9, 13.3 and 21.1 s and 0.09 wide on 3.1, 4.7 and 6.7 s, each swelling and dying away so that now and then the level holds still long enough for the loop to lock into a texture. The signal is three partials at 0.86, 0.6 and 0.39 of the band edge, each wandering on two sines and breathing in amplitude between about 0.01 and 0.04, and none returning to the same place twice. A larger oversampling ratio slows every one of these sines.
// What is drawn. Top, rows 0 to 63: the last thousand bits written 31 to a row, left to right, the newest row at the top, each bit a 2 x 2 LED cell, ice-blue for a one and plum for a zero. A row is 31 bits and not a power of two, so a period-2 pattern is a checkerboard and a period-3 pattern runs in 45 degree stripes; the bits scroll down 2 LED for every 31, softened between LED rows. Bottom, rows 64 to 127: the spectrum of the same bits, 64 columns from 0.0045 to 0.5 cycles a bit in log steps, each a Hann-windowed Fourier sum over the last 8 / f bits (24 to 960) with the mean taken out, smoothed over about 26 bits, drawn in dB against the level of white quantisation noise with a floor so the quietest column still glows. A new row enters at the top for every 15.5 bits, the same speed as the raster above it. Where a column stands more than about 9 dB over what the shaping predicts for the noise there (the variance of the error times |NTF|^2), which is a partial or an idle tone, the colour turns from the warm ramp to a cool one. Every colour is written as it should look on the panel and sent out with its chroma divided by the panel's 1.62.

const W = 64, H = 128;
const { floor, ceil, abs, exp, sin, cos, sqrt, log, pow, round, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sst = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const BPS = 310;               // bit steps a second
const ROWW = 31;               // bits in a raster row
const HOP = ROWW / 2;          // bits for one LED of scroll
const RING = 2048, RMASK = RING - 1;
const RAS_ROWS = 64;           // LED rows of raster
const WF_Y0 = 64;              // first LED row of the waterfall
const NC = 64;                 // spectrum columns
const F_LO = 0.0045, F_HI = 0.5;
const QF = 8, LMIN = 24, LMAX = 960;   // a column looks at QF / f bits, held between LMIN and LMAX
const TAU_BITS = 26;           // smoothing of the spectrum in bits
const DBLO = -46, DBHI = 20;   // the dB span, against the level of white quantisation noise
const NROW = 256;              // spectrum rows kept
const MINREC = 6;              // fewest bits between two spectrum rows
const CAP = 196;               // no channel goes above this
const MAIN = 0.34;             // reach of the slow sweep of the input level
const MID = 0.16;              // reach of the quicker drift
const QUICK = 0.09;            // reach of the quickest
const KNEE = 0.4, UM = 0.56;   // past KNEE the input is eased toward UM
const HUE_BITS = 0.06;         // how far the bits drift round the wheel, as a share of a turn
const HUE_SPEC = 0.035;        // and the spectrum

const P2 = 0.41, P3 = 0.6;
const NA = [[1, -1, 0, 0], [1, -2, 1, 0], [1, -3, 3, -1]];
const DA = [[1, 0, 0, 0], [1, -2 * P2, P2 * P2, 0], [1, -3 * P3, 3 * P3 * P3, -P3 * P3 * P3]];

// ---- hue turned by YIQ rotation, brightness kept ---------------------------------
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
// The panel raises saturation by 1.62 about luma, so every colour below is written as it should
// look on the panel and goes out with its chroma divided by 1.62.
const PRE = 1 / 1.62;
function rot(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const r = y + (c[0] - y) * PRE, g = y + (c[1] - y) * PRE, b = y + (c[2] - y) * PRE;
  return [
    cl(m00 * r + m01 * g + m02 * b, 0, 255),
    cl(m10 * r + m11 * g + m12 * b, 0, 255),
    cl(m20 * r + m21 * g + m22 * b, 0, 255),
  ];
}

// ---- the colours ------------------------------------------------------------------
const GROUND = [60, 38, 78];                 // deep plum, a zero bit
const ONE_NEW = [150, 184, 202];             // ice-blue, the newest bits
const ONE_OLD = [120, 142, 180];             // a little deeper where they have scrolled
const RAMP = [                               // the floor, plum through rose to coral
  [0.00, 64, 40, 82],
  [0.34, 120, 56, 110],
  [0.70, 186, 100, 104],
  [0.90, 196, 146, 124],
  [1.00, 196, 180, 152],
];
const COOL = [                               // a line, plum through blue to cyan-white
  [0.00, 64, 40, 82],
  [0.30, 62, 68, 124],
  [0.58, 84, 128, 170],
  [0.82, 122, 172, 200],
  [1.00, 160, 196, 210],
];
const NL = 256;
function fillRamp(lut, stops) {
  for (let i = 0; i <= NL; i++) {
    const x = i / NL;
    let k = 0;
    while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
    const c = rot([a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]);
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  }
}
function buildGround(st, hue) {
  setHue(hue);
  const g = rot(GROUND);
  st.colG[0] = g[0]; st.colG[1] = g[1]; st.colG[2] = g[2];
}
function buildOnes(st, hue) {
  setHue(hue);
  const on = rot(ONE_NEW), oo = rot(ONE_OLD);
  for (let y = 0; y < RAS_ROWS; y++) {
    const u = y / (RAS_ROWS - 1);
    for (let i = 0; i < 3; i++) st.colOne[y * 3 + i] = on[i] + (oo[i] - on[i]) * u;
  }
}
function buildRamps(st, hue) {
  setHue(hue);
  fillRamp(st.ramp, RAMP);
  fillRamp(st.cool, COOL);
}
// the bits and the spectrum drift slowly about the colour the Hue knob names, each on its own sines
const driftBits = (t) => HUE_BITS * (0.6 * sin(TAU * t / 97 + 1.3) + 0.4 * sin(TAU * t / 151 + 4.1));
const driftSpec = (t) => HUE_SPEC * (0.6 * sin(TAU * t / 113 + 2.2) + 0.4 * sin(TAU * t / 173 + 0.6));
function refreshColours(st, force) {
  const base = st.ks[0];
  const hb = base + driftBits(st.rt), hs = base + driftSpec(st.rt);
  if (force || abs(base - st.hG) > 0.002) { buildGround(st, base); st.hG = base; }
  if (force || abs(hb - st.hB) > 0.0015) { buildOnes(st, hb); st.hB = hb; }
  if (force || abs(hs - st.hS) > 0.0015) { buildRamps(st, hs); st.hS = hs; }
}

// ---- the spectrum: one Hann window per column, Q / f bits long ---------------------
const FC = new Float64Array(NC);
for (let c = 0; c < NC; c++) FC[c] = F_LO * pow(F_HI / F_LO, (c + 0.5) / NC);

let TB = null;
function buildTables() {
  const L = new Int32Array(NC), off = new Int32Array(NC + 1);
  let tot = 0;
  for (let c = 0; c < NC; c++) {
    L[c] = cl(round(QF / FC[c]), LMIN, LMAX);
    off[c] = tot;
    tot += L[c];
  }
  off[NC] = tot;
  const wt = new Float32Array(tot), wr = new Float32Array(tot), wi = new Float32Array(tot);
  const sw = new Float64Array(NC), sw2 = new Float64Array(NC), WR = new Float64Array(NC), WI = new Float64Array(NC);
  for (let c = 0; c < NC; c++) {
    const l = L[c], o = off[c];
    for (let i = 0; i < l; i++) {
      const w = 0.5 - 0.5 * cos(TAU * (i + 0.5) / l);
      const p = TAU * FC[c] * i;
      wt[o + i] = w; wr[o + i] = w * cos(p); wi[o + i] = w * sin(p);
      sw[c] += w; sw2[c] += w * w; WR[c] += w * cos(p); WI[c] += w * sin(p);
    }
  }
  return { L, off, wt, wr, wi, sw, sw2, WR, WI };
}

// what the shaping predicts for the noise: the variance of the quantiser error times |NTF|^2, in dB against 1/3
function predictFloor(st) {
  const fl = st.fl;
  const n1 = st.c1 + st.d1, n2 = st.c2 + st.d2, n3 = st.c3 + st.d3;
  const lv = 10 * log(3 * st.ev) / log(10);
  for (let c = 0; c < NC; c++) {
    const w = TAU * FC[c];
    const c1 = cos(w), s1 = sin(w), c2 = cos(2 * w), s2 = sin(2 * w), c3 = cos(3 * w), s3 = sin(3 * w);
    const nr = 1 + n1 * c1 + n2 * c2 + n3 * c3, ni = n1 * s1 + n2 * s2 + n3 * s3;
    const dr = 1 + st.d1 * c1 + st.d2 * c2 + st.d3 * c3, di = st.d1 * s1 + st.d2 * s2 + st.d3 * s3;
    fl[c] = lv + 10 * log((nr * nr + ni * ni) / (dr * dr + di * di + 1e-30) + 1e-30) / log(10);
  }
}

// ---- the input --------------------------------------------------------------------
// where the slow sines of the input stand when the pattern opens: the level is near 1/3 and
// holding still, so the first thing on the panel is the loop drawing 45 degree stripes
const PZ = [3.92, 4.66, 3.9, 4.02, 6.26, 2.23, 0.73, 1.51, 5.96, 4.4, 0.87, 6.14, 4.42, 1.56, 6.21, 1.67, 4.9, 5.95, 0.35, 2.1, 2.14, 3.59, 3.06, 3.24, 4.1];

// The signal is three partials. c is where one sits in the band, as a share of the band edge; r1 and r2
// are how far it wanders on sines of T1 and T2 seconds; a0 + a1 e^2 is its amplitude, with e breathing
// between 0 and 1 on sines of Ta and Tb seconds.
const TONES = [
  { a0: 0.011, a1: 0.030, c: 0.86, r1: 0.09, T1: 23.0, r2: 0.04, T2: 51.3, Ta: 47.0, Tb: 71.3 },
  { a0: 0.008, a1: 0.020, c: 0.60, r1: 0.08, T1: 29.3, r2: 0.04, T2: 63.1, Ta: 37.1, Tb: 61.9 },
  { a0: 0.006, a1: 0.014, c: 0.39, r1: 0.06, T1: 35.7, r2: 0.03, T2: 77.9, Ta: 31.3, Tb: 53.3 },
];
const NT = TONES.length;
const DRV = new Float64Array(1 + 2 * NT);   // the level, then for each partial its place and its amplitude
function drive(tb, pz) {
  const w = 0.62 * sin(TAU * tb / 110 + pz[0]) + 0.28 * sin(TAU * tb / 190 + pz[1]) + 0.10 * sin(TAU * tb / 71 + pz[2]);
  const m = 0.5 * sin(TAU * tb / 7.9 + pz[3]) + 0.3 * sin(TAU * tb / 13.3 + pz[4]) + 0.2 * sin(TAU * tb / 21.1 + pz[5]);
  const q = 0.5 * sin(TAU * tb / 3.1 + pz[18]) + 0.3 * sin(TAU * tb / 4.7 + pz[19]) + 0.2 * sin(TAU * tb / 6.7 + pz[20]);
  // the two quicker drifts swell and die away, so now and then the level holds still long enough for the loop to lock
  const em = 0.5 + 0.5 * (0.6 * sin(TAU * tb / 53 + pz[21]) + 0.4 * sin(TAU * tb / 97 + pz[22]));
  const eq = 0.5 + 0.5 * (0.6 * sin(TAU * tb / 41 + pz[23]) + 0.4 * sin(TAU * tb / 79 + pz[24]));
  for (let k = 0; k < NT; k++) {
    const T = TONES[k], b = 6 + 4 * k;
    const e = 0.5 + 0.5 * (0.6 * sin(TAU * tb / T.Ta + pz[b]) + 0.4 * sin(TAU * tb / T.Tb + pz[b + 1]));
    DRV[1 + 2 * k] = T.c + T.r1 * sin(TAU * tb / T.T1 + pz[b + 2]) + T.r2 * sin(TAU * tb / T.T2 + pz[b + 3]);
    DRV[2 + 2 * k] = T.a0 + T.a1 * e * e;
  }
  const wa = w < 0 ? -w : w;
  DRV[0] = MAIN * w * wa * (0.4 + 0.6 * wa) + MID * (0.1 + 0.9 * em * em) * m + QUICK * (0.05 + 0.95 * eq * eq) * q;
}

// ---- state ------------------------------------------------------------------------
function initState(kv) {
  return {
    nb: 0, acc: 0, tin: 0, rt: 0,
    bits: new Uint8Array(RING),
    e: [0, 0, 0], f: [0, 0, 0], ev: 0.33,
    pz: PZ, ph: new Float64Array(NT),
    ks: kv.slice(),
    c1: 0, c2: 0, c3: 0, d1: 0, d2: 0, d3: 0, fl: new Float64Array(NC),
    rowN: new Float64Array(NROW),
    rowV: new Float32Array(NROW * NC), rowU: new Float32Array(NROW * NC), rowW: new Float32Array(NROW * NC),
    rowHead: 0, rowCount: 0, lastRec: -1e9,
    Pbar: new Float64Array(NC), pbarN: -1, Pn: new Float64Array(NC), db: new Float64Array(NC),
    ramp: new Float32Array((NL + 1) * 3), cool: new Float32Array((NL + 1) * 3),
    colOne: new Float32Array(RAS_ROWS * 3), colG: [0, 0, 0], hG: 0, hB: 0, hS: 0,
  };
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 1.2, 3), cl(kv[2], 16, 34), cl(kv[3], 0, 1)];
}

// the noise transfer function for the order knob: N and D lerped between neighbouring sets
function setCoefs(st) {
  const o = cl(st.ks[1], 1, 3);
  const j = o < 2 ? 0 : 1, t = o - 1 - j;
  const A = NA[j], B = NA[j + 1], C = DA[j], E = DA[j + 1];
  const n = [0, 0, 0, 0], d = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) { n[i] = A[i] + (B[i] - A[i]) * t; d[i] = C[i] + (E[i] - C[i]) * t; }
  st.c1 = n[1] - d[1]; st.c2 = n[2] - d[2]; st.c3 = n[3] - d[3];
  st.d1 = d[1]; st.d2 = d[2]; st.d3 = d[3];
}

// ---- the loop ---------------------------------------------------------------------
function stepBits(st, count) {
  const pz = st.pz, ph = st.ph, bits = st.bits;
  const osr = st.ks[2];
  const fB = 1 / (2 * osr);
  const ts = 16 / osr / BPS;             // input seconds a bit step lasts: a larger ratio is a slower input
  const dith = 0.03 + 0.37 * st.ks[3];
  const { c1, c2, c3, d1, d2, d3 } = st;
  let ev = st.ev;
  let e1 = st.e[0], e2 = st.e[1], e3 = st.e[2], f1 = st.f[0], f2 = st.f[1], f3 = st.f[2];
  for (let n = 0; n < count; n++) {
    drive(st.tin, pz);
    st.tin += ts;
    let x = DRV[0];
    for (let k = 0; k < NT; k++) {
      let p = ph[k] + TAU * fB * DRV[1 + 2 * k];
      if (p > TAU) p -= TAU;
      ph[k] = p;
      x += DRV[2 + 2 * k] * sin(p);
    }
    if (x > KNEE) x = KNEE + (UM - KNEE) * tanh((x - KNEE) / (UM - KNEE));
    else if (x < -KNEE) x = -KNEE - (UM - KNEE) * tanh((-x - KNEE) / (UM - KNEE));
    const fn = c1 * e1 + c2 * e2 + c3 * e3 - d1 * f1 - d2 * f2 - d3 * f3;
    const u = x + fn;
    const y = u + dith * (2 * Math.random() - 1) >= 0 ? 1 : -1;
    bits[st.nb & RMASK] = y > 0 ? 1 : 0;
    st.nb++;
    if (u > 6 || u < -6) { e1 = e2 = e3 = f1 = f2 = f3 = 0; continue; }   // the reset
    e3 = e2; e2 = e1; e1 = y - u;
    ev += (e1 * e1 - ev) * (1 / 1024);
    f3 = f2; f2 = f1; f1 = fn;
  }
  st.e[0] = e1; st.e[1] = e2; st.e[2] = e3; st.f[0] = f1; st.f[1] = f2; st.f[2] = f3; st.ev = ev;
}

// ---- the spectrum of the bits just written ----------------------------------------
function recordRow(st) {
  if (!TB) TB = buildTables();
  const { L, off, wt, wr, wi, sw, sw2, WR, WI } = TB;
  const bits = st.bits, nb = st.nb, P = st.Pn;
  for (let c = 0; c < NC; c++) {
    const o = off[c], l = L[c];
    let sr = 0, si = 0, sy = 0;
    for (let i = 0; i < l; i++) {
      const y = bits[(nb - 1 - i) & RMASK] * 2 - 1;
      sr += wr[o + i] * y; si += wi[o + i] * y; sy += wt[o + i] * y;
    }
    const ym = sy / sw[c];
    const xr = sr - ym * WR[c], xi = si - ym * WI[c];
    P[c] = (xr * xr + xi * xi) / sw2[c];
  }
  const Pb = st.Pbar, db = st.db;
  const a = st.pbarN < 0 ? 1 : 1 - exp(-(nb - st.pbarN) / TAU_BITS);
  st.pbarN = nb;
  for (let c = 0; c < NC; c++) Pb[c] += a * (P[c] - Pb[c]);
  for (let c = 0; c < NC; c++) {
    const l = Pb[c > 0 ? c - 1 : 0], r = Pb[c < NC - 1 ? c + 1 : NC - 1];
    db[c] = 10 * log((0.25 * l + 0.5 * Pb[c] + 0.25 * r) * 3 + 1e-12) / log(10);
  }
  predictFloor(st);
  const slot = st.rowHead, vb = slot * NC;
  for (let c = 0; c < NC; c++) {
    const x = cl((db[c] - DBLO) / (DBHI - DBLO), 0, 1);
    st.rowV[vb + c] = x * sqrt(x);            // the warm ramp is kept low so that the floor stays dim
    st.rowU[vb + c] = pow(x, 0.8);            // the cool one is lifted so that a line glows
    st.rowW[vb + c] = sst(9, 18, db[c] - st.fl[c]) * sst(0.5, 3.5, c);
  }
  st.rowN[slot] = nb;
  st.rowHead = (slot + 1) % NROW;
  if (st.rowCount < NROW) st.rowCount++;
  st.lastRec = nb;
}

// ---- hooks ------------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = clampKnobs((input && input.knobValues) || [0, 2, 16, 0.06]);
  let st = params.st;
  if (!st) {
    st = params.st = initState(kv);
    setCoefs(st);
    refreshColours(st, true);
    // run the loop for 7 s first so that the opening picture is already full
    for (let i = 0; i < 230; i++) {
      stepBits(st, 10);
      recordRow(st);
    }
    return;
  }
  const d = cl(dt || 0, 0, 0.1);
  const sm = (tau) => 1 - exp(-d / tau);
  st.ks[0] = kv[0];
  st.ks[1] += (kv[1] - st.ks[1]) * sm(0.35);
  st.ks[2] += (kv[2] - st.ks[2]) * sm(0.4);
  st.ks[3] += (kv[3] - st.ks[3]) * sm(0.15);
  st.rt += d;
  refreshColours(st, false);
  setCoefs(st);
  st.acc += BPS * d;
  const n = floor(st.acc);
  st.acc -= n;
  if (n > 0) {
    stepBits(st, n);
    if (st.nb - st.lastRec >= MINREC) recordRow(st);
  }
}

// ---- drawing ----------------------------------------------------------------------
function put(display, x, y, r, g, b) {
  const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
  if (m > CAP) { const s = CAP / m; r *= s; g *= s; b *= s; }
  display.setPixel(x, y, (r + 0.5) | 0, (g + 0.5) | 0, (b + 0.5) | 0);
}

const cov = new Float32Array(ROWW);
const tapRow = new Int32Array(4);

// Bit n sits in row floor(n / 31), column n mod 31; a row is 2 LED tall and the newest is at the top.
// Each LED row looks at four heights inside itself, so a bit that is part way between two LED rows is shared.
function drawRaster(display, st) {
  const nb = st.nb, bits = st.bits;
  const q = nb / ROWW;
  const lo = nb - RING + 64;
  const gr = st.colG[0], gg = st.colG[1], gb = st.colG[2];
  for (let y = 0; y < RAS_ROWS; y++) {
    for (let k = 0; k < 4; k++) tapRow[k] = ceil(q - (y + 0.125 + 0.25 * k) / 2 - 1e-9);
    for (let c = 0; c < ROWW; c++) {
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const n = tapRow[k] * ROWW + c;
        if (n >= lo && n < nb) s += bits[n & RMASK];
      }
      cov[c] = s * 0.25;
    }
    const or = st.colOne[y * 3], og = st.colOne[y * 3 + 1], ob = st.colOne[y * 3 + 2];
    put(display, 0, y, gr, gg, gb);
    put(display, W - 1, y, gr, gg, gb);
    for (let c = 0; c < ROWW; c++) {
      const v = cov[c];
      const r = gr + (or - gr) * v, g = gg + (og - gg) * v, b = gb + (ob - gb) * v;
      put(display, 1 + 2 * c, y, r, g, b);
      put(display, 2 + 2 * c, y, r, g, b);
    }
  }
}

const rv = new Float32Array(NC), ru = new Float32Array(NC), rw = new Float32Array(NC);

// A spectrum row of age a bits is drawn a / 15.5 LED below the top, between the two stored rows that
// bracket it in age.
function drawWaterfall(display, st) {
  const nb = st.nb, cnt = st.rowCount;
  const ramp = st.ramp, cool = st.cool;
  const newest = (st.rowHead - 1 + NROW) % NROW;
  const idxOf = (k) => (newest - k + NROW) % NROW;
  let k = 0;
  for (let y = WF_Y0; y < H; y++) {
    const a = (y - WF_Y0) * HOP;
    const fade = 1 - 0.12 * (y - WF_Y0) / (H - WF_Y0 - 1);
    while (k + 1 < cnt && nb - st.rowN[idxOf(k + 1)] < a) k++;
    const i0 = idxOf(k);
    const age0 = nb - st.rowN[i0];
    if (age0 >= a || k + 1 >= cnt) {
      for (let c = 0; c < NC; c++) { rv[c] = st.rowV[i0 * NC + c]; ru[c] = st.rowU[i0 * NC + c]; rw[c] = st.rowW[i0 * NC + c]; }
    } else {
      const i1 = idxOf(k + 1);
      const u = (a - age0) / (nb - st.rowN[i1] - age0);
      for (let c = 0; c < NC; c++) {
        rv[c] = st.rowV[i0 * NC + c] * (1 - u) + st.rowV[i1 * NC + c] * u;
        ru[c] = st.rowU[i0 * NC + c] * (1 - u) + st.rowU[i1 * NC + c] * u;
        rw[c] = st.rowW[i0 * NC + c] * (1 - u) + st.rowW[i1 * NC + c] * u;
      }
    }
    for (let c = 0; c < NC; c++) {
      const i3 = ((rv[c] * NL) | 0) * 3, j3 = ((ru[c] * NL) | 0) * 3;
      const wt = rw[c];
      const r = ramp[i3] + (cool[j3] - ramp[i3]) * wt;
      const g = ramp[i3 + 1] + (cool[j3 + 1] - ramp[i3 + 1]) * wt;
      const b = ramp[i3 + 2] + (cool[j3 + 2] - ramp[i3 + 2]) * wt;
      put(display, c, y, r * fade, g * fade, b * fade);
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 16, 0.06] }, params);
  const st = params.st;
  drawRaster(display, st);
  drawWaterfall(display, st);
}
