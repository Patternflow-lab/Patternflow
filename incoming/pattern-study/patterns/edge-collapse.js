// ===== Patternflow pattern =====
// Title:   Edge Collapse
// Family:  meshlod
// Idea:    A drifting landscape of hills and hollows is drawn as flat-shaded triangles from above, and the net keeps folding itself coarse one edge at a time, cheapest error first, so the flat plains melt into a few big facets while the bent ridges stay fine to the end, then splits back into small faces, each fold flashing along the edge that closes.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: progressive meshes (Hugues Hoppe, 1996) built from edge collapses ordered by the quadric error metric (Michael Garland and Paul Heckbert, 1997), from memory; pattern round 301
// Round:   301
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Detail=0..4, Swing=0..1, Relief=0..1
//
// Knob 1: Hue. Turns the lit faces round the colour wheel while the deepest hollows stay a blue slate, so shadows never go brown; at 0 the land runs slate, dusty rose, terracotta, ochre and cream from the hollows to the crests.
// Knob 2: Detail. 0 to 4, opening at 2. The middle of the net's fineness: at 0 the panel is a dozen big polygons, at 2 it swings between a few dozen and a couple of hundred faces, and at 4 it stays a fine net of about 17 LEDs a face, nearly smooth.
// Knob 3: Swing. How far and how fast the net moves between coarse and fine. Opening at 0 it breathes by a third of its range in a slow random walk with a slower wobble under it; at 1 it sweeps most of the way and does it three times as quickly, so edges close faster than the eye can follow each one.
// Knob 4: Relief. How tall the hills and hollows are, opening low. Low relief is a gentle plain where almost every edge is cheap to fold and the facets grow all alike; high relief bends the surface hard, shadows deepen, and the net holds its small faces on the ridges and folds its big ones on the flats.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, tanh, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
const ouStep = (v, d, tau, sd) => {
  const a = exp(-d / tau);
  return v * a + sd * sqrt(1 - a * a) * gauss();
};

const COLS = 11, ROWS = 25;  // vertices across the even rows, rows down the panel: 504 triangles of about 17 LEDs
const CAP = 64;              // most triangles one vertex may list
const NB = 12;               // hills and hollows
const NBIG = 3, NMID = 9, NSMALL = 11;   // how many are broad, middling and narrow; the rest are very broad
const AB = 0.9, AS = 0.45;   // how firmly a hill keeps its sign, and how far its height wanders
const NW = 9;                // drifting patches of tint and light: plane waves whose phases wander
const DT = 0.12, DB = 0.06;   // how far a patch moves a face along the colour ramp, and how much it brightens it
const EXPN = 0.65;            // heights are read against the ramp through this power, so low ground is not all one colour
const HRMIN = 3.5, HRK = 0.8;   // the ramp spans this share of the highest point on the land, never less than HRMIN
const KMAXTRI = 10;          // the folding stops at this many triangles
const QMIN = 0.16;           // a triangle thinner than this (1 is equilateral) may not be made
const LW = 0.05;             // weight of the edge length, so a flat plain folds evenly
const RN = 1.2;              // each edge's price is nudged by up to this much, differently for every order
const HCAP = 24000;
const LZ = 0.7, LH = 0.714, LA = -2.5;   // the light is low and swings slowly about the upper left

// ---- the lattice ----------------------------------------------------------
// Rows of vertices, the odd rows shifted half a step and holding a vertex on each side of the panel too, so
// the net covers the panel to its edge. Each strip between two rows is cut into triangles by walking along x.
function buildLattice() {
  const vx = [], vy = [], vs = [], bx = [], rows = [];
  const dx = W / (COLS - 1), dy = H / (ROWS - 1);
  for (let r = 0; r < ROWS; r++) {
    const xs = [], row = [], y = r * dy;
    if (r % 2 === 0) for (let i = 0; i < COLS; i++) xs.push(i * dx);
    else {
      xs.push(0);
      for (let i = 0; i < COLS - 1; i++) xs.push((i + 0.5) * dx);
      xs.push(W);
    }
    for (const x of xs) {
      let s = 0;
      if (x <= 0) s |= 1;
      if (x >= W) s |= 2;
      if (r === 0) s |= 4;
      if (r === ROWS - 1) s |= 8;
      let px = x, py = y;
      if (!s) {
        px += (Math.random() - 0.5) * 0.22 * dx;
        py += (Math.random() - 0.5) * 0.22 * dy;
      }
      row.push(vx.length);
      vx.push(px);
      vy.push(py);
      vs.push(s);
      bx.push(x);
    }
    rows.push(row);
  }
  const tl = [];
  for (let r = 0; r < ROWS - 1; r++) {
    const U = rows[r], D = rows[r + 1];
    let i = 0, j = 0;
    while (i < U.length - 1 || j < D.length - 1) {
      if (j >= D.length - 1 || (i < U.length - 1 && bx[U[i + 1]] <= bx[D[j + 1]])) {
        tl.push(U[i], U[i + 1], D[j]);
        i++;
      } else {
        tl.push(U[i], D[j + 1], D[j]);
        j++;
      }
    }
  }
  const V = vx.length, M = tl.length / 3;
  for (let t = 0; t < M; t++) {
    const a = tl[3 * t], b = tl[3 * t + 1], c = tl[3 * t + 2];
    if ((vx[b] - vx[a]) * (vy[c] - vy[a]) - (vy[b] - vy[a]) * (vx[c] - vx[a]) < 0) {
      tl[3 * t + 1] = c;
      tl[3 * t + 2] = b;
    }
  }
  const seen = new Set(), el = [];
  for (let t = 0; t < M; t++)
    for (let k = 0; k < 3; k++) {
      const a = tl[3 * t + k], b = tl[3 * t + ((k + 1) % 3)], lo = min(a, b), hi = max(a, b), key = lo * V + hi;
      if (!seen.has(key)) {
        seen.add(key);
        el.push(lo, hi);
      }
    }
  return { V, M, E: el.length / 2, x: Float64Array.from(vx), y: Float64Array.from(vy), side: Uint8Array.from(vs), tri: Int32Array.from(tl), edges: Int32Array.from(el) };
}

