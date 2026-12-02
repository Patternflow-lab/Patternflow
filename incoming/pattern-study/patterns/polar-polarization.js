// ===== Patternflow pattern =====
// Title:   Polar Polarization
// Family:  polarcode
// Idea:    A binary erasure channel is split in two over and over, seven times, into a tree of 128 channels whose cells glow from a dark ember to pale gold with their capacity, so the tree polarizes into dead cells and bright ones while the erasure rate drifts and the bright front slides, and a decoder pointer walks the 128 leaves from top to bottom, lighting the path from its leaf back to the root and flashing ice-blue on the right edge for each bit it recovers or dark red for each it loses.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: channel polarization and polar codes (Erdal Arikan, 2009), the binary erasure channel and successive-cancellation decoding, from memory; pattern round 308
// Round:   310
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Erasure=1..3, Rate=-1..1, Scan=-1..1
//
// Knob 1: Hue. Turns the whole palette round the wheel together: ember from black through red and orange to pale gold, with ice-blue marks, at 0.
// Knob 2: Erasure. 1 to 3, opening at 2, standing for an erasure probability of 0.1 to 0.85 (0.475 at 2) that drifts a few hundredths round it. How often the channel loses a bit: low and most of the tree is bright, high and only the cells at the bottom of each split survive, and the bright front between dead and lit channels slides up and down the tree.
// Knob 3: Rate. -1 to 1, opening at 0, standing for a code rate of 0.2 to 0.95. How many of the 128 leaves carry data. The best leaves are marked with ice-blue bars on the right edge, more of them and wider as the rate rises, and the pointer flashes harder on them; past the capacity of the channel it has to read leaves that are mostly erased and loses them in dark red.
// Knob 4: Scan. -1 to 1, opening at 0, standing for 0.33 to 3 times the decoding speed (one pass takes about 9 s at 1). How fast the pointer walks the leaves, and with it how far its afterglow reaches behind it up the tree and down the edge and how fast the smoke of embers drifts over the panel.

