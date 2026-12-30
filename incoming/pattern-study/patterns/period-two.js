// ===== Patternflow pattern =====
// Title:   Period Two
// Family:  coupledmap
// Idea:    Every LED holds one number. On each beat it puts that number through 1 - a x x and then leans towards the average of the LEDs along its own row and its own column. Pushed this hard the rule never settles, but it swings high and low by turns, and that swing is what the panel shows: green where it is low and peach where it is high, and on the next beat the other way round. Neighbours along a row or a column pull each other into step, so blocks and threads come out that nobody draws
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 794, sheet 796. The coupled map lattice is Kunihiko Kaneko's, from 1984. His maps lean on their nearest neighbours, and these on a whole stretch of the row and the column. From memory
// Round:   796
// ===============================
// @matrix 64x128
// @knobs Melt=0..1, Zoom=0..4, Bend=0..1, Clocks=-1..1
// Buttons: K4 tap makes a patch of LEDs miss a beat
//
// Knob 1: melts it. At one end the rule is pushed hard, every LED wanders a little on each beat and the threads fray. At the other it is pushed less and leans more, a whole column long, and the pieces run together into tall soft bars
// Knob 2: how far off it is looked at. Close up, a few threads fill the panel. From far off the numbers go round and join at the edges, so it comes back again and again like a printed cloth, and each width hangs half a length lower than the one beside it
// Knob 3: bends the rows and columns themselves, from straight to folded over
// Knob 4: strips that keep their own time. In the middle the beat runs down the whole panel in one line. To one side strips of rows fall out of step, one after another as the knob turns, and to the other side strips of columns do
// Tap K4 and a patch in the colour there is more of goes over to the other one in that same frame, and stays out of step from then on. The next one lands across from it. One beat can only be missed once, so a second tap inside the same beat does nothing. Smaller patches do it by themselves every few beats
const W = 64, H = 128, N = W * H;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, -256], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const BEAT = 896; // 1024 to a second
const HARD = 3830, MILD = 3600; // the a of the rule at either end of K1, 2048 to one
const LOOSE = 120, TIGHT = 190; // and how much of an LED's number comes from the others there, of 256
const ALONG = 16, DOWN = 24; // how many LEDs it listens to either way along the row and down the column
const SCALE = [72, 96, 130, 182, 256, 308, 368, 436, 512]; // how far apart two LEDs next to each other look, for each half turn of K2, 256 to one
const SWAY = 18, RIPPLE = 5, SWING = 20, LEAN = 32; // how far K3 moves a column, and in the finer wave, and a row, and more than any of them goes
const DEEP = H + 2 * LEAN; // the rows of the panel and what K3 can bring in from beyond them
const SWEEP = 192, STILL = 24; // how long the beat takes to run down the panel, 256 to a beat, and how far K4 turns from the middle before the first strip parts
const AHEAD = 3; // beats the panel is ahead of the numbers that are kept
const INK = [[0, 14, 46, 49], [100, 31, 105, 93], [150, 92, 148, 123], [166, 215, 125, 109], [230, 230, 175, 152], [255, 245, 226, 209]]; // where each colour stands from low to high, and the colour

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), did: new Int32Array(4).fill(999999), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, beat: 0, wait: 3, half: false, spot: 0, spent: false, owed: 0, rest: 999, pull: 0, near: 0, far: 0, scale: 256,
    base: new Int8Array(N), cur: new Int8Array(N), last: new Int8Array(N), next: new Int8Array(N), rule: new Int8Array(256), sum: new Int32Array(W),
    clock: new Int32Array(H + W), when: new Int32Array(H + W), drop: new Int32Array(W), fall: new Int32Array(W), push: new Int32Array(DEEP), down: new Int32Array(DEEP), row: new Int32Array(H), late: new Int32Array(H), col: new Int32Array(W), side: new Int32Array(W), tone: new Uint32Array(256),
  };
  for (let i = 0, a = 0; i < 256; i++) {
    while (i > INK[a + 1][0]) a++;
    for (let z = 1; z < 4; z++) s.tone[i] |= (INK[a][z] + div((INK[a + 1][z] - INK[a][z]) * (i - INK[a][0]), INK[a + 1][0] - INK[a][0])) << (8 * z - 8);
  }
  for (let p = 0; p < N; p++) s.base[p] = deal(s, 255) - 127;
  for (let i = 0, to = 0, n = 0, own = 0; i < H + W; i++) { // rows and then columns, a few to a strip. Every other strip is a beat behind, give or take
    if (i === H || i >= to) to = i + (i < H ? 5 + deal(s, 11) : 4 + deal(s, 7)), n++, own = (n & 1) * 256 + deal(s, 103);
    const q = (n * 159) & 255;
    s.clock[i] = own, s.when[i] = STILL + ((q * (q + 256) * 13) >> 13);
  }
  tune(s);
  for (let i = 0; i < 24; i++) step(s, s.base, s.base);
  for (let i = 0; i < 5; i++) miss(s, false);
  for (let i = 0; i < 6; i++) step(s, s.base, s.base);
  ahead(s);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 65535) * n) >>> 16; }; // chance, from 0 to n - 1

