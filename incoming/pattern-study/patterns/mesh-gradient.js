// ===== Patternflow pattern =====
// Title:   Mesh Gradient
// Family:  gradientmesh
// Idea:    A lattice of colour nodes drifts on clocks that do not divide one another, each patch of four nodes is drawn as two Gouraud triangles in a fixed order, and where the warped lattice folds over itself the later patch covers the earlier one along a crease.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Coons patch (Steven Coons, 1967) and Gouraud shading (Henri Gouraud, 1971) as in gradient meshes, years from memory; the drawing original, pattern round 332
// Round:   332
// ===============================
// @matrix 64x128
// @knobs Patches=2..6, Crease=0..4, Fold=0..1, Pinch=0..1
//
// Knob 1: Patches. How finely the sheet is cut, 2 to 6 in whole steps, so the count changes about every twelve detents. The mesh is n patches across and 2n down at 2, 3 and 4, then 9 down at 5 and 10 at 6, which holds a frame near ten milliseconds on the board. At 2, the opening, that is 8 patches of 32 by 32 LEDs and 16 triangles; at 4, 32 patches of 16 LEDs; at 6, 60 patches of about 11 by 13 LEDs and 120 triangles. The same clocks move the nodes at every count, so a coarse mesh is a few big soft shapes with a crease or two between them and a fine one is a mosaic of small tiles, each its own colour.
// Knob 2: Crease. How a patch blends from its corners, 0 to 4, opening at 2. At 0 the blend is a smoothstep, the slope is zero at every node and no lattice line shows. At 2 it is linear, as in plain Gouraud shading: colour changes at a steady rate across a patch and turns at once on the next, which draws a crease along every lattice line. From 2 to 4 the ring is cut into steps (twenty bands of colour at 4), each patch is tipped by an amount of its own, deeper toward shade than toward light, and a dark valley opens along the lattice lines.
// Knob 3: Fold. How far the nodes are pushed out of the grid, 0 to 1, opening at 0. Every node follows a wave shared with its neighbours plus a wander of its own. At 0 the wave moves it a third of a patch spacing and the wander about a sixth, so the lattice sways and stays a lattice (in 30 s runs from eight seeds no frame had more than 1 LED in 100 drawn twice). At 1 and 2 patches the wave moves it four fifths of a spacing and the wander more than one, so patches fold over their neighbours: a patch turned inside out falls into shade and is drawn after the ones it lands on, which leaves a hard crease where it ends. The reach narrows as the mesh gets finer, to 0.58 and 0.79 of a spacing at 6 patches, so a fine mesh folds less and costs less. With Fold at 1 an LED is drawn 1.3 times on average at 2 patches, 1.5 at 3, which is the most, and 1.15 at 6. Nodes on the panel edge slide along it and never leave it, so all four edges stay covered. Fold also makes every colour swing twice as wide.
// Knob 4: Pinch. How hard each patch is pulled toward its corners, 0 to 1, opening at 0.06, which barely touches the blend. Turned up, the blend is sharpened so each node keeps its own colour over most of its corner and the change is packed into the middle of the patch; a bead of light forms round every node and the interior between nodes dips into shade. At 1 the sheet reads as soft lamps hung on the lattice: a bead goes nearly to cream at each node and the middle of a patch nearly to its shade.
//
// The picture. Ultramarine, violet, hot magenta, coral, pale cream, lavender and a deep teal sit on a ring, one run from cool to warm and back, and none of it passes through green or yellow. Each node has a place on that ring, and a patch fills by mixing the places of its four corners, so a patch between magenta and teal passes through the colours that lie between them on the ring and never through the grey of an RGB average. The place of a node is a ramp across the panel, which swells and eases on a 105 s clock, plus three swings round the ring. Each swing runs on a clock the node's own hash picks from a bank of six, periods of 14 to 17 s in the first bank, 20 to 33 s in the second and 38 to 59 s in the third. A swing is wide on a coarse mesh and narrow on a fine one: the three together can carry a node 0.42 of a turn either way at 2 patches and 0.22 at 6. Light and shade are a second signal. A patch squeezed below its rest area falls into shade and one stretched catches the light, each node takes the mean of the patches around it, and a node swings a little between the two on one of the first bank's clocks, so the sheet drapes like silk. Light goes toward pale cream. Shade is a second ring, each colour turned toward a deeper neighbour (coral to crimson, magenta to wine), so a shaded patch stays a colour and never turns brown.
//
// The mesh. Twenty-five 32-bit clocks run from rates that share no factor, so the picture does not come back to one it has shown. Two of them move the lattice as a wave (20.2 and 25.7 s), four move each node on its own (13.0 to 22.5 s), one swells the ramp, and eighteen are the colour banks. Each patch is two triangles, split along alternating diagonals, and the patches are drawn row by row, later over earlier. A triangle is walked scanline by scanline with every edge taken from its upper end at one slope, so two triangles that share an edge agree on every row and the mesh has neither gaps nor doubled LEDs while it does not fold. The patch coordinates of an LED are interpolated across the triangle, shaped by the Crease and Pinch curve, and applied to the four corner places as a bilinear mix. That is worked out once for each pair of LEDs across, at the middle of the pair, and written to both.
//
// The device twin, mesh-gradient.h, draws the same frames: everything is integer arithmetic on tables built at load (a sine, the colour ring and its shade, the blend curves, the reciprocals the slopes use), the clocks count microseconds, and the twenty-six random draws (one seed, twenty-five clock phases) come in the order this file takes them from Math.random, so a .h that draws esp_random() in that order matches it frame for frame.

