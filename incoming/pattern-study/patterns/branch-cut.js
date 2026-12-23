// ===== Patternflow pattern =====
// Title:   Branch Cut
// Family:  sim
// Idea:    One sheet of light, folded in the dark. It is brightest along a clean edge and falls away from it slowly to nothing, and every edge begins at a point where the light turns once around itself; the points drift, the edges swing round them, and the folds open, close over and part.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 683; the angle of a complex Ginzburg-Landau field on 40 by 72 cells, read as light that jumps where the angle comes full circle
// Round:   683
// ===============================
// @matrix 64x128
// @knobs Folds=-1..1, Wind=0..4, Lean=-1..1, Reach=-1..1
//
// Knob 1: Folds. How many times the light folds in one turn round a point.
// Knob 2: Wind. How far the edges curl round the points they begin at.
// Knob 3: Lean. Which way the folds lie.
// Knob 4: Reach. How far the light reaches from its edge.
// Buttons: K1 tap winds every edge into a spiral round its point, and it unwinds again.

const W = 64, H = 128;
const X = 40, Y = 72, N = X * Y; // the field, two LEDs to a cell, four cells past the panel on every side
const ONE = 16384;
const TICK = 33333; // microseconds
const NP = 5; // points the light turns round, at most
const SWAY = 260, TAP = 60;
const RAMP = [0x000000, 0x000e22, 0x002c4a, 0x04686e, 0x46b07e, 0xc8e08c, 0xfff6d2];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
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
const ATAN = new Int32Array(1025); // an eighth of a turn, 8192, by the slope in 1024ths
for (let i = 0; i <= 1024; i++) ATAN[i] = Math.floor((Math.atan(i / 1024) * 65536) / (2 * Math.PI) + 0.5);
// the angle of (a, b), 65536 to a turn
function angle(a, b) {
  const p = a < 0 ? -a : a, q = b < 0 ? -b : b;
  let t = p >= q ? (p ? ATAN[Math.floor((q * 1024) / p)] : 0) : 16384 - ATAN[Math.floor((p * 1024) / q)];
  if (a < 0) t = 32768 - t;
  return (b < 0 ? -t : t) & 65535;
}
const wrap = (d) => (d << 16) >> 16; // the short way round

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return (r >>> 8) % n;
}
const RATE = [2600000, 1900000, 3300000, 2300000, 1500000, 2900000, 2100000, 1700000, 1300000, 3100000]; // the slow clocks, 2^32 to a turn
const HX = [0, 0, 0, 0, 0], HY = [-13, 13, 0, -25, 25]; // where each point is at home, in cells from the middle
const FROM = [0, 0, 1, -1, 1]; // the side it comes in from

