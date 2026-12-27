// ===== Patternflow pattern =====
// Title:   Bottoms Up
// Family:  poussecafe
// Idea:    A layered drink in a glass as tall as the panel. The whole glass goes over with its bottom up and everything in it comes out. It is hardly standing again when the next one comes down in one stream that changes colour as it falls. Each colour goes down through the ones already there until it finds its own floor. Then the glass is swirled and it all winds into a spiral, and over it goes
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 742; the drink is Boussinesq's liquid (1903), worked out as the turning of the water and its stream function, and the colours stay whole by Allen and Cahn's equation (1979) with as much of each held to as was poured. The layers are a pousse-cafe's
// Round:   742
// ===============================
// @matrix 64x128
// @knobs Pour=-1..1, Swirl=0..4, Glass=-1..1, Colour=0..1
// Buttons: K1 tap turns the glass over, and another is poured
//
// Knob 1: how much is poured, from a mouthful to the brim
// Knob 2: how much it is swirled, from not at all, so that the layers lie flat, to all the time
// Knob 3: the glass, from a wide one like a V, to a round one on a stem, to a straight tall one
// Knob 4: the colours, changed one at a time
//
// The drink is worked out on cells two LEDs wide: how fast it turns at each corner,
// fifteen times a second, and where that carries every colour, thirty times. What is
// left of the glass is full of air, which is one more colour, much lighter than the
// rest. Seven are kept in two numbers, eight bits to a colour, so four are moved at
// once, and the last eight bits say which of them there are any of.
//
// Everything is integers, so the device copy next to this file lands on the same LED.

const W = 64, H = 128, NX = 32, NY = 64, MX = NX + 1, MY = NY + 1, CELLS = NX * NY, NODES = MX * MY, TICK = 33333, KINDS = 7, M = 0xff00ff; // a tick is in microseconds, 30 a second; cells, and the corners between them
const WET = 0, SKY = 1, TABLE = 2, GLASS = 3, SHINE = 4, PEEL = 5; // what an LED can be
const SETS = 5, INKS = 10, DRINK = 4, PAINT = [ // the wall, the table, the glass, the peel, and six drinks from the lightest to the heaviest. The panel makes every colour stronger than it is written
  0x2a1862, 0x10092b, 0xfcf5ed, 0xeedb65, 0xf8eebd, 0xe9c75a, 0xde9c5e, 0xcf568f, 0xa4327c, 0x379fbc,
  0xd36789, 0x732950, 0xfdfbf4, 0xcce969, 0xeefcf2, 0x98e4ce, 0x45a8cb, 0x375fb8, 0x502d90, 0x170d39,
  0x3bb2ad, 0x1d4361, 0xfdfbef, 0xeedb65, 0xf9f2c8, 0xe9c75a, 0xde9c5e, 0xce568a, 0x8a2872, 0x311954,
  0xe5b951, 0xbc834f, 0xfefef5, 0xb6d958, 0xfcf8e9, 0xe7adc5, 0xca568e, 0x813c9f, 0x3e2a83, 0x170d3f,
  0x101535, 0x060812, 0xf2f7fc, 0x68dea8, 0xf7fbcf, 0xc7e973, 0x5ec17c, 0x2c9485, 0x206096, 0x211761,
];
const SHARE = [ // how much of a drink each colour is, 256ths, when there are three, four and five
  [0, 86, 0, 85, 0, 85],
  [0, 64, 64, 0, 64, 64],
  [51, 51, 51, 0, 51, 52],
];
const RIM = [24, 18, 18], FLOOR = [80, 92, 112], FOOT = [18, 18, 20], WIDE = [ // three glasses: how high the rim and the floor of each are, how wide its foot, and how far out it goes on the way down
  [31, 29, 26, 22, 18, 14, 10, 6, 1],
  [20, 23, 26, 27, 27, 25, 21, 14, 2],
  [22, 22, 21, 21, 20, 20, 19, 19, 18],
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n), words = (n) => new Uint32Array(n);
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, k: ints(4), want: ints(4), sin: ints(1026),
    a: words(CELLS), b: words(CELLS), a2: words(CELLS), b2: words(CELLS), heavy: ints(CELLS), u: ints(CELLS), v: ints(CELLS), // the air and three colours and the other three, before and after a tick; how heavy a cell is, and 256ths of a cell it goes in a tick
    om: ints(NODES), om2: ints(NODES), psi: ints(NODES), vol: ints(KINDS), aim: ints(KINDS), goal: ints(KINDS), lean: ints(KINDS), q: ints(KINDS), pal: words(INKS), // how fast it turns, 4096ths of a cell a tick, and the stream that makes; how much there is of each, how much has been poured, how much is going to be, and what it is helped by
    lo: ints(NY), hi: ints(NY), nl: ints(MY), nh: ints(MY), half: ints(H + 1), map: new Uint8Array(W * H), shape: 999, room: 0, rim: 0, floor: 0, // the cells and the corners inside the glass, how far out it goes at each row, 16ths of an LED, and what every LED is
    beat: 0, pace: 0, phase: 0, clock: 0, what: 0, rate: 0, broad: 2, hit: 0, rope: ints(16), sent: ints(KINDS), sink: 0, stir: 0, many: 1, hand: 1, top: 40, sway: 0, swing: 0, tip: 0, lift: 0, side: 0, turn: 0, out: ints(16), where: ints(16), brink: 0, order: ints(6), mood: ints(6) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); }; // 65536 to a turn, and 16384 is 1