// ---- the land -------------------------------------------------------------
// Seven hills and hollows, some broad and some narrow, each wandering on its own random heading, swelling and
// shrinking on its own slow wobble, and turning a little as it goes.
function newBumps() {
  const B = {
    x: new Float64Array(NB), y: new Float64Array(NB), vx: new Float64Array(NB), vy: new Float64Array(NB),
    th: new Float64Array(NB), om: new Float64Array(NB), sg: new Float64Array(NB), asp: new Float64Array(NB),
    sgn: new Float64Array(NB), mag: new Float64Array(NB), dev: new Float64Array(NB),
    c: new Float64Array(NB), s: new Float64Array(NB), ia: new Float64Array(NB), ib: new Float64Array(NB), amp: new Float64Array(NB),
  };
  const cells = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let i = cells.length - 1; i > 0; i--) {
    const j = floor(Math.random() * (i + 1)), t = cells[i];
    cells[i] = cells[j];
    cells[j] = t;
  }
  const sg = [];
  for (let i = 0; i < NB; i++) sg.push(i % 3 === 1 ? -1 : 1);
  for (let i = sg.length - 1; i > 0; i--) {
    const j = floor(Math.random() * (i + 1)), t = sg[i];
    sg[i] = sg[j];
    sg[j] = t;
  }
  for (let i = 0; i < NB; i++) {
    const cx = cells[i % 8] % 2, cy = floor(cells[i % 8] / 2);
    B.x[i] = 8 + cx * 32 + Math.random() * 16;
    B.y[i] = 4 + cy * 30 + Math.random() * 22;
    B.th[i] = Math.random() * TAU;
    B.om[i] = (0.015 + 0.03 * Math.random()) * (Math.random() < 0.5 ? -1 : 1);
    B.sg[i] = i < NBIG ? 16 + 8 * Math.random() : i < NMID ? 9 + 5 * Math.random() : i < NSMALL ? 6 + 3 * Math.random() : 28 + 10 * Math.random();
    B.asp[i] = 1 + 0.6 * Math.random();
    B.sgn[i] = sg[i];
    B.mag[i] = i < NBIG ? 9 + 4 * Math.random() : i < NMID ? 6 + 4 * Math.random() : i < NSMALL ? 4 + 3 * Math.random() : 4 + 3 * Math.random();
    B.dev[i] = AS * gauss();
    B.vx[i] = 1.5 * gauss();
    B.vy[i] = 1.5 * gauss();
  }
  return B;
}

function stepBumps(B, d, R) {
  for (let i = 0; i < NB; i++) {
    // a velocity that wanders, and a weak pull toward the middle of the panel so no hill leaves for good
    B.vx[i] = ouStep(B.vx[i], d, 6, 3.0);
    B.vy[i] = ouStep(B.vy[i], d, 6, 3.0);
    B.x[i] += B.vx[i] * d;
    B.y[i] += B.vy[i] * d;
    if (B.x[i] < -6) { B.x[i] = -12 - B.x[i]; B.vx[i] = abs(B.vx[i]); }
    if (B.x[i] > 70) { B.x[i] = 140 - B.x[i]; B.vx[i] = -abs(B.vx[i]); }
    if (B.y[i] < -10) { B.y[i] = -20 - B.y[i]; B.vy[i] = abs(B.vy[i]); }
    if (B.y[i] > 138) { B.y[i] = 276 - B.y[i]; B.vy[i] = -abs(B.vy[i]); }
    B.th[i] += B.om[i] * d;
    B.dev[i] = ouStep(B.dev[i], d, 14, AS);
    B.amp[i] = B.mag[i] * (B.sgn[i] * AB + B.dev[i]) * R;
    const c = cos(B.th[i]), s = sin(B.th[i]), r = sqrt(B.asp[i]);
    B.c[i] = c;
    B.s[i] = s;
    B.ia[i] = r / B.sg[i];
    B.ib[i] = 1 / (r * B.sg[i]);
  }
}

function surf(B, x, y) {
  let h = 0;
  for (let i = 0; i < NB; i++) {
    const dx = x - B.x[i], dy = y - B.y[i];
    const u = (dx * B.c[i] + dy * B.s[i]) * B.ia[i], v = (dy * B.c[i] - dx * B.s[i]) * B.ib[i];
    const r2 = u * u + v * v;
    if (r2 < 16) h += B.amp[i] * exp(-0.5 * r2);
  }
  return h;
}

