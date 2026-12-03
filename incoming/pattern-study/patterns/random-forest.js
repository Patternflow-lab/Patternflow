// ===== Patternflow pattern =====
// Title:   Random Forest
// Family:  randomforest
// Idea:    Forty decision trees keep learning a drifting dataset of three coloured classes of points and the panel is the plane they classify, each LED coloured by the share of trees that vote for each class, so one tree paints a few hard rectangles and a whole forest averages them into soft, jittery territories with dim contested borders.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Random forests, Leo Breiman, 2001, and the CART tree they are made of, Breiman, Friedman, Olshen and Stone, 1984, both from memory; the integer training, the wipes between trees and the drawing are original, pattern round 331
// Round:   331
// ===============================
// @matrix 64x128
// @knobs Dataset=1..4, Depth=1..10, Trees=1..40, Flips=0..0.3
//
// Knob 1: Dataset. What the 120 points are: 1 three round blobs, 2 two interleaved crescents and a blob, 3 a spiral of three arms, 4 a checkerboard of six cells holding the three classes twice each. Between the whole numbers the points glide from one layout to the next on a smooth ease, and the forest learns the new data as they go. Opens at 1.
// Knob 2: Depth. How many cuts deep a tree may go, 1 to 10, rounded to a whole number. At 1 a tree is one cut and two rectangles; at 2, the opening, four; at 10 it runs until its leaves are pure and grows small islands round single points. Cutting a tree off at Depth costs no retraining, so the knob answers at once.
// Knob 3: Trees. How many trees vote, 1 to 40, opening at 1 (one tree and a few hard rectangles). A fraction weights the last tree, so 10.5 is ten trees and half of an eleventh. From about 10 up the borders soften into overlapping territories and go dim where the trees disagree.
// Knob 4: Flips. The share of points whose label has been moved to another class, 0 to 0.3, opening at 0.06 (7 of the 120). The same points flip every time and each is drawn in its false colour. Shallow trees pass them by; deep trees cut islands round them, and at 0.3 (36 points) a deep forest is a patchwork.
//
// The points. 120 of them, 40 to each class (amber, cyan, pink), kept in 1/256 LED. Each layout moves on paths of its own: the blob centres, the crescent angle, the spiral twist and turn, and the size of the checker cells each follow two sines of 17 to 52 s that do not divide one another, and every point has two slow jitters of 9 to 30 s, 2.4 LED wide. The data is not in the same place twice. The class hues wander 22, 30 and 19 degrees round the wheel on their own clocks.
//
// The forest. Forty slots hold one CART tree each, grown on a bootstrap of 120 draws from the points. At a node the tree tries x or y, and both 7 times in 10, sorts the points on it, scores every cut by Gini impurity and cuts between two points at 0.4 to 0.6 of their gap, keeping at least 2 draws and 3 LED on each side. A leaf keeps the squared share of each class, so a leaf of 70 percent amber and 30 percent cyan votes 84 percent amber. A slot is renewed oldest first, every 3 s when one tree votes and every 5 s when forty do, so a full forest changes one tree every 0.125 s, and all at once (6 a frame) when Dataset or Flips moves. A renewed tree is wiped over the old one from a random side in 0.3 s; a cross-fade would pass every changed LED through a dark split vote.
//
// The picture. Each LED adds up the leaf shares of the trees that cover it. Its colour is the class colours mixed by the 4th power of the shares, so the leading class keeps its own colour until the vote is close. Its brightness follows the lead of the first class over the second, from 0.22 when the vote is split to 1 when it is clear, and an LED where the winning class changes from its left or upper neighbour is darkened to 0.3. The points go on last, 3 LED discs in their label's colour with a pale rim at 50 percent, the rims first so that touching discs stay whole. The classes carry levels of 1.0, 0.7 and 0.86 of full, because the study's shape measure reads the brightest channel and would not see one class swapped for another at equal level.
//
// Twin. random-forest.h draws the same frames: over 30 s at five knob settings all but 3 in 10000 colour values agree. Positions are whole numbers, angles are 16 bit turns, sines come from one 1024 step table, and the Gini of a cut is compared as a fraction in whole numbers, so the tree is the same tree in any arithmetic. The random draws (Math.random() here, esp_random() there, 32 bits each) come in the same order: 2 indices to a draw for the bootstrap, one draw a node for the leaf tilt, the feature order and the one-or-both choice, one more for the place of a cut, one for a wipe's side, and one a tree at the opening for its age.

const W = 64, H = 128, N = W * H;
const NPC = 40, NP = 120, NT = 40, MAXD = 10, NN = 128;
const MINLEAF = 2;
const FADE_US = 300000;
const AGE_MAX = 60000000;
const SEAM = 77;
const { floor, min, max, abs, imul } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => floor(Math.random() * 4294967296);

