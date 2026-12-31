// ===== Patternflow pattern =====
// Title:   Superplastic
// Family:  superplastic
// Idea:    A sheet is pulled out for ever along one slanting line and pressed
//          in across it, and it never gets any longer. One spot stands still.
//          The further from it, the faster everything goes, in from the two
//          sides and out at the two ends. The pieces the sheet is made of are
//          drawn long and lit up as they are, two of them always side by
//          side. When a pair has had enough, the cut between them swings round
//          a quarter turn. It burns nearly white while it swings and lights
//          both of them. Then the two that lay one on the other stand next to
//          each other, as short as they were. No piece is ever cut or grows
//          or shrinks. They only change places.
//          (Superplastic flow, the way some fine-grained metals can be drawn to ten times
//          their length: the grains change neighbours and do not stretch. Ashby
//          and Verrall drew it in 1973 with four grains. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 800, sheet 802
// Round:   802
// ===============================
// @matrix 64x128
// @knobs Hold=-1..1, Slab=0..4, Slant=0..1, Pare=0.06..1
// Buttons: K3 tap gives the sheet a tug. It is drawn long and goes back
//
// Knob 1: Hold. How long a pair holds out before it turns. The knob pulls the sheet itself. Down here the pieces lie across the pull as slats, half way they are short and stout, up there they are drawn out along it into long bands
// Knob 2: Slab. How great the larger of a pair is. Down here all pieces are alike and small, up there a few great slabs stand between slivers
// Knob 3: Slant. How far the line everything comes in along leans over to the one it goes out along. The whole sheet swings round a little with it. Down here the pieces are square, up there every one is a sharp shard
// Knob 4: Pare. How much is pared off all round. Down here the pieces touch and fill the panel, up there each is one bright stroke in the dark
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = [64, 64, 41, 41]; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, a little longer for K1 and K2, which haul the whole sheet, 1024 to a second
const N = 40, DEEP = 24, MOST = 150; // how many strips either side of the still spot, how many sharings back and ahead they are worked out from, and how many pairs there is room for in a frame
const STILL = [27, 50], ASIDE = [[-4, -20], [20, 42]], PULL = [1670, 3740]; // the spot that stands still with the knobs at the opening, how far K2 up and K3 up take it from there, and the way out from it, 4096 to one
const SIZE = [40, 30], GROW = [3400, 7400]; // how long along the pull and across it the piece on the still spot is when its turn begins, LEDs, with the knobs at the opening. And what K2 down and K2 up make of that, 4096 to the same
const HELD = [1050000, 950000]; // how much sooner K1 down has a pair turn, and how much later K1 up, 1048576 to twice as long
const EVEN = [2048, 760, 1300]; // what the larger of a pair gets with K2 down, and what K2 adds half way up and all the way, 4096 to all of it
const RATE = [360, 80], TUG = 320000, EASE = [600, 1400, 1000, 2200]; // how fast the sheet is drawn, 1048576 to twice as long, in a 1024th of a second: always, and in the middle of a turning besides. How far a tap pulls it, 1048576 to twice as long, and half as far with K4 up. How much slower with K1 down, with K1 up, with K3 up and with K4 up, 4096 to standing still.
const TURNS = 3200; // how much of the time between two turnings a turning takes, 4096 to all of it
const LEAN = 1360, WIDER = 5200, SPIN = 560, CALM = 1600; // how far K3 leans, half a turn being 4096, how much it makes up for how thin that leaves them, how far it turns the way out as well, and how much of that and of the way it takes the still spot is left with K2 down, 4096 to all of it
const SLOPE = [3277, 2458]; // which way a piece gets brighter
const FLARE = 255, REACH = 10; // how much of what the pieces lack the cut makes up while it swings, 255 to all of it and a quarter of that with K4 up, and how many LEDs away half of it is left
const DARK = 70, HOT = 212; // which pieces are dark and which are of the other colour, 256 to all of them
const ROOTS = [46341, 38968, 35734, 34219, 33485, 33124, 32946, 32857]; // the square root of two, the root of that, and so on, 32768 to one
const INK = [ // how a piece heats up, 255 to all it has
  [[0, 0, 0, 0], [24, 8, 3, 30], [84, 66, 38, 160], [156, 166, 134, 250], [255, 250, 242, 255]],
  [[0, 0, 0, 0], [24, 34, 2, 10], [84, 180, 26, 34], [156, 255, 88, 66], [255, 255, 212, 190]],
];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, rest: 999, push: 0,
    level: 64, e: 0, ease: 4096, tau: 0, hold: 0, more: 2048, gain: 4096, long: [65536, 65536], f: 2048, c0: 0, l: 65536, xc: 0, yc: 0, sn: 4096, cs: 0, ox: 0, oy: 0, x: 0, y: 0, grow: 4096, thin: 0,
    nu: new Int8Array(2 * N), nv: new Int8Array(2 * N), way: new Uint8Array(2 * N), u: new Int32Array(2 * N + 1), v: new Int32Array(2 * N + 1), pow: new Int32Array(2 * DEEP + 1),
    kind: new Uint8Array(4 * N * N), next: new Uint8Array(4 * N * N), tone: new Uint32Array(512), twice: new Int32Array(257), glow: new Int32Array(256), pair: [], had: new Int32Array(2 * N * (N + 2)), n: 0,
  };
  for (let o = 0; o < 2; o++) for (let v = 0, a = 0; v < 256; v++) {
    while (v > INK[o][a + 1][0]) a++;
    const c = INK[o][a], e = INK[o][a + 1];
    for (let z = 1; z < 4; z++) s.tone[256 * o + v] |= (c[z] + div((e[z] - c[z]) * (v - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  for (let i = 0; i <= 256; i++) { // 2 to the i 256ths, 16384 to one
    let v = i < 256 ? 268435456 : 536870912;
    for (let z = 0; z < 8; z++) if ((i >> (7 - z)) & 1) v = Math.imul(v >>> 13, ROOTS[z]) >>> 2;
    s.twice[i] = (v + 8192) >>> 14;
  }
  for (let i = 0; i < 256; i++) s.glow[i] = div(65536 * REACH * REACH, 256 * REACH * REACH + 16 * i * i);
  strips(s);
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) s.kind[at(i, j)] = fresh(s, i, j);
}

const at = (i, j) => (i + N) * 2 * N + j + N;
const coin = (s, m, w) => (mix(mix(s.seed, m), w) >>> 9) & 1; // 1: which half across the still spot is in, 2: which half along
const first = (s, m) => coin(s, m, 1) ^ coin(s, m >> 1, 3) ^ (m & 1); // whether the first of a pair is the larger. Out of every two turnings the still spot is in the larger once, or all there is to see soon lies in a few strips
const turnway = (s, i, m) => (i ? (mix(mix(s.seed, 4 * m + 3), i + 4096) >>> 7) & 1 : coin(s, m, 2) ^ coin(s, m, 1)); // which way round the pairs of a strip turn
function fresh(s, i, j) { // what a piece that comes in is made of. A great slab is never dark
  const h = mix(mix(s.seed, s.level + 77777), at(i, j)), c = h & 255;
  return c < DARK && s.nu[i + N] + s.nv[j + N] > 0 ? c + DARK : c;
}

function root(v) { let r = 0; for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }

const sine = (t) => { const p = (t * (4096 - t)) >> 12; return div(65536 * p, 20480 - 4 * p); }; // of half a turn, 4096 to one

const soft = (x) => (((x * x) >> 12) * (12288 - 2 * x)) >> 12; // from 0 to 4096, slow at both ends

function octaves(v) { // how often v doubles until it is 4096, 65536 to once
  let x = v * 8, r = 0;
  while (x < 32768) x *= 2, r += 65536;
  for (let b = 32768; b; b >>= 1) { x = Math.floor((x * x) / 32768); if (x >= 65536) x >>= 1, r -= b; }
  return r;
}

function twofold(s, e) { // 2 to the e, e 65536 to one and the answer 4096
  const o = e >> 16, f = (e >> 8) & 255, r = e & 255, t = s.twice[f] + (((s.twice[f + 1] - s.twice[f]) * r) >> 8);
  return o >= 0 ? (t << o) >> 2 : t >> (2 - o);
}

function strips(s) { // which strips are how often the larger half of a pair, counted from the one on the still spot
  const k = s.level;
  let a = 0, c = 0;
  for (let n = 0; n < DEEP; n++) a += coin(s, k - 1 - n, 2) << n, c += coin(s, k + n, 1) << n;
  for (let i = -N; i < N; i++) {
    let nu = 0, nv = 0, p = i + a, q = a, x = i + c, y = c;
    for (let n = 0; n < DEEP && (p !== q || x !== y); n++) {
      if (p !== q) { const m = k - 1 - n, o = first(s, m) ^ turnway(s, (p >> 1) - (q >> 1), m), w = first(s, m) ^ turnway(s, 0, m); nu += ((p & 1) ^ o) - ((q & 1) ^ w); }
      if (x !== y) { const o = first(s, k + n); nv += ((x & 1) ^ o) - ((y & 1) ^ o); }
      p >>= 1, q >>= 1, x >>= 1, y >>= 1;
    }
    s.nu[i + N] = nu, s.nv[i + N] = nv, s.way[i + N] = turnway(s, i, k);
  }
  s.c0 = coin(s, k, 1);
  share(s);
}

function share(s) { // where in its strips the still spot lies, 65536 to all of one, and how much longer the sheet gets until the next turning
  const k = s.level, less = 4096 - s.more, part = (m) => (first(s, m) ? s.more : less); // what the first of a pair gets
  s.f = part(k);
  s.l = s.long[s.c0 ^ first(s, k)]; // the still spot is in the larger half or in the smaller one
  let x = 32768, y = 32768;
  for (let n = DEEP - 1; n >= 0; n--) {
    const f = turnway(s, 0, k + n) ? 4096 - part(k + n) : part(k + n), g = part(k - 1 - n);
    x = coin(s, k + n, 2) ? f * 16 + (((4096 - f) * x) >> 12) : (f * x) >> 12;
    y = coin(s, k - 1 - n, 1) ? g * 16 + (((4096 - g) * y) >> 12) : (g * y) >> 12;
  }
  s.xc = x, s.yc = y;
}

const sooner = (o) => (o * (8192 - ((o * (5734 - ((1638 * o) >> 12))) >> 12))) >> 12; // from 0 to 4096, twice as quick at first, so that the first step of a knob shows

function tune(s) {
  const hold = s.hold, l = s.l;
  const a = s.k[0] >> 4, b = s.k[1] >> 5, c = sooner(s.k[2] >> 4), d = sooner(max(0, div(((s.k[3] >> 4) - 246) * 4096, 3850))); // 4096 to one, and b 8192
  s.hold = (HELD[a < 0 ? 0 : 1] >> 12) * a, s.ease = ((4096 - ((EASE[a < 0 ? 0 : 1] * mag(a)) >> 12)) * (((4096 - ((EASE[2] * c) >> 12)) * (4096 - ((EASE[3] * d) >> 12))) >> 12)) >> 12;
  const more = EVEN[0] + (b < 4096 ? (EVEN[1] * b) >> 12 : EVEN[1] + (((EVEN[2] - EVEN[1]) * (b - 4096)) >> 12));
  if (more !== s.more || !s.on) {
    s.more = more, s.long[0] = octaves(4096 - more), s.long[1] = octaves(more);
    const g = div(more * 4096, 4096 - more), l = div((4096 - more) * 4096, more);
    s.pow[DEEP] = 4096;
    for (let i = 1; i <= DEEP; i++) s.pow[DEEP + i] = min(4194304, Math.floor((s.pow[DEEP + i - 1] * g) / 4096)), s.pow[DEEP - i] = (s.pow[DEEP - i + 1] * l) >> 12;
    share(s);
  }
  const w = 2048 - ((LEAN * c) >> 12);
  s.sn = sine(w), s.cs = sine(w + 2048 > 4096 ? 0 : w + 2048), s.thin = d;
  const r = (c * (CALM + (((4096 - CALM) * min(4096, b)) >> 12))) >> 12, z = (SPIN * r) >> 12, p = sine(2048 - z), q = sine(z);
  if (s.on) s.e += s.hold - hold + div(((s.e - hold) >> 4) * (s.l - l), l) * 16; // K1 pulls the sheet itself, and neither K1 nor K2 makes a pair turn sooner or back
  s.ox = (PULL[0] * p - PULL[1] * q) >> 12, s.oy = (PULL[1] * p + PULL[0] * q) >> 12;
  s.x = STILL[0] * 4096 + ASIDE[0][0] * (b - 4096) + ASIDE[1][0] * r, s.y = STILL[1] * 4096 + ASIDE[0][1] * (b - 4096) + ASIDE[1][1] * r;
  s.grow = b < 4096 ? GROW[0] + (((4096 - GROW[0]) * b) >> 12) : 4096 + (((GROW[1] - 4096) * (b - 4096)) >> 12);
}

function ahead(s) { // the pairs have all turned: two across have become two along
  const k = s.level, a = coin(s, k, 2), c = s.c0, o = s.kind, n = s.next;
  s.e -= s.l << 4, s.level++;
  const way = s.way.slice();
  strips(s);
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
    const p = (i + a) >> 1, q = 2 * j + (((i + a) & 1) ^ way[p + N]) - c;
    n[at(i, j)] = q >= -N && q < N ? o[at(p, q)] : fresh(s, i, j);
  }
  s.kind = n, s.next = o;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.rest = min(999, s.rest + t);
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE[i]), moved = true; // as the knobs stand when it starts
  }
  if (moved) tune(s);
  if (!s.on) s.e = s.hold + (s.l << 2);
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[2] && s.rest > 600) s.rest = 0;
  s.push = (((TUG >> 12) * (8192 - s.thin)) >> 13) * soft(s.rest < 210 ? div(s.rest * 4096, 210) : max(0, div((600 - s.rest) * 4096, 390))); // a tap draws it long in a few frames, and it goes back within the second
  s.e += (((RATE[0] + ((RATE[1] * ((s.tau * (4096 - s.tau)) >> 10)) >> 12)) * s.ease) >> 12) * t; // the sheet gives most while the pairs are turning
  for (let g = 0; g < 9 && s.e - s.hold >= s.l << 4; g++) ahead(s);
  s.tau = clip(div(((s.e - s.hold) >> 4) * 4096, s.l), 0, 4096);
}

