// ===== Patternflow pattern =====
// Title:   Bottoms Up
// Family:  poussecafe
// Idea:    A glass of coloured liquids that will not mix, poured in flat layers from the lightest to the heaviest. The glass is turned over, the bottom is on top, and all of it comes down at once, rolling up into one great curl. Then every colour finds its own way back to its place, the other way up, and it is a flag again until the next turn
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 742; the liquid is Boussinesq's (1903), worked out as the turning of the water and its stream function, and the colours stay whole by Allen and Cahn's equation (1979) with every layer's share of the glass held to what was poured
// Round:   742
// ===============================
// @matrix 64x128
// @knobs Tip=-1..1, Layers=0..4, Syrup=-1..1, Colour=0..1
// Buttons: K1 tap stirs it, and the layers wind up into a spiral
//
// Knob 1: which way the glass is tipped, so the layers stand on end to the left, lie flat, or stand on end to the right
// Knob 2: how many layers were poured, two to seven, a new one swelling up out of the seam where it belongs
// Knob 3: how thick it is, from water that comes down in many fingers, to one roll, to honey that hardly gets round
// Knob 4: the colours, changed a layer at a time from the lightest down
//
// The water is worked out on cells two LEDs wide, thirty times a second: how fast
// it turns at each corner, which way that carries it, and how much of each colour is
// in a cell once it has been carried. Seven colours are kept in two numbers, eight
// bits to a colour, so four are moved at once. An LED takes the colour there is most of.
//
// Everything is integers, so the device copy next to this file lands on the same LED.

const W = 64, H = 128, NX = 32, NY = 64, MX = NX + 1, MY = NY + 1, CELLS = NX * NY, NODES = MX * MY, TICK = 33333, KINDS = 7, M = 0xff00ff; // a tick is in microseconds, 30 a second; cells, and the corners between them
const SETS = 5, PAINT = [ // from the lightest to the heaviest. The panel makes every colour stronger than it is written
  0xfdfbef, 0xc7ece0, 0xe7bb6d, 0xd46e81, 0x8057bf, 0x364a99, 0x1e2359,
  0xfcf4f6, 0xecbbd4, 0xda7faf, 0xcd5e4e, 0x8b3057, 0x2d6181, 0x14244e,
  0xfcf6e9, 0xf0dd81, 0xe1a661, 0xce5e53, 0x9a377c, 0x6032bc, 0x17104f,
  0xf5fafd, 0xb3ddee, 0x75b0dc, 0xd9876a, 0xbc5072, 0x573fa5, 0x18184d,
  0xfafde5, 0xc7e262, 0x64c177, 0x30a188, 0x2368ad, 0x452b89, 0x1c0c37,
];
const SHARE = [ // how much of the glass each has, 256ths, when there are two, three, five, six and seven
  [0, 128, 0, 0, 0, 128, 0],
  [0, 85, 0, 86, 0, 85, 0],
  [51, 51, 0, 52, 0, 51, 51],
  [43, 43, 42, 43, 0, 43, 42],
  [37, 36, 37, 36, 37, 36, 37],
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n), words = (n) => new Uint32Array(n);
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, k: ints(4), want: ints(4), sin: ints(1026),
    a: words(CELLS), b: words(CELLS), a2: words(CELLS), b2: words(CELLS), heavy: ints(CELLS), u: ints(CELLS), v: ints(CELLS), // the first four colours and the other three, before and after a tick; how heavy a cell is, and 256ths of a cell it goes in a tick
    om: ints(NODES), om2: ints(NODES), psi: ints(NODES), vol: ints(KINDS), aim: ints(KINDS), lean: ints(KINDS), q: ints(KINDS), pal: words(KINDS), // how fast it turns, 4096ths of a cell a tick, and the stream that makes; how much there is of each colour, how much there should be, and what it is helped by
    base: 0, turn: 0, span: 24, way: 1, calm: 100, since: 0, rest: 0, stir: 0, hand: 1, beat: 0, go: 0 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); }; // 65536 to a turn, and 16384 is 1
