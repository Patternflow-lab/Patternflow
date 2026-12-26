// ===== Patternflow pattern =====
// Title:   Half Under
// Family:  light
// Fabric:  pearls
// Idea:    Pearls drift on black water under two wandering lamps and make room for each other. The upper lamp is cyan and goes down into blue and violet, the lower one is gold and goes down into orange and crimson, and a pearl between them has both. The ones the lamps hang over swell up.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 713; new colours and knobs, 26 December
// Round:   713
// ===============================
// @matrix 64x128
// @knobs Hollow=0..1, Pearls=0..4, Stretch=0..1, Tint=-1..1
// Knob 1: Hollow. Opens a hole in every pearl. At 0 they are full and round, half way up they are wide rings, at 1 thin hoops.
// Knob 2: Pearls. How many. At 0 four large ones, then seven, twelve and twenty, at 4 thirty-one small ones. The new ones push their way in.
// Knob 3: Stretch. Pulls every pearl out long, up and down. At 0 they are round, at 1 seven times as tall as they are wide.
// Knob 4: Tint. Turns the colours of both lamps the same way round. At -1 green over blue, in the middle cyan over gold, at 1 rose over yellow.
// Buttons: K1 tap lets a drop fall under the upper lamp: its ring runs out, darkens the pearls as it goes by and shoves them away, and they drift back over the hole it left.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const N = 31, EDGE = 10 * ONE, DW = 84 * ONE, DH = 168 * ONE, FILL = 1400, MOST = 17 * ONE, LEAST = 80000; // how many pearls there can be, the pool they drift in, which meets itself at its edges, how far it goes past the panel to the side and half as far as up and down, how much of it they cover, LEDs over pi, the largest there is, and the smallest that is lit, which comes up over the next two LEDs
const GO = [1253000, 945600, 1139000, 2392000, 2017000, 1511000, 1327000, 1093000]; // how far each slow angle turns in a tick, 2^32 to a turn: the lamps across and down, two of the currents, the lamps' second way across and down, and the other two currents
const OPEN = [0, 16, 0, 0, 90, 200, 0, 64]; // where each one opens, 256 to a turn
const LAMP = 28 * 256, WRAP = 330, REACH = 1024; // how high a lamp hangs over the water, 256ths of an LED, how far its light goes round the side of a pearl, 1024 to all of it, and how far it goes over the water, squared, in sixteens
const DOWN = 60 * ONE, NEARBY = 7, FAINT = 30; // how far below the upper lamp the lower one hangs, how many pearls keep near them, and the light that still reaches a pearl far from both, 256 to all of it
const MANY = [4, 7, 12, 20, 31]; // by the second knob, five stops: how many pearls
const STEPS = 128; // how finely a pearl is worked out from its middle out
const HOOPS = [[0, 4096, 4096], [1860, 680, 2236], [2560, 740, 1536], [3070, 700, 1026], [3560, 450, 536]]; // by the first knob, five stops: how far out a pearl is highest, 4096 to its edge, and how far from there it goes down inwards and outwards
const THIN = 1300; // the least LEDs a ring goes down over to either side, 1024ths
const TINTS = [ // by the last knob, five stops: from the dark side of a pearl to the lamp's, for the upper lamp and for the lower one
  [[0x000000, 0x0e2c3a, 0x1f695a, 0x29915d, 0x38b16e, 0x56c984, 0xbdf2ce], [0x000000, 0x11105b, 0x251e99, 0x3732b7, 0x4848be, 0x5f69c8, 0xbec5ea]],
  [[0x000000, 0x152360, 0x214ea4, 0x2b86b5, 0x46b7bf, 0x7addd0, 0xd0f7ef], [0x000000, 0x471136, 0x811e55, 0xa33460, 0xc05674, 0xd98892, 0xf2d5d3]],
  [[0x000000, 0x25135e, 0x582ba0, 0x4d4fc0, 0x428ece, 0x60cde0, 0xc7f0f5], [0x000000, 0x7d1e41, 0xab2b50, 0xcc653d, 0xdfa349, 0xeacb68, 0xf8eec0]],
  [[0x000000, 0x30135d, 0x6a2ca2, 0x8348c3, 0x986bd0, 0xb290dc, 0xe5d8f3], [0x000000, 0x602316, 0xb35d2b, 0xdb9d42, 0xe6c053, 0xeed86c, 0xf9f2c0]],
  [[0x000000, 0x39112c, 0x77234f, 0x993966, 0xb04d75, 0xc46b88, 0xeecbd2], [0x000000, 0x572112, 0xb0662d, 0xdeaa43, 0xe9cc4c, 0xefdb67, 0xf8f1b9]],
];
const STOPS = [0, 38, 86, 132, 174, 214, 255]; // how much light each of those is at
const DROP = 78643, RUN = 37137, OVER = 300; // a tap: how deep its ring is, how far it runs in a tick, and when it is over

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mul = (a, b) => Math.floor((a * b) / ONE);
const mix = (a, b, t) => a + mul(b - a, t);
const m24 = (a, b) => Math.floor((a * b) / 16777216);
const root = (v) => Math.floor(Math.sqrt(v));
const div = (a, b) => Math.trunc(a / b);
// two colours, t in 256ths
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
// tables, all in whole numbers, so both sides build the same ones
const SIN = new Int32Array(1025), POOL = new Int32Array(REACH), Q = new Int32Array(STEPS), TONE = new Int32Array(1025 + WRAP), UP = new Int32Array(1025);
for (let i = 0; i <= 256; i++) { // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
  const x = Math.floor((105414357 * i) / 1024);
  let t = x, v = x;
  for (let n = 2; n < 14; n += 2) t = -div(m24(m24(t, x), x), n * (n + 1)), v += t;
  v = (v + 128) >> 8, SIN[i] = SIN[512 - i] = v, SIN[512 + i] = SIN[1024 - i] = -v;
}
SIN[1024] = SIN[512] = 0;
for (let i = 0, g = 16777216; i < REACH; i++) POOL[i] = (g * 14) >> 20, g = m24(g, 16600000); // the light at each distance from a lamp, 256 to all of it
for (let i = 0; i <= 1024; i++) UP[i] = root(1048576 - i * i); // how much of a slope faces up by how much of it faces outwards, 1024 to all of it
for (let i = 0; i < STEPS; i++) Q[i] = root((2 * i + 1) * 65536); // how far out each step of a pearl is, 4096 to its edge
for (let i = 0, t; i <= 1024 + WRAP; i++) t = div(i * 1024, 1024 + WRAP), TONE[i] = Math.min(255, (((t * (420 + ((t * 604) >> 10)) >> 10) * 222) >> 10) + (i > 904 + WRAP ? ((i - 904 - WRAP) * (i - 904 - WRAP) * 37) >> 14 : 0)); // how bright a place on a pearl is by how squarely it faces the lamp, with a small glint where it does
const SIZE = new Int32Array(N), NEAR = new Int32Array(256); // how large each pearl is beside the others, and how much one swells by how far it is from the nearer lamp, squared
for (let i = 0; i < N; i++) { const h = (i * 40503 + 30000) & 65535; SIZE[i] = i < 2 ? 46000 : 36000 + mul(mul(mul(h, h), h), 60000); }
for (let i = 0, g = 16777216; i < 256; i++) NEAR[i] = mul(g >> 8, 131072), g = m24(g, 16398000);
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};

