// ===== Patternflow pattern =====
// Title:   Last In
// Family:  boxyard
// Idea:    A container yard seen from straight above, where the box a truck has come for is nearly always under others, so the gantry over that bay lifts each box off it onto the lowest pile beside it before it can hand the truck its box, and every fetch reshuffles the colours of the stacks; a ship along the quay pours its own colours into the blocks and is loaded from them, and snow settles only on the roofs nobody has moved.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 596
// Round:   596
// ===============================
// @matrix 64x128
// @knobs Tier=-1..1, Cranes=0..4, Berth=-1..1, Snow=-1..1
//
// Knob 1: Tier. How high the yard stacks: one box at -1, a flat field of roofs with the asphalt showing between and every box in reach; three at the opening; five at 1, deep piles in long shadows where nearly every fetch is a dig.
// Knob 2: Cranes. How many gantries work the two blocks, and with them how often the gate lets a truck in. One at 0, which works the block by the quay while the other rests; three at the opening; five at 4, each with a short run of bays.
// Knob 3: Berth. The ship at the quay. At -1 none: open water and the quay cranes parked. From there up the ships grow from a short feeder with two bays of boxes to one that fills the quay with seven, worked by two quay cranes.
// Knob 4: Snow. Dry at -1. At the opening a light snow that settles on the roofs left alone and in the yard's corners while the trucks keep the lanes black. At 1 a heavy fall: white roofs and ground, the boxes just dug out and the ones just landed bright in their own paint, and dark footprints where a pile has been lifted away.
//
// The yard. Two blocks of eight bays, six rows a bay, each block under its own gantries that run on
// either side of it and own a run of its bays. Trucks come in on the road at the top, turn down the
// lane of their block and stop under the bay they want. One that has come for a box waits while the
// gantry takes off every box above it, one at a time, and sets each on the lowest pile in the same bay
// that is not the one it is digging; then the box goes onto the truck. One that brings a box has it
// lifted onto the lowest pile. The trucks leave by the road at the bottom. The gate lets in drop-offs
// while the yard is emptier than it wants and pick-ups while it is fuller, and every few minutes a
// shift change sends a string of trucks in at once.
//
// The ship. Ships come up the quay bow first, berth, and leave the same way. Each carries mostly one
// line's colour. A quay crane lifts boxes off onto trucks that take them round into the blocks, and
// trucks bring boxes dug out of the blocks back to it to load. So a ship's colour runs into the yard
// and thins out again as it is fetched.
//
// The light. Low sun from the left: each pile throws its shadow a column a tier to the right and half a
// row down onto whatever is lower, gantries and quay cranes too. Three cloud shadows cross slowly. Snow
// falls in spells; it builds on a roof only while that roof is on top and on the ground wherever
// nothing stands on it, tyres press the lanes clear, and it gives back where it is not renewed.
//
// The device twin, last-in.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's approximation, and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 900;
const NBAY = 8, ROWS = 6, TMAX = 5, NSLOT = 2 * NBAY * ROWS;
const BY0 = 8, BP = 14, BLEN = 13; // bay i covers rows BY0 + i*BP .. + BLEN - 1
const RX0 = [23, 43]; // a block's first row's left column; rows every 3
const LANEX = [14, 19, 60]; // the apron lane and the two block lanes, left column of two
const LEG = [18, 41, 42, 63]; // block A's legs, block B's legs
const ROADT = 3, ROADB = 124;
const TL = 17; // a truck, cab to tail
const NT = 14; // trucks
const NGM = 5; // gantries
const MAXB = 620; // boxes
const NDBM = 7; // a ship's bays at most
const NC = 3; // clouds
const SX = 256, SY = 128; // the shadow, Q8 LEDs a tier
// colours: paint, snow, and the rest of the yard
const PAINT = [
  [176, 46, 34], [124, 28, 44], [34, 74, 168], [64, 136, 196], [18, 128, 122],
  [40, 118, 46], [222, 108, 22], [112, 62, 150], [128, 130, 134], [118, 70, 42],
];
const NPAINT = 10;
const CABS = [[214, 214, 210], [190, 40, 34], [40, 70, 160], [210, 170, 30], [40, 110, 60], [110, 112, 116]];

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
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

// ---- the ground, built once ----
// 0 asphalt, 1 paint mark, 2 rail, 3 apron concrete, 4 quay edge, 5 water
const GT = new Uint8Array(W * H);
const SLT = new Uint8Array(W * H); // the yard slot an LED lies in, plus one
const NOI = new Int8Array(W * H);
{
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let t = 0;
      if (x < 12) t = 5;
      else if (x === 12) t = 4;
      else if (x < 18) t = x === 13 || x === 17 ? 2 : 3;
      else if ((x === LEG[0] || x === LEG[1] || x === LEG[2] || x === LEG[3]) && y >= 6 && y < 122) t = 2;
      GT[p] = t;
      let h = (x * 374761393 + y * 668265263) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      NOI[p] = ((h >>> 24) & 7) - 3;
    }
  for (let b = 0; b < 2; b++)
    for (let bay = 0; bay < NBAY; bay++)
      for (let r = 0; r < ROWS; r++) {
        const si = (b * NBAY + bay) * ROWS + r;
        const x0 = RX0[b] + r * 3, y0 = BY0 + bay * BP;
        for (let y = y0; y < y0 + BLEN; y++) for (let x = x0; x < x0 + 2; x++) SLT[y * W + x] = si + 1;
        // the slot's painted corners
        GT[(y0 - 1) * W + x0] = 1;
        GT[(y0 - 1) * W + x0 + 1] = 1;
        GT[(y0 + BLEN) * W + x0] = 1;
        GT[(y0 + BLEN) * W + x0 + 1] = 1;
      }
  // dashes down the middle of the two roads
  for (let x = 13; x < W; x++)
    if ((x & 3) < 2) {
      GT[(ROADT - 2) * W + x] = 1;
      GT[(ROADB + 3) * W + x] = 1;
    }
}
const GROUND = [
  [40, 40, 44], [92, 88, 70], [30, 30, 33], [66, 66, 66], [128, 126, 118], [12, 32, 52],
];

function newState() {
  const s = {
    rs: 1, init: 0, acc: 0, tk: 0,
    T: 3, ng: 3, ndb: 4, sw: 0, sl: 0, cap: 0,
    // boxes
    COL: new Uint8Array(MAXB), BSN: new Uint8Array(MAXB), RES: new Int8Array(MAXB).fill(-1),
    FREE: new Int16Array(MAXB), nfree: 0,
    // the yard
    HT: new Uint8Array(NSLOT), STK: new Int16Array(NSLOT * TMAX), YRS: new Uint8Array(2 * NBAY),
    // the ship
    shp: 0, shy: 0, shn: 0, sht: 0, shu: 0, shl: 0, line: 0,
    DHT: new Uint8Array(NDBM * 3), DSTK: new Int16Array(NDBM * 3 * 4), DRU: new Uint8Array(NDBM), DRL: new Uint8Array(NDBM),
    nq: 0, QY: new Int32Array(2), QX: new Int32Array(2), QZ: new Int32Array(2), QPH: new Int32Array(2), QTM: new Int32Array(2),
    QCAR: new Int32Array(2), QTR: new Int32Array(2), QLO: new Int32Array(2), QHI: new Int32Array(2), QSRC: new Int32Array(2), QDST: new Int32Array(2), QALT: new Int32Array(2),
    // gantries
    GB: new Int32Array(NGM), GLO: new Int32Array(NGM), GHI: new Int32Array(NGM), GY: new Int32Array(NGM), GX: new Int32Array(NGM),
    GZ: new Int32Array(NGM), GPH: new Int32Array(NGM), GTM: new Int32Array(NGM), GCAR: new Int32Array(NGM), GTR: new Int32Array(NGM),
    GBAY: new Int32Array(NGM), GSRC: new Int32Array(NGM), GDST: new Int32Array(NGM), GMD: new Int32Array(NGM),
    // trucks
    TST: new Int32Array(NT), TLN: new Int32Array(NT), TS: new Int32Array(NT), TSTOP: new Int32Array(NT), TJOB: new Int32Array(NT),
    TSTG: new Int32Array(NT), TBOX: new Int32Array(NT), TBAY: new Int32Array(NT), TTGT: new Int32Array(NT), TCAB: new Int32Array(NT),
    TTM: new Int32Array(NT * 2), TARR: new Int32Array(NT), TV: new Int32Array(NT), TQ: new Int32Array(NT),
    gate: 0, shift: 0, burst: 0,
    // light
    CX: new Int32Array(NC), CY: new Int32Array(NC), CRX: new Int32Array(NC), CRY: new Int32Array(NC),
    sph: 0, wph: 0,
    G: new Uint8Array(W * H),
    FB: new Uint8Array(W * H * 3), HM: new Uint8Array(W * H), SH: new Uint8Array(W * H),
  };
  return s;
}

