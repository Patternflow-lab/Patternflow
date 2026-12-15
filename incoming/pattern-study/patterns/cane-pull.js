// ===== Patternflow pattern =====
// Title:   Cane Pull
// Family:  canework
// Idea:    A sugar-candy cane is pulled thinner, so the picture through its cut end shrinks without changing, and when it is a third of its width it is cut into lengths that are laid round one of them, pressed, filled with soft sugar and wrapped in a new sheet, so the old picture becomes one cell of the new one and the panel keeps showing the cane of the cane of the cane.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 507; the reduce, cut and bundle loop of hard-candy and glass cane work, drawn as a cross-section that looks itself up again one level down
// Round:   507
// ===============================
// @matrix 64x128
// @knobs Pinch=-1..1, Pieces=0..4, Twist=-1..1, Skin=-1..1
//
// Knob 1: Pinch. How the lengths are shaped before they are bundled. At -1 they stay round and small, so they sit in the soft sugar like beads; at the opening they are round and just touch; towards 1 each is pinched into a petal with its point to the middle, and the bundle turns into a flower.
// Knob 2: Pieces. How many lengths go round the middle one: four, five, six at the opening, eight or ten.
// Knob 3: Twist. How far the bundle is twisted before it is pulled. At the opening it is not, and the lengths lie straight round the middle; turned either way they swirl, more the farther out they lie, and each twist stays inside the cane as it shrinks.
// Knob 4: Skin. The sheet wrapped round each bundle. At -1 there is none and the lengths are bound only by the soft sugar; at the opening it is a thin band of three layers; at 1 it is thick, and the cane reads as rings within rings.

const W = 64;
const H = 128;
const DM = 8; // levels kept, the oldest first to go
const NT = [4, 5, 6, 8, 10]; // lengths round the middle at Pieces 0 to 4
const MT = [4096, 4096, 4014, 2488, 1795]; // radius of a length against the middle one, Q12
const LC0 = 373584; // log2 of 40 in Q16: the thinnest a cane is cut, its radius in LED
const LCR = 35880; // up to log2 of 64: each cane is cut somewhere between, and the next begins with its middle piece that size
const VZ = 14; // the pull, Q16 octaves a millisecond (a fifth of an octave a second on average)
const EXP2 = [65536, 66250, 66971, 67700, 68438, 69183, 69936, 70698, 71468, 72246, 73032, 73828, 74632, 75444, 76266, 77096, 77936, 78785, 79642, 80510, 81386, 82273, 83169, 84074, 84990, 85915, 86851, 87796, 88752, 89719, 90696, 91684, 92682, 93691, 94711, 95743, 96785, 97839, 98905, 99982, 101070, 102171, 103283, 104408, 105545, 106694, 107856, 109031, 110218, 111418, 112631, 113858, 115098, 116351, 117618, 118899, 120194, 121502, 122825, 124163, 125515, 126882, 128263, 129660, 131072];
const LOG2 = [0, 1466, 2909, 4331, 5732, 7112, 8473, 9814, 11136, 12440, 13727, 14996, 16248, 17484, 18704, 19909, 21098, 22272, 23433, 24579, 25711, 26830, 27936, 29029, 30109, 31178, 32234, 33279, 34312, 35334, 36346, 37346, 38336, 39316, 40286, 41246, 42196, 43137, 44068, 44990, 45904, 46809, 47705, 48593, 49472, 50344, 51207, 52063, 52911, 53751, 54584, 55410, 56229, 57040, 57845, 58643, 59434, 60219, 60997, 61769, 62534, 63294, 64047, 64794, 65536];
// atan of 2^-i in 1/65536 of a turn, for the vectoring CORDIC
const CAT = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0];
const BOARD = 0x0d0c10;
// a level once bundled is kept as a picture: 128 texels across, then 64, 32 and 16
const MR = [64, 32, 16, 8];
const MO = [0, 16384, 20480, 21504];
const TN = 21760;
const BR = 2; // rows of the next picture baked a frame
// boiled-sugar colours
const PAL = [
  0xeee6d8, // opaque white
  0xc42838, // cherry
  0x46b48c, // mint
  0xecc846, // lemon
  0xe87028, // tangerine
  0x7846a8, // grape
  0x4078c8, // blue
  0xe678a0, // rose
  0x281e24, // liquorice
  0xbe7832, // barley sugar
  0x96be3c, // lime
  0x2896a0, // teal
];
// the two colours one maker keeps on the slab beside the white for a while
const THEMES = [
  [1, 2],
  [4, 3],
  [5, 7],
  [6, 11],
  [9, 1],
  [7, 10],
  [11, 3],
  [8, 1],
];

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 262144) / (20971520 - 4 * v));
  SIN[i] = q;
  SIN[i + 2048] = -q;
}
// atan(t / 1024) in 1/65536 of a turn
const ATAN = new Int32Array(1025);
for (let t = 0; t <= 1024; t++) {
  let x = 1 << 20;
  let y = t << 10;
  let z = 0;
  for (let i = 0; i < 16; i++) {
    const xs = x >> i;
    const ys = y >> i;
    if (y > 0) {
      x += ys;
      y -= xs;
      z += CAT[i];
    } else {
      x -= ys;
      y += xs;
      z -= CAT[i];
    }
  }
  ATAN[t] = z;
}
// square roots of 256 to 1023 times 4096, for the normalised root
const SQ = new Int32Array(1024);
for (let i = 256; i < 1024; i++) {
  const v = i * 4096;
  let s = 0;
  for (let b = 1 << 15; b > 0; b >>= 1) if ((s + b) * (s + b) <= v) s += b;
  SQ[i] = s;
}
// 1 / w for a pinch width w in Q8, as Q12
const RCP = new Int32Array(1025);
for (let i = 1; i <= 1024; i++) RCP[i] = Math.floor(1048576 / i);
// where length j of n lies, 1/65536 turn
const CJT = new Int32Array(110);
for (let n = 1; n <= 10; n++) for (let j = 0; j < n; j++) CJT[n * 10 + j] = Math.floor((j * 65536) / n);
const PX = new Int32Array(W);
// the cane slides along the slab, up to 16 LED either way, in sixteenths of a LED
const KR = 1272; // rows of the polar table either side of the middle, a sixteenth of a LED apart
const P1 = 67000;
const P2 = 41000;

