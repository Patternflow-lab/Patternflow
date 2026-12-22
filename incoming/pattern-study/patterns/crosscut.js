// ===== Patternflow pattern =====
// Title:   Crosscut
// Family:  crosscut
// Idea:    The panel is a knife that never moves, and fruit keeps rolling through it, each one a whole solid inside, so what is a wheel or a star when it is cut across turns into stripes, tunnels and leaves when it is cut along, and a fruit that rolls over sets off the ones it touches.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 650
// Round:   650
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Crate=0..4, Fan=-1..1, Depth=0..1
//
// Knob 1: Cut. Which way the knife goes. At -1 it cuts every fruit across, wheels and stars; in the
// middle they roll from one to the other as they like; at 1 it cuts every one along its length.
// Knob 2: Crate. How many fruit there are: five huge ones at 0, nine in the middle, twenty at 4.
// Knob 3: Fan. How far the slices of a fruit slide apart: one whole face at -1, a few leaning on one
// another in the middle, long fans at 1.
// Knob 4: Depth. How far from the heart the knife goes in: through the middle at 0, just under the
// skin at 1.

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (v) => (v > 0 ? Math.floor(Math.sqrt(v)) : 0);
// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1025);
for (let a = 0; a < 1025; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(16384 * 4 * q, 327680 - q);
  SIN[a] = (a & 1023) < 512 ? v : -v;
}
const hash = (a, b, c) => {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
  return (h ^ (h >>> 16)) & 255;
};
const hyp = (a, b) => isqrt(a * a + b * b);

