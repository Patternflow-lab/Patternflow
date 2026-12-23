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
// @knobs Points=-1..1, Wind=0..4, Lean=-1..1, Reach=-1..1
//
// Knob 1: Points. How many points the light turns round: one at -1, two at 0, four at 1.
// Knob 2: Wind. How far the edges curl round their points, from nearly straight to a shell.
// Knob 3: Lean. Which way the folds lie: level one way at -1, level the other way at 1, on end between.
// Knob 4: Reach. How far the light carries from its edge, from a thin arc to a fold that meets the next.
// Buttons: K1 tap winds every edge up into a shell round its point, and over the next seconds it unwinds.

const X = 40, Y = 72, N = X * Y; // the field, two LEDs to a cell, four cells past the panel on every side
const ONE = 16384;
const TICK = 33333; // microseconds
const NP = 4; // points the light turns round, at most
const EVEN = 2621, HOLD = 4600; // how fast the light evens out between cells, and how hard it is pulled back to full, Q14 a tick
const WOUND = 60; // ticks a tap winds for
const RAMP = [0x000000, 0x000e24, 0x002a4c, 0x04626e, 0x1c9c80, 0x86cc9c, 0xfff0d8];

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
for (let i = 0; i <= 1024; i++) ATAN[i] = 8 * i + ((i * (1024 - i) * (2552 + ((692 * i) >> 10))) >> 20);
const PER = new Int32Array(2048); // one over how much angle an LED takes in, by 16ths of it
for (let i = 1; i < 2048; i++) PER[i] = Math.floor(1048576 / i);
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
const RATE = [2210000, 1610000, 2800000, 1950000, 1270000, 2460000, 1780000, 1440000, 1100000, 2630000]; // the slow clocks, 2^32 to a turn
// where each point is at home with Folds at 0, at a half and at 1, in cells from the middle
const HX = [[0, -6, -6], [0, -6, 6], [7, 7, 6], [-6, -6, -6]], HY = [[-13, -18, -25], [13, 18, 25], [0, 0, -9], [9, 9, 9]];

