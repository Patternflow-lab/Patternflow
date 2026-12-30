// ===== Patternflow pattern =====
// Title:   Yield Point
// Family:  yield
// Idea:    A slab carries a steady load and holds. Nothing on the panel moves but the light, which gets stronger and stronger. Then one small spot gives way. What it carried is thrown on everything round it, and the whole panel is drawn anew in one frame. Ahead of the spot and behind it the slab is pulled, and that is one color. On both sides it is pressed, and that is the other. It is white hot at the spot, deep farther out, and black where nothing changed. All of these wedges come to a point in the spot that gave. One to four more give way in a line from it, a step apart, and then the slab holds again
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 787, sheet 789. J. D. Eshelby worked out what a spot that changes its shape does to the solid round it (1957). Glass and foam under load give way one such spot at a time, and each can set off the next. Kept here are the angle and how it falls off with the distance. From memory
// Round:   789
// ===============================
// @matrix 64x128
// @knobs Stretch=-1..1, Far=0..2, Arms=0..1, Turn=0.06..1
// Buttons: K3 tap makes the next spot give way in the frame it is pressed
//
// Knob 1: how much farther a spot reaches along the grain of the slab than across it. It opens in the middle, at 0, with long wedges. To the left they get shorter and rounder, until a spot reaches as far to every side. To the right they get long and thin, until the panel is covered in blades that run from edge to edge
// Knob 2: how far a spot is felt. It opens all the way to the right, at 2, where every wedge runs on until it meets another. To the left the wedges draw back to the spots they come from and black comes in between, until there are only a few sparks on a dark panel
// Knob 3: how many wedges a spot throws out. All the way to the left, where it opens, there is a pair of each color. To the right each wedge splits, and there are four of each in the middle and six at the end. The small spots fade on the way, until the last strong one throws its rays over the whole panel
// Knob 4: how the grain lies. It opens at 0.06, all the way to the left, where it runs steeply down the panel. To the right all of it leans over, and at the end it lies flat across the panel
//
// Everything after this line is whole numbers, and firmware does the same sums. No knob has to wait. The spots keep their places, and what they do to the slab is worked out anew in the frame a knob moves.
const W = 64, H = 128, ALL = W * H, SLIPS = 12; // the panel, and how many slips it remembers
const PULLED = [[0, 0, 0], [0, 4, 64], [0, 44, 232], [84, 164, 255], [230, 242, 255]];
const PRESSED = [[0, 0, 0], [0, 26, 6], [70, 138, 0], [206, 238, 30], [252, 255, 222]]; // from nothing to the most, five stops each
const LOW = [-256, 0, 0, 15], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const wave = (sin, a) => { const j = (a & 65535) >> 6; return sin[j] + (((sin[j + 1] - sin[j]) * (a & 63)) >> 6); }; // 16384 to one, 65536 to a turn
const power = (e) => { // two to the power e, 4096 to one either way
  const i = e >> 12, f = e & 4095, m = 4096 + ((f * (2840 + ((f * (921 + ((f * 335) >> 12))) >> 12))) >> 12);
  return i >= 0 ? m << i : m >> -i;
};