function atan2q(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay > ax) a = 16384 - ATAN[((ax << 10) / ay) | 0];
  else a = ATAN[((ay << 10) / ax) | 0];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

// square root of a Q24 value as Q12
function isq(v) {
  if (v <= 0) return 0;
  const bl = 32 - Math.clz32(v);
  const k = (bl - 21) >> 1;
  const n = k >= 0 ? v >> (2 * k) : v << (-2 * k);
  const s = SQ[n >> 12];
  return k >= 0 ? s << k : s >> -k;
}

// log2 of a Q12 value above 1, as Q16
function lg2(v) {
  const bl = 31 - Math.clz32(v);
  const n = bl >= 16 ? v >> (bl - 16) : v << (16 - bl);
  const f = n - 65536;
  const i = f >> 10;
  const fr = f & 1023;
  const l = LOG2[i] + (((LOG2[i + 1] - LOG2[i]) * fr) >> 10);
  return ((bl - 12) << 16) + l;
}

// 2^(z / 65536) * 256
function ex2(z) {
  const e = z >> 16;
  const f = z & 65535;
  const i = f >> 10;
  const fr = f & 1023;
  const m = EXP2[i] + (((EXP2[i + 1] - EXP2[i]) * fr) >> 10);
  return e >= 8 ? m << (e - 8) : m >> (8 - e);
}

// smoothstep of a Q12 fraction
function ss(t) {
  if (t <= 0) return 0;
  if (t >= 4096) return 4096;
  return (((t * t) >> 12) * (12288 - 2 * t)) >> 12;
}

