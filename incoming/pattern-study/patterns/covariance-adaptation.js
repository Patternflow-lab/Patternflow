// ===== Patternflow pattern =====
// Title:   Covariance Adaptation
// Family:  evolutionstrategies
// Idea:    A live covariance matrix adaptation evolution strategy hunts the sliding floor of a bent, narrow Rosenbrock valley drawn as banded contours: each generation throws a cloud of glowing offspring and lights the best half, then moves its Gaussian by the published rules, so a cool 1-sigma ring that starts as a round blob stretches into a needle along the valley and swells again when the valley turns.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the CMA evolution strategy (Nikolaus Hansen and Andreas Ostermeier, 1996 and 2001, and Hansen's tutorial of 2016) on the evolution strategies of Ingo Rechenberg and Hans-Paul Schwefel (1960s), run on a bent banana valley after Howard Rosenbrock (1960), from memory
// Round:   311
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.2..6, Offspring=-1..1, Narrow=-1..1
//
// Knob 1: Hue. Turns the map, the offspring and the rings together. At 0 the contours are azure fading to violet and the offspring orange-gold. The rings, echoes and trail wander between ice white and a strong cyan that leans green or violet, on periods of 71 to 167 s. A drift of up to 0.08 is added to the knob.
// Knob 2: Pace. 0.2 to 6, opening at 2. Generations come 0.65 times Pace a second (1.3 at the opening, 3.9 at 6) and the valley moves at 0.1 plus 0.45 times Pace of its own seconds a second. At 0.2 a cloud comes every seven seconds.
// Knob 3: Offspring. -1 to 1, opening at 0. Population lambda = 6 times 8 to the power of (Offspring + 1) / 2: 6 at -1, 17 at 0, 48 at 1, the best half chosen. Few make fat dots 4.5 LED across and a noisy ellipse. Many make 3.4 LED dots and a smooth ellipse.
// Knob 4: Narrow. -1 to 1, opening at 0.06. The condition number of the valley: 1 at -1 (a round bowl, the ring a circle that shrinks onto the minimum), about 100 at the opening where the floor is 7 LED across, 700 at 1 where it is 2.7.
//
// The model. The valley is f = u^2 + e^2, u = a / La - u0 along it and e = (c - g(a)) / Lc across it, in LEDs: La about 36, Lc = La over the root of the condition number, g a floor bent up to 13 LED off straight. Centre, angle, bend and length drift on incommensurate sines and slow random walks. The minimum slides along the valley by up to 34 LED, and every 8 to 38 landscape seconds something jumps: the minimum to the far end, the whole valley 18 to 30 LED up or down, the angle by 0.6 to 1.2 radians, or the bend by 7 to 11 LED. For a third of every 93 landscape seconds the valley is swung 83 degrees, across the panel.
// The strategy is Hansen's (mu/mu_w, lambda) CMA-ES in two dimensions: weights ln(mu + 0.5) - ln i over the best half, evolution paths p_sigma and p_c, the step size from the path length, C by the rank-one and rank-mu updates. The cloud appears at once and the best half lights 0.4 generation later.
// Guards, in LEDs. No 1-sigma axis under 3.8 to 6.8 (a smaller ellipse is scaled up whole, so it keeps its shape), none over 24, the axes within 20 to 1, sigma within 1.4 to 20. A mean 14 LED off the panel restarts the strategy at a random place with a round C of 9 LED, and the ring flashes. The first frame is 20 s into a run at the opening pace.
// The picture. The map is log10 f over 4.6 decades in bands a third of a decade wide, light and dark in turn where a band is over 3 LED across. The ring is 2 LED wide, the 2-sigma ring under a third as bright, with 14 echoes one every 1.5 s fading over 18 s and a trail of the mean 26 to 40 s long.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, log, sqrt, sin, cos, atan2, tanh, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const LN10 = 2.302585093;

const STEP = 1 / 30;
const MAX_SD = 24, MAX_RATIO = 20; // the cloud's 1-sigma axes, in LEDs
const minSd = (lam) => 3.4 + 0.07 * lam; // the least they may be
const SIG_MIN = 1.4, SIG_MAX = 20;
const MARGIN = 14; // LEDs off the panel before a restart
const NLUT = 1024;
const LV0 = -2.5, LVSPAN = 4.6; // the map covers 4.6 decades of f, wider for a narrower valley, in bands of a third of a decade
const CHIN = sqrt(2) * (1 - 1 / 8 + 1 / 84);

