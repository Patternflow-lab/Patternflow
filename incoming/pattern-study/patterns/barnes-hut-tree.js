// ===== Patternflow pattern =====
// Title:   Barnes-Hut Tree
// Family:  barneshut
// Idea:    Four hundred stars in three clusters fall together, swing past each other and shed streams under softened gravity worked out with a real quadtree, every occupied square of the tree drawn as a thin outline stepping through a colour ramp by level, while one marked star at a time shows which pieces of the tree its pull is made from: far squares taken as a single lump are filled and joined to their centre of mass by a line and a cross, near stars are lit one by one, and a fresh cluster is fed in from an edge whenever the system thins or settles.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the hierarchical force calculation for N-body gravity, a quadtree whose far cells are replaced by their total mass at their centre of mass when cell size over distance is below an opening angle theta (Josh Barnes and Piet Hut, Nature, 1986), from memory; Plummer-softened forces and a kick-drift-kick leapfrog step (Plummer 1911, Aarseth), from memory
// Round:   314
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Theta=0..4, Spin=-1..1, Stars=0..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the tree-level colours, the glow and the star colours round the wheel together. At 0 the squares run magenta, violet, blue, cyan and green from the big ones to the small ones, the glow is navy to violet, and the stars go from cold blue-violet when slow to white-gold when fast.
// Knob 2: Theta. 0 to 4, opening at 2. The opening angle, 0.2 at 0, 0.9 at 2 and 1.6 at 4. A square is taken as one lump when its size over its distance is below theta. At 0 almost every star is used one by one and only small squares are filled; at 2 the picture is a mix of big far squares and tiny near ones; at 4 a few giant squares cover the panel. The same theta drives the forces, but never below 0.45, so the cost stays low.
// Knob 3: Spin. -1 to 1, opening at 0. The net turning of the clusters. At 0 they fall straight at each other and merge; at 1 they start on swinging orbits and their stars rotate one way and a weak turning force bends every path one way; at -1 the same the other way round. New clusters are fed in with the same sense.
// Knob 4: Stars. 0 to 1, opening at 0.06. How many stars there are, 250 at 0, 409 at 0.06 and 900 at 1. Turning it up feeds in fresh clusters from the edges, turning it down fades stars out one by one.

const W = 64, H = 128, NPIX = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, pow, min, max, round, PI, random } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (x) => x - floor(x);

// ---- the world: LEDs and seconds ---------------------------------------------------
const NMAX = 960;            // star slots
const GMTOT = 1900;          // G times the mass of every star together, kept constant
const EPS2 = 1.6 * 1.6;      // Plummer softening squared
const MARG = 16;             // a star this far outside the panel is gone
const VCAP = 42;             // speed cap
const SMIN = 0.6;            // cells this small stay one bucket
const THETA_MIN_PHYS = 0.45; // below this the forces stop changing and only cost
const NNODE = 30000;

function gauss() {
  const u = 1 - random(), v = random();
  return sqrt(-2 * Math.log(u)) * cos(TAU * v);
}

// ---- stars --------------------------------------------------------------------------
const PX = new Float64Array(NMAX), PY = new Float64Array(NMAX);
const VX = new Float64Array(NMAX), VY = new Float64Array(NMAX);
const AX = new Float64Array(NMAX), AY = new Float64Array(NMAX);
const QX = new Float64Array(NMAX), QY = new Float64Array(NMAX);
const GM = new Float64Array(NMAX);
const MS = new Float32Array(NMAX), AL = new Float32Array(NMAX);
const SA = new Uint8Array(NMAX);   // 0 free, 1 alive, 2 fading out
const idx = new Int32Array(NMAX);
const USED = new Float32Array(NMAX);
let na = 0;

// ---- the tree: node arrays, rebuilt from the stars every step ----------------------
const nX0 = new Float32Array(NNODE), nY0 = new Float32Array(NNODE), nS = new Float32Array(NNODE);
const nM = new Float64Array(NNODE), nCX = new Float64Array(NNODE), nCY = new Float64Array(NNODE);
const nLo = new Int32Array(NNODE), nHi = new Int32Array(NNODE), nCh = new Int32Array(NNODE * 4);
const nLv = new Uint8Array(NNODE), nLeaf = new Uint8Array(NNODE);
let nodeCount = 0, rootA = -1, rootB = -1;
const STK = new Int32Array(512);

// split idx[lo,hi) so the stars whose key is below thr come first
function part(lo, hi, key, thr) {
  let i = lo, j = hi - 1;
  while (i <= j) {
    if (key[idx[i]] < thr) i++;
    else {
      const t = idx[i];
      idx[i] = idx[j];
      idx[j] = t;
      j--;
    }
  }
  return i;
}

