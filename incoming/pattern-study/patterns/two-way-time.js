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
// Buttons: K1 tap shoves the seams to one side, and every track bends after them
//
// Knob 1: how unlike the layers are. Nearly alike, the tracks run almost straight. The more unlike, the harder they kink and the more light is turned back, until it is shut in and rattles between two seams
// Knob 2: how often a flash goes in, from one great one on the panel to a close run of them
// Knob 3: how slow the light is. Quick light lies nearly flat, slow light stands up
// Knob 4: the light, one colour for what goes in and one for what is turned back. Silver and copper, gold and blue, lavender and crimson, amber and violet, black and white
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, B = 4, PAST = 224, N = (PAST + H + 2) * 2; // seams, rows of record before the top one, and half rows in all
const REST = [3000, 6500, 9800, 13200]; // where the seams stand, 256 is an LED
const WIDE = [1700, 2200, 2200, 1800]; // how far they wander
const UNLIKE = [-170, 220, -210, 230, -180]; // how much slower or quicker each layer is, 256 is all of it. They drift, so the kinks open and close
const INK = [ // what goes in, dark to light, and then what is turned back
  30, 40, 66, 124, 142, 182, 214, 222, 238, 255, 253, 248, 60, 26, 10, 204, 110, 56, 255, 190, 128, 255, 246, 230,
  60, 30, 8, 214, 136, 50, 255, 224, 160, 255, 252, 240, 0, 16, 62, 0, 70, 170, 70, 170, 230, 230, 246, 255,
  44, 40, 70, 150, 140, 206, 236, 226, 244, 255, 252, 246, 60, 0, 44, 212, 30, 92, 255, 132, 108, 255, 240, 224,
  70, 26, 0, 226, 100, 20, 255, 190, 110, 255, 250, 232, 24, 0, 70, 84, 30, 200, 176, 150, 255, 244, 242, 255,
  46, 46, 48, 142, 142, 144, 222, 221, 218, 255, 253, 248, 26, 28, 34, 98, 104, 118, 184, 190, 204, 246, 249, 255,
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
const every = (s) => { const h = Math.min(3, s.k[1] >> 8), P = [128, 92, 64, 48, 37]; return P[h] * 256 + (P[h + 1] - P[h]) * (s.k[1] - h * 256); }; // from one flash to the next, 256 is a row
const slant = (s) => 330 + ((s.k[2] * (s.k[2] < 0 ? 190 : 320)) >> 8); // rows light takes to cross an LED, 256 is one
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
  let still = 1;
  for (let i = 0; i < B; i++) if (Math.abs(s.to[i] - s.at[i]) > 200) still = 0;
  if (still && input && input.btnPressed && input.btnPressed[0]) for (let i = 0, way = s.to[0] > 0 ? -1 : 1; i < B; i++) s.to[i] = way * (700 + next(s, 1500)); // all of them one way, and back the next time
  const most = Math.max(1, div(P * d, slant(s) * 24)); // slow light and close flashes make more of a shove, so there the seams go gently
  for (let i = 0; i < B; i++) { const far = s.to[i] - s.at[i]; s.at[i] += clip(div(far * d, 520) || Math.sign(far), -most, most); }
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let m = 0; m < 2; m++) for (let i = 0, e = 65536; i < 512; i++) {
    const e = div(65536 * 76, 76 + i);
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
      const i = (t >> 16) - o, r = Math.imul((i & 255) + salt, 40503) >>> 4, a = t - (i << 16) - (r % 26000); // each comes a little early or late, some are fainter and some die away slower
      if (a < 0) continue;
      const big = 4700 + ((r >> 5) & 4095);
      v += a < rise ? div(big * a, rise) : (big * s.fall[Math.min(256, (a - rise) >> (r & 96 ? 9 : 8))]) >> 14;
    }
    out[at + n] = v;
  }
}
export function draw(display, params) {
  const s = params.st, X = s.X, go = s.go, back = s.back;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const P = every(s), all = (slant(s) * (256 + (sine(s, turn(s, 430)) >> 8))) >> 8, unlike = 150 + ((s.k[0] * (s.k[0] < 0 ? 96 : 66)) >> 8);
  const calm = Math.min(256, div(P * 5, all)); // and wander less
  X[0] = 0, X[B + 1] = W * 256;
  for (let i = 0; i < B; i++) X[i + 1] = clip(REST[i] + s.at[i] + ((sine(s, turn(s, 520 + i * 139) + i * 23170) * ((WIDE[i] * calm) >> 8)) >> 14), X[i] + 1900, (W - 8 * (B - i)) * 256);
  for (let i = 0; i <= B; i++) {
    s.slow[i] = 256 + (((UNLIKE[i] + ((sine(s, turn(s, 640 + i * 117) + i * 40503) * 60) >> 14)) * unlike) >> 8);
  }
  for (let i = 0; i < B; i++) { const r = div((s.slow[i + 1] - s.slow[i]) * 16384, s.slow[i + 1] + s.slow[i]); s.turned[i] = r, s.through[i] = root(268435456 - r * r); }
  for (let i = 0; i <= B; i++) s.slow[i] = Math.max(40, (s.slow[i] * all) >> 8), s.late[i] = Math.max(512, ((X[i + 1] - X[i]) * s.slow[i]) >> 7); // to cross the layer, 256 is half a row
  flashes(s, go, 0, s.in[0], P, 0);
  flashes(s, back, B * N, s.in[1], P + (P >> 1), 77);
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
    s.lay[x] = i, s.a[x] = Math.min((PAST - 4) << 9, ((p - X[i]) * s.slow[i]) >> 7), s.b[x] = Math.min((PAST - 4) << 9, ((X[i + 1] - p) * s.slow[i]) >> 7);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = s.lay[x] * N, t = (PAST + y) << 9, o = s.slow[s.lay[x]] >> 1, a = t - s.a[x], b = t - s.b[x];
    const get = (A, t) => { const j = i + (t >> 8); return (A[j] * (256 - (t & 255)) + A[j + 1] * (t & 255)) >> 8; };
    const u = (get(go, a - o) + get(go, a + (o >> 1))) >> 1, d = (get(back, b - o) + get(back, b + (o >> 1))) >> 1;
    const q = s.tint[Math.min(511, (u * u) >> 19)], e = s.tint[512 + Math.min(511, (d * d) >> 19)];
    display.setPixel(x, y, Math.min(255, (q & 255) + (e & 255)), Math.min(255, ((q >> 8) & 255) + ((e >> 8) & 255)), Math.min(255, (q >> 16) + (e >> 16)));
  }
}
