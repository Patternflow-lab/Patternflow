// ===== Patternflow pattern =====
// Title:   Crumple Ridges
// Family:  crumpling
// Idea:    A thin foil is squeezed again and again and breaks into flat facets that meet along straight ridges, new creases running across a facet to cut it in two and old ones fading until their facets merge, while a low light goes round, each facet catches it by its own tilt and now and then one snaps through.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: ridges and d-cones of a crumpled thin sheet (Enrique Cerda and L. Mahadevan, 1998; Cerda, Chaieb, Melo and Mahadevan, 1999), the scaling of its ridge network (Lobkovsky, Gentges, Li, Morse and Witten, 1995; Witten, 2007) and the snap-through of a buckled facet, from memory
// Round:   311
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Squeeze=0..3, Light=-1..1, Snap=0..1
//
// Knob 1: Hue. Turns the foil once round the wheel over the range. At 0 it is a blue-green foil, hue 0.56. A facet leans the hue up to 0.055 with its tilt and wanders about 0.04 more of its own accord, so one sheet holds teal and azure with now and then a violet facet.
// Knob 2: Squeeze. 0 to 3, opening at 2. How many facets the sheet wanders around and how steeply they lean: from 7 broad shallow facets at 0 to 150 small steep ones at 3, about 50 at the opening, never more than 160. A crease 28 LED long folds the sheet by a slope of 0.2 at 0 and 0.5 at 3, and the count swells and relaxes a third either way over some minutes.
// Knob 3: Light. -1 to 1, opening at 0. How high the raking light stands, from 54 degrees at -1, where the facets look almost flat, to 8 at 1, where every tilt flares, with 30 at the opening. It also sets how fast the light goes round: once in 108 s at -1 and 22 s at 1, 48 s at the opening, quickening and slowing by about a quarter as it goes.
// Knob 4: Snap. 0 to 1, opening at 0.06. How restless the sheet is. On a sheet of 50 facets a crease is born and a pair of facets merges 0.45 times a second each at 0 and 2.1 at 1. A facet snaps through once in 30 s at 0 and twice a second at 1, once in 6 s at the opening, and the folds breathe by 35 percent at 0 and 80 at 1. At 0 only the light, the slow drift of the creases and the ripple of the foil move.
//
// The model. The sheet is a binary tree. A leaf is a facet, a convex polygon, and an inner node is a crease, a straight line that folds the facet it was born in, so the two sides differ in tilt by the fold and stay one sheet. A facet's tilt is the sum of the folds above it plus a slow tilt of the whole sheet, so big folds are cut by medium ones and those by small ones, and at the opening the facets run from about 30 to 600 LED squared. A birth picks a facet by its area to the power 1.15 times a density that wanders over the panel, so the crumple gathers in patches, and cuts it with a straight line, now and then through a corner, that leaves two compact halves of at least 18 LED squared. The crease runs in at 48 LED a second with a flash and the fold grows over about 0.6 s. A death lets one fold fall away over a second and merges its two facets. Creases drift 1 to 2 LED over a minute or two, and a facet that shrinks under 2.5 LED squared is dropped.
// Each facet is lit by a flat part and a glint where its normal meets the half vector of the light and the eye. A ridge is a line 2 LED wide where two tilts differ, bright where the fold is a crest and dark where it is a valley. A snap flips a facet's tilt in 0.3 s with a glint running across it, and it flips back 2.5 to 8.5 s later. A soft ripple of 40 plane waves, 14 to 60 LED long, drifts over the foil, and each facet's tint and brightness wander over about 12 s.

