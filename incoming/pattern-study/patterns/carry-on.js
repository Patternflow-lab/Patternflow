// ===== Patternflow pattern =====
// Title:   Carry-On
// Family:  xraybelt
// Idea:    Bags ride a belt past an X-ray source of two energies, so everything packed in them is drawn by how much of the ray it stops and coloured by what it is made of, light things amber, dense things blue, and where they lie over one another both add up and turn green; things at the bottom of a bag and things under its lid slide across each other as it passes, and now and then the belt stops and the voltage climbs until cloth, fruit and plastic fade and only the metal still burns.
// Author:  patternflow-lab
// Date:    2026-12-21
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 644; dual-energy X-ray imaging (Robert Alvarez and Albert Macovski, 1976)
// Round:   644
// ===============================
// @matrix 64x128
// @knobs Volts=-1..1, Packing=0..4, Slice=-1..1, Angle=-1..1
//
// Knob 1: Volts. The voltage on the tube. At -1 the rays are soft and everything stops them, so a
// bag is a crowd of solid glowing bodies; in the middle cloth is a haze and glass a bright rim; at 1
// the rays go through all but metal, which burns, and a cloth bag is gone from round its batteries.
// Knob 2: Packing. How much is in each bag: one thing at 0, four at 2, eleven at 4. Turned up, the
// things drop in one after another; the fuller the bags, the shorter the exposure.
// Knob 3: Slice. Which part of a bag's depth is drawn. At -1 only what lies at the bottom, in the
// middle all of it, at 1 only what lies under the lid.
// Knob 4: Angle. Where the source stands. In the middle it looks straight down; toward -1 and 1 it
// looks in from one side, so the bottom and the lid slide apart and the things between them part.
//
// The belt is a ring of 256 rows, and each of the three depths of a bag has one of its own. A depth
// holds, for each LED, how much light stuff and how much dense stuff a ray meets there. Things are
// made of a few parts, balls, rods, tubes, rings and slabs, and a part adds the length of the ray's
// way through it: long through the middle of a ball, short through the middle of a bottle and long
// again through its walls. A bag is worked out from one random number, two parts at a time, while it
// is still above the panel. Each thing goes where it covers the least of the others, and one that
// would lie on them too much is left out for the next. Some bags hold a hand fan somebody left on,
// and its blades are the only thing drawn a frame at a time. The source is a point, so the depth
// nearer to it runs a little faster down the panel. A frame adds the three depths up, weighs the two
// sums by what the tube's voltage lets through, and looks up how bright and which colour that is.

const W = 64, H = 128;
const BW = 80, BH = 256, LN = BW * BH; // one depth of the belt: 80 columns, 256 rows round a ring
const TICK = 16667; // 60 ticks a second
const SPD = 10923; // the belt's speed, LEDs a tick, Q16: ten LEDs a second
const PAR = 15; // how much faster the depth under the lid runs, of 256
const NPK = [1, 2, 4, 7, 11]; // things in a bag at Packing 0..4
const RAMP = 273; // how much a tick the belt gains or loses starting and stopping
const NBAG = 6;

// the knobs' anchors at -1, 0 and 1
const KOA = [760, 256, 22]; // how much light stuff stops, Q8
const KMA = [700, 256, 440]; // how much dense stuff stops
const EXP = [256, 256, 256, 196, 144]; // the exposure at Packing 0..4: the fuller the bags, the shorter

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 1024 to the turn, Q8
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(16 * q * 256, 1310720 - 4 * q);
  SIN[a] = a < 512 ? v : -v;
}
const COS = (a) => SIN[(a + 256) & 1023];

// the square root of a non-negative integer, rounded down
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

// the way of a ray through a round body by how far from its middle it goes, 0 to 255; and by the
// square of that, solid and as a tube with a wall of an eighth
const PS = new Int32Array(256), PQ = new Int32Array(256), PH = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  PS[i] = i === 0 ? 255 : isqrt(65536 - i * i);
  const a = isqrt(65536 - i * 256), c = i < 176 ? isqrt(44944 - i * 256) : 0;
  PQ[i] = a > 255 ? 255 : a;
  const h = ((a - c) * 440) >> 8;
  PH[i] = h > 255 ? 255 : h;
}

// how bright a stop is, 0 to 127, by the stop over four
const SAT = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const x = tdiv(i * 1024, 150);
  SAT[i] = 127 - tdiv(127 * 256, 256 + x + ((x * x) >> 9));
}

// which of 16 stuffs, light to dense, two stops over four make
const RT = new Int32Array(4096);
for (let o = 0; o < 64; o++) for (let m = 0; m < 64; m++) RT[o * 64 + m] = o + m > 0 ? tdiv(m * 15 + ((o + m) >> 1), o + m) : 0;

