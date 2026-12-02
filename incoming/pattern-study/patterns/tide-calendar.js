// ===== Patternflow pattern =====
// Title:   Tide Calendar
// Family:  harmonicsynthesis
// Idea:    A tide chart drawn as a raster, the water height at one port summed from nine tidal constituents and read at every clock hour of every day, 64 columns for the 24 hours and one row for each of 128 days scrolling up, so the high waters run as long slanting stripes that come 50 minutes later each day while the spring and neap beat swells and drains their contrast and a drifting port and a smooth weather surge keep the chart from repeating.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the harmonic analysis and prediction of tides (William Thomson, later Lord Kelvin, 1867) and his tide-predicting machine (1872), which added the cosines with pulleys, with the constituents named by Arthur Doodson (1921), from memory
// Round:   312
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Scroll=0.5..8, Diurnal=0..2, Surge=0..1
//
// Knob 1: Hue. Turns the palette round the wheel. At 0 low water is navy and high water pale sea-green, with teal between and a gold line along each crest.
// Knob 2: Scroll. 0.5 to 8 days a second, opening at 2. How fast the chart moves up the panel. At 2 a spring and neap cycle of 14.8 days takes about 7 seconds to pass.
// Knob 3: Diurnal. 0 to 2, opening at the bottom. The weight of the once-a-day constituents against the twice-a-day ones. At 0 the port is purely semidiurnal, two equal highs a day and a clean spring and neap beat. At 1 the two highs of a day are unequal and at 2 they merge into one broad high a day.
// Knob 4: Surge. 0 to 1, opening at 0.06. The size of the weather surge as a share of the tidal range. Low, the surge only shifts the stripes a little. At 1 storm surges a few days long heave whole bands of rows up and down.