// ---- the folding order ----------------------------------------------------
// Garland and Heckbert: each triangle's plane adds a quadric, weighted by its area, to its three corners; the
// price of folding an edge is the sum of its two ends' quadrics read at the point they would fold to. The
// cheapest edge folds first, the new point carries the summed quadric, and the next cheapest is found again.
// The order is kept, so the net at any fold count is the original with that many edges closed.
function makePlan(lat) {
  const V = lat.V, M = lat.M, KMAX = M;
  return {
    x: new Float64Array(V), y: new Float64Array(V), z: new Float64Array(V), Q: new Float64Array(V * 10),
    alive: new Uint8Array(V), ver: new Int32Array(V), side: new Uint8Array(V),
    vt: new Int32Array(V * CAP), vn: new Int32Array(V), ptri: new Int32Array(3 * M), tal: new Uint8Array(M),
    seed: 0, mk: new Int32Array(V), mk2: new Int32Array(V), mk3: new Int32Array(V), stamp: 0, stamp3: 0, phase: 2, ei: 0,
    // the net at a fold count: who each vertex has joined, where the live ones sit, and the drawing scratch
    parent: new Int32Array(V), cx: new Float64Array(V), cy: new Float64Array(V), kd: 0,
    rep: new Int32Array(V), dx: new Float64Array(V), dy: new Float64Array(V), hz: new Float64Array(V),
    hc: new Float64Array(HCAP), ha: new Int32Array(HCAP), hb: new Int32Array(HCAP), hva: new Int32Array(HCAP), hvb: new Int32Array(HCAP), hn: 0,
    pc: 0, pa: 0, pb: 0, pva: 0, pvb: 0,
    ex: 0, ey: 0, ez: 0, tris: 0,
    // the order
    n: 0, oa: new Int32Array(KMAX), ob: new Int32Array(KMAX), opx: new Float64Array(KMAX), opy: new Float64Array(KMAX),
    oax: new Float64Array(KMAX), oay: new Float64Array(KMAX), obx: new Float64Array(KMAX), oby: new Float64Array(KMAX),
    ol: new Float64Array(KMAX), tc: new Int32Array(KMAX + 1),
  };
}

function hpush(P, c, a, b) {
  if (P.hn >= HCAP) return;
  const { hc, ha, hb, hva, hvb, ver } = P;
  let i = P.hn++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (hc[p] <= c) break;
    hc[i] = hc[p];
    ha[i] = ha[p];
    hb[i] = hb[p];
    hva[i] = hva[p];
    hvb[i] = hvb[p];
    i = p;
  }
  hc[i] = c;
  ha[i] = a;
  hb[i] = b;
  hva[i] = ver[a];
  hvb[i] = ver[b];
}

function hpop(P) {
  const { hc, ha, hb, hva, hvb } = P;
  P.pc = hc[0];
  P.pa = ha[0];
  P.pb = hb[0];
  P.pva = hva[0];
  P.pvb = hvb[0];
  const n = --P.hn;
  if (n === 0) return;
  const c = hc[n], a = ha[n], b = hb[n], va = hva[n], vb = hvb[n];
  let i = 0;
  for (;;) {
    let k = 2 * i + 1;
    if (k >= n) break;
    if (k + 1 < n && hc[k + 1] < hc[k]) k++;
    if (hc[k] >= c) break;
    hc[i] = hc[k];
    ha[i] = ha[k];
    hb[i] = hb[k];
    hva[i] = hva[k];
    hvb[i] = hvb[k];
    i = k;
  }
  hc[i] = c;
  ha[i] = a;
  hb[i] = b;
  hva[i] = va;
  hvb[i] = vb;
}

function addTriQuadric(P, t, v0, v1, v2) {
  const { x, y, z, Q } = P;
  const e1x = x[v1] - x[v0], e1y = y[v1] - y[v0], e1z = z[v1] - z[v0];
  const e2x = x[v2] - x[v0], e2y = y[v2] - y[v0], e2z = z[v2] - z[v0];
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const ln = sqrt(nx * nx + ny * ny + nz * nz);
  if (ln < 1e-12) return;
  const w = 0.5 * ln;
  nx /= ln;
  ny /= ln;
  nz /= ln;
  const d = -(nx * x[v0] + ny * y[v0] + nz * z[v0]);
  const q0 = w * nx * nx, q1 = w * nx * ny, q2 = w * nx * nz, q3 = w * nx * d, q4 = w * ny * ny, q5 = w * ny * nz, q6 = w * ny * d, q7 = w * nz * nz, q8 = w * nz * d, q9 = w * d * d;
  for (let k = 0; k < 3; k++) {
    const o = (k === 0 ? v0 : k === 1 ? v1 : v2) * 10;
    Q[o] += q0;
    Q[o + 1] += q1;
    Q[o + 2] += q2;
    Q[o + 3] += q3;
    Q[o + 4] += q4;
    Q[o + 5] += q5;
    Q[o + 6] += q6;
    Q[o + 7] += q7;
    Q[o + 8] += q8;
    Q[o + 9] += q9;
  }
}

// Would every triangle round a and b stay the right way round and not too thin if the pair moved to (cx, cy)?
function shapeOk(P, a, b, cx, cy) {
  const { vt, vn, ptri, x, y } = P;
  for (let s = 0; s < 2; s++) {
    const v = s === 0 ? a : b, o = v * CAP, n = vn[v];
    for (let i = 0; i < n; i++) {
      const to = 3 * vt[o + i];
      const t0 = ptri[to], t1 = ptri[to + 1], t2 = ptri[to + 2];
      if ((t0 === a || t1 === a || t2 === a) && (t0 === b || t1 === b || t2 === b)) continue;
      const x0 = t0 === a || t0 === b ? cx : x[t0], y0 = t0 === a || t0 === b ? cy : y[t0];
      const x1 = t1 === a || t1 === b ? cx : x[t1], y1 = t1 === a || t1 === b ? cy : y[t1];
      const x2 = t2 === a || t2 === b ? cx : x[t2], y2 = t2 === a || t2 === b ? cy : y[t2];
      const cr = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
      if (cr < 0.3) return false;
      const l = (x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0) + (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1) + (x0 - x2) * (x0 - x2) + (y0 - y2) * (y0 - y2);
      if (3.4641 * cr < QMIN * l) return false;
    }
  }
  return true;
}

