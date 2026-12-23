// ===== Patternflow pattern =====
// Title:   Outgrown
// Family:  outgrown
// Idea:    A painted shell cracks open round its middle and the one inside, which had to be small to fit in there, swells until it is as big as what held it, and then it cracks open too. Every shell pushes the ones before it apart, so there is always one whole one in the middle and the halves of the last few standing round it like cups.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 670
// Round:   670
// ===============================
// @matrix 64x128
// @knobs Seam=-1..1, Nest=1..5, Part=-1..1, Swell=-1..1
//
// Knob 1: Seam. The line a shell cracks along: level at -1, scalloped at 0, and at 1 long petals that let go of each other like a lotus.
// Knob 2: Nest. How many opened shells stand round the whole one, from one to five.
// Knob 3: Part. How the halves stand apart: at -1 packed close round the middle one, at 1 the last one flung wide and the rest crowding at the edges.
// Knob 4: Swell. How big the one inside gets before it cracks: at -1 it stays a bud deep in the cups, at 1 it fills the panel.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const SL = 8, COLS = 32, ROWS = 64, CUT = 40; // shells at once, and the painting on one: half a repeat mirrored, from the seam to the pole
const ONE = 65536; // the age of a shell: 0 still hidden, ONE whole in the middle, 2 ONE open round the next
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
function isqrt(v) {
  let r = 0, b = 1 << 30;
  while (b > v) b >>>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>>= 2;
  }
  return r;
}
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
// The shapes they are turned to: how far out the wood is at 33 heights, -cos(pi j / 32) down the shell, 256 at the
// seam, and then how tall one is for its width
const SHAPES = [
  [0, 21, 42, 62, 83, 103, 122, 141, 159, 177, 193, 208, 221, 233, 243, 251, 256, 259, 259, 257, 252, 244, 233, 219, 203, 184, 162, 139, 113, 86, 58, 29, 0, 415],
  [0, 29, 57, 84, 110, 135, 158, 179, 197, 213, 227, 237, 245, 251, 254, 256, 256, 256, 254, 251, 245, 237, 227, 213, 197, 179, 158, 135, 110, 84, 57, 29, 0, 302],
  [7, 26, 51, 76, 99, 120, 139, 154, 166, 174, 176, 173, 173, 202, 226, 244, 256, 264, 267, 266, 261, 253, 241, 226, 208, 188, 166, 141, 115, 87, 59, 30, 7, 499],
  [0, 12, 26, 41, 57, 75, 92, 110, 128, 146, 164, 181, 198, 214, 229, 243, 256, 243, 229, 214, 198, 181, 164, 146, 128, 110, 92, 75, 57, 41, 26, 12, 0, 499],
  [0, 2, 6, 10, 16, 24, 35, 51, 71, 96, 126, 157, 189, 217, 240, 253, 256, 254, 249, 242, 234, 222, 209, 194, 178, 159, 139, 118, 96, 73, 49, 25, 0, 448],
  [0, 19, 39, 59, 80, 104, 129, 149, 158, 161, 176, 207, 227, 219, 212, 235, 256, 240, 220, 232, 245, 227, 197, 183, 182, 174, 153, 125, 97, 71, 47, 24, 0, 384],
  [0, 19, 37, 55, 73, 90, 106, 121, 136, 149, 162, 176, 190, 207, 226, 243, 256, 263, 264, 260, 252, 242, 228, 212, 194, 174, 153, 130, 105, 80, 54, 27, 0, 448],
];
const PROF = SHAPES.map((c) => {
  const p = new Int32Array(258);
  for (let i = 0, j = 0; i < 257; i++) {
    const y = i * 128 - 16384, at = (k) => -SIN[(k * 16 + 256) & 1023];
    while (j < 31 && at(j + 1) < y) j++;
    const a = at(j), b = at(j + 1);
    p[i] = c[j] + tdiv((c[j + 1] - c[j]) * clip(y - a, 0, b - a), b - a);
  }
  return p;
});
// Across a shell, from its left edge at 0 to its right at 255: how far round it that is, how far it stands out towards
// us, how much of the lamp it gets, and how much of the lamp it throws back
const TURN = new Int32Array(256), WAVE = new Int32Array(256), OUT = new Int32Array(256), LIT = new Int32Array(256), GLOSS = new Int32Array(256), DEEP = new Int32Array(256);
for (let i = 0, a = -256; i < 256; i++) {
  const x = i * 2 - 255;
  while (a < 255 && SIN[(a + 1) & 1023] <= x * 64) a++;
  const s = SIN[a & 1023];
  TURN[i] = (a + 256) * 64 + tdiv((x * 64 - s) * 64, Math.max(SIN[(a + 1) & 1023] - s, 1)); // 65536 to the turn
  OUT[i] = isqrt(65536 - x * x);
  WAVE[i] = Math.min(tdiv(OUT[i] * 4, 3), 256); // the petals close up towards the edge, where they would be slivers
  const l = (OUT[i] * 215 - x * 150) >> 8, e = clip(iabs(x) - 205, 0, 50); // up and to the left
  LIT[i] = clip(112 + l + (x > 0 ? e * 2 : 0), 112, 256);
  const g = x + 122, h = x - 190;
  GLOSS[i] = clip(tdiv(330 * 330, 330 + g * g) - 40, 0, 256) + clip(tdiv(80 * 260, 260 + h * h) - 14, 0, 256);
  DEEP[i] = clip(120 + ((x * 90 + OUT[i] * 60) >> 8), 0, 256); // the inside, where the lamp gets to the far right of it
}
// base, light, dark, rim, inside
const PAINTS = [
  [0xe81420, 0xffe4a4, 0x30085c, 0xffb010, 0xff7a10],
  [0xffa800, 0xfff0a0, 0xb00838, 0xe81c28, 0x1450e0],
  [0xf83c90, 0xfff0c8, 0x380c80, 0xffc820, 0x10b8d0],
  [0xffeec0, 0xe81c30, 0x1034a8, 0xf89810, 0xe01c30],
  [0xff5c08, 0xfff0b0, 0x5a0830, 0x10ccb8, 0x8c18d0],
  [0xe09000, 0xfff090, 0x803000, 0xfff0c0, 0xffd840],
  [0x0840d8, 0xffd840, 0x040c48, 0xe8f0ff, 0xff2c50],
  [0x009868, 0xffecb0, 0x043048, 0xffa818, 0xf83418],
  [0x7c10c0, 0xff90c8, 0x180850, 0x30e8d0, 0xffac18],
  [0x1818a0, 0x30d8f0, 0x060838, 0xff5030, 0xffc830],
  [0x00a8c8, 0xfff4c0, 0x082078, 0xff4870, 0xffb818],
  [0x80cc10, 0xfffbc8, 0x065848, 0xff3888, 0xff8010],
];
const HOT = 0xfff0c0;
const LEAN = new Int32Array(64); // what a height is worth across a line that climbs i / 4 LEDs a LED
for (let i = 0; i < 64; i++) LEAN[i] = tdiv(256 * 256, isqrt(65536 + i * i * 4096));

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
// ---- the painting. A texel is two of the shell's four colours and how much of the second, 2 + 2 + 4 bits. It is drawn
// in 16ths of a LED on a middling shell: px from the middle of a repeat, po from its edge, py from where it is widest
let T = null, TI = 0;
function lay(k, d) { // colour k, where d says how far inside it is
  const m = d + 8;
  if (m <= 0) return;
  const t = T[TI], u = (t & 15) > 7 ? (t >> 4) & 3 : t >> 6;
  T[TI] = m >= 15 ? k * 80 : (u << 6) | (k << 4) | m;
}
const span = (y, a, b) => Math.min(y - a, b - y);
const dot = (x, y, r) => r - isqrt(x * x + y * y);
const leaf = (x, y, a, b, w) => (y < a || y > b ? -99 : tdiv(w * 4 * (y - a) * (b - y), (b - a) * (b - a)) - x);
const stripes = (px, po) => { // from pole to pole
  lay(1, 82 - px);
  lay(2, 24 - po);
};
// the broad band either side of the middle, eight of them, and past it the narrow one with the cap, five in three colours
const BROAD = new Uint8Array(8 * CUT * COLS), CAPS = new Uint8Array(15 * (ROWS - CUT) * COLS);
for (let r = 0; r < ROWS; r++)
  for (let x = 0; x < COLS; x++) {
    const px = iabs(x * 2 - 31) * 5, po = 160 - px, py = r * 10;
    if (r < CUT)
      for (let m = 0; m < 8; m++) {
        T = BROAD;
        TI = (m * CUT + r) * COLS + x;
        if (m === 0) { // leaves
          lay(1, leaf(px, py, 72, 390, 112));
          lay(2, leaf(px, py, 130, 330, 52));
          lay(3, leaf(po, py, 230, 400, 34));
        } else if (m === 1) { // teeth, one inside another
          lay(2, 330 - py - ((px * 3) >> 1));
          lay(1, 252 - py - ((px * 3) >> 1));
          lay(3, 172 - py - ((px * 3) >> 1));
        } else if (m === 2) { // medallions
          lay(2, span(py, 60, 350));
          lay(1, dot(px, py - 205, 92));
          lay(0, dot(px, py - 205, 62));
          lay(3, dot(px, py - 205, 32));
        } else if (m === 3) { // fans
          lay(1, dot(po, py - 60, 220));
          lay(2, dot(po, py - 60, 172));
          lay(3, dot(po, py - 60, 122));
          lay(0, dot(po, py - 60, 74));
        } else if (m === 4) { // diamonds
          lay(1, span(py, 60, 370));
          lay(2, 140 - iabs(py - 215) - px);
          lay(3, 74 - iabs(py - 215) - px);
        } else if (m === 5) stripes(px, po);
        else if (m === 6) { // flowers of six
          lay(2, span(py, 60, 370));
          lay(1, dot(px, iabs(py - 215) - 66, 44));
          lay(1, dot(px - 58, iabs(py - 215) - 33, 44));
          lay(3, dot(px, py - 215, 34));
        } else lay(1, span(py, 92, 116)); // nothing but the paint
      }
    else
      for (let b = 0; b < 15; b++) {
        const k = tdiv(b, 3);
        T = CAPS;
        TI = (b * (ROWS - CUT) + r - CUT) * COLS + x;
        if (k === 0) {
          lay(2, span(py, 410, 440));
          lay(1, span(py, 460, 510));
        } else if (k === 1) lay(1, dot(px, py - 460, 48));
        else if (k === 2) lay(1, 26 - iabs(py - 420 - (px >> 1)));
        if (k === 4) stripes(px, po);
        else lay(1 + (b % 3), py - 550);
      }
  }

