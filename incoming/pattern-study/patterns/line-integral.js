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
// @knobs Turn=-1..1, Bend=0..4, Apart=-1..1, Tint=0..1
// Buttons: K1 tap knocks every sheet round, each its own way
//
// Knob 1: how far round the views go from the foot of the panel to the top. A few degrees is one wide sheet leaning, a whole turn is a braid
// Knob 2: how far the sheets are bent. Flat they fold up into white knots, bent they carry a bright rim, and at the end they close into tubes
// Knob 3: how far apart they stand. Together they all run up one line, apart they swing across each other and off the sides
// Knob 4: the light. Cobalt to ice, blue to copper, plum to coral, sea to moss, bone
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, N = 5, TURN = 1048576;
const LONG = [11800, 7600, 9800, 5600, 8600]; // half the length of each sheet, 256 is an LED
const OUT = [3300, 7400, 5200, 9600, 6400]; // how far out its middle stands
const SPIN = [52000, -250000, 104000, -310000, -196000]; // how fast it turns by itself. Three of them turn against the views, so their rims run down while the rest climb
const LEAN = [90, -120, 150, 70, -160]; // how much more or less than the views it turns from the foot to the top, out of 1024
const DEEP = [260, 60, 110, 45, 80]; // how thick it is. One is heavy and the rest are gauze
const INK = [ // from the first glow to white, by how much stuff the light went through
  0, 0, 0, 2, 16, 58, 10, 76, 172, 124, 196, 236, 255, 242, 214,
  0, 0, 0, 6, 10, 60, 20, 60, 200, 230, 110, 70, 255, 240, 214,
  0, 0, 0, 22, 4, 60, 96, 16, 120, 246, 90, 64, 255, 240, 206,
  0, 0, 0, 0, 26, 40, 0, 104, 100, 190, 206, 84, 255, 250, 225,
  0, 0, 0, 24, 22, 26, 108, 100, 98, 212, 200, 184, 255, 251, 242,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const mul = (a, b) => Math.floor((a * b) / 1048576);
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 12; // TURN is all the way round. It comes round without a seam
const sine = (s, a) => { const i = (a >> 10) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 1023)) >> 10); };
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = { acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, sin: ints(1024), arc: ints(2050), tint: ints(512), knock: ints(N), at: ints(N), sum: ints(W) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0; i <= 1024; i++) { // the angle whose cosine is i, by halving it down to one the series is quick for
    let far = i > 724, x = i * 1024, r = 0;
    if (far) { const v = (1048576 - x) / 2; for (let b = 524288; b; b >>= 1) if ((r + b) * (r + b) <= v * 1048576) r += b; x = r; }
    let t = x, a = x;
    const q = mul(x, x);
    for (let n = 1; n < 24; n += 2) t = div(mul(t, q) * n, n + 1), a += div(t, n + 2);
    a = mul(a, 166886); // to TURN for all the way round
    s.arc[1024 + i] = far ? 2 * a : 262144 - a, s.arc[1024 - i] = TURN / 2 - s.arc[1024 + i];
  }
  s.arc[2049] = 0;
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
  if (input && input.btnPressed && input.btnPressed[0]) for (let i = 0; i < N; i++) if (Math.abs(s.knock[i]) < 9000) s.knock[i] = (i & 1 ? -1 : 1) * (18000 + next(s, 15000)); // a sheet still on its way is left to it
  for (let i = 0; i < N; i++) { const go = clip((s.knock[i] * d) >> 10, -8 * d, 8 * d); s.knock[i] -= go, s.at[i] = (s.at[i] + go) & 65535; }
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
  const s = params.st, S = s.sum, A = s.arc;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const pitch = 3400 + ((s.k[0] * (s.k[0] < 0 ? 2500 : 5200)) >> 8), base = turn(s, 130000), far = 256 + ((s.k[2] * (s.k[2] < 0 ? 236 : 260)) >> 8);
  const bend = 9000 + ((s.k[1] * s.k[1]) >> 10) * 330 + s.k[1] * 170;
  for (let y = 0; y < H; y++) {
    const up = ((2 * y - 127) * pitch) >> 1, view = base + up;
    S.fill(0);
    for (let k = 0; k < N; k++) {
      const h = clip(bend + ((sine(s, turn(s, 21000 + k * 3300) + k * 300000) * (bend >> 5)) >> 10), 9000, TURN / 2); // half of what it is bent round by
      const r = div(LONG[k] * 652, h >> 8); // and so how far off it is bent round
      let n = (view + ((up * LEAN[k]) >> 10) + k * 370720 + turn(s, SPIN[k]) + s.at[k] * 16) & (TURN - 1);
      const u = 8192 + ((sine(s, view + k * 648000) * ((OUT[k] * far) >> 8)) >> 14), c = u - ((r * (sine(s, n + 262144) >> 1)) >> 13);
      if (n > TURN / 2) n = TURN - n;
      const lo = n - h, hi = n + h, wrap = TURN - hi, g = (r * DEEP[k]) >> 12;
      for (let x = 0, was = 0, old = 0; x <= W + 1; x++) { // an LED takes in what falls within one of its middle. All that lies to the right of here, less all that lies to the right of there
        const z = clip(((x * 256 - 128 - c) * 1024) / r, -1024, 1024), i = Math.floor(z), a = A[1024 + i] + Math.trunc((A[Math.min(2048, 1025 + i)] - A[1024 + i]) * (z - i));
        const F = Math.max(0, Math.min(hi, a) - Math.max(lo, -a)) + Math.max(0, a - wrap);
        if (x > 1) S[x - 2] += ((old - F) * g) >> 11;
        old = was, was = F;
      }
    }
    for (let x = 0; x < W; x++) {
      const q = s.tint[Math.min(511, S[x] >> 6)];
      display.setPixel(x, y, q & 255, (q >> 8) & 255, q >> 16);
    }
  }
}
