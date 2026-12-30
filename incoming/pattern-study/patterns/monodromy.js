// ===== Patternflow pattern =====
// Title:   Monodromy
// Family:  monodromy
// Idea:    Go once round any of three points on the panel and every line you cross is a little thicker than the last, from a hair to so thick that it closes up with the next. But you are back where you started, so somewhere on the way round the light has to break off all at once, and that is the hard edge. It runs from point to point or off the panel. The lines come out of the same sum. How thick they are is the angle round the points, and where they run is the distance to them, so they meet the edge squarely and wind in round each point. However the points lie, half of the panel is lit
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 796, sheet 798. Monodromy is the word for a value that comes back changed when you carry it once round a point. From memory
// Round:   798
// ===============================
// @matrix 64x128
// @knobs Coil=0..1, Lines=0..4, Tear=0..1, Comb=0..1
// Buttons: K3 tap throws a point
//
// Knob 1: winds the hard edge up. It leaves a point straight where the Lab opens it, and further up it goes round the point first and crosses the rest of the panel as one twisted band after another, with the lines cut to triangles between them
// Knob 2: how many lines there are, from two or three that fill the panel to eight round every point where the Lab opens it. Further up, every other line comes round out of step with the ones beside it, up to half a turn, so the one hard edge comes apart and the lines break off by turns
// Knob 3: pulls the lines open in three more places. In each, two points come out of one, turning opposite ways, and the lines bend round both
// Knob 4: combs it. At the low end, near where the Lab opens it, the edges stand upright and the lines lie across them like rungs. Further up the comb turns, the edges go over on their side and cross the panel at a slant, and at the high end they lie nearly flat with the lines standing between them
// Tap K3 and one of the three points is thrown along its way, the one with the most room before it, and never the same one twice running. Every line on the panel bends after it from that same frame on, and the edge that hangs on it is dragged along. It has slowed down again within a second and never leaves the panel. Now and then one is thrown a little way without a tap
const W = 64, H = 128, ROW = W / 2 + 1; // every other LED will do, in every other row
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const TOP = [1, 4, 1, 1]; // where the four knobs end
const FAR = 1248, OVER = 1152; // the furthest an LED is from a point, 8 to an LED, and how far a slope can come out over 1024 right by a point
const HOME = [[22, 36, 18, 28, 1], [42, 92, 18, 28, 1], [78, 62, 14, 50, -1]]; // the three points: where each has its middle, how far it goes to the side and up and down, and which way the lines thicken round it
const PACE = [[83, 67], [59, 73], [61, 47]]; // how fast, 65536 to a round for each 1024th of a second
const DRIFT = 210, KICK = 1700, MORE = 1100, EASE = 400, STOP = 1050; // how fast the lines thicken and break off, 4096 to a turn, what a swing adds, how long it takes to gather and how long to die away
const SLIP = 90; // how fast the lines go sideways, 1024 to the next one, in a second
const SLIT = 4, BORN = 14563; // a tear begins this many LEDs wide and only grows stronger, or a whole turn inside fewer would come out as loose dots. From BORN on, 65536 to all the way up K3, it counts in full and opens. The lines feel the one times the other, so every step of the knob does as much as the last
const HELD = [[17, 20, 17, 1], [47, 66, 20, -1], [18, 106, 18, 1]]; // the tears K3 pulls open: where, how far, and how fast each turns
const THROW = 8000, OWN = 4000, GATHER = 60, FADE = 300, REST = 350; // how far a tap throws a point along its way, 65536 to a round, and how far one goes by itself, how long the throw takes to gather, how long to die away, and how soon after a tap the next one counts
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const COUNT = [72, 150, 256, 280, 300]; // how many lines leave a point, at each whole turn of K2, 32 to one
const MIDDLE = 6800; // what the sum of the distances comes to in the middle of the panel, more or less. More lines or fewer open out from there
const COIL = 12, LEAN = 800; // how far the edge winds round a point, with K1 all the way up. At 16 there would be an edge to every line. And how far off that middle it winds from, or the middle of the panel would stand still
const EDGE = 48, GLOW = 150; // how soft the side of a line is, 256 to a line, and how bright the thinnest is, of 255
const ROWS = [[46, 28, 18], [0, 34, 60]], LINES = [[0, 30, 56], [80, 25, 17]]; // the comb, to the side and up and down, with K4 at its low end, in the middle and at its high end: how much of a turn from one LED to the next, 4096 to one, and how much of a line, 1024 to one. It turns the long way round and never gets so loose that the edge has a flat place to leap over
const MOST = 9; // and how many points there can be
const INK = [[0, 31, 10, 14], [50, 69, 25, 31], [110, 111, 71, 66], [170, 132, 149, 154], [220, 183, 218, 223], [255, 247, 254, 254]]; // where each colour stands from dark to light, and the colour

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, turn: 0, slide: 0, speed: 0, push: 0, wait: 1500, n: 0, rest: 999, last: 9, spin: 0, toss: new Int32Array(3), fly: new Int32Array(3),
    way: new Int32Array(6), px: new Int32Array(MOST), py: new Int32Array(MOST), sign: new Int32Array(MOST), many: 3, count: 256, coil: 0, odd: 0, open: 0, rx: 0, ry: 0, lx: 0, ly: 0,
    turns: new Int16Array(ROW * (H / 2 + 1)), lines: new Int16Array(ROW * (H / 2 + 1)), size: new Int32Array(256), low: new Int32Array(256), tone: new Uint32Array(256),
    angle: new Int16Array(OVER + 1), near: new Int16Array(OVER + 1), far: new Int16Array(FAR + 1), share: new Int32Array(FAR + 1), wave: new Int16Array(256),
  };
  for (let i = 0, a = 0; i < 256; i++) {
    while (i > INK[a + 1][0]) a++;
    for (let z = 1; z < 4; z++) s.tone[i] |= (INK[a][z] + div((INK[a + 1][z] - INK[a][z]) * (i - INK[a][0]), INK[a + 1][0] - INK[a][0])) << (8 * z - 8);
  }
  for (let i = 0; i < 256; i++) { const b = i & 127, w = (b * (128 - b)) >> 2; s.wave[i] = i < 128 ? w : -w; } // round once in 256, from -1024 to 1024
  for (let i = 0; i <= OVER; i++) { const n = min(i, 1024); s.angle[i] = arc(n), s.near[i] = ((log(1048576 + n * n) - 81920) * 904) >> 13; }
  for (let i = 1; i <= FAR; i++) s.share[i] = div(1 << 22, i);
  for (let i = 0; i <= FAR; i++) s.far[i] = (log(max(i, 24)) * 904) >> 12; // eight lines leave a point, so 904 for each time it is twice as far, 1024 to a line. Within three LEDs of it they would be finer than an LED, and stop
  for (let i = 0; i < 6; i++) s.way[i] = deal(s, 65536) << 8;
  s.turn = deal(s, 4096) << 10;
  place(s, 0);
  tune(s);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 65535) * n) >>> 16; }; // chance, from 0 to n - 1

