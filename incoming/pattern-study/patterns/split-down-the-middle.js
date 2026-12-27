// ===== Patternflow pattern =====
// Title:   Split Down the Middle
// Family:  middlefirst
// Idea:    One target bigger than the panel. The dot in its middle splits in two and the halves run off, and the ring round it splits and goes after them, and then the next ring out, until the whole of it has come apart into two whole targets, up and down. Whatever happens here happens in the middle first. The rings only follow, each a moment behind the one inside it, so a target that is moving leans over into a long striped horn and lies down flat again when the last ring gets there. Two split into eight, the eight run round after each other, and now and then they all pile back into one
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 746; two old pieces drawn by lot and put together, the points of round 60's RANDU Planes, a crowd until they line up and only the front ones show, and the packed ringed slices of round 20's Millefiori
// Round:   746
// ===============================
// @matrix 64x128
// @knobs Corners=-1..1, Pieces=0..4, Tail=-1..1, Paint=0..1
// Buttons: K1 tap splits it into all its pieces at once, or piles them all back into one
//
// Knob 1: the shape of the rings, from four-pointed stars, through round, to squares
// Knob 2: how many pieces it comes apart into: one that never does, two, eight, eighteen, thirty-two
// Knob 3: how far behind the rings run, from stiff discs to long tails
// Knob 4: the paint, changed one target at a time
//
// There are always as many targets as there are pieces. When there is one to be seen, the
// others are lying exactly under it.
//
// Only the middle of a target is ever sent anywhere. Where it has been, and how big it
// meant its target to be, is kept for two seconds, and a ring is drawn where the middle
// was when it was that ring's turn. The big rings are painted first, everybody's, and then
// the next size, so no middle is ever hidden.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, KEEP = 128, MOST = 32; // a tick is in microseconds, 60 a second; ticks remembered; targets at most
const COUNT = [1, 2, 8, 18, 32];
//PALETTE
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const over = (a, b) => Math.trunc(a / b);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const half = (i) => { const v = i * (2048 - i); return Math.floor((v * 65536) / (5242880 - v)); }; // Bhaskara's sine, Q14, half a turn in 2048
const sine = (a) => ((a &= 4095) < 2048 ? half(a) : -half(a - 2048));
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
const ease = (t) => (((t * t) >> 12) * (12288 - 2 * t)) >> 12; // 0 to 4096 and the same back, slow at both ends
const ints = (n) => new Int32Array(n);

const TAB = ints(6 * 257), EDGE = ints(258); // half the width of a ring at each 256th of its height, for six shapes, Q14; and the shape the knob has made of them
function make() {
  for (let i = 0; i <= 256; i++) {
    const t = i * 64, sq = (t * t) >> 14, q4 = (sq * sq) >> 14, q8 = (q4 * q4) >> 14, r = root(t << 14), up = (v) => root(v << 14); // all Q14
    TAB[i] = ((16384 - r) * (16384 - r)) >> 14, TAB[257 + i] = 16384 - t, TAB[514 + i] = up(16384 - sq), TAB[771 + i] = up(up(16384 - q4)), TAB[1028 + i] = up(up(up(16384 - q8))), TAB[1285 + i] = 16384;
  }
}
const across = (m) => (m < 3 ? 1 : m === 8 ? 2 : m === 18 ? 3 : 4);
const under = (m, x, y) => (m === 1 ? 0 : m === 2 ? (y < 4096 ? 0 : 1) : clip(y >> 11, 0, 3) * 2 + (x < 2048 ? 0 : 1)); // which seat of a smaller formation is over this place
const seatX = (m, q) => { const c = across(m); return over((2 * (q % c) + 1) * 2048, c); }; // the middle of seat q in a formation of m, 64ths of an LED
const seatY = (m, q) => { const c = across(m), rows = over(m, c); return over((2 * over(q, c) + 1) * 4096, rows); };
const SIZE = (m) => (m === 1 ? 5200 : m === 2 ? 3000 : m === 8 ? 1650 : m === 18 ? 1050 : 760);
const TO = 0, SWAP = 1, ROUND = 2, SIDE = 3, UPDOWN = 4, LOOP = 6;
const TIME = [48, 76, 52, 52, 52, 100, 50];
const RIM = [1, 3, 0, 5, 2, 7, 4, 6]; // the next seat round the edge of eight
const newState = () => ({ acc: 0, first: 1, seed: 0, count: 0, k: ints(4), want: ints(4), n: 0, rings: 11, m: 1, kind: TO, at: 0, time: 1, rest: 10, left: 0, wait: 999, head: 0, suit: 0, split: 0, way: 1, wave: 0, sway: 0,
  hx: new Int16Array(MOST * KEEP), hy: new Int16Array(MOST * KEEP), hr: new Int16Array(MOST * KEEP), hp: new Uint8Array(KEEP), x: ints(MOST), y: ints(MOST), r: ints(MOST), x0: ints(MOST), y0: ints(MOST), r0: ints(MOST), seat: ints(MOST), late: ints(MOST), sx: ints(MOST), sy: ints(MOST), sr: ints(MOST) });