// ---------- integer helpers: one sine table, one hash, one square root ----------
// Every angle is a 16 bit turn and every length is in 1/256 LED (Q8), so this file and the .h make the same picture.

const SN = new Int32Array(1025);
for (let i = 0; i < 1024; i++) SN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);
SN[1024] = SN[0];
const sinA = (a) => { a &= 65535; const i = a >> 6; return SN[i] + (((SN[i + 1] - SN[i]) * (a & 63)) >> 6); };
const cosA = (a) => sinA(a + 16384);
const sinP = (ph) => { const i = ph >>> 22; return SN[i] + (((SN[i + 1] - SN[i]) * ((ph >>> 6) & 65535)) >> 16); };

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) { if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1; b >>= 2; }
  return r;
}

function hh(i, s) {
  let x = (imul(i + 1, 0x9e3779b1) ^ imul(s + 7, 0x85ebca6b)) >>> 0;
  x = imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
  x = imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
  return (x ^ (x >>> 15)) >>> 0;
}

// the three classes: amber, cyan, pink as a hue (65536 to the turn), saturation, value, and how far the hue wanders
const CHQ = [6736, 35499, 60257], CDQ = [4024, 5571, 3403], CSI = [225, 225, 205], CVI = [255, 179, 219];

function hsvI(h16, s, v, out, o) {
  h16 &= 65535;
  const h6 = h16 * 6, k = h6 >> 16, f = h6 & 65535;
  const sf = (s * f) >> 8;
  const p = (v * (256 - s)) >> 8, q = (v * (65536 - sf)) >> 16, t = (v * (65536 - (s << 8) + sf)) >> 16;
  let r, g, b;
  if (k === 0) { r = v; g = t; b = p; } else if (k === 1) { r = q; g = v; b = p; } else if (k === 2) { r = p; g = v; b = t; }
  else if (k === 3) { r = p; g = q; b = v; } else if (k === 4) { r = t; g = p; b = v; } else { r = v; g = p; b = q; }
  out[o] = r; out[o + 1] = g; out[o + 2] = b;
}

// slow wanderers: two sines each, periods 26..52 s and 17..41 s, that do not divide one another.
// A phase is 32 bits and gains us * K a frame, so it wraps by itself and never loses a digit.
const WK1 = [141, 92, 117, 161, 101, 131, 88, 110, 148, 95, 122, 84, 104, 137, 91, 115, 156, 99, 128, 86, 108, 144, 94, 119, 165, 102, 133, 89, 112, 151, 97, 124, 85];
const WK2 = [145, 180, 239, 119, 142, 177, 233, 118, 140, 173, 227, 116, 138, 170, 222, 115, 136, 167, 217, 113, 134, 164, 212, 112, 132, 161, 207, 110, 130, 158, 202, 109, 128];
const WF1 = [0xcce2c64b, 0xe2eda809, 0x55787465, 0xdf7244dd, 0xe69603bc, 0x5fe12197, 0x7d03fdad, 0xec3f50e0, 0x6ebf2ea4, 0x7fabbdd5, 0xf48fd2e7, 0x179c89c5, 0x840814b7, 0x007e5caa, 0x19677f5b, 0x8a9daa46, 0x1189d4ef, 0x1ca92347, 0x942cf31a, 0xb3b1ccf4, 0x21cc9926, 0xa1d82a31, 0xb6015ea9, 0x296a2b77, 0xb56a711c, 0xb9ec6022, 0x3461e1d1, 0x4ff617a9, 0xbfece98b, 0x440b624a, 0x52d6eb7c, 0xc8b2afc2, 0xea719081];
const WF2 = [0x6aa5f661, 0x292b9534, 0x04f2ae8f, 0x006f9a13, 0xaf5be477, 0x6c577abb, 0x44da8553, 0x460adeb9, 0xf427c3d5, 0xafad6cbc, 0x8522f385, 0x8bb282e8, 0x390896f4, 0xf32b1426, 0xc5c4f6d1, 0xd1660fe3, 0x7dfd6f56, 0x36ce458c, 0x06ba3662, 0x172514cc, 0xc3056c69, 0x7a94fd3f, 0x47fcef58, 0x5cef2644, 0x081fba8c, 0xbe7d5bce, 0x8987e3e0, 0xa2c3de19, 0x4d4b9220, 0x0285a2e8, 0xcb564c84, 0xe8a2daf6, 0x928836b1];
const NW = 33;

