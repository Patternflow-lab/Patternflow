// ===== Patternflow pattern =====
// Title:   Monodromy
// Family:  monodromy
// Idea:    Go once round any of three points on the panel and the light climbs all the way, from a dark brown floor to pale pink. But you are back where you started, so somewhere on the way round it has to fall the whole height at once, and that fall is the hard edge. It runs from point to point or off the panel. The climb between is made of single LEDs. Each has its turn in a mesh of eight by eight, so the light comes in evenly, one LED after another. How many LEDs are lit never changes, only which. The edges swing round the points, and where two of them touch they swap ends
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 796, sheet 798. Monodromy is the word for a value that comes back changed when you carry it once round a point. From memory
// Round:   798
// ===============================
// @matrix 64x128
// @knobs Fall=0..1, Share=0..4, Split=0..1, Comb=-1..1
// Buttons: K3 tap tears the light open
//
// Knob 1: how the light comes down again. At one end it falls at once, over a hard edge. At the other it goes down as slowly as it went up, and there is no edge left anywhere
// Knob 2: how much of the panel is lit, from a thin blade along each edge to a flood with only a slit of the floor left in it
// Knob 3: splits the fall. One edge from a point becomes two, then three, then four, spread round it like a fan, and the light climbs between each and the next
// Knob 4: combs the light. The Lab opens it combed a little flat. Up, there is more and more of it, in wide steps one above the other. Down, the comb lets go until there are only the three points, and then the light stands upright
// Tap K3 and the light begins to tear in that same frame. Two new points come out of one place, one turning each way, and an edge grows between them. A few seconds later they draw together again and the edge is gone. It also happens by itself now and then, more slowly
const W = 64, H = 128, N = W * H;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 0, 0, -256], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const FAR = 2047; // the furthest an LED is from a point, 8 to an LED
const HOME = [[22, 36, 18, 28, 1], [42, 92, 18, 28, 1], [78, 62, 14, 50, -1]]; // the three points: where each has its middle, how far it goes to the side and up and down, and which way the light climbs round it
const PACE = [[83, 67], [59, 73], [61, 47]]; // how fast, 65536 to a round for each 1024th of a second
const DRIFT = 210, KICK = 2800, MORE = 2000, EASE = 256, STOP = 640; // how fast the edges go round, 4096 to a turn, what a swing adds, how long it takes to gather and how long to die away
const TEARS = 4, OPEN = 5600, REST = 350, SHUT = 680; // how many tears there can be, how long one is open, how soon after a tap the next one counts, and how long a tear sent away takes to close
const GLIDE = 150; // how long the picture takes from one step of a knob to the next, 1024 to a second. It sets off in the frame the knob moves
const DARK = [3800, 1500, 330, 130, 44]; // how much more often an LED is dark than light, at each whole turn of K2, 256 to one
const LOOSE = [30, 72, 108, 100, 90]; // and how far the mesh lifts or lowers an LED, of 256
const FIRST = 144, FLAT = 330, UP = 460, TILT = 24; // how much of a turn, 4096 to one, an LED adds to the one above it when it is combed flat, to the one beside it when it is combed upright, and the other way in both. FIRST is how far it is combed where K4 stands at nothing
const INK = [[0, 25, 15, 9], [50, 63, 39, 22], [110, 116, 68, 56], [170, 184, 108, 130], [220, 233, 179, 199], [255, 251, 242, 244]]; // where each colour stands from dark to light, and the colour

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), now: new Int32Array(4), to: new Int32Array(4).fill(999999), left: new Int32Array(4), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, turn: 0, speed: 0, push: 0, wait: 1500, n: 0, rest: 999, last: 0,
    way: new Int32Array(6), px: new Int32Array(3 + 2 * TEARS), py: new Int32Array(3 + 2 * TEARS), sign: new Int32Array(3 + 2 * TEARS), many: 3, up: 0, down: 0, top: 4096, stray: 0, falls: 256,
    tear: Array.from({ length: TEARS }, () => ({ x: 0, y: 0, a: 0, r: 0, age: 0, slow: 1, left: 0, held: 0, shut: 0 })),
    mesh: new Int32Array(64), key: new Uint8Array(N), size: new Int32Array(256), curve: new Uint8Array(1025), tone: new Uint32Array(256), show: new Uint32Array(256),
    angle: new Int16Array(1025), share: new Int32Array(FAR + 1), wave: new Int16Array(256), across: new Int32Array(W), along: new Int32Array(H),
  };
  for (let i = 0, a = 0; i < 256; i++) {
    while (i > INK[a + 1][0]) a++;
    for (let z = 1; z < 4; z++) s.tone[i] |= (INK[a][z] + div((INK[a + 1][z] - INK[a][z]) * (i - INK[a][0]), INK[a + 1][0] - INK[a][0])) << (8 * z - 8);
  }
  for (let i = 0; i < 256; i++) { const b = i & 127, w = (b * (128 - b)) >> 2; s.wave[i] = i < 128 ? w : -w; } // round once in 256, from -1024 to 1024
  for (let i = 0; i <= 1024; i++) s.angle[i] = arc(i);
  for (let i = 1; i <= FAR; i++) s.share[i] = div(1 << 22, i);
  for (let i = 0; i < 64; i++) { // whose turn it is in every eight by eight LEDs, so that however many are lit they stand evenly apart
    const x = i & 7, y = i >> 3, z = x ^ y;
    s.mesh[i] = 64 * ((z & 1) << 5 | (y & 1) << 4 | (z & 2) << 2 | (y & 2) << 1 | (z & 4) >> 1 | y >> 2) + 32;
  }
  for (let i = 0; i < 6; i++) s.way[i] = deal(s, 65536) << 8;
  s.turn = deal(s, 4096) << 10;
  place(s, 0);
  tune(s);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 65535) * n) >>> 16; }; // chance, from 0 to n - 1