function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(st) {
  const u = max(1e-6, rnd(st)), v = rnd(st);
  return cl(sqrt(-2 * log(u)) * cos(TAU * v), -3, 3);
}

let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// ---- 2 x 2 symmetric eigen: l1 along (c, s), l2 along (-s, c)
function eig2(a, b, c, o) {
  const h = 0.5 * (a + c), r = sqrt(0.25 * (a - c) * (a - c) + b * b);
  o.l1 = h + r;
  o.l2 = max(1e-9, h - r);
  const ph = 0.5 * atan2(2 * b, a - c);
  o.c = cos(ph);
  o.s = sin(ph);
}

const lamOf = (v) => cl(Math.round(6 * pow(8, (cl(v, -1, 1) + 1) / 2)), 6, 48); // 6 at -1, 17 at 0, 48 at 1
const condOf = (n) => 2.85 * pow((cl(n, -1, 1) + 1) / 2, 0.55); // log10 of the condition number

// a Rosenbrock valley in a rotated frame: f = ((a / La) - u0)^2 + ((c - floor(a)) / Lc)^2
function fval(L, x, y) {
  const dx = x - L.cx, dy = y - L.cy;
  const a = dx * L.sn + dy * L.cs, c = dx * L.cs - dy * L.sn;
  const s = a / L.La, sc = cl(s, -2.6, 2.6);
  const e = (c - L.bend * (sc * sc + L.skew * sc * sc * sc)) / L.Lc, u = s - L.u0;
  return u * u + e * e;
}

const NOU = 8;
const OU_TAU = [45, 45, 60, 70, 60, 50, 60, 14];
const OU_SIG = [6, 9, 0.2, 0.1, 0.2, 2.4, 0.18, 7]; // x y th la cond bend skew slide

function swing(t) {
  const z = sin(0.0337 * t + 2.0);
  return (z < 0 ? -1 : 1) * 1.45 * sstep(0.75, 0.95, abs(z));
}
const softlim = (v, lo, hi) => {
  const m = 0.5 * (lo + hi), h = 0.5 * (hi - lo);
  return m + h * tanh((v - m) / h);
};

function landscape(st, L) {
  const t = st.tw, o = st.ou;
  const th = 0.34 * sin(0.083 * t + 0.9) + 0.26 * sin(0.151 * t + 2.6) + 0.2 * sin(0.047 * t + 4.4) + swing(t) + o[2];
  const La = 36 * exp(0.1 * sin(0.057 * t + 0.3) + 0.07 * sin(0.131 * t + 1.9) + o[3]);
  const lc = min(3.05, condOf(st.ks[3]) * exp(0.16 * sin(0.067 * t + 2.2) + 0.1 * sin(0.149 * t + 0.2) + 0.6 * o[4]));
  const nf = min(1, lc / 1.4);
  const bend = nf * (11 * (0.8 * sin(0.061 * t + 0.7) + 0.4 * sin(0.137 * t + 3.0)) + o[5]);
  const skew = 0.5 * sin(0.049 * t + 1.1) + o[6];
  const a0 = 55 * tanh((34 * tanh(1.8 * (0.7 * sin(0.2 * t + 2.0) + 0.3 * sin(0.37 * t + 0.5))) + o[7]) / 55);
  const sn = sin(th), cs = cos(th);
  const s0 = a0 / La, cf0 = bend * (s0 * s0 + skew * s0 * s0 * s0);
  // the optimum, pulled into the panel
  const bx = 32 + 11 * sin(0.071 * t + 1.3) + 5 * sin(0.173 * t + 4.1) + o[0];
  const by = 64 + 22 * sin(0.047 * t + 0.4) + 8 * sin(0.119 * t + 2.2) + o[1];
  const ox = softlim(bx + a0 * sn + cf0 * cs, 9, 55), oy = softlim(by + a0 * cs - cf0 * sn, 10, 118);
  L.cx = ox - a0 * sn - cf0 * cs;
  L.cy = oy - a0 * cs + cf0 * sn;
  L.sn = sn; L.cs = cs; L.th = th;
  L.La = La; L.Lc = La / pow(10, 0.5 * lc);
  L.bend = bend; L.skew = skew; L.u0 = s0;
  L.ox = ox; L.oy = oy; L.lc = lc;
}