function newState() {
  return {
    P: new Uint32Array(W * H), ph: new Uint32Array(GO.length), k: new Int32Array(4), want: new Int32Array(4), acc: 0, tap: 0, px: new Int32Array(N), py: new Int32Array(N), rad: new Int32Array(N), now: new Int32Array(N), // each pearl: where it is in its pool, how far it reaches, and how large it would be
    tx: 0, ty: 0, fresh: 1, tint: -1e9, C: new Uint32Array(512), NZ: new Int32Array(STEPS), NR: new Int32Array(STEPS), RIM: new Int32Array(STEPS), // what the last knob makes of the colours, the upper lamp's and then the lower one's, and one pearl from its middle out: how much of it faces up and how much outwards, and how much of an LED there it covers, 255 to all of it
  };
}
// Where the upper lamp is, 65536ths of an LED. The lower one goes the other way across, so there is always one of each.
const lampX = (s) => 32 * ONE + sin(s.ph[0] >>> 16) * 12 + sin(s.ph[4] >>> 16) * 5;
const lampY = (s) => 34 * ONE + sin(s.ph[1] >>> 16) * 10 + sin(s.ph[5] >>> 16) * 4;
function dye(s) { // only while the last knob turns
  s.tint = s.k[3];
  const at = clip((s.k[3] + ONE) * 2, 0, 4 * ONE - 1), n = at >> 16, t = (at & 65535) >> 8;
  for (let side = 0; side < 2; side++) for (let i = 0, j = 0, a = TINTS[n][side], b = TINTS[n + 1][side]; i < 256; i++) {
    if (i > STOPS[j + 1]) j++;
    s.C[side * 256 + i] = blend(blend(a[j], b[j], t), blend(a[j + 1], b[j + 1], t), div((i - STOPS[j]) * 256, STOPS[j + 1] - STOPS[j]));
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  if (s.tap && ++s.tap > OVER) s.tap = 0;
  drift(s);
}
const tall = (s) => 256 + mul(s.k[2], 420); // how much taller a pearl is than a round one, and how much narrower, 256ths
const over = (v, far) => clip((Math.min(v, far - v) >> 4) + 32768, 0, ONE); // whether a pearl is over the panel, across or down, going over from yes to no in 16 LEDs
// The pearls go with the water and make room for each other, and between them they always cover as much of it: half of the count is of the whole pool and half of what is over the panel, so the light stays even as they come and go.
function drift(s) {
  const { k, ph, px, py, rad, now } = s, lx = lampX(s) + EDGE, ly = lampY(s) + 2 * EDGE, mx = W * ONE + 2 * EDGE - lx, my = ly + DOWN, a = ph[6] >>> 16, b = ph[7] >>> 16, c = ph[3] >>> 16, d = ph[2] >>> 16;
  const n = Math.min(3, k[1] >> 16), many = MANY[n] * ONE + (k[1] - n * ONE) * (MANY[n + 1] - MANY[n]), e = tall(s), f = div(65536, e);
  let sum = 1, on = 0;
  for (let i = 0; i < N; i++) {
    const x = (px[i] - lx) >> 16, y = (py[i] - ly) >> 16, u = (px[i] - mx) >> 16, w = (py[i] - my) >> 16, at = Math.min(x * x + y * y, u * u + w * w) >> 4;
    const v = mul(mul(SIZE[i], clip(many - i * ONE, 0, ONE)), ONE + mul(29491, (at < 256 ? NEAR[at] : 0) - 29491));
    now[i] = v, sum += mul(v, v), on += mul(mul(v, v), mul(over(px[i] - EDGE, W * ONE), over(py[i] - 2 * EDGE, H * ONE)));
    if (s.tap && s.tap < 150) { // a drop has fallen, and its ring shoves them out as it goes by
      const x = (px[i] - s.tx - EDGE) >> 8, y = (py[i] - s.ty - 2 * EDGE) >> 8, l = Math.max(1, root(x * x + y * y)), back = 6144 - ((s.tap * RUN) >> 8) + l;
      if (back > 0 && back < 6144) px[i] += div(x * back, l) * 5, py[i] += div(y * back, l) * 5;
    }
  }
  const big = root(Math.floor((FILL * 4294967296) / ((sum >> 1) + mul(on, 56448) + 1)));
  for (let i = 0; i < N; i++) {
    const r = Math.min(MOST, (now[i] * big) >> 8);
    rad[i] = s.fresh ? r : rad[i] + ((r - rad[i]) >> 4);
    px[i] += ((sin(mul(py[i], 390) + a) + sin(mul(py[i], 780) - b)) * 7) >> 8;
    py[i] += ((sin(mul(px[i], 780) + c) * 2 + sin(mul(px[i], 1560) - d)) * 7) >> 9;
  }
  for (let i = 0; i < NEARBY; i++) px[i] += ((i & 1 ? mx : lx) - px[i]) >> (i < 2 ? 8 : 10), py[i] += ((i & 1 ? my : ly) - py[i]) >> (i < 2 ? 8 : 10); // the first ones keep near the lamps, every other one near the lower, so neither ever hangs over nothing
  for (let i = 1; i < N; i++) for (let j = 0; rad[i] > LEAST && j < i; j++) {
    if (rad[j] <= LEAST) continue;
    let x = px[i] - px[j], y = py[i] - py[j];
    if (x > DW >> 1) x -= DW; else if (x < -(DW >> 1)) x += DW;
    if (y > DH >> 1) y -= DH; else if (y < -(DH >> 1)) y += DH;
    x = ((x >> 8) * e) >> 8, y = ((y >> 8) * f) >> 8;
    const r = (rad[i] + rad[j]) >> 8, d2 = x * x + y * y;
    if (d2 >= r * r) continue;
    const l = Math.max(1, root(d2)), gx = (div(x * (r - l), l) * f * 40) >> 8, gy = (div(y * (r - l), l) * e * 40) >> 8;
    px[i] += gx, py[i] += gy, px[j] -= gx, py[j] -= gy;
  }
  for (let i = 0; i < N; i++) {
    px[i] += px[i] < 0 ? DW : px[i] >= DW ? -DW : 0, py[i] += py[i] < 0 ? DH : py[i] >= DH ? -DH : 0;
  }
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 3 ? -256 : 0, i === 1 ? 1024 : 256) * 256;
  if (s.fresh) {
    for (let i = 0; i < GO.length; i++) s.ph[i] = (OPEN[i] << 24) + (Math.floor(Math.random() * 4294967296) >>> 6);
    s.k.set(s.want);
    const lx = lampX(s) + EDGE, ly = lampY(s) + 2 * EDGE;
    for (let i = 0; i < N; i++) {
      const x = Math.floor(Math.random() * 4294967296) >>> 16, y = (i * 40503 + 20000) & 65535;
      s.px[i] = x * 84, s.py[i] = y * 168;
      if (i < NEARBY) s.px[i] = (i & 1 ? DW - lx : lx) + (i < 2 ? 0 : x * 40 - 20 * ONE), s.py[i] = ly + (i & 1 ? DOWN : 0) + (i < 2 ? 0 : y * 60 - 30 * ONE);
    }
    for (let i = 0; i < 90; i++) drift(s), s.fresh = 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1, s.tx = lampX(s), s.ty = lampY(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { P, k, C, NZ, NR, RIM } = s;
  if (s.tint !== k[3]) dye(s);
  P.fill(0);
  const lx = lampX(s), ly = lampY(s), e = tall(s), f = div(65536, e), ring = s.tap * RUN, deep = s.tap ? div(DROP * (OVER - s.tap), OVER) : 0;
  const stop = Math.min(3, k[0] >> 14), part = (k[0] - (stop << 14)) * 4, [crest, inwards, outwards] = HOOPS[stop].map((v, i) => mix(v, HOOPS[stop + 1][i], part));

  // One pearl: its middle and how far it reaches, 65536ths of an LED.
  const pearl = (X, Y, r) => {
    const rx = ((r >> 8) * f) >> 8, ry = ((r >> 8) * e) >> 8, ex = rx * 256 + 40000, ey = ry * 256 + 40000;
    const x0 = Math.max(0, (X - ex + 65535) >> 16), x1 = Math.min(W - 1, (X + ex) >> 16), y0 = Math.max(0, (Y - ey + 65535) >> 16), y1 = Math.min(H - 1, (Y + ey) >> 16);
    if (x0 > x1 || y0 > y1 || rx < 160) return;
    let show = Math.min(256, (r - LEAST) >> 9);
    if (deep) {
      const tx = (X - s.tx) >> 8, ty = (Y - s.ty) >> 8, back = ring - root((((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256) * 256; // how far the ring is past it
      if (back > 0 && back < 32 * ONE) show = mul(show, Math.max(0, ONE - mul(deep, sin(back >> 6))));
    }
    // how far each lamp is, and which of them the pearl leans to
    const ax = (X - lx) >> 8, ay = (Y - ly) >> 8, bx = (X - W * ONE + lx) >> 8, by = (Y - ly - DOWN) >> 8;
    const a2 = ((ax * ax) >> 8) + ((ay * ay) >> 8), b2 = ((bx * bx) >> 8) + ((by * by) >> 8), lean = clip(32768 + ((b2 - a2) >> 4), 0, ONE);
    const ga = ((POOL[Math.min(REACH - 1, a2 >> 12)] + mul(FAINT, lean)) * show) >> 8, gb = ((POOL[Math.min(REACH - 1, b2 >> 12)] + mul(FAINT, ONE - lean)) * show) >> 8;
    // and which way it is, 4096ths
    const aim = (fx, fy, f2) => {
      const off = Math.max(256, root(f2 * 256)), up = div(LAMP * 4096, root((f2 + ((LAMP * LAMP) >> 8)) * 256)), side = root(16777216 - up * up);
      return [up, div(div(-fx * side, off) * 65536, rx), div(div(-fy * side, off) * 65536, ry)];
    };
    const [az, au, av] = aim(ax, ay, a2), [bz, bu, bv] = aim(bx, by, b2);
    // from its middle out
    const thin = div(THIN * 1024, rx), wide = Math.max(outwards, thin), high = Math.min(crest, 4096 - wide), inner = Math.max(inwards, thin);
    for (let i = 0; i < STEPS; i++) {
      const q = Q[i], u = clip(div((q - high) * 1024, q < high ? inner : wide), -1024, 1024), out = Math.min(4096 - q, high > 0 ? q - high + inner : 4096);
      NZ[i] = UP[Math.abs(u)], NR[i] = clip(div(u * 4096, q), -16384, 16384), RIM[i] = clip(((out * rx) >> 12) + 128, 0, 255);
    }
    const ix = Math.floor(1099511627776 / (rx * rx)), iy = Math.floor(1099511627776 / (ry * ry)), dx = x0 * 256 - (X >> 8), more = ix >> 3;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 256 - (Y >> 8);
      let q = Math.floor((dx * dx * ix + dy * dy * iy) / 1048576), dq = Math.floor(((512 * dx + 65536) * ix) / 1048576), a = dx * au + dy * av, b = dx * bu + dy * bv;
      for (let x = x0, o = y * W + x0; x <= x1; x++, o++, q += dq, dq += more, a += au * 256, b += bu * 256) {
        const i = Math.max(0, q >> 13);
        if (i >= STEPS || !RIM[i]) continue;
        const ta = (TONE[clip(((NZ[i] * az + NR[i] * (a >> 16)) >> 12) + WRAP, 0, 1024 + WRAP)] * ga) >> 8, tb = (TONE[clip(((NZ[i] * bz + NR[i] * (b >> 16)) >> 12) + WRAP, 0, 1024 + WRAP)] * gb) >> 8;
        const p = (RIM[i] << 16) | (ta << 8) | tb;
        if (p > P[o]) P[o] = p;
      }
    }
  };

  for (let i = 0; i < N; i++) {
    const r = s.rad[i], x = s.px[i] - EDGE, y = s.py[i] - 2 * EDGE;
    if (r > LEAST) for (const X of [x - DW, x, x + DW]) for (const Y of [y - DH, y, y + DH]) pearl(X, Y, r);
  }
  // The two lights on an LED add up, each less what the other takes from it, so the place where they meet stays narrow and clear.
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const p = P[o];
    if (!p) continue;
    const ta = (p >> 8) & 255, tb = p & 255, a = C[Math.max(0, ta - ((tb * 3) >> 2))], b = C[256 + Math.max(0, tb - (ta >> 2))], part = (p >> 16) + 1, add = (sh) => (Math.min(255, ((a >> sh) & 255) + ((b >> sh) & 255)) * part) >> 8;
    display.setPixel(x, y, add(16), add(8), add(0));
  }
}
