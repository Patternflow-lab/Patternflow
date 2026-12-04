// ===== Patternflow pattern =====
// Title:   Coin Pusher
// Family:  coinpusher
// Idea:    The inside of an arcade coin pusher seen from above: coins drop from three slots under a neon back box onto a steel shelf that slides forward and back, the shelf carries the pile toward the front lip, and coins that cross the lip fall into an amber payout tray with a flash, so the heap builds, bulldozes and sheds in avalanches without ever running out or overflowing.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the arcade coin pusher and penny falls machines (arcades of the 1970s, year from memory); the soft-disc solver on a spatial hash, the shelf as a one-way carrier and the drawing original, pattern round 348
// Round:   348
// ===============================
// @matrix 64x128
// @knobs Stroke=-1..1, Slick=0..4, Pour=-1..1, Cant=-1..1
//
// Knob 1: Stroke. How far the shelf travels, from 6 LED at -1 to 58 LED at 1, opening at 0 with 32 LED. A short stroke only stirs the back of the pile and the heap stands still once the deck is full; a long one sweeps the whole pile forward, bulldozes it over the lip and leaves the deck thin.
// Knob 2: Slick. Friction of the deck, 0 to 4, opening at 2. At 0 friction takes 0.04 LED of speed a step, a coin pushed at the shelf's top speed slides about 1.5 LED and the pile stands in heaps. At 4 it takes 0.0002, the drag of 1/64 a step is all that stops a coin, a slide is about 20 LED and the pile runs off the lip in sheets.
// Knob 3: Pour. How many coins one drop brings, from 1 at -1 to 6 at 1, opening at 0 with 3.5, and the size of the pile the feed holds, from 84 coins at -1 to 116 at 1 with 100 at the opening. One coin is a thin trickle from a random slot; six land as a clump from all three slots and the deck stays deep. The drops come less often as the deck fills, so the count settles near the number and does not pass it.
// Knob 4: Cant. The deck tilts sideways, -1 to 1, opening at 0.06. The first 0.1 either side of 0 does nothing, so the opening sits flat and the coins stay where the shelf puts them. Past that the tilt moves a coin once it beats the friction, about 0.15 at the opening friction and 0.73 on the stickiest deck: toward -1 the pile drifts to the left rail, toward 1 to the right rail, and the far side of the deck is left dark.
//
// The deck. A back box 15 LED tall with three drop slots and a magenta and cyan neon strip, a rail of 4 LED either side with a neon tube that chases along it and flickers slowly, a dark blue steel deck with faint lanes, a front lip, a black gap and an amber payout tray. The light comes from the upper left, so the left side of every coin is bright and its right side dark, and every coin throws a short shadow down and to the right.
//
// The shelf. A lighter steel plate whose front edge is a brass strip 3 LED thick. Its edge moves between 27 LED from the top and 27 plus Stroke LED on a cosine of 2.32 s. A coin whose centre is behind the edge, or up to 1.5 LED ahead of it, is carried forward at the plate's speed while the plate moves forward and left alone while it moves back, so the plate leaves its coins behind on the way back and gathers them again on the next stroke. A coin that is pushed hands its speed down the chain of coins it touches and loses a little at every touch, which is how a stroke moves a whole pile.
//
// The coins. Up to 144 discs in units of 1/65536 LED: gold ones 5, 6 and 7 LED across, silver ones 6 and 7 across about one in nine, and a green token 9 LED across one in 256, each a quarter LED bigger or smaller than its class. A face is a dimple, a field, a raised ring, a groove and a rim, lit from the upper left. Each step keeps the pairs that can touch, found on a grid of 10 LED cells, pushes them apart along the line of centres in two passes and takes the speed from the move. The model runs at 120 steps a second, braked by a constant friction that stops a coin dead. A coin whose centre passes the lip falls, shrinking and darkening, and lands in the tray with a glow.
//
// The feed. Coins are owed to the deck at a rate that falls as the deck fills and stops at the number the Pour knob names. Each drop releases the coins of the Pour knob 92 ms apart, each from a random slot of the three, and they fall for a quarter of a second onto the back of the shelf, large at first and shrinking as they land. Nothing in the picture repeats: the shelf turns in 2.32 s, the three neon tubes in 4.6 s, 7.8 s and 5.3 s, their flicker in 6.8 s, and the drops are random.
//
// The device twin, coin-pusher.h, draws the same frames: the model is integers and every random number is one 32-bit draw in the same order, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. The deck is seeded with the count minus 8 coins (92 at the opening) and settled over the first 32 updates.

const W = 64;
const H = 128;
const STEP_US = 8333; // 120 model steps a second
const MAXSTEP = 10;
const MAXC = 144;
const MAXF = 10;
const MAXQ = 16;
const NCELL = 91; // 7 by 13 cells of 10 LED
const GX = 7;
const GY = 13;
const CAPC = 12; // most coins one coin reads from one cell
const PAIRMAX = 1400; // most pairs of coins a step keeps
const PMARG = 512; // a pair is kept when its centres are closer than the radii plus this, 2 LED in Q8
const ITER = 2;
const XMIN = 4 << 16;
const XMAX = 60 << 16;
const YMIN = 15 << 16;
const YLIP = 110 << 16;
const E0 = 27 << 16;
const LEAD = 98304; // 1.5 LED
const STIFF = 224;
const MAXCORR = 128; // most a coin is moved by one touch, Q8
const LOSSK = 12; // what one touch costs a pushed speed, in quarters of the deck's friction
const VMAX = 32000; // fastest coin, Q16 a step
const VEMAX = 44000; // fastest shelf, Q16 a step
const PRE_UPDATES = 32;
const PRE_STEPS = 6;
const REL_STEPS = 11;
const FALL_STEPS = 30;
const PAY_FALL = 40;
const PAY_GLOW = 30;
const SHELF_K = 1853; // the shelf's turn is 2^32 / 1853 microseconds, 2.32 s
const SLOTX = [15, 32, 49];

