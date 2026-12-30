// ===== Patternflow pattern =====
// Title:   Critical Curve
// Family:  critical-curve
// Idea:    x
// SPDX-License-Identifier: CC-BY-SA-4.0
// Round:   801
// ===============================
// @matrix 64x128
// @knobs Twist=0..1, Weight=0..4, Stretch=0..1, Hollow=0.06..1
// Buttons: K1 tap throws them apart
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41;
const N = 3, STEP = 8; // the heavy things, and how long a step of their way is, 1024 to a second
const PULL = [1300, 820, 480]; // how hard each pulls on the others, LEDs cubed to a second squared
const MASS = [820, 520, 300], CORE = [6400, 4600, 2900]; // how much each bends the light, LEDs squared, and how wide it is itself, 256 to an LED squared
const NEAR = 160, HOLD = [9000, 3200]; // how close two get before the pull gives way, LEDs squared, and what draws them back to the middle, 65536 to an LED a second squared for each LED away
const KEEP = 250; // how fast they go all told
const PITCH = 11, CELL = 16384; // LEDs from one lamp to the next, and the same in parts
const TURN = [3664, 1832], ALONG = [2546, 3208]; // how the rows of lamps lie, and which way K3 draws them out: cosine and sine, 4096 to one
const DRIFT = [1100, 420]; // how fast the lamps go by, CELL to the next one, a second
const LIT = [170, 1400], SOFT = 300, RIM = 800, DIM = 260; // how bright a lamp is where it looks smallest and where it looks largest, 1024 to all it has, how soft its side is at the least, and how much darker its rim is than its middle
const FINE = [8000, 6], HAZE = 90; // from where on lamps are too small to tell apart, parts of a cell to an LED over all, and how bright they are together
const INK = [[[0, 0, 0, 0], [52, 120, 10, 30], [120, 235, 50, 30], [190, 255, 150, 70], [255, 255, 240, 205]], [[0, 0, 0, 0], [52, 0, 40, 130], [120, 0, 120, 235], [190, 90, 210, 255], [255, 255, 246, 220]]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 999,
    x: new Int32Array(N), y: new Int32Array(N), vx: new Int32Array(N), vy: new Int32Array(N), // 65536 to an LED
    mass: new Int32Array(N), ts: 0, tc: 4096, dim: 0, m: new Int32Array(4), inv: 0, area: 1, haze: 0, hole: 0, rim: 0, gu: 0, gv: 0,
    tone: new Uint32Array(2050), glow: new Int16Array(257), up: new Int32Array(2 * (W + 1)), now: new Int32Array(2 * (W + 1)),
  };
  for (let o = 0; o < 2; o++) for (let i = 0, a = 0; i <= 1024; i++) {
    const v = min(255, i >> 2);
    while (v > INK[o][a + 1][0]) a++;
    const c = INK[o][a], e = INK[o][a + 1];
    for (let z = 1; z < 4; z++) s.tone[1025 * o + i] |= (c[z] + div((e[z] - c[z]) * (v - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  for (let i = 0; i <= 256; i++) s.glow[i] = LIT[0] + div((LIT[1] - LIT[0]) * 2304, 2304 + i * i); // how bright a lamp is by how much smaller it looks, 64 to as large as it is
  const flip = deal(s, 2) ? 1 : -1, A = [[-13, -26, 5, 8], [15, 24, -5, -7], [-3, 46, 7, -5]];
  for (let i = 0; i < N; i++) s.x[i] = (32 * 65536) + flip * (A[i][0] * 65536 + (deal(s, 8) - 4) * 65536), s.y[i] = (64 * 65536) + (A[i][1] + deal(s, 9) - 4) * 65536, s.vx[i] = flip * A[i][2] * 65536, s.vy[i] = A[i][3] * 65536;
  s.gu = deal(s, 16384), s.gv = deal(s, 16384);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1

function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }

const POW = (x) => { // two to the power of x, 4096 to one, from -8 to 8 and out 4096 to one
  const i = x >> 12, f = x & 4095, v = 4096 + ((f * (2840 + ((f * (987 + ((f * 268) >> 12))) >> 12))) >> 12);
  return i < 0 ? v >> -i : v << i;
};

const sine = (t) => { const p = (t * (4096 - t)) >> 12; return div(65536 * p, 20480 - 4 * p); }; // of half a turn, 4096 to one

function tune(s) {
  const a = s.k[0] >> 4, b = s.k[1] >> 4, c = s.k[2] >> 4, d = max(0, div((s.k[3] >> 4) * 4096 - 246 * 4096, 3850)); // 4096 to one
  const weight = b < 8192 ? 1200 + ((2896 * (b >> 1)) >> 12) : 4096 + ((4900 * ((b - 8192) >> 1)) >> 12);
  for (let i = 0; i < N; i++) s.mass[i] = (MASS[i] * weight) >> 12;
  s.ts = sine(a), s.tc = a < 2048 ? sine(a + 2048) : -sine(a - 2048), s.dim = (DIM * max(0, b - 8192)) >> 13; // which way the light is bent, from straight in to straight out by way of round, and how much brighter the small ones are the heavier they are
  const thin = POW(-((c * 20480) >> 12)), one = div(CELL * 4, PITCH); // how much is left of the way across along the lines K3 draws. 4 for Q10 in, Q0 out with 12 bits
  const [cs, sn] = TURN, [p, q] = ALONG; // along and across, then turned to the rows
  const lx = (p * thin) >> 12, ly = (q * thin) >> 12;
  const f = (h) => (h * one) >> 12; // parts of a cell to an LED, then
  s.m[0] = f((lx * cs + q * sn) >> 12), s.m[1] = f((ly * cs - p * sn) >> 12), s.m[2] = f((lx * sn - q * cs) >> 12), s.m[3] = f((ly * sn + p * cs) >> 12);
  const r = 4424 + ((900 * c) >> 12) + (((3768 - ((900 * c) >> 12)) * d) >> 12); // how large a lamp is, CELL to the next one
  s.inv = div(1073741824, (r * r) >> 6), s.area = max(1, (2165 * thin) >> 12), s.haze = 0, s.hole = -400 + ((960 * d) >> 12), s.rim = RIM - ((620 * d) >> 12);
}

function step(s) {
  let all = 0;
  for (let i = 0; i < N; i++) {
    let ax = ((32 << 4) - (s.x[i] >> 12)) * HOLD[0] >> 4, ay = ((64 << 4) - (s.y[i] >> 12)) * HOLD[1] >> 4;
    for (let j = 0; j < N; j++) if (j !== i) {
      const dx = (s.x[j] - s.x[i]) >> 12, dy = (s.y[j] - s.y[i]) >> 12, r2 = ((dx * dx + dy * dy) >> 8) + NEAR, f = div(PULL[j] * 65536, r2), r = root(r2 << 8);
      ax += div(f * dx, r), ay += div(f * dy, r);
    }
    s.vx[i] += ax >> 7, s.vy[i] += ay >> 7;
    const vx = s.vx[i] >> 12, vy = s.vy[i] >> 12;
    all += (vx * vx + vy * vy) >> 8;
  }
  const slow = clip(KEEP - all, -1024, 256); // they lose and gain a little so they never stop and never fly off
  for (let i = 0; i < N; i++) s.vx[i] += ((s.vx[i] >> 10) * slow) >> 9, s.vy[i] += ((s.vy[i] >> 10) * slow) >> 9, s.x[i] += s.vx[i] >> 7, s.y[i] += s.vy[i] >> 7;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.rest = min(999, s.rest + t);
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE), moved = true; // as the knobs stand when it starts
  }
  s.on = 1;
  if (moved) tune(s);
  s.gu = (s.gu + DRIFT[0] * t) | 0, s.gv = (s.gv + DRIFT[1] * t) | 0;
  if (input && input.btnPressed && input.btnPressed[0] && s.rest > 700) {
    s.rest = 0;
    let cx = 0, cy = 0;
    for (let i = 0; i < N; i++) cx += div(s.x[i], N), cy += div(s.y[i], N);
    for (let i = 0; i < N; i++) { const dx = (s.x[i] - cx) >> 12, dy = (s.y[i] - cy) >> 12, r = root((dx * dx + dy * dy)) + 16; s.vx[i] += div(dx * 65536 * 12, r) , s.vy[i] += div(dy * 65536 * 18, r); }
  }
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

export function draw(display, params) {
  const s = params.st, [m0, m1, m2, m3] = s.m, { tc, ts } = s, bx = [0, 0, 0], by = [0, 0, 0], ww = [0, 0, 0];
  for (let i = 0; i < N; i++) bx[i] = (s.x[i] + (s.vx[i] >> 10) * s.left) >> 9, by[i] = (s.y[i] + (s.vy[i] >> 10) * s.left) >> 9; // 128 to an LED
  const gu = (s.gu >> 10) + 8192, gv = (s.gv >> 10) + 8192;
  let up = s.up, now = s.now;
  for (let y = 0; y <= H; y++) {
    for (let x = 0; x <= W; x++) {
      let u = 0, v = 0;
      for (let i = 0; i < N; i++) {
        const dx = 128 * x - bx[i], dy = 128 * y - by[i], w = div(s.mass[i] << 19, (dx * dx + dy * dy + (CORE[i] << 6)) >> 8); // 8192 to one
        u += dx * w, v += dy * w;
      }
      u >>= 10, v >>= 10;
      const p = (x - 32) * 1024 - ((u * tc - v * ts) >> 12), q = (y - 64) * 1024 - ((v * tc + u * ts) >> 12);
      now[2 * x] = (p * m0 + q * m1) >> 12, now[2 * x + 1] = (p * m2 + q * m3) >> 12;
    }
    if (y) for (let x = 0; x < W; x++) {
      const i = 2 * x, u = up[i], v = up[i + 1], a = clip(up[i + 2] - u, -32767, 32767), b = clip(up[i + 3] - v, -32767, 32767), c = clip(now[i] - u, -32767, 32767), d = clip(now[i + 1] - v, -32767, 32767);
      const du = ((u + gu) & 16383) - 8192, dv = ((v + gv) & 16383) - 8192, far = (((du * du + dv * dv) >> 8) * s.inv) >> 18; // 1024 at the rim of the lamp
      const gx = mag(a * du + b * dv), gy = mag(c * du + d * dv), g = max(SOFT, (min(600000, (max(gx, gy) + ((3 * min(gx, gy)) >> 3)) >> 8) * s.inv) >> 17); // how much that changes in one LED
      const e = clip(div((1024 - far) * 256, g) + 128, 0, 256) - (s.hole > -400 ? clip(div((s.hole - far) * 256, g) + 128, 0, 256) : 0), small = clip((mag(a) + mag(b) + mag(c) + mag(d) - FINE[0]) >> FINE[1], 0, 256);
      const det = (a >> 2) * (d >> 2) - (b >> 2) * (c >> 2);
      let z = 0;
      if (e > 0) z = (((e * max(1024 - ((s.rim * far) >> 10), 1024 - s.rim)) >> 8) * (s.glow[min(256, div(mag(det), s.area))] + s.dim)) >> 10;
      z = min(1024, z + (((s.haze - z) * small) >> 8));
      const k = s.tone[z + (det < 0 ? 1025 : 0)];
      display.setPixel(x, y - 1, k & 255, (k >> 8) & 255, (k >> 16) & 255);
    }
    const o = up; up = now, now = o;
  }
}
