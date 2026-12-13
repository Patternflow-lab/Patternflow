// ===== Patternflow pattern =====
// Title:   Attrition
// Family:  attrition
// Idea:    Stones carried down the tall panel knock together, and every knock takes a flat chip off each stone at the point that stood out furthest toward the other, so the angular rocks that fall in at the top are worn smaller and rounder on the way and leave at the bottom as round pebbles, while each cut goes deeper into the bands, layers or veins inside them and now and then a hard knock cracks a stone in two.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 445; corners knocked off one chip at a time as in Smoothing a rock by chipping (P. L. Krapivsky and S. Redner, 2007), and stones that get smaller and rounder downstream (Sternberg's law, 1875)
// Round:   445
// ===============================
// @matrix 64x128
// @knobs Chips=-1..1, Stone=0..2, Breaks=-1..1, Crowd=-1..1
//
// Knob 1: Chips. How deep a chip goes: at -1 a knock takes one deep slice, so the stones stay cut gems with a few broad flat faces all the way down; at 0 they wear from blocks to rounded pebbles on the way; at 1 a knock takes a few thin chips round the contact, wear goes where a stone curves most, and the stones are round within a third of the panel.
// Knob 2: Stone. What the stones are made of, and so how they come and how they break: at 0 dark blocks crossed by white veins, which crack along a vein; at 1 layered stone in bands of sand, rust and cream, which comes as thin slabs and parts along its beds; at 2 agate, blocks broken out of nodules so their rings cross them as arcs. Between two, the colours are half one and half the other.
// Knob 3: Breaks. How often a hard knock cracks a stone: at -1 never, so every stone only wears; at 0 a crack runs through a big stone now and then and splits it in two; at 1 most hard knocks split the bigger stone, and the panel fills with fresh broken pieces.
// Knob 4: Crowd. How much rock the current carries: at -1 a few stones fall alone and seldom touch; at 0 enough to cover about a quarter of the panel; at 1 the stones are packed so close that they knock all the time, and the blocks that fall in are smaller.

const W = 64;
const H = 128;
const N = W * H;
const TICK = 16667; // microseconds a step, 60 a second
const K = 64; // radii a stone, one every 1024 65536ths of a turn
const MAXS = 40;
const MAXF = 64;
const PRE = 3600; // steps the river runs before the first frame
const MINR = 160; // the smallest radius a chip leaves, 256ths of an LED
const E = 70; // what is left of the closing speed after a knock, out of 256
const RUN = 1600; // distance between grinds, 4096ths of an LED: eight steps at the top of the stream

// the arctangent, 65536ths of a turn, of i/256 for i 0..256
// prettier-ignore
const ATN = [0, 41, 81, 122, 163, 204, 244, 285, 326, 367, 407, 448, 489, 529, 570, 610, 651, 692, 732, 773, 813, 854, 894, 935, 975, 1015, 1056, 1096, 1136, 1177, 1217, 1257, 1297, 1337, 1377, 1417, 1457, 1497, 1537, 1577, 1617, 1656, 1696, 1736, 1775, 1815, 1854, 1894, 1933, 1973, 2012, 2051, 2090, 2129, 2168, 2207, 2246, 2285, 2324, 2363, 2401, 2440, 2478, 2517, 2555, 2594, 2632, 2670, 2708, 2746, 2784, 2822, 2860, 2897, 2935, 2973, 3010, 3047, 3085, 3122, 3159, 3196, 3233, 3270, 3307, 3344, 3380, 3417, 3453, 3490, 3526, 3562, 3599, 3635, 3670, 3706, 3742, 3778, 3813, 3849, 3884, 3920, 3955, 3990, 4025, 4060, 4095, 4129, 4164, 4199, 4233, 4267, 4302, 4336, 4370, 4404, 4438, 4471, 4505, 4539, 4572, 4605, 4639, 4672, 4705, 4738, 4771, 4803, 4836, 4869, 4901, 4933, 4966, 4998, 5030, 5062, 5094, 5125, 5157, 5188, 5220, 5251, 5282, 5313, 5344, 5375, 5406, 5437, 5467, 5498, 5528, 5559, 5589, 5619, 5649, 5679, 5708, 5738, 5768, 5797, 5826, 5856, 5885, 5914, 5943, 5972, 6000, 6029, 6058, 6086, 6114, 6142, 6171, 6199, 6227, 6254, 6282, 6310, 6337, 6365, 6392, 6419, 6446, 6473, 6500, 6527, 6554, 6580, 6607, 6633, 6660, 6686, 6712, 6738, 6764, 6790, 6815, 6841, 6867, 6892, 6917, 6943, 6968, 6993, 7018, 7043, 7068, 7092, 7117, 7141, 7166, 7190, 7214, 7238, 7262, 7286, 7310, 7334, 7358, 7381, 7405, 7428, 7451, 7475, 7498, 7521, 7544, 7566, 7589, 7612, 7635, 7657, 7679, 7702, 7724, 7746, 7768, 7790, 7812, 7834, 7856, 7877, 7899, 7920, 7942, 7963, 7984, 8005, 8026, 8047, 8068, 8089, 8110, 8131, 8151, 8172, 8192];

// chip depth in 256ths of an LED at nine places on Chips
const CHIP = [420, 330, 260, 200, 150, 112, 84, 60, 42];

