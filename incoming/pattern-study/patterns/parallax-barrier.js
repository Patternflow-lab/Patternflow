// ===== Patternflow pattern =====
// Title:   Parallax Barrier
// Family:  slits
// Idea:    A sheet of upright slits stands in front of two lamps, and smaller sheets with the same slits lie against it. While the slits line up nobody can tell the small sheets are there. When one slides sideways its slits close, all of them together, and since the lamps stand apart one is shut out before the other, so a plane goes from white to one colour to a few threads to black, with nothing to mark its edges but where the lines break off
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 763, sheet 765; the parallax barrier, slits in front of a picture that let each eye see other parts of it (Auguste Berthier, 1896; Frederic E. Ives, 1901), and the moire of two gratings laid over each other (Lord Rayleigh, 1874), all from memory
// Round:   765
// ===============================
// @matrix 64x128
// @knobs Turn=-1..1, Slits=0..4, Sheets=-1..1, Lamps=0..1
// Buttons: K1 tap slides every sheet back until its slits line up, and they come out again somewhere else
//
// Knob 1: how far the sheets are turned against the slits behind them, one way or the other. In the middle they stand straight and close all at once. Turned, a line closes at one height and opens at the next, and it is cut into long blades
// Knob 2: how many slits, from four wide ones to sixteen
// Knob 3: how many sheets, from one to six. A sheet that comes or goes does it by sliding
// Knob 4: the two lamps, five pairs, and the last pair is two white ones
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = 6, STEP = 33333, HALF = 32768; // six sheets at most, thirty steps a second, and 65536 from one slit to the next, half of it open
const SHUT = 10, HOLD = 34, BACK = 110; // steps a tap takes to line them up, to let them lie, and to let them out again
const LAMP = [ // for each pair and each lamp, what a hair of a slit lets through and what a wide one does
  190, 0, 14, 255, 26, 24, 0, 74, 130, 0, 200, 220,
  200, 40, 0, 255, 110, 24, 0, 50, 190, 0, 145, 231,
  76, 0, 210, 112, 46, 255, 96, 78, 0, 150, 190, 0,
  196, 0, 70, 255, 40, 124, 0, 96, 60, 0, 196, 120,
  72, 70, 66, 128, 124, 116, 72, 70, 66, 127, 124, 116,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
const some = (s, n) => (draw16(s) * n) >> 16;
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
const ease = (u) => { const v = clip(u, 0, 512); return (v * v * (1536 - 2 * v)) >> 12; }; // 32768 for one
const turn = (a) => ((a + HALF) & 65535) - HALF;
export function setup(params) {
  const word = (n) => new Int32Array(n);
  const s = params.st = { sine: word(257), far: word(768), sum: word(W * 3), pair: word(12), k: new Int32Array([0, 512, 0, 15]), x0: word(N), x1: word(N), y0: word(N), y1: word(N), age: word(N), life: word(N), side: word(N), off: word(N), lean: word(N), here: word(N), slip: word(N), apart: word(N), tilt: word(N), row: word(N * 2), from: word(N), to: word(N), first: 1, lit: -1, owe: 0, tap: 0, open: 256, clock: 0, dice: 0, us: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0, x = 268435456, y = 0; i < 257; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0; i < 768; i++) s.far[i] = Math.min(256, div(832000, 2600 + i * 32)); // what is left of a lamp so far off, for the distance squared over 32
  s.clock = draw16(s) * 256;
  for (let i = 0; i < N; i++) place(s, i), s.age[i] = (s.life[i] * (77 + ((i * 98) & 255) * 200 / 256 | 0)) >> 8, s.here[i] = i < 4 ? 256 : 0;
  settle(s);
}
function place(s, i) { // every other sheet is a big one
  const big = ~i & 1, w = big ? 34 + some(s, 25) : 16 + some(s, 31), h = big ? 58 + some(s, 47) : 22 + some(s, 71);
  s.x0[i] = some(s, W + 13 - w) - 6, s.x1[i] = s.x0[i] + w;
  s.y0[i] = some(s, H + 25 - h) - 12, s.y1[i] = s.y0[i] + h;
  s.life[i] = 160 + some(s, 120), s.age[i] = 0; // five to nine seconds, from lined up to lined up
  s.side[i] = draw16(s) & 32768 ? 1 : -1, s.off[i] = some(s, 15700), s.lean[i] = 154 + some(s, 205);
}
function settle(s) { // how far each sheet has slid, how far it stands off, and how far it is turned
  for (let i = 0; i < N; i++) {
    const u = div(s.age[i] * 1024, s.life[i]), much = (s.here[i] * s.open) >> 8; // it slides half a slit over, stays shut for a sixth of the time, and goes on the same way until it lines up with the next
    s.slip[i] = (s.side[i] * (u < 512 ? ease(div(u * 6, 5)) >> 1 : -(ease(div((1024 - u) * 6, 5)) >> 1)) * much) >> 8;
    const up = (ease(Math.min(u, 1024 - u) * 2) * much) >> 8;
    s.apart[i] = (s.off[i] * (up >> 3)) >> 12;
    s.tilt[i] = (((s.k[0] * s.lean[i]) >> 6) * (up >> 7)) >> 8; // 1536 and more to an LED at the end of the knob
  }
}
function step(s) {
  s.clock = (s.clock + 24) | 0;
  if (s.tap) {
    s.tap++;
    s.open = s.tap <= SHUT ? 256 - (ease(div(s.tap * 512, SHUT)) >> 7) : s.tap <= HOLD ? 0 : ease(div((s.tap - HOLD) * 512, BACK - HOLD)) >> 7;
    if (s.tap === HOLD) for (let i = 0; i < N; i++) place(s, i), s.age[i] = (s.life[i] * (60 + some(s, 60))) >> 8;
    if (s.tap >= BACK) s.tap = s.owe, s.owe = 0, s.open = 256;
  }
  const k = s.k[2], many = k < 0 ? 4 + ((k * 3 + 128) >> 8) : 4 + ((k * 2 + 128) >> 8);
  for (let i = 0; i < N; i++) {
    const to = i < many ? 256 : 0;
    if (!s.here[i] && to) place(s, i), s.age[i] = s.life[i] >> 2;
    s.here[i] += clip(to - s.here[i], -12, 12);
    if (s.here[i] === 256 && !s.tap && ++s.age[i] >= s.life[i]) place(s, i); // it lines up, so it can go anywhere and nobody sees it go
  }
  settle(s);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i];
    s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d));
  }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) { if (s.tap) s.owe = 1; else s.tap = 1; }
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256);
  for (let i = 0; i < 12; i++) s.pair[i] = (LAMP[l * 12 + i] * (256 - f) + LAMP[l * 12 + 12 + i] * f) >> 8;
}
export function draw(display, params) {
  const s = params.st, { sum, pair, row, from, to } = s, w = s.k[1];
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const p = w < 512 ? 16 - ((w * 8 + 256) >> 9) : 8 - (((w - 512) * 4 + 256) >> 9), n = div(31 + p, p); // LEDs from one slit to the next
  for (let i = 0; i < N; i++) from[i] = Math.floor((s.x0[i] * 2 - W + p) / (2 * p)), to[i] = Math.floor((s.x1[i] * 2 - W + p) / (2 * p)); // a slit is under a sheet or it is not
  const c = wave(s, (s.clock >> 4) + 16384), q = wave(s, s.clock >> 4), r = 34 + (wave(s, s.clock >> 6) >> 11), lx = (c * 17) >> 14, ly = (q * r) >> 14; // the lamps go round the middle of the panel, across from each other
  for (let y = 0; y < H; y++) {
    sum.fill(0);
    let any = 0;
    for (let i = 0; i < N; i++) if (s.here[i] && y >= s.y0[i] && y < s.y1[i]) {
      const at = s.slip[i] + s.tilt[i] * ((y * 2 - s.y0[i] - s.y1[i]) >> 1);
      any |= 1 << i, row[i * 2] = turn(at - s.apart[i]), row[i * 2 + 1] = turn(at + s.apart[i]);
    }
    for (let j = -n; j < n; j++) for (let l = 0; l < 2; l++) {
      let lo = 0, hi = HALF;
      for (let i = 0; i < N; i++) if ((any >> i) & 1 && j >= from[i] && j < to[i]) {
        const o = row[i * 2 + l];
        if (o > lo) lo = o;
        if (o + HALF < hi) hi = o + HALF;
      }
      if (hi - lo < 200) continue;
      const dx = 32 + j * p + (p >> 1) - (l ? 32 + lx : 32 - lx), dy = y - (l ? 64 + ly : 64 - ly), i = s.far[(dx * dx + dy * dy) >> 5], f = (Math.min(256, (hi - lo) >> 6) * i) >> 8, g = l * 6;
      const a = 8192 + j * p * 256 + (((HALF >> 1) + lo) * p >> 8), b = 8192 + j * p * 256 + (((HALF >> 1) + hi) * p >> 8);
      const red = (((pair[g] << 8) + (pair[g + 3] - pair[g]) * f) >> 8) * i, green = (((pair[g + 1] << 8) + (pair[g + 4] - pair[g + 1]) * f) >> 8) * i, blue = (((pair[g + 2] << 8) + (pair[g + 5] - pair[g + 2]) * f) >> 8) * i;
      for (let x = Math.max(0, a >> 8); x < W && x * 256 < b; x++) {
        const much = Math.min(b, x * 256 + 256) - Math.max(a, x * 256);
        sum[x * 3] += (red * much) >> 8, sum[x * 3 + 1] += (green * much) >> 8, sum[x * 3 + 2] += (blue * much) >> 8;
      }
    }
    for (let x = 0; x < W; x++) display.setPixel(x, y, Math.min(255, sum[x * 3] >> 8), Math.min(255, sum[x * 3 + 1] >> 8), Math.min(255, sum[x * 3 + 2] >> 8));
  }
}
