// ===== Patternflow pattern =====
// Title:   Gap Mode
// Family:  gap-mode
// Idea:    TODO-IDEA
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 831, sheet 833
// Round:   833
// ===============================
// @matrix 64x128
// @knobs Press=-1..1, Slab=0..3, Clear=0..1, Crowd=0.06..1
// Buttons: K4 tap TODO
//
// Knob 1: Press. TODO
// Knob 2: Slab. TODO
// Knob 3: Clear. TODO
// Knob 4: Crowd. TODO

const W = 64, H = 128, BIG = 16, SMALL = 20, N = BIG + SMALL; // how many bodies there are, and how many of them only come with K4
const TX = 98 * 65536, TY = 160 * 65536; // the room they are in, 65536 to an LED. What leaves it on one side comes in on the other, well outside the panel
const { max, min, abs, floor, imul, trunc, clz32 } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [32768, 65536 / 3, 65536, 69719]; // where the four knobs start, and what takes each from there to 65536
const HOLD = 110000; // how hard a body can be pressed before it gives way
const RIDGE = 640; // how wide the ridge is between two sides of a body, 256 to an LED
const RUN = 38, LAST = 600, FULL = 1000, SHOVE = 200000; // how fast a tap runs out, 256 LEDs to 1024, how long it lasts, how long before another counts in full and how hard it shoves what it passes
const GLIDE = 136; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const FAR = 3584; // from how far off they still draw each other in, 256 to an LED
const REACH = 20, FADE = 16168; // how many LEDs the light of a face reaches, and how much of it is left every sixteenth of an LED, 16384 to all
const INK = [
  [[0, 0], [205, 0x240e00], [410, 0x783200], [614, 0xf07806], [819, 0xffcd5a], [1024, 0xfffae1]],
  [[0, 0], [205, 0x000a28], [410, 0x002878], [614, 0x0a78e6], [819, 0x6ed2ff], [1024, 0xf0fcff]],
]; // the two lamps, from dark to as bright as they get, 1024 to all

const roots = new Uint16Array(769);
for (let i = 0; i < 769; i++) roots[i] = min(65535, floor(Math.sqrt((256 + i) * 4194304)));
function root(n) { // of a whole number under 4294967296, by a table and straight on between its steps
  if (n <= 0) return 0;
  const s = clz32(n) & 30, m = (n << s) >>> 0, i = (m >>> 22) - 256;
  return (roots[i] + (((roots[i + 1] - roots[i]) * ((m >>> 6) & 65535)) >>> 16)) >>> (s >> 1);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function mix(a, b, f) { // two colours, 256 to all of the second
  const m = (n) => (((a >>> n) & 255) * (256 - f) + ((b >>> n) & 255) * f) >> 8;
  return m(16) * 65536 + m(8) * 256 + m(0);
}
function deal(s, n) { // chance, from 0 to n - 1
  let h = imul(s.seed ^ 5, 2654435761) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0, h = imul(h, 1274126177) >>> 0, h = (h ^ (h >>> 13)) >>> 0, s.seed = h;
  return floor((((h >>> 8) & 65535) * n) / 65536);
}

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), to: new Int32Array(4), left: new Int32Array(4), on: 0, part: 0, seed: floor(Math.random() * 4294967296) >>> 0,
    waves: [0, 1, 2].map(() => ({ age: LAST, x: 0, y: 0, loud: 0 })), next: 0, calm: FULL, near: 0, spotx: 0, spoty: 0,
    stir: new Uint32Array(3), b: [], glow: new Int32Array(REACH * 16 + 1), bright: new Int32Array(513), half: new Int32Array(257), tone: new Uint32Array(1026),
  };
  for (let i = 0; i < 3; i++) s.stir[i] = deal(s, 65536) * 65536;
  for (let i = 0; i < N; i++) { // they begin spread out over the room
    const big = i < BIG, c = i % 3, r = floor(i / 3);
    const x = big ? floor((c * 2 + (r & 1)) * 1070000) + deal(s, 65536) * 8 : deal(s, 98) * 65536, y = big ? r * 1747626 + deal(s, 65536) * 12 : deal(s, 160) * 65536;
    s.b.push({
      x: x % TX, y: y % TY, vx: 0, vy: 0, a: deal(s, 65536) * 65536, w: 0, // where it is, how fast it goes, 16777216 to an LED in 1024th of a second, and how it is turned, 4294967296 to a turn
      size: big ? (i % 4 ? 2500 + deal(s, 2000) : 4800 + deal(s, 1200)) : 900 + deal(s, 900), long: 13000 + deal(s, 52536), // how big it is, 256 to an LED, and how long it is beside the others
      full: 20000 + deal(s, 45536), sink: 0, held: 0, // how far it has filled, whether it is giving way, and how hard it is pressed
      A: 0, B: 0, R: 0, c: 0, n: 0, much: 0, fx: 0, fy: 0, tq: 0, push: 0,
    });
  }
  let e = 16384 * 256;
  for (let i = 0; i <= REACH * 16; i++) s.glow[i] = max(0, (e >> 10) - 53), e = floor((e * FADE) / 16384); // 4096 to all
  for (let i = 0; i <= 512; i++) { const v = root(i * 37 * 16384); s.bright[i] = min(1120, (v * root(root(v * 16384) * 16384)) >> 18); }
  for (let i = 0; i <= 256; i++) s.half[i] = min(256, root(i * 256));
  for (let f = 0; f < 2; f++) for (let n = 0, j = 1; n < 513; n++) {
    const t = min(1023, n * 2);
    while (t >= INK[f][j][0]) j++;
    const [a, from] = INK[f][j - 1], [b, into] = INK[f][j];
    s.tone[f * 513 + n] = mix(from, into, div((t - a) * 256, b - a));
  }
  [0, 2, 0, 0.06].forEach((v, i) => { s.k[i] = s.to[i] = floor((v - LOW[i]) * SPAN[i] + 0.5); });
  shape(s);
  for (let i = 0; i < 260; i++) step(s, 16);
}

