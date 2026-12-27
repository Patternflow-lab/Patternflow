// ===== Patternflow pattern =====
// Title:   On a Roll
// Family:  coilroll
// Idea:    Wide striped ribbons lie wound up tight like rolls of tape. One gives itself a twist, rolls off across the panel and lays itself down behind it as it goes, until the coil is used up and only a long curved stripe is left. By then the far end has started to wind itself in, and the whole ribbon ends up a coil again somewhere else. Every so often one sets off the next and they all go
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 741; a roll of tape seen from the side, whose winds follow Archimedes' spiral, so that the coil and the strip it lays down always share one length, and paper quilling
// Round:   741
// ===============================
// @matrix 64x128
// @knobs Unroll=-1..1, Reels=0..4, Bend=-1..1, Paint=0..1
// Buttons: K1 tap lets every ribbon go at once, and they all lie flat for a moment before they wind in again
//
// Knob 1: how far a ribbon comes undone before its other end winds in, from one coil pouring straight into the next to a ribbon that lies flat from end to end
// Knob 2: how many ribbons there are, from two as wide as a road to a dozen narrow tapes
// Knob 3: the way they roll, from ruled lines through a sweep to hooks
// Knob 4: the paint, each new set opening out of the middle of the panel
//
// A coil is drawn by asking each LED how far it is from the middle and which way
// round: that tells which wind it lies on and which stripe of it.
//
// Everything is integers, so the device copy next to this file lands on the same LED.

