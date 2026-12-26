// ===== Patternflow pattern =====
// Title:   Half Under
// Family:  light
// Fabric:  pearls
// Idea:    Drops of light drift on black water and make room for each other, and the one a wandering lamp hangs over swells. A slow tide runs through them: what is under it is blue, what is out of it is pink, and where the two meet the lights add up.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 713; new colours and knobs, 26 December
// Round:   713
// ===============================
// @matrix 64x128
// @knobs Hollow=0..1, Drops=0..4, Stretch=0..1, Tint=-1..1
// Knob 1: Hollow. Opens a hole in every drop. At 0 they are full and brightest in the middle, half way up they are wide rings, at 1 thin hoops.
// Knob 2: Drops. How many. At 0 four large ones, at 2 twelve, at 4 thirty-one small ones. The new ones push their way in.
// Knob 3: Stretch. Pulls every drop out long, up and down. At 0 they are round, at 1 seven times as tall as they are wide.
// Knob 4: Tint. The colour, from cold to warm. At -1 cyan and blue, in the middle blue and pink, at 1 rose and red.
// Buttons: K1 tap lets a drop fall under the lamp: its ring runs out, washes over their colours and shoves them away, and they drift back over the hole it left.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const N = 31, EDGE = 10 * ONE, DW = 84 * ONE, DH = 168 * ONE, FILL = 1600, LEAST = 80000; // how many drops there can be, the pool they drift in, which meets itself at its edges, how far it goes past the panel to the side and half as far as up and down, how much of it they cover, LEDs over pi, and the smallest that is lit, which comes up over the next two LEDs
const GO = [4785000, 3304000, 2621000, 1253000, 945600, 1139000, 2392000, 2017000, 1511000, 1327000, 1093000]; // how far each slow angle turns in a tick, 2^32 to a turn: three swells, the lamp across and down, two of the currents, the lamp's second way across and down, and the other two currents
const OPEN = [0, 41, 81, 0, 16, 0, 0, 90, 200, 0, 64]; // where each one opens, 256 to a turn
const SWELL = [[330, 600, 49152], [-690, 400, 36044], [730, 890, 26214]]; // each swell of the tide: 65536ths of a turn for an LED across and down, and how high it is
const EDGES = 400; // how sharply blue goes over to pink, 256ths
const REACH = 1024; // how far the lamp's light goes, squared, in sixteens
const STEPS = 128, GLOW = 400; // how finely a drop is worked out from its middle out, and how far its light goes past where the next one begins, 256ths
const HOOPS = [[0, 4096, 4096], [1600, 1300, 2300], [2130, 1000, 1400], [2450, 680, 830], [2640, 450, 450]]; // by the first knob, five stops: how far out a drop is brightest, 4096 to its edge, and how far its light fades over inwards and outwards from there
const THIN = 1800; // the least LEDs a ring fades over to either side, 1024ths
const PAIRS = [ // by the last knob, five stops: under the tide and out of it, from unlit to lit
  [[0x000000, 0x103c62, 0x228eb4, 0x48cadc, 0x9ee8f0], [0x000000, 0x0e1a5c, 0x2352ae, 0x4c90d6, 0x9ac4ee]],
  [[0x000000, 0x142462, 0x3460b6, 0x669cda, 0xaaccf0], [0x000000, 0x301655, 0x6a3cac, 0xa078d4, 0xceb0ea]],
  [[0x000000, 0x191761, 0x4344b6, 0x7488d8, 0xacc0ee], [0x000000, 0x4a174a, 0xa43082, 0xda66ac, 0xeca8cc]],
  [[0x000000, 0x36135a, 0x78309e, 0xb468cc, 0xdcaae2], [0x000000, 0x47102c, 0xa8284c, 0xdc5c72, 0xeea8a8]],
  [[0x000000, 0x4a103a, 0xa8286c, 0xdc5c92, 0xeea6be], [0x000000, 0x480e14, 0xae2a28, 0xe05e48, 0xf0a486]],
];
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
const SIN = new Int32Array(1025), POOL = new Int32Array(REACH), Q = new Int32Array(STEPS), DOME = new Int32Array(257), SIDES = new Int32Array(257);
for (let i = 0; i <= 256; i++) { // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
  const x = Math.floor((105414357 * i) / 1024);
  let t = x, v = x;
  for (let n = 2; n < 14; n += 2) t = -div(m24(m24(t, x), x), n * (n + 1)), v += t;
  v = (v + 128) >> 8, SIN[i] = SIN[512 - i] = v, SIN[512 + i] = SIN[1024 - i] = -v;
}
SIN[1024] = SIN[512] = 0;
for (let i = 0, g = 16777216; i < REACH; i++) POOL[i] = 150 + ((g * 106) >> 24), g = m24(g, 16721296); // the light at each distance from the lamp, 256 to all of it
for (let i = 0; i < STEPS; i++) Q[i] = root((2 * i + 1) * 65536); // how far out each step of a drop is, 4096 to its edge
for (let i = 0; i <= 256; i++) {
  const a = 256 - ((i * i) >> 8), part = (v) => { const t = Math.min(256, (v * 5) >> 2); return (t * t * (768 - 2 * t)) >> 16; };
  DOME[i] = (255 * a * a) >> 16; // how light goes from the brightest part of a drop to its edge
  SIDES[i] = (part(256 - i) << 16) | part(i); // how much of it is blue and how much pink, by where the tide is: over two thirds of each where they meet
}
const SIZE = new Int32Array(N), NEAR = new Int32Array(256); // how large each drop is beside the others, and how much one swells by how far it is from the lamp, squared
for (let i = 0; i < N; i++) { const h = (i * 40503 + 9000) & 65535; SIZE[i] = 36000 + mul(mul(mul(h, h), h), 60000); }
for (let i = 0, g = 16777216; i < 256; i++) NEAR[i] = mul(g >> 8, 131072), g = m24(g, 16398000);
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};