function buildNode(lo, hi, x0, y0, s, lv) {
  const n = nodeCount++;
  nX0[n] = x0; nY0[n] = y0; nS[n] = s; nLv[n] = lv; nLo[n] = lo; nHi[n] = hi;
  let m = 0, cx = 0, cy = 0;
  const b = n * 4;
  if (hi - lo <= 1 || s <= SMIN) {
    nLeaf[n] = 1;
    nCh[b] = nCh[b + 1] = nCh[b + 2] = nCh[b + 3] = -1;
    for (let i = lo; i < hi; i++) {
      const j = idx[i], g = GM[j];
      m += g; cx += g * PX[j]; cy += g * PY[j];
    }
  } else {
    nLeaf[n] = 0;
    const h = s * 0.5, xm = x0 + h, ym = y0 + h;
    const mid = part(lo, hi, QY, ym);
    const l0 = part(lo, mid, QX, xm);
    const l1 = part(mid, hi, QX, xm);
    for (let q = 0; q < 4; q++) {
      // quadrant order: 0 left-top, 1 right-top, 2 left-bottom, 3 right-bottom
      const lo2 = q === 0 ? lo : q === 1 ? l0 : q === 2 ? mid : l1;
      const hi2 = q === 0 ? l0 : q === 1 ? mid : q === 2 ? l1 : hi;
      if (hi2 > lo2) {
        const c = buildNode(lo2, hi2, x0 + (q & 1 ? h : 0), y0 + (q & 2 ? h : 0), h, lv + 1);
        nCh[b + q] = c;
        m += nM[c]; cx += nM[c] * nCX[c]; cy += nM[c] * nCY[c];
      } else nCh[b + q] = -1;
    }
  }
  nM[n] = m;
  if (m > 1e-12) { nCX[n] = cx / m; nCY[n] = cy / m; }
  else { nCX[n] = x0 + s * 0.5; nCY[n] = y0 + s * 0.5; }
  return n;
}

// all present stars into idx, their masses normalised, then the tree
let cenX = 32, cenY = 64;
function buildTree() {
  let S = 0;
  na = 0;
  for (let i = 0; i < NMAX; i++) if (SA[i]) { S += MS[i] * AL[i]; idx[na++] = i; }
  const k = S > 0 ? GMTOT / S : 0;
  let cx = 0, cy = 0;
  for (let a = 0; a < na; a++) {
    const i = idx[a];
    GM[i] = MS[i] * AL[i] * k;
    cx += GM[i] * PX[i]; cy += GM[i] * PY[i];
    QX[i] = PX[i] < 0 ? 0 : PX[i] > 63.99 ? 63.99 : PX[i];
    QY[i] = PY[i] < 0 ? 0 : PY[i] > 127.99 ? 127.99 : PY[i];
  }
  if (S > 0) { cenX = cx / GMTOT; cenY = cy / GMTOT; }
  nodeCount = 0; rootA = rootB = -1;
  if (na === 0) return;
  const mid = part(0, na, QY, 64);
  if (mid > 0) rootA = buildNode(0, mid, 0, 0, 64, 1);
  if (na > mid) rootB = buildNode(mid, na, 0, 64, 64, 1);
}

let AXo = 0, AYo = 0;
function accelAt(x, y, me, theta2) {
  let ax = 0, ay = 0, sp = 0;
  if (rootA >= 0) STK[sp++] = rootA;
  if (rootB >= 0) STK[sp++] = rootB;
  while (sp > 0) {
    const n = STK[--sp];
    if (nLeaf[n]) {
      for (let k = nLo[n], e = nHi[n]; k < e; k++) {
        const j = idx[k];
        if (j === me) continue;
        const dx = PX[j] - x, dy = PY[j] - y;
        const r2 = dx * dx + dy * dy + EPS2;
        const f = GM[j] / (r2 * sqrt(r2));
        ax += dx * f; ay += dy * f;
      }
      continue;
    }
    const s = nS[n];
    const dx = nCX[n] - x, dy = nCY[n] - y;
    const d2 = dx * dx + dy * dy;
    if (s * s < theta2 * d2 && !(x >= nX0[n] && x < nX0[n] + s && y >= nY0[n] && y < nY0[n] + s)) {
      const r2 = d2 + EPS2;
      const f = nM[n] / (r2 * sqrt(r2));
      ax += dx * f; ay += dy * f;
    } else {
      const b = n * 4;
      for (let q = 0; q < 4; q++) if (nCh[b + q] >= 0) STK[sp++] = nCh[b + q];
    }
  }
  AXo = ax; AYo = ay;
}

// potential at a point, far cells as lumps (for the glow)
function potAt(x, y, theta2, e2) {
  let p = 0, sp = 0;
  if (rootA >= 0) STK[sp++] = rootA;
  if (rootB >= 0) STK[sp++] = rootB;
  while (sp > 0) {
    const n = STK[--sp];
    if (nLeaf[n]) {
      for (let k = nLo[n], e = nHi[n]; k < e; k++) {
        const j = idx[k];
        const dx = PX[j] - x, dy = PY[j] - y;
        p += GM[j] / sqrt(dx * dx + dy * dy + e2);
      }
      continue;
    }
    const dx = nCX[n] - x, dy = nCY[n] - y;
    const d2 = dx * dx + dy * dy;
    if (nS[n] * nS[n] < theta2 * d2) p += nM[n] / sqrt(d2 + e2);
    else {
      const b = n * 4;
      for (let q = 0; q < 4; q++) if (nCh[b + q] >= 0) STK[sp++] = nCh[b + q];
    }
  }
  return p;
}

