// ===== Patternflow pattern =====
// Title:   Too Many Legs
// Family:  cavepaint
// Idea:    Beasts are painted down a cave wall with every leg of their gallop at once, and never move. A flame carried down past them wavers and picks out one set of legs at a time, so they run for as long as the light does.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 654, after the many-legged beasts of Ice Age caves and the reading of them as animation by firelight (Marc Azema and Florent Rivere, 2012)
// Round:   654
// ===============================
// @matrix 64x128
// @knobs Flame=-1..1, Beasts=0..4, Folds=-1..1, Soot=-1..1
//
// Knob 1: Flame. What the wall is lit by, a wick in the hand at -1 and a hearth at 1.
// The wick rakes the rock and finds one beast at a time. In the middle it is a torch. The hearth lights
// the whole wall and every leg on it at once, and the running stops.
// Knob 2: Beasts. How many are in sight, and so how big, one or two at 0 and ten at 4.
// Knob 3: Folds. The rock they are painted on, worn flat at -1 and hanging in folds at 1.
// The folds throw shadows over the beasts as the flame goes by.
// Knob 4: Soot. How much charcoal the painters had, none at -1 and more than enough at 1.
// Without it the beasts are red and yellow earth down to their legs. In the middle charcoal draws them and
// earth fills them in. At 1 they are blacked in whole, and black is blown round hands all over the wall.

const W = 64, H = 128;
const RH = 192, N = W * RH; // rows of wall there are at a time, in a ring: the panel's and the next 64
const TICK = 16667; // 60 ticks a second
const MB = 16; // most beasts on them
const MH = 12; // and hands
const MS = MB + MH;
const COUNT = [2, 3, 4, 10, 16]; // beasts on the ring, by Knob 2
const FULL = 512; // a beast all drawn
const NS = 14; // sparks when the flame catches again

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const isqrt = (v) => {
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
};
const hyp = (a, b) => isqrt(a * a + b * b);

// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(16384 * 4 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sn = (a) => SIN[a & 1023];
const cs = (a) => SIN[(a + 256) & 1023];

const hash = (a, b) => {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) & 255;
};
// smooth noise, 0..255; u and v in 256ths of a cell
const noise = (u, v) => {
  const i = u >> 8, j = v >> 8;
  let f = u & 255, g = v & 255;
  f = (f * f * (768 - 2 * f)) >> 16;
  g = (g * g * (768 - 2 * g)) >> 16;
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  const p = a * 256 + (b - a) * f, q = c * 256 + (d - c) * f;
  return (p * 256 + (q - p) * g) >> 16;
};