// The fruit. Each is a solid that fits a ball 1000 across the middle: z along its own axis, rho out
// from it, f sixteenths of the way from the middle of a segment (0) to the wall between two (15).
// What is at a place is a colour of its own fifteen, or 0 for nothing.
// lat: how far it is from the middle of the segment, e: how far from the wall.
const VOX = [
  // citrus, drawn out at its ends
  (z, p, f, lat, e) => {
    const r = hyp(z, (p * (284 + (z >> 4))) >> 8);
    if (r > 1000) return 0;
    if (r > 935) return 1;
    if (r > 862 || p < 62) return 2;
    if (e < 24) return 3;
    if (lat < 42 && iabs(p - 200) < 72 && z % 420 < 150) return 4;
    if (r > 800) return 8;
    return 5 + (hash(f >> 2, (p + f * 23) >> 7, z >> 7) & 3);
  },
  // kiwi
  (z, p, f, lat) => {
    const q = (p * 294) >> 8, r = hyp(z, q);
    if (r > 1000) return 0;
    if (r > 940) return 1;
    const c = hyp((z * 150) >> 8, q);
    if (c < 215) return 2;
    if (c < 262) return 3;
    const zc = iabs((z % 190) - 95), dp = iabs(p - 395);
    if (z < 660 && tdiv(dp * dp, 7) + tdiv(lat * lat, 2) + tdiv(zc * zc, 5) < 1000) return 4;
    if (p < 600 && f > 10) return 5;
    return r < 520 ? 6 : r < 760 ? 7 : 8;
  },
  // watermelon
  (z, p, f, lat) => {
    const r = hyp(z, (p * 338) >> 8);
    if (r > 1000) return 0;
    if (r > 940) return f + (hash(z >> 6, 3, 1) & 3) < 9 ? 1 : 2;
    if (r > 885) return 3;
    if (r > 840) return 4;
    for (let i = 0; i < 2; i++) {
      const zc = iabs(((z + i * 150) % 300) - 150), dp = iabs(p - (i ? 270 : 450));
      const l = i ? iabs(lat - 80) : lat;
      if (r < 760 && tdiv(dp * dp, 8) + tdiv(l * l, 3) + tdiv(zc * zc, 5) < 1000) return 5;
    }
    return r < 470 ? 6 : r < 730 ? 7 : 8;
  },
  // dragon fruit
  (z, p, f, lat) => {
    const q = (p * 330) >> 8, r = hyp(z, q);
    const zc = iabs((z % 380) - 190);
    const tip = 160 - f * 17 - (zc >> 1);
    if (r > 850) return r < 850 + tip ? (r > 905 ? 2 : 1) : 0;
    if (r > 775) return 1;
    const h = hash(tdiv(lat, 62), tdiv(p, 62), tdiv(z, 62) + 7);
    return h < 44 ? 4 : r > 735 ? 5 : 3;
  },
  // beet, onion
  (z, p) => {
    if (z > 640 && z < 880 && p < 30 + tdiv(900 - z, 5)) return 1;
    const r = hyp(z > 0 ? (z * 340) >> 8 : (z * 330) >> 8, p);
    if (r > 1000) return 0;
    if (r > 945) return 1;
    const t = (r + 20) % 172, v = iabs(t - 86);
    return v < 22 ? 2 : v < 36 ? 3 : v < 50 ? 4 : 5;
  },
  // star fruit
  (z, p, f, lat) => {
    const e = isqrt(1000000 - z * z), x = isqrt(clip(p * p - lat * lat, 0, 2000000));
    const d = ((960 * e) >> 10) - x - ((lat * 600) >> 8);
    if (d < 0) return 0;
    if (d < 105) return 1;
    const zc = iabs((z % 360) - 180), dx = iabs(x - 330);
    if (z < 720 && tdiv(dx * dx, 8) + tdiv(lat * lat, 2) + tdiv(zc * zc, 8) < 900) return 4;
    if (lat < 20 || p < 60) return 3;
    return d < 330 ? 2 : 5;
  },
  // lotus root
  (z, p, f, lat) => {
    const R = z > 620 ? 640 - (((z - 620) * 300) >> 8) : 640;
    if (z > 770 || p > R) return 0;
    if (p > R - 52 || z > 735) return 1;
    if (z < 690) {
      const dp = p - 390, h = tdiv(dp * dp, 16) + tdiv(lat * lat, 9);
      if (h < 900 || p < 70) return 0;
      if (h < 1500 || p < 104) return 3;
    }
    return hash(p >> 6, f >> 2, z >> 6) < 60 ? 4 : 2;
  },
  // avocado
  (z, p) => {
    const r = hyp(z, (p * (330 + ((z * 130) >> 10))) >> 8);
    if (r > 1000) return 0;
    if (r > 945) return 1;
    if (r > 890) return 2;
    const s = hyp(z + 215, p);
    if (s < 350) return s > 312 ? 3 : hyp(z + 320, p - 110) < 130 ? 5 : 4;
    return r < 560 ? 6 : r < 690 ? 7 : r < 800 ? 8 : 9;
  },
  // cabbage
  (z, p, f) => {
    const r = hyp(z, p);
    if (r > 1000) return 0;
    if (r > 950) return 1;
    if (p < 100 - (z >> 4) && z < 820) return 2;
    const v = r * 6 + ((SIN[(f * 34 + r) & 1023] * 560) >> 14) + ((SIN[(f * 44 + p * 2 + (z >> 1)) & 1023] * 380) >> 14);
    const t = iabs((v & 1023) - 512);
    return t < 110 ? 2 : t < 170 ? 3 : t < 370 ? 4 : 5;
  },
  // papaya
  (z, p, f, lat) => {
    const q = (p * 390) >> 8, r = hyp(z, q);
    if (r > 1000) return 0;
    if (r > 940) return 1;
    if (r > 885) return 2;
    const c = hyp((z * 300) >> 8, (p * (610 + f * 26)) >> 8);
    if (c < 880) {
      if (c < 420) return 5;
      const h = hash(tdiv(lat, 74), tdiv(p, 74), tdiv(z, 74));
      return h < 170 ? 3 : h < 200 ? 4 : 5;
    }
    return c < 960 ? 6 : r < 760 ? 7 : 8;
  },
  // mangosteen
  (z, p, f, lat, e) => {
    const r = hyp(z, p);
    if (r > 1000) return 0;
    if (r > 905) return 1;
    if (r > 705) return 2;
    if (r > 655 || e < 28 || p < 40) return 3;
    if (tdiv((p - 400) * (p - 400), 9) + tdiv(lat * lat, 3) + tdiv(z * z, 9) < 1500) return 6;
    return e < 66 || r > 600 ? 5 : 4;
  },
  // corn
  (z, p, f, lat, e) => {
    if (z > 800) return 0;
    const R = z > 420 ? 640 - tdiv((z - 420) * (z - 420), 700) : 640;
    if (p > R) return 0;
    if (p > R - 235) {
      const ze = 62 - iabs((z % 124) - 62);
      if (p > R - 60 && (e < 40 || ze < 26)) return 0;
      if (e < 17 || ze < 14) return 1;
      return p > R - 90 ? 3 : p > R - 170 ? 2 : 4;
    }
    return p < 130 ? 7 : p > R - 280 ? 6 : 5;
  },
  // strawberry
  (z, p, f, lat) => {
    const t = z > -350 ? tdiv((z + 350) * 1000, 1350) : tdiv((z + 350) * 1000, 480);
    if (iabs(t) >= 1000) return 0;
    const R = (770 * isqrt(1000000 - t * t)) >> 10, d = R - p;
    if (d < 0) return 0;
    const zc = iabs(((z + 1050) % 210) - 105);
    if (d < 62) return zc < 44 && f < 7 ? 2 : 1;
    if (p < 70 && z < 150) return 6;
    if (p < (R * 80) >> 8) return 5;
    if (f > 11 && d > 130) return 5;
    return d < 210 ? 3 : 4;
  },
  // sweet pepper
  (z, p, f, lat, e) => {
    const a = f * 2 + 1, k = z > 400 ? tdiv((z - 400) * (z - 400), 560) : 0;
    const R = 930 - tdiv(a * a, 5) - k;
    if (z > 940 || p > R || z * z + p * p > 1000000) return 0;
    if (p > R - 58 || z > 880) return 1;
    if (p > R - 178 || z > 790) return 2;
    if (p > R - 215) return 3;
    if (p < 270 - ((900 - z) >> 3) && z > 90) return hash(lat >> 6, p >> 6, z >> 6) < 120 ? 5 : 4;
    return e < 40 ? 4 : 0;
  },
  // fig
  (z, p, f, lat) => {
    const r = hyp(z, (p * (300 + ((z * 120) >> 10))) >> 8);
    if (r > 1000) return 0;
    if (r > 940) return 1;
    if (r > 850) return 2;
    if (hyp(z + 150, p) < 110) return 6;
    const h = hash(p >> 6, (z + 1024) >> 5, tdiv(lat, 50));
    return r > 780 ? 3 : h < 70 ? 5 : h < 160 ? 3 : 4;
  },
];
// what each solid's index is made of: segments round the axis, bits of z, of rho, of f, whether the
// two ends differ; and the narrowest egg it fits, half across and half along
const SHAPE = [
  [10, 5, 5, 4, 0, 885, 1000], [17, 5, 5, 4, 0, 870, 1000], [13, 5, 5, 4, 0, 760, 1000], [8, 5, 5, 4, 0, 825, 1000],
  [1, 7, 6, 1, 1, 1000, 885], [5, 5, 5, 4, 0, 900, 1000], [9, 5, 5, 4, 0, 880, 1000], [1, 7, 6, 1, 1, 1000, 1000],
  [6, 5, 5, 4, 0, 1000, 1000], [5, 5, 5, 4, 0, 665, 1000], [6, 5, 5, 4, 0, 1000, 1000], [14, 5, 5, 4, 0, 745, 1000],
  [12, 6, 5, 3, 1, 820, 1000], [4, 5, 5, 4, 0, 1000, 1000], [9, 6, 5, 3, 1, 1000, 1000],
];
// palettes: name, solid, then colours 1..
const PAL = [
  [0, [[255, 116, 0], [255, 226, 168], [255, 214, 130], [255, 240, 200], [255, 120, 0], [255, 136, 8], [250, 104, 0], [255, 156, 30]]], // orange
  [0, [[80, 170, 0], [232, 246, 190], [214, 240, 150], [240, 246, 210], [140, 214, 20], [160, 226, 50], [118, 200, 10], [186, 236, 80]]], // lime
  [0, [[240, 80, 20], [255, 220, 170], [255, 170, 130], [255, 236, 200], [190, 0, 24], [216, 10, 20], [160, 0, 34], [232, 50, 10]]], // blood orange
  [1, [[120, 74, 24], [250, 248, 196], [206, 232, 110], [10, 12, 8], [170, 226, 70], [120, 210, 30], [84, 190, 16], [54, 160, 14]]], // kiwi
  [1, [[140, 90, 30], [255, 250, 206], [255, 236, 130], [16, 12, 4], [255, 226, 90], [252, 206, 30], [240, 184, 10], [214, 156, 0]]], // gold kiwi
  [2, [[0, 76, 26], [84, 180, 50], [150, 222, 100], [236, 250, 214], [20, 6, 6], [255, 20, 44], [255, 36, 54], [255, 76, 84]]], // watermelon
  [2, [[0, 76, 26], [84, 180, 50], [150, 222, 100], [240, 250, 214], [40, 14, 0], [255, 204, 0], [255, 214, 24], [255, 226, 80]]], // yellow watermelon
  [3, [[240, 0, 110], [100, 214, 60], [250, 246, 250], [14, 10, 20], [255, 200, 226]]], // dragon fruit
  [3, [[230, 0, 96], [120, 220, 50], [206, 0, 120], [24, 0, 20], [236, 40, 150]]], // red dragon fruit
  [4, [[140, 0, 60], [255, 222, 230], [255, 150, 184], [240, 40, 116], [222, 0, 84]]], // candy beet
  [4, [[120, 10, 90], [150, 10, 120], [200, 90, 180], [246, 214, 244], [255, 244, 252]]], // red onion
  [5, [[206, 176, 0], [255, 220, 40], [255, 246, 170], [110, 56, 8], [255, 236, 90]]], // star fruit
  [6, [[176, 110, 60], [255, 232, 204], [226, 180, 140], [246, 212, 178]]], // lotus root
  [7, [[14, 50, 20], [60, 130, 30], [70, 30, 8], [150, 76, 22], [214, 140, 70], [255, 236, 110], [236, 234, 90], [200, 224, 70], [146, 200, 50]]], // avocado
  [8, [[84, 0, 110], [250, 236, 255], [214, 150, 236], [160, 30, 190], [110, 0, 150]]], // red cabbage
  [8, [[60, 150, 30], [250, 255, 214], [220, 244, 150], [160, 220, 70], [104, 190, 40]]], // green cabbage
  [9, [[120, 160, 0], [244, 190, 20], [14, 10, 10], [120, 110, 110], [150, 40, 0], [255, 170, 60], [255, 108, 10], [255, 130, 20]]], // papaya
  [10, [[60, 0, 40], [150, 0, 60], [100, 0, 50], [255, 250, 246], [240, 214, 224], [170, 110, 60]]], // mangosteen
  [11, [[180, 100, 0], [255, 196, 0], [255, 220, 60], [255, 240, 150], [255, 240, 206], [220, 150, 110], [230, 190, 140]]], // corn
  [12, [[236, 0, 20], [255, 214, 60], [250, 24, 30], [255, 90, 80], [255, 214, 200], [255, 160, 150]]], // strawberry
  [13, [[220, 0, 10], [255, 40, 20], [255, 120, 90], [255, 226, 190], [255, 244, 170]]], // red pepper
  [13, [[240, 160, 0], [255, 200, 20], [255, 224, 110], [255, 244, 200], [255, 250, 190]]], // yellow pepper
  [14, [[80, 10, 90], [236, 236, 190], [190, 10, 60], [226, 50, 80], [255, 200, 130], [90, 0, 30]]], // fig
];

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const MF = 20; // most fruit
const MS = 4; // most slices of one
const CNT = [5, 7, 9, 15, 20]; // how many there are
const RL = [8300, 6300, 4950, 3850, 3150]; // and how big, half across, LEDs Q8
const NK = PAL.length, NV = VOX.length;
const ONE = 64000; // a fruit's own size in its table, which is 65536

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = (s, n) => {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return ((s.rs >>> 16) * n) >>> 16;
};
// sine and cosine of an angle, 65536 to the turn, Q14
const sn = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cs = (a) => sn(a + 16384);

