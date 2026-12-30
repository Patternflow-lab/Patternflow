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
// Buttons: K3 tap tears the lines open
//
// Knob 1: winds the hard edge up. It leaves a point straight where the Lab opens it, and further up it goes round the point first and crosses the rest of the panel as one twisted band after another, with the lines cut to triangles between them
// Knob 2: how many lines there are, from two or three that fill the panel to eight round every point where the Lab opens it. Further up, every other line comes round out of step with the ones beside it, up to half a turn, so the one hard edge comes apart and the lines break off by turns
// Knob 3: pulls the lines open in three more places. In each, two points come out of one, turning opposite ways, and the lines bend round both
// Knob 4: combs it. At the low end, near where the Lab opens it, the edges stand upright and the lines lie across them like rungs. Further up the comb turns, the edges go over on their side and cross the panel at a slant, and at the high end they lie nearly flat with the lines standing between them
// Tap K3 and the light begins to tear in that same frame. Two points come out of one place and an edge grows between them, across half of the panel in half a second. It bends the light close by and leaves the edges further off alone. A few seconds later the points draw together again and the edge is gone. It also happens by itself now and then, more slowly
const W = 64, H = 128, N = W * H;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, 0], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const FAR = 1248, OVER = 1152; // the furthest an LED is from a point, 8 to an LED, and how far a slope can come out over 1024 right by a point
const HOME = [[22, 36, 18, 28, 1], [42, 92, 18, 28, 1], [78, 62, 14, 50, -1]]; // the three points: where each has its middle, how far it goes to the side and up and down, and which way the lines thicken round it
const PACE = [[83, 67], [59, 73], [61, 47]]; // how fast, 65536 to a round for each 1024th of a second
const DRIFT = 210, KICK = 1700, MORE = 1100, EASE = 400, STOP = 1050; // how fast the lines thicken and break off, 4096 to a turn, what a swing adds, how long it takes to gather and how long to die away
const SLIP = 90; // how fast the lines go sideways, 1024 to the next one, in a second
const HELD = [[17, 20, 17, 1], [47, 66, 20, -1], [18, 106, 18, 1]]; // the tears K3 pulls open: where, how far, and how fast each turns
const TEARS = 4, OPEN = 5600, REST = 350, SHUT = 680; // how many tears a tap can have open, how long one is, how soon after a tap the next one counts, and how long a tear sent away takes to close
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const COUNT = [72, 150, 256, 280, 300]; // how many lines leave a point, at each whole turn of K2, 32 to one
const MIDDLE = 5200; // what the sum of the distances comes to in the middle of the panel, more or less. More lines or fewer open out from there
const COIL = 12; // how far the edge winds round a point, with K1 all the way up. At 16 there would be an edge to every line
const EDGE = 48, GLOW = 150; // how soft the side of a line is, 256 to a line, and how bright the thinnest is, of 255
const ROWS = [[46, 28, 18], [0, 34, 60]], LINES = [[0, 30, 56], [80, 25, 17]]; // the comb, to the side and up and down, with K4 at its low end, in the middle and at its high end: how much of a turn from one LED to the next, 4096 to one, and how much of a line, 1024 to one. It turns the long way round and never gets so loose that the edge has a flat place to leap over
const MOST = 9 + 2 * TEARS; // and how many points there can be
const INK = [[0, 31, 10, 14], [50, 69, 25, 31], [110, 111, 71, 66], [170, 132, 149, 154], [220, 183, 218, 223], [255, 247, 254, 254]]; // where each colour stands from dark to light, and the colour

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), now: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, turn: 0, slide: 0, speed: 0, push: 0, wait: 1500, n: 0, rest: 999, last: 0, spin: 0,
    way: new Int32Array(6), px: new Int32Array(MOST), py: new Int32Array(MOST), sign: new Int32Array(MOST), many: 3, firm: 3, count: 256, coil: 0, odd: 0, rx: 0, ry: 0, lx: 0, ly: 0,
    tear: Array.from({ length: TEARS }, () => ({ x: 0, y: 0, a: 0, r: 0, age: 0, slow: 1, left: 0, held: 0, shut: 0 })),
    rows: Array.from({ length: 6 }, () => new Int32Array(W / 2 + 1)), key: new Uint8Array(N), line: new Uint8Array(N), size: new Int32Array(256), wide: new Int16Array(256), glow: new Int16Array(256), tone: new Uint32Array(256),
    angle: new Int16Array(OVER + 1), near: new Int16Array(OVER + 1), far: new Int16Array(FAR + 1), share: new Int32Array(FAR + 1), wave: new Int16Array(256),
  };
  for (let i = 0, a = 0; i < 256; i++) {
    while (i > INK[a + 1][0]) a++;
    for (let z = 1; z < 4; z++) s.tone[i] |= (INK[a][z] + div((INK[a + 1][z] - INK[a][z]) * (i - INK[a][0]), INK[a + 1][0] - INK[a][0])) << (8 * z - 8);
  }
  for (let i = 0; i < 256; i++) { const b = i & 127, w = (b * (128 - b)) >> 2; s.wave[i] = i < 128 ? w : -w; } // round once in 256, from -1024 to 1024
  for (let i = 0; i <= OVER; i++) { const n = min(i, 1024); s.angle[i] = arc(n), s.near[i] = ((log(1048576 + n * n) - 81920) * 904) >> 13; }
  for (let i = 1; i <= FAR; i++) s.share[i] = div(1 << 22, i);
  for (let i = 0; i <= FAR; i++) s.far[i] = (log(max(i, 6)) * 904) >> 12; // eight lines leave a point, so 904 for each time it is twice as far, 1024 to a line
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

