// ===== Patternflow pattern =====
// Title:   No Strings Attached
// Family:  tautcolour
// Idea:    The panel is stripes of flat colour, and every edge between two of them is a string held at the top and the bottom. Hands nobody sees draw the edges aside until all the colours run into one point, hold them there, and let them go one after another. The bend splits in two, runs to both ends and comes back.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The striped supergraphics of 1970s walls, with d'Alembert's travelling waves kept in one ring of samples for each string, as in the digital waveguides of computer music. Pattern round 736
// Round:   736
// ===============================
// @matrix 64x128
// @knobs Hands=-1..1, Strings=0..4, Pull=-1..1, Colour=0..1
// Buttons: K1 tap plucks every string at once.
//
const W = 64, H = 128, TICK = 16667, MOST = 13, N = 64, RING = 128, MANY = 5;
const PULL = 50, HOLD = 14, GAP = 4; // ticks
const SLOW = 60, MELT = 2, INC = 18;
const INK = [
  [0x101848, 0x1c40c0, 0x2a80f0, 0xf04030, 0xff7888, 0xffb0a0, 0xffe070, 0xfff8e0],
  [0x3010a0, 0x3048f0, 0x3890ff, 0x50c8ff, 0x98e8f0, 0xffb8c8, 0xffe0c8, 0xffffff],
  [0x10284a, 0x0a5a80, 0x0098a0, 0x18c090, 0x70e070, 0xc8f050, 0xfff070, 0xfffce0],
  [0x2a1040, 0x6a1470, 0xc01c70, 0xf04858, 0xff8058, 0xffb070, 0xffdc90, 0xfff6e0],
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), ring: ints(MOST * RING), at: ints(MOST), held: ints(MOST * (N + 1)), on: ints(MOST), x: ints(MOST * (N + 1)), t: 0, turn: 0, seed: 0, quick: 0, long: 0, order: 1, hands: 0, hy: ints(MANY + 2), hd: ints(MANY + 2), px: ints(MANY + 2), act: ints(MANY + 2) });