// the colours of the 16 stuffs by how bright, as 0xRRGGBB: five stops each for light things,
// middling and dense
const CT = new Int32Array(16 * 128);
{
  const A = [0, 0, 0, 78, 8, 34, 222, 70, 16, 255, 160, 48, 255, 226, 150];
  const G = [0, 0, 0, 0, 46, 40, 10, 144, 78, 84, 226, 124, 206, 255, 204];
  const B = [0, 0, 0, 14, 38, 128, 28, 78, 232, 84, 186, 255, 226, 246, 255];
  for (let k = 0; k < 16; k++) {
    // from light to middling between 4 and 7 of 15, from middling to dense between 7 and 10
    const u = k <= 4 ? 0 : k >= 7 ? 256 : tdiv((k - 4) * 256, 3), v = k <= 7 ? 0 : k >= 10 ? 256 : tdiv((k - 7) * 256, 3);
    for (let t = 0; t < 128; t++) {
      const i = t >> 5, f = t & 31;
      let rgb = 0;
      for (let c = 0; c < 3; c++) {
        const p = i * 3 + c;
        const a = A[p] + tdiv((A[p + 3] - A[p]) * f, 32);
        const g = G[p] + tdiv((G[p + 3] - G[p]) * f, 32);
        const b = B[p] + tdiv((B[p + 3] - B[p]) * f, 32);
        const x = a + (((g - a) * u) >> 8);
        rgb = (rgb << 8) | (x + (((b - x) * v) >> 8));
      }
      CT[k * 128 + t] = rgb;
    }
  }
}

// the parts
const BALL = 0; // a ball, or a rod with round ends from (x1,y1) to (x2,y2)
const TUBE = 1; // the same, hollow
const RING = 2; // a ring of radius R and thickness w; only the side toward (x2,y2) if that is given
const SLAB = 3; // a flat board of half sizes x2, y2 with corners of radius R
const EDGE = 4; // the same board's rim, w thick
const ZIP = 5; // the rim as a dashed line

