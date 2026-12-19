// ===== Patternflow pattern =====
// Title:   Jwibul
// Family:  jwibul
// Idea:    On the first full moon children whirl tin cans of burning charcoal on wires over a harvested paddy, and the faster a can flies the more air it drinks through its punched holes, so its coals blaze white and spray sparks, while a tiring arm lets the circle sag into a pendulum swing that glows down to red until the child pumps it back over the top, and now and then a can let go flies off in a long arc and sets the dry grass of the banks smouldering.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: jwibulnori, the fire-can game of Daeboreum, the first full moon of the lunar year in Korea; original, pattern round 622
// Round:   622
// ===============================
// @matrix 64x128
// @knobs Stamina=-1..1, Cans=0..4, Stubble=-1..1, Swing=-1..1
//
// Knob 1: Stamina. How long the children keep pumping. At -1 they tire in a few seconds and rest
// for longer, so the cans hang and swing as pendulums, glowing red, and only now and then go over
// the top; in the middle they whirl for a while and rest a while; at 1 they never tire and every
// can flies as a fast white ring throwing showers of sparks.
// Knob 2: Cans. How many children are out on the paddy: one at 0, four in the middle, nine at 4.
// Knob 3: Stubble. How dry the field is. At -1 damp, and no spark catches; in the middle the grass
// on the banks between the paddies catches now and then and a line of fire creeps along a bank and
// dies; at 1 bone dry, and fires run along the banks and out across the stubble and leave it black.
// Knob 4: Swing. How the children swing. At -1 every can turns in an upright circle that faces us;
// in the middle the circles turn this way and that; at 1 the cans go round overhead and the rings
// lie flat above the children's heads.
//
// Seen from the top of a bank six metres up, under the full moon behind us, a harvested paddy runs
// to dark hills and a village's few lights. The moon lights the straw stubble pale and the grassy
// banks dark. A child stands in the field and swings a tin can on a wire. The can is full of
// charcoal and punched all over with holes, and the faster it flies the more air rushes through
// them, so the coals heat from red to white over a second or two and slowly cool when it slows.
// Each child pumps for a while and rests for a while. Pumping, the can goes over the top and the
// eye keeps a ring of fire; resting, the can loses speed, cannot get over the top any more and
// swings as a pendulum, glowing down, until the child pumps again and the swings grow back over
// the top. The can lights the stubble round the child and the child stands dark in the light.
// Sparks fly off along the circle, slow in the air and fall cooling; where a hot one lands on dry
// grass it can catch. The children walk about slowly as they swing. Every minute or two one lets
// go: the can flies off in an arc, bounces and lies glowing in the field, where it may set the
// grass alight, and the child gets a fresh can that starts dull red.
//
// Everything is integer and runs at 120 ticks a second. A can's angle is a pendulum's, 65536 to
// the turn, pushed by the child, slowed by the air and pulled down by gravity along a circle whose
// plane Swing tilts. The field is a 64 by 64 grid of half-metre cells of fuel and heat. The view is
// a pinhole with its horizon high on the panel, so every row of ground lies at one distance. The
// device twin, jwibul.h, draws the same frames; the random generator is a xorshift seeded from two
// 32-bit draws and the sine is Bhaskara's.

const W = 64, H = 128, N = W * H;
const TICK = 8333; // 120 ticks a second
const PRE = 3600; // ticks the children have been out before the panel opens: thirty seconds
const HZ = 8; // the horizon's row
const FQ = 1280; // the lens: 80 LEDs to the metre at a metre's distance, Q4
const HC = 1536; // the eye's height over the field, Q8 metres: six metres up the bank
const NK = 9; // children at most
const NS = 384; // sparks at most
const NG = 6; // cans let go at most
const TL = 40; // the ticks of a can's path the eye keeps: a third of a second
const GW = 64, GH = 64, GN = GW * GH; // the field's grid of half-metre cells
const GU0 = -4096, GV0 = 1024; // its near left corner, Q8 m: 16 m to the left, 4 m out
const LAY = 2000; // LEDs of the field laid again a frame, at most
const LR2 = 1048576; // how far a can's light reaches, squared, Q16 square metres: 4 m

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];

function isqrt(n) {
  let r = 0, b = 1 << 30;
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

// a hash of two lattice points and a salt, -127..127
function hsh(i, j, s) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h % 255) - 127;
}

// coals by heat, 0..255: dull red, orange, yellow, white
const HEAT = new Int32Array(768);
{
  const A = [
    [0, 26, 2, 0], [48, 104, 10, 0], [96, 196, 38, 4], [144, 255, 96, 14],
    [192, 255, 166, 54], [232, 255, 218, 132], [255, 255, 244, 206],
  ];
  for (let t = 0; t < 256; t++) {
    let k = 0;
    while (k < A.length - 2 && t > A[k + 1][0]) k++;
    const a = A[k], b = A[k + 1], f = tdiv((t - a[0]) * 256, b[0] - a[0]);
    for (let c = 0; c < 3; c++) HEAT[t * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8);
  }
}
// a can's light on the ground by squared distance (q = d2 >> 12), of 256
const FALL = new Int32Array(256);
for (let q = 0; q < 256; q++) FALL[q] = tdiv(tdiv(256 * 24, 24 + q) * (255 - q), 255);
// soft dots for the cans' paths, at four sub-LED places a side: a small one and a big one, 5x5
const KS = new Int32Array(16 * 25), KB = new Int32Array(16 * 25);
for (let sy = 0; sy < 4; sy++)
  for (let sx = 0; sx < 4; sx++)
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        const dx = (i - 2) * 16 + 8 - (sx * 4 + 2), dy = (j - 2) * 16 + 8 - (sy * 4 + 2);
        const d2 = dx * dx + dy * dy;
        const o = (sy * 4 + sx) * 25 + j * 5 + i;
        let a = 256 - tdiv(d2 * 256, 400); // radius 1.25 LEDs
        KS[o] = a > 0 ? (a * a) >> 8 : 0;
        a = 256 - tdiv(d2 * 256, 900); // radius 1.9 LEDs
        KB[o] = a > 0 ? (a * a) >> 8 : 0;
      }
// the glare round a can, 9x9, of 256
const KH = new Int32Array(81);
for (let j = 0; j < 9; j++)
  for (let i = 0; i < 9; i++) {
    const d2 = (i - 4) * (i - 4) + (j - 4) * (j - 4);
    const a = 256 - tdiv(d2 * 256, 21);
    KH[j * 9 + i] = a > 0 ? (a * a) >> 9 : 0;
  }
// a child's outline: half its width, Q8 m, at 64 steps up its 1.3 m
const SIL = new Int32Array(64);
for (let k = 0; k < 64; k++) {
  const hh = tdiv(k * 333, 64); // Q8 m
  let w = 0;
  if (hh < 120) w = 26 + tdiv((hh * 6), 120); // legs
  else if (hh < 250) w = 38 + tdiv(((hh - 120) * 10), 130); // body
  else if (hh < 266) w = 20; // neck
  else {
    const d = hh - 299; // head, 0.13 m across the middle
    const r2 = 33 * 33 - d * d;
    w = r2 > 0 ? isqrt(r2) : 0;
  }
  SIL[k] = w;
}

