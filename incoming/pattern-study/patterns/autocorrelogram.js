// ===== Patternflow pattern =====
// Title:   Autocorrelogram
// Family:  pitchperception
// Idea:    The panel is the auditory nerve's autocorrelogram of two sung voices, and now and then a third, that glide and leap on no common period, lag across and cochlear channel up, so each voice is a family of bright vertical ridges at every multiple of its own period, the same lags in every channel, with soft curved fringes of its separate harmonics in the low channels, and when two pitches fall on an octave or a fifth their ridge families merge.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Autocorrelogram model of pitch (J. C. R. Licklider, 1951; Ray Meddis and Michael Hewitt, 1991), from memory, pattern round 293
// Round:   295
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Glide=0.8..3, Interval=-1..1, Breath=0..1
//
// Knob 1: Hue. Turns the palette round the wheel. At 0 the first voice is magenta turning to pink at its peaks, the second runs from teal to ice, the third (it sings for a minute or so, then rests) is amber, and the troughs are indigo; at 0.5 the first voice is teal and the second amber. From the first minute on the palette also leans up to a tenth of a turn either way on two slow beats. The troughs lean between indigo and blue and stay dark at every setting.
// Knob 2: Glide. How fast the pitches move, as a speed factor of exp(0.85 (k - 2)): 0.36 at 0.8 (a note lasts about 15 s and a slide about 2.5 s), 1 at the opening value 2 (a note about 5 s, a slide about a second, up to 3 semitones a second), 2.3 at 3 (a note 2 s, a slide 0.4 s). The formants, the levels and the third voice's comings and goings keep their own clocks.
// Knob 3: Interval. The mean distance of the second voice above the first, 7 (1 + k) semitones: unison at -1, where the two ridge families lie on each other and only drift apart as the melodies part, a fifth (7) at the opening value 0, an octave at about 0.71, a ninth (14) at 1. The melodies pull the distance 2 to 3 semitones either side of the mean, so a ratio of 2 or 3 to 2 is passed now and then rather than held. The third voice keeps its own melody.
// Knob 4: Breath. The share of the sound that is noise, 0.9 k^0.8 of the power up to 0.85: 0.1 at the opening value 0.06, 0.45 at 0.5 and 0.85 at 1. Noise has no period, so the ridges lose height as it grows, the zero-lag peak spreads into a lump, and soft aperiodic blotches (the scatter of a real correlation estimate) fill the field between them.

// What the picture is. Each of 128 rows is one cochlear channel, a 4th-order gammatone filter (Patterson) spaced on the ERB-number scale
// (ERB = 24.7 (4.37 f / 1000 + 1) Hz, Glasberg and Moore), from 120 Hz at the bottom row to 3.3 kHz at the top, 0.166 ERB a row. Each row shows the autocorrelation of what a
// hair cell does with that channel: the channel signal is half-wave rectified and low-passed (fc 1.2 kHz, so the fine structure is gone above 2 kHz and only the envelope is left)
// and its autocovariance is taken over the lags across the panel, 0.2 ms a column, from -0.6 ms to 12.2 ms, normalised so the zero-lag column is 1.
// The sound is two or three harmonic complexes, each a glottal-like pulse train (all harmonics in cosine phase) under a source spectrum with a 6 dB per octave tilt and
// three formants that wander. Both are computed from the formula, no audio is made. For a voice of fundamental f0, harmonic h falls in a channel with power
// p(h f0) = (1 + ((h f0 - fc) / (1.019 ERB))^2)^-4 (the gammatone's power response), and the covariance of the hair-cell signal is
//   fine structure   sum_h a_h^2 / 8 G(h f0) cos(2 pi h f0 tau)     the 1/2 x term of a half-wave rectifier, G the low-pass power
//   envelope         sum_k c_k^2 / (2 pi^2) G(k f0) cos(2 pi k f0 tau)   the 1/pi |E| term, c_k the k-th cosine coefficient of the channel's envelope |E(t)|
// where E(t) = sum_h a_h exp(i 2 pi h f0 t) is the complex envelope of the channel (one period of it is sampled at 48 points each frame). A channel that holds one harmonic has a
// flat envelope, so only the fine structure shows: a cosine of period 1 / (h f0), the fringes of the low rows. A channel that holds several harmonics has an envelope that
// pulses once a period, so a ridge stands at tau = n / f0 in it and in every channel above it, and the fine structure there is already filtered away: those are the vertical
// ridges. Two voices in one channel add their covariances (the beats between their harmonics average out over a correlation window of ten milliseconds, which the real
// model uses), and each ridge is coloured by the voice whose covariance makes it. Noise in a channel adds the autocovariance of a gammatone's noise, a lump e(x) cos(2 pi fc tau)
// with e(x) = exp(-x) (1 + x + 0.4 x^2 + x^3 / 15) and x = 2 pi 1.019 ERB |tau|, with an envelope term (1/pi^2) 0.43 N e(x)^2 (Rayleigh envelope). A column
// is the average of its lag span, cos(2 pi k f0 tau) sinc(k f0 dtau) with the span widened by a quarter, so fringes finer than the LEDs fade out instead of aliasing.
// What is not first principles: the scatter field, a smooth random field that grows with the noise share of the row (a correlation window of ten milliseconds scatters like that,
// but this one is held and moved slowly so it can be looked at), and the ridge colour, which says which voice a ridge belongs to when the real model does not.
// Rows are computed at every second row and blended between, a row apart at 0.33 ERB.

