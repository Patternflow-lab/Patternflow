// ===== Patternflow pattern =====
// Title:   Weighted Stumps
// Family:  boosting
// Idea:    The whole panel is the plane a boosted vote of one-line classifiers cuts up, a coral country against a blue one with a dark seam where the vote ties, and every round a new straight cut flashes across it, the points the vote keeps getting wrong swell, and the oldest cut is dropped as a fresh one comes in.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: AdaBoost (Yoav Freund and Robert Schapire, 1995, journal version 1997) with decision stumps, the exponential-loss reading of it as an additive model (Jerome Friedman, Trevor Hastie and Robert Tibshirani, 2000), a sliding window of weak learners as in online boosting for drifting data; from memory; pattern round 292
// Round:   292
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Rate=0.5..12, Noise=-1..1, Window=-1..1
//
// Knob 1: Hue. An offset round the wheel for the two class colours, which sit 0.52 of a turn apart. At 0 one class is coral and the other azure blue; at 0.25 yellow-green against violet; at 0.5 teal against orange. The points wear a paler tint of their own class.
// Knob 2: Rate. Boosting rounds a second, 0.5 to 12, and 2 at the opening. Each round fits the best one-line stump to the weighted points, gives it a vote and flashes its cut across the panel. The world drifts on its own clock whatever this says. At 0.5 a stump of the opening 23 stays in the vote for 46 seconds and the vote lags well behind the drifting data; at 12 the same 23 turn over in 2 seconds, the vote keeps up, and the flashes shorten and blur into a flicker of lines.
// Knob 3: Noise. How wrong the labels are, from none at -1 to a mess at 1; 0 is where it opens, at the threshold. With n running 0 to 1 across the knob, a point has the wrong class with chance 0.16 n squared and the labels near the true boundary scatter by 0.04 + 0.5 n squared of the score. At -1 the boundary is one clean staircase; near 0 the weights of the 6 wrong-labelled points in 150 swell and the vote cuts a small island of the other class round each; at 1 there are 24 wrong labels and the field breaks into patches.
// Knob 4: Window. How many stumps vote, 22 times 2 to the power of 1.2 times the knob: 10 at -1, 23 where it opens, 50 at 1. The oldest stump is dropped as the newest comes in, and its factor is taken back off every weight, so the weights are what the shorter vote would have given. At 10 the boundary is a crude staircase of a few big steps; at 50 it is a fine one that clings to curves, and the oldest cuts drag behind the drifting data.

const W = 64, H = 128;
const { floor, min, max, abs, sqrt, exp, log, sin, cos, PI, random, round } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

// Points, stumps and the clocks.
const N = 150;
// Capacity of the vote; the Window knob stops at 50.
const MMAX = 56;
// A stump's error is held at least this far from 0, so a vote is at most
// 0.5 ln(0.98 / 0.02) = 1.95. Only a few weights ever come near it.
const EPS_MIN = 0.02;
// Points replaced a second, and the seconds the world has run before the
// first frame.
const CHURN = 4.2, WARM = 30;
// Half-width of the soft edge a cut is drawn with, in LEDs. The vote itself
// is hard; this only keeps the display from jittering.
const EDGE = 1.5;
// The world's clock runs this many times the panel's seconds.
const WORLD = 3;

// The two class colours in hsv. The pair sits PAIR of a turn apart.
const HUE0 = 0.015, PAIR = 0.52;

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

let spare = null;
function gauss() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const u = random() || 1e-9, v = random();
  const r = sqrt(-2 * log(u));
  spare = r * sin(2 * PI * v);
  return r * cos(2 * PI * v);
}