// the agates, five of them: deep, middle, light, and the milky line between rings
// prettier-ignore
const AGATE = [
  150, 34, 18, 232, 92, 36, 255, 196, 140, 255, 238, 220,
  30, 58, 150, 84, 136, 236, 196, 220, 255, 236, 244, 255,
  26, 96, 64, 96, 186, 110, 206, 244, 196, 232, 250, 232,
  84, 32, 140, 164, 92, 220, 232, 200, 255, 246, 234, 255,
  150, 80, 14, 236, 164, 48, 255, 226, 150, 255, 246, 216,
];
// layered stone, four beds each
// prettier-ignore
const STRATA = [
  236, 176, 112, 196, 86, 52, 246, 226, 186, 150, 104, 70,
  212, 150, 70, 244, 220, 170, 176, 74, 58, 120, 140, 96,
  246, 214, 160, 184, 112, 82, 232, 180, 120, 116, 84, 70,
  200, 120, 90, 240, 200, 150, 160, 160, 110, 230, 150, 70,
  250, 232, 196, 210, 140, 92, 140, 96, 76, 236, 170, 120,
];
// veined stone: the stone, a second stone it is mottled with, and its vein
// prettier-ignore
const VEIN = [
  70, 84, 112, 100, 112, 140, 250, 244, 230,
  64, 104, 90, 92, 130, 110, 246, 250, 236,
  120, 70, 62, 150, 96, 80, 255, 236, 220,
  80, 78, 92, 110, 104, 120, 236, 240, 255,
  52, 76, 104, 84, 112, 136, 255, 246, 210,
];

// sine in Q15, 4096 steps a turn and one more, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4097);
{
  const ONE = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / ONE);
    let t = ONE - Math.floor(x2 / 72);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 42);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 20);
    t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / 6);
    SIN[i] = Math.min(32767, Math.floor((Math.floor((x * t) / ONE) + 256) / 512));
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
  SIN[4096] = SIN[0];
}
// the sine of a in 65536ths of a turn, Q15, read between table steps
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}
// the square root of i LED squared, 16ths of an LED, for i 0..1024
const SQ = new Int32Array(1026);
for (let i = 0; i <= 1025; i++) SQ[i] = isqrt(i * 256);
// 2^20 / m, for the arctangent's ratio without a division
const INV = new Int32Array(1025);
for (let m = 1; m <= 1024; m++) INV[m] = Math.floor(1048576 / m);
// sqrt(1 - i/256), Q8: the height of a dome at a squared radius
const SQ1M = new Int32Array(257);
for (let i = 0; i <= 256; i++) SQ1M[i] = isqrt((256 - i) * 256);
// a polished highlight, (i/256)^24 out of 255
const SPEC = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const v2 = (i * i) >> 8;
  const v4 = (v2 * v2) >> 8;
  const v8 = (v4 * v4) >> 8;
  const v16 = (v8 * v8) >> 8;
  const v32 = (v16 * v16) >> 8;
  SPEC[i] = (((v32 * v16) >> 8) * 200) >> 8;
}
// a stone is shaded as a dome over its outline: its light and highlight at each place, by how far across from the centre to the rim the LED sits each way, in 32nds
const LIT = new Int32Array(65 * 65);
const SHN = new Int32Array(65 * 65);
for (let j = 0; j <= 64; j++) {
  for (let i = 0; i <= 64; i++) {
    const ux = i * 8 - 256;
    const uy = j * 8 - 256;
    let u2 = (ux * ux + uy * uy) >> 4;
    if (u2 > 4095) u2 = 4095;
    const nz = SQ1M[u2 >> 4];
    let lam = (-108 * ux - 141 * uy + 184 * nz) >> 8;
    if (lam < 0) lam = 0;
    if (lam > 256) lam = 256;
    let sd = (-61 * ux - 80 * uy + 235 * nz) >> 8;
    if (sd < 0) sd = 0;
    if (sd > 256) sd = 256;
    LIT[j * 65 + i] = 150 + ((lam * 106) >> 8);
    SHN[j * 65 + i] = SPEC[sd];
  }
}

// the bed's colour at each brightness of its lines of light, 0..76
const BEDC = new Int32Array(77 * 3);
for (let c = 0; c <= 76; c++) {
  BEDC[c * 3] = 3 + ((c * 3) >> 3);
  BEDC[c * 3 + 1] = 8 + ((c * 6) >> 3);
  BEDC[c * 3 + 2] = 14 + c;
}
// how far an agate's rings wander from round, 16ths of an LED, for each palette at each of a stone's 64 directions
const WOB = new Int32Array(5 * K);
for (let p = 0; p < 5; p++) for (let k = 0; k < K; k++) WOB[p * K + k] = (sinQ(k * 3072 + p * 9000) * 10 + sinQ(k * 5120 + p * 4000) * 6) >> 15;