export function setup(params) {
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), sin: new Int32Array(1025), ink: new Uint8Array(2 * 1024 * 3), kernel: new Int16Array(16384), sum: new Int16Array(ALL), x: new Int32Array(SLIPS), y: new Int32Array(SLIPS), a: new Int32Array(SLIPS), dice: 0, count: 0, part: 0, wait: 900, more: 0, way: 1, on: 1, hit: 0, load: 1400, stale: 3 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  [PULLED, PRESSED].forEach((list, side) => {
    for (let i = 0; i < 1024; i++) { const u = min(1023, div(i * i * 1127, i * i + 106850)), j = u >> 8; for (let z = 0; z < 3; z++) s.ink[(side * 1024 + i) * 3 + z] = list[j][z] + (((list[j + 1][z] - list[j][z]) * (u & 255)) >> 8); }
  });
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0; i < SLIPS; i++) slip(s, !(i % 3));
}
function slip(s, big) { // a first slip comes at the one of six places farthest from the last few, and the ones it sets off run on from it, a stride each
  const h = (s.dice = mix(s.dice, 7 + s.count++)), g = mix(h, 9);
  let best = -1, bx = 0, by = 0;
  if (big) {
    for (let i = 0; i < 6; i++) {
      const g = mix(h, i + 1), x = 5 + ((g & 4095) * 55 >> 12), y = 8 + ((g >>> 20) * 113 >> 12);
      let near = 1 << 20;
      for (let j = 0; j < 6; j++) near = min(near, (x - s.x[j]) ** 2 + ((y - s.y[j]) ** 2 >> 1));
      if (near > best) best = near, bx = x, by = y;
    }
    s.on = by < 64 ? 1 : -1;
    if (g >>> 30) s.way = -s.way;
  } else {
    const far = 22 + (g & 15);
    by = clip(s.y[0] + s.on * far, 3, 124), bx = s.x[0] + s.on * (far >> 1) + ((g >>> 8) % 9) - 4;
    if (bx < 2 || bx > 61) bx = clip(s.x[0] - s.on * 14, 4, 59);
  }
  for (let i = SLIPS - 1; i; i--) s.x[i] = s.x[i - 1], s.y[i] = s.y[i - 1], s.a[i] = big ? (s.a[i - 1] * 108) >> 8 : s.a[i - 1];
  s.x[0] = bx, s.y[0] = by, s.a[0] = (big ? 400 + (g & 127) : 120 + (g & 63)) * s.way;
  s.stale |= 1;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const v = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
    if (v !== s.k[i]) s.k[i] = v, s.stale = 3;
  }
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000, s.load += ms, s.wait -= ms;
  if (input && input.btnPressed && input.btnPressed[2]) s.wait = 0, s.more = 0;
  if (s.wait <= 0) {
    const first = !s.more;
    slip(s, first);
    if (first) s.more = s.load < 900 ? 1 : 1 + (s.dice & 3), s.hit = s.load < 900 ? 0 : 320, s.load = 0; // the longer it held, the harder it gives. Pressed again too soon it does neither, so it can not be made to flash
    s.wait = --s.more ? 110 + ((s.dice >>> 8) & 63) : 1000 + ((s.dice >>> 8) % 1700);
  }
}
function spread(s) { // what one slip does to every place round it
  const { kernel, sin, k } = s;
  const e = 3246 - k[2] * 4 + ((k[0] * (k[0] < 0 ? 2800 - k[2] * 4 : 4096 - k[2] * 6)) >> 8), wide = power(-e), long = power(e); // half the log of how much farther it reaches along the grain than across
  const th = 11300 - div((k[3] - 15) * 11300, 241), c = wave(sin, th + 16384), q = wave(sin, th);
  const near = 512 - k[1], fall = 1300 - k[2] * 3 + ((near * 2300) >> 9), pivot = 69000 + k[2] * 150 - ((near * 15000) >> 9); // half the power it falls off with, 4096 to one, and how far out it is one
  const blunt = max(wide, long) >> 4, core = 60 + ((blunt * blunt * 60) >> 16);
  const arms = k[2] * 2, part = arms & 255, two = arms < 256 ? 256 - part : 0, four = arms < 256 ? part : arms < 512 ? 256 - part : 0, six = arms < 256 ? 0 : arms < 512 ? part : 256;
  const pw = new Int32Array(1024);
  for (let i = 0; i < 1024; i++) pw[i] = min(32767, power(((pivot - i * 128) * fall) >> 12)); // 32 to a doubling
  for (let y = 0, o = 0; y < 128; y++) for (let x = -64; x < 64; x++, o++) {
    const dx = x * 2 + 1, dy = y * 2 + 1, u = (((dx * c + dy * q) >> 12) * wide) >> 12, v = (((dy * c - dx * q) >> 12) * long) >> 12; // eight to an LED
    const a = u * u, b = v * v, r = a + b + core, z = 31 - Math.clz32(r), m = z > 14 ? r >> (z - 14) : r << (14 - z), d = z > 14 ? (a - b) >> (z - 14) : (a - b) * (1 << (14 - z));
    const t = div(d * 4096, m), t2 = (t * t) >> 12; // the cosine of twice the angle, and from it that of four times and six times
    const g = (t * two + (t2 * 2 - 4096) * four + ((t * (t2 * 4 - 12288)) >> 12) * six) >> 8;
    kernel[o] = clip((g * pw[z * 32 + ((m - 16384) >> 9)]) >> 12, -32767, 32767);
  }
}
function gather(s) { // lays the slips over one another
  const { sum, kernel, x, y, a } = s, row = new Int32Array(W), weak = (s.k[2] * 160) >> 8; // the more wedges, the less the weak ones count, or there would be nothing but splinters
  for (let j = 0, o = 0; j < H; j++) {
    row.fill(0);
    for (let i = 0; i < SLIPS; i++) {
      const f = a[i] - clip(a[i], -weak, weak), d = j - y[i];
      if (d >= 0) for (let n = 0, p = d * 128 + 64 - x[i]; n < W; n++, p++) row[n] += f * kernel[p] >> 8;
      else for (let n = 0, p = (-1 - d) * 128 + 63 + x[i]; n < W; n++, p--) row[n] += f * kernel[p] >> 8;
    }
    for (let n = 0; n < W; n++) sum[o++] = clip(row[n] >> 2, -32767, 32767);
  }
}
export function draw(display, params) {
  const s = params.st, { sum, ink } = s;
  if (s.stale & 2) spread(s);
  if (s.stale) gather(s);
  s.stale = 0;
  const gain = 280 + ((min(s.load, 3000) * 100) >> 11) + (max(0, s.hit - s.load) >> 1); // bright for a third of a second when it gives, and then more and more light until the next
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const v = (sum[o] * gain) >> 11, i = v < 0 ? (1024 + min(1023, -v)) * 3 : min(1023, v) * 3;
    display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]);
  }
}
