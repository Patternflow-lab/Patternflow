// ===== Patternflow pattern =====
// Title:   Half Under
// Family:  light
// Fabric:  pearls
// Idea:    Three moons drift in the dark, one large and two small, down a slope from the upper right to the lower left. One lamp past the edge of the panel lights them all. It goes slowly round from over the panel to its lower right, and to and fro, so all three lean and wax and wane together. Each is brightest along the edge that faces it, and goes out softly towards the middle, so the other half is under the dark. High on the panel they are green, then teal and blue on the way down, and violet at the foot, and their shadows go through deep teal to navy.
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
// Knob 4: Tint. From cold to hot. At -1 azure over violet, in the middle green over violet, at 1 crimson over gold.
// Buttons: K1 tap lets a drop fall in the middle: its ring runs out, darkens the moons as it goes by and shoves them away, and they drift back.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, ONE = 65536;
const TICK = 16667; // microseconds, 60 ticks a second
const N = 8, LEAST = 80000, GAP = 4 * 256; // how many moons there can be, the smallest that is lit, which comes up over the next two LEDs, and how far apart they keep, 256ths
const GO = [550000, 240000, 1790000, 290000]; // how far each slow angle turns in a tick, 2^32 to a turn: the lamp round the panel and slower still over that, how far behind the moons it is, and where the colours meet
const OPEN = [246, 0, 241, 60]; // where each one opens, 256 to a turn
const AWAY = 240, AIM = -4000, FAR_ROUND = 5400, ROUND = 3800; // the lamp is this many LEDs from the middle of the panel, and this far round it from the right, 65536 to a turn: a little above it, and how far that swings in each of its two angles, so it goes from over the panel round to its lower right
const MANY = [1, 2, 3, 5, 8]; // by the second knob, five stops: how many moons
const BIG = [1769472, 1703936, 1572864, 1409024, 1146880]; // and how large the first one is, which makes room for the others
const SIZE = [0, 18, 11, 9, 9, 8, 8, 8]; // how large the others are, LEDs
const HOME = [[34, 37], [38, 83], [13, 108], [54, 11], [9, 80], [54, 111], [9, 13], [9, 50]]; // where each keeps near while they are round
const LONG = [[23, 64], [45, 84], [9, 101], [56, 26], [38, 28], [59, 66], [8, 20], [33, 108]]; // and where when they are long
const ROAM = [[9, 11], [12, 7], [8, 6], [5, 6], [5, 6], [5, 6], [5, 6], [5, 6]]; // how far each goes from there, across and down, LEDs, and half as far again now and then
const TALL = [256, 322, 406, 512, 645]; // by the third knob, five stops: how much taller a moon is than a round one, 256ths, and it is as much narrower
const STEPS = 128; // how finely a moon is worked out from its middle out
const HOLES = [[256, 0], [150, 0], [12, 0], [0, 1700], [0, 3400]]; // by the first knob, five stops: how bright a moon is in its middle beside its edge, 256 to as bright, and how far out its hole goes, 4096 to its edge
const PHASE = [0, 0, -300, -450, -1000]; // and how far before a moon the lamp is, 4096ths, which is how much of it is lit
const WANE = [100, 600, 900, 900, 600]; // and how far that goes to and fro, one lamp for them all
const EASE = [480, 200, 0, 0, 0]; // and how gently it goes from light to dark across it, 1024 to not at all
const DUSK = [700, 800, 1024, 1024, 1024]; // and how fast it goes dark on the far side, 1024 to as fast as it goes light on the near one
const CLOSED = [70, 0, 0, 80, 760]; // and the light that goes all the way round it, 1024 to all of it
const THIN = 1000; // the least a hoop is wide, 256ths of an LED
const TINTS = [ // by the last knob, nine stops: from high on the panel to low down in five steps, and in each from the dark to the lamp
  [[0x000000, 0x0b053e, 0x0b137f, 0x173bae, 0x346ec4, 0x65a2d7], [0x000000, 0x11063f, 0x140a7e, 0x0f11a3, 0x2a3bb7, 0x5c72ca], [0x000000, 0x170740, 0x280d82, 0x3417a8, 0x452fb6, 0x6a5cc7], [0x000000, 0x1d0841, 0x3d1185, 0x5b20ae, 0x763bbe, 0x9867cf], [0x000000, 0x230942, 0x521488, 0x8129b4, 0xa447c6, 0xc272d7]],
  [[0x000000, 0x04043b, 0x112b7f, 0x2469b7, 0x3f9acf, 0x6ec1df], [0x000000, 0x0a053c, 0x0b127b, 0x1a3aac, 0x3663c1, 0x648ed2], [0x000000, 0x10063e, 0x160a7d, 0x1713a4, 0x2e30b4, 0x5a5ec5], [0x000000, 0x16073f, 0x2d0e83, 0x451eac, 0x613cbe, 0x8564cc], [0x000000, 0x1d0840, 0x46128a, 0x7129b5, 0x954ac8, 0xb36fd4]],
  [[0x000000, 0x05093e, 0x163f85, 0x2c8ac0, 0x47b7d6, 0x73d5e4], [0x000000, 0x05043d, 0x102681, 0x235ab6, 0x3d7ec8, 0x69a1d7], [0x000000, 0x0b053e, 0x090c7e, 0x1a2bab, 0x3449bb, 0x5f70ca], [0x000000, 0x10063f, 0x1d0c83, 0x311dac, 0x4e38bb, 0x7662ca], [0x000000, 0x16073f, 0x37108b, 0x6129b6, 0x8447c5, 0xa56dd2]],
  [[0x000000, 0x070f3c, 0x1e5c82, 0x3cc7c7, 0x4fdbc2, 0x76e8c7], [0x000000, 0x05083b, 0x174282, 0x318fbd, 0x4cb6d5, 0x76d1e4], [0x000000, 0x06043b, 0x102481, 0x2756b3, 0x3f71c4, 0x6891d3], [0x000000, 0x0c053d, 0x0d0981, 0x1c1caa, 0x3935b6, 0x665fc7], [0x000000, 0x13063f, 0x2e0f8d, 0x5b2cba, 0x7d46c4, 0xa16dd1]],
  [[0x000000, 0x091641, 0x288290, 0x3ac791, 0x48db7e, 0x6fe492], [0x000000, 0x070e3f, 0x20628e, 0x42cbd0, 0x54e1d0, 0x78e9d8], [0x000000, 0x05073d, 0x163d8b, 0x3381c0, 0x499dd1, 0x6eb0db], [0x000000, 0x08053d, 0x0c1486, 0x2436b1, 0x3847bb, 0x5f64c7], [0x000000, 0x0f063e, 0x280e8f, 0x532bb9, 0x7845c3, 0x9f6cd1]],
  [[0x000000, 0x060c3f, 0x1c538a, 0x37b1c9, 0x52e2e2, 0x78e9e2], [0x000000, 0x05043d, 0x123083, 0x276bb7, 0x4190cc, 0x6caeda], [0x000000, 0x0d053e, 0x090b7c, 0x1728a6, 0x3143b7, 0x5e6bc9], [0x000000, 0x15073f, 0x280d82, 0x3d1ba8, 0x5f37ba, 0x8965cd], [0x000000, 0x1d0840, 0x4b138a, 0x7b28b3, 0xa447c6, 0xc472d7]],
  [[0x000000, 0x1d0840, 0x4d1387, 0x8125b3, 0xa443c5, 0xc56ed6], [0x000000, 0x2e0b44, 0x74198f, 0xab29b5, 0xbe42b8, 0xc463b6], [0x000000, 0x3f0d47, 0x8d1d89, 0xa6248b, 0xb23989, 0xc46097], [0x000000, 0x430d3d, 0x841964, 0xad2169, 0xc1396b, 0xd1627e], [0x000000, 0x420c2f, 0x8f1a4d, 0xb61f42, 0xc2353e, 0xd0645f]],
  [[0x000000, 0x440e44, 0x7d1969, 0x9d1d6e, 0xb63877, 0xcc618c], [0x000000, 0x410d37, 0x83195a, 0xaa1e5b, 0xc0365e, 0xce5b71], [0x000000, 0x440d2f, 0x8f1a4d, 0xb41e41, 0xbe303b, 0xcb5452], [0x000000, 0x4b0d27, 0x991a3a, 0xb61d22, 0xc44431, 0xd27054], [0x000000, 0x4f0d1d, 0x9d1922, 0xc44127, 0xd06b39, 0xda9056]],
  [[0x000000, 0x4d0e2b, 0xa21c49, 0xbf2648, 0xc53e4b, 0xd16666], [0x000000, 0x500e25, 0xa31b38, 0xbd2329, 0xc7493b, 0xd67a64], [0x000000, 0x510e1f, 0xa11a27, 0xc43f29, 0xd0693f, 0xdc9263], [0x000000, 0x520d17, 0xa21f1b, 0xcd6331, 0xd98c43, 0xe3ae63], [0x000000, 0x520d0f, 0xa83521, 0xd7893a, 0xe2b248, 0xebce64]],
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
const SIN = new Int32Array(1025), Q = new Int32Array(STEPS), UP = new Int32Array(STEPS);
for (let i = 0; i <= 256; i++) { // a quarter of the sine from its powers, 2^24 to one, and the rest is that quarter turned round
  const x = Math.floor((105414357 * i) / 1024);
  let t = x, v = x;
  for (let n = 2; n < 14; n += 2) t = -div(m24(m24(t, x), x), n * (n + 1)), v += t;
  v = (v + 128) >> 8, SIN[i] = SIN[512 - i] = v, SIN[512 + i] = SIN[1024 - i] = -v;
}
SIN[1024] = SIN[512] = 0;
for (let i = 0; i < STEPS; i++) Q[i] = root((2 * i + 1) * 65536), UP[i] = root(16777216 - Q[i] * Q[i]); // how far out each step of a moon is and how much of it faces up there, 4096 to all of it
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};

