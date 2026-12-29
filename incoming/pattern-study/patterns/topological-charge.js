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
// @knobs Field=0..1, Lines=0..2, Wind=0..1, Flood=0.06..1
// Buttons: K3 tap brings the seventh wave in at full height in the frame it is pressed, from a new side, so the whole panel is ruled with lines at once and then tears open
//
// Knob 1: how hard one field pulls all the lines the same way. It opens with no pull at all and every point has its lines all round it. Turned up, the lines are drawn out the long way of the panel, a little aslant, until they lie side by side from end to end, and only at a point do they part or meet
// Knob 2: how many lines come out of a point. All the way to the left it is two, with two fainter ones between them, and each is a sheet of light with one sharp side that fades over fifteen LEDs to the other. To the right they split and get thinner until they are lines of two LEDs, eight and eight fainter ones, and that is where it opens
// Knob 3: how far the lines are bent round by the height of the wave. It opens where they run straight out of a point. To the right they curl, and more so the higher the wave stands, until in the high places they close on themselves and the panel is rings with whirls between them
// Knob 4: how much of the ground is lit. It opens with thin lines on black. To the right light spreads out behind every line, all over the panel at once, until it comes up against the next one. From halfway up the lines themselves go from white hot to black, and at the end the whole panel is folds of mint and violet cut by black lines that all run into the black points
//
// Everything after this line is whole numbers, and firmware does the same sums. No knob has to wait, because every frame is drawn anew from where the waves stand.
const W = 64, H = 128, SIX = 6, ONE = 1024, FULL = 9 * ONE, LONG = 47721859, CROSS = 67108864, WOUND = 24000, THIN = 420, PULL = 2300, LEAN = 700, FAT = 5200; // a wave of height one is 1024, how much of a turn the six make in an LED and how much the seventh, 2^32 to a turn, how far a line can be wound and how many go missing for it, how much of a turn the field makes in an LED across and in one down, 65536 to one, and how much wider the bands are
const PACE = [3436, 1907, 1058, 587, 326]; // how fast the lines go round with 1, 2, 4 ... of them to a point, 2^22 to a turn, a millisecond
const PLUS = [40, 255, 176], MINUS = [128, 0, 255];
const LOW = [0, 0, 0, 15], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const height = (log, v) => { const e = 31 - Math.clz32(v); return e * 4096 + log[(v << (31 - e) >>> 21) & 1023]; }; // 4096 to a doubling