const W = 64, H = 128;
const { floor, ceil, round, min, max, abs, exp, log, log10, sqrt, sin, cos, tanh, random, PI } = Math;
const TWO_PI = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const NV = 3; // voices
const NR = 65; // computed rows, a pair of panel rows apart
const M = 48; // samples of one period of a channel's envelope
const KM = 28; // highest harmonic of f0 kept as a cosine in a covariance
const HM = 46; // highest harmonic looked at
const T0 = -0.0006, DTAU = 0.0002; // lag of column x at its middle: T0 + (x + 0.5) DTAU, seconds
const SPAN = 1.5; // the width of a column's averaging window, in columns
const FLO = 120, FHI = 3300, FC = 700; // channels run FLO to FHI Hz; hair-cell low-pass corner
const E_LO = 21.4 * log10(4.37 * FLO / 1000 + 1), E_HI = 21.4 * log10(4.37 * FHI / 1000 + 1);
const F_REF = 195; // Hz, the first voice's centre pitch
const ITV = 7; // semitones of Interval per unit of 1 + k
const HX = 8, HY = 13, HN = HX * HY, HCX = 10, HCY = 11; // the haze: a lattice of nodes 10 columns and 11 rows apart, each on its own beat of 7 to 63 s

const COS = new Float64Array(M), SIN = new Float64Array(M);
for (let i = 0; i < M; i++) {
  COS[i] = cos((TWO_PI * i) / M);
  SIN[i] = sin((TWO_PI * i) / M);
}

function gauss() {
  return sqrt(-2 * log(1 - random())) * cos(TWO_PI * random());
}
const erbOf = (f) => 24.7 * (4.37 * f / 1000 + 1);
let fcNow = FC;
const hairG = (f) => {
  const q = f / fcNow;
  return 1 / (1 + q * q * q * q);
};
const sinc = (z) => (abs(z) < 1e-6 ? 1 : sin(PI * z) / (PI * z));
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
}
const arc = (a, b, m) => a + (((b - a + 1.5) % 1) - 0.5) * m; // hue a toward hue b by the short way

