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
  0xffc0d0, 0x2234b4, 0x58b0ff, 0xffffff, 0xf02c48, 0xff9448, 0xfff0c0, 0x088a88, 0x68e0bc, 0xffffff, 0xffb820, 0xfff2b0, 0xff6a50, 0x7a38c8, 0xc890ff, 0xffffff,
  0xb0f0dc, 0xff4468, 0xff98a8, 0xffffff, 0x2a3cc0, 0x7098ff, 0xe0f0ff, 0xffa820, 0xffe070, 0xffffff, 0x088070, 0x30c098, 0xf0ffc0, 0x8434c0, 0xd088f0, 0xffffff,
  0xffd45c, 0x2838b8, 0x6088ff, 0xffffff, 0xf03058, 0xff88a0, 0xffffff, 0x108878, 0x60d0a8, 0xffffff, 0xff7a24, 0xffc080, 0xffffff, 0x6828a8, 0xb878e8, 0xffffff,
  0x5a1c8c, 0xff5a48, 0xffa878, 0xffe8c8, 0xffb82c, 0xffe68c, 0xffffff, 0xff70b0, 0xffc0dc, 0xffffff, 0x38b8f0, 0xa8e8ff, 0xffffff, 0x40d0a0, 0xb8ffd8, 0xffffff,
];
const AIM = 34, LUT = 128;
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => Math.floor(Math.sqrt(n));
const newState = () => {
  const s = { acc: 0, first: 1, k: ints(4), want: ints(4), seed: 1, next: 0, flat: 0, hold: 0, rush: 0, tapped: 0, tick: 0, order: ints(N), sin: ints(1026), arc: ints(258), hyp: ints(258), lut: ints(KINDS * LUT), line: ints(W), col: ints(ROW), r: 0, a: 0,
    reel: Array.from({ length: N }, () => ({ x: 0, y: 0, head: 0, bow: 1, cx: 0, cy: 0, at: 0, last: 0, side: 1, face: 1, phase: 0, age: 0, grow: 0, lift: 0, out: 0, in: 0, tx: 0, ty: 0, from: 0, by: 0, was: new Uint8Array(ROW * EDGE) })) };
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
const broad = (s) => { const k = s.k[1]; return k < 512 ? 1152 - ((k * 7) >> 3) : 704 - (((k - 512) * 13) >> 4); }; // how wide a ribbon is, 64ths of an LED
const many = (s) => { const k = s.k[1]; return k < 512 ? 2 + ((k * 2 + 256) >> 9) : 4 + (((k - 512) * 8 + 256) >> 9); };
const winds = (l, w) => root(div(l * 4096, w) * 5215) * 8; // how many times round a length goes, 65536 to a turn
const wide = (s, r) => Math.max(40, (broad(s) * r.grow) >> 8);
function bend(s, r, w) { const c = div((((s.k[2] + 256) * 125) >> 4) * 64, w); return c < 13 ? 0 : c * r.bow; } // how much its way turns in an LED
function track(s, r, w, l, p) { // where the ribbon is this far along, which way it heads, and the middle of the bend it lies on
  const c = bend(s, r, w), h = r.head;
  p.c = c;
  if (!c) { p.x = r.x + ((cosine(s, h) * l) >> 14), p.y = r.y + ((sine(s, h) * l) >> 14), p.h = h; return p; }
  const R = div(667544, c), to = h + ((c * l) >> 6);
  p.ax = r.x + ((R * cosine(s, h + Q)) >> 14), p.ay = r.y + ((R * sine(s, h + Q)) >> 14), p.R = R, p.h = to;
  p.x = p.ax - ((R * cosine(s, to + Q)) >> 14), p.y = p.ay - ((R * sine(s, to + Q)) >> 14);
  return p;
}
const A = {}, B = {}, M = {};
const over = (v, m, size) => Math.max(0, m - v, v - (size * 64 - m));
function crowd(s, i, x, y, R) { // how badly a coil put down here would lie over the others
  let cost = 0;
  for (let j = 0; j < N; j++) {
    const o = s.reel[j];
    if (j === i || !o.grow) continue;
    const dx = Math.abs((o.phase ? o.tx : o.cx) - x), dy = Math.abs((o.phase ? o.ty : o.cy) - y), d = Math.max(dx, dy) + (Math.min(dx, dy) >> 1);
    if (d < R * 2) cost += R * 2 - d;
  }
  return cost;
}
function start(s, i) { // it looks round for the best way to roll
  const r = s.reel[i], w = wide(s, r), L = w * LONG[i], full = (winds(L, w) * w) >> 16, R = full + (w >> 1), m = Math.min(1400, (R * 5) >> 3), turn = roll(s) & 4095;
  let best = 1e9, to = 0, bow = 1;
  for (let q = 0; q < 32; q++) {
    const h = r.last + (q >> 1) * 4096 + turn;
    r.head = h, r.bow = q & 1 ? 1 : -1, r.x = r.cx - r.side * ((cosine(s, h + Q) * full) >> 14), r.y = r.cy - r.side * ((sine(s, h + Q) * full) >> 14);
    const e = track(s, r, w, L, A), x = e.x - r.side * ((cosine(s, e.h + Q) * full) >> 14), y = e.y - r.side * ((sine(s, e.h + Q) * full) >> 14), half = track(s, r, w, L >> 1, B);
    const cost = (roll(s) & 1023) + (over(x, m, W) + over(y, m, H)) * 4 + over(half.x, 0, W) + over(half.y, 0, H) + crowd(s, i, x, y, R);
    if (cost < best) best = cost, to = h, bow = r.bow, r.tx = x, r.ty = y;
  }
  r.head = to, r.bow = bow, r.phase = 1, r.age = 0, r.from = r.at, r.by = ((to - r.side * Q - r.at + 32768) & 65535) - 32768;
  let j = 0; while (s.order[j] !== i) j++;
  for (; j < N - 1; j++) s.order[j] = s.order[j + 1];
  s.order[N - 1] = i; // and it is over all the others now
}
function step(s) {
  const { k, reel } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.tick++;
  if (s.tapped) s.tapped = 0, s.hold = 200, s.rush = N, s.next = 0;
  s.flat = clip(s.flat + (s.hold > 0 ? 16 : -4), 0, 256);
  if (s.hold > 0) s.hold--;
  const n = many(s), run = 84 + div(broad(s), 11), own = ((k[0] + 256) * run * 13) >> 12, lag = own + ((Math.max(0, ((run * 5) >> 2) - own) * s.flat) >> 8); // how long after the front the other end sets off
  if (--s.next <= 0) { // the one that has lain longest goes next
    let go = -1, most = 20;
    for (let i = 0; i < n; i++) if (!reel[i].phase && reel[i].grow === 256 && reel[i].age > most) most = reel[i].age, go = i;
    if (go < 0 && s.rush) for (let i = 0; i < n; i++) if (!reel[i].phase && reel[i].grow === 256) go = i;
    if (go >= 0) start(s, go);
    const r = roll(s);
    if (s.rush) s.rush--, s.next = 7; else if (!(r & 7)) s.rush = n, s.next = 7; else s.next = div((40 + ((r >>> 8) & 63)) * 4, n);
  }
  for (let i = 0; i < N; i++) {
    const r = reel[i];
    if (i < n && !r.grow) { // a new one turns up where there is most room
      const w = broad(s), R = ((winds(LONG[i] * w, w) * w) >> 16) + (w >> 1), m = Math.min(1400, (R * 5) >> 3); let best = 1e9;
      for (let q = 0; q < 16; q++) { const v = roll(s), x = m + (v & 0xffff) % (W * 64 - 2 * m), y = m + (v >>> 16) % (H * 64 - 2 * m), c = crowd(s, i, x, y, R); if (c < best) best = c, r.cx = x, r.cy = y; }
      const v = roll(s); r.at = v & 65535, r.last = (v >>> 8) & 65535, r.side = v & 0x1000000 ? 1 : -1, r.face = 1, r.phase = 0, r.age = (v >>> 25) & 31, r.lift = 0;
    }
    r.grow = clip(r.grow + (i < n ? 8 : -8), 0, 256);
    if (!r.grow) continue;
    r.age++;
    if (r.phase === 1) { // a twist to wind itself tight, and round to the way it will go
      const t = div(r.age * Q, AIM);
      r.at = r.from + ((r.by * ease(t)) >> 14) + ((r.side * sine(s, t * 2) * 3) >> 3), r.lift = r.age * 2 < AIM ? r.age : AIM - r.age;
      if (r.age >= AIM) { const w = wide(s, r), f = (winds(LONG[i] * w, w) * w) >> 16; r.x = r.cx - r.side * ((cosine(s, r.head + Q) * f) >> 14), r.y = r.cy - r.side * ((sine(s, r.head + Q) * f) >> 14), r.phase = 2, r.age = r.lift = r.out = r.in = 0; }
    } else if (r.phase === 2) {
      r.out = ease(div(r.age * Q, run)), r.in = Math.min(r.out, ease(div((r.age - lag) * Q, run)));
      if (r.in >= Q) {
        const w = wide(s, r), f = (winds(LONG[i] * w, w) * w) >> 16, e = track(s, r, w, w * LONG[i], A);
        r.cx = e.x - r.side * ((cosine(s, e.h + Q) * f) >> 14), r.cy = e.y - r.side * ((sine(s, e.h + Q) * f) >> 14), r.at = r.from = e.h + r.side * Q, r.last = e.h & 65535, r.face = -r.face, r.phase = 0, r.age = 0;
      }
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
    for (let i = 0; i < 150; i++) step(s); // it opens with one on its way
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
export function draw(display, params) {
  const s = params.st, { k, lut, line, col, reel } = s, w0 = broad(s), t4 = k[3] * (SETS - 1), set = Math.min(SETS - 2, t4 >> 8), open = clip(((t4 - set * 256 - 72) * 80) / 112 | 0, 0, 80); // the new paint has opened this far
  const soft = div(LUT * 32, w0), at = [set * SET, (set + 1) * SET];
  const parts = [], coil = (r, w, x, y, a, l, face, seam) => {
    if (l < 4) return;
    const all = winds(l, w), R = ((all * w) >> 16) + (w >> 1) + 32;
    if (x + R > -EDGE * 64 && x - R < W * 64 && y + R > -EDGE * 64 && y - R < H * 64) r.parts.push({ kind: 1, x, y, R, w, half: w >> 1, all, a, side: r.side, face, inv: div(LUT << 16, w) });
  };
  for (let i = 0; i < N; i++) {
    const r = reel[s.order[i]], id = s.order[i];
    r.parts = [];
    if (!r.grow) continue;
    const w = wide(s, r), L = w * LONG[id];
    r.near = 0;
    if (r.phase < 2) coil(r, w, r.cx, r.cy, r.at, L, r.face);
    else {
      const out = (L * r.out) >> 14, inn = (L * r.in) >> 14, h = track(s, r, w, out, A), t = track(s, r, w, inn, B), m = track(s, r, w, (out + inn) >> 1, M), far = (out - inn >> 1) + (w >> 1) + 32;
      if (out > inn) r.parts.push({ kind: 0, x: m.x, y: m.y, R: far, w, half: w >> 1, c: h.c, big: Math.abs(h.R || 0), ax: h.ax, ay: h.ay, hx: h.x, hy: h.y, hc: cosine(s, h.h), hs: sine(s, h.h), tx: t.x, ty: t.y, tc: cosine(s, t.h), ts: sine(s, t.h), any: Math.abs(h.h - t.h) > 32768, side: r.side, face: r.face, inv: div(LUT << 16, w) });
      const a = (winds(L - out, w) * w) >> 16, b = (winds(inn, w) * w) >> 16;
      coil(r, w, h.x + r.side * ((cosine(s, h.h + Q) * a) >> 14), h.y + r.side * ((sine(s, h.h + Q) * a) >> 14), h.h - r.side * Q, L - out, r.face);
      coil(r, w, t.x - r.side * ((cosine(s, t.h + Q) * b) >> 14), t.y - r.side * ((sine(s, t.h + Q) * b) >> 14), t.h + r.side * Q, inn, -r.face);
    }
    const p = r.parts[0]; let cx = r.cx, cy = r.cy;
    if (r.phase === 2) cx = p ? p.x : r.x, cy = p ? p.y : r.y;
    const dx = (cx >> 6) - 32, dy = (cy >> 6) - 64;
    r.paint = at[dx * dx + dy * dy < open * open ? 1 : 0] + 1 + (id % KINDS) * 3; r.sx = 1 + (w >> 9) + (r.lift >> 2), r.sy = 2 + (w >> 9) + (r.lift >> 2);
  }
  // a ribbon's stripes, across it
  const stripes = new Map();
  const lutOf = (paint) => {
    if (stripes.has(paint)) return stripes.get(paint);
    const t = ints(LUT), a = PAINT[paint], b = PAINT[paint + 1], c = PAINT[paint + 2], half = soft, f = (v) => clip(div(v * 128, half) + 128, 0, 256);
    for (let i = 0; i < LUT; i++) { let v = mix(mix(a, b, f(i - 54)), c, f(i - 94)); if (i < half) v = mix(c, a, f(i)); else if (i >= LUT - half) v = mix(c, a, f(i - LUT)); t[i] = v; }
    stripes.set(paint, t);
    return t;
  };
  const old = PAINT[at[0]], fresh = PAINT[at[1]];
  for (let y = -EDGE; y < H; y++) {
    if (y >= 0) { const d = y - 64, m = open * open - d * d, e = open && m > 0 ? root(m) : 0; for (let x = 0; x < W; x++) line[x] = e && x >= 32 - e && x < 32 + e ? fresh : old; }
    for (let i = 0; i < N; i++) {
      const r = reel[s.order[i]];
      if (!r.grow) continue;
      const now = (y & (EDGE - 1)) * ROW, was = r.was, tint = lutOf(r.paint), py = y * 64 + 32;
      let any = 0;
      was.fill(0, now, now + ROW);
      for (const p of r.parts) {
        const dy = py - p.y;
        if (dy > p.R || dy < -p.R) continue;
        const e = root(p.R * p.R - dy * dy), from = Math.max(-EDGE, (p.x - e - 32) >> 6), to = Math.min(W - 1, (p.x + e - 32 + 63) >> 6);
        any = 1;
        for (let x = from; x <= to; x++) {
          const px = x * 64 + 32;
          let a = 256, v;
          if (p.kind) {
            polar(s, px - p.x, dy);
            const phi = (p.side * (s.a - p.a)) & 65535, q = (((p.all - phi) * p.w) >> 16) - s.r + p.half;
            let j = 0; v = q;
            while (v >= p.w) v -= p.w, j += 65536;
            if (p.all - phi - j < 0) { if (s.r > p.half + 32) continue; a = clip(((p.half - s.r) << 2) + 128, 0, 256), v = p.w - (p.w >> 3); }
            else if (!j) { a = clip((v << 2) + 128, 0, 256); if (v < 0) v = 0; }
          } else {
            const e1 = ((px - p.tx) * p.tc + (py - p.ty) * p.ts) >> 14, e2 = ((p.hx - px) * p.hc + (p.hy - py) * p.hs) >> 14, end = p.any ? Math.max(e1, e2) : Math.min(e1, e2);
            if (end < -32) continue;
            if (p.c) { const ux = px - p.ax, uy = py - p.ay, z = p.big * p.big - ux * ux - uy * uy; if (Math.abs(z) > (p.half + 64) * 2 * p.big) continue; v = div(z, p.big * 2), v = div(z, p.big * 2 - v); if (p.c < 0) v = -v; } else v = ((py - p.hy) * p.hc - (px - p.hx) * p.hs) >> 14;
            const m = p.half - Math.abs(v);
            a = clip((Math.min(m, end) << 2) + 128, 0, 256), v = clip(p.half + v * p.side, 0, p.w);
          }
          if (!a) continue;
          let c = Math.min(LUT - 1, (v * p.inv) >> 16); if (p.face < 0) c = LUT - 1 - c;
          const o = now + x + EDGE, had = was[o];
          col[x + EDGE] = had && a < 256 ? mix(col[x + EDGE], tint[c], a) : tint[c], was[o] = Math.min(255, Math.max(had, a));
        }
      }
      if (y < 0) continue;
      const up = ((y - r.sy) & (EDGE - 1)) * ROW + EDGE - r.sx;
      for (let x = 0; x < W; x++) {
        const a = was[now + x + EDGE], d = was[up + x];
        if (d && a < 255) { const c = line[x], dark = (((((c >> 16) & 255) * 110) >> 8) << 16) | (((((c >> 8) & 255) * 110) >> 8) << 8) | (((c & 255) * 160) >> 8); line[x] = mix(c, dark, d); }
        if (a) line[x] = a > 254 ? col[x + EDGE] : mix(line[x], col[x + EDGE], a);
      }
    }
    if (y >= 0) for (let x = 0; x < W; x++) { const c = line[x]; display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255); }
  }
}