// ---- the probe's pieces ------------------------------------------------------------
const LN = new Int32Array(2048), LW = new Float32Array(2048), SN = new Int32Array(NMAX);
let nLump = 0, nSing = 0, lwMax = 1;
function listProbe(me, theta2) {
  const x = PX[me], y = PY[me];
  nLump = 0; nSing = 0; lwMax = 1e-9;
  let sp = 0;
  if (rootA >= 0) STK[sp++] = rootA;
  if (rootB >= 0) STK[sp++] = rootB;
  while (sp > 0) {
    const n = STK[--sp];
    if (nLeaf[n]) {
      for (let k = nLo[n], e = nHi[n]; k < e; k++) {
        const j = idx[k];
        if (j !== me) SN[nSing++] = j;
      }
      continue;
    }
    const s = nS[n];
    const dx = nCX[n] - x, dy = nCY[n] - y;
    const d2 = dx * dx + dy * dy;
    if (s * s < theta2 * d2 && !(x >= nX0[n] && x < nX0[n] + s && y >= nY0[n] && y < nY0[n] + s) && nLump < 2048) {
      const w = nM[n] / (d2 + EPS2);
      LN[nLump] = n; LW[nLump++] = w;
      if (w > lwMax) lwMax = w;
    } else {
      const b = n * 4;
      for (let q = 0; q < 4; q++) if (nCh[b + q] >= 0) STK[sp++] = nCh[b + q];
    }
  }
}

// ---- colour -------------------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
// tree levels 1 (a 64 square) to 7: hue, from the big squares to the small
const LV_HUE = [0, 0.92, 0.80, 0.64, 0.50, 0.38, 0.26, 0.20];
const LV_DIM = [0, 1.0, 1.0, 0.95, 0.85, 0.70, 0.55, 0.45];
const LV_PER = [0, 71, 89, 113, 131, 157, 181, 211];
const SC = new Float32Array(256 * 3);  // star colours by speed, 0..255 scale

// speed palette keys: where, then red, green, blue; interpolated in RGB so the pale middle stays pale,
// then turned round the wheel by the hue knob
const SK = [
  [0.00, 0.50, 0.30, 1.00],
  [0.25, 0.30, 0.45, 1.00],
  [0.50, 0.35, 0.85, 1.00],
  [0.72, 0.90, 1.00, 1.00],
  [0.86, 1.00, 0.96, 0.78],
  [1.00, 1.00, 0.78, 0.35],
];
function buildStarColours(hue, t) {
  const sh = hue + 0.03 * sin(TAU * t / 83);
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    let k = 0;
    while (k < SK.length - 2 && u > SK[k + 1][0]) k++;
    const a = SK[k], b = SK[k + 1], f = (u - a[0]) / (b[0] - a[0]);
    const r = a[1] + (b[1] - a[1]) * f, g = a[2] + (b[2] - a[2]) * f, bl = a[3] + (b[3] - a[3]) * f;
    // hue turn: rotate about the grey axis
    const an = TAU * sh, c = cos(an), sn = sin(an), K = 0.57735;
    const rr = r * (c + (1 - c) / 3) + g * ((1 - c) / 3 - K * sn) + bl * ((1 - c) / 3 + K * sn);
    const gg = r * ((1 - c) / 3 + K * sn) + g * (c + (1 - c) / 3) + bl * ((1 - c) / 3 - K * sn);
    const bb = r * ((1 - c) / 3 - K * sn) + g * ((1 - c) / 3 + K * sn) + bl * (c + (1 - c) / 3);
    const dim = 215 * (0.74 + 0.26 * sstep(0, 0.5, u));
    SC[i * 3] = cl(rr, 0, 1) * dim; SC[i * 3 + 1] = cl(gg, 0, 1) * dim; SC[i * 3 + 2] = cl(bb, 0, 1) * dim;
  }
}

// ---- the layers ---------------------------------------------------------------------
const BR = new Float32Array(NPIX), BG = new Float32Array(NPIX), BB = new Float32Array(NPIX);
const LR = new Float32Array(NPIX), LG = new Float32Array(NPIX), LB = new Float32Array(NPIX);

