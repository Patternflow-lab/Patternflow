// ===== Patternflow pattern =====
// Title:   Of Two Minds
// Family:  sim
// Fabric:  fluid
// Idea:    Two inks stand side by side in one stream with a bright seam between them. The seam comes in at the foot of the panel nearly straight, ripples, curls over, and by the time it leaves over the top it has been wound into a whirl. Every LED carries where its water came from, so whatever is printed on the stream is drawn out by the same whirls.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 711
// Round:   711
// ===============================
// @matrix 64x128
// @knobs Print=-1..1, Sway=0..4, Seams=-1..1, Fold=-1..1
// Knob 1: Print. What the stream carries. At 0 one seam between two inks; at -1 bars laid across it, pulled into hooks and tongues; at 1 rows of round drops that the whirls draw out into paisley.
// Knob 2: Sway. How far the seam swings before any whirl has touched it. At 0 it comes in plumb; at 2 it leans a little one way and the other; at 4 it swings from side to side of the panel and goes up folded.
// Knob 3: Seams. At -1 the inks go out and only the seam is left, a thread in the dark; at 0 one seam and two inks; at 1 five or six seams side by side, all wound up together.
// Knob 4: Fold. At -1 the whole stream is wound round the middle of the panel into one slow spiral; at 1 it is folded down the middle and rises as its own mirror image.
// Buttons: K1 tap winds everything up round the middle of the panel and lets it spring back, the other way round each time.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128;
const GW = 35, GH = 67, GN = GW * GH; // the water is worked out at every other LED, with one more place all round
const TICK = 33333; // microseconds, 30 ticks a second
const RISE = 64; // how far the stream goes up in a tick, 128ths of an LED
const MOST = 10; // whirls at a time
const PULL = 37000; // how hard a whirl turns the water round it
const CORE = 14592; // a whirl turns as one piece out to the root of this, 256ths of an LED squared
const START = 317434499; // the opening's chances, always the same
const BEND = [262, 560, 1640, 410]; // the four swings of the seam, 65536 to a turn for each LED of the stream
const NEAR = [[214, 104, 30], [78, 156, 126]], FAR = [[7, 2, 0], [6, 54, 54]], SEAM = [255, 230, 184]; // the two inks beside the seam and far from it, and the seam
const FADE = [61200, 63700]; // how each ink sinks in half an LED, 65536ths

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
const SOFT = new Int32Array(257); // 0 to 256, slow at both ends
for (let i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
const INK = new Uint32Array(128); // the two inks, half an LED apart, the seam between 63 and 64
for (let k = 0; k < 2; k++)
  for (let i = 0, t = 65536; i < 64; i++, t = Math.floor((t * FADE[k]) / 65536)) for (let c = 0; c < 3; c++) INK[k ? 64 + i : 63 - i] |= mix(FAR[k][c], NEAR[k][c], t >> 8) << (16 - c * 8);
const THREAD = new Int32Array(128); // the light round a seam with no ink, a sixteenth of an LED apart
for (let i = 0, t = 65536; i < 128; i++, t = Math.floor((t * 63171) / 65536)) THREAD[i] = t >> 8;
const STEEP = new Int32Array(257); // one over how steep the print is, Q12
for (let i = 0; i <= 256; i++) STEEP[i] = div(1048576, Math.max(256, i * 16));
const OUT = new Int32Array(1200); // the root of a number of quarter LEDs squared, 128ths of an LED
for (let i = 0; i < 1200; i++) OUT[i] = root(i * 4096);
const CURVE = new Int32Array(768); // a curve through three neighbours, Q10, by how far off the middle one in 256ths
for (let i = 0; i < 256; i++) {
  const f = i - 128;
  CURVE[i * 3] = ((f * f - 256 * f) * 6 + (f < 0 ? -f : 0) * 1024) >> 10, CURVE[i * 3 + 2] = ((f * f + 256 * f) * 6 + (f > 0 ? f : 0) * 1024) >> 10; // a quarter of the way to a straight line, so the water does not ring
  CURVE[i * 3 + 1] = 1024 - CURVE[i * 3] - CURVE[i * 3 + 2];
}
const WIND = new Int32Array(GN); // how much of the winding reaches a place, Q14
for (let j = 0, p = 0; j < GH; j++)
  for (let i = 0; i < GW; i++, p++) {
    const X = i * 256 - 256 - 4032, Y = j * 256 - 256 - 8128, r = root(X * X + Y * Y), q = Math.max(0, 16384 - div(r * 128, 74));
    WIND[p] = (q * q) >> 14;
  }

function newState() {
  return {
    A: [0, 1, 2].map(() => new Int16Array(GN)), B: [0, 1, 2].map(() => new Int16Array(GN)), // how far its water has come, across and down, a step ago, now and next
    D: new Int16Array(GN), E: new Int32Array(GN), // the same for the picture, how far from the seam and how far down
    U: new Int32Array(17 * 33), V: new Int32Array(17 * 33), sway: new Int32Array(162),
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
const along = (G, a, k) => (G[a - 1] * CURVE[k] + G[a] * CURVE[k + 1] + G[a + 1] * CURVE[k + 2]) >> 4;
const curve = (G, a, k, m) => along(G, a - GW, k) * CURVE[m] + along(G, a, k) * CURVE[m + 1] + along(G, a + GW, k) * CURVE[m + 2];
// One tick of the stream.
function flow(s) {
  const { U, V, whirl: w } = s;
  for (let i = 0; i < 4; i++) s.ph[i] += BEND[i] * RISE * 512;
  s.bar = (s.bar + 1900) & 131071, s.row = (s.row + 1130) & 131071;
  s.left -= RISE * 32;
  if (s.left <= 0) {
    if (rnd(s) < 205) s.side = -s.side;
    const g = s.side * (2048 + rnd(s) * 20), x = 131072 + seam(s, 19200) * 32 + (rnd(s) - 128) * 320;
    if (w.length < MOST) w.push({ x, y: 614400, g, f: 0, u: 0, v: 0 });
    s.left += 69632 + rnd(s) * 400;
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
    p.x += ((p.u * 179) >> 8) + (((131072 + seam(s, p.y >> 5) * 32 - p.x) * 546) >> 16);
    p.y += (p.v >> 1) - RISE * 32;
    p.f = Math.imul((p.g * SOFT[clip(div(548864 - p.y, 640), 0, 256)]) >> 8, PULL);
  }
  if (w.length && w[0].y < -122880) w.shift();
  // The water takes a step every other tick, most of the panel in one and the rest in the next.
  const [, A, A2] = s.A, [, B, B2] = s.B;
  for (let j = s.half ? 37 : 0; j < (s.half ? 65 : 37); j++) {
    const g = (j >> 1) * 17, up = j & 1 ? 17 : 0, rel = 14 + Math.max(0, j - 52) * 100; // new water comes in at the foot
    for (let i = 0, p = (j + 1) * GW + 1; i < 33; i++, p++) {
      const q = g + (i >> 1), on = i & 1;
      let X = clip(i * 256 - ((U[q] + U[q + on] + U[q + up] + U[q + up + on] + 64) >> 7), 0, 8191), Y = clip(j * 256 - ((V[q] + V[q + on] + V[q + up] + V[q + up + on] + 64) >> 7) + RISE, 0, 16383);
      const n = (Y >> 9) * 17 + (X >> 9), fx = (X & 511) >> 3, fy = (Y & 511) >> 3; // how fast it goes half a step back
      const u0 = U[n] * 64 + (U[n + 1] - U[n]) * fx, u1 = U[n + 17] * 64 + (U[n + 18] - U[n + 17]) * fx, v0 = V[n] * 64 + (V[n + 1] - V[n]) * fx, v1 = V[n + 17] * 64 + (V[n + 18] - V[n + 17]) * fx;
      const du = (u0 + (((u1 - u0) >> 6) * fy) + 512) >> 10, dv = (v0 + (((v1 - v0) >> 6) * fy) + 512) >> 10;
      X = clip(i * 256 - du, 0, 8191) + 128, Y = clip(j * 256 - dv + RISE * 2, 0, 16383) + 128;
      const a = ((Y >> 8) + 1) * GW + (X >> 8) + 1, k = (X & 255) * 3, m = (Y & 255) * 3;
      let t = curve(A, a, k, m);
      A2[p] = ((t - (t >> 12) * rel + 32768) >> 16) - du;
      t = curve(B, a, k, m);
      B2[p] = ((t - (t >> 12) * rel + 32768) >> 16) - dv;
    }
  }
  if (s.half) {
    edges(A2), edges(B2), s.A.push(s.A.shift()), s.B.push(s.B.shift());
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
  const s = params.st, { D, E, sway } = s, { [s.half]: A0, 1: A } = s.A, { [s.half]: B0, 1: B } = s.B, // between two steps the picture is halfway
    [k1, k2, k3, k4] = s.k.map((v) => v >> 8);
  const print = Math.abs(k1), soon = Math.min(256, (print * (520 - print)) >> 8), waves = k1 < 0 ? soon : 0, drops = k1 > 0 ? soon : 0, near = mix(16384, 1664, Math.min(256, print * 3)); // the seam lets go of the far inks first
  const thread = Math.max(0, -k3), many = Math.max(0, k3), round = Math.max(0, -k4), fold = SOFT[clip(((k4 - 15) * 272) >> 8, 0, 256)];
  const curl = SOFT[Math.min(256, (k2 * 160) >> 8)], calm = 256 - curl, shift = 4352 - fold * 17, wide = Math.max(0, (k2 >> 1) - 256), narrow = div(65536, 256 + ((wide * 420) >> 8));
  for (let i = 0; i < 162; i++) {
    const e = (i - 48) * 512;
    sway[i] = seam(s, e) + ((((swing(s, 1, e) * 1700) >> 14) * calm) >> 8) + ((((swing(s, 2, e) * 4096 + swing(s, 3, e) * 896) >> 14) * wide) >> 8);
  }
  const gap = mix(8960, 2432, root(many * 256)), per = div(16777216, gap), join = Math.min(256, many * 4); // from seam to seam
  const half = mix(mix(mix(4000, gap >> 1, join), 1024, waves), 1100, drops); // half of the narrowest thing in the print
  const fine = 176 + ((drops * 130) >> 8); // how narrow the print may get, 128ths of an LED
  const tap = s.tap ? (s.way * ((SOFT[Math.min(256, div(s.tap * 256, 30))] * SOFT[clip(div((126 - s.tap) * 256, 90), 0, 256)]) >> 8) * 100000) >> 8 : 0;
  const wound = tap + ((round * (110100 + ((sin(s.ph[4] >>> 16) * 41943) >> 14))) >> 8), turned = (round * (sin(s.ph[5] >>> 16) * 2)) >> 8, spun = wound !== 0 || turned !== 0, moved = spun || fold > 0;
  const less = (((curl * (256 - ((round * 192) >> 8))) >> 8) * (256 - ((waves * 110) >> 8))) >> 8;
  for (let j = 0; j < 65; j++)
    for (let i = 0, p = (j + 1) * GW + 1; i < 33; i++, p++) {
      let d = i * 256 - 4032, e = j * 256; // where the water here came from, across and down
      if (!moved) d += ((A0[p] + A[p]) * less) >> 9, e += ((B0[p] + B[p]) * less) >> 9;
      else {
        let X = d, Y = e - 8128;
        if (fold) X = Math.abs(X + shift) - shift - fold * 6, Y = shift * 2 - Math.abs(Y - shift * 2) - fold * 4;
        if (spun) {
          const a = (((wound >> 4) * WIND[p]) >> 10) + turned, c = sin(a + 16384), n = sin(a), t = (X * c - Y * n) >> 14;
          Y = (X * n + Y * c) >> 14, X = t;
        }
        const gx = clip(X + 4032, -256, 8447), gy = clip(Y + 8128, -256, 16639), q = ((gy >> 8) + 1) * GW + (gx >> 8) + 1, fx = gx & 255, fy = gy & 255;
        const at = (G0, G) => { // the water at a place between four
          const a0 = G0[q] + G[q], a1 = G0[q + GW] + G[q + GW], m = a0 * 256 + (G0[q + 1] + G[q + 1] - a0) * fx, l = a1 * 256 + (G0[q + GW + 1] + G[q + GW + 1] - a1) * fx;
          return (((m + ((l - m) >> 8) * fy) >> 9) * less) >> 8;
        };
        d = X + at(A0, A), e = Y + 8128 + at(B0, B);
      }
      const i4 = clip((e >> 9) + 48, 0, 160), v = d - sway[i4] - (((sway[i4 + 1] - sway[i4]) * (e & 511)) >> 9);
      const o = wide ? (v * narrow) >> 8 : v; // how far from the seam, before the whirls
      D[p] = o, E[p] = waves ? (e + (sin(((o * 1252) >> 7) + (s.ph[2] >>> 16)) >> 5)) * 32 + s.bar : ((e * 4369) >> 8) + s.row; // and how far along the print
    }
  const fold2 = (t) => ((t &= 131071) < 65536 ? t - 32768 : 98304 - t); // up and down again
  const shape = (v, e) => { // what is printed there, over nought in the one ink and under it in the other
    let o = v;
    if (soon < 256) {
      if (many) o = mix(v, (fold2(((v * per) >> 8) + 32768) * gap) >> 16, join);
      if (!print) return o;
      o = clip(o, -near, near);
    }
    if (waves) return mix(o, fold2(e) >> 5, waves);
    const n = ((((e & 65535) - 32768) * 3840) >> 16) >> 2, h = ((((((v * 5041) >> 8) + ((e >> 16) & 1) * 32768) & 65535) - 32768) * 3328) >> 18;
    return mix(o, 1100 - OUT[Math.min(1199, (n * n + h * h) >> 8)], drops);
  };
  for (let y = 0; y < 64; y++)
    for (let x = 0, p = (y + 1) * GW + 1; x < 32; x++, p++) { // four LEDs at a time
      const v0 = D[p], v1 = D[p + 1], v2 = D[p + GW], v3 = D[p + GW + 1], e0 = E[p], e1 = E[p + 1], e2 = E[p + GW], e3 = E[p + GW + 1];
      const f = [shape(v0, e0), shape((v0 + v1) >> 1, (e0 + e1) >> 1), shape((v0 + v2) >> 1, (e0 + e2) >> 1), shape((v0 + v1 + v2 + v3) >> 2, (e0 + e1 + e2 + e3) >> 2)];
      const gx = Math.abs(f[1] - f[0] + f[3] - f[2]), gy = Math.abs(f[2] - f[0] + f[3] - f[1]), rise = Math.min(256, (gx > gy ? gx + ((gy * 3) >> 3) : gy + ((gx * 3) >> 3)) >> 4), st = STEEP[rise]; // how steep the print is
      const w = (half * st) >> 12, dim = clip((w - fine + 112) * 3, 0, 256), line = (clip(w - 128, 0, 256) * clip((rise - 3) * 32, 0, 256)) >> 8; // too fine a print goes dark, and where it has blurred away there is no seam
      for (let i = 0; i < 4; i++) {
        const v = f[i], away = (Math.abs(v) * st) >> 12, ink = INK[clip((v < 0 ? v + ((v * drops) >> 7) : v) >> 6, -64, 63) + 64]; // how many LEDs from the seam, 128ths
        let r = ink >> 16, g = (ink >> 8) & 255, b = ink & 255;
        if (dim < 256) r = mix(24, r, dim), g = mix(14, g, dim), b = mix(6, b, dim);
        if (away < 173) {
          const t = (Math.min(128, 173 - away) * line) >> 7;
          r = mix(r, SEAM[0], t), g = mix(g, SEAM[1], t), b = mix(b, SEAM[2], t);
        }
        if (thread) {
          const t = mix(256, away < 1024 ? THREAD[away >> 3] : 0, thread);
          r = (r * t) >> 8, g = (g * t) >> 8, b = (b * t) >> 8;
        }
        display.setPixel(x * 2 + (i & 1), y * 2 + (i >> 1), r, g, b);
      }
    }
}