function stepLandscape(st, h) {
  const o = st.ou;
  for (let i = 0; i < NOU; i++) {
    const k = exp(-h / OU_TAU[i]);
    o[i] = o[i] * k + OU_SIG[i] * sqrt(1 - k * k) * gauss(st);
  }
  // a pending jump slides in over about a second
  const d = 1 - exp(-h / 0.45);
  for (let i = 0; i < NOU; i++) { const j = st.jr[i] * d; o[i] += j; st.jr[i] -= j; }
  if (st.tw >= st.nextJump) {
    const r = rnd(st);
    if (r < 0.55) {
      // the optimum jumps along the valley
      const sgn = (st.L.u0 > 0) === (rnd(st) < 0.75) ? -1 : 1;
      st.jr[7] += sgn * (28 + 20 * rnd(st));
    } else if (r < 0.75) {
      const dir = (rnd(st) < 0.5 ? 0 : PI) + (rnd(st) - 0.5) * 1.3, len = 18 + 12 * rnd(st);
      st.jr[0] += len * sin(dir); st.jr[1] += len * cos(dir);
      st.jr[2] += (rnd(st) - 0.5) * 0.5;
    } else if (r < 0.9) {
      st.jr[2] += (rnd(st) < 0.5 ? -1 : 1) * (0.6 + 0.6 * rnd(st));
    } else {
      st.jr[5] += (rnd(st) < 0.5 ? -1 : 1) * (7 + 4 * rnd(st));
      st.jr[4] += (rnd(st) - 0.5) * 0.5;
    }
    st.nextJump = st.tw + 8 + 30 * rnd(st);
  }
}

function newStrategy(st, c) {
  c.m = [10 + 44 * rnd(st), 14 + 100 * rnd(st)];
  c.sig = 9;
  c.C = [1, 0, 1];
  c.ps = [0, 0]; c.pc = [0, 0];
  c.g = 0;
}

function sampleGen(st) {
  const c = st.cma, L = st.L, lam = lamOf(st.k[2]);
  const e = st.e1;
  eig2(c.C[0], c.C[1], c.C[2], e);
  const s1 = sqrt(e.l1), s2 = sqrt(e.l2);
  const gen = [];
  for (let k = 0; k < lam; k++) {
    const z1 = gauss(st) * s1, z2 = gauss(st) * s2;
    const yx = e.c * z1 - e.s * z2, yy = e.s * z1 + e.c * z2;
    const x = c.m[0] + c.sig * yx, y = c.m[1] + c.sig * yy;
    gen.push({ x, y, yx, yy, f: fval(L, x, y), born: st.tg, selAt: -1, die: st.tg + 4 / st.rate, wr: 0, q: 0.85 + 0.3 * rnd(st) });
  }
  st.gen = gen;
  for (let k = 0; k < lam; k++) st.dots.push(gen[k]);
}

