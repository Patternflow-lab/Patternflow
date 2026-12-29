// ===== Patternflow pattern =====
// Title:   Coherence Length
// Family:  coherencelength
// Idea:    Nothing is drawn on the panel. What is drawn are two holes behind it, with ground glass in them and light coming through. Where the light of both falls on the same place it makes lines, but only if it has come equally far from the one and from the other. A little farther along the waves have lost each other, the lines run out, and what is left is fog with holes in it. Every hole is lit by two lamps, an orange one and a blue one, and the waves of the blue one are shorter. Where the two keep step they make a pale lilac together, and where they do not each line comes apart into an orange edge and a blue one. The grain of the glass boils slowly, the lines run through it, and the place where they stand wanders to and fro.
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 780, sheet 782; the name is that of the length over which light stays in step with itself (F. Zernike, The concept of degree of coherence and its application to optical problems, 1938), the two holes are those of T. Young, A Course of Lectures on Natural Philosophy, 1807, and the fog is the grain that ground glass makes (J. W. Goodman, Some fundamental properties of speckle, 1976)
// Round:   782
// ===============================
// @matrix 64x128
// @knobs Angle=-1..1, Frost=1..4, Third=0..1, Round=-1..1
// Buttons: K1 tap lets the lines melt into the fog in half a second, and in the next one they come back lying another way, a third of a turn on
//
// Knob 1: the angle between the two lights. All the way down they come from nearly the same side, and what was a line is a band as wide as half the panel, orange inside blue inside orange. It opens in the middle, at a line every eight LEDs. All the way up there is one every five, thin as if drawn with a pen, and the lilac and black of the fog show around them
// Knob 2: how frosted the glass is. All the way down it is nearly clear, there is no fog, and straight lines go from one edge of the panel to the other. It opens a third of the way up. From there the fog breaks into smaller and smaller pieces, and all the way up the lines are only left as dabs, three or four strokes in each
// Knob 3: a third hole. It opens all the way down, where it is dark. On the way up its light lays more lines across those of the other two, they are cut into beads, and all the way up a woven cloth of dots covers the panel, with folds in it that wander
// Knob 4: how the lines are bent. It opens in the middle, where they are nearly straight. All the way down they sweep past each other on four sides of a crossing. All the way up they close into rings around a place at the left edge
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, WAVES = 24, COLS = 17, ROWS = 33, SEEN = 7, PAST = 384;
const ANGLE = [1000, 2300, 3900, 5400, 6700], WIDE = [22, 150, 230, 322, 414, 495, 610], TALL = [10, 66, 100, 198, 297, 410, 540], ROUGH = [80, 200, 256, 256, 256, 256, 256], PLAIN = [3900, 2900, 2300, 2150, 2000, 1900, 1700], WEAVE = [0, 160, 256]; // K1's, how far a wave moves on for half an LED, 65536 to a wave, K2's, how large the lit part of each hole is, the one way and the other, how much of the light the glass scatters and how much goes straight on, and K3's, how bright the third hole is, of 256
const DOWN = [560, 260, 0, 280, 540], OVER = [-560, -260, 0, 280, 540], RIM = [0, 0, 0, 5000, 7000], CX = [10, 0, -30, -50, -50]; // K4's, how much farther one light goes than the other for a half LED squared, down the panel and across it, how far out from the middle of the rings the two are equally long, and where that middle is, in half LEDs from that of the panel
const REACH = 1800, STREAK = 3100, STEP = 16270, WAY = 11500, APART = 13000, SWAY = 1500, SWING = 1200, STRAY = 12288, KNOCK = 23000, CY = 40, EXPO = 300; // in how many hundredths of a wave the lines are down to a third, how the grain lies, how fine it is, how the lines lie, how far those of the third light lie from them, how far each of the two sways, 65536 to a turn, how far the seam goes to and fro, how far a tap turns the lines, how high up the middle of the rings is, and how long the picture is exposed
const FLOW = 2100, DRIFT = [150, 211, 97, 173]; // how fast the lines run through the seam and how fast each of the four sways, 4294967296 to a turn and for a millionth of a second
const ONE = [0, 0, 0, 10, 2, 0, 33, 9, 0, 69, 23, 0, 112, 43, 0, 163, 69, 0, 214, 97, 0, 255, 131, 20, 255, 150, 40]; // the one lamp, from nothing to all of it
const TWO = [0, 0, 0, 0, 2, 10, 0, 10, 33, 0, 25, 69, 0, 47, 112, 0, 74, 163, 0, 105, 214, 15, 145, 255, 30, 170, 255]; // and the other, whose waves are four fifths as long
const LOW = [-256, 256, 0, -256], HIGH = [256, 1024, 256, 256], FAST = [6, 6, 4, 4], LAG = 40, RACE = 17000; // the ends of the four knobs, 256 to one, how fast each follows the hand, how far one can lie behind it before the lines fade, and how far a line can run in a moment before it does
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); };
const ease = (v, a, b) => { const t = clip((((v - a) * 256) / (b - a)) | 0, 0, 256); return (t * t * (768 - 2 * t)) >> 16; };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), bell: ints(256), tone: ints(1024), ink: new Uint8Array(1536), k: ints(4), want: ints(4), slow: ints(4), spotX: ints(WAVES), spotY: ints(WAVES), turnX: ints(WAVES), turnY: ints(WAVES), at: ints(WAVES), pace: ints(WAVES), drift: ints(4), fog: ints((ROWS + 1) * COLS * SEEN), lay: ints(2 * PAST), re: ints(3), im: ints(3), now: ints(SEEN), step: ints(SEEN), flow: 0, tick: 0, turn: 0, melt: 0, down: 0, first: 1 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let i = 0, g = 16777216, r = 16775538; i < 256; i++) s.bell[i] = (g + 32768) >> 16, g = Math.floor((g * r) / 16777216), r = Math.floor((r * 16773861) / 16777216); // 256 in the middle and a third of that at 100
  for (let i = 0; i < 1024; i++) s.tone[i] = (((min(i, 120) * 160 / 3) | 0) + 89 * ease(i, 90, 150) + 77 * ease(i, 225, 300) + 64 * ease(i, 480, 1000)) >> 8;
  for (let v = 0; v < 256; v++) for (let z = 0; z < 3; z++) {
    const j = (v >> 5) * 3 + z, f = v & 31;
    s.ink[v * 3 + z] = (ONE[j] * (32 - f) + ONE[j + 3] * f) >> 5;
    s.ink[(256 + v) * 3 + z] = (TWO[j] * (32 - f) + TWO[j + 3] * f) >> 5;
  }
  const dice = () => Math.floor(Math.random() * 4294967296) | 0;
  for (let i = 0; i < WAVES; i++) { // eight points of each hole, one to a ring
    const a = dice() & 65535, far = 5800 + 1450 * (i & 7);
    s.spotX[i] = (wave(s, a + 16384) * far) >> 14, s.spotY[i] = (wave(s, a) * far) >> 14;
    s.at[i] = dice();
    s.pace[i] = dice() >> 22;
  }
  for (let i = 0; i < 4; i++) s.drift[i] = dice();
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, want, slow } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) {
    want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
    if (s.first) k[i] = want[i], slow[i] = want[i] * 256;
  }
  s.first = 0;
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (input && input.btnPressed && input.btnPressed[0]) s.down = 1;
  s.tick += us;
  while (s.tick >= TICK) {
    s.tick -= TICK;
    let behind = 0;
    for (let i = 0; i < 4; i++) { const d = want[i] - k[i]; behind = max(behind, abs(d)), k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]), slow[i] += (k[i] * 256 - slow[i]) >> 3; }
    const to = s.down ? 16384 : clip((behind - LAG) * 160, 0, 12000);
    s.melt += clip(to - s.melt, -260, 560);
    if (s.down && s.melt >= 16384) s.down = 0, s.turn = (s.turn + KNOCK) & 65535;
  }
  for (let i = 0; i < WAVES; i++) s.at[i] = (s.at[i] + s.pace[i] * us) | 0;
  for (let i = 0; i < 4; i++) s.drift[i] = (s.drift[i] + DRIFT[i] * us) | 0;
  s.flow = (s.flow + FLOW * us) | 0;
}
const spread = (s, angle, bend, o) => { // how far apart the ways of the first two lights are, and of the first and the third, as a part for each column and a part for each row
  const at = (bend + 256) * 2, down = pick(DOWN, at), over = pick(OVER, at), rim = (down * pick(RIM, at)) >> 4, cx = pick(CX, at), lean = pick(ANGLE, (angle + 256) * 2), { lay, drift } = s;
  const way = WAY + s.turn + ((wave(s, drift[0] >> 16) * SWAY) >> 14), next = way + APART + ((wave(s, drift[1] >> 16) * SWING) >> 14);
  const ax = (wave(s, way + 16384) * lean) >> 14, ay = (wave(s, way) * lean) >> 14, bx = (wave(s, next + 16384) * lean) >> 14, by = (wave(s, next) * lean) >> 14;
  const oa = ((wave(s, drift[2] >> 16) * STRAY) >> 10) - rim, ob = ((wave(s, drift[3] >> 16) * STRAY) >> 10) + (rim >> 1);
  for (let x = 0; x < W; x++, o += 2) { const X = 2 * x - 63, c = (over * (X - cx) * (X - cx)) >> 4; lay[o] = ax * X + c, lay[o + 1] = bx * X - (c >> 1); }
  for (let y = 0; y < H; y++, o += 2) { const Y = 2 * y - 127, c = (down * (Y - CY) * (Y - CY)) >> 4; lay[o] = ay * Y + c + oa, lay[o + 1] = by * Y - (c >> 1) + ob; }
};
const frosted = (s, third) => { // the light behind each hole, at every fourth LED, and what each two of them make together
  const { k, spotX, spotY, turnX, turnY, at, fog, sine, re, im } = s, frost = (k[1] - 256) * 2;
  const wide = pick(WIDE, frost), tall = pick(TALL, frost), rough = (pick(ROUGH, frost) * 5793) >> 8, plain = pick(PLAIN, frost), c0 = wave(s, STREAK + 16384), s0 = wave(s, STREAK);
  for (let i = 0; i < WAVES; i++) {
    const p = (spotX[i] * wide) >> 8, q = (spotY[i] * tall) >> 8;
    turnX[i] = ((p * c0 - q * s0) >> 14) * STEP, turnY[i] = ((p * s0 + q * c0) >> 14) * STEP;
  }
  for (let gy = 0, o = 0; gy < ROWS; gy++) for (let gx = 0; gx < COLS; gx++, o += SEEN) {
    for (let f = 0, i = 0; f < 3; f++) {
      let c = 0, n = 0;
      for (const e = i + 8; i < e; i++) { const a = ((at[i] + Math.imul(turnX[i], gx - 8) + Math.imul(turnY[i], gy - 16)) | 0) >>> 24; c += sine[(a + 64) & 255], n += sine[a]; }
      re[f] = ((c * rough) >> 16) + plain, im[f] = (n * rough) >> 16;
    }
    const a = re[0], b = im[0], c = re[1], d = im[1], e = (re[2] * third) >> 8, f = (im[2] * third) >> 8;
    fog[o] = (a * a + b * b + c * c + d * d + e * e + f * f) >> 12;
    fog[o + 1] = (a * c + b * d) >> 12, fog[o + 2] = (b * c - a * d) >> 12;
    fog[o + 3] = (a * e + b * f) >> 12, fog[o + 4] = (b * e - a * f) >> 12;
    fog[o + 5] = (c * e + d * f) >> 12, fog[o + 6] = (d * e - c * f) >> 12;
  }
};
export function draw(display, params) {
  const s = params.st, { k, slow, fog, lay, now, step, sine, bell, tone, ink } = s;
  const third = pick(WEAVE, k[2] * 2), still = abs(k[0] * 256 - slow[0]) + abs(k[3] * 256 - slow[3]) < 256;
  frosted(s, third);
  spread(s, k[0], k[3], 0);
  if (!still) spread(s, slow[0] >> 8, slow[3] >> 8, PAST);
  const inv = (6553600 / REACH) | 0, expo = ((EXPO * 65536) / (65536 + ((third * third) >> 1))) | 0, flow = s.flow >>> 16, clear = 256 - (s.melt >> 6), pairs = third ? 3 : 1, seen = third ? SEEN : 3;
  for (let y = 0; y < H; y++) {
    const r = 2 * (W + y), ra = lay[r], rb = lay[r + 1], qa = lay[PAST + r], qb = lay[PAST + r + 1], t = y & 3;
    for (let x = 0, i = (y >> 2) * COLS * SEEN; x < W; x++) {
      if (!(x & 3)) { // the fog is known for every fourth LED and lies straight between them
        for (let v = 0; v < seen; v++) {
          const a = fog[i + v] * (4 - t) + fog[i + COLS * SEEN + v] * t, b = fog[i + SEEN + v] * (4 - t) + fog[i + (COLS + 1) * SEEN + v] * t;
          now[v] = a * 4, step[v] = b - a;
        }
        i += SEEN;
      }
      let one = now[0] >> 4, two = one;
      const da = lay[2 * x] + ra, db = lay[2 * x + 1] + rb;
      for (let p = 0; p < pairs; p++) { // the first two, the first and the third, the second and the third
        const d = p == 0 ? da : p == 1 ? db : db - da, e = ((abs(d) >> 8) * inv) >> 16;
        if (e > 255) continue;
        let h = (bell[e] * clear) >> 8;
        if (!still) { // lines that race past the eye run together
          const ga = lay[PAST + 2 * x] + qa - da, gb = lay[PAST + 2 * x + 1] + qb - db;
          h = (h * clip((RACE - abs(p == 0 ? ga : p == 1 ? gb : gb - ga)) >> 5, 0, 256)) >> 8;
        }
        const u = p == 0 ? d + flow : p == 1 ? d - flow : d - 2 * flow, m = now[1 + 2 * p] >> 4, n = now[2 + 2 * p] >> 4, a = (u >> 8) & 255, b = ((u + (d >> 2)) >> 8) & 255;
        one += (((m * sine[(a + 64) & 255] - n * sine[a]) >> 14) * h) >> 7;
        two += (((m * sine[(b + 64) & 255] - n * sine[b]) >> 14) * h) >> 7;
      }
      const a = tone[clip((one * expo) >> 14, 0, 1023)] * 3, b = (256 + tone[clip((two * expo) >> 14, 0, 1023)]) * 3;
      display.setPixel(x, y, min(255, ink[a] + ink[b]), min(255, ink[a + 1] + ink[b + 1]), min(255, ink[a + 2] + ink[b + 2]));
      for (let v = 0; v < seen; v++) now[v] += step[v];
    }
  }
}
