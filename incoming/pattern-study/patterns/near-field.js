// ===== Patternflow pattern =====
// Title:   Near Field
// Family:  nearfield
// Idea:    Light through a plate of square holes, caught on a screen that leans away from it. A little way off the holes blur into nothing, and at one distance they stand there again, whole, with no lens. Short of it they come twice as close, or three times, or five, so that one leaning screen holds every one of those distances at once, and it moves away
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 755; the self images of a grating (Henry Fox Talbot, 1836, and Lord Rayleigh's sum for them, 1881, both from memory), for a grating that runs two ways, on a screen that is not square to the light
// Round:   755
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Hole=0..4, Swell=-1..1, Tint=0..1
// Buttons: K1 tap sends a ring out across the screen, and past it every light stands where the dark was
//
// Knob 1: how far the screen leans. Upright, it is all at one distance and the whole of it does one thing. Leaning, it runs through distance after distance, a band to each
// Knob 2: how wide the holes are. Pinholes throw long fans and leave deep dark, wide ones fill the screen with squares
// Knob 3: how fast the light spreads after the holes. At one end it does not, and every square is one size. At the other the far side of the screen has squares five times the near side's
// Knob 4: the light. Emerald and gold, sea blue and mint, violet and coral, ember, bone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, Q = 128, ROW = 34; // the table's steps over a quarter of the way to the next image, and its row, half a square and a bit
const FINE = [5, 8, 12, 17]; // how many overtones of the grating are kept. A square of a few LEDs can hold only a few
const WIDE = [3709, 5622, 8520, 12914, 19573]; // the hole as a share of the square, 65536 is all of it
const INK = [ // from the first glow to the light of an image
  0, 44, 30, 10, 140, 80, 255, 190, 60, 255, 250, 225,
  0, 20, 70, 0, 110, 190, 60, 240, 190, 245, 255, 210,
  10, 14, 90, 70, 40, 230, 255, 110, 90, 255, 240, 200,
  50, 10, 0, 190, 50, 0, 255, 170, 40, 255, 250, 220,
  30, 32, 40, 110, 120, 140, 215, 225, 235, 255, 255, 255,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (v) => { let r = 0; for (let b = 1 << 30; b; b >>>= 2) { if (v >= r + b) v -= r + b, r = (r >> 1) + b; else r >>= 1; } return r; };
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); };
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, sin: ints(1024), field: FINE.map(() => new Uint8Array((Q + 2) * ROW)), hole: ints(4).fill(-1), tint: ints(512), far: 0, ring: 0, cx: 0, cy: 0 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  s.ms = next(s, 1000000), s.far = (30000 - turn(s, 268)) & 65535; // an image is about to stand across the middle
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0;
  if (s.ring) { s.ring += d; if (s.ring > 2600) s.ring = 0, s.far = (s.far + 32768) & 65535; } // it has left the panel, and all of the screen is half a length on
  else if (input && input.btnPressed && input.btnPressed[0]) s.ring = 1, s.cx = next(s, 64), s.cy = 24 + next(s, 80);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let i = 0, e = 65536; i < 512; i++, e -= (e * (256 + i)) >> 16) {
    const q = Math.min(1023, (65536 - e) >> 6), j = q >> 8, g = q & 255;
    let c = 0;
    for (let z = 2; z >= 0; z--) {
      const one = (o) => (o < 0 ? 0 : (INK[l * 12 + o * 3 + z] * (256 - f) + INK[l * 12 + 12 + o * 3 + z] * f) >> 8);
      c = (c << 8) | ((one(j - 1) * (256 - g) + one(j) * g) >> 8);
    }
    s.tint[i] = c;
  }
}
function wave(s, m, hole) { // how high the light swings, for each distance and each place in a square, along one of the two ways
  const T = s.field[m], N = FINE[m], c = ints(N + 1), up = div(1048576, root(hole)); // however wide the hole, as much light gets through
  c[0] = hole >> 2;
  for (let n = 1; n <= N; n++) c[n] = (div(sine(s, (hole * n) >> 1) * 10430, n * 16384) * sine(s, 16384 - div(16384 * n, N + 1))) >> 14;
  for (let z = 0; z <= Q; z++) for (let x = 0; x <= 32; x++) {
    let a = c[0] << 2, b = 0;
    for (let n = 1; n <= N; n++) { const v = (c[n] * s.sin[(n * x * 16 + 256) & 1023]) >> 12, p = n * n * z * 2; a += (v * s.sin[(p + 256) & 1023]) >> 14, b -= (v * s.sin[p & 1023]) >> 14; }
    a >>= 2, b >>= 2;
    T[z * ROW + x] = Math.min(255, (root(a * a + b * b) * up) >> 20);
  }
}
export function draw(display, params) {
  const s = params.st;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const h = Math.min(3, s.k[1] >> 8), hole = WIDE[h] + (((WIDE[h + 1] - WIDE[h]) * (s.k[1] - h * 256)) >> 8);
  for (let m = 0; m < 4; m++) if (s.hole[m] !== hole) { const was = s.hole[m]; s.hole[m] = hole, wave(s, m, hole); if (was >= 0) break; } // one of the four a frame, while the knob turns
  // Which way the holes run, which way the screen leans, and how far off the middle of it is
  const a = turn(s, 28) + 4400, c = sine(s, a + 16384), n = sine(s, a), b = 3900 + ((sine(s, turn(s, 61)) * 5200) >> 14), wy = sine(s, b + 16384), wx = sine(s, b);
  const lean = 180 + ((s.k[0] * (s.k[0] < 0 ? 130 : 170)) >> 8), swell = (300 * (256 + s.k[2])) >> 8, far = turn(s, 268) + s.far, slide = turn(s, 100), bow = turn(s, 520);
  // A tap: a ring that leaves half a length behind it
  const t = s.ring, R = (t * 21) >> 8, wide = 36, over = Math.max(1, 2 * R * wide + 600);
  for (let y = 0, i = 0; y < H; y++) {
    const Y = 2 * y - 127;
    for (let x = 0; x < W; x++, i++) {
      const X = 2 * x - 63, w = (X * wx + Y * wy) >> 7, p = 4096 + ((w * swell) >> 12), r = div(30840 * 1024, p); // 256 is an LED, and 4096 is a square of 34 LEDs
      let z = far + ((w * lean) >> 8) + ((sine(s, bow + X * 230 + Y * 160) * 1900) >> 14);
      if (t) { const dx = x - s.cx, dy = y - s.cy, f = clip(div((R * R - dx * dx - dy * dy) * 256, over) + 128, 0, 256); z += (f * f * (768 - 2 * f)) >> 9; }
      let u = (((X * c + Y * n) >> 6) * (r >> 2) >> 9) + slide, v = ((Y * c - X * n) >> 6) * (r >> 2) >> 9;
      // The far half of the way to the next image is the near half over again, half a square across, and a quarter of it is enough to keep
      z &= 65535;
      if (z >= 32768) z -= 32768, u += 32768, v += 32768;
      if (z > 16384) z = 32768 - z, u += 32768, v += 32768;
      u &= 65535, v &= 65535;
      if (u > 32768) u = 65536 - u;
      if (v > 32768) v = 65536 - v;
      const m = clip(((p * 9) >> 5) - 355, 0, 767), one = s.field[m >> 8], two = s.field[(m >> 8) + 1], g = m & 255;
      const zi = (z >> 7) * ROW, zf = z & 127, ui = zi + (u >> 10), uf = (u & 1023) >> 3, vi = zi + (v >> 10), vf = (v & 1023) >> 3;
      const get = (T, i, f) => { const p = T[i] * (128 - f) + T[i + 1] * f, q = T[i + ROW] * (128 - f) + T[i + ROW + 1] * f; return (p * (128 - zf) + q * zf) >> 14; };
      const A = get(one, ui, uf) * get(one, vi, vf), B = get(two, ui, uf) * get(two, vi, vf);
      const q = s.tint[Math.min(511, (A + (((B - A) >> 4) * g >> 4)) >> 5)];
      display.setPixel(x, y, q & 255, (q >> 8) & 255, q >> 16);
    }
  }
}