// The beasts, in hundredths of their length, facing right, y down. An outline from the root of the tail
// along the back to the head and back under the belly; the root, middle and tip of the tail; where the far
// and the near hind leg and the far and the near foreleg come out; how long a leg is, half its thickness
// in tenths, how far it swings (Q8), and how deep the belly is left pale; then lines of charcoal, each led by
// its half width in tenths.
const BEAST = [
  { // horse
    o: [12, 24, 22, 20, 36, 23, 50, 20, 60, 15, 69, 7, 77, 2, 84, 4, 90, 11, 95, 17, 94, 22, 88, 22, 82, 19, 78, 24, 74, 33, 66, 42, 50, 46, 36, 44, 26, 41, 16, 37, 11, 30],
    t: [12, 24, 4, 31, 1, 43], l: [20, 34, 25, 36, 66, 37, 71, 35], len: 33, th: 26, sw: 256, pale: 12,
    s: [[40, 55, 16, 63, 9, 70, 3, 77, -1], [16, 77, 3, 79, -4], [14, 85, 10, 86, 11]],
  },
  { // bison
    o: [8, 28, 16, 24, 28, 21, 40, 12, 52, 5, 63, 4, 73, 9, 82, 16, 90, 23, 95, 34, 93, 43, 86, 46, 80, 55, 72, 52, 62, 50, 48, 46, 32, 43, 22, 42, 11, 40, 6, 34],
    t: [8, 28, 1, 22, -2, 12], l: [14, 37, 20, 39, 58, 45, 66, 46], len: 26, th: 30, sw: 200, pale: 0,
    s: [[34, 44, 10, 56, 5, 66, 6, 76, 14], [40, 76, 26, 79, 40, 80, 51], [22, 82, 17, 89, 13, 91, 4], [16, 86, 29, 87, 30]],
  },
  { // bull
    o: [7, 24, 18, 20, 36, 21, 52, 18, 66, 13, 77, 12, 85, 13, 92, 19, 99, 28, 97, 33, 90, 31, 83, 30, 79, 37, 72, 44, 60, 45, 44, 43, 30, 43, 18, 41, 9, 37, 5, 30],
    t: [7, 24, 1, 34, 0, 49], l: [13, 34, 19, 37, 63, 39, 70, 38], len: 31, th: 28, sw: 230, pale: 0,
    s: [[20, 85, 13, 95, 9, 99, 1, 97, -7], [18, 82, 13, 87, 6, 86, -3, 81, -8], [14, 89, 19, 90, 20], [24, 79, 16, 75, 15]],
  },
  { // stag
    o: [12, 30, 22, 27, 38, 28, 53, 26, 61, 20, 66, 12, 71, 8, 78, 9, 86, 15, 88, 19, 83, 21, 76, 20, 73, 27, 70, 36, 60, 41, 44, 41, 30, 39, 18, 38, 11, 35],
    t: [12, 30, 8, 29, 6, 32], l: [16, 34, 21, 36, 61, 36, 67, 34], len: 36, th: 21, sw: 256, pale: 8,
    s: [[17, 72, 8, 63, -3, 60, -14, 66, -27], [14, 61, -8, 52, -13, 49, -20], [14, 60, -16, 54, -24, 54, -30], [17, 75, 8, 80, -5, 88, -14, 89, -27], [14, 83, -9, 93, -8, 99, -13], [14, 88, -16, 97, -19, 101, -26], [14, 79, 13, 80, 14]],
  },
  { // mammoth
    o: [8, 35, 13, 25, 25, 17, 40, 11, 53, 6, 61, 9, 67, 2, 75, -4, 84, 1, 88, 13, 90, 28, 94, 42, 101, 50, 95, 54, 87, 45, 82, 33, 78, 42, 72, 54, 56, 56, 40, 56, 24, 55, 12, 50, 7, 43],
    t: [8, 35, 3, 42, 3, 50], l: [18, 48, 27, 50, 56, 50, 66, 50], len: 21, th: 46, sw: 130, pale: 0,
    s: [[28, 24, 18, 38, 12, 52, 6], [30, 64, 4, 74, -3, 83, 1], [22, 84, 27, 97, 35, 108, 29, 107, 18], [16, 80, 14, 81, 15], [20, 20, 55, 19, 61], [20, 44, 56, 43, 63], [20, 60, 55, 59, 62]],
  },
  { // ibex
    o: [10, 28, 20, 23, 36, 25, 52, 22, 62, 16, 69, 8, 76, 5, 83, 8, 90, 15, 91, 20, 86, 22, 81, 21, 83, 28, 77, 25, 73, 34, 66, 42, 50, 45, 34, 43, 20, 41, 11, 36],
    t: [10, 28, 6, 22, 4, 21], l: [17, 35, 23, 37, 62, 38, 68, 36], len: 30, th: 25, sw: 230, pale: 10,
    s: [[24, 76, 6, 71, -8, 58, -17, 42, -14, 34, -4], [20, 80, 7, 78, -8, 68, -20], [14, 82, 13, 83, 14]],
  },
  { // rhinoceros
    o: [7, 30, 15, 22, 30, 19, 46, 17, 58, 10, 67, 9, 74, 17, 83, 22, 92, 26, 99, 35, 98, 42, 90, 44, 80, 41, 74, 46, 66, 50, 50, 51, 34, 50, 20, 48, 9, 42, 5, 36],
    t: [7, 30, 2, 36, 2, 44], l: [15, 42, 22, 44, 58, 45, 66, 45], len: 22, th: 38, sw: 170, pale: 0,
    s: [[30, 95, 30, 102, 20, 104, 4], [24, 87, 24, 91, 17, 92, 10], [22, 72, 14, 73, 6], [16, 86, 32, 87, 33], [22, 40, 18, 42, 32, 39, 49]],
  },
  { // lion
    o: [9, 27, 20, 23, 36, 25, 50, 24, 61, 19, 69, 13, 77, 8, 86, 9, 92, 14, 97, 19, 96, 25, 88, 28, 81, 28, 77, 34, 70, 41, 54, 43, 38, 41, 24, 41, 13, 38, 8, 33],
    t: [9, 27, -4, 29, -14, 18], l: [16, 34, 22, 37, 62, 38, 69, 36], len: 31, th: 29, sw: 256, pale: 8,
    s: [[22, 76, 9, 78, 5, 81, 8], [15, 87, 14, 88, 15], [14, 90, 24, 96, 23]],
  },
];
// The gallop: how the upper and the lower half of a hind leg and of a foreleg lean at each of eight
// moments, degrees forward of straight down
const HIND = [35, 5, 15, -15, -10, -35, -36, -60, -26, -98, 10, -84, 40, -50, 48, -8];
const FORE = [52, 42, 32, 22, 6, 0, -20, -25, -34, -66, -10, -108, 26, -88, 50, -28];
const WAG = [0, 3, 4, 3, 0, -3, -4, -3]; // the tip of the tail

// Where the beasts go on the ring, by how many: the middle, the row they stand on, and how wide and how high
// they may be, LEDs
const PLACE = [
  [[32, 70, 62, 50], [32, 166, 62, 50]],
  [[32, 58, 62, 50], [32, 122, 62, 50], [32, 186, 62, 50]],
  [[31, 44, 59, 44], [33, 92, 59, 44], [32, 140, 59, 44], [31, 188, 59, 44]],
  [[19, 30, 36, 27], [46, 49, 35, 27], [18, 68, 35, 27], [46, 87, 36, 27], [18, 107, 36, 27], [47, 126, 34, 27], [17, 145, 34, 27], [45, 164, 36, 27], [18, 183, 36, 27], [46, 11, 36, 27]],
  [[14, 20, 28, 20], [47, 28, 29, 20], [17, 44, 29, 20], [50, 52, 27, 20], [13, 68, 26, 20], [45, 76, 30, 20], [16, 92, 29, 20], [49, 100, 28, 20], [14, 116, 28, 20], [46, 124, 30, 20], [17, 140, 30, 20], [50, 148, 27, 20], [14, 164, 27, 20], [46, 172, 30, 20], [16, 188, 28, 20], [49, 4, 28, 20]],
];

