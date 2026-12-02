// ===== Patternflow pattern =====
// Title:   Analysis Cycle
// Family:  assimilation
// Idea:    Two rings of the same toy atmosphere, Lorenz's 40-variable 1996 model: the top ring is the hidden truth, forty coloured sectors of waves that drift round and never repeat, with a spark at every site where a noisy measurement arrives; the bottom ring is what a 24-member ensemble Kalman filter makes of those measurements, the ensemble mean in the same colours, a glowing halo whose width follows the ensemble's spread, a magenta band on the inner edge where it is wrong, and a rosette of the members inside, so that every half minute or so the network of measurements thins, gaps, goes dark and comes back, and you watch the estimate lose the truth and catch it again.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Lorenz 40-variable model (Edward Lorenz, 1996), stochastic ensemble Kalman filter (Geir Evensen, 1994; Houtekamer and Mitchell, 1998), Gaspari-Cohn localisation (Gregory Gaspari and Stephen Cohn, 1999), from memory, pattern round 295
// Round:   297
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Forcing=0..4, Sites=-1..1, Noise=-1..1
//
// Knob 1: Hue. Turns the whole palette round the wheel together, the diverging waves, the pale glow and the magenta error band. At 0 the low values are deep blue and cyan, the middle is pale lavender, the high values peach, amber and red, and the error band is magenta; at 0.5 the lows are yellow-green and the highs are teal and blue.
// Knob 2: Forcing. The constant F in the model, F = 6 + the knob: 6 at 0 (calmer, a small error doubles in 0.7 model time units), 8 at the opening value 2 (the classic chaotic setting, doubling in 0.4) and 10 at 4 (rougher, bigger swings, doubling in 0.3, so the spread grows back faster between analyses). The waves change character within a second or two.
// Knob 3: Sites. How many of the 40 variables are measured in a normal spell: none at -1 (the ensemble is never corrected, so the bottom ring drifts to a pale average with a full halo and a wide magenta band), 16 at -0.5, 32 at the opening value 0, all 40 at 1. The schedule keeps cutting that network: every other site, a gap over a quarter of the ring, one half of the ring only, and a dark spell of 14 to 26 s with no measurements at all.
// Knob 4: Noise. The standard deviation of the measurement error, which the sparks carry and the filter believes: 0.22 at -1 (the bottom ring hugs the truth, the halo is a thin rim), 1.15 at the opening value 0.06, 4.95 at 1 (the measurements are nearly useless: with every site measured the halo stays wide and the magenta band keeps flickering on).