// the things a bag may hold, a row a part: kind, x1, y1, x2, y2, R, w, light, dense; Q4 LEDs
const TH = [
  // 0 an orange
  [BALL, 0, 0, 0, 0, 104, 0, 190, 0, BALL, 0, 0, 0, 0, 26, 0, 60, 0],
  // 1 a bottle, half full
  [TUBE, 0, -82, 0, 158, 88, 0, 150, 0, BALL, 0, 28, 0, 158, 72, 0, 90, 0, BALL, 0, -192, 0, -152, 34, 0, 90, 20, SLAB, 0, -224, 42, 22, 8, 0, 20, 170],
  // 2 a coil of cable
  [RING, -33, -30, 0, 0, 128, 22, 40, 150, RING, -25, -24, 0, 0, 82, 22, 40, 150, BALL, 77, 30, 127, 120, 20, 0, 40, 130, SLAB, 143, 150, 40, 30, 8, 0, 50, 230],
  // 3 a laptop
  [SLAB, 0, 2, 272, 192, 32, 0, 54, 38, SLAB, -152, 86, 64, 70, 12, 0, 30, 90, SLAB, 0, 86, 64, 70, 12, 0, 30, 90, SLAB, 152, 86, 64, 70, 12, 0, 30, 90, BALL, -220, -174, 220, -174, 20, 0, 0, 130, RING, 140, -82, 0, 0, 40, 18, 0, 120],
  // 4 headphones
  [RING, 0, 12, 0, -16, 150, 24, 80, 90, TUBE, -150, 28, -150, 96, 66, 0, 170, 0, TUBE, 150, 28, 150, 96, 66, 0, 170, 0, BALL, -150, 62, -150, 62, 34, 0, 0, 250, BALL, 150, 62, 150, 62, 34, 0, 0, 250],
  // 5 a camera
  [SLAB, 0, 23, 168, 112, 32, 0, 64, 36, RING, 16, 31, 0, 0, 82, 20, 0, 200, RING, 16, 31, 0, 0, 42, 18, 40, 120, SLAB, -120, -113, 34, 22, 8, 0, 20, 130, BALL, -122, -17, -122, 87, 28, 0, 0, 180],
  // 6 scissors
  [BALL, -50, -194, 44, 90, 23, 0, 0, 200, BALL, 50, -194, -44, 90, 23, 0, 0, 200, RING, 66, 144, 0, 0, 52, 22, 190, 20, RING, -66, 144, 0, 0, 52, 22, 190, 20],
  // 7 three batteries
  [BALL, -90, -64, -90, 64, 40, 0, 20, 230, BALL, 0, -64, 0, 64, 40, 0, 20, 230, BALL, 90, -64, 90, 64, 40, 0, 20, 230],
  // 8 a book
  [SLAB, 0, 0, 136, 184, 12, 0, 118, 0, BALL, -108, -168, -108, 168, 22, 0, 90, 0],
  // 9 a shoe
  [TUBE, -111, -28, 33, 12, 84, 0, 150, 0, TUBE, 89, 20, 133, 24, 62, 0, 130, 0, BALL, -157, 88, 169, 84, 24, 0, 150, 0, BALL, -97, 58, 43, 66, 18, 0, 0, 130],
  // 10 an umbrella
  [BALL, 29, -289, 29, 241, 20, 0, 0, 220, TUBE, 29, -209, 29, 121, 56, 0, 90, 20, RING, -17, 241, 0, 16, 46, 22, 170, 10],
  // 11 a rolled shirt
  [BALL, -150, 0, 150, 0, 104, 0, 60, 0, BALL, -110, 20, 130, 14, 56, 0, 36, 0],
  // 12 a watch
  [RING, 0, 0, 0, 0, 72, 24, 0, 230, BALL, 0, 0, 0, 0, 34, 0, 0, 130, BALL, 0, -100, 0, -216, 30, 0, 110, 0, BALL, 0, 100, 0, 216, 30, 0, 110, 0],
  // 13 a frying pan
  [SLAB, 0, -104, 144, 144, 144, 0, 0, 44, RING, 0, -104, 0, 0, 146, 24, 0, 190, BALL, 0, 56, 0, 246, 28, 0, 100, 60],
  // 14 a hand fan, left on; its blades are drawn a frame at a time
  [RING, 0, -76, 0, 0, 150, 20, 120, 0, BALL, 0, -76, 0, -76, 32, 0, 0, 220, BALL, 0, -76, 0, 120, 12, 0, 0, 90, TUBE, 0, 120, 0, 210, 36, 0, 150, 0, BALL, 0, 136, 0, 200, 20, 0, 0, 230],
  // 15 a rubber duck
  [TUBE, -43, 45, 51, 45, 92, 0, 180, 0, TUBE, 67, -75, 67, -75, 62, 0, 180, 0, BALL, 127, -67, 157, -63, 22, 0, 160, 0, BALL, -123, 5, -153, -25, 26, 0, 110, 0],
  // 16 a bulb
  [TUBE, 0, -37, 0, -37, 104, 0, 150, 0, SLAB, 0, 97, 46, 44, 10, 0, 20, 170, BALL, -24, -27, 24, -27, 16, 0, 0, 160, BALL, -26, -27, -16, 57, 15, 0, 0, 110, BALL, 26, -27, 16, 57, 15, 0, 0, 110],
  // 17 a mug
  [RING, -32, 0, 0, 0, 100, 26, 150, 40, SLAB, -32, 0, 92, 92, 92, 0, 60, 14, RING, 84, 0, 16, 0, 52, 22, 140, 40],
  // 18 a spoon and a fork
  [BALL, -72, -161, -72, -121, 52, 0, 0, 120, BALL, -72, -81, -72, 199, 20, 0, 0, 200, BALL, 68, -61, 68, 199, 20, 0, 0, 200, BALL, 28, -201, 36, -81, 17, 0, 0, 190, BALL, 68, -201, 68, -81, 17, 0, 0, 190, BALL, 108, -201, 100, -81, 17, 0, 0, 190],
  // 19 a ukulele, only ever in its own case
  [TUBE, 0, 229, 0, 249, 190, 0, 150, 0, TUBE, 0, 49, 0, 59, 144, 0, 120, 0, RING, 0, 139, 0, 0, 66, 20, 170, 0, SLAB, 0, -191, 34, 180, 8, 0, 120, 0, SLAB, 0, -391, 52, 48, 12, 0, 120, 0, SLAB, 0, 289, 60, 12, 4, 0, 90, 40, BALL, -14, -371, -14, 279, 15, 0, 0, 120, BALL, 16, -371, 16, 279, 15, 0, 0, 120, BALL, -60, -411, -60, -411, 24, 0, 0, 230, BALL, 60, -411, 60, -411, 24, 0, 0, 230, BALL, -60, -367, -60, -367, 24, 0, 0, 230, BALL, 60, -367, 60, -367, 24, 0, 0, 230],
];
const FAN = 14, HUB = 76, REACH = 140, BLADE = 130, SPIN = 9; // the fan's row, its hub up from its middle, and its blades
const NT = 19; // a prime, so any step through them meets every one
const HW = [7, 6, 12, 17, 14, 11, 9, 9, 9, 13, 6, 16, 6, 11, 11, 12, 7, 10, 8, 12]; // half as wide and half as high as each is, LEDs
const HL = [7, 16, 12, 13, 11, 9, 14, 7, 12, 7, 20, 7, 16, 18, 16, 9, 9, 8, 14, 28];

