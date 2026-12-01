// ===== Patternflow pattern =====
// Title:   Mean Shift
// Family:  meanshift
// Idea:    Clouds of data wander over the panel and light a glowing density landscape, and pale dots born in them climb it by Gaussian mean-shift steps, trailing short tails, until each reaches the summit nearest it and takes that peak's colour, so the dots of one hill become one group, while a kernel bandwidth that slowly breathes lets neighbouring peaks merge, their colours running together, and split again.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 305; after mean-shift mode seeking (Keinosuke Fukunaga and Larry Hostetler, 1975; Yizong Cheng, 1995; Dorin Comaniciu and Peter Meer, 2002) and the scale space of a density, where widening the kernel merges peaks one by one (Andrew Witkin, 1983)
// Round:   307
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Bandwidth=0..4, Clusters=0..3, Pace=0..0.12
//
// Knob 1: Hue. Turns the colours of the clusters round the wheel together, one full turn over the range. At 0 the three clusters are teal, gold and magenta, and a hill where two of them have merged is the colour between.
// Knob 2: Bandwidth. 0 to 4, opening at 2. The width of the Gaussian kernel, about 3 LEDs at 0, 5.4 at the opening and 9.7 at 4, on top of a slow breathing of its own. At 0 every knot of data is its own hill and the dots stop almost where they were born, at 4 the hills have run together into one or two broad ones and the dots cross half the panel to reach them.
// Knob 3: Clusters. 0 to 3, opening at 0. How many clouds the data wander in, 3 plus the knob, so 3 to 6. A new cloud takes its share of the data from the others and a new colour comes in with it, and turning it down folds a cloud back into the rest.
// Knob 4: Pace. 0 to 0.12, opening at 0.06. How fast everything runs, the clouds wandering, the dots climbing, the bandwidth breathing and the data being replaced, a little over a quarter of the usual speed at 0 and about double it at 0.12. At the slow end the dots take many seconds to climb and the hills hardly change shape, at the fast end they streak up in a second or two and the peaks merge and split every few seconds.

const W = 64, H = 128, NPX = W * H;
const GC = 2, GW = W / GC, GH = H / GC, NG = GW * GH;   // the density is summed on a grid of 2 x 2 LED cells
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, pow, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// a limit that is straight in the middle and holds near +-lim
const soft = (v, lim) => v / pow(1 + pow(abs(v / lim), 4), 0.25);

const NS = 6;            // clouds the data can wander in, the first three always
const DMIN = 22;         // the nearest two clouds may come, in LEDs between their centres
const NLB = 3;           // lobes in each cloud, small knots of data that drift about inside it
const ND = 168;          // data points
const NPR = 150;         // dots, each climbing from the place of one datum
const NT = 44;           // tail samples kept for a dot
const TTAIL = 1.5;       // seconds a tail takes to fade
const RATE = 2.2;        // how many mean-shift steps a second a dot takes, at a Pace of 1
const HOMES = [[23, 26], [44, 64], [26, 100], [46, 20], [17, 62], [45, 106]];
const WX = [0.047, 0.061, 0.039, 0.073, 0.053, 0.083], WY = [0.031, 0.043, 0.057, 0.037, 0.067, 0.049];
const PH = [0.3, 2.1, 4, 5.2, 1.1, 3.3, 4.6, 0.9, 2.8, 5.9, 1.9, 3.7];
// the base hue of each cloud: teal, gold, magenta, green, blue, coral
const BH = [0.5, 0.135, 0.875, 0.3, 0.665, 0.015];
const HC = BH.map((h) => cos(TAU * h)), HS = BH.map((h) => sin(TAU * h));
const hOf = (k) => 3 * exp(0.2944 * k);     // the kernel width in LEDs for a Bandwidth knob of k

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => sqrt(-2 * log(rnd(st) + 1e-12)) * cos(TAU * rnd(st));
// one step of a unit-variance Ornstein-Uhlenbeck process whose memory is tau seconds
const ou = (st, z, d, tau) => {
  const a = exp(-d / tau);
  return z * a + sqrt(1 - a * a) * gs(st);
};

// ---- colour ---------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// the LED panel shows blue and red dimmer than green and yellow of the same value, so the dim ones are lifted a little
const lumGain = () => 1.2 - 0.45 * (0.3 * cr + 0.59 * cg + 0.11 * cb);

