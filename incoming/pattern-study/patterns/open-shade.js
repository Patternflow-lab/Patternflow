// ===== Patternflow pattern =====
// Title:   Open Shade
// Family:  light
// Fabric:  dapple
// Idea:    One lamp lights a patch of wall, and leaves hang somewhere in front of it, out of sight. What is there to see is the light and their shade in it, moving when the wind goes down through them.
// Author:  patternflow-lab
// Date:    2026-12-26
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 715; soft shades taken one after another out of the light of a single lamp, each leaf two arcs and a curl, each bough a chain that droops and rides the wind after it has blown past the one above
// Round:   715
// ===============================
// @matrix 64x128
// @knobs Leaf=-1..1, Boughs=0..4, Slant=-1..1, Away=-1..1
// Knob 1: Leaf. What grows on the boughs. At -1 long narrow leaves that hang from flatter boughs, like a willow's; at 0 pointed ones, two and two; at 1 short round ones.
// Knob 2: Boughs. How many reach in. At 0 one, over an open light; at 2 four, from both sides; at 4 seven, with the light in the gaps between them.
// Knob 3: Slant. The way the light falls on the wall. At 0 it leans to the right; towards -1 it swings over to the left and takes the shades with it; towards 1 it lies down further right.
// Knob 4: Away. How far from the wall the leaves are. At -1 close to it, small and crisp; at 0 a little off; at 1 near the lamp, large and soft.
// Buttons: K1 tap sends a gust down through the boughs; the top ones swing first, and all of them come to rest in a few seconds.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // microseconds, 60 ticks a second
const NB = 7, NL = 10; // boughs, and the most leaves on one
const FW = 33, FH = 65, FINE = 560; // the shades with a softer edge than this are worked out on every second LED of every second row, and filled in between
// each bough: where it comes in and which way, how far it droops by its end, how many leaves and how many LEDs apart, how large they are and how far off the wall
const BOUGH = [
  [74, -6, 140, -46, 10, 8, 345, 0], [-14, 16, 24, 44, 6, 14, 450, 2], [-12, 78, 10, 40, 4, 13, 350, 1], [80, 108, 190, -34, 3, 15, 380, 1],
  [78, 48, 164, -30, 6, 13, 420, 2], [-14, 48, 6, 40, 4, 13, 380, 1], [16, -14, 80, 14, 7, 11, 310, 2],
];
const FROM = [-128, 0, 160, 320, 512, 640, 768]; // the second knob at which each starts to reach in
const EDGE = [[200, 330, 560], [380, 570, 940], [620, 860, 1300]], DARK = [232, 220, 206]; // how soft the edge of a shade is, close to the wall, where it opens and away from it, and how dark it is, by how far off the bough is
const GO = [900000, 1370000, 617000, 431000]; // the slow angles: the lamp across and down, and the boughs, how they lie and how far in they reach
const INK = [0x000000, 0x0a1c20, 0x164c4a, 0x58a088, 0xc4e8bc, 0xf8fff0], SHADE = [0x000000, 0x160c26, 0x2c1844, 0x442460];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8); // t in 256ths
const SIN = new Int32Array(1025); // Q14
for (let i = 0; i <= 512; i++) { const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v)); SIN[i] = q, SIN[i + 512] = -q; }
const sin = (a) => { const i = (a >> 6) & 1023; return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6); };
const cos = (a) => sin(a + 16384);
const deg = (d) => Math.trunc((d * 65536) / 360);
const FORM = new Int32Array(257); // half the width of a leaf along its length, Q8, from the stalk to the tip
for (let i = 0; i <= 256; i++) { const f = Math.floor((i * (256 - i) * (360 - i)) / 15847); FORM[i] = (f * (336 - ((f * 80) >> 8))) >> 8; }
const SOFT = new Int32Array(257), POOL = new Int32Array(1024); // an edge from dark to clear, and the light by how far the lamp is, squared, down to none
for (let i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
for (let i = 0, g = 16777216; i < 1024; i++) POOL[i] = Math.min(65535, (Math.max(0, (g >> 8) - 4910) * 277) >> 8), g -= Math.trunc(g / 395) + 1;
const ramp = (S, i) => {
  const m = S.length - 1, n = Math.min(m - 1, (i * m) >> 10), f = i * m - n * 1024;
  let c = 0;
  for (let b = 16; b >= 0; b -= 8) { const p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255; c = c * 256 + p + (((q - p) * f) >> 10); }
  return c;
};
const COL = Uint32Array.from({ length: 1024 }, (_, i) => ramp(INK, i)), DIM = Uint32Array.from({ length: 1024 }, (_, i) => ramp(SHADE, i));

function rnd(s, n) {
  let r = s.seed;
  r = (r ^ (r << 13)) >>> 0, r = (r ^ (r >>> 17)) >>> 0, r = (r ^ (r << 5)) >>> 0;
  s.seed = r;
  return (r >>> 8) % n;
}
const ints = (n) => new Int32Array(n);
function newState() {
  const n = NB * NL;
  return {
    seed: 1, beat: 0, acc: 0, first: 1, now: 0, ph: new Uint32Array(4), k: ints(4), want: ints(4), wind: 0, blow: 0, puff: 0, wait: 0, gust: 0, past: ints(256),
    sway: ints(NB), sv: ints(NB), turn: ints(n), tv: ints(n), set: ints(n), size: ints(n), spring: ints(n), roll: ints(n), curl: ints(n), T: ints(W * H), F: ints(FW * FH), row: ints(FW),
  };
}
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (let i = 0; i < 4; i++) s.ph[i] += GO[i];
  if (--s.wait <= 0) s.wait = 36 + rnd(s, 110), s.blow = rnd(s, 421) - 210; // the wind makes up its mind again
  s.puff += (s.blow * 64 - s.puff) >> 5, s.wind += (s.puff - s.wind) >> 5; // in no hurry
  s.gust -= (s.gust >> 5) + (s.gust > 0 ? 1 : 0);
  s.now = (s.now + 1) & 255, s.beat = (s.beat + 1) & 65535;
  s.past[s.now] = (s.wind >> 6) + s.gust;
  for (let b = 0; b < NB; b++) {
    const y0 = BOUGH[b][1], w = s.past[(s.now - 10 - clip(y0 >> 1, 0, 80)) & 255];
    s.sv[b] += ((w * 90 - s.sway[b]) * 52 >> 16) - (s.sv[b] * 18 >> 10);
    s.sway[b] += s.sv[b];
    for (let j = 0; j < NL; j++) {
      const i = b * NL + j, wl = s.past[(s.now - 10 - clip((y0 >> 1) + j * 5, 0, 150)) & 255];
      s.tv[i] += (((wl * 330 - s.turn[i]) * s.spring[i]) >> 16) - ((s.tv[i] * 26) >> 10);
      s.turn[i] += s.tv[i];
    }
  }
}
export function setup() {}
export function update(dt, input, params) {
  params.st ||= newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), i === 1 ? 0 : -256, i === 1 ? 1024 : 256);
  if (s.first) {
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) || 1;
    for (let i = 0; i < 4; i++) s.ph[i] = rnd(s, 65536) * 65536;
    s.ph[0] = s.ph[1] = 0;
    s.k.set(s.want);
    for (let b = 0; b < NB; b++) for (let j = 0; j < NL; j++) {
      const i = b * NL + j;
      s.set[i] = (j & 1 ? 1 : -1) * (4600 + rnd(s, 5200)) + rnd(s, 1800) - 900; // how far off the bough a leaf points
      s.size[i] = 176 + rnd(s, 130), s.spring[i] = 150 + rnd(s, 330), s.roll[i] = rnd(s, 65536), s.curl[i] = rnd(s, 161) - 80;
    }
    for (let i = 0; i < 400; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.gust = 520;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
// a length of twig, a soft line
function twig(T, g, X, Y, a, long, soft, dark, lean) {
  const c = cos(a), n = sin(a), w = soft + 130, half = long >> 1, mx = X + ((c * half) >> 14), my = Y + ((n * half) >> 14);
  const rx = (Math.abs(c) * half >> 14) + w, ry = (Math.abs(n) * half >> 14) + w, slope = Math.trunc(8388608 / w);
  dark = Math.trunc(dark * 300 / (170 + soft));
  const z = 8 + g, wide = g ? FW : W, last = (g ? FH : H) - 1, up = (1 << z) - 1;
  for (let y = Math.max(0, (my - ry + up) >> z); y <= Math.min(last, (my + ry) >> z); y++) {
    const dy = (y << z) - my, over = mx - lean * ((y << g) - 64);
    for (let x = Math.max(0, (over - rx + up) >> z); x <= Math.min(wide - 1, (over + rx) >> z); x++) {
      const dx = (x << z) - over, u = (dx * c + dy * n) >> 14, d = w - Math.abs((dy * c - dx * n) >> 14);
      if (d <= 0 || u < -half || u >= half) continue;
      const p = y * wide + x;
      T[p] = (T[p] * (65536 - SOFT[Math.min(256, (d * slope) >> 15)] * dark)) >> 16;
    }
  }
}
// the shade of one leaf: its middle, the way it points, half its length and half its width, 256ths of an LED
function leaf(T, g, mx, my, c, n, long, wide, curl, soft, dark, lean) {
  const rx = (Math.abs(c) * long + Math.abs(n) * wide >> 14) + soft, ry = (Math.abs(n) * long + Math.abs(c) * wide >> 14) + soft;
  const inv = Math.trunc(8388608 / long), slope = Math.trunc(8388608 / soft), z = 8 + g, across = g ? FW : W, last = (g ? FH : H) - 1, up = (1 << z) - 1;
  for (let y = Math.max(0, (my - ry + up) >> z); y <= Math.min(last, (my + ry) >> z); y++) {
    const dy = (y << z) - my, over = mx - lean * ((y << g) - 64);
    for (let x = Math.max(0, (over - rx + up) >> z); x <= Math.min(across - 1, (over + rx) >> z); x++) {
      const dx = (x << z) - over, u = (((dx * c + dy * n) >> 14) * inv) >> 16, v = Math.abs(((dy * c - dx * n) >> 14) + ((curl * u * u) >> 14) - (curl >> 1)), on = clip(u, -128, 128);
      // from the edge of its shade inwards; past either end that is how far off the end is too
      const d = soft - v + ((-Math.abs(u - on) * long) >> 7) + ((wide * FORM[on + 128]) >> 8);
      if (d <= 0) continue;
      const p = y * across + x;
      T[p] = (T[p] * (65536 - SOFT[Math.min(256, (d * slope) >> 16)] * dark)) >> 16;
    }
  }
}
export function draw(display, params) {
  const s = params.st, { k, T, F, row } = s;
  T.fill(4096), F.fill(4096); // how much of the light gets past the leaves, of 4096
  const lean = k[2] < 0 ? mix(80, -140, -k[2]) : mix(80, 200, k[2]); // how far it all leans, 256ths of an LED a row
  const stir = 420 + Math.min(1500, Math.abs(s.wind) >> 4);
  const slim = Math.max(0, -k[0]), broad = Math.max(0, k[0]), away = Math.max(0, k[3]), close = Math.max(0, -k[3]);
  const grow = mix(mix(256, 200, close), 400, away), apart = (256 + grow) >> 1; // the nearer the lamp, the larger the shade, and the further out from the middle
  const sx = (sin(s.ph[0] >>> 16) * 7) >> 6, sy = (sin(s.ph[1] >>> 16) * 6) >> 6; // the lamp, 256ths of an LED from its middle place
  for (let b = 0; b < NB; b++) {
    const [bx, by, a0, bend, many, gap0, size0, off] = BOUGH[b], gap = gap0 * mix(grow, (grow * 330) >> 8, slim), size = (size0 * grow) >> 8, reach = clip((k[1] - FROM[b]) * 2, 0, 256);
    if (reach <= 0) continue;
    let a = deg(a0) + (s.sway[b] >> 4) + ((sin((s.ph[2] >>> 16) + b * 23000) * 2000) >> 14), out = (256 - reach) * 48 + ((sin((s.ph[3] >>> 16) + b * 15000) * 1700) >> 14);
    if (slim) a -= (sin(a * 2) * slim * 40) >> 16; // with narrow leaves the boughs lie flatter and lower, and the leaves further apart
    let X = 8192 + (bx - 32) * apart - ((cos(a) * out) >> 14) - ((sx * (off + 1)) >> 2), Y = 15872 + (by - 62) * apart + slim * 26 - ((sin(a) * out) >> 14) - ((sy * (off + 1)) >> 2);
    const soft = mix(mix(EDGE[1][off], EDGE[0][off], close), EDGE[2][off], away), dark = DARK[off], g = soft < FINE ? 0 : 1, at = g ? F : T;
    for (let j = 0; j < many; j++) {
      const i = b * NL + j, X0 = X, Y0 = Y;
      X += (cos(a) * gap) >> 14, Y += (sin(a) * gap) >> 14;
      twig(at, g, X0, Y0, a, gap, soft, dark >> 1, lean);
      a += Math.trunc(deg(bend) / many) + (s.sway[b] >> 6);
      let q = a + mix(s.set[i], s.set[i] >> 1, slim);
      if (slim) q += (sin(16384 - q) * slim * 235) >> 16; // and the leaves hang
      q += (s.turn[i] >> 4) + ((sin(s.roll[i] + s.beat * (300 + ((i * 37) & 127))) * stir) >> 14);
      const long = ((size * s.size[i] >> 8) * mix(mix(256, 390, slim), 190, broad) * 7) >> 8; // half as long as it is, 256ths of an LED
      const face = 150 + ((Math.abs(sin(s.roll[i] + (s.turn[i] >> 3))) * 106) >> 14);
      const wide = (((long * mix(mix(92, 52, slim), 196, broad)) >> 8) * face) >> 8;
      const c = cos(q), n = sin(q);
      leaf(at, g, X + ((c * long) >> 14), Y + ((n * long) >> 14), c, n, long, wide, (s.curl[i] * long) >> 8, soft, dark, lean);
    }
  }
  const lx = 31 * 256 + sx, ly = 62 * 256 + sy * 2;
  for (let y = 0, p = 0; y < H; y++) {
    const fy = (y * 256 - ly) >> 4, skew = lx - lean * (y - 64), f0 = (y >> 1) * FW, f1 = f0 + (y & 1) * FW;
    for (let i = 0; i < FW; i++) row[i] = (F[f0 + i] + F[f1 + i]) >> 1;
    for (let x = 0; x < W; x++, p++) {
      const fx = (x * 256 - skew) >> 4, pool = POOL[Math.min(1023, (fx * fx * 16 + fy * fy * 4) >> 13)];
      const open = (T[p] * ((row[x >> 1] + row[(x + 1) >> 1]) >> 1)) >> 12;
      const lit = (pool * (150 + ((open * 640) >> 12))) >> 16, dim = (pool * (4096 - open)) >> 18;
      if (lit <= 24 && dim <= 24) continue;
      const a = COL[Math.min(1023, lit)], q = DIM[Math.min(1023, dim >> 1)];
      display.setPixel(x, y, Math.max(a >>> 16, q >>> 16), Math.max((a >> 8) & 255, (q >> 8) & 255), Math.max(a & 255, q & 255));
    }
  }
}