function newState() {
  return {
    P: new Uint16Array(W * H), ph: new Uint32Array(GO.length), go: new Uint32Array(2 * N), k: new Int32Array(4), want: new Int32Array(4), acc: 0, tap: 0, px: new Int32Array(N), py: new Int32Array(N), rad: new Int32Array(N), // each moon: where it is and how far it reaches, 65536ths of an LED
    fresh: 1, tint: -1e9, C: new Uint32Array(5 * 256), NZ: new Int32Array(STEPS), NR: new Int32Array(STEPS), FAR: new Int32Array(STEPS), SH: new Int32Array(STEPS), // what the last knob makes of the colours, and one moon from its middle out: how much of it faces up, how much outwards, how far the light goes round it, and how much light it holds there
  };
}
const slow = (s, i) => sin(s.ph[i] >>> 16);
function dye(s) { // only while the last knob turns
  s.tint = s.k[3];
  const at = clip((s.k[3] + ONE) * 4, 0, 8 * ONE - 1), n = at >> 16, t = (at & 65535) >> 8;
  for (let side = 0; side < 5; side++) for (let i = 0, j = 0, a = TINTS[n][side], b = TINTS[n + 1][side]; i < 256; i++) {
    if (i > STOPS[j + 1]) j++;
    s.C[side * 256 + i] = blend(blend(a[j], b[j], t), blend(a[j + 1], b[j + 1], t), div((i - STOPS[j]) * 256, STOPS[j + 1] - STOPS[j]));
  }
}
function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += (s.want[i] - s.k[i]) >> 2;
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  for (let i = 0; i < 2 * N; i++) s.go[i] += 2500000 + ((i * 52711 + 40000) & 65535) * 24; // each moon has a pace of its own, across and down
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
      if (back > 0 && back < 6144) px[i] += div(x * back, l) * 26, py[i] += div(y * back, l) * 26;
    }
    const x = mix(HOME[i][0] * ONE, LONG[i][0] * ONE, k[2]) + (((sin(go[2 * i] >>> 16) * 2 + sin(go[2 * i] >>> 14)) * ROAM[i][0]) >> 9) * f, y = mix(HOME[i][1] * ONE, LONG[i][1] * ONE, k[2]) + (((sin(go[2 * i + 1] >>> 16) * 2 + sin(go[2 * i + 1] >>> 14)) * ROAM[i][1]) >> 1);
    if (s.fresh) px[i] = x, py[i] = y;
    px[i] += (x - px[i]) >> 6, py[i] += (y - py[i]) >> 6;
  }
  for (let i = 1; i < N; i++) for (let j = 0; rad[i] > LEAST && j < i; j++) {
    if (rad[j] <= LEAST) continue;
    const x = (((px[i] - px[j]) >> 8) * e) >> 8, y = (((py[i] - py[j]) >> 8) * f) >> 8, r = ((rad[i] + rad[j]) >> 8) + GAP, d2 = x * x + y * y;
    if (d2 >= r * r) continue;
    const l = Math.max(1, root(d2)), gx = (div(x * (r - l), l) * f * 160) >> 8, gy = (div(y * (r - l), l) * e * 160) >> 8;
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
    for (let i = 0; i < 2 * N; i++) s.go[i] = ((i * 23000 + 9000) << 16) + (Math.floor(Math.random() * 4294967296) >>> 5);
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
  // one lamp for all of them, past the edge of the panel, going slowly round it
  const aim = AIM + mul(slow(s, 0), FAR_ROUND) + mul(slow(s, 1), ROUND), lx = 32 * ONE + sin(aim + 16384) * AWAY, ly = 64 * ONE + sin(aim) * AWAY;
  const at = clip((k[0] + ONE) * 2, 0, 4 * ONE - 1), stop = at >> 16, part = at & 65535;
  const core = mix(HOLES[stop][0], HOLES[stop + 1][0], part), hole = mix(HOLES[stop][1], HOLES[stop + 1][1], part), closed = mix(CLOSED[stop], CLOSED[stop + 1], part), ease = mix(EASE[stop], EASE[stop + 1], part), dusk = mix(DUSK[stop], DUSK[stop + 1], part);
  const phase = mix(PHASE[stop], PHASE[stop + 1], part) + mul(slow(s, 2), mix(WANE[stop], WANE[stop + 1], part));

  // One moon: its middle and how far it reaches, 65536ths of an LED.
  const moon = (X, Y, r) => {
    const rx = ((r >> 8) * f) >> 8, ry = ((r >> 8) * e) >> 8, ex = rx * 256 + 40000, ey = ry * 256 + 40000;
    const x0 = Math.max(0, (X - ex + 65535) >> 16), x1 = Math.min(W - 1, (X + ex) >> 16), y0 = Math.max(0, (Y - ey + 65535) >> 16), y1 = Math.min(H - 1, (Y + ey) >> 16);
    if (x0 > x1 || y0 > y1 || rx < 160) return;
    let show = Math.min(256, (r - LEAST) >> 9);
    if (deep) {
      const tx = (X - 32 * ONE) >> 8, ty = (Y - 72 * ONE) >> 8, back = ring - root((((tx * tx) >> 8) + ((ty * ty) >> 8)) * 256) * 256; // how far the ring is past it
      if (back > 0 && back < 64 * ONE) show = mul(show, Math.max(0, ONE - mul(deep, sin(back >> 7))));
    }
    // which way the lamp is from it, in 64ths of an LED, and how far. One further off is a little dimmer, and a little fuller.
    const vx = (lx - X) >> 10, vy = (ly - Y) >> 10, l = root(vx * vx + vy * vy), over = (l >> 6) - AWAY, light = (clip(256 - over, 160, 256) * show) >> 8;
    const up = clip(phase + over * 8, -4000, 4000), side = root(16777216 - up * up);
    const au = div(div(vx * side, l) * 65536, rx), av = div(div(vy * side, l) * 65536, ry);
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
  for (let i = 0; i < N; i++) if (s.rad[i] > LEAST) moon(s.px[i], s.py[i], s.rad[i]);
  // The colour goes from the upper one to the lower one down the panel.
  const meet = 29 * ONE + slow(s, 3) * 6;
  for (let y = 0, o = 0; y < H; y++) {
    const down = clip((y * ONE - meet) >> 12, 0, 1023), c = (down >> 8) * 256, t = down & 255;
    for (let x = 0; x < W; x++, o++) {
      const p = P[o];
      if (!p) continue;
      const v = blend(C[c + (p & 255)], C[c + 256 + (p & 255)], t), part = (p >> 8) + 1;
      display.setPixel(x, y, ((v >> 16) * part) >> 8, (((v >> 8) & 255) * part) >> 8, ((v & 255) * part) >> 8);
    }
  }
}
