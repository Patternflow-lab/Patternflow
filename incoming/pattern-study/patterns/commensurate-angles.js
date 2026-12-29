// ===== Patternflow pattern =====
// Title:   Commensurate Angles
// Family:  halvings
// Idea:    A hundred and twenty-eight straight threads, each with the same faint light. They are one bundle cut in half seven times, and at some of the cuts the two halves turn against each other, all by the same angle. While that angle is on its way they cross everywhere and the panel is a dark weave that swings. Then it comes to an exact thirty, forty-five or ninety degrees, and in that frame sixteen or thirty-two of them lie on one line, one on top of another, and the line burns. Nothing is ever lit or put out. A line is only as bright as the number of threads on it. They lie still for a third of a second, lean out of it slowly, go faster and faster and stop dead in the next place. Every third time all of them end up in a handful of lines and the rest of the panel is black
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 785, sheet 787. That two layers turned over each other fall into step at a few angles and at no others is what M. L. Kronberg and F. H. Wilson found in the grains of recrystallized copper (1949). From memory. Round 774, Detailed Balance, also kept the number of lights as it was, and moved them about on a grid
// Round:   787
// ===============================
// @matrix 64x128
// @knobs Bow=0..1, Spread=0..2, Dashes=0..1, Planes=0.06..1
// Buttons: K4 tap puts all the threads in their next place in the frame it is pressed, wherever they were on the way
//
// Knob 1: how far every half is turned past its angle, a full step at the first cut and half as much at each one after it. It opens with none, and the threads are straight and square to each other. Turned up, the threads of a bundle spread like a hand of straight lines round a bend, no two lie on each other any more, and where they pass closest they draw bright curves, then loops round black holes
// Knob 2: how far the halves are set apart. All the way to the right they lie side by side over the whole panel, and that is where it opens. To the left every bundle draws in on itself until there are eight stout cords in two places, with the panel black between them
// Knob 3: how much of every thread is cut away. It opens with none. To the right a gap opens at every sixteenth LED and grows, at the same distance from the middle of the panel on all of them, until the threads are short dashes in rows and the weave is a field of sparks
// Knob 4: how many of the cuts turn. It opens with all of them. To the right the finest one stops turning first, then the next, so threads that lie side by side stay so, two, four, eight and at last sixteen abreast, and in the end the weave is a few wide sheets of light, brighter where one lies over another
//
// Everything after this line is whole numbers, and firmware does the same sums. No knob has to wait, because every frame is drawn anew from the angles.
const W = 64, H = 128, WIDE = 66, CUTS = 7, MANY = 128, HALF = 14336, FIRST = 8704, ONE = 64; // the buffer with an LED to spare on either side, how often the bundle is halved and how many threads that makes, half of a thread's length and half of the first cut, 256 to an LED, and the light of one thread in an LED
const PERIOD = 4096; // knob 3 cuts a thread every sixteen LEDs
const NEAR = [448, 128, 128, 96, 96, 96, 96]; // how much is left of the way apart when knob 2 is all the way to the left, 512 to all of it, cut by cut
const HOLD = 300, MOVE = 2100, BEAT = HOLD + MOVE; // how long the threads lie still and how long they take to the next place, in ms
const MESH = [ // the angle all halves turn by, in degrees, which of the seven cuts turn and which way, how the whole lies, 48 to a turn, and how far its middle is from the panel's, in LEDs
  [45, '+000+0-', 1, 7, 12], [30, '000+0++', 1, -6, -17], [30, '000-0-+', 3, 9, -18], [30, '++00-++', 22, -1, -19],
  [45, '000++++', 5, 0, -22], [30, '++00-++', 20, 3, -7], [45, '+0000--', 2, -2, -19], [45, '0+000-+', 4, 4, -19],
  [45, '0000+0-', 19, 10, 6], [45, '+0000++', 14, 3, 15], [30, '000+-0-', 10, 6, -10], [30, '+00-+0+', 2, 7, -11],
  [30, '0+00+--', 18, 7, 24], [45, '-+000-+', 18, 9, -11], [30, '+0+-00-', 19, 2, 20], [45, '0-000+-', 23, -5, -24],
];
const FEW = [ // and the ones where every thread ends up in a handful of lines
  [90, '+-0+-0+', 17, -7, -9], [90, '-0-000-', 9, 6, 5], [90, '0+00++-', 22, 3, -23], [90, '+--00+0', 6, -9, -21],
  [90, '++0-+0-', 4, 2, 9], [90, '-+0+00-', 20, -4, -17], [90, '-0+000-', 17, -3, -13], [90, '0---00+', 7, -4, 3],
  [90, '-+-++++', 13, -4, -5], [90, '---0+0+', 8, -2, 22], [90, '0+0++0+', 6, 8, -6], [90, '+0-0-++', 21, -5, -5],
];
const GLOW = [[0, 0, 0, 0], [64, 0, 46, 58], [160, 0, 74, 92], [320, 0, 104, 126], [576, 110, 196, 170], [896, 255, 224, 176], [2048, 255, 252, 236]]; // the color of so much light, 64 to a thread. Up to three threads it stays dark, so that a weave can swing fast and not flash
const LOW = [0, 0, 0, 15], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const wave = (sin, a) => { const j = (a & 65535) >> 6; return sin[j] + (((sin[j + 1] - sin[j]) * (a & 63)) >> 6); }; // 16384 to one, 65536 to a turn