function lay(s) { // where the strips lie, 4096 to an LED
  const m = twofold(s, (s.e + s.push) >> 4), n = div(268435456, m), big = ((4096 + (((4096 - s.sn) * WIDER) >> 12)) * s.grow) >> 12, u = (((SIZE[0] * m) >> 4) * big) >> 8, v = (((SIZE[1] * n) >> 5) * big) >> 11;
  s.u[N] = -Math.floor((s.xc * u) / 65536), s.v[N] = -Math.floor((s.yc * v) / 65536);
  const wide = (size, k) => min(4096000, Math.floor((size * s.pow[DEEP + clip(k, -DEEP, DEEP)]) / 4096));
  for (let i = N; i < 2 * N; i++) s.u[i + 1] = s.u[i] + wide(u, s.nu[i]), s.v[i + 1] = s.v[i] + wide(v, s.nv[i]);
  for (let i = N; i > 0; i--) s.u[i - 1] = s.u[i] - wide(u, s.nu[i - 1]), s.v[i - 1] = s.v[i] - wide(v, s.nv[i - 1]);
}

function pare(s, long, other) { // how much comes off each end of what is so long one way and so long the other
  const half = (min(long, 65536) * s.sn) >> 13, much = clip(2048 + div((other - long) * 9000, max(1, min(long, other))), 500, 4096); // all but a line across, an eighth along
  return max(0, half - 60) * ((much * s.thin) >> 12) >> 12;
}

