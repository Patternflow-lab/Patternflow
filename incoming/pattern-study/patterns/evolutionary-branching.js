// ===== Patternflow pattern =====
// Title:   Evolutionary Branching
// Family:  adaptivedynamics
// Idea:    About five hundred individuals live along a trait axis across the panel with time running down it, climbing a wandering resource and competing with their neighbours, and the river of their density splits in two when competition is narrower than the resource, and splits again, each lineage coloured by its trait over a faint glow of the resource, with now and then a lineage crashing and a few migrants arriving.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: evolutionary branching in adaptive dynamics (Johan Metz, Stefan Geritz, Eva Kisdi, Geza Meszena and colleagues, 1996 to 1998, from memory) and its individual-based Lotka-Volterra competition model on a trait axis (Ulf Dieckmann and Michael Doebeli, 1999, from memory), original code, pattern round 309
// Round:   309
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.6..3, Niche=-1..1, Mutation=0..0.12
//
// Knob 1: Hue. Turns the colours of the lineages round the wheel together, one full turn over the range, on top of a slow turn the palette makes by itself, about once in two minutes. At 0 the trait axis runs from gold on the left through green and teal to blue on the right.
// Knob 2: Speed. 0.6 to 3, opening at 2. How fast the history scrolls up the panel and the population lives it, from one and a half rows a second to seven and a half. A row is about seven generations at the opening Mutation.
// Knob 3: Niche. -1 to 1, opening at 0. The width of competition set against the width of the resource, 0.28 at -1, 0.45 at 0 and 0.64 at 1. At -1 the river fans out into five or six fine threads, at 0 it holds two or three ribbons, and at 1 competition is so broad that the splitting is slow and weak and one or two ribbons hold the population.
// Knob 4: Mutation. 0 to 0.12, opening at 0.06. The size and the rate of the mutations together, from a third to three times the usual. At 0 the lineages are smooth, thin ribbons that evolve slowly, and at 0.12 they fan into a haze of lumps that comes and goes.

const W = 64, H = 128;
const { floor, min, max, abs, exp, sqrt, log, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const XM = 2.15;                // the trait axis runs from -XM to XM across the 64 LEDs
const NB = 130, DX = 2 * XM / NB;
const NMAX = 2200, NMIN = 48;   // room for individuals, and the floor the population is never let below
const K0 = 260;                 // carrying capacity at the best trait
const SK = 1;                   // width of the resource, in trait units
const DT = 0.25;                // four ticks to a generation
const HIST = 140;               // rows of history kept
const TPR0 = 30;                // ticks to a row at a Mutation of 1
const NPRE = 136;               // rows the first picture has already behind it
const COLW = 2 * XM / W;        // trait units to an LED

// ---- random ----------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(st) {
  return sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));
}

// ---- colour ----------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// a Gaussian kernel of sigma s, in LEDs, cut at three sigma
function kernel(s) {
  const r = Math.ceil(3 * s), k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) { const v = exp(-0.5 * (i / s) * (i / s)); k[i + r] = v; sum += v; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  return k;
}
const KW = kernel(1.6), KN = kernel(1.0), KB = kernel(5);

function blur(src, k, dst) {
  const r = (k.length - 1) >> 1;
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) { const xx = x + i; if (xx >= 0 && xx < W) s += src[xx] * k[i + r]; }
    dst[x] = s;
  }
}

export function setup(params) {
  const st = {
    init: false, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    x: new Float32Array(NMAX), n: 0, gen: 0,
    h: new Float32Array(NB), C: new Float32Array(NB), Kb: new Float32Array(NB),
    acc: new Float32Array(W), accN: 0, tpr: TPR0, tickAcc: 0,
    rows: [], tmp: new Float32Array(W),
    ratio: 0.42, sm: 0.05, pm: 0.03, mut: 1, mb: 1, sm0: 0.05, pm0: 0.026,
    ph: [], clock: 0, rowCount: 0, hold: 0, crashT: 0, migT: 200, kerSc: -1, blight: null, ker: null, kw: 0,
    bg: new Float32Array(W * 3),
  };
  for (let i = 0; i < 6; i++) st.ph.push(rnd(st) * TAU);
  st.crashT = 500 + 900 * rnd(st);
  // the first individuals sit off the best trait, as if the species had just arrived
  const x0 = (rnd(st) < 0.5 ? -1 : 1) * (1.05 + 0.25 * rnd(st));
  for (let i = 0; i < K0; i++) st.x[st.n++] = x0 + 0.02 * gauss(st);
  params.st = st;
}

