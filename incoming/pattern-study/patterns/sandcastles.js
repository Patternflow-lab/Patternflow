// ===== Patternflow pattern =====
// Title:   Sandcastles
// Family:  sandcastle
// Idea:    Buckets of damp sand turned out on a beach stand as towers with walls and a moat because a little water holds the grains together, until the rising tide's swash runs into them, soaks the sand past the wetness that holds it and eats the walls from the seaward side, so the towers slump into the beach and the moat fills, and when the tide falls the builders put up the next castle somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-19
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: D. J. Hornbaker, R. Albert, I. Albert, A.-L. Barabási and P. Schiffer, What keeps sandpiles standing?, Nature 387 (1997); M. Pakpour, M. Habibi, P. Møller and D. Bonn, How to construct the perfect sandcastle, Scientific Reports 2 (2012); original, pattern round 612
// Round:   612
// ===============================
// @matrix 64x128
// @knobs Damp=-1..1, Buckets=0..4, Sea=-1..1, Wind=-1..1
//
// Knob 1: Damp. How much water the builders mix into their sand. At -1 it is dry and every tower runs down into a soft cone at the angle of repose; in the middle it is damp enough to hold a bucket's shape, crenels and all; at 1 the whole beach is soaked dark and they dribble it from their fists into tall drip spires.
// Knob 2: Buckets. How many buckets go into one castle, from a single tower in its moat to five towers walled in a ring round a keep. Turning it makes the builders put the newest castle up again with that many.
// Knob 3: Sea. How big the waves are and how far the tide goes in and out. At -1 the sea laps a few rows up the sand and only nibbles the moat; at 1 bores run thirty rows up the beach, pour over the walls and take a castle in a few waves, and the high tide drowns the whole castle field.
// Knob 4: Wind. At -1 a still day under a clear sky, the sea glassy; in the middle a breeze herds cloud shadows over the beach and lays faint ripples in the dry sand; at 1 a gale drives the clouds over fast, whitecaps break all over the sea and the dry sand is ribbed.
//
// The beach is seen from straight above, the sea at the top, the sand rising gently toward the
// bottom, the sun low over the sea at the upper left so every tower throws a long shadow up the
// beach. Every LED holds the height of the sand above the beach, and the sand holds its slope by
// how wet it is: dry sand runs down to about 30 degrees, damp sand holds a wall nearly upright
// because the water bridges between the grains pull them together, and soaked sand flows flat
// again (Hornbaker and others, 1997). Wherever a step between two LEDs is steeper than the wetness
// of the higher one allows, sand slides down it, so a tower stands, crumbles, or slumps by the
// water in it alone.
//
// The tide rises and falls on two slow swings that never come round together, and the water
// table rises with it, so a moat fills from below before the sea reaches it. Every few seconds a
// wave rolls in across the shallows, breaks white and runs up the sand as a thin sheet with a
// lacy front, then drains back. The sheet flows round whatever stands higher than it is deep and
// into the moat behind, and wherever it runs it soaks the sand, scours the castle sand under it
// and undercuts the walls it runs against, carrying the sand up the beach and back down again.
// The wet sand it leaves dries pale over half a minute. Builders nobody sees put up a new castle
// when the tide turns to fall and fewer than two stand: towers turned out one bucket at a time,
// walls patted between them, then the moat dug round, with a causeway left on the landward side.
// Now and then a wave far bigger than the others runs right over a castle.
//
// Cloud shadows drift over the sea and the sand as fast as the wind drives them, and the wind
// lays ripples in the dry sand that vanish where the sand is wet. Wet sand glistens where the air
// reaches it. Under the sea or a wave's sheet it is only dark, and the sheet is as thin at the
// shoreline as the sea beside it.
//
// The device twin, sandcastles.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's in integers, distances are exact integer square roots, and the random generator is
// a xorshift seeded from two 32-bit draws.

const W = 64, H = 128, N = W * H;
const TICK = 33333; // 30 ticks a second
const NWV = 4; // wave slots
const NC = 2; // castle slots
const TL0 = 88; // the tide's middle, Q8 of height: the shoreline at row 44
const PRE = 750; // ticks the beach runs before the panel opens
const SPH = 47320; // how far the swell moves a tick, Q10 of 1024 a wavelength
const VSEA = 104; // how fast a crest comes in over the shallows, Q8 rows a tick
const DROP = 260; // how far a shadow sinks each LED it reaches down and across, Q8
const SHD = 176; // the light left in a shadow, Q8
const DP1 = 1193046, DP2 = 1961172; // the tide's two swings, a turn in 3600 and in 2190 ticks
const P1OPEN = 644245094, P2OPEN = 343597384; // where they stand when the panel opens: 0.15 and 0.08 of a turn

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);

// floor(sqrt(n)) for n under 2^31, bit by bit
function isqrt(v) {
  let r = 0, b = 1 << 30;
  while (b > v) b >>>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >>> 1) + b;
    } else r >>>= 1;
    b >>>= 2;
  }
  return r;
}

// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

const A_DAMP = [6, 105, 150]; // the wetness the builders keep their sand at, of 255
const A_RUN = [1024, 4096, 9728]; // how far a wave runs up, Q8 rows
const A_SHEET = [100, 260, 600]; // how deep its sheet gets, Q8 of height
const A_GAP = [210, 165, 130]; // ticks between waves, at least
const A_JIT = [120, 100, 80]; // and up to this many more
const A_ERODE = [6, 12, 24]; // how hard the sheet scours
const A_SURF = [1280, 3584, 6656]; // how far out the waves break, Q8 rows
const A_BEACH = [0, 36, 190]; // how damp the sand stays however long the sun has had it, of 255
const A_TABLE = [384, 128, 40]; // how fast the damp thins out up the beach from the waterline, Q8 of height
const A_TIDE = [100, 400, 900]; // how far the tide swings either side of its middle, Q8 of height
// the wind
const A_CLT = [330, 140, 60]; // where the cloud field starts to throw shade, of 255
const A_CLA = [84, 84, 120]; // and the light a cloud takes at most, Q8
const A_CDX = [1, 3, 10], A_CDY = [0, 1, 3]; // how far the clouds go a tick, Q8 LEDs along the beach and up it
const A_WCAP = [-40, -40, 80]; // how many of the swell's crests break white, of 255, none below 0
const A_RIPW = [0, 72, 220]; // how deep the ripples it lays in dry sand are, Q8

// sine, Q14, 1024 steps a turn: Bhaskara I's approximation, in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const p = i * (512 - i);
  const v = Math.floor((65536 * p) / (327680 - p));
  SIN[i] = v;
  SIN[i + 512] = -v;
}

// the bare beach, Q8 of height: below the tide's middle at the top, rising toward the bottom
const BASE = new Int32Array(H);
for (let y = 0; y < H; y++) BASE[y] = (y - 40) * 22;

// the steepest step sand of each wetness holds between two LEDs, Q8 of height: dry sand at its
// angle of repose, damp sand nearly upright, soaked sand nearly flat
const CRP = [
  [0, 170],
  [28, 640],
  [58, 1500],
  [160, 1500],
  [196, 900],
  [228, 330],
  [255, 70],
];
const CR = new Int32Array(256);
for (let i = 0, k = 0; i < 256; i++) {
  while (i > CRP[k + 1][0]) k++;
  CR[i] = CRP[k][1] + tdiv((CRP[k + 1][1] - CRP[k][1]) * (i - CRP[k][0]), CRP[k + 1][0] - CRP[k][0]);
}

// sunlight on a slope, Q8 with flat sand at 256: slopes in eighths of an LED per LED, the sun low
// at the upper left
const LAM = new Int32Array(63 * 63);
for (let qy = -31; qy <= 31; qy++)
  for (let qx = -31; qx <= 31; qx++) {
    const dot = tdiv(159 * qx + 159 * qy + 984, isqrt(qx * qx + qy * qy + 64));
    const v = 104 + tdiv(dot * 152, 123);
    LAM[(qy + 31) * 63 + qx + 31] = v < 84 ? 84 : v > 330 ? 330 : v;
  }

