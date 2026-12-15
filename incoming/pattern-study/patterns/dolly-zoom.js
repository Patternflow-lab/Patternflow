// ===== Patternflow pattern =====
// Title:   Dolly Zoom
// Family:  dollyzoom
// Idea:    A camera travels slowly down an endless hall of square pillars while it dollies back and forth and zooms the other way at once, so a lit doorframe in the middle of the panel keeps exactly its size while the floor, the ceiling and the colonnade around it stretch from flat telephoto layers to an ultra-wide rush and back.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the dolly zoom, the camera move Irmin Roberts made for Alfred Hitchcock's Vertigo (1958, year from memory); the endless hall, the ray walk through it and the drawing original, pattern round 337
// Round:   337
// ===============================
// @matrix 64x128
// @knobs Vertigo=-1..1, Colonnade=1..4, Drift=0..1, Tilt=-1..1
//
// Knob 1: Vertigo. At -1 a plain dolly, 4.7 cells behind the frame with a fixed 52 LED lens; at 0, the opening, the distance swings between 2.2 and 10 cells and the lens between 24 and 111 LED; at 1 the full vertigo, from 1 cell and an 11 LED lens to 21.6 cells and a 238 LED telephoto.
// Knob 2: Colonnade. One wide aisle under a 6.5 cell ceiling; at 2, the opening, a nave with side aisles under an architrave; a low forest of lamp-lit pillars; arcaded bays onto glowing side bays.
// Knob 3: Drift. The camera sways up to 1.25 cells on clocks of 31 and 81 s, turning so the frame stays in the middle; at 0, the opening, it runs straight down the middle.
// Knob 4: Tilt. The horizon sits at row 108 at -1, a little above the middle at the opening 0.06, and at row 20 at 1; it wanders 14 LED on clocks of 47 and 73 s.
//
// The shot. The frame, two posts and a lintel 3.6 cells high, travels with the rig at 0.89 cells a second. The camera sits D cells behind it with an 11 D LED lens, so the frame is always 30 LED wide. D swings on clocks of 18.7 and 48 s, its reach breathes over 53 s and its middle wanders over 130 s, so the same lens comes back among other surroundings.
//
// The hall. A ring of 128 rows made one row at a time from two 32-bit draws, and a third at each new bay. A segment of 2 to 5 bays holds the pillar spacing, the mood (shut, a few openings, many, an open loggia) and the light: amber, rose, cold dawn or lilac, never the last one again. Each bay steps on from the last its nave and side floors (slate, pale stone, dark polished, terracotta), its nave and side ceilings (dark coffers, pale plaster, open to the sky, low timber) and its laying (two checkers, two stripes), and casts its floor, ceiling and pillars lighter or darker, warmer or cooler, by up to 40 levels.
//
// The drawing. Each row keeps every floor and ceiling fogged to its depth; each column walks one ray through the map to a pillar or a wall. The floor's light is read on even rows and held for the odd one. The haze goes round a circle of colours in 330 s, the light round its own in 77 s, and thickens and thins over 148 s.
//
// The device twin, dolly-zoom.h, draws the same frames in integer arithmetic, with esp_random() wherever this draws Math.random().

const W = 64;
const H = 128;
const NZ = 128; // rows of the hall kept, a ring
const EYE = 384; // eye height, Q8 cells (1.5)
const CEILS = [1664, 1280, 1024, 1408]; // ceiling by layout: 6.5, 5, 4 and 5.5 cells
const HPART = [947, 666, 870]; // undersides: architrave 3.7, arcade 2.6, door head 3.4
const PTOP = 927; // the frame's lintel top 3.62
const PLOW = 845; // and its underside 3.3
const POST = 307; // frame posts at x = +-1.2 cells
const POSTW = 41; // half a post, 0.16 cells
const K = 11; // LEDs a cell at the subject: f = K D, whatever D is
const D0 = 1203; // middle distance to the subject, Q8 cells (4.7)
const SPAN = 448; // half the swing at full Vertigo, Q8 octaves (1.75)
const CEN = 115; // how far its middle wanders, Q8 octaves (0.45)
const MAXT = 229376; // fog wall, Q12 cells (56)
const INF = 1 << 30;
const BIG = 1 << 18;
const SPEED = 15; // Q24 cells a microsecond: 0.89 cells a second
const PROW = 1, OPENL = 2, OPENR = 4, SKY = 8, MID = 16;
const SPACING = [2, 3, 3, 4];
const STEP = [1, 2, 3, 2]; // how far a floor, ceiling or light moves on from the last
const SGF = [0, 2, 6, 8, 10]; // where a bay keeps its nave, left and right floors and its nave and side ceilings
const OPC = [0, 1, 3, 16]; // chance in 16 a row starts an opening, by the segment's mood: shut, a few, many, an open loggia
const SKC = [1, 1, 3, 2]; // chance in 32 a row starts a skylight