function selectGen(st) {
  const c = st.cma, gen = st.gen, lam = gen.length, T = 1 / st.rate;
  const order = gen.slice().sort((p, q) => p.f - q.f);
  const mu = max(1, floor(lam / 2));
  const w = [];
  let ws = 0;
  for (let i = 0; i < mu; i++) { w.push(log(mu + 0.5) - log(i + 1)); ws += w[i]; }
  let w2 = 0;
  for (let i = 0; i < mu; i++) { w[i] /= ws; w2 += w[i] * w[i]; }
  const mueff = 1 / w2, n = 2;
  const cs = (mueff + 2) / (n + mueff + 5);
  const ds = 1 + 2 * max(0, sqrt((mueff - 1) / (n + 1)) - 1) + cs;
  const cc = (4 + mueff / n) / (n + 4 + 2 * mueff / n);
  const c1 = 2 / ((n + 1.3) * (n + 1.3) + mueff);
  const cmu = min(1 - c1, (2 * (mueff - 2 + 1 / mueff)) / ((n + 2) * (n + 2) + mueff));
  // what the dots show
  const dieSel = st.tg + cl(0.8 * T + 0.1, 0.4, 6), dieRej = st.tg + cl(0.45 * T, 0.25, 3);
  for (let i = 0; i < lam; i++) {
    const d = order[i];
    d.selAt = st.tg;
    if (i < mu) { d.wr = w[i] / w[0]; d.die = dieSel; d.sel = 1; } else { d.wr = 0; d.die = dieRej; d.sel = 0; }
  }
  // the update, as in Hansen's tutorial
  let ywx = 0, ywy = 0;
  for (let i = 0; i < mu; i++) { ywx += w[i] * order[i].yx; ywy += w[i] * order[i].yy; }
  const e = st.e1;
  eig2(c.C[0], c.C[1], c.C[2], e);
  const t1 = (e.c * ywx + e.s * ywy) / sqrt(e.l1), t2 = (-e.s * ywx + e.c * ywy) / sqrt(e.l2);
  const ix = e.c * t1 - e.s * t2, iy = e.s * t1 + e.c * t2;
  c.m[0] += c.sig * ywx; c.m[1] += c.sig * ywy;
  const kp = sqrt(cs * (2 - cs) * mueff);
  c.ps[0] = (1 - cs) * c.ps[0] + kp * ix; c.ps[1] = (1 - cs) * c.ps[1] + kp * iy;
  const nps = sqrt(c.ps[0] * c.ps[0] + c.ps[1] * c.ps[1]);
  c.g++;
  const hs = nps / sqrt(1 - pow(1 - cs, 2 * c.g)) < (1.4 + 2 / (n + 1)) * CHIN ? 1 : 0;
  const kc = hs * sqrt(cc * (2 - cc) * mueff);
  c.pc[0] = (1 - cc) * c.pc[0] + kc * ywx; c.pc[1] = (1 - cc) * c.pc[1] + kc * ywy;
  let rxx = 0, rxy = 0, ryy = 0;
  for (let i = 0; i < mu; i++) {
    const a = order[i].yx, b = order[i].yy;
    rxx += w[i] * a * a; rxy += w[i] * a * b; ryy += w[i] * b * b;
  }
  const keep = 1 - c1 - cmu, dh = (1 - hs) * cc * (2 - cc);
  c.C[0] = keep * c.C[0] + c1 * (c.pc[0] * c.pc[0] + dh * c.C[0]) + cmu * rxx;
  c.C[1] = keep * c.C[1] + c1 * (c.pc[0] * c.pc[1] + dh * c.C[1]) + cmu * rxy;
  c.C[2] = keep * c.C[2] + c1 * (c.pc[1] * c.pc[1] + dh * c.C[2]) + cmu * ryy;
  c.sig *= exp(cl((cs / ds) * (nps / CHIN - 1), -0.7, 0.7));
  guard(st);
}

// the strategy may not die: floors and caps in LEDs, and a restart when the mean leaves the panel
function guard(st) {
  const c = st.cma, e = st.e1;
  const ok = isFinite(c.m[0] + c.m[1] + c.sig + c.C[0] + c.C[1] + c.C[2]) && c.C[0] > 0 && c.C[2] > 0;
  if (!ok || c.m[0] < -MARGIN || c.m[0] > W + MARGIN || c.m[1] < -MARGIN || c.m[1] > H + MARGIN) { restart(st); return; }
  eig2(c.C[0], c.C[1], c.C[2], e);
  let sa = c.sig * sqrt(e.l1), sb = c.sig * sqrt(e.l2);
  const ms = minSd(lamOf(st.k[2]));
  sb = max(sb, sa / MAX_RATIO);
  // under the floor the whole ellipse scales up, keeping its shape
  if (sb < ms) { const f = ms / sb; sa *= f; sb = ms; }
  sa = min(sa, MAX_SD);
  sb = min(sb, sa);
  c.sig = cl(c.sig, SIG_MIN, SIG_MAX);
  const l1 = (sa / c.sig) * (sa / c.sig), l2 = (sb / c.sig) * (sb / c.sig);
  c.C[0] = l1 * e.c * e.c + l2 * e.s * e.s;
  c.C[1] = (l1 - l2) * e.c * e.s;
  c.C[2] = l1 * e.s * e.s + l2 * e.c * e.c;
}