// ---- boxes ----
function boxNew(s, c) {
  if (s.nfree <= 0) return -1;
  const id = s.FREE[--s.nfree];
  s.COL[id] = c;
  s.BSN[id] = 0;
  s.RES[id] = -1;
  return id;
}
function boxFree(s, id) {
  s.RES[id] = -1;
  s.FREE[s.nfree++] = id;
}
const slotOf = (b, bay, r) => (b * NBAY + bay) * ROWS + r;
function push(s, si, id) {
  // the roof under it loses its snow to the box set on it
  if (s.HT[si]) {
    const u = s.STK[si * TMAX + s.HT[si] - 1] - 1;
    s.BSN[u] = s.BSN[u] >> 2;
  }
  s.STK[si * TMAX + s.HT[si]] = id + 1;
  s.HT[si]++;
}
function pop(s, si) {
  s.HT[si]--;
  const id = s.STK[si * TMAX + s.HT[si]] - 1;
  s.STK[si * TMAX + s.HT[si]] = 0;
  return id;
}
function bayCount(s, b, bay) {
  let n = 0;
  for (let r = 0; r < ROWS; r++) n += s.HT[slotOf(b, bay, r)];
  return n;
}
function yardCount(s) {
  let n = 0;
  for (let i = 0; i < NSLOT; i++) n += s.HT[i];
  return n;
}
// the paint a box at the gate comes in: any line's, a little more often the ship's
function gateColour(s) {
  return rndi(s, 4) === 0 ? s.line : rndi(s, NPAINT);
}

// ---- trucks: a path is the top road west, a lane south, the bottom road east ----
const L0 = (l) => 70 - LANEX[l];
const L1 = ROADB - ROADT;
const PEND = (l) => L0(l) + L1 + 70 + TL - LANEX[l];
// a point d LEDs along lane l's path
function ptX(l, d) {
  const a = L0(l);
  if (d <= a) return 70 - d;
  if (d <= a + L1) return LANEX[l];
  return LANEX[l] + d - a - L1;
}
function ptY(l, d) {
  const a = L0(l);
  if (d <= a) return ROADT;
  if (d <= a + L1) return ROADT + d - a;
  return ROADB;
}
// what a truck covers of the top road, its lane and the bottom road, as ranges
function covers(s, j, seg, l, v) {
  const lj = s.TLN[j];
  const h = s.TS[j] >> 8, t = h - (TL - 1);
  const a = L0(lj);
  if (seg === 0) {
    if (t > a || h < 0) return false;
    const x0 = 70 - Math.min(h, a), x1 = 70 - Math.max(t, 0);
    return v >= x0 && v <= x1;
  }
  if (seg === 1) {
    if (lj !== l) return false;
    const d0 = Math.max(t, a), d1 = Math.min(h, a + L1);
    if (d0 > d1) return false;
    return v >= ROADT + d0 - a && v <= ROADT + d1 - a;
  }
  const d0 = Math.max(t, a + L1);
  if (d0 > h) return false;
  return v >= LANEX[lj] + d0 - a - L1 && v <= LANEX[lj] + h - a - L1;
}
function blocked(s, i, d) {
  const l = s.TLN[i], a = L0(l);
  for (let k = 0; k < 3; k++) {
    const e = d + k;
    let seg, v;
    if (e <= a) {
      seg = 0;
      v = 70 - e;
    } else if (e <= a + L1) {
      seg = 1;
      v = ROADT + e - a;
    } else {
      seg = 2;
      v = LANEX[l] + e - a - L1;
    }
    for (let j = 0; j < NT; j++) {
      if (j === i || s.TST[j] === 0 || s.TST[j] === 3) continue;
      if (covers(s, j, seg, l, v)) return true;
      // the bottom road crosses the foot of the other lanes
      if (seg === 2) {
        const lj = s.TLN[j];
        if (lj !== l && (v === LANEX[lj] || v === LANEX[lj] + 1) && covers(s, j, 1, lj, ROADB)) return true;
      }
    }
  }
  return false;
}
// where a truck stops so its box lies along rows y0 .. y0 + 12 of its lane
const stopAt = (l, y0) => (L0(l) + y0 + 16 - ROADT) << 8;

function truckNew(s) {
  // the gate: nothing on the first stretch of the top road
  for (let j = 0; j < NT; j++) {
    if (s.TST[j] === 0 || s.TST[j] === 3) continue;
    for (let x = 64; x <= 72; x += 4) if (covers(s, j, 0, 0, x)) return -1;
  }
  for (let i = 0; i < NT; i++)
    if (s.TST[i] === 0) {
      s.TST[i] = 1;
      s.TS[i] = 0;
      s.TV[i] = 26;
      s.TBOX[i] = 0;
      s.TTGT[i] = -1;
      s.TSTG[i] = 0;
      s.TQ[i] = -1;
      s.TCAB[i] = rndi(s, 6);
      return i;
    }
  return -1;
}
// a gantry's bay, the gantries taking turns so none has more than its share
function jobBay(s) {
  const g = rndi(s, s.ng);
  return s.GB[g] * NBAY + s.GLO[g] + rndi(s, s.GHI[g] - s.GLO[g] + 1);
}
// a box in the yard nobody is waiting for, deeper or not
function pickBox(s) {
  for (let tries = 0; tries < 12; tries++) {
    const k = jobBay(s);
    const si = k * ROWS + rndi(s, ROWS);
    const h = s.HT[si];
    if (!h) continue;
    const t = rndi(s, h);
    const id = s.STK[si * TMAX + t] - 1;
    if (s.RES[id] >= 0) continue;
    return si * TMAX + t;
  }
  return -1;
}
// a bay with room for one more and still room to dig
function roomBay(s) {
  const lim = ROWS * s.T - (s.T - 1);
  for (let tries = 0; tries < 12; tries++) {
    const k = jobBay(s);
    if (bayCount(s, k >> 3, k & 7) + s.YRS[k] < lim) return k;
  }
  return -1;
}
function sendPick(s, i, at) {
  const si = (at / TMAX) | 0;
  const b = (si / (NBAY * ROWS)) | 0, bay = ((si / ROWS) | 0) % NBAY;
  const id = s.STK[at] - 1;
  s.RES[id] = i;
  s.TTGT[i] = id;
  s.TLN[i] = 1 + b;
  s.TBAY[i] = bay;
  s.TSTOP[i] = stopAt(1 + b, BY0 + bay * BP);
}
function sendDrop(s, i, k) {
  s.YRS[k]++;
  s.TLN[i] = 1 + (k >> 3);
  s.TBAY[i] = k & 7;
  s.TSTOP[i] = stopAt(1 + (k >> 3), BY0 + (k & 7) * BP);
}
// the gate: a drop-off or a pick-up as the yard wants
function gateTruck(s) {
  const cap = 2 * NBAY * ROWS * s.T;
  let pend = 0;
  for (let k = 0; k < 2 * NBAY; k++) pend += s.YRS[k];
  const fill = yardCount(s) + pend;
  const want = (cap * 150) >> 8;
  const drop = rndi(s, 256) < (fill < want ? 200 : 56);
  if (drop) {
    const k = roomBay(s);
    if (k < 0) return false;
    const id = boxNew(s, gateColour(s));
    if (id < 0) return false;
    const i = truckNew(s);
    if (i < 0) {
      boxFree(s, id);
      return false;
    }
    s.TJOB[i] = 1;
    s.TBOX[i] = id + 1;
    s.BSN[id] = (s.cap * rndi(s, 128)) >> 8;
    sendDrop(s, i, k);
    return true;
  }
  const at = pickBox(s);
  if (at < 0) return false;
  const i = truckNew(s);
  if (i < 0) return false;
  s.TJOB[i] = 0;
  sendPick(s, i, at);
  return true;
}