const W = 64, H = 128, TICK = 16667, Q = 16384, N = 12, EDGE = 8, ROW = W + EDGE; // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; reels, and how far a shadow can fall
const LONG = [9, 8, 10, 7, 9, 8, 10, 8, 9, 7, 10, 9]; // how long each ribbon is, in its own widths
const KINDS = 5, SET = 1 + KINDS * 3, SETS = 5, PAINT = [ // the ground, then the three stripes of five ribbons
  0x2430b0, 0xff4c78, 0xffa0b8, 0xffffff, 0xffc02c, 0xffe890, 0xff7030, 0x20c8b8, 0xa8f8e0, 0xffffff, 0xff7038, 0xffb880, 0xfff0d0, 0x58a8ff, 0xb8e0ff, 0xffffff,
  0xa01848, 0x7828b8, 0xc080f0, 0xffffff, 0xffb82c, 0xffe48c, 0xff6838, 0x30b8c8, 0xa0f0e8, 0xffffff, 0xff7040, 0xffb088, 0xfff0d0, 0x6880ff, 0xb8c4ff, 0xffffff,
  0x48b8e8, 0xf03860, 0xff90a8, 0xffffff, 0xffc830, 0xfff0a0, 0xffffff, 0x2030a0, 0x5870f0, 0xffffff, 0xff6830, 0xffb078, 0xfff0d0, 0x8030b0, 0xc880f0, 0xffffff,
  0x086860, 0xff5c70, 0xffa8a0, 0xffffff, 0xffc02c, 0xffe890, 0xff7030, 0x5878f0, 0xa8c0ff, 0xffffff, 0xff8038, 0xffc080, 0xfff0d0, 0x58d890, 0xb8f8c0, 0xffffff,
  0x5a1c8c, 0xff5a48, 0xffa878, 0xffe8c8, 0xffb82c, 0xffe68c, 0xffffff, 0xff70b0, 0xffc0dc, 0xffffff, 0x38b8f0, 0xa8e8ff, 0xffffff, 0x40d0a0, 0xb8ffd8, 0xffffff,
];
const AIM = 34, SNAP = 20, OUT = 66, RELAY = 120, LUT = 128;
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => Math.floor(Math.sqrt(n));
const newState = () => {
  const s = { acc: 0, first: 1, k: ints(4), want: ints(4), seed: 1, next: 0, burst: 0, grain: 0, bow: 1, tight: 0, tapped: 0, order: ints(N), sin: ints(1026), arc: ints(258), hyp: ints(258), lut: ints(KINDS * 2 * LUT), line: ints(W), col: ints(ROW), r: 0, a: 0, parts: 0, part: Array.from({ length: N * 3 }, () => ({ coil: 0, x: 0, y: 0, R: 0, side: 1, face: 1, hub: 0, all: 0, a: 0, c: 0, big: 0, ax: 0, ay: 0, hx: 0, hy: 0, hc: 0, hs: 0, eh: 0, tx: 0, ty: 0, tc: 0, ts: 0, et: 0, any: false })),
    reel: Array.from({ length: N }, () => ({ x: 0, y: 0, head: 0, bow: 1, tight: 0, cx: 0, cy: 0, at: 0, last: 0, side: 1, face: 1, phase: 0, age: 0, grow: 0, lift: 0, go: 0, wait: 0, way: 0, mx: 0, my: 0, c: 0, ex: 0, ey: 0, eh: 0, out: 0, in: 0, tx: 0, ty: 0, from: 0, by: 0, n: 0, first: 0, seen: 0, w: 0, half: 0, inv: 0, tint: 0, sx: 0, sy: 0, was: new Uint8Array(ROW * EDGE) })) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i <= 257; i++) s.arc[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, s.hyp[i] = root((65536 + i * i) * 4096);
  return s;
};
const roll = (s) => { let h = s.seed = (Math.imul(s.seed, 1664525) + 1013904223) | 0; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
const ease = (t) => (t <= 0 ? 0 : t >= Q ? Q : (((t * t) >> 14) * (3 * Q - 2 * t)) >> 14);
function polar(s, x, y) { // how far off and which way round, 65536 to a turn
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, big = ax > ay ? ax : ay, small = ax > ay ? ay : ax;
  if (!big) { s.r = s.a = 0; return; }
  const q = div(small * 4096, big), i = q >> 4, f = q & 15, { arc, hyp } = s;
  s.r = (big * (hyp[i] + (((hyp[i + 1] - hyp[i]) * f) >> 4))) >> 14;
  let a = arc[i] + (((arc[i + 1] - arc[i]) * f) >> 4);
  if (ay > ax) a = Q - a;
  if (x < 0) a = 32768 - a;
  s.a = (y < 0 ? -a : a) & 65535;
}
const broad = (s) => { const k = s.k[1]; return k < 512 ? 832 - ((k * 3) >> 3) : 640 - (((k - 512) * 11) >> 4); }; // how wide a ribbon is, 64ths of an LED
const many = (s) => { const k = s.k[1]; return k < 512 ? 4 + (k >> 8 ? 1 : 0) : 5 + (((k - 512) * 6 + 256) >> 9); };
const winds = (l, w) => root(div(l * 4096, w) * 5215) * 8; // how many times round a length goes, 65536 to a turn
const long = (s, i, w) => (w * LONG[i] * (208 + Math.min(48, (s.k[1] * 3) >> 5))) >> 8; // and how long, a little stubbier when there are few
const wide = (s, r) => Math.max(40, (broad(s) * r.grow) >> 8);
const bend = (r, w, k) => { const c = div((((k + 256) * (r.tight ? 237 - (Math.max(0, k) >> 2) : 125)) >> 4) * 64, w); return c < 13 ? 0 : c * r.bow; }; // how much its way turns in an LED
function track(s, r, l, p) { // where the ribbon is this far along, which way it heads, and the middle of the bend it lies on
  const c = r.c, h = r.head;
  if (!c) { p.x = r.x + ((cosine(s, h) * l) >> 14), p.y = r.y + ((sine(s, h) * l) >> 14), p.h = h; return p; }
  const R = div(667544, c), to = h + ((c * l) >> 6);
  p.ax = r.x + ((R * cosine(s, h + Q)) >> 14), p.ay = r.y + ((R * sine(s, h + Q)) >> 14), p.R = R, p.h = to;
  p.x = p.ax - ((R * cosine(s, to + Q)) >> 14), p.y = p.ay - ((R * sine(s, to + Q)) >> 14);
  return p;
}
const A = {}, B = {}, M = {};
function lay(s, r, i, k) { // its way across, from the coil it is, along the line it means to go whatever the bend
  const w = wide(s, r), L = long(s, i, w), f = (winds(L, w) * w) >> 16;
  r.c = bend(r, w, k), r.head = r.way - ((r.c * L) >> 7);
  r.x = r.cx - r.side * ((cosine(s, r.head + Q) * f) >> 14), r.y = r.cy - r.side * ((sine(s, r.head + Q) * f) >> 14);
  const e = track(s, r, L, A);
  r.ex = e.x - r.side * ((cosine(s, e.h + Q) * f) >> 14), r.ey = e.y - r.side * ((sine(s, e.h + Q) * f) >> 14), r.eh = e.h; // and the coil it will be
}
const size = (s, i) => { const w = broad(s); return ((winds(long(s, i, w), w) * w) >> 16) + (w >> 1); };
const over = (v, m, n) => Math.max(0, m - v, v - (n * 64 - m));
function crowd(s, i, x, y) { // how badly a coil put down here would lie over the others, or off the panel
  const R = size(s, i), m = Math.min(1500, (R * 7) >> 3);
  let cost = (over(x, m, W) + over(y, m, H)) * 4;
  for (let j = 0; j < N; j++) {
    const o = s.reel[j];
    if (j === i || !o.grow) continue;
    const dx = Math.abs((o.phase ? o.tx : o.cx) - x), dy = Math.abs((o.phase ? o.ty : o.cy) - y), d = Math.max(dx, dy) + ((Math.min(dx, dy) * 3) >> 3), near = R + size(s, j) + 640;
    if (d < near) cost += (near - d) * 3;
  }
  return cost;
}
function aim(s, i, way, bow, tight) { // as if it were to roll this way: how far off the panel that takes it, and where the middle of it would lie
  const r = s.reel[i];
  r.way = way, r.bow = bow, r.tight = tight, lay(s, r, i, 0);
  const m = track(s, r, long(s, i, wide(s, r)) >> 1, B), e = Math.min(1500, (size(s, i) * 7) >> 3);
  r.mx = m.x, r.my = m.y;
  return (over(r.ex, e, W) + over(r.ey, e, H)) * 4 + (over(m.x, 640, W) + over(m.y, 640, H)) * 2;
}
function lane(s, i, all) { // how much it would lie along another
  const r = s.reel[i], w = broad(s), c = cosine(s, s.grain), n = sine(s, s.grain);
  let cost = 0;
  for (let j = 0; j < N; j++) {
    const o = s.reel[j];
    if (j === i || !o.grow || (all ? j > i : !o.phase)) continue;
    const dx = r.mx - o.mx, dy = r.my - o.my, off = Math.abs((dy * c - dx * n) >> 14), far = Math.abs((dx * c + dy * n) >> 14);
    if (off < w + 96 && far < w * 7) cost += (w + 96 - off) * 2;
  }
  return cost;
}
function comb(s) { // the grain they will all lie along: it takes the one that keeps the most of them on the panel and side by side
  const was = s.grain, turn = roll(s) & 511;
  let best = 1e9, grain = 0, bow = 1, tight = 0;
  for (let q = 0; q < 32; q++) {
    let cost = 0;
    s.grain = (was + 6000 + (q >> 2) * 2600 + turn) & 32767, s.bow = q & 1 ? 1 : -1, s.tight = (q >> 1) & 1;
    for (let i = 0; i < N; i++) {
      const r = s.reel[i];
      if (r.grow < 256 || r.phase > 1) continue;
      const a = aim(s, i, s.grain, s.bow, s.tight) + lane(s, i, 1), b = aim(s, i, s.grain + 32768, -s.bow, s.tight) + lane(s, i, 1);
      cost += Math.min(a, b);
      if (a < b) aim(s, i, s.grain, s.bow, s.tight);
    }
    if (cost < best) best = cost, grain = s.grain, bow = s.bow, tight = s.tight;
  }
  s.grain = grain, s.bow = bow, s.tight = tight;
}
function look(s, i, along) { // which way to roll: any way by itself, but along the grain when they all go
  const r = s.reel[i], turn = roll(s) & 4095, from = r.last;
  let best = 1e9, way = 0, bow = 1, tight = 0;
  for (let q = 0; q < (along ? 10 : 64); q++) {
    const back = q & 1;
    const cost = (roll(s) & 255) + (along ? aim(s, i, s.grain + ((q >> 1) - 2) * 900 + back * 32768, back ? -s.bow : s.bow, s.tight) + lane(s, i, 0) : aim(s, i, from + (q >> 2) * 4096 + turn, back ? 1 : -1, (q >> 1) & 1)) + crowd(s, i, r.ex, r.ey);
    if (cost < best) best = cost, way = r.way, bow = r.bow, tight = r.tight, r.tx = r.ex, r.ty = r.ey;
  }
  aim(s, i, way, bow, tight), lay(s, r, i, s.k[2]);
  r.phase = 1, r.age = 0, r.from = r.at, r.by = ((r.head - r.side * Q - r.at + 32768) & 65535) - 32768;
  let j = 0; while (s.order[j] !== i) j++;
  for (; j < N - 1; j++) s.order[j] = s.order[j + 1];
  s.order[N - 1] = i; // and it is over all the others now
}
function letGo(s) { // it runs down the panel, or up it, from each one to the next
  comb(s);
  const up = roll(s) & 1, n = many(s);
  for (let i = 0; i < N; i++) {
    const r = s.reel[i]; let before = 0;
    if (r.grow < 256 || r.go || r.wait) continue;
    for (let j = 0; j < N; j++) { const o = s.reel[j]; if (o.grow && (up ? o.cy > r.cy || (o.cy === r.cy && j < i) : o.cy < r.cy || (o.cy === r.cy && j < i))) before++; }
    r.wait = 1 + div(before * RELAY, n);
  }
}
function gather(s, i) { // it winds in from whichever end leaves it more room
  const r = s.reel[i];
  r.phase = 5, r.age = 0, r.from = r.out, r.by = r.in;
  if (crowd(s, i, r.cx, r.cy) < crowd(s, i, r.tx, r.ty)) r.phase = 4, r.tx = r.cx, r.ty = r.cy;
}
function spring(s, i) { // a twist, and it springs out flat; one that is out already winds in instead
  const r = s.reel[i];
  if (r.phase < 2) look(s, i, 1); else if (r.phase === 2) gather(s, i);
  r.go = 1 + (roll(s) & 31);
}
function rest(r, x, y, at, last) { r.cx = x, r.cy = y, r.at = r.from = at, r.last = last & 65535, r.phase = r.age = r.go = 0; }
function step(s) {
  const { k, reel } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  if (s.tapped || --s.burst <= 0) s.tapped = 0, s.burst = 900 + (roll(s) & 511), s.next = 60, letGo(s);
  const n = many(s), most = Q - (256 - k[0]) * 19, run = 84 + div(broad(s), 10), lag = ((k[0] + 256) * run * 9) >> 12, whole = run * 2 + (run >> 3); // how long after the front the other end sets off
  if (--s.next <= 0 && s.burst > 230) { // the one that has lain longest goes next, or the one with the least room
    let go = -1, top = 8, out = 0;
    for (let i = 0; i < N; i++) if (reel[i].phase) out++;
    for (let i = 0; i < n; i++) {
      const r = reel[i]; if (r.phase || r.grow < 256 || r.age < 9) continue;
      const v = r.age + (crowd(s, i, r.cx, r.cy) >> 2); if (v > top) top = v, go = i;
    }
    if (go >= 0 && out * 3 < n + 2) look(s, go, 0); else go = -1;
    s.next = go < 0 ? 5 : div((14 + (roll(s) & 63)) * 5, n);
  }
  for (let i = 0; i < N; i++) {
    const r = reel[i];
    if (i < n && !r.grow) { // a new one turns up where there is most room
      const m = Math.min(1500, (size(s, i) * 7) >> 3); let best = 1e9;
      for (let q = 0; q < 24; q++) { const v = roll(s), x = m + (v & 0xffff) % (W * 64 - 2 * m), y = m + (v >>> 16) % (H * 64 - 2 * m), c = crowd(s, i, x, y); if (c < best) best = c, r.cx = x, r.cy = y; }
      const v = roll(s); r.side = v & 0x1000000 ? 1 : -1, r.face = 1, r.lift = 0, rest(r, r.cx, r.cy, v & 65535, v >>> 8), r.age = (v >>> 25) & 31;
    }
    r.grow = clip(r.grow + (i < n ? 8 : -8), 0, 256);
    if (!r.grow) continue;
    if (r.wait && !--r.wait) spring(s, i);
    r.age++;
    if (r.phase) lay(s, r, i, k[2]);
    if (r.phase === 1) { // a twist to wind itself tight, and round to the way it will go
      const all = r.go ? SNAP : AIM, t = div(r.age * Q, all);
      r.at = r.from + ((r.by * ease(t)) >> 14) + ((r.side * sine(s, t * 2) * 3) >> 3), r.lift = r.age * 2 < all ? r.age : all - r.age;
      if (r.age >= all) r.phase = r.go ? 3 : 2, r.age = r.lift = r.out = r.in = r.from = r.by = 0;
    } else if (r.phase === 2) { // the front rolls off, and later the other end after it
      r.out = ease(div(r.age * Q, run)), r.in = ease(div((r.age - lag) * Q, run));
      if (r.age >= whole) r.face = -r.face, rest(r, r.ex, r.ey, r.eh + r.side * Q, r.eh);
    } else if (r.phase === 3) {
      r.out = (ease(div(r.age * Q, OUT)) * most) >> 14;
      if (r.age >= OUT + r.go + (((k[0] + 256) * 15) >> 6)) gather(s, i);
    } else if (r.phase > 3) {
      const t = ease(div(r.age * Q, run)), u = ease(div(r.age * 2 * Q, run));
      if (r.phase === 4) r.out = r.from - ((r.from * t) >> 14), r.in = r.by - ((r.by * u) >> 14);
      else r.in = r.by + (((Q - r.by) * t) >> 14), r.out = r.from + (((Q - r.from) * u) >> 14);
      if (r.age < run) continue;
      if (r.phase === 4) rest(r, r.cx, r.cy, r.head - r.side * Q, r.head);
      else r.face = -r.face, rest(r, r.ex, r.ey, r.eh + r.side * Q, r.eh);
    } else if (r.age < 48) r.at = r.from + (((r.side * sine(s, r.age * 1365) * (48 - r.age)) >> 7)); // it rocks before it lies still
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0;
    for (let i = 0; i < N; i++) s.order[i] = i;
    s.burst = 9999;
    s.grain = 13000 + (roll(s) & 4095);
    const n = many(s), v = roll(s), cols = n > 6 ? 3 : 2;
    for (let i = 0; i < n; i++) { // wheels all over the panel, and one on its way
      const r = s.reel[i], t = roll(s), c = (i + (v & 1)) % cols;
      r.grow = 256, r.side = t & 1 ? 1 : -1, rest(r, div((c * 2 + 1) * W * 32, cols) + ((t >>> 4) & 127) - 64, div((i * 2 + 1) * H * 32, n) + ((t >>> 12) & 127) - 64, t >>> 16, t >>> 8), r.age = 60 + (t & 63);
    }
    for (let i = 0; i < 70; i++) step(s);
    s.burst = 330; // it opens with one on its way
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
function part(s, r) { const p = s.part[s.parts++]; r.n++; p.side = r.side; return p; }
function coil(s, r, w, x, y, a, l, face) { // what is still wound up, or already is
  if (l < 4) return;
  const all = winds(l, w), R = ((all * w) >> 16) + (w >> 1) + 32;
  if (x + R <= -EDGE * 64 || x - R >= W * 64 || y + R <= -EDGE * 64 || y - R >= H * 64) return;
  const p = part(s, r);
  p.coil = 1, p.x = x, p.y = y, p.R = R, p.hub = all < 32768 ? ((w >> 1) * all) >> 15 : w >> 1, p.all = all, p.a = a, p.face = face;
}
function strip(s, r, w, L, out, inn) { // and what lies flat between the two
  const h = track(s, r, out, A), t = track(s, r, inn, B), m = track(s, r, (out + inn) >> 1, M), p = part(s, r);
  p.coil = 0, p.x = m.x, p.y = m.y, p.R = ((out - inn) >> 1) + (w >> 1) + 32, p.c = r.c, p.big = r.c ? Math.abs(h.R) : 0, p.ax = h.ax, p.ay = h.ay, p.face = r.face;
  p.hx = h.x, p.hy = h.y, p.hc = cosine(s, h.h), p.hs = sine(s, h.h), p.eh = L - out > 40 ? 32 : 0; // it goes on a little way under a coil
  p.tx = t.x, p.ty = t.y, p.tc = cosine(s, t.h), p.ts = sine(s, t.h), p.et = inn > 40 ? 32 : 0, p.any = Math.abs(h.h - t.h) > 32768;
}
function stripes(s, to, paint, soft) { // a ribbon's colours, across it
  const a = PAINT[paint], b = PAINT[paint + 1], c = PAINT[paint + 2], f = (v) => clip(div(v * 128, soft) + 128, 0, 256);
  for (let i = 0; i < LUT; i++) s.lut[to + i] = i < soft ? mix(c, a, f(i)) : i >= LUT - soft ? mix(c, a, f(i - LUT)) : mix(mix(a, b, f(i - 54)), c, f(i - 94));
}
export function draw(display, params) {
  const s = params.st, { k, lut, line, col, reel, part } = s, t4 = k[3] * (SETS - 1), set = Math.min(SETS - 2, t4 >> 8), open = clip(div((t4 - set * 256 - 72) * 80, 112), 0, 80), soft = div(LUT * 32, broad(s)); // the new paint has opened this far
  let made = 0;
  s.parts = 0;
  for (let q = 0; q < N; q++) {
    const id = s.order[q], r = reel[id];
    r.n = 0, r.first = s.parts, r.seen = 0;
    if (!r.grow) continue;
    const w = r.w = wide(s, r), L = long(s, id, w);
    let cx = r.cx, cy = r.cy;
    if (r.phase < 2) coil(s, r, w, cx, cy, r.at, L, r.face);
    else {
      const out = (L * r.out) >> 14, inn = (L * r.in) >> 14, a = (winds(L - out, w) * w) >> 16, b = (winds(inn, w) * w) >> 16;
      if (out > inn) strip(s, r, w, L, out, inn);
      const h = track(s, r, out, A), t = track(s, r, inn, B), m = track(s, r, (out + inn) >> 1, M);
      cx = m.x, cy = m.y;
      coil(s, r, w, h.x + r.side * ((cosine(s, h.h + Q) * a) >> 14), h.y + r.side * ((sine(s, h.h + Q) * a) >> 14), h.h - r.side * Q, L - out, r.face);
      coil(s, r, w, t.x - r.side * ((cosine(s, t.h + Q) * b) >> 14), t.y - r.side * ((sine(s, t.h + Q) * b) >> 14), t.h + r.side * Q, inn, -r.face);
    }
    const dx = (cx >> 6) - 32, dy = (cy >> 6) - 64, fresh = dx * dx + dy * dy < open * open ? 1 : 0, table = fresh * KINDS + id % KINDS;
    if (!((made >> table) & 1)) made |= 1 << table, stripes(s, table * LUT, (set + fresh) * SET + 1 + (id % KINDS) * 3, soft);
    r.tint = table * LUT, r.half = w >> 1, r.inv = div(LUT << 16, w), r.sx = 1 + (w >> 9) + (r.lift >> 2), r.sy = 2 + (w >> 9) + (r.lift >> 2);
  }
  const old = PAINT[set * SET], fresh = PAINT[(set + 1) * SET];
  for (let y = -EDGE; y < H; y++) {
    if (y >= 0) { const d = y - 64, m = open * open - d * d, e = m > 0 ? root(m) : 0; for (let x = 0; x < W; x++) line[x] = e && x >= 32 - e && x < 32 + e ? fresh : old; }
    const ring = y & (EDGE - 1), now = ring * ROW;
    for (let q = 0; q < N; q++) { // from the back to the front
      const r = reel[s.order[q]], { was, w, half } = r;
      if (!r.n) continue;
      r.seen &= ~(1 << ring);
      for (let j = r.first; j < r.first + r.n; j++) {
        const p = part[j], dy = y * 64 + 32 - p.y;
        if (dy > p.R || dy < -p.R) continue;
        const e = root(p.R * p.R - dy * dy), from = Math.max(-EDGE, (p.x - e - 32) >> 6), to = Math.min(W - 1, (p.x + e + 31) >> 6);
        if (from > to) continue;
        if (!((r.seen >> ring) & 1)) was.fill(0, now, now + ROW), r.seen |= 1 << ring;
        for (let x = from; x <= to; x++) {
          const px = x * 64 + 32;
          let a = 256, v;
          if (p.coil) { // which wind it is on, and how far across the ribbon
            polar(s, px - p.x, dy);
            const left = p.all - ((p.side * (s.a - p.a)) & 65535);
            let n = 0; v = ((left * w) >> 16) - s.r + half;
            while (v >= w) v -= w, n += 65536;
            if (left < n) a = clip(((p.hub - s.r) << 2) + 128, 0, 256), v = Math.min(half + s.r, w); // the ribbon's end, in the very middle
            else if (!n) { a = clip((v << 2) + 128, 0, 256); if (v < 0) v = 0; }
          } else {
            const py = y * 64 + 32, e1 = (((px - p.tx) * p.tc + (py - p.ty) * p.ts) >> 14) + p.et, e2 = (((p.hx - px) * p.hc + (p.hy - py) * p.hs) >> 14) + p.eh, end = p.any ? Math.max(e1, e2) : Math.min(e1, e2);
            if (end < -32) continue;
            if (p.c) {
              const ux = px - p.ax, uy = py - p.ay, z = p.big * p.big - ux * ux - uy * uy;
              if (Math.abs(z) > (half + 64) * 2 * p.big) continue;
              v = div(z, p.big * 2 - div(z, p.big * 2)); // how far in from the middle of the ribbon
              if (p.c < 0) v = -v;
            } else v = ((py - p.hy) * p.hc - (px - p.hx) * p.hs) >> 14;
            a = clip((Math.min(half - Math.abs(v), end) << 2) + 128, 0, 256), v = clip(half + v * p.side, 0, w);
          }
          if (!a) continue;
          let c = Math.min(LUT - 1, (v * r.inv) >> 16);
          if (p.face < 0) c = LUT - 1 - c;
          const o = now + x + EDGE, had = was[o], tint = lut[r.tint + c];
          col[x + EDGE] = had && a < 256 ? mix(col[x + EDGE], tint, a) : tint, was[o] = Math.min(255, Math.max(had, a));
        }
      }
      if (y < 0) continue;
      const above = (y - r.sy) & (EDGE - 1), up = above * ROW + EDGE - r.sx;
      if ((r.seen >> above) & 1) for (let x = 0; x < W; x++) {
        const d = was[up + x]; if (!d || was[now + x + EDGE] === 255) continue;
        const c = line[x]; line[x] = mix(c, ((((c >> 16) * 110) >> 8) << 16) | (((((c >> 8) & 255) * 110) >> 8) << 8) | (((c & 255) * 160) >> 8), d);
      }
      if ((r.seen >> ring) & 1) for (let x = 0; x < W; x++) { const a = was[now + x + EDGE]; if (a) line[x] = a === 255 ? col[x + EDGE] : mix(line[x], col[x + EDGE], a); }
    }
    if (y >= 0) for (let x = 0; x < W; x++) { const c = line[x]; display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); }
  }
}
