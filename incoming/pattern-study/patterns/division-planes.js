// ===== Patternflow pattern =====
// Title:   Division Planes
// Family:  celldivision
// Idea:    A tissue of polygon cells is carried outward by a slow growth flow, each cell that reaches its size splits along the shortest wall through its centre, and the new wall flashes white and spreads from its middle to its ends before it cools to a glowing teal line between dim, domed cells.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: a plant cell divides across its long axis (Julius Hofmeister, 1863, from memory); the new wall takes the shortest path through the cell centre, as a soap film would (Louis Errera, 1886, from memory); the wall chosen among near-shortest ones is a probabilistic pick (Besson and Dumais, 2011, from memory); original drawing, pattern round 284
// Round:   284
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Growth=0.5..3, Size=-1..1, Order=-1..1
//
// Knob 1: Hue. Turns the walls and the cell bodies once round the wheel. At 0 the walls are teal-green with a few amber lineages; 1 is the same as 0.
// Knob 2: Growth. 0.5 to 3, opening at 2. The speed of the growth flow and so how often cells divide. The flow is u = M (p - c) with M = 0.016 K/2 a second on both axes, so at the opening a cell doubles its area in about 22 s; at 0.5 in about 87 s, at 3 in about 14 s. The strain, the turn and the two waves below scale with it.
// Knob 3: Size. -1 to 1, opening at 0. The area at which a cell divides, 300 LED squared times 2.1 to the power K, each cell with its own 0.8 to 1.25 of that: 143 at -1 (cells about 10 LED across), 300 at 0 (about 14), 630 at 1 (about 21). Turn it down and the cells that are now too big split at once, at most six a step, so the change runs through the tissue in a second or two.
// Knob 4: Order. -1 to 1, opening at 0.06. How strictly the shortest wall is kept. The chord through the centre is measured in 40 directions and each is weighted by exp(-b (L / Lmin - 1)), L the length of the wall it would make, b = 3 + 82 o^2, o = (K + 1) / 2. At -1 the cut is nearly at random and cells turn into long splinters and fans; at the opening b is 26 and cells keep to files of bricks; at 1 it is the exact Errera cut.
//
// The model. The tissue is a mesh of polygon cells that fills the panel and 18 LED beyond it on every side. Each vertex moves with the growth flow u(p) = M (p - c) + two plane waves. The centre c wanders up to 15 LED to either side and 30 up or down of the middle, on periods that do not divide. M holds the growth, a strain whose axis turns slowly (growth is faster along one direction, so cells stretch that way) and a small turn that changes sign.
// The waves are one along their own direction (growth uneven by 0.14 K/2 LED a second over 84 LED) and one across (shear, 0.12 K/2 over 61 LED). A vertex that two cells share is moved by the same function in both, so the mesh stays whole. A cell whose area passes its own size divides: the chord through its centroid is tried in 40 directions, one is drawn with the Order weights, and the cell is cut by that line, nudged off the centroid by about 6 percent of its width so the daughters are not twins.
// Each daughter draws a new size and a tint a little off its mother's. The two points where the new wall meets old ones are added as vertices to the neighbours that own that stretch of wall, so no gap opens. The flow carries every point away from c, cells leave over the edges, a cell wholly beyond the 18 LED margin is dropped, and division makes up the area, so the panel is full for ever.
// The first update starts with one cell 96 by 164 LED, cut at random offsets for half a second, and then runs 50 s of tissue life, so the panel opens full and mixed in size. Nothing is on a clock, and the strain, the waves and the centre all run on periods that do not divide.
// What is exact: the flow as a map of the plane, the shortest-chord rule with a Boltzmann pick (the form of the Besson and Dumais fit, with my own constants), the daughters sharing the new wall, and the wall of a real cell plate growing outward from the middle. What is drawn for the eye: the speed (a plant tissue doubles in days), the colours,
// a lineage that turns amber, about one cell in fifteen, and is dropped again with a probability of 0.55 at each division so no amber clone grows large, a dark moat 2 LED inside every wall for the turgor shading, a dome of fluorescence that is brighter in the middle of a cell and in a cell close to dividing, a slow shimmer of 14 s in each cell,
// and the white flash on a new wall, which fades with a time constant of 0.75 s while the wall takes 0.7 s to reach its ends. Walls are 2 LED across with a faint halo, since a 1 LED line reads as dirt on the panel.

