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
const sine = (s, a) => { const i = (a >> 8) & 255, v = s.sin[i]; return v + (((s.sin[(i + 1) & 255] - v) * (a & 255)) >> 8); }; // 65536 is a turn
const root = (v) => { let r = 0; for (let b = 1 << 30; b; b >>= 2) if (v >= r + b) v -= r + b, r = (r >> 1) + b; else r >>= 1; return r; };
const next = (s, n) => { s.seed ^= s.seed << 13, s.seed ^= s.seed >>> 17, s.seed ^= s.seed << 5; return (s.seed >>> 8) % n; };
export function setup(params) {
  const s = params.st = {
    acc: 0, ms: 0, k: ints(4), first: 1, lit: -1, seed: 1, since: 0, sin: ints(256),
    M: new Uint8Array(T * T), P: new Int8Array(T * T), Q: new Int8Array(T * T), // a tile of grain, and how it turns into another
    L: [0, 1, 2, 3, 4].map((l) => new Uint16Array((T * 2 * T) >> (2 * l))), // tonight's grain, sharp, then each half as sharp
    tint: new Uint8Array(1536), lod: ints(257), node: ints(GX * GY), sway: ints(GX * GY), beam: ints(GX * GY),
    now: { x: 0, y: 0, k: ints(N * 5) }, was: { x: 0, y: 0, k: ints(N * 5), old: 0 },
  };
  for (let i = 0; i <= 64; i++) { const x = i << 8, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[128 - i] = v, s.sin[(128 + i) & 255] = s.sin[(256 - i) & 255] = -v; }
  s.seed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  grain(s);
  for (let i = 0; i <= 256; i++) { // from how far a place shakes, 32 is an LED, to how blurred it is, 256 is half as sharp
    const at = [0, 28, 62, 127, 257], j = i < 28 ? 0 : i < 62 ? 1 : i < 127 ? 2 : 3;
    s.lod[i] = Math.min(670, j * 256 + div((i - at[j]) * 256, at[j + 1] - at[j]));
  }
  s.ms = next(s, 1000000);
  strike(s), strike(s), s.since = 600;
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
  if (s.since > 5200 || (s.since > 700 && input && input.btnPressed && input.btnPressed[0])) strike(s);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (let i = 0, e = 65536 << 8; i < 512; i++, e -= div(e, 112)) { // 64 is the mean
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
export function draw(display, params) {
  const s = params.st, { M, P, Q, L, lod, node, sway, beam, tint } = s;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const w = Math.imul(s.ms, 5) & 65535; // the grain boils, once round in 13 seconds
  for (let y = 0; y < H; y++) {
    const c = sine(s, w + y * 512 + 16384), d = sine(s, w + y * 512), o = (y & 63) * T;
    for (let x = 0; x < T; x++) { const v = M[o + x] + ((P[o + x] * c + Q[o + x] * d) >> 14); L[0][y * T + x] = v < 0 ? 0 : v << 6; }
  }
  for (let l = 1; l < 5; l++) { // each half as sharp as the one before
    const A = L[l - 1], B = L[l], n = T >> l, m = H >> l, p = n * 2 - 1, q = m * 2 - 1;
    for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
      const u = [x * 2 - 1 & p, x * 2, x * 2 + 1, x * 2 + 2 & p];
      const line = (r) => { const o = (r & q) * (p + 1); return A[o + u[0]] + 3 * (A[o + u[1]] + A[o + u[2]]) + A[o + u[3]]; };
      B[y * n + x] = (line(y * 2 - 1) + 3 * (line(y * 2) + line(y * 2 + 1)) + line(y * 2 + 2)) >> 6;
    }
  }
  const hard = 680 + ((s.k[0] * (s.k[0] < 0 ? 480 : 1300)) >> 8), pitch = 46 + ((s.k[1] * s.k[1]) >> 12) + (s.k[1] >> 2); // turns of the plate over the panel
  const wave = (of, t, X, Y) => {
    let v = 0;
    for (let i = 0; i < N * 5; i += 5) v += (sine(s, 16384 + of.k[i + 2] + (Math.imul(s.ms, of.k[i + 4]) >> 4) + ((of.k[i] * (X - of.x) + of.k[i + 1] * (Y - of.y)) * pitch >> 6)) * ((of.k[i + 3] * fall(t, of.k[i + 3])) >> 8)) >> 10;
    return v;
  };
  const bx = 32 + (sine(s, Math.imul(s.ms, 3)) * 3 >> 11), by = 64 + (sine(s, Math.imul(s.ms, 2) + 9000) * 5 >> 11);
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const X = i * 4, Y = j * 4, dx = X - s.now.x, dy = Y - s.now.y, far = Math.max(Math.abs(dx), Math.abs(dy)) + (Math.min(Math.abs(dx), Math.abs(dy)) * 3 >> 3);
    const here = clip(s.since - far * 5, 0, 256); // the blow runs out at 200 LEDs a second
    let v = 0, e = 0;
    if (here) { const t = Math.max(0, s.since - far * 5); v += wave(s.now, t, X, Y) * here >> 8, e += fall(t, 170) * here >> 8; }
    if (here < 256) { const t = s.was.old + s.since; v += wave(s.was, t, X, Y) * (256 - here) >> 8, e += fall(t, 170) * (256 - here) >> 8; }
    sway[j * GX + i] = v >> 2, node[j * GX + i] = e;
    const p = X - bx, q = Y - by, m = Math.max(0, 16384 - p * p * 2 - q * q) >> 6; // the laser is brightest along its middle
    beam[j * GX + i] = 40 + (m * m * 330 >> 16);
  }
  const flat = Math.max(1, div(20152, pitch)); // a wave's height against its slope from one point to the next
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) { // how far off the nearest still line is, in turns of the wave there and not in height, so the lines come out one width
    const o = j * GX + i, v = sway[o], a = (sway[o + (i < GX - 1 ? 1 : 0)] - sway[o - (i ? 1 : 0)]) * (i && i < GX - 1 ? 1 : 2), b = (sway[o + (j < GY - 1 ? GX : 0)] - sway[o - (j ? GX : 0)]) * (j && j < GY - 1 ? 1 : 2);
    const c = a * flat >> 6, d = b * flat >> 6;
    node[o] = div(v * (hard * node[o] >> 8), root(v * v + c * c + d * d) + 16);
  }
  const zoom = 286 - ((s.k[2] * (s.k[2] < 0 ? 70 : 150)) >> 8), ox = (s.ms >> 5) & 16383, oy = (s.ms >> 4) & 32767;
  for (let y = 0; y < H; y++) {
    const j = (y >> 2) * GX, g = y & 3, v = (y - 64) * zoom + oy;
    for (let x = 0; x < W; x++) {
      const i = x >> 2, h = x & 3, a = node[j + i] * (4 - g) + node[j + i + GX] * g, b = node[j + i + 1] * (4 - g) + node[j + i + 1 + GX] * g;
      const w = (a * (4 - h) + b * h) >> 4, m = Math.min(1023, w < 0 ? -w * 66 >> 8 : w); // on one side of a still line the plate shakes hard, on the other only a little
      const r = lod[Math.min(256, Math.imul(m, m) >> 9)], l = r >> 8, f = r & 255, u = (x - 32) * zoom + ox;
      const get = (l) => {
        const A = L[l], n = T >> l, uu = ((u + 128) >> l) - 128, vv = ((v + 128) >> l) - 128, x0 = (uu >> 8) & (n - 1), x1 = (x0 + 1) & (n - 1), y0 = ((vv >> 8) & (2 * n - 1)) * n, y1 = (((vv >> 8) + 1) & (2 * n - 1)) * n, p = uu & 255, q = vv & 255;
        return ((A[y0 + x0] * (256 - p) + A[y0 + x1] * p >> 8) * (256 - q) + (A[y1 + x0] * (256 - p) + A[y1 + x1] * p >> 8) * q) >> 8;
      };
      const z = (beam[j + i] * (4 - g) + beam[j + i + GX] * g) * (4 - h) + (beam[j + i + 1] * (4 - g) + beam[j + i + 1 + GX] * g) * h;
      const e = Math.min(511, ((get(l) * (256 - f) + get(l + 1) * f) >> 8) * z >> 17) * 3;
      display.setPixel(x, y, tint[e], tint[e + 1], tint[e + 2]);
    }
  }
}