// A melody: where the pitch will go (a target in semitones), how fast it slides there, a slow drift besides.
function newVoice(lo, hi, dwell, glide, step, driftT, driftS) {
  return { x: lo + (hi - lo) * random(), T: 0, next: 1 + dwell * random(), lo, hi, dwell, glide, step, dr: gauss() * driftS, driftT, driftS };
}
function stepVoice(V, d, spd) {
  const e = d * spd;
  V.next -= e;
  if (V.next <= 0) {
    V.next = V.dwell * (0.45 + 1.1 * random());
    const mid = 0.5 * (V.lo + V.hi);
    let s = V.step * gauss();
    if (random() < 0.14) s += (random() < 0.5 ? -1 : 1) * (4.5 + 4 * random()); // an occasional leap
    V.T = cl(0.88 * V.T + 0.12 * mid + s, V.lo, V.hi);
  }
  V.x += (V.T - V.x) * (1 - exp(-e / V.glide));
  V.dr += (-V.dr * e) / V.driftT + sqrt((2 * e) / V.driftT) * V.driftS * gauss();
}
// semitones from a free walk into a band, with a smooth knee
const knee = (x, lo, hi) => {
  const mid = 0.5 * (lo + hi), half = 0.5 * (hi - lo);
  return mid + half * tanh((x - mid) / half);
};

// The channels: row j is the centre frequency cf[j], 0.33 ERB-number above row j - 1, from FLO at the bottom to the top row's frequency, which wanders (see update).
function channels(S, eHi) {
  S.eHi = eHi;
  for (let j = 0; j < NR; j++) {
    const E = E_LO + ((eHi - E_LO) * (2 * j)) / 127;
    const f = ((Math.pow(10, E / 21.4) - 1) * 1000) / 4.37;
    S.cf[j] = f;
    S.bw[j] = 1.019 * erbOf(f);
    for (let x = 0; x < W; x++) {
      const tau = abs(T0 + (x + 0.5) * DTAU), xx = TWO_PI * S.bw[j] * tau;
      const e = exp(-xx) * (1 + xx + 0.4 * xx * xx + (xx * xx * xx) / 15);
      S.lumpF[j * W + x] = e * cos(TWO_PI * f * (T0 + (x + 0.5) * DTAU)) * sinc(f * DTAU * SPAN);
      S.lumpE[j * W + x] = e * e;
    }
  }
}

export function setup(params) {
  const cf = new Float32Array(NR), bw = new Float32Array(NR);
  const lumpF = new Float32Array(NR * W), lumpE = new Float32Array(NR * W);
  const ph = [];
  for (let i = 0; i < 6 * NV + 16; i++) ph.push(random() * TWO_PI);
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, th: 0, warm: false,
    vm: [newVoice(-7, 12.5, 5.5, 0.9, 4.0, 47, 2.6), newVoice(-9, 9, 7.5, 1.4, 3.2, 31, 2.0), newVoice(-7.5, 13.5, 6.5, 1.1, 3.6, 39, 2.4)],
    gB: 1, gBt: 1, gBn: 25, gC: 0, gCt: 0, gCn: 20,
    ph, f0: new Float64Array(NV).fill(195), lv: new Float64Array(NV), fm: new Float64Array(3 * NV),
    cf, bw, lumpF, lumpE, eHi: 0,
    CT: [new Float32Array(KM * W), new Float32Array(KM * W), new Float32Array(KM * W)],
    cc: [new Float64Array(KM + 2), new Float64Array(KM + 2), new Float64Array(KM + 2)],
    R: [new Float32Array(NR * W), new Float32Array(NR * W), new Float32Array(NR * W)],
    tmp: new Float32Array(NR * W), rN: new Float32Array(NR * W),
    lvl: new Float32Array(NR), nf: new Float32Array(NR),
    ah: new Float64Array(HM + 2), env: new Float64Array(M),
    sc: new Float32Array(13 * 18),
    hzF: Float32Array.from({ length: 2 * HN }, () => 1 / (7 * Math.pow(9, random()))), hzP: Float32Array.from({ length: 2 * HN }, () => random() * TWO_PI), hz: new Float32Array(2 * HN),
    palK: -9, RL: [new Float32Array(128 * 3), new Float32Array(128 * 3), new Float32Array(128 * 3), new Float32Array(128 * 3)], GL: new Float32Array(128 * 3),
  };
  channels(params.s, E_HI);
}