const W = 64, H = 128;
const { floor, abs, exp, sqrt, sin, cos, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (x) => x - floor(x);

// ---- the chart ----------------------------------------------------------------
const HPC = 24 / W;                 // hours a column spans
const EPOCH = 7200;                 // hours before the chart starts, so every time is positive

// ---- the constituents: name, period in hours, relative amplitude, lag in hours, amplitude wander, lag wander
//   0 M2  1 S2  2 N2  3 K2  4 K1  5 O1  6 P1  7 Q1  8 M4
const NC = 9;
const PER = [12.4206, 12.0, 12.6583, 11.9672, 23.9345, 25.8193, 24.0659, 26.8684, 6.2103];
const AMP = [1.0, 0.35, 0.2, 0.1, 0.8, 0.55, 0.27, 0.11, 0.08];
const LAG0 = [1.1, 3.3, -1.4, 2.2, 4.3, -2.7, 5.1, 1.2, 0.5];
const RHO = [0.15, 0.55, 0.6, 0.6, 0.45, 0.45, 0.5, 0.5, 0.8];     // share of its amplitude it wanders by
const LAMBDA = [3.6, 3.4, 5.0, 4.0, 5.0, 6.0, 5.0, 5.0, 2.0];        // hours its lag wanders by
const OMEGA = PER.map((p) => TAU / p);
const DELTA = PER.map((p) => (TAU * HPC) / p);   // phase a column adds
const CD = DELTA.map(cos), SD = DELTA.map(sin);
const DIURNAL = [0, 0, 0, 0, 1, 1, 1, 1, 0];

// each parameter wanders on two plane waves over (day, time): rows and seconds, none of the periods in a ratio
const NP = 2 * NC + 2;
const WQA = [], WPA = [], WQB = [], WPB = [], WFA = [], WFB = [];
for (let p = 0; p < NP; p++) {
  WQA.push(45 + 50 * frac(p * 0.618034 + 0.1));
  WPA.push((p & 1 ? -1 : 1) * (45 + 95 * frac(p * 0.754878 + 0.3)));
  WQB.push(90 + 100 * frac(p * 0.569840 + 0.55));
  WPB.push((p & 2 ? -1 : 1) * (90 + 160 * frac(p * 0.414214 + 0.8)));
  WFA.push(TAU * frac(p * 0.381966 + 0.2));
  WFB.push(TAU * frac(p * 0.267949 + 0.6));
}
function wander(p, dc, t) {
  return 0.6 * sin(TAU * (dc / WQA[p] + t / WPA[p]) + WFA[p]) + 0.4 * sin(TAU * (dc / WQB[p] + t / WPB[p]) + WFB[p]);
}

// ---- the surge: two AR(1) chains in time, sampled every few hours and joined by cubic splines
const SL = { sp: 3, n: 2048, phi: exp(-3 / 84) };       // three and a half days to decay
const SF = { sp: 1.5, n: 4096, phi: exp(-1.5 / 10) };   // about ten hours
const SURGE_FAST = 0.3;

function gauss() {
  const u = 1 - Math.random(), v = Math.random();
  return sqrt(-2 * Math.log(u)) * cos(TAU * v);
}

function chainInit(c, T0) {
  c.a = new Float32Array(c.n);
  c.top = floor(T0 / c.sp) - 2;
  c.a[c.top % c.n] = gauss();
}
function chainTo(c, T) {
  const need = floor(T / c.sp) + 3;
  const k = sqrt(1 - c.phi * c.phi);
  while (c.top < need) {
    const prev = c.a[c.top % c.n];
    c.top++;
    c.a[c.top % c.n] = c.phi * prev + k * gauss();
  }
}

// ---- colour -------------------------------------------------------------------
// keys: where in the water level, hue, saturation, brightness of the brightest channel
const KEYS = [
  [0.00, 0.640, 0.92, 0.130],
  [0.30, 0.590, 0.92, 0.215],
  [0.55, 0.520, 0.88, 0.370],
  [0.78, 0.460, 0.68, 0.585],
  [1.00, 0.425, 0.30, 0.745],
];
const NL = 1024;
const lutR = new Uint8Array(NL + 1), lutG = new Uint8Array(NL + 1), lutB = new Uint8Array(NL + 1);
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// Catmull-Rom through the keys
function keyAt(x, col) {
  let i = 0;
  while (i < KEYS.length - 2 && x > KEYS[i + 1][0]) i++;
  const p1 = KEYS[i], p2 = KEYS[i + 1];
  const p0 = KEYS[i > 0 ? i - 1 : 0], p3 = KEYS[i + 2 < KEYS.length ? i + 2 : KEYS.length - 1];
  const u = (x - p1[0]) / (p2[0] - p1[0]);
  const a = p0[col], b = p1[col], c = p2[col], d = p3[col];
  return 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
}
function buildLut(hue) {
  for (let i = 0; i <= NL; i++) {
    const x = i / NL;
    hsv(keyAt(x, 1) + hue, cl(keyAt(x, 2), 0, 1), cl(keyAt(x, 3), 0, 1));
    lutR[i] = Math.round(255 * cr);
    lutG[i] = Math.round(255 * cg);
    lutB[i] = Math.round(255 * cb);
  }
}

export function setup(params) {
  params.st = null;
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.5, 8), cl(kv[2], 0, 2), cl(kv[3], 0, 1)];
}

function initState(params, kv) {
  const k = clampKnobs(kv);
  const st = {
    t: 0, day: 0, k, ks: k.slice(), hue: -1,
    gr: 0, gg: 0, gb: 0,
    sl: Object.assign({}, SL), sf: Object.assign({}, SF),
    amp: new Float64Array(NC), aw: new Float64Array(NC), aw2: new Float64Array(NC),
    C: new Float64Array(NC), S: new Float64Array(NC),
  };
  const T0 = EPOCH + 24 * (-128);
  chainInit(st.sl, T0);
  chainInit(st.sf, T0);
  chainTo(st.sl, EPOCH + 24 * 2);
  chainTo(st.sf, EPOCH + 24 * 2);
  params.st = st;
  return st;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  const a = 1 - exp(-d / 0.3);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.t += d;
  st.day += st.ks[1] * d;
  // the surge chains reach one day past the bottom row
  const Tmax = EPOCH + 24 * (st.day + 2);
  chainTo(st.sl, Tmax);
  chainTo(st.sf, Tmax);
  if (abs(st.ks[0] - st.hue) > 0.002) {
    buildLut(st.ks[0] + 0.0);
    st.hue = st.ks[0];
    hsv(0.105 + st.ks[0], 0.64, 0.79);
    st.gr = cr * 255; st.gg = cg * 255; st.gb = cb * 255;
  }
}

