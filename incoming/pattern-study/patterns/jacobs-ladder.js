// ===== Patternflow pattern =====
// Title:   Jacob's Ladder
// Family:  jacobsladder
// Idea:    An arc struck where two wires stand closest is carried up the widening gap by the air it heats, bowing and writhing as it climbs and growing longer than the supply can hold, so it snaps and a new one strikes at the foot, and the ladder keeps sending rungs of violet light up into the warm plume they leave.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the climbing arc between diverging electrodes, the horn gap arrester's arc that the heat and the current's own field drive up the horns until it is long enough to go out; original, pattern round 614
// Round:   614
// ===============================
// @matrix 64x128
// @knobs Horns=-1..1, Rungs=0..4, Current=-1..1, Gas=-1..1
//
// Knob 1: Horns. The shape of the two wires. At -1 they are nearly parallel rails, so an arc keeps its length as it climbs and rides all the way up like a rung; in the middle they make a straight V and the arcs bow and snap partway up; at 1 they flare apart into horns, and the arcs fling out into wide bows and break low.
// Knob 2: Rungs. How many arcs the ladder carries at once, from one to five.
// Knob 3: Current. At -1 a thin, dim arc that sputters and climbs slowly; in the middle a bright violet arc; at 1 a fat white arc that races up, stretches long before it lets go and leaves the wires glowing red where its feet ran.
// Knob 4: Gas. What the ladder stands in. At -1 neon, a narrow orange-red arc; in the middle air, violet with an orange flame on its upper side; at 1 xenon, a steady blue-white arc in a broad glow that climbs without writhing.
//
// The two wires stand on a porcelain insulator at the foot of the panel, closest together just
// above it. An arc strikes there, and its feet slide up the wires while the middle, lifted by the
// air it heats, climbs faster and bows. Each arc is twenty-four points: the two feet ride the wires,
// the rest rise, wander on a tile of value noise and are pulled straight by tension. Its length is
// the sum of its pieces, and when that passes what the supply can hold, or a foot reaches the top,
// the arc goes out in a short flash and puffs heat into the plume. A foot can catch on a burr in
// the wire for a second, so some arcs climb lopsided. The supply swells and sags on two slow
// swings, and every two or three minutes it surges for a few seconds and the arcs climb to the top.
//
// The plume is a field of cells four LEDs square that the arcs heat, rising, drifting and cooling,
// drawn as a faint haze. The arcs light the room by row, and the wires take that light and the heat
// their feet leave. A frame draws each arc piece by piece, each piece inside the box its glow can
// reach: the distance to the piece, read from tables, gives the white core on the LEDs, and the
// coloured halo and the flame above on cells two LEDs square. The room, the plume and that glow are
// worked out on those cells and eased up to the LEDs, and the wires, the porcelain and the core are
// laid over them.
//
// The device twin, jacobs-ladder.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's in integers, distances come from integer square roots and the random generator is a
// xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const PRE = 300; // ticks the ladder runs before the panel opens
const NA = 8; // arcs at most, burning or fading
const NR = 5; // burning at once at most
const MN = 24; // points on an arc
const NPC = MN >> 1; // pieces a frame draws its core in
const NPS = MN >> 2; // and its halo and flame, which are soft
const BOT = 116; // the row where the wires stand closest
const TOPQ = 3 * 256; // a foot this high has left the ladder
const CXQ = 32 * 256; // the middle of the ladder, Q8 LEDs
const FW = 18, FH = 34; // the plume's field: cells four LEDs square, one spare each side
const RS = 44; // how far the smoke rises a tick, of 256 of a cell
const FADE = 54; // ticks the glow an arc leaves takes to fade
const FLASH = 4; // ticks of that the arc still shows its core
const DS1 = 3046064, DS2 = 1724869; // the supply's two swings: a turn in 47 and in 83 seconds
const DS3 = 3869220, DS4 = 2426371; // the draft's two swings: a turn in 37 and in 59 seconds
const DS5 = 2016401, DS6 = 1266916; // the damp in the air: a turn in 71 and in 113 seconds
const WET = [255, 92, 156], DRY = [84, 112, 255]; // a halo in damp air and in dry
const NB = 3; // burrs on each wire

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

