// ===== Patternflow pattern =====
// Title:   Corner to Corner
// Family:  kirigami
// Fabric:  hinges
// Idea:    A dark sheet cut into squares that hold on to each other by nothing but their corners. A pull travels through it, and where it passes, every square turns against its neighbours and the cuts open; a lamp wandering behind the sheet comes through them, white near the lamp and wine-dark far from it. Where nothing pulls, the sheet shuts again to a net of bright threads.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 712
// Round:   712
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Pieces=0..4, Roll=-1..1, Lamp=-1..1
// Knob 1: Cut. What the sheet is cut into. At 0 squares; towards 1 their sides are hollowed until the openings between them are round windows; towards -1 the squares shrink away and triangles grow in their place, with six-sided windows between them.
// Knob 2: Pieces. How many. At 0 three or four squares fill the panel; at 2 about forty; at 4 more than a hundred.
// Knob 3: Roll. How the sheet lies. At 0 flat; towards -1 it is rolled up round a point that comes in from below, until it is a rose opening from the middle of the panel; towards 1 the squares are drawn out into long slats.
// Knob 4: Lamp. Where the lamp is. At the opening it is close behind; at -1 far behind, and the sheet has pulled itself shut in the dark; at 1 it is in front, the paper is lit and the openings are dark.
// Buttons: K1 tap pulls the sheet open from the middle, and it closes again over three seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, N = W * H, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const SIZE = [46, 25, 14.4, 9.6, 6.8].map((v) => Math.floor(v * ONE)); // the side of a square for the second knob, LEDs
const LIFE = 1080, PULL = 14000; // how long a pull lasts in ticks, and how far it stretches the sheet at its height, 65536ths
const FIRST = [[360, 15015, 172, 25], [0, 13595, 216, 99], [720, 9845, 187, 91]]; // the first three pulls: how old, which way in 65536ths of a turn, LEDs from crest to crest, and where its crest is, 256 to a turn
const GO = [4842000, 3002000, 2227300, 4871000, 3613000, 12589000, 3873600, 851000, 546000, 1350000]; // how far each slow angle turns in a tick, 2^32 to a turn: the breath, the lamp across and down, its second way across and down, the rings of the rose and their swell, how the sheet sways, and the lamp's colour and its reach
const OPEN = [229, 133, 3, 54, 179, 111, 19, 188, 190, 108]; // where each one opens, 256 to a turn
const TILT = -5632; // how the sheet hangs
const GLOW = [[0x2c1428, 0x702c44, 0xc8663c, 0xf0a860, 0xffe8c4], [0x20122c, 0x582450, 0xb04c68, 0xec9884, 0xffe2d4]], DARK = 0x281428; // what comes through, far from the lamp to near it, when it burns amber and when it burns rose, and what is behind when the lamp is in front
const NIGHT = [[0x1a1a3c, 0x1c2e4e, 0x24465f], [0x1a1a3c, 0x2a2550, 0x443668]], PAPER = [[0xe8d4b8, 0xc89aa0, 0x986080], [0xe8d4b8, 0xf0c8a0, 0xf4b080]], DUSK = 0x9c5c6c, SHUT = 0x0c0a14; // a square, from shut to open, the two ways they turn, from behind and from the front

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mul = (a, b) => Math.floor((a * b) / ONE);
const mul48 = (a, b) => Math.floor((a * b) / 4294967296);
const div = (a, b) => Math.trunc((a * ONE) / b);
const mix = (a, b, t) => a + mul(b - a, t);
const soft = (t) => mul(mul(t, t), 3 * ONE - 2 * t);
const sqrt = (v) => Math.floor(Math.sqrt(v));
// two colours, t in 256ths
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
const ramp = (P, v, last) => { // v from 0 to 65536
  const u = clip(v, 0, ONE) * last, i = Math.min(last - 1, u >> 16);
  return blend(P[i], P[i + 1], (u - i * ONE) >> 8);
};
// tables, all from sums of powers, so both sides build the same ones
const SIN = new Int32Array(1025), ASIN = new Int32Array(1025), COSH = new Int32Array(258), SINH = new Int32Array(258), EXP = new Int32Array(513), RIM = new Int32Array(33);
const series = (x, odd, sign) => {
  let t = odd ? x : 1, s = t;
  for (let n = odd ? 2 : 1; n < 40; n += 2) t = (t * x * x * sign) / (n * (n + 1)), s += t;
  return s;
};
const TAU = 6.283185307179586;
for (let i = 0; i <= 1024; i++) SIN[i] = Math.floor(series(((i <= 512 ? i : i - 1024) * TAU) / 1024, true, -1) * ONE + 0.5);
for (let i = 0, a = 0; i <= 1024; i++) { // the angle whose sine is i/1024, 65536ths of a turn, by halving
  let lo = 0, hi = 16384;
  while (hi - lo > 1) {
    a = (lo + hi) >> 1;
    if (series((a * TAU) / 65536, true, -1) * 1024 <= i) lo = a;
    else hi = a;
  }
  ASIN[i] = lo;
}
for (let i = 0; i <= 257; i++) COSH[i] = Math.floor(series((i * 1.7) / 256, false, 1) * ONE + 0.5), SINH[i] = Math.floor(series((i * 1.7) / 256, true, 1) * ONE + 0.5);
for (let i = 0; i <= 512; i++) { const x = (i - 256) / 64; EXP[i] = Math.floor((x < 0 ? 1 / (series(-x, false, 1) + series(-x, true, 1)) : series(x, false, 1) + series(x, true, 1)) * ONE + 0.5); }
for (let i = 0; i <= 32; i++) { const x = (i * 1.1) / 8; RIM[i] = Math.floor((256 * (33 - i > 8 ? 1 : (32 - i) / 8)) / (series(x, false, 1) + series(x, true, 1)) + 0.5); }
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
const asin = (v) => { // 0 to 65536
  const i = Math.min(1023, v >> 6);
  return ASIN[i] + (((ASIN[i + 1] - ASIN[i]) * (v - i * 64)) >> 6);
};
const exp = (v) => { // -4 to 4, 65536ths
  const u = clip(v, -262144, 262000) + 262144, i = u >> 10, r = u & 1023;
  return mul(EXP[i], ONE + r + ((r * r) >> 17));
};

