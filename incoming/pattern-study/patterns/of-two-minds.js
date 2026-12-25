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
const W = 64, H = 128, N = W * H;
const TICK = 33333; // microseconds, 30 ticks a second
const RISE = 73; // how far the stream goes up in a tick, 128ths of an LED
const MOST = 10; // whirls at a time
const PULL = 34940; // how hard a whirl turns the water round it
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
const INK = [new Uint32Array(64), new Uint32Array(64)]; // each ink from the seam outwards, half an LED apart
for (let k = 0; k < 2; k++)
  for (let i = 0, t = 65536; i < 64; i++, t = Math.floor((t * FADE[k]) / 65536)) for (let c = 0; c < 3; c++) INK[k][i] |= mix(FAR[k][c], NEAR[k][c], t >> 8) << (16 - c * 8);
const THREAD = new Int32Array(128); // the light round a seam with no ink, a sixteenth of an LED apart
for (let i = 0, t = 65536; i < 128; i++, t = Math.floor((t * 63171) / 65536)) THREAD[i] = t >> 8;
const STEEP = new Int32Array(257); // one over how steep the print is, Q12
for (let i = 0; i <= 256; i++) STEEP[i] = div(1048576, Math.max(256, i * 16));
const OUT = new Int32Array(1200); // the root of a number of quarter LEDs squared, 128ths of an LED
for (let i = 0; i < 1200; i++) OUT[i] = root(i * 4096);
const WIND = new Int32Array(2600); // how much of the winding reaches a place, by two LEDs squared, Q14
for (let i = 0; i < 2600; i++) {
  const q = Math.max(0, 16384 - div(root(i * 32768) * 128, 74));
  WIND[i] = (q * q) >> 14;
}

