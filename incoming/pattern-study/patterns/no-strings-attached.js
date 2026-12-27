// ===== Patternflow pattern =====
// Title:   No Strings Attached
// Family:  tautcolour
// Idea:    The panel is upright stripes of flat colour, and every edge between two of them is a taut string. Hands nobody sees drag the edges aside until all the colours run into a point. They hold on for a second and let every string go at once. Each bend splits in two, runs to both ends of its string and comes back.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The striped supergraphics painted on 1970s walls, with d'Alembert's two travelling waves kept in one ring of samples for each string, as in the digital waveguides of computer music. Pattern round 736
// Round:   736
// ===============================
// @matrix 64x128
// @knobs Hands=-1..1, Strings=0..3, Pull=-1..1, Colour=0..1
// Buttons: K1 tap lets the strings go at once, or catches them and lets them go when they are already flying.
// Knob 1: Hands. How many places the colours are pulled at, each one the other way from the one before: a single arrow at one end, two in the middle, which make a Z that sharpens into a bolt, and four at the other end. In between, the last hand is not as strong as the rest. While the knob turns the strings are held, and they fly when it stops.
// Knob 2: Strings. How many edges there are, from a single one between two colours to ten.
// Knob 3: Pull. How far the hands go, from a nudge in the middle to one long Z from corner to corner. It holds the strings while it turns, too.
// Knob 4: Colour. Eight colours from dark to light, which change one stripe after another: blue with red and rose, then violet with mint, then wine with sky blue, and deep green with coral at the far end.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, MOST = 10, N = 64, RING = 128; // a tick is in microseconds, 60 a second. A string is 64 steps long and its ring goes there and back
const PULL = 36, HOLD = 72; // ticks: the hands come, they work the strings, and then they let go
const INK = [ // from dark to light, so that a string swinging past an LED is one change up and one down however many colours it brings along
  [0x101848, 0x1430b8, 0x2890f4, 0xff4830, 0xff789c, 0xffb048, 0xffe880, 0xfffae8],
  [0x240c50, 0x5c20b8, 0x9048f0, 0xf84070, 0xff9048, 0x70e0c8, 0xf4f0a0, 0xffffff],
  [0x30102c, 0x901440, 0xe82838, 0xff7030, 0x60c8d8, 0xffc858, 0xffe8b0, 0xfffaf0],
  [0x0a2c30, 0x005c58, 0x08845c, 0xff5a48, 0xffa070, 0xffd45c, 0xffeea8, 0xf8ffff],
];
const FROM = [22, 20, 5, 16], TO = [10, 9, 20, 9]; // how far apart the hands are when they have come and when they let go, turn by turn, steps of the string
const LOW = [-256, 0, -256, 0], HIGH = [256, 768, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), seed: 0, turn: 0, t: 0, quick: 0, long: 0, hands: 0, many: 0, y: ints(6), way: ints(6), p: ints(6), holds: ints(6), knots: ints(MOST), ky: ints(MOST * 6), kx: ints(MOST * 6), ks: ints(MOST * 6), ring: ints(MOST * RING), at: ints(MOST), on: ints(MOST), x: ints(MOST * (N + 1)), edge: ints(MOST + 2), ink: ints(MOST + 1), R: ints(W), G: ints(W), B: ints(W) });

