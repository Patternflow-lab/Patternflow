// ===== Patternflow pattern =====
// Title:   On a Roll
// Family:  coilroll
// Idea:    One striped ribbon, wound up into a roll as wide as the panel. It starts to roll and pays itself out in bends from edge to edge, the roll getting smaller all the way, until there is no roll left and the ribbon lies folded back and forth from the top of the panel to the bottom. Then the end it started from curls up and follows the same road, and it is one big roll again, with the other edge outside
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 741; the winds follow Archimedes' spiral, so the roll and the ribbon it lays down always add up to one length, and the road follows Langbein and Leopold's curve for a river that meanders (1966)
// Round:   741
// ===============================
// @matrix 64x128
// @knobs Unroll=-1..1, Bends=0..4, Swing=-1..1, Paint=0..1
// Buttons: K1 tap turns the ribbon over, a twist that runs out of the middle of the roll to the far end
//
// Knob 1: how much of it lies flat, from two rolls side by side that wind it back and forth between them, to a ribbon laid out from top to bottom that only curls in at its ends
// Knob 2: how many times it goes across the panel, from two broad strokes to six narrow ones
// Knob 3: how hard it swings from side to side, from a lazy wave to bends that press together
// Knob 4: the paint, each new set opening out of the middle of the panel
//
// A roll is drawn by asking each LED how far it is from the middle and which way
// round: that tells which wind it lies on and which stripe of it. What lies flat is
// short arcs end to end. A big roll stays in the middle of the panel and the
// rest is moved under it, so nothing sweeps past fast enough to flicker.
//
// Everything is integers, so the device copy next to this file lands on the same LED.