const W = 64, H = 128;
const { floor, ceil, min, max, abs, exp, sqrt, sin, cos, pow, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const fract = (v) => v - floor(v);

// ---- layout -----------------------------------------------------------------
const DEPTH = 7, NL = 128, NN = 255;       // depths 0..7, 128 leaves, 255 nodes
const CX0 = 1, PITCH = 7, CW = 5;          // a cell is CW wide, the gutter after it is 2
const cx = (k) => CX0 + PITCH * k;
const SX = 57;                             // the right-edge strip runs from here to the last column
const nodeOf = (k, j) => (1 << k) - 1 + j;

// drawn rows of every cell: the first row of a cell is a gap for the depths that are tall enough
const rowCell = [], rowOn = [], cTop = new Float64Array(NN), cBot = new Float64Array(NN), cMid = new Float64Array(NN);
for (let k = 0; k <= DEPTH; k++) {
  const h = NL >> k, rc = new Int16Array(H), ro = new Uint8Array(H).fill(1);
  const gap = k <= 5;
  for (let y = 0; y < H; y++) {
    rc[y] = floor(y / h);
    if (gap && y % h === 0 && y > 0) ro[y] = 0;
  }
  for (let j = 0; j < (1 << k); j++) {
    const n = nodeOf(k, j);
    const a = j * h + (gap && j > 0 ? 1 : 0), b = (j + 1) * h - 1;
    cTop[n] = a; cBot[n] = b; cMid[n] = (a + b + 1) / 2;
  }
  rowCell.push(rc); rowOn.push(ro);
}

// ---- colour -----------------------------------------------------------------
let cr = 0, cg = 0, cb = 0;
function hsv(h, s, v) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  cr = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  cg = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  cb = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// the ember ramp: capacity 0 to 1 as black, dark red, orange, pale gold
const PI_ = [0, 0.15, 0.32, 0.52, 0.76, 1];
const PH = [0.0, 0.0, 0.012, 0.03, 0.07, 0.115];
const PS = [1, 1, 1, 0.98, 0.9, 0.62];
const PV = [0.05, 0.11, 0.28, 0.5, 0.7, 0.8];
function ember(I, hue, out, o) {
  I = cl(I, 0, 1);
  let s = 0;
  while (s < 4 && I > PI_[s + 1]) s++;
  const f = (I - PI_[s]) / (PI_[s + 1] - PI_[s]);
  const g = f * f * (3 - 2 * f);
  hsv(hue + PH[s] + (PH[s + 1] - PH[s]) * g, PS[s] + (PS[s + 1] - PS[s]) * g, PV[s] + (PV[s + 1] - PV[s]) * g);
  out[o] = cr; out[o + 1] = cg; out[o + 2] = cb;
}

// ---- the heat haze ----------------------------------------------------------
// a field of slow waves, each with a frequency of its own, lifts and lowers the glow of the cells from place to place, so that no
// two moments of the picture are alike even when the erasure rate and the pointer are
const NWV = 64, GXN = 17, GYN = 33, GS = 4;
const wkx = new Float64Array(NWV), wky = new Float64Array(NWV), wom = new Float64Array(NWV), wph = new Float64Array(NWV), wam = new Float64Array(NWV);
for (let i = 0; i < NWV; i++) {
  const lam = 12 + 28 * fract(i * 0.6180339 + 0.21), ang = TAU * fract(i * 0.7548777 + 0.4);
  wkx[i] = TAU / lam * cos(ang); wky[i] = TAU / lam * sin(ang);
  wom[i] = 0.17 + 0.5 * fract(i * 0.5698403 + 0.37); wph[i] = TAU * fract(i * 0.8191725 + 0.11);
  wam[i] = 0.6 + 0.4 * fract(i * 0.4301597 + 0.6);
}
let hnorm = 0;
for (let i = 0; i < NWV; i++) hnorm += wam[i] * wam[i] / 2;
hnorm = sqrt(hnorm) / 0.68;
const haze = new Float64Array(GXN * GYN);
function hazeAt(t, amp) {
  for (let gy = 0; gy < GYN; gy++)
    for (let gx = 0; gx < GXN; gx++) {
      let v = 0;
      for (let i = 0; i < NWV; i++) v += wam[i] * sin(wkx[i] * gx * GS + wky[i] * gy * GS + wom[i] * t + wph[i]);
      haze[gy * GXN + gx] = amp * v / hnorm;
    }
}
function hazePix(x, y) {
  const fx = x / GS, fy = y / GS, ix = min(GXN - 2, floor(fx)), iy = min(GYN - 2, floor(fy)), ax = fx - ix, ay = fy - iy;
  const o = iy * GXN + ix;
  return (haze[o] * (1 - ax) + haze[o + 1] * ax) * (1 - ay) + (haze[o + GXN] * (1 - ax) + haze[o + GXN + 1] * ax) * ay;
}

// ---- state --------------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function setup(params) {
  const f64 = (n) => new Float64Array(n);
  const st = {
    init: false, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 0.475, 0.575, 1],
    p: 0,                              // the decoder pointer, in leaves
    z: f64(NN), zl: f64(NL), info: f64(NL),
    out: new Uint8Array(NL),           // what the pointer found at each leaf the last time it passed: 0 frozen, 1 read, 2 lost
    bit: new Uint8Array(NL),
    eps: 0.5, R: 0.575, th: 0, hclk: 0,    // hclk is the clock of the haze, which runs with the scan
  };
  st.rs = (st.rs ^ 0x9e3779b9) >>> 0;
  st.p = rnd(st) * NL;
  st.ph = [rnd(st) * TAU, rnd(st) * TAU, rnd(st) * TAU, rnd(st) * TAU, rnd(st) * TAU];
  params.st = st;
}

// the erasure rate drifts round the knob on three slow sines that do not divide each other
function epsAt(st, t) {
  const c = st.ks[1];
  const e = c + 0.04 * sin(0.141 * t + st.ph[0]) + 0.03 * sin(0.0873 * t + st.ph[1]) + 0.02 * sin(0.237 * t + st.ph[2]);
  return cl(e, 0.03, 0.97);
}

