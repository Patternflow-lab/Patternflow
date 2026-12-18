// ===== Patternflow pattern =====
// Title:   Honey Arc
// Family:  broodcomb
// Idea:    The queen lays in the middle of one comb, foragers put nectar and pollen into whatever cells they find free, and nurses feed every larva from the cells around it, so out of all that scattering the comb sorts itself into a slab of brood ringed by a band of pollen under an arc of capped honey, and it keeps redrawing those bands as brood hatches and cells empty and fill again.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: self-organised pattern on honey bee combs (Scott Camazine, 1991); original, pattern round 603
// Round:   603
// ===============================
// @matrix 64x128
// @knobs Nectar=-1..1, Bees=0..4, Queen=-1..1, Meadow=-1..1
//
// Knob 1: Nectar. How much is in flower outside. At -1 a dearth: foragers come home seldom, the bees eat into the honey arc until it is a thin rim under the top bar and the comb is brood and bare cells; at the opening a steady flow; at 1 a strong flow, foragers stream in from the entrance, fresh nectar glints in cells all over the comb and new white cappings spread down until the brood is pressed into a patch.
// Knob 2: Bees. How many house bees crawl over the comb besides the queen, her six attendants and the foragers coming and going: four at 0, twelve at the opening and thirty-two at 4, when they hide much of the brood. Bees added walk in from the entrance and bees taken away walk out.
// Knob 3: Queen. How well the queen lays. At -1 a failing queen: she wanders, lays here and there and many larvae are thrown out, so the brood is a scatter of caps among bare cells; at 1 a young queen lays cell after cell beside the brood she has, and the brood is one solid slab of caps that hatches in sweeps.
// Knob 4: Meadow. What the foragers find. At -1 one crop: little pollen, all one yellow; at the opening four kinds; at 1 a meadow in bloom, more pollen in eight colours, so the band round the brood is a mosaic of orange, rust, olive, cream and purple-grey.
//
// The comb. 264 cells in 24 rows hang from the top bar of an observation hive with a window behind
// it, so nectar glows amber with the daylight through it and new wax lets a little light into the
// empty cells, while pollen and the caps of honey and brood stand opaque in front. Each cell is
// empty, nectar ripening, capped honey, packed pollen, an egg, a larva or capped brood. A brood cell
// runs three days as an egg, six as a larva and twelve under its buff cap, a day being eight seconds,
// and then a young grey bee chews out, an old bee leaves for the field and the cell is cleaned for
// the queen. Every hatching darkens the wax a little, so old brood comb turns brown. Nobody plans
// the bands: the queen keeps to an oval nest low in the middle, a nurse takes food from the cells
// round her larva, and the colony eats its honey from the edge nearest the brood, so stores near
// brood are eaten and stores far from it, above and down the sides, stay and are capped.
//
// The device twin, honey-arc.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's approximation and the random generators are xorshift.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 3600; // a minute before the first frame
const TOP = 5, BOT = 123; // the top bar ends and the bottom bar starts
const NR = 24, NCOL = 11, NCELL = NR * NCOL;
const ENX0 = 6, ENX1 = 22; // the entrance slot in the bottom bar
const EMPTY = 0, NECTAR = 1, HONEY = 2, POLLEN = 3, EGG = 4, LARVA = 5, BROOD = 6, HATCH = 7;
const DAY = 480;
const EGG_T = 3 * DAY, LARVA_T = 6 * DAY, BROOD_T = 12 * DAY, HATCH_T = 300, CLEAN_T = 400;
const FULL = 1000, RIPE = 1500, PFULL = 1000;
const NB = 89; // bees: the queen, six attendants, sixteen foragers, sixty-six house bees
const Q0 = 0, AT0 = 1, FO0 = 7, HO0 = 23;
const HOUSE = [4, 8, 12, 20, 32];
// bee states
const WALK = 0, PAUSE = 1, DIP = 2, ENTER = 3, LEAVE = 4, SEEK = 5, LAY = 6, REST = 7, FOLLOW = 8;

// Pollen: orange, yellow, rust, olive, cream, purple-grey, red-orange, buff.
const POLC = [
  [236, 128, 24], [240, 196, 36], [168, 70, 28], [128, 140, 52],
  [226, 212, 160], [118, 104, 150], [226, 84, 30], [204, 160, 92],
];

// a sine of 4096 steps a turn, Q14, by Bhaskara's rational form
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

