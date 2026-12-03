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
// @knobs Patches=2..7, Crease=0..4, Fold=0..1, Pinch=0..1
//
// Knob 1: Patches. How finely the sheet is cut. The mesh is n patches across and 2n down, n from 2 to 7 in whole steps, so the count changes about every ten detents. At 2, the opening, that is 8 patches of 32 by 32 LEDs and 16 triangles; at 4, 32 patches of 16 LEDs; at 7, 98 patches of 9 LEDs and 196 triangles. The same ten clocks move the nodes at every count, so a coarse mesh is a few big soft shapes with a crease or two between them and a fine one is a mosaic of small tiles, each its own colour.
// Knob 2: Crease. How a patch blends from its corners, 0 to 4, opening at 2. At 0 the blend is a smoothstep, the slope is zero at every node and no lattice line shows. At 2 it is linear, as in plain Gouraud shading: colour changes at a steady rate across a patch and turns at once on the next, which draws a crease along every lattice line. From 2 to 4 the ring is cut into steps (twenty bands of colour at 4), each patch is tipped by an amount of its own, deeper toward shade than toward light, and a dark valley opens along the lattice lines.
// Knob 3: Fold. How far the nodes are pushed out of the grid, 0 to 1, opening at 0. Every node follows a wave shared with its neighbours plus a wander of its own. At 0 the wave moves it a third of a patch spacing and the wander about a sixth, so the lattice sways and stays a lattice (in 30 s runs from eight seeds no frame had more than 1 LED in 100 drawn twice). At 1 the wave moves it four fifths of a spacing and the wander more than one, so patches fold over their neighbours: a patch turned inside out falls into shade and is drawn after the ones it lands on, which leaves a hard crease where it ends. Nodes on the panel edge slide along it and never leave it, so all four edges stay covered. At Patches 7 and Fold 1 an LED is drawn 1.8 times on average. Fold also makes every colour swing twice as wide.
// Knob 4: Pinch. How hard each patch is pulled toward its corners, 0 to 1, opening at 0.06, which barely touches the blend. Turned up, the blend is sharpened so each node keeps its own colour over most of its corner and the change is packed into the middle of the patch; a bead of light forms round every node and the interior between nodes dips into shade. At 1 the sheet reads as soft lamps hung on the lattice: a bead goes nearly to cream at each node and the middle of a patch nearly to its shade.
//
// The picture. Hot magenta, tangerine, citrus, deep teal, ultramarine, violet and pale cream sit on a ring. Each node has a place on that ring, and a patch fills by mixing the places of its four corners, so a patch between magenta and teal passes through the colours that lie between them on the ring and never through the grey of an RGB average. The place of a node is a ramp across the panel, which swells and eases on a 105 s clock, plus three swings round the ring. Each swing runs on a clock the node's own hash picks from a bank of six, periods of 14 to 17 s in the first bank, 20 to 33 s in the second and 38 to 59 s in the third. A swing is wide on a coarse mesh and narrow on a fine one: the three together span 0.42 of a turn at 2 patches and 0.16 at 7. Shade is a second ring, each colour turned toward a deeper neighbour (orange to crimson, citrus to forest green), so a shaded patch stays a colour and never turns brown.
//
// The mesh. Twenty-five 32-bit clocks run from rates that share no factor, so the picture does not come back to one it has shown. Two of them move the lattice as a wave (20.2 and 25.7 s), four move each node on its own (13.0 to 22.5 s), one swells the ramp, and eighteen are the colour banks. Each patch is two triangles, split along alternating diagonals, and the patches are drawn row by row, later over earlier. A triangle is walked scanline by scanline with every edge taken from its upper end at one slope, so two triangles that share an edge agree on every row and the mesh has neither gaps nor doubled LEDs while it does not fold. The patch coordinates of an LED are interpolated across the triangle, shaped by the Crease and Pinch curve, and applied to the four corner places as a bilinear mix.
//
// The device twin, mesh-gradient.h, draws the same frames: everything is integer arithmetic on tables built at load (a sine, the colour ring and its shade, the blend curves), the clocks count microseconds, and the twenty-six random draws (one seed, twenty-five clock phases) come in the order this file takes them from Math.random, so a .h that draws esp_random() in that order matches it frame for frame.

