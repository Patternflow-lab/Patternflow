// ===== Patternflow pattern =====
// Title:   All of It White
// Family:  combedcream
// Idea:    Every bit of it is the same white cream, and the colours all belong to the lamps standing round it, so whatever side of a ridge faces a lamp takes that lamp's colour, and a comb that only turns the cream a little is enough to repaint it. When the plain light comes on the colours are gone, and nothing was ever painted.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 672
// Round:   672
// ===============================
// @matrix 64x128
// @knobs Wrist=-1..1, Teeth=0..5, Linger=-1..1, Lamps=-1..1
//
// Knob 1: Wrist. How the hand turns as it combs: straight pulls at -1, long bends at 0, whole turns that leave rings at 1.
// Knob 2: Teeth. How many teeth the comb has, from a bare blade that leaves one fat fold to five that leave six ridges.
// Knob 3: Linger. How long a stroke stands before the cream sinks level again: a few seconds at -1, for good at 1.
// Knob 4: Lamps. Where the lamps stand: all in one place at -1, where their colours add up to white, spread right round at 0, and down low at 1, where only what faces them is lit.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const HW = 13 * 256; // half the comb, 256ths of an LED
const LAMPS = 4;
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
function isqrt(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sin = (a) => SIN[(a >> 6) & 1023], cos = (a) => SIN[((a >> 6) + 256) & 1023]; // 65536 to the turn
const INV = new Int32Array(4096); // one over the length of a face's normal, Q12, by its slope in 16ths each way
for (let j = 0; j < 64; j++)
  for (let i = 0; i < 64; i++) INV[j * 64 + i] = tdiv(1048576, isqrt((256 + (i - 32) * (i - 32) + (j - 32) * (j - 32)) * 256));
const SPEC = new Int32Array(257); // how wet it looks
for (let i = 0; i <= 256; i++) {
  let v = i;
  for (let k = 0; k < 4; k++) v = (v * v) >> 8; // to the 16th
  SPEC[i] = v;
}
const DOME = new Int32Array(65); // a ridge from its top to the cut beside it, 1024 to -1024
for (let i = 0; i <= 64; i++) DOME[i] = 1024 - tdiv(i * (i * 3 + 64) * 2048, 64 * 256);
const TONE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = i < 176 ? i : 255 - tdiv(80 * 80, i - 176 + 80);
const GELS = [ // a lamp and the one across from it: the two together are white
  [255, 84, 56, 0, 171, 199],
  [255, 150, 0, 0, 105, 255],
  [255, 0, 150, 0, 255, 105],
  [140, 0, 255, 115, 255, 0],
  [255, 40, 90, 0, 215, 165],
  [255, 200, 0, 0, 55, 255],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
// the comb for one stroke: how high it leaves the cream, every quarter LED across it, 1024 to the LED
function cutComb(s) {
  const n = s.k2 + 1, C = s.comb, amp = tdiv(26 * 1024 * 19, n * 100);
  for (let i = 0; i <= 104; i++) {
    const t = i * n, r = Math.min(tdiv(t, 104), n - 1), d = iabs((t - r * 104) * 2 - 104); // 0 on a ridge's top, 104 in the cut
    C[i] = (DOME[(d * 64 / 104) | 0] * amp) >> 10;
  }
}
// which way the hand is turning, 65536ths of a turn to the half LED
function bend(s, i) {
  const m = 348; // as tight as the comb will go: 15 LEDs to its middle
  const wave = (m * sin(i * s.wl + s.ph)) >> 14, a = iabs(s.k1);
  return s.k1 < 0 ? (wave * (256 - a)) >> 8 : (wave * (256 - a) + s.dir * m * a) >> 8;
}
function newStroke(s) {
  // it goes where the cream has stood longest
  let best = 0, old = 1 << 30;
  const o = rnd(s, 32);
  for (let k = 0; k < 32; k++) {
    const c = (k + o) & 31;
    if (s.age[c] < old) (old = s.age[c]), (best = c);
  }
  s.n++;
  s.dir = rnd(s, 2) ? 1 : -1;
  s.wl = 65536 / 256 + rnd(s, 200) | 0;
  s.ph = rnd(s, 65536);
  let X = ((best & 3) * 16 + 4 + rnd(s, 8)) << 12, Y = ((best >> 2) * 16 + 4 + rnd(s, 8)) << 12, a = (s.a + 12000 + rnd(s, 20000)) & 65535;
  s.a = a;
  if (s.k1 > 128) {
    // a turn goes round that spot
    X = (X + 15 * sin(a) * s.dir * -0) | 0;
  }
  let i = 0;
  const far = s.k1 > 128 ? 40 : 260;
  while (i > -far && X > -(16 << 12) && X < (80 << 12) && Y > -(16 << 12) && Y < (144 << 12)) {
    X -= cos(a) >> 3;
    Y -= sin(a) >> 3;
    a -= bend(s, --i);
  }
  s.X = X;
  s.Y = Y;
  s.h = a;
  s.i = i;
  s.go = 0;
  s.end = s.k1 > 128 ? i + 220 + rnd(s, 60) : i + 300 + rnd(s, 200);
  cutComb(s);
}
function stamp(s) {
  const c = cos(s.h), n = sin(s.h), X = s.X >> 4, Y = s.Y >> 4, Z = s.Z, C = s.comb;
  const rx = ((iabs(n) * (HW + 1024)) >> 14) + ((iabs(c) * 1500) >> 14) + 256, ry = ((iabs(c) * (HW + 1024)) >> 14) + ((iabs(n) * 1500) >> 14) + 256;
  const bow = Math.min(s.go * 24, 3000);
  const y0 = clip((Y - ry) >> 8, 0, H), y1 = clip((Y + ry) >> 8, 0, H), x0 = clip((X - rx) >> 8, 0, W), x1 = clip((X + rx) >> 8, 0, W);
  for (let y = y0; y < y1; y++)
    for (let x = x0, p = y * W + x0; x < x1; x++, p++) {
      const dx = x * 256 - X, dy = y * 256 - Y, f = (dx * c + dy * n) >> 14, u = (dy * c - dx * n) >> 14;
      if (f < -320 || f > 1400) continue;
      const e = iabs(u) - HW;
      if (e < 0) {
        if (f < 128) Z[p] = C[(u + HW) >> 6];
        else {
          const h = (bow * (1400 - f)) >> 11;
          if (h > Z[p]) Z[p] = h;
        }
      } else if (e < 1024 && f < 128) {
        const h = C[0] + e * 5;
        if (h < Z[p]) Z[p] = h;
      }
    }
  s.go++;
}
function stroke(s) {
  stamp(s);
  const cx = s.X >> 16, cy = s.Y >> 16;
  if (cx >= 0 && cx < 4 && cy >= 0 && cy < 8) s.age[cy * 4 + cx] = s.n;
  s.h = (s.h + bend(s, s.i++)) & 65535;
  s.X += cos(s.h) >> 3;
  s.Y += sin(s.h) >> 3;
  if (s.i >= s.end || (s.i > 0 && (s.X < -(16 << 12) || s.X > (80 << 12) || s.Y < -(16 << 12) || s.Y > (144 << 12)))) {
    s.wait = 16 + rnd(s, 40);
    newStroke(s);
    return true;
  }
  return false;
}
function sink(s, first, step) {
  const b = s.k3 >= 0 ? 420 - ((s.k3 * 420) >> 8) : 420 + ((s.k3 * s.k3 * 5000) >> 16), a = b >> 1;
  const Z = s.Z;
  for (let y = first; y < H; y += step)
    for (let x = 0, p = y * W; x < W; x++, p++) {
      const z = Z[p], m = (Z[x ? p - 1 : p] + Z[x < W - 1 ? p + 1 : p] + Z[y ? p - W : p] + Z[y < H - 1 ? p + W : p]) >> 2;
      Z[p] = z + (((m - z) * a * 4 - z * b + 32768) >> 16);
    }
}
function tick(s) {
  s.t = (s.t + 1) >>> 0;
  if (s.wait > 0) s.wait--;
  else {
    let k = 3;
    while (k-- && !stroke(s));
  }
  if (s.k3 < 256) sink(s, s.t & 15, 16);
}
function newState() {
  return { rs: 1, t: 0, acc: 0, init: false, k1: 0, k2: 2, k3: 0, k4: 0, n: 0, a: 0, dir: 1, wl: 0, ph: 0, X: 0, Y: 0, h: 0, i: 0, go: 0, end: 0, wait: 0, Z: new Int16Array(N), age: new Int32Array(32), comb: new Int32Array(105), lut: new Uint32Array(4096) };
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.k1 = kn(kv[0]);
  s.k2 = clip(Math.floor(kv[1] + 0.5), 0, 5);
  s.k3 = kn(kv[2]);
  s.k4 = kn(kv[3]);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.a = rnd(s, 65536);
    newStroke(s);
    for (let k = 0; k < 16; k++) {
      while (!stroke(s));
      for (let j = 0; j < 9 && s.k3 < 256; j++) sink(s, 0, 1);
    }
    s.wait = 0;
    while (s.go < 90) stroke(s);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}
export function draw(display, params) {
  const s = params.st, Z = s.Z, T = s.lut;
  const el = s.k4 > 0 ? 3600 - ((s.k4 * 2400) >> 8) : 3600, lz = sin(el) >> 4, ch = cos(el), spread = s.k4 < 0 ? 256 + s.k4 : 256;
  const kh = tdiv(262144, isqrt((2048 + 2 * lz) * 1024)); // 1 / |lamp + eye|, Q8
  T.fill(0);
  const col = [], gx = [], gy = [];
  const wa = 170 + ((110 * sin(s.t * 23 + 9000)) >> 14), wb = 330 - wa;
  for (let l = 0; l < LAMPS; l++) {
    const g = GELS[(l & 1) ? 1 : 4], o = l & 2 ? 3 : 0, w = l & 1 ? wb : wa;
    col.push([(g[o] * w) >> 7, (g[o + 1] * w) >> 7, (g[o + 2] * w) >> 7]);
    const az = s.t * 14 + (((l - 1) * 16384 * spread) >> 8), lx = (cos(az) * ch) >> 18, ly = (sin(az) * ch) >> 18;
    gx.push(lx >> 1);
    gy.push(ly >> 1);
    for (let j = 0, q = 0; j < 64; j++) {
      let a = 32 * lx - (j - 32) * ly + 16 * lz;
      for (let i = 0; i < 64; i++, q++, a -= lx) {
        if (a <= 0) continue;
        const v = INV[q], d = (a * v) >> 18, h = Math.min((((a + 16384) * v) >> 18) * kh >> 8, 256);
        T[q] |= Math.min(((d * 210) >> 8) + (SPEC[h] >> 1), 255) << (l * 8);
      }
    }
  }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const i = clip(((Z[x < W - 1 ? p + 1 : p] - Z[x ? p - 1 : p]) >> 7) + 32, 0, 63), j = clip(((Z[y < H - 1 ? p + W : p] - Z[y ? p - W : p]) >> 7) + 32, 0, 63);
      const v = T[j * 64 + i], k = clip(200 + (Z[p] >> 4), 60, 300);
      let r = 1500, g = 1500, b = 2500;
      for (let l = 0; l < LAMPS; l++) {
        const e = (((v >>> (l * 8)) & 255) * (32768 + (x - 32) * gx[l] + (y - 64) * gy[l])) >> 15;
        r += col[l][0] * e;
        g += col[l][1] * e;
        b += col[l][2] * e;
      }
      display.setPixel(x, y, TONE[Math.min((r * k) >> 16, 1023)], TONE[Math.min((g * k) >> 16, 1023)], TONE[Math.min((b * k) >> 16, 1023)]);
    }
}
