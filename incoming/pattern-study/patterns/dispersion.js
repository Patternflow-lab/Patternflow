// ===== Patternflow pattern =====
// Title:   Dispersion
// Family:  wavepacket
// Idea:    One point of light is let go. It is a wave, so it bursts into curves that fill the panel and run off every side. Every four seconds the next is let go inside it and pushes the old curves aside until they are off the panel
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 749; the spreading of a free quantum particle let go from a point (E. H. Kennard, 1927, from memory), with one sign turned over
// Round:   749
// ===============================
// @matrix 64x128
// @knobs Bend=0..1, Point=0..4, Turn=-1..1, Light=0..1
// Buttons: K1 tap lets go of the next one now, or a second and a half after the last
//
// Knob 1: how the curves bend. All the way down they bend away from each other and make a star. Turned up they straighten into stripes, and past the middle they close into long rings
// Knob 2: how small the point is. A small one bursts into many fine curves, a big soft one into a few broad ones
// Knob 3: turns the whole of it, about a tenth of a turn either way. It also turns by itself, once in under three minutes
// Knob 4: the light. Amber and violet, white and red, sea green and blue, blue and magenta, and white alone
//
// A wave let go from a point has a strength and a direction at every LED. The strength falls off
// from the middle, and it spreads as the wave does. The direction turns with the distance squared,
// and the turning slows as it spreads, so fine curves grow broad. The strength makes the light.
// The direction makes the colour, one half of the turn being the bright curves and the other half
// the dark ones.
//
// In a real one the direction turns the same way across and down, and the curves are rings. Here
// down starts out turning the other way, which makes them hyperbolas, and knob 1 turns it round.
// The next one is always let go the other way about.
//
// The new one takes up room inside the last one, and the curves it lands on are pushed outward by
// just as much. So they bunch into a bright edge round it and slide off the panel with their lines
// whole, where adding the two would have left a tangle.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, LIFE = 240; // a tick is in microseconds, 60 a second; the ticks from one to the next
const WIDE = 576, MID = 288; // what a row of a wave holds, in quarters of an LED, and its middle
const LIGHT = [ // the bright curves, the dark ones, and what is under both
  240, 120, 14, 60, 20, 170, 40, 14, 20,
  215, 200, 185, 225, 8, 24, 24, 14, 20,
  40, 200, 200, 8, 36, 205, 4, 18, 44,
  60, 80, 240, 170, 14, 90, 14, 10, 60,
  190, 190, 185, 92, 94, 104, 22, 22, 24,
];
const EDGE = 1000, REACH = 1040, RIM = 218; // how much room the new one takes up, how far out the last one starts to be seen, and how fast, 256 over the 300 it takes
const HOLD = 90; // the ticks before a tap can let go of one more
const LOW = [0, 0, -256, 0], HIGH = [256, 1024, 256, 256], FULL = 23040, TURN = 67108863;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const root = (v) => Math.floor(Math.sqrt(v));
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const fall = (x) => { let v = Math.max(0, 32768 - (x >> 1)); for (let i = 0; i < 8; i++) v = (v * v) >> 15; return v >> 3; }; // e to the minus x, x in 256ths, out of 4096
const sine = (s, a) => { const i = (a >> 16) & 1023; return s.sin[i] + (((s.sin[i + 1] - s.sin[i]) * (a & 65535)) >> 16); }; // 2^26 is a turn
const cosine = (s, a) => sine(s, a + 16777216);
const push = (d) => (d > EDGE ? root(16777216 - div(EDGE * 16384, d) * 1024) : 0); // what was in the middle has gone out to here, so from here look in by this much, out of 4096
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, still: 0, other: 0, turn: 0, lean: 11100000, k: ints(4), want: ints(4), sin: ints(1025), bell: ints(1024), x: ints(3), y: ints(3), age: ints(3), way: ints(3), from: ints(3), full: ints(3), mid: ints(6), row: [], off: [], tint: ints(257 * 3), near: ints(1024), away: ints(1024) }; // of each three the first is the newest wave, the next is the one it is let go in, and the last is one a tap has cut short. Of the rows two are across and two are down, off is how far out it is, and mid is where the middles are
  for (let i = 0; i < 12; i++) s.row.push(ints(WIDE)), s.off.push(ints(WIDE));
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  for (let i = 0; i < 1024; i++) s.bell[i] = fall((i * i) >> 9);
  for (let i = 0; i < 1024; i++) s.near[i] = push(i * 4 + 2), s.away[i] = push(i * 128 + 64);
  return s;
};
const open = (d) => clip(((d - REACH) * RIM) >> 8, 0, 256);
const left = (s, i) => (i === 0 ? s.full[0] : i === 1 ? div(s.full[1] * (LIFE * LIFE - s.age[0] * s.age[0]), LIFE * LIFE) : div(s.full[2] * s.still, HOLD)); // how much there is of each, out of 256
function release(s, x, y) { // the next one, let go here
  s.full[2] = left(s, 1), s.full[1] = s.full[0], s.full[0] = 256;
  for (let i = 2; i > 0; i--) s.x[i] = s.x[i - 1], s.y[i] = s.y[i - 1], s.age[i] = s.age[i - 1], s.way[i] = s.way[i - 1], s.from[i] = s.from[i - 1];
  s.x[0] = x, s.y[0] = y, s.age[0] = 0, s.way[0] = s.way[1] ? 0 : 1, s.from[0] = s.turn, s.other ^= 1;
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.still = Math.max(0, s.still - 1);
  for (let i = 0; i < 3; i++) s.age[i]++;
  s.turn = (s.turn - 125000) & TURN, s.lean = (s.lean + 7000) & TURN;
  if (s.age[0] >= LIFE || (s.tapped && !s.still)) { const r = random(), y = 48 + ((r >>> 16) % 125); release(s, ((r >>> 8) % 129) - 64, s.other ? y : -y), s.still = HOLD, s.tapped = 0; } // in the lower half and then in the upper
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.k.set(s.want), s.first = 0, release(s, 24, -56);
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function lay(s, n, middle, much, thin, curve, start) { // one wave along one of its two sides
  const re = s.row[n], im = s.row[n + 1], off = s.off[n];
  for (let i = 0; i < WIDE; i++) {
    const d = i - middle, w = Math.min(4095, (Math.abs(d) * thin) >> 8), g = (much * s.bell[Math.min(1023, w)]) >> 12, t = (Math.imul(d * d, curve) + start) >>> 22;
    off[i] = (w * w) >> 9, re[i] = (g * s.sin[(t + 256) & 1023]) >> 14, im[i] = (g * s.sin[t]) >> 14;
  }
}
export function draw(display, params) {
  const s = params.st, l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  const pack = (tone) => tone(0) | (tone(1) << 10) | (tone(2) << 20), ink = (i) => (LIGHT[l * 9 + i] * (256 - f) + LIGHT[l * 9 + 9 + i] * f) >> 8, tint = s.tint;
  for (let i = 0; i <= 256; i++) { // what so much of each of the three gives, ten bits to a colour. The bright curves are white in the middle
    const z = Math.max(0, ((i * 410) >> 8) - 140), d = (i * i) >> 8;
    tint[i] = pack((c) => Math.min(255, (i * ink(c) + z * (252 - c * 4)) >> 8)), tint[257 + i] = pack((c) => (i * ink(3 + c)) >> 8), tint[514 + i] = pack((c) => (d * ink(6 + c)) >> 8);
  }
  const lean = s.lean + s.k[2] * 25600, si = sine(s, lean), co = cosine(s, lean);
  const fine = 1300 + s.k[1] * 4, S = div(div(899380, fine) * 3860, fine), bend = div(((s.k[0] * (768 - s.k[0])) >> 9) * 11, 8) - 256; // the smaller the point, the finer the curves
  const some = s.still && s.full[2] ? 3 : 2;
  for (let i = 0; i < some; i++) {
    const age = s.age[i], part = Math.min(16384, div(age * 16384, LIFE)), far = ((sine(s, div((part * (65536 - part)) >> 14, 3) << 10) * 2400) >> 14) + age * 2; // it bursts, and then it only drifts
    const U = 77 + div(far * 3860, fine), N = S * S + U * U, thin = root(Math.floor((8589934592 * S) / N)), curve = Math.floor((683565276 * U) / N), much = root(Math.floor((176160768 * S) / root(N)));
    const x = s.mid[i * 2] = MID + ((s.x[i] * co - s.y[i] * si) >> 14), y = s.mid[i * 2 + 1] = MID + ((s.x[i] * si + s.y[i] * co) >> 14), way = s.way[i] ? curve : -curve;
    lay(s, i * 4, x, (much * left(s, i)) >> 8, thin, way, ((s.turn - s.from[i]) * 64) | 0), lay(s, i * 4 + 2, y, much, thin, div(way * bend, 256), 0);
  }
  const [a, b, c, d, e, g, h, m, n, o, p, r] = s.row, off = s.off, mid = s.mid;
  const small = div(1024000, 920 - ((Math.max(0, s.k[1] - 512) * 340) >> 9)), look = (d) => { const t = (d * small) >> 10; return t < 4096 ? s.near[t >> 2] : s.away[t >> 7]; }; // the smallest points push less
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x * 4 - 126, Y = y * 4 - 254, i = MID + ((X * co - Y * si) >> 14), j = MID + ((X * si + Y * co) >> 14);
    let re = (a[i] * c[j] - b[i] * d[j]) >> 11, im = (a[i] * d[j] + b[i] * c[j]) >> 11;
    const d0 = off[0][i] + off[2][j], room = open(d0);
    if (room) { // out here the last one is still seen
      const f = look(d0), I = mid[0] + (((i - mid[0]) * f) >> 12), J = mid[1] + (((j - mid[1]) * f) >> 12);
      re += (((e[I] * h[J] - g[I] * m[J]) >> 11) * room) >> 8, im += (((e[I] * m[J] + g[I] * h[J]) >> 11) * room) >> 8;
      const d1 = some > 2 ? off[4][I] + off[6][J] : 0, less = (room * open(d1)) >> 8;
      if (less) { const f = look(d1), K = mid[2] + (((I - mid[2]) * f) >> 12), L = mid[3] + (((J - mid[3]) * f) >> 12); re += (((n[K] * p[L] - o[K] * r[L]) >> 11) * less) >> 8, im += (((n[K] * r[L] + o[K] * p[L]) >> 11) * less) >> 8; }
    }
    re = clip(re, -FULL, FULL), im = clip(im, -FULL, FULL);
    const q = (re * re + im * im) >> 8, k = div(1073741824, q + 9200), t = tint[514 + ((q * k) >> 22)] + tint[(re > 0 ? 0 : 257) + ((((re * re) >> 8) * k) >> 22)]; // how much of it is here, 256 for all an LED can show, and how much of that points one way
    display.setPixel(x, y, Math.min(255, t & 1023), Math.min(255, (t >> 10) & 1023), Math.min(255, t >> 20));
  }
}