function newState() {
  return {
    L: [new Uint16Array(LN), new Uint16Array(LN), new Uint16Array(LN)], // light stuff low, dense high
    bag: Array.from({ length: NBAG }, () => ({ y: 0, hy: 0, seed: 1, done: 0, full: 0, over: 0, seen: 0, on: 0, fx: 0, fy: 0, fz: 0 })),
    nb: 0, top: 0, B: 0, V: 0, mode: 0, tm: 0, wait: 3, sort: 0, again: 0, from: 0, dv: 0, ds: 0,
    acc: 0, rs: 1, br: 1, init: 0, n: 4, pc: 0, p0: 0, p1: 0,
    ph: 0, k1: 0, k2: 512, k3: 0, k4: 15, A: new Uint32Array(W + 1),
  };
}

const rnd = (s, n) => {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return Math.floor(((s.rs >>> 16) * n) / 65536);
};
// the bag's own dice, thrown again from its seed whenever it is worked out
const brn = (s, n) => {
  let r = s.br;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.br = r >>> 0;
  return Math.floor(((s.br >>> 16) * n) / 65536);
};

// add one part to a depth of the belt; (fx,fy) is where the thing is, Q4, and (fc,fs) how it is
// turned; a thing's own y runs down the panel, the belt's rows run up it
function part(s, z, fx, fy, fc, fs, kd, x1, y1, x2, y2, R, w, o, m) {
  const pc = s.pc++;
  if (pc < s.p0 || pc >= s.p1) return;
  const L = s.L[z];
  const ax = fx + ((x1 * fc - y1 * fs) >> 8), ay = fy - ((x1 * fs + y1 * fc) >> 8);
  let ux = fc, uy = -fs, len = 0, x0, xa, y0, ya;
  if (kd <= TUBE) {
    const bx = fx + ((x2 * fc - y2 * fs) >> 8) - ax, by = fy - ((x2 * fs + y2 * fc) >> 8) - ay;
    len = isqrt(bx * bx + by * by);
    if (len > 0) {
      ux = tdiv(bx * 256, len);
      uy = tdiv(by * 256, len);
    }
    x0 = ax + (bx < 0 ? bx : 0) - R;
    xa = ax + (bx > 0 ? bx : 0) + R;
    y0 = ay + (by < 0 ? by : 0) - R;
    ya = ay + (by > 0 ? by : 0) + R;
  } else {
    const ex = kd === RING ? R + w : ((x2 * iabs(ux) + y2 * iabs(uy)) >> 8) + w + 10;
    const ey = kd === RING ? R + w : ((x2 * iabs(uy) + y2 * iabs(ux)) >> 8) + w + 10;
    x0 = ax - ex;
    xa = ax + ex;
    y0 = ay - ey;
    ya = ay + ey;
  }
  x0 = x0 < 0 ? 0 : x0 >> 4;
  xa = xa >> 4 > BW - 1 ? BW - 1 : xa >> 4;
  y0 >>= 4;
  ya >>= 4;
  // which side of a ring is kept
  const hx = kd === RING ? (x2 * fc - y2 * fs) >> 8 : 0, hy = kd === RING ? -((x2 * fs + y2 * fc) >> 8) : 0;
  const hs = kd === RING ? w : 0;
  const R2 = R * R, ri = (R - w) * (R - w), ro = (R + w) * (R + w);
  for (let y = y0; y <= ya; y++)
    for (let x = x0; x <= xa; x++) {
      const dx = x * 16 + 8 - ax, dy = y * 16 + 8 - ay;
      let t;
      if (kd <= TUBE) {
        let q = (dx * ux + dy * uy) >> 8;
        q = q < 0 ? 0 : q > len ? len : q;
        const ex = dx - ((q * ux) >> 8), ey = dy - ((q * uy) >> 8), d2 = ex * ex + ey * ey;
        if (d2 >= R2) continue;
        const d = tdiv(d2 * 256, R2);
        t = kd === BALL ? PQ[d] : PH[d];
      } else if (kd === RING) {
        if (dx * hx + dy * hy < 0) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < ri || d2 >= ro) continue;
        const d = iabs(isqrt(d2) - R);
        if (d >= hs) continue;
        t = PS[tdiv(d * 256, hs)];
      } else {
        const lx = (dx * ux + dy * uy) >> 8, ly = (dy * ux - dx * uy) >> 8;
        const qx = iabs(lx) - x2 + R, qy = iabs(ly) - y2 + R;
        const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0;
        const sd = (mx === 0 ? my : my === 0 ? mx : isqrt(mx * mx + my * my)) + (qx < 0 && qy < 0 ? (qx > qy ? qx : qy) : 0) - R;
        if (kd === SLAB) {
          if (sd >= 8) continue;
          t = sd <= -8 ? 255 : (8 - sd) << 4;
        } else {
          const d = iabs(sd);
          if (d >= w) continue;
          if (kd === ZIP && ((((qx > qy ? ly : lx) + 4096) >> 5) & 1)) continue;
          t = PS[tdiv(d * 256, w)];
        }
      }
      const p = (y & 255) * BW + x, v = L[p];
      const a = (v & 255) + ((o * t) >> 8), b = (v >> 8) + ((m * t) >> 8);
      L[p] = (a > 255 ? 255 : a) | ((b > 255 ? 255 : b) << 8);
    }
}