function tune(s) { // what the knobs stand for
  const { k } = s, at = min(3, k[1] >> 8), low = max(0, 128 - k[3]), high = max(0, k[3] - 128), comb = (z) => 16 * z[1] + div(16 * ((z[0] - z[1]) * low + (z[2] - z[1]) * high), 128);
  s.coil = COIL * k[0], s.odd = 4 * max(0, k[1] - 512), s.count = COUNT[at] + (((COUNT[at + 1] - COUNT[at]) * (k[1] - 256 * at)) >> 8);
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
    for (let z = 0; z < 2; z++) s.way[2 * i + z] = (s.way[2 * i + z] + t * PACE[i][z]) & 0xffffff;
    s.px[i] = 64 * h[0] + ((h[2] * swing(s, s.way[2 * i] >> 8)) >> 4), s.py[i] = 64 * h[1] + ((h[3] * swing(s, s.way[2 * i + 1] >> 8)) >> 4), s.sign[i] = h[4];
  }
  s.many = 3, s.spin = (s.spin + t) & 65535;
  if (s.k[2] > 0) for (const h of HELD) pair(s, 64 * h[0], 64 * h[1], (h[2] * s.k[2]) >> 2, s.spin * h[3]);
  s.firm = s.many;
  for (const w of s.tear) if (w.left > 0) { // it opens from nothing and closes to nothing
    const g = div(512 * max(0, w.slow - w.age), w.slow), u = min(1024, w.left >> 1), z = (u * u * (3072 - 2 * u)) >> 20;
    pair(s, w.x, w.y, (((w.r * (1024 - (g * g >> 8))) >> 10) * div(z * w.held, SHUT)) >> 10, w.a + (w.age * 3 >> 1));
  }
}

function tear(s, r, slow) { // the next one opens across from the last. Two stay open, and a third sends the oldest away
  let w = null, old = null, open = 0;
  for (const o of s.tear) {
    if (o.left <= 0) w = w || o;
    else if (!o.shut) { open++; if (!old || o.age > old.age) old = o; }
  }
  if (!w) return;
  if (open > 1) old.shut = 1;
  s.last = (s.last + 52 + deal(s, 25)) & 127;
  w.x = 64 * (14 + deal(s, 37)), w.y = 64 * (12 + div(s.last * 104, 128)), w.a = deal(s, 65536), w.r = 64 * (r + deal(s, 9)), w.age = 0, w.slow = slow, w.left = OPEN, w.held = SHUT, w.shut = 0;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, now } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.rest = min(999, s.rest + t), s.wait -= t;
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = 256 * clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]), d = to - now[i];
    if (d) now[i] = !s.on || (d > -128 && d < 128) ? to : now[i] + div(d * t, t + GLIDE), moved = true; // as the knobs stand when it starts
    k[i] = now[i] >> 8;
  }
  s.on = 1;
  if (moved) tune(s);
  let busy = 0;
  for (const w of s.tear) if (w.left > 0) {
    w.age += t, w.left -= t;
    if (w.shut && (w.held -= t) <= 0) w.left = 0;
    if (w.left > 0) busy++;
  }
  if (s.wait <= 0) { s.wait = 1400 + deal(s, 2300); if (++s.n % 3) s.push += (deal(s, 2) ? 1 : -1) * (KICK + deal(s, MORE)); else if (busy < 2) tear(s, 17, 2000); }
  if (input && input.btnPressed && input.btnPressed[2] && s.rest > REST) s.rest = 0, tear(s, 30, 600);
  const push = div(s.push * t, EASE);
  s.push -= push, s.speed += push - div(s.speed * t, STOP);
  s.turn = (s.turn + (DRIFT + s.speed) * t) & 4194303, s.slide = (s.slide + SLIP * t) & 2097151;
  place(s, t);
}

