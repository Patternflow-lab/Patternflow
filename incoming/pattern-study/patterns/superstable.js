// ===== Patternflow pattern =====
// Title:   Superstable
// Family:  lyapunov
// Idea:    Every LED keeps one number between nothing and everything and moves it four times a beat by the same rule, more brings more until there is too much and then it falls. How strongly it grows is read off three settings that change across the panel, taken in turn. Some LEDs settle into a round they repeat for ever and some never do, and the light is how firmly each one has settled: the bright lines are where a push dies out at once, and the dark is where nothing settles at all. Many LEDs could settle in either of two ways and stay with the one they came to first, so there are two sheets, teal and crimson, that lie one over the other and shove each other's edge along
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 767, sheet 769; the population rule of R. May (1976) with its growth switched in turn between settings and drawn by its Lyapunov exponent (M. Markus and B. Hess, 1989), from memory, here kept running instead of drawn once, with LEDs that lean on their neighbours a little
// Round:   769
// ===============================
// @matrix 64x128
// @knobs Unrest=-1..1, Order=0..4, Tilt=-1..1, Bend=-1..1
// Buttons: K1 tap throws every LED out of its round and starts them all from another number, so they settle again from the bright lines outward, and over half the panel the sheet that was behind comes to the front
//
// The three settings are the three sides of a room. In the room stand solid shapes of settled LEDs, and the panel is a flat cut through them that drifts a little by itself.
// Knob 1: how strongly everything grows. All the way down nearly every LED settles and the panel fills with a few broad sheets of light, and all the way up hardly any do and thin blades are left in the dark
// Knob 2: how deep the cut is. The shapes swell, split and go by as it moves through them
// Knob 3: which way the cut leans. The sheets swing round from standing up to lying across
// Knob 4: how the cut is curved, hollow one way and domed the other. Straight edges close into rings and bowls, and in the middle it is flat
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H;
const MID = [13824, 13652, 12906], ACROSS = [6014, -3832, -797], DOWN = [-1313, -588, -7033], DEEP = [3690, 6039, -1194]; // the three settings in the middle of the panel, a quarter of the growth in 16384ths, and how much each changes from one LED to the next across, down and into the cut, in 256ths of that
const SWING = [199, 352, 608], RATE = [3112295, 3767515, 2468372]; // how far the cut drifts in, across and down, in sixteenths of an LED, and how much of a turn it makes in a beat
const CURVE = 130, LEAN = 163, HEAR = 104; // what the knobs come to at their ends, and how much an LED leans on the four round it
const ORDER = [0, 2, 1, 1, 0, 2, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 1, 1, 2, 2]; // which setting each of the four moves of a beat takes, for each whole number of knob 2
const BEAT = 16667, HALF = 32768, OTHER = 13107, LOST = 11000, SLOW = 90, REST = 30; // sixty beats a second, the two numbers a tap starts them from, how unsettled it leaves them, and the beats it is felt and has to be waited for
const INK = [ // six steps of light and the grain in the dark, for the LEDs that settled the one way and for the other
  0, 0, 0, 44, 0, 20, 140, 0, 50, 240, 40, 90, 255, 170, 170, 255, 246, 240, 80, 5, 38,
  0, 0, 0, 0, 24, 34, 0, 80, 100, 20, 160, 176, 160, 232, 230, 244, 255, 254, 5, 48, 68,
];
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { k: ints(4), first: 1, us: 0, slow: 0, rest: 0, from: 0, x: ints(N), e: ints(N), m: ints(N), up: ints(W), ln: ints(1025), sin: ints(1024), ph: ints(3), ink: new Uint8Array(1152 * 6) };
  for (let i = 0; i <= 1024; i++) { // 1024 times the natural logarithm of i / 256
    let m = i || 1, l = i ? 7 : 6, f = 0;
    while (m < 32768) m *= 2, l--;
    for (let b = 0; b < 10; b++) { m = (m * m) >>> 15, f *= 2; if (m >= 65536) m >>= 1, f++; }
    s.ln[i] = ((l * 1024 + f) * 710) >> 10;
  }
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i < 3; i++) s.ph[i] = Math.floor(Math.random() * 4294967296) | 0;
  for (let i = 0; i < 1152; i++) { // the light of an LED by how settled it is, and past 768 the grain of the ones that are not
    const v = (768 - i) * 64, t = v > 0 ? Math.min(1279, div(v * 1434, 9000 + v)) : Math.min(256, -v >> 5), j = v > 0 ? (t >> 8) * 3 : 18, f = t & 255;
    for (let n = 0; n < 2; n++) for (let z = 0; z < 3; z++) { const p = n * 21 + j + z; s.ink[i * 6 + n * 3 + z] = v > 0 ? (INK[p] * (256 - f) + INK[p + 3] * f) >> 8 : (INK[p] * t) >> 8; }
  }
  s.x.fill(HALF);
}
function beat(s) {
  const { k, x, e, m, up, ln, sin } = s, keep = s.slow ? 5 : 4, c = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0], go = [0, 0, 0];
  if (s.slow) s.slow--;
  if (s.rest) s.rest--;
  for (let i = 0; i < 3; i++) go[i] = (sin[s.ph[i] >>> 22] * SWING[i]) >> 14, s.ph[i] = (s.ph[i] + RATE[i]) | 0;
  const more = k[0] < 0 ? k[0] * 4 : (k[0] * 5) >> 1, lean = (k[2] * LEAN) >> 8, si = sin[lean & 1023], co = sin[(lean + 256) & 1023], bend = (k[3] - 15) * CURVE;
  for (let i = 0; i < 3; i++) {
    u[i] = (ACROSS[i] * co + DEEP[i] * si) >> 14, v[i] = (DOWN[i] * co + DEEP[i] * si) >> 14;
    c[i] = (MID[i] + more) * 256 + ((DEEP[i] * go[0] + ACROSS[i] * go[1] + DOWN[i] * go[2]) >> 4) - 32 * u[i];
  }
  const at = Math.min(3, k[1] >> 8) * 4, f = k[1] - at * 64, now = [0, 1, 2, 3].map((n) => { // the setting of each of the four moves, part of the way from one order to the next
    const i = ORDER[at + n], j = ORDER[at + n + 4], mix = (a) => (a[i] * (256 - f) + a[j] * f) >> 8;
    return [mix(c), mix(u), mix(v), mix(DEEP)];
  });
  const [[c0, u0, v0, d0], [c1, u1, v1, d1], [c2, u2, v2, d2], [c3, u3, v3, d3]] = now;
  for (let y = 0, i = 0; y < H; y++) {
    const d = y - 64;
    let a = c0 + v0 * d, b = c1 + v1 * d, g = c2 + v2 * d, w = c3 + v3 * d;
    for (let q = -32; q < 32; q++, i++, a += u0, b += u1, g += u2, w += u3) {
      const o = (((q * q * 32 - d * d * 11) >> 4) * bend) >> 16, old = x[i];
      let r = clip((a + ((d0 * o) >> 4)) >> 8, 8192, 16380), z = old, sum = ln[(Math.abs(HALF - z) * r) >> 19];
      z = (((z * (65536 - z)) >> 14) * r) >> 14, r = clip((b + ((d1 * o) >> 4)) >> 8, 8192, 16380), sum += ln[(Math.abs(HALF - z) * r) >> 19];
      z = (((z * (65536 - z)) >> 14) * r) >> 14, r = clip((g + ((d2 * o) >> 4)) >> 8, 8192, 16380), sum += ln[(Math.abs(HALF - z) * r) >> 19];
      z = (((z * (65536 - z)) >> 14) * r) >> 14, r = clip((w + ((d3 * o) >> 4)) >> 8, 8192, 16380), sum += ln[(Math.abs(HALF - z) * r) >> 19];
      x[i] = (((z * (65536 - z)) >> 14) * r) >> 14, m[i] += (old * 16 - m[i]) >> 4, e[i] += (sum * 4 - e[i]) >> keep;
    }
  }
  for (let q = 0; q < W; q++) up[q] = x[q];
  for (let y = 0, i = 0; y < H; y++) for (let q = 0, left = x[i]; q < W; q++, i++) { // and each leans a little on the ones round it
    const z = x[i], n = up[q] + left + (q < W - 1 ? x[i + 1] : z) + (y < H - 1 ? x[i + W] : z);
    up[q] = left = z, x[i] = z + (((n - 4 * z) * HEAR) >> 10);
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  if (s.first) { s.first = 0; for (let i = 0; i < 60; i++) beat(s); }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) s.from ^= 1, s.x.fill(s.from ? OTHER : HALF), s.e.fill(LOST), s.slow = SLOW, s.rest = REST;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= BEAT) s.us -= BEAT, beat(s);
}
export function draw(display, params) {
  const { e, m, ink } = params.st;
  for (let i = 0; i < N; i++) {
    const p = clip((e[i] + 49152) >> 6, 0, 1151) * 6, h = clip(((m[i] >> 4) - 20000) * 9 >> 10, 0, 256), l = 256 - h; // which of the two ways it settled is where it stands when the beat begins
    display.setPixel(i & 63, i >> 6, (ink[p] * l + ink[p + 3] * h) >> 8, (ink[p + 1] * l + ink[p + 4] * h) >> 8, (ink[p + 2] * l + ink[p + 5] * h) >> 8);
  }
}