function shape(s) { // what K1, K2 and K4 make of each body
  const [k1, k2, , k4] = s.k;
  const room = k1 < 32768 ? 44000 + ((k1 * 21536) >> 15) : 65536 + (((k1 - 32768) * 24000) >> 15);
  s.hold = HOLD + max(0, k1 - 32768) * 24, s.hard = 20 + (max(0, k1 - 32768) >> 10), s.pull = 14, s.home = max(0, 32768 - k1) >> 9; // with K1 down they draw each other in from farther
  const long = k2 < 43691 ? (k2 * 3) >> 1 : 65536 + (k2 - 43691) * 8, edge = max(3900, 65536 - ((k2 * 3) >> 1)); // how far they are drawn out, and how round their corners are
  for (let i = 0; i < N; i++) {
    const b = s.b[i], big = i < BIG, much = big ? 65536 - (k4 >> 2) : k4; // with K4 up the big ones are smaller and the small ones are there
    b.much = big ? 4096 : k4 >> 4;
    let r = imul(b.size, (40632 + ((b.full * 24904) >>> 16)) >> 2) >> 14; // filled or not
    r = imul(r, room >> 4) >> 12, r = imul(r, much >> 4) >> 12;
    const out = 4096 + ((((long >> 4) * (b.long >> 4)) >> 12) * 5 >> 2), q = root(out * 4096); // how long it is for its width, 4096 to one
    b.A = (r * q * 29) >> 17, b.B = div(r * 3712, q), b.R = max(1, (b.B * (edge >> 4)) >> 12);
    b.c = sine((b.a >>> 16) + 16384), b.n = sine(b.a >>> 16);
  }
}