// Colours by how much light falls on them, 256 steps, packed
const ramp = (stops, out, at) => {
  const n = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const v = i * n, j = Math.min(tdiv(v, 255), n - 1), f = v - j * 255;
    let c = 0;
    for (let h = 0; h < 3; h++) c = (c << 8) | (stops[j][h] + tdiv((stops[j + 1][h] - stops[j][h]) * f, 255));
    out[at + i] = c;
  }
};
// two kinds of rock, stained with iron and glazed with lime, and six between them
const IRON = [[0, 0, 0], [40, 14, 10], [92, 38, 22], [148, 68, 36], [194, 108, 56], [226, 150, 88], [246, 188, 124]];
const LIME = [[0, 0, 0], [40, 26, 20], [98, 70, 50], [162, 122, 86], [212, 172, 124], [242, 210, 160], [255, 234, 194]];
const ROCK = new Int32Array(8 * 256);
for (let k = 0; k < 8; k++) ramp(IRON.map((c, i) => c.map((v, h) => v + tdiv((LIME[i][h] - v) * k, 7))), ROCK, k * 256);
// what they are painted with: red earth, yellow earth, brown, charcoal, and the dark red some are drawn in
const EARTH = new Int32Array(5 * 256);
ramp([[0, 0, 0], [46, 10, 6], [112, 26, 14], [178, 46, 24], [220, 72, 38], [244, 100, 56], [255, 130, 80]], EARTH, 0);
ramp([[0, 0, 0], [44, 18, 6], [110, 52, 12], [178, 94, 18], [226, 136, 28], [250, 172, 46], [255, 200, 78]], EARTH, 256);
ramp([[0, 0, 0], [30, 12, 8], [66, 26, 16], [102, 44, 26], [132, 62, 36], [156, 80, 48], [176, 100, 62]], EARTH, 512);
ramp([[0, 0, 0], [4, 2, 2], [10, 5, 4], [16, 8, 7], [22, 12, 10], [28, 16, 14], [36, 22, 20]], EARTH, 768);
ramp([[0, 0, 0], [28, 4, 4], [66, 10, 8], [104, 18, 12], [134, 26, 16], [156, 34, 20], [174, 44, 26]], EARTH, 1024);

// close to the flame there is more light than a LED can give: it is pressed in on top, not cut off
const TONE = new Uint8Array(1024);
for (let l = 0; l < 1024; l++) TONE[l] = l < 150 ? l : 150 + tdiv((l - 150) * 105, l - 10);

const EMPTY = 0, WHOLE = 1, DRAWING = 2;

const newState = () => {
  const s = {
    init: false, acc: 0, t: 0, rs: 1, k1: 0, k3: 0, k4: 0, n: 0, want: 0, fresh: 0, job: -1, step: 0,
    off: 0, row: 0, seed: 0, far: 0, pace: 0, steps: 0, went: 0, done: 0, next: 0, // the panel's top row on the ring, and the walk
    x: 0, y: 0, vx: 0, vy: 0, gx: 0, gy: 0, dwell: 0, at: 0, // the flame, LEDs Q16, and where it is going
    dip: 0, flare: 0, nextDip: 0, lit: -999, bent: -999,
    B: [],
    own: new Uint8Array(N), wash: new Uint8Array(N), ink: new Uint8Array(N), leg: new Uint8Array(N), rim: new Uint8Array(N), when: new Uint8Array(N),
    nx: new Int8Array(N), ny: new Int8Array(N), ax: new Int8Array(N), ay: new Int8Array(N), fx: new Int8Array(N), fy: new Int8Array(N),
    grain: new Uint8Array(N), stain: new Uint8Array(N), spark: new Int32Array(NS * 5), glow: new Uint8Array(W * H), h: new Int32Array(3 * W), g: new Int32Array(3 * W), near: new Int32Array(1300), slope: new Int32Array(1300), paint: new Int32Array(8 * 256), sooty: -999,
  };
  for (let i = 0; i < MS; i++) s.B.push({ st: EMPTY, k: 0, x: 0, y: 0, s: 0, f: 0, earth: 0, line: 0, prog: 0, ph: 0, cx: 0, cy: 0, a: 0, end: 0 });
  return s;
};

const rnd = (s, m) => {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return s.rs % m;
};

// ---- the rock ----

// how high it stands along row y of the way down, its bumps and apart from them its folds
function lie(s, y, j) {
  const v = (y & 0x7ffff) * 256, seed = s.seed;
  for (let x = 0; x < W; x++) {
    const u = x * 256;
    s.h[j + x] = noise(tdiv(u, 21) + seed, tdiv(v, 27)) * 9 + noise(tdiv(u, 10) + seed, tdiv(v, 15) + 4000) * 2 + ((noise(tdiv(u, 3), tdiv(v, 5) + seed) * 5) >> 3);
    // folds hang down and wander: broad round ribs with a soft hollow between, some deep and some shallow
    const z = x * 74 + (noise(tdiv(u, 26) + 9000, tdiv(v, 38) + seed) - 128) * 4 + noise(tdiv(u, 12), tdiv(v, 56) + seed);
    const c = 16384 - ((sn(z) + 16384) >> 1), e = 16384 - ((c * c) >> 14); // 0 at the bottom of the hollow
    s.g[j + x] = (e * (26 + (noise(tdiv(u, 19) + 700, tdiv(v, 60) + seed) >> 2))) >> 10;
  }
}
// The next row of wall, bare, in the place on the ring of the one that has gone by: how it slopes across and
// down, Q6, how it takes the light, and what kind of rock it is
function vein(s) {
  const { h, g, seed } = s, y = s.row++, q = (y % RH) * W, v = (y & 0x7ffff) * 256;
  const broad = noise(seed + 77, tdiv(v, 70)) * 12; // red rock for a stretch, then pale
  lie(s, y + 1, 2 * W);
  for (let x = 0; x < W; x++) {
    const p = q + x, l = W + (x ? x - 1 : x), r = W + (x < W - 1 ? x + 1 : x), u = x * 256;
    s.ax[p] = clip((h[l] - h[r]) >> 3, -127, 127);
    s.ay[p] = clip((h[x] - h[2 * W + x]) >> 3, -127, 127);
    s.fx[p] = clip((g[l] - g[r]) >> 3, -127, 127);
    s.fy[p] = clip((g[x] - g[2 * W + x]) >> 3, -127, 127);
    const n1 = noise(tdiv(u, 2) + 300, tdiv(v * 10, 17)), n2 = hash(x + 40, y + 90);
    s.grain[p] = clip(212 + ((n1 * 46) >> 8) + ((n2 * 16) >> 8), 0, 255);
    s.stain[p] = clip((noise(tdiv(u, 17) + seed, tdiv(v, 24) + 2000) * 7 + broad + (n1 >> 1) - 1000) >> 8, 0, 7);
    s.own[p] = s.wash[p] = s.ink[p] = s.leg[p] = s.rim[p] = s.when[p] = 0;
    slant(s, p);
  }
  h.copyWithin(0, W);
  g.copyWithin(0, W);
}
// as deep in folds as Knob 3 has it
function slant(s, p) {
  const a = s.k3 < 0 ? 256 + ((s.k3 * 230) >> 8) : 256, b = s.k3 > 0 ? s.k3 : 0;
  s.nx[p] = clip((s.ax[p] * a + s.fx[p] * b) >> 8, -127, 127);
  s.ny[p] = clip((s.ay[p] * a + s.fy[p] * b) >> 8, -127, 127);
}
function bend(s) {
  for (let p = 0; p < N; p++) slant(s, p);
  s.bent = s.k3;
}