const W = 64, H = 128, N = 40, NE = 24, TAU = 6.283185307179586;
const { floor, round, min, max, abs, exp, log, sqrt, sin, cos, pow, atan2, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const CX = 32, CYS = [31.5, 96.5]; // disc centres in LEDs, top (truth) and bottom (analysis)
const RIN = 18, ROUT = 27; // the coloured annulus
const SPEED = 0.85; // model time units a second (one unit is 5 days in Lorenz's reading)
const HMAX = 0.025; // longest RK4 step
const DTA = 0.05; // time between analyses (6 hours)
const LOCC = 3.2; // Gaspari-Cohn half-width in sites, so the gain is zero beyond 6.4 sites
const INFL = 1.08; // multiplicative inflation of the ensemble anomalies
const RC0 = 10, RC1 = 5; // the rosette: radius = RC0 + RC1 * value

// Gaspari-Cohn function of the distance in sites.
const GCW = new Float64Array(21);
for (let d = 0; d <= 20; d++) {
  const z = d / LOCC;
  let v = 0;
  if (z <= 1) v = -0.25 * z ** 5 + 0.5 * z ** 4 + 0.625 * z ** 3 - (5 / 3) * z * z + 1;
  else if (z <= 2) v = z ** 5 / 12 - 0.5 * z ** 4 + 0.625 * z ** 3 + (5 / 3) * z * z - 5 * z + 4 - 2 / (3 * z);
  GCW[d] = v < 0 ? 0 : v;
}
const P1 = new Uint8Array(N), M1 = new Uint8Array(N), M2 = new Uint8Array(N);
for (let k = 0; k < N; k++) {
  P1[k] = (k + 1) % N;
  M1[k] = (k + N - 1) % N;
  M2[k] = (k + N - 2) % N;
}

// Palette, low to high: deep blue, azure, cyan, pale lavender, peach, amber, red-orange.
const STOPS = [
  [0, 0.14, 0.22, 1], [0.17, 0.08, 0.5, 0.96], [0.33, 0.14, 0.76, 0.9], [0.5, 0.66, 0.68, 0.84],
  [0.62, 0.94, 0.7, 0.48], [0.78, 1, 0.52, 0.14], [0.92, 1, 0.3, 0.1], [1, 1, 0.2, 0.1],
];

function gauss() {
  return sqrt(-2 * log(1 - random())) * cos(TAU * random());
}
function hsv2(h, s, v, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const c = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  o[0] = c[0]; o[1] = c[1]; o[2] = c[2];
}
function buildLUT(lut, k0) {
  const o = [0, 0, 0];
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    let j = 0;
    while (j < STOPS.length - 2 && u > STOPS[j + 1][0]) j++;
    const a = STOPS[j], b = STOPS[j + 1], t = cl((u - a[0]) / (b[0] - a[0]), 0, 1);
    const r = a[1] + (b[1] - a[1]) * t, g = a[2] + (b[2] - a[2]) * t, bl = a[3] + (b[3] - a[3]) * t;
    const mx = max(r, g, bl), mn = min(r, g, bl), dd = mx - mn;
    let h = 0;
    if (dd > 1e-6) {
      if (mx === r) h = ((g - bl) / dd + 6) % 6;
      else if (mx === g) h = (bl - r) / dd + 2;
      else h = (r - g) / dd + 4;
      h /= 6;
    }
    h = (h + k0) % 1;
    // dim orange, yellow and olive read as brown on the LEDs: those hues are lit stronger and a little paler
    const wb = sm(0.015, 0.06, h) * (1 - sm(0.2, 0.3, h)), lift = 1 + 0.55 * wb;
    hsv2(h, (mx > 0 ? dd / mx : 0) * (1 - 0.2 * wb), mx, o);
    lut[i * 3] = o[0] * lift;
    lut[i * 3 + 1] = o[1] * lift;
    lut[i * 3 + 2] = o[2] * lift;
  }
}

// ---- geometry: for each disc, every LED within 32.6 of its centre, with its radius and the four sites that a periodic cubic passes through ----
function mkGeo(cy, y0) {
  const L = [];
  for (let ty = 0; ty < 64; ty++)
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - CX, dy = y0 + ty + 0.5 - cy, r = sqrt(dx * dx + dy * dy);
      if (r <= 32.6) L.push([(y0 + ty) * W + x, r, atan2(dy, dx)]);
    }
  const n = L.length;
  const g = {
    n, pix: new Int32Array(n), r: new Float32Array(n), I: new Uint8Array(4 * n), w: new Float32Array(4 * n), d: new Float32Array(4 * n),
    c1: new Float32Array(n), s1: new Float32Array(n), c2: new Float32Array(n), s2: new Float32Array(n),
  };
  for (let i = 0; i < n; i++) {
    const [pix, r, an] = L[i];
    let u = ((an + Math.PI / 2) / TAU) * N - 0.5;
    u = ((u % N) + N) % N;
    const k0 = floor(u), f = u - k0, f2 = f * f, f3 = f2 * f;
    g.pix[i] = pix;
    g.r[i] = r;
    for (let j = 0; j < 4; j++) g.I[4 * i + j] = (k0 - 1 + j + N) % N;
    g.w[4 * i] = (-f3 + 2 * f2 - f) / 2;
    g.w[4 * i + 1] = (3 * f3 - 5 * f2 + 2) / 2;
    g.w[4 * i + 2] = (-3 * f3 + 4 * f2 + f) / 2;
    g.w[4 * i + 3] = (f3 - f2) / 2;
    g.d[4 * i] = (-3 * f2 + 4 * f - 1) / 2;
    g.d[4 * i + 1] = (9 * f2 - 10 * f) / 2;
    g.d[4 * i + 2] = (-9 * f2 + 8 * f + 1) / 2;
    g.d[4 * i + 3] = (3 * f2 - 2 * f) / 2;
    const ph = ((u + 0.5) / N) * TAU;
    g.c1[i] = cos(ph); g.s1[i] = sin(ph); g.c2[i] = cos(2 * ph); g.s2[i] = sin(2 * ph);
  }
  return g;
}
const GEO = [mkGeo(CYS[0], 0), mkGeo(CYS[1], 64)];

