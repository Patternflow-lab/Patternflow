// ===== Patternflow pattern =====
// Title:   Topological Charge
// Family:  wavezeros
// Idea:    Six waves cross the panel and are not drawn. Here and there they cancel to nothing at all, and round such a point the wave has come a whole turn further, one way round or the other, so the point counts as plus one or minus one. The lines are where the wave is at the same moment of its swing. A line cannot stop anywhere but in one of those points, so all of them run out of a mint one and into a violet one, and the points themselves are black. When two lines touch they swap ends in a white flash. Every few seconds a seventh wave swells up over the other six. New points come in pairs, then plus meets minus and both are gone, until there is not one left and every line lies alongside the next from edge to edge. The seventh wave dies away and the lines tear open again
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 784, sheet 786; J. F. Nye and M. V. Berry, Dislocations in wave trains (1974), found that a wave has points of no height with a count of plus or minus one, that they come and go only in pairs and that the count never changes. From memory. Round 82, Fork Hologram, drew such points as forks in a grating
// Round:   786
// ===============================
// @matrix 64x128
// @knobs Light=-1..1, Lines=0..2, Wind=0..1, Crowd=0.06..1
// Buttons: K3 tap brings the seventh wave in at full height in the frame it is pressed, from a new side, so the whole panel is ruled with lines at once and then tears open
//
// Knob 1: where on a line the light is. All the way to the left it stays by the points and each is a tuft of its own on black, in the middle the lines are lit from end to end, and to the right it draws back from the points until only what is furthest from any of them is left
// Knob 2: how many lines come out of a point, from one to eight and eight fainter ones between them. It opens all the way to the right. On the way every other line goes out
// Knob 3: how far the lines are wound round the points. It opens where they run straight out. To the right they curl, and at the end they go round and round a point and hardly leave it
// Knob 4: how many points there are, from four or five on the panel to about forty
//
// Everything after this line is whole numbers, and firmware does the same sums. Nothing is kept from frame to frame but the time, so no knob has to wait.
const W = 64, H = 128, SIX = 6, ONE = 1024, FULL = 9 * ONE, LONG = 47721859, CROSS = 67108864; // a wave of height one is 1024, how much of a turn the six make in an LED and how much the seventh, 2^32 to a turn
const PACE = [3436, 1907, 1058, 587, 326]; // how fast the lines go round with 1, 2, 4 ... of them to a point, 2^22 to a turn, a millisecond
const PLUS = [40, 255, 176], MINUS = [128, 0, 255];
const LOW = [-256, 0, 0, 15], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };

