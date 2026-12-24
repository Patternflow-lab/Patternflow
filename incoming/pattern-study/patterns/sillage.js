// ===== Patternflow pattern =====
// Title:   Sillage
// Family:  light
// Idea:    A rod of light swings unseen just under the panel, gold at one end and violet at the other. What it leaves rises: a tall veil of light, pleated like silk, that turns over wherever the rod turned and fades as it climbs.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 687; light painting with a soft rod, whose two ways of bending are damped springs shaken by its own motion, on a field of light that is carried upward; the light laid down is a power of how fast each part moves sideways, so it gathers where the veil is seen edge on, and it decays like a phosphor
// Round:   687
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Turn=0..4, Rise=-1..1, Comb=-1..1
//
// Knob 1: Bend. How the veil winds on its way up. At -1 it hangs almost straight, like a curtain; at 1 it goes from side to side in close curves, three across the height of the panel.
// Knob 2: Turn. How much it turns over. At 0 it faces the room, one broad sheet; at 2 it shows its other side every few seconds; at 4 it draws in and winds about itself like a cord of two strands.
// Knob 3: Rise. How fast it climbs. At -1 the curves crowd and fold over each other; at 1 they are drawn out long and nearly straight.
// Knob 4: Comb. What it is made of. At -1 smooth satin; at 0 pleats; at 1 a few separate threads.
// A turned knob hurries the veil for three seconds or so, until the change has climbed the panel.
// Buttons: K1 tap twists it. The veil gathers into a thin cord, which climbs the panel, and opens out again behind it.

