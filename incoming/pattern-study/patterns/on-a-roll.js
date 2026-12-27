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
// Buttons: K1 tap makes the ribbon bounce, and if it was lying still it starts to roll
//
// Knob 1: how far it comes undone, from two rolls side by side with the ribbon pouring from one into the other, to the whole length laid out and left there for a moment
// Knob 2: how many times it folds back across the panel, from one fat stroke to six thin ones
// Knob 3: how hard it swings from side to side, from nearly straight to bends that lie over each other
// Knob 4: the paint, each new set opening out of the middle of the panel
//
// A roll is drawn by asking each LED how far it is from the middle and which way
// round: that tells which wind it lies on and which stripe of it. What lies flat is
// forty short arcs end to end. A big roll stays in the middle of the panel and the
// rest is moved under it, so nothing sweeps past fast enough to flicker.
//
// Everything is integers, so the device copy next to this file lands on the same LED.

const W = 64, H = 128, TICK = 16667, Q = 16384, K = 40, EDGE = 8, ROW = W + EDGE, LUT = 128; // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the arcs in the road, and how far a shadow can fall
const BANDS = 5, SET = 1 + BANDS, SETS = 5, PAINT = [ // the ground, then the stripes from one edge of the ribbon to the other
  0x30b8e0, 0xfff4d8, 0xffc830, 0xff7828, 0xe82850, 0x701058,
  0x2430b0, 0xffffff, 0xffb8d0, 0xff5890, 0xd82068, 0x600848,
  0xffc030, 0xffffff, 0x70e0e0, 0x10a0c0, 0x1858b0, 0x181858,
  0xff6858, 0xfff0c0, 0x90e8b0, 0x20b098, 0x107088, 0x102858,
  0x5a1c8c, 0xfff0a0, 0xffb050, 0xff5858, 0xd02890, 0x301070,
];
const SWING = [60, 60, 84, 94, 100, 106, 110, 110], RUN = [160, 160, 230, 300, 420, 620, 900, 900]; // how far the road turns off its line, in degrees, and how many ticks it takes to roll down it, by how many times it crosses
const WAIT = 24, SHAKE = 64;
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, k: ints(4), want: ints(4), time: 0, trip: 0, late: 9999, up: 0, side: 1, face: 1, shake: 0, cross: 1024, // the road, and where on it the ribbon lies
    seg: 64, L: 2560, w: 640, from: 0, to: 0, jx: ints(K + 1), jy: ints(K + 1), jh: ints(K + 1), sin: ints(1026), arc: ints(258), hyp: ints(258), lut: ints(2 * LUT), line: ints(W), shade: ints(W), col: ints(ROW), r: 0, a: 0, out: 0, in: 0, parts: 0,
    part: Array.from({ length: K + 2 }, () => ({ roll: 0, x: 0, y: 0, R: 0, hub: 0, all: 0, a: 0, turn: 0, face: 1, big: 0, ax: 0, ay: 0, hx: 0, hy: 0, hc: 0, hs: 0, tx: 0, ty: 0, tc: 0, ts: 0 })),
    layer: Array.from({ length: 3 }, () => ({ n: 0, first: 0, seen: 0, sx: 0, sy: 0, dark: 256, x: 0, y: 0, was: new Uint8Array(ROW * EDGE) })) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i <= 257; i++) s.arc[i] = (i * (8192 + (((256 - i) * 2847) >> 8))) >> 8, s.hyp[i] = root((65536 + i * i) * 4096);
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
const winds = (l, w) => root(div(l * 4096, w) * 5215) * 8; // how many times round a length goes, 65536 to a turn
const between = (t, c) => t[c >> 8] + (((t[(c >> 8) + 1] - t[c >> 8]) * (c & 255)) >> 8);
const bounce = (s) => (sine(s, s.shake * 1024) * s.shake) >> 6;
function along(s, j, l, p) { // the point this far along arc j, which way the road heads there, and the middle of the arc
  const h = s.jh[j], turn = s.jh[j + 1] - h, x = s.jx[j], y = s.jy[j];
  p.h = h + div(turn * l, s.seg), p.R = p.ax = p.ay = 0;
  if (turn < 64 && turn > -64) { p.x = x + ((cosine(s, h) * l) >> 14), p.y = y + ((sine(s, h) * l) >> 14); return p; }
  const R = p.R = div(s.seg * 10430, turn);
  p.ax = x + ((R * cosine(s, h + Q)) >> 14), p.ay = y + ((R * sine(s, h + Q)) >> 14);
  p.x = p.ax - ((R * cosine(s, p.h + Q)) >> 14), p.y = p.ay - ((R * sine(s, p.h + Q)) >> 14);
  return p;
}
const at = (s, l, p) => { const j = clip(div(l, s.seg), 0, K - 1); return along(s, j, l - j * s.seg, p); };
const A = {}, B = {}, M = {};
function road(s) { // where it goes, corner to corner and top to bottom however many bends there are
  const { jx, jy, jh } = s, c = s.cross, k3 = s.k[2];
  let deg = between(SWING, c) * 256, x = 0, y = 0, x0 = 0, x1 = 0, y0 = 0, y1 = 0; // 256ths of a degree
  deg = (deg * (256 + ((k3 * (k3 < 0 ? 150 : 52)) >> 8))) >> 8;
  deg += (((deg * sine(s, s.time * 90)) >> 14) * 5) >> 8; // it breathes a little
  deg = Math.min(deg + div((deg >> 8) * bounce(s), 700), 118 * 256);
  const swing = div(deg * 182, 256), line = (s.up ? -Q : Q) + ((sine(s, s.time * 37) * 1500) >> 14);
  for (let j = 0; j <= K; j++) {
    jh[j] = line + s.side * ((swing * sine(s, div(j * c * 128, K))) >> 14);
    if (!j) continue;
    const h = (jh[j] + jh[j - 1]) >> 1;
    x += cosine(s, h) >> 4, y += sine(s, h) >> 4, x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y);
  }
  s.seg = Math.min(div(50 << 16, Math.max(1, x1 - x0)), div(106 << 16, Math.max(1, y1 - y0))), s.L = s.seg * K, s.w = clip(div(3700 << 12, s.L), 448, 1728); // the longer it is the thinner, so there is always as much of it
  s.to = (s.L * s.out) >> 14, s.from = (s.L * s.in) >> 14;
  jx[0] = jy[0] = x0 = x1 = y0 = y1 = 0;
  for (let j = 0; j < K; j++) { const p = along(s, j, s.seg, A); x = jx[j + 1] = p.x, y = jy[j + 1] = p.y, x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y); }
  const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
  let all = 0, gx = 0, gy = 0;
  for (let i = 0; i < 2; i++) { // laid out it lies in the middle, but as long as a roll is big that is what stays there
    const l = i ? s.from : s.L - s.to, d = i ? -s.side : s.side, r = (winds(l, s.w) * s.w) >> 16, p = at(s, i ? s.from : s.to, A), g = ease(clip((r + (s.w >> 1) - 512) * 10, 0, Q));
    all += g, gx += ((mx - p.x - d * ((cosine(s, p.h + Q) * r) >> 14)) * g) >> 6, gy += ((my - p.y - d * ((sine(s, p.h + Q) * r) >> 14)) * g) >> 6;
  }
  all = Math.max(all, Q) >> 6;
  const ox = W * 32 - mx + div(gx, all), oy = H * 32 - my + div(gy, all);
  for (let j = 0; j <= K; j++) jx[j] += ox, jy[j] += oy;
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  const d = (1 + ((s.want[1] * 5 + 512) >> 10)) * 256 - s.cross, go = div(d, 12);
  s.cross += go || clip(d, -1, 1), s.time = (s.time + 1) & 0xffffff;
  let run = between(RUN, s.cross);
  run += (run * Math.max(0, -k[0]) * 5) >> 10; // two big rolls take their time
  let lag = k[0] < 0 ? 16 + (((k[0] + 256) * (run + 14)) >> 8) : run + 30 + ((k[0] * 130) >> 8); // how long after the front the other end sets off
  if (s.shake) s.shake--;
  if (s.tapped) {
    const t = s.trip - WAIT;
    s.tapped = 0;
    if (s.shake < 8) s.shake = SHAKE;
    if (t < 0) s.trip = WAIT; else if (t >= run && t < lag) s.late = t;
  }
  lag = Math.min(lag, s.late), s.trip++;
  const t = s.trip - WAIT;
  s.out = roll(div(t * Q, run)), s.in = roll(div((t - lag) * Q, run));
  if (s.in >= Q) s.trip = s.out = s.in = 0, s.late = 9999, s.up ^= 1, s.face = -s.face; // all wound up, and back the way it came
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    const v = s.seed = Math.floor(Math.random() * 4294967296) >>> 0;
    s.first = 0, s.k.set(s.want), s.side = v & 1 ? 1 : -1, s.up = (v >>> 1) & 1, s.face = v & 4 ? 1 : -1, s.time = v >>> 12;
    s.cross = (1 + ((s.want[1] * 5 + 512) >> 10)) * 256, s.trip = WAIT + 30 + ((between(RUN, s.cross) * 3) >> 1), step(s); // it opens half wound up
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
}
function flat(s, l) { // and what lies between the two, arc by arc
  const { seg, from, to } = s;
  l.first = s.parts, l.n = 0;
  if (to <= from) return;
  for (let j = div(from, seg); j < K && j * seg < to; j++) {
    const a = Math.max(from - j * seg, 0), b = Math.min(to - j * seg, seg), t = along(s, j, a, A), h = along(s, j, b, B), m = along(s, j, (a + b) >> 1, M), q = s.part[s.parts++];
    l.n++, q.roll = 0, q.x = m.x, q.y = m.y, q.R = ((b - a) >> 1) + (s.w >> 1) + 64, q.turn = h.R, q.big = Math.abs(h.R), q.ax = h.ax, q.ay = h.ay;
    q.hx = h.x, q.hy = h.y, q.hc = cosine(s, h.h), q.hs = sine(s, h.h), q.tx = t.x, q.ty = t.y, q.tc = cosine(s, t.h), q.ts = sine(s, t.h);
  }
}
function stripes(s, to, set) { // the colours across the ribbon
  const soft = clip(div(LUT * 28, s.w), 1, 12), band = (i) => PAINT[set * SET + 1 + Math.min(i, BANDS - 1)];
  for (let i = 0; i < LUT; i++) { const b = div(i * BANDS, LUT); s.lut[to + i] = mix(band(b), band(b + 1), clip(div((i - div((b + 1) * LUT, BANDS)) * 128, soft) + 128, 0, 128)); }
}
export function draw(display, params) {
  const s = params.st, { k, lut, line, shade, col, part, layer } = s, [strip, tail, front] = layer;
  road(s);
  const t4 = k[3] * (SETS - 1), set = Math.min(SETS - 2, t4 >> 8), open = clip(div((t4 - set * 256 - 72) * 80, 112), 0, 80), w = s.w, half = w >> 1, inv = div(LUT << 16, w), side = s.side; // the new paint has opened this far
  stripes(s, 0, set), stripes(s, LUT, set + 1);
  s.parts = 0, flat(s, strip);
  wound(s, tail, at(s, s.from, A), -side, s.from, -s.face, 0), wound(s, front, at(s, s.to, A), side, s.L - s.to, s.face, s.trip < WAIT ? (side * sine(s, s.trip * 2730)) >> 3 : 0);
  strip.sx = 2, strip.sy = 3, tail.sx = front.sx = 3, tail.sy = front.sy = 5, strip.seen = tail.seen = front.seen = 0;
  const old = PAINT[set * SET], fresh = PAINT[(set + 1) * SET];
  for (let y = -EDGE; y < H; y++) {
    const py = y * 64 + 32, ring = y & (EDGE - 1), now = ring * ROW + EDGE, e = root(open * open - (y - 64) * (y - 64)), x0 = 32 - e, x1 = 32 + e;
    if (y >= 0) for (let x = 0; x < W; x++) line[x] = x >= x0 && x < x1 ? fresh : old, shade[x] = 0;
    for (const l of layer) { // what lies flat, and the two rolls on top of it
      const was = l.was;
      l.seen &= ~(1 << ring);
      for (let j = l.first; j < l.first + l.n; j++) {
        const p = part[j], dy = py - p.y;
        if (dy > p.R || dy < -p.R) continue;
        const e = root(p.R * p.R - dy * dy), from = Math.max(-EDGE, (p.x - e - 32) >> 6), to = Math.min(W - 1, (p.x + e + 31) >> 6);
        if (from > to) continue;
        if (!((l.seen >> ring) & 1)) was.fill(0, now - EDGE, now + W), l.seen |= 1 << ring;
        for (let x = from; x <= to; x++) {
          const px = x * 64 + 32;
          let a = 256, v;
          if (p.roll) { // which wind it is on, and how far across the ribbon
            polar(s, px - p.x, dy);
            const left = p.all - ((side * (s.a - p.a)) & 65535);
            let n = 0; v = ((left * w) >> 16) - s.r + half;
            while (v >= w) v -= w, n += 65536;
            if (left < n) a = clip(((p.hub - s.r) << 2) + 128, 0, 256), v = Math.min(half + s.r, w); // the ribbon's end, in the very middle
            else if (!n) { a = clip((v << 2) + 128, 0, 256); if (v < 0) v = 0; }
          } else {
            const u = ((px - p.hx) * p.hc + (py - p.hy) * p.hs) >> 14, end = Math.min(((px - p.tx) * p.tc + (py - p.ty) * p.ts) >> 14, -u) + 32; // each arc goes on a little way under the next
            if (end < -32) continue;
            v = ((py - p.hy) * p.hc - (px - p.hx) * p.hs) >> 14;
            if (p.big > 4096) v -= div(u * u, 2 * (p.turn - v));
            else if (p.big) { polar(s, px - p.ax, py - p.ay); v = p.turn < 0 ? s.r - p.big : p.big - s.r; }
            a = clip((Math.min(half - Math.abs(v), end) << 2) + 128, 0, 256), v = clip(half + v * side, 0, w);
          }
          if (!a) continue;
          let c = Math.min(LUT - 1, (v * inv) >> 16);
          if ((p.roll ? p.face : s.face) < 0) c = LUT - 1 - c;
          const had = was[now + x], tint = lut[(x >= x0 && x < x1 ? LUT : 0) + c];
          col[x + EDGE] = had && a < 256 ? mix(col[x + EDGE], tint, a) : tint, was[now + x] = Math.min(255, Math.max(had, a));
        }
      }
      if (y < 0) continue;
      const above = (y - l.sy) & (EDGE - 1), up = above * ROW + EDGE - l.sx, here = (l.seen >> ring) & 1, on = l !== strip && (strip.seen >> ring) & 1;
      if ((l.seen >> above) & 1) for (let x = 0; x < W; x++) { // its shadow, on whatever is under it
        let d = was[up + x];
        if (!d || (here && was[now + x] === 255)) continue;
        d = (d * l.dark) >> 8;
        if (on && strip.was[now + x]) d = (d * clip(div((Math.abs(x * 64 + 32 - l.x) + Math.abs(py - l.y) - w) * 128, w), 0, 256)) >> 8; // but not where the ribbon runs into the roll
        if (d <= shade[x]) continue; // two shadows are no darker than one
        const deep = d - shade[x];
        shade[x] = d;
        const c = line[x];
        line[x] = mix(c, (((c >>> 16) * 100) >> 8) << 16 | ((((c >> 8) & 255) * 110) >> 8) << 8 | (((c & 255) * 150) >> 8), deep);
      }
      if (here) for (let x = 0; x < W; x++) { const a = was[now + x]; if (a) line[x] = a === 255 ? col[x + EDGE] : mix(line[x], col[x + EDGE], a), shade[x] = 0; }
    }
    if (y >= 0) for (let x = 0; x < W; x++) { const c = line[x]; display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255); }
  }
}
