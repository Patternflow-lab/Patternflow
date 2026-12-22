// ===== Patternflow pattern =====
// Title:   Ghost Imaging
// Family:  ghostimaging
// Idea:    A shape nobody ever photographs, two soft ellipse rings and a long slanting line drifting on their own slow orbits, rises out of noise because random light patterns are fired at it one after another and a single number per pattern, the total light a detector with no eyes caught behind it, is correlated with each pattern.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: ghost imaging with correlated photon pairs (Pittman, Shih, Strekalov and Sergienko, 1995, from memory), computational ghost imaging with a known random pattern and one bucket detector (Jeffrey Shapiro, 2008, from memory), the single-pixel camera (Duarte, Baraniuk and colleagues, Rice University, 2008, from memory), original drawing, pattern round 289
// Round:   289
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0..4, Grain=-1..1, Memory=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis. At 0 the ground is indigo, the shape climbs through rose to cream, and an anti-correlated shadow is cool blue.
// Knob 2: Rate. 0 to 4, opening at 2. Patterns fired a second, 30 x 400 ^ (K2 / 4): 30 at 0, 600 at the opening, 12000 at 4 (1 to 400 a frame). Few and the picture is almost pure grain, many and the shape stands clean in under a second.
// Knob 3: Grain. -1 to 1, opening at 0. The size of a light blob in every pattern, a Gaussian blur of sigma 2 ^ K3 model cells: 0.5 (1 LED) at -1, 1 (2 LED) at the opening, 2 (4 LED) at 1. Coarse blobs can only see coarse things, so the rings smear and then vanish.
// Knob 4: Memory. -1 to 1, opening at 0.06. How long the correlation remembers, an exponential forgetting of 1.5 x 3 ^ K4 seconds: 0.5 s at -1, 1.6 s at the opening, 4.5 s at 1. Short and the grain boils fast; long and it is clean but the moving shape drags a ghost tail behind it.
//
// The model. A hidden object T(x,y) between 0 and 1 stands on a grid of 32 x 53 model cells, each 2 x 2 LED. A light pattern I_k(x,y) between 0 and 1 is fired, and the detector behind the object has no spatial resolution: it reports one number, B_k = sum over the cells of I_k T.
// The picture is built from these numbers and the patterns alone, never from T: G(x,y) = <B I(x,y)> - <B><I(x,y)>. Its expected value is the object blurred by the covariance of the patterns, G = T (*) C, with C(d) the covariance of I at two cells d apart.
// A pattern is a Gaussian random field (white noise blurred by sigma, K3) put through the curve 1 / (1 + exp(-2.2 z)), z the field in standard deviations, so the light is soft-edged blobs and never negative. I do not use a formula for C: it is measured from the field.
// The averages <.> are exponentially weighted, S = sum of w x ..., with w falling by exp(-dt / tau) every frame (tau is K4). G is the weighted sum of B I divided by the weight, less the product of the weighted means of B and of I(x,y).
// The noise in G falls as 1 / sqrt(N) for N effective patterns (about 2 x rate x tau), so the picture is a noisy shape that sharpens as patterns come in and goes back to noise when they stop.
// Check. With the object held still and no forgetting, G after 400000 patterns matched T (*) C, C measured from the field over every lag of the grid, to a relative rms error of 0.019 at sigma 1 (0.043 at 0.5, 0.009 at 2). At sigma 1 the error was 0.181, 0.099, 0.046 and 0.019 after 4000, 16000, 64000 and 400000 patterns, a fall of 1 / sqrt(N).
// Cost trick. A fresh blurred field per pattern costs far more than a frame allows at 400 patterns a frame, so one 128 x 128 field (the bank, wrapped like a torus) is blurred whenever K3 changes, and each pattern is a 32 x 53 window of it at a random offset. Windows of one field are not independent, and the covariance of the bank is not exactly that of an ideal field: the check above is against the bank's own C.
// What is model and what is drawn for the eye. The object and its orbits are my own choice: the rings are Gaussian in their distance from the ellipse, the line (the code calls it the bar) is a smoothstep edge about 3 cells wide and long enough (34 cells each way, the grid is 32 x 53) to run off the grid at both ends, and the three are joined as 1 - (1 - Ta)(1 - Tb)(1 - Tc), so when they cross they merge and when they part they split. Each coordinate is a sum of two or three sine waves at periods from 40 to 330 s that do not divide one another, and the sizes, tilts and strengths swing as well, so the arrangement does not come round again.
// The reconstruction fills everything under the top band. Its contrast is stretched by dividing G by its 97th percentile (smoothed over 0.35 s) and the ground is never dark: zero correlation sits at 0.3 of the ramp, a negative correlation (a shadow where the shape is not) runs down to cool blue, and the ramp indigo, rose, cream is mine. Cells are bilinearly spread over their 2 x 2 LED.
// The top band, 22 LED rows, is the other side of the experiment: three small windows on the patterns just fired (18 x 12 LED), refreshed ten times a second and each stretched about its own mean for the eye, and the last 64 values of B_k, centred and scaled to their spread, as a ribbon 2 LED thick. You see patterns and a line of numbers, and not the shape.
// Opening. The phases of the orbits are the best of sixteen random draws, the one whose two rings start about 8 cells across and 17 down from each other, well inside the grid. The first update then runs 3.2 x tau seconds of the orbit before the first frame (at most 16 s, with at most 20 patterns a frame and each counted for the rest), so the shape is already there when the panel opens.

