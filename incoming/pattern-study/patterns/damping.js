// ===== Patternflow pattern =====
// Title:   Damping
// Family:  struckplate
// Idea:    Laser light on a rough plate breaks into bright grain. The plate is a comb of long bent reeds, two and two held in one clamp. At the clamp a reed stands still and its grain stays sharp, and the farther out it shakes the more the grain runs together into silk. A blow goes through the comb from reed to reed, melts the grain and deals the light out anew. Then the shaking dies and the grain sets again from the held edges
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 759; laser speckle, and the time-average pictures of shaking plates Powell and Stetson took in 1965 (from memory)
// Round:   759
// ===============================
// @matrix 64x128
// @knobs Shake=-1..1, Pitch=0..4, Bend=-1..1, Tint=0..1
// Buttons: K1 tap strikes the plate somewhere new. The grain melts from there through the comb and the reeds trade their light
//
// Knob 1: how hard the plate is struck. All the way down the grain spills far out over the reeds, all the way up they are silk with a hairline of grain at the clamps
// Knob 2: how many reeds there are, from one or two to six
// Knob 3: how far the reeds are bent, from straight blades to deep swirls
// Knob 4: the light. Cobalt and coral, crimson and sky, forest and lilac, navy and ochre, silver
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, T = 64, R = 15, S = 2 * R + 1, GX = 17, GY = 33; // the grain's tile, the pupil's radius, and the points the reeds are worked out at, one every 4 LEDs
const INK = [ // the light of a grain from nothing to full, at the stops below
  0, 2, 30, 6, 20, 120, 24, 84, 220, 150, 140, 230, 255, 130, 110, 255, 240, 220,
  26, 2, 10, 110, 14, 40, 200, 60, 60, 220, 130, 130, 160, 216, 250, 250, 255, 255,
  0, 14, 20, 0, 58, 62, 130, 90, 220, 200, 150, 250, 255, 214, 190, 255, 250, 240,
  4, 6, 30, 24, 30, 96, 200, 96, 44, 240, 170, 90, 190, 226, 250, 250, 255, 255,
  2, 4, 10, 22, 28, 46, 92, 108, 142, 158, 174, 204, 222, 230, 244, 255, 255, 255,
];
const STOP = [0, 60, 104, 146, 190, 256];
const RING = [333, 205, 256, 384, 282, 205, 170, 333], TONE = [110, 470, 330, 90, 160, 560, 400, 130]; // how loud a reed rings and how much of the light it gets, eight of them in turn. Two and two share a clamp, a dim one and a bright one
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = {
    acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, since: 0, old: 0, step: 0, sin: ints(1024),
    M: new Uint8Array(T * T), P: new Int8Array(T * T), Q: new Int8Array(T * T), // a tile of grain, and how it turns into another
    L: [0, 1, 3].map((l) => new Uint16Array((T * 2 * T) >> (2 * l))), row: [0, 1, 2, 3].map(() => ints(W)), // tonight's grain, the same half as sharp, and silk
    tint: new Uint8Array(2304), lod: ints(256), reed: ints(GX * GY), sway: ints(GX * GY), dealt: ints(GX * GY), ring: ints(256), tone: ints(256), beam: ints(GX * GY),
    now: [0, 0, 0], was: [0, 0, 0], way: [0, 0, 0, 0],
  };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[(512 + i) & 1023] = s.sin[(1024 - i) & 1023] = -v; }
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  grain(s);
  for (let i = 0; i < 256; i++) s.lod[i] = i < 60 ? div(i * 256, 60) : Math.min(512, 256 + div((i - 60) * 256, 110)); // from how far a place shakes to its blur. 256 is half as sharp, 512 is silk
  for (let i = 0; i < 256; i++) { // 32 is a reed. Where two free ends meet, one runs into the other
    const a = i >> 5, b = (a + (a & 1 ? 1 : 7)) & 7, d = (i & 31) * 2 + 1, u = a & 1 ? 64 - d : d, k = 128 + (u * u * (192 - 2 * u) >> 11);
    s.ring[i] = (RING[a] * k + RING[b] * (256 - k)) >> 8, s.tone[i] = (TONE[a] * k + TONE[b] * (256 - k)) >> 8;
  }
  for (let i = 0; i < 4; i++) s.way[i] = i ? next(s, 65536) : (next(s, 2) ? 5200 : 21800) + next(s, 5800);
  s.ms = next(s, 1000000);
  strike(s), strike(s), s.since = 600;
  for (s.step = 0; s.step < 4; s.step++) boil(s);
}
function grain(s) { // every point of a round pupil sends light at a phase of its own, and the panel adds it all up. Twice over
  const F = [0, 1].map(() => [ints(T * T), ints(T * T)]);
  for (const [re, im] of F) {
    const gr = ints(S * T), gi = ints(S * T);
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
      const a = next(s, 65536);
      if ((v - R) * (v - R) + (u - R) * (u - R) > R * R + R) continue;
      for (let x = 0; x < T; x++) { const p = a + (u - R) * x * 1024; gr[v * T + x] += sine(s, p + 16384) >> 6, gi[v * T + x] += sine(s, p) >> 6; }
    }
    for (let y = 0; y < T; y++) for (let v = 0; v < S; v++) {
      const c = sine(s, (v - R) * y * 1024 + 16384), d = sine(s, (v - R) * y * 1024);
      for (let x = 0; x < T; x++) { const a = gr[v * T + x], b = gi[v * T + x]; re[y * T + x] += (a * c - b * d) >> 14, im[y * T + x] += (a * d + b * c) >> 14; }
    }
  }
  const [[a, b], [c, d]] = F;
  for (let i = 0; i < T * T; i++) { // 32 is the mean
    s.M[i] = Math.min(255, div(((a[i] * a[i]) >> 6) + ((b[i] * b[i]) >> 6) + ((c[i] * c[i]) >> 6) + ((d[i] * d[i]) >> 6), 48300));
    s.P[i] = clip(div(((a[i] * c[i]) >> 6) + ((b[i] * d[i]) >> 6), 24150), -127, 127);
    s.Q[i] = clip(div(((a[i] * d[i]) >> 6) - ((b[i] * c[i]) >> 6), 24150), -127, 127);
  }
}
function strike(s) { // the reeds go on as they were until the blow gets there. It deals the light and the loudness out anew, and a dim reed comes up bright
  for (let i = 0; i < 3; i++) s.was[i] = s.now[i];
  s.old = s.since, s.since = 0;
  s.now[0] = 6 + next(s, 53), s.now[1] = 12 + next(s, 105), s.now[2] = (s.was[2] + 64 + 128 * next(s, 2)) & 255;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.first = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.acc, 1000);
  s.acc -= d * 1000, s.ms = (s.ms + d) | 0, s.since += d;
  if (s.since > 5200 || (s.since > 920 && input && input.btnPressed && input.btnPressed[0])) strike(s);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let i = 0, e = 65536 << 8; i < 768; i++, e -= div(e, 112)) { // 64 is the mean
    const q = 256 - (e >> 16);
    let j = 0;
    while (j < 4 && q >= STOP[j + 1]) j++;
    const g = div((q - STOP[j]) * 256, STOP[j + 1] - STOP[j]);
    for (let z = 0; z < 3; z++) {
      const one = (o) => (INK[l * 18 + o * 3 + z] * (256 - f) + INK[l * 18 + 18 + o * 3 + z] * f) >> 8;
      s.tint[i * 3 + z] = (one(j) * (256 - g) + one(j + 1) * g) >> 8;
    }
  }
}
function fall(t) { // how hard the plate still shakes so long after a blow. A hum stays, or the reeds would drown in grain
  let e = 65536, n = t * 5 >> 5;
  while (n >= 64) e -= e >> 2, n -= 64; // about a quarter goes every so often
  return 72 + ((e - ((e >> 2) * n >> 6)) * 184 >> 16);
}
function boil(s) { // the grain turns into another and back, once round in 13 seconds. A quarter of the work a frame
  const { M, P, Q, L: [A, B, C] } = s, w = Math.imul(s.ms, 5) & 65535, k = s.step & 3;
  if (k < 2) for (let y = k * T; y < k * T + T; y++) {
    const c = sine(s, w + y * 512 + 16384), d = sine(s, w + y * 512), o = (y & 63) * T;
    for (let x = 0; x < T; x++) A[y * T + x] = clip(M[o + x] + ((P[o + x] * c + Q[o + x] * d) >> 14), 0, 255) << 6;
  } else if (k < 3) halve(A, B, 32, 64);
  else {
    const E = new Uint16Array(512), D = new Uint16Array(128);
    halve(B, E, 16, 32), halve(E, D, 8, 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { // smoothed once more, into silk
      const line = (r) => { const o = (r & 15) * 8; return D[o + (x - 1 & 7)] + 2 * D[o + x] + D[o + (x + 1 & 7)]; };
      C[y * 8 + x] = (line(y - 1) + 2 * line(y) + line(y + 1)) >> 4;
    }
  }
}
function halve(A, B, n, m) { // n by m, from twice that
  const p = n * 2 - 1, q = m * 2 - 1;
  for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
    const line = (r) => { const o = (r & q) * (p + 1); return A[o + (x * 2 - 1 & p)] + 3 * (A[o + x * 2] + A[o + x * 2 + 1]) + A[o + (x * 2 + 2 & p)]; };
    B[y * n + x] = (line(y * 2 - 1) + 3 * (line(y * 2) + line(y * 2 + 1)) + line(y * 2 + 2)) >> 6;
  }
}
export function draw(display, params) {
  const s = params.st, { L, lod, reed, sway, dealt, ring, tone, beam, tint, row, way, now, was } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  boil(s), s.step = (s.step + 1) & 3;
  const slow = (k, n) => (Math.imul(s.ms, k) >>> 6) + way[n];
  const hard = 2800 + (s.k[0] < 0 ? s.k[0] * 1250 >> 8 : (s.k[0] * s.k[0] >> 8) * 24), many = 560 + (s.k[1] >> 1) + (s.k[1] * s.k[1] * 3 >> 11), bend = div((116 + ((s.k[2] * (s.k[2] < 0 ? 116 : 244)) >> 8)) * many, 1200); // 256 is one reed over the panel's height
  const lean = way[0] + (sine(s, slow(33, 1)) * 36 >> 8), cx = sine(s, lean + 16384), cy = sine(s, lean), on = (Math.imul(s.ms, 283) >>> 9) & 32767;
  const left = fall(s.since), had = fall(s.old + s.since);
  const bx = 32 + (sine(s, Math.imul(s.ms, 3)) * 3 >> 11), by = 64 + (sine(s, Math.imul(s.ms, 2) + 9000) * 5 >> 11);
  const across = (X, Y) => ((X - 32) * cx + (Y - 64) * cy) >> 7, along = (X, Y) => ((Y - 64) * cx - (X - 32) * cy) >> 7;
  const comb = (u, v) => (u * many >> 10) + ((sine(s, slow(73, 2) + ((v * 53 + u * 20) >> 4)) * 7 + sine(s, slow(-113, 3) + ((v * 93 - u * 51) >> 4)) * 3) * bend >> 13) + on; // 4096 is a reed
  const per = div(1048576, many), from = [now, was].map((o) => { const v = along(o[0], o[1]); return [comb(across(o[0], o[1]), v), v]; });
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const X = i * 4, Y = j * 4, v = along(X, Y), t = reed[j * GX + i] = comb(across(X, Y), v);
    const away = (o) => Math.min(132, (Math.abs(t - o[0]) * per >> 17) + (Math.abs(v - o[1]) >> 9)); // from reed to reed it is a long way, and along one it is not
    const far = away(from[0]), ere = away(from[1]), here = clip(s.since - far * 5, 0, 256); // the blow goes through the comb at 200 LEDs a second
    sway[j * GX + i] = (div(3072000, 12000 + far * far) * left * here + div(3072000, 12000 + ere * ere) * had * (256 - here) >> 16) * hard >> 8, dealt[j * GX + i] = here;
    const p = X - bx, q = Y - by, m = Math.max(0, 16384 - p * p * 2 - q * q) >> 6; // the laser is brightest along its middle
    beam[j * GX + i] = 40 + (m * m * 330 >> 16);
  }
  for (let y = 0; y < H; y++) {
    const j = (y >> 2) * GX, g = y & 3, near = (v, n) => ((v >> 1) + (v & 1 ? 1 : -1)) & (n - 1), c = y * 32 - 112, S = L[2];
    const half = (x) => 3 * L[1][(y >> 1) * 32 + x] + L[1][near(y, 64) * 32 + x], down = (x) => { const a = S[((c >> 8) & 15) * 8 + x]; return a + (((S[(((c >> 8) + 1) & 15) * 8 + x] - a) * (c & 255)) >> 8); };
    for (let x = 0; x < W; x++) { // this row of LEDs sharp, half as sharp, and in silk
      const d = x * 32 - 112, a = down((d >> 8) & 7);
      row[0][x] = L[0][y * T + x], row[1][x] = (3 * half(x >> 1) + half(near(x, 32))) >> 4, row[2][x] = row[3][x] = a + (((down(((d >> 8) + 1) & 7) - a) * (d & 255)) >> 8);
    }
    for (let x = 0; x < W; x++) {
      const i = j + (x >> 2), h = x & 3;
      const mix = (of) => (of[i] * (4 - g) + of[i + GX] * g) * (4 - h) + (of[i + 1] * (4 - g) + of[i + 1 + GX] * g) * h;
      const t = mix(reed), n = mix(dealt), deal = (of) => { const a = of[((t >> 11) + now[2]) & 255]; return a + (((of[((t >> 11) + was[2]) & 255] - a) * (4096 - n)) >> 12); };
      const r = lod[Math.min(255, ((Math.abs((t & 131071) - 65536) >> 8) * (mix(sway) * deal(ring) >> 12)) >> 9)], a = row[r >> 8][x]; // a reed is held along one edge, and shakes more the farther from it
      const e = Math.min(767, (((a + (((row[(r >> 8) + 1][x] - a) * (r & 255)) >> 8)) * mix(beam) >> 12) * deal(tone)) >> 13) * 3;
      display.setPixel(x, y, tint[e], tint[e + 1], tint[e + 2]);
    }
  }
}