const W = 64, H = 128;
const { floor, ceil, exp, sin, cos, sqrt, min, max, abs, pow, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const rnd = (a, b) => a + (b - a) * Math.random();
const gau = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;

const DT = 1 / 30;          // model step
const MG = 18;              // tissue margin beyond the panel, LED
const MAXC = 360, MAXE = 64;
const NA = 40;              // directions tried per division
const AMBER = -0.385;        // hue shift of an amber lineage

const O = new Float64Array(3);
function hsv(h, s, v) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i) {
    case 0: O[0] = v; O[1] = t; O[2] = p; break;
    case 1: O[0] = q; O[1] = v; O[2] = p; break;
    case 2: O[0] = p; O[1] = v; O[2] = t; break;
    case 3: O[0] = p; O[1] = q; O[2] = v; break;
    case 4: O[0] = t; O[1] = p; O[2] = v; break;
    default: O[0] = v; O[1] = p; O[2] = q; break;
  }
}

export function setup(params) {
  const S = {
    t: 0, acc: 0, first: true, k: null, cells: [], vis: [], sg: 1,
    ph: [rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28), rnd(0, 6.28)],
    F: { cx: 32, cy: 64, m00: 0, m01: 0, m10: 0, m11: 0, k1x: 0, k1y: 0, p1: 0, a1: 0, k2x: 0, k2y: 0, p2: 0, a2: 0 },
    lens: new Float64Array(NA), wts: new Float64Array(NA), dd: new Float64Array(MAXE + 8),
    bestM: new Float32Array(W * H), bestC: new Int16Array(W * H), bestE: new Int16Array(W * H),
    EC: new Float32Array(MAXC * MAXE * 5), CI: new Float32Array(MAXC * 3),
    ea: new Float32Array(MAXE), eb: new Float32Array(MAXE), ec: new Float32Array(MAXE), eid: new Int16Array(MAXE),
    adiv: 300,
  };
  params.s = S;
}

function newCell(v, eb, eh, lh, am, ib) {
  const c = { v, eb, eh, n: v.length / 2, thr: rnd(0.8, 1.25), lh, am, ib, ph: rnd(0, 6.28), area: 0, cx: 0, cy: 0, bx0: 0, bx1: 0, by0: 0, by1: 0 };
  measure(c);
  return c;
}

function measure(c) {
  const v = c.v, n = c.n;
  let a = 0, cx = 0, cy = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1, xi = v[2 * i], yi = v[2 * i + 1], xj = v[2 * j], yj = v[2 * j + 1], cr = xi * yj - xj * yi;
    a += cr; cx += (xi + xj) * cr; cy += (yi + yj) * cr;
    if (xi < x0) x0 = xi; if (xi > x1) x1 = xi; if (yi < y0) y0 = yi; if (yi > y1) y1 = yi;
  }
  a *= 0.5;
  c.area = a;
  if (a > 1e-6) { c.cx = cx / (6 * a); c.cy = cy / (6 * a); } else { c.cx = (x0 + x1) / 2; c.cy = (y0 + y1) / 2; }
  c.bx0 = x0; c.bx1 = x1; c.by0 = y0; c.by1 = y1;
}

