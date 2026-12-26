// ===== Patternflow pattern =====
// Title:   Corner to Corner
// Family:  kirigami
// Fabric:  hinges
// Idea:    A dark sheet cut into squares that hold on to each other by nothing but their corners, with a lamp wandering behind it. Where the lamp is near, every square turns against its neighbours and the cuts between them open. The light in them goes from cream to amber to a last dark wine, and past that the panel is black.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 712
// Round:   712
// ===============================
// @matrix 64x128
// @knobs Cut=-1..1, Pieces=0..4, Roll=-1..1, Lamp=-1..1
// Knob 1: Cut. What the sheet is cut into. At 0 squares; towards 1 their sides are hollowed until the light between them stands in petals; towards -1 the squares shrink away and triangles grow in their place, with six-sided windows between them.
// Knob 2: Pieces. How many. At 0 four or five, big, are lit; at 2 some twenty are lit, at 4 about fifty.
// Knob 3: Roll. How the sheet lies. At 0 spread like a fan; towards -1 it is rolled up round a point that comes in from below, until it is a rose opening from the middle of the panel, with a lit heart; towards 1 it hangs flat and the squares are drawn out into bricks, laid like the weave of a basket.
// Knob 4: Lamp. Where the lamp is. At the opening it is close behind; at -1 far behind, and the sheet has pulled itself shut to a net of threads; at 1 it has come round to the front, the paper round it is copper satin and the openings are dark.
// Buttons: K1 tap pulls the sheet open from the middle, and it closes again over three seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, N = W * H, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const SIZE = [34, 22, 16, 12.8, 10.6].map((v) => Math.floor(v * ONE)); // the side of a square for the second knob, LEDs
const LIFE = 2160, PULL = 13000, RUN = 3600000; // how long a pull lasts in ticks, and how far it stretches the sheet at its height, 65536ths, and how far it travels in a tick, 2^32 to a turn
const FIRST = [[720, 15015, 172, 25], [0, 13595, 216, 99], [1440, 9845, 187, 91]]; // the first three pulls: how old, which way in 65536ths of a turn, LEDs from crest to crest, and where its crest is, 256 to a turn
const GO = [4842000, 1501000, 1113650, 2435500, 1806500, 12589000, 3873600, 311000, 1350000]; // how far each slow angle turns in a tick, 2^32 to a turn: the breath, the lamp across and down, its second way across and down, the rings of the rose and their swell, a slow one that sways the flat sheet and carries the lamp up and down, and how far the lamp reaches
const OPEN = [229, 133, 3, 54, 179, 111, 19, 188, 108]; // where each one opens, 256 to a turn
const BEND = 16500, WIDE = 84000, TILT = -5632; // how far the sheet is rolled up with the third knob at 0, 65536 all the way; as far as a cut opens, 65536 shut; and how the sheet hangs
const SKIN = 24000, FAR = 1 << 30; // how far past its edge a piece can still tint an LED, 65536ths, and far enough
const NEAR = 80, JOIN = 50000, FADE = [1080, 864]; // how many LEDs from the lamp the cuts begin to open, how far two squares overlap where they hold on to each other, 65536ths, and how fast the light goes with distance, near and far
const GLOW = [0x0c0305, 0x340f12, 0x8a3c28, 0xe0a050, 0xffeccc], DARK = 0x100814; // what comes through, from where the light ends to the lamp, and what is behind when the lamp is in front
const NIGHT = [[0x000000, 0x0c0e18, 0x0e1220], [0x000000, 0x100c18, 0x141020]], SATIN = [0x0a0508, 0x3a1812, 0x9a5024, 0xe0a454, 0xffeccc]; // a square seen against the light, from shut to open, the two ways they turn, and one with the lamp on it, from the side that is turned away to the side that is not

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mul = (a, b) => Math.floor((a * b) / ONE);
const mul48 = (a, b) => Math.floor((a * b) / 4294967296);
const fdiv = (a, b) => Math.floor(a / b);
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
// tables, all in whole numbers, so both sides build the same ones
const SIN = new Int32Array(1025), ASIN = new Int32Array(1025), COSH = new Int32Array(258), SINH = new Int32Array(258), EXP = new Int32Array(513), RIM = new Int32Array(25);
const SHEEN = new Uint32Array(64), OPENS = new Int32Array(1024);
const m24 = (a, b) => Math.floor((a * b) / 16777216);
for (let i = 0; i <= 256; i++) { // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
  const x = Math.floor((105414357 * i) / 1024);
  let t = x, v = x;
  for (let n = 2; n < 14; n += 2) t = -Math.trunc(m24(m24(t, x), x) / (n * (n + 1))), v += t;
  v = (v + 128) >> 8, SIN[i] = SIN[512 - i] = v, SIN[512 + i] = SIN[1024 - i] = -v;
}
SIN[1024] = SIN[512] = 0;
for (let i = 0, j = 0; i <= 1024; i++) { // the angle whose sine is i/1024, 65536ths of a turn
  while (j < 255 && SIN[j + 1] <= i * 64) j++;
  ASIN[i] = j * 64 + Math.trunc(((i * 64 - SIN[j]) * 64) / (SIN[j + 1] - SIN[j]));
}
for (let i = 0, g = 16777216, h = g; i <= 257; i++) COSH[i] = (g + h + 256) >> 9, SINH[i] = (g - h + 256) >> 9, g = m24(g, 16888998), h = m24(h, 16666174); // to 1.7
for (let i = 0, g = 1048576, h = 16777216; i <= 256; i++) EXP[256 + i] = (g + 8) >> 4, EXP[256 - i] = (h + 128) >> 8, g = m24(g, 17041419), h = m24(h, 16517109); // from -4 to 4
for (let i = 0, g = 16777216; i <= 24; i++) RIM[i] = (g * Math.min(8, 24 - i) + 262144) >> 19, g = m24(g, 14991963); // how the light creeps over an edge, in quarters of an LED
for (let i = 0; i < 64; i++) SHEEN[i] = ramp(SATIN, i * 1040, 4);
for (let i = 0; i < 1024; i++) OPENS[i] = soft(Math.max(0, ONE - Math.floor((sqrt((i * 32 + 64) * ONE) * 256) / NEAR))); // how far the cuts stand open at each distance from the lamp, squared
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
  return { P: new Uint32Array(N), G: new Uint32Array(1024), F: new Uint16Array(1024), SELF: new Uint16Array(1024), X0: new Int32Array(H), X1: new Int32Array(H), ph: new Uint32Array(GO.length), k: new Int32Array(4), want: new Int32Array(4), off: new Int32Array(4), id: new Int32Array(4), age: new Int32Array(3), way: new Int32Array(3), long: new Int32Array(3), go: new Int32Array(3), at: new Uint32Array(3), tap: 0, acc: 0, fresh: 1 };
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
  s.age[i] = 0, s.way[i] = 16384 + ((((r >>> 16) - 32768) * 9000) >> 15), s.long[i] = 180 + (((r & 65535) * 80) >> 16), s.at[i] = q, s.go[i] = q & 256 ? RUN : -RUN;
}
function step(s) {
  for (let i = 0; i < 3; i++) {
    s.at[i] += s.go[i];
    if (++s.age[i] >= LIFE) renew(s, i);
  }
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  const go = 5200 + mul(5570, Math.max(0, -s.k[2])), L = mul(side(s.k[1]), 78643), a = -div(mul(go, sin(TILT)), L), b = -div(mul(go, cos(TILT)), L), tb = div(b, 113512);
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
    FIRST.forEach(([age, way, long, at], i) => (s.age[i] = age, s.way[i] = way, s.long[i] = long, s.at[i] = (at << 24) + (rnd32() >>> 6), s.go[i] = i & 1 ? -RUN : RUN));
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { P, G, F, SELF, X0, X1, ph, k } = s, sw = (i) => sin(ph[i] >>> 16);
  const cut = k[0], tri = cut < -32768, star = Math.max(0, 40 - ((Math.max(0, -k[3]) * 40) >> 16)) + ((Math.max(0, cut) * 244) >> 16), whole = cut < 0 ? Math.min(ONE, 24576 + Math.abs(cut + 32768) * 3) : ONE;
  const bend = k[2] < 0 ? BEND + mul(-k[2], ONE - BEND) : BEND - k[2], roll = bend > 1600 ? bend : 0, slat = tri ? 0 : Math.max(0, k[2]), far = Math.max(0, -k[3]), come = k[3] > 3932 ? Math.floor(((k[3] - 3932) * 50) / 61604) : 0; // the last: how many LEDs round the lamp are lit from the front
  // the lamp behind, and what comes through at each distance from it, squared
  const lx = 8192 + ((sw(1) * 8 + sw(3) * 6) >> 8), ly = 17664 + ((sw(2) * 15 + sw(4) * 9 + sw(7) * 9) >> 8), fade = mix(FADE[0] + ((sw(8) * 100) >> 16), FADE[1], far);
  for (let i = 0; i < 1024; i++) {
    const d = sqrt((i * 32 + 64) * ONE); // 256ths of an LED, as x and y are here
    const level = Math.max(0, 65000 - ((d * fade) >> 8));
    SELF[i] = Math.min(256, level >> 6), F[i] = soft(clip(Math.trunc(((come * 256 - d) * 32) / 5), 0, ONE)) >> 8, G[i] = blend((level ? ramp(GLOW, level, 4) : 0), DARK, F[i]);
  }
  const from = (x, y) => Math.min(1023, ((((((x - lx) * (x - lx)) >> 8) * 369) >> 8) + (((y - ly) * (y - ly)) >> 8)) >> 13);
  for (let y = 0, p = 0; y < H; y++) { // and past where it ends a row stays dark
    X0[y] = W, X1[y] = -1;
    for (let x = 0; x < W; x++, p++) {
      const at = from(x * 256 + 128, y * 256 + 128);
      if (SELF[at] || F[at]) P[p] = G[at], X0[y] = Math.min(X0[y], x), X1[y] = x;
      else P[p] = 0;
    }
  }

  // half a piece's length and breadth, and how far apart they stand away from the lamp
  const burst = s.tap ? (s.tap < 20 ? div(s.tap, 20) : div(200 - s.tap, 180)) : 0;
  const cm = mix(mix(67600 + mul(sw(0), 1000), 67000, far), 90000, burst), flat = clip((24000 - roll) * 16, 0, ONE), pull = mul(mul(flat, ONE - mul(47186, far)), ONE - mul(26000, slat));
  const L = tri ? mul(side(k[1]), 26000) + 4 * ONE : side(k[1]), A = mul(L, ONE + mul(34000, slat)), B = mul(L, ONE - mul(21000, slat)), lean = div(2 * mul(A, B), mul(A, A) + mul(B, B));
  const half = asin(mul(mul(cm, cm) - ONE, lean)) >> 1, dx = mul(A, cos(half)) + mul(B, sin(half)), dy = mul(A, sin(half)) + mul(B, cos(half)), cell = mul(L, cm);
  // the two steps of the net the pieces hang in, before it is tilted
  const ax = tri ? mul(cell, 131072) : dx, bx = tri ? ax >> 1 : 0, by = tri ? mul(cell, 113512) : dy;
  let tilt = TILT, n1 = 0, n2 = 0, lap = 0, reach = 0, middle = 0;
  if (roll) { // rolled up, the net has to meet itself again after one turn, a whole number of steps each way
    const n = Math.min(300 * ONE, div(clip(div(173 * ONE, L), 8 * ONE, 24 * ONE), roll)), nx = mul(n, 56210), ny = mul(n, 33693); // how many squares would go round
    n2 = Math.max(1, div(mul(ny, cell), by) + 32768 >> 16), n1 = div(mul(nx, cell) - n2 * bx, ax) + 32768 >> 16;
    if (!tri && (n1 + n2) & 1) n1++;
    const cx = n1 * ax + n2 * bx, cy = n2 * by; lap = sqrt((cx >> 8) * (cx >> 8) + (cy >> 8) * (cy >> 8)) * 256; // once round
    tilt -= Math.trunc(((mul(cy, 56210) - mul(cx, 33693)) * 10430) / lap);
    reach = mul(lap, 10430), middle = mul(reach, ONE - mul(roll, mul(roll, roll)));
  }
  if (!roll) tilt += mul(sw(7), 1600);
  const ct = cos(tilt), st = sin(tilt), e1x = mul(ax, ct), e1y = mul(ax, st), e2x = mul(bx, ct) - mul(by, st), e2y = mul(bx, st) + mul(by, ct);
  const o = tri ? 2 : 0, ox = mul(e1x, s.off[o]) + mul(e2x, s.off[o + 1]), oy = mul(e1y, s.off[o]) + mul(e2y, s.off[o + 1]), odd0 = s.id[0] + s.id[1];
  const kv = roll ? Math.floor((10430 * 4294967296) / reach) : 0, ku = roll ? Math.floor((ONE * 4294967296) / reach) : 0;
  const log = (v) => div(mul(v, 6 * ONE + v), 6 * ONE + 4 * v); // a little over the logarithm of 1 + v
  const wideX = roll ? 58 : 32, wideY = roll ? 84 : 64;
  const waves = [0, 1, 2].map((i) => {
    const c = cos(s.way[i]), n = sin(s.way[i]), long = s.long[i], up = sin(Math.trunc((s.age[i] * 32768) / LIFE)), edge = Math.min(256, Math.floor(((wideX * Math.abs(n) + wideY * Math.abs(c)) * 946) / (long * ONE))), a = div(mul(mul(PULL, pull), mul(up, up)), Math.max(ONE, mul(COSH[edge], 55000))); // the longer its crest runs across the panel, the more it grows towards the edge, so it starts lower
    return { a, c, s: n, at: s.at[i] >>> 16, px: Math.trunc(c / long), py: Math.trunc(n / long), qx: Math.trunc((-n * 946) / (long * 256)), qy: Math.trunc((c * 946) / (long * 256)), r: mul(a * long, 10430), far: mul(mul(a * long, 10430), COSH[edge] + 8000) };
  });

  // which of the net can show, before it is pulled and rolled: how far to either side, how far up and down, and how far a pull can bring a piece in
  const wrap = roll && middle < 84 * ONE, move = waves[0].far + waves[1].far + waves[2].far, room = move + (tri ? mul(L, 150000) : mul(A + B, 29491));
  let xm = 33 * ONE + room, ya = -65 * ONE - room, yb = 65 * ONE + room;
  if (roll) {
    const low = Math.max(4 * ONE, middle - 66 * ONE), high = middle + 74 * ONE;
    ya = -room - (high > reach ? mul(reach, log(div(high, reach) - ONE)) : 0), yb = room + (low < reach ? Math.min(mul(reach, 200000), mul(reach, log(div(reach, low) - ONE))) : 0);
    if (!wrap) xm = room + mul(lap, asin(div(33 * ONE, sqrt((low >> 8) * (low >> 8) + 71368704) * 256)));
  }

  const heart = clip(div(roll - 40000, 20000), 0, ONE);
  const piece = (i, j, h) => {
    let x = i * e1x + j * e2x + ox, y = i * e1y + j * e2y + oy;
    if (h) x += Math.trunc((e1x + e2x) / 3), y += Math.trunc((e1y + e2y) / 3);
    if (wrap) x -= lap * Math.floor((x + (lap >> 1)) / lap);
    else if (roll && mul(mul(exp(mul48(-y - move, ku)), reach), sin(mul48(Math.abs(x) - room, kv))) > 33 * ONE) return;
    const odd = tri ? h : (i + j + odd0) & 1;
    let turn = tilt, big = ONE, open = cm, stretch = ONE;
    if (pull) { // three pulls, and the sheet gives the way a sheet does that keeps every piece square: by a function of one complex number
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
      const r = clip(div(di, Math.max(4096, dr)), -ONE, ONE), r2 = mul(r, r);
      stretch = mul(dr, ONE + mul(r2, 32277 - mul(r2, 5131))), open = mul(cm, stretch);
      turn += mul(r, 10381 - mul(r2, 3011 - mul(r2, 827)));
    }
    if (roll) {
      const u = mul48(-y, ku), v = mul48(x, kv), out = mul((big = exp(u)), reach);
      if (out < 4 * ONE || out > middle + 90 * ONE) return;
      x = mul(out, sin(v)), y = middle - mul(out, cos(v)), turn += v;
      open = mix(open, mix(78643 + mul(13107, sin(mul(u, 33378) - (ph[5] >>> 16))) + mul(3277, sw(6)), 67600, far), ONE - flat);
    }
    // the cuts stand open round the lamp
    open = mix(open, mix(WIDE, 79000, slat), mul(OPENS[from((x >> 8) + 8192, (y >> 8) + 16384)], ONE - far));
    if (burst) { // a tap: a front goes out from the middle, and behind it every cut stands open
      const d = (Math.abs(x) + Math.abs(y)) >> 1, w = clip(s.tap * 4 * ONE - d, 0, 16 * ONE) >> 4;
      open = mix(open, WIDE, mul(w, burst));
    }
    const wide = clip(open, ONE, WIDE), f = Math.floor(((wide - ONE) * 633) / ONE); // 0 shut, 178 as wide as it goes
    let ha, hb, an;
    if (tri) {
      const at = 57672 + mul(wide - ONE, 19000), t = 16384 - asin(at);
      an = turn + 5461 + (h ? 32768 - t : t), ha = hb = mul(mul(mul(L, 51800), big), mul(whole, div(mul(cm, stretch), at)));
    } else {
      const t = asin(mul(mul(wide, wide) - ONE, lean)) >> 1, c = cos(t), n = sin(t);
      const q = mul(mul(whole, big), mul(stretch, Math.min(div(dx, mul(A, c) + mul(B, n)), div(dy, mul(A, n) + mul(B, c)))));
      an = turn + (odd ? t : -t), ha = mul(A, q) >> 1, hb = mul(B, q) >> 1;
    }
    if (heart) { // the middle of the rose, where a piece is too small for the LEDs, is left to the light
      const t = mix(ONE, soft(clip(div(Math.min(ha, hb) - 125000, 56000), 0, ONE)), heart);
      ha = mul(ha, t), hb = mul(hb, t);
    }
    const join = mul(JOIN, ONE - far) * (tri ? 2 : 1);
    paint(x + 32 * ONE, y + 64 * ONE, an, ha + join, hb + join, odd, f);
  };
  const paint = (X, Y, an, ha, hb, odd, f) => {
    const c = cos(an), n = sin(an), ac = Math.abs(c), as = Math.abs(n), R = tri ? ha : ha + hb, ex = (tri ? ha : mul(ac, ha) + mul(as, hb)) + SKIN, ey = (tri ? ha : mul(as, ha) + mul(ac, hb)) + SKIN;
    const y0 = Math.max(0, (Y - ey + 32767) >> 16), y1 = Math.min(H - 1, (Y + ey - 32768) >> 16);
    if (X + ex < 32768 || X - ex > W * ONE - 32768 || y0 > y1 || hb < 20000) return;
    const at = from(clip(X >> 8, 0, W * 256), clip(Y >> 8, 0, H * 256)), edge = G[at], front = F[at], base = blend(0, ramp(NIGHT[odd], f * 256, 2), SELF[at]), shine = ((((f * 250) >> 8) + ((far * 40) >> 16)) * (256 - front)) >> 8;
    const hollow = star * 97, ia = div(hollow, ha), ib = div(hollow, hb), ka = mul(ha, hollow) - star * 35, kb = mul(hb, hollow) - star * 35;
    const gx = Math.trunc(-234881024 / (R >> 8)), gy = Math.trunc(-402653184 / (R >> 8)), tone = 30 * ONE + cos(2 * an + 9000) * 11; // satin: the light falls across it from below, and how much it gets goes with how it is turned
    // the box it lies in, and where a row of the panel goes into the box and out of it: between its two ends, and between its two sides
    const fy = y0 * ONE + 32768 - Y, fx = 32768 - X;
    let s1 = 0, l1 = -FAR, r1 = FAR, s2 = 0, l2 = -FAR, r2 = FAR;
    if (ac > 900) {
      const by = Math.floor(4294967295 / ac) * (c < 0 ? -1 : 1), p = mul(tri ? -(ha >> 1) - SKIN : -ha - SKIN, by), q = tri ? mul(ha + 2 * SKIN, by) : -p;
      s1 = -mul(n, by), l1 = X + mul(s1, fy) + Math.min(p, q), r1 = X + mul(s1, fy) + Math.max(p, q);
    }
    if (as > 900) {
      const by = Math.floor(4294967295 / as), p = mul(tri ? mul(ha, 56756) + 2 * SKIN : hb + SKIN, by);
      s2 = n < 0 ? -mul(c, by) : mul(c, by), l2 = X + mul(s2, fy) - p, r2 = X + mul(s2, fy) + p;
    }
    let un = mul(fy, n) + mul(fx, c), vn = mul(fy, c) - mul(fx, n), gn = tone + mul(fx, gx) + mul(fy, gy);
    for (let y = y0; y <= y1; y++, l1 += s1, r1 += s1, l2 += s2, r2 += s2, un += n, vn += c, gn += gy) {
      const x0 = Math.max(X0[y], (Math.max(l1, l2) + 32767) >> 16), x1 = Math.min(X1[y], (Math.min(r1, r2) - 32768) >> 16);
      for (let x = x0, p = y * W + x0, u = un + x0 * c, v = vn - x0 * n; x <= x1; x++, p++, u += c, v -= n) {
        const au = u < 0 ? -u : u, av = v < 0 ? -v : v, a8 = au >> 8, b8 = av >> 8;
        const e = tri ? (ha >> 1) - Math.max(-u, (u >> 1) + ((b8 * 56756) >> 8)) : Math.min(ha - au - kb + ((((b8 * b8) >> 8) * ib) >> 8), hb - av - ka + ((((a8 * a8) >> 8) * ia) >> 8)); // its sides are hollow
        const cover = Math.min(256, (e >> 8) + 82);
        if (cover <= 0) continue;
        let lit = blend(base, edge, (RIM[clip(e >> 14, 0, 24)] * shine) >> 8);
        if (front) lit = blend(lit, SHEEN[clip((gn + x * gx) >> 16, 0, 63)], front);
        P[p] = blend(P[p], lit, cover);
      }
    }
  };
  if (wrap) { // rolled right round: every piece of the net once, n2 rows of them
    for (let j = 0; j < n2; j++) {
      const at = j * e2y + oy, a = Math.trunc((ya - at) / e1y), b = Math.trunc((yb - at) / e1y);
      for (let i = Math.min(a, b) - 1; i <= Math.max(a, b) + 1; i++) for (let h = 0; h <= (tri ? 1 : 0); h++) piece(i, j, h);
    }
  } else {
    const j0 = fdiv(e1x * (ya - oy) + e1y * (xm + ox), ax * by), j1 = fdiv(e1x * (yb - oy) - e1y * (xm - ox), ax * by) + 1;
    for (let j = j0; j <= j1; j++) {
      const x0 = j * e2x + ox, y0 = j * e2y + oy, i1 = Math.min(fdiv(xm - x0, e1x), fdiv(y0 - ya, -e1y));
      for (let i = Math.max(fdiv(-xm - x0, e1x), fdiv(y0 - yb, -e1y)) + 1; i <= i1; i++) for (let h = 0; h <= (tri ? 1 : 0); h++) piece(i, j, h);
    }
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, P[p] >>> 16, (P[p] >> 8) & 255, P[p] & 255);
}