// A stump votes on one coordinate, so the whole vote is F = f1(x1) + f2(x2),
// a sum of a profile across and a profile down. It follows any boundary that
// is the level set of such a sum, a ring, a tilted band, a blob, and it can not
// draw a spiral: on 150 points a two-armed spiral only reaches 0 percent
// training error after about 100 stumps, by walling each point into a cell of
// its own. So the world here is one a short vote can follow.
//
// The world. Class is the sign of an additive score g(u) + h(v) - c, the
// shape a stump vote can follow: a slope that turns once in 300 s plus
// two waves a side, drifting on phases that run at rates with no
// common period. u and v run -1 to 1 across and down the panel. c is the
// median of g + h over the panel at that moment plus a slow swing of up to
// 0.5, so neither class ever has more than about 60 percent of it.
const grid = new Float32Array(160);
export function truth(x, y, T) {
  return gh(x, y, T) - level(T);
}
function gh(x, y, T) {
  const u = (x - 31.5) / 32, v = (y - 63.5) / 64;
  T *= WORLD;
  const th = 0.6 + 0.0211 * T;
  const g = 0.55 * cos(th) * u + 0.9 * cos(PI * 1.05 * u + 0.4 + 0.0123 * T) + 0.55 * cos(PI * 2.3 * u + 1.9 + 0.0171 * T);
  const h = 0.55 * sin(th) * v + 0.9 * cos(PI * 1.7 * v + 2.2 + 0.0097 * T) + 0.55 * cos(PI * 3.3 * v + 0.3 + 0.0203 * T);
  return g + h;
}
function level(T) {
  for (let j = 0; j < 16; j++) for (let i = 0; i < 10; i++) grid[j * 10 + i] = gh(3 + i * 6.4, 4 + j * 8, T);
  grid.sort();
  const t = T * WORLD;
  return 0.5 * (grid[79] + grid[80]) + 0.12 * sin(0.0093 * t + 0.7) + 0.08 * sin(0.0037 * t + 2.1);
}

export function setup(params) {
  const f = (n) => new Float32Array(n);
  params.s = {
    n: N, ag: 1, drawn: 0, warm: false, T: 0, clock: 0, accRound: 0, accChurn: 0, hue: 0, rate: 2, noise: 0.5, M: 14,
    x: f(N), y: f(N), cf: f(N), nz: f(N), fl: f(N), born: f(N), lab: new Int8Array(N),
    w: new Float64Array(N), rad: f(N), mg: f(N),
    o0: new Int32Array(N), o1: new Int32Array(N),
    ax: new Int8Array(MMAX), th: f(MMAX), sg: new Int8Array(MMAX), al: f(MMAX), sBorn: f(MMAX), gain: f(MMAX), eps: f(MMAX),
    head: 0, count: 0, con: new Float64Array(MMAX * N),
    dax: new Int8Array(32), dth: f(32), dsg: new Int8Array(32), dal: f(32), dg: f(32), dn: 0,
    gx: f(32), gy: f(32), gr: f(32), gc: new Int8Array(32), gt: f(32), gn: 0,
    Fa: f(W), Fb: f(H), LA: f(W), LB: f(H), rgb: f(W * H * 3), c: [0, 0, 0],
    cA: [0, 0, 0], cB: [0, 0, 0], pA: [0, 0, 0], pB: [0, 0, 0], tt: [0, 0, 0], bl: f(256),
  };
  const S = params.s;
  for (let i = 0; i < N; i++) {
    S.o0[i] = i;
    S.o1[i] = i;
    S.w[i] = 1 / N;
  }
  for (let k = 0; k < 256; k++) {
    const a = k / 255, t = min(1, a / 0.35);
    S.bl[k] = 0.012 + 0.265 * t * t * (3 - 2 * t) + 0.117 * a;
  }
}

// A fresh point: somewhere in the panel, at least 6 LEDs from the others if
// 24 tries can manage it, with its own scatter and flip draw. Its class is
// whatever the world says at that spot.
function spawn(S, i, age) {
  let bx = 0, by = 0, bd = -1;
  for (let k = 0; k < 24 && bd < 36; k++) {
    const x = 3 + random() * (W - 6), y = 3 + random() * (H - 6);
    let d = 1e9;
    for (let j = 0; j < N; j++)
      if (j !== i) {
        const dx = S.x[j] - x, dy = S.y[j] - y;
        d = min(d, dx * dx + dy * dy);
      }
    if (d > bd) (bd = d), (bx = x), (by = y);
  }
  S.x[i] = bx;
  S.y[i] = by;
  S.nz[i] = gauss();
  S.fl[i] = random();
  S.born[i] = S.clock - age;
  for (let s = 0; s < MMAX; s++) S.con[s * N + i] = 0;
}

