// ===== Patternflow pattern =====
// Title:   Hidden Depths
// Family:  hiddendepths
// Idea:    A flat flower print, three colours of flower in rows. Then the ground drops away behind it, and every flower turns out to be the end of a long fluted column that was coming straight at you all along. The columns rise and sink while the eye goes round them, new paint climbs each one from its foot and opens inside the flower, and when the ground comes back up there is nothing to see but a flat print, in other colours
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 746; two old pieces drawn by lot and put together, a cloud that looks like nothing until it is turned the right way from round 60's RANDU Planes, and the sliced canes with a flower running all through them from round 20's Millefiori
// Round:   746
// ===============================
// @matrix 64x128
// @knobs Petals=-1..1, Depth=0..4, Twist=-1..1, Paint=0..1
// Buttons: K1 tap drops the ground away at once, or brings it back up
//
// Knob 1: how many petals, from three to nine. A flower shuts and opens again with the new number
// Knob 2: how far down the ground goes, from a finger's width to a shaft with the walls of columns closing round it
// Knob 3: how the columns are twisted, to the left or to the right. The petals bend with it
// Knob 4: the paint, changed one flower at a time
//
// A column runs straight away from the eye, so everything on it is on a line towards one
// place in the picture, the one the ground goes down to. Lines of sight are drawn from there
// like spokes, 448 of them. The flower is drawn once, and a table made from it says where a
// line that passes so far from its middle goes in and comes out. Each spoke looks that up for
// each column it runs into and notes which one is in front at every step, and then an LED has
// only to ask the spoke it lies on.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, MOST = 80; // a tick is in microseconds, 60 a second; columns at most
const GAP = 64 * 64, ROW = 3547, R = 25 * 64, EYE = 420; // from flower to flower and from row to row, how far a petal reaches and how big the middle is, 64ths of an LED
const DEEP = [80, 200, 420, 660, 960]; // how much further off the ground is than the flowers, 256ths, at each stop of the second knob
const PAINT = [ // four sets: the ground, what the feet stand in, and for three flowers the petals, the middle, and the column in the shade and in the light
  0x140a48, 0x160a4c, 0xff2a84, 0xffd84a, 0x7a18b0, 0xb838e0, 0xffc814, 0xe83a20, 0xa80c5c, 0xf0307c, 0x20d4e4, 0xfff4d0, 0x2040c8, 0x2c84f0,
  0x06363c, 0x06303c, 0xff5438, 0xffe27a, 0x7c1460, 0xc42c6c, 0xfff0d0, 0xff8a20, 0x107880, 0x34b8a8, 0xffa8c4, 0xc02868, 0x64309c, 0xa85cd0,
  0xffe2cc, 0x340e58, 0xe41c3c, 0xffd23a, 0x7c1068, 0xc01c70, 0x1c50e0, 0xffffff, 0x2c1c94, 0x3c58e8, 0x0c9068, 0xffd23a, 0x04485c, 0x0c8c90,
  0x080318, 0x10062c, 0x7438ff, 0x58f8ff, 0x24108c, 0x3c40e8, 0x18c0ff, 0xffffff, 0x103c9c, 0x1484d0, 0xff48b8, 0xfff080, 0x6c1488, 0xb42cc0,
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

const G = 118, ATN = ints(257), SEC = ints(257), CHORD = ints(26), LITE = ints(768), FOG = ints(257); // the angle and the length of a slope of so many 256ths; half the round's width so far from its middle; how much light a side that faces that way gets; how dark it is so far down
const SIDE = new Uint32Array(12 * 64), FACE = new Uint32Array(12 * 16);
// The lines of sight run out from the eye like spokes, 80 to the left and to the right, 144 up and down.
const KX = 40, KY = 72, SPOKES = 4 * KX + 4 * KY, MANY = 12, STEPS = 148, LOW = 160; // columns at most on a spoke; LEDs at most along it; how far down anything is seen, 256ths
const COS = ints(SPOKES), SIN = ints(SPOKES), LONG = ints(SPOKES), DIR = ints(SPOKES), AWAY = ints(SPOKES); // which way each runs, how much of it is across or down, whichever is more, its angle, and one over how much it leans, 256ths
function make() {
  for (let t = 0, a = 0; t <= 256; t++) {
    while (a < 512 && sine(a) * 256 < t * sine(a + 1024)) a++;
    ATN[t] = a, SEC[t] = root((65536 + t * t) * 256);
  }
  for (let i = 0; i < 26; i++) CHORD[i] = i * 64 < R ? root(R * R - i * i * 4096) : 0;
  for (let i = 0; i < 768; i++) LITE[i] = i < 512 ? 128 + ((sine(i * 16 + 1434) * 127) >> 14) : 24;
  for (let i = 0; i < 257; i++) FOG[i] = Math.min(256, ((i + 768 - (((256 - i) * (256 - i) * 3) >> 8)) >> 2) + Math.max(0, i - 130) * 2);
  for (let q = 0; q < 12; q++) {
    const set = over(q, 3) * 14, c = set + 2 + (q % 3) * 4, deep = PAINT[set + 1];
    for (let i = 0; i < 64; i++) SIDE[q * 64 + i] = i < 28 ? blend(deep, PAINT[c + 2], over(i * 256, 28)) : i < 52 ? blend(PAINT[c + 2], PAINT[c + 3], over((i - 28) * 256, 24)) : blend(PAINT[c + 3], 0xffffff, (i - 52) * 7);
    for (let i = 0; i < 16; i++) FACE[q * 16 + i] = blend(PAINT[c + 3], PAINT[c], 120 + over(i * 136, 15));
  }
  for (let j = 0, o = 0; j < 59; j++) for (let i = 0; i < 59; i++, o++) {
    const x = i * 32 + 16, y = j * 32 + 16, m = Math.max(x, y), t = over(Math.min(x, y) * 256, m);
    FAR[o] = (m * SEC[t]) >> 12, TURN[o] = y > x ? 1024 - ATN[t] : ATN[t];
  }
  for (let i = 0; i < SPOKES; i++) {
    const side = i < 2 * KX ? 0 : i < 2 * KX + 2 * KY ? 1 : i < 4 * KX + 2 * KY ? 2 : 3, k = side & 1 ? KY : KX, m = i - (side > 2 ? 4 * KX + 2 * KY : side > 1 ? 2 * KX + 2 * KY : side ? 2 * KX : 0) - k, s = over((2 * m + 1) * 8192, k), l = root(268435456 + s * s), f = over(268435456, l), g = (s * f) >> 14;
    const turn = ATN[Math.abs(s) >> 6] * (s < 0 ? -1 : 1);
    LONG[i] = f, AWAY[i] = over(4194304, Math.abs(s)), DIR[i] = (side * 1024 + turn) & 4095;
    COS[i] = side === 0 ? f : side === 1 ? -g : side === 2 ? -f : g, SIN[i] = side === 0 ? g : side === 1 ? f : side === 2 ? -g : -f;
  }
}
const spoke = (x, y) => (Math.abs(x) > Math.abs(y) ? (x > 0 ? KX : 3 * KX + 2 * KY) + Math.floor(over(y * 1024, x) * KX / 1024) : y > 0 ? 2 * KX + KY + Math.floor(over(x * -1024, y) * KY / 1024) : 4 * KX + 3 * KY + Math.floor(over(x * 1024, -y) * KY / 1024)) % SPOKES; // which spoke a place is on

const FAR = ints(59 * 59), TURN = ints(59 * 59); // how far a cell of the drawn flower is from the middle, and at what angle, for a quarter of it
const REACH = ints(256), SLOPE = ints(256), FALL = ints(256); // round one petal: how far it reaches, which way its edge faces and how much nearer the edge is than it looks along the ray
const RX = ints(160), RY = ints(160), RF = ints(160), MET = ints(50), ON = ints(50 * 24); // the edge of the flower, point by point, and what each line has met of it
const NO = 9999, CELLS = 3200;
function bloom(s) { // draw the flower they all have, when a knob has changed it
  const n = s.petals, deep = (108 * (256 - s.shut)) >> 8, twist = s.k[2] & ~7, bend = twist * 940, now = n * 1048576 + s.shut * 1024 + twist;
  if (now === s.drawn) return;
  s.drawn = now;
  const { edge, tone, into, out, face } = s;
  for (let i = 0; i < 256; i++) { const c = Math.abs(sine(i * 8 + 1024)), q = root(c << 14); REACH[i] = 256 - ((deep * (16384 - ((c + q) >> 1))) >> 14); }
  for (let i = 0; i < 256; i++) {
    const d = (REACH[(i + 2) & 255] - REACH[(i - 2) & 255]) * n * 10, a = Math.abs(d), b = REACH[i], m = Math.max(a, b), t = over(Math.min(a, b) * 256, m), g = a > b ? 1024 - ATN[t] : ATN[t]; // four steps are a 64th of a turn over n
    SLOPE[i] = d < 0 ? g : -g, FALL[i] = sine(g + 1024) >> 6;
  }
  for (let j = 0, o = 0; j < G; j++) for (let i = 0; i < G; i++, o++) {
    const a = (j < 59 ? 58 - j : j - 59) * 59 + (i < 59 ? 58 - i : i - 59), d = FAR[a];
    if (d > R + 512) { edge[o] = 127, tone[o] = 0; continue; }
    let g = i < 59 ? 2048 - TURN[a] : TURN[a];
    if (j < 59) g = -g;
    const f = (((g + ((bend * d) >> 18)) * n) >> 4) & 255;
    edge[o] = clip(((d - ((R * REACH[f]) >> 8)) * FALL[f]) >> 10, -127, 127), tone[o] = clip(((d - EYE) >> 5) - ((256 - REACH[f]) >> 5), 0, 15);
  }
  // What a line meets that goes past the middle so far to one side, for 64 ways it can run between a petal and the next: where it goes in and comes out, twice if it can, and which way the edge there faces. Go once round the edge of the flower and note each line it steps over
  const per = n > 5 ? 16 : 32, all = n * per;
  for (let i = 0; i < all; i++) {
    const f = (i % per) * over(256, per), d = (R * REACH[f]) >> 8, g = over(i * 4096, all) - ((bend * d) >> 18);
    RX[i] = (d * sine(g + 1024)) >> 14, RY[i] = (d * sine(g)) >> 14, RF[i] = ((g + SLOPE[f]) >> 4) & 255;
  }
  for (let i = 0; i < 64; i++) {
    const g = over(i * 128 + 64, 2 * n), c = sine(g + 1024), e = sine(g);
    MET.fill(0);
    let d = (RX[all - 1] * c + RY[all - 1] * e) >> 14, b = (((RY[all - 1] * c - RX[all - 1] * e) >> 14) + 1568) >> 6;
    for (let o = 0; o < all; o++) {
      const d1 = (RX[o] * c + RY[o] * e) >> 14, b1 = (((RY[o] * c - RX[o] * e) >> 14) + 1568) >> 6;
      if (b1 !== b) {
        const v = ((d + d1) >> 1) * 256 + RF[o], hi = Math.min(49, Math.max(b, b1));
        for (let j = Math.max(0, Math.min(b, b1) + 1); j <= hi; j++) { // in the order the line meets them
          let q = MET[j]++;
          for (; q && ON[j * 24 + q - 1] > v; q--) ON[j * 24 + q] = ON[j * 24 + q - 1];
          ON[j * 24 + q] = v;
        }
        b = b1;
      }
      d = d1;
    }
    for (let j = 0; j < 50; j++) for (let p = 0; p < 2; p++) {
      const a = p * CELLS + j * 64 + i, v = ON[j * 24 + p * 2];
      if (MET[j] < p * 2 + 2) into[a] = NO, face[a] = 512, out[a] = 0;
      else into[a] = v >> 8, face[a] = ((v & 255) - (g >> 4)) & 255, out[a] = ON[j * 24 + p * 2 + 1] >> 8;
    }
  }
}

const FLAT = 0, OUT = 1, ROUND = 2, BACK = 3;
const TIME = [12, 54, 236, 44];
const newState = () => ({ acc: 0, first: 1, seed: 0, k: ints(4), want: ints(4), t: 0, mode: FLAT, at: 0, act: 0, tip: 0, from: 0, turn: 0, from2: 0, by: 1700, near: 256, wait: 999,
  petals: 5, shut: 0, ink: 0, rise: 999, how: 1, was: 1, mix: 256,
  drawn: -1, edge: new Int8Array(G * G), tone: new Uint8Array(G * G), // one flower, a cell to every half LED: how far it is to its edge in 16ths of an LED, less inside; and how light the petal is
  into: new Int16Array(2 * CELLS), out: new Int16Array(2 * CELLS), face: new Int16Array(2 * CELLS),
  col: [], n: 0, stage: 0, cut: 0, work: 0, vx: 0, vy: 0, z: 0, wind: 0, ground: 0, hue: new Uint32Array(MOST * 34), px: new Uint32Array(W * H), // the picture that is being made
  count: ints(SPOKES), lo: ints(SPOKES), hi: ints(SPOKES), stop: ints(SPOKES), seen: new Uint8Array(SPOKES * STEPS), who: ints(SPOKES * MANY), top: ints(SPOKES * MANY), foot: ints(SPOKES * MANY), end: ints(SPOKES * MANY), meet: ints(SPOKES * MANY), light: ints(SPOKES * MANY), way: ints(SPOKES * MANY), cell: ints(SPOKES * MANY) });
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
  const span = TIME[s.mode] + (s.mode & 1 ? Math.max(0, s.k[1] - 512) >> 3 : 0), e = ease(over(Math.min(s.at, span) * 4096, span)); // further to fall, longer to fall
  if (s.mode === OUT) s.tip = s.from + (((4096 - s.from) * e) >> 12);
  else if (s.mode === BACK) s.tip = (s.from * (4096 - e)) >> 12;
  else if (s.mode === ROUND) s.turn = s.from2 + ((s.by * e) >> 12), s.near = 256 - ((half(e >> 1 & 2047) * 190) >> 14);
  if (s.at < span) return;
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

function high(s, how, i, j, c, id) { // how far down a flower has gone, 256ths of the way to the ground
  if (how === 0) return 58 + ((sine(s.t * 24 - i * 700 - j * 900) * 80) >> 14);
  if (how === 1) return c === s.act % 3 ? 0 : 92 + ((sine(s.t * 20 + i * 900 + c * 1500) * 40) >> 14);
  if (how === 2) return 56 + ((sine(j * 1100 + s.t * 18) * 80) >> 14);
  return 58 + ((sine(s.t * 24 + (id & 4095)) * 80) >> 14);
}
const NONE = 255; // whose side an LED sees is its place in the order
const row = new Uint32Array(W), left = ints(W), id = ints(W), INV = ints(W);
const apart = (v, aa) => (v * aa) >> 12; // how far from the place it all goes down to, 4096ths of what it is up close
function plan(s) { // where everything is in the next picture
  const kk = s.k[1], ki = Math.min(3, kk >> 8), full = DEEP[ki] + (((DEEP[ki + 1] - DEEP[ki]) * (kk - ki * 256)) >> 8), A = s.col;
  bloom(s);
  const z = (full * s.tip) >> 12, vx = 2048 + ((sine(s.turn + 1024) * 11 * s.near) >> 14), vy = 4096 + ((sine(s.turn) * 20 * s.near) >> 14); // the ground is this much further off, and the place it goes down towards
  const wind = (s.k[2] * Math.min(full, 420) * 4) >> 8; // how far round a column is wound from top to foot, and no further than this, or the flowers spin as they rise
  const kp = (Math.max(0, s.k[3] - 16) * 205) >> 6, gs = Math.min(2, kp >> 8), murk = Math.min(256, z);
  s.ground = blend(blend(PAINT[gs * 14], PAINT[gs * 14 + 14], kp - gs * 256), PAINT[gs * 14 + 1], murk);
  s.vx = vx, s.vy = vy, s.z = z, s.wind = wind;
  const reach = 256 + ((z * LOW) >> 8), ra = over(1048576, reach), wide = R + 64;
  const j0 = Math.max(-9, over(vy - 4096 - ((vy * reach) >> 8) - wide, ROW)), j1 = Math.min(9, over(vy - 4096 + (((8192 - vy) * reach) >> 8) + wide, ROW)), i0 = Math.max(-7, over(vx - 2048 - ((vx * reach) >> 8) - wide, GAP) - 1), i1 = Math.min(7, over(vx - 2048 + (((4096 - vx) * reach) >> 8) + wide, GAP)); // the seats there is any of to be seen
  let n = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = 2048 + i * GAP + (j & 1 ? GAP >> 1 : 0), y = 4096 + j * ROW, c = (((i - (j >> 1) - j) % 3) + 3) % 3, no = hash(i * 73 + j * 1031);
    const h = high(s, s.how, i, j, c, no), h0 = s.mix < 256 ? high(s, s.was, i, j, c, no) : h, down = clip(h0 + (((h - h0) * s.mix) >> 8), 0, 156);
    const at = 256 + ((z * down) >> 8), aa = over(1048576, at), rx = x - vx, ry = y - vy;
    const xt = vx + apart(rx, aa), yt = vy + apart(ry, aa), rt = apart(R, aa) + 32, xf = vx + apart(rx, ra), yf = vy + apart(ry, ra), rf = apart(R, ra) + 32;
    if (Math.max(xt + rt, xf + rf) < 0 || Math.min(xt - rt, xf - rf) > 4096 || Math.max(yt + rt, yf + rf) < 0 || Math.min(yt - rt, yf - rf) > 8192 || n >= MOST) continue;
    const key = Math.floor((rx * rx + ry * ry) / 4), set = ((kp + (no & 255)) >> 8) * 3, spin = ((no >>> 8) & 4095) + (j & 1 ? s.t : -s.t) * 4, lie = spin - ((wind * down) >> 8);
    const a = { key, x, y, down, spin, lie, at, aa, xt, yt, rt, c0: set + ((c + s.ink + 2) % 3), c1: set + ((c + s.ink) % 3), up: s.rise > 150 ? 999 : over(Math.max(0, s.rise - ((no >>> 20) & 31)) * 256, 86), c: sine(lie + 1024), e: sine(lie), hue: n * 34 };
    a.shown = yt + rt > 0 && yt - rt < 8192 && xt + rt > 0 && xt - rt < 4096;
    if (a.shown) { // the flower's paint as the depth leaves it, and the paint that is on its way up
      const k = a.up - 256 + down, fog = (FOG[down] * murk) >> 8, f1 = Math.min(150, fog), f2 = Math.max(0, fog - 160);
      for (let p = 0; p < 2; p++) {
        if (p ? k <= 0 : k > 103) continue;
        const o = p ? a.c1 : a.c0, st = over(o, 3), b = st * 14 + 2 + (o - st * 3) * 4;
        for (let q = 0; q < 17; q++) s.hue[a.hue + p * 17 + q] = blend(blend(q < 16 ? FACE[o * 16 + q] : PAINT[b + 1], PAINT[b + 2], f1), PAINT[st * 14 + 1], f2);
      }
    }
    let q = n++;
    for (; q && A[q - 1].key > key; q--) A[q] = A[q - 1];
    A[q] = a;
  }
  s.n = n, s.work = s.petals * 40 + (wind ? 500 : 0);
  if (z < 8) return;
  const across = [4096 - vx, 8192 - vy, vx, vy]; // how far a spoke runs before it is off the panel
  for (let i = 0; i < SPOKES; i++) {
    const side = i < 2 * KX ? 0 : i < 2 * KX + 2 * KY ? 1 : i < 4 * KX + 2 * KY ? 2 : 3, on = DIR[i] > side * 1024 && DIR[i] < side * 1024 + 512 ? side + 1 : side + 3;
    s.count[i] = 0, s.lo[i] = s.hi[i] = 0, s.stop[i] = Math.min(across[side], (across[on & 3] * AWAY[i]) >> 8) + 64;
  }
  for (let q = 0; q < n; q++) { // the nearest first, set down on each spoke that runs into it where the spoke goes in and comes out
    const a = A[q], rx = a.x - vx, ry = a.y - vy, far = root(a.key) * 2;
    let k = 0, many = SPOKES;
    if (far > R + 64) { // between the two lines that touch its round
      const sn = over(R * 16384, far), cs = root(268435456 - sn * sn);
      k = spoke((rx * cs + ry * sn) >> 14, (ry * cs - rx * sn) >> 14), many = spoke((rx * cs - ry * sn) >> 14, (rx * sn + ry * cs) >> 14) - k + 1;
      if (many < 0) many += SPOKES;
    }
    for (; many > 0; many--, k = k + 1 === SPOKES ? 0 : k + 1) {
      const c = COS[k], e = SIN[k], w = (rx * e - ry * c) >> 14;
      if (s.stop[k] < 0 || w <= -R || w >= R) continue;
      const mid = (rx * c + ry * e) >> 14, f = LONG[k], near = CHORD[Math.abs(w) >> 6], front = apart(Math.max(0, ((mid - near) * f) >> 14), ra);
      if (front >= s.stop[k] || (front >= s.lo[k] && apart(((mid + near) * f) >> 14, a.aa) + 64 <= s.hi[k])) continue; // off the panel, or all of it behind something
      const g = DIR[k] + a.spin, j = ((w + R) >> 6) * 64, way = (((DIR[k] + a.lie) * s.petals) >> 6) & 63;
      for (let p = 0; p < 2; p++) {
        const o = p * CELLS + j + way, d = s.into[o], b = k * MANY + s.count[k];
        if (d === NO && (p || !wind)) break;
        const at = Math.max(0, ((mid + (d === NO ? 0 : d)) * f) >> 14), meet = wind ? Math.max(0, ((mid - ((near * 200) >> 8)) * f) >> 14) : at, end = d === NO ? 0 : ((mid + s.out[o]) * f) >> 14;
        const foot = wind ? front : apart(at, ra), top = apart(at, a.aa) + 64, last = Math.max(top, apart(Math.max(0, end), a.aa) - 72), lo = s.lo[k], hi = s.hi[k];
        if (foot >= s.stop[k] || (foot >= lo && last <= hi) || s.count[k] === MANY) continue;
        if (!hi) s.lo[k] = foot, s.hi[k] = last;
        else if (foot <= hi && last >= lo) s.lo[k] = Math.min(lo, foot), s.hi[k] = Math.max(hi, last);
        s.who[b] = q, s.meet[b] = meet, s.top[b] = top, s.foot[b] = foot, s.end[b] = last;
        s.light[b] = LITE[s.face[o] + (DIR[k] >> 4)], s.way[b] = g, s.cell[b] = p * CELLS + j, s.count[k]++;
      }
    }
  }
  const part = [(32 - vx) & 63, (32 - vy) & 63, (vx - 32) & 63, (vy - 32) & 63]; // the LEDs are this much off whole steps from the eye
  for (let i = 0; i < SPOKES; i++) { // from the furthest to the nearest: which of them each LED along the spoke sees, 16 more if it is the flower and not the side
    if (s.stop[i] < 0) continue;
    const side = i < 2 * KX ? 0 : i < 2 * KX + 2 * KY ? 1 : i < 4 * KX + 2 * KY ? 2 : 3, o = i * STEPS, all = Math.min(STEPS, (s.stop[i] >> 6) + 1), f = 63 - part[side];
    s.work += s.count[i];
    for (let d = 0; d < all; d++) s.seen[o + d] = NONE;
    for (let c = s.count[i] - 1; c >= 0; c--) {
      const b = i * MANY + c, d0 = (s.foot[b] + f + 1) >> 6, d1 = Math.min(all, (s.top[b] + f) >> 6), d3 = Math.min(all, (s.end[b] + f) >> 6);
      for (let d = d0; d < d1; d++) s.seen[o + d] = c;
      for (let d = Math.max(0, (s.top[b] + f) >> 6); d < d3; d++) s.seen[o + d] = c + 16;
    }
  }
}
function paint(s, y0, y1) {
  const { vx, vy, z, wind, n, edge, tone, hue } = s, A = s.col, zi = z > 7 ? over(1048576, z) : 0;
  for (let x = 0; x < W; x++) INV[x] = over(4194304, Math.max(8, Math.abs(x * 64 + 32 - vx)));
  const look = (o, x, k, m, inv) => {
    const c = s.seen[k * STEPS + (m >> 6)];
    if (c === NONE) return;
    const b = k * MANY + (c & 15), a = A[s.who[b]];
    id[x] = s.who[b];
    if (c > 15) { s.px[o + x] = SIDE[a.c0 * 64 + 24]; return; }
    const deep = clip(((((s.meet[b] * inv) >> 10) - 4096) * zi) >> 16, a.down, 256);
    let li = s.light[b];
    if (wind) { // it has turned by the time the line gets there
      li = LITE[s.face[s.cell[b] + ((((s.way[b] - ((wind * deep) >> 8)) * s.petals) >> 6) & 63)] + (DIR[k] >> 4)];
    }
    s.px[o + x] = SIDE[(a.up > 256 - deep ? a.c1 : a.c0) * 64 + clip((((256 - FOG[deep]) * (66 + li)) >> 10) - (Math.max(0, 24 - deep + a.down) >> 1), 0, 63)];
  };
  for (let y = y0; y < y1; y++) {
    const Y = y * 64 + 32, ey = Y - vy, my = Math.abs(ey), iy = over(4194304, Math.max(8, my)), o = y * W;
    s.px.fill(s.ground, o, o + W), row.fill(0), left.fill(256), id.fill(NONE);
    if (zi) { // whose side: the spokes that run more across than down to the left, the ones that run more down, and the ones to the right
      const xl = clip((vx - my + 31) >> 6, 0, W), xr = clip((vx + my + 31) >> 6, xl, W), dy = (ey > 0 ? -KY : KY) * iy, ky = ey > 0 ? 2 * KX + KY : 4 * KX + 3 * KY;
      for (let x = 0; x < xl; x++) look(o, x, 3 * KX + 2 * KY + ((-ey * KX * INV[x]) >> 22), vx - x * 64 - 32, INV[x]);
      for (let x = xl; x < xr; x++) look(o, x, ky + (((x * 64 + 32 - vx) * dy) >> 22), my, iy);
      for (let x = xr; x < W; x++) look(o, x, KX + ((ey * KX * INV[x]) >> 22), x * 64 + 32 - vx, INV[x]);
    }
    for (let q = 0; q < n; q++) { // the flowers
      const a = A[q], dy = Math.abs(Y - a.yt);
      if (!a.shown || dy >= a.rt) continue;
      const { at, aa, c, e, down } = a, half_ = apart(CHORD[Math.min(25, (dy * at) >> 14)], aa) + 40, xs = Math.max(0, (a.xt - half_ + 31) >> 6), xe = Math.min(W - 1, (a.xt + half_ - 32) >> 6);
      const lx = (xs * 64 + 32 - a.xt) * at, ly = (Y - a.yt) * at, du = (at * c) >> 8, dv = (at * e) >> 8, far = Math.min(126, (at >> 5) + 6), k = a.up - 256 + down, fresh = k > 103, both = k > 0 && !fresh, old = ((256 - over(k * 256, 103)) >> 2) ** 2, young = (over(k * 256, 103) >> 2) ** 2;
      let u = ((lx >> 4) * c - (ly >> 4) * e) >> 10, v = ((lx >> 4) * e + (ly >> 4) * c) >> 10;
      for (let x = xs; x <= xe; x++, u += du, v += dv) {
        if (id[x] < q) continue; // something nearer is in the way
        const cell = ((v >> 13) + 59) * G + (u >> 13) + 59, g = edge[cell], tn = tone[cell], rem = left[x];
        if (g > far) continue;
        let col = hue[a.hue + tn + (fresh ? 17 : 0)];
        if (!tn || both) { // in the middle of it, or the new paint is opening inside it, a small flower of its own
          const d2 = (u >> 10) * (u >> 10) + (v >> 10) * (v >> 10), p = a.hue + (fresh || (both && g < 0 && d2 * old < g * g * young) ? 17 : 0);
          col = hue[p + tn];
          if (d2 < 14000) col = blend(hue[p + 16], col, clip((((d2 - 11025) * 5 * aa) >> 18) + 128, 0, 256));
        }
        if (g < -far && rem === 256) { s.px[o + x] = col, id[x] = -1; continue; }
        let f = 256;
        if (g >= -far) { // near enough to the edge to work it out between four cells
          const u1 = u - 4096, v1 = v - 4096, o1 = ((v1 >> 13) + 59) * G + (u1 >> 13) + 59, fu = (u1 >> 5) & 255, fv = (v1 >> 5) & 255;
          const g0 = edge[o1] * 256 + (edge[o1 + 1] - edge[o1]) * fu, g1 = edge[o1 + G] * 256 + (edge[o1 + G + 1] - edge[o1 + G]) * fu;
          f = clip(128 - (((g0 + (((g1 - g0) * fv) >> 8)) * aa) >> 16), 0, 256);
        }
        const m = (f * rem) >> 8;
        row[x] += blend(0, col, m), left[x] = rem - m;
        if (rem - m < 6) left[x] = 0, id[x] = -1;
      }
    }
    for (let x = 0; x < W; x++) if (left[x] < 256) s.px[o + x] = row[x] + blend(0, s.px[o + x], left[x]); // behind the edges of the flowers
  }
}
function show(s, display) {
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) { const c = s.px[o]; display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); }
}
export function draw(display, params) { // a picture takes two frames, or three when there is a lot in it, and shows when all of it is there
  const s = params.st;
  if (!s.n) plan(s), paint(s, 0, H), show(s, display);
  else if (s.stage === 2) paint(s, s.cut, H), show(s, display), s.stage = 0;
  else {
    show(s, display);
    if (s.stage) { paint(s, 0, 64), s.cut = 64, s.stage = 2; return; }
    plan(s);
    if (s.work > 1450) s.stage = 1;
    else paint(s, 0, 42), s.cut = 42, s.stage = 2;
  }
}
