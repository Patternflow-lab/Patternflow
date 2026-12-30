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
// @knobs Melt=0..1, Reach=0..4, Bend=0..1, Clocks=-1..1
// Buttons: K4 tap makes a patch of LEDs miss a beat
//
// Knob 1: melts it. At one end the rule is pushed hard, every LED wanders a little on each beat and the threads fray. At the other it is pushed less and leans more, a whole column long, and the pieces run together into tall soft bars
// Knob 2: how far down its column an LED listens. A few LEDs, and the panel lies in thin layers. All of the column, and it is a few wide bands laid over each other. In the middle the two pull alike and it breaks into blocks
// Knob 3: bends the rows and columns themselves, from straight to folded over
// Knob 4: strips that keep their own time. In the middle the beat runs down the whole panel in one line. To one side strips of rows fall out of step, one after another as the knob turns, and to the other side strips of columns do
// Tap K4 and a patch in the colour there is more of goes over to the other one in that same frame, and stays out of step from then on. Smaller patches do it by themselves every few beats
const W = 64, H = 128, N = W * H;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, -256], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const BEAT = 896; // 1024 to a second
const HARD = 3830, MILD = 3600; // the a of the rule at either end of K1, 2048 to one
const LOOSE = 120, TIGHT = 190; // and how much of an LED's number comes from the others there, of 256
const ALONG = [28, 26, 24, 20, 16, 21, 27, 34, 42], DOWN = [5, 7, 10, 16, 24, 31, 40, 51, 63]; // how many LEDs it listens to either way along the row and down the column, for each half turn of K2
const SWAY = 18, RIPPLE = 5, SWING = 20, LEAN = 32; // how far K3 moves a column, and in the finer wave, and a row, and more than any column goes
const SWEEP = 192, STILL = 24; // how long the beat takes to run down the panel, 256 to a beat, and how far K4 turns from the middle before the first strip parts
const AHEAD = 5; // beats the panel is ahead of the numbers that are kept
const INK = [[0, 14, 46, 49], [100, 31, 105, 93], [150, 92, 148, 123], [185, 215, 125, 109], [230, 230, 175, 152], [255, 245, 226, 209]]; // where each colour stands from low to high, and the colour

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), did: new Int32Array(4).fill(999999), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, beat: 0, wait: 3, half: false, rest: 999, pull: 0, near: 0, far: 0,
    base: new Int8Array(N), cur: new Int8Array(N), last: new Int8Array(N), next: new Int8Array(N), rule: new Int8Array(256), sum: new Int32Array(W),
    drop: new Int32Array(W), push: new Int32Array(H), late: new Int32Array(H + 2 * LEAN), clock: new Int32Array(H + W), when: new Int32Array(H + W), weft: new Int32Array(H), warp: new Int32Array(W), tone: new Uint32Array(256),
  };
  for (let i = 0, a = 0; i < 256; i++) {
    while (i > INK[a + 1][0]) a++;
    for (let z = 1; z < 4; z++) s.tone[i] |= (INK[a][z] + div((INK[a + 1][z] - INK[a][z]) * (i - INK[a][0]), INK[a + 1][0] - INK[a][0])) << (8 * z - 8);
  }
  for (let p = 0; p < N; p++) s.base[p] = deal(s, 255) - 127;
  for (let i = 0; i < H + 2 * LEAN; i++) s.late[i] = (SWEEP * i) >> 7;
  for (let i = 0, to = 0, n = 0, own = 0; i < H + W; i++) { // rows and then columns, a few to a strip. Every other strip is a beat behind, give or take
    if (i === H || i >= to) to = i + (i < H ? 5 + deal(s, 11) : 4 + deal(s, 7)), n++, own = (n & 1) * 256 + deal(s, 103);
    s.clock[i] = own, s.when[i] = STILL + ((((n * 159) & 255) * 13) >> 4);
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
  const { k } = s, a = HARD - ((k[0] * (HARD - MILD)) >> 8), at = min(7, k[1] >> 7), t = Math.abs(k[3]);
  s.pull = LOOSE + ((k[0] * (TIGHT - LOOSE)) >> 8);
  for (let i = 0; i < 256; i++) { const x = i - 128; s.rule[i] = max(-127, 127 - (div(a * x * x, 127) >> 11)); }
  s.near = ALONG[at] + (((ALONG[at + 1] - ALONG[at]) * (k[1] - 128 * at) + 64) >> 7), s.far = DOWN[at] + (((DOWN[at + 1] - DOWN[at]) * (k[1] - 128 * at) + 64) >> 7);
  s.near = max(3, s.near - ((3 * s.near * k[0]) >> 10)), s.far += ((63 - s.far) * k[0]) >> 8;
  for (let i = 0; i < W; i++) s.drop[i] = (k[2] * (SWAY * wave(i + 9, 64) + RIPPLE * wave(i + 40, 32)) + 32768) >> 16;
  for (let i = 0; i < H; i++) s.push[i] = (k[2] * SWING * wave(i, 128) + 32768) >> 16;
  for (let i = 0; i < H; i++) s.weft[i] = k[3] < 0 && t > s.when[i] ? s.clock[i] : 0;
  for (let i = 0; i < W; i++) s.warp[i] = k[3] > 0 && t > s.when[H + i] ? s.clock[H + i] : 0;
}