// sine in Q14, 1024 steps a turn, from an integer Taylor polynomial on the first quarter
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = (i * 25736) >> 8;
  const x2 = (x * x) >> 14;
  let t = x;
  let s = x;
  for (let k = 2; k <= 8; k += 2) {
    t = -((((t * x2) >> 14) / (k * (k + 1))) | 0);
    s += t;
  }
  s = s > 16384 ? 16384 : s < 0 ? 0 : s;
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}
// 2^(i/256) in Q16, by an integer recurrence
const EXP2 = new Int32Array(256);
{
  let e = 65536;
  for (let i = 0; i < 256; i++) {
    EXP2[i] = e;
    e = Math.floor((e * 1051419 + 524288) / 1048576);
  }
}
// fog by depth in quarter cells: 1 - (1 - d / 56)^2
const NFOG = 224;
const FOGT = new Int32Array(NFOG + 1);
for (let i = 0; i <= NFOG; i++) {
  const q = NFOG - i;
  FOGT[i] = 255 - (((255 * q * q) / (NFOG * NFOG)) | 0);
}
// warm light washing up a face from the floor, by height in sixteenths of a cell
const GW = new Int32Array(105);
for (let i = 0; i <= 104; i++) GW[i] = 255 - (((i * i * 195) / 10816) | 0);
// the pool of light round the subject's feet, by distance squared in sixteenths of a cell squared
const POOL = new Int32Array(513);
for (let i = 0; i <= 512; i++) {
  const q = 64 - i;
  POOL[i] = q > 0 ? ((120 * q * q) / 4096) | 0 : 0;
}

// colours
const FOG0 = [84, 92, 150];
// floors, two tiles each, and how much of the light they give back: slate, pale stone, dark polished, terracotta
const FLOORS = [
  [64, 68, 116, 34, 38, 80],
  [138, 128, 150, 104, 96, 124],
  [44, 52, 84, 30, 36, 64],
  [134, 80, 62, 98, 58, 50],
];
const FGAIN = [256, 120, 300, 210];
// ceilings, field, beam and rib: dark coffers, pale plaster, coffers open to the sky over the aisle, low timber
const CEILT = [
  [36, 40, 84, 96, 82, 112, 60, 58, 98],
  [104, 100, 136, 136, 126, 152, 90, 86, 120],
  [28, 32, 70, 88, 76, 104, 52, 50, 90],
  [46, 34, 50, 100, 66, 58, 66, 48, 56],
];
const CGAIN = [96, 120, 96, 70];
// lights: amber, rose, cold dawn, lilac; the sky through an opening in each; the face they light
const LCOL = [[220, 128, 50], [226, 92, 104], [110, 150, 226], [196, 150, 214]];
const SKYL = [206, 148, 112, 0, 204, 132, 156, 0, 140, 160, 214, 0, 196, 164, 214, 0];
const FLIT = [[170, 108, 66], [170, 86, 96], [104, 124, 176], [150, 124, 176]];
const PALP = [0, 0, 0, 30, 26, 24, -14, -10, -8, 18, -4, -16]; // the pillars take a little of the floor's stone
const F_FRONT = [128, 110, 152], F_SHADE = [30, 38, 86];
const LAMP = [96, 58, 22];
const SOFF = [50, 50, 94];
const OUT_HI = [228, 118, 124];
const FRAME = [255, 216, 152];
const TINT = [255, 176, 104];

// which of a bay's floors and ceilings a map column takes: left, nave or right
const FMSH = new Int32Array(32), CTSH = new Int32Array(32);
for (let i = 0; i < 32; i++) {
  const x = i < 27 ? i : i - 32;
  FMSH[i] = x < 5 ? 6 : x > 10 ? 8 : 0;
  CTSH[i] = x < 5 || x > 10 ? 10 : 2;
}
// how a floor is laid: half-cell checker, whole-cell checker, stripes down the hall, wide stripes
const LMB = [-1, -1, 0, 0], LBIT = [32768, 65536, 32768, 65536];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function newState() {
  const st = {
    layout: -1,
    cell: 68, frac: 0, gen: 4, // the rig's cell and Q24 part, the next row to make
    cnt: 0, seg: 0, sp: 3, k: 0, mood: 0, sgs: 0, oL: 0, oR: 0, sk: 0, // the generator
    rowF: new Uint8Array(NZ), rowS: new Uint16Array(NZ), rowR: new Uint32Array(NZ),
    bt: new Int8Array(6), BT: new Int8Array(NZ * 8), // each bay's own cast over its floor and its ceiling
    MAP: new Uint8Array(NZ * 16), LIT: new Uint8Array(NZ * 32), // the map keeps each cell's ceiling in its top four bits; light rows carry a copy of each edge cell
    c1: 0x9dba3240, c2: 0xb2bceb60, c3: 0x2b499220, c4: 0x381a35e0, c5: 0x1f000000, c6: 0x9a000000, c7: 0x6b000000, c8: 0x05000000, c9: 0x44000000, c10: 0xbb152660, c11: 0x33ee1860,
    a8: 128, drift8: 0, hor16: 1024,
    Zr: new Int32Array(H), ZA: new Int32Array(H * 3), ZT: new Int32Array(H), ZL: new Int32Array(H),
    KG: new Int32Array(H * 4), SKR: new Uint8Array(H * 16), FW: new Int32Array(H), PR: new Uint8Array(H), // per row: the light each floor or ceiling gives back, fogged; the sky in each light
    RC: new Int32Array(H * 36), // per row: four floors' two tiles, or four ceilings' field, beam and rib, fogged
    WL: new Int32Array(16),
  };
  return st;
}