function newState() {
  return {
    A: new Int16Array(N), B: new Int16Array(N), A2: new Int16Array(N), B2: new Int16Array(N), F: new Int16Array(N), // how far its water has come, across and down, and the print
    U: new Int32Array(17 * 33), V: new Int32Array(17 * 33), C: new Int32Array(2600), S: new Int32Array(2600), sway: new Int32Array(385),
    whirl: [], ph: new Uint32Array(6), bar: 0, row: 0, left: 0, side: 1, rng: START, k: new Int32Array(4), want: new Int32Array(4), tap: 0, way: 1, acc: 0, fresh: 1,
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

// One tick of the stream.
function flow(s) {
  const { U, V, whirl: w } = s;
  for (let i = 0; i < 4; i++) s.ph[i] += BEND[i] * RISE * 512;
  s.bar = (s.bar + 2875) & 131071, s.row = (s.row + 1437) & 131071;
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
  U.fill(0), V.fill(0);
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
  const { A, B, A2, B2 } = s;
  for (let y = 0, p = 0; y < H; y++) {
    const j = (y >> 2) * 17, g = y & 3, rel = 7 + Math.max(0, y - 104) * 25; // new water comes in at the foot
    for (let x = 0; x < W; x++, p++) {
      const q = j + (x >> 2), f = x & 3;
      const u0 = U[q] + (((U[q + 17] - U[q]) * g) >> 2), u1 = U[q + 1] + (((U[q + 18] - U[q + 1]) * g) >> 2), v0 = V[q] + (((V[q + 17] - V[q]) * g) >> 2), v1 = V[q + 1] + (((V[q + 18] - V[q + 1]) * g) >> 2);
      const du = (u0 + (((u1 - u0) * f) >> 2) + 16) >> 5, dv = (v0 + (((v1 - v0) * f) >> 2) + 16) >> 5;
      const X = clip(x * 128 - du, 0, 8063), Y = clip(y * 128 - dv + RISE, 0, 16255), a = (Y >> 7) * W + (X >> 7), fx = X & 127, fy = Y & 127;
      let t = A[a] * 128 + (A[a + 1] - A[a]) * fx, m = t * 128 + (A[a + W] * 128 + (A[a + W + 1] - A[a + W]) * fx - t) * fy;
      A2[p] = ((m - (((m >> 8) * rel) >> 4) + 8192) >> 14) - du;
      t = B[a] * 128 + (B[a + 1] - B[a]) * fx, m = t * 128 + (B[a + W] * 128 + (B[a + W + 1] - B[a + W]) * fx - t) * fy;
      B2[p] = ((m - (((m >> 8) * rel) >> 4) + 8192) >> 14) - dv;
    }
  }
  s.A = A2, s.B = B2, s.A2 = A, s.B2 = B;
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
    for (let i = 0; i < 300; i++) flow(s); // the panel opens full
    s.rng = (s.rng ^ Math.floor(Math.random() * 4294967296)) | 1;
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1, s.way = -s.way;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { A, B, F, C, S, sway } = s, [k1, k2, k3, k4] = s.k.map((v) => v >> 8);
  const print = Math.abs(k1), soon = (print * (512 - print)) >> 8, bars = k1 < 0 ? soon : 0, drops = k1 > 0 ? soon : 0, near = mix(16384, 1664, Math.min(256, print * 3)); // the seam lets go of the far inks first
  const thread = Math.max(0, -k3), many = Math.max(0, k3), round = Math.max(0, -k4), fold = clip(((k4 - 15) * 272) >> 8, 0, 256);
  const lean = Math.min(256, k2 >> 1), wide = Math.max(0, (k2 >> 1) - 256), narrow = div(65536, 256 + ((wide * 420) >> 8));
  for (let i = 0; i <= 384; i++) {
    const e = (i - 128) * 128;
    sway[i] = (seam(s, e) * lean + ((swing(s, 2, e) * 4096 + swing(s, 3, e) * 896) >> 14) * wide) >> 8;
  }
  const gap = mix(8960, 1664, root(many * 256)), per = div(16777216, gap), join = Math.min(256, many * 4); // from seam to seam
  const half = mix(mix(mix(4000, gap >> 1, join), 832, bars), 1050, drops); // half of the narrowest thing in the print
  const less = 256 - ((round * 192) >> 8), shift = 4096 - fold * 16; // where it is folded
  const tap = s.tap ? (s.way * ((SOFT[Math.min(256, div(s.tap * 256, 30))] * SOFT[clip(div((126 - s.tap) * 256, 90), 0, 256)]) >> 8) * 130000) >> 8 : 0;
  const wound = tap + ((round * (110100 + ((sin(s.ph[4] >>> 16) * 41943) >> 14))) >> 8), turned = (round * (sin(s.ph[5] >>> 16) * 2)) >> 8, moved = wound !== 0 || turned !== 0 || fold > 0;
  if (moved)
    for (let i = 0; i < 2600; i++) {
      const a = (((wound >> 4) * WIND[i]) >> 10) + turned;
      C[i] = sin(a + 16384), S[i] = sin(a);
    }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      let e, d; // where the water here came from, down and across
      if (!moved) d = x * 128 - 4032 + A[p], e = y * 128 + B[p];
      else {
        let X = x * 128 - 4032, Y = y * 128 - 8128;
        if (fold) X = Math.abs(X + shift) - shift - fold * 8;
        const r = ((X >> 3) * (X >> 3) + (Y >> 3) * (Y >> 3)) >> 9, t = (X * C[r] - Y * S[r]) >> 14;
        Y = (X * S[r] + Y * C[r]) >> 14, X = t;
        const gx = clip(X + 4032, 0, 8063), gy = clip(Y + 8128, 0, 16255), a = (gy >> 7) * W + (gx >> 7), fx = gx & 127, fy = gy & 127;
        let m = A[a] * 128 + (A[a + 1] - A[a]) * fx;
        d = X + ((((m * 128 + (A[a + W] * 128 + (A[a + W + 1] - A[a + W]) * fx - m) * fy) >> 14) * less) >> 8);
        m = B[a] * 128 + (B[a + 1] - B[a]) * fx;
        e = Y + 8128 + ((((m * 128 + (B[a + W] * 128 + (B[a + W + 1] - B[a + W]) * fx - m) * fy) >> 14) * less) >> 8);
      }
      const i = clip((e >> 7) + 128, 0, 383), l = sway[i] + (((sway[i + 1] - sway[i]) * (e & 127)) >> 7);
      let v = d - l; // how far from the seam, before the whirls
      if (wide) v = (v * narrow) >> 8;
      if (many) {
        const t = (((v * per) >> 8) + 32768) & 131071;
        v = mix(v, ((t < 65536 ? t - 32768 : 98304 - t) * gap) >> 16, join);
      }
      if (print) v = clip(v, -near, near);
      if (bars) {
        const o = wide ? e + ((((sin(((d * 1252) >> 7) + (s.ph[2] >>> 16)) * 1152) >> 14) * wide) >> 8) : e, t = (((o * 10082) >> 8) + s.bar) & 131071;
        v = mix(v, ((t < 65536 ? t - 32768 : 98304 - t) * 1664) >> 16, bars);
      }
      if (drops) {
        const t = ((e * 5041) >> 8) + s.row, n = ((((t & 65535) - 32768) * 3328) >> 16) >> 2, h = ((((((d - (l >> 1)) * 5958) >> 8) + ((t >> 16) & 1) * 32768) & 65535) - 32768) * 2816 >> 18;
        v = mix(v, 1050 - OUT[(n * n + h * h) >> 8], drops);
      }
      F[p] = clip(v, -32000, 32000);
    }
  for (let y = 0, p = 0; y < H; y++) {
    const up = y ? -W : 0, dn = y < H - 1 ? W : 0, ty = y && dn ? 1 : 2;
    for (let x = 0; x < W; x++, p++) {
      const v = F[p], n = v < 0 ? -v : v, gx = Math.abs(F[p + (x < W - 1 ? 1 : 0)] - F[p - (x ? 1 : 0)]) * (x && x < W - 1 ? 1 : 2), gy = Math.abs(F[p + dn] - F[p + up]) * ty;
      const rise = Math.min(256, (gx > gy ? gx + ((gy * 3) >> 3) : gy + ((gx * 3) >> 3)) >> 4), st = STEEP[rise], away = (n * st) >> 12; // how many LEDs from the edge, 128ths
      const c = INK[v > 0 ? 1 : 0][Math.min(63, v > 0 ? n >> 6 : (n + ((n * drops) >> 7)) >> 6)];
      let r = c >> 16, g = (c >> 8) & 255, b = c & 255;
      const w = (half * st) >> 12; // half the width of what is printed here
      if (w < 176) { // too fine a print goes dark
        const l = clip((w - 64) * 3, 0, 256);
        r = mix(24, r, l), g = mix(14, g, l), b = mix(6, b, l);
      }
      if (away < 173) {
        const l = (((Math.min(128, 173 - away) * clip(w - 128, 0, 256)) >> 7) * clip((rise - 3) * 32, 0, 256)) >> 8; // where the print has blurred away there is no seam
        r = mix(r, SEAM[0], l), g = mix(g, SEAM[1], l), b = mix(b, SEAM[2], l);
      }
      if (thread) {
        const l = mix(256, away < 1024 ? THREAD[away >> 3] : 0, thread);
        r = (r * l) >> 8, g = (g * l) >> 8, b = (b * l) >> 8;
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