function pairUp(s, i, j) { // the pair in strip i whose first is 2j across, and how far it has turned. 64 to an LED from here on
  const c = s.pair[s.n] || (s.pair[s.n] = { u: 0, v: 0, w: 0, h: 0, ea: 0, eb: 0, ec: 0, lo: [0, 0], span: [0, 0], rise: [0, 0], from: [0, 0], ink: [0, 0], cu: [0, 0], cv: [0, 0], cp: [0, 0], u0: [0, 0], u1: [0, 0], v0: [0, 0], v1: [0, 0], flare: [0, 0] }); // where it lies, how big it is, and how far a spot is from the cut. For each of the two: where it is darkest, how far on it is brightest, how fast it gets there, how bright it is at the least, in which colour, what is pared off its sides, its ends and the cut, between where and where an LED lies wholly in it, and how bright the cut burns on it
  s.had[i * (N + 2) + j] = s.n + 1, s.n = min(MOST - 1, s.n + 1);
  const q = 2 * j - s.c0, r = mix(mix(s.seed ^ 77, s.level), i * 256 + j), at0 = ((r & 4095) * (4096 - TURNS)) >> 12; // when it begins to turn
  const u0 = s.u[i], v0 = s.v[max(0, q)], w = max(1, (s.u[i + 1] - u0) >> 6), h = max(1, (s.v[min(2 * N, q + 2)] - v0) >> 6), way = s.way[i];
  const gone = clip(div((s.tau - at0) * 4096, TURNS), 0, 4096), turned = soft(gone), small = s.f > 2048, f = small ? 4096 - s.f : s.f;
  // the cut, from side to side of the pair as if both were a square: it leaves the first of them the share it had
  const steep = 2 * turned, m = steep < 4096 ? steep : 8192 - steep;
  let px = 0, py, qx = 4096, qy;
  if (m <= 2 * f) py = f + (m >> 1), qy = f - (m >> 1);
  else py = root(2 * f * m), qx = div(8192 * f, max(1, py)), qy = 0;
  if (steep >= 4096) [px, py, qx, qy] = [qy, qx, py, px];
  if (small) px = 4096 - px, py = 4096 - py, qx = 4096 - qx, qy = 4096 - qy;
  if (way) px = 4096 - px, qx = 4096 - qx;
  px = (px * w) >> 12, qx = (qx * w) >> 12, py = (py * h) >> 12, qy = (qy * h) >> 12;
  // how far a spot is from the cut, below nothing on the side of the first
  let du = qx - px, dv = qy - py;
  while (max(mag(du), mag(dv)) > 8191) du >>= 1, dv >>= 1;
  for (let z = 0; z < 12 && max(mag(du), mag(dv)) < 4096; z++) du *= 2, dv *= 2;
  const len = max(1, root(max(0, du * du + dv * dv + ((((du * dv) >> 8) * s.cs) >> 3))));
  let ea = div(-dv * s.sn, len), eb = div(du * s.sn, len), ec = -((ea * px + eb * py) >> 12);
  const cx = way ? w : 0; // the corner that is always the first one's
  if (((ea * cx) >> 12) + ec > 0) ea = -ea, eb = -eb, ec = -ec;
  c.u = u0, c.v = v0, c.w = w, c.h = h, c.ea = ea, c.eb = eb, c.ec = ec;
  // the light in each: from its darkest corner to its brightest
  const g = (x, y) => (SLOPE[0] * x + SLOPE[1] * y) >> 12, ga = g(px, py), gb = g(qx, qy), lo = [min(ga, gb), min(ga, gb)], hi = [max(ga, gb), max(ga, gb)];
  for (let n = 0; n < 4; n++) {
    const x = n & 1 ? w : 0, y = n & 2 ? h : 0, e = ((ea * x + eb * y) >> 12) + ec, k = g(x, y);
    for (let o = 0; o < 2; o++) if (o ? e >= -32 : e <= 32) lo[o] = min(lo[o], k), hi[o] = max(hi[o], k);
  }
  // it heats up until it turns, and what it had is spent on the turning. The cut burns brightest half way round
  const end = at0 + TURNS, t = s.tau, most = 190 + div(66 * at0, 4096 - TURNS), low = 190 - div(46 * (4096 - end), 4096 - TURNS);
  const heat = t < at0 ? 190 + div((most - 190) * t, at0) : t < end ? most - (((most - low) * soft(div((t - at0) * 4096, TURNS))) >> 12) : low + div((190 - low) * (t - end), max(1, 4096 - end));
  const half = at0 + (TURNS >> 1), burn = soft(t < half ? div(t * 4096, half) : div((4096 - t) * 4096, 4096 - half)), reach = 4096 + div((mag(ea) + mag(eb)) * 4096, s.sn), round = (min(w, h) * s.sn) >> 13;
  for (let n = 0; n < 2; n++) {
    const p = s.kind[i * 2 * N + clip(q + n, 0, 2 * N - 1)], own = 161 + (mix(p, 9) & 95), deep = mag(((ea * (n ? w - cx : cx) + eb * (n ? h : 0)) >> 12) + ec), slim = min(round, div(deep * 4096, reach)); // the widest circle that goes in it
    const warm = (heat * own) >> 8, all = ((((warm + (((255 - warm) * s.thin) >> 13)) * max(256 - (min(4096, s.thin * 8) >> 4), clip((slim - 7 - ((38 * s.thin) >> 12)) * 6, 0, 256))) >> 8) * (8192 - ((burn * s.thin) >> 12))) >> 13, dark = p < DARK ? 4096 - s.thin : 0; // what is thinner than an LED goes out once there is dark round it, and there a stroke is half as bright in the middle of its turn
    const base = (((34 + ((142 * s.thin) >> 12)) * (4096 - dark) + 4 * dark) >> 12), more = (((162 - ((124 * s.thin) >> 12)) * (4096 - dark) + 18 * dark) >> 12);
    c.lo[n] = lo[n], c.span[n] = max(16, hi[n] - lo[n]), c.from[n] = (base * all) >> 8, c.rise[n] = div(more * all * 256, c.span[n]);
    c.ink[n] = p >= HOT ? 256 : 0, c.flare[n] = (((((FLARE * burn) >> 12) * all) >> 8) * (4096 - ((s.thin * 3) >> 2))) >> 12;
    // what is pared off its sides, off its two ends less, so that it is a stroke in the end. While it turns the corner it lies in is kept
    const part = n ? 4096 - s.f : s.f, a0 = pare(s, w, (h * part) >> 12), b0 = pare(s, (h * part) >> 12, w), a1 = pare(s, (w * part) >> 12, h), b1 = pare(s, h, (w * part) >> 12);
    let cu = a0 + (((a1 - a0) * turned) >> 12), cv = b0 + (((b1 - b0) * turned) >> 12), cp = b0 + (((a1 - b0) * turned) >> 12);
    const all3 = div(mag(ea) * cu + mag(eb) * cv, s.sn) + cp, room = clip(deep - 48, 0, 65535);
    if (all3 > room) cu = div(cu * room, all3), cv = div(cv * room, all3), cp = div(cp * room, all3);
    c.cu[n] = cu, c.cv[n] = cv, c.cp[n] = cp;
    const mu = div((cu + 32) * 4096 + s.sn - 1, s.sn), mv = div((cv + 32) * 4096 + s.sn - 1, s.sn);
    c.u0[n] = u0 + mu * 64, c.u1[n] = u0 + (w - mu) * 64 + 63, c.v0[n] = v0 + mv * 64, c.v1[n] = v0 + (h - mv) * 64 + 63;
  }
  return c;
}