// a thing from the table
function thing(s, z, k, fx, fy, fc, fs) {
  const T = TH[k];
  for (let i = 0; i < T.length; i += 9) part(s, z, fx, fy, fc, fs, T[i], T[i + 1], T[i + 2], T[i + 3], T[i + 4], T[i + 5], T[i + 6], T[i + 7], T[i + 8]);
}

// what kind of bag a seed is, and half its height in LEDs
const kindOf = (seed) => {
  const k = seed % 20;
  return k < 8 ? 0 : k < 12 ? 1 : k < 16 ? 2 : k < 18 ? 3 : 4;
};
const HYB = [29, 20, 29, 17, 33];
const SWAY = [5, 4, 9, 5, 13]; // how far off the middle of the belt each may lie, LEDs

// work out parts p0 to p1 of a bag
const PX = new Int32Array(12), PY = new Int32Array(12), PW = new Int32Array(12), PT = new Int32Array(12);
function pack(s, b, p0, p1) {
  s.br = b.seed;
  s.pc = 0;
  s.p0 = p0;
  s.p1 = p1;
  b.on = 0;
  const kd = kindOf(b.seed);
  // laid down askew, and some of them the other way up
  const up = brn(s, kd === 4 ? 2 : 3) === 0 ? 512 : 0;
  const a = (brn(s, kd === 4 ? 12 : 36) - (kd === 4 ? 6 : 18) + up + 1024) & 1023, c = COS(a), n = SIN[a];
  const X = (40 - SWAY[kd]) * 16 + brn(s, SWAY[kd] * 32 + 1), Y = b.y * 16;
  const P = (z, k, x1, y1, x2, y2, R, w, o, m) => part(s, z, X, Y, c, n, k, x1, y1, x2, y2, R, w, o, m);
  let hx, hy; // the room inside, LEDs
  if (kd === 0) {
    // a wheeled case: two shells, a zip, the pull-out handle's rails, four wheels; some are aluminium
    hx = 22 + brn(s, 3);
    const al = brn(s, 3) === 0;
    hy = 25;
    for (let z = 0; z <= 2; z += 2) {
      P(z, SLAB, 0, 0, hx * 16, hy * 16, 72, 0, al ? 4 : 16, al ? 10 : 0);
      P(z, EDGE, 0, 0, hx * 16, hy * 16, 72, 18, al ? 16 : 84, al ? 90 : 0);
      P(z, BALL, -hx * 16 + 50, hy * 16 + 26, -hx * 16 + 80, hy * 16 + 26, 36, 0, 130, 60);
      P(z, BALL, hx * 16 - 80, hy * 16 + 26, hx * 16 - 50, hy * 16 + 26, 36, 0, 130, 60);
    }
    P(1, ZIP, 0, 0, hx * 16 - 22, hy * 16 - 22, 56, 18, 0, 150);
    P(0, BALL, -128, -hy * 16 + 20, -128, hy * 16 - 60, 19, 0, 0, 84);
    P(0, BALL, 128, -hy * 16 + 20, 128, hy * 16 - 60, 19, 0, 0, 84);
    P(1, RING, 0, -hy * 16, 0, -16, 60, 20, 130, 30);
  } else if (kd === 1) {
    // a sports bag: soft ends, a zip along the top, two handles
    hx = 26;
    hy = 15;
    for (let z = 0; z <= 2; z += 2) {
      P(z, SLAB, 0, 0, hx * 16, hy * 16, 176, 0, 18, 0);
      P(z, EDGE, 0, 0, hx * 16, hy * 16, 176, 18, 84, 0);
    }
    P(2, ZIP, 0, 0, 340, 0, 0, 18, 0, 170);
    P(2, RING, 0, -230, 0, -16, 96, 20, 110, 0);
    P(0, RING, 0, 230, 0, 16, 96, 20, 110, 0);
    P(2, BALL, -96, -226, -96, -226, 24, 0, 0, 200);
    P(2, BALL, 96, -226, 96, -226, 24, 0, 0, 200);
  } else if (kd === 2) {
    // a backpack: a round top, a loop, a pocket, two buckles
    hx = 20;
    hy = 25;
    for (let z = 0; z <= 2; z += 2) {
      P(z, SLAB, 0, 0, hx * 16, hy * 16, 208, 0, 18, 0);
      P(z, EDGE, 0, 0, hx * 16, hy * 16, 208, 18, 84, 0);
    }
    P(2, EDGE, 0, 208, 224, 144, 80, 22, 70, 0);
    P(2, ZIP, 0, 64, 180, 0, 0, 18, 0, 170);
    P(0, RING, 0, -hy * 16 + 4, 0, -16, 64, 22, 130, 0);
    P(0, SLAB, -176, 90, 40, 24, 8, 0, 0, 180);
    P(0, SLAB, 176, 90, 40, 24, 8, 0, 0, 180);
  } else if (kd === 3) {
    // a tray
    hx = 23;
    hy = 14;
    P(0, SLAB, 0, 0, hx * 16, hy * 16, 64, 0, 12, 0);
    P(0, EDGE, 0, 0, hx * 16, hy * 16, 64, 24, 90, 0);
    P(2, EDGE, 0, 0, hx * 16 + 40, hy * 16 + 40, 96, 30, 120, 0);
  } else {
    // a ukulele in its case
    hx = 14;
    hy = 30;
    P(0, SLAB, 0, 0, 256, 500, 208, 0, 18, 0);
    P(0, EDGE, 0, 0, 256, 500, 208, 18, 84, 0);
    P(2, EDGE, 0, 0, 256, 500, 208, 18, 84, 0);
    thing(s, 1, 19, X, Y, c, n);
  }
  // the things in it, each where there is most room left
  let nt = s.n;
  if (kd === 1) nt = (nt * 3 + 3) >> 2;
  else if (kd === 3) nt = (nt + 3) >> 2;
  else if (kd === 4) nt = nt >> 2;
  let k = brn(s, NT);
  const st = 1 + brn(s, NT - 1), z0 = brn(s, 3);
  let spare = NT - NPK[4];
  for (let i = 0; i < nt; i++) {
    const z = (z0 + i * 2) % 3;
    let ta = 0, ex = 0, ey = 0, bx = 0, by = 0;
    for (let g = 0; g < 4; g++) {
      k = (k + st) % NT;
      // long things lie along the bag, the rest any way round
      ta = brn(s, 1024);
      if (HL[k] > 13) ta = ((ta >> 3) - 64 + (hx > hy ? 256 : 0) + (ta & 1) * 512 + 1024) & 1023;
      else if (k === 3) ta = ((ta >> 4) - 32 + 1024) & 1023;
      const tc = iabs(COS(ta)), tn = iabs(SIN[ta]);
      ex = (HW[k] * tc + HL[k] * tn + 128) >> 8;
      ey = (HL[k] * tc + HW[k] * tn + 128) >> 8;
      let lx = hx - ex - 1, ly = hy - ey - 1;
      lx = lx < 0 ? 0 : lx;
      ly = ly < 0 ? 0 : ly;
      let bs = 1000000;
      for (let t = 0; t < 10; t++) {
        const x = brn(s, 2 * lx + 1) - lx, y = brn(s, 2 * ly + 1) - ly;
        // how much of the others it would lie on
        let sc = 0;
        for (let j = 0; j < i; j++) {
          const dx = ex + PW[j] - iabs(x - PX[j]), dy = ey + PT[j] - iabs(y - PY[j]);
          if (dx > 0 && dy > 0) sc += dx * dy;
        }
        if (sc < bs) {
          bs = sc;
          bx = x;
          by = y;
        }
      }
      // when a quarter of it would lie on others, the next thing is tried instead
      if (bs <= ex * ey || spare <= 0) break;
      spare--;
    }
    PX[i] = bx;
    PY[i] = by;
    PW[i] = ex;
    PT[i] = ey;
    ta = (ta + a) & 1023;
    const fx = X + ((bx * c - by * n) >> 4), fy = Y - ((bx * n + by * c) >> 4);
    thing(s, z, k, fx, fy, COS(ta), SIN[ta]);
    if (k === FAN && s.pc <= p1) {
      b.on = 1;
      b.fz = z;
      b.fx = fx + ((HUB * SIN[ta]) >> 8);
      b.fy = fy - Y + ((HUB * COS(ta)) >> 8);
    }
  }
  b.full = p1 >= s.pc ? 1 : 0;
  b.done = b.full ? s.pc : p1;
}