function newState() {
  return {
    P: new Uint32Array(W * H), ph: new Uint32Array(GO.length), k: new Int32Array(4), want: new Int32Array(4), acc: 0, tap: 0, px: new Int32Array(N), py: new Int32Array(N), rad: new Int32Array(N), now: new Int32Array(N), // each drop: where it is in its pool, how far it reaches, and how large it would be
    tx: 0, ty: 0, fresh: 1, tint: -1e9, A: new Uint32Array(256), B: new Uint32Array(256), L: new Int32Array(STEPS),
  };
}
// Where the lamp is, 65536ths of an LED.
const lampX = (s) => 30 * ONE + sin(s.ph[3] >>> 16) * 12 + sin(s.ph[7] >>> 16) * 5;
const lampY = (s) => 61 * ONE + sin(s.ph[4] >>> 16) * 20 + sin(s.ph[8] >>> 16) * 8;
function dye(s) { // only while the last knob turns
  s.tint = s.k[3];
  const at = clip((s.k[3] + ONE) * 2, 0, 4 * ONE - 1), n = at >> 16, t = (at & 65535) >> 8;
  for (let i = 0; i < 256; i++) {
    const j = i >> 6, u = (i & 63) * 4 + (i >> 6);
    const of = (side) => blend(blend(PAIRS[n][side][j], PAIRS[n + 1][side][j], t), blend(PAIRS[n][side][j + 1], PAIRS[n + 1][side][j + 1], t), u);
    s.A[i] = of(0), s.B[i] = of(1);
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  if (s.tap && ++s.tap > OVER) s.tap = 0;
  drift(s);
}
const tall = (s) => 256 + mul(s.k[2], 420); // how much taller a drop is than a round one, and how much narrower, 256ths
const over = (v, far) => clip((Math.min(v, far - v) >> 4) + 32768, 0, ONE); // whether a drop is over the panel, across or down, going over from yes to no in 16 LEDs
// The drops go with the water and make room for each other, and between them they always cover as much of it: half of the count is of the whole pool and half of what is over the panel, so the light stays even as they come and go.
function drift(s) {
  const { k, ph, px, py, rad, now } = s, lx = lampX(s) + EDGE, ly = lampY(s) + 2 * EDGE, a = ph[9] >>> 16, b = ph[10] >>> 16, c = ph[6] >>> 16, d = ph[5] >>> 16;
  const many = 4 * ONE + ((k[1] * 5) >> 2) + ((mul(k[1], k[1]) * 11) >> 3), e = tall(s), f = div(65536, e);
  let sum = 1, on = 0;
  for (let i = 0; i < N; i++) {
    const x = (px[i] - lx) >> 16, y = (py[i] - ly) >> 16, at = (x * x + y * y) >> 4;
    const v = mul(mul(SIZE[i], clip(many - i * ONE, 0, ONE)), ONE + mul(29491, (at < 256 ? NEAR[at] : 0) - 29491));
    now[i] = v, sum += mul(v, v), on += mul(mul(v, v), mul(over(px[i] - EDGE, W * ONE), over(py[i] - 2 * EDGE, H * ONE)));
    if (s.tap && s.tap < 150) { // a drop has fallen, and its ring shoves them out as it goes by
      const x = (px[i] - s.tx - EDGE) >> 8, y = (py[i] - s.ty - 2 * EDGE) >> 8, l = Math.max(1, root(x * x + y * y)), back = 6144 - ((s.tap * RUN) >> 8) + l;
      if (back > 0 && back < 6144) px[i] += div(x * back, l) * 5, py[i] += div(y * back, l) * 5;
    }
  }
  const big = root(Math.floor((FILL * 4294967296) / ((sum >> 1) + mul(on, 56448) + 1)));
  for (let i = 0; i < N; i++) {
    const r = Math.min(28 * ONE, (now[i] * big) >> 8);
    rad[i] = s.fresh ? r : rad[i] + ((r - rad[i]) >> 4);
    px[i] += (sin(mul(py[i], 390) + a) + sin(mul(py[i], 780) - b)) >> 5;
    py[i] += (sin(mul(px[i], 780) + c) * 2 + sin(mul(px[i], 1560) - d)) >> 6;
  }
  for (let i = 1; i < N; i++) for (let j = 0; rad[i] > LEAST && j < i; j++) {
    if (rad[j] <= LEAST) continue;
    let x = px[i] - px[j], y = py[i] - py[j];
    if (x > DW >> 1) x -= DW; else if (x < -(DW >> 1)) x += DW;
    if (y > DH >> 1) y -= DH; else if (y < -(DH >> 1)) y += DH;
    x = ((x >> 8) * e) >> 8, y = ((y >> 8) * f) >> 8;
    const r = (rad[i] + rad[j]) >> 8, d2 = x * x + y * y;
    if (d2 >= r * r) continue;
    const l = Math.max(1, root(d2)), mx = (div(x * (r - l), l) * f * 40) >> 8, my = (div(y * (r - l), l) * e * 40) >> 8;
    px[i] += mx, py[i] += my, px[j] -= mx, py[j] -= my;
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
    for (let i = 0; i < N; i++) s.px[i] = (Math.floor(Math.random() * 4294967296) >>> 16) * 84, s.py[i] = (((i * 40503 + 20000) & 65535) * 168);
    for (let i = 0; i < 90; i++) drift(s), s.fresh = 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1, s.tx = lampX(s), s.ty = lampY(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { P, ph, k, A, B, L } = s;
  if (s.tint !== k[3]) dye(s);
  P.fill(0);
  const lx = lampX(s), ly = lampY(s), e = tall(s), f = div(65536, e), ring = s.tap * RUN, deep = s.tap ? div(DROP * (OVER - s.tap), OVER) : 0;
  const stop = Math.min(3, k[0] >> 14), part = (k[0] - (stop << 14)) * 4, [crest, inwards, outwards] = HOOPS[stop].map((v, i) => mix(v, HOOPS[stop + 1][i], part));

  // One drop: its middle and how far it reaches, 65536ths of an LED.
  const drop = (X, Y, r) => {
    const far = ((r >> 8) * GLOW) >> 8, rx = (far * f) >> 8, ry = (far * e) >> 8;
    const x0 = Math.max(0, (X - rx * 256 + 65535) >> 16), x1 = Math.min(W - 1, (X + rx * 256) >> 16), y0 = Math.max(0, (Y - ry * 256 + 65535) >> 16), y1 = Math.min(H - 1, (Y + ry * 256) >> 16);
    if (x0 > x1 || y0 > y1 || rx < 160) return;
    const fx = (X - lx) >> 8, fy = (Y - ly) >> 8, glow = (POOL[Math.min(REACH - 1, (((fx * fx) >> 8) + ((fy * fy) >> 8)) >> 12)] * Math.min(256, (r - LEAST) >> 9)) >> 8;
    // where the tide is on it, 65536 for one swell at its highest, and how it slopes there, for an LED
    let z = 0, wx = 0, wy = 0;
    for (let i = 0; i < 3; i++) {
      const [u, v, high] = SWELL[i], a = mul(X, u) + mul(Y, v) + (i === 1 ? ph[i] >>> 16 : -(ph[i] >>> 16)), c = mul(sin(a + 16384), high) >> 4;
      z += mul(sin(a), high), wx += c * u, wy += c * v;
    }
    wx = ((wx >> 8) * 402) >> 10, wy = ((wy >> 8) * 402) >> 10;
    if (deep) {
      const tx = (X - s.tx) >> 8, ty = (Y - s.ty) >> 8, back = ring - root((((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256) * 256; // how far the ring is past it
      if (back > 0 && back < 64 * ONE) z -= mul(deep, sin(back >> 6));
    }
    // how bright it is from its middle out
    const thin = div(THIN * 1024, rx), wide = Math.max(outwards, thin), rim = Math.min(crest, 4096 - wide), inner = div(1048576, Math.max(inwards, thin)), outer = div(1048576, wide);
    for (let i = 0; i < STEPS; i++) {
      const q = Q[i] - rim;
      L[i] = (DOME[Math.min(256, (q < 0 ? -q * inner : q * outer) >> 12)] * glow) >> 8;
    }
    const ix = Math.floor(1099511627776 / (rx * rx)), iy = Math.floor(1099511627776 / (ry * ry)), dx = x0 * 256 - (X >> 8), more = ix >> 3, lean = ((wx * EDGES) >> 8) << 7;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 256 - (Y >> 8);
      let q = Math.floor((dx * dx * ix + dy * dy * iy) / 1048576), dq = Math.floor(((512 * dx + 65536) * ix) / 1048576), t = 8421376 + (((z + ((dx * wx) >> 8) + ((dy * wy) >> 8)) * EDGES) >> 1);
      for (let x = x0, o = y * W + x0; x <= x1; x++, o++, q += dq, dq += more, t += lean) {
        const i = q >> 13;
        if (i < STEPS) P[o] += (Math.imul(L[Math.max(0, i)], SIDES[clip(t >> 16, 0, 256)]) >>> 8) & 0xff00ff;
      }
    }
  };

  for (let i = 0; i < N; i++) {
    const r = s.rad[i], x = s.px[i] - EDGE, y = s.py[i] - 2 * EDGE;
    if (r > LEAST) for (const X of [x - DW, x, x + DW]) for (const Y of [y - DH, y, y + DH]) drop(X, Y, r);
  }
  // Two lights on one LED add up, and never past all of it.
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const p = P[o];
    if (!p) continue;
    const a = A[Math.min(255, p >>> 16)], b = B[Math.min(255, p & 65535)], add = (sh) => { const u = (a >>> sh) & 255, v = (b >>> sh) & 255; return u + v - ((u * v) >> 8); };
    display.setPixel(x, y, add(16), add(8), add(0));
  }
}