// b over a by w of 256
function mix(a, b, w) {
  if (w <= 0) return a;
  if (w >= 256) return b;
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const r = ar + ((((b >> 16) & 255) - ar) * w >> 8);
  const g = ag + ((((b >> 8) & 255) - ag) * w >> 8);
  const bl = ab + (((b & 255) - ab) * w >> 8);
  return (r << 16) | (g << 8) | bl;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: true,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0,
    k3s: 0,
    k4s: 0,
    ni: 2,
    tp: 0, // the level being bundled
    nl: 0, // levels kept
    z: 0, // log2 of the LED a unit of the top level spans, Q16
    z0: 0, // and where it stood when the top level was begun
    lc: 0, // log2 of the LED its whole radius will span when it is cut
    u: 0, // how far the top level is from its middle piece to all of it, Q12
    lt: 0, // log2 of the top level's whole radius, Q16
    s8: 0, // LED a unit of the top level spans, Q8
    theme: 0,
    par: 0,
    rot: 0,
    // per level
    n: new Int32Array(DM),
    nix: new Int32Array(DM),
    m: new Int32Array(DM), // a length's radius, Q12 of the middle piece's
    im: new Int32Array(DM), // 1 / m, Q12
    rr: new Int32Array(DM), // where the lengths' centres lie, Q12
    op: new Int32Array(DM), // the bundle's radius before its sheet, Q12
    T: new Int32Array(DM), // the whole radius, Q12
    it: new Int32Array(DM), // 1 / T, Q12 of 4096 (2^24 / T)
    pe: new Int32Array(DM), // pinch, Q12
    tw: new Int32Array(DM), // twist, 1/65536 turn a unit of radius
    r0: new Int32Array(DM), // where the first length lies, 1/65536 turn
    b1: new Int32Array(DM), // edges of the sheet's three layers, Q12
    b2: new Int32Array(DM),
    fill: new Int32Array(DM),
    c1: new Int32Array(DM),
    c2: new Int32Array(DM),
    c3: new Int32Array(DM),
    cav: new Int32Array(DM), // what the first level's lengths are made of
    pm: new Int32Array(DM), // which lengths are plain rods, a bit each
    pc: new Int32Array(DM), // and their colour
    // the top level's making
    doff: new Int32Array(10), // how far each length still has to come, Q12
    fr: 0, // soft sugar has reached this radius, Q12
    wa: 0, // the sheet has gone this far round, 1/65536 turn
    ws: 0, // and started here
    // the piece ring of the level being drawn, where a length can be at all, Q12
    rlo: 0,
    rhi: 0,
    ra: new Int32Array(W * (2 * KR + 1)), // distance (Q8 LED) and direction from the middle, a row every sixteenth of a LED
    d1: 0, // where the cane is in its two slides along the slab, ms
    d2: 0,
    oy: 0, // and how far it is from the panel's middle, a sixteenth of a LED
    tex: [new Int32Array(TN), new Int32Array(TN)], // the level under the top, and the one being made from it
    cur: 0,
    bk: -1, // the next row of the top level's picture to bake, -1 before it is begun
    bs1: 0, // the knobs it is being baked at
    bs2: 0,
    bs3: 0,
    bs4: 0,
  };
}

// a level's shape from the knobs
function shape(st, i, k1, ni, k3, k4) {
  const n = NT[ni];
  st.n[i] = n;
  st.nix[i] = ni;
  let m = MT[ni];
  if (k1 < 0) m = (m * (4096 + ((k1 * 1229) >> 12))) >> 12;
  st.m[i] = m;
  st.im[i] = (16777216 / m) | 0;
  st.pe[i] = k1 > 0 ? k1 : 0;
  st.rr[i] = 4096 + MT[ni];
  const op = 4096 + 2 * MT[ni];
  st.op[i] = op;
  st.tw[i] = (k3 * 9830) >> 12;
  const sk = k4 > -4096 ? ((k4 + 4096) * 450) >> 12 : 0; // the sheet, Q12 of op
  const T = op + ((op * sk) >> 12);
  st.T[i] = T;
  st.it[i] = (16777216 / T) | 0;
  st.b1[i] = op + (((T - op) * 901) >> 12);
  st.b2[i] = op + (((T - op) * 3195) >> 12);
}

// a new level on top of the old: its colours from the slab, the soft
// sugar white in one bundle and coloured in the next
function make(st, i, child) {
  if (rnd() % 3 === 0) st.theme = rnd() % THEMES.length;
  const th = THEMES[st.theme];
  const o = rnd() & 1;
  const A = PAL[th[o]];
  const B = PAL[th[o ^ 1]];
  st.par ^= 1;
  let f = st.par ? A : PAL[0];
  // the soft sugar has to stand apart from the old cane's outside
  if (child >= 0 && f === st.c3[child]) f = st.par ? B : PAL[3];
  st.fill[i] = f;
  st.c2[i] = st.par ? PAL[0] : A;
  st.c1[i] = B;
  st.c3[i] = st.par ? A : PAL[0];
  st.r0[i] = rnd() & 65535;
  st.cav[i] = B;
  // a third of the lengths are plain rods of clear sugar tinted with the
  // second colour; the first is always a length of the old cane
  let pm = 0;
  for (let j = 1; j < 10; j++) if (rnd() % 3 === 0) pm |= 1 << j;
  st.pm[i] = pm;
  st.pc[i] = mix(BOARD, B, 110);
}

