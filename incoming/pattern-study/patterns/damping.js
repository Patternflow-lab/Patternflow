// ===== Patternflow pattern =====
// Title:   Damping
// Family:  struckplate
// Idea:    Laser light on a rough plate breaks into bright grain, and the picture is a long exposure of it. A blow sets the plate swinging about a point that stays still. There the grain stays black and white. The farther an LED is from it the farther the plate carries its grain, first into threads and then into plain colour, and the colour tells how far. The shaking dies, the threads shorten and the grain sets again, outward from the still point
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 759; laser speckle, and the time-average pictures of shaking plates Powell and Stetson took in 1965 (from memory)
// Round:   759
// ===============================
// @matrix 64x128
// @knobs Shake=-1..1, Pitch=0..4, Shear=-1..1, Tint=0..1
// Buttons: K1 tap strikes the plate about another point. Threads and colour run outward from there
//
// Knob 1: how hard the plate is struck. All the way down it is grain and short dashes, all the way up it is plain colour with a little grain left at the still point
// Knob 2: how many points stay still, from one to a dozen
// Knob 3: which way the plate swings about them. All the way down it turns and the threads are circles, in the middle it slides and they are nearly straight, all the way up it is squeezed and they part in a cross
// Knob 4: the light, from standing still to swinging far. Cobalt to coral, teal to violet, ember to orchid, ink to gold, silver
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, T = 64, R = 15, S = 2 * R + 1, GX = 17, GY = 33; // the grain's tile, the pupil's radius, and the points the swing is worked out at, one every 4 LEDs
const INK = [ // the light of a grain from nothing to full, for an LED that stands still, one that swings some and one that swings far
  0, 0, 8, 0, 20, 90, 40, 120, 255, 190, 230, 255, 255, 255, 255, 0, 0, 30, 40, 10, 150, 150, 60, 235, 240, 170, 255, 255, 250, 255, 20, 0, 30, 150, 10, 90, 255, 118, 92, 255, 190, 150, 255, 250, 235,
  0, 2, 6, 0, 50, 60, 0, 170, 160, 190, 255, 230, 255, 255, 255, 0, 8, 40, 0, 50, 150, 30, 130, 240, 170, 225, 255, 255, 255, 255, 8, 0, 40, 50, 10, 140, 120, 70, 240, 210, 190, 255, 255, 255, 255,
  6, 0, 0, 90, 10, 0, 240, 70, 10, 255, 200, 90, 255, 255, 230, 20, 0, 10, 140, 0, 50, 250, 40, 90, 255, 160, 150, 255, 250, 240, 10, 0, 40, 70, 0, 130, 180, 40, 200, 250, 150, 230, 255, 245, 255,
  0, 2, 10, 10, 30, 80, 50, 110, 180, 180, 215, 240, 255, 255, 255, 0, 14, 24, 0, 70, 90, 60, 165, 160, 210, 240, 200, 255, 255, 245, 24, 8, 0, 130, 50, 0, 250, 160, 40, 255, 225, 140, 255, 252, 230,
  0, 0, 2, 22, 24, 34, 100, 108, 130, 210, 218, 232, 255, 255, 255, 4, 4, 10, 34, 38, 60, 120, 130, 165, 215, 222, 240, 255, 255, 255, 8, 8, 16, 50, 54, 80, 150, 158, 190, 225, 230, 245, 255, 255, 255,
];
const STOP = [0, 77, 154, 205, 256];
const LEAVE = [254, 237, 203, 156, 98, 33]; // where a thing that swings is, at moments evenly apart. It lingers at the ends
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = {
    acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, since: 0, old: 0, step: 0, sin: ints(1024),
    M: new Uint8Array(T * T), P: new Int8Array(T * T), Q: new Int8Array(T * T), // a tile of grain, and how it turns into another
    now: new Uint8Array((T + 1) * (H + 1)), // tonight's grain, its first row and column once more at the end
    tint: new Uint8Array(24 * 128 * 3), vx: ints(GX * GY), vy: ints(GX * GY), far: ints(GX * GY),
    to: [0, 0, 0], from: [0, 0, 0], way: [0, 0],
  };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[(512 + i) & 1023] = s.sin[(1024 - i) & 1023] = -v; }
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  grain(s);
  for (let i = 0; i < 2; i++) s.way[i] = next(s, 65536);
  s.ms = next(s, 1000000);
  strike(s), strike(s), s.since = 600;
  for (s.step = 0; s.step < 4; s.step++) boil(s);
}
function grain(s) { // every point of a round pupil sends light at a phase of its own, and the panel adds it all up. Twice over
  const F = [0, 1].map(() => [ints(T * T), ints(T * T)]);
  for (const [re, im] of F) {
    const gr = ints(S * T), gi = ints(S * T);
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
      const a = next(s, 65536);
      if ((v - R) * (v - R) + (u - R) * (u - R) > R * R + R) continue;
      for (let x = 0; x < T; x++) { const p = a + (u - R) * x * 1024; gr[v * T + x] += sine(s, p + 16384) >> 6, gi[v * T + x] += sine(s, p) >> 6; }
    }
    for (let y = 0; y < T; y++) for (let v = 0; v < S; v++) {
      const c = sine(s, (v - R) * y * 1024 + 16384), d = sine(s, (v - R) * y * 1024);
      for (let x = 0; x < T; x++) { const a = gr[v * T + x], b = gi[v * T + x]; re[y * T + x] += (a * c - b * d) >> 14, im[y * T + x] += (a * d + b * c) >> 14; }
    }
  }
  const [[a, b], [c, d]] = F;
  for (let i = 0; i < T * T; i++) { // 32 is the mean
    s.M[i] = Math.min(255, div(((a[i] * a[i]) >> 6) + ((b[i] * b[i]) >> 6) + ((c[i] * c[i]) >> 6) + ((d[i] * d[i]) >> 6), 48300));
    s.P[i] = clip(div(((a[i] * c[i]) >> 6) + ((b[i] * d[i]) >> 6), 24150), -127, 127);
    s.Q[i] = clip(div(((a[i] * d[i]) >> 6) - ((b[i] * c[i]) >> 6), 24150), -127, 127);
  }
}
function strike(s) { // the plate goes on as it was until the blow gets there
  for (let i = 0; i < 3; i++) s.from[i] = s.to[i];
  s.old = s.since, s.since = 0;
  do s.to[0] = 8 + next(s, 49), s.to[1] = 14 + next(s, 101); while (Math.abs(s.to[1] - s.from[1]) < 30);
  s.to[2] = s.from[2] + 6000 + next(s, 9000);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0, s.since += d;
  if (s.since > 5200 || (s.since > 920 && input && input.btnPressed && input.btnPressed[0])) strike(s);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256), ink = ints(45), full = ints(128);
  for (let i = 0; i < 45; i++) ink[i] = (INK[l * 45 + i] * (256 - f) + INK[l * 45 + 45 + i] * f) >> 8;
  for (let i = 0, e = 65536 << 8; i < 128; i++, e -= div(e, 53)) full[i] = 256 - (e >> 16);
  for (let m = 0; m < 24; m++) {
    const w = div(m * 512, 23), a = w >> 8 ? 15 : 0, b = w >> 8 ? w - 256 : w, plain = clip(w * 3 - 640, 0, 640); // how far it swings, and how nearly the threads have run into one colour
    for (let i = 0; i < 128; i++) { // 48 is the mean
      const q = full[48 + div((i - 48) * (768 - plain), 768)];
      let j = 0;
      while (j < 3 && q >= STOP[j + 1]) j++;
      const g = div((q - STOP[j]) * 256, STOP[j + 1] - STOP[j]);
      for (let z = 0; z < 3; z++) {
        const one = (o) => (ink[a + o * 3 + z] * (256 - b) + ink[a + 15 + o * 3 + z] * b) >> 8;
        s.tint[(m * 128 + i) * 3 + z] = (one(j) * (256 - g) + one(j + 1) * g) >> 8;
      }
    }
  }
}
function fall(t) { // how hard the plate still shakes so long after a blow. A hum stays
  let e = 65536, n = t * 5 >> 5;
  while (n >= 64) e -= e >> 2, n -= 64; // about a quarter goes every so often
  return 84 + ((e - ((e >> 2) * n >> 6)) * 172 >> 16);
}
function boil(s) { // the grain turns into another and back, once round in 13 seconds. A quarter of it a frame
  const { M, P, Q, now } = s, w = Math.imul(s.ms, 5) & 65535, k = s.step & 3;
  for (let y = k * 32; y < k * 32 + 32; y++) {
    const c = sine(s, w + y * 512 + 16384), d = sine(s, w + y * 512), o = (y & 63) * T, at = y * (T + 1);
    for (let x = 0; x < T; x++) now[at + x] = clip(M[o + x] + ((P[o + x] * c + Q[o + x] * d) >> 14), 0, 255);
    now[at + T] = now[at];
  }
  if (!k) now.copyWithin(H * (T + 1), 0, T + 1);
}
export function draw(display, params) {
  const s = params.st, { vx, vy, far, tint, now } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  boil(s), s.step = (s.step + 1) & 3;
  const many = 800 + (s.k[1] >> 1) + (((s.k[1] * s.k[1] >> 10) * s.k[1] >> 8) * 3 >> 2), reach = div(30 * 256 * 2400, 960 + many); // how fast the swing changes over the plate, and how far it goes at most
  const hard = 256 + (s.k[0] < 0 ? s.k[0] * 200 >> 8 : s.k[0] * 350 >> 8), turn = 6900 + (s.k[2] * (s.k[2] < 0 ? 6900 : 4900) >> 8), up = sine(s, turn + 16384) + sine(s, turn), low = sine(s, turn) - sine(s, turn + 16384); // 8192 is a slide
  const left = fall(s.since) * hard >> 8, had = fall(s.old + s.since) * hard >> 8;
  const plate = [s.to, s.from].map((o, i) => { const a = o[2] + (sine(s, (Math.imul(s.ms, 33) >>> 6) + s.way[0]) * 40 >> 8); return [sine(s, a + 16384), sine(s, a), o[0], o[1], i ? had : left]; });
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const swing = ([cx, cy, px, py, e]) => { // the way and the length of the thread here, 256 is an LED
      const X = i * 4 - px, Y = j * 4 - py, u = sine(s, (X * cx + Y * cy >> 7) * many >> 9), v = sine(s, (Y * cx - X * cy >> 7) * many >> 9);
      const a = ((v * low >> 14) * reach >> 14) * e >> 8, b = ((u * up >> 14) * reach >> 14) * e >> 8;
      return [a * cx - b * cy >> 14, a * cy + b * cx >> 14];
    };
    const dx = Math.abs(i * 4 - s.to[0]), dy = Math.abs(j * 4 - s.to[1]), here = clip(s.since - (Math.max(dx, dy) + (Math.min(dx, dy) * 3 >> 3)) * 2, 0, 256); // the blow runs out at 500 LEDs a second
    const [ax, ay] = swing(plate[0]), [bx, by] = swing(plate[1]), o = j * GX + i, x = vx[o] = (ax * here + bx * (256 - here)) >> 8, y = vy[o] = (ay * here + by * (256 - here)) >> 8;
    far[o] = Math.max(Math.abs(x), Math.abs(y)) + (Math.min(Math.abs(x), Math.abs(y)) * 3 >> 3);
  }
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { // four LEDs share a thread's way
    const o = (y >> 2) * GX + (x >> 2), g = y & 2 ? 5 : 1, h = x & 2 ? 5 : 1;
    const mix = (of) => ((of[o] * (8 - g) + of[o + GX] * g) * (8 - h) + (of[o + 1] * (8 - g) + of[o + 1 + GX] * g) * h) >> 6;
    const a = mix(vx), b = mix(vy), m = Math.min(23, mix(far) * 29 >> 13) * 128;
    const sum = [0, 0, 0, 0];
    for (const w of LEAVE) {
      const p = (a * w + 32768) >> 16, q = (b * w + 32768) >> 16;
      const c = ((y + q) & 127) * 65 + ((x + p) & 63), d = ((y - q) & 127) * 65 + ((x - p) & 63);
      sum[0] += now[c] + now[d], sum[1] += now[c + 1] + now[d + 1], sum[2] += now[c + 65] + now[d + 65], sum[3] += now[c + 66] + now[d + 66];
    }
    for (let z = 0; z < 4; z++) { const e = (m + Math.min(127, sum[z] >> 3)) * 3; display.setPixel(x + (z & 1), y + (z >> 1), tint[e], tint[e + 1], tint[e + 2]); }
  }
}
