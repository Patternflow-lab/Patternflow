// ===== Patternflow pattern =====
// Title:   When the Cat's Away
// Family:  underthecloth
// Fabric:  cloth
// Idea:    A checked cloth lies flat, and something runs about underneath it. It can only be seen by what it does to the checks: they climb over it, stretch round it and lie down again behind it in little waves. Two of them tear about, stop dead at the same moment and flatten themselves, and one breath later they are off again.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the lump that runs about under the carpet in the old cartoons, and the wave equation of a stretched sheet, pushed up by whatever is beneath it. Pattern round 735
// Round:   735
// ===============================
// @matrix 64x128
// @knobs Tail=-1..1, Mice=1..6, Spots=-1..1, Colour=0..1
// Buttons: K1 tap bangs on the cloth. A ring runs out from the middle and everything under it jumps and bolts. For a second after that it does nothing.
// Knob 1: Tail. How long the thing under the cloth is, from a ball to a snake.
// Knob 2: Mice. How many there are, from one great lump to six small ones.
// Knob 3: Weave. The pattern of the cloth, from stripes that lie across, by way of checks, to stripes that stand up.
// Knob 4: Colour. Red checks, then yellow, then green, then blue.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 8333, GW = 36, GH = 80, CELLS = GW * GH, FH = 152, MOST = 6, BEADS = 19, PAST = 64; // a tick is in microseconds, 120 a second; the cloth is worked out on cells two LEDs wide, two cells more on each side than can be seen; and it goes on below the foot of the panel, because what is there rises into sight
const SETS = [ // the spots and the cloth, each lit, lying flat and turned away from the lamp. The panel makes every colour stronger than it is written
  [0xfefefb, 0xf7efe5, 0x8a546d, 0xd5795a, 0x9e2330, 0x430c25],
  [0xfefdfe, 0xf9ebf0, 0x7f5795, 0xdd8aac, 0x9a2663, 0x380c42],
  [0xffffff, 0xebf0f9, 0x5a5ca1, 0x6ba1d7, 0x26419a, 0x120637],
  [0xffffff, 0xf1f6e7, 0x3f7380, 0xa3de86, 0x26734b, 0x0d2b35],
];
const SIZE = [5120, 4096, 3520, 3140, 2860, 2640], FIT = [256, 200, 232, 180, 244, 190]; // how big one is when there are so many, 256ths of an LED, and how big each is of that
const LOW = [-256, 256, -256, 0], HIGH = [256, 1536, 256, 256]; // where the knobs begin and end, 256ths
const ACROSS = 1024, DOWN = 1774, SPOT = 300; // from one spot to the next beside it and to the next but one below it, and how big a spot is from the middle, 64ths of an LED
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // red and blue at once, then green
const over = (a, b) => Math.trunc(a / b);
const root = (v) => { let r = 0; for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const DOME = ints(257), LEAN = ints(512), ramp = new Uint32Array(2 * 128);
const newState = () => ({
  acc: 0, first: 1, seed: 0, count: 0, tone: -1, rest: 0, duck: 0, hush: 0, left: 0, beat: 0, k: ints(4), want: ints(4),
  h: new Int16Array(CELLS), v: new Int16Array(CELLS), b: new Int16Array(CELLS), dark: new Uint8Array(CELLS), // how high the cloth is, 512ths of an LED, how fast it is rising, 4096ths a tick, what is under it, and the shadow on it
  x: ints(MOST), y: ints(MOST), vx: ints(MOST), vy: ints(MOST), tx: ints(MOST), ty: ints(MOST), up: ints(MOST), wait: ints(MOST), go: ints(MOST), run: ints(MOST), at: ints(MOST), px: ints(MOST * PAST), py: ints(MOST * PAST),
});
const roll = (s) => { let h = Math.imul((s.seed + s.count++) | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const many = (s) => clip((s.k[1] + 128) >> 8, 1, MOST);

function aim(s, i, n) { // somewhere a good run away, and not where another one is going
  let best = -1000000;
  for (let t = 0; t < 6; t++) {
    const h = roll(s), x = (10 + (h % 44)) << 8, y = (24 + ((h >>> 8) % 98)) << 8, far = root(((x - s.x[i]) >> 3) ** 2 + ((y - s.y[i]) >> 3) ** 2);
    let c = -Math.abs(far - 2100);
    for (let j = 0; j < n; j++) if (j !== i) c -= Math.max(0, 2000 - root(((x - s.tx[j]) >> 3) ** 2 + ((y - s.ty[j]) >> 3) ** 2));
    if (c > best) best = c, s.tx[i] = x, s.ty[i] = y;
  }
  const dx = (s.tx[i] - s.x[i]) >> 3, dy = (s.ty[i] - s.y[i]) >> 3, d = root(dx * dx + dy * dy) + 1, side = roll(s) & 1 ? 4600 : -4600; // it sets off to one side and curves round
  s.vx[i] += over(-dy * side, d), s.vy[i] += over(dx * side, d), s.go[i] = 1, s.wait[i] = 110;
}
const busy = (s) => { let c = 0; for (let i = 0; i < MOST; i++) c += s.go[i]; return c; };
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i], e = d >> 4; s.k[i] += e ? e : d > 0 ? 1 : 0; }
  const n = many(s), big = SIZE[n - 1], { h, v, b } = s;
  s.rest -= s.rest > 0 ? 1 : 0, s.duck -= s.duck > 0 ? 1 : 0, s.beat++;
  if (--s.left <= 0) { // they all stop dead together, and they are all off again together
    s.hush ^= 1, s.left = s.hush ? 96 + (roll(s) & 63) : 260 + (roll(s) & 255);
    for (let i = 0; i < MOST; i++) s.go[i] = 0, s.wait[i] = 1 + i * 11;
  }
  b.fill(0);
  const gap = ((s.k[0] + 256) * (s.k[0] + 256)) >> 8, top = 4300 - gap; // from one bead of it to the next, 0 to 4 LEDs, and how fast it goes: a long one has more to carry
  for (let i = 0; i < MOST; i++) {
    const awake = i < n;
    if (awake && !s.hush && --s.wait[i] <= 0) {
      if (s.go[i]) s.go[i] = 0, s.wait[i] = 24 + (roll(s) & 63);
      else if (busy(s) < (n > 3 ? 2 : 1)) aim(s, i, n);
      else s.wait[i] = 5;
    }
    if (s.go[i]) {
      const dx = (s.tx[i] - s.x[i]) >> 3, dy = (s.ty[i] - s.y[i]) >> 3, d = root(dx * dx + dy * dy) + 1, fast = Math.min(top, d * 7 + 400);
      s.vx[i] += ((over(dx * fast, d) - s.vx[i]) * 24) >> 8, s.vy[i] += ((over(dy * fast, d) - s.vy[i]) * 24) >> 8;
      if (d < 160) s.wait[i] = Math.min(s.wait[i], 4);
    } else s.vx[i] -= over(s.vx[i], 7), s.vy[i] -= over(s.vy[i], 7);
    s.x[i] += s.vx[i] >> 4, s.y[i] += s.vy[i] >> 4;
    s.run[i] += root((s.vx[i] >> 2) ** 2 + (s.vy[i] >> 2) ** 2) >> 2;
    const o = i * PAST;
    if (s.run[i] >= 512) s.run[i] -= 512, s.at[i] = (s.at[i] + 1) & (PAST - 1), s.px[o + s.at[i]] = s.x[i], s.py[o + s.at[i]] = s.y[i]; // where it has been, every two LEDs
    const to = !awake || s.duck ? 0 : s.hush ? 1500 + ((s.beat + i * 3) & 8 ? 160 : 0) : s.go[i] ? 4096 : 3300, e = to - s.up[i]; // when they hide they hold their breath, but they shake
    s.up[i] += e > 0 ? (e * 20 + 255) >> 8 : (e * (s.duck ? 40 : 9)) >> 8;
    if (s.up[i] < 60) continue;
    const r0 = (big * FIT[i]) >> 8;
    for (let q = 0; q < BEADS; q++) {
      const back = q * gap;
      let X = s.x[i], Y = s.y[i];
      if (back) {
        const past = back - s.run[i], a = past < 0 ? -1 : past >> 9, f = past < 0 ? over(back * 256, s.run[i]) : (past & 511) >> 1; // between which two of the places it has been
        const ax = a < 0 ? X : s.px[o + ((s.at[i] - a) & (PAST - 1))], ay = a < 0 ? Y : s.py[o + ((s.at[i] - a) & (PAST - 1))], z = o + ((s.at[i] - a - 1) & (PAST - 1));
        X = ax + (((s.px[z] - ax) * f) >> 8), Y = ay + (((s.py[z] - ay) * f) >> 8);
      }
      const r = (r0 * (256 - q * 6)) >> 9, high = ((r * 4) * s.up[i]) >> 12, cx = (X >> 1) + 512, cy = (Y >> 1) + 512, rr = (r * r) >> 8, inv = over(4194304, rr);
      const x1 = Math.min(GW - 1, (cx + r) >> 8), y1 = Math.min(GH - 1, (cy + r) >> 8), x0 = Math.max(0, (cx - r + 255) >> 8);
      for (let y = Math.max(0, (cy - r + 255) >> 8); y <= y1; y++) {
        const dy = y * 256 - cy, e = rr - ((dy * dy) >> 8);
        for (let x = x0, p = y * GW + x0; x <= x1; x++, p++) {
          const dx = x * 256 - cx, g = e - ((dx * dx) >> 8);
          if (g > 0) { const z = (high * DOME[(g * inv) >> 14]) >> 8; if (z > b[p]) b[p] = z; }
        }
      }
      if (!gap) break;
    }
  }
  for (let y = 1; y < GH - 1; y++) for (let x = 1, p = y * GW + 1; x < GW - 1; x++, p++) {
    const u = h[p], w = v[p] + (((h[p - 1] + h[p + 1] + h[p - GW] + h[p + GW] - 4 * u) * 61) >> 5) - ((u * 5) >> 5);
    v[p] = w - ((w * 70) >> 10);
  }
  for (let p = 0; p < CELLS; p++) {
    const u = h[p] + (v[p] >> 3), w = b[p];
    if (u < w) v[p] = Math.min(4900, Math.max(v[p], (w - h[p]) * 4)), h[p] = w;
    else h[p] = u;
  }
  for (let p = 0; p < CELLS; p += GW) h[p] = h[p + 1], h[p + GW - 1] = h[p + GW - 2];
  for (let x = 0; x < GW; x++) h[x] = h[GW + x], h[CELLS - GW + x] = h[CELLS - 2 * GW + x];
}
function bang(s) {
  for (let y = 24; y < 45; y++) for (let x = 7; x < 28; x++) { const e = 100 - (x - 17) ** 2 - (y - 34) ** 2; if (e > 0) s.v[y * GW + x] += (e * e * 11) >> 2; }
  s.hush = 1, s.left = 70, s.duck = 60;
  for (let i = 0; i < MOST; i++) s.go[i] = 0;
}
function paint(s) {
  const t = clip(s.k[3] * 3 - 48, 0, 720) , f = t & 255, A = SETS[t >> 8], B = SETS[(t >> 8) + 1];
  for (let c = 0; c < 2; c++) {
    const [lit, flat, dark] = [0, 1, 2].map((i) => blend(A[c * 3 + i], B[c * 3 + i], f));
    for (let i = 0; i < 128; i++) ramp[c * 128 + i] = i < 70 ? blend(dark, flat, over(i * 256, 70)) : blend(flat, lit, over((i - 70) * 256, 58));
  }
}
export function setup(params) {
  for (let i = 0; i <= 256; i++) DOME[i] = root(i * 256);
  for (let i = 0; i < 512; i++) LEAN[i] = over(65536, root((16 + i) * 4096)); // one over the length of a normal, by the square of the slope in 16ths
  params.st = newState();
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { // the first one is already on its way in
    s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.left = 420;
    for (let i = 0; i < MOST; i++) {
      s.x[i] = (i ? -10 - i * 9 : 2) << 8, s.y[i] = (104 - i * 3) << 8, s.up[i] = i ? 0 : 3300, s.wait[i] = 1 + i * 16;
      for (let q = 0; q < PAST; q++) s.at[i] = 0, s.px[i * PAST + ((PAST - q) & (PAST - 1))] = s.x[i] - q * 512, s.py[i * PAST + ((PAST - q) & (PAST - 1))] = s.y[i];
    }
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) s.rest = 200, bang(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const cols = [ints(FH + 2), ints(FH + 2), ints(FH + 2)], shade = ints(FH + 2), line = ints(GH), rb = new Uint32Array(H), gg = new Uint32Array(H); // the height of the cloth down three columns of LEDs side by side, 128ths of an LED, and the colours piling up in one
function column(s, x, out) { // halfway between cells it is rounded off, so the slope has no steps in it
  const c = (x >> 1) + 2, o = c + (x & 1 ? 1 : -1);
  for (let y = 0; y < GH; y++) line[y] = s.h[y * GW + c] * 3 + s.h[y * GW + o];
  for (let y = 0; y < FH; y++) { const q = (y >> 1) + 2; out[y + 1] = (line[q] * 3 + line[y & 1 ? q + 1 : q - 1]) >> 6; }
  out[0] = out[1], out[FH + 1] = out[FH];
}
export function draw(display, params) {
  const s = params.st, { k, h, dark } = s;
  if (s.tone !== k[3]) s.tone = k[3], paint(s);
  for (let y = 0; y < GH; y++) for (let x = 0, p = y * GW; x < GW; x++, p++) { // the lamp is up and to the left, and what stands in its way throws a shadow
    let d = 0;
    for (let j = 1; j < 9 && x >= j && y >= j; j += 1 + (j >> 1)) d = Math.max(d, h[p - j * (GW + 1)] - h[p] - j * 1058);
    dark[p] = Math.min(77, (d * 7) >> 8);
  }
  const wide = 256 - Math.max(0, -k[2]), tall = 256 - Math.max(0, k[2]), size = SPOT - ((Math.max(0, k[2]) * 165) >> 8) - ((Math.max(0, -k[2]) * 60) >> 8), edge = over(65536, size); // a spot drawn out sideways runs into the next one and is a stripe
  let [A, B, C] = cols;
  column(s, 0, B), column(s, 1, C), A.set(B);
  for (let x = 0; x < W; x++) {
    if (x) { const t = A; A = B, B = C, C = t; if (x < W - 1) column(s, x + 1, C); else C.set(B); }
    const c = (x >> 1) + 2, o = c + (x & 1 ? 1 : -1);
    for (let y = 0; y < GH; y++) line[y] = dark[y * GW + c] * 3 + dark[y * GW + o];
    for (let y = 0; y < FH; y++) { const q = (y >> 1) + 2; shade[y + 1] = (line[q] * 3 + line[y & 1 ? q + 1 : q - 1]) >> 4; }
    rb.fill(0), gg.fill(0);
    let top = H << 7;
    for (let i = FH * 2 - 1; i >= 0 && top > 0; i--) { // from the near end of the cloth to the far one, half an LED at a time, and what is behind something higher is hidden by it
      const y = (i >> 1) + 1, high = i & 1 ? (B[y] + B[y + 1]) >> 1 : B[y], at = i ? Math.max(0, i * 64 - ((high * 195) >> 8)) : 0;
      if (at >= top) continue;
      const hx = clip(C[y] - A[y], -1023, 1023), hy = clip(B[y + 1] - B[y - 1], -1023, 1023);
      const lit = ((((hx * 128 + hy * 141 + 44032) >> 8) * LEAN[(hx * hx + hy * hy) >> 12]) >> 8) - shade[y], level = lit < 172 ? Math.max(0, 70 - (((172 - lit) * 76) >> 8)) : Math.min(127, 70 + (((lit - 172) * 175) >> 8));
      const u = x * 64 + 32 + (hx >> 1) + 4 * ACROSS, w = i * 32 + 16 + (hy >> 1) + 2 * DOWN; // the cloth is stretched over what is under it
      const ax = (((u % ACROSS) - 512) * wide) >> 8, ay = (((w % DOWN) - 887) * tall) >> 8, bx = ((((u + 512) % ACROSS) - 512) * wide) >> 8, by = ((((w + 887) % DOWN) - 887) * tall) >> 8;
      const f = clip((((size * size - Math.min(ax * ax + ay * ay, bx * bx + by * by)) * edge) >> 15) + 128, 0, 256); // how much of this is spot
      const col = blend(ramp[128 + level], ramp[level], f), red = col & 0xff00ff, green = col & 0xff00;
      for (let q = at >> 7, lo = at; lo < top; q++) { const hi = Math.min(top, (q + 1) << 7), g = hi - lo; rb[q] += red * g, gg[q] += green * g, lo = hi; }
      top = at;
    }
    for (let y = 0; y < H; y++) display.setPixel(x, y, rb[y] >>> 23, gg[y] >>> 15, (rb[y] >>> 7) & 255);
  }
}