// The price of folding a and b together, or -1 when it may not be done. The pair may fold to either end or the
// middle; the panel's four corners never move, and a point on a side stays on it.
function evalEdge(P, B, a, b) {
  const { vt, vn, ptri, side, x, y, z, Q, mk, mk2 } = P;
  const stamp = ++P.stamp, oa = a * CAP, ob = b * CAP, na = vn[a], nb = vn[b];
  for (let i = 0; i < na; i++) {
    const o = 3 * vt[oa + i];
    mk[ptri[o]] = stamp;
    mk[ptri[o + 1]] = stamp;
    mk[ptri[o + 2]] = stamp;
  }
  let shared = 0, common = 0;
  for (let i = 0; i < nb; i++) {
    const o = 3 * vt[ob + i];
    const v0 = ptri[o], v1 = ptri[o + 1], v2 = ptri[o + 2];
    if (v0 === a || v1 === a || v2 === a) shared++;
    for (let k = 0; k < 3; k++) {
      const v = ptri[o + k];
      if (v !== a && v !== b && mk[v] === stamp && mk2[v] !== stamp) {
        mk2[v] = stamp;
        common++;
      }
    }
  }
  // the link condition: the two ends share only the corners of the triangles that sit on the edge
  if (shared === 0 || common !== shared) return -1;
  const sa = side[a], sb = side[b];
  if (shared === 2 ? sa !== 0 && sb !== 0 : sa === 0 || sb === 0) return -1;
  if (na + nb - 2 * shared > CAP - 2) return -1;
  const S = sa | sb, ax = x[a], ay = y[a], bx = x[b], by = y[b];
  const o = 10 * a, p = 10 * b;
  const q0 = Q[o] + Q[p], q1 = Q[o + 1] + Q[p + 1], q2 = Q[o + 2] + Q[p + 2], q3 = Q[o + 3] + Q[p + 3], q4 = Q[o + 4] + Q[p + 4];
  const q5 = Q[o + 5] + Q[p + 5], q6 = Q[o + 6] + Q[p + 6], q7 = Q[o + 7] + Q[p + 7], q8 = Q[o + 8] + Q[p + 8], q9 = Q[o + 9] + Q[p + 9];
  const len2 = (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
  let best = 1e300;
  for (let c = 0; c < 3; c++) {
    const cx = c === 0 ? ax : c === 1 ? bx : 0.5 * (ax + bx), cy = c === 0 ? ay : c === 1 ? by : 0.5 * (ay + by);
    if ((S & 1 && abs(cx) > 1e-6) || (S & 2 && abs(cx - W) > 1e-6) || (S & 4 && abs(cy) > 1e-6) || (S & 8 && abs(cy - H) > 1e-6)) continue;
    const cz = c === 0 ? z[a] : c === 1 ? z[b] : surf(B, cx, cy);
    const cost = q0 * cx * cx + q4 * cy * cy + q7 * cz * cz + 2 * (q1 * cx * cy + q2 * cx * cz + q3 * cx + q5 * cy * cz + q6 * cy + q8 * cz) + q9 + LW * len2;
    if (cost >= best || !shapeOk(P, a, b, cx, cy)) continue;
    best = cost;
    P.ex = cx;
    P.ey = cy;
    P.ez = cz;
  }
  if (best >= 1e299) return -1;
  const hh = Math.imul(a * 73856093 ^ b * 19349663 ^ P.seed, 0x9e3779b1) >>> 0;
  return (best < 0 ? 0 : best) * (1 + RN * (hh / 4294967296));
}

function dropTri(P, v, t) {
  const { vt, vn } = P, o = v * CAP, n = vn[v];
  for (let i = 0; i < n; i++)
    if (vt[o + i] === t) {
      vt[o + i] = vt[o + n - 1];
      vn[v] = n - 1;
      return;
    }
}

function pushEdge(P, B, a, b) {
  const c = evalEdge(P, B, a, b);
  if (c >= 0) hpush(P, c, a, b);
}

function foldEdge(P, B, a, b) {
  const { vt, vn, ptri, tal, x, y, z, Q, ver, alive, side } = P;
  const x2 = P.ex, y2 = P.ey, z2 = P.ez, na = vn[a];
  const k = P.n++;
  P.oa[k] = a;
  P.ob[k] = b;
  P.opx[k] = x2;
  P.opy[k] = y2;
  P.oax[k] = x[a];
  P.oay[k] = y[a];
  P.obx[k] = x[b];
  P.oby[k] = y[b];
  P.ol[k] = sqrt((x[a] - x[b]) * (x[a] - x[b]) + (y[a] - y[b]) * (y[a] - y[b]));
  let dead = 0;
  for (let i = 0; i < na; i++) {
    const t = vt[a * CAP + i], o = 3 * t;
    if (ptri[o] === b || ptri[o + 1] === b || ptri[o + 2] === b) {
      tal[t] = 0;
      dead++;
      const c = ptri[o] !== a && ptri[o] !== b ? ptri[o] : ptri[o + 1] !== a && ptri[o + 1] !== b ? ptri[o + 1] : ptri[o + 2];
      dropTri(P, c, t);
      dropTri(P, b, t);
    } else {
      if (ptri[o] === a) ptri[o] = b;
      else if (ptri[o + 1] === a) ptri[o + 1] = b;
      else ptri[o + 2] = b;
      vt[b * CAP + vn[b]++] = t;
    }
  }
  vn[a] = 0;
  alive[a] = 0;
  ver[a]++;
  ver[b]++;
  x[b] = x2;
  y[b] = y2;
  z[b] = z2;
  for (let i = 0; i < 10; i++) Q[b * 10 + i] += Q[a * 10 + i];
  side[b] |= side[a];
  P.tris -= dead;
  P.tc[k + 1] = P.tris;
  // the edges that now meet at the new point are priced again
  const n = vn[b], m3 = ++P.stamp3;
  P.mk3[b] = m3;
  for (let i = 0; i < n; i++) {
    const o = 3 * vt[b * CAP + i];
    for (let q = 0; q < 3; q++) {
      const v = ptri[o + q];
      if (P.mk3[v] !== m3) {
        P.mk3[v] = m3;
        pushEdge(P, B, b, v);
      }
    }
  }
}

function planBegin(P, L, B) {
  const V = L.V, M = L.M;
  for (let v = 0; v < V; v++) {
    P.x[v] = L.x[v];
    P.y[v] = L.y[v];
    P.z[v] = surf(B, L.x[v], L.y[v]);
    P.alive[v] = 1;
    P.ver[v] = 0;
    P.side[v] = L.side[v];
    P.vn[v] = 0;
    P.parent[v] = v;
    P.cx[v] = L.x[v];
    P.cy[v] = L.y[v];
  }
  P.kd = 0;
  P.Q.fill(0);
  P.mk.fill(0);
  P.mk2.fill(0);
  P.mk3.fill(0);
  P.stamp = 0;
  P.stamp3 = 0;
  for (let t = 0; t < M; t++) {
    const a = L.tri[3 * t], b = L.tri[3 * t + 1], c = L.tri[3 * t + 2];
    P.ptri[3 * t] = a;
    P.ptri[3 * t + 1] = b;
    P.ptri[3 * t + 2] = c;
    P.tal[t] = 1;
    P.vt[a * CAP + P.vn[a]++] = t;
    P.vt[b * CAP + P.vn[b]++] = t;
    P.vt[c * CAP + P.vn[c]++] = t;
    addTriQuadric(P, t, a, b, c);
  }
  P.hn = 0;
  P.n = 0;
  P.tris = M;
  P.tc[0] = M;
  P.ei = 0;
  P.phase = 0;
  P.seed = floor(Math.random() * 1e9);
}

// Prices some edges, or folds some, and says whether the order is finished. Called a little each frame.
function planRun(P, L, B, budget) {
  if (P.phase === 0) {
    const stop = min(L.E, P.ei + budget * 2);
    for (; P.ei < stop; P.ei++) pushEdge(P, B, L.edges[2 * P.ei], L.edges[2 * P.ei + 1]);
    if (P.ei >= L.E) P.phase = 1;
    return false;
  }
  const KMAX = P.oa.length;
  let done = 0;
  while (P.tris > KMAXTRI && P.hn > 0 && P.n < KMAX && done < budget) {
    hpop(P);
    const a = P.pa, b = P.pb;
    if (!P.alive[a] || !P.alive[b] || P.ver[a] !== P.pva || P.ver[b] !== P.pvb) continue;
    done++;
    const c = evalEdge(P, B, a, b);
    if (c < 0) continue;
    // priced again against what has changed round it; one that has got dearer waits its turn
    if (c > P.pc * 1.0001 + 1e-9 && P.hn > 0 && c > P.hc[0]) {
      hpush(P, c, a, b);
      continue;
    }
    foldEdge(P, B, a, b);
    done += 3;
  }
  if (P.tris > KMAXTRI && P.hn > 0 && P.n < KMAX) return false;
  P.phase = 2;
  return true;
}

// ---- the net at a fold count ----------------------------------------------
// The first k folds applied: each folded-away vertex points at the one it joined, and the joined one sits at
// the fold point. Moving k up or down by one is one fold done or undone.
function setLevel(P, k) {
  const { parent, cx, cy } = P;
  while (P.kd < k) {
    const i = P.kd++;
    parent[P.oa[i]] = P.ob[i];
    cx[P.ob[i]] = P.opx[i];
    cy[P.ob[i]] = P.opy[i];
  }
  while (P.kd > k) {
    const i = --P.kd, a = P.oa[i], b = P.ob[i];
    parent[a] = a;
    cx[b] = P.obx[i];
    cy[b] = P.oby[i];
    cx[a] = P.oax[i];
    cy[a] = P.oay[i];
  }
}

// ---- state ----------------------------------------------------------------
export function setup(params) {
  const lat = buildLattice();
  params.st = {
    lat, B: newBumps(), S: [makePlan(lat), makePlan(lat)], cur: 0, phase: 0, fade: 0,
    k: [0, 2, 0, 0.06], hr: 8, h0: 0, seen: false, wx: new Float64Array(NW), wy: new Float64Array(NW), wp: Float64Array.from({ length: NW }, () => TAU * Math.random()), wo: Float64Array.from({ length: NW }, () => (0.25 + 0.5 * Math.random()) * (Math.random() < 0.5 ? -1 : 1)), R: -1, planR: 1, age: 0, wait: 0, buildAt: 6 + 5 * Math.random(),
    z1: gauss(), z2: gauss(), s: 0.5, Lk: 0, la: 0.3 * gauss(),
    fx: new Float32Array(16), fy: new Float32Array(16), fa: new Float32Array(16).fill(9), fs: new Float32Array(16), fn: 0,
    AR: new Float32Array(NPX), AG: new Float32Array(NPX), AB: new Float32Array(NPX), AW: new Float32Array(NPX),
    CR: new Float32Array(NPX), CG: new Float32Array(NPX), CB: new Float32Array(NPX), tr: new Float64Array(10),
    keys: new Float32Array(24), hue: -9, init: false,
  };
  for (let i = 0; i < NW; i++) {
    const k = TAU / (22 + 26 * Math.random()), a = TAU * Math.random();
    params.st.wx[i] = k * cos(a);
    params.st.wy[i] = k * sin(a);
  }
}

// The fold count, between two folds, that leaves this many triangles.
function levelOf(P, tris) {
  const tc = P.tc, n = P.n;
  if (tris >= tc[0]) return 0;
  if (tris <= tc[n]) return n;
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tc[mid] >= tris) lo = mid;
    else hi = mid;
  }
  return lo + (tc[lo] - tris) / max(1, tc[lo] - tc[hi]);
}

