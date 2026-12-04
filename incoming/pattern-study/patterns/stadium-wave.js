// ===== Patternflow pattern =====
// Title:   Stadium Wave
// Family:  crowdwave
// Idea:    A night stadium seen from straight above, a floodlit striped pitch in the middle and a ring of seats round it where each person is a head and a pair of shoulders in a home or away colour or street clothes, and fronts of standing people run clockwise round the ring, each person getting up a personal fraction of a second after the front reaches their seat, holding their arms up and sitting down again, until a front loses its strength in a cold stand and the cheer leader's end sends up a new one.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Mexican wave in football crowds (Farkas, Helbing and Vicsek measured one in Nature, 2002, year from memory); the front on a ring, the zone table and the drawing original, pattern round 339
// Round:   339
// ===============================
// @matrix 64x128
// @knobs Bowl=-1..2, Fever=0..4, Hold=-1..1, Rows=3..8
//
// Knob 1: Bowl. The shape of the stand. -1 is a round bowl, an ellipse as tall as the panel; 0, the opening, an oval with straight sides; 1 a rounded rectangle; 2 a rectangle with a gap 18 LED wide at each corner, two long stands and two end stands. The ring's length changes with it, so a lap takes 4.9 s round the bowl and 5.9 s round the rectangle at 3 rows, and at 2 a front has to jump the empty corners.
// Knob 2: Fever. How worked up the crowd is. At 0 a front starts with a quarter to two fifths of a lap's worth of strength, dies in the first stands it crosses and one front at a time starts every 0.9 to 2.7 s; at 2, the opening, a front runs about one lap and up to three run at once, a new one every 0.6 to 1.8 s; at 4 they run four laps, up to four at once, a new one every 0.3 to 0.9 s, and past 2 the people standing bounce on a 0.29 s beat.
// Knob 3: Hold. How long a person keeps their arms up and how far up they get them. At -1 it is 0.04 s and a third of the usual height; at 0, the opening, 1 s; at 1 it is 2 s and 1.7 times the height, so the ones who got halfway get to the top. With the 0.13 s to rise and 0.26 s to sit that makes a front 8 seats wide at -1, 28 at 0 (3 in 10 of a row of 97) and 47 at 1.
// Knob 4: Rows. How many rows of seats there are, 3 to 8, each 3 LED deep. The pitch shrinks to make room, from 42 LED across at 3 rows to 12 at 8, and the ring holds from 260 to 320 people at 3 rows and 540 to 650 at 8, by Bowl. It opens on 3.
//
// The picture. Each person is a 3 by 3 LED cell with a head in the middle, shoulders either side and a torso behind. Seated they show only head and shoulders (4 LED, dim, in their shirt colour). Standing they fill the cell, the arms and hands up in the front row, and the hands glitter. A lap of the ring is split into 16 zones. The bottom end is the home end (red and white), the top end the away end (blue and yellow), the long sides street clothes with a few scarves, and the left side has a quiet hospitality stand. A seat's colour is drawn once, 9 in 10 in the club colours at the middle of an end, fewer toward the sides. The pitch is two greens in stripes of 8 LED with white lines, and a lit corner lamp shows in each corner outside the stand.
//
// The front. A front is a phase on the ring, never a rule between neighbours. Each zone has a fixed speed (0.74 to 1.09 of 60 LED a second, which is 20 seats a second; each front has its own 0.85 to 1.21 times that and all of them wander 7 percent on a 13 s clock) and a fixed warmth; a front keeps a strength that its zones eat, the cold stand at the left most. A person gets up at the time the front reached their seat plus their own delay of 40 to 360 ms, rises over 0.13 s, holds for a while and sits over 0.26 s; how far they get up is the front's strength when it reached them times a share this front gives this seat, so no two laps of a front look alike, times how lively that stretch of the stands is. A front that has run out of strength is gone from the first seat where that happened. Some stands lose it, and the cheer leaders at the two ends send up a new one, at the home or away end more often than elsewhere.
//
// The light. The floodlights are a lattice of knots 16 LED apart, three to a knot, one for red, one for green and one for blue, whose values change every 4.2 s, so pools of light and of colour drift over pitch and stands and the picture never comes back the same. Over the stands the three values of a knot are independent; over the pitch they lean toward each other, so the white lines stay nearly white. The crowd murmurs in 32 stretches that change every 2.1 s, and each front starts at a new place with a new speed and a new strength.
//
// The twin, stadium-wave.h, draws the same frames: all integer, a sine from an integer polynomial, microsecond clocks, and every random number one 32-bit draw, esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const NONE = 1023;
const MAXS = 1024;
const NB = 256;
const NF = 6;
const VB = 60; // LED a second for a front at the nominal speed
const RISE = 131072;
const FALL = 262144;
const WINMAX = 3600000;
const TAIL = 3600000;
const LAPS = 4;
const LIGHT0 = 90; // the stands, and 120 on the pitch
const LIGHTA = 260;
const PITCH0 = 120;
const PITCHA = 230;
const LG = 4; // log2 of the knot spacing of the floodlight lattice
const LC = (W >> LG) + 1;
const LRW = (H >> LG) + 1;
const FLASH = 12; // in 1024: seats whose camera flashes in a given pair of frames