// the direction of (x, y), 65536ths of a turn; |x| and |y| up to 1024
function atanQ(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) {
    let q = (ay * INV[ax]) >> 12;
    if (q > 256) q = 256;
    a = ATN[q];
  } else {
    let q = (ax * INV[ay]) >> 12;
    if (q > 256) q = 256;
    a = 16384 - ATN[q];
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}
// the same for any size, with a division
function atanD(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a = ax >= ay ? ATN[Math.trunc((ay * 256) / ax)] : 16384 - ATN[Math.trunc((ax * 256) / ay)];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    t: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 0,
    nch: 1,
    sand: 0,
    used: new Int32Array(MAXS),
    x: new Int32Array(MAXS), // 4096ths of an LED
    y: new Int32Array(MAXS),
    vx: new Int32Array(MAXS), // 4096ths of an LED a step
    vy: new Int32Array(MAXS),
    a: new Int32Array(MAXS), // 65536ths of a turn
    w: new Int32Array(MAXS), // 16ths of that a step
    R: new Int32Array(MAXS * K), // 256ths of an LED
    rmax: new Int32Array(MAXS),
    mean: new Int32Array(MAXS),
    mass: new Int32Array(MAXS),
    thin: new Int32Array(MAXS), // the narrowest it is across, 256ths of an LED
    IR: new Int32Array(MAXS * K),
    dirty: new Int32Array(MAXS),
    pal: new Int32Array(MAXS),
    box: new Int32Array(MAXS), // the rings' centre, 16ths of an LED in the stone's frame
    boy: new Int32Array(MAXS),
    bf: new Int32Array(MAXS), // bands an LED, 256ths
    ba: new Int32Array(MAXS), // the beds' and veins' direction
    vo: new Int32Array(MAXS * 2), // the veins' offsets, 16ths of an LED
    crk: new Int32Array(MAXS), // steps until a crack splits the stone
    ca: new Int32Array(MAXS), // the crack's normal, in the stone's frame
    co: new Int32Array(MAXS), // the crack's offset, 256ths of an LED
    fresh: new Int32Array(MAXS), // the glow of a new break face
    run: new Int32Array(MAXS), // how far the stone has ridden since the bed last ground it
    fx: new Int32Array(MAXF),
    fy: new Int32Array(MAXF),
    fvx: new Int32Array(MAXF),
    fvy: new Int32Array(MAXF),
    fl: new Int32Array(MAXF),
    fr: new Int32Array(MAXF),
    fg: new Int32Array(MAXF),
    fb: new Int32Array(MAXF),
    // working polygons for a split
    px: new Int32Array(K + 8),
    py: new Int32Array(K + 8),
    qx: new Int32Array(K + 8),
    qy: new Int32Array(K + 8),
    // the bed's column sines and cosines
    SX1: new Int32Array(W),
    CX1: new Int32Array(W),
    SX2: new Int32Array(W),
    CX2: new Int32Array(W),
    half: 0,
    // what the flakes cover, put back before the next frame
    uq: new Int32Array(MAXF),
    ur: new Int32Array(MAXF),
    ug: new Int32Array(MAXF),
    ub: new Int32Array(MAXF),
    nund: 0,
    cool: 0,
    surge: 0,
    surgeT: 0,
    flow: 0,
    OUT: new Uint8Array(N * 3),
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// how far stone s reaches in direction th, 256ths of an LED
function support(st, s, th) {
  const R = st.R;
  const o = s * K;
  const rel = st.a[s] - th;
  let best = -1;
  for (let k = 0; k < K; k++) {
    const v = R[o + k] * cosQ(k * 1024 + rel);
    if (v > best) best = v;
  }
  return best >> 15;
}

function measureStone(st, s) {
  const R = st.R;
  const o = s * K;
  let mx = 0;
  let sum = 0;
  let sq = 0;
  let thin = 1 << 30;
  for (let k = 0; k < K; k++) {
    const r = R[o + k];
    if (r > mx) mx = r;
    sum += r;
    sq += (r * r) >> 8;
    if (k < K / 2 && r + R[o + k + K / 2] < thin) thin = r + R[o + k + K / 2];
  }
  st.thin[s] = thin;
  st.rmax[s] = mx;
  st.mean[s] = sum >> 6;
  st.mass[s] = (sq >> 6) + 1;
  st.dirty[s] = 1;
}

// a flat chip off stone s at its furthest point in direction th, depth deep below that point
function chip(st, s, th, deep) {
  const h = support(st, s, th);
  let c = h - deep;
  if (c < MINR) c = MINR;
  if (c >= h) return;
  const R = st.R;
  const o = s * K;
  const rel = st.a[s] - th;
  for (let k = 0; k < K; k++) {
    const cs = cosQ(k * 1024 + rel);
    if (cs > 600) {
      const lim = Math.trunc((c * 32768) / cs);
      if (R[o + k] > lim) R[o + k] = lim;
    }
  }
  measureStone(st, s);
}

// what a knock takes: one slice when the chips are deep, a few thin ones round the contact when they are thin
function knock(st, s, th, deep) {
  const n = st.nch;
  for (let j = 0; j < n; j++) chip(st, s, th + (2 * j - (n - 1)) * 1400, deep);
}

function flake(st, x, y, vx, vy, r, g, b) {
  for (let f = 0; f < MAXF; f++) {
    if (st.fl[f] > 0) continue;
    st.fx[f] = x;
    st.fy[f] = y;
    st.fvx[f] = vx;
    st.fvy[f] = vy;
    st.fl[f] = 255;
    st.fr[f] = r;
    st.fg[f] = g;
    st.fb[f] = b;
    return;
  }
}

// the colour a stone shows near its rim, for the flakes a chip throws
function rimColour(st, s) {
  const p = st.pal[s];
  const type = st.k2 >> 12;
  if (type >= 2) return [AGATE[p * 12 + 6], AGATE[p * 12 + 7], AGATE[p * 12 + 8]];
  if (type === 1) return [STRATA[p * 12], STRATA[p * 12 + 1], STRATA[p * 12 + 2]];
  return [VEIN[p * 9 + 3], VEIN[p * 9 + 4], VEIN[p * 9 + 5]];
}

function chipFlakes(st, s, th, h) {
  const nx = cosQ(th);
  const ny = sinQ(th);
  const cx = st.x[s] + ((h * nx) >> 11);
  const cy = st.y[s] + ((h * ny) >> 11);
  const c = rimColour(st, s);
  const n = 2 + rndInt(st, 2);
  for (let i = 0; i < n; i++) {
    const side = rndInt(st, 2) ? 1 : -1;
    const sp = 60 + rndInt(st, 120);
    flake(st, cx, cy, st.vx[s] + side * ((-ny * sp) >> 15) + ((nx * sp) >> 16), st.vy[s] + side * ((nx * sp) >> 15) + ((ny * sp) >> 16), c[0], c[1], c[2]);
  }
}

function freeSlot(st) {
  for (let s = 0; s < MAXS; s++) if (!st.used[s]) return s;
  return -1;
}

// a new block of rock: a disc broken by a few deep cuts
function spawn(st) {
  const s = freeSlot(st);
  if (s < 0) return false;
  const big = st.k4 > 2048 ? 8 : 10;
  const r0 = big * 256 + rndInt(st, 5 * 256);
  const y = -((r0 >> 8) + 2) * 4096;
  // three tries for a clear place across the top
  let x = -1;
  for (let tries = 0; tries < 3 && x < 0; tries++) {
    const cx = (12 + rndInt(st, 40)) * 4096;
    let clear = true;
    for (let q = 0; q < MAXS && clear; q++) {
      if (!st.used[q]) continue;
      const dx = (st.x[q] - cx) >> 8;
      const dy = (st.y[q] - y) >> 8;
      const lim = (st.rmax[q] + (r0 >> 1)) >> 4;
      if (dx * dx + dy * dy < lim * lim) clear = false;
    }
    if (clear) x = cx;
  }
  if (x < 0) return false;
  st.used[s] = 1;
  st.x[s] = x;
  st.y[s] = y;
  st.vx[s] = 0;
  st.vy[s] = st.flow;
  st.a[s] = 0;
  st.w[s] = rndInt(st, 161) - 80;
  const o = s * K;
  for (let k = 0; k < K; k++) st.R[o + k] = r0;
  measureStone(st, s);
  st.ba[s] = rndInt(st, 65536);
  // what the rock is decides the block: layered rock comes off its bed as a thin slab, veined rock and agate as blocks
  const kind = (st.k2 + 2048) >> 12;
  if (kind === 1) {
    chip(st, s, st.ba[s], (r0 * (110 + rndInt(st, 40))) >> 8);
    chip(st, s, st.ba[s] + 32768, (r0 * (110 + rndInt(st, 40))) >> 8);
    const cuts = 2 + rndInt(st, 3);
    for (let i = 0; i < cuts; i++) {
      const th = rndInt(st, 65536);
      chip(st, s, th, (r0 * (30 + rndInt(st, 70))) >> 8);
    }
  } else {
    const th0 = rndInt(st, 65536);
    chip(st, s, th0, (r0 * (40 + rndInt(st, 80))) >> 8);
    chip(st, s, th0 + 32768, (r0 * (40 + rndInt(st, 80))) >> 8);
    const cuts = 3 + rndInt(st, 4);
    for (let i = 0; i < cuts; i++) {
      const th = rndInt(st, 65536);
      chip(st, s, th, (r0 * (30 + rndInt(st, 90))) >> 8);
    }
  }
  st.a[s] = rndInt(st, 65536);
  st.pal[s] = rndInt(st, 5);
  if (kind === 2) {
    // an agate block is a piece broken out of a nodule, so its rings centre off to one side and cross it as arcs
    const ra = rndInt(st, 65536);
    const rd = ((r0 >> 4) * (128 + rndInt(st, 160))) >> 8;
    st.box[s] = (rd * cosQ(ra)) >> 15;
    st.boy[s] = (rd * sinQ(ra)) >> 15;
  } else {
    const third = Math.trunc((r0 >> 4) / 3);
    st.box[s] = rndInt(st, third * 2 + 1) - third;
    st.boy[s] = rndInt(st, third * 2 + 1) - third;
  }
  st.bf[s] = 44 + rndInt(st, 24);
  st.vo[s * 2] = rndInt(st, r0 >> 4) - (r0 >> 5);
  st.vo[s * 2 + 1] = rndInt(st, r0 >> 4) - (r0 >> 5);
  st.crk[s] = 0;
  st.fresh[s] = 0;
  st.run[s] = 0;
  return true;
}

// split stone s along its crack into two stones
function split(st, s) {
  const R = st.R;
  const o = s * K;
  const px = st.px;
  const py = st.py;
  for (let k = 0; k < K; k++) {
    px[k] = (R[o + k] * cosQ(k * 1024)) >> 15;
    py[k] = (R[o + k] * sinQ(k * 1024)) >> 15;
  }
  const nx = cosQ(st.ca[s]);
  const ny = sinQ(st.ca[s]);
  const off = st.co[s];
  const pa = st.a[s];
  const ca = cosQ(pa);
  const sa = sinQ(pa);
  const ox = st.x[s];
  const oy = st.y[s];
  const ovx = st.vx[s];
  const ovy = st.vy[s];
  const ow = st.w[s];
  const opal = st.pal[s];
  const obox = st.box[s];
  const oboy = st.boy[s];
  const obf = st.bf[s];
  const oba = st.ba[s];
  const ov0 = st.vo[s * 2];
  const ov1 = st.vo[s * 2 + 1];
  st.used[s] = 0;
  for (let side = 1; side >= -1; side -= 2) {
    // clip the polygon to one side of the crack
    const qx = st.qx;
    const qy = st.qy;
    let m = 0;
    for (let i = 0; i < K; i++) {
      const j = (i + 1) & (K - 1);
      const dp = side * (((px[i] * nx + py[i] * ny) >> 15) - off);
      const dq = side * (((px[j] * nx + py[j] * ny) >> 15) - off);
      if (dp >= 0) {
        qx[m] = px[i];
        qy[m] = py[i];
        m++;
      }
      if (dp >= 0 !== dq >= 0) {
        qx[m] = px[i] + Math.trunc(((px[j] - px[i]) * dp) / (dp - dq));
        qy[m] = py[i] + Math.trunc(((py[j] - py[i]) * dp) / (dp - dq));
        m++;
      }
    }
    if (m < 3) continue;
    // its centre
    let a2 = 0;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < m; i++) {
      const j = i + 1 < m ? i + 1 : 0;
      const cr = qx[i] * qy[j] - qx[j] * qy[i];
      a2 += cr;
      sx += (qx[i] + qx[j]) * cr;
      sy += (qy[i] + qy[j]) * cr;
    }
    if (a2 < 0) a2 = -a2, (sx = -sx), (sy = -sy);
    if (a2 < 2 * 65536 * 2) continue; // under two LEDs square
    const cx = Math.trunc(sx / (3 * a2));
    const cy = Math.trunc(sy / (3 * a2));
    const t = freeSlot(st);
    if (t < 0) break;
    // its radii from the new centre
    const to = t * K;
    let last = 256;
    for (let k = 0; k < K; k++) {
      const ux = cosQ(k * 1024);
      const uy = sinQ(k * 1024);
      let hit = -1;
      for (let i = 0; i < m && hit < 0; i++) {
        const j = i + 1 < m ? i + 1 : 0;
        const ex = qx[j] - qx[i];
        const ey = qy[j] - qy[i];
        const den = ux * ey - uy * ex;
        if (den === 0) continue;
        const wx = qx[i] - cx;
        const wy = qy[i] - cy;
        const tn = wx * ey - wy * ex;
        const sn = wx * uy - wy * ux;
        if (den > 0 ? tn > 0 && sn >= 0 && sn <= den : tn < 0 && sn <= 0 && sn >= den) hit = Math.trunc((tn * 32768) / den);
      }
      if (hit < MINR) hit = hit < 0 ? last : MINR;
      st.R[to + k] = hit;
      last = hit;
    }
    st.used[t] = 1;
    st.x[t] = ox + ((cx * ca - cy * sa) >> 11);
    st.y[t] = oy + ((cx * sa + cy * ca) >> 11);
    const wnx = (nx * ca - ny * sa) >> 15;
    const wny = (nx * sa + ny * ca) >> 15;
    st.vx[t] = ovx + ((side * wnx * 90) >> 15);
    st.vy[t] = ovy + ((side * wny * 90) >> 15);
    st.a[t] = pa;
    st.w[t] = ow + side * 120;
    st.pal[t] = opal;
    st.box[t] = obox - (cx >> 4);
    st.boy[t] = oboy - (cy >> 4);
    st.bf[t] = obf;
    st.ba[t] = oba;
    // the veins keep their place in the stone: shift their offsets by the new centre
    const bc = cosQ(oba);
    const bs = sinQ(oba);
    st.vo[t * 2] = ov0 - (((cx >> 4) * bc + (cy >> 4) * bs) >> 15);
    st.vo[t * 2 + 1] = ov1 - (((cx >> 4) * -bs + (cy >> 4) * bc) >> 15);
    st.crk[t] = 0;
    st.fresh[t] = 255;
    st.run[t] = 0;
    measureStone(st, t);
  }
}

