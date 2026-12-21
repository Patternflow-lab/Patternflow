// ===== Patternflow pattern =====
// Title:   Instant Print
// Family:  instant
// Idea:    An instant camera pushes out a print now and then onto a loose pile of the ones before it, and its picture comes up out of the dark teal of the opacifier, cyan first and yellow last, while old film leaves the top of the picture dark where the reagent never reached and blots where it pooled.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 626
// Round:   626
// ===============================
// @matrix 64x128
// @knobs Expiry=-1..1, Pile=0..4, Chill=-1..1, Shutter=-1..1
//
// Knob 1: Expiry. How old the film is. At -1 it is a fresh pack: clean white borders, full
// colour, every corner developed. At 0 it is a few years past its date, warmer, a little flat,
// and now and then a corner stays dark. At 1 it is decades old: the colours drift to orange and
// pink, the blacks lift, the corners fall off, the reagent stops short of the top of the picture
// with a brown line along its front, and blots bloom where it pooled. The reagent carries the
// white pigment of the print, so where it never reaches the dark negative shows through.
// Knob 2: Pile. How many prints are on the cloth: the newest alone at 0, three at 2, five at 4.
// When it rises an earlier print is put back from below; when it falls the oldest are taken away.
// Knob 3: Chill. How warm it is where the prints develop. At -1 it is cold: a print takes a
// minute to come up and stays pale and blue. At 1 it is hot: it comes up in under half the time,
// warm and hard, with the highlights burnt yellow.
// Knob 4: Shutter. How often the camera fires. At -1 about once every ninety seconds, at 0.06,
// where the knob opens, about every twenty, and at 1 every five, so the prints land on each
// other still dark.
//
// The prints lie on a navy cloth. Each new one slides out of the camera above the top edge, is
// dropped on the pile at a slant and develops there: the whole picture is the blue-green of the
// opacifier at first, then the picture comes up through it grey, cyan and magenta dyes come in,
// and the yellow comes last, so a print warms as it finishes. Each picture is made when the
// shutter fires, a sunset over the sea, a tree on a hill, a street at dusk or a flower close up,
// with its own light. Its faults are made with it: a ragged line the reagent might stop at near
// the top of the picture, a few places it might pool, and the marks of the rollers. Expiry decides
// how far each fault shows, and each print has its own luck with them. Three prints in five get a
// caption in ballpoint on the deep border a few seconds after they land, written out stroke by
// stroke. The flash lights the cloth for a moment when the shutter fires.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const NP = 6; // prints in play at once, at most
const PW = 56, PH = 68; // a print, in LEDs: a square picture with a deep border under it
const IX = 3, IY = 4, IS = 50; // the picture inside it
const IA = IS * IS;
const CB = PH - IY - IS, CA = PW * CB; // the deep border under the picture, where a caption goes
const EJ = 72; // ticks the camera takes to push a print out
const LD = 54; // ticks it takes to drop on the pile
const LV = 64; // ticks to take one away
const BK = 78; // ticks to put one back
const OPA = [34, 62, 66]; // the opacifier's teal
const RAW = [40, 34, 46]; // film the reagent never reached: no white pigment, so the negative shows
const FRONT = [156, 90, 44]; // the reagent's edge where it stopped
const FIN = 1500; // standard ticks to develop fully
const T0 = EJ + LD + 180; // ticks after the shot before someone starts to write on it
const INK = [40, 50, 118]; // ballpoint

// the knobs' anchors at -1, 0 and 1
const SHA = [5400, 1200, 300]; // ticks between shots
const RTA = [110, 256, 560]; // how fast a print develops, Q8 of the standard
const CNA = [292, 246, 150]; // contrast, Q8
const FLA = [0, 12, 70]; // the blacks lifted
const CRA = [-2, 8, 40]; // the cast in red, green and blue
const CGA = [0, 1, 10];
const CBA = [2, -8, -34];
const USA = [0, 26, 250]; // how far the reagent can stop short
const BLA = [256, 236, 40]; // how easily it pools
const RBA = [0, 18, 70]; // how hard the rollers mark
const VGA = [0, 24, 190]; // how dark the corners go
const FWA = [[218, 216, 208], [216, 210, 194], [218, 204, 164]]; // the border

const tdiv = (a, b) => Math.trunc(a / b);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const c255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// Bhaskara's sine, 4096 to the turn, Q14
// how far each LED of a picture is toward its corners, 0..255
const VG = new Uint8Array(IS * IS);
for (let j = 0; j < IS; j++)
  for (let i = 0; i < IS; i++) {
    const dx = 2 * i - IS + 1, dy = 2 * j - IS + 1, t = tdiv((dx * dx + dy * dy) * 255, 2 * (IS - 1) * (IS - 1));
    VG[j * IS + i] = (t * t) >> 8;
  }

const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}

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

