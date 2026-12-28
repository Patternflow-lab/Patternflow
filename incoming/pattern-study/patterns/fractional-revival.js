// ===== Patternflow pattern =====
// Title:   Fractional Revival
// Family:  revival
// Idea:    One point of light is let go. It is a wave, so it bursts into a star of curves that fills the panel, breathes there and closes to the point again. When it opens the next time the one point has become several, and the panel is a net of stars growing into each other
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 749; a free quantum particle on a ring, and the fractions of its round at which it stands in several places at once (I. Sh. Averbukh and N. F. Perelman, 1989, from memory)
// Round:   749
// ===============================
// @matrix 64x128
// @knobs Seeds=-1..1, Point=0..4, Turn=-1..1, Light=0..1
// Buttons: K1 tap lets go of a new point somewhere else
//
// Knob 1: how many points it starts from. In the middle it is mostly one. To the right they stand all over in a square net, more and more of them. To the left they stand in a single line
// Knob 2: how small the point is. A small one bursts into many fine curves, a big soft one into a few broad ones
// Knob 3: turns the whole of it, about a tenth of a turn either way. It also turns by itself, once in under three minutes
// Knob 4: the light. Amber and violet, white and red, sea green and blue, blue and magenta, and white alone
//
// The wave is a sum of standing ones, and each of them turns by its number squared. That is all
// of the physics. How strong the wave is at an LED makes the light, and which way it points there
// makes the colour: one half of the turn is the bright curves, the other half the dark ones.
//
// Across and down are two separate sums, so the panel is one of them times the other. Across goes
// a little ahead in time while down goes back, and that is why the curves are stars and not rings.
// A quarter of a round further on, one point has become four, and a sixth of a round is six. A swing
// around such a time starts from that many.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, MOST = 52; // a tick is in microseconds, 60 a second; the most waves in a sum
const ROUND = 1024, HALF = 512; // a side is a ring of 256 LEDs, in quarters of one
const WHEN = [0, 536870912, 858993459, 357913941, 613566757, 268435456, 214748365], SHARE = [1, 3, 4, 4, 5, 6, 7]; // the times at which one point is 1, 4, 5, 6, 7, 8 and 10, two rounds being 2^32, and how much shorter it swings around each
const NEXT = [0, 1, 3, 0, 2], LINE = [0, 0, 0, 0, 1]; // which of those each swing starts from, and whether they stand in a line
const PACE = 66000, REACH = 30000, BEGIN = 320000; // out and back is half a turn of 2^26. How far out it goes, and where a new point begins
const LIGHT = [ // the bright curves, the dark ones, and what is under both
  240, 120, 14, 60, 20, 170, 40, 14, 20,
  215, 200, 185, 225, 8, 24, 24, 14, 20,
  40, 200, 200, 8, 36, 205, 4, 18, 44,
  60, 80, 240, 170, 14, 90, 14, 10, 60,
  190, 190, 185, 60, 62, 70, 22, 22, 24,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256], FULL = 23040, TURN = 67108863;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const root = (v) => Math.floor(Math.sqrt(v));
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const fall = (x) => { let v = Math.max(0, 32768 - (x >> 1)); for (let i = 0; i < 8; i++) v = (v * v) >> 15; return v >> 3; }; // e to the minus x, x in 256ths, out of 4096
const sine = (s, a) => { const i = (a >> 16) & 1023; return s.sin[i] + (((s.sin[i + 1] - s.sin[i]) * (a & 65535)) >> 16); }; // 2^26 is a turn
const cosine = (s, a) => sine(s, a + 16777216);
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, still: 0, at: 0, run: 0, x: 0, y: 0, turn: 0, lean: 11100000, k: ints(4), want: ints(4), sin: ints(1025), wave: ints(1024), bell: ints(1024), a: ints(ROUND), b: ints(ROUND), u: ints(ROUND), v: ints(ROUND), c: ints(MOST + 1), p: ints(HALF / 2 + 1), q: ints(HALF / 2 + 1), tint: ints(257 * 3) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  for (let i = 0; i < 1024; i++) s.wave[i] = s.sin[(i + 256) & 1023] >> 2, s.bell[i] = fall((i * i) >> 9);
  return s;
};
function sum(s, re, im, th, far) { // a point let go on a ring, after so much time, and as far from it as anyone can see
  const { p, q } = s, half = Math.min(HALF, far + 3) >> 1;
  p.fill(s.c[0] * 4096), q.fill(0);
  for (let n = 1; n <= MOST && s.c[n]; n++) {
    const t = Math.imul(n * n, th) >>> 22, a = (s.c[n] * s.sin[(t + 256) & 1023]) >> 13, b = -((s.c[n] * s.sin[t]) >> 13);
    for (let x = 0, f = 0; x <= half; x++, f = (f + n * 2) & 1023) p[x] += a * s.wave[f], q[x] += b * s.wave[f];
  }
  for (let x = 0; x <= half; x++) p[x] >>= 12, q[x] >>= 12;
  re[0] = p[0], im[0] = q[0];
  for (let x = 1; x <= half; x++) { // both ways, and halfway between
    const y = x * 2, a = (p[x - 1] + p[x]) >> 1, b = (q[x - 1] + q[x]) >> 1;
    re[y] = re[ROUND - y] = p[x], im[y] = im[ROUND - y] = q[x], re[y - 1] = re[ROUND + 1 - y] = a, im[y - 1] = im[ROUND + 1 - y] = b;
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.still = Math.max(0, s.still - 1);
  if (s.tapped && !s.still) { const r = random(); s.x = ((r >>> 8) % 161) - 80, s.y = ((r >>> 16) % 353) - 176, s.still = 30, s.at = (s.at & 33554432) + BEGIN, s.run = (s.run + 1) % 5; }
  s.tapped = 0;
  const was = s.at >> 25;
  s.at = (s.at + PACE) & TURN;
  if (s.at >> 25 !== was) s.run = (s.run + 1) % 5; // back in its points, and through them
  s.turn = (s.turn - 150000) & TURN, s.lean = (s.lean + 7000) & TURN;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.k.set(s.want), s.first = 0, s.at = BEGIN;
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  const n = NEXT[s.run] + ((Math.abs(s.k[0]) * 3 + 128) >> 8), line = s.k[0] < -42 || (s.k[0] < 43 && LINE[s.run]);
  const quick = (v) => sine(s, v * 1024), time = n ? quick(sine(s, s.at)) : sine(s, s.at); // several of them are quicker to leave their points, and stay open longer
  const pack = (tone) => tone(0) | (tone(1) << 10) | (tone(2) << 20), ink = (i) => (LIGHT[l * 9 + i] * (256 - f) + LIGHT[l * 9 + 9 + i] * f) >> 8, tint = s.tint, near = Math.max(0, 256 - ((Math.abs(time) * 3) >> 4)); // near is how close all of it is to its points
  for (let i = 0; i <= 256; i++) { // what so much of each of the three gives, ten bits to a colour. The bright curves are white in the middle, and all of it is for the moment it is packed into a point
    const z = Math.max(0, ((i * 410) >> 8) - 140), d = (i * i) >> 8, h = (i * near) >> 8;
    tint[i] = pack((c) => Math.min(255, (i * ink(c) + z * (252 - c * 4)) >> 8)), tint[257 + i] = pack((c) => (i * ink(3 + c)) >> 8), tint[514 + i] = pack((c) => (d * ink(6 + c) + h * (252 - c * 4)) >> 8);
  }
  const fine = 1300 + s.k[1] * 5, wide = div(1048576, fine); // the smaller the point, the more waves
  let all = 0;
  for (let n = 0; n <= MOST; n++) { const w = (n * wide) >> 4, g = w < 1024 ? s.bell[w] : 0; s.c[n] = g < 24 ? 0 : g, all += (n ? 2 : 1) * ((s.c[n] * s.c[n]) >> 8); }
  all = root(all);
  for (let n = 0; n <= MOST; n++) s.c[n] = div(s.c[n] * 256, all);
  const lean = s.lean + s.k[2] * 25600, si = sine(s, lean), co = cosine(s, lean), pi = sine(s, s.turn), pr = cosine(s, s.turn);
  const out = div(REACH * 4260, fine);
  const mx = 126 + Math.abs(s.x), my = 254 + Math.abs(s.y), c0 = Math.abs(co), s0 = Math.abs(si), wait = (i) => (div(out, SHARE[i]) * (time >> 2)) >> 2;
  sum(s, s.a, s.b, (WHEN[n] + wait(n)) | 0, (mx * c0 + my * s0) >> 14), sum(s, s.u, s.v, line ? -wait(0) : (WHEN[n] - wait(n)) | 0, (mx * s0 + my * c0) >> 14); // across goes ahead in time while down goes back
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x * 4 - 126 - s.x, Y = y * 4 - 254 - s.y, i = ((X * co - Y * si) >> 14) & 1023, j = ((X * si + Y * co) >> 14) & 1023;
    const a = s.a[i], b = s.b[i], u = s.u[j], v = s.v[j], re = clip((a * u - b * v) >> 13, -FULL, FULL), im = clip((a * v + b * u) >> 13, -FULL, FULL);
    const q = (re * re + im * im) >> 8, k = div(1073741824, q + 9000), e = (q * k) >> 22; // how much of it is here, 256 for all an LED can show
    const o = (re * pr - im * pi) >> 14, g = (((o * o) >> 8) * k) >> 22; // and how much of that points one way
    const t = tint[514 + e] + tint[(o > 0 ? 0 : 257) + g];
    display.setPixel(x, y, Math.min(255, t & 1023), Math.min(255, (t >> 10) & 1023), Math.min(255, t >> 20));
  }
}
