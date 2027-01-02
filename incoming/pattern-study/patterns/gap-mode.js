// ===== Patternflow pattern =====
// Title:   Gap Mode
// Family:  gap-mode
// Idea:    Nothing that floats here gives any light. They are black slabs on
//          black, and all there is to see is the space between two of them.
//          Where two faces look at each other light stands in the gap. As they
//          come closer it burns white, and as they drift apart it goes dim and
//          then it is dark. Where they touch there is no gap, and it is dark
//          too. Its colour is the way the faces look, amber one way
//          and blue across it, and that way slowly turns. The slabs draw each
//          other in, turn until their long sides stand side by side and push
//          off when they are too close. Each one slowly swells. Pressed too
//          hard it gives way, and its neighbours slide into the room it left.
//          (Light can be squeezed into the gap between two pieces of metal,
//          brighter the narrower the gap, and that is called a gap mode. From
//          memory)
// Author:  patternflow-lab
// Date:    2027-01-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 831, sheet 833
// Round:   833
// ===============================
// @matrix 64x128
// @knobs Press=-1..2, Slab=0..3, Clear=0..1, Split=0.06..1
// Buttons: K4 tap sends a ring out from the gap nearest the middle. It sets off in the frame it is pressed and runs over the panel at one speed in three quarters of a second. Every gap it passes burns twice as bright for a moment, and the slabs it passes are shoved outward. A tap soon after another is weaker
//
// Knob 1: Press. How much room the slabs take. Down here they are small and far apart, and the light between them is wide and soft. It opens a third of the way up. Up here they are pressed together and all that is left is thin bright slits
// Knob 2: Slab. What they are. Down here they are round and only touch at a point, so the light is small crescents. On the way up they are drawn out and get corners. It opens at two thirds, where they are planks. Up here they are long thin bars that lie side by side in sheaves
// Knob 3: Clear. Which side the light is on. It opens down here, where the slabs are black and the gaps are lit. The first clicks draw a thin line along the middle of each slab while the gaps grow dim. Two thirds of the way up the lines are all there is, and from there they widen to the faces. Up here the gaps are black and every slab glows, and the harder it is pressed the whiter it burns
// Knob 4: Split. In how many pieces they are. It opens down here, where every slab is whole. The first clicks cut each of them in two from end to end, and the cut lights up as it opens. On the way up the halves get shorter and thinner, move apart and turn away from each other. Up here there are twice as many and the gaps are short strokes all over

const W = 64, H = 128, N = 10; // how many bodies there are. K4 makes two of each
const TX = 72 * 65536, TY = 136 * 65536; // the room they are in, 65536 to an LED. What leaves it on one side comes in on the other, outside the panel
const { max, min, abs, floor, imul, trunc, clz32 } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => trunc(a / b);
const LOW = [-1, 0, 0, 0.06], SPAN = [65536 / 3, 65536 / 3, 65536, 65536 / 0.94]; // where the four knobs start, and what takes each from there to 65536
const HOLD = 110000; // how hard a body can be pressed before it gives way
const RIDGE = 640; // how wide the ridge is between two sides of a body, 256 to an LED
const ROUND = 640; // the light takes every corner for at least this round, 256 to an LED, or its colour would jump where one goes by
const RUN = 30, LAST = 1000, FULL = 1000, SHOVE = 180000, UP = 280; // how fast a tap runs out, 256 LEDs to 1024, how long it lasts, how long before another counts in full, how hard it shoves what it passes and how long it takes to come up
const FAST = 110000; // the fastest a body goes, 7 LEDs a second, and its ends hardly turn faster
const EASE = 12; // slabs that are pressed together tremble, so they are drawn where they come to rest, a twelfth of a second behind
const GLIDE = 110; // the picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves
const GAP = 384; // how wide a gap is before it is lit in full, 256 to an LED. The narrower it gets from there the dimmer, and where two faces touch it is dark
const SEAM = 96; // how much farther apart than their faces they are held, 256 to an LED, so a gap that is pressed shut goes dim before it goes out
const FAR = 3584; // from how far off they still draw each other in, 256 to an LED
const REACH = [256, 220, 145, 40]; // how many sixteenths of an LED the light of a face reaches, what K1 adds to it when it is down and takes from it when it is up, and what K4 takes from it
const INK = [
  [[0, 0], [205, 0x240e00], [410, 0x783200], [614, 0xf07806], [819, 0xffcd5a], [1024, 0xfffae1]],
  [[0, 0], [205, 0x000a28], [410, 0x002878], [614, 0x0a78e6], [819, 0x6ed2ff], [1024, 0xf0fcff]],
]; // the two lamps, from dark to as bright as they get, 1024 to all