function newState() {
  return { rs: 1, acc: 0, a: new Int16Array(N), b: new Int16Array(N), c: new Int16Array(N), d: new Int16Array(N), ph: new Uint32Array(10), px: new Int32Array(NP), py: new Int32Array(NP), tx: new Int32Array(NP), ty: new Int32Array(NP), turn: 0, pace: 0, lean: 0, k1: 0, k3: 0, k4: 999, cool: 0, wind: 0, owe: 0, go: 0, grip: 0, tap: 0, sway: 0, way: new Int32Array(NP), LUT: new Uint32Array(1025), EX: new Int32Array(X), P: [0, 0].map(() => new Int32Array(33)), S: [0, 0].map(() => new Int32Array(33)) };
}
// where the points want to be, 256ths of a cell: each wanders about its home, and K1 brings them in from the sides one after another
function wish(s) {
  const { ph, tx, ty, k1 } = s, lone = k1 < 0 ? -k1 : 0, half = k1 < 128 ? 0 : 1, part = clip(k1, 0, 255) * 2 - half * 256;
  for (let n = 0; n < NP; n++) {
    const u = sin((ph[n] >>> 16) + n * 17000) * 6 + sin((ph[n + 5] >>> 16) + n * 9000) * 5, v = sin((ph[n + 3] >>> 16) + n * 23000) * 9 + sin((ph[(n + 7) % 10] >>> 16) + n * 31000) * 6;
    const hx = HX[n], hy = HY[n], far = n < 2 ? 0 : (n === 2 ? 1 : -1) * clip(256 * (n - 1) - k1 * 2, 0, 256);
    tx[n] = X * 128 - 128 + hx[half] * 256 + (hx[half + 1] - hx[half]) * part + far * 44 + (u >> 6);
    ty[n] = Y * 128 - 128 + hy[half] * 256 + (hy[half + 1] - hy[half]) * part + (v >> 6);
  }
  ty[0] += lone * 13, ty[1] += lone * 56; // alone, the first one takes the middle and the second one leaves below
}
// the angle at a cell, were the points alone in the world
function about(s, x, y) {
  let t = 0;
  for (let n = 0; n < NP; n++) t += angle(x * 256 - s.px[n], y * 256 - s.py[n]);
  return t & 65535;
}
// which way the light already curls round a point: how far the angle three cells out is ahead of the angle nine cells out
function curl(s, c, d, n) {
  const cx = clip((s.px[n] + 128) >> 8, 9, X - 10), cy = clip((s.py[n] + 128) >> 8, 9, Y - 10);
  let t = 0;
  for (let k = 0; k < 4; k++) {
    const u = k === 0 ? 1 : k === 2 ? -1 : 0, v = k === 1 ? 1 : k === 3 ? -1 : 0, i = (cy + 3 * v) * X + cx + 3 * u, j = (cy + 9 * v) * X + cx + 9 * u;
    t += wrap(angle(c[i], d[i]) - angle(c[j], d[j]));
  }
  return t < 0 ? -1 : 1;
}
// how much the light turns round the corner of four cells: 65536 where a point is, 0 elsewhere
function turns(s, x, y) {
  const { a, b } = s, i = y * X + x, p = angle(a[i], b[i]), q = angle(a[i + 1], b[i + 1]), u = angle(a[i + X + 1], b[i + X + 1]), v = angle(a[i + X], b[i + X]);
  return wrap(q - p) + wrap(u - q) + wrap(v - u) + wrap(p - v);
}
// A point moves, and takes the light with it: every cell is turned by as much as the point turned, seen from there. Left to itself
// the light would hang on where it was.
function carry(s, n, u, v) {
  const { a, b, px, py } = s, cx = px[n] >> 8, cy = py[n] >> 8, inside = cx > 0 && cy > 0 && cx < X - 2 && cy < Y - 2;
  let x0 = px[n], y0 = py[n], far = 65536; // from four cells out the turn is as good as a straight line's
  if (!inside || turns(s, cx, cy) <= 0) {
    // the light does not turn in the point's own cell: where nearby does it?
    let near = 1 << 30;
    for (let y = Math.max(1, cy - 5); y <= Math.min(Y - 3, cy + 5); y++) for (let x = Math.max(1, cx - 5); x <= Math.min(X - 3, cx + 5); x++) {
      const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < near && turns(s, x, y) > 0) near = d, x0 = x * 256 + 128, y0 = y * 256 + 128, far = 1 << 30;
    }
  }
  px[n] += u, py[n] += v;
  const mx = (x0 + px[n]) >> 1, my = (y0 + py[n]) >> 1;
  for (let y = 0, i = 0; y < Y; y++) for (let x = 0; x < X; x++, i++) {
    const f = (x * 256 - mx) >> 2, g = (y * 256 - my) >> 2, r = f * f + g * g, p = a[i], q = b[i];
    let k, w;
    if (r < far) {
      const t = angle(x * 256 - px[n], y * 256 - py[n]) - angle(x * 256 - x0, y * 256 - y0);
      k = sin(t + 16384), w = sin(t);
    } else w = (((g * u - f * v) * 16) / (r >> 8)) | 0, k = ONE - ((w * w) >> 15); // Q14
    a[i] = clip((p * k - q * w + 8192) >> 14, -32000, 32000), b[i] = clip((p * w + q * k + 8192) >> 14, -32000, 32000);
  }
}
function step(s) {
  const { a, b, c, d, ph, px, py, tx, ty, EX } = s;
  for (let i = 0; i < 10; i++) ph[i] = ph[i] + RATE[i];
  wish(s);
  // one point a tick has its turn to move, and any point a knob has sent far off moves every tick
  s.go = (s.go + 1) & 3;
  for (let n = 0; n < NP; n++) {
    const u = tx[n] - px[n], v = ty[n] - py[n];
    if (u * u + v * v > 1048576) carry(s, n, clip(u >> 4, -320, 320), clip(v >> 4, -320, 320));
    else if (n === s.go) carry(s, n, (u + 2) >> 2, (v + 2) >> 2);
  }
  for (let y = 0; y < Y; y++) for (let x = 0, i = y * X, on = y > 0 && y < Y - 1; x < X; x++, i++) {
    if (!on || x < 1 || x > X - 2) { const t = about(s, x, y); c[i] = sin(t + 16384), d[i] = sin(t); continue; }
    const p = a[i], q = b[i], m = ONE - ((p * p + q * q) >> 14); // how far short of full
    const lp = a[i - 1] + a[i + 1] + a[i - X] + a[i + X] - 4 * p, lq = b[i - 1] + b[i + 1] + b[i - X] + b[i + X] - 4 * q;
    const f = (m * HOLD + 8192) >> 14;
    c[i] = clip(p + ((lp * EVEN + f * p + 8192) >> 14), -32000, 32000);
    d[i] = clip(q + ((lq * EVEN + f * q + 8192) >> 14), -32000, 32000);
  }
  if (s.tap > 0) s.tap--;
  const wound = (s.tap * (WOUND - s.tap) * s.grip) >> 4, wrung = clip(s.owe, -700, 700);
  s.owe -= wrung;
  for (let n = 0; n < NP; n++) {
    // the light is held down at each point, so the turn in it stays there
    const cx = (px[n] + 128) >> 8, cy = (py[n] + 128) >> 8;
    for (let y = Math.max(1, cy - 2); y <= Math.min(Y - 2, cy + 2); y++) for (let x = Math.max(1, cx - 2); x <= Math.min(X - 2, cx + 2); x++) {
      const u = x * 256 - px[n], v = y * 256 - py[n], r = (u * u + v * v) >> 8, k = 1024 - r; // out to two cells
      if (k > 0) { const i = y * X + x; c[i] -= (c[i] * k) >> 12, d[i] -= (d[i] * k) >> 12; }
    }
    // and turned about it, a little one way and the other, and half a turn for a tap
    const sway = (sin((ph[(n * 3 + 2) % 10] >>> 16) + n * 11000) * s.sway) >> 14;
    if (s.tap === WOUND - 1) s.way[n] = curl(s, c, d, n);
    const g = s.wind + sway + s.way[n] * wound + wrung;
    if (px[n] < -2560 || px[n] > (X + 10) * 256) continue;
    const x0 = Math.max(1, (px[n] - 2600) >> 8), x1 = Math.min(X - 2, (px[n] + 2600) >> 8), y0 = Math.max(1, (py[n] - 3600) >> 8), y1 = Math.min(Y - 2, (py[n] + 3600) >> 8);
    for (let x = x0; x <= x1; x++) { const u = x * 256 - px[n]; EX[x] = Math.min(Math.min(x, X - 1 - x) * 1400, Math.max(0, 16384 - ((u * u * 5) >> 11))); }
    for (let y = y0; y <= y1; y++) {
      const v = y * 256 - py[n], e = (g * Math.min(Math.min(y, Y - 1 - y) * 1400, Math.max(0, 16384 - ((v * v) >> 10)))) >> 14;
      if (e) for (let x = x0, i = y * X + x0; x <= x1; x++, i++) { const w = (e * EX[x]) >> 14, k = (w * w) >> 15, p = c[i], q = d[i]; c[i] = clip(p - ((w * q + k * p + 8192) >> 14), -32000, 32000), d[i] = clip(q + ((w * p - k * q + 8192) >> 14), -32000, 32000); }
    }
  }
  s.a = c, s.b = d, s.c = a, s.d = b;
  // The light goes round only as far as it must to keep a clean edge across the picture: too dark and it turns one way, too full and it turns back.
  let n = 0;
  s.lean = s.k3 + ((sin(ph[9] >>> 16) * 170) >> 14); // which way the folds lie wanders too
  for (let y = 6; y < Y - 4; y += 4) for (let x = 6; x < X - 4; x += 4) if (((angle(c[y * X + x], d[y * X + x]) + (s.turn >> 8) + (y - 36) * s.lean * 4) & 65535) < 20000) n++;
  const goal = clip((36 + ((sin(ph[8] >>> 16) * 12) >> 14) - n) * 1800, -60000, 60000); // 256ths of a 65536th of a turn, a tick
  s.pace += (goal - s.pace) >> 5;
  s.turn = (s.turn + s.pace) & 16777215;
}

