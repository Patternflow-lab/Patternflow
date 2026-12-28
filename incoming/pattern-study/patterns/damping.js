// ===== Patternflow pattern =====
// Title:   Damping
// Family:  struckplate
// Idea:    Laser light on a rough plate breaks into bright grains. Where the plate shakes, the panel holds its shutter open and the grains run together into an even glow, and where the plate stands still they stay sharp. A blow melts the whole field from one point outward. Then the shaking dies, and the grains set again from the still places
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 759; laser speckle, and the time-average pictures of shaking plates Powell and Stetson took in 1965 (from memory)
// Round:   759
// ===============================
// @matrix 64x128
// @knobs Shake=-1..1, Pitch=0..4, Grain=-1..1, Tint=0..1
// Buttons: K1 tap strikes the plate somewhere new, and the grains melt outward from there
//
// Knob 1: how hard the plate is struck. All the way down it stands still and every grain is sharp, all the way up only hairlines of grain are left between great even glows
// Knob 2: how high the plate sounds, from one or two great patches to a close quilt of them
// Knob 3: how coarse the grain is, dust or pebbles of light
// Knob 4: the light. Indigo and amber, sky and apricot, sea green and cream, ultramarine and lilac, silver
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, T = 64, R = 15, S = 2 * R + 1, N = 7, GX = 17, GY = 33; // the grain's tile, the pupil's radius, waves in the plate, and points it is worked out at, one every 4 LEDs
const INK = [ // the light of a grain from nothing to full, at the stops below
  4, 4, 26, 24, 26, 110, 150, 80, 110, 255, 170, 100, 255, 224, 160, 255, 255, 245,
  0, 4, 18, 0, 42, 112, 44, 126, 204, 168, 194, 222, 255, 212, 166, 255, 255, 248,
  0, 6, 20, 0, 50, 80, 20, 150, 140, 140, 220, 180, 250, 236, 180, 255, 255, 248,
  0, 0, 14, 8, 10, 96, 40, 60, 236, 150, 130, 250, 255, 200, 190, 255, 252, 244,
  2, 4, 10, 22, 28, 46, 92, 108, 142, 158, 174, 204, 222, 230, 244, 255, 255, 255,
];
const STOP = [0, 60, 104, 138, 180, 256];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const sine = (s, a) => s.sin[(a >> 6) & 1023]; // 65536 is a turn
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = {
    acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, since: 0, sin: ints(1024),
    M: new Uint8Array(T * T), P: new Int8Array(T * T), Q: new Int8Array(T * T), // a tile of grain, and how it turns into another
    L: [0, 1, 2].map((l) => new Uint16Array((T * 2 * T) >> (2 * l))), row: [0, 1, 2].map((l) => ints(T >> l)), // tonight's grain, sharp, half as sharp, and silk
    tint: new Uint8Array(2304), lod: ints(512), sum: [ints(GX), ints(GX)], node: ints(GX * GY), sway: ints(GX * GY), beam: ints(GX * GY),
    now: { x: 0, y: 0, k: ints(N * 5) }, was: { x: 0, y: 0, k: ints(N * 5), old: 0 },
  };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[(512 + i) & 1023] = s.sin[(1024 - i) & 1023] = -v; }
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  grain(s);
  for (let i = 0; i < 512; i++) { // from how far a place shakes to how blurred it is, 256 is half as sharp. On one side of a still line the plate shakes hard, on the other only a little
    const w = (i - 256) * 8, m = w < 0 ? -w * 66 >> 8 : w, h = Math.min(100, m * m >> 9);
    s.lod[i] = h < 28 ? div(h * 256, 28) : 256 + div((h - 28) * 256, 72);
  }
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
function strike(s) { // the plate goes on as it was until the blow gets there, then sounds from the new place
  const { now, was } = s;
  was.x = now.x, was.y = now.y, was.old = s.since, was.k.set(now.k);
  now.x = 10 + next(s, 45), now.y = 16 + next(s, 97);
  for (let i = 0, a = next(s, 65536); i < N; i++) { // waves of about one length run every way through the place it was struck
    const j = i * 5, d = a + div(i * 32768, N) + next(s, 5000), l = 230 + next(s, 70);
    now.k[j] = (sine(s, d + 16384) * l) >> 14, now.k[j + 1] = (sine(s, d) * l) >> 14, now.k[j + 2] = next(s, 65536), now.k[j + 3] = 130 + next(s, 126), now.k[j + 4] = 60 + next(s, 90);
  }
  s.since = 0;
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
function fall(t, k) { // what is left of a wave so long after the blow. The higher it is the sooner it dies
  let e = 65536, n = div(t * k, 9000);
  while (n >= 64) e -= e >> 2, n -= 64; // about a quarter goes every so often
  return (e - ((e >> 2) * n >> 6)) >> 8;
}
function boil(s) { // the grain turns into another and back, once round in 13 seconds. A quarter of the work a frame
  const { M, P, Q, L: [A, B, C] } = s, w = Math.imul(s.ms, 5) & 65535, k = s.step & 3;
  if (k < 2) for (let y = k * T; y < k * T + T; y++) {
    const c = sine(s, w + y * 512 + 16384), d = sine(s, w + y * 512), o = (y & 63) * T;
    for (let x = 0; x < T; x++) A[y * T + x] = clip(M[o + x] + ((P[o + x] * c + Q[o + x] * d) >> 14), 0, 255) << 6;
  } else if (k < 3) halve(A, B, 32, 64);
  else {
    const D = new Uint16Array(512);
    halve(B, D, 16, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) {
      const line = (r) => { const o = (r & 31) * 16; return D[o + (x - 1 & 15)] + 2 * D[o + x] + D[o + (x + 1 & 15)]; };
      C[y * 16 + x] = (line(y - 1) + 2 * line(y) + line(y + 1)) >> 4;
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
function wave(s, of, old, j, pitch, to) { // the plate along one row of points
  to.fill(0);
  for (let i = 0; i < N * 5; i += 5) {
    const k = of.k, loud = (k[i + 3] * fall(old, k[i + 3])) >> 8, dx = k[i] * pitch * 4;
    let p = (((16384 + k[i + 2] + (Math.imul(s.ms, k[i + 4]) >> 4)) << 6) + (k[i + 1] * (j * 4 - of.y) - k[i] * of.x) * pitch) | 0; // 4194304 is a turn
    for (let x = 0; x < GX; x++) to[x] += (s.sin[(p >> 12) & 1023] * loud) >> 10, p = (p + dx) | 0;
  }
}
export function draw(display, params) {
  const s = params.st, { L, lod, node, sway, beam, tint, row, sum } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  boil(s), s.step = (s.step + 1) & 3;
  const hard = 680 + ((s.k[0] * (s.k[0] < 0 ? 480 : 1300)) >> 8), pitch = 110 + ((s.k[1] * s.k[1]) >> 12) + (s.k[1] >> 3); // turns of the plate over the panel
  const ago = s.was.old + s.since, left = fall(s.since, 170), was = fall(ago, 170);
  const bx = 32 + (sine(s, Math.imul(s.ms, 3)) * 3 >> 11), by = 64 + (sine(s, Math.imul(s.ms, 2) + 9000) * 5 >> 11);
  for (let j = 0; j < GY; j++) {
    wave(s, s.now, s.since, j, pitch, sum[0]);
    if (s.since < 920) wave(s, s.was, ago, j, pitch, sum[1]);
    for (let i = 0; i < GX; i++) {
      const X = i * 4, Y = j * 4, dx = Math.abs(X - s.now.x), dy = Math.abs(Y - s.now.y), far = Math.max(dx, dy) + (Math.min(dx, dy) * 3 >> 3);
      const here = clip(s.since - far * 5, 0, 256); // the blow runs out at 200 LEDs a second
      sway[j * GX + i] = (sum[0][i] * here + sum[1][i] * (256 - here)) >> 10, node[j * GX + i] = (left * here + was * (256 - here)) >> 8;
      const p = X - bx, q = Y - by, m = Math.max(0, 16384 - p * p * 2 - q * q) >> 6; // the laser is brightest along its middle
      beam[j * GX + i] = 40 + (m * m * 330 >> 16);
    }
  }
  const flat = Math.max(1, div(20152, pitch)); // a wave's height against its slope from one point to the next
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) { // how far off the nearest still line is, in turns of the wave there and not in height, so the lines come out one width
    const o = j * GX + i, v = sway[o], a = (sway[o + (i < GX - 1 ? 1 : 0)] - sway[o - (i ? 1 : 0)]) * (i && i < GX - 1 ? 1 : 2), b = (sway[o + (j < GY - 1 ? GX : 0)] - sway[o - (j ? GX : 0)]) * (j && j < GY - 1 ? 1 : 2);
    const c = Math.abs(a * flat >> 6), d = Math.abs(b * flat >> 6), h = Math.abs(v), t = Math.max(c, d, h);
    node[o] = div(v * (hard * node[o] >> 8), t + ((c + d + h - t) * 3 >> 3) + 16);
  }
  const zoom = 286 - ((s.k[2] * (s.k[2] < 0 ? 70 : 150)) >> 8), ox = (s.ms >> 5) & 16383, oy = (s.ms >> 4) & 32767;
  for (let y = 0; y < H; y++) {
    const j = (y >> 2) * GX, g = y & 3;
    for (let l = 0; l < 3; l++) {
      const v = (((y - 64) * zoom + oy + 128) >> l) - 128, n = T >> l, a = ((v >> 8) & (2 * n - 1)) * n, b = (((v >> 8) + 1) & (2 * n - 1)) * n, A = L[l];
      for (let x = 0; x < n; x++) row[l][x] = A[a + x] + (((A[b + x] - A[a + x]) * (v & 255)) >> 8);
    }
    for (let x = 0; x < W; x++) {
      const i = j + (x >> 2), h = x & 3, u = (x - 32) * zoom + ox;
      const mix = (of) => (of[i] * (4 - g) + of[i + GX] * g) * (4 - h) + (of[i + 1] * (4 - g) + of[i + 1 + GX] * g) * h;
      const get = (l) => { const c = ((u + 128) >> l) - 128, n = (T >> l) - 1, a = row[l][(c >> 8) & n]; return a + (((row[l][((c >> 8) + 1) & n] - a) * (c & 255)) >> 8); };
      const r = lod[(mix(node) >> 7) + 256], f = r & 255, one = get(r >> 8);
      const e = ((f ? one + (((get((r >> 8) + 1) - one) * f) >> 8) : one) * mix(beam) >> 17) * 3;
      display.setPixel(x, y, tint[e], tint[e + 1], tint[e + 2]);
    }
  }
}