const roots = new Uint16Array(769);
for (let i = 0; i < 769; i++) roots[i] = min(65535, floor(Math.sqrt((256 + i) * 4194304)));
const backs = roots.map((r) => min(65535, floor(2147483648 / r))); // and one over each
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
    waves: [0, 1, 2, 3].map(() => ({ age: LAST, x: 0, y: 0, loud: 0, now: 0 })), next: 0, calm: FULL, near: 0, spotx: 0, spoty: 0,
    stir: new Uint32Array(3), b: [], p: [], two: 0, much: 0, slit: 0, dim: 0, glow: new Int32Array(REACH[0] + REACH[1] + 1), reach: 0, far: 0, gain: 0, bright: new Int32Array(513), half: new Int32Array(257), tone: new Uint32Array(1122),
  };
  for (let i = 0; i < 3; i++) s.stir[i] = deal(s, 65536) * 65536;
  for (let i = 0; i < N; i++) { // they begin spread out over the room
    const x = ((i & 1) * 2 + ((i >> 1) & 1)) * 1179648 + deal(s, 65536) * 10, y = (i >> 1) * 1782579 + deal(s, 65536) * 10, wide = i % 4 === 0;
    s.b.push({
      x: x % TX, y: y % TY, vx: 0, vy: 0, a: deal(s, 65536) * 65536, w: 0, // where it is, how fast it goes, 16777216 to an LED in 1024th of a second, and how it is turned, 4294967296 to a turn
      size: wide ? 3800 + deal(s, 900) : 2500 + deal(s, 2000), long: 24000 + deal(s, wide ? 14000 : 28000), // how big it is, 256 to an LED, and how long it is beside the others
      tilt: 600 + deal(s, 8000), slide: deal(s, 2) ? 900 + deal(s, 2600) : -900 - deal(s, 2600), // how the two halves of it turn from each other when K4 splits it, 65536 to a turn, and how far they slide, 4096 to their length
      full: 20000 + deal(s, 45536), sink: 0, held: 0, warm: 0, // how far it has filled, whether it is giving way, how hard it is pressed, and how bright that makes it with K3 up
      sx: 0, sy: 0, sa: 0, // where it is drawn and how it is turned there
      P: 0, Q: 0, T: 0, m: 0, turn: 0, most: 0,
    });
    const b = s.b[i];
    b.sx = b.x, b.sy = b.y, b.sa = b.a;
    for (let j = 0; j < 2; j++) s.p.push({ x: 0, y: 0, a: 0, c: 0, n: 0, A: 0, B: 0, R: 0, ox: 0, oy: 0, ex: 0, ey: 0, fx: 0, fy: 0, tq: 0, push: 0 });
  }
  for (let i = 0; i <= 512; i++) { const v = root(i * 37 * 16384); s.bright[i] = min(1120, (v * root(root(v * 16384) * 16384)) >> 18); }
  for (let i = 0; i <= 256; i++) s.half[i] = min(256, root(i * 256));
  for (let f = 0; f < 2; f++) for (let n = 0, j = 1; n < 561; n++) {
    const t = min(1023, n * 2);
    while (t >= INK[f][j][0]) j++;
    const [a, from] = INK[f][j - 1], [b, into] = INK[f][j];
    s.tone[f * 561 + n] = mix(from, into, div((t - a) * 256, b - a));
  }
  [0, 2, 0, 0.06].forEach((v, i) => { s.k[i] = s.to[i] = floor((v - LOW[i]) * SPAN[i] + 0.5); });
  shape(s);
  for (let i = 0; i < 260; i++) step(s, 16), shape(s); // the first four seconds, before anyone looks
}

