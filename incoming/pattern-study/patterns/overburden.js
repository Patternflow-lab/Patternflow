// ===== Patternflow pattern =====
// Title:   Overburden
// Family:  overburden
// Idea:    Slabs lie on one another and an LED is as bright as the weight that goes through it there. The one on top carries nothing and is all but dark, the one at the foot carries all the rest. Something strikes the floor from under it, the push runs up through the pile as a block of light, and what is thrown off the top is dark for as long as it carries nothing. It comes down on one corner and is lit from there
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 795, sheet 797. Overburden is what lies on top of a bed of rock and presses on it. Clear models under load were first read by their light by Coker and Filon (A Treatise on Photo-elasticity, 1931). From memory
// Round:   797
// ===============================
// @matrix 64x128
// @knobs Pile=-1..1, Pull=-4..4, Bow=-1..1, Lie=0..1
// Buttons: K2 tap strikes the floor
//
// Knob 1: how much is piled up. Two slabs at one end, and at the other the panel full of them, each one more weight on all those under it
// Knob 2: which way they are pulled and how hard. Down to the floor, half way not at all, and at the other end up to the ceiling
// Knob 3: how the slabs are bowed, by less than an LED. Resting on their two ends, nearly flat, and resting on one place in the middle, and the weight goes down that way
// Knob 4: which way down is, from the foot of the panel round to its side, where the slabs stand upright
// Tap K2 and the floor is struck in that same frame
const W = 64, H = 128, MOST = 16, S = 17, ONE = 1 << 20; // the panel, the most slabs, the places across a slab where it can touch the next, and an LED
const { max, min, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, -1024, -256, 0], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const HARD = 1300000, KK = 7, DD = 8;
const THICK = [4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 11, 13, 14]; // how thick the slabs are, in LEDs. Together they come to two short of the panel
const INK = [[0, 34, 40], [0, 78, 74], [18, 140, 96], [122, 200, 96], [232, 232, 130], [255, 246, 214]]; // from a slab that carries nothing to one that carries all it can

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, rest: 0, wait: 900, n: 8, stroke: 0, floor: new Int32Array(4),
    at: new Int32Array(2 * MOST + 2), go: new Int32Array(2 * MOST + 2), push: new Int32Array(2 * MOST + 2), held: new Uint8Array(MOST + 1), off: new Uint8Array(MOST + 1), thick: Int32Array.from(THICK), foot: new Int32Array(MOST + 1), light: new Int32Array(MOST),
    mid: new Int32Array(MOST), bend: new Int32Array(S), load: new Int32Array((MOST + 1) * S), lit: new Int32Array((MOST + 1) * (H + 1)), tone: new Uint32Array(1024), sin: 0, cos: 4096, sine: new Int32Array(65),
  };
  for (let i = 0; i <= 64; i++) s.sine[i] = Math.floor(Math.sin((i * Math.PI) / 128) * 4096 + 0.5);
  for (let i = 0; i < 1024; i++) {
    const u = min(1279, div(i * 1279 * 1083, 1023 * (i + 60))), a = u >> 8;
    for (let z = 0; z < 3; z++) s.tone[i] |= (INK[a][z] + (((INK[a + 1][z] - INK[a][z]) * (u & 255)) >> 8)) << (8 * z);
  }
  for (let half = 0; half < 58 || half > 66;) {
    for (let i = MOST - 1; i > 0; i--) { const j = deal(s, i + 1), t = s.thick[i]; s.thick[i] = s.thick[j], s.thick[j] = t; }
    half = 0;
    for (let i = 0; i < 8; i++) half += s.thick[i];
  }
  for (let i = 0; i < MOST; i++) s.foot[i + 1] = s.foot[i] + s.thick[i], s.light[i] = div(448, s.thick[i]);
  for (let i = 0; i < MOST; i++) weigh(s, i);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 65535) * n) >>> 16; }; // chance, from 0 to n - 1

