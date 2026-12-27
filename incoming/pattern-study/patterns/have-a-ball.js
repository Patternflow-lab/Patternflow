// ===== Patternflow pattern =====
// Title:   Have a Ball
// Family:  softballs
// Fabric:  pile
// Card:    ball-drop
// Idea:    Eight big soft balls come down with a crash, squash flat against each other and settle. Three and a half seconds later the panel is turned over, or so it seems, and the pile leans, stirs and pours up to the ceiling, where it settles in another order.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Cundall and Strack's discs that push each other away the more they overlap, 1979, cut where two of them meet by the line on which both are as deep, so that they look pressed together. Pattern round 732
// Round:   732
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Balls=1..8, Squash=-1..1, Colour=0..1
// Buttons: K1 tap kicks the floor, and every ball jumps. While they are still coming down it does nothing.
// Knob 1: Lean. The panel leans over: the balls roll to the left wall at one end, fall straight in the middle, and roll to the right wall at the other.
// Knob 2: Balls. How many there are, from four giants to fourteen.
// Knob 3: Squash. Hard marbles that click together at one end, jelly that sinks into itself at the other.
// Knob 4: Colour. The room behind them goes from violet through raspberry to tangerine, and the balls change so that none of them sinks into it.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 8333, MOST = 14, HUES = 5, TURN = 420; // a tick is in microseconds, 120 a second; balls at most; colours of ball; ticks between one turning over and the next
const COUNT = [4, 8, 9, 10, 11, 12, 13, 14], ROUND = [1180, 860, 815, 780, 745, 710, 670, 635], FIT = [300, 230, 330, 256, 310, 220, 280, 200]; // how many balls, how wide they are from the middle, 64ths of an LED, and how much of that each one is, 256ths
const DARK = 0x100030, SETS = [ // the ground at the top and at the foot, and five balls, each from its bright side to its far side
  { ground: [0x2a10a8, 0x7a1098], ball: [[0xfff080, 0xff9020, 0xd01058], [0xb8ffe8, 0x18c0e8, 0x2038c8], [0xffd0e0, 0xff4898, 0x8818c0], [0xf0ff80, 0x38d070, 0x007888], [0xffffff, 0xc0a8ff, 0x5838d8]] },
  { ground: [0xc01078, 0xf03068], ball: [[0xffffa0, 0xffc820, 0xe86018], [0xc8fff8, 0x20c0f0, 0x2830c0], [0xffe0ff, 0xb868ff, 0x5820c8], [0xf0ffa0, 0x40d880, 0x007890], [0xffffff, 0xe0e0ff, 0x8068e0]] },
  { ground: [0xffa010, 0xff7820], ball: [[0xffffd0, 0xffe040, 0xe08000], [0xc0f8ff, 0x18a8f0, 0x2828b0], [0xffd8f0, 0xf03898, 0x8010a0], [0xe0ffb0, 0x20c088, 0x006888], [0xffffff, 0xa088ff, 0x4820b8]] },
];
const LOW = [-256, 256, -256, 0], HIGH = [256, 2048, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(1024); // Q14, Bhaskara's rational sine
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.min(16384, Math.floor((v * 65536) / (327680 - v))); SIN[i] = q, SIN[i + 512] = -q; }
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // red and blue at once, then green
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v, from) => { let r = 0; for (let b = from; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), x: ints(MOST), y: ints(MOST), vx: ints(MOST), vy: ints(MOST), r: ints(MOST), in: ints(MOST), press: ints(MOST), seed: 0, count: 0, turn: 0, over: 0, side: 1, left: 0, rest: 0, tone: -1, ramp: ints(HUES * 64), ground: ints(H) });