function shape(s, seen) { // what K1, K2 and K4 make of each body
  const [k1, k2, , k4] = s.k;
  const less = (max(0, 21845 - k1) * 3) >> 1, past = (max(0, k1 - 21845) * 3) >> 2, firm = past + ((past * (32768 - past)) >> 17); // the clicks round where it opens do the most
  const room = 65536 + ((firm * 30000 - (less * 20000 + ((less * less) >> 15) * 24000)) >> 15);
  const thin = max(0, k2 - 43691), rest = (65536 - k4) >> 2, some = 65536 - ((rest * rest) >> 12); // the first clicks of K4 do the most
  const reach = REACH[0] + ((less * REACH[1] - firm * REACH[2]) >> 15) - ((some * REACH[3]) >> 16), fade = 16384 - div(51200, reach);
  if (reach !== s.reach) { // how much of the light of a face is left with every sixteenth of an LED, 4096 to all. With K1 down it gets farther
    s.reach = reach;
    for (let i = 0, e = 65535; i <= reach; i++) s.glow[i] = e, e = (e * fade) >> 14;
    for (let i = 0, last = s.glow[reach]; i <= reach; i++) s.glow[i] = (s.glow[i] - last) >> 4;
  }
  s.gain = 256 + ((some * 150) >> 16) + ((s.k[2] * 190) >> 16) + ((max(0, k4 - 20000) * 420) >> 16) + ((((past * past) >> 15) * 420 + ((less * less) >> 15) * 120) >> 15); // and the less far it gets the brighter it is
  s.hold = HOLD + firm * 24 + less * 4, s.hard = 20 + (firm >> 10) - ((less * 13) >> 15) + ((some * 50) >> 16) - (thin >> 11), s.pull = 9 - ((max(max(less * 2, thin * 3), some) * 9) >> 16), s.apart = 384 + ((less * 1900) >> 15) + ((some * 500) >> 16) + (thin >> 5), s.far = max(s.apart + 400, FAR - ((some * 1500) >> 16) - (thin >> 5)); // from how close they push each other off, and from how far they feel each other
  const late = max(0, k2 - 10923) >> 2, long = (k2 * 60 + late * 80 + ((late * late) >> 11) * 71 + max(0, k2 - 43691) * 90) >> 4, edge = max(3900, 65536 - k2 * 3); // how far they are drawn out, and how round their corners are
  const slim = 4096 + (k2 < 18000 ? div(k2 * 2000, 18000) : k2 < 43691 ? div((43691 - k2) * 2000, 25691) : div((43691 - k2) * 1900, 21845)); // and they are thick for that on the way up, and thin at the top
  const tilted = (k4 * 5 + max(0, k4 - 24000) * 5) >> 8, shrink = (k4 * 40 - max(0, k4 - 32768) * 20) >> 8, lean = min(k4, 32768) >> 5, thinnest = k4 > 0 ? min(128, 64 + (k4 >> 7)) : 128, open = min(4096, k4 * 24), cut = (min(8192, k4 * 2) * 35) >> 12, apart = cut + ((k4 * 270 + max(0, k4 - 24000) * 400) >> 16); // the first click of K4 cuts every one of them in two from end to end. The cut comes out of the halves, and from there they get shorter and thinner, move apart and turn. They give up room from the first clicks, or they would still be shoving each other about after the hand has stopped
  s.slit = min(256, (k4 * 40) >> 10), s.dim = 256 - ((s.slit * max(0, 80 - (k4 >> 10))) >> 8); // the faces in the cut light up as it opens, and while they do all of them give a little less
  s.two = k4 > 0 ? 2 : 1, s.much = k4 > 0 ? 3072 + (min(4096, k4 >> 2) >> 2) : 4096;
  for (let i = 0; i < N; i++) {
    const b = s.b[i];
    let r = imul(b.size, (40632 + ((b.full * 24904) >>> 16)) >> 2) >> 14; // filled or not
    r = imul(r, room >> 4) >> 12;
    const out = 4096 + ((((long >> 4) * (b.long >> 4)) >> 12) * 5 >> 2), q = root(out * 4096), A = (((r * q) >> 5) * 29) >> 12, B = (div(r * 3712, q) * slim) >> 12; // how long it is for its width, 4096 to one
    const half = (B * (8192 - open - lean)) >> 13, A2 = A - ((A * shrink) >> 14), B2 = max(thinnest, half + ((half * (k4 >> 4) * 14) >> 18) - cut), R2 = max(1, (B2 * (edge >> 4)) >> 12);
    b.T = (((b.tilt * (65536 - ((thin * 11) >> 2))) >> 16) * tilted) >> 12, b.P = (((A2 * b.slide) >> 12) * ((k4 >> 6) + (((k4 >> 6) * (k4 >> 6) * 3) >> 10))) >> 12; // how the halves are turned, how far along they are and how far across. They never touch each other
    b.Q = B - half + ((max(0, ((A2 * sine(b.T) + B2 * sine(b.T + 16384)) >> 14) - half) * open) >> 12) + apart;
    const Ae = A2 >> 4, Be = B2 >> 4, Pe = b.P >> 4, Qe = b.Q >> 4;
    b.m = max(150, ((A2 * B2) >> 13) * s.two), b.turn = max(8, div(b.m * (((Ae * Ae + Be * Be + (Pe * Pe + Qe * Qe) * 3) >> 8) * 2 + 20), 1333)), b.most = div(1200000000, A2 + abs(b.P) + 500); // how heavy it is, how hard to turn, and how fast it turns at most
    for (let j = 0; j < 2; j++) { const p = s.p[i * 2 + j]; p.A = A2, p.B = B2, p.R = R2; }
  }
  place(s, seen);
}
function place(s, seen) { // where the halves are, for the pressing or for the eye
  for (let i = 0; i < N; i++) {
    const b = s.b[i], bx = seen ? b.sx : b.x, by = seen ? b.sy : b.y, ba = seen ? b.sa : b.a, c = sine((ba >>> 16) + 16384), n = sine(ba >>> 16);
    for (let j = 0; j < s.two; j++) {
      const p = s.p[i * 2 + j], g = j ? -1 : 1;
      p.ox = g * ((b.P * c - b.Q * n) >> 14), p.oy = g * ((b.P * n + b.Q * c) >> 14);
      p.x = bx + p.ox * 256, p.y = by + p.oy * 256, p.a = (ba + g * b.T * 65536) >>> 0;
      if (p.x < 0) p.x += TX; else if (p.x >= TX) p.x -= TX;
      if (p.y < 0) p.y += TY; else if (p.y >= TY) p.y -= TY;
      p.c = sine((p.a >>> 16) + 16384), p.n = sine(p.a >>> 16);
    }
  }
}

