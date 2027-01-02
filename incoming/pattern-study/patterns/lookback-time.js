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
// @knobs Speed=-1..1, Cover=0..4, Spread=-1..1, Ratchet=0.06..1
// Buttons: K3 tap spins every shell on
//
// Knob 1: Speed.
// Knob 2: Cover.
// Knob 3: Near.
// Knob 4: Swing.

const W = 64, H = 128, SHELLS = 3, PAST = 512, BINS = 576; // so many moments of every shell are kept, 32 to a second, and so many steps out from the lamp, 4 to an LED
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, -1, 0.06], SPAN = [32768, 16384, 32768, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const START = [-48, 80, 190], PLATES = [13, 9, 17]; // how far out each shell is, 4 to an LED, and how many plates are on it all the way round
const DRIFT = [600, -480, 390], ROCK = [17800000, 23900000, 15600000], FAR = [2496, 1924, 2539]; // how far a shell turns in a tick, 65536 to a plate and a gap. How fast it swings, 2^32 to a round in a tick, and how far, 8192 to a plate and a gap
const REST = [18462, 15303, 21622], CATCH = 6; // with K4 up a shell stands still every half of a plate and a gap. Where the standing places are, and how many times faster than its turning it goes from one to the next
const SLOW = [4700, 30000]; // how many moments light needs for a quarter of an LED, 65536 to one, with K1 up, and what K1 adds on the way down
const LX = -160, LY = -288, OUT = 329, SPREAD = [5000, 7200, 2700]; // where the lamp is, 16 to an LED, across and down, and how far that is from the corner of the panel. And how far K3 spreads the shells, in doublings, 4096 to one, halfway up and what the knob and its square add
const THREAD = 300; // how wide a plate is with K2 down, for each of them that is on the shell, 65536 to a plate and a gap. Halfway round is 32768 and that is K2 up
const KICK = 32768, CALM = 2560, EASE = 600; // how far a tap slides the plates, 65536 to a plate and a gap, how long before a tap counts in full, and how long the plates take to get there, slower and slower, 1024 to a second
const HOLD = [[56, 56], [40, 40]], TURN = 18; // how many ticks the lamp is white, at least and up to so much more, and how many it is not. And how much of the way from one to the other it goes in a tick, 256 to all of it
const WHITE = [0x586068, 0xffffff], GREEN = [0x005c50, 0x18ffb0], DARK = 0x000410; // the light, from the dim side of a plate to the bright one, and none

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    turn: new Int32Array(1025), sec: new Int32Array(1025), near: new Int32Array(BINS), at: new Int32Array(SHELLS), rate: new Int32Array(SHELLS), rock: new Uint32Array(SHELLS * 2),
    gone: new Uint16Array(SHELLS * PAST), swung: new Int16Array(SHELLS * PAST), hue: new Uint8Array(PAST),
    edge: new Uint16Array(SHELLS * BINS), fine: new Uint16Array(SHELLS * BINS), through: new Uint8Array(BINS), rim: new Uint8Array(BINS), dim: new Uint32Array(BINS >> 2), lit: new Uint32Array(BINS >> 2),
    head: 0, late: 0, calm: CALM, slid: 0, push: 0, rest: 0, next: 20, lamp: 0,
  };
  for (let i = 0; i <= 1024; i++) s.turn[i] = arc(i), s.sec[i] = root(268435456 + i * i * 256); // the eighth of a turn, 8192 to it, and how much longer the slant is, 16384 to one
  for (let q = 0; q < BINS; q++) s.near[q] = div(667552, q + (OUT >> 2)); // how much of a turn goes by in an LED along an arc, 1048576 to all of it
  for (let b = 0; b < SHELLS; b++) s.at[b] = deal(s, 65536), s.rate[b] = (DRIFT[b] * (928 + deal(s, 192))) >> 10, s.rock[b] = deal(s, 65536) * 65536, s.rock[b + SHELLS] = deal(s, 65536) * 65536;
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
function tick(s) { // one moment more of every shell, and of the lamp
  s.head = (s.head + 1) & (PAST - 1);
  for (let b = 0; b < SHELLS; b++) {
    s.at[b] = (s.at[b] + s.rate[b]) & 65535, s.rock[b] += ROCK[b], s.rock[b + SHELLS] += floor(ROCK[b] * 5 / 4);
    s.gone[b * PAST + s.head] = s.at[b];
    s.swung[b * PAST + s.head] = (FAR[b] * sine(s.rock[b] >>> 16) + ((FAR[b] * 5) >> 3) * sine(s.rock[b + SHELLS] >>> 16)) >> 14;
  }
  if (--s.next <= 0) s.lamp = 1 - s.lamp, s.next = HOLD[s.lamp][0] + deal(s, HOLD[s.lamp][1]);
  s.hue[s.head] = clip(s.hue[(s.head - 1) & (PAST - 1)] + (s.lamp ? TURN : -TURN), 0, 255);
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
  if (input && input.btnPressed && input.btnPressed[2]) s.push += div(KICK * s.calm, CALM), s.calm = 0, s.rest = EASE;
  const go = s.rest <= t * 2 ? s.push : div(s.push * t * 2, s.rest);
  s.push -= go, s.rest = max(0, s.rest - t), s.slid = (s.slid + go) & 65535, s.calm = min(CALM, s.calm + t);
  for (s.late += t; s.late >= 32; s.late -= 32) tick(s);
}