export function setup(params) {
  const P = params;
  P.frames = 0;
  P.cls = new Uint8Array(NP); P.lab = new Uint8Array(NP); P.fo = new Uint8Array(NP); P.rank = new Uint8Array(NP); P.odd = new Uint8Array(NP);
  P.va = new Int32Array(NP); P.vr = new Int32Array(NP); P.th = new Int32Array(NP); P.rx = new Int32Array(NP); P.ry = new Int32Array(NP);
  P.jk1 = new Uint32Array(NP); P.jk2 = new Uint32Array(NP); P.jp1 = new Uint32Array(NP); P.jp2 = new Uint32Array(NP);
  for (let i = 0; i < NP; i++) {
    const c = (i / NPC) | 0, j = i % NPC;
    P.cls[i] = c; P.odd[i] = j & 1;
    // a sunflower spiral fills a disc evenly, so a blob of dots has no two on top of each other
    P.va[i] = (j * 25033 + c * 13559) & 65535;
    P.vr[i] = isqrt(floor(((2 * j + 1) * 4096) / 5));
    P.th[i] = floor(((2 * j + 1) * 2048) / 5);
    // an even scatter in a square (the R2 sequence), -128..127, for the checker cells and the thickness of the crescents
    const m = (j >> 1) + 1;
    P.rx[i] = ((0x80000000 + (imul(m, 3242174889) >>> 0)) >>> 24) - 128;
    P.ry[i] = ((0x80000000 + (imul(m, 2447445413) >>> 0)) >>> 24) - 128;
    P.rank[i] = (i * 37) % NP;
    P.fo[i] = 1 + (hh(i, 5) & 1);
    P.jk1[i] = 140 + (hh(i, 1) % 340); P.jk2[i] = 140 + (hh(i, 2) % 340);
    P.jp1[i] = hh(i, 3); P.jp2[i] = hh(i, 4);
  }
  P.wa1 = new Uint32Array(WF1); P.wa2 = new Uint32Array(WF2); P.wq = new Int32Array(NW);
  P.spA = 0;
  P.ox = new Int32Array(NP); P.oy = new Int32Array(NP); P.tx = new Int32Array(NP); P.ty = new Int32Array(NP);
  P.x8 = new Int32Array(NP); P.y8 = new Int32Array(NP);
  P.xq = new Int32Array(NP); P.yq = new Int32Array(NP); P.x4 = new Int32Array(NP); P.y4 = new Int32Array(NP);
  P.ccx = new Int32Array(3); P.ccy = new Int32Array(3);
  P.col = new Int32Array(9);

  // tables: dot rims and cores by squared distance in 1/256 LED2, and brightness by vote margin
  P.ring = new Uint8Array(2048); P.core = new Uint16Array(1024); P.vl = new Uint16Array(257);
  for (let i = 0; i < 2048; i++) P.ring[i] = floor(cl(2.8 - Math.sqrt(i / 256), 0, 1) * 128 + 0.5);
  for (let i = 0; i < 1024; i++) P.core[i] = floor(cl(1.95 - Math.sqrt(i / 256), 0, 1) * 256 + 0.5);
  for (let i = 0; i <= 256; i++) P.vl[i] = 56 + ((200 * ((i * i * (768 - 2 * i)) >> 16)) >> 8);

  // forest: two trees a slot, the one in force and the one it replaces while a wipe runs
  P.tf = new Int8Array(2 * NT * NN); P.tt = new Int16Array(2 * NT * NN); P.tr = new Int16Array(2 * NT * NN); P.ts = new Uint8Array(2 * NT * NN * 3);
  P.cur = new Uint8Array(NT); P.age = new Int32Array(NT); P.fp = new Int32Array(NT); P.dir = new Uint8Array(NT); P.wt = new Int32Array(NT); P.stale = new Uint8Array(NT);
  P.wgt = new Uint8Array(NP); P.ord = new Int32Array(NP); P.keys = new Int32Array(NP);
  P.v0 = new Int32Array(N); P.v1 = new Int32Array(N); P.v2 = new Int32Array(N);
  P.win = new Uint8Array(N); P.rgb = new Uint8Array(3 * N);
  P.nc = 0; P.D = 2; P.A = 1; P.Tq = 256; P.wsum = 256; P.gK = 16448;
  P.lastDsq = -9999; P.lastNf = -1; P.acc = 0;
  P.dsq = 1024; P.nf = 7;
}

// ---------- the four layouts of the points, in 1/256 LED ----------

function separate(P, dmin) {
  const x = P.ccx, y = P.ccy;
  for (let it = 0; it < 4; it++) {
    for (let a = 0; a < 3; a++) {
      for (let b = a + 1; b < 3; b++) {
        let dx = x[b] - x[a], dy = y[b] - y[a];
        let d = isqrt(dx * dx + dy * dy);
        if (d < dmin) {
          if (d < 1) { dx = 256; dy = 0; d = 256; }
          const m = dmin - d;
          const sx = ((dx * m) / (2 * d)) | 0, sy = ((dy * m) / (2 * d)) | 0;
          x[a] -= sx; y[a] -= sy; x[b] += sx; y[b] += sy;
        }
      }
    }
    for (let a = 0; a < 3; a++) { x[a] = cl(x[a], 4096, 12288); y[a] = cl(y[a], 4096, 28672); }
  }
}