const edge = { r: 0, x: 0, y: 0 }; // how far off a corner is and which way, 16384 to one
function round(qx, qy) {
  const n = qx * qx + qy * qy, s = clz32(n) & 30, h = s >> 1, m = (n << s) >>> 0, i = (m >>> 22) - 256, f = (m >>> 6) & 65535;
  const back = backs[i] - (((backs[i] - backs[i + 1]) * f) >>> 16);
  edge.r = (roots[i] + (((roots[i + 1] - roots[i]) * f) >>> 16)) >>> h, edge.x = floor(((qx << h) * back) / 131072), edge.y = floor(((qy << h) * back) / 131072);
}
const met = { d: 0, x: 0, y: 0, e: 0, v: 0 }; // what the last look found: how far off the face of a body is, 256 to an LED, which way it looks, 16384 to one, and how far across the body the place is
function look(b, px, py, R = b.R, side = 0, whole = 0, in_ = R) { // from a place beside the middle of a body. A half that is still whole with the other one has no face on that side yet, and no corners there
  const u = (px * b.c + py * b.n) >> 14, v = (py * b.c - px * b.n) >> 14, near = v * side;
  if (near < 0) R = in_;
  const qx = abs(u) - b.A + R; let qy = abs(v) - b.B + R;
  if (near < 0 && whole > 0 && qy <= R) whole = (whole * min(256, div((b.B - abs(v)) * 256, (((256 - whole) * b.B) >> 7) + 1))) >> 8, qy += (near * whole) >> 7; // and as far as the cut is open it has one close to it
  let gx = 0, gy = 0;
  met.e = 0, met.v = v;
  if (qx > 0 && qy > 0) round(qx, qy), met.d = edge.r - R, gx = edge.x, gy = edge.y;
  else if (qx > qy) met.d = qx - R, gx = 16384;
  else met.d = qy - R, gy = 16384;
  if (met.d < 0) { // inside, the way the nearest face looks turns over from one to the next along the ridges, and the deeper in the wider they are
    const r = clip((R - max(qx, qy)) * 2, 1, RIDGE), to = 8192 + div(clip(qx - qy, -r, r) * 8192, r), ru = clip(b.A - R, 1, RIDGE), off = v + ((side * whole * b.B) >> 8), rv = clip((b.B + ((whole * b.B) >> 8)) >> 1, 1, RIDGE), t = min(256, div(-met.d * 256, max(1, R)));
    let hx = root(to * 16384), hy = root((16384 - to) * 16384);
    if (abs(u) < ru) hx = div(hx * abs(u), ru);
    if (abs(off) < rv) hy = div(hy * abs(off), rv);
    if ((off < 0) !== (v < 0)) hy = -hy;
    gx += ((hx - gx) * t) >> 8, gy += ((hy - gy) * t) >> 8;
    met.e = max(0, 16384 - ((gx * gx + gy * gy) >> 14));
  }
  if (u < 0) gx = -gx;
  if (v < 0) gy = -gy;
  met.x = (gx * b.c - gy * b.n) >> 14, met.y = (gx * b.n + gy * b.c) >> 14;
  return met.d;
}
function wrap(d, n) { return d > n >> 1 ? d - n : d < -(n >> 1) ? d + n : d; }