const roll = (s) => { const h = (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0); return (h ^ (h >>> 15)) >>> 0; };
const four = (a, b, c, d, w0, w1, w2, w3) => (a & M) * w0 + (b & M) * w1 + (c & M) * w2 + (d & M) * w3; // two colours at once out of four cells
const pure = (a, b, c, i) => { a[c] = i < 4 ? (255 << (8 * i)) >>> 0 : 0, b[c] = ((i < 4 ? 0 : 255 << (8 * (i - 4))) | (1 << (24 + i))) >>> 0; };
function weigh(s) { // how heavy each cell is, and how much there is of each colour
  const { a, b, heavy, vol } = s;
  vol.fill(0);
  for (let c = 0; c < CELLS; c++) {
    const p = a[c] & M, q = (a[c] >>> 8) & M, r = b[c] & M, t = (b[c] >>> 8) & 255;
    vol[0] += p & 255, vol[1] += q & 255, vol[2] += p >>> 16, vol[3] += q >>> 16, vol[4] += r & 255, vol[5] += t, vol[6] += r >>> 16;
    heavy[c] = (q & 255) + 2 * (p >>> 16) + 3 * (q >>> 16) + 4 * (r & 255) + 5 * t + 6 * (r >>> 16) - 5 * (p & 255);
  }
}
function blow(s) { // the glass, halfway between two of the three, and what every LED of the picture is
  const { a, b, a2, b2, u, v, om, om2, psi, lo, hi, nl, nh, half, map } = s, k = (s.shape = s.k[2]), i = k < 0 ? 0 : 1, f = k < 0 ? k + 256 : k, by = (t) => (t[i] * (256 - f) + t[i + 1] * f) >> 4;
  const rim = by(RIM), floor = by(FLOOR), foot = by(FOOT), w = WIDE[i].map((n, j) => (n * (256 - f) + WIDE[i + 1][j] * f) >> 4), lx = 31 - (w[0] >> 4), ly = (rim >> 4) + 1;
  s.rim = rim >> 4, s.floor = floor >> 4, s.room = 0;
  for (let y = 0; y <= H; y++) {
    const t = y * 16 + 8 < rim ? -1 : div((y * 16 + 8 - rim) * 2048, floor - rim); // 256ths of an eighth of the way down
    if (t < 0 || t >= 2048) { half[y] = -1; continue; }
    const j = (t + 128) >> 8, e = (t + 128) & 255, g = 256 - e;
    half[y] = (w[Math.max(0, j - 1)] * g * g + w[j] * (65536 + 512 * e - 2 * e * e) + w[Math.min(8, j + 1)] * e * e) >> 17;
  }
  for (let y = 0; y < NY; y++) { // a cell more all round than is seen, so that nothing shows at the edge
    const h = Math.max(half[2 * y], half[2 * y + 1], half[Math.max(0, 2 * y - 1)], half[2 * y + 2]), n = h < 0 ? 0 : Math.min(16, (h + 40) >> 5);
    lo[y] = 16 - n, hi[y] = 15 + n, s.room += 2 * n;
    for (let x = 0, c = y * NX; x < NX; x++, c++) if (x < lo[y] || x > hi[y]) a[c] = b[c] = a2[c] = b2[c] = u[c] = v[c] = 0; else if (!(b[c] >>> 24)) pure(a, b, c, 0);
  }
  for (let y = 0; y <= NY; y++) {
    const on = y && y < NY;
    nl[y] = on ? Math.max(lo[y - 1], lo[y]) + 1 : 1, nh[y] = on ? Math.min(hi[y - 1], hi[y]) : 0;
    for (let x = 0, c = y * MX; x <= NX; x++, c++) if (x < nl[y] || x > nh[y]) om[c] = om2[c] = psi[c] = 0;
  }
  map.fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.abs(2 * x + 1 - W) * 8, h = half[y], ex = Math.abs(2 * (x - lx) + 1), ey = Math.abs(2 * (y - ly) + 1), r = ex * ex + ey * ey;
    let m = SKY;
    if (r < 529) m = r < 361 && (r > 256 || ex < 2 || ey < 2 || Math.abs(ex - ey) < 2) ? GLASS : PEEL; // the slice on the rim
    if (h >= 0) {
      const thick = 30 + (half[y + 1] < 0 ? 0 : Math.abs(half[y + 1] - h) >> 1);
      if (d < h) m = h - d > 48 && h - d < 88 && x < 32 && y > s.rim + 8 && y < s.rim + (((s.floor - s.rim) * 5) >> 3) ? SHINE : WET; else if (d < h + thick) m = GLASS;
    }
    if ((y >= s.floor && y < s.floor + 3 && d < w[8] + 30) || (y >= s.floor && y < 113 && d < 24) || (y > 111 && y < 116 && d < foot - (y < 113 ? 80 : 0))) m = GLASS; // the stem and the foot
    map[y * W + x] = m;
  }
}
function menu(s) { // how much of each there is going to be
  const full = (s.room * (184 + ((s.k[0] * (s.k[0] < 0 ? 106 : 52)) >> 8))) >> 8;
  for (let j = 0; j < KINDS - 1; j++) s.goal[j + 1] = (SHARE[s.many][j] * ((full * s.mood[j]) >> 8)) >> 8;
}
function recipe(s) { // the next one: a little more of this and less of that, and the light ones go in first or they would have nothing to go down through
  const h = roll(s), t = h % 5;
  for (let j = 0; j < KINDS - 1; j++) s.order[j] = j + 1, s.mood[j] = 208 + ((h >>> (4 * j + 4)) & 15) * 6, s.aim[j + 1] = s.sent[j + 1] = 0;
  s.many = div((h >>> 28) * 3, 16);
  if (h & 256) s.order[t] = t + 2, s.order[t + 1] = t + 1;
}
function over(s) { s.phase = 2, s.turn = s.what = 0; }
function spill(s) { // what has gone over the rim, and where: which colour there was most of, and how much came
  const { a, b, out, where } = s, y = s.rim >> 1, n = ints(KINDS);
  for (let i = 15; i; i--) out[i] = out[i - 1], where[i] = where[i - 1];
  const was = out[1] & 1023;
  out[0] = was > 9 ? out[1] - was + (was >> 1) : 0; // the last of it runs out thin
  if (!s.sink) return;
  for (let x = s.lo[y], c = y * NX + x; x <= s.hi[y]; x++, c++) for (let j = 1; j < KINDS; j++) n[j] += ((j < 4 ? a[c] >>> (8 * j) : b[c] >>> (8 * (j - 4))) & 255) >> 4;
  let m = 1, t = 0;
  for (let j = 1; j < KINDS; j++) { t += n[j]; if (n[j] > n[m]) m = j; }
  const old = out[1] >> 10;
  if (old && (old !== out[4] >> 10 || n[old] * 2 > n[m])) m = old; // a colour goes on for a while, and for as long as there is a fair bit of it, or it would come down in stripes
  if (t > 24) out[0] = m * 1024 + ((Math.min(130, t >> 1) + was) >> 1), where[0] = 8192 + s.side + ((36 * sine(s, s.tip)) >> 6), s.brink = (16384 - s.lift - ((36 * sine(s, s.tip + 16384)) >> 6)) >> 8;
}
function pour(s) { // one colour behind another in one stream, and all of it in about a second however much there is
  const { aim, goal, vol, a, lo, hi, rope, sent, order } = s, on = s.phase === 0 || s.turn > 47;
  let sum = 0, all = 0;
  for (let j = 1; j < KINDS; j++) sum += aim[j], all += goal[j];
  for (s.top = (s.floor >> 1) - 1; s.top > s.rim >> 1 && sum > 0; s.top--) sum -= hi[s.top] - lo[s.top] + 1; // how high it stands, which is where the next lands
  for (let i = 15; i; i--) rope[i] = rope[i - 1];
  s.rate = div(all, 28) + 1, s.broad = Math.min(4, 1 + ((s.rate + 3) >> 3)), s.hit = 0;
  if (!on || (s.what && sent[s.what] >= goal[s.what])) s.what = 0;
  for (let j = 0; j < KINDS - 1 && on && !s.what; j++) if (goal[order[j]] - sent[order[j]] > 12) s.what = order[j];
  if ((rope[0] = s.what)) sent[s.what] += s.rate;
  if (s.phase) return;
  const deep = div(s.top * 2, 14), w = rope[deep];
  let left = 0;
  for (let j = 1; j < KINDS; j++) {
    let falling = 0;
    for (let i = 0; i < deep; i++) if (rope[i] === j) falling += s.rate, left = 1;
    aim[j] = Math.max(aim[j], Math.min(goal[j], sent[j] - falling)); // what has got as far as the drink is in it
  }
  if ((s.hit = w) && vol[w] < aim[w] * 255) for (let y = Math.max(s.rim >> 1, s.top - 1); y <= s.top + 2; y++) for (let x = 16 - s.broad; x < 16 + s.broad; x++) if (x >= lo[y] && x <= hi[y]) pure(a, s.b, y * NX + x, w);
  if (!left && !w) s.phase = 1, s.clock = 0;
}
function bar(s) { // what the barman does next
  const { aim, goal, vol, sent } = s;
  s.clock++, s.pace = (s.pace + 1) & 65535, s.sink = 0;
  if (s.tapped && s.phase < 2) over(s);
  s.tapped = 0;
  for (let j = 1; j < KINDS; j++) if (aim[j] > goal[j]) aim[j] = Math.max(goal[j], aim[j] - 3);
  if (s.phase === 1) { // it is left to settle, and stirred once
    for (let j = 1; j < KINDS; j++) { sent[j] = aim[j]; if (goal[j] - aim[j] > 24) s.phase = 0; }
    if (s.clock > 165) over(s);
  }
  if (s.phase === 2) { // and over it goes: half way round, held there while it comes out, and the rest of the way
    const n = ++s.turn, ease = (t, m) => { const e = div(t * 256, m); return (e * e * (768 - 2 * e)) >> 8; }; // 65536 when it is done
    s.tip = s.hand * (n < 22 ? (ease(n, 22) * 11) >> 5 : n < 38 ? 22528 + (n - 22) * 640 : 32768 + (ease(n - 38, 14) >> 1)), s.lift = n < 38 ? ease(Math.min(n, 18), 18) >> 4 : 4096 - (ease(n - 38, 14) >> 4), s.side = (-9 * sine(s, s.tip)) >> 6;
    s.sink = -Math.max(0, ((-sine(s, s.tip + 16384) - 6000) * 5) >> 6);
    if (n < 47) for (let j = 1; j < KINDS; j++) aim[j] = div(vol[j], 255);
    if (n === 47) recipe(s); // the next one is on its way before it stands
    if (n > 51) s.phase = s.turn = s.tip = s.lift = s.side = 0, s.hand = -s.hand;
  }
  s.stir = s.phase === 2 || (s.phase && s.clock > 116) ? 0 : Math.max(((s.k[1] - 512) * 3) >> 2, s.phase && s.clock > 44 && s.clock < 73 ? Math.min(512, s.k[1]) : 0) >> 1; // it is swirled once, and with the knob all the way up it only stops to be drunk
  pour(s);
  aim[0] = s.room;
  for (let j = 1; j < KINDS; j++) aim[0] -= aim[j];
}
function spin(s) { // how fast it turns, carried along with it and pushed by what is heavier
  const { heavy, u, v, om, om2, nl, nh } = s, most = 2600, lean = s.tip + ((sine(s, s.sway) * s.swing) >> 12), gx = (sine(s, lean) * 900) >> 14, gy = (sine(s, lean + 16384) * 900) >> 14; // and it never turns so fast that it flickers
  for (let y = 1; y < NY; y++) for (let x = nl[y]; x <= nh[y]; x++) {
    const c = y * NX + x, px = clip(x * 512 - u[c] - u[c - 1] - u[c - NX] - u[c - NX - 1], 0, NX * 512 - 1), py = clip(y * 512 - v[c] - v[c - 1] - v[c - NX] - v[c - NX - 1], 0, NY * 512 - 1);
    const i = (py >> 9) * MX + (px >> 9), fx = (px & 511) >> 1, fy = (py & 511) >> 1, p = heavy[c] - heavy[c - NX - 1], r = heavy[c - NX] - heavy[c - 1];
    const w = (((om[i] * (256 - fx) + om[i + 1] * fx) >> 8) * (256 - fy) + ((om[i + MX] * (256 - fx) + om[i + MX + 1] * fx) >> 8) * fy) >> 8;
    om2[y * MX + x] = clip(((w * 246) >> 8) + ((gy * (p + r) - gx * (p - r)) >> 10), -most, most);
  }
  if (s.stir) { // it is swirled at one speed, however fast the drink is going
    const m = (s.rim + s.floor) >> 2;
    for (let y = m - 12; y <= m + 12; y++) for (let x = nl[y]; x <= nh[y]; x++) {
      const d = 169 - (x - 16) * (x - 16) - (y - m) * (y - m), i = y * MX + x, e = s.hand * ((div(d * most, 200) * s.stir) >> 8) - om2[i];
      if (d > 0 && e * s.hand > 0) om2[i] += e >> 1;
    }
  }
  if (s.hit) for (let y = Math.max(1, s.top - 1); y < Math.min(NY, s.top + 9); y++) if (nl[y] < 15 - s.broad) { const l = y * MX + 15 - s.broad, r = y * MX + 16 + s.broad; om2[l] = om2[l + 1] = -1800, om2[r] = om2[r + 1] = 1800; } // what is poured goes in with a push
  for (let y = 1; y < NY; y++) for (let x = nl[y], i = y * MX + x; x <= nh[y]; x++, i++) om[i] = om2[i] + (((om2[i - 1] + om2[i + 1] + om2[i - MX] + om2[i + MX] - 4 * om2[i]) * 10) >> 8);
}
function flow(s) { // and where that takes it
  const { u, v, om, psi, lo, hi, nl, nh } = s;
  for (let n = 0; n < 8; n++) for (let y = 1; y < NY; y++) for (let x = nl[y] + ((y + n + nl[y]) & 1), i = y * MX + x; x <= nh[y]; x += 2, i += 2) psi[i] += ((psi[i - 1] + psi[i + 1] + psi[i - MX] + psi[i + MX] + om[i] - 4 * psi[i]) * 7 + 8) >> 4; // every other corner, then the ones between, from where it was the last time
  for (let y = 0; y < NY; y++) for (let x = lo[y], c = y * NX + x, i = y * MX + x; x <= hi[y]; x++, c++, i++) {
    const p = psi[i + MX + 1] - psi[i], r = psi[i + MX] - psi[i + 1];
    u[c] = clip((p + r) >> 5, -1024, 1024), v[c] = clip((r - p) >> 5, -1024, 1024);
  }
}
function carry(s) { // each cell looks back to where what is in it was a tick ago, and what there was most of there gains a little
  const { a, b, a2, b2, u, v, vol, aim, lean, q, sink } = s, near = (i) => (b[i] | b[i + 1] | b[i + NX] | b[i + NX + 1]) >>> 24;
  for (let i = 0; i < KINDS; i++) lean[i] = aim[i] ? 256 + clip(div((aim[i] * 255 - vol[i]) * 128, aim[i] * 255 + 4096), -40, 60) : 200;
  for (let y = 0; y < NY; y++) for (let x = s.lo[y], c = y * NX + x; x <= s.hi[y]; x++, c++) {
    const mu = u[c], mv = v[c] + sink;
    let px = clip(x * 256 - mu, 0, NX * 256 - 257), py = clip(y * 256 - mv, 0, NY * 256 - 257), i = (py >> 8) * NX + (px >> 8), all = near(i);
    if (!(all & (all - 1))) { pure(a2, b2, c, all ? 31 - Math.clz32(all) : 0); continue; } // the middle of a layer is all one colour, and past the rim it is air
    if (Math.abs(mu) + Math.abs(mv) > 128) { // how fast it was going half way
      px = clip(x * 512 - mu, 0, NX * 512 - 513), py = clip(y * 512 - mv, 0, NY * 512 - 513), i = (py >> 9) * NX + (px >> 9);
      const fx = px & 511, fy = py & 511;
      px = clip(x * 256 - ((((u[i] * (512 - fx) + u[i + 1] * fx) >> 9) * (512 - fy) + ((u[i + NX] * (512 - fx) + u[i + NX + 1] * fx) >> 9) * fy) >> 9), 0, NX * 256 - 257);
      py = clip(y * 256 - sink - ((((v[i] * (512 - fx) + v[i + 1] * fx) >> 9) * (512 - fy) + ((v[i + NX] * (512 - fx) + v[i + NX + 1] * fx) >> 9) * fy) >> 9), 0, NY * 256 - 257);
      i = (py >> 8) * NX + (px >> 8), all = near(i);
    }
    const A = a[i], A1 = a[i + 1], A2 = a[i + NX], A3 = a[i + NX + 1], B = b[i], B1 = b[i + 1], B2 = b[i + NX], B3 = b[i + NX + 1];
    const fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2;
    const nx = (px + 128) >> 8, ny = (py + 128) >> 8, m = ny * NX + nx, l = nx ? m - 1 : m, r = nx < NX - 1 ? m + 1 : m, t = ny ? m - NX : m, d = ny < NY - 1 ? m + NX : m; // and a little of what is round about, which is what keeps an edge smooth
    const e = ((((four(A, A1, A2, A3, w0, w1, w2, w3) + 0x800080) >>> 8) & M) * 48 + four(a[l], a[r], a[t], a[d], 4, 4, 4, 4) + 0x200020) >>> 6;
    const o = ((((four(A >>> 8, A1 >>> 8, A2 >>> 8, A3 >>> 8, w0, w1, w2, w3) + 0x800080) >>> 8) & M) * 48 + four(a[l] >>> 8, a[r] >>> 8, a[t] >>> 8, a[d] >>> 8, 4, 4, 4, 4) + 0x200020) >>> 6;
    const g = ((((four(B, B1, B2, B3, w0, w1, w2, w3) + 0x800080) >>> 8) & M) * 48 + four(b[l], b[r], b[t], b[d], 4, 4, 4, 4) + 0x200020) >>> 6;
    const h = ((((four(B >>> 8, B1 >>> 8, B2 >>> 8, B3 >>> 8, w0, w1, w2, w3) + 0x800080) >>> 8) & M) * 48 + four(b[l] >>> 8, b[r] >>> 8, b[t] >>> 8, b[d] >>> 8, 4, 4, 4, 4) + 0x200020) >>> 6;
    q[0] = e & 255, q[1] = o & 255, q[2] = (e >>> 16) & 255, q[3] = (o >>> 16) & 255, q[4] = g & 255, q[5] = h & 255, q[6] = (g >>> 16) & 255;
    let sum = 0, na = 0, nb = 0;
    for (let j = 0; j < KINDS; j++) if (q[j] < 40 || !((all >> j) & 1)) q[j] = 0; else sum += q[j] = (((q[j] * (156 + ((q[j] * 100) >> 8))) >> 4) * lean[j]) >> 8;
    if (!sum) { pure(a2, b2, c, 0); continue; }
    const inv = div(255 << 14, sum);
    for (let j = 0; j < 4; j++) na |= Math.min(255, (q[j] * inv + 8192) >> 14) << (8 * j), nb |= q[j] ? 1 << (24 + j) : 0;
    for (let j = 4; j < KINDS; j++) nb |= (Math.min(255, (q[j] * inv + 8192) >> 14) << (8 * (j - 4))) | (q[j] ? 1 << (24 + j) : 0);
    a2[c] = na >>> 0, b2[c] = nb >>> 0;
  }
  s.a = a2, s.a2 = a, s.b = b2, s.b2 = b;
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  if (k[2] !== s.shape) blow(s), weigh(s);
  menu(s), bar(s), spill(s), weigh(s);
  if ((s.beat ^= 1)) spin(s); else flow(s); // the one and then the other
  carry(s), weigh(s);
  s.swing += s.swing < (s.stir * 5) >> 1 ? 64 : s.swing > 64 ? -24 : 0, s.sway = (s.sway + 900 + s.swing * 2) & 65535;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { // it is on when the last one is already going over
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) >>> 0, s.k.set(s.want), blow(s), recipe(s), menu(s);
    for (let y = NY - 1, j = KINDS - 1, left = s.goal[j]; y >= 0 && j; y--) for (let x = s.lo[y]; x <= s.hi[y]; x++) { while (j && left <= 0) left = s.goal[--j]; if (j) pure(s.a, s.b, y * NX + x, j), left--; }
    weigh(s), over(s), s.turn = 8;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & M) * g + (b & M) * f) >>> 8) & M) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