function isqrt(v) {
  if (v <= 0) return 0;
  let r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// Current
const A_VF = [130, 300, 470]; // how fast the feet climb, Q8 LEDs a tick
const A_VB = [70, 130, 200]; // and how much faster the middle rises, over a gap of 24 LEDs
const A_LM = [36, 64, 110]; // the length an arc can hold, LEDs
const A_RC = [2, 3, 5]; // the core's radius, quarter LEDs
const A_BR = [150, 225, 256]; // the arc's brightness
const A_SPUT = [700, 90, 0]; // the chance a tick a burning arc goes out, of 65536
const A_DLY = [24, 10, 4]; // ticks at most between one arc and the next strike
const A_WH = [12, 26, 56]; // the heat a foot leaves on the wire a tick
const A_HT = [90, 170, 300]; // and an arc point leaves in the plume
const A_TB = [110, 84, 64]; // how hard the noise pushes the points sideways
// Gas
const A_CORE = [[255, 226, 196], [246, 238, 255], [230, 240, 255]];
const A_HALO = [[255, 62, 16], [150, 64, 255], [70, 136, 255]];
const A_FLC = [[255, 92, 20], [255, 138, 40], [150, 176, 255]];
const A_HR = [5, 9, 18]; // the halo's radius, quarter LEDs
const A_RG = [0, 0, 1]; // and how much wider the core is, quarter LEDs
const A_LG = [330, 256, 230]; // how long an arc can grow before it goes out, of 256
const A_TG = [150, 256, 120]; // how much it writhes, of 256
const A_FLM = [60, 150, 70]; // how strong the flame is
// Horns: each wire's distance from the middle, LEDs, at the foot, rising, and flaring
const A_G0 = [640, 384, 384]; // Q8 LEDs at the foot
const A_G1 = [1792, 5632, 2048]; // Q8 LEDs it widens over the full height
const A_G2 = [0, 0, 6144]; // Q8 LEDs it widens with the square of the height

// sine, Q14, 1024 steps a turn: Bhaskara I's approximation, in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const p = i * (512 - i);
  const v = Math.floor((65536 * p) / (327680 - p));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
// how far each point of an arc bows above its feet, of 256: a sine with its top eased flat
const BOW = new Int32Array(MN);
for (let i = 0; i < MN; i++) {
  const b = SIN[tdiv(i * 512, MN - 1) & 1023] >> 6;
  BOW[i] = (b * (512 - b)) >> 8;
}
// how freely each point wanders on the noise: least beside the feet, where the wires hold it
const ENV = new Int32Array(MN);
for (let i = 0; i < MN; i++) ENV[i] = 96 + ((BOW[i] * 160) >> 8);
// the room light falling off with the rows from an arc
const FALL = new Int32Array(H);
for (let d = 0; d < H; d++) FALL[d] = tdiv(256 * 400, 400 + d * d);
// the soft layer the room, the plume and the glow are worked out on: cells of two by two LEDs
const HW = W >> 1, HH = H >> 1, HN = HW * HH;
// the room light falling off with the columns from the middle, by cell
const COLF = new Int32Array(HW);
for (let c = 0; c < HW; c++) {
  const d = c * 4 + 2 - 64;
  COLF[c] = tdiv(256 * 900, 900 + d * d);
}
// the heat on a wire: dark red, orange, yellow
const HBK = [
  [0, 0, 0, 0],
  [60, 70, 4, 0],
  [130, 190, 40, 4],
  [200, 255, 130, 26],
  [255, 255, 220, 120],
];
const HBR = new Int32Array(256), HBG = new Int32Array(256), HBB = new Int32Array(256);
for (let i = 0, k = 0; i < 256; i++) {
  while (i > HBK[k + 1][0]) k++;
  const a = HBK[k], b = HBK[k + 1], f = tdiv((i - a[0]) * 256, b[0] - a[0]);
  HBR[i] = a[1] + (((b[1] - a[1]) * f) >> 8);
  HBG[i] = a[2] + (((b[2] - a[2]) * f) >> 8);
  HBB[i] = a[3] + (((b[3] - a[3]) * f) >> 8);
}

// a fixed generator for the textures, the same as the device's
let trs = 0x2545f491;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}
// eased steps between lattice points eight LEDs apart
const SS8 = new Int32Array(8);
for (let i = 0; i < 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) >> 9;
// the arcs' writhing: a 64 by 64 tile of value noise on an 8 by 8 lattice
const NT = new Uint8Array(4096);
{
  const L = new Int32Array(64);
  for (let i = 0; i < 64; i++) L[i] = trnd() & 255;
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const cx = x >> 3, cy = y >> 3, fx = SS8[x & 7], fy = SS8[y & 7];
      const a = L[cy * 8 + cx], b = L[cy * 8 + ((cx + 1) & 7)];
      const c = L[((cy + 1) & 7) * 8 + cx], d = L[((cy + 1) & 7) * 8 + ((cx + 1) & 7)];
      const t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
      const v = 128 + (t + (((u - t) * fy) >> 8) - 128) * 2;
      NT[y * 64 + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
}
// the plume's cells for each soft cell, and how far between two, in eighths
const XC0 = new Int32Array(HW), XFR = new Int32Array(HW), YC0 = new Int32Array(HH), YFR = new Int32Array(HH);
for (let c = 0; c < HW; c++) {
  XC0[c] = (c * 4 + 5) >> 3;
  XFR[c] = (c * 4 + 5) & 7;
}
for (let c = 0; c < HH; c++) {
  YC0[c] = (c * 4 + 5) >> 3;
  YFR[c] = (c * 4 + 5) & 7;
}
// how much light the smoke catches for its density, eased in so thin smoke stays dark
const SMK = new Int32Array(256);
for (let i = 0; i < 256; i++) SMK[i] = (i * i * (768 - 2 * i)) >> 16;

function newState() {
  return {
    init: 0,
    acc: 0,
    tc: 0,
    rs: 1,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    k1g: 99999,
    k3g: 99999,
    k4g: 99999,
    nr: 3,
    p1: 0,
    p2: 0,
    p3: 0,
    p4: 0,
    p5: 0,
    p6: 0,
    wv: 0,
    hum: 0,
    sup: 256,
    sgw: 0,
    sgt: 0,
    dly: 0,
    GQ: new Int32Array(H + 1),
    AX: new Int32Array(NA * MN),
    AY: new Int32Array(NA * MN),
    AST: new Int32Array(NA),
    AYL: new Int32Array(NA),
    AYR: new Int32Array(NA),
    ASL: new Int32Array(NA),
    ASR: new Int32Array(NA),
    ALM: new Int32Array(NA),
    ALF: new Int32Array(NA),
    AFD: new Int32Array(NA),
    ABR: new Int32Array(NA),
    AFL: new Int32Array(NA),
    BL: new Int32Array(NB),
    BR: new Int32Array(NB),
    WH: new Int32Array(2 * H),
    F: new Int32Array(FW * FH),
    AR: new Int32Array(H),
    CORE: new Uint8Array(577),
    HALO: new Uint8Array(577),
    FLAME: new Uint8Array(577),
    CC: new Int32Array(9),
    PC: new Int32Array(NPC * 5),
    PS: new Int32Array(NPS * 5),
    CV: new Int32Array(FW),
    RR: new Int32Array(W),
    RG: new Int32Array(W),
    RB: new Int32Array(W),
    CR: new Uint8Array(H),
    IC: new Uint8Array(N),
    GH: new Uint8Array(HN),
    GF: new Uint8Array(HN),
    SR: new Int32Array(HW),
    SG: new Int32Array(HW),
    SB: new Int32Array(HW),
    XR: new Int32Array(HH * W),
    XG: new Int32Array(HH * W),
    XB: new Int32Array(HH * W),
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

// each wire's distance from the middle at every row, Q8 LEDs
function gaps(s) {
  const g0 = at3(A_G0, s.k1), g1 = at3(A_G1, s.k1), g2 = at3(A_G2, s.k1);
  for (let y = 0; y <= H; y++) {
    let u = BOT - y;
    u = u < 0 ? 0 : u;
    const q = tdiv(u * 256, BOT); // 0 at the foot, 256 at the top row
    s.GQ[y] = g0 + ((g1 * q) >> 8) + ((((g2 * q) >> 8) * q) >> 8);
  }
}
// a wire's distance from the middle at a height, Q8 LEDs, between rows
function gapAt(s, yq) {
  let r = yq >> 8;
  if (r < 0) return s.GQ[0];
  if (r >= H) return s.GQ[H];
  return s.GQ[r] + (((s.GQ[r + 1] - s.GQ[r]) * (yq & 255)) >> 8);
}

// the glow's tables for this current and gas, by the squared distance in sixteenths of an LED
function glows(s) {
  const rc = at3(A_RC, s.k3) + at3(A_RG, s.k4), hr = at3(A_HR, s.k4);
  const hr2 = hr * hr, fr2 = hr2 * 3;
  const he = tdiv(256 * hr2, hr2 + 576), fe = tdiv(256 * fr2, fr2 + 576);
  for (let i = 0; i <= 576; i++) {
    const d4 = isqrt(i);
    s.CORE[i] = c8((rc + 2 - d4) * 64);
    const h = tdiv(256 * hr2, hr2 + i * 2) - he;
    s.HALO[i] = c8(tdiv(h * 255, 256 - he));
    const f = tdiv(256 * fr2, fr2 + i) - fe;
    s.FLAME[i] = c8(tdiv(f * 255, 256 - fe));
  }
  for (let c = 0; c < 3; c++) {
    s.CC[c] = at3([A_CORE[0][c], A_CORE[1][c], A_CORE[2][c]], s.k4);
    s.CC[3 + c] = at3([A_HALO[0][c], A_HALO[1][c], A_HALO[2][c]], s.k4);
    s.CC[6 + c] = at3([A_FLC[0][c], A_FLC[1][c], A_FLC[2][c]], s.k4);
  }
}

function strike(s, a) {
  const o = a * MN;
  s.AST[a] = 1;
  s.AYL[a] = BOT * 256;
  s.AYR[a] = BOT * 256;
  s.ASL[a] = 0;
  s.ASR[a] = 0;
  s.ALF[a] = 0;
  s.AFD[a] = 0;
  s.ALM[a] = (((((at3(A_LM, s.k3) * s.sup) >> 8) * at3(A_LG, s.k4)) >> 8) * (192 + rndi(s, 128))) >> 8;
  const g = s.GQ[BOT];
  for (let i = 0; i < MN; i++) {
    s.AX[o + i] = CXQ - g + tdiv(2 * g * i, MN - 1);
    s.AY[o + i] = BOT * 256 - (BOW[i] >> 1);
  }
}

function tick(s) {
  s.tc++;
  const k3 = s.k3;
  // the supply: two slow swings, and now and then a surge
  s.p1 = (s.p1 + DS1) >>> 0;
  s.p2 = (s.p2 + DS2) >>> 0;
  let sup = 256 + ((SIN[s.p1 >>> 22] * 40) >> 14) + ((SIN[s.p2 >>> 22] * 28) >> 14);
  if (s.sgt > 0) {
    s.sgt--;
    let e = s.sgt < 30 ? s.sgt : 120 - s.sgt;
    e = e > 30 ? 30 : e;
    sup += e * 6;
    if (!s.sgt) s.sgw = 2700 + rndi(s, 3600);
  } else if (--s.sgw <= 0) s.sgt = 120;
  s.sup = sup;
  // a draft in the room leans the arcs and carries the smoke, Q8 LEDs a tick
  s.p3 = (s.p3 + DS3) >>> 0;
  s.p4 = (s.p4 + DS4) >>> 0;
  const wv = (SIN[s.p3 >>> 22] * 64 + SIN[s.p4 >>> 22] * 44) >> 14;
  s.wv = wv;
  // the damp in the air turns the halo pinker, the dry bluer
  s.p5 = (s.p5 + DS5) >>> 0;
  s.p6 = (s.p6 + DS6) >>> 0;
  s.hum = (SIN[s.p5 >>> 22] * 66 + SIN[s.p6 >>> 22] * 46) >> 14;

  const vf = (at3(A_VF, k3) * sup) >> 8, vb = (at3(A_VB, k3) * sup) >> 8, tb = (at3(A_TB, k3) * at3(A_TG, s.k4)) >> 8;
  const wh = at3(A_WH, k3), ht = at3(A_HT, k3), sput = at3(A_SPUT, k3), br = at3(A_BR, k3);
  const F = s.F, WH = s.WH;
  let alive = 0, low = 0;
  for (let a = 0; a < NA; a++) {
    if (!s.AST[a]) continue;
    const o = a * MN;
    if (s.AST[a] === 2) {
      // gone out: the hot air it lit keeps rising and drifting while its glow fades
      for (let i = 0; i < MN; i++) {
        s.AY[o + i] -= (vb >> 1) + ((vb * BOW[i]) >> 9);
        s.AX[o + i] += wv;
      }
      for (let i = 1; i < MN - 1; i++) {
        const p = o + i;
        s.AX[p] += (s.AX[p - 1] + s.AX[p + 1] - 2 * s.AX[p]) >> 3;
        s.AY[p] += (s.AY[p - 1] + s.AY[p + 1] - 2 * s.AY[p]) >> 3;
      }
      if (--s.AFD[a] <= 0) s.AST[a] = 0;
      continue;
    }
    s.ALF[a]++;
    // the feet slide up the wires, unless a burr holds one
    const yl0 = s.AYL[a], yr0 = s.AYR[a];
    if (s.ASL[a] > 0) s.ASL[a]--;
    else s.AYL[a] -= vf + rndi(s, (vf >> 1) + 1);
    if (s.ASR[a] > 0) s.ASR[a]--;
    else s.AYR[a] -= vf + rndi(s, (vf >> 1) + 1);
    for (let b = 0; b < NB; b++) {
      if (yl0 >= s.BL[b] && s.AYL[a] < s.BL[b] && (rnd(s) & 3) === 0) s.ASL[a] = 6 + rndi(s, 14);
      if (yr0 >= s.BR[b] && s.AYR[a] < s.BR[b] && (rnd(s) & 3) === 0) s.ASR[a] = 6 + rndi(s, 14);
    }
    const yl = s.AYL[a], yr = s.AYR[a];
    s.AX[o] = CXQ - gapAt(s, yl);
    s.AY[o] = yl;
    s.AX[o + MN - 1] = CXQ + gapAt(s, yr);
    s.AY[o + MN - 1] = yr;
    // the middle rises faster than the feet, the more the wider the gap, and wanders on the noise
    let sp = (s.AX[o + MN - 1] - s.AX[o]) >> 8;
    sp = sp < 0 ? 0 : sp > 48 ? 48 : sp;
    const vbs = tdiv(vb * sp, 24);
    const ty = s.tc >> 1, tx = s.tc >> 2;
    for (let i = 1; i < MN - 1; i++) {
      const p = o + i;
      const ny = ((s.AY[p] >> 9) + a * 13 + ty) & 63;
      const n1 = NT[ny * 64 + ((i * 5 + tx) & 63)] - 128;
      const n2 = NT[((ny + 32) & 63) * 64 + ((i * 7 + a * 9 + tx) & 63)] - 128;
      s.AX[p] += ((((n1 * tb) >> 6) * ENV[i]) >> 8) + ((wv * BOW[i]) >> 9) + rndi(s, 49) - 24;
      s.AY[p] -= vf + ((vbs * BOW[i]) >> 8) + ((((n2 * tb) >> 7) * ENV[i]) >> 8);
    }
    // tension pulls it straight
    for (let k = 0; k < 2; k++)
      for (let i = 1; i < MN - 1; i++) {
        const p = o + i;
        s.AX[p] += (s.AX[p - 1] + s.AX[p + 1] - 2 * s.AX[p]) >> 2;
        s.AY[p] += (s.AY[p - 1] + s.AY[p + 1] - 2 * s.AY[p]) >> 2;
      }
    // its length against what the supply holds
    let len = 0;
    for (let i = 1; i < MN; i++) {
      const dx = s.AX[o + i] - s.AX[o + i - 1], dy = s.AY[o + i] - s.AY[o + i - 1];
      len += isqrt(dx * dx + dy * dy);
    }
    let out = len > s.ALM[a] * 256 || yl < TOPQ || yr < TOPQ;
    if ((rnd(s) & 65535) < sput && s.ALF[a] > 4) out = true;
    // the feet heat the wires, the arc the plume
    const rl = yl >> 8, rr = yr >> 8;
    if (rl >= 0 && rl < H) WH[rl] += wh;
    if (rr >= 0 && rr < H) WH[H + rr] += wh;
    for (let i = 1; i < MN - 1; i += 2) {
      const cx = (s.AX[o + i] >> 10) + 1, cy = (s.AY[o + i] >> 10) + 1;
      if (cx >= 0 && cx < FW && cy >= 0 && cy < FH) F[cy * FW + cx] += out ? ht * 4 : ht;
    }
    if (out) {
      s.AST[a] = 2;
      s.AFD[a] = FADE;
      continue;
    }
    // its brightness flickers, and it strikes bright
    let b = ((br * sup) >> 8) + rndi(s, 33) - 16;
    if (s.ALF[a] < 4) b += 64;
    s.ABR[a] = b > 320 ? 320 : b;
    s.AFL[a] = 160 + rndi(s, 97);
    alive++;
    const yb = yl > yr ? yl : yr;
    if (yb > low) low = yb;
  }
  // a new arc strikes at the foot once the last one has climbed clear
  if (s.dly > 0) s.dly--;
  else if (alive < s.nr && (alive === 0 || low < (BOT - tdiv(72, s.nr)) * 256)) {
    // a free slot, or else the faintest glow
    let f = -1, fd = 99999;
    for (let a = 0; a < NA; a++) {
      if (!s.AST[a]) {
        f = a;
        break;
      }
      if (s.AST[a] === 2 && s.AFD[a] < fd) {
        fd = s.AFD[a];
        f = a;
      }
    }
    if (f >= 0) {
      strike(s, f);
      s.dly = rndi(s, at3(A_DLY, k3) + 1);
    }
  }
  // the wires cool
  for (let i = 0; i < 2 * H; i++) {
    let v = WH[i];
    v -= (v >> 7) + 1;
    WH[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  // the plume rises, drifts and cools
  const wt = s.tc >> 3;
  for (let cy = 0; cy < FH - 1; cy++) {
    let w = ((NT[((cy * 3 + wt) & 63) * 64 + ((wt >> 2) & 63)] - 128) >> 1) + wv * 4;
    w = w < -255 ? -255 : w > 255 ? 255 : w;
    const o = cy * FW, ob = o + FW;
    for (let cx = 1; cx < FW - 1; cx++) {
      const bl = w < 0 ? F[ob + cx - 1] : F[ob + cx + 1], aw = w < 0 ? -w : w;
      const src = F[ob + cx] + (((bl - F[ob + cx]) * aw) >> 8);
      let v = F[o + cx] + (((src - F[o + cx]) * RS) >> 8);
      v -= (v >> 7) + 1;
      F[o + cx] = v < 0 ? 0 : v > 4095 ? 4095 : v;
    }
  }
  for (let cx = 0; cx < FW; cx++) F[(FH - 1) * FW + cx] = 0;
  if (s.tc & 1)
    for (let cy = 0; cy < FH - 1; cy++) {
      const o = cy * FW;
      for (let cx = 1; cx < FW - 1; cx++) F[o + cx] = (F[o + cx - 1] + 2 * F[o + cx] + F[o + cx + 1]) >> 2;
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
  let nr = 1 + ((s.k2 + 128) >> 8);
  s.nr = nr < 1 ? 1 : nr > NR ? NR : nr;
  if (s.k1 !== s.k1g) {
    s.k1g = s.k1;
    gaps(s);
  }
  if (s.k3 !== s.k3g || s.k4 !== s.k4g) {
    s.k3g = s.k3;
    s.k4g = s.k4;
    glows(s);
  }
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.p1 = rnd(s);
    s.p2 = rnd(s);
    s.p3 = rnd(s);
    s.p4 = rnd(s);
    s.p5 = rnd(s);
    s.p6 = rnd(s);
    s.sgw = 1800 + rndi(s, 3600);
    for (let b = 0; b < NB; b++) {
      s.BL[b] = (12 + rndi(s, 96)) * 256;
      s.BR[b] = (12 + rndi(s, 96)) * 256;
    }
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

// the last entry of a falling glow table still at least t, or -1: how far a glow of this strength reaches
function reach(T, t) {
  let lo = -1, hi = 577;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (T[m] >= t) lo = m;
    else hi = m;
  }
  return lo;
}
// how far a glow reaches for an entry of its table, in sixteenths of an LED: every LED it lights is nearer than this plus one
const dist = (j) => isqrt((j + 1) * 16);
// the first and last LED or cell (size 16 or 32, centre half that) whose centre is nearer than r + 1 to a span lo..hi
const first = (lo, r, sz) => -((r + (sz >> 1) - lo) >> (sz === 16 ? 4 : 5));
const last = (hi, r, sz) => (hi + r - (sz >> 1)) >> (sz === 16 ? 4 : 5);

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const IC = s.IC, GH = s.GH, GF = s.GF, CORE = s.CORE, HALO = s.HALO, FLAME = s.FLAME, AR = s.AR, PC = s.PC, PS = s.PS, CR = s.CR;
  IC.fill(0);
  CR.fill(0);
  GH.fill(0);
  GF.fill(0);
  AR.fill(0);
  const flm = at3(A_FLM, s.k4);
  for (let a = 0; a < NA; a++) {
    if (!s.AST[a]) continue;
    const o = a * MN;
    // how bright the arc is this frame: burning, going out, or the glow it left
    let bs = s.ABR[a], cs = bs, fs = 0;
    if (s.AST[a] === 2) {
      const g = FADE - s.AFD[a];
      bs = g < FLASH ? tdiv(bs * (8 - g), 8) : tdiv(bs * s.AFD[a], FADE * 5);
      cs = g < FLASH ? bs : 0;
    } else fs = (((flm * s.AFL[a]) >> 8) * bs) >> 8;
    // the room light it gives, by row
    const ym = s.AY[o + (MN >> 1)] >> 8;
    for (let y = 0; y < H; y++) {
      const d = y > ym ? y - ym : ym - y;
      if (d < H) AR[y] += (bs * FALL[d]) >> 8;
    }
    // the arc in NPC pieces, every other point, in sixteenths of an LED: start, step, and the step's inverse square length
    for (let q = 0; q < NPC; q++) {
      const i0 = o + q * 2, i1 = o + (q < NPC - 1 ? q * 2 + 2 : MN - 1), k = q * 5;
      const ax = s.AX[i0] >> 4, ay = s.AY[i0] >> 4;
      const dx = (s.AX[i1] >> 4) - ax, dy = (s.AY[i1] >> 4) - ay;
      const ll = dx * dx + dy * dy;
      PC[k] = ax;
      PC[k + 1] = ay;
      PC[k + 2] = dx;
      PC[k + 3] = dy;
      PC[k + 4] = ll > 0 ? tdiv(1 << 20, ll) : 0;
    }
    // and in NPS, every fourth point, for the soft glow
    for (let q = 0; q < NPS; q++) {
      const i0 = o + q * 4, i1 = o + (q < NPS - 1 ? q * 4 + 4 : MN - 1), k = q * 5;
      const ax = s.AX[i0] >> 4, ay = s.AY[i0] >> 4;
      const dx = (s.AX[i1] >> 4) - ax, dy = (s.AY[i1] >> 4) - ay;
      const ll = dx * dx + dy * dy;
      PS[k] = ax;
      PS[k + 1] = ay;
      PS[k + 2] = dx;
      PS[k + 3] = dy;
      PS[k + 4] = ll > 0 ? tdiv(1 << 20, ll) : 0;
    }
    // the core, sharp, on the LEDs, as far as this brightness shows it
    const jc = cs > 0 ? reach(CORE, tdiv(511, cs) + 1) : -1;
    if (jc >= 0) {
      const m = dist(jc);
      for (let q = 0; q < NPC; q++) {
        const k = q * 5, ax = PC[k], ay = PC[k + 1], dx = PC[k + 2], dy = PC[k + 3], inv = PC[k + 4];
        const sx = dx * 16;
        let x0 = first(dx < 0 ? ax + dx : ax, m, 16), x1 = last(dx > 0 ? ax + dx : ax, m, 16);
        let y0 = first(dy < 0 ? ay + dy : ay, m, 16), y1 = last(dy > 0 ? ay + dy : ay, m, 16);
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > W - 1 ? W - 1 : x1;
        y0 = y0 < 0 ? 0 : y0;
        y1 = y1 > H - 1 ? H - 1 : y1;
        for (let y = y0; y <= y1; y++) {
          const wy = y * 16 + 8 - ay;
          let wx = x0 * 16 + 8 - ax, tn = wx * dx + wy * dy;
          for (let x = x0; x <= x1; x++, wx += 16, tn += sx) {
            let t = (tn * inv) >> 12;
            t = t < 0 ? 0 : t > 256 ? 256 : t;
            const ex = wx - ((dx * t) >> 8), ey = wy - ((dy * t) >> 8);
            const j = (ex * ex + ey * ey) >> 4;
            if (j > jc) continue;
            const p = y * W + x, c = (CORE[j] * cs) >> 8;
            if (c > IC[p]) {
              IC[p] = c > 255 ? 255 : c;
              CR[y] = 1;
            }
          }
        }
      }
    }
    // the halo, soft, on the cells
    const jh = bs > 0 ? reach(HALO, tdiv(511, bs) + 1) : -1;
    if (jh >= 0) {
      const m = dist(jh);
      for (let q = 0; q < NPS; q++) {
        const k = q * 5, ax = PS[k], ay = PS[k + 1], dx = PS[k + 2], dy = PS[k + 3], inv = PS[k + 4];
        const sx = dx * 32;
        let x0 = first(dx < 0 ? ax + dx : ax, m, 32), x1 = last(dx > 0 ? ax + dx : ax, m, 32);
        let y0 = first(dy < 0 ? ay + dy : ay, m, 32), y1 = last(dy > 0 ? ay + dy : ay, m, 32);
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > HW - 1 ? HW - 1 : x1;
        y0 = y0 < 0 ? 0 : y0;
        y1 = y1 > HH - 1 ? HH - 1 : y1;
        for (let y = y0; y <= y1; y++) {
          const wy = y * 32 + 16 - ay;
          let wx = x0 * 32 + 16 - ax, tn = wx * dx + wy * dy;
          for (let x = x0; x <= x1; x++, wx += 32, tn += sx) {
            let t = (tn * inv) >> 12;
            t = t < 0 ? 0 : t > 256 ? 256 : t;
            const ex = wx - ((dx * t) >> 8), ey = wy - ((dy * t) >> 8);
            const j = (ex * ex + ey * ey) >> 4;
            if (j > jh) continue;
            const q2 = y * HW + x, h = (HALO[j] * bs) >> 8;
            if (h > GH[q2]) GH[q2] = h > 255 ? 255 : h;
          }
        }
      }
    }
    // the flame, on the cells, on the upper side only and twice as tall as it is wide
    const jf = fs > 0 ? reach(FLAME, tdiv(511, fs) + 1) : -1;
    if (jf >= 0) {
      const mx = dist(jf), my = isqrt((jf + 1) * 64);
      for (let q = 0; q < NPS; q++) {
        const k = q * 5, ax = PS[k], ay = PS[k + 1], dx = PS[k + 2], dy = PS[k + 3], inv = PS[k + 4];
        const sx = dx * 32;
        let x0 = first(dx < 0 ? ax + dx : ax, mx, 32), x1 = last(dx > 0 ? ax + dx : ax, mx, 32);
        let y0 = first(dy < 0 ? ay + dy : ay, my, 32), y1 = last(dy > 0 ? ay + dy : ay, -1, 32);
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > HW - 1 ? HW - 1 : x1;
        y0 = y0 < 0 ? 0 : y0;
        y1 = y1 > HH - 1 ? HH - 1 : y1;
        for (let y = y0; y <= y1; y++) {
          const wy = y * 32 + 16 - ay;
          let wx = x0 * 32 + 16 - ax, tn = wx * dx + wy * dy;
          for (let x = x0; x <= x1; x++, wx += 32, tn += sx) {
            let t = (tn * inv) >> 12;
            t = t < 0 ? 0 : t > 256 ? 256 : t;
            const ey = wy - ((dy * t) >> 8);
            if (ey >= 0) continue;
            const ex = wx - ((dx * t) >> 8);
            const j = (ex * ex + ((ey * ey) >> 2)) >> 4;
            if (j > jf) continue;
            const q2 = y * HW + x, f = (FLAME[j] * fs) >> 8;
            if (f > GF[q2]) GF[q2] = f > 255 ? 255 : f;
          }
        }
      }
    }
  }
  const CC = s.CC, F = s.F, WH = s.WH, GQ = s.GQ, CV = s.CV, SR = s.SR, SG = s.SG, SB = s.SB, XR = s.XR, XG = s.XG, XB = s.XB;
  // the halo's colour in this air
  const hm = s.hum < 0 ? -s.hum : s.hum, HT = s.hum < 0 ? DRY : WET;
  const h0 = CC[3] + (((HT[0] - CC[3]) * hm) >> 8), h1 = CC[4] + (((HT[1] - CC[4]) * hm) >> 8), h2 = CC[5] + (((HT[2] - CC[5]) * hm) >> 8);
  // the soft layer, a cell at a time: the room lit by the arcs, the plume, and the arcs' halo and flame
  const noy = (s.tc >> 2) & 63, nox = (s.tc >> 4) & 63;
  for (let cy = 0; cy < HH; cy++) {
    const a0 = AR[cy * 2] > 400 ? 400 : AR[cy * 2], a1 = AR[cy * 2 + 1] > 400 ? 400 : AR[cy * 2 + 1], ar = (a0 + a1) >> 1;
    // the plume's two rows of cells either side of this one, blended down to it
    const fy = YFR[cy], ra = YC0[cy] * FW, rb = ra + FW;
    for (let c = 0; c < FW; c++) CV[c] = F[ra + c] * (8 - fy) + F[rb + c] * fy;
    const nr = ((cy + noy) & 63) * 64;
    for (let cx = 0; cx < HW; cx++) {
      const q = cy * HW + cx;
      const am = (ar * COLF[cx]) >> 8;
      let r = 4 + ((am * CC[3]) >> 11), g = 4 + ((am * CC[4]) >> 11), b = 7 + ((am * CC[5]) >> 11);
      const xc = XC0[cx], fx = XFR[cx];
      const v = (CV[xc] * (8 - fx) + CV[xc + 1] * fx) >> 6;
      if (v > 58) {
        // smoke, frayed into wisps, grey where it is far from the arcs and their colour near them (thinner reads as nothing)
        const n = NT[nr + ((cx * 2 + nox) & 63)];
        let d = (v * (96 + n)) >> 11;
        d = SMK[d > 255 ? 255 : d];
        const lt = am >> 2;
        r += (d * (10 + lt + ((am * h0) >> 10))) >> 8;
        g += (d * (10 + lt + ((am * h1) >> 10))) >> 8;
        b += (d * (16 + lt + ((am * h2) >> 10))) >> 8;
      }
      const ih = GH[q], fl = GF[q];
      if (ih | fl) {
        r += (ih * h0 + fl * CC[6]) >> 8;
        g += (ih * h1 + fl * CC[7]) >> 8;
        b += (ih * h2 + fl * CC[8]) >> 8;
      }
      SR[cx] = r;
      SG[cx] = g;
      SB[cx] = b;
    }
    // the row eased out to the LEDs across: three parts the nearer cell, one the other
    const xo = cy * W;
    for (let c = 0; c < HW; c++) {
      const cl = c > 0 ? c - 1 : 0, cr = c < HW - 1 ? c + 1 : HW - 1;
      const r3 = SR[c] * 3, g3 = SG[c] * 3, b3 = SB[c] * 3;
      XR[xo + c * 2] = r3 + SR[cl];
      XG[xo + c * 2] = g3 + SG[cl];
      XB[xo + c * 2] = b3 + SB[cl];
      XR[xo + c * 2 + 1] = r3 + SR[cr];
      XG[xo + c * 2 + 1] = g3 + SG[cr];
      XB[xo + c * 2 + 1] = b3 + SB[cr];
    }
  }
  const RR = s.RR, RG = s.RG, RB = s.RB;
  for (let y = 0; y < H; y++) {
    // and down: three parts the nearer row of cells, one the other
    const cy = y >> 1, cz = y & 1 ? (cy < HH - 1 ? cy + 1 : cy) : cy > 0 ? cy - 1 : cy;
    const o1 = cy * W, o2 = cz * W;
    for (let x = 0; x < W; x++) {
      RR[x] = (XR[o1 + x] * 3 + XR[o2 + x]) >> 4;
      RG[x] = (XG[o1 + x] * 3 + XG[o2 + x]) >> 4;
      RB[x] = (XB[o1 + x] * 3 + XB[o2 + x]) >> 4;
    }
    const ar = AR[y] > 400 ? 400 : AR[y];
    // the porcelain under the wires
    if (y >= BOT + 3) {
      const half = 18 + (y - BOT - 3) * 2, rib = (y - BOT) % 3 === 0 ? 10 : 0;
      const pr = 18 + rib + ((ar * 40) >> 8), pg = 16 + rib + ((ar * 34) >> 8), pb = 15 + rib + ((ar * 40) >> 8);
      for (let x = 0; x < W; x++) {
        const dx = x * 2 + 1 - 64;
        if (dx < half && dx > -half) {
          RR[x] += pr;
          RG[x] += pg;
          RB[x] += pb;
        }
      }
    }
    // the wires: steel that takes the arcs' light and their feet's heat, each lighting the columns it crosses
    if (y >= 1 && y <= BOT + 3) {
      for (let k = 0; k < 2; k++) {
        const wc = k ? CXQ + GQ[y] : CXQ - GQ[y], hh = WH[k * H + y];
        const sr = 30 + ((ar * 90) >> 8) + HBR[hh], sg = 32 + ((ar * 84) >> 8) + HBG[hh], sb = 37 + ((ar * 96) >> 8) + HBB[hh];
        let x0 = (wc - 458) >> 8, x1 = ((wc + 202) >> 8) + 1;
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > W - 1 ? W - 1 : x1;
        for (let x = x0; x <= x1; x++) {
          let dd = x * 256 + 128 - wc;
          dd = dd < 0 ? -dd : dd;
          let cw = 330 - dd;
          if (cw <= 0) continue;
          cw = cw > 256 ? 256 : cw;
          RR[x] += (sr * cw) >> 8;
          RG[x] += (sg * cw) >> 8;
          RB[x] += (sb * cw) >> 8;
        }
      }
    }
    // the arcs' core
    if (CR[y]) {
      const o = y * W;
      for (let x = 0; x < W; x++) {
        const ic = IC[o + x];
        if (!ic) continue;
        RR[x] += (ic * CC[0]) >> 8;
        RG[x] += (ic * CC[1]) >> 8;
        RB[x] += (ic * CC[2]) >> 8;
      }
    }
    for (let x = 0; x < W; x++) display.setPixel(x, y, c8(RR[x]), c8(RG[x]), c8(RB[x]));
  }
}