function deal(s) { // where they go next: two weaves, and then a place with only a few lines
  s.from.set(s.to);
  const few = s.beat % 3 === 2 ? 1 : 0, list = few ? FEW : MESH, { from, to } = s;
  let j = roll(s, list.length);
  if (j === s.last[few]) j = (j + 1) % list.length;
  s.last[few] = j, s.beat = (s.beat + 1) % 3;
  const hand = roll(s, 2) ? 1 : -1, [angle, cuts, lie, right, down] = list[j]; // each of them comes as it is or in a mirror
  for (let i = 0; i < CUTS; i++) to[i] = (cuts[i] === '+' ? hand : cuts[i] === '-' ? -hand : 0) * div(angle * 65536, 360);
  s.swing = ((hand * div(lie * 65536, 48) - from[7] + 16384) & 32767) - 16384; // the whole never has to turn more than a quarter
  to[7] = (from[7] + s.swing) & 65535, to[8] = 8192 + hand * right * 256, to[9] = 16384 + down * 256;
}
export function setup(params) {
  const ints = (n) => new Int32Array(n);
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), sin: ints(1025), glow: ints(256 * 3), light: new Uint16Array(WIDE * H), x: ints(MANY), y: ints(MANY), a: ints(MANY), from: ints(10), to: ints(10), last: [-1, -1], swing: 0, beat: 0, t: HOLD + 400, part: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  for (let i = 0, j = 0; i < 256; i++) {
    while (j < GLOW.length - 2 && i * 8 >= GLOW[j + 1][0]) j++;
    const a = GLOW[j], b = GLOW[j + 1], f = div((i * 8 - a[0]) * 256, b[0] - a[0]);
    for (let z = 0; z < 3; z++) s.glow[i * 3 + z] = a[z + 1] + (((b[z + 1] - a[z + 1]) * f) >> 8);
  }
  deal(s), deal(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000, s.t += ms;
  if (input && input.btnPressed && input.btnPressed[3]) s.t = 0, deal(s); // they are there at once
  if (s.t >= BEAT) s.t -= BEAT, deal(s);
}
export function draw(display, params) {
  const s = params.st, { k, sin, glow, light, x, y, a, from, to } = s;
  const u = s.t < HOLD ? 0 : div((s.t - HOLD) * 4096, MOVE), go = (((u * u) >> 12) * u) >> 12; // slow to leave and faster all the way, until they stop dead
  const w = max(0, (u * 3 - 4096) >> 1), late = (((w * w) >> 12) * w) >> 12; // the four finer cuts set out a third of the way later and get there in the same frame, so a line that burns swings whole for a while before it comes apart
  const on = (i, e) => from[i] + (((to[i] - from[i]) * e) >> 12);
  const bow = k[0] * 36, flat = k[3] - 15, apart = max(k[1], flat), push = (flat * apart * 3) >> 12;
  x[0] = on(8, go), y[0] = on(9, go), a[0] = from[7] + ((s.swing * go) >> 12);
  for (let i = 0, n = 1; i < CUTS; i++, n *= 2) { // every bundle becomes two, side by side, and they turn against each other
    const far = ((FIRST >> i) * (NEAR[i] + (((512 - NEAR[i]) * apart) >> 9))) >> 9, turn = ((on(i, i < 3 ? go : late) * (i < 3 ? 256 : clip(496 - i * 40 - flat * 2, 0, 256))) >> 8) + (bow >> i);
    for (let j = 0; j < n; j++) {
      const p = -(far * wave(sin, a[j])) >> 14, q = (far * wave(sin, a[j] + 16384)) >> 14;
      x[j + n] = x[j] + p, y[j + n] = y[j] + q, a[j + n] = a[j] + turn, x[j] -= p, y[j] -= q, a[j] -= turn;
    }
  }
  light.fill(0);
  const cutUp = k[2] > 0, dash = 384 + (((256 - k[2]) * (256 - k[2]) * 13) >> 9), each = div((ONE + ((push * dash) >> 11)) * (6144 + dash * 5), dash * 8); // half of what is left of every sixteen LEDs, and the light of one thread, which grows a little as there is less of it
  for (let j = 0; j < MANY; j++) { // a thread is one LED for every line it crosses, or for every column if it lies flatter than that, shared between two
    const c = wave(sin, a[j] + 16384), z = wave(sin, a[j]), up = abs(z) >= abs(c), size = abs(up ? z : c), lean = up ? div(c * 16384, z) : div(z * 16384, c), long = up ? y[j] : x[j], side = up ? x[j] : y[j], reach = (HALF * size) >> 14;
    const first = max(0, (long - reach + 127) >> 8), last = min(up ? H - 1 : W - 1, (long + reach - 128) >> 8), full = div(each * 16384, size), pace = div(4194304, size), start = first * 256 + 128 - long, wide = up ? W : H;
    let f = (side - 128) * 256 + ((start * lean) >> 6), l = 1048576 + ((((x[j] - 8192) * c + (y[j] - 16384) * z) >> 14) * ((up ? z : c) < 0 ? -1 : 1)) + ((start * pace) >> 8); // how far along it is from where it passes closest to the middle of the panel, so that threads side by side are cut side by side
    for (let i = first; i <= last; i++, f += lean * 4, l += pace) {
      const g = f >> 16, h = (f >> 11) & 31;
      if (g < -1 || g >= wide) continue;
      const lit = cutUp ? (full * clip(dash + 128 - abs((l & (PERIOD - 1)) - 2048), 0, 256)) >> 8 : full, near = (lit * (32 - h)) >> 5, next = (lit * h) >> 5;
      if (up) { const o = i * WIDE + g + 1; light[o] = min(65535, light[o] + near), light[o + 1] = min(65535, light[o + 1] + next); }
      else { const o = g * WIDE + i + 1; if (g >= 0) light[o] = min(65535, light[o] + near); if (g < H - 1) light[o + WIDE] = min(65535, light[o + WIDE] + next); }
    }
  }
  for (let v = 0; v < H; v++) for (let i = 0; i < W; i++) { const o = min(255, light[v * WIDE + i + 1] >> 3) * 3; display.setPixel(i, v, glow[o], glow[o + 1], glow[o + 2]); }
}