function step(s, from, to) { // one beat of the rule for every LED. The sums run along the row and down the columns, so a long stretch costs what a short one does
  const { next, rule, sum, near, far, pull } = s, row = div(65536, 2 * near + 1), col = div(65536, 2 * far + 1);
  for (let p = 0; p < N; p++) next[p] = rule[from[p] + 128];
  sum.fill(0);
  for (let q = -far; q < far; q++) { const r = (q & 127) * W; for (let c = 0; c < W; c++) sum[c] += next[r + c]; }
  for (let q = 0; q < H; q++) {
    const r = q * W, into = ((q + far) & 127) * W, out = ((q - far) & 127) * W;
    let u = 0;
    for (let c = -near; c < near; c++) u += next[r + (c & 63)];
    for (let c = 0; c < W; c++) {
      const v = sum[c] + next[into + c], t = next[r + c] * 256;
      u += next[r + ((c + near) & 63)];
      to[r + c] = (t + ((pull * (((u * row + v * col) >> 9) - t)) >> 8) + 128) >> 8;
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
  const { base, rule } = s, soft = big ? 0 : s.pull, kick = (s.k[0] * 48) >> 8;
  let high = 0, x = 0, y = 0;
  for (let p = 0; p < N; p++) if (base[p] > 63) high++;
  const more = 2 * high > N, off = Math.abs(2 * high - N) >> 6;
  for (let i = 0; i < 8; i++) { x = deal(s, W), y = deal(s, H); if ((base[y * W + x] > 63) === more) break; }
  let w = big ? 29 + 2 * deal(s, 8) : 13 + 2 * deal(s, 9) + (off >> 2), h = big ? 53 + 2 * deal(s, 16) : 21 + 2 * deal(s, 16) + (off >> 1);
  if (deal(s, 256) < s.k[0]) { if (deal(s, 2)) w = W; else h = H; } // the more it has melted, the more often a patch goes right across
  for (const of of [base, s.cur, s.last]) for (let q = 0; q < h; q++) for (let c = 0; c < w; c++) {
    const p = ((y + q - (h >> 1)) & 127) * W + ((x + c - (w >> 1)) & 63), v = rule[min(127, of[p] + kick) + 128];
    of[p] = v - ((v * soft) >> 9);
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, did } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  let moved = 0; // 1 for what only draw() reads, 2 for the rule
  for (let i = 0; i < 4; i++) { k[i] = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]); if (k[i] !== did[i]) did[i] = k[i], moved |= i > 1 ? 1 : 2; }
  if (moved) tune(s);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.beat += t, s.rest = min(999, s.rest + t);
  if (input && input.btnPressed && input.btnPressed[3] && s.rest > 400) s.rest = 0, miss(s, true);
  if (s.half && s.beat >= BEAT / 2) { s.half = false; if (--s.wait <= 0) s.wait = 1 + deal(s, 4), miss(s, false); }
  const on = s.beat >= BEAT;
  if (on) s.beat -= BEAT, s.half = true, step(s, s.base, s.base);
  if (moved & 2) ahead(s);
  else if (on) { const old = s.last; s.last = s.cur, s.cur = old, step(s, s.last, s.cur); }
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { cur, last, tone, drop, push, late, weft, warp } = s, now = 255 - div(s.beat * 256, BEAT);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const down = y - drop[x], v = down & 127, u = (x - push[v]) & 63, c = tone[((late[down + LEAN] + weft[v] + warp[u] + now) & 256 ? last : cur)[v * W + u] + 128];
    display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
  }
}