function step(st) {
  // every use of the step count goes through a sine of 65536 steps a turn, so it wraps there
  st.t = (st.t + 1) & 65535;
  const t = st.t;
  // the current: a slow swell, a slower one, and now and then a surge
  if (st.surgeT > 0) st.surgeT--;
  else if (rndInt(st, 5400) === 0) st.surgeT = 300 + rndInt(st, 240);
  st.surge += ((st.surgeT > 0 ? 256 : 0) - st.surge) >> 5;
  st.flow = 190 + ((sinQ(t * 23) * 30) >> 15) + ((sinQ(t * 9 + 20000) * 22) >> 15) + ((st.surge * 150) >> 8);
  const ki = st.k1 + 4096;
  const ci = ki >> 10;
  const chipDeep = ci >= 8 ? CHIP[8] : CHIP[ci] + (((CHIP[ci + 1] - CHIP[ci]) * (ki & 1023)) >> 10);
  st.nch = 1 + (((st.k1 + 4096) * 4) >> 13);
  const u = (st.k1 + 4096) >> 8;
  st.sand = (u * u) >> 6;
  const want = 8 + (((st.k4 + 4096) * 18) >> 13);
  const breakP = st.k3 <= -4096 ? 0 : ((st.k3 + 4096) * 200) >> 13; // out of 256 a hard knock
  for (let s = 0; s < MAXS; s++) {
    if (!st.used[s]) continue;
    // smaller stones ride faster, and the stream slows downstream and drops what it carries
    const ly = st.y[s] >> 12;
    const fac = 256 + ((2560 - st.mean[s]) >> 5);
    const lc = ly < 0 ? 0 : ly > H - 1 ? H - 1 : ly;
    const tvy = (((st.flow * fac) >> 8) * (256 - ((lc * 112) >> 7))) >> 8;
    const tvx = (sinQ(ly * 700 + t * 31 + s * 9000) * 40 + sinQ(ly * 1900 - t * 17) * 22) >> 15;
    st.vx[s] += (tvx - st.vx[s]) >> 6;
    st.vy[s] += (tvy - st.vy[s]) >> 6;
    st.x[s] += st.vx[s];
    st.y[s] += st.vy[s];
    st.a[s] = (st.a[s] + (st.w[s] >> 4)) & 65535;
    st.w[s] -= st.w[s] >> 7;
    if (st.fresh[s] > 0) st.fresh[s] -= 4;
    if (st.fresh[s] < 0) st.fresh[s] = 0;
    // an eddy throws the stone sideways or holds it back
    if (rndInt(st, 100) === 0) {
      st.vx[s] += rndInt(st, 321) - 160;
      st.vy[s] += rndInt(st, 241) - 120;
    }
    // gravel under the stone knocks a small chip off a corner now and then
    if (rndInt(st, 160) === 0) chip(st, s, rndInt(st, 65536), chipDeep >> 1);
    // the bed grinds a little off all round, and thin chips, many of them, wear most where the stone curves most;
    // wear goes by the distance ridden, as Sternberg had it, so a stone in slow water does not wear faster
    st.run[s] += st.vy[s] > 0 ? st.vy[s] : -st.vy[s];
    if (st.run[s] >= RUN) {
      st.run[s] -= RUN;
      if (st.run[s] > RUN) st.run[s] = RUN;
      const o = s * K;
      const g = st.sand;
      const first = st.R[o];
      let prev = st.R[o + K - 1];
      for (let k = 0; k < K; k++) {
        const c = st.R[o + k];
        const nx = k + 1 < K ? st.R[o + k + 1] : first;
        if (c > MINR) {
          const v = 2 * c - prev - nx;
          let r = c - 2;
          if (v > 0) r -= (v * g) >> 9;
          st.R[o + k] = r < MINR ? MINR : r;
        }
        prev = c;
      }
      measureStone(st, s);
    }
    // the banks
    const xs = st.x[s] >> 4;
    if (xs + st.rmax[s] > W * 256) {
      const h = support(st, s, 0);
      if (xs + h > W * 256) {
        st.x[s] -= (xs + h - W * 256) << 4;
        if (st.vx[s] > 0) {
          if (st.vx[s] > 30) knock(st, s, 0, (chipDeep * Math.min(st.vx[s], 120)) >> 7);
          st.vx[s] = -((st.vx[s] * E) >> 8);
        }
      }
    }
    if (xs - st.rmax[s] < 0) {
      const h = support(st, s, 32768);
      if (xs - h < 0) {
        st.x[s] += (h - xs) << 4;
        if (st.vx[s] < 0) {
          if (st.vx[s] < -30) knock(st, s, 32768, (chipDeep * Math.min(-st.vx[s], 120)) >> 7);
          st.vx[s] = -((st.vx[s] * E) >> 8);
        }
      }
    }
    // a crack runs, then the stone parts
    if (st.crk[s] > 0) {
      st.crk[s]--;
      if (st.crk[s] === 0) split(st, s);
    }
  }
  // knocks
  for (let i = 0; i < MAXS; i++) {
    if (!st.used[i]) continue;
    for (let j = i + 1; j < MAXS; j++) {
      if (!st.used[j] || !st.used[i]) continue;
      const dx = (st.x[j] - st.x[i]) >> 4;
      const dy = (st.y[j] - st.y[i]) >> 4;
      const lim = st.rmax[i] + st.rmax[j];
      if (dx >= lim || dx <= -lim || dy >= lim || dy <= -lim) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= lim * lim) continue;
      const d = isqrt(d2);
      const th = atanD(dy, dx);
      const ha = support(st, i, th);
      const hb = support(st, j, th + 32768);
      const ov = ha + hb - d;
      if (ov <= 0) continue;
      const nx = cosQ(th);
      const ny = sinQ(th);
      const mi = st.mass[i];
      const mj = st.mass[j];
      const wi = Math.trunc((mj * 256) / (mi + mj));
      const wj = 256 - wi;
      const pi = (ov * wi) >> 8;
      const pj = ov - pi;
      st.x[i] -= (pi * nx) >> 11;
      st.y[i] -= (pi * ny) >> 11;
      st.x[j] += (pj * nx) >> 11;
      st.y[j] += (pj * ny) >> 11;
      const rvx = st.vx[j] - st.vx[i];
      const rvy = st.vy[j] - st.vy[i];
      const rv = (rvx * nx + rvy * ny) >> 15;
      if (rv >= 0) continue;
      const dv = (rv * (256 + E)) >> 8;
      st.vx[i] += (((dv * wi) >> 8) * nx) >> 15;
      st.vy[i] += (((dv * wi) >> 8) * ny) >> 15;
      st.vx[j] -= (((dv * wj) >> 8) * nx) >> 15;
      st.vy[j] -= (((dv * wj) >> 8) * ny) >> 15;
      const tv = (-rvx * ny + rvy * nx) >> 15;
      st.w[i] -= (tv * wi) >> 5;
      st.w[j] -= (tv * wj) >> 5;
      const hit = -rv;
      if (hit > 24) {
        const deep = Math.trunc((chipDeep * Math.min(hit, 100)) / 100);
        knock(st, i, th, deep);
        knock(st, j, th + 32768, deep);
        chipFlakes(st, i, th, ha);
        // a hard knock may crack the bigger stone
        const b = st.mean[i] >= st.mean[j] ? i : j;
        if (hit > 50 && st.crk[b] === 0 && st.mean[b] > 5 * 256 && rndInt(st, 256) < breakP) {
          // layered rock parts along a bed, veined rock along its vein, agate across the blow;
          // a slab already under six LEDs thick snaps across its beds instead
          const kind = (st.k2 + 2048) >> 12;
          st.crk[b] = 30;
          st.ca[b] = kind === 2 ? (th + 16384 - st.a[b]) & 65535 : kind === 1 && st.thin[b] < 1536 ? (st.ba[b] + 16384) & 65535 : st.ba[b];
          st.co[b] = kind === 0 ? st.vo[b * 2] * 16 : rndInt(st, 257) - 128;
        }
      }
    }
  }
  // stones that left at the bottom or wore to grit; a sliver under two and a quarter LEDs across crumbles too
  for (let s = 0; s < MAXS; s++) {
    if (!st.used[s]) continue;
    const grit = st.mean[s] < 300 || st.thin[s] < 576;
    if ((st.y[s] >> 4) - st.rmax[s] > H * 256 || grit) {
      if (grit) {
        const c = rimColour(st, s);
        for (let q = 0; q < 3; q++) flake(st, st.x[s], st.y[s], st.vx[s] + rndInt(st, 81) - 40, st.vy[s] + rndInt(st, 81) - 40, c[0], c[1], c[2]);
      }
      st.used[s] = 0;
    }
  }
  if (st.cool > 0) st.cool--;
  // the river carries so much rock: a new block falls in while the stones in it cover less than that
  let area = 0;
  let live = 0;
  for (let s = 0; s < MAXS; s++) {
    if (!st.used[s]) continue;
    area += st.mass[s];
    live++;
  }
  if (area < want * 9000 && live < MAXS - 2 && st.cool === 0) {
    if (spawn(st)) st.cool = 20 + rndInt(st, 30);
  }
  // flakes drift and fade
  for (let f = 0; f < MAXF; f++) {
    if (st.fl[f] <= 0) continue;
    st.fvx[f] -= st.fvx[f] >> 4;
    st.fvy[f] += (st.flow - st.fvy[f]) >> 4;
    st.fx[f] += st.fvx[f];
    st.fy[f] += st.fvy[f];
    st.fl[f] -= 9;
  }
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.flow = 190;
  for (let i = 0; i < PRE; i++) step(st);
  paint(st, 0);
  paint(st, 1);
}

