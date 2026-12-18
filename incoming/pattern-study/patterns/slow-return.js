// ===== Patternflow pattern =====
// Title:   Slow Return
// Family:  memoryfoam
// Idea:    Unseen hands press into a slab of memory foam under a low lamp, and the foam gives way slowly and comes back slower, so every palm, fingertip, knuckle and drag stays as a dent that fills in over many seconds, the newest deepest and a quick tap almost nothing, and the slab always holds the last minute of touches.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 591
// Round:   591
// ===============================
// @matrix 64x128
// @knobs Memory=-1..1, Hands=0..4, Fidget=-1..1, Raking=-1..1
//
// Knob 1: Memory. How slowly the foam comes back. At -1 it is a springy sponge: a print is gone a second after the hand lifts and only the hands on it now show. At the opening a print fills in over about twenty seconds. At 1 a print takes over two minutes and the slab is crowded with older ones under the new.
// Knob 2: Hands. How many hands can be on the slab at once: 1, 2, 3 at the opening, 4 or 6.
// Knob 3: Fidget. How the hands touch. At -1 they lay a whole palm down and lean on it for seconds. At the opening they also rest on their fingertips, poke, knead with a fist, drum and drag. At 1 they hardly hold still: quick taps, pokes and drags leave rows of shallow dots and troughs.
// Knob 4: Raking. How low the lamp stands. At -1 it grazes the foam from the left and every dent throws a long shadow across its floor. At the opening the walls facing the lamp shine and the far walls go blue. At 1 the lamp stands high and the prints are soft and shallow.
//
// The slab. Pale foam fills the panel, seen from straight above. A warm lamp shines across it from
// the left and a little from the top, and a cool window light fills from above on the right, so a
// wall that faces the lamp shines warm and a wall that turns away goes blue. The foam's open cells
// show as a faint grain where the lamp falls on it.
//
// The foam. Every 2 x 2 LEDs is one cell of foam with two parts that move toward what is pressing
// on it. A small elastic part follows within a tenth of a second, so a lifted hand leaves a quick
// rebound. The rest is the slow part: it sinks over a second while the hand stays and comes back
// over twenty seconds when it lifts. A quick tap sinks it only a little.
//
// The hands. A hand is a set of round-ended pads: the heel, the two balls beside it, the pad under
// the knuckles, the hollow of the palm that presses least, five fingers that press harder toward
// their tips, and the tips. A gesture uses some of them: a whole palm, the five tips, one or two
// fingers poking, the four knuckles of a fist, four tips drumming in turn, three tips dragged along,
// and now and then a forearm leant on from the elbow. Each comes in from an edge, its shadow first,
// thrown away from the lamp and sharpening as it comes down, and goes off the same way. A child's
// hand comes now and then. The hands come in spells: busy for a while, then quiet.
//
// The device twin, slow-return.h, draws the same frames: every number is an integer, the sine table
// is Bhaskara's approximation built from integers, the square root is a bitwise integer one, and
// the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const DW = W + 2; // the depth in LEDs keeps a border of one, a copy of its edge
const GW = 32, GH = 64, GN = GW * GH;
const TICK = 33333; // 30 ticks a second
const WARM = 1800; // ticks run before the first frame, a minute
const HMAX = 6;
const NHANDS = [1, 2, 3, 4, 6];
const NC = 21; // pads in the hand model
const Z0 = 224; // a hand starts and ends 14 LEDs above the foam, in 1/16 LED

const G_PALM = 0, G_TIPS = 1, G_POKE = 2, G_FIST = 3, G_DRUM = 4, G_DRAG = 5, G_LEAN = 6;