// ---- painting ----

// A LED of the wall for this beast: its own or nobody's, or a hand's, which it goes over
function mine(s, p, id) {
  const o = s.own[p];
  if (o === id) return true;
  if (o && o <= MB) return false;
  s.own[p] = id;
  s.wash[p] = s.ink[p] = s.leg[p] = s.rim[p] = s.when[p] = 0;
  return true;
}

// A stroke from a to b, LEDs Q8, ra and rb half its width at either end: charcoal, put down at moment w,
// or with a bit, one of the eight sets of legs
function stroke(s, id, ax, ay, bx, by, ra, rb, w, bit) {
  const r = Math.max(ra, rb) + 160, dx = bx - ax, dy = by - ay, l = Math.max((dx * dx + dy * dy) >> 8, 1);
  const x0 = clip((Math.min(ax, bx) - r) >> 8, 0, W), x1 = clip(((Math.max(ax, bx) + r) >> 8) + 1, 0, W);
  const y0 = clip((Math.min(ay, by) - r) >> 8, s.off, s.off + RH), y1 = clip(((Math.max(ay, by) + r) >> 8) + 1, s.off, s.off + RH);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const ex = x * 256 + 128 - ax, ey = y * 256 + 128 - ay, t = clip(tdiv(ex * dx + ey * dy, l), 0, 256);
      const qx = ex - ((dx * t) >> 8), qy = ey - ((dy * t) >> 8), c = ra + (((rb - ra) * t) >> 8) - hyp(qx, qy) + 128;
      if (c <= 40) continue;
      const p = (y < RH ? y : y - RH) * W + x;
      if (bit && s.own[p] === id && s.wash[p] > 150) continue;
      if (!mine(s, p, id)) continue;
      if (bit) {
        if (c > 168) s.leg[p] |= bit;
        if (c > 72) s.rim[p] |= bit;
        if (!s.when[p]) s.when[p] = w;
      } else {
        const v = (Math.min(c, 255) * (205 + (s.grain[p] - 212))) >> 8;
        if (v > s.ink[p]) {
          s.ink[p] = v;
          s.when[p] = w;
        }
      }
    }
}

// four points a side, through every point: Catmull and Rom's curve in 128ths
const CR = [[0, 128, 0, 0], [-9, 111, 29, -3], [-8, 72, 72, -8], [-3, 29, 111, -9]];
const PX = new Int32Array(128), PY = new Int32Array(128), QX = new Int32Array(32), QY = new Int32Array(32);
const CUT = new Int32Array(16), ACC = new Int32Array(W + 1);
// n points of the beast's own plane in list a from place i on, put on the wall and smoothed; how many
function curve(b, a, i, n, closed) {
  for (let j = 0; j < n; j++) {
    QX[j] = b.x + (b.f ? -a[i + j * 2] : a[i + j * 2]) * b.s;
    QY[j] = b.y + a[i + j * 2 + 1] * b.s;
  }
  let m = 0;
  const e = closed ? n : n - 1;
  for (let j = 0; j < e; j++) {
    const p = closed ? (j + n - 1) % n : Math.max(j - 1, 0), q = (j + 1) % n, r = closed ? (j + 2) % n : Math.min(j + 2, n - 1);
    for (let k = 0; k < 4; k++) {
      const c = CR[k];
      PX[m] = (QX[p] * c[0] + QX[j] * c[1] + QX[q] * c[2] + QX[r] * c[3]) >> 7;
      PY[m++] = (QY[p] * c[0] + QY[j] * c[1] + QY[q] * c[2] + QY[r] * c[3]) >> 7;
    }
  }
  if (!closed) {
    PX[m] = QX[n - 1];
    PY[m++] = QY[n - 1];
  }
  return m;
}