// the four Catmull-Rom taps of each LED column and row on the grid of cells
function nodeTable(n, count, idx, wt) {
  for (let p = 0; p < n; p++) {
    const g = (p + 0.5) / GC - 0.5, i = floor(g), t = g - i, t2 = t * t, t3 = t2 * t;
    for (let k = 0; k < 4; k++) idx[p * 4 + k] = cl(i - 1 + k, 0, count - 1);
    wt[p * 4] = (-t3 + 2 * t2 - t) / 2;
    wt[p * 4 + 1] = (3 * t3 - 5 * t2 + 2) / 2;
    wt[p * 4 + 2] = (-3 * t3 + 4 * t2 + t) / 2;
    wt[p * 4 + 3] = (t3 - t2) / 2;
  }
}
const XI = new Int32Array(W * 4), XW = new Float32Array(W * 4), YI = new Int32Array(H * 4), YW = new Float32Array(H * 4);
nodeTable(W, GW, XI, XW);
nodeTable(H, GH, YI, YW);

export function setup(params) {
  const f64 = (n) => new Float64Array(n);
  const st = {
    init: false, t: 0, ts: 0, d: 1 / 30, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], pace: 1, h: 7, pm: 1, k1: 0, ob: 0,
    // the clouds: wandering offsets, the pair of lobes each is made of, their spread, their share of the data
    ox: f64(NS), oy: f64(NS), lx: f64(NS * NLB), ly: f64(NS * NLB), ls: f64(NS), shr: f64(NS), mass: f64(NS),
    cx: f64(NS), cy: f64(NS), vx: f64(NS * NLB), vy: f64(NS * NLB), sl: f64(NS), cum: f64(NS),
    // the data: where they are now, which cloud and lobe they belong to, how old, the hue they have
    dX: f64(ND), dY: f64(ND), dr: f64(ND), db: new Uint8Array(ND), dox: f64(ND), doy: f64(ND),
    dage: f64(ND), dlife: f64(ND), dw: f64(ND), dsrc: new Uint8Array(ND),
    // the dots: where, what they are doing, how long, the colour they carry, the tail they trail
    qx: f64(NPR), qy: f64(NPR), qs: new Uint8Array(NPR), qt: f64(NPR), qage: f64(NPR), qdock: f64(NPR), qD: f64(NPR),
    qar: f64(NPR), qzc: f64(NPR), qzs: f64(NPR), qclimb: f64(NPR), qfade: f64(NPR), qox: f64(NPR), qoy: f64(NPR), qrad: f64(NPR),
    qhx: new Float32Array(NPR * NT), qhy: new Float32Array(NPR * NT), qht: new Float64Array(NPR * NT),
    qhh: new Int32Array(NPR), qhn: new Int32Array(NPR),
    SA: new Float32Array(NS * NG), P: new Float32Array(NG), ZC: new Float32Array(NG), ZS: new Float32Array(NG),
    U: new Float32Array(NG), UM: new Float32Array(NG), UT: new Float32Array(NG), tmp: new Float32Array(GH * W), Ui: new Float32Array(NPX), Pi: new Float32Array(NPX), Ci: new Float32Array(NPX), Si: new Float32Array(NPX),
    D: new Float32Array(NPX * 3),
  };
  for (let j = 0; j < NS; j++) {
    st.ox[j] = gs(st); st.oy[j] = gs(st); st.ls[j] = gs(st); st.shr[j] = gs(st);
    for (let b = 0; b < NLB; b++) { st.lx[j * NLB + b] = gs(st); st.ly[j * NLB + b] = gs(st); }
  }
  st.ob = gs(st);
  params.st = st;
}