// sine in Q14, 1024 steps a turn, from an odd polynomial so the twin builds the same table
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8;
  const f = i & 255;
  const t = (q & 1 ? 256 - f : f) << 6;
  const t2 = (t * t) >> 14;
  let s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
  if (s > 16384) s = 16384;
  SIN[i] = q >= 2 ? -s : s;
}
// a smooth step over 64 slices, Q8
const SM = new Int32Array(65);
for (let i = 0; i <= 64; i++) SM[i] = (i * i * (192 - 2 * i)) >> 10;
// the sixteen zones of the ring, clockwise from the top middle: how warm, how fast (Q8, 256 is 60 LED a second),
// and how many seats wear the home and the away colours (Q8)
const ZRESP = [235, 200, 120, 90, 85, 130, 215, 245, 255, 225, 120, 20, 25, 110, 200, 235];
const ZSPD = [270, 262, 240, 230, 225, 240, 262, 275, 280, 265, 235, 195, 190, 232, 262, 270];
const ZHOME = [8, 8, 8, 8, 20, 70, 170, 225, 230, 190, 60, 8, 8, 8, 8, 8];
const ZAWAY = [225, 190, 60, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 70, 170, 225];

// shirts: red, white, blue, yellow, then street clothes
const SHIRT = [
  214, 28, 44, 232, 232, 236, 36, 84, 214, 246, 204, 36,
  58, 58, 66, 132, 132, 140, 190, 170, 132, 122, 78, 52, 34, 46, 104, 120, 30, 48, 104, 138, 190, 150, 120, 60,
  40, 84, 92, 160, 104, 116, 34, 34, 40, 170, 100, 52,
];
const HEAD = [238, 194, 164, 206, 152, 112, 150, 100, 70, 74, 52, 42];
const FLOOR = [10, 12, 20];
const HAND = [255, 236, 196];