function knobsOf(st, input) {
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  return [Math.floor(k1 * 4096), Math.floor(k2 + 0.5), Math.floor(k3 * 4096), Math.floor(k4 * 4096)];
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.theme = rnd() % THEMES.length;
  for (let k = 0; k <= 2 * KR; k++)
    for (let x = 0; x < W; x++) {
      const dx = (2 * x - 63) * 128;
      const dy = (k - KR) * 16;
      st.ra[k * W + x] = (isq(dx * dx + dy * dy) << 16) | atan2q(dy, dx);
    }
  st.d1 = rnd() % P1;
  st.d2 = rnd() % P2;
}

// the top level's lengths come in, the soft sugar fills and the sheet goes round
function making(st) {
  const i = st.tp;
  const n = st.n[i];
  const u = st.u;
  for (let j = 0; j < n; j++) {
    const s0 = 300 + ((j * 1700) / n | 0);
    const d = ss((((u - s0) * 4096) / 900) | 0);
    const e = 4096 - d;
    st.doff[j] = (((e * e) >> 12) * 12288) >> 12;
    if (d === 0) st.doff[j] = 49152;
  }
  const op = st.op[i];
  st.fr = 4096 + (((op - 4096) * ss((((u - 2200) * 4096) / 700) | 0)) >> 12);
  if (u < 2200) st.fr = 0;
  st.wa = (ss((((u - 2900) * 4096) / 1000) | 0) * 16) | 0;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const [t1, ni, t3, t4] = knobsOf(st, input);
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k3s = t3;
    st.k4s = t4;
    st.ni = ni;
    // a cane already four bundles deep, the fifth being laid
    make(st, 0, -1);
    shape(st, 0, t1, ni, t3, t4);
    for (let i = 1; i < 5; i++) {
      make(st, i, i - 1);
      shape(st, i, t1, ni, t3, t4);
    }
    st.tp = 4;
    st.nl = 5;
    bake(st, 0, null, st.tex[0]);
    for (let i = 1; i < 4; i++) bake(st, i, st.tex[(i - 1) & 1], st.tex[i & 1]);
    st.cur = 1;
    st.lt = lg2(st.T[4]);
    st.z0 = LC0 + (rnd() % LCR);
    st.lc = LC0 + (rnd() % LCR);
    st.z = st.z0 - (((st.z0 - st.lc + st.lt) * 1500) >> 12);
    st.ws = rnd() & 65535;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    st.ni = ni;
  }
  const tp = st.tp;
  shape(st, tp, st.k1s, st.ni, st.k3s, st.k4s);
  st.lt = lg2(st.T[tp]);
  // the pull quickens as the cane thins, the way a pulled rod necks: 0.6 of
  // VZ while the lengths are laid, 1.4 of it when the sheet is on
  st.z -= (VZ * ms * (2458 + ((3277 * st.u) >> 12))) >> 12;
  let u = (((st.z0 - st.z) * 4096) / (st.z0 - st.lc + st.lt)) | 0;
  // from halfway the top level is baked into the spare picture a few rows a
  // frame, and begun again if the knobs have moved it since
  const D = 2 * MR[0];
  const same = st.bk >= 0 && st.bs1 === st.k1s && st.bs2 === st.ni && st.bs3 === st.k3s && st.bs4 === st.k4s;
  if (u >= 2048 && !same) {
    st.bk = 0;
    st.bs1 = st.k1s;
    st.bs2 = st.ni;
    st.bs3 = st.k3s;
    st.bs4 = st.k4s;
  }
  if (u >= 4096) {
    // bundled and wrapped: it becomes the middle piece of the next
    if (st.bk < D) {
      bakeRows(st, tp, st.tex[st.cur], st.tex[st.cur ^ 1], st.bk, D);
      bakeMips(st.tex[st.cur ^ 1]);
    }
    st.bk = -1;
    st.cur ^= 1;
    st.z += st.lt;
    const nt = (tp + 1) % DM;
    st.tp = nt;
    if (st.nl < DM) st.nl++;
    make(st, nt, tp);
    shape(st, nt, st.k1s, st.ni, st.k3s, st.k4s);
    st.lt = lg2(st.T[nt]);
    st.ws = rnd() & 65535;
    st.z0 = st.z;
    st.lc = LC0 + (rnd() % LCR);
    u = 0;
  } else if (u >= 2048 && st.bk < D) {
    const y1 = st.bk + BR < D ? st.bk + BR : D;
    bakeRows(st, tp, st.tex[st.cur], st.tex[st.cur ^ 1], st.bk, y1);
    st.bk = y1;
    if (y1 === D) bakeMips(st.tex[st.cur ^ 1]);
  }
  st.u = u < 0 ? 0 : u;
  making(st);
  st.s8 = ex2(st.z);
  st.d1 = (st.d1 + ms) % P1;
  st.d2 = (st.d2 + ms) % P2;
  st.oy = (160 * SIN[((st.d1 * 4096) / P1) | 0] + 96 * SIN[((st.d2 * 4096) / P2) | 0]) >> 14;
}