// a hash of two lattice points and a salt, -127..127
function hsh(i, j, s) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h % 255) - 127;
}
// value noise over the plane, cells of 1 << sh, -127..127
function vn2(x, y, sh, salt) {
  const i = x >> sh, j = y >> sh, m = (1 << sh) - 1, fx = x & m, fy = y & m;
  const a = hsh(i, j, salt), b = hsh(i + 1, j, salt), c = hsh(i, j + 1, salt), d = hsh(i + 1, j + 1, salt);
  const u = a + (((b - a) * fx) >> sh), v = c + (((d - c) * fx) >> sh);
  return u + (((v - u) * fy) >> sh);
}
// value noise along a line, cells of 1 << sh, -127..127
function vn(x, sh, salt) {
  const i = x >> sh, f = x & ((1 << sh) - 1);
  const a = hsh(i, 0, salt), b = hsh(i + 1, 0, salt);
  return a + (((b - a) * f) >> sh);
}
// a smooth step from a to b, 0..256
function ss(d, a, b) {
  if (d <= a) return 0;
  if (d >= b) return 256;
  const t = tdiv((d - a) * 256, b - a);
  return (t * t * (768 - 2 * t)) >> 16;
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

function newState() {
  return {
    init: 0,
    acc: 0,
    tk: 0,
    rs: 1,
    salt: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    nt: 0, // ticks to the next shot
    fl: 0, // the flash, 0..255
    lt: 0, // the tick something last left or came back
    BG: new Uint8Array(N * 3), // the cloth
    FB: new Uint8Array(N * 3), // the frame, as the pile is laid over it
    RM: new Uint8Array(N), // how much of what lies under still shows, of 255
    UB: new Uint8Array(N * 3), // the cloth and the prints that lie still on it
    gen: 0, // counts every change to the pile
    cm: -1, // what UB was laid for
    cgen: -1,
    ck1: 0,
    ck3: 0,
    ST: new Int32Array(NP), // 0 free, 1 coming out of the camera, 2 lying, 3 going, 4 put back
    AG: new Int32Array(NP), // ticks in this state
    DV: new Int32Array(NP), // how far it has developed, Q8 standard ticks
    X0: new Int32Array(NP), // where it moves from, Q8 LEDs, and its angle, 4096 to the turn
    Y0: new Int32Array(NP),
    A0: new Int32Array(NP),
    X1: new Int32Array(NP), // where it lies
    Y1: new Int32Array(NP),
    A1: new Int32Array(NP),
    LK: new Int32Array(NP), // its luck with the faults, Q8
    SK: new Int32Array(NP), // what it shows
    PK: new Int32Array(NP), // the pile, bottom first
    pn: 0,
    IM: new Uint8Array(NP * IA * 3), // the pictures as the light left them
    US: new Uint8Array(NP * IA), // where the reagent stops short: low first
    BL: new Uint8Array(NP * IA), // where it pools: high first
    RB: new Int8Array(NP * IS), // the rollers' marks, by row
    CP: new Uint8Array(NP * CA), // the caption: the pen's step at each LED of the border, 0 for none
    CH: new Int32Array(NP), // whether it has one
    WP: new Int32Array(NP), // how far the pen has got
    LT: new Uint8Array(NP * 768), // each print's levels, by channel
    LKY: new Int32Array(NP).fill(-1), // what they were last worked out for
  };
}

// the navy cloth, with its weave
function cloth(s) {
  const B = s.BG;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const n = (vn2(x * 3, y * 3, 5, s.salt) + (vn2(x * 8, y * 8, 5, s.salt + 1) >> 1)) >> 3;
      const wv = ((x + (y >> 1)) & 1) === 0 ? 3 : -2;
      const ey = y < 20 ? 20 - y : y > 108 ? y - 108 : 0;
      const k = 256 - ey * 3;
      B[o] = c255(((30 + n + wv) * k) >> 8);
      B[o + 1] = c255(((38 + n + wv) * k) >> 8);
      B[o + 2] = c255(((76 + n * 2 + wv * 2) * k) >> 8);
    }
}

// one LED of a picture
function px(s, k, i, j, r, g, b) {
  const q = (k * IA + j * IS + i) * 3;
  s.IM[q] = c255(r);
  s.IM[q + 1] = c255(g);
  s.IM[q + 2] = c255(b);
}
function mixpx(s, k, i, j, r, g, b, a) {
  if (i < 0 || i >= IS || j < 0 || j >= IS || a <= 0) return;
  if (a > 256) a = 256;
  const q = (k * IA + j * IS + i) * 3, M = s.IM;
  M[q] = c255(M[q] + (((r - M[q]) * a) >> 8));
  M[q + 1] = c255(M[q + 1] + (((g - M[q + 1]) * a) >> 8));
  M[q + 2] = c255(M[q + 2] + (((b - M[q + 2]) * a) >> 8));
}
// a sky from its top colour to its horizon colour
function sky(s, k, hz, t, h) {
  for (let j = 0; j < IS; j++) {
    const f = j >= hz ? 256 : tdiv(j * 256, hz);
    for (let i = 0; i < IS; i++) px(s, k, i, j, t[0] + (((h[0] - t[0]) * f) >> 8), t[1] + (((h[1] - t[1]) * f) >> 8), t[2] + (((h[2] - t[2]) * f) >> 8));
  }
}
// a round blot of colour, soft at the edge
function disc(s, k, cx, cy, r, c, soft) {
  const rr = r * r;
  for (let j = cy - r - soft; j <= cy + r + soft; j++)
    for (let i = cx - r - soft; i <= cx + r + soft; i++) {
      const d2 = (i - cx) * (i - cx) + (j - cy) * (j - cy);
      if (d2 <= rr) mixpx(s, k, i, j, c[0], c[1], c[2], 256);
      else if (soft > 0) {
        const d = isqrt(d2 * 256) - r * 16;
        mixpx(s, k, i, j, c[0], c[1], c[2], 256 - tdiv(d * 256, soft * 16));
      }
    }
}