function paint(s, i) {
  const b = s.B[i], S = BEAST[b.k], id = i + 1;
  // earth rubbed inside the outline
  let m = curve(b, S.o, 0, S.o.length >> 1, true);
  let lo = 1 << 20, hi = -lo;
  for (let j = 0; j < m; j++) {
    lo = Math.min(lo, PY[j]);
    hi = Math.max(hi, PY[j]);
  }
  for (let y = clip(lo >> 8, s.off, s.off + RH); y < clip((hi >> 8) + 1, s.off, s.off + RH); y++) {
    ACC.fill(0);
    for (let r = 0; r < 4; r++) {
      const Y = y * 256 + 32 + r * 64;
      let c = 0;
      for (let j = 0; j < m; j++) {
        const q = j + 1 < m ? j + 1 : 0;
        if (PY[j] <= Y === PY[q] <= Y) continue;
        const X = PX[j] + tdiv((Y - PY[j]) * (PX[q] - PX[j]), PY[q] - PY[j]);
        let k = c++;
        for (; k > 0 && CUT[k - 1] > X; k--) CUT[k] = CUT[k - 1];
        CUT[k] = X;
      }
      for (let k = 0; k + 1 < c; k += 2) {
        const a = clip(CUT[k], 0, W * 256), z = clip(CUT[k + 1], 0, W * 256);
        for (let x = a >> 8; x * 256 < z; x++) ACC[x] += Math.min(z, x * 256 + 256) - Math.max(a, x * 256);
      }
    }
    // paler down to the belly
    const v = tdiv((y * 256 + 128 - b.y) * 16, b.s), pale = S.pale ? clip(256 - tdiv((v - (44 - S.pale) * 16) * 13, S.pale), 70, 256) : 256;
    for (let x = 0; x < W; x++) {
      const p = (y < RH ? y : y - RH) * W + x;
      if (ACC[x] < 64 || !mine(s, p, id)) continue;
      const g = s.grain[p] - 212;
      s.wash[p] = (((Math.min(ACC[x] >> 2, 255) * (186 + g)) >> 8) * pale) >> 8;
    }
  }
}
// half of the line round it, from the tail over the back, or from the head under the belly and the rest of its lines
function draught(s, i, half) {
  const b = s.B[i], S = BEAST[b.k], id = i + 1;
  let m = curve(b, S.o, 0, S.o.length >> 1, true);
  const wide = Math.max((b.s * 435) >> 8, 150), mid = m >> 1;
  for (let j = half ? mid : 0; j < (half ? m : mid); j++) {
    const q = j + 1 < m ? j + 1 : 0;
    stroke(s, id, PX[j], PY[j], PX[q], PY[q], wide, wide, 1 + tdiv(j * 110, m), 0);
  }
  if (!half) return;
  // horns, manes, eyes
  S.s.forEach((l, h) => {
    m = curve(b, l, 1, l.length >> 1, false);
    const r = Math.max(tdiv(l[0] * b.s, 10), 128);
    for (let j = 0; j + 1 < m; j++) stroke(s, id, PX[j], PY[j], PX[j + 1], PY[j + 1], r, h < 2 && j + 6 > m ? (r * (m - j)) >> 3 : r, 112 + h * 6 + (j >> 1), 0);
  });
}
// its legs and its tail at moment k of the gallop
function run(s, i, k) {
  const b = s.B[i], S = BEAST[b.k], id = i + 1;
  const th = tdiv(S.th * b.s, 10), up = (S.len * b.s) >> 1, down = (S.len * b.s * 9) >> 4, side = b.f ? -1 : 1;
  for (let g = 0; g < 4; g++) {
    const front = g > 1, z = ((front ? k + 5 : k) + (g & 1 ? 0 : front ? 7 : 1)) & 7, G = front ? FORE : HIND;
    const a = tdiv(G[z * 2] * S.sw * 1024, 360 * 256), c = tdiv(G[z * 2 + 1] * S.sw * 1024, 360 * 256);
    const hx = b.x + side * S.l[g * 2] * b.s, hy = b.y + S.l[g * 2 + 1] * b.s;
    const kx = hx + side * ((sn(a) * up) >> 14), ky = hy + ((cs(a) * up) >> 14);
    const ex = kx + side * ((sn(c) * down) >> 14), ey = ky + ((cs(c) * down) >> 14);
    const thin = Math.max((th * 5) >> 3, 140);
    stroke(s, id, hx, hy, kx, ky, (th * 13) >> 3, Math.max(th, 150), 150 + k * 6, 1 << k);
    stroke(s, id, kx, ky, ex, ey, Math.max(th, 150), thin, 154 + k * 6, 1 << k);
    stroke(s, id, ex, ey, ex + side * ((cs(c >> 1) * th * 5) >> 16), ey - ((sn(c >> 1) * th * 5) >> 16), thin, thin, 156 + k * 6, 1 << k);
  }
  const T = S.t, w = WAG[k] * b.s, r = Math.max(b.s, 128);
  const x0 = b.x + side * T[0] * b.s, y0 = b.y + T[1] * b.s, x1 = b.x + side * T[2] * b.s, y1 = b.y + T[3] * b.s - (w >> 1);
  stroke(s, id, x0, y0, x1, y1, r, r, 144, 1 << k);
  stroke(s, id, x1, y1, b.x + side * T[4] * b.s, b.y + T[5] * b.s - w, r, (r * 5) >> 2, 146, 1 << k);
}

// A hand laid on the rock and earth blown round it: thumb to little finger, how each leans, how long, LEDs Q8
const FINGER = [[-165, 1150, -560, 200], [-48, 1500, -420, -560], [-8, 1640, -110, -640], [34, 1500, 210, -590], [82, 1180, 500, -430]];
function hand(s, i) {
  const b = s.B[i], id = i + 1, c = cs(b.a), n = sn(b.a), F = [];
  for (const f of FINGER) {
    const x = b.f ? -f[2] : f[2], y = f[3], a = (b.f ? -f[0] : f[0]) + b.a;
    F.push([b.cx + ((x * c - y * n) >> 14), b.cy + ((x * n + y * c) >> 14), (sn(a) * f[1]) >> 14, -((cs(a) * f[1]) >> 14), f[1] * f[1] >> 8]);
  }
  const X = b.cx >> 8, Y = b.cy >> 8;
  for (let y = Math.max(Y - 17, s.off); y < Math.min(Y + 14, s.off + RH); y++)
    for (let x = Math.max(X - 16, 0); x < Math.min(X + 17, W); x++) {
      const p = (y < RH ? y : y - RH) * W + x;
      if (s.own[p]) continue;
      const ex = x * 256 + 128 - b.cx, ey = y * 256 + 128 - b.cy;
      let d = 1 << 30;
      for (const f of F) {
        const qx = x * 256 + 128 - f[0], qy = y * 256 + 128 - f[1], t = clip(tdiv(qx * f[2] + qy * f[3], f[4]), 0, 256);
        const rx = qx - ((f[2] * t) >> 8), ry = qy - ((f[3] * t) >> 8);
        d = Math.min(d, rx * rx + ry * ry);
      }
      d = Math.min(isqrt(d) - 215, hyp(ex, ey) - 700);
      const e = clip(256 - tdiv(d + iabs(d >> 3), 7) - ((s.grain[p] - 212) << 1) + 40, 0, 256), v = (((e * e) >> 8) * clip(d + 110, 0, 256)) >> 8;
      if (v < 12) continue;
      s.own[p] = id;
      s.wash[p] = Math.min(v, 255);
      s.when[p] = clip(d >> 4, 1, 200);
    }
}

