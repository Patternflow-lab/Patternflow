// ===== Patternflow pattern =====
// Title:   Circle of Least Confusion
// Family:  astigmatic
// Idea:    x
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 770, sheet 772
// Round:   772
// ===============================
// @matrix 64x128
// @knobs Split=-1..2, Relief=0..6, Bend=-1..2, Stretch=0..1
// Buttons: K1 tap brings every lamp to a point
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, NX = 33, NY = 65, STEP = 16667;
const APART = [0, 200, 400, 620], DEEP = [560, 600, 760, 900]; // K1's
const FINE = [40, 150, 256, 420, 640, 860, 1100]; // K2's, how close the swells lie, 256 for what it opens with
const TURN = 30, NEAR = 19200; // K3's
const WIDE = [14, 11, 8, 6, 5], TALL = [5, 6, 8, 11, 15]; // K4's, LEDs from one lamp to the next
const SOFT = 40, DIM = 420, CLEAR = 130;
const WARM = [0, 0, 0, 26, 40, 0, 120, 190, 0, 220, 255, 70, 252, 255, 226], COLD = [0, 0, 0, 36, 0, 84, 92, 20, 236, 160, 120, 255, 240, 236, 255];
const LOW = [-256, 0, -256, 0], HIGH = [512, 1536, 512, 256], FAST = [6, 12, 6, 2];
const { imul, abs, min, max, floor, sqrt } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (stops, at, bits) => { const i = min(stops.length - 2, at >> bits); return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); };
const root = (n) => floor(sqrt(n));
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { sine: ints(256), comb: new Uint16Array(128 * 65), ink: new Uint8Array(33 * 256 * 3), k: ints(4), want: ints(4), pu: ints(NX * NY), pv: ints(NX * NY), side: ints(NX * NY), soft: ints(NX * NY), z: ints(NX * NY), look: ints(512 * 4), way: ints(3), first: 1, us: 0, tie: 0, ask: 0, hold: 0 };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) {
    s.sine[i] = (y + 8192) >> 14;
    const u = floor((x * 16772163 - y * 411733) / 16777216);
    y = floor((y * 16772163 + x * 411733) / 16777216), x = u;
  }
  const bell = ints(1025); // one lamp's light across, 65536 in its middle, 256 steps to its width
  let g = 65536, q = 0.9999847413, r = q;
  for (let i = 0; i < 1025; i++) { bell[i] = floor(g + 0.5); g *= r; r *= q * q; }
  for (let w = 0; w < 128; w++) for (let p = 0; p < 65; p++) { // a row of lamps, each so wide of the way to the next
    const wide = max(3, w) * 2; // 256 for the whole way
    let sum = 0;
    for (let k = -3; k < 4; k++) { const d = floor((abs(p * 2 + k * 256) * 256) / wide); if (d < 1025) sum += bell[d]; }
    const c = floor((sum * 2311) / (wide * 4096)); // how much brighter than the mean, 256 for the mean
    const a = root(c * 256), b = root(a * 256);
    s.comb[w * 65 + p] = (a * b) >> 8;
  }
  for (let m = 0; m < 33; m++) for (let i = 0; i < 256; i++) {
    const v = i * 4, j = min(3, v >> 8), f = v - (j << 8), most = j < 3 ? 256 : 252;
    for (let z = 0; z < 3; z++) {
      const a = WARM[j * 3 + z] * (most - f) + WARM[j * 3 + 3 + z] * f, b = COLD[j * 3 + z] * (most - f) + COLD[j * 3 + 3 + z] * f;
      s.ink[(m * 256 + i) * 3 + z] = floor((a * m + b * (32 - m)) / (most * 32));
    }
  }
  for (let i = 0; i < 3; i++) s.way[i] = floor(Math.random() * 4294967296) >>> 16;
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 8) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
  s.way[0] = (s.way[0] + 150) & 65535, s.way[1] = (s.way[1] + 89) & 65535, s.way[2] = (s.way[2] - 61) & 65535;
  if (s.ask && !s.hold) s.ask = 0, s.hold = 110;
  if (s.hold) s.hold--;
  s.tie = clip(s.tie + (s.hold > 40 ? 10 : -6), 0, 256);
}
// Where the lamps stand
function lay(s) {
  const { k, pu, pv, side, soft } = s, bend = k[2] + 256, turn = bend * TURN, cs = wave(s, turn + 16384), sn = wave(s, turn);
  const D = bend > 64 ? floor((NEAR * 64) / bend) : NEAR, part = min(64, bend), iu = floor(16777216 / pick(WIDE.map((v) => v * 256), k[3], 6)), iv = floor(16777216 / pick(TALL.map((v) => v * 256), k[3], 6));
  for (let j = 0, n = 0; j < NY; j++) for (let i = 0; i < NX; i++, n++) {
    const x = i * 2 - 32, y = j * 2 - 64, X = (x * cs + y * sn) >> 8, Y = (y * cs - x * sn) >> 8, A = X + D, R = max(8, root(A * A + Y * Y));
    let u, v;
    if (A >= 0) u = max(1, root((R + A) * 2 * D)), v = floor((abs(Y) * 2 * D) / u);
    else v = max(1, root((R - A) * 2 * D)), u = floor((abs(Y) * 2 * D) / v);
    if (Y < 0) v = -v;
    u -= 2 * D;
    if (part < 64) u = X + (((u - X) * part) >> 6), v = Y + (((v - Y) * part) >> 6);
    pu[n] = (u * iu) >> 6, pv[n] = (v * iv) >> 6, side[n] = A;
    soft[n] = min(1023, part < 64 ? 256 : root(floor((D * 65536) / R)));
  }
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  s.first = 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.ask = 1;
  s.us += clip(floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) s.us -= STEP, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, comb, ink, pu, pv, side, soft, z, look, way } = s;
  lay(s);
  const near = 256 - s.tie, apart = (pick(APART, k[0] + 256, 8) * near) >> 8, deep = (pick(DEEP, k[0] + 256, 8) * near) >> 8, fine = pick(FINE, k[1], 8);
  for (let j = 0, n = 0; j < NY; j++) for (let i = 0; i < NX; i++, n++) {
    const x = i * 2 - 32, y = j * 2 - 64;
    const a = wave(s, ((imul(x * 424 + y * 326, fine)) >> 8) + way[0]), b = wave(s, ((imul(y * 241 - x * 551, fine)) >> 8) + way[1]), c = wave(s, ((imul(x * 170 - y * 554, fine)) >> 8) + way[2]);
    z[n] = ((a * 10 + b * 7 + c * 5) >> 4) * deep >> 14;
  }
  for (let i = 0; i < 512; i++) { // for a lamp so far out of focus: how wide it is across and along, how bright, and which light
    const f = (i - 256) * 8, off = max(0, abs(abs(f) - apart) - CLEAR), bright = floor((DIM * DIM * 256) / (DIM * DIM + off * off));
    look[i * 4] = min(127, abs(f + apart) >> 3), look[i * 4 + 1] = min(127, abs(f - apart) >> 3), look[i * 4 + 2] = bright, look[i * 4 + 3] = clip(16 + floor((f * 16) / (apart + 120)), 0, 32) << 8;
  }
  const su = floor(635 * 256 / pick(WIDE.map((v) => v * 256), k[3], 6)), sv = floor(635 * 256 / pick(TALL.map((v) => v * 256), k[3], 6)); // 0.62 of an LED, 1024 to a pitch
  for (let j = 0; j < 64; j++) for (let i = 0; i < 32; i++) {
    const n = j * NX + i, back = side[n] < 0, a = pu[n], b = pu[n + 1], c = pu[n + NX], d = pu[n + NX + 1];
    let e = pv[n], f = pv[n + 1], g = pv[n + NX], h = pv[n + NX + 1];
    if (back) e = abs(e), f = abs(f), g = abs(g), h = abs(h);
    const o = z[n], p = z[n + 1], q = z[n + NX], r = z[n + NX + 1], wu = min(127, (su * soft[n]) >> 11), wv = min(127, (sv * soft[n]) >> 11);
    for (let t = 0; t < 4; t++) {
      const U = t === 0 ? a : t === 1 ? (a + b) >> 1 : t === 2 ? (a + c) >> 1 : (a + b + c + d) >> 2, V = t === 0 ? e : t === 1 ? (e + f) >> 1 : t === 2 ? (e + g) >> 1 : (e + f + g + h) >> 2, Z = t === 0 ? o : t === 1 ? (o + p) >> 1 : t === 2 ? (o + q) >> 1 : (o + p + q + r) >> 2;
      const l = clip((Z >> 3) + 256, 0, 511) * 4, pa = U & 65535, pb = V & 65535;
      const m = comb[max(wu, look[l]) * 65 + ((pa > 32768 ? 65536 - pa : pa) >> 9)], w = comb[max(wv, look[l + 1]) * 65 + ((pb > 32768 ? 65536 - pb : pb) >> 9)];
      const level = min(255, ((((m * w) >> 8) * look[l + 2]) >> 8) * 70 >> 8), at = (look[l + 3] + level) * 3;
      display.setPixel(i * 2 + (t & 1), j * 2 + (t >> 1), ink[at], ink[at + 1], ink[at + 2]);
    }
  }
}