const SUNSET = [
  [[44, 46, 118], [250, 150, 70]],
  [[30, 40, 96], [236, 110, 120]],
  [[60, 70, 150], [255, 196, 96]],
];
const DAY = [
  [[56, 120, 214], [176, 210, 236]],
  [[90, 150, 220], [210, 226, 236]],
];
const PETAL = [
  [226, 40, 54],
  [244, 128, 176],
  [250, 204, 44],
  [244, 240, 226],
  [158, 84, 208],
  [250, 120, 40],
];

// the sea at sunset, the sun on the horizon and its road on the water
function seaside(s, k) {
  const pal = SUNSET[rndi(s, 3)];
  const hz = 24 + rndi(s, 7), sx = 9 + rndi(s, 32), sr = 4 + rndi(s, 3), sy = hz + 1 - rndi(s, sr + 3);
  sky(s, k, hz, pal[0], pal[1]);
  const sun = [255, 230, 170];
  for (let j = 0; j < hz; j++)
    for (let i = 0; i < IS; i++) {
      const d2 = (i - sx) * (i - sx) + (j - sy) * (j - sy);
      if (d2 < sr * sr * 9) mixpx(s, k, i, j, 255, 200, 130, tdiv((sr * sr * 9 - d2) * 120, sr * sr * 9));
    }
  disc(s, k, sx, sy, sr, sun, 1);
  const bc = 44 + rndi(s, 4), sand = [196, 160, 120], salt = rndi(s, 4096);
  for (let j = hz; j < IS; j++) {
    const f = tdiv((j - hz) * 256, IS - hz);
    const sea = [16 + ((pal[0][0] * f) >> 9), 30 + ((pal[0][1] * f) >> 9), 64 + ((pal[0][2] * f) >> 9)];
    const wd = 1 + ((sr * 3) >> 2) + ((j - hz) >> 2);
    for (let i = 0; i < IS; i++) {
      if (j >= bc + (vn(i * 16, 6, salt) >> 6)) {
        const sh = j - bc < 2 ? 40 : 0;
        px(s, k, i, j, sand[0] - sh, sand[1] - sh, sand[2] - sh);
        continue;
      }
      px(s, k, i, j, sea[0], sea[1], sea[2]);
      const di = i - sx < 0 ? sx - i : i - sx;
      if (di <= wd && hsh(i >> 1, j, salt) > -30 + di * 10) mixpx(s, k, i, j, 255, 206, 140, 200 - di * 14);
      else if ((hsh(i >> 2, j, salt + 1) & 15) === 0) mixpx(s, k, i, j, 120, 120, 170, 90);
    }
  }
}

// a tree on a hill under clouds
function hill(s, k) {
  const pal = DAY[rndi(s, 2)];
  const hz = 24 + rndi(s, 8), salt = rndi(s, 4096);
  sky(s, k, hz + 6, pal[0], pal[1]);
  for (let j = 0; j < hz + 4; j++)
    for (let i = 0; i < IS; i++) {
      const c = vn2(i * 14, j * 22, 7, salt) + (vn2(i * 30, j * 40, 7, salt + 1) >> 1) - 30;
      if (c > 0) mixpx(s, k, i, j, 250, 250, 248, c * 4);
    }
  const far = [92, 136, 120], near = [74, 150, 58];
  const tx = 8 + rndi(s, 34), tr = 6 + rndi(s, 4);
  for (let i = 0; i < IS; i++) {
    const fy = hz + (vn(i * 8, 6, salt + 2) >> 5);
    const ny = hz + 8 + (vn(i * 6, 6, salt + 3) >> 4);
    for (let j = fy; j < IS; j++) {
      if (j < ny) px(s, k, i, j, far[0], far[1] + ((j - fy) << 1), far[2]);
      else {
        const f = tdiv((j - ny) * 256, IS - ny + 1);
        px(s, k, i, j, near[0] - ((f * 30) >> 8), near[1] - ((f * 50) >> 8), near[2] - ((f * 20) >> 8));
      }
    }
  }
  const gy = hz + 9 + (vn(tx * 6, 6, salt + 3) >> 4);
  const th = 9 + rndi(s, 6);
  for (let j = gy - th; j <= gy; j++)
    for (let i = tx - 1; i <= tx; i++) px(s, k, i, j, 82, 56, 40);
  const cy = gy - th - (tr >> 1);
  disc(s, k, tx, cy, tr, [36, 92, 38], 0);
  disc(s, k, tx - (tr >> 2), cy - (tr >> 2), (tr * 2) / 3 | 0, [70, 136, 52], 1);
  for (let j = cy - tr; j <= cy + tr; j++)
    for (let i = tx - tr; i <= tx + tr; i++) {
      const d2 = (i - tx) * (i - tx) + (j - cy) * (j - cy);
      if (d2 <= tr * tr && hsh(i, j, salt + 4) > 70) mixpx(s, k, i, j, 24, 60, 26, 200);
    }
}