function polar(s, dx, dy) { // how far from the lamp, 16 to an LED, and which way, 65536 to a turn from straight down toward the right
  const hi = max(dx, dy), i = div(min(dx, dy) * 1024, hi);
  return [(hi * s.sec[i]) >> 14, dy >= dx ? s.turn[i] : 16384 - s.turn[i]];
}

export function draw(display, params) {
  const s = params.st, [k1, k2, k3, k4] = s.k, back = (65536 - k1) >> 4, slow = SLOW[0] + ((SLOW[1] * ((back * (3200 + ((back * 896) >> 12))) >> 12)) >> 12);
  const wide = (k3 >> 3) - 4096, away = two(SPREAD[0] + ((SPREAD[1] * wide) >> 12) + ((SPREAD[2] * ((wide * wide) >> 12)) >> 12)), start = START.map((v) => max(v, (v * away) >> 12)); // the first stays where it is
  const grown = ((k2 >> 4) * (6144 - (k2 >> 5))) >> 12, held = ((k4 >> 4) * (6144 - (k4 >> 5))) >> 12, now = (s.head + PAST - 1) * 65536 + s.late * 2048;
  for (let q = 0; q < BINS; q += 4) { // what colour the lamp was, step by step away from it. Out there is the light that left it some time ago
    const at = now - q * slow, i = at >> 16, a = s.hue[i & (PAST - 1)], hue = a + (((s.hue[(i + 1) & (PAST - 1)] - a) * ((at >> 8) & 255)) >> 8);
    s.dim[q >> 2] = mix(WHITE[0], GREEN[0], hue), s.lit[q >> 2] = mix(WHITE[1], GREEN[1], hue);
  }
  const half = PLATES.map((n) => (n * THREAD + (((32768 - n * THREAD) * grown) >> 12)) >> 1), up = half.map((o) => div(8388608, o)), down = half.map((o) => div(8388608, 32768 - o)); // how much of a plate and a gap half of a plate is, and how fast it gets brighter across the one and dimmer across the other
  s.through.fill(0), s.rim.fill(4);
  for (let b = 0; b < SHELLS; b++) { // and where the middle of a plate was on each shell when the light went through it
    const g = b * PAST, e = b * BINS, first = max(0, start[b] - 1), slid = (b & 1 ? -s.slid : s.slid) + half[b];
    let was = 0;
    for (let q = first; q < BINS; q++) {
      const at = now - max(0, q - start[b]) * slow, i = at >> 16, f = (at >> 8) & 255, a = g + (i & (PAST - 1)), c = g + ((i + 1) & (PAST - 1));
      let by = s.gone[a] + ((((s.gone[c] - s.gone[a]) << 16 >> 16) * f) >> 8) + ((s.swung[a] + (((s.swung[c] - s.swung[a]) * f) >> 8)) << 3);
      const part = (by + REST[b]) & 32767;
      by = by + slid + (((clip((part - 16384) * CATCH + 16384, 0, 32768) - part) * held) >> 12);
      const along = abs(((by - was) << 16) >> 16) * 4, round = (s.near[q] * PLATES[b]) >> 4;
      const steep = q === first ? round : max(round, along) + ((min(round, along) * 3) >> 3);
      s.edge[e + q] = by, s.fine[e + q] = min(65535, div(131072, steep)), s.through[q] = b + 1, s.rim[q] = min(4, q - start[b] + 2), was = by;
    }
  }
  for (let y = 0; y < H; y++) {
    let [r0, a0] = polar(s, 8 - LX, y * 16 + 8 - LY);
    for (let x = 0; x < W; x += 4) { // an arc is as good as straight over four LEDs
      const [r1, a1] = polar(s, x * 16 + 72 - LX, y * 16 + 8 - LY);
      for (let n = 0; n < 4; n++) {
        const q = clip((((r0 * (4 - n) + r1 * n) >> 2) - OUT) >> 2, 0, BINS - 1), a = (a0 * (4 - n) + a1 * n) >> 2, last = s.through[q] - 1;
        let v = -256, c = 0, w = 0; // all of it dark, and 256 is all of it lit. Every plate turns one into the other
        for (let b = 0; b <= last; b++) {
          w = ((a * PLATES[b] - s.edge[b * BINS + q]) << 16) >> 16, c = clip(((abs(w) - half[b]) * s.fine[b * BINS + q]) >> 8, -256, 256);
          if (b === last) c = 256 + (((c - 256) * s.rim[q]) >> 2);
          v = (v * c) >> 8;
        }
        const o = half[last], sheen = abs(w) <= o ? ((w + o) * up[last]) >> 16 : w > 0 ? 256 - (((w - o) * down[last]) >> 16) : ((-o - w) * down[last]) >> 16;
        const col = mix(DARK, mix(s.dim[q >> 2], s.lit[q >> 2], sheen), (v + 256) >> 1);
        display.setPixel(x + n, y, col >>> 16, (col >> 8) & 255, col & 255);
      }
      r0 = r1, a0 = a1;
    }
  }
}