// the tree of erasure probabilities and the set of leaves that carry data
const srt = new Float64Array(NL);
function solve(st) {
  const z = st.z;
  z[0] = st.eps;
  for (let k = 0; k < DEPTH; k++)
    for (let j = 0; j < (1 << k); j++) {
      const n = nodeOf(k, j), zp = z[n], c = nodeOf(k + 1, 2 * j);
      z[c] = 2 * zp - zp * zp;           // W-, the worse channel, above
      z[c + 1] = zp * zp;                // W+, the better one, below
    }
  const o = nodeOf(DEPTH, 0);
  for (let i = 0; i < NL; i++) { st.zl[i] = z[o + i]; srt[i] = z[o + i]; }
  srt.sort();
  const ni = cl(ceil(st.R * NL - 1e-9), 1, NL);
  st.th = srt[ni - 1];
  for (let i = 0; i < NL; i++) st.info[i] = cl((st.th + 0.006 - st.zl[i]) / 0.012, 0, 1);
}

function pass(st, e) {
  // the pointer has reached leaf e: frozen leaves are known to be zero, the others are read unless the channel erased them
  if (st.info[e] < 0.5) { st.out[e] = 0; st.bit[e] = 0; return; }
  st.bit[e] = rnd(st) < 0.5 ? 1 : 0;
  st.out[e] = rnd(st) > st.zl[e] ? 1 : 2;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k0 = cl(kv[0], 0, 1), k1 = cl(kv[1], 1, 3), k2 = cl(kv[2], -1, 1), k3 = cl(kv[3], -1, 1);
  const tgt = [k0, 0.1 + 0.375 * (k1 - 1), 0.575 + 0.375 * k2, pow(3, k3)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = tgt.slice();
    st.eps = epsAt(st, 0); st.R = st.ks[2];
    solve(st);
    for (let i = 0; i < NL; i++) pass(st, i);
  }
  const a = 1 - exp(-d / 0.25);
  st.ks[0] = tgt[0];
  for (let i = 1; i < 4; i++) st.ks[i] += (tgt[i] - st.ks[i]) * a;
  st.t += d;
  st.hclk += d * (0.45 + 0.55 * st.ks[3]);
  st.eps = epsAt(st, st.t);
  st.R = st.ks[2];
  solve(st);
  // a pass takes about 9 s at speed 1, and its pace wobbles by 15% on two slow sines
  const t = st.t;
  const v = (NL / 9) * st.ks[3] * (1 + 0.09 * sin(0.31 * t + st.ph[3]) + 0.06 * sin(0.137 * t + st.ph[4]));
  const p0 = st.p, p1 = p0 + v * d;
  for (let i = floor(p0) + 1; i <= floor(p1); i++) pass(st, i % NL);
  st.p = p1 % NL;
}

// ---- draw -------------------------------------------------------------------
const R = new Float32Array(W * H), G = new Float32Array(W * H), B = new Float32Array(W * H);
const cellU = new Float64Array(NN), cellD = new Float64Array(NN), cellC = new Float64Array(NN * 3), glow = new Float64Array(NN), rimA = new Float64Array(NN), finfo = new Float64Array(NN);
const rowC = new Float64Array(NL * 3), rowB = new Float64Array(NL * 3);
const mkI = new Float64Array(NL), flI = new Float64Array(NL), bdI = new Float64Array(NL);
const mkB = new Float64Array(NL), flB = new Float64Array(NL), bdB = new Float64Array(NL);
const PATHW = [0.03, 0.04, 0.06, 0.09, 0.12, 0.14, 0.18, 0.45];
const PATHD = [0.3, 0.4, 0.55, 0.75, 1, 1, 1, 1];     // the first splits are huge, so their share of the lit path is kept small
const BREA = [0.06, 0.07, 0.09, 0.12, 0.15, 0.15, 0.12, 0.1];