function addPix(ix, iy, r, g, b) {
  if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
  const p = iy * W + ix;
  BR[p] += r; BG[p] += g; BB[p] += b;
}
// bilinear deposit at a world point (a pixel centre is i + 0.5)
function splat(x, y, r, g, b) {
  const fx = x - 0.5, fy = y - 0.5, ix = floor(fx), iy = floor(fy), ux = fx - ix, uy = fy - iy;
  const w00 = (1 - ux) * (1 - uy), w10 = ux * (1 - uy), w01 = (1 - ux) * uy, w11 = ux * uy;
  addPix(ix, iy, r * w00, g * w00, b * w00);
  addPix(ix + 1, iy, r * w10, g * w10, b * w10);
  addPix(ix, iy + 1, r * w01, g * w01, b * w01);
  addPix(ix + 1, iy + 1, r * w11, g * w11, b * w11);
}
// a star: sharpened bilinear weights, mixed over what is there so the colour holds
function starDot(x, y, r, g, b, a) {
  const fx = x - 0.5, fy = y - 0.5, ix = floor(fx), iy = floor(fy), ux = fx - ix, uy = fy - iy;
  let w00 = (1 - ux) * (1 - uy), w10 = ux * (1 - uy), w01 = (1 - ux) * uy, w11 = ux * uy;
  w00 *= w00; w10 *= w10; w01 *= w01; w11 *= w11;
  const k = a / (w00 + w10 + w01 + w11);
  mixPix(ix, iy, r, g, b, w00 * k);
  mixPix(ix + 1, iy, r, g, b, w10 * k);
  mixPix(ix, iy + 1, r, g, b, w01 * k);
  mixPix(ix + 1, iy + 1, r, g, b, w11 * k);
}
function mixPix(ix, iy, r, g, b, a) {
  if (ix < 0 || ix >= W || iy < 0 || iy >= H || a <= 0.003) return;
  const p = iy * W + ix;
  const q = a > 1 ? 1 : a;
  BR[p] += (r - BR[p]) * q; BG[p] += (g - BG[p]) * q; BB[p] += (b - BB[p]) * q;
}
function line(x0, y0, x1, y1, r, g, b, fadeNear) {
  const dx = x1 - x0, dy = y1 - y0, len = sqrt(dx * dx + dy * dy);
  const steps = max(1, ceil(len / 0.6)), sl = len / steps;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    let f = sl;
    if (fadeNear > 0) f *= sstep(1.5, fadeNear, t * len);
    if (f > 0.001) splat(x0 + dx * t, y0 + dy * t, r * f, g * f, b * f);
  }
}
function cross(x, y, r, g, b) {
  splat(x, y, r * 0.9, g * 0.9, b * 0.9);
  splat(x - 1.2, y, r * 0.5, g * 0.5, b * 0.5); splat(x + 1.2, y, r * 0.5, g * 0.5, b * 0.5);
  splat(x, y - 1.2, r * 0.5, g * 0.5, b * 0.5); splat(x, y + 1.2, r * 0.5, g * 0.5, b * 0.5);
}

// ---- knobs --------------------------------------------------------------------------
function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], 0, 1)];
}
const thetaOf = (k2) => 0.2 + 0.35 * k2;
const starsOf = (k4) => 250 + 650 * sqrt(k4);

// ---- seeding ------------------------------------------------------------------------
function freeSlot() {
  for (let i = 0; i < NMAX; i++) if (!SA[i]) return i;
  return -1;
}
// a Plummer cluster of n stars, born fading in or already there
function makeCluster(n, cx, cy, bvx, bvy, a, gmc, spin, born) {
  const sg0 = sqrt(gmc / (4 * a));
  for (let q = 0; q < n; q++) {
    const j = freeSlot();
    if (j < 0) return;
    const u = 0.015 + 0.865 * random();
    const r = a / sqrt(pow(u, -2 / 3) - 1);
    const ph = TAU * random();
    const sg = 0.95 * sqrt(gmc / (4 * sqrt(r * r + a * a)));
    const rot = (spin * 0.9 * sg0 / a) * r / (1 + (r / a) * (r / a));
    PX[j] = cx + r * cos(ph); PY[j] = cy + r * sin(ph);
    VX[j] = bvx + sg * gauss() - rot * sin(ph);
    VY[j] = bvy + sg * gauss() + rot * cos(ph);
    AX[j] = AY[j] = 0;
    MS[j] = 0.6 + 4.8 * pow(random(), 3);
    AL[j] = born ? 0.03 : 1;
    SA[j] = 1;
  }
}

function seed(st) {
  SA.fill(0);
  const n = round(st.target);
  const spin = st.ks[2];
  const wts = [0.40, 0.33, 0.27];
  // the three start roughly one above the other, the way a 64 by 128 panel is shaped
  const cys = [24 + 6 * (random() - 0.5), 64 + 10 * (random() - 0.5), 104 + 6 * (random() - 0.5)];
  const cxs = [32 + 16 * (random() - 0.5), 32 + 16 * (random() - 0.5), 32 + 16 * (random() - 0.5)];
  for (let k = 0; k < 3; k++) {
    const cnt = k < 2 ? round(n * wts[k]) : n - round(n * wts[0]) - round(n * wts[1]);
    const rx = cxs[k] - 32, ry = cys[k] - 64, rr = sqrt(rx * rx + ry * ry) + 1e-6;
    const vin = 1.8 + 1.2 * random();
    const vt = spin * 0.45 * sqrt(GMTOT * (1 - wts[k]) / max(24, rr));
    const bvx = -rx / rr * vin * min(1, rr / 12) + (-ry / rr) * vt;
    const bvy = -ry / rr * vin * min(1, rr / 12) + (rx / rr) * vt;
    makeCluster(cnt, cxs[k], cys[k], bvx, bvy, 5.0 + 2.2 * random(), GMTOT * wts[k], spin, false);
  }
}