// ---- the ship ----
const shipLen = (n) => n * BP + 16;
function shipNew(s) {
  s.shn = s.ndb;
  s.nq = s.shn >= 5 ? 2 : 1;
  s.line = rndi(s, NPAINT);
  s.DHT.fill(0);
  s.DSTK.fill(0);
  s.DRU.fill(0);
  s.DRL.fill(0);
  let n = 0;
  for (let k = 0; k < s.shn * 3; k++) {
    const h = 1 + rndi(s, 4);
    for (let t = 0; t < h; t++) {
      const id = boxNew(s, rndi(s, 8) < 5 ? s.line : rndi(s, NPAINT));
      if (id < 0) break;
      s.BSN[id] = 0;
      s.DSTK[k * 4 + s.DHT[k]] = id + 1;
      s.DHT[k]++;
      n++;
    }
  }
  s.shu = (n * 160) >> 8;
  s.shl = (n * 130) >> 8;
  for (let q = 0; q < s.nq; q++) {
    s.QLO[q] = s.nq === 1 ? 0 : q === 0 ? 0 : s.shn >> 1;
    s.QHI[q] = s.nq === 1 ? s.shn - 1 : q === 0 ? (s.shn >> 1) - 1 : s.shn - 1;
    s.QPH[q] = 0;
    s.QCAR[q] = 0;
    s.QTR[q] = -1;
    s.QALT[q] = 0;
  }
}
function shipTop(s) {
  return s.shy >> 8;
}
const deckY0 = (s, db) => shipTop(s) + 7 + db * BP;
function shipClear(s) {
  for (let k = 0; k < NDBM * 3; k++)
    while (s.DHT[k] > 0) {
      s.DHT[k]--;
      boxFree(s, s.DSTK[k * 4 + s.DHT[k]] - 1);
      s.DSTK[k * 4 + s.DHT[k]] = 0;
    }
  s.shn = 0;
}
function deckCount(s, db) {
  return s.DHT[db * 3] + s.DHT[db * 3 + 1] + s.DHT[db * 3 + 2];
}
function shipTrucks(s) {
  // each quay crane keeps two trucks coming
  for (let q = 0; q < s.nq; q++) {
    let pend = 0;
    for (let i = 0; i < NT; i++) if (s.TST[i] !== 0 && s.TQ[i] === q) pend++;
    if (pend >= 2) continue;
    const unload = s.shu > 0 && (s.QALT[q] === 0 || s.shl === 0);
    if (unload) {
      let best = -1, bv = 0;
      for (let db = s.QLO[q]; db <= s.QHI[q]; db++) {
        const v = deckCount(s, db) - s.DRU[db];
        if (v > bv) {
          bv = v;
          best = db;
        }
      }
      if (best < 0) {
        s.shu = 0;
        continue;
      }
      const i = truckNew(s);
      if (i < 0) return;
      s.DRU[best]++;
      s.shu--;
      s.TJOB[i] = 2;
      s.TQ[i] = q;
      s.TLN[i] = 0;
      s.TBAY[i] = best;
      s.TSTOP[i] = stopAt(0, deckY0(s, best));
      s.QALT[q] = 1;
    } else if (s.shl > 0) {
      let best = -1, bv = 0;
      for (let db = s.QLO[q]; db <= s.QHI[q]; db++) {
        const v = 12 - deckCount(s, db) - s.DRL[db];
        if (v > bv) {
          bv = v;
          best = db;
        }
      }
      if (best < 0) continue;
      const at = pickBox(s);
      if (at < 0) continue;
      const i = truckNew(s);
      if (i < 0) return;
      s.DRL[best]++;
      s.shl--;
      s.TJOB[i] = 3;
      s.TQ[i] = q;
      sendPick(s, i, at);
      s.TBAY[i] = ((((at / TMAX) | 0) / ROWS) | 0) % NBAY;
      s.TTM[i] = best; // the deck bay it will bring the box to
      s.QALT[q] = 0;
    }
  }
}

// a truck nobody will serve goes on its way
function release(s, i) {
  if (s.TBOX[i]) {
    if (s.TLN[i] > 0 && (s.TJOB[i] === 1 || s.TSTG[i] === 1)) s.YRS[(s.TLN[i] - 1) * NBAY + s.TBAY[i]]--;
  } else {
    if (s.TTGT[i] >= 0) s.RES[s.TTGT[i]] = -1;
    s.TTGT[i] = -1;
    if (s.TJOB[i] === 3) {
      const db = s.TTM[i];
      if (s.shp && db < s.shn && s.DRL[db] > 0) s.DRL[db]--;
      s.TSTG[i] = 1;
      s.TQ[i] = -1;
    }
  }
  s.TST[i] = 1;
  s.TSTOP[i] = -1;
}
function covered(s, l, bay) {
  if (l === 0) return true;
  for (let g = 0; g < s.ng; g++) if (s.GB[g] === l - 1 && bay >= s.GLO[g] && bay <= s.GHI[g]) return true;
  return false;
}

