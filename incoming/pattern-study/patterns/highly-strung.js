// ===== Patternflow pattern =====
// Title:   Highly Strung
// Family:  line
// Fabric:  strings
// Idea:    Twenty-six threads are strung tight between a frame under the panel and one over it, and the upper frame is turned. Every thread is straight and the edge they make together is a curve. The frames go round slowly, so a warm skirt of threads in front and a cold one behind gather into a waist and open again.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 706; ruled surfaces, after the string models Theodore Olivier built around 1830 to show how straight lines sweep out a hyperboloid
// Round:   706
// ===============================
// @matrix 64x128
// @knobs Frame=-1..1, Threads=0..4, Belly=0..1, Throat=0..1
//
// Knob 1: Frame. What the threads are strung on. At 0 two long frames one over the other; at -1 both ends sit on one tall hoop, and the threads across it draw a heart-shaped curve inside; at 1 two rings close together, a crown of short threads round an open middle.
// Knob 2: Threads. How many there are. At 0 seven, each on its own in the dark; at 2 twenty-six; at 4 ninety-eight, and they close into cloth.
// Knob 3: Belly. How tight they are. At 0 straight; further on they slacken outward, and at 1 they bow into a tall leaf that narrows to a point at the top.
// Knob 4: Throat. Where you look from. At 0 from the side; further on the frame tips toward you, and at 1 you look down through the waist and the threads run out past all four edges.
// Buttons: K1 tap plucks them. Every thread shakes across itself and lights up, and they come to rest in a few seconds.