// Every point's class from the world as it is now: the sign of the score plus
// the point's own scatter, turned over if its flip draw is under the flip
// chance. The world moves under the points, so a point near the boundary
// changes class as the boundary goes by.
function relabel(S) {
  const n = S.noise, sig = 0.04 + 0.5 * n * n, pf = 0.16 * n * n, lv = level(S.T);
  for (let i = 0; i < N; i++) {
    const base = gh(S.x[i], S.y[i], S.T) - lv + sig * S.nz[i] > 0 ? 1 : -1;
    S.lab[i] = S.fl[i] < pf ? -base : base;
  }
}

// Puts a point's weight at the mean of the others and renormalises.
function resetWeight(S, i) {
  let s = 0;
  for (let j = 0; j < N; j++) if (j !== i) s += S.w[j];
  S.w[i] = s / (N - 1);
  normalise(S);
}

function normalise(S) {
  const n = S.n;
  let s = 0;
  for (let j = 0; j < n; j++) s += S.w[j];
  for (let j = 0; j < n; j++) S.w[j] /= s;
}

// Keeps the two orderings sorted by coordinate; the points hardly move, so
// insertion sort is a few steps.
function sortAxis(o, c, n) {
  for (let i = 1; i < n; i++) {
    const v = o[i], cv = c[v];
    let j = i - 1;
    while (j >= 0 && c[o[j]] > cv) {
      o[j + 1] = o[j];
      j--;
    }
    o[j + 1] = v;
  }
}

// The best stump on the weighted points: over both axes and every threshold
// halfway between neighbours in the sorted order, the one with the smallest
// weighted error. h(p) = sg if p > th else -sg. With sign +1 the error is the
// weight of the + points left of the cut plus the - points right of it, with
// sign -1 it is one minus that, so the better sign is whichever error is
// under a half. Ties go to the first axis, then the lowest threshold.
export function fitStump(S, out) {
  const n = S.n;
  sortAxis(S.o0, S.x, n);
  sortAxis(S.o1, S.y, n);
  let negTotal = 0;
  for (let i = 0; i < n; i++) if (S.lab[i] < 0) negTotal += S.w[i];
  let best = -1;
  for (let a = 0; a < 2; a++) {
    const o = a === 0 ? S.o0 : S.o1, c = a === 0 ? S.x : S.y;
    let lp = 0, ln = 0;
    for (let k = 1; k < n; k++) {
      const j = o[k - 1];
      if (S.lab[j] > 0) lp += S.w[j];
      else ln += S.w[j];
      if (c[o[k]] - c[j] < 1e-6) continue;
      const e = lp + negTotal - ln, dev = abs(e - 0.5);
      if (dev > best + 1e-12) {
        best = dev;
        out.ax = a;
        out.th = 0.5 * (c[o[k]] + c[j]);
        out.sg = e <= 0.5 ? 1 : -1;
        out.eps = e <= 0.5 ? e : 1 - e;
      }
    }
  }
  return out;
}

// h of a stump at a point.
const hOf = (ax, th, sg, x, y) => ((ax === 0 ? x : y) > th ? sg : -sg);

