// ===== Patternflow pattern =====
// Title:   False Contour
// Family:  false-contour
// Idea:    sketch
// Author:  patternflow-lab
// Date:    2027-01-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 815, sheet 817
// Round:   817
// ===============================
// @matrix 64x128
// @knobs Lag=-1..1, Slices=0..2, Spill=0..1, Rows=0.06..1
// Buttons: K2 tap holds the slices back
//
// Knob 1: Lag. a
// Knob 2: Slices. b
// Knob 3: Spill. c
// Knob 4: Rows. d
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const LOW = [-1, 0, 0, 0.06], TOP = [1, 2, 1, 1]; // where the four knobs end
const GLIDE = 41;
const N = 6, BEATS = 512; // how many slices there are, and how much of the past is kept, 64 to a second
const PULL = 2621, SPRING = 5, FORCE = 1442, STIR = 131; // the swinging weight
const LEAN = 1200, WAVER = 7000, SLOW = 2900; // 65536 to a turn
const SLIDE = 1150; // how far the light goes up and down with the weight, 4096 to all of it
const PX = 26, PY = 50, LONG = 136; // the point it turns about, and how many LEDs there are from black to white
const LAG = 2800, SPLIT = [79, 85], ROLL = 45056; // 256 to a beat
const HOLD = 4096, RISE = 160, FALL = 330;
const SPILL = 6550, BRIM = 420; // how much steeper, 4096 to once, and how far past white it stays white, 1024 to all
const INK = [[0, 0, 5], [8, 16, 58], [44, 72, 130], [132, 158, 190], [224, 226, 214], [255, 253, 240]];

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(65536, 131072, 0, 0), on: 0, was: -1, part: 0, left: 0, n: 0, tap: 0, held: 0,
    x: 0, y: 65536, u: 0, v: 0, c: 0,
    hc: new Int16Array(BEATS), hs: new Int16Array(BEATS), ho: new Int16Array(BEATS), // which way the light ran and how far up it was
    t: new Uint8Array(N * 1024), ink: new Uint32Array(256), row: new Uint8Array(W), over: 4096, brim: BRIM, lag: LAG, roll: 0,
  };
  const r = Math.floor(Math.random() * 4294967296) >>> 0;
  s.c = (r & 65535) * 64, s.x = 18000 + ((r >>> 16) & 16383), s.y = 60000;
  for (let i = 0; i < 256; i++) s.ink[i] = tone(i);
  for (let i = 0; i < BEATS + ((r >>> 8) & 1023); i++) beat(s);
}