// a street at dusk, windows lit
function street(s, k) {
  const pal = SUNSET[1 + rndi(s, 2)];
  sky(s, k, 38, [pal[0][0] >> 1, pal[0][1] >> 1, pal[0][2]], pal[1]);
  if (rndi(s, 2)) disc(s, k, 6 + rndi(s, 38), 5 + rndi(s, 8), 2, [250, 244, 220], 1);
  const salt = rndi(s, 4096);
  let x = -rndi(s, 4);
  while (x < IS) {
    const bw = 5 + rndi(s, 7), bh = 14 + rndi(s, 24), top = IS - bh;
    const sh = rndi(s, 24);
    for (let i = x; i < x + bw; i++) {
      if (i < 0 || i >= IS) continue;
      for (let j = top; j < IS; j++) {
        const lit = (i - x) % 3 === 1 && (j - top) % 3 === 1 && i < x + bw - 1 && j < IS - 3 && hsh(i, j, salt) > 0;
        if (lit) px(s, k, i, j, 255, 206, 110);
        else px(s, k, i, j, 36 + sh, 40 + sh, 66 + sh);
      }
    }
    x += bw + (rndi(s, 3) === 0 ? 1 : 0);
  }
  for (let i = 0; i < IS; i++) {
    px(s, k, i, IS - 2, 70, 60, 64);
    px(s, k, i, IS - 1, 54, 48, 54);
    if ((hsh(i >> 1, 0, salt + 1) & 7) === 0) mixpx(s, k, i, IS - 2, 255, 120, 80, 160);
  }
}

// a flower close up, the garden out of focus behind it
function flower(s, k) {
  const salt = rndi(s, 4096);
  for (let j = 0; j < IS; j++)
    for (let i = 0; i < IS; i++) {
      const n = vn2(i * 10, j * 10, 7, salt) >> 1;
      px(s, k, i, j, 46 + (n >> 1), 96 + n, 44 + (n >> 1));
    }
  for (let b = 0; b < 4; b++) disc(s, k, rndi(s, IS), rndi(s, IS), 3 + rndi(s, 3), [120, 170, 90], 3);
  const c = PETAL[rndi(s, 6)], kp = 4 + rndi(s, 3);
  const cx = 18 + rndi(s, 14), cy = 18 + rndi(s, 14), R = 15 + rndi(s, 6);
  for (let j = cy - R - 1; j <= cy + R + 1; j++)
    for (let i = cx - R - 1; i <= cx + R + 1; i++) {
      if (i < 0 || i >= IS || j < 0 || j >= IS) continue;
      const dx = i - cx, dy = j - cy, d2 = dx * dx + dy * dy;
      if (d2 === 0 || d2 > (R + 1) * (R + 1)) continue;
      const r = isqrt(d2 * 256); // Q4
      const ct = tdiv(dx * 4096, r), st = tdiv(dy * 4096, r); // Q8
      let re = ct, im = st;
      for (let n = 1; n < kp; n++) {
        const r2 = (re * ct - im * st) >> 8;
        im = (re * st + im * ct) >> 8;
        re = r2;
      }
      const cs = re;
      const lim = (R * (150 + ((106 * (256 + cs)) >> 9))) >> 4; // Q4
      if (r < lim) {
        const t = tdiv(r * 256, lim + 1);
        const sh = 150 + ((t * 106) >> 8) - (cs < -100 ? 30 : 0);
        px(s, k, i, j, (c[0] * sh) >> 8, (c[1] * sh) >> 8, (c[2] * sh) >> 8);
      }
    }
  const cr = 2 + (R >> 3);
  disc(s, k, cx, cy, cr, [120, 82, 30], 0);
  for (let j = cy - cr; j <= cy + cr; j++)
    for (let i = cx - cr; i <= cx + cr; i++) if (hsh(i, j, salt + 2) > 60) mixpx(s, k, i, j, 230, 180, 40, 220);
}