const RAD8 = [640, 768, 896, 768, 896, 1152]; // radius in Q8 LED: gold 5, 6 and 7, silver 6 and 7, green token 9 LED across
const KIND = [0, 0, 0, 1, 1, 2];
const BASE = [232, 172, 40, 208, 216, 232, 40, 208, 112];
const ALB = [196, 226, 300, 140, 262]; // a coin's face from the centre out: dimple, field, ring, groove, rim
const DKZ = [16, 28, 96, 36, 136];
const HKZ = [0, 0, 34, 0, 150];
const BRASS = [255, 226, 130, 218, 164, 56, 156, 106, 30];

// each coin is a little bigger or smaller than its class, so the pile does not set in a lattice
const RV = new Int32Array(256);
for (let i = 0; i < 256; i++) RV[i] = ((i & 31) - 16) * 2;

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// cosine in Q14, 1024 steps a turn
const COS = new Int32Array(1024);
for (let i = 0; i < 1024; i++) COS[i] = Math.round(Math.cos((i * 2 * Math.PI) / 1024) * 16384);

// deck friction a step in Q16, from sticky to slick in 48 equal ratios
const MU = new Int32Array(49);
{
  let m = 2731;
  for (let i = 0; i < 49; i++) {
    MU[i] = m;
    m = (m * 58750) >> 16;
  }
}

// zone of a coin's face by (d/r)^2 in steps of 4 of 256
const ZN = new Uint8Array(65);
for (let i = 0; i < 65; i++) {
  const t = i * 4;
  ZN[i] = t < 6 ? 0 : t < 48 ? 1 : t < 96 ? 2 : t < 150 ? 3 : 4;
}

// neon along one tube: 256 steps of a chase, magenta and cyan pulses over a dim glow
const NEON = new Uint8Array(768);
for (let j = 0; j < 256; j++) {
  const m = j < 128 ? j * 2 : (255 - j) * 2;
  const bump = (16384 + COS[(j * 8) & 1023]) >> 7;
  const k = 96 + ((((bump * bump) >> 8) * 160) >> 8);
  NEON[j * 3] = (((255 * (256 - m) + 28 * m) >> 8) * k) >> 8;
  NEON[j * 3 + 1] = (((36 * (256 - m) + 224 * m) >> 8) * k) >> 8;
  NEON[j * 3 + 2] = (((190 * (256 - m) + 255 * m) >> 8) * k) >> 8;
}
// the slow flicker of the tubes, as a factor of 256
const FLK = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) FLK[i] = 220 + ((COS[(i * 3) & 1023] * 22) >> 14) + ((COS[(i * 8 + 99) & 1023] * 8) >> 14);

// rows: the box, the deck, the shelf and the tray, a colour a row
const BOX = new Uint8Array(H * 3);
const DECK = new Uint8Array(H * 3);
const SHELF = new Uint8Array(H * 3);
const TRAY = new Uint8Array(H * 3);
// a lift for lane lines and the shadow of the left rail, and the dark at the sides of the tray
const XA = new Int32Array(W);
const XV = new Int32Array(W);
{
  for (let y = 0; y < 15; y++) {
    let r, g, b;
    if (y === 0) [r, g, b] = [74, 86, 118];
    else if (y === 1) [r, g, b] = [40, 46, 70];
    else if (y < 11) [r, g, b] = [14 + ((y - 2) >> 2), 14 + ((y - 2) >> 2), 36 + (y - 2)];
    else if (y < 13) [r, g, b] = [10, 10, 26];
    else if (y === 13) [r, g, b] = [5, 6, 14];
    else [r, g, b] = [3, 4, 9];
    BOX[y * 3] = r;
    BOX[y * 3 + 1] = g;
    BOX[y * 3 + 2] = b;
  }
  const OVH = [140, 176, 208, 236];
  for (let y = 15; y < 110; y++) {
    const t = ((y - 15) * 256) / 95 | 0;
    let dr = 11 + ((9 * t) >> 8), dg = 25 + ((15 * t) >> 8), db = 45 + ((19 * t) >> 8);
    let sr = 44 + ((12 * t) >> 8), sg = 70 + ((18 * t) >> 8), sb = 98 + ((20 * t) >> 8);
    if (y < 19) {
      dr = (dr * OVH[y - 15]) >> 8;
      dg = (dg * OVH[y - 15]) >> 8;
      db = (db * OVH[y - 15]) >> 8;
      sr = (sr * OVH[y - 15]) >> 8;
      sg = (sg * OVH[y - 15]) >> 8;
      sb = (sb * OVH[y - 15]) >> 8;
    }
    if (y === 108) [dr, dg, db] = [150, 168, 196];
    if (y === 109) [dr, dg, db] = [84, 98, 124];
    if (y >= 108) [sr, sg, sb] = [dr, dg, db];
    DECK[y * 3] = dr;
    DECK[y * 3 + 1] = dg;
    DECK[y * 3 + 2] = db;
    SHELF[y * 3] = sr;
    SHELF[y * 3 + 1] = sg;
    SHELF[y * 3 + 2] = sb;
  }
  for (let y = 110; y < H; y++) {
    let r, g, b;
    if (y < 116) [r, g, b] = [3, 4, 8];
    else if (y === 116) [r, g, b] = [236, 142, 36];
    else if (y === 117) [r, g, b] = [156, 90, 20];
    else {
      const t = ((y - 118) * 256) / 9 | 0;
      [r, g, b] = [64 + ((60 * t) >> 8), 34 + ((30 * t) >> 8), 6 + ((6 * t) >> 8)];
    }
    TRAY[y * 3] = r;
    TRAY[y * 3 + 1] = g;
    TRAY[y * 3 + 2] = b;
  }
  for (let x = 0; x < W; x++) {
    const k = (x - 4) & 7;
    XA[x] = x < 4 || x > 59 ? 0 : x === 4 ? -6 : x === 5 ? -3 : k === 3 || k === 4 ? 5 : 0;
    const d = Math.abs(2 * x - 63);
    XV[x] = 256 - ((d * d * 106) >> 12);
  }
}