const W = 64;
const H = 128;
const NMAX = 6;
const NODES = (NMAX + 1) * (2 * NMAX + 1);
const NCLK = 25;
// clock rates, in turns of 2^32 per 10^6 us / 4294.967 (so 213 is a period of 20.2 s)
const RATE = [213, 167, 331, 277, 229, 191, 41, 311, 293, 283, 271, 263, 251, 211, 199, 181, 163, 149, 131, 113, 107, 101, 89, 83, 73];

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// the colour scheme as a ring of 1024 steps: stop position, then r g b
const STOPS = [
  [0, 20, 28, 140], // ultramarine
  [140, 104, 32, 172], // violet
  [290, 240, 24, 136], // hot magenta
  [420, 255, 100, 64], // coral
  [540, 255, 238, 212], // pale cream
  [660, 196, 184, 250], // lavender
  [800, 0, 92, 116], // deep teal
  [1024, 20, 28, 140],
];
// the same ring in shade: each colour turned toward a deeper neighbour, so a shaded coral is crimson and never brown
const DSTOPS = [
  [0, 6, 8, 70],
  [140, 48, 8, 86],
  [290, 96, 4, 58],
  [420, 120, 10, 36],
  [540, 140, 60, 96],
  [660, 60, 50, 128],
  [800, 0, 28, 54],
  [1024, 6, 8, 70],
];
// a ring from its stops, size steps round
function ring(stops, size, out) {
  const scale = 1024 / size;
  let k = 0;
  for (let i = 0; i < size; i++) {
    const at = i * scale;
    while (at >= stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const t = (((at - a[0]) * 256) / (b[0] - a[0])) | 0;
    const e = (t * t * (768 - 2 * t)) >> 16;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * e) >> 8);
  }
}
const RAMP = new Uint8Array(1024 * 3);
const DEEP = new Uint8Array(256 * 3);
ring(STOPS, 1024, RAMP);
ring(DSTOPS, 256, DEEP);
const CREAM = [255, 240, 214];

