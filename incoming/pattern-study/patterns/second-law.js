// ===== Patternflow pattern =====
// Title:   Second Law
// Family:  wake
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: draft
// Round:   763
// ===============================
// @matrix 64x128
// @knobs Melt=-1..1, Blades=0..4, Swing=-1..1, Dye=0..1
// Buttons: K1 tap sends one blade across the whole panel at once
const W = 64, H = 128, N = W * H, B = 6, STEP = 33333, FULL = 65535;
const FLOW = [500, 2600, 9800, 28000, 65536]; // how much of the difference between two LEDs evens out in a step, out of 65536
const DYE = [ // seven steps from none to all
  0, 0, 6, 20, 6, 34, 104, 6, 36, 226, 28, 34, 248, 118, 112, 206, 196, 236, 232, 248, 255,
  0, 6, 8, 0, 44, 38, 6, 112, 84, 116, 156, 126, 246, 142, 156, 255, 198, 204, 255, 250, 244,
  0, 0, 16, 8, 16, 90, 40, 60, 200, 150, 90, 220, 250, 120, 150, 255, 190, 160, 255, 248, 236,
  0, 4, 6, 4, 32, 30, 16, 84, 44, 80, 150, 32, 180, 214, 36, 236, 248, 130, 255, 255, 236,
  4, 0, 16, 36, 14, 92, 80, 60, 190, 84, 140, 224, 100, 210, 214, 186, 246, 222, 255, 255, 250,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[i + 1] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const word = () => new Int32Array(B);
  const s = params.st = { sine: new Int32Array(257), T: new Int32Array(N), ink: new Uint8Array(3072), k: new Int32Array([0, 512, 0, 15]), a: word(), x: word(), y: word(), v: word(), half: word(), lean: word(), swing: word(), age: word(), hot: word(), on: word(), way: word(), col: new Int32Array(W), row: new Int32Array(H), first: 1, lit: -1, dice: 0, us: 0, head: 0, t: 0, mean: 32768, owe: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let i = 0, x = 268435456, y = 0; i < 257; i++) {
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  s.head = draw16(s), s.t = draw16(s) * 16;
  rest(s);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) s.T[y * W + x] = s.col[x] + s.row[y];
  const n = count(s);
  for (let i = 0; i < n; i++) enter(s, i, i + 1);
  for (let i = 0; i < 40; i++) step(s);
}
const count = (s) => 1 + ((s.k[1] * 4 + 512) >> 10);
function rest(s) { // what every LED would come to if nothing passed
  for (let x = 0; x < W; x++) s.col[x] = 16000 + ((wave(s, x * 330 + (s.t >> 4)) * 6200) >> 14);
  for (let y = 0; y < H; y++) s.row[y] = 16000 + ((wave(s, y * 290 - (s.t >> 5)) * 7600) >> 14);
}
function enter(s, i, set) {
  s.age[i] = 0, s.v[i] = 1100 + (draw16(s) >> 6), s.half[i] = 11000 + (draw16(s) >> 3), s.on[i] = 0;
  let bal = 0;
  for (let j = 0; j < B; j++) if (s.on[j]) bal += s.hot[j] ? 1 : -1;
  s.hot[i] = set ? ~i & 1 : s.mean + bal * 9000 + ((draw16(s) - 32768) >> 4) < 32768 ? 1 : 0;
  s.on[i] = 1, s.head += 17000 + (draw16(s) >> 3);
  const a = s.a[i] = s.head, c = wave(s, a + 16384), q = wave(s, a), far = (Math.abs(c) * 32 + Math.abs(q) * 64) >> 2, side = ((draw16(s) - 32768) * 40) >> 3; // LEDs of 4096
  const at = set ? div(far * (set * 2 - 4), 5) : -(far + 4096 >> 8) * (256 - Math.abs(s.k[2]));
  s.x[i] = 32 * 4096 + ((at >> 4) * (c >> 2) >> 8) - ((side >> 4) * (q >> 2) >> 8), s.y[i] = 64 * 4096 + ((at >> 4) * (q >> 2) >> 8) + ((side >> 4) * (c >> 2) >> 8);
  if (set) stamp(s, i, 90 * 256, 256, 1);
}
function stamp(s, i, thick, much, fade) { // everything just behind the blade is brought to what the blade is
  const { T } = s, a = s.a[i], c = wave(s, a + 16384) >> 2, q = wave(s, a) >> 2, bx = s.x[i] >> 4, by = s.y[i] >> 4, to = s.hot[i] ? FULL : 0, half = s.half[i] + 128;
  let most = -1e9;
  for (let y = 0; y < H; y++) {
    let u = -bx * c + (y * 256 - by) * q, v = bx * q + (y * 256 - by) * c;
    for (let x = 0; x < W; x++, u += c * 256, v -= q * 256) {
      const d = 128 - (u >> 12);
      if (d > most) most = most; 
      if (d <= 0 || d >= thick + 256) continue;
      const e = half - Math.abs(v >> 12);
      if (e <= 0) continue;
      let w = Math.min(256, d, e, thick + 256 - d);
      w = (w * much) >> 8;
      if (fade) w = (w * (thick + 256 - d)) / (thick + 256) | 0;
      const j = y * W + x;
      T[j] += ((to - T[j]) * w) >> 8;
    }
  }
}
function gone(s, i) { // past the last corner
  const a = s.a[i], c = wave(s, a + 16384) >> 2, q = wave(s, a) >> 2, bx = s.x[i] >> 4, by = s.y[i] >> 4;
  for (let n = 0; n < 4; n++) if (((((n & 1) * 63 * 256 - bx) * c + ((n >> 1) * 127 * 256 - by) * q) >> 12) > -1280) return false;
  return true;
}
function step(s) {
  const { T, col, row } = s, n = count(s);
  s.t += 40;
  for (let i = 0; i < B; i++) {
    if (!s.on[i]) { if (i < n) enter(s, i, 0); else continue; }
    s.age[i]++;
    if (i < 5) s.a[i] += div(s.k[2] * 7, 16);
    s.x[i] += (s.v[i] * wave(s, s.a[i] + 16384)) >> 14, s.y[i] += (s.v[i] * wave(s, s.a[i])) >> 14;
    if (gone(s, i) || (i >= n && i < 5) || s.age[i] > 420) { s.on[i] = 0; continue; }
    if (i < 5) stamp(s, i, 1024, Math.min(110, s.age[i] * 6, (420 - s.age[i]) * 6), 0); else stamp(s, i, 2048, 230, 0);
  }
  if (!s.on[5] && s.owe) s.owe = 0, sweep(s);
  const kk = s.k[0] + 256, g = Math.min(3, kk >> 7), all = FLOW[g] + (((FLOW[g + 1] - FLOW[g]) * (kk - g * 128)) >> 7), times = div(all, 13108) + 1, part = div(all, times) >> 2;
  for (let m = 0; m < times; m++) {
    const up = s.up || (s.up = new Int32Array(W));
    for (let x = 0; x < W; x++) up[x] = T[x];
    for (let y = 0, j = 0; y < H; y++) {
      let left = T[j];
      for (let x = 0; x < W; x++, j++) {
        const o = T[j], r = x < W - 1 ? T[j + 1] : o, d = y < H - 1 ? T[j + W] : o;
        T[j] = o + (((left + r + up[x] + d - 4 * o) * part + 8192) >> 14);
        left = o, up[x] = o;
      }
    }
  }
  rest(s);
  let sum = 0;
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) {
    const o = T[j];
    T[j] = o + (((col[x] + row[y] - o) * 280 + 32768) >> 16), sum += o >> 3;
  }
  s.mean = sum >> 10;
}
function sweep(s) {
  const i = 5;
  s.a[i] = s.head + 16384 + ((draw16(s) - 32768) >> 2), s.age[i] = 0;
  const c = wave(s, s.a[i] + 16384), q = wave(s, s.a[i]), far = (Math.abs(c) * 32 + Math.abs(q) * 64) >> 2;
  s.x[i] = 32 * 4096 - ((far >> 4) * (c >> 2) >> 8), s.y[i] = 64 * 4096 - ((far >> 4) * (q >> 2) >> 8);
  s.v[i] = 12288, s.half[i] = 60000, s.hot[i] = s.mean < 32768 ? 1 : 0, s.on[i] = 1;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i];
    s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d));
  }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) { if (s.on[5]) s.owe = 1; else sweep(s); }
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
  const s = params.st, { T, ink } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j++) {
    const c = (T[j] >> 6) * 3;
    display.setPixel(x, y, ink[c], ink[c + 1], ink[c + 2]);
  }
}