// a picture and its faults, when the shutter fires
function expose(s, k) {
  const sk = rndi(s, 4);
  s.SK[k] = sk;
  if (sk === 0) seaside(s, k);
  else if (sk === 1) hill(s, k);
  else if (sk === 2) street(s, k);
  else flower(s, k);
  s.LK[k] = 100 + rndi(s, 241);
  const salt = rndi(s, 65536);
  for (let j = 0; j < IS; j++)
    for (let i = 0; i < IS; i++) {
      const ed = i < IS - 1 - i ? i : IS - 1 - i;
      let u = j * 5 + ed * 2 + 24 + (vn2(i * 12, j * 12, 7, salt) >> 1) + (vn2(i * 40, j * 40, 7, salt + 1) >> 3);
      s.US[k * IA + j * IS + i] = c255(u);
    }
  const nb = 1 + rndi(s, 4);
  const bx = [0, 0, 0, 0], by = [0, 0, 0, 0], br = [0, 0, 0, 0];
  for (let b = 0; b < nb; b++) {
    bx[b] = 4 + rndi(s, IS - 8);
    by[b] = 4 + rndi(s, IS - 8);
    br[b] = 4 + rndi(s, 6);
  }
  for (let j = 0; j < IS; j++)
    for (let i = 0; i < IS; i++) {
      let v = 0;
      for (let b = 0; b < nb; b++) {
        const d = isqrt(((i - bx[b]) * (i - bx[b]) + (j - by[b]) * (j - by[b])) * 256);
        const w = 255 - tdiv(d * 255, br[b] * 16) + (hsh(i, j, salt + 2 + b) >> 3);
        if (w > v) v = w;
      }
      s.BL[k * IA + j * IS + i] = c255(v);
    }
  for (let j = 0; j < IS; j++) {
    const ph = (j + (salt & 7)) % 9;
    s.RB[k * IS + j] = (ph === 0 ? 60 : ph === 1 ? -40 : 0) + (vn(j * 32, 6, salt + 3) >> 2);
  }
  caption(s, k);
}

// a caption in ballpoint on the deep border, a few words of joined loops; each LED keeps the step
// of the pen that reaches it, so the words write themselves out
function caption(s, k) {
  const C = s.CP, b0 = k * CA;
  for (let n = 0; n < CA; n++) C[b0 + n] = 0;
  s.WP[k] = 0;
  s.CH[k] = 0;
  if (rndi(s, 5) >= 3) return;
  s.CH[k] = 1;
  const nw = 1 + rndi(s, 3), base = 9 + rndi(s, 2);
  let x = (5 + rndi(s, 8)) << 8, step = 1, py = base;
  for (let w = 0; w < nw; w++) {
    const nl = 2 + rndi(s, 4);
    for (let l = 0; l < nl; l++) {
      const h = 2 + rndi(s, 3) + (rndi(s, 4) === 0 ? 2 : 0), wd = 3 + rndi(s, 2), lp = rndi(s, 2);
      if ((x >> 8) + wd + 4 >= PW) break;
      for (let t = 0; t < 16; t++) {
        const xq = x + wd * t * 16 - lp * ((SIN[(t * 256) & 4095] * 384) >> 14);
        const y = base - ((h * SIN[t * 128]) >> 14), px = xq >> 8;
        if (px >= 0 && px < PW) {
          if (y >= 0 && y < CB && C[b0 + y * PW + px] === 0) C[b0 + y * PW + px] = step;
          const my = (y + py) >> 1;
          if ((y - py > 1 || py - y > 1) && my >= 0 && my < CB && C[b0 + my * PW + px] === 0) C[b0 + my * PW + px] = step;
        }
        py = y;
        if (step < 255) step++;
      }
      x += wd << 8;
    }
    x += (3 + rndi(s, 3)) << 8;
  }
}

function freeSlot(s) {
  for (let k = 0; k < NP; k++) if (s.ST[k] === 0) return k;
  // none free: the one on its way out goes now, or else the one at the bottom
  for (let k = 0; k < NP; k++)
    if (s.ST[k] === 3) {
      drop(s, k);
      return k;
    }
  const k = s.PK[0];
  drop(s, k);
  return k;
}
function drop(s, k) {
  s.gen++;
  s.ST[k] = 0;
  let w = 0;
  for (let n = 0; n < s.pn; n++) if (s.PK[n] !== k) s.PK[w++] = s.PK[n];
  s.pn = w;
}
function kept(s) {
  let c = 0;
  for (let n = 0; n < s.pn; n++) if (s.ST[s.PK[n]] !== 3) c++;
  return c;
}
// where a new print lies: somewhere along the pile, away from the one on top
function place(s, k) {
  const t1 = s.pn > 0 ? s.Y1[s.PK[s.pn - 1]] >> 8 : -100, t2 = s.pn > 1 ? s.Y1[s.PK[s.pn - 2]] >> 8 : -100;
  let y = 64, best = -1;
  for (let t = 0; t < 6; t++) {
    const c = 32 + rndi(s, 65), d1 = c - t1 < 0 ? t1 - c : c - t1, d2 = c - t2 < 0 ? t2 - c : c - t2;
    const d = d1 < d2 ? d1 : d2;
    if (d > best) {
      best = d;
      y = c;
    }
  }
  s.X1[k] = (24 + rndi(s, 17)) << 8;
  s.Y1[k] = y << 8;
  s.A1[k] = rndi(s, 301) - 150;
}