function newState() {
  return { rs: 1, acc: 0, a: new Int16Array(N), b: new Int16Array(N), c: new Int16Array(N), d: new Int16Array(N), ph: new Uint32Array(10), px: new Int32Array(NP), py: new Int32Array(NP), tx: new Int32Array(NP), ty: new Int32Array(NP), turn: 0, k1: 0, k2: 0, k3: 0, k4: 999, wind: 0, tap: 0, LUT: new Uint32Array(1025), EX: new Int32Array(X), P: [0, 0].map(() => new Int32Array(33)), S: [0, 0].map(() => new Int32Array(33)) };
}
// where the points want to be, 256ths of a cell: each wanders about its home, and K1 brings them in from the sides one after another
function wish(s) {
  const { ph, tx, ty, k1 } = s, lone = k1 < 0 ? -k1 : 0;
  for (let n = 0; n < NP; n++) {
    const u = sin((ph[n] >>> 16) + n * 17000) * 5 + sin((ph[n + 5] >>> 16) + n * 9000) * 4, v = sin((ph[n + 3] >>> 16) + n * 23000) * 5 + sin((ph[(n + 7) % 10] >>> 16) + n * 31000) * 5;
    tx[n] = X * 128 - 128 + (u >> 6);
    ty[n] = Y * 128 - 128 + HY[n] * 256 + (v >> 6);
  }
  ty[0] += (lone * 13), ty[1] += lone * 56; // alone, the first one takes the middle and the second one leaves below
  for (let n = 2; n < NP; n++) { const out = clip(256 * (n - 1) - k1 * 3, 0, 256); tx[n] += FROM[n] * out * 44; }
}
// the angle at a cell, were the points alone in the world
function about(s, x, y) {
  let t = 0;
  for (let n = 0; n < NP; n++) t += angle(x * 256 - s.px[n], y * 256 - s.py[n]);
  return t & 65535;
}
function step(s) {
  const { a, b, c, d, ph, px, py, tx, ty, EX } = s;
  for (let i = 0; i < 10; i++) ph[i] = ph[i] + RATE[i];
  wish(s);
  for (let n = 0; n < NP; n++) px[n] += clip(tx[n] - px[n], -200, 200), py[n] += clip(ty[n] - py[n], -200, 200);
  for (let y = 0; y < Y; y++) for (let x = 0, i = y * X, on = y > 0 && y < Y - 1; x < X; x++, i++) {
    if (!on || x < 1 || x > X - 2) { const t = about(s, x, y); c[i] = sin(t + 16384), d[i] = sin(t); continue; }
    const p = a[i], q = b[i], m = ONE - ((p * p + q * q) >> 14); // how far short of full
    const lp = a[i - 1] + a[i + 1] + a[i - X] + a[i + X] - 4 * p, lq = b[i - 1] + b[i + 1] + b[i - X] + b[i + X] - 4 * q;
    const f = (m * 1640) >> 14, w = (f * s.wind) >> 8;
    c[i] = clip(p + ((lp * 3277 + f * p - w * q + 8192) >> 14), -32000, 32000);
    d[i] = clip(q + ((lq * 3277 + f * q + w * p + 8192) >> 14), -32000, 32000);
  }
  if (s.tap > 0) s.tap--;
  for (let n = 0; n < NP; n++) {
    // the light is held down at each point, so the turn in it stays there
    const cx = (px[n] + 128) >> 8, cy = (py[n] + 128) >> 8;
    for (let y = Math.max(1, cy - 2); y <= Math.min(Y - 2, cy + 2); y++) for (let x = Math.max(1, cx - 2); x <= Math.min(X - 2, cx + 2); x++) {
      const u = x * 256 - px[n], v = y * 256 - py[n], r = (u * u + v * v) >> 8, k = 1024 - r; // out to two cells
      if (k > 0) { const i = y * X + x; c[i] -= (c[i] * k) >> 12, d[i] -= (d[i] * k) >> 12; }
    }
    // and turned about it, a little one way and the other, and hard for a moment after a tap
    const g = ((sin((ph[(n * 3 + 2) % 10] >>> 16) + n * 11000) * SWAY) >> 14) + (s.tap ? s.tap * TAP : 0);
    if (px[n] < -2560 || px[n] > (X + 10) * 256) continue;
    const x0 = Math.max(1, (px[n] - 2600) >> 8), x1 = Math.min(X - 2, (px[n] + 2600) >> 8), y0 = Math.max(1, (py[n] - 3600) >> 8), y1 = Math.min(Y - 2, (py[n] + 3600) >> 8);
    for (let x = x0; x <= x1; x++) { const u = x * 256 - px[n]; EX[x] = Math.max(0, 16384 - ((u * u) * 5 >> 11)); }
    for (let y = y0; y <= y1; y++) {
      const v = y * 256 - py[n], e = (g * Math.max(0, 16384 - ((v * v) >> 10))) >> 14;
      if (e) for (let x = x0, i = y * X + x0; x <= x1; x++, i++) { const w = (e * EX[x]) >> 14, p = c[i], q = d[i]; c[i] = clip(p - ((w * q + 8192) >> 14), -32000, 32000), d[i] = clip(q + ((w * p + 8192) >> 14), -32000, 32000); }
    }
  }
  s.a = c, s.b = d, s.c = a, s.d = b;
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  const k1 = kn(kv[0], -256, 256), k4 = kn(kv[3], -256, 256);
  s.k2 = kn(kv[1], 0, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.wind = s.k2 >> 2;
  s.k1 = k1;
  if (k4 !== s.k4) {
    s.k4 = k4;
    const reach = 680 + ((k4 * 330) >> 8); // how much of a fold is lit, in 1024ths
    for (let i = 0; i <= 1024; i++) {
      const u = i >= reach ? 0 : Math.floor(((reach - i) * 1536) / reach), l = Math.floor((u * u) / 1536); // 0 to 1536
      const k = Math.min(5, l >> 8), f = l - (k << 8), A = RAMP[k], B = RAMP[k + 1];
      let c = 0;
      for (let j = 16; j >= 0; j -= 8) { const p = (A >> j) & 255, q = (B >> j) & 255; c = c * 256 + p + (((q - p) * f) >> 8); }
      s.LUT[i] = c;
    }
  }
  if (first) {
    s.rs = rnd32() || 1;
    for (let i = 0; i < 10; i++) s.ph[i] = rnd(s, 65536) * 65536;
    s.turn = rnd(s, 65536) * 16;
    wish(s);
    for (let n = 0; n < NP; n++) s.px[n] = s.tx[n], s.py[n] = s.ty[n];
    for (let y = 0, i = 0; y < Y; y++) for (let x = 0; x < X; x++, i++) { const t = about(s, x, y); s.a[i] = sin(t + 16384), s.b[i] = sin(t); }
    for (let i = 0; i < 200; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 30;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.turn = (s.turn + Math.floor((clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 17) / 1000)) & 1048575; // sixteenths, a turn in a minute
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { a, b, P, S, LUT } = s;
  for (let j = 0; j <= 64; j++) {
    const p1 = P[j & 1], s1 = S[j & 1], r = (j + 4) * X + 4, base = (s.turn >> 4) + (j - 32) * s.k3 * 4;
    for (let i = 0; i <= 32; i++) {
      const u = a[r + i], v = b[r + i], q = u < 0 ? -u : u, w = v < 0 ? -v : v;
      p1[i] = (angle(u, v) + base) & 65535;
      s1[i] = Math.min(256, (q > w ? q + ((3 * w) >> 3) : w + ((3 * q) >> 3)) >> 5);
    }
    if (!j) continue;
    const p0 = P[(j - 1) & 1], s0 = S[(j - 1) & 1], y = 2 * j - 2;
    for (let i = 0; i < 32; i++) {
      const o = p0[i], d1 = wrap(p0[i + 1] - o), d2 = wrap(p1[i] - o), d3 = d2 + wrap(p1[i + 1] - p1[i]);
      const gx = d1 + d3 - d2, gy = d2 + d3 - d1, ax = gx < 0 ? -gx : gx, ay = gy < 0 ? -gy : gy;
      const g = Math.max(16, (ax > ay ? ax + ((3 * ay) >> 3) : ay + ((3 * ax) >> 3)) >> 2); // the angle one LED takes in
      const dim = (s0[i] + s0[i + 1] + s1[i] + s1[i + 1]) >> 2;
      led(display, LUT, 2 * i, y, o + ((3 * d1 + 3 * d2 + d3) >> 4), g, dim);
      led(display, LUT, 2 * i + 1, y, o + ((9 * d1 + d2 + 3 * d3) >> 4), g, dim);
      led(display, LUT, 2 * i, y + 1, o + ((d1 + 9 * d2 + 3 * d3) >> 4), g, dim);
      led(display, LUT, 2 * i + 1, y + 1, o + ((3 * d1 + 3 * d2 + 9 * d3) >> 4), g, dim);
    }
  }
}
function led(display, LUT, x, y, t, g, dim) {
  const f = t & 65535, up = 65536 - f; // past the edge, and short of it
  let c;
  if (2 * f < g || 2 * up < g) {
    // the edge passes through this LED: it takes so much of the light and so much of the dark
    const cov = clip(f < up ? 128 + Math.floor((f * 256) / g) : 128 - Math.floor((up * 256) / g), 0, 256), A = LUT[0];
    c = (((A & 0xff00ff) * cov) >>> 8) & 0xff00ff | (((A & 0xff00) * cov) >>> 8) & 0xff00;
  } else c = LUT[f >> 6];
  if (!c) return;
  if (dim < 256) c = (((c & 0xff00ff) * dim) >>> 8) & 0xff00ff | (((c & 0xff00) * dim) >>> 8) & 0xff00;
  display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
}