const W = 64, H = 128;
const { floor, min, max, abs, exp, log, sqrt, sin, cos, atan2, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

const NLO = 7, NHI = 160;   // facets the sheet can have
const AMIN = 18;            // smallest facet, LED squared
const RHO = 1.3;            // smallest area over perimeter of a new facet, and 0.032 area over perimeter squared, so no needles
const FRONTV = 48;          // LED a second a new crease runs at
const MAXN = 420;
const RR = 2.2;             // reach of a ridge, LED
const SIG = 0.74;           // width of a ridge, LED
const ROOT = [0, 0, W, 0, W, H, 0, H];
const F = (n) => new Float32Array(n);
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function gauss(st) {
  const u = max(1e-6, rnd(st)), v = rnd(st);
  return cl(sqrt(-2 * log(u)) * cos(TAU * v), -2.8, 2.8);
}

// a smooth value noise, for where the crumple gathers
function hash2(i, j, s) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const xi = floor(x), yi = floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function density(st, x, y) {
  const t = st.time;
  const n = 0.65 * vnoise(x / 30 + 0.011 * t, y / 36 - 0.008 * t, st.ds) + 0.35 * vnoise(x / 14 - 0.02 * t + 7, y / 16 + 0.015 * t, st.ds + 3);
  return exp(2.6 * (n - 0.5));
}

// keep the part of a convex polygon where side * (n . p - c) >= 0
function clip(poly, nx, ny, c, side) {
  const out = [];
  const n = poly.length >> 1;
  let px = poly[2 * n - 2], py = poly[2 * n - 1], pd = side * (nx * px + ny * py - c);
  for (let i = 0; i < n; i++) {
    const qx = poly[2 * i], qy = poly[2 * i + 1], qd = side * (nx * qx + ny * qy - c);
    if (pd >= 0 !== qd >= 0) {
      const t = pd / (pd - qd);
      out.push(px + (qx - px) * t, py + (qy - py) * t);
    }
    if (qd >= 0) out.push(qx, qy);
    px = qx; py = qy; pd = qd;
  }
  return out;
}
let pArea = 0, pCx = 0, pCy = 0, pPer = 0;
function polyStats(p) {
  const n = p.length >> 1;
  let a = 0, cx = 0, cy = 0, per = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = p[2 * i], y0 = p[2 * i + 1], x1 = p[2 * j], y1 = p[2 * j + 1];
    const cr = x0 * y1 - x1 * y0;
    a += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr;
    per += sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
  }
  a *= 0.5;
  if (abs(a) < 1e-6) { pArea = 0; pCx = 0; pCy = 0; pPer = per; return; }
  pArea = abs(a); pCx = cx / (6 * a); pCy = cy / (6 * a); pPer = per;
}

// A leaf is a facet. An inner node is a straight crease, the line n . p = c, that cuts the facet it
// was born in into a side where n . p > c (r) and one where it is less (l). The two sides differ in
// tilt by a * n, so the crease is a fold and the facets stay one sheet.
function newLeaf(par, p, phiT, revert) {
  return { leaf: true, par, p, p0: p, phiT, sp: 1, revert, hu: 0, vo: 0, poly: null, area: 0, cx: 0, cy: 0, per: 0, tx: 0, ty: 0, tm: 0, i: 0, wt: 0 };
}

