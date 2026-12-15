// ===== Patternflow pattern =====
// Title:   Kelly Fan
// Family:  kellybet
// Idea:    A coin that lands heads 52 to 78 times in 100 is tossed over and over, 64 columns bet 0 to 97 % of their bankroll on it with the very same tosses, and the panel shows their log bankrolls with time running down, so that a gold ridge wanders about the Kelly stake 2p - 1, a cliff stands to its right where betting too much turns a good coin into ruin, and violet lies beyond it.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Kelly criterion, the stake that makes the log of a bankroll grow fastest (J. L. Kelly Jr., A New Interpretation of Information Rate, Bell System Technical Journal, 1956, from memory); its use at the blackjack table and in the market (Edward O. Thorp, Beat the Dealer, 1962, and later papers, from memory); the growth rate p ln(1 + f) + (1 - p) ln(1 - f) and the larger stake at which it falls back to zero (as Thorp sets it out, from memory); common random numbers, one stream of draws for every case that is compared (a standard device of simulation, from memory). Original here: the leaky log bankroll, the time axis that holds tau / 18 rounds to a row, the ridge shading, the ground and ridge colours, the thread at the theoretical stake, the slow sways and the haze; pattern round 320.
// Round:   320
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Edge=0..4, Pace=-1..1, Memory=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns every colour round the wheel with its brightness kept. At 0 the ridge is pale gold, the ground beside it coral that goes to rose at the left edge, and the columns that have lost money are violet going to indigo. At 0.25 the ridge is lilac on violet with a dark green ruin, at 0.5 it is pale blue on teal, at 0.75 pale lime on olive with a wine ruin, and at 1 the wheel is back where it began. The hue also sways about the knob by up to 0.06 on two sines of 59 and 97 s.
// Knob 2: Edge. 0 to 4, opening at 2. The coin's chance of heads is p = 0.52 + 0.065 x knob, so the Kelly stake f* = 2p - 1 is 0.04 at 0, 0.30 where it opens and 0.56 at 4. The stake at which the growth rate falls back to zero is 0.08, 0.56 and 0.90 at those three settings. The columns are spaced as f = 0.97 (x / 63)^1.6, so the ridge stands in column 9, 30 and 45 and that boundary in column 13, 45 and 60. At 0 the panel is mostly violet and the ridge, which wanders between the left edge and column 25, goes between rose and gold, because a 4 % edge is hardly worth having; at 4 the panel is warm from edge to edge and the violet is a strip of a few columns. The edge breathes: f* is multiplied by 1 plus up to 0.36 either way, on three sines of 23, 38 and 62 s.
// Knob 3: Pace. -1 to 1, opening at 0. How fast the rows scroll, 10 x 3.5^knob rows a second: 2.9 at -1, 10 where it opens and 35 at 1. At 10 the 128 rows take 12.8 s to cross the panel, at 35 they take 3.7 s. The coin is tossed rows a second times rounds a row, which is 26 times a second at the opening (see Memory) and up to 980 at the far end.
// Knob 4: Memory. -1 to 1, opening at 0.06. How long a column remembers, as tau = 30 x 20^(u^3) rounds with u = (knob + 1) / 2: 30 rounds at -1, 47 where it opens, 106 at 0.5 and 600 at 1. A row holds tau / 18 rounds (never more than 28), so the panel always shows about seven memory times, from 213 rounds at 30 to 3584 at 600. Short memory gives a restless ridge: in one picture it ranges over 35 columns at 30 rounds and 25 at the opening. Long memory gives a smooth band that ranges over 8 columns at 600 and sits within about a column of f*. tau itself breathes by a factor of up to 1.6 either way on sines of 31, 54 and 89 s.
//
// The model. Each round one coin is tossed. It lands heads with chance p, and a bet on it pays even money. Column x stakes the fraction f = 0.97 (x / 63)^1.6 of its bankroll, so column 0 stakes nothing, column 30 stakes 0.30 and column 63 stakes 0.97. All 64 columns are played with the same toss: the columns differ by their stake and by nothing else. Each column keeps L, the log of its bankroll against staying out, and each round it becomes L exp(-1/tau) + ln(1 + f) after heads and L exp(-1/tau) + ln(1 - f) after tails, with ln(1 - f) held at -12 or above so that a stake near 1 never reaches minus infinity (the last column's is -3.5, so the clamp never acts). The factor exp(-1/tau) is the forgetting: L is a sum over about the last tau rounds, so it never grows without end and never dies. On average L = tau g(f), g(f) = p ln(1 + f) + (1 - p) ln(1 - f), Kelly's growth rate. It is 0 at f = 0, tops out at f* = 2p - 1, falls back to 0 at a stake f_c a little under twice f* for a small edge and is negative beyond: a column that stakes more than f_c loses money although every single bet it makes has positive expectation. Under f* it grows slowly. Luck sits on top. L fluctuates about its mean by sqrt(p (1 - p) tau / 2) x ln((1 + f) / (1 - f)), which at f* = 0.30 is 1.4 against a mean of 2.1 for tau = 47, and 5.1 against 27 for tau = 600. So with a short memory the best column is mostly the luckiest and the ridge wanders, and with a long one it settles on f*. Because the tosses are common, L of every column is the same mix of two numbers that all columns share, the leaky count of rounds and the leaky count of heads. The state of the whole panel at any moment is the value of one number.
// What is drawn. The 64 columns are the 64 stakes, 0 at the left. The newest round is at the top and each row below it is tau / 18 rounds older, so 128 rows hold 128 tau / 18 rounds. The series goes through two one-pole filters, each 0.45 of a row wide and at least 0.9 rounds, so that a row never shows one toss alone, and a cubic is laid between rounds, so that the scroll is smooth at any pace. The brightness of a column in a row is e = 0.62 exp(d / s) + 0.38 exp(d / 3.5 s), with d the distance of its L below the best L of that row and s set so that, without luck, the ridge falls to 1/e five columns either side of f*. That is s = tau |g''(f*)| / 2 x (5 w / (dx/df))^2, where dx/df is how many columns a unit of stake takes at f* and w is a width that sways between 0.66 and 1.5 on sines of 24, 47 and 80 s. A column never goes quiet: the ground colour is always on. The colour comes from two ramps, a ground ramp that is dim and a ridge ramp that is bright, and e mixes the first into the second. Where u = L / L* (L* = tau g(f*), at least 0.8) is above 0 the ground goes from rose at 0 through coral to orange at 1 and the ridge from pink through amber to a pale gold. Where L is below 0 both go to violet and then indigo by asinh(-L / c) / asinh(60 / c), c a quarter of L* and at least 0.3, so the ruin side shades over many columns and not at one. A thread of pale blue-white, 1.3 columns wide, is laid at the theoretical f* of the round each row shows, with 20 % of its colour, so that luck and theory can be read side by side. No channel goes above 228. The ridge reads as a gold band about 10 columns wide, the profit region as a warm field to its left, and the ruin as a serrated edge, then violet. Every colour is written as it should look on the panel and sent out with its chroma divided by the panel's 1.62.
// Where the code departs from the maths. L is forgotten with a time constant, where Kelly's growth rate is an average over all of time, so the picture shows an exponentially weighted growth that is never settled. The brightness scale s comes from the theory of the curve (its curvature at f*) and not from the data, so that the ridge has the same width whatever the edge and the memory are; the brief for the picture gave a fixed scale. The colour of a column mixes a ground and a ridge colour and is not a dimmed copy of one colour, because a dimmed gold is brown on this panel. Rows hold tau / 18 rounds, and tau is 30 to 600, so a row holds 1.7 to 28 rounds and no single toss can be seen, only what a run of them did: this is a picture of the ridge's path, not of the tosses. Pace is a speed in rows a second and not in rounds a second, because a round is a different length of time whenever the memory is. A column staking 0.97 loses 97 % of what it has on every tails, so the last columns are ruin whatever the luck. The stakes are spaced as a power of 1.6 so that small stakes, where the ridge stands for a small edge, get columns. The sways of the edge, the memory, the width and the hue, and the haze, are not part of any model. Without them the picture failed the study's recurrence measure at 0.2 to 0.3, where 0.4 is the floor: the whole panel is one number and a path of it, and two moments twenty seconds apart came near each other. The sways move that number about on 11 sines and the haze adds a field of 84 nodes of its own, which brought the measure to 0.44 and above. The haze is 7 by 12 nodes 12 LED apart, each breathing on two sines of 13 to 39 s and 21 to 71 s, joined smoothly; where it is positive it lifts the picture by up to 40 % and moves its colour toward the warm end, where it is negative it dims by 8 % and moves it by half as much the other way, and it is weighted by 1 - 0.8 e so that the ridge keeps a fifth of it. Edge acts on the tosses still to come, so a turn shows as the ridge walking to its new stake from the top, in about 2 s at the opening. Memory acts on them too and also stretches the whole record at once, since a row holds tau / 18 rounds. The first 6000 rounds are played before the first picture, with the knobs as given, so that a column has already forgotten its start.