const met = { d: 0, x: 0, y: 0, e: 0 }; // what the last look found: how far off the face of a body is, 256 to an LED, and which way it looks, 16384 to one
function look(b, px, py) { // from a place beside the middle of a body
  const u = (px * b.c + py * b.n) >> 14, v = (py * b.c - px * b.n) >> 14, qx = abs(u) - b.A + b.R, qy = abs(v) - b.B + b.R;
  let gx = 0, gy = 0;
  met.e = 0;
  if (qx > 0 && qy > 0) { const r = max(1, root(qx * qx + qy * qy)); met.d = r - b.R, gx = div(qx * 16384, r), gy = div(qy * 16384, r); }
  else if (qx > 0) met.d = qx - b.R, gx = 16384;
  else if (qy > 0) met.d = qy - b.R, gy = 16384;
  else { // inside, the way the nearest face looks, and it turns over from one to the next along the ridges
    const to = clip(8192 + ((clip(qx - qy, -RIDGE, RIDGE) * (8388608 / RIDGE)) >> 10), 0, 16384);
    met.d = max(qx, qy) - b.R, gx = root(to * 16384), gy = root((16384 - to) * 16384);
    if (abs(u) < RIDGE) gx = div(gx * abs(u), RIDGE);
    if (abs(v) < RIDGE) gy = div(gy * abs(v), RIDGE);
    met.e = max(0, 16384 - ((gx * gx + gy * gy) >> 14));
  }
  if (u < 0) gx = -gx;
  if (v < 0) gy = -gy;
  met.x = (gx * b.c - gy * b.n) >> 14, met.y = (gx * b.n + gy * b.c) >> 14;
  return met.d;
}
function wrap(d, n) { return d > n >> 1 ? d - n : d < -(n >> 1) ? d + n : d; }

function touch(s, a, b, dx, dy) { // the corners and the middles of the long sides of one against the other
  const u = a.A - a.R, v = a.B - a.R, count = u > 64 ? 3 : 1;
  for (let i = 0; i < count; i++) for (let j = -1; j < 2; j += 2) {
    const p = count > 1 ? (i - 1) * u : 0, q = j * v, ax = (p * a.c - q * a.n) >> 14, ay = (p * a.n + q * a.c) >> 14;
    const g = look(b, ax - dx, ay - dy) - a.R;
    if (g > FAR) continue;
    if (g < 900) { // where two of them are close, nearest to the middle of the panel
      const x = wrap(a.x + ax * 256 - 32 * 65536, TX) >> 8, y = wrap(a.y + ay * 256 - 64 * 65536, TY) >> 8, off = abs(x) + abs(y);
      if (off < s.near) s.near = off, s.spotx = x + 8192, s.spoty = y + 16384;
    }
    let f = g < 384 ? (g - 384) * s.hard : (((((FAR - g) * (g - 384)) >> 8) * s.pull) >> 8); // closer than two LEDs they push each other off, and a little farther away they draw each other in
    f = max(-130000, count === 1 ? f * 3 : f);
    const fx = -(f * met.x) >> 14, fy = -(f * met.y) >> 14, fa = b.much, fb = a.much;
    a.fx += (fx * fa) >> 12, a.fy += (fy * fa) >> 12, b.fx -= (fx * fb) >> 12, b.fy -= (fy * fb) >> 12;
    a.tq += (((ax * fy - ay * fx) >> 8) * fa) >> 12, b.tq -= ((((ax - dx) * fy - (ay - dy) * fx) >> 8) * fb) >> 12;
    if (f < 0) a.push -= f, b.push -= f;
  }
}
function step(s, t) {
  for (const b of s.b) b.fx = b.fy = b.tq = b.push = 0;
  s.near = 1 << 20;
  for (let i = 1; i < N; i++) for (let j = 0; j < i; j++) {
    const a = s.b[i], b = s.b[j], dx = wrap(b.x - a.x, TX) >> 8, dy = wrap(b.y - a.y, TY) >> 8;
    const far = a.A + b.A + ((a.B + b.B) >> 1) + FAR;
    if (abs(dx) > far || abs(dy) > far) continue;
    touch(s, a, b, dx, dy), touch(s, b, a, -dx, -dy);
  }
  for (const o of s.waves) if (o.age < LAST) o.age += t;
  s.stir[0] += 18000 * t, s.stir[1] += 23000 * t, s.stir[2] += 27000 * t;
  for (let i = 0; i < N; i++) {
    const b = s.b[i], m = max(200, (b.A * b.B) >> 12), A = b.A >> 4, B = b.B >> 4, turn = max(8, div(m * (((A * A + B * B) >> 8) * 2 + 20), 1333)); // how heavy it is, and how hard to turn
    b.vx += div(clip(b.fx, -900000, 900000) * t * 17, m) + ((sine(floor(b.y / 160) + (s.stir[0] >>> 16)) * 220) >> 14) * t;
    b.vy += div(clip(b.fy, -900000, 900000) * t * 17, m) + ((sine(floor(b.x / 98) + (s.stir[1] >>> 16)) * 220) >> 14) * t;
    b.w += div(clip(b.tq, -700000, 700000) * t * 163, turn * 64);
    b.vx -= ((clip(wrap(b.x - 32 * 65536, TX) >> 12, -400, 400) * s.home) >> 7) * t, b.vy -= ((clip(wrap(b.y - 64 * 65536, TY) >> 12, -400, 400) * s.home) >> 7) * t; // with K1 down they huddle in the middle
    for (const o of s.waves) if (o.age < LAST) { // what a tap passes is shoved away from it
      const x = (wrap(b.x - o.x * 256, TX) >> 8), y = (wrap(b.y - o.y * 256, TY) >> 8), off = max(256, root(x * x + y * y)), past = o.age * RUN;
      if (off <= past && off > past - t * RUN) b.vx += div(x * 256, off) * ((SHOVE >> 8) * o.loud >> 8), b.vy += div(y * 256, off) * ((SHOVE >> 8) * o.loud >> 8);
    }
    b.vx -= ((b.vx >> 8) * t * 13) >> 5, b.vy -= ((b.vy >> 8) * t * 13) >> 5, b.w -= ((b.w >> 8) * t * 13) >> 5;
    b.x += (b.vx * t) >> 8, b.y += (b.vy * t) >> 8, b.a = (b.a + b.w * t) >>> 0;
    if (b.x < 0) b.x += TX; else if (b.x >= TX) b.x -= TX;
    if (b.y < 0) b.y += TY; else if (b.y >= TY) b.y -= TY;
    b.c = sine((b.a >>> 16) + 16384), b.n = sine(b.a >>> 16);
    if (i >= BIG) { b.full = 65536; continue; }
    b.held += ((b.push - b.held) * t) >> 8; // it fills until it is pressed too hard, gives way, and fills again
    if (b.sink) { b.full -= 96 * t; if (b.full < 3000) b.full = 3000, b.sink = 0; }
    else if (b.full += 5 * t, b.held > s.hold || b.full > 75000) b.sink = 1;
  }
}