function mixPix(o, r, g, b, w) {
  R[o] += (r - R[o]) * w; G[o] += (g - G[o]) * w; B[o] += (b - B[o]) * w;
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: [st.k[0], 2, 0, 0.06] }, params);
  const hue = st.ks[0], t = st.t, th = st.hclk, sp = st.ks[3], Rt = st.R;
  const hc = [0, 0, 0], gr = [0, 0, 0], pg = [0, 0, 0], ice = [0, 0, 0], red = [0, 0, 0], dg = [0, 0, 0], tmp = [0, 0, 0];
  hsv(0.07 + hue, 0.55, 0.028); gr[0] = cr; gr[1] = cg; gr[2] = cb;          // ground: ink with a trace of brown
  hsv(0.115 + hue, 0.5, 0.86); pg[0] = cr; pg[1] = cg; pg[2] = cb;            // the path and the pointer: warm white
  hsv(0.52 + hue, 0.3, 0.8); ice[0] = cr; ice[1] = cg; ice[2] = cb;          // a bit that was read
  hsv(0.0 + hue, 1, 0.55); red[0] = cr; red[1] = cg; red[2] = cb;            // a bit that was lost
  hsv(0.015 + hue, 1, 0.3); hc[0] = cr; hc[1] = cg; hc[2] = cb;     // the glow the haze leaves on a dark cell
  hsv(0.1 + hue, 0.8, 0.42); dg[0] = cr; dg[1] = cg; dg[2] = cb;            // the branches of the tree

  hazeAt(th, 0.5);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, hl = 0.9 * max(0, hazePix(x + 0.5, y + 0.5));
      R[i] = gr[0] + hc[0] * hl; G[i] = gr[1] + hc[1] * hl; B[i] = gr[2] + hc[2] * hl;
    }
  const lift = 1 + 2 * max(0, st.eps - 0.35);      // a channel that loses most bits has little to show, so what is there is lifted
  const L = 6 + 6 * sp;                       // how far the afterglow reaches behind the pointer, in leaves
  const p = st.p;

  // the share of the leaves under each node that carry data
  for (let i = 0; i < NL; i++) finfo[nodeOf(7, i)] = st.info[i];
  for (let k = DEPTH - 1; k >= 0; k--)
    for (let j = 0; j < (1 << k); j++) finfo[nodeOf(k, j)] = 0.5 * (finfo[nodeOf(k + 1, 2 * j)] + finfo[nodeOf(k + 1, 2 * j + 1)]);

  // every node: its colour, how much of the path glow it holds, how bright its rim is
  for (let k = 0; k <= DEPTH; k++) {
    const span = NL >> k;
    for (let j = 0; j < (1 << k); j++) {
      const n = nodeOf(k, j), I = 1 - st.z[n];
      const br = 1 + BREA[k] * sin((0.3 + 0.55 * fract(n * 0.618034 + 0.13)) * th + TAU * fract(n * 0.7548777 + 0.3));
      ember(pow(I, 0.5), hue, tmp, 0);
      // branches that carry no data are cooled, the rate knob's way of showing which part of the tree the code uses
      const use = (0.5 + 0.5 * pow(finfo[n], 0.6)) * br * lift;
      cellU[n] = use;
      cellD[n] = k < DEPTH ? st.z[nodeOf(k + 1, 2 * j)] - st.z[nodeOf(k + 1, 2 * j + 1)] : 0;   // how far apart the two halves are about to split
      cellC[n * 3] = tmp[0] * use; cellC[n * 3 + 1] = tmp[1] * use; cellC[n * 3 + 2] = tmp[2] * use;
      const a = j * span, b = a + span;
      let dd = 0;
      if (!(p >= a && p < b)) dd = (p - b + NL) % NL;
      glow[n] = dd === 0 ? 1 : 0.35 * exp(-dd / L);
      rimA[n] = k <= 5 ? sstep(0.46, 0.54, I) * (1 - 0.65 * sstep(0.7, 1, I)) : 0;
    }
  }

  // the two deepest columns are many thin rows, so each row is softened against its neighbours
  for (let y = 0; y < NL; y++) {
    const n7 = nodeOf(7, y), n6 = nodeOf(6, y >> 1);
    for (let c = 0; c < 3; c++) { rowC[y * 3 + c] = cellC[n7 * 3 + c]; rowB[y * 3 + c] = cellC[n6 * 3 + c]; }
  }

  for (let k = 0; k <= DEPTH; k++) {
    const x0 = cx(k), rc = rowCell[k], ro = rowOn[k];
    for (let y = 0; y < H; y++) {
      if (!ro[y]) continue;
      const j = rc[y], n = nodeOf(k, j);
      let r = cellC[n * 3], g = cellC[n * 3 + 1], b = cellC[n * 3 + 2];
      if (k <= 5) {
        // inside a cell the colour already leans toward the split to come: dark at the top, where the worse half will be
        const s = (y - cTop[n] + 0.5) / (cBot[n] - cTop[n] + 1);
        const Ir = cl(1 - st.z[n] + 0.75 * cellD[n] * (s - 0.5) * 2 * 0.5 * 1, 0, 1);
        ember(pow(Ir, 0.5), hue, tmp, 0);
        r = tmp[0] * cellU[n]; g = tmp[1] * cellU[n]; b = tmp[2] * cellU[n];
      } else if (k === 7) {
        const y0 = max(0, y - 1) * 3, y1 = min(NL - 1, y + 1) * 3, y3 = y * 3;
        r = 0.25 * rowC[y0] + 0.5 * rowC[y3] + 0.25 * rowC[y1];
        g = 0.25 * rowC[y0 + 1] + 0.5 * rowC[y3 + 1] + 0.25 * rowC[y1 + 1];
        b = 0.25 * rowC[y0 + 2] + 0.5 * rowC[y3 + 2] + 0.25 * rowC[y1 + 2];
      } else if (k === 6) {
        const y0 = max(0, y - 1) * 3, y1 = min(NL - 1, y + 1) * 3, y3 = y * 3;
        r = 0.125 * rowB[y0] + 0.75 * rowB[y3] + 0.125 * rowB[y1];
        g = 0.125 * rowB[y0 + 1] + 0.75 * rowB[y3 + 1] + 0.125 * rowB[y1 + 1];
        b = 0.125 * rowB[y0 + 2] + 0.75 * rowB[y3 + 2] + 0.125 * rowB[y1 + 2];
      }
      const gl = glow[n], ra = rimA[n];
      const top = y === cTop[n], bot = y === cBot[n];
      for (let u = 0; u < CW; u++) {
        const o = y * W + x0 + u;
        const edge = u === 0 || u === CW - 1 || top || bot;
        const hv = hazePix(x0 + u + 0.5, y + 0.5), hz = 1 + 0.45 * hv, hl = 0.9 * max(0, hv);
        let rr = r * hz + hc[0] * hl, gg = g * hz + hc[1] * hl, bb = b * hz + hc[2] * hl;
        if (edge && ra > 0) {
          const w = 0.7 * ra;
          rr += (pg[0] - rr) * w; gg += (pg[1] - gg) * w; bb += (pg[2] - bb) * w;
        }
        // the body of a cell on the path takes light, its rim takes the path's colour
        const wa = PATHW[k] * gl;
        rr += pg[0] * wa; gg += pg[1] * wa; bb += pg[2] * wa;
        if (edge && k <= 5) { const w = 0.5 * PATHD[k] * gl; rr += (pg[0] - rr) * w; gg += (pg[1] - gg) * w; bb += (pg[2] - bb) * w; }
        R[o] = rr; G[o] = gg; B[o] = bb;
      }
    }
  }

  // the branches: fixed ones for the first four splits, and the lit half of a split for every child the pointer is in or has just left
  for (let k = 0; k < DEPTH; k++) {
    const g0 = cx(k) + CW;
    for (let j = 0; j < (1 << k); j++) {
      const n = nodeOf(k, j), yp = cMid[n];
      for (let s = 0; s < 2; s++) {
        const c = nodeOf(k + 1, 2 * j + s), yc = cMid[c];
        const gl = glow[c];
        const lo = min(yp, yc), hi = max(yp, yc);
        if (k >= 4) {
          // too close to fork on the panel: the lit child reaches back to its parent as a bar the height of its own cell
          if (gl > 0.02)
            for (let y = cTop[c]; y <= cBot[c]; y++) {
              const o = y * W + g0, w = 0.55 * gl;
              mixPix(o, pg[0], pg[1], pg[2], w); mixPix(o + 1, pg[0], pg[1], pg[2], w);
            }
          continue;
        }
        for (let y = max(0, floor(lo - 2)); y <= min(H - 1, ceil(hi + 2)); y++) {
          const yy = y + 0.5;
          const tickP = clamp1(1.5 - abs(yy - yp)), tickC = clamp1(1.5 - abs(yy - yc));
          const stem = clamp1((hi - lo) / 2 + 0.5 - abs(yy - (lo + hi) / 2));
          const o = y * W + g0;
          if (k <= 3) {
            const base = 0.8;
            mixPix(o, dg[0], dg[1], dg[2], base * max(tickP, hi - lo > 1 ? stem : 0));
            mixPix(o + 1, dg[0], dg[1], dg[2], base * tickC);
          }
          if (gl > 0.02) {
            const w = 0.85 * PATHD[k] * gl;
            mixPix(o, pg[0], pg[1], pg[2], w * max(tickP, hi - lo > 1 ? stem : tickC));
            mixPix(o + 1, pg[0], pg[1], pg[2], w * tickC);
          }
        }
      }
    }
  }

  // the right edge: the leaves that carry data, and what the pointer found at each
  const Lf = 0.5 * L;
  const markGain = 0.38 + 0.3 * Rt;
  const mw = 1.6 + 3.4 * Rt;
  const flFrz = 0.14;
  for (let r = 0; r < NL; r++) {
    const d = (p - (r + 0.5) + NL) % NL;
    const f = exp(-d / Lf);
    const info = st.info[r];
    mkI[r] = st.out[r] === 2 ? 0 : info * markGain * (st.bit[r] ? 1 : 0.7);
    let fl = 0, bd = 0;
    if (st.out[r] === 1) fl = f * (st.bit[r] ? 1 : 0.8) * (0.55 + 0.45 * Rt);
    else if (st.out[r] === 2) bd = (0.32 + 0.68 * f) * (0.7 + 0.3 * sin(13 * t + r * 1.9));
    else fl = f * flFrz;
    flI[r] = fl; bdI[r] = bd;
  }
  for (let r = 0; r < NL; r++) {
    const a = max(0, r - 1), b = min(NL - 1, r + 1);
    mkB[r] = 0.25 * mkI[a] + 0.5 * mkI[r] + 0.25 * mkI[b];
    flB[r] = 0.25 * flI[a] + 0.5 * flI[r] + 0.25 * flI[b];
    bdB[r] = 0.25 * bdI[a] + 0.5 * bdI[r] + 0.25 * bdI[b];
  }
  for (let y = 0; y < H; y++)
    for (let x = SX; x < W; x++) {
      const o = y * W + x;
      const cm = x >= SX + 1 ? clamp1(mw - (x - SX - 1)) : 0;
      const cf = x === SX || x === W - 1 ? 0.6 : 1;
      const ia = mkB[y] * cm + flB[y] * cf;
      const ra = bdB[y] * (x >= SX + 1 && x <= SX + 4 ? 1 : x === SX || x === SX + 5 ? 0.5 : 0.25);
      R[o] += ice[0] * ia + red[0] * ra; G[o] += ice[1] * ia + red[1] * ra; B[o] += ice[2] * ia + red[2] * ra;
    }

  // the pointer itself: a short bar from the leaf column to the edge
  for (let y = max(0, floor(p - 2)); y <= min(H - 1, floor(p + 2)); y++) {
    const w = clamp1(1.5 - abs(y + 0.5 - p - 0.5));
    if (w <= 0) continue;
    for (let x = 55; x < W; x++) {
      const o = y * W + x;
      mixPix(o, pg[0], pg[1], pg[2], 0.7 * w);
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      display.setPixel(x, y, tone(R[o]), tone(G[o]), tone(B[o]));
    }
}

function clamp1(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

// a soft shoulder: values pile up under about 205 and never reach white
function tone(v) {
  if (v <= 0) return 0;
  if (v <= 0.6) return Math.round(255 * v);
  return Math.round(255 * (0.6 + 0.22 * (1 - exp(-(v - 0.6) / 0.22))));
}
