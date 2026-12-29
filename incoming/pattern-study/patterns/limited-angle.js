// ===== Patternflow pattern =====
// Title:   Limited Angle
// Family:  limitedangle
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 778, sheet 780
// Round:   780
// ===============================
// @matrix 64x128
// @knobs Span=-1..2, Ways=1..4, Lap=0..3, Grain=-1..1
// Buttons: K1 tap
//
const W = 64, H = 128, N = W * H, TICK = 16667;
const HALF = 168, SAMP = 2 * HALF, PAD = 40, ALL = SAMP + 2 * PAD, ONE = 1 << 23, TOP = 6000; // what is measured, two samples to an LED and 84 LEDs to either side of the middle, some more at both ends, one direction from the next, and the most there can be of it
const SLAB = [[96, 5, 96], [70, 3, 130], [44, 12, 60], [15, 15, -120]]; // how long, how wide and how dense, of 64
const TURN = [347, -426, 282, 177], WANDER = [125, 157, 190, 223], CLIMB = [98, 122, 147, 171], ACROSS = 22, UP = 34, SCAN = 59, AXIS = 46; // how fast each turns and goes about, how far, how fast the directions turn and how fast the strips do, 4294967296 to a turn and for a millionth of a second
const SPAN = [0, 30000, 56000, 90000], WAYS = [1200, 4096, 7500, 13000], LAP = [256, 500, 760, 1024], MOST = 22;
const ROUND = [39, 36, 9], FULL = [0, 256, 1240], LESS = [-250, 110, 1230]; // K4
const INK = [0, 0, 0, 18, 20, 30, 96, 100, 112, 232, 230, 224, 255, 255, 250];
const LOW = [-256, 256, 0, -256], HIGH = [512, 1024, 768, 256], FAST = [8, 8, 10, 6];
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at) => { const i = min(stops.length - 2, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }; // 16384 for one
const dice = (s) => (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0) >>> 16;
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), ink: new Uint8Array(1536), lit: new Int16Array(N), dose: ints(ALL + 3), sum: ints(ALL + 1), seen: new Int16Array(SAMP), k: ints(4), want: ints(4), turn: ints(4), wander: ints(4), climb: ints(4), scan: 0, axis: 0, whip: 0, tick: 0, first: 1, seed: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { // a turn in 256 steps, by turning the last step on
    s.sine[i] = (y + 8192) >> 14;
    const u = Math.floor((x * 16772163 - y * 411733) / 16777216);
    y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  for (let v = 0, left = 65536; v < 512; v++) { // light tends to a most and never gets there
    const at = min(1023, ((65536 - left) * 1060) >> 16), j = at >> 8, f = at & 255;
    for (let z = 0; z < 3; z++) s.ink[v * 3 + z] = (INK[j * 3 + z] * (256 - f) + INK[j * 3 + 3 + z] * f) >> 8;
    left -= (left * 430) >> 16;
  }
  s.seed = Math.floor(Math.random() * 4294967296) >>> 0;
  for (let b = 0; b < 4; b++) s.turn[b] = dice(s) << 16, s.wander[b] = dice(s) << 16, s.climb[b] = dice(s) << 16;
  s.scan = dice(s) << 16, s.axis = dice(s) << 16;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, want } = s, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) k[i] = want[i]; }
  s.first = 0;
  const us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (input && input.btnPressed && input.btnPressed[0]) s.whip = min(65536, s.whip + 32768);
  s.tick += us;
  while (s.tick >= TICK) {
    s.tick -= TICK;
    for (let i = 0; i < 4; i++) { const d = want[i] - k[i]; k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
    if (s.whip) { const d = min(240, (s.whip >> 5) + 1); s.whip = max(0, s.whip - d); s.axis = (s.axis + d * 32768) | 0; for (let b = 0; b < 4; b++) s.turn[b] = (s.turn[b] + (TURN[b] < 0 ? -d : d) * 65536) | 0; }
  }
  for (let b = 0; b < 4; b++) s.turn[b] = (s.turn[b] + TURN[b] * us) | 0, s.wander[b] = (s.wander[b] + WANDER[b] * us) | 0, s.climb[b] = (s.climb[b] + CLIMB[b] * us) | 0;
  s.scan = (s.scan + SCAN * us) | 0, s.axis = (s.axis + AXIS * us) | 0;
}
// What there is of the slabs along every line that runs in one direction, and the same with less of what lies round about
function measure(s, c, n, th, grain, each) {
  const { dose, sum, seen } = s;
  dose.fill(0);
  let rise = 0, v = 0, all = 0;
  const edge = (at, by) => { // from here on it rises by so much more for every sample
    if (at < 0) { v += ((by >> 3) * -at) >> 4, rise += by; return; }
    const j = at >> 7, late = (by * (at & 127)) >> 7;
    if (j < ALL) dose[j + 1] += by - late, dose[j + 2] += late;
  };
  for (let b = 0; b < 4; b++) {
    const [long, wide, dense] = SLAB[b], a = (s.turn[b] >> 16) - th;
    const x = ACROSS * wave(s, s.wander[b] >> 16) >> 6, y = UP * wave(s, s.climb[b] >> 16) >> 6;
    const mid = ((x * c + y * n) >> 14) + (HALF + PAD) * 128, A = (long * abs(wave(s, a + 16384))) >> 7, B = (wide * abs(wave(s, a))) >> 7, o1 = max(A, B, 320), o2 = max(192, min(A, B));
    const by = ((clip(((long * wide * dense * 128) / o1) | 0, -TOP, TOP) * 1024) / o2) | 0;
    edge(mid - o1 - o2, by), edge(mid - o1 + o2, -by), edge(mid + o1 - o2, -by), edge(mid + o1 + o2, by);
  }
  for (let j = 0; j < ALL; j++) rise += dose[j], v += rise, dose[j] = v >> 4, all += v >> 4, sum[j + 1] = all;
  // round about is wide to begin with and a few samples in the end, and less of it is left in on the way there
  const u = grain + 256, near = pick(ROUND, u), full = pick(FULL, u), less = pick(LESS, u), part = (32768 / (2 * near + 1)) | 0;
  for (let j = 0, p = PAD; j < SAMP; j++, p++) seen[j] = clip((dose[p] * full - (((sum[p + near + 1] - sum[p - near]) >> 3) * part >> 12) * less) >> 8, -TOP, TOP) * each >> 7;
}
export function draw(display, params) {
  const s = params.st, { k, lit, seen, ink } = s, axis = s.axis >> 16, scan = s.scan >> 16, cb = wave(s, axis + 16384), sb = wave(s, axis);
  const LEN = (W * abs(cb) + H * abs(sb)) >> 14, span = pick(SPAN, k[0] + 256), step = max(pick(WAYS, k[1] - 256), (span / MOST) | 0), lap = pick(LAP, k[2]), grain = min(256, k[3] + (k[2] >> 3));
  const nv = ((span * 512) / step) | 0, ex = ((nv * cb) / LEN) | 0, ey = ((nv * sb) / LEN) | 0, reach = lap * 32768, soft = max(65536, (nv * 16384 / LEN) | 0, max(0, 256 - (k[1] - 256) * 2) * 65536), out = reach + (soft >> 1), each = (32768 / lap) | 0, far = (nv >> 10) + (lap >> 8) + 2;
  lit.fill(0);
  const full = out - soft, slope = (268435456 / soft) | 0; // so near its own strip a direction is heard in full, and from there on less and less
  for (let v = -far; v <= far; v++) {
    const mid = ((-63 * ex) >> 1) + ((-127 * ey) >> 1) - v * ONE, side = abs(ex) * 63 + abs(ey) * 127;
    if (abs(v) * ONE - (side >> 1) >= out) continue; // it is nowhere on the panel
    const th = scan + v * step, c = wave(s, th + 16384), n = wave(s, th);
    measure(s, c, n, th, grain, each);
    for (let y = 0; y < H; y++) {
      const D = mid + y * ey, e = abs(ex) > 255 ? abs(ex) : 0, a = e ? (ex > 0 ? -D : D) : abs(D), row = y * W, u0 = ((-63 * c + (2 * y - 127) * n) >> 1) + HALF * 8192 + 4096; // the strip has its middle at a / e
      const upto = (z) => (z < 0 ? 0 : e ? min(W, ((z / e) | 0) + 1) : W); // how many LEDs of the row lie so far along
      const fade = (x, to, w, by) => { for (let u = u0 + x * c; x < to; x++, u += c, w += by) lit[row + x] += ((((w >> 12) * slope) >> 8) * seen[u >> 13]) >> 8; };
      const x0 = upto(a - out), f0 = upto(a - full), f1 = upto(a + full), x1 = upto(a + out);
      fade(x0, f0, out - a + e * x0, e);
      for (let x = f0, u = u0 + f0 * c; x < f1; x++, u += c) lit[row + x] += seen[u >> 13];
      fade(f1, x1, out + a - e * f1, -e);
    }
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) { const i = clip(lit[p] >> 4, 0, 511) * 3; display.setPixel(x, y, ink[i], ink[i + 1], ink[i + 2]); }
}