// A right hand palm down, fingers toward -v and the thumb toward +u, in 1/16 LED: a pad runs from
// (au, av) to (bu, bv) with radius r, presses wa at a and wb at b of 256, and belongs to group g
// (0 the palm, 1 to 5 the little finger to the thumb).
const CAPS = [
  // the palm: heel, the thumb's ball, the little finger's ball, the pad under the knuckles, the hollow
  -56, 152, 56, 152, 67, 230, 230, 0,
  77, 104, 99, 16, 61, 218, 205, 0,
  -93, 120, -106, 8, 53, 205, 192, 0,
  -102, -35, 93, -42, 46, 200, 200, 0,
  -40, 56, 40, 56, 80, 108, 108, 0,
  // the fingers from base to tip: little, ring, middle, index, thumb
  -106, -67, -144, -208, 32, 115, 205, 1,
  -38, -80, -53, -269, 35, 115, 205, 2,
  22, -83, 24, -291, 37, 115, 205, 3,
  80, -74, 102, -256, 35, 115, 205, 4,
  122, 64, 224, -40, 38, 128, 218, 5,
  // the five tips, set at spawn 82% along each finger
  0, 0, 0, 0, 37, 240, 240, 1,
  0, 0, 0, 0, 40, 240, 240, 2,
  0, 0, 0, 0, 42, 240, 240, 3,
  0, 0, 0, 0, 40, 240, 240, 4,
  0, 0, 0, 0, 43, 240, 240, 5,
  // a fist: four knuckles and the flat of the fingers behind them
  -96, -72, -96, -72, 42, 245, 245, 0,
  -34, -90, -34, -90, 42, 245, 245, 0,
  29, -94, 29, -94, 42, 245, 245, 0,
  90, -80, 90, -80, 42, 245, 245, 0,
  -96, -24, 88, -32, 38, 150, 150, 0,
  // a forearm from the wrist to the elbow
  0, 208, 0, 928, 88, 170, 235, 0,
];
// how far a spread hand turns each finger about its base, of 4096 a turn
const SPREAD = [-159, -68, 0, 80, 182];
// which pads press, and which throw the shadow, in each gesture
const PMASK = [0x7fff, 0x7c00, 0x2000, 0xf8000, 0x3c00, 0x3800, 0x10001f];
const SMASK = [0x3ff, 0x3ff, 0x11f, 0xf801f, 0x3ff, 0x3ff, 0x1003ff];

// the knobs at -1, 0 and 1
const K_KIN = [13063, 3541, 1541]; // the slow part sinking, of 65536 a tick
const K_KOUT = [3047, 100, 16]; // and coming back
const K_EF = [218, 51, 20]; // the elastic part, of 256
const KE = 27925; // the elastic part follows, of 65536 a tick
const K_TAN = [40, 93, 366]; // the lamp's height as a slope, of 256
const K_COT = [1616, 704, 179];
const K_WG = [
  [90, 36, 10], // palm
  [10, 16, 14], // tips
  [4, 14, 22], // poke
  [4, 10, 16], // fist
  [0, 10, 22], // drum
  [0, 12, 24], // drag
];
const K_PH0 = [150, 90, 45], K_PH1 = [180, 120, 60]; // a palm's hold, ticks
const K_POKES = [1, 3, 5], K_KNEAD = [2, 3, 5];

// the lamp and the window on the pale foam
const KEYC = [356, 244, 134];
const FILC = [38, 49, 77];
const AMB = [6, 5, 8];
const BOC = [150, 104, 58]; // the lamp's light thrown back off the lit wall of a dent

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

// the panel's soft knee: straight to 200, then bending under 255
const TM = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TM[i] = i <= 200 ? i : 200 + Math.floor((55 * (i - 200)) / (i - 200 + 80));
// the lamp's light falls off across the slab and away from its height, and the foam's open cells
// catch it unevenly
const LF = new Int32Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let h = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y + 977, 0x85ebca6b)) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    h ^= h >>> 12;
    const gr = (h >>> 24) & 255;
    const lf = ((256 - ((x * 56) >> 6)) * (256 - ((Math.abs(y - 44) * 3) >> 3))) >> 8;
    LF[y * W + x] = (lf * (256 + (((gr - 128) * 9) >> 7))) >> 8;
  }
}
// by depth in steps of 32: the window's light shut out of a dent, and the lamp's light thrown
// across it from its lit wall
const AO = new Int32Array(257), BR = new Int32Array(257), BG = new Int32Array(257), BB = new Int32Array(257);
for (let i = 0; i < 257; i++) {
  const ao = 256 - ((i * 32 * 90) >> 12);
  AO[i] = ao < 120 ? 120 : ao;
  let bo = (i * 32 * 120) >> 12;
  if (bo > 120) bo = 120;
  BR[i] = ((bo * BOC[0]) >> 8) + AMB[0];
  BG[i] = ((bo * BOC[1]) >> 8) + AMB[1];
  BB[i] = ((bo * BOC[2]) >> 8) + AMB[2];
}