const arc = (i) => (i * (524288 + 178 * (1024 - i)) + 524288) >> 20; // the angle whose tangent is i / 1024, 4096 to a turn

function tune(s) { // what the knobs stand for
  const { k } = s, at = min(3, k[1] >> 8), f = k[1] - 256 * at, dark = DARK[at] + (((DARK[at + 1] - DARK[at]) * f) >> 8), comb = k[3] + FIRST, lie = max(0, comb), stand = max(0, -comb);
  s.stray = LOOSE[at] + (((LOOSE[at + 1] - LOOSE[at]) * f) >> 8);
  s.top = 4096 - 8 * k[0], s.up = div(1 << 24, s.top), s.down = s.top < 4096 ? div(1 << 24, 4096 - s.top) : 0;
  for (let i = 0; i <= 1024; i++) { const a = i * i >> 10, b = 1024 - a; s.curve[i] = div(255 * 256 * a, 256 * a + b * dark); }
  s.falls = 256 + 3 * k[2];
  for (let x = 0; x < W; x++) s.across[x] = ((x - 32) * (stand * UP + lie * TILT)) >> 9;
  for (let y = 0; y < H; y++) s.along[y] = ((y - 64) * (lie * FLAT + stand * TILT)) >> 10;
}

const swing = (s, a) => { const i = (a >> 8) & 255; return s.wave[i] + (((s.wave[(i + 1) & 255] - s.wave[i]) * (a & 255)) >> 8); };

