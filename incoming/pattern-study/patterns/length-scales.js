// ===== Patternflow pattern =====
// Title:   Length Scales
// Family:  lengthscales
// Idea:    Four sizes of the same wandering line want the panel at once. Every LED listens to all four and does what the calmest of them says, so a broad body of light holds a finer maze inside it, and a finer one inside that. Which size is calmest where keeps drifting, so nothing travels: the light only thickens, thins and splits where it stands
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 752, sheet 754; several Turing patterns at once, each LED moved by the one that varies least there (J. McCabe, 2010, on A. Turing, 1952, both from memory), worked out on a pyramid of averages
// Round:   754
// ===============================
// @matrix 64x128
// @knobs Nest=-1..1, Share=0..4, Rings=-1..1, Tint=0..1
// Buttons: K1 tap turns the light inside out. A dark line opens from the middle, and behind it the two lights have changed places
//
// Knob 1: how many sizes live inside each other. All the way down there is only the broadest, in a few smooth bodies, and all the way up every body is full of finer ones
// Knob 2: which of the two lights has more of the panel. In the middle they share it, and at either end one is a sea and the other islands in it
// Knob 3: how many dark lines run round inside the light, from none through the one between the two lights to six
// Knob 4: the light. Violet and sea glass, blue and apricot, garnet and ice, moss and rose, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, W1 = 32, H1 = 64, N1 = W1 * H1, SIZES = 4;
const LIGHT = [ // the crest of one light, its body, its edge and the dark between, then the edge, body, bright and crest of the other
  150, 80, 250, 84, 4, 176, 24, 0, 56, 0, 0, 0, 0, 44, 84, 0, 146, 160, 116, 238, 186, 255, 255, 232,
  70, 130, 255, 8, 34, 176, 4, 0, 50, 0, 0, 0, 84, 0, 60, 220, 50, 60, 255, 170, 100, 255, 248, 222,
  255, 80, 90, 150, 0, 40, 44, 0, 20, 0, 0, 0, 0, 30, 80, 0, 110, 200, 120, 220, 250, 250, 255, 255,
  120, 220, 90, 10, 110, 60, 0, 34, 30, 0, 0, 0, 56, 0, 60, 200, 20, 110, 255, 150, 160, 255, 246, 226,
  130, 130, 140, 54, 54, 62, 16, 16, 20, 0, 0, 0, 34, 34, 40, 120, 120, 126, 206, 206, 208, 255, 255, 250,
];
const PUSH = [96, 128, 172, 236], TURN = [3900, 3170, 2710, 2290], WAYX = [214, -160, 92, -60], WAYY = [120, 170, -150, -110]; // for each size, how hard it pushes, how fast its hour comes round, and which way that drifts across the panel
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, due: 0, k: ints(4), first: 1, lit: -1, rung: -1, hush: 9999, seed: 0, sin: ints(1024), root: ints(330), tint: ints(1024), dark: ints(1024), g: new Int16Array(W * H), a: ints(N1), t: ints(N1), e: [], low: [], line: [] };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0, r = 0; i < 330; i++) { while (r * r < i * 256) r++; s.root[i] = r; } // four to an LED
  for (let l = 0; l < SIZES; l++) s.e.push(new Int16Array(N1)), s.line.push(ints(W1));
  for (let l = 0; l < SIZES + 1; l++) s.low.push(ints(N1 >> (l * 2)));
  s.seed = Math.floor(Math.random() * 4294967296);
  for (let i = 0; i < W * H; i++) s.g[i] = (roll(s) >>> 20) - 2048;
  for (let i = 0; i < 4; i++) s.k[i] = [0, 512, 0, 15][i];
  s.ms = roll(s) >>> 12;
  for (let i = 0; i < 90; i++) s.ms += 33, grow(s);
}
const roll = (s) => { s.seed = (Math.imul(s.seed, 1664525) + 1013904223) | 0; return s.seed >>> 0; };
function half(a, b, t, w, h) { // an average of each four, and a little of their neighbours. The edge of the panel is a mirror
  const m = w >> 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < m; x++) { const o = y * w + x * 2; t[y * m + x] = a[o - (x ? 1 : 0)] + 3 * (a[o] + a[o + 1]) + a[o + (x < m - 1 ? 2 : 1)]; }
  for (let y = 0; y < h; y += 2) for (let x = 0; x < m; x++) { const o = y * m + x; b[(y >> 1) * m + x] = (t[o - (y ? m : 0)] + 3 * (t[o] + t[o + m]) + t[o + (y < h - 2 ? 2 * m : m)] + 32) >> 6; }
}
function twice(a, b, w, h) { // and back up, smoothly
  const m = w * 2;
  for (let y = 0; y < h * 2; y++) {
    const r = (y >> 1) * w, q = clip((y >> 1) + (y & 1 ? 1 : -1), 0, h - 1) * w;
    let l = 3 * a[r] + a[q], c = l;
    for (let x = 0; x < w; x++) { const n = x < w - 1 ? 3 * a[r + x + 1] + a[q + x + 1] : c; b[y * m + x * 2] = (3 * c + l + 8) >> 4, b[y * m + x * 2 + 1] = (3 * c + n + 8) >> 4, l = c, c = n; }
  }
}
function grow(s) {
  const { g, low, e, line } = s, S = s.sin;
  // the averages, each over twice the width of the one before
  firstHalf(s);
  for (let l = 1; l <= SIZES; l++) half(low[l - 1], low[l], s.t, W1 >> (l - 1), H1 >> (l - 1));
  // what each size makes of a place is how far its own average stands above the next one up
  const nest = s.k[0], lean = clip((s.k[1] - 512) >> 1, -256, 256);
  let was = low[0];
  for (let l = 0; l < SIZES; l++) {
    let up = low[l + 1];
    for (let j = l; j >= 0; j--) { const to = j & 1 ? s.t : s.a; const out = ints(N1 >> (j * 2)); twice(up, out, W1 >> (j + 1), H1 >> (j + 1)); up = out; }
    const mine = SCALE(l, nest), p = (Math.imul(s.ms, TURN[l]) >>> 8) + l * 21000;
    for (let y = 0, i = 0; y < H1; y++) for (let x = 0; x < W1; x++, i++) {
      const w = (mine * (270 + ((S[((p + x * WAYX[l] * 6 + y * WAYY[l] * 6) >> 6) & 1023] * 230) >> 14))) >> 8;
      e[l][i] = clip(((was[i] - up[i] + ((lean * 200) >> 8)) * w) >> 7, -32767, 32767);
    }
    was = up;
  }
  // every LED does what the calmest size says
  for (let y = 0; y < H; y++) {
    const r = (y >> 1) * W1, q = clip((y >> 1) + (y & 1 ? 1 : -1), 0, H1 - 1) * W1;
    for (let l = 0; l < SIZES; l++) for (let x = 0; x < W1; x++) line[l][x] = 3 * e[l][r + x] + e[l][q + x];
    for (let x = 0; x < W; x++) {
      const c = x >> 1, d = clip(c + (x & 1 ? 1 : -1), 0, W1 - 1);
      let best = 1 << 30, by = 0;
      for (let l = 0; l < SIZES; l++) { const v = 3 * line[l][c] + line[l][d], a = v < 0 ? -v : v; if (a < best) best = a, by = v < 0 ? -PUSH[l] : PUSH[l]; }
      const o = y * W + x;
      g[o] += by - ((g[o] * 31) >> 10);
    }
  }
}
const SCALE = (l, nest) => (l === 3 ? 128 : clip([128, 200, 150][l] - ((nest * (nest < 0 ? [900, 700, 420][l] : [80, 90, 40][l])) >> 8), 20, 2000));
function firstHalf(s) {
  const { g, t, low } = s;
  const u = s.u || (s.u = ints(W1 * H));
  half(g, low[0], u, W, H);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0, s.due += d;
  if (s.hush < 1500) { s.hush += d; if (s.hush >= 1500) { s.hush = 9999; for (let i = 0; i < W * H; i++) s.g[i] = -s.g[i]; } }
  else if (input && input.btnPressed && input.btnPressed[0]) s.hush = 0;
  if (s.due >= 32) s.due = Math.min(32, s.due - 32), grow(s);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 24 + i] * (256 - f) + LIGHT[l * 24 + 24 + i] * f) >> 8;
  for (let i = 0; i < 1024; i++) {
    const q = i * 7, j = (q >> 10) * 3, h = q & 1023;
    let c = 0;
    for (let z = 2; z >= 0; z--) c = (c << 8) | ((one(j + z) * (1024 - h) + one(j + 3 + z) * h) >> 10);
    s.tint[i] = c;
  }
}
export function draw(display, params) {
  const s = params.st, { g, tint } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const rings = s.k[2] < 0 ? 0 : 256 + ((s.k[2] * 1100) >> 8);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const at = (x, y) => g[clip(y, 0, H - 1) * W + clip(x, 0, W - 1)], row = (y) => at(x - 1, y) + 2 * at(x, y) + at(x + 1, y);
    let v = (row(y - 1) + 2 * row(y) + row(y + 1)) >> 4;
    if (s.hush < 1500) { const r = s.root[((x * 2 - 63) * (x * 2 - 63) + (y * 2 - 127) * (y * 2 - 127)) >> 6]; v = (v * (256 - 2 * ease(clip(((s.hush * 400) / 1500 - r | 0) * 4 + 0, 0, 256)))) >> 8; }
    let c = tint[clip((v >> 3) + 512, 0, 1023)];
    display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
  }
}