// ---- the cranes ----
// the row of a bay a box goes onto: lowest, not the one being dug, then nearest
function bestRow(s, b, bay, excl, lim) {
  let best = -1, bv = 1 << 20;
  for (let r = 0; r < ROWS; r++) {
    if (r === excl) continue;
    const h = s.HT[slotOf(b, bay, r)];
    if (h >= lim) continue;
    const d = excl < 0 ? 0 : r > excl ? r - excl : excl - r;
    const v = h * 16 + d;
    if (v < bv) {
      bv = v;
      best = r;
    }
  }
  return best;
}
const rowX = (b, r) => ((RX0[b] + r * 3) << 8) + 128;
const laneX = (l) => (LANEX[l] << 8) + 128;
const bayY = (bay) => ((BY0 + bay * BP + 6) << 8) + 128;
function gantryPlan(s, g) {
  const b = s.GB[g], bay = s.GBAY[g], i = s.GTR[g];
  if (i >= 0 && s.GMD[g] === 0) {
    const id = s.TTGT[i];
    for (let r = 0; r < ROWS; r++) {
      const si = slotOf(b, bay, r);
      for (let t = 0; t < s.HT[si]; t++)
        if (s.STK[si * TMAX + t] - 1 === id) {
          s.GSRC[g] = r;
          if (t === s.HT[si] - 1) s.GDST[g] = 6;
          else {
            let d = bestRow(s, b, bay, r, s.T);
            if (d < 0) d = bestRow(s, b, bay, r, TMAX);
            s.GDST[g] = d;
          }
          return s.GDST[g] >= 0;
        }
    }
    return false;
  }
  if (i >= 0) {
    let d = bestRow(s, b, bay, -1, s.T);
    if (d < 0) d = bestRow(s, b, bay, -1, TMAX);
    s.GSRC[g] = 6;
    s.GDST[g] = d;
    return d >= 0;
  }
  return false;
}
function gantryIdle(s, g) {
  const b = s.GB[g];
  let best = -1, ba = 1 << 30;
  for (let i = 0; i < NT; i++)
    if (s.TST[i] === 2 && s.TLN[i] === 1 + b && s.TBAY[i] >= s.GLO[g] && s.TBAY[i] <= s.GHI[g] && s.TARR[i] < ba) {
      ba = s.TARR[i];
      best = i;
    }
  if (best >= 0) {
    s.GTR[g] = best;
    s.GBAY[g] = s.TBAY[best];
    s.GMD[g] = s.TBOX[best] ? 1 : 0;
    if (gantryPlan(s, g)) {
      s.GPH[g] = 1;
      return;
    }
    s.GTR[g] = -1;
    release(s, best);
    return;
  }
  // tidying: a pile above the tier comes down onto the lowest beside it
  for (let bay = s.GLO[g]; bay <= s.GHI[g]; bay++)
    for (let r = 0; r < ROWS; r++)
      if (s.HT[slotOf(b, bay, r)] > s.T) {
        const d = bestRow(s, b, bay, r, s.T);
        if (d < 0) continue;
        s.GTR[g] = -1;
        s.GBAY[g] = bay;
        s.GMD[g] = 2;
        s.GSRC[g] = r;
        s.GDST[g] = d;
        s.GPH[g] = 1;
        return;
      }
}
const step = (v, to, d) => (v < to ? (to - v > d ? v + d : to) : v - to > d ? v - d : to);
function gantryTick(s, g) {
  const b = s.GB[g];
  const ph = s.GPH[g];
  if (ph === 0) {
    gantryIdle(s, g);
    return;
  }
  const bay = s.GBAY[g];
  const clear = (s.T + 1) << 8;
  const xOf = (r) => (r === 6 ? laneX(1 + b) : rowX(b, r));
  const lvlOf = (r, carrying) => (r === 6 ? 2 << 8 : (s.HT[slotOf(b, bay, r)] + (carrying ? 1 : 0)) << 8);
  if (ph === 1) {
    s.GY[g] = step(s.GY[g], bayY(bay), 64);
    if (s.GY[g] === bayY(bay)) s.GPH[g] = 2;
  } else if (ph === 2) {
    s.GX[g] = step(s.GX[g], xOf(s.GSRC[g]), 72);
    s.GZ[g] = step(s.GZ[g], clear, 18);
    if (s.GX[g] === xOf(s.GSRC[g])) s.GPH[g] = 3;
  } else if (ph === 3) {
    const to = lvlOf(s.GSRC[g], false);
    s.GZ[g] = step(s.GZ[g], to, 18);
    if (s.GZ[g] === to) {
      s.GPH[g] = 4;
      s.GTM[g] = 10;
    }
  } else if (ph === 4) {
    if (--s.GTM[g] <= 0) {
      const r = s.GSRC[g];
      if (r === 6) {
        const i = s.GTR[g];
        s.GCAR[g] = s.TBOX[i];
        s.TBOX[i] = 0;
      } else s.GCAR[g] = pop(s, slotOf(b, bay, r)) + 1;
      s.BSN[s.GCAR[g] - 1] >>= 1;
      s.GPH[g] = 5;
    }
  } else if (ph === 5) {
    s.GZ[g] = step(s.GZ[g], clear, 18);
    if (s.GZ[g] === clear) s.GPH[g] = 6;
  } else if (ph === 6) {
    s.GX[g] = step(s.GX[g], xOf(s.GDST[g]), 72);
    if (s.GX[g] === xOf(s.GDST[g])) s.GPH[g] = 7;
  } else if (ph === 7) {
    const to = lvlOf(s.GDST[g], true);
    s.GZ[g] = step(s.GZ[g], to, 18);
    if (s.GZ[g] === to) {
      s.GPH[g] = 8;
      s.GTM[g] = 10;
    }
  } else if (ph === 8) {
    if (--s.GTM[g] <= 0) {
      const r = s.GDST[g], id = s.GCAR[g] - 1;
      s.GCAR[g] = 0;
      if (r === 6) {
        const i = s.GTR[g];
        s.TBOX[i] = id + 1;
        s.RES[id] = -1;
      } else push(s, slotOf(b, bay, r), id);
      s.GPH[g] = 9;
    }
  } else if (ph === 9) {
    s.GZ[g] = step(s.GZ[g], clear, 18);
    if (s.GZ[g] === clear) {
      const i = s.GTR[g];
      if (s.GMD[g] === 2) s.GPH[g] = 0;
      else if ((s.GMD[g] === 0 && s.GDST[g] === 6) || s.GMD[g] === 1) {
        if (s.GMD[g] === 1) s.YRS[b * NBAY + bay]--;
        s.TST[i] = 1;
        s.TSTOP[i] = -1;
        s.GTR[g] = -1;
        s.GPH[g] = 0;
      } else if (gantryPlan(s, g)) s.GPH[g] = 2;
      else s.GPH[g] = 0;
    }
  }
}
// gantries, how many and whose bays
function gantriesSet(s, n) {
  // a gantry going away puts down what it holds where it can
  for (let g = n; g < s.ng; g++) gantryDrop(s, g);
  for (let g = 0; g < NGM; g++) {
    if (g >= n) continue;
    const b = g & 1;
    const nb = (n + 1 - b) >> 1;
    const k = g >> 1;
    const lo = Math.trunc((k * NBAY) / nb), hi = Math.trunc(((k + 1) * NBAY) / nb) - 1;
    if (g >= s.ng || s.GB[g] !== b || s.GLO[g] !== lo || s.GHI[g] !== hi) {
      if (g < s.ng) gantryDrop(s, g);
      s.GB[g] = b;
      s.GLO[g] = lo;
      s.GHI[g] = hi;
      if (g >= s.ng) {
        s.GY[g] = bayY((lo + hi) >> 1);
        s.GX[g] = rowX(b, 2);
        s.GZ[g] = (TMAX + 1) << 8;
      }
    }
  }
  s.ng = n;
}
function gantryDrop(s, g) {
  const i = s.GTR[g];
  if (s.GCAR[g]) {
    const id = s.GCAR[g] - 1;
    s.GCAR[g] = 0;
    const b = s.GB[g], bay = s.GBAY[g];
    if (s.GDST[g] === 6 && i >= 0) {
      s.TBOX[i] = id + 1;
      s.RES[id] = -1;
    } else {
      const r = bestRow(s, b, bay, -1, TMAX);
      if (r >= 0) push(s, slotOf(b, bay, r), id);
      else {
        if (s.RES[id] >= 0) s.TTGT[s.RES[id]] = -1;
        boxFree(s, id);
      }
    }
  }
  // a truck already given its box, or already emptied, goes; one still waiting waits for the next gantry
  if (i >= 0) {
    if (s.GMD[g] === 0 && s.TBOX[i]) {
      s.TST[i] = 1;
      s.TSTOP[i] = -1;
    } else if (s.GMD[g] === 1 && !s.TBOX[i]) {
      s.YRS[s.GB[g] * NBAY + s.GBAY[g]]--;
      s.TST[i] = 1;
      s.TSTOP[i] = -1;
    }
  }
  s.GTR[g] = -1;
  s.GPH[g] = 0;
}
function quayTick(s, q) {
  const ph = s.QPH[q];
  const clear = 6 << 8;
  const xOf = (r) => (r === 6 ? laneX(0) : ((2 + r * 3) << 8) + 128);
  const db = s.QTR[q] >= 0 ? s.TBAY[s.QTR[q]] : 0;
  const lvlOf = (r, carrying) => (r === 6 ? 2 << 8 : (1 + s.DHT[db * 3 + r] + (carrying ? 1 : 0)) << 8);
  if (q >= s.nq) {
    // parked, one at each end of the quay
    s.QY[q] = step(s.QY[q], q === 0 ? 14 << 8 : (H - 14) << 8, 26);
    s.QX[q] = step(s.QX[q], laneX(0), 51);
    s.QZ[q] = step(s.QZ[q], clear, 14);
    return;
  }
  if (ph === 0) {
    if (s.shp !== 2) {
      s.QX[q] = step(s.QX[q], laneX(0), 51);
      return;
    }
    let best = -1, ba = 1 << 30;
    for (let i = 0; i < NT; i++)
      if (s.TST[i] === 2 && s.TLN[i] === 0 && s.TQ[i] === q && s.TARR[i] < ba) {
        ba = s.TARR[i];
        best = i;
      }
    if (best < 0) return;
    s.QTR[q] = best;
    const d = s.TBAY[best];
    if (s.TBOX[best]) {
      // load: onto the lowest row of that bay
      let r = 0;
      for (let k = 1; k < 3; k++) if (s.DHT[d * 3 + k] < s.DHT[d * 3 + r]) r = k;
      s.QSRC[q] = 6;
      s.QDST[q] = r;
    } else {
      let r = 0;
      for (let k = 1; k < 3; k++) if (s.DHT[d * 3 + k] > s.DHT[d * 3 + r]) r = k;
      s.QSRC[q] = r;
      s.QDST[q] = 6;
    }
    s.QPH[q] = 1;
    return;
  }
  const yTo = ((deckY0(s, db) + 6) << 8) + 128;
  if (ph === 1) {
    s.QY[q] = step(s.QY[q], yTo, 26);
    s.QZ[q] = step(s.QZ[q], clear, 12);
    if (s.QY[q] === yTo) s.QPH[q] = 2;
  } else if (ph === 2) {
    s.QX[q] = step(s.QX[q], xOf(s.QSRC[q]), 64);
    if (s.QX[q] === xOf(s.QSRC[q])) s.QPH[q] = 3;
  } else if (ph === 3) {
    const to = lvlOf(s.QSRC[q], false);
    s.QZ[q] = step(s.QZ[q], to, 14);
    if (s.QZ[q] === to) {
      s.QPH[q] = 4;
      s.QTM[q] = 8;
    }
  } else if (ph === 4) {
    if (--s.QTM[q] <= 0) {
      const r = s.QSRC[q];
      if (r === 6) {
        const i = s.QTR[q];
        s.QCAR[q] = s.TBOX[i];
        s.TBOX[i] = 0;
      } else {
        const k = db * 3 + r;
        if (s.DHT[k] > 0) {
          s.DHT[k]--;
          s.QCAR[q] = s.DSTK[k * 4 + s.DHT[k]];
          s.DSTK[k * 4 + s.DHT[k]] = 0;
        }
        if (s.DRU[db] > 0) s.DRU[db]--;
      }
      s.QPH[q] = 5;
    }
  } else if (ph === 5) {
    s.QZ[q] = step(s.QZ[q], clear, 14);
    if (s.QZ[q] === clear) s.QPH[q] = 6;
  } else if (ph === 6) {
    s.QX[q] = step(s.QX[q], xOf(s.QDST[q]), 64);
    if (s.QX[q] === xOf(s.QDST[q])) s.QPH[q] = 7;
  } else if (ph === 7) {
    const to = lvlOf(s.QDST[q], true);
    s.QZ[q] = step(s.QZ[q], to, 14);
    if (s.QZ[q] === to) {
      s.QPH[q] = 8;
      s.QTM[q] = 8;
    }
  } else if (ph === 8) {
    if (--s.QTM[q] <= 0) {
      const r = s.QDST[q], v = s.QCAR[q];
      s.QCAR[q] = 0;
      const i = s.QTR[q];
      if (r === 6) s.TBOX[i] = v;
      else if (v) {
        const k = db * 3 + r;
        if (s.DHT[k] < 4) {
          s.DSTK[k * 4 + s.DHT[k]] = v;
          s.DHT[k]++;
        } else boxFree(s, v - 1);
        if (s.DRL[db] > 0) s.DRL[db]--;
      }
      // the truck goes on: round to the yard with an import, out empty after an export
      s.TST[i] = 1;
      s.TSTOP[i] = -1;
      if (s.TJOB[i] === 3) s.TQ[i] = -1;
      s.QTR[q] = -1;
      s.QPH[q] = 9;
    }
  } else if (ph === 9) {
    s.QZ[q] = step(s.QZ[q], clear, 14);
    if (s.QZ[q] === clear) s.QPH[q] = 0;
  }
}
function shipTick(s) {
  const want = s.ndb;
  if (s.shp === 0) {
    if (want > 0 && --s.sht <= 0) {
      shipNew(s);
      s.shp = 1;
      s.shy = (H + 2) << 8;
    }
    return;
  }
  const top = ((H - shipLen(s.shn)) >> 1) << 8;
  if (s.shp === 1) {
    s.shy = step(s.shy, top, 38);
    for (let q = 0; q < s.nq; q++) s.QY[q] = step(s.QY[q], ((deckY0(s, s.QLO[q]) + 6) << 8) + 128, 38);
    if (s.shy === top) s.shp = 2;
  } else if (s.shp === 2) {
    if (want === 0) {
      s.shu = 0;
      s.shl = 0;
    }
    shipTrucks(s);
    let busy = s.shu + s.shl;
    for (let i = 0; i < NT; i++) if (s.TST[i] !== 0 && s.TQ[i] >= 0) busy++;
    for (let q = 0; q < s.nq; q++) if (s.QPH[q] !== 0) busy++;
    if (!busy) {
      s.shp = 3;
      s.sht = 0;
    }
  } else if (s.shp === 3) {
    // a ship leaves bow first, up the quay
    if (++s.sht > 60) s.shy -= 38;
    if ((s.shy >> 8) + shipLen(s.shn) < -2) {
      shipClear(s);
      s.shp = 0;
      s.nq = 0;
      s.sht = 300 + rndi(s, 600);
    }
  }
}