function trisAt(P, k) {
  const i = min(floor(k), P.n - 1), f = k - i;
  return P.tc[i] + (P.tc[i + 1] - P.tc[i]) * f;
}

function spark(st, x, y, s) {
  const i = st.fn++ & 15;
  st.fx[i] = x;
  st.fy[i] = y;
  st.fa[i] = 0;
  st.fs[i] = s;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = cl(kv[0], 0, 1), k2 = cl(kv[1], 0, 4), k3 = cl(kv[2], 0, 1), k4 = cl(kv[3], 0, 1);
  st.k = [k1, k2, k3, k4];
  const d = cl(dt || 0, 0, 0.1), Rt = 0.5 + 1.35 * sqrt(k4);
  if (!st.init) {
    st.init = true;
    st.R = Rt;
    for (let i = 0; i < 400; i++) stepBumps(st.B, 0.1, st.R);
    const P0 = st.S[0];
    planBegin(P0, st.lat, st.B);
    while (!planRun(P0, st.lat, st.B, 400));
    st.planR = st.R;
    st.Lk = floor(levelOf(P0, 60 + 100 * Math.random()));
  }
  st.R += (Rt - st.R) * (1 - exp(-d / 0.35));
  stepBumps(st.B, d, st.R);
  st.la = ouStep(st.la, d, 22, 0.6);
  for (let i = 0; i < NW; i++) st.wp[i] += st.wo[i] * d + 0.35 * sqrt(d) * gauss();
  // the ramp is centred on the land's mean height and spans its highest hill or deepest hollow
  let sum = 0, pk = 0;
  for (let j = 0; j < 18; j++) sum += surf(st.B, 10.7 * (j % 3) + 10.7, 21.3 * floor(j / 3) + 10.7);
  const h0 = sum / 18;
  for (let i = 0; i < NB; i++) pk = max(pk, abs(surf(st.B, cl(st.B.x[i], 0, W), cl(st.B.y[i], 0, H)) - h0));
  const kr = st.seen ? 1 - exp(-d / 2.5) : 1;
  st.seen = true;
  st.h0 += (h0 - st.h0) * kr;
  st.hr += (max(HRMIN, pk * HRK) - st.hr) * kr;
  const P = st.S[st.cur], Q = st.S[1 - st.cur];

  // The fineness walks: a quick random walk and a slow one, squeezed to a plateau at each end, around the
  // Detail knob's middle. Swing widens it and speeds it.
  const sw = 0.8 + 1.7 * k3, amp = 0.3 + 0.27 * k3;
  st.z1 = ouStep(st.z1, d * sw, 5.5, 1);
  st.z2 = ouStep(st.z2, d * sw, 19, 1);
  const w = tanh(1.25 * (0.85 * st.z1 + 0.5 * st.z2));
  const tgt = cl(0.04 + 0.92 * (k2 / 4) + amp * w, 0.1, 1);
  st.s += (tgt - st.s) * (1 - exp(-d / 0.3));
  const want = Math.round(levelOf(P, P.tc[P.n] * Math.pow(P.tc[0] / P.tc[P.n], st.s)));
  const gap = want - st.Lk, sp = cl(2.4 + 3.2 * abs(gap), 2.4, 110) * (0.8 + 0.5 * k3), mv = sp * d, before = st.Lk;
  st.Lk = abs(gap) <= mv ? want : st.Lk + (gap > 0 ? mv : -mv);
  // a spark where a fold passes through a whole number, either way
  const f0 = floor(before + 1e-9), f1 = floor(st.Lk + 1e-9);
  if (f1 !== f0) {
    const lo = min(f0, f1), hi = max(f0, f1);
    for (let i = lo; i < hi && i < P.n; i++) if (hi - lo < 4 || i === lo) spark(st, P.opx[i], P.opy[i], cl(P.ol[i] / 12, 0.3, 1));
  }

  // The order grows stale as the land drifts, so now and then a new one is built from the land as it is, a few
  // folds a frame, and the two nets are dissolved into each other.
  st.age += d;
  if (st.phase === 0) {
    if (st.age > st.buildAt || (st.age > 3 && abs(st.R - st.planR) > 0.4 * st.planR)) {
      planBegin(Q, st.lat, st.B);
      st.phase = 1;
    }
  } else if (st.phase === 1) {
    if (planRun(Q, st.lat, st.B, 90)) {
      st.phase = 3;
      st.wait = 0;
      st.planR = st.R;
    }
  } else if (st.phase === 3) {
    // the new order waits for a moment when the net is fine, where the swap is hardest to see
    st.wait += d;
    if (trisAt(P, st.Lk) > 120 || st.wait > 10) {
      st.phase = 2;
      st.fade = 0;
    }
  } else {
    st.fade += d / 0.45;
    if (st.fade >= 1) {
      st.Lk = levelOf(Q, trisAt(P, st.Lk));
      st.cur = 1 - st.cur;
      st.phase = 0;
      st.age = 0;
      st.buildAt = 6 + 5 * Math.random();
    }
  }
  for (let i = 0; i < 16; i++) if (st.fa[i] < 9) st.fa[i] += d;
}