function light(s, c, up, n, far) { // how bright the piece is there, and in which colour
  const v = min(255, c.from[n] + ((clip(up - c.lo[n], 0, c.span[n]) * c.rise[n]) >> 16));
  return s.tone[c.ink[n] + v + (((255 - v) * ((c.flare[n] * s.glow[min(255, far >> 4)]) >> 8)) >> 8)]; // the cut fills up what is missing, so its two sides come out alike and no edge sweeps by as a wall
}

export function draw(display, params) {
  const s = params.st, sn = s.sn, cs = s.cs;
  lay(s);
  s.had.fill(0), s.n = 0;
  const ox = s.ox, oy = s.oy, e2x = (ox * cs + oy * sn) >> 12, e2y = (oy * cs - ox * sn) >> 12; // the way in
  const ux = div(-e2y * 4096, sn), uy = div(e2x * 4096, sn), vx = div(oy * 4096, sn), vy = div(-ox * 4096, sn);
  const get = (i, j) => { const n = s.had[i * (N + 2) + j]; return n ? s.pair[n - 1] : pairUp(s, i, j); };
  const edge = (d) => clip(d + 32, 0, 64);
  const x8 = s.x >> 6, y8 = s.y >> 6, u00 = (x8 * ux + y8 * uy) >> 6, v00 = (x8 * vx + y8 * vy) >> 6; // where the first LED lies
  const dg = (SLOPE[0] * ux + SLOPE[1] * vx) >> 6;
  let q = N;
  for (let y = 0; y < H; y++) {
    let u = y * uy - u00, v = y * vy - v00, i = N, j = 0, u0 = 0, u1 = 0, v1 = 0, far = 0, up = 0, de = 0, c = null;
    for (let x = 0; x < W; x++, u += ux, v += vx, far += de, up += dg) { // from one LED to the next how far it is from the cut and how bright it is there only go up by so much
      if (!c || u < u0 || u >= u1 || v >= v1) { // on to the next pair
        while (i < 2 * N - 1 && s.u[i + 1] <= u) i++;
        while (i > 0 && s.u[i] > u) i--;
        while (q < 2 * N - 1 && s.v[q + 1] <= v) q++;
        while (q > 0 && s.v[q] > v) q--;
        j = (q + s.c0) >> 1, c = get(i, j);
        const to = 2 * j - s.c0 + 2, a = (u - c.u) >> 6, b = (v - c.v) >> 6;
        u0 = i ? s.u[i] : -Infinity, u1 = i < 2 * N - 1 ? s.u[i + 1] : Infinity, v1 = to < 2 * N ? s.v[to] : Infinity;
        far = c.ea * a + c.eb * b + c.ec * 4096, up = SLOPE[0] * a + SLOPE[1] * b, de = (c.ea * ux + c.eb * vx) >> 6;
      }
      const n = far > 0 ? 1 : 0, e = mag(far) >> 12;
      let t = 0;
      if (u >= c.u0[n] && u <= c.u1[n] && v >= c.v0[n] && v <= c.v1[n] && e - 32 >= c.cp[n]) t = light(s, c, up >> 12, n, e);
      else {
        const a = (u - c.u) >> 6, b = (v - c.v) >> 6, r = c.w - a, k = c.h - b, su = (min(a, r) * sn) >> 12, sv = (min(b, k) * sn) >> 12, side = min(su, sv), d = min(side, e);
        const mine = edge(min(min(su - c.cu[n], sv - c.cv[n]), e - c.cp[n]));
        if (mine) t = light(s, c, up >> 12, n, e);
        let two = (t & 0xff00ff) * mine, one = ((t >> 8) & 255) * mine; // red and blue at once
        if (d < 32) { // the LED lies half in the next piece
          let p = c, g = up >> 12, m = 1 - n, z = e;
          if (side < e) {
            p = su < sv ? (a < r ? get(max(0, i - 1), j) : get(min(2 * N - 1, i + 1), j)) : b < k ? get(i, max(0, j - 1)) : get(i, min(N, j + 1));
            const f = (u - p.u) >> 6, l = (v - p.v) >> 6;
            z = ((p.ea * f + p.eb * l) >> 12) + p.ec, m = z > 0 ? 1 : 0, z = mag(z), g = (SLOPE[0] * f + SLOPE[1] * l) >> 12;
          }
          const its = edge(-d - (side >= e ? p.cp : su < sv ? p.cu : p.cv)[m]);
          if (its) { const w = light(s, p, g, m, z); two += (w & 0xff00ff) * its, one += ((w >> 8) & 255) * its; }
        }
        t = ((two >>> 6) & 0xff00ff) | ((one >> 6) << 8);
      }
      display.setPixel(x, y, t & 255, (t >> 8) & 255, (t >> 16) & 255);
    }
  }
}
