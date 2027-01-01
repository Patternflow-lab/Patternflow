// ===== Patternflow pattern =====
// Title:   Restoring Torque
// Family:  restoring-torque
// Idea:    One sheet of light
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 821, sheet 823
// Round:   823
// ===============================
// @matrix 64x128
// @knobs Turn=-1..1, Size=0..4, Soft=0..1, Fine=0..1
// Buttons: K3 tap knocks
//
// Knob 1: Turn. a
// Knob 2: Size. b
// Knob 3: Soft. c
// Knob 4: Fine. d
//
const W = 64, H = 128, N = 5, LED = 256, TURN = 4194304;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0], SPAN = [65536, 32768, 131072, 131072];
const GLIDE = 136;
const DISC = [[66, 70, 44], [2, 104, 56], [-4, 40, 40], [60, 16, 52], [54, 98, 38]]; // bottom to top: where, and how far to its rim
const GEAR = [-330, 210, 300, -250, 370]; // how far K1 turns each, 1024 to a turn, at its end
const HANG = [430, -470, 520, 480, -560]; // how far each hangs turned when the sheet is soft
const STIFF = [200, 130, 250, 150, 270]; // 256 to one a second squared
const MOST = 600000, CALM = 230, DRAG = 80; // 256 to one a second
const SHOVE = [260, 160]; // how fast a shove sends one off, 1024 to a turn and a second
const RING = [4096, 2900, 1800, 1500, 1500], MELT = [0, 900, 2200, 3300, 4096];
const SIZE = [540, 750, 1024, 1480, 2060];
const PART = [0, 420, 1024, 1300, 1560], HELD = [0, 0, 0, 440, 1024];
const WIDE = [375, 530, 790, 1170, 1640]; // phase per LED, 65536 a cycle
const INK = [[2, 6, 44], [0, 66, 120], [30, 170, 160], [150, 232, 190], [255, 250, 228], [206, 170, 246], [110, 60, 214], [34, 8, 96]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, time: 0, calm: 42000, seed: Math.floor(Math.random() * 4294967296) >>> 0,
    b: new Int32Array(N), bw: new Int32Array(N), bf: new Int32Array(N), bp: new Int32Array(N), a: new Int32Array(N), w: new Int32Array(N), f: new Int32Array(N), push: new Int32Array(N), next: new Int32Array(N),
    ink: new Uint32Array(1024), tab: Array.from({ length: N }, () => new Int16Array(514)), r: new Int32Array(N), sh: new Int32Array(N), inv: new Int32Array(N), way: new Int32Array(5),
  };
  for (let i = 0; i < 1024; i++) s.ink[i] = tone(i);
  for (let i = 0; i < N; i++) s.a[i] = (deal(s, 2) * 2 - 1) * (300000 + deal(s, 500000)), s.next[i] = 900 + i * 1500 + deal(s, 1500);
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = Math.imul(s.seed ^ 5, 2654435761);
  h ^= h >>> 15, h = Math.imul(h, 1274126177), h ^= h >>> 13, s.seed = h >>> 0;
  return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function five(v, k) { // what a knob says, between five places
  const i = min(3, k >> 15);
  return v[i] + (((v[i + 1] - v[i]) * ((k - i * 32768) >> 3)) >> 12);
}
function tone(i) {
  const j = i >> 7, g = i & 127, a = INK[j], b = INK[(j + 1) & 7];
  let all = 0;
  for (let c = 0; c < 3; c++) all |= (a[c] + (((b[c] - a[c]) * g) >> 7)) << (8 * c);
  return all;
}
function shove(s, w, f, push, i, much) { // a force for a quarter of a second
  const way = w[i] > 0 === deal(s, 5) > 0 ? 1 : -1;
  f[i] = way * much * 10, push[i] = 102; // turns a second 1024ths, to w
}