// the knobs' anchors at -1, 0 and 1
const KIDS = [1, 2, 4, 6, 9];
const DPA = [300, 960, 3600]; // how long a child pumps, ticks
const DRA = [840, 480, 120]; // and rests
const KPA = [190, 256, 300]; // how hard, of 256
const IGS = [0, 500, 7000]; // a hot spark's chance to light grass where it lands, of 65536
const IGC = [0, 500, 5000]; // a fallen can's, every fire step
const SPA = [16, 600, 3200]; // a fire's chance to catch the next cell, every step
const HDA = [16, 8, 5]; // how fast a fire dies, every step
const BTA = [0, 170, 887]; // how far the circles tip from upright, of 4096 a turn
const YSA = [0, 420, 300]; // how far they turn from facing us

function newState() {
  return {
    init: 0, acc: 0, tc: 0, rs: 1, ly0: 0, ly1: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, nk: 4,
    // the children
    KU: new Int32Array(NK), KV: new Int32Array(NK), // where each stands, Q12 m
    KTU: new Int32Array(NK), KTV: new Int32Array(NK), // where it is walking to
    KBV: new Int32Array(NK), // and how far out it keeps to
    KW: new Int32Array(NK), // ticks before it picks a new place
    KR: new Int32Array(NK), KG: new Int32Array(NK), KP: new Int32Array(NK), // its wire, Q8 m; gravity along it; and its arm
    KY: new Int32Array(NK), KSD: new Int32Array(NK), // which way its circle turns from us, and which way round
    PH: new Int32Array(NK), OM: new Int32Array(NK), // the can's angle, 65536 a turn, and how fast, Q8 of that a tick
    EM: new Int32Array(NK), ET: new Int32Array(NK), EF: new Int32Array(NK), // pumping or resting, for how long, how hard
    T: new Int32Array(NK), SE: new Int32Array(NK), // the coals' heat, Q12, and sparks owed
    RW: new Int32Array(NK), // ticks before the child lets go
    CU: new Int32Array(NK), CH: new Int32Array(NK), CV: new Int32Array(NK), // the can, Q8 m
    VU: new Int32Array(NK), VH: new Int32Array(NK), VV: new Int32Array(NK), // and its velocity, Q16 m a tick
    TX: new Int32Array(NK * TL), TY: new Int32Array(NK * TL), // its path on the panel, Q4
    TP: new Int32Array(NK), TN: new Int32Array(NK), // the newest point, and how many
    // the cans let go
    GA: new Int32Array(NG), GR: new Int32Array(NG), // in the air or lying, and how long it has lain
    GXU: new Int32Array(NG), GXH: new Int32Array(NG), GXV: new Int32Array(NG), // Q12 m
    GVU: new Int32Array(NG), GVH: new Int32Array(NG), GVV: new Int32Array(NG), // Q16 m a tick
    GT: new Int32Array(NG), GSE: new Int32Array(NG),
    // the sparks
    ns: 0,
    SU: new Int32Array(NS), SH: new Int32Array(NS), SV: new Int32Array(NS), // Q12 m
    SVU: new Int32Array(NS), SVH: new Int32Array(NS), SVV: new Int32Array(NS), // Q16 m a tick
    SA: new Int32Array(NS), SL: new Int32Array(NS), ST: new Int32Array(NS), // age, life, heat at birth
    // the field
    F: new Uint8Array(GN), FM: new Uint8Array(GN), HT: new Uint8Array(GN), // fuel, the fuel it grows back to, and fire
    LF: new Uint8Array(GN), Q: new Uint8Array(GN), // how much is left, of 255, and whether the cell is anything but grass
    RB: new Int32Array(GH), // how many cells burn in each row
    RD0: new Int32Array(GH).fill(GW), RD1: new Int32Array(GH).fill(-1), gbok: 0, // the cells in each row that changed since the last frame, and whether the field has been drawn at all
    fstep: 0,
    wv: 0, roll: 0, // how far the wind has carried the clouds, Q8 m, and the rows the frame lays again in turn
    MR: new Int32Array(H), // the moon on each row through the clouds, of 256
    DX0: new Int32Array(H).fill(W), DX1: new Int32Array(H).fill(-1), rp: 0, // each row's LEDs waiting to be laid, and the row to start at
    // the picture
    VR: new Int32Array(H), DUX: new Int32Array(H), U0: new Int32Array(H), // each row's distance, Q8 m, and across
    BASE: new Uint8Array(N * 3), ALB: new Uint8Array(N), // each LED under the moon alone, and how much it gives back
    LB: new Uint16Array(N), FB: new Uint16Array(N * 3), // the cans' light on the ground, and the frame
    GB: new Uint8Array(N * 3), GL: new Uint8Array(N), // the field as the moon and the fire leave it, and what it gives back
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

// a point in the field to the panel, Q8 m in, Q4 out; false behind the eye
const PX = new Int32Array(2);
function proj(u, h, v) {
  if (v < 256) return false;
  PX[0] = 512 + tdiv(FQ * u, v);
  PX[1] = HZ * 16 + tdiv(FQ * (HC - h), v);
  return true;
}

// the levee lines: banks a little over half a metre wide every 14 m across and every 12 m out
const LEU = 3584, LEV = 3072, LEW = 90; // Q8 m: spacing across, spacing out, half width
const LOU = 1100, LOV = 2300; // and where the first sits
// how much of the band [a, b] (Q8 m) lies on a bank, of 256
function bankCover(a, b, sp, off) {
  if (b - a > sp) return tdiv(LEW * 2 * 256, sp);
  let k = Math.floor((a - off + LEW) / sp);
  let cov = 0;
  for (let n = 0; n < 3; n++, k++) {
    const c = off + k * sp, lo = c - LEW, hi = c + LEW;
    const ov = (b < hi ? b : hi) - (a > lo ? a : lo);
    if (ov > 0) cov += ov;
  }
  const w = b - a > 1 ? b - a : 1;
  const r = tdiv(cov * 256, w);
  return r > 256 ? 256 : r;
}

// value noise over the grid's cells, on a lattice of L cells, -127..127
function cellNoise(i, j, L, salt) {
  const a = tdiv(i, L), b = tdiv(j, L);
  const fx = tdiv((i - a * L) * 256, L), fy = tdiv((j - b * L) * 256, L);
  const p00 = hsh(a, b, salt), p10 = hsh(a + 1, b, salt), p01 = hsh(a, b + 1, salt), p11 = hsh(a + 1, b + 1, salt);
  const pa = p00 + (((p10 - p00) * fx) >> 8), pb = p01 + (((p11 - p01) * fx) >> 8);
  return pa + (((pb - pa) * fy) >> 8);
}

function build(s) {
  for (let y = 0; y < H; y++) {
    const dy = y * 16 + 8 - HZ * 16;
    let v = dy > 0 ? tdiv(FQ * HC, dy) : 30720;
    if (v > 30720) v = 30720;
    s.VR[y] = v;
    s.DUX[y] = tdiv(v * 16, FQ);
    s.U0[y] = tdiv((8 - 512) * v, FQ);
  }
  // the hills: a ridge line, rows from the top
  for (let x = 0; x < W; x++) {
    const a = hsh(x >> 3, 0, 11), b = hsh((x >> 3) + 1, 0, 11), f = (x & 7) * 32;
    const c = hsh(x >> 1, 1, 12);
    const ridge = 64 + ((a * (256 - f) + b * f) >> 9) + (c >> 4); // Q4 rows
    for (let y = 0; y <= HZ; y++) {
      const o = (y * W + x) * 3;
      let r = 8 + tdiv(y * 14, HZ), g = 10 + tdiv(y * 16, HZ), bb = 30 + tdiv(y * 26, HZ);
      if (y * 16 + 8 >= ridge) {
        const d = y * 16 + 8 - ridge;
        r = 9;
        g = 11;
        bb = 20 + (d < 16 ? 4 : 0);
      }
      s.BASE[o] = r;
      s.BASE[o + 1] = g;
      s.BASE[o + 2] = bb;
      s.ALB[y * W + x] = 0;
    }
  }
  // a village's lights along the foot of the hills
  for (let n = 0; n < 7; n++) {
    const x = 3 + tdiv((hsh(n, 2, 13) + 127) * 58, 254), y = HZ - 1 + (n & 1);
    const o = (y * W + x) * 3;
    s.BASE[o] = 150;
    s.BASE[o + 1] = 96;
    s.BASE[o + 2] = 34;
    if (x + 1 < W) {
      s.BASE[o + 3] = 54;
      s.BASE[o + 4] = 32;
      s.BASE[o + 5] = 12;
    }
  }
  // the field under the moon
  for (let y = HZ + 1; y < H; y++) {
    const v = s.VR[y];
    const dyt = y * 16 - HZ * 16, dyb = dyt + 16;
    const vt = dyt > 0 ? tdiv(FQ * HC, dyt) : 61440, vb = tdiv(FQ * HC, dyb);
    const rowBank = bankCover(vb, vt > 61440 ? 61440 : vt, LEV, LOV);
    const near = v < 3584 ? 256 - tdiv(v * 256, 3584) : 0; // stubble's grain shows nearer than 14 m
    let haze = v > 3840 ? tdiv((v - 3840) * 256, 15360) : 0;
    if (haze > 256) haze = 256;
    for (let x = 0; x < W; x++) {
      const u = s.U0[y] + x * s.DUX[y];
      const colBank = bankCover(u - (s.DUX[y] >> 1), u + (s.DUX[y] >> 1), LEU, LOU);
      let bank = rowBank + colBank;
      if (bank > 256) bank = 256;
      // straw and mud in patches of three metres, and tufts of stubble a third of a metre apart
      const pu = (u + 65536) >> 8, pv = v >> 8;
      const fu = tdiv(((u + 65536) % 768) * 256, 768);
      const iu = tdiv(pu, 3), iv = tdiv(pv, 3), fv = tdiv((v % 768) * 256, 768);
      const p00 = hsh(iu, iv, 3), p10 = hsh(iu + 1, iv, 3), p01 = hsh(iu, iv + 1, 3), p11 = hsh(iu + 1, iv + 1, 3);
      const pa = p00 + (((p10 - p00) * fu) >> 8), pb = p01 + (((p11 - p01) * fu) >> 8);
      const patch = pa + (((pb - pa) * fv) >> 8); // -127..127
      const tuft = (hsh(tdiv(u + 65536, 80), tdiv(v, 80), 5) * near) >> 8;
      let sr = 50 + (patch >> 4) + (tuft >> 4), sg = 52 + (patch >> 4) + (tuft >> 4), sb = 58 + (patch >> 5) + (tuft >> 5);
      const lr = 26, lg = 31, lb = 32;
      let r = sr + (((lr - sr) * bank) >> 8), g = sg + (((lg - sg) * bank) >> 8), b = sb + (((lb - sb) * bank) >> 8);
      r += ((24 - r) * haze) >> 8;
      g += ((30 - g) * haze) >> 8;
      b += ((50 - b) * haze) >> 8;
      const o = (y * W + x) * 3;
      s.BASE[o] = clamp(r, 0, 255);
      s.BASE[o + 1] = clamp(g, 0, 255);
      s.BASE[o + 2] = clamp(b, 0, 255);
      s.ALB[y * W + x] = clamp(150 + (patch >> 2) - ((bank * 70) >> 8) - ((haze * 100) >> 8), 0, 255);
    }
  }
  // the grid's fuel: grass on the banks, thinner stubble in the paddies, and wet mud that will not burn
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const u = GU0 + i * 128 + 64, v = GV0 + j * 128 + 64;
      let du = (u - LOU) % LEU;
      if (du < 0) du += LEU;
      if (du > LEU >> 1) du = LEU - du;
      let dv = (v - LOV) % LEV;
      if (dv < 0) dv += LEV;
      if (dv > LEV >> 1) dv = LEV - dv;
      const c = j * GW + i;
      // stubble of uneven thickness, and wet hollows of no particular shape
      let fm = 90 + (((hsh(i, j, 14) + 127) * 50) >> 8);
      const wet = cellNoise(i, j, 7, 9) + (cellNoise(i, j, 3, 10) >> 1);
      if (du < 128 || dv < 128) fm = 230;
      else if (wet < -45) fm = 0;
      s.FM[c] = fm;
      s.F[c] = fm;
      s.LF[c] = 255;
      s.Q[c] = 0;
    }
}

// how far out a child stands for a depth of 0 (at the foot of the bank) to 255, Q12 m: by the row its feet are
// on, 136 to 32, more of them near
function bandV(fr) {
  const yf = 2176 - tdiv(((fr * fr) >> 8) * 1664, 256);
  return tdiv(FQ * HC, yf - HZ * 16) << 4;
}
// and how far to either side it may go, Q12 m
const lateral = (v) => tdiv(v * 9, 20) - 2458;

function placeKid(s, i) {
  // depth in bands so that any count spreads near and far
  const FR = [30, 140, 80, 200, 10, 110, 170, 55, 235];
  const v = bandV(FR[i] + rndi(s, 20));
  const lim = lateral(v);
  const u = lim > 0 ? tdiv((rndi(s, 4097) - 2048) * lim, 2048) : 0;
  s.KU[i] = s.KTU[i] = u;
  s.KBV[i] = s.KV[i] = s.KTV[i] = v;
  s.KW[i] = 240 + rndi(s, 1800);
}

function newKidCan(s, i) {
  s.PH[i] = 0;
  s.OM[i] = 0;
  s.T[i] = 500;
  s.EM[i] = 1;
  s.ET[i] = 600 + rndi(s, 600);
}

function addSpark(s, u, h, v, vu, vh, vv, t) {
  if (s.ns >= NS) return;
  const n = s.ns++;
  s.SU[n] = u;
  s.SH[n] = h;
  s.SV[n] = v;
  s.SVU[n] = vu;
  s.SVH[n] = vh;
  s.SVV[n] = vv;
  s.SA[n] = 0;
  s.SL[n] = 24 + rndi(s, 60);
  s.ST[n] = t;
}

function tick(s) {
  s.tc++;
  s.wv += 4; // cloud shadows drift in towards the bank at about two metres a second
  const beta = at3(BTA, s.k4), ysp = at3(YSA, s.k4);
  const sb = SIN[beta & 4095], cb = COS(beta);
  const dpa = at3(DPA, s.k1), dra = at3(DRA, s.k1), kpa = at3(KPA, s.k1);
  for (let i = 0; i < NK; i++) {
    const on = i < s.nk;
    // walking about the field as it swings, and now and then off to another part of it
    const dxu = s.KTU[i] - s.KU[i], dxv = s.KTV[i] - s.KV[i];
    if (dxu !== 0 || dxv !== 0) {
      s.KU[i] += clamp(dxu, -14, 14);
      s.KV[i] += clamp(dxv, -14, 14);
    } else if (--s.KW[i] <= 0) {
      if (rndi(s, 4) === 0) s.KBV[i] = bandV(i === 0 ? rndi(s, 64) : rndi(s, 256)); // the first child keeps near the bank
      const v = s.KBV[i];
      const lim = lateral(v);
      s.KTU[i] = lim > 0 ? tdiv((rndi(s, 4097) - 2048) * lim, 2048) : 0;
      const tv = v + (((rndi(s, 513) - 256) * (v >> 2)) >> 8);
      s.KTV[i] = tv < 14746 ? 14746 : tv; // never nearer than 3.6 m
      s.KW[i] = 240 + rndi(s, 1200);
    }
    // pumping and resting
    if (--s.ET[i] <= 0) {
      s.EM[i] ^= 1;
      s.ET[i] = (((s.EM[i] ? dpa : dra) * (154 + rndi(s, 205))) >> 8) + 1;
    }
    const tgt = s.EM[i] ? 256 : 20;
    s.EF[i] += clamp(tgt - s.EF[i], -3, 3);
    // the can on its wire: the arm, the air, a little friction and gravity along the circle
    let om = s.OM[i];
    const w = iabs(om) >> 8;
    const dir = om > 0 ? 1 : om < 0 ? -1 : s.KSD[i];
    const ph = s.PH[i];
    const sp = SIN[ph >> 4], cp = COS(ph >> 4);
    om += dir * ((((s.KP[i] * kpa) >> 8) * s.EF[i]) >> 8);
    om -= dir * ((w * w * 86) >> 16);
    om -= (om * 55) >> 16;
    om -= (((s.KG[i] * sp) >> 14) * cb) >> 14;
    s.OM[i] = om;
    s.PH[i] = (ph + (om >> 8)) & 65535;
    // the coals: air through the holes heats them, and they cool slowly
    const teq = 1200 + w * 4 > 4095 ? 4095 : 1200 + w * 4; // a hanging can still glows red
    s.T[i] += teq > s.T[i] ? (teq - s.T[i]) >> 7 : -((s.T[i] - teq) >> 8);
    // where the can is: the circle's plane is upright and turned by the child's yaw, then tipped
    const yaw = (s.KY[i] * ysp) >> 8;
    const sy = SIN[yaw & 4095], cy = COS(yaw);
    const e1u = cy, e1v = sy; // across the circle
    const dnu = (-sy * sb) >> 14, dnh = -cb, dnv = (cy * sb) >> 14; // and down it
    const sp2 = SIN[s.PH[i] >> 4], cp2 = COS(s.PH[i] >> 4);
    const R = s.KR[i];
    const side = (s.KSD[i] * ((77 * cb) >> 14)); // the hand beside the body, Q8 m
    const cu = (s.KU[i] >> 4) + ((side * e1u) >> 14), cv = (s.KV[i] >> 4) + ((side * e1v) >> 14);
    const ch = 294 + ((192 * sb) >> 14);
    const pu = (sp2 * e1u + cp2 * dnu) >> 14, ph2 = (cp2 * dnh) >> 14, pv = (sp2 * e1v + cp2 * dnv) >> 14;
    s.CU[i] = cu + ((R * pu) >> 14);
    s.CH[i] = ch + ((R * ph2) >> 14);
    s.CV[i] = cv + ((R * pv) >> 14);
    // and how fast it goes, along the circle
    const spd = (((R * s.OM[i]) >> 13) * 804) >> 10; // Q16 m a tick
    const tu = (cp2 * e1u - sp2 * dnu) >> 14, th = (-sp2 * dnh) >> 14, tv = (cp2 * e1v - sp2 * dnv) >> 14;
    s.VU[i] = (spd * tu) >> 14;
    s.VH[i] = (spd * th) >> 14;
    s.VV[i] = (spd * tv) >> 14;
    if (!on) {
      s.TN[i] = 0;
      continue;
    }
    // the eye keeps its path
    if (proj(s.CU[i], s.CH[i], s.CV[i])) {
      const p = s.TP[i] + 1 >= TL ? 0 : s.TP[i] + 1;
      s.TP[i] = p;
      s.TX[i * TL + p] = PX[0];
      s.TY[i * TL + p] = PX[1];
      if (s.TN[i] < TL) s.TN[i]++;
    }
    // sparks, as many as the coals are hot and the can is quick
    const T = s.T[i];
    s.SE[i] += (((T * T) >> 12) * w) >> 10;
    while (s.SE[i] >= 4096) {
      s.SE[i] -= 4096;
      const f = 128 + rndi(s, 102);
      const ro = 200 + rndi(s, 700);
      addSpark(
        s,
        (s.CU[i] << 4) + rndi(s, 400) - 200, s.CH[i] << 4, (s.CV[i] << 4) + rndi(s, 400) - 200,
        ((s.VU[i] * f) >> 8) + ((pu * ro) >> 14) + rndi(s, 875) - 437,
        ((s.VH[i] * f) >> 8) + ((ph2 * ro) >> 14) + rndi(s, 875) - 437,
        ((s.VV[i] * f) >> 8) + ((pv * ro) >> 14) + rndi(s, 875) - 437,
        (T >> 4) - rndi(s, 40),
      );
    }
    // now and then the child lets go
    if (--s.RW[i] <= 0) {
      s.RW[i] = 6000 + rndi(s, 13200);
      if (w > 600) {
        let g = 0;
        while (g < NG && s.GA[g]) g++;
        if (g < NG) {
          s.GA[g] = 1;
          s.GR[g] = 0;
          s.GXU[g] = s.CU[i] << 4;
          s.GXH[g] = s.CH[i] << 4;
          s.GXV[g] = s.CV[i] << 4;
          s.GVU[g] = s.VU[i];
          s.GVH[g] = s.VH[i] + 1200;
          s.GVV[g] = s.VV[i];
          s.GT[g] = T;
          s.GSE[g] = 0;
          newKidCan(s, i);
        }
      }
    }
  }
  // the cans let go: flying, bouncing, lying
  for (let g = 0; g < NG; g++) {
    if (!s.GA[g]) continue;
    if (s.GA[g] === 1) {
      s.GVH[g] -= 45;
      s.GVU[g] -= s.GVU[g] >> 9;
      s.GVV[g] -= s.GVV[g] >> 9;
      s.GXU[g] += s.GVU[g] >> 4;
      s.GXH[g] += s.GVH[g] >> 4;
      s.GXV[g] += s.GVV[g] >> 4;
      if (s.GXH[g] < 400) {
        s.GXH[g] = 400;
        if (s.GVH[g] < -1200) {
          s.GVH[g] = -s.GVH[g] >> 2;
          s.GVU[g] >>= 1;
          s.GVV[g] >>= 1;
        } else s.GA[g] = 2;
      }
    } else {
      s.GR[g]++;
      s.GT[g] -= (s.GT[g] >> 11) + 1;
      if (s.GT[g] < 260) s.GA[g] = 0;
    }
    const T = s.GT[g];
    const w = s.GA[g] === 1 ? (iabs(s.GVU[g]) + iabs(s.GVH[g]) + iabs(s.GVV[g])) >> 4 : 12;
    s.GSE[g] += (((T * T) >> 12) * w) >> 10;
    while (s.GSE[g] >= 4096) {
      s.GSE[g] -= 4096;
      addSpark(
        s, s.GXU[g], s.GXH[g], s.GXV[g],
        (s.GVU[g] >> 1) + rndi(s, 1201) - 600, (s.GVH[g] >> 1) + rndi(s, 1201) - 300, (s.GVV[g] >> 1) + rndi(s, 1201) - 600,
        (T >> 4) - rndi(s, 40),
      );
    }
  }
  // the sparks: drag, a little gravity, cooling; a hot one landing on grass may light it
  const igs = at3(IGS, s.k3);
  for (let n = 0; n < s.ns; ) {
    s.SVU[n] -= (s.SVU[n] * 100) >> 12;
    s.SVH[n] -= ((s.SVH[n] * 100) >> 12) + 22;
    s.SVV[n] -= (s.SVV[n] * 100) >> 12;
    s.SU[n] += s.SVU[n] >> 4;
    s.SH[n] += s.SVH[n] >> 4;
    s.SV[n] += s.SVV[n] >> 4;
    s.SA[n]++;
    let dead = s.SA[n] >= s.SL[n];
    if (s.SH[n] < 0) {
      dead = true;
      const left = s.SL[n] - s.SA[n];
      const t = tdiv(s.ST[n] * left * left, s.SL[n] * s.SL[n]);
      if (t > 60 && igs > 0) {
        const ci = (s.SU[n] - (GU0 * 16)) >> 11, cj = (s.SV[n] - (GV0 * 16)) >> 11;
        if (ci >= 0 && ci < GW && cj >= 0 && cj < GH) {
          const c = cj * GW + ci;
          if (s.HT[c] === 0 && s.F[c] > 16 && rndi(s, 65536) < ((igs * s.F[c]) >> 8)) ignite(s, c, 48);
        }
      }
    }
    if (dead) {
      const m = --s.ns;
      s.SU[n] = s.SU[m];
      s.SH[n] = s.SH[m];
      s.SV[n] = s.SV[m];
      s.SVU[n] = s.SVU[m];
      s.SVH[n] = s.SVH[m];
      s.SVV[n] = s.SVV[m];
      s.SA[n] = s.SA[m];
      s.SL[n] = s.SL[m];
      s.ST[n] = s.ST[m];
    } else n++;
  }
  // the field burns every fourth tick
  if ((s.tc & 3) === 0) fire(s);
}

// a cell the frame has to draw again
function mark(s, c) {
  const j = c >> 6, i = c & 63;
  if (i < s.RD0[j]) s.RD0[j] = i;
  if (i > s.RD1[j]) s.RD1[j] = i;
}

// a cell catches
function ignite(s, c, h) {
  s.HT[c] = h;
  s.RB[c >> 6]++;
  mark(s, c);
  s.Q[c] = (255 - s.LF[c]) | h;
}

function fire(s) {
  s.fstep++;
  const spa = at3(SPA, s.k3), hd = at3(HDA, s.k3), igc = at3(IGC, s.k3);
  // the cans lying in the grass
  if (igc > 0)
    for (let g = 0; g < NG; g++) {
      if (s.GA[g] !== 2) continue;
      const ci = (s.GXU[g] - (GU0 * 16)) >> 11, cj = (s.GXV[g] - (GV0 * 16)) >> 11;
      if (ci < 0 || ci >= GW || cj < 0 || cj >= GH) continue;
      const c = cj * GW + ci;
      if (s.HT[c] === 0 && s.F[c] > 16 && rndi(s, 65536) < ((igc * s.GT[g]) >> 12)) ignite(s, c, 64);
    }
  const HT = s.HT, F = s.F, FM = s.FM, LF = s.LF, Q = s.Q, RB = s.RB;
  // only the rows of the grid where something burns
  for (let j = 0; j < GH; j++) {
    if (RB[j] === 0) continue;
    for (let c = j * GW; c < j * GW + GW; c++) {
      let h = HT[c];
      if (h === 0) continue;
      const h0 = h, l0 = LF[c];
      let f = F[c];
      const burn = f > 2 ? 2 : f;
      f -= burn;
      F[c] = f;
      LF[c] = FM[c] ? tdiv(f * 255, FM[c]) : 255;
      h += burn * 10 - hd - (f === 0 ? 12 : 0);
      h = h < 0 ? 0 : h > 255 ? 255 : h;
      HT[c] = h;
      if (h === 0) RB[j]--;
      Q[c] = (255 - LF[c]) | h;
      // drawn again only when the fire or the char has changed by a step the eye can see
      if (h === 0 || (h0 ^ h) >> 3 !== 0 || (l0 ^ LF[c]) >> 3 !== 0) mark(s, c);
      if (h > 40 && spa > 0) {
        const i = c & 63;
        for (let n = 0; n < 4; n++) {
          const ii = n === 0 ? i - 1 : n === 1 ? i + 1 : i, jj = n === 2 ? j - 1 : n === 3 ? j + 1 : j;
          if (ii < 0 || ii >= GW || jj < 0 || jj >= GH) continue;
          const nb = jj * GW + ii;
          if (HT[nb] !== 0 || F[nb] <= 16) continue;
          if (rndi(s, 65536) < ((((h * spa) >> 8) * F[nb]) >> 8)) ignite(s, nb, 32);
        }
      }
    }
  }
  // the grass grows back, very slowly
  if ((s.fstep & 63) === 0)
    for (let c = 0; c < GN; c++)
      if (HT[c] === 0 && F[c] < FM[c]) {
        F[c]++;
        const l0 = LF[c];
        LF[c] = tdiv(F[c] * 255, FM[c]);
        Q[c] = 255 - LF[c];
        if (LF[c] === 255 || (l0 ^ LF[c]) >> 3 !== 0) mark(s, c);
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
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  s.nk = KIDS[(s.k2 + 128) >> 8];
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    build(s);
    for (let i = 0; i < NK; i++) {
      placeKid(s, i);
      s.KR[i] = 256 + rndi(s, 64);
      s.KG[i] = tdiv(465000, s.KR[i]);
      s.KP[i] = 880 + rndi(s, 280);
      s.KY[i] = rndi(s, 513) - 256;
      s.KSD[i] = rndi(s, 2) ? 1 : -1;
      s.PH[i] = rndi(s, 65536);
      s.OM[i] = s.KSD[i] * (60000 + rndi(s, 120000));
      s.EM[i] = rndi(s, 2);
      s.ET[i] = 1 + rndi(s, 900);
      s.EF[i] = s.EM[i] ? 256 : 20;
      s.T[i] = 1500 + rndi(s, 2000);
      s.RW[i] = 1200 + rndi(s, 15000);
    }
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const WARM = [255, 128, 44]; // the coals' light on the straw

// the moon through the clouds on the ground v out (Q8 m), of 256: the shadows of clouds 8 to 20 m across
function shadeAt(s, v) {
  const cv = v + s.wv;
  let sum = 0;
  for (let o = 0; o < 2; o++) {
    const L = o === 0 ? 5120 : 2048;
    const iv = tdiv(cv, L);
    let f = tdiv((cv - iv * L) * 256, L);
    f = (f * f * (768 - 2 * f)) >> 16;
    const a = hsh(iv, 0, 41 + o), b = hsh(iv + 1, 0, 41 + o);
    const val = a + (((b - a) * f) >> 8);
    sum += o === 0 ? val : val >> 1;
  }
  const d = clamp((sum + 10) * 3, 0, 256);
  // far out the haze evens them away
  let fade = v > 10240 ? 256 - tdiv((v - 10240) * 256, 15360) : 256;
  if (fade < 0) fade = 0;
  return 256 - ((((d * 170) >> 8) * fade) >> 8);
}

// a can's light on the ground round (u, v), h up, Q8 m, of weight w (of 256)
function light(s, u, h, v, w) {
  if (w <= 0) return;
  const h2 = h * h;
  if (h2 >= LR2) return;
  const reach = isqrt(LR2 - h2); // Q8 m
  const vfar = v + reach, vnear = v - reach > 1024 ? v - reach : 1024;
  let y0 = HZ + 1 + ((tdiv(FQ * HC, vfar) - 8) >> 4), y1 = HZ + ((tdiv(FQ * HC, vnear) - 8) >> 4) + 1;
  if (y0 < HZ + 1) y0 = HZ + 1;
  if (y1 > H - 1) y1 = H - 1;
  // on every other LED of every other row; draw() fills in between
  y0 = (y0 + 1) & ~1;
  const LB = s.LB;
  for (let y = y0; y <= y1; y += 2) {
    const dv = s.VR[y] - v, r2 = LR2 - h2 - dv * dv;
    if (r2 <= 0) continue;
    const du = isqrt(r2), dux = s.DUX[y], u0 = s.U0[y];
    let x0 = tdiv(u - du - u0, dux), x1 = tdiv(u + du - u0, dux) + 1;
    if (x0 < 0) x0 = 0;
    x0 = (x0 + 1) & ~1;
    if (x1 > W - 2) x1 = W - 2;
    const base = dv * dv + h2, d2 = dux * 2;
    let uu = u0 + x0 * dux - u;
    for (let x = x0; x <= x1; x += 2, uu += d2) {
      const q = (uu * uu + base) >> 12;
      if (q < 256) LB[y * W + x] += (FALL[q] * w) >> 8;
    }
  }
  if (y0 < s.ly0) s.ly0 = y0;
  if (y1 > s.ly1) s.ly1 = y1;
}

function addPx(FB, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const o = (y * W + x) * 3;
  FB[o] += r;
  FB[o + 1] += g;
  FB[o + 2] += b;
}

// a soft dot at (x, y), Q4, colour (r, g, b) at strength k of 256
function dot(FB, K, x, y, r, g, b, k) {
  const bx = (x >> 4) - 2, by = (y >> 4) - 2;
  const ko = (((y & 15) >> 2) * 4 + ((x & 15) >> 2)) * 25;
  const rk = (r * k) >> 8, gk = (g * k) >> 8, bk = (b * k) >> 8;
  const e0 = K === KS ? 1 : 0, e1 = 5 - e0; // the small dot never reaches the outer ring
  for (let j = e0; j < e1; j++) {
    const yy = by + j;
    if (yy < 0 || yy >= H) continue;
    for (let i = e0; i < e1; i++) {
      const xx = bx + i;
      if (xx < 0 || xx >= W) continue;
      const a = K[ko + j * 5 + i];
      if (a === 0) continue;
      const o = (yy * W + xx) * 3;
      FB[o] += (rk * a) >> 8;
      FB[o + 1] += (gk * a) >> 8;
      FB[o + 2] += (bk * a) >> 8;
    }
  }
}

// LEDs xa..xb of row y as the moon and the fire leave the field, kept until it changes under them
function layRow(s, y, xa, xb) {
  const BASE = s.BASE, HT = s.HT, LF = s.LF, Q = s.Q, GB = s.GB, GL = s.GL;
  const v = s.VR[y];
  const gv = v - GV0 - 64; // to the grid, Q8 m from the first cell's middle
  const inRow = gv >= 0 && gv < (GH - 1) * 128;
  const cj = gv >> 7, fy = (gv & 127) << 1;
  const dux = s.DUX[y];
  let gu = s.U0[y] - GU0 - 64 + xa * dux;
  const mo = s.MR[y];
  for (let x = xa; x <= xb; x++, gu += dux) {
    const p = y * W + x, o = p * 3;
    let r = (BASE[o] * mo) >> 8, g = (BASE[o + 1] * mo) >> 8, b = (BASE[o + 2] * mo) >> 8;
    let alb = s.ALB[p];
    if (inRow && gu >= 0 && gu < (GW - 1) * 128) {
      const c = cj * GW + (gu >> 7);
      if ((Q[c] | Q[c + 1] | Q[c + GW] | Q[c + GW + 1]) !== 0) {
        // how much grass is left, and how hot, between the four cells round this LED
        const fx = (gu & 127) << 1;
        const a0 = LF[c], a1 = LF[c + 1], a2 = LF[c + GW], a3 = LF[c + GW + 1];
        if ((a0 & a1 & a2 & a3) !== 255) {
          const ta = a0 + (((a1 - a0) * fx) >> 8), tb = a2 + (((a3 - a2) * fx) >> 8);
          // a burn's edge is sharper than the grid: twice as steep
          const left = clamp(((ta + (((tb - ta) * fy) >> 8)) << 1) - 128, 0, 255);
          // black stubble flecked with pale ash
          const ash = (hsh(x, y, 17) & 3) === 0 ? 60 : 0;
          const k = 96 + ash + ((left * (160 - ash)) >> 8);
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          b = (b * k) >> 8;
          alb = (alb * k) >> 8;
        }
        const h0 = HT[c], h1 = HT[c + 1], h2 = HT[c + GW], h3 = HT[c + GW + 1];
        if ((h0 | h1 | h2 | h3) !== 0) {
          const ha = h0 + (((h1 - h0) * fx) >> 8), hb = h2 + (((h3 - h2) * fx) >> 8);
          let t = ha + (((hb - ha) * fy) >> 8);
          if (t > 255) t = 255;
          // not a glowing tile but tufts and embers, each LED its own
          const em = (t * (64 + tdiv((hsh(x, y, 23) + 127) * 3, 4))) >> 9;
          r += (HEAT[t * 3] * em) >> 8;
          g += (HEAT[t * 3 + 1] * em) >> 8;
          b += (HEAT[t * 3 + 2] * em) >> 8;
        }
      }
    }
    GB[o] = r > 255 ? 255 : r;
    GB[o + 1] = g > 255 ? 255 : g;
    GB[o + 2] = b > 255 ? 255 : b;
    GL[p] = alb;
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const LB = s.LB, FB = s.FB, BASE = s.BASE;
  LB.fill(0);
  // the cans' light on the ground
  s.ly0 = H;
  s.ly1 = 0;
  for (let i = 0; i < s.nk; i++) light(s, s.CU[i], s.CH[i], s.CV[i], (s.T[i] * s.T[i]) >> 16);
  for (let g = 0; g < NG; g++) if (s.GA[g]) light(s, s.GXU[g] >> 4, s.GXH[g] >> 4, s.GXV[g] >> 4, (s.GT[g] * s.GT[g]) >> 16);
  if (s.ly1 >= s.ly0) {
    const ya = s.ly0, yb = s.ly1 & ~1;
    for (let y = ya; y <= yb; y += 2) {
      const o = y * W;
      for (let x = 1; x < W - 1; x += 2) LB[o + x] = (LB[o + x - 1] + LB[o + x + 1]) >> 1;
      LB[o + W - 1] = LB[o + W - 2];
    }
    for (let y = ya - 1; y <= yb + 1 && y < H; y += 2) {
      const o = y * W;
      for (let x = 0; x < W; x++) {
        const a = LB[o - W + x], b = y + 1 < H ? LB[o + W + x] : a;
        LB[o + x] = (a + b) >> 1;
      }
    }
  }
  // the sky and the field: moonlight, ash where it burnt, coal light, and fire
  for (let y = 0; y <= HZ; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      FB[o] = BASE[o];
      FB[o + 1] = BASE[o + 1];
      FB[o + 2] = BASE[o + 2];
    }
  // which LEDs of the field have to be laid again: over cells that changed, and every fifteenth row in turn for
  // the clouds
  const RD0 = s.RD0, RD1 = s.RD1, DX0 = s.DX0, DX1 = s.DX1;
  for (let y = HZ + 1; y < H; y++) {
    const v = s.VR[y];
    if (!s.gbok || (y - HZ - 1) % 15 === s.roll) {
      s.MR[y] = shadeAt(s, v);
      DX0[y] = 0;
      DX1[y] = W - 1;
      continue;
    }
    const gv = v - GV0 - 64;
    if (gv < 0 || gv >= (GH - 1) * 128) continue;
    const cj = gv >> 7;
    const d0 = Math.min(RD0[cj], RD0[cj + 1]), d1 = Math.max(RD1[cj], RD1[cj + 1]);
    if (d0 > d1) continue;
    const dux = s.DUX[y], gu0 = s.U0[y] - GU0 - 64;
    const xa = Math.max(0, Math.floor(((d0 - 1) * 128 - gu0) / dux));
    const xb = Math.min(W - 1, Math.floor(((d1 + 1) * 128 - gu0) / dux) + 1);
    if (xa < DX0[y]) DX0[y] = xa;
    if (xb > DX1[y]) DX1[y] = xb;
  }
  RD0.fill(GW);
  RD1.fill(-1);
  s.roll = s.roll + 1 >= 15 ? 0 : s.roll + 1;
  // no more than LAY of them a frame, the rows taken in turn; the rest wait for the next frame
  let budget = s.gbok ? LAY : N;
  s.gbok = 1;
  for (let n = 0; n < H - HZ - 1 && budget > 0; n++) {
    const y = HZ + 1 + s.rp;
    s.rp = s.rp + 1 >= H - HZ - 1 ? 0 : s.rp + 1;
    if (DX0[y] > DX1[y]) continue;
    layRow(s, y, DX0[y], DX1[y]);
    budget -= DX1[y] - DX0[y] + 1;
    DX0[y] = W;
    DX1[y] = -1;
  }
  // and the coals' light on it
  const GB = s.GB, GL = s.GL;
  for (let p = (HZ + 1) * W; p < N; p++) {
    const o = p * 3;
    let r = GB[o], g = GB[o + 1], b = GB[o + 2];
    const l = LB[p];
    if (l > 0) {
      let k = (l * GL[p]) >> 8;
      if (k > 400) k = 400;
      r += (WARM[0] * k) >> 8;
      g += (WARM[1] * k) >> 8;
      b += (WARM[2] * k) >> 8;
    }
    FB[o] = r;
    FB[o + 1] = g;
    FB[o + 2] = b;
  }
  // the children, dark against the field and lit by their own cans
  for (let i = 0; i < s.nk; i++) {
    const v8 = s.KV[i] >> 4;
    if (!proj(s.KU[i] >> 4, 0, v8)) continue;
    const xf = PX[0], yf = PX[1];
    const sc = tdiv(FQ << 8, v8); // Q4 LEDs per metre, Q8
    const ht = (333 * sc) >> 12; // the child's height, LEDs
    const lit = (s.T[i] * s.T[i]) >> 18; // 0..63
    // the side of the child that faces the can catches its light; with no can on the wire, neither side
    const side = s.TN[i] > 0 ? (s.TX[i * TL + s.TP[i]] > xf ? 1 : -1) : 0;
    for (let dy = 0; dy <= ht; dy++) {
      const y = (yf >> 4) - dy;
      if (y < 0 || y >= H) continue;
      const k = tdiv(dy * 64, ht + 1);
      const hw = (SIL[k] * sc) >> 8; // Q4
      const xa = xf - hw, xb = xf + hw;
      const gap = k < 22 && ht >= 14 ? hw >> 2 : 0; // light between the legs of a near child
      const xr = side > 0 ? xb >> 4 : xa >> 4;
      for (let x = xa >> 4; x <= xb >> 4; x++) {
        if (x < 0 || x >= W) continue;
        let cov = 256;
        if (x === xa >> 4) cov = 256 - ((xa & 15) << 4);
        if (x === xb >> 4) cov = ((xb & 15) << 4) - (x === xa >> 4 ? 256 - cov : 0);
        if (cov <= 0) continue;
        const dx = (x << 4) + 8 - xf;
        if (gap > 0 && dx < gap && dx > -gap) continue;
        const o = (y * W + x) * 3;
        const kk = 256 - ((cov * 236) >> 8);
        let r = ((FB[o] * kk) >> 8) + ((lit * 24 * cov) >> 14);
        let g = ((FB[o + 1] * kk) >> 8) + ((lit * 9 * cov) >> 14);
        let b = ((FB[o + 2] * kk) >> 8) + ((lit * 3 * cov) >> 14);
        if (side !== 0 && x === xr) {
          r += (lit * 200 * cov) >> 14;
          g += (lit * 90 * cov) >> 14;
          b += (lit * 24 * cov) >> 14;
        }
        FB[o] = r;
        FB[o + 1] = g;
        FB[o + 2] = b;
      }
    }
  }
  // flames on the burning cells
  const HT = s.HT;
  for (let c = 0; c < GN; c++) {
    const h = HT[c];
    if (h < 70) continue;
    const i = c & 63, j = c >> 6;
    const u = GU0 + i * 128 + 64, v = GV0 + j * 128 + 64;
    if (!proj(u, 0, v)) continue;
    // a tongue of flame every four LEDs across the cell, each flickering on its own
    const wc = tdiv(128 * FQ, v), nt = 1 + (wc >> 6); // the cell's width, Q4 LEDs, and its tongues
    for (let q = 0; q < nt; q++) {
      const fl = 40 + ((hsh(c * 8 + q, s.tc >> 3, 21) + 127) >> 2); // flicker, of 128
      const fh = tdiv((((h - 70) * fl) >> 7) * FQ, v); // Q4 LEDs: up to about half a metre
      const x = (PX[0] - (wc >> 1) + tdiv((2 * q + 1) * wc, 2 * nt)) >> 4;
      let y = PX[1] >> 4;
      const n = fh >> 4;
      for (let k = 0; k <= n; k++, y--) {
        const a = 256 - tdiv(k * 256, n + 1);
        const t = (h * a) >> 8;
        addPx(FB, x, y, (HEAT[t * 3] * a) >> 8, (HEAT[t * 3 + 1] * a) >> 8, (HEAT[t * 3 + 2] * a) >> 8);
      }
    }
  }
  // the sparks, as short streaks
  for (let n = 0; n < s.ns; n++) {
    if (!proj(s.SU[n] >> 4, s.SH[n] >> 4, s.SV[n] >> 4)) continue;
    const x0 = PX[0], y0 = PX[1];
    if (!proj((s.SU[n] - ((s.SVU[n] * 3) >> 4)) >> 4, (s.SH[n] - ((s.SVH[n] * 3) >> 4)) >> 4, (s.SV[n] - ((s.SVV[n] * 3) >> 4)) >> 4)) continue;
    const x1 = PX[0], y1 = PX[1];
    const left = s.SL[n] - s.SA[n];
    let t = tdiv(s.ST[n] * left * left, s.SL[n] * s.SL[n]);
    if (t <= 8) continue;
    if (t > 255) t = 255;
    const r = HEAT[t * 3], g = HEAT[t * 3 + 1], b = HEAT[t * 3 + 2];
    addPx(FB, (x0 + 8) >> 4, (y0 + 8) >> 4, r, g, b);
    addPx(FB, (x0 + x1 + 16) >> 5, (y0 + y1 + 16) >> 5, (r * 150) >> 8, (g * 150) >> 8, (b * 150) >> 8);
    addPx(FB, (x1 + 8) >> 4, (y1 + 8) >> 4, (r * 70) >> 8, (g * 70) >> 8, (b * 70) >> 8);
  }
  // the cans let go
  for (let g = 0; g < NG; g++) {
    if (!s.GA[g]) continue;
    if (!proj(s.GXU[g] >> 4, s.GXH[g] >> 4, s.GXV[g] >> 4)) continue;
    const t = s.GT[g] >> 4;
    dot(FB, s.GXV[g] < 36864 ? KB : KS, PX[0], PX[1], HEAT[t * 3], HEAT[t * 3 + 1], HEAT[t * 3 + 2], 256);
  }
  // the cans in flight, and the rings the eye keeps of them
  for (let i = 0; i < s.nk; i++) {
    const n = s.TN[i];
    if (n < 2) continue;
    const T = s.T[i] >> 4;
    const th = T + 30 > 255 ? 255 : T + 30;
    const K = s.KV[i] < 36864 ? KB : KS; // nearer than 9 m, the big dot
    let p = s.TP[i];
    for (let k = 0; k < n - 1; k++) {
      const q = p - 1 < 0 ? TL - 1 : p - 1;
      const xa = s.TX[i * TL + p], ya = s.TY[i * TL + p], xb = s.TX[i * TL + q], yb = s.TY[i * TL + q];
      const dx = xb - xa, dy = yb - ya;
      let m = tdiv(iabs(dx) + iabs(dy), 16);
      if (m < 1) m = 1;
      const ka = 256 - tdiv(k * 256, n - 1), kb = 256 - tdiv((k + 1) * 256, n - 1);
      // the afterimage cools along the ring: as white as the can at its head, deep red at its tail
      let tk = T + 10 - tdiv(k * 130, n - 1);
      tk = tk < 0 ? 0 : tk > 255 ? 255 : tk;
      for (let j = 0; j < m; j++) {
        const kk = ka + tdiv((kb - ka) * j, m);
        dot(FB, K, xa + tdiv(dx * j, m), ya + tdiv(dy * j, m), HEAT[tk * 3], HEAT[tk * 3 + 1], HEAT[tk * 3 + 2], (kk * 220) >> 8);
      }
      p = q;
    }
    const xh = s.TX[i * TL + s.TP[i]], yh = s.TY[i * TL + s.TP[i]];
    dot(FB, K, xh, yh, HEAT[th * 3], HEAT[th * 3 + 1], HEAT[th * 3 + 2], 256);
    // the glare
    const gl = (s.T[i] * s.T[i]) >> 17; // 0..127
    const hx = (xh >> 4) - 4, hy = (yh >> 4) - 4;
    for (let j = 0; j < 9; j++)
      for (let ii = 0; ii < 9; ii++) {
        const a = (KH[j * 9 + ii] * gl) >> 8;
        if (a > 0) addPx(FB, hx + ii, hy + j, (HEAT[th * 3] * a) >> 8, (HEAT[th * 3 + 1] * a) >> 8, (HEAT[th * 3 + 2] * a) >> 8);
      }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    const r = FB[o], g = FB[o + 1], b = FB[o + 2];
    display.setPixel(p & 63, p >> 6, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
  }
}