// ---- the clouds ------------------------------------------------------------
function geometry(st) {
  let tot = 0;
  for (let j = 0; j < NS; j++) {
    // each cloud's home slides slowly about the panel on its own periods, and the cloud wanders about the home
    const hx = HOMES[j][0] + 16 * sin(WX[j] * st.ts + PH[j]), hy = HOMES[j][1] + 30 * sin(WY[j] * st.ts + PH[j + NS]);
    st.cx[j] = 32 + soft(hx - 32 + 8 * st.ox[j], 25);
    st.cy[j] = 64 + soft(hy - 64 + 14 * st.oy[j], 58);
    for (let b = j * NLB; b < (j + 1) * NLB; b++) {
      const vx = 9.5 * st.lx[b], vy = 9.5 * st.ly[b], vm = sqrt(vx * vx + vy * vy) + 1e-6, f = soft(vm, 16) / vm;
      st.vx[b] = vx * f; st.vy[b] = vy * f;
    }
    st.sl[j] = 3 * exp(0.18 * st.ls[j]);
    tot += st.mass[j] * exp(0.7 * st.shr[j]);
    st.cum[j] = tot;
  }
  // clouds that are present keep a little apart, so they brush past each other and never pile into one place
  for (let it = 0; it < 3; it++)
    for (let a = 0; a < NS; a++)
      for (let c = a + 1; c < NS; c++) {
        const dx = st.cx[c] - st.cx[a], dy = st.cy[c] - st.cy[a], d = sqrt(dx * dx + dy * dy) + 1e-6;
        if (d >= DMIN) continue;
        const push = 0.5 * (DMIN - d) / d, ma = st.mass[a], mc = st.mass[c];
        st.cx[a] -= dx * push * mc; st.cy[a] -= dy * push * mc;
        st.cx[c] += dx * push * ma; st.cy[c] += dy * push * ma;
      }
  // and the group as a whole is held toward the middle of the panel, so the clouds do not all gather in one half
  let mx = 0, my = 0, mw = 1e-6;
  for (let j = 0; j < NS; j++) { mx += st.cx[j] * st.mass[j]; my += st.cy[j] * st.mass[j]; mw += st.mass[j]; }
  const sx = 0.6 * (32 - mx / mw), sy = 0.6 * (64 - my / mw);
  for (let j = 0; j < NS; j++) { st.cx[j] = cl(st.cx[j] + sx, 6, 58); st.cy[j] = cl(st.cy[j] + sy, 8, 120); }
}

// ---- the data --------------------------------------------------------------
let tgx = 0, tgy = 0, tgs = 0;
function datumTarget(st, i) {
  const r = st.dr[i] * st.cum[NS - 1];
  let s = 0;
  while (s < NS - 1 && r > st.cum[s]) s++;
  const b = s * NLB + st.db[i];
  tgx = st.cx[s] + st.vx[b] + st.dox[i] * st.sl[s];
  tgy = st.cy[s] + st.vy[b] + st.doy[i] * st.sl[s];
  tgs = s;
}

function newDatum(st, i, fresh) {
  st.dr[i] = rnd(st);
  st.db[i] = floor(rnd(st) * NLB);
  st.dox[i] = gs(st); st.doy[i] = gs(st);
  st.dlife[i] = 24 + 40 * rnd(st);
  st.dage[i] = fresh ? 0 : rnd(st) * st.dlife[i];
  datumTarget(st, i);
  st.dX[i] = tgx; st.dY[i] = tgy; st.dsrc[i] = tgs;
}

// ---- the dots --------------------------------------------------------------
let msx = 0, msy = 0, mzc = 0, mzs = 0, msS = 0;
const acc = new Float64Array(NS);
// how strongly the share of one cloud in a place decides its colour: a hill of one cloud keeps that cloud's colour,
// and only where two shares are close do the colours run together
const SHARP = 2.6;
// the hue vector of a place from the share each cloud has in the density there; it sets mzc, mzs
function mixHue(sum) {
  let a = 0, zc = 0, zs = 0;
  for (let s = 0; s < NS; s++) {
    const f = acc[s] / sum, e = f > 0 ? pow(f, SHARP) : 0;
    a += e; zc += e * HC[s]; zs += e * HS[s];
  }
  mzc = zc / a; mzs = zs / a;
}
// the Gaussian-weighted mean of the data around (x, y), and the colour of the clouds that make the density there
function meanShift(st, x, y, h) {
  const inv = 0.5 / (h * h), cut = 24 * h * h;
  const X = st.dX, Y = st.dY, Wt = st.dw, Sr = st.dsrc;
  let sum = 0, ax = 0, ay = 0;
  acc.fill(0);
  for (let j = 0; j < ND; j++) {
    const w = Wt[j];
    if (w < 0.01) continue;
    const dx = X[j] - x, dy = Y[j] - y, d2 = dx * dx + dy * dy;
    if (d2 > cut) continue;
    const k = w * exp(-d2 * inv);
    sum += k; ax += k * X[j]; ay += k * Y[j]; acc[Sr[j]] += k;
  }
  msS = sum;
  if (sum > 1e-9) { msx = ax / sum; msy = ay / sum; mixHue(sum); }
}