// where the resource is richest, wandering on three slow swings that do not meet again
function optimum(st, g) {
  return 0.5 * sin(TAU * g / 1500 + st.ph[0]) + 0.34 * sin(TAU * g / 2500 + st.ph[1]) + 0.2 * sin(TAU * g / 4300 + st.ph[2])
    + 0.14 * sin(TAU * g / 260 + st.ph[3]) + 0.1 * sin(TAU * g / 410 + st.ph[4]) + 0.06 * sin(TAU * g / 170 + st.ph[5]);
}
// the resource is patchy too: two gentle ripples ride on the Gaussian and drift along the axis
const A1 = 0.2, A2 = 0.12, L1 = 1.9, L2 = 1.15;
function ripP1(st, g) { return st.ph[0] + TAU * g / 2300 + 1.2 * sin(TAU * g / 3700 + st.ph[1]); }
function ripP2(st, g) { return st.ph[1] - TAU * g / 1700 + 1.2 * sin(TAU * g / 2900 + st.ph[2]); }
function resource(x, xc, sk, p1, p2) {
  const dz = (x - xc) / sk;
  return exp(-0.5 * dz * dz) * (1 + A1 * sin(TAU * x / L1 + p1) + A2 * sin(TAU * x / L2 + p2)) / (1 + 0.5 * (A1 + A2));
}
// and its width breathing, so the room it has for lineages grows and shrinks
function skNow(st, g) {
  return SK * (1 + 0.16 * sin(TAU * g / 2100 + st.ph[5]) + 0.1 * sin(TAU * g / 1300 + st.ph[0] + 1));
}
// the competition width relative to the resource, breathing a little round the knob
function ratioNow(st, g) {
  return st.ratio * (1 + 0.07 * sin(TAU * g / 1700 + st.ph[3]) + 0.05 * sin(TAU * g / 2900 + st.ph[4]));
}

function crash(st, ge) {
  const n = st.n, x = st.x;
  const s = Array.from(x.subarray(0, n)).sort((a, b) => a - b);
  const cls = [];
  let a = 0;
  for (let i = 1; i <= n; i++) {
    if (i === n || s[i] - s[i - 1] > 0.1) { if (i - a >= 14) cls.push([s[a], s[i - 1], i - a]); a = i; }
  }
  if (cls.length < 2) return false;
  // one lineage, not the biggest, goes extinct
  const c = cls[floor(rnd(st) * cls.length)];
  if (c[2] > 0.6 * n) return false;
  // a blight lies over its stretch of the axis and the lineage withers over a few rows
  st.blight = { a: c[0] - 0.06, b: c[1] + 0.06, until: ge + 6 * TPR0 * DT };
  return true;
}

// how many separate ribbons a row of density holds
function peaksOf(w) {
  let c = 0;
  for (let i = 1; i < W - 1; i++) {
    if (w[i] < 6 || w[i] < w[i - 1] || w[i] <= w[i + 1]) continue;
    let j = i, k = i;
    while (j > 0 && w[j - 1] <= w[j]) j--;
    while (k < W - 1 && w[k + 1] <= w[k]) k++;
    if (w[i] - max(w[j], w[k]) > 0.25 * w[i]) c++;
  }
  return c;
}