const wideOf = (s) => { const k = clip(s.k[1] - 256, 0, 1792), i = k >> 8; return i < 7 ? mix(ROUND[i], ROUND[i + 1], k & 255) : ROUND[7]; };
const push = (o, v, K, D) => Math.max(0, ((o * K) >> 8) - ((v * D) >> 8)); // how hard a ball that is o deep in something is thrown back, when it is coming away at v already
function step(s) {
  const { k, x, y, vx, vy, r, press } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 4 || (d > 0 ? 1 : 0); }
  s.rest -= s.rest > 0 ? 1 : 0;
  if (--s.left <= 0) s.over = 512 - s.over, s.side = hash(s.seed + s.count++) & 1 ? 1 : -1, s.left = TURN, s.rest = Math.max(s.rest, 210);
  s.turn += clip(s.over - s.turn, -5, 5);
  const n = COUNT[(k[1] - 128) >> 8], wide = wideOf(s), g = Math.min(330, Math.floor((wide * wide) / 2568)), a = (k[0] * 220) >> 8, drag = 12 + ((Math.max(0, 860 - wide) * 3) >> 5); // small balls are light and the air holds them up, or a pile of them going by would flash
  const way = SIN[s.turn + 256], gx = (SIN[a & 1023] * g + SIN[s.turn & 511] * s.side * g) >> 14, gy = (((SIN[(a + 256) & 1023] * g) >> 14) * way) >> 14, spin = SIN[s.turn & 511] * s.side * (k[2] > 0 ? 8 - (k[2] >> 6) : 8), odd = s.left & 15; // 16ths of a 1024th of an LED, a tick, a tick. The way down swings round past one side, and they are stirred as it does
  const K = k[2] < 0 ? mix(110, 560, -k[2]) : mix(110, 34, (k[2] * (512 - k[2])) >> 8), D = k[2] < 0 ? mix(20, 48, -k[2]) : mix(20, 52, k[2]), wall = K + (K >> 1);
  for (let i = 0; i < MOST; i++) {
    const to = i < n ? (wide * FIT[i & 7]) >> 8 : 0;
    if (!r[i] && to) { // one more swells up out of nothing
      const h = hash(s.seed + s.count++);
      x[i] = (8 + (h % 48)) << 10, y[i] = (16 + ((h >>> 8) % 96)) << 10, vx[i] = vy[i] = 0, s.in[i] = 1;
    }
    r[i] += clip(to - r[i], -14, 14), press[i] -= press[i] >> 3;
  }
  for (let i = 0; i < MOST; i++) if (r[i]) for (let j = i + 1; j < MOST; j++) if (r[j]) {
    const dx = (x[j] - x[i]) >> 4, dy = (y[j] - y[i]) >> 4, R = r[i] + r[j], dd = Math.abs(dx) < R && Math.abs(dy) < R ? dx * dx + dy * dy : R * R; // 64ths of an LED
    if (dd >= R * R) continue;
    const d = Math.max(1, root(dd, 2048)), nx = Math.trunc((dx * 256) / d), ny = Math.trunc((dy * 256) / d), o = R - d;
    const f = push(o, ((vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny) >> 8, K, D), mi = (r[i] * r[i]) >> 6, mj = (r[j] * r[j]) >> 6;
    const w = Math.floor((mj * 512) / (mi + mj + 1)), fi = (f * w) >> 8, fj = (f * (512 - w)) >> 8; // the lighter one goes farther
    vx[i] -= (fi * nx) >> 8, vy[i] -= (fi * ny) >> 8, vx[j] += (fj * nx) >> 8, vy[j] += (fj * ny) >> 8, press[i] += o >> 1, press[j] += o >> 1;
  }
  for (let i = 0; i < MOST; i++) if (r[i]) {
    const air = drag + (Math.max(0, wide - r[i]) >> 4), px = x[i] >> 4, py = y[i] >> 4, L = r[i] - px, E = r[i] + px - W * 64, T = r[i] - py, F = r[i] + py - H * 64;
    if (L > 0) vx[i] += push(L, vx[i] * 2, wall, D), press[i] += L >> 1;
    if (E > 0) vx[i] -= push(E, -vx[i] * 2, wall, D), press[i] += E >> 1;
    if (T <= 0) s.in[i] = 1; // the ceiling lets a ball in once
    else if (s.in[i]) vy[i] += push(T, vy[i] * 2, wall, D), press[i] += T >> 1;
    if (F > 0) vy[i] -= push(F, -vy[i] * 2, wall, D), press[i] += F >> 1;
    vx[i] += (gx + ((((y[i] - 65536) >> 10) * spin) >> 14) + odd) >> 4, vy[i] += (gy - ((((x[i] - 32768) >> 10) * spin) >> 13) + odd) >> 4;
    vx[i] = clip(vx[i] - ((vx[i] * air + 512) >> 10), -4000, 4000), vy[i] = clip(vy[i] - ((vy[i] * air + 512) >> 10), -4000, 4000), x[i] += vx[i], y[i] += vy[i];
  }
}
function kick(s) {
  const lift = ((wideOf(s) * 300) >> 8) - 100, side = (s.k[0] * 1100) >> 8;
  for (let i = 0; i < MOST; i++) { const h = hash(s.seed + s.count++); s.vy[i] -= ((lift + (h & 255)) * SIN[s.turn + 256]) >> 14, s.vx[i] += ((h >>> 12) & 1023) - 512 - side; }
}
function paint(s) {
  const t = Math.min(511, s.k[3] * 2), A = SETS[t >> 8], B = SETS[(t >> 8) + 1], f = t & 255;
  for (let c = 0; c < HUES; c++) {
    const p = A.ball[c].map((a, i) => blend(a, B.ball[c][i], f));
    for (let i = 0; i < 64; i++) s.ramp[c * 64 + i] = i < 28 ? blend(p[0], p[1], Math.floor((i * 256) / 28)) : blend(p[1], p[2], Math.floor(((i - 28) * 256) / 36));
  }
  const a = blend(A.ground[0], B.ground[0], f), b = blend(A.ground[1], B.ground[1], f);
  for (let y = 0; y < H; y++) s.ground[y] = blend(a, b, y * 2);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { // they hang all the way up the panel and beyond, and drop
    s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.left = TURN, s.rest = 100;
    const n = COUNT[(s.k[1] - 128) >> 8], wide = wideOf(s);
    for (let i = 0; i < n; i++) s.r[i] = (wide * FIT[i & 7]) >> 8, s.x[i] = (12 + (hash(s.seed + s.count++) % 40)) << 10, s.y[i] = (114 - Math.floor((i * (200 - n * 4)) / n)) << 10;
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) kick(s), s.rest = 144, s.left = Math.max(s.left, 180); // they have to come down before they can jump again, or before the panel turns over
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const deep = ints(W), next = ints(W), who = ints(W), edge = ints(W), shade = ints(W); // one row of LEDs: how deep each is in the ball it is deepest in, and in the one after that, which ball, how far inside its rim, 64ths of an LED, and the shadow there
const wr = ints(MOST), inv = ints(MOST), rim = ints(MOST), seam = ints(MOST), high = ints(MOST);
export function draw(display, params) {
  const s = params.st, { x: X, y: Y, r: R, ramp } = s;
  if (s.tone !== s.k[3]) s.tone = s.k[3], paint(s);
  for (let i = 0; i < MOST; i++) if (R[i]) wr[i] = R[i] + Math.min(150, s.press[i] >> 2), inv[i] = Math.floor(1048576 / wr[i]), rim[i] = Math.floor(524288 / wr[i]), seam[i] = Math.floor(136533 / wr[i]); // a ball that is squeezed swells
  for (let y = 0; y < H; y++) {
    const cy = y * 64 + 32;
    deep.fill(0), next.fill(0), who.fill(-1), shade.fill(0);
    for (let i = 0; i < MOST; i++) if (R[i]) {
      const r = wr[i] + 32, cx = X[i] >> 4, dy = cy - (Y[i] >> 4);
      if (dy < r && dy > -r) {
        const b = ((dy * inv[i]) >> 14) + 28;
        high[i] = b * b; // how far below its bright spot this row is, squared
        const e = r * r - dy * dy, h = root(e, 1024), z = Math.min(W - 1, (cx + h) >> 6);
        for (let q = Math.max(0, (cx - h) >> 6); q <= z; q++) {
          const dx = q * 64 + 32 - cx, p = (e - dx * dx) >> 6;
          if (p > deep[q]) next[q] = deep[q], deep[q] = p, who[q] = i;
          else if (p > next[q]) next[q] = p;
        }
      }
    }
    let from = W, to = -1; // the LEDs the ground can be seen at
    for (let q = 0; q < W; q++) { edge[q] = who[q] < 0 ? 0 : (deep[q] * rim[who[q]]) >> 14; if (edge[q] < 64) from = Math.min(from, q), to = q; }
    if (to >= 0) for (let i = 0; i < MOST; i++) if (R[i]) {
      const g = wr[i] + 232, sx = (X[i] >> 4) + 210, sy = cy - (Y[i] >> 4) - 330, e = g * g - sy * sy;
      if (e > 0) for (let q = Math.max(from, (sx - g) >> 6), z = Math.min(to, (sx + g) >> 6); q <= z; q++) { const dx = q * 64 + 32 - sx, p = (e - dx * dx) >> 11; if (p > shade[q]) shade[q] = p; }
    }
    for (let q = 0; q < W; q++) {
      const i = who[q], n = edge[q];
      let v = 0;
      if (n < 64) v = shade[q] ? blend(s.ground[y], DARK, (Math.min(256, shade[q]) * 150) >> 8) : s.ground[y];
      if (i >= 0) {
        const a = (((q * 64 + 32 - (X[i] >> 4)) * inv[i]) >> 14) + 22, d = a * a + high[i]; // from the bright spot up and to the left, 64ths of the ball
        let t = (d * 7) >> 8;
        if (n < 200 && t > 120) t -= ((200 - n) * (t - 120)) >> 8; // some light comes round the far side
        let c = ramp[(i % HUES) * 64 + (clip(t, 0, 255) >> 2)];
        if (d < 104) c = blend(c, 0xffffff, (26 - (d >> 2)) * 7);
        const gap = deep[q] - next[q];
        if (next[q] && gap < wr[i] * 3) c = blend(c, DARK, 100 - ((gap * seam[i]) >> 12)); // and it is dark where two are pressed together
        v = n < 64 ? blend(v, c, n * 4) : c;
      }
      display.setPixel(q, y, (v >> 16) & 255, (v >> 8) & 255, v & 255);
    }
  }
}