// clear a bag's rows of the belt, and the gap above it
function wipe(s, b) {
  for (let y = b.y - b.hy - 2; y < b.y + b.hy + 7; y++)
    for (let z = 0; z < 3; z++) s.L[z].fill(0, (y & 255) * BW, (y & 255) * BW + BW);
}

// put the next bag on the belt, above the others
function load(s) {
  const b = s.bag[s.nb++];
  b.seed = (rnd32() | 1) >>> 0;
  b.hy = HYB[kindOf(b.seed)];
  b.y = s.top + b.hy + 2;
  s.top = b.y + b.hy + 7;
  b.done = 0;
  b.full = 0;
  b.over = 0;
  b.seen = 0;
  wipe(s, b);
}

// a rise from 0 to 256 and back: ticks spent still, rising, up, and falling
function swell(t, a, b, c, d) {
  t -= a;
  if (t <= 0) return 0;
  if (t < b) return tdiv(t * 256, b);
  t -= b + c;
  if (t <= 0) return 256;
  return t < d ? 256 - tdiv(t * 256, d) : 0;
}

// the belt runs, and every second or third bag it stops under the source for a look: the voltage
// climbs until only metal is left, or the slice goes down to the bottom of the bag and up to the
// lid; now and then the belt backs up a little and the bag gets the other look as well
function belt(s) {
  if (s.mode === 0) {
    const c = s.B >> 16;
    for (let i = 0; i < s.nb; i++) {
      const b = s.bag[i];
      if (b.seen || b.y - c > 4) continue;
      b.seen = 1;
      if (--s.wait <= 0) {
        s.mode = 1;
        s.sort = rnd(s, 2);
        s.again = rnd(s, 3) === 0 ? 1 : 0;
      }
    }
  } else if (s.mode === 1) {
    s.V -= RAMP;
    if (s.V <= 0) {
      s.V = 0;
      s.mode = 2;
      s.tm = 0;
    }
  } else if (s.mode === 2) {
    const t = ++s.tm;
    if (s.sort === 0) {
      // where the knob already has the voltage high, it falls instead
      const v = swell(t, 40, 110, 70, 110);
      s.dv = s.k1 > 64 ? -v : v;
    } else s.ds = swell(t, 40, 80, 40, 60) - swell(t, 220, 60, 40, 80);
    if (t >= (s.sort === 0 ? 360 : 430)) {
      s.dv = 0;
      s.ds = 0;
      s.mode = s.again ? 3 : 4;
      s.from = s.B;
    }
  } else if (s.mode === 3) {
    if (s.from - s.B < 10 * 65536) s.V = s.V - RAMP < -SPD ? -SPD : s.V - RAMP;
    else {
      s.V += RAMP;
      if (s.V >= 0) {
        s.V = 0;
        s.again = 0;
        s.sort = 1 - s.sort;
        s.mode = 2;
        s.tm = 0;
      }
    }
  } else {
    s.V += RAMP;
    if (s.V >= SPD) {
      s.V = SPD;
      s.mode = 0;
      s.wait = 2 + rnd(s, 2);
    }
  }
}