// ---- colour ---------------------------------------------------------------
// From the hollows to the crests: slate, dusty rose, terracotta, ochre, pale ochre, cream. The slate stays put
// when the Hue knob turns, the rest turn round the wheel.
const KEY = [
  [0.0, 62, 86, 130],
  [0.14, 104, 118, 154],
  [0.27, 176, 112, 116],
  [0.38, 208, 116, 82],
  [0.5, 222, 162, 84],
  [0.68, 234, 200, 140],
  [0.86, 246, 230, 190],
  [1.0, 252, 242, 218],
];

function buildKeys(st, hue) {
  const a = TAU * hue, c = cos(a), s = sin(a), K = st.keys;
  const m0 = 0.299 + 0.701 * c + 0.168 * s, m1 = 0.587 - 0.587 * c + 0.33 * s, m2 = 0.114 - 0.114 * c - 0.497 * s;
  const m3 = 0.299 - 0.299 * c - 0.328 * s, m4 = 0.587 + 0.413 * c + 0.035 * s, m5 = 0.114 - 0.114 * c + 0.292 * s;
  const m6 = 0.299 - 0.3 * c + 1.25 * s, m7 = 0.587 - 0.588 * c - 1.05 * s, m8 = 0.114 + 0.886 * c - 0.203 * s;
  for (let i = 0; i < 8; i++) {
    const r = KEY[i][1], g = KEY[i][2], b = KEY[i][3];
    const f = i === 0 ? 0 : i === 1 ? 0.6 : 1;
    K[3 * i] = r + (cl(m0 * r + m1 * g + m2 * b, 0, 255) - r) * f;
    K[3 * i + 1] = g + (cl(m3 * r + m4 * g + m5 * b, 0, 255) - g) * f;
    K[3 * i + 2] = b + (cl(m6 * r + m7 * g + m8 * b, 0, 255) - b) * f;
  }
}