// the solids, 16 K places each, two to a byte: the even ones in its low half
const SOLID = Array.from({ length: (NV + 1) >> 1 }, () => new Uint8Array(16384));
VOX.forEach((vox, k) => {
  const [n, zb, rb, fb, two] = SHAPE[k];
  for (let i = 0; i < 16384; i++) {
    const zi = i >> (rb + fb), ri = (i >> fb) & ((1 << rb) - 1), fi = i & ((1 << fb) - 1);
    const z = two ? ((zi * 2 + 1) * 1024 >> zb) - 1024 : (zi * 2 + 1) * 512 >> zb;
    const p = (ri * 2 + 1) * 512 >> rb, f = fb > 3 ? fi : (fi * 2 + 1) << (3 - fb);
    SOLID[k >> 1][i] |= vox(z, p, f, tdiv(p * (2 * f + 1) * 101, 1029 * n), tdiv(p * (31 - 2 * f) * 101, 1029 * n)) << ((k & 1) * 4);
  }
});
// where a height and a distance from the axis start in a solid
const ZT = SHAPE.map(([, zb, rb, fb, two]) =>
  Uint16Array.from({ length: 128 }, (_, i) => (two ? i >> (7 - zb) : (i < 64 ? 63 - i : i - 64) >> (6 - zb)) << (rb + fb)));