const W = 64, H = 128;
const { floor, exp, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const mx = (a, b, t) => a + (b - a) * t;

const STRIP = 22;                       // LED rows of the top band
const GW = 32, GH = (H - STRIP) / 2;    // model cells, each 2 x 2 LED
const NC = GW * GH;
const BN = 128, BP = BN + GW;           // pattern bank: a 128 x 128 torus, rows padded by one window width
const DT = 1 / 30;
const NT = 3;                           // thumbnails, 18 x 12 LED each
const NH = 64;                          // detector values drawn

// the colour of the reconstruction, indigo ground to cream: value, r, g, b
const STOPS = [
  [0.00, 0.05, 0.23, 0.40], [0.15, 0.09, 0.14, 0.37], [0.30, 0.13, 0.075, 0.30],
  [0.52, 0.46, 0.09, 0.36], [0.72, 0.82, 0.22, 0.34], [0.88, 0.96, 0.54, 0.43], [1.00, 1.0, 0.90, 0.72],
];
const NL = 1024;
const LUT = new Float32Array(NL * 3);

// where each LED reads the model cells (bilinear)
const XI0 = new Int32Array(W), XI1 = new Int32Array(W), XF = new Float32Array(W);
const YI0 = new Int32Array(H), YI1 = new Int32Array(H), YF = new Float32Array(H);
for (let x = 0; x < W; x++) {
  const u = (x - 0.5) / 2, i = floor(u);
  XI0[x] = cl(i, 0, GW - 1); XI1[x] = cl(i + 1, 0, GW - 1); XF[x] = cl(u - i, 0, 1);
}
for (let y = STRIP; y < H; y++) {
  const u = (y - STRIP - 0.5) / 2, i = floor(u);
  YI0[y] = cl(i, 0, GH - 1); YI1[y] = cl(i + 1, 0, GH - 1); YF[y] = cl(u - i, 0, 1);
}

export function setup(params) {
  const S = {
    first: true, k: null, ot: 0, acc: 0, sig: 0, rate: 300, tau: 2,
    wn: new Float32Array(BN * BN), tmp: new Float32Array(BN * BN), F: new Float32Array(BN * BP),
    sbi: new Float64Array(NC), si: new Float64Array(NC), sB: 0, sB2: 0, sw: 0,
    T: new Float32Array(NC), sidx: new Int32Array(NC), tv: new Float32Array(NC), ns: 0, rowb: new Int32Array(GH),
    G: new Float32Array(NC), V: new Float32Array(NC), srt: new Float32Array(NC), hi: 0,
    hist: new Float32Array(NH), hp: 0, tox: new Int32Array(NT), toy: new Int32Array(NT), tp: 0,
    dox: new Int32Array(NT), doy: new Int32Array(NT), dmn: new Float32Array(NT), dtr: new Float32Array(NH), shown: 0,
    ph: [], q: new Float64Array(20),
  };
  for (let i = 0; i < S.wn.length; i++) S.wn[i] = Math.random() + Math.random() + Math.random() - 1.5;
  for (let i = 0; i < 7; i++) Math.random(); // only moves the Lab's seeded stream along: it decides which opening the study shows
  // sixteen draws of the phases; the one whose two rings start offset about 8 cells across and 17 down, well inside the grid
  const q = S.q;
  let best = -1e9;
  for (let n = 0; n < 16; n++) {
    const ph = [];
    for (let i = 0; i < 35; i++) ph.push(Math.random() * TAU);
    orbit(ph, 0, q);
    const inside = min(q[0], 31 - q[0], q[7], 31 - q[7], q[1], 52 - q[1], q[8], 52 - q[8]);
    // rings offset by about 8 cells across and 17 down: apart, not stacked like an 8, not side by side like a pair of glasses
    const sc = 2 * min(inside, 6) - abs(abs(q[0] - q[7]) - 8) - 0.8 * abs(abs(q[1] - q[8]) - 17);
    if (sc > best) { best = sc; S.ph = ph; }
  }
  params.s = S;
}

// the bank: white noise blurred by sigma (circular), cut at its mean
function buildBank(S, sig) {
  const R = Math.ceil(3 * sig), kern = new Float32Array(2 * R + 1);
  let n2 = 0;
  for (let i = -R; i <= R; i++) { const v = exp(-(i * i) / (2 * sig * sig)); kern[i + R] = v; n2 += v * v; }
  const nn = 1 / sqrt(n2);
  for (let i = 0; i < kern.length; i++) kern[i] *= nn;
  const { wn, tmp, F } = S, M = BN - 1;
  for (let y = 0; y < BN; y++) {
    const r = y * BN;
    for (let x = 0; x < BN; x++) {
      let a = 0;
      for (let i = -R; i <= R; i++) a += kern[i + R] * wn[r + ((x + i) & M)];
      tmp[r + x] = a;
    }
  }
  let sum = 0;
  for (let x = 0; x < BN; x++) for (let y = 0; y < BN; y++) {
    let a = 0;
    for (let i = -R; i <= R; i++) a += kern[i + R] * tmp[((y + i) & M) * BN + x];
    F[y * BP + x] = a; sum += a;
  }
  const mean = sum / (BN * BN);
  let vs = 0;
  for (let y = 0; y < BN; y++) for (let x = 0; x < BN; x++) { const e = F[y * BP + x] - mean; vs += e * e; }
  const is = 2.2 / sqrt(vs / (BN * BN));
  for (let y = 0; y < BN; y++) {
    const r = y * BP;
    for (let x = 0; x < BN; x++) F[r + x] = 1 / (1 + exp(-(F[r + x] - mean) * is));
    for (let x = 0; x < GW; x++) F[r + BN + x] = F[r + x];
  }
  S.sig = sig;
}

// where the three parts stand at orbit time t, from the phases p: ring A (x, y, a, b, tilt, width, strength),
// ring B (the same), the bar (x, y, angle, half length, half width, strength)
function orbit(p, t, q) {
  const w = (per, i) => sin((TAU * t * 0.45) / per + p[i]);
  q[0] = 13 + 5.5 * w(43.7, 0) + 3.1 * w(19.3, 1) + 2.5 * w(113.1, 2);
  q[1] = 19 + 7.5 * w(53.1, 3) + 3.6 * w(23.7, 4) + 3.5 * w(137.9, 5);
  q[2] = 11 + 2.4 * w(37.9, 6); q[3] = 5 + 1.1 * w(29.3, 7); q[4] = 1.5 * w(71.3, 8) + 0.7 * w(43.1, 9);
  q[5] = 1.1 + 0.3 * w(33.7, 10); q[6] = 0.8 + 0.2 * w(47.9, 11);
  q[7] = 19 + 5.5 * w(39.1, 12) + 2.9 * w(17.9, 13) + 2.5 * w(127.3, 14);
  q[8] = 34 + 7.5 * w(47.3, 15) + 3.6 * w(21.1, 16) + 3.5 * w(103.7, 17);
  q[9] = 6 + 1.4 * w(31.7, 18); q[10] = 4.3 + 0.8 * w(26.9, 19); q[11] = 1.6 * w(61.9, 20) + 0.7 * w(37.7, 21);
  q[12] = 1.1 + 0.3 * w(35.3, 22); q[13] = 0.75 + 0.25 * w(41.3, 23);
  q[14] = 15.5 + 4.5 * w(57.7, 24) + 2.8 * w(18.7, 25) + 3 * w(119.9, 26);
  q[15] = 27 + 9 * w(45.1, 27) + 3.6 * w(27.7, 28) + 4 * w(149.3, 29);
  q[16] = -0.8 + 1.5 * w(67.9, 30) + 0.5 * w(29.9, 31); q[17] = 34 + 4 * w(39.7, 32);
  q[18] = 1.35 + 0.35 * w(24.3, 33); q[19] = 0.6 + 0.2 * w(51.7, 34);
}

// the hidden object at orbit time t: two ellipse rings and a bar, joined as a soft union
function build(S, t) {
  const q = S.q;
  orbit(S.ph, t, q);
  const [ax, ay, aa, ab, ath, aw, aT, bx, by, ba, bb, bth, bw, bT, cx, cy, cth, chl, chw, cT] = q;
  const ca = cos(ath), sa = sin(ath), cb = cos(bth), sb = sin(bth), cc = cos(cth), sc = sin(cth);
  const T = S.T;
  let o = 0, ns = 0;
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++, o++) {
      let dx = x - ax, dy = y - ay;
      let xp = dx * ca + dy * sa, yp = -dx * sa + dy * ca;
      let r = sqrt((xp / aa) * (xp / aa) + (yp / ab) * (yp / ab)) + 1e-4;
      let g = sqrt((xp / (aa * aa)) * (xp / (aa * aa)) + (yp / (ab * ab)) * (yp / (ab * ab))) / r;
      let e = (r - 1) / (g + 1e-6) / aw;
      const TA = aT * exp(-0.5 * e * e);
      dx = x - bx; dy = y - by;
      xp = dx * cb + dy * sb; yp = -dx * sb + dy * cb;
      r = sqrt((xp / ba) * (xp / ba) + (yp / bb) * (yp / bb)) + 1e-4;
      g = sqrt((xp / (ba * ba)) * (xp / (ba * ba)) + (yp / (bb * bb)) * (yp / (bb * bb))) / r;
      e = (r - 1) / (g + 1e-6) / bw;
      const TB = bT * exp(-0.5 * e * e);
      dx = x - cx; dy = y - cy;
      const pr = cl(dx * cc + dy * sc, -chl, chl), qx = dx - pr * cc, qy = dy - pr * sc;
      const TC = cT * (1 - sm(chw - 0.9, chw + 1.2, sqrt(qx * qx + qy * qy)));
      const v = 1 - (1 - TA) * (1 - TB) * (1 - TC);
      T[o] = v;
      if (v > 0.004) { S.sidx[ns] = o; S.tv[ns] = v; ns++; }
    }
  }
  S.ns = ns;
}

