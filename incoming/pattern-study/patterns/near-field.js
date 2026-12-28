// ===== Patternflow pattern =====
// Title:   Near Field
// Family:  nearfield
// Idea:    Light through a plate of slits, caught on a screen that leans into it and never stops turning. A little way off the slits spread into fans and cross, and at one distance they stand there again, thin and white, with no lens and black between them. Short of it they come twice as close, or three times, or five, and a leaning screen holds every one of those distances at once
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 755; the self images of a grating (Henry Fox Talbot, 1836, and Lord Rayleigh's sum for them, 1881, both from memory), for a grating that can run two ways, on a screen that is not square to the light
// Round:   755
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Hole=0..4, Cross=0..1, Tint=0..1
// Buttons: K1 tap sends a ring out across the screen, and past it every light stands where the dark was
//
// Knob 1: how far the screen leans. Upright, it is all at one distance and the whole of it does one thing. Leaning, it runs through distance after distance, a band to each
// Knob 2: how wide the slits are. Narrow ones throw many fine fans, wide ones a few broad ones, and the gold runs along in a ribbon
// Knob 3: how far the slits are cut up into holes. At one end they are nearly whole and throw one fan of lines, at the other a second fan crosses the first, and the lines break into points
// Knob 4: the light. Teal and gold, violet and coral, plum and gold, blue and mint, bone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, Q = 128, ROW = 34; // the table's steps over a quarter of the way to the next image, its row, half a square and a bit
const FINE = [5, 8, 12, 17]; // how many overtones of the grating are kept. A square of a few LEDs can hold only a few
const WIDE = [3300, 4600, 6400, 9200, 13500]; // the hole as a share of the square, 65536 is all of it
const INK = [ // from the first glow to the light of an image
  0, 52, 80, 0, 164, 180, 255, 178, 88, 255, 246, 225,
  10, 14, 90, 70, 40, 230, 255, 110, 90, 255, 240, 200,
  44, 0, 40, 160, 0, 80, 255, 130, 40, 255, 245, 205,
  0, 26, 80, 0, 110, 210, 70, 235, 225, 245, 255, 240,
  30, 32, 40, 110, 120, 140, 215, 225, 235, 255, 255, 255,
];
const LOW = [-256, 0, 0, 0], HIGH = [256, 1024, 256, 256];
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
  s.ms = next(s, 1000000);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0;
  if (s.ring) { s.ring += d; if (s.ring > 2300) s.ring = 0, s.far = (s.far + 32768) & 65535; } // it has left the panel, and all of the screen is half a length on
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
    T[z * ROW + x] = Math.min(255, (((root(a * a + b * b) * up) >> 20) * (256 - ((z * 3) >> 2))) >> 8); // brightest where an image stands, and deeper blue the further it is from one
  }
}
export function draw(display, params) {
  const s = params.st;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const h = Math.min(3, s.k[1] >> 8), hole = WIDE[h] + (((WIDE[h + 1] - WIDE[h]) * (s.k[1] - h * 256)) >> 8);
  for (let m = 0; m < 4; m++) if (s.hole[m] !== hole) { const was = s.hole[m]; s.hole[m] = hole, wave(s, m, hole); if (was >= 0) break; } // one of the four a frame, while the knob turns
  // Which way the screen leans, and the slits, which turn with it and stay askew of the lean. Square across it they would throw no fans, and straight along it the dark closes to an eye
  const b = turn(s, 280) + ((sine(s, turn(s, 940)) * 1300) >> 14), a = 10200 + ((sine(s, turn(s, 610)) * 1500) >> 14) - b, c = sine(s, a + 16384), n = sine(s, a), wy = sine(s, b + 16384), wx = sine(s, b);
  const lean = 136 + ((s.k[0] * (s.k[0] < 0 ? 90 : 130)) >> 8), swell = 270, whole = 240 - ((s.k[2] * 140) >> 8), far = s.far + ((sine(s, turn(s, 760)) * 4200) >> 14), slide = turn(s, 300), bow = turn(s, 520);
  // A tap: a ring that leaves half a length behind it
  const t = s.ring, R = (t * 22) >> 8, side = 36 * R + 300, per = div(8388608, side); // the ring's middle, and how far to either side of it, in squares of an LED
  const mix = 256 - whole, here = (x, Y) => { // where in its square a place is, along the two ways, how far the light has come there, and which of the tables suits
    const X = 2 * x - 63, w = (X * wx + Y * wy) >> 7, p = 4096 + ((w * swell) >> 12), r = div(26843136, p) >> 2; // a square is 40 LEDs where p is 4096
    return [((((X * c + Y * n) >> 6) * r) >> 9) + slide, (((Y * c - X * n) >> 6) * r) >> 9, far + ((w * lean) >> 8) + ((sine(s, bow + X * 230 + Y * 160) * 2600) >> 14), ((p * 85) >> 8) - 355];
  };
  for (let y = 0; y < H; y++) {
    const Y = 2 * y - 127, dy = y - s.cy;
    let to = here(0, Y);
    for (let e = 8; e <= W; e += 8) { // worked out every eight LEDs, and a straight line from one to the next
      let [u, v, d, m] = to;
      to = here(e, Y);
      const us = (to[0] - u) >> 3, vs = (to[1] - v) >> 3, ds = (to[2] - d) >> 3, ms = (to[3] - m) >> 3;
      for (let x = e - 8; x < e; x++, u += us, v += vs, d += ds, m += ms) {
        let z = d, dim = 256;
        if (t) { const dx = x - s.cx, f = ((clip(R * R - dx * dx - dy * dy, -side, side) * per + 32768) >> 16) + 128; z += (f * f * (768 - 2 * f)) >> 9, dim -= (f * (256 - f) * 5) >> 9; }
        // The far half of the way to the next image is the near half over again, half a square across, and a quarter of it is enough to keep
        const back = -((z >> 14) & 1), half = ((z >> 15) ^ back) << 15;
        z = ((z & 16383) ^ back) - back + (back & 16384);
        const U = Math.abs(((u ^ half) << 16) >> 16), V = Math.abs(((v ^ half) << 16) >> 16), zf = z & 127, at = (z >> 7) * ROW;
        const o = clip(m, 0, 767), T = s.field[o >> 8], S = s.field[(o >> 8) + 1], g = clip((o & 255) * 4 - 384, 0, 256); // most of the way from one table to the next is all the one or all the other
        const get = (T, a) => { const i = at + (a >> 10), f = (a & 1023) >> 3, p = (T[i] << 7) + (T[i + 1] - T[i]) * f, q = (T[i + ROW] << 7) + (T[i + ROW + 1] - T[i + ROW]) * f; return ((p << 7) + (q - p) * zf) >> 14; };
        let i = g < 256 ? get(T, U) : 0, j = g < 256 ? get(T, V) : 0;
        if (g) i = (i * (256 - g) + get(S, U) * g) >> 8, j = (j * (256 - g) + get(S, V) * g) >> 8;
        const l = (i * (j * mix + (whole << 6))) >> 8, q = s.tint[Math.min(511, (l * dim) >> 13)]; // along a slit the light goes through as it came
        display.setPixel(x, y, q & 255, (q >> 8) & 255, q >> 16);
      }
    }
  }
}