const W = 64, H = 128, R = 188, N = W * R; // the light lies on a band of R rows that is carried up behind the panel; the lowest 60 are under it, where the rod is
const TICK = 16667; // microseconds, 60 ticks a second
const M = 160, FINE = 4; // places along the rod that lay light, and how many ways they are shifted from tick to tick, so that no grain shows
const SOURCE = 34000; // how far down the rod is, Q8 LEDs: just under the panel
const LEN = 11200; // Q8 LEDs; half the rod is three quarters of this lying across and a little more on end
const RISES = 11469, SWING = 1250, HASTE = 384; // how far the light climbs in a tick, 65536ths of an LED; how fast the rod turns, Q12 radians a second; and how much faster on end, Q8
const FULL = 60000; // 2048 to a unit of light; a place this bright takes no more
// one end of the rod, its middle and the other end: where the light is low, where it is full, and where it is hottest
const DIM = [0x98385a, 0x7c2064, 0x40208c], LOW = [0xe89858, 0xd04888, 0x7038c4], HOT = [0xfff0d0, 0xffc8dc, 0xccb8ff];
// how far the clocks go in a tick, 2^32 to a turn: three for where the rod is, three for its turning, two for its length, two for the pleats, one for which part of it is bright and one for where its colours meet
const PACE = [2460000, 1107900, 3955400, 1265200, 485400, 1717100, 414600, 1229750, 829200, 1941600, 911300, 719300];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
const ease = (v) => (v <= 0 ? 0 : v >= 256 ? 256 : (v * v * (768 - 2 * v)) >> 16);
function root(v) {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
// along the rod: how far out, the two ways it bends, how much light, and how much of it is the violet end's
const OUT = new Int32Array(M * FINE), BOW = new Int32Array(M * FINE), ESS = new Int32Array(M * FINE), LIT = new Int32Array(M * FINE), FAR = new Int32Array(M * FINE);
for (let i = 0; i < M * FINE; i++) {
  const u = Math.floor(((2 * i + 1 - M * FINE) * 16384) / (M * FINE)), s = (u * u) >> 14, e = ease(((16384 - mag(u)) * 256) >> 13);
  OUT[i] = u;
  BOW[i] = s - 5406;
  ESS[i] = (s * u) >> 14;
  LIT[i] = Math.floor((e * (e + 128)) / 384);
  FAR[i] = ease((u + 16384) >> 7);
}
const SIDE = new Int32Array(W); // the light thins toward the two sides of the panel, so that nothing is cut off there
for (let x = 0; x < W; x++) SIDE[x] = ease(Math.floor(((2 * Math.min(x, W - 2 - x) + 1) * 256) / 12));
// light laid in a second by how fast the rod goes sideways, by eighths of an LED: speed to the three quarters, Q8, 256 at ten LEDs a second
const LAY = new Int32Array(2048);
for (let i = 0; i < 2048; i++) {
  const v = i * 32 + 154;
  LAY[i] = Math.floor((root(v * (root(v * 16384) >> 1)) * 256) / 2879);
}
const SEEN = new Uint8Array(2048); // how bright that much light looks, by 256ths of a unit
for (let i = 0, p = 1 << 24; i < 2048; i++) {
  SEEN[i] = Math.min(255, 256 - (p >> 16));
  p -= Math.floor((p * 179) / 65536);
}
const TINT = new Uint32Array(33 * 256); // by how much of the light is the violet end's, and how bright it is
for (let f = 0; f <= 32; f++)
  for (let l = 0; l < 256; l++) {
    const k = f < 16 ? 0 : 1, t = f - 16 * k, e = Math.min(256, (l * (230 + ((56 * l) >> 8))) >> 8), w = ease(Math.floor((l * 256) / 170)), h = (ease(Math.floor(((l - 159) * 256) / 97)) * 230) >> 8;
    let c = 0;
    for (let s = 16; s >= 0; s -= 8) {
      const at = (P) => (((P[k] >> s) & 255) * (16 - t) + ((P[k + 1] >> s) & 255) * t) >> 4;
      c = c * 256 + ((((((at(DIM) * (256 - w) + at(LOW) * w) >> 8) * e) >> 8) * (256 - h) + at(HOT) * h) >> 8);
    }
    TINT[f * 256 + l] = c;
  }
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// three clocks of one thing, added up: Q14
const sway = (s, k, f) => (104 * f(s.ph[k] >>> 16) + 96 * f(s.ph[k + 1] >>> 16) + 56 * f(s.ph[k + 2] >>> 16)) >> 8;
const place = (s) => 8192 + ((s.reach * sway(s, 0, sin)) >> 14);
function drop(F, o, a, b, w) {
  const v = F[o];
  if ((v & 65535) < FULL && v >>> 16 < FULL) F[o] = v + ((a * w + 128) >> 8) + ((b * w + 128) >> 8) * 65536;
}
function lay(s, x, a, q1, q2, subs) {
  const { F, ph } = s, c = cos(a), d = sin(a);
  const arm = (((LEN * (s.wide + ((20 * ((d * d) >> 14)) >> 14))) >> 8) * (256 + ((66 * sin(ph[6] >>> 16) + 36 * sin(ph[7] >>> 16)) >> 14))) >> 8;
  // the faster it turns the more it draws its arms in, so that its ends do not outrun the light
  const r = Math.min(2047, Math.floor(((mag(s.turn) * arm) >> 12) * 875 / s.rise)), len = Math.floor(arm * 256 / root(65536 + r * r));
  const side = (s.wind * c - s.vx * d) >> 14, give = Math.floor(((len >> 2) * s.time) / (10 * subs));
  const r0 = s.up >> 16, f0 = (s.up & 65535) >> 8, c1 = ph[8] >>> 16, c2 = ph[9] >>> 16, c3 = ph[10] >>> 16, tilt = (180 * sin(ph[11] >>> 16)) >> 14;
  s.grain = (s.grain + 3) & 3;
  for (let i = s.grain; i < M * FINE; i += FINE) {
    const p = Math.max(0, s.even + ((s.comb * (sin(i * 540 + c1) + sin(i * 870 - c2))) >> 15) + ((75 * sin(i * 150 + c3)) >> 14)), lit = (LIT[i] * ((p * p) >> 7)) >> 8;
    if (!lit) continue;
    const u = (OUT[i] * len) >> 14, b = (((BOW[i] * q1 + ESS[i] * q2) >> 14) * len) >> 14;
    const px = x + ((c * u - d * b) >> 14) - 128, py = SOURCE + ((d * u + c * b) >> 14) - 128 + f0, X = px >> 8, Y = py >> 8;
    if (X < 0 || Y < 0 || X > W - 2 || Y > R - 4) continue;
    const g = (((((give * LAY[Math.min(2047, mag(side + ((s.turn * u) >> 12)) >> 5)]) >> 12) * lit) >> 8) * SIDE[X]) >> 12, gb = (g * FAR[clip(i + tilt, 0, M * FINE - 1)]) >> 8, ga = g - gb;
    const fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w2 = fy - w3, w1 = fx - w3, w0 = 256 - fx - w2;
    const row = Y + r0 < R ? Y + r0 : Y + r0 - R, o = row * W + X, o2 = row + 1 < R ? o + W : X;
    drop(F, o, ga, gb, w0), drop(F, o + 1, ga, gb, w1), drop(F, o2, ga, gb, w2), drop(F, o2 + 1, ga, gb, w3);
  }
}
function step(s) {
  // a turned knob hurries everything along until the change has climbed the panel, and then the veil takes its time again
  s.rush = Math.max(0, s.rush - 4);
  s.time += (256 + Math.min(384, s.rush) - s.time) >> 4;
  const { F, ph, time } = s, keep = 65536 - ((s.fade * time) >> 8);
  for (let i = 0; i < N; i++) {
    const v = F[i];
    if (v) F[i] = (Math.imul(v & 65535, keep) >>> 16) + (((Math.imul(v >>> 16, keep) >>> 16) << 16) >>> 0);
  }
  for (let k = 0; k < 12; k++) ph[k] = (ph[k] + (PACE[k] >> 8) * (k < 3 ? (s.quick * time) >> 8 : time)) >>> 0;
  // the row that has gone off the top comes back dark at the bottom
  const top = s.up >> 16;
  s.up += (s.rise * time) >> 8;
  if (s.up >> 16 !== top) F.fill(0, top * W, top * W + W);
  if (s.up >> 16 >= R) s.up -= R * 65536;
  s.x = place(s);
  // speeds are in the rod's own slow time, Q8 LEDs and Q12 radians
  s.vx = (((((2608 * cos(ph[0] >>> 16) + 1084 * cos(ph[1] >>> 16) + 2262 * cos(ph[2] >>> 16)) >> 14) * s.reach) >> 14) * s.quick) >> 8;
  s.kick -= Math.floor((s.kick + 219) / 220);
  // it swings one way and then the other: faster while it stands on end, where the veil is thin, than while it lies across, where a quick tip would outrun the light and fold it to a point
  const was = s.a, w = clip(2 * sway(s, 3, cos), -16384, 16384), d = sin(was >>> 16);
  s.turn = ((((((SWING * ((w * (49152 - ((w * w) >> 14))) >> 15)) >> 14) * s.much) >> 8) * (256 + ((HASTE * ((d * d) >> 14)) >> 14))) >> 8) - ((s.flat * sin(was >>> 15)) >> 14) + s.kick;
  const by = ((s.turn * time) >> 8) * 1530;
  s.a = (s.a + by) >>> 0;
  // the rod gives as it is moved: it bows against the light that streams past it, and its ends lag behind the turn
  const a = s.a >>> 16, side = (s.wind * cos(a) - s.vx * sin(a)) >> 14, f1 = clip(-13 * side, -98304, 98304), f2 = clip(-14 * s.turn, -98304, 98304), o1 = s.q1, o2 = s.q2;
  const h1 = (601 * time) >> 8, h2 = (961 * time) >> 8, h3 = (1802 * time) >> 8;
  s.v1 += ((f1 - s.q1) * h3 - s.v1 * h2) >> 16, s.q1 += (s.v1 * h1) >> 16;
  s.v2 += ((f2 - s.q2) * h3 - s.v2 * h2) >> 16, s.q2 += (s.v2 * h1) >> 16;
  const n = 1 + Math.min(7, mag(s.turn) >> 12), part = Math.trunc(by / n); // when it goes fast it is laid down more than once between ticks
  for (let k = 1; k <= n; k++) lay(s, s.ox + Math.trunc(((s.x - s.ox) * k) / n), (was + part * k) >>> 16, (o1 + Math.trunc(((s.q1 - o1) * k) / n)) >> 2, (o2 + Math.trunc(((s.q2 - o2) * k) / n)) >> 2, n);
  s.ox = s.x;
}
function hand(s, bend, turn, rise, comb) {
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b), k1 = kn(bend, -256, 256), k2 = kn(turn, 0, 1024), k3 = kn(rise, -256, 256), k4 = kn(comb, -256, 256);
  if (k1 !== s.k1 || k2 !== s.k2 || k3 !== s.k3 || k4 !== s.k4) s.k1 = k1, s.k2 = k2, s.k3 = k3, s.k4 = k4, s.rush = 900;
  s.reach = 5300 + ((k1 * (k1 < 0 ? 4700 : 1900)) >> 8);
  s.quick = 490 + ((k1 * (k1 < 0 ? 414 : 420)) >> 8);
  s.wide = 190 - ((k1 * (k1 < 0 ? 40 : 65)) >> 8);
  s.much = k2 < 512 ? 40 + ((k2 * 216) >> 9) : 256 + (((k2 - 512) * 480) >> 9);
  s.flat = k2 < 512 ? 300 + (((512 - k2) * 1200) >> 9) : (300 * (1024 - k2)) >> 9;
  s.rise = RISES + ((k3 * (k3 < 0 ? 5700 : 11000)) >> 8);
  s.wind = (s.rise * 27) >> 6;
  s.fade = 12 + ((s.rise * 7) >> 10); // the veil fades over the same height however fast it climbs
  // smooth cloth, then pleats, then threads
  s.even = 191 - ((k4 * (k4 < 0 ? 40 : 125)) >> 8);
  s.comb = 80 + ((k4 * (k4 < 0 ? 80 : 215)) >> 8);
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (first) params.st = { F: new Uint32Array(N), ph: new Uint32Array(12), acc: 0, up: 0, a: 0, x: 0, ox: 0, vx: 0, turn: 0, kick: 0, q1: 0, q2: 0, v1: 0, v2: 0, grain: 0, k1: 0, k2: 0, k3: 0, k4: 0, rush: 0, time: 256, reach: 0, quick: 0, wide: 0, flat: 0, much: 256, rise: 0, wind: 0, fade: 0, even: 0, comb: 0 };
  const s = params.st;
  if (first) {
    // the light it opens with was laid at the opening's knobs
    hand(s, 0, 2, 0, 0.06), s.rush = 0;
    for (let k = 0; k < 12; k++) s.ph[k] = rnd32();
    s.a = rnd32();
    s.ox = s.x = place(s);
    for (let i = 0; i < 900; i++) step(s);
  }
  hand(s, kv[0], kv[1], kv[2], kv[3]);
  if (input && input.btnPressed && input.btnPressed[0]) s.kick = 8000, s.rush = 900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const { F, up } = params.st, f = (up & 65535) >> 8, e = 256 - f;
  let p = (up >> 16) * W;
  for (let y = 0; y < H; y++) {
    const q = p + W < N ? p + W : 0; // the light climbs by less than an LED at a time, so each LED sees two rows of it
    // and a little of its neighbours on both sides, so that a bright edge runs smoothly
    let a0 = 0, b0 = 0, a1 = 0, b1 = 0;
    for (let x = 0; x <= W; x++) {
      const v = x < W ? F[p + x] : 0, z = x < W ? F[q + x] : 0;
      if (!v && !z && !a0 && !b0 && !a1 && !b1) continue;
      const a2 = ((v & 65535) * e + (z & 65535) * f) >> 8, b2 = ((v >>> 16) * e + (z >>> 16) * f) >> 8;
      const b = (b0 + b1 * 2 + b2) >> 2, n = ((a0 + a1 * 2 + a2) >> 2) + b;
      a0 = a1, b0 = b1, a1 = a2, b1 = b2;
      if (n < 120 || !x) continue;
      const c = TINT[Math.floor((b * 32) / n) * 256 + SEEN[Math.min(2047, n >> 3)]];
      display.setPixel(x - 1, y, c >>> 16, (c >> 8) & 255, c & 255);
    }
    p = q;
  }
}