const arc = (i) => (i * (524288 + 178 * (1024 - i)) + 524288) >> 20; // the angle whose tangent is i / 1024, 4096 to a turn

function log(v) { // how many times two goes into it, 4096 to one
  const n = 31 - Math.clz32(v);
  let m = n > 15 ? v >> (n - 15) : v << (15 - n), r = n << 12;
  for (let b = 2048; b; b >>= 1) { m = (m * m) >>> 15; if (m >= 65536) m >>= 1, r += b; }
  return r;
}

function tune(s) { // what the knobs stand for, each read as finely as it moves
  const { k } = s, at = min(3, k[1] >> 16), low = max(0, 2048 - (k[3] >> 4)), high = max(0, (k[3] >> 4) - 2048), comb = (z) => 16 * z[1] + div((z[0] - z[1]) * low + (z[2] - z[1]) * high, 128);
  s.coil = (COIL * k[0]) >> 4, s.odd = max(0, k[1] - 131072) >> 6, s.open = min(1024, div(k[2] << 10, BORN)), s.count = 16 * COUNT[at] + (((COUNT[at + 1] - COUNT[at]) * (k[1] - 65536 * at)) >> 12);
  s.rx = comb(ROWS[0]), s.ry = comb(ROWS[1]), s.lx = comb(LINES[0]), s.ly = -comb(LINES[1]); // which way it is combed
}

