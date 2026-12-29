// ===== Patternflow pattern =====
// Title:   Detailed Balance
// Family:  exchange
// Idea:    The panel holds the same 8192 lights for as long as it runs, thirty-two of each of 256 weights, from a pale blue that weighs nothing through black to a pale gold that weighs the most. None is ever lit or put out. All a light can do is change places with another in its row or its column, up to nine LEDs away: always when that takes the heavier one downhill, and now and then when it does not. The ground under them is one bent sheet cut into seven strips, each wider than the last and each half a fold out of step with it, so gold stands beside blue wherever a strip ends, and a second pull draws the dark lights together into one wide band that never stops climbing
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 772, sheet 774. Lights that change places and never change in number are Kyozi Kawasaki's rule of 1966, how often one goes uphill is Nicholas Metropolis's of 1953, trading far off first and close by last is Donald Shell's way of sorting, of 1959, and a system is in detailed balance when every change is made as often backwards as forwards
// Round:   774
// ===============================
// @matrix 64x128
// @knobs Join=0..3, Folds=0..6, Dark=-1..2, Cells=0..1
// Buttons: K1 tap makes the two colours change places, and every light has to cross
// Knob 1: how far the seven strips have slid back into step, from stripes to one bent sheet across the whole panel
// Knob 2: how often the sheet folds, from hardly at all, where the strips stand straight, to a dozen times down the panel
// Knob 3: where the dark lights go: nowhere of their own, then into one wide band, then between the rungs of a ladder
// Knob 4: how small the hollows are that the ground breaks up into, from one as wide as the panel to little cells
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, STEP = 33333, COLD = 25; // thirty steps a second, and how far uphill a light goes for every thirty-second of e that it is less likely to
const LOW = [0, 0, -256, 0], HIGH = [768, 1536, 512, 256];
const FAR = [1, 3, 5, 9]; // how many LEDs away a light may change places, the far ones first
const EDGE = [1, 3, 6, 10, 15, 22]; // where a strip ends, two LEDs to one
const FOLD = [300, 1000, 2200, 3200, 4400, 5700, 7200], TALL = [6000, 5000, 4300, 3800, 3300, 3000, 2800]; // K2's, how often the ground folds and how high it stands
const DARK = [0, 9000, 9000, 6500], RUNG = [512, 512, 1300, 3000]; // K3's, how deep the pit is that the dark lies in, and how close one is to the next, 65536 LEDs to one
const GOLD = [0, 0, 0, 46, 20, 2, 178, 98, 14, 248, 194, 92, 255, 246, 218], BLUE = [0, 0, 0, 8, 8, 70, 28, 40, 206, 98, 128, 255, 214, 224, 255]; // from a light of middling weight, which is black, to the heaviest and the lightest
const { floor, min, max, imul, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - i * 256)) >> 8); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const roll = (s) => (s.dice = (imul(s.dice, 1664525) + 1013904223) | 0);
const shuffle = (s, t, n) => { for (let i = n - 1; i > 0; i--) { const j = floor(((roll(s) >>> 16) * (i + 1)) / 65536), v = t[i]; t[i] = t[j], t[j] = v; } };
export function setup(params) {
  const ints = (n) => new Int32Array(n), bytes = (n) => new Uint8Array(n);
  const s = params.st = { sine: ints(256), odds: ints(320), gold: bytes(384), blue: bytes(384), light: bytes(N), a: bytes(N), b: bytes(N), hill: new Int16Array(33 * 65), pit: ints(152), strip: ints(33), k: ints(4), want: ints(4), first: 1, us: 0, turn: 3000, drift: 0, sway: 0, beat: 0, climb: 0, over: 0, tick: 0, dice: floor(Math.random() * 4294967296) | 0 };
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
  for (let q = 0, n = 0; q < 33; q++) { if (q === EDGE[n]) n++; s.strip[q] = n; }
  for (let i = 0; i < 128; i++) for (let z = 0; z < 3; z++) {
    const j = (i >> 5) * 3 + z, f = i & 31;
    s.gold[i * 3 + z] = GOLD[j] + (((GOLD[j + 3] - GOLD[j]) * f) >> 5), s.blue[i * 3 + z] = BLUE[j] + (((BLUE[j + 3] - BLUE[j]) * f) >> 5);
  }
  for (let i = 0; i < N; i++) s.light[i] = i & 255; // these are the lights there are
  shuffle(s, s.light, N);
}
/** The ground, at every other LED. Heavy lights go to where it is high in this table, which is downhill. The pit is for the dark ones. */
function lay(s) {
  const { k, hill, pit, strip } = s, c = wave(s, s.turn + 16384), n = wave(s, s.turn), fold = pick(FOLD, k[1]), tall = pick(TALL, k[1]), px = wave(s, s.sway) >> 10, py = wave(s, s.sway * 3 + 9000) >> 9;
  const slip = floor(((768 - k[0]) * 128) / 3); // how far out of step a strip is with the one beside it, half a fold at the most
  const grid = max(0, k[3] - 15), cells = min(256, grid * 5), keep = 256 - ((cells * 240) >> 8), deep = (cells * 5000) >> 8, across = 1000 + ((grid * 4900) >> 8), up = (across * 5) >> 3;
  for (let r = 0; r < 65; r++) {
    const y = 4 * r - 111 - py, B = (r - 28) * up;
    for (let q = 0; q < 33; q++) {
      const x = 4 * q - 63 - px, saddle = (x * y * c + ((y * y - x * x) >> 1) * n) >> 14, A = (q - 16) * across;
      const ground = (wave(s, ((saddle * fold) >> 8) + s.drift + slip * (strip[q] - 4)) * tall) >> 14, board = cells ? ((wave(s, A + B + s.sway * 9) + wave(s, B - A + s.drift * 5)) * deep) >> 15 : 0;
      hill[r * 33 + q] = ((ground * keep) >> 8) + board;
    }
  }
  const dark = pick(DARK, k[2] + 256), rung = pick(RUNG, k[2] + 256);
  for (let y = 0; y < 152; y++) pit[y] = (wave(s, (y - 72) * rung + s.climb) * dark) >> 14;
}
/** Every LED is paired with the one so far to its right or below, and each pair may change places once. */
function trade(s, far, down, odd) {
  const { light, hill, odds, pit, strip } = s;
  for (let b = down ? odd * far : 0; b < (down ? H - far : H); b += down ? 2 * far : H) for (let y = b; y < (down ? min(b + far, H - far) : H); y++) {
    const cut = roll(s) >>> 24, here = (y >> 1) * 33, there = down ? ((y + far + (far === 1)) >> 1) * 33 : here;
    for (let e = down ? 0 : ((odd + y) & 1) * far; e < (down ? W : W - far); e += down ? W : 2 * far) for (let x = e; x < (down ? W : min(e + far, W - far)); x++) {
      const i = y * W + x, j = down ? i + far * W : i + far, p = light[i], q = light[j], g = x >> 1, h = down ? g : (x + far + (far === 1)) >> 1;
      const slope = hill[there + h] - hill[here + g], sink = down ? pit[y + far + 2 * strip[g]] - pit[y + 2 * strip[g]] : pit[y + 2 * strip[h]] - pit[y + 2 * strip[g]];
      if ((p - q) * slope + (abs(p - 128) - abs(q - 128)) * sink > odds[cut + x]) light[i] = q, light[j] = p;
    }
  }
}
function trades(s) { s.tick = (s.tick + 1) & 1023; for (let n = 3; n >= 0; n--) { trade(s, FAR[n], 1, s.tick & 1); if (n !== 3 - ((s.tick >> 1) & 1)) trade(s, FAR[n], 0, s.tick & 1); } } // across there is less far to go, and one of the two long ways is enough
function step(s) {
  const { k, want, light, a, b } = s;
  for (let i = 0; i < 4; i++) k[i] += clip(want[i] - k[i], -32, 32);
  s.beat = (s.beat + 180) & 65535, s.sway = (s.sway + 46) & 65535, s.drift = (s.drift + 220 + (s.over ? 2048 : 0)) & 65535, s.climb = (s.climb + 240) & 65535;
  s.turn = (s.turn + 48 + (max(0, wave(s, s.beat)) >> 6)) & 65535;
  if (s.over) s.over--;
  lay(s), trades(s);
  const t = s.tick * 5;
  for (let i = 0; i < N; i++) { // what an LED shows follows the light it holds, an eighth of the way in a step, or it would flicker
    const v = light[i], o = (i * 5 + (i >> 6) * 3 + t) & 7;
    a[i] += ((v > 127 ? v - 128 : 0) - a[i] + o) >> 3, b[i] += ((v > 127 ? 0 : 127 - v) - b[i] + o) >> 3;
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
