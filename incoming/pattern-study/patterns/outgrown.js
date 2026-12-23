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
const SL = 8, COLS = 32, ROWS = 64; // shells at once, and the painting on one: half a repeat mirrored, from the seam to the pole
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
const TURN = new Int32Array(256), OUT = new Int32Array(256), LIT = new Int32Array(256), GLOSS = new Int32Array(256), DEEP = new Int32Array(256);
for (let i = 0, a = -256; i < 256; i++) {
  const x = i * 2 - 255;
  while (a < 255 && SIN[(a + 1) & 1023] <= x * 64) a++;
  const s = SIN[a & 1023];
  TURN[i] = (a + 256) * 64 + tdiv((x * 64 - s) * 64, Math.max(SIN[(a + 1) & 1023] - s, 1)); // 65536 to the turn
  OUT[i] = isqrt(65536 - x * x);
  const l = (OUT[i] * 215 - x * 150) >> 8, e = clip(iabs(x) - 205, 0, 50); // up and to the left
  LIT[i] = clip(46 + l + (x > 0 ? e * 2 : 0), 40, 256);
  const g = x + 122, h = x - 190;
  GLOSS[i] = clip(tdiv(250 * 300, 300 + g * g) - 22, 0, 256) + clip(tdiv(70 * 260, 260 + h * h) - 14, 0, 256);
  DEEP[i] = clip(120 + ((x * 90 + OUT[i] * 60) >> 8), 0, 256); // the inside, where the lamp gets to the far right of it
}
// base, light, dark, rim, inside
const PAINTS = [
  [0xe01c2c, 0xffe8c0, 0x34105c, 0xffb828, 0xff7a1e],
  [0xffb010, 0xfff6d0, 0xb01040, 0xe82030, 0x1e50d0],
  [0xf44a90, 0xfff0dc, 0x3a1478, 0xffd040, 0x20b8c8],
  [0xfff0d4, 0xe82838, 0x123c98, 0xf0a020, 0xe02838],
  [0xf46414, 0xfff0c8, 0x5a1030, 0x20c8b8, 0x8a24c0],
  [0xd89010, 0xfff0a0, 0x7a3a04, 0xfff8d8, 0xffe060],
  [0x0e46c8, 0xffe070, 0x08103c, 0xf0f4ff, 0xff3c5a],
  [0x0a9070, 0xfff0c0, 0x06303c, 0xffb030, 0xf0402c],
  [0x7a1cb0, 0xffa8d0, 0x1c0c48, 0x40e0d0, 0xffb42a],
  [0x1c2488, 0x48d8e8, 0x060a2c, 0xff6040, 0xffd048],
  [0x12b4c4, 0xfff4d0, 0x0a2a68, 0xff5a78, 0xffc030],
  [0x8acc20, 0xfffbe0, 0x0a5a48, 0xff4a8c, 0xff8a1e],
];
const SHADE = 0x10042c, HOT = 0xfff0c0;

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
// ---- the painting. A texel is two of the shell's four colours and how much of the second, 2 + 2 + 4 bits
let T = null, TI = 0;
// lay colour k where d, in 16ths of a texel, is inside
function lay(k, d) {
  const m = d + 8;
  if (m <= 0) return;
  const t = T[TI], u = (t & 15) > 7 ? (t >> 4) & 3 : t >> 6;
  T[TI] = m >= 15 ? k * 80 : (u << 6) | (k << 4) | m;
}
const span = (r, a, b) => Math.min(r - a, b - r) * 16; // between rows a and b
const dot = (q, r, c, R) => (R * 16 - isqrt((q * q * 9 + (r - c) * (r - c) * 16) * 16)) >> 0;
const leaf = (r, a, b, w) => { const t = clip(tdiv((r - a) * 256, b - a), 0, 256); return (tdiv(w * 4 * t * (256 - t), 4096)); }; // 16ths
function bake(c) {
  T = c.tile;
  for (let r = 0; r < ROWS; r++)
    for (let x = 0; x < COLS; x++) {
      const q = iabs(x * 2 - 31), o = 32 - q; // from the middle of the repeat, and from its edge
      TI = r * COLS + x;
      T[TI] = 0;
      // the broad band next to the seam
      const m = c.m;
      if (m === 0) {
        lay(1, leaf(r, 7, 36, 26) - q * 16);
        lay(2, leaf(r, 12, 32, 13) - q * 16);
        lay(3, leaf(r, 24, 38, 7) - o * 16);
      } else if (m === 1) {
        lay(2, (33 - r) * 16 - q * 13);
        lay(1, (25 - r) * 16 - q * 13);
        lay(0, (17 - r) * 16 - q * 13);
      } else if (m === 2) {
        lay(2, span(r, 6, 36));
        lay(1, dot(q, r, 21, 48));
        lay(0, dot(q, r, 21, 30));
        lay(3, dot(q, r, 21, 14));
      } else if (m === 3) {
        lay(1, dot(o, r, 6, 96) );
        lay(2, dot(o, r, 6, 74));
        lay(3, dot(o, r, 6, 52));
        lay(0, dot(o, r, 6, 30));
      } else if (m === 4) {
        lay(1, span(r, 6, 38));
        lay(2, (14 - iabs(r - 22)) * 16 - q * 9);
        lay(3, (7 - iabs(r - 22)) * 16 - q * 9);
      } else {
        lay(1, leaf(r, 4, 60, 15) - q * 16);
        lay(2, leaf(r, 4, 60, 6) - o * 16);
      }
      // the narrow one past it
      if (m !== 5) {
        const b = c.b;
        if (b === 0) {
          lay(2, span(r, 39, 42));
          lay(1, span(r, 44, 52));
        } else if (b === 1) {
          lay(3, span(r, 39, 41));
          lay(1, dot(o, r, 46, 14));
          lay(3, span(r, 51, 53));
        } else if (b === 2) {
          lay(2, span(r, 39, 53));
          lay(3, (iabs(r - 46) < 8 ? 7 : 0) * 16 - iabs((r - 46) * 32 - (q - 16) * 14));
        } else lay(1, leaf(r, 38, 60, 14) - o * 16);
      }
      lay(c.c, (r - 56) * 16);
      lay(2, span(r, 3, 6));
      lay(3, (3 - r) * 16 + 8);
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
  for (let t = 0; t < 256; t++) c.lut[t] = mix(PAINTS[p][t >> 6], PAINTS[p][(t >> 4) & 3], tdiv((t & 15) * 256, 15));
  const m = rnd(s, 6);
  c.m = m === s.lastM ? (m + 1) % 6 : m;
  s.lastM = c.m;
  c.b = rnd(s, 4);
  c.c = 1 + rnd(s, 3);
  c.n = 6 + rnd(s, 4);
  c.ph = rnd(s, 65536);
  c.sp = (40 + rnd(s, 40)) * (s.cold ? 1 : -1);
  bake(c);
}
function newState() {
  const sh = [];
  for (let i = 0; i < SL; i++) sh.push({ a: 0, v: 0, f: 0, p: 0, m: 0, b: 0, c: 1, n: 8, ph: 0, sp: 0, lut: new Uint32Array(256), tile: new Uint8Array(ROWS * COLS) });
  return { rs: 1, acc: 0, t: 0, init: false, k1: 0, k3: 0, k4: 0, want: 512, nq: 512, sh, head: 0, wait: 60, run: 0, cold: 0, last: [99, 99], lastF: 9, lastM: 9, bg: [0, 0, 0] };
}
function beat(s) {
  s.head = (s.head + SL - 1) % SL;
  born(s, s.head);
  if (s.run > 0) s.run--;
  else if (rnd(s, 100) < 16) s.run = 2;
  s.wait = s.run ? 34 : 100 + rnd(s, 80);
}
function tick(s) {
  s.t++;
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
    s.wait = 30;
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
  const e = 12032 + s.k3 * 17;
  c.rho = (e * (u + (((bent - u) * iabs(s.k3)) >> 8))) >> 12;
  if (q > 4096) c.rho += (Math.min(q - 4096, 8192) * 24000) >> 12;
  const w1 = (19 * 256 + s.k4 * 10);
  if (a < 4096) {
    const z = 4096 - Math.max(a, 0);
    c.w = (w1 * (4096 - ((((z * z) >> 12) * 3400) >> 12))) >> 12;
  } else c.w = w1 + (((31 * 256 - w1) * u) >> 12);
  c.h = (c.w * SHAPES[c.f][33]) >> 8;
  c.amp = (c.h * (s.k1 + 256)) >> 10; // the seam's petals, up to half the way to the pole
  c.tip = clip(tdiv(c.rho, 190), 0, 96); // how much we look into a rim, from half way up
}
// One half of a shell, its outside or its inside, on rows y0 to y1. sg is 1 for the lower half and -1 for the upper
function half(s, buf, c, sg, inside, y0, y1, heat, shy, shk) {
  const cy = 64 * 256 + sg * c.rho, P = PROF[c.f], tw = (c.w * c.tip) >> 8;
  const kp = tdiv(128 * 65536, c.h), kr = tdiv(ROWS * 65536, c.h);
  const ph = c.ph + sg * (c.rho >> 1), n = c.n, tile = c.tile, lut = c.lut, half = sg < 0 ? 128 : 0;
  const inner = mix(PAINTS[c.p][4], HOT, heat), rim = PAINTS[c.p][3];
  for (let y = Math.max(y0, 0); y < Math.min(y1, H); y++) {
    const Y = (y * 256 + 128 - cy) * sg, yi = 128 + ((sg * Y * kp) >> 16);
    if (yi < 0 || yi > 256) continue;
    const r = (c.w * P[yi]) >> 8;
    if (r < 128) continue;
    const step = tdiv(127 * 65536, r), fade = clip(256 - ((Y * kp) >> 15), 0, 300), A = (c.amp * fade) >> 8;
    const rl = clip(300 - yi - (yi >> 2), 120, 256), rg = clip(256 - iabs(yi - 84) * 3, 0, 256) + clip((yi - 210) * 2, 0, 60);
    const sh = shk ? clip(((y * 256 - shy) * sg * -1) >> 3, 90, 256) : 256;
    const x0 = Math.max((8192 - r) >> 8, 0), x1 = Math.min((8192 + r + 255) >> 8, W);
    for (let x = x0, p = y * W + x0; x < x1; x++, p++) {
      const X = x * 256 + 128 - 8192, i = clip(128 + ((X * step) >> 16), 0, 255);
      const edge = clip(r + 128 - iabs(X), 0, 256);
      if (!inside) {
        const w = (((TURN[i] * n) >> 8) + ((ph * n) >> 8)) & 255, d = Y - ((tw * OUT[i]) >> 8) - sg * ((A * SIN[w << 2]) >> 14);
        const cov = d + 128;
        if (cov <= 0) continue;
        const R = clip((Math.max(d, 0) * kr) >> 16, 0, 63);
        let col = lut[tile[R * COLS + (((w + 64 + half) & 255) >> 3)]];
        let l = (LIT[i] * rl) >> 8;
        l = (l * sh) >> 8;
        col = mix(SHADE, col, l);
        const g = Math.min(((GLOSS[i] * rg) >> 8) + (heat && d < 2048 ? (heat * (2048 - Math.max(d, 0))) >> 12 : 0), 256);
        if (g > 0) col = mix(col, 0xffffff, (g * sh) >> 8);
        buf[p] = mix(buf[p], col, Math.min(cov, edge));
      } else {
        const w = ((((65536 - TURN[i]) * n) >> 8) + ((ph * n) >> 8)) & 255, d = Y + ((tw * OUT[i]) >> 8) - sg * ((A * SIN[w << 2]) >> 14);
        const cov = d + 128;
        if (cov <= 0) continue;
        const l = Math.max((DEEP[i] * clip(256 - (d >> 5), 60, 256)) >> 8, heat);
        let col = mix(SHADE, inner, l);
        if (d < 384) col = mix(rim, col, clip(d - 128, 0, 256));
        buf[p] = mix(buf[p], col, Math.min(cov, edge));
      }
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
  const M = SL - 1, heat = (c) => clip(256 - ((c.a - ONE) >> 8) - ((c.a - ONE) >> 9), 0, 256);
  const L = (v) => v >> 8;
  // the insides from the outermost in, the whole one, then the outsides from the innermost out
  for (let j = M - 1; j >= 0; j--) {
    const c = o[j];
    if (c.a <= ONE + 400 || c.rho > 100 * 256) continue;
    const reach = ((c.w * c.tip) >> 8) + c.amp + 300, h = heat(c);
    half(s, buf, c, -1, true, L(16384 - c.rho - reach), L(16384 - c.rho + c.amp + 400), h, 0, 0);
    half(s, buf, c, 1, true, L(16384 + c.rho - c.amp - 400), L(16384 + c.rho + reach) + 1, h, 0, 0);
  }
  for (let j = 0; j < M; j++) {
    const c = o[j], n = j + 1 < M ? o[j + 1] : null;
    if (c.a < 2000) continue;
    const rn = n ? n.rho : 40000, ra = n ? ((n.w * n.tip) >> 8) + n.amp + 300 : 0; // where the next one out hides it
    const h = c.a > ONE ? heat(c) : clip(((ONE - c.a) >> 8), 0, 256), sh = n && n.rho < 16384 ? 1 : 0;
    half(s, buf, c, -1, false, Math.max(L(16384 - c.rho - c.h), L(16384 - rn - ra)), L(16384 - c.rho + c.amp + 400), h, 16384 - rn, 0);
    half(s, buf, c, 1, false, L(16384 + c.rho - c.amp - 400), Math.min(L(16384 + c.rho + c.h) + 1, L(16384 + rn + ra) + 1), h, 16384 + rn, 0);
  }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