function measure(s, y, round, out) { // how far round the points each LED in a row is, 4096 to a turn, and how far out, 1024 to a line. Every other one will do
  const { px, py, sign, many, firm, angle, near, far, share, rx, ry, lx, ly, coil, count } = s, h = y - 64;
  for (let j = 0, x = 0; x <= W; j++, x += 2) {
    const w = x - 32;
    let a = (s.turn >> 10) + ((w * rx + h * ry) >> 4), b = -MIDDLE;
    for (let i = 0, one = 0; i < many; i++) {
      const u = 64 * x - px[i], v = 64 * y - py[i], p = u < 0 ? -u : u, q = v < 0 ? -v : v, g = max(p, q), f = g & 7, z = g >> 3, n = (min(p, q) * (share[z] + (((share[z + 1] - share[z]) * f) >> 3))) >> 15;
      let c = p > q ? angle[n] : q ? 1024 - angle[n] : 0;
      if (u < 0) c = 2048 - c;
      if ((v < 0) === (sign[i] > 0)) c = -c;
      if (i < 3) a += c;
      else if (i & 1) one = c;
      else { const d = ((one + c + 2048) & 4095) - 2048; a += (d * (d < 0 ? -d : d)) >> 11; } // how wide a tear looks from here, half a turn right on it. Squared, so a tear is felt close by and does not shove the edges across the panel
      if (i < firm) { const l = far[z] + (((far[z + 1] - far[z]) * f) >> 3) + near[n]; b += sign[i] > 0 ? l : -l; } // a tear breaks the lines off where they are and does not push them
      if (i === 2) a += (b * coil) >> 10; // the edge winds round the three points and not round what K3 opens
    }
    round[j] = a, out[j] = (s.slide >> 10) + (((b + ((w * lx + h * ly) >> 4)) * count) >> 8);
  }
}

function fill(s, y, round, out) { // a row of LEDs, and the ones between
  const { key, line, size, odd } = s;
  for (let x = 0, p = y * W; x < W; x++, p++) {
    const j = x >> 1, a = x & 1 ? round[j] + ((((round[j + 1] - round[j] + 2048) & 4095) - 2048) >> 1) : round[j], b = x & 1 ? (out[j] + out[j + 1]) >> 1 : out[j];
    key[p] = (a + (b & 1024 ? odd : 0)) >> 4, line[p] = b >> 2, size[key[p]]++;
  }
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { rows, key, line, size, wide, glow, tone } = s;
  size.fill(0);
  let [a, b, c, d, e, f] = rows;
  measure(s, 0, a, b);
  for (let y = 0; y < H; y += 2) {
    measure(s, y + 2, c, d);
    for (let j = 0; j <= W / 2; j++) e[j] = a[j] + (((((c[j] - a[j] + 2048) & 4095) - 2048)) >> 1), f[j] = (b[j] + d[j]) >> 1; // a whole turn more or less is the same
    fill(s, y, a, b), fill(s, y + 1, e, f);
    [a, b, c, d] = [c, d, a, b];
  }
  for (let i = 0, n = 0; i < 256; i++) { // a line is as thick as its place among all 8192, so however the points lie half is lit
    const c = (2 * n + size[i]) >> 4;
    wide[i] = (c * (256 + EDGE)) >> 10, glow[i] = GLOW + (((255 - GLOW) * c) >> 10), n += size[i];
  }
  for (let p = 0; p < N; p++) {
    const i = key[p], l = line[p], w = wide[i] - (l < 128 ? 255 - 2 * l : 2 * l - 256), c = tone[w <= 0 ? 0 : w >= EDGE ? glow[i] : div(w * glow[i], EDGE)];
    display.setPixel(p % W, p >> 6, c & 255, (c >> 8) & 255, (c >> 16) & 255);
  }
}
