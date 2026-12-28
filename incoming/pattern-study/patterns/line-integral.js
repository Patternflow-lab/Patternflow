// ===== Patternflow pattern =====
// Title:   Line Integral
// Family:  lineintegral
// Idea:    A few thin sheets stand out of sight, and light is sent through them from one side after another, all the way round. Every row of the panel is one of those views, and every LED is the sum of all the stuff its ray went through. A sheet met broadside is a wide faint veil. Met edge-on, the whole of it falls on two or three LEDs and they burn white
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 757; the projections Johann Radon wrote down in 1917 and a scanner measures before it makes a picture (from memory), for thin sheets that turn while they are measured
// Round:   757
// ===============================
// @matrix 64x128
// @knobs Turn=-1..1, Thick=0..4, Apart=-1..1, Tint=0..1
// Buttons: K1 tap knocks every sheet round, each its own way, and the white runs along them
//
// Knob 1: how far round the views go from the foot of the panel to the top. A few degrees is one tall sheet leaning, a turn and a half is a braid
// Knob 2: how thick the sheets are. As leaves they burn to a point edge-on, as square bars they hardly change
// Knob 3: how far apart they stand. Together they open and shut round one line, apart they swing across each other
// Knob 4: the light. Ember and ultramarine, rose and jade, violet and amber, teal and coral, bone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = 5;
const LONG = [15000, 6300, 9800, 4100, 11900]; // half the length of each sheet, 256 is an LED
const OUT = [5300, 8600, 7900, 11300, 3100]; // how far out it stands
const THICK = [70, 120, 230, 620, 1500]; // half its thickness
const INK = [ // two lights, each from the first glow to white. Sheets 1 and 4 take the first
  0, 0, 0, 0, 36, 30, 0, 150, 110, 120, 240, 180, 246, 255, 246, 0, 0, 0, 10, 8, 60, 34, 40, 190, 110, 140, 255, 240, 244, 255,
  0, 0, 0, 0, 40, 28, 0, 150, 104, 130, 236, 176, 248, 255, 246, 0, 0, 0, 46, 4, 34, 176, 28, 92, 255, 130, 150, 255, 242, 240,
  0, 0, 0, 60, 22, 0, 220, 96, 10, 255, 190, 96, 255, 250, 236, 0, 0, 0, 26, 4, 60, 92, 26, 170, 190, 120, 246, 250, 240, 255,
  0, 0, 0, 60, 14, 0, 214, 70, 6, 255, 170, 70, 255, 248, 228, 0, 0, 0, 34, 16, 2, 140, 72, 8, 246, 176, 64, 255, 250, 228,
  0, 0, 0, 30, 28, 28, 126, 114, 104, 220, 206, 188, 255, 250, 240, 0, 0, 0, 24, 26, 32, 100, 106, 118, 196, 204, 214, 250, 252, 255,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); };
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, sin: ints(1024), glow: ints(512), ink: [ints(512), ints(512)], knock: ints(N), at: ints(N), sum: [ints(W), ints(W)] };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  s.ms = next(s, 1000000);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0;
  if (input && input.btnPressed && input.btnPressed[0]) for (let i = 0; i < N; i++) s.knock[i] = clip(s.knock[i] + (i & 1 ? -1 : 1) * (9000 + next(s, 14000)), -40000, 40000);
  for (let i = 0; i < N; i++) { const go = (s.knock[i] * d) >> 10; s.knock[i] -= go, s.at[i] = (s.at[i] + go) & 65535; }
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let i = 0, e = 65536; i < 512; i++, e -= (e * 900) >> 16) {
    const q = Math.min(1023, (65536 - e) >> 6), j = q >> 8, g = q & 255;
    for (let m = 0; m < 2; m++) {
      let c = 0;
      for (let z = 2; z >= 0; z--) {
        const one = (o) => (INK[l * 30 + m * 15 + o * 3 + z] * (256 - f) + INK[l * 30 + 30 + m * 15 + o * 3 + z] * f) >> 8;
        c = (c << 8) | ((one(j) * (256 - g) + one(j + 1) * g) >> 8);
      }
      s.ink[m][i] = c;
    }
  }
}
export function draw(display, params) {
  const s = params.st;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const h = Math.min(3, s.k[1] >> 8), thick = THICK[h] + (((THICK[h + 1] - THICK[h]) * (s.k[1] - h * 256)) >> 8);
  const pitch = 128 + (s.k[0] < 0 ? (s.k[0] * 72) >> 8 : (s.k[0] * 250) >> 8), base = turn(s, 330), far = 256 + ((s.k[2] * 240) >> 8), gain = div(256 * 240, thick + 70);
  for (let y = 0; y < H; y++) {
    const view = base + (2 * y - 127) * pitch;
    s.sum[0].fill(0), s.sum[1].fill(0);
    for (let k = 0; k < N; k++) {
      const long = LONG[k], out = (OUT[k] * far) >> 8;
      const u = 8064 + ((sine(s, view + k * 40503 + ((sine(s, turn(s, 170 + k * 23)) * 5000) >> 14)) * out) >> 14);
      const a = view + k * 9362 + turn(s, 420 + k * 70) * (k & 1 ? 1 : -1) + s.at[k];
      const A = Math.max(140, (Math.abs(sine(s, a + 16384)) * long) >> 14), B = Math.max(110, (Math.abs(sine(s, a)) * thick) >> 14);
      const hi = Math.max(A, B), lo = Math.min(A, B), T = div(2 * long * thick, hi), per = div(T << 11, lo), end = hi + lo, S = s.sum[k % 3 === 1 ? 0 : 1];
      for (let x = Math.max(0, (u - end) >> 8); x < W && x * 256 < u + end; x++) {
        const d = end - Math.abs(x * 256 - u);
        if (d > 0) S[x] += d >= 2 * lo ? T : (d * per) >> 12;
      }
    }
    for (let x = 0; x < W; x++) {
      const p = s.ink[0][Math.min(511, (s.sum[0][x] * gain) >> 13)], q = s.ink[1][Math.min(511, (s.sum[1][x] * gain) >> 13)];
      display.setPixel(x, y, Math.min(255, (p & 255) + (q & 255)), Math.min(255, ((p >> 8) & 255) + ((q >> 8) & 255)), Math.min(255, (p >> 16) + (q >> 16)));
    }
  }
}