// The vowel-like source: a tilt, and three formants per voice whose centres wander on their own periods.
function formants(S, v, t) {
  const o = v * 6, p = S.ph, w = 1 - 0.09 * v;
  const F1 = 520 + 200 * sin(TWO_PI * (t / (37.3 / w)) + p[o]) + 130 * sin(TWO_PI * (t / (17.1 / w)) + p[o + 1]) + 70 * sin(TWO_PI * (t / (91.7 / w)) + p[o + 5]);
  const F2 = 1550 + 520 * sin(TWO_PI * (t / (53.1 / w)) + p[o + 2]) + 220 * sin(TWO_PI * (t / (23.3 / w)) + p[o + 3]) + 160 * sin(TWO_PI * (t / (139 / w)) + p[o + 4]);
  const F3 = 2750 + 240 * sin(TWO_PI * (t / (71.3 / w)) + p[o + 4]);
  S.fm[v * 3] = F1;
  S.fm[v * 3 + 1] = F2;
  S.fm[v * 3 + 2] = F3;
}
function formGain(S, v, f) {
  const a = (f - S.fm[v * 3]) / 150, b = (f - S.fm[v * 3 + 1]) / 320, c = (f - S.fm[v * 3 + 2]) / 450;
  return 1 + 5 / (1 + a * a) + 3.2 / (1 + b * b) + 1.4 / (1 + c * c);
}
const srcPow = (S, v, f) => formGain(S, v, f) / (1 + (f / 600) * (f / 600));

function voices(S, d, kn) {
  S.t += d;
  S.th += d;
  const t = S.t, vm = S.vm;
  const spd = exp(0.85 * (cl(kn[1], 0.8, 3) - 2));
  for (let v = 0; v < NV; v++) stepVoice(vm[v], d, spd);
  const x0 = vm[0].x + vm[0].dr;
  const sA = knee(x0, -7, 12.5);
  const sB = knee(ITV * (1 + cl(kn[2], -1, 1)) + 0.5 * x0 + vm[1].x + vm[1].dr, -7, 16);
  const sC = knee(vm[2].x + vm[2].dr, -7.5, 13.5);
  S.f0[0] = F_REF * Math.pow(2, sA / 12);
  S.f0[1] = F_REF * Math.pow(2, sB / 12);
  S.f0[2] = F_REF * Math.pow(2, sC / 12);
  // The second voice rests now and then and comes back; the third sings for a minute or so and is gone for about as long; the first only dips.
  S.gBn -= d;
  if (S.gBn <= 0) {
    S.gBt = S.gBt > 0.5 ? 0.12 : 1;
    S.gBn = S.gBt > 0.5 ? 22 + 40 * random() : 5 + 9 * random();
  }
  S.gB += (S.gBt - S.gB) * (1 - exp(-d / 1.4));
  S.gCn -= d;
  if (S.gCn <= 0) {
    S.gCt = S.gCt > 0.5 ? 0 : 1;
    S.gCn = S.gCt > 0.5 ? 35 + 50 * random() : 12 + 25 * random();
  }
  S.gC += (S.gCt - S.gC) * (1 - exp(-d / 2.2));
  S.lv[0] = (0.68 + 0.32 * sin(TWO_PI * t / 71 + S.ph[18])) * (0.8 + 0.2 * sin(TWO_PI * t / 23.7 + S.ph[19]));
  S.lv[1] = (0.62 + 0.38 * sin(TWO_PI * t / 97 + S.ph[20])) * S.gB;
  S.lv[2] = (0.55 + 0.35 * sin(TWO_PI * t / 59 + S.ph[21])) * S.gC;
  // the hair cell's phase locking gives out a little earlier or later, 41 s and 17 s: the fringes of the middle channels come and go and the ridges thicken and thin
  fcNow = FC * (1 + 0.28 * sin(TWO_PI * t / 41.3 + S.ph[28]) + 0.12 * sin(TWO_PI * t / 17.9 + S.ph[29]));
  for (let v = 0; v < NV; v++) formants(S, v, t);
}

