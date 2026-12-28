// ===== Patternflow pattern =====
// Title:   Arc Length
// Family:  onelongline
// Idea:    The panel is one line of 8192 LEDs, folded up and down in columns and the columns laid in rows of uneven height, to the right through one row and to the left through the next. Pieces of light run along the line and nowhere else, so a piece that stands as a tall slab in a high row draws out into a long beam when it turns into a thin one. Eight movers go round for ever. Each takes up the lit LEDs it meets, as many as it can carry, and puts them down in the first dark places after. The longer pieces are the faster, pass through the shorter ones, and come out whole
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 756, sheet 758; the box and ball system of Takahashi and Satsuma, with movers that can only carry so much, for the pieces (from memory)
// Round:   758
// ===============================
// @matrix 64x128
// @knobs Fold=-1..1, Pieces=0..4, Afterglow=-1..1, Tint=0..1
// Buttons: K1 tap gathers all the light into one long piece
//
// Knob 1: how many rows the line is folded into. All the way down there is one and the pieces are bars as tall as the panel, and all the way up there are eleven and they are beams that shuttle left and right. It opens at three
// Knob 2: how many pieces the same light is in, from one to two dozen. It opens at three
// Knob 3: how slowly the light cools. All the way down a piece is one flat colour with nothing behind it, and all the way up it stays white to its tail and the whole way it has come is still to be seen
// Knob 4: the light, and what it leaves behind it. Amber and ultramarine, ice and violet, coral and teal, violet and dark red, white and blue
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = 8192, MOVERS = 8, LIT = 8192, HOLD = 116, LEFT = 80, CARRY = 260, ROWS = 11, TOTAL = 2100;
const STOP = [0, 30, 80, 116, 180, 255]; // an LED is at 255 as the light is put down, is let down to 116 while it is there and goes to nothing after
const LIGHT = [ // for each tint, what those six are
  0, 0, 0, 0, 0, 34, 16, 8, 118, 196, 84, 0, 255, 168, 36, 255, 246, 222,
  0, 0, 0, 12, 0, 26, 52, 0, 96, 0, 96, 206, 80, 206, 255, 240, 252, 255,
  0, 0, 0, 0, 10, 16, 0, 46, 62, 206, 30, 60, 255, 132, 120, 255, 240, 232,
  0, 0, 0, 14, 0, 0, 66, 6, 0, 104, 34, 214, 190, 134, 255, 248, 240, 255,
  0, 0, 0, 0, 2, 30, 6, 14, 96, 120, 120, 132, 206, 204, 206, 255, 252, 244,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256], MANY = [1, 2, 3, 8, 24];