// the colour of stone s at a point of its frame, by what it is made of
function stoneColour(st, s, type, lx, ly, th, out) {
  const p = st.pal[s];
  if (type === 2) {
    // agate: rings round the old nodule's centre
    const bx = lx - st.box[s];
    const by = ly - st.boy[s];
    let d2 = bx * bx + by * by;
    let i = d2 >> 8;
    if (i > 1024) i = 1024;
    const bd = SQ[i] + (((SQ[i + 1] - SQ[i]) * (d2 & 255)) >> 8);
    const wob = WOB[p * K + (th >> 10)];
    const v = ((bd + wob) * st.bf[s]) >> 4;
    const band = v >> 8;
    const f = v & 255;
    const o = p * 12;
    const lo = band & 1 ? 0 : 3;
    // each ring runs from its deep outer edge to its light inner one, with a milky line between rings
    let r = AGATE[o + lo] + (((AGATE[o + 6] - AGATE[o + lo]) * (255 - f)) >> 8);
    let g = AGATE[o + lo + 1] + (((AGATE[o + 7] - AGATE[o + lo + 1]) * (255 - f)) >> 8);
    let b = AGATE[o + lo + 2] + (((AGATE[o + 8] - AGATE[o + lo + 2]) * (255 - f)) >> 8);
    if (f < 48) {
      const m = 48 - f;
      r += ((AGATE[o + 9] - r) * m) >> 6;
      g += ((AGATE[o + 10] - g) * m) >> 6;
      b += ((AGATE[o + 11] - b) * m) >> 6;
    }
    out[0] = r;
    out[1] = g;
    out[2] = b;
  } else if (type === 1) {
    // beds across the stone, gently waved
    const c = cosQ(st.ba[s]);
    const sn = sinQ(st.ba[s]);
    const u = (lx * c + ly * sn) >> 15;
    const vv = (ly * c - lx * sn) >> 15;
    const v = (((u + ((sinQ(vv * 300 + p * 7000) * 12) >> 15)) * st.bf[s]) >> 4) + 4096;
    const band = (v >> 8) + p;
    const f = v & 255;
    const o = p * 12;
    const b0 = (band * 7 + (band >> 2)) & 3;
    const b1 = ((band + 1) * 7 + ((band + 1) >> 2)) & 3;
    let r = STRATA[o + b0 * 3];
    let g = STRATA[o + b0 * 3 + 1];
    let b = STRATA[o + b0 * 3 + 2];
    if (f > 200) {
      const m = f - 200;
      r += Math.trunc(((STRATA[o + b1 * 3] - r) * m) / 56);
      g += Math.trunc(((STRATA[o + b1 * 3 + 1] - g) * m) / 56);
      b += Math.trunc(((STRATA[o + b1 * 3 + 2] - b) * m) / 56);
    }
    out[0] = r;
    out[1] = g;
    out[2] = b;
  } else {
    // dark stone, mottled, with two white veins across it
    const o = p * 9;
    const m = (sinQ(lx * 180 + ly * 70 + p * 5000) + sinQ(ly * 230 - lx * 110)) >> 9; // -128..128
    const mm = m < 0 ? 0 : m > 128 ? 128 : m;
    let r = VEIN[o] + (((VEIN[o + 3] - VEIN[o]) * mm) >> 7);
    let g = VEIN[o + 1] + (((VEIN[o + 4] - VEIN[o + 1]) * mm) >> 7);
    let b = VEIN[o + 2] + (((VEIN[o + 5] - VEIN[o + 2]) * mm) >> 7);
    const c = cosQ(st.ba[s]);
    const sn = sinQ(st.ba[s]);
    const u1 = ((lx * c + ly * sn) >> 15) - st.vo[s * 2];
    const u2 = ((ly * c - lx * sn) >> 15) - st.vo[s * 2 + 1];
    const a1 = u1 < 0 ? -u1 : u1;
    const a2 = (u2 < 0 ? -u2 : u2) + 6;
    const a = a1 < a2 ? a1 : a2;
    if (a < 20) {
      const k = 20 - a > 12 ? 256 : (20 - a) * 21;
      r += ((VEIN[o + 6] - r) * k) >> 8;
      g += ((VEIN[o + 7] - g) * k) >> 8;
      b += ((VEIN[o + 8] - b) * k) >> 8;
    }
    out[0] = r;
    out[1] = g;
    out[2] = b;
  }
}