export function update(dt, input, params) {
  const s = params.st, knob = (input && input.knobValues) || [];
  s.part += clip(floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  let t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = clip(floor(((knob[i] ?? [0, 2, 0, 0.06][i]) - LOW[i]) * SPAN[i] + 0.5), 0, 65536);
    if (to !== s.to[i]) s.to[i] = to, s.left[i] = GLIDE;
    if (to === s.k[i]) continue;
    s.k[i] += !s.on || t >= s.left[i] ? to - s.k[i] : div((to - s.k[i]) * t, s.left[i]), s.left[i] -= t;
  }
  s.on = 1, s.calm = min(FULL, s.calm + t);
  if (input && input.btnPressed && input.btnPressed[3]) {
    const o = s.waves[s.next];
    o.age = 0, o.x = s.spotx, o.y = s.spoty, o.loud = div(256 * s.calm, FULL), s.next = (s.next + 1) % 3, s.calm = 0;
  }
  shape(s);
  for (; t > 0; t -= 17) step(s, min(t, 17));
  shape(s);
}

export function draw(display, params) {
  const s = params.st, k3 = s.k[2], { glow, bright, half, tone } = s;
  const out = min(256, (65536 - k3) >> 7), inn = min(290, (k3 * 5) >> 9), lamp = s.stir[2] >>> 16, lx = sine(lamp + 16384), ly = sine(lamp);
  const list = []; // what is near enough to be seen, and where its middle is from the panel's corner
  for (const b of s.b) {
    if (b.B < 40) continue;
    const ca = abs(b.c), na = abs(b.n), ex = ((b.A * ca + b.B * na) >> 14) + 128, ey = ((b.A * na + b.B * ca) >> 14) + 128; // how far it goes to the side and up
    const far = REACH * 256;
    for (let y = (b.y >> 8) - (TY >> 8); y - ey - far < H * 256; y += TY >> 8) for (let x = (b.x >> 8) - (TX >> 8); x - ex - far < W * 256; x += TX >> 8) // it can come in on one side while it leaves on the other
      if (x + ex + far > 0 && y + ey + far > 0) list.push({ b, x, y, ex, ey, soft: min(256, div(b.B, 3)) });
  }
  const a0 = new Int32Array(33), a1 = new Int32Array(33), b0 = new Int32Array(33), b1 = new Int32Array(33), S = new Int32Array(33), X = new Int32Array(33), Y = new Int32Array(33), L = new Int32Array(33), E = new Int32Array(33), cover = new Int32Array(W);
  const row = (y, la, lb) => { // the light along every other LED of a row. A face alone gives none, only two that look at each other do
    E.fill(0), S.fill(0), X.fill(0), Y.fill(0), L.fill(0);
    for (const { b, x, y: by, ex, ey, soft } of list) {
      const py = y * 256 - by, far = REACH * 256;
      if (abs(py) > ey + far) continue;
      const i0 = max(0, (x - ex - far + 511) >> 9), i1 = min(32, (x + ex + far) >> 9);
      for (let i = i0; i <= i1; i++) {
        const d = look(b, i * 512 - x, py);
        if (d >= far) continue;
        const g = (glow[max(0, d) >> 4] * soft) >> 8, c = (met.x * lx + met.y * ly) >> 14;
        if (met.e) E[i] += ((g * g) >> 8) * (met.e >> 6);
        S[i] += g, X[i] += (g * met.x) >> 14, Y[i] += (g * met.y) >> 14, L[i] += (g * ((c * c) >> 14)) >> 14;
      }
    }
    for (let i = 0; i < 33; i++) {
      const q = S[i];
      if (q < 8) { la[i] = lb[i] = 0; continue; }
      let n = max(0, q * q - X[i] * X[i] - Y[i] * Y[i] - E[i]) >> 17;
      if (q > 8192) n = div(n * 8192, q); // where three or more meet they do not add up to more than two
      for (const o of s.waves) if (o.age < LAST) n += (n * max(0, 3584 - abs(root((i * 512 - o.x) * (i * 512 - o.x) + (y * 256 - o.y) * (y * 256 - o.y)) - o.age * RUN)) * o.loud) >> 18;
      const v = bright[min(512, n)], p = clip(div(L[i] * 256, q), 0, 256);
      la[i] = v * half[p], lb[i] = v * half[256 - p]; // 256 x 1024 to all
    }
  };
  let pa = a0, na = a1, pb = b0, nb = b1;
  row(0, pa, pb);
  for (let y = 0; y < H; y++) {
    if (y & 1) row(y + 1, na, nb);
    cover.fill(0);
    for (const { b, x, y: by, ex, ey } of list) { // how much of each LED is behind a body
      const py = y * 256 - by;
      if (abs(py) > ey) continue;
      const i0 = max(0, (x - ex + 255) >> 8), i1 = min(W - 1, (x + ex) >> 8);
      for (let i = i0; i <= i1; i++) cover[i] += clip(128 - look(b, i * 256 - x, py), 0, 256);
    }
    for (let x = 0; x < W; x++) {
      const i = x >> 1, j = i + (x & 1);
      let a, b;
      if (y & 1) a = (pa[i] + pa[j] + na[i] + na[j]) >> 2, b = (pb[i] + pb[j] + nb[i] + nb[j]) >> 2;
      else a = (pa[i] + pa[j]) >> 1, b = (pb[i] + pb[j]) >> 1;
      const c = min(256, cover[x]), w = out + (((inn - out) * c) >> 8);
      const p = tone[min(512, ((a >> 8) * w) >> 9)], q = tone[513 + min(512, ((b >> 8) * w) >> 9)];
      display.setPixel(x, y, min(255, (p >> 16) + (q >> 16)), min(255, ((p >> 8) & 255) + ((q >> 8) & 255)), min(255, (p & 255) + (q & 255)));
    }
    if (y & 1) [pa, na] = [na, pa], [pb, nb] = [nb, pb];
  }
}