function shoot(s) {
  const k = freeSlot(s);
  expose(s, k);
  place(s, k);
  s.ST[k] = 1;
  s.AG[k] = 0;
  s.DV[k] = 0;
  s.X0[k] = 32 << 8;
  s.Y0[k] = -(PH >> 1) << 8;
  s.A0[k] = 0;
  s.PK[s.pn++] = k;
  s.fl = 255;
  s.gen++;
}
function putBack(s) {
  const k = freeSlot(s);
  expose(s, k);
  place(s, k);
  s.ST[k] = 4;
  s.AG[k] = 0;
  s.DV[k] = (FIN + 600) << 8;
  s.WP[k] = 255;
  s.X0[k] = s.X1[k] + ((rndi(s, 33) - 16) << 8);
  s.Y0[k] = (H + 46) << 8;
  s.A0[k] = s.A1[k] + rndi(s, 161) - 80;
  for (let n = s.pn; n > 0; n--) s.PK[n] = s.PK[n - 1];
  s.PK[0] = k;
  s.pn++;
  s.gen++;
}
function takeAway(s) {
  for (let n = 0; n < s.pn; n++) {
    const k = s.PK[n];
    if (s.ST[k] === 2 || s.ST[k] === 4) {
      s.X0[k] = s.X1[k];
      s.Y0[k] = s.Y1[k];
      s.A0[k] = s.A1[k];
      s.X1[k] = s.X0[k] + ((rndi(s, 41) - 20) << 8);
      s.Y1[k] = (H + 48) << 8;
      s.A1[k] = s.A0[k] + rndi(s, 121) - 60;
      s.ST[k] = 3;
      s.AG[k] = 0;
      s.gen++;
      return;
    }
  }
}

function interval(s) {
  const b = at3(SHA, s.k4);
  return b - (b >> 3) + rndi(s, (b >> 2) + 1);
}

function tick(s) {
  s.tk++;
  s.fl = (s.fl * 216) >> 8;
  const maxP = 1 + ((s.k2 + 128) >> 8);
  const rate = at3(RTA, s.k3);
  if (--s.nt <= 0) {
    shoot(s);
    s.nt = interval(s);
  }
  let moving = 0;
  for (let k = 0; k < NP; k++) if (s.ST[k] === 1 || s.ST[k] === 4) moving = 1;
  const kp = kept(s);
  if (kp > maxP && s.tk - s.lt > 14) {
    takeAway(s);
    s.lt = s.tk;
  } else if (kp < maxP && !moving && s.tk - s.lt > 30) {
    putBack(s);
    s.lt = s.tk;
  }
  for (let k = 0; k < NP; k++) {
    const st = s.ST[k];
    if (st === 0) continue;
    s.AG[k]++;
    if (s.DV[k] < (FIN + 600) << 8) s.DV[k] += rate;
    if (s.CH[k] && s.WP[k] < 255 && st <= 2 && s.AG[k] >= T0) s.WP[k]++;
    if ((st === 1 && s.AG[k] >= EJ + LD) || (st === 4 && s.AG[k] >= BK)) {
      s.ST[k] = 2;
      s.gen++;
    }
    else if (st === 3 && s.AG[k] >= LV) drop(s, k);
  }
}