// 2^22 over a length of 1..255 steps, for the divisions that run per triangle and per row
const RCP = new Int32Array(256);
for (let k = 1; k < 256; k++) RCP[k] = ((1 << 22) / k) | 0;
// distance to the nearest edge of a patch (0..128) for each of 257 steps across it, and the square root table for the corner distance
const DA = new Uint8Array(257);
const DQ = new Uint16Array(257);
const ROOT = new Uint8Array(257);
for (let k = 0; k <= 256; k++) {
  DA[k] = k < 128 ? k : 256 - k;
  DQ[k] = DA[k] * DA[k];
  let r = 0;
  while ((r + 1) * (r + 1) <= k * 128) r++;
  ROOT[k] = r;
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, extra: false, n: 0, cq: -1, pq: -1, ampw: 0, ampi: 0, tk: 0, fq: 0, facet: 0,
    clk: new Uint32Array(NCLK), seed: 0,
    ss: new Int16Array(257), seam: new Int8Array(129), sd: new Int8Array(257), pin: new Int8Array(257), lut: new Uint8Array(1024 * 3),
    buf: new Uint16Array(W * H),
    nx: new Int32Array(NODES), ny: new Int32Array(NODES), np: new Int32Array(NODES), nt: new Int32Array(NODES), nc: new Int32Array(NODES),
    v: new Int32Array(12),
    colX: new Int32Array(NMAX + 1), colWx: new Int32Array(NMAX + 1), colWy: new Int32Array(NMAX + 1), colU: new Int32Array(NMAX + 1),
    rowY: new Int32Array(2 * NMAX + 1), rowWx: new Int32Array(2 * NMAX + 1), rowWy: new Int32Array(2 * NMAX + 1), rowV: new Int32Array(2 * NMAX + 1),
  };
}