// ---- a tick ----
function truckTick(s, i) {
  const st = s.TST[i];
  if (st === 3) {
    if (--s.TTM[i] > 0) return;
    // round the back of the terminal and in again for the second stop
    s.TST[i] = 1;
    s.TS[i] = 0;
    s.TV[i] = 26;
    s.TSTG[i] = 1;
    if (s.TJOB[i] === 2) {
      const k = s.TBOX[i] ? roomBay(s) : -1;
      if (k < 0) {
        if (s.TBOX[i]) boxFree(s, s.TBOX[i] - 1);
        s.TBOX[i] = 0;
        s.TLN[i] = 2;
        s.TSTOP[i] = -1;
      } else sendDrop(s, i, k);
      s.TQ[i] = -1;
    } else {
      // an export to the quay, if the ship is still there
      const db = s.TTM[i + NT];
      if (s.shp === 2 && db < s.shn) {
        s.TLN[i] = 0;
        s.TBAY[i] = db;
        s.TSTOP[i] = stopAt(0, deckY0(s, db));
      } else {
        s.TLN[i] = 0;
        s.TSTOP[i] = -1;
        s.TQ[i] = -1;
      }
    }
    return;
  }
  if (st === 2) {
    if (!covered(s, s.TLN[i], s.TBAY[i])) release(s, i);
    return;
  }
  if (st !== 1) return;
  const sp = s.TS[i];
  let vt = 51;
  if (s.TSTOP[i] >= 0) {
    const d = s.TSTOP[i] - sp;
    if (d <= 32) {
      s.TS[i] = s.TSTOP[i];
      s.TST[i] = 2;
      s.TV[i] = 0;
      s.TARR[i] = s.tk;
      return;
    }
    const v2 = (d >> 4) + 6;
    if (v2 < vt) vt = v2;
  }
  let v = s.TV[i] + 2;
  if (v > vt) v = vt;
  if (blocked(s, i, (sp + v + 255) >> 8)) v = 0;
  s.TV[i] = v;
  s.TS[i] = sp + v;
  // the tyres press the snow off the lane
  for (let k = 1; k < TL; k += 6) {
    const d = (s.TS[i] >> 8) - k;
    const x = ptX(s.TLN[i], d), y = ptY(s.TLN[i], d);
    const dn = d > L0(s.TLN[i]) && d <= L0(s.TLN[i]) + L1;
    for (let c = 0; c < 2; c++) {
      const xx = dn ? x + c : x, yy = dn ? y : y + c;
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      const p = yy * W + xx;
      s.G[p] = s.G[p] > 40 ? s.G[p] - 40 : 0;
    }
  }
  if ((s.TS[i] >> 8) >= PEND(s.TLN[i])) {
    const j = s.TJOB[i];
    if ((j === 2 || j === 3) && s.TSTG[i] === 0) {
      s.TST[i] = 3;
      // the deck bay of an export rides in the spare half of the timer array
      s.TTM[i + NT] = s.TTM[i];
      s.TTM[i] = 120 + rndi(s, 200);
    } else {
      if (s.TBOX[i]) boxFree(s, s.TBOX[i] - 1);
      s.TBOX[i] = 0;
      s.TST[i] = 0;
      s.TQ[i] = -1;
    }
  }
}
// one step of snow toward what it would settle at
function settle(v, to, rate) {
  const d = to - v;
  if (!d) return v;
  let st = (d * rate) >> 11;
  if (!st) st = d > 0 ? 1 : -1;
  return v + st;
}
function snowTick(s) {
  // snow in spells; roofs on top and open ground take it, the rest gives it back
  const spell = 128 + (SN[s.wph >> 12] >> 7); // 0..256
  const cap = s.cap;
  const rate = 32 + ((cap * spell) >> 8);
  const ph = s.tk & 7;
  // the ground an eighth of its rows a tick, each row every eighth tick
  const gc = (cap * 230) >> 8;
  const G = s.G;
  for (let y = ph; y < H; y += 8)
    for (let p = y * W + 12; p < y * W + W; p++) {
      const si = SLT[p];
      // under a pile the ground stays dry
      G[p] = settle(G[p], si && s.HT[si - 1] ? 0 : gc, rate);
    }
  if (ph) return;
  for (let si = 0; si < NSLOT; si++) {
    const h = s.HT[si];
    if (!h) continue;
    const id = s.STK[si * TMAX + h - 1] - 1;
    s.BSN[id] = settle(s.BSN[id], cap, rate);
  }
  if (s.shp) {
    for (let k = 0; k < s.shn * 3; k++) {
      const h = s.DHT[k];
      if (!h) continue;
      const id = s.DSTK[k * 4 + h - 1] - 1;
      s.BSN[id] = settle(s.BSN[id], cap, rate);
    }
  }
}
function tick(s) {
  s.tk++;
  // the gate
  if (--s.gate <= 0) {
    const ok = gateTruck(s);
    // more gantries, more trucks let in
    const gi = (600 / s.ng) | 0;
    s.gate = ok ? gi + rndi(s, gi) : 20;
    if (s.burst > 0) {
      s.burst--;
      s.gate = ok ? 40 + rndi(s, 30) : 20;
    }
  }
  if (--s.shift <= 0) {
    s.burst = 3 + rndi(s, 4);
    s.shift = 7200 + rndi(s, 5400);
  }
  for (let i = 0; i < NT; i++) truckTick(s, i);
  for (let g = 0; g < s.ng; g++) gantryTick(s, g);
  shipTick(s);
  for (let q = 0; q < 2; q++) quayTick(s, q);
  snowTick(s);
  // the clouds and the spells
  for (let c = 0; c < NC; c++) {
    s.CX[c] += 7;
    s.CY[c] += 11;
    if ((s.CY[c] >> 8) - s.CRY[c] > H || (s.CX[c] >> 8) - s.CRX[c] > W) {
      s.CRX[c] = 18 + rndi(s, 16);
      s.CRY[c] = 26 + rndi(s, 22);
      if (rndi(s, 2)) {
        s.CX[c] = (rndi(s, W + 20) - 20) << 8;
        s.CY[c] = (-s.CRY[c]) << 8;
      } else {
        s.CX[c] = (-s.CRX[c]) << 8;
        s.CY[c] = (rndi(s, H) - 20) << 8;
      }
    }
  }
  s.wph = (s.wph + 173) & 0xffffff;
  s.sph = (s.sph + 1931) & 0xffffff;
}