// a wave's run up the sand and back over its life, Q8: up in the first 90 of 256, back in the rest
const SW = new Int32Array(256);
for (let i = 0; i < 256; i++) SW[i] = i < 90 ? (256 * SIN[tdiv(i * 256, 90)]) >> 14 : (256 * SIN[256 + tdiv((i - 90) * 256, 166)]) >> 14;

// water by depth, every 32 of Q8 height: how much of the sand shows through it, and its colour times
// how much of it there is
const WI = new Int32Array(64), WR = new Int32Array(64), WG = new Int32Array(64), WB = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  const d = i * 32;
  let a = 110 + (d >> 1);
  if (a > 256) a = 256;
  WI[i] = 256 - a;
  if (d < 512) {
    WR[i] = (30 + tdiv((16 - 30) * d, 512)) * a;
    WG[i] = (118 + tdiv((84 - 118) * d, 512)) * a;
    WB[i] = (128 + tdiv((118 - 128) * d, 512)) * a;
  } else {
    const e = d > 1536 ? 1024 : d - 512;
    WR[i] = (16 + tdiv((8 - 16) * e, 1024)) * a;
    WG[i] = (84 + tdiv((46 - 84) * e, 1024)) * a;
    WB[i] = (118 + tdiv((92 - 118) * e, 1024)) * a;
  }
}

// a fixed generator for the grain of the sand and the lace of the foam, the same as the device's
let trs = 0x9e3779b9;
function trnd() {
  let x = trs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  trs = x >>> 0;
  return trs;
}
const GR = new Int32Array(1024); // grain, -7..7, a 32 by 32 tile
const NZ = new Int32Array(1024); // foam lace thresholds, 0..255
for (let i = 0; i < 1024; i++) GR[i] = (trnd() % 15) - 7;
for (let i = 0; i < 1024; i++) NZ[i] = trnd() & 255;
// the clouds: a 32 by 32 field of 16-LED cells, eased between them
const CLD = new Int32Array(1024), SS = new Int32Array(256);
for (let i = 0; i < 1024; i++) CLD[i] = trnd() & 255;
for (let i = 0; i < 256; i++) SS[i] = (i * i * (768 - 2 * i)) >> 16;

const DRY = [214, 190, 150];
const WET = [120, 100, 80];
const SHEEN = [150, 170, 180];
const FOAM = [236, 242, 238];
// the sand's colour at each wetness, glazed where it is soaked
const SR = new Int32Array(256), SG = new Int32Array(256), SB = new Int32Array(256);
for (let w = 0; w < 256; w++) {
  let r = DRY[0] + (((WET[0] - DRY[0]) * w) >> 8);
  let g = DRY[1] + (((WET[1] - DRY[1]) * w) >> 8);
  let b = DRY[2] + (((WET[2] - DRY[2]) * w) >> 8);
  if (w > 224) {
    const k = (w - 224) << 3;
    r += ((SHEEN[0] - r) * k) >> 8;
    g += ((SHEEN[1] - g) * k) >> 8;
    b += ((SHEEN[2] - b) * k) >> 8;
  }
  SR[w] = r;
  SG[w] = g;
  SB[w] = b;
}
// the glaze taken off again, from the blue, where a wave's sheet runs over glazed sand
const UR = new Int32Array(32), UG = new Int32Array(32), UB = new Int32Array(32);
for (let i = 0; i < 32; i++) {
  UR[i] = tdiv(SR[224] * 256, SB[224 + i]);
  UG[i] = tdiv(SG[224] * 256, SB[224 + i]);
  UB[i] = tdiv(SB[224] * 256, SB[224 + i]);
}