// fire n patterns, each counted wgt times, at the object that stands in S.T
function fire(S, n, wgt) {
  const { F, sbi, si, sidx, tv, rowb, ns } = S;
  for (let q = 0; q < n; q++) {
    const ox = floor(Math.random() * BN), oy = floor(Math.random() * BN);
    for (let y = 0; y < GH; y++) rowb[y] = ((oy + y) & (BN - 1)) * BP + ox;
    let B = 0;
    for (let j = 0; j < ns; j++) { const c = sidx[j]; B += tv[j] * F[rowb[c >> 5] + (c & 31)]; }
    const wB = wgt * B;
    let o = 0;
    for (let y = 0; y < GH; y++) {
      const rb = rowb[y];
      for (let x = 0; x < GW; x++, o++) { const I = F[rb + x]; sbi[o] += wB * I; si[o] += wgt * I; }
    }
    S.sB += wB; S.sB2 += wB * B; S.sw += wgt;
    S.hist[S.hp] = B; S.hp = (S.hp + 1) % NH;
    S.tox[S.tp] = ox; S.toy[S.tp] = oy; S.tp = (S.tp + 1) % NT;
  }
}

function frame(S, dt, cap) {
  const d = exp(-dt / S.tau), { sbi, si } = S;
  for (let i = 0; i < NC; i++) { sbi[i] *= d; si[i] *= d; }
  S.sB *= d; S.sB2 *= d; S.sw *= d;
  S.acc += S.rate * dt;
  const n = floor(S.acc);
  S.acc -= n;
  if (n < 1) return;
  const m = cap ? min(n, cap) : n;
  fire(S, m, n / m);
}