// Slow drifts of the faint ground: [x wave number, y wave number, angular rate, phase]; periods 61, 83, 109 and 47 s.
const WV = [[0.07, 0.045, TAU / 61, 0.4], [-0.05, 0.06, TAU / 83, 2.9], [0.035, -0.08, TAU / 109, 4.7], [0.09, 0.02, TAU / 47, 1.6]];

export function setup(params) {
  const ens = new Float64Array(NE * N), mv = [];
  for (let m = 0; m < NE; m++) mv.push(ens.subarray(m * N, m * N + N));
  const sc = () => ({ a: new Float64Array(N), b: new Float64Array(N), c: new Float64Array(N), d: new Float64Array(N), t: new Float64Array(N) });
  params.s = {
    k: [0, 2, 0, 0.06], t: 0, warm: false, T: 0, Ta: DTA, F: 8, sig: 1, clock: 0,
    truth: new Float64Array(N), ens, mv, w: sc(), mean: new Float64Array(N), av: new Float64Array(NE), pv: new Float64Array(NE),
    nT: new Float32Array(N), nA: new Float32Array(N), sw: new Float32Array(N), er: new Float32Array(N), swD: new Float32Array(N), erD: new Float32Array(N), seen: false, nM: new Float32Array(NE * N),
    net: { type: 0, until: 40, off: 0 }, mask: new Uint8Array(N), maskKey: -1, nobs: 0,
    sa: new Float32Array(N), sAge: new Float32Array(N).fill(9), sCool: new Float32Array(N), sCol: new Float32Array(N),
    lut: new Float32Array(256 * 3), lutK: -9, buf: new Float32Array(W * H * 3),
    sx: new Float32Array(W * 4), cx: new Float32Array(W * 4), ry: new Float32Array(H * 4), rz: new Float32Array(H * 4),
  };
  const S = params.s;
  for (let k = 0; k < N; k++) S.truth[k] = 8 + (k === 0 ? 0.01 : 0);
}

// ---- the model ----
function tend(x, F, o) {
  for (let k = 0; k < N; k++) o[k] = (x[P1[k]] - x[M2[k]]) * x[M1[k]] - x[k] + F;
}
function rk4(x, F, h, w) {
  const a = w.a, b = w.b, c = w.c, d = w.d, t = w.t;
  tend(x, F, a);
  for (let k = 0; k < N; k++) t[k] = x[k] + 0.5 * h * a[k];
  tend(t, F, b);
  for (let k = 0; k < N; k++) t[k] = x[k] + 0.5 * h * b[k];
  tend(t, F, c);
  for (let k = 0; k < N; k++) t[k] = x[k] + h * c[k];
  tend(t, F, d);
  const h6 = h / 6;
  for (let k = 0; k < N; k++) x[k] += h6 * (a[k] + 2 * b[k] + 2 * c[k] + d[k]);
}

