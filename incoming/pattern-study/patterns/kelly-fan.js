// ===== Patternflow pattern =====
// Title:   Kelly Fan
// Family:  kellybet
// Idea:    Draft.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: draft
// Round:   320
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Edge=0..4, Pace=-1..1, Memory=-1..1
//
// Knob 1: Hue.
// Knob 2: Edge.
// Knob 3: Pace.
// Knob 4: Memory.

const W = 64, H = 128;
const { floor, abs, exp, sin, cos, sqrt, log, pow, asinh, max, min, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const N = 64;                 // stakes, one a column
const FMAX = 0.97;            // the stake of the last column
const GAM = 1.6;              // columns crowd toward small stakes: f = FMAX (x / 63)^GAM
const HR = 4096;              // rounds kept
const PREROLL = 6000;         // rounds played before the first picture
const LMIN = -12;             // the floor of a log, so a stake near 1 never reaches -infinity

const W0 = 5;                 // half width of the ridge, in columns, before luck
const PRE = 1 / 1.62;

// ---- hue turned by YIQ rotation -------------------------------------------------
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
function rot(c) {
  const y = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  const r = y + (c[0] - y) * PRE, g = y + (c[1] - y) * PRE, b = y + (c[2] - y) * PRE;
  return [
    cl(m00 * r + m01 * g + m02 * b, 0, 255),
    cl(m10 * r + m11 * g + m12 * b, 0, 255),
    cl(m20 * r + m21 * g + m22 * b, 0, 255),
  ];
}

// The ground a column stands on, and the light of the ridge on it, from a column that has lost money (0)
// to one that has beaten staying out (1).
const GROUND = [
  [0.00, 56, 52, 192],
  [0.25, 94, 52, 186],
  [0.42, 140, 50, 150],
  [0.50, 168, 50, 112],
  [0.62, 190, 62, 80],
  [0.80, 206, 78, 70],
  [1.00, 214, 96, 70],
];
const RIDGE = [
  [0.00, 110, 110, 255],
  [0.25, 160, 120, 255],
  [0.42, 232, 120, 232],
  [0.50, 255, 130, 170],
  [0.62, 255, 160, 110],
  [0.80, 255, 200, 80],
  [1.00, 255, 235, 140],
];
const NT = 128, NE = 32;
function ramp(stops, x) {
  let k = 0;
  while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
  const a = stops[k], b = stops[k + 1];
  const u = cl((x - a[0]) / (b[0] - a[0]), 0, 1);
  return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
}
function buildColours(st, hue) {
  setHue(hue);
  for (let i = 0; i <= NT; i++) {
    const g = ramp(GROUND, i / NT), r = ramp(RIDGE, i / NT);
    for (let j = 0; j <= NE; j++) {
      const e = j / NE;
      const c = rot([g[0] + (r[0] - g[0]) * e, g[1] + (r[1] - g[1]) * e, g[2] + (r[2] - g[2]) * e]);
      const o = (i * (NE + 1) + j) * 3;
      st.lut[o] = c[0]; st.lut[o + 1] = c[1]; st.lut[o + 2] = c[2];
    }
  }
  st.hueNow = hue;
}

// ---- the stakes ------------------------------------------------------------------
const FC = new Float64Array(N), LW = new Float64Array(N), LL = new Float64Array(N);
for (let c = 0; c < N; c++) {
  FC[c] = FMAX * pow(c / (N - 1), GAM);
  LW[c] = log(1 + FC[c]);
  LL[c] = max(LMIN, log(1 - FC[c]));
}
const xOf = (f) => (N - 1) * pow(f / FMAX, 1 / GAM);

const pOf = (k) => 0.52 + 0.065 * cl(k, 0, 4);
const tauOf = (k) => { const u = (cl(k, -1, 1) + 1) / 2; return 30 * pow(20, u * u * u); };
const rowsOf = (k) => 8 * pow(3.5, cl(k, -1, 1));
const rpwOf = (tau) => cl(tau / 18, 1.2, 28);

function initState() {
  return {
    L: new Float32Array(HR * N), S: new Float32Array(HR * N), B: new Float32Array(HR * N), fs: new Float32Array(HR),
    lut: new Float32Array((NT + 1) * (NE + 1) * 3), hueNow: -1,
    cur: new Float64Array(N), nr: 0, T: 0, clock: 0, wid: 1,
    p: 0.65, tau: 150, rows: 8, rpw: 2,
  };
}

function play(st) {
  const lam = exp(-1 / st.tau);
  const win = Math.random() < st.p;
  const cur = st.cur, o = (st.nr & (HR - 1)) * N;
  for (let c = 0; c < N; c++) {
    const v = lam * cur[c] + (win ? LW[c] : LL[c]);
    cur[c] = v;
    st.L[o + c] = v;
  }
  st.fs[st.nr & (HR - 1)] = 2 * st.p - 1;
  // the series is smoothed twice, by 1 2 1 over three rounds, so that no row shows one flip alone
  const n = st.nr, mk = HR - 1;
  if (n >= 2) {
    const a = ((n - 2) & mk) * N, b = ((n - 1) & mk) * N, d = (n & mk) * N;
    for (let c = 0; c < N; c++) st.S[b + c] = 0.25 * (st.L[a + c] + 2 * st.L[b + c] + st.L[d + c]);
  }
  if (n >= 4) {
    const a = ((n - 3) & mk) * N, b = ((n - 2) & mk) * N, d = ((n - 1) & mk) * N;
    for (let c = 0; c < N; c++) st.B[b + c] = 0.25 * (st.S[a + c] + 2 * st.S[b + c] + st.S[d + c]);
  }
  st.nr++;
}

// the edge and the memory each breathe a little round the knob, on sines that never line up
const edgeSway = (t) => 1 + 0.16 * sin(TAU * t / 23.3 + 0.7) + 0.12 * sin(TAU * t / 37.7 + 2.9) + 0.08 * sin(TAU * t / 61.9 + 4.4);
const tauSway = (t) => exp(0.22 * sin(TAU * t / 53.9 + 1.9) + 0.16 * sin(TAU * t / 89.3 + 5.0) + 0.1 * sin(TAU * t / 31.1 + 3.3));
const wSway = (t) => exp(0.2 * sin(TAU * t / 47.3 + 3.1) + 0.14 * sin(TAU * t / 79.9 + 0.6) + 0.08 * sin(TAU * t / 23.7 + 5.2));
const hueSway = (t) => 0.035 * sin(TAU * t / 59.3 + 0.2) + 0.025 * sin(TAU * t / 97.1 + 4.1);
const pSway = (k, t) => 0.5 + 0.5 * (2 * pOf(k) - 1) * edgeSway(t);

function advance(st, d, kv) {
  const sm = 1 - exp(-d / 0.3);
  st.clock += d;
  st.wid = wSway(st.clock);
  st.p += (pSway(kv[1], st.clock) - st.p) * sm;
  st.tau += (tauOf(kv[3]) * tauSway(st.clock) - st.tau) * sm;
  st.rows += (rowsOf(kv[2]) - st.rows) * sm;
  st.rpw += (rpwOf(st.tau) - st.rpw) * (1 - exp(-d / 0.8));
  st.T += d * st.rows * st.rpw;
  while (st.nr < floor(st.T) + 6) play(st);
}

// ---- hooks -----------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let st = params.st;
  if (!st) {
    st = params.st = initState();
    st.p = pSway(kv[1], 0); st.tau = tauOf(kv[3]) * tauSway(0); st.rows = rowsOf(kv[2]); st.rpw = rpwOf(st.tau);
    buildColours(st, kv[0] + hueSway(0));
    for (let k = 0; k < PREROLL; k++) play(st);
    st.T = st.nr - 5.5;
    return;
  }
  advance(st, cl(dt || 0, 0, 0.1), kv);
  const hue = kv[0] + hueSway(st.clock);
  if (abs(hue - st.hueNow) > 0.002) buildColours(st, hue);
}

