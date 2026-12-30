// ===== Patternflow pattern =====
// Title: Yield Point
// Family: sim
// Idea: sketch
// Author: patternflow-lab
// Date: 2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Round: 789
// ===============================
// @matrix 64x128
// @knobs Fiber=-1..1, Far=0..2, Keep=-1..1, Turn=0.06..1
// Buttons: K3 tap lets go
const W = 64, H = 128, ALL = W * H, SLIPS = 16;
const BLUE = [[0,0,0],[0,4,60],[0,44,230],[80,160,255],[228,242,255]];
const GREEN = [[0,0,0],[24,20,18],[112,98,88],[222,204,184],[255,252,240]];
const LOW = [-256, 0, -256, 15], HIGH = [256, 512, 256, 256];
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const wave = (sin, a) => { const j = (a & 65535) >> 6; return sin[j] + (((sin[j + 1] - sin[j]) * (a & 63)) >> 6); };
const power = (e) => { // two to the power e, 4096 to one either way
  const i = e >> 12, f = e & 4095, m = 4096 + ((f * (2840 + ((f * (921 + ((f * 335) >> 12))) >> 12))) >> 12);
  return i >= 0 ? m << i : m >> -i;
};

export function setup(params) {
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), sin: new Int32Array(1025), ink: new Uint8Array(2 * 512 * 3), kernel: new Int16Array(16384), sum: new Int16Array(ALL), x: new Int32Array(SLIPS), y: new Int32Array(SLIPS), a: new Int32Array(SLIPS), dice: 0, count: 0, part: 0, wait: 900, more: 0, way: 1, load: 1400, stale: 3 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  [BLUE, GREEN].forEach((list, side) => {
    for (let i = 0; i < 512; i++) { const u = min(1023, div(i * i * 1060, i * i + 34000)), j = u >> 8; for (let z = 0; z < 3; z++) s.ink[(side * 512 + i) * 3 + z] = list[j][z] + (((list[j + 1][z] - list[j][z]) * (u & 255)) >> 8); }
  });
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0; i < SLIPS; i++) slip(s, i & 1);
}
function slip(s, big) { // the place is the one of six farthest from the last few
  const h = (s.dice = mix(s.dice, 7 + s.count++));
  let best = -1, bx = 0, by = 0;
  for (let i = 0; i < 6; i++) {
    const g = mix(h, i + 1), x = 5 + ((g & 4095) * 55 >> 12), y = 8 + ((g >>> 20) * 113 >> 12);
    let near = 1 << 20;
    for (let j = 0; j < 6; j++) near = min(near, (x - s.x[j]) ** 2 + ((y - s.y[j]) ** 2 >> 1));
    if (near > best) best = near, bx = x, by = y;
  }
  for (let i = SLIPS - 1; i; i--) s.x[i] = s.x[i - 1], s.y[i] = s.y[i - 1], s.a[i] = s.a[i - 1];
  const g = mix(h, 9);
  if (big ? g >>> 30 : g >>> 31) s.way = -s.way;
  s.x[0] = bx, s.y[0] = by, s.a[0] = (big ? 330 + (g & 127) : 130 + (g & 63)) * s.way;
  s.stale |= 1;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const v = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
    if (v !== s.k[i]) s.k[i] = v, s.stale |= i === 2 ? 1 : 3;
  }
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000, s.load += ms, s.wait -= ms;
  if (input && input.btnPressed && input.btnPressed[2]) s.wait = 0, s.more = 0;
  if (s.wait <= 0) {
    const first = !s.more;
    slip(s, first);
    if (first) s.load = 0, s.more = (s.dice & 7) < 3 ? 1 : (s.dice & 7) < 5 ? 3 : 2;
    s.wait = --s.more ? 110 + ((s.dice >>> 8) & 63) : 1000 + ((s.dice >>> 8) % 1700);
    if (s.more < 0) s.more = 0;
  }
}
function spread(s) { // what one slip does to every place round it
  const { kernel, sin, k } = s;
  const e = k[0] < 0 ? 3246 + ((k[0] * 7340) >> 8) : 3246 + ((k[0] * 4096) >> 8), wide = power(-e), long = power(e); // half the log of how much farther along
  const th = 11300 + (((k[3] - 15) * 21468) / 241 | 0), c = wave(sin, th + 16384), q = wave(sin, th);
  const fall = 700 + (((512 - k[1]) * 2300) >> 9); // half the power it falls off with, 4096 to one
  const near = 512 - k[1], pivot = 65536 - ((near * 9000) >> 9), core = 60 + (((max(wide, long) >> 4) ** 2 * 60) >> 16);
  const pw = new Int32Array(1024);
  for (let i = 0; i < 1024; i++) pw[i] = min(32767, power(((pivot - (i * 128)) * fall) >> 12)); // 32 to a doubling
  for (let y = 0, o = 0; y < 128; y++) for (let x = -64; x < 64; x++, o++) {
    const dx = x * 2 + 1, dy = y * 2 + 1, u = (((dx * c + dy * q) >> 12) * wide) >> 12, v = (((dy * c - dx * q) >> 12) * long) >> 12; // eight to an LED
    const a = u * u, b = v * v, r = a + b + core, z = 31 - Math.clz32(r), m = z > 14 ? r >> (z - 14) : r << (14 - z), d = z > 14 ? (a - b) >> (z - 14) : (a - b) << (14 - z);
    kernel[o] = clip((div(d << 12, m) * pw[z * 32 + ((m - 16384) >> 9)]) >> 12, -32767, 32767);
  }
}
function gather(s) {
  const { sum, kernel, k, x, y, a } = s, keep = k[2] < 0 ? 172 + ((k[2] * 140) >> 8) : 172 + ((k[2] * 66) >> 8), row = new Int32Array(W), coef = new Int32Array(SLIPS);
  let w = k[2] < 0 ? 280 - ((k[2] * 90) >> 8) : 280 - ((k[2] * 110) >> 8);
  for (let i = 0; i < SLIPS; i++) coef[i] = (a[i] * w) >> 8, w = (w * keep) >> 8;
  for (let j = 0, o = 0; j < H; j++) {
    row.fill(0);
    for (let i = 0; i < SLIPS; i++) {
      const f = coef[i], d = j - y[i];
      if (!f) continue;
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
  const gain = 196 + ((min(s.load, 3000) * 150) >> 11);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const v = (sum[o] * gain) >> 11, i = v < 0 ? (512 + min(511, -v)) * 3 : min(511, v) * 3;
    display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]);
  }
}