function layBlobs(P, ox, oy) {
  const w = P.wq;
  for (let c = 0; c < 3; c++) { P.ccx[c] = 8192 + ((6144 * w[c * 2]) >> 14); P.ccy[c] = 16384 + ((12800 * w[c * 2 + 1]) >> 14); }
  separate(P, 7936);
  for (let i = 0; i < NP; i++) {
    const c = P.cls[i];
    const R = 4096 + ((384 * w[6 + c]) >> 14);
    const rr = (R * P.vr[i]) >> 8;
    ox[i] = P.ccx[c] + ((rr * cosA(P.va[i])) >> 14);
    oy[i] = P.ccy[c] + ((rr * sinA(P.va[i])) >> 14);
  }
}

function layMoons(P, ox, oy) {
  const w = P.wq;
  const cx = 8192 + ((1536 * w[8]) >> 14), cy = 16384 + ((7680 * w[9]) >> 14);
  const al = 14081 + ((11473 * w[10]) >> 14);
  const R = 4096 + ((384 * w[24]) >> 14);
  const ca = cosA(al), sa = sinA(al);
  let bx = 8192 + ((5632 * w[11]) >> 14), by = 16384 + ((11776 * w[12]) >> 14);
  const dx = bx - cx, dy = by - cy, d = isqrt(dx * dx + dy * dy) + 1;
  if (d < 8448) { bx = cx + (((dx * 8448) / d) | 0); by = cy + (((dy * 8448) / d) | 0); }
  bx = cl(bx, 3840, 12544); by = cl(by, 3840, 28928);
  for (let i = 0; i < NP; i++) {
    const c = P.cls[i];
    if (c === 2) {
      const rr = (3584 * P.vr[i]) >> 8;
      ox[i] = bx + ((rr * cosA(P.va[i])) >> 14); oy[i] = by + ((rr * sinA(P.va[i])) >> 14);
      continue;
    }
    const RR = R + ((P.rx[i] * 205) >> 5);
    const ct = cosA(P.th[i]), st = sinA(P.th[i]);
    let lx, ly;
    if (c === 0) { lx = ((RR * ct) >> 14) - (R >> 1); ly = ((RR * st) >> 14) - (R >> 2); }
    else { lx = (R >> 1) - ((RR * ct) >> 14); ly = (R >> 2) - ((RR * st) >> 14); }
    ox[i] = cx + ((lx * ca - ly * sa) >> 14);
    oy[i] = cy + ((lx * sa + ly * ca) >> 14);
  }
}

function laySpiral(P, ox, oy) {
  const w = P.wq;
  const cx = 8192 + ((768 * w[13]) >> 14), cy = 16384 + ((7168 * w[14]) >> 14);
  const R1 = 6656 + ((512 * w[15]) >> 14), R0 = 896;
  const tw = 21904 + ((5737 * w[16]) >> 14);
  const al = (P.spA >>> 16) + ((5215 * w[17]) >> 14);
  for (let i = 0; i < NP; i++) {
    const c = P.cls[i];
    const r0 = R0 + (((R1 - R0) * P.vr[i]) >> 8);
    const th = al + c * 21845 + ((tw * P.vr[i]) >> 8);
    const r = r0 + ((P.rx[i] * 115) >> 5);
    ox[i] = cx + ((r * cosA(th)) >> 14);
    oy[i] = cy + ((r * sinA(th)) >> 14);
  }
}

// the class of cell (col, row) is (col + row) mod 3, so each class owns two cells
const CELLS = [0, 0, 1, 2, 0, 1, 1, 0, 0, 2, 1, 1];
function layChecker(P, ox, oy) {
  const w = P.wq;
  const cx = 8192 + ((1280 * w[18]) >> 14), cy = 16384 + ((2560 * w[19]) >> 14);
  const cw = 6912 + ((512 * w[20]) >> 14), ch = 8960 + ((768 * w[21]) >> 14);
  const rot = (1669 * w[22]) >> 14, sh = (31 * w[23]) >> 14;
  const cr = cosA(rot), sr = sinA(rot);
  for (let i = 0; i < NP; i++) {
    const k = P.cls[i] * 4 + P.odd[i] * 2;
    const col = CELLS[k], row = CELLS[k + 1];
    let lx = (((2 * col - 1) * cw) >> 1) + ((P.rx[i] * 47 * cw) >> 14);
    const ly = (row - 1) * ch + ((P.ry[i] * 47 * ch) >> 14);
    lx += (sh * ly) >> 8;
    ox[i] = cx + ((lx * cr - ly * sr) >> 14);
    oy[i] = cy + ((lx * sr + ly * cr) >> 14);
  }
}

