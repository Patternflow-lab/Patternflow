// ===== Patternflow pattern =====
// Title:   Wide Berth
// Family:  line
// Fabric:  furrows
// Idea:    A black river takes the middle of the panel and its lit banks stand aside for it. It winds from one side to the other and is wide in one place and narrow in the next. Each bank is sharp where it meets the dark and soft away from it, and its light comes and goes along the edge as if a lamp went by. Three of the bands are sapphire and clear water; one thin one is gold and crimson.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 714; a dark way between lines that make room for it; the river and its banks, new colours and knobs, 26 December
// Round:   714
// ===============================
// @matrix 64x128
// @knobs Part=-1..1, Banks=0..4, Bend=-1..1, Tint=-1..1
// Knob 1: Part. How wide the river is. At -1 it is a black thread and the banks all but touch; at 0 it is a quarter of the panel; at 1 it takes half of it or more and the banks stand at the edges.
// Knob 2: Banks. How many lit bands there are. At 0 one; at 2, where it opens, four; at 4 seven.
// Knob 3: Bend. How far the river winds. At -1 it runs straight down; at 0 it swings from side to side; at 1 it turns back and forth all the way down.
// Knob 4: Tint. The colours, all of them together and one way round. At -1 fire with a violet band; at 0 sapphire and water with a gold one; at 1 plum and rose gold with an indigo one.
// Buttons: K1 tap makes the river spring wide and push its banks out; they swing back and settle in a few seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const N = 8, GUEST = 3; // how many bands at most, the even ones on the left bank and the odd ones on the right, and which of them has the other colours
const GO = [2300000, 1730000, 1090000, 2890000, 3700000, 2050000]; // how far each slow angle turns in a tick, 2^32 to a turn: three for the way of the river, one for its width and two for the light on its banks
// A band, from unlit to lit, at nine places of the fourth knob, and the one that is not like the others. The panel makes them stronger than they are here.
const INK = [
  [0x000000, 0x5f2b00, 0xad5900, 0xdb9743, 0xedd07c],
  [0x000000, 0x492400, 0x996300, 0xcd9b47, 0xeccc7b],
  [0x000000, 0x002c29, 0x005e51, 0x308b71, 0x72b488],
  [0x000000, 0x00263d, 0x005266, 0x2d818b, 0x51b4a0],
  [0x000000, 0x0f0f6c, 0x1d3aa9, 0x2f7ec3, 0x54b4d2],
  [0x000000, 0x14106d, 0x2832a4, 0x436bc4, 0x79aadb],
  [0x000000, 0x20116a, 0x3e259e, 0x604cc0, 0x9f9ddd],
  [0x000000, 0x2e1367, 0x56229b, 0x7f44bd, 0xc195d8],
  [0x000000, 0x3d166e, 0x6e26a1, 0x9844bd, 0xe5a6be],
];
const ODD = [
  [0x000000, 0x1e0f4f, 0x3a1c7f, 0x572fa1, 0x8458bf],
  [0x000000, 0x3e122b, 0x6f1d38, 0x9f3c50, 0xc97066],
  [0x000000, 0x4c2500, 0x8b5400, 0xc38d43, 0xe8c16d],
  [0x000000, 0x4c2500, 0x93582b, 0xce954b, 0xeac576],
  [0x000000, 0x440012, 0x96382a, 0xd38946, 0xe9c273],
  [0x000000, 0x491217, 0x983f2b, 0xd48d4a, 0xe9c273],
  [0x000000, 0x491800, 0x9b4c2a, 0xd3934b, 0xeac579],
  [0x000000, 0x4b1e00, 0x98552c, 0xd2994d, 0xebc97f],
  [0x000000, 0x4c2500, 0x955f2d, 0xd19f4e, 0xeccc80],
];
const PLACE = [0, 102, 118, 192, 256, 320, 384, 448, 512]; // where on the fourth knob's turn those nine are; amber gives way to sea green quickly, since what lies between them is lime
const PART = [120, 1000, 1750, 2800, 3850]; // half the width of the river, 256ths of an LED, at five places of the first knob
const WIND = [0, 5200, 11500, 11500, 7000], TURN = [0, 1500, 5000, 12000, 22000], VARY = [16, 90, 160, 180, 180]; // how far the long bends and the short ones go, Q14, and how much the width comes and goes, at five places of the third

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const LONG = new Int32Array(1025); // the root of one and a square, Q14
for (let i = 0; i <= 1024; i++) LONG[i] = Math.floor(Math.sqrt(268435456 + i * i * 256));
const hyp = (a, b) => (a > b ? (a * LONG[div(b * 1024, a)]) >> 14 : b ? (b * LONG[div(a * 1024, b)]) >> 14 : 0); // the long side of a right angle
// the 256 steps of a band, unlit to lit, for where the fourth knob is
function dye(S, k, out) {
  let n = 0;
  while (n < 7 && k + 256 >= PLACE[n + 1]) n++;
  const u = div((k + 256 - PLACE[n]) * 256, PLACE[n + 1] - PLACE[n]);
  for (let i = 0; i < 256; i++) {
    const j = i >> 6, f = i & 63;
    let c = 0;
    for (let b = 16; b >= 0; b -= 8) {
      const p = mix((S[n][j] >> b) & 255, (S[n + 1][j] >> b) & 255, u), q = mix((S[n][j + 1] >> b) & 255, (S[n + 1][j + 1] >> b) & 255, u);
      c = c * 256 + p + (((q - p) * f) >> 6);
    }
    out[i] = c;
  }
}