function newState() {
  return {
    init: 0,
    acc: 0,
    rs: 1,
    t: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    nb: 3,
    E: new Int16Array(N), // castle sand above the bare beach, Q8 of height; under it, dug out
    WT: new Uint8Array(N), // how wet the sand is, 0 dry to 255 soaked
    FO: new Uint8Array(N), // foam left on the sand
    CV: new Uint8Array(N), // under a wave's sheet this tick
    TG: new Int16Array(N), // the castle being built: its sand
    OR: new Int16Array(N), // and the tick of its building each LED goes up at, -1 none
    p1: 0,
    p2: 0,
    sph: 0, // the swell's phase, Q10 of 1024 a wavelength
    tl: TL0, // the water's level, Q8 of height
    tlp: TL0, // and as it was 32 ticks ago
    // the ripples the wind leaves in dry sand, -127..127; the row the light on the sand is next lit
    // again from after the wind knob turns, and the knob as it was
    RP: new Int8Array(N),
    rr: H,
    sr: 0, // the last row under the tide when the sand was last lit
    pk4: 0,
    ys8: 44 << 8, // the shoreline, Q8 rows
    // the swash this tick, per column: its front, Q8 rows, -1 none; its sheet's depth; going up
    FR8: new Int32Array(W),
    DM: new Int32Array(W),
    UP: new Int32Array(W),
    cy0: 0,
    cy1: -1,
    // waves: arrival tick, run-up, life in ticks, front's lobes, their number, slant, sheet depth
    WON: new Int32Array(NWV),
    WAT: new Int32Array(NWV),
    WRU: new Int32Array(NWV),
    WD: new Int32Array(NWV),
    WP: new Int32Array(NWV),
    WK: new Int32Array(NWV),
    WS: new Int32Array(NWV),
    WM: new Int32Array(NWV),
    wn: 0, // ticks to the next wave
    // castles: standing, middle, towers, moat's radius, sand when built, tick built
    CON: new Int32Array(NC),
    CX: new Int32Array(NC),
    CY: new Int32Array(NC),
    CN: new Int32Array(NC),
    CM: new Int32Array(NC),
    CV0: new Int32Array(NC),
    CT: new Int32Array(NC),
    // the build: on, which slot, its tick, last tick, its box, the wetness of its sand
    bon: 0,
    bsl: 0,
    bt: 0,
    bmax: 0,
    bx0: 0,
    bx1: 0,
    by0: 0,
    by1: 0,
    bnext: 0,
    // the box sand can slide in
    sx0: 0,
    sx1: -1,
    sy0: 0,
    sy1: -1,
    // where the cloud field stands, Q8 LEDs, drifting
    cox: 0,
    clt: 140, // where the clouds throw shade, and how much
    cla: 84,
    coy: 0,
    // where the sand changed: the slide looks again between columns MA and MB of each row (OA and OB
    // once it has looked there one tick, NA and NB for the next tick), the frame lights it again
    // between columns DA and DB
    MA: new Int32Array(H + 1).fill(W),
    MB: new Int32Array(H + 1).fill(-1),
    OA: new Int32Array(H + 1).fill(W),
    OB: new Int32Array(H + 1).fill(-1),
    NA: new Int32Array(H + 1).fill(W),
    NB: new Int32Array(H + 1).fill(-1),
    FF: new Uint8Array(H), // rows with foam on them
    DA: new Int32Array(H + 1).fill(W),
    DB: new Int32Array(H + 1).fill(-1),
    DC: new Uint8Array(H + 1), // rows whose shade the clouds have moved on
    // the sand as last lit: its colour in the sun, the shade over it, and the shadow's height it passes on
    SC: new Uint8Array(N * 3),
    SH: new Uint8Array(N),
    SCS: new Uint8Array(N * 3), // and its colour in the shade and under the clouds, as dry sand shows it
    M: new Int16Array(N),
    // and the least and the most castle sand in each row then
    RMN: new Int32Array(H),
    RMX: new Int32Array(H),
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

function tideLevel(s) {
  const amp = at3(A_TIDE, s.k3);
  const inner = (159 * SIN[s.p1 >>> 22] + 97 * SIN[s.p2 >>> 22]) >> 8;
  s.tl = TL0 + ((amp * inner) >> 14);
  s.ys8 = 10240 + tdiv(s.tl * 256, 22);
}

// a moat's radius for a castle of n towers, LEDs
const moatR = (n) => (n === 1 ? 10 : n === 2 ? 15 : 12 + n);
// the towers' ring, Q8 LEDs
const ringR = (n) => (n === 1 ? 0 : n === 2 ? 2048 : 1536 + n * 384);

// a bucket turned out: a flat top inside a rim of eight merlons and eight crenels, a steep side
function towerAt(dx, dy, ht) {
  const r2 = dx * dx + dy * dy;
  if (r2 <= 10) return ht - 160;
  if (r2 <= 20) return ((pangle(dx, dy) + 32) >> 6) & 1 ? ht : ht + 480;
  if (r2 <= 26) return (ht * 9) >> 4;
  if (r2 <= 32) return ht >> 3;
  return 0;
}

// soaked sand dribbled from a fist: a tall spire of drips and three shorter ones leaning on it
const DP = [256, 214, 178, 0, 142, 118, 0, 0, 82, 62, 40];
const DS = [256, 168, 118, 0, 70, 48];
function dripAt(dx, dy, hs) {
  let v = 0;
  const r2 = dx * dx + dy * dy;
  if (r2 <= 10) v = (hs * DP[r2]) >> 8;
  const h2 = (hs * 154) >> 8;
  const sat = [
    [-2, 2],
    [2, 1],
    [1, -2],
  ];
  for (let k = 0; k < 3; k++) {
    const ex = dx - sat[k][0], ey = dy - sat[k][1], q = ex * ex + ey * ey;
    if (q <= 5) {
      const u = (h2 * DS[q]) >> 8;
      if (u > v) v = u;
    }
  }
  return v;
}

// a direction round the middle, 0..1023 a turn, from where the causeway leaves, by the diamond angle
function pangle(dx, dy) {
  if (dx === 0 && dy === 0) return 0;
  const ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const q = tdiv(ay * 256, ax + ay);
  let a;
  if (dx >= 0 && dy >= 0) a = q;
  else if (dx < 0 && dy >= 0) a = 512 - q;
  else if (dx < 0) a = 512 + q;
  else a = 1024 - q;
  return (a + 768) & 1023; // straight down the beach is 0
}

// lay out a castle of n towers round (cx, cy) in TG and OR, inside its box
function plan(s, slot, cx, cy, n) {
  const rm = moatR(n), rr = ringR(n);
  const R = rm + 3;
  const x0 = cx - R < 0 ? 0 : cx - R, x1 = cx + R > W - 1 ? W - 1 : cx + R;
  const y0 = cy - R < 0 ? 0 : cy - R, y1 = cy + R > H - 1 ? H - 1 : cy + R;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      s.TG[y * W + x] = 0;
      s.OR[y * W + x] = -1;
    }
  const dr = s.k1 > 64 ? (s.k1 - 64) * 4 > 768 ? 256 : tdiv((s.k1 - 64) * 4, 3) : 0;
  const a0 = rndi(s, 1024);
  const TX = [0, 0, 0, 0, 0], TY = [0, 0, 0, 0, 0], TH = [0, 0, 0, 0, 0], TD = [0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = (a0 + tdiv(i * 1024, n)) & 1023;
    TX[i] = cx + ((((rr * SIN[(a + 256) & 1023]) >> 14) + 128) >> 8);
    TY[i] = cy + ((((rr * SIN[a]) >> 14) + 128) >> 8);
    TD[i] = rndi(s, 256) < dr ? 1 : 0;
    TH[i] = TD[i] ? 2200 + rndi(s, 500) : 1460 + rndi(s, 220);
  }
  const keep = n >= 4;
  const kh = 1900 + rndi(s, 200);
  const hw = 620 + rndi(s, 140);
  const nw = n === 1 ? 0 : n === 2 ? 1 : n;
  const tb = 30 * n + (keep ? 30 : 0); // walls start
  const mb = tb + 25 * nw + 20; // moat starts
  let mx = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const o = y * W + x;
      const dx = x - cx, dy = y - cy;
      const d8 = isqrt((dx * dx + dy * dy) << 16);
      let v = 0, ord = -1;
      // the towers, one bucket at a time
      for (let i = 0; i < n; i++) {
        const ex = x - TX[i], ey = y - TY[i];
        if (ex < -6 || ex > 6 || ey < -6 || ey > 6) continue;
        const u = TD[i] ? dripAt(ex, ey, TH[i]) : towerAt(ex, ey, TH[i]);
        if (u > v) {
          v = u;
          ord = 30 * i;
        }
      }
      if (keep && dx >= -6 && dx <= 6 && dy >= -6 && dy <= 6) {
        const u = towerAt(dx, dy, kh);
        if (u > v) {
          v = u;
          ord = 30 * n;
        }
      }
      // the walls between them, patted along from one tower to the next
      for (let j = 0; j < nw; j++) {
        const i2 = (j + 1) % n;
        const ax = TX[j], ay = TY[j], wx = TX[i2] - ax, wy = TY[i2] - ay;
        const L2 = wx * wx + wy * wy;
        if (L2 === 0) continue;
        let u = tdiv(((x - ax) * wx + (y - ay) * wy) * 256, L2);
        u = u < 0 ? 0 : u > 256 ? 256 : u;
        const ex = ((x - ax) << 8) - wx * u, ey = ((y - ay) << 8) - wy * u;
        const q = (ex * ex + ey * ey) >> 8;
        const hgt = q <= 433 ? hw : q <= 1024 ? hw >> 1 : 0;
        if (hgt > v) {
          v = hgt;
          ord = tb + 25 * j + ((u * 25) >> 8);
        }
      }
      // the moat round it all, dug last, and the sand out of it raised inside
      if (v === 0) {
        const md = d8 - (rm << 8);
        const am = md < 0 ? -md : md;
        const causeway = dy > 0 && dx >= -1 && dx <= 1;
        if (am < 410 && !causeway) {
          v = -tdiv(420 * (410 - am), 410);
          ord = mb + ((pangle(dx, dy) * 90) >> 10);
        } else if (d8 < (rm - 2) << 8) {
          v = 110;
          ord = mb + ((pangle(dx, dy) * 90) >> 10);
        }
      }
      if (ord >= 0) {
        s.TG[o] = v;
        s.OR[o] = ord;
        if (ord > mx) mx = ord;
      }
    }
  s.bx0 = x0;
  s.bx1 = x1;
  s.by0 = y0;
  s.by1 = y1;
  s.bmax = mx;
  s.bt = 0;
  s.bsl = slot;
  s.CX[slot] = cx;
  s.CY[slot] = cy;
  s.CN[slot] = n;
  s.CM[slot] = rm;
  s.CON[slot] = 1;
  s.CT[slot] = s.t;
  s.CV0[slot] = 0;
  s.bon = 1;
  // the slide box grows to hold it
  if (s.sx1 < s.sx0) {
    s.sx0 = x0;
    s.sx1 = x1;
    s.sy0 = y0;
    s.sy1 = y1;
  } else {
    if (x0 < s.sx0) s.sx0 = x0;
    if (x1 > s.sx1) s.sx1 = x1;
    if (y0 < s.sy0) s.sy0 = y0;
    if (y1 > s.sy1) s.sy1 = y1;
  }
}

// the frame lights rows y0..y1 again between columns x0 and x1
function relit(s, y0, y1, x0, x1) {
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (x0 > x1) return;
  for (let y = y0; y <= y1; y++) {
    if (x0 < s.DA[y]) s.DA[y] = x0;
    if (x1 > s.DB[y]) s.DB[y] = x1;
  }
}
// the slide looks at row y between columns xa and xb
function look(s, y, xa, xb) {
  if (y < 0 || y >= H) return;
  if (xa < s.MA[y]) s.MA[y] = xa;
  if (xb > s.MB[y]) s.MB[y] = xb;
}

// the build goes on: every LED whose tick has come goes up
function buildStep(s, all) {
  const wet = at3(A_DAMP, s.k1);
  let vol = 0;
  for (let y = s.by0; y <= s.by1; y++)
    for (let x = s.bx0; x <= s.bx1; x++) {
      const o = y * W + x;
      const ord = s.OR[o];
      if (ord < 0 || (!all && ord > s.bt + 1)) continue;
      s.E[o] = s.TG[o];
      s.WT[o] = s.TG[o] > 1700 && wet < 150 ? 150 : wet;
      s.OR[o] = -1;
    }
  relit(s, s.by0 - 1, s.by1 + 1, s.bx0 - 1, s.bx1 + 1);
  for (let y = s.by0; y <= s.by1; y++) look(s, y, s.bx0, s.bx1);
  s.bt += 2;
  if (all || s.bt > s.bmax) {
    s.bon = 0;
    for (let y = s.by0; y <= s.by1; y++)
      for (let x = s.bx0; x <= s.bx1; x++) {
        const e = s.E[y * W + x];
        if (e > 0) vol += e;
      }
    s.CV0[s.bsl] = vol;
  }
}

