// ===== Patternflow pattern =====
// Title:   Teneral
// Family:  eclosion
// Idea:    On a warm night the cicada nymphs come up out of the ground and climb the nearest tree, split down the back, and a soft white adult with red eyes pulls itself out, pumps its wings full, darkens until only the eyes and the orange wing veins are bright, and flies, leaving its empty amber shell on the bark.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the emergence of periodical cicadas (Magicicada), whose nymphs leave the soil after sunset and moult on the trunks around them by the thousand; original, pattern round 614
// Round:   614
// ===============================
// @matrix 64x128
// @knobs Moon=-1..1, Brood=0..4, Warmth=-1..1, Bark=-1..1
//
// Knob 1: Moon. At -1 a moonless night, where only the faint sky lights the trunk and the white
// new adults stand out of the dark like ghosts; in the middle a half moon through the leaves; at
// 1 a full moon low in the west that rakes across the bark and throws every shell's shadow.
// Knob 2: Brood. How many nymphs are on the way to the tree at once: one at 0, five in the
// middle, nine at 4. More on the way fill the trunk with moulting cicadas and shells.
// Knob 3: Warmth. At -1 a cool night: the nymphs climb slowly and the new adults hang white for
// a long time; at 1 a hot one: they climb fast and high, harden quickly and fly.
// Knob 4: Bark. The tree. At -1 a smooth grey beech, in the middle an oak with deep furrows, at
// 1 an old pine whose bark has broken into plates.
//
// The panel is one trunk from the soil to a person's height, close enough that a cicada is seven
// LEDs wide. Every few seconds a hole opens in the soil and a nymph crawls out, goes to the
// trunk and climbs, pausing, until it finds bark nobody else holds. There it grips and keeps
// still. Its back splits, the white adult rises out of the shell, its wings grow from stubs to
// full length, and over half a minute the body turns black. A while later it flies off. The shell
// stays, and now and then one drops to the ground. Moonlight comes through the canopy in patches
// that drift as the leaves move, and clouds dim it on slow swings. Everything on the bark casts
// a shadow down and to the right.
//
// A frame marks those shadows, lights the bark from a height map made when the Bark knob moves
// (its level and its slope toward the moon), the sky and the soil, and draws the holes, the
// shells and the cicadas from small templates over them, each lit by the light where it sits.
//
// The device twin, teneral.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's in integers and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const PRE = 9000; // ticks the night runs before the panel opens: five minutes
const GY = 118; // the first row of soil
const NB = 40; // cicadas at most
const NS = 96; // shells at most
const NO = 20; // holes kept in the soil
const DC1 = 2214544, DC2 = 1422627; // the clouds' two swings: a turn in 97 and in 151 seconds
const DW1 = 4473924, DW2 = 2759441; // the leaves' sway: a turn in 48 and in 78 seconds

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);
const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const at3c = (T, c, v) => (v < 0 ? T[0][c] + tdiv((T[1][c] - T[0][c]) * (v + 256), 256) : T[1][c] + tdiv((T[2][c] - T[1][c]) * v, 256));

// Moon
const A_AM = [72, 64, 76]; // the sky's light on everything
const A_MO = [0, 700, 1000]; // the moon's, before the clouds
const A_SD = [1, 2, 3]; // how far a shadow falls to the right, LEDs
// Brood: nymphs out at once, by quarter turns of the knob
// Warmth
const A_WF = [140, 256, 420]; // how fast everything goes, of 256
const A_VC = [14, 26, 40]; // how fast a nymph climbs, Q8 LEDs a tick
const A_HI = [30, 56, 80]; // how high above the soil it may go to moult, LEDs
// Bark
const A_BC = [
  [196, 198, 192],
  [108, 94, 82],
  [168, 146, 118],
];

const AMT = [100, 120, 200]; // the sky's light, of 256 a channel
const MOT = [222, 230, 255]; // the moon's
const SKT = [30, 38, 66]; // the sky between the trees
const SOC = [122, 92, 66]; // the soil