const LAY = [layBlobs, layMoons, laySpiral, layChecker];

function placePoints(P, us) {
  const w = P.wq;
  for (let k = 0; k < NW; k++) {
    P.wa1[k] += us * WK1[k]; P.wa2[k] += us * WK2[k];
    w[k] = (10158 * sinP(P.wa1[k]) + 6226 * sinP(P.wa2[k])) >> 14;
  }
  P.spA = (P.spA + us * 38) >>> 0;
  const dsq = P.dsq;
  let a = (dsq >> 10) - 1;
  if (a > 3) a = 3;
  const f = dsq - ((a + 1) << 10);
  const s = (((f * f) >> 10) * (3072 - 2 * f)) >> 10;
  LAY[a](P, P.x8, P.y8);
  if (s > 0 && a < 3) {
    LAY[a + 1](P, P.tx, P.ty);
    for (let i = 0; i < NP; i++) {
      P.x8[i] += ((P.tx[i] - P.x8[i]) * s) >> 10;
      P.y8[i] += ((P.ty[i] - P.y8[i]) * s) >> 10;
    }
  }
  for (let i = 0; i < NP; i++) {
    P.jp1[i] += us * P.jk1[i]; P.jp2[i] += us * P.jk2[i];
    let x = P.x8[i] + ((614 * sinP(P.jp1[i])) >> 14), y = P.y8[i] + ((614 * sinP(P.jp2[i])) >> 14);
    if (x < 640) x = 1280 - x; else if (x > 15744) x = 31488 - x;
    if (y < 640) y = 1280 - y; else if (y > 32128) y = 64256 - y;
    x = cl(x, 640, 15744); y = cl(y, 640, 32128);
    P.x8[i] = x; P.y8[i] = y;
    P.xq[i] = x >> 6; P.yq[i] = y >> 6; P.x4[i] = x >> 4; P.y4[i] = y >> 4;
    P.lab[i] = P.rank[i] < P.nf ? (P.cls[i] + P.fo[i]) % 3 : P.cls[i];
  }
  // the class colours wander a little round the wheel
  for (let c = 0; c < 3; c++) hsvI(CHQ[c] + ((CDQ[c] * w[30 + c]) >> 14), CSI[c], CVI[c], P.col, c * 3);
}

// ---------- one tree: CART on a bootstrap of the points ----------
// Positions are 1/4 LED (Q2) here, and the gini of a split is compared as a fraction with whole numbers, so the
// tree is the same tree in any arithmetic. A node costs one draw for its leaf shares, the feature order and the
// choice of one feature or both, and one more for the place of the cut. Nodes are stored in the order they are
// visited: a node's left child is the next one, its right child is named.

function build(P, base, lo, hi, depth, x0, x1, y0, y1) {
  const id = P.nc++;
  const o = base + id;
  const ord = P.ord, wgt = P.wgt, lab = P.lab;
  let c0 = 0, c1 = 0, c2 = 0;
  for (let k = lo; k < hi; k++) {
    const i = ord[k], w = wgt[i], c = lab[i];
    if (c === 0) c0 += w; else if (c === 1) c1 += w; else c2 += w;
  }
  const n = c0 + c1 + c2;
  const r = rnd32();
  {
    // the share of each class in the leaf, squared so that a leaf of 70 percent one class votes mostly for it; the tilt breaks ties
    const a0 = c0 * 4 + (r & 3), a1 = c1 * 4 + ((r >>> 2) & 3), a2 = c2 * 4 + ((r >>> 4) & 3);
    const s0 = a0 * a0, s1 = a1 * a1, s2 = a2 * a2, st = s0 + s1 + s2;
    P.ts[o * 3] = floor((s0 * 255) / st); P.ts[o * 3 + 1] = floor((s1 * 255) / st); P.ts[o * 3 + 2] = floor((s2 * 255) / st);
  }
  P.tf[o] = -1;
  if (c0 === n || c1 === n || c2 === n || depth >= MAXD || n < 2 * MINLEAF || P.nc > NN - 3) return id;

  let bestNum = c0 * c0 + c1 * c1 + c2 * c2, bestDen = n, bf = -1, bLo = 0, bHi = 0;
  const f0 = r >>> 31;
  const both = ((r >>> 16) & 255) < 179;
  const keys = P.keys, m = hi - lo;
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1 && !both && bf >= 0) break;
    const f = pass === 0 ? f0 : 1 - f0;
    const co = f === 0 ? P.xq : P.yq;
    const rlo = (f === 0 ? x0 : y0) + 12, rhi = (f === 0 ? x1 : y1) - 12;
    if (rhi <= rlo) continue;
    for (let k = 0; k < m; k++) { const i = ord[lo + k]; keys[k] = (co[i] << 8) | i; }
    keys.subarray(0, m).sort();
    let l0 = 0, l1 = 0, l2 = 0, nl = 0;
    for (let k = 0; k < m - 1; k++) {
      const i = keys[k] & 255, w = wgt[i], c = lab[i];
      if (c === 0) l0 += w; else if (c === 1) l1 += w; else l2 += w;
      nl += w;
      const ca = co[i], cb = co[keys[k + 1] & 255];
      if (cb - ca < 2 || nl < MINLEAF || n - nl < MINLEAF) continue;
      const tlo = max(ca, rlo), thi = min(cb, rhi);
      if (thi <= tlo) continue;
      const nr = n - nl, r0 = c0 - l0, r1 = c1 - l1, r2 = c2 - l2;
      const num = (l0 * l0 + l1 * l1 + l2 * l2) * nr + (r0 * r0 + r1 * r1 + r2 * r2) * nl, den = nl * nr;
      if (num * bestDen > bestNum * den) { bestNum = num; bestDen = den; bf = f; bLo = tlo; bHi = thi; }
    }
  }
  if (bf < 0) return id;

  const thr = bLo + (((bHi - bLo) * (102 + ((rnd32() >>> 24) % 52))) >> 8);
  const co = bf === 0 ? P.xq : P.yq;
  let i = lo, j = hi - 1;
  while (i <= j) {
    if (co[ord[i]] <= thr) i++;
    else { const tmp = ord[i]; ord[i] = ord[j]; ord[j] = tmp; j--; }
  }
  const mid = i;
  if (mid === lo || mid === hi) return id;
  P.tf[o] = bf; P.tt[o] = thr;
  if (bf === 0) build(P, base, lo, mid, depth + 1, x0, thr, y0, y1); else build(P, base, lo, mid, depth + 1, x0, x1, y0, thr);
  P.tr[o] = P.nc;
  if (bf === 0) build(P, base, mid, hi, depth + 1, thr, x1, y0, y1); else build(P, base, mid, hi, depth + 1, x0, x1, thr, y1);
  return id;
}