// A member that is not a number or has left every plausible range is rebuilt from the mean of the others plus noise.
function guard(S) {
  const mv = S.mv, mean = S.mean;
  let bad = null, good = 0;
  mean.fill(0);
  for (let m = 0; m < NE; m++) {
    const x = mv[m];
    let ok = true;
    for (let k = 0; k < N; k++) if (!(abs(x[k]) < 30)) { ok = false; break; }
    if (ok) {
      good++;
      for (let k = 0; k < N; k++) mean[k] += x[k];
    } else (bad || (bad = [])).push(m);
  }
  const x = S.truth;
  for (let k = 0; k < N; k++) if (!(abs(x[k]) < 30)) x[k] = cl(x[k] || 0, -30, 30);
  if (!bad) return;
  for (let k = 0; k < N; k++) mean[k] = good ? mean[k] / good : S.F * 0.3;
  for (const m of bad) for (let k = 0; k < N; k++) mv[m][k] = mean[k] + gauss();
}

// Stochastic EnKF, observations taken one at a time (every observed site is a direct reading of one variable), perturbed
// observations, Gaspari-Cohn localisation, multiplicative inflation that fades out once a site's spread is near the climate.
function analyse(S, sig, spark) {
  const mv = S.mv, mean = S.mean, a = S.av, pert = S.pv, truth = S.truth, mask = S.mask;
  const cap = 0.9 * (0.385 * S.F + 0.5);
  for (let k = 0; k < N; k++) {
    let s = 0;
    for (let m = 0; m < NE; m++) s += mv[m][k];
    mean[k] = s / NE;
    let v = 0;
    for (let m = 0; m < NE; m++) v += (mv[m][k] - mean[k]) ** 2;
    const lam = 1 + (INFL - 1) * cl((cap - sqrt(v / (NE - 1))) / 1.5, 0, 1);
    for (let m = 0; m < NE; m++) mv[m][k] = mean[k] + lam * (mv[m][k] - mean[k]);
  }
  for (let j = 0; j < N; j++) {
    if (!mask[j]) continue;
    let ms = 0;
    for (let m = 0; m < NE; m++) ms += mv[m][j];
    ms /= NE;
    let vs = 0;
    for (let m = 0; m < NE; m++) {
      a[m] = mv[m][j] - ms;
      vs += a[m] * a[m];
    }
    vs /= NE - 1;
    const y = truth[j] + sig * gauss();
    let pm = 0;
    for (let m = 0; m < NE; m++) {
      pert[m] = gauss() * sig;
      pm += pert[m];
    }
    pm /= NE;
    for (let m = 0; m < NE; m++) pert[m] -= pm;
    const den = vs + sig * sig;
    for (let d = -6; d <= 6; d++) {
      const rho = GCW[d < 0 ? -d : d];
      if (rho <= 0) continue;
      const i = (j + d + N) % N;
      let mi = 0;
      for (let m = 0; m < NE; m++) mi += mv[m][i];
      mi /= NE;
      let cv = 0;
      for (let m = 0; m < NE; m++) cv += (mv[m][i] - mi) * a[m];
      const K = (rho * cv) / ((NE - 1) * den);
      for (let m = 0; m < NE; m++) mv[m][i] += K * (y + pert[m] - mv[m][j]);
    }
    if (spark && S.sCool[j] <= 0) {
      S.sa[j] = 0.72 + 0.28 * min(1, abs(y - ms) / (2 * sig + 0.5));
      S.sAge[j] = 0;
      S.sCol[j] = nrm(S, y);
      S.sCool[j] = 0.4 + 0.9 * random();
    }
  }
  guard(S);
}

const nrm = (S, x) => cl((x - (0.145 * S.F + 1.2)) / (2.2 * (0.385 * S.F + 0.5)), -1, 1);