function weigh(s, i) { // which side of a slab is the heavy one, 256 for a weight that rests a sixth of the way over
  s.mid[i] = clip(((i ? s.mid[i - 1] : deal(s, 2) * 1024 - 512) >> 1) + deal(s, 1025) - 512, -600, 600);
}

function strike(s) { // the floor, or with the pull the other way the ceiling, jumps at whatever lies on it, more at one side than at the other
  const side = deal(s, 257), hard = (HARD + deal(s, HARD >> 1)) >> 8, up = s.k[1] >= 0;
  s.stroke = 60, s.floor.fill(0);
  s.floor[2] = hard * (up ? 1 : -1) * (150 + side), s.floor[3] = hard * (up ? 1 : -1) * (406 - side);
}

function pile(s, n) { // slabs are put on at the top. When it is the ceiling they lie against, the others make way
  const { at, go, thick, foot } = s, down = s.k[1] >= 0;
  while (s.n !== n) {
    const more = s.n < n, i = more ? s.n : s.n - 1, d = (thick[i] << 20) * (more ? -1 : 1);
    if (!down) for (let j = 0; j < 2 * i; j++) at[j] += d;
    if (more) for (let z = 0; z < 2; z++) at[2 * i + z] = i ? at[2 * i - 2 + z] : 0, go[2 * i + z] = i ? go[2 * i - 2 + z] : 0;
    s.n += more ? 1 : -1;
  }
  const room = (H - foot[n]) * ONE;
  for (let i = 0; i < 2 * n; i++) at[i] = clip(at[i], -ONE, room + ONE);
}

function step(s, pull) { // one part in 1500 of a second
  const { at, go, push, bend, load, held, off, light, mid, floor } = s, n = s.n, room = (H - s.foot[n]) * ONE, up = s.k[1] >= 0;
  if (s.stroke && !--s.stroke) floor.fill(0);
  floor[0] += floor[2] >> 4, floor[1] += floor[3] >> 4;
  push.fill(0), held.fill(0);
  for (let i = 0; i <= n; i++) { // every place where two of them could touch, the floor and the ceiling too
    const last = i === n, a = 2 * i;
    const la = i ? at[a - 2] : up ? floor[0] : 0, ra = i ? at[a - 1] : up ? floor[1] : 0, lb = last ? room + (up ? 0 : floor[0]) : at[a], rb = last ? room + (up ? 0 : floor[1]) : at[a + 1], l = lb - la, r = rb - ra;
    if (l > 0 && r > 0) {
      if (l > 2 * ONE && r > 2 * ONE && !last && !off[i]) off[i] = 1, weigh(s, i); // one that has been in the air comes down on another part of itself
      continue;
    }
    const wl = (last ? (up ? 0 : floor[2]) : go[a]) - (i ? go[a - 2] : up ? floor[2] : 0), wr = (last ? (up ? 0 : floor[3]) : go[a + 1]) - (i ? go[a - 1] : up ? floor[3] : 0), dg = (r - l) >> 4, dw = (wr - wl) >> 4;
    let g = l, w = wl, all = 0, turn = 0;
    for (let j = 0; j < S; j++, g += dg, w += dw) {
      const d = last ? g : g + bend[j];
      if (d >= 0) continue;
      const f = (-d >> KK) - (w >> DD);
      if (f > 0) all += f, turn += f * j, load[i * S + j] += f;
    }
    if (!all) continue;
    turn >>= 4, all -= turn;
    if (!last) push[a] += all, push[a + 1] += turn, held[i] = 1, off[i] = 0;
    if (i) push[a - 2] -= all, push[a - 1] -= turn, held[i - 1] = 1;
  }
  for (let i = 0; i < n; i++) {
    const a = 2 * i, x = push[a], y = push[a + 1], drag = held[i] ? 8 : 12, m = held[i] ? (pull * mid[i]) >> 8 : 0;
    go[a] += (((4 * x - 2 * y) >> 4) * light[i] >> 2) - pull - m - (go[a] >> drag), go[a + 1] += (((4 * y - 2 * x) >> 4) * light[i] >> 2) - pull + m - (go[a + 1] >> drag);
    at[a] += go[a] >> 4, at[a + 1] += go[a + 1] >> 4;
  }
}