// Cosines of the harmonics of one voice at the columns' middle lags, each averaged over a column's span.
function cosTable(T, f0) {
  for (let k = 1; k <= KM; k++) {
    const sc = sinc(k * f0 * DTAU * SPAN), o = (k - 1) * W;
    for (let x = 0; x < W; x++) T[o + x] = cos(TWO_PI * k * f0 * (T0 + (x + 0.5) * DTAU)) * sc;
  }
}

// One voice in one channel: its fine-structure and envelope covariances as a coefficient per harmonic of f0 (coef[k] multiplies cos(2 pi k f0 tau)).
function channel(S, v, j, coef) {
  const f0 = S.f0[v], lev = S.lv[v], cf = S.cf[j], b = S.bw[j], ah = S.ah, env = S.env;
  const lo = max(1, ceil((cf - 3.6 * b) / f0)), hi = min(HM, floor((cf + 3.6 * b) / f0));
  coef.fill(0);
  if (hi < lo || lev < 1e-4) return;
  let any = 0;
  for (let h = lo; h <= hi; h++) {
    const f = h * f0, u = (f - cf) / b, q = 1 + u * u, p = 1 / (q * q * q * q);
    if (p < 3e-4) {
      ah[h] = 0;
      continue;
    }
    const a = sqrt(srcPow(S, v, f) * p * lev * f0 / F_REF);
    ah[h] = a;
    any++;
    if (h <= KM) coef[h] += (a * a * 0.125) * hairG(f);
  }
  if (any > 1) {
    // the envelope of the channel over one period of f0
    for (let m = 0; m < M; m++) {
      let re = 0, im = 0;
      for (let h = lo; h <= hi; h++) {
        const a = ah[h];
        if (a === 0) continue;
        const i = (h * m) % M;
        re += a * COS[i];
        im += a * SIN[i];
      }
      env[m] = sqrt(re * re + im * im);
    }
    const ke = min(KM, floor(1800 / f0));
    for (let k = 1; k <= ke; k++) {
      let c = 0;
      for (let m = 0; m < M; m++) c += env[m] * COS[(k * m) % M];
      c *= 2 / M;
      coef[k] += (c * c * hairG(k * f0)) / (2 * PI * PI);
    }
  }
}

function rows(S, kn) {
  const rho = min(0.85, 0.9 * Math.pow(cl(kn[3], 0, 1), 0.8));
  const nr = rho / (1 - rho);
  for (let v = 0; v < NV; v++) {
    if (S.lv[v] > 1e-4) cosTable(S.CT[v], S.f0[v]);
  }
  for (let j = 0; j < NR; j++) {
    const cf = S.cf[j], b = S.bw[j], oj = j * W;
    // noise: a gammatone's noise, as strong as the harmonics of the same channel would be spread flat, times the share
    let Q = 0, g = 0, lt = 0;
    for (let v = 0; v < NV; v++) {
      channel(S, v, j, S.cc[v]);
      Q += (S.lv[v] * srcPow(S, v, cf) * 0.98 * b) / (2 * F_REF);
      g += S.lv[v] * formGain(S, v, cf);
      lt += S.lv[v];
    }
    const N = nr * Q + 0.012 * Q + 1e-5;
    const nF = 0.25 * N * hairG(cf), nE = 0.0436 * N;
    let V = nF + nE;
    for (let v = 0; v < NV; v++) for (let k = 1; k <= KM; k++) V += S.cc[v][k];
    const iv = 1 / (V + 1e-12);
    for (let v = 0; v < NV; v++) {
      const R = S.R[v], c = S.cc[v], T = S.CT[v];
      R.fill(0, oj, oj + W);
      for (let k = 1; k <= KM; k++) {
        const a = c[k] * iv;
        if (a > 1e-5) {
          const o = (k - 1) * W;
          for (let x = 0; x < W; x++) R[oj + x] += a * T[o + x];
        }
      }
    }
    for (let x = 0; x < W; x++) S.rN[oj + x] = (nF * S.lumpF[oj + x] + nE * S.lumpE[oj + x]) * iv;
    S.nf[j] = (nF + nE) * iv;
    S.lvl[j] = cl((g / (lt + 1e-6) - 1) / 5, 0, 1);
  }
  for (let v = 0; v < NV; v++) if (S.lv[v] > 1e-4) smoothRows(S, S.R[v], S.tmp, S.f0[v]);
}