function newState() {
  return {
    init: 0, rs: 1, acc: 0, T: 0,
    mv: 0, fv: 0, rv: 15, rvb: 99999, nh: 3,
    E: new Int32Array(GN), V: new Int32Array(GN), P: new Int32Array(GN), S: new Int32Array(GN),
    ON: new Int32Array(HMAX), K: new Int32Array(HMAX), X: new Int32Array(HMAX), Y: new Int32Array(HMAX),
    A: new Int32Array(HMAX), M: new Int32Array(HMAX), SC: new Int32Array(HMAX), AGE: new Int32Array(HMAX),
    TA: new Int32Array(HMAX), TH: new Int32Array(HMAX), TR: new Int32Array(HMAX), STR: new Int32Array(HMAX),
    DX: new Int32Array(HMAX), DY: new Int32Array(HMAX), Q1: new Int32Array(HMAX), Q2: new Int32Array(HMAX),
    PM: new Int32Array(HMAX), SM: new Int32Array(HMAX), Z: new Int32Array(HMAX), LV: new Int32Array(HMAX),
    GL: new Int32Array(HMAX * 6), LC: new Int32Array(HMAX * NC * 5), TMP: new Int32Array(NC * 4),
    act: 200, actT: 200, actN: 600, cd: 0,
    KEYT: new Int32Array(16384), FILT: new Int32Array(16384), drop: 372, cot: 704,
    C: new Int32Array(GN), HU: new Int32Array(W * GH), DD: new Int32Array((W + 2) * (H + 2)), SS: new Int32Array(W * H),
  };
}