const wave = (i, n) => { const h = n >> 1, a = i % n, b = a % h, w = div(1024 * b * (h - b), h * h); return a < h ? w : -w; }; // round once in n, from -256 to 256

function tune(s) { // what the knobs stand for
  const { k } = s, a = HARD - ((k[0] * (HARD - MILD)) >> 8), z = div(((k[1] * 5) >> 8) * 256, 5), at = min(7, z >> 7), t = Math.abs(k[3]); // K2 goes in 20 steps. Without them a fine thread turned over in every frame of the way
  s.pull = LOOSE + ((k[0] * (TIGHT - LOOSE)) >> 8);
  for (let i = 0; i < 256; i++) { const x = i - 128; s.rule[i] = max(-127, 127 - (div(a * x * x, 127) >> 11)); }
  s.near = ALONG - ((3 * ALONG * k[0]) >> 10), s.far = DOWN + (((63 - DOWN) * k[0]) >> 8);
  s.scale = SCALE[at] + (((SCALE[at + 1] - SCALE[at]) * (z - 128 * at) + 64) >> 7);
  const size = min(256, s.scale); // from far off the folds stay as deep as they are, or K2 and K3 together would send too many threads over one LED
  for (let i = 0; i < W; i++) {
    const lean = -((k[2] * (SWAY * wave(i + 9, 64) + RIPPLE * wave(i + 40, 32)) + 32768) >> 16);
    s.col[i] = 32 + (((i - 32) * s.scale) >> 8), s.drop[i] = LEAN + lean, s.fall[i] = ((lean * size) >> 8) + (s.col[i] & 64), // the next width over hangs half a length lower
    s.side[i] = k[3] > 0 && t > s.when[H + i] ? s.clock[H + i] : 0;
  }
  for (let i = 0; i < H; i++) s.row[i] = 64 + (((i - 64) * s.scale) >> 8), s.late[i] = k[3] < 0 && t > s.when[i] ? s.clock[i] : 0;
  for (let i = 0; i < DEEP; i++) s.down[i] = (SWEEP * i) >> 7, s.push[i] = (-((k[2] * SWING * wave((i + 96) & 127, 128) + 32768) >> 16) * size) >> 8;
}

