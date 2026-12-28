// ===== Patternflow pattern =====
// Title:   Dispersion
// Family:  wavepacket
// Idea:    One point of light is let go. It is a wave, so it bursts into curves that wind outward and fill the panel. Every few seconds the next one is let go inside it with a shape of its own, and pushes the old curves aside until they are off the panel
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 749; the spreading of a free quantum particle let go from a point (E. H. Kennard, 1927, from memory), with its phase made uneven round the circle
// Round:   749
// ===============================
// @matrix 64x128
// @knobs Close=0..1, Point=0..4, Twist=-1..1, Light=0..1
// Buttons: K1 tap lets go of the next one now, or two seconds after the last
//
// Knob 1: how closed the curves are. All the way down they all run off to the sides. Turned up they bend back on themselves, and all the way up they are crooked rings
// Knob 2: how small the point is. A small one bursts into many fine curves, a big soft one into a few broad ones
// Knob 3: how the curves wind, to the left or to the right. In the middle each one winds its own way
// Knob 4: the light. Amber and violet, white and red, sea green and blue, blue and magenta, and white alone
//
// A wave let go from a point has a strength and a direction at every LED. The strength falls off
// from the middle, and it spreads as the wave does. The direction turns with the distance squared,
// and the turning slows as it spreads, so fine curves grow broad. The strength makes the light.
// The direction makes the colour, one half of the turn being the bright curves and the other half
// the dark ones.
//
// In a real one the direction turns alike all the way round, and the curves are rings. Here it
// turns forward on two sides and back on the two between, so the curves run off instead. Two
// smaller waves round the circle make each one uneven, and the further out, the more it is wound.
//
// The new one takes up room inside the last one, and the curves it lands on are pushed outward by
// just as much. So they bunch into an edge round it and slide off the panel with their lines whole,
// where adding the two would have left a tangle. It is let go on a bright curve, and that makes
// the edge bright.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, LIFE = 250, HOLD = 120; // a tick is in microseconds, 60 a second; the ticks from one wave to the next, and the ticks before a tap can let go of one more
const LIGHT = [ // the bright curves, the dark ones, and what is under both
  240, 120, 14, 60, 20, 170, 40, 14, 20,
  215, 200, 185, 225, 8, 24, 24, 14, 20,
  40, 200, 200, 8, 36, 205, 4, 18, 44,
  60, 80, 240, 170, 14, 90, 14, 10, 60,
  190, 190, 185, 92, 94, 104, 22, 22, 24,
];
const EDGE = 1000, REACH = 1100, RIM = 297; // how much room the new one takes up, how far out the last one starts to be seen, and how fast, 256 over the 220 it takes
const LOW = [0, 0, -256, 0], HIGH = [256, 1024, 256, 256], TURN = 67108863;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const root = (v) => Math.floor(Math.sqrt(v));
const ints = (n) => new Int32Array(n);
const random = () => Math.floor(Math.random() * 4294967296);
const fall = (x) => { let v = Math.max(0, 32768 - (x >> 1)); for (let i = 0; i < 8; i++) v = (v * v) >> 15; return v >> 3; }; // e to the minus x, x in 256ths, out of 4096
const sine = (s, a) => { const i = (a >> 16) & 1023; return s.sin[i] + (((s.sin[i + 1] - s.sin[i]) * (a & 65535)) >> 16); }; // 2^26 is a turn
const cosine = (s, a) => sine(s, a + 16777216);
const push = (d) => (d > EDGE ? root(16777216 - div(EDGE * 16384, d) * 1024) : 0); // what was in the middle has gone out to here, so from here look in by this much, out of 4096
// where it was let go, in sixteenths of an LED, and when. Then its shape: how it lies, the two uneven parts and where they start, a part that is even, and its own winding. The rest is worked out for each frame
const wave = () => ({ x: 0, y: 0, age: 0, way: 0, from: 0, full: 0, lean: 0, one: 0, one0: 0, three: 0, three0: 0, all: 0, wind: 0, kd: 0, end: 0, cu: 0, much: 0, tw: 0, turn: 0, c: ints(257) });
export function setup(params) {
  const s = params.st = { acc: 0, first: 1, tapped: 0, still: 0, other: 0, turn: 0, k: ints(4), want: ints(4), sin: ints(1025), arc: ints(257), bell: ints(1024), show: ints(1024), near: ints(1025), away: ints(1024), curl: ints(1025), w: [wave(), wave(), wave()], tint: ints(771), row: [], line: [] }; // of the three waves the first is the newest, the next is the one it is let go in, and the last is one a tap has cut short
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  for (let i = 0, a = 0; i <= 256; i++) { while (sine(s, a << 10) * 256 < cosine(s, a << 10) * i) a++; s.arc[i] = a; }
  for (let i = 0; i < 1024; i++) s.bell[i] = fall(i * 4 + 2), s.show[i] = root(div(i * i * 1024, i * i + 2300) * 16384), s.away[i] = push(i * 128 + 64);
  for (let i = 0; i <= 1024; i++) s.near[i] = push(i * 4), s.curl[i] = Math.min(3072, root(i * 16384)); // how far out in units of its own size, 1024 to one, and no further than three
  for (let i = 0; i < 12; i++) s.row.push(ints(33)); for (let i = 0; i < 6; i++) s.line.push(ints(33));
}
const open = (d) => clip(((d - REACH) * RIM) >> 8, 0, 256);
const left = (s, i) => (i === 0 ? s.w[0].full : i === 1 ? (s.w[1].full * (256 - div(s.w[0].age * s.w[0].age * 64, LIFE * LIFE))) >> 8 : div(s.w[2].full * Math.max(0, s.still - 60), HOLD - 60)); // how much there is of each, out of 256
function ready(s, w) { // how far it has spread, and its shape
  const k = 36 + ((s.k[0] * (896 - s.k[0]) * 176) >> 17), fine = 1300 + ((s.k[1] * 29) >> 3), S = div(div(899380, fine) * 3860, fine);
  const part = Math.min(16384, div(w.age * 16384, LIFE)), far = ((sine(s, div((part * (65536 - part)) >> 14, 3) << 10) * 1500) >> 14) + w.age * 2; // it bursts, and then it only drifts
  const U = 77 + div(far * 3860, fine), N = S * S + U * U;
  w.kd = Math.floor((4194304 * S) / N), w.end = div(1073741823, w.kd), w.cu = Math.floor((5340353 * U) / N), w.much = Math.floor((140000 * S) / root(N)), w.turn = (s.turn - w.from) >> 10, w.tw = ((w.wind * (256 - Math.abs(s.k[2]))) >> 8) + s.k[2] * 35;
  const two = 3300 - k * 10, some = 256 - (k >> 2), one = (w.one * some) >> 8, three = (w.three * some) >> 8, all = w.all + k * 12, at = (a) => s.sin[((a + 16384) >> 6) & 1023];
  for (let i = 0; i <= 256; i++) { const a = i << 8, c = ((two * at(a * 2) + one * at(a + w.one0) + three * at(a * 3 + w.three0)) >> 14) + all; w.c[i] = w.way ? c : -c; } // the next one is always let go the other way about
}
const out = (w, x, y) => { const q = (x * x + y * y) >> 4; return q > w.end ? 65535 : (q * w.kd) >> 14; }; // how far out that is, 256 where it has fallen to a third
function phase(s, w, x, y, d) { // which way it points here, 65536 to a turn
  const p = Math.abs(x), q = Math.abs(y), t = p + q ? div(Math.min(p, q) * 65536, Math.max(p, q)) : 0, i = t >> 8;
  let a = s.arc[i] + (i < 256 ? ((s.arc[i + 1] - s.arc[i]) * (t & 255)) >> 8 : 0);
  if (q > p) a = 16384 - a; if (x < 0) a = 32768 - a; if (y < 0) a = -a;
  const j = d >> 2, g = j < 1024 ? s.curl[j] + (((s.curl[j + 1] - s.curl[j]) * (d & 3)) >> 2) : 3072;
  a = (a - w.lean - ((w.tw * g) >> 10)) & 65535;
  const m = a >> 8, c = w.c[m] + (((w.c[m + 1] - w.c[m]) * (a & 255)) >> 8);
  return ((((((x * x + y * y) >> 4) * w.cu) >> 15) * c) >> 6);
}
function release(s, x, y, age) { // the next one, let go here
  const w = s.w, last = w[2], a = random(), b = random();
  w[1].full = left(s, 1), w[2] = w[1], w[1] = w[0], w[0] = last;
  last.x = x, last.y = y, last.age = age, last.way = w[1].way ^ 1, last.from = s.turn, last.full = 256, s.other ^= 1;
  last.lean = a & 65535, last.one = ((a >>> 16) & 255) * 12, last.one0 = (a >>> 24) << 8, last.three = (b & 255) * 5, last.three0 = ((b >>> 8) & 255) << 8, last.all = (((b >>> 16) & 255) - 128) * 6, last.wind = ((b >>> 24) - 128) * 36 + (b >>> 31 ? 1500 : -1500);
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.still = Math.max(0, s.still - 1), s.turn = (s.turn - 125000) & TURN;
  for (const w of s.w) w.age++, w.lean = (w.lean + 7) & 65535;
  if (s.w[0].age >= LIFE || (s.tapped && !s.still)) {
    let X = 0, Y = 0, most = -99999; const w = s.w[0]; ready(s, w);
    for (let i = 0; i < 12; i++) { const r = random(), y = 192 + ((r >>> 16) % 500), x = ((r >>> 8) % 513) - 256, v = s.other ? y : -y, d = out(w, x - w.x, v - w.y), h = d < 3072 ? s.sin[((phase(s, w, x - w.x, v - w.y, d) + w.turn + 9384) >> 6) & 1023] : -99998; if (h > most) most = h, X = x, Y = v; } // of twelve places, the one that will be brightest in a second. In the lower half and then in the upper
    release(s, X, Y, 0), s.still = HOLD, s.tapped = 0;
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.k.set(s.want), s.first = 0, release(s, -90, 170, 230), release(s, 96, -224, 34);
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  const pack = (tone) => tone(0) | (tone(1) << 10) | (tone(2) << 20), ink = (i) => (LIGHT[l * 9 + i] * (256 - f) + LIGHT[l * 9 + 9 + i] * f) >> 8, tint = s.tint;
  for (let i = 0; i <= 256; i++) { // what so much of each of the three gives, ten bits to a colour. The bright curves are white in the middle, and no two together pass 255
    const z = Math.max(0, ((i * 410) >> 8) - 140), d = (i * i) >> 8;
    tint[i] = pack((c) => Math.min(255 - ink(6 + c), (i * ink(c) + z * (252 - c * 4)) >> 8)), tint[257 + i] = pack((c) => (i * ink(3 + c)) >> 8), tint[514 + i] = pack((c) => (d * ink(6 + c)) >> 8);
  }
  const some = s.still && s.w[2].full ? 3 : 2, small = div(1024000, 920 - ((Math.max(0, s.k[1] - 512) * 340) >> 9)), has = [256, left(s, 1), left(s, 2)]; // the smallest points push less
  for (let i = 0; i < some; i++) ready(s, s.w[i]);
  const look = (d) => { const t = (d * small) >> 10, i = t >> 2; return t < 4096 ? s.near[i] + (((s.near[i + 1] - s.near[i]) * (t & 3)) >> 2) : s.away[t >> 7]; };
  const nodes = (y, to) => { // the direction and the strength, for every other LED of every other line. The ones between are halfway
    for (let n = 0; n <= 32; n++) {
      let x = n * 32 - 504, v = y * 16 - 1016, room = 256;
      for (let i = 0; i < some; i++) {
        const w = s.w[i], dx = x - w.x, dy = v - w.y, d = out(w, dx, dy);
        s.row[to + i * 2][n] = d < 3072 ? phase(s, w, dx, dy, d) : 0;
        s.row[to + i * 2 + 1][n] = d < 4096 ? (s.show[Math.min(1023, (((w.much * s.bell[d >> 2]) >> 12) * has[i]) >> 13)] * room) >> 8 : 0; // the strong ones are held to 4096
        const g = look(d); room = (room * open(d)) >> 8, x = w.x + ((dx * g) >> 12), v = w.y + ((dy * g) >> 12);
      }
    }
    for (let i = 0; i < some * 2; i += 2) for (let n = 0, p = s.row[to + i], b = s.row[i + 6 - to]; n <= 32; n++) { // curves too fine for the LEDs go dark before they break into dots
      const h = Math.abs(p[n] - p[n ? n - 1 : 1]), v = y ? Math.abs(p[n] - b[n]) : 0;
      s.row[to + i + 1][n] = (s.row[to + i + 1][n] * clip((52000 - h - v) >> 6, 0, 256)) >> 8;
    }
  };
  nodes(0, 6);
  const line = s.line, turn = s.w.map((w) => w.turn + 16384);
  for (let y = 0; y < H; y++) {
    if (!(y & 1)) { for (let i = 0; i < 6; i++) { const t = s.row[i]; s.row[i] = s.row[i + 6], s.row[i + 6] = t; } nodes(y + 2, 6); }
    for (let i = 0; i < some * 2; i++) for (let n = 0; n <= 32; n++) line[i][n] = y & 1 ? (s.row[i][n] + s.row[i + 6][n]) >> 1 : s.row[i][n];
    for (let x = 0; x < W; x++) {
      const n = x >> 1; let one = 0, all = 0; // how much of it is here, and how much of that points one way
      for (let i = 0; i < some; i++) {
        const a = line[i * 2], b = line[i * 2 + 1], p = x & 1 ? (a[n] + a[n + 1]) >> 1 : a[n], g = x & 1 ? (b[n] + b[n + 1]) >> 1 : b[n];
        one += (g * s.sin[((p + turn[i]) >> 6) & 1023]) >> 14, all += (g * g) >> 16;
      }
      const t = tint[514 + Math.min(256, all)] + tint[(one > 0 ? 0 : 257) + Math.min(256, (one * one) >> 16)];
      display.setPixel(x, y, t & 255, (t >> 10) & 255, t >> 20);
    }
  }
}
