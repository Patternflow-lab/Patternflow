// ===== Patternflow pattern =====
// Title:   Last Passage
// Family:  last-passage
// Idea:    A string runs from the top of the panel to the bottom and sways from
//          side to side. It is not drawn. An LED shows how long ago the string
//          last went over it, and which way it was going. What it has only just
//          left is pale. Then the colour comes, orange and red where it went to
//          the right, mint and teal where it went to the left, and in five
//          seconds half of that is gone. So the string is wherever the pale
//          edge is, and behind it lie the places where it turned back before,
//          the newer over the older. A shutter closes over the panel about
//          twice in a second. What the string sweeps then gets no light, and
//          so the sweeps are cut along the lines where the string was. Every
//          three to six seconds something plucks it, and a bulge runs out to
//          both ends and back.
//          (The last passage time of a moving point, and the partials of a
//          string whose ends are free to slide. Both from memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 828, sheet 830
// Round:   830
// ===============================
// @matrix 64x128
// @knobs Ripple=-1..1, Shutter=0..4, Fade=0..1, Fray=0.06..1
// Buttons: K2 tap plucks the string halfway down. From the frame it is pressed it swells toward the emptier side, and the bulge parts in two and runs to both ends. A tap within a second and a half of the last one plucks it less
//
// Knob 1: Ripple. How much the string bends. Down here it is as straight as a bar, and it swings about one point and paints a fan to either side of it. It opens halfway up, with a few slow bends. Up here it winds from edge to edge five times over, and the fans have become tongues that reach in from both sides
// Knob 2: Shutter. How long the light is kept from the panel, twice in a second. Down here never, and what the string sweeps is one piece. It opens halfway up, where dark gaps cut it into leaves. Up here little gets through, and of every sweep a few bright strokes are left
// Knob 3: Fade. How soon the light goes. It opens down here, where it takes five seconds to lose half and the panel is always full. On the way up the old sweeps sink into the dark, and up here it is gone in a fifth of a second and a white thread moves through the night
// Knob 4: Fray. How far the string comes apart into two. Down here they are one. On the way up the second leaves the first and goes its own way, and up here they cross each other and each paints over the other

const W = 64, H = 128, MODES = 6, MANY = 2, PAST = 256, BINS = 1024; // the string is a sum of so many partials, and there are two of them. So many moments are kept, 32 to a second, and light is so many steps old, 128 to a second
const { max, min, abs, floor, imul, trunc } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 16384, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const SWAY = [17448304, 22817013, 46976204, 65766686, 83214991, 99321118], FAR = [1664, 2944, 1408, 896, 576, 448]; // how fast each partial sways, 2^32 to a round in a tick, and how far, 64 to an LED. The first moves all of the string alike and the second tips it
const BENT = [[3600, 1100, -1600], [5400, -1700, -1700], [0, 9800, -3400], [0, -500, 10100], [0, -4500, 14500], [0, -5000, 13000]]; // how much of each partial there is with K1 down, and what K1 and its square add, 4096 to one
const SPRING = [36, 40, 150, 340, 620, 980], DRAG = [500, 560, 600, 660, 740, 820]; // a pluck rings faster than the string sways. How hard each partial is pulled back and how much it loses in a tick, 4096 to one
const BUMP = [1230, 2370, 2050, 1500, 900, 500], PULL = [10, 26, 40, 48, 48, 40, 28, 16]; // how much of each partial there is in a bulge, 4096 to an LED, and how it is pulled out tick by tick, 256 to all of it
const WAIT = [96, 96], ENDS = [6554, 52429], STRONG = [20, 16]; // how long until it is plucked again, at least and up to so much more, how far down the string, 65536 to all of it, and by how many LEDs
const CALM = 48, TAP = 66; // how long before a tap counts in full, and by how many LEDs it plucks
const PER = 896, SHUT = [520, -640, 720]; // the shutter opens anew every so often, 2048 to a second, and for so much of that K2, its square and its cube keep it shut
const FADE = [-475000, 393000, -94000, 6554, 200], EMBER = 520; // how fast the light goes with K3 down, and how much faster K3 and its square make it, and how fast the pale edge goes and the embers, 65536 to a halving. And how much there is of those
const NIGHT = 0x080a24, THREAD = 0xfffaec;
const INK = [[NIGHT, 0x083664, 0x0e96a0, 0x82e6be, 0xf5ffe1], [NIGHT, 0x5c0c48, 0xe02c46, 0xff9654, 0xfff0cd]]; // where it went to the left, and where it went to the right

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    two: new Int32Array(257), ink: [new Uint32Array(BINS), new Uint32Array(BINS)], phi: new Int16Array(H * MODES), seen: [-1, -1, -1],
    at: new Uint32Array(MANY * MODES), far: new Int32Array(MANY * MODES), x: new Int32Array(MANY * MODES), go: new Int32Array(MANY * MODES), push: new Int32Array(MANY * MODES), pull: 0,
    raw: new Int16Array(MANY * PAST * MODES), bent: new Int16Array(MANY * PAST * MODES), head: 0, late: 0, beat: 0, many: 1, next: 90, calm: CALM,
  };
  for (let i = 0, e = 16777216; i <= 256; i++) s.two[i] = e >> 9, e = floor(e * 16822703 / 16777216); // 2 to the i 256ths
  for (let y = 0; y < H; y++) for (let m = 0; m < MODES; m++) s.phi[y * MODES + m] = cosine(m * (2 * y + 1) * 128) >> 2;
  for (let i = 0; i < MANY * MODES; i++) s.at[i] = deal(s, 65536) * 65536, s.far[i] = (FAR[i % MODES] * (768 + deal(s, 512))) >> 10;
  for (let i = 0; i < PAST; i++) tick(s);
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
const cosine = (t) => sine(t + 16384);
function two(s, x) { // 2 to the x 65536ths, 16384 to one
  const i = x >> 16, f = (x >> 8) & 255, m = s.two[f] + (((s.two[f + 1] - s.two[f]) * (x & 255)) >> 8);
  return i > 0 ? m << (i - 1) : i < -30 ? 0 : m >> (1 - i);
}
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => ((a >>> n) & 255) + (((((b >>> n) & 255) - ((a >>> n) & 255)) * f) >> 8);
  return m(16) * 65536 + m(8) * 256 + m(0);
}

