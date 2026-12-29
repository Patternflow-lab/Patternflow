// ===== Patternflow pattern =====
// Title:   Detailed Balance
// Family:  kawasaki
// Idea:    The panel holds the same 8192 lights for as long as it runs, thirty-two of each of 256 weights, from a pale blue that weighs nothing through black to a pale gold that weighs the most. None is ever lit or put out. All a light can do is change places with another in its row or its column, up to eleven LEDs away: always when that takes the heavier one downhill, and now and then when it does not. The ground under them is one folded sheet cut into strips, every other strip half a fold out of step, so gold stands against blue wherever a strip ends. It sways, a second pull draws the dark lights together into one wide band that never stops climbing, and the lights are always on their way to where they ought to be
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 772, sheet 774. Lights that change places and never change in number are Kyozi Kawasaki's rule of 1966, how often one goes uphill is Nicholas Metropolis's of 1953, trading far off first and close by last is Donald Shell's way of sorting, of 1959, and a system is in detailed balance when every change is made as often backwards as forwards
// Round:   774
// ===============================
// @matrix 64x128
// @knobs Bend=-1..2, Folds=1..7, Strips=-1..2, Cells=0..1
// Buttons: K1 tap makes the two colours change places, and every light has to cross
// Knob 1: how far the ground is swung from side to side and which way the dark leans, from strips that stand straight to one long curl like the bands in agate
// Knob 2: how often the ground folds, from strips of one colour to arcs a few LEDs apart
// Knob 3: how many strips the sheet is cut into, from none, where it lies whole, to a comb of them
// Knob 4: how small the hollows are that the ground breaks up into, from one as wide as the panel to little cells
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, STEP = 33333, COLD = 25; // thirty steps a second, and how far uphill a light goes for every thirty-second of e that it is less likely to
const LOW = [-256, 256, -256, 0], HIGH = [512, 1792, 512, 256];
const SWING = [0, 40, 64, 92], WIND = [330, 330, 430, 700]; // K1's, how many half LEDs to each side, and how much of a swing goes by in two rows, 65536 to one
const FOLD = [300, 1700, 2700, 3500, 4300, 5100, 5800], TALL = [6000, 4300, 3700, 3400, 3200, 3000, 2800]; // K2's, how often the ground folds and how high it stands
const WIDE = [1500, 440, 256, 175, 125, 94, 72], LOOSE = [256, 256, 300, 400]; // K3's, how much wider every strip is than the one before it, 32 to an LED, and what K1 stretches that by, 256 to one, for a curl wants wide strips
const TILT = [-60, 12, 90, 200]; // K1's too, how many rows higher the dark band is at the right edge than at the left
const LAP = [184, 184, 80, 30], FINE = [256, 256, 256, 220, 180, 140, 110], EASE = [256, 256, 200, 160, 130, 110, 96]; // the finer the picture the slower it goes, or the lights would never catch up: the swing under K1 and K3, the turning under K2
const GOLD = [0, 0, 0, 14, 5, 0, 132, 62, 6, 246, 176, 66, 255, 244, 212], BLUE = [0, 0, 0, 2, 2, 22, 14, 22, 160, 76, 108, 252, 206, 220, 255]; // from a light of middling weight, which is black, to the heaviest and the lightest
const { floor, min, max, imul, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - i * 256)) >> 8); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const roll = (s) => (s.dice = (imul(s.dice, 1664525) + 1013904223) | 0);
const shuffle = (s, t, n) => { for (let i = n - 1; i > 0; i--) { const j = floor(((roll(s) >>> 16) * (i + 1)) / 65536), v = t[i]; t[i] = t[j], t[j] = v; } };
export function setup(params) {
  const ints = (n) => new Int32Array(n), bytes = (n) => new Uint8Array(n);
  const s = params.st = { sine: ints(256), odds: ints(320), gold: bytes(384), blue: bytes(384), light: bytes(N), a: bytes(N), b: bytes(N), hill: new Int16Array(33 * 65), pit: ints(268), lean: ints(33), lap: 20000, strip: bytes(160), k: ints(4), want: ints(4), first: 1, us: 0, turn: 3000, drift: 0, sway: 0, beat: 0, climb: 0, over: 0, tick: 0, busy: 0, dice: floor(Math.random() * 4294967296) | 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = floor((x * 16772163 - y * 411733) / 16777216);
    y = floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0, e = 65535, m = 0; i < 256; i++) { // how far uphill each roll of the dice lets a light go
    while (e > 65408 - i * 256) e = floor((e * 63520) / 65536), m++;
    s.odds[i] = -m * COLD - 1;
  }
  shuffle(s, s.odds, 256);
  for (let i = 0; i < 64; i++) s.odds[256 + i] = s.odds[i];
  for (let i = 0; i < 128; i++) for (let z = 0; z < 3; z++) {
    const j = (i >> 5) * 3 + z, f = i & 31;
    s.gold[i * 3 + z] = GOLD[j] + (((GOLD[j + 3] - GOLD[j]) * f) >> 5), s.blue[i * 3 + z] = BLUE[j] + (((BLUE[j + 3] - BLUE[j]) * f) >> 5);
  }
  for (let i = 0; i < N; i++) s.light[i] = i & 255; // these are the lights there are
  shuffle(s, s.light, N);
}
/** The ground, at every other LED. Heavy lights go to where it is high in this table, which is downhill. The pit is for the dark ones. */
function lay(s) {
  const { k, hill, pit, strip } = s, c = wave(s, s.turn + 16384), n = wave(s, s.turn), fold = pick(FOLD, k[1] - 256), tall = pick(TALL, k[1] - 256), px = wave(s, s.sway) >> 10, py = wave(s, s.sway * 3 + 9000) >> 9;
  const swing = pick(SWING, k[0] + 256), wind = pick(WIND, k[0] + 256), wide = (pick(WIDE, (k[2] + 256) * 2) * pick(LOOSE, k[0] + 256)) >> 8;
  for (let i = 0, n = 0, end = wide; i < 94; i++) { // the narrowest strip has its middle here, and to both sides of it they get wider
    while (i * 32 >= end) end += wide * (++n + 1);
    strip[66 + i] = n & 1; if (i < 66) strip[65 - i] = n & 1;
  }
  const grid = max(0, k[3] - 15), cells = min(256, grid * 9), keep = 256 - ((cells * 240) >> 8), deep = (cells * 5000) >> 8, across = 1300 + ((grid * 4700) >> 8), up = (across * 5) >> 3;
  for (let r = 0; r < 65; r++) {
    const y = 4 * r - 111 - py, B = (r - 28) * up, to = (wave(s, r * wind + s.lap) * swing) >> 14;
    for (let q = 0; q < 33; q++) {
      const u = 4 * q - 64 + to, x = u - px, saddle = (x * y * c + ((y * y - x * x) >> 1) * n) >> 14, A = (q - 16) * across;
      const ground = (wave(s, ((saddle * fold) >> 8) + s.drift + strip[(u >> 1) + 78] * 32768) * tall) >> 14, board = cells ? ((wave(s, A + B + s.sway * 9) + wave(s, B - A + s.drift * 5)) * deep) >> 15 : 0;
      hill[r * 33 + q] = ((ground * keep) >> 8) + board;
    }
  }
  const tilt = pick(TILT, k[0] + 256);
  for (let q = 0; q < 33; q++) s.lean[q] = ((q * tilt) >> 5) & 127; // the band comes round again every 128 rows
  for (let y = 0; y < 268; y++) pit[y] = (wave(s, (y - 72) * 512 + s.climb) * 12000) >> 14; // one over the height of the panel
}
/** Every LED is paired with the one so far to its right or below, and each pair may change places once. */
function trade(s, far, down, odd) {
  const { light, hill, odds, pit } = s;
  for (let b = down ? odd * far : 0; b < (down ? H - far : H); b += down ? 2 * far : H) for (let y = b; y < (down ? min(b + far, H - far) : H); y++) {
    const cut = roll(s) >>> 24, here = (y >> 1) * 33, there = down ? ((y + far + (far === 1)) >> 1) * 33 : here;
    for (let e = down ? 0 : ((odd + y) & 1) * far; e < (down ? W : W - far); e += down ? W : 2 * far) for (let x = e; x < (down ? W : min(e + far, W - far)); x++) {
      const i = y * W + x, j = down ? i + far * W : i + far, p = light[i], q = light[j], g = x >> 1, h = down ? g : (x + far + (far === 1)) >> 1;
      const slope = hill[there + h] - hill[here + g], at = y + s.lean[g], sink = pit[down ? at + far : y + s.lean[h]] - pit[at];
      if ((p - q) * slope + (abs(p - 128) - abs(q - 128)) * sink > odds[cut + x]) light[i] = q, light[j] = p;
    }
  }
}
/** Far away first and close by last. The distances change from step to step, or lights would only ever meet the same few. */
function trades(s) {
  s.tick = (s.tick + 1) & 1023;
  const o = s.tick & 1, u = (s.tick >> 1) & 1, v = (s.tick >> 2) & 1;
  trade(s, v ? 7 : 11, 1, o), trade(s, u ? 5 : 9, 0, o), trade(s, v ? 4 : 5, 1, o), trade(s, v ? 2 : 3, 1, o), trade(s, v ? 2 : 3, 0, o), trade(s, 1, 1, o), trade(s, 1, 0, o);
}
function step(s) {
  const { k, want, light, a, b } = s;
  s.busy = max(0, s.busy - 1);
  for (let i = 0; i < 4; i++) { if (want[i] !== k[i]) s.busy = 12; k[i] += clip(want[i] - k[i], -32, 32); }
  s.beat = (s.beat + 180) & 65535, s.sway = (s.sway + 46) & 65535, s.drift = (s.drift + 220 + (s.over ? 2048 : 0)) & 65535, s.climb = (s.climb + 240) & 65535;
  s.turn = (s.turn + (((48 + (max(0, wave(s, s.beat)) >> 6)) * pick(EASE, k[1] - 256)) >> 8)) & 65535;
  s.lap = (s.lap + ((pick(LAP, k[0] + 256) * pick(FINE, (k[2] + 256) * 2)) >> 8)) & 65535;
  if (s.over) s.over--, s.busy = 12;
  lay(s), trades(s);
  const t = s.tick * 5, soft = s.busy ? 3 : 4, all = (1 << soft) - 1;
  for (let i = 0; i < N; i++) { // what an LED shows follows the light it holds, a sixteenth of the way in a step and an eighth while a knob turns, or it would flicker
    const v = light[i], o = (i * 5 + (i >> 6) * 3 + t) & all;
    a[i] += ((v > 127 ? v - 128 : 0) - a[i] + o) >> soft, b[i] += ((v > 127 ? 0 : 127 - v) - b[i] + o) >> soft;
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (s.first) { // it opens with the lights already where the ground wants them
    lay(s);
    for (let n = 0; n < 24; n++) trades(s);
    for (let i = 0; i < N; i++) s.a[i] = max(0, s.light[i] - 128), s.b[i] = max(0, 127 - s.light[i]);
  }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.over = 16;
  s.us += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const { a, b, gold, blue } = params.st;
  for (let i = 0; i < N; i++) {
    const p = a[i] * 3, q = b[i] * 3;
    display.setPixel(i & 63, i >> 6, min(255, gold[p] + blue[q]), min(255, gold[p + 1] + blue[q + 1]), min(255, gold[p + 2] + blue[q + 2]));
  }
}