// ---- the observing network ----
function nextNet(S) {
  const n = S.net, prev = n.type, r = random();
  let type;
  if (prev === 3) type = 0;
  else if (prev === 0) type = r < 0.22 ? 1 : r < 0.47 ? 2 : r < 0.8 ? 3 : 4;
  else type = r < 0.5 ? 0 : r < 0.75 ? 3 : r < 0.88 ? (prev === 1 ? 2 : 1) : prev === 4 ? 2 : 4;
  n.type = type;
  n.off = floor(random() * N);
  n.until = S.clock + (type === 0 ? 26 + 36 * random() : type === 3 ? 14 + 12 * random() : 22 + 26 * random());
}
function evenly(m, n, off) {
  for (let i = 0; i < N; i++) {
    const a = (i + off) % N;
    if (floor(((i + 1) * n) / N) > floor((i * n) / N)) m[a] = 1;
  }
}
function buildMask(S, c) {
  const m = S.mask, type = S.net.type, off = S.net.off;
  m.fill(0);
  if (type === 0) evenly(m, round(40 * c), off);
  else if (type === 1) evenly(m, round(20 * c), off);
  else if (type === 2) {
    evenly(m, round(40 * c), 0);
    for (let i = 0; i < 10; i++) m[(off + i) % N] = 0;
  } else if (type === 4) {
    evenly(m, round(40 * c), 0);
    for (let i = 0; i < 20; i++) m[(off + 20 + i) % N] = 0;
  }
  let c0 = 0;
  for (let i = 0; i < N; i++) c0 += m[i];
  S.nobs = c0;
}
const density = (k) => (k < 0 ? 0.8 * (1 + k) : 0.8 + 0.2 * k);

// Truth and ensemble advance together; the analysis runs whenever the model clock reaches the next 0.05.
function advance(S, span, spark) {
  const F = S.F;
  let rem = span;
  while (rem > 1e-9) {
    const h = min(rem, S.Ta - S.T, HMAX);
    rk4(S.truth, F, h, S.w);
    for (let m = 0; m < NE; m++) rk4(S.mv[m], F, h, S.w);
    S.T += h;
    rem -= h;
    if (S.T >= S.Ta - 1e-9) {
      S.Ta += DTA;
      analyse(S, S.sig, spark);
    }
  }
  guard(S);
}

function warm(S) {
  S.warm = true;
  // 20 time units for the truth to leave its starting point, then the filter learns it with every site measured
  for (let i = 0; i < 800; i++) rk4(S.truth, S.F, HMAX, S.w);
  for (let m = 0; m < NE; m++) for (let k = 0; k < N; k++) S.mv[m][k] = S.truth[k] + 2 * gauss();
  S.mask.fill(1);
  S.Ta = S.T + DTA;
  advance(S, 8, false);
  S.net.type = 0;
  S.net.until = 22 + 18 * random();
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  S.F = 6 + cl(kn[1], 0, 4);
  S.sig = 1.05 * exp(1.55 * cl(kn[3], -1, 1));
  if (!S.warm) warm(S);
  S.t += d;
  S.clock += d;
  if (S.clock > S.net.until) nextNet(S);
  const c = density(cl(kn[2], -1, 1)), key = S.net.type * 100000 + S.net.off * 1000 + round(c * 400);
  if (key !== S.maskKey) {
    S.maskKey = key;
    buildMask(S, c);
  }
  for (let k = 0; k < N; k++) {
    S.sAge[k] += d;
    S.sCool[k] -= d;
  }
  advance(S, d * SPEED, true);

  // what the picture needs, normalised to -1..1
  const mean = S.mean, ens = S.ens;
  for (let k = 0; k < N; k++) {
    let s = 0;
    for (let m = 0; m < NE; m++) s += ens[m * N + k];
    mean[k] = s / NE;
    let v = 0;
    for (let m = 0; m < NE; m++) v += (ens[m * N + k] - mean[k]) ** 2;
    S.nT[k] = nrm(S, S.truth[k]);
    S.nA[k] = nrm(S, mean[k]);
    S.sw[k] = sqrt(v / (NE - 1));
    S.er[k] = abs(mean[k] - S.truth[k]);
    for (let m = 0; m < NE; m++) S.nM[m * N + k] = nrm(S, ens[m * N + k]);
    // what the halo and the band show eases: quick to widen, slow to settle, so the snap back after an analysis can be seen
    if (!S.seen) {
      S.swD[k] = S.sw[k];
      S.erD[k] = S.er[k];
    } else {
      S.swD[k] += (S.sw[k] - S.swD[k]) * (1 - exp(-d / (S.sw[k] > S.swD[k] ? 0.12 : 0.45)));
      S.erD[k] += (S.er[k] - S.erD[k]) * (1 - exp(-d / (S.er[k] > S.erD[k] ? 0.12 : 0.45)));
    }
  }
  S.seen = true;
}

