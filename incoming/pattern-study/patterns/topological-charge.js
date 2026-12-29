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
// @knobs Field=0..1, Lines=0..2, Wind=0..1, Tilt=0.06..1
// Buttons: K3 tap brings the seventh wave in at full height in the frame it is pressed, from a new side, so the whole panel is ruled with lines at once and then tears open
//
// Knob 1: how hard one field pulls all the lines the same way. It opens with no pull at all and every point has its lines all round it. Turned up, the lines are drawn out the long way of the panel, a little aslant, until they lie side by side from end to end, and only at a point do they part or meet
// Knob 2: how many lines come out of a point. All the way to the left it is two, with two fainter ones between them, and each is a sheet of light with one sharp side that fades over five LEDs to the other. To the right they split and get thinner until they are lines of two LEDs, eight and eight fainter ones, and that is where it opens
// Knob 3: how far the lines are wound round the points. It opens where they run straight out. To the right they curl, and at the end they go round and round a point and hardly leave it
// Knob 4: how far the plane the waves run in is laid back. It opens upright, as flat as the panel. To the right it leans away until the foot of the panel is close by with one great point on it and the top is far off, small, crowded and dark
//
// Everything after this line is whole numbers, and firmware does the same sums. No knob has to wait, because every frame is drawn anew from where the waves stand.
const W = 64, H = 128, SIX = 6, ONE = 1024, FULL = 9 * ONE, LONG = 47721859, CROSS = 67108864, WOUND = 9400, THIN = 400, PULL = 2300, LEAN = 700, FAT = 1500, DEEP = 700; // a wave of height one is 1024, how much of a turn the six make in an LED and how much the seventh, 2^32 to a turn, how far a line can be wound and how many go missing for it, how much of a turn the field makes in an LED across and in one down, 65536 to one, and how much wider the bands are
const PACE = [3436, 1907, 1058, 587, 326]; // how fast the lines go round with 1, 2, 4 ... of them to a point, 2^22 to a turn, a millisecond
const PLUS = [40, 255, 176], MINUS = [128, 0, 255];
const LOW = [0, 0, 0, 15], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };

