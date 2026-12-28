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
// @knobs Nest=-1..1, Share=0..4, Depth=-1..1, Tint=0..1
// Buttons: K1 tap turns the light inside out. A dark line opens from the middle, and behind it the two lights have changed places
//
// Knob 1: how many sizes live inside each other. All the way down there is almost only the broadest, in a few smooth bodies, and all the way up every body is full of finer ones
// Knob 2: which of the two lights has more of the panel. In the middle they share it, and at either end one is a sea and the other islands in it
// Knob 3: how deep it looks. All the way down the two lights lie flat against each other, and all the way up a lamp stands to one side and the bodies turn into folds
// Knob 4: the light. Violet and sea glass, blue and apricot, garnet and ice, teal and rose, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, W1 = 32, H1 = 64, N1 = W1 * H1, SIZES = 4;
const LIGHT = [ // the crest of one light, its body, its edge and the dark between, then the edge, body, bright and crest of the other
  170, 100, 255, 92, 6, 190, 26, 0, 62, 0, 0, 0, 0, 44, 84, 0, 146, 160, 110, 236, 186, 255, 255, 232,
  90, 150, 255, 8, 40, 190, 4, 0, 54, 0, 0, 0, 84, 0, 60, 220, 50, 60, 255, 170, 100, 255, 248, 222,
  255, 96, 110, 160, 0, 44, 46, 0, 22, 0, 0, 0, 0, 30, 80, 0, 110, 200, 120, 220, 250, 250, 255, 255,
  96, 216, 190, 0, 92, 104, 0, 26, 44, 0, 0, 0, 60, 0, 40, 196, 20, 92, 255, 140, 150, 255, 244, 226,
  140, 140, 150, 58, 58, 66, 16, 16, 20, 0, 0, 0, 34, 34, 40, 120, 120, 126, 206, 206, 208, 255, 255, 250,
];
const PUSH = [120, 160, 212, 284], HOUR = [3900, 3170, 2710, 2290], ALONG = [1284, -960, 552, -360], DOWN = [720, 1020, -900, -660]; // for each size, the finest first, how hard it pushes, how fast its hour comes round, and which way that drifts
const CALM = [480, 400, 240, 128], FEWER = [1200, 900, 360, 0], MORE = [300, 240, 110, 0]; // how restless each size is taken to be, and what K1 adds and takes away
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n), shorts = (n) => new Int16Array(n);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => s.sin[(a >> 6) & 1023];
const roll = (s) => (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0);
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, due: 0, k: Int32Array.of(0, 512, 0, 15), first: 1, lit: -1, hush: 9999, seed: 0, sin: shorts(1024), root: shorts(320), tint: ints(1024), g: shorts(W * H), low: [], e: [], a: shorts(N1), b: shorts(N1), c: shorts(N1 >> 2), d: shorts(N1 >> 2), sum: ints(W), line: [], soft: [shorts(W), shorts(W), shorts(W)] };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0, r = 0; i < 320; i++) { while (r * r < i * 256) r++; s.root[i] = r; } // four to an LED
  for (let l = 0; l < SIZES; l++) s.e.push(shorts(N1)), s.line.push(ints(W1));
  for (let l = 0; l <= SIZES; l++) s.low.push(shorts(N1 >> (l * 2)));
  s.seed = Math.floor(Math.random() * 4294967296);
  s.ms = roll(s) >>> 12;
  for (let i = 0; i < W * H; i++) s.g[i] = (roll(s) >>> 20) - 2048;
  for (let i = 0; i < 80; i++) s.ms += 33, grow(s); // it has been going for a while
}
function half(s, a, b, w, h) { // an average of each four and a little of their neighbours. The sides of the panel are mirrors
  const c = s.sum, m = w >> 1;
  for (let y = 0; y < h; y += 2) {
    const r = y * w, p = y ? r - w : r, q = r + w, n = y < h - 2 ? q + w : q, o = (y >> 1) * m;
    for (let x = 0; x < w; x++) c[x] = a[p + x] + 3 * (a[r + x] + a[q + x]) + a[n + x];
    for (let x = 0; x < m; x++) { const j = x * 2; b[o + x] = (c[j ? j - 1 : 0] + 3 * (c[j] + c[j + 1]) + c[x < m - 1 ? j + 2 : j + 1] + 32) >> 6; }
  }
}
function twice(a, b, w, h) { // and back up again, smoothly
  for (let y = 0; y < h * 2; y++) {
    const r = (y >> 1) * w, q = clip((y >> 1) + (y & 1) * 2 - 1, 0, h - 1) * w, o = y * w * 2;
    let l = 3 * a[r] + a[q], c = l;
    for (let x = 0; x < w; x++) { const n = x < w - 1 ? 3 * a[r + x + 1] + a[q + x + 1] : c; b[o + x * 2] = (3 * c + l + 8) >> 4, b[o + x * 2 + 1] = (3 * c + n + 8) >> 4, l = c, c = n; }
  }
}
function grow(s) {
  const { g, low, e, line } = s, nest = s.k[0], share = ((s.k[1] - 512) * 210) >> 8;
  half(s, g, low[0], W, H);
  for (let l = 0; l < SIZES; l++) half(s, low[l], low[l + 1], W1 >> l, H1 >> l);
  const way = 8192 + ((sine(s, turn(s, 330)) * 6500) >> 14), bx = (sine(s, way + 16384) * 1400) >> 14, by = (sine(s, way) * 1400) >> 14, tide = turn(s, 900); // a slow tide under the broadest size, so it never settles into level bands
  let was = low[0], up = s.a;
  for (let l = 0; l < SIZES; l++) { // what a size makes of a place is how far its own average stands above the next one up
    let from = low[l + 1];
    for (let j = l; j >= 0; j--) { const to = j === 0 ? up : j & 1 ? s.c : s.d; twice(from, to, W1 >> (j + 1), H1 >> (j + 1)), from = to; }
    const calm = CALM[l] + ((nest < 0 ? -nest * FEWER[l] : -nest * MORE[l]) >> 8), hour = turn(s, HOUR[l]) + l * 21000, mine = e[l], far = l === SIZES - 1 ? 260 : 0;
    for (let y = 0, i = 0; y < H1; y++) for (let x = 0; x < W1; x++, i++) {
      const w = (calm * (270 + ((sine(s, hour + x * ALONG[l] + y * DOWN[l]) * 230) >> 14))) >> 8, pull = far ? (sine(s, x * bx + y * by + tide) * far) >> 14 : 0;
      mine[i] = clip(((was[i] - up[i] + pull + share) * w) >> 7, -32767, 32767);
    }
    was = up, up = up === s.a ? s.b : s.a;
  }
  for (let y = 0; y < H; y++) { // and every LED does what the calmest size says
    const r = (y >> 1) * W1, q = clip((y >> 1) + (y & 1) * 2 - 1, 0, H1 - 1) * W1, o = y * W;
    for (let l = 0; l < SIZES; l++) for (let x = 0; x < W1; x++) line[l][x] = 3 * e[l][r + x] + e[l][q + x];
    for (let x = 0; x < W; x++) {
      const c = x >> 1, d = clip(c + (x & 1) * 2 - 1, 0, W1 - 1);
      let best = 1 << 30, by = 0;
      for (let l = 0; l < SIZES; l++) { const v = 3 * line[l][c] + line[l][d], a = v < 0 ? -v : v; if (a < best) best = a, by = v < 0 ? -PUSH[l] : PUSH[l]; }
      g[o + x] += by - ((g[o + x] * 42) >> 10);
    }
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0, s.due += d;
  if (s.hush < 1500) {
    s.hush += d;
    if (s.hush >= 1500) { s.hush = 9999; for (let i = 0; i < W * H; i++) s.g[i] = -s.g[i]; } // the line is off the panel, and what it showed is so
  } else if (input && input.btnPressed && input.btnPressed[0]) s.hush = 0;
  if (s.due >= 32) s.due = Math.min(31, s.due - 32), grow(s);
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
function smooth(s, y, to) { // one line of heights, each LED with its neighbours
  const { g, sum } = s, r = y * W, p = y ? r - W : r, n = y < H - 1 ? r + W : r;
  for (let x = 0; x < W; x++) sum[x] = g[p + x] + 2 * g[r + x] + g[n + x];
  for (let x = 0; x < W; x++) to[x] = (sum[x ? x - 1 : 0] + 2 * sum[x] + sum[x < W - 1 ? x + 1 : x]) >> 4;
}
export function draw(display, params) {
  const s = params.st, { tint, soft, root } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const deep = Math.max(0, s.k[2]), flat = Math.max(0, -s.k[2]), high = 256 - ((deep * 150) >> 8), slope = (deep * 340) >> 8, open = div(s.hush * 400, 1500);
  smooth(s, 0, soft[1]), soft[0].set(soft[1]);
  for (let y = 0; y < H; y++) {
    const p = soft[y % 3], r = soft[(y + 1) % 3], n = soft[(y + 2) % 3];
    if (y < H - 1) smooth(s, y + 1, n); else n.set(r);
    for (let x = 0; x < W; x++) {
      let v = r[x];
      if (deep) v = (v * high + (((r[x < W - 1 ? x + 1 : x] - r[x ? x - 1 : 0]) * 5 + (n[x] - p[x]) * 6) >> 3) * slope) >> 8; // the side of a fold that faces the lamp
      if (flat) v += ((clip(v * 8, -3400, 3400) - v) * flat) >> 8;
      if (s.hush < 1500) v = (v * (256 - 2 * ease(clip((open - root[((x * 2 - 63) * (x * 2 - 63) + (y * 2 - 127) * (y * 2 - 127)) >> 6]) * 4, 0, 256)))) >> 8;
      const c = tint[clip(((v * 100) >> 10) + 512, 0, 1023)];
      display.setPixel(x, y, c & 255, (c >> 8) & 255, c >> 16);
    }
  }
}