function restart(st) {
  newStrategy(st, st.cma);
  st.flash = 1;
  st.trail.length = 0;
  st.echo.length = 0;
  shown(st, true);
}

// the distribution the ring follows
function shown(st, jump) {
  const c = st.cma, d = st.dm, s2 = c.sig * c.sig;
  const k = jump ? 1 : 1 - exp(-STEP / cl(0.3 / st.rate, 0.08, 1.2));
  d.x += (c.m[0] - d.x) * k; d.y += (c.m[1] - d.y) * k;
  d.a += (s2 * c.C[0] - d.a) * k; d.b += (s2 * c.C[1] - d.b) * k; d.c += (s2 * c.C[2] - d.c) * k;
}

function rateOf(p) { return cl(0.65 * p, 0.14, 3.9); }

function stepWorld(st, h) {
  st.time += h;
  const p = st.pforce > 0 ? st.pforce : st.ks[1];
  st.rate = rateOf(p);
  const dtw = h * (0.1 + 0.45 * p);
  st.tw += dtw;
  stepLandscape(st, dtw);
  landscape(st, st.L);
  st.tg += h;
  const T = 1 / st.rate;
  if (st.stage === 0 && st.tg >= st.tNext) {
    sampleGen(st);
    st.tSel = st.tg + 0.4 * T;
    st.tNext = st.tg + T;
    st.stage = 1;
  } else if (st.stage === 1 && st.tg >= st.tSel) {
    selectGen(st);
    st.stage = 0;
  }
  shown(st, false);
  st.flash *= exp(-h / 0.5);
  // an echo of the ellipse every 1.5 s
  st.te += h;
  if (st.te >= 1.5) {
    st.te = 0;
    const d = st.dm;
    st.echo.push({ x: d.x, y: d.y, a: d.a, b: d.b, c: d.c, t: st.tg });
    if (st.echo.length > 14) st.echo.shift();
  }
  // the trail of the shown mean
  st.tt += h;
  if (st.tt >= 0.1) {
    st.tt = 0;
    st.trail.push([st.dm.x, st.dm.y, st.tg]);
    if (st.trail.length > 400) st.trail.shift();
  }
  const ds = st.dots;
  let n = 0;
  for (let i = 0; i < ds.length; i++) if (ds[i].die > st.tg) ds[n++] = ds[i];
  ds.length = n;
}

export function setup(params) {
  const st = {
    init: false, time: 0, tw: 0, tg: 0, tt: 0, te: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], rate: 1.7, pforce: 0,
    ou: [0, 0, 0, 0, 0, 0, 0, 0], jr: [0, 0, 0, 0, 0, 0, 0, 0], nextJump: 30,
    L: { cx: 32, cy: 64, sn: 0, cs: 1, th: 0, La: 36, Lc: 3, bend: 0, skew: 0, u0: 0, ox: 32, oy: 64, lc: 2 },
    cma: { m: [32, 64], sig: 9, C: [1, 0, 1], ps: [0, 0], pc: [0, 0], g: 0 },
    e1: { l1: 1, l2: 1, c: 1, s: 0 }, e2: { l1: 1, l2: 1, c: 1, s: 0 },
    dm: { x: 32, y: 64, a: 81, b: 0, c: 81 },
    gen: [], dots: [], trail: [], echo: [], stage: 0, tNext: 0, tSel: 0, flash: 0,
    B: new Float32Array(W * H * 3), lev: new Float32Array(W * H),
    lr: new Float32Array(NLUT), lg: new Float32Array(NLUT), lb: new Float32Array(NLUT), lutH: -9,
  };
  params.st = st;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0.2, 6), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    // open mid-search: a bent valley near the long axis, the strategy 20 s in
    let best = 0;
    for (let i = 0; i < 40; i++) {
      st.tw = 500 * rnd(st);
      landscape(st, st.L);
      const good = abs(st.L.th) < 0.5 && abs(st.L.bend) > 6 && abs(swing(st.tw + 20)) < 0.2;
      if (good) { best = st.tw; break; }
      best = st.tw;
    }
    st.tw = best;
    st.nextJump = st.tw + 25 + 25 * rnd(st);
    landscape(st, st.L);
    newStrategy(st, st.cma);
    st.dm.x = st.cma.m[0]; st.dm.y = st.cma.m[1]; st.dm.a = 81; st.dm.b = 0; st.dm.c = 81;
    st.pforce = 2;
    st.tNext = 0;
    for (let i = 0; i < 600; i++) stepWorld(st, STEP);
    st.pforce = 0;
    st.flash = 0;
  }
  const a = 1 - exp(-d / 0.25), a2 = 1 - exp(-d / 0.6);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.ks[3] += (st.k[3] - st.ks[3]) * a2;
  let rest = d;
  while (rest > 1e-6) {
    const h = min(rest, STEP);
    stepWorld(st, h);
    rest -= h;
  }
}

