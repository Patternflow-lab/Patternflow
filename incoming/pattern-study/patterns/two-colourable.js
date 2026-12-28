// ===== Patternflow pattern =====
// Title:   Two-Colourable
// Family:  twocolour
// Idea:    A few great curves lie across the panel and each one is a lamp, but it only shines to one side. Wherever it crosses another the light has to change sides, and however the curves lie this always comes out: no field ever ends up lit against a lit one. So the panel is cut into light and dark with nothing to decide, and as the curves lean and slide the fields narrow to a splinter, close, and open on the other side
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 752, sheet 754; the theorem that the fields between any closed curves need only two colours, and light that falls away from a long lamp as one over the distance (both from memory)
// Round:   754
// ===============================
// @matrix 64x128
// @knobs Cross=-1..1, Curves=0..4, Bend=-1..1, Tint=0..1
// Buttons: K1 tap opens one more curve from the middle. It runs out over the panel, and everything it has passed has changed sides
//
// Knob 1: how the curves cross. All the way down they lie one behind another and never do, and all the way up they all cross at one place
// Knob 2: how many curves there are, from two to eight
// Knob 3: how bent they are. All the way down they are straight, and all the way up they close into circles
// Knob 4: the two lights. Ember and blue, violet and sea glass, gold and rose, ice and indigo, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, MOST = 9;
const LIGHT = [ // two lamps, and each from nothing to its hottest
  0, 0, 0, 60, 0, 30, 176, 10, 30, 250, 80, 14, 255, 180, 70, 255, 245, 210, 0, 0, 0, 8, 0, 70, 0, 30, 180, 0, 120, 235, 90, 215, 245, 240, 255, 250,
  0, 0, 0, 24, 0, 70, 90, 10, 190, 220, 50, 190, 255, 150, 170, 255, 248, 235, 0, 0, 0, 0, 16, 50, 0, 80, 110, 10, 180, 150, 150, 245, 190, 250, 255, 235,
  0, 0, 0, 50, 8, 0, 160, 50, 0, 240, 140, 10, 255, 214, 90, 255, 250, 220, 0, 0, 0, 40, 0, 40, 140, 0, 80, 236, 30, 100, 255, 140, 150, 255, 240, 232,
  0, 0, 0, 0, 20, 50, 0, 80, 130, 20, 170, 210, 140, 230, 240, 245, 255, 255, 0, 0, 0, 16, 0, 60, 50, 10, 160, 90, 60, 240, 170, 160, 255, 240, 240, 255,
  0, 0, 0, 14, 14, 18, 60, 60, 66, 130, 130, 134, 210, 210, 210, 255, 255, 250, 0, 0, 0, 14, 14, 18, 60, 60, 66, 130, 130, 134, 210, 210, 210, 255, 255, 250,
];
const LEAN = [1970, 2370, 1640, 2170, 1810, 2560, 1540, 2270], SLIDE = [3090, 2470, 3630, 2780, 3900, 2630, 3320, 3750]; // how fast each curve leans and how fast it slides, all different, so no picture comes round again
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); }; // 16384 is one
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, hush: 9999, over: 0, sin: ints(1024), seed: ints(24), glow: ints(2048), one: ints(1024), two: ints(1024), at: ints(MOST), ax: ints(MOST), ay: ints(MOST), bow: ints(MOST), row: ints(MOST) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i < 2048; i++) s.glow[i] = div(4096 * 88, 88 + i); // sixteen to an LED. Half gone five and a half LEDs away
  for (let i = 0; i < 24; i++) s.seed[i] = Math.floor(Math.random() * 4294967296) >>> 16;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0;
  if (s.hush < 2000) { s.hush += d; if (s.hush >= 2000) s.hush = 9999, s.over ^= 1; } // it is out of sight, and what it turned over stays so
  else if (input && input.btnPressed && input.btnPressed[0]) s.hush = 0;
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 36 + i] * (256 - f) + LIGHT[l * 36 + 36 + i] * f) >> 8;
  for (let i = 0, left = 65536; i < 1024; i++, left -= (left * 7) >> 11) { // the more light there already is, the less one more lamp adds
    const q = ((65536 - left) * 5) >> 6, j = Math.min(4, q >> 10) * 3, h = q - ((j / 3) << 10);
    let a = 0, b = 0;
    for (let z = 2; z >= 0; z--) a = (a << 8) | ((one(j + z) * (1024 - h) + one(j + 3 + z) * h) >> 10), b = (b << 8) | ((one(18 + j + z) * (1024 - h) + one(21 + j + z) * h) >> 10);
    s.one[i] = a, s.two[i] = b;
  }
}
function lay(s) { // where the curves are now. Each is how far an LED is from it: a place, two slopes and a bend
  const cross = s.k[0], near = Math.max(0, -cross), meet = Math.max(0, cross), many = 512 + ((s.k[1] * 3) >> 1), n = Math.min(8, (many + 255) >> 8);
  const bend = s.k[2] < 0 ? 256 + s.k[2] : 256 + ((s.k[2] * 520) >> 8), base = s.seed[0] + turn(s, 380);
  for (let i = 0; i < n; i++) {
    const free = i * 25033 + ((sine(s, turn(s, LEAN[i]) + s.seed[1 + i]) * 7000) >> 14), far = i * 25033 - ((i * 25033 + 32768) & ~65535); // a golden turn on from the last, and leaning
    const way = base + free - ((far * near) >> 8) - ((((free - i * 25033) * near) >> 8) * 7 >> 3);
    const slid = (sine(s, turn(s, SLIDE[i]) + s.seed[9 + i]) * 9200) >> 14, rank = (((i * 5) & 7) - 3) * 4300 + (slid >> 2);
    let o = slid + (((rank - slid) * near) >> 8) - ((slid * meet * 15) >> 12);
    if (i === n - 1) o += (((256 - (many - ((n - 1) << 8))) * (o < 0 ? -30000 : 30000)) >> 8); // the last one comes in from outside
    const own = 2400 + ((s.seed[17 + (i % 7)] * 3900) >> 16), k = ((own + (((4000 - own) * near) >> 8)) * bend) >> 8; // 262144 over how many LEDs round it is
    const ko = (k * o) >> 14, f = 4096 - ko, c = sine(s, way + 16384), q = sine(s, way);
    s.ax[i] = (f * c) >> 12, s.ay[i] = (f * q) >> 12, s.bow[i] = k, s.at[i] = -o * 16 + ((ko * o) >> 9);
  }
  return n;
}
export function draw(display, params) {
  const s = params.st, { at, ax, ay, bow, row, glow, one, two } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const n = lay(s), open = s.hush < 2000, r = 3 + ((s.hush * s.hush) >> 15) + (s.hush >> 5) + (s.hush > 1000 ? (((s.hush - 1000) * (s.hush - 1000)) >> 12) : 0), sharp = div(262144, r), much = Math.min(330, div(1792, n + 2));
  for (let y = 0; y < H; y++) {
    const yy = y * 2 - 127;
    for (let i = 0; i < n; i++) row[i] = at[i] + ((yy * ay[i] - 63 * ax[i]) >> 3);
    for (let x = 0; x < W; x++) {
      const xx = x * 2 - 63, q = xx * xx + yy * yy;
      let side = s.over ? -4096 : 4096, a = 0, b = 0;
      for (let i = 0; i < n; i++) {
        const d = row[i] + ((x * ax[i]) >> 2) + ((bow[i] * q) >> 9), e = d < 0 ? -d : d, g = glow[e > 524032 ? 2047 : e >> 8];
        if (e < 2800) side = (side * div(d * 4096, 2800)) >> 12; else if (d < 0) side = -side;
        if (i & 1) a += g; else b += g;
      }
      if (open) { // the one a tap opens
        const d = ((sharp * (q >> 2)) >> 7) - r * 2048, e = d < 0 ? -d : d, g = glow[e > 524032 ? 2047 : e >> 8];
        if (e < 2800) side = (side * div(d * 4096, 2800)) >> 12; else if (d < 0) side = -side;
        a += g;
      }
      const day = (side + 4096) >> 5, lit = (day * much) >> 8, dark = ((256 - day) * 30) >> 8, c = one[Math.min(1023, (a * lit + b * dark) >> 12)], e = two[Math.min(1023, (b * lit + a * dark) >> 12)]; // in the dark a little of the other light comes through
      display.setPixel(x, y, Math.min(255, (c & 255) + (e & 255)), Math.min(255, ((c >> 8) & 255) + ((e >> 8) & 255)), Math.min(255, (c >> 16) + (e >> 16)));
    }
  }
}