const RT = SHAPE.map(([, , rb, fb]) => Uint16Array.from({ length: 64 }, (_, i) => (i >> (6 - rb)) << fb));
// round the axis: which sixteenth of its segment a place is in, 1024 to the turn. Segments are not
// all one width
const FOLD = SHAPE.map(([n, , , fb], k) => {
  const F = new Uint8Array(1024);
  const at = (i) => tdiv(i * 1024, n) + (i % n && n > 5 ? tdiv((hash(i, k, 5) - 128) * 4, 5 * n) : 0);
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i + 1);
    for (let q = a; q < b; q++) F[q & 1023] = clip(iabs(tdiv((q - a) * 64 + 32, b - a) - 32) >> 1, 0, 15) >> (4 - fb);
  }
  return F;
});
// from a place on the cut to how far from the axis it is, 64 to the size, and how far round, 1024
const POL = new Uint16Array(64 * 64);
for (let y = 0; y < 64; y++)
  for (let x = 0; x < 64; x++) {
    const u = x * 16 + 8, v = y * 16 + 8;
    let a = 0;
    for (let b = 128; b; b >>= 1) if (v * SIN[256 + a + b] > u * SIN[a + b]) a += b;
    POL[y * 64 + x] = (a << 6) | clip(hyp(u, v) >> 4, 0, 63);
  }
