// ===== Patternflow pattern =====
// Title:   Arc Length
// Family:  onelongline
// Idea:    The panel is one unbroken line of 8192 LEDs that closes on itself, folded into squares within squares. Pieces of light run along the line and nowhere else. Eight movers go round it for ever, and each takes up every lit LED it meets and puts it down in the first dark places after, so a piece goes forward by its own length each time. The long ones are fast and pass through the short ones, and come out whole
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 756, sheet 758; the box and ball system of Takahashi and Satsuma for the pieces and Hilbert's curve for the folding (both from memory)
// Round:   758
// ===============================
// @matrix 64x128
// @knobs Fold=-1..1, Pieces=0..4, Trail=-1..1, Tint=0..1
// Buttons: K1 tap gathers all the light into one long piece
//
// Knob 1: how often the line is folded. All the way down it runs up and down the panel and the pieces are upright bars, and all the way up it is folded down to four LEDs and they are clusters. It opens with some squares folded further than others
// Knob 2: how many pieces the same light is in, from one to about seventy. It opens at ten
// Knob 3: how long an LED keeps glowing once the light has moved on. All the way down not at all, and all the way up most of the panel never goes dark
// Knob 4: the light, from what is left behind to what has just been put down. Cobalt to ice, leaf to lime, indigo to orange, violet to rose, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = 8192, MOVERS = 8, LIT = 8192, HOLD = 150, LEFT = 92, TOTAL = 2100;
const STOP = [0, 34, 92, 150, 206, 255]; // an LED is at 255 as the light is put down, stays at 150 while it is there and goes to nothing after
const LIGHT = [
  0, 0, 0, 12, 4, 0, 78, 28, 0, 226, 116, 0, 255, 196, 76, 255, 248, 228,
  0, 0, 0, 0, 2, 20, 0, 14, 104, 0, 84, 236, 84, 196, 255, 240, 252, 255,
  0, 0, 0, 3, 0, 22, 14, 4, 92, 232, 44, 6, 255, 160, 60, 255, 244, 222,
  0, 0, 0, 3, 0, 18, 26, 0, 92, 110, 30, 240, 210, 140, 255, 252, 240, 255,
  0, 0, 0, 3, 3, 4, 26, 26, 30, 108, 108, 114, 200, 198, 194, 255, 252, 244,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256], MANY = [1, 4, 10, 26, 72];
const SHARE = [16, 28, 44, 70, 120, 220, 450, 1100]; // eight sizes of piece, 256 for the middling one. They add up to eight of those
const FADE = [2600, 520, 160, 60, 24]; // how fast the glow goes, in steps a second
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
export function setup(params) {
  const s = params.st = { line: new Uint16Array(N), glow: new Uint8Array(N), ink: ints(256), at: ints(MOVERS), load: ints(MOVERS), order: ints(8), k: ints(4), first: 1, lit: -1, fold: 0, bent: -1, seed: 0, down: 0, dice: 0, us: 0, walk: 0, hot: 0, cold: 0, turn: 0, deal: 0, who: 0, run: 0, gap: 0, haul: 0, soon: 15000, tick: 0, beat: 400 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  s.seed = draw16(s), s.down = (draw16(s) & 127) * W;
  for (let i = 0; i < 8; i++) s.order[i] = i, s.at[i] = i * (N / MOVERS);
}
function shy(s, node) { // how unwilling a square is to be folded, 0 to 511, there and back in a minute or two and each at its own pace
  if (node === 1) return 511 - shy(s, 0); // the two halves are never folded alike
  const r = Math.imul((node + 1) * 40503 + s.seed, 0x9E3779B1) >>> 16, a = ((r >> 6) + ((s.tick * (9 + (r & 7))) >> 4)) & 1023;
  return a < 512 ? a : 1023 - a;
}
function lay(s, d, at, a, b, n, node, deep, up) { // the line through a square n on a side, from one corner to the next one along a. b is the way across
  const will = (up + shy(s, node)) >> 1;
  if (n > 8 && s.fold > deep * 150 + will) {
    const h = n >> 1, q = h * h, m = node * 4;
    lay(s, d, at, b, a, h, m + 1, deep + 1, will);
    lay(s, d + q, at + b * h, a, b, h, m + 2, deep + 1, will);
    lay(s, d + 2 * q, at + b * h + a * h, a, b, h, m + 3, deep + 1, will);
    lay(s, d + 3 * q, at + a * (n - 1) + b * (h - 1), -b, -a, h, m + 4, deep + 1, will);
    return;
  }
  for (let u = 0; u < n; u++) for (let v = 0; v < n; v++, d++) { // not folded, it goes there and back
    const i = at + a * u + b * (u & 1 ? n - 1 - v : v);
    s.line[d] = (s.line[d] & LIT) | ((i + s.down) & 8128) | (i & 63);
  }
}
function next(s) { // the next piece to lay down and the dark after it
  if (!s.turn) for (let i = 7; i > 0; i--) { const j = draw16(s) % (i + 1), t = s.order[i]; s.order[i] = s.order[j], s.order[j] = t; }
  const i = Math.min(3, s.k[1] >> 8), many = MANY[i] * 256 + (MANY[i + 1] - MANY[i]) * (s.k[1] - i * 256);
  const mean = div(TOTAL * 256, many), dark = div((N - TOTAL) * 256, many), odd = clip((many - 256) >> 2, 0, 256);
  s.run = Math.max(2, (mean * (256 + (((SHARE[s.order[s.turn]] - 256) * odd) >> 8))) >> 8), s.turn = (s.turn + 1) & 7;
  s.gap = s.run + (((dark - mean) * (256 + ((((draw16(s) >> 7) - 256) * odd) >> 9))) >> 8);
}
const bright = (have) => Math.min(255, HOLD + 6 + (have >> 1)); // how an LED comes on, by how much is still to be put down, so that only a long piece is white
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
      } else if (c & LIT) line[d] = c & 8191, have++;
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
  s.walk += d * 2600; // so eight movers pass an LED two and a half times a second, and it cannot flash faster than that
  const n = div(s.walk, 1000);
  s.walk -= n * 1000, go(s, n);
  const z = s.k[2] + 256, i = Math.min(3, z >> 7);
  s.hot += d * 260, s.cold += d * (FADE[i] + (((FADE[i + 1] - FADE[i]) * (z - i * 128)) >> 7));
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
  if ((s.beat -= d) < 0) s.beat += 400, s.bent = -1, s.down += s.tick++ & 1 ? W : 0;
  s.fold = 270 + ((s.k[0] * (s.k[0] < 0 ? 270 : 560)) >> 8);
  if (s.fold !== s.bent) s.bent = s.fold, lay(s, 0, 63 * W, 1, -W, 64, 0, 0, 150), lay(s, 4096, 64 * W + 63, -1, W, 64, 1, 0, 150);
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