function place(s, t) { // where the points are
  for (let i = 0; i < 3; i++) {
    const h = HOME[i];
    for (let z = 0; z < 2; z++) s.way[2 * i + z] = (s.way[2 * i + z] + t * PACE[i][z]) & 0xffffff;
    s.px[i] = 8 * h[0] + ((h[2] * swing(s, s.way[2 * i] >> 8)) >> 7), s.py[i] = 8 * h[1] + ((h[3] * swing(s, s.way[2 * i + 1] >> 8)) >> 7), s.sign[i] = h[4];
  }
  s.many = 3;
  for (const w of s.tear) if (w.left > 0) { // it opens from nothing and closes to nothing
    const g = div(512 * max(0, w.slow - w.age), w.slow), u = min(1024, w.left >> 1), z = (u * u * (3072 - 2 * u)) >> 20;
    const r = (((w.r * (1024 - (g * g >> 8))) >> 10) * div(z * w.held, SHUT)) >> 10, a = w.a + (w.age * 3 >> 1), c = (r * swing(s, a + 16384)) >> 13, d = (r * swing(s, a)) >> 13;
    for (let i = 1; i > -2; i -= 2) s.px[s.many] = w.x + i * c, s.py[s.many] = w.y + i * d, s.sign[s.many++] = i;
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
  w.x = 8 * (14 + deal(s, 37)), w.y = 8 * (12 + div(s.last * 104, 128)), w.a = deal(s, 65536), w.r = 64 * (r + deal(s, 9)), w.age = 0, w.slow = slow, w.left = OPEN, w.held = SHUT, w.shut = 0;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k, now, to, left } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.rest = min(999, s.rest + t), s.wait -= t;
  let moved = false;
  for (let i = 0; i < 4; i++) {
    const v = 16 * clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]);
    if (to[i] === 999999) now[i] = v, moved = true; // as the knobs stand when it starts
    if (v !== to[i]) to[i] = v, left[i] = GLIDE;
    if (now[i] !== v) { const u = min(t, left[i]); now[i] += div((v - now[i]) * u, left[i]), left[i] -= u, moved = true; }
    k[i] = now[i] >> 4;
  }
  if (moved) tune(s);
  let busy = 0;
  for (const w of s.tear) if (w.left > 0) {
    w.age += t, w.left -= t;
    if (w.shut && (w.held -= t) <= 0) w.left = 0;
    if (w.left > 0) busy++;
  }
  if (s.wait <= 0) { s.wait = 1400 + deal(s, 2300); if (++s.n % 3) s.push += (deal(s, 2) ? 1 : -1) * (KICK + deal(s, MORE)); else if (busy < 2) tear(s, 17, 2000); }
  if (input && input.btnPressed && input.btnPressed[2] && s.rest > REST) s.rest = 0, tear(s, 26, 700 + 2 * (s.falls - 256));
  const push = div(s.push * t, EASE);
  s.push -= push, s.speed += push - div(s.speed * t, STOP);
  s.turn = (s.turn + div((DRIFT + s.speed) * t * 256, s.falls)) & 4194303;
  place(s, t);
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { px, py, sign, many, angle, share, mesh, key, size, across, along, top, up, down, stray, falls, show } = s, turn = s.turn >> 10, held = 256 - stray;
  size.fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let a = turn;
    for (let i = 0; i < many; i++) { // once round is 4096
      const u = 8 * x - px[i], v = 8 * y - py[i], p = u < 0 ? -u : u, q = v < 0 ? -v : v;
      let b = p > q ? angle[(q * share[p]) >> 12] : q ? 1024 - angle[(p * share[q]) >> 12] : 0;
      if (u < 0) b = 2048 - b;
      a += (v < 0) === (sign[i] > 0) ? -b : b;
    }
    a = (((a & 4095) * falls >> 8) + across[x] + along[y]) & 4095;
    const c = a < top ? (a * up) >> 12 : ((4096 - a) * down) >> 12, z = (min(4095, c) * held + mesh[(y & 7) << 3 | x & 7] * stray) >> 12;
    key[y * W + x] = z, size[z]++;
  }
  for (let i = 0, n = 0; i < 256; i++) show[i] = s.tone[s.curve[(2 * n + size[i]) >> 4]], n += size[i]; // an LED is as bright as its place in the line of all 8192
  for (let p = 0; p < N; p++) { const c = show[key[p]]; if (c) display.setPixel(p % W, p >> 6, c & 255, (c >> 8) & 255, (c >> 16) & 255); }
}