// the colours of a person at each degree of standing (0 seated .. 15 up): head, shoulders, arms, hands
const HDT = new Uint8Array(4 * 16 * 3);
const SHT = new Uint8Array(16 * 16 * 3);
const EXT = new Uint8Array(16 * 16 * 3);
const HNT = new Uint8Array(16 * 3);
for (let h = 0; h < 16; h++) {
  const sh = 112 + ((144 * h) / 15 | 0);
  const ss = 104 + ((152 * h) / 15 | 0);
  let e = (((h - 2) * 256) / 8) | 0;
  e = e < 0 ? 0 : e > 256 ? 256 : e;
  let g = (((h - 5) * 256) / 6) | 0;
  g = g < 0 ? 0 : g > 256 ? 256 : g;
  for (let c = 0; c < 3; c++) {
    for (let v = 0; v < 4; v++) HDT[(v * 16 + h) * 3 + c] = (HEAD[v * 3 + c] * sh) >> 8;
    for (let p = 0; p < 16; p++) {
      SHT[(p * 16 + h) * 3 + c] = (SHIRT[p * 3 + c] * ss) >> 8;
      EXT[(p * 16 + h) * 3 + c] = FLOOR[c] + ((((SHIRT[p * 3 + c] * 243) >> 8) - FLOOR[c]) * e >> 8);
    }
    HNT[h * 3 + c] = FLOOR[c] + (((HAND[c] - FLOOR[c]) * g) >> 8);
  }
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(n) {
  let h = Math.imul(n ^ 0x2c1b3c6d, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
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

// the seats' path, scratch
const PX = new Int32Array(140);
const PY = new Int32Array(140);
const PC = new Int32Array(140);
const CM = new Int32Array(4);
let NP = 0;

function newState() {
  return {
    kq: -99, rows: 0, fq: -1, salt: 0, ns: 0,
    lavg4: 6000, hold: 560000, hf: 256,
    TTAB: new Int32Array(NB + 1), DAB: new Int32Array(NB + 1), ttot: 1, dlap: 1,
    SPD: new Int32Array(NB), RESP: new Int32Array(NB), HM: new Int32Array(NB), AW: new Int32Array(NB),
    SB: new Uint8Array(MAXS), SR: new Uint16Array(MAXS), SJ: new Uint8Array(MAXS), SP: new Uint8Array(MAXS), SI: new Uint16Array(MAXS), MK: new Int32Array(32),
    POSE: new Uint8Array(MAXS), LIVE: new Uint16Array(MAXS),
    MAP: new Uint16Array(W * H),
    // fronts: origin bin, nominal time run, nominal time it ends, strength at birth, speed (Q10), alive
    fo: new Int32Array(NF), ft: new Int32Array(NF), fe: new Int32Array(NF), fs: new Int32Array(NF), fm: new Int32Array(NF), fa: new Uint8Array(NF), fz: new Int32Array(NF), serial: 0,
    timer: 0, rolled: false, fc: 0,
    // clocks, 32-bit
    oG: 0x1b873593, oI: 0x2545f491, oB: 0, oM: 0,
    KV: new Int32Array(3 * LC * LRW), LR: new Int32Array(3 * H * LC),
  };
}

// is the point (dx, dy) from the centre, Q4, inside the rounded rectangle of half sides A, B and corner radii Rx, Ry
function inside(dx, dy, A, B, Rx, Ry) {
  if (dx > A || dy > B) return false;
  const u = dx - (A - Rx);
  const v = dy - (B - Ry);
  if (u <= 0 || v <= 0) return true;
  return u * u * Ry * Ry + v * v * Rx * Rx <= Rx * Rx * Ry * Ry;
}

function addPt(x, y) {
  PX[NP] = x;
  PY[NP] = y;
  if (NP) {
    const dx = x - PX[NP - 1];
    const dy = y - PY[NP - 1];
    PC[NP] = PC[NP - 1] + isqrt((dx * dx + dy * dy) << 8);
  } else PC[0] = 0;
  NP++;
}

function arcPts(ccx, ccy, Rx, Ry, a0, j) {
  for (let i = 1; i <= 32; i++) {
    const a = a0 + i * 8;
    addPt(ccx + ((Rx * SIN[(a + 256) & 1023]) >> 14), ccy + ((Ry * SIN[a & 1023]) >> 14));
    if (i === 16) CM[j] = PC[NP - 1];
  }
}

// the closed path of one row of seats from the top middle, clockwise, in Q4; returns its length in Q8
function buildPath(A, B, Rx, Ry) {
  const cx = 512, cy = 1024, sx = A - Rx, sy = B - Ry;
  NP = 0;
  addPt(cx, cy - B);
  addPt(cx + sx, cy - B);
  arcPts(cx + sx, cy - sy, Rx, Ry, 768, 0);
  addPt(cx + A, cy + sy);
  arcPts(cx + sx, cy + sy, Rx, Ry, 0, 1);
  addPt(cx - sx, cy + B);
  arcPts(cx - sx, cy + sy, Rx, Ry, 256, 2);
  addPt(cx - A, cy - sy);
  arcPts(cx - sx, cy - sy, Rx, Ry, 512, 3);
  addPt(cx, cy - B);
  return PC[NP - 1];
}

// the stand: the seats' cells, the pitch and its lines, the concourse
function buildBowl(st, kq, rows) {
  // the outer edge's corner radii by Bowl: ellipse, oval, rounded rectangle, rectangle (Q4)
  const KRX = [496, 496, 288, 112];
  const KRY = [1008, 544, 288, 112];
  const i = (kq + 8) >> 3 > 2 ? 2 : (kq + 8) >> 3;
  const f = kq + 8 - 8 * i;
  const RX = KRX[i] + (((KRX[i + 1] - KRX[i]) * f) >> 3);
  const RY = KRY[i] + (((KRY[i + 1] - KRY[i]) * f) >> 3);
  const gapHalf = kq > 8 ? ((kq - 8) * 144) >> 3 : 0;
  const A = 496, B = 1008;
  const MAP = st.MAP;

  // the pitch: inside the last row and a LED of boards
  const dF = 48 * rows + 16;
  const Af = A - dF, Bf = B - dF;
  const Rxf = RX - dF < 32 ? 32 : RX - dF, Ryf = RY - dF < 32 ? 32 : RY - dF;
  const t1 = Af - 32, t2 = Bf - 32;
  const t1x = Rxf - 32 < 32 ? 32 : Rxf - 32, t1y = Ryf - 32 < 32 ? 32 : Ryf - 32;
  const u1 = Af - 64, u2 = Bf - 64;
  const u1x = Rxf - 64 < 32 ? 32 : Rxf - 64, u1y = Ryf - 64 < 32 ? 32 : Ryf - 64;
  const touch = Af >= 160;
  const half = Af >= 128;
  let rc = (Af >> 4) - 5;
  rc = rc > 14 ? 14 : rc;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = Math.abs(x * 16 + 8 - 512);
      const dy = Math.abs(y * 16 + 8 - 1024);
      let kind, shade = 0;
      if (!inside(dx, dy, A, B, RX, RY)) {
        kind = 0;
        // the nearest corner lamp's glow, 20 LED across
        const ex = 512 - dx, ey = 1024 - dy;
        const dd = isqrt((ex * ex + ey * ey) >> 8);
        shade = dd < 20 ? 7 - ((dd * 7) / 20 | 0) : 0;
      } else if (!inside(dx, dy, Af, Bf, Rxf, Ryf)) kind = 1;
      else {
        kind = ((y >> 3) & 1) ? 3 : 2;
        const inT = inside(dx, dy, t1, t2, t1x, t1y);
        if (touch && inT && !inside(dx, dy, u1, u2, u1x, u1y)) kind = 4;
        if (half && inT && (y === 63 || y === 64)) kind = 4;
        if (rc >= 7) {
          const d2 = dx * dx + dy * dy;
          if (d2 < rc * rc * 256 && d2 >= (rc - 2) * (rc - 2) * 256) kind = 4;
        }
      }
      MAP[y * W + x] = NONE | (kind << 10) | (shade << 13);
    }

  // the seats, row by row from the outside in
  let ns = 0;
  let ltot = 0;
  for (let r = 0; r < rows; r++) {
    const d = 24 + 48 * r;
    const Ar = A - d, Br = B - d;
    const Rxr = RX - d < 32 ? 32 : RX - d, Ryr = RY - d < 32 ? 32 : RY - d;
    const L8 = buildPath(Ar, Br, Rxr, Ryr);
    ltot += L8;
    const n = ((L8 + 384) / 768) | 0;
    let seg = 0;
    for (let k = 0; k < n; k++) {
      const dist = (((2 * k + 1) * L8) / (2 * n)) | 0;
      while (seg < NP - 2 && PC[seg + 1] <= dist) seg++;
      // where the seat sits and which way it faces: the pitch is to the left of the way the path runs
      const sl = PC[seg + 1] - PC[seg];
      const dxs = PX[seg + 1] - PX[seg];
      const dys = PY[seg + 1] - PY[seg];
      const xq = PX[seg] + (sl ? ((dxs * (dist - PC[seg])) / sl) | 0 : 0);
      const yq = PY[seg] + (sl ? ((dys * (dist - PC[seg])) / sl) | 0 : 0);
      let hidden = false;
      if (gapHalf) for (let j = 0; j < 4; j++) if (Math.abs(dist - CM[j]) < gapHalf * 16) hidden = true;
      if (hidden) continue;
      const nx = -dys, ny = dxs;
      let fx = 0, fy = 0;
      if (Math.abs(nx) > Math.abs(ny)) fx = nx > 0 ? 1 : -1;
      else fy = ny > 0 ? 1 : -1;
      const tx = fy, ty = -fx;
      const bin = (((2 * k + 1) * 128) / n) | 0;
      const s = ns++;
      // this seat's own draws: delay, hold, shirt, head, murmur phase
      const h0 = hash(Math.imul(k + 1, 0x9e3779b1) ^ Math.imul(r + 1, 0x85ebca6b) ^ st.salt);
      const h1 = hash(h0 + 0x68e31da4);
      const a = h0 & 1023, b = (h0 >>> 10) & 1023;
      st.SB[s] = bin;
      st.SR[s] = 156 + ((((a * b) >> 10) * 1250) >> 10) + r * 70;
      st.SJ[s] = (h0 >>> 20) & 255;
      const r1 = h1 & 255;
      let pal;
      if (r1 < st.HM[bin]) pal = (h1 >>> 8) & 1;
      else if (r1 < st.HM[bin] + st.AW[bin]) pal = 2 + ((h1 >>> 8) & 1);
      else pal = 4 + ((((h1 >>> 9) & 1023) * 12) >> 10);
      st.SP[s] = pal | (((h1 >>> 20) & 3) << 4);
      st.SI[s] = (h1 >>> 22) & 1023;
      // the cell: head in the middle, shoulders, torso, and the arms and hands that only show when standing
      const cx = xq >> 4, cy = yq >> 4;
      for (let v = 0; v < 3; v++)
        for (let u = 0; u < 3; u++) {
          const role = v === 0 ? (u === 1 ? 2 : 3) : v === 1 ? (u === 1 ? 0 : 1) : u === 1 ? 1 : 2;
          const wx = cx + (u - 1) * tx + (1 - v) * fx;
          const wy = cy + (u - 1) * ty + (1 - v) * fy;
          if (wx < 0 || wx >= W || wy < 0 || wy >= H) continue;
          const m = MAP[wy * W + wx];
          if ((m & 1023) === NONE || ((m >> 10) & 7) > role) MAP[wy * W + wx] = s | (role << 10);
        }
    }
  }
  st.ns = ns;
  st.lavg4 = (ltot / rows / 16) | 0;
}

// the time a front takes to cross each bin and what it loses there
function buildTables(st, fq) {
  const TTAB = st.TTAB, DAB = st.DAB, SPD = st.SPD, RESP = st.RESP;
  TTAB[0] = 0;
  for (let b = 0; b < NB; b++) TTAB[b + 1] = TTAB[b] + Math.floor((1000000 * st.lavg4) / (16 * VB * SPD[b]));
  st.ttot = TTAB[NB];
  let dlap = 5600 - 78 * fq;
  dlap = dlap < 700 ? 700 : dlap;
  st.dlap = dlap;
  let wtot = 0;
  for (let b = 0; b < NB; b++) wtot += 320 - RESP[b];
  let wc = 0;
  DAB[0] = 0;
  for (let b = 0; b < NB; b++) {
    wc += 320 - RESP[b];
    DAB[b + 1] = Math.floor((dlap * wc) / wtot);
  }
}

// the warmth, speed and colours of each bin, from the zone table, linearly between zone centres
function buildBins(st) {
  for (let b = 0; b < NB; b++) {
    const u = 2 * b - 15 + 32;
    const z0 = ((u >> 5) - 1) & 15, z1 = (u >> 5) & 15, fr = u & 31;
    st.RESP[b] = ZRESP[z0] + (((ZRESP[z1] - ZRESP[z0]) * fr) >> 5);
    st.SPD[b] = ZSPD[z0] + (((ZSPD[z1] - ZSPD[z0]) * fr) >> 5);
    st.HM[b] = ZHOME[z0] + (((ZHOME[z1] - ZHOME[z0]) * fr) >> 5);
    st.AW[b] = ZAWAY[z0] + (((ZAWAY[z1] - ZAWAY[z0]) * fr) >> 5);
  }
}

// how far a front born at bin o with strength s0 gets, as a nominal time
function endOf(st, o, s0) {
  const TTAB = st.TTAB, DAB = st.DAB;
  let dsum = 0, time = 0;
  const cap = LAPS * st.ttot;
  for (let step = 0; step < LAPS * NB; step++) {
    const b = (o + step) & 255;
    const dd = DAB[b + 1] - DAB[b];
    const tt = TTAB[b + 1] - TTAB[b];
    if (dsum + dd >= s0) return Math.min(cap, time + (dd ? Math.floor((tt * (s0 - dsum)) / dd) : 0));
    dsum += dd;
    time += tt;
  }
  return cap;
}

function spawn(st, fq) {
  const rA = rnd32(), rB = rnd32(), rC = rnd32(), rD = rnd32(), rE = rnd32();
  let o;
  if (rA >>> 28 < 9) o = (((rA >>> 20) & 1 ? 128 : 0) + Math.floor((rB * 25) / 4294967296) - 12) & 255;
  else o = rB >>> 24;
  const mq = 870 + (((rC >>> 22) * 370) >> 10);
  let s0 = 1300 + 38 * fq + (((rD >>> 20) * 900) >> 12);
  s0 = s0 > 4095 ? 4095 : s0;
  let slot = -1;
  for (let f = 0; f < NF; f++) if (!st.fa[f]) { slot = f; break; }
  if (slot >= 0) {
    st.fa[slot] = 1;
    st.fo[slot] = o;
    st.ft[slot] = 0;
    st.fm[slot] = mq;
    st.fs[slot] = s0;
    st.fe[slot] = endOf(st, o, s0);
    st.fz[slot] = ++st.serial;
  }
  st.timer = (((1800000 - fq * 19000) >> 4) * (512 + (rE >>> 22))) >> 6;
}

function stepFronts(st, us, fq) {
  const gs = 1024 + ((SIN[st.oG >>> 22] * 72) >> 14);
  let adv = 0;
  for (let f = 0; f < NF; f++) {
    if (!st.fa[f]) continue;
    const mqe = (st.fm[f] * gs) >> 10;
    st.ft[f] += (us * mqe) >> 10;
    if (st.ft[f] >= st.fe[f] + TAIL) st.fa[f] = 0;
    else if (st.ft[f] < st.fe[f]) adv++;
  }
  st.timer -= us;
  if (st.timer <= 0) {
    const cap = 1 + ((fq * 3 + 63) >> 6);
    if (adv < cap) spawn(st, fq);
    else st.timer = 500000;
  }
  if (adv === 0 && st.timer > 600000) st.timer = 600000;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  st.salt = rnd32() | 0;
  buildBins(st);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let kq = Math.floor(kv[0] * 8 + 0.5);
  kq = kq < -8 ? -8 : kq > 16 ? 16 : kq;
  let fq = Math.floor(kv[1] * 16 + 0.5);
  fq = fq < 0 ? 0 : fq > 64 ? 64 : fq;
  let hq = Math.floor(kv[2] * 8 + 0.5);
  hq = hq < -8 ? -8 : hq > 8 ? 8 : hq;
  let rows = Math.floor(kv[3] + 0.5);
  rows = rows < 3 ? 3 : rows > 8 ? 8 : rows;
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  let tabs = false;
  if (kq !== st.kq || rows !== st.rows) {
    st.kq = kq;
    st.rows = rows;
    buildBowl(st, kq, rows);
    tabs = true;
  }
  if (tabs || fq !== st.fq) {
    st.fq = fq;
    buildTables(st, fq);
  }
  st.hold = 1000000 + hq * 120000;
  st.hf = 77 + (hq + 8) * 22;

  st.oG = (st.oG + Math.imul(us, 330)) >>> 0;
  st.oI = (st.oI + Math.imul(us, 2260)) >>> 0;
  st.oB = (st.oB + Math.imul(us, 15032)) >>> 0;
  st.oM = (st.oM + us) >>> 0;
  if (!st.rolled) {
    st.rolled = true;
    for (let i = 0; i < 600; i++) stepFronts(st, 33333, fq);
  }
  stepFronts(st, us, fq);
  st.fc++;
  poses(st, fq);
  lights(st);
}

// every seat's degree of standing, 0..15, from the fronts and the murmur
function poses(st, fq) {
  const ns = st.ns, POSE = st.POSE, LIVE = st.LIVE, SB = st.SB, SR = st.SR, SJ = st.SJ, SI = st.SI;
  const TTAB = st.TTAB, DAB = st.DAB, ttot = st.ttot, dlap = st.dlap, hold = st.hold, hf = st.hf;
  // how lively each stretch of the stands is: knots every 8 bins round the ring, new ones every 2.1 s, blended in time
  const MK = st.MK, slot = st.oM >>> 21, ft = (st.oM >>> 13) & 255;
  for (let i = 0; i < 32; i++) {
    const k0 = Math.imul(i + 1, 0x85ebca6b) ^ st.salt;
    const a = hash(Math.imul(slot, 0x9e3779b1) ^ k0) >>> 24;
    const b = hash(Math.imul(slot + 1, 0x9e3779b1) ^ k0) >>> 24;
    MK[i] = a + (((b - a) * ft) >> 8);
  }
  const iph = st.oI >>> 22;
  const mur = 6 + (fq >> 2);
  for (let s = 0; s < ns; s++) {
    const bin = SB[s], i0 = bin >> 3;
    const v = MK[i0] + (((MK[(i0 + 1) & 31] - MK[i0]) * (bin & 7)) >> 3);
    const h = v > 150 ? (((v - 150) * mur) >> 8) + ((SIN[(iph + SI[s]) & 1023] + 16384) >> 14) - 1 : 0;
    POSE[s] = h < 0 ? 0 : h;
    LIVE[s] = 40 + ((v * 216) >> 8);
  }
  for (let f = 0; f < NF; f++) {
    if (!st.fa[f]) continue;
    const o = st.fo[f], tau = st.ft[f], s0 = st.fs[f];
    const to = TTAB[o], dofs = DAB[o];
    const rinv = (1048576 / st.fm[f]) | 0;
    const zk = Math.imul(st.fz[f], 0x9e3779b1) ^ st.salt;
    for (let s = 0; s < ns; s++) {
      const b = SB[s];
      let d = tau - (TTAB[b] - to + (b < o ? ttot : 0));
      if (d < 0) continue;
      let lap = 0;
      while (d >= ttot) {
        d -= ttot;
        lap++;
      }
      if (d >= WINMAX) continue;
      const sp = s0 - (DAB[b] - dofs + (b < o ? dlap : 0)) - lap * dlap;
      if (sp <= 0) continue;
      const t = ((((d >> 4) * rinv) >> 6)) - (SR[s] << 8);
      if (t < 0) continue;
      const hs = hold + (((SJ[s] - 128) * hold) >> 9);
      let p8;
      if (t < RISE) p8 = SM[t >> 11];
      else if (t < RISE + hs) p8 = 256;
      else {
        const u = t - RISE - hs;
        if (u >= FALL) continue;
        p8 = 256 - SM[u >> 12];
      }
      const pf = hash(Math.imul(s, 0x85ebca6b) ^ zk) >>> 24;
      let amp = ((((sp * 140) >> 10) * ((LIVE[s] * pf * 5) >> 10)) >> 8) * hf >> 8;
      amp = amp > 255 ? 255 : amp;
      const h = (p8 * amp) >> 12;
      if (h > POSE[s]) POSE[s] = h;
    }
  }
  // at high Fever the ones standing bounce
  if (fq > 32) {
    const bq = ((fq - 32) * 3) >> 5;
    const ph = st.oB >>> 22;
    for (let s = 0; s < ns; s++) {
      let h = POSE[s];
      if (h >= 8) {
        h += (SIN[(ph + SI[s]) & 1023] * bq) >> 14;
        POSE[s] = h < 0 ? 0 : h > 15 ? 15 : h;
      }
    }
  }
  // the hands glitter on the ones standing (bit 16) and cameras flash in the seats (bit 32)
  const fr = st.fc >> 1;
  for (let s = 0; s < ns; s++) {
    const hh = hash(Math.imul(s, 0x9e3779b1) ^ Math.imul(fr, 0x85ebca6b));
    if (POSE[s] >= 8 && hh >>> 29 === 0) POSE[s] |= 16;
    if (((hh >>> 8) & 1023) < FLASH) POSE[s] |= 32;
  }
}

// the floodlights' unevenness: a lattice of knots 16 LED apart that change every 4.2 s, three of them (red, green, blue) at each, a row of the picture at a time
function lights(st) {
  const slot = st.oM >>> 22, ft = (st.oM >>> 14) & 255;
  const KV = st.KV;
  for (let j = 0; j < LRW; j++)
    for (let i = 0; i < LC; i++)
      for (let c = 0; c < 3; c++) {
        const k0 = Math.imul((j * LC + i) * 3 + c + 1, 0x85ebca6b) ^ 0x3c6ef372 ^ st.salt;
        const a = hash(Math.imul(slot, 0x9e3779b1) ^ k0) >>> 24;
        const b = hash(Math.imul(slot + 1, 0x9e3779b1) ^ k0) >>> 24;
        KV[(j * LC + i) * 3 + c] = a + (((b - a) * ft) >> 8);
      }
  const LR = st.LR, L3 = LC * 3;
  for (let y = 0; y < H; y++) {
    const g = (y >> LG) * L3, fy = y & ((1 << LG) - 1);
    for (let i = 0; i < L3; i++) LR[y * L3 + i] = KV[g + i] + (((KV[g + L3 + i] - KV[g + i]) * fy) >> LG);
  }
}

// concourse, stand floor, light stripe of the pitch, dark stripe, white line
const BGC = [22, 24, 38, 18, 20, 32, 24, 98, 38, 16, 78, 30, 176, 206, 180];

export function draw(display, params) {
  if (!params.st || params.st.kq === -99) update(0, null, params);
  const st = params.st;
  const MAP = st.MAP, POSE = st.POSE, SP = st.SP;
  const LR = st.LR;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const m = MAP[y * W + x];
      const q = (y * LC + (x >> LG)) * 3, fx = x & ((1 << LG) - 1);
      const nr = LR[q] + (((LR[q + 3] - LR[q]) * fx) >> LG);
      const ng = LR[q + 1] + (((LR[q + 4] - LR[q + 1]) * fx) >> LG);
      const nb = LR[q + 2] + (((LR[q + 5] - LR[q + 2]) * fx) >> LG);
      const pit = (m & 1023) === NONE && ((m >> 10) & 7) >= 2;
      const nr2 = pit ? (nr * 3 + ng) >> 2 : nr, nb2 = pit ? (nb * 3 + ng) >> 2 : nb;
      const l0 = pit ? PITCH0 : LIGHT0, la = pit ? PITCHA : LIGHTA;
      const lr = l0 + ((nr2 * la) >> 8), lg = l0 + ((ng * la) >> 8), lb = l0 + ((nb2 * la) >> 8);
      const seat = m & 1023;
      let r, g, b;
      if (seat === NONE) {
        const kind = (m >> 10) & 7;
        const o = kind * 3;
        r = BGC[o];
        g = BGC[o + 1];
        b = BGC[o + 2];
        if (kind === 0) {
          const sh = m >> 13;
          r += sh * 5;
          g += sh * 5;
          b += sh * 4;
        }
      } else {
        const role = (m >> 10) & 7;
        const pv = POSE[seat];
        const h = pv & 15;
        const sp = SP[seat];
        let o;
        if (pv & 32 && role < 2) {
          r = 255; g = 250; b = 232;
        } else if (role === 0) {
          o = (((sp >> 4) * 16) + h) * 3;
          r = HDT[o]; g = HDT[o + 1]; b = HDT[o + 2];
        } else if (role === 1) {
          o = (((sp & 15) * 16) + h) * 3;
          r = SHT[o]; g = SHT[o + 1]; b = SHT[o + 2];
        } else if (role === 2) {
          o = (((sp & 15) * 16) + h) * 3;
          r = EXT[o]; g = EXT[o + 1]; b = EXT[o + 2];
        } else {
          let hh = h + (pv & 16 ? 4 : 0);
          hh = hh > 15 ? 15 : hh;
          o = hh * 3;
          r = HNT[o]; g = HNT[o + 1]; b = HNT[o + 2];
        }
      }
      r = (r * lr) >> 8;
      g = (g * lg) >> 8;
      b = (b * lb) >> 8;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