// the bed: dark water under two families of wavy lines of light; each is the sine of a column's angle plus a row's, made from a sine and a cosine of each
function bedRows(st, y0) {
  const t = st.t;
  const SX1 = st.SX1;
  const CX1 = st.CX1;
  const SX2 = st.SX2;
  const CX2 = st.CX2;
  const OUT = st.OUT;
  for (let x = 0; x < W; x++) {
    const a1 = x * 820 + (sinQ(x * 530 + t * 11) >> 3);
    SX1[x] = sinQ(a1) >> 1;
    CX1[x] = cosQ(a1) >> 1;
    SX2[x] = sinQ(x * -760) >> 1;
    CX2[x] = cosQ(x * -760) >> 1;
  }
  for (let y = y0; y < H; y += 2) {
    const b1 = y * 260 + t * 37 + (sinQ(y * 610 - t * 13) >> 3);
    const b2 = y * -310 + t * 23 + (sinQ(y * 450 + t * 19 + 9000) >> 3);
    const sr1 = sinQ(b1) >> 1;
    const cr1 = cosQ(b1) >> 1;
    const sr2 = sinQ(b2) >> 1;
    const cr2 = cosQ(b2) >> 1;
    for (let x = 0; x < W; x++) {
      let s1 = (SX1[x] * cr1 + CX1[x] * sr1) >> 13;
      let s2 = (SX2[x] * cr2 + CX2[x] * sr2) >> 13;
      if (s1 < 0) s1 = -s1;
      if (s2 < 0) s2 = -s2;
      let c1 = 9000 - s1;
      let c2 = 9000 - s2;
      c1 = c1 > 0 ? (c1 * c1) >> 21 : 0; // 0..38
      c2 = c2 > 0 ? (c2 * c2) >> 21 : 0;
      const c = (c1 + c2) * 3;
      const q = (y * W + x) * 3;
      OUT[q] = BEDC[c];
      OUT[q + 1] = BEDC[c + 1];
      OUT[q + 2] = BEDC[c + 2];
    }
  }
}