const W = 64, H = 128, TICK = 16667, Q = 16384, K = 28, EDGE = 8, LEAN = 5, ROW = W + EDGE, LUT = 128; // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the arcs in the road, and how far a shadow can fall
const BANDS = 5, SET = 1 + BANDS, SETS = 5, PAINT = [ // the ground, then the stripes from one edge of the ribbon to the other
  0x30b8e0, 0xfff4d8, 0xffc830, 0xff7828, 0xe82850, 0x701058,
  0x2430b0, 0xffffff, 0xffb8d0, 0xff5890, 0xd82068, 0x600848,
  0xffc030, 0xffffff, 0x70e0e0, 0x10a0c0, 0x1858b0, 0x181858,
  0xff6858, 0xfff0c0, 0x90e8b0, 0x20b098, 0x107088, 0x102858,
  0x5a1c8c, 0xfff0a0, 0xffb050, 0xff5858, 0xd02890, 0x301070,
];
const SWING = [66, 66, 78, 86, 92, 98, 102, 102], RUN = [160, 160, 230, 300, 430, 640, 960, 960]; // how far the road turns off its line, in degrees, and how many ticks it takes to roll down it, by how many times it crosses
const WAIT = 24, TWIST = 84; // ticks it rocks before it goes, and how long it takes to turn over
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, k: ints(4), want: ints(4), time: 0, trip: 0, low: 0, kept: 0, twist: 0, up: 0, side: 1, face: 1, turn: 0, way: 1, cross: 1024, // the road, and where on it the ribbon lies
    n: K, seg: 64, L: 2560, w: 640, from: 0, to: 0, jx: ints(K + 1), jy: ints(K + 1), jh: ints(K + 1), sin: ints(1026), arc: ints(258), hyp: ints(258), lut: ints(2 * LUT), line: ints(ROW), shade: ints(ROW), r: 0, a: 0, rr: ints(ROW + 2), aa: ints(ROW + 2), cov: ints(ROW), off: ints(ROW), far: ints(ROW), bow: new Int16Array(2305), out: 0, in: 0, parts: 0,
    part: Array.from({ length: K + 2 }, () => ({ roll: 0, x: 0, y: 0, R: 0, hub: 0, all: 0, a: 0, turn: 0, face: 1, big: 0, ax: 0, ay: 0, hx: 0, hy: 0, hc: 0, hs: 0, tx: 0, ty: 0, tc: 0, ts: 0, l1: 0, l2: 0, from: 0, t0: 0, tm: 0, cx: 0, cy: 0, A: 0, B: 0, ix: 0, iy: 0, sh: 0, inv: 0 })),
    layer: Array.from({ length: 3 }, () => ({ n: 0, first: 0, seen: 0, sx: 0, sy: 0, dark: 256, x: 0, y: 0, lo: ints(EDGE), hi: ints(EDGE), was: new Uint8Array(ROW * EDGE) })) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i <= 257; i++) s.arc[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, s.hyp[i] = root((65536 + i * i) * 4096);
  for (let i = 0; i <= 2304; i++) s.bow[i] = Q - 2 * root((2304 - i) << 18); // how far a point is inside a circle, by how much nearer its middle it is squared, from three times as far out
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
const ease = (t) => (t <= 0 ? 0 : t >= Q ? Q : (((t * t) >> 14) * (3 * Q - 2 * t)) >> 14);
const roll = (t) => (t <= 0 ? 0 : t >= Q ? Q : t < 3277 ? (((t * t) >> 14) * 25) >> 3 : t > Q - 3277 ? Q - (((((Q - t) * (Q - t)) >> 14) * 25) >> 3) : ((t - 1638) * 5) >> 2); // it gets going, and then it rolls at one speed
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
function far(s, x, y) { // only how far off
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, big = ax > ay ? ax : ay, small = ax > ay ? ay : ax;
  if (!big) return 0;
  const q = div(small * 4096, big), i = q >> 4, h = s.hyp;
  return (big * (h[i] + (((h[i + 1] - h[i]) * (q & 15)) >> 4))) >> 14;
}
const winds = (l, w) => root(div(l * 4096, w) * 5215) * 8; // how many times round a length goes, 65536 to a turn
const between = (t, c) => t[c >> 8] + (((t[(c >> 8) + 1] - t[c >> 8]) * (c & 255)) >> 8);
function along(s, j, l, p) { // the point this far along arc j, which way the road heads there, and the middle of the arc
  const h = s.jh[j], turn = s.jh[j + 1] - h, x = s.jx[j], y = s.jy[j];
  p.h = h + div(turn * l, s.seg), p.R = p.ax = p.ay = 0;
  if (turn < 128 && turn > -128) { p.x = x + ((cosine(s, h) * l) >> 14), p.y = y + ((sine(s, h) * l) >> 14); return p; }
  const R = p.R = div(s.seg * 10430, turn);
  p.ax = x + ((R * cosine(s, h + Q)) >> 14), p.ay = y + ((R * sine(s, h + Q)) >> 14);
  p.x = p.ax - ((R * cosine(s, p.h + Q)) >> 14), p.y = p.ay - ((R * sine(s, p.h + Q)) >> 14);
  return p;
}
const at = (s, l, p) => { const j = clip(div(l, s.seg), 0, s.n - 1); return along(s, j, l - j * s.seg, p); };
const A = {}, B = {}, M = {};
function road(s) { // where it goes, corner to corner and top to bottom however many bends there are
  const { jx, jy, jh } = s, c = s.cross, k3 = s.k[2], n = s.n = 4 + (c >> 6);
  let deg = between(SWING, c) * 256, x = 0, y = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0; // 256ths of a degree
  deg = (deg * (256 + ((k3 * (k3 < 0 ? 146 : 73)) >> 8))) >> 8;
  deg += (((deg * sine(s, s.time * 90)) >> 14) * 5) >> 8; // it breathes a little
  deg = Math.min(deg, 118 * 256);
  const swing = div(deg * 182, 256), line = (s.up ? -Q : Q) + ((sine(s, s.time * 37) * 1500) >> 14);
  for (let j = 0; j <= n; j++) {
    jh[j] = line + s.side * ((swing * sine(s, div(j * c * 128, n))) >> 14);
    if (!j) continue;
    const h = (jh[j] + jh[j - 1]) >> 1;
    x += cosine(s, h) >> 4, y += sine(s, h) >> 4, x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y);
  }
  s.seg = Math.min(div(50 << 16, Math.max(1, x1 - x0)), div(106 << 16, Math.max(1, y1 - y0))), s.L = s.seg * n, s.w = clip(div(3700 << 12, s.L), 448, 1728); // the longer it is the thinner, so there is always as much of it
  s.to = (s.L * s.out) >> 14, s.from = (s.L * s.in) >> 14;
  jx[0] = jy[0] = x0 = x1 = y0 = y1 = 0;
  for (let j = 0; j < n; j++) { const p = along(s, j, s.seg, A); x = jx[j + 1] = p.x, y = jy[j + 1] = p.y, x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y); }
  const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
  let all = 0, gx = 0, gy = 0;
  for (let i = 0; i < 2; i++) { // laid out it lies in the middle, but as long as a roll is big that is what stays there
    const l = i ? s.from : s.L - s.to, d = i ? -s.side : s.side, r = (winds(l, s.w) * s.w) >> 16, p = at(s, i ? s.from : s.to, A), g = ease(clip((r + (s.w >> 1) - 512) * 10, 0, Q));
    all += g, gx += ((mx - p.x - d * ((cosine(s, p.h + Q) * r) >> 14)) * g) >> 6, gy += ((my - p.y - d * ((sine(s, p.h + Q) * r) >> 14)) * g) >> 6;
  }
  all = Math.max(all, Q) >> 6;
  const ox = W * 32 - mx + div(gx, all), oy = H * 32 - my + div(gy, all);
  for (let j = 0; j <= n; j++) jx[j] += ox, jy[j] += oy;
}
const crossings = (s) => (2 + ((s.want[1] + 128) >> 8)) * 256;
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  const d = crossings(s) - s.cross, go = div(d, 12);
  s.cross += go || clip(d, -1, 1), s.time = (s.time + 1) & 0xffffff;
  let run = between(RUN, s.cross), lag = run, most = Q, least = 0; // how long an end takes to roll, how long after the first the other one sets off, and how much of the ribbon a roll has at most and at least
  if (k[0] < 0) lag = (run * (256 + ((k[0] * 236) >> 8))) >> 8, run = ((2 * run - lag) * (256 + ((k[0] * 110) >> 8))) >> 8, most = Q + k[0] * 16, least = -k[0] * 12;
  else most = Q - k[0] * 42, lag = run = (run * (64 + ((most * 3) >> 8))) >> 8;
  const t = ++s.trip - WAIT;
  if (s.turn) { if (--s.turn === 0) s.face = -s.face; }
  if (s.tapped && !s.turn) s.tapped = 0, s.turn = TWIST, s.way = s.in + s.out < Q ? -1 : 1; // out of whichever roll is the bigger
  s.out = s.low + (((Q - least - s.low) * roll(div(t * Q, run))) >> 14), s.in = s.kept + (((most - s.kept) * roll(div((t - lag) * Q, run))) >> 14);
  if (t - lag >= run) { // and back the way it came
    const low = Q - s.in;
    s.in = s.kept = Q - s.out, s.out = s.low = low, s.trip = 0, s.up ^= 1, s.face = -s.face, s.way = -s.way;
  }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    const v = s.seed = Math.floor(Math.random() * 4294967296) >>> 0;
    s.first = 0, s.k.set(s.want), s.side = v & 1 ? 1 : -1, s.up = (v >>> 1) & 1, s.face = v & 4 ? 1 : -1, s.time = v >>> 12;
    s.cross = crossings(s), s.trip = WAIT + ((between(RUN, s.cross) * 3) >> 1), step(s); // it opens half wound up
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
function wound(s, l, p, d, len, face, rock) { // what is wound up at p, on the d side of the road
  l.first = s.parts, l.n = 0, l.x = p.x, l.y = p.y;
  if (len < 4) return;
  const w = s.w, all = winds(len, w), r = (all * w) >> 16, q = s.part[s.parts++];
  l.n = 1, q.roll = 1, q.x = p.x + d * ((cosine(s, p.h + Q) * r) >> 14), q.y = p.y + d * ((sine(s, p.h + Q) * r) >> 14), q.R = r + (w >> 1) + 32;
  q.hub = all < 32768 ? ((w >> 1) * all) >> 15 : w >> 1, q.all = all, q.a = p.h - d * Q + rock, q.face = face, l.dark = Math.min(all >> 8, 256);
  q.tm = 0;
  if (!s.turn) return;
  let a = s.twist - s.way * w * 3, b = s.twist; // turned over at a, and not yet at b
  if (d === s.side) a = s.L - a, b = s.L - b;
  a = winds(Math.max(a, 0), w), b = winds(Math.max(b, 0), w), q.t0 = b, q.tm = a === b ? 0 : div(1 << 20, a - b);
  if (a === b && d === s.side * s.way) q.t0 = -256, q.tm = 4096; // all of it is
}
function flat(s, l) { // and what lies between the two, arc by arc
  const { seg, from, to } = s;
  l.first = s.parts, l.n = 0;
  for (let j = Math.min(s.n - 1, div(from, seg)); j < s.n && (!l.n || j * seg < to); j++) {
    const a = clip(from - j * seg, 0, seg), b = Math.min(to - j * seg, seg), t = along(s, j, a, A), h = along(s, j, b, B), m = along(s, j, (a + b) >> 1, M), q = s.part[s.parts++], half = s.w >> 1;
    q.l1 = l.n ? -64 : -half - 32, q.l2 = to > (j + 1) * seg ? -64 : -half - 32; // where it ends it is round
    l.n++, q.roll = 0, q.turn = h.R, q.big = Math.abs(h.R), q.ax = h.ax, q.ay = h.ay, q.face = s.face;
    q.hx = h.x, q.hy = h.y, q.hc = cosine(s, h.h), q.hs = sine(s, h.h), q.tx = t.x, q.ty = t.y, q.tc = cosine(s, t.h), q.ts = sine(s, t.h);
    const cx = q.cx = cosine(s, m.h), cy = q.cy = sine(s, m.h), dx = h.x - t.x, dy = h.y - t.y, sag = Math.abs((m.x - t.x) * cy - (m.y - t.y) * cx) >> 14, wide = Math.abs(sine(s, (h.h - t.h) >> 1)); // the box it lies in, along the line from end to end
    q.A = ((dx * cx + dy * cy) >> 15) + Math.max(((half * wide) >> 14) + 80, -Math.min(q.l1, q.l2) + 32), q.B = half + (sag >> 1) + 48, q.x = (((t.x + h.x) >> 1) + m.x) >> 1, q.y = (((t.y + h.y) >> 1) + m.y) >> 1;
    q.R = (q.A * Math.abs(cy) + q.B * Math.abs(cx)) >> 14, q.ix = Math.abs(cx) < 1024 ? 0 : div(1 << 28, cx), q.iy = Math.abs(cy) < 1024 ? 0 : div(1 << 28, cy);
    if (q.big > Q) q.inv = div(1 << 23, q.turn);
    else if (q.big) { let sh = 0, z = q.big * q.big; while (z >= Q) z >>= 1, sh++; q.sh = sh, q.inv = div(1 << 26, z); }
    q.from = j * seg + a, q.t0 = s.twist, q.tm = s.turn ? -s.way * div(1 << 20, s.w * 3) : 0;
  }
}
function stripes(s, to, set) { // the colours across the ribbon
  const soft = clip(div(LUT * 28, s.w), 1, 12), band = (i) => PAINT[set * SET + 1 + Math.min(i, BANDS - 1)];
  for (let i = 0; i < LUT; i++) { const b = div(i * BANDS, LUT); s.lut[to + i] = mix(band(b), band(b + 1), clip(div((i - div((b + 1) * LUT, BANDS)) * 128, soft) + 128, 0, 128)); }
}
export function draw(display, params) {
  const s = params.st, { k, lut, line, shade, part, layer, rr, aa, cov, off, far: along_, bow } = s, [strip, tail, front] = layer;
  road(s);
  const t4 = k[3] * (SETS - 1), set = Math.min(SETS - 2, t4 >> 8), open = clip(div((t4 - set * 256 - 72) * 80, 112), 0, 80), w = s.w, half = w >> 1, inv = div(LUT << 16, w), rw = div(65536, w), side = s.side; // the new paint has opened this far
  stripes(s, 0, set), stripes(s, LUT, set + 1);
  const gone = div((s.L + w * 3) * (TWIST - s.turn), TWIST);
  s.twist = s.way > 0 ? gone : s.L - gone; // how far along it has turned over
  s.parts = 0, flat(s, strip);
  wound(s, tail, at(s, s.from, A), -side, s.from, -s.face, 0), wound(s, front, at(s, s.to, A), side, s.L - s.to, s.face, s.trip < WAIT && !s.low && !s.kept ? (side * sine(s, s.trip * 2730)) >> 3 : 0);
  strip.sx = 2, strip.sy = 3, tail.sx = front.sx = 3, tail.sy = front.sy = LEAN, strip.seen = tail.seen = front.seen = 0;
  const old = PAINT[set * SET], fresh = PAINT[(set + 1) * SET];
  for (let y = -LEAN; y < H; y++) {
    const py = y * 64 + 32, ring = y & (EDGE - 1), now = ring * ROW + EDGE, e = root(open * open - (y - 64) * (y - 64)), x0 = 32 - e, x1 = 32 + e;
    if (y >= 0) for (let x = 0; x < W; x++) line[x + EDGE] = x >= x0 && x < x1 ? fresh : old, shade[x + EDGE] = 0;
    for (const l of layer) { // what lies flat, and the two rolls on top of it
      const was = l.was, on = l !== strip && (strip.seen >> ring) & 1, too = l === front && (tail.seen >> ring) & 1; // is there ribbon under it in this row, and is there a roll
      l.seen &= ~(1 << ring);
      for (let j = l.first; j < l.first + l.n; j++) {
        const p = part[j], dy = py - p.y;
        if (dy > p.R || dy < -p.R) continue;
        let lo = -99999, hi = 99999;
        if (p.roll) hi = Math.min(p.R, ((p.R * 181) >> 7) - Math.abs(dy)), lo = -hi;
        else { // where the row runs through its box
          const a = (dy * p.cy) >> 14, b = (dy * p.cx) >> 14;
          if (p.ix) { const u = ((-p.A - a) * p.ix) >> 14, v = ((p.A - a) * p.ix) >> 14; lo = Math.min(u, v), hi = Math.max(u, v); }
          if (p.iy) { const u = ((b - p.B) * p.iy) >> 14, v = ((b + p.B) * p.iy) >> 14; lo = Math.max(lo, Math.min(u, v)), hi = Math.min(hi, Math.max(u, v)); }
        }
        const from = Math.max(-EDGE, (p.x + lo - 32) >> 6), to = Math.min(W - 1, (p.x + hi + 31) >> 6);
        if (from > to) continue;
        if (!((l.seen >> ring) & 1)) was.fill(0, now - EDGE, now + W), l.seen |= 1 << ring, l.lo[ring] = from, l.hi[ring] = to;
        else l.lo[ring] = Math.min(l.lo[ring], from), l.hi[ring] = Math.max(l.hi[ring], to);
        // for each LED, how much of it is covered, how far off the middle of the ribbon it is, and how far along
        if (p.roll) { // every other LED is asked, and one between two far from the middle is halfway
          for (let x = from; x <= to + 1; x += 2) polar(s, x * 64 + 32 - p.x, dy), rr[x + EDGE] = s.r, aa[x + EDGE] = s.a;
          for (let x = from + 1; x <= to; x += 2) {
            const i = x + EDGE;
            if (rr[i - 1] < 512 || rr[i + 1] < 512) polar(s, x * 64 + 32 - p.x, dy), rr[i] = s.r, aa[i] = s.a;
            else rr[i] = (rr[i - 1] + rr[i + 1]) >> 1, aa[i] = aa[i - 1] + ((((aa[i + 1] - aa[i - 1] + 32768) & 65535) - 32768) >> 1);
          }
          for (let i = from + EDGE; i <= to + EDGE; i++) { // which wind it is on
            const r = rr[i], left = p.all - ((side * (aa[i] - p.a)) & 65535), out = ((left * w) >> 16) - r + half;
            let n = out > 0 ? (out * rw) >> 16 : 0, v = out - n * w;
            if (v >= w) v -= w, n++;
            if (left < n << 16) cov[i] = Math.min(((p.hub - r) << 2) + 128, left < 0 && on ? 255 - strip.was[now + i - EDGE] : 256), off[i] = Math.min(r, half), along_[i] = 0; // the ribbon's end, in the very middle, and under the ribbon until that has gone once round it
            else cov[i] = n ? 256 : (v << 2) + 128, off[i] = Math.max(v, 0) - half, along_[i] = left - (n << 16);
          }
        } else {
          let g1 = (from * 64 + 32 - p.tx) * p.tc + (py - p.ty) * p.ts, g2 = (p.hx - from * 64 - 32) * p.hc + (p.hy - py) * p.hs;
          const zy = p.big * p.big - (py - p.ay) * (py - p.ay);
          for (let x = from; x <= to; x++, g1 += 64 * p.tc, g2 -= 64 * p.hc) {
            const e1 = g1 >> 14, e2 = g2 >> 14, px = x * 64 + 32, i = x + EDGE;
            if (e1 < p.l1 || e2 < p.l2) { cov[i] = 0; continue; }
            let a, v;
            if (e1 < 0 && p.l1 < -64) v = ((py - p.ty) * p.tc - (px - p.tx) * p.ts) >> 14, a = half - far(s, v, e1);
            else if (e2 < 0 && p.l2 < -64) v = ((py - p.hy) * p.hc - (px - p.hx) * p.hs) >> 14, a = half - far(s, v, e2);
            else {
              if (p.big && p.big <= Q) {
                const q = clip(((((zy - (px - p.ax) * (px - p.ax)) >> p.sh) * p.inv) >> 14) + 32768, 0, 36864);
                v = (p.turn * bow[q >> 4]) >> 14;
              } else v = (((py - p.hy) * p.hc - (px - p.hx) * p.hs) >> 14) - (p.big ? (e2 * e2 * p.inv) >> 24 : 0);
              a = half - Math.abs(v);
              if (p.l1 === -64) a = Math.min(a, e1 + 32); // each arc goes on a little way under the next
              if (p.l2 === -64) a = Math.min(a, e2 + 32);
            }
            cov[i] = (a << 2) + 128, off[i] = v * side, along_[i] = p.from + e1;
          }
        }
        if (p.tm) for (let i = from + EDGE; i <= to + EDGE; i++) { // and how far the ribbon has turned over there
          const f = clip(((along_[i] - p.t0) * p.tm) >> 12, 0, 256);
          if (cov[i] <= 0 || !f) continue;
          if (f === 256) { off[i] = -off[i]; continue; }
          const c = cosine(s, f * 128), wide = (half * Math.abs(c)) >> 14;
          cov[i] = Math.min(cov[i], ((wide - Math.abs(off[i])) << 2) + 128), off[i] = c && cov[i] > 0 ? clip(div(off[i] * 16384, c), -half, half) : 0;
        }
        const slope = p.face < 0 ? -inv : inv;
        for (let x = from; x <= to; x++) {
          const i = x + EDGE, a = cov[i];
          if (a <= 0) continue;
          const had = was[now + x], tint = lut[(x >= x0 && x < x1 ? LUT : 0) + clip((off[i] * slope + (LUT << 15)) >> 16, 0, LUT - 1)], more = a >= 256 ? 256 : had && had < 255 ? Math.max(0, a - had) : a; // an edge is not laid on an edge twice
          line[x + EDGE] = mix(line[x + EDGE], tint, more), was[now + x] = Math.max(had, Math.min(a, 255)), shade[x + EDGE] = 0;
        }
      }
      if (y < 0) continue;
      const above = (y - l.sy) & (EDGE - 1), up = above * ROW + EDGE - l.sx, here = (l.seen >> ring) & 1;
      if ((l.seen >> above) & 1) for (let x = Math.max(0, l.lo[above] + l.sx), to = Math.min(W - 1, l.hi[above] + l.sx); x <= to; x++) { // its shadow, on whatever is beside it
        const a = here ? was[now + x] : 0, i = x + EDGE;
        let d = was[up + x];
        if (!d || a === 255) continue;
        d = (d * l.dark * (256 - a)) >> 16;
        if ((on && strip.was[now + x]) || (too && tail.was[now + x])) d = (d * clip(div((Math.abs(x * 64 + 32 - l.x) + Math.abs(py - l.y) - w) * 56, w), 0, 104)) >> 8; // but less on the ribbon and on the other roll, and not where the ribbon runs into this one
        if (d <= shade[i]) continue; // two shadows are no darker than one
        const c = line[i];
        line[i] = mix(c, (((c >>> 16) * 100) >> 8) << 16 | ((((c >> 8) & 255) * 110) >> 8) << 8 | (((c & 255) * 150) >> 8), d - shade[i]), shade[i] = d;
      }
    }
    if (y >= 0) for (let x = 0; x < W; x++) { const c = line[x + EDGE]; display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255); }
  }
}