// sine, Q14, 1024 steps a turn: Bhaskara I's approximation, in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const p = i * (512 - i);
  const v = Math.floor((65536 * p) / (327680 - p));
  SIN[i] = v;
  SIN[i + 512] = -v;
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
// a 64 by 64 tile of value noise on an 8 by 8 lattice, for the bark and the leaves' light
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
// the soil's grain, and the lenticels and plates' own heights
const SOT = new Uint8Array(W * (H - GY));
for (let i = 0; i < SOT.length; i++) SOT[i] = 56 + (trnd() & 31) + ((trnd() & 1) ? 0 : 18);
const PLH = new Uint8Array(256);
for (let i = 0; i < 256; i++) PLH[i] = trnd() & 63;
const LEN = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) LEN[i] = (trnd() & 63) === 0 ? 1 : 0;

// the trunk's edges at each row, with its foot spreading into the roots
const TL = new Int32Array(GY), TR = new Int32Array(GY);
for (let y = 0; y < GY; y++) {
  const cx = 30 + ((y * 3) >> 7);
  let hw = 21 + ((y * 2) >> 7);
  if (y > 100) hw += ((y - 100) * (y - 100)) / 40 | 0;
  TL[y] = cx - hw < 0 ? 0 : cx - hw;
  TR[y] = cx + hw > W ? W : cx + hw;
}
// the far trunks in the margins
const FAR = new Uint8Array(W);
for (let x = 0; x < W; x++) FAR[x] = (x >= 2 && x <= 5) || (x >= 59 && x <= 61) ? 1 : 0;

// the templates, head up. Nymph and shell: 1 body, 2 its shaded side, 3 its lit side, 4 legs,
// 5 eyes, 6 the line the back splits along. Adult: 7 eyes, 8 head and thorax, 9 abdomen,
// 10 wing, 11 the wing's leading vein.
const NW = 9, NH = 13, AW = 9, AH = 17;
const WR0 = 4; // the first row the wings cover
const TN = new Int8Array(NW * NH), TM = new Int8Array(NW * NH), TA = new Int8Array(AW * AH);
{
  const n = [
    "...111...",
    "..51115..",
    "44.363.44",
    "..33622..",
    "..33622..",
    "4.33622.4",
    ".4331224.",
    "..33122..",
    "4.33122.4",
    ".4.312.4.",
    "...312...",
    "...312...",
    "....1....",
  ];
  // the same nymph with its legs a step on
  const m = [
    "...111...",
    "4.51115.4",
    ".4.363.4.",
    "..33622..",
    "4.33622.4",
    ".4336224.",
    "..33122..",
    "4.33122.4",
    ".4.312.4.",
    "...312...",
    "...312...",
    "...312...",
    "....1....",
  ];
  const a = [
    "..88888..",
    ".7888887.",
    ".7888887.",
    "..88888..",
    ".b88888b.",
    "ba88888ab",
    "bab999bab",
    "bab999bab",
    "bab9c9bab",
    "bab9c9bab",
    "baabcbaab",
    "baabcbaab",
    ".baacaab.",
    ".baacaab.",
    "..ba.ab..",
    "..ba.ab..",
    "...b.b...",
  ];
  const code = (ch) => (ch === "." ? 0 : ch === "a" ? 10 : ch === "b" ? 11 : ch === "c" ? 12 : ch.charCodeAt(0) - 48);
  for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) TN[y * NW + x] = code(n[y][x]);
  for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) TM[y * NW + x] = code(m[y][x]);
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) TA[y * AW + x] = code(a[y][x]);
}
// colours by part: a nymph, a shell, a new adult and a hard one
const PN = [
  [0, 0, 0], [104, 66, 34], [62, 40, 22], [196, 146, 86], [84, 54, 30], [160, 44, 30], [104, 66, 34],
];
const PS = [
  [0, 0, 0], [156, 104, 54], [112, 76, 42], [206, 156, 92], [132, 92, 52], [124, 92, 62], [222, 204, 164],
];
const PT = [[214, 44, 32], [246, 240, 200], [236, 236, 186], [164, 222, 158], [246, 246, 214]];
const PH = [[226, 36, 24], [30, 28, 28], [40, 34, 32], [40, 40, 34], [236, 124, 34]];
// how much of each part of a shell shows: it is empty, so the bark shows through its middle
const SHA = [0, 120, 100, 230, 190, 200, 256];
const SOLID = [256, 256, 256, 256, 256, 256, 256];
// an adult is round: lit on the moon's side, shaded on the other, by column of 256
const RND = [256, 252, 244, 232, 216, 198, 182, 168, 158];