function trainTree(P, base) {
  const wgt = P.wgt, ord = P.ord;
  wgt.fill(0);
  for (let k = 0; k < NP / 2; k++) {
    const r = rnd32();
    wgt[((r & 65535) * NP) >>> 16]++; wgt[((r >>> 16) * NP) >>> 16]++;
  }
  let m = 0;
  for (let i = 0; i < NP; i++) if (wgt[i] > 0) ord[m++] = i;
  P.nc = 0;
  build(P, base, 0, m, 0, 0, 256, 0, 512);
}

// ---------- the forest: votes added up from the leaves ----------
// A tree adds k times the leaf's shares to each LED of its leaf's rectangle. A retrained tree does not dissolve into the
// old one, which would pass every changed LED through a dark split vote. The old tree is taken off and the new one put
// on along a line that crosses the panel in 0.3 s, so a lone tree never flicks.

function raster(P, base, id, depth, k, x0, x1, y0, y1, bx0, bx1, by0, by1) {
  if (x1 <= bx0 || x0 >= bx1 || y1 <= by0 || y0 >= by1) return;
  const o = base + id, f = P.tf[o];
  if (f < 0 || depth >= P.D) {
    const xa = max(x0, bx0), xb = min(x1, bx1), ya = max(y0, by0), yb = min(y1, by1);
    const s0 = P.ts[o * 3] * k, s1 = P.ts[o * 3 + 1] * k, s2 = P.ts[o * 3 + 2] * k;
    const v0 = P.v0, v1 = P.v1, v2 = P.v2;
    for (let y = ya; y < yb; y++) {
      for (let i = y * W + xa, e = y * W + xb; i < e; i++) { v0[i] += s0; v1[i] += s1; v2[i] += s2; }
    }
    return;
  }
  const l = id + 1, r = P.tr[o], t = P.tt[o];
  if (f === 0) {
    const e = cl((t + 2) >> 2, x0, x1);
    raster(P, base, l, depth + 1, k, x0, e, y0, y1, bx0, bx1, by0, by1);
    raster(P, base, r, depth + 1, k, e, x1, y0, y1, bx0, bx1, by0, by1);
  } else {
    const e = cl((t + 2) >> 2, y0, y1);
    raster(P, base, l, depth + 1, k, x0, x1, y0, e, bx0, bx1, by0, by1);
    raster(P, base, r, depth + 1, k, x0, x1, e, y1, bx0, bx1, by0, by1);
  }
}

const base = (s, which) => (2 * s + which) * NN;

