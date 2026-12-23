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
const WIDEST = PROF.map((p) => Math.max(...p));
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
  [0xff8468, 0xffffd8, 0x8c0c48, 0x18c0e8, 0x2438d0],
  [0xc80868, 0xffb8a0, 0x28063c, 0xffd030, 0x10c890],
  [0x0840d8, 0xffd840, 0x040c48, 0xe8f0ff, 0xff2c50],
  [0x009868, 0xffecb0, 0x043048, 0xffa818, 0xf83418],
  [0x7c10c0, 0xff90c8, 0x180850, 0x30e8d0, 0xffac18],
  [0x1818a0, 0x30d8f0, 0x060838, 0xff5030, 0xffc830],
  [0x00a8c8, 0xfff4c0, 0x082078, 0xff4870, 0xffb818],
  [0x80cc10, 0xfffbc8, 0x065848, 0xff3888, 0xff8010],
  [0x70d0ff, 0x2030d0, 0x081470, 0xff4890, 0xff9020],
  [0x00c868, 0xf8ff90, 0x003c50, 0xffe0f0, 0xc020a0],
];
const HOT = 0xfff4d0;
// what a height is worth across a line that climbs i / 4 LEDs a LED, and how far up and down the line is half a LED wide
const LEAN = new Int32Array(64), REACH = new Int32Array(64);
for (let i = 0; i < 64; i++) {
  REACH[i] = isqrt(65536 + i * i * 4096) >> 1;
  LEAN[i] = tdiv(128 * 256, REACH[i]);
}
// a seam's way up and down, 256 to the petal: they are narrower than what is between them
const PETAL = new Int32Array(256);
for (let i = 0; i < 256; i++) PETAL[i] = ((SIN[i * 4] >> 6) * (256 - clip(SIN[i * 4] >> 8, -44, 64))) >> 8;
// the light behind them all, at every other LED
const GLOW = new Uint8Array(32 * 64), HAZE = new Uint32Array(60);
for (let x = 0; x < W; x += 2) for (let y = 0; y < H; y += 2) GLOW[x * 32 + (y >> 1)] = tdiv(50 * 500, 500 + (((y - 63) * (y - 63)) >> 2) + (x - 31) * (x - 31));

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
const over = (a, b) => Math.max((a & 0xff0000) - (b & 0xff0000), 0) | Math.max((a & 0xff00) - (b & 0xff00), 0) | Math.max((a & 255) - (b & 255), 0);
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
        TI = (m * COLS + x) * CUT + r;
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
        TI = (b * COLS + x) * (ROWS - CUT) + r - CUT;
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
  s.cold ^= 8;
  let p = s.cold + rnd(s, 8);
  while (s.last.includes(p)) p = s.cold + ((p + 1) & 7);
  s.last = [p, ...s.last.slice(0, 3)];
  // no two are quite one paint, nor one size
  const q = s.cold + rnd(s, 8), much = rnd(s, 64);
  for (let i = 0; i < 5; i++) c.pal[i] = mix(PAINTS[p][i], PAINTS[q][i], much);
  c.size = 232 + rnd(s, 45);
  const P = c.pal;
  // the paint is kept as what the lamp adds to what it looks like in the dark
  c.dim = mix(0, mix(P[0], P[2], 128), 80);
  for (let t = 0; t < 256; t++) c.lut[t] = over(mix(P[t >> 6], P[(t >> 4) & 3], tdiv((t & 15) * 256, 15)), c.dim);
  // from the rim in: the lip, the line under it, and the paint
  for (let t = 0; t < 38; t++) c.lip[t] = over(mix(mix(P[3], P[2], Math.min(t * 16, 256)), P[0], clip(t * 16 - 344, 0, 256)), c.dim);
  let m = rnd(s, 8);
  if (m === s.lastM) m = (m + 1) % 8;
  s.lastM = m;
  const b = m === 5 ? 12 : rnd(s, 12), rest = ROWS - CUT;
  for (let x = 0; x < COLS; x++) {
    c.tile.set(BROAD.subarray((m * COLS + x) * CUT, (m * COLS + x + 1) * CUT), x * ROWS);
    c.tile.set(CAPS.subarray((b * COLS + x) * rest, (b * COLS + x + 1) * rest), x * ROWS + CUT);
  }
  c.n = 7 + rnd(s, 3);
  c.ph = rnd(s, 65536);
  c.sp = (40 + rnd(s, 40)) * (s.cold ? 1 : -1);
}
function newState() {
  const sh = [];
  for (let i = 0; i < SL; i++) sh.push({ a: 0, v: 0, f: 0, size: 256, pal: new Uint32Array(5), dim: 0, lip: new Uint32Array(38), n: 8, ph: 0, sp: 0, lut: new Uint32Array(256), tile: new Uint8Array(ROWS * COLS) });
  return { rs: 1, acc: 0, init: false, k1: 0, k3: 0, k4: 0, want: 512, nq: 512, sh, head: 0, wait: 60, run: 0, cold: 0, last: [99, 99, 99, 99], lastF: 9, lastM: 9, bg: [0, 0, 0] };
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
    if (j === 1 && c.a > to) {
      c.a = to; // the whole one stops when it is as big as it gets
      c.v = 0;
    }
    c.ph = (c.ph + c.sp) & 65535;
    to = c.a + ONE;
  }
  // and what is inside it shows as soon as there is a crack
  s.sh[s.head].a = clip((s.sh[(s.head + 1) % SL].a - ONE) * 3, 0, 12000);
  const p = s.sh[(s.head + 1) % SL].pal, bg = mix(p[2], p[4], 40);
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
  const bent = s.k3 < 0 ? (u * u) >> 12 : s.k3 ? isqrt(u << 12) : 0;
  const e = 13300 + s.k3 * 16;
  c.rho = (e * (u + (((bent - u) * iabs(s.k3)) >> 8))) >> 12;
  if (q > 4096) c.rho += (Math.min(q - 4096, 8192) * 24000) >> 12;
  const w1 = ((20 * 256 + s.k4 * 10) * c.size) >> 8;
  if (a < 4096) {
    const z = 4096 - Math.max(a, 0);
    c.w = (w1 * (4096 - ((((z * z) >> 12) * 3400) >> 12))) >> 12;
  } else c.w = w1 + (((34 * 256 - w1) * u) >> 12);
  c.h = (c.w * SHAPES[c.f][33]) >> 8;
  c.amp = (((c.h * (s.k1 + 256)) >> 9) * (s.k1 + 512) * 3) >> 13; // the seam's petals, up to a quarter of the way to the pole
  c.amp = Math.min(c.amp, tdiv(e * 110, s.nq)); // and no further than half way to the next rim
  c.edge = Math.min((c.rho >> 1) - 256, 200 + (c.rho >> 3), tdiv(e * 20, s.nq)); // how wide its lip is: there is none until it opens
  c.tip = clip(tdiv(c.rho, 190), 0, 96); // how much we look into a rim, from half way up
}
// The halves of them all, two a shell, along each column of LEDs. A row k is counted from the middle of the
// panel out, so that both halves of a shell read the same. FRONT and BACK are where its rim crosses the column on our side
// and on the far one, and FS and BS how steeply; RAD is how wide it is at row k; and it is solid from row TOP to row END,
// and gone by row GONE, in the columns that far from the middle
const M = SL, FRONT = new Int32Array(M * 2 * W), BACK = new Int32Array(M * 2 * W), FS = new Uint8Array(M * 2 * W), BS = new Uint8Array(M * 2 * W);
const RAD = new Int32Array(M * 2 * H), TOP = new Int32Array(M * 2 * 32), END = new Int32Array(M * 2 * 32), GONE = new Int32Array(M * 2 * 32);
const STEP = new Int32Array(H), ROWL = new Int32Array(H), ROWG = new Int32Array(H);
const FRONTA = new Int32Array(M * 2 * W), FRONTB = new Int32Array(M * 2 * W), BACKA = new Int32Array(M * 2 * W), BACKB = new Int32Array(M * 2 * W);
const row = (v) => (v + 127) >> 8; // the first row whose middle is past v
const HOTLIP = new Uint32Array(38), DEPTH = new Uint32Array(65);
const LINE = new Int32Array(W + 2); // a rim, with a column to spare at both ends
const wide = (c) => Math.min((c.w * WIDEST[c.f] + 255) >> 8, 8191); // as far out as it gets
const across = (c, x) => clip((128 * 65536 + (x * 256 - 8064) * tdiv(127 * 65536, c.w)) >> 16, 0, 255); // where a column is across its rim
function rims(c, h, sg, back) {
  const l = LINE, tw = (c.w * c.tip) >> 8, ph = (c.ph + sg * (c.rho >> 1)) * c.n;
  const x0 = (8192 - wide(c)) >> 8, x1 = W - x0, to = back ? BACK : FRONT, st = back ? BS : FS, from = back ? BACKA : FRONTA, full = back ? BACKB : FRONTB;
  for (let x = x0; x < x1; x++) {
    const i = across(c, x), dip = (tw * OUT[i]) >> 8;
    l[x + 1] = c.rho + (back ? -dip : dip) + ((c.amp * WAVE[i] * PETAL[((sg * (back ? ph - TURN[i] * c.n : ph + TURN[i] * c.n)) >> 8) & 255]) >> 16);
  }
  l[x0] = l[x0 + 1];
  l[x1 + 1] = l[x1];
  for (let x = 0, p = h * W; x < W; x++, p++) {
    const on = x >= x0 && x < x1;
    to[p] = on ? l[x + 1] : c.rho;
    st[p] = on ? Math.min(iabs(l[x + 2] - l[x]) >> 7, 63) : 0;
    from[p] = clip(row(to[p] - REACH[st[p]]), -64, 64);
    full[p] = clip(row(to[p] + REACH[st[p]]), -64, 64);
  }
}
function shape(c, h, sg) {
  const kp = tdiv(128 * 65536, c.h), P = PROF[c.f], b = h * H + 64, q = h * 32;
  const k0 = clip((c.rho - c.reach) >> 8, -64, 62) & ~1, k1 = clip((((c.rho + c.h) >> 8) + 2) & ~1, k0 + 2, 64), kc = clip(c.rho >> 8, k0, k1 - 1);
  for (let k = k0; k < k1; k++) {
    const yi = 128 + ((sg * (k * 256 + 128 - c.rho) * kp) >> 16), r = yi < 0 || yi > 256 ? 0 : (c.w * P[yi]) >> 8;
    RAD[b + k] = r < 128 ? 0 : r;
  }
  let n = 32;
  for (let k = kc; k < k1; k++) while (n > RAD[b + k] >> 8) END[q + --n] = k;
  while (n > 0) END[q + --n] = k1;
  for (let k = k1 - 1; k >= kc; k--) while (n < 32 && n < (RAD[b + k] + 255) >> 8) GONE[q + n++] = k + 1;
  while (n < 32) GONE[q + n++] = kc;
  for (let k = kc - 1; k >= k0; k--) while (n > RAD[b + k] >> 8) TOP[q + --n] = k + 1;
  while (n > 0) TOP[q + --n] = k0;
  c.k0 = k0;
  c.k1 = k1;
  rims(c, h, sg, false);
  if (c.open) rims(c, h, sg, true);
}
// where what is inside a half hides it, all of them together
const HOLEA = new Int32Array(M * 2 * W), HOLEB = new Int32Array(M * 2 * W);
function hole(m, h) { // m is the next one in, on this side
  for (let x = 0, o = h * W, i = o - 128; x < W; x++, o++, i++) {
    const q = h * 32 - 64 + (x < 32 ? 31 - x : x - 32);
    let a = 64, b = 64;
    if (m) {
      a = Math.max(m.open ? Math.min(FRONTB[i], BACKB[i]) : FRONTB[i], TOP[q]);
      b = END[q];
      if (b <= a) a = b = 64;
      if (h > 3 && HOLEA[i] < HOLEB[i]) {
        if (a >= b) {
          a = HOLEA[i];
          b = HOLEB[i];
        } else if (a <= HOLEB[i] && HOLEA[i] <= b) {
          a = Math.min(a, HOLEA[i]);
          b = Math.max(b, HOLEB[i]);
        }
      }
    }
    HOLEA[o] = a;
    HOLEB[o] = b;
  }
}
// the outside of a half, as far as the rim of the next one out hides it
function outside(buf, c, n, h, sg, heat) {
  const b = h * H + 64, kr = tdiv(ROWS * 65536, c.h + 520), tw = (((c.w * c.tip) >> 8) * kr) >> 8, kp = tdiv(128 * 65536, c.h), rn = n ? n.rho : 40000;
  const ph = (c.ph + sg * (c.rho >> 1)) * c.n + (sg < 0 ? 49152 : 16384);
  // one just born glows, all of it, and cools to its paint as it grows
  const young = c.a < ONE ? (heat * 7) >> 3 : 0, dim = mix(c.dim, HOT, young), white = 255 - Math.max(dim >> 16, (dim >> 8) & 255, dim & 255); // what is left for the gloss
  const { tile, lut } = c, lip = c.edge, deep = lip + 600;
  for (let t = 0; t < 38; t++) HOTLIP[t] = mix(c.lip[t], 0xffffff, (heat * (44 - t)) >> 6);
  const last = n ? Math.min(c.k1, row(n.rho + n.reach)) : c.k1;
  for (let k = c.k0; k < last; k++) {
    const y = sg * (k * 256 + 128), yi = 128 + ((sg * (k * 256 + 128 - c.rho) * kp) >> 16);
    STEP[k + 64] = tdiv(127 * 65536, Math.max(RAD[b + k], 128));
    // what stands round it keeps the lamp off it: a long shadow under the rim above, a short one in the cup below
    const sh = clip(Math.min(132 + ((y + rn) >> 4), 150 + ((rn - y) >> 3)), 132, 256);
    ROWL[k + 64] = (((clip(360 - yi, 205, 256) * sh) >> 8) * (256 - young)) >> 8;
    ROWG[k + 64] = (clip(330 - iabs(yi - 84) * 3, 0, 256) * sh) >> 8;
  }
  const x0 = (8192 - wide(c)) >> 8, up = sg < 0 ? 63 : 64;
  for (let x = x0; x < W - x0; x++) {
    const X = x * 256 - 8064, a = h * 32 + (X < 0 ? 31 - x : x - 32), o = h * W + x, f = FRONT[o], s = FS[o], lean = LEAN[s], ir = across(c, x);
    let end = Math.min(GONE[a], last), k = Math.max(FRONTA[o], c.k0);
    if (n) {
      const t = Math.max(FRONTB[o + 128], TOP[a + 64]);
      if (t < END[a + 64]) end = Math.min(end, t);
    }
    for (let p = x * H + up + sg * k, d = (((128 - f) * lean) >> 8) + k * lean; k < end; k++, p += sg, d += lean) {
      const cov = Math.min(RAD[b + k] + 128 - iabs(X), 256, d + 128), onlip = d < deep;
      if (cov <= 0) continue;
      const i = onlip ? ir : clip((128 * 65536 + X * STEP[k + 64]) >> 16, 0, 255);
      const g = (GLOSS[i] * ROWG[k + 64]) >> 8, l = (((LIT[i] * ROWL[k + 64]) >> 8) * (256 - g)) >> 8;
      let col;
      if (onlip) col = HOTLIP[Math.max((d - lip) >> 4, 0)];
      else {
        col = lut[tile[(((TURN[i] * c.n + ph) >> 5) & 0x7c0) + (iabs((((k * 256 + 128 - c.rho) * kr) >> 8) - ((tw * OUT[i]) >> 8)) >> 8)]];
      }
      col = dim + (((((col & 0xff00ff) * l) >>> 8) & 0xff00ff) | ((((col & 0xff00) * l) >>> 8) & 0xff00)) + ((g * white) >> 8) * 0x10101;
      buf[p] = cov < 256 ? mix(buf[p], col, cov) : col;
    }
  }
}
// and the inside, but for what the next one in hides
function inside(buf, c, h, sg, heat) {
  const b = h * H + 64, dim = c.dim, inner = over(mix(c.pal[4], HOT, heat), dim), rim = c.pal[3], x0 = (8192 - wide(c)) >> 8, up = sg < 0 ? 63 : 64;
  for (let l = 0; l <= 64; l++) DEPTH[l] = dim + (((((inner & 0xff00ff) * l) >>> 6) & 0xff00ff) | ((((inner & 0xff00) * l) >>> 6) & 0xff00));
  for (let x = x0; x < W - x0; x++) {
    const X = x * 256 - 8064, a = h * 32 + (X < 0 ? 31 - x : x - 32), o = h * W + x, f = BACK[o], lean = LEAN[BS[o]], lit = DEEP[across(c, x)], by = row(f + 3 * REACH[BS[o]]);
    let k = Math.max(BACKA[o], c.k0), t = Math.max(FRONTB[o], TOP[a]);
    const end = Math.min(GONE[a], t < END[a] ? t : c.k1);
    const from = HOLEA[o], to = HOLEB[o];
    for (; k < end; k++) {
      if (k >= from && k < to) k = to;
      if (k >= end) break;
      const d = (((128 - f) * lean) >> 8) + k * lean, cov = Math.min(d + 128, RAD[b + k] + 128 - iabs(X), 256);
      if (cov <= 0) continue;
      const p = x * H + up + sg * k;
      let col = DEPTH[Math.max((lit * Math.max(256 - (d >> 5), 60)) >> 10, heat >> 2)];
      if (k < by) col = mix(rim, col, clip(d - 128, 0, 256));
      buf[p] = cov < 256 ? mix(buf[p], col, cov) : col;
    }
  }
}
export function draw(display, params) {
  const s = params.st, buf = params.buf || (params.buf = new Uint32Array(N));
  const b0 = (s.bg[0] >> 8) | (s.bg[1] & 0xff00) | ((s.bg[2] & 0xff00) << 8), o = [];
  for (let i = 0; i < 60; i++) HAZE[i] = mix(0, b0, 40 + i * 4);
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) buf[x * H + y] = HAZE[GLOW[(x >> 1) * 64 + (y >> 1)]];
  for (let j = 0; j < M; j++) {
    const c = s.sh[(s.head + j) % SL];
    place(s, c);
    o.push(c);
    c.open = c.a > ONE + 400;
    c.reach = ((c.w * c.tip) >> 8) + c.amp + 300;
    c.on = c.a >= 2000 && c.rho - c.reach < 16384;
    if (!c.on) continue;
    shape(c, j * 2, -1);
    shape(c, j * 2 + 1, 1);
    if (!c.open) continue;
    const m = j && o[j - 1].on ? o[j - 1] : null;
    hole(m, j * 2);
    hole(m, j * 2 + 1);
  }
  const heat = (c) => clip(Math.min((c.a - ONE) >> 3, 300 - ((c.a - ONE) >> 7)), 0, 256); // the light that gets out when one cracks
  // the insides from the outermost in, then the outsides from the innermost out
  for (let j = M - 1; j >= 0; j--) {
    const c = o[j];
    if (!c.on || !c.open) continue;
    inside(buf, c, j * 2, -1, heat(c));
    inside(buf, c, j * 2 + 1, 1, heat(c));
  }
  for (let j = 0; j < M; j++) {
    const c = o[j], n = j + 1 < M && o[j + 1].on ? o[j + 1] : null, h = c.a > ONE ? heat(c) : clip((ONE - c.a) >> 7, 0, 256);
    if (!c.on) continue;
    outside(buf, c, n, j * 2, -1, h);
    outside(buf, c, n, j * 2 + 1, 1, h);
  }
  for (let x = 0, p = 0; x < W; x++)
    for (let y = 0; y < H; y++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
