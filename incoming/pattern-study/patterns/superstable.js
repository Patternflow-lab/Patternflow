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
// Knob 2: what order the settings take their turns in. Every whole number is another order, and another set of shapes stands in the room: narrow folds side by side, a hanging loop, a horn on a slab, level bands, one slow bend. In between they melt from one into the next
// Knob 3: which way the cut leans. The sheets swing round from standing up to lying across
// Knob 4: how the cut is bent, into a saddle one way or the other. One end throws arches across the panel, the other pinches it to a waist, and in the middle it is flat
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H;
const MID = [13824, 13652, 12906], ACROSS = [6014, -3832, -797], DOWN = [-1313, -588, -7033], DEEP = [3690, 6039, -1194]; // the three settings in the middle of the panel, a quarter of the growth in 16384ths, and how much each changes from one LED to the next across, down and into the cut, in 256ths of that
const SWING = [199, 352, 608], RATE = [6224590, 7535030, 4936744]; // how far the cut drifts in, across and down, in sixteenths of an LED, and how much of a turn it makes in a beat
const CURVE = 130, LEAN = 163; // what the knobs come to at their ends
const ORDER = [0, 2, 1, 1, 0, 2, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 1, 1, 2, 2]; // which setting each of the four moves of a beat takes, for each whole number of knob 2
const BEAT = 33333, FULL = 1 << 30, HALF = 32768, OTHER = 13107, LOST = 5500, QUICK = 12, REST = 15; // thirty beats a second, the two numbers a tap starts them from, how unsettled it leaves them, how long the light keeps up after a knob has turned, and how long a tap has to be waited for
const INK = [ // six steps of light and the grain in the dark, for the LEDs that settled the one way and for the other
  0, 0, 0, 44, 0, 20, 140, 0, 50, 240, 40, 90, 255, 170, 170, 255, 246, 240, 80, 5, 38,
  0, 0, 0, 0, 24, 34, 0, 80, 100, 20, 160, 176, 160, 232, 230, 244, 255, 254, 5, 48, 68,
];
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
function log512(m) { // 512 times the natural logarithm
  let l = 15, f = 0;
  while (m < 32768) m *= 2, l--;
  if (m >= 65536) m >>= 1, l++;
  for (let b = 0; b < 10; b++) { m = (m * m) >>> 15, f *= 2; if (m >= 65536) m >>= 1, f++; }
  return ((l * 1024 + f) * 355) >> 10;
}
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { k: ints(4), first: 1, us: 0, quick: 0, rest: 0, from: 0, x: new Uint16Array(N), e: new Int16Array(N), m: new Uint16Array(N), was: new Int16Array(N), up: ints(W), ln: ints(4002), grow: ints(1024), sin: ints(1024), ph: ints(3), ink: ints(1152 * 2) };
  for (let i = 0; i < 4002; i++) s.ln[i] = i ? log512(i < 1024 ? i : i < 1984 ? (i - 960) * 16 : (i - 1952) * 512) - 7100 : -7460; // of a number out of 1048576: the first 1024 are the numbers themselves, then they are 16 apart, then 512
  for (let i = 0; i < 1024; i++) s.grow[i] = i ? 8 * log512(i) - 22720 : -22720; // and what the four settings add to it
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i < 3; i++) s.ph[i] = Math.floor(Math.random() * 4294967296) | 0;
  for (let i = 0; i < 1152; i++) { // the light of an LED by how settled it is, and past 768 the grain of the ones that are not
    const v = (768 - i) * 64, t = v > 0 ? Math.min(1279, div(v * 1434, 9000 + v)) : Math.min(256, -v >> 5), j = v > 0 ? (t >> 8) * 3 : 18, f = t & 255;
    for (let n = 0; n < 2; n++) for (let z = 2; z >= 0; z--) { const p = n * 21 + j + z; s.ink[i * 2 + n] = (s.ink[i * 2 + n] << 8) | (v > 0 ? (INK[p] * (256 - f) + INK[p + 3] * f) >> 8 : (INK[p] * t) >> 8); }
  }
  s.x.fill(HALF);
}
function beat(s) {
  const { k, x, e, m, was, up, ln, grow, sin } = s, keep = s.quick ? 3 : 4, c = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0], go = [0, 0, 0];
  if (s.quick) s.quick--;
  if (s.rest) s.rest--;
  for (let i = 0; i < 3; i++) go[i] = (sin[s.ph[i] >>> 22] * SWING[i]) >> 14, s.ph[i] = (s.ph[i] + RATE[i]) | 0;
  const more = k[0] < 0 ? k[0] * 4 : k[0] * 2, lean = (k[2] * LEAN) >> 8, si = sin[lean & 1023], co = sin[(lean + 256) & 1023], bend = (k[3] - 15) * CURVE;
  for (let i = 0; i < 3; i++) {
    u[i] = (ACROSS[i] * co + DEEP[i] * si) >> 14, v[i] = (DOWN[i] * co + DEEP[i] * si) >> 14;
    c[i] = (MID[i] + more) * 256 + ((DEEP[i] * go[0] + ACROSS[i] * go[1] + DOWN[i] * go[2]) >> 4);
  }
  const at = Math.min(3, k[1] >> 8) * 4, f = k[1] - at * 64, move = [0, 1, 2, 3].map((n) => { // the setting of each of the four moves, part of the way from one order to the next
    const i = ORDER[at + n], j = ORDER[at + n + 4], mix = (a) => (a[i] * (256 - f) + a[j] * f) >> 8;
    return [mix(c), mix(u), mix(v), (mix(DEEP) * bend) >> 15];
  });
  const [b0, b1, b2, b3] = move.map((n) => n[3]), most = (r) => (r > 16380 ? 16380 : r), firm = (a, b) => { const p = Math.floor(((a >> 4) * (b >> 4)) / 4294967296); return ln[Math.min(p, (p >> 4) + 960, (p >> 9) + 1952)]; };
  for (let y = 0, i = 0; y < H; y++) {
    const d = y - 64;
    let [a, b, g, w] = move.map(([c, u, v, b]) => (c + v * d - 32 * u) * 16 - ((b * d * d * 11) >> 5) + b * 1024), [da, db, dg, dw] = move.map(([, u, , b]) => u * 16 - b * 63);
    for (let q = 0; q < W; q++, i++) {
      const old = x[i], r0 = most(a >> 12), r1 = most(b >> 12), r2 = most(g >> 12), r3 = most(w >> 12);
      const w0 = old * (65536 - old), z1 = ((w0 >> 14) * r0) >> 14, w1 = z1 * (65536 - z1), z2 = ((w1 >> 14) * r1) >> 14, w2 = z2 * (65536 - z2), z3 = ((w2 >> 14) * r2) >> 14, w3 = z3 * (65536 - z3);
      const sum = firm(FULL - w0, FULL - w1) + firm(FULL - w2, FULL - w3) + grow[(r0 + r1 + r2 + r3) >> 6]; // how much a push grows or dies in the four moves
      x[i] = ((w3 >> 14) * r3) >> 14, m[i] += (old - m[i]) >> 4, e[i] += (sum + was[i] - e[i]) >> (keep + (e[i] > 0)), was[i] = sum; // with the beat before, for the ones that take two to come round. The ones that settle nowhere take longer to change, so the dark stays quiet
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
    const p = clip((e[i] + 24576) >> 5, 0, 1151) * 2, h = clip(((m[i] - 20000) * 9) >> 10, 0, 256), a = ink[p], b = ink[p + 1], c = a & 0xff00ff, f = (a >> 8) & 255; // which of the two ways it settled is where it stands when the beat begins
    const rb = (c + ((((b & 0xff00ff) - c) * h) >> 8)) & 0xff00ff;
    display.setPixel(i & 63, i >> 6, rb & 255, f + ((((b >> 8) & 255) - f) * h >> 8), rb >> 16);
  }
}
