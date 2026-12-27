// ===== Patternflow pattern =====
// Title:   Hidden Depths
// Family:  hiddendepths
// Idea:    A flat flower print, three colours of flower in rows. Then the eye tips over, and every flower turns out to be the end of a long fluted column that was standing straight up at it all along, each of its own height. The eye goes round them while the columns rise and sink, new paint climbs each one from its foot, and when the eye is overhead again there is nothing to see but a flat print, in other colours
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 746; two old pieces drawn by lot and put together, a cloud that looks like nothing until it is turned the right way from round 60's RANDU Planes, and the sliced canes with a flower running all through them from round 20's Millefiori
// Round:   746
// ===============================
// @matrix 64x128
// @knobs Petals=-1..1, Depth=0..4, Twist=-1..1, Paint=0..1
// Buttons: K1 tap throws the eye over to the other side
//
// Knob 1: how many petals, from three to nine. A flower shuts and opens again with the new number
// Knob 2: how long the columns are, from biscuits to columns longer than the panel is wide
// Knob 3: how they are twisted, to the left or to the right. The petals bend with it, and a twisted column turns as it rises
// Knob 4: the paint, changed one flower at a time
//
// The feet of the columns never move. How far the eye is tipped is a length and a direction,
// and a point on a column is moved that way by as much of the length as it is high up. So an
// LED looks down a straight line, and what it sees is the first thing on that line: a flower,
// or the side of a column, found by going down the line an LED at a time from where it enters
// the column's round to where it is inside the petals. The columns stand clear of each other,
// so the one whose foot is furthest back the way the eye has gone is always in front.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, MOST = 110; // a tick is in microseconds, 60 a second; columns at most
const GAP = 50 * 64, ROW = 2771, R = 25 * 64, EYE = 420; // from flower to flower and from row to row, how far a petal reaches and how big the middle is, 64ths of an LED
const DEEP = [80, 200, 420, 700, 1050]; // how much further off the ground is than the flowers, 256ths, at each stop of the second knob
const PAINT = [ // four sets: the ground, what the feet stand in, and for three flowers the petals, the middle and the side of the column
  0x120a40, 0x0c0630, 0xff2a84, 0xffd84a, 0x8a1498, 0xffc814, 0xe83a20, 0xd83c30, 0x20d4e4, 0xfff4d0, 0x2450d8,
  0x06363c, 0x04262c, 0xff5438, 0xffe27a, 0xa01858, 0xfff0d0, 0xff8a20, 0x2c9c98, 0xffa8c4, 0xc02868, 0xa03c98,
  0xffe2cc, 0x30104c, 0xe41c3c, 0xffd23a, 0x9c1454, 0x1c50e0, 0xffffff, 0x2030a0, 0x0c9068, 0xffd23a, 0x085c5c,
  0x080318, 0x080318, 0x7438ff, 0x58f8ff, 0x3010a0, 0x18c0ff, 0xffffff, 0x1440b0, 0xff48b8, 0xfff080, 0x7c1490,
];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const over = (a, b) => Math.trunc(a / b);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const half = (i) => { const v = i * (2048 - i); return Math.floor((v * 65536) / (5242880 - v)); }; // Bhaskara's sine, Q14, half a turn in 2048
const sine = (a) => ((a &= 4095) < 2048 ? half(a) : -half(a - 2048));
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
const ease = (t) => (((t * t) >> 12) * (12288 - 2 * t)) >> 12; // 0 to 4096 and the same back, slow at both ends
const ints = (n) => new Int32Array(n);