function touch(s, a, b, dx, dy) { // the corners of one and a few places between them, along the side that looks at the other
  const u = a.A - a.R, v = a.B - a.R, count = u <= 64 ? 1 : a.A > 1536 && a.A > a.B * 3 ? 5 : 3, q = dy * a.c - dx * a.n < 0 ? -v : v;
  for (let i = 0; i < count; i++) {
    const p = count > 1 ? div((i * 2 - count + 1) * u, count - 1) : 0, ax = (p * a.c - q * a.n) >> 14, ay = (p * a.n + q * a.c) >> 14;
    const g = look(b, ax - dx, ay - dy) - a.R - SEAM;
    if (g > s.far) continue;
    if (g < -512) { const r = max(1, root(dx * dx + dy * dy)); met.x = div(-dx * 16384, r), met.y = div(-dy * 16384, r); } // where one lies right across the other they go straight apart
    if (g < 900) { // where two of them are close, nearest to the middle of the panel
      const x = wrap(a.x + ax * 256 - 32 * 65536, TX) >> 8, y = wrap(a.y + ay * 256 - 64 * 65536, TY) >> 8, off = abs(x) + abs(y);
      if (off < s.near) s.near = off, s.spotx = x + 8192, s.spoty = y + 16384;
    }
    let f = g < s.apart ? (g - s.apart) * s.hard : (((((s.far - g) * (g - s.apart)) >> 8) * s.pull) >> 8); // a little farther away they draw each other in
    const o = (sine((b.a - a.a) >>> 15) * (s.far - max(0, g))) >> 11; // and two faces turn until they stand side by side
    a.tq += (o * s.w) >> 12, b.tq -= (o * s.w) >> 12;
    f = max(-80000, count === 1 ? f * 3 : f);
    const fx = -(f * met.x) >> 14, fy = -(f * met.y) >> 14, fa = s.w, fb = s.w;
    a.fx += (fx * fa) >> 12, a.fy += (fy * fa) >> 12, b.fx -= (fx * fb) >> 12, b.fy -= (fy * fb) >> 12;
    a.tq += ((((ax >> 4) * fy - (ay >> 4) * fx) >> 10) * fa) >> 6, b.tq -= (((((ax - dx) >> 4) * fy - ((ay - dy) >> 4) * fx) >> 10) * fb) >> 6;
    if (f < 0) a.push -= (f * s.w) >> 12, b.push -= (f * s.w) >> 12;
  }
}
function step(s, t) {
  s.w = (s.much * s.much) >> 12;
  for (const b of s.p) b.fx = b.fy = b.tq = b.push = 0, b.ex = (b.A * abs(b.c) + b.B * abs(b.n)) >> 14, b.ey = (b.A * abs(b.n) + b.B * abs(b.c)) >> 14; // how far it goes to the side and up
  s.near = 1 << 20;
  for (let i = 2; i < N * 2; i += 3 - s.two) for (let j = 0; j < (i & -2); j += 3 - s.two) {
    const a = s.p[i], b = s.p[j], dx = wrap(b.x - a.x, TX) >> 8, dy = wrap(b.y - a.y, TY) >> 8;
    if (abs(dx) > a.ex + b.ex + s.far || abs(dy) > a.ey + b.ey + s.far) continue;
    touch(s, a, b, dx, dy), touch(s, b, a, -dx, -dy);
  }
  for (const o of s.waves) if (o.age < LAST) o.age += t;
  s.stir[0] += 18000 * t, s.stir[1] += 23000 * t, s.stir[2] += 27000 * t;
  for (let i = 0; i < N; i++) {
    const b = s.b[i], m = b.m, turn = b.turn;
    let fx = 0, fy = 0, tq = 0, push = 0;
    for (let j = 0; j < s.two; j++) { const p = s.p[i * 2 + j], x = clip(p.fx, -900000, 900000), y = clip(p.fy, -900000, 900000); fx += x, fy += y, push += p.push, tq += clip(p.tq, -700000, 700000) + (((p.ox >> 4) * y - (p.oy >> 4) * x) >> 4); }
    b.vx += div(clip(fx, -900000, 900000) * t * 68, m) + ((sine(floor(b.y / 136) + (s.stir[0] >>> 16)) * 1100) >> 14) * t;
    b.vy += div(clip(fy, -900000, 900000) * t * 68, m) + ((sine(floor(b.x / 72) + (s.stir[1] >>> 16)) * 1100) >> 14) * t;
    b.w += (div(clip(tq, -700000, 700000) * t, turn) * 652) >> 6;
    for (const o of s.waves) if (o.age < LAST) { // what a tap passes is shoved away from it
      const x = (wrap(b.x - o.x * 256, TX) >> 8), y = (wrap(b.y - o.y * 256, TY) >> 8), off = max(256, root(x * x + y * y)), past = o.age * RUN;
      if (off <= past && off > past - t * RUN) b.vx += div(x * 256, off) * ((SHOVE >> 8) * o.loud >> 8), b.vy += div(y * 256, off) * ((SHOVE >> 8) * o.loud >> 8);
    }
    const most = b.most;
    b.vx = clip(b.vx - (b.vx >> 8) * t * 4, -FAST, FAST), b.vy = clip(b.vy - (b.vy >> 8) * t * 4, -FAST, FAST), b.w = clip(b.w - (b.w >> 8) * t * 5, -most, most);
    b.x += (b.vx * t) >> 8, b.y += (b.vy * t) >> 8, b.a = (b.a + b.w * t) >>> 0;
    if (b.x < 0) b.x += TX; else if (b.x >= TX) b.x -= TX;
    if (b.y < 0) b.y += TY; else if (b.y >= TY) b.y -= TY;
    b.sx += (wrap(b.x - b.sx, TX) * t * EASE) >> 10, b.sy += (wrap(b.y - b.sy, TY) * t * EASE) >> 10, b.sa = (b.sa + ((((b.a - b.sa) >> 8) * t * EASE) >> 2)) >>> 0;
    if (b.sx < 0) b.sx += TX; else if (b.sx >= TX) b.sx -= TX;
    if (b.sy < 0) b.sy += TY; else if (b.sy >= TY) b.sy -= TY;
    b.warm += ((b.held - b.warm) * t) >> 8;
    b.held += ((push - b.held) * t) >> 8; // it fills until it is pressed too hard. Then it gives way and fills again
    if (b.sink) { b.sink = min(400, b.sink + t), b.full -= min(b.sink >> 3, 6 + (b.full >> 10)) * t; if (b.full < 3000) b.full = 3000, b.sink = 0; }
    else if (b.full += 5 * t, b.held > s.hold || b.full > 75000) b.sink = 1;
  }
  place(s);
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
    o.age = 0, o.x = s.spotx, o.y = s.spoty, o.loud = div(s.calm * s.calm, FULL * FULL >> 8), s.next = (s.next + 1) & 3, s.calm = 0;
  }
  shape(s);
  for (; t > 0; t -= 18) step(s, min(t, 18)); // in short steps, or long bars that are pressed together tremble
  shape(s, 1);
}