function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function root(n) {
  let r = 0;
  for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
function tone(i) {
  const j = min(4, div(i, 51)), f = i - j * 51;
  let all = 0;
  for (let z = 0; z < 3; z++) all |= (INK[j][z] + div((INK[j + 1][z] - INK[j][z]) * f, 51)) << (8 * z);
  return all;
}

function beat(s) { // a weight on a spring that swings and bounces, 64 times a second
  s.c = (s.c + 1) & 0x3fffffff;
  const X = s.x >> 4, Y = s.y >> 4, r = max(1024, root(X * X + Y * Y)), d = r - 4096 + div(4096, SPRING), f = div(d * SPRING * PULL, r); // 4096 to one
  s.u += (STIR * sine((s.c * 62) & 65535) >> 14) - ((X * f) >> 12) >> 2, s.v += PULL - ((Y * f) >> 12) >> 2;
  const U = s.u >> 4, V = s.v >> 4;
  const e = ((U * U + V * V) >> 13) + ((((d * d) >> 13) * SPRING * PULL) >> 12) - ((Y * PULL) >> 12) + div(PULL * (2 * SPRING - 1), 2 * SPRING), lack = clip(FORCE - e, -4096, 4096);
  s.u = clip(s.u + div(s.u * lack, 1 << 20), -131072, 131072), s.v = clip(s.v + div(s.v * lack, 1 << 20), -131072, 131072);
  s.x += s.u >> 6, s.y += s.v >> 6;
  const a = LEAN + ((WAVER * sine((s.c * SLOW) >> 8 & 65535)) >> 14), cl = sine((a + 16384) & 65535), sl = sine(a & 65535), cx = div(X * 16384, r), cy = div(Y * 16384, r);
  const i = ++s.n & (BEATS - 1);
  s.hc[i] = (cx * cl + cy * sl) >> 14, s.hs[i] = (cy * cl - cx * sl) >> 14, s.ho[i] = ((r - 4096) * SLIDE) >> 12;
}

function cut(s, slices) { // the light in every slice, for a thousand steps from black to white
  const soft = max(1, div(s.over * 14400, 4096 * LONG)), all = new Int32Array(N); // one LED, 16 to a step
  let sum = 0;
  for (let b = 0; b < N; b++) sum += all[b] = clip(slices - b * 256, 0, 256) * (32 >> b);
  for (let b = 0, had = 0, to = 0; b < N; b++) {
    had += all[b];
    const light = div(had * 255, sum) - to, half = 8192 >> b;
    to += light;
    for (let i = 0; i < 1024; i++) {
      const p = i * 16 + 8, q = p & (half * 2 - 1);
      let d = q - half;
      if (q < half >> 1 && (!s.brim || p > half)) d = -q; // it went out just below
      if (q > half + (half >> 1) && (!s.brim || p < 16384 - half)) d = half * 2 - q; // and is out again just above
      s.t[b * 1024 + i] = (light * clip(128 + div(d * 256, soft), 0, 256) + 128) >> 8;
    }
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const w = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), to = i === 0 ? w + 65536 : i === 3 ? div(max(0, w - 3932) * 512, 481) : w, d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  if (input && input.btnPressed && input.btnPressed[1]) s.tap = RISE;
  s.held = s.tap > 0 ? min(4096, s.held + div(4096 * t, RISE)) : s.held - div(s.held * t + (s.held ? FALL : 0), t + FALL), s.tap = max(0, s.tap - t);
  const k0 = (s.k[0] - 65536) >> 4, spill = s.k[2] >> 4;
  s.lag = (k0 < 0 ? (LAG * (4096 + k0)) >> 12 : LAG + ((((LAG * k0) >> 12) * (SPLIT[0] + ((SPLIT[1] * k0) >> 12))) >> 6)) + ((HOLD * s.held) >> 12);
  s.roll = ((s.k[3] >> 4) * (ROLL >> 4)) >> 8;
  const less = max(0, 4096 - spill * 4);
  s.over = 4096 + ((SPILL * spill) >> 12), s.brim = (((less * less) >> 12) * BRIM) >> 12;
  const mark = s.over * 4 + (s.brim ? 1 : 0) + s.k[1] * 32768;
  if (mark !== s.was) s.was = mark, cut(s, 256 + ((s.k[1] * 5) >> 9));
  s.left += us * 64;
  const n = s.left + 0;
  while (s.left >= 1000000) s.left -= 1000000, beat(s);
  s.on = 1;
}

export function draw(display, params) { // every slice where the light was when its turn came
  const s = params.st, { hc, hs, ho, t, ink, row, over, brim } = s, now = (s.n << 8) + div(s.left, 3907) - 256, by = div(div(262144, LONG) * (over >> 2), 1024);
  for (let y = 0; y < H; y++) {
    row.fill(0);
    for (let b = 0; b < N; b++) {
      const z = now - b * s.lag - ((s.roll * y) >> 7), i = (z >> 8) & (BEATS - 1), j = (i + 1) & (BEATS - 1), g = z & 255;
      const c = hc[i] + (((hc[j] - hc[i]) * g) >> 8), e = hs[i] + (((hs[j] - hs[i]) * g) >> 8), o = ho[i] + (((ho[j] - ho[i]) * g) >> 8);
      const step = (c * by) >> 12, at = b * 1024;
      let f = 524288 + ((o * over) >> 4) + ((e * by) >> 12) * (y - PY) - step * PX;
      for (let x = 0; x < W; x++, f += step) {
        let q = f >> 10;
        if (q < 0) q = q + brim >= 0 ? 0 : (q + brim) & 1023;
        else if (q > 1023) q = q - brim <= 1023 ? 1023 : (q - brim) & 1023;
        row[x] += t[at + q];
      }
    }
    for (let x = 0; x < W; x++) { const v = ink[row[x]]; display.setPixel(x, y, v & 255, (v >> 8) & 255, v >> 16); }
  }
}