// Which beast goes in a place next, and how big: as big as fits, and not one that is on the wall already
function place(s, i) {
  const b = s.B[i], P = PLACE[s.want][i];
  let k = 0;
  for (let j = 0; j < 9; j++) {
    k = rnd(s, BEAST.length);
    let dup = false;
    for (let q = 0; q < s.n; q++) dup = dup || (q !== i && s.B[q].st !== EMPTY && s.B[q].k === k);
    if (!dup) break;
  }
  const S = BEAST[k];
  let top = 99, right = 0;
  for (let j = 0; j < S.o.length; j += 2) {
    top = Math.min(top, S.o[j + 1]);
    right = Math.max(right, S.o[j]);
  }
  for (const l of S.s)
    for (let j = 1; j < l.length; j += 2) {
      top = Math.min(top, l[j + 1]);
      right = Math.max(right, l[j]);
    }
  const foot = Math.max(S.l[3], S.l[7]) + S.len + 2, deep = foot - top + 2;
  b.k = k;
  b.s = Math.min(tdiv(P[2] * 256, right - 2), tdiv(P[3] * 256, deep));
  b.f = rnd(s, 2);
  const half = ((right + 2) * b.s) >> 1;
  b.x = P[0] * 256 + rnd(s, 512) - 256 + (b.f ? half : -half);
  b.y = b.end * 256 + rnd(s, 384) - 192 - foot * b.s;
  b.cx = P[0] * 256;
  b.cy = b.y + 36 * b.s;
  b.earth = [0, 1, 0, 2, 1][rnd(s, 5)];
  b.line = rnd(s, 5) ? 3 : 4;
  b.ph = rnd(s, 65536);
}
// A hand goes where its bit of the wall is barest
function lay(s, i) {
  const b = s.B[i];
  let best = 1 << 20;
  for (let j = 0; j < 7; j++) {
    const x = 4 + rnd(s, 56), y = b.end - rnd(s, 16);
    let c = 0;
    for (let v = -10; v <= 8; v += 3)
      for (let u = -9; u <= 9; u += 3) {
        const q = clip(y + v, s.off, s.off + RH - 1);
        c += x + u < 0 || x + u >= W ? 1 : s.own[(q < RH ? q : q - RH) * W + x + u] ? 2 : 0;
      }
    if (c < best) {
      best = c;
      b.cx = x * 256;
      b.cy = y * 256;
    }
  }
  b.a = rnd(s, 280) - 140;
  b.f = rnd(s, 2);
  b.earth = rnd(s, 4) ? 5 : 6;
}

// A tick's worth of painting: a beast's earth, or half its lines, or one moment of its legs, or a hand. What has
// gone by over the top is painted anew below, before it comes up
function work(s) {
  if (s.job < 0) {
    for (let i = 0; i < MS; i++) {
      const b = s.B[i], beast = i < MB;
      if (beast ? i >= s.n : s.fresh > 0) continue;
      if (b.st !== EMPTY && b.end + (beast ? 3 : 28) > s.off) continue;
      if (b.st !== EMPTY) b.end += RH;
      b.st = s.fresh > 0 ? DRAWING : WHOLE;
      b.prog = s.fresh > 0 ? 0 : FULL;
      if (!beast) {
        lay(s, i);
        hand(s, i);
        b.prog = 0;
        return true;
      }
      place(s, i);
      paint(s, i);
      if (s.fresh > 0) s.fresh--;
      s.job = i;
      s.step = 0;
      return true;
    }
    return false;
  }
  if (s.step < 2) draught(s, s.job, s.step);
  else run(s, s.job, s.step - 2);
  if (++s.step === 10) s.job = -1;
  return true;
}
// Wash the wall and begin again
function start(s) {
  s.n = COUNT[s.want];
  s.job = -1;
  s.own.fill(0);
  s.wash.fill(0);
  s.ink.fill(0);
  s.leg.fill(0);
  s.rim.fill(0);
  s.when.fill(0);
  for (let i = 0; i < MS; i++) {
    const b = s.B[i];
    b.st = EMPTY;
    b.end = i >= MB ? (i - MB) * 16 + 15 : i < s.n ? PLACE[s.want][i][1] : 0;
    if (b.end + 3 <= s.off) b.end += RH;
  }
}

// how many hands there is soot for, or for want of it earth
const hands = (s) => 1 + (s.k4 > 0 ? (s.k4 * 11) >> 8 : (-s.k4 * 3) >> 8);