// the bed and the stones over it, on every other row from row odd
function paint(st, odd) {
  const OUT = st.OUT;
  bedRows(st, odd);
  const type = st.k2 >> 12;
  const tf = st.k2 & 4095;
  const ca2 = [0, 0, 0];
  const cb2 = [0, 0, 0];
  for (let s = 0; s < MAXS; s++) {
    if (!st.used[s]) continue;
    const o = s * K;
    if (st.dirty[s]) {
      for (let k = 0; k < K; k++) {
        let rq = st.R[o + k] >> 4;
        if (rq < 16) rq = 16;
        st.IR[o + k] = Math.floor(65536 / rq);
      }
      st.dirty[s] = 0;
    }
    const cx = st.x[s] >> 8;
    const cy = st.y[s] >> 8;
    const rm = (st.rmax[s] >> 4) + 16;
    const rm2 = rm * rm;
    let x0 = (cx - rm) >> 4;
    let x1 = (cx + rm) >> 4;
    let y0 = (cy - rm) >> 4;
    let y1 = (cy + rm) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const ca = cosQ(st.a[s]);
    const sa = sinQ(st.a[s]);
    const crack = st.crk[s];
    const cnx = cosQ(st.ca[s]);
    const cny = sinQ(st.ca[s]);
    const coff = st.co[s] >> 4;
    const fresh = st.fresh[s];
    for (let y = y0 + ((y0 - odd) & 1); y <= y1; y += 2) {
      const dy = y * 16 + 8 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 16 + 8 - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > rm2) continue;
        const lx = (dx * ca + dy * sa) >> 15;
        const ly = (dy * ca - dx * sa) >> 15;
        const th = atanQ(ly, lx);
        const k = th >> 10;
        const k1 = (k + 1) & (K - 1);
        const Rr = st.R[o + k] + (((st.R[o + k1] - st.R[o + k]) * (th & 1023)) >> 10);
        const rq = Rr >> 4;
        const e = rq * rq - d2;
        const ed = (e * st.IR[o + k]) >> 17; // 16ths of an LED inside the rim
        let cov = ed * 16 + 128;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        let nxs = (dx * st.IR[o + k]) >> 8;
        let nys = (dy * st.IR[o + k]) >> 8;
        nxs = nxs < -256 ? -256 : nxs > 256 ? 256 : nxs;
        nys = nys < -256 ? -256 : nys > 256 ? 256 : nys;
        const si = ((nys + 260) >> 3) * 65 + ((nxs + 260) >> 3);
        const light = LIT[si];
        const sp = SHN[si];
        stoneColour(st, s, type, lx, ly, th, ca2);
        let r = ca2[0];
        let g = ca2[1];
        let b = ca2[2];
        if (tf > 0) {
          stoneColour(st, s, type + 1, lx, ly, th, cb2);
          r += ((cb2[0] - r) * tf) >> 12;
          g += ((cb2[1] - g) * tf) >> 12;
          b += ((cb2[2] - b) * tf) >> 12;
        }
        r = ((r * light) >> 8) + sp;
        g = ((g * light) >> 8) + sp;
        b = ((b * light) >> 8) + sp;
        if (crack > 0) {
          // the crack opens from one side across the stone
          let dc = ((lx * cnx + ly * cny) >> 15) - coff;
          if (dc < 0) dc = -dc;
          const along = (ly * cnx - lx * cny) >> 15;
          const reach = Math.trunc(((30 - crack) * rm) / 15) - rm;
          if (dc < 14 && along < reach) {
            const k2 = (14 - dc) * 18;
            r += k2;
            g += (k2 * 220) >> 8;
            b += (k2 * 150) >> 8;
          }
        }
        if (fresh > 0) {
          r += fresh >> 2;
          g += fresh >> 2;
          b += fresh >> 2;
        }
        const q = (y * W + x) * 3;
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
        if (cov === 256) {
          OUT[q] = r;
          OUT[q + 1] = g;
          OUT[q + 2] = b;
        } else {
          const br = OUT[q];
          const bg = OUT[q + 1];
          const bb = OUT[q + 2];
          OUT[q] = br + (((r - br) * cov) >> 8);
          OUT[q + 1] = bg + (((g - bg) * cov) >> 8);
          OUT[q + 2] = bb + (((b - bb) * cov) >> 8);
        }
      }
    }
  }
}