const W = 64, H = 128;
const { floor, abs, exp, sin, cos, log, pow, asinh, max, PI } = Math;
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
const CAP = 228;              // no channel goes above this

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
  [0.50, 182, 60, 122],
  [0.62, 204, 72, 96],
  [0.80, 214, 86, 74],
  [1.00, 220, 104, 74],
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
const rowsOf = (k) => 10 * pow(3.5, cl(k, -1, 1));
const rpwOf = (tau) => cl(tau / 18, 1.2, 28);

function initState() {
  return {
    B: new Float32Array(HR * N), s1: new Float64Array(N), s2: new Float64Array(N), fs: new Float32Array(HR),
    lut: new Float32Array((NT + 1) * (NE + 1) * 3), hueNow: -1,
    cur: new Float64Array(N), nr: 0, T: 0, clock: 0, wid: 1,
    p: 0.65, tau: 150, rows: 10, rpw: 2,
  };
}

function play(st) {
  const lam = exp(-1 / st.tau);
  const win = Math.random() < st.p;
  const cur = st.cur;
  for (let c = 0; c < N; c++) {
    const v = lam * cur[c] + (win ? LW[c] : LL[c]);
    cur[c] = v;
  }
  st.fs[st.nr & (HR - 1)] = 2 * st.p - 1;
  // what the rows show is the series run through two one-pole filters a row wide, so a row never shows one flip alone
  const n = st.nr, k = 1 - exp(-1 / max(0.9, 0.45 * st.rpw)), s1 = st.s1, s2 = st.s2, ob = (n & (HR - 1)) * N;
  for (let c = 0; c < N; c++) {
    s1[c] += (cur[c] - s1[c]) * k;
    s2[c] += (s1[c] - s2[c]) * k;
    st.B[ob + c] = s2[c];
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
  while (st.nr < floor(st.T) + 4) play(st);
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
    st.T = st.nr - 4.5;
    return;
  }
  advance(st, cl(dt || 0, 0, 0.1), kv);
  const hue = kv[0] + hueSway(st.clock);
  if (abs(hue - st.hueNow) > 0.002) buildColours(st, hue);
}

