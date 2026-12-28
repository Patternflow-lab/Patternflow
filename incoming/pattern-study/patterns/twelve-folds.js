// ===== Patternflow pattern =====
// Title:   Twelve Folds
// Family:  paperfold
// Idea:    A strip folded in half twelve times and opened again is a road that passes every LED once and comes back to where it began. Light runs along the road, and which way the strip was folded decides everything about how that looks
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 751; the paperfolding curves (C. Davis and D. Knuth, 1970, from memory), two of them end to end
// Round:   751
// ===============================
// @matrix 64x128
// @knobs Fold=-1..1, Waves=0..4, Tail=-1..1, Light=0..1
// Buttons: K1 tap folds the strip another way, and the new road runs over the old one
//
// Knob 1: which way the strip is folded. In the middle always the same way, which gives a coast. To the left the last folds take turns, one more of them at a time, until every edge is straight. To the right the first folds take turns, and the coast closes up into squares
// Knob 2: how many waves of light are on the road, from a third of one to a dozen
// Knob 3: how long an LED stays lit once the light has been, from a few pieces in the dark to a panel with no dark left
// Knob 4: the light. Red, blue, amber, violet, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, N = 8192, HALF = 4096; // the LEDs, and the strip, which is as long as half of them and lies there twice
const LIGHT = [ // black, two on the way up, the colour itself, nearly white, and white
  0, 0, 0, 30, 0, 0, 150, 0, 0, 255, 8, 0, 255, 214, 190, 255, 255, 250,
  0, 0, 0, 0, 0, 40, 0, 14, 170, 0, 70, 255, 186, 224, 255, 250, 255, 255,
  0, 0, 0, 34, 8, 0, 140, 40, 0, 255, 120, 0, 255, 232, 170, 255, 255, 244,
  0, 0, 0, 24, 0, 44, 104, 0, 160, 190, 30, 255, 240, 206, 255, 255, 252, 255,
  0, 0, 0, 20, 20, 24, 78, 80, 90, 160, 162, 172, 236, 238, 244, 255, 255, 255,
];
const AT = [0, 24, 92, 150, 186, 239], TOP = 239; // where on the way up each of them is. Above TOP are the sixteen steps by which a piece comes on
const WAVES = [130, 210, 310, 1300, 5600]; // 256 is one wave to the whole road
const HOLD = 20000, RISE = 14, STAY = 640; // the milliseconds between one folding and the next, and out of 1024 how long a piece takes to come on and to go out
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
export function setup(params) {
  const s = params.st = { k: ints(4), want: ints(4), first: 1, sin: ints(1024), at: new Uint16Array(N), tone: ints(512), show: ints(1024), tint: ints(256), us: 0, t: 20000, a: 9000, b: 30000, wait: 0, luck: random(), sig: 0, i: N, x: 0, y: 0, way: 0, from: 0, ox: 0, oy: 0, side: 0, tail: 999, lit: -1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
}
function folds(s) { // twelve bits, the smallest fold first: which way each of them went
  const k = s.k[0], m = k < 0 ? (128 - k * 12) >> 8 : 0, c = k > 0 ? 12 - ((k * 10 + 128) >> 8) : 12, all = s.luck >>> 31; let g = 0;
  for (let b = 0; b < 12; b++) g |= ((b < m ? b & 1 : b >= c ? (b - c + 1) & 1 : 0) ^ all) << b;
  return g ^ (1 << (5 + ((s.luck >>> 4) & 7) % 7)) ^ (1 << (5 + ((s.luck >>> 8) & 7) % 7)); // two of the large ones go as they like
}
function begin(s, again) {
  if (again) s.luck = random();
  s.sig = folds(s), s.i = s.x = s.y = s.wait = 0, s.way = s.from = (s.luck >>> 12) & 3, s.ox = (s.luck >>> 14) & 63, s.oy = (s.luck >>> 20) & 127, s.side ^= N;
}
function walk(s, n) { // one crease after another. An LED is the middle of what lies between two creases, and it is told how far along the road it is
  for (; n > 0 && s.i < N; n--) {
    const x = s.x + (s.way & 1 ? 0 : 1 - s.way), y = s.y + (s.way & 1 ? 2 - s.way : 0), p = ((s.x + x + s.y + y - 1) >> 1) + s.ox, q = ((s.x + x - s.y - y - 1) >> 1) + s.oy, u = p & 63;
    s.at[((q - p + u) & 127) * W + u] = s.i | s.side, s.x = x, s.y = y;
    const j = (s.i++ & (HALF - 1)) + 1;
    if (j === HALF) s.way = (s.from + 2) & 3; // the second strip lies the other way round, and that closes the road
    else { let b = 0; while (!((j >> b) & 1)) b++; s.way = (s.way + (((j >> (b + 1)) ^ (s.sig >> b)) & 1 ? 1 : 3)) & 3; }
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.us, 1000);
  s.us -= ms * 1000;
  if (s.first) s.first = 0, s.k.set(s.want), begin(s, 0), walk(s, N);
  s.k[0] = s.want[0];
  for (let i = 1; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += div(d, 6) || Math.sign(d); }
  s.t = (s.t + ms * 9) & 65535, s.a = (s.a + ms * 3) & 65535, s.b = (s.b + ms * 5) & 65535, s.wait += ms;
  if ((input && input.btnPressed && input.btnPressed[0]) || s.wait > HOLD) begin(s, 1);
  else if (s.wait > 250 && folds(s) !== s.sig) begin(s, 0);
  walk(s, ms * 5);
}
function light(s) { // the colours from dark to white, and the steps up out of the dark
  const l = Math.min(3, s.lit >> 6), f = clip((s.lit - l * 64 - 16) * 8, 0, 256), one = (o) => (LIGHT[l * 18 + o] * (256 - f) + LIGHT[l * 18 + 18 + o] * f) >> 8;
  for (let v = 0, i = 0; v < 256; v++) {
    if (v <= TOP) while (i < 4 && v > AT[i + 1]) i++;
    const h = v > TOP ? 256 : div((v - AT[i]) * 256, AT[i + 1] - AT[i]), dim = v > TOP ? (v - TOP) * (v - TOP) : 256; let c = 0;
    for (let z = 2; z >= 0; z--) c = (c << 8) | ((((one(i * 3 + z) * (256 - h) + one(i * 3 + 3 + z) * h) >> 8) * dim) >> 8);
    s.tint[v] = c;
  }
}
function fade(s) { // what is left of the light at an LED, by how long ago it came past
  const k = s.tail, stay = STAY + ((k < 0 ? k * (STAY - 40) : k * (1024 - RISE - STAY)) >> 8), g = Math.max(0, k);
  for (let i = 0; i < 1024; i++) {
    const x = clip(256 - div((i - RISE) * 256, stay), 0, 256), y = 256 - x, z = 256 - ((((y * y) >> 8) * y) >> 8);
    s.show[i] = i < RISE ? TOP + 1 + div(i * 16, RISE) : ((x * 256 + (z - x) * g) * TOP) >> 16;
  }
}
export function draw(display, params) {
  const s = params.st, i = Math.min(3, s.k[1] >> 8), w = (WAVES[i] * (256 - s.k[1] + i * 256) + WAVES[i + 1] * (s.k[1] - i * 256)) >> 8, far = clip(w * 66, 9000, 50000), whole = w < 600 ? ~3 : w < 1600 ? ~1 : ~0;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  if (s.k[2] !== s.tail) s.tail = s.k[2], fade(s);
  for (let j = 0; j < 512; j++) { // the light along the road. 64 LEDs of it are one piece and change together, or fewer when there are many waves
    const u = (j & whole) << 7, a = s.t - ((w * (u - 32768)) >> 8) + ((sine(s, 2 * u + s.a) * (far >> 6)) >> 8) + ((sine(s, 5 * u - s.b) * (far >> 8)) >> 8);
    s.tone[j] = s.show[(a >> 6) & 1023];
  }
  for (let p = 0; p < N; p++) {
    const v = s.at[p], e = s.i - (v & (N - 1)); let o = s.tone[(v & (N - 1)) >> 4];
    if (s.i < N && (v & N) === s.side && e < 2 * TOP && (o > TOP || TOP - (e >> 1) > o)) o = TOP - (e >> 1); // the road is white where it has just been laid
    const c = s.tint[o];
    display.setPixel(p & 63, p >> 6, c & 255, (c >> 8) & 255, c >> 16);
  }
}