// ---- drawing ---------------------------------------------------------------------
const LS = new Float64Array(N), DS = new Float64Array(N);
const THREAD = 0.2, TW = 1.3;
// A slow haze lies over the panel: 7 by 12 nodes 12 LED apart, each breathing on two sines of its own, smoothly joined.
// Where it is positive the picture is a little warmer and brighter, where it is negative a little cooler and dimmer.
const HAZE_B = 0.34, HAZE_T = 0.22;
const GX = 7, GY = 12, GS = 12;
const node = new Float32Array(GX * GY);
const nodeA = new Float32Array(GX * GY * 4), nodeP = new Float32Array(GX * GY * 4);
for (let i = 0; i < GX * GY; i++) {
  nodeA[i * 4] = 1 / (13 + 26 * frac(sin(i * 12.9898 + 1.3) * 43758.5453));
  nodeA[i * 4 + 1] = 1 / (21 + 50 * frac(sin(i * 78.233 + 2.1) * 43758.5453));
  nodeP[i * 4] = TAU * frac(sin(i * 39.346 + 3.7) * 43758.5453);
  nodeP[i * 4 + 1] = TAU * frac(sin(i * 11.135 + 5.9) * 43758.5453);
}
function frac(v) { return v - floor(v); }
const gx0 = new Int32Array(W), gxw = new Float32Array(W);
for (let x = 0; x < W; x++) { const u = x / GS; gx0[x] = floor(u); const f = u - gx0[x]; gxw[x] = f * f * (3 - 2 * f); }
const haze = new Float32Array(W);
const GRAIN = 0.05;
const ISTEP = new Float64Array(N);
for (let c = 0; c < N; c++) ISTEP[c] = 2 / max(0.02, LW[c] - LL[c]);

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st, L = st.B, lut = st.lut;
  const fstar = 2 * st.p - 1;
  const xs = xOf(max(fstar, 0.01));
  const gpp = st.p / ((1 + fstar) * (1 + fstar)) + (1 - st.p) / ((1 - fstar) * (1 - fstar));
  const dxdf = 0.625 * xs / max(fstar, 0.01);
  const sc = 0.5 * st.tau * gpp * (W0 * st.wid / dxdf) * (W0 * st.wid / dxdf);
  const s1 = sc, s2 = 3.5 * sc;
  const lstar = st.tau * (st.p * log(1 + fstar) + (1 - st.p) * log(1 - fstar));
  const cs = max(0.3, 0.25 * lstar);
  const aref = asinh(60 / cs);
  const lpos = max(lstar, 0.8);
  const TF = 0.8;
  const th = rot([225, 235, 255]), tr = th[0], tg = th[1], tb = th[2];
  for (let i = 0; i < GX * GY; i++) node[i] = 0.55 * sin(TAU * st.clock * nodeA[i * 4] + nodeP[i * 4]) + 0.45 * sin(TAU * st.clock * nodeA[i * 4 + 1] + nodeP[i * 4 + 1]);
  for (let y = 0; y < H; y++) {
    const v = y / GS, y0 = floor(v), yf = v - y0, yw = yf * yf * (3 - 2 * yf);
    for (let x = 0; x < W; x++) {
      const i0 = y0 * GX + gx0[x], xw = gxw[x];
      const top = node[i0] + (node[i0 + 1] - node[i0]) * xw, bot = node[i0 + GX] + (node[i0 + GX + 1] - node[i0 + GX]) * xw;
      haze[x] = top + (bot - top) * yw;
    }
    const tau = st.T - y * st.rpw;
    const n = floor(tau), a = tau - n;
    const a2 = a * a, a3 = a2 * a;
    const h00 = 2 * a3 - 3 * a2 + 1, h10 = a3 - 2 * a2 + a, h01 = -2 * a3 + 3 * a2, h11 = a3 - a2;
    const d00 = 6 * a2 - 6 * a, d10 = 3 * a2 - 4 * a + 1, d01 = -d00, d11 = 3 * a2 - 2 * a;
    const k = TF * 0.5;
    const wm = -k * h10, w0 = h00 - k * h11, w1 = h01 + k * h10, w2 = k * h11;
    const vm = -k * d10, v0 = d00 - k * d11, v1 = d01 + k * d10, v2 = k * d11;
    const om = ((n - 1) & (HR - 1)) * N, o0 = (n & (HR - 1)) * N, o1 = ((n + 1) & (HR - 1)) * N, o2 = ((n + 2) & (HR - 1)) * N;
    const ft = st.fs[n & (HR - 1)] * (1 - a) + st.fs[(n + 1) & (HR - 1)] * a;
    const xt = xOf(ft > 0.01 ? ft : 0.01);
    let M = -1e9;
    for (let c = 0; c < N; c++) {
      const A = L[om + c], B = L[o0 + c], C = L[o1 + c], D = L[o2 + c];
      const v = wm * A + w0 * B + w1 * C + w2 * D;
      LS[c] = v;
      DS[c] = vm * A + v0 * B + v1 * C + v2 * D;
      if (v > M) M = v;
    }
    for (let c = 0; c < N; c++) {
      const dl = LS[c] - M;
      const e = 0.62 * exp(dl / s1) + 0.38 * exp(dl / s2);
      let tx = DS[c] * 0.09 + GRAIN * DS[c] * ISTEP[c];
      tx = tx < -0.32 ? -0.32 : tx > 0.2 ? 0.2 : tx;
      const hz = haze[c] * (1 - 0.8 * e);
      const b = (1 + tx) * (1 + HAZE_B * (hz > 0 ? hz : 0.2 * hz));
      const lv = LS[c];
      let u = lv >= 0 ? lv / lpos : -asinh(-lv / cs) / aref;
      u += HAZE_T * 2 * hz;
      u = u < -1 ? -1 : u > 1 ? 1 : u;
      const j = (((0.5 + 0.5 * u) * NT + 0.5) | 0) * (NE + 1) + ((e * NE + 0.5) | 0);
      const o = j * 3;
      let r = lut[o] * b, g = lut[o + 1] * b, bl = lut[o + 2] * b;
      const dx = c - xt;
      if (dx < 3 && dx > -3) {
        const m = THREAD * exp(-0.5 * dx * dx / (TW * TW));
        r += (tr - r) * m; g += (tg - g) * m; bl += (tb - bl) * m;
      }
      display.setPixel(c, y, (r + 0.5) | 0, (g + 0.5) | 0, (bl + 0.5) | 0);
    }
  }
}