// the flow at time t: the numbers that stay put during one step
function setFlow(S, t) {
  const F = S.F, p = S.ph, s = S.sg;
  F.cx = 32 + 10 * sin(0.037 * t + p[0]) + 5 * sin(0.0113 * t + p[1]);
  F.cy = 64 + 22 * sin(0.021 * t + p[2]) + 8 * sin(0.0071 * t + p[3]);
  const g = 0.016 * s;
  const a = 0.0075 * s * (0.8 + 0.2 * sin(0.029 * t + p[4]));
  const psi2 = 2 * (0.4 + 0.017 * t + 0.5 * sin(0.0233 * t + p[5]));
  const r = 0.0035 * s * sin(0.0417 * t + p[6]);
  F.m00 = g + a * cos(psi2); F.m01 = a * sin(psi2) - r;
  F.m10 = a * sin(psi2) + r; F.m11 = g - a * cos(psi2);
  // two slow plane waves: a longitudinal one that makes growth uneven and a transverse one that shears
  let th = 0.9 + 0.013 * t + 0.4 * sin(0.0173 * t + p[7]), k = 6.283 / 84;
  F.k1x = k * cos(th); F.k1y = k * sin(th); F.p1 = 0.11 * t + p[2]; F.a1 = 0.14 * s;
  th = -0.7 - 0.009 * t + 0.5 * sin(0.0131 * t + p[1]); k = 6.283 / 61;
  F.k2x = k * cos(th); F.k2y = k * sin(th); F.p2 = -0.083 * t + p[4]; F.a2 = 0.12 * s;
}

function chordLen(v, n, cx, cy, dx, dy) {
  let tf = 1e9, tb = 1e9;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1, x0 = v[2 * i] - cx, y0 = v[2 * i + 1] - cy, ex = v[2 * j] - v[2 * i], ey = v[2 * j + 1] - v[2 * i + 1];
    const den = dx * ey - dy * ex;
    if (abs(den) < 1e-9) continue;
    const t = (x0 * ey - y0 * ex) / den, u = (x0 * dy - y0 * dx) / den;
    if (u < 0 || u > 1) continue;
    if (t > 1e-6) { if (t < tf) tf = t; } else if (t < -1e-6) { if (-t < tb) tb = -t; }
  }
  return tf + tb;
}

// one side of a cut: sg is +1 or -1, dd the signed distances of the vertices to the line
function clipSide(c, dd, sg, now, lhEdge, pts) {
  const n = c.n, v = c.v, ob = c.eb, oh = c.eh;
  const nv = [], nb = [], nh = [];
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1, di = sg * dd[i], dj = sg * dd[j];
    const xi = v[2 * i], yi = v[2 * i + 1], xj = v[2 * j], yj = v[2 * j + 1];
    if (di > 0) {
      nv.push(xi, yi); nb.push(ob[i]); nh.push(oh[i]);
      if (dj < 0) {
        const f = di / (di - dj), X = xi + (xj - xi) * f, Y = yi + (yj - yi) * f;
        nv.push(X, Y); nb.push(now); nh.push(lhEdge);
        if (pts) pts.push(X, Y);
      }
    } else if (di === 0) {
      nv.push(xi, yi);
      if (dj >= 0) { nb.push(ob[i]); nh.push(oh[i]); } else { nb.push(now); nh.push(lhEdge); }
    } else if (dj > 0) {
      const f = di / (di - dj), X = xi + (xj - xi) * f, Y = yi + (yj - yi) * f;
      nv.push(X, Y); nb.push(ob[i]); nh.push(oh[i]);
      if (pts) pts.push(X, Y);
    }
  }
  // drop a vertex that sits on the next one
  for (let i = nv.length / 2 - 1; i >= 0 && nv.length > 6; i--) {
    const j = i + 1 === nv.length / 2 ? 0 : i + 1;
    if (abs(nv[2 * i] - nv[2 * j]) < 1e-5 && abs(nv[2 * i + 1] - nv[2 * j + 1]) < 1e-5) { nv.splice(2 * i, 2); nb.splice(i, 1); nh.splice(i, 1); }
  }
  if (nv.length < 6 || nv.length / 2 > MAXE - 6) return null;
  let a = 0;
  for (let i = 0, m = nv.length / 2; i < m; i++) { const j = i + 1 === m ? 0 : i + 1; a += nv[2 * i] * nv[2 * j + 1] - nv[2 * j] * nv[2 * i + 1]; }
  if (a < 16) return null;
  return { v: nv, eb: nb, eh: nh };
}