// Where a voice's harmonics are closer together than a channel is wide, each harmonic sliding through the channel as the rows climb makes the ridge height ripple from row to row
// with a period of f0 / (cf step) rows. A box that long (up to 3.4 rows) takes that ripple out; where the harmonics are resolved the ripple is the picture and is left alone.
function smoothRows(S, a, tmp, f0) {
  tmp.set(a);
  for (let j = 0; j < NR; j++) {
    const dcf = (S.cf[min(NR - 1, j + 1)] - S.cf[max(0, j - 1)]) / (min(NR - 1, j + 1) - max(0, j - 1));
    const P = f0 / dcf, w = 1 + (1 - sm(3.2, 4.6, P)) * (cl(P, 1, 3.4) - 1);
    if (w < 1.05) continue;
    let tot = 0;
    const o = j * W;
    a.fill(0, o, o + W);
    for (let i = -2; i <= 2; i++) {
      const jj = j + i;
      if (jj < 0 || jj >= NR) continue;
      const ov = cl(w / 2 + 0.5 - abs(i), 0, 1);
      if (ov <= 0) continue;
      tot += ov;
      const q = jj * W;
      for (let x = 0; x < W; x++) a[o + x] += ov * tmp[q + x];
    }
    const it = 1 / tot;
    for (let x = 0; x < W; x++) a[o + x] *= it;
  }
}