// The paints for how much soot there is: three earths to fill beasts in, two to draw them, and two to blow
// round hands
function grind(s) {
  const more = s.k4 > 0 ? s.k4 : 0, less = s.k4 < 0 ? -s.k4 : 0, P = s.paint;
  for (let l = 0; l < 256; l++) {
    const soot = EARTH[768 + l], dark = EARTH[1024 + l];
    for (let k = 0; k < 3; k++) P[k * 256 + l] = mix(EARTH[k * 256 + l], soot, (more * 236) >> 8);
    P[768 + l] = mix(soot, dark, less);
    P[1024 + l] = mix(dark, soot, more);
    P[1280 + l] = mix(EARTH[l], soot, more);
    P[1536 + l] = mix(EARTH[512 + l], soot, more);
  }
  s.sooty = s.k4;
}

// ---- the flame ----

// It goes on to a beast further down, and the wall goes by until that one is before it, and it stays a while
function go(s) {
  let i = -1, best = 999;
  for (let j = 0; j < 5; j++) {
    const k = rnd(s, s.n), c = (s.B[k].cy >> 8) - s.off;
    if (k !== s.at && c > 50 && c < 164) {
      i = k;
      break;
    }
  }
  for (let k = 0; k < s.n && i < 0; k++) {
    const c = (s.B[k].cy >> 8) - s.off;
    if (k !== s.at && c > 50 && c < best) {
      best = c;
      s.next = k;
    }
  }
  if (i < 0) i = s.next;
  const b = s.B[i], c = (b.cy >> 8) - s.off, stop = 38 + rnd(s, 46);
  s.at = i;
  s.far = clip(c - stop, 0, 120);
  s.steps = 60 + s.far * 2;
  s.pace = 0;
  s.went = 0;
  s.done = 0;
  s.gx = clip(b.cx + rnd(s, 7000) - 3500, 1600, 14700) << 8;
  s.gy = clip((c - s.far) * 256 + rnd(s, 5000) - 1700, 1800, 31000) << 8;
  s.dwell = s.steps + 110 + rnd(s, 220);
}
// one step of the walk, slow at either end; how fast the wall goes by, LEDs Q16
function walk(s) {
  if (s.pace >= s.steps) return 0;
  s.pace++;
  const to = s.far * (16384 - cs(tdiv(s.pace * 512, s.steps))) * 2, v = to - s.went;
  s.went = to;
  while ((to >> 16) > s.done) {
    s.done++;
    s.off++;
    vein(s);
  }
  if (s.off >= RH) {
    s.off -= RH;
    for (const b of s.B) {
      b.end -= RH;
      b.y -= RH * 256;
      b.cy -= RH * 256;
    }
  }
  return v;
}

// a spark: where it is and how it goes, LEDs Q8, and how long it has yet
function strike(s, i) {
  const S = s.spark, j = i * 5;
  S[j] = (s.x >> 8) + rnd(s, 2400) - 1200;
  S[j + 1] = (s.y >> 8) + rnd(s, 1600) - 800;
  S[j + 2] = rnd(s, 60) - 30;
  S[j + 3] = -50 - rnd(s, 70);
  S[j + 4] = 50 + rnd(s, 90);
}

function tick(s) {
  s.t++;
  work(s);
  const w = walk(s);
  // the flame moves off, and slows as it comes near
  s.vx += tdiv(s.gx - s.x, 1300) - tdiv(s.vx, 18);
  s.vy += tdiv(s.gy - s.y, 1300) - tdiv(s.vy, 18);
  s.x += s.vx;
  s.y += s.vy;
  if (--s.dwell <= 0) go(s);
  // it gutters now and then, and flares as it catches again
  if (--s.nextDip <= 0) {
    s.nextDip = 2600 + rnd(s, 2600);
    s.dip = 90;
  }
  if (s.dip > 0 && --s.dip === 0) {
    s.flare = 256;
    for (let i = 0; i < NS; i++) strike(s, i);
  } else if (s.flare > 0) s.flare -= 4;
  // sparks go up from it for as long as they are hot
  const S = s.spark;
  for (let i = 0; i < NS * 5; i += 5) {
    if (S[i + 4] <= 0) continue;
    S[i + 4]--;
    S[i + 2] += ((noise(s.t * 9 + i * 300, i * 700) - 128) >> 4) - (S[i + 2] >> 5);
    S[i] += S[i + 2];
    S[i + 1] += S[i + 3] - (w >> 8);
  }
  // the beasts run as fast as the light on them moves
  const v = clip(hyp(s.vx >> 4, (s.vy + w) >> 4), 0, 1500);
  for (let i = 0; i < MS; i++) {
    const b = s.B[i];
    if (b.st === EMPTY) continue;
    if (i >= MB) {
      // hands: as many as there is earth for
      const on = ((i - MB) * 5) % MH < hands(s);
      b.prog = clip(b.prog + (on ? 5 : -8), 0, FULL);
      continue;
    }
    const d = hyp((b.cx - (s.x >> 8)) >> 4, (b.cy - s.off * 256 - (s.y >> 8)) >> 4), near = clip(384 - ((d * 256) >> 10), 90, 256);
    b.ph = (b.ph + 560 + ((v * near) >> 8)) & 65535;
    if (b.st === DRAWING) {
      b.prog += 5;
      if (b.prog >= FULL) {
        b.prog = FULL;
        b.st = WHOLE;
      }
    }
  }
}