const W = 64, H = 128;
const HR = 14;
const TICK = 16667; // microseconds, 60 ticks a second
const MANY = [7, 13, 26, 56, 98]; // threads, at the five whole settings of K2
const BRIGHT = [780, 620, 480, 350, 300]; // how bright one of them is, Q8
const FIRST = [247, 48, 74, 86, 37, 79, 94, 134, 34, 216, 0]; // where the slow angles start, 256ths of a turn
// how far each goes in a tick, 2^32ths of a turn
const GO = [1550000, 870000, 1310000, 1700000, 690000, 1090000, 1210000, 1970000, 530000, 1270000, 2600000];
const BACK = [0x000000, 0x11212a, 0x2e505e, 0x628d96, 0xc6dad4];
const FRONT = [0x000000, 0x2b2924, 0x897f6e, 0xd9ccb3, 0xfbf6e9];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
const SOFT = new Int32Array(257);
for (let i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
const GLOW = new Int32Array(256); // the lamp's light by the square of the distance, sixteenths of a square LED: 64 far off, 280 beside it
for (let i = 0; i < 256; i++) GLOW[i] = 70 + Math.floor((220 * 110 * 110) / ((110 + i) * (110 + i)));
const TONE = new Uint8Array(2048); // how much light lies on an LED to how bright it is, so that a crossing of many threads never burns out
const PART = new Int32Array(2048); // 2^19 over the same light
for (let i = 0; i < 2048; i++) TONE[i] = Math.min(255, Math.floor((i * 8 * 290) / (i * 8 + 340))), PART[i] = Math.floor(524288 / (i * 8 + 4));
const dye = (D) => {
  const L = new Int32Array(256);
  for (let v = 0; v < 256; v++) {
    const n = v >> 6, f = v & 63;
    for (let s = 16; s >= 0; s -= 8) L[v] |= (((D[n] >> s) & 255) + (((((D[n + 1] >> s) & 255) - ((D[n] >> s) & 255)) * f) >> 6)) << s;
  }
  return L;
};
const LB = dye(BACK), LF = dye(FRONT);
const TAP = new Int32Array(768); // a thread's light on the three LEDs under it, by where between them it runs, Q8
for (let e = 0; e < 256; e++) {
  const f = e - 128;
  TAP[e * 3] = (((128 - f) >> 1) + (((128 - f) * (128 - f)) >> 9)) >> 1;
  TAP[e * 3 + 2] = (((128 + f) >> 1) + (((128 + f) * (128 + f)) >> 9)) >> 1;
  TAP[e * 3 + 1] = 256 - TAP[e * 3] - TAP[e * 3 + 2];
}
const turn = (a) => ((a & 65535) ^ 32768) - 32768; // the short way round, half a turn either way
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return { k: [0, 0, 0, 0], want: [0, 0, 0, 0], ph: new Uint32Array(11), rot: 0, tw: 0, pluck: 0, beat: 0, acc: 0, L: new Uint32Array(W * H) };
}
// The frame turns, and the twist follows it so that from every side the threads cross on the way down. An oval only sways, and a rosette keeps its twist.
function aim(s, soft) {
  const sw = (i) => sin(s.ph[i] >>> 16), k1 = s.k[0] >> 8;
  const spin = (s.ph[0] >>> 16) + ((sw(1) * 13000) >> 14);
  s.rot = (s.rot + (turn((k1 < -128 ? (sw(9) * 5215) >> 14 : spin) - s.rot) >> soft)) & 65535;
  s.tw = (s.tw + (turn((k1 < -128 ? s.ph[8] >>> 16 : s.k[3] > 32768 ? 23500 + ((sw(3) * 3000) >> 14) : k1 > 128 ? 23800 + ((sw(3) * 2608) >> 14) : 32768 - ((sin(spin * 2) * 11578) >> 14) + 3000 + ((sw(2) * 2600) >> 14)) - s.tw) >> soft)) & 65535;
}
function step(s) {
  for (let i = 0; i < 4; i++) {
    const d = (s.want[i] - s.k[i]) >> 3;
    s.k[i] += d;
  }
  for (let i = 0; i < 11; i++) s.ph[i] += GO[i];
  aim(s, 4);
  if (s.pluck) s.pluck -= (s.pluck >> 7) + 1, s.beat = (s.beat + 1220) & 65535;
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  s.want[0] = kn(kv[0], -256, 256);
  s.want[1] = kn(kv[1], 0, 1024);
  s.want[2] = kn(kv[2], 0, 256);
  s.want[3] = kn(kv[3], 0, 256);
  if (first) {
    for (let i = 0; i < 11; i++) s.ph[i] = (FIRST[i] << 24) + (rnd32() >>> 8);
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
    aim(s, 0);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.pluck = 2048, s.beat = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// One piece of a thread, from one place to another, Q8 LED. v is its light and g how near it is.
function line(L, x0, y0, x1, y1, v0, v1, g0, g1) {
  const dx = x1 - x0, dy = y1 - y0, steep = (dy < 0 ? -dy : dy) >= (dx < 0 ? -dx : dx);
  let a0 = steep ? y0 : x0, a1 = steep ? y1 : x1, b0 = steep ? x0 : y0, b1 = steep ? x1 : y1;
  if (a0 > a1) {
    let t = a0; a0 = a1, a1 = t;
    t = b0, b0 = b1, b1 = t;
    t = v0, v0 = v1, v1 = t;
    t = g0, g0 = g1, g1 = t;
  }
  const n = a1 - a0, long = steep ? H : W, wide = steep ? W : H, on = steep ? W : 1, over = steep ? 1 : W;
  let a = (a0 + 255) >> 8;
  if (a < 0) a = 0;
  let end = (a1 + 255) >> 8;
  if (end > long) end = long;
  if (n < 8 || a >= end) return;
  const rec = Math.floor(268435456 / n), at = a * 256 - a0;
  const db = ((b1 - b0) * rec) >> 14, dv = ((v1 - v0) * (rec >> 6)) >> 6, dg = ((g1 - g0) * (rec >> 6)) >> 6;
  let b = b0 * 64 + ((db * (at >> 4)) >> 4) + 8192, v = v0 * 256 + ((dv >> 4) * (at >> 4)), g = g0 * 256 + ((dg >> 4) * (at >> 4));
  for (let i = a * on; a < end; a++, i += on, b += db, v += dv, g += dg) {
    const c = b >> 14, vv = v >> 8, gg = clip(g >> 8, 0, 256);
    if (c < 0 || c >= wide || vv <= 0) continue;
    const t = ((b >> 6) & 255) * 3, j = i + c * over;
    // all of its light in the upper half of the word, and what comes from the front in the lower
    let w = (vv * TAP[t + 1]) >> 7;
    L[j] += w * 65536 + ((w * gg) >> 8);
    if (c) w = (vv * TAP[t]) >> 7, L[j - over] += w * 65536 + ((w * gg) >> 8);
    if (c < wide - 1) w = (vv * TAP[t + 2]) >> 7, L[j + over] += w * 65536 + ((w * gg) >> 8);
  }
}

export function draw(display, params) {
  const s = params.st, { ph, L } = s, sw = (i) => sin(ph[i] >>> 16);
  const k1 = s.k[0] >> 8, k2 = s.k[1] >> 8, belly = SOFT[s.k[2] >> 8], throat = SOFT[clip((((s.k[3] >> 8) - 15) * 272) >> 8, 0, 256)];
  const rosette = SOFT[clip(k1, 0, 256)], oval = SOFT[clip(-k1, 0, 256)];
  const kn = Math.min(3, k2 >> 8), kf = k2 - kn * 256, few = mix(MANY[kn], MANY[kn + 1], kf);
  const N = Math.min(98, few + ((few * oval) >> 8)), each = (mix(BRIGHT[kn], BRIGHT[kn + 1], kf) * (256 - ((oval * 60) >> 8))) >> 8; // the hoop takes twice as many
  // how the frame stands
  const { rot, tw } = s;
  const lean = (((sw(5) * 3546) >> 14) * (((((256 - rosette) * (256 - oval)) >> 8) * (((256 - throat) * (256 - belly)) >> 8)) >> 8)) >> 8;
  const nod = mix(mix(mix(2295 + ((sw(4) * 1043) >> 14), 9909 + ((sw(3) * 3651) >> 14), rosette), 0, oval), 14811 + ((sw(4) * 1252) >> 14), throat);
  const cr = cos(rot), sr = sin(rot), cl = cos(lean), sl = sin(lean), cn = cos(nod), sn = sin(nod);
  const high = mix(mix(72 * 256 - belly * 10, HR * 256, rosette), 0, oval), far = mix(262, 819, throat);
  const flat = ((mix(159, 0, rosette) * (256 - ((throat * 160) >> 8))) >> 8), pole = 256 - ((belly * 190) >> 8); // 256 is a bar, 0 a ring
  const size = mix(23 * 256, 29 * 256, rosette);
  const long = mix((((size * (256 + flat)) >> 8) * pole) >> 8, 30 * 256, oval), thin = mix((((size * (256 - flat)) >> 8) * pole) >> 8, 8 * 256, oval), tall = (58 * 256 * oval) >> 8;
  const lx = 8192 + ((sw(7) * 3072) >> 14), ly = 16384 + ((sw(6) * 9216) >> 14), lit = (((each * (256 + (s.pluck >> 4))) >> 8) * (256 + ((oval + throat) >> 1))) >> 8;
  const dim = ((256 - oval) * (256 - rosette)) >> 9;
  const more = 256 + ((((sw(8) * 60) >> 14) * (256 - oval)) >> 8), less = 512 - more; // one end is wider than the other, and which one changes
  const tie = (3500 * (256 - oval)) >> 8; // how much they crowd to one side
  const M = belly || s.pluck ? 4 : 3, slide = ph[10] >>> 16;
  L.fill(0);
  for (let i = 0; i < N; i++) {
    const e = Math.floor((i * 65536) / N) + slide, a = e + ((sin(e - (ph[9] >>> 16)) * tie) >> 14), b = a + ((a * oval) >> 8) + tw;
    const ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b);
    const x0 = (((ca * long) >> 14) * more) >> 8, y0 = ((sa * tall) >> 14) - high, z0 = (((sa * thin) >> 14) * more) >> 8;
    const x1 = (((cb * mix(thin, long, oval)) >> 14) * less) >> 8, y1 = ((sb * tall) >> 14) + high, z1 = (((sb * mix(long, thin, oval)) >> 14) * less) >> 8;
    let px = 0, py = 0, pv = 0, pg = 0;
    for (let j = 0; j <= 1 << M; j++) {
      let X = x0 + (((x1 - x0) * j) >> M), Y = y0 + (((y1 - y0) * j) >> M), Z = z0 + (((z1 - z0) * j) >> M);
      if (M === 4) {
        const am = a + j * 1700;
        const off = (((belly * 34) * sin(j * 2048)) >> 14) + ((((s.pluck * sin(j * 6144)) >> 14) * sin(s.beat + a * 2)) >> 14);
        X += (cos(am) * off) >> 14, Z += (sin(am) * off) >> 14;
      }
      let x = (X * cr - Z * sr) >> 14, z = (X * sr + Z * cr) >> 14;
      const y = (Y * cn - z * sn) >> 14;
      z = (Y * sn + z * cn) >> 14;
      const p = Math.floor(16777216 / Math.max(820, 4096 - ((z * far) >> 12)));
      const px1 = 8192 + ((((x * cl - y * sl) >> 14) * p) >> 12), py1 = 16384 + ((((x * sl + y * cl) >> 14) * p) >> 12);
      const g = SOFT[clip(((z + 7168) * 73) >> 12, 0, 256)];
      const ex = clip((px1 - lx) >> 6, -300, 300), ey = clip(((py1 - ly) * 205) >> 14, -300, 300), ez = z >> 6;
      let v = (((GLOW[Math.min(255, (ex * ex + ey * ey + ez * ez) >> 8)] * (128 + ((128 * g) >> 8))) >> 8) * lit) >> 8;
      if (!j || j === 1 << M) v -= (v * dim) >> 8;
      if (j) line(L, px, py, px1, py1, pv, v, pg, g);
      px = px1, py = py1, pv = v, pg = g;
    }
  }
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      let l = L[i] >>> 16, n = L[i] & 65535;
      if (l < 8) continue;
      if (l > 16383) l >>= 2, n >>= 2;
      const t = TONE[l >> 3], g = Math.min(256, (n * PART[l >> 3]) >> 11);
      const u = (t * (184 + ((72 * g) >> 8))) >> 8, A = LB[u], B = LF[u];
      display.setPixel(x, y, mix(A >> 16, B >> 16, g), mix((A >> 8) & 255, (B >> 8) & 255, g), mix(A & 255, B & 255, g));
    }
}