// a castle's sand still standing above the beach
function castleVol(s, i) {
  const r = s.CM[i] + 3;
  let vol = 0;
  for (let y = s.CY[i] - r; y <= s.CY[i] + r; y++) {
    if (y < 0 || y >= H) continue;
    for (let x = s.CX[i] - r; x <= s.CX[i] + r; x++) {
      if (x < 0 || x >= W) continue;
      const e = s.E[y * W + x];
      if (e > 0) vol += e;
    }
  }
  return vol;
}

// somewhere on the dry sand the next high tide will reach, clear of the other castle
function site(s, n) {
  const rm = moatR(n);
  const amp = at3(A_TIDE, s.k3);
  const lo = 40 + tdiv(s.tl + 120, 22) + rm + 1;
  let hi = 40 + tdiv(TL0 + amp + 300, 22) + rm;
  if (hi > H - 3 - rm) hi = H - 3 - rm;
  if (lo > H - 3 - rm) return 0;
  if (hi < lo) hi = lo;
  const span = W - 2 * rm - 2;
  for (let tries = 0; tries < 6; tries++) {
    const cy = lo + rndi(s, hi - lo + 1);
    const cx = span > 0 ? rm + 1 + rndi(s, span) : W >> 1;
    let clear = 1;
    for (let j = 0; j < NC; j++) {
      if (!s.CON[j]) continue;
      const gap = rm + s.CM[j] + 2;
      const ddy = cy - s.CY[j], ddx = cx - s.CX[j];
      if (ddy > -gap && ddy < gap && ddx > -gap && ddx < gap) clear = 0;
    }
    if (clear) return (cy << 8) | cx;
  }
  return 0;
}

function builder(s) {
  if (s.bon) {
    buildStep(s, 0);
    return;
  }
  if ((s.t & 31) === 0)
    for (let i = 0; i < NC; i++)
      if (s.CON[i] && s.CV0[i] > 0 && castleVol(s, i) * 6 < s.CV0[i]) s.CON[i] = 0;
  if ((s.t & 15) !== 0) return;
  const falling = s.tl < s.tlp;
  s.tlp = s.tl;
  if (!falling || s.t < s.bnext) return;
  let slot = -1;
  for (let i = 0; i < NC; i++) if (!s.CON[i]) slot = i;
  if (slot < 0) return;
  const at = site(s, s.nb);
  if (!at) return;
  plan(s, slot, at & 255, at >> 8, s.nb);
  s.bnext = s.t + 450;
}

// the waves come in
function waves(s) {
  if (s.wn > 0) s.wn--;
  if (s.wn === 0) {
    let slot = -1;
    for (let i = 0; i < NWV; i++) if (!s.WON[i]) slot = i;
    if (slot >= 0) {
      const big = rndi(s, 7) === 0;
      s.WON[slot] = 1;
      s.WAT[slot] = s.t + 100;
      s.WRU[slot] = (at3(A_RUN, s.k3) * (192 + rndi(s, 128)) * (big ? 410 : 256)) >> 16;
      s.WM[slot] = (at3(A_SHEET, s.k3) * (big ? 360 : 256)) >> 8;
      s.WD[slot] = 120 + rndi(s, 60) + (big ? 30 : 0);
      s.WP[slot] = rndi(s, 1024);
      s.WK[slot] = 1 + rndi(s, 3);
      s.WS[slot] = rndi(s, 41) - 20;
      s.wn = at3(A_GAP, s.k3) + rndi(s, at3(A_JIT, s.k3));
    } else s.wn = 15;
  }
  for (let i = 0; i < NWV; i++) if (s.WON[i] && s.t >= s.WAT[i] + s.WD[i]) s.WON[i] = 0;
}

// a wave's front on the sand this tick, per column
function fronts(s) {
  for (let x = 0; x < W; x++) {
    s.FR8[x] = -1;
    s.DM[x] = 0;
    s.UP[x] = 0;
  }
  for (let i = 0; i < NWV; i++) {
    if (!s.WON[i] || s.t < s.WAT[i]) continue;
    const tau = tdiv((s.t - s.WAT[i]) * 256, s.WD[i]);
    if (tau > 255) continue;
    const sv = (s.WRU[i] * SW[tau]) >> 8;
    for (let x = 0; x < W; x++) {
      const lob = ((60 * SIN[(s.WP[i] + x * s.WK[i] * 16) & 1023]) >> 14) + (((x - 32) * s.WS[i]) >> 4);
      const f = s.ys8 + sv + ((sv * lob) >> 8);
      if (f > s.FR8[x]) {
        s.FR8[x] = f;
        s.DM[x] = s.WM[i];
        s.UP[x] = tau < 90 ? 1 : 0;
      }
    }
  }
}

const OKR = new Int32Array(W), RK = new Int32Array(W), DR = new Int32Array(W);

// where the sheet runs this tick: up from the shoreline, round whatever stands above it; it soaks,
// scours and carries
function swash(s) {
  for (let y = s.cy0; y <= s.cy1; y++) for (let x = 0; x < W; x++) s.CV[y * W + x] = 0;
  let y0 = s.ys8 >> 8;
  if (y0 < 0) y0 = 0;
  let fm = -1;
  for (let x = 0; x < W; x++) if (s.FR8[x] > fm) fm = s.FR8[x];
  if (fm < 0 || y0 > H - 1) {
    s.cy0 = 0;
    s.cy1 = -1;
    return;
  }
  let y1 = fm >> 8;
  if (y1 > H - 1) y1 = H - 1;
  s.cy0 = y0;
  s.cy1 = y1;
  // (every other row a tick, by turns, so twice as hard)
  const ke = at3(A_ERODE, s.k3) * 2;
  for (let y = y0; y <= y1; y++) {
    const yc = (y << 8) + 128;
    let wa = W, wb = -1, ha = W, hb = -1, ua = W, ub = -1, da = W, db = -1, ca = W, cb = -1;
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const f = s.FR8[x];
      let ok = 0, d = 0;
      if (yc < f) {
        d = ((f - yc) * 13) >> 8;
        if (d > s.DM[x]) d = s.DM[x];
        d += 24;
        ok = s.E[o] < d ? 1 : 0;
      }
      OKR[x] = ok;
      DR[x] = d;
      RK[x] = ok && (y === y0 || s.CV[o - W] || BASE[y - 1] + s.E[o - W] < s.tl) ? 1 : 0;
    }
    for (let x = 1; x < W; x++) if (!RK[x] && OKR[x] && RK[x - 1]) RK[x] = 1;
    for (let x = W - 2; x >= 0; x--) if (!RK[x] && OKR[x] && RK[x + 1]) RK[x] = 1;
    for (let x = 0; x < W; x++) if (RK[x]) s.CV[y * W + x] = 1;
    // the sheet covers every row it reaches each tick, and soaks, scours and carries in every other
    // row a tick, by turns
    if (((y ^ s.t) & 1) !== 0) continue;
    for (let x = 0; x < W; x++) {
      if (!RK[x]) continue;
      const o = y * W + x;
      const d = DR[x];
      // sand thicker than 24 is castle: the slide looks again where the water touched it, and the
      // frame lights it again each time its height passes a step of 16, a quarter of the least
      // slope the light tells apart. A thin skin of carried sand on the beach can neither slide nor
      // be seen to change until it dries
      const e = s.E[o];
      const big = e > 24 || e < -24;
      if (s.WT[o] !== 255) {
        s.WT[o] = 255;
        if (x < wa) wa = x;
        wb = x;
        if (big) {
          if (x < ca) ca = x;
          cb = x;
        }
      }
      const fd = s.FR8[x] - yc;
      if (fd < 700) {
        const fo = 255 - tdiv(fd * 255, 700);
        if (fo > s.FO[o]) {
          s.FO[o] = fo;
          s.FF[y] = 1;
        }
      }
      // where the carried sand goes: up the beach on the way up, down it on the way back
      const to = s.UP[x] ? (y < H - 1 ? o + W : -1) : y > 0 ? o - W : -1;
      let moved = 0;
      if (e > 0) {
        let er = ((e * d * ke) >> 18) + 1;
        if (er > e) er = e;
        s.E[o] = e - er;
        moved += er;
        if (big) {
          if ((e >> 4) !== ((e - er) >> 4)) {
            if (x < ha) ha = x;
            if (x > hb) hb = x;
          }
          if (x < ca) ca = x;
          cb = x;
        }
      } else if (e < 0) {
        let fl = ((-e * d * ke) >> 19) + 1;
        if (fl > -e) fl = -e;
        s.E[o] = e + fl;
        if (big) {
          if ((e >> 4) !== ((e + fl) >> 4)) {
            if (x < ha) ha = x;
            if (x > hb) hb = x;
          }
          if (x < ca) ca = x;
          cb = x;
        }
      }
      // the walls the sheet runs against are undercut
      const nb = [x > 0 ? o - 1 : -1, x < W - 1 ? o + 1 : -1, y > 0 ? o - W : -1];
      for (let k = 0; k < 3; k++) {
        const n = nb[k];
        if (n < 0 || s.CV[n]) continue;
        const en = s.E[n];
        if (en <= 0) continue;
        let er = ((en * d * ke) >> 19) + 1;
        if (er > en) er = en;
        s.E[n] = en - er;
        if (s.WT[n] !== 255) {
          s.WT[n] = 255;
          if (x < wa) wa = x;
          wb = x;
        }
        moved += er;
        if (en > 24) {
          if ((en >> 4) !== ((en - er) >> 4)) {
            if (k === 2) {
              if (x < ua) ua = x;
              ub = x;
            } else {
              const nx = k === 0 ? x - 1 : x + 1;
              if (nx < ha) ha = nx;
              if (nx > hb) hb = nx;
            }
          }
          if (x < ca) ca = x;
          cb = x;
        }
      }
      if (moved && to >= 0) {
        const v0 = s.E[to], v = v0 + ((moved * 7) >> 3);
        s.E[to] = v;
        if (v > 24 || v < -24) {
          if ((v0 >> 4) !== (v >> 4)) {
            if (to > o) {
              if (x < da) da = x;
              db = x;
            } else {
              if (x < ua) ua = x;
              ub = x;
            }
          }
          if (x < ca) ca = x;
          cb = x;
        }
      }
    }
    // where it wetted the sand, the sand is lit again; where it moved castle sand, in this row or the
    // rows above and below, the LEDs round it too, since their slopes changed; and the slide looks
    // there again
    if (hb >= 0) relit(s, y - 1, y + 1, ha - 1, hb + 1);
    if (ub >= 0) relit(s, y - 2, y, ua - 1, ub + 1);
    if (db >= 0) relit(s, y, y + 2, da - 1, db + 1);
    if (wb >= 0) relit(s, y, y, wa - 1, wb + 1);
    if (cb >= 0) for (let r = y - 1; r <= y + 1; r++) look(s, r, ca - 1, cb + 1);
  }
}