// ---- the opening ----
function opening(s, ng) {
  for (let i = 0; i < MAXB; i++) s.FREE[i] = MAXB - 1 - i;
  s.nfree = MAXB;
  for (let i = 0; i < NT; i++) s.TQ[i] = -1;
  // a yard that has been working: piles to the tier, here and there a bay of one line
  const fillTo = (ROWS * s.T * 150) >> 8;
  for (let k = 0; k < 2 * NBAY; k++) {
    const b = k >> 3, bay = k & 7;
    const line = rndi(s, NPAINT);
    const n = fillTo - 3 + rndi(s, 7);
    for (let m = 0; m < n; m++) {
      const r = bestRow(s, b, bay, rndi(s, ROWS), s.T);
      if (r < 0) break;
      const si = slotOf(b, bay, r);
      if (s.HT[si] >= s.T) continue;
      const id = boxNew(s, rndi(s, 3) === 0 ? line : rndi(s, NPAINT));
      if (id < 0) break;
      s.BSN[id] = (s.cap * (64 + rndi(s, 192))) >> 8;
      push(s, si, id);
    }
    // shuffle the piles so they are not all level
    for (let m = 0; m < 6; m++) {
      const a = slotOf(b, bay, rndi(s, ROWS)), c = slotOf(b, bay, rndi(s, ROWS));
      if (s.HT[a] > 1 && s.HT[c] < s.T) push(s, c, pop(s, a));
    }
  }
  for (let p = 0; p < W * H; p++) s.G[p] = GT[p] === 5 ? 0 : (s.cap * (150 + (NOI[p] << 4))) >> 8;
  gantriesSet(s, ng);
  for (let g = 0; g < s.ng; g++) s.GY[g] = bayY(s.GLO[g] + rndi(s, s.GHI[g] - s.GLO[g] + 1));
  if (s.ndb > 0) {
    shipNew(s);
    s.shp = 2;
    s.shy = ((H - shipLen(s.shn)) >> 1) << 8;
    for (let q = 0; q < s.nq; q++) {
      s.QY[q] = ((deckY0(s, s.QLO[q]) + 6) << 8) + 128;
      s.QX[q] = laneX(0);
    }
  } else s.sht = 200;
  for (let q = s.nq; q < 2; q++) {
    s.QY[q] = q === 0 ? 14 << 8 : (H - 14) << 8;
    s.QX[q] = laneX(0);
  }
  for (let q = 0; q < 2; q++) {
    s.QZ[q] = 6 << 8;
    s.QTR[q] = -1;
  }
  for (let c = 0; c < NC; c++) {
    s.CRX[c] = 18 + rndi(s, 16);
    s.CRY[c] = 26 + rndi(s, 22);
    s.CX[c] = (rndi(s, W + 40) - 20) << 8;
    s.CY[c] = (c * 60 - 40 + rndi(s, 30)) << 8;
  }
  s.gate = 1;
  s.shift = 3600 + rndi(s, 3600);
  s.wph = rndi(s, 65536) << 8;
  s.sph = rndi(s, 65536) << 8;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  const k1 = cl(kv[0], -256, 256);
  s.T = 1 + (((k1 + 256) * 4 + 256) >> 9);
  let ng = ((cl(kv[1], 0, 1024) + 128) >> 8) + 1;
  if (ng > NGM) ng = NGM;
  const k3 = cl(kv[2], -256, 256);
  s.ndb = k3 < -180 ? 0 : 2 + (((k3 + 180) * 5 + 218) / 436 | 0);
  const k4 = cl(kv[3], -256, 256);
  const sl = k4 < -200 ? 0 : (((k4 + 200) * 256) / 456) | 0;
  s.cap = (sl * sl) >> 8;
  if (s.cap > 240) s.cap = 240;
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ng = 0;
    for (let g = 0; g < NGM; g++) s.GTR[g] = -1;
    opening(s, ng);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ng !== s.ng) gantriesSet(s, ng);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----