function pluck(s, at, size) { // at from 0 to 65536 down the string, and size in LEDs to the right
  for (let i = 0; i < MANY * MODES; i++) s.push[i] = ((BUMP[i % MODES] * cosine((i % MODES) * (at >> 1))) >> 14) * size;
  s.pull = PULL.length;
}
function bend(s, n, i) { // what the knobs make of one moment of a string. They work on all of the past at once, so nothing has to wait for the string
  const k1 = s.k[0] >> 4, k4 = (s.k[3] >> 4) * (6144 - (s.k[3] >> 5)) >> 12, sq = (k1 * k1) >> 12;
  for (let m = 0; m < MODES; m++) {
    const a = s.raw[i * MODES + m], b = s.raw[(n * PAST + i) * MODES + m];
    s.bent[(n * PAST + i) * MODES + m] = ((a + (((b - a) * k4) >> 12)) * (BENT[m][0] + ((BENT[m][1] * k1 + BENT[m][2] * sq) >> 12))) >> 12;
  }
}
function tick(s) { // the moment that is written down is the next one, and the picture is on its way there
  if (--s.next <= 0) { const at = ENDS[0] + deal(s, ENDS[1]), side = deal(s, 2) ? 1 : -1; pluck(s, at, side * (STRONG[0] + deal(s, STRONG[1]))), s.next = WAIT[0] + deal(s, WAIT[1]); }
  s.head = (s.head + 1) & (PAST - 1), s.beat = (s.beat + 1) % (PER >> 6), s.calm = min(CALM, s.calm + 1);
  const i = (s.head + 1) & (PAST - 1);
  for (let j = 0; j < MANY * MODES; j++) {
    const m = j % MODES, n = j < MODES ? 0 : 1;
    s.at[j] = (s.at[j] + SWAY[m] + (SWAY[m] >> 6) * n * 3) >>> 0; // the second a little faster
    s.go[j] -= ((s.x[j] * SPRING[m]) >> 12) + ((s.go[j] * DRAG[m]) >> 12);
    s.x[j] += s.go[j] + (s.pull ? (s.push[j] * PULL[PULL.length - s.pull]) >> 8 : 0);
    s.raw[(n * PAST + i) * MODES + m] = ((s.far[j] * sine(s.at[j] >>> 16)) >> 14) + (s.x[j] >> 6);
  }
  if (s.pull) s.pull--;
  for (let n = 0; n < s.many; n++) bend(s, n, i);
}
function glow(s) { // the colour of light so old
  const k = s.k[2] >> 4, fall = two(s, FADE[0] + ((FADE[1] * (k >> 2) + FADE[2] * (((k * k) >> 14))) >> 10)), rest = (EMBER * (((4096 - k) * (4096 - k)) >> 12)) >> 12;
  for (let i = 0; i < BINS; i++) {
    const v = min(4095, (two(s, -i * FADE[3]) * 1250 + two(s, -min(i * fall, 1900000)) * (2846 - rest) + two(s, -i * FADE[4]) * rest) >> 14);
    for (let d = 0; d < 2; d++) s.ink[d][i] = mix(INK[d][v >> 10], INK[d][(v >> 10) + 1], (v & 1023) >> 2);
  }
}
function where(s, n, i, y) { // where a string was at one moment, 64 to an LED
  const p = (n * PAST + i) * MODES, f = y * MODES;
  let x = 0;
  for (let m = 0; m < MODES; m++) x += s.bent[p + m] * s.phi[f + m];
  return W * 32 + (x >> 12);
}
function here(s, n, y) { // and where it is
  const a = where(s, n, s.head, y);
  return a + (((where(s, n, (s.head + 1) & (PAST - 1), y) - a) * s.late) >> 5);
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
  s.on = 1, s.many = s.k[3] ? MANY : 1;
  if (input && input.btnPressed && input.btnPressed[1]) pluck(s, 32768, div((where(s, 0, s.head, H >> 1) > W * 32 ? -TAP : TAP) * s.calm, CALM)), s.calm = 0;
  for (s.late += t; s.late >= 32; s.late -= 32) tick(s);
  if (s.k[0] !== s.seen[0] || s.k[3] !== s.seen[2]) {
    s.seen[0] = s.k[0], s.seen[2] = s.k[3];
    for (let n = 0; n < s.many; n++) for (let i = 0; i < PAST; i++) bend(s, n, i);
  }
  if (s.k[2] !== s.seen[1]) s.seen[1] = s.k[2], glow(s);
}