const ATN = ints(257), SEC = ints(257), CHORD = ints(104), ANG = new Uint8Array(52 * 52), FAR = new Uint8Array(52 * 52), LITE = ints(256), FOG = ints(257); // the angle and the length of a slope of so many 256ths; half the round's width so far from its middle; the same for every half LED of a quarter of the round, a column's round is walked through on those; and how much light a side that faces that way gets
const SIDE = new Uint32Array(12 * 64), FACE = new Uint32Array(12 * 32);
function make() {
  for (let t = 0, a = 0; t <= 256; t++) {
    while (a < 512 && sine(a) * 256 < t * sine(a + 1024)) a++;
    ATN[t] = a, SEC[t] = root((65536 + t * t) * 256);
  }
  for (let i = 0; i < 104; i++) CHORD[i] = i * 16 < R ? root(R * R - i * i * 256) : 0;
  for (let j = 0; j < 52; j++) for (let i = 0; i < 52; i++) {
    const x = i * 2 + 1, y = j * 2 + 1, m = Math.max(x, y), t = over(Math.min(x, y) * 256, m);
    ANG[j * 52 + i] = (y > x ? 1024 - ATN[t] : ATN[t]) >> 2, FAR[j * 52 + i] = Math.min(255, (m * SEC[t]) >> 11); // 8ths of an LED
  }
  for (let i = 0; i < 256; i++) LITE[i] = 128 + ((sine(i * 16 + 1024) * 127) >> 14);
  for (let i = 0; i < 257; i++) FOG[i] = 256 - (((256 - i) * (256 - i)) >> 8);
  for (let q = 0; q < 12; q++) {
    const set = over(q, 3) * 11, c = set + 2 + (q % 3) * 3, deep = PAINT[set + 1], petal = PAINT[c], side = PAINT[c + 2];
    for (let i = 0; i < 64; i++) SIDE[q * 64 + i] = i < 34 ? blend(deep, side, over(i * 256, 34)) : blend(side, petal, over((i - 34) * 190, 29));
    for (let i = 0; i < 32; i++) FACE[q * 32 + i] = blend(side, petal, 150 + over(i * 106, 31));
  }
}

const FLAT = 0, OUT = 1, ROUND = 2, BACK = 3;
const TIME = [16, 54, 190, 44];
const newState = () => ({ acc: 0, first: 1, seed: 0, k: ints(4), want: ints(4), t: 0, mode: FLAT, at: 0, act: 0, tip: 0, from: 0, turn: 0, from2: 0, by: 1700, near: 256, wait: 999,
  petals: 5, shut: 0, ink: 0, rise: 999, how: 1, was: 1, mix: 256,
  key: ints(MOST), x: ints(MOST), y: ints(MOST), sunk: ints(MOST), spin: ints(MOST), c0: ints(MOST), c1: ints(MOST), up: ints(MOST), aa: ints(MOST), xa: ints(MOST), xb: ints(MOST), ya: ints(MOST), yb: ints(MOST) });