// Catmull-Rom value and slope of a chain at time T, the slope per hour
let sv = 0, sd = 0;
function chainAt(c, T) {
  const x = T / c.sp, n = floor(x), u = x - n;
  const a = c.a, m = c.n;
  const p0 = a[(n - 1) % m], p1 = a[n % m], p2 = a[(n + 1) % m], p3 = a[(n + 2) % m];
  const c1 = -p0 + p2, c2 = 2 * p0 - 5 * p1 + 4 * p2 - p3, c3 = -p0 + 3 * p1 - 3 * p2 + p3;
  sv = 0.5 * (2 * p1 + c1 * u + c2 * u * u + c3 * u * u * u);
  sd = (0.5 * (c1 + 2 * c2 * u + 3 * c3 * u * u)) / c.sp;
}

const HSCALE = 1.62;       // the water level that is full scale, in rms of the constituents

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (st.hue < 0) update(0, { knobValues: st.k }, params);
  const { amp, aw, aw2, C, S } = st;
  const D = st.ks[2];
  const surgeAmp = 0.15 + 0.6 * st.ks[3];
  const t = st.t;

  for (let y = 0; y < H; y++) {
    const dc = st.day - 127 + y;
    const T0 = EPOCH + 24 * dc + HPC * 0.5;
    // this row's port: amplitudes and lags as they stand at this day and moment
    let ss = 0;
    for (let i = 0; i < NC; i++) {
      let a = AMP[i] * (1 + RHO[i] * wander(i, dc, t));
      if (DIURNAL[i]) a *= D * (1 + 0.2 * wander(2 * NC, dc, t) + 0.2 * wander(2 * NC + 1, dc, t));
      const lag = LAG0[i] + LAMBDA[i] * wander(NC + i, dc, t);
      amp[i] = a;
      aw[i] = a * OMEGA[i];
      aw2[i] = a * OMEGA[i] * OMEGA[i];
      ss += a * a;
      const ph = TAU * frac((T0 - lag) / PER[i]);
      C[i] = cos(ph);
      S[i] = sin(ph);
    }
    const rms = sqrt(ss);
    const inv = 1 / (HSCALE * rms);
    const hppRef = 0.3 * rms * OMEGA[0] * OMEGA[0];
    for (let x = 0; x < W; x++) {
      let h = 0, hp = 0, hpp = 0;
      for (let i = 0; i < NC; i++) {
        const c = C[i], s = S[i];
        h += amp[i] * c;
        hp -= aw[i] * s;
        hpp -= aw2[i] * c;
        C[i] = c * CD[i] - s * SD[i];
        S[i] = s * CD[i] + c * SD[i];
      }
      const T = T0 + x * HPC;
      chainAt(st.sl, T);
      let sg = sv, sgd = sd;
      chainAt(st.sf, T);
      sg += SURGE_FAST * sv;
      sgd += SURGE_FAST * sd;
      h += surgeAmp * sg;
      hp += surgeAmp * sgd;
      let hn = h * inv;
      // soft ends so a storm surge saturates rather than clips
      const q = abs(hn);
      hn = hn / Math.pow(1 + q * q * q, 1 / 3);
      const v = 0.5 + 0.5 * hn;
      const li = Math.round(v * NL);
      let R = lutR[li], G = lutG[li], B = lutB[li];
      // the crest: where the slope passes through zero on the way down
      if (hpp < -hppRef * 0.05) {
        const dcol = (hp / hpp) / HPC;       // columns from the crest, positive when the crest lies ahead
        const ac = abs(dcol);
        if (ac < 3.2) {
          const g = sstep(0.05, 0.3, -hpp / hppRef) * sstep(0.52, 0.78, v);
          const wl = exp(-0.5 * (dcol * dcol) / 0.8) * g * 0.55;
          R += (st.gr - R) * wl;
          G += (st.gg - G) * wl;
          B += (st.gb - B) * wl;
        }
      }
      display.setPixel(x, y, R | 0, G | 0, B | 0);
    }
  }
}
