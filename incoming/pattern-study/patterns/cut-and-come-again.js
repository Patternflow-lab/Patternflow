// ===== Patternflow pattern =====
// Title:   Cut and Come Again
// Family:  geometry
// Fabric:  strips
// Card:    sliced-disc
// Idea:    A round target far larger than the panel keeps opening from its middle, one flat colour inside the next, and the whole of it is cut straight across like a cake. The slices shoot apart, one half against the other or every other slice against the rest, swing past each other, and snap back into one target.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The sliced and shifted prints of 1960s op art, with a mass on a spring for each slice and the phases of a pendulum wave for where they go. Pattern round 730
// Round:   730
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Cuts=1..3, Swing=-1..1, Colour=0..1
// Buttons: K1 tap knocks every slice out sideways, and they spring back into place in two seconds.
// Knob 1: Lean. Pushes the pile over like a deck of cards: the top goes left and the foot right, or the other way, and in the middle it stands straight.
// Knob 2: Cuts. How many slices there are, from two halves through eight to thirty-two.
// Knob 3: Swing. How far the slices go, from hardly at all, so that the target stays whole, to right across the panel.
// Knob 4: Colour. The four colours, which change together: cobalt, pink, orange and yellow, then teal with vermilion, navy with mint, and at the far end violet with ice.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MOST = 32; // a tick is in microseconds, 60 a second
const WIDE = [26, 12, 20, 10], LONG = 1088; // how wide each colour's ring is, LEDs, and all four together, 16ths of an LED
const INK = [
  [0x2030c8, 0xf05898, 0xff9a40, 0xffe070], // cobalt, pink, orange, yellow
  [0x006a78, 0xf0503c, 0xffa850, 0xffe8a0], // teal, vermilion, apricot, cream
  [0x1a2a90, 0xf05a60, 0xffd050, 0x30c09a], // navy, coral, yellow, mint
  [0x4a2a9a, 0xf0586a, 0xffa860, 0xb8e8e0], // violet, rose, apricot, ice
];
const FAR = [3, 24, 26, 28, 30, 28, 26]; // how far the slices swing in each figure, LEDs
const LOW = [-256, 256, -256, 0]; // where the knobs begin, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(1024); // Q14, Bhaskara's rational sine
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.min(16384, Math.floor((v * 65536) / (327680 - v))); SIN[i] = q, SIN[i + 512] = -q; }
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 4096; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), x: ints(MOST), v: ints(MOST), seed: 0, turn: 0, fig: 0, was: 0, left: 0, since: 0, swing: 0, flow: 0, hue: -1, ink: new Uint32Array(LONG) });

// Where slice i of n is in its swing in figure f, 1024ths of a turn: all together, halves, every other one, a snake, an arrow, in threes, in pairs.
function phase(f, i, n) {
  if (f === 1) return (i * 2 < n ? 0 : 512) + Math.floor(((i * 2 + 1 - n) * 110) / n);
  if (f === 2) return (i & 1) * 512;
  if (f === 3) return Math.floor((i * 1024) / n);
  if (f === 4) return Math.floor((Math.abs(i * 2 + 1 - n) * 640) / n);
  if (f === 5) return (i % 3) * 341;
  return f === 6 ? ((i >> 1) & 1) * 512 : 0;
}
const slices = (k) => (k < 512 ? 2 + (((k - 256) * 6) >> 8) : 8 + (((k - 512) * 24) >> 8));
function step(s) {
  const { k, x, v } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.flow = (s.flow + LONG * 16 - 14) % (LONG * 16), s.swing = (s.swing + 4) & 1023, s.since++;
  if (Math.abs(s.want[1] - k[1]) + Math.abs(s.want[2] - k[2]) > 3) s.left = s.fig ? Math.max(s.left, 120) : 0; // a hand on the second or third knob does not have to wait for the next cut
  if (--s.left <= 0) { // whole for two and a half seconds, then cut for six
    s.was = s.fig, s.since = 0;
    if (s.fig) s.fig = 0, s.left = 150;
    else {
      const h = hash(s.seed + s.turn);
      s.fig = s.turn ? 1 + ((s.last + (h % 5)) % 6) : 1, s.last = s.fig, s.left = 380, s.swing = 256 + ((h >>> 8) & 1) * 512, s.turn++;
    }
  }
  const n = slices(k[1]), big = k[2] < 0 ? mix(256, 16, -k[2]) : mix(256, 460, k[2]), late = Math.floor(40 / n);
  for (let i = 0; i < n; i++) {
    const f = s.since > i * late ? s.fig : s.was; // the news goes down the pile
    const a = SIN[(SIN[(s.swing + phase(f, i, n)) & 1023] >> 6) & 1023]; // it hangs at the ends of its swing and hurries through the middle
    const to = ((((a * FAR[f]) >> 6) * big) >> 8) + Math.floor((k[0] * (i * 2 + 1 - n) * 40) / n);
    v[i] += (((to - x[i]) * 7) >> 8) - ((v[i] * 20) >> 8), x[i] += v[i]; // 256ths of an LED
  }
  for (let i = n; i < MOST; i++) x[i] = x[n - 1], v[i] = 0;
}
// The rings from the middle out, one colour for each 16th of an LED, with one LED between two colours to go from the one to the other.
function paint(s) {
  const t = Math.min(767, s.k[3] * 3), c = t >> 8, f = t & 255;
  const C = INK[c].map((a, i) => { let v = 0; for (let b = 16; b >= 0; b -= 8) v = (v << 8) | mix((a >> b) & 255, (INK[c + 1][i] >> b) & 255, f); return v; });
  for (let i = 0, p = 0; i < 4; i++) for (let j = 0; j < WIDE[i] * 16; j++, p++) {
    const e = Math.min(16, j) * 16, o = C[(i + 3) & 3];
    let v = 0;
    for (let b = 16; b >= 0; b -= 8) v = (v << 8) | mix((o >> b) & 255, (C[i] >> b) & 255, e);
    s.ink[p] = v;
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], i === 1 ? 768 : 256);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.flow = 4800, s.left = 24, s.last = 0;
  if (input && input.btnPressed && input.btnPressed[0]) for (let i = 0; i < MOST; i++) { // no two next to each other go alike
    const h = hash(s.seed + s.turn * 64 + s.since + i);
    s.v[i] += (i & 1 ? 1 : -1) * (1100 + (h & 1023));
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, x, ink } = s, n = slices(k[1]);
  if (s.hue !== k[3]) s.hue = k[3], paint(s);
  for (let i = 0; i < n; i++) {
    const top = Math.floor((i * H) / n), end = Math.floor(((i + 1) * H) / n), apart = i ? Math.min(150, Math.abs(x[i] - x[i - 1]) >> 4) : 0; // where two slices have slid apart the upper one throws a shadow on the lower
    for (let y = top; y < end; y++) {
      const dy = y * 16 + 8 - 1024, dark = y < top + 2 ? 256 - (apart >> (y - top)) : 256;
      let dx = 8 - 512 - (x[i] >> 4), r = Math.max(1, root(dx * dx + dy * dy)); // 16ths of an LED
      for (let u = 0; u < W; u++, dx += 16) {
        const d = dx * dx + dy * dy;
        r = (r + Math.floor(d / r)) >> 1, r = (r + Math.floor(d / r)) >> 1; // Newton, from the LED before
        let p = r + (s.flow >> 4);
        while (p >= LONG) p -= LONG;
        const c = ink[p];
        display.setPixel(u, y, (((c >> 16) & 255) * dark) >> 8, (((c >> 8) & 255) * dark) >> 8, ((c & 255) * dark) >> 8);
      }
    }
  }
}