// a hand comes in from an edge, clear of the hands already down
function spawn(s) {
  let h = 0;
  while (h < HMAX && s.ON[h]) h++;
  if (h >= HMAX) return;
  let lean = 0;
  for (let j = 0; j < HMAX; j++) if (s.ON[j] && s.K[j] === G_LEAN) lean = 1;
  let k = G_PALM;
  if (!lean && rndi(s, 28) === 0) k = G_LEAN;
  else {
    let tot = 0;
    for (let g = 0; g < 6; g++) tot += at3(K_WG[g], s.fv);
    let r = rndi(s, tot);
    for (let g = 0; g < 6; g++) {
      const w = at3(K_WG[g], s.fv);
      if (r < w) {
        k = g;
        break;
      }
      r -= w;
    }
  }
  // the edge it comes from: left and right three in ten each, top and bottom two
  let bx = 32, by = 64, ba = 0, best = -1;
  for (let t = 0; t < 8; t++) {
    const e = rndi(s, 10);
    let x, y, a;
    if (e < 3) {
      x = 16 + rndi(s, 29);
      y = 14 + rndi(s, 101);
      a = 0;
    } else if (e < 6) {
      x = 47 - rndi(s, 29);
      y = 14 + rndi(s, 101);
      a = 2048;
    } else if (e < 8) {
      x = 12 + rndi(s, 41);
      y = 16 + rndi(s, 35);
      a = 1024;
    } else {
      x = 12 + rndi(s, 41);
      y = 111 - rndi(s, 35);
      a = 3072;
    }
    let dmin = 1 << 30;
    for (let j = 0; j < HMAX; j++) {
      if (!s.ON[j]) continue;
      const dx = x - (s.X[j] >> 8), dy = y - (s.Y[j] >> 8);
      const d2 = dx * dx + dy * dy;
      if (d2 < dmin) dmin = d2;
    }
    if (dmin > best) {
      best = dmin;
      bx = x;
      by = y;
      ba = a;
    }
    if (dmin >= 900) break;
  }
  const a = (ba + rndi(s, 801) - 400) & 4095;
  s.K[h] = k;
  s.X[h] = bx << 8;
  s.Y[h] = by << 8;
  s.A[h] = a;
  s.M[h] = rndi(s, 2) ? 1 : -1;
  s.SC[h] = rndi(s, 12) === 0 && k !== G_LEAN ? 158 : 226 + rndi(s, 56);
  s.AGE[h] = 0;
  s.TA[h] = 16 + rndi(s, 10);
  s.TR[h] = 14 + rndi(s, 8);
  s.DX[h] = 0;
  s.DY[h] = 0;
  s.Q1[h] = 0;
  s.Q2[h] = 0;
  s.PM[h] = PMASK[k];
  s.SM[h] = SMASK[k];
  let sp = 40 + rndi(s, 100);
  const c = SN[(a + 1024) & 4095], sn = SN[a];
  if (k === G_PALM) {
    s.TH[h] = at3(K_PH0, s.fv) + rndi(s, at3(K_PH1, s.fv));
    s.STR[h] = 180 + rndi(s, 76);
    s.DX[h] = rndi(s, 5) - 2;
    s.DY[h] = rndi(s, 5) - 2;
    s.Q1[h] = rndi(s, 4096);
    s.Q2[h] = 40 + rndi(s, 40);
    sp = 60 + rndi(s, 196);
  } else if (k === G_TIPS) {
    s.TH[h] = 30 + rndi(s, 80);
    s.STR[h] = 236;
    s.Q1[h] = rndi(s, 4096);
    sp = 120 + rndi(s, 136);
  } else if (k === G_POKE) {
    const pc = 18 + rndi(s, 10);
    s.Q1[h] = pc;
    s.TH[h] = (1 + rndi(s, at3(K_POKES, s.fv))) * pc - 8;
    s.STR[h] = 256;
    if (rndi(s, 3) === 0) s.PM[h] |= 0x1000;
  } else if (k === G_FIST) {
    const pc = 20 + rndi(s, 8);
    s.Q1[h] = pc;
    s.TH[h] = (at3(K_KNEAD, s.fv) + rndi(s, 3)) * pc;
    s.STR[h] = 250;
  } else if (k === G_DRUM) {
    s.Q1[h] = rndi(s, 2);
    s.TH[h] = (3 + rndi(s, 5)) * 18;
    s.STR[h] = 256;
    s.DX[h] = rndi(s, 41) - 20;
    s.DY[h] = rndi(s, 41) - 20;
  } else if (k === G_DRAG) {
    s.TH[h] = 30 + rndi(s, 36);
    s.STR[h] = 215;
    const v = 70 + rndi(s, 110);
    if (rndi(s, 3) === 0) {
      // sideways
      const m = rndi(s, 2) ? 1 : -1;
      s.DX[h] = (m * sn * v) >> 14;
      s.DY[h] = (-m * c * v) >> 14;
    } else {
      // pulled back toward the wrist
      s.DX[h] = (-c * v) >> 14;
      s.DY[h] = (-sn * v) >> 14;
    }
  } else {
    s.TH[h] = 210 + rndi(s, 240);
    s.STR[h] = 245;
  }
  // the hand's pads: the fingers turned about their bases by the spread, a tip 82% along each
  // finger, then mirrored for a left hand and scaled
  const T = s.TMP;
  for (let p = 0; p < NC; p++) {
    let au = CAPS[p * 8], av = CAPS[p * 8 + 1], bu = CAPS[p * 8 + 2], bv = CAPS[p * 8 + 3];
    if (p >= 5 && p < 10) {
      const ang = (SPREAD[p - 5] * sp) >> 8;
      const cs = SN[(ang + 1024) & 4095], ss = SN[ang & 4095];
      const du = bu - au, dv = bv - av;
      bu = au + ((du * cs - dv * ss) >> 14);
      bv = av + ((du * ss + dv * cs) >> 14);
    } else if (p >= 10 && p < 15) {
      const f = (p - 5) * 4;
      au = T[f] + (((T[f + 2] - T[f]) * 210) >> 8);
      av = T[f + 1] + (((T[f + 3] - T[f + 1]) * 210) >> 8);
      bu = au;
      bv = av;
    }
    T[p * 4] = au;
    T[p * 4 + 1] = av;
    T[p * 4 + 2] = bu;
    T[p * 4 + 3] = bv;
  }
  const m = s.M[h], sc = s.SC[h];
  const base = h * NC * 5;
  for (let p = 0; p < NC; p++) {
    const q = base + p * 5;
    s.LC[q] = (T[p * 4] * m * sc) >> 8;
    s.LC[q + 1] = (T[p * 4 + 1] * sc) >> 8;
    s.LC[q + 2] = (T[p * 4 + 2] * m * sc) >> 8;
    s.LC[q + 3] = (T[p * 4 + 3] * sc) >> 8;
    s.LC[q + 4] = (CAPS[p * 8 + 4] * sc) >> 8;
  }
  s.ON[h] = 1;
}