// wherever a step is steeper than the higher sand's wetness holds, sand slides down it: each pair of
// rows every other tick, the pairs that start on an even row and those that start on an odd one by
// turns, so a slide runs on down the beach a row a tick
function slide(s) {
  const E = s.E, WT = s.WT, MA = s.MA, MB = s.MB, NA = s.NA, NB = s.NB, OA = s.OA, OB = s.OB;
  if (s.sx1 >= s.sx0) {
    const x0 = s.sx0 > 1 ? s.sx0 - 1 : 1, x1 = s.sx1 < W - 2 ? s.sx1 + 1 : W - 2;
    const y0 = s.sy0, y1 = s.sy1 < H - 2 ? s.sy1 + 1 : H - 2;
    for (let y = y0 + ((y0 ^ s.t) & 1); y <= y1; y += 2) {
      // sand that nothing has touched since it last stood still stands still
      let a = MA[y] < MA[y + 1] ? MA[y] : MA[y + 1], b = MB[y] > MB[y + 1] ? MB[y] : MB[y + 1];
      if (OA[y] < a) a = OA[y];
      if (OA[y + 1] < a) a = OA[y + 1];
      if (OB[y] > b) b = OB[y];
      if (OB[y + 1] > b) b = OB[y + 1];
      if (a > b) continue;
      a = a - 1 < x0 ? x0 : a - 1;
      b = b + 1 > x1 ? x1 : b + 1;
      const b0 = BASE[y], b1 = BASE[y + 1];
      let ma = W, mb = -1;
      for (let x = a; x <= b; x++) {
        const o = y * W + x;
        // no step here can be steeper than the wettest sand holds: CR's least, 70, less the beach's 22 a row
        const e0 = E[o], e1 = E[o + 1], e2 = E[o + W], e3 = E[o + W + 1], e4 = E[o + W - 1];
        let lo = e0, hi = e0;
        if (e1 < lo) lo = e1;
        else if (e1 > hi) hi = e1;
        if (e2 < lo) lo = e2;
        else if (e2 > hi) hi = e2;
        if (e3 < lo) lo = e3;
        else if (e3 > hi) hi = e3;
        if (e4 < lo) lo = e4;
        else if (e4 > hi) hi = e4;
        if (hi - lo <= 48) continue;
        for (let k = 0; k < 4; k++) {
          const n = k === 0 ? o + 1 : k === 1 ? o + W : k === 2 ? o + W + 1 : o + W - 1;
          const diff = b0 + E[o] - (k === 0 ? b0 : b1) - E[n];
          if (diff > 0) {
            let c = CR[WT[o]];
            if (k >= 2) c = (c * 362) >> 8;
            if (diff > c) {
              const m = (diff - c) >> 1;
              if (m) {
                E[o] = E[o] - m;
                E[n] = E[n] + m;
                if (x - 1 < ma) ma = x - 1;
                mb = x + 1;
              }
            }
          } else if (diff < 0) {
            let c = CR[WT[n]];
            if (k >= 2) c = (c * 362) >> 8;
            if (-diff > c) {
              const m = (-diff - c) >> 1;
              if (m) {
                E[n] = E[n] - m;
                E[o] = E[o] + m;
                if (x - 1 < ma) ma = x - 1;
                mb = x + 1;
              }
            }
          }
        }
      }
      if (mb >= 0) {
        for (let r = y; r <= y + 1; r++) {
          if (ma < NA[r]) NA[r] = ma;
          if (mb > NB[r]) NB[r] = mb;
        }
        relit(s, y - 1, y + 2, ma - 1, mb + 1);
      }
    }
  }
  for (let y = 0; y <= H; y++) {
    OA[y] = MA[y];
    OB[y] = MB[y];
    MA[y] = NA[y];
    MB[y] = NB[y];
    NA[y] = W;
    NB[y] = -1;
  }
}

// the sun dries what the water left; the water table keeps a damp band above the waterline; the
// builders keep their castles damp
function dry(s) {
  const tgt = at3(A_DAMP, s.k1), bf = at3(A_BEACH, s.k1), sl = at3(A_TABLE, s.k1);
  const E = s.E, WT = s.WT;
  // a thirty-second of the rows a tick, each row every 32nd tick by twelve steps
  for (let y = s.t & 31; y < H; y += 32) {
    const b = BASE[y];
    let wa = W, wb = -1, ca = W, cb = -1;
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const h = b + E[o];
      const w0 = WT[o];
      let w = w0;
      if (h < s.tl || b + 44 < s.tl) w = 255;
      else if (!s.CV[o]) {
        const dh = h - s.tl;
        let fl = 230 - ((dh * sl) >> 8);
        if (fl < bf) fl = bf;
        if (E[o] > 96) {
          const g = tgt > fl ? tgt : fl;
          if (w > g) w = w - 12 < g ? g : w - 12;
          else if (w < g) w = w + 12 > g ? g : w + 12;
        } else if (w > fl) w = w - 12 < fl ? fl : w - 12;
        else w = fl;
      }
      if (w !== w0) {
        WT[o] = w;
        if (x < wa) wa = x;
        wb = x;
        if (E[o] !== 0 && CR[w] !== CR[w0]) {
          if (x < ca) ca = x;
          cb = x;
        }
      }
    }
    if (wb >= 0) relit(s, y, y, wa, wb);
    if (cb >= 0) look(s, y, ca, cb);
  }
}

