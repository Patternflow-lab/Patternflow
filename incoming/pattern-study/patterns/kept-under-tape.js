// ===== Patternflow pattern =====
// Title:   Kept Under Tape
// Family:  maskingtape
// Idea:    Paint goes over everything, so the only way to keep a colour is to cover it. Strips of tape go down on a painted wall, a roller lays one new colour over wall and tape alike, and every strip that is pulled away gives back what was there before, which was itself kept that way. Nobody paints the picture: it is what the last dozen coats failed to reach.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 669
// Round:   669
// ===============================
// @matrix 64x128
// @knobs Fan=-1..1, Strips=0..4, Keep=-1..1, Cross=-1..1
//
// Knob 1: Fan. How the strips of one coat lie to each other: straight and level with one another at 0, folded into chevrons toward -1, spread from a point like rays toward 1.
// Knob 2: Strips. How many go down for a coat, from two or three broad ones to a dozen narrow ones.
// Knob 3: Keep. How much of the wall the tape covers: thin lines of the old picture left in the new colour at -1, thin lines of new colour over the old picture at 1.
// Knob 4: Cross. How far each coat's tape is turned from the last: all one way at -1, leaning across each other at 0, square to each other at 1.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const OLD = 12; // coats that are remembered
const IDX = 24, PIECES = IDX * 2; // strips a coat can have, each in two halves where it folds
const LW = 22; // the roller, LEDs
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
function isqrt(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const RW = new Int32Array(512); // 65536 / w
for (let w = 1; w < 512; w++) RW[w] = tdiv(65536, w);
const CIRC = new Int32Array(65); // half a circle's width, 256 the radius, at 64ths of the radius from its middle
for (let i = 0; i <= 64; i++) CIRC[i] = isqrt(65536 - i * i * 16);
const NAP = new Uint8Array(4096); // what a roller leaves
{
  const raw = new Uint8Array(4096);
  let r = 12345;
  for (let i = 0; i < 4096; i++) {
    r = (Math.imul(r, 1103515245) + 12345) >>> 0;
    raw[i] = r >>> 24;
  }
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const x1 = (x + 1) & 63, y1 = (y + 1) & 63;
      NAP[y * 64 + x] = (raw[y * 64 + x] + raw[y * 64 + x1] + raw[y1 * 64 + x] + raw[y1 * 64 + x1]) >> 2;
    }
}
const PITCH = [46, 32, 23, 16, 11]; // LEDs from one strip to the next
const DOTS = [1, 2, 3, 4, 6], ROUND = [28, 22, 18, 15, 12]; // round ones: how many, and how big
const PALETTES = 8;
const PAINTS = [
  [0xff5a32, 0xf5f0e6, 0x0096a0, 0x14288c, 0xffa00a, 0xff82aa],
  [0xf03282, 0x1e1450, 0xffc814, 0x3cb4c8, 0xf0f0e6, 0x7828b4],
  [0x0a6e50, 0xffb4c8, 0xe6461e, 0x78d2aa, 0x3c1446, 0xff8c1e],
  [0x1446dc, 0xffe614, 0xf5f0f0, 0xe62832, 0x0a1446, 0x50b4f0],
  [0xffaab4, 0x82143c, 0x5ac8b4, 0xff5a3c, 0x142850, 0xf5f0e6],
  [0x28b464, 0x1e285a, 0xffd21e, 0xf06ea0, 0x0a828c, 0xf0f5f0],
  [0x7850f0, 0xffa51e, 0x141e3c, 0xb4f0dc, 0xf04650, 0x2896dc],
  [0xc83c1e, 0x96dcf0, 0x280a32, 0xffb400, 0x1e78a0, 0xf5f0eb],
];
const TAPE = 0xf0dca0, CREPE = 0xc8a864, STICKY = 0xfff0cd;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const luma = (c) => ((c >> 16) * 77 + ((c >> 8) & 255) * 150 + (c & 255) * 29) >> 8;
const newCoat = () => ({ m: 0, tilt: 0, jit: 0, off: 0, seed: 0, col: 0, ax: 0, dots: 0, co: 0, si: 0, P: 1, rec: 1, end: 0, shift: 0, fold: 0, kk: 0, ctr: new Int32Array(IDX), hw: new Int32Array(IDX), cs: new Int32Array(IDX) });
// what the next coat is: its colour, and how its tape will lie
function mixCoat(s, c) {
  if (s.left-- <= 0) {
    s.left = 4 + rnd(s, 4);
    s.pal = (s.pal + 1 + rnd(s, PALETTES - 1)) % PALETTES;
    s.tilt = rnd(s, 120) - 60;
  }
  s.ink = (s.ink + 1 + rnd(s, 2)) % 6;
  s.m = (s.m + 1 + rnd(s, 2)) % 3;
  c.m = s.m - 1;
  c.tilt = s.tilt;
  c.jit = rnd(s, 48) - 24;
  c.off = rnd(s, 256);
  c.seed = rnd(s, 4096);
  for (let i = 0; i < 5 && iabs(luma(PAINTS[s.pal][s.ink]) - luma(s.last)) < 52; i++) s.ink = (s.ink + 1) % 6; // told from the last coat by how bright it is
  c.col = s.last = PAINTS[s.pal][s.ink];
  c.ax = rnd(s, 6144) - 3072;
  c.dots = !s.dotted && rnd(s, 5) === 0 ? 1 : 0;
  s.dotted = c.dots;
}
// where a coat's tape lies, at these knobs
function lay(s, c) {
  const r = 128 + ((s.k3 * (s.k3 < 0 ? 84 : 72)) >> 8);
  if (c.dots) {
    const n = DOTS[s.k2];
    for (let i = 0; i < n; i++) {
      const h = Math.imul(c.seed + 1, 40503 + i * 7919) >>> 4, R = (ROUND[s.k2] * (r + 150) * (72 + ((h >> 12) & 63))) >> 7;
      c.hw[i] = R;
      c.ctr[i] = tdiv(H * 256 * (2 * i + 1), 2 * n) + ((h & 63) - 32) * tdiv(200, n) - 16384;
      c.cs[i] = ((i + c.seed) & 1 ? 1 : -1) * (1200 + ((h >> 6) & 63) * 80);
    }
    c.P = n;
    return;
  }
  const turn = (s.k4 + 256) >> 1, g = (c.tilt + c.m * turn + ((c.jit * turn) >> 8)) & 1023;
  const co = (c.co = SIN[(g + 256) & 1023]), si = (c.si = SIN[g]);
  c.fold = s.k1 < 0 ? -s.k1 : 0;
  c.kk = s.k1 > 0 ? tdiv(s.k1 * 245, (32 * iabs(si) + 64 * iabs(co)) >> 14) : 0;
  const P = (c.P = PITCH[s.k2] * (256 + ((c.fold * 106) >> 8)));
  c.rec = tdiv(67108864, P);
  c.end = tdiv(220000, P); // rays stop where they would crowd, at a little over three LEDs
  c.shift = IDX / 2 * P + ((c.off * P) >> 8);
  for (let i = 0; i < IDX; i++) {
    const h = Math.imul(c.seed + 1, 40503 + i * 7919) >>> 4;
    const hw = clip((((P * r) >> 9) * (184 + (((h & 63) * 9) >> 2))) >> 8, 280, (P >> 1) - 290);
    c.hw[i] = hw;
    c.ctr[i] = (P >> 1) + tdiv(((P >> 1) - hw) * (((h >> 6) & 63) - 32), 60);
    const sl = c.fold || clip(((i * P + c.ctr[i] - c.shift) >> 4) * c.kk >> 12, -8000, 8000); // how far it leans, 256ths
    c.cs[i] = tdiv(65536, isqrt(65536 + sl * sl));
  }
}
// what coat c has over a point: how much of it is under tape (9 bits), which piece (6), and whether the light catches that edge
function under(c, X, Y) {
  if (c.dots) {
    for (let i = 0; i < c.P; i++) {
      const x = (X - c.cs[i]) >> 4, y = (Y - c.ctr[i]) >> 4, R = c.hw[i] >> 4, e = R * R - x * x - y * y;
      const cov = clip(tdiv(e * 8, R) + 128, 0, 256);
      if (cov) return cov | (i << 10) | (x + y < 0 ? 32768 : 0);
    }
    return 0;
  }
  let u = (X * c.co + Y * c.si) >> 14, w = 256, half = 0;
  const t = (Y * c.co - X * c.si) >> 14;
  if (c.fold) {
    let q = t - c.ax;
    if (q < 0) {
      half = 512;
      q = -q;
    }
    u += (q * c.fold) >> 8;
  } else if (c.kk) {
    w = 256 + ((t * c.kk) >> 16);
    if (w < c.end) return 0;
    u = (u * RW[w]) >> 8;
  }
  u += c.shift;
  if (u < 0 || u >= IDX * c.P) return 0;
  const i = (u * c.rec) >> 26, d = u - i * c.P - c.ctr[i];
  if (c.kk && (w * c.cs[i]) >> 8 < c.end) return 0;
  const cov = clip(((((c.hw[i] - iabs(d)) * w) >> 8) * c.cs[i] >> 8) + 128, 0, 256);
  return cov ? cov | half | (i << 10) | ((d < 0) === (c.co + c.si > 0) ? 32768 : 0) : 0;
}
const nap = (c, p) => NAP[(p + c.seed) & 4095] >> 4; // how thick the paint is there, 16 steps
const paint = (c, p) => mix(0, c.col, 240 + nap(c, p));
// the coat being put on: its colour in every thickness, dry and at 15 stages of wet
function pour(s) {
  const col = s.cur.col, up = (v) => Math.min(v + ((v * 5) >> 3) + 10, 255);
  const gloss = (up(col >> 16) << 16) | (up((col >> 8) & 255) << 8) | up(col & 255);
  for (let w = 0; w < 16; w++) for (let n = 0; n < 16; n++) s.tab[w * 16 + n] = mix(mix(0, col, 240 + n), gloss, w * 14);
}
// the wall as every coat before this one left it
function wall(s) {
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const X = x * 256 - 8064, Y = y * 256 - 16256;
      let left = 256, v = 0;
      for (let k = 0; left > 4; k++) {
        const c = s.old[(s.top + k) % OLD], cov = k < OLD - 1 ? under(c, X, Y) & 511 : 0;
        if (cov < 256) {
          const part = left - ((left * cov) >> 8);
          v += mix(0, paint(c, p), part);
          left -= part;
        }
      }
      s.A[p] = v;
    }
}
// where each piece of this coat's tape is, and which way it will be pulled
function pieces(s) {
  const c = s.cur;
  for (let i = 0; i < PIECES; i++) {
    const q = s.piece[i], j = i >> 1, half = i & 1;
    q.on = 0;
    q.lo = 1 << 30;
    q.hi = -(1 << 30);
    let x, y;
    if (c.dots) {
      if (half || j >= c.P) continue;
      const g = (s.px ? (s.px > 0 ? 0 : 512) : s.py > 0 ? 256 : 768) + ((c.seed + j * 300) & 255) - 128; // roughly the way the paint went
      q.dx = SIN[(g + 256) & 1023];
      q.dy = SIN[g & 1023];
      x = c.cs[j];
      y = c.ctr[j];
      q.hb = c.hw[j];
      q.hs = 0;
    } else {
      const u = j * c.P + c.ctr[j] - c.shift, sl = c.fold ? -c.fold : clip(((u >> 4) * c.kk) >> 12, -8000, 8000), cs = c.cs[j], t = half && c.fold ? -256 : 256;
      // along the strip, in the wall's own x and y
      q.dx = clip(((((sl * c.co) >> 8) - ((t * c.si) >> 8)) * cs) >> 8, -16384, 16384);
      q.dy = clip(((((sl * c.si) >> 8) + ((t * c.co) >> 8)) * cs) >> 8, -16384, 16384);
      const t0 = c.fold ? c.ax : 0;
      x = Math.floor((u * c.co - t0 * c.si) / 16384);
      y = Math.floor((u * c.si + t0 * c.co) / 16384);
      const hw = (c.hw[j] * cs) >> 8;
      q.hs = (hw * ((cs * c.kk) >> 8)) >> 8;
      const way = q.dx * s.px + q.dy * s.py;
      if (!c.fold && (iabs(way) < 5000 ? (c.seed >> 3) & 1 : way < 0)) { // folded ones come off from the fold out
        q.dx = -q.dx;
        q.dy = -q.dy;
        q.hs = -q.hs;
      }
      q.hb = hw - Math.floor((Math.floor((x * q.dx + y * q.dy) / 16384) * q.hs) / 65536);
    }
    q.bc = Math.floor((y * q.dx - x * q.dy) / 16384);
  }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const X = x * 256 - 8064, Y = y * 256 - 16256, m = under(c, X, Y);
      s.M[p] = m;
      if (!m) continue;
      const q = s.piece[(m >> 9) & 63], a = (X * q.dx + Y * q.dy) >> 14;
      q.on = 1;
      if (a < q.lo) q.lo = a;
      if (a > q.hi) q.hi = a;
    }
  for (const q of s.piece) if (q.on) {
    q.lo -= 128;
    q.len = q.hi + 128 - q.lo;
  }
}
function begin(s) {
  const c = s.cur;
  mixCoat(s, c);
  lay(s, c);
  // the roller goes down the wall in six lanes, or across it in three
  const d = rnd(s, 2) ? 1 : -1;
  s.px = rnd(s, 5) < 2 ? d : 0;
  s.py = s.px ? 0 : d;
  pieces(s);
  pour(s);
  s.wet.fill(0);
  let n = 0, at = 0;
  for (const q of s.piece) n += q.on;
  const step = Math.max(tdiv(40, n + 1), 2);
  s.gap = clip(tdiv(130, n + 1), 5, 34);
  for (const q of s.piece) {
    q.at = at;
    if (q.on) at += step + rnd(s, 3);
    q.down = 0;
    q.g = -1;
    q.v = 0;
  }
  s.q = 0;
  s.roll = -at - 34;
  s.next = 0;
  s.live = 1;
}
// is a piece's middle line painted this far along? Off the wall counts
function painted(s, q, a) {
  const x = (((a * q.dx - q.bc * q.dy) >> 14) + 8192) >> 8, y = (((a * q.dy + q.bc * q.dx) >> 14) + 16384) >> 8;
  return x < 0 || x >= W || y < 0 || y >= H || s.wet[y * W + x] > 0;
}
function tick(s) {
  s.t++;
  const dry = s.wet;
  if (!(s.t & 3)) for (let p = 0; p < N; p++) if (dry[p] > 1) dry[p] = Math.max(dry[p] - 14, 1);
  if (!s.live) {
    if (--s.rest <= 0) begin(s);
    return;
  }
  s.q++;
  for (const q of s.piece) if (s.q > q.at && q.down < 65536) q.down += s.cur.dots ? 800 : 1280;
  // the roller
  s.on = 0;
  if (++s.roll > 0) {
    const across = s.px !== 0, run = across ? 40 : 30, lanes = across ? 3 : 6, lane = tdiv(s.roll, run), k = s.roll - lane * run;
    if (lane < lanes) {
      const o = s.px + s.py > 0 ? lane : lanes - 1 - lane, fwd = (lane & 1) === 0, size = across ? H : W, v = across ? 4 : 3;
      s.on = 1;
      s.along = fwd ? k * v - 12 : size + 12 - k * v;
      s.lane = across ? o * 21 : tdiv(o * 106, 5);
      for (let i = Math.max(s.along - v, 0); i < Math.min(s.along + v, size); i++)
        for (let j = s.lane; j < s.lane + LW; j++) {
          const p = across ? i * W + j : j * W + i;
          if (!s.wet[p]) s.wet[p] = 255;
        }
    }
  }
  // and the tape comes off behind it
  let busy = s.roll < (s.px ? 120 : 180) + 76 ? 1 : 0; // and it has to dry
  s.next--;
  for (const q of s.piece) {
    if (!q.on) continue;
    if (q.g < 0) {
      busy = 1;
      if (s.roll < 0 || s.next > 0 || !painted(s, q, q.lo + 512) || !painted(s, q, q.lo + 2560) || !painted(s, q, q.lo + 5120)) continue;
      q.g = 0;
      q.v = 90;
      s.next = s.gap;
    }
    const out = s.cur.dots ? 30000 : 800;
    if (q.g >= q.len + out) continue;
    busy = 1;
    q.v = painted(s, q, q.lo + q.g + 4096) ? Math.min(q.v + (q.g > q.len ? 40 : 13), q.g > q.len ? 1600 : 660) : Math.max(q.v - 60, 60);
    q.g += q.v;
  }
  if (!busy) {
    const c = s.cur;
    for (let p = 0; p < N; p++) s.A[p] = mix(paint(c, p), s.A[p], s.M[p] & 511);
    s.top = (s.top + OLD - 1) % OLD;
    s.cur = s.old[s.top];
    s.old[s.top] = c;
    s.live = 0;
    s.rest = 24 + rnd(s, 40);
  }
}
function newState() {
  return { rs: 1, t: 0, acc: 0, init: false, k1: 0, k2: 2, k3: 0, k4: 0, left: 0, pal: 0, ink: 0, last: 0, tilt: 0, m: 0, dotted: 0, old: Array.from({ length: OLD }, newCoat), cur: newCoat(), top: 0, tab: new Uint32Array(256), A: new Uint32Array(N), M: new Uint16Array(N), wet: new Uint8Array(N), piece: Array.from({ length: PIECES }, () => ({ on: 0, dx: 0, dy: 0, bc: 0, lo: 0, hi: 0, len: 0, hb: 0, hs: 0, at: 0, down: 0, g: -1, v: 0 })), px: 0, py: 1, live: 0, rest: 0, q: 0, roll: 0, next: 0, gap: 0, on: 0, along: 0, lane: 0 };
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  const k1 = kn(kv[0]), k2 = clip(Math.floor(kv[1] + 0.5), 0, 4), k3 = kn(kv[2]), k4 = kn(kv[3]);
  const moved = k1 !== s.k1 || k2 !== s.k2 || k3 !== s.k3 || k4 !== s.k4;
  s.k1 = k1;
  s.k2 = k2;
  s.k3 = k3;
  s.k4 = k4;
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.pal = rnd(s, PALETTES);
    for (let k = OLD - 1; k >= 0; k--) mixCoat(s, s.old[k]);
  }
  if (moved || !s.t) {
    // every coat is taped again the new way
    for (const c of s.old) lay(s, c);
    wall(s);
    if (s.live) {
      lay(s, s.cur);
      pieces(s);
    }
  }
  if (!s.t) {
    begin(s);
    while (s.roll < 60) tick(s);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const LX = new Int32Array(W), LY = new Int32Array(H);
const bell = (d, w) => tdiv(256 * w, w + d * d);
const BARREL = [120, 176, 226, 256, 250, 222, 184, 140, 96]; // light round a cylinder
const at = (q, a) => (q.hs ? q.hb + (((a >> 4) * q.hs) >> 12) : q.hb);
// tape that is off the wall: folded back over what is still stuck, and its shadow under it
function flap(s, B, q, i) {
  const c = s.cur, dots = c.dots, F = q.lo + q.g, g = Math.min(q.g, q.len), lift = Math.max(q.g - q.len, 0) >> 4;
  const len = dots ? g : Math.min(g, 64 * 256), sw = (SIN[(s.t * 6 + i * 200) & 1023] * 190) >> 14;
  const ka = q.dx + ((q.dy * 333) >> 8), kb = ((q.dx * 333) >> 8) - q.dy;
  const w0 = Math.max(at(q, F), at(q, F - len)) + 1500 + lift;
  // the box it can reach
  const xs = [], ys = [];
  for (const a of [F - 256, F + len + 1800 + lift]) for (const b of [q.bc - w0, q.bc + w0]) xs.push((a * q.dx - b * q.dy) >> 14), ys.push((a * q.dy + b * q.dx) >> 14);
  const x0 = clip((Math.min(...xs) + 8192) >> 8, 0, W), x1 = clip(((Math.max(...xs) + 8192) >> 8) + 1, 0, W), y0 = clip((Math.min(...ys) + 16384) >> 8, 0, H), y1 = clip(((Math.max(...ys) + 16384) >> 8) + 1, 0, H);
  const wide = (z) => (dots ? (q.hb * CIRC[Math.min(iabs(z - q.hb) * 64 / q.hb | 0, 64)]) >> 8 : at(q, q.lo + z));
  const cover = (a, b) => {
    if (a <= -128 || a >= len + 128) return 0;
    const z = Math.max(a, 0) >> 8;
    const e = wide(Math.max(g - a, 0)) - iabs(b + ((z * z * sw) >> 8)) + 128;
    if (e <= 0) return 0;
    return (Math.min(e, 256) * Math.min(a + 128, len + 128 - a, 256)) >> 8;
  };
  for (let y = y0; y < y1; y++)
    for (let x = x0, p = y * W + x0; x < x1; x++, p++) {
      const X = x * 256 - 8064, Y = y * 256 - 16256, a = ((X * q.dx + Y * q.dy) >> 14) - F, b = ((Y * q.dx - X * q.dy) >> 14) - q.bc;
      const h = 380 + ((Math.max(a, 0) * 23) >> 8) + lift, dim = cover(a - ((h * ka) >> 14), b - ((h * kb) >> 14));
      let v = B[p];
      if (dim) v = mix(v, 0, (dim * clip(150 - (a >> 8) - (lift >> 4), 40, 150)) >> 8);
      const cov = cover(a, b);
      if (cov) {
        let k;
        if (a < 600) k = mix(0, mix(c.col, 0xffffff, 70), clip(96 + ((a * 70) >> 8), 0, 256)); // the bend, painted side out
        else k = mix(0, STICKY, clip(268 - ((a - 600) >> 8) - (iabs(b) >> 6), 150, 256));
        v = mix(v, k, cov);
      }
      B[p] = v;
    }
}
// the roll a strip is coming off
function reel(s, B, q) {
  const F = q.lo + q.down, hw = at(q, F) + 100;
  const cx = ((F * q.dx - q.bc * q.dy) >> 14) + 8192, cy = ((F * q.dy + q.bc * q.dx) >> 14) + 16384, r = hw + 1500;
  for (let y = clip((cy - r) >> 8, 0, H); y < clip((cy + r) >> 8, 0, H); y++)
    for (let x = clip((cx - r) >> 8, 0, W), p = y * W + x; x < clip((cx + r) >> 8, 0, W); x++, p++) {
      const X = x * 256 - 8064, Y = y * 256 - 16256, a = ((X * q.dx + Y * q.dy) >> 14) - F + 1152, b = iabs(((Y * q.dx - X * q.dy) >> 14) - q.bc);
      if (a < 0 || a >= 2304 || b >= hw) continue;
      B[p] = mix(0, a >> 8 === 3 ? STICKY : 0xe6be78, BARREL[a >> 8]);
    }
}
// a round one on its way down to the wall, and its shadow
function drop(s, B, q, i) {
  const c = s.cur, z = (q.len - q.down) >> 8, R = (c.hw[i] + z * 34) >> 4, cx = c.cs[i] - z * 12, cy = c.ctr[i] - z * 30, d = z * 60;
  const y1 = clip((cy + d + R * 16 + 16640) >> 8, 0, H), x1 = clip((cx + d + R * 16 + 8448) >> 8, 0, W);
  for (let y = clip((cy - R * 16 + 16256) >> 8, 0, H); y < y1; y++)
    for (let x = clip((cx - R * 16 + 8064) >> 8, 0, W), p = y * W + x; x < x1; x++, p++) {
      const X = (x * 256 - 8064 - cx) >> 4, Y = (y * 256 - 16256 - cy) >> 4, u = X - (d >> 4), v = Y - (d >> 4), e = R * R - X * X - Y * Y, f = R * R - u * u - v * v;
      if (e > 0) B[p] = mix(0, mix(TAPE, CREPE, NAP[(p * 7) & 4095] >> 2), clip(256 - ((X + Y) >> 5), 200, 256));
      else if (f > 0) B[p] = mix(B[p], 0, clip(130 - z, 60, 130));
    }
}
const ROD = [[22, 24, -1, 9, 0xd2dce6], [10, 24, 8, 10, 0xaab4c8], [10, 12, 9, 20, 0xc8d2e6], [8, 14, 19, 38, 0xe63c28]];
function roller(s, B) {
  const across = s.px !== 0, L = s.lane, K = s.along;
  const put = (j0, j1, i0, i1, f) => {
    for (let i = Math.max(i0, 0); i < Math.min(i1, across ? H : W); i++)
      for (let j = Math.max(j0, 0); j < Math.min(j1, across ? W : H); j++) {
        const p = across ? i * W + j : j * W + i;
        B[p] = f(B[p], i, j);
      }
  };
  put(L + 2, L + LW + 2, K + 1, K + 9, (v) => mix(v, 0, 90));
  for (const [j0, j1, i0, i1] of ROD) put(L + j0 + 3, L + j1 + 3, K + i0 + 4, K + i1 + 4, (v) => mix(v, 0, 70));
  for (const [j0, j1, i0, i1, c] of ROD) put(L + j0, L + j1, K + i0, K + i1, (v, i, j) => mix(0, c, j === L + j0 || i === K + i0 ? 256 : 196));
  put(L, L + LW, K - 4, K + 5, (v, i, j) => mix(0, mix(s.cur.col, 0xffffff, NAP[(((i + K) & 63) * 64 + j) & 4095] >> 2), BARREL[i - K + 4]));
}
export function draw(display, params) {
  const s = params.st, B = params.buf || (params.buf = new Uint32Array(N)), c = s.cur;
  B.set(s.A);
  if (s.live)
    for (let y = 0, p = 0; y < H; y++)
      for (let x = 0; x < W; x++, p++) {
        const m = s.M[p], wet = s.wet[p];
        if (!m) {
          if (wet) B[p] = s.tab[(wet & 240) + nap(c, p)];
          continue;
        }
        const q = s.piece[(m >> 9) & 63], cov = m & 511, down = c.dots && q.down < q.len ? 0 : q.down, a = (((x * 256 - 8064) * q.dx + (y * 256 - 16256) * q.dy) >> 14) - q.lo;
        const kept = a < q.g || a >= down; // its tape is off again, or not on yet
        if (wet) {
          const v = s.tab[(wet & 240) + nap(c, p)];
          B[p] = kept ? mix(v, B[p], cov) : cov < 256 ? mix(v, m & 32768 ? 0xffffff : 0, 56) : v;
        } else if (!kept) B[p] = mix(B[p], mix(TAPE, CREPE, NAP[(p * 7) & 4095] >> 2), cov);
      }
  if (s.live) {
    for (let i = 0; i < PIECES; i++) {
      const q = s.piece[i];
      if (q.on && s.q > q.at) c.dots ? q.down < q.len && drop(s, B, q, i >> 1) : q.down < q.len + 1200 && reel(s, B, q);
    }
    for (let i = 0; i < PIECES; i++) {
      const q = s.piece[i];
      if (q.on && q.g > 0 && q.g < q.len + (c.dots ? 30000 : 800)) flap(s, B, q, i);
    }
    if (s.on) roller(s, B);
  }
  // one lamp, wandering
  const gx = 32 + ((26 * SIN[(s.t >> 2) & 1023]) >> 14), gy = 60 + ((46 * SIN[((s.t * 5) >> 5) & 1023]) >> 14);
  for (let x = 0; x < W; x++) LX[x] = bell(x - gx, 2600);
  for (let y = 0; y < H; y++) LY[y] = bell(y - gy, 5200);
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const v = mix(0, B[p], 196 + ((LX[x] * LY[y] * 60) >> 16));
      display.setPixel(x, y, (v >> 16) & 255, (v >> 8) & 255, v & 255);
    }
}