const ints = (n) => new Int32Array(n);
function newState() {
  return {
    acc: 0, first: 1, ph: new Uint32Array(6), k: ints(4), want: ints(4), breath: 0, push: 0, dyed: 999, col: new Uint32Array(256), odd: new Uint32Array(256),
    L: ints(H + 2), R: ints(H + 2), // where the two banks are on each row, from the one above the panel to the one below, 256ths of an LED
  };
}
// what a table of five says at place k, 256ths of a step
const pick = (T, k) => { const i = Math.min(3, k >> 8); return mix(T[i], T[i + 1], k - i * 256); };
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < GO.length; i++) s.ph[i] += GO[i];
  // a tap makes the river spring wide, and it swings back
  s.push -= ((s.breath * 149) >> 16) + ((s.push * 13) >> 9);
  s.breath = clip(s.breath + s.push, -46000, 76800);
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0;
    let r = Math.floor(Math.random() * 4294967296) || 1;
    for (let i = 0; i < GO.length; i++) { r = (r ^ (r << 13)) >>> 0, r = (r ^ (r >>> 17)) >>> 0, r = (r ^ (r << 5)) >>> 0; s.ph[i] = r; }
    s.k.set(s.want);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.push = 3900;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

export function draw(display, params) {
  const s = params.st, { k, L, R, col, odd } = s;
  if (s.dyed !== k[3]) s.dyed = k[3], dye(INK, k[3], col), dye(ODD, k[3], odd);
  const wide = Math.min(4600, (pick(PART, (k[0] + 256) * 2) * (256 + ((s.breath * 3) >> 10))) >> 8), bend = (k[2] + 256) * 2, a = pick(WIND, bend), b = pick(TURN, bend), vary = (pick(VARY, bend) * Math.max(40, 256 - (wide >> 5))) >> 8, count = 256 + ((k[1] * 3) >> 1), reach = 6700 - (Math.max(0, wide - 1750) >> 2) - Math.max(0, count - 1024);
  const broad = 3500 + Math.min(0, k[0] * 2); // a band is no broader where the river is narrow
  // Where the banks are on every row. The river winds by a long bend and two short ones that go by at their own pace, so it is
  // never the same way twice, and however far it swings there is room left for a bank on either side.
  const p0 = s.ph[0] >>> 16, p1 = s.ph[1] >>> 16, p2 = s.ph[2] >>> 16, p3 = s.ph[3] >>> 16, p4 = s.ph[4] >>> 16, p5 = s.ph[5] >>> 16;
  for (let y = -1; y <= H; y++) {
    const w = Math.min(5400, (wide * (256 + ((vary * ((sin(y * 610 + p3) >> 1) + (sin(y * 1130 - p2 + 9000) >> 1))) >> 14))) >> 8);
    const far = clip((((a * sin(y * 350 + p0)) >> 14) * 3 + ((b * sin(y * 790 + p1)) >> 14) * 3 + ((b * sin(y * 1270 - p2)) >> 14)) >> 2, -24576, 24576);
    const way = far - ((((((far * far) >> 14) * far) >> 14) * 2427) >> 14); // eased, so that it slows down where it can go no further
    const mid = 8064 + (((reach - w) * way) >> 14);
    L[y + 1] = mid - w, R[y + 1] = mid + w;
  }

  // A band is sharp on the side of the river and fades away from it, and goes dark before the next one starts. The further ones
  // share the room there is, so they crowd together where the river comes close and fan out where it goes away.
  for (let y = 0; y < H; y++) {
    for (let side = 0; side < 2; side++) {
      const B = side ? R : L, edge = B[y + 1], room = side ? 16128 - edge : edge, slant = Math.min(640, hyp(256, Math.abs(B[y + 2] - B[y]) >> 1));
      const many = clip(count - 256 * side, 0, 256) + clip(count - 512 - 256 * side, 0, 256) + clip(count - 1024 - 256 * side, 0, 256) + clip(count - 1536 - 256 * side, 0, 256);
      if (many <= 0) continue;
      const pitch = Math.min(4300, div((room - 256) * 256, many));
      let from = 0;
      for (let n = side; n < N; n += 2) {
        const here = clip(count - 256 * n, 0, 256);
        if (here <= 0) break;
        const next = from + ((pitch * here) >> 8) + ((sin(y * 480 + p4 + n * 15000) * pitch) >> 17), last = count - 256 * (n + 2) <= 0;
        // the light on it comes and goes along the edge, and where there is more of it it reaches further from the edge
        const mine = n === GUEST, lamp = clip(140 + ((sin(y * 520 + p4 + n * 23000) * 122 + sin(y * 830 - p5 + n * 39000) * 84) >> 14), 0, 256);
        let light = mix(n < 2 ? 92 : 44, 256, (((lamp * lamp) >> 8) * (768 - 2 * lamp)) >> 8);
        // the odd one comes and goes more slowly than the others, and is dark where it runs off the panel
        if (mine) { const v = Math.min(256, 156 + ((sin(y * 380 + p4 + 3400) * 112) >> 14)); light = (((v * v) >> 8) * Math.min(256, Math.min(y, H - 1 - y) * 14)) >> 8; }
        const full = (light * here * (mine ? 225 : 256)) >> 16;
        const long = Math.max(440, Math.min(((mine ? 1700 : broad) * (170 + ((light * 170) >> 8)) * slant) >> 16, (last ? room - 128 : next) - from - 420)), inv = div(4194304, long);
        const at = side ? edge + from : edge - from, C = mine ? odd : col, soft = div(65536, slant);
        const x0 = Math.max(0, (side ? at - 200 : at - long + 255) >> 8), x1 = Math.min(W - 1, (side ? at + long : at + 200) >> 8);
        for (let x = x0; x <= x1; x++) {
          const e = side ? x * 256 - at : at - x * 256, q = 256 - ((Math.max(0, e) * inv) >> 14), lit = (((full * q) >> 8) * q) >> 8, f = clip(((e + 128) * soft) >> 8, 0, 256);
          if (f <= 0 || lit <= 6) continue;
          const p = C[Math.min(255, lit)];
          display.setPixel(x, y, ((p >>> 16) * f) >> 8, (((p >> 8) & 255) * f) >> 8, ((p & 255) * f) >> 8);
        }
        from = Math.max(from + 500, next);
      }
    }
  }
}