// the foam bursts, half the rows a tick
function foam(s) {
  const F = s.FO;
  for (let y = s.t & 1; y < H; y += 2) {
    if (!s.FF[y]) continue;
    let any = 0;
    for (let o = y * W, e = o + W; o < e; o++) {
      const f = F[o];
      if (f) {
        const v = f > 14 ? f - 14 : 0;
        F[o] = v;
        any |= v;
      }
    }
    s.FF[y] = any ? 1 : 0;
  }
}

// the slide box shrinks back to where there is castle sand
function rebox(s) {
  let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (s.E[y * W + x] !== 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (s.bon) {
    if (s.bx0 < x0) x0 = s.bx0;
    if (s.bx1 > x1) x1 = s.bx1;
    if (s.by0 < y0) y0 = s.by0;
    if (s.by1 > y1) y1 = s.by1;
  }
  s.sx0 = x0;
  s.sx1 = x1;
  s.sy0 = y0;
  s.sy1 = y1;
  // and looks at all of it again
  for (let y = y0; y <= y1; y++) look(s, y, x0, x1);
}

// the ripples the wind leaves in dry sand: crests across the beach about five LEDs apart, square to
// the wind along it, wandering a little, the cloud field's noise at eight-LED cells bending them
function ripples(s) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const gx = (x >> 3) + 11, gy = (y >> 3) + 7, fx = SS[(x & 7) << 5], fy = SS[(y & 7) << 5];
      const r0 = (gy & 31) << 5, r1 = ((gy + 1) & 31) << 5, c0 = gx & 31, c1 = (gx + 1) & 31;
      const u0 = CLD[r0 | c0] + (((CLD[r0 | c1] - CLD[r0 | c0]) * fx) >> 8);
      const u1 = CLD[r1 | c0] + (((CLD[r1 | c1] - CLD[r1 | c0]) * fx) >> 8);
      const m = u0 + (((u1 - u0) * fy) >> 8);
      const v = SIN[(x * 197 + y * 40 + (m - 128) * 6) & 1023] >> 7;
      s.RP[y * W + x] = v > 127 ? 127 : v;
    }
}

function tick(s) {
  s.t++;
  s.p1 = (s.p1 + DP1) >>> 0;
  s.p2 = (s.p2 + DP2) >>> 0;
  s.sph = (s.sph + SPH) & 1048575;
  tideLevel(s);
  // where the tide has crossed a row the sand is lit again, and what it covers loses its glaze: sr is
  // the last row under it
  const sr = tdiv(s.tl + 1429, 22) - 25;
  if (sr !== s.sr) {
    relit(s, (sr < s.sr ? sr : s.sr) - 3, (sr > s.sr ? sr : s.sr) + 1, 0, W - 1);
    s.sr = sr;
  }
  waves(s);
  fronts(s);
  swash(s);
  slide(s);
  dry(s);
  foam(s);
  if ((s.t & 15) === 0) rebox(s);
  builder(s);
  // the clouds drift up the beach and along it as fast as the wind drives them; four rows a tick
  // are lit again under them
  s.cox = (s.cox + at3(A_CDX, s.k4)) & 131071;
  s.coy = (s.coy + at3(A_CDY, s.k4)) & 131071;
  const r0 = (s.t * 4) & 127;
  s.DC[r0] = s.DC[r0 + 1] = s.DC[r0 + 2] = s.DC[r0 + 3] = 1;
  // a knob that changes the light on the sand has all of it lit again, eight rows a tick
  if (s.rr < H) {
    relit(s, s.rr, s.rr + 7, 0, W - 1);
    s.rr += 8;
  }
}