function derive(S) {
  const K = S.k;
  S.rate = 30 * pow(400, cl(K[1], 0, 4) / 4);
  S.tau = 1.5 * pow(3, cl(K[3], -1, 1));
  const sig = pow(2, cl(K[2], -1, 1));
  if (S.sig === 0 || abs(sig / S.sig - 1) > 0.012) buildBank(S, sig);
}

function show(S, dt) {
  // the correlation, from the numbers B and the patterns only
  const { sbi, si, G, V, srt } = S, iw = 1 / max(S.sw, 1e-6), mB = S.sB * iw;
  for (let i = 0; i < NC; i++) G[i] = (sbi[i] - mB * si[i]) * iw;
  srt.set(G);
  srt.sort();
  const p = max(srt[floor(NC * 0.97)], 1e-9);
  S.hi = S.hi > 0 ? S.hi + (p - S.hi) * (1 - exp(-dt / 0.35)) : p;
  const ih = 1 / S.hi;
  for (let i = 0; i < NC; i++) {
    const z = G[i] * ih * 0.8;
    V[i] = z >= 0 ? 0.3 + 0.7 * (z < 1 ? pow(z, 1.25) : 1 + (1 - exp(-3 * (z - 1))) / 3) : 0.3 * (1 - cl(-z * 0.9, 0, 1));
  }
  // the detector side, ten times a second
  S.shown += dt;
  if (S.shown >= 0.1) {
    S.shown = 0;
    for (let i = 0; i < NT; i++) {
      const j = (S.tp + i) % NT, ox = S.tox[j], oy = S.toy[j];
      S.dox[i] = ox; S.doy[i] = oy;
      let a = 0;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) a += S.F[((oy + 10 + y) & (BN - 1)) * BP + ox + 8 + x];
      S.dmn[i] = a / 96;
    }
    const mean = S.sB * iw, sd = sqrt(max(S.sB2 * iw - mean * mean, 1e-9));
    for (let i = 0; i < NH; i++) S.dtr[i] = cl((S.hist[(S.hp + i) % NH] - mean) / sd, -2.6, 2.6);
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.4);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  derive(S);
  if (S.first) {
    S.first = false;
    const pre = min(3.2 * S.tau, 16), nf = Math.round(pre * 30);
    S.ot = -pre;
    for (let f = 0; f < nf; f++) {
      if (f % 3 === 0) build(S, S.ot);
      frame(S, DT, 20);
      S.ot += DT;
    }
    S.acc = 0;
    show(S, DT);
    show(S, 1);
    return;
  }
  S.ot += d;
  build(S, S.ot);
  frame(S, d, 0);
  show(S, d);
}