function newState() {
  return {
    init: 0, acc: 0, tc: 0, rs: 1, p1: 0, p2: 0, p3: 0, p4: 0, dly: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, k4g: 99999,
    LV: new Uint8Array(N), // the bark's level
    SL: new Uint8Array(N), // and how squarely it faces the moon
    SM: new Uint8Array(N), // shadows this frame
    LL: new Uint8Array(N), // the moonlight through the leaves at each LED this frame, before the shadows
    FB: new Int32Array(N * 3),
    BS: new Int32Array(NB).fill(-1), // stage, -1 for a free slot
    BX: new Int32Array(NB), BY: new Int32Array(NB), // where: middle column, top row, Q8
    BT: new Int32Array(NB), BD: new Int32Array(NB), // ticks in the stage, and how long it lasts
    BG: new Int32Array(NB), // the row it means to moult at, or the hole it came out of
    BV: new Int32Array(NB), BU: new Int32Array(NB), // a fly's speed, Q8, across and down
    BP: new Int32Array(NB), // ticks left in a pause
    BQ: new Int32Array(NB), // which way it drifts as it climbs
    SX: new Int32Array(NS), SY: new Int32Array(NS), SA: new Int32Array(NS).fill(-1), SF: new Int32Array(NS), SV: new Int32Array(NS),
    OX: new Int32Array(NO), OY: new Int32Array(NO), OA: new Int32Array(NO).fill(-1),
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

// the bark's height at an LED, for this Bark: smooth beech, furrowed oak or plated pine
function barkH(x, y, k4) {
  const nb = NT[((y >> 1) & 63) * 64 + ((x + 17) & 63)];
  let hb = 150 + ((nb - 128) >> 2);
  if (LEN[(y & 63) * 64 + ((x >> 2) & 63)]) hb -= 56;
  const xs = x * 2 + ((NT[((y >> 1) & 63) * 64 + (x & 63)] - 128) >> 5);
  const no = NT[((y >> 2) & 63) * 64 + (xs & 63)];
  const d = no - 128;
  let ho = (d < 0 ? -d : d) * 2 + 20;
  if (ho > 255) ho = 255;
  // pine-like plates: the fissures between them wander, each column of plates has its own
  // height, and the cracks across a column lean
  const xj = x + 72 + ((NT[((y >> 2) & 63) * 64 + ((x + 40) & 63)] - 128) >> 4);
  const cx = (xj / 9) | 0, off = (cx * 37) % 23, ph = 15 + ((cx * 13) % 11), sl = ((cx * 7) % 3) - 1;
  const u = xj % 9, yv = y + off * 3 + 40 + ((u * sl) >> 1);
  const v = yv % ph, cy = (yv / ph) | 0;
  let hp = 110 + PLH[(cx * 31 + cy * 7) & 255];
  if (v > ph - 6) hp += (v - ph + 6) * 14;
  if (u === 0 || (v === 0 && u < 7)) hp = 18;
  else if (u === 1) hp -= 30;
  let wb = 0, wo = 256, wp = 0;
  if (k4 < 0) {
    wb = -k4;
    wo = 256 + k4;
  } else {
    wo = 256 - k4;
    wp = k4;
  }
  return c8((wb * hb + wo * ho + wp * hp) >> 8);
}
function barks(s) {
  const LV = s.LV, SL = s.SL;
  for (let y = 0; y < GY; y++) for (let x = 0; x < W; x++) LV[y * W + x] = barkH(x, y, s.k4);
  for (let y = 0; y < GY; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const hl = LV[x > 0 ? i - 1 : i], hr = LV[x < W - 1 ? i + 1 : i];
      const hu = LV[y > 0 ? i - W : i], hd = LV[y < GY - 1 ? i + W : i];
      SL[i] = c8(140 + (((hl - hr) * 3) >> 1) + ((hu - hd) >> 1));
    }
  for (let i = 0; i < GY * W; i++) LV[i] = 70 + ((LV[i] * 185) >> 8);
}

// is there room to moult here: no shell and no settled cicada this close
function room(s, x, y, me) {
  for (let j = 0; j < NS; j++) {
    if (s.SA[j] < 0 || s.SF[j]) continue;
    const dx = s.SX[j] - x, dy = s.SY[j] - y;
    if (dx > -8 && dx < 8 && dy > -13 && dy < 13) return 0;
  }
  for (let j = 0; j < NB; j++) {
    if (j === me || s.BS[j] < 3 || s.BS[j] > 8) continue;
    const dx = (s.BX[j] >> 8) - x, dy = (s.BY[j] >> 8) - y;
    if (dx > -8 && dx < 8 && dy > -13 && dy < 13) return 0;
  }
  return 1;
}
function shell(s, x, y) {
  let j = -1, old = -1, oa = -1;
  for (let k = 0; k < NS; k++) {
    if (s.SA[k] < 0) {
      j = k;
      break;
    }
    if (s.SA[k] > oa) {
      oa = s.SA[k];
      old = k;
    }
  }
  if (j < 0) j = old;
  s.SX[j] = x;
  s.SY[j] = y;
  s.SA[j] = 0;
  s.SF[j] = 0;
  s.SV[j] = 0;
}
function emerge(s, b) {
  let j = -1, old = -1, oa = -1;
  for (let k = 0; k < NO; k++) {
    if (s.OA[k] < 0) {
      j = k;
      break;
    }
    if (s.OA[k] > oa) {
      oa = s.OA[k];
      old = k;
    }
  }
  if (j < 0) j = old;
  const l = TL[GY - 1] - 4, r = TR[GY - 1] + 4;
  const x = l + rndi(s, r - l);
  const y = GY + 3 + rndi(s, 5);
  s.OX[j] = x;
  s.OY[j] = y;
  s.OA[j] = 0;
  s.BS[b] = 0;
  s.BX[b] = x << 8;
  s.BY[b] = y << 8;
  s.BT[b] = 0;
  s.BD[b] = 36;
  s.BP[b] = 0;
  s.BQ[b] = rndi(s, 3) - 1;
}
const dur = (s, base, spread) => tdiv((base + rndi(s, spread + 1)) * 256, s.wf);

function tick(s) {
  s.tc++;
  const wf = (s.wf = at3(A_WF, s.k3));
  const vc = at3(A_VC, s.k3);
  const hi = at3(A_HI, s.k3);
  s.p1 = (s.p1 + DC1) >>> 0;
  s.p2 = (s.p2 + DC2) >>> 0;
  s.p3 = (s.p3 + DW1) >>> 0;
  s.p4 = (s.p4 + DW2) >>> 0;
  // nymphs come out while fewer than the brood are about
  let act = 0;
  for (let b = 0; b < NB; b++) if (s.BS[b] >= 0 && s.BS[b] <= 2) act++;
  const want = 1 + ((s.k2 * 2) >> 8);
  if (s.dly > 0) s.dly--;
  else if (act < want) {
    for (let b = 0; b < NB; b++)
      if (s.BS[b] < 0) {
        emerge(s, b);
        break;
      }
    s.dly = tdiv((30 + rndi(s, 120)) * 256, wf);
  }
  for (let b = 0; b < NB; b++) {
    const st = s.BS[b];
    if (st < 0) continue;
    s.BT[b]++;
    if (st === 0) {
      // out of the hole
      if (s.BT[b] >= s.BD[b]) {
        s.BS[b] = 1;
        s.BT[b] = 0;
        const x = s.BX[b] >> 8;
        let tx = x;
        if (tx < TL[GY - 1] + 6) tx = TL[GY - 1] + 6;
        if (tx > TR[GY - 1] - 7) tx = TR[GY - 1] - 7;
        s.BG[b] = tx;
      }
    } else if (st === 1) {
      // across the soil to the foot of the trunk
      const tx = s.BG[b] << 8, ty = (GY - 11) << 8;
      const dx = tx - s.BX[b], dy = ty - s.BY[b];
      const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
      const step = 24;
      if (ax <= step && ay <= step) {
        s.BX[b] = tx;
        s.BY[b] = ty;
        s.BS[b] = 2;
        s.BT[b] = 0;
        s.BG[b] = GY - 26 - rndi(s, hi);
      } else if (ax > ay) {
        s.BX[b] += dx > 0 ? step : -step;
        s.BY[b] += tdiv(dy * step, ax);
      } else {
        s.BY[b] += dy > 0 ? step : -step;
        s.BX[b] += tdiv(dx * step, ay);
      }
    } else if (st === 2) {
      // up the bark, pausing now and then, until there is room at its height
      if (s.BP[b] > 0) s.BP[b]--;
      else {
        s.BY[b] -= vc;
        if ((s.tc & 7) === 0) s.BX[b] += s.BQ[b] * 64;
        if (rndi(s, 64) === 0) {
          s.BP[b] = 6 + rndi(s, 24);
          s.BQ[b] = rndi(s, 3) - 1;
        }
        const y = s.BY[b] >> 8;
        const yy = y < 0 ? 0 : y;
        const lo = TL[yy] + 6, hix = TR[yy] - 7;
        if (s.BX[b] < lo << 8) {
          s.BX[b] = lo << 8;
          s.BQ[b] = 1;
        }
        if (s.BX[b] > hix << 8) {
          s.BX[b] = hix << 8;
          s.BQ[b] = -1;
        }
        if (y <= s.BG[b]) {
          if (room(s, s.BX[b] >> 8, y, b)) {
            s.BS[b] = 3;
            s.BT[b] = 0;
            s.BD[b] = dur(s, 60, 60);
          } else {
            s.BG[b] = y - 10;
            s.BQ[b] = rndi(s, 2) ? 1 : -1;
          }
        }
        if (y < -14) s.BS[b] = -1;
      }
    } else if (st >= 3 && st <= 8) {
      if (s.BT[b] >= s.BD[b]) {
        s.BT[b] = 0;
        const n = st + 1;
        s.BS[b] = n;
        if (n === 4) s.BD[b] = dur(s, 90, 30);
        else if (n === 5) {
          s.BD[b] = dur(s, 180, 60);
          shell(s, s.BX[b] >> 8, s.BY[b] >> 8);
        } else if (n === 6) s.BD[b] = dur(s, 420, 120);
        else if (n === 7) s.BD[b] = dur(s, 840, 240);
        else if (n === 8) s.BD[b] = dur(s, 60, 600);
        else if (n === 9) {
          s.BV[b] = (rndi(s, 2) ? 1 : -1) * (40 + rndi(s, 80));
          s.BU[b] = -(20 + rndi(s, 40));
          s.BY[b] -= 6 << 8;
        }
      }
    } else if (st === 9) {
      // away
      s.BX[b] += s.BV[b];
      s.BY[b] += s.BU[b];
      s.BU[b] -= 4;
      const x = s.BX[b] >> 8, y = s.BY[b] >> 8;
      if (y < -16 || x < -10 || x > W + 10) s.BS[b] = -1;
    }
  }
  for (let j = 0; j < NS; j++) {
    if (s.SA[j] < 0) continue;
    s.SA[j]++;
    if (s.SF[j] === 0) {
      if (rndi(s, 4500) === 0) s.SF[j] = 1;
    } else if (s.SF[j] === 1) {
      s.SV[j] += 12;
      s.SY[j] += s.SV[j] >> 8;
      if (s.SY[j] >= GY - 4) {
        s.SY[j] = GY - 4 + rndi(s, 3);
        s.SF[j] = 2;
        s.SA[j] = 0;
      }
    } else if (s.SA[j] > 1800) s.SA[j] = -1;
  }
  for (let j = 0; j < NO; j++) if (s.OA[j] >= 0 && ++s.OA[j] > 9000) s.OA[j] = -1;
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
  if (s.k4 !== s.k4g) {
    s.k4g = s.k4;
    barks(s);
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

// mark a template's shadow: 1 where it falls on the bark or the soil
function shade(s, T, tw, th, x0, y0, rows) {
  const SM = s.SM;
  for (let ty = 0; ty < rows; ty++) {
    const y = y0 + ty;
    if (y < 0 || y >= H) continue;
    for (let tx = 0; tx < tw; tx++) {
      if (!T[ty * tw + tx]) continue;
      const x = x0 + tx;
      if (x < 0 || x >= W) continue;
      SM[y * W + x] = 1;
    }
  }
}
// lay a template over the frame: each part's colour lit by the light where it sits, at that part's alpha of 256
function lay(s, T, tw, th, x0, y0, rows, P, A) {
  const FB = s.FB, LL = s.LL;
  for (let ty = 0; ty < rows; ty++) {
    const y = y0 + ty;
    if (y < 0 || y >= H) continue;
    for (let tx = 0; tx < tw; tx++) {
      const m = T[ty * tw + tx];
      if (!m) continue;
      const x = x0 + tx;
      if (x < 0 || x >= W) continue;
      const i = y * W + x, l = LL[i];
      const c = P[m];
      const r = (c[0] * (s.AR + ((s.MR * l) >> 8))) >> 8;
      const g = (c[1] * (s.AG + ((s.MG * l) >> 8))) >> 8;
      const b = (c[2] * (s.AB + ((s.MB * l) >> 8))) >> 8;
      const o = i * 3, a = A[m];
      if (a >= 256) {
        FB[o] = r;
        FB[o + 1] = g;
        FB[o + 2] = b;
      } else {
        FB[o] += ((r - FB[o]) * a) >> 8;
        FB[o + 1] += ((g - FB[o + 1]) * a) >> 8;
        FB[o + 2] += ((b - FB[o + 2]) * a) >> 8;
      }
    }
  }
}

const PA = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
// an adult's colours, d of 256 of the way from new to hard
function adultP(d) {
  for (let k = 0; k < 5; k++)
    for (let c = 0; c < 3; c++) PA[7 + k][c] = PT[k][c] + (((PH[k][c] - PT[k][c]) * d) >> 8);
  return PA;
}
const PB = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];

// an adult's pose: its top row, the rows out of the shell, the rows its wings reach and how dark it is
function pose(s, b) {
  const st = s.BS[b], y = s.BY[b] >> 8;
  let e = 6, wl = AH - WR0, d = 0, rows = AH;
  if (st === 5) {
    e = tdiv(s.BT[b] * 6, s.BD[b]);
    wl = 0;
    rows = 7 + e;
  } else if (st === 6) wl = tdiv(s.BT[b] * (AH - WR0), s.BD[b]);
  else if (st === 7) {
    // it stays pale a long while, then darkens quickly
    const t = tdiv(s.BT[b] * 256, s.BD[b]);
    d = (t * t) >> 8;
  } else d = 256;
  s.pay = st === 9 ? y : y - e;
  s.prw = rows;
  s.pwr = WR0 + wl;
  s.pd = d;
}
// an adult: head, eyes and thorax solid, the abdomen solid, and where the wings reach the vein
// solid and the membrane over the rest at alpha wa
function adult(s, x, ay, rows, wr, P, wa) {
  const FB = s.FB, LL = s.LL;
  for (let ty = 0; ty < rows; ty++) {
    const yy = ay + ty;
    if (yy < 0 || yy >= H) continue;
    const wing = ty >= WR0 && ty < wr;
    for (let tx = 0; tx < AW; tx++) {
      let m = TA[ty * AW + tx];
      // where the two wings meet over the back; with no wings there it is the abdomen
      const seam = m === 12;
      if (seam) m = 9;
      if (!m || (m >= 10 && !wing)) continue;
      const xx = x - 4 + tx;
      if (xx < 0 || xx >= W) continue;
      const i = yy * W + xx, o = i * 3, l = LL[i];
      const fr = s.AR + ((s.MR * l) >> 8), fg = s.AG + ((s.MG * l) >> 8), fb = s.AB + ((s.MB * l) >> 8);
      if (m !== 10) {
        FB[o] = (P[m][0] * fr) >> 8;
        FB[o + 1] = (P[m][1] * fg) >> 8;
        FB[o + 2] = (P[m][2] * fb) >> 8;
      }
      if (wing && (m === 9 || m === 10)) {
        FB[o] += ((((P[10][0] * fr) >> 8) - FB[o]) * wa) >> 8;
        FB[o + 1] += ((((P[10][1] * fg) >> 8) - FB[o + 1]) * wa) >> 8;
        FB[o + 2] += ((((P[10][2] * fb) >> 8) - FB[o + 2]) * wa) >> 8;
      }
      const k = seam && wing ? (RND[tx] * 110) >> 8 : RND[tx];
      FB[o] = (FB[o] * k) >> 8;
      FB[o + 1] = (FB[o + 1] * k) >> 8;
      FB[o + 2] = (FB[o + 2] * k) >> 8;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const FB = s.FB, SM = s.SM, LL = s.LL, LV = s.LV, SL = s.SL;
  // the light this frame
  const cl = 176 + ((SIN[s.p1 >>> 22] * 48) >> 14) + ((SIN[s.p2 >>> 22] * 32) >> 14);
  const am = at3(A_AM, s.k1);
  const mo = (at3(A_MO, s.k1) * cl) >> 8;
  s.AR = (AMT[0] * am) >> 8;
  s.AG = (AMT[1] * am) >> 8;
  s.AB = (AMT[2] * am) >> 8;
  s.MR = (MOT[0] * mo) >> 8;
  s.MG = (MOT[1] * mo) >> 8;
  s.MB = (MOT[2] * mo) >> 8;
  const bcr = at3c(A_BC, 0, s.k4), bcg = at3c(A_BC, 1, s.k4), bcb = at3c(A_BC, 2, s.k4);
  const sd = at3(A_SD, s.k1);
  // the leaves' light drifts with their sway
  const ox1 = (s.tc >> 4) + ((SIN[s.p3 >>> 22] * 6) >> 14);
  const oy1 = (s.tc >> 6) + ((SIN[s.p4 >>> 22] * 4) >> 14);
  const ox2 = 40 - (s.tc >> 5) + ((SIN[s.p4 >>> 22] * 10) >> 14);
  const oy2 = (s.tc >> 7) + ((SIN[s.p3 >>> 22] * 6) >> 14);
  // shadows
  SM.fill(0);
  for (let j = 0; j < NS; j++) if (s.SA[j] >= 0 && s.SF[j] !== 1) shade(s, TN, NW, NH, s.SX[j] - 4 + sd, s.SY[j] + 1, NH);
  for (let b = 0; b < NB; b++) {
    const st = s.BS[b];
    if (st < 1 || st > 8) continue;
    const x = s.BX[b] >> 8, y = s.BY[b] >> 8;
    if (st <= 4) shade(s, TN, NW, NH, x - 4 + sd, y + 1, NH);
    else {
      pose(s, b);
      shade(s, TA, AW, AH, x - 4 + sd, s.pay + 1, s.prw);
    }
  }
  // the bark, the sky and the soil
  for (let y = 0; y < H; y++) {
    const l0 = y < GY ? TL[y] : 0, r0 = y < GY ? TR[y] : 0;
    const ry1 = (((y + oy1) >> 1) & 63) * 64, ry2 = ((((y + oy2) >> 2) + 32) & 63) * 64;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, o = i * 3;
      const n = NT[ry1 + (((x + ox1) >> 1) & 63)] + NT[ry2 + ((((x + ox2) >> 2) + 16) & 63)];
      const dap = 90 + ((c8((n - 196) * 2) * 166) >> 8);
      LL[i] = dap;
      if (y >= GY) {
        const l = SM[i] ? 0 : (dap * 150) >> 8;
        const a = SOT[(y - GY) * W + x];
        FB[o] = (((a * SOC[0]) >> 8) * (s.AR + ((s.MR * l) >> 8))) >> 8;
        FB[o + 1] = (((a * SOC[1]) >> 8) * (s.AG + ((s.MG * l) >> 8))) >> 8;
        FB[o + 2] = (((a * SOC[2]) >> 8) * (s.AB + ((s.MB * l) >> 8))) >> 8;
      } else if (x >= l0 && x < r0) {
        const l = SM[i] ? 0 : (dap * SL[i]) >> 8;
        const v = LV[i];
        FB[o] = (((v * bcr) >> 8) * (s.AR + ((s.MR * l) >> 8))) >> 8;
        FB[o + 1] = (((v * bcg) >> 8) * (s.AG + ((s.MG * l) >> 8))) >> 8;
        FB[o + 2] = (((v * bcb) >> 8) * (s.AB + ((s.MB * l) >> 8))) >> 8;
      } else {
        const f = (256 - y) * (FAR[x] ? 90 : 256);
        const k = am + (mo >> 2);
        FB[o] = (((SKT[0] * k) >> 8) * f) >> 16;
        FB[o + 1] = (((SKT[1] * k) >> 8) * f) >> 16;
        FB[o + 2] = (((SKT[2] * k) >> 8) * f) >> 16;
      }
    }
  }
  // the holes
  for (let j = 0; j < NO; j++) {
    if (s.OA[j] < 0) continue;
    const hx = s.OX[j], hy = s.OY[j];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const x = hx + dx, y = hy + dy;
        if (x < 0 || x >= W || y < GY || y >= H) continue;
        const o = (y * W + x) * 3;
        const ex = dx < 0 ? -dx : dx;
        if (dy === -1) {
          if (ex < 2) {
            FB[o] += FB[o] >> 1;
            FB[o + 1] += FB[o + 1] >> 1;
            FB[o + 2] += FB[o + 2] >> 1;
          }
        } else if (ex < 2 || dy === 0) {
          FB[o] >>= 3;
          FB[o + 1] >>= 3;
          FB[o + 2] >>= 3;
        }
      }
  }
  // the shells, then the cicadas
  for (let j = 0; j < NS; j++) if (s.SA[j] >= 0) lay(s, TN, NW, NH, s.SX[j] - 4, s.SY[j], NH, PS, SHA);
  for (let b = 0; b < NB; b++) {
    const st = s.BS[b];
    if (st < 0) continue;
    const x = s.BX[b] >> 8, y = s.BY[b] >> 8;
    if (st === 0) {
      const r = 1 + tdiv(s.BT[b] * (NH - 1), s.BD[b]);
      lay(s, TN, NW, NH, x - 4, y - r + 1, r, PN, SOLID);
    } else if (st <= 2) lay(s, (s.BT[b] >> 3) & 1 && s.BP[b] === 0 ? TM : TN, NW, NH, x - 4, y, NH, PN, SOLID);
    else if (st === 3) lay(s, TN, NW, NH, x - 4, y, NH, PN, SOLID);
    else if (st === 4) {
      // the back splits: the line pales from the top down
      const t = tdiv(s.BT[b] * 256, s.BD[b]);
      for (let k = 0; k < 7; k++) for (let c = 0; c < 3; c++) PB[k][c] = PN[k][c];
      for (let c = 0; c < 3; c++) PB[6][c] = PN[6][c] + (((PT[1][c] - PN[6][c]) * t) >> 8);
      lay(s, TN, NW, NH, x - 4, y, NH, PB, SOLID);
    } else {
      pose(s, b);
      adult(s, x, s.pay, s.prw, s.pwr, adultP(s.pd), 230 - ((s.pd * 150) >> 8));
      if (st === 9) {
        // a blur of wings to each side
        for (let ty = 3; ty < 12; ty++) {
          const yy = s.pay + ty;
          if (yy < 0 || yy >= H) continue;
          for (let k = 5; k <= 8; k++)
            for (let sg = -1; sg <= 1; sg += 2) {
              const xx = x + sg * k;
              if (xx < 0 || xx >= W) continue;
              const o = (yy * W + xx) * 3;
              FB[o] += (70 - FB[o]) >> 2;
              FB[o + 1] += (66 - FB[o + 1]) >> 2;
              FB[o + 2] += (60 - FB[o + 2]) >> 2;
            }
        }
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, c8(FB[o]), c8(FB[o + 1]), c8(FB[o + 2]));
    }
}
