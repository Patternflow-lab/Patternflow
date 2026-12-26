// ===== Patternflow pattern =====
// Title:   Highly Strung
// Family:  line
// Fabric:  strings
// Idea:    Seventeen threads are strung tight between a frame under the panel and one over it, and the upper frame is turned. Every thread is straight and the edge they make together is a curve. The near threads burn from magenta through orange to gold and the far ones stay indigo, so as the frames go slowly round the bundle is seen to have a front and a back, and it gathers into a gold waist and opens again.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 706; ruled surfaces, after the string models Theodore Olivier built around 1830 to show how straight lines sweep out a hyperboloid; new colours and knobs, 26 December
// Round:   706
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Threads=0..4, Colour=-1..1, Lean=0..1
//
// Knob 1: Twist. It winds the threads. At -1 not at all, and they hang side by side; half way to 0 they are drawn in like a sheaf tied in the middle; at 0 they have crossed half a turn round and open out in two fans; at 1 they are a ribbon wound nearly twice round itself.
// Knob 2: Threads. It adds threads. At 0 six; at 2 seventeen; at 3 twenty-eight, still one beside another; at 4 sixty, and they close into a sheet with a gold edge.
// Knob 3: Colour. All the colours go the same way round. At -1 aqua over deep blue; at 0 magenta and gold over indigo; at 1 amber over crimson.
// Knob 4: Lean. It tips the bundle over to the left. At 0 it stands up; at 1 it runs from the upper left corner to the lower right one with its waist in the middle.
// Buttons: K1 tap plucks them. Every thread shakes across itself and lights up, and they come to rest in a few seconds.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const MANY = [6, 10, 17, 28, 60]; // threads, at the five whole settings of K2
const BRIGHT = [1000, 920, 800, 720, 620]; // how bright one of them is, Q8
const ROUND = 27500; // how far round K1 takes the rings before they become bars, of 65536
const FIRST = [247, 48, 74, 86, 37, 79, 94, 134, 34, 216, 0]; // where the slow angles start, 256ths of a turn
// how far each goes in a tick, 2^32ths of a turn
const GO = [930000, 510000, 500000, 670000, 520000, 670000, 800000, 2290000, 400000, 600000, -280000];
// The colours at five settings of K3, each from dark to light, for the near side and for the far. Neighbours are near in hue, so that no colour on the way between two of them is grey.
const NEAR = [
  [0x000000, 0x0c2e5c, 0x1868b0, 0x38ace0, 0x7cd8f6], // azure, aqua
  [0x000000, 0x241a5e, 0x5c3cb4, 0xaa62dc, 0xd496f0], // violet, orchid
  [0x000000, 0x311346, 0x8f2e6d, 0xd16b55, 0xeed19c], // violet, magenta, orange, gold
  [0x000000, 0x4a1030, 0xb0303a, 0xe07a30, 0xf2cf70], // crimson, orange, gold
  [0x000000, 0x5a2408, 0xc06018, 0xeba02c, 0xf8e088], // rust, amber, gold
];
const FAR = [
  [0x000000, 0x122690, 0x2340b8, 0x4a74d8, 0xa9c4f0], // deep blue
  [0x000000, 0x20209a, 0x3a3cc0, 0x6c78dc, 0xbcc8f0], // blue
  [0x000000, 0x2c2290, 0x4f3cb8, 0x8875d0, 0xcbc1ea], // indigo, violet, lavender
  [0x000000, 0x501a72, 0x84309c, 0xa85ab8, 0xdab0e0], // purple
  [0x000000, 0x74102e, 0xa81e40, 0xcc4c60, 0xeaa8a8], // crimson
];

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
const GLOW = new Int32Array(256); // the lamp's light by the square of the distance, sixteenths of a square LED: 64 far off, 300 beside it
for (let i = 0; i < 256; i++) GLOW[i] = 64 + Math.floor(2855600 / ((110 + i) * (110 + i)));
const TONE = new Uint8Array(2048); // how much light lies on an LED to how bright it is, so that a crossing of many threads never burns out
for (let i = 0; i < 2048; i++) TONE[i] = Math.min(255, Math.floor((i * 2320) / (i * 8 + 420)));
const LN = new Int32Array(256), LF = new Int32Array(256); // brightness to colour, near and far, as K3 stands
const dye = (T, D, k) => {
  const n = Math.min(3, k >> 7), t = (k - n * 128) * 2, A = D[n], B = D[n + 1];
  T.fill(0);
  for (let s = 0; s < 24; s += 8)
    for (let i = 0; i < 4; i++) {
      const a = mix((A[i] >> s) & 255, (B[i] >> s) & 255, t), b = mix((A[i + 1] >> s) & 255, (B[i + 1] >> s) & 255, t);
      for (let f = 0; f < 64; f++) T[i * 64 + f] |= (a + (((b - a) * f) >> 6)) << s;
    }
};
const SQUARE = [64, 58, 47, 36]; // a slanting thread is nearer to the LEDs beside it than they are apart: the square of that, Q6
const EDGE = new Uint8Array(4 * 256 * 5); // a thread's light on the five LEDs across it, by how far it slants and where between them it runs, Q7
for (let n = 0; n < 4; n++)
  for (let f = 0; f < 256; f++)
    for (let i = 0; i < 5; i++) {
      const d = (i - 2) * 256 + 128 - f, q = 256 - Math.floor((d * d * SQUARE[n]) / 110920), t = q > 0 ? (q * q) >> 8 : 0;
      EDGE[(n * 256 + f) * 5 + i] = (t * t * 120) >> 16;
    }