function tick(st) {
  const x = st.x, h = st.h, C = st.C;
  st.gen += DT;
  // the weather keeps its own time, so that a row of the history holds the same stretch of it however the mutation is set
  const g = (st.rowCount + st.accN / st.tpr) * (TPR0 * DT);
  st.mb = 1 + 0.3 * sin(TAU * g / 1100 + st.ph[5]) + 0.18 * sin(TAU * g / 670 + st.ph[2]);
  st.sm = st.sm0 * st.mb; st.pm = min(0.6, st.pm0 * st.mb * st.mb);
  const xc = optimum(st, g), sK = skNow(st, g), sC = ratioNow(st, g) * SK, p1 = ripP1(st, g), p2 = ripP2(st, g);
  if (abs(sC - st.kerSc) > 0.004) {
    st.kerSc = sC;
    const kw = Math.ceil(2.7 * sC / DX), ker = new Float32Array(kw + 1);
    for (let k = 0; k <= kw; k++) ker[k] = exp(-0.5 * (k * DX / sC) * (k * DX / sC));
    st.ker = ker; st.kw = kw;
  }
  const ker = st.ker, kw = st.kw;
  let n = st.n;
  const Kb = st.Kb;
  for (let b = 0; b < NB; b++) Kb[b] = K0 * resource(-XM + (b + 0.5) * DX, xc, sK, p1, p2) + 0.5;
  h.fill(0);
  for (let i = 0; i < n; i++) {
    const f = (x[i] + XM) / DX - 0.5, b = floor(f), w = f - b;
    h[b < 0 ? 0 : b] += 1 - w;
    h[b + 1 > NB - 1 ? NB - 1 : b + 1] += w;
  }
  for (let b = 0; b < NB; b++) {
    let s = h[b];
    for (let k = 1; k <= kw; k++) {
      const l = b - k, r = b + k, kv = ker[k];
      if (l >= 0) s += h[l] * kv;
      if (r < NB) s += h[r] * kv;
    }
    C[b] = s;
  }
  // each individual reproduces, with a mutation now and then, and dies at a rate that grows with its competition over its resource
  const sm = st.sm, pm = st.pm;
  let m = n;
  const bl = st.blight && g < st.blight.until ? st.blight : null, blr = 0.83 / (st.tpr * DT);
  if (!bl) st.blight = null;
  for (let i = 0; i < n; i++) {
    const xi = x[i];
    const f = (xi + XM) / DX - 0.5, b = cl(floor(f), 0, NB - 2), w = cl(f - b, 0, 1);
    const c = C[b] * (1 - w) + C[b + 1] * w;
    const K = Kb[b] * (1 - w) + Kb[b + 1] * w;
    let dr = c / K;
    if (bl && xi > bl.a && xi < bl.b) dr += blr;
    const dead = rnd(st) < 1 - exp(-dr * DT);
    if (rnd(st) < DT && m < NMAX) {
      let nx = xi;
      if (st.rowCount >= st.hold && rnd(st) < pm) nx += sm * gauss(st);
      x[m++] = cl(nx, -XM + 0.08, XM - 0.08);
    }
    if (dead) x[i] = 1e9;
  }
  let k = 0;
  for (let i = 0; i < m; i++) if (x[i] < 1e8) x[k++] = x[i];
  n = k;
  // never let the species die out
  if (n < NMIN) {
    const n0 = max(n, 1);
    if (n === 0) x[n++] = xc;
    for (let i = 0; n < NMIN; i++) x[n++] = x[floor(rnd(st) * n0)] + 0.02 * gauss(st);
  }
  st.n = n;
  // now and then a few migrants arrive, from somewhere the resource is rich, and take root or do not
  if (g > st.migT && st.n < NMAX - 90) {
    const mx = cl(xc + 1.1 * sK * gauss(st), -XM + 0.2, XM - 0.2), k = floor((10 + 14 * rnd(st)) * (1 + 2.2 * sstep(0.45, 0.8, st.ratio)));
    for (let i = 0; i < k; i++) st.x[st.n++] = mx + 0.02 * gauss(st);
    st.migT = g + (24 + 50 * rnd(st)) * TPR0 * DT;
  }
  // a lineage now and then crashes
  if (g > st.crashT) {
    crash(st, g);
    st.crashT = g + 500 + 900 * rnd(st);
  }
  // the day's count in LED columns
  const acc = st.acc;
  for (let i = 0; i < st.n; i++) {
    const f = (x[i] + XM) / (2 * XM) * W - 0.5, b = floor(f), w = f - b;
    acc[b < 0 ? 0 : b] += 1 - w;
    acc[b + 1 > W - 1 ? W - 1 : b + 1] += w;
  }
  st.accN++;
  st.xcSum = (st.xcSum || 0) + xc;
  st.skSum = (st.skSum || 0) + sK;
  st.p1Sum = (st.p1Sum || 0) + p1;
  st.p2Sum = (st.p2Sum || 0) + p2;
}