const count = (s) => 5 + ((s.k[0] * (s.k[0] < 0 ? 2 : 4) + 128) >> 8);
function begin(s, mode) { s.mode = mode, s.at = 0, s.from = s.tip, s.from2 = s.turn; }
function lean(s) { // another way to stand
  const r = hash(s.seed + s.act * 7 + 3);
  s.was = s.how, s.how = (s.how + 1 + (r & 1)) & 3, s.mix = 0, s.act++;
  s.by = ((r >>> 4) & 1 ? 1 : -1) * (1500 + ((r >>> 8) & 1023));
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.t++, s.at++;
  if (s.wait < 999) s.wait++;
  if (s.mix < 256) s.mix += 4;
  if (s.rise < 999) s.rise++;
  const n = count(s);
  if (n !== s.petals) { s.shut += 16; if (s.shut >= 256) s.petals = n; } else if (s.shut) s.shut -= 16;
  const e = ease(over(Math.min(s.at, TIME[s.mode]) * 4096, TIME[s.mode]));
  if (s.mode === OUT) s.tip = s.from + (((4096 - s.from) * e) >> 12);
  else if (s.mode === BACK) s.tip = (s.from * (4096 - e)) >> 12;
  else if (s.mode === ROUND) s.turn = s.from2 + ((s.by * e) >> 12), s.near = 256 - ((half(e >> 1 & 2047) * 190) >> 14);
  if (s.at < TIME[s.mode]) return;
  if (s.mode === FLAT) { if (s.act) s.turn = hash(s.seed + s.act) & 4095; lean(s); begin(s, OUT); }
  else if (s.mode === BACK) begin(s, FLAT);
  else if (s.mode === ROUND) begin(s, BACK);
  else { if (s.rise > 150) s.rise = 0, s.ink = (s.ink + 1) % 3; begin(s, ROUND); }
}
export function setup(params) { make(); params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.petals = count(s), s.at = 8, s.turn = 3300;
  if (input && input.btnPressed && input.btnPressed[0] && s.wait > 50) { s.wait = 0; if (s.mode === FLAT || s.mode === BACK) lean(s), begin(s, OUT); else begin(s, BACK); }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const REACH = ints(256), SLOPE = ints(256), FALL = ints(256); // round one petal: how far it reaches, which way its edge faces and how much nearer the edge is than it looks along the ray
const row = new Uint32Array(W), left = ints(W);
function petals(s) {
  const n = s.petals, deep = (108 * (256 - s.shut)) >> 8;
  for (let i = 0; i < 256; i++) { const c = Math.abs(sine(i * 8 + 1024)), q = root(c << 14); REACH[i] = 256 - ((deep * (16384 - ((c + q) >> 1))) >> 14); }
  for (let i = 0; i < 256; i++) {
    const d = (REACH[(i + 2) & 255] - REACH[(i - 2) & 255]) * n * 10, a = Math.abs(d), b = REACH[i], m = Math.max(a, b), t = over(Math.min(a, b) * 256, m), g = a > b ? 1024 - ATN[t] : ATN[t]; // four steps are a 64th of a turn over n
    SLOPE[i] = d < 0 ? g : -g, FALL[i] = sine(g + 1024) >> 6;
  }
}
function high(s, how, i, j, c) { // how far down a flower has gone, 256ths of the way to the ground
  if (how === 0) return 84 + ((sine(s.t * 24 - i * 700 - j * 900) * 84) >> 14);
  if (how === 1) return c === s.act % 3 ? 0 : 118 + ((sine(s.t * 20 + i * 900 + c * 1500) * 40) >> 14);
  if (how === 2) return 90 + ((sine(j * 640 + s.t * 18) * 90) >> 14);
  return 88 + ((sine(s.t * 24 + (hash(i * 73 + j * 1031) & 4095)) * 88) >> 14);
}
export function draw(display, params) {
  const s = params.st, kk = s.k[1], ki = Math.min(3, kk >> 8), full = DEEP[ki] + (((DEEP[ki + 1] - DEEP[ki]) * (kk - ki * 256)) >> 8);
  petals(s);
  const z = (full * s.tip) >> 12, vx = 2048 + ((sine(s.turn + 1024) * 11 * s.near) >> 14), vy = 4096 + ((sine(s.turn) * 20 * s.near) >> 14); // the ground is this much further off, and the place it goes down towards
  const wind = (s.k[2] * full * 5) >> 8, bend = s.k[2] * 940, np = s.petals; // how far round a column is wound from top to foot, and a petal from middle to tip
  const kp = (Math.max(0, s.k[3] - 16) * 205) >> 6, gs = Math.min(2, kp >> 8), ground = blend(PAINT[gs * 11], PAINT[gs * 11 + 11], kp - gs * 256);
  let n = 0;
  const reach = 256 + ((z * 160) >> 8);
  for (let j = -9; j <= 9; j++) for (let i = -7; i <= 9; i++) {
    const x = i * GAP + (j & 1 ? GAP >> 1 : 0), y = 4096 + j * ROW, id = hash(i * 73 + j * 1031), c = (((i - (j >> 1) - j) % 3) + 3) % 3;
    const h = high(s, s.how, i, j, c), h0 = s.mix < 256 ? high(s, s.was, i, j, c) : h, down = clip(h0 + (((h - h0) * s.mix) >> 8), 0, 240);
    const at = 256 + ((z * down) >> 8), foot = Math.max(at, reach), rx = x - vx, ry = y - vy;
    const xt = vx + over(rx * 256, at), yt = vy + over(ry * 256, at), rt = over(R * 256, at) + 32, xf = vx + over(rx * 256, foot), yf = vy + over(ry * 256, foot), rf = over(R * 256, foot) + 32;
    const xa = Math.min(xt - rt, xf - rf), xb = Math.max(xt + rt, xf + rf), ya = Math.min(yt - rt, yf - rf), yb = Math.max(yt + rt, yf + rf);
    if (xb < 0 || xa > 4096 || yb < 0 || ya > 8192 || n >= MOST) continue;
    const key = root((rx * rx + ry * ry) >> 2), set = ((kp + (id & 255)) >> 8) * 3;
    let q = n++;
    for (; q && s.key[q - 1] > key; q--) for (const a of [s.key, s.x, s.y, s.sunk, s.spin, s.c0, s.c1, s.up, s.aa, s.xa, s.xb, s.ya, s.yb]) a[q] = a[q - 1];
    s.key[q] = key, s.x[q] = x, s.y[q] = y, s.sunk[q] = down, s.spin[q] = ((id >>> 8) & 4095) + (j & 1 ? s.t : -s.t) * 4, s.c0[q] = set + ((c + s.ink + 2) % 3), s.c1[q] = set + ((c + s.ink) % 3), s.aa[q] = over(262144, at);
    s.up[q] = s.rise > 150 ? 999 : over(Math.max(0, s.rise - ((id >>> 20) & 31)) * 256, 86), s.xa[q] = Math.max(0, xa >> 6), s.xb[q] = Math.min(W - 1, xb >> 6), s.ya[q] = ya >> 6, s.yb[q] = yb >> 6;
  }
  for (let y = 0; y < H; y++) {
    const Y = y * 64 + 32;
    row.fill(0), left.fill(256);
    let open = W;
    for (let x = 0; x < W; x++) {
      const X = x * 64 + 32, ex = X - vx, ey = Y - vy, mm = Math.max(Math.abs(ex), Math.abs(ey), 1), tt = over(Math.min(Math.abs(ex), Math.abs(ey)) * 256, mm), dist = Math.max(1, (mm * SEC[tt]) >> 12);
      const ux = over(ex * 16384, dist), uy = over(ey * 16384, dist), len = (dist * z) >> 8, inv = len > 31 ? over(1048576, len) : 0; // which way the line of sight runs over the ground, and how far it has gone when it gets there
      let turn = Math.abs(ey) > Math.abs(ex) ? 1024 - ATN[tt] : ATN[tt];
      if (ex < 0) turn = 2048 - turn;
      if (ey < 0) turn = -turn;
      let rem = 256, out = 0;
      for (let q = 0; q < n; q++) {
        if (x < s.xa[q] || x > s.xb[q] || y < s.ya[q] || y > s.yb[q]) continue;
        const px = X - s.x[q], py = Y - s.y[q], w = (py * ux - px * uy) >> 14, aw = Math.abs(w);
        if (aw >= R + 32) continue;
        const sa = (px * ux + py * uy) >> 14, down = s.sunk[q], l = (len * down) >> 8, sl = sa + l, spin = s.spin[q], c0 = s.c0[q], c1 = s.c1[q], up = s.up[q];
        if (Math.abs(sl) < R + 32) { // the flower
          const ax = Math.abs(sl), m = Math.max(ax, aw, 1), t = over(Math.min(ax, aw) * 256, m), d = (m * SEC[t]) >> 12;
          if (d < R + 32) {
            let g = aw > ax ? 1024 - ATN[t] : ATN[t];
            if (sl < 0) g = 2048 - g;
            if (w < 0) g = -g;
            g += turn;
            const f = (((g + spin - ((wind * down) >> 8) + ((bend * d) >> 18)) * np) >> 4) & 255, e = ((((R * REACH[f]) >> 8) - d) * FALL[f]) >> 8, v = clip(((e * s.aa[q]) >> 8) + 128, 0, 256);
            if (v > 0) {
              const c = up > 256 - down + (d >> 4) ? c1 : c0, set = over(c, 3), at = set * 11 + 2 + (c - set * 3) * 3;
              let col = FACE[c * 32 + clip(((d - EYE) >> 4) - ((256 - REACH[f]) >> 4), 0, 31)];
              if (d < EYE + 64) col = blend(PAINT[at + 1], col, clip((((d - EYE) * s.aa[q]) >> 8) + 128, 0, 256));
              const fog = (FOG[down] * Math.min(256, z)) >> 8;
              col = blend(col, PAINT[at + 2], Math.min(190, fog * 2));
              if (fog > 128) col = blend(col, PAINT[set * 11 + 1], fog * 2 - 256);
              const k = (v * rem) >> 8;
              out += blend(0, col, k), rem = rem - k < 6 ? 0 : rem - k;
              if (!rem) break;
            }
          }
        }
        if (!inv || aw >= R) continue;
        const ch = CHORD[aw >> 4], d1 = Math.min(len, ch - sa), jw = (aw >> 5) * 52;
        let hit = 0;
        for (let d = Math.max(l, -ch - sa); d < d1; d += 64) { // down the column's side
          const zz = sa + d, o = jw + (Math.abs(zz) >> 5), r = FAR[o], down_ = (d * inv) >> 12;
          let g = ANG[o] * 4;
          if (zz < 0) g = 2048 - g;
          if (w < 0) g = -g;
          g += turn;
          const f = (((g + spin - ((down_ * wind) >> 8) + ((bend * r) >> 15)) * np) >> 4) & 255;
          if (r * 8 >= (R * REACH[f]) >> 8) continue;
          const hi = 256 - down_, li = LITE[((g + SLOPE[f] + 1434) >> 4) & 255];
          const tone = ((((256 - FOG[down_]) * (60 + li)) >> 10)) - (d - l < 512 ? (512 - d + l) >> 5 : 0);
          out += blend(0, SIDE[(up > hi ? c1 : c0) * 64 + clip(tone, 0, 63)], rem), rem = 0, hit = 1;
          break;
        }
        if (hit) break;
      }
      if (rem) out += blend(0, z ? blend(ground, PAINT[gs * 11 + 1], Math.min(256, z)) : ground, rem);
      display.setPixel(x, y, out >> 16, (out >> 8) & 255, out & 255);
    }
  }
}