let FR = 0, FG = 0, FB = 0;
// The colour of a face at height t (0 to 1) that the light meets at lam (0 to 1). The shading slides the face along
// the same ramp, so a face turned from the light goes rose and then slate, never a dark brown.
function faceColor(K, t, lam, g) {
  const sh = lam - 0.72, m = cl(0.85 + 0.3 * sh, 0.66, 0.98) * g;
  t = cl(t + 0.55 * sh, 0, 1);
  let i = 0;
  while (i < 6 && t > KEY[i + 1][0]) i++;
  const f = (t - KEY[i][0]) / (KEY[i + 1][0] - KEY[i][0]);
  FR = (K[3 * i] + (K[3 * i + 3] - K[3 * i]) * f) * m;
  FG = (K[3 * i + 1] + (K[3 * i + 4] - K[3 * i + 1]) * f) * m;
  FB = (K[3 * i + 2] + (K[3 * i + 5] - K[3 * i + 2]) * f) * m;
}

// ---- draw -----------------------------------------------------------------
// One net at fold count Lk, flat shaded into R, G, B (the arrays hold running sums while it is drawn). The
// edge that is closing is left in tr[o..o+4] as its two ends and how far it has closed.
function renderView(st, P, Lk, R, G, Bc, o) {
  const B = st.B, L = st.lat, V = L.V, M = L.M, K = st.keys, AW = st.AW, tr = st.tr;
  const kf = floor(Lk + 1e-9), f = Lk - kf, e = f * f * (3 - 2 * f);
  setLevel(P, kf);
  const { parent, cx, cy, rep, dx, dy, hz } = P;
  dx.set(cx);
  dy.set(cy);
  tr[o + 4] = -1;
  if (f > 1e-4 && kf < P.n) {
    const ta = P.oa[kf], tb = P.ob[kf];
    dx[ta] = cx[ta] + (P.opx[kf] - cx[ta]) * e;
    dy[ta] = cy[ta] + (P.opy[kf] - cy[ta]) * e;
    dx[tb] = cx[tb] + (P.opx[kf] - cx[tb]) * e;
    dy[tb] = cy[tb] + (P.opy[kf] - cy[tb]) * e;
    tr[o] = dx[ta];
    tr[o + 1] = dy[ta];
    tr[o + 2] = dx[tb];
    tr[o + 3] = dy[tb];
    tr[o + 4] = e;
  }
  for (let v = 0; v < V; v++) {
    let r = v;
    while (parent[r] !== r) r = parent[r];
    rep[v] = r;
    if (r === v) hz[v] = surf(B, dx[v], dy[v]);
  }
  R.fill(0);
  G.fill(0);
  Bc.fill(0);
  AW.fill(0);
  const hr = st.hr, lx = LH * cos(LA + st.la), ly = LH * sin(LA + st.la);
  for (let t = 0; t < M; t++) {
    const v0 = rep[L.tri[3 * t]], v1 = rep[L.tri[3 * t + 1]], v2 = rep[L.tri[3 * t + 2]];
    if (v0 === v1 || v1 === v2 || v0 === v2) continue;
    const x0 = dx[v0], y0 = dy[v0], x1 = dx[v1], y1 = dy[v1], x2 = dx[v2], y2 = dy[v2];
    const z0 = hz[v0], z1 = hz[v1], z2 = hz[v2];
    const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0, wx = x2 - x0, wy = y2 - y0, wz = z2 - z0;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const ln = sqrt(nx * nx + ny * ny + nz * nz);
    if (nz <= 1e-6 || ln < 1e-9) continue;
    const l01 = sqrt(ux * ux + uy * uy), l12 = sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1)), l20 = sqrt(wx * wx + wy * wy);
    if (l01 < 1e-6 || l12 < 1e-6 || l20 < 1e-6) continue;
    const gx = (x0 + x1 + x2) / 3, gy = (y0 + y1 + y2) / 3;
    let da = 0;
    for (let i = 0; i < NW; i++) da += sin(st.wx[i] * gx + st.wy[i] * gy + st.wp[i]);
    da *= 0.38;
    let uh = (z0 + z1 + z2 - 3 * st.h0) / (3 * hr);
    uh = uh < 0 ? max(-1, uh / 1.3) : min(1, uh);
    faceColor(K, (uh < 0 ? 0.56 - 0.56 * Math.pow(-uh, EXPN) : 0.56 + 0.44 * Math.pow(uh, EXPN)) + DT * da, cl((nx * lx + ny * ly + nz * LZ) / ln, 0, 1), 1 + DB * da);
    const cr = FR, cg = FG, cb = FB, area = 0.5 * nz;
    // the edge lines: a graphite hair on the small faces, a stroke on the big ones
    const hw = 0.5 * cl(0.09 * sqrt(area), 0.34, 1.1), ls = 0.55 + 0.2 * sstep(10, 80, area);
    // distance to each edge, positive inside; an edge along the panel's side draws no line
    const i01 = 1 / l01, i12 = 1 / l12, i20 = 1 / l20;
    const s01 = onSide(x0, y0, x1, y1), s12 = onSide(x1, y1, x2, y2), s20 = onSide(x2, y2, x0, y0);
    const px0 = max(0, floor(min(x0, x1, x2) - 0.5)), px1 = min(W - 1, floor(max(x0, x1, x2) + 0.5));
    const py0 = max(0, floor(min(y0, y1, y2) - 0.5)), py1 = min(H - 1, floor(max(y0, y1, y2) + 0.5));
    for (let y = py0; y <= py1; y++) {
      const qy = y + 0.5;
      for (let x = px0; x <= px1; x++) {
        const qx = x + 0.5;
        const d01 = ((x1 - x0) * (qy - y0) - (y1 - y0) * (qx - x0)) * i01;
        const d12 = ((x2 - x1) * (qy - y1) - (y2 - y1) * (qx - x1)) * i12;
        const d20 = ((x0 - x2) * (qy - y2) - (y0 - y2) * (qx - x2)) * i20;
        const dm = d01 < d12 ? (d01 < d20 ? d01 : d20) : d12 < d20 ? d12 : d20;
        if (dm < -0.5) continue;
        const cov = dm > 0.5 ? 1 : dm + 0.5;
        let dl = 1e9;
        if (!s01 && d01 < dl) dl = d01;
        if (!s12 && d12 < dl) dl = d12;
        if (!s20 && d20 < dl) dl = d20;
        const la = dl < 1e8 ? ls * cl(hw + 0.5 - dl, 0, 1) : 0, q = y * W + x;
        R[q] += cov * (cr + (58 - cr) * la);
        G[q] += cov * (cg + (52 - cg) * la);
        Bc[q] += cov * (cb + (62 - cb) * la);
        AW[q] += cov;
      }
    }
  }
  for (let q = 0; q < NPX; q++) {
    const wgt = AW[q];
    if (wgt > 0.02) {
      const k = 1 / wgt;
      R[q] *= k;
      G[q] *= k;
      Bc[q] *= k;
    } else {
      R[q] = 46;
      G[q] = 44;
      Bc[q] = 54;
    }
  }
}