const roll = (s) => { const h = (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0); return (h ^ (h >>> 15)) >>> 0; };
const four = (a, b, c, d, w0, w1, w2, w3) => (a & M) * w0 + (b & M) * w1 + (c & M) * w2 + (d & M) * w3; // two colours at once out of four cells
function shares(s) {
  const c = s.k[1], i = Math.min(3, c >> 8), f = c - i * 256;
  for (let j = 0; j < KINDS; j++) s.aim[j] = (SHARE[i][j] * (256 - f) + SHARE[i + 1][j] * f) >> 5; // cells, of 2048
}
function weigh(s) { // how heavy each cell is now, and how much there is of each colour
  const { a, b, heavy, vol } = s;
  vol.fill(0);
  for (let y = 0, c = 0; y < NY; y++) {
    let e = 0, o = 0, g = 0, h = 0;
    for (let x = 0; x < NX; x++, c++) {
      const p = a[c] & M, q = (a[c] >>> 8) & M, r = b[c] & M, t = (b[c] >>> 8) & 255;
      e += p, o += q, g += r, h += t;
      heavy[c] = (q & 255) + 2 * (p >>> 16) + 3 * (q >>> 16) + 4 * (r & 255) + 5 * t + 6 * (r >>> 16);
    }
    vol[0] += e & 65535, vol[1] += o & 65535, vol[2] += e >>> 16, vol[3] += o >>> 16, vol[4] += g & 65535, vol[5] += h, vol[6] += g >>> 16;
  }
}
function pour(s) { // one on top of the other
  for (let c = 0, i = 0, left = s.aim[0]; c < CELLS; c++, left--) {
    while (left <= 0 && i < KINDS - 1) left += s.aim[++i];
    s.a[c] = i < 4 ? (255 << (8 * i)) >>> 0 : 0, s.b[c] = ((i < 4 ? 0 : 255 << (8 * (i - 4))) | (1 << (24 + i))) >>> 0; // and the last eight bits say which colours are in it
  }
}
function over(s, push) { // the glass is turned over
  const h = roll(s), thin = Math.max(0, -s.k[2]), slow = (h >>> 3) & 15, wave = (1200 * thin) >> 8;
  s.turn = 1, s.span = 12 + slow - ((slow * thin) >> 8) - (thin >> 6), s.way = h & 1 ? 1 : -1, s.since = s.calm = 0;
  for (let i = 0; i < 24; i++) { const g = roll(s); s.om[(2 + (g % (MY - 4))) * MX + 2 + ((g >>> 8) % (MX - 4))] += ((g >>> 16) & 1023) - 512; } // never quite still, or it would not know where to begin
  for (let y = 1; y < NY; y++) for (let x = 1; x < NX; x++) s.om[y * MX + x] += s.way * push + ((sine(s, ((h >>> 8) & 65535) + x * (3072 + ((h >>> 24) & 3) * 512)) * wave) >> 14); // and thin water begins in many places
}
function spin(s) { // how fast the water turns, carried along with it and pushed by what is heavier
  const { k, heavy, u, v, om, om2 } = s, syrup = Math.max(0, k[2]), thin = Math.max(0, -k[2]);
  let down = s.base + 16384 + k[0] * 52; // 73 degrees either way
  if (s.turn) {
    const t = div(s.turn * 16384, s.span);
    down += s.way * 2 * ((((t * t) >> 14) * (49152 - 2 * t)) >> 14);
    if ((s.turn += 2) > s.span) s.turn = 0, s.base ^= 32768;
  }
  const pull = 840 - ((syrup * 300) >> 8) + ((thin * 200) >> 8), drag = 248 - ((syrup * 36) >> 8), visc = 10 + ((syrup * 50) >> 8) - ((thin * 8) >> 8), most = 2600 - thin * 2 - Math.max(0, k[1] - 512); // and it never turns so fast that it flickers
  const gx = (sine(s, down + 16384) * pull) >> 14, gy = (sine(s, down) * pull) >> 14;
  for (let y = 1; y < NY; y++) for (let x = 1; x < NX; x++) {
    const c = y * NX + x, px = clip(x * 512 - u[c] - u[c - 1] - u[c - NX] - u[c - NX - 1], 0, NX * 512 - 1), py = clip(y * 512 - v[c] - v[c - 1] - v[c - NX] - v[c - NX - 1], 0, NY * 512 - 1);
    const i = (py >> 9) * MX + (px >> 9), fx = (px & 511) >> 1, fy = (py & 511) >> 1, p = heavy[c] - heavy[c - NX - 1], r = heavy[c - NX] - heavy[c - 1];
    const w = (((om[i] * (256 - fx) + om[i + 1] * fx) >> 8) * (256 - fy) + ((om[i + MX] * (256 - fx) + om[i + MX + 1] * fx) >> 8) * fy) >> 8;
    om2[y * MX + x] = clip(((w * drag) >> 8) + ((gy * (p + r) - gx * (p - r)) >> 10), -most, most);
  }
  if (s.stir) { // the spoon goes round at one speed, however fast the water is going
    s.stir--;
    for (let y = 20; y <= 44; y++) for (let x = 4; x <= 28; x++) {
      const d = 169 - (x - 16) * (x - 16) - (y - 32) * (y - 32), i = y * MX + x, e = s.hand * div(d * most, 180) - om2[i];
      if (d > 0 && e * s.hand > 0) om2[i] += e >> 1;
    }
  }
  for (let y = 1; y < NY; y++) for (let x = 1, i = y * MX + 1; x < NX; x++, i++) om[i] = om2[i] + (((om2[i - 1] + om2[i + 1] + om2[i - MX] + om2[i + MX] - 4 * om2[i]) * visc) >> 8);
}
function flow(s) { // and where that takes it
  const { u, v, om, psi } = s;
  for (let n = 0; n < 8; n++) for (let y = 1; y < NY; y++) for (let x = 1 + ((y + n) & 1), i = y * MX + x; x < NX; x += 2, i += 2) psi[i] += ((psi[i - 1] + psi[i + 1] + psi[i - MX] + psi[i + MX] + om[i] - 4 * psi[i]) * 7 + 8) >> 4; // every other corner, then the ones between, from where it was a tick ago
  let go = 0;
  for (let y = 0, c = 0; y < NY; y++) for (let x = 0, i = y * MX; x < NX; x++, c++, i++) {
    const p = psi[i + MX + 1] - psi[i], r = psi[i + MX] - psi[i + 1];
    u[c] = clip((p + r) >> 5, -1024, 1024), v[c] = clip((r - p) >> 5, -1024, 1024), go += Math.abs(u[c]) + Math.abs(v[c]);
  }
  s.go = go;
}
function carry(s) { // each cell looks back to where its water was a tick ago, and what there was most of there gains a little
  const { k, a, b, a2, b2, u, v, vol, aim, lean, q } = s, soft = 4 + (k[2] < 0 ? k[2] >> 8 : (k[2] * 3) >> 8), firm = 64 - soft * 4;
  let fresh = -1;
  for (let i = 0; i < KINDS; i++) {
    lean[i] = aim[i] ? 256 + clip(div((aim[i] * 255 - vol[i]) * 128, aim[i] * 255 + 4096), -40, 60) : 200;
    if (aim[i] > 8 && vol[i] < 4096) fresh = i; // a layer that has only just been asked for
  }
  for (let y = 0, c = 0; y < NY; y++) for (let x = 0; x < NX; x++, c++) {
    let px = clip(x * 256 - u[c], 0, NX * 256 - 257), py = clip(y * 256 - v[c], 0, NY * 256 - 257), i = (py >> 8) * NX + (px >> 8);
    let all = (b[i] | b[i + 1] | b[i + NX] | b[i + NX + 1]) >>> 24;
    if (fresh < 0 && !(all & (all - 1))) { a2[c] = a[i], b2[c] = b[i]; continue; } // the middle of a layer is all one colour
    if (Math.abs(u[c]) + Math.abs(v[c]) > 128) { // how fast it was going half way
      px = clip(x * 512 - u[c], 0, NX * 512 - 513), py = clip(y * 512 - v[c], 0, NY * 512 - 513), i = (py >> 9) * NX + (px >> 9);
      const fx = px & 511, fy = py & 511;
      px = clip(x * 256 - ((((u[i] * (512 - fx) + u[i + 1] * fx) >> 9) * (512 - fy) + ((u[i + NX] * (512 - fx) + u[i + NX + 1] * fx) >> 9) * fy) >> 9), 0, NX * 256 - 257);
      py = clip(y * 256 - ((((v[i] * (512 - fx) + v[i + 1] * fx) >> 9) * (512 - fy) + ((v[i + NX] * (512 - fx) + v[i + NX + 1] * fx) >> 9) * fy) >> 9), 0, NY * 256 - 257);
      i = (py >> 8) * NX + (px >> 8), all = (b[i] | b[i + 1] | b[i + NX] | b[i + NX + 1]) >>> 24;
    }
    const A = a[i], A1 = a[i + 1], A2 = a[i + NX], A3 = a[i + NX + 1], B = b[i], B1 = b[i + 1], B2 = b[i + NX], B3 = b[i + NX + 1];
    const fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2;
    const nx = (px + 128) >> 8, ny = (py + 128) >> 8, m = ny * NX + nx, l = nx ? m - 1 : m, r = nx < NX - 1 ? m + 1 : m, t = ny ? m - NX : m, d = ny < NY - 1 ? m + NX : m; // and a little of what is round about, which is what keeps an edge smooth
    const e = ((((four(A, A1, A2, A3, w0, w1, w2, w3) + 0x800080) >>> 8) & M) * firm + four(a[l], a[r], a[t], a[d], soft, soft, soft, soft) + 0x200020) >>> 6;
    const o = ((((four(A >>> 8, A1 >>> 8, A2 >>> 8, A3 >>> 8, w0, w1, w2, w3) + 0x800080) >>> 8) & M) * firm + four(a[l] >>> 8, a[r] >>> 8, a[t] >>> 8, a[d] >>> 8, soft, soft, soft, soft) + 0x200020) >>> 6;
    const g = ((((four(B, B1, B2, B3, w0, w1, w2, w3) + 0x800080) >>> 8) & M) * firm + four(b[l], b[r], b[t], b[d], soft, soft, soft, soft) + 0x200020) >>> 6;
    const h = ((((four(B >>> 8, B1 >>> 8, B2 >>> 8, B3 >>> 8, w0, w1, w2, w3) + 0x800080) >>> 8) & M) * firm + four(b[l] >>> 8, b[r] >>> 8, b[t] >>> 8, b[d] >>> 8, soft, soft, soft, soft) + 0x200020) >>> 6;
    q[0] = e & 255, q[1] = o & 255, q[2] = (e >>> 16) & 255, q[3] = (o >>> 16) & 255, q[4] = g & 255, q[5] = h & 255, q[6] = (g >>> 16) & 255;
    if (fresh >= 0) { // it comes up where something lighter meets something heavier
      let up = 0, low = 0;
      for (let j = 0; j < KINDS; j++) if (!((all >> j) & 1)) continue; else if (j < fresh) up += q[j]; else if (j > fresh) low += q[j];
      if (up > 60 && low > 60) q[fresh] += 60;
    }
    let sum = 0, na = 0, nb = 0;
    for (let j = 0; j < KINDS; j++) if (q[j] < 22 || !((all >> j) & 1 || j === fresh)) q[j] = 0; else sum += q[j] = (((q[j] * (156 + ((q[j] * 100) >> 8))) >> 4) * lean[j]) >> 8;
    const inv = div(255 << 14, Math.max(sum, 1));
    for (let j = 0; j < 4; j++) na |= Math.min(255, (q[j] * inv + 8192) >> 14) << (8 * j), nb |= q[j] ? 1 << (24 + j) : 0;
    for (let j = 4; j < KINDS; j++) nb |= (Math.min(255, (q[j] * inv + 8192) >> 14) << (8 * (j - 4))) | (q[j] ? 1 << (24 + j) : 0);
    a2[c] = na >>> 0, b2[c] = nb >>> 0;
  }
  s.a = a2, s.a2 = a, s.b = b2, s.b2 = b;
}
function open(s) { // it starts with the glass on its side and the water already going round
  over(s, 900 - Math.max(0, s.k[2]) * 3), s.turn = s.span >> 1;
  for (let i = 0; i < 12; i++) flow(s);
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  shares(s);
  s.since++, s.rest -= s.rest ? 1 : 0;
  if (!s.turn && (s.calm > 14 || s.since > 360)) over(s, 0);
  if (s.tapped && !s.rest) s.stir = 15, s.rest = 90, s.hand = -s.hand, s.calm = 0, s.since = Math.min(s.since, 200);
  s.tapped = 0;
  if ((s.beat ^= 1)) spin(s); else flow(s); // the one and then the other, so the water is worked out fifteen times a second and the colours thirty
  if (!s.turn && s.since > 150 && s.go < CELLS * 45) s.calm++;
  carry(s), weigh(s);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) >>> 0, s.k.set(s.want), shares(s), pour(s), weigh(s), open(s);
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & M) * g + (b & M) * f) >>> 8) & M) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
export function draw(display, params) {
  const s = params.st, { a, b, k, q, pal } = s, t = k[3] * (SETS - 1), set = Math.min(SETS - 2, t >> 8), f = (t - set * 256) * 3 - 128;
  for (let i = 0; i < KINDS; i++) pal[i] = mix(PAINT[set * KINDS + i], PAINT[(set + 1) * KINDS + i], clip(f - i * 64, 0, 256));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // an LED stands a quarter of the way from one cell to the next
    const wx = x & 1 ? 1 : 3, wy = y & 1 ? 1 : 3, l = Math.max(x - 1, 0) >> 1, r = Math.min(x + 1, W - 1) >> 1, t = (Math.max(y - 1, 0) >> 1) * NX, d = (Math.min(y + 1, H - 1) >> 1) * NX, w0 = (4 - wx) * (4 - wy), w1 = wx * (4 - wy), w2 = (4 - wx) * wy, w3 = wx * wy;
    const e = four(a[t + l], a[t + r], a[d + l], a[d + r], w0, w1, w2, w3), o = four(a[t + l] >>> 8, a[t + r] >>> 8, a[d + l] >>> 8, a[d + r] >>> 8, w0, w1, w2, w3);
    const g = four(b[t + l], b[t + r], b[d + l], b[d + r], w0, w1, w2, w3), h = four(b[t + l] >>> 8, b[t + r] >>> 8, b[d + l] >>> 8, b[d + r] >>> 8, w0, w1, w2, w3);
    q[0] = e & 65535, q[1] = o & 65535, q[2] = e >>> 16, q[3] = o >>> 16, q[4] = g & 65535, q[5] = h & 65535, q[6] = g >>> 16;
    let m = -1, n = -1, one = 0, two = 0; // what there is most of, and what comes next
    for (let j = 0; j < KINDS; j++) if (q[j] > m) n = m, two = one, m = q[j], one = j; else if (q[j] > n) n = q[j], two = j;
    const c = mix(pal[one], pal[two], Math.max(0, 128 - (((m - n) * 3) >> 4)));
    display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255);
  }
}