// a vertex joins the stretch of wall it lies on in a neighbour
function insertPt(o, px, py) {
  if (px < o.bx0 - 0.5 || px > o.bx1 + 0.5 || py < o.by0 - 0.5 || py > o.by1 + 0.5 || o.n >= MAXE - 3) return;
  const v = o.v, n = o.n;
  for (let e = 0; e < n; e++) {
    const j = e + 1 === n ? 0 : e + 1, x0 = v[2 * e], y0 = v[2 * e + 1], ex = v[2 * j] - x0, ey = v[2 * j + 1] - y0, l2 = ex * ex + ey * ey;
    if (l2 < 1e-10) continue;
    const t = ((px - x0) * ex + (py - y0) * ey) / l2;
    if (t <= 0.002 || t >= 0.998) continue;
    const qx = x0 + t * ex - px, qy = y0 + t * ey - py;
    if (qx * qx + qy * qy < 4e-4) {
      v.splice(2 * (e + 1), 0, px, py); o.eb.splice(e + 1, 0, o.eb[e]); o.eh.splice(e + 1, 0, o.eh[e]); o.n++;
      return;
    }
  }
}

function cutCell(S, ci, th, jf) {
  const c = S.cells[ci], n = c.n, v = c.v, dd = S.dd;
  const dx = cos(th), dy = sin(th), nx = -dy, ny = dx;
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i < n; i++) { const p = nx * (v[2 * i] - c.cx) + ny * (v[2 * i + 1] - c.cy); if (p < lo) lo = p; if (p > hi) hi = p; }
  const wd = hi - lo;
  const off = cl(gau() * jf * wd, lo + 0.3 * wd, hi - 0.3 * wd);
  const ox = c.cx + nx * off, oy = c.cy + ny * off;
  let first = 0, prev = 0, changes = 0;
  for (let i = 0; i < n; i++) {
    let d = nx * (v[2 * i] - ox) + ny * (v[2 * i + 1] - oy);
    if (abs(d) < 1e-3) d = 0;
    dd[i] = d;
    const sg = d > 0 ? 1 : d < 0 ? -1 : 0;
    if (sg !== 0) { if (first === 0) first = sg; else if (sg !== prev) changes++; prev = sg; }
  }
  if (first !== 0 && prev !== first) changes++;
  if (changes !== 2) return false;
  const now = S.t, lhP = c.lh + AMBER * c.am, pts = [];
  const A = clipSide(c, dd, 1, now, lhP, pts), B = clipSide(c, dd, -1, now, lhP, null);
  if (!A || !B) return false;
  const mut = () => {
    let am = c.am;
    if (am) { if (Math.random() < 0.55) am = 0; } else if (Math.random() < 0.03) am = 1;
    return { am, lh: c.lh * 0.9 + gau() * 0.012, ib: cl(c.ib + gau() * 0.07, 0.72, 1.18) };
  };
  const ma = mut(), mb = mut();
  const ca = newCell(A.v, A.eb, A.eh, ma.lh, ma.am, ma.ib), cb = newCell(B.v, B.eb, B.eh, mb.lh, mb.am, mb.ib);
  for (let q = 0; q < S.cells.length; q++) {
    if (q === ci) continue;
    for (let k = 0; k < pts.length; k += 2) insertPt(S.cells[q], pts[k], pts[k + 1]);
  }
  S.cells[ci] = ca; S.cells.push(cb);
  return true;
}

function divide(S, ci, jf) {
  const c = S.cells[ci], n = c.n, v = c.v;
  const o = cl((S.k[3] + 1) / 2, 0, 1), beta = 3 + 82 * o * o, ph0 = Math.random() * PI / NA;
  let lmin = 1e9;
  for (let k = 0; k < NA; k++) {
    const th = ph0 + PI * k / NA, L = chordLen(v, n, c.cx, c.cy, cos(th), sin(th));
    S.lens[k] = L; if (L < lmin) lmin = L;
  }
  let sw = 0;
  for (let k = 0; k < NA; k++) { const w = exp(-beta * (S.lens[k] / lmin - 1)); S.wts[k] = w; sw += w; }
  for (let tr = 0; tr < 4; tr++) {
    let r = Math.random() * sw, kk = 0;
    for (; kk < NA - 1; kk++) { r -= S.wts[kk]; if (r <= 0) break; }
    if (cutCell(S, ci, ph0 + PI * (kk + Math.random() - 0.5) / NA, jf)) return true;
  }
  return false;
}