// a pad pressed into the foam, a paraboloid round its axis
function rasterP(s, ax, ay, bx, by, r, wa, wb, lv) {
  const dx = bx - ax, dy = by - ay;
  const len = isqrt(dx * dx + dy * dy);
  let ux = 0, uy = 0, il = 0;
  if (len > 0) {
    ux = ((dx * 4096) / len) | 0;
    uy = ((dy * 4096) / len) | 0;
    il = ((1 << 24) / len) | 0;
  }
  const r2 = r * r;
  if (r2 <= 0) return;
  const ir = ((1 << 24) / r2) | 0;
  let cx0 = ((ax < bx ? ax : bx) - r - 8) >> 5, cx1 = ((ax > bx ? ax : bx) + r - 8) >> 5;
  let cy0 = ((ay < by ? ay : by) - r - 8) >> 5, cy1 = ((ay > by ? ay : by) + r - 8) >> 5;
  if (cx0 < 0) cx0 = 0;
  if (cy0 < 0) cy0 = 0;
  if (cx1 > GW - 1) cx1 = GW - 1;
  if (cy1 > GH - 1) cy1 = GH - 1;
  const P = s.P;
  for (let cy = cy0; cy <= cy1; cy++) {
    const qy = cy * 32 + 8 - ay;
    for (let cx = cx0; cx <= cx1; cx++) {
      const qx = cx * 32 + 8 - ax;
      let pr = (qx * ux + qy * uy) >> 12;
      if (pr < 0) pr = 0;
      else if (pr > len) pr = len;
      const ex = qx - ((ux * pr) >> 12), ey = qy - ((uy * pr) >> 12);
      const d2 = ex * ex + ey * ey;
      if (d2 >= r2) continue;
      const v = ((r2 - d2) * ir) >> 16;
      const t = len > 0 ? (pr * il) >> 16 : 256;
      const w = wa + (((wb - wa) * t) >> 8);
      const val = (((v * w) >> 8) * lv) >> 8;
      const i = cy * GW + cx;
      if (val > P[i]) P[i] = val;
    }
  }
}

// a pad's shadow on the foam, soft by b
function rasterS(s, ax, ay, bx, by, rs, b, str) {
  const dx = bx - ax, dy = by - ay;
  const len = isqrt(dx * dx + dy * dy);
  let ux = 0, uy = 0;
  if (len > 0) {
    ux = ((dx * 4096) / len) | 0;
    uy = ((dy * 4096) / len) | 0;
  }
  const out = rs + b, inn = rs > b ? rs - b : 0;
  const o2 = out * out, span = o2 - inn * inn;
  if (span <= 0) return;
  const isp = ((1 << 24) / span) | 0;
  let cx0 = ((ax < bx ? ax : bx) - out - 8) >> 5, cx1 = ((ax > bx ? ax : bx) + out - 8) >> 5;
  let cy0 = ((ay < by ? ay : by) - out - 8) >> 5, cy1 = ((ay > by ? ay : by) + out - 8) >> 5;
  if (cx0 < 0) cx0 = 0;
  if (cy0 < 0) cy0 = 0;
  if (cx1 > GW - 1) cx1 = GW - 1;
  if (cy1 > GH - 1) cy1 = GH - 1;
  const S = s.S;
  for (let cy = cy0; cy <= cy1; cy++) {
    const qy = cy * 32 + 8 - ay;
    for (let cx = cx0; cx <= cx1; cx++) {
      const qx = cx * 32 + 8 - ax;
      let pr = (qx * ux + qy * uy) >> 12;
      if (pr < 0) pr = 0;
      else if (pr > len) pr = len;
      const ex = qx - ((ux * pr) >> 12), ey = qy - ((uy * pr) >> 12);
      const d2 = ex * ex + ey * ey;
      if (d2 >= o2) continue;
      let cov = ((o2 - d2) * isp) >> 16;
      if (cov > 256) cov = 256;
      const val = (cov * str) >> 8;
      const i = cy * GW + cx;
      if (val > S[i]) S[i] = val;
    }
  }
}