function bow(s) {
  const k = s.k[2], q = 256 + ((max(k, 0) * 540) >> 8), hump = k < 0 ? 0 : ((((((q * q) >> 8) * q) >> 8) * 1500) >> 8) - 1500, ends = -min(k, 0) * 70;
  for (let j = 0; j < S; j++) s.bend[j] = (j - 8) * (j - 8) * hump + (64 - (j - 8) * (j - 8)) * ends;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) k[i] = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 50000) * 3;
  const t = div(s.part, 2000); // 1500 to a second
  s.part -= t * 2000, s.wait -= t, s.rest = min(9999, s.rest + t);
  pile(s, 8 + ((k[0] * (k[0] < 0 ? 6 : 8) + 128) >> 8)), bow(s);
  const tap = input && input.btnPressed && input.btnPressed[1] && s.rest > 600;
  if (tap || s.wait <= 0) strike(s), s.wait = 3300 + deal(s, 5400), s.rest = 0;
  s.load.fill(0);
  for (let i = 0; i < t; i++) step(s, (k[1] * 1118) >> 9);
  spread(s, max(1, t));
  const q = clip(div((k[3] - 24) * 64, 232), 0, 64); // 64 to a quarter turn, and a little of the knob goes by before it starts
  s.sin = s.sine[q], s.cos = s.sine[64 - q];
}

function spread(s, t) { // from the 17 places to every LED across
  const { load, lit } = s;
  for (let i = 0; i <= s.n; i++) {
    const o = i * S, p = i * (H + 1);
    for (let j = 0; j < S; j++) lit[p + 8 * j] = div(load[o + max(0, j - 1)] + 2 * load[o + j] + load[o + min(S - 1, j + 1)], 4 * t);
    for (let j = 0; j < H; j++) {
      const m = j & 7, u = lit[p + j - m], v = lit[p + j - m + 8];
      if (m) lit[p + j] = u + (((v - u) * m) >> 3);
    }
  }
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { at, lit, tone, sin, cos, n, foot } = s;
  const flat = cos >= sin, far = (H * cos + W * sin) >> 12, wide = (W * cos + H * sin) >> 12; // how far it is from the floor to the ceiling, and across, in LEDs
  const A = flat ? W : H, B = flat ? H : W;
  for (let a = 0; a < A; a++) {
    for (let b = 0; b < B; b++) {
      const x = flat ? a : W - 1 - b, y = flat ? b : H - 1 - a; // x from the left and y from the foot
      const h = div((((W - 1 - x) * 2 + 1) * sin + (2 * y + 1) * cos) * 4, far), c = min(H, div(((2 * x + 1) * cos + (2 * y + 1) * sin) >> 6, wide)); // both run from nothing to all the way over the panel, the one in 1 << 15 and the other in 128
      const px = div(32768, far), half = px >> 1; // an LED
      let col = 0, cov = 0;
      for (let i = 0; i < n; i++) {
        const lo = foot[i] * 256 + ((at[2 * i] + ((at[2 * i + 1] - at[2 * i]) >> 7) * c) >> 12), hi = lo + s.thick[i] * 256 - px;
        if (h + half <= lo) break;
        if (h - half >= hi) continue;
        const v = min(px, min(h + half - lo, hi - h + half)), e = clip(h - lo, 0, hi - lo), u = lit[i * (H + 1) + c], f = u + div((lit[(i + 1) * (H + 1) + c] - u) * (e >> 2), (hi - lo) >> 2);
        if (v > cov) cov = v, col = tone[min(1023, max(0, f) >> 3)];
      }
      const m = div(cov * 256, px);
      display.setPixel(x, H - 1 - y, ((col & 255) * m) >> 8, (((col >> 8) & 255) * m) >> 8, (((col >> 16) & 255) * m) >> 8);
    }
  }
}