// One round of boosting on the window: drop the oldest stump if the vote is
// full (its factor taken back off every weight, so the weights are what the
// shorter vote gives), fit the best stump, vote alpha = 0.5 ln((1 - eps) / eps),
// multiply each weight by exp(-alpha y h) and renormalise.
const fit = { ax: 0, th: 0, sg: 1, eps: 0.5 };
export function boostRound(S, M) {
  while (S.count >= min(M, MMAX) && S.count > 0) dropOldest(S);
  fitStump(S, fit);
  const e = max(fit.eps, EPS_MIN), alpha = 0.5 * log((1 - e) / e);
  const slot = (S.head + S.count) % MMAX;
  for (let i = 0; i < S.n; i++) {
    const f = -alpha * S.lab[i] * hOf(fit.ax, fit.th, fit.sg, S.x[i], S.y[i]);
    S.con[slot * N + i] = f;
    S.w[i] *= exp(f);
  }
  normalise(S);
  S.ax[slot] = fit.ax;
  S.th[slot] = fit.th;
  S.sg[slot] = fit.sg;
  S.al[slot] = alpha;
  S.eps[slot] = fit.eps;
  S.sBorn[slot] = S.clock;
  S.gain[slot] = 0;
  S.count++;
  return alpha;
}

export function dropOldest(S) {
  const slot = S.head;
  for (let i = 0; i < S.n; i++) {
    S.w[i] *= exp(-S.con[slot * N + i]);
    S.con[slot * N + i] = 0;
  }
  normalise(S);
  if (S.dn < 32 && S.gain[slot] > 0.02) {
    const k = S.dn++;
    S.dax[k] = S.ax[slot];
    S.dth[k] = S.th[slot];
    S.dsg[k] = S.sg[slot];
    S.dal[k] = S.al[slot];
    S.dg[k] = S.gain[slot];
  }
  S.head = (S.head + 1) % MMAX;
  S.count--;
}

// The vote at a point, hard.
export function score(S, x, y) {
  let f = 0;
  for (let k = 0; k < S.count; k++) {
    const s = (S.head + k) % MMAX;
    f += S.al[s] * hOf(S.ax[s], S.th[s], S.sg[s], x, y);
  }
  return f;
}