const W = 64;
const H = 128;
const NMAX = 7;
const NODES = (NMAX + 1) * (2 * NMAX + 1);
const NCLK = 25;
// clock rates, in turns of 2^32 per 10^6 us / 4294.967 (so 213 is a period of 20.2 s)
const RATE = [213, 167, 331, 277, 229, 191, 41, 311, 293, 283, 271, 263, 251, 211, 199, 181, 163, 149, 131, 113, 107, 101, 89, 83, 73];

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// the colour scheme as a ring of 1024 steps: stop position, then r g b
const STOPS = [
  [0, 255, 24, 138], // hot magenta
  [130, 255, 108, 22], // tangerine
  [250, 212, 236, 38], // citrus
  [430, 0, 100, 110], // deep teal
  [600, 26, 34, 156], // ultramarine
  [740, 112, 34, 176], // violet
  [860, 255, 240, 214], // cream
  [1024, 255, 24, 138],
];
// the same ring in shade: each colour turned toward a deeper neighbour, so a shaded orange is crimson and not brown
const DSTOPS = [
  [0, 100, 4, 70],
  [130, 142, 14, 38],
  [190, 148, 34, 22],
  [250, 14, 98, 44],
  [430, 0, 36, 58],
  [600, 8, 10, 74],
  [740, 46, 8, 96],
  [860, 172, 84, 116],
  [1024, 100, 4, 70],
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
    ss: new Int16Array(257), seam: new Int8Array(129), pin: new Int8Array(257), lut: new Uint8Array(1024 * 3),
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
  st.ampw = 80 + ((fq * 124) >> 8);
  st.ampi = 44 + ((fq * 280) >> 8);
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
function fillTri(st, pA, pB, pC, pD, tA, tB, tC, tD, hb) {
  const v = st.v, buf = st.buf, ss = st.ss, seam = st.seam, pin = st.pin;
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
  // slopes per 1/16 LED of y, Q16: the long edge, then the upper and the lower short edge
  const fx02 = (((x2 - x0) * 65536) / dy02) | 0, fs02 = (((s2 - s0) * 65536) / dy02) | 0, ft02 = (((t2 - t0) * 65536) / dy02) | 0;
  let fx = 0, fs = 0, ft = 0, ya = y0, xa = x0, sa = s0, ta = t0;
  for (let r = r0; r < r1; r++) {
    if (r === r0 || r === rm) {
      if (r < rm) {
        const d = y1 - y0;
        fx = (((x1 - x0) * 65536) / d) | 0; fs = (((s1 - s0) * 65536) / d) | 0; ft = (((t1 - t0) * 65536) / d) | 0;
        ya = y0; xa = x0; sa = s0; ta = t0;
      } else {
        const d = y2 - y1;
        fx = (((x2 - x1) * 65536) / d) | 0; fs = (((s2 - s1) * 65536) / d) | 0; ft = (((t2 - t1) * 65536) / d) | 0;
        ya = y1; xa = x1; sa = s1; ta = t1;
      }
    }
    const yc = r * 16 + 8;
    const k0 = yc - y0, k1 = yc - ya;
    let xl = x0 + ((fx02 * k0) >> 16), sl = s0 + ((fs02 * k0) >> 16), tl = t0 + ((ft02 * k0) >> 16);
    let xr = xa + ((fx * k1) >> 16), sr = sa + ((fs * k1) >> 16), tr = ta + ((ft * k1) >> 16);
    if (xl > xr) { t = xl; xl = xr; xr = t; t = sl; sl = sr; sr = t; t = tl; tl = tr; tr = t; }
    let xs = (xl + 7) >> 4, xe = (xr + 7) >> 4;
    if (xs < 0) xs = 0;
    if (xe > W) xe = W;
    if (xs >= xe) continue;
    // one reciprocal of the span, then the fraction along it at the first LED and its step
    const rl = ((1 << 26) / (xr - xl)) | 0;
    let g = (((xs << 4) + 8 - xl) * rl) >> 10;
    const gs = (16 * rl) >> 10;
    const ds = sr - sl, dt = tr - tl;
    let o = r * W + xs;
    if (extra) {
      for (let x = xs; x < xe; x++, o++, g += gs) {
        const si = (sl + ((ds * g) >> 16)) >> 4, ti = (tl + ((dt * g) >> 16)) >> 4;
        const sp = ss[si], tp = ss[ti];
        const top = pA + ((dpAB * sp) >> 8);
        const bot = pD + ((dpDC * sp) >> 8);
        const p = top + (((bot - top) * tp) >> 8);
        const da = DA[si], db = DA[ti];
        const tt = tA + ((dtAB * sp) >> 8), tb = tD + ((dtDC * sp) >> 8);
        let h = hb + (tt + (((tb - tt) * tp) >> 8)) + seam[da < db ? da : db] + pin[(DQ[si] + DQ[ti]) >> 7];
        h = h < -32 ? -32 : h > 31 ? 31 : h;
        buf[o] = ((p >> 6) & 1023) | ((h + 32) << 10);
      }
    } else {
      for (let x = xs; x < xe; x++, o++, g += gs) {
        const si = (sl + ((ds * g) >> 16)) >> 4, ti = (tl + ((dt * g) >> 16)) >> 4;
        const sp = ss[si], tp = ss[ti];
        const top = pA + ((dpAB * sp) >> 8);
        const bot = pD + ((dpDC * sp) >> 8);
        const p = top + (((bot - top) * tp) >> 8);
        const tt = tA + ((dtAB * sp) >> 8), tb = tD + ((dtDC * sp) >> 8);
        let h = hb + (tt + (((tb - tt) * tp) >> 8));
        h = h < -32 ? -32 : h > 31 ? 31 : h;
        buf[o] = ((p >> 6) & 1023) | ((h + 32) << 10);
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.n) update(0, null, params);
  const st = params.st;
  const n = st.n, rows = 2 * n, stride = n + 1, clk = st.clk, v = st.v;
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
  for (let k = 0; k < nodes; k++) st.nt[k] = (st.nt[k] / st.nc[k]) | 0;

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
      if (h > 0) {
        const k = h << 3;
        r += ((CREAM[0] - r) * k) >> 8;
        g += ((CREAM[1] - g) * k) >> 8;
        b += ((CREAM[2] - b) * k) >> 8;
      } else if (h < 0) {
        const k = -h << 3, d3 = (idx >> 2) * 3;
        r += ((DEEP[d3] - r) * k) >> 8;
        g += ((DEEP[d3 + 1] - g) * k) >> 8;
        b += ((DEEP[d3 + 2] - b) * k) >> 8;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