// half a circle's width at a height, both 256 to its radius
const CH = new Int32Array(258).map((_, i) => isqrt(clip(65536 - i * i, 0, 65536)));

// the checked cloth under them, by turns
const CLOTH = [
  [18, 74, 92],
  [70, 26, 96],
  [16, 50, 120],
  [110, 22, 60],
  [20, 84, 60],
  [50, 56, 84],
];
const CHK = [150, 214, 290]; // its checks by how many threads of the colour cross there, two to none, 256 to the colour
// where in an LED it is looked up, by turns, LEDs Q8: a frame is half its own and half the one before
const AT = [64, 192];

const newFruit = () => ({
  k: 0, x: 0, y: 0, r: 0, q: 256, // its colours, its middle and half its width, LEDs Q8, and how big for its kind
  th: 0, to: 0, pr: 256, sp: 2, go: 0, sg: 1, // 0 cut across to 65536 cut along, where it rolls to, how far on it is
  lx: 0, ly: 0, // and where it was the frame before
  op: 256, be: 0, ga: 0, fa: 0, wb: 0, wg: 0, wf: 0, ph: 0, // how far its slices have slid apart, which way its axis lies, how far it has spun, where its fan points
});
const newState = () => ({
  init: 0, t: 0, acc: 0, rs: 1, n: 0, k1: 0, k2: 512, k3: 0, k4: 15, jolt: 1500, cl: 0, cn: 0, ct: 0, fl: 0, fr: 0,
  was: new Int32Array(W * H), // the frame before, as it was looked up
  F: Array.from({ length: MF }, newFruit),
});

// a new fruit of a kind the crate has fewest of
function pick(s, b, y) {
  let best = 1000;
  for (let i = 0; i < NK; i++) {
    let u = rnd(s, 8);
    for (const c of s.F) if (c !== b && c.r) u += c.k === i ? 24 : PAL[c.k][0] === PAL[i][0] ? 12 : 0;
    if (u < best) {
      best = u;
      b.k = i;
    }
  }
  b.q = 224 + rnd(s, 64);
  b.y = y;
  // where there is most room of four places
  let far = -1;
  for (let i = 0; i < 4; i++) {
    const x = rnd(s, W * 256);
    let d = 1 << 29;
    for (const c of s.F) if (c !== b && c.r) d = Math.min(d, ((x - c.x) >> 3) * ((x - c.x) >> 3) + ((y - c.y) >> 3) * ((y - c.y) >> 3));
    if (d > far) {
      far = d;
      b.x = x;
    }
  }
  b.th = b.to = rnd(s, 2) << 16;
  b.pr = b.op = 256;
  b.go = 60 + rnd(s, 500);
  b.be = rnd(s, 1024) << 6;
  b.ga = rnd(s, 1024) << 6;
  b.fa = rnd(s, 1024) << 6;
  b.ph = rnd(s, 1024);
  b.wb = (8 + rnd(s, 14)) * (rnd(s, 2) ? 1 : -1);
  b.wg = (10 + rnd(s, 20)) * (rnd(s, 2) ? 1 : -1);
  b.wf = (4 + rnd(s, 10)) * (rnd(s, 2) ? 1 : -1);
}

function roll(s, b) {
  b.to = b.to ? 0 : 65536;
  b.pr = 0;
  b.sp = 3 + rnd(s, 2);
  // inward three times in four
  b.sg = (rnd(s, 4) > 0) === (((-sn(b.be) * ((8192 - b.x) >> 4)) + cs(b.be) * ((16384 - b.y) >> 4)) > 0) ? 1 : -1;
  b.go = 200 + rnd(s, 420);
}