// Each voice's ridge is a coloured light that adds to the dark ground: its colour for a ridge height p (0 to 1) is in RL, the ground for a trough depth in GL.
function palette(S, k0) {
  const lean = 0.05 * sin(TWO_PI * k0), hCool = 0.665 + lean;
  const defs = [[0.88 + k0, 0.035, 0.92], [0.5 + k0, -0.03, 0.9], [0.105 + k0, -0.01, 0.9], [hCool - 0.02, 0, 0.3]]; // ridge hue, its turn at the peak, saturation; the last is the aperiodic share, pale
  for (let v = 0; v < NV + 1; v++) {
    const [hR, dh, s0] = defs[v], out = S.RL[v];
    for (let i = 0; i < 128; i++) {
      const p = v < NV ? 1 - Math.pow(1 - i / 127, 1.9) : 0.5 * (i / 127); // ridges lifted: with three voices each one holds only a third of the variance
      const m = sm(0.05, 0.35, p);
      const hue = arc(hCool, hR + dh * Math.pow(p, 1.5), m);
      // dim orange, yellow and olive read as brown on the LEDs, so a body that has turned into that band is lit half as strong again
      const hh = hue - floor(hue), warm = 1 + 0.55 * sm(0.02, 0.08, hh) * (1 - sm(0.2, 0.3, hh)) * m;
      const c = hsv(hue, s0 - (s0 - 0.4) * p * p * p, min(1, 0.98 * Math.pow(p, 0.9) * warm));
      out[i * 3] = c[0];
      out[i * 3 + 1] = c[1];
      out[i * 3 + 2] = c[2];
    }
  }
  for (let i = 0; i < 128; i++) {
    const c = hsv(hCool, 0.88, 0.2 - 0.1 * Math.pow(i / 127, 0.8));
    S.GL[i * 3] = c[0];
    S.GL[i * 3 + 1] = c[1];
    S.GL[i * 3 + 2] = c[2];
  }
  S.hzH = 0.6 + lean; // the haze leans from teal to violet round this
  S.palK = k0;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  if (!S.warm) {
    S.warm = true;
    for (const V of S.vm) V.T = V.x;
    S.gBt = random() < 0.85 ? 1 : 0.12;
    S.gBn = 10 + 20 * random();
    S.gCt = random() < 0.5 ? 1 : 0;
    S.gC = S.gCt;
    S.gCn = 8 + 30 * random();
    S.t = 20 * random();
    for (let i = 0; i < 40 * 30; i++) voices(S, 1 / 30, kn);
    S.th = 0;
    for (let i = 0; i < S.sc.length; i++) S.sc[i] = gauss();
  }
  voices(S, d, kn);
  // the top row's frequency wanders between 2.7 and 4.0 kHz on two beats, 131 s and 47 s
  const eHi = E_HI + 1.5 * (0.6 * sin(TWO_PI * S.t / 131 + S.ph[31]) + 0.4 * sin(TWO_PI * S.t / 47.3 + S.ph[32]));
  if (abs(eHi - S.eHi) > 0.03) channels(S, eHi);
  // scatter nodes: a slow random walk each, 3.5 s correlation time
  const sc = S.sc;
  for (let i = 0; i < sc.length; i++) sc[i] += (-sc[i] * d) / 3.5 + sqrt((2 * d) / 3.5) * gauss();
  for (let i = 0; i < 2 * HN; i++) S.hz[i] = sin(TWO_PI * S.hzF[i] * S.t + S.hzP[i]);
  rows(S, kn);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  // the whole palette also leans up to ten hundredths of a turn either way on two slow beats, 61 s and 173 s, from nothing at the start to its full lean in a minute or two
  const k0 = S.k[0] + (1 - exp(-S.th / 45)) * (0.06 * sin(TWO_PI * S.th / 173 + S.ph[22]) + 0.045 * sin(TWO_PI * S.th / 61 + S.ph[23]));
  if (abs(S.palK - k0) > 0.001) palette(S, k0);
  const hz = S.hz, L0 = S.RL[0], L1 = S.RL[1], L2 = S.RL[2], LN = S.RL[3], GL = S.GL, R0 = S.R[0], R1 = S.R[1], R2 = S.R[2], rN = S.rN, sc = S.sc;
  const SX = 13, CXS = 6, CYS = 9; // scatter lattice: a node every 6 columns and 9 rows
  // the ridges' light swells and ebbs as a whole on three slow beats, 113 s, 71 s and 28 s
  const gain = 0.72 + 0.14 * sin(TWO_PI * S.t / 113 + S.ph[24]) + 0.09 * sin(TWO_PI * S.t / 71.3 + S.ph[25]) + 0.05 * sin(TWO_PI * S.t / 27.9 + S.ph[26]);
  // the source's tilt (how bright the voices are sung) swings the light between the upper and the lower channels, 44 s and 19 s
  const tilt = 0.55 * sin(TWO_PI * S.t / 43.7 + S.ph[27]) + 0.35 * sin(TWO_PI * S.t / 19.3 + S.ph[30]);
  const kn = (v) => (v < 0.75 ? v : 0.75 + 0.25 * (1 - exp(-(v - 0.75) / 0.25)));
  for (let y = 0; y < H; y++) {
    // rows between the computed ones: a cubic B-spline, which also takes the row-to-row ripple of harmonics sliding through a channel out of the edges
    const jf = (127 - y) / 2, j0 = floor(jf), t = jf - j0;
    const w0 = ((1 - t) * (1 - t) * (1 - t)) / 6, w1 = (3 * t * t * t - 6 * t * t + 4) / 6, w2 = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, w3 = (t * t * t) / 6;
    const ja = max(0, j0 - 1), jb = j0, jc = min(NR - 1, j0 + 1), jd = min(NR - 1, j0 + 2);
    const nf = S.nf[ja] * w0 + S.nf[jb] * w1 + S.nf[jc] * w2 + S.nf[jd] * w3, lv = S.lvl[ja] * w0 + S.lvl[jb] * w1 + S.lvl[jc] * w2 + S.lvl[jd] * w3;
    const amp = 0.52 * Math.pow(max(nf, 0), 0.6), br = gain * (0.3 + 0.7 * sqrt(max(lv, 0))) * (1 + 0.4 * tilt * (1 - y / 63.5));
    const gy = y / CYS, iy = floor(gy);
    let fy = gy - iy;
    fy = fy * fy * (3 - 2 * fy);
    const oa = ja * W, ob = jb * W, oc = jc * W, od = jd * W;
    for (let x = 0; x < W; x++) {
      const ra = R0[oa + x] * w0 + R0[ob + x] * w1 + R0[oc + x] * w2 + R0[od + x] * w3;
      const rb = R1[oa + x] * w0 + R1[ob + x] * w1 + R1[oc + x] * w2 + R1[od + x] * w3;
      const rc = R2[oa + x] * w0 + R2[ob + x] * w1 + R2[oc + x] * w2 + R2[od + x] * w3;
      let rn = rN[oa + x] * w0 + rN[ob + x] * w1 + rN[oc + x] * w2 + rN[od + x] * w3;
      if (amp > 0.01) {
        const gx = x / CXS, ix = floor(gx);
        let fx = gx - ix;
        fx = fx * fx * (3 - 2 * fx);
        const q = iy * SX + ix;
        rn += amp * 0.5 * ((sc[q] * (1 - fx) + sc[q + 1] * fx) * (1 - fy) + (sc[q + SX] * (1 - fx) + sc[q + SX + 1] * fx) * fy);
      }
      // haze: two smooth fields, how bright and which way it leans between teal and violet
      const hx = x / HCX, hix = floor(hx), hy = y / HCY, hiy = floor(hy);
      let hfx = hx - hix, hfy = hy - hiy;
      hfx = hfx * hfx * (3 - 2 * hfx);
      hfy = hfy * hfy * (3 - 2 * hfy);
      const hq = hiy * HX + hix;
      const hb = (hz[hq] * (1 - hfx) + hz[hq + 1] * hfx) * (1 - hfy) + (hz[hq + HX] * (1 - hfx) + hz[hq + HX + 1] * hfx) * hfy;
      const hl = (hz[HN + hq] * (1 - hfx) + hz[HN + hq + 1] * hfx) * (1 - hfy) + (hz[HN + hq + HX] * (1 - hfx) + hz[HN + hq + HX + 1] * hfx) * hfy;
      const hv = 0.5 + 0.5 * hb, hc = hsv(S.hzH + 0.22 * hl, 0.85, 0.2 * hv * hv);
      // the haze lies in the troughs only: a ridge puts it out
      const pk = ra > rb ? (ra > rc ? ra : rc) : rb > rc ? rb : rc, hm = 1 - (pk > 0.5 ? 1 : 2 * pk);
      const tot = ra + rb + rc + rn;
      const gi = tot < 0 ? min(127, round(-tot * 127)) * 3 : 0;
      const ia = ra > 0 ? min(127, round(ra * 127)) * 3 : 0, ib = rb > 0 ? min(127, round(rb * 127)) * 3 : 0;
      const ic = rc > 0 ? min(127, round(rc * 127)) * 3 : 0, inn = rn > 0 ? min(127, round(rn * 127)) * 3 : 0;
      const R = GL[gi] + hc[0] * hm + br * (L0[ia] + L1[ib] + L2[ic] + LN[inn]);
      const G = GL[gi + 1] + hc[1] * hm + br * (L0[ia + 1] + L1[ib + 1] + L2[ic + 1] + LN[inn + 1]);
      const B = GL[gi + 2] + hc[2] * hm + br * (L0[ia + 2] + L1[ib + 2] + L2[ic + 2] + LN[inn + 2]);
      display.setPixel(x, y, round(cl(kn(R), 0, 1) * 255), round(cl(kn(G), 0, 1) * 255), round(cl(kn(B), 0, 1) * 255));
    }
  }
}