function step(s, from, to) { // one beat of the rule for every LED. The sums run along the row and down the columns, so a long stretch costs what a short one does
  const { next, rule, sum, near, far, pull } = s, own = (256 - pull) << 8, row = div(pull << 7, 2 * near + 1), col = div(pull << 7, 2 * far + 1); // what each counts for, 65536 in all
  for (let p = 0; p < N; p++) next[p] = rule[from[p] + 128];
  sum.fill(0);
  for (let q = -far; q < far; q++) { const r = (q & 127) * W; for (let c = 0; c < W; c++) sum[c] += next[r + c]; }
  for (let q = 0; q < H; q++) {
    const r = q * W, into = ((q + far) & 127) * W, out = ((q - far) & 127) * W;
    let u = 0;
    for (let c = -near; c < near; c++) u += next[r + (c & 63)];
    for (let c = 0; c < W; c++) {
      const v = sum[c] + next[into + c];
      u += next[r + ((c + near) & 63)];
      to[r + c] = (next[r + c] * own + u * row + v * col + 32768) >> 16;
      sum[c] = v - next[out + c], u -= next[r + ((c - near) & 63)];
    }
  }
}

function ahead(s) { // the last two beats again from the numbers kept, so that a knob shows in the frame it is turned
  s.last.set(s.base);
  for (let i = 1; i < AHEAD; i++) step(s, s.last, s.last);
  step(s, s.last, s.cur);
}

function miss(s, big) { // a patch takes one beat more than the rest
  const { base, rule } = s, soft = big ? 0 : s.pull, kick = (s.k[0] * 48) >> 8, seen = min(256, s.scale);
  let high = 0, x = 0, y = 0, q = 0;
  for (let p = 0; p < N; p++) if (base[p] > 63) high++;
  const more = 2 * high > N, off = Math.abs(2 * high - N) >> 6;
  for (let i = 0; i < 8; i++) { x = 32 + (((deal(s, W) - 32) * seen) >> 8), q = big ? (s.spot + 48 + deal(s, 33)) & 127 : deal(s, H), y = 64 + (((q - 64) * seen) >> 8); if ((base[y * W + x] > 63) === more) break; }
  if (big) s.spot = q;
  let w = big ? 25 + 2 * deal(s, 6) : 13 + 2 * deal(s, 9) + (off >> 2), h = big ? 45 + 2 * deal(s, 12) : 21 + 2 * deal(s, 16) + (off >> 1);
  if (!big && deal(s, 256) < s.k[0]) { if (deal(s, 2)) w = W; else h = H; } // the more it has melted, the more often a patch goes right across
  for (const of of [base, s.cur, s.last]) for (let q = 0; q < h; q++) for (let c = 0; c < w; c++) {
    const p = ((y + q - (h >> 1)) & 127) * W + ((x + c - (w >> 1)) & 63), v = rule[min(127, of[p] + kick) + 128];
    of[p] = v - ((v * soft) >> 9);
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, did } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  let moved = 0; // 1 for what only draw() reads, 2 for the rule
  for (let i = 0; i < 4; i++) { k[i] = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]); if (k[i] !== did[i]) did[i] = k[i], moved |= i ? 1 : 2; }
  if (moved) tune(s);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.beat += t, s.rest = min(999, s.rest + t);
  if (input && input.btnPressed && input.btnPressed[3] && s.rest > 400 && !s.spent) s.rest = 0, s.spent = true, miss(s, true);
  if (s.half && s.beat >= BEAT / 2) { s.half = false; if (--s.wait <= 0 && !s.spent) s.wait = 1 + deal(s, 4), miss(s, false); }
  if (s.beat >= BEAT) { // a beat that falls in with a turn of K1 leaves the rest of it for the next frame
    const old = s.last;
    s.beat -= BEAT, s.half = true, s.spent = false, s.owed = moved & 2, step(s, s.base, s.base), s.last = s.cur, s.cur = old, step(s, s.last, s.cur);
  } else if ((moved | s.owed) & 2) s.owed = 0, ahead(s);
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { cur, last, tone, drop, fall, push, down, row, late, col, side } = s, now = 255 - div(s.beat * 256, BEAT);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const j = y + drop[x], v = (row[y] + fall[x]) & 127, u = (col[x] + push[j]) & 63, c = tone[((down[j] + late[v] + side[u] + now) & 256 ? last : cur)[v * W + u] + 128];
    display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
  }
}