function hash(i) {
  let h = Math.imul(i + 7919, 2654435761) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

// ---- the comb, laid out once ----

const CX = new Int32Array(NCELL), CY = new Int32Array(NCELL), ROW = new Int32Array(NCELL), SIDE = new Int32Array(NCELL);
const NBR = new Int32Array(NCELL * 6);
for (let r = 0; r < NR; r++)
  for (let c = 0; c < NCOL; c++) {
    const i = r * NCOL + c;
    CY[i] = 7 + 5 * r;
    CX[i] = (r & 1) ? 6 * c : 3 + 6 * c;
    ROW[i] = r;
    SIDE[i] = (CX[i] < 32 ? 32 - CX[i] : CX[i] - 32) >> 1; // nectar is stored down the sides too
  }
function cellAt(r, c) {
  return r < 0 || r >= NR || c < 0 || c >= NCOL ? -1 : r * NCOL + c;
}
for (let r = 0; r < NR; r++)
  for (let c = 0; c < NCOL; c++) {
    const i = r * NCOL + c;
    const o = (r & 1) ? -1 : 0; // the column offset of the rows above and below
    NBR[i * 6] = cellAt(r, c - 1);
    NBR[i * 6 + 1] = cellAt(r, c + 1);
    NBR[i * 6 + 2] = cellAt(r - 1, c + o);
    NBR[i * 6 + 3] = cellAt(r - 1, c + o + 1);
    NBR[i * 6 + 4] = cellAt(r + 1, c + o);
    NBR[i * 6 + 5] = cellAt(r + 1, c + o + 1);
  }
// For each LED: its cell (or -1 on the bars), where in the cell it lies, and how far from the wall.
const CID = new Int32Array(W * H), LX = new Int32Array(W * H), LY = new Int32Array(W * H), WD = new Int32Array(W * H);
const HS = new Int32Array(W * H); // a fixed speckle
const WOOD = new Int32Array(10 * W * 3); // the two bars, five rows each
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const p = y * W + x;
    HS[p] = hash(p) & 255;
    if (y < TOP || y >= BOT) {
      CID[p] = -1;
      // pine, the grain along the bar, a groove where it meets the comb
      let k = 200 + ((sinQ(x * 700 + ((sinQ(x * 260 + y * 9000) * 3) >> 4)) * 40) >> 14) + ((HS[p] * 20) >> 8);
      if (y === TOP - 1 || y === BOT) k = (k * 150) >> 8;
      let r = (172 * k) >> 8, g = (124 * k) >> 8, b = (72 * k) >> 8;
      if (y > BOT + 1 && y < H - 1 && x >= ENX0 && x <= ENX1) {
        r = 10;
        g = 7;
        b = 4;
      }
      const o = ((y < TOP ? y : y - BOT + TOP) * W + x) * 3;
      WOOD[o] = r;
      WOOD[o + 1] = g;
      WOOD[o + 2] = b;
      continue;
    }
    const r0 = Math.floor((y - 7) / 5);
    let best = -1, d1 = 1 << 30, d2 = 1 << 30;
    for (let r = r0 - 1; r <= r0 + 2; r++)
      for (let c = 0; c < NCOL; c++) {
        const i = cellAt(r, c);
        if (i < 0) continue;
        const dx = x - CX[i], dy = y - CY[i];
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          best = i;
        } else if (d < d2) d2 = d;
      }
    CID[p] = best;
    LX[p] = x - CX[best];
    LY[p] = y - CY[best];
    const w = d2 - d1;
    WD[p] = w > 31 ? 31 : w;
  }

// ---- the colony ----

