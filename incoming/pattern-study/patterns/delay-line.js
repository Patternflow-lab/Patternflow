// ===== Patternflow pattern =====
// Title:   Delay Line
// Family:  delayline
// Idea:    One thing happens on this panel. Slabs of light, a fat one and a thin one in turn and longer than the panel is tall, stand at some angle, and then all at once they swing round and strike at another. The panel does not see it all at once. Every line of LEDs is told a little later than the line above it, so the new angle comes down the panel like a blind while everything under it still stands the old way. Where the blow arrives it is white hot, because what stops that fast has to put its speed somewhere, and it cools through gold and red until it goes out and turns blue. For as long as the news is on its way there are two moments on the panel, and it is cut along the line where they meet.
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 782, sheet 784; a delay line is the part of a PAL colour television that holds back one line of the picture until the next one comes (W. Bruch, 1963), a picture taken a line at a time bends whatever turns in it, as in J. H. Lartigue's racing car (1912), and sheet 100, Rolling Shutter, did that to words
// Round:   784
// ===============================
// @matrix 64x128
// @knobs Lag=-1..1, Slices=0..2, Slabs=-1..1, Swing=0.06..1
// Buttons: K4 tap strikes at once, and that one every line sees in the frame it is pressed. All of the panel is at the new angle and white hot. In a quick roll of taps it is a third of the panel at a time, top, middle and bottom
//
// Knob 1: how long it takes the last line to hear. All the way to the left every line sees the same moment and the slabs jump whole. It opens at nine tenths of a second from top to bottom. All the way to the right it takes three seconds, and two or three blows are on their way down the panel one after another
// Knob 2: how many slices the panel is cut in, and the news runs down all of them at once. It opens all the way to the right, where the panel is one. To the left there are two, three and then more, until all the way to the left every other line is late and two angles are woven through each other
// Knob 3: how many slabs there are. To the left one of them fills the panel, and to the right there are more and thinner ones until the thin ones are two LEDs
// Knob 4: how long a swing takes, and the longer it takes, the further it goes round. It opens all the way to the left, where the slabs are at the new angle in a fifth of a second and stand still until the next blow, so nearly all of their edges are straight. What is still turning when a line looks is drawn bent, and all the way to the right the slabs go most of a turn each time and never stand still, so nothing on the panel is straight and they come out as arcs and hooks
//
// Everything after this line is whole numbers, and firmware does the same sums. Nothing is kept but the last seven blows, so a knob is read as it stands and the whole picture answers it in the same frame.
const W = 64, H = 128, KEPT = 7, REST = 1200, MORE = 1000, FAST = 220, COOL = 260, ROLL = 400, ROUND = 10; // how many blows are remembered, how long it is from one to the next at least and how much longer it can be, how long the quickest swing takes, how long until a line has lost half its heat, how soon after one tap the next is part of a roll, all in thousandths of a second, and how much further the slowest swing goes round, in sixteenths of a turn
const TALL = [2, 3, 5, 8, 13, 22, 43, 64, 128]; // K2's, how many lines there are to a slice
const LAG = [0, 900, 3000], WIDE = [2560, 1280, 512]; // K1's, thousandths of a second, and K3's, how far it is from one fat slab to the next in sixteenths of an LED, at the left, in the middle and at the right
const HEAT = [0, 70, 255, 10, 30, 175, 75, 0, 45, 215, 15, 0, 255, 110, 0, 255, 210, 80, 255, 252, 235]; // from cold to white hot
const LOW = [-256, 0, -256, 15], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const { min, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (t, k) => (k < 0 ? t[1] + (((t[1] - t[0]) * k) >> 8) : t[1] + (((t[2] - t[1]) * k) >> 8));
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const slow = (s) => ((s.k[3] - 15) * 256 / 241) | 0, far = (s) => slow(s) * ROUND;
const blow = (s, who) => { // the next blow, 40 to 120 degrees on and up to 20 LEDs off the middle, with a longer wait after a longer way, and who hears of it: 0 for one line after another, 7 for all of them at once, and 1, 2 or 4 for one third of the panel
  const { age, turn, off, wait, told } = s, way = roll(s, 3) ? 1 : -1, by = 460 + roll(s, 900), to = turn[0] + way * by, aside = roll(s, 41) - 20;
  s.base = (s.base + way * far(s)) & 4095;
  for (let i = KEPT - 1; i; i--) age[i] = age[i - 1], turn[i] = turn[i - 1], off[i] = off[i - 1], wait[i] = wait[i - 1], told[i] = told[i - 1];
  age[0] = who ? 0 : age[1] - wait[1], turn[0] = to, off[0] = aside, wait[0] = REST + (((by - 460) * MORE / 900) | 0), told[0] = who;
  for (let i = 0, round = turn[KEPT - 1] & -4096; i < KEPT; i++) turn[i] -= round;
};
const heard = (s, i, late, third) => { while (i < KEPT - 1 && (s.told[i] ? !(s.told[i] & third) : s.age[i] < late)) i++; return min(i, KEPT - 1); }; // the last blow a line has heard of, from the i-th back
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { age: ints(KEPT), turn: ints(KEPT), off: ints(KEPT), wait: ints(KEPT), told: ints(KEPT), pose: ints(KEPT), k: ints(4), sine: ints(4096), ink: ints(256), tick: 0, tap: ROLL, third: 1, base: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i < 2048; i++) { // half a turn of a sine out of whole numbers, 8192 to one, and the other half is the same below nothing
    const p = (i * (2048 - i)) >> 7;
    s.sine[i] = (131072 * p / (163840 - 4 * p)) | 0, s.sine[i + 2048] = -s.sine[i];
  }
  for (let i = 0; i < 256; i++) {
    const at = (i * 1536 / 255) | 0, j = min(5, at >> 8), f = at - j * 256;
    for (let z = 0; z < 3; z++) s.ink[i] = s.ink[i] * 256 + ((HEAT[j * 3 + z] * (256 - f) + HEAT[j * 3 + 3 + z] * f) >> 8);
  }
  s.k[3] = LOW[3], s.turn[0] = roll(s, 4096);
  for (let i = 0; i < KEPT; i++) blow(s, 0);
  for (let i = KEPT - 1; i >= 0; i--) s.age[i] += 700 - s.age[0]; // it opens with one on its way down
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.tick += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = (s.tick / 1000) | 0;
  s.tick -= ms * 1000;
  for (let i = 0; i < KEPT; i++) s.age[i] += ms;
  s.tap = min(ROLL, s.tap + ms);
  if (s.age[0] >= s.wait[0]) blow(s, 0);
  if (input && input.btnPressed && input.btnPressed[3]) { // in a roll one third of the panel is struck after another, so that no LED goes bright and dark as fast as a hand can drum
    s.third = s.third === 4 ? 1 : s.third * 2;
    blow(s, s.tap < ROLL ? s.third : 7), s.tap = 0;
  }
}
export function draw(display, params) {
  const s = params.st, { age, turn, off, wait, told, pose, k, sine, ink } = s, lag = pick(LAG, k[0]), tall = TALL[(k[1] * 8 + 256) >> 9];
  const wide = pick(WIDE, k[2]) * 1024, half = wide >> 1, fat = (wide * 59) >> 8, thin = (wide * 8) >> 8, by = (wide * 26) >> 8; // from one fat slab to the next, 16384 to an LED, half of what a fat one and a thin one measure, and where the thin one stands
  const easy = slow(s), on = far(s);
  pose[0] = turn[0] + s.base;
  for (let i = 1; i < KEPT; i++) pose[i] = pose[i - 1] + turn[i] - turn[i - 1] + (turn[i] < turn[i - 1] ? -on : on);
  for (let y = 0; y < H; y++) {
    const late = ((y % tall) * lag / (tall - 1)) | 0, third = y < 43 ? 1 : y < 86 ? 2 : 4, i = heard(s, 0, late, third);
    const since = told[i] ? age[i] : age[i] - late, swing = told[i] ? 0 : FAST + (((wait[i] - FAST) * easy) >> 8);
    let a = pose[i], o = off[i] * 256, cool = since - swing; // how long ago it struck
    if (cool < 0) { // still turning
      const from = heard(s, i + 1, late, third), f = ((since << 10) / swing) | 0;
      a = pose[from] + (((a - pose[from]) * f) >> 10), o = off[from] * 256 + (((off[i] - off[from]) * f) >> 2), cool += wait[i];
    }
    const c = sine[(a + 1024) & 4095], e = sine[a & 4095], light = ink[(255 * COOL / (COOL + cool)) | 0];
    let u = ((2 * y - H + 1) * e - (W - 1) * c - o * 64 + half) % wide;
    if (u < 0) u += wide;
    for (let x = 0; x < W; x++) {
      const lit = abs(u - half) < fat || abs(u - by) < thin ? light : 0;
      display.setPixel(x, y, lit >> 16, (lit >> 8) & 255, lit & 255);
      u += 2 * c;
      if (u >= wide) u -= wide; else if (u < 0) u += wide;
    }
  }
}