// the newest castle that stands, put up again at once with the towers the knob asks for
function rebuild(s) {
  let slot = -1;
  if (s.bon) slot = s.bsl;
  else
    for (let i = 0; i < NC; i++) if (s.CON[i] && (slot < 0 || s.CT[i] > s.CT[slot])) slot = i;
  if (slot < 0) return;
  plan(s, slot, s.CX[slot], s.CY[slot], s.nb);
  buildStep(s, 1);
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
  s.clt = at3(A_CLT, s.k4);
  s.cla = at3(A_CLA, s.k4);
  let ci = (s.k2 + 128) >> 8;
  ci = ci < 0 ? 0 : ci > 4 ? 4 : ci;
  if (!s.init) {
    s.init = 1;
    s.MA.fill(0);
    s.MB.fill(W - 1);
    s.DA.fill(0);
    s.DB.fill(W - 1);
    s.nb = 1 + ci;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    // the tide rising, half way up from its middle to high water, when the panel opens
    s.p1 = (P1OPEN - PRE * DP1) >>> 0;
    s.p2 = (P2OPEN - PRE * DP2 + (rnd(s) >>> 26) * 1048576) >>> 0;
    const cv0 = rnd(s);
    s.cox = cv0 & 131071;
    s.coy = (cv0 >>> 15) & 131071;
    tideLevel(s);
    s.tlp = s.tl;
    s.pk4 = s.k4;
    ripples(s);
    const bf = at3(A_BEACH, s.k1);
    for (let o = 0; o < N; o++) s.WT[o] = BASE[o >> 6] < s.tl ? 255 : bf;
    // two castles stand when the beach starts: one just above the middle of the tide, where the
    // water reaches it as the panel opens, and one higher up the beach
    const rm = moatR(s.nb);
    const cy = 40 + tdiv(TL0 + 200, 22) + rm + 1;
    const span = W - 2 * rm - 2;
    plan(s, 0, span > 0 ? rm + 1 + rndi(s, span) : W >> 1, cy, s.nb);
    buildStep(s, 1);
    const cy2 = cy + 2 * rm + 6;
    if (cy2 <= H - 3 - rm) {
      plan(s, 1, span > 0 ? rm + 1 + rndi(s, span) : W >> 1, cy2, s.nb);
      buildStep(s, 1);
    }
    s.bnext = PRE + 300;
    for (let t = 0; t < PRE; t++) tick(s);
  } else if (1 + ci !== s.nb) {
    s.nb = 1 + ci;
    rebuild(s);
  }
  if (s.k4 !== s.pk4) {
    s.pk4 = s.k4;
    s.rr = 0;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the crests coming in: their row per column, the rows each reaches, and how far each has broken
const CRW = new Int32Array(NWV * W), CMN = new Int32Array(NWV), CMX = new Int32Array(NWV);
const BRK = new Int32Array(NWV), CON_ = new Int32Array(NWV);
// the swell's lines bend a little along the shore
const PHX = new Int32Array(W);
// (the least and the most castle sand shadeRun() has passed over)
let RLO = 0, RHI = 0;
// the light the clouds leave along a row, every fourth LED
const CLR = new Int32Array(17);
function clouds(s, y, i0, i1) {
  const py = (y << 8) + s.coy;
  const gy = ((py >> 12) & 31) << 5, gy1 = (((py >> 12) + 1) & 31) << 5, fy = SS[(py >> 4) & 255];
  for (let i = i0; i <= i1; i++) {
    const px = (i << 10) + s.cox;
    const gx = (px >> 12) & 31, gx1 = ((px >> 12) + 1) & 31, fx = SS[(px >> 4) & 255];
    const u0 = CLD[gy | gx] + (((CLD[gy | gx1] - CLD[gy | gx]) * fx) >> 8);
    const u1 = CLD[gy1 | gx] + (((CLD[gy1 | gx1] - CLD[gy1 | gx]) * fx) >> 8);
    const cv = u0 + (((u1 - u0) * fy) >> 8);
    CLR[i] = cv <= s.clt ? 256 : cv >= s.clt + 48 ? 256 - s.cla : 256 - tdiv((cv - s.clt) * s.cla, 48);
  }
}

// the shade over columns x0..x1 of row y again, under the clouds as clouds() left them
function shadeRun(s, y, x0, x1) {
  const E = s.E, M = s.M, SC = s.SC, SH = s.SH, SCS = s.SCS, b = BASE[y];
  for (let x = x0; x <= x1; x++) {
    const o = y * W + x;
    const e = E[o];
    if (e < RLO) RLO = e;
    else if (e > RHI) RHI = e;
    const h = b + e;
    const sh = y > 0 && x > 0 ? M[o - W - 1] - DROP : -100000;
    const ds = sh - h;
    const shade = ds <= 0 ? 256 : ds >= 96 ? SHD : 256 - tdiv((256 - SHD) * ds, 96);
    const c0 = CLR[x >> 2];
    const cl = c0 + (((CLR[(x >> 2) + 1] - c0) * (x & 3)) >> 2);
    const sv = (shade * cl) >> 8;
    SH[o] = 256 - sv;
    SCS[o * 3] = (SC[o * 3] * sv) >> 8;
    SCS[o * 3 + 1] = (SC[o * 3 + 1] * sv) >> 8;
    SCS[o * 3 + 2] = (SC[o * 3 + 2] * sv) >> 8;
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s) return;
  const E = s.E, WT = s.WT, tl = s.tl, SC = s.SC, SCS = s.SCS, SH = s.SH, M = s.M;
  const ck = 30 + ((at3(A_RUN, s.k3) * 3) >> 9); // how much a crest lifts the water
  const surf = at3(A_SURF, s.k3);
  const sa = 8 + (at3(A_RUN, s.k3) >> 9); // the swell's height
  const rpa = at3(A_RIPW, s.k4), wc = at3(A_WCAP, s.k4), wcap = wc < 0 ? 0 : wc, RP = s.RP; // the wind's ripples in dry sand, and its whitecaps
  // where the swell and the crests are between two ticks
  const fr = tdiv(s.acc * 256, TICK);
  const sph = ((s.sph + ((SPH * fr) >> 8)) & 1048575) >> 10;
  for (let x = 0; x < W; x++) PHX[x] = (((SIN[(x * 18 + (s.p2 >>> 22)) & 1023] * 3) >> 6) * 455) >> 10;
  // crests on their way in over the shallows
  for (let i = 0; i < NWV; i++) {
    CON_[i] = 0;
    if (!s.WON[i] || s.t >= s.WAT[i]) continue;
    const c8 = s.ys8 - (s.WAT[i] - s.t) * VSEA + ((VSEA * fr) >> 8);
    if (c8 < -2048) continue;
    CON_[i] = 1;
    let b = surf - (s.ys8 - c8);
    b = b < 0 ? 0 : b > 2560 ? 256 : tdiv(b * 256, 2560);
    BRK[i] = b;
    let mn = 1 << 30, mx = -(1 << 30);
    for (let x = 0; x < W; x++) {
      const c = c8 + ((SIN[(s.WP[i] + x * s.WK[i] * 16) & 1023] * 3) >> 6) + (((x - 32) * s.WS[i]) >> 2);
      CRW[i * W + x] = c;
      if (c < mn) mn = c;
      if (c > mx) mx = c;
    }
    CMN[i] = mn - 640;
    CMX[i] = mx + 512;
  }
  for (let y = 0; y < H; y++) {
    const b = BASE[y];
    const yc = (y << 8) + 128;
    const xa = s.DA[y], xb = s.DB[y];
    if (s.DC[y]) clouds(s, y, 0, 16);
    else if (xb >= 0) clouds(s, y, xa >> 2, (xb >> 2) + 1);
    if (xb >= 0) {
      // the sand where it changed, lit again: the sun on its slope, the shadow of what stands between
      // it and the sun, its wetness
      s.DA[y] = W;
      s.DB[y] = -1;
      let ma = W, mb = -1, lo = 0, hi = 0;
      for (let x = xa; x <= xb; x++) {
        const o = y * W + x;
        const e = E[o];
        if (e < lo) lo = e;
        else if (e > hi) hi = e;
        const h = b + e;
        const hl = x > 0 ? b + E[o - 1] : h, hr = x < W - 1 ? b + E[o + 1] : h;
        const hu = y > 0 ? BASE[y - 1] + E[o - W] : h - 22, hd = y < H - 1 ? BASE[y + 1] + E[o + W] : h + 22;
        let qx = (hr - hl) >> 6, qy = (hd - hu) >> 6;
        const w = WT[o];
        // the wind's ripples, in sand as dry as it gets
        if (rpa && w < 128 && e <= 24 && e >= -24) {
          const ra = (rpa * (128 - w)) >> 7;
          qx += (ra * ((x < W - 1 ? RP[o + 1] : RP[o]) - (x > 0 ? RP[o - 1] : RP[o])) + 8192) >> 14;
          qy += (ra * ((y < H - 1 ? RP[o + W] : RP[o]) - (y > 0 ? RP[o - W] : RP[o])) + 8192) >> 14;
        }
        qx = qx < -31 ? -31 : qx > 31 ? 31 : qx;
        qy = qy < -31 ? -31 : qy > 31 ? 31 : qy;
        const lit = LAM[(qy + 31) * 63 + qx + 31];
        const sh = y > 0 && x > 0 ? M[o - W - 1] - DROP : -100000;
        const m = sh > h ? sh : h;
        if (M[o] !== m) {
          M[o] = m;
          if (x < ma) ma = x;
          mb = x;
        }
        const ds = sh - h;
        const shade = ds <= 0 ? 256 : ds >= 96 ? SHD : 256 - tdiv((256 - SHD) * ds, 96);
        const g = GR[((y & 31) << 5) | (x & 31)];
        // soaked sand is glazed where the air reaches it, and under the water only wet
        const wc = w > 224 && (h < tl || b + 44 < tl) ? 224 : w;
        const r = ((SR[wc] + g) * lit) >> 8, gg = ((SG[wc] + g) * lit) >> 8, bb = ((SB[wc] + g) * lit) >> 8;
        SC[o * 3] = r > 255 ? 255 : r;
        SC[o * 3 + 1] = gg > 255 ? 255 : gg;
        SC[o * 3 + 2] = bb > 255 ? 255 : bb;
        // and under the clouds
        const c0 = CLR[x >> 2];
        const cl = c0 + (((CLR[(x >> 2) + 1] - c0) * (x & 3)) >> 2);
        const sv = (shade * cl) >> 8;
        SH[o] = 256 - sv;
        SCS[o * 3] = (SC[o * 3] * sv) >> 8;
        SCS[o * 3 + 1] = (SC[o * 3 + 1] * sv) >> 8;
        SCS[o * 3 + 2] = (SC[o * 3 + 2] * sv) >> 8;
      }
      // where the shadow it passes down has moved, the next row is lit again below and right of it
      if (mb >= 0) relit(s, y + 1, y + 1, ma + 1, mb + 1);
      // the least and the most castle sand in the row: exact when the clouds have the rest of it
      // shaded again too, and otherwise widened by what this part holds
      RLO = lo;
      RHI = hi;
      if (s.DC[y]) {
        s.DC[y] = 0;
        shadeRun(s, y, 0, xa - 1);
        shadeRun(s, y, xb + 1, W - 1);
        s.RMN[y] = RLO;
        s.RMX[y] = RHI;
      } else {
        if (lo < s.RMN[y]) s.RMN[y] = lo;
        if (hi > s.RMX[y]) s.RMX[y] = hi;
      }
    } else if (s.DC[y]) {
      // a row the clouds have moved over: its shade again, the sand's colour in the sun as it was
      s.DC[y] = 0;
      RLO = 0;
      RHI = 0;
      shadeRun(s, y, 0, W - 1);
      s.RMN[y] = RLO;
      s.RMX[y] = RHI;
    }
    let cm = 0;
    for (let i = 0; i < NWV; i++) if (CON_[i] && yc >= CMN[i] && yc < CMX[i]) cm |= 1 << i;
    const phy = ((yc * 455) >> 10) - sph, gl0 = 230 - y * 3;
    const cvr = y >= s.cy0 && y <= s.cy1;
    if (!cvr && !s.FF[y] && s.RMN[y] === 0 && s.RMX[y] === 0 && b < tl) {
      // open sea, as deep all along the row
      const dd = tl - b;
      let wi = dd >> 5;
      if (wi > 63) wi = 63;
      const ia = WI[wi], wr = WR[wi], wg = WG[wi], wb = WB[wi];
      let am = sa - (dd >> 6);
      if (am < 3) am = 3;
      // past where the sun glitters, with no crest or whitecap in the row, the swell and the clouds
      // alone
      let xs = W;
      if (!cm && !wcap) {
        xs = gl0 <= 0 ? 0 : tdiv(gl0 + 4, 5);
        if (xs > W) xs = W;
        for (let x = xs; x < W; x++) {
          const o = y * W + x;
          let r = wr >> 8, gg = wg >> 8, bb = wb >> 8;
          if (ia) {
            r = (SC[o * 3] * ia + wr) >> 8;
            gg = (SC[o * 3 + 1] * ia + wg) >> 8;
            bb = (SC[o * 3 + 2] * ia + wb) >> 8;
          }
          const k0 = (SIN[(phy + PHX[x]) & 1023] * am) >> 14;
          r += k0;
          gg += k0;
          bb += k0;
          const sd = SH[o];
          if (sd) {
            const shade = 256 - sd;
            r = (r * shade) >> 8;
            gg = (gg * shade) >> 8;
            bb = (bb * shade) >> 8;
          }
          display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, gg > 255 ? 255 : gg < 0 ? 0 : gg, bb > 255 ? 255 : bb < 0 ? 0 : bb);
        }
      }
      for (let x = 0; x < xs; x++) {
        const o = y * W + x;
        // the sand shows through until the water is about 13 rows deep
        let r = wr >> 8, gg = wg >> 8, bb = wb >> 8;
        if (ia) {
          r = (SC[o * 3] * ia + wr) >> 8;
          gg = (SC[o * 3 + 1] * ia + wg) >> 8;
          bb = (SC[o * 3 + 2] * ia + wb) >> 8;
        }
        const ph = (phy + PHX[x]) & 1023;
        const k0 = (SIN[ph] * am) >> 14;
        r += k0;
        gg += k0;
        bb += k0;
        if (wcap && SIN[ph] > 12000 && NZ[(((y + 13) & 31) << 5) | ((x + 7) & 31)] < wcap) {
          r += ((FOAM[0] - r) * 3) >> 2;
          gg += ((FOAM[1] - gg) * 3) >> 2;
          bb += ((FOAM[2] - bb) * 3) >> 2;
        }
        const gl = gl0 - x * 5;
        const sd = SH[o];
        if (gl > 0 && !sd && SIN[(ph + 256) & 1023] > 11000 && NZ[((y & 31) << 5) | (((x + (sph >> 5)) >> 2) & 31)] < gl) {
          r += 70;
          gg += 66;
          bb += 50;
        }
        let fo = 0;
        if (cm)
          for (let i = 0; i < NWV; i++) {
            if (!((cm >> i) & 1)) continue;
            const e = yc - CRW[i * W + x];
            if (e >= -640 && e < 0) {
              const k = tdiv((640 + e) * ck, 640);
              r += k;
              gg += k;
              bb += k;
            } else if (e >= 0 && e < 512) {
              const f = ((256 - (e >> 1)) * BRK[i]) >> 8;
              if (f > fo) fo = f;
              const k = ck - tdiv(e * ck, 512);
              r += k;
              gg += k;
              bb += k;
            }
          }
        if (fo) {
          const f = fo - NZ[((y & 31) << 5) | (x & 31)];
          if (f > 0) {
            const k = f * 3 > 230 ? 230 : f * 3;
            r += ((FOAM[0] - r) * k) >> 8;
            gg += ((FOAM[1] - gg) * k) >> 8;
            bb += ((FOAM[2] - bb) * k) >> 8;
          }
        }
        if (sd) {
          const shade = 256 - sd;
          r = (r * shade) >> 8;
          gg = (gg * shade) >> 8;
          bb = (bb * shade) >> 8;
        }
        display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, gg > 255 ? 255 : gg < 0 ? 0 : gg, bb > 255 ? 255 : bb < 0 ? 0 : bb);
      }
      continue;
    }
    if (!cvr && !s.FF[y] && b + s.RMN[y] >= tl) {
      // dry sand all along the row
      for (let x = 0, o = y * W; x < W; x++, o++) display.setPixel(x, y, SCS[o * 3], SCS[o * 3 + 1], SCS[o * 3 + 2]);
      continue;
    }
    // a wave's sheet is as thin at the shoreline as the sea there, and deepens up the beach
    let sht = ((yc - s.ys8) * 13) >> 8;
    if (sht < 0) sht = 0;
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      const h = b + E[o];
      // the water over it: the sea and anything under the water table, and the sheet of a wave
      let dd = -1;
      if (h < tl) dd = tl - h;
      const cv = s.CV[o];
      if (cv) {
        let d = ((s.FR8[x] - yc) * 13) >> 8;
        if (d > s.DM[x]) d = s.DM[x];
        if (d > sht) d = sht;
        dd = (dd < 0 ? 0 : dd) + d + 24;
      }
      let fo = s.FO[o];
      if (dd < 0 && !fo) {
        display.setPixel(x, y, SCS[o * 3], SCS[o * 3 + 1], SCS[o * 3 + 2]);
        continue;
      }
      let r = SC[o * 3], gg = SC[o * 3 + 1], bb = SC[o * 3 + 2];
      const w = WT[o];
      if (cv && w > 224 && h >= tl && b + 44 >= tl) {
        r = (bb * UR[w - 224]) >> 8;
        gg = (bb * UG[w - 224]) >> 8;
        bb = (bb * UB[w - 224]) >> 8;
      }
      const sd = SH[o];
      if (dd >= 0) {
        let wi = dd >> 5;
        if (wi > 63) wi = 63;
        const ia = WI[wi];
        r = (r * ia + WR[wi]) >> 8;
        gg = (gg * ia + WG[wi]) >> 8;
        bb = (bb * ia + WB[wi]) >> 8;
        if (h < tl) {
          // the swell, stronger as it feels the bottom, and the low sun glittering on its faces
          const ph = (phy + PHX[x]) & 1023;
          let am = sa - (dd >> 6);
          if (am < 3) am = 3;
          const k0 = (SIN[ph] * am) >> 14;
          r += k0;
          gg += k0;
          bb += k0;
          if (wcap && SIN[ph] > 12000 && NZ[(((y + 13) & 31) << 5) | ((x + 7) & 31)] < wcap) {
            r += ((FOAM[0] - r) * 3) >> 2;
            gg += ((FOAM[1] - gg) * 3) >> 2;
            bb += ((FOAM[2] - bb) * 3) >> 2;
          }
          const gl = gl0 - x * 5;
          if (gl > 0 && !sd && SIN[(ph + 256) & 1023] > 11000 && NZ[((y & 31) << 5) | (((x + (sph >> 5)) >> 2) & 31)] < gl) {
            r += 70;
            gg += 66;
            bb += 50;
          }
          // a crest coming in lifts the water ahead of it and breaks white behind it near the shore
          if (cm)
            for (let i = 0; i < NWV; i++) {
              if (!((cm >> i) & 1)) continue;
              const e = yc - CRW[i * W + x];
              if (e >= -640 && e < 0) {
                const k = tdiv((640 + e) * ck, 640);
                r += k;
                gg += k;
                bb += k;
              } else if (e >= 0 && e < 512) {
                const f = ((256 - (e >> 1)) * BRK[i]) >> 8;
                if (f > fo) fo = f;
                const k = ck - tdiv(e * ck, 512);
                r += k;
                gg += k;
                bb += k;
              }
            }
        }
      }
      // foam, as lace: it bursts from the thin places first
      if (fo) {
        const f = fo - NZ[((y & 31) << 5) | (x & 31)];
        if (f > 0) {
          const k = f * 3 > 230 ? 230 : f * 3;
          r += ((FOAM[0] - r) * k) >> 8;
          gg += ((FOAM[1] - gg) * k) >> 8;
          bb += ((FOAM[2] - bb) * k) >> 8;
        }
      }
      if (sd) {
        const shade = 256 - sd;
        r = (r * shade) >> 8;
        gg = (gg * shade) >> 8;
        bb = (bb * shade) >> 8;
      }
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, gg > 255 ? 255 : gg < 0 ? 0 : gg, bb > 255 ? 255 : bb < 0 ? 0 : bb);
    }
  }
}