function lit(t, open, rise) { // how much light has come through the shutter until then
  const q = t % PER, all = open - (rise >> 1);
  return div(t, PER) * all + (q < rise ? div(q * q, rise * 2) : q < open ? q - (rise >> 1) : all);
}

// Row by row, back through the past. Where the string is now it has been most lately, and as it is followed back it
// comes to LEDs on the left or on the right that it has not come to yet. Each of them is met once, and the first
// time it is met is the last time the string went over it. When the whole row has been met the rest of the past does
// not matter.
export function draw(display, params) {
  const s = params.st, { ink, late, head, many } = s, last = new Int32Array(W), col = new Uint32Array(W), now = new Int32Array(MANY), to = new Int32Array(MANY);
  const k2 = s.k[1] >> 4, shut = (k2 * (SHUT[0] + ((k2 * (SHUT[1] + ((k2 * SHUT[2]) >> 12))) >> 12))) >> 12, open = PER - shut, rise = max(1, (shut * 3) >> 3), beat = s.beat * 64 + late * 2 + PER * 21, thread = clip((s.k[2] >> 7) - 256, 0, 256);
  for (let n = 0; n < many; n++) to[n] = here(s, n, 0);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) last[x] = BINS * 32 - 2 + (x * 64 + 32 < to[0] ? 1 : 0); // where it has not been for eight seconds, it is still on the side it went to
    for (let n = 0; n < many; n++) {
      let lo = now[n] = to[n], hi = lo, px = lo, old = 0; // it has covered all from lo to hi
      to[n] = y < H - 1 ? here(s, n, y + 1) : lo;
      for (let a = 0; a < PAST - 2; a++) {
        const x = where(s, n, (head - a) & (PAST - 1), y), age = late * 2 + a * 64; // 2048 to a second
        if (x < lo) { // it came from the left
          const from = max(0, (x + 31) >> 6), end = min(W, (lo + 31) >> 6);
          if (from < end) for (let c = from, per = div((age - old) * 256, px - x); c < end; c++) last[c] = min(last[c], (old + (((px - c * 64 - 32) * per) >> 8)) * 2 + 1);
          lo = x;
        } else if (x > hi) {
          const from = max(0, (hi + 31) >> 6), end = min(W, (x + 32) >> 6);
          if (from < end) for (let c = from, per = div((age - old) * 256, x - px); c < end; c++) last[c] = min(last[c], (old + (((c * 64 + 32 - px) * per) >> 8)) * 2);
          hi = x;
        }
        px = x, old = age;
        if (lo <= 32 && hi >= W * 64 - 32) break;
      }
    }
    for (let x = 0; x < W; x++) {
      const age = last[x] >> 1;
      col[x] = ink[last[x] & 1][age >> 4];
      if (shut) { // the shutter goes by when the light fell, so the gaps stay where they are. While the string crosses an LED it may open and close
        const wide = clip(min(abs(age - (last[x ? x - 1 : 1] >> 1)), abs(age - (last[x < W - 1 ? x + 1 : W - 2] >> 1))), 16, PER), from = beat - age - (wide >> 1);
        col[x] = mix(NIGHT, col[x], min(256, div((lit(from + wide, open, rise) - lit(from, open, rise)) * 256, wide)));
      }
    }
    for (let n = 0; n < many; n++) { // the string stands somewhere within an LED, and that one takes some of both sides
      const c = now[n] >> 6, f = now[n] & 63;
      if (c < 0 || c >= W) continue;
      if (f < 32 && c > 0) col[c] = mix(col[c], col[c - 1], f * 4);
      if (f >= 32 && c < W - 1) col[c] = mix(col[c], col[c + 1], 256 - f * 4);
    }
    for (let x = 0; x < W; x++) {
      let w = 0;
      if (thread) for (let n = 0; n < many; n++) w = max(w, 256 - div(abs(x * 64 + 32 - now[n]) * 256, max(64, abs(to[n] - now[n]))));
      const t = w > 0 ? mix(col[x], THREAD, (w * thread) >> 8) : col[x];
      display.setPixel(x, y, t >>> 16, (t >> 8) & 255, t & 255);
    }
  }
}