function splat(buf, x, y, r, g, b, a, s2) {
  const R = Math.ceil(2.6 * sqrt(s2));
  for (let py = max(0, floor(y - R)); py <= min(H - 1, floor(y + R)); py++) {
    const dy = py + 0.5 - y;
    for (let px = max(0, floor(x - R)); px <= min(W - 1, floor(x + R)); px++) {
      const dx = px + 0.5 - x, w = exp(-(dx * dx + dy * dy) / (2 * s2)) * a, p = (py * W + px) * 3;
      buf[p] += r * w;
      buf[p + 1] += g * w;
      buf[p + 2] += b * w;
    }
  }
}
const knee = (v) => (v <= 0 ? 0 : v < 0.62 ? v : 0.62 + 0.38 * (1 - exp(-(v - 0.62) / 0.38)));
const line = (d, hw) => {
  const t = d / hw;
  return t < 1 ? (1 - t * t) * (1 - t * t) : 0;
};

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const buf = S.buf, lut = S.lut, t = S.t, k0 = S.k[0];
  if (S.lutK !== k0) {
    buildLUT(lut, k0);
    S.lutK = k0;
  }
  const pale = [0, 0, 0], mag = [0, 0, 0], ind = [0, 0, 0];
  hsv2(0.62 + k0, 0.25, 1, pale);
  hsv2(0.86 + k0, 0.82, 1, mag);
  hsv2(0.68 + k0, 0.72, 1, ind);

  // faint indigo ground that wanders: four plane waves on their own beats
  const sx = S.sx, cx = S.cx, ry = S.ry, rz = S.rz;
  for (let w = 0; w < 4; w++) {
    for (let x = 0; x < W; x++) {
      sx[w * W + x] = sin(WV[w][0] * x + WV[w][2] * t + WV[w][3]);
      cx[w * W + x] = cos(WV[w][0] * x + WV[w][2] * t + WV[w][3]);
    }
    for (let y = 0; y < H; y++) {
      ry[w * H + y] = sin(WV[w][1] * y);
      rz[w * H + y] = cos(WV[w][1] * y);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let w = 0; w < 4; w++) v += sx[w * W + x] * rz[w * H + y] + cx[w * W + x] * ry[w * H + y];
      const gb = max(0.06, 0.13 + 0.025 * v), p = (y * W + x) * 3;
      buf[p] = ind[0] * gb;
      buf[p + 1] = ind[1] * gb;
      buf[p + 2] = ind[2] * gb;
    }
  }

  for (let di = 0; di < 2; di++) drawDisc(S, di, lut, pale, mag);

  // sparks: the measurement arriving (top) and the analysis taking it in (bottom)
  for (let k = 0; k < N; k++) {
    const age = S.sAge[k];
    if (age >= 0.42 || !S.mask[k]) continue;
    const f = 1 - age / 0.42, b = S.sa[k] * f * f;
    const li = round((0.5 + 0.5 * S.sCol[k]) * 255) * 3, an = ((k + 0.5) / N) * TAU - Math.PI / 2, ca = cos(an), sa = sin(an);
    const R0 = ROUT + 2.5;
    splat(buf, CX + R0 * ca, CYS[0] + R0 * sa, lut[li] * 0.4 + 0.6, lut[li + 1] * 0.4 + 0.6, lut[li + 2] * 0.4 + 0.6, 1.25 * b, 1.2);
    splat(buf, CX + R0 * ca, CYS[0] + R0 * sa, lut[li], lut[li + 1], lut[li + 2], 0.2 * b, 3);
    const R1 = ROUT + 0.2;
    splat(buf, CX + R1 * ca, CYS[1] + R1 * sa, pale[0] * 0.7 + 0.3, pale[1] * 0.7 + 0.3, pale[2] * 0.7 + 0.3, 0.9 * b, 1.5);
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, round(knee(buf[p]) * 255), round(knee(buf[p + 1]) * 255), round(knee(buf[p + 2]) * 255));
    }
}

