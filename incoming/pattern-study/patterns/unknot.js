// ===== Patternflow pattern =====
// Title:   Unknot
// Family:  light
// Idea:    One closed loop, thick on one side and thin on the other, hangs in the dark and slowly winds round itself. A pale lamp from the upper left finds the near side of it, a low red one the far side, and each strand throws its shadow on the strand behind. However it winds, it never ties.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 690; a twisted closed curve drawn as a run of overlapping spheres into a depth buffer, shaded once an LED across its own axis, with a second depth buffer from the lamp for the shadows
// Round:   690
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Bend=0..4, Weight=-1..1, Lamp=-1..1
//
// Knob 1: Twist. How far the loop is wound round itself: an open ring at -1, two strands plaited close at 1.
// Knob 2: Bend. How much the middle of it wanders: upright at 0, thrown from side to side at 4.
// Knob 3: Weight. Where its thickness goes: one even strand at -1, a heavy side and a hair at 1.
// Knob 4: Lamp. Walks the pale lamp round it: from below at -1, from the far right at 1.
// Buttons: K1 tap unwinds it and winds it the other way, on a soft spring, and it stays so until the next.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // microseconds, 60 ticks a second
const M = 128; // spheres along the loop
const FAR = -32768;
// each colour from its dimmest to its brightest: the pale lamp's, and the red one's
const PALE = [0x000000, 0x04221e, 0x145e50, 0x56ac8c, 0xc4eac4, 0xfffce6];
const RED = [0x000000, 0x2e1404, 0x8a4412, 0xe8903c, 0xffd490];
// how far the clocks go in a tick, 2^32 to a turn
const PACE = [1935000, 1140000, -1843000, 1290000, -2087000, 1410000, 2281000, 1033000, -1672000, 1571000, 2417000, 903000, 1467000, 480000];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int16Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), s = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = s, SIN[i + 512] = -s;
}
// the sine of an angle in 65536ths of a turn
const sin16 = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos16 = (a) => sin16(a + 16384);
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
const SQ = new Uint8Array(4096); // the root of sixteen times this
for (let i = 0; i < 4096; i++) SQ[i] = root(i * 16);
const ease = (v) => (v <= 0 ? 0 : v >= 256 ? 256 : (v * v * (768 - 2 * v)) >> 16);
// a colour from a row of them, 256 to the whole way
function pot(P, v) {
  const n = P.length - 1, k = Math.min(n - 1, (v * n) >> 8), t = clip(v * n - k * 256, 0, 256);
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) c = c * 256 + ((((P[k] >> s) & 255) * (256 - t) + ((P[k + 1] >> s) & 255) * t) >> 8);
  return c;
}
const INK = new Uint32Array(256), GLOW = new Uint32Array(256);
for (let i = 0; i < 256; i++) INK[i] = pot(PALE, i), GLOW[i] = pot(RED, i);
// by which way a place faces, 256 straight at the lamp: how much of the pale light it takes, and of the red
const KEY = new Uint8Array(513), FILL = new Uint8Array(513);
for (let i = 0; i <= 512; i++) {
  const l = i - 256, a = Math.max(0, ((l + 26) * 256 / 282) | 0), b = Math.max(0, l - 200) * 256 / 56 | 0;
  KEY[i] = Math.min(255, ((a * (120 + ((a * 124) >> 8))) >> 8) + ((b * b * 12) >> 16));
  const f = Math.max(0, l + 20) * 256 / 276 | 0;
  FILL[i] = (f * (60 + ((f * 170) >> 8))) >> 8;
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const newState = () => ({
  ph: new Uint32Array(14), acc: 0, want: [0, 512, 0, 15], is: [0, 512, 0, 15], hand: 1, wind: 4096, spin: 0,
  Z: new Int16Array(N), I: new Uint8Array(N), lo: new Int16Array(H), hi: new Int16Array(H),
  X: new Int32Array(M), Y: new Int32Array(M), D: new Int32Array(M), R: new Int32Array(M), A: new Int32Array(M * 6), B: new Int32Array(M * 6), T: new Int32Array(M * 3), U: new Int32Array(M * 5), E: new Int32Array(M), G: new Int32Array(M), C: new Int32Array(M),
});
const wander = (s, i, by) => ((sin16(s.ph[i] >>> 16) * 5 + sin16(s.ph[i + 1] >>> 16) * 3) * by) >> 17; // up to by, either way
function follow(s, by) {
  for (let i = 0; i < 4; i++) { const r = i === 1 ? 2 * by : by; s.is[i] += clip(s.want[i] - s.is[i], -r, r); }
}
function step(s) {
  follow(s, 6);
  for (let k = 0; k < 14; k++) s.ph[k] = s.ph[k] + PACE[k];
  // the hand it is wound to, 4096 one way and -4096 the other, on a soft spring
  s.spin += ((s.hand * 4096 - s.wind) * 3 - s.spin * 100) >> 10, s.wind += s.spin >> 2;
}
// where the loop is: the places, how thick, and what each lamp makes of it
function shape(s) {
  const [k1, k2, k3, k4] = s.is, { ph, X, Y, D, R, A, B, T, U, E, G, C } = s;
  const spin = ph[0] >>> 16, tw = (((k1 < 0 ? 22000 + ((k1 * 19000) >> 8) : 22000 + ((k1 * 18000) >> 8)) + wander(s, 1, 8000)) * s.wind) >> 12;
  const wave = 3600 + ((k1 * 1200) >> 8), wp = ph[3] >>> 16;
  const wide = 1330 - (((k1 + 256) * 190) >> 9) + wander(s, 4, 130), high = 3200 + wander(s, 5, 420), far = 4096 + wander(s, 2, 620); // 64ths of an LED; 4096 is as near as it was made
  const b1 = (wander(s, 6, 900) * k2) >> 9, b2 = (wander(s, 8, 520) * k2) >> 9, b3 = (wander(s, 10, 700) * k2) >> 9;
  const roll = wander(s, 7, 2600), cr = cos16(roll), sr = sin16(roll), tip = wander(s, 9, 2600), cp = cos16(tip), sp = sin16(tip);
  const heavy = 138 + ((k3 * (k3 < 0 ? 134 : 70)) >> 8), base = 332 + ((k3 * (k3 < 0 ? 40 : 60)) >> 8), at = ph[11] >>> 16, at2 = ph[12] >>> 16;
  let left = 9999, right = -9999, top = 9999, foot = -9999;
  for (let i = 0; i < M; i++) {
    const a0 = ((i * 65536) / M) | 0, a = a0 + ((1500 * sin16(2 * a0) - ((4000 * heavy) >> 8) * cos16(a0 + at)) >> 14), u = cos16(a), v = sin16(a), uu = 16384 - ((u * u) >> 14);
    const th = spin + ((tw * u) >> 14) + ((wave * sin16(((u * 23000) >> 14) + wp)) >> 14), r = ((wide * v) >> 14) + ((130 * sin16(3 * a)) >> 14);
    const x = ((r * cos16(th)) >> 14) + ((b1 * uu + b2 * u) >> 14), z = ((r * sin16(th)) >> 14) + ((b3 * uu) >> 14), y = (high * u) >> 14;
    const y1 = (y * cp - z * sp) >> 14, z1 = (y * sp + z * cp) >> 14, x1 = (x * cr - y1 * sr) >> 14, y2 = (x * sr + y1 * cr) >> 14;
    const near = (((34078720 / (8320 - z1)) | 0) * far) >> 12; // nearer is larger, 4096 to one
    X[i] = 504 + ((x1 * near) >> 14), Y[i] = 1016 + ((y2 * near) >> 14), D[i] = (z1 * near) >> 14; // 16ths of an LED
    R[i] = clip(((base + ((heavy * sin16(a + at)) >> 14) + ((26 * sin16(2 * a - at2)) >> 14)) * near) >> 14, 34, 246);
    G[i] = clip(214 + ((D[i] * 52) >> 9), 90, 268);
    left = Math.min(left, X[i] - R[i]), right = Math.max(right, X[i] + R[i]), top = Math.min(top, Y[i] - R[i]), foot = Math.max(foot, Y[i] + R[i]);
  }
  // it hangs in the middle of the panel, whichever way it leans
  const ox = 504 - ((left + right) >> 1), oy = 1016 - ((top + foot) >> 1);
  for (let i = 0; i < M; i++) X[i] += ox, Y[i] += oy;
  // the pale lamp goes a little way round and back, and by hand further; the red one is always across from it, and lower
  const go = (ph[13] >>> 16) + wander(s, 11, 7000) + ((k4 * 32000) >> 8), up = 5200 + wander(s, 9, 2600);
  const lx = (cos16(go) * cos16(up)) >> 14, ly = (sin16(go) * cos16(up)) >> 14, lz = sin16(up);
  const rx = -((cos16(go) * 15400) >> 14) , ry = -((sin16(go) * 15400) >> 14), rz = -1500;
  for (let i = 0; i < M; i++) {
    const p = (i + M - 1) % M, q = (i + 1) % M, dx = X[q] - X[p], dy = Y[q] - Y[p], dz = D[q] - D[p], l = root(dx * dx + dy * dy + dz * dz) || 1;
    const tx = ((dx << 12) / l) | 0, ty = ((dy << 12) / l) | 0, tz = ((dz << 12) / l) | 0, f = (65536 / R[i]) | 0; // Q12
    const a = (tx * lx + ty * ly + tz * lz) >> 12, b = (tx * rx + ty * ry + tz * rz) >> 12, o = i * 6;
    // each lamp with the part along the strand taken out, over how thick it is
    A[o] = ((lx - ((tx * a) >> 12)) * f) >> 11, A[o + 1] = ((ly - ((ty * a) >> 12)) * f) >> 11, A[o + 2] = ((lz - ((tz * a) >> 12)) * f) >> 11;
    A[o + 3] = ((rx - ((tx * b) >> 12)) * f) >> 11, A[o + 4] = ((ry - ((ty * b) >> 12)) * f) >> 11, A[o + 5] = ((rz - ((tz * b) >> 12)) * f) >> 11;
    E[i] = (2048 / R[i]) | 0, C[i] = Math.min(160, ((l * l * 32) / (R[i] * R[i])) | 0);
    // only a slice of a sphere can be the nearest, the rest is inside the next ones: from where to where along the strand, and which way that runs across the panel
    const half = ((l >> 1) + 8) * 4096;
    U[i * 5] = tx, U[i * 5 + 1] = ty, U[i * 5 + 2] = -half - (tz > 0 ? tz * R[i] : 0), U[i * 5 + 3] = half - (tz < 0 ? tz * R[i] : 0), U[i * 5 + 4] = Math.abs(tx) < 200 ? 0 : (1048576 / tx) | 0;
    // how far along the strand a place is from this sphere's middle, 256 to the next sphere
    T[i * 3] = ((tx * 512) / l) | 0, T[i * 3 + 1] = ((ty * 512) / l) | 0, T[i * 3 + 2] = ((tz * 512) / l) | 0;
  }
  for (let i = 0; i < M; i++) for (let k = 0; k < 6; k++) B[i * 6 + k] = (A[((i + 1) % M) * 6 + k] - A[((i + M - 1) % M) * 6 + k]) >> 1;
}
// the spheres, nearest kept
function cast(s) {
  const { Z, I, X, Y, D, R, U, lo, hi } = s;
  Z.fill(FAR), lo.fill(W), hi.fill(-1);
  for (let i = 0; i < M; i++) {
    const cx = X[i], cy = Y[i], cz = D[i], r = R[i], r2 = r * r, e = (r + 8) * (r + 8), u = i * 5, tx = U[u], ty = U[u + 1], from = U[u + 2], to = U[u + 3], per = U[u + 4];
    for (let y = Math.max(0, (cy - r + 7) >> 4), y1 = Math.min(H - 1, (cy + r + 8) >> 4); y <= y1; y++) {
      const dy = y * 16 - cy, w = e - dy * dy;
      if (w <= 0) continue;
      const h = SQ[Math.min(4095, w >> 4)], a = from - dy * ty, b = to - dy * ty;
      let left = -h, right = h;
      if (per) {
        const p = ((a >> 6) * per) >> 14, q = ((b >> 6) * per) >> 14;
        left = Math.max(left, Math.min(p, q) - 16), right = Math.min(right, Math.max(p, q) + 16);
      } else if (b + 200 * r < 0 || a - 200 * r > 0) continue;
      const x0 = Math.max(0, (cx + left + 15) >> 4), x1 = Math.min(W - 1, (cx + right) >> 4);
      if (x0 > x1) continue;
      if (x0 < lo[y]) lo[y] = x0;
      if (x1 > hi[y]) hi[y] = x1;
      let dx = x0 * 16 - cx, q = r2 - dy * dy - dx * dx;
      for (let x = x0, o = y * W + x0; x <= x1; x++, o++) {
        const z = cz + (q > 0 ? SQ[q >> 4] : 0);
        if (z > Z[o]) Z[o] = z, I[o] = i;
        q -= 32 * dx + 256, dx += 16;
      }
    }
  }
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  if (first) for (let k = 0; k < 14; k++) s.ph[k] = rnd32();
  if (input && input.btnPressed && input.btnPressed[0]) s.hand = -s.hand;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  shape(s), cast(s);
}
export function draw(display, params) {
  const { Z, I, X, Y, D, R, A, B, T, E, G, C, lo, hi } = params.st;
  for (let y = 0; y < H; y++) for (let x = lo[y], o = y * W + x; x <= hi[y]; x++, o++) {
    const z = Z[o];
    if (z === FAR) continue;
    const i = I[o], dx = x * 16 - X[i], dy = y * 16 - Y[i], dz = z - D[i], k = i * 6;
    const j = i * 3, on = clip((dx * T[j] + dy * T[j + 1] + dz * T[j + 2]) >> 12, -256, 256), full = 256 + ((on * on * C[i]) >> 16);
    const l = (dx * A[k] + dy * A[k + 1] + dz * A[k + 2] + (((dx * B[k] + dy * B[k + 1] + dz * B[k + 2]) >> 8) * on)) >> 11, v = KEY[clip(((l * full) >> 8) + 256, 0, 512)];
    // where the pale lamp is well up the red one is behind
    const b = l > 125 ? -256 : (dx * A[k + 3] + dy * A[k + 4] + dz * A[k + 5] + (((dx * B[k + 3] + dy * B[k + 4] + dz * B[k + 5]) >> 8) * on)) >> 11, f = FILL[clip(((b * full) >> 8) + 256, 0, 512)];
    // an LED the edge runs through takes its share
    const edge = clip(128 + (((R[i] * R[i] - dx * dx - dy * dy) * E[i]) >> 8), 0, 256), by = (G[i] * (96 + ((edge * 160) >> 8))) >> 8, p = INK[Math.min(255, (v * by) >> 8)], q = GLOW[Math.min(255, (f * by) >> 8)];
    const r = Math.min(255, (p >> 16) + (q >> 16)), gr = Math.min(255, ((p >> 8) & 255) + ((q >> 8) & 255)), bl = Math.min(255, (p & 255) + (q & 255));
    if (r > 15 || gr > 15 || bl > 15) display.setPixel(x, y, r, gr, bl);
  }
}