const rnd = (s) => hash(s.seed + s.count++);
const level = (s) => clip((s.k[1] + 128) >> 8, 0, 4);
const lagOf = (s) => (s.k[2] < 0 ? 860 + ((s.k[2] * 620) >> 8) : 860 + ((s.k[2] * 1240) >> 8)); // 256ths of a tick from ring to ring
function deal(s) { // where the seats are this time, and how big
  const m = s.m, c = across(m), dx = over(4096, c), dy = over(8192, over(m, c));
  for (let q = 0; q < m; q++) {
    const r = rnd(s), a = (r & 255) - 128, b = ((r >>> 8) & 255) - 128, z = (r >>> 16) & 255;
    s.sx[q] = seatX(m, q) + (m === 1 ? (s.n > 1 ? 0 : a * 7) : m === 2 ? (q ? 1 : -1) * (300 + a) * (s.way) : (a * dx) >> 9), s.sy[q] = seatY(m, q) + (m === 1 ? (s.n > 1 ? 0 : b * 18) : (b * dy) >> 9), s.sr[q] = (SIZE(m) * (m === 1 ? 256 : 190 + ((z * 170) >> 8))) >> 8;
  }
}
function send(s, kind, m) { // the next thing, for every horn there is
  const n = s.n, was = s.m;
  s.kind = kind, s.at = 0, s.time = TIME[kind], s.way = rnd(s) & 1 ? 1 : -1, s.wave = m > 2 && kind !== TO ? rnd(s) % 3 : 3;
  for (let i = 0; i < n; i++) s.x0[i] = s.x[i], s.y0[i] = s.y[i], s.r0[i] = s.r[i];
  if (kind === TO) {
    s.m = m;
    if (m < was) for (let i = 0; i < n; i++) s.seat[i] = under(m, seatX(was, s.seat[i]), seatY(was, s.seat[i])); // pile up
    else if (m > was) { // share the horns on a seat out among the seats under it
      const share = over(n, m), old = s.seat.slice(0, n);
      for (let q = 0; q < was; q++) {
        let i = -1;
        for (let to = 0; to < m; to++) if (under(was, seatX(m, to), seatY(m, to)) === q) for (let c = 0; c < share; c++) { do i++; while (old[i] !== q); s.seat[i] = to; }
      }
    }
    s.time += m === 1 && was > 2 ? 10 : 0;
  } else for (let i = 0; i < n; i++) {
    const q = s.seat[i], c = across(m), x = q % c, y = over(q, c);
    if (kind === SWAP) s.seat[i] = 1 - q;
    else if (kind === SIDE) s.seat[i] = x < (c & 2) + (c & 4) ? q ^ 1 : q;
    else if (kind === UPDOWN) s.seat[i] = y & 1 ? q - c : q + c;
    else if (kind === LOOP) { let to = RIM[q]; if (s.way < 0) for (to = 0; RIM[to] !== q; ) to++; s.seat[i] = to; }
    else if (kind === ROUND) { const a = (x & 1) + (y & 1) * 2, b = s.way > 0 ? [1, 3, 0, 2][a] : [2, 0, 3, 1][a]; s.seat[i] = q + (b & 1) - (x & 1) + ((b >> 1) - (y & 1)) * c; }
  }
  if (kind !== LOOP) deal(s);
  if (kind !== TO) s.time += over(Math.max(0, 860 - lagOf(s)) * 26, 620); // a stiff one goes by all at once, so it goes slower
  const rows = over(m, across(m));
  for (let i = 0; i < n; i++) { const y = over(s.seat[i], across(m)); s.late[i] = s.wave > 2 ? 0 : over((s.wave > 1 ? Math.abs(2 * y + 1 - rows) : (s.wave ? rows - 1 - y : y) * 2) * 9, rows); }
}
function next(s) {
  const n = s.n, m = s.m, r = rnd(s);
  if (s.left-- > 0 && m > 1) {
    const k = m === 2 ? SWAP : m === 8 ? [LOOP, LOOP, ROUND, SIDE, UPDOWN][r % 5] : m === 18 ? [UPDOWN, SIDE][r & 1] : [ROUND, ROUND, SIDE, UPDOWN][r & 3];
    if (k === LOOP) s.left = Math.max(s.left, s.kind === LOOP ? 0 : 1);
    send(s, k, m);
  } else {
    let to = 1;
    if (n === 1) to = 1;
    else if (m === 1) to = n < 3 ? n : r & 3 || !s.split ? 2 : n;
    else if (m === 2) to = n > 2 && (r % 5 || s.split < 3) ? n : 1;
    else if (m === 8 && n === 32) to = r & 3 ? 32 : 1;
    else to = r & 1 ? 2 : r & 2 && n === 32 ? 8 : 1;
    if (to === 1) s.suit = (s.suit + 1) % 3;
    s.split++, send(s, TO, to), s.left = to === 1 ? 0 : to === 2 ? 1 : 2 + ((r >>> 4) & 1);
  }
}
function rest(s) { // how long before the next thing: the last ring has to get there, and then a moment
  const tail = (lagOf(s) * (s.rings - 1)) >> 8;
  return s.kind === LOOP && s.left > 0 ? Math.max(0, tail - s.time) : Math.min(110, tail) + (s.m === 1 ? 4 : 14);
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  const n = COUNT[level(s)];
  if (n !== s.n) recount(s, n);
  s.at++;
  if (s.wait < 999) s.wait++;
  s.head = (s.head + 1) & (KEEP - 1), s.sway = (s.sway + 27) & 4095;
  s.hp[s.head] = paintOf(s);
  const wave = s.wave > 2 ? 0 : 18;
  for (let i = 0; i < n; i++) {
    const q = s.seat[i], u = clip(over((s.at - s.late[i]) * 4096, s.time), 0, 4096);
    const v = Math.min(4096, (u * 5) >> 2), e = ease(ease(v)) + (u > 2253 ? (half(over((u - 2253) * 2048, 1843)) * 190) >> 14 : 0), dx = s.sx[q] - s.x0[i], dy = s.sy[q] - s.y0[i];
    const k = (half(clip(e >> 1, 0, 2047)) * (s.kind === TO ? 60 : s.kind === LOOP ? 0 : s.kind === ROUND ? 50 : 118) * s.way) >> 14; // out to one side on the way, so that two who change places do not meet
    s.x[i] = s.x0[i] + ((dx * e) >> 12) - ((dy * k) >> 8), s.y[i] = s.y0[i] + ((dy * e) >> 12) + ((dx * k) >> 8), s.r[i] = s.r0[i] + (((s.sr[q] - s.r0[i]) * e) >> 12);
    const o = i * KEEP + s.head;
    s.hx[o] = s.x[i], s.hy[o] = s.y[i], s.hr[o] = s.r[i];
  }
  if (s.at >= s.time + wave + s.rest) { next(s); s.rest = rest(s); }
}
function recount(s, n) { // more horns come out of the ones there are, or some go back into others
  const was = s.n;
  s.n = n;
  if (!was) { // the first of all: everything in one heap
    s.x.fill(2048), s.y.fill(4096), s.r.fill(5200), s.hx.fill(2048), s.hy.fill(4096), s.hr.fill(5200), s.seat.fill(0), s.hp.fill(paintOf(s));
    s.m = 1, s.kind = TO, s.at = 0, s.time = 1, s.wave = 3, s.rest = 6, s.left = 0, s.sx[0] = 2048, s.sy[0] = 4096, s.sr[0] = 5200;
    for (let i = 0; i < n; i++) s.x0[i] = 2048, s.y0[i] = 4096, s.r0[i] = 5200;
    return;
  }
  const take = (i) => { const f = over(i * was, n); if (f !== i) { s.x[i] = s.x[f], s.y[i] = s.y[f], s.r[i] = s.r[f]; for (let t = 0; t < KEEP; t++) s.hx[i * KEEP + t] = s.hx[f * KEEP + t], s.hy[i * KEEP + t] = s.hy[f * KEEP + t], s.hr[i * KEEP + t] = s.hr[f * KEEP + t]; } };
  if (n > was) for (let i = n - 1; i >= 0; i--) take(i);
  else for (let i = 0; i < n; i++) take(i);
  s.m = 1, s.seat.fill(0), send(s, TO, n), s.left = 2, s.rest = rest(s);
}
export function setup(params) { make(); params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0;
  if (input && input.btnPressed && input.btnPressed[0] && s.wait > 90 && s.n) {
    s.wait = 0;
    const to = s.m === 1 ? s.n : 1;
    if (to === 1) s.suit = (s.suit + 1) % 3;
    send(s, TO, to), s.left = to === 1 ? 0 : 2;
    s.rest = rest(s);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const px = new Uint32Array(W * H), CX = ints(MOST), CY = ints(MOST), CR = ints(MOST), RAMP = new Uint32Array(64);
function wide(r, inv, d) { // half the width, 64ths of an LED, this far above or below the middle
  if (d >= r) return 0;
  const t = (d * inv) >> 12, i = t >> 8, f = t & 255;
  return (r * ((EDGE[i] * (256 - f) + EDGE[i + 1] * f) >> 8)) >> 14;
}
function disc(x, y, r, col, mode) { // mode 0 paint shaded, 1 shadow
  if (r < 8) return;
  const inv = over(268435456, r), y0 = Math.max(0, (y - r) >> 6), y1 = Math.min(H - 1, (y + r) >> 6); // 65536 to the whole of r, times 4096
  const per = over(LIT * 4096, r); // shade across, per 64th of an LED, Q12
  for (let j = y0; j <= y1; j++) {
    const v0 = j * 64 + 32 - y, d = Math.abs(v0), a = wide(r, inv, Math.max(0, d - 32)), b = wide(r, inv, d + 32);
    const l0 = x - a - 32, r1 = x + a + 32, tall = Math.min(64, r - d + 32);
    const slope = over(tall << 14, a - b + 64), from = Math.max(0, (l0 + 32) >> 6), to = Math.min(W - 1, (r1 - 32) >> 6), o = j * W;
    for (let i = from; i <= to; i++) {
      const c = i * 64 + 32, e = Math.min(c - l0, r1 - c, a - b + 64);
      if (e <= 0) continue;
      const v = (e * slope) >> 12;
      const paint = mode ? col : RAMP[clip(32 - (((c - x + v0) * per) >> 12), 0, 63)];
      px[o + i] = v > 250 ? paint : blend(px[o + i], paint, v);
    }
  }
}
export function draw(display, params) {
  const s = params.st, n = s.n, k = clip(s.k[0] + 256, 0, 512), at = k < 256 ? k * 2 : (k - 256) * 3 + 512, sh = Math.min(4, at >> 8), f = at - sh * 256;
  for (let i = 0; i <= 256; i++) EDGE[i] = (TAB[sh * 257 + i] * (256 - f) + TAB[sh * 257 + 257 + i] * f) >> 8;
  EDGE[257] = EDGE[256];
  const lag = lagOf(s), N = s.rings, lean = s.k[2] < 0 ? LEAN + ((s.k[2] * LEAN) >> 8) : LEAN + ((s.k[2] * 90) >> 8);
  const when = (j) => Math.min((KEEP - 2) * 256, lag * j);
  px.fill(INK[s.hp[(s.head - (when(N) >> 8)) & (KEEP - 1)] * 12 + 11]);
  for (let j = N - 1; j >= 0; j--) {
    const back = when(j), t0 = (s.head - (back >> 8)) & (KEEP - 1), t1 = (t0 - 1) & (KEEP - 1), g = back & 255, col = INK[s.hp[t0] * 12 + j];
    const a = s.sway - ((back * 27) >> 8), tip = N - 1 - j;
    for (let q = 0; q < n; q++) {
      const o = q * KEEP, mix = (T) => (T[o + t0] * (256 - g) + T[o + t1] * g) >> 8, r = mix(s.hr), x = mix(s.hx), y = mix(s.hy);
      const w = a + ((x + y) >> 2), l = over(r * lean * tip, 256 * (N - 1)); // it leans, and the lean goes round, the tip first
      CX[q] = x + ((sine(w + 1024) * l) >> 14), CY[q] = y + ((sine(w) * l) >> 14), CR[q] = over(r * (j * 2 + 1), N * 2 - 1);
    }
    for (let i = 0; i < 64; i++) RAMP[i] = i < 32 ? blend(DARK, col, 256 - FALL + ((i * FALL) >> 5)) : blend(col, 0xffffff, ((i - 32) * (i - 32)) / 14 | 0);
    const under_ = blend(INK[s.hp[t0] * 12 + j + 1], DARK, SHADE);
    const there = (q) => { for (let p = q + 1; p < n; p++) if (CX[p] === CX[q] && CY[p] === CY[q] && CR[p] === CR[q]) return false; return true; };
    if (SHADE) for (let q = 0; q < n; q++) if (there(q)) disc(CX[q] + 50 + (CR[q] >> 6), CY[q] + 80 + (CR[q] >> 6), CR[q], under_, 1);
    for (let q = 0; q < n; q++) if (there(q)) disc(CX[q], CY[q], CR[q], col, 0);
  }
  for (let i = 0; i < W * H; i++) display.setPixel(i & 63, i >> 6, px[i] >> 16, (px[i] >> 8) & 255, px[i] & 255);
}