function recordTail(st, p, force) {
  const o = p * NT;
  if (!force && st.qhn[p] > 0) {
    const last = (st.qhh[p] - 1 + NT) % NT, dx = st.qx[p] - st.qhx[o + last], dy = st.qy[p] - st.qhy[o + last];
    if (dx * dx + dy * dy < 0.2) return;
  }
  const i = st.qhh[p];
  st.qhx[o + i] = st.qx[p]; st.qhy[o + i] = st.qy[p]; st.qht[o + i] = st.t;
  st.qhh[p] = (i + 1) % NT;
  if (st.qhn[p] < NT) st.qhn[p]++;
}

function birth(st, p) {
  // a dot is born somewhere on the skirts of the data, a few kernel widths from a datum, wherever the density there is not nil
  let bx = 0, by = 0, ok = false;
  const sg = 4 + min(1.4 * st.h, 18);
  for (let n = 0; n < 14 && !ok; n++) {
    const c = floor(rnd(st) * ND);
    if (st.dw[c] < 0.7) continue;
    const x = st.dX[c] + gs(st) * sg, y = st.dY[c] + gs(st) * sg;
    if (x < -3 || x > W + 3 || y < -3 || y > H + 3) continue;
    meanShift(st, x, y, st.h);
    if (msS > 0.04) { bx = x; by = y; ok = true; }
  }
  if (!ok) { st.qt[p] = 0.1; return; }
  st.qx[p] = bx; st.qy[p] = by;
  st.qs[p] = 1; st.qage[p] = 0; st.qclimb[p] = 0; st.qdock[p] = 0; st.qfade[p] = 0;
  st.qD[p] = 1 + 3.5 * rnd(st);
  st.qar[p] = 0;
  st.qzc[p] = mzc; st.qzs[p] = mzs;
  st.qox[p] = gs(st); st.qoy[p] = gs(st); st.qrad[p] = 0.4 + 0.6 * rnd(st);
  st.qhn[p] = 0; st.qhh[p] = 0;
  recordTail(st, p, true);
}