function pushRow(st) {
  const inv = 1 / st.accN, a = st.acc, t = st.tmp;
  for (let i = 0; i < W; i++) t[i] = a[i] * inv;
  const row = st.rows.length >= HIST ? st.rows.shift() : { w: new Float32Array(W), n: new Float32Array(W), b: new Float32Array(W), xc: 0, sk: 1, p1: 0, p2: 0, t: 0 };
  blur(t, KW, row.w); blur(t, KN, row.n); blur(t, KB, row.b);
  row.xc = st.xcSum * inv; row.sk = st.skSum * inv; row.p1 = st.p1Sum * inv; row.p2 = st.p2Sum * inv; row.t = ++st.rowCount / 5;
  st.rows.push(row);
  a.fill(0); st.accN = 0; st.xcSum = 0; st.skSum = 0; st.p1Sum = 0; st.p2Sum = 0;
}

function knobs(st) {
  const k = st.ks;
  const kn = k[2], ratio = 0.45 * exp(kn < 0 ? 0.5 * kn : 0.36 * kn);
  const mut = exp(1.1 * (k[3] - 0.06) / 0.06);
  st.ratio = ratio;
  st.mut = mut;
  st.sm0 = 0.05 * sqrt(mut);
  st.pm0 = 0.026 * pow(mut, 1.5);
  st.tpr = max(6, Math.round(TPR0 * pow(mut, -1.2) * sqrt(k[1] / 2)));
  st.rps = 2.5 * k[1];
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.6, 3), cl(kv[2], -1, 1), cl(kv[3], 0, 0.12)];
  const d = cl(dt || 0, 0, 0.1);
  st.clock += d;
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    knobs(st);
    // the picture opens with a history already behind it: the river came in off the best trait, climbed and split
    // there are no migrants and no crashes while it makes that history, so that the opening shows the splitting plainly
    st.migT = 1e9; st.crashT = 1e9;
    st.hold = 28 + floor(24 * rnd(st));
    // it runs until the first split is a good way up the panel, or a long while if competition is too broad to split it
    let total = 0, run = 0, since = -1;
    const after = 40 + floor(22 * rnd(st));
    while (total < 360) {
      tick(st);
      if (st.accN < st.tpr) continue;
      pushRow(st);
      total++;
      if (since < 0) { run = peaksOf(st.rows[st.rows.length - 1].w) >= 2 ? run + 1 : 0; if (run >= 3) since = 0; } else since++;
      if (st.rows.length >= NPRE && since >= after) break;
      if (since < 0 && total >= 300) break;
    }
    const g0 = st.rowCount * TPR0 * DT;
    st.migT = g0 + 150 + 200 * rnd(st); st.crashT = g0 + 300 + 500 * rnd(st);
  }
  const a = 1 - exp(-d / 0.35);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  knobs(st);
  st.tickAcc += d * st.rps * st.tpr;
  let guard = 0;
  while (st.tickAcc >= 1 && guard++ < 4000) {
    st.tickAcc -= 1;
    tick(st);
    if (st.accN >= st.tpr) pushRow(st);
  }
  if (st.tickAcc > 4000) st.tickAcc = 0;
}

// the whole range of colours turns slowly round the wheel, in swells that do not repeat, and each row keeps the colours of the hour it was made
function hueAt(st, t) {
  return 0.14 + t / 400 + 0.05 * sin(TAU * t / 97 + st.ph[3]) + 0.04 * sin(TAU * t / 61 + st.ph[4]) + 0.025 * sin(TAU * t / 37 + st.ph[0]) + 0.025 * sin(TAU * t / 149 + st.ph[1]);
}