const swing = (s, a) => { const i = (a >> 8) & 255; return s.wave[i] + (((s.wave[(i + 1) & 255] - s.wave[i]) * (a & 255)) >> 8); };

function pair(s, x, y, r, a) { // two points as far from x, y as r, 64 to an LED, one turning each way
  const c = (r * swing(s, a + 16384)) >> 10, d = (r * swing(s, a)) >> 10;
  for (let i = 1; i > -2; i -= 2) s.px[s.many] = x + i * c, s.py[s.many] = y + i * d, s.sign[s.many++] = i;
}

function place(s, t) { // where the points are, 64 to an LED, or what moves slowly would go in steps
  for (let i = 0; i < 3; i++) {
    const h = HOME[i];
    const go = div(s.toss[i] * t, GATHER);
    s.toss[i] -= go, s.fly[i] += go - div(s.fly[i] * t, FADE); // a throw goes along the way the point is on, so it never leaves the panel
    for (let z = 0; z < 2; z++) s.way[2 * i + z] = (s.way[2 * i + z] + t * (PACE[i][z] + s.fly[i])) & 0xffffff;
    s.px[i] = 64 * h[0] + ((h[2] * swing(s, s.way[2 * i] >> 8)) >> 4), s.py[i] = 64 * h[1] + ((h[3] * swing(s, s.way[2 * i + 1] >> 8)) >> 4), s.sign[i] = h[4];
  }
  s.many = 3, s.spin = (s.spin + t) & 65535;
  if (s.k[2] > 0) for (const h of HELD) pair(s, 64 * h[0], 64 * h[1], max(64 * SLIT, (h[2] * s.k[2]) >> 10), s.spin * h[3]);
}

function toss(s, far) { // throws the point that has the most way before it, and not the one thrown last
  let best = -1, most = -1;
  for (let i = 0; i < 3; i++) if (i !== s.last) {
    const u = swing(s, (s.way[2 * i] >> 8) + 16384) * HOME[i][2], v = swing(s, (s.way[2 * i + 1] >> 8) + 16384) * HOME[i][3], m = (u < 0 ? -u : u) + (v < 0 ? -v : v);
    if (m > most) most = m, best = i;
  }
  s.last = best, s.toss[best] = max(s.toss[best], div(256 * far, FADE) - s.fly[best]); // one still on its way is only brought up to speed
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.rest = min(999, s.rest + t), s.wait -= t;
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(knobs[i], 0, TOP[i]) * 65536 + 0.5), d = to - k[i];
    if (d) k[i] = !s.on || (d > -128 && d < 128) ? to : k[i] + div(d * t, t + GLIDE), moved = true; // as the knobs stand when it starts
  }
  s.on = 1;
  if (moved) tune(s);
  if (s.wait <= 0) { s.wait = 1400 + deal(s, 2300); if (++s.n % 3) s.push += (deal(s, 2) ? 1 : -1) * (KICK + deal(s, MORE)); else toss(s, OWN); }
  if (input && input.btnPressed && input.btnPressed[2] && s.rest > REST) s.rest = 0, toss(s, THROW);
  const push = div(s.push * t, EASE);
  s.push -= push, s.speed += push - div(s.speed * t, STOP);
  s.turn = (s.turn + (DRIFT + s.speed) * t) & 4194303, s.slide = (s.slide + SLIP * t) & 2097151;
  place(s, t);
}