// the colour of a level of log f
function buildLut(st, h0) {
  for (let i = 0; i < NLUT; i++) {
    const q = i / (NLUT - 1);
    const v = 0.1 + 0.27 * pow(1 - q, 0.6);
    const wm = (1 - sstep(0, 0.2, q)) * 0.35;
    hsv(h0 + 0.2 * q, 0.38 + 0.5 * sstep(0, 0.3, q), v);
    const r0 = cr, g0 = cg, b0 = cb;
    hsv(h0 - 0.42, 0.55, v);
    st.lr[i] = lerp(r0, cr, wm); st.lg[i] = lerp(g0, cg, wm); st.lb[i] = lerp(b0, cb, wm);
  }
  st.lutH = h0;
}

// a glowing dot: a core in a faint halo, added to the buffer
function dot(B, x, y, R, r, g, b, a) {
  const Rh = R * 2.3;
  const x0 = max(0, floor(x - Rh)), x1 = min(W - 1, ceil(x + Rh));
  const y0 = max(0, floor(y - Rh)), y1 = min(H - 1, ceil(y + Rh));
  const R2 = R * R, Rh2 = Rh * Rh;
  for (let yy = y0; yy <= y1; yy++) {
    const ey = yy + 0.5 - y;
    for (let xx = x0; xx <= x1; xx++) {
      const ex = xx + 0.5 - x, d2 = ex * ex + ey * ey;
      if (d2 >= Rh2) continue;
      let f = 0;
      if (d2 < R2) { const q = 1 - d2 / R2; f = q * (0.55 + 0.45 * q); }
      const qh = 1 - d2 / Rh2;
      f += 0.12 * qh * qh;
      f *= a;
      const o = (yy * W + xx) * 3;
      B[o] += r * f; B[o + 1] += g * f; B[o + 2] += b * f;
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const h0 = 0.56 + st.ks[0] + 0.05 * sin(0.0431 * st.time + 1.0) + 0.03 * sin(0.0157 * st.time + 3.0);
  if (abs(st.lutH - h0) > 0.002) buildLut(st, h0);
  const B = st.B, L = st.L;
  B.fill(0);
  const lam = lamOf(st.ks[2]);
  const Rc = 2.25 - 0.55 * (log(lam / 6) / log(8)); // core radius in LEDs, 2.25 at 6 offspring, 1.7 at 48
  const hotH = h0 - 0.43;
  hsv(hotH, 0.82, 1); const hr = cr, hg = cg, hb = cb;
  hsv(hotH, 0.38, 1); const wr = cr, wg = cg, wb = cb; // warm white
  // rings, echoes and trail wander between ice white and a cool tint
  const rt = 0.09 * sin(0.0885 * st.time + 0.3) + 0.07 * sin(0.0556 * st.time + 3.3) + 0.05 * sin(0.0376 * st.time + 5.1);
  hsv(h0 - 0.02 + rt, 0.4 + 0.27 * sin(0.0711 * st.time + 1.9) + 0.1 * sin(0.0433 * st.time + 4.4), 1); const kr = cr, kg = cg, kb = cb;
  hsv(h0 + 0.1, 0.5, 0.8); const dr = cr, dg = cg, db = cb; // what is let go

  // the distribution the cloud is drawn from, as an ellipse
  const dm = st.dm, e = st.e2;
  eig2(dm.a, dm.b, dm.c, e);
  const ms = 0.9 * minSd(lam);
  const ea = max(ms, sqrt(e.l1)), eb = max(ms, sqrt(e.l2));
  const ia = 1 / (ea * ea), ib = 1 / (eb * eb);
  // the echoes: the earlier ellipses, fading
  const ne = st.echo.length, ec0 = [];
  for (let i = 0; i < ne; i++) {
    const q = st.echo[i], age = st.tg - q.t, al = 0.2 * pow(max(0, 1 - age / 18), 1.5);
    if (al < 0.01) continue;
    eig2(q.a, q.b, q.c, st.e1);
    const qa = max(ms, sqrt(st.e1.l1)), qb = max(ms, sqrt(st.e1.l2));
    ec0.push([q.x, q.y, st.e1.c, st.e1.s, 1 / (qa * qa), 1 / (qb * qb), al]);
  }
  const nec = ec0.length;
  // the dots are exposed by how crowded the ellipse is
  const gain = cl(1.4 / (0.6 + (lam * Rc * Rc) / (4 * ea * eb)), 0.5, 1.3);

  const Ltr = cl(26 / pow(0.1 + 0.45 * st.ks[1], 0.6), 26, 40), tg = st.tg, tr = st.trail;
  for (let i = 0; i < tr.length; i++) {
    const p = tr[i], age = tg - p[2];
    if (age >= Ltr) continue;
    const a = pow(1 - age / Ltr, 1.3) * 0.55 * sstep(0, 0.4, age);
    // dots close enough to make a line
    const q = i + 1 < tr.length ? tr[i + 1] : p, n = max(1, ceil(sqrt((q[0] - p[0]) * (q[0] - p[0]) + (q[1] - p[1]) * (q[1] - p[1])) / 0.7));
    for (let j = 0; j < n; j++) dot(B, p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n, 1.2, kr, kg, kb, a / sqrt(n));
  }

  for (let i = 0; i < st.dots.length; i++) {
    const d = st.dots[i], age = tg - d.born;
    const att = sstep(0, 0.1, age);
    let sb = 0, fade = 1, rr, gg, bb, amp;
    if (d.selAt >= 0) {
      sb = sstep(0, 0.12, tg - d.selAt);
      const u = (tg - d.selAt) / max(0.05, d.die - d.selAt);
      fade = d.sel ? 1 - sstep(0.45, 1, u) : 1 - sstep(0, 1, u);
    }
    // pale candidate, hot when chosen, dim and cool when let go
    const cr0 = lerp(hr, wr, 0.5), cg0 = lerp(hg, wg, 0.5), cb0 = lerp(hb, wb, 0.5);
    let tr = cr0, tg0 = cg0, tb = cb0, ta = 0.62;
    if (d.selAt >= 0) {
      if (d.sel) {
        const m = 0.15 + 0.6 * d.wr * d.wr;
        tr = lerp(hr, 1, m); tg0 = lerp(hg, 1, m); tb = lerp(hb, 1, m);
        ta = 1.05 + 0.5 * d.wr;
      } else { tr = dr; tg0 = dg; tb = db; ta = 0.3; }
    }
    rr = lerp(cr0, tr, sb); gg = lerp(cg0, tg0, sb); bb = lerp(cb0, tb, sb); amp = lerp(0.62, ta, sb);
    const R = Rc * d.q * (1 + 0.35 * exp(-age / 0.15)) * (d.sel ? 1 + 0.12 * d.wr * sb : 1 - 0.1 * sb);
    dot(B, d.x, d.y, R, rr, gg, bb, amp * att * fade * gain);
  }

  dot(B, dm.x, dm.y, 1.2, kr, kg, kb, 0.55);

  const fl = st.flash, sw = 0.95 * (1 + 0.6 * fl), sw2 = 1 / (2 * sw * sw);
  const A1 = 0.7 * (1 + 1.2 * fl), A2 = 0.2 * (1 + 1.2 * fl), AF = 0.04 + 0.3 * fl;
  const ec = e.c, es = e.s;

  // the map: log f at every LED, in bands
  const cx = L.cx, cy = L.cy, sn = L.sn, cs = L.cs, iLa = 1 / L.La, iLc = 1 / L.Lc, bend = L.bend, skew = L.skew, u0 = L.u0;
  const lev = st.lev, span = LVSPAN * cl(1 + 0.35 * (L.lc - 2), 0.85, 1.4), ispan = 1 / span, NBAND = 3 * span;
  for (let y = 0; y < H; y++) {
    const dy = y + 0.5 - cy;
    for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - cx;
      const a = dx * sn + dy * cs, c = dx * cs - dy * sn;
      const s = a * iLa, sc = s < -2.6 ? -2.6 : s > 2.6 ? 2.6 : s;
      const ee = (c - bend * (sc * sc + skew * sc * sc * sc)) * iLc, uu = s - u0;
      const q = (log(uu * uu + ee * ee + 0.003) / LN10 - LV0) * ispan;
      lev[y * W + x] = q < 0 ? 0 : q > 1 ? 1 : q;
    }
  }
  const lr = st.lr, lg = st.lg, lb = st.lb;
  const TK = 1.25;
  // the map breathes over minutes
  const breath = 1.0 + 0.16 * sin(0.061 * st.time + 2.0) + 0.08 * sin(0.0237 * st.time + 5.0);
  const bamp = 0.34 + 0.1 * sin(0.0413 * st.time + 0.5);
  for (let y = 0; y < H; y++) {
    const ry = y + 0.5 - dm.y;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, q = lev[i];
      // bands under about 2 LED wide are left smooth
      const gx = lev[y * W + (x < W - 1 ? x + 1 : x)] - lev[y * W + (x > 0 ? x - 1 : x)];
      const gy = lev[(y < H - 1 ? y + 1 : y) * W + x] - lev[(y > 0 ? y - 1 : y) * W + x];
      const gq = 0.5 * sqrt(gx * gx + gy * gy) * NBAND + 1e-4;
      const zs = sstep(1.8, 3.6, 1 / gq);
      const zb = sin(PI * q * NBAND);
      const zm = (zb > 0.35 ? 1 : zb < -0.35 ? -1 : zb / 0.35);
      const k = (q * (NLUT - 1)) | 0;
      const zf = breath * (1 + bamp * zs * zm);
      const mr = lr[k] * zf, mg = lg[k] * zf, mb = lb[k] * zf;
      let e0 = B[i * 3], e1 = B[i * 3 + 1], e2 = B[i * 3 + 2];
      const rx = x + 0.5 - dm.x;
      const ua = rx * ec + ry * es, wa = -rx * es + ry * ec;
      const r2 = ua * ua * ia + wa * wa * ib;
      if (r2 < 14) {
        const gx2 = ua * ia, gy2 = wa * ib;
        const gm = 2 * sqrt(gx2 * gx2 + gy2 * gy2) + 1e-3;
        const d1 = (r2 - 1) / gm, d2 = (r2 - 4) / gm;
        let ring = AF * exp(-0.5 * r2);
        if (d1 < 4 && d1 > -4) ring += A1 * exp(-d1 * d1 * sw2);
        if (d2 < 4 && d2 > -4) ring += A2 * exp(-d2 * d2 * sw2);
        e0 += kr * ring; e1 += kg * ring; e2 += kb * ring;
      }
      for (let j = 0; j < nec; j++) {
        const q = ec0[j], px = x + 0.5 - q[0], py = y + 0.5 - q[1];
        const u2 = px * q[2] + py * q[3], w2 = -px * q[3] + py * q[2];
        const s2 = u2 * u2 * q[4] + w2 * w2 * q[5];
        if (s2 > 0.2 && s2 < 3) {
          const gq2 = 2 * sqrt(u2 * u2 * q[4] * q[4] + w2 * w2 * q[5] * q[5]) + 1e-3, dd = (s2 - 1) / gq2;
          if (dd < 3 && dd > -3) { const rr2 = q[6] * exp(-dd * dd * 0.5); e0 += kr * rr2; e1 += kg * rr2; e2 += kb * rr2; }
        }
      }
      const em = e0 > e1 ? (e0 > e2 ? e0 : e2) : e1 > e2 ? e1 : e2;
      const tm = em > 1e-4 ? (1 - exp(-TK * em)) / em : TK;
      const gr = e0 * tm, gg = e1 * tm, gb = e2 * tm;
      const rr = 1 - (1 - gr) * (1 - mr), gg2 = 1 - (1 - gg) * (1 - mg), bb = 1 - (1 - gb) * (1 - mb);
      display.setPixel(x, y, (rr * 255 + 0.5) | 0, (gg2 * 255 + 0.5) | 0, (bb * 255 + 0.5) | 0);
    }
  }
}
