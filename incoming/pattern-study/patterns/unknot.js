// ===== Patternflow pattern =====
// Title:   Unknot
// Family:  light
// Idea:    One closed loop of light, wide on one side and a thread on the other, hangs in the dark and slowly winds round itself. You see through it, and where it passes over itself the two lights add up and burn ivory. However far it winds, it never ties.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 690; a twisted closed curve drawn as a run of overlapping spheres into two depth buffers, one for each half of the loop, so that both strands of a crossing are shaded and their light added
// Round:   690
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Bend=0..4, Weight=-1..1, Lamp=-1..1
//
// Knob 1: Twist. How far the loop is wound round itself: an open ring at -1, two strands plaited close at 1.
// Knob 2: Bend. How much the middle of it wanders: upright at 0, thrown from side to side at 4.
// Knob 3: Weight. Where its thickness goes: one even strand at -1, a heavy side and a hair at 1.
// Knob 4: Lamp. Walks both lamps round it, half a turn back at -1 and half a turn on at 1.
// Buttons: K1 tap unwinds it and winds it the other way, on a soft spring, and it stays so until the next.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // microseconds, 60 ticks a second
const M = 88; // spheres along the loop, half of them to a strand
const FAR = -1073741824;
const TURN = 18000; // six levels of light in 256 from one sphere to the next
// each light from its dimmest to its brightest, and the brightest only comes where two strands cross: on the lamp's side of a strand, jade and later ice, and on the other, rose and later ember
const NEAR = [[0x000000, 0x04221e, 0x145e50, 0x56ac8c, 0xc4eac4, 0xfffce6], [0x000000, 0x061c30, 0x1c4e78, 0x6aa4c4, 0xcce4ec, 0xfffcf4]];
const AWAY = [[0x000000, 0x2c0c10, 0x84303a, 0xe07c74, 0xffd0b8], [0x000000, 0x2e1404, 0x8a4412, 0xe8903c, 0xffd490]];
// how far the clocks go in a tick, 2^32 to a turn
const PACE = [1935000, 1140000, -1843000, 1290000, -2087000, 1410000, 2281000, 1033000, -1672000, 1571000, 2417000, 903000, 1467000, 480000, 357000, 6100000, -3700000], CLOCKS = PACE.length;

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
const SQ = new Uint16Array(4096); // the root of sixteen times this, and that times 256
for (let i = 0; i < 4096; i++) SQ[i] = root(i * 16) * 256;
// between two colours, 256 to the whole way, and a colour from a row of them
const blend = (a, b, t) => { let c = 0; for (let s = 16; s >= 0; s -= 8) c = c * 256 + ((((a >> s) & 255) * (256 - t) + ((b >> s) & 255) * t) >> 8); return c; };
function pot(P, v) { const n = P.length - 1, k = Math.min(n - 1, (v * n) >> 8); return blend(P[k], P[k + 1], clip(v * n - k * 256, 0, 256)); }
const RAMP = [...NEAR, ...AWAY].map((P) => Uint32Array.from({ length: 256 }, (_, i) => pot(P, i)));
// how bright a place is by which way it faces, 256 straight at the lamp: KEY for the lamp's side, FILL for the other; and ROPE by how squarely it faces the eye, nothing at the edge
const KEY = new Uint8Array(513), FILL = new Uint8Array(513), ROPE = new Uint16Array(257);
for (let i = 0; i <= 512; i++) {
  const l = i - 256, a = Math.max(0, (((l + 26) * 256) / 282) | 0), f = Math.max(0, (((l + 64) * 256) / 320) | 0);
  KEY[i] = 5 + ((((a * (96 + ((a * 160) >> 8))) >> 8) * 209) >> 8);
  FILL[i] = 5 + ((((f * (96 + ((f * 160) >> 8))) >> 8) * 231) >> 8);
}
for (let i = 0; i <= 256; i++) ROPE[i] = (i * (512 - i)) >> 8;
// how long a line across a strand comes out when it leans a to the strand, Q12; and how much to make up for that, Q8: the lamp in part, the eye wholly
const across = (a) => root(Math.max(0, 16777216 - ((a * a) >> 4)));
const lift = (p) => (((2048 + (p >> 1)) * 256) / Math.max(p, 1200)) | 0, full = (p) => (1048576 / Math.max(p, 1400)) | 0;
// how much of a sphere shows through another, 256 all of it: none where the loop turns over
const SEEN = Uint16Array.from({ length: M }, (_, i) => { const e = i % (M / 2); return clip((Math.min(e, M / 2 - e) - 3) * 28, 0, 256); });
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const newState = () => ({
  ph: new Uint32Array(CLOCKS), acc: 0, want: [0, 512, 0, 15], is: [0, 512, 0, 15], hand: 1, wind: 4096, spin: 0, c1: 0, c2: 0,
  Z: new Int32Array(N * 2), INK: new Uint32Array(256), GLOW: new Uint32Array(256), lo: new Int16Array(H), hi: new Int16Array(H),
  X: new Int32Array(M), Y: new Int32Array(M), D: new Int32Array(M), R: new Int32Array(M), A: new Int32Array(M * 6), B: new Int32Array(M * 6), T: new Int32Array(M * 3), F: new Uint8Array(M), G: new Int32Array(M),
});
const wander = (s, i, by) => ((sin16(s.ph[i] >>> 16) * 5 + sin16(s.ph[i + 1] >>> 16) * 3) * by) >> 17; // up to by, either way
function follow(s, by) {
  for (let i = 0; i < 4; i++) { const r = i === 1 ? 2 * by : by; s.is[i] += clip(s.want[i] - s.is[i], -r, r); }
}
function step(s) {
  follow(s, 6);
  for (let k = 0; k < CLOCKS; k++) s.ph[k] = s.ph[k] + PACE[k];
  // the hand it is wound to, 4096 one way and -4096 the other, on a soft spring
  s.spin += ((s.hand * 4096 - s.wind) * 3 - s.spin * 100) >> 10, s.wind += s.spin >> 2;
}
// where the loop is: the places, how thick, and what each lamp makes of it
function shape(s) {
  const [k1, k2, k3, k4] = s.is, { ph, X, Y, D, R, A, B, T, F, G } = s;
  const spin = ph[0] >>> 16, tw = (((k1 < 0 ? 22000 + ((k1 * 19000) >> 8) : 22000 + ((k1 * 18000) >> 8)) + wander(s, 1, 8000)) * s.wind) >> 12;
  const wave = 3600 + ((k1 * 1200) >> 8), wp = ph[3] >>> 16;
  // an end of it stays a while where it lies open to the eye and is soon past where it would come to a point
  const top0 = spin + tw, foot0 = spin - tw, top1 = top0 - ((4700 * sin16(2 * top0)) >> 14), foot1 = foot0 - ((4700 * sin16(2 * foot0)) >> 14), mid = (top1 + foot1) >> 1, half = (top1 - foot1) >> 1;
  const wide = 1330 - (((k1 + 256) * 190) >> 9) + wander(s, 4, 130), high = 3200 + wander(s, 5, 300), far = 4000 + wander(s, 2, 460); // 64ths of an LED; 4096 is as near as it was made
  const b1 = (wander(s, 6, 900) * k2) >> 9, b2 = (wander(s, 8, 520) * k2) >> 9, b3 = (wander(s, 10, 700) * k2) >> 9;
  const roll = wander(s, 7, 2600), cr = cos16(roll), sr = sin16(roll), tip = wander(s, 9, 2600), cp = cos16(tip), sp = sin16(tip);
  const heavy = 135 + ((k3 * (k3 < 0 ? 131 : 65)) >> 8), base = 305 + ((k3 * (k3 < 0 ? 25 : 60)) >> 8), at = ph[11] >>> 16, at2 = ph[12] >>> 16, f1 = ph[15] >>> 16, f2 = ph[16] >>> 16;
  let left = 9999, right = -9999, top = 9999, foot = -9999;
  for (let i = 0; i < M; i++) {
    const a0 = ((i * 65536) / M) | 0, a = a0 + ((1500 * sin16(2 * a0) - ((4000 * heavy) >> 8) * cos16(a0 + at)) >> 14), u = cos16(a), v = sin16(a), uu = 16384 - ((u * u) >> 14);
    const th = mid + ((half * u) >> 14) + ((((wave * uu) >> 14) * sin16(((u * 23000) >> 14) + wp)) >> 14), r = ((wide * v) >> 14) + ((130 * sin16(3 * a)) >> 14);
    const x = ((r * cos16(th)) >> 14) + ((b1 * uu + b2 * u) >> 14), z = ((r * sin16(th)) >> 14) + ((b3 * uu) >> 14), y = (high * u) >> 14;
    const y1 = (y * cp - z * sp) >> 14, z1 = (y * sp + z * cp) >> 14, x1 = (x * cr - y1 * sr) >> 14, y2 = (x * sr + y1 * cr) >> 14;
    const near = (((34078720 / (8320 - z1)) | 0) * far) >> 12; // nearer is larger, 4096 to one
    X[i] = 504 + ((x1 * near) >> 14), Y[i] = 1016 + ((y2 * near) >> 14), D[i] = (z1 * near) >> 14; // 16ths of an LED
    R[i] = clip(((base + ((heavy * sin16(a + at)) >> 14) + ((26 * sin16(2 * a - at2)) >> 14)) * near) >> 14, 34, 246);
    // nearer is brighter, and some of the light runs round the loop
    G[i] = clip(238 + ((D[i] * 40) >> 9) + (((sin16(a + f1) + sin16(2 * a + f2)) * 84) >> 15), 80, 340);
    left = Math.min(left, X[i] - R[i]), right = Math.max(right, X[i] + R[i]), top = Math.min(top, Y[i] - R[i]), foot = Math.max(foot, Y[i] + R[i]);
  }
  // it hangs in the middle of the panel, whichever way it leans
  const ox = 504 - ((left + right) >> 1), oy = 1016 - ((top + foot) >> 1);
  for (let i = 0; i < M; i++) X[i] += ox, Y[i] += oy;
  // the lamp goes round it in two and a half minutes, and by hand
  const go = (ph[13] >>> 16) + wander(s, 11, 7000) + ((k4 * 32000) >> 8), up = 5200 + wander(s, 9, 2600);
  const lx = (cos16(go) * cos16(up)) >> 14, ly = (sin16(go) * cos16(up)) >> 14, lz = sin16(up);
  // the other side is what faces away from it, level with the panel: so much of the eye's line less so much of the lamp's
  s.c2 = (3932160 / cos16(up)) | 0, s.c1 = (s.c2 * lz) >> 14;
  for (let i = 0; i < M; i++) {
    const p = (i + M - 1) % M, q = (i + 1) % M, dx = X[q] - X[p], dy = Y[q] - Y[p], dz = D[q] - D[p], l = root(dx * dx + dy * dy + dz * dz) || 1;
    const tx = ((dx << 12) / l) | 0, ty = ((dy << 12) / l) | 0, tz = ((dz << 12) / l) | 0, f = (65536 / R[i]) | 0; // Q12
    // the lamp's line and the eye's, each with the part along the strand taken out, over how thick it is
    const a = (tx * lx + ty * ly + tz * lz) >> 12, b = tz * 4, o = i * 6, fa = (f * lift(across(a))) >> 8, fb = (f * full(across(b))) >> 8;
    A[o] = ((lx - ((tx * a) >> 12)) * fa) >> 11, A[o + 1] = ((ly - ((ty * a) >> 12)) * fa) >> 11, A[o + 2] = ((lz - ((tz * a) >> 12)) * fa) >> 11;
    A[o + 3] = (-((tx * b) >> 12) * fb) >> 11, A[o + 4] = (-((ty * b) >> 12) * fb) >> 11, A[o + 5] = ((16384 - ((tz * b) >> 12)) * fb) >> 11;
    // a strand that comes straight at the eye goes dim, or it would end in a bright knob
    const t2 = (tz * tz) >> 12;
    G[i] = (G[i] * (4096 - ((((t2 * t2) >> 12) * 13) >> 4))) >> 12;
    // how far along the strand a place is from this sphere's middle, 256 to the next sphere
    T[i * 3] = ((tx * 512) / l) | 0, T[i * 3 + 1] = ((ty * 512) / l) | 0, T[i * 3 + 2] = ((tz * 512) / l) | 0;
  }
  // how all that changes to the next sphere, for the ones it changes much for: where the loop turns
  for (let i = 0; i < M; i++) {
    const p = ((i + M - 1) % M) * 6, q = ((i + 1) % M) * 6;
    let most = 0;
    for (let k = 0; k < 6; k++) B[i * 6 + k] = (A[q + k] - A[p + k]) >> 1, most = Math.max(most, Math.abs(B[i * 6 + k]));
    F[i] = most * R[i] > TURN ? 1 : 0;
  }
}
// the spheres, the nearest of each strand kept
function cast(s) {
  const { Z, X, Y, D, R, lo, hi } = s;
  Z.fill(FAR), lo.fill(W), hi.fill(-1);
  for (let i = 0; i < M; i++) {
    const cx = X[i], cy = Y[i], cz = D[i] * 256 + i, r = R[i], r2 = r * r, strand = i < M / 2 ? 0 : N;
    for (let y = Math.max(0, (cy - r + 15) >> 4), y1 = Math.min(H - 1, (cy + r) >> 4); y <= y1; y++) {
      const dy = y * 16 - cy, w = r2 - dy * dy, h = SQ[w >> 4] >> 8, x0 = Math.max(0, (cx - h + 15) >> 4), x1 = Math.min(W - 1, (cx + h) >> 4);
      if (x0 > x1) continue;
      if (x0 < lo[y]) lo[y] = x0;
      if (x1 > hi[y]) hi[y] = x1;
      let dx = x0 * 16 - cx, q = w - dx * dx;
      for (let x = x0, o = strand + y * W + x0; x <= x1; x++, o++) {
        // how near the eye, and in the low eight bits whose it is
        const z = cz + SQ[q >> 4];
        if (z > Z[o]) Z[o] = z;
        q -= 32 * dx + 256, dx += 16;
      }
    }
  }
}
// the two lights go from one pair to the other and back in three minutes and a third
function dye(s) {
  const t = 128 + (sin16(s.ph[14] >>> 16) >> 7);
  for (let i = 0; i < 256; i++) s.INK[i] = blend(RAMP[0][i], RAMP[1][i], t), s.GLOW[i] = blend(RAMP[2][i], RAMP[3][i], t);
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.want = [kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256)];
  if (first) for (let k = 0; k < CLOCKS; k++) s.ph[k] = rnd32();
  if (input && input.btnPressed && input.btnPressed[0]) s.hand = -s.hand;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
  shape(s), cast(s), dye(s);
}
// the light of one place on a strand, w of 256 of it: the lamp's side in v and the other in f
let v = 0, f = 0;
function shade(s, z, x, y, w) {
  const { X, Y, D, A, B, T, F, G } = s, i = z & 255, dx = x * 16 - X[i], dy = y * 16 - Y[i], dz = (z >> 8) - D[i], k = i * 6, j = i * 3;
  let l = dx * A[k] + dy * A[k + 1] + dz * A[k + 2], n = dx * A[k + 3] + dy * A[k + 4] + dz * A[k + 5];
  if (F[i]) {
    const on = clip((dx * T[j] + dy * T[j + 1] + dz * T[j + 2]) >> 12, -256, 256);
    l += ((dx * B[k] + dy * B[k + 1] + dz * B[k + 2]) >> 8) * on, n += ((dx * B[k + 3] + dy * B[k + 4] + dz * B[k + 5]) >> 8) * on;
  }
  l = clip(l >> 11, -256, 256), n = clip(n >> 11, 0, 256);
  const g = (ROPE[n] * G[i] * w) >> 16;
  v += (KEY[l + 256] * g) >> 8, f += (FILL[clip((n * s.c1 - l * s.c2) >> 8, -256, 256) + 256] * g) >> 8;
}
export function draw(display, params) {
  const s = params.st, { Z, lo, hi, INK, GLOW } = s;
  for (let y = 0; y < H; y++) for (let x = lo[y], o = y * W + x; x <= hi[y]; x++, o++) {
    const p = Math.max(Z[o], Z[o + N]), q = Math.min(Z[o], Z[o + N]);
    if (p === FAR) continue;
    v = f = 0, shade(s, p, x, y, 256);
    // the strand behind shows through, but not where the two are one and the loop turns over
    if (q !== FAR) { const w = (clip((((p - q) >> 8) - 60) * 3, 0, 256) * SEEN[q & 255]) >> 8; if (w) shade(s, q, x, y, w); }
    const a = INK[Math.min(255, v)], b = GLOW[Math.min(255, f)];
    const r = Math.min(255, (a >> 16) + (b >> 16)), g = Math.min(255, ((a >> 8) & 255) + ((b >> 8) & 255)), u = Math.min(255, (a & 255) + (b & 255));
    if (r > 15 || g > 15 || u > 15) display.setPixel(x, y, r, g, u);
  }
}