function tick(s) {
  const F = s.F, n = s.n, c = (s.k2 + 128) >> 8;
  const fan = (s.k3 + 256) >> 1;
  s.t++;
  if (--s.jolt <= 0) {
    // the crate is knocked
    s.jolt = 1800 + rnd(s, 1800);
    for (const b of F) b.go = rnd(s, 50);
  }
  // another cloth, dyed over five seconds
  if (++s.ct === 2700) s.cn = (s.cl + 1 + rnd(s, CLOTH.length - 1)) % CLOTH.length;
  if (s.ct === 3000) {
    s.ct = 0;
    s.cl = s.cn;
  }
  s.fl = (s.fl + 9) & 4095;
  for (let i = 0; i < MF; i++) {
    const b = F[i];
    const want = i < n ? (((RL[c] * b.q) >> 8) * (1024 - fan)) >> 10 : 0;
    if (!want && b.r < 200) {
      b.r = 0;
      continue;
    }
    b.r += clip(want - b.r, -90, 90);
    b.be = (b.be + b.wb) & 65535;
    b.ga = (b.ga + b.wg) & 65535;
    b.fa = (b.fa + b.wf) & 65535;
    b.y += b.y < 0 ? 26 : 9; // it comes in quicker than it goes, where there is room
    if (--b.go <= 0) roll(s, b);
    // the slices close up before it goes over and slide out another way after
    b.op = clip(b.op + (b.pr < 190 ? -11 : 6), 0, 256);
    if (b.pr < 256) {
      if (b.pr < 128 && b.pr + b.sp >= 128) b.fa = rnd(s, 1024) << 6;
      b.pr += b.sp;
      const e = 8192 - (SIN[(clip(b.pr, 0, 256) * 2 + 256) & 1023] >> 1); // 0..16384
      b.th = b.to ? e << 2 : 65536 - (e << 2);
      // it rolls over the way it leans
      const v = (((b.r * b.sp * 2) >> 8) * SIN[clip(b.pr, 0, 256) * 2]) >> 14;
      b.x += (-sn(b.be) * v * b.sg) >> 14;
      b.y += (cs(b.be) * v * b.sg) >> 14;
      if (b.pr >= 60 && b.pr - b.sp < 60)
        // and may set off what it touches
        for (const o of F) {
          if (o === b || !o.r || o.pr < 256 || o.go < 40) continue;
          const dx = (o.x - b.x) >> 2, dy = (o.y - b.y) >> 2, m = (b.r + o.r + 500) >> 2;
          if (dx * dx + dy * dy < m * m && rnd(s, 8) < 3) o.go = 6 + rnd(s, 30);
        }
    }
    if (b.y > H * 256 + b.r + 400) pick(s, b, -b.r - 400);
  }
  // they push apart
  for (let i = 1; i < MF; i++) {
    const a = F[i];
    if (!a.r) continue;
    for (let j = 0; j < i; j++) {
      const b = F[j];
      if (!b.r) continue;
      const dx = (b.x - a.x) >> 2, dy = (b.y - a.y) >> 2, m = ((a.r + b.r) * (216 + (fan >> 2))) >> 10;
      if (iabs(dx) >= m || iabs(dy) >= m) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= m * m) continue;
      const d = isqrt(d2) + 1, p = (m - d) >> 2;
      const px = tdiv(dx * p, d), py = tdiv(dy * p, d);
      a.x -= px;
      a.y -= py;
      b.x += px;
      b.y += py;
    }
  }
  for (const b of F) {
    if (!b.r) continue;
    b.x = clip(b.x, (b.r * 5) >> 4, W * 256 - ((b.r * 5) >> 4));
    if (b.y < -b.r - 400) b.y = -b.r - 400;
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
  s.k4 = cl(kv[3], 0, 256);
  const n = CNT[(s.k2 + 128) >> 8];
  if (!s.init) {
    s.rs = rnd32() >>> 0;
    s.cl = s.cn = rnd(s, CLOTH.length);
    s.n = n;
    for (let i = 0; i < n; i++) {
      s.F[i].r = 256;
      pick(s, s.F[i], tdiv((i * 2 + 1) * H * 128, n));
    }
    for (let i = 0; i < 420; i++) tick(s);
    s.init = 1;
  }
  for (; s.n < n; s.n++) {
    const b = s.F[s.n];
    if (!b.r) {
      pick(s, b, rnd(s, H * 256));
      b.r = 256;
    }
  }
  s.n = n;
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const newSlice = () => ({
  S: SOLID[0], D: FOLD[0], Z: ZT[0], R: RT[0], s: 0, g: 0, at: 0,
  ex: 0, ey: 0, hx: 0, hy: 0, m: 0, iv: 0, // the ellipse it is looked for in, LEDs Q8, how it leans, Q14
  x: 0, y: 0, ax: 0, ay: 0, bx: 0, by: 0, b0: 0, cx: 0, cy: 0, c0: 0,
  P: new Int32Array(32), // its colours at half their light, lit and in shade
  M: new Uint8Array(4 * W), // where what lies above it is, the last four rows
});
const SL = Array.from({ length: MF * MS }, newSlice);
const COV = [0, 1, 2, 3].map(() => new Uint8Array(W)); // what of the last four rows is covered
const OUT = new Int32Array(W); // a row
const CL = new Int32Array(6 * W);

// The ellipse a slice of a fruit's egg shows: v along the cut from the axis' own shadow on it, thousandths,
// Ia and Ic one over the egg's half widths squared, Q14.
function frame(o, r, w, ca, sa, cb, sb, ea, ec) {
  const Ia = tdiv(tdiv(16384000, ea) * 1000, ea), Ic = tdiv(tdiv(16384000, ec) * 1000, ec);
  const Y = -((w * sa) >> 14), Z = (w * ca) >> 14;
  const P = (((ca * ca) >> 14) * Ia + ((sa * sa) >> 14) * Ic) >> 14;
  const Q = (((ca * Y) >> 14) * Ia + ((sa * Z) >> 14) * Ic) >> 14;
  const v = -tdiv(Q * 16384, P);
  const T = 1000000 - ((Y * Y) >> 8) * (Ia >> 6) - ((Z * Z) >> 8) * (Ic >> 6) - Q * v;
  if (T < 400) return false;
  const q = isqrt(T), A = tdiv(tdiv(ea * q, 1000) * (r >> 2), 1000), B = tdiv(tdiv(q * 128, isqrt(P)) * (r >> 2), 1000);
  const y2 = ((A * A >> 6) * ((sb * sb) >> 14) + (B * B >> 6) * ((cb * cb) >> 14)) >> 8, y = isqrt(y2);
  if (y < 24) return false;
  const c = tdiv(v * r, 1000);
  o.ex = o.x - ((c * sb) >> 14);
  o.ey = o.y + ((c * cb) >> 14);
  o.hy = y * 4;
  o.hx = tdiv(A * B, y) * 4;
  o.m = tdiv(((A * A - B * B) >> 6) * ((sb * cb) >> 14), y2 >> 6);
  o.iv = tdiv(1 << 24, o.hy);
  return true;
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const fan = (s.k3 + 256) >> 1, half = AT[s.fr & 1]; // 0..256
  let no = 0;
  for (const b of s.F) {
    const at = iabs(b.x - b.lx) + iabs(b.y - b.ly) < 45 ? half : 128;
    b.lx = b.x;
    b.ly = b.y;
    if (b.r < 128) continue;
    const [k, K] = PAL[b.k], [, , , , , ea, ec] = SHAPE[k];
    // how it is cut, a quarter turn 16384
    let al = b.th >> 2;
    al = s.k1 < 0 ? (al * (256 + s.k1)) >> 8 : 16384 - (((16384 - al) * (256 - s.k1)) >> 8);
    al += (sn(s.t * 60 + b.ph * 64) * 900) >> 14;
    const ca = cs(al), sa = sn(al), cb = cs(b.be), sb = sn(b.be);
    // how deep into it, by how thick it is that way
    const w0 = ((s.k4 * hyp((ea * sa) >> 14, (ec * ca) >> 14) * 170) >> 16) + ((sn(s.t * 41 + b.ph * 192) * 50) >> 14);
    // it comes up toward the eye as it goes over, 0..64, and catches a little light
    const up = b.pr < 256 ? SIN[clip(b.pr, 0, 256) * 2] >> 8 : 0, r = b.r + ((b.r * up) >> 9) + ((b.r * s.k4 * 5) >> 12), turn = up >> 2;
    const open = (b.op * b.op * (768 - 2 * b.op)) >> 16; // 0..256
    const gap = ((((r * fan) >> 8) * open) >> 8) * (440 + ((sn(s.t * 53 + b.ph * 128) * 130) >> 14)) >> 10; // between slices
    const m = gap < 100 ? 1 : fan < 160 ? 3 : 4;
    const cf = cs(b.fa), sf = sn(b.fa), A = tdiv(ONE * 256, r);
    for (let i = 0; i < m; i++) {
      const w = w0 + tdiv(i * fan * 220, 256);
      if (w > 940) break;
      const o = SL[no];
      const off = tdiv((i * 2 - m + 1) * gap, 2);
      o.x = b.x + ((off * cf) >> 14);
      o.y = b.y + ((off * sf) >> 14);
      if (!frame(o, r, w, ca, sa, cb, sb, ea, ec) || o.ey + o.hy < -512 || o.ey - o.hy > H * 256 + 512) continue;
      const W0 = w * 64;
      o.ax = (A * cb) >> 14;
      o.ay = (A * sb) >> 14;
      o.bx = (-o.ay * ca) >> 14;
      o.by = (o.ax * ca) >> 14;
      o.b0 = -((W0 * sa) >> 14);
      o.cx = (-o.ay * sa) >> 14;
      o.cy = (o.ax * sa) >> 14;
      o.c0 = (W0 * ca) >> 14;
      o.S = SOLID[k >> 1];
      o.D = FOLD[k];
      o.Z = ZT[k];
      o.R = RT[k];
      o.s = (k & 1) * 4;
      o.at = at;
      o.g = b.ga >> 6;
      const lv = 256 - i * 34;
      for (let j = 0; j < 15; j++) {
        const c = K[j] || K[0];
        let p = 0, d = 0;
        for (let h = 0; h < 3; h++) {
          const v = ((c[h] + (((255 - c[h]) * turn) >> 8)) * lv) >> 8;
          p = (p << 8) | (v >> 1);
          d = (d << 8) | ((v * 130) >> 9);
        }
        o.P[j + 1] = p;
        o.P[j + 17] = d;
      }
      o.M.fill(0);
      no++;
    }
  }
  const first = s.fr === 0;
  s.fr = s.fr === 2 ? 1 : s.fr + 1;
  // two rows of the cloth, where a thread of the colour runs along it and where none does, each as it is and
  // in one shadow and two
  const dye = clip(s.ct - 2700, 0, 300), c0 = CLOTH[s.cl], c1 = CLOTH[s.cn];
  for (let k = 0; k < 6; k++)
    for (let i = 0; i < 2; i++) {
      const l = (CHK[(k & 1) + i] * (256 - (k >> 1) * 72)) >> 8;
      const p = c0.reduce((p, c, h) => (p << 8) | (((c + tdiv((c1[h] - c) * dye, 300)) * l) >> 9), 0);
      for (let x = 0; x < W; x++) if ((((x + 4) >> 3) & 1) === i) CL[k * W + x] = p;
    }
  for (const v of COV) v.fill(0);
  for (let y = 0; y < H; y++) {
    const s1 = COV[(y - 2) & 3], s2 = COV[(y - 3) & 3];
    const th = ((y * 256 + half - s.fl) >> 11) & 1;
    for (let x = 0; x < W; x++) OUT[x] = CL[((x > 0 ? s1[x - 1] : 0) + (x > 1 ? s2[x - 2] : 0)) * 2 * W + th * W + x];
    const V = COV[y & 3];
    V.fill(0);
    for (let i = 0; i < no; i++) {
      const o = SL[i], at = o.at, M = o.M, q0 = ((y - 2) & 3) * W;
      M.set(V, (y & 3) * W);
      const e = y * 256 + at - o.ey, t = (iabs(e) * (o.iv >> 4)) >> 12;
      if (t < 256) {
        const dy = y * 256 + at - o.y, dx = at - o.x, h = (o.hx * CH[t]) >> 8, c = o.ex + ((e * o.m) >> 14) - at;
        const a = clip((c - h + 255) >> 8, 0, W), z = clip(((c + h) >> 8) + 1, 0, W);
        let X = ((o.ax * dx + o.ay * dy) >> 8) + a * o.ax;
        let Y = ((o.bx * dx + o.by * dy) >> 8) + o.b0 + a * o.bx;
        let Z = ((o.cx * dx + o.cy * dy) >> 8) + o.c0 + a * o.cx;
        for (let x = a; x < z; x++, X += o.ax, Y += o.bx, Z += o.cx) {
          if (V[x]) continue;
          const f = X >> 31, g = Y >> 31;
          const q = POL[(((Y ^ g) >> 10) << 6) | ((X ^ f) >> 10)] ^ (f & 0x7fc0) ^ (g & 0xffc0);
          const v = (o.S[o.Z[(Z >> 10) + 64] + o.R[q & 63] + o.D[((q >> 6) + o.g) & 1023]] >> o.s) & 15;
          if (!v) continue;
          V[x] = 1;
          OUT[x] = o.P[v + (x > 0 && M[q0 + x - 1] ? 16 : 0)];
          if (at === 128) s.was[y * W + x] = OUT[x]; // what goes fast is not blurred with where it was
        }
      }
    }
    for (let x = 0; x < W; x++) {
      const p = y * W + x, a = OUT[x], v = a + (first ? a : s.was[p]);
      s.was[p] = a;
      display.setPixel(x, y, v >> 16, (v >> 8) & 255, v & 255);
    }
  }
}