export function setup(params) {
  const st = {
    init: false, time: 0, rs: (Math.random() * 4294967296) >>> 0, ds: 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06],
    az: 0, el: 0.45, w: 0,
    root: null, leaves: [], inner: [], rootRef: -1,
    ph: [], T0x: 0, T0y: 0,
    INX: F(MAXN), INY: F(MAXN), INC: F(MAXN),
    INL: new Int16Array(MAXN), INR: new Int16Array(MAXN),
    INFL: F(MAXN), INFR: F(MAXN), INS0: F(MAXN), INDR: F(MAXN),
    INBX: F(MAXN), INBY: F(MAXN),
    LTX: F(MAXN), LTY: F(MAXN), LV: F(MAXN), LSN: F(MAXN),
    LCX: F(MAXN), LCY: F(MAXN), LRAD: F(MAXN),
    LUX: F(MAXN), LUY: F(MAXN), LH: F(MAXN), LVO: F(MAXN),
    nearI: new Int16Array(16), nearD: F(16),
    WK: F(40), WL: F(40), WP: F(40), WV: F(40), CX: F(W * 40), SX: F(W * 40), CY: F(H * 40), SY: F(H * 40),
  };
  st.ds = (rnd(st) * 1000) | 0;
  st.az = rnd(st) * TAU;
  st.ph = [];
  for (let i = 0; i < 8; i++) st.ph.push(rnd(st) * TAU);
  st.root = newLeaf(null, 1, 1, 0);
  // the foil is never quite flat: a ripple of tilt made of 40 slow plane waves, 14 to 60 LED long
  for (let m = 0; m < 40; m++) {
    const k = TAU / (14 * exp(1.45 * rnd(st))), th = rnd(st) * TAU;
    st.WK[m] = k * cos(th); st.WL[m] = k * sin(th); st.WP[m] = rnd(st) * TAU;
    st.WV[m] = (rnd(st) < 0.5 ? -1 : 1) * (0.08 + 0.22 * rnd(st));
  }
  params.st = st;
}

function refresh(st) {
  st.leaves.length = 0;
  st.inner.length = 0;
  walk(st, st.root, ROOT, st.T0x, st.T0y);
  const { INL, INR } = st;
  for (let i = 0; i < st.inner.length; i++) {
    const nd = st.inner[i];
    INL[i] = nd.l.leaf ? -nd.l.i - 1 : nd.l.i;
    INR[i] = nd.r.leaf ? -nd.r.i - 1 : nd.r.i;
  }
  st.rootRef = st.root.leaf ? -st.root.i - 1 : st.root.i;
}

function walk(st, nd, poly, tx, ty) {
  if (nd.leaf) {
    polyStats(poly);
    nd.poly = poly; nd.area = pArea; nd.cx = pCx; nd.cy = pCy; nd.per = pPer;
    nd.i = st.leaves.length;
    st.leaves.push(nd);
    nd.tm = sqrt(tx * tx + ty * ty);
    let s = nd.p;
    if (nd.tm > 1.1) s *= (1.1 + 0.3 * Math.tanh((nd.tm - 1.1) / 0.3)) / nd.tm;
    nd.tx = tx * s; nd.ty = ty * s;
    return;
  }
  const age = st.time - nd.born;
  const th = nd.th0 + nd.at * (sin(nd.wr * age + nd.pt) - sin(nd.pt));
  const bx = nd.bx + nd.ax * (sin(nd.wx * age + nd.px) - sin(nd.px));
  const by = nd.by + nd.ay * (sin(nd.wy * age + nd.py) - sin(nd.py));
  const nx = cos(th), ny = sin(th);
  nd.nx = nx; nd.ny = ny; nd.c = nx * bx + ny * by; nd.cbx = bx; nd.cby = by;
  nd.i = st.inner.length;
  st.inner.push(nd);
  const h = 0.5 * nd.a;
  walk(st, nd.r, clip(poly, nx, ny, nd.c, 1), tx + h * nx, ty + h * ny);
  walk(st, nd.l, clip(poly, nx, ny, nd.c, -1), tx - h * nx, ty - h * ny);
}

function ampOf(st) {
  const k = st.ks[1] / 3;
  return 0.2 + 0.3 * pow(k, 1.15);
}
function targetCount(st) {
  const base = NLO * pow(21.4, st.ks[1] / 3);
  return cl(base * exp(0.5 * st.w), NLO, NHI);
}

