// ===== Patternflow pattern =====
// Title:   Of Two Minds
// Family:  sim
// Fabric:  fluid
// Idea:    Two inks stand side by side in one stream with a bright seam between them. The seam comes in at the foot of the panel nearly straight, curls over to the left, then to the right, and by the time it leaves over the top it has been wound into scrolls. A lamp up and to the left lights the edges that face it. Every other LED knows where its water came from, so whatever is printed on the stream is drawn out by the same whirls.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 711
// Round:   711
// ===============================
// @matrix 64x128
// @knobs Print=-1..1, Sway=0..4, Seams=-1..1, Turn=-1..1
// Knob 1: Print. What the stream carries. At 0 one seam between two inks; at -1 layers lying across it, turned up into hooks and rolls; at 1 drops of the lighter ink on black, which the whirls draw out into tears and commas.
// Knob 2: Sway. How much the stream turns. At 0 every whirl is let go and one plain ribbon swings up the panel; at 2 the seam curls over; at 4 it also swings from side to side, so it goes up folded into tongues.
// Knob 3: Seams. At -1 the inks go out and only the seam is left, a thread in the dark; at 0 one seam and two inks; at 1 three or four seams side by side, all curled together.
// Knob 4: Turn. How the stream lies. At -1 it is wound round the middle of the panel into one slow spiral; at 1 it is laid on its side, and the seam is a line of breakers rolling in under a dark sky.
// Buttons: K1 tap winds everything up round the middle of the panel and lets it spring back, the other way round each time.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128;
const GW = 35, GH = 67, GN = GW * GH; // the water is worked out at every other LED, with one more place all round
const TICK = 33333; // microseconds, 30 ticks a second
const RISE = 57; // how far the stream goes up in a tick, 128ths of an LED
const MOST = 10; // whirls at a time
const PULL = 36000; // how hard a whirl turns the water round it
const CORE = 14592; // a whirl turns as one piece out to the root of this, 256ths of an LED squared
const START = 1148490991; // the opening's chances, always the same
const BEND = [262, 560, 1640, 410]; // the four swings of the seam, 65536 to a turn for each LED of the stream
const NEAR = [[104, 38, 84], [70, 152, 154]], FAR = [[4, 1, 5], [3, 36, 40]], SEAM = [255, 208, 140]; // the two inks beside the seam and far from it, and the seam
const LOW = 110; // the light a seam keeps when it faces away from the lamp, up and to the left
const FADE = [60600, 61600]; // how each ink sinks in half an LED, 65536ths

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const div = (a, b) => Math.trunc(a / b);
const root = (v) => { // the whole square root
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
};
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
const FINE = new Int32Array(5121); // and four times as fine, to turn every place by
for (let i = 0; i < 5121; i++) FINE[i] = sin(i * 16);
const SOFT = new Int32Array(257); // 0 to 256, slow at both ends
for (let i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
const INK = new Uint32Array(128); // the two inks, half an LED apart, the seam between 63 and 64
for (let k = 0; k < 2; k++)
  for (let i = 0, t = 65536; i < 64; i++, t = Math.floor((t * FADE[k]) / 65536)) for (let c = 0; c < 3; c++) INK[k ? 64 + i : 63 - i] |= mix(FAR[k][c], NEAR[k][c], t >> 8) << (16 - c * 8);
const THREAD = new Int32Array(64); // the light round a seam with no ink, half an LED apart
for (let i = 0, t = 65536; i < 24; i++, t = Math.floor((t * 48900) / 65536)) THREAD[i] = t >> 8;
const STEEP = new Int32Array(257); // one over how steep the print is, Q12
for (let i = 0; i <= 256; i++) STEEP[i] = div(1048576, Math.max(256, i * 16));
const OUT = new Int32Array(1600); // the root of a number of quarter LEDs squared, 128ths of an LED
for (let i = 0; i < 1600; i++) OUT[i] = root(i * 4096);
const CURVE = new Int32Array(768); // what the neighbours on either side count for in a curve through three places, Q10, by how far off the middle one in 256ths
for (let i = 0; i < 256; i++) {
  const f = i - 128;
  CURVE[i * 3] = ((f * f - 256 * f) * 2 + (f < 0 ? -f : 0) * 3072) >> 10, CURVE[i * 3 + 1] = ((f * f + 256 * f) * 2 + (f > 0 ? f : 0) * 3072) >> 10; // three parts of a straight line in four, so the water neither rings nor breaks up where it is wound tight
  CURVE[i * 3 + 2] = f;
}
const zig = (t) => ((t &= 131071) < 65536 ? t - 32768 : 98304 - t); // up and down again
const WIND = new Int32Array(GN); // how much of the winding reaches a place, Q14
for (let j = 0, p = 0; j < GH; j++)
  for (let i = 0; i < GW; i++, p++) {
    const X = i * 256 - 256 - 4032, Y = j * 256 - 256 - 8128, r = root(X * X + Y * Y), q = Math.max(0, 16384 - div(r * 128, 74));
    WIND[p] = (q * q) >> 14;
  }

function newState() {
  return {
    A: [0, 1, 2].map(() => new Int16Array(GN)), B: [0, 1, 2].map(() => new Int16Array(GN)), // how far its water has come, across and down, a step ago, now and next
    P: new Int16Array(GN), Q: new Int16Array(GN), // how far it went in the last step
    F: new Int16Array(GN), // the print, over nought in the one ink and under it in the other
    U: new Int32Array(17 * 33), V: new Int32Array(17 * 33), sway: new Int32Array(162), O: new Int32Array(66), // where the water in the row above came from
    whirl: [], ph: new Uint32Array(6), bar: 0, row: 0, left: 0, side: 1, rng: START, k: new Int32Array(4), want: new Int32Array(4), tap: 0, way: 1, half: 0, acc: 0, fresh: 1,
  };
}
const rnd = (s) => { // xorshift, 0 to 255
  let x = s.rng;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rng = x;
  return (x >>> 8) & 255;
};
const swing = (s, i, e) => sin((s.ph[i] >>> 16) + ((e * BEND[i]) >> 7)); // e is how far down the stream, 128ths of an LED
const seam = (s, e) => (swing(s, 0, e) * 1152 + swing(s, 1, e) * 512) >> 14; // where it lies before any whirl

function edges(G) { // one more place all round, on the slope the water has there
  for (let j = 1, p = GW; j < GH - 1; j++, p += GW) G[p] = 2 * G[p + 1] - G[p + 2], G[p + GW - 1] = 2 * G[p + GW - 2] - G[p + GW - 3];
  for (let i = 0, q = GN - GW; i < GW; i++, q++) G[i] = 2 * G[i + GW] - G[i + 2 * GW], G[q] = 2 * G[q - GW] - G[q - 2 * GW];
}
// One tick of the stream.
function flow(s) {
  const { U, V, P, Q, whirl: w } = s;
  for (let i = 0; i < 4; i++) s.ph[i] += BEND[i] * RISE * 512;
  s.bar = (s.bar + 1900) & 131071, s.row = (s.row + 1130) & 131071;
  s.left -= RISE * 32;
  if (s.left <= 0) {
    s.side = -s.side; // one turns to the left, the next to the right
    const g = s.side * (2048 + rnd(s) * 20), x = 131072 + seam(s, 19200) * 32 + s.side * 16384 + (rnd(s) - 128) * 200;
    if (w.length < MOST) w.push({ x, y: 614400, g, f: 0, u: 0, v: 0 });
    s.left += 65536 + rnd(s) * 512;
  }
  for (const p of w) {
    p.u = p.v = 0;
    for (const q of w) {
      if (p === q) continue;
      const dx = (p.x - q.x) >> 8, dy = (p.y - q.y) >> 8, t = div(q.f, dx * dx + dy * dy + CORE + (CORE >> 1));
      p.u -= (t * dy) >> 8, p.v += (t * dx) >> 8;
    }
  }
  for (const p of w) {
    p.x += ((p.u * 90) >> 8) + (((131072 + seam(s, p.y >> 5) * 32 - p.x) * 546) >> 16);
    p.y += (p.v >> 2) - RISE * 32;
    p.f = Math.imul((p.g * SOFT[clip(div(548864 - p.y, 640), 0, 256)]) >> 8, PULL);
  }
  if (w.length && w[0].y < -122880) w.shift();
  // The water takes a step every other tick, most of the panel in one and the rest in the next.
  const [, A, A2] = s.A, [, B, B2] = s.B;
  for (let j = s.half ? 37 : 0; j < (s.half ? 65 : 37); j++) {
    const rel = 14 + Math.max(0, j - 52) * 100; // new water comes in at the foot
    for (let i = 0, p = (j + 1) * GW + 1; i < 33; i++, p++) {
      let X = clip(i * 256 - (P[p] >> 1), 0, 8191), Y = clip(j * 256 - (Q[p] >> 1) + RISE, 0, 16383);
      const n = (Y >> 9) * 17 + (X >> 9), fx = (X & 511) >> 3, fy = (Y & 511) >> 3; // how fast it goes half a step back
      const u0 = U[n] * 64 + (U[n + 1] - U[n]) * fx, u1 = U[n + 17] * 64 + (U[n + 18] - U[n + 17]) * fx, v0 = V[n] * 64 + (V[n + 1] - V[n]) * fx, v1 = V[n + 17] * 64 + (V[n + 18] - V[n + 17]) * fx;
      const du = (u0 + (((u1 - u0) >> 6) * fy) + 512) >> 10, dv = (v0 + (((v1 - v0) >> 6) * fy) + 512) >> 10;
      P[p] = du, Q[p] = dv;
      X = clip(i * 256 - du, 0, 8191) + 128, Y = clip(j * 256 - dv + RISE * 2, 0, 16383) + 128;
      const a = ((Y >> 8) + 1) * GW + (X >> 8) + 1, k = (X & 255) * 3, m = (Y & 255) * 3, kw = CURVE[k], ke = CURVE[k + 1], kn = CURVE[m], ks = CURVE[m + 1], own = 1024 - kw - ke - kn - ks, slant = CURVE[k + 2] * CURVE[m + 2] >> 8;
      const curve = (G) => {
        const t = G[a] * own + G[a - 1] * kw + G[a + 1] * ke + G[a - GW] * kn + G[a + GW] * ks + (G[a - GW - 1] + G[a + GW + 1] - G[a - GW + 1] - G[a + GW - 1]) * slant;
        return (t - (t >> 12) * rel + 512) >> 10;
      };
      A2[p] = curve(A) - du, B2[p] = curve(B) - dv;
    }
  }
  if (s.half) {
    edges(A2), edges(B2), s.A.push(s.A.shift()), s.B.push(s.B.shift());
    for (let p = 0; p < GN; p++) s.A[2][p] = (A[p] + A2[p]) >> 1, s.B[2][p] = (B[p] + B2[p]) >> 1; // the picture is halfway between two steps
    U.fill(0), V.fill(0); // and how fast it goes in the next step
    for (const p of w) {
      if (!p.f) continue;
      const px = p.x >> 8, py = p.y >> 8;
      for (let j = 0, q = 0; j < 33; j++) {
        const dy = j * 64 - py, dd = dy * dy + CORE;
        for (let i = 0; i < 17; i++, q++) {
          const dx = i * 64 - px, t = div(p.f, dx * dx + dd);
          U[q] -= (t * dy) >> 8, V[q] += (t * dx) >> 8;
        }
      }
    }
  }
  s.half ^= 1;
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += ((s.want[i] - s.k[i]) * 90) >> 8;
  s.ph[4] += 4785000, s.ph[5] += 1253000;
  if (s.tap && ++s.tap > 126) s.tap = 0;
  flow(s);
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256) * 256;
  if (s.fresh) {
    s.fresh = 0;
    for (let i = 0; i < 6; i++) s.ph[i] = (rnd(s) << 24) >>> 0;
    for (let i = 0; i < 330; i++) flow(s); // the panel opens full
    s.rng = (s.rng ^ Math.floor(Math.random() * 4294967296)) | 1;
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1, s.way = -s.way;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { F, O, sway } = s, A = s.A[s.half ? 1 : 2], B = s.B[s.half ? 1 : 2], [k1, k2, k3, k4] = s.k.map((v) => v >> 8);
  const print = Math.abs(k1), soon = Math.min(256, (print * (520 - print)) >> 8), waves = k1 < 0 ? soon : 0, drops = k1 > 0 ? soon : 0, near = mix(16384, 1664, Math.min(256, print * 3)); // the seam lets go of the far inks first
  const thread = Math.max(0, -k3), many = Math.max(0, k3), round = Math.max(0, -k4), lie = SOFT[clip(((k4 - 15) * 272) >> 8, 0, 256)];
  const curl = SOFT[Math.min(256, (k2 * 160) >> 8)], calm = 256 - curl, wide = Math.max(0, (k2 >> 1) - 256), narrow = div(65536, 256 + ((wide * 420) >> 8));
  for (let i = 0; i < 162; i++) {
    const e = (i - 48) * 512;
    sway[i] = seam(s, e) + ((((swing(s, 1, e) * 1700) >> 14) * calm) >> 8) + ((((swing(s, 2, e) * 4096 + swing(s, 3, e) * 896) >> 14) * wide) >> 8);
  }
  const gap = mix(8960, 2432, root(many * 256)), per = div(16777216, gap), join = Math.min(256, many * 4); // from seam to seam
  const half = mix(mix(mix(1800, gap >> 1, join), 1024, waves), 1100, drops); // half of the narrowest thing in the print
  const lost = ((Math.max(join, waves) * (256 - drops)) >> 8) - drops; // and which ink closes over what is too fine
  const fine = 176 + ((drops * 130) >> 8); // how narrow the print may get, 128ths of an LED
  const tap = s.tap ? (s.way * ((SOFT[Math.min(256, div(s.tap * 256, 30))] * SOFT[clip(div((126 - s.tap) * 256, 90), 0, 256)]) >> 8) * 100000) >> 8 : 0;
  const wound = tap + ((((round * (256 - ((soon * 130) >> 8))) >> 8) * (110100 + ((sin(s.ph[4] >>> 16) * 41943) >> 14))) >> 8), turned = ((round * (sin(s.ph[5] >>> 16) * 2)) >> 8) - lie * 64, moved = wound !== 0 || turned !== 0;
  const less = (((curl * (256 - ((round * 192) >> 8))) >> 8) * (256 - ((waves * 110) >> 8))) >> 8;
  for (let j = 0; j < 65; j++)
    for (let i = 0, p = (j + 1) * GW + 1; i < 33; i++, p++) {
      let d = i * 256 - 4032, e = j * 256; // where the water here came from, across and down
      if (!moved) d += (A[p] * less) >> 8, e += (B[p] * less) >> 8;
      else {
        const a = (((((wound >> 4) * WIND[p]) >> 10) + turned) >> 4) & 4095, c = FINE[a + 1024], n = FINE[a], r = e - 8128, X = (d * c - r * n) >> 14, Y = (d * n + r * c) >> 14;
        const gx = clip(X + 4032, -256, 8447), gy = clip(Y + 8128, -256, 16639), q = ((gy >> 8) + 1) * GW + (gx >> 8) + 1, fx = gx & 255, fy = gy & 255;
        const at = (G) => { // the water at a place between four
          const m = G[q] * 256 + (G[q + GW] - G[q]) * fy, l = G[q + 1] * 256 + (G[q + GW + 1] - G[q + 1]) * fy;
          return (((m + ((l - m) >> 8) * fx) >> 8) * less) >> 8;
        };
        d = X + at(A), e = Y + 8128 + at(B);
      }
      const i4 = clip((e >> 9) + 48, 0, 160), v = d - sway[i4] - (((sway[i4 + 1] - sway[i4]) * (e & 511)) >> 9);
      const o = wide ? (v * narrow) >> 8 : v; // how far from the seam, before the whirls
      let f = o, thin = 0;
      if (many || print) { // drawn out too fine a print goes away, instead of breaking up
        const l = i ? i - 1 : 0;
        if (!j) O[i] = o, O[i + 33] = e;
        thin = (clip(Math.max(Math.abs(o - O[l]), Math.abs(e - O[l + 33]), Math.abs(o - O[i]), Math.abs(e - O[i + 33])) - 480, 0, 2048) * lost) >> 8;
        O[i] = o, O[i + 33] = e;
      }
      if (soon < 256) {
        if (many) f = mix(o, (zig(((o * per) >> 8) + 32768) * gap) >> 16, join);
        if (print) f = clip(f, -near, near);
      }
      if (waves) f = mix(f, zig((e + (sin(((o * 1252) >> 7) + (s.ph[2] >>> 16)) >> 5)) * 32 + s.bar) >> 5, waves);
      if (drops) {
        const t = ((e * 3641) >> 8) + s.row, n = (((t & 65535) - 32768) * 4608) >> 18, h = (((o * 16 + ((t >> 16) & 1) * 32768) & 65535) - 32768) >> 6;
        f = mix(f, 1184 - OUT[Math.min(1599, (n * n + h * h) >> 8)], drops);
      }
      F[p] = clip(f + thin, -32000, 32000);
    }
  const dye = INK.map((c, i) => { // the inks for this frame, only a glow by the seam when they go out, and what the panel would not show is black
    const n = i < 64 ? 63 - i : i - 64, c2 = i < 64 ? INK[63 - Math.min(63, n + ((n * drops) >> 7))] : c, t = mix(256, THREAD[n], thread);
    const r = ((c2 >> 16) * t) >> 8, g = (((c2 >> 8) & 255) * t) >> 8, b = ((c2 & 255) * t) >> 8;
    return Math.max(r, g, b) < 14 ? 0 : (r << 16) | (g << 8) | b;
  });
  for (let y = 0; y < 64; y++)
    for (let x = 0, p = (y + 1) * GW + 1; x < 32; x++, p++) { // four LEDs at a time
      const v0 = F[p], v1 = F[p + 1], v2 = F[p + GW], v3 = F[p + GW + 1], f = [v0, (v0 + v1) >> 1, (v0 + v2) >> 1, (v0 + v1 + v2 + v3) >> 2];
      const gx = f[1] - f[0] + f[3] - f[2], gy = f[2] - f[0] + f[3] - f[1], ax = Math.abs(gx), ay = Math.abs(gy), rise = Math.min(256, (Math.max(ax, ay) + ((Math.min(ax, ay) * 3) >> 3)) >> 4), st = STEEP[rise]; // how steep the print is
      const w = (half * st) >> 12, dim = Math.min(v0, v1, v2, v3) > 0 || Math.max(v0, v1, v2, v3) < 0 ? 256 : clip((w - fine + 128) * 2, 0, 256), lit = clip(LOW + (((((gx * 115 + gy * 230) >> 8) * st) >> 12) * (256 - LOW) >> 8), LOW >> 1, 256), line = (((clip(w - fine - 40, 0, 256) * clip((rise - 2) * 64, 0, 256)) >> 8) * lit) >> 8; // too fine a print goes dark, and where it has blurred away there is no seam
      for (let i = 0; i < 4; i++) {
        const ink = dye[clip(f[i] >> 6, -64, 63) + 64], t = (clip(173 - ((Math.abs(f[i]) * st) >> 12), 0, 128) * line) >> 7; // how many LEDs from the seam, 128ths
        display.setPixel(x * 2 + (i & 1), y * 2 + (i >> 1), mix(((ink >> 16) * dim) >> 8, SEAM[0], t), mix((((ink >> 8) & 255) * dim) >> 8, SEAM[1], t), mix(((ink & 255) * dim) >> 8, SEAM[2], t));
      }
    }
}