// the picture of a level, cs pixels across its radius (Q8), at (qx, qy) of
// its whole radius 4096: the mip that is one to two texels a pixel
function look(tex, cs, qx, qy, soft) {
  // a picture baked into the next takes the mip nearest a texel a texel,
  // within 1.4 either way, so the levels further down come out as soft
  // dots, not speckle
  const k = soft ? (cs >= 11585 ? 0 : cs >= 5793 ? 1 : cs >= 2896 ? 2 : 3) : cs >= 8192 ? 0 : cs >= 4096 ? 1 : cs >= 2048 ? 2 : 3;
  const R = MR[k];
  const e = 2 * R - 1;
  let tx = ((qx + 4096) * R) >> 12;
  let ty = ((qy + 4096) * R) >> 12;
  tx = tx < 0 ? 0 : tx > e ? e : tx;
  ty = ty < 0 ? 0 : ty > e ? e : ty;
  return tex[MO[k] + ty * 2 * R + tx];
}

// where level i's lengths can lie when a unit spans s pixels (Q8)
function ring(st, i, top, s) {
  const ma = ((512 << 12) / s) | 0;
  let dm = 0;
  if (top) for (let j = 0; j < st.n[i]; j++) if (st.doff[j] < 49152 && st.doff[j] > dm) dm = st.doff[j];
  st.rlo = st.rr[i] - st.m[i] - ma;
  st.rhi = st.rr[i] + dm + (st.pe[i] > 0 ? 2 : 1) * st.m[i] + 2 * ma; // a petal is 1.4 times as wide at its outer end
}

// what lies at radius r apart from the pieces: soft sugar, the sheet or the slab
function base(st, i, top, r, th, s) {
  const fill = st.fill[i];
  const op = st.op[i];
  if (r < op) {
    const fr = st.fr;
    if (!top || fr >= op) return fill;
    if (fr <= 0) return BOARD;
    const d = ((fr - r) * s) >> 12;
    return d >= 128 ? fill : d <= -128 ? BOARD : mix(BOARD, fill, 128 + d);
  }
  let c;
  if (r < st.b1[i]) c = st.c1[i];
  else if (r < st.b2[i]) c = st.c2[i];
  else c = st.c3[i];
  const d1 = ((r - st.b1[i]) * s) >> 12;
  if (d1 > -128 && d1 < 128) c = mix(st.c1[i], st.c2[i], 128 + d1);
  const d2 = ((r - st.b2[i]) * s) >> 12;
  if (d2 > -128 && d2 < 128) c = mix(st.c2[i], st.c3[i], 128 + d2);
  const d0 = ((r - op) * s) >> 12;
  if (d0 < 128) c = mix(fill, c, 128 + d0);
  if (top) {
    const de = ((st.T[i] - r) * s) >> 12;
    if (de < 128) c = mix(BOARD, c, 128 + de);
    if (st.wa < 65536) {
      const a = (th - st.ws) & 65535;
      const lead = (((((st.wa - a) * r) >> 16) * s >> 12) * 201) >> 5;
      c = lead <= -128 ? BOARD : lead >= 128 ? c : mix(BOARD, c, 128 + lead);
    }
  }
  return c;
}