function findCut(st, leaf) {
  const P = leaf.poly, n = P.length >> 1;
  const rad = sqrt(leaf.area / PI);
  // the long axis of the facet, from its second moments
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = P[2 * i] - leaf.cx, dy = P[2 * i + 1] - leaf.cy;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  const axis = 0.5 * atan2(2 * sxy, sxx - syy);
  let best = null, bestS = -1;
  for (let tr = 0; tr < 14; tr++) {
    let qx, qy, th;
    if (n >= 3 && rnd(st) < 0.2) {
      const vi = floor(rnd(st) * n) % n;
      qx = P[2 * vi]; qy = P[2 * vi + 1];
      const ej = (vi + 1 + floor(rnd(st) * max(1, n - 2))) % n, ek = (ej + 1) % n, u = 0.2 + 0.6 * rnd(st);
      const tx = P[2 * ej] * (1 - u) + P[2 * ek] * u, ty = P[2 * ej + 1] * (1 - u) + P[2 * ek + 1] * u;
      th = atan2(ty - qy, tx - qx) + PI / 2;
    } else {
      qx = leaf.cx + 0.3 * rad * gauss(st); qy = leaf.cy + 0.3 * rad * gauss(st);
      th = axis + (rnd(st) - 0.5) * 1.6;
    }
    const nx = cos(th), ny = sin(th), c = nx * qx + ny * qy;
    const A = clip(P, nx, ny, c, 1), B = clip(P, nx, ny, c, -1);
    if (A.length < 6 || B.length < 6) continue;
    polyStats(A);
    const aa = pArea, pa = pPer;
    polyStats(B);
    const ab = pArea, pb = pPer;
    if (aa < AMIN || ab < AMIN || aa / pa < RHO || ab / pb < RHO || aa / (pa * pa) < 0.032 || ab / (pb * pb) < 0.032) continue;
    const bal = min(aa, ab) / (aa + ab);
    const sc = (0.2 + bal) * (0.4 + rnd(st));
    if (sc > bestS) {
      bestS = sc;
      best = { qx, qy, th, A, nx, ny };
    }
  }
  if (!best) return null;
  // the two ends of the crease, on the facet's edge
  const { A, nx, ny, qx, qy } = best;
  let s0 = 1e9, s1 = -1e9;
  const c = nx * qx + ny * qy;
  for (let i = 0; i < A.length; i += 2) {
    if (abs(nx * A[i] + ny * A[i + 1] - c) < 1e-4) {
      const s = (A[i] - qx) * -ny + (A[i + 1] - qy) * nx;
      if (s < s0) s0 = s;
      if (s > s1) s1 = s;
    }
  }
  if (s1 - s0 < 3) return null;
  best.s0 = s0; best.s1 = s1;
  return best;
}

// one of the entries, drawn by their weights wt
function pick(st, A) {
  let tot = 0;
  for (let i = 0; i < A.length; i++) tot += A[i].wt;
  let r = rnd(st) * tot;
  for (let i = 0; i < A.length; i++) {
    r -= A[i].wt;
    if (r <= 0 && A[i].wt > 0) return A[i];
  }
  return null;
}