const many = (s) => 256 + s.k[1] * 3; // how many strings, 256ths
const count = (s) => Math.min(MOST, (many(s) + 255) >> 8);
const rest = (s, i) => Math.floor((W * 65536 * (i + 1)) / (many(s) + 256)); // where a string hangs, 256ths of an LED
function place(s) { // where the hands of this turn are, nodes from the top
  const k = s.k[0], m = k < -128 ? 1 : 2 + ((Math.max(k, 0) * 2 + 128) >> 8), h = hash(s.seed + s.turn);
  const wide = [22, 4, 13, 5][s.turn & 3], g = m > 2 ? Math.max(8, Math.min(14, wide)) : wide, c = 24 + (h & 15);
  s.hands = m, s.melt = m > 2 ? 1 + (m - 2) * MELT : 1, s.go = m > 3 ? 200 : m > 2 ? 270 : 440;
  for (let i = 0; i < m; i++) s.hd[i + 1] = ((i + (s.turn >> 1)) & 1) * 2 - 1, s.hy[i + 1] = clip(c + (((2 * i + 1 - m) * g) >> 1), 4 + i * 3, 60 - (m - 1 - i) * 3);
  s.order = (h >> 4) & 1, s.long = 90 + ((h >>> 5) & 63);
}
function begin(s, quick) { s.quick = quick, s.turn++, s.t = 0, place(s); }
function shape(s, i, far) { // a taut string goes straight from hand to hand, and only the hands that have reached it hold it
  const { hy, hd, px, act, held, hands: m } = s, X = rest(s, i), o = i * (N + 1);
  hy[0] = 0, hy[m + 1] = N, px[0] = px[m + 1] = X, act.fill(0), act[0] = act[m + 1] = 1;
  let any = 0;
  for (let pass = 0; pass < m; pass++) for (let f = 1; f <= m; f++) if (!act[f]) {
    let a = f - 1, b = f + 1;
    while (!act[a]) a--;
    while (!act[b]) b++;
    const v = px[a] + Math.trunc(((px[b] - px[a]) * (hy[f] - hy[a])) / (hy[b] - hy[a])), x = hd[f] > 0 ? far : W * 256 - far;
    if (hd[f] > 0 ? v < x : v > x) act[f] = any = 1, px[f] = x;
  }
  for (let a = 0, j = 0; a <= m; ) {
    let b = a + 1;
    while (!act[b]) b++;
    for (; j <= hy[b]; j++) { const to = px[a] + Math.trunc(((px[b] - px[a]) * (j - hy[a])) / (hy[b] - hy[a])) - X; held[o + j] += (to - held[o + j]) >> 1; }
    a = b;
  }
  if (any) s.on[i] = 1;
}
function step(s) {
  const { k, ring, held } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.t += s.quick && s.t < PULL ? 3 : 1;
  if (Math.abs(s.want[0] - k[0]) + Math.abs(s.want[2] - k[2]) > 3) { // while a hand is on the first or the third knob the strings are held, and they fly when it stops
    if (s.t > PULL + HOLD + 60) begin(s, 1);
    if (s.t < PULL + HOLD) s.t = Math.min(s.t, PULL), place(s);
  }
  const m0 = s.hands, n = count(s), u = Math.min(256, Math.floor((s.t * 256) / PULL)), e = 256 - (((256 - u) * (256 - u)) >> 8);
  const far = ((8192 + (k[2] < 0 ? mix(6200, 1200, -k[2]) : mix(6200, 8100, k[2]))) * e) >> 8;
  for (let i = 0; i < n; i++) {
    const go = PULL + HOLD + (s.order ? i : n - 1 - i) * GAP, o = i * RING, a = s.at[i] >> 8;
    if (s.t < go) shape(s, i, far);
    else if (s.on[i]) {
      for (let j = 1; j < N; j++) { const d = held[i * (N + 1) + j] >> 1; ring[o + ((a + j) & 127)] += d, ring[o + ((a - j) & 127)] -= d; }
      for (let j = 0; j <= N; j++) held[i * (N + 1) + j] = 0;
      s.on[i] = 0;
    }
    const keep = s.on[i] ? 960 : 1015, first = ring[o];
    let before = ring[o + 127];
    for (let j = 0; j < RING; j++) { const c = ring[o + j]; ring[o + j] = (((c * (256 - 2 * s.melt) + (before + (j < 127 ? ring[o + j + 1] : first)) * s.melt) >> 6) * keep) >> 12, before = c; }
    s.at[i] = (s.at[i] + s.go + Math.floor((i * (m0 > 2 ? 70 : 126)) / Math.max(7, n))) & (RING * 256 - 1);
  }
  if (s.t > PULL + HOLD + s.long) begin(s, 0);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, begin(s, 0), s.t = 16;
  if (input && input.btnPressed && input.btnPressed[0] && s.t > PULL + HOLD + 50) begin(s, 1);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const C = ints(MOST + 1), edge = ints(MOST + 2), R = ints(W), G = ints(W), B = ints(W);
export function draw(display, params) {
  const s = params.st, { ring, held, x } = s, n = count(s), t = Math.min(767, Math.floor((Math.max(0, s.k[3] - 16) * 16) / 5)), p = t >> 8;
  const ink = (i) => blend(INK[p][i], INK[p + 1][i], t & 255);
  for (let i = 0; i <= n; i++) { const u = Math.min(7 * 256 - 1, Math.floor((i * 7 * 65536) / many(s))); C[i] = blend(ink(u >> 8), ink((u >> 8) + 1), (u & 255) + ((u & 255) >> 7)); }
  for (let i = 0; i < n; i++) {
    const o = i * RING, a = s.at[i] >> 8, w = s.at[i] & 255, X = rest(s, i);
    const r = (v) => { const g = ring[o + (v & 127)]; return g + (((ring[o + ((v + 1) & 127)] - g) * w) >> 8); };
    for (let j = 0; j <= N; j++) x[i * (N + 1) + j] = X + r(a + j) - r(a - j) + held[i * (N + 1) + j];
  }
  edge[0] = 0, edge[n + 1] = W * 16;
  for (let y = 0; y < H; y++) { // the pegs are six LEDs off the panel at both ends, so 140 LEDs of string have 64 nodes
    const j = Math.floor((y * 16 + 104) / 35);
    let steep = 0;
    for (let i = 0; i < n; i++) steep = Math.max(steep, Math.abs(x[i * (N + 1) + j + 1] - x[i * (N + 1) + j]));
    const sub = steep > 1200 ? 4 : steep > 400 ? 2 : 1, each = 4 / sub;
    R.fill(0), G.fill(0), B.fill(0);
    for (let z = 0; z < sub; z++) {
      const q = Math.floor(((y * 8 + 48 + (2 * z + 1) * each) * 512) / 35), jj = q >> 8, w = q & 255;
      for (let i = 0; i < n; i++) { const c = i * (N + 1) + jj; edge[i + 1] = clip((x[c] + (((x[c + 1] - x[c]) * w) >> 8)) >> 4, 0, W * 16); }
      for (let i = n; i > 0; i--) if (edge[i] > edge[i + 1]) edge[i] = edge[i + 1];
      for (let i = 0; i <= n; i++) {
        const a = edge[i], b = edge[i + 1], c = C[i];
        for (let v = a >> 4; v * 16 < b; v++) {
          const o = (Math.min(b, v * 16 + 16) - Math.max(a, v * 16)) * each;
          R[v] += (c >> 16) * o, G[v] += ((c >> 8) & 255) * o, B[v] += (c & 255) * o;
        }
      }
    }
    for (let v = 0; v < W; v++) display.setPixel(v, y, R[v] >> 6, G[v] >> 6, B[v] >> 6);
  }
}
