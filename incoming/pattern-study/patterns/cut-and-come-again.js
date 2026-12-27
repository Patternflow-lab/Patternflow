// ===== Patternflow pattern =====
// Title:   Cut and Come Again
// Family:  geometry
// Fabric:  strips
// Card:    sliced-disc
// Idea:    A round target far larger than the panel keeps opening from its middle, one flat colour inside the next, and the whole of it is cut like a cake, each time on the other slant. The slices shoot apart, every other one this way and the rest that way, swing past each other, and snap back into one target.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The sliced and shifted prints of 1960s op art, with a mass on a spring for each slice and the phases of a pendulum wave for where they go. Pattern round 730
// Round:   730
// ===============================
// @matrix 64x128
// @knobs Slant=-1..1, Cuts=1..8, Swing=-1..1, Colour=0..1
// Buttons: K1 tap knocks every slice out sideways, and they spring back into place in two seconds.
// Knob 1: Slant. Which way the blade goes: level at one end, slanting in the middle, and straight up and down at the other.
// Knob 2: Cuts. How many times it is cut, from once, which leaves two halves, to eight times.
// Knob 3: Swing. How far the slices go, from not at all, so that the target stays whole, to right across the panel.
// Knob 4: Colour. The four colours, which change together: midnight blue, pink, orange and yellow. A third of the way along the dark is deep teal and the pink vermilion. The far end is violet with ice.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MOST = 9; // a tick is in microseconds, 60 a second
const WIDE = [30, 12, 16, 10], LONG = 1088; // how wide each colour's ring is, LEDs, and all four together, 16ths of an LED
const INK = [
  [0x1a2070, 0xf05898, 0xff9a40, 0xffe070], // midnight, pink, orange, yellow
  [0x004858, 0xf0503c, 0xffa850, 0xffe8a0], // teal, vermilion, apricot, cream
  [0x1a2468, 0xf05a60, 0xffd050, 0x30c09a], // navy, coral, yellow, mint
  [0x2e2068, 0xf0586a, 0xffa860, 0xb8e8e0], // violet, rose, apricot, ice
];
const FAR = [0, 26, 26, 28, 28, 30, 26]; // how far the slices swing in each figure, LEDs
const LOW = [-256, 256, -256, 0], HIGH = [256, 2048, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(1024); // Q14, Bhaskara's rational sine
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.min(16384, Math.floor((v * 65536) / (327680 - v))); SIN[i] = q, SIN[i + 512] = -q; }
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 4096; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), x: ints(MOST), v: ints(MOST), seed: 0, turn: 0, fig: 0, was: 0, left: 0, since: 0, rest: 0, swing: 0, flow: 0, flip: 1, hue: -1, edge: ints(MOST + 1), off: ints(MOST), ink: new Uint32Array(LONG) });