function newState() {
  return {
    ready: false, acc: 0, pre: 0,
    S8: 8192, muIdx: 24, nq: 896, tilt16: 0,
    n: 0,
    cx: new Int32Array(MAXC), cy: new Int32Array(MAXC), cvx: new Int32Array(MAXC), cvy: new Int32Array(MAXC),
    px: new Int32Array(MAXC), py: new Int32Array(MAXC),
    cls: new Uint8Array(MAXC), cv: new Uint8Array(MAXC), cf: new Uint8Array(MAXC),
    cell: new Int32Array(NCELL + 1), fill: new Int32Array(NCELL), ord: new Int32Array(MAXC), cc: new Int32Array(MAXC),
    rad: new Int32Array(MAXC), np: 0, pa: new Int32Array(PAIRMAX), pb: new Int32Array(PAIRMAX), pr: new Int32Array(PAIRMAX),
    nf: 0, fx: new Int32Array(MAXF), fy: new Int32Array(MAXF), ft: new Int32Array(MAXF), fd: new Int32Array(MAXF),
    fcls: new Uint8Array(MAXF), fcv: new Uint8Array(MAXF),
    nqp: 0, qx: new Int32Array(MAXQ), qy: new Int32Array(MAXQ), qvx: new Int32Array(MAXQ), qvy: new Int32Array(MAXQ),
    qt: new Int32Array(MAXQ), qcls: new Uint8Array(MAXQ), qcv: new Uint8Array(MAXQ),
    sg: new Int32Array(3),
    shPh: 0, e16: E0, owed: 0, thr: 0, pacc: 0, pend: 0, relT: 0,
    nL: 0, nR: 0x55555555, nB: 0x2aaaaaaa, nF: 0,
    paid: 0,
    fb: new Uint8Array(W * H * 3),
  };
}

function isqrt(n) {
  let r = 0;
  for (let b = 2048; b > 0; b >>= 1) {
    const t = r + b;
    if (t * t <= n) r = t;
  }
  return r;
}

function classOf(k) {
  return k < 56 ? 0 : k < 140 ? 1 : k < 214 ? 2 : k < 226 ? 3 : k < 244 ? 4 : k < 255 ? 2 : 5;
}

// the shelf's edge for its turn and stroke, Q16
function shelfAt(st) {
  return E0 + ((((st.S8 * (16384 - COS[st.shPh >>> 22])) >> 15)) * 256);
}

// how many coins the deck holds: the feed stops at this many, more for a bigger Pour
function nmaxOf(nq) {
  return 84 + (((nq - 256) * 26) >> 10);
}

// seed the deck with a pile, denser toward the front
function begin(st) {
  st.n = 0;
  st.nf = 0;
  st.nqp = 0;
  st.pend = 0;
  st.relT = 0;
  st.owed = 0;
  st.thr = st.nq * 256;
  st.pacc = 0;
  st.shPh = 0x2a000000;
  st.e16 = shelfAt(st);
  st.sg.fill(0);
  const seeds = nmaxOf(st.nq) - 8;
  for (let i = 0; i < seeds; i++) {
    const k = rnd32() >>> 24;
    const cls = classOf(k);
    const cvv = rnd32() >>> 24;
    const r8 = RAD8[cls] + RV[cvv];
    const rad = r8 * 256;
    let x = 0, y = 0;
    for (let t = 0; t < 4; t++) {
      const q = rnd32();
      x = XMIN + rad + (((q & 0xffff) * (((XMAX - XMIN - 2 * rad) >> 12))) >> 4);
      const w = (65535 - (q >>> 16)) >> 4;
      const f = 65535 - ((w * w) >> 8);
      y = (30 << 16) + f * 76;
      let free = true;
      for (let j = 0; j < st.n && free; j++) {
        const dx = (x - st.cx[j]) >> 8, dy = (y - st.cy[j]) >> 8;
        const rs = ((r8 + RAD8[st.cls[j]] + RV[st.cv[j]]) * 217) >> 8;
        if (dx * dx + dy * dy < rs * rs) free = false;
      }
      if (free) break;
    }
    const n = st.n++;
    st.cx[n] = x;
    st.cy[n] = y;
    st.cvx[n] = 0;
    st.cvy[n] = 0;
    st.cls[n] = cls;
    st.cv[n] = cvv;
    st.cf[n] = 0;
  }
  st.ready = true;
  st.pre = PRE_UPDATES;
}