function tick(s) {
  belt(s);
  s.B += s.V;
  s.ph = (s.ph + SPIN) & 1023;
  if (s.B >= 67108864) {
    // the belt's rows come round every 256, so the count can start again
    s.B -= 67108864;
    s.from -= 67108864;
    s.top -= 1024;
    for (let i = 0; i < s.nb; i++) s.bag[i].y -= 1024;
  }
  const c = s.B >> 16;
  if (s.bag[0].y + s.bag[0].hy < c - 88) {
    const b = s.bag[0];
    for (let i = 1; i < s.nb; i++) s.bag[i - 1] = s.bag[i];
    s.bag[s.nb - 1] = b;
    s.nb--;
  }
  if (s.top < c + 94 && s.nb < NBAG) load(s);
  // one bag at a time: two more parts into it, or, where it holds too much, all of it again
  for (let i = 0; i < s.nb; i++) {
    const b = s.bag[i];
    if (b.over === 1) {
      if ((s.ph & 1) === 1) {
        wipe(s, b);
        pack(s, b, 0, 1000);
        b.over = 0;
      }
      break;
    }
    if (b.full === 0) {
      pack(s, b, b.done, b.done + 2);
      break;
    }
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
  const n = NPK[(s.k2 + 128) >> 8];
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.n = n;
    s.V = SPD;
    s.top = -90;
    s.B = -20 * 65536;
    while (s.top < 90) load(s);
    for (let i = 0; i < s.nb; i++) pack(s, s.bag[i], 0, 1000);
  }
  if (n !== s.n) {
    // the first things of a bag are the same however many there are, so more only go in on top
    for (let i = 0; i < s.nb; i++) {
      if (n < s.n) s.bag[i].over = 1;
      else s.bag[i].full = 0;
    }
    s.n = n;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// how much of a fan's blade a ray meets, 0 to 256: an egg lying along (c,n) from the hub
function blade(dx, dy, c, n) {
  const u = ((dx * c + dy * n) >> 8) - 80, v = (dy * c - dx * n) >> 8;
  const q = ((u * u * 18) >> 8) + ((v * v * 60) >> 8);
  return q >= 256 ? 0 : q < 128 ? 256 : (256 - q) * 2;
}
const FX = new Int32Array(NBAG), FY = new Int32Array(NBAG), FO = new Int32Array(NBAG);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const A = s.A;
  let e = s.k1 + s.dv;
  e = e < -256 ? -256 : e > 256 ? 256 : e;
  // how much of each depth is drawn, and the brighter the fewer there are
  let v = s.k3 + s.ds;
  v = v < -256 ? -256 : v > 256 ? 256 : v;
  v = (v * (512 - iabs(v))) >> 8; // most of the change is near the middle
  const kn = s.k2 > 1023 ? 3 : s.k2 >> 8;
  const ex = EXP[kn] + (((EXP[kn + 1] - EXP[kn]) * (s.k2 - kn * 256)) >> 8);
  const q = iabs(v), up = ((256 + (q >> 1)) * ex) >> 8;
  const ko = (at3(KOA, e) * up) >> 8, km = (at3(KMA, e) * up) >> 8;
  const far = 256 - ((q * 236) >> 8), mid = 256 - ((q * 200) >> 8);
  const WZ = [v > 0 ? far : 256, mid, v < 0 ? far : 256];
  // the fans on the panel: where their hubs are, and which way their three blades point
  let nf = 0;
  for (let i = 0; i < s.nb; i++) {
    const b = s.bag[i];
    if (b.on === 0) continue;
    const fy = 1024 + tdiv((s.B - (b.y * 16 + b.fy - 8) * 4096) >> 4, 256 + (b.fz - 1) * PAR);
    if (fy < -REACH || fy > H * 16 + REACH) continue;
    FX[nf] = b.fx - 136 - (((b.fz - 1) * s.k4 * 7) >> 4);
    FY[nf] = fy;
    FO[nf++] = (BLADE * WZ[b.fz]) >> 8;
  }
  const ca = COS(s.ph), sa = SIN[s.ph], cb = COS((s.ph + 341) & 1023), sb = SIN[(s.ph + 341) & 1023], cc = COS((s.ph + 683) & 1023), sc = SIN[(s.ph + 683) & 1023];
  for (let y = 0; y < H; y++) {
    A.fill(0);
    for (let z = 0; z < 3; z++) {
      const u = (s.B >> 8) - (y - 64) * (256 + (z - 1) * PAR), r0 = u >> 8, f = u & 255;
      const wb = (f * WZ[z]) >> 8, wa = WZ[z] - wb;
      const sh = ((z - 1) * s.k4 * 7), sx = sh >> 8, g = sh & 255;
      const L = s.L[z], a = (r0 & 255) * BW + 8 + sx, b = ((r0 + 1) & 255) * BW + 8 + sx;
      // two rows and two columns of the belt round this LED, light and dense side by side in one word
      let c0 = L[a], c1 = L[b];
      let p = ((((c0 | (c0 << 8)) & 0xff00ff) * wa + ((c1 | (c1 << 8)) & 0xff00ff) * wb) >>> 8) & 0xff00ff;
      for (let x = 0; x < W; x++) {
        c0 = L[a + x + 1];
        c1 = L[b + x + 1];
        const n = ((((c0 | (c0 << 8)) & 0xff00ff) * wa + ((c1 | (c1 << 8)) & 0xff00ff) * wb) >>> 8) & 0xff00ff;
        A[x] += ((p * (256 - g) + n * g) >>> 8) & 0xff00ff;
        p = n;
      }
    }
    for (let i = 0; i < nf; i++) {
      const dy = y * 16 - FY[i];
      if (dy < -REACH || dy > REACH) continue;
      let xa = (FX[i] - REACH) >> 4, xb = (FX[i] + REACH) >> 4;
      xa = xa < 0 ? 0 : xa;
      xb = xb > W - 1 ? W - 1 : xb;
      for (let x = xa; x <= xb; x++) {
        const dx = x * 16 - FX[i], t = blade(dx, dy, ca, sa) + blade(dx, dy, cb, sb) + blade(dx, dy, cc, sc);
        A[x] += ((t * FO[i]) >> 8) << 16;
      }
    }
    for (let x = 0; x < W; x++) {
      const t = A[x];
      if (t === 0) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      let o = ((t & 65535) * ko) >> 10, m = ((t >>> 16) * km) >> 10;
      let l = o + m;
      l = l > 255 ? 255 : l;
      o = o > 63 ? 63 : o;
      m = m > 63 ? 63 : m;
      const c = CT[RT[o * 64 + m] * 128 + SAT[l]];
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
}