function newState() {
  return {
    init: 0, acc: 0, t: 0, rs: 1, rw: 1,
    K: new Int32Array(NCELL), A: new Int32Array(NCELL), R: new Int32Array(NCELL),
    P: new Int32Array(NCELL), D: new Int32Array(NCELL),
    bon: new Int32Array(NB), bx: new Int32Array(NB), by: new Int32Array(NB), bh: new Int32Array(NB),
    bst: new Int32Array(NB), btm: new Int32Array(NB), btg: new Int32Array(NB), bld: new Int32Array(NB),
    bag: new Int32Array(NB),
    nv: 0, nk: 2, qv: 0, mv: 0,
    c1: 0, c2: 0, sun: 256, sunT: 256, sunN: 600,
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
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);
// the weather's own generator, so the knobs never change the sky
function rndw(s) {
  let x = s.rw;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rw = x >>> 0;
  return s.rw;
}
const rndwi = (s, n) => (((rndw(s) >>> 16) * n) >>> 16);

function broodAround(s, i) {
  let n = 0;
  for (let j = 0; j < 6; j++) {
    const q = NBR[i * 6 + j];
    if (q >= 0 && s.K[q] >= EGG) n++;
  }
  return n;
}
// a cell two steps away at most
function near(s, i) {
  let j = NBR[i * 6 + rndi(s, 6)];
  if (j < 0) return -1;
  if (rnd(s) & 1) {
    const q = NBR[j * 6 + rndi(s, 6)];
    if (q >= 0) j = q;
  }
  return j;
}
// the cell under a point, Q8 LEDs
function cellUnder(x, y) {
  const lx = x >> 8, ly = y >> 8;
  if (lx < 0 || lx >= W || ly < TOP || ly >= BOT) return -1;
  return CID[ly * W + lx];
}

function layout(s) {
  for (let i = 0; i < NCELL; i++) {
    const ex = ((CX[i] - 32) * 256) / 21 | 0, ey = ((CY[i] - 84) * 256) / 34 | 0;
    const e = ((ex * ex + ey * ey) >> 8) + ((sinQ(CX[i] * 1300 + CY[i] * 700) * 20) >> 14);
    const u = rndi(s, 256);
    let k = EMPTY, a = 0;
    const nc = 1 + (((s.mv + 256) * 7) >> 9);
    s.P[i] = rndi(s, nc > 8 ? 8 : nc);
    if (CY[i] < 20 + ((s.nv * 14) >> 8) || (e > 420 - (s.nv >> 1) && CY[i] < 84)) {
      k = u < 200 ? HONEY : u < 236 ? NECTAR : EMPTY;
      a = k === NECTAR ? 300 + rndi(s, 700) : rndi(s, 3000);
    } else if (e > 256 - ((s.mv + 256) >> 4)) {
      k = u < 140 ? POLLEN : u < 180 ? NECTAR : EMPTY;
      a = k === POLLEN ? 300 + rndi(s, 700) : k === NECTAR ? 200 + rndi(s, 600) : 0;
    } else if (u < 230 + (s.qv < 0 ? s.qv >> 1 : 0)) {
      const g = rndi(s, EGG_T + LARVA_T + BROOD_T);
      if (g < EGG_T) {
        k = EGG;
        a = g;
      } else if (g < EGG_T + LARVA_T) {
        k = LARVA;
        a = g - EGG_T;
      } else {
        k = BROOD;
        a = g - EGG_T - LARVA_T;
      }
      s.D[i] = 60 + rndi(s, 100);
    }
    s.K[i] = k;
    s.A[i] = a;
    s.R[i] = k === HONEY || k === BROOD ? 255 : k === NECTAR ? rndi(s, RIPE) : 0;
  }
}

// ---- bees ----

function place(s, b, x, y, h, st, tm) {
  s.bon[b] = 1;
  s.bx[b] = x;
  s.by[b] = y;
  s.bh[b] = h & 65535;
  s.bst[b] = st;
  s.btm[b] = tm;
  s.btg[b] = -1;
  s.bld[b] = 0;
  s.bag[b] = 1000;
}
const ENTX = 14 << 8, ENTY = 125 << 8;

// turn toward a point, STEP a tick at most; returns the squared distance in LEDs
function steer(s, b, tx, ty, step) {
  const dx = (tx - s.bx[b]) >> 4, dy = (ty - s.by[b]) >> 4;
  const hx = cosQ(s.bh[b]), hy = sinQ(s.bh[b]);
  const cr = hx * dy - hy * dx;
  if (cr > 0) s.bh[b] = (s.bh[b] + step) & 65535;
  else if (cr < 0) s.bh[b] = (s.bh[b] - step) & 65535;
  if (hx * dx + hy * dy < 0) s.bh[b] = (s.bh[b] + (cr >= 0 ? step : -step)) & 65535;
  return ((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4));
}
function forward(s, b, v) {
  s.bx[b] += (cosQ(s.bh[b]) * v) >> 14;
  s.by[b] += (sinQ(s.bh[b]) * v) >> 14;
}
// keep a walking bee on the comb
function fence(s, b) {
  const x = s.bx[b], y = s.by[b];
  if (x < 4 << 8) steer(s, b, 32 << 8, y, 900);
  else if (x > 59 << 8) steer(s, b, 32 << 8, y, 900);
  if (y < 11 << 8) steer(s, b, x, 64 << 8, 900);
  else if (y > 117 << 8) steer(s, b, x, 64 << 8, 900);
}

function pickNectar(s) {
  // a cell already begun first, then a free one
  for (let t = 0; t < 6; t++) {
    const i = rndi(s, NCELL);
    if (s.K[i] === NECTAR && s.A[i] < FULL && rndi(s, 30) + 6 + SIDE[i] >= ROW[i]) return i;
  }
  for (let t = 0; t < 10; t++) {
    const i = rndi(s, NCELL);
    const k = s.K[i];
    if (!((k === EMPTY && s.A[i] === 0) || (k === NECTAR && s.A[i] < FULL))) continue;
    if (rndi(s, 30) + 6 + SIDE[i] < ROW[i]) continue;
    // nectar is kept off the brood
    if (broodAround(s, i) > 0 && rndi(s, 4) !== 0) continue;
    return i;
  }
  return -1;
}
function pickPollen(s, c) {
  for (let t = 0; t < 10; t++) {
    const i = rndi(s, NCELL);
    const k = s.K[i];
    if (!((k === EMPTY && s.A[i] === 0) || (k === POLLEN && s.P[i] === c && s.A[i] < PFULL))) continue;
    // pollen goes round the edge of the brood, not into it
    const nb = broodAround(s, i);
    if (nb === 0 && rndi(s, 6) !== 0) continue;
    if (nb >= 3 && rndi(s, 4) !== 0) continue;
    return i;
  }
  return -1;
}

function forager(s, pollen) {
  let b = -1;
  for (let j = FO0; j < HO0; j++)
    if (!s.bon[j]) {
      b = j;
      break;
    }
  if (b < 0) return;
  let c = 0;
  if (pollen) {
    const nc = 1 + (((s.mv + 256) * 7) >> 9);
    c = rndi(s, nc > 8 ? 8 : nc);
  }
  const i = pollen ? pickPollen(s, c) : pickNectar(s);
  if (i < 0) return;
  place(s, b, ENTX + ((rndi(s, 13) - 6) << 8), ENTY, 49152 + rndi(s, 4096) - 2048, ENTER, 0);
  s.btg[b] = i;
  s.bld[b] = pollen ? 2 + c : 1;
}

function houseTarget(s) {
  return HOUSE[s.nk];
}

// The queen looks over the cells two steps round her for a clean empty one. A good queen takes
// the one with the most brood beside it, so her brood grows as one slab; a failing one takes
// whichever she comes to first, further afield.
function queenSeek(s) {
  const b = Q0;
  let i = cellUnder(s.bx[b], s.by[b]);
  if (i < 0) i = 13 * NCOL + 5;
  const strong = s.qv + 256; // 0..512
  let best = -1, bs = -1;
  for (let a = 0; a < 6; a++) {
    const j = NBR[i * 6 + a];
    if (j < 0) continue;
    for (let c = -1; c < 6; c++) {
      const q = c < 0 ? j : NBR[j * 6 + c];
      if (q < 0 || s.K[q] !== EMPTY || s.A[q] !== 0) continue;
      const sc = ((broodAround(s, q) * strong) >> 6) + (c < 0 ? 12 : 0) + rndi(s, 16);
      if (sc > bs) {
        bs = sc;
        best = q;
      }
    }
  }
  return best;
}

function tickBees(s) {
  // the queen
  {
    const b = Q0;
    s.btm[b]--;
    const st = s.bst[b];
    if (st === WALK) {
      s.bh[b] = (s.bh[b] + ((rndi(s, 256) - 128) * 3)) & 65535;
      // she keeps to the brood nest, an oval in the lower middle of the comb
      const dx = s.bx[b] - (32 << 8), dy = s.by[b] - (84 << 8);
      if ((dx >> 8) * (dx >> 8) * 5 + (dy >> 8) * (dy >> 8) * 2 > 1800) steer(s, b, 32 << 8, 84 << 8, 500);
      fence(s, b);
      forward(s, b, 18);
      if (s.btm[b] <= 0) {
        const j = queenSeek(s);
        if (j >= 0) {
          s.bst[b] = SEEK;
          s.btg[b] = j;
          s.btm[b] = 400;
        } else {
          s.btm[b] = 16 + rndi(s, 30);
        }
      }
    } else if (st === SEEK) {
      const j = s.btg[b];
      const d = steer(s, b, CX[j] << 8, CY[j] << 8, 900);
      forward(s, b, d > 2 ? 40 : 14);
      if (d < 3) {
        s.bst[b] = LAY;
        s.btm[b] = 16;
      } else if (s.btm[b] <= 0 || s.K[j] !== EMPTY) {
        s.bst[b] = WALK;
        s.btm[b] = 30;
      }
    } else if (st === LAY) {
      if (s.btm[b] <= 0) {
        const j = s.btg[b];
        if (s.K[j] === EMPTY && s.A[j] === 0) {
          s.K[j] = EGG;
          s.A[j] = 0;
        }
        const qv = s.qv;
        if (rndi(s, 512) < 60 - (qv >> 3)) {
          s.bst[b] = REST;
          s.btm[b] = 120 + rndi(s, 200);
        } else {
          s.bst[b] = WALK;
          s.btm[b] = 2 + rndi(s, 40 - ((qv * 36) >> 8));
        }
      }
    } else if (st === REST) {
      if (s.btm[b] <= 0) {
        s.bst[b] = WALK;
        s.btm[b] = 30 + rndi(s, 90);
      }
    }
  }
  // her attendants
  const qx = s.bx[Q0], qy = s.by[Q0];
  const still = s.bst[Q0] === REST || s.bst[Q0] === LAY;
  for (let k = 0; k < 6; k++) {
    const b = AT0 + k;
    const ang = (s.bh[Q0] + 5461 + k * 10923) & 65535;
    const rr = still ? 10 : 13;
    const tx = qx + ((cosQ(ang) * rr) >> 6), ty = qy + ((sinQ(ang) * rr) >> 6);
    const d = steer(s, b, tx, ty, 800);
    if (d > 2) forward(s, b, d > 30 ? 30 : 16);
    else steer(s, b, qx, qy, 1200);
  }
  // foragers
  for (let b = FO0; b < HO0; b++) {
    if (!s.bon[b]) continue;
    const st = s.bst[b];
    if (st === ENTER) {
      const j = s.btg[b];
      const d = steer(s, b, CX[j] << 8, CY[j] << 8, 900);
      forward(s, b, 58);
      if (d < 5) {
        s.bst[b] = DIP;
        s.btm[b] = 80 + rndi(s, 60);
      }
    } else if (st === DIP) {
      if (--s.btm[b] <= 0) {
        const j = s.btg[b];
        const ld = s.bld[b];
        if (ld === 1) {
          if (s.K[j] === EMPTY && s.A[j] === 0) {
            s.K[j] = NECTAR;
            s.A[j] = 0;
            s.R[j] = 0;
          }
          if (s.K[j] === NECTAR) {
            s.A[j] += 200;
            if (s.A[j] > FULL) s.A[j] = FULL;
          }
        } else if (ld >= 2) {
          const c = ld - 2;
          if (s.K[j] === EMPTY && s.A[j] === 0) {
            s.K[j] = POLLEN;
            s.A[j] = 0;
            s.P[j] = c;
          }
          if (s.K[j] === POLLEN) {
            s.A[j] += 300;
            if (s.A[j] > PFULL) s.A[j] = PFULL;
          }
        }
        s.bld[b] = 0;
        s.bst[b] = LEAVE;
        s.bh[b] = (s.bh[b] + 32768) & 65535;
      }
    } else if (st === LEAVE) {
      const d = steer(s, b, ENTX, ENTY + (3 << 8), 900);
      forward(s, b, 64);
      if (d < 6) s.bon[b] = 0;
    }
  }
  // house bees
  const want = houseTarget(s);
  let have = 0;
  for (let b = HO0; b < NB; b++) if (s.bon[b] && s.bst[b] !== LEAVE) have++;
  if (have < want && (s.t & 15) === 0) {
    for (let b = HO0; b < NB; b++)
      if (!s.bon[b]) {
        place(s, b, ENTX + ((rndi(s, 13) - 6) << 8), ENTY, 49152 + rndi(s, 8192) - 4096, ENTER, 120 + rndi(s, 200));
        break;
      }
  } else if (have > want) {
    for (let b = NB - 1; b >= HO0; b--)
      if (s.bon[b] && s.bst[b] !== LEAVE) {
        s.bst[b] = LEAVE;
        break;
      }
  }
  for (let b = HO0; b < NB; b++) {
    if (!s.bon[b]) continue;
    if (s.bag[b] < 1000) s.bag[b]++;
    const st = s.bst[b];
    if (st === LEAVE) {
      const d = steer(s, b, ENTX, ENTY + (3 << 8), 900);
      forward(s, b, 34);
      if (d < 6) s.bon[b] = 0;
      continue;
    }
    if (st === ENTER) {
      fence(s, b);
      forward(s, b, 30);
      if (--s.btm[b] <= 0) {
        s.bst[b] = WALK;
        s.btm[b] = 60;
      }
      continue;
    }
    if (st === WALK) {
      // each wanders toward a cell of its own, and picks another when it gets there
      let g = s.btg[b];
      if (g < 0 || steer(s, b, CX[g] << 8, CY[g] << 8, 160) < 9) {
        g = rndi(s, NCELL);
        s.btg[b] = g;
      }
      s.bh[b] = (s.bh[b] + ((rndi(s, 256) - 128) * 4)) & 65535;
      fence(s, b);
      forward(s, b, 26);
    } else if (st === PAUSE) {
      if ((s.t & 7) === 0) s.bh[b] = (s.bh[b] + ((rndi(s, 256) - 128) * 4)) & 65535;
    }
    if (--s.btm[b] <= 0) {
      const u = rndi(s, 256);
      if (st !== WALK) {
        s.bst[b] = WALK;
        s.btm[b] = 60 + rndi(s, 240);
      } else if (u < 90) {
        s.bst[b] = PAUSE;
        s.btm[b] = 60 + rndi(s, 200);
      } else if (u < 170) {
        const i = cellUnder(s.bx[b] + ((cosQ(s.bh[b]) * 5) >> 6), s.by[b] + ((sinQ(s.bh[b]) * 5) >> 6));
        if (i >= 0 && (s.K[i] === LARVA || s.K[i] === NECTAR || s.K[i] === EMPTY)) {
          s.bst[b] = DIP;
          s.btm[b] = 90 + rndi(s, 220);
        } else s.btm[b] = 40 + rndi(s, 120);
      } else s.btm[b] = 60 + rndi(s, 240);
    }
  }
}

// a young bee climbs out where a cell hatched, and an old one leaves for the field
function hatchBee(s, i) {
  let b = -1;
  for (let j = HO0; j < NB; j++)
    if (!s.bon[j]) {
      b = j;
      break;
    }
  if (b < 0) return;
  let old = -1, age = -1;
  for (let j = HO0; j < NB; j++)
    if (s.bon[j] && s.bst[j] !== LEAVE && s.bst[j] !== ENTER && s.bag[j] > age) {
      age = s.bag[j];
      old = j;
    }
  place(s, b, CX[i] << 8, CY[i] << 8, rndi(s, 65536), PAUSE, 120 + rndi(s, 120));
  s.bag[b] = 0;
  if (old >= 0) s.bst[old] = LEAVE;
}

function tick(s) {
  s.t++;
  const K = s.K, A = s.A, R = s.R;
  const weak = s.qv < 0 ? -s.qv : 0; // 0..256
  let hc = 0, pc = 0;
  for (let i = 0; i < NCELL; i++) {
    const k = K[i];
    if (k === HONEY || k === NECTAR) hc++;
    else if (k === POLLEN) pc++;
    if (k === EMPTY) {
      if (A[i] > 0) A[i]--;
    } else if (k === NECTAR) {
      if (R[i] < RIPE) R[i]++;
      else if (A[i] >= FULL - 200) {
        K[i] = HONEY;
        R[i] = 0;
        A[i] = 0;
      }
    } else if (k === HONEY) {
      if (R[i] < 255) R[i] += 2;
      if (A[i] < 60000) A[i]++;
    } else if (k === EGG) {
      if (++A[i] >= EGG_T) {
        K[i] = LARVA;
        A[i] = 0;
      }
    } else if (k === LARVA) {
      if (++A[i] >= LARVA_T) {
        K[i] = BROOD;
        A[i] = 0;
        R[i] = 0;
      } else if (weak > 0 && rndi(s, 65536) < (weak >> 3)) {
        // a failing queen's larvae are thrown out
        K[i] = EMPTY;
        A[i] = CLEAN_T >> 1;
      } else if (rndi(s, 65536) < 60) {
        // a nurse feeds it from a cell nearby
        const j = near(s, i);
        if (j >= 0) {
          const kj = K[j];
          if (kj === POLLEN) {
            A[j] -= 160;
            if (A[j] <= 0) {
              K[j] = EMPTY;
              A[j] = 0;
            }
          } else if (kj === NECTAR) {
            A[j] -= 160;
            if (A[j] <= 0) {
              K[j] = EMPTY;
              A[j] = 0;
            }
          } else if (kj === HONEY && R[j] >= 255) {
            K[j] = NECTAR;
            A[j] = FULL - 220;
            R[j] = RIPE;
          }
        }
      }
    } else if (k === BROOD) {
      if (R[i] < 255) R[i] += 3;
      if (++A[i] >= BROOD_T) {
        K[i] = HATCH;
        A[i] = 0;
      }
    } else if (k === HATCH) {
      if (++A[i] >= HATCH_T) {
        K[i] = EMPTY;
        A[i] = CLEAN_T;
        s.D[i] = s.D[i] + 18 > 210 ? 210 : s.D[i] + 18;
        hatchBee(s, i);
      }
    }
  }
  // the colony eats from its stores, the more there is the more it eats, and it eats honey from
  // the edge nearest the brood
  if (rndi(s, 65536) < hc * 5) {
    for (let t = 0; t < 6; t++) {
      const i = rndi(s, NCELL);
      if (K[i] !== HONEY && K[i] !== NECTAR) continue;
      const d0 = NBR[i * 6 + 4], d1 = NBR[i * 6 + 5];
      const edge = (d0 >= 0 && K[d0] !== HONEY) || (d1 >= 0 && K[d1] !== HONEY);
      if (!edge && rndi(s, 4) !== 0) continue;
      if (K[i] === HONEY) {
        if (R[i] < 255) continue;
        K[i] = NECTAR;
        A[i] = FULL - 250;
        R[i] = RIPE;
      } else {
        A[i] -= 250;
        if (A[i] <= 0) {
          K[i] = EMPTY;
          A[i] = 0;
        }
      }
      break;
    }
  }
  if (rndi(s, 65536) < pc * 5) {
    for (let t = 0; t < 6; t++) {
      const i = rndi(s, NCELL);
      if (K[i] !== POLLEN) continue;
      A[i] -= 300;
      if (A[i] <= 0) {
        K[i] = EMPTY;
        A[i] = 0;
      }
      break;
    }
  }
  // foragers home from the field
  const pn = 160 + (((s.nv + 256) * 600) >> 8);
  if (rndi(s, 65536) < pn) forager(s, 0);
  const pp = 60 + (((s.mv + 256) * 170) >> 8);
  if (rndi(s, 65536) < pp) forager(s, 1);
  tickBees(s);
  // the window: two slow banks of cloud and now and then the sun
  s.c1 = (s.c1 + 3) & 65535;
  s.c2 = (s.c2 + 5) & 65535;
  if (--s.sunN <= 0) {
    s.sunT = 200 + rndwi(s, 120);
    s.sunN = 600 + rndwi(s, 2400);
  }
  if ((s.t & 3) === 0) s.sun += s.sun < s.sunT ? 1 : s.sun > s.sunT ? -1 : 0;
}

function initState(s) {
  s.rs = (rnd32() | 1) >>> 0;
  s.rw = (rnd32() | 1) >>> 0;
  layout(s);
  place(s, Q0, 32 << 8, 82 << 8, rndi(s, 65536), WALK, 60);
  s.bag[Q0] = 1000;
  for (let k = 0; k < 6; k++) place(s, AT0 + k, (32 << 8) + ((cosQ(k * 10923) * 10) >> 6), (82 << 8) + ((sinQ(k * 10923) * 10) >> 6), rndi(s, 65536), FOLLOW, 0);
  const n = houseTarget(s);
  for (let b = HO0; b < HO0 + n; b++) place(s, b, (6 + rndi(s, 52)) << 8, (14 + rndi(s, 100)) << 8, rndi(s, 65536), WALK, 1 + rndi(s, 200));
  for (let t = 0; t < WARM; t++) tick(s);
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.nv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  s.nk = nk > 4 ? 4 : nk;
  s.qv = cl(kv[2], -256, 256);
  s.mv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    initState(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

const FB = new Uint8ClampedArray(W * H * 3); // clamps to 0..255 as it is written

// The bee's parts in Q4 LEDs along her body (head forward) and across it. Each part is an
// ellipse; a pixel inside it takes the part's colour and a pixel in the band just outside is
// half the part and half what lies under it, so a bee at any angle has a soft edge.
function inside(d, w, ra, rb) {
  const v = d * d * rb * rb + w * w * ra * ra, lim = ra * ra * rb * rb;
  return v < lim ? 2 : v < lim + (lim >> 1) ? 1 : 0;
}
// The parts are worked out once on a grid of a quarter LED, along her from -164 to 96 and out
// from her middle to 58, for a worker and for the queen: the abdomen, the thorax and the head as
// 0, 1 for the soft edge or 2, a dark band, a pollen basket, and the wings folded or fanning.
const BA0 = -164, BNA = 66, BNW = 16;
const BT = new Uint16Array(2 * BNA * BNW);
for (let q = 0; q < 2; q++)
  for (let ai = 0; ai < BNA; ai++)
    for (let wi = 0; wi < BNW; wi++) {
      const a = BA0 + (ai << 2) + 2, w = (wi << 2) + 2;
      const abA = q ? -56 : -38, abR = q ? 88 : 62, abW = q ? 40 : 36;
      const m1 = inside(a - abA, w, abR, abW);
      const band = !q && ((a + 176) >> 5) & 1 && a < abA + abR - 12 ? 1 : 0;
      const m2 = inside(a - 30, w, 30, 30);
      const m3 = inside(a - 68, w, 22, 26);
      const pol = (a + 4) * (a + 4) + (w - 40) * (w - 40) < 256 ? 1 : 0;
      const wf = inside(a + 26, w - 16, 46, 14) === 2 ? 1 : 0;
      const wn = inside(a + 26, w - 40, 46, 14) === 2 ? 1 : 0;
      BT[(q * BNA + ai) * BNW + wi] = m1 | (m2 << 2) | (m3 << 4) | (band << 6) | (pol << 7) | (wf << 8) | (wn << 9);
    }
function drawBee(s, b) {
  const bx = s.bx[b], by = s.by[b];
  const c = cosQ(s.bh[b]), sn = sinQ(s.bh[b]);
  const queen = b === Q0;
  const st = s.bst[b];
  const young = s.bag[b] < 600 ? 600 - s.bag[b] : 0; // 0..600
  const dip = st === DIP || st === LAY;
  const tq = queen ? BNA : 0;
  // the box she can cover: her length and breadth, turned with her
  const aLo = queen ? -164 : -116, aC = (aLo + 96) >> 1, aH = (96 - aLo) >> 1;
  const ac = c < 0 ? -c : c, as = sn < 0 ? -sn : sn;
  const ox = (aC * c) >> 14, oy = (aC * sn) >> 14;
  const ex = (aH * ac + 58 * as) >> 14, ey = (aH * as + 58 * ac) >> 14;
  const x0 = ((bx >> 4) + ox - ex - 8) >> 4, x1 = (((bx >> 4) + ox + ex - 8) >> 4) + 1;
  const y0 = ((by >> 4) + oy - ey - 8) >> 4, y1 = (((by >> 4) + oy + ey - 8) >> 4) + 1;
  const fan = st === PAUSE && ((s.t + b * 7) & 31) < 3;
  const ld = s.bld[b];
  for (let y = y0 < TOP - 2 ? TOP - 2 : y0; y <= y1 && y < H; y++) {
    const ry = (y << 4) + 8 - (by >> 4);
    // where along this row she can be: between her tail and her head, and within her breadth
    let xs = x0 < 0 ? 0 : x0, xe = x1 < W - 1 ? x1 : W - 1;
    const pa = aLo * 16384 - ry * sn, pb = 97 * 16384 - ry * sn;
    const qa = ry * c - 59 * 16384, qb = ry * c + 58 * 16384;
    let lo = -4096, hi = 4096;
    if (c > 0) {
      lo = (pa / c) | 0;
      hi = (pb / c) | 0;
    } else if (c < 0) {
      lo = (pb / c) | 0;
      hi = (pa / c) | 0;
    } else if (pa > 0 || pb <= 0) continue;
    if (sn > 0) {
      const l2 = (qa / sn) | 0, h2 = (qb / sn) | 0;
      if (l2 > lo) lo = l2;
      if (h2 < hi) hi = h2;
    } else if (sn < 0) {
      const l2 = (qb / sn) | 0, h2 = (qa / sn) | 0;
      if (l2 > lo) lo = l2;
      if (h2 < hi) hi = h2;
    } else if (qa > 0 || qb < 0) continue;
    const bx4 = (bx >> 4) - 8;
    const xl = ((lo + bx4) >> 4) - 1, xh = ((hi + bx4) >> 4) + 1;
    if (xl > xs) xs = xl;
    if (xh < xe) xe = xh;
    const rx0 = (xs << 4) + 8 - (bx >> 4);
    // along the row her own coordinates step by a fixed amount
    let aq = rx0 * c + ry * sn, wq = ry * c - rx0 * sn;
    const da = c << 4, dw = -sn << 4;
    for (let x = xs; x <= xe; x++, aq += da, wq += dw) {
      const a = aq >> 14;
      const w = wq >> 14;
      if (a < aLo || a > 96 || w < -58 || w > 58) continue;
      const aw = w < 0 ? -w : w;
      const code = BT[((tq + ((a - BA0) >> 2)) << 4) + (aw >> 2)];
      if (code === 0) continue;
      const p = (y * W + x) * 3;
      const r0 = FB[p], g0 = FB[p + 1], b0 = FB[p + 2];
      let r = r0, g = g0, bl = b0, cov = 0;
      // the abdomen, banded, darker along her sides
      let m = code & 3;
      if (m) {
        cov = m;
        if (queen) {
          r = 168;
          g = 104;
          bl = 44;
        } else if (code & 64) {
          r = 46;
          g = 28;
          bl = 12;
        } else {
          r = 232 - (young >> 3);
          g = 150 - (young >> 4);
          bl = 34 + (young >> 3);
        }
        const sh = 256 - aw * 3;
        r = (r * sh) >> 8;
        g = (g * sh) >> 8;
        bl = (bl * sh) >> 8;
      }
      // the thorax, furred
      m = (code >> 2) & 3;
      if (m) {
        cov = m > cov ? m : cov;
        const f = (HS[y * W + x] >> 4) - 8;
        r = 128 + f + (young >> 4);
        g = 92 + f + (young >> 4);
        bl = 46 + f + (young >> 3);
      }
      // the head, unless it is down a cell
      if (!dip) {
        m = (code >> 4) & 3;
        if (m) {
          cov = m > cov ? m : cov;
          r = 30;
          g = 22;
          bl = 14;
        }
      }
      // pollen in the baskets
      if (ld >= 2 && code & 128) {
        cov = 2;
        const pc = POLC[ld - 2];
        r = pc[0];
        g = pc[1];
        bl = pc[2];
      }
      // the wings, folded over her back, a faint sheen
      if (!queen && cov === 2 && code & (fan ? 512 : 256)) {
        r += 34;
        g += 34;
        bl += 30;
      }
      if (cov === 2) {
        FB[p] = r;
        FB[p + 1] = g;
        FB[p + 2] = bl;
      } else if (cov === 1) {
        FB[p] = (r + r0) >> 1;
        FB[p + 1] = (g + g0) >> 1;
        FB[p + 2] = (bl + b0) >> 1;
      }
    }
  }
}

// Each cell is painted into the comb picture only when something it is painted from has
// changed: its kind, its light, how dark its wax is, or what it holds. Most frames that is a
// handful of cells; when the sun comes out it is all of them.
function cellKey(s, i) {
  const k = s.K[i], a = s.A[i];
  if (k === EMPTY) return (a * 16) / CLEAN_T | 0;
  if (k === NECTAR) {
    const lv = a > FULL ? FULL : a;
    return ((lv >> 3) << 1) | (lv > 500 ? 1 : 0);
  }
  if (k === HONEY) return ((38 + s.R[i]) / 9 | 0) | ((a > 6000 ? 30 : (a * 30) / 6000 | 0) << 9);
  if (k === POLLEN) return ((a > PFULL ? PFULL : a) >> 3) | (s.P[i] << 7);
  if (k === LARVA) return (a * 5) / LARVA_T | 0;
  if (k === BROOD) return (38 + s.R[i]) / 9 | 0;
  if (k === HATCH) return (a * 6) / HATCH_T | 0;
  return 0;
}
function paintCell(s, i, L, CB) {
  const K = s.K, A = s.A, R = s.R;
  const k = K[i], dk = s.D[i]; // old brood comb is brown
  const xa = CX[i] - 4, ya = CY[i] - 4;
  for (let y = ya < TOP ? TOP : ya; y <= CY[i] + 4 && y < BOT; y++)
    for (let x = xa < 0 ? 0 : xa; x <= CX[i] + 4 && x < W; x++) {
      const p = y * W + x;
      if (CID[p] !== i) continue;
      const q = p * 3;
      const wd = WD[p], dx = LX[p], dy = LY[p];
      let r, g, b;
      // a cap or a packed cell is domed: bright in the middle, dark against the wall
      const dome = wd > 26 ? 256 : 126 + wd * 5;
      if (wd <= 5) {
        // a wall of wax, its rim lit from the room
        const t = 150 + ((L * 60) >> 8);
        r = ((122 - (dk >> 2)) * t) >> 8;
        g = ((84 - (dk >> 2)) * t) >> 8;
        b = ((42 - (dk >> 3)) * t) >> 8;
      } else {
        // the floor of an empty cell: in shadow from the room, lit through from the window
        // where the wax is new and pale; old brood comb lets nothing through
        const fl = ((10 + wd * 2) * (40 + ((L * (220 - dk)) >> 8))) >> 8;
        const fr = (200 * fl) >> 8, fg = (120 * fl) >> 8, fb = (44 * fl) >> 8;
        if (k === EMPTY) {
          r = fr;
          g = fg;
          b = fb;
          if (A[i] > 0) {
            // cleaning out after a hatch: a dark ring of cast silk
            const m = 256 - (((A[i] * 16) / CLEAN_T | 0) << 3);
            r = (r * m) >> 8;
            g = (g * m) >> 8;
            b = (b * m) >> 8;
          }
        } else if (k === NECTAR) {
          // clear nectar lets the window through paler, with a bright meniscus and a glint
          const lv = A[i] > FULL ? FULL : A[i];
          const t = 60 + (lv >> 3) + ((L * (220 - (dk >> 1))) >> 10);
          const rim = wd < 10 ? 50 : 0;
          r = ((230 * t) >> 8) + rim;
          g = ((140 * t) >> 8) + rim;
          b = ((30 * t) >> 8) + (rim >> 2);
          // over half full, the meniscus catches the room light along its top edge
          if (dy === -1 && (dx === -1 || dx === 0) && lv > 500) {
            r = 255;
            g = 226;
            b = 150;
          }
        } else if (k === HONEY) {
          const cap = R[i]; // the capping grows in from the wall
          if (wd * 9 >= 30 + cap) {
            const t = 170 + ((L * 100) >> 9);
            r = (238 * t) >> 8;
            g = (150 * t) >> 8;
            b = (34 * t) >> 8;
          } else {
            const old = A[i] > 6000 ? 30 : (A[i] * 30) / 6000 | 0;
            const t = (dome * (214 + ((L * 40) >> 8))) >> 8;
            r = ((252 - old) * t) >> 8;
            g = ((232 - old * 2) * t) >> 8;
            b = ((160 - old * 3) * t) >> 8;
          }
        } else if (k === POLLEN) {
          // packed pollen, opaque, lit from the room
          const pc = POLC[s.P[i]];
          const lv = A[i] > PFULL ? PFULL : A[i];
          const t = (((120 + (lv >> 3)) * dome) >> 8) * (232 + (HS[p] >> 3)) >> 8;
          r = (pc[0] * t) >> 8;
          g = (pc[1] * t) >> 8;
          b = (pc[2] * t) >> 8;
        } else if (k === EGG) {
          r = fr;
          g = fg;
          b = fb;
          if (dx === 0 && (dy === 0 || dy === -1)) {
            r = 246;
            g = 244;
            b = 228;
          }
        } else if (k === LARVA) {
          // a curled larva in its jelly, growing
          const rr = dx * dx + dy * dy;
          const sz = 1 + ((A[i] * 5) / LARVA_T | 0); // 1..5
          r = (fr + 200) >> 1;
          g = (fg + 190) >> 1;
          b = (fb + 150) >> 1;
          if (rr <= sz && (sz < 3 || rr >= sz - 3)) {
            r = 248;
            g = 242;
            b = 224;
          }
        } else {
          // capped brood: a domed cap of wax and silk, opaque; hatching, it is chewed open
          let t = ((dome * (226 + ((-dx - dy) * 8))) >> 8) + (HS[p] >> 4) - 8;
          const cap = R[i];
          if (k === BROOD && wd * 9 >= 30 + cap) t = 80;
          r = ((214 - (dk >> 3)) * t) >> 8;
          g = ((188 - (dk >> 3)) * t) >> 8;
          b = ((150 - (dk >> 3)) * t) >> 8;
          if (k === HATCH) {
            const hole = (A[i] * 6) / HATCH_T | 0;
            if (dx * dx + dy * dy <= hole) {
              const f = (HS[p] >> 4) - 8;
              r = 104 + f;
              g = 96 + f;
              b = 84 + f;
            }
          }
        }
      }
      CB[q] = r;
      CB[q + 1] = g;
      CB[q + 2] = b;
    }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  if (!s.cb) {
    s.cb = new Uint8ClampedArray(W * H * 3);
    s.k1 = new Int32Array(NCELL).fill(-1);
    s.k2 = new Int32Array(NCELL);
    for (let y = 0; y < H; y++) {
      if (y >= TOP && y < BOT) continue;
      for (let x = 0; x < W; x++) {
        const o = ((y < TOP ? y : y - BOT + TOP) * W + x) * 3, q = (y * W + x) * 3;
        s.cb[q] = WOOD[o];
        s.cb[q + 1] = WOOD[o + 1];
        s.cb[q + 2] = WOOD[o + 2];
      }
    }
  }
  const CB = s.cb;
  for (let i = 0; i < NCELL; i++) {
    const x = CX[i], y = CY[i];
    // the window's light through the wax, about 256
    const L = (s.sun + ((sinQ(x * 610 + y * 230 + s.c1) * 26) >> 14) + ((sinQ(x * 380 - y * 410 + s.c2) * 18) >> 14)) & -4;
    const k1 = s.K[i] | (L << 3) | (s.D[i] << 13), k2 = cellKey(s, i);
    if (k1 !== s.k1[i] || k2 !== s.k2[i]) {
      s.k1[i] = k1;
      s.k2[i] = k2;
      paintCell(s, i, L, CB);
    }
  }
  FB.set(CB);
  for (let b = HO0; b < NB; b++) if (s.bon[b]) drawBee(s, b);
  for (let b = FO0; b < HO0; b++) if (s.bon[b]) drawBee(s, b);
  for (let b = AT0; b < FO0; b++) drawBee(s, b);
  drawBee(s, Q0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 3;
      display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
}