function seventh(s, tap) { // it comes from anywhere
  const a = roll(s, 1024);
  s.kx[SIX] = (CROSS >> 14) * s.sin[(a + 256) & 1023], s.ky[SIX] = (CROSS >> 14) * s.sin[a], s.at[SIX] = roll(s, 1024) << 22, s.age = tap ? 1000 : 0, s.wait = 5500 + roll(s, 2500);
}
export function setup(params) {
  const ints = (n) => new Int32Array(n);
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), sin: ints(1024), arc: ints(2049), log: ints(1024), dip: ints(256), bell: ints(256), fade: ints(512), gate: ints(512), kx: ints(7), ky: ints(7), at: ints(7), pace: ints(7), tall: ints(7), step: ints(7), re: [ints(66), ints(66), ints(66)], im: [ints(66), ints(66), ints(66)], age: 0, wait: 0, turn: 0, part: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[(512 - i) & 1023] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0, a = 2048; i <= 2048; i++) s.arc[i] = a >> 12, a += Math.floor(87496356000 / (4194304 + i * i + i)); // which way a slope of i in 2048 points, 65536 to a turn
  for (let i = 0, a = 2048; i < 1024; i++) s.log[i] = a >> 12, a += div(48408805, 2049 + 2 * i); // 4096 to a doubling
  for (let i = 0, a = 1 << 20; i < 512; i++) s.fade[i] = a >> 10, a = (a >> 10) * 1010; // a wave that dies away, a step every eight milliseconds
  for (let i = 0, a = 1 << 20; i < 256; i++) s.dip[i] = 256 - (a >> 12), a -= (a >> 10) * 22; // how the light goes out toward a point
  for (let i = 0; i < 256; i++) { const q = i * i; s.bell[i] = div(16777216, 65536 + q * 20 + ((q * (q >> 4)) >> 3)); }
  const a0 = roll(s, 1024);
  for (let j = 0; j < SIX; j++) { // six ways round the compass and none of them quite
    const a = (a0 + div((j * 1000 + 100 + roll(s, 800)) * 1024, 6000)) & 1023, k = (LONG >> 10) * (768 + roll(s, 512)) >> 10;
    s.kx[j] = (k * s.sin[(a + 256) & 1023]) >> 4, s.ky[j] = (k * s.sin[a]) >> 4, s.at[j] = roll(s, 1024) << 22, s.pace[j] = (roll(s, 2048) - 1024) * 267, s.tall[j] = 700 + roll(s, 600);
  }
  s.turn = roll(s, 1024) << 22, seventh(s, 1);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.part, 1000);
  s.part -= ms * 1000, s.age += ms;
  s.many = max(0, ((k[1] * 435) >> 8) - ((k[2] * 358) >> 8) - (((k[3] - 15) * 353) >> 8)); // how often one line has become two, 256 to a doubling. Wound lines and crowded points lie closer, so there are fewer
  const n = s.many >> 8, f = s.many & 255;
  s.turn = (s.turn + Math.imul(((PACE[n] * (256 - f) + PACE[n + 1] * f) >> 8) << 8, ms)) | 0;
  for (let j = 0; j < SIX; j++) s.at[j] = (s.at[j] + Math.imul(s.pace[j], ms)) | 0;
  if (input && input.btnPressed && input.btnPressed[2]) seventh(s, 1);
  else if (s.age > s.wait) seventh(s, 0);
}
export function draw(display, params) {
  const s = params.st, { k, sin, arc, log, dip, bell, gate, tall, step, at, re, im } = s, age = s.age;
  const up = age < 1000 ? (((age * age) >> 10) * age) >> 10 : age < 1350 ? ONE : s.fade[min(511, (age - 1350) >> 3)]; // how high the seventh wave stands, 1024 to its full height
  tall[SIX] = (FULL * up) >> 10;
  let all = 0;
  for (let j = 0; j < 7; j++) all += tall[j] * tall[j];
  const most = 31 - Math.clz32(all), mean = most * 4096 + log[(all << (31 - most) >>> 21) & 1023]; // lines are wound from where the wave stands at its usual height, so that a turn of the knob does not drag all of them along
  all >>= 10; // the light there would be if the waves were strangers to each other
  const calm = max(0, 256 - ((up * 77) >> 8)), near = k[0] < 0 ? (((k[0] * k[0]) >> 8) * calm) >> 8 : 0, far = k[0] > 0 ? (k[0] * calm * 3) >> 10 : 0;
  for (let i = 0; i < 512; i++) { const z = min(255, (i * near) >> 7); gate[i] = far ? clip(div(((i * 4 - far) << 8), (far >> 2) + 6), 0, 256) : near ? bell[z] : 256; } // where on a line the light is, by how high the wave stands, 64 to one
  const wide = 1024 + (((k[3] - 15) * 2176) >> 8), wind = (k[2] * 11568) >> 8, c = (k[2] * 205) >> 8, n = s.many >> 8, m = 1 << n, half = s.many & 255, turn = s.turn >>> 16;
  const across = (j) => Math.imul(s.kx[j] >> 10, j < SIX ? wide : (wide + 1024) >> 1), down = (j) => Math.imul(s.ky[j] >> 10, j < SIX ? wide : (wide + 1024) >> 1);
  for (let j = 0; j < 7; j++) step[j] = across(j);
  for (let y = -1; y <= H; y++) {
    const r = re[(y + 3) % 3], q = im[(y + 3) % 3];
    r.fill(0), q.fill(0);
    for (let j = 0; j < 7; j++) if (tall[j] > 2) for (let i = 0, p = (at[j] - Math.imul(step[j], 33) + Math.imul(down(j), y - 64)) | 0; i < 66; i++, p = (p + step[j]) | 0) {
      const a = p >>> 22;
      r[i] += (sin[(a + 256) & 1023] * tall[j]) >> 14, q[i] += (sin[a] * tall[j]) >> 14;
    }
    if (y < 1) continue;
    const v = y - 1, r0 = re[(v + 2) % 3], q0 = im[(v + 2) % 3], r1 = re[v % 3], q1 = im[v % 3]; // the line above and the line itself. The one below is r and q
    for (let u = 0; u < W; u++) {
      const R = r1[u + 1], I = q1[u + 1], M = R * R + I * I + 1, Rx = r1[u + 2] - r1[u], Ix = q1[u + 2] - q1[u], Ry = r[u + 1] - r0[u + 1], Iy = q[u + 1] - q0[u + 1];
      const ar = abs(R), ai = abs(I), e = 31 - Math.clz32(M);
      let way = ar >= ai ? arc[ar ? div(ai * 2048, ar) : 0] : 16384 - arc[div(ar * 2048, ai)]; // which moment of its swing the wave is at
      if (R < 0) way = 32768 - way;
      if (I < 0) way = -way;
      let gx = abs(R * Ix - I * Rx + (c ? ((R * Rx + I * Ix) >> 6) * c : 0)), gy = abs(R * Iy - I * Ry + (c ? ((R * Ry + I * Iy) >> 6) * c : 0));
      if (gx < gy) { const t = gx; gx = gy, gy = t; }
      const sh = max(0, e - 17), g = div(min(400000, (gx - (gx >> 5) + (gy >> 2) + (gy >> 3)) >> sh) * 5215, M >> sh) + 79; // and how much further on it is an LED away, 65536 to a turn
      if (c) way += ((e * 4096 + log[(M << (31 - e) >>> 21) & 1023] - mean) * wind) >> 12;
      const o = (Math.imul(way - turn, m) & 65535), f = o > 32768 ? 65536 - o : o, slope = g * m;
      let lit = 256 - div(f * 223, slope);
      if (half) lit = max(lit, ((256 - div((32768 - f) * 223, slope)) * half) >> 8);
      if (lit <= 0) { display.setPixel(u, v, 0, 0, 0); continue; }
      const N = div(M, all);
      lit = (((lit * dip[min(255, N)]) >> 8) * gate[min(511, N >> 4)]) >> 8;
      const S = (Rx * Rx + Ry * Ry + Ix * Ix + Iy * Iy >> 9) + 1, p = clip(128 + ((div(Rx * Iy - Ry * Ix, S) * 281) >> 8), 0, 256); // which count is nearer
      const body = min(256, (lit * 5) >> 2), cube = (((lit * lit) >> 8) * lit) >> 8, white = min(204, ((cube * (30 + (((128 - abs(p - 128)) * 3) >> 1))) >> 8) + ((lit * bell[min(255, g >> 2)] * 5) >> 10));
      const ink = (i) => min(255, (((MINUS[i] * (256 - p) + PLUS[i] * p) >> 8) * body >> 8) + white);
      display.setPixel(u, v, ink(0), ink(1), ink(2));
    }
  }
}
