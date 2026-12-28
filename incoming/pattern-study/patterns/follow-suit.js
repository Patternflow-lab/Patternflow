// ===== Patternflow pattern =====
// Title:   Follow Suit
// Family:  followsuit
// Idea:    A deck of cards, and nothing else is allowed. The top card gets up, turns itself over and goes somewhere new, and every card under it does the same a moment later. The deck opens into a wheel, the wheel into two wheels turning against each other, then a long S down the wall that turns over where it lies, then a flight of stairs, then a deck again. Each time they have shown you their other side, and the wall has taken a new colour
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 747; what card handlers call flourishes, the fan, the spread and turning the spread over
// Round:   747
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Cards=0..4, Corners=-1..1, Paint=0..1
// Buttons: K1 tap sends the cards off to their next figure now
//
// Knob 1: how far each card is turned from the one before it, from a fan just opening to a wheel wound one and a half times round
// Knob 2: how many cards, from eight to sixty
// Knob 3: the corners, from a card cut to three of them, to a playing card, to a disc with none
// Knob 4: the paint, which the cards change into one at a time, from the top of the deck
//
// A figure is only a rule that says where card number so-and-so is and which way it faces.
// No card knows about the others. Each one goes from the old rule to the new one, and the
// lower it was in the deck the later it leaves. Everything else, the wave that runs through
// a wheel or the spread rolling over, comes out of that.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, Q = 16384, CX = 32 * 64, CY = 64 * 64, EYE = 190 * 64; // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the middle of the panel and how far off the eye is, 64ths of an LED
const HOLD = 120, MOVE = 124, LAG = 66, THROW = 1400; // ticks a figure stays and ticks the next one takes, how many the last card waits for, and how far towards you a card is thrown on the way
const WIDE = 14 * 64, TALL = 20 * 64, FACE = 232, SIDES = 12; // half a card each way, how much of it is inside the dark edge, 256ths, and the corners it is drawn with
const MANY = [8, 16, 30, 45, 60], FEW = 30, MOST = 60; // cards, at each stop of the second knob. With more than FEW a picture is made over two frames
const ORDER = [0, 1, 2, 3, 3, 4]; // the spread comes twice, so it is turned over where it lies
const LOOKS = 4, STOPS = 5, SET = 2 + STOPS, SETS = 5, PAINT = [ // the wall, the shadow on it, and the colours down the deck
  0xc8f0ff, 0x78c0f8, 0xffe010, 0xff7810, 0xff1058, 0xa010d0, 0x1848f8,
  0xff4868, 0xc81858, 0xfff8e0, 0xffe038, 0x40e0a0, 0x00a0d0, 0x2020a0,
  0xffc810, 0xf08800, 0xffffff, 0xffa0d0, 0xff3080, 0x9010b0, 0x301088,
  0x6830f0, 0x3808b0, 0xc0fff0, 0x20e0e0, 0x20a0ff, 0xff60c0, 0xffd040,

  0xffe0e8, 0xffb8cc, 0xff3060, 0xff8060, 0xffc060, 0x60d8c0, 0x3090e0,
  0x90f0d0, 0x50d8b0, 0xffffff, 0xffd0e0, 0xff80b0, 0xe040a0, 0x8020c0,
  0xffe890, 0xffc850, 0xf0ffff, 0x80e8ff, 0x30a8ff, 0x5050f0, 0x8030c0,
  0xd0c0ff, 0xa890f0, 0xffff90, 0xffb840, 0xff6080, 0xe02090, 0x701080,

  0x0050c8, 0x003090, 0x0090ff, 0x00c8f0, 0x40f0d0, 0xc0ffd0, 0xffffff,
  0x00c8d8, 0x0098c0, 0x0030a0, 0x2060ff, 0x9080ff, 0xffa0e0, 0xfff0f0,
  0xe0f8ff, 0xa0dcf8, 0x40f0c0, 0x00c0e0, 0x0080f0, 0x1040c8, 0x181880,
  0x102878, 0x081848, 0xfff060, 0xa0f080, 0x30d8b0, 0x10a0f0, 0x5070ff,

  0xff5010, 0xd02800, 0x400040, 0xa00060, 0xf02060, 0xffa020, 0xfff080,
  0xffd040, 0xffa818, 0xffffff, 0xffb060, 0xff5030, 0xc81040, 0x580838,
  0xa00838, 0x680028, 0xff4060, 0xff8040, 0xffc030, 0xfff080, 0xffffff,
  0xfff0d0, 0xffcc98, 0xffc020, 0xff7820, 0xf03040, 0xa01060, 0x401060,

  0x180840, 0x080020, 0xffff60, 0xff9020, 0xff2070, 0x9020ff, 0x20c0ff,
  0x300038, 0x100018, 0x60ffe0, 0x20a0ff, 0x7040ff, 0xff40c0, 0xffb060,
  0x002038, 0x000818, 0xffffff, 0xa0ff60, 0x10d0a0, 0x1080ff, 0x8030ff,
  0x380818, 0x180008, 0xffff90, 0xffc020, 0xff6020, 0xff1060, 0xb010a0,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const newState = () => {
  const s = {
    acc: 0, first: 1, tapped: 0, k: ints(4), want: ints(4), clock: 0, turn: 0, spin: 0, sin: ints(1026), ring: ints(SIDES * 2),
    many: 0, rest: 0, shown: 0, now: 0, at: 0, dress: 0, worn: 0, tw: 256, sides: 8, shape: ints(SIDES * 2), a: ints(6), b: ints(6), card: ints(MOST * DEEP), // the picture being made
    px: ints(SIDES), py: ints(SIDES), ix: ints(SIDES), iy: ints(SIDES), ends: [0, 1, 2, 3].map(() => ints(H * 2)), whole: { one: 0, l: 0, r: 1, top: 0, end: 0 }, face: { one: 2, l: 2, r: 3, top: 0, end: 0 },
    from: new Uint8Array(H), to: new Uint8Array(H), mask: new Uint8Array(W * H), out: new Uint32Array(W * H), seen: new Uint32Array(W * H), wall: [new Uint32Array(256), new Uint32Array(256)],
  };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  for (let i = 0; i < SIDES; i++) { const a = div(i * 65536, SIDES); s.ring[i * 2] = cosine(s, a) >> 6, s.ring[i * 2 + 1] = sine(s, a) >> 6; }
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
// where card u of the deck is in each figure: x, y, z, and how far it is rolled, pitched and turned in its own plane
function figure(s, f, u, p) {
  const c = u - 32768, tw = s.tw;
  if (f === 0) { // the deck, squared up and facing you
    const sway = sine(s, s.spin * 6);
    p[0] = -c * 7 >> 9, p[1] = -c * 9 >> 9, p[2] = 2400 + (c >> 5), p[3] = (c * tw >> 12) + (sway >> 4) - 1500, p[4] = -2600 + (sway >> 5), p[5] = 0;
  } else if (f === 1) { // a wheel
    const a = (c * tw >> 8) + s.spin * 2;
    p[0] = sine(s, a) * 1230 >> 14, p[1] = -cosine(s, a) * 1230 >> 14, p[2] = c >> 5, p[3] = a, p[4] = 0, p[5] = 0;
  } else if (f === 2) { // two wheels, one after the other, turning against each other
    const v = c < 0 ? c + 16384 : c - 16384, d = c < 0 ? 1 : -1, a = ((v * 2 * tw >> 8) + s.spin * 2) * d + (c < 0 ? 0 : 32768);
    p[0] = sine(s, a) * 800 >> 14, p[1] = (c < 0 ? 1950 : -1950) - (cosine(s, a) * 800 >> 14), p[2] = (c >> 5) - 1500, p[3] = a, p[4] = 0, p[5] = 0;
  } else if (f === 3) { // spread down the wall in a long S
    const a = ((u * tw >> 8) * 7 >> 3) + s.spin * 2;
    p[0] = sine(s, a) * 1150 >> 14, p[1] = (c * 25 >> 8) - 700, p[2] = c >> 5, p[3] = cosine(s, a) * 9500 >> 14, p[4] = 0, p[5] = 0;
  } else { // stairs
    const a = ((c * tw >> 8) * 3 >> 1) + s.spin * 4;
    p[0] = cosine(s, a) * 1000 >> 14, p[1] = (-c * 15 >> 7) + 1000, p[2] = sine(s, a) * 1000 >> 14, p[3] = 0, p[4] = 8600, p[5] = a;
  }
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.spin += 30 - clip((k[1] - 512) * 5 >> 7, 0, 15); // a lot of cards go round slower, or their edges flicker
  if (++s.clock >= HOLD + MOVE) s.clock = 0, s.turn = (s.turn + 1) % 60, s.spin &= 65535;
  if (s.tapped && s.clock >= 24) { if (s.clock < HOLD) s.clock = HOLD; s.tapped = 0; }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  // it opens with the top card just leaving the deck, turned so that the wheel it makes is seen with that card at the bottom
  if (s.first) s.first = 0, s.k.set(s.want), s.clock = HOLD - 8, s.spin = 61184 + (Math.floor(Math.random() * 4294967296) >>> 21);
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
const paint = (set, n, j) => PAINT[(set * LOOKS + n % LOOKS) * SET + j]; // colour j of look n
function cut(s) { // the outline of a card, from a triangle through a card to a disc
  const k = s.k[2], { shape } = s, f = Math.abs(k);
  let n = 0;
  for (let i = 0; i < SIDES; i++) {
    const a = div((i * 2 + 1) * 8192, 3), c = cosine(s, a), d = sine(s, a), mid = i % 3 === 1, wide = Math.abs(c) > Math.abs(d);
    if (!k && mid) continue; // a plain card has its corners taken off straight, and needs only the ends of that
    const x = (mid ? 237 : wide ? 256 : 218) * (c < 0 ? -1 : 1), y = (mid ? 241 : wide ? 226 : 256) * (d < 0 ? -1 : 1);
    let tx = c >> 6, ty = d >> 6;
    if (k < 0) ty = y, tx = x * (y + 282) >> 9, tx = (tx * 63 >> 3) + x >> 3; // the same points, slid along the sides of a triangle
    shape[n * 2] = x + ((tx - x) * f >> 8), shape[n * 2 + 1] = y + ((ty - y) * f >> 8), n++;
  }
  s.sides = n;
}
// The left and right ends, at every half of a row, of shape a with its corners at px and py, and of shape b, if there
// is one, which is the same but smaller and has them at ix and iy. Both have the same slopes, so that is worked out once.
function trace(s, n, a, b) {
  const { px, py, ix, iy } = s;
  let lo = py[0], hi = lo, low = 0, high = 0;
  for (let i = 1; i < n; i++) { const y = py[i]; if (y < lo) lo = y, low = i; if (y > hi) hi = y, high = i; }
  const top = a.top = clip((lo + 15) >> 5, 0, H * 2), end = a.end = clip((hi + 15) >> 5, 0, H * 2); // half rows whose middles are inside
  if (b) b.top = clip((iy[low] + 15) >> 5, 0, H * 2), b.end = clip((iy[high] + 15) >> 5, 0, H * 2);
  if (top >= end) return 0;
  for (let i = 0; i < n; i++) { // the sides going down are one end and the sides going up the other
    const e = i + 1 === n ? 0 : i + 1, down = py[i] < py[e] ? 1 : 0, u = down ? i : e, v = down ? e : i, y0 = py[u], j0 = Math.max(top, (y0 + 15) >> 5), j1 = Math.min(end, (py[v] + 15) >> 5);
    if (j0 >= j1) continue;
    const m = div((px[v] - px[u]) * 1024, py[v] - y0), o = s.ends[a.one + 1 - down]; // in 1024ths, across for every 64th down
    let x = px[u] * 1024 + (j0 * 32 + 16 - y0) * m;
    for (let j = j0; j < j1; j++, x += m * 32) o[j] = x >> 10;
    if (!b) continue;
    const y1 = iy[u], k0 = Math.max(b.top, (y1 + 15) >> 5), k1 = Math.min(b.end, (iy[v] + 15) >> 5), q = s.ends[b.one + 1 - down];
    x = ix[u] * 1024 + (k0 * 32 + 16 - y1) * m;
    for (let j = k0; j < k1; j++, x += m * 32) q[j] = x >> 10;
  }
  const j = (top + end) >> 1, turned = s.ends[a.one][j] > s.ends[a.one + 1][j] ? 1 : 0; // which of the two is the left
  a.l = a.one + turned, a.r = a.one + 1 - turned;
  if (b) b.l = b.one + turned, b.r = b.one + 1 - turned;
  return 1;
}
// Of every row it is known from where to where nothing more can show, and nothing is done there.
function cover(s, y, x1, x2) { // from x1 up to x2 this row is done with
  const { from, to } = s, f = from[y], t = to[y];
  if (x1 <= t && x2 >= f && t > f) from[y] = Math.min(f, x1), to[y] = Math.max(t, x2);
  else if (x2 - x1 > t - f) from[y] = x1, to[y] = x2;
}
const times = (c, f) => ((((c & 0xff00ff) * f >>> 8) & 0xff00ff) | (((c & 0xff00) * f >>> 8) & 0xff00)); // f of 256 of a colour
// Paints shape a in c behind everything so far. What shape b covers of it is painted in d. An LED is its colour so far and,
// in the top byte, how much of it is taken.
function lay(s, a, c, b, d) {
  const { out, from, to } = s, al = s.ends[a.l], ar = s.ends[a.r], bl = b && s.ends[b.l], br = b && s.ends[b.r], cx = c & 0xff00ff, cg = c & 0xff00, dx = d & 0xff00ff, dg = d & 0xff00;
  for (let y = a.top >> 1; y < (a.end + 1) >> 1; y++) {
    const j = y * 2, f = from[y], t = to[y], one = j >= a.top ? 1 : 0, two = j + 1 < a.end ? 1 : 0; // which halves of the row it is in
    const p0 = one ? al[j] : al[j + 1], q0 = one ? ar[j] : p0, p1 = two ? al[j + 1] : p0, q1 = two ? ar[j + 1] : p1;
    const x0 = Math.max(0, Math.min(p0, p1) >> 6), x3 = Math.min(W, (Math.max(q0, q1) + 63) >> 6); // it touches the LEDs from x0 up to x3
    if (x0 >= x3 || (x0 >= f && x3 <= t)) continue;
    const in0 = b && j >= b.top && j < b.end, in1 = b && j + 1 >= b.top && j + 1 < b.end, u0 = in0 ? bl[j] : 0, v0 = in0 ? br[j] : 0, u1 = in1 ? bl[j + 1] : 0, v1 = in1 ? br[j + 1] : 0;
    const w1 = in0 && in1 ? (Math.max(u0, u1) + 63) >> 6 : W, w2 = in0 && in1 ? Math.min(v0, v1) >> 6 : W; // whole LEDs of b from w1 up to w2
    for (let part = 0; part < 2; part++) { // to the left of what is done with, and to the right of it
      const start = part ? Math.max(x0, t) : x0, stop = part || t <= f ? x3 : Math.min(x3, f);
      if (part && t <= f) break;
      for (let x = start; x < stop; x++) {
        const i = y * W + x, p = out[i], taken = p >>> 24, left = 256 - taken;
        let v = 0, w = left;
        if (x < w1 || x >= w2) {
          const e = x * 64, z = e + 64;
          w = (Math.max(0, Math.min(v0, z) - Math.max(u0, e)) + Math.max(0, Math.min(v1, z) - Math.max(u1, e))) * left >> 7;
          v = Math.max(0, ((Math.max(0, Math.min(q0, z) - Math.max(p0, e)) + Math.max(0, Math.min(q1, z) - Math.max(p1, e))) * left >> 7) - w);
        }
        const sum = taken + v + w;
        out[i] = (p & 0xffffff) + ((((cx * v + dx * w) >>> 8) & 0xff00ff) | (((cg * v + dg * w) >>> 8) & 0xff00)) + (sum - (sum >> 8)) * 16777216;
      }
    }
    const x1 = Math.max(0, (Math.max(p0, p1) + 63) >> 6), x2 = Math.min(W, Math.min(q0, q1) >> 6); // whole LEDs from x1 up to x2
    if (one && two && x1 < x2) cover(s, y, x1, x2);
  }
}
function shade(s, a, dark) { // darkens the wall behind it
  const { mask, from, to } = s, al = s.ends[a.l], ar = s.ends[a.r];
  for (let y = a.top >> 1; y < (a.end + 1) >> 1; y++) {
    const j = y * 2, f = from[y], t = to[y], one = j >= a.top ? 1 : 0, two = j + 1 < a.end ? 1 : 0;
    const p0 = one ? al[j] : al[j + 1], q0 = one ? ar[j] : p0, p1 = two ? al[j + 1] : p0, q1 = two ? ar[j + 1] : p1;
    const x0 = Math.max(0, Math.min(p0, p1) >> 6), x3 = Math.min(W, (Math.max(q0, q1) + 63) >> 6);
    if (x0 >= x3 || (x0 >= f && x3 <= t)) continue;
    for (let part = 0; part < 2; part++) {
      const start = part ? Math.max(x0, t) : x0, stop = part || t <= f ? x3 : Math.min(x3, f);
      if (part && t <= f) break;
      for (let x = start; x < stop; x++) {
        const i = y * W + x, e = x * 64, z = e + 64, v = (Math.max(0, Math.min(q0, z) - Math.max(p0, e)) + Math.max(0, Math.min(q1, z) - Math.max(p1, e))) * dark >> 7;
        if (mask[i] < v) mask[i] = v;
      }
    }
    const x1 = Math.max(0, (Math.max(p0, p1) + 63) >> 6), x2 = Math.min(W, Math.min(q0, q1) >> 6);
    if (dark === 255 && one && two && x1 < x2) cover(s, y, x1, x2);
  }
}
const DEEP = 12; // what is kept of a card: where it is, its two sides, how high it has been thrown, and how large it looks from there and how that changes with nearness
function deal(s) { // puts every card where it is now
  const { a, b, card, now } = s, fa = ORDER[s.at % 6], fb = ORDER[(s.at + 1) % 6], lag = LAG - Math.max(0, FEW - s.many), fast = div(65536, MOVE - 5 - lag); // a few cards go closer together, and slower
  for (let i = 0; i < s.many; i++) {
    const u = div(i * 65536, s.many - 1), o = i * DEEP;
    let up = 0, flip = 0;
    figure(s, fa, u, a);
    if (now > 0) { // one after another, the top one first
      const w0 = clip((now * 256 - ((65536 - u) * lag >> 8)) * fast >> 16, 0, 256), w = (w0 * w0 * (768 - 2 * w0)) >> 16;
      if (w) {
        figure(s, fb, u, b);
        for (let j = 0; j < 6; j++) { let d = b[j] - a[j]; if (j > 2) d = ((d + 32768) & 65535) - 32768; a[j] += d * w >> 8; } // the short way round
        flip = w * 128, up = sine(s, flip), a[2] += up * THROW >> 14;
      }
    }
    for (let j = 0; j < 2; j++) { // turned in its own plane, turned over, tipped back and rolled
      let x = j ? -sine(s, a[5]) : cosine(s, a[5]), y = j ? cosine(s, a[5]) : sine(s, a[5]), z, v, c = cosine(s, flip), d = sine(s, flip);
      z = -x * d >> 14, x = x * c >> 14;
      c = cosine(s, a[4]), d = sine(s, a[4]), v = (y * c - z * d) >> 14, z = (y * d + z * c) >> 14, y = v;
      c = cosine(s, a[3]), d = sine(s, a[3]), v = (x * c - y * d) >> 14, y = (x * d + y * c) >> 14, x = v;
      card[o + 3 + j * 3] = x, card[o + 4 + j * 3] = y, card[o + 5 + j * 3] = z;
    }
    card[o] = a[0], card[o + 1] = a[1], card[o + 2] = a[2], card[o + 9] = up, card[o + 10] = div(EYE * 4096, EYE - a[2]), card[o + 11] = div(card[o + 10] * 1024, EYE - a[2]);
  }
}
function outline(s, o, hw, hh, shape, n, a, b) { // a card and the face inside its rim, or the spot on it, as the eye sees them
  const { card, px, py, ix, iy } = s, x = card[o], y = card[o + 1], big = card[o + 10], grow = card[o + 11], x0 = CX + (x * big >> 12), y0 = CY + (y * big >> 12);
  const ux = card[o + 3] * hw >> 14, uy = card[o + 4] * hw >> 14, uz = card[o + 5] * hw >> 14, vx = card[o + 6] * hh >> 14, vy = card[o + 7] * hh >> 14, vz = card[o + 8] * hh >> 14;
  for (let j = 0; j < n; j++) {
    const p = shape[j * 2], q = shape[j * 2 + 1], g = big + ((uz * p + vz * q >> 8) * grow >> 10);
    px[j] = CX + ((x + (ux * p + vx * q >> 8)) * g >> 12), py[j] = CY + ((y + (uy * p + vy * q >> 8)) * g >> 12);
    ix[j] = x0 + ((px[j] - x0) * FACE >> 8), iy[j] = y0 + ((py[j] - y0) * FACE >> 8);
  }
  return trace(s, n, a, b);
}
function fall(s, o, a) { // its shadow, which lies further down and to the right the further it is from the wall
  const { card, px, py, shape } = s, side = (h, x, z, by) => (h * x >> 14) + ((h * z >> 14) * by >> 8), high = card[o + 2] + 3000;
  const ux = side(WIDE, card[o + 3], card[o + 5], 60), uy = side(WIDE, card[o + 4], card[o + 5], 80), vx = side(TALL, card[o + 6], card[o + 8], 60), vy = side(TALL, card[o + 7], card[o + 8], 80);
  const x = CX + card[o] + (high * 60 >> 8), y = CY + card[o + 1] + (high * 80 >> 8);
  for (let j = 0; j < s.sides; j++) px[j] = x + (ux * shape[j * 2] + vx * shape[j * 2 + 1] >> 8), py[j] = y + (uy * shape[j * 2] + vy * shape[j * 2 + 1] >> 8);
  return trace(s, s.sides, a, null);
}
function begin(s) { // settles what the next picture is of
  const { k } = s, m = k[1] >> 8;
  s.tw = k[0] < 0 ? 256 + (k[0] * 226 >> 8) : 256 + (k[0] >> 1);
  s.rest = s.many = m > 3 ? MANY[4] : MANY[m] + ((MANY[m + 1] - MANY[m]) * (k[1] & 255) >> 8);
  s.now = s.clock - HOLD, s.at = s.turn;
  s.dress = Math.min(SETS - 2, k[3] >> 6), s.worn = clip((k[3] - s.dress * 64 - 16) * 8, 0, 256); // K4 dresses the cards one at a time, from the top
  cut(s), deal(s);
  s.mask.fill(0), s.out.fill(0), s.from.fill(0), s.to.fill(0);
}
function show(s, i) { // paints card i
  const { card, many, whole, face } = s, o = i * DEEP, u = div(i * 65536, many - 1), v = u * (STOPS - 1), t = Math.min(STOPS - 2, v >> 16), set = 65536 - u < s.worn * 257 ? s.dress + 1 : s.dress;
  let nx = (card[o + 4] * card[o + 8] - card[o + 5] * card[o + 7]) >> 14, ny = (card[o + 5] * card[o + 6] - card[o + 3] * card[o + 8]) >> 14, nz = (card[o + 3] * card[o + 7] - card[o + 4] * card[o + 6]) >> 14, n = s.at;
  if (nz < 0) nx = -nx, ny = -ny, nz = -nz, n++; // its back is dressed for the next figure
  const lit = (nz * 180 - nx * 115 - ny * 140) >> 14;
  const along = paint(set, n, 2 + (t + 2 < STOPS ? t + 2 : STOPS - 3)); // the colour two along
  let c = mix(paint(set, n, 2 + t), paint(set, n, 3 + t), Math.min(256, (v - t * 65536) >> 8));
  if (lit < 176) c = mix(c, along, clip(176 - lit, 0, 72)); // out of the light a card leans to it, and never to grey
  else c = mix(c, 0xffffff, clip((lit - 190) * 2, 0, 70));
  let gap = 1540; // how far the next card has got from this one, 64ths of an LED
  if (i + 1 < many) { const p = o + DEEP, dx = Math.abs(card[p] - card[o]), dy = Math.abs(card[p + 1] - card[o + 1]); gap = Math.max(dx, dy) + (Math.min(dx, dy) >> 1); }
  const clear = Math.min(640, gap - 900);
  if (clear > 150 && outline(s, o, clear * 13 >> 4, clear * 13 >> 4, s.ring, SIDES, face, null)) lay(s, face, paint(set, n, 2 + (u < 32768 ? STOPS - 1 : 0)), null, 0);
  const r = c >> 16, g = (c >> 8) & 255, b = c & 255, glow = (r * r * 14 + g * g * 46 + b * b * 5) >> 16; // how bright it is to the eye, up to 64
  const rim = Math.min(170, gap * 270 >> 8) * clip(16384 - card[o + 9] * 6, Math.min(16384, div(60000, glow + 4)), 16384) >> 14; // a dark edge, as far as there is room for one, and in the air only as dark as does not flicker
  if (outline(s, o, WIDE, TALL, s.shape, s.sides, whole, face)) lay(s, whole, mix(c, times(along, 64), rim), face, c);
}
function finish(s) { // the shadows, and the wall with its next colour spreading out from behind the cards
  const { card, many, face, mask, out, seen, wall } = s, wear = s.dress + (s.worn > 128 ? 1 : 0), far = Math.max(0, s.now) * 190;
  for (let i = many - 1; i >= 0; i -= 1 + div(many, 20)) { // a card high off the wall hardly shades it, and of a lot of cards a few are enough
    const dark = 255 - (card[i * DEEP + 9] >> 6);
    if (dark > 7 && fall(s, i * DEEP, face)) shade(s, face, dark);
  }
  for (let i = 0; i < 2; i++) for (let v = 0, a = paint(wear, s.at + i, 0), b = paint(wear, s.at + i, 1); v < 256; v++) wall[i][v] = mix(a, b, v);
  for (let y = 0, i = 0; y < H; y++) {
    const dy = Math.abs(y * 64 + 32 - CY), h = far > dy ? root(far * far - dy * dy) : 0, all = wall[h >= 33 * 64 ? 1 : 0];
    for (let x = 0; x < W; x++, i++) {
      const v = mask[i], c = !h || h >= 33 * 64 ? all[v] : mix(wall[0][v], wall[1][v], clip(h - Math.abs(x * 64 + 32 - CX) + 32, 0, 64) * 4);
      seen[i] = (out[i] & 0xffffff) + times(c, 256 - (out[i] >>> 24));
    }
  }
}
export function draw(display, params) {
  const s = params.st, { seen } = s;
  if (!s.rest) begin(s);
  const stop = s.shown && s.many > FEW && s.rest === s.many ? div(s.many * 2, 5) : 0;
  while (s.rest > stop) show(s, --s.rest); // the top card first, so what it covers is never painted
  if (!stop) finish(s), s.shown = 1;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) display.setPixel(x, y, (seen[i] >>> 16) & 255, (seen[i] >>> 8) & 255, seen[i] & 255);
}