// a fresh small cluster from one edge, aimed at the middle of what is there
function inject(st, n) {
  // which edge: the one with the least mass near it
  let ft = 0, fb = 0, fl = 0, fr = 0;
  for (let a = 0; a < na; a++) {
    const j = idx[a], g = GM[j];
    if (PY[j] < 24) ft += g;
    if (PY[j] > 104) fb += g;
    if (PX[j] < 12) fl += g;
    if (PX[j] > 52) fr += g;
  }
  const wt = [1 / (0.05 * GMTOT + ft), 1 / (0.05 * GMTOT + fb), 0.55 / (0.05 * GMTOT + fl), 0.55 / (0.05 * GMTOT + fr)];
  let tot = wt[0] + wt[1] + wt[2] + wt[3], pick = random() * tot, e = 0;
  while (e < 3 && pick > wt[e]) { pick -= wt[e]; e++; }
  let sx, sy;
  if (e === 0) { sx = 8 + 48 * random(); sy = -9; }
  else if (e === 1) { sx = 8 + 48 * random(); sy = H + 9; }
  else if (e === 2) { sx = -9; sy = 14 + 100 * random(); }
  else { sx = W + 9; sy = 14 + 100 * random(); }
  const tx = cl(cenX + (random() - 0.5) * 22, 12, 52), ty = cl(cenY + (random() - 0.5) * 36, 20, 108);
  const dx = tx - sx, dy = ty - sy, d = sqrt(dx * dx + dy * dy);
  const spin = st.ks[2];
  const beta = spin * (0.5 + 0.6 * random()) + (random() - 0.5) * 0.3;
  const ux = dx / d, uy = dy / d;
  const v0 = 4.5 + 3.5 * random();
  const bvx = (ux * cos(beta) - uy * sin(beta)) * v0, bvy = (ux * sin(beta) + uy * cos(beta)) * v0;
  makeCluster(n, sx, sy, bvx, bvy, 3.2 + 2.0 * random(), GMTOT * n / st.target, spin, true);
}

// ---- one leapfrog step --------------------------------------------------------------
function accelAll(theta2) {
  for (let a = 0; a < na; a++) {
    const i = idx[a];
    accelAt(PX[i], PY[i], i, theta2);
    AX[i] = AXo; AY[i] = AYo;
  }
}
function substep(st, h) {
  const hh = 0.5 * h, th = st.om * h, rc = cos(th), rs = sin(th);
  for (let a = 0; a < na; a++) {
    const i = idx[a];
    let vx = VX[i] + AX[i] * hh, vy = VY[i] + AY[i] * hh;
    const t = vx * rc - vy * rs;
    vy = vx * rs + vy * rc; vx = t;
    PX[i] += vx * h; PY[i] += vy * h;
    VX[i] = vx; VY[i] = vy;
  }
  buildTree();
  accelAll(st.thetaPhys2);
  for (let a = 0; a < na; a++) {
    const i = idx[a];
    let vx = VX[i] + AX[i] * hh, vy = VY[i] + AY[i] * hh;
    const v2 = vx * vx + vy * vy;
    if (v2 > VCAP * VCAP) { const k = VCAP / sqrt(v2); vx *= k; vy *= k; }
    VX[i] = vx; VY[i] = vy;
  }
}

// ---- the system's life: fades, leavers, feed-in, the probe --------------------------
// mode 0: any star; 1: stars from the dense middle; 2: the farthest of five tries, the loosest ones
function retire(count, st, mode) {
  let tries = 0;
  while (count > 0 && tries < 6000) {
    tries++;
    let i = floor(random() * NMAX);
    if (SA[i] !== 1 || AL[i] < 0.9 || isProbe(st, i)) continue;
    if (mode === 1 && tries < 4000) {
      const dx = PX[i] - cenX, dy = PY[i] - cenY;
      if (dx * dx + dy * dy > 15 * 15) continue;
    } else if (mode === 2) {
      let bd = (PX[i] - cenX) * (PX[i] - cenX) + (PY[i] - cenY) * (PY[i] - cenY);
      for (let k = 0; k < 4; k++) {
        const j = floor(random() * NMAX);
        if (SA[j] !== 1 || AL[j] < 0.9 || isProbe(st, j)) continue;
        const d2 = (PX[j] - cenX) * (PX[j] - cenX) + (PY[j] - cenY) * (PY[j] - cenY);
        if (d2 > bd) { bd = d2; i = j; }
      }
    }
    SA[i] = 2; count--;
  }
}
function isProbe(st, i) {
  for (let k = 0; k < st.pr.length; k++) if (st.pr[k].s === i) return true;
  return false;
}
function manage(st, dt) {
  let alive = 0;
  for (let i = 0; i < NMAX; i++) {
    const s = SA[i];
    if (!s) continue;
    if (s === 1) { if (AL[i] < 1) AL[i] = min(1, AL[i] + dt / 1.2); alive++; }
    else { AL[i] -= dt / 1.5; if (AL[i] <= 0.01) { SA[i] = 0; continue; } }
    if (PX[i] < -MARG || PX[i] > W + MARG || PY[i] < -MARG || PY[i] > H + MARG) {
      SA[i] = 0;
      if (s === 1) alive--;
    }
  }
  st.alive = alive;
  const T = round(st.target);
  const excess = alive - T;
  if (excess > 2) retire(min(excess, ceil(dt * 140) + 1), st, 0);
  st.injCool -= dt;
  const deficit = T - alive;
  if (deficit >= 24 && st.injCool <= 0) {
    inject(st, min(deficit, 130));
    st.injCool = 0.9 + 0.5 * random();
  }
  // how much of the mass sits in one lump near the centre
  st.concT -= dt;
  if (st.concT <= 0) {
    st.concT = 0.5;
    let m = 0;
    for (let a = 0; a < na; a++) {
      const j = idx[a], dx = PX[j] - cenX, dy = PY[j] - cenY;
      if (dx * dx + dy * dy < 14 * 14) m += GM[j];
    }
    st.conc = m / GMTOT;
  }
  st.retT -= dt;
  st.sinceInj += dt;
  if ((st.retT <= 0 || (st.conc > 0.55 && st.sinceInj > 6)) && alive >= T - 10) {
    retire(round(T * (0.12 + 0.08 * random())), st, st.conc > 0.4 ? 1 : 2);
    st.retT = 10 + 7 * random();
    st.sinceInj = 0;
  }
}