function newState() {
  return { P: new Uint32Array(N), G: new Uint32Array(1024), F: new Uint16Array(1024), ph: new Uint32Array(GO.length), k: new Int32Array(4), want: new Int32Array(4), off: new Int32Array(4), id: new Int32Array(4), age: new Int32Array(3), way: new Int32Array(3), long: new Int32Array(3), go: new Int32Array(3), at: new Uint32Array(3), tap: 0, acc: 0, fresh: 1 };
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const side = (v) => { // the second knob, 0 to 4
  const n = Math.min(3, v >> 16);
  return mix(SIZE[n], SIZE[n + 1], v - n * ONE);
};
// How far the sheet has slid, in pieces, for the squares and for the triangles.
function slide(s, i, by) {
  s.off[i] += by;
  while (s.off[i] < 0) s.off[i] += ONE, s.id[i]++;
  while (s.off[i] >= ONE) s.off[i] -= ONE, s.id[i]--;
}
// A new pull: which way it runs, how long it is, and up the panel or down.
function renew(s, i) {
  const r = rnd32(), q = rnd32();
  s.age[i] = 0, s.way[i] = 16384 + ((((r >>> 16) - 32768) * 9000) >> 15), s.long[i] = 180 + (((r & 65535) * 80) >> 16), s.at[i] = q, s.go[i] = q & 256 ? 9600000 : -9600000;
}
function step(s) {
  for (let i = 0; i < 3; i++) {
    s.at[i] += s.go[i];
    if (++s.age[i] >= LIFE) renew(s, i);
  }
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  const go = 2785 + mul(5570, Math.max(0, -s.k[2])), L = mul(side(s.k[1]), 78643), a = -div(mul(go, sin(TILT)), L), b = -div(mul(go, cos(TILT)), L), tb = div(b, 113512);
  slide(s, 0, a), slide(s, 1, b), slide(s, 2, div(a, 131072) - (tb >> 1)), slide(s, 3, tb);
  if (s.tap && ++s.tap > 200) s.tap = 0;
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256) * 256;
  if (s.fresh) {
    s.fresh = 0;
    for (let i = 0; i < GO.length; i++) s.ph[i] = (OPEN[i] << 24) + (rnd32() >>> 6);
    FIRST.forEach(([age, way, long, at], i) => (s.age[i] = age, s.way[i] = way, s.long[i] = long, s.at[i] = (at << 24) + (rnd32() >>> 6), s.go[i] = i & 1 ? -9600000 : 9600000));
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { P, G, F, ph, k } = s, sw = (i) => sin(ph[i] >>> 16);
  const cut = k[0], tri = cut < -32768, star = Math.max(0, cut) >> 8, whole = cut < 0 ? Math.min(ONE, 24576 + Math.abs(cut + 32768) * 3) : ONE;
  const roll = -k[2] > 1600 ? -k[2] : 0, slat = tri ? 0 : Math.max(0, k[2]), far = Math.max(0, -k[3]), come = k[3] > 3932 ? Math.floor(((k[3] - 3932) * 170) / 61604) - 20 : -20; // the last: how many LEDs round the lamp are lit from the front
  // the lamp behind, and what comes through at each distance from it, squared
  const lx = 8192 + ((sw(1) * 12 + sw(3) * 9) >> 8), ly = 16384 + ((sw(2) * 26 + sw(4) * 18) >> 8), fade = mix(780 + ((sw(9) * 150) >> 16), 546, far), hue = 128 + (sw(8) >> 9), glow = GLOW[0].map((v, i) => blend(v, GLOW[1][i], hue));
  for (let i = 0; i < 1024; i++) {
    const d = sqrt((i * 32 + 64) * ONE); // 256ths of an LED, as x and y are here
    F[i] = soft(clip(Math.trunc(((come * 256 - d) * 32) / 5), 0, ONE)) >> 8, G[i] = blend(ramp(glow, Math.max(6554, 73400 - ((d * fade) >> 8)), 4), DARK, F[i]);
  }
  const from = (x, y) => Math.min(1023, ((((((x - lx) * (x - lx)) >> 8) * 369) >> 8) + (((y - ly) * (y - ly)) >> 8)) >> 13), light = (x, y) => G[from(x, y)];
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++) P[p++] = light(x * 256 + 128, y * 256 + 128);

  // half a piece's length and breadth, and how far apart they stand when a pull is halfway
  const burst = s.tap ? (s.tap < 20 ? div(s.tap, 20) : div(200 - s.tap, 180)) : 0;
  const cm = mix(mix(74000 + mul(sw(0), 1966), 68485, far), 90000, burst), flat = ONE - Math.min(ONE, roll * 3), pull = mul(mul(flat, ONE - mul(47186, far)), ONE - (slat * 26000) / ONE | 0);
  const L = side(k[1]), A = mul(L, ONE + mul(68000, slat)), B = mul(L, ONE - mul(36000, slat)), lean = div(2 * mul(A, B), mul(A, A) + mul(B, B));
  const half = asin(mul(mul(cm, cm) - ONE, lean)) >> 1, dx = mul(A, cos(half)) + mul(B, sin(half)), dy = mul(A, sin(half)) + mul(B, cos(half)), cell = mul(L, cm);
  // the two steps of the net the pieces hang in, before it is tilted
  const ax = tri ? mul(cell, 131072) : dx, bx = tri ? ax >> 1 : 0, by = tri ? mul(cell, 113512) : dy;
  let tilt = TILT, n1 = 0, n2 = 0, reach = 0, middle = 0;
  if (roll) { // rolled up, the net has to meet itself again after one turn, a whole number of steps each way
    const n = Math.min(300 * ONE, div(clip(div(173 * ONE, L), 8 * ONE, 24 * ONE), roll)), nx = mul(n, 56210), ny = mul(n, 33693); // how many squares would go round
    n2 = Math.max(1, div(mul(ny, cell), by) + 32768 >> 16), n1 = div(mul(nx, cell) - n2 * bx, ax) + 32768 >> 16;
    if (!tri && (n1 + n2) & 1) n1++;
    const cx = n1 * ax + n2 * bx, cy = n2 * by, long = sqrt((cx >> 8) * (cx >> 8) + (cy >> 8) * (cy >> 8)) * 256; // once round
    tilt -= Math.trunc(((mul(cy, 56210) - mul(cx, 33693)) * 10430) / long);
    reach = mul(long, 10430), middle = mul(reach, ONE - mul(roll, mul(roll, roll)));
  }
  tilt += mul(mul(sw(7), 1600), flat);
  const ct = cos(tilt), st = sin(tilt), e1x = mul(ax, ct), e1y = mul(ax, st), e2x = mul(bx, ct) - mul(by, st), e2y = mul(bx, st) + mul(by, ct);
  const o = tri ? 2 : 0, ox = mul(e1x, s.off[o]) + mul(e2x, s.off[o + 1]), oy = mul(e1y, s.off[o]) + mul(e2y, s.off[o + 1]), odd0 = s.id[0] + s.id[1];
  const kv = roll ? Math.floor((10430 * 4294967296) / reach) : 0, ku = roll ? Math.floor((ONE * 4294967296) / reach) : 0;
  const waves = [0, 1, 2].map((i) => {
    const c = cos(s.way[i]), n = sin(s.way[i]), long = s.long[i], up = sin(Math.trunc((s.age[i] * 32768) / LIFE)), edge = Math.min(256, Math.floor(((32 * Math.abs(n) + 64 * Math.abs(c)) * 946) / (long * ONE))), a = div(mul(mul(PULL, pull), mul(up, up)), Math.max(ONE, mul(COSH[edge], 45000))); // the longer its crest runs across the panel, the more it grows towards the edge, so it starts lower
    return { a, c, s: n, at: s.at[i] >>> 16, px: Math.trunc(c / long), py: Math.trunc(n / long), qx: Math.trunc((-n * 946) / (long * 256)), qy: Math.trunc((c * 946) / (long * 256)), r: mul(a * long, 10430) };
  });

  const piece = (i, j, h) => {
    let x = i * e1x + j * e2x + ox, y = i * e1y + j * e2y + oy;
    if (h) x += Math.trunc((e1x + e2x) / 3), y += Math.trunc((e1y + e2y) / 3);
    const odd = tri ? h : (i + j + odd0) & 1;
    let turn = tilt, big = ONE, open = cm, stretch = ONE;
    if (pull) { // two pulls, and the sheet gives the way a sheet does that keeps every piece its size: by a function of one complex number
      if (!roll && (Math.abs(x) > 60 * ONE + L || Math.abs(y) > 92 * ONE + L)) return;
      let dr = ONE, di = 0, mx = 0, my = 0;
      for (const w of waves) {
        const p = mul(x, w.px) + mul(y, w.py) - w.at, q = clip(mul(x, w.qx) + mul(y, w.qy), -ONE, ONE), v = q < 0 ? -q : q, n = v >> 8, f = v & 255;
        const ch = COSH[n] + (((COSH[n + 1] - COSH[n]) * f) >> 8), sh0 = SINH[n] + (((SINH[n + 1] - SINH[n]) * f) >> 8), sh = q < 0 ? -sh0 : sh0, sp = sin(p), cp = cos(p);
        const cr = mul(cp, ch), ci = -mul(sp, sh), sr = mul(sp, ch), si = mul(cp, sh); // the cosine and the sine of it, and a quarter of the next one up, so the crests are narrow and the shut parts wide
        dr += mul(w.a, cr + ((mul(cr, cr) - mul(ci, ci)) >> 1) - 16384), di += mul(w.a, ci + mul(cr, ci));
        const re = mul(w.r, sr + ((mul(sr, cr) - mul(si, ci)) >> 2)), im = mul(w.r, si + ((mul(sr, ci) + mul(si, cr)) >> 2));
        mx += mul(re, w.c) - mul(im, w.s), my += mul(re, w.s) + mul(im, w.c);
      }
      x += mx, y += my;
      stretch = sqrt((dr >> 4) * (dr >> 4) + (di >> 4) * (di >> 4)) * 16, open = mul(cm, stretch);
      const r = clip(div(di, Math.max(4096, dr)), -ONE, ONE), r2 = mul(r, r);
      turn += mul(r, 10381 - mul(r2, 3011 - mul(r2, 827)));
    }
    if (roll) {
      const u = mul48(-y, ku), v = mul48(x, kv), out = mul((big = exp(u)), reach);
      if (out < 4 * ONE || out > middle + 90 * ONE) return;
      x = mul(out, sin(v)), y = middle - mul(out, cos(v)), turn += v;
      open = mix(open, mix(78643 + mul(13107, sin(mul(u, 33378) - (ph[5] >>> 16))) + mul(3277, sw(6)), 68485, far), roll);
    }
    if (burst) { // a tap: a front goes out from the middle, and behind it every cut stands open
      const d = (Math.abs(x) + Math.abs(y)) >> 1, w = clip(s.tap * 4 * ONE - d, 0, 16 * ONE) >> 4;
      open = mix(open, 92078, mul(w, burst));
    }
    const wide = clip(open, ONE, 92078), f = Math.floor(((wide - ONE) * 633) / ONE); // 0 shut, 256 as wide as it goes
    let ha, hb, an;
    if (tri) {
      const at = 57672 + mul(wide - ONE, 19000), t = 16384 - asin(at);
      an = turn + 5461 + (h ? 32768 - t : t), ha = hb = mul(mul(mul(L, 51800), big), mul(whole, div(mul(cm, stretch), at)));
    } else {
      const t = asin(mul(mul(wide, wide) - ONE, lean)) >> 1, c = cos(t), n = sin(t);
      const q = mul(mul(whole, big), mul(stretch, Math.min(div(dx, mul(A, c) + mul(B, n)), div(dy, mul(A, n) + mul(B, c)))));
      an = turn + (odd ? t : -t), ha = mul(A, q) >> 1, hb = mul(B, q) >> 1;
    }
    paint(x + 32 * ONE, y + 64 * ONE, an, ha, hb, odd, f);
  };
  const paint = (X, Y, an, ha, hb, odd, f) => {
    const R = tri ? ha : ha + hb, x0 = Math.max(0, (X - R) >> 16), x1 = Math.min(W - 1, (X + R + 32768) >> 16), y0 = Math.max(0, (Y - R) >> 16), y1 = Math.min(H - 1, (Y + R + 32768) >> 16);
    if (x0 > x1 || y0 > y1 || hb < 20000) return;
    const c = cos(an), n = sin(an), t = f * 256;
    const at = from(clip(X >> 8, 0, W * 256), clip(Y >> 8, 0, H * 256)), edge = G[at], front = F[at], shut = ramp(NIGHT[odd], t, 2), base = blend(front ? (front < 128 ? blend(shut, DUSK, front * 2) : blend(DUSK, ramp(PAPER[odd], t, 2), front * 2 - 256)) : shut, SHUT, (far * 230) >> 16), shine = ((64 + ((f * 154) >> 8)) * (256 - front)) >> 8;
    const hollow = star * 97, ia = div(hollow, ha), ib = div(hollow, hb), ka = mul(ha, hollow), kb = mul(hb, hollow), knot = star * 282;
    for (let y = y0; y <= y1; y++) {
      const fy = y * ONE + 32768 - Y;
      let u = mul(x0 * ONE + 32768 - X, c) + mul(fy, n), v = mul(fy, c) - mul(x0 * ONE + 32768 - X, n);
      for (let x = x0, p = y * W + x0; x <= x1; x++, p++, u += c, v -= n) {
        const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
        let e;
        if (tri) e = (ha >> 1) - Math.max(-u, (u >> 1) + mul(av, 56756));
        else if (!star) e = Math.min(ha - au, hb - av);
        else {
          if (au > ha + ONE || av > hb + ONE) continue;
          e = Math.min(ha - au - kb + mul(mul(av, av), ib), hb - av - ka + mul(mul(au, au), ia));
          const gu = Math.abs(ha - au), gv = Math.abs(hb - av);
          e = Math.max(e, knot - Math.max(gu, gv) - (Math.min(gu, gv) >> 1)); // the corner it holds on by
        }
        const cover = (e >> 8) + 82;
        if (cover <= 0) continue;
        const lit = e >= 262144 ? base : blend(base, edge, (RIM[e < 0 ? 0 : e >> 13] * shine) >> 8);
        P[p] = cover >= 256 ? lit : blend(P[p], lit, cover);
      }
    }
  };
  if (roll) { // every piece of the rolled net once: n2 rows, each as long as it takes to cross the panel
    const lo = Math.max(4 * ONE, middle - 80 * ONE), up = middle + 90 * ONE - reach, down = Math.min(mul(reach, 200000), div(reach, lo) > 0 ? mul(reach, div(reach, lo) - ONE) : 0); // no further up, and no further down, before it is rolled
    for (let j = 0; j < n2; j++) {
      const at = j * e2y + oy, a = Math.trunc((-Math.max(up, 0) - at) / e1y), b = Math.trunc((Math.max(down, 0) - at) / e1y);
      for (let i = Math.min(a, b) - 2; i <= Math.max(a, b) + 2; i++) for (let h = 0; h <= (tri ? 1 : 0); h++) piece(i, j, h);
    }
  } else {
    const rj = Math.trunc((92 * ONE) / by) + 2, ri = Math.trunc((92 * ONE) / ax) + 2;
    for (let j = -rj; j <= rj; j++) for (let i = -ri - (tri ? j >> 1 : 0); i <= ri - (tri ? j >> 1 : 0); i++) for (let h = 0; h <= (tri ? 1 : 0); h++) piece(i, j, h);
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, P[p] >>> 16, (P[p] >> 8) & 255, P[p] & 255);
}