function seventh(s, tap) { // it comes from anywhere
  const a = roll(s, 1024);
  s.kx[SIX] = (CROSS >> 14) * s.sin[(a + 256) & 1023], s.ky[SIX] = (CROSS >> 14) * s.sin[a], s.at[SIX] = roll(s, 1024) << 22, s.age = tap ? 1500 : 0, s.wait = 6000 + roll(s, 2500);
}
export function setup(params) {
  const ints = (n) => new Int32Array(n);
  const s = params.st = { k: Int32Array.of(0, 512, 0, 15), sin: ints(1024), arc: ints(2049), log: ints(1024), dip: ints(256), bell: ints(256), fade: ints(512), cube: ints(257), kx: ints(7), ky: ints(7), at: ints(7), pace: ints(7), tall: ints(7), sum: ints(40), rare: [ints(68), ints(68), ints(68), ints(68)], re: [ints(34), ints(34), ints(34)], im: [ints(34), ints(34), ints(34)], way: [ints(67), ints(67), ints(67)], tide: [ints(67), ints(67), ints(67)], mid: ints(66), slope: ints(64), wide: ints(64), dark: ints(64), side: ints(64), tint: ints(1028), ground: ints(256), age: 0, wait: 0, turn: 0, part: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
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
  const s = params.st, { k, sin, arc, log, dip, bell, cube, tall, kx, ky, at, sum, rare, re, im, way, tide, mid, slope, wide, dark, side, tint, ground } = s, age = s.age;
  const up = age < 1500 ? s.fade[div(1500 - age, 6)] : age < 1850 ? ONE : s.fade[min(511, (age - 1850) >> 3)]; // how high the seventh wave stands, 1024 to its full height. It comes up a little faster than it dies away
  tall[SIX] = (FULL * up) >> 10;
  let all = 0;
  for (let j = 0; j < 7; j++) all += tall[j] * tall[j];
  const base = all >> 2, mean = height(log, all + base); // lines are wound from where the wave stands at its usual height, so that a turn of the knob does not drag all of them along, and hardly at all round a point, where they would be too close to draw
  const part = div(8388607, all >> 10); // one part of the light there would be if the waves were strangers to each other
  const wind = (k[2] * WOUND) >> 8, n = s.many >> 8, half = s.many & 255, turn = s.turn >>> 16;
  const fat = 256 + div((((512 - k[1]) * (512 - k[1])) >> 9) * FAT, 1024 + k[0] * 4), gain = div(81920, fat); // how far a line reaches to the side it leaves behind, where it fades slowly, 256 to 1.15 LEDs. Ahead it is always 256
  const near = ((fat - div(fat, 20)) * 147) >> 8, faint = half ? (max(0, 256 - div(3328, half)) * 147) >> 8 : 0, far = half ? (max(0, fat - div(fat * 13, half)) * 147) >> 8 : 0; // how far out it can still be seen. One of the fainter ones less far, ahead and behind
  const along = (k[0] * PULL) >> 8, down = (k[0] * LEAN) >> 8; // the field from outside is a slope of its own, laid on that of the wave
  const fill = k[3] - 15, cover = fill && fill + 40, turned = clip(fill * 2 - 226, 0, 256); // knob 4 spreads the light behind every line until it reaches the next one, 256 to that, and from halfway up it turns the lines themselves from light to black
  const glow = (i) => (cover ? max(0, 224 - div(i * 224, cover)) : 0); // lit ground is brightest just behind a line
  for (let i = 0; i < 256; i++) ground[i] = (glow(i) * (256 - half) + glow(i * 2 & 255) * half) >> 8;
  const rule = (v, w) => { // one line of the panel
    for (let u = 0; u < W; u++) {
      const g = slope[u], o = (w[u + 1] - turn) << (n + 16) >> 16, f = abs(o), past = o > 0, a = past ? 32768 - f : f; // how far off the nearest line is, and how far off the one ahead
      const ahead = a < (g * (past ? faint : 140)) >> (8 - n), line = dark[u] && (ahead || 32768 - a < (g * (past ? near : far)) >> (8 - n)), wet = ground[(o >> 8) & 255], t = side[u] * 4;
      let lit = 0, white = 0, ink = 0;
      if (line) {
        const d = ((ahead ? a : 32768 - a) * wide[u]) >> 14, one = past === ahead ? half : 256; // how far the middle of the line is, 256 to 1.15 LEDs
        const dim = dark[u] * one, core = (max(0, 256 - d) * dim) >> 16;
        lit = (clip(ahead ? ((256 - d) * 320) >> 8 : ((fat - d) * gain) >> 8, 0, 256) * dim) >> 16, white = (cube[core] * tint[t + 3] + core * bell[min(255, g >> 3)]) >> 8;
        ink = (clip(((256 - d) * 320) >> 8, 0, 256) * one) >> 8;
      }
      lit = max((lit * (256 - turned)) >> 8, (((wet * (256 - ink)) >> 8) * dark[u]) >> 8), white = (white * (256 - turned)) >> 8;
      display.setPixel(u, v, min(255, ((tint[t] * lit) >> 8) + white), min(255, ((tint[t + 1] * lit) >> 8) + white), min(255, ((tint[t + 2] * lit) >> 8) + white));
    }
  };
  for (let y = -2, done = -12; y <= H; y += 2) {
    while (done < y + (y & 2 ? 6 : 0)) { // the waves are smooth, so they are added up at every fourth LED of every fourth line
      done += 4;
      const row = rare[(done >> 2) & 3];
      sum.fill(0);
      for (let j = 0; j < 7; j++) if (tall[j] > 2) for (let i = 0, t = tall[j], p = (at[j] - Math.imul(kx[j], 37) + Math.imul(ky[j], done - 64)) | 0; i < 20; i++, p = (p + kx[j] * 4) | 0) {
        const a = p >>> 22;
        sum[i] += (sin[(a + 256) & 1023] * t) >> 14, sum[i + 20] += (sin[a] * t) >> 14;
      }
      for (let q = 0; q < 2; q++) for (let i = 0; i < 17; i++) { // and at every other LED it comes from the four round it
        const o = q * 34 + i * 2, x = q * 20 + i, a = sum[x], b = sum[x + 1], d = sum[x + 2], e = sum[x + 3];
        row[o] = b, row[o + 1] = (9 * (b + d) - a - e + 8) >> 4;
      }
    }
    const h = ((y >> 1) + 3) % 3, r = re[h], q = im[h], w = way[h], b = rare[(y >> 2) & 3];
    if (y & 2) {
      const a = rare[((y >> 2) + 3) & 3], c = rare[((y >> 2) + 1) & 3], d = rare[((y >> 2) + 2) & 3];
      for (let i = 0; i < 34; i++) r[i] = (9 * (b[i] + c[i]) - a[i] - d[i] + 8) >> 4, q[i] = (9 * (b[i + 34] + c[i + 34]) - a[i + 34] - d[i + 34] + 8) >> 4;
    } else for (let i = 0; i < 34; i++) r[i] = b[i], q[i] = b[i + 34];
    for (let i = 0; i < 34; i++) { // which moment of its swing the wave is at, 65536 to the whole of it
      const R = r[i], I = q[i], ar = abs(R), ai = abs(I), t = arc[div(min(ar, ai) * 2048, max(ar, ai, 1))];
      let o = ar >= ai ? t : 16384 - t;
      if (R < 0) o = 32768 - o;
      if (I < 0) o = -o;
      if (wind) o += ((height(log, R * R + I * I + base) - mean) * wind) >> 12;
      w[i * 2] = o + along * (i * 2 - 33) + down * (y - 64), tide[h][i * 2] = ((R * R + I * I) >> 9) * part >> 14;
    }
    for (let i = 1; i < 66; i += 2) w[i] = w[i - 1] + ((w[i + 1] - w[i - 1]) << 16 >> 17), tide[h][i] = (tide[h][i - 1] + tide[h][i + 1]) >> 1; // the LED between lies halfway
    if (y < 2) continue;
    const a = (h + 1) % 3, c = (h + 2) % 3, w1 = way[c], r0 = re[a], q0 = im[a], r1 = re[c], q1 = im[c]; // two lines up and the line itself. Two lines down is w, r and q
    for (let i = 0; i < 32; i++) { // which count is nearer, once for four LEDs
      const Rx = r1[i + 1] - r1[i], Ix = q1[i + 1] - q1[i], Ry = (r[i] + r[i + 1] - r0[i] - r0[i + 1]) >> 2, Iy = (q[i] + q[i + 1] - q0[i] - q0[i + 1]) >> 2;
      side[i * 2] = clip(128 + ((div(Rx * Iy - Ry * Ix, (Rx * Rx + Ry * Ry + Ix * Ix + Iy * Iy >> 9) + 1) * 281) >> 8), 0, 256);
    }
    for (let i = 0; i < 32; i++) { // how much further on the wave is two LEDs away, once for four LEDs
      const u = i * 2, gx = abs((w1[u + 2] - w1[u]) << 16 >> 16), gy = abs((w[u + 1] - w1[u + 1]) << 16 >> 16), gm = max(gx, gy), gl = min(gx, gy), g = gm - (gm >> 5) + (gl >> 2) + (gl >> 3) + 158;
      slope[u] = g, wide[u] = div(7307264, g << n), dark[u] = g < 16384 ? dip[clip(((tide[c][u + 1] + tide[h][u + 1]) >> 1) - (g >> 8), 0, 255)] : 0; // where the wave goes through a quarter of its swing within two LEDs there is no line left to draw
    }
    for (const v of [side, slope, wide, dark]) { // and what lies between two of them comes from both
      for (let u = 1; u < 63; u += 2) v[u] = (v[u - 1] + v[u + 1]) >> 1;
      v[63] = v[62];
    }
    rule(y - 2, w1);
    for (let i = 0; i < 66; i++) mid[i] = w1[i] + ((w[i] - w1[i]) << 16 >> 17); // and the line between too
    rule(y - 1, mid);
  }
}
