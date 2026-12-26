// ===== Patternflow pattern =====
// Title:   Half Under
// Family:  light
// Fabric:  pearls
// Idea:    Three moons drift in the dark, one large and two small, and the light on each comes round it slowly and waxes and wanes in its own time. Each is brightest along the edge that faces its light, and goes out softly towards the middle, so the other half is under the dark. High on the panel they are violet, low down crimson going to amber, and a moon between the two goes from one to the other through magenta.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 713; new colours and knobs, 26 December
// Round:   713
// ===============================
// @matrix 64x128
// @knobs Hollow=-1..1, Pearls=0..4, Stretch=0..1, Tint=-1..1
// Knob 1: Hollow. Empties the moons from the middle out. At -1 they are full round discs, at 0 soft shells, at 1 thin hoops.
// Knob 2: Pearls. How many. At 0 a single one, then two, three and five, at 4 eight. The ones already there keep their places.
// Knob 3: Stretch. Pulls every one out long, up and down. At 0 they are round, at 1 six times as tall as they are wide.
// Knob 4: Tint. Turns both colours the same way round. At -1 jade over violet, in the middle violet over amber, at 1 crimson over gold.
// Buttons: K1 tap lets a drop fall in the middle: its ring runs out, darkens the moons as it goes by and shoves them away, and they drift back.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const N = 8, LEAST = 80000, GAP = 4 * 256; // how many moons there can be, the smallest that is lit, which comes up over the next two LEDs, and how far apart they keep, 256ths
const GO = [2900000, 4300000, 3500000, 290000]; // how far each slow angle turns in a tick, 2^32 to a turn: the lamps across and down, how far behind the moons they are, and where the colours meet
const OPEN = [0, 30, 236, 60]; // where each one opens, 256 to a turn
const REACH = 1024; // how far a lamp goes, squared, in sixteens
const MANY = [1, 2, 3, 5, 8]; // by the second knob, five stops: how many moons
const BIG = [1769472, 1703936, 1605632, 1409024, 1146880]; // and how large the first one is, which makes room for the others
const SIZE = [0, 17, 11, 9, 9, 8, 8, 8]; // how large the others are, LEDs
const HOME = [[28, 41], [43, 94], [15, 109], [53, 12], [10, 78], [56, 67], [10, 13], [31, 9]]; // where each keeps near while they are round
const LONG = [[23, 64], [45, 84], [9, 101], [56, 26], [38, 28], [59, 66], [8, 20], [33, 108]]; // and where when they are long
const SWING = [9000, 19000, 14000]; // and how far round the light on it swings each way, 65536 to a turn: the first one, the second one, which it goes well past half way round, the third one, and over again
const TALL = [256, 322, 406, 512, 645]; // by the third knob, five stops: how much taller a moon is than a round one, 256ths, and it is as much narrower
const STEPS = 128; // how finely a moon is worked out from its middle out
const HOLES = [[256, 0], [150, 0], [12, 0], [0, 1700], [0, 3400]]; // by the first knob, five stops: how bright a moon is in its middle beside its edge, 256 to as bright, and how far out its hole goes, 4096 to its edge
const PHASE = [0, 0, -400, -450, -1000]; // and how far before a moon the lamps are, 4096ths, which is how much of it they light
const WANE = [100, 600, 900, 900, 600]; // and how far that goes to and fro, each moon in its own time
const EASE = [340, 170, 0, 0, 0]; // and how gently it goes from light to dark across it, 1024 to not at all
const DUSK = [230, 600, 1024, 1024, 1024]; // and how fast it goes dark on the far side, 1024 to as fast as it goes light on the near one
const CLOSED = [0, 0, 0, 80, 380]; // and the light that goes all the way round it, 1024 to all of it
const THIN = 820; // the least a hoop is wide, 256ths of an LED
const TINTS = [ // by the last knob, five stops: from high on the panel to low down in five steps, and in each from the dark to the lamp
  [[0x000000, 0x144336, 0x2c976f, 0x39c787, 0x4bd88d, 0x74e5a1], [0x000000, 0x133f43, 0x2d9499, 0x3cc5c6, 0x4bd3cf, 0x70ddd6], [0x000000, 0x0c2539, 0x1b5280, 0x22669f, 0x2569a5, 0x4b82b2], [0x000000, 0x07113b, 0x0e1f82, 0x16229e, 0x262ba5, 0x4e4eb3], [0x000000, 0x140b43, 0x3f1e99, 0x6836be, 0x854bc6, 0xa571d3]],
  [[0x000000, 0x0b1241, 0x193292, 0x2553bc, 0x3a77c7, 0x65a2d7], [0x000000, 0x11063c, 0x200c80, 0x200e9f, 0x241ca6, 0x4847b5], [0x000000, 0x210838, 0x481174, 0x5a1692, 0x5e1799, 0x773da7], [0x000000, 0x390c40, 0x7b1a82, 0xa221a5, 0xb533b0, 0xc45aba], [0x000000, 0x460e3b, 0x891d69, 0xad2b79, 0xc44480, 0xd56d93]],
  [[0x000000, 0x150d41, 0x341d91, 0x5b34bc, 0x7b4ac5, 0x9d6cd1], [0x000000, 0x290b42, 0x5f188f, 0x952db8, 0xb33ec0, 0xc959c9], [0x000000, 0x3d0d40, 0x851b86, 0xa32087, 0xa21e6e, 0xa52c65], [0x000000, 0x480e35, 0x911b63, 0xac1e4d, 0xad1c2b, 0xb23029], [0x000000, 0x500e20, 0x9b1a36, 0xc03f2b, 0xd27638, 0xdd9c47]],
  [[0x000000, 0x300e41, 0x6e1f8b, 0x9f34b7, 0xbc4fc9, 0xd675da], [0x000000, 0x440e43, 0x8c1c82, 0xb02895, 0xbb3893, 0xc6569b], [0x000000, 0x3e0c2b, 0x7e1750, 0x9a1b51, 0x9d1b42, 0xa32a42], [0x000000, 0x460c1c, 0x8d172e, 0xa91b21, 0xb02e20, 0xbb5133], [0x000000, 0x50120e, 0xa53721, 0xce6530, 0xd7893a, 0xe1ab4d]],
  [[0x000000, 0x540f28, 0xab1d45, 0xc02947, 0xc53e4b, 0xd16666], [0x000000, 0x500d18, 0x9f1a23, 0xb21f1d, 0xbb3f30, 0xc96f58], [0x000000, 0x480f0c, 0x922d1c, 0xa84324, 0xac5328, 0xb46f3e], [0x000000, 0x542412, 0xa95628, 0xc37433, 0xc88537, 0xd09e50], [0x000000, 0x623c1a, 0xc18536, 0xe1ac44, 0xe6c04c, 0xecd465]],
];
const STOPS = [0, 30, 82, 140, 200, 255]; // how much light each of those is at
const DROP = 104858, RUN = 45000, OVER = 300; // a tap: how deep its ring is, how far it runs in a tick, and when it is over

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mul = (a, b) => Math.floor((a * b) / ONE);
const mix = (a, b, t) => a + mul(b - a, t);
const m24 = (a, b) => Math.floor((a * b) / 16777216);
const root = (v) => Math.floor(Math.sqrt(v));
const div = (a, b) => Math.trunc(a / b);
// two colours, t in 256ths
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00);
// tables, all in whole numbers, so both sides build the same ones
const SIN = new Int32Array(1025), POOL = new Int32Array(REACH), Q = new Int32Array(STEPS), UP = new Int32Array(STEPS);
for (let i = 0; i <= 256; i++) { // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
  const x = Math.floor((105414357 * i) / 1024);
  let t = x, v = x;
  for (let n = 2; n < 14; n += 2) t = -div(m24(m24(t, x), x), n * (n + 1)), v += t;
  v = (v + 128) >> 8, SIN[i] = SIN[512 - i] = v, SIN[512 + i] = SIN[1024 - i] = -v;
}
SIN[1024] = SIN[512] = 0;
for (let i = 0, g = 16777216; i < REACH; i++) POOL[i] = Math.min(256, (g * 34) >> 20), g = m24(g, 16722500); // the light at each distance from a lamp, 256 to all of it
for (let i = 0; i < STEPS; i++) Q[i] = root((2 * i + 1) * 65536), UP[i] = root(16777216 - Q[i] * Q[i]); // how far out each step of a moon is and how much of it faces up there, 4096 to all of it
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};