function step(S, d) {
  S.T += d;
  S.clock += d;
  relabel(S);
  // Churn: a few points a second go, their places taken by fresh draws from
  // the world as it is now.
  S.accChurn += CHURN * d;
  while (S.accChurn >= 1) {
    S.accChurn -= 1;
    const i = floor(random() * N);
    if (S.clock - S.born[i] < 3 || S.gn >= 32) continue;
    const k = S.gn++;
    S.gx[k] = S.x[i];
    S.gy[k] = S.y[i];
    S.gr[k] = S.rad[i];
    S.gc[k] = S.lab[i];
    S.gt[k] = 0;
    spawn(S, i, 0);
    S.lab[i] = gh(S.x[i], S.y[i], S.T) - level(S.T) + (0.04 + 0.5 * S.noise * S.noise) * S.nz[i] > 0 ? 1 : -1;
    S.cf[i] = S.lab[i] > 0 ? 1 : 0;
    S.rad[i] = 0;
    resetWeight(S, i);
  }
  // A smaller window drops at once; a larger one fills as rounds come.
  while (S.count > S.M) dropOldest(S);
  S.accRound += S.rate * d;
  let n = 0;
  while (S.accRound >= 1 && n < 6) {
    S.accRound -= 1;
    boostRound(S, S.M);
    n++;
  }
  if (S.accRound > 2) S.accRound = 2;
  // Display clocks: a new cut's vote comes in over 0.4 s, a dropped one's
  // goes out over 0.5 s; a point's blob follows its weight with a lag.
  const gi = min(1, d / 0.4), go = min(1, d / 0.5);
  for (let k = 0; k < S.count; k++) {
    const s = (S.head + k) % MMAX;
    S.gain[s] = min(1, S.gain[s] + gi);
  }
  for (let k = S.dn - 1; k >= 0; k--) {
    S.dg[k] -= go;
    if (S.dg[k] <= 0) {
      S.dn--;
      for (const a of ["dax", "dth", "dsg", "dal", "dg"]) S[a][k] = S[a][S.dn];
    }
  }
  for (let k = S.gn - 1; k >= 0; k--) {
    S.gt[k] += d;
    if (S.gt[k] >= 0.5) {
      S.gn--;
      for (const a of ["gx", "gy", "gr", "gc", "gt"]) S[a][k] = S[a][S.gn];
    }
  }
  const lag = 1 - exp(-d / 0.25), cfs = min(1, d / 0.3);
  for (let i = 0; i < N; i++) {
    const tg = S.lab[i] > 0 ? 1 : 0;
    S.cf[i] += cl(tg - S.cf[i], -cfs, cfs);
    const wn = S.w[i] * N, tr = 1.25 + 1.45 * (wn / (wn + 2)), fade = min(1, (S.clock - S.born[i]) / 0.6);
    S.rad[i] += (tr * fade - S.rad[i]) * (S.rad[i] === 0 ? 1 : lag);
    if (S.clock - S.born[i] < 0.6) S.rad[i] = tr * fade;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = input.knobValues || [0, 2, 0, 0.06];
  S.hue = cl(kv[0], 0, 1);
  S.rate = cl(kv[1], 0.5, 12);
  S.noise = 0.5 + 0.5 * cl(kv[2], -1, 1);
  S.M = cl(round(22 * 2 ** (1.2 * cl(kv[3], -1, 1))), 3, 50);
  if (!S.warm) {
    // The world has been running for WARM seconds: the points are of all
    // ages, back to the oldest it lets a point live, and the vote is full.
    S.warm = true;
    S.T = 100;
    for (let i = 0; i < N; i++) {
      spawn(S, i, 60);
    }
    relabel(S);
    for (let i = 0; i < N; i++) S.cf[i] = S.lab[i] > 0 ? 1 : 0;
    for (let t = 0; t < WARM; t += 0.1) step(S, 0.1);
    for (let s = 0; s < MMAX; s++) S.gain[s] = 1;
    for (let i = 0; i < N; i++) S.rad[i] = 1.25 + 1.45 * ((S.w[i] * N) / (S.w[i] * N + 2));
    S.dn = 0;
    S.gn = 0;
  }
  step(S, cl(dt || 0, 0, 0.1));
}

// A cut's soft step across 2 EDGE LEDs, -1 to 1.
function soft(d) {
  d /= EDGE;
  return d <= -1 ? -1 : d >= 1 ? 1 : d * (1.5 - 0.5 * d * d);
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const { Fa, Fb, LA, LB, rgb, c, bl } = S;
  // The faster the rounds, the shorter and fainter the flashes, and the more
  // cuts in the vote, the fainter each one's standing line.
  const flash = min(0.6, 2 / S.rate), calm = min(1, 4 / S.rate) ** 0.7, quiet = min(1, 22 / S.M);
  Fa.fill(0);
  Fb.fill(0);
  LA.fill(0);
  LB.fill(0);
  let A = 0;
  // The vote as drawn: every cut that is in, at the gain its fade has got to,
  // and those just dropped as they go out.
  const cut = (ax, th, sg, al, g, born) => {
    const v = sg * al * g, F = ax === 0 ? Fa : Fb, L = ax === 0 ? LA : LB, n = ax === 0 ? W : H;
    A += al * g;
    const lo = max(0, floor(th - EDGE - 1)), hi = min(n - 1, floor(th + EDGE + 1));
    for (let p = 0; p < n; p++) F[p] += v * (p < lo ? -1 : p > hi ? 1 : soft(p + 0.5 - th));
    if (born !== undefined) {
      const age = S.clock - born, I = (0.03 + 0.07 * min(1, al / 1.2)) * quiet + 0.85 * calm * exp(-age / flash);
      for (let p = lo; p <= hi; p++) L[p] += I * max(0, 1 - abs(p + 0.5 - th) / 1.7);
    }
  };
  for (let k = 0; k < S.count; k++) {
    const s = (S.head + k) % MMAX;
    cut(S.ax[s], S.th[s], S.sg[s], S.al[s], S.gain[s], S.sBorn[s]);
  }
  for (let k = 0; k < S.dn; k++) cut(S.dax[k], S.dth[k], S.dsg[k], S.dal[k], S.dg[k]);
  // The score is shown as a share of the vote's whole weight. When the votes
  // pull against each other (noise, a long window) the share stays small
  // everywhere and the panel would go dark, so it is stretched, up to 2.5
  // times, towards a mean share of 0.45, over a second and a half.
  let m = 0;
  for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 4) m += abs(Fa[x] + Fb[y]);
  m = A > 1e-6 ? m / (256 * A) : 1;
  S.ag += (cl(0.45 / max(m, 0.02), 1, 2.5) - S.ag) * min(1, (S.clock - S.drawn) / 1.5);
  S.drawn = S.clock;
  const inv = A > 1e-6 ? S.ag / A : 0;
  hsv(HUE0 + S.hue, 0.7, 1.25, S.cA);
  hsv(HUE0 + S.hue + PAIR, 0.85, 1, S.cB);
  hsv(HUE0 + S.hue, 0.5, 0.82, S.pA);
  hsv(HUE0 + S.hue + PAIR, 0.5, 0.82, S.pB);
  const cA = S.cA, cB = S.cB;
  for (let y = 0; y < H; y++) {
    const fb = Fb[y], lb = LB[y];
    for (let x = 0; x < W; x++) {
      const f = (Fa[x] + fb) * inv, af = f < 0 ? -f : f, b = bl[min(255, (af * 255) | 0)];
      const k = cl(LA[x] + lb, 0, 1), o = (y * W + x) * 3, q = f > 0 ? cA : cB;
      rgb[o] = q[0] * b + k * 0.8 * (1 - q[0] * b);
      rgb[o + 1] = q[1] * b + k * 0.8 * (1 - q[1] * b);
      rgb[o + 2] = q[2] * b + k * 0.8 * (1 - q[2] * b);
    }
  }
  // The points: a soft blob in the pale tint of the class, as large as its
  // weight asks, and a bright rim round a point the hard vote gets wrong.
  const blob = (px, py, r, tint, rim) => {
    const R = r + 3, x0 = max(0, floor(px - R)), x1 = min(W - 1, floor(px + R)), y0 = max(0, floor(py - R)), y1 = min(H - 1, floor(py + R));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - px, dy = y + 0.5 - py, dd = sqrt(dx * dx + dy * dy), o = (y * W + x) * 3;
        let a = cl((r - dd) / 1.1 + 0.5, 0, 1);
        a = a * a * (3 - 2 * a);
        if (a > 0) {
          rgb[o] += (tint[0] - rgb[o]) * a;
          rgb[o + 1] += (tint[1] - rgb[o + 1]) * a;
          rgb[o + 2] += (tint[2] - rgb[o + 2]) * a;
        }
        if (rim > 0) {
          const q = cl(1 - abs(dd - (r + 1.3)) / 1.0, 0, 1) * rim;
          if (q > 0) {
            rgb[o] += (1 - rgb[o]) * q;
            rgb[o + 1] += (1 - rgb[o + 1]) * q;
            rgb[o + 2] += (1 - rgb[o + 2]) * q;
          }
        }
      }
  };
  for (let k = 0; k < S.gn; k++) {
    const fade = 1 - S.gt[k] / 0.5;
    blob(S.gx[k], S.gy[k], S.gr[k] * fade, S.gc[k] > 0 ? S.pA : S.pB, 0);
  }
  for (let i = 0; i < N; i++) {
    const r = S.rad[i];
    if (r < 0.3) continue;
    const wrong = S.lab[i] * score(S, S.x[i], S.y[i]) <= 0;
    const m = S.cf[i], tt = S.tt;
    tt[0] = S.pB[0] + (S.pA[0] - S.pB[0]) * m;
    tt[1] = S.pB[1] + (S.pA[1] - S.pB[1]) * m;
    tt[2] = S.pB[2] + (S.pA[2] - S.pB[2]) * m;
    blob(S.x[i], S.y[i], r, tt, wrong ? 0.55 + 0.4 * min(1, (S.w[i] * N) / 4) : 0);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, round(cl(rgb[o], 0, 1) * 255), round(cl(rgb[o + 1], 0, 1) * 255), round(cl(rgb[o + 2], 0, 1) * 255));
    }
}