function pickProbe(st) {
  for (let tries = 0; tries < 60; tries++) {
    const i = floor(random() * NMAX);
    if (SA[i] !== 1 || AL[i] < 0.95) continue;
    if (PX[i] < 3 || PX[i] > W - 3 || PY[i] < 3 || PY[i] > H - 3) continue;
    if (MS[i] < 1.5 && random() > 0.18) continue;
    if (isProbe(st, i)) continue;
    return i;
  }
  return -1;
}
function updateProbes(st, dt) {
  st.probeT -= dt;
  if (st.probeT <= 0) {
    const i = pickProbe(st);
    if (i >= 0) {
      for (const p of st.pr) p.dir = -1;
      st.pr.push({ s: i, a: 0, dir: 1, ph: random() * TAU });
      st.probeT = 0.4 + 0.4 * random();
    } else st.probeT = 0.1;
  }
  for (const p of st.pr) {
    if (SA[p.s] !== 1) p.dir = -1;
    p.a = cl(p.a + (p.dir > 0 ? dt / 0.14 : -dt / 1.0), 0, 1);
  }
  st.pr = st.pr.filter((p) => p.a > 0 || p.dir > 0);
}

// ---- state --------------------------------------------------------------------------
export function setup(params) {
  params.st = null;
}

function simulate(st, secs, h) {
  const steps = max(1, round(secs / h));
  for (let i = 0; i < steps; i++) {
    substep(st, h);
    manage(st, h);
  }
}

