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
// Buttons: K1 tap lays the next strip at once, folded another way, over the ones that lie there
//
// Knob 1: which way the strips are folded. In the middle one of them has straight edges and the next one curls, and they lie across each other. To the left the curls open one fold at a time until every edge is straight, and to the right the straight ones curl up
// Knob 2: how many waves of light are on a road, from less than half of one to ten
// Knob 3: how long an LED stays lit once the light has been, from a few pieces in the dark to a panel with no dark left
// Knob 4: the light. Red, blue, blue that burns to vermilion, amber, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, N = 8192, HALF = 4096; // the LEDs, and the strip, which is as long as half of them and lies there twice
const ENOUGH = 6144, SLOW = 5, FAST = 40; // how much of a road is laid before the next one starts, and how fast, in LEDs every eight milliseconds
const LIGHT = [ // black, nearly black, the colour, the colour at its brightest, nearly white, and white
  0, 0, 0, 70, 0, 0, 200, 0, 0, 255, 10, 0, 255, 222, 200, 255, 255, 250,
  0, 0, 0, 0, 0, 80, 0, 24, 220, 0, 66, 255, 200, 230, 255, 250, 255, 255,
  0, 0, 0, 0, 10, 90, 0, 40, 220, 255, 60, 0, 255, 214, 160, 255, 252, 240,
  0, 0, 0, 80, 22, 0, 220, 84, 0, 255, 136, 0, 255, 236, 180, 255, 255, 244,
  0, 0, 0, 30, 30, 36, 92, 94, 104, 150, 152, 162, 238, 240, 246, 255, 255, 255,
];
const AT = [0, 30, 64, 176, 196, 239], TOP = 239; // where on the way up each of them is. Above TOP are the sixteen steps by which a piece comes on
const WAVES = [140, 175, 230, 760, 2300]; // 256 is one wave to the whole road
const RISE = 14, STAY = 640; // out of 1024, how long a piece takes to come on and to go out
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
export function setup(params) {
  const s = params.st = { k: ints(4), want: ints(4), first: 1, sin: ints(1024), at: new Uint16Array(N), tone: ints(1024), show: ints(1024), tint: ints(256), us: 0, t: 20000, a: 9000, b: 30000, luck: [random(), random()], sig: ints(2), kind: 1, i: N, x: 0, y: 0, way: 0, ox: 0, oy: 0, side: 0, rate: SLOW, owed: 0, since: 0, tail: 999, lit: -1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
}
function turns(s, kind) { // how many of the twelve folds take turns, and that makes an edge straight. The others all go the same way and curl it up
  const k = s.k[0];
  return kind ? (k < 0 ? (128 - k * 12) >> 8 : 0) : k > 0 ? 12 - ((k * 12 + 128) >> 8) : 12;
}
function folds(s, kind) { // twelve bits, the smallest fold first: which way each of them went
  const m = turns(s, kind), r = s.luck[kind]; let g = 0;
  for (let b = 0; b < 12; b++) g |= ((b < m ? b & 1 : 0) ^ (r >>> 31)) << b;
  return g ^ (1 << (5 + ((r >>> 4) & 7) % 7)) ^ (1 << (5 + ((r >>> 8) & 7) % 7)); // two of the large ones go as they like
}
function begin(s, kind, again, rate) { // a new strip, over whatever lies there
  if (again) s.luck[kind] = random();
  const r = s.luck[kind], j = (r >>> 12) & 3, curls = turns(s, kind) < 6, a = curls ? 2 + j * 4 : (j & 1) * 8, b = curls ? (6 + j * 8) & 15 : (j & 2) * 4; // so placed that the edge of the panel cuts no crumbs off it
  s.kind = kind, s.sig[kind] = folds(s, kind), s.i = s.x = s.y = s.way = s.since = 0, s.rate = rate, s.side = (s.side + N) & 65535;
  s.ox = (r >>> 31 ? b : a) + ((r >>> 14) & 3) * 16, s.oy = (r >>> 31 ? a : b) + ((r >>> 16) & 7) * 16;
}
function walk(s, n) { // one crease after another. An LED is the middle of what lies between two creases, and it is told how far along the road it is
  for (; n > 0 && s.i < N; n--) {
    const x = s.x + (s.way & 1 ? 0 : 1 - s.way), y = s.y + (s.way & 1 ? 2 - s.way : 0), p = ((s.x + x + s.y + y - 1) >> 1) + s.ox, q = ((s.x + x - s.y - y - 1) >> 1) + s.oy, u = p & 63;
    s.at[((q - p + u) & 127) * W + u] = s.i | s.side, s.x = x, s.y = y;
    const j = (s.i++ & (HALF - 1)) + 1;
    if (j === HALF) s.way = 2; // the second strip lies the other way round, and that closes the road
    else { let b = 0; while (!((j >> b) & 1)) b++; s.way = (s.way + (((j >> (b + 1)) ^ (s.sig[s.kind] >> b)) & 1 ? 1 : 3)) & 3; }
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.us, 1000);
  s.us -= ms * 1000;
  if (s.first) s.first = 0, s.k.set(s.want), begin(s, 1, 0, FAST), walk(s, N), begin(s, 0, 0, SLOW), walk(s, 3000);
  s.k[0] = s.want[0];
  for (let i = 1; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += div(d, 6) || Math.sign(d); }
  s.t = (s.t + ms * 9) & 65535, s.a = (s.a + ms * 3) & 65535, s.b = (s.b + ms * 5) & 65535, s.since += ms;
  const turned = folds(s, 0) !== s.sig[0] ? 0 : folds(s, 1) !== s.sig[1] ? 1 : 2;
  if (input && input.btnPressed && input.btnPressed[0]) begin(s, s.kind ^ 1, 1, FAST);
  else if (turned < 2 && s.since > 250) begin(s, turned, 0, FAST);
  else if (s.i >= ENOUGH) begin(s, s.kind ^ 1, 1, SLOW); // so there is always something left of the one before
  s.owed += ms * s.rate, walk(s, s.owed >> 3), s.owed &= 7;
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
  const k = s.tail, stay = STAY + ((k < 0 ? k * (STAY - 170) : k * (900 - STAY)) >> 8), g = Math.max(0, k);
  for (let i = 0; i < 1024; i++) {
    const x = clip(256 - div((i - RISE) * 256, stay), 0, 256), y = 256 - x, z = 256 - ((((y * y) >> 8) * y) >> 8);
    s.show[i] = i < RISE ? TOP + 1 + div(i * 16, RISE) : ((x * 256 + (z - x) * (g >> 1)) * TOP) >> 16;
  }
}
export function draw(display, params) {
  const s = params.st, i = Math.min(3, s.k[1] >> 8), w = (WAVES[i] * (256 - s.k[1] + i * 256) + WAVES[i + 1] * (s.k[1] - i * 256)) >> 8, far = clip((w - 90) * 120, 5000, 50000), whole = w < 600 ? ~3 : w < 1600 ? ~1 : ~0;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  if (s.k[2] !== s.tail) s.tail = s.k[2], fade(s);
  for (let j = 0; j < 1024; j++) { // the light along a road, and along the next one half a wave later. 64 LEDs are one piece and change together, or fewer when there are many waves
    const u = (j & 511 & whole) << 7, a = s.t + ((j >> 9) << 15) - ((w * (u - 32768)) >> 8) + ((sine(s, 2 * u + s.a) * (far >> 6)) >> 8) + ((sine(s, 5 * u - s.b) * (far >> 8)) >> 8);
    s.tone[j] = s.show[(a >> 6) & 1023];
  }
  for (let p = 0; p < N; p++) {
    const v = s.at[p], e = s.i - (v & (N - 1)); let o = s.tone[(v >> 4) & 1023];
    if (s.i < N && (v & ~(N - 1)) === s.side && e >= 0 && e < 2 * TOP && (o > TOP || TOP - (e >> 1) > o)) o = TOP - (e >> 1); // the road is white where it has just been laid
    const c = s.tint[o];
    display.setPixel(p & 63, p >> 6, c & 255, (c >> 8) & 255, c >> 16);
  }
}
