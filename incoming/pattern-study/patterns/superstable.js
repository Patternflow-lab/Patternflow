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
// @knobs Spread=-1..1, Order=0..4, Tilt=-1..1, Bend=-1..1
// Buttons: K1 tap throws every LED out of its round and starts them all from another number, so they settle again from the bright lines outward, and over half the panel the sheet that was behind comes to the front
//
// The three settings are the three sides of a room. In the room stand solid shapes of settled LEDs, and the panel is a flat cut through them that drifts a little by itself.
// Knob 1: how far apart the settings stand from one side of the panel to the other. All the way down they are nearly the same everywhere and one or two broad sheets fill the panel, and all the way up every kind of growth is there at once, sheets and loops and the dark that never settles
// Knob 2: what order the settings take their turns in. Every whole number is another order, and another set of shapes stands in the room: narrow folds side by side, a hanging loop, a horn on a slab, level bands, one slow bend. In between they melt from one into the next
// Knob 3: which way the cut leans. One end lays the sheets across in thin folds, and the other stands them up in long curls
// Knob 4: how the cut is bent, into a saddle one way or the other. One end throws arches across the panel, the other pinches it to a waist, and in the middle it is flat
//
// Everything after this line is whole numbers but for one product, which is a 32-bit float in both, and firmware does the same sums.
const W = 64, H = 128, N = W * H;
const MID = [13824, 13652, 12906], ACROSS = [6014, -3832, -797], DOWN = [-1313, -588, -7033], DEEP = [3690, 6039, -1194]; // the three settings in the middle of the panel, a quarter of the growth in 16384ths, and how much each changes from one LED to the next across, down and into the cut, in 256ths of that
const SWING = [199, 352, 608], RATE = [4618244, 5506368, 3869340]; // how far the cut drifts in, across and down, in sixteenths of an LED, and how much of a turn it makes in a beat
const WIDE = 640, CURVE = 190, LEAN = 148; // what the knobs come to at their ends
const ORDER = [0, 2, 1, 1, 0, 2, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 1, 1, 2, 2]; // which setting each of the four moves of a beat takes, for each whole number of knob 2
const BEAT = 33333, FULL = 1 << 30, HALF = 32768, OTHER = 13107, LOST = 4000, QUICK = 12, REST = 15; // thirty beats a second, the two numbers a tap starts them from, how unsettled it leaves them, how long the light keeps up after a knob has turned, and how long a tap has to be waited for
const INK = [ // six steps of light and the grain in the dark, for the LEDs that settled the one way and for the other
  0, 0, 0, 44, 0, 20, 140, 0, 50, 240, 40, 90, 255, 170, 170, 255, 246, 240, 80, 5, 38,
  0, 0, 0, 0, 24, 34, 0, 80, 100, 20, 160, 176, 160, 232, 230, 244, 255, 254, 5, 48, 68,
];
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const F = new Float32Array(1), B = new Int32Array(F.buffer);
const bits = (v) => (F[0] = v, B[0]); // how a float is written down, which is its logarithm near enough
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { k: ints(4), first: 1, us: 0, quick: 0, rest: 0, from: 0, x: new Uint16Array(N), e: new Int16Array(N), m: new Uint16Array(N), was: new Int16Array(N), up: ints(W), grow: ints(1024), sin: ints(1024), ph: ints(3), ink: ints(1056 * 2) };
  for (let i = 0; i < 1024; i++) s.grow[i] = (bits(i || 1) - bits(256)) >> 12; // what the four settings add, 512 to a doubling of each
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i < 3; i++) s.ph[i] = Math.floor(Math.random() * 4294967296) | 0;
  for (let i = 0; i < 1056; i++) { // the light of an LED by how settled it is, and past 768 the grain of the ones that are not
    const v = (768 - i) * 89, t = v > 0 ? Math.min(1279, div(v * 1434, 8000 + v)) : Math.min(256, -v >> 5), j = v > 0 ? (t >> 8) * 3 : 18, f = t & 255;
    for (let n = 0; n < 2; n++) for (let z = 2; z >= 0; z--) { const p = n * 21 + j + z; s.ink[i * 2 + n] = (s.ink[i * 2 + n] << 8) | (v > 0 ? (INK[p] * (256 - f) + INK[p + 3] * f) >> 8 : (INK[p] * t) >> 8); }
  }
  s.x.fill(HALF);
}
function beat(s) {
  const { k, x, e, m, was, up, grow, sin } = s, keep = s.quick ? 3 : 4, c = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0], go = [0, 0, 0];
  if (s.quick) s.quick--;
  if (s.rest) s.rest--;
  for (let i = 0; i < 3; i++) go[i] = (sin[s.ph[i] >>> 22] * SWING[i]) >> 14, s.ph[i] = (s.ph[i] + RATE[i]) | 0;
  const far = 256 + ((k[0] * (k[0] < 0 ? 64 : WIDE)) >> 8), more = k[0] < 0 ? k[0] * 4 : -((k[0] * 1200) >> 8), lean = (k[2] * LEAN) >> 8, si = sin[lean & 1023], co = sin[(lean + 256) & 1023], bend = (k[3] - 15) * CURVE;
  for (let i = 0; i < 3; i++) {
    u[i] = (ACROSS[i] * co + DEEP[i] * si) >> 14, v[i] = (DOWN[i] * co - DEEP[i] * si) >> 14;
    u[i] = (u[i] * far) >> 8, v[i] = (v[i] * far) >> 8;
    c[i] = (MID[i] + more) * 256 + ((DEEP[i] * go[0] + ACROSS[i] * go[1] + DOWN[i] * go[2]) >> 4);
  }
  const at = Math.min(3, k[1] >> 8) * 4, f = k[1] - at * 64, move = [0, 1, 2, 3].map((n) => { // the setting of each of the four moves, part of the way from one order to the next
    const i = ORDER[at + n], j = ORDER[at + n + 4], mix = (a) => (a[i] * (256 - f) + a[j] * f) >> 8;
    return [mix(c), mix(u), mix(v), (mix(DEEP) * bend) >> 15];
  });
  const [b0, b1, b2, b3] = move.map((n) => n[3]), most = (r) => clip(r, 6144, 16380), f32 = Math.fround;
  for (let y = 0, i = 0; y < H; y++) {
    const d = y - 64;
    let [a, b, g, w] = move.map(([c, u, v, b]) => (c + v * d - 32 * u) * 16 - ((b * d * d * 11) >> 5) + b * 1024), [da, db, dg, dw] = move.map(([, u, , b]) => u * 16 - b * 63);
    for (let q = 0; q < W; q++, i++) {
      const old = x[i], r0 = most(a >> 12), r1 = most(b >> 12), r2 = most(g >> 12), r3 = most(w >> 12);
      const w0 = old * (65536 - old), z1 = ((w0 >> 14) * r0) >> 14, w1 = z1 * (65536 - z1), z2 = ((w1 >> 14) * r1) >> 14, w2 = z2 * (65536 - z2), z3 = ((w2 >> 14) * r2) >> 14, w3 = z3 * (65536 - z3);
      const all = bits(f32(f32((FULL - w0) | 1) * f32((FULL - w1) | 1)) * f32(f32((FULL - w2) | 1) * f32((FULL - w3) | 1)));
      const sum = Math.max((all >> 15) - 63232, -10752) + grow[(r0 + r1 + r2 + r3) >> 6]; // how much a push grows or dies in the four moves
      x[i] = ((w3 >> 14) * r3) >> 14, m[i] += (old - m[i]) >> 4;
      const f = e[i], near = (y ? e[i - W] : f) + (q ? e[i - 1] : f) + (q < W - 1 ? e[i + 1] : f) + (y < H - 1 ? e[i + W] : f); // the light runs over into the ones round it, so one that settles alone in the dark does not show
      e[i] = f + ((sum + was[i] - f) >> (keep + (f > 0))) + ((near - 4 * f) >> 4), was[i] = sum; // with the beat before, for the ones that take two to come round. The ones that settle nowhere take longer to change, so the dark stays quiet
      a += da, b += db, g += dg, w += dw, da += 2 * b0, db += 2 * b1, dg += 2 * b2, dw += 2 * b3;
    }
  }
  for (let q = 0; q < W; q++) up[q] = x[q];
  for (let y = 0, i = 0; y < H; y++) for (let q = 0, left = x[i]; q < W; q++, i++) { // and each leans a little on the ones round it
    const z = x[i], n = up[q] + left + (q < W - 1 ? x[i + 1] : z) + (y < H - 1 ? x[i + W] : z);
    up[q] = left = z, x[i] = (n + 4 * z) >> 3;
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); if (d) s.quick = QUICK; }
  if (s.first) { s.first = 0; for (let i = 0; i < 60; i++) beat(s); }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) s.from ^= 1, s.x.fill(s.from ? OTHER : HALF), s.e.fill(LOST), s.quick = 0, s.rest = REST;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= BEAT) s.us -= BEAT, beat(s);
}
export function draw(display, params) {
  const { e, m, ink } = params.st;
  for (let i = 0; i < N; i++) {
    const p = clip((e[i] + 24576) >> 5, 0, 1055) * 2, h = clip(((m[i] - 20000) * 9) >> 10, 0, 256), a = ink[p], b = ink[p + 1], c = a & 0xff00ff, f = (a >> 8) & 255; // which of the two ways it settled is where it stands when the beat begins
    const rb = (c + ((((b & 0xff00ff) - c) * h) >> 8)) & 0xff00ff;
    display.setPixel(i & 63, i >> 6, rb & 255, f + ((((b >> 8) & 255) - f) * h >> 8), rb >> 16);
  }
}