function seventh(s, tap) { // it comes from anywhere
  const a = roll(s, 1024);
  s.kx[SIX] = (CROSS >> 14) * s.sin[(a + 256) & 1023], s.ky[SIX] = (CROSS >> 14) * s.sin[a], s.at[SIX] = roll(s, 1024) << 22, s.age = tap ? 1500 : 0, s.wait = 6000 + roll(s, 2500);
}
export function setup(params) {
  const ints = (n) => new Int32Array(n);
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), sin: ints(1024), arc: ints(2049), log: ints(1024), dip: ints(256), bell: ints(256), fade: ints(512), cube: ints(257), kx: ints(7), ky: ints(7), at: ints(7), pace: ints(7), tall: ints(7), sum: ints(40), rare: [ints(136), ints(136), ints(136), ints(136)], re: [ints(66), ints(66), ints(66)], im: [ints(66), ints(66), ints(66)], way: [ints(66), ints(66), ints(66)], mid: ints(66), rise: ints(64), side: ints(32), tint: ints(1028), age: 0, wait: 0, turn: 0, part: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[(512 - i) & 1023] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0, a = 2048; i <= 2048; i++) s.arc[i] = a >> 12, a += Math.floor(87496356000 / (4194304 + i * i + i)); // which way a slope of i in 2048 points, 65536 to a turn
  for (let i = 0, a = 2048; i < 1024; i++) s.log[i] = a >> 12, a += div(48408805, 2049 + 2 * i); // 4096 to a doubling
  for (let i = 0, a = 1 << 20; i < 512; i++) s.fade[i] = a >> 10, a = (a >> 10) * 1010; // a wave that dies away, a step every eight milliseconds
  for (let i = 0, a = 1 << 20; i < 256; i++) s.dip[i] = 256 - (a >> 12), a -= (a >> 10) * 22; // how the light goes out toward a point
  for (let i = 0; i < 256; i++) { const q = i * i; s.bell[i] = div(13369344, 65536 + q * 20 + ((q * (q >> 4)) >> 3)); }
  for (let i = 0; i <= 256; i++) { // the color from one count to the other, and how white the middle of a line is there
    s.cube[i] = (((i * i) >> 8) * i) >> 8, s.tint[i * 4 + 3] = 30 + (((128 - abs(i - 128)) * 3) >> 1);
    for (let z = 0; z < 3; z++) s.tint[i * 4 + z] = (MINUS[z] * (256 - i) + PLUS[z] * i) >> 8;
  }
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
  s.many = max(200, 384 + ((k[1] * 243) >> 8) - ((k[0] * (128 + ((k[1] * 115) >> 8))) >> 8) - ((k[2] * THIN) >> 8)); // how often one line has become two, 256 to a doubling. Lines that are pulled or wound lie closer, so there are fewer
  const n = s.many >> 8, f = s.many & 255;
  s.turn = (s.turn + Math.imul(((PACE[n] * (256 - f) + PACE[n + 1] * f) >> 8) << 8, ms)) | 0;
  for (let j = 0; j < SIX; j++) s.at[j] = (s.at[j] + Math.imul(s.pace[j], ms)) | 0;
  if (input && input.btnPressed && input.btnPressed[2]) seventh(s, 1);
  else if (s.age > s.wait) seventh(s, 0);
}
export function draw(display, params) {
  const s = params.st, { k, sin, arc, log, dip, bell, cube, tall, kx, ky, at, sum, rare, re, im, way, mid, rise, side, tint } = s, age = s.age;
  const up = age < 1500 ? s.fade[div(1500 - age, 6)] : age < 1850 ? ONE : s.fade[min(511, (age - 1850) >> 3)]; // how high the seventh wave stands, 1024 to its full height. It comes up a little faster than it dies away
  tall[SIX] = (FULL * up) >> 10;
  let all = 0;
  for (let j = 0; j < 7; j++) all += tall[j] * tall[j];
  const most = 31 - Math.clz32(all), mean = most * 4096 + log[(all << (31 - most) >>> 21) & 1023]; // lines are wound from where the wave stands at its usual height, so that a turn of the knob does not drag all of them along
  const share = Math.floor(4294967295 / (all >> 10)); // one part of the light there would be if the waves were strangers to each other
  const wind = (k[2] * WOUND) >> 8, n = s.many >> 8, half = s.many & 255, turn = s.turn >>> 16;
  const fat = 256 + div((((512 - k[1]) * (512 - k[1])) >> 9) * FAT, 1024 + k[0] * 4); // how far a line reaches to its one side, where it fades slowly, 256 to 1.15 LEDs. To the other it is always 256
  const along = (k[0] * PULL) >> 8, down = (k[0] * LEAN) >> 8; // the field from outside is a slope of its own, laid on that of the wave
  const lean = ((k[3] - 15) * DEEP) >> 8, far = (y) => div(1048576, 1024 + ((lean * (y - 64)) >> 6)); // how far away a line of the panel is, 1024 as long as the plane stands upright
  const rule = (v, w, r, q, r2, q2) => { // one line of the panel
    const z = far(v), fog = clip(256 - ((z - 1500) >> 2), 0, 256), bright = [fog, (half * fog) >> 8], thin = max(256, div(262144, z)), sides = [thin, (fat * thin) >> 8], gain = sides.map((x) => div(81920, x)), hot = div(65536, thin); // what is far is dark and what is near is wide
    const near = sides.map((x) => ((x - div(x, 20)) * 147) >> 8), faint = sides.map((x) => (half ? (max(0, x - div(x * 13, half)) * 147) >> 8 : 0)); // how far out a line can still be seen, one of the fainter ones less far
    for (let u = 0; u < W; u++) {
      const gx = abs((w[u + 2] - w[u]) << 16 >> 16), gm = max(gx, rise[u]), gl = min(gx, rise[u]);
      const g = gm - (gm >> 5) + (gl >> 2) + (gl >> 3) + 158, o = (w[u + 1] - turn) << (n + 16) >> 16, f = abs(o), edge = o > 0 ? 1 : 0; // how much further on the wave is two LEDs away, and how far off the nearest line is
      if (!fog || g >= 16384 || f >= (g * near[edge]) >> (8 - n) && 32768 - f >= (g * faint[1 - edge]) >> (8 - n)) { // no line reaches here, or the wave goes through a quarter of its swing within two LEDs and there is no line left to draw
        display.setPixel(u, v, 0, 0, 0);
        continue;
      }
      const c = f > 16384 ? 1 : 0, x = edge ^ c, d = div(min(f, 32768 - f) * 446, g << n); // how far the middle of the line is, 256 to 1.15 LEDs
      const R = (r[u + 1] + r2[u + 1]) >> 1, I = (q[u + 1] + q2[u + 1]) >> 1;
      const dim = dip[clip(Math.floor((R * R + I * I) * share / 4294967296) - (g >> 8), 0, 255)] * bright[c];
      const body = (clip(((sides[x] - d) * gain[x]) >> 8, 0, 256) * dim) >> 16, core = (((max(0, thin - d) * hot) >> 8) * dim) >> 16;
      const t = side[u >> 1] * 4, white = (cube[core] * tint[t + 3] + core * bell[min(255, g >> 3)]) >> 8;
      display.setPixel(u, v, min(255, ((tint[t] * body) >> 8) + white), min(255, ((tint[t + 1] * body) >> 8) + white), min(255, ((tint[t + 2] * body) >> 8) + white));
    }
  };
  for (let y = -2, done = -12; y <= H; y += 2) {
    while (done < y + (y & 2 ? 6 : 0)) { // the waves are smooth, so they are added up at every fourth LED of every fourth line
      done += 4;
      const row = rare[(done >> 2) & 3];
      const z = far(done), Y = ((done - 64) * z) >> 4;
      sum.fill(0);
      for (let j = 0; j < 7; j++) if (tall[j] > 2) for (let i = 0, d = Math.imul(kx[j] >> 10, z), t = tall[j], p = (at[j] - Math.imul(d, 37) + Math.imul(ky[j] >> 6, Y)) | 0; i < 20; i++, p = (p + d * 4) | 0) {
        const a = p >>> 22;
        sum[i] += (sin[(a + 256) & 1023] * t) >> 14, sum[i + 20] += (sin[a] * t) >> 14;
      }
      for (let q = 0; q < 2; q++) for (let i = 0; i < 17; i++) { // and what lies between comes from the four round it
        const o = q * 68 + i * 4, x = q * 20 + i, a = sum[x], b = sum[x + 1], d = sum[x + 2], e = sum[x + 3];
        row[o] = b, row[o + 1] = (105 * b + 35 * d - 7 * a - 5 * e + 64) >> 7, row[o + 2] = (9 * (b + d) - a - e + 8) >> 4, row[o + 3] = (35 * b + 105 * d - 5 * a - 7 * e + 64) >> 7;
      }
    }
    const h = ((y >> 1) + 3) % 3, r = re[h], q = im[h], w = way[h], b = rare[(y >> 2) & 3];
    if (y & 2) {
      const a = rare[((y >> 2) + 3) & 3], c = rare[((y >> 2) + 1) & 3], d = rare[((y >> 2) + 2) & 3];
      for (let i = 0; i < 66; i++) r[i] = (9 * (b[i] + c[i]) - a[i] - d[i] + 8) >> 4, q[i] = (9 * (b[i + 68] + c[i + 68]) - a[i + 68] - d[i + 68] + 8) >> 4;
    } else for (let i = 0; i < 66; i++) r[i] = b[i], q[i] = b[i + 68];
    const z = far(y), slant = (along * z) >> 10, drop = down * (((y - 64) * z) >> 10);
    for (let i = 0; i < 66; i++) { // which moment of its swing the wave is at, 65536 to the whole of it
      const R = r[i], I = q[i], ar = abs(R), ai = abs(I), t = arc[div(min(ar, ai) * 2048, max(ar, ai, 1))];
      let o = ar >= ai ? t : 16384 - t;
      if (R < 0) o = 32768 - o;
      if (I < 0) o = -o;
      if (wind) { const M = R * R + I * I + 1, e = 31 - Math.clz32(M); o += ((e * 4096 + log[(M << (31 - e) >>> 21) & 1023] - mean) * wind) >> 12; }
      w[i] = o + slant * (i - 33) + drop;
    }
    if (y < 2) continue;
    const a = (h + 1) % 3, c = (h + 2) % 3, w0 = way[a], w1 = way[c], r0 = re[a], q0 = im[a], r1 = re[c], q1 = im[c]; // two lines up and the line itself. Two lines down is w, r and q
    for (let u = 1; u < W; u += 2) { // which count is nearer, once for four LEDs
      const Rx = r1[u + 1] - r1[u - 1], Ix = q1[u + 1] - q1[u - 1], Ry = (r[u] - r0[u]) >> 1, Iy = (q[u] - q0[u]) >> 1;
      side[u >> 1] = clip(128 + ((div(Rx * Iy - Ry * Ix, (Rx * Rx + Ry * Ry + Ix * Ix + Iy * Iy >> 9) + 1) * 281) >> 8), 0, 256);
    }
    for (let u = 0; u < W; u++) rise[u] = abs(((w[u + 1] - w1[u + 1]) << 16 >> 16) + ((w1[u + 1] - w0[u + 1]) << 16 >> 16)) >> 1;
    rule(y - 2, w1, r1, q1, r1, q1);
    for (let i = 0; i < 66; i++) mid[i] = w1[i] + ((w[i] - w1[i]) << 16 >> 17); // the line between lies halfway
    for (let u = 0; u < W; u++) rise[u] = abs((w[u + 1] - w1[u + 1]) << 16 >> 16);
    rule(y - 1, mid, r1, q1, r, q);
  }
}