function drawDisc(S, di, lut, pale, mag) {
  const g = GEO[di], n = g.n, buf = S.buf, I = g.I, w = g.w, dw = g.d;
  const bottom = di === 1, nf = bottom ? S.nA : S.nT, sw = S.swD, er = S.erD, nM = S.nM;
  // site values for the halo width and the error band, and the two lowest Fourier modes of the field for the inner glow
  const hw = new Float32Array(N), en = new Float32Array(N);
  let a0 = 0, a1 = 0, b1 = 0, a2 = 0, b2 = 0;
  for (let k = 0; k < N; k++) {
    hw[k] = bottom ? 0.9 + 3.6 * (1 - exp(-sw[k] / 0.7)) : 1.3;
    en[k] = bottom ? sm(0.2, 2.3, er[k]) : 0;
    const ph = ((k + 0.5) / N) * TAU, v = nf[k];
    a0 += v;
    a1 += v * cos(ph);
    b1 += v * sin(ph);
    a2 += v * cos(2 * ph);
    b2 += v * sin(2 * ph);
  }
  a0 /= N; a1 *= 2 / N; b1 *= 2 / N; a2 *= 2 / N; b2 *= 2 / N;
  for (let i = 0; i < n; i++) {
    const r = g.r[i], i0 = I[4 * i], i1 = I[4 * i + 1], i2 = I[4 * i + 2], i3 = I[4 * i + 3];
    const w0 = w[4 * i], w1 = w[4 * i + 1], w2 = w[4 * i + 2], w3 = w[4 * i + 3];
    const p = g.pix[i] * 3;
    const nv = cl(nf[i0] * w0 + nf[i1] * w1 + nf[i2] * w2 + nf[i3] * w3, -1, 1);
    const li = round((0.5 + 0.5 * nv) * 255) * 3;
    let cr = 0, cg = 0, cb = 0;
    if (r < RIN + 0.8) {
      // inside: a glow in the low waves of the field, brighter toward the ring, and the rosette on top of it
      const lp = cl(a0 + a1 * g.c1[i] + b1 * g.s1[i] + a2 * g.c2[i] + b2 * g.s2[i], -1, 1), lj = round((0.5 + 0.5 * lp) * 255) * 3;
      const gl = (0.1 + 0.12 * (r / RIN) * (r / RIN)) * (1 - sm(RIN - 1, RIN + 0.8, r));
      cr = lut[lj] * gl;
      cg = lut[lj + 1] * gl;
      cb = lut[lj + 2] * gl;
      if (r < RIN - 0.5) {
        let ro = 0;
        if (!bottom) {
          const rc = RC0 + RC1 * nv, dn = nf[i0] * dw[4 * i] + nf[i1] * dw[4 * i + 1] + nf[i2] * dw[4 * i + 2] + nf[i3] * dw[4 * i + 3];
          const sl = min(1.6, abs((RC1 * dn * N) / TAU / r)), dd = abs(r - rc) / sqrt(1 + sl * sl);
          ro = min(1, line(dd, 2.1) + 0.2 * line(dd, 4.4));
        } else {
          let sum = 0;
          for (let m = 0; m < NE; m++) {
            const o = m * N, v0 = nM[o + i0], v1 = nM[o + i1], v2 = nM[o + i2], v3 = nM[o + i3];
            const rc = RC0 + RC1 * (v0 * w0 + v1 * w1 + v2 * w2 + v3 * w3), dn = v0 * dw[4 * i] + v1 * dw[4 * i + 1] + v2 * dw[4 * i + 2] + v3 * dw[4 * i + 3];
            const sl = min(1.6, abs((RC1 * dn * N) / TAU / r)), dd = abs(r - rc) / sqrt(1 + sl * sl);
            sum += line(dd, 1.9);
          }
          ro = 1 - exp(-0.085 * sum);
        }
        const k1 = 0.2;
        cr += (lut[li] * (1 - k1) + k1) * ro * 0.7;
        cg += (lut[li + 1] * (1 - k1) + k1) * ro * 0.7;
        cb += (lut[li + 2] * (1 - k1) + k1) * ro * 0.7;
      }
    }
    if (r > RIN - 1.2 && r < ROUT + 1.2) {
      // the ring itself, a little dimmer toward both edges so it reads as a lit tube
      const A = sm(RIN - 1, RIN + 0.6, r) * (1 - sm(ROUT - 0.6, ROUT + 0.9, r));
      const rr = (r - 22.5) / 5.6, B = (0.44 + 0.56 * max(0, 1 - rr * rr)) * 0.74 * A;
      let fr = lut[li] * B, fg = lut[li + 1] * B, fb = lut[li + 2] * B;
      if (bottom) {
        // magenta where the analysis is far from the truth, thicker the larger the error
        const e = en[i0] * w0 + en[i1] * w1 + en[i2] * w2 + en[i3] * w3, ee = cl(e, 0, 1);
        const mk = ee * (1 - sm(RIN + 0.4, RIN + 1.5 + 4.2 * ee, r)) * A * 0.9;
        const mb = 0.55 + 0.45 * B;
        fr = fr * (1 - mk) + mag[0] * mb * mk;
        fg = fg * (1 - mk) + mag[1] * mb * mk;
        fb = fb * (1 - mk) + mag[2] * mb * mk;
      }
      cr += fr; cg += fg; cb += fb;
    }
    if (r > ROUT - 0.5) {
      const ro = r - ROUT;
      if (!bottom) {
        // truth: a thin rim only, nothing uncertain about it
        const rim = exp(-((ro - 0.7) / 1.1) * ((ro - 0.7) / 1.1)) * 0.34 * sm(-0.5, 0.3, ro);
        cr += (pale[0] * 0.5 + lut[li] * 0.5) * rim;
        cg += (pale[1] * 0.5 + lut[li + 1] * 0.5) * rim;
        cb += (pale[2] * 0.5 + lut[li + 2] * 0.5) * rim;
      } else {
        // analysis: the halo, as wide as the ensemble's spread
        const wd = cl(hw[i0] * w0 + hw[i1] * w1 + hw[i2] * w2 + hw[i3] * w3, 0.8, 4.6), tt = max(0, ro) / wd;
        const hv = tt < 1 ? pow(1 - tt, 1.05) : 0, hk = sm(-0.5, 0.3, ro);
        const core = exp(-((ro - 0.6) / 1.1) * ((ro - 0.6) / 1.1)) * 0.22;
        const hr = (lut[li] * 0.55 + pale[0] * 0.45), hg = (lut[li + 1] * 0.55 + pale[1] * 0.45), hb = (lut[li + 2] * 0.55 + pale[2] * 0.45);
        const a = (0.8 * hv + core) * hk;
        cr += hr * a; cg += hg * a; cb += hb * a;
      }
    }
    // the ground only shows outside the ring
    const gf = 1 - 0.8 * (1 - sm(ROUT - 1.5, ROUT + 0.5, r));
    buf[p] = buf[p] * gf + cr;
    buf[p + 1] = buf[p + 1] * gf + cg;
    buf[p + 2] = buf[p + 2] * gf + cb;
  }
}