export function draw(display, params) {
  const s = params.st, k3 = s.k[2], { glow, bright, half, tone } = s;
  let wait = (65536 - k3) >> 4; // K3 draws a line along the middle of every slab within its first clicks, the gaps are dark before it is two thirds of the way up, and from there on the lines widen to the faces
  for (let i = 0; i < 4; i++) wait = (wait * wait) >> 12;
  const open = max(0, 65536 - ((k3 * 25) >> 4)) >> 8, out = (open * (open + 256)) >> 9, soon = 4096 - wait, late = ((k3 >> 4) * (8192 - (k3 >> 4))) >> 12, inn = min(250, (root(k3 * 8) + ((k3 * 135) >> 12)) >> 1), still = ((65536 - (((k3 >> 4) * (k3 >> 4)) >> 8)) * 13) >> 4, lamp = s.stir[2] >>> 16, lx = sine(lamp + 16384), ly = sine(lamp);
  for (const o of s.waves) o.now = (div(o.loud * min(UP, o.age) * (300 - ((s.k[3] * 2) >> 10)), UP << 8) * min(256, max(0, LAST - o.age))) >> 8; // a tap comes up in a few frames and burns twice as bright where it passes, and it dies away behind more slowly than it comes. With K4 up there is more for it to light and it burns less
  const keep = imul(inn, 65536 - ((k3 * 96) >> 8)) >> 16, own = s.p.map((b, k) => { // and from there on every slab has a light of its own, for the lamp it faces, and the harder it is pressed the brighter that is
    const c = (b.c * ly - b.n * lx) >> 14, p = clip((((c * c) >> 14) * 640 >> 14) - 192, 0, 256), warm = s.b[k >> 1].warm, f = (240 * soon + ((div(min(s.hold, warm) * 510, s.hold) * (k3 >> 4)) >> 12) * late) >> 12;
    return [(f * half[p]) >> 8, (f * half[256 - p]) >> 8, div(614400, max(1, b.B))];
  });
  const blunt = min(248, (s.k[3] * 600) >> 16); // the ends of what K4 has split hardly give light, or the colour jumps where one slides past
  const list = []; // what is near enough to be seen, and where its middle is from the panel's corner
  for (let k = 0; k < N * 2; k += 3 - s.two) {
    const b = s.p[k];
    const ca = abs(b.c), na = abs(b.n), ex = ((b.A * ca + b.B * na) >> 14) + 128, ey = ((b.A * na + b.B * ca) >> 14) + 128; // how far it goes to the side and up
    const far = s.reach * 16;
    for (let y = (b.y >> 8) - (TY >> 8); y - ey - far < H * 256; y += TY >> 8) for (let x = (b.x >> 8) - (TX >> 8); x - ex - far < W * 256; x += TX >> 8) // it can come in on one side while it leaves on the other
      if (x + ex + far > 0 && y + ey + far > 0) list.push({ b, own: own[k], x, y, ex, ey, soft: (min(256, (b.B * 3) >> (3 - s.two)) * s.dim) >> 8, side: s.two < 2 ? 0 : k & 1 ? -1 : 1, mid: s.b[k >> 1].Q });
  }
  const G = (W >> 2) + 1, mid = new Int32Array(G), low = new Int32Array(G), S = new Int32Array(G), X = new Int32Array(G), Y = new Int32Array(G), L = new Int32Array(G), E = new Int32Array(G), D = new Int32Array(G), one = new Int32Array(G), two = new Int32Array(G), thru = new Int32Array(W), fa = new Int32Array(W), fb = new Int32Array(W);
  const row = (y, la, lb) => { // the light along every fourth LED of a row. A face alone gives none, only two that look at each other do
    E.fill(0), D.fill(0), S.fill(0), X.fill(0), Y.fill(0), L.fill(0), one.fill(65536), two.fill(65536);
    for (const { b, x, y: by, ex, ey, soft, side, mid } of list) {
      const whole = side ? 256 - s.slit : 0, R = max(b.R, min(ROUND, b.B + ((b.B * whole) >> 8))), in_ = (R * (256 - whole)) >> 8;
      const py = y * 256 - by, far = s.reach * 16;
      if (abs(py) > ey + far) continue;
      const i0 = max(0, (x - ex - far + 1023) >> 10), i1 = min(G - 1, (x + ex + far) >> 10);
      for (let i = i0; i <= i1; i++) { // of the two halves of one body the farther one only counts as far as the cut is open
        const d = look(b, i * 1024 - x, py, R, side, whole, in_), h = met.v * side + mid < 0 ? d + whole * 4 : d;
        if (d >= far) continue;
        if (h < one[i]) two[i] = one[i], one[i] = h; else if (h < two[i]) two[i] = h; // how far off the nearest two faces are, which together is how wide the gap is
        const end = (met.x * b.c + met.y * b.n) >> 20, lit = side ? (((soft * (s.slit + (((256 - s.slit) * clip(met.v * side + mid + 128, 0, 256)) >> 8))) >> 8) * (256 - ((end * end * blunt) >> 16))) >> 8 : soft, g = (glow[max(0, d) >> 4] * lit) >> 8, c = (met.x * lx + met.y * ly) >> 14;
        if (met.e) E[i] += ((g * g) >> 8) * (met.e >> 6), D[i] += (g * met.e) >> 14;
        S[i] += g, X[i] += (g * met.x) >> 14, Y[i] += (g * met.y) >> 14, L[i] += (g * ((c * c) >> 14)) >> 14;
      }
    }
    for (let i = 0; i < G; i++) {
      const q = S[i];
      if (q < 8) { la[i] = lb[i] = 0; continue; }
      let n = floor(max(0, q * q - X[i] * X[i] - Y[i] * Y[i] - E[i]) / 131072);
      if (q > 8192) n = div(n * 8192, q); // where three or more meet they do not add up to more than two
      const wide = (clip(one[i] + two[i], 0, GAP) * 170) >> 8;
      n = (((n * s.gain) >> 8) * wide) >> 8;
      for (const o of s.waves) if (o.age < LAST) {
        const on = root((i * 1024 - o.x) * (i * 1024 - o.x) + (y * 256 - o.y) * (y * 256 - o.y)) - o.age * RUN, near = max(0, 256 - (on > 0 ? div(on, 48) : div(-on, 64)));
        n += (((n * ((near * near * (768 - near * 2)) >> 16)) >> 8) * o.now) >> 8;
      }
      const v = bright[min(512, n)], p = clip(div(L[i] * 640, max(8, q - D[i])) - 192, 0, 256); // mostly the one lamp or the other
      la[i] = v * half[p], lb[i] = v * half[256 - p]; // 256 x 1024 to all
    }
  };
  let pa = new Int32Array(G), na = new Int32Array(G), pb = new Int32Array(G), nb = new Int32Array(G);
  row(0, na, nb);
  for (let y = 0; y < H; y++) {
    const yy = y & 3;
    if (!yy) [pa, na] = [na, pa], [pb, nb] = [nb, pb], row(y + 4, na, nb);
    for (let i = 0; i < G; i++) mid[i] = pa[i] * (4 - yy) + na[i] * yy, low[i] = pb[i] * (4 - yy) + nb[i] * yy;
    thru.fill(out), fa.fill(0), fb.fill(0);
    for (const { b, own, x, y: by, ex, ey } of list) { // how much of each LED is behind a body, and how bright that one is there. Along its middle it is brightest
      const py = y * 256 - by, from = ((b.B * (still >> 4)) >> 12) - 128;
      if (abs(py) > ey + 192) continue;
      const i0 = max(0, (x - ex + 63) >> 8), i1 = min(W - 1, (x + ex + 192) >> 8);
      for (let i = i0; i <= i1; i++) {
        const d = look(b, i * 256 - x, py), in_ = min(256, -d - from);
        if (!k3) { thru[i] -= clip(128 - d, 0, 256); continue; }
        thru[i] += ((((keep * max(0, in_)) >> 8) - thru[i]) * clip(128 - d, 0, 256)) >> 8;
        if (in_ > 0) { const h = (in_ * (106 + ((max(0, b.B - abs(met.v)) * own[2]) >> 12))) >> 8; fa[i] = max(fa[i], (own[0] * h) >> 8), fb[i] = max(fb[i], (own[1] * h) >> 8); }
      }
    }
    for (let x = 0; x < W; x++) {
      const i = x >> 2, xx = x & 3, a = (mid[i] * (4 - xx) + mid[i + 1] * xx) >> 12, b = (low[i] * (4 - xx) + low[i + 1] * xx) >> 12;
      const w = max(0, thru[x]); // how much of the light comes through
      const p = tone[min(560, ((a * w) >> 9) + fa[x])], q = tone[561 + min(560, ((b * w) >> 9) + fb[x])], g = (p >> 8) & 255, h = (q >> 8) & 255;
      display.setPixel(x, y, min(255, (p >> 16) + (q >> 16)), min(255, g + h - (min(g, h) >> 1)), min(255, (p & 255) + (q & 255)));
    }
  }
}