// move the wipe front of a slot from fp0 to fp1 (microseconds into the wipe): the LEDs it passes go from the old tree to the new
function wipe(P, s, fp0, fp1) {
  const w = P.wt[s];
  if (w <= 0) return;
  const d = P.dir[s], n = d < 2 ? H : W;
  const a = ((fp0 * n) / FADE_US) | 0, b = fp1 >= FADE_US ? n : ((fp1 * n) / FADE_US) | 0;
  if (b <= a) return;
  let bx0 = 0, bx1 = W, by0 = 0, by1 = H;
  if (d === 0) { by0 = a; by1 = b; } else if (d === 1) { by0 = H - b; by1 = H - a; }
  else if (d === 2) { bx0 = a; bx1 = b; } else { bx0 = W - b; bx1 = W - a; }
  const nw = base(s, P.cur[s]), od = base(s, 1 - P.cur[s]);
  raster(P, od, 0, 0, -w, 0, W, 0, H, bx0, bx1, by0, by1);
  raster(P, nw, 0, 0, w, 0, W, 0, H, bx0, bx1, by0, by1);
}

function trainSlot(P, s) {
  if (s < P.A) {
    // finish the wipe in progress, then start the next one
    if (P.fp[s] < FADE_US) { wipe(P, s, P.fp[s], FADE_US); P.fp[s] = FADE_US; }
    const nb = 1 - P.cur[s];
    trainTree(P, base(s, nb));
    P.cur[s] = nb;
    P.fp[s] = 0; P.dir[s] = rnd32() >>> 30;
  } else {
    trainTree(P, base(s, P.cur[s]));
  }
  P.age[s] = 0; P.stale[s] = 0;
}

function rebuild(P) {
  P.v0.fill(0); P.v1.fill(0); P.v2.fill(0);
  let ws = 0;
  for (let s = 0; s < NT; s++) {
    if (s >= P.A) { P.wt[s] = 0; continue; }
    const w = cl(P.Tq - s * 256, 0, 256);
    P.wt[s] = w; ws += w; P.fp[s] = FADE_US;
    if (w > 0) raster(P, base(s, P.cur[s]), 0, 0, w, 0, W, 0, H, 0, W, 0, H);
  }
  P.wsum = ws > 0 ? ws : 256;
  P.gK = floor(1073741824 / (255 * P.wsum));
}

export function update(dt, input, params) {
  const P = params;
  const kv = input.knobValues || [1, 2, 1, 0.06];
  const us = floor(dt * 1000000 + 0.5);
  const dsq = floor(cl(kv[0], 1, 4) * 1024 + 0.5);
  const D = cl(floor(kv[1] + 0.5), 1, MAXD);
  const Tq = floor(cl(kv[2], 1, NT) * 256 + 0.5);
  const nf = floor(cl(kv[3], 0, 0.3) * NP + 0.5);
  P.dsq = dsq; P.nf = nf;
  placePoints(P, us);
  const A = (Tq + 255) >> 8;

  if (P.frames === 0) {
    // the forest has been learning a while when the panel opens: every tree is trained once, at a different age
    P.D = D; P.A = A; P.Tq = Tq;
    for (let s = 0; s < NT; s++) {
      trainTree(P, base(s, 0));
      P.cur[s] = 0; P.age[s] = (rnd32() >>> 8) % 3000000; P.stale[s] = 0; P.fp[s] = FADE_US;
    }
    P.lastDsq = dsq; P.lastNf = nf;
    rebuild(P);
    P.frames++;
    return;
  }

  if (abs(dsq - P.lastDsq) > 31 || nf !== P.lastNf) {
    for (let s = 0; s < NT; s++) P.stale[s] = 1;
    P.lastDsq = dsq; P.lastNf = nf;
  }
  let need = false;
  if (D !== P.D) { P.D = D; need = true; }
  if (Tq !== P.Tq) { P.Tq = Tq; need = true; }
  P.A = A;
  if (need) rebuild(P);

  // tree life: a lone tree is renewed about every 3 s, a full forest renews one tree every 0.125 s
  const tau = 3000000 + (((2000000 * (A - 1)) / 39) | 0);
  const old = ((tau * 11) / 5) | 0;
  for (let s = 0; s < NT; s++) {
    if (P.age[s] < AGE_MAX) P.age[s] += us;
    if (s < A && P.age[s] > old) P.stale[s] = 1;
  }
  let budget = 6;
  for (let s = 0; s < A && budget > 0; s++) {
    if (P.stale[s]) { trainSlot(P, s); budget--; }
  }
  P.acc += us * A;
  let routine = 0;
  while (P.acc >= tau && routine < 2 && budget > 0) {
    let o = 0, oa = -1;
    for (let s = 0; s < A; s++) if (P.age[s] > oa) { oa = P.age[s]; o = s; }
    trainSlot(P, o);
    P.acc -= tau; routine++; budget--;
  }
  if (P.acc > 3 * tau) P.acc = 3 * tau;
  for (let s = A; s < NT && budget > 2; s++) {
    if (P.stale[s]) { trainSlot(P, s); budget--; break; }
  }

  // advance the wipes
  for (let s = 0; s < A; s++) {
    const f0 = P.fp[s];
    if (f0 >= FADE_US) continue;
    const f1 = min(FADE_US, f0 + us);
    wipe(P, s, f0, f1);
    P.fp[s] = f1;
  }
  P.frames++;
}

