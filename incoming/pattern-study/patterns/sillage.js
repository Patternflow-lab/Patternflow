// ===== Patternflow pattern =====
// Title:   Sillage
// Family:  light
// Idea:    A rod of light turns slowly in the dark, gold at one end and violet at the other. The rod itself is never seen, only what it leaves: a sheet of light swept out behind it, which folds where the rod turns back and fades from its oldest edge.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 687; light painting with a soft rod, whose two ways of bending are damped springs shaken by its own motion; the light laid down is a power of how fast each part moves sideways, so it gathers on the envelope of the rod's positions, and it decays like a phosphor
// Round:   687
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Turn=0..4, Linger=-1..1, Part=-1..1
//
// Knob 1: Bend. Which way the rod bends as it goes. At -1 its ends lead and it sweeps crescents and rings; near -0.4 it is a straight blade; at 0 its ends lag and it sweeps shells; at 1 it curls into hooks and pleats.
// Knob 2: Turn. How much it turns on its way. At 0 it glides broadside and leaves one long sheet; at 2 it turns over in half a minute; at 4 it wheels, and the sheet closes into rosettes.
// Knob 3: Linger. How long the light stays. At -1 it is a narrow blade with a short wake; at 1 half a minute of folds lie over each other, each laid thinner.
// Knob 4: Part. Where on the rod the light is. At -1 only in the middle, one narrow ribbon; at 0 all along it; at 1 only at the two ends, which wind about each other.
// Buttons: K1 tap swings the rod. It wheels once round and sheds its old light, so the two colours wind into a bright whorl, and then it settles back to its slow turn.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // microseconds, 60 ticks a second
const M = 160, FINE = 4; // places along the rod that lay light, and how many ways they are shifted from tick to tick, so that no grain shows
const LEN = 11200; // half the rod, Q8 LEDs
const FULL = 60000; // 2048 to a unit of light; a place this bright takes no more
// one end of the rod, its middle and the other end; and the same three where the light is hottest
const LOW = [0xe06a28, 0xc83a6c, 0x4a34a8], HOT = [0xffd890, 0xffb0b8, 0xb0a8f0];
// how far the clocks go in a tick, 2^32 to a turn: three each for where the rod is, across and down, and for its turning, and one for its length
const PACE = [1942500, 1190600, 2412600, 1801500, 1229750, 2334250, 1265200, 485400, 1717100, 414600];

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
  const u = Math.floor(((2 * i + 1 - M * FINE) * 16384) / (M * FINE)), s = (u * u) >> 14;
  OUT[i] = u;
  BOW[i] = s - 5406;
  ESS[i] = (s * u) >> 14;
  LIT[i] = ease(((16384 - mag(u)) * 256) >> 12);
  FAR[i] = ease((u + 16384) >> 7);
}
const SIDE = new Int32Array(W); // the light thins toward the two sides of the panel, so that nothing is cut off there
for (let x = 0; x < W; x++) SIDE[x] = ease(((2 * Math.min(x, W - 2 - x) + 1) * 256) / 12 | 0);
const LAY = new Int32Array(2048); // light laid in a second by how fast the rod goes sideways, by eighths of an LED: speed to the three quarters, Q8, 256 at ten LEDs a second
for (let i = 0; i < 2048; i++) { const v = i * 32 + 154; LAY[i] = Math.floor((root(v * (root(v * 16384) >> 1)) * 256) / 2879); }
const RISE = new Uint8Array(2048); // how bright that much light looks, by 256ths of a unit
for (let i = 0, p = 1 << 24; i < 2048; i++) { RISE[i] = Math.min(255, 256 - (p >> 16)); p -= Math.floor((p * 179) / 65536); }
const TINT = new Uint32Array(33 * 256);
for (let f = 0; f <= 32; f++) for (let l = 0; l < 256; l++) {
  const k = f < 16 ? 0 : 1, t = f - 16 * k, e = Math.min(256, (l * (230 + ((56 * l) >> 8))) >> 8), h = (ease(((l - 159) * 256) / 97 | 0) * 230) >> 8;
  let c = 0;
  for (let s = 16; s >= 0; s -= 8) {
    const at = (P) => (((P[k] >> s) & 255) * (16 - t) + ((P[k + 1] >> s) & 255) * t) >> 4;
    c = c * 256 + ((((at(LOW) * e) >> 8) * (256 - h) + at(HOT) * h) >> 8);
  }
  TINT[f * 256 + l] = c;
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// three clocks of one thing, added up: Q14
const sway = (s, k, f) => (128 * f(s.ph[k] >>> 16) + 82 * f(s.ph[k + 1] >>> 16) + 46 * f(s.ph[k + 2] >>> 16)) >> 8;
function lay(s, x, y, a, q1, q2, subs) {
  const c = cos(a), d = sin(a), len = (((LEN * (138 + ((118 * ((d * d) >> 14)) >> 14))) >> 8) * (256 + ((38 * sin(s.ph[9] >>> 16)) >> 14))) >> 8;
  const side = (s.vy * c - s.vx * d) >> 14, give = Math.floor(((((len >> 2) * (256 + (s.kick >> 6))) >> 8) * s.gain) / (10 * subs));
  const { F } = s;
  s.grain = (s.grain + 3) & 3;
  for (let i = s.grain; i < M * FINE; i += FINE) {
    const lit = (LIT[i] * s.part[i]) >> 8;
    if (!lit) continue;
    const u = (OUT[i] * len) >> 14, b = (((BOW[i] * q1 + ESS[i] * q2) >> 14) * len) >> 14;
    const px = x + ((c * u - d * b) >> 14) - 128, py = y + ((d * u + c * b) >> 14) - 128, X = px >> 8, Y = py >> 8;
    if (X < 0 || Y < 0 || X > W - 2 || Y > H - 2) continue;
    const g = (((((give * LAY[Math.min(2047, mag(side + ((s.turn * u) >> 12)) >> 5)]) >> 12) * lit) >> 8) * SIDE[X]) >> 12, gb = (g * FAR[i]) >> 8, ga = g - gb;
    const fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w2 = fy - w3, w1 = fx - w3, w0 = 256 - fx - w2, o = Y * W + X;
    drop(F, o, ga, gb, w0), drop(F, o + 1, ga, gb, w1), drop(F, o + W, ga, gb, w2), drop(F, o + W + 1, ga, gb, w3);
  }
}
function drop(F, o, a, b, w) {
  const v = F[o];
  if ((v & 65535) < FULL && v >>> 16 < FULL) F[o] = v + ((a * w + 128) >> 8) + ((b * w + 128) >> 8) * 65536;
}
function place(s) {
  s.x = 8192 + ((2300 * sway(s, 0, sin)) >> 14), s.y = 16384 + ((11264 * sway(s, 3, sin)) >> 14);
}
function step(s) {
  // a swung rod sheds its old light, so that the whorl shows
  const { F, ph } = s, keep = 65536 - s.fade - (s.kick >> 4);
  for (let i = 0; i < N; i++) { const v = F[i]; if (v) F[i] = (Math.imul(v & 65535, keep) >>> 16) + (((Math.imul(v >>> 16, keep) >>> 16) << 16) >>> 0); }
  for (let k = 0; k < 10; k++) ph[k] = (ph[k] + PACE[k]) >>> 0;
  place(s);
  // speeds are in the rod's own slow time, Q8 LEDs and Q12 radians
  s.vx = (356 * cos(ph[0] >>> 16) + 140 * cos(ph[1] >>> 16) + 159 * cos(ph[2] >>> 16)) >> 14;
  s.vy = (1619 * cos(ph[3] >>> 16) + 706 * cos(ph[4] >>> 16) + 755 * cos(ph[5] >>> 16)) >> 14;
  s.kick -= (s.kick + 90) / 91 | 0;
  s.turn = (((1500 + ((1100 * cos(ph[6] >>> 16) + 500 * cos(ph[7] >>> 16) + 372 * cos(ph[8] >>> 16)) >> 14)) * s.much) >> 8) + s.kick;
  const was = s.a;
  s.a = (s.a + s.turn * 1530) >>> 0;
  // the rod gives as it is moved: it bows against the air ahead of it, and its ends lag behind the turn
  const a = s.a >>> 16, side = (s.vy * cos(a) - s.vx * sin(a)) >> 14, f1 = clip(-((side * s.soft) >> 8) * 13, -98304, 98304), f2 = clip(-((s.turn * s.soft) >> 8) * 14, -98304, 98304), o1 = s.q1, o2 = s.q2;
  s.v1 += ((f1 - s.q1) * 1802 - s.v1 * 961) >> 16, s.q1 += (s.v1 * 601) >> 16;
  s.v2 += ((f2 - s.q2) * 1802 - s.v2 * 961) >> 16, s.q2 += (s.v2 * 601) >> 16;
  const n = 1 + Math.min(7, mag(s.turn) >> 12); // when it goes fast it is laid down more than once between ticks
  const part = Math.trunc((s.turn * 1530) / n);
  for (let k = 1; k <= n; k++) lay(s, s.ox + Math.trunc(((s.x - s.ox) * k) / n), s.oy + Math.trunc(((s.y - s.oy) * k) / n), (was + part * k) >>> 16, (o1 + Math.trunc(((s.q1 - o1) * k) / n)) >> 2, (o2 + Math.trunc(((s.q2 - o2) * k) / n)) >> 2, n);
  s.ox = s.x, s.oy = s.y;
}
function hand(s, bend, turn, linger, part) {
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b), k1 = kn(bend, -256, 256), k2 = kn(turn, 0, 1024), k3 = kn(linger, -256, 256), k4 = kn(part, -256, 256);
  s.soft = 256 + ((k1 * (k1 < 0 ? 700 : 760)) >> 8);
  s.much = k2 < 512 ? 40 + ((k2 * 216) >> 9) : 256 + (((k2 - 512) * 300) >> 9);
  s.fade = 120 - ((k3 * (k3 < 0 ? 300 : 90)) >> 8);
  // the longer the light stays, the more folds lie over each other: each is laid thinner
  s.gain = 256 - ((Math.max(0, k3) * 130) >> 8);
  if (k4 !== s.k4) {
    s.k4 = k4;
    for (let i = 0; i < M * FINE; i++) { const u = mag(OUT[i]) >> 6, e = k4 < 0 ? ease(((150 - u) * 256) / 150 | 0) : ease(((u - 100) * 256) / 110 | 0); s.part[i] = 256 + (((((e * 450) >> 8) - 256) * mag(k4)) >> 8); }
  }
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  if (first) params.st = { F: new Uint32Array(N), ph: new Uint32Array(10), part: new Int32Array(M * FINE), k4: -999, acc: 0, a: 0, x: 0, y: 0, ox: 0, oy: 0, vx: 0, vy: 0, turn: 0, kick: 0, q1: 0, q2: 0, v1: 0, v2: 0, grain: 0, soft: 256, much: 256, fade: 120, gain: 256 };
  const s = params.st;
  if (first) {
    // the light it opens with was laid at the opening's knobs
    hand(s, 0, 2, 0, 0.06);
    for (let k = 0; k < 10; k++) s.ph[k] = rnd32();
    s.a = rnd32();
    place(s);
    s.ox = s.x, s.oy = s.y;
    for (let i = 0; i < 900; i++) step(s);
  }
  hand(s, kv[0], kv[1], kv[2], kv[3]);
  if (input && input.btnPressed && input.btnPressed[0]) s.kick = 31000;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const { F } = params.st;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const v = F[i], b = v >>> 16, n = (v & 65535) + b;
    if (n < 120) continue;
    const c = TINT[((b * 32) / n | 0) * 256 + RISE[Math.min(2047, n >> 3)]];
    display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255);
  }
}
