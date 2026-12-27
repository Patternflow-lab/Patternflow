// ===== Patternflow pattern =====
// Title:   One Good Turn
// Family:  line
// Fabric:  fan
// Idea:    One thread of light turns slowly in the dark and leaves a line of light behind at every beat, where it lay just then. The lines stand still, cool and go out one after another, so a fan of them opens behind the thread and closes at its far side. The thread burns thick and hot where it hardly moves and thin where it hurries. The fan never lies the same way twice, as the place the thread turns about is wandering too.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 727. Only the way the thread pointed is kept, every eighth of its steps for 68 seconds. Where a line of the fan lies is worked out from that anew for each picture, so all of it answers a knob at once
// Round:   727
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Echoes=1..3, Spread=-1..1, Hue=0..1
// Buttons: K1 tap throws the thread round, and the fan behind it flies open.
// Knob 1: Bend. How far the thread and its fan are bent, from straight rods to deep hooks.
// Knob 2: Echoes. How many lines stay behind the thread, from two to nine.
// Knob 3: Spread. How far apart they stay, from a closed fan of 0.8 seconds a line to an open one of 2.6.
// Knob 4: Hue. The fan and the thread together, from an emerald fan with an amber thread through blue, violet and rose with a gold one to red with a violet one.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, QUARTER = 1073741824; // a tick is in microseconds, 60 a second
const LOG = 512, EVERY = 8; // where the thread pointed, kept every 8 ticks
const THICK = 770, THIN = 380, FINE = 210, LINE = 400; // the thread from its middle to its edge, 256ths of an LED, how fine it may get where it is steep, and a line of the fan
const TURN = 1080000, ROAM = 1400000, RISE = 900000, GROW = 730000, SWAY = 1310000, LEAN = 940000, DRIFT = 239000; // about a minute a round, and as slow from side to side and up and down
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
const SIN = new Int16Array(1281); // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 65536) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; if (i <= 256) SIN[i + 1024] = q; }
const sine = (a) => { const i = a >>> 22, f = (a >>> 14) & 255; return SIN[i] * 4 + (((SIN[i + 1] - SIN[i]) * f) >> 6); }; // Q14, between the steps too
const cosine = (a) => sine((a + QUARTER) | 0);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const FANS = [ // five fans, dark to bright: emerald where it opens, blue, violet, rose, red
  [0x000000, 0x237277, 0x31a888, 0x50d38e, 0x94eaa6, 0xd9f4ca],
  [0x000000, 0x141e8a, 0x183ab5, 0x2469c2, 0x549ed4, 0xb4e1ef],
  [0x000000, 0x362385, 0x553dae, 0x7a50c6, 0xb17fd8, 0xdcbaeb],
  [0x000000, 0x51115b, 0x952864, 0xc63c5f, 0xd4707c, 0xe7b2ad],
  [0x000000, 0x76131d, 0xc03228, 0xc9513b, 0xd88754, 0xeac383],
];
const THREADS = [ // and the thread each goes with: amber, three golds, violet
  [0x000000, 0x4b1c10, 0xb86433, 0xdfa25b, 0xecca8f, 0xf6e8bb],
  [0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be],
  [0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be],
  [0x000000, 0x592814, 0xba8135, 0xe8c168, 0xf1de94, 0xf8f2be],
  [0x000000, 0x1d1651, 0x463aa7, 0x7369cb, 0xa89ede, 0xd8d3f0],
];
const pose = () => ({ x: 0, y: 0, c: 0, s: 0, reach: 256, inv: 0, bend: 0, near: 0, rest: 0, steep: 0, curl: 0, end: 4200, wide: THICK, tame: 0, along: 0 }); // where the thread is: its middle in 256ths of an LED, the way it points, half its length, 2^26 over that, how far it bends, which end is nearer, where along it it hardly moves, how steep it gets, how much it is curled, where along it it ends, how far from it its light reaches, and how fast the distance to it and the distance along it can change from an LED to the next, both upside down
const newState = () => ({ acc: 0, first: 1, k: new Int32Array(4), want: new Int32Array(4), turn: 0, roam: 0, rise: 0, grow: 0, sway: 0, lean: 0, drift: 0, run: 0, rush: 0, rate: TURN, since: 0, beat: 26112, lines: 1536, tick: 0, at: 0, hue: -1, log: new Int32Array(LOG), light: new Uint16Array(W * H), fan: new Int32Array(512), thread: new Int32Array(512), p: pose(), q: pose() });
const L = { turn: 0, rate: 0 };
function look(s, age) { // which way the thread pointed so many ticks ago, and how fast it was turning
  const { log } = s, back = age - s.tick, a = log[(s.at - (back >> 3)) & (LOG - 1)], b = log[(s.at - (back >> 3) - 1) & (LOG - 1)];
  if (back < 0) L.rate = s.rate, L.turn = (s.turn - Math.imul(Math.floor(((s.turn - log[s.at]) | 0) / s.tick), age)) | 0;
  else L.rate = (a - b) >> 3, L.turn = (a - Math.imul(L.rate, back & 7)) | 0;
}
function place(s, p, age, turn, rate) { // the thread as it lay so many ticks ago, bent the way the knob has it now
  const { k } = s, roam = (s.roam - Math.imul(ROAM, age)) | 0, rise = (s.rise - Math.imul(RISE, age)) | 0, grow = (s.grow - Math.imul(GROW, age)) | 0, lean = (s.lean - Math.imul(LEAN, age)) | 0;
  const aim = (turn + k[0] * (k[0] < 0 ? 700000 : -660000)) | 0, c = cosine(aim), n = sine(aim), bent = k[0] < 0 ? mix(230, 0, -k[0]) : mix(230, 720, k[0]); // bending it turns its middle a little too, so the whole fan leans over with the knob
  p.c = c, p.s = n;
  p.reach = 20500 + ((sine(grow) * 1200) >> 14);
  p.inv = Math.floor(67108864 / p.reach);
  p.curl = (bent * (170 + ((sine(lean) * 86) >> 14))) >> 8, p.bend = (p.reach * p.curl) >> 8;
  p.x = 8192 + ((sine(roam) * 4200) >> 14), p.y = 16384 + ((sine(rise) * 5200) >> 14);
  p.near = (sine(grow) * 62) >> 14;
  const vx = ((cosine(roam) * 4200) >> 14) * (ROAM >> 10), vy = ((cosine(rise) * 5200) >> 14) * (RISE >> 10); // how fast its middle goes, in the units of its turning
  p.rest = clip(Math.trunc(((((vx >> 9) * n - (vy >> 9) * c) >> 14) * 4096) / ((((rate >> 10) * p.reach) >> 9) + 1)), -9000, 9000);
  p.steep = (bent * 23) >> 3, p.end = k[0] < 0 ? 4200 : mix(4200, 3000, k[0]);
  p.wide = Math.max(THICK, (FINE * slant(p, (p.end * p.end) >> 12)) >> 8);
  p.tame = Math.min(20000, Math.floor(65536 / ((Math.abs(n) >> 6) + ((Math.abs(c) * p.steep) >> 14) + 1))), p.along = Math.floor(65536 / ((Math.abs(c) >> 6) + 1));
}
const O = { f: 0, u: 0, z: 0 };
function side(p, X, Y) { // how far an LED is to one side of the thread, 256ths of an LED, how far along it, 4096 at the end, and the square of that
  const u = (X * p.inv) >> 14, w = clip(u, -4300, 4300), z = (w * w) >> 12;
  O.u = u, O.z = z, O.f = Y - ((((w * (z - 1843)) >> 12) * p.bend) >> 12);
}
const slant = (p, z) => { const a = (Math.abs(3 * z - 1843) * p.curl) >> 12, b = Math.min(a, 256); return Math.max(a, 256) + ((b * b * 106) >> 16); }; // how much longer than its shadow the thread is there, 256ths
const strong = (p, u) => (ease(clip(((p.end - Math.abs(u)) * 57) >> 9, 0, 256)) * (194 + ((u * p.near) >> 12))) >> 8; // how strong the thread is there: it thins away to its ends, and one end is nearer
const past = (p, u) => ((((Math.abs(u) - 4300) * p.reach) >> 16) * p.along) >> 12; // how many LEDs of a row lie beyond the end of the thread from here
function step(s, ticks) {
  const { k } = s;
  for (let n = 0; n < ticks; n++) {
    for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
    s.run -= (s.run + 31) >> 5, s.rush += (s.run - s.rush) >> 3; // a tap
    s.rate = TURN + sine(s.sway) * 28 + s.rush * 65536; // it nearly stops and then goes on, twice in a round
    s.turn = (s.turn + s.rate) | 0;
    s.roam = (s.roam + ROAM) | 0, s.rise = (s.rise + RISE) | 0, s.grow = (s.grow + GROW) | 0, s.sway = (s.sway + SWAY) | 0, s.lean = (s.lean + LEAN) | 0, s.drift = (s.drift + DRIFT) | 0;
    if (++s.tick === EVERY) s.tick = 0, s.at = (s.at + 1) & (LOG - 1), s.log[s.at] = s.turn;
    const t = k[1] - 256;
    s.beat = k[2] < 0 ? mix(26112, 12288, -k[2]) : mix(26112, 39936, k[2]); // ticks from one line to the next, 256ths: 1.7 seconds, 0.8 to 2.6
    s.lines = t < 256 ? mix(512, 1536, t) : mix(1536, 2432, t - 256); // how many there are, 256ths: six, two to nine and a half
    s.since += 256; while (s.since >= s.beat) s.since -= s.beat;
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 256 : i === 3 ? 0 : -256, i === 1 ? 768 : 256);
  if (s.first) {
    s.first = 0;
    const seed = Math.floor(Math.random() * 4294967296) | 0;
    s.k.set(s.want);
    s.turn = hash(seed) | 0, s.roam = hash(seed + 1) | 0, s.rise = hash(seed + 2) | 0, s.grow = hash(seed + 3) | 0, s.sway = hash(seed + 4) | 0, s.lean = hash(seed + 5) | 0, s.drift = hash(seed + 6) | 0;
    step(s, LOG * EVERY); // it has been turning for a while
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.run = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const due = Math.floor(s.acc / TICK);
  if (due) s.acc -= due * TICK, step(s, due);
}
function dye(T, all, t, far) { // 512 amounts of light in the colours the last knob chooses, between two sets. For the thread the stronger light wins there, as the mean of two far colours is grey
  const A = all[t >> 8], B = all[Math.min(4, (t >> 8) + 1)], r = far ? clip(((t & 255) - 96) * 4, 0, 256) : t & 255, a = Math.min(256, 512 - r * 2), b = Math.min(256, r * 2);
  for (let i = 0; i < 512; i++) {
    const v = i * 5, n = v >> 9, f = (v & 511) >> 1;
    let c = 0;
    for (let k = 16; k >= 0; k -= 8) {
      const g = mix((A[n] >> k) & 255, (A[n + 1] >> k) & 255, f), h = mix((B[n] >> k) & 255, (B[n + 1] >> k) & 255, f);
      c = (c << 8) | (far ? Math.max((g * a) >> 8, (h * b) >> 8) : mix(g, h, r));
    }
    T[i] = c;
  }
}
function dash(s, x0, y0, a0, x1, y1, a1) { // a short straight piece of a line: along the axis it runs more along it takes every LED once, and across it the three or four its light reaches
  const { light } = s, flat = Math.abs(x1 - x0) >= Math.abs(y1 - y0), back = flat ? x1 < x0 : y1 < y0;
  const m0 = back ? (flat ? x1 : y1) : flat ? x0 : y0, m1 = back ? (flat ? x0 : y0) : flat ? x1 : y1, n0 = back ? (flat ? y1 : x1) : flat ? y0 : x0, n1 = back ? (flat ? y0 : x0) : flat ? y1 : x1, b0 = back ? a1 : a0, b1 = back ? a0 : a1;
  const from = Math.max(0, (m0 + 127) >> 8), to = Math.min(flat ? W : H, (m1 + 127) >> 8), most = flat ? H : W;
  if (from >= to) return;
  const slope = Math.trunc(((n1 - n0) * 4096) / (m1 - m0)), gain = Math.trunc(((b1 - b0) * 256) / (m1 - m0)), a = Math.abs(slope) >> 4, long = 256 + ((a * a * 106) >> 16), over = Math.floor(65536 / long), half = (LINE * long) >> 8;
  for (let m = from; m < to; m++) {
    const t = m * 256 + 128 - m0, mid = n0 + ((slope * t) >> 12), amp = b0 + ((gain * t) >> 8), last = Math.min(most, (mid + half + 127) >> 8);
    for (let n = Math.max(0, (mid - half + 127) >> 8); n < last; n++) {
      const v = (Math.min(256, ((half - Math.abs(n * 256 + 128 - mid)) * over) >> 8) * amp) >> 14, i = flat ? n * W + m : m * W + n;
      if (v > light[i]) light[i] = v; // where two lines cross the brighter one is seen, so a crossing never burns
    }
  }
}
function line(s, p, much, room) { // one line of the fan, in 34 pieces
  let x0 = 0, y0 = 0, a0 = 0, flat = false, dx = 0, dy = 0;
  for (let i = 0; i <= 34; i++) {
    const u = -p.end + (((p.end * i) * 241) >> 12), z = (u * u) >> 12, X = (u * p.reach) >> 12, Y = (((u * (z - 1843)) >> 12) * p.bend) >> 12;
    const x = p.x + ((X * p.c - Y * p.s) >> 14), y = p.y + ((X * p.s + Y * p.c) >> 14);
    const open = clip(((Math.abs(u - p.rest) * room) >> 12) - 300, 0, 256), a = (strong(p, u) * ((much * open) >> 8)) >> 1; // near where the thread stood still the lines would run into one, so a line begins where it is an LED and a bit from the one before it
    if (i > 0 && (a > 0 || a0 > 0)) {
      const f = Math.abs(x - x0) >= Math.abs(y - y0);
      if (i > 1 && f !== flat) dash(s, x0, y0, a0, x0 + dx, y0 + dy, a0), dash(s, x0 - ((x - x0) >> 1), y0 - ((y - y0) >> 1), a0, x0, y0, a0); // where it turns from lying to standing both pieces go a little too far, so there is no notch between them
      dash(s, x0, y0, a0, x, y, a);
    }
    flat = Math.abs(x - x0) >= Math.abs(y - y0), dx = (x - x0) >> 1, dy = (y - y0) >> 1;
    x0 = x, y0 = y, a0 = a;
  }
}
export function draw(display, params) {
  const s = params.st, { light, fan, thread, p, q } = s;
  const own = clip(((s.k[3] - 15) * 1087) >> 8, 0, 1023), hue = clip(own + ((sine(s.drift) * 36) >> 14), 0, 1023); // the first set as far as 0.06, where the knob opens, and the fan drifts a little way to the next and back in five minutes
  if (s.hue !== hue * 1024 + own) s.hue = hue * 1024 + own, dye(fan, FANS, hue, 0), dye(thread, THREADS, own, 1);
  light.fill(0);
  place(s, p, 0, s.turn, s.rate);
  let next = s.turn;
  const part = Math.floor((s.since * 256) / s.beat);
  for (let j = 0; j * 256 + part < s.lines; j++) {
    const nth = j * 256 + part, age = Math.max(1, (s.since + j * s.beat) >> 8); // which line this is, 256ths
    look(s, age);
    const { turn, rate } = L, gap = Math.min(32767, Math.abs(((next - turn) | 0) >> 16)), room = Math.min(40000, (((gap * p.reach) >> 10) * 402) >> 12); // how far it lies from the one before it at the end of the thread, 256ths of an LED
    const much = (((ease(Math.min(256, nth)) * Math.min(256, s.lines - nth)) >> 8) * mix(256, 120, Math.floor((nth * 256) / s.lines))) >> 8; // it comes up while the thread leaves it, cools to half and goes out
    next = turn;
    if (much > 7) place(s, q, age, turn, rate), line(s, q, much, room);
  }
  for (let y = 0; y < H; y++) {
    const px = (128 - p.x) * p.c + (y * 256 + 128 - p.y) * p.s, py = (y * 256 + 128 - p.y) * p.c - (128 - p.x) * p.s;
    for (let x = 0; x < W; x++) {
      let c = fan[light[y * W + x]];
      side(p, (px + x * 256 * p.c) >> 14, (py - x * 256 * p.s) >> 14);
      const d = Math.abs(O.f), g = d < p.wide && O.u > -4300 && O.u < 4300 ? strong(p, O.u) : 0;
      if (g > 0) { // the thread itself, over the fan and soft at its edge
        const slow = ease(clip(256 - ((Math.abs(O.u - p.rest) * 77) >> 10), 0, 256)), thick = Math.max(mix(THIN, THICK, slow), (FINE * slant(p, O.z)) >> 8); // the slower it goes the thicker and hotter it burns
        const e = (ease(clip(Math.trunc(((thick - d) * 256) / (thick - 60)), 0, 256)) * Math.min(256, g * 2)) >> 8, b = thread[(mix(205, 256, slow) * g) >> 7];
        c = (mix(c >> 16, b >> 16, e) << 16) | (mix((c >> 8) & 255, (b >> 8) & 255, e) << 8) | mix(c & 255, b & 255, e);
      }
      if (c & 0xf0f0f0) display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); // under 16 the panel shows nothing
    }
  }
}