// shade: lay the hands' shadows too. They are laid fresh each tick, so only the last tick before a
// frame needs them.
function tick(s, shade) {
  s.T++;
  // busy spells and quiet ones
  if (--s.actN <= 0) {
    s.actT = 130 + rndi(s, 127);
    s.actN = 450 + rndi(s, 900);
  }
  if (s.act < s.actT) s.act++;
  else if (s.act > s.actT) s.act--;
  let n = 0;
  for (let h = 0; h < HMAX; h++) n += s.ON[h];
  if (s.cd > 0) s.cd--;
  else if (n < s.nh) {
    spawn(s);
    s.cd = (((18 + rndi(s, 70)) * 256) / s.act) | 0;
  }
  s.P.fill(0);
  s.S.fill(0);
  const cot = s.cot;
  for (let h = 0; h < HMAX; h++) {
    if (!s.ON[h]) continue;
    const age = ++s.AGE[h];
    const ta = s.TA[h], th = s.TH[h], tr = s.TR[h];
    const k = s.K[h];
    const GL = s.GL, gb = h * 6;
    for (let g = 0; g < 6; g++) GL[gb + g] = 256;
    let z = 0, lvl = 0;
    if (age < ta) {
      const rem = ta - age;
      z = ((Z0 * rem * rem) / (ta * ta)) | 0;
    } else if (age < ta + th) {
      const tc = age - ta;
      lvl = tc < 6 ? (((tc + 1) * 256) / 6) | 0 : 256;
      if (k === G_PALM) {
        const rock = (SN[(s.Q1[h] + tc * s.Q2[h]) & 4095] * 30) >> 14;
        GL[gb] = 240 + (rock >> 1);
        for (let g = 1; g < 6; g++) GL[gb + g] = 226 - rock;
        s.X[h] += s.DX[h];
        s.Y[h] += s.DY[h];
      } else if (k === G_TIPS) {
        for (let g = 1; g < 6; g++) GL[gb + g] = 200 + ((SN[(s.Q1[h] + tc * 37 + g * 800) & 4095] * 56) >> 14);
      } else if (k === G_POKE) {
        const pc = s.Q1[h], cyc = tc % pc;
        if (cyc >= pc - 8) {
          // a hop to the next poke
          if (cyc === pc - 8) {
            s.DX[h] = (rndi(s, 161) - 80) * 4;
            s.DY[h] = (rndi(s, 161) - 80) * 4;
          }
          s.X[h] += s.DX[h];
          s.Y[h] += s.DY[h];
          lvl = 0;
          z = 40;
        } else lvl = cyc < 3 ? (cyc + 1) * 85 : 256;
      } else if (k === G_FIST) {
        const pc = s.Q1[h], cyc = tc % pc;
        let gl = cyc < pc - 7 ? (cyc + 1) * 64 : 256 - (cyc - (pc - 7) + 1) * 64;
        if (gl > 256) gl = 256;
        if (gl < 0) gl = 0;
        GL[gb] = gl;
      } else if (k === G_DRUM) {
        const rd = tc % 18;
        for (let f = 0; f < 4; f++) {
          const slot = s.Q1[h] ? 3 - f : f;
          GL[gb + 1 + f] = rd >= slot * 3 && rd < slot * 3 + 2 ? 256 : 0;
        }
        GL[gb + 5] = 0;
        s.X[h] += s.DX[h];
        s.Y[h] += s.DY[h];
      } else if (k === G_DRAG) {
        if (tc >= 6) {
          s.X[h] += s.DX[h];
          s.Y[h] += s.DY[h];
        }
      }
    } else if (age < ta + th + tr) {
      const e = age - ta - th;
      z = ((Z0 * e * e) / (tr * tr)) | 0;
      lvl = e < 4 ? 256 - (e + 1) * 64 : 0;
    } else {
      s.ON[h] = 0;
      continue;
    }
    s.Z[h] = z;
    s.LV[h] = lvl;
    // the hand in the world: fingers toward f, the thumb to the side M picks
    const a = s.A[h];
    const c = SN[(a + 1024) & 4095], sn = SN[a];
    const evx = -c, evy = -sn;
    const eux = sn, euy = -c;
    const ox = s.X[h] >> 4, oy = s.Y[h] >> 4;
    const pm = s.PM[h], sm = s.SM[h];
    const base = h * NC * 5;
    // the shadow, thrown away from the lamp
    let str = 150 - (((z * 70) / Z0) | 0);
    const tl = ta + th + tr - age;
    if (age < 6) str = ((str * age) / 6) | 0;
    if (tl < 6) str = ((str * tl) / 6) | 0;
    let so = ((z + 32) * cot) >> 8;
    if (so > 640) so = 640;
    const sox = so, soy = (so * 51) >> 8;
    const blur = 10 + ((z * 60) >> 8);
    const lv0 = (lvl * s.STR[h]) >> 8;
    for (let p = 0; p < NC; p++) {
      const bit = 1 << p;
      if (!(pm & bit) && !(sm & bit)) continue;
      const q = base + p * 5;
      const au = s.LC[q], av = s.LC[q + 1], bu = s.LC[q + 2], bv = s.LC[q + 3], r = s.LC[q + 4];
      const ax = ox + ((au * eux + av * evx) >> 14), ay = oy + ((au * euy + av * evy) >> 14);
      const bx = ox + ((bu * eux + bv * evx) >> 14), by = oy + ((bu * euy + bv * evy) >> 14);
      if ((pm & bit) && lv0 > 0) {
        const lv = (lv0 * GL[gb + CAPS[p * 8 + 7]]) >> 8;
        if (lv > 0) rasterP(s, ax, ay, bx, by, r, CAPS[p * 8 + 5], CAPS[p * 8 + 6], lv);
      }
      if (shade && (sm & bit) && str > 0) rasterS(s, ax + sox, ay + soy, bx + sox, by + soy, r + 16, blur, str);
    }
  }
  // the foam follows: the elastic part at once, the slow part sinking and coming back
  const ef = s.ef, kin = s.kin, kout = s.kout;
  const E = s.E, V = s.V, P = s.P;
  for (let i = 0; i < GN; i++) {
    const p = P[i];
    const pe = (p * ef) >> 8;
    E[i] += (((pe << 4) - E[i]) * KE) >> 16;
    const d = ((p - pe) << 12) - V[i];
    V[i] += ((d >> 4) * (d > 0 ? kin : kout)) >> 12;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.mv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.nh = NHANDS[ni];
  s.fv = cl(kv[2], -256, 256);
  s.rv = cl(kv[3], -256, 256);
  s.kin = at3(K_KIN, s.mv);
  s.kout = at3(K_KOUT, s.mv);
  s.ef = at3(K_EF, s.mv);
  s.cot = at3(K_COT, s.rv);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.act = 150 + rndi(s, 100);
    s.actT = s.act;
    s.actN = 300 + rndi(s, 600);
    for (let t = 0; t < WARM; t++) tick(s, t === WARM - 1);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s, s.acc < TICK);
  }
}