// Where slice i of n is in its swing in figure f, 1024ths of a turn: all together, every other one, the same with a lag down the pile, in threes, a snake, an arrow, in pairs. Two slices only ever go against each other.
function phase(f, i, n) {
  if (f === 1 || (f && n < 3)) return (i & 1) * 512;
  if (f === 2) return (i & 1) * 512 + i * 48;
  if (f === 3) return (i % 3) * 341;
  if (f === 4) return i * 150;
  if (f === 5) return Math.abs(i * 2 + 1 - n) * 90;
  return f === 6 ? ((i >> 1) & 1) * 512 : 0;
}
const slices = (k) => 1 + ((k + 128) >> 8);
function step(s) {
  const { k, x, v } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.flow = (s.flow + LONG * 16 - 14) % (LONG * 16), s.swing = (s.swing + 4) & 1023, s.since++, s.rest -= s.rest > 0 ? 1 : 0;
  if (Math.abs(s.want[0] - k[0]) + Math.abs(s.want[1] - k[1]) + Math.abs(s.want[2] - k[2]) > 3) s.left = s.fig ? Math.max(s.left, 120) : 0; // a hand on one of the first three knobs does not have to wait for the next cut
  if (--s.left <= 0) { // whole for three seconds, then cut for six
    s.was = s.fig, s.since = 0;
    if (s.fig) s.fig = 0, s.left = 180;
    else {
      const h = hash(s.seed + s.turn);
      s.fig = s.turn ? 1 + ((s.last + (h % 5)) % 6) : 1, s.last = s.fig, s.left = 380, s.swing = 256 + ((h >>> 8) & 1) * 512, s.turn++;
      let still = 1;
      for (let i = 0; i < MOST; i++) if (Math.abs(x[i]) > 200) still = 0;
      if (still) { // the slant leans the other way every time and the blade comes down a little to one side, but not under slices that are still swinging
        s.flip ^= 1;
        for (let i = 1; i < MOST; i++) s.off[i] = s.turn > 1 ? (hash(h + i) & 127) - 64 : 0;
      }
    }
  }
  const n = slices(k[1]), big = k[2] < 0 ? mix(190, 0, -k[2]) : mix(190, 350, k[2]), late = Math.floor(40 / n);
  for (let i = 0; i < n; i++) {
    const f = s.since > i * late ? s.fig : s.was; // the news goes down the pile
    const a = SIN[(SIN[(s.swing + phase(f, i, n)) & 1023] >> 6) & 1023]; // it hangs at the ends of its swing and hurries through the middle
    const to = (((a * FAR[f]) >> 6) * big) >> 8;
    v[i] += (((to - x[i]) * 7 + 128) >> 8) - ((v[i] * 32 + 128) >> 8), x[i] += v[i]; // 256ths of an LED
  }
  for (let i = n; i < MOST; i++) x[i] = x[n - 1], v[i] = 0;
}
// The rings from the middle out, one colour for each 16th of an LED, with one LED between two colours to go from the one to the other.
function paint(s) {
  const t = Math.min(767, s.k[3] * 3), c = t >> 8, f = t & 255;
  const C = INK[c].map((a, i) => blend(a, INK[c + 1][i], f));
  for (let i = 0, p = 0; i < 4; i++) for (let j = 0; j < WIDE[i] * 16; j++, p++) {
    s.ink[p] = blend(C[(i + 3) & 3], C[i], Math.min(16, j) * 16);
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.flow = 4800, s.left = 24, s.last = 0;
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) for (let i = 0; i < MOST; i++) { // no two next to each other go alike, and a tap while they are still flying does nothing, or quick taps would make the panel flash
    const h = hash(s.seed + s.turn * 64 + s.since + i);
    s.v[i] = (i & 1 ? 1 : -1) * (950 + (h & 255));
    if (i === MOST - 1) s.rest = 90;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, x, ink, edge } = s, n = slices(k[1]);
  if (s.hue !== k[3]) s.hue = k[3], paint(s);
  const a = k[0] < 0 ? 85 + ((k[0] * 85) >> 8) : 85 + ((k[0] * 171) >> 8), S = SIN[a], C = SIN[a + 256]; // the way the blade goes, 1024ths of a turn from level
  const half = S * 512 + C * 1024, wide = Math.floor((half * 2) / n), f = s.flow >> 4; // from the middle of the panel to the first and the last cut, 16384ths of a 16th of an LED
  for (let i = 0; i <= n; i++) edge[i] = i < n ? wide * i - half + (wide >> 8) * s.off[i] : 0x7fffffff;
  const at = (i, t, u) => { // the colour slice i has there
    let p = root(t * t + (u - ((x[i] + 8) >> 4)) ** 2) + f;
    while (p >= LONG) p -= LONG;
    return ink[p];
  };
  for (let y = 0; y < H; y++) {
    const py = y * 16 + 8 - 1024;
    let t = py * C - 504 * S, v = -504 * C - py * S, i = 0, r = 0, was = -1; // across the slices, and along them
    for (let q = 0; q < W; q++, t += S * 16, v += C * 16) {
      while (t >= edge[i + 1]) i++;
      const g = t >> 14, u = v >> 14, over = (t - edge[i]) >> 14, left = i < n - 1 ? (edge[i + 1] - t) >> 14 : 99;
      const w = u - ((x[i] + 8) >> 4), d = g * g + w * w; // 16ths of an LED
      if (i === was) r = (r + Math.floor(d / r)) >> 1, r = (r + Math.floor(d / r)) >> 1; // Newton, from the LED before
      else r = Math.max(1, root(d)), was = i;
      let p = r + f;
      while (p >= LONG) p -= LONG;
      let c = ink[p];
      if (i && over < 48) { // where two slices have slid apart the one before throws a shadow on this one
        const apart = Math.min(140, Math.abs(x[i] - x[i - 1]) >> 4);
        if (apart) {
          c = blend(c, 0, (apart * (48 - over) * 1365) >> 16);
          if (over < 8) c = blend(c, at(i - 1, g, u), (8 - over) * 16);
        }
      }
      if (left < 8) { // half an LED either side of a cut is some of both
        const apart = Math.min(140, Math.abs(x[i + 1] - x[i]) >> 4);
        if (apart) c = blend(c, blend(at(i + 1, g, u), 0, apart), (8 - left) * 16);
      }
      display.setPixel(s.flip ? W - 1 - q : q, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
  }
}
