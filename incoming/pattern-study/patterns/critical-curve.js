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
//          mirrored, and those are amber. The three pull on one another, and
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
// Buttons: K1 tap flings each of the three on the way it is going
//
// Knob 1: Twist. Which way the light is bent. Down here it is nearly straight in, and the lamps lie in coils round each heavy thing. Half way they lean into whirls, up there they stand straight out from it as rays. The white line stays where it is all the while
// Knob 2: Weight. How heavy the three are. Down here they are three small whirls in an even field of blue lamps, up there the line has gone out over the edge of the panel, the lamps hang further apart, and nearly all of it is seen mirrored, a wheel of amber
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
const KICK = 54, PUSH = 20; // LEDs a second a tap gives them on the way they are going, and how many steps it takes to
const PITCH = 18, CELL = 16384; // LEDs from one lamp to the next, and the same in parts
const TURN = [3664, 1832], ALONG = [2546, 3208]; // how the rows of lamps lie, and which way K3 draws them out: cosine and sine, 4096 to one
const WIDE = [600, 1400]; // how much closer the lamps hang with K2 down, and how much further apart with it up, 4096 to one
const DRIFT = [4600, 1500]; // how fast the lamps go by as they hang when it opens, CELL to the next one, a second. Further apart they go by fewer, so that it is as many LEDs
const ROUND = [1800, 1560, 260], HEAVY = [1300, 3500, 7000]; // how far round from straight in the light is bent with K1 half way, how much further a full turn of K1 takes it, and how much bigger its steps get on the way up, half a turn being 4096. How heavy the three are with K2 down, half way and up, 4096 to one
const LIT = [400, 1300], DIM = 160, SOFT = 300, RIM = 800, HOLE = 0; // how bright a lamp is where it looks smallest and where it looks largest, 1024 to all it has, and what K2 adds. How soft its side is at the least, and the side of its hole twice that, how much darker its rim is than its middle, and where its hole starts from
const FINE = [5500, 5, 260, 1]; // from where on lamps are too small to tell apart, parts of a cell to an LED over all, and how fast they go out from there. The same for the sparks between two of the three, which would be gone in a few frames
const INK = [ // how a lamp heats up, 255 to all it has: seen the right way round, and mirrored
  [[0, 0, 0, 0], [52, 0, 18, 140], [120, 10, 62, 240], [190, 90, 190, 255], [255, 255, 240, 205]],
  [[0, 0, 0, 0], [52, 70, 48, 0], [120, 160, 110, 10], [190, 250, 172, 76], [255, 255, 246, 220]],
];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 999, push: 0, px: new Int32Array(N), py: new Int32Array(N),
    x: new Int32Array(N), y: new Int32Array(N), vx: new Int32Array(N), vy: new Int32Array(N), // 65536 to an LED
    mass: new Int32Array(N), sn: 0, cs: 4096, m: new Int32Array(8), inv: 0, area: 1, less: 0, wide: 4096, cut: 0, dim: 0, hole: 0, rim: 0, gu: 0, gv: 0,
    tone: new Uint32Array(2050), glow: new Int16Array(257), over: new Uint16Array(1024), far: [new Int32Array(W + 1), new Int32Array(W + 1)], ask: new Int32Array(W + 8), mid: new Int32Array(2 * W + 4), row: [0, 1, 2, 3].map(() => new Int32Array(2 * W + 4)),
  };
  for (let o = 0; o < 2; o++) for (let i = 0, a = 0; i <= 1024; i++) {
    const v = min(255, i >> 2);
    while (v > INK[o][a + 1][0]) a++;
    const c = INK[o][a], e = INK[o][a + 1];
    for (let z = 1; z < 4; z++) s.tone[1025 * o + i] |= (c[z] + div((e[z] - c[z]) * (v - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  for (let i = 0; i <= 256; i++) s.glow[i] = LIT[0] + div((LIT[1] - LIT[0]) * 2304, 2304 + i * i); // how bright a lamp is by how much smaller it looks, 64 to as large as it is
  for (let i = 0; i < 1024; i++) s.over[i] = min(65535, div(4194304, 8 * i + 4)); // one over how soft a side is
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
  const w = ROUND[0] + ((a * (ROUND[1] + ((ROUND[2] * a) >> 12))) >> 12), weight = b < 4096 ? HEAVY[0] + (((HEAVY[1] - HEAVY[0]) * b) >> 12) : HEAVY[1] + (((HEAVY[2] - HEAVY[1]) * (b - 4096)) >> 12);
  for (let i = 0; i < N; i++) s.mass[i] = (MASS[i] * weight) >> 12;
  s.sn = sine(w), s.cs = w < 2048 ? sine(w + 2048) : -sine(w - 2048); // which way the light is bent
  const wide = s.wide = (div(16777216, 4096 + ((2200 * o) >> 12)) * (4096 + (((4096 - b) * WIDE[b < 4096 ? 0 : 1]) >> 12))) >> 12, thin = 4096 - ((3890 * ((soon(c) + c) >> 1)) >> 12), one = div(CELL * 4 * wide, PITCH * 4096); // how close the lamps are, and how close along the line K3 draws, 4096 to one
  const [cs, sn] = TURN, [p, q] = ALONG, lx = (p * thin) >> 12, ly = (q * thin) >> 12, f = (h) => ((h >> 12) * one) >> 12; // from LEDs to along and across, and from there to the rows of lamps
  s.m[0] = f(lx * cs + q * sn), s.m[1] = f(ly * cs - p * sn), s.m[2] = f(lx * sn - q * cs), s.m[3] = f(ly * sn + p * cs);
  for (let i = 0; i < 4; i += 2) s.m[4 + i] = (s.cs * s.m[i] + s.sn * s.m[i + 1]) >> 12, s.m[5 + i] = (s.cs * s.m[i + 1] - s.sn * s.m[i]) >> 12; // and the same for the bending, turned the way K1 has it
  const long = (900 * c) >> 12, r = 4424 + long + (((3768 - long) * o) >> 12); // how large a lamp is, CELL to the next one
  s.inv = div(1073741824, (r * r) >> 6), s.hole = HOLE + (((740 - HOLE) * d) >> 12), s.cut = min(256, d), s.rim = RIM - ((620 * d) >> 12);
  s.area = max(1, (((808 * thin) >> 12) * ((wide * wide) >> 12)) >> 12), s.less = div(1048576, s.area), s.dim = (DIM * ((max(0, b - 4096) * (4096 - ((2458 * d) >> 12))) >> 12)) >> 12; // how much of a cell an LED has where nothing is bent, 64 to it
}

function step(s) {
  let all = 0;
  for (let i = 0; i < N; i++) {
    if (s.push) s.vx[i] += s.px[i], s.vy[i] += s.py[i];
    let ax = ((32 << 4) - (s.x[i] >> 12)) * HOLD[0] >> 4, ay = ((64 << 4) - (s.y[i] >> 12)) * HOLD[1] >> 4;
    for (let j = 0; j < N; j++) if (j !== i) {
      const dx = (s.x[j] - s.x[i]) >> 12, dy = (s.y[j] - s.y[i]) >> 12, r2 = ((dx * dx + dy * dy) >> 8) + NEAR, f = div(PULL[j] * 65536, r2), r = root(r2 << 8);
      ax += div(f * dx, r), ay += div(f * dy, r);
    }
    s.vx[i] += ax >> 7, s.vy[i] += ay >> 7;
    const vx = s.vx[i] >> 12, vy = s.vy[i] >> 12;
    all += (vx * vx + vy * vy) >> 8;
  }
  const slow = clip(KEEP - all - (s.push ? 0 : 30) * max(0, all - (s.rest < 700 ? 200 : 600)), -24576, 256); // they lose and gain a little so they never stop and never fly off, and what a tap gave them is soon gone
  for (let i = 0; i < N; i++) s.vx[i] += ((s.vx[i] >> 10) * slow) >> 9, s.vy[i] += ((s.vy[i] >> 10) * slow) >> 9, s.x[i] += s.vx[i] >> 7, s.y[i] += s.vy[i] >> 7;
  if (s.push) s.push--;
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
  s.gu = (s.gu + ((DRIFT[0] * s.wide) >> 12) * t) | 0, s.gv = (s.gv + ((DRIFT[1] * s.wide) >> 12) * t) | 0;
  if (input && input.btnPressed && input.btnPressed[0] && s.rest > 700) {
    s.rest = 0;
    for (let i = 0; i < N; i++) { const dx = s.vx[i] >> 12, dy = s.vy[i] >> 12, r = (root(dx * dx + dy * dy) + 8) * PUSH; s.px[i] = div(dx * 4096 * KICK, r) * 16, s.py[i] = div(dy * 4096 * KICK, r) * 16; }
    s.push = PUSH;
  }
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

function ask(s, k, bx, by) { // every second corner between the LEDs of row 2k, where its light set out from, CELL to a lamp
  const o = s.row[k & 3], a = s.ask, [m0, m1, m2, m3, b0, b1, b2, b3] = s.m, y = 2 * k, q = (y - 64) * 512; // 512 to an LED
  for (let j = 0; j < W / 2 + 3; j++) {
    const x = 2 * j - 2;
    let u = 0, v = 0;
    for (let i = 0; i < N; i++) {
      const dx = 128 * x - bx[i], dy = 128 * y - by[i], w = div(s.mass[i] << 19, (dx * dx + dy * dy + CORE * 16384) >> 8); // 8192 to one
      u += dx * w, v += dy * w;
    }
    u >>= 11, v >>= 11;
    const p = (x - 32) * 512;
    a[2 * j] = (p * m0 + q * m1 - u * b0 - v * b1) >> 11, a[2 * j + 1] = (p * m2 + q * m3 - u * b2 - v * b3) >> 11;
  }
  for (let j = 0; j < W + 2; j += 2) for (let i = 0; i < 2; i++) o[2 * j + i] = a[j + i + 2], o[2 * j + i + 2] = (9 * (a[j + i + 2] + a[j + i + 4]) - a[j + i] - a[j + i + 6]) >> 4; // and those between
}

function level(s, row, far, gu, gv) { // how far each corner of a row lies from the middle of the nearest lamp, 1024 at its rim
  for (let x = 0; x <= W; x++) {
    const du = ((row[2 * x] + gu) & 16383) - 8192, dv = ((row[2 * x + 1] + gv) & 16383) - 8192;
    far[x] = (((du * du + dv * dv) >> 8) * s.inv) >> 18;
  }
}

export function draw(display, params) {
  const s = params.st, bx = [0, 0, 0], by = [0, 0, 0], gu = (s.gu >> 10) + 8192, gv = (s.gv >> 10) + 8192;
  for (let i = 0; i < N; i++) bx[i] = (s.x[i] + (s.vx[i] >> 10) * s.left) >> 9, by[i] = (s.y[i] + (s.vy[i] >> 10) * s.left) >> 9; // 128 to an LED
  for (let k = -1; k < 2; k++) ask(s, k, bx, by);
  for (let y = 0; y < H; y++) {
    const k = y >> 1, r = s.row;
    if (!(y & 1)) { // the row of corners between two that asked. Where the light set out bends so little from one to the next that a curve through four of them has it
      ask(s, k + 2, bx, by);
      const p = r[(k + 3) & 3], q = r[k & 3], o = r[(k + 1) & 3], n = r[(k + 2) & 3];
      for (let i = 0; i < 2 * W + 2; i++) s.mid[i] = (9 * (q[i] + o[i]) - p[i] - n[i]) >> 4;
    }
    const up = y & 1 ? s.mid : r[k & 3], now = y & 1 ? r[(k + 1) & 3] : s.mid;
    if (!y) level(s, up, s.far[0], gu, gv);
    const f = s.far[y & 1], n = s.far[~y & 1];
    level(s, now, n, gu, gv);
    for (let x = 0; x < W; x++) {
      const at = f[x], gx = mag(f[x + 1] - at), gy = mag(n[x] - at), g = max(SOFT, max(gx, gy) + ((3 * min(gx, gy)) >> 3)); // how much it changes in one LED
      let t = 0;
      if (2 * (at - 1024) < g && (s.cut < 256 || 3 * (s.hole - at) < 2 * g)) { // in a lamp or on its side
        const i = 2 * x, u = up[i], v = up[i + 1], a = up[i + 2] - u, b = up[i + 3] - v, c = now[i] - u, d = now[i + 1] - v; // how far apart two LEDs side by side see, and two one above the other
        const turn = mag(now[i + 2] - now[i] - a) + mag(now[i + 3] - now[i + 1] - b), many = mag(a) + mag(b) + mag(c) + mag(d); // how much that itself changes in one LED
        const small = clip(max((many - FINE[0]) >> FINE[1], (turn - FINE[2]) >> FINE[3]), 0, 256), o = s.over[min(1023, g >> 3)];
        const e = max(0, clip((((1024 - at) * o) >> 14) + 128, 0, 256) - ((clip((((s.hole - at) * o * 3) >> 16) + 128, 0, 256) * s.cut) >> 8));
        const det = (a >> 2) * (d >> 2) - (b >> 2) * (c >> 2), z = (((e * max(1024 - ((s.rim * at) >> 10), 1024 - s.rim)) >> 8) * (s.glow[(min(256 * s.area, mag(det)) * s.less) >> 20] + s.dim)) >> 10; // below nothing it is seen mirrored
        if (e > 12) t = s.tone[min(1024, (z * (256 - small)) >> 8) + (det < 0 ? 1025 : 0)]; // any darker and the panel would not show it
      }
      display.setPixel(x, y, t & 255, (t >> 8) & 255, (t >> 16) & 255);
    }
  }
}