function initState(params, kv) {
  const k = clampKnobs(kv);
  const st = {
    t: 0, k, ks: k.slice(), huesc: -1, stamp: 0,
    target: starsOf(k[3]), thetaPhys2: 0, om: 0,
    alive: 0, injCool: 2, retT: 14 + 10 * random(), sinceInj: 0, conc: 0, concT: 0,
    pr: [], probeT: 0.2, gridN: 0,
  };
  params.st = st;
  seed(st);
  st.thetaPhys2 = pow(cl(thetaOf(k[1]), THETA_MIN_PHYS, 1.6), 2);
  st.om = k[2] * 0.10;
  buildTree();
  accelAll(st.thetaPhys2);
  simulate(st, 18, 0.05);
  st.injCool = 3;
  buildTree();
  return st;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  st.ks[0] = st.k[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * (1 - exp(-d / (i === 1 ? 0.25 : 0.45)));
  st.target = starsOf(st.ks[3]);
  st.thetaPhys2 = pow(cl(thetaOf(st.ks[1]), THETA_MIN_PHYS, 1.6), 2);
  st.om = st.ks[2] * 0.10;
  st.t += d;
  if (d > 0) {
    const ns = d > 0.045 ? 2 : 1;
    for (let i = 0; i < ns; i++) substep(st, d / ns);
    manage(st, d);
    updateProbes(st, d);
  }
  st.stamp = ++stampCounter;
  treeStamp = st.stamp;
}
let stampCounter = 0, treeStamp = -1;

// ---- draw ---------------------------------------------------------------------------
const GWN = 32, GHN = 64;
const GRID = new Float32Array(GWN * GHN);
const VMAP = new Float32Array(256);

function glowLayer(st) {
  const t = st.t, hue = st.ks[0];
  // the potential on a 2 LED grid, from the same tree
  for (let j = 0; j < GHN; j++)
    for (let i = 0; i < GWN; i++) GRID[j * GWN + i] = potAt(2 * i + 1, 2 * j + 1, 1.2, 9);
  for (let y = 0; y < H; y++) {
    const gy = cl((y - 0.5) / 2, 0, GHN - 1.001), j = floor(gy), fy = gy - j;
    for (let x = 0; x < W; x++) {
      const gx = cl((x - 0.5) / 2, 0, GWN - 1.001), i = floor(gx), fx = gx - i;
      const p00 = GRID[j * GWN + i], p10 = GRID[j * GWN + i + 1], p01 = GRID[(j + 1) * GWN + i], p11 = GRID[(j + 1) * GWN + i + 1];
      const pot = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
      const u = cl((pot - 16) / 95, 0, 1.3);
      // slow waves across the glow, none in a ratio with another
      const w1 = sin(TAU * (x / 41 + y / 83 - t / 47) + 0.7);
      const w2 = sin(TAU * (-x / 33 + y / 61 + t / 71) + 2.1);
      const w3 = sin(TAU * (x / 57 - y / 37 - t / 29) + 4.0);
      const sh = 1 + 0.16 * w1 + 0.12 * w2;
      const v = (0.075 + 0.13 * pow(u, 0.75)) * sh;
      const h = 0.575 + 0.075 * min(u, 1) + 0.03 * w3 + 0.02 * w2 + hue;
      const s = 0.9 - 0.1 * min(u, 1);
      hsv(h, s, v);
      const q = y * W + x;
      BR[q] = cr * 255; BG[q] = cg * 255; BB[q] = cb * 255;
    }
  }
}

function fillCell(x0, y0, s, cx, cy, r, g, b, al) {
  const xa = max(0, floor(x0)), xb = min(W, ceil(x0 + s)), ya = max(0, floor(y0)), yb = min(H, ceil(y0 + s));
  const inv = 1 / (s * 0.95);
  for (let y = ya; y < yb; y++) {
    const dy = y + 0.5 - cy, ey = min(y + 1 - y0, y0 + s - y);
    for (let x = xa; x < xb; x++) {
      const dx = x + 0.5 - cx, ex = min(x + 1 - x0, x0 + s - x);
      const d = sqrt(dx * dx + dy * dy) * inv;
      const f = al * (0.55 + 0.45 * (1 - (d > 1 ? 1 : d))) * (0.65 + 0.35 * min(1, min(ex, ey) / 2));
      const q = y * W + x;
      BR[q] += r * f; BG[q] += g * f; BB[q] += b * f;
    }
  }
}

// the lattice lines of one cell, added on top
function addBorder(x0, y0, s, r, g, b) {
  const x1 = x0 + s, y1 = y0 + s;
  for (let e = 0; e < 4; e++) {
    if (e < 2) {
      const X = e === 0 ? x0 : x1;
      if (X <= 0 || X >= W) continue;
      for (let y = y0 | 0; y < (y1 | 0); y++) if (y >= 0 && y < H) addPix(X | 0, y, r, g, b);
    } else {
      const Y = e === 2 ? y0 : y1;
      if (Y <= 0 || Y >= H) continue;
      for (let x = x0 | 0; x < (x1 | 0); x++) if (x >= 0 && x < W) addPix(x, Y | 0, r, g, b);
    }
  }
}

function levelHue(lv, t, hue) {
  const L = lv > 7 ? 7 : lv;
  return LV_HUE[L] + hue + 0.045 * sin(TAU * t / LV_PER[L] + L * 1.3);
}

function outlineLayer(st) {
  LR.fill(0); LG.fill(0); LB.fill(0);
  const t = st.t, hue = st.ks[0];
  for (let n = 0; n < nodeCount; n++) {
    const s = nS[n];
    if (s < 2) continue;
    const lv = nLv[n], L = lv > 7 ? 7 : lv;
    const mf = nM[n] / GMTOT;
    const v = LV_DIM[L] * (0.16 + 0.40 * sqrt(min(1, mf * 4)));
    hsv(levelHue(lv, t, hue), 0.88, v);
    const r = cr * 255, g = cg * 255, b = cb * 255;
    const x0 = nX0[n], y0 = nY0[n], x1 = x0 + s, y1 = y0 + s;
    for (let e = 0; e < 4; e++) {
      // lattice lines: left, right, top, bottom; none on the panel's own border
      if (e < 2) {
        const X = e === 0 ? x0 : x1;
        if (X <= 0 || X >= W) continue;
        const xi = X | 0;
        for (let y = y0 | 0; y < (y1 | 0); y++) {
          if (y < 0 || y >= H) continue;
          const q = y * W + xi;
          if (r > LR[q]) LR[q] = r;
          if (g > LG[q]) LG[q] = g;
          if (b > LB[q]) LB[q] = b;
        }
      } else {
        const Y = e === 2 ? y0 : y1;
        if (Y <= 0 || Y >= H) continue;
        const yi = Y | 0;
        for (let x = x0 | 0; x < (x1 | 0); x++) {
          if (x < 0 || x >= W) continue;
          const q = yi * W + x;
          if (r > LR[q]) LR[q] = r;
          if (g > LG[q]) LG[q] = g;
          if (b > LB[q]) LB[q] = b;
        }
      }
    }
  }
  for (let q = 0; q < NPIX; q++) { BR[q] += LR[q]; BG[q] += LG[q]; BB[q] += LB[q]; }
}

function probeFill(st, p, theta2) {
  listProbe(p.s, theta2);
  const t = st.t, hue = st.ks[0];
  const a = p.a;
  for (let k = 0; k < nLump; k++) {
    const n = LN[k];
    const mf = nM[n] / GMTOT;
    hsv(levelHue(nLv[n], t, hue), 0.72, 1);
    const v = 0.09 + 0.30 * sqrt(min(1, mf * 2.5));
    fillCell(nX0[n], nY0[n], nS[n], nCX[n], nCY[n], cr * 255, cg * 255, cb * 255, v * a);
    if (nS[n] >= 4) addBorder(nX0[n], nY0[n], nS[n], cr * 48 * a, cg * 48 * a, cb * 48 * a);
  }
}
function probeLines(st, p, theta2) {
  const t = st.t, hue = st.ks[0];
  const a = p.a;
  const x = PX[p.s], y = PY[p.s];
  for (let k = 0; k < nLump; k++) {
    const n = LN[k];
    hsv(levelHue(nLv[n], t, hue), 0.40, 1);
    const sh = sqrt(LW[k] / lwMax);
    const w = a * (0.10 + 0.30 * sh);
    if ((nCX[n] - x) * (nCX[n] - x) + (nCY[n] - y) * (nCY[n] - y) > 25) line(x, y, nCX[n], nCY[n], cr * 255 * w, cg * 255 * w, cb * 255 * w, 11);
    cross(nCX[n], nCY[n], cr * 255 * a * 0.75, cg * 255 * a * 0.75, cb * 255 * a * 0.75);
  }
  // stars used one by one: a soft dot of the probe's colour
  for (let k = 0; k < nSing; k++) {
    const j = SN[k];
    if (a > USED[j]) USED[j] = a;
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 0.06] }, params);
  const st = params.st;
  if (treeStamp !== st.stamp) { buildTree(); treeStamp = st.stamp; }
  const hue = st.ks[0], t = st.t;
  const theta = thetaOf(st.ks[1]), th2 = theta * theta;

  USED.fill(0);
  glowLayer(st);
  for (const p of st.pr) probeFill(st, p, th2);
  outlineLayer(st);
  for (const p of st.pr) probeLines(st, p, th2);

  // stars
  hsv(0.115 + hue, 0.55, 1);
  const pr0 = cr * 215, pg0 = cg * 215, pb0 = cb * 215;
  if (st.huesc !== hue || floor(t * 2) !== st.huet) { buildStarColours(hue, t); st.huesc = hue; st.huet = floor(t * 2); }
  for (let a = 0; a < na; a++) {
    const i = idx[a];
    const x = PX[i], y = PY[i];
    if (x < -2 || x > W + 2 || y < -2 || y > H + 2) continue;
    const sp = sqrt(VX[i] * VX[i] + VY[i] * VY[i]);
    const ci = floor(255 * cl(pow(sp / 24, 0.8), 0, 1)) * 3;
    const m = MS[i], al = AL[i];
    let r = SC[ci], g = SC[ci + 1], b = SC[ci + 2];
    const us = USED[i];
    if (us > 0) {
      // used one by one by the probe: tinted toward the probe's gold and ringed softly
      const k = 0.7 * us;
      r += (pr0 - r) * k; g += (pg0 - g) * k; b += (pb0 - b) * k;
      const hk = 0.32 * us;
      splat(x - 1, y, pr0 * hk, pg0 * hk, pb0 * hk); splat(x + 1, y, pr0 * hk, pg0 * hk, pb0 * hk);
      splat(x, y - 1, pr0 * hk, pg0 * hk, pb0 * hk); splat(x, y + 1, pr0 * hk, pg0 * hk, pb0 * hk);
    }
    if (m > 4.3) {
      // the heavy ones carry a faint halo
      const k = 0.3 * al * sstep(4.3, 5.4, m);
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 > 5) continue;
          splat(x + dx, y + dy, r * k * exp(-d2 / 2.2), g * k * exp(-d2 / 2.2), b * k * exp(-d2 / 2.2));
        }
    }
    const hl = 0.13 * al;
    splat(x - 1.3, y, r * hl, g * hl, b * hl); splat(x + 1.3, y, r * hl, g * hl, b * hl);
    splat(x, y - 1.3, r * hl, g * hl, b * hl); splat(x, y + 1.3, r * hl, g * hl, b * hl);
    starDot(x, y, r, g, b, (0.8 + 0.2 * min(1, m / 4)) * al);
  }

  // the probe: a ring round the star
  hsv(0.11 + hue, 0.30, 1);
  const rr = cr * 215, rg = cg * 215, rb = cb * 215;
  for (const p of st.pr) {
    const x = PX[p.s], y = PY[p.s];
    const R = 3.4 + 0.5 * sin(TAU * (t / 1.7) + p.ph);
    for (let k = 0; k < 24; k++) {
      const an = TAU * k / 24;
      const w = 0.7 * p.a;
      splat(x + R * cos(an), y + R * sin(an), rr * w, rg * w, rb * w);
    }
  }

  // out, with a soft ceiling under 200
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const q = y * W + x;
      let r = BR[q], g = BG[q], b = BB[q];
      if (r > 150) r = 150 + 48 * (1 - exp(-(r - 150) / 48));
      if (g > 150) g = 150 + 48 * (1 - exp(-(g - 150) / 48));
      if (b > 150) b = 150 + 48 * (1 - exp(-(b - 150) / 48));
      display.setPixel(x, y, r < 0 ? 0 : r | 0, g < 0 ? 0 : g | 0, b < 0 ? 0 : b | 0);
    }
}