export function draw(display, params) {
  const s = params.st, { a, b, k, q, pal, map, out } = s, t = k[3] * (SETS - 1), set = Math.min(SETS - 2, t >> 8), f = t - set * 256 - 72;
  for (let i = 0; i < INKS; i++) pal[i] = mix(PAINT[set * INKS + i], PAINT[(set + 1) * INKS + i], clip((f - i * 15) * 20, 0, 256)); // one after another, or halfway would be mud
  const air = mix(pal[SKY - 1], 0xffffff, 40), drink = (i) => (i ? pal[DRINK + i - 1] : air), dark = mix(pal[TABLE - 1], 0, 100);
  const lean = s.tip + ((sine(s, s.sway) * s.swing) >> 12), big = 256 + (s.lift >> 6) + (s.lift >> 8), sn = (sine(s, lean) * big) >> 14, cs = (sine(s, lean + 16384) * big) >> 14, ox = 8192 + s.side, oy = 16384 - s.lift; // the picture of the glass is turned about the middle of it
  const land = s.phase === 2 ? H : s.top * 2 + 1, shade = 20 - (s.lift >> 9);
  for (let y = 0; y < H; y++) {
    const r = y - s.brink, fell = Math.max(0, r) * 44, e = fell & 255, i = fell >> 8, on = r > -5 && i < 15 && out[i]; // what is on its way down from the rim, how wide it is here and where the middle of it is
    const wide = on ? ((((out[i] & 1023) * (256 - e) + (out[i + 1] & 1023) * e) * (210 - i * 14)) >> 11) + Math.min(0, r) * 400 : 0, mid = on ? (out[i + 1] ? (s.where[i] * (256 - e) + s.where[i + 1] * e) >> 8 : s.where[i]) - (sine(s, y * 1900 - s.turn * 11055) >> 5) : 0;
    const deep = div(y, 14), more = y - deep * 14, string = y <= land && s.rope[deep] ? 500 + s.rate * 42 + (sine(s, y * 1300 - s.pace * 6000) >> 6) - y * 3 - (s.rope[deep + 1] ? 0 : Math.max(0, more - 6) * 130) - (deep && !s.rope[deep - 1] ? Math.max(0, 7 - more) * 130 : 0) : 0;
    for (let x = 0; x < W; x++) {
      let back = y >= 104 ? pal[TABLE - 1] : pal[SKY - 1];
      if (y > 112 && y < 118 && Math.abs(2 * x + 1 - W) < 2 * shade - Math.abs(2 * y - 230) * 2) back = dark;
      const g = on ? clip(wide - Math.abs(x * 256 + 128 - mid), 0, 256) : 0;
      if (g) back = mix(back, drink((out[clip((fell + (sine(s, x * 1500 + s.turn * 900) >> 8)) >> 8, 0, 14)] || out[i]) >> 10), g);
      const dx = x * 256 + 128 - ox, dy = y * 256 + 128 - oy, gx = 8192 + ((dx * cs + dy * sn) >> 8), gy = 16384 + ((dy * cs - dx * sn) >> 8);
      const mx = (gx - 128) >> 8, my = (gy - 128) >> 8;
      let c = back;
      if (mx >= 0 && my >= 0 && mx < W - 1 && my < H - 1) {
        const m = my * W + mx, m0 = map[m], m1 = map[m + 1], m2 = map[m + W], m3 = map[m + W + 1];
        let wet = 0;
        if (m0 === WET || m1 === WET || m2 === WET || m3 === WET || m0 === SHINE || m1 === SHINE || m2 === SHINE || m3 === SHINE) {
          const hx = (gx >> 1) - 128, hy = (gy >> 1) - 128, i = (hy >> 8) * NX + (hx >> 8), fx = hx & 255, fy = hy & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2;
          const e = four(a[i], a[i + 1], a[i + NX], a[i + NX + 1], w0, w1, w2, w3), o = four(a[i] >>> 8, a[i + 1] >>> 8, a[i + NX] >>> 8, a[i + NX + 1] >>> 8, w0, w1, w2, w3);
          const g = four(b[i], b[i + 1], b[i + NX], b[i + NX + 1], w0, w1, w2, w3), h = four(b[i] >>> 8, b[i + 1] >>> 8, b[i + NX] >>> 8, b[i + NX + 1] >>> 8, w0, w1, w2, w3);
          q[0] = e & 65535, q[1] = o & 65535, q[2] = e >>> 16, q[3] = o >>> 16, q[4] = g & 65535, q[5] = h & 65535, q[6] = g >>> 16;
          let n = 0, p = 0, one = 0, two = 0; // what there is most of, and what comes next
          for (let j = 0; j < KINDS; j++) if (q[j] > n) p = n, two = one, n = q[j], one = j; else if (q[j] > p) p = q[j], two = j;
          wet = mix(drink(one), drink(p ? two : one), Math.max(0, 128 - (((n - p) * 3) >> 8)));
        }
        const ink = (m) => (m === SKY ? back : m === WET ? wet : m === SHINE ? mix(wet, 0xffffff, 70) : m === PEEL ? pal[3] : pal[2]);
        if (m0 === m1 && m0 === m2 && m0 === m3) c = ink(m0);
        else {
          const fx = (gx - 128) & 255, fy = (gy - 128) & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2, c0 = ink(m0), c1 = ink(m1), c2 = ink(m2), c3 = ink(m3);
          c = ((four(c0, c1, c2, c3, w0, w1, w2, w3) >>> 8) & M) | (four(c0 >>> 8, c1 >>> 8, c2 >>> 8, c3 >>> 8, w0, w1, w2, w3) & 0xff00);
        }
      }
      if (string) { // and what is being poured
        const f = clip(string - Math.abs(x * 256 + 128 - 8192 - (sine(s, y * 500 - s.pace * 2500) >> 6)), 0, 256), d = Math.abs(2 * x + 1 - W);
        if (f) c = mix(c, drink(s.rope[div(y + ((d * d) >> 4), 14)] || s.rope[div(y, 14)]), f);
      }
      display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255);
    }
  }
}