const SNOW = [226, 232, 242];
function paintBox(s, FB, HM, x0, y0, len, id, hgt, lift) {
  const c = PAINT[s.COL[id]];
  const sn = s.BSN[id];
  const L = 184 + hgt * 11 + lift;
  for (let j = 0; j < len; j++) {
    const y = y0 + j;
    if (y < 0 || y >= H) continue;
    const door = j === len - 1;
    const rib = (j & 1) ? -14 : 0;
    let a = sn + ((j & 1) ? 26 : -26);
    a = a < 0 ? 0 : a > 255 ? 255 : a;
    for (let i = 0; i < 2; i++) {
      const x = x0 + i;
      if (x < 0 || x >= W) continue;
      let l = L + rib + (i === 0 ? 10 : -10);
      if (door) l = (l * 160) >> 8;
      const o = (y * W + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        let v = (c[ch] * l) >> 8;
        v += ((SNOW[ch] - v) * a) >> 8;
        FB[o + ch] = v > 255 ? 255 : v < 0 ? 0 : v;
      }
      HM[y * W + x] = hgt;
    }
  }
}
// a caster's footprint, swept from the ground up to its height, into the shadow map
function castBox(SH, x0, y0, w, h, z0, z1) {
  for (let z = z0 < 1 ? 1 : z0; z <= z1; z++) {
    const dx = (z * SX) >> 8, dy = (z * SY) >> 8;
    for (let j = 0; j < h; j++) {
      const y = y0 + j + dy;
      if (y < 0 || y >= H) continue;
      for (let i = 0; i < w; i++) {
        const x = x0 + i + dx;
        if (x < 0 || x >= W) continue;
        const p = y * W + x;
        if (SH[p] < z) SH[p] = z;
      }
    }
  }
}
function fillRect(FB, HM, x0, y0, w, h, r, g, b, hm) {
  for (let j = 0; j < h; j++) {
    const y = y0 + j;
    if (y < 0 || y >= H) continue;
    for (let i = 0; i < w; i++) {
      const x = x0 + i;
      if (x < 0 || x >= W) continue;
      const o = (y * W + x) * 3;
      FB[o] = r;
      FB[o + 1] = g;
      FB[o + 2] = b;
      if (hm >= 0) HM[y * W + x] = hm;
    }
  }
}
const CLT = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const u = 256 - i; // 256 at the middle, 0 at the rim
  CLT[i] = (u * u * 80) >> 16;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const FB = s.FB, HM = s.HM, SH = s.SH, G = s.G;
  // the ground, with its snow, and the water
  const t1 = s.sph >> 12, t2 = (s.sph >> 11) & 4095;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3;
      const gt = GT[p];
      const c = GROUND[gt];
      if (gt === 5) {
        // two slow swells across each other, lit softly where they meet high
        const w = (SN[(x * 150 + y * 64 + t1) & 4095] + SN[(y * 90 - x * 120 + t2) & 4095]) >> 9; // -64..64
        const gl = w > 30 ? (w - 30) * 2 : 0;
        FB[o] = c[0] + (w >> 3) + gl;
        FB[o + 1] = c[1] + (w >> 3) + gl;
        FB[o + 2] = c[2] + (w >> 2) + (gl >> 1);
      } else {
        const n = NOI[p];
        const a = G[p];
        for (let ch = 0; ch < 3; ch++) {
          let v = c[ch] + n;
          v += ((SNOW[ch] - 14 - v) * a) >> 8;
          FB[o + ch] = v;
        }
      }
      HM[p] = 0;
      SH[p] = 0;
    }
  // the ship
  if (s.shp) {
    const top = shipTop(s), len = shipLen(s.shn);
    for (let j = 0; j < len; j++) {
      const y = top + j;
      if (y < 0 || y >= H) continue;
      let w = 10;
      if (j < 7) w = 2 + ((j * 8) / 6 | 0);
      else if (j >= len - 2) w = 8;
      const x0 = 1 + ((10 - w) >> 1);
      for (let x = x0; x < x0 + w; x++) {
        const o = (y * W + x) * 3;
        const rim = x === x0 || x === x0 + w - 1 || j === 0;
        if (rim) {
          FB[o] = 96;
          FB[o + 1] = 34;
          FB[o + 2] = 28;
        } else {
          const seam = j >= 7 && j < 7 + s.shn * BP && (j - 7) % BP === BLEN;
          FB[o] = seam ? 30 : 50;
          FB[o + 1] = seam ? 36 : 60;
          FB[o + 2] = seam ? 34 : 56;
        }
        HM[y * W + x] = 1;
      }
    }
    // the bridge and its funnel
    const by = top + 7 + s.shn * BP;
    fillRect(FB, HM, 2, by, 8, 5, 204, 204, 198, 5);
    fillRect(FB, HM, 2, by, 8, 1, 46, 60, 76, 5);
    fillRect(FB, HM, 5, by + 5, 2, 2, 200, 74, 32, 5);
    castBox(SH, 2, by, 8, 7, 1, 5);
    for (let db = 0; db < s.shn; db++)
      for (let r = 0; r < 3; r++) {
        const k = db * 3 + r, h = s.DHT[k];
        if (!h) continue;
        const x0 = 2 + r * 3, y0 = deckY0(s, db);
        paintBox(s, FB, HM, x0, y0, BLEN, s.DSTK[k * 4 + h - 1] - 1, 1 + h, 0);
        castBox(SH, x0, y0, 2, BLEN, 2, 1 + h);
      }
  }
  // the yard
  for (let si = 0; si < NSLOT; si++) {
    const h = s.HT[si];
    if (!h) continue;
    const b = (si / (NBAY * ROWS)) | 0, bay = ((si / ROWS) | 0) % NBAY, r = si % ROWS;
    const x0 = RX0[b] + r * 3, y0 = BY0 + bay * BP;
    paintBox(s, FB, HM, x0, y0, BLEN, s.STK[si * TMAX + h - 1] - 1, h, 0);
    castBox(SH, x0, y0, 2, BLEN, 1, h);
  }
  // the trucks
  for (let i = 0; i < NT; i++) {
    if (s.TST[i] === 0 || s.TST[i] === 3) continue;
    const l = s.TLN[i], hd = s.TS[i] >> 8, a = L0(l);
    const cab = CABS[s.TCAB[i]];
    const bx = s.TBOX[i] - 1;
    for (let k = 0; k < TL; k++) {
      const d = hd - k;
      const x = ptX(l, d), y = ptY(l, d);
      const dn = d > a && d <= a + L1;
      for (let c = 0; c < 2; c++) {
        const xx = dn ? x + c : x, yy = dn ? y : y + c;
        if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
        const p = yy * W + xx, o = p * 3;
        let r, g, bb, hm;
        if (k === 0) {
          // the windscreen
          r = 52;
          g = 66;
          bb = 82;
          hm = 2;
        } else if (k < 3) {
          r = cab[0];
          g = cab[1];
          bb = cab[2];
          hm = 2;
        } else if (k === 3) {
          r = 24;
          g = 24;
          bb = 27;
          hm = 1;
        } else if (bx >= 0) {
          const cc = PAINT[s.COL[bx]];
          const rib = (k & 1) ? 196 : 214;
          let aa = s.BSN[bx] + ((k & 1) ? 26 : -26);
          aa = aa < 0 ? 0 : aa > 255 ? 255 : aa;
          r = (cc[0] * rib) >> 8;
          g = (cc[1] * rib) >> 8;
          bb = (cc[2] * rib) >> 8;
          r += ((SNOW[0] - r) * aa) >> 8;
          g += ((SNOW[1] - g) * aa) >> 8;
          bb += ((SNOW[2] - bb) * aa) >> 8;
          hm = 2;
        } else {
          // an empty chassis, a ladder of steel
          const bar = (k & 3) === 0;
          r = bar ? 132 : 88;
          g = bar ? 132 : 88;
          bb = bar ? 138 : 94;
          hm = 1;
        }
        FB[o] = r;
        FB[o + 1] = g;
        FB[o + 2] = bb;
        HM[p] = hm;
        // its shadow, a column to the right and half a row down per tier, two tiers tall
        for (let z = 1; z <= hm; z++) {
          const sx = xx + ((z * SX) >> 8), sy = yy + ((z * SY) >> 8);
          if (sx < W && sy < H) {
            const q = sy * W + sx;
            if (SH[q] < z) SH[q] = z;
          }
        }
      }
    }
  }
  // carried boxes and the cranes cast too
  for (let g = 0; g < s.ng; g++) {
    const yc = s.GY[g] >> 8;
    if (s.GCAR[g]) castBox(SH, (s.GX[g] - 128) >> 8, yc - 6, 2, BLEN, (s.GZ[g] >> 8) - 1, s.GZ[g] >> 8);
    const b = s.GB[g];
    castBox(SH, LEG[b * 2], yc - 3, LEG[b * 2 + 1] - LEG[b * 2] + 1, 1, 7, 7);
    castBox(SH, LEG[b * 2], yc + 3, LEG[b * 2 + 1] - LEG[b * 2] + 1, 1, 7, 7);
    castBox(SH, (s.GX[g] >> 8) - 1, yc - 3, 4, 7, 7, 7);
    castBox(SH, LEG[b * 2], yc - 2, 1, 5, 1, 7);
    castBox(SH, LEG[b * 2 + 1], yc - 2, 1, 5, 1, 7);
  }
  for (let q = 0; q < 2; q++) {
    const yc = s.QY[q] >> 8;
    if (s.QCAR[q]) castBox(SH, (s.QX[q] - 128) >> 8, yc - 6, 2, BLEN, (s.QZ[q] >> 8) - 1, s.QZ[q] >> 8);
    castBox(SH, 0, yc - 3, 18, 1, 9, 9);
    castBox(SH, 0, yc + 3, 18, 1, 9, 9);
  }
  // the shadows: blue on snow, brown-grey on paint and asphalt
  for (let p = 0; p < W * H; p++) {
    if (SH[p] <= HM[p]) continue;
    const o = p * 3;
    const r = FB[o], g = FB[o + 1], b = FB[o + 2];
    const wv = r + g + b > 560 ? 1 : 0;
    if (wv) {
      FB[o] = (r * 120) >> 8;
      FB[o + 1] = (g * 140) >> 8;
      FB[o + 2] = (b * 190) >> 8;
    } else {
      FB[o] = (r * 118) >> 8;
      FB[o + 1] = (g * 118) >> 8;
      FB[o + 2] = (b * 130) >> 8;
    }
  }
  // carried boxes, in the air
  for (let g = 0; g < s.ng; g++)
    if (s.GCAR[g]) paintBox(s, FB, HM, (s.GX[g] - 128) >> 8, (s.GY[g] >> 8) - 6, BLEN, s.GCAR[g] - 1, s.GZ[g] >> 8, 28);
  for (let q = 0; q < 2; q++)
    if (s.QCAR[q]) paintBox(s, FB, HM, (s.QX[q] - 128) >> 8, (s.QY[q] >> 8) - 6, BLEN, s.QCAR[q] - 1, s.QZ[q] >> 8, 28);
  // the gantries: two yellow girders on legs, the trolley between
  for (let g = 0; g < s.ng; g++) {
    const yc = s.GY[g] >> 8, b = s.GB[g];
    const xa = LEG[b * 2], xb = LEG[b * 2 + 1];
    // the sill beams on the rails, wheels at their ends
    fillRect(FB, HM, xa, yc - 6, 1, 13, 168, 128, 18, 1);
    fillRect(FB, HM, xb, yc - 6, 1, 13, 168, 128, 18, 1);
    fillRect(FB, HM, xa, yc - 6, 1, 1, 30, 30, 32, 1);
    fillRect(FB, HM, xb, yc - 6, 1, 1, 30, 30, 32, 1);
    fillRect(FB, HM, xa, yc + 6, 1, 1, 30, 30, 32, 1);
    fillRect(FB, HM, xb, yc + 6, 1, 1, 30, 30, 32, 1);
    fillRect(FB, HM, xa, yc - 3, xb - xa + 1, 1, 236, 190, 36, 7);
    fillRect(FB, HM, xa, yc + 3, xb - xa + 1, 1, 200, 156, 24, 7);
    fillRect(FB, HM, xa, yc - 2, 1, 5, 214, 168, 30, 7);
    fillRect(FB, HM, xb, yc - 2, 1, 5, 214, 168, 30, 7);
    // the trolley, a frame open over the box it holds
    const tx = (s.GX[g] >> 8) - 1;
    fillRect(FB, HM, tx, yc - 3, 4, 2, 74, 76, 80, 7);
    fillRect(FB, HM, tx, yc + 2, 4, 2, 74, 76, 80, 7);
    fillRect(FB, HM, tx, yc - 1, 1, 3, 74, 76, 80, 7);
    fillRect(FB, HM, tx + 3, yc - 1, 1, 3, 74, 76, 80, 7);
    fillRect(FB, HM, tx, yc - 3, 4, 1, 120, 122, 126, 7);
  }
  for (let q = 0; q < 2; q++) {
    const yc = s.QY[q] >> 8;
    fillRect(FB, HM, 0, yc - 3, 18, 1, 150, 182, 214, 9);
    fillRect(FB, HM, 0, yc + 3, 18, 1, 118, 148, 182, 9);
    fillRect(FB, HM, 13, yc - 2, 1, 5, 100, 128, 160, 9);
    fillRect(FB, HM, 17, yc - 2, 1, 5, 100, 128, 160, 9);
    const tx = (s.QX[q] >> 8) - 1;
    fillRect(FB, HM, tx, yc - 3, 4, 2, 70, 72, 78, 9);
    fillRect(FB, HM, tx, yc + 2, 4, 2, 70, 72, 78, 9);
    fillRect(FB, HM, tx, yc - 1, 1, 3, 70, 72, 78, 9);
    fillRect(FB, HM, tx + 3, yc - 1, 1, 3, 70, 72, 78, 9);
    fillRect(FB, HM, tx, yc - 3, 4, 1, 116, 118, 124, 9);
  }
  // cloud shadows going over
  for (let c = 0; c < NC; c++) {
    const cx = s.CX[c] >> 8, cy = s.CY[c] >> 8, rx = s.CRX[c], ry = s.CRY[c];
    const ix = (65536 / rx) | 0, iy = (65536 / ry) | 0;
    for (let y = cy - ry; y <= cy + ry; y++) {
      if (y < 0 || y >= H) continue;
      const v = ((y - cy) * iy) >> 8;
      const v2 = v * v;
      for (let x = cx - rx; x <= cx + rx; x++) {
        if (x < 0 || x >= W) continue;
        const u = ((x - cx) * ix) >> 8;
        const d = (u * u + v2) >> 8;
        if (d >= 256) continue;
        const k = 256 - CLT[d];
        const o = (y * W + x) * 3;
        FB[o] = (FB[o] * k) >> 8;
        FB[o + 1] = (FB[o + 1] * k) >> 8;
        FB[o + 2] = (FB[o + 2] * (k + 8 > 256 ? 256 : k + 8)) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++) {
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
      o += 3;
    }
  }
}
