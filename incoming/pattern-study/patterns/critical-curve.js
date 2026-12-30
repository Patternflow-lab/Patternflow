// ===== Patternflow pattern =====
// Title:   Critical Curve
// Family:  critical-curve
// Idea:    A field of small lamps, all alike and evenly spaced, hangs far
//          behind three heavy things that can not be seen. They bend the
//          light on its way, so a lamp does not show where it is. It is drawn
//          out into an arc round the thing in front of it, and shows up a
//          second time on the other side. Round each heavy thing runs a line
//          where the drawing out has no end, and there the light burns white.
//          Outside that line the lamps are blue. Inside it they are seen
//          mirrored, and those are magenta. The three pull on one another, and
//          the lines run together and come apart as they pass.
//          (Gravitational lensing, with every LED asking where its light set
//          out from. The line is called the critical curve, and on it a lamp
//          and its mirror image meet and go out together. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 799, sheet 801
// Round:   801
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Weight=0..4, Stretch=0..1, Open=0.06..1
// Buttons: K1 tap throws the three apart
//
// Knob 1: Twist. Which way the light is bent. Down here it is straight in, and the lamps lie in rings round each heavy thing. Half way they lean into whirls, up there they stand out from it as rays. The white line stays where it is all the while
// Knob 2: Weight. How heavy the three are. Down here they are three small rings in an even field of lamps, up there almost the whole panel lies inside the line and is seen mirrored
// Knob 3: Stretch. How far the lamps are drawn out where they hang. Down here they are round, up there each row has run together into one band, and the bands wind into the heavy things
// Knob 4: Open. How far the lamps open. Down here they are solid, then a hole comes up in each, and up there they are wide hoops that touch, and the picture is a net of thin wire
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 3, STEP = 8; // the heavy things, and how long a step of their way is, 1024 to a second
const PULL = [1300, 820, 480]; // how hard each pulls on the others, LEDs cubed to a second squared
const MASS = [820, 520, 300], CORE = 8; // how much each bends the light, and how wide it is itself, LEDs squared
const NEAR = 160, HOLD = [9000, 3200]; // how close two get before the pull gives way, LEDs squared, and what draws them back to the middle, 65536 to an LED a second squared for each LED away
const KEEP = 250; // how fast they go all told, the squares of their speeds added up
const START = [[-13, -26, 5, 8], [15, 24, -5, -7], [-3, 46, 7, -5]]; // where they are when it opens, from the middle, and where they are going, LEDs and LEDs a second
const KICK = [18, 24], FAST = 30 * 65536; // LEDs a second a tap gives them, and the most they get from it
const PITCH = 13, CELL = 16384; // LEDs from one lamp to the next, and the same in parts
const TURN = [3664, 1832], ALONG = [2546, 3208]; // how the rows of lamps lie, and which way K3 draws them out: cosine and sine, 4096 to one
const DRIFT = [4600, 1500]; // how fast the lamps go by, CELL to the next one, a second
const ROUND = 2500, HEAVY = [1300, 4096, 5800]; // how far round K1 takes the bending, half a turn being 4096. How heavy the three are with K2 down, half way and up, 4096 to one
const LIT = [360, 1300], DIM = 160, SOFT = 300, RIM = 800; // how bright a lamp is where it looks smallest and where it looks largest, 1024 to all it has, and what K2 adds. How soft its side is at the least, and how much darker its rim is than its middle
const FINE = [5500, 5, 450, 2]; // from where on lamps are too small to tell apart, parts of a cell to an LED over all, and how fast they go out from there. The same for the sparks between two of the three, which would be gone in a few frames
const INK = [ // how a lamp heats up, 255 to all it has: seen the right way round, and mirrored
  [[0, 0, 0, 0], [52, 0, 18, 140], [120, 10, 62, 240], [190, 90, 190, 255], [255, 255, 240, 205]],
  [[0, 0, 0, 0], [52, 90, 0, 85], [120, 185, 0, 150], [190, 255, 120, 100], [255, 255, 246, 220]],
];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 999,
    x: new Int32Array(N), y: new Int32Array(N), vx: new Int32Array(N), vy: new Int32Array(N), // 65536 to an LED
    mass: new Int32Array(N), sn: 0, cs: 4096, m: new Int32Array(4), inv: 0, area: 1, dim: 0, hole: 0, rim: 0, gu: 0, gv: 0,
    tone: new Uint32Array(2050), glow: new Int16Array(257), up: new Int32Array(2 * (W + 1)), now: new Int32Array(2 * (W + 1)),
  };
  for (let o = 0; o < 2; o++) for (let i = 0, a = 0; i <= 1024; i++) {
    const v = min(255, i >> 2);
    while (v > INK[o][a + 1][0]) a++;
    const c = INK[o][a], e = INK[o][a + 1];
    for (let z = 1; z < 4; z++) s.tone[1025 * o + i] |= (c[z] + div((e[z] - c[z]) * (v - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  for (let i = 0; i <= 256; i++) s.glow[i] = LIT[0] + div((LIT[1] - LIT[0]) * 2304, 2304 + i * i); // how bright a lamp is by how much smaller it looks, 64 to as large as it is
  const flip = deal(s, 2) ? 1 : -1;
  for (let i = 0; i < N; i++) s.x[i] = (32 + flip * (START[i][0] + deal(s, 8) - 4)) * 65536, s.y[i] = (64 + START[i][1] + deal(s, 9) - 4) * 65536, s.vx[i] = flip * START[i][2] * 65536, s.vy[i] = START[i][3] * 65536;
  s.gu = deal(s, 16384), s.gv = deal(s, 16384);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1

function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }

const sine = (t) => { const p = (t * (4096 - t)) >> 12; return div(65536 * p, 20480 - 4 * p); }; // of half a turn, 4096 to one

const soon = (x) => (x * (5734 - ((1638 * x) >> 12))) >> 12; // from 0 to 4096, quicker at first

function tune(s) {
  const a = s.k[0] >> 4, b = s.k[1] >> 5, c = s.k[2] >> 4, o = max(0, div((s.k[3] >> 4) * 4096 - 246 * 4096, 3850)), d = soon(o); // 4096 to one, and b 8192
  const w = 1250 + ((a * 1050) >> 12), weight = b < 4096 ? HEAVY[0] + (((HEAVY[1] - HEAVY[0]) * b) >> 12) : HEAVY[1] + (((HEAVY[2] - HEAVY[1]) * (b - 4096)) >> 12);
  for (let i = 0; i < N; i++) s.mass[i] = (MASS[i] * weight) >> 12;
  s.sn = sine(w), s.cs = w < 2048 ? sine(w + 2048) : -sine(w - 2048); // which way the light is bent
  const wide = 4096 - ((2100 * o) >> 12), thin = 4096 - ((3890 * ((soon(c) + c) >> 1)) >> 12), one = div(CELL * 4 * wide, PITCH * 4096); // how close the lamps are, and how close along the line K3 draws, 4096 to one
  const [cs, sn] = TURN, [p, q] = ALONG, lx = (p * thin) >> 12, ly = (q * thin) >> 12, f = (h) => ((h >> 12) * one) >> 12; // from LEDs to along and across, and from there to the rows of lamps
  s.m[0] = f(lx * cs + q * sn), s.m[1] = f(ly * cs - p * sn), s.m[2] = f(lx * sn - q * cs), s.m[3] = f(ly * sn + p * cs);
  const long = (900 * c) >> 12, r = 4424 + long + (((3768 - long) * d) >> 12); // how large a lamp is, CELL to the next one
  s.inv = div(1073741824, (r * r) >> 6), s.hole = -160 + ((900 * d) >> 12), s.rim = RIM - ((620 * d) >> 12);
  s.area = max(1, (((1550 * thin) >> 12) * ((wide * wide) >> 12)) >> 12), s.dim = (DIM * ((max(0, b - 4096) * (4096 - ((2458 * d) >> 12))) >> 12)) >> 12; // how much of a cell an LED has where nothing is bent, 64 to it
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
  const slow = clip(KEEP - all - 12 * max(0, all - 600), -8192, 256); // they lose and gain a little so they never stop and never fly off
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
    for (let i = 0; i < N; i++) { const dx = (s.x[i] - cx) >> 12, dy = (s.y[i] - cy) >> 12, r = root((dx * dx + dy * dy)) + 16; s.vx[i] = clip(s.vx[i] + div(dx * 65536 * KICK[0], r), -FAST, FAST), s.vy[i] = clip(s.vy[i] + div(dy * 65536 * KICK[1], r), -FAST, FAST); }
  }
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

export function draw(display, params) {
  const s = params.st, [m0, m1, m2, m3] = s.m, { cs, sn } = s, bx = [0, 0, 0], by = [0, 0, 0], ww = [0, 0, 0];
  for (let i = 0; i < N; i++) bx[i] = (s.x[i] + (s.vx[i] >> 10) * s.left) >> 9, by[i] = (s.y[i] + (s.vy[i] >> 10) * s.left) >> 9; // 128 to an LED
  const gu = (s.gu >> 10) + 8192, gv = (s.gv >> 10) + 8192;
  let up = s.up, now = s.now;
  for (let y = 0; y <= H; y++) {
    for (let x = 0; x <= W; x++) {
      let u = 0, v = 0;
      for (let i = 0; i < N; i++) {
        const dx = 128 * x - bx[i], dy = 128 * y - by[i], w = div(s.mass[i] << 19, (dx * dx + dy * dy + CORE * 16384) >> 8); // 8192 to one
        u += dx * w, v += dy * w;
      }
      u >>= 10, v >>= 10;
      const p = (x - 32) * 512 - ((u * cs - v * sn) >> 13), q = (y - 64) * 512 - ((v * cs + u * sn) >> 13); // where the light set out, 512 to an LED
      now[2 * x] = (p * m0 + q * m1) >> 11, now[2 * x + 1] = (p * m2 + q * m3) >> 11;
    }
    if (y) for (let x = 0; x < W; x++) {
      const i = 2 * x, u = up[i], v = up[i + 1], a = clip(up[i + 2] - u, -32767, 32767), b = clip(up[i + 3] - v, -32767, 32767), c = clip(now[i] - u, -32767, 32767), d = clip(now[i + 1] - v, -32767, 32767);
      const du = ((u + gu) & 16383) - 8192, dv = ((v + gv) & 16383) - 8192, far = (((du * du + dv * dv) >> 8) * s.inv) >> 18; // 1024 at the rim of the lamp
      const gx = mag(a * du + b * dv), gy = mag(c * du + d * dv), g = max(SOFT, (min(600000, (max(gx, gy) + ((3 * min(gx, gy)) >> 3)) >> 8) * s.inv) >> 17); // how much that changes in one LED
      const e = clip(div((1024 - far) * 256, g) + 128, 0, 256) - (s.hole > -160 ? clip(div((s.hole - far) * 256, g) + 128, 0, 256) : 0);
      const turn = mag(now[i + 2] - now[i] - a) + mag(now[i + 3] - now[i + 1] - b); // how much that itself changes in one LED
      const small = clip(max((mag(a) + mag(b) + mag(c) + mag(d) - FINE[0]) >> FINE[1], (turn - FINE[2]) >> FINE[3]), 0, 256);
      const det = (a >> 2) * (d >> 2) - (b >> 2) * (c >> 2);
      let z = 0;
      if (e > 0) z = (((e * max(1024 - ((s.rim * far) >> 10), 1024 - s.rim)) >> 8) * (s.glow[min(256, div(mag(det), s.area))] + s.dim)) >> 10;
      const k = s.tone[min(1024, (z * (256 - small)) >> 8) + (det < 0 ? 1025 : 0)];
      display.setPixel(x, y - 1, k & 255, (k >> 8) & 255, (k >> 16) & 255);
    }
    const o = up; up = now, now = o;
  }
}
