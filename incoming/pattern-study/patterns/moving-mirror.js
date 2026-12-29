// ===== Patternflow pattern =====
// Title:   Moving Mirror
// Family:  movingmirror
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 774, sheet 776
// Round:   776
// ===============================
// @matrix 64x128
// @knobs Hang=-1..1, Beat=0..6, Glass=-1..1, Slow=-1..2
// Buttons: K1 tap turns the swing round
//
// Knob 1: where the mirror hangs
// Knob 2: how often it swings
// Knob 3: glass
// Knob 4: how slow the light is
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, TURN = 1048576, PLACES = 512; // sixty steps a second, a swing of the mirror, and how many places of it are worked out
const TRIPS = 8, LOSS = 82, WAVE = 5120; // how many times back the light is followed, what a trip costs it, 256 to a halving, and how long the light's own wave is, 256 to an LED
const BLUR = 700; // how far a wave may go in a step before it is blurred, 65536 to one
const HASTE = 900, THIN = 72;
const RUN = 60; // how far the picture goes in a step, 256 to a row
const HANG = [3328, 5632, 8064, 11264, 14848], BEAT = [92, 158, 256, 371, 500, 645, 800], SLOW = [128, 180, 256, 256, 420, 680, 1024], BENT = 225;
const PUSH = [9000, 7600, 5900, 5600, 5400, 5200, 5000], SWELL = 1900, ROUND = [2260, 1490]; // how hard the mirror swings, 16384 for as fast as the light, how much that comes and goes, and how long that takes
const INK = [0, 0, 0, 0, 14, 20, 0, 46, 50, 0, 128, 84, 116, 230, 110, 246, 255, 200, 255, 255, 250];
const LOW = [-256, 0, -256, -256], HIGH = [256, 1536, 256, 512], FAST = [6, 8, 6, 9];
const { imul, abs, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { ink: new Uint8Array(768), tone: new Uint8Array(4097), two: ints(256), sine: ints(PLACES), go: ints(PLACES + 1), gain: ints(PLACES), sum: ints(PLACES), rise: ints(PLACES), lamp: [0, 1, 2, 3].map(() => ints(PLACES)), phase: [0, 1, 2, 3].map(() => ints(PLACES)), edge: [0, 1, 2, 3].map(() => ints(PLACES)), was: [0, 1, 2, 3].map(() => ints(PLACES)), pace: [0, 1, 2, 3].map(() => ints(PLACES)), k: ints(4), want: ints(4), first: 1, us: 0, at: 0, wave: 0, slow: ints(2), back: ints(2), past: ints(2), one: ints(2), rush: ints(2), ask: 0, down: 0, sank: 0, on: 0, flip: 256, goal: 256 };
  let x = 268435456, y = 0;
  for (let i = 0; i < PLACES; i++) { // a turn in 512 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16775953 - y * 205882) / 16777216);
    y = Math.floor((y * 16775953 + x * 205882) / 16777216), x = u;
  }
  for (let i = 0, v = 16777216; i < 256; i++) { s.two[i] = (v + 32768) >> 16; v = Math.floor((v * 16822705) / 16777216); } // 256 to 512, each the last times the 256th root of two
  for (let i = 0; i < 4097; i++) { // how bright so much light looks, 256 / 6 for each doubling, from 32 for the light that is let in
    let v = 256 + ((i * 410) >> 5) / 1 | 0, n = 0;
    while (v >= 512) v >>= 1, n++;
    let j = 0; while (j < 255 && s.two[j + 1] <= v) j++;
    s.tone[i] = min(255, (((n * 256 + j) * 170) >> 10));
  }
  for (let i = 0; i < 256; i++) { const v = i * 6, j = min(5, v >> 8), g = v - (j << 8); for (let z = 0; z < 3; z++) s.ink[i * 3 + z] = (INK[j * 3 + z] * (256 - g) + INK[j * 3 + 3 + z] * g) >> 8; }
  s.at = Math.floor(Math.random() * 4294967296) >>> 12, s.wave = Math.floor(Math.random() * 4294967296) >>> 16, s.slow[0] = Math.floor(Math.random() * 4294967296) >>> 12, s.slow[1] = Math.floor(Math.random() * 4294967296) >>> 12;
}
const raise = (s, x) => { x = clip(x, -2048, 1535); const v = s.two[x & 255], n = x >> 8; return n < 0 ? v >> -n : v << n; }; // two to the power of x, 256 for one either way
const fine = (v) => (v < THIN ? ((v * v) / THIN) | 0 : min(16384, v)); // a wave closer than the LEDs are is let go
function lay(s) {
  const { k, two, sine, go, gain, lamp, phase, edge, was, pace, sum, rise } = s;
  const c = s.c = pick(HANG, k[0] + 256, 7) + ((sine[s.slow[1] >> 11] * 330) >> 14);
  const per = s.per = Math.floor((2 * c * 256) / pick(BEAT, k[1], 8)), turn = s.turn = Math.floor(268435456 / per); // LEDs of light to a swing, 256 to an LED, and how much of a swing an LED is
  const push = ((pick(PUSH, k[1], 8) + ((sine[s.slow[0] >> 11] * SWELL) >> 14)) * s.flip) >> 8, a = (push * 10430) >> 10; // how fast it swings at most, and how far, in turns
  s.slope = pick(SLOW, k[3] + 256, 7), s.swing = ((a >> 6) * per) >> 14;
  s.down = Math.floor((turn * 256) / s.slope), s.on = Math.floor((Math.floor(16777216 / WAVE) * 256) / s.slope); // how much of a swing a row of the panel is, and of a wave, 65536 to one
  // Where the mirror was when light that comes back now met it: x + a sin x = y, which is Kepler's equation
  for (let j = 0, i = -64, v = -64 * 2048 + ((a * sine[448]) >> 14); j < PLACES; j++) {
    let n = (i + 1) * 2048 + ((a * sine[(i + 1) & 511]) >> 14);
    while (n <= j * 2048) i++, v = n, n = (i + 1) * 2048 + ((a * sine[(i + 1) & 511]) >> 14);
    const f = ((j * 2048 - v) * 256 / (n - v)) | 0, u = sine[i & 511], w = sine[(i + 128) & 511];
    go[j] = -((a * (u + (((sine[(i + 1) & 511] - u) * f) >> 8))) >> 13);
    const b = (push * (w + (((sine[(i + 129) & 511] - w) * f) >> 8))) >> 14, q = (b * b) >> 14;
    gain[j] = -((((b * (16384 + ((q * (5461 + ((q * (3277 + ((q * 2341) >> 14))) >> 14))) >> 14))) >> 14) * 739) >> 14);
  }
  go[PLACES] = go[0];
  const slip = (abs(s.down - s.sank) * 40) >> 11;
  s.sank = s.down;
  const many = Math.floor((per * 256) / WAVE);
  for (let m = 0; m < 2; m++) { // the room to the left of it, and the one to the right
    const width = m ? W * 256 - c : c, half = m ? TURN / 2 : 0, one = (width * turn) >> 8, off = half - one;
    const rush = abs(one - s.one[m]), loss = LOSS + (s.rush[m] = min(HASTE, max(rush >> 5, s.rush[m] - (s.rush[m] >> 4) - (s.rush[m] ? 1 : 0)))); // moved by hand, the mirror makes the light forget its older trips
    s.one[m] = one;
    let all = 0;
    for (let n = 0; n < TRIPS; n++) all += raise(s, -n * loss);
    const lift = Math.floor(272896 / all); // and is as bright as before
    s.back[m] = Math.floor((width * 2 * 256) / WAVE) << 8;
    const lr = lamp[m * 2], ll = lamp[m * 2 + 1], pr = phase[m * 2], pl = phase[m * 2 + 1], er = edge[m * 2], el = edge[m * 2 + 1];
    for (let j = 0; j < PLACES; j++) {
      let e = 0, l = 0, h = 0, i = 0, r = 0;
      for (let n = 0; n < TRIPS; n++) {
        i += raise(s, 2 * l - n * loss), h += e, r += raise(s, l);
        const y = (j * 2048 + e - 2 * n * one + off) & (TURN - 1), z = y >> 11;
        e += go[z] + (((go[z + 1] - go[z]) * (y & 2047)) >> 11), l += gain[z];
      }
      i = (min(i, 524287) * lift) >> 8, sum[j] = i, pr[j] = h >> 3, rise[j] = r >> 3, lr[j] = min(2047, i >> 3), er[j] = fine((53248 / (rise[j] + 1)) | 0);
    }
    for (let j = 0; j < PLACES; j++) {
      const y = (j * 2048 + off) & (TURN - 1), z = y >> 11, e = go[z] + (((go[z + 1] - go[z]) * (y & 2047)) >> 11), l = gain[z];
      const p = (j * 2048 + e - 2 * one) & (TURN - 1), b = p >> 11, d = (b + 1) & 511;
      pl[j] = e + pr[b] + (((pr[d] - pr[b]) * (p & 2047)) >> 11);
      ll[j] = min(2047, imul(min(sum[b], 65535), raise(s, 2 * l) >> 2) >> 9), el[j] = fine((53248 / (((rise[b] * raise(s, l)) >> 8) + 1)) | 0);
    }
    for (let side = 0; side < 2; side++) { // turned by hand the waves run faster than the eye can follow, and are drawn as blurred as they are fast
      const p = phase[m * 2 + side], o = was[m * 2 + side], q = edge[m * 2 + side], a = pace[m * 2 + side], shift = side ? s.back[m] - s.past[m] : 0;
      for (let j = 0; j < PLACES; j++) p[j] = (((p[j] >> 4) * many) >> 8) & 65535;
      for (let j = 0; j < PLACES; j++) {
        const v = p[j], d = abs(((v - o[j] - shift + 32768) & 65535) - 32768) + abs(((p[(j + slip) & 511] - v + 32768) & 65535) - 32768);
        o[j] = v;
        const f = a[j] += ((d - a[j]) >> 3) + (d > a[j] ? 1 : 0);
        if (f > BLUR) { const z = ((BLUR * 256) / f) | 0; q[j] = (min(q[j], 40) * z * z) >> 16; }
      }
    }
    s.past[m] = s.back[m];
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 8) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  if (s.ask && s.flip === s.goal) s.ask = 0, s.goal = -s.goal;
  if (s.flip !== s.goal) s.flip += s.flip < s.goal ? 8 : -8;
  for (let i = 0; i < 2; i++) s.slow[i] = (s.slow[i] + (ROUND[i] >> 2)) & (TURN - 1);
  lay(s);
  s.at = (s.at + ((s.down * RUN) >> 8)) & (TURN - 1), s.wave = (s.wave + ((s.on * RUN) >> 8)) & 65535;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (s.first) s.first = 0, lay(s), s.rush.fill(0), s.pace.forEach((a) => a.fill(0)), lay(s), lay(s);
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, { sine, tone, ink, lamp, phase, edge, c, turn, down, on, swing, k } = s, place = [];
  const wave = Math.floor(16777216 / WAVE), bent = (k[2] * BENT) >> 8;
  for (let x = 0; x < W; x++) { // how far across it is to the light, which is slower where the glass is thick
    const d = x * 256 + 128 + ((((bent * 2608) >> 8) * sine[(x * 8 + 4) & 511]) >> 14);
    place[x] = d;
  }
  for (let y = 0; y < H; y++) {
    const t = (s.at + (y - 64) * down) & (TURN - 1), i = t >> 11, q = sine[i], wall = c + ((swing * (q + (((sine[(i + 1) & 511] - q) * (t & 2047)) >> 11))) >> 14), u = s.wave + (y - 64) * on;
    for (let x = 0; x < W; x++) {
      const p = place[x], m = p < wall ? 0 : 2, d = m ? W * 256 - p : p, f = (d * turn) >> 8, g = (d * wave) >> 8;
      if (abs(p - wall) < 150) { display.setPixel(x, y, 0, 0, 0); continue; }
      const a = ((t - f) >> 11) & 511, b = ((t + f) >> 11) & 511;
      const r = 16384 - abs(((u - g + phase[m][a] + 16384) & 65535) - 32768), l = 16384 - abs(((u + g + phase[m + 1][b] - s.back[m >> 1] + 16384) & 65535) - 32768);
      const v = clip(16 + ((r * edge[m][a]) >> 14), 0, 32) * lamp[m][a] + clip(16 + ((l * edge[m + 1][b]) >> 14), 0, 32) * lamp[m + 1][b];
      const z = tone[min(4096, v >> 5)] * 3;
      display.setPixel(x, y, ink[z], ink[z + 1], ink[z + 2]);
    }
  }
}
