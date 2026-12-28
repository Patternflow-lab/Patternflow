// ===== Patternflow pattern =====
// Title:   Second Law
// Family:  wake
// Idea:    Light is spread over the panel the way heat is spread over a plate, and left alone it evens out: every edge in it goes soft, then the colour goes, then the shape. Long blades cross the plate one after another, some hot and some cold, and nobody sees the blades, only what they have just been over. So each plane has one side that is ruled and still moving, and all its other sides have begun to melt
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 761, sheet 763; the conduction of heat (J. Fourier, 1822) and the second law of thermodynamics (R. Clausius, 1850), both from memory
// Round:   763
// ===============================
// @matrix 64x128
// @knobs Melt=-1..1, Blades=0..4, Cross=-1..1, Dye=0..1
// Buttons: K1 tap sends one blade across the whole panel at once, cold if the panel is bright and hot if it is dark
//
// Knob 1: how fast an edge melts once the blade has left it. All the way down it hardly does, and the planes lie over one another as if they were cut out. All the way up they run together almost as soon as they are there
// Knob 2: how many blades are at work, from two to five. Between one number and the next the last of them is faint, and what it leaves is a plane of the middle light
// Knob 3: how far the blades lean from one another. All the way down they lie in line and leave bands, and as it turns up they open like scissors
// Knob 4: the light, from none to all. Red to ice, green to rose, ultramarine to apricot, violet to mint, and white by itself
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = W * H, B = 6, WIPE = B - 1, STEP = 33333, FULL = 65535; // five blades and the one a tap sends, thirty steps a second, and 65535 for all the light there is
const LIFE = 420, THICK = 1024; // a blade is let go after fourteen seconds if it has not crossed by then, and it is four LEDs through, of 256 each
const FLOW = [250, 2400, 9600, 30000, 65000]; // what crosses from an LED to the next in a step, out of 65536 for all that is between them
const DYE = [ // for each, seven steps from none to all
  0, 0, 6, 20, 6, 34, 104, 6, 36, 226, 28, 34, 248, 118, 112, 206, 196, 236, 232, 248, 255,
  0, 6, 8, 0, 44, 38, 6, 112, 84, 116, 156, 126, 246, 142, 156, 255, 198, 204, 255, 250, 244,
  0, 0, 16, 8, 16, 90, 40, 60, 200, 150, 90, 220, 250, 120, 150, 255, 190, 160, 255, 248, 236,
  4, 0, 16, 36, 14, 92, 80, 60, 190, 84, 140, 224, 100, 210, 214, 186, 246, 222, 255, 255, 250,
  0, 0, 2, 26, 24, 26, 74, 68, 66, 134, 124, 116, 194, 184, 172, 238, 230, 216, 255, 252, 246,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const word = () => new Int32Array(B);
  const s = params.st = { sine: new Int32Array(257), heat: new Int32Array(N), ink: new Uint8Array(3072), above: new Int32Array(W), col: new Int32Array(W), row: new Int32Array(H), k: new Int32Array([0, 512, 0, 15]), on: word(), hot: word(), x: word(), y: word(), turn: word(), lean: word(), back: word(), pace: word(), half: word(), age: word(), first: 1, lit: -1, owe: 0, side: 1, dice: 0, us: 0, clock: 0, head: 0, mean: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0, x = 268435456, y = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  s.head = draw16(s), s.clock = draw16(s) * 16;
  room(s);
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) s.heat[j] = s.col[x] + s.row[y];
  for (let i = 0; i < 3; i++) { // it opens with three blades some way across, and what they would have left by then
    enter(s, i), s.hot[i] = ~i & 1;
    place(s, i, i * 2 - 2), pass(s, i, 23040, 256, 1, 256);
  }
  for (let i = 0; i < 40; i++) step(s);
}
function room(s) { // what every LED would come to if no blade came
  for (let x = 0; x < W; x++) s.col[x] = 16000 + ((wave(s, x * 330 + (s.clock >> 4)) * 6200) >> 14);
  for (let y = 0; y < H; y++) s.row[y] = 16000 + ((wave(s, y * 290 - (s.clock >> 5)) * 7600) >> 14);
}
function place(s, i, fifths) { // so far from the middle of the panel to its last corner, the way the blade goes, with one of its ends in view and the other a long way off
  const c = wave(s, s.turn[i] + 16384) >> 2, q = wave(s, s.turn[i]) >> 2, far = (Math.abs(c) * 32 + Math.abs(q) * 64) >> 4, at = div(far * fifths, 5), end = 15360 - (draw16(s) >> 2), side = i === WIPE ? 0 : draw16(s) & 32768 ? end : -end;
  s.x[i] = 131072 + ((at * c - side * q) >> 8), s.y[i] = 262144 + ((at * q + side * c) >> 8);
}
const wide = (s) => (s.k[2] < 0 ? ((s.k[2] + 256) * 148) >> 8 : 148 + ((s.k[2] * 118) >> 8));
const aim = (s, i) => (s.head + s.back[i] + ((s.lean[i] * wide(s)) >> 8)) | 0;
function enter(s, i) {
  let more = 0;
  for (let j = 0; j < B; j++) if (s.on[j]) more += s.hot[j] ? 9000 : -9000;
  s.hot[i] = s.mean + more + ((draw16(s) - 32768) >> 4) < 32768 ? 1 : 0; // whichever there is less of
  s.side = -s.side;
  s.on[i] = 1, s.age[i] = 0, s.half[i] = 20480, s.pace[i] = 1500 + (draw16(s) >> 7), s.lean[i] = s.side * (9000 + (draw16(s) >> 2)), s.back[i] = draw16(s) & 32768; // eleven to fifteen LEDs a second, from either side of the panel
  s.turn[i] = aim(s, i);
}
function pass(s, i, thick, much, old, whole) { // what is within so far behind the blade comes to what the blade is, and less of it the longer ago that was
  const { heat } = s, c = wave(s, s.turn[i] + 16384) >> 2, q = wave(s, s.turn[i]) >> 2, bx = s.x[i] >> 4, by = s.y[i] >> 4, to = s.hot[i] ? 32768 + ((32767 * whole) >> 8) : 32768 - 128 * whole, half = s.half[i] + 128, all = thick + 256;
  for (let y = 0, j = 0; y < H; y++) {
    let u = (y * 256 - by) * q - bx * c, v = (y * 256 - by) * c + bx * q;
    for (let x = 0; x < W; x++, j++, u += c * 256, v -= q * 256) {
      const d = 128 - (u >> 12), e = half - Math.abs(v >> 12);
      if (d <= 0 || d >= all || e <= 0) continue;
      let w = (Math.min(256, d, e, all - d) * much) >> 8;
      if (old) w = div(w * (all - d), all);
      heat[j] += ((to - heat[j]) * w) >> 8;
    }
  }
}
function gone(s, i) { // within eight LEDs of the last corner of the panel
  const c = wave(s, s.turn[i] + 16384) >> 2, q = wave(s, s.turn[i]) >> 2, bx = s.x[i] >> 4, by = s.y[i] >> 4;
  for (let n = 0; n < 4; n++) if ((((n & 1) * 16128 - bx) * c + ((n >> 1) * 32512 - by) * q) >> 12 > 2048) return false;
  return true;
}
function wipe(s) { // what a tap sends
  if (s.on[WIPE]) { s.owe = 1; return; } // one at a time
  s.on[WIPE] = 1, s.age[WIPE] = 0, s.hot[WIPE] = s.mean < 32768 ? 1 : 0, s.turn[WIPE] = s.head + 16384 + ((draw16(s) - 32768) >> 2), s.pace[WIPE] = 12288, s.half[WIPE] = 60000; // ninety LEDs a second
  place(s, WIPE, -5);
}
function step(s) {
  const { heat, above, col, row } = s, n = 512 + (s.k[1] < 512 ? s.k[1] >> 1 : s.k[1] - 256); // 256 to a blade
  s.clock = (s.clock + 40) | 0, s.head = (s.head + 5) | 0; // the whole of it turns once in seven minutes
  for (let i = 0; i < B; i++) {
    const whole = i < WIPE ? clip(n - i * 256, 0, 256) : 256;
    if (!s.on[i]) { if (i === WIPE || !whole) continue; enter(s, i), place(s, i, -4); }
    if (i < WIPE) s.turn[i] += clip((aim(s, i) - s.turn[i]) | 0, -200, 200);
    s.x[i] += (s.pace[i] * wave(s, s.turn[i] + 16384)) >> 14, s.y[i] += (s.pace[i] * wave(s, s.turn[i])) >> 14;
    if (++s.age[i] > LIFE || gone(s, i) || !whole) { s.on[i] = 0; continue; }
    if (i < WIPE) pass(s, i, THICK, Math.min(110, s.age[i] * 6, (LIFE - s.age[i]) * 6), 0, whole); else pass(s, i, THICK * 2, 230, 0, 256);
  }
  if (s.owe && !s.on[WIPE]) s.owe = 0, wipe(s);
  const k = s.k[0] + 256, g = Math.min(3, k >> 7), all = FLOW[g] + (((FLOW[g + 1] - FLOW[g]) * (k - g * 128)) >> 7), times = div(all, 13108) + 1, part = div(all, times) >> 2;
  for (let m = 0; m < times; m++) { // more than a fifth at once would not settle, so it is done in up to five goes
    for (let x = 0; x < W; x++) above[x] = heat[x];
    for (let y = 0, j = 0; y < H; y++) for (let x = 0, left = heat[j]; x < W; x++, j++) {
      const o = heat[j], right = x < W - 1 ? heat[j + 1] : o, below = y < H - 1 ? heat[j + W] : o;
      heat[j] = o + (((left + right + above[x] + below - 4 * o) * part + 8192) >> 14), left = above[x] = o;
    }
  }
  room(s);
  let sum = 0;
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) { // and it all goes back, two thirds of the way in five seconds and a half
    const o = heat[j];
    heat[j] = o + (((col[x] + row[y] - o) * 400 + 32768) >> 16), sum += o >> 3;
  }
  s.mean = sum >> 10;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i];
    s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d));
  }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) wipe(s);
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (DYE[l * 21 + i] * (256 - f) + DYE[l * 21 + 21 + i] * f) >> 8;
  for (let i = 0; i < 1024; i++) {
    const j = div(i, 171), h = div((i - j * 171) * 256, 171);
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = (one(j * 3 + z) * (256 - h) + one(j * 3 + 3 + z) * h) >> 8;
  }
}
export function draw(display, params) {
  const s = params.st, { heat, ink } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) {
    const c = (heat[j] >> 6) * 3;
    display.setPixel(x, y, ink[c], ink[c + 1], ink[c + 2]);
  }
}