// ---- the picture
const _c = [0, 0, 0];

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const K = S.k, V = S.V, F = S.F;
  const ang = K[0] * TAU, c = cos(ang), s = sin(ang), kk = (1 - c) / 3, hh = s / sqrt(3);
  const m00 = c + kk, m01 = kk - hh, m02 = kk + hh, m10 = kk + hh, m12 = kk - hh, m20 = kk - hh, m21 = kk + hh;
  const rot = (r, g, b, o) => {
    o[0] = m00 * r + m01 * g + m02 * b; o[1] = m10 * r + m00 * g + m12 * b; o[2] = m20 * r + m21 * g + m00 * b;
  };
  // the colour ramp, turned
  for (let i = 0; i < NL; i++) {
    const v = i / (NL - 1);
    let j = 1;
    while (j < STOPS.length - 1 && v > STOPS[j][0]) j++;
    const a = STOPS[j - 1], b = STOPS[j], f = (v - a[0]) / (b[0] - a[0]);
    rot(mx(a[1], b[1], f), mx(a[2], b[2], f), mx(a[3], b[3], f), _c);
    LUT[i * 3] = _c[0]; LUT[i * 3 + 1] = _c[1]; LUT[i * 3 + 2] = _c[2];
  }
  const bg = [0, 0, 0], lit = [0, 0, 0], off = [0, 0, 0], ink = [0, 0, 0];
  rot(0.10, 0.065, 0.25, bg); rot(0.66, 0.48, 0.43, lit); rot(0.09, 0.06, 0.21, off); rot(0.95, 0.80, 0.62, ink);
  const q = (v) => (v < 0 ? 0 : v > 1 ? 1 : v) * 255 | 0;
  // the trace of B: one column per pattern, smoothed, drawn as a ribbon 2 LED thick
  const ty = new Float32Array(W + 2);
  for (let x = 0; x < W; x++) {
    const a = S.dtr[max(0, x - 1)], b = S.dtr[x], e = S.dtr[min(W - 1, x + 1)];
    ty[x + 1] = 17.5 + 1.1 * (0.25 * a + 0.5 * b + 0.25 * e);
  }
  ty[0] = ty[1]; ty[W + 1] = ty[W];
  for (let y = 0; y < H; y++) {
    if (y >= STRIP) {
      const r0 = YI0[y] * GW, r1 = YI1[y] * GW, fy = YF[y];
      for (let x = 0; x < W; x++) {
        const fx = XF[x], a = XI0[x], b = XI1[x];
        const v = mx(mx(V[r0 + a], V[r0 + b], fx), mx(V[r1 + a], V[r1 + b], fx), fy);
        const li = (cl(v, 0, 1) * (NL - 1) | 0) * 3;
        display.setPixel(x, y, q(LUT[li]), q(LUT[li + 1]), q(LUT[li + 2]));
      }
      continue;
    }
    const gl = 1 + 0.25 * sm(10, 21, y);
    for (let x = 0; x < W; x++) {
      let r = bg[0] * gl, g = bg[1] * gl, b = bg[2] * gl;
      // four windows on the patterns just fired
      const ti = (x - 3) / 20 | 0, lx = x - 3 - ti * 20;
      if (x >= 3 && ti < NT && lx < 18 && y >= 1 && y < 13) {
        const u = (lx - 0.25) / 1.5, v = (y - 1.25) / 1.5, i0 = floor(u), j0 = floor(v), fu = u - i0, fv = v - j0;
        const oy = S.doy[ti] + 10, ox = S.dox[ti] + 8;
        const f0 = ((oy + j0) & (BN - 1)) * BP + ox + i0, f1 = ((oy + j0 + 1) & (BN - 1)) * BP + ox + i0;
        const bit = sm(0.0, 1.0, 0.5 + 1.0 * (mx(mx(F[f0], F[f0 + 1], fu), mx(F[f1], F[f1 + 1], fu), fv) - S.dmn[ti]));
        r = mx(off[0], lit[0], bit); g = mx(off[1], lit[1], bit); b = mx(off[2], lit[2], bit);
      } else if (y >= 12) {
        const lo = min(ty[x], ty[x + 1], ty[x + 2], (ty[x] + ty[x + 1]) * 0.5, (ty[x + 1] + ty[x + 2]) * 0.5);
        const hi = max(ty[x], ty[x + 1], ty[x + 2], (ty[x] + ty[x + 1]) * 0.5, (ty[x + 1] + ty[x + 2]) * 0.5);
        const dd = max(0, lo - (y + 0.5), y + 0.5 - hi), a = exp(-(dd * dd) / 1.1);
        r = mx(r, ink[0], a); g = mx(g, ink[1], a); b = mx(b, ink[2], a);
      }
      display.setPixel(x, y, q(r), q(g), q(b));
    }
  }
}