// ---- drawing ---------------------------------------------------------------
const NSEQ = HIST + 2;
const SW = new Float32Array(NSEQ * W), SN = new Float32Array(NSEQ * W), SB = new Float32Array(NSEQ * W);
const SX = new Float32Array(NSEQ), SKK = new Float32Array(NSEQ), SP1 = new Float32Array(NSEQ), SP2 = new Float32Array(NSEQ), ST = new Float32Array(NSEQ);
const live = { w: new Float32Array(W), n: new Float32Array(W), b: new Float32Array(W), xc: 0, sk: 1, p1: 0, p2: 0, t: 0 };

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const rows = st.rows, nr = rows.length;
  if (!nr) return;
  const cw = st.bg;
  // the row being made, as far as it has got, then the rows already finished, newest first
  const frac = st.accN / st.tpr;
  if (st.accN > 0) {
    const t = st.tmp, inv = 1 / st.accN;
    for (let i = 0; i < W; i++) t[i] = st.acc[i] * inv;
    blur(t, KW, live.w); blur(t, KN, live.n); blur(t, KB, live.b);
    live.xc = st.xcSum * inv; live.sk = st.skSum * inv; live.p1 = st.p1Sum * inv; live.p2 = st.p2Sum * inv; live.t = (st.rowCount + frac) / 5;
  } else {
    const r = rows[nr - 1];
    live.w.set(r.w); live.n.set(r.n); live.b.set(r.b); live.xc = r.xc; live.sk = r.sk; live.p1 = r.p1; live.p2 = r.p2; live.t = st.rowCount / 5;
  }
  const cnt = min(nr + 1, NSEQ), at = (k) => (k === 0 ? live : rows[nr - k]);
  // a little smoothing down the history, so a lineage does not shiver from row to row
  for (let k = 0; k < cnt; k++) {
    const R = at(k), P = at(max(0, k - 1)), Q = at(min(cnt - 1, k + 1)), o = k * W;
    for (let i = 0; i < W; i++) {
      SW[o + i] = 0.25 * P.w[i] + 0.5 * R.w[i] + 0.25 * Q.w[i];
      SN[o + i] = 0.25 * P.n[i] + 0.5 * R.n[i] + 0.25 * Q.n[i];
      SB[o + i] = 0.25 * P.b[i] + 0.5 * R.b[i] + 0.25 * Q.b[i];
    }
    SX[k] = 0.25 * P.xc + 0.5 * R.xc + 0.25 * Q.xc;
    SKK[k] = 0.25 * P.sk + 0.5 * R.sk + 0.25 * Q.sk;
    SP1[k] = 0.25 * P.p1 + 0.5 * R.p1 + 0.25 * Q.p1;
    SP2[k] = 0.25 * P.p2 + 0.5 * R.p2 + 0.25 * Q.p2;
    ST[k] = R.t;
  }
  for (let y = 0; y < H; y++) {
    const age = H - 1 - y;
    let ka, kb, w;
    if (age < frac) { ka = 0; kb = 1; w = age / frac; }
    else {
      const q = age - frac, i = floor(q);
      ka = min(cnt - 2, i + 1); kb = ka + 1; w = q - i;
      if (i + 1 > cnt - 2) w = 0;
    }
    const oa = ka * W, ob = kb * W;
    const xcv = SX[ka] + (SX[kb] - SX[ka]) * w, skv = SKK[ka] + (SKK[kb] - SKK[ka]) * w, q1 = SP1[ka] + (SP1[kb] - SP1[ka]) * w, q2 = SP2[ka] + (SP2[kb] - SP2[ka]) * w, tv = ST[ka] + (ST[kb] - ST[ka]) * w;
    // the colours of this row, turned by the hour it was made
    const hr = hueAt(st, tv) + st.ks[0] + st.clock / 130;
    for (let x = 0; x < W; x++) {
      hsv(hr + 0.52 * x / (W - 1), 0.86, 1);
      cw[x * 3] = cr; cw[x * 3 + 1] = cg; cw[x * 3 + 2] = cb;
    }
    hsv(0.64 + 0.12 * sin(TAU * (st.ks[0] + st.clock / 130)), 0.8, 1);
    const gr = cr, gg = cg, gb = cb;
    for (let x = 0; x < W; x++) {
      const dw = SW[oa + x] + (SW[ob + x] - SW[oa + x]) * w, dn = SN[oa + x] + (SN[ob + x] - SN[oa + x]) * w, db = SB[oa + x] + (SB[ob + x] - SB[oa + x]) * w;
      const res = resource(-XM + (x + 0.5) * COLW, xcv, skv, q1, q2);
      const bq = 1 - exp(-dw * 0.05), body = bq * sqrt(bq) , bloom = 0.3 * (1 - exp(-db * 0.05)), spine = sstep(12, 42, dn) * body;
      const gnd = 0.04 + 0.3 * res;
      const o = x * 3;
      const lum = bloom + 1.02 * body;
      const r = cw[o] * lum + spine * 0.26 + gr * gnd, g = cw[o + 1] * lum + spine * 0.26 + gg * gnd, b = cw[o + 2] * lum + spine * 0.26 + gb * gnd;
      display.setPixel(x, y, cl(r * 255 + 0.5, 0, 255) | 0, cl(g * 255 + 0.5, 0, 255) | 0, cl(b * 255 + 0.5, 0, 255) | 0);
    }
  }
}
