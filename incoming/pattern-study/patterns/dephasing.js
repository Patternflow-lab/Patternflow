// ===== Patternflow pattern =====
// Title:   Dephasing
// Family:  dephasing
// Idea:    One fold of light after another sweeps the panel, and every LED follows it. Then the LEDs stop agreeing on when: each piece of the panel keeps its own delay, the delays open up, and the folds come apart into squares and dots until the pieces fall back into step
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 753; phases that spread and come back together, as spins do in an echo (E. Hahn, 1950, from memory), with the delays dealt out by the R2 sequence (M. Roberts, 2018, from memory) so no two neighbours are ever close
// Round:   753
// ===============================
// @matrix 64x128
// @knobs Drift=-1..1, Folds=0..4, Cut=-1..1, Light=0..1
// Buttons: K1 tap brings every piece back into step at once, and they drift apart again in another weave
//
// Knob 1: how far the pieces are out of step, from all as one to no two alike
// Knob 2: how many folds there are, from one that fills the panel to seven or eight
// Knob 3: how the panel is cut up, from upright strips through squares to level strips
// Knob 4: the light. Mint and rose, ice and lime, red and white, copper and plum, and white alone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128;
const LIGHT = [ // two folds, one after the other. Each is the colour of its tail, three on the way up and the crest
  0, 10, 30, 0, 56, 90, 0, 140, 124, 120, 226, 176, 246, 255, 240, 24, 0, 40, 96, 0, 84, 206, 10, 90, 255, 120, 130, 255, 242, 234,
  0, 4, 50, 0, 30, 160, 0, 110, 240, 100, 210, 255, 244, 254, 255, 0, 8, 30, 0, 50, 84, 0, 140, 100, 170, 230, 30, 255, 255, 214,
  30, 0, 4, 110, 0, 10, 220, 0, 10, 255, 60, 40, 255, 226, 214, 12, 12, 18, 60, 60, 72, 140, 140, 150, 220, 220, 220, 255, 255, 250,
  26, 4, 0, 100, 20, 0, 206, 70, 10, 255, 160, 90, 255, 244, 224, 14, 0, 40, 60, 0, 130, 130, 40, 220, 206, 150, 255, 250, 244, 255,
  8, 8, 14, 44, 44, 56, 120, 120, 132, 210, 210, 214, 255, 255, 250, 8, 8, 14, 44, 44, 56, 120, 120, 132, 210, 210, 214, 255, 255, 250,
];
const SIZE = [1, 2, 1, 2, 3], ACROSS = [49472, 49472, 40503, 16064, 49472], DOWN = [37345, 37345, 25033, 37345, 37345], SLIP = [256, 230, 256, 230, 176], KIND = [1, 0, 3, 2, 4, 0, 3, 2]; // five weaves: how many LEDs a piece is across, how much later the next one over and the next one down are, how much of that they keep, since a big piece far out of step hides the fold, and which weave comes after which
const WIDE = [1, 1, 1, 1, 3, 8, 99], TALL = [99, 8, 3, 1, 1, 1, 1]; // the seven ways to cut
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const ease = (v) => (v * v * (768 - 2 * v)) >> 16;
export function setup(params) {
  const s = params.st = { acc: 0, ms: 6800, k: ints(4), first: 1, sin: ints(1024), far: ints(256), gx: ints(5 * W), gy: ints(5 * H), tint: ints(1024), cut: -1, lit: -1, kind: 0, hush: 9999, from: 256 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i < 256; i++) s.far[i] = ease(clip((i < 128 ? i - 40 : 215 - i) * 4, 0, 256)); // out of step for the middle of its time, and in step at both ends
}
const still = (s) => (s.hush < 400 ? s.from - ((s.from * ease(div(s.hush * 256, 400))) >> 8) : s.hush < 1000 ? 0 : ease(clip(div((s.hush - 1000) * 256, 3000), 0, 256))); // how much of the delay a tap leaves them, out of 256
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0;
  const was = s.hush;
  if (input && input.btnPressed && input.btnPressed[0] && s.hush > 900) s.from = still(s), s.hush = 0;
  else s.hush = Math.min(9999, s.hush + d);
  if (was < 500 && s.hush >= 500) s.kind = (s.kind + 1) & 7; // nobody sees it: they are all in step
}
function cut(s, c) { // which piece each LED is in, and how late that piece is
  for (let k = 0; k < 5; k++) {
    for (let x = 0; x < W; x++) s.gx[k * W + x] = (div(x, SIZE[k] * WIDE[c]) * ACROSS[k]) & 65535;
    for (let y = 0; y < H; y++) s.gy[k * H + y] = (div(y, SIZE[k] * TALL[c]) * DOWN[k]) & 65535;
  }
}
function light(s) { // a crest that comes up fast and a tail that takes its time
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let i = 0; i < 1024; i++) {
    const n = i >> 9, a = 511 - (i & 511), up = a < 56 ? ease(div(a * 256, 56)) : 256 - div((a - 56) * 256, 455), v = a < 56 ? up : (up * up) >> 8, q = clip(v * 5, 0, 1279), j = q >> 8, g = q & 255;
    let c = 0;
    for (let z = 2; z >= 0; z--) {
      const one = (o) => (o < 0 ? 0 : (LIGHT[l * 30 + n * 15 + o * 3 + z] * (256 - f) + LIGHT[l * 30 + 30 + n * 15 + o * 3 + z] * f) >> 8);
      c = (c << 8) | ((one(j - 1) * (256 - g) + one(j) * g) >> 8);
    }
    s.tint[i] = c;
  }
}
export function draw(display, params) {
  const s = params.st, S = s.sin, c = clip((s.k[2] * 3 + 896) >> 8, 0, 6);
  if (c !== s.cut) s.cut = c, cut(s, c);
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const a = turn(s, 801), b = turn(s, 641), e = turn(s, 760), go = turn(s, 7550), on = turn(s, 1602);
  const many = ((s.k[1] < 512 ? 80 + ((s.k[1] * 88) >> 8) : 256 + (((s.k[1] - 512) * 200) >> 8)) * (256 + ((S[((turn(s, 440) + 20000) >> 6) & 1023] * 84) >> 14))) >> 8, // they spread and crowd by a third, every forty seconds
    most = 170 + ((s.k[0] * (s.k[0] < 0 ? 170 : 86)) >> 8), more = Math.max(0, s.k[0]);
  const hush = still(s);
  const lean = 10200 + ((S[(turn(s, 330) >> 6) & 1023] * 110) >> 8), ax = (S[((lean + 16384) >> 6) & 1023] * 1475) >> 14, ay = (S[(lean >> 6) & 1023] * 1475) >> 14; // which way the folds go, swinging slowly
  for (let y = 0; y < H; y++) {
    const v = y - 64;
    for (let x = 0; x < W; x++) {
      const u = x - 32;
      const f = u * ax + v * ay + ((S[((u * 489 + v * 359 + a) >> 6) & 1023] * 164 + S[((v * 603 - u * 391 - b) >> 6) & 1023] * 134) >> 8);
      const q = u * 260 - v * 400 + ((S[((u * 424 + v * 163 + e) >> 6) & 1023] * 147) >> 8) + on, k = KIND[((q >> 16) + s.kind) & 7];
      const far = (((((s.far[(q >> 8) & 255] * most) >> 8) + more) * hush >> 8) * (SLIP[k] + (((256 - SLIP[k]) * more) >> 8))) >> 8, g = (s.gx[k * W + x] + s.gy[k * H + y]) & 65535;
      const w = ((f * many) >> 8) - go, t = s.tint[((w + ((far * g) >> 8)) >> 7 & 511) | (w >> 7 & 512)]; // how bright is the piece's own time, and which colour is everybody's
      display.setPixel(x, y, t & 255, (t >> 8) & 255, t >> 16);
    }
  }
}