function hash32(seed, a, b, k) {
  let h = (seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b) ^ Math.imul(k, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// the tables that depend on the knobs: the shape of the blend across a patch, the colour ring with its bands, the crease and the beads
function tables(st) {
  const n = st.n, cq = st.cq, pq = st.pq;
  // blend: Hermite at 0, linear from cq = 512; pinch steepens it toward the corners
  const q = cq >= 512 ? 0 : 1024 - cq * 2;
  for (let k = 0; k <= 256; k++) {
    const sm = (k * k * (768 - 2 * k)) >> 16;
    let b = k + (((sm - k) * q) >> 10);
    const s2 = (b * b * (768 - 2 * b)) >> 16;
    const s3 = (s2 * s2 * (768 - 2 * s2)) >> 16;
    b += (((s3 - b) * pq) >> 8);
    st.ss[k] = b;
  }
  // bands: from 512 the ring is cut into 20 steps, hard at 1024
  const w = cq <= 512 ? 0 : ((cq - 512) * 256) >> 9;
  for (let i = 0; i < 1024; i++) {
    const post = (((i + 25) / 51) | 0) * 51;
    const j = (i + (((post - i) * w) >> 8)) & 1023;
    st.lut[i * 3] = RAMP[j * 3];
    st.lut[i * 3 + 1] = RAMP[j * 3 + 1];
    st.lut[i * 3 + 2] = RAMP[j * 3 + 2];
  }
  // crease: facets that catch the light or fall in shade, and a shaded valley along the lattice
  st.facet = (31 * cq * cq) >> 20;
  const ew = Math.min(64, Math.max(10, n * 12));
  const sa = cq <= 512 ? 0 : ((cq - 512) * 31) >> 9;
  for (let e = 0; e <= 128; e++) {
    const f = e >= ew ? 0 : (((ew - e) * 256) / ew) | 0;
    st.seam[e] = -(((f * f) >> 8) * sa >> 8);
  }
  // the seam seen from a step across the patch; the nearer of the two sides to an edge is the lower of the two
  for (let k = 0; k <= 256; k++) st.sd[k] = st.seam[DA[k]];
  // pinch: each node a soft dome of light, the patch between falling into shade
  const ba = pq > 16 ? (30 * pq) >> 8 : 0, da = pq > 16 ? (32 * pq) >> 8 : 0;
  for (let i = 0; i <= 256; i++) {
    const d = ROOT[i];
    const f = d >= 110 ? 0 : (((110 - d) * 256) / 110) | 0;
    let u = ((d - 40) * 256 / 130) | 0;
    u = u < 0 ? 0 : u > 256 ? 256 : u;
    const sm = (u * u * (768 - 2 * u)) >> 16;
    st.pin[i] = ((((f * f) >> 8) * ba) >> 8) - ((sm * da) >> 8);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.ready) {
    st.seed = rnd32();
    for (let i = 0; i < NCLK; i++) st.clk[i] = rnd32();
    st.ready = true;
  }
  const kv = (input && input.knobValues) || [2, 2, 0, 0.06];
  let n = Math.floor(kv[0] + 0.5);
  n = n < 2 ? 2 : n > NMAX ? NMAX : n;
  const c = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const f = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const p = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const cq = Math.floor(c * 256);
  const pq = Math.floor(p * 256);
  const fq = Math.floor(f * 256);
  st.fq = fq;
  // Fold reaches less as the mesh gets finer, so the overlap stays bounded: the full reach at 2 patches, 0.56 of it at 6
  const ft = 256 - 28 * (n - 2);
  st.ampw = 80 + ((fq * 124 * ft) >> 16);
  st.ampi = 44 + ((fq * 280 * ft) >> 16);
  st.tk = 40 + ((fq * 330) >> 8) + ((cq * 40) >> 10);
  if (n !== st.n || cq !== st.cq || pq !== st.pq) {
    st.n = n;
    st.cq = cq;
    st.pq = pq;
    st.extra = cq > 512 || pq > 16;
    tables(st);
  }
  const us = Math.round(dt * 1e6);
  for (let i = 0; i < NCLK; i++) st.clk[i] = (st.clk[i] + Math.imul(us, RATE[i])) >>> 0;
}

// one Gouraud triangle: three vertices (x, y in 1/16 LED; s, t the patch coordinates in Q12) filled into the index buffer.
// Each edge is walked from its upper end with one slope, so two triangles that share an edge agree on every row where it runs
// a slope per 1/16 LED of y in Q16: the table where the step is 2 to 15 LEDs tall, a division elsewhere
const slope = (dv, d) => (d >= 32 && d < 256 ? (dv * RCP[d]) >> 6 : ((dv * 65536) / d) | 0);

function fillTri(st, pA, pB, pC, pD, tA, tB, tC, tD, hb) {
  const v = st.v, buf = st.buf, ss = st.ss, sd = st.sd, pin = st.pin;
  let t;
  if (v[1] > v[5]) { for (let k = 0; k < 4; k++) { t = v[k]; v[k] = v[4 + k]; v[4 + k] = t; } }
  if (v[5] > v[9]) { for (let k = 0; k < 4; k++) { t = v[4 + k]; v[4 + k] = v[8 + k]; v[8 + k] = t; } }
  if (v[1] > v[5]) { for (let k = 0; k < 4; k++) { t = v[k]; v[k] = v[4 + k]; v[4 + k] = t; } }
  const x0 = v[0], y0 = v[1], s0 = v[2], t0 = v[3];
  const x1 = v[4], y1 = v[5], s1 = v[6], t1 = v[7];
  const x2 = v[8], y2 = v[9], s2 = v[10], t2 = v[11];
  const dy02 = y2 - y0;
  if (dy02 <= 0) return;
  let r0 = (y0 + 7) >> 4, r1 = (y2 + 7) >> 4;
  if (r0 < 0) r0 = 0;
  if (r1 > H) r1 = H;
  if (r0 >= r1) return;
  const lo = Math.min(x0, x1, x2), hi = Math.max(x0, x1, x2);
  if (((hi + 7) >> 4) <= 0 || (lo + 7) >> 4 >= W) return;
  let rm = (y1 + 7) >> 4;
  rm = rm < r0 ? r0 : rm > r1 ? r1 : rm;
  const extra = st.extra;
  const dpAB = pB - pA, dpDC = pC - pD, dtAB = tB - tA, dtDC = tC - tD;
  // slopes per 1/16 LED of y, Q16: the long edge, then the upper and the lower short edge.
  // The offsets along them are carried from row to row as sums, each equal to the product that row would take
  const fx02 = slope(x2 - x0, dy02), fs02 = slope(s2 - s0, dy02), ft02 = slope(t2 - t0, dy02);
  const kk = r0 * 16 + 8 - y0;
  let lx = fx02 * kk, ls = fs02 * kk, lt = ft02 * kk;
  const lxs = fx02 * 16, lss = fs02 * 16, lts = ft02 * 16;
  for (let seg = 0; seg < 2; seg++) {
    const rs = seg ? rm : r0, re = seg ? r1 : rm;
    if (rs >= re) continue;
    const ya = seg ? y1 : y0, xa = seg ? x1 : x0, sa = seg ? s1 : s0, ta = seg ? t1 : t0;
    const d = (seg ? y2 : y1) - ya;
    const fx = slope((seg ? x2 : x1) - xa, d), fs = slope((seg ? s2 : s1) - sa, d), ft = slope((seg ? t2 : t1) - ta, d);
    const k1 = rs * 16 + 8 - ya;
    let mx = fx * k1, ms = fs * k1, mt = ft * k1;
    const mxs = fx * 16, mss = fs * 16, mts = ft * 16;
    for (let r = rs; r < re; r++, lx += lxs, ls += lss, lt += lts, mx += mxs, ms += mss, mt += mts) {
      let xl = x0 + (lx >> 16), sl = s0 + (ls >> 16), tl = t0 + (lt >> 16);
      let xr = xa + (mx >> 16), sr = sa + (ms >> 16), tr = ta + (mt >> 16);
      if (xl > xr) { t = xl; xl = xr; xr = t; t = sl; sl = sr; sr = t; t = tl; tl = tr; tr = t; }
      let xs = (xl + 7) >> 4, xe = (xr + 7) >> 4;
      if (xs < 0) xs = 0;
      if (xe > W) xe = W;
      if (xs >= xe) continue;
      // one reciprocal of the span, then the fraction along it at the middle of the first pair of LEDs and its step
      const len = xr - xl;
      const rl = len < 256 ? RCP[len] << 4 : ((1 << 26) / len) | 0;
      let gp = ((((xs & ~1) << 4) + 16 - xl) * rl) >> 10;
      const gs2 = (32 * rl) >> 10;
      const ds = sr - sl, dt = tr - tl;
      const row = r * W;
      // the shading is worked out once for each pair of LEDs, at its middle, and written to both; the span's own ends stay exact
      if (extra) {
        for (let x = xs & ~1; x < xe; x += 2, gp += gs2) {
          const gg = gp < 0 ? 0 : gp > 65536 ? 65536 : gp;
          const si = (sl + ((ds * gg) >> 16)) >> 4, ti = (tl + ((dt * gg) >> 16)) >> 4;
          const sp = ss[si], tp = ss[ti];
          const top = pA + ((dpAB * sp) >> 8);
          const bot = pD + ((dpDC * sp) >> 8);
          const p = top + (((bot - top) * tp) >> 8);
          const e0 = sd[si], e1 = sd[ti];
          const tt = tA + ((dtAB * sp) >> 8), tb = tD + ((dtDC * sp) >> 8);
          let h = hb + (tt + (((tb - tt) * tp) >> 8)) + (e0 < e1 ? e0 : e1) + pin[(DQ[si] + DQ[ti]) >> 7];
          h = h < -32 ? -32 : h > 31 ? 31 : h;
          const e = ((p >> 6) & 1023) | ((h + 32) << 10);
          if (x >= xs) buf[row + x] = e;
          if (x + 1 < xe) buf[row + x + 1] = e;
        }
      } else {
        for (let x = xs & ~1; x < xe; x += 2, gp += gs2) {
          const gg = gp < 0 ? 0 : gp > 65536 ? 65536 : gp;
          const si = (sl + ((ds * gg) >> 16)) >> 4, ti = (tl + ((dt * gg) >> 16)) >> 4;
          const sp = ss[si], tp = ss[ti];
          const top = pA + ((dpAB * sp) >> 8);
          const bot = pD + ((dpDC * sp) >> 8);
          const p = top + (((bot - top) * tp) >> 8);
          const tt = tA + ((dtAB * sp) >> 8), tb = tD + ((dtDC * sp) >> 8);
          let h = hb + (tt + (((tb - tt) * tp) >> 8));
          h = h < -32 ? -32 : h > 31 ? 31 : h;
          const e = ((p >> 6) & 1023) | ((h + 32) << 10);
          if (x >= xs) buf[row + x] = e;
          if (x + 1 < xe) buf[row + x + 1] = e;
        }
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  const n = st.n, rows = 2 * n - (n > 4 ? n - 4 : 0), stride = n + 1, clk = st.clk, v = st.v;
  const sp = (1024 / n) | 0;
  const ampw = (sp * st.ampw) >> 8, ampi = (sp * st.ampi) >> 8;

  // the nodes: position (1/16 LED) and colour phase (Q16 turns of the ring)
  const FA = 11000 + ((4500 * SIN[clk[6] >>> 22]) >> 14);
  const FB = 20000 + ((7500 * SIN[(clk[6] * 3 + 0x40000000) >>> 22]) >> 14);
  const gd = 256 + st.fq;
  const a1 = ((10000 - 1000 * n) * gd) >> 8, a2 = ((11500 - 1100 * n) * gd) >> 8, a3 = ((13000 - 1300 * n) * gd) >> 8;
  // what depends on the column alone, or the row alone, is divided once
  const colX = st.colX, colWx = st.colWx, colWy = st.colWy, colU = st.colU;
  const rowY = st.rowY, rowWx = st.rowWx, rowWy = st.rowWy, rowV = st.rowV;
  for (let i = 0; i <= n; i++) {
    colX[i] = -16 + ((i * 1056 / n) | 0);
    colWx[i] = (i * 1500 / n) | 0;
    colWy[i] = (i * 500 / n) | 0;
    colU[i] = (((((i << 14) / n) | 0) * FA) >> 14);
  }
  for (let j = 0; j <= rows; j++) {
    rowY[j] = -16 + ((j * 2080 / rows) | 0);
    rowWx[j] = (j * 700 / rows) | 0;
    rowWy[j] = (j * 1700 / rows) | 0;
    rowV[j] = (((((j << 14) / rows) | 0) * FB) >> 14);
  }
  const c0 = clk[0] >>> 22, c1 = clk[1] >>> 22;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= n; i++) {
      const k = j * stride + i;
      const hx = hash32(st.seed, i, j, 1), hy = hash32(st.seed, i, j, 2);
      const h1 = hash32(st.seed, i, j, 3), h2 = hash32(st.seed, i, j, 4), h3 = hash32(st.seed, i, j, 6);
      let dx = 0, dy = 0;
      if (i > 0 && i < n) {
        const wx = SIN[(c0 + colWx[i] + rowWx[j]) & 1023];
        const ix = SIN[(clk[2 + (hx & 3)] + hx) >>> 22];
        dx = (((wx * ampw) >> 14) + ((ix * ampi) >> 14));
      }
      if (j > 0 && j < rows) {
        const wy = SIN[(c1 + colWy[i] + rowWy[j]) & 1023];
        const iy = SIN[(clk[2 + (hy & 3)] + (hy >>> 8)) >>> 22];
        dy = (((wy * ampw) >> 14) + ((iy * ampi) >> 14));
      }
      st.nx[k] = colX[i] + dx;
      st.ny[k] = rowY[j] + dy;
      st.np[k] = colU[i] + rowV[j] + ((a1 * SIN[(clk[7 + (h1 % 6)] + h1) >>> 22]) >> 14) + ((a2 * SIN[(clk[13 + (h2 % 6)] + h2) >>> 22]) >> 14) + ((a3 * SIN[(clk[19 + (h3 % 6)] + h3) >>> 22]) >> 14);
    }
  }

  // the shading: a patch squeezed below its rest area falls into shade, one stretched catches the light, and each node takes the mean of its patches
  const nodes = stride * (rows + 1);
  for (let k = 0; k < nodes; k++) { st.nt[k] = 0; st.nc[k] = 0; }
  const unit = (2 * ((1056 / n) | 0) * ((2080 / rows) | 0)) >> 8;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * stride + i, b = a + 1, d = a + stride, c = d + 1;
      const area2 = (st.nx[c] - st.nx[a]) * (st.ny[d] - st.ny[b]) - (st.nx[d] - st.nx[b]) * (st.ny[c] - st.ny[a]);
      let tn = (((((area2 / unit) | 0) - 256) * st.tk) >> 8);
      tn = tn < -31 ? -31 : tn > 31 ? 31 : tn;
      if (tn > 0) tn = (tn * 5) >> 3;
      st.nt[a] += tn; st.nt[b] += tn; st.nt[c] += tn; st.nt[d] += tn;
      st.nc[a]++; st.nc[b]++; st.nc[c]++; st.nc[d]++;
    }
  }
  // each node also swings between light and shade on a clock of its own, which drapes the sheet like silk
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= n; i++) {
      const k = j * stride + i;
      const h4 = hash32(st.seed, i, j, 8);
      let sw = (20 * SIN[(clk[7 + (h4 % 6)] + h4) >>> 22]) >> 14;
      if (sw > 0) sw = (sw * 5) >> 3;
      st.nt[k] = ((st.nt[k] / st.nc[k]) | 0) + sw;
    }
  }

  st.buf.fill(0);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * stride + i, b = a + 1, d = a + stride, c = d + 1;
      const pa = st.np[a], pb = st.np[b], pc = st.np[c], pd = st.np[d];
      const ta = st.nt[a], tb = st.nt[b], tc = st.nt[c], td = st.nt[d];
      let facet = (((hash32(st.seed, i, j, 5) & 63) - 38) * st.facet) >> 5;
      if (facet > 0) facet = (facet * 5) >> 3;
      // two triangles, the diagonal alternating from patch to patch
      for (let half = 0; half < 2; half++) {
        let q0, q1, q2, s0, t0, s1, t1, s2, t2;
        if (((i + j) & 1) === 0) {
          if (half === 0) { q0 = a; q1 = b; q2 = c; s0 = 0; t0 = 0; s1 = 4096; t1 = 0; s2 = 4096; t2 = 4096; }
          else { q0 = a; q1 = c; q2 = d; s0 = 0; t0 = 0; s1 = 4096; t1 = 4096; s2 = 0; t2 = 4096; }
        } else if (half === 0) { q0 = b; q1 = c; q2 = d; s0 = 4096; t0 = 0; s1 = 4096; t1 = 4096; s2 = 0; t2 = 4096; }
        else { q0 = b; q1 = d; q2 = a; s0 = 4096; t0 = 0; s1 = 0; t1 = 4096; s2 = 0; t2 = 0; }
        v[0] = st.nx[q0]; v[1] = st.ny[q0]; v[2] = s0; v[3] = t0;
        v[4] = st.nx[q1]; v[5] = st.ny[q1]; v[6] = s1; v[7] = t1;
        v[8] = st.nx[q2]; v[9] = st.ny[q2]; v[10] = s2; v[11] = t2;
        const area = (v[4] - v[0]) * (v[9] - v[1]) - (v[8] - v[0]) * (v[5] - v[1]);
        fillTri(st, pa, pb, pc, pd, ta, tb, tc, td, (area < 0 ? -31 : 0) + facet);
      }
    }
  }

  const buf = st.buf, lut = st.lut;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const e = buf[y * W + x];
      const idx = e & 1023, i3 = idx * 3, h = (e >> 10) - 32;
      let r = lut[i3], g = lut[i3 + 1], b = lut[i3 + 2];
      // toward cream above zero, toward the shade below it; at zero k is 0 and the colour stays
      const tg = h > 0 ? CREAM : DEEP, o = h > 0 ? 0 : (idx >> 2) * 3, k = (h < 0 ? -h : h) << 3;
      r += ((tg[o] - r) * k) >> 8;
      g += ((tg[o + 1] - g) * k) >> 8;
      b += ((tg[o + 2] - b) * k) >> 8;
      display.setPixel(x, y, r, g, b);
    }
  }
}