const many = (s) => 256 + s.k[1] * 3; // how many strings, 256ths, so that a new one slides in from the side
const count = (s) => (many(s) + 255) >> 8;
const rest = (s, i) => Math.floor((W * 65536 * (i + 1)) / (many(s) + 256)); // where string i hangs, 256ths of an LED
function place(s) { // where the hands are along the strings, 256ths of a step
  const k = s.k[0], r = k < 0 ? 512 + k : 512 + k * 2, m = (r + 255) >> 8, h = hash(s.seed + s.turn), w = s.turn & 3; // r is how many hands there are, 256ths: the last of them is as strong as what is left over
  const u = clip(Math.floor(((s.t - PULL) * 256) / HOLD), 0, 256), e = (u * u * (768 - 2 * u)) >> 16; // they work their way along while they hold
  const three = clip(r - 512, 0, 256), from = mix(FROM[w] * 256, Math.min(FROM[w], 15) * 256, three), to = mix(TO[w] * 256, clip(TO[w], 8, 13) * 256, three), near = mix(from, to, e), gap = mix(near, mix(6144 + ((near * 3) >> 2), (near * 21) >> 4, three), Math.max(0, s.k[2]));
  const mid = (28 + (h & 7)) * 256 + mix((w & 1 ? 14 : -14) * (e - 128), (((h >>> 9) & 7) - 4) * e, Math.min(256, r - 256));
  s.hands = m, s.many = r, s.long = 60 + ((h >>> 5) & 31);
  for (let i = 0; i < m; i++) s.way[i + 1] = (i + (s.turn >> 1)) & 1, s.y[i + 1] = clip(mid + (((i * 512 + 256 - r) * (gap >> 4)) >> 5), (4 + i * 3) * 256, (60 - (m - 1 - i) * 3) * 256);
}
function begin(s, quick) { s.quick = quick, s.turn++, s.t = 0, place(s); }
function drag(s, i, far) { // a taut string goes straight from hand to hand, and a hand holds it only once it has got that far
  const { y, p, holds, hands: m } = s, X = rest(s, i), o = i * 6;
  y[0] = 0, y[m + 1] = N * 256, p[0] = p[m + 1] = X, holds[0] = holds[m + 1] = 1;
  for (let f = 1; f <= m; f++) holds[f] = 0;
  for (let pass = 0; pass < m; pass++) for (let f = 1; f <= m; f++) if (!holds[f]) {
    let a = f - 1, b = f + 1;
    while (!holds[a]) a--;
    while (!holds[b]) b++;
    const v = p[a] + Math.trunc(((p[b] - p[a]) * ((y[f] - y[a]) >> 4)) / ((y[b] - y[a]) >> 4)), own = f < m ? far : (far * (s.many - m * 256 + 256)) >> 8, to = s.way[f] ? own : W * 256 - own;
    if (s.way[f] ? v < to : v > to) holds[f] = 1, p[f] = to;
  }
  let c = 0;
  for (let a = 0, f = 1; f <= m + 1; f++) if (holds[f]) s.ky[o + c] = y[a], s.kx[o + c] = p[a] - X, s.ks[o + c] = Math.trunc(((p[f] - p[a]) * 256) / (y[f] - y[a])), a = f, c++;
  s.knots[i] = c, s.on[i] = c > 1 ? 1 : 0;
}
function pulled(s, i, q) { // how far aside string i is held q along it
  let c = i * 6;
  for (const end = c + s.knots[i] - 1; c < end && s.ky[c + 1] <= q; ) c++;
  return s.kx[c] + ((s.ks[c] * (q - s.ky[c])) >> 8);
}
function step(s) {
  const { k, ring } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.t += s.quick && s.t < PULL + HOLD ? 4 : 1;
  if (Math.abs(s.want[0] - k[0]) + Math.abs(s.want[2] - k[2]) > 3) { // a hand on the first or the third knob is a hand on the strings
    if (s.t > PULL + HOLD + 60) begin(s, 1);
    if (s.t < PULL + HOLD) s.t = Math.min(s.t, PULL);
  }
  if (s.t < PULL + HOLD) place(s);
  const n = count(s), m = s.hands, u = Math.min(256, Math.floor((s.t * 256) / PULL)), e = 256 - (((256 - u) * (256 - u)) >> 8);
  const far = ((8192 + (k[2] < 0 ? mix(6200, 1200, -k[2]) : mix(6200, 7300, k[2]))) * e) >> 8; // how far across the hands are, 256ths of an LED
  const go = s.many > 768 ? mix(260, 190, s.many - 768) : mix(mix(430, 340, Math.max(0, k[2])), 260, Math.max(0, s.many - 512)), more = m > 2 ? 30 : 50, melt = m > 1 ? m * 2 - 3 : 1; // the more bends there are on a string the slower they run and the sooner they round off, or the panel would flash
  for (let i = 0; i < n; i++) {
    const o = i * RING, a = s.at[i] >> 8;
    if (s.t < PULL + HOLD) drag(s, i, far);
    else if (s.on[i]) { // let go: half of the bend sets off each way, which on the ring is the same bend twice, once upside down
      for (let j = 1; j < N; j++) { const d = pulled(s, i, j * 256) >> 1; ring[o + ((a + j) & 127)] += d, ring[o + ((a - j) & 127)] -= d; }
      s.on[i] = 0;
    }
    const keep = s.on[i] ? 880 : 1015, first = ring[o];
    for (let j = 0, was = ring[o + 127]; j < RING; j++) { // the ring loses its corners first and its height later
      const c = ring[o + j];
      ring[o + j] = (((c * (256 - 2 * melt) + (was + (j < 127 ? ring[o + j + 1] : first)) * melt) >> 6) * keep) >> 12, was = c;
    }
    s.at[i] = (s.at[i] + go + Math.floor((i * more) / Math.max(7, n))) & (RING * 256 - 1);
  }
  if (s.t > PULL + HOLD + s.long) begin(s, 0);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, begin(s, 0), s.t = 12; // it opens with the hands already on their way
  if (input && input.btnPressed && input.btnPressed[0]) { // strings that are held fly at once, and strings that are flying are caught and let go again, once they have had a second
    if (s.t >= PULL && s.t < PULL + HOLD) s.t = PULL + HOLD - 1;
    else if (s.t < PULL) s.quick = 1;
    else if (s.t > PULL + HOLD + 60) begin(s, 1);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { ring, x, edge, ink, R, G, B } = s, n = count(s);
  const t = Math.min(767, Math.floor((Math.max(0, s.k[3] - 16) * 16) / 5)), p = t >> 8, f = t & 255;
  const tint = (c) => blend(INK[p][c], INK[p + 1][c], clip((f - 194 + c * 20) * 32, 0, 256)); // one stripe changes after another, the lightest first, so there is no muddy half way
  for (let i = 0; i <= n; i++) { const u = Math.min(1792, Math.floor((i * 458752) / many(s))), c = (u + 128) >> 8; ink[i] = blend(tint(c), 0xffffff, (Math.max(0, u - c * 256) * clip(many(s) - 1792, 0, 256)) >> 8); } // the nearest colour as it is, and past seven strings the second of two alike is paler
  for (let i = 0; i < n; i++) { // the wave going down and the one coming up are both on the ring, read from the same place in opposite directions
    const o = i * RING, a = s.at[i] >> 8, w = s.at[i] & 255, X = rest(s, i), h = i * (N + 1);
    const read = (v) => { const g = ring[o + (v & 127)]; return g + (((ring[o + ((v + 1) & 127)] - g) * w) >> 8); };
    for (let j = 0; j <= N; j++) x[h + j] = X + read(a + j) - read(a - j);
  }
  edge[0] = 0, edge[n + 1] = W * 16;
  for (let y = 0; y < H; y++) { // the strings are tied six LEDs off the panel at both ends, so 140 LEDs are 64 steps
    const mid = Math.floor((y * 16 + 104) / 35);
    let lean = 0;
    for (let i = 0, h = mid; i < n; i++, h += N + 1) lean = Math.max(lean, Math.abs(x[h + 1] - x[h] + (s.on[i] ? pulled(s, i, mid * 256 + 256) - pulled(s, i, mid * 256) : 0)));
    const cuts = lean > 1200 ? 4 : lean > 400 ? 2 : 1, part = 4 / cuts; // where an edge lies nearly flat a row is drawn in two or four slices
    R.fill(0), G.fill(0), B.fill(0);
    for (let z = 0; z < cuts; z++) {
      const q = Math.floor(((y * 8 + 48 + (2 * z + 1) * part) * 512) / 35), w = q & 255;
      for (let i = 0, h = q >> 8; i < n; i++, h += N + 1) edge[i + 1] = clip((x[h] + (((x[h + 1] - x[h]) * w) >> 8) + (s.on[i] ? pulled(s, i, q) : 0)) >> 4, 0, W * 16);
      for (let i = n; i > 0; i--) if (edge[i] > edge[i + 1]) edge[i] = edge[i + 1]; // the lighter colour lies on top
      for (let i = 0; i <= n; i++) {
        const a = edge[i], b = edge[i + 1], c = ink[i], r = c >> 16, g = (c >> 8) & 255, l = c & 255;
        for (let v = a >> 4; v * 16 < b; v++) {
          const o = (Math.min(b, v * 16 + 16) - Math.max(a, v * 16)) * part;
          R[v] += r * o, G[v] += g * o, B[v] += l * o;
        }
      }
    }
    for (let v = 0; v < W; v++) display.setPixel(v, y, R[v] >> 6, G[v] >> 6, B[v] >> 6);
  }
}
