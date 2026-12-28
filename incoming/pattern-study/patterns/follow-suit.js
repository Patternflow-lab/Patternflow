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
// Knob 1: how far each card is turned from the one before it, from a fan just opening to a wheel wound nearly twice round
// Knob 2: how many cards, from five to seventy-two
// Knob 3: the corners, from a card cut to three of them, to a playing card, to a disc with none
// Knob 4: the paint. The cards change into it one at a time, from the top of the deck
//
// A figure is only a rule that says where card number so-and-so is and which way it faces.
// No card knows about the others. Each one goes from the old rule to the new one, and the
// lower it was in the deck the later it leaves. Everything else, the wave that runs through
// a wheel or the spread rolling over, comes out of that.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, Q = 16384, CX = 32 * 64, CY = 64 * 64, EYE = 190 * 64; // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the middle of the panel and how far off the eye is, 64ths of an LED
const HOLD = 120, MOVE = 106, LAG = 56, FAST = 1450, THROW = 2400; // ticks a figure stays and ticks the next one takes, how many the last card waits for, how fast a card gets there, and how far towards you it is thrown on the way
const WIDE = 14 * 64, TALL = 20 * 64, RIM = 100, SIDES = 16; // half a card each way, its light edge, and the corners it is drawn with
const MANY = [5, 12, 34, 52, 72], FEW = 34, MOST = 72; // cards, at each stop of the second knob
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
  const s = { acc: 0, first: 1, tapped: 0, k: ints(4), want: ints(4), clock: 0, n: 0, spin: 0, tw: 256, sin: ints(1026), shape: ints(SIDES * 2), a: ints(6), b: ints(6), px: ints(SIDES), py: ints(SIDES), l: ints(H * 4), r: ints(H * 4), top: 0, end: 0, card: ints(MOST * DEEP), mask: new Uint8Array(W * H), out: new Uint32Array(W * H) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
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
const at = (n) => ORDER[n % ORDER.length];
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.spin += 30;
  if (++s.clock >= HOLD + MOVE) s.clock = 0, s.n = (s.n + 1) % 60, s.spin &= 65535;
  if (s.tapped && s.clock >= 24) { if (s.clock < HOLD) s.clock = HOLD; s.tapped = 0; }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.clock = HOLD - 8, s.spin = Math.floor(Math.random() * 4294967296) >>> 16;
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
  const k = s.k[2], { shape } = s;
  for (let i = 0; i < SIDES; i++) {
    const a = (i * 2 + 1) * 2048, c = cosine(s, a), d = sine(s, a), ac = Math.abs(c), ad = Math.abs(d);
    // a card with its corners taken off
    let x = ac > 6000 ? (c < 0 ? -256 : 256) : div(c * 256, 6000), y = ad > 6000 ? (d < 0 ? -256 : 256) : div(d * 256, 6000);
    if (ac > 6000 && ad > 6000) { if (ac > ad) y = y * 226 >> 8; else x = x * 218 >> 8; }
    let tx, ty;
    if (k >= 0) tx = c >> 6, ty = d >> 6;
    else { // slide the same points along the sides of a triangle
      ty = y, tx = x * (y + 282) >> 9;
      tx = (tx * 63 >> 3) + x >> 3;
    }
    const f = Math.abs(k);
    shape[i * 2] = x + ((tx - x) * f >> 8), shape[i * 2 + 1] = y + ((ty - y) * f >> 8);
  }
}
function trace(s) { // the left and right ends of a shape at every quarter of a row
  const { px, py, l, r } = s;
  let lo = 1 << 30, hi = -(1 << 30);
  for (let i = 0; i < SIDES; i++) { if (py[i] < lo) lo = py[i]; if (py[i] > hi) hi = py[i]; }
  const top = clip((lo + 7) >> 4, 0, H * 4), end = clip((hi + 7) >> 4, 0, H * 4); // quarter rows whose middles are inside
  s.top = top, s.end = end;
  if (top >= end) return;
  for (let j = top; j < end; j++) l[j] = 1 << 28, r[j] = -(1 << 28);
  for (let i = 0; i < SIDES; i++) {
    const e = i + 1 === SIDES ? 0 : i + 1;
    let x0 = px[i], y0 = py[i], x1 = px[e], y1 = py[e];
    if (y0 > y1) { let v = x0; x0 = x1, x1 = v, v = y0, y0 = y1, y1 = v; }
    const j0 = Math.max(top, (y0 + 7) >> 4), j1 = Math.min(end, (y1 + 7) >> 4);
    if (j0 >= j1) continue;
    const m = div((x1 - x0) * 1024, y1 - y0); // in 1024ths, across for every 64th down
    let x = x0 * 1024 + (j0 * 16 + 8 - y0) * m;
    for (let j = j0; j < j1; j++, x += m * 16) { const v = x >> 10; if (v < l[j]) l[j] = v; if (v > r[j]) r[j] = v; }
  }
}
function fill(s, c, dark) { // paints what was traced, or with dark darkens the wall behind it
  const { l, r, out, mask, top, end } = s;
  for (let y = top >> 2; y < (end + 3) >> 2; y++) {
    let a = 1 << 28, b = -(1 << 28), a1 = b, b1 = a;
    const j0 = Math.max(top, y * 4), j1 = Math.min(end, y * 4 + 4), row = y * W;
    for (let j = j0; j < j1; j++) { const p = l[j], q = r[j]; if (p < a) a = p; if (p > a1) a1 = p; if (q > b) b = q; if (q < b1) b1 = q; }
    if (b <= a) continue;
    const x0 = Math.max(0, a >> 6), x3 = Math.min(W - 1, (b - 1) >> 6);
    let x1 = Math.max(x0, (a1 + 63) >> 6), x2 = Math.min(W, b1 >> 6); // whole LEDs from x1 up to x2
    if (j1 - j0 < 4 || x2 <= x1) x1 = x2 = W;
    for (let x = x0; x <= x3; x++) {
      if (x === x1) { for (; x < x2; x++) if (dark) { if (mask[row + x] < dark) mask[row + x] = dark; } else out[row + x] = c; if (x > x3) break; }
      let v = 0;
      for (let j = j0; j < j1; j++) { const p = Math.max(l[j], x * 64), q = Math.min(r[j], x * 64 + 64); if (q > p) v += q - p; }
      if (dark) { v = v * dark >> 8; if (mask[row + x] < v) mask[row + x] = v; } else if (v) out[row + x] = mix(out[row + x], c, v);
    }
  }
}
const DEEP = 10; // what is kept of a card: where it is, its two sides, and how high it has been thrown
function deal(s, N) { // puts every card where it is now
  const { a, b, card } = s, now = s.clock - HOLD, fa = at(s.n), fb = at(s.n + 1);
  for (let i = 0; i < N; i++) {
    const u = div(i * 65536, N - 1), o = i * DEEP;
    let up = 0, flip = 0;
    figure(s, fa, u, a);
    if (now > 0) { // one after another, the top one first
      const w0 = clip((now * 256 - ((65536 - u) * LAG >> 8)) * FAST >> 16, 0, 256), w = (w0 * w0 * (768 - 2 * w0)) >> 16;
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
    card[o] = a[0], card[o + 1] = a[1], card[o + 2] = a[2], card[o + 9] = up;
  }
}
export function draw(display, params) {
  const s = params.st, { k, card, shape, px, py, out, mask } = s, now = s.clock - HOLD;
  s.tw = k[0] < 0 ? 256 + (k[0] * 226 >> 8) : 256 + (k[0] * 3 >> 2);
  const m = k[1] >> 8, N = m > 3 ? MANY[4] : MANY[m] + ((MANY[m + 1] - MANY[m]) * (k[1] & 255) >> 8);
  const dress = Math.min(SETS - 2, k[3] >> 6), worn = clip((k[3] - dress * 64 - 16) * 8, 0, 256), wear = dress + (worn > 128 ? 1 : 0); // K4 dresses the cards one at a time, from the top
  cut(s), deal(s, N);
  const outline = (o, hw, hh, round, flat) => { // a card, or the spot on it, as the eye sees it or as its shadow falls
    const ux = card[o + 3] * hw >> 14, uy = card[o + 4] * hw >> 14, uz = card[o + 5] * hw >> 14, vx = card[o + 6] * hh >> 14, vy = card[o + 7] * hh >> 14, vz = card[o + 8] * hh >> 14;
    for (let j = 0; j < SIDES; j++) {
      const p = round ? cosine(s, j * 4096) >> 6 : shape[j * 2], q = round ? sine(s, j * 4096) >> 6 : shape[j * 2 + 1], x = card[o] + (ux * p + vx * q >> 8), y = card[o + 1] + (uy * p + vy * q >> 8), z = card[o + 2] + (uz * p + vz * q >> 8);
      if (flat) px[j] = CX + x + ((z + 3000) * 60 >> 8), py[j] = CY + y + ((z + 3000) * 80 >> 8);
      else { const g = div(EYE * 4096, EYE - z); px[j] = CX + (x * g >> 12), py[j] = CY + (y * g >> 12); }
    }
    trace(s);
  };
  mask.fill(0);
  for (let i = 0; i < N; i++) { const o = i * DEEP, dark = 255 - (card[o + 9] >> 6); if (dark > 7) outline(o, WIDE, TALL, 0, 1), fill(s, 0, dark); } // a card high off the wall hardly shades it
  const w0 = paint(wear, s.n, 0), d0 = paint(wear, s.n, 1), w1 = paint(wear, s.n + 1, 0), d1 = paint(wear, s.n + 1, 1), far = Math.max(0, now) * 190;
  for (let y = 0, i = 0; y < H; y++) { // the wall, and its next colour spreading out from behind the cards
    const dy = Math.abs(y * 64 + 32 - CY), h = far > dy ? root(far * far - dy * dy) : 0;
    for (let x = 0; x < W; x++, i++) { const e = clip(h - Math.abs(x * 64 + 32 - CX) + 32, 0, 64) * 4, v = mask[i]; out[i] = e < 256 ? mix(mix(w0, d0, v), mix(w1, d1, v), e) : mix(w1, d1, v); }
  }
  const rim = N > FEW ? div(112 * FEW, N) : 112;
  for (let i = 0; i < N; i++) {
    const o = i * DEEP, u = div(i * 65536, N - 1), up = card[o + 9];
    let nx = (card[o + 4] * card[o + 8] - card[o + 5] * card[o + 7]) >> 14, ny = (card[o + 5] * card[o + 6] - card[o + 3] * card[o + 8]) >> 14, nz = (card[o + 3] * card[o + 7] - card[o + 4] * card[o + 6]) >> 14;
    outline(o, WIDE, TALL, 0, 0);
    if (s.top >= s.end) continue;
    const back = nz < 0 ? 1 : 0, n = s.n + back, set = 65536 - u < worn * 257 ? dress + 1 : dress, v = u * (STOPS - 1), t = Math.min(STOPS - 2, v >> 16);
    if (back) nx = -nx, ny = -ny, nz = -nz;
    const lit = (nz * 180 - nx * 115 - ny * 140) >> 14;
    let c = mix(paint(set, n, 2 + t), paint(set, n, 3 + t), Math.min(256, (v - t * 65536) >> 8));
    if (lit < 176) c = mix(c, paint(set, n, 2 + (t + 2 < STOPS ? t + 2 : STOPS - 3)), clip(176 - lit, 0, 72)); // out of the light a card leans to the colour two along, and never to grey
    else c = mix(c, 0xffffff, clip((lit - 190) * 2, 0, 70));
    fill(s, mix(c, 0xffffff, rim * clip(16384 - up * 2, 2600, 16384) >> 14), 0);
    outline(o, WIDE - RIM, TALL - RIM, 0, 0), fill(s, c, 0);
    let clear = 640; // how far the next card has got from this one, up to ten LEDs
    if (i + 1 < N) { const p = o + DEEP, dx = Math.abs(card[p] - card[o]), dy = Math.abs(card[p + 1] - card[o + 1]); clear = clip(Math.max(dx, dy) + (Math.min(dx, dy) >> 1) - 700, 0, 640); }
    if (clear > 150) outline(o, clear * 13 >> 4, clear * 13 >> 4, 1, 0), fill(s, paint(set, n, 2 + (u < 32768 ? STOPS - 1 : 0)), 0);
  }
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const c = out[i]; display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255); }
}