function stepWorld(st, d) {
  const m = st.pace, dm = d * m, k = st.k;
  st.t += d; st.ts += dm; st.d = d;
  // the clouds wander, and take on or give up data as the Clusters knob asks
  for (let j = 0; j < NS; j++) {
    st.ox[j] = ou(st, st.ox[j], dm, 11); st.oy[j] = ou(st, st.oy[j], dm, 12);
        for (let n = 0; n < NLB; n++) { const b = j * NLB + n; st.lx[b] = ou(st, st.lx[b], dm, 8 + 0.9 * n); st.ly[b] = ou(st, st.ly[b], dm, 9 - 0.7 * n); }
    st.ls[j] = ou(st, st.ls[j], dm, 14); st.shr[j] = ou(st, st.shr[j], dm, 16);
    const want = j < 3 ? 1 : cl(k[2] - (j - 3), 0, 1);
    st.mass[j] += (want - st.mass[j]) * (1 - exp(-d / 1.6));
  }
  geometry(st);
  // the bandwidth: the knob, and a breathing of about a third each way that never comes round to the same shape
  st.ob = ou(st, st.ob, dm, 12);
  const ts = st.ts, br = 0.55 * sin(0.29 * ts + 1.3) + 0.36 * sin(0.113 * ts + 0.5) + 0.3 * st.ob;
  const hk = hOf(k[1]);
  st.h += (hk * exp(0.5 * br) - st.h) * (1 - exp(-d / 0.15));
  // the data drift after their cloud, are born into it and die out of it
  const ga = 1 - exp(-d / 0.9);
  for (let i = 0; i < ND; i++) {
    st.dage[i] += dm;
    if (st.dage[i] >= st.dlife[i]) newDatum(st, i, true);
    else {
      datumTarget(st, i);
      st.dX[i] += (tgx - st.dX[i]) * ga; st.dY[i] += (tgy - st.dY[i]) * ga;
      st.dsrc[i] = tgs;
    }
    const a = st.dage[i], L = st.dlife[i];
    st.dw[i] = sstep(0, 1.6, a) * (1 - sstep(L - 1.6, L, a));
  }
  // the dots climb
  const gk = 1 - exp(-dm * RATE), gc = 1 - exp(-d / 0.3), h = st.h, vmax = 13 * pow(m, 0.7);
  for (let p = 0; p < NPR; p++) {
    if (st.qs[p] === 0) {
      st.qt[p] -= dm;
      if (st.qt[p] <= 0) birth(st, p);
      continue;
    }
    st.qage[p] += dm;
    st.qox[p] = ou(st, st.qox[p], d, 1.1); st.qoy[p] = ou(st, st.qoy[p], d, 1.1);
    meanShift(st, st.qx[p], st.qy[p], h);
    if (msS < 1e-9) {
      if (st.qs[p] < 3) { st.qs[p] = 3; st.qfade[p] = 0; }
    } else {
      const sx = msx - st.qx[p], sy = msy - st.qy[p], sm = sqrt(sx * sx + sy * sy);
      const mv = min(sm * gk, vmax * d), f = sm > 1e-9 ? mv / sm : 0;
      st.qx[p] += sx * f; st.qy[p] += sy * f;
      st.qzc[p] += (mzc - st.qzc[p]) * gc; st.qzs[p] += (mzs - st.qzs[p]) * gc;
      // a dot is at its summit once the step it would take is small beside the kernel
      const tar = 1 - sstep(0.04, 0.3, sm / h);
      st.qar[p] += (tar - st.qar[p]) * (1 - exp(-dm / 0.5));
      if (st.qs[p] === 1) {
        st.qclimb[p] += dm;
        if (sm < 0.07 * h || st.qclimb[p] > 6.5) { st.qs[p] = 2; st.qdock[p] = 0; }
      }
    }
    if (st.qs[p] === 2) {
      st.qdock[p] += dm;
      if (st.qdock[p] > st.qD[p]) { st.qs[p] = 3; st.qfade[p] = 0; }
    }
    if (st.qs[p] === 3) {
      st.qfade[p] += dm;
      if (st.qfade[p] > 0.7) { st.qs[p] = 0; st.qt[p] = 0.05 + 1.1 * rnd(st); continue; }
    }
    if (!isFinite(st.qx[p] + st.qy[p])) { st.qs[p] = 0; st.qt[p] = 0.3; continue; }
    recordTail(st, p, false);
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], 0, 3), cl(kv[3], 0, 0.12)];
  st.k1 = st.k[0];
  const pace = 0.28 * exp(1.95 * (st.k[3] / 0.12));
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.pace = pace;
    st.h = hOf(st.k[1]);
    for (let j = 0; j < NS; j++) st.mass[j] = j < 3 ? 1 : cl(st.k[2] - (j - 3), 0, 1);
    geometry(st);
    for (let i = 0; i < ND; i++) newDatum(st, i, false);
    for (let p = 0; p < NPR; p++) { st.qs[p] = 0; st.qt[p] = rnd(st) * 3; }
    // the first picture has been running for a while: the data have drifted into their clouds and the dots are part way up
    const h = 1 / 30;
    for (let f = 0; f < 600; f++) stepWorld(st, h);
    st.pm = 0;
  }
  st.pace += (pace - st.pace) * (1 - exp(-d / 0.25));
  stepWorld(st, d);
}

// ---- drawing ---------------------------------------------------------------
const kxs = new Float64Array(GW), kys = new Float64Array(GH);

// the 2 x 2 LED cells of src to the LEDs, by Catmull-Rom along each axis
function interp(src, tmp, dst) {
  for (let gy = 0; gy < GH; gy++) {
    const row = gy * GW;
    for (let x = 0; x < W; x++) {
      const o = x * 4;
      tmp[gy * W + x] = XW[o] * src[row + XI[o]] + XW[o + 1] * src[row + XI[o + 1]] + XW[o + 2] * src[row + XI[o + 2]] + XW[o + 3] * src[row + XI[o + 3]];
    }
  }
  for (let y = 0; y < H; y++) {
    const o = y * 4, a = YI[o] * W, b = YI[o + 1] * W, c = YI[o + 2] * W, e = YI[o + 3] * W;
    const w0 = YW[o], w1 = YW[o + 1], w2 = YW[o + 2], w3 = YW[o + 3];
    for (let x = 0; x < W; x++) dst[y * W + x] = w0 * tmp[a + x] + w1 * tmp[b + x] + w2 * tmp[c + x] + w3 * tmp[e + x];
  }
}