const SHARE = [24, 66, 140, 330, 720]; // five sizes of piece, 256 for the mean
const FADE = [2600, 340, 80, 26, 8]; // how fast the glow goes once the light has moved on, in steps a second
const COOL = [1400, 330, 110, 44, 14]; // and how fast the light is let down while it is there
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
export function setup(params) {
  const s = params.st = { line: new Uint16Array(N), glow: new Uint8Array(N), ink: ints(256), at: ints(MOVERS), load: ints(MOVERS), order: ints(5), edge: ints(ROWS + 1), k: ints(4), first: 1, lit: -1, fold: 0, bent: -1, seed: 0, down: 0, dice: 0, us: 0, walk: 0, hot: 0, cold: 0, turn: 0, deal: 0, who: 0, run: 0, gap: 0, haul: 0, soon: 15000, tick: 0, beat: 400 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  s.seed = draw16(s), s.down = draw16(s) & 127;
  for (let i = 0; i < 5; i++) s.order[i] = i;
  for (let i = 0; i < MOVERS; i++) s.at[i] = i * (N / MOVERS);
}
const sway = (a) => { const x = a & 511, v = x < 256 ? x : 512 - x; return ((v * v * (768 - 2 * v)) >> 16) - 128; }; // -128 to 128 and back, 512 a turn
function lay(s) { // the line goes up and down in columns, to the right through one row of them and to the left through the next
  let sum = 0;
  for (let k = 0; k < ROWS; k++) {
    const part = clip(s.fold - k * 256, 0, 256), r = Math.imul((k + 1) * 40503 + s.seed, 0x9E3779B1) >>> 16;
    sum += (part * (168 + sway((r >> 7) + ((s.tick * (5 + (r & 3))) >> 1)))) >> 6, s.edge[k + 1] = sum;
  }
  for (let k = 0, d = 0; k < ROWS; k++) {
    const top = div(s.edge[k] * H, sum), h = div(s.edge[k + 1] * H, sum) - top;
    if (h) for (let u = 0; u < W; u++) for (let v = 0; v < h; v++, d++) s.line[d] = (s.line[d] & LIT) | (((top + (u & 1 ? h - 1 - v : v) + s.down) & 127) * W + (k & 1 ? W - 1 - u : u));
  }
}
function next(s) { // the next piece to lay down and the dark after it
  if (!s.turn) for (let i = 4; i > 0; i--) { const j = draw16(s) % (i + 1), t = s.order[i]; s.order[i] = s.order[j], s.order[j] = t; }
  const i = Math.min(3, s.k[1] >> 8), many = MANY[i] * 256 + (MANY[i + 1] - MANY[i]) * (s.k[1] - i * 256);
  const mean = div(TOTAL * 256, many), dark = div((N - TOTAL) * 256, many), odd = clip((many - 256) >> 2, 0, 256);
  s.run = Math.max(2, (mean * (256 + (((SHARE[s.order[s.turn]] - 256) * odd) >> 8))) >> 8), s.turn = (s.turn + 1) % 5;
  s.gap = s.run + (((dark - mean) * (256 + ((((draw16(s) >> 7) - 256) * odd) >> 9))) >> 8);
}
const bright = (have) => Math.min(255, HOLD + 24 + (have >> 1)); // how an LED comes on, by how much is still to be put down, so that only a long piece is white
function walk(s, n) { // every mover goes n LEDs along the line. It takes up what it meets and puts it down in the first dark places after
  const { line, glow, at, load } = s;
  for (let m = 0; m < MOVERS; m++) {
    let d = at[m], have = load[m];
    for (let i = 0; i < n; i++, d = (d + 1) & (N - 1)) {
      const c = line[d];
      if (s.deal && s.who === m) { // this one goes round once and deals the line afresh
        if (!s.run && !s.gap) next(s);
        if (s.run) { s.run--; if (!(c & LIT)) line[d] = c | LIT, glow[c] = bright(s.run); } else s.gap--, line[d] = c & 8191;
        have = 0, s.deal--;
      } else if (c & LIT) { if (have < CARRY || s.haul) line[d] = c & 8191, have++; }
      else if (have && !s.haul) line[d] = c | LIT, glow[c] = bright(have--);
    }
    at[m] = d, load[m] = have;
  }
}
function go(s, n) {
  if (s.haul) { // after a tap they only take, each an eighth of the line, and then one of them has the lot
    const m = Math.min(n, s.haul);
    walk(s, m), n -= m, s.haul -= m;
    if (!s.haul) { let all = 0; for (let i = 0; i < MOVERS; i++) all += s.load[i], s.load[i] = 0; s.load[draw16(s) & 7] = all, s.soon = 5200; }
  }
  walk(s, n);
}
function deal(s) {
  if (!s.deal) { s.who = 0, s.run = s.gap = 0; for (let m = 1; m < MOVERS; m++) if (s.load[m] < s.load[s.who]) s.who = m; }
  s.deal = N;
}
function step(s, d) { // d thousandths of a second
  s.walk += d * 2600; // so eight movers pass an LED two and a half times a second, and it cannot come on more often than that
  const n = div(s.walk, 1000);
  s.walk -= n * 1000, go(s, n);
  const z = s.k[2] + 256, i = Math.min(3, z >> 7);
  const at = (t) => t[i] + (((t[i + 1] - t[i]) * (z - i * 128)) >> 7);
  s.hot += d * at(COOL), s.cold += d * at(FADE);
  const hot = div(s.hot, 1000), cold = div(s.cold, 1000), { line, glow } = s;
  s.hot -= hot * 1000, s.cold -= cold * 1000;
  for (let j = 0; j < N; j++) {
    const c = line[j], p = c & 8191, g = glow[p];
    glow[p] = c & LIT ? (g > HOLD ? Math.max(HOLD, g - hot) : Math.min(HOLD, g + 24)) : Math.max(0, g - (g > LEFT ? Math.max(cold, 20) : cold));
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], was = s.k[1], first = s.first;
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.us, 1000);
  s.us -= d * 1000;
  if ((s.beat -= d) < 0) s.beat += 400, s.bent = -1, s.down += s.tick++ & 1;
  s.fold = 720 + ((s.k[0] * (s.k[0] < 0 ? 464 : 2096)) >> 8);
  if (s.fold !== s.bent) s.bent = s.fold, lay(s);
  if (first) { s.first = 0, deal(s); for (let i = 0; i < 130; i++) step(s, 33); }
  else if (s.k[1] !== was) deal(s);
  if (input && input.btnPressed && input.btnPressed[0] && !s.haul) s.haul = N / MOVERS, s.deal = 0;
  if ((s.soon -= d) < 0) s.soon += 16000 + (draw16(s) >> 3), deal(s);
  step(s, d);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 18 + i] * (256 - f) + LIGHT[l * 18 + 18 + i] * f) >> 8;
  for (let i = 0, j = 0; i < 256; i++) {
    while (j < 4 && i > STOP[j + 1]) j++;
    const h = div((i - STOP[j]) * 256, STOP[j + 1] - STOP[j]);
    let c = 0;
    for (let z = 0; z < 3; z++) c = (c << 8) | ((one(j * 3 + z) * (256 - h) + one(j * 3 + 3 + z) * h) >> 8);
    s.ink[i] = c;
  }
}
export function draw(display, params) {
  const s = params.st;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const c = s.ink[s.glow[i]]; display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); }
}