function newState() {
  return {
    P: new Uint16Array(W * H), ph: new Uint32Array(GO.length), go: new Uint32Array(4 * N), k: new Int32Array(4), want: new Int32Array(4), acc: 0, tap: 0, px: new Int32Array(N), py: new Int32Array(N), rad: new Int32Array(N), // each moon: where it is and how far it reaches, 65536ths of an LED
    fresh: 1, tint: -1e9, C: new Uint32Array(5 * 256), NZ: new Int32Array(STEPS), NR: new Int32Array(STEPS), FAR: new Int32Array(STEPS), SH: new Int32Array(STEPS), // what the last knob makes of the colours, and one moon from its middle out: how much of it faces up, how much outwards, how far the light goes round it, and how much light it holds there
  };
}
const slow = (s, i) => sin(s.ph[i] >>> 16);
function dye(s) { // only while the last knob turns
  s.tint = s.k[3];
  const at = clip((s.k[3] + ONE) * 2, 0, 4 * ONE - 1), n = at >> 16, t = (at & 65535) >> 8;
  for (let side = 0; side < 5; side++) for (let i = 0, j = 0, a = TINTS[n][side], b = TINTS[n + 1][side]; i < 256; i++) {
    if (i > STOPS[j + 1]) j++;
    s.C[side * 256 + i] = blend(blend(a[j], b[j], t), blend(a[j + 1], b[j + 1], t), div((i - STOPS[j]) * 256, STOPS[j + 1] - STOPS[j]));
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  for (let i = 0; i < 4 * N; i++) s.go[i] += i < 2 * N ? 1500000 + ((i * 40503 + 47000) & 65535) * 20 : (1700000 + ((i * 40503 + 3000) & 65535) * 20); // each moon has a pace of its own, across and down, and in how its light tilts and how it waxes
  if (s.tap && ++s.tap > OVER) s.tap = 0;
  drift(s);
}
const tall = (s) => { const i = Math.min(3, s.k[2] >> 14); return mix(TALL[i], TALL[i + 1], (s.k[2] - (i << 14)) * 4); }; // how much taller a moon is than a round one, and how much narrower, 256ths
// The moons wander about their places and make room for each other, and none goes over the edge of the panel.
function drift(s) {
  const { k, go, px, py, rad } = s;
  const n = Math.min(3, k[1] >> 16), part = k[1] - n * ONE, many = MANY[n] * ONE + part * (MANY[n + 1] - MANY[n]), e = tall(s), f = div(65536, e);
  for (let i = 0; i < N; i++) {
    const r = mul(i ? SIZE[i] * ONE : mix(BIG[n], BIG[n + 1], part), clip(many - i * ONE, 0, ONE));
    rad[i] = s.fresh ? r : rad[i] + ((r - rad[i]) >> 4);
    if (s.tap && s.tap < 150) { // a drop has fallen, and its ring shoves them out as it goes by
      const x = (px[i] - 32 * ONE) >> 8, y = (py[i] - 72 * ONE) >> 8, l = Math.max(1, root(x * x + y * y)), back = 6144 - ((s.tap * RUN) >> 8) + l;
      if (back > 0 && back < 6144) px[i] += div(x * back, l) * 20, py[i] += div(y * back, l) * 20;
    }
    const x = mix(HOME[i][0] * ONE, LONG[i][0] * ONE, k[2]) + ((sin(go[2 * i] >>> 16) * 6 + sin(go[2 * i] >>> 14) * 3) >> 8) * f, y = mix(HOME[i][1] * ONE, LONG[i][1] * ONE, k[2]) + sin(go[2 * i + 1] >>> 16) * 10 + sin(go[2 * i + 1] >>> 14) * 5;
    if (s.fresh) px[i] = x, py[i] = y;
    px[i] += (x - px[i]) >> 6, py[i] += (y - py[i]) >> 6;
  }
  for (let i = 1; i < N; i++) for (let j = 0; rad[i] > LEAST && j < i; j++) {
    if (rad[j] <= LEAST) continue;
    const x = (((px[i] - px[j]) >> 8) * e) >> 8, y = (((py[i] - py[j]) >> 8) * f) >> 8, r = ((rad[i] + rad[j]) >> 8) + GAP, d2 = x * x + y * y;
    if (d2 >= r * r) continue;
    const l = Math.max(1, root(d2)), gx = (div(x * (r - l), l) * f * 120) >> 8, gy = (div(y * (r - l), l) * e * 120) >> 8;
    px[i] += gx, py[i] += gy, px[j] -= gx >> 2, py[j] -= gy >> 2; // the larger one gives way less
  }
  for (let i = 0; i < N; i++) {
    const x = Math.min(32 * ONE, (rad[i] >> 8) * f + 150000), y = Math.min(64 * ONE, (rad[i] >> 8) * e + 150000);
    px[i] = clip(px[i], x - 32768, W * ONE - x - 32768), py[i] = clip(py[i], y - 32768, H * ONE - y - 32768);
  }
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 0 || i === 3 ? -256 : 0, i === 1 ? 1024 : 256) * 256;
  if (s.fresh) {
    for (let i = 0; i < GO.length; i++) s.ph[i] = (OPEN[i] << 24) + (Math.floor(Math.random() * 4294967296) >>> 6);
    for (let i = 0; i < 4 * N; i++) s.go[i] = ((i * 23000 + (i < 2 * N ? 9000 : 0)) << 16) + (Math.floor(Math.random() * 4294967296) >>> 5);
    s.k.set(s.want);
    for (let i = 0; i < 90; i++) drift(s), s.fresh = 0;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tap = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { P, k, C, NZ, NR, FAR, SH } = s;
  if (s.tint !== k[3]) dye(s);
  P.fill(0);
  const e = tall(s), f = div(65536, e), ring = s.tap * RUN, deep = s.tap ? div(DROP * (OVER - s.tap), OVER) : 0;
  // the lamps hang past the right edge, one high and one low, and go up and down together
  const lx = 84 * ONE + slow(s, 0) * 8, la = 14 * ONE + slow(s, 1) * 24, lb = 112 * ONE + slow(s, 1) * 20;
  const at = clip((k[0] + ONE) * 2, 0, 4 * ONE - 1), stop = at >> 16, part = at & 65535;
  const core = mix(HOLES[stop][0], HOLES[stop + 1][0], part), hole = mix(HOLES[stop][1], HOLES[stop + 1][1], part), closed = mix(CLOSED[stop], CLOSED[stop + 1], part), ease = mix(EASE[stop], EASE[stop + 1], part), dusk = mix(DUSK[stop], DUSK[stop + 1], part);
  const phase = mix(PHASE[stop], PHASE[stop + 1], part) + mul(slow(s, 2), 200), wane = mix(WANE[stop], WANE[stop + 1], part);

  // One moon: its middle and how far it reaches, 65536ths of an LED, and how far round its light is, 65536 to a turn, and how far it has waxed, 65536 to all of it.
  const moon = (X, Y, r, tilt, waxed) => {
    const rx = ((r >> 8) * f) >> 8, ry = ((r >> 8) * e) >> 8, ex = rx * 256 + 40000, ey = ry * 256 + 40000;
    const x0 = Math.max(0, (X - ex + 65535) >> 16), x1 = Math.min(W - 1, (X + ex) >> 16), y0 = Math.max(0, (Y - ey + 65535) >> 16), y1 = Math.min(H - 1, (Y + ey) >> 16);
    if (x0 > x1 || y0 > y1 || rx < 160) return;
    let show = Math.min(256, (r - LEAST) >> 9);
    if (deep) {
      const tx = (X - 32 * ONE) >> 8, ty = (Y - 72 * ONE) >> 8, back = ring - root((((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256) * 256; // how far the ring is past it
      if (back > 0 && back < 64 * ONE) show = mul(show, Math.max(0, ONE - mul(deep, sin(back >> 7))));
    }
    // the light of both lamps on it as one, so it has a single edge of shadow
    let vx = 0, vy = 0;
    for (const ly of [la, lb]) {
      const x = (lx - X) >> 8, y = (ly - Y) >> 8, d2 = ((x * x) >> 8) + ((y * y) >> 8), g = POOL[Math.min(REACH - 1, d2 >> 12)] * 16, l = Math.max(256, root(d2 * 256));
      vx += div(x * g, l), vy += div(y * g, l);
    }
    const light = (Math.min(256, root(vx * vx + vy * vy) >> 4) * show) >> 8;
    const cs = sin(tilt + 16384), sn = sin(tilt), wx = mul(vx, cs) - mul(vy, sn), wy = mul(vy, cs) + mul(vx, sn), l = Math.max(1, root(wx * wx + wy * wy)), up = clip(phase + mul(waxed, wane), -4000, 4000), side = root(16777216 - up * up);
    const au = div(div(wx * side, l) * 65536, rx), av = div(div(wy * side, l) * 65536, ry);
    // from its middle out
    const heart = Math.min(230, core + clip((up + 900) >> 4, 0, Math.max(0, 110 - (hole >> 3)))); // its middle fills as it waxes, so the edge of the shadow never caves in
    const from = Math.min(hole, 4096 - div(THIN * 4096, rx)), wide = 4096 - Math.max(0, from);
    for (let i = 0; i < STEPS; i++) {
      const q = Q[i], q4 = (((q * q) >> 12) * ((q * q) >> 12)) >> 12, gain = 1130 + ((q4 * 700) >> 12); // the light holds out along the edge, so the horns end thin
      NZ[i] = (UP[i] * gain) >> 12, NR[i] = gain, FAR[i] = q4 >> 5;
      const hold = clip(div((q - from) * 256, wide), 0, 256), out = clip((((4096 - q) * rx) >> 13) + 36, 0, 255);
      SH[i] = (out << 16) | Math.min(255, heart + (((256 - heart) * hold) >> 8));
    }
    const ix = Math.floor(1099511627776 / (rx * rx)), iy = Math.floor(1099511627776 / (ry * ry)), dx = x0 * 256 - (X >> 8), more = ix >> 3;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 256 - (Y >> 8);
      let q = Math.floor((dx * dx * ix + dy * dy * iy) / 1048576), dq = Math.floor(((512 * dx + 65536) * ix) / 1048576), a = dx * au + dy * av;
      for (let x = x0, o = y * W + x0; x <= x1; x++, o++, q += dq, dq += more, a += au * 256) {
        const i = Math.max(0, q >> 13);
        if (i >= STEPS) continue;
        let near = ((NZ[i] * up + NR[i] * (a >> 16)) >> 12) + FAR[i];
        if (near < 0) near = (near * dusk) >> 10;
        const face = closed + ((clip(((near * (1024 - ease)) >> 10) + ease, 0, 1024) * (1024 - closed)) >> 10), tone = (((face * (SH[i] & 255)) >> 10) * light) >> 8;
        const p = ((SH[i] >> 16) << 8) | Math.min(255, tone);
        if (tone && p > P[o]) P[o] = p;
      }
    }
  };
  for (let i = 0; i < N; i++) if (s.rad[i] > LEAST) moon(s.px[i], s.py[i], s.rad[i], mul(sin(s.go[2 * N + 2 * i] >>> 16), SWING[i % 3]), sin(s.go[2 * N + 2 * i + 1] >>> 16));
  // The colour goes from the upper one to the lower one down the panel.
  const meet = 60 * ONE + slow(s, 3) * 9;
  for (let y = 0, o = 0; y < H; y++) {
    const down = clip((y * ONE - meet) >> 11, 0, 1023), c = (down >> 8) * 256, t = down & 255;
    for (let x = 0; x < W; x++, o++) {
      const p = P[o];
      if (!p) continue;
      const v = blend(C[c + (p & 255)], C[c + 256 + (p & 255)], t), part = (p >> 8) + 1;
      display.setPixel(x, y, ((v >> 16) * part) >> 8, (((v >> 8) & 255) * part) >> 8, ((v & 255) * part) >> 8);
    }
  }
}