// ---- the picture ----

// the lamp at its height: how a wall of each slope takes the lamp and the window
function light(s) {
  const t = at3(K_TAN, s.rv);
  s.drop = (t * 683) >> 8;
  let ll = isqrt(65536 + 4096 + t * t);
  const lx = ((-256 * 256) / ll) | 0, ly = ((-64 * 256) / ll) | 0, lz = ((t * 256) / ll) | 0;
  ll = isqrt(90 * 90 + 64 * 64 + 230 * 230);
  const fx = ((90 * 256) / ll) | 0, fy = ((-64 * 256) / ll) | 0, fz = ((230 * 256) / ll) | 0;
  for (let iy = 0; iy < 128; iy++) {
    for (let ix = 0; ix < 128; ix++) {
      const nx = (ix - 64) * 16, ny = (iy - 64) * 16;
      const len = isqrt(nx * nx + ny * ny + 65536);
      let kk = ((nx * lx + ny * ly + 256 * lz) / len) | 0;
      let ff = ((nx * fx + ny * fy + 256 * fz) / len) | 0;
      kk = kk < 0 ? 0 : kk > 255 ? 255 : kk;
      ff = ff < 0 ? 0 : ff > 255 ? 255 : ff;
      s.KEYT[iy * 128 + ix] = kk;
      s.FILT[iy * 128 + ix] = ff;
    }
  }
}