// ---- drawing ---------------------------------------------------------------------
const LS = new Float64Array(N);
const THREAD = 0.2, TW = 1.3;
// A slow haze lies over the panel: 7 by 12 nodes 12 LED apart, each breathing on two sines of its own, smoothly joined.
// Where it is positive the picture is a little warmer and brighter, where it is negative a little cooler and dimmer.
const HAZE_B = 0.40, HAZE_T = 0.30;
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
    const vy = y / GS, y0 = floor(vy), yf = vy - y0, yw = yf * yf * (3 - 2 * yf);
    for (let x = 0; x < W; x++) {
      const i0 = y0 * GX + gx0[x], xw = gxw[x];
      const top = node[i0] + (node[i0 + 1] - node[i0]) * xw, bot = node[i0 + GX] + (node[i0 + GX + 1] - node[i0 + GX]) * xw;
      haze[x] = top + (bot - top) * yw;
    }
    const tau = st.T - y * st.rpw;
    const n = floor(tau), a = tau - n;
    const a2 = a * a, a3 = a2 * a;
    const h00 = 2 * a3 - 3 * a2 + 1, h10 = a3 - 2 * a2 + a, h01 = -2 * a3 + 3 * a2, h11 = a3 - a2;
    const k = TF * 0.5;
    const wm = -k * h10, w0 = h00 - k * h11, w1 = h01 + k * h10, w2 = k * h11;
    const om = ((n - 1) & (HR - 1)) * N, o0 = (n & (HR - 1)) * N, o1 = ((n + 1) & (HR - 1)) * N, o2 = ((n + 2) & (HR - 1)) * N;
    const ft = st.fs[n & (HR - 1)] * (1 - a) + st.fs[(n + 1) & (HR - 1)] * a;
    const xt = xOf(ft > 0.01 ? ft : 0.01);
    let M = -1e9;
    for (let c = 0; c < N; c++) {
      const A = L[om + c], B = L[o0 + c], C = L[o1 + c], D = L[o2 + c];
      const v = wm * A + w0 * B + w1 * C + w2 * D;
      LS[c] = v;
      if (v > M) M = v;
    }
    for (let c = 0; c < N; c++) {
      const dl = LS[c] - M;
      const e = 0.62 * exp(dl / s1) + 0.38 * exp(dl / s2);
      const hz = haze[c] * (1 - 0.8 * e);
      const b = 1 + HAZE_B * (hz > 0 ? hz : 0.2 * hz);
      const lv = LS[c];
      let u = lv >= 0 ? lv / lpos : -asinh(-lv / cs) / aref;
      u += HAZE_T * 2 * (hz > 0 ? hz : 0.5 * hz);
      u = u < -1 ? -1 : u > 1 ? 1 : u;
      const j = (((0.5 + 0.5 * u) * NT + 0.5) | 0) * (NE + 1) + ((e * NE + 0.5) | 0);
      const o = j * 3;
      let r = lut[o] * b, g = lut[o + 1] * b, bl = lut[o + 2] * b;
      const dx = c - xt;
      if (dx < 3 && dx > -3) {
        const m = THREAD * exp(-0.5 * dx * dx / (TW * TW));
        r += (tr - r) * m; g += (tg - g) * m; bl += (tb - bl) * m;
      }
      const mx = r > g ? (r > bl ? r : bl) : (g > bl ? g : bl);
      if (mx > CAP) { const q = CAP / mx; r *= q; g *= q; bl *= q; }
      display.setPixel(c, y, (r + 0.5) | 0, (g + 0.5) | 0, (bl + 0.5) | 0);
    }
  }
}