// what the knobs decide once
function turned(s, k1, k2, k3, k4) {
  const more = Math.max(0, k2 - 512), many = Math.max(0, k1);
  s.k1 = k1;
  s.k3 = k3;
  const wind = (((k2 * 56 - more * 8) >> 8) * (512 - many)) >> 9;
  s.sway = 20 + ((k2 * 110 - more * 90) >> 8);
  s.owe += (wind - s.wind) * 180; // a turn of K2 is wrung into the light at once, not over the next ten seconds
  s.wind = wind;
  s.grip = Math.max(4, 20 - (more >> 5) - (many >> 5)); // a tap winds less where the light is wound or crowded already, or it would tear
  if (k4 === s.k4) return;
  s.k4 = k4;
  const reach = 680 + k4 * (k4 < 0 ? 2 : 3); // how much of a fold is lit, in 1024ths
  s.cool = reach >> 3; // as far as an edge cools where the light is flat
  for (let i = 0; i <= 1024; i++) {
    const u = i >= reach ? 0 : Math.floor(((reach - i) * 1536) / reach), l = Math.floor((u * u) / 1536); // 0 to 1536
    const k = Math.min(5, l >> 8), f = l - (k << 8), A = RAMP[k], B = RAMP[k + 1];
    let c = 0;
    for (let j = 16; j >= 0; j -= 8) { const p = (A >> j) & 255, q = (B >> j) & 255; c = c * 256 + p + (((q - p) * f) >> 8); }
    s.LUT[i] = c;
  }
}
export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  if (first) {
    // it has been running for eight seconds with the knobs where they open
    turned(s, 0, 512, 0, 15);
    s.rs = rnd32() || 1;
    for (let i = 0; i < 10; i++) s.ph[i] = rnd(s, 65536) * 65536;
    s.turn = rnd(s, 65536) * 256;
    wish(s);
    for (let n = 0; n < NP; n++) s.px[n] = s.tx[n], s.py[n] = s.ty[n];
    for (let y = 0, i = 0; y < Y; y++) for (let x = 0; x < X; x++, i++) { const t = about(s, x, y); s.a[i] = sin(t + 16384), s.b[i] = sin(t); }
    for (let i = 0; i < 240; i++) step(s);
  }
  turned(s, kn(kv[0], -256, 256), kn(kv[1], 0, 1024), kn(kv[2], -256, 256), kn(kv[3], -256, 256));
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = WOUND;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { a, b, P, S, LUT } = s;
  for (let j = 0; j <= 64; j++) {
    const p1 = P[j & 1], s1 = S[j & 1], r = (j + 4) * X + 4, base = (s.turn >> 8) + (j - 32) * s.lean * 4;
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
      const g = clip((ax > ay ? ax + ((3 * ay) >> 3) : ay + ((3 * ax) >> 3)) >> 6, 1, 2047); // the angle one LED takes in, by 16ths
      const cool = (Math.max(0, 32 - g) * s.cool) >> 5; // light drawn out wide is cooler at its edge than light in a tight turn
      const dim = (s0[i] + s0[i + 1] + s1[i] + s1[i + 1]) >> 2;
      led(display, LUT, 2 * i, y, o + ((3 * d1 + 3 * d2 + d3) >> 4), g, cool, dim);
      led(display, LUT, 2 * i + 1, y, o + ((9 * d1 + d2 + 3 * d3) >> 4), g, cool, dim);
      led(display, LUT, 2 * i, y + 1, o + ((d1 + 9 * d2 + 3 * d3) >> 4), g, cool, dim);
      led(display, LUT, 2 * i + 1, y + 1, o + ((3 * d1 + 3 * d2 + 9 * d3) >> 4), g, cool, dim);
    }
  }
}
function led(display, LUT, x, y, t, g, cool, dim) {
  const f = t & 65535, up = 65536 - f; // past the edge, and short of it
  let c;
  if (f < 8 * g || up < 8 * g) {
    // the edge passes through this LED: it takes so much of the light and so much of the dark
    const cov = f < up ? 128 + ((f * PER[g]) >> 16) : 128 - ((up * PER[g]) >> 16), A = LUT[cool];
    c = (((A & 0xff00ff) * cov) >>> 8) & 0xff00ff | (((A & 0xff00) * cov) >>> 8) & 0xff00;
  } else { const i = f >> 6; c = LUT[i < 256 ? i + ((cool * (256 - i)) >> 8) : i]; }
  if (!c) return;
  if (dim < 256) c = (((c & 0xff00ff) * dim) >>> 8) & 0xff00ff | (((c & 0xff00) * dim) >>> 8) & 0xff00;
  display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
}