// cells to LEDs: each LED takes a quarter of the farther cell and three of the nearer, both ways.
// The depth and the shadow go together, the depth above bit 12 and the shadow below it.
function up(s) {
  const src = s.C, HU = s.HU, DD = s.DD, SS = s.SS;
  for (let cy = 0; cy < GH; cy++) {
    const row = cy * GW, o = cy * W;
    HU[o] = 4 * src[row];
    for (let c = 0; c < GW - 1; c++) {
      const a = src[row + c], b = src[row + c + 1];
      HU[o + 2 * c + 1] = 3 * a + b;
      HU[o + 2 * c + 2] = a + 3 * b;
    }
    HU[o + W - 1] = 4 * src[row + GW - 1];
  }
  for (let y = 0; y < H; y++) {
    let r0, r1, w0, w1;
    if (y & 1) {
      const c0 = y >> 1;
      r0 = c0 * W;
      r1 = (c0 + 1 > GH - 1 ? GH - 1 : c0 + 1) * W;
      w0 = 3;
      w1 = 1;
    } else {
      const c1 = y >> 1;
      r0 = (c1 - 1 < 0 ? 0 : c1 - 1) * W;
      r1 = c1 * W;
      w0 = 1;
      w1 = 3;
    }
    const o = y * W, q = (y + 1) * DW + 1;
    for (let x = 0; x < W; x++) {
      const v = w0 * HU[r0 + x] + w1 * HU[r1 + x];
      DD[q + x] = v >> 16;
      SS[o + x] = (v & 4095) >> 4;
    }
    DD[q - 1] = DD[q];
    DD[q + W] = DD[q + W - 1];
  }
  for (let x = 0; x < DW; x++) {
    DD[x] = DD[DW + x];
    DD[(H + 1) * DW + x] = DD[H * DW + x];
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  if (s.rvb !== s.rv) {
    s.rvb = s.rv;
    light(s);
  }
  const C = s.C, V = s.V, E = s.E, S = s.S;
  for (let i = 0; i < GN; i++) C[i] = (((V[i] >> 8) + E[i]) << 12) + S[i];
  up(s);
  const DD = s.DD, SS = s.SS, KEYT = s.KEYT, FILT = s.FILT, drop = s.drop;
  // A dent is never deeper than 16 times the hardest press, 3920, so a slope stays within 62 of
  // the table's middle and no LED comes out over 480.
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let q = (y + 1) * DW + 1;
    let hz = -DD[q];
    for (let x = 0; x < W; x++, q++) {
      const p = row + x;
      const d = DD[q];
      const ti = ((((DD[q + DW] - DD[q - DW]) * 8) >> 9) + 64) * 128 + (((DD[q + 1] - DD[q - 1]) * 8) >> 9) + 64;
      // the lamp: walls before this LED that stand above the line to the lamp hide it
      hz -= drop;
      if (-d > hz) hz = -d;
      let sh = hz + d;
      if (sh > 256) sh = 256;
      const shh = SS[p];
      if (shh > sh) sh = shh;
      const k = (KEYT[ti] * (256 - sh) * LF[p]) >> 16;
      const di = d >> 5;
      const f = (FILT[ti] * AO[di]) >> 8;
      const r = ((k * KEYC[0] + f * FILC[0]) >> 8) + BR[di];
      const g = ((k * KEYC[1] + f * FILC[1]) >> 8) + BG[di];
      const b = ((k * KEYC[2] + f * FILC[2]) >> 8) + BB[di];
      display.setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
}