const ULO = 0.015, TERR = 6;
const BG = 0.82;         // brightness of the landscape at its highest peak
const DOT = 1.6;        // brightness of a dot at its summit

// one soft 2 x 2 LED dot of colour (r, g, b) added at (x, y)
function splat(D, x, y, r, g, b) {
  const p0 = max(0, ceil(x - 2.2)), p1 = min(W - 1, floor(x + 1.2));
  const q0 = max(0, ceil(y - 2.2)), q1 = min(H - 1, floor(y + 1.2));
  for (let yy = q0; yy <= q1; yy++) {
    const ey = yy + 0.5 - y;
    for (let xx = p0; xx <= p1; xx++) {
      const ex = xx + 0.5 - x, r2 = ex * ex + ey * ey;
      if (r2 > 2.9) continue;
      const kk = exp(-r2 / 1.04), o = (yy * W + xx) * 3;
      D[o] += r * kk; D[o + 1] += g * kk; D[o + 2] += b * kk;
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const { P, ZC, ZS, Pi, Ci, Si, D, tmp } = st;
  const h = st.h, inv = 0.5 / (h * h), reach = 3.3 * h, k1 = st.k1;

  // ---- the density of the data on the grid, one sheet for each cloud
  const SA = st.SA;
  SA.fill(0);
  for (let j = 0; j < ND; j++) {
    const w = st.dw[j];
    if (w < 0.01) continue;
    const x = st.dX[j], y = st.dY[j], base = st.dsrc[j] * NG;
    const gx0 = max(0, floor((x - reach) / GC)), gx1 = min(GW - 1, ceil((x + reach) / GC));
    const gy0 = max(0, floor((y - reach) / GC)), gy1 = min(GH - 1, ceil((y + reach) / GC));
    if (gx0 > gx1 || gy0 > gy1) continue;
    for (let g = gx0; g <= gx1; g++) { const dx = (g + 0.5) * GC - x; kxs[g] = exp(-dx * dx * inv); }
    for (let g = gy0; g <= gy1; g++) { const dy = (g + 0.5) * GC - y; kys[g] = w * exp(-dy * dy * inv); }
    for (let gy = gy0; gy <= gy1; gy++) {
      const a = kys[gy], row = base + gy * GW;
      for (let gx = gx0; gx <= gx1; gx++) SA[row + gx] += a * kxs[gx];
    }
  }
  // the density in each cell, and the colour its clouds' shares give it
  let pmax = 1e-6;
  for (let g = 0; g < NG; g++) {
    let sum = 0;
    for (let s = 0; s < NS; s++) { const v = SA[s * NG + g]; acc[s] = v; sum += v; }
    P[g] = sum;
    if (sum > pmax) pmax = sum;
    if (sum > 1e-7) { mixHue(sum); ZC[g] = sum * mzc; ZS[g] = sum * mzs; } else { ZC[g] = 0; ZS[g] = 0; }
  }
  st.pm = st.pm > 0 ? st.pm + (pmax - st.pm) * (1 - exp(-st.d / 0.4)) : pmax;
  const pm = max(st.pm, 1e-6);
  // every hill is lit up to its own top: the density is divided by the highest density within a few kernel widths of the place,
  // so a small cloud shines as brightly as the heaviest one
  const R = cl(round(1.3 * h), 4, 16), UM = st.UM, UT = st.UT, U = st.U;
  for (let gy = 0; gy < GH; gy++) {
    const row = gy * GW;
    for (let gx = 0; gx < GW; gx++) {
      let mx = 0;
      for (let q = max(0, gx - R); q <= min(GW - 1, gx + R); q++) if (P[row + q] > mx) mx = P[row + q];
      UT[row + gx] = mx;
    }
  }
  for (let gx = 0; gx < GW; gx++)
    for (let gy = 0; gy < GH; gy++) {
      let mx = 0;
      for (let q = max(0, gy - R); q <= min(GH - 1, gy + R); q++) if (UT[q * GW + gx] > mx) mx = UT[q * GW + gx];
      UM[gy * GW + gx] = mx;
    }
  // the maximum has square corners; two passes of a 3 x 3 blur round them
  for (let pass = 0; pass < 2; pass++) {
    for (let gy = 0; gy < GH; gy++)
      for (let gx = 0; gx < GW; gx++) {
        let sum = 0, n = 0;
        for (let yy = max(0, gy - 1); yy <= min(GH - 1, gy + 1); yy++)
          for (let xx = max(0, gx - 1); xx <= min(GW - 1, gx + 1); xx++) { sum += UM[yy * GW + xx]; n++; }
        UT[gy * GW + gx] = sum / n;
      }
    UM.set(UT);
  }
  for (let g = 0; g < NG; g++) U[g] = min(P[g] / max(UM[g], 0.22 * pm), 1);
  interp(U, tmp, st.Ui); interp(P, tmp, Pi); interp(ZC, tmp, Ci); interp(ZS, tmp, Si);

  // ---- the dots: a tail and a head, each 2 LEDs thick
  D.fill(0);
  for (let p = 0; p < NPR; p++) {
    const sN = st.qs[p];
    if (sN === 0) continue;
    const vis = sstep(0, 0.5, st.qage[p]) * (sN === 3 ? 1 - sstep(0, 0.7, st.qfade[p]) : 1);
    if (vis < 0.01) continue;
    const ar = st.qar[p], mag = sqrt(st.qzc[p] * st.qzc[p] + st.qzs[p] * st.qzs[p]);
    const sat = (0.28 + 0.34 * ar) * (0.6 + 0.4 * sqrt(min(mag, 1)));
    hsv(atan2(st.qzs[p], st.qzc[p]) / TAU + k1, sat, 1);
    const gn = lumGain();
    const flash = sN === 2 ? 0.4 * exp(-st.qdock[p] / 0.35) : 0;
    const amp = DOT * gn * vis * (0.72 + 0.28 * ar + flash);
    const o = p * NT, n = st.qhn[p];
    for (let q = 1; q < n; q++) {
      const i = (st.qhh[p] - 1 - q + NT * 2) % NT, age = st.t - st.qht[o + i];
      if (age > TTAIL) break;
      const al = pow(1 - age / TTAIL, 1.5) * 0.1 * amp;
      splat(D, st.qhx[o + i], st.qhy[o + i], cr * al, cg * al, cb * al);
    }
    // near its summit a dot loosens into a swarm about it, a shimmering crowd the width of a part of the kernel
    const sw = sstep(0.3, 0.9, ar) * 0.7 * min(h, 8) * st.qrad[p];
    splat(D, st.qx[p] + st.qox[p] * sw, st.qy[p] + st.qoy[p] * sw, cr * amp, cg * amp, cb * amp);
  }

  // ---- put the layers together. The dots saturate into their own colour and never into white
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, o = i * 3;
      let bgr = 0, bgg = 0, bgb = 0;
      const u = min(st.Ui[i], 1);
      if (u > ULO) {
        let t = pow(u, 0.5);
        // a stair of terraces under the smooth slope, so the contours of the landscape show as soft bands
        const q = t * TERR, f = q - floor(q);
        t = 0.2 * t + 0.8 * ((floor(q) + sstep(0.35, 0.65, f)) / TERR);
        const zc = Ci[i], zs = Si[i], mag = sqrt(zc * zc + zs * zs) / max(Pi[i], 1e-9);
        hsv(atan2(zs, zc) / TAU + k1, 0.92 * (0.6 + 0.4 * sqrt(min(mag, 1))), 1);
        // every other band a little darker, so the terraces read as the contour bands of a map
        const band = 1 - 0.2 * (floor(q) % 2 === 1 ? 1 - sstep(0.35, 0.65, f) : sstep(0.35, 0.65, f));
        const b = BG * lumGain() * pow(t, 1.2) * band * sstep(ULO, 3 * ULO, u);
        bgr = cr * b; bgg = cg * b; bgb = cb * b;
      }
      let dr = D[o], dg = D[o + 1], db = D[o + 2];
      const m = max(dr, dg, db);
      if (m > 0.6) {
        const mp = 0.6 + 0.25 * (1 - exp(-(m - 0.6) / 0.25)), s = mp / m;
        dr *= s; dg *= s; db *= s;
      }
      const R = 1 - (1 - bgr) * (1 - dr), G = 1 - (1 - bgg) * (1 - dg), B = 1 - (1 - bgb) * (1 - db);
      display.setPixel(x, y, Math.round(cl(R, 0, 1) * 255), Math.round(cl(G, 0, 1) * 255), Math.round(cl(B, 0, 1) * 255));
    }
}