function born(s, i) {
  const c = s.sh[i];
  c.a = c.v = 0;
  c.f = rnd(s, SHAPES.length);
  if (c.f === s.lastF) c.f = (c.f + 1) % SHAPES.length;
  s.lastF = c.f;
  // warm and cold paint by turns, so that each stands out from what held it
  s.cold ^= 6;
  let p = s.cold + rnd(s, 6);
  if (p === s.last[0] || p === s.last[1]) p = s.cold + ((p - s.cold + 1 + rnd(s, 3)) % 6);
  s.last[1] = s.last[0];
  s.last[0] = p;
  c.p = p;
  c.dim = mix(0, mix(PAINTS[p][0], PAINTS[p][2], 128), 80);
  for (let t = 0; t < 256; t++) c.lut[t] = mix(PAINTS[p][t >> 6], PAINTS[p][(t >> 4) & 3], tdiv((t & 15) * 256, 15));
  let m = rnd(s, 8);
  if (m === s.lastM) m = (m + 1) % 8;
  s.lastM = m;
  const b = m === 5 ? 12 : rnd(s, 12), rest = (ROWS - CUT) * COLS;
  c.tile.set(BROAD.subarray(m * CUT * COLS, (m + 1) * CUT * COLS));
  c.tile.set(CAPS.subarray(b * rest, (b + 1) * rest), CUT * COLS);
  c.n = 7 + rnd(s, 4);
  c.ph = rnd(s, 65536);
  c.sp = (40 + rnd(s, 40)) * (s.cold ? 1 : -1);
}
function newState() {
  const sh = [];
  for (let i = 0; i < SL; i++) sh.push({ a: 0, v: 0, f: 0, p: 0, dim: 0, n: 8, ph: 0, sp: 0, lut: new Uint32Array(256), tile: new Uint8Array(ROWS * COLS) });
  return { rs: 1, acc: 0, init: false, k1: 0, k3: 0, k4: 0, want: 512, nq: 512, sh, head: 0, wait: 60, run: 0, cold: 0, last: [99, 99], lastF: 9, lastM: 9, bg: [0, 0, 0] };
}
function beat(s) {
  s.head = (s.head + SL - 1) % SL;
  born(s, s.head);
  if (s.run > 0) s.run--;
  else if (rnd(s, 100) < 16) s.run = 2;
  s.wait = s.run ? 34 : 100 + rnd(s, 80);
}
function tick(s) {
  if (--s.wait <= 0) beat(s);
  s.nq += clip(s.want - s.nq, -12, 12);
  // the one in the middle strains before it goes, and each push reaches the next one out a little later
  let to = ONE + (s.wait < 44 ? (44 - s.wait) * 70 : 0);
  for (let j = 1; j < SL; j++) {
    const c = s.sh[(s.head + j) % SL];
    c.v += (((to - c.a) >> 4) * 62) >> 8;
    c.v -= (c.v * 38) >> 8;
    c.a += c.v;
    c.ph = (c.ph + c.sp) & 65535;
    to = c.a + ONE;
  }
  const p = PAINTS[s.sh[(s.head + 1) % SL].p], bg = mix(p[2], p[4], 40);
  for (let i = 0; i < 3; i++) s.bg[i] += (((bg >> (i * 8)) & 255) * 256 - s.bg[i]) >> 5;
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.want = clip(Math.floor(kv[1] + 0.5), 1, 5) * 256;
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() >>> 0 || 1;
    s.nq = s.want;
    for (let j = SL - 1; j >= 0; j--) {
      s.head = j;
      born(s, j);
      s.sh[j].a = j * ONE;
    }
    s.wait = 72;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// how far each rim stands from the middle, and how wide the shell is, 256ths of a LED
function place(s, c) {
  const a = c.a >> 4, q = a > 4096 ? tdiv((a - 4096) * 256, s.nq) : 0, u = Math.min(q, 4096);
  const bent = s.k3 < 0 ? (u * u) >> 12 : isqrt(u << 12);
  const e = 13300 + s.k3 * 16;
  c.rho = (e * (u + (((bent - u) * iabs(s.k3)) >> 8))) >> 12;
  if (q > 4096) c.rho += (Math.min(q - 4096, 8192) * 24000) >> 12;
  const w1 = 20 * 256 + s.k4 * 10;
  if (a < 4096) {
    const z = 4096 - Math.max(a, 0);
    c.w = (w1 * (4096 - ((((z * z) >> 12) * 3400) >> 12))) >> 12;
  } else c.w = w1 + (((34 * 256 - w1) * u) >> 12);
  c.h = (c.w * SHAPES[c.f][33]) >> 8;
  c.amp = (((c.h * (s.k1 + 256)) >> 9) * (s.k1 + 256) * 6) >> 13; // the seam's petals, up to 3 parts in 8 of the way to the pole
  c.amp = Math.min(c.amp, tdiv(e * 200, s.nq)); // and no further than the next rim
  c.tip = clip(tdiv(c.rho, 190), 0, 96); // how much we look into a rim, from half way up
}
// Across the half in hand: how far its curve moves it down the panel, how the seam swings, and the column of the painting
const DIP = new Int32Array(256), SWING = new Int32Array(256), COL = new Uint8Array(256);
// One half of a shell, its outside or its inside, on rows y0 to y1. sg is 1 for the lower half and -1 for the upper
function half(buf, c, sg, inside, y0, y1, heat, rn) {
  const cy = 64 * 256 + sg * c.rho, P = PROF[c.f], tw = (c.w * c.tip) >> 8;
  const kp = tdiv(128 * 65536, c.h), kr = tdiv(ROWS * 65536, c.h), kx = c.n, ph = ((c.ph + sg * (c.rho >> 1)) * kx) >> 8;
  const tile = c.tile, lut = c.lut, rim = PAINTS[c.p][3], line = PAINTS[c.p][2], inner = mix(PAINTS[c.p][4], HOT, heat);
  const lip = 200 + Math.min(c.rho >> 3, 300), shift = sg < 0 ? 192 : 64;
  for (let i = 0; i < 256; i++) {
    const w = (((inside ? 65536 - TURN[i] : TURN[i]) * kx) >> 8) + ph;
    DIP[i] = inside ? -((tw * OUT[i]) >> 8) : (tw * OUT[i]) >> 8;
    SWING[i] = sg * WAVE[i] * (SIN[(w & 255) << 2] >> 6);
    COL[i] = ((w + shift) & 255) >> 3;
  }
  for (let y = Math.max(y0, 0); y < Math.min(y1, H); y++) {
    const Y = (y * 256 + 128 - cy) * sg, yi = 128 + ((sg * Y * kp) >> 16);
    if (yi < 0 || yi > 256) continue;
    const r = (c.w * P[yi]) >> 8;
    if (r < 128) continue;
    const step = tdiv(127 * 65536, r), A = (c.amp * clip(256 - ((Y * kp) >> 15), 0, 300)) >> 8;
    // what stands round it keeps the lamp off it: a long shadow under the rim above, a short one in the cup below
    const sh = clip(Math.min(132 + ((y * 256 - 16384 + rn) >> 4), 150 + ((16384 + rn - y * 256) >> 3)), 132, 256);
    const rl = (clip(360 - yi, 205, 256) * sh) >> 8, rg = (clip(330 - iabs(yi - 84) * 3, 40, 256) * sh) >> 8;
    const x0 = Math.max((8192 - r) >> 8, 0), x1 = Math.min((8192 + r + 255) >> 8, W);
    let X = x0 * 256 + 128 - 8192, at = 128 * 65536 + X * step, was = 1 << 20;
    for (let p = y * W + x0, end = y * W + x1; p < end; p++, X += 256, at += step * 256) {
      const i = clip(at >> 16, 0, 255), z = Y - DIP[i], e = z - ((A * SWING[i]) >> 16);
      const d = (e * LEAN[was === 1 << 20 ? 0 : Math.min(iabs(e - was) >> 6, 63)]) >> 8, cov = Math.min(d + 128, r + 128 - iabs(X), 256);
      was = e;
      if (cov <= 0) continue;
      let col;
      if (inside) {
        col = mix(c.dim, inner, Math.max((DEEP[i] * clip(256 - (d >> 5), 60, 256)) >> 8, heat));
        if (d < 384) col = mix(rim, col, clip(d - 128, 0, 256));
      } else {
        col = lut[tile[Math.min((iabs(z) * kr) >> 16, 63) * COLS + COL[i]]];
        if (d < lip + 600) col = mix(mix(rim, line, clip(d - lip, 0, 256)), col, clip(d - lip - 344, 0, 256)); // the lip, and the line under it
        col = mix(c.dim, col, (LIT[i] * rl) >> 8);
        let g = (GLOSS[i] * rg) >> 8;
        if (heat && d < 2048) g = Math.min(g + ((heat * (2048 - Math.max(d, 0))) >> 12), 256);
        if (g > 0) col = mix(col, 0xffffff, g);
      }
      buf[p] = cov < 256 ? mix(buf[p], col, cov) : col;
    }
  }
}
export function draw(display, params) {
  const s = params.st, buf = params.buf || (params.buf = new Uint32Array(N));
  const b0 = (s.bg[0] >> 8) | (s.bg[1] & 0xff00) | ((s.bg[2] & 0xff00) << 8);
  for (let y = 0; y < H; y += 2) {
    const dy = ((y - 63) * (y - 63)) >> 2, p = y * W;
    for (let x = 0; x < W; x += 2) {
      const g = tdiv(200 * 500, 500 + dy + (x - 31) * (x - 31));
      buf[p + x] = buf[p + x + 1] = mix(0, b0, 40 + g);
    }
    buf.copyWithin(p + W, p, p + W);
  }
  const o = [];
  for (let j = 1; j < SL; j++) {
    const c = s.sh[(s.head + j) % SL];
    place(s, c);
    o.push(c);
  }
  const M = SL - 1, heat = (c) => clip(Math.min((c.a - ONE) >> 3, 300 - ((c.a - ONE) >> 7)), 0, 256); // the light that gets out when one cracks
  const L = (v) => v >> 8;
  // the insides from the outermost in, the whole one, then the outsides from the innermost out
  for (let j = M - 1; j >= 0; j--) {
    const c = o[j];
    if (c.a <= ONE + 400 || c.rho > 100 * 256) continue;
    const reach = ((c.w * c.tip) >> 8) + c.amp + 300, h = heat(c);
    half(buf, c, -1, true, L(16384 - c.rho - reach), L(16384 - c.rho + c.amp + 400), h, 40000);
    half(buf, c, 1, true, L(16384 + c.rho - c.amp - 400), L(16384 + c.rho + reach) + 1, h, 40000);
  }
  for (let j = 0; j < M; j++) {
    const c = o[j], n = j + 1 < M ? o[j + 1] : null;
    if (c.a < 2000) continue;
    const rn = n ? n.rho : 40000, ra = n ? ((n.w * n.tip) >> 8) + n.amp + 300 : 0; // where the next one out hides it
    const h = c.a > ONE ? heat(c) : clip(((ONE - c.a) >> 8), 0, 256);
    half(buf, c, -1, false, Math.max(L(16384 - c.rho - c.h), L(16384 - rn - ra)), L(16384 - c.rho + c.amp + 400), h, rn);
    half(buf, c, 1, false, L(16384 + c.rho - c.amp - 400), Math.min(L(16384 + c.rho + c.h) + 1, L(16384 + rn + ra) + 1), h, rn);
  }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
