// ===== Patternflow pattern =====
// Title:   Piecewise Isometry
// Family:  isometry
// Idea:    One sheet of light, and two round plates larger than the panel that take turns to turn. Each cuts the sheet along its rim and carries off what is inside it, and the next cuts across what the last one left. Nothing is ever stretched, so every piece keeps its size and its own slope of light, only lying another way, and there is exactly as much light as there was before the first cut
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 765, sheet 767; piecewise isometries (A. Goetz, 1996 and after) and mixing by cutting and shuffling (J. Ottino, R. Lueptow and others, 2010 and after), both from memory
// Round:   767
// ===============================
// @matrix 64x128
// @knobs Turn=-1..1, Cuts=0..4, Reach=-1..1, Light=0..1
// Buttons: K1 tap puts a smaller plate down somewhere else and gives it half a turn, and what it cut is carried round with the rest
//
// Knob 1: how far a plate goes each time. All the way down it is an eighth of a turn, and the cuts fall close together in fans. All the way up it is half a turn, and the pieces are large and lie opposite one another
// Knob 2: how many turns the sheet remembers, from one to eleven. An older one winds itself back until its cut has closed
// Knob 3: how far the plates reach. All the way down they only just overlap, and all the way up their rims are nearly straight where they cross the panel
// Knob 4: the light, from none to all
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, M = 14, ONE = 4096; // the last fourteen turns are kept, and 4096 is all of one
const BEAT = 2600, NEXT = 2028, SNAP = 1100, REST = 300; // a plate takes 2.6 s and the other starts while it slows, and a tap's takes 1.1 s
const APART = 38, STAND = 5200; // each plate's middle is so many LEDs from the panel's, on a line that leans by so much of 65536
const DYE = [ // for each, seven steps from none to all
  0, 0, 0, 16, 16, 0, 66, 60, 0, 160, 140, 0, 238, 214, 10, 255, 246, 140, 255, 255, 240,
  0, 0, 0, 0, 14, 24, 0, 52, 72, 30, 120, 120, 180, 170, 110, 255, 212, 140, 255, 250, 228,
  0, 0, 0, 26, 0, 26, 92, 0, 64, 200, 24, 92, 255, 108, 110, 255, 204, 170, 255, 250, 236,
  0, 0, 0, 0, 18, 18, 0, 64, 58, 0, 140, 108, 70, 218, 158, 190, 252, 214, 250, 255, 246,
  0, 0, 0, 14, 14, 18, 50, 50, 58, 108, 106, 112, 176, 172, 170, 232, 226, 216, 255, 252, 246,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const word = () => new Int32Array(M);
  const s = params.st = { sine: new Int32Array(257), ink: new Uint8Array(3072), k: new Int32Array([0, 512, 0, 15]), plate: word(), x: word(), y: word(), ms: word(), cx: word(), cy: word(), rr: word(), by: word(), c: word(), q: word(), first: 1, lit: -1, us: 0, clock: 0, head: 0, wait: 0, hold: 0, owe: 0, side: 0, n: 0, near: 0, gx: 0, gy: 0, dice: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0, x = 268435456, y = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  s.head = draw16(s), s.clock = draw16(s) * 8, s.side = draw16(s) >> 15;
  for (let i = 0; i < M; i++) begin(s, s.side), s.side ^= 1, s.ms[0] = BEAT; // it opens as if it had been at it for a while
  s.ms[0] = 700, s.wait = NEXT - 700;
}
function begin(s, plate) { // plates 0 and 1 are the two, and 2 is one a tap puts down
  for (let i = M - 1; i > 0; i--) s.plate[i] = s.plate[i - 1], s.x[i] = s.x[i - 1], s.y[i] = s.y[i - 1], s.ms[i] = s.ms[i - 1];
  s.plate[0] = plate, s.ms[0] = 0;
  if (plate === 2) s.x[0] = 2048 + ((draw16(s) * 3) >> 4), s.y[0] = 4096 + ((draw16(s) * 3) >> 3);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i];
    s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d));
  }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.owe = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.us, 1000);
  s.us -= ms * 1000, s.clock = (s.clock + ms) | 0, s.wait -= ms, s.hold = Math.max(0, s.hold - ms);
  for (let i = 0; i < M; i++) s.ms[i] = Math.min(BEAT, s.ms[i] + ms);
  if (s.wait <= 0) begin(s, s.side), s.side ^= 1, s.wait += NEXT;
  if (s.owe && !s.hold) begin(s, 2), s.owe = 0, s.hold = REST;
}
function lay(s) { // where every plate is now, and how far round
  const { k } = s, t = STAND + (wave(s, s.clock >> 3) >> 2), ax = (APART * wave(s, t)) >> 6, ay = (APART * wave(s, t + 16384)) >> 6;
  const full = 23666 + (k[0] < 0 ? (k[0] * 15474) >> 8 : (k[0] * 9102) >> 8), many = ONE + k[1] * 40; // an eighth, 130 degrees, a half
  const reach = 66 * 32 + (k[2] < 0 ? (k[2] * 22) >> 3 : (k[2] * 36) >> 3); // in 32nds of an LED
  let later = 0;
  s.n = 0;
  for (let i = 0; i < M && later < many; i++) {
    const tap = s.plate[i] === 2, u = clip(div(s.ms[i] * ONE, tap ? SNAP : BEAT), 0, ONE), e = (((u * u) >> 12) * (3 * ONE - 2 * u)) >> 12;
    const a = (((tap ? 32768 : full) * e) >> 12) * Math.min(ONE, many - later) >> 12, r = tap ? reach >> 1 : reach;
    s.cx[i] = tap ? s.x[i] : 8192 + (s.plate[i] ? -ax : ax), s.cy[i] = tap ? s.y[i] : 16384 + (s.plate[i] ? ay : -ay);
    s.rr[i] = r * r, s.by[i] = r * 44, s.c[i] = wave(s, a + 16384), s.q[i] = -wave(s, a);
    later += e, s.n++;
  }
  const g = s.head + s.clock;
  s.gx = wave(s, g + 16384), s.gy = wave(s, g);
}
function find(s, x, y) { // which light has come to rest here, by taking back every turn from the last to the first
  let known = 0, within = 0;
  s.near = 0;
  for (let i = 0; i < s.n; i++) {
    const p = s.plate[i], dx = x - s.cx[i], dy = y - s.cy[i];
    if (p < 2 && known >> p & 1) { if (!(within >> p & 1)) continue; } // no other plate has moved it since, so it is where it was
    else {
      const u = dx >> 3, v = dy >> 3, z = u * u + v * v - s.rr[i];
      if (z < s.by[i] && z > -s.by[i]) s.near = 1;
      if (z >= 0) { known |= 1 << p, within &= ~(1 << p); continue; }
      known = within = 1 << p;
    }
    x = s.cx[i] + ((dx * s.c[i] - dy * s.q[i] + 8192) >> 14), y = s.cy[i] + ((dx * s.q[i] + dy * s.c[i] + 8192) >> 14);
  }
  const v = (512 + ((((((x - 8192) * s.gx + (y - 16384) * s.gy) >> 14) * 2185) >> 16))) & 2047;
  return (v > 1023 ? 2047 - v : v) * 3;
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (DYE[l * 21 + i] * (256 - f) + DYE[l * 21 + 21 + i] * f) >> 8;
  for (let i = 0; i < 1024; i++) {
    const v = (i * (700 + ((i * 324) >> 10))) >> 10, j = div(v, 171), h = div((v - j * 171) * 256, 171); // a little darker in the middle
    for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = (one(j * 3 + z) * (256 - h) + one(j * 3 + 3 + z) * h) >> 8;
  }
}
export function draw(display, params) {
  const s = params.st, { ink } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  lay(s);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x * 256 + 128, Y = y * 256 + 128, a = find(s, X, Y);
    if (!s.near) { display.setPixel(x, y, ink[a], ink[a + 1], ink[a + 2]); continue; }
    const b = find(s, X - 96, Y - 32), c = find(s, X + 32, Y - 96), d = find(s, X + 96, Y + 32), e = find(s, X - 32, Y + 96); // a cut goes through it, so it is asked in four places
    display.setPixel(x, y, (ink[b] + ink[c] + ink[d] + ink[e]) >> 2, (ink[b + 1] + ink[c + 1] + ink[d + 1] + ink[e + 1]) >> 2, (ink[b + 2] + ink[c + 2] + ink[d + 2] + ink[e + 2]) >> 2);
  }
}
