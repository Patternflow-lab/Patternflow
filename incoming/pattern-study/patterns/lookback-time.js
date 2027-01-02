// ===== Patternflow pattern =====
// Title:   Lookback Time
// Family:  lookback-time
// Idea:    TODO
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 829, sheet 831
// Round:   831
// ===============================
// @matrix 64x128
// @knobs Speed=-1..1, Cover=0..4, Clear=-1..1, Ratchet=0.06..1
// Buttons: K3 tap spins every shell on
//
// Knob 1: Speed.
// Knob 2: Cover.
// Knob 3: Near.
// Knob 4: Swing.

const W = 64, H = 128, SHELLS = 5, PAST = 512, BINS = 576; // so many moments of every shell are kept, 32 to a second, and so many steps out from the lamp, 4 to an LED
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, -1, 0.06], SPAN = [32768, 16384, 32768, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second
const START = [-48, 56, 176, 304, 424], PLATES = [15, 11, 17, 23, 31]; // how far out each shell is, 4 to an LED, and how many plates are on it all the way round
const DRIFT = [600, -480, 390, -290, 230], ROCK = [17800000, 23900000, 15600000, 20100000, 18300000], FAR = [2496, 1924, 2539, 1650, 1396]; // how far a shell turns in a tick, 65536 to a plate and a gap. How fast it swings, 2^32 to a round in a tick, and how far, 8192 to a plate and a gap
const REST = [28358, 18603, 1385, 17294, 16689], CATCH = 12; // with K4 up a shell stands still every half of a plate and a gap. Where the standing places are, and how many times faster than its turning it goes from one to the next
const SLOW = [4700, 30000]; // how many moments light needs for a quarter of an LED, 65536 to one, with K1 up, and what K1 adds on the way down
const LX = 96, LY = -544, SPREAD = [5300, 6900, 2400]; // where the lamp is, 16 to an LED, across and down. And how far K3 spreads the shells, in doublings, 4096 to one, halfway up and what the knob and its square add
const KICK = 8192, CALM = 40; // how far a tap turns a shell in the first tick, and how many ticks before a tap counts in full
const HOLD = [150, 130]; // how long until the lamp flares again, at least and up to so much more
const LITE = [0xfffff0, 0xf4ff9c, 0xbcf04c, 0x48dc78, 0x20c8a0], DIM = [0x140030, 0x0c0020, 0x060014, 0x000010, 0x000010]; // the light and what a plate makes of it, near the lamp and far

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    turn: new Int32Array(1025), sec: new Int32Array(1025), at: new Int32Array(SHELLS), rate: new Int32Array(SHELLS), kick: new Int32Array(SHELLS), rock: new Uint32Array(SHELLS * 2),
    gone: new Uint16Array(SHELLS * PAST), swung: new Int16Array(SHELLS * PAST), glow: new Uint8Array(PAST), flare: new Uint8Array(PAST),
    edge: new Uint16Array(SHELLS * BINS), fine: new Uint16Array(SHELLS * BINS), lite: new Uint32Array(BINS >> 2), dim: new Uint32Array(BINS >> 2),
    head: 0, late: 0, calm: CALM, next: 60, lit: 0, sway: 0,
  };
  for (let i = 0; i <= 1024; i++) s.turn[i] = arc(i), s.sec[i] = root((268435456 + i * i * 256)); // the eighth of a turn, 8192 to it, and how much longer the slant is, 16384 to one
  for (let b = 0; b < SHELLS; b++) s.at[b] = deal(s, 65536), s.rate[b] = (DRIFT[b] * (928 + deal(s, 192))) >> 10, s.rock[b] = deal(s, 65536) * 65536, s.rock[b + SHELLS] = deal(s, 65536) * 65536;
  s.sway = deal(s, 65536);
  for (let i = 0; i < PAST; i++) tick(s);
}
function arc(i) { // the angle whose tangent is i 1024ths, 65536 to a turn
  let x = i * 1024, y = 1048576, a = 0; // turned back by smaller and smaller halvings
  const STEP = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1];
  for (let n = 0; n < STEP.length; n++) {
    const up = x > 0 ? 1 : -1, nx = x - up * (y >> n), ny = y + up * (x >> n);
    a += up * STEP[n], x = nx, y = ny;
  }
  return clip(a, 0, 8192);
}
function root(v) { // the whole root of a whole number under 2^31
  let r = 0;
  for (let b = 32768; b; b >>= 1) { const q = r + b; if (q <= 46340 && q * q <= v) r = q; }
  return r;
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return floor((((h >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function two(x) { // 2 to the x 4096ths, 4096 to one
  const i = x >> 12, f = x & 4095, m = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  return i < 0 ? m >> -i : m << i;
}
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => (((a >>> n) & 255) * (256 - f) + ((b >>> n) & 255) * f) >> 8;
  return m(16) * 65536 + m(8) * 256 + m(0);
}
function ramp(inks, t) { // a colour from a list of five, 1024 to all of the way
  const v = min(1023, t) * 4;
  return mix(inks[v >> 10], inks[(v >> 10) + 1], (v & 1023) >> 2);
}
function tick(s) { // one moment more of every shell, and of the lamp
  s.head = (s.head + 1) & (PAST - 1), s.calm = min(CALM, s.calm + 1), s.sway = (s.sway + 300) & 65535;
  for (let b = 0; b < SHELLS; b++) {
    s.at[b] = (s.at[b] + s.rate[b] + s.kick[b]) & 65535, s.kick[b] -= s.kick[b] >> 3;
    s.rock[b] += ROCK[b], s.rock[b + SHELLS] += floor(ROCK[b] * 5 / 4);
    s.gone[b * PAST + s.head] = s.at[b];
    s.swung[b * PAST + s.head] = (FAR[b] * sine(s.rock[b] >>> 16) + ((FAR[b] * 5) >> 3) * sine(s.rock[b + SHELLS] >>> 16)) >> 14;
  }
  if (--s.next <= 0) s.lit = 1, s.next = HOLD[0] + deal(s, HOLD[1]);
  const f = s.flare[(s.head - 1) & (PAST - 1)];
  s.flare[s.head] = s.lit ? min(255, f + 64) : f - ((f + 7) >> 3);
  if (s.lit && f >= 191) s.lit = 0;
  s.glow[s.head] = 224 + ((sine(s.sway) * 31) >> 14);
}

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((knob[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[2]) {
    for (let b = 0; b < SHELLS; b++) s.kick[b] = (b & 1 ? -1 : 1) * div(KICK * s.calm, CALM);
    s.calm = 0;
  }
  for (s.late += t; s.late >= 32; s.late -= 32) tick(s);
}

function polar(s, dx, dy) { // how far and which way, 65536 to a turn from straight down toward the right
  const ax = abs(dx), ay = abs(dy), hi = max(ax, ay, 1), i = div(min(ax, ay) * 1024, hi);
  let a = ay >= ax ? s.turn[i] : 16384 - s.turn[i];
  if (dy < 0) a = 32768 - a;
  return [(hi * s.sec[i]) >> 14, dx < 0 ? -a : a];
}

export function draw(display, params) {
  const s = params.st, [k1, k2, k3, k4] = s.k, back = 65536 - k1, off = (back >> 4) * (3200 + ((back >> 4) * 896 >> 12)) >> 12;
  const slow = SLOW[0] + ((SLOW[1] * off) >> 12), held = k4 >> 4;
  const wide = (k3 >> 3) - 4096, away = two(SPREAD[0] + ((SPREAD[1] * wide) >> 12) + ((SPREAD[2] * ((wide * wide) >> 12)) >> 12)), start = START.map((v) => (v * away) >> 12);
  const out = 551, far = polar(s, W * 16 - LX, H * 16 - LY)[0] - out; // how far off the panel the lamp is, and from there to the corner farthest away
  const now = (s.head + PAST - 1) * 65536 + s.late * 2048;
  for (let q = 0; q < BINS; q += 4) { // the colours, step by step away from the lamp. Out there is the light that left it some time ago
    const at = now - q * slow, i = at >> 16, f = (at >> 8) & 255, a = i & (PAST - 1), c = (i + 1) & (PAST - 1);
    const glow = s.glow[a] + (((s.glow[c] - s.glow[a]) * f) >> 8), flare = s.flare[a] + (((s.flare[c] - s.flare[a]) * f) >> 8), t = div(q * 4096, far);
    s.lite[q >> 2] = mix(mix(0, ramp(LITE, t), max(glow, flare)), 0xffffff, (flare * 200) >> 8), s.dim[q >> 2] = ramp(DIM, t);
  }
  for (let b = 0; b < SHELLS; b++) { // and how far round each shell was when the light went through it
    const g = b * PAST, e = b * BINS, first = max(0, start[b] - 2);
    let was = 0;
    for (let q = first; q < BINS; q++) {
      const at = now - max(0, q - start[b]) * slow, i = at >> 16, f = (at >> 8) & 255, a = g + (i & (PAST - 1)), c = g + ((i + 1) & (PAST - 1));
      let by = s.gone[a] + ((((s.gone[c] - s.gone[a]) << 16 >> 16) * f) >> 8) + ((s.swung[a] + (((s.swung[c] - s.swung[a]) * f) >> 8)) << 3);
      const part = (by + REST[b]) & 32767;
      by = (by + (((clip((part - 16384) * CATCH + 16384, 0, 32768) - part) * held) >> 12)) & 65535;
      const along = abs(((by - was) << 16) >> 16) * 4, round = div(41722 * PLATES[b], max(4, q + (out >> 2)));
      const steep = q === first ? round : max(round, along) + ((min(round, along) * 3) >> 3);
      s.edge[e + q] = by, s.fine[e + q] = min(65535, div(131072, steep)), was = by;
    }
  }
  const open = PLATES.map((n) => n * 262 + (((65536 - n * 524) * (k2 >> 4)) >> 12)); // how much of a plate and a gap the plate is. A thread of it is always left
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [r, a] = polar(s, x * 16 + 8 - LX, y * 16 + 8 - LY), q = clip((r - out) >> 2, 0, BINS - 1);
    let v = 256; // all of it one way, and -256 is all of it the other
    for (let b = 0; b < SHELLS && q > start[b] - 2; b++) {
      const u = (a * PLATES[b] - s.edge[b * BINS + q]) & 65535, o = open[b], fine = s.fine[b * BINS + q];
      let c = u < o ? -min(256, (min(u, o - u) * fine) >> 8) : min(256, (min(u - o, 65536 - u) * fine) >> 8);
      const d = q - start[b] + 2;
      if (d < 4) c = 256 + (((c - 256) * d) >> 2);
      v = (v * c) >> 8;
    }
    const col = mix(s.dim[q >> 2], s.lite[q >> 2], (v + 256) >> 1);
    display.setPixel(x, y, col >>> 16, (col >> 8) & 255, col & 255);
  }
}