// one new row of the hall from two random draws, and a third at each new bay
function genRow(st) {
  const r1 = rnd32();
  const r2 = rnd32();
  let fl = 0;
  if (st.cnt <= 0) {
    fl |= PROW;
    st.seg--;
    if (st.seg <= 0) {
      st.sp = SPACING[r2 >>> 30];
      st.seg = 2 + ((r2 >>> 26) & 3);
      st.mood = (r2 >>> 23) & 3;
      // the light, stepped on from the last segment's
      st.sgs = (st.sgs & ~48) | (((((st.sgs >> 4) & 3) + STEP[(r1 >>> 26) & 3]) & 3) << 4);
    }
    // and each bay's floors (nave, left, right) and ceilings (nave, sides), each stepped on from the last bay's
    let sg = st.sgs;
    const rb = [r1 >>> 22, r1 >>> 24, r1 >>> 28, r1 >>> 30, r2 >>> 5];
    for (let i = 0; i < 5; i++) {
      const f = SGF[i];
      sg = (sg & ~(3 << f)) | (((((sg >> f) & 3) + STEP[rb[i] & 3]) & 3) << f);
    }
    // and a cast of its own, lighter or darker, warmer or cooler
    const r3 = rnd32();
    for (let i = 0; i < 2; i++) {
      const q = r3 >>> (i * 13);
      const v = ((q & 31) << 1) - 24;
      const hr = (((q >>> 5) & 15) - 8) * 5, hb = (((q >>> 9) & 15) - 8) * 5;
      st.bt[i * 3] = v + hr;
      st.bt[i * 3 + 1] = v + ((hr + hb) >> 2);
      st.bt[i * 3 + 2] = v + hb;
    }
    // and how its floor is laid
    sg = (sg & 4095) | (((r3 >>> 26) & 3) << 12);
    st.sgs = sg;
    st.cnt = st.sp;
    st.k = 0;
  } else if (++st.k === st.sp >> 1) fl |= MID;
  st.cnt--;
  if (st.oL === 0 && (r2 & 15) < OPC[st.mood]) st.oL = 2 + ((r2 >>> 4) & 1);
  if (st.oL > 0) {
    fl |= OPENL;
    st.oL--;
  }
  if (st.oR === 0 && ((r2 >>> 8) & 15) < OPC[st.mood]) st.oR = 2 + ((r2 >>> 12) & 1);
  if (st.oR > 0) {
    fl |= OPENR;
    st.oR--;
  }
  if (st.sk === 0 && ((r2 >>> 16) & 31) < SKC[st.mood]) st.sk = 2 + ((r2 >>> 21) & 1);
  if (st.sk > 0) {
    fl |= SKY;
    st.sk--;
  }
  const slot = st.gen & (NZ - 1);
  st.rowF[slot] = fl;
  st.rowS[slot] = st.sgs;
  st.rowR[slot] = r1;
  for (let i = 0; i < 6; i++) st.BT[slot * 8 + i] = st.bt[i];
  buildRow(st, slot);
  st.gen++;
}

// pillar places by layout, as map columns (cell x + 8)
const PLACES = [[3, 12], [5, 10, 2, 13], [5, 10, 3, 12, 1, 14], [5, 10]];
const MIDS = [4, 11, 2, 13];
const OPEN_LIGHT = [255, 236, 190, 140, 96, 60, 34, 16];

const CTS = new Uint8Array(16); // a row's ceiling while it is built

function addLit(LIT, i, v) {
  const s = LIT[i] + v;
  LIT[i] = s > 255 ? 255 : s;
}

