// ===== Patternflow pattern =====
// Title:   Two-Way Time
// Family:  twowaytime
// Idea:    Layers stand side by side across the panel, and light runs through each at a speed of its own. Every column is a depth and every row a moment, with now at the foot. Flashes go in from both sides. At every seam a flash bends to the next speed, and part of it is turned back, so each one leaves a track that kinks, forks and crosses the tracks of the others
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 757; the record a seismologist or a radar takes before anybody draws the ground from it, and the layers of equal travel time Pierre Goupillaud wrote down for it in 1961 (from memory)
// Round:   757
// ===============================
// @matrix 64x128
// @knobs Seams=-1..1, Flashes=0..4, Slant=-1..1, Tint=0..1
// Buttons: K1 tap shoves the seams to new places, and every track bends after them
//
// Knob 1: how unlike the layers are. Alike, the tracks run straight through. The more unlike, the harder they kink and the more light is turned back, until it is shut in and rattles between two seams
// Knob 2: how often a flash goes in, from one alone on the panel to a dozen
// Knob 3: how slow the light is. Quick light lies nearly flat, slow light stands up
// Knob 4: the light, one colour for what goes in and one for what is turned back
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, B = 5, PAST = 224, N = (PAST + H) * 2; // seams, rows of record before the top one, and half rows in all
const REST = [2900, 5600, 8300, 11200, 13900]; // where the seams stand, 256 is an LED
const WIDE = [1500, 1200, 1400, 1300, 1500]; // how far they wander
const UNLIKE = [70, -200, 150, -250, 210, -110]; // how much slower or quicker each layer is, 256 is all of it
const INK = [ // what goes in, dark to light, and then what is turned back
  70, 30, 0, 220, 120, 16, 255, 214, 120, 255, 250, 232, 24, 0, 70, 84, 30, 200, 176, 150, 255, 244, 242, 255,
  40, 36, 60, 150, 140, 200, 236, 226, 240, 255, 252, 246, 60, 0, 20, 210, 20, 50, 255, 120, 90, 255, 240, 224,
  0, 30, 60, 20, 120, 210, 150, 220, 250, 250, 252, 255, 64, 10, 0, 214, 70, 10, 255, 176, 80, 255, 244, 214,
  50, 0, 60, 214, 24, 96, 255, 150, 96, 255, 244, 222, 0, 24, 44, 0, 104, 112, 80, 214, 176, 236, 255, 244,
  44, 44, 52, 134, 136, 148, 218, 218, 220, 255, 252, 244, 34, 28, 24, 124, 100, 82, 214, 186, 158, 255, 246, 230,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (v) => { let r = 0; for (let b = 1 << 30; b; b >>= 2) if (v >= r + b) v -= r + b, r = (r >> 1) + b; else r >>= 1; return r; };
const turn = (s, rate) => Math.imul(s.ms, rate) >>> 8; // 65536 is a turn. It comes round without a seam
const sine = (s, a) => { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); };
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = {
    acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, in: ints(2), sin: ints(1024), fall: ints(257), tint: ints(1024),
    at: ints(B), to: ints(B), go: new Int16Array((B + 1) * N), back: new Int16Array((B + 1) * N), // what leaves each seam, onward and turned back
    X: ints(B + 2), slow: ints(B + 1), late: ints(B + 1), turned: ints(B), through: ints(B), lay: ints(W), a: ints(W), b: ints(W),
  };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0, e = 16384 << 8; i <= 256; i++, e -= div(e, 46)) s.fall[i] = e >> 8;
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  s.ms = next(s, 1000000), s.in[0] = next(s, 1 << 24), s.in[1] = next(s, 1 << 24);
}
const every = (s) => { const h = Math.min(3, s.k[1] >> 8), P = [150, 92, 58, 34, 19]; return P[h] * 256 + (P[h + 1] - P[h]) * (s.k[1] - h * 256); }; // from one flash to the next, 256 is a row
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0;
  const P = every(s); // 65536 is one flash
  s.in[0] = (s.in[0] + div(d * 65536 * 4, P)) & 0xffffff, s.in[1] = (s.in[1] + div(d * 65536 * 3, P)) & 0xffffff;
  if (input && input.btnPressed && input.btnPressed[0]) for (let i = 0; i < B; i++) if (Math.abs(s.to[i] - s.at[i]) < 200) s.to[i] = s.to[i] > 0 ? -600 - next(s, 1400) : 600 + next(s, 1400); // a seam still on its way is left to it
  for (let i = 0; i < B; i++) s.at[i] += div((s.to[i] - s.at[i]) * d, 520) || Math.sign(s.to[i] - s.at[i]);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let m = 0; m < 2; m++) for (let i = 0, e = 65536; i < 512; i++, e -= (e * 640) >> 16) {
    const q = Math.min(1023, (65536 - e) >> 6), j = q >> 8, g = q & 255;
    let c = 0;
    for (let z = 2; z >= 0; z--) {
      const one = (o) => (o < 0 ? 0 : (INK[l * 24 + m * 12 + o * 3 + z] * (256 - f) + INK[l * 24 + 24 + m * 12 + o * 3 + z] * f) >> 8);
      c = (c << 8) | ((one(j - 1) * (256 - g) + one(j) * g) >> 8);
    }
    s.tint[m * 512 + i] = c;
  }
}
function flashes(s, out, at, phase, P, salt) { // what goes in from one side, at every half row of the record
  const step = div(65536 * 128, P), rise = div(65536 * 400, P);
  for (let n = 0, t = phase - (N - 1) * step; n < N; n++, t += step) {
    let v = 0;
    for (let o = 0; o < 2; o++) {
      const i = (t >> 16) - o, r = Math.imul((i & 255) + salt, 40503) >>> 4, a = t - (i << 16) - (r & 16383); // each comes a little early or late, and some are fainter
      if (a < 0) continue;
      const big = 4200 + ((r >> 5) & 4095), p = Math.min(65535, (a - rise));
      v += a < rise ? div(big * a, rise) : (big * s.fall[Math.min(256, p >> 8)]) >> 14;
    }
    out[at + n] = v;
  }
}
export function draw(display, params) {
  const s = params.st, X = s.X, go = s.go, back = s.back;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const P = every(s), unlike = s.k[0] < 0 ? 150 + ((s.k[0] * 150) >> 8) : 150 + ((s.k[0] * 52) >> 8);
  const all = s.k[2] < 0 ? 330 + ((s.k[2] * 200) >> 8) : 330 + ((s.k[2] * 420) >> 8); // rows light takes to cross an LED, 256 is one
  X[0] = 0, X[B + 1] = W * 256;
  for (let i = 0; i < B; i++) X[i + 1] = clip(REST[i] + s.at[i] + ((sine(s, turn(s, 13 + i * 3) + i * 23170) * WIDE[i]) >> 14), X[i] + 1100, (W - 5 * (B - i)) * 256);
  for (let i = 0; i <= B; i++) {
    s.slow[i] = 256 + (((UNLIKE[i] + ((sine(s, turn(s, 17 + i * 2) + i * 40503) * 50) >> 14)) * unlike) >> 8);
  }
  for (let i = 0; i < B; i++) { const r = div((s.slow[i + 1] - s.slow[i]) * 16384, s.slow[i + 1] + s.slow[i]); s.turned[i] = r, s.through[i] = root(268435456 - r * r); }
  for (let i = 0; i <= B; i++) s.slow[i] = Math.max(40, (s.slow[i] * all) >> 8), s.late[i] = Math.max(512, ((X[i + 1] - X[i]) * s.slow[i]) >> 7); // to cross the layer, 256 is half a row
  flashes(s, go, 0, s.in[0], P, 0);
  flashes(s, back, B * N, s.in[1], P + (P >> 2), 77);
  for (let n = 0; n < N; n++) for (let i = 0; i < B; i++) { // at a seam, some goes on and some is turned back
    let l = 0, r = 0;
    const a = (n << 8) - s.late[i], b = (n << 8) - s.late[i + 1];
    if (a >= 256) { const j = i * N + (a >> 8); l = (go[j - 1] * (256 - (a & 255)) + go[j] * (a & 255)) >> 8; }
    if (b >= 256) { const j = (i + 1) * N + (b >> 8); r = (back[j - 1] * (256 - (b & 255)) + back[j] * (b & 255)) >> 8; }
    go[(i + 1) * N + n] = clip((l * s.through[i] - r * s.turned[i]) >> 14, -32000, 32000);
    back[i * N + n] = clip((r * s.through[i] + l * s.turned[i]) >> 14, -32000, 32000);
  }
  for (let x = 0, i = 0; x < W; x++) {
    const p = x * 256 + 128;
    while (p >= X[i + 1]) i++;
    s.lay[x] = i, s.a[x] = ((p - X[i]) * s.slow[i]) >> 7, s.b[x] = ((X[i + 1] - p) * s.slow[i]) >> 7;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = s.lay[x] * N, t = (PAST + y) << 9, o = s.slow[s.lay[x]] >> 1, a = t - s.a[x], b = t - s.b[x];
    const get = (A, t) => { const j = i + (t >> 8); return (A[j] * (256 - (t & 255)) + A[j + 1] * (t & 255)) >> 8; };
    const u = (get(go, a - o) + get(go, a + (o >> 1))) >> 1, d = (get(back, b - o) + get(back, b + (o >> 1))) >> 1;
    const q = s.tint[Math.min(511, (u * u) >> 18)], e = s.tint[512 + Math.min(511, (d * d) >> 18)];
    display.setPixel(x, y, Math.min(255, (q & 255) + (e & 255)), Math.min(255, ((q >> 8) & 255) + ((e >> 8) & 255)), Math.min(255, (q >> 16) + (e >> 16)));
  }
}