// the cell of each coin, and the coins of each cell in index order
function build(st) {
  const n = st.n, cell = st.cell, fill = st.fill, ord = st.ord, cc = st.cc;
  cell.fill(0);
  for (let i = 0; i < n; i++) {
    const gx = clampi(((st.cx[i] >> 16) / 10) | 0, 0, GX - 1);
    const gy = clampi(((st.cy[i] >> 16) / 10) | 0, 0, GY - 1);
    const c = gy * GX + gx;
    cc[i] = c;
    cell[c + 1]++;
  }
  for (let c = 0; c < NCELL; c++) {
    cell[c + 1] += cell[c];
    fill[c] = cell[c];
  }
  for (let i = 0; i < n; i++) ord[fill[cc[i]]++] = i;
  for (let i = 0; i < n; i++) st.rad[i] = RAD8[st.cls[i]] + RV[st.cv[i]];
}

// keep a pair of coins for this step's passes when their centres are near enough to touch before it ends
function keep(st, a, b) {
  if (st.np >= PAIRMAX) return;
  const dx = (st.cx[a] - st.cx[b]) >> 8, dy = (st.cy[a] - st.cy[b]) >> 8;
  const rs = st.rad[a] + st.rad[b];
  const lim = rs + PMARG;
  if (dx >= lim || dx <= -lim || dy >= lim || dy <= -lim) return;
  if (dx * dx + dy * dy >= lim * lim) return;
  st.pa[st.np] = a;
  st.pb[st.np] = b;
  st.pr[st.np] = rs;
  st.np++;
}

function keepscan(st, a, c) {
  const a0 = st.cell[c];
  let a1 = st.cell[c + 1];
  if (a1 - a0 > CAPC) a1 = a0 + CAPC;
  for (let ib = a0; ib < a1; ib++) keep(st, a, st.ord[ib]);
}

// the pairs in the order the cells are scanned: each coin with the later ones of its cell and the cells ahead of it
function pairs(st) {
  const cell = st.cell, ord = st.ord;
  st.np = 0;
  for (let c = 0; c < NCELL; c++) {
    const a0 = cell[c], a1 = cell[c + 1];
    if (a0 === a1) continue;
    const gx = c % GX, gy = (c / GX) | 0;
    for (let ia = a0; ia < a1; ia++) {
      const a = ord[ia];
      let m = ia + 1 + CAPC;
      if (m > a1) m = a1;
      for (let ib = ia + 1; ib < m; ib++) keep(st, a, ord[ib]);
      if (gx < GX - 1) keepscan(st, a, c + 1);
      if (gy < GY - 1) {
        if (gx > 0) keepscan(st, a, c + GX - 1);
        keepscan(st, a, c + GX);
        if (gx < GX - 1) keepscan(st, a, c + GX + 1);
      }
    }
  }
}

// push two coins that overlap apart along the line of their centres
function pair(st, k) {
  const cx = st.cx, cy = st.cy, a = st.pa[k], b = st.pb[k], rs = st.pr[k];
  const dx = (cx[a] - cx[b]) >> 8, dy = (cy[a] - cy[b]) >> 8;
  if (dx >= rs || dx <= -rs || dy >= rs || dy <= -rs) return;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rs * rs) return;
  // a gap of two Q8 or less moves nothing: (2 * STIFF) >> 9 is 0
  if (d2 >= (rs - 2) * (rs - 2)) return;
  let ux = dx, uy = dy, dist;
  if (d2 === 0) {
    ux = a > b ? 1 : -1;
    uy = 0;
    dist = 1;
  } else dist = isqrt(d2);
  let corr = ((rs - dist) * STIFF) >> 9;
  if (corr > MAXCORR) corr = MAXCORR;
  const mx = ((ux * corr) / dist) | 0, my = ((uy * corr) / dist) | 0;
  cx[a] += mx * 256;
  cx[b] -= mx * 256;
  cy[a] += my * 256;
  cy[b] -= my * 256;
}

function solve(st) {
  const np = st.np;
  for (let k = 0; k < np; k++) pair(st, k);
}

// a coin that is moving into a touching coin hands it the speed along the line of centres, less what the deck's friction takes in one touch
function pushv(st, k, loss) {
  const cx = st.cx, cy = st.cy, vx = st.cvx, vy = st.cvy, a = st.pa[k], b = st.pb[k];
  const dx = (cx[a] - cx[b]) >> 8, dy = (cy[a] - cy[b]) >> 8;
  const rs = st.pr[k] + 40;
  if (dx >= rs || dx <= -rs || dy >= rs || dy <= -rs) return;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rs * rs || d2 === 0) return;
  // truncating division keeps the order of the two speeds, so a pair that is not closing needs no root
  const da = vx[a] * dx + vy[a] * dy, db = vx[b] * dx + vy[b] * dy;
  if (db <= da) return;
  const dist = isqrt(d2);
  const va = (da / dist) | 0, vb = (db / dist) | 0;
  const s = vb - va;
  if (s <= loss) return;
  const g = s - loss;
  if (vb + va > 0) {
    vx[a] += ((g * dx) / dist) | 0;
    vy[a] += ((g * dy) / dist) | 0;
  } else {
    vx[b] -= ((g * dx) / dist) | 0;
    vy[b] -= ((g * dy) / dist) | 0;
  }
}

function propagate(st, loss) {
  const np = st.np;
  for (let k = 0; k < np; k++) pushv(st, k, loss);
}

function walls(st) {
  const n = st.n;
  for (let i = 0; i < n; i++) {
    const r = st.rad[i] * 256;
    if (st.cx[i] < XMIN + r) st.cx[i] = XMIN + r;
    else if (st.cx[i] > XMAX - r) st.cx[i] = XMAX - r;
    if (st.cy[i] < YMIN + r) st.cy[i] = YMIN + r;
  }
}