function birth(st) {
  const L = st.leaves;
  for (let i = 0; i < L.length; i++) {
    const f = L[i];
    f.wt = f.area < 2 * AMIN + 6 || (f.par && f.par.dying) ? 0 : pow(f.area, 1.15) * density(st, f.cx, f.cy);
  }
  const leaf = pick(st, L);
  if (!leaf) return false;
  const cut = findCut(st, leaf);
  if (!cut) return false;
  const fwd = rnd(st) < 0.5;
  const nd = {
    leaf: false, par: leaf.par, l: null, r: null,
    bx: cut.qx, by: cut.qy, th0: cut.th,
    ax: (0.5 + 0.02 * (cut.s1 - cut.s0)) * (0.5 + rnd(st)), ay: (0.5 + 0.02 * (cut.s1 - cut.s0)) * (0.5 + rnd(st)), at: 0.015 + 0.03 * rnd(st),
    wx: 0.02 + 0.05 * rnd(st), wy: 0.02 + 0.05 * rnd(st), wr: 0.02 + 0.05 * rnd(st),
    px: rnd(st) * TAU, py: rnd(st) * TAU, pt: rnd(st) * TAU,
    born: st.time, sg: rnd(st) < 0.5 ? -1 : 1, a: 0, dying: false,
    len: cut.s1 - cut.s0, sS: fwd ? cut.s0 : cut.s1, dir: fwd ? 1 : -1,
    wa: [rnd(st) * TAU, rnd(st) * TAU], wf: [0.05 + 0.15 * rnd(st), 0.12 + 0.2 * rnd(st)],
    nx: 0, ny: 0, c: 0, cbx: 0, cby: 0, i: 0,
  };
  nd.l = newLeaf(nd, leaf.p, leaf.phiT, leaf.revert);
  nd.r = newLeaf(nd, leaf.p, leaf.phiT, leaf.revert);
  for (const c of [nd.l, nd.r]) { c.p0 = leaf.p0; c.sp = leaf.sp; c.hu = leaf.hu; c.vo = leaf.vo; }
  if (leaf.par) { if (leaf.par.l === leaf) leaf.par.l = nd; else leaf.par.r = nd; } else st.root = nd;
  return true;
}

function death(st) {
  const I = st.inner;
  for (let i = 0; i < I.length; i++) {
    const nd = I[i], l = nd.l, r = nd.r;
    nd.wt = 0;
    if (!nd.dying && l.leaf && r.leaf && st.time - nd.born > 3.5 && l.sp >= 1 && r.sp >= 1 && l.phiT === r.phiT) {
      nd.wt = exp(-nd.len / 20 - (l.area + r.area) / 300) / (0.5 + density(st, 0.5 * (l.cx + r.cx), 0.5 * (l.cy + r.cy)));
    }
  }
  const nd = pick(st, I);
  if (nd) nd.dying = true;
}

function replace(st, old, nw) {
  nw.par = old.par;
  if (old.par) { if (old.par.l === old) old.par.l = nw; else old.par.r = nw; } else st.root = nw;
}

function snap(st) {
  const L = st.leaves;
  for (let i = 0; i < L.length; i++) {
    const f = L[i];
    f.wt = f.sp >= 1 && f.area >= 24 && f.tm > 0.28 && !(f.par && f.par.dying) ? f.tm * sqrt(f.area) : 0;
  }
  const f = pick(st, L);
  if (f) flip(st, f);
}
function flip(st, f) {
  f.p0 = f.p;
  f.phiT = -f.phiT;
  f.sp = 0;
  f.revert = f.phiT < 0 ? st.time + 2.5 + 6 * rnd(st) : 0;
}

function dynamics(st, h) {
  const amp = ampOf(st), k4 = st.ks[3];
  const wob = 0.35 + 0.45 * k4;
  const aRelax = 1 - exp(-h / 0.22), dRelax = 1 - exp(-h / 0.35);
  const I = st.inner;
  for (let i = 0; i < I.length; i++) {
    const nd = I[i];
    const age = st.time - nd.born;
    let tgt = 0;
    if (!nd.dying) {
      const lenF = cl(pow(nd.len / 28, 0.4), 0.55, 1.5);
      const wb = 1 + wob * (0.6 * sin(nd.wf[0] * age + nd.wa[0]) + 0.4 * sin(nd.wf[1] * age + nd.wa[1]));
      tgt = nd.sg * amp * lenF * wb;
    }
    nd.a += (tgt - nd.a) * (nd.dying ? dRelax : aRelax);
  }
  const L = st.leaves;
  const ou = 1 - exp(-h / 12), sq = sqrt(2 * ou);
  for (let i = 0; i < L.length; i++) {
    const f = L[i];
    // the tint of each facet wanders of its own accord, as an iridescent coat does
    f.hu += -f.hu * ou + 0.04 * sq * gauss(st);
    f.vo += -f.vo * ou + 0.09 * sq * gauss(st);
    if (f.sp < 1) {
      f.sp = min(1, f.sp + h / 0.32);
      const e = f.sp * f.sp * (3 - 2 * f.sp);
      f.p = f.p0 + (f.phiT - f.p0) * e;
    } else if (f.phiT < 0 && f.revert > 0 && st.time > f.revert) {
      flip(st, f);
    }
  }
}

