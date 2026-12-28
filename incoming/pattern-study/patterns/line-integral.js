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
// @knobs Turn=-1..1, Sheets=0..4, Apart=-1..1, Tint=0..1
// Buttons: K1 tap knocks every sheet round, each its own way, and the white runs along them
//
// Knob 1: how far round the views go from the foot of the panel to the top. A few degrees is one wide sheet leaning, a whole turn is a braid
// Knob 2: how many sheets there are, from one alone to eleven
// Knob 3: how far apart they stand. Together they all close on one line, apart they swing across each other and off the sides
// Knob 4: the light. Indigo to rose, sea to moss, wine to amber, violet to coral, bone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = 11;
const LONG = [17000, 8000, 13000, 5500, 10500, 7000, 15000, 4500, 9000, 12000, 6200]; // half the length of each sheet, 256 is an LED
const OUT = [7300, 11600, 2900, 14000, 9400, 5200, 12800, 8300, 15500, 6400, 10700]; // how far out it stands
const SPIN = [410, -560, 500, -700, 620, -450, 380, 760, -520, 590, -660]; // how fast it turns by itself
const MANY = [256, 640, 1024, 1680, 2816]; // how many sheets, 256 is one
const DEEP = [460, 200, 330, 170, 260, 210, 380, 150, 240, 300, 180]; // half its thickness. The first is the heaviest and burns the most
const INK = [ // from the first glow to white, by how much stuff the light went through
  0, 0, 0, 0, 22, 66, 60, 60, 190, 250, 130, 150, 255, 246, 226,
  0, 0, 0, 0, 16, 58, 0, 104, 120, 140, 226, 150, 255, 252, 226,
  0, 0, 0, 34, 0, 34, 172, 14, 50, 255, 136, 60, 255, 248, 220,
  0, 0, 0, 12, 6, 72, 140, 18, 130, 255, 104, 84, 255, 244, 214,
  0, 0, 0, 24, 22, 26, 108, 100, 98, 212, 200, 184, 255, 251, 242,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); };
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, sin: ints(1024), tint: ints(512), knock: ints(N), at: ints(N), sum: ints(W) };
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
  if (input && input.btnPressed && input.btnPressed[0]) for (let i = 0; i < N; i++) s.knock[i] = clip(s.knock[i] + (i & 1 ? -1 : 1) * (9000 + next(s, 14000)), -30000, 30000);
  for (let i = 0; i < N; i++) { const go = (s.knock[i] * d) >> 10; s.knock[i] -= go, s.at[i] = (s.at[i] + go) & 65535; }
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let i = 0, e = 65536; i < 512; i++, e -= (e * 700) >> 16) {
    const q = Math.min(1023, (65536 - e) >> 6), j = q >> 8, g = q & 255;
    let c = 0;
    for (let z = 2; z >= 0; z--) {
      const one = (o) => (INK[l * 15 + o * 3 + z] * (256 - f) + INK[l * 15 + 15 + o * 3 + z] * f) >> 8;
      c = (c << 8) | ((one(j) * (256 - g) + one(j + 1) * g) >> 8);
    }
    s.tint[i] = c;
  }
}
export function draw(display, params) {
  const s = params.st, S = s.sum;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const h = Math.min(3, s.k[1] >> 8), many = MANY[h] + (((MANY[h + 1] - MANY[h]) * (s.k[1] - h * 256)) >> 8);
  const pitch = 95 + ((s.k[0] * (s.k[0] < 0 ? 60 : 150)) >> 8), base = turn(s, 330), far = 256 + ((s.k[2] * (s.k[2] < 0 ? 210 : 160)) >> 8), gain = 310 - (many >> 4);
  for (let y = 0; y < H; y++) {
    const up = (2 * y - 127) * pitch, view = base + up;
    S.fill(0);
    for (let k = 0; k * 256 < many; k++) {
      const long = LONG[k], in_ = Math.min(256, many - k * 256), out = (OUT[k] * far) >> 8;
      const u = 8064 + ((sine(s, view + k * 40503 + ((sine(s, turn(s, 170 + k * 23)) * 5000) >> 14)) * out) >> 14);
      const a = view + ((up * SPIN[k]) >> 11) + k * 23170 + turn(s, SPIN[k]) + s.at[k];
      const A = Math.max(140, (Math.abs(sine(s, a + 16384)) * long) >> 14), B = Math.max(110, (Math.abs(sine(s, a)) * DEEP[k]) >> 14);
      const hi = Math.max(A, B), lo = Math.min(A, B), T = (div(2 * long * DEEP[k], hi) * in_) >> 8, per = div(T << 11, lo), end = hi + lo;
      for (let x = Math.max(0, (u - end) >> 8); x < W && x * 256 < u + end; x++) {
        const d = end - Math.abs(x * 256 - u);
        if (d > 0) S[x] += d >= 2 * lo ? T : (d * per) >> 12;
      }
    }
    for (let x = 0; x < W; x++) {
      const q = s.tint[Math.min(511, (S[x] * gain) >> 13)];
      display.setPixel(x, y, q & 255, (q >> 8) & 255, q >> 16);
    }
  }
}