function stepSim(S) {
  S.t += DT;
  const t = S.t, F = S.F, cells = S.cells;
  setFlow(S, t);
  const { cx, cy, m00, m01, m10, m11, k1x, k1y, p1, a1, k2x, k2y, p2, a2 } = F;
  const d1x = k1x / sqrt(k1x * k1x + k1y * k1y), d1y = k1y / sqrt(k1x * k1x + k1y * k1y);
  const d2x = -k2y / sqrt(k2x * k2x + k2y * k2y), d2y = k2x / sqrt(k2x * k2x + k2y * k2y);
  for (let ci = 0; ci < cells.length; ci++) {
    const c = cells[ci], v = c.v, n = c.n;
    for (let i = 0; i < n; i++) {
      const x = v[2 * i], y = v[2 * i + 1], rx = x - cx, ry = y - cy;
      const w1 = a1 * sin(k1x * x + k1y * y + p1), w2 = a2 * sin(k2x * x + k2y * y + p2);
      v[2 * i] = x + (m00 * rx + m01 * ry + w1 * d1x + w2 * d2x) * DT;
      v[2 * i + 1] = y + (m10 * rx + m11 * ry + w1 * d1y + w2 * d2y) * DT;
    }
    measure(c);
  }
  for (let ci = cells.length - 1; ci >= 0; ci--) {
    const c = cells[ci];
    if (c.bx1 < -MG || c.bx0 > W + MG || c.by1 < -MG || c.by0 > H + MG || c.area < 1) { cells[ci] = cells[cells.length - 1]; cells.pop(); }
  }
  // a few divisions a step at most, so a drop of the Size knob spreads over a second or two
  const jf = t < 0.5 ? 0.3 : 0.06, nc = cells.length;
  let budget = t < 1 ? 9999 : 6;
  for (let ci = 0; ci < nc && budget > 0; ci++) {
    const c = cells[ci];
    if (c.area > c.thr * S.adiv && cells.length < MAXC - 4) {
      budget--;
      if (!divide(S, ci, jf)) c.thr *= 1.15;
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) S.k = [0, 2, 0, 0.06];
  const al = S.first ? 1 : 1 - exp(-d / 0.5);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  S.sg = cl(S.k[1], 0.3, 3.5) / 2;
  S.adiv = 300 * pow(2.1, cl(S.k[2], -1.2, 1.2));
  if (S.first) {
    S.first = false;
    S.cells.push(newCell([-MG, -MG, W + MG, -MG, W + MG, H + MG, -MG, H + MG], [-9, -9, -9, -9], [0, 0, 0, 0], 0, 0, 0.95));
    for (let n = 0; n < 1500; n++) stepSim(S);
    S.acc = 0;
  }
  S.acc += d;
  while (S.acc >= DT) { stepSim(S); S.acc -= DT; }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const t = S.t, K = S.k, cells = S.cells, vis = S.vis;
  const { bestM, bestC, bestE, EC, CI, ea, eb, ec, eid } = S;
  const hb = 0.46 + K[0], wk = cl(pow(S.adiv / 300, 0.25), 0.8, 1.15);
  bestM.fill(-1e9); bestC.fill(-1);
  vis.length = 0;
  for (let i = 0; i < cells.length && vis.length < MAXC; i++) {
    const c = cells[i];
    if (c.bx1 > -2 && c.bx0 < W + 2 && c.by1 > -2 && c.by0 < H + 2) vis.push(c);
  }
  for (let vi = 0; vi < vis.length; vi++) {
    const c = vis[vi], n = c.n, v = c.v;
    // the lines of the edges, inward distance positive
    let ne = 0;
    for (let e = 0; e < n; e++) {
      const j = e + 1 === n ? 0 : e + 1, x0 = v[2 * e], y0 = v[2 * e + 1], dx = v[2 * j] - x0, dy = v[2 * j + 1] - y0, len = sqrt(dx * dx + dy * dy);
      if (len > 1e-5) {
        const a = -dy / len, b = dx / len;
        ea[ne] = a; eb[ne] = b; ec[ne] = -(a * x0 + b * y0); eid[ne] = e; ne++;
      }
      // the colour of the wall and how hot it is
      const age = t - c.eb[e], heat = age < 5 ? exp(-age / 0.75) : 0;
      hsv(hb + c.eh[e], 0.84 * (1 - 0.88 * heat), 1);
      const q = (vi * MAXE + e) * 5;
      EC[q] = O[0]; EC[q + 1] = O[1]; EC[q + 2] = O[2];
      EC[q + 3] = wk * (0.62 + 0.25 * exp(-age / 14)) * (1 + 0.55 * heat);
      EC[q + 4] = heat;
    }
    // the colour of the body
    const frac = cl(c.area / (c.thr * S.adiv), 0, 1);
    const fl = c.ib * (0.93 + 0.15 * frac) * (1 + 0.1 * sin(0.45 * t + c.ph));
    hsv(hb + c.lh + AMBER * c.am, 0.84, (0.34 + 0.06 * c.am) * fl);
    CI[vi * 3] = O[0]; CI[vi * 3 + 1] = O[1]; CI[vi * 3 + 2] = O[2];
    const x0 = max(0, floor(c.bx0 - 1.6)), x1 = min(W - 1, ceil(c.bx1 + 1.6)), y0 = max(0, floor(c.by0 - 1.6)), y1 = min(H - 1, ceil(c.by1 + 1.6));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        let m = 1e9, me = 0;
        for (let k = 0; k < ne; k++) {
          const s = ea[k] * px + eb[k] * py + ec[k];
          if (s < m) { m = s; me = k; }
        }
        const idx = y * W + x;
        if (m > bestM[idx]) { bestM[idx] = m; bestC[idx] = vi; bestE[idx] = eid[me]; }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++) {
      const px = x + 0.5, idx = y * W + x, vi = bestC[idx];
      if (vi < 0) { display.setPixel(x, y, 0, 40, 30); continue; }
      const c = vis[vi], m = bestM[idx], e = bestE[idx];
      const mp = m > 0 ? m : 0, am = m < 0 ? -m : m;
      const q = (vi * MAXE + e) * 5;
      const heat = EC[q + 4];
      let mask = 1;
      if (heat > 0.05 && t - c.eb[e] < 1.1) {
        // a new wall grows from its middle to both ends
        const j = e + 1 === c.n ? 0 : e + 1, x0 = c.v[2 * e], y0 = c.v[2 * e + 1], ex = c.v[2 * j] - x0, ey = c.v[2 * j + 1] - y0;
        const u = abs(2 * (((px - x0) * ex + (py - y0) * ey) / (ex * ex + ey * ey + 1e-9)) - 1), f = min(1.25, (t - c.eb[e]) / 0.7);
        mask = 1 - sm(f - 0.12, f + 0.12, u);
      }
      const dome = 0.5 + 0.5 * sm(0.6, 8, mp), moat = 1 - 0.38 * mask * exp(-(mp - 2.3) * (mp - 2.3) / 1.2), body = dome * moat;
      let aw = 0;
      if (am < 4.5) {
        const sg = 0.8 * (1 + 0.5 * heat), qq = (am / sg) * (am / sg);
        aw = (exp(-qq) + 0.36 * exp(-qq / 9)) * EC[q + 3] * mask;
      }
      const cov = aw > 1 ? 1 : aw, keep = 1 - 0.8 * cov;
      let R = CI[vi * 3] * body * keep + EC[q] * aw, G = CI[vi * 3 + 1] * body * keep + EC[q + 1] * aw, B = CI[vi * 3 + 2] * body * keep + EC[q + 2] * aw;
      R = R > 1 ? 1 : R; G = G > 1 ? 1 : G; B = B > 1 ? 1 : B;
      display.setPixel(x, y, (R * 255) | 0, (G * 255) | 0, (B * 255) | 0);
    }
  }
}