export function draw(display, params, time) {
  const P = params;
  const v0 = P.v0, v1 = P.v1, v2 = P.v2, rgb = P.rgb, win = P.win, col = P.col, vl = P.vl, K = P.gK;
  const c0r = col[0], c0g = col[1], c0b = col[2], c1r = col[3], c1g = col[4], c1b = col[5], c2r = col[6], c2g = col[7], c2b = col[8];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const a0 = (v0[i] * K) >> 20, a1 = (v1[i] * K) >> 20, a2 = (v2[i] * K) >> 20;
      let c = 0, s1 = a0, s2 = a1;
      if (a1 > a0) { c = 1; s1 = a1; s2 = a0; }
      if (a2 > s1) { c = 2; s2 = s1; s1 = a2; } else if (a2 > s2) { s2 = a2; }
      win[i] = c;
      // the colours mix by the 4th power of the shares, so the leading class keeps its own colour until the vote is close
      let q0 = (a0 * a0) >> 10, q1 = (a1 * a1) >> 10, q2 = (a2 * a2) >> 10;
      q0 = (q0 * q0) >> 10; q1 = (q1 * q1) >> 10; q2 = (q2 * q2) >> 10;
      let m0 = 0, m1 = 0, m2 = 0;
      if (s2 === 0) { if (c === 0) m0 = 256; else if (c === 1) m1 = 256; else m2 = 256; }
      else { const inv = (1048576 / (q0 + q1 + q2)) | 0; m0 = (q0 * inv) >> 12; m1 = (q1 * inv) >> 12; m2 = (q2 * inv) >> 12; }
      let e = (((s1 - s2) - 82) * 1741) >> 10;
      e = e < 0 ? 0 : e > 1024 ? 1024 : e;
      let V = vl[e >> 2];
      // a dark 1 LED seam where the winning class changes
      if (x > 0 && y > 0 && (c !== win[i - 1] || c !== win[i - W])) V = (V * SEAM) >> 8;
      const j = i * 3;
      rgb[j] = ((((m0 * c0r + m1 * c1r + m2 * c2r) >> 8) * V) >> 8);
      rgb[j + 1] = ((((m0 * c0g + m1 * c1g + m2 * c2g) >> 8) * V) >> 8);
      rgb[j + 2] = ((((m0 * c0b + m1 * c1b + m2 * c2b) >> 8) * V) >> 8);
    }
  }

  // the points, last: a 3 LED disc in the class colour with a pale rim. All the rims go down first, so
  // that where dots touch, the discs stay whole and the rims fill what is between them.
  const ring = P.ring, core = P.core;
  for (let pass = 0; pass < 2; pass++) {
    for (let p = 0; p < NP; p++) {
      const px = P.x4[p], py = P.y4[p], c = P.lab[p] * 3;
      const cr = col[c], cg = col[c + 1], cb = col[c + 2];
      // only the LEDs a rim (2.8 LED out) or a body (1.95 LED out) can reach
      const lo = pass === 0 ? 54 : 40, hi = pass === 0 ? 38 : 40;
      const xa = max(0, (px - lo) >> 4), xb = min(W - 1, (px + hi) >> 4);
      const ya = max(0, (py - lo) >> 4), yb = min(H - 1, (py + hi) >> 4);
      for (let y = ya; y <= yb; y++) {
        const dy = y * 16 + 8 - py, dy2 = dy * dy;
        for (let x = xa; x <= xb; x++) {
          const dx = x * 16 + 8 - px, d2 = dx * dx + dy2;
          const j = (y * W + x) * 3;
          if (pass === 0) {
            if (d2 >= 2048) continue;
            const g = ring[d2];
            if (g === 0) continue;
            rgb[j] += ((250 - rgb[j]) * g) >> 8; rgb[j + 1] += ((244 - rgb[j + 1]) * g) >> 8; rgb[j + 2] += ((232 - rgb[j + 2]) * g) >> 8;
          } else {
            if (d2 >= 1024) continue;
            const g = core[d2];
            if (g === 0) continue;
            rgb[j] += ((cr - rgb[j]) * g) >> 8; rgb[j + 1] += ((cg - rgb[j + 1]) * g) >> 8; rgb[j + 2] += ((cb - rgb[j + 2]) * g) >> 8;
          }
        }
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 3;
      display.setPixel(x, y, rgb[j], rgb[j + 1], rgb[j + 2]);
    }
  }
}