// where a print is and how it is turned, this tick
function pose(s, k, P) {
  const st = s.ST[k], ag = s.AG[k];
  if (st === 2) {
    P[0] = s.X1[k];
    P[1] = s.Y1[k];
    P[2] = s.A1[k];
    return;
  }
  let f, x0 = s.X0[k], y0 = s.Y0[k], a0 = s.A0[k];
  if (st === 1) {
    if (ag < EJ) {
      P[0] = x0;
      P[1] = y0 + tdiv(PH * 256 * ag, EJ);
      P[2] = 0;
      return;
    }
    y0 += PH * 256;
    f = ss(ag - EJ, 0, LD);
  } else if (st === 4) {
    const t = 256 - tdiv(ag * 256, BK);
    f = 256 - ((t * t) >> 8);
  } else {
    const t = tdiv(ag * 256, LV);
    f = (t * t) >> 8;
  }
  P[0] = x0 + (((s.X1[k] - x0) * f) >> 8);
  P[1] = y0 + (((s.Y1[k] - y0) * f) >> 8);
  P[2] = a0 + (((s.A1[k] - a0) * f) >> 8);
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
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.salt = rndi(s, 65536);
    cloth(s);
    // the pile as it lies when the panel opens, and the newest still coming up
    const maxP = 1 + ((s.k2 + 128) >> 8), iv = interval(s), age = (iv * 2) / 5 | 0, rate = at3(RTA, s.k3);
    for (let n = 0; n < maxP; n++) {
      const k = n, dv = (age + (maxP - 1 - n) * iv) * rate;
      expose(s, k);
      place(s, k);
      s.ST[k] = 2;
      s.AG[k] = 0;
      s.DV[k] = dv < (FIN + 600) << 8 ? dv : (FIN + 600) << 8;
      s.WP[k] = 255;
      s.PK[s.pn++] = k;
    }
    const top = maxP - 1, wp = age - T0;
    s.AG[top] = age;
    s.WP[top] = wp < 0 ? 0 : wp > 255 ? 255 : wp;
    if (age < EJ + LD) {
      // still on its way down from the camera
      s.ST[top] = 1;
      s.X0[top] = 32 << 8;
      s.Y0[top] = -(PH >> 1) << 8;
      s.A0[top] = 0;
    }
    s.nt = iv - age;
    s.tk = 100;
    s.init = 1;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a print's levels this frame: the picture's dyes as far as they have come, through what is
// left of the opacifier
function levels(s, k) {
  let d = s.DV[k] >> 8;
  if (d > FIN) d = FIN;
  d &= ~7;
  const e = s.k1, c = s.k3, key = (d * 1024 + e + 256) * 1024 + c + 256;
  if (key === s.LKY[k]) return;
  s.LKY[k] = key;
  const clr = ss(d, 30, 760), p0 = ss(d, 40, 560), p1 = ss(d, 100, 800), p2 = ss(d, 220, FIN);
  let con = at3(CNA, e);
  con = (con * (256 + (c >> 3))) >> 8;
  const fl = at3(FLA, e);
  const cr = at3(CRA, e) + (c < 0 ? (c * 14) >> 8 : (c * 22) >> 8);
  const cg = at3(CGA, e) + (c < 0 ? 0 : (c * 8) >> 8);
  const cb = at3(CBA, e) + (c < 0 ? -((c * 34) >> 8) : -((c * 30) >> 8));
  const T = s.LT, cs = [cr, cg, cb], pp = [p0, p1, p2];
  for (let ch = 0; ch < 3; ch++) {
    const o = OPA[ch], p = pp[ch], ct = cs[ch], tb = k * 768 + ch * 256;
    for (let v = 0; v < 256; v++) {
      let g = 128 + (((v - 128) * con) >> 8) + ct;
      g = c255(g);
      g = fl + ((g * (256 - fl)) >> 8);
      const dv = 255 - (((255 - g) * p) >> 8);
      T[tb + v] = o + (((dv - o) * clr) >> 8);
    }
  }
}

// lays prints lo to hi - 1 of the pile from the top down into the frame: each LED keeps how much of
// what lies under it still shows, so the parts of a print that others cover are never worked out
function lay(s, lo, hi) {
  const F = s.FB, RM = s.RM;
  F.fill(0);
  RM.fill(255);
  const P = [0, 0, 0];
  const e = s.k1;
  const fw = e < 0 ? FWA[0].map((v, i) => v + tdiv((FWA[1][i] - v) * (e + 256), 256)) : FWA[1].map((v, i) => v + tdiv((FWA[2][i] - v) * e, 256));
  const thU0 = at3(USA, e), thB0 = at3(BLA, e), rba = at3(RBA, e), vga0 = at3(VGA, e);
  for (let n = hi - 1; n >= lo; n--) {
    const k = s.PK[n];
    pose(s, k, P);
    levels(s, k);
    const cxq = P[0], cyq = P[1], a = P[2] & 4095;
    const si = SIN[a] >> 2, co = SIN[(a + 1024) & 4095] >> 2;
    const asi = si < 0 ? -si : si, aco = co < 0 ? -co : co;
    const hx = ((28 * aco + 34 * asi) >> 12) + 3, hy = ((28 * asi + 34 * aco) >> 12) + 4;
    const cx = cxq >> 8, cy = cyq >> 8;
    const x0 = cx - hx < 0 ? 0 : cx - hx, x1 = cx + hx > W - 1 ? W - 1 : cx + hx;
    const y0 = cy - hy < 0 ? 0 : cy - hy, y1 = cy + hy > H - 1 ? H - 1 : cy + hy;
    if (y0 > y1 || x0 > x1) continue;
    const sdu = (256 * co + 512 * si) >> 12, sdv = (512 * co - 256 * si) >> 12;
    const lk = s.LK[k];
    const tu = (thU0 * lk) >> 8, thU = tu > 200 ? 200 : tu, thB = 256 - (((256 - thB0) * lk) >> 8);
    const rim = ss(s.DV[k] >> 8, 0, 400), vga = (vga0 * rim) >> 8, rbk = (rba * rim) >> 8, sat = 40 + ((ss(s.DV[k] >> 8, 100, 1100) * 216) >> 8);
    const LT = s.LT, IM = s.IM, US = s.US, BL = s.BL, RB = s.RB, CP = s.CP;
    const ch = s.CH[k], wp = s.WP[k], cb = k * CA;
    const lb = k * 768, ib = k * IA, sx = 256 * co, sy = -256 * si;
    for (let y = y0; y <= y1; y++) {
      const dyq = y * 256 + 128 - cyq, dx0 = x0 * 256 + 128 - cxq;
      let U = dx0 * co + dyq * si, V = dyq * co - dx0 * si;
      for (let x = x0; x <= x1; x++, U += sx, V += sy) {
        const p = y * W + x;
        let rm = RM[p];
        if (rm === 0) continue;
        const uq = (U >> 12) + PW * 128, vq = (V >> 12) + PH * 128;
        let du = uq < PW * 256 - uq ? uq : PW * 256 - uq;
        const dvv = vq < PH * 256 - vq ? vq : PH * 256 - vq;
        if (dvv < du) du = dvv;
        const o = p * 3;
        if (du > -128) {
          const cov = du >= 128 ? 256 : du + 128;
          let lu = uq >> 8, lv = vq >> 8;
          lu = lu < 0 ? 0 : lu >= PW ? PW - 1 : lu;
          lv = lv < 0 ? 0 : lv >= PH ? PH - 1 : lv;
          const i = lu - IX, j = lv - IY;
          let r, g, b;
          if (i >= 0 && i < IS && j >= 0 && j < IS) {
            const q = ib + j * IS + i, u = US[q];
            if (u < thU) {
              if (u + 5 >= thU) {
                r = FRONT[0];
                g = FRONT[1];
                b = FRONT[2];
              } else {
                r = RAW[0];
                g = RAW[1];
                b = RAW[2];
              }
            } else {
              const q3 = q * 3;
              r = LT[lb + IM[q3]];
              g = LT[lb + 256 + IM[q3 + 1]];
              b = LT[lb + 512 + IM[q3 + 2]];
              if (sat < 256) {
                // the dyes come in as a grey ghost first and take their colour as they finish
                const Y = (r * 77 + g * 150 + b * 29) >> 8;
                r = Y + (((r - Y) * sat) >> 8);
                g = Y + (((g - Y) * sat) >> 8);
                b = Y + (((b - Y) * sat) >> 8);
              }
              if (rbk > 0) {
                const rb = (RB[k * IS + j] * rbk) >> 8;
                r += rb;
                g += rb;
                b += rb;
              }
              const bl = BL[q];
              if (bl > thB) {
                const t = (bl - thB) * 6;
                const m = ((t > 256 ? 256 : t) * rim) >> 8;
                r += ((250 - r) * m) >> 8;
                g += ((206 - g) * m) >> 8;
                b += ((150 - b) * m) >> 8;
                if (t < 90) {
                  const dk = ((90 - t) * rim) >> 8;
                  r -= (r * dk) >> 8;
                  g -= (g * dk * 2) >> 9;
                  b -= (b * dk * 3) >> 9;
                }
              }
              if (u < thU + 6 && thU > 0) {
                r = (r * 150) >> 8;
                g = (g * 110) >> 8;
                b = (b * 96) >> 8;
              }
              if (vga > 0 && VG[j * IS + i] > 0) {
                const v = (VG[j * IS + i] * vga) >> 8;
                r -= (r * v) >> 8;
                g -= (g * v) >> 8;
                b -= (b * v) >> 8;
              }
              r = c255(r);
              g = c255(g);
              b = c255(b);
            }
          } else {
            r = fw[0];
            g = fw[1];
            b = fw[2];
            if (j >= IS && ch) {
              const c = CP[cb + (j - IS) * PW + lu];
              if (c !== 0 && c <= wp) {
                r = INK[0];
                g = INK[1];
                b = INK[2];
              }
            }
          }
          const w = cov === 256 ? rm : (cov * rm) >> 8;
          F[o] += (r * w) >> 8;
          F[o + 1] += (g * w) >> 8;
          F[o + 2] += (b * w) >> 8;
          rm = cov === 256 ? 0 : (rm * (256 - cov)) >> 8;
        }
        if (du < 128 && rm > 0) {
          // the shadow it throws to the lower right, on whatever lies under it
          const su = uq - sdu, sv = vq - sdv;
          let ds = su < PW * 256 - su ? su : PW * 256 - su;
          const dsv = sv < PH * 256 - sv ? sv : PH * 256 - sv;
          if (dsv < ds) ds = dsv;
          if (ds > -300) rm -= (rm * (((ds > 300 ? 600 : ds + 300) * 120) / 600 | 0)) >> 8;
        }
        RM[p] = rm;
      }
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let p = 0; p < N; p++) display.setPixel(p & 63, p >> 6, 0, 0, 0);
    return;
  }
  const F = s.FB, RM = s.RM, BG = s.BG, UB = s.UB;
  // the prints at the bottom that have come up and lie still are laid once over the cloth, and
  // again only when the pile or the knobs that colour them change
  let m = 0;
  while (m < s.pn && s.ST[s.PK[m]] === 2 && s.DV[s.PK[m]] >> 8 >= FIN) m++;
  if (m !== s.cm || s.gen !== s.cgen || s.k1 !== s.ck1 || s.k3 !== s.ck3) {
    lay(s, 0, m);
    for (let p = 0; p < N; p++) {
      const o = p * 3, rm = RM[p];
      if (rm === 255) {
        UB[o] = BG[o];
        UB[o + 1] = BG[o + 1];
        UB[o + 2] = BG[o + 2];
      } else {
        UB[o] = F[o] + ((BG[o] * rm) >> 8);
        UB[o + 1] = F[o + 1] + ((BG[o + 1] * rm) >> 8);
        UB[o + 2] = F[o + 2] + ((BG[o + 2] * rm) >> 8);
      }
    }
    s.cm = m;
    s.cgen = s.gen;
    s.ck1 = s.k1;
    s.ck3 = s.k3;
  }
  lay(s, m, s.pn);
  const fl = s.fl >> 2;
  for (let p = 0; p < N; p++) {
    const o = p * 3, rm = RM[p];
    let r = F[o], g = F[o + 1], b = F[o + 2];
    if (rm === 255) {
      r = UB[o];
      g = UB[o + 1];
      b = UB[o + 2];
    } else if (rm > 0) {
      r += (UB[o] * rm) >> 8;
      g += (UB[o + 1] * rm) >> 8;
      b += (UB[o + 2] * rm) >> 8;
    }
    if (fl > 0) {
      r += ((255 - r) * fl) >> 8;
      g += ((255 - g) * fl) >> 8;
      b += ((250 - b) * fl) >> 8;
    }
    display.setPixel(p & 63, p >> 6, r, g, b);
  }
}