// colour at radius r, angle th, or (x, y), in level i's units (Q12, the middle
// piece's radius 4096), where a unit spans s pixels (Q8); tex holds the level under it
function shade(st, i, top, r, th, x, y, s, tex) {
  // the middle piece: the cane as it was before this bundle
  const dc = ((4096 - r) * s) >> 12;
  if (dc >= 128) return tex ? look(tex, s, x, y, !top) : st.cav[i];
  if (dc > -128) return mix(base(st, i, top, r, th, s), tex ? look(tex, s, x, y, !top) : st.cav[i], 128 + dc);
  if (r < st.rlo || r > st.rhi) return base(st, i, top, r, th, s);
  // the lengths round it
  const n = st.n[i];
  const t2 = (th - ((st.tw[i] * (r - 4096)) >> 12)) & 65535;
  const a0 = (t2 - st.r0[i]) & 65535;
  let j = (a0 * n + 32768) >> 16;
  if (j >= n) j -= n;
  const dl = ((a0 - CJT[n * 10 + j] + 32768) & 65535) - 32768;
  const da = dl & 65535;
  const rr = top ? st.rr[i] + st.doff[j] : st.rr[i];
  const u = ((r * SIN[((da >> 4) + 1024) & 4095]) >> 14) - rr;
  const im = st.im[i];
  const qu = (u * im) >> 12;
  if (qu > 8192 || qu < -8192) return base(st, i, top, r, th, s);
  const v = (r * SIN[(da >> 4) & 4095]) >> 14;
  let qv = (v * im) >> 12;
  const pe = st.pe[i];
  if (pe > 0) {
    let w = 4096 + ((pe * (((2355 * qu) >> 12) - 717)) >> 12);
    if (w < 820) w = 820;
    if (w > 16384) w = 16384;
    qv = (qv * RCP[w >> 4]) >> 12;
  }
  if (qv > 8192 || qv < -8192) return base(st, i, top, r, th, s);
  const q2 = qu * qu + qv * qv;
  const pl = (st.m[i] * s) >> 12; // the length's radius in pixels, Q8
  const dp = (((16777216 - q2) >> 12) * pl) >> 13;
  if (dp <= -128) return base(st, i, top, r, th, s);
  const cp = (st.pm[i] >> j) & 1 ? st.pc[i] : tex ? look(tex, pl, qu, qv, !top) : st.cav[i];
  return dp >= 128 ? cp : mix(base(st, i, top, r, th, s), cp, 128 + dp);
}

// rows y0 to y1 of level i, bundled and wrapped, kept as a picture in dst,
// with src the level under it
function bakeRows(st, i, src, dst, y0, y1) {
  const T = st.T[i];
  const D = 2 * MR[0];
  const s = ((MR[0] << 20) / T) | 0; // texels a unit, Q8
  ring(st, i, false, s);
  for (let ty = y0; ty < y1; ty++) {
    const y = (((2 * ty + 1 - D) * T) / D) | 0;
    for (let tx = 0; tx < D; tx++) {
      const x = (((2 * tx + 1 - D) * T) / D) | 0;
      dst[ty * D + tx] = shade(st, i, false, isq(x * x + y * y), atan2q(y, x), x, y, s, src);
    }
  }
}

// and its smaller copies, each texel the mean of four
function bakeMips(dst) {
  for (let k = 1; k < 4; k++) {
    const R = MR[k];
    const D2 = 2 * R;
    const P = 4 * R;
    const o = MO[k];
    const q = MO[k - 1];
    for (let ty = 0; ty < D2; ty++)
      for (let tx = 0; tx < D2; tx++) {
        const p = q + 2 * ty * P + 2 * tx;
        const a = dst[p];
        const b = dst[p + 1];
        const c = dst[p + P];
        const d = dst[p + P + 1];
        const rr = (((a >> 16) & 255) + ((b >> 16) & 255) + ((c >> 16) & 255) + ((d >> 16) & 255)) >> 2;
        const gg = (((a >> 8) & 255) + ((b >> 8) & 255) + ((c >> 8) & 255) + ((d >> 8) & 255)) >> 2;
        const bb = ((a & 255) + (b & 255) + (c & 255) + (d & 255)) >> 2;
        dst[o + ty * D2 + tx] = (rr << 16) | (gg << 8) | bb;
      }
  }
}

function bake(st, i, src, dst) {
  bakeRows(st, i, src, dst, 0, 2 * MR[0]);
  bakeMips(dst);
}

export function draw(display, params) {
  if (!params.st || !params.st.built || params.st.nl === 0) update(0, null, params);
  const st = params.st;
  const s = st.s8;
  const step = ((1 << 28) / s) | 0; // units a LED, Q20
  const tp = st.tp;
  const tex = st.tex[st.cur];
  ring(st, tp, true, s);
  for (let x = 0; x < W; x++) PX[x] = ((2 * x - 63) * step) >> 9;
  let p = 0;
  for (let y = 0; y < H; y++) {
    const dy = 16 * y - 1016 - st.oy;
    const py = (dy * step) >> 12;
    const row = (dy + KR) * W;
    for (let x = 0; x < W; x++, p++) {
      const ra = st.ra[row + x];
      const c = shade(st, tp, true, ((ra >> 17) * step) >> 15, ra & 65535, PX[x], py, s, tex);
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
  }
}