function step(st, h) {
  st.time += h;
  const t = st.time;
  const a = 1 - exp(-h / 0.35), a2 = 1 - exp(-h / 0.6);
  st.ks[0] = st.k[0];
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  st.ks[2] += (st.k[2] - st.ks[2]) * a;
  st.ks[3] += (st.k[3] - st.ks[3]) * a2;
  const k3 = st.ks[2], k4 = st.ks[3];
  // the light goes round, quickening and slowing, and rises and sinks a little
  const om = 0.13 * exp(0.8 * k3) * (1 + 0.28 * sin(0.043 * t + st.ph[0]) + 0.12 * sin(0.0117 * t + st.ph[1]));
  st.az += om * h;
  const deg = (k3 < 0 ? 30 - 24 * k3 : 30 - 22 * k3) + 2.5 * sin(0.019 * t + st.ph[2]);
  st.el = deg * PI / 180;
  // the squeeze wanders
  const sp = 0.5 + 1.5 * k4, tau = 90 / sp;
  st.w += -st.w / tau * h + 0.6 * sqrt(2 / tau) * sqrt(h) * gauss(st);
  st.w = cl(st.w, -1.5, 1.5);
  // a global tilt of the sheet
  st.T0x = 0.1 * sin(0.0173 * t + st.ph[3]) + 0.06 * sin(0.0411 * t + st.ph[4]);
  st.T0y = 0.1 * sin(0.0139 * t + st.ph[5]) + 0.06 * sin(0.0367 * t + st.ph[6]);

  for (let m = 0; m < 40; m++) st.WP[m] += st.WV[m] * h;
  dynamics(st, h);
  refresh(st);
  let changed = false;
  // folds that have faded away become one facet again, and slivers drop out
  for (let i = st.inner.length - 1; i >= 0; i--) {
    const nd = st.inner[i];
    if (nd.dying && abs(nd.a) < 0.02 && nd.l.leaf && nd.r.leaf) {
      const f = newLeaf(nd.par, nd.l.p, nd.l.phiT, nd.l.revert);
      f.p0 = nd.l.p0; f.sp = nd.l.sp; f.hu = nd.l.hu; f.vo = nd.l.vo;
      replace(st, nd, f);
      changed = true;
    }
  }
  if (changed) refresh(st);
  changed = false;
  const L = st.leaves;
  for (let i = 0; i < L.length; i++) {
    const f = L[i];
    if (f.area < 2.5 && f.par) {
      const par = f.par, sib = par.l === f ? par.r : par.l;
      replace(st, par, sib);
      changed = true;
      break;
    }
  }
  if (changed) refresh(st);

  // births, deaths and snaps
  const N = st.leaves.length, Nt = targetCount(st);
  const lc = (0.45 + 1.65 * k4) * max(0.8, sqrt(N / 50));
  const rb = min(12, lc + 0.45 * max(0, Nt - N)), rd = min(12, lc + 0.45 * max(0, N - Nt));
  changed = false;
  if (N < NHI && rnd(st) < min(0.9, rb * h)) changed = birth(st) || changed;
  if (N > NLO && rnd(st) < min(0.9, rd * h)) death(st);
  if (rnd(st) < min(0.9, (0.03 + 2.2 * k4) * h)) snap(st);
  if (changed) refresh(st);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 3), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    refresh(st);
    // the sheet has been squeezed for a while already
    for (let i = 0; i < 600; i++) step(st, 1 / 30);
  }
  step(st, cl(dt || 0, 0, 0.1));
}