function render(st) {
  const OUT = st.OUT;
  // the flakes drawn on the last frame come off first, the newest first
  for (let i = st.nund - 1; i >= 0; i--) {
    const q = st.uq[i];
    OUT[q] = st.ur[i];
    OUT[q + 1] = st.ug[i];
    OUT[q + 2] = st.ub[i];
  }
  st.nund = 0;
  // half the rows are painted each frame, the even ones on one frame and the odd ones on the next: a stone moves about a twentieth of an LED a frame
  st.half ^= 1;
  paint(st, st.half);
  // flakes over everything, each remembering what it covers
  for (let f = 0; f < MAXF; f++) {
    const l = st.fl[f];
    if (l <= 0) continue;
    const x = st.fx[f] >> 12;
    const y = st.fy[f] >> 12;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const q = (y * W + x) * 3;
    const n = st.nund++;
    st.uq[n] = q;
    st.ur[n] = OUT[q];
    st.ug[n] = OUT[q + 1];
    st.ub[n] = OUT[q + 2];
    const hot = l > 200 ? (l - 200) * 4 : 0;
    let r = OUT[q] + ((st.fr[f] * l) >> 8) + hot;
    let g = OUT[q + 1] + ((st.fg[f] * l) >> 8) + hot;
    let b = OUT[q + 2] + ((st.fb[f] * l) >> 8) + hot;
    OUT[q] = r > 255 ? 255 : r;
    OUT[q + 1] = g > 255 ? 255 : g;
    OUT[q + 2] = b > 255 ? 255 : b;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
  render(st);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const OUT = params.st.OUT;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p = (row + x) * 3;
      display.setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
}
