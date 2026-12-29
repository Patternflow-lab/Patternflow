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
// @knobs Hang=-1..1, Swing=0..6, Glass=-1..1, Slow=-1..2
// Buttons: K1 tap turns the swing round
//
// Knob 1: where the mirror hangs
// Knob 2: how often it swings
// Knob 3: glass
// Knob 4: how slow the light is
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, TURN = 1048576, PLACES = 512; // sixty steps a second, a swing of the mirror, and how many places of it are worked out
const TRIPS = 8, LOSS = 130; // how many times back the light is followed, what a trip costs it, 256 to a halving, and how long the light's own wave is, 256 to an LED
const BLUR = 1200; // how far a wave may go in a step before it is blurred, 65536 to one
const HASTE = 900, THIN = 120;
const RUN = 100; // how far the picture goes in a step, 256 to a row
const HANG = [4352, 5888, 7424, 11520, 17920], PUSH = [1500, 3400, 6200, 7400, 8600, 9800, 11000], WAVE = [18432, 13824, 10240, 9216, 8192, 7168, 6144], WIDE = [0, 0, 0, 4600, 8200, 11000, 12800], ARCH = [480, 240, 70, 0, 0], RIPPLE = [0, 0, 60, 160, 290], SLOW = [128, 184, 256, 340, 450, 600, 800];
const ROAM = 1500, BREATH = 90, ROUND = [2260, 1490], OCTAVE = 11000;
const INK = [0, 0, 0, 0, 10, 24, 0, 36, 60, 0, 104, 110, 50, 190, 150, 255, 236, 190, 255, 250, 235];
const LOW = [-256, 0, -256, -256], HIGH = [256, 1536, 256, 512], FAST = [6, 8, 6, 9];
const { abs, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { ink: new Uint8Array(768), tone: new Uint8Array(2049), two: ints(256), sine: ints(PLACES), go: ints(PLACES + 1), gain: ints(PLACES), sum: ints(PLACES), rise: ints(PLACES), high: ints(PLACES), next: ints(PLACES), raw: ints(PLACES), lamp: [0, 1, 2, 3].map(() => ints(PLACES)), phase: [0, 1, 2, 3].map(() => ints(PLACES)), edge: [0, 1, 2, 3].map(() => ints(PLACES)), pace: [0, 1, 2, 3].map(() => ints(PLACES)), sway: ints(PLACES), haste: ints(PLACES), k: ints(4), want: ints(4), first: 1, us: 0, at: 0, wave: 0, slow: ints(2), back: ints(2), past: ints(2), one: ints(2), rush: ints(2), ask: 0, down: 0, sank: 0, on: 0, flip: 256, goal: 256 };
  let x = 268435456, y = 0;
  for (let i = 0; i < PLACES; i++) { // a turn in 512 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16775953 - y * 205882) / 16777216);
    y = Math.floor((y * 16775953 + x * 205882) / 16777216), x = u;
  }
  for (let i = 0, v = 16777216; i < 256; i++) { s.two[i] = (v + 32768) >> 16; v = Math.floor((v * 16822705) / 16777216); } // 256 to 512, each the last times the 256th root of two
  for (let i = 0; i < 2049; i++) { // how bright so much light looks, 256 / 6 for each doubling, from 32 for the light that is let in
    let v = 256 + ((i * 410) >> 4), n = 0;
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
  const { k, sine, sway, haste, go, gain, lamp, phase, edge, pace, sum, rise, high, next, raw } = s;
  const hang = pick(HANG, k[0] + 256, 7), away = abs(k[0]), c = s.c = hang + ((((sine[s.slow[1] >> 11] * ROAM) >> 14) * (256 - away)) >> 8);
  const per = s.per = (hang * away + 7680 * (256 - away)) >> 7, turn = s.turn = Math.floor(134217728 / per); // LEDs of light to a swing, 256 to an LED, and how much of two swings an LED is
  const hard = pick(PUSH, k[1], 8), push = ((hard + ((sine[s.slow[0] >> 11] * min(hard >> 2, 15000 - hard)) >> 14)) * s.flip) >> 8, a = (push * 10430) >> 10; // how fast it swings at most, and how far, in turns
  const low = max(pick(WIDE, k[1], 8), (sine[((s.slow[0] >> 12) + (s.slow[1] >> 12)) & 511] * OCTAVE) >> 14), lean = (s.slow[1] >> 10) & 511; // and a second swing half as fast, that comes and goes
  for (let i = 0; i < PLACES; i++) { // where the mirror is over two swings, and how fast, 16384 for the most it may
    const j = (i * 2) & 511, h = (i + lean) & 511;
    sway[i] = ((sine[j] * (16384 - low)) >> 15) + ((sine[h] * low) >> 14), haste[i] = ((sine[(j + 128) & 511] * (16384 - low)) >> 14) + ((sine[(h + 128) & 511] * low) >> 14);
  }
  s.slope = pick(SLOW, k[3] + 256, 7), s.swing = ((a >> 6) * per) >> 13;
  const long = pick(WAVE, k[1], 8), grain = s.grain = Math.floor(16777216 / long);
  s.down = Math.floor((turn * 256) / s.slope), s.on = Math.floor((grain * 256) / s.slope); // how much of two swings a row of the panel is, and of a wave, 65536 to one
  const slip = (abs(s.down - s.sank) * 40) >> 11;
  s.sank = s.down;
  const half = turn >> 12, many = Math.floor((per * 512) / long);
  for (let m = 0; m < 2; m++) { // the room to the left of it, and the one to the right
    const width = m ? W * 256 - c : c, one = (width * turn) >> 8, f1 = m ? -a : a, p1 = m ? -push : push;
    const rush = abs(one - s.one[m]), loss = LOSS + (s.rush[m] = min(HASTE, max(rush >> 5, s.rush[m] - (s.rush[m] >> 4) - (s.rush[m] ? 1 : 0)))); // moved by hand, the mirror makes the light forget its older trips
    s.one[m] = one;
    // Where the mirror was when light that comes back now met it: x + a sway x = y, which is Kepler's equation when the sway is one swing
    for (let j = 0, i = -128, v = -128 * 2048 + ((f1 * sway[384]) >> 14); j < PLACES; j++) {
      let n = (i + 1) * 2048 + ((f1 * sway[(i + 1) & 511]) >> 14);
      while (n <= j * 2048) i++, v = n, n = (i + 1) * 2048 + ((f1 * sway[(i + 1) & 511]) >> 14);
      const f = ((j * 2048 - v) * 256 / (n - v)) | 0, u = sway[i & 511], w = haste[i & 511];
      go[j] = -((f1 * (u + (((sway[(i + 1) & 511] - u) * f) >> 8))) >> 13);
      const b = (p1 * (w + (((haste[(i + 1) & 511] - w) * f) >> 8))) >> 14, q = (b * b) >> 14;
      gain[j] = -((((b * (16384 + ((q * (5461 + ((q * (3277 + ((q * 2341) >> 14))) >> 14))) >> 14))) >> 14) * 739) >> 14);
    }
    go[PLACES] = go[0];
    let all = 0;
    for (let n = 0; n < TRIPS; n++) all += raise(s, -n * loss);
    const lift = Math.floor(272896 / all); // and is as bright as before
    s.back[m] = Math.floor((width * 2 * 256) / long) << 8;
    for (let side = 0; side < 2; side++) { // light on its way out from the still wall, and light on its way back to it, which is the first after one more meeting
      const lit = lamp[m * 2 + side], p = phase[m * 2 + side], q = edge[m * 2 + side], a = pace[m * 2 + side], shift = side ? s.back[m] - s.past[m] : 0;
      for (let j = 0; j < PLACES; j++) {
        let e = 0, l = 0, h = 0, i = 0, r = 0;
        if (!side) {
          for (let n = 0; n < TRIPS; n++) {
            i += raise(s, 2 * l - n * loss), h += e, r += raise(s, l);
            const y = (j * 2048 + e - (2 * n + 1) * one) & (TURN - 1), z = y >> 11;
            e += go[z] + (((go[z + 1] - go[z]) * (y & 2047)) >> 11), l += gain[z];
          }
          i = sum[j] = min(65535, (i * lift) >> 8), h = high[j] = h >> 3, r = rise[j] = r >> 3;
        } else {
          const y = (j * 2048 - one) & (TURN - 1), z = y >> 11;
          e = go[z] + (((go[z + 1] - go[z]) * (y & 2047)) >> 11), l = gain[z];
          const w = (j * 2048 + e - 2 * one) & (TURN - 1), b = w >> 11;
          i = (sum[b] * (raise(s, 2 * l) >> 2)) >> 6, h = e + high[b] + ((((high[(b + 1) & 511] - high[b]) >> 1) * (w & 2047)) >> 10), r = (rise[b] * raise(s, l)) >> 8;
        }
        raw[j] = min(2047, i >> 3), q[j] = fine(((long * 5) / (r + 1)) | 0), next[j] = (((h >> 4) * many) >> 8) & 65535;
      }
      let run = 0;
      for (let j = -half; j < half; j++) run += raw[j & 511];
      for (let j = 0; j < PLACES; j++) run += raw[(j + half) & 511], lit[j] = (run / (2 * half + 1)) | 0, run -= raw[(j - half) & 511]; // as wide as an LED, so a thin beam stays whole
      for (let j = 0; j < PLACES; j++) { // turned by hand the waves run faster than an eye can follow, and are drawn the more blurred the faster they are
        const v = next[j], d = abs(((v - p[j] - shift + 32768) & 65535) - 32768) + abs(((next[(j + slip) & 511] - v + 32768) & 65535) - 32768);
        const f = a[j] = min(65535, a[j] + ((d - a[j]) >> 3) + (d > a[j] ? 1 : 0));
        p[j] = v;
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
  const s = params.st, { sine, sway, tone, ink, lamp, phase, edge, c, turn, down, on, swing, grain, k } = s, place = [];
  const rough = pick(RIPPLE, k[2] + 256, 7), bent = -pick(ARCH, k[2] + 256, 7) + ((((sine[s.slow[0] >> 11] * BREATH) >> 14) * (256 - abs(k[2]))) >> 8);
  for (let x = 0; x < W; x++) { // how far across it is to the light, which is slower where the glass is thick
    place[x] = x * 256 + 128 + ((((bent * 2608) >> 8) * sine[(x * 8 + 4) & 511] + ((rough * 2608) >> 8) * sine[(x * 16 + 8) & 511]) >> 14);
  }
  for (let y = 0; y < H; y++) {
    const t = (s.at + (y - 64) * down) & (TURN - 1), i = t >> 11, q = sway[i], wall = c + ((swing * (q + (((sway[(i + 1) & 511] - q) * (t & 2047)) >> 11))) >> 14), u = s.wave + (y - 64) * on;
    for (let x = 0; x < W; x++) {
      const p = place[x], m = p < wall ? 0 : 2, d = m ? W * 256 - p : p, f = (d * turn) >> 8, g = (d * grain) >> 8;
      const a = ((t - f) >> 11) & 511, b = ((t + f) >> 11) & 511;
      const r = 16384 - abs(((u - g + phase[m][a] + 16384) & 65535) - 32768), l = 16384 - abs(((u + g + phase[m + 1][b] - s.back[m >> 1] + 16384) & 65535) - 32768);
      const v = clip(16 + ((r * edge[m][a]) >> 14), 0, 32) * lamp[m][a] + clip(16 + ((l * edge[m + 1][b]) >> 14), 0, 32) * lamp[m + 1][b];
      const near = clip(abs(p - wall) - 64, 0, 320), z = tone[(((v >> 6) * near) / 320) | 0] * 3; // the mirror itself is dark
      display.setPixel(x, y, ink[z], ink[z + 1], ink[z + 2]);
    }
  }
}