function onSide(x0, y0, x1, y1) {
  return (abs(x0) < 1e-3 && abs(x1) < 1e-3) || (abs(x0 - W) < 1e-3 && abs(x1 - W) < 1e-3) || (abs(y0) < 1e-3 && abs(y1) < 1e-3) || (abs(y0 - H) < 1e-3 && abs(y1 - H) < 1e-3);
}

// A bright stroke along the edge that is closing, at strength a.
function stroke(R, G, Bc, ax, ay, bx, by, a) {
  const sx = bx - ax, sy = by - ay, sl = sx * sx + sy * sy;
  const x0 = max(0, floor(min(ax, bx) - 3)), x1 = min(W - 1, floor(max(ax, bx) + 3)), y0 = max(0, floor(min(ay, by) - 3)), y1 = min(H - 1, floor(max(ay, by) + 3));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5 - ax, qy = y + 0.5 - ay;
      const tt = sl > 1e-9 ? cl((qx * sx + qy * sy) / sl, 0, 1) : 0;
      const ex = qx - tt * sx, ey = qy - tt * sy;
      const q = a * cl((1.5 - sqrt(ex * ex + ey * ey)) / 1.1, 0, 1), o = y * W + x;
      if (q > 0.004) {
        R[o] += (255 - R[o]) * q;
        G[o] += (247 - G[o]) * q;
        Bc[o] += (222 - Bc[o]) * q;
      }
    }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  if (abs(st.k[0] - st.hue) > 1e-4) {
    st.hue = st.k[0];
    buildKeys(st, st.hue);
  }
  const { AR: R, AG: G, AB: Bc, CR, CG, CB, tr } = st;
  const P = st.S[st.cur], Q = st.S[1 - st.cur];
  renderView(st, P, st.Lk, R, G, Bc, 0);
  let al = 0;
  if (st.phase === 2) {
    al = sstep(0, 1, st.fade);
    renderView(st, Q, levelOf(Q, trisAt(P, st.Lk)), CR, CG, CB, 5);
    for (let o = 0; o < NPX; o++) {
      R[o] += (CR[o] - R[o]) * al;
      G[o] += (CG[o] - G[o]) * al;
      Bc[o] += (CB[o] - Bc[o]) * al;
    }
  }
  for (let v = 0; v < 2; v++) {
    const o = 5 * v, e = tr[o + 4];
    if (e < 0) continue;
    stroke(R, G, Bc, tr[o], tr[o + 1], tr[o + 2], tr[o + 3], (v === 0 ? 1 - al : al) * 0.95 * sstep(0, 0.12, e) * (1 - 0.3 * e));
  }
  // a spark where an edge has just closed or opened
  for (let i = 0; i < 16; i++) {
    const age = st.fa[i];
    if (age >= 0.42) continue;
    const u = 1 - age / 0.42, k = 0.9 * st.fs[i] * u * u, sx = st.fx[i], sy = st.fy[i];
    const x0 = max(0, floor(sx - 5)), x1 = min(W - 1, floor(sx + 5)), y0 = max(0, floor(sy - 5)), y1 = min(H - 1, floor(sy + 5));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5 - sx, qy = y + 0.5 - sy;
        const q = k * exp(-(qx * qx + qy * qy) / (2 + 6 * (1 - u))), o = y * W + x;
        if (q > 0.004) {
          R[o] += (255 - R[o]) * q;
          G[o] += (247 - G[o]) * q;
          Bc[o] += (222 - Bc[o]) * q;
        }
      }
  }
  for (let o = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o++) display.setPixel(x, y, floor(min(255, R[o])), floor(min(255, G[o])), floor(min(255, Bc[o])));
}