function measure(s, y, at) { // how far round the points each LED in a row is, 4096 to a turn, and how far out, 1024 to a line
  const { turns, lines, px, py, sign, many, angle, near, far, share, rx, ry, lx, ly, coil, count, open } = s, h = y - 64;
  for (let j = 0, x = 0; x <= W; j++, x += 2) {
    const w = x - 32;
    let a = (s.turn >> 10) + ((w * rx + h * ry) >> 4), b = -MIDDLE;
    for (let i = 0, one = 0, off = 0; i < many; i++) {
      const u = 64 * x - px[i], v = 64 * y - py[i], p = u < 0 ? -u : u, q = v < 0 ? -v : v, g = max(p, q), f = g & 7, z = g >> 3, n = (min(p, q) * (share[z] + (((share[z + 1] - share[z]) * f) >> 3))) >> 15;
      let c = p > q ? angle[n] : q ? 1024 - angle[n] : 0;
      if (u < 0) c = 2048 - c;
      if ((v < 0) === (sign[i] > 0)) c = -c;
      const l = far[z] + (((far[z + 1] - far[z]) * f) >> 3) + near[n], o = sign[i] > 0 ? l : -l;
      if (i < 3) a += c, b += o;
      else if (i & 1) one = c, off = o;
      else { const d = ((one + c + 2048) & 4095) - 2048; a += (((d * mag(d)) >> 11) * open) >> 10, b += ((off + o) * open) >> 10; } // how wide a tear looks from here, half a turn right on it. Squared, so a tear is felt close by and does not shove the edges across the panel
      if (i === 2) a += ((b + LEAN) * coil) >> 14; // the edge winds round the three points and not round what K3 opens
    }
    turns[at + j] = a & 4095, lines[at + j] = (s.slide >> 10) + (((b + ((w * lx + h * ly) >> 4)) * count) >> 12);
  }
}

const halfway = (a, b) => a + ((((b - a + 2048) & 4095) - 2048) >> 1); // a whole turn more or less is the same

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { turns, lines, size, low, share, tone, odd } = s;
  for (let y = 0; y <= H; y += 2) measure(s, y, (y >> 1) * ROW);
  size.fill(0);
  for (let y = 0, p = 0; y < H / 2; y++, p++) for (let j = 0; j < W / 2; j++, p++) size[((turns[p] + (lines[p] & 1024 ? odd : 0)) & 4095) >> 4]++;
  for (let i = 0, n = 0; i < 256; i++) low[i] = 16 * n, n += size[i];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = (y >> 1) * ROW + (x >> 1), v = y & 1 ? ROW : 0; // the ones between lie between
    const a = halfway(turns[p], turns[p + v]), b = (lines[p] + lines[p + v]) >> 1, next = (lines[p + 1] + lines[p + v + 1]) >> 1, c = x & 1 ? halfway(a, halfway(turns[p + 1], turns[p + v + 1])) : a, d = x & 1 ? (b + next) >> 1 : b;
    const t = (c + (d & 1024 ? odd : 0)) & 4095, l = d & 1023, rank = low[t >> 4] + size[t >> 4] * (t & 15); // a line is as thick as its place among them all, so however the points lie half is lit. Read between two counts, or a wide place would change in steps
    const side = clip((3 * max(mag(next - b), mag(lines[p + ROW] - lines[p]))) >> 2, 2 * EDGE, FAR); // where the lines crowd together their sides are an LED soft, or a gap finer than one would come out as dots
    const w = clip(((rank * (256 + EDGE)) >> 11) - 4 * (l < 512 ? 1023 - 2 * l : 2 * l - 1023) + 4 * side - 8 * EDGE, 0, 8 * side), glow = GLOW + (((255 - GLOW) * rank) >> 15), e = tone[(((w * glow) >> 8) * share[side]) >> 17];
    display.setPixel(x, y, e & 255, (e >> 8) & 255, (e >> 16) & 255);
  }
}