// cells, light and ceiling of one row for the current layout
function buildRow(st, slot) {
  const fl = st.rowF[slot], r1 = st.rowR[slot], L = st.layout;
  const MAP = st.MAP, LIT = st.LIT, b = slot * 16, lb = slot * 32 + 1;
  for (let m = 0; m < 16; m++) {
    MAP[b + m] = 0;
    LIT[lb + m] = 0;
    CTS[m] = fl & PROW ? 1 : 0;
  }
  const pl = PLACES[L];
  CTS[pl[0]] |= 2;
  CTS[pl[1]] |= 2;
  MAP[b] = fl & OPENL ? 5 : 2;
  MAP[b + 15] = fl & OPENR ? 5 : 2;
  const lamp = L === 2 ? (r1 >>> 18) & 7 : (r1 >>> 18) & 15;
  if (fl & PROW) {
    for (let k = 0; k < pl.length; k++) {
      if (L !== 3 && ((r1 >>> (k * 3)) & 7) === 0) continue;
      const m = pl[k];
      MAP[b + m] = lamp === k ? 9 : 1;
      if (lamp === k) {
        addLit(LIT, lb + m - 1, 150);
        addLit(LIT, lb + m + 1, 150);
      }
    }
    if (L === 3) for (let m = 1; m < 5; m++) MAP[b + m] = MAP[b + 15 - m] = 2;
  } else if (L === 3) {
    MAP[b + 5] = MAP[b + 10] = 4;
    // the bays glow
    for (let m = 1; m < 5; m++) {
      addLit(LIT, lb + m, 70 + m * 16);
      addLit(LIT, lb + 15 - m, 70 + m * 16);
    }
  } else if (L === 2 && fl & MID) {
    for (let k = 0; k < 4; k++) if (((r1 >>> (k * 3)) & 7) !== 0) MAP[b + MIDS[k]] = 1;
  } else if (L === 1) {
    MAP[b + 5] = MAP[b + 10] = 3;
  }
  // light through the openings in the outer walls; in the arcade it stays in its bay
  for (let m = 0; m < 8; m++) {
    const v = L === 3 && m > 5 ? OPEN_LIGHT[m] >> 2 : OPEN_LIGHT[m];
    if (fl & OPENL) addLit(LIT, lb + m, v);
    if (fl & OPENR) addLit(LIT, lb + 15 - m, v);
  }
  if (fl & SKY || ((st.rowS[slot] >> 2) & 3) === 2) {
    for (let m = 6; m < 10; m++) {
      CTS[m] |= 4;
      addLit(LIT, lb + m, 150);
    }
    addLit(LIT, lb + 5, 80);
    addLit(LIT, lb + 10, 80);
  }
  for (let m = 0; m < 16; m++) MAP[b + m] |= CTS[m] << 4;
  LIT[lb - 1] = LIT[lb];
  LIT[lb + 16] = LIT[lb + 15];
}

function lightAt(st, wx, wz) {
  const sx = wx - 32768, sz = wz - 32768;
  const i0 = ((sx >> 16) + 9) & 31, i1 = (i0 + 1) & 31;
  const iz = sz >> 16, fx = (sx >> 8) & 255, fz = (sz >> 8) & 255;
  const r0 = ((st.cell + iz) & (NZ - 1)) << 5, r1 = ((st.cell + iz + 1) & (NZ - 1)) << 5;
  const LIT = st.LIT;
  const a = LIT[r0 + i0], b = LIT[r0 + i1], c = LIT[r1 + i0], d = LIT[r1 + i1];
  const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fz) >> 8);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const vert = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  let lay = Math.floor(kv[1] + 0.5);
  lay = lay < 1 ? 1 : lay > 4 ? 4 : lay;
  const drift = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const tilt = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.a8 = Math.floor((vert + 1) * 128);
  st.drift8 = Math.floor(drift * 256);
  st.hor16 = Math.floor((64 - tilt * 44) * 16);
  if (lay - 1 !== st.layout) {
    st.layout = lay - 1;
    for (let s = 0; s < NZ; s++) buildRow(st, s);
  }

  const us = Math.round(dt * 1e6);
  st.c1 = (st.c1 + Math.imul(us, 230)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 89)) >>> 0;
  st.c3 = (st.c3 + Math.imul(us, 139)) >>> 0;
  st.c4 = (st.c4 + Math.imul(us, 53)) >>> 0;
  st.c5 = (st.c5 + Math.imul(us, 13)) >>> 0;
  st.c6 = (st.c6 + Math.imul(us, 29)) >>> 0;
  st.c7 = (st.c7 + Math.imul(us, 91)) >>> 0;
  st.c8 = (st.c8 + Math.imul(us, 59)) >>> 0;
  st.c9 = (st.c9 + Math.imul(us, 56)) >>> 0;
  st.c10 = (st.c10 + Math.imul(us, 33)) >>> 0;
  st.c11 = (st.c11 + Math.imul(us, 81)) >>> 0;
  st.frac += us * SPEED;
  while (st.frac >= 16777216) {
    st.frac -= 16777216;
    st.cell++;
  }
  while (st.gen <= st.cell + 60) genRow(st);
}