// a coin from the slot, falling onto the back of the shelf
function release(st) {
  const r1 = rnd32(), r2 = rnd32();
  const slot = ((r1 & 0xffff) * 3) >> 16;
  const u = (r1 >>> 16) & 255;
  const cls = classOf(r1 >>> 24);
  const cvv = (r2 >>> 8) & 255;
  const rad = (RAD8[cls] + RV[cvv]) * 256;
  let x = SLOTX[slot] * 65536 + u * 2816 - 360448;
  x = clampi(x, XMIN + rad, XMAX - rad);
  let y = (19 + (r2 & 7)) << 16;
  if (y < YMIN + rad) y = YMIN + rad;
  const f = st.nf++;
  st.fx[f] = x;
  st.fy[f] = y;
  st.fd[f] = FALL_STEPS + ((r2 >>> 16) & 7);
  st.ft[f] = st.fd[f];
  st.fcls[f] = cls;
  st.fcv[f] = cvv;
  st.sg[slot] = 255;
}

function step(st) {
  const mu = MU[st.muIdx], tilt = st.tilt16;
  // the shelf follows its cosine, at no more than VEMAX a step
  st.shPh = (st.shPh + STEP_US * SHELF_K) >>> 0;
  let d = shelfAt(st) - st.e16;
  d = d > VEMAX ? VEMAX : d < -VEMAX ? -VEMAX : d;
  st.e16 += d;
  const ve = d, e16 = st.e16;

  const n = st.n;
  const cx = st.cx, cy = st.cy, vx = st.cvx, vy = st.cvy, px = st.px, py = st.py;
  build(st);
  pairs(st);
  for (let i = 0; i < n; i++) {
    let ax = vx[i] + tilt, ay = vy[i];
    ax = ax > mu ? ax - mu : ax < -mu ? ax + mu : 0;
    ay = ay > mu ? ay - mu : ay < -mu ? ay + mu : 0;
    ax -= (ax / 64) | 0;
    ay -= (ay / 64) | 0;
    if (ve > 0 && cy[i] < e16 + LEAD && ay < ve) ay = ve;
    vx[i] = ax;
    vy[i] = ay;
  }
  const loss = (mu * LOSSK) >> 2;
  propagate(st, loss);
  propagate(st, loss);
  for (let i = 0; i < n; i++) {
    const ax = vx[i] > VMAX ? VMAX : vx[i] < -VMAX ? -VMAX : vx[i];
    const ay = vy[i] > VMAX ? VMAX : vy[i] < -VMAX ? -VMAX : vy[i];
    px[i] = cx[i];
    py[i] = cy[i];
    cx[i] += ax;
    cy[i] += ay;
  }
  for (let it = 0; it < ITER; it++) {
    solve(st);
    walls(st);
  }
  for (let i = 0; i < n; i++) {
    let wx = (((cx[i] - px[i]) * 240) / 256) | 0, wy = (((cy[i] - py[i]) * 240) / 256) | 0;
    wx = wx > VMAX ? VMAX : wx < -VMAX ? -VMAX : wx;
    wy = wy > VMAX ? VMAX : wy < -VMAX ? -VMAX : wy;
    vx[i] = wx;
    vy[i] = wy;
    st.cf[i] = st.cf[i] > 10 ? st.cf[i] - 10 : 0;
  }

  // coins whose centre has passed the lip fall into the gap
  let w = 0;
  for (let i = 0; i < n; i++) {
    if (cy[i] >= YLIP && st.nqp < MAXQ) {
      const q = st.nqp++;
      st.qx[q] = cx[i];
      st.qy[q] = cy[i];
      st.qvx[q] = vx[i] >> 1;
      st.qvy[q] = vy[i] > 3000 ? vy[i] : 3000;
      st.qt[q] = 0;
      st.qcls[q] = st.cls[i];
      st.qcv[q] = st.cv[i];
      st.paid++;
      continue;
    }
    if (w !== i) {
      cx[w] = cx[i];
      cy[w] = cy[i];
      vx[w] = vx[i];
      vy[w] = vy[i];
      st.cls[w] = st.cls[i];
      st.cv[w] = st.cv[i];
      st.cf[w] = st.cf[i];
    }
    w++;
  }
  st.n = w;

  // coins that have fallen from the slots land on the shelf
  for (let f = 0; f < st.nf; ) {
    st.ft[f]--;
    if (st.ft[f] <= 0 && st.n < MAXC) {
      const i = st.n++;
      cx[i] = st.fx[f];
      cy[i] = st.fy[f];
      vx[i] = 0;
      vy[i] = 0;
      st.cls[i] = st.fcls[f];
      st.cv[i] = st.fcv[f];
      st.cf[i] = 255;
      for (let g = f; g < st.nf - 1; g++) {
        st.fx[g] = st.fx[g + 1];
        st.fy[g] = st.fy[g + 1];
        st.ft[g] = st.ft[g + 1];
        st.fd[g] = st.fd[g + 1];
        st.fcls[g] = st.fcls[g + 1];
        st.fcv[g] = st.fcv[g + 1];
      }
      st.nf--;
    } else f++;
  }

  // coins in the gap and in the tray
  for (let q = 0; q < st.nqp; ) {
    st.qt[q]++;
    if (st.qt[q] <= PAY_FALL) {
      st.qx[q] += st.qvx[q];
      st.qy[q] += st.qvy[q];
      st.qvy[q] += 700;
    }
    if (st.qt[q] >= PAY_FALL + PAY_GLOW) {
      for (let g = q; g < st.nqp - 1; g++) {
        st.qx[g] = st.qx[g + 1];
        st.qy[g] = st.qy[g + 1];
        st.qvx[g] = st.qvx[g + 1];
        st.qvy[g] = st.qvy[g + 1];
        st.qt[g] = st.qt[g + 1];
        st.qcls[g] = st.qcls[g + 1];
        st.qcv[g] = st.qcv[g + 1];
      }
      st.nqp--;
    } else q++;
  }
  for (let k = 0; k < 3; k++) st.sg[k] = st.sg[k] > 14 ? st.sg[k] - 14 : 0;

  // the feed: coins are owed at a rate that falls as the deck fills
  const total = st.n + st.nf + st.pend;
  const nmax = nmaxOf(st.nq);
  let fr = (nmax - total) * 80;
  fr = fr < 0 ? 0 : fr > 4369 ? 4369 : fr;
  st.owed += fr;
  if (st.owed >= st.thr) {
    st.owed -= st.thr;
    st.pacc += st.nq;
    st.pend += st.pacc >> 8;
    st.pacc &= 255;
    st.thr = st.nq * (192 + (rnd32() & 127));
  }
  if (st.relT > 0) st.relT--;
  if (st.pend > 0 && st.relT === 0 && st.nf < MAXF && st.n + st.nf < MAXC - 4) {
    release(st);
    st.pend--;
    st.relT = REL_STEPS;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const stroke = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const slick = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const pour = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const cant = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.S8 = 1536 + Math.floor((stroke + 1) * 6656);
  st.muIdx = Math.floor(slick * 12 + 0.5);
  st.nq = 256 + Math.floor((pour + 1) * 640);
  const c16 = (cant * 4096) | 0;
  const lean = (c16 < 0 ? -c16 : c16) - 410;
  st.tilt16 = lean <= 0 ? 0 : (c16 < 0 ? -1 : 1) * ((lean * 1085) >> 10);
  if (!st.ready) begin(st);

  const us = Math.round(dt * 1e6);
  st.nL = (st.nL + Math.imul(us, 939)) >>> 0;
  st.nR = (st.nR - Math.imul(us, 553)) >>> 0;
  st.nB = (st.nB + Math.imul(us, 805)) >>> 0;
  st.nF = (st.nF + Math.imul(us, 629)) >>> 0;

  st.acc += us;
  let steps = 0;
  while (st.acc >= STEP_US && steps < MAXSTEP) {
    st.acc -= STEP_US;
    step(st);
    steps++;
  }
  if (st.acc >= STEP_US) st.acc = 0;
  if (st.pre > 0) {
    for (let k = 0; k < PRE_STEPS; k++) step(st);
    st.pre--;
  }
}

// ---- the picture -----------------------------------------------------------------------------

// add light to LEDs round a point, a soft disc of radius r8 (Q8 LED) at strength amt of 256
function glow(fb, cx8, cy8, r8, cr, cg, cb, amt) {
  const r2 = r8 * r8;
  const xa = clampi((cx8 - r8) >> 8, 0, W - 1), xb = clampi((cx8 + r8) >> 8, 0, W - 1);
  const ya = clampi((cy8 - r8) >> 8, 0, H - 1), yb = clampi((cy8 + r8) >> 8, 0, H - 1);
  for (let y = ya; y <= yb; y++) {
    const dy = y * 256 + 128 - cy8;
    for (let x = xa; x <= xb; x++) {
      const dx = x * 256 + 128 - cx8;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      let a = ((r2 - d2) * 256) / r2 | 0;
      a = (a * a) >> 8;
      a = (a * amt) >> 8;
      const p = (y * W + x) * 3;
      const r = fb[p] + ((cr * a) >> 8), g = fb[p + 1] + ((cg * a) >> 8), b = fb[p + 2] + ((cb * a) >> 8);
      fb[p] = r > 255 ? 255 : r;
      fb[p + 1] = g > 255 ? 255 : g;
      fb[p + 2] = b > 255 ? 255 : b;
    }
  }
}

// one coin: centre and radius in Q8 LED, colour kind, variation, flash, dimming; with shad a shadow down and to the right
function drawCoin(fb, cx8, cy8, r8, kind, cv, fl, dim, shad) {
  const AA = 48;
  const ro = r8 + AA, ri = r8 - AA;
  const ro2 = ro * ro, ri2 = ri * ri, span = ro2 - ri2;
  const inv = ((256 * 65536) / span) | 0;
  const r2 = r8 * r8;
  const lr = ((181 * 65536) / r8) | 0;
  const ir = ((1 << 30) / r2) | 0;
  const ext = shad ? 256 : 0;
  const xa = clampi((cx8 - ro - 128) >> 8, 0, W - 1), xb = clampi((cx8 + ro + ext) >> 8, 0, W - 1);
  const ya = clampi((cy8 - ro - 128) >> 8, 0, H - 1), yb = clampi((cy8 + ro + ext) >> 8, 0, H - 1);
  const o = kind * 3;
  for (let y = ya; y <= yb; y++) {
    const dy = y * 256 + 128 - cy8;
    const dy2 = dy * dy;
    const sdy = dy - 256;
    const sdy2 = sdy * sdy;
    for (let x = xa; x <= xb; x++) {
      const dx = x * 256 + 128 - cx8;
      const d2 = dx * dx + dy2;
      const p = (y * W + x) * 3;
      let cov = 0;
      if (d2 < ro2) cov = d2 <= ri2 ? 256 : ((ro2 - d2) * inv) >> 16;
      if (shad && cov < 256) {
        const sdx = dx - 256;
        const sd2 = sdx * sdx + sdy2;
        if (sd2 < ro2) {
          const sc = sd2 <= ri2 ? 256 : ((ro2 - sd2) * inv) >> 16;
          const a = (((sc * 140) >> 8) * (256 - cov)) >> 8;
          const m = 256 - a;
          fb[p] = (fb[p] * m) >> 8;
          fb[p + 1] = (fb[p + 1] * m) >> 8;
          fb[p + 2] = (fb[p + 2] * m) >> 8;
        }
      }
      if (cov === 0) continue;
      const tq = d2 >= r2 ? 256 : (d2 * ir) >> 22;
      const nq = ((-(dx + dy)) * lr) >> 16;
      const z = ZN[tq >> 2];
      let k = (ALB[z] * (256 + ((nq * DKZ[z]) >> 8))) >> 8;
      k = (k * (224 + (cv >> 3))) >> 8;
      let r = (BASE[o] * k) >> 8, g = (BASE[o + 1] * k) >> 8, b = (BASE[o + 2] * k) >> 8;
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      const hl = nq - 110;
      if (hl > 0 && HKZ[z] > 0) {
        const h = (hl * HKZ[z]) >> 8;
        r += ((255 - r) * h) >> 8;
        g += ((255 - g) * h) >> 8;
        b += ((255 - b) * h) >> 8;
      }
      if (fl > 0) {
        r += ((255 - r) * fl) >> 8;
        g += ((255 - g) * fl) >> 8;
        b += ((255 - b) * fl) >> 8;
      }
      if (dim < 256) {
        r = (r * dim) >> 8;
        g = (g * dim) >> 8;
        b = (b * dim) >> 8;
      }
      fb[p] += ((r - fb[p]) * cov) >> 8;
      fb[p + 1] += ((g - fb[p + 1]) * cov) >> 8;
      fb[p + 2] += ((b - fb[p + 2]) * cov) >> 8;
    }
  }
}

// the neon tube's colour at a chase step, with the flicker of its lamp
function tube(pos, fk) {
  const j = (pos & 255) * 3;
  return [(NEON[j] * fk) >> 8, (NEON[j + 1] * fk) >> 8, (NEON[j + 2] * fk) >> 8];
}

function paint(st, fb) {
  const e8 = st.e16 >> 8;
  const fi = st.nF >>> 22;
  for (let y = 0; y < H; y++) {
    let p = y * W * 3;
    if (y < 15) {
      const r = BOX[y * 3], g = BOX[y * 3 + 1], b = BOX[y * 3 + 2];
      for (let x = 0; x < W; x++, p += 3) {
        fb[p] = r;
        fb[p + 1] = g;
        fb[p + 2] = b;
      }
    } else if (y < 110) {
      const o = e8 - (y * 256 + 128);
      const dr = DECK[y * 3], dg = DECK[y * 3 + 1], db = DECK[y * 3 + 2];
      const sr = SHELF[y * 3], sg = SHELF[y * 3 + 1], sb = SHELF[y * 3 + 2];
      let r, g, b, lift = 1, brass = false;
      if (o >= 768 && y < 108) {
        const gv = o % 3072 < 512 ? 214 : 256;
        r = (sr * gv) >> 8;
        g = (sg * gv) >> 8;
        b = (sb * gv) >> 8;
        lift = 2;
      } else if (o > 0 && y < 108) {
        const kb = (768 - o) >> 8;
        r = BRASS[kb * 3];
        g = BRASS[kb * 3 + 1];
        b = BRASS[kb * 3 + 2];
        brass = true;
      } else if (o > -256 && y < 108) {
        const wgt = o + 256;
        r = (((dr * 150) >> 8) * (256 - wgt) + BRASS[6] * wgt) >> 8;
        g = (((dg * 150) >> 8) * (256 - wgt) + BRASS[7] * wgt) >> 8;
        b = (((db * 150) >> 8) * (256 - wgt) + BRASS[8] * wgt) >> 8;
        brass = true;
      } else {
        let sh = 256;
        if (o > -1280 && y < 108) sh = 150 + (((-o - 256) * 106) >> 10);
        r = (dr * sh) >> 8;
        g = (dg * sh) >> 8;
        b = (db * sh) >> 8;
      }
      p += 12;
      for (let x = 4; x < 60; x++, p += 3) {
        const a = brass ? 0 : lift * XA[x];
        fb[p] = r + a;
        fb[p + 1] = g + a;
        fb[p + 2] = b + a;
      }
    } else {
      const r = y < 116 ? 3 : TRAY[y * 3], g = y < 116 ? 4 : TRAY[y * 3 + 1], b = y < 116 ? 8 : TRAY[y * 3 + 2];
      for (let x = 0; x < W; x++, p += 3) {
        fb[p] = (r * XV[x]) >> 8;
        fb[p + 1] = (g * XV[x]) >> 8;
        fb[p + 2] = (b * XV[x]) >> 8;
      }
    }
  }

  // the rails, each with a neon tube that chases along it
  const oL = st.nL >>> 24, oR = st.nR >>> 24, oB = st.nB >>> 24;
  for (let y = 0; y < 110; y++) {
    const lamp = y >> 4;
    const tl = tube(y * 4 + oL, FLK[(fi + lamp * 131) & 1023]);
    const tr = tube(y * 4 + oR, FLK[(fi + lamp * 131 + 477) & 1023]);
    let p = y * W * 3;
    const lit = (q, r, g, b) => {
      fb[q] = r > 255 ? 255 : r;
      fb[q + 1] = g > 255 ? 255 : g;
      fb[q + 2] = b > 255 ? 255 : b;
    };
    lit(p, 52 + ((tl[0] * 40) >> 8), 64 + ((tl[1] * 40) >> 8), 92 + ((tl[2] * 40) >> 8));
    lit(p + 3, tl[0], tl[1], tl[2]);
    lit(p + 6, tl[0], tl[1], tl[2]);
    lit(p + 9, 14 + ((tl[0] * 50) >> 8), 20 + ((tl[1] * 50) >> 8), 34 + ((tl[2] * 50) >> 8));
    lit(p + 12, fb[p + 12] + ((tl[0] * 24) >> 8), fb[p + 13] + ((tl[1] * 24) >> 8), fb[p + 14] + ((tl[2] * 24) >> 8));
    const q = p + 59 * 3;
    lit(q, fb[q] + ((tr[0] * 24) >> 8), fb[q + 1] + ((tr[1] * 24) >> 8), fb[q + 2] + ((tr[2] * 24) >> 8));
    lit(q + 3, 50 + ((tr[0] * 50) >> 8), 66 + ((tr[1] * 50) >> 8), 96 + ((tr[2] * 50) >> 8));
    lit(q + 6, tr[0], tr[1], tr[2]);
    lit(q + 9, tr[0], tr[1], tr[2]);
    lit(q + 12, 9 + ((tr[0] * 30) >> 8), 12 + ((tr[1] * 30) >> 8), 22 + ((tr[2] * 30) >> 8));
  }

  // the neon strip across the foot of the back box, rows 11 and 12
  for (let x = 4; x < 60; x++) {
    const tb = tube(x * 4 + oB, FLK[(fi + (x >> 4) * 97 + 211) & 1023]);
    for (let y = 11; y < 13; y++) {
      const q = (y * W + x) * 3;
      fb[q] = tb[0];
      fb[q + 1] = tb[1];
      fb[q + 2] = tb[2];
    }
    for (let y = 10; y < 14; y += 3) {
      const q = (y * W + x) * 3;
      const r = fb[q] + ((tb[0] * 44) >> 8), g = fb[q + 1] + ((tb[1] * 44) >> 8), b = fb[q + 2] + ((tb[2] * 44) >> 8);
      fb[q] = r > 255 ? 255 : r;
      fb[q + 1] = g > 255 ? 255 : g;
      fb[q + 2] = b > 255 ? 255 : b;
    }
  }

  // the three drop slots
  for (let s = 0; s < 3; s++) {
    const g = st.sg[s];
    for (let y = 4; y < 10; y++)
      for (let x = SLOTX[s] - 6; x < SLOTX[s] + 6; x++) {
        const q = (y * W + x) * 3;
        const a = (g * (y + 2)) >> 4;
        const r = 2 + ((255 * a) >> 9), gg = 2 + ((170 * a) >> 9), b = 6 + ((60 * a) >> 9);
        fb[q] = r > 255 ? 255 : r;
        fb[q + 1] = gg > 255 ? 255 : gg;
        fb[q + 2] = b > 255 ? 255 : b;
      }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  paint(st, fb);

  // light in the tray and at the lip where coins have gone over
  for (let q = 0; q < st.nqp; q++) {
    const t = st.qt[q];
    const x8 = st.qx[q] >> 8;
    if (t < 12) glow(fb, x8, 110 * 256, 1100, 255, 220, 140, (12 - t) * 20);
    if (t >= PAY_FALL) {
      const u = t - PAY_FALL;
      glow(fb, x8, 121 * 256, 2200, 255, 150, 30, 256 - ((u * 256) / PAY_GLOW | 0));
    }
  }

  // the coins on the deck, the newest on top
  for (let i = 0; i < st.n; i++) {
    const c = st.cls[i];
    drawCoin(fb, st.cx[i] >> 8, st.cy[i] >> 8, RAD8[c] + RV[st.cv[i]], KIND[c], st.cv[i], st.cf[i], 256, true);
  }

  // coins falling from the slot, large at first
  for (let f = 0; f < st.nf; f++) {
    const u = 256 - ((st.ft[f] * 256) / st.fd[f] | 0);
    const y8 = 7 * 256 + ((((st.fy[f] >> 8) - 7 * 256) * ((u * u) >> 8)) >> 8);
    const c = st.fcls[f];
    const r8 = ((RAD8[c] + RV[st.fcv[f]]) * (340 - ((84 * u) >> 8))) >> 8;
    drawCoin(fb, st.fx[f] >> 8, y8, r8, KIND[c], st.fcv[f], 0, 256, false);
  }

  // coins in the gap, shrinking into the dark, and in the tray
  for (let q = 0; q < st.nqp; q++) {
    const t = st.qt[q];
    const c = st.qcls[q];
    if (t < PAY_FALL) {
      const u = (t * 256 / PAY_FALL) | 0;
      drawCoin(fb, st.qx[q] >> 8, st.qy[q] >> 8, ((RAD8[c] + RV[st.qcv[q]]) * (256 - ((90 * u) >> 8))) >> 8, KIND[c], st.qcv[q], 0, 256 - ((190 * u) >> 8), false);
    } else if (t < PAY_FALL + 14) {
      const u = t - PAY_FALL;
      drawCoin(fb, st.qx[q] >> 8, st.qy[q] >> 8, ((RAD8[c] + RV[st.qcv[q]]) * 166) >> 8, KIND[c], st.qcv[q], 200 - u * 14, 256 - ((u * 256) / 14 | 0), false);
    }
  }

  for (let y = 0; y < H; y++) {
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
}