let LX = 0, LY = 0, LZ = 1, HX = 0, HY = 0, HZ = 1, SPA = 0.5;
let sv = 0, ssp = 0;
function shade(tx, ty, rx, ry) {
  const inv = 1 / sqrt((tx + rx) * (tx + rx) + (ty + ry) * (ty + ry) + 1);
  const lam = (-(tx + rx) * LX - (ty + ry) * LY + LZ) * inv;
  // the glint follows the facet and only a third of the ripple, so it fills a facet and not a drop
  const gx = tx + 0.35 * rx, gy = ty + 0.35 * ry, gi = 1 / sqrt(gx * gx + gy * gy + 1);
  const nh = (-gx * HX - gy * HY + HZ) * gi;
  ssp = nh > 0.6 ? pow(nh, 30) : 0;
  sv = cl(0.36 + 0.19 * Math.tanh(2.1 * (lam - LZ)) + SPA * ssp, 0.22, 0.92);
}

let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
const hueShift = (tx, ty) => 0.055 * cl((tx * 0.825 + ty * 0.565) * 1.6, -1, 1);

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const el = st.el, az = st.az;
  LX = cos(az) * cos(el); LY = sin(az) * cos(el); LZ = sin(el);
  const hl = 1 / sqrt(LX * LX + LY * LY + (LZ + 1) * (LZ + 1));
  HX = LX * hl; HY = LY * hl; HZ = (LZ + 1) * hl;
  SPA = 0.42;
  const h0 = st.ks[0] + 0.56;
  const { LTX, LTY, LV, LSN, LCX, LCY, LRAD, LUX, LUY, LH, LVO } = st;
  const { INX, INY, INC, INL, INR, INFL, INFR, INS0, INDR, INBX, INBY, nearI, nearD, WK, WL, WP, CX, SX, CY, SY } = st;
  const leaves = st.leaves, inner = st.inner;
  for (let i = 0; i < leaves.length; i++) {
    const f = leaves[i];
    LTX[i] = f.tx; LTY[i] = f.ty;
    shade(f.tx, f.ty, 0, 0);
    LV[i] = sv;
    LVO[i] = f.vo;
    LH[i] = h0 + hueShift(f.tx, f.ty) + f.hu;
    LSN[i] = f.sp < 1 ? f.sp : -1;
    LCX[i] = f.cx; LCY[i] = f.cy; LRAD[i] = sqrt(f.area) * 0.7 + 1;
    const m = sqrt(f.tx * f.tx + f.ty * f.ty) + 1e-6;
    LUX[i] = f.tx / m; LUY[i] = f.ty / m;
  }
  const tn = st.time;
  for (let i = 0; i < inner.length; i++) {
    const nd = inner[i];
    INX[i] = nd.nx; INY[i] = nd.ny; INC[i] = nd.c;
    const age = tn - nd.born;
    INFL[i] = exp(-age / 0.8);
    const fr = age * FRONTV;
    INFR[i] = fr > nd.len + 6 ? 1e3 : fr;
    INS0[i] = nd.sS; INDR[i] = nd.dir; INBX[i] = nd.cbx; INBY[i] = nd.cby;
  }
  const root = st.rootRef;
  const ra = 0.038 * (1 + 0.5 * (1 - st.ks[1] / 3) * (1 - st.ks[1] / 3));
  for (let m = 0; m < 40; m++) {
    for (let x = 0; x < W; x++) { const a = WK[m] * (x + 0.5) + WP[m]; CX[x * 40 + m] = cos(a); SX[x * 40 + m] = sin(a); }
    for (let y = 0; y < H; y++) { const a = WL[m] * (y + 0.5); CY[y * 40 + m] = cos(a); SY[y * 40 + m] = sin(a); }
  }
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      let ref = root, nn = 0;
      while (ref >= 0) {
        const d = INX[ref] * px + INY[ref] * py - INC[ref];
        if (d > -RR && d < RR && nn < 8) { nearI[nn] = ref; nearD[nn] = d; nn++; }
        ref = d >= 0 ? INR[ref] : INL[ref];
      }
      const lf = -ref - 1;
      let rpx = 0, rpy = 0;
      const ox = x * 40, oy = y * 40;
      for (let m = 0; m < 20; m++) rpx += CX[ox + m] * CY[oy + m] - SX[ox + m] * SY[oy + m];
      for (let m = 20; m < 40; m++) rpy += CX[ox + m] * CY[oy + m] - SX[ox + m] * SY[oy + m];
      rpx *= ra; rpy *= ra;
      shade(LTX[lf], LTY[lf], rpx, rpy);
      sv = cl(sv + LVO[lf], 0.2, 0.94);
      hsv(LH[lf] + 0.08 * cl((rpx * 0.825 + rpy * 0.565) * 2, -1, 1), cl(0.62 - 0.3 * ssp, 0.2, 0.8), sv);
      let r = cr, g = cg, b = cb;
      const sn = LSN[lf];
      if (sn >= 0) {
        const u = ((px - LCX[lf]) * LUX[lf] + (py - LCY[lf]) * LUY[lf]) / LRAD[lf];
        const e = (u - (-1.5 + 3 * sn)) / 0.4;
        const bump = 0.6 * exp(-e * e);
        hsv(LH[lf], 0.3, 1);
        r += (cr - r) * bump; g += (cg - g) * bump; b += (cb - b) * bump;
      }
      for (let q = 0; q < nn; q++) {
        const k = nearI[q], d = nearD[q];
        const sgn = d >= 0 ? 1 : -1;
        const nx = INX[k], ny = INY[k];
        // the facet just across the crease
        const tt = d + sgn * 0.7;
        const gx = px - tt * nx, gy = py - tt * ny;
        let rr = d >= 0 ? INL[k] : INR[k];
        while (rr >= 0) {
          const dd = INX[rr] * gx + INY[rr] * gy - INC[rr];
          rr = dd >= 0 ? INR[rr] : INL[rr];
        }
        const lg = -rr - 1;
        const dtx = LTX[lf] - LTX[lg], dty = LTY[lf] - LTY[lg];
        const cvx = -sgn * (dtx * nx + dty * ny);
        const s = min(1, abs(cvx) / 0.5);
        // a new crease runs from one end
        let gate = 1, head = 0;
        const fr = INFR[k];
        if (fr < 900) {
          const sf = (px - INBX[k]) * -ny + (py - INBY[k]) * nx;
          const e = fr - (sf - INS0[k]) * INDR[k];
          gate = e <= 0 ? 0 : e >= 2 ? 1 : e * 0.5;
          head = e > -1 && e < 7 ? exp(-(e - 1.5) * (e - 1.5) / 5) : 0;
        }
        const w = exp(-d * d / (2 * SIG * SIG)) * gate;
        const fl = INFL[k] * w;
        if (cvx > 0) {
          shade(0.5 * (LTX[lf] + LTX[lg]), 0.5 * (LTY[lf] + LTY[lg]), 0, 0);
          const cv = min(1, max(LV[lf], LV[lg], sv) * 0.85 + 0.24 * s);
          hsv(LH[lf], 0.3, cv);
          const m = w * s;
          r += (cr - r) * m; g += (cg - g) * m; b += (cb - b) * m;
        } else {
          const m = 1 - 0.62 * w * s;
          r *= m; g *= m; b *= m;
        }
        const wh = 0.5 * fl + 0.7 * head * w;
        r += (1 - r) * wh; g += (1 - g) * wh; b += (1 - b) * wh;
      }
      display.setPixel(x, y, (cl(r, 0, 1) * 255 + 0.5) | 0, (cl(g, 0, 1) * 255 + 0.5) | 0, (cl(b, 0, 1) * 255 + 0.5) | 0);
    }
  }
}