function swing(a, w, f, push, i, t, drag) { // a: 4194304 to a turn. w: 256 to one of those a 1024th
  for (let n = t; n > 0; n -= 16) {
    const h = min(16, n), p = min(h, push[i]);
    w[i] += f[i] * p - ((((a[i] >> 6) * STIFF[i]) >> 8) * h >> 6) - (((w[i] >> 4) * drag * h) >> 14);
    w[i] = clip(w[i], -MOST, MOST), push[i] -= p, a[i] += (w[i] * h) >> 8;
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(Math.floor(((v[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 131072), d = to - s.k[i];
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (!d) continue;
    s.k[i] += !s.on || t >= s.left[i] ? d : div(d * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1, s.time = (s.time + t) & 0x3fffff;
  const [k1, k2, k3, k4] = s.k;
  if (input && input.btnPressed && input.btnPressed[2]) for (let i = 0; i < N; i++) shove(s, s.bw, s.bf, s.bp, i, 560);
  s.calm -= t;
  if (s.calm < -11000) s.calm = 40000 + deal(s, 16000);
  for (let i = 0; i < N; i++) {
    s.next[i] -= t;
    if (s.next[i] <= 0) {
      s.next[i] = 7000 + deal(s, 6000);
      if (s.calm > 0) shove(s, s.w, s.f, s.push, i, SHOVE[0] + deal(s, SHOVE[1]));
    }
    swing(s.a, s.w, s.f, s.push, i, t, s.calm > 0 ? DRAG : CALM);
    swing(s.b, s.bw, s.bf, s.bp, i, t, DRAG);
  }
  const size = five(SIZE, k2), soft = k3 >> 5, wide = five(RING, k3), melt = (wide * five(MELT, k3)) >> 12, fine = five(WIDE, k4), part = five(PART, k1), rate = ((fine * size) >> 9) + ((((fine * size) >> 9) * soft) >> 13), ease = [min(part, div(1500 * 1024, rate)), min(1024, div(700 * 1024, rate)), min(1024, div(1100 * 1024, rate))], held = five(HELD, k1), more = 4096 + soft;
  for (let i = 0; i < N; i++) {
    const r = (DISC[i][2] * size) >> 6, r2 = (r * r) >> 0; // 16 to an LED
    let sh = 0;
    while (r2 >> sh > 32767) sh++;
    s.r[i] = r2, s.sh[i] = sh, s.inv[i] = div(268435456, (r2 >> sh) + 1);
    const a = ((((s.a[i] >> 8) * ease[0] + (s.b[i] >> 8) * ease[1]) >> 8) + ((((GEAR[i] * held) >> 10) * ease[2]) >> 4) + ((((HANG[i] * soft) >> 12) * ease[2]) >> 4)), o = s.tab[i]; // 65536 to a turn
    for (let j = 0; j <= 256; j++) {
      let share = 4096;
      if (soft) {
        const g = 4096 - 16 * j, z = (g * g) >> 12, n = div(z, wide), over = z - n * wide;
        share = min(4096, n * wide + (over < melt ? div(over * wide, melt) : wide));
      }
      const b = (((a * share) >> 12) * more) >> 12;
      o[j * 2] = sine(b + 16384), o[j * 2 + 1] = sine(b);
    }
  }
  const th = 9400 + ((sine((s.time * 18) >> 4) * 5200) >> 14);
  s.way[0] = sine(th + 16384), s.way[1] = sine(th), s.way[2] = fine, s.way[3] = (fine * fine) >> 9, s.way[4] = ((s.time * 1700) >> 10) + 27000;
}

export function draw(display, params) {
  const { tab, r, sh, inv, way, ink } = params.st, [cs, sn, fine, bow, at] = way;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let X = x * LED, Y = y * LED;
      for (let i = N - 1; i >= 0; i--) {
        const d = DISC[i], u = X - d[0] * LED, v = Y - d[1] * LED, q = (u >> 4) * (u >> 4) + (v >> 4) * (v >> 4);
        if (q >= r[i]) continue;
        const z = ((q >> sh[i]) * inv[i]) >> 12, j = (z >> 8) * 2, f = z & 255, o = tab[i];
        const c = o[j] + (((o[j + 2] - o[j]) * f) >> 8), n = o[j + 1] + (((o[j + 3] - o[j + 1]) * f) >> 8);
        X = d[0] * LED + ((u * c - v * n) >> 14), Y = d[1] * LED + ((u * n + v * c) >> 14);
      }
      X -= 32 * LED, Y -= 64 * LED;
      const p = (X * cs + Y * sn) >> 14, e = (Y * cs - X * sn) >> 18, g = at + ((p * fine) >> 8) + ((((e * e) >> 8) * bow) >> 8);
      const k = ink[(g >> 6) & 1023];
      display.setPixel(x, y, k & 255, (k >> 8) & 255, (k >> 16) & 255);
    }
}