const turn = (a) => ((a & 65535) ^ 32768) - 32768; // the short way round, half a turn either way
const abs = (v) => (v < 0 ? -v : v);
const span = (a, b) => (a > b ? a + ((b * 3) >> 3) : b + ((a * 3) >> 3)); // about the root of the sum of their squares
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const joints = () => new Int32Array(25);
  return { k: [0, 0, 0, 0], want: [0, 0, 0, 0], ph: new Uint32Array(11), rot: 0, tw: 0, way: 1, hue: -1, pluck: 0, beat: 0, acc: 0, JF: joints(), JC: joints(), JS: joints(), JP: joints(), L: new Uint32Array(W * H) };
}
const knob = (s, i) => (s.k[i] + 128) >> 8;
// The frames turn, and the twist between them follows so that from every side the threads cross on the way up.
// Half a turn one way is half a turn the other. With K1 off its rest the bundle keeps to the way it is on, and never passes through its own middle.
function aim(s, soft) {
  const sw = (i) => sin(s.ph[i] >>> 16), k1 = knob(s, 0);
  const spin = (s.ph[0] >>> 16) + ((sw(1) * 13000) >> 14);
  s.rot = (s.rot + (turn(spin - s.rot) >> soft)) & 65535;
  let to = 35768 - ((sin(spin * 2) * 11578) >> 14) + ((sw(2) * 2600) >> 14);
  if (!soft || (!k1 && !s.pluck)) s.way = to > 32768 ? -1 : 1;
  if (k1) to = s.way < 0 ? Math.max(to, 33768) : Math.min(to, 31768);
  s.tw += (to - s.tw) >> soft;
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 3;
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
  s.want[2] = kn(kv[2], -256, 256);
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
// Its light lies over the five LEDs across it, by where between them it runs, so a thread slides and never hops, and a slanting one does not break into steps.
function line(L, x0, y0, x1, y1, v0, v1, g0, g1) {
  const dx = x1 - x0, dy = y1 - y0, steep = abs(dy) >= abs(dx);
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
  const slant = abs(db) >> 12, edge = (slant < 3 ? slant : 3) * 1280;
  let b = b0 * 64 + ((db * (at >> 4)) >> 4) + 8192, v = v0 * 256 + ((dv >> 4) * (at >> 4)), g = g0 * 256 + ((dg >> 4) * (at >> 4));
  for (let i = a * on; a < end; a++, i += on, b += db, v += dv, g += dg) {
    const c = b >> 14, vv = v >> 8;
    if (c < -2 || c > wide + 1 || vv <= 0) continue;
    // the light of the near side in the upper half of the word, and of the far side in the lower
    const near = (vv * clip(g >> 8, 0, 256)) >> 8, away = vv - near, e = edge + ((b >> 6) & 255) * 5;
    for (let q = c > 1 ? 0 : 2 - c, to = c < wide - 2 ? 5 : wide + 2 - c; q < to; q++) {
      const w = EDGE[e + q];
      L[i + (c + q - 2) * over] += ((near * w) >> 7) * 65536 + ((away * w) >> 7);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { ph, L, JF, JC, JS, JP } = s, sw = (i) => sin(ph[i] >>> 16);
  const k1 = knob(s, 0), k2 = knob(s, 1), hue = knob(s, 2) + 256, k4 = knob(s, 3);
  if (s.hue !== hue) s.hue = hue, dye(LN, NEAR, hue), dye(LF, FAR, hue);
  // K1 winds. Up to a half of the way to the opening the frames are rings, and the threads cross in front and behind like the legs of a stool; from there to the opening the rings become bars and the waist closes; past it the bundle is wound on round itself.
  const first = clip(512 + k1 * 2, 0, 256), bars = clip(256 + k1 * 2, 0, 256), wind = clip(k1, 0, 256);
  const kn = Math.min(3, k2 >> 8), kf = k2 - kn * 256, sum = mix(MANY[kn], MANY[kn + 1], kf);
  const N = sum - ((Math.max(0, sum - 17) * wind * 5) >> 12); // wound on, a sheet is narrower and closes with fewer
  const each = mix(BRIGHT[kn], BRIGHT[kn + 1], kf), loose = Math.min(3500, N * 210); // how far a thread strays from its place among the others; a few stand evenly
  // how the bundle stands
  const { rot, way } = s, tw = way < 0 ? s.tw - 65536 : s.tw;
  const still = 24 + ((bars * 232) >> 8); // with no twist in them the threads hang nearly plumb
  const lean = ((((sw(5) * 3200) >> 14) * (((256 - ((k4 * 200) >> 8)) * still) >> 8)) >> 8) - (((k4 - 15) * 5600) >> 8), nod = ((2295 + ((sw(4) * 1043) >> 14)) * (96 + ((bars * 160) >> 8))) >> 8;
  const cl = cos(lean), sl = sin(lean), cn = cos(nod), sn = sin(nod);
  // the frames: 256 is a bar and 0 a ring, and one end is wider than the other, and which one changes
  const flat = (160 * bars) >> 8, size = 24 * 256 - bars - wind * 9;
  const wide = (size * (256 + flat)) >> 8, thin = (size * (256 - flat)) >> 8, more = 256 + ((((sw(8) * 60) >> 14) * still) >> 8), less = 512 - more;
  const part = (bars * (256 - wind)) >> 8, bar = (way * 16384 * part) >> 8, all = wind ? (tw * part) >> 8 : mix((way * ROUND * first) >> 8, tw, bars), off = all - bar, mid = all >> 1;
  const cb = cos(bar), sb = sin(bar);
  // The waist is nearer the frame that is seen end on. A quarter of that is taken back while the bundle stands, and all of it once it lies down.
  const c0 = abs(cos(rot)), s0 = abs(sin(rot)), w0 = span((wide >> 6) * c0, (thin >> 6) * s0) >> 8, w1 = span((wide >> 6) * s0, (thin >> 6) * c0) >> 8;
  const waist = Math.trunc(((w0 - w1) * 256) / (w0 + w1 + 1));
  const lift = (((waist * 72 * part) >> 8) * (64 + ((192 * k4) >> 8))) >> 8;
  // the light: a lamp that wanders, and more on the near side
  const lx = 8192 + ((sw(7) * 3072) >> 14), ly = 16384 + ((sw(6) * 9216) >> 14), lit = (((each * (256 + (s.pluck >> 4))) >> 8) * (256 + (((256 - bars) * 40) >> 8))) >> 8;
  const cage = ((256 - bars) * 24) >> 8, back = 90 - cage, front = 166 + cage;
  const M = wind ? 24 : s.pluck ? 16 : 8, long = 280 + ((90 * (256 - wind)) >> 8), slide = ph[10] >>> 16; // the threads run on past their frames
  // what each joint of a thread shares with the same joint of the others: how far up it is, how far round it is wound, and how it shakes
  for (let j = 0; j <= M; j++) {
    const f = Math.floor((j * 512) / M) - 256, r = rot + ((f * wind * way * 7) >> 3);
    JF[j] = (f * long) >> 8, JC[j] = cos(r), JS[j] = sin(r);
    JP[j] = sin((f + 256) * 192);
  }
  L.fill(0);
  for (let i = 0; i < N; i++) {
    const e = Math.floor((i * 65536) / N) + slide, a = e + ((sin(e - (ph[9] >>> 16)) * loose) >> 14), b = a + off, d = a + mid;
    const x0 = (((cos(a) * wide) >> 14) * more) >> 8, z0 = (((sin(a) * thin) >> 14) * more) >> 8;
    const xx = (((cos(b) * wide) >> 14) * less) >> 8, zz = (((sin(b) * thin) >> 14) * less) >> 8;
    const x1 = (xx * cb - zz * sb) >> 14, z1 = (xx * sb + zz * cb) >> 14, cd = cos(d), sd = sin(d);
    const mx = (x0 + x1) >> 1, dx = (x1 - x0) >> 1, mz = (z0 + z1) >> 1, dz = (z1 - z0) >> 1, shake = (s.pluck * sin(s.beat + a * 2)) >> 14;
    let px = 0, py = 0, pv = 0, pg = 0;
    for (let j = 0; j <= M; j++) {
      const f = JF[j], out = (shake * JP[j]) >> 14;
      const X = mx + ((dx * f) >> 8) + ((cd * out) >> 14), Z = mz + ((dz * f) >> 8) + ((sd * out) >> 14), Y = 72 * f - lift;
      const x = (X * JC[j] - Z * JS[j]) >> 14, u = (X * JS[j] + Z * JC[j]) >> 14, y = (Y * cn - u * sn) >> 14, z = (Y * sn + u * cn) >> 14;
      const p = Math.floor(16777216 / Math.max(820, 4096 - ((z * 262) >> 12)));
      const qx = 8192 + ((((x * cl - y * sl) >> 14) * p) >> 12), qy = 16384 + ((((x * sl + y * cl) >> 14) * p) >> 12);
      const g = SOFT[clip(((z + 7168) * 73) >> 12, 0, 256)];
      const ex = clip((qx - lx) >> 6, -300, 300), ey = clip(((qy - ly) * 205) >> 14, -300, 300), ez = z >> 6;
      const v = (((GLOW[Math.min(255, (ex * ex + ey * ey + ez * ez) >> 8)] * (back + ((front * g) >> 8))) >> 8) * lit) >> 8;
      if (j) line(L, px, py, qx, qy, pv, v, pg, g);
      px = qx, py = qy, pv = v, pg = g;
    }
  }
  // The near threads cover the far ones: where they are bright little of the far light comes through, and where they are not the two add up.
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      if (!L[i]) continue;
      const u = TONE[Math.min(2047, L[i] >>> 19)], A = LN[u], B = LF[TONE[Math.min(2047, ((L[i] & 65535) * 35) >> 9)]], k = 256 - u;
      if (!A && !B) continue;
      display.setPixel(x, y, Math.min(255, (A >> 16) + (((B >> 16) * k) >> 8)), Math.min(255, ((A >> 8) & 255) + ((((B >> 8) & 255) * k) >> 8)), Math.min(255, (A & 255) + (((B & 255) * k) >> 8)));
    }
}