export function draw(display, params) {
  if (!params.st || params.st.layout < 0) update(0, null, params);
  const st = params.st;
  const B = st.cell, MAP = st.MAP, LIT = st.LIT;
  const Zr = st.Zr, ZA = st.ZA, ZT = st.ZT, ZL = st.ZL, RC = st.RC;

  // the swing: distance to the subject in octaves about the middle, and the lens that follows it
  const s14 = (SIN[st.c1 >>> 22] * 11 + SIN[st.c2 >>> 22] * 5) >> 4;
  const reach = 192 + ((64 * SIN[st.c11 >>> 22]) >> 14);
  const e = (((((st.a8 * s14) >> 14) * SPAN) >> 8) * reach >> 8) + ((st.a8 * ((CEN * SIN[st.c10 >>> 22]) >> 14)) >> 8);
  const sh = e >> 8;
  let D8 = (D0 * EXP2[e & 255]) >> 16;
  D8 = sh >= 0 ? D8 << sh : D8 >> -sh;
  const f8 = K * D8;
  // the sway: the camera steps aside and turns to keep the subject in the middle
  const sd14 = (SIN[st.c3 >>> 22] * 10 + SIN[st.c4 >>> 22] * 6) >> 4;
  let ox8 = (((st.drift8 * sd14) >> 14) * 320) >> 8;
  const lim = (D8 * 27) >> 6;
  ox8 = ox8 > lim ? lim : ox8 < -lim ? -lim : ox8;
  const dz8 = isqrt(D8 * D8 - ox8 * ox8);
  const sp = ((-ox8 * 16384) / D8) | 0;
  const cp = ((dz8 * 16384) / D8) | 0;
  const zr16 = st.frac >> 8;
  const cx16 = ox8 << 8;
  const cz16 = zr16 - (dz8 << 8);
  // the camera's pitch wanders a little about where Tilt puts the horizon
  const hor16 = st.hor16 + ((224 * ((SIN[st.c7 >>> 22] * 10 + SIN[st.c8 >>> 22] * 6) >> 4)) >> 14);
  const CEIL = CEILS[st.layout];
  // the dusk drifts on two circles, 330 and 77 s
  const Cc = SIN[((st.c5 >>> 22) + 256) & 1023], Sc = SIN[st.c5 >>> 22];
  const Cw = SIN[((st.c9 >>> 22) + 256) & 1023], Sw = SIN[st.c9 >>> 22];
  const FOG = [FOG0[0] + ((48 * Cc - 22 * Sc + 22 * Cw - 14 * Sw) >> 14), FOG0[1] + ((-10 * Cc + 30 * Sc + 16 * Cw + 12 * Sw) >> 14), FOG0[2] + ((-34 * Cc + 18 * Sc - 10 * Cw + 24 * Sw) >> 14)];
  const WL = st.WL, RS = st.rowS, KG = st.KG, SKR = st.SKR, FW = st.FW, BT = st.BT, PR = st.PR;
  // the rays' reach along the hall at the two edges, so a row the pool cannot touch skips it
  const kz0 = ((((f8 * cp) >> 14) - ((-63 * 128 * sp) >> 14)) * 4096 / f8) | 0;
  const kz1 = ((((f8 * cp) >> 14) - ((63 * 128 * sp) >> 14)) * 4096 / f8) | 0;
  const kzlo = kz0 < kz1 ? kz0 : kz1, kzhi = kz0 < kz1 ? kz1 : kz0, dzc = dz8 << 8;
  for (let i = 0; i < 4; i++) {
    WL[i * 4] = LCOL[i][0] + ((30 * Sw) >> 14);
    WL[i * 4 + 1] = LCOL[i][1] + ((-34 * Cw + 14 * Sw) >> 14);
    WL[i * 4 + 2] = LCOL[i][2] + ((40 * Cw - 24 * Sw) >> 14);
  }
  // and the dusk light over everything but the frame turns on both circles at once
  const TT = [(22 * Cc - 10 * Sc + 14 * Cw - 8 * Sw) >> 14, (-6 * Cc + 14 * Sc + 10 * Cw + 12 * Sw) >> 14, (-18 * Cc + 8 * Sc - 12 * Cw + 16 * Sw) >> 14];
  const fogk = 256 + ((110 * SIN[st.c6 >>> 22]) >> 14);
  const fogAt = (t) => {
    const i = ((t >> 10) * fogk) >> 8;
    return FOGT[i > NFOG ? NFOG : i];
  };

  // each row: its depth on the floor or the ceiling, where it meets the undersides, and its colours
  for (let r = 0; r < H; r++) {
    const dy = r * 16 + 8 - hor16;
    let z;
    if (dy > 0) {
      z = ((f8 * EYE) / dy) | 0;
    } else if (dy < 0) {
      z = ((f8 * (CEIL - EYE)) / -dy) | 0;
      for (let k = 0; k < 3; k++) ZA[k * H + r] = ((f8 * (HPART[k] - EYE)) / -dy) | 0;
      ZT[r] = ((f8 * (PTOP - EYE)) / -dy) | 0;
      ZL[r] = ((f8 * (PLOW - EYE)) / -dy) | 0;
    } else {
      z = MAXT;
      for (let k = 0; k < 3; k++) ZA[k * H + r] = INF;
      ZT[r] = INF;
      ZL[r] = INF;
    }
    if (z > MAXT) z = MAXT;
    Zr[r] = z;
    const fa = fogAt(z);
    for (let i = 0; i < 4; i++) KG[r * 4 + i] = ((256 - fa) * (dy > 0 ? FGAIN[i] : CGAIN[i])) >> 8;
    if (dy < 0)
      for (let i = 0; i < 16; i++) {
        const c = i & 3, s = SKYL[i];
        SKR[r * 16 + i] = c === 3 ? 0 : s + (((FOG[c] - s) * (fa >> 1)) >> 8) + TT[c];
      }
    PR[r] = dy > 0 && (((z >> 4) * kzhi) >> 4) >= dzc - 130816 && (((z >> 4) * kzlo) >> 4) < dzc + 131072 ? 1 : 0;
    FW[r] = 256 - fa;
    // how many cells one LED spans here, across and along, and how much pattern survives it
    const hs = ((z << 8) / f8) | 0;
    const ady = dy < 0 ? -dy : dy;
    const vs = ady > 0 ? ((z * 16) / ady) | 0 : INF;
    let s = hs > vs ? hs : vs;
    if (s > 65536) s = 65536;
    let w = ((1024 - s) * 256 / 640) | 0;
    w = w < 0 ? 0 : w > 256 ? 256 : w;
    let wb = ((820 - s) * 256 / 410) | 0;
    wb = wb < 0 ? 0 : wb > 256 ? 256 : wb;
    let wm = ((410 - s) * 256 / 164) | 0;
    wm = wm < 0 ? 0 : wm > 256 ? 256 : wm;
    const o = r * 36;
    for (let i = 0; i < 4; i++)
      for (let c = 0; c < 3; c++) {
        if (dy > 0) {
          const F = FLOORS[i], mid = (F[c] + F[3 + c]) >> 1;
          const a = mid + (((F[c] - mid) * w) >> 8);
          const b2 = mid + (((F[3 + c] - mid) * w) >> 8);
          RC[o + i * 6 + c] = a + (((FOG[c] - a) * fa) >> 8) + TT[c];
          RC[o + i * 6 + 3 + c] = b2 + (((FOG[c] - b2) * fa) >> 8) + TT[c];
        } else {
          const T = CEILT[i], f0 = T[c];
          const bm = f0 + (((T[3 + c] - f0) * wb) >> 8);
          const rb = f0 + (((T[6 + c] - f0) * wm) >> 8);
          RC[o + i * 9 + c] = f0 + (((FOG[c] - f0) * fa) >> 8) + TT[c];
          RC[o + i * 9 + 3 + c] = bm + (((FOG[c] - bm) * fa) >> 8) + TT[c];
          RC[o + i * 9 + 6 + c] = rb + (((FOG[c] - rb) * fa) >> 8) + TT[c];
        }
      }
  }

  const runE = new Int32Array(3), runX = new Int32Array(3), runH = new Int32Array(3), runC = new Int32Array(18);
  for (let col = 0; col < W; col++) {
    const u8 = (2 * col + 1 - W) * 128;
    const rx = ((f8 * sp) >> 14) + ((u8 * cp) >> 14);
    const rz = ((f8 * cp) >> 14) - ((u8 * sp) >> 14);
    const kx = ((rx * 4096) / f8) | 0;
    const kz = ((rz * 4096) / f8) | 0;

    // walk the ray through the cells
    const arx = rx < 0 ? -rx : rx, arz = rz < 0 ? -rz : rz;
    let dX = arx > 0 ? ((f8 * 4096) / arx) | 0 : BIG;
    let dZ = arz > 0 ? ((f8 * 4096) / arz) | 0 : BIG;
    if (dX > BIG) dX = BIG;
    if (dZ > BIG) dZ = BIG;
    const stepX = rx < 0 ? -1 : 1, stepZ = rz < 0 ? -1 : 1;
    let mapX = cx16 >> 16, mapZ = cz16 >> 16;
    const fx12 = (cx16 & 65535) >> 4, fz12 = (cz16 & 65535) >> 4;
    let sideX = ((rx < 0 ? fx12 : 4096 - fx12) * dX) >> 12;
    let sideZ = ((rz < 0 ? fz12 : 4096 - fz12) * dZ) >> 12;
    let hitT = MAXT, kind = 0, face = 0, lamp = 0, prevL = 0, hitS = 0, hitZ = 0;
    let nRun = 0, inRun = false;
    let curL = LIT[(((B + mapZ) & (NZ - 1)) << 5) + mapX + 9];
    for (;;) {
      let t, zf;
      if (sideX < sideZ) {
        t = sideX;
        sideX += dX;
        mapX += stepX;
        zf = false;
      } else {
        t = sideZ;
        sideZ += dZ;
        mapZ += stepZ;
        zf = true;
      }
      if (t >= MAXT) break;
      const mx = mapX + 8;
      if (mx < 0 || mx > 15) {
        if (inRun && nRun < 3) runX[nRun++] = t;
        inRun = false;
        hitT = t;
        kind = 1;
        hitS = RS[(B + mapZ) & (NZ - 1)];
        break;
      }
      const ci = (((B + mapZ) & (NZ - 1)) << 4) + mx;
      const cell = MAP[ci];
      const ty = cell & 7;
      const fc = zf ? (stepZ > 0 ? 1 : 2) : stepX > 0 ? 0 : 2;
      if (ty === 1 || ty === 2) {
        if (inRun && nRun < 3) runX[nRun++] = t;
        inRun = false;
        hitT = t;
        kind = 2;
        face = fc;
        lamp = cell & 8;
        hitZ = (B + mapZ) & (NZ - 1);
        hitS = RS[hitZ];
        prevL = curL;
        break;
      }
      if (ty >= 3) {
        if (!inRun && nRun < 3) {
          inRun = true;
          runE[nRun] = t;
          runH[nRun] = ty - 3;
          const lc = (RS[(B + mapZ) & (NZ - 1)] >> 4) & 3;
          const base = fc === 0 ? FLIT[lc] : fc === 1 ? F_FRONT : F_SHADE;
          const fa = fogAt(t);
          for (let c = 0; c < 3; c++) {
            const v = base[c];
            const x = v + (((FOG[c] - v) * fa) >> 8) + TT[c];
            runC[nRun * 6 + c] = x < 0 ? 0 : x;
            const so = SOFF[c] + ((WL[lc * 4 + c] * curL) >> 9);
            const y = so + (((FOG[c] - so) * fa) >> 8) + TT[c];
            runC[nRun * 6 + 3 + c] = y < 0 ? 0 : y;
          }
        }
      } else if (inRun) {
        if (nRun < 3) runX[nRun++] = t;
        inRun = false;
      }
      curL = LIT[(ci << 1) - mx + 1];
    }
    if (inRun && nRun < 3) runX[nRun++] = MAXT;

    // the colour of what the ray hit, before the warm wash from below
    let w0 = FOG[0], w1 = FOG[1], w2 = FOG[2], wf0 = 0, wf1 = 0, wf2 = 0, g = 0;
    if (kind > 0) g = ((hitT << 8) / f8) | 0;
    if (kind === 2) {
      const lc = (hitS >> 4) & 3, hitP = (hitS & 3) * 3;
      const base = face === 0 ? FLIT[lc] : face === 1 ? F_FRONT : F_SHADE;
      const fa = fogAt(hitT);
      const bw = hitZ * 8 + 3;
      let v0 = base[0] + PALP[hitP] + BT[bw], v1 = base[1] + PALP[hitP + 1] + BT[bw + 1], v2 = base[2] + PALP[hitP + 2] + BT[bw + 2];
      if (lamp) {
        v0 += LAMP[0];
        v1 += LAMP[1];
        v2 += LAMP[2];
      }
      w0 = v0 + (((FOG[0] - v0) * fa) >> 8);
      w1 = v1 + (((FOG[1] - v1) * fa) >> 8);
      w2 = v2 + (((FOG[2] - v2) * fa) >> 8);
      wf0 = (((WL[lc * 4] * (256 - fa)) >> 8) * prevL) >> 8;
      wf1 = (((WL[lc * 4 + 1] * (256 - fa)) >> 8) * prevL) >> 8;
      wf2 = (((WL[lc * 4 + 2] * (256 - fa)) >> 8) * prevL) >> 8;
    }
    // the dusk light over everything but the frame
    w0 += TT[0];
    w1 += TT[1];
    w2 += TT[2];
    w0 = w0 < 0 ? 0 : w0;
    w1 = w1 < 0 ? 0 : w1;
    w2 = w2 < 0 ? 0 : w2;

    // the subject: a flat frame across the aisle at the rig, two posts and a lintel
    let pT = INF, pPost = false, pLin = false, pIn = false;
    if (kz > 0) {
      pT = ((dz8 * 65536) / kz) | 0;
      const xp = ox8 + (((dz8 * kx) / kz) | 0);
      const ax = xp < 0 ? -xp : xp;
      pPost = ax > POST - POSTW && ax < POST + POSTW;
      pLin = ax < POST + POSTW;
      pIn = ax <= POST - POSTW;
    }
    const pfa = fogAt(pT > MAXT ? MAXT : pT) >> 1;
    const fr0 = FRAME[0] + (((FOG[0] - FRAME[0]) * pfa) >> 8);
    const fr1 = FRAME[1] + (((FOG[1] - FRAME[1]) * pfa) >> 8);
    const fr2 = FRAME[2] + (((FOG[2] - FRAME[2]) * pfa) >> 8);

    let litR = -2, litL = 0; // the floor's light is read on even rows and held for the odd row below
    for (let r = 0; r < H; r++) {
      const dy = r * 16 + 8 - hor16;
      const z = Zr[r];
      let R, G, Bc;
      let tint = false;
      if (pLin && (dy > 0 ? pPost && z >= pT : ZT[r] >= pT && (pPost || ZL[r] < pT))) {
        R = fr0;
        G = fr1;
        Bc = fr2;
      } else {
        if (pIn && (dy > 0 ? z >= pT : ZL[r] >= pT)) tint = true;
        let run = -1;
        if (dy <= 0) {
          for (let i = 0; i < nRun; i++) {
            if (z >= runE[i] && ZA[runH[i] * H + r] <= runX[i]) {
              run = i;
              break;
            }
          }
        }
        if (run >= 0) {
          const o = run * 6 + (ZA[runH[run] * H + r] <= runE[run] ? 0 : 3);
          R = runC[o];
          G = runC[o + 1];
          Bc = runC[o + 2];
        } else if (z < hitT) {
          // floor or ceiling
          const z8 = z >> 4;
          const wx = cx16 + ((z8 * kx) >> 4);
          const wz = cz16 + ((z8 * kz) >> 4);
          const zi = ((B + (wz >> 16)) & (NZ - 1)) << 4;
          const sg = RS[zi >> 4], lc = (sg >> 2) & 12;
          const zx = (wx >> 16) + 8;
          let L, k = -1, kg;
          if (dy > 0) {
            const fm = (sg >> FMSH[zx & 31]) & 3;
            if ((r & 1) !== 0 && litR === r - 1) L = litL;
            else {
              L = lightAt(st, wx, wz);
              if (PR[r]) {
                const dx = wx >> 8, dd = (wz - zr16) >> 8;
                if (dx > -512 && dx < 512 && dd > -512 && dd < 512) {
                  L += POOL[(dx * dx + dd * dd) >> 12];
                  if (L > 255) L = 255;
                }
              }
              litL = L;
              litR = r;
            }
            const lay = sg >> 12;
            k = r * 36 + fm * 6 + (((wx ^ (wz & LMB[lay])) & LBIT[lay]) !== 0 ? 0 : 3);
            kg = KG[r * 4 + fm];
          } else {
            // the ceiling takes the light bounced from the floor below each cell; its ribs hide the steps
            const ty = (sg >> CTSH[zx & 31]) & 3;
            let mx = zx;
            mx = mx < 0 ? 0 : mx > 15 ? 15 : mx;
            const ct = MAP[zi + mx] >> 4;
            const fz = wz & 65535;
            const o = r * 36 + ty * 9;
            if ((ct & 2) !== 0 || ((ct & 1) !== 0 && fz < 26214)) k = o + 3;
            else if (fz < 10486 || (wx & 65535) < 10486) k = o + 6;
            else if (!(ct & 4)) k = o;
            L = LIT[(zi << 1) + mx + 1];
            kg = KG[r * 4 + ty];
          }
          if (k >= 0) {
            const Lk = (L * kg) >> 8, fw = FW[r], bi = (zi >> 1) + (dy > 0 ? 0 : 3);
            R = RC[k] + ((WL[lc] * Lk + BT[bi] * fw) >> 8);
            G = RC[k + 1] + ((WL[lc + 1] * Lk + BT[bi + 1] * fw) >> 8);
            Bc = RC[k + 2] + ((WL[lc + 2] * Lk + BT[bi + 2] * fw) >> 8);
          } else {
            // open to the sky
            const s = r * 16 + lc;
            R = SKR[s];
            G = SKR[s + 1];
            Bc = SKR[s + 2];
          }
        } else if (kind === 2) {
          let h = EYE - ((dy * g) >> 8);
          h = h < 0 ? 0 : h > CEIL ? CEIL : h;
          const gw = GW[h >> 4];
          R = w0 + ((wf0 * gw) >> 8);
          G = w1 + ((wf1 * gw) >> 8);
          Bc = w2 + ((wf2 * gw) >> 8);
        } else if (kind === 1) {
          let h = EYE - ((dy * g) >> 8);
          h = h < 0 ? 0 : h > CEIL ? CEIL : h;
          const q = ((h * 25) >> 8) > 128 ? 128 : (h * 25) >> 8;
          const lo = (hitS >> 2) & 12;
          R = SKYL[lo] + (((OUT_HI[0] - SKYL[lo]) * q) >> 7) + TT[0];
          G = SKYL[lo + 1] + (((OUT_HI[1] - SKYL[lo + 1]) * q) >> 7) + TT[1];
          Bc = SKYL[lo + 2] + (((OUT_HI[2] - SKYL[lo + 2]) * q) >> 7) + TT[2];
        } else {
          R = w0;
          G = w1;
          Bc = w2;
        }
        if (tint) {
          R += (TINT[0] - R) >> 2;
          G += (TINT[1] - G) >> 2;
          Bc += (TINT[2] - Bc) >> 2;
        }
      }
      display.setPixel(col, r, R < 0 ? 0 : R > 255 ? 255 : R, G < 0 ? 0 : G > 255 ? 255 : G, Bc < 0 ? 0 : Bc > 255 ? 255 : Bc);
    }
  }
}