export function setup() {}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  const want = (kn(kv[1], 0, 1024) + 128) >> 8;
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.seed = rnd(s, 8192);
    s.bent = s.k3;
    lie(s, 0, 0);
    lie(s, 0, W);
    while (s.row < RH) vein(s);
    s.want = want;
    start(s);
    while (work(s));
    for (let i = MB; i < MS; i++) s.B[i].prog = ((i - MB) * 5) % MH < hands(s) ? FULL : 0;
    s.at = s.n >> 2;
    s.x = s.gx = s.B[s.at].cx * 256;
    s.y = s.gy = s.B[s.at].cy * 256;
    s.dwell = 150 + rnd(s, 120);
    s.nextDip = 1500 + rnd(s, 1200);
    s.init = true;
  } else if (want !== s.want) {
    s.want = want;
    start(s);
    s.fresh = s.n;
    s.at = -1;
    s.pace = s.steps;
    s.dwell = 260;
  }
  if (s.bent !== s.k3) bend(s);
  if (s.lit !== s.k1) light(s);
  if (s.sooty !== s.k4) grind(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// How bright the wall is by the square of how far it is from the flame, in 16ths of a LED squared: what falls
// on it whichever way it faces, and what falls on it for facing the flame
function light(s) {
  const k = s.k1, r = k < 0 ? 47 + ((k * 30) >> 8) : 47 + ((k * 74) >> 8), h = k < 0 ? 15 + ((k * 7) >> 8) : 15 + ((k * 17) >> 8), r2 = r * r;
  for (let i = 0; i < 1300; i++) {
    const d = i * 16 + 8, f = tdiv(r2 * 4096, r2 + d); // Q12
    s.near[i] = (f * 88) >> 4; // Q8 of a step of light
    s.slope[i] = tdiv(f * 150 * 16, isqrt((d + h * h) << 8)); // the same for a unit of slope, Q12
  }
  s.high = h;
  s.lit = k;
}

const E1 = new Int32Array(1300), E2 = new Int32Array(1300);
const LEGS = new Int32Array(MB * 256), POSE = new Int32Array(8);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const t = s.t;
  // how the flame wavers
  let fl = 3424 + ((noise(t * 11, 40) * 38 + noise(t * 27, 9000) * 24) >> 4); // Q12
  if (s.dip > 0) fl = (fl * (112 + ((noise(t * 37, 3000) * 64) >> 8) + (s.dip > 70 ? (s.dip - 70) * 4 : 0))) >> 8;
  fl += s.flare * 4;
  const tx = ((s.x >> 8) + (noise(t * 19, 1800) - 128) * 2) >> 4, ty = ((s.y >> 8) + (noise(t * 17, 5200) - 128) * 2) >> 4; // LEDs Q4
  for (let i = 0; i < 1300; i++) {
    E1[i] = (s.near[i] * fl) >> 12;
    E2[i] = (s.slope[i] * fl) >> 12;
  }
  // which of the eight sets of legs each beast shows, and how dark every mix of them is
  const every = Math.max(s.k1, s.flare >> 1, 0), ghost = 24 + ((every * 76) >> 8);
  const more = 256 + (s.k4 > 0 ? (s.k4 * 90) >> 8 : 0), off = s.off;
  for (let i = 0; i < s.n; i++) {
    const b = s.B[i], c = (b.cy >> 8) - off;
    if (b.st === EMPTY || c < -50 || c > H + 50) continue;
    const at = b.ph >> 5;
    for (let k = 0; k < 8; k++) {
      let d = (at - k * 256) & 2047;
      if (d > 1024) d = 2048 - d;
      const w = clip(256 - d, 0, 256), e = (w * w * (768 - 2 * w)) >> 16;
      POSE[k] = Math.max((e * (256 - (every >> 1))) >> 8, ghost);
    }
    for (let m = 1; m < 256; m++) LEGS[i * 256 + m] = Math.min(LEGS[i * 256 + (m & (m - 1))] + POSE[31 - Math.clz32(m & -m)], 256);
  }
  // a spark is two LEDs wide, laid over the LEDs it is between
  const S = s.spark, glow = s.glow, some = [];
  for (let i = 0; i < NS * 5; i += 5) {
    const heat = Math.min(S[i + 4] * 8, 256);
    if (heat <= 0) continue;
    const X = S[i] - 128, Y = S[i + 1] - 128, fx = X & 255, fy = Y & 255;
    for (let j = 0; j < 4; j++) {
      const x = (X >> 8) + (j & 1), y = (Y >> 8) + (j >> 1);
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const v = ((j & 1 ? fx : 256 - fx) * (j & 2 ? fy : 256 - fy) * heat) >> 16, p = y * W + x;
      if (!glow[p]) some.push(p);
      glow[p] = Math.min(glow[p] + v, 255);
    }
  }
  const { own, wash, ink, leg, rim, when, nx, ny, grain, stain, paint: P } = s, high = s.high << 10;
  for (let y = 0, a = 0; y < H; y++) {
    const dy = ty - y * 16 - 8, dy2 = dy * dy, r = off + y;
    let p = (r < RH ? r : r - RH) * W;
    for (let x = 0; x < W; x++, p++, a++) {
      const dx = tx - x * 16 - 8, e = (dx * dx + dy2) >> 12, q = high + nx[p] * dx + ny[p] * dy;
      let l = E1[e];
      if (q > 0) l += (E2[e] * (q >> 6)) >> 6;
      l = (l * grain[p]) >> 16;
      l = TONE[l < 1024 ? l : 1023];
      let c = ROCK[(stain[p] << 8) + l];
      const o = own[p] - 1;
      if (o >= 0) {
        const b = s.B[o];
        let w = wash[p], k = 0;
        if (o < MB) {
          w = (w * more) >> 8;
          k = Math.max(ink[p], (LEGS[(o << 8) + leg[p]] + LEGS[(o << 8) + rim[p]]) >> 1);
        }
        if (b.prog < FULL) {
          k = (k * clip((b.prog - when[p]) << 4, 0, 256)) >> 8;
          w = (w * clip((b.prog - (o < MB ? 200 + grain[p] : when[p])) << 2, 0, 256)) >> 8;
        }
        if (w > 0) c = mix(c, P[(b.earth << 8) + l], Math.min(w, 256));
        if (k > 0) c = mix(c, P[(b.line << 8) + l], k);
      }
      if (glow[a]) c = mix(c, 0xfff0b0, glow[a]);
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
  }
  for (const p of some) glow[p] = 0;
}

function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
