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
// @knobs Pile=-1..1, Pull=-4..4, Feet=-1..1, Lie=0..1
// Buttons: K2 tap strikes the floor
//
// Knob 1: how much is piled up. Two slabs at one end, and at the other the panel full of them, each one more weight on all those under it
// Knob 2: which way they are pulled and how hard. Down to the floor, half way not at all, and at the other end up to the ceiling
// Knob 3: the foot every slab has at one end. At one end of the knob they are all on the same side and the pile stands open like a fan, half way there are none, and at the other end they take turns and it stands like a bellows
// Knob 4: which way down is, from the foot of the panel round to its side, where the slabs stand upright
// Tap K2 and the floor is struck in that same frame
const W = 64, H = 128, MOST = 14, S = 9, ONE = 1 << 20; // the panel, the most slabs, the places across a slab where it can touch the next, and an LED
const { max, min, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, -1024, -256, 0], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const HARD = 2200000, SOFT = 13, NEAR = 1 << 23; // how fast the floor jumps, and the 8 LEDs from which the air in between begins to bear
const THICK = [4, 4, 5, 5, 6, 7, 7, 8, 9, 9, 10, 11, 13, 14]; // how thick the slabs are, in LEDs. Together they leave an eighth of the panel
const INK = [[5, 60, 88], [0, 98, 104], [18, 140, 96], [122, 200, 96], [232, 232, 130], [255, 246, 214]]; // from a slab that carries nothing to one that carries all it can

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, rest: 0, wait: 1700, lies: 1, n: 10, stroke: 0, floor: new Int32Array(4),
    at: new Int32Array(2 * MOST + 2), go: new Int32Array(2 * MOST + 2), push: new Int32Array(2 * MOST + 2), held: new Uint8Array(MOST + 1), off: new Uint8Array(MOST + 1), thick: Int32Array.from(THICK), foot: new Int32Array(MOST + 1), light: new Int32Array(MOST),
    mid: new Int32Array(MOST), leg: new Int32Array(MOST), when: new Int32Array(MOST), heavy: new Int32Array(MOST), high: new Int32Array(MOST), load: new Int32Array((MOST + 1) * S), lit: new Int32Array((MOST + 1) * (H + 1)), tone: new Uint32Array(1024), low: new Int32Array(MOST), tilt: new Int32Array(MOST), tall: new Int32Array(MOST), part8: new Int32Array(MOST), sin: 0, cos: 4096, sine: new Int32Array(129), cosine: new Int32Array(129),
  };
  for (let i = 0; i <= 128; i++) { // round to the upright in 128, spaced so that the slabs go over the corners of the panel at one pace
    const a = 2 * i, b = 128 - i, c = 4096 / Math.sqrt(a * a + b * b);
    s.sine[i] = Math.floor(a * c + 0.5), s.cosine[i] = Math.floor(b * c + 0.5);
  }
  for (let i = 0; i < 1024; i++) {
    const u = min(1279, div(i * 1279 * 1123, 1023 * (i + 100))), a = u >> 8;
    for (let z = 0; z < 3; z++) s.tone[i] |= (INK[a][z] + (((INK[a + 1][z] - INK[a][z]) * (u & 255)) >> 8)) << (8 * z);
  }
  for (let half = 0; half < 74 || half > 82;) {
    for (let i = MOST - 1; i > 0; i--) { const j = deal(s, i + 1), t = s.thick[i]; s.thick[i] = s.thick[j], s.thick[j] = t; }
    half = 0;
    for (let i = 0; i < 10; i++) half += s.thick[i];
  }
  for (let i = 0; i < MOST; i++) s.foot[i + 1] = s.foot[i] + s.thick[i], s.light[i] = div(448, s.thick[i]);
  for (let i = 0; i < MOST; i++) weigh(s, i);
  for (let i = 0; i < 2 * s.n; i++) s.at[i] = div((i >> 1) * 2 + 1, 2) * div((H - s.foot[s.n]) * ONE, s.n); // they start out in the air, evenly
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 65535) * n) >>> 16; }; // chance, from 0 to n - 1

function weigh(s, i) { // which side of a slab is the heavy one, 256 for a weight that rests a sixth of the way over. The leg is at the other
  const under = i ? s.mid[i - 1] : deal(s, 2) - 1, left = deal(s, 256) < (under > 0 ? 70 : 186);
  s.mid[i] = (left ? 1 : -1) * (160 + deal(s, 281)), s.leg[i] = 10 * ONE + deal(s, 23) * ONE, s.when[i] = 8 + deal(s, 240);
}

function strike(s) { // the floor, or with the pull the other way the ceiling, jumps at whatever lies on it, more at one side than at the other
  const side = deal(s, 257), hard = (min(16, 26 - s.n) * (HARD >> 4) + deal(s, HARD >> 1)) >> 8, up = s.k[1] >= 0;
  s.stroke = 60, s.floor.fill(0);
  s.floor[2] = hard * (up ? 1 : -1) * (150 + side), s.floor[3] = hard * (up ? 1 : -1) * (406 - side);
  if (max(s.k[1], -s.k[1]) < 200) for (let i = 0; i < 2 * s.n; i++) s.go[i] += deal(s, HARD) - (HARD >> 1); // with next to no pull few of them lie on it, and the air takes the blow to the rest
}

function pile(s, n) { // slabs come and go at the end that nothing presses on, the top one, or under the ceiling the lowest, so that no other has to make way
  const { at, go, thick, mid, leg, when, foot } = s, was = s.n;
  while (s.n !== n) {
    const more = s.n < n, i = more ? s.n : s.n - 1;
    if (s.k[1] < 0) {
      const d = thick[more ? i : 0], from = more ? i : 0, to = more ? 0 : i, by = more ? -1 : 1;
      for (let j = from; j !== to; j += by) {
        thick[j] = thick[j + by], mid[j] = mid[j + by], leg[j] = leg[j + by], when[j] = when[j + by];
        for (let z = 0; z < 2; z++) at[2 * j + z] = at[2 * (j + by) + z] + d * by * ONE, go[2 * j + z] = go[2 * (j + by) + z];
      }
      thick[to] = d;
      if (more) at[0] = at[2], at[1] = at[3], go[0] = go[2], go[1] = go[3], weigh(s, 0);
    } else if (more) at[2 * i] = at[2 * i - 2], at[2 * i + 1] = at[2 * i - 1], go[2 * i] = go[2 * i - 2], go[2 * i + 1] = go[2 * i - 1], weigh(s, i);
    s.n += more ? 1 : -1;
  }
  if (was !== n) for (let i = 0; i < MOST; i++) foot[i + 1] = foot[i] + thick[i], s.light[i] = div(448, thick[i]);
  const room = (H - foot[n]) * ONE;
  for (let i = 0; i < 2 * n; i++) at[i] = clip(at[i], 0, room);
}

function step(s, pull) { // one part in 1500 of a second
  const { at, go, push, high, load, held, off, light, heavy, floor } = s, n = s.n, room = (H - s.foot[n]) * ONE, up = s.k[1] >= 0, free = min(64, 4 + (max(pull, -pull) >> 4));
  if (s.stroke && !--s.stroke) floor.fill(0);
  floor[0] += floor[2] >> 4, floor[1] += floor[3] >> 4;
  push.fill(0), held.fill(0);
  for (let i = 0; i <= n; i++) { // every place where two of them could touch, the floor and the ceiling too
    const last = i === n, a = 2 * i, leg = i && !last ? high[i] : 0, far = leg && heavy[i] > 0; // the leg is at the far end or at the near one
    const la = i ? at[a - 2] : up ? floor[0] : 0, ra = i ? at[a - 1] : up ? floor[1] : 0, lb = last ? room + (up ? 0 : floor[0]) : at[a], rb = last ? room + (up ? 0 : floor[1]) : at[a + 1], l = lb - la, r = rb - ra;
    if (l > leg && r > leg && !last && !off[i]) off[i] = 1, weigh(s, i); // one that has been in the air comes down on another part of itself
    if (l > NEAR + leg && r > NEAR + leg) continue;
    const wl = (last ? (up ? 0 : floor[2]) : go[a]) - (i ? go[a - 2] : up ? floor[2] : 0), wr = (last ? (up ? 0 : floor[3]) : go[a + 1]) - (i ? go[a - 1] : up ? floor[3] : 0), dg = (r - l) >> 3, dw = (wr - wl) >> 3;
    let g = l, w = wl, all = 0, turn = 0;
    for (let j = 0; j < S; j++, g += dg, w += dw) {
      const out = far ? j : S - 1 - j;
      let f = 0;
      if (g < NEAR) { const q = 64 - (max(g, 0) >> 17); f = (max(0, -g) >> 7) - (((w >> 7) * ((q * q) >> 6)) >> 6); } // pressed into each other they push back, and the air has to be driven out first
      if (leg && out > 6) { const p = ((leg >> 3) * out) - g; if (p > 0) f += (p >> SOFT) - (w >> 8); } // the leg gives, by more than an LED for every slab that lies on it
      if (f > 0) all += f, turn += f * j, load[i * S + j] += f;
    }
    if (!all) continue;
    turn >>= 3, all -= turn;
    if (!last) push[a] += all, push[a + 1] += turn;
    if (i) push[a - 2] -= all, push[a - 1] -= turn;
    held[i] = 1;
    if (!last && (l < leg >> 1 || r < leg >> 1)) off[i] = 0;
  }
  for (let i = 0, on = 1; i < n; i++) { const j = up ? i : n - i; if (!held[j]) on = 0; held[j] = on; } // which of them stand on the floor, one on the other
  for (let i = 0; i < n; i++) {
    const a = 2 * i, x = push[a], y = push[a + 1], on = held[up ? i : i + 1], m = on ? (pull * heavy[i]) >> 8 : 0;
    go[a] += (((4 * x - 2 * y) >> 4) * light[i] >> 2) - pull - m - (((go[a] >> 9) * free) >> 6), go[a + 1] += (((4 * y - 2 * x) >> 4) * light[i] >> 2) - pull + m - (((go[a + 1] >> 9) * free) >> 6);
    at[a] += go[a] >> 4, at[a + 1] += go[a + 1] >> 4;
  }
}

function feet(s) { // where the legs are and how long. Below the middle of the knob they are drawn in, and above it one slab after another has its leg on the same side
  const k = s.k[2], much = 256 + min(0, k);
  for (let i = 0; i < s.n; i++) {
    const m = s.mid[i], same = k > s.when[i];
    s.heavy[i] = ((same ? max(m, -m) : m) * much) >> 8, s.high[i] = (s.leg[i] >> 8) * much;
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, { k } = s, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  let hand = false;
  for (let i = 0; i < 4; i++) {
    const v = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]);
    hand = hand || v !== k[i], k[i] = v;
  }
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 50000) * 3;
  const t = div(s.part, 2000); // 1500 to a second
  s.part -= t * 2000, s.wait -= t, s.rest = min(9999, s.rest + t);
  if (hand) s.wait = max(s.wait, 900); // nothing strikes by itself while a hand turns a knob
  pile(s, 10 + ((k[0] * (k[0] < 0 ? 8 : 4) + 128) >> 8)), feet(s);
  const tap = input && input.btnPressed && input.btnPressed[1] && s.rest > 1000;
  if (tap || s.wait <= 0) strike(s), s.wait = 2000 + deal(s, 2600), s.rest = tap ? 0 : 600;
  s.load.fill(0);
  for (let i = 0; i < t; i++) step(s, (k[1] * 1118) >> 9);
  if (t) {
    const lies = s.held[k[1] >= 0 ? s.n - 1 : 1];
    if (lies && !s.lies && max(k[1], -k[1]) > 99) s.wait = max(s.wait, 1000); // the last of them has only just come down
    s.lies = lies;
  }
  spread(s, max(1, t));
  const q = clip(div((k[3] - 24) * 128, 232), 0, 128); // a little of the knob goes by before it starts
  s.sin = s.sine[q], s.cos = s.cosine[q];
}

function spread(s, t) { // from the 9 places to every LED across
  const { load, lit } = s;
  for (let i = 0; i <= s.n; i++) {
    const o = i * S, p = i * (H + 1);
    for (let j = 0; j < S; j++) lit[p + 16 * j] = div(load[o + max(0, j - 1)] + 6 * load[o + j] + load[o + min(S - 1, j + 1)], 16 * t);
    for (let j = 0; j < H; j += 16) for (let m = 1, u = lit[p + j], v = lit[p + j + 16] - u; m < 16; m++) lit[p + j + m] = u + ((v * m) >> 4);
  }
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { at, lit, tone, sin, cos, n, foot, thick, low, tilt, tall, part8 } = s;
  const flat = cos >= sin, far = (H * cos + W * sin) >> 12, wide = (W * cos + H * sin) >> 12; // how far it is from the floor to the ceiling, and across, in LEDs
  const led = div(32768, far), half = led >> 1, whole = div(65536, led); // an LED, with 1 << 15 from the floor to the ceiling
  for (let i = 0; i < n; i++) low[i] = foot[i] * 256 + (at[2 * i] >> 12), tilt[i] = (at[2 * i + 1] - at[2 * i]) >> 7, tall[i] = thick[i] * 256 - led, part8[i] = div(65536, tall[i]);
  const A = flat ? W : H, B = flat ? H : W;
  const hx = -div(sin * 2048, far), hy = div(cos * 2048, far), cx = div(cos * 2048, wide), cy = div(sin * 2048, wide); // how much higher and further across the next LED is, to the right and up. The one has 8 bits more than low has, the other 16 more than an LED
  for (let a = 0; a < A; a++) {
    let x = flat ? a : W - 1, y = flat ? 0 : H - 1 - a, h = (W - 1 - x) * -hx + y * hy + ((hy - hx) >> 1), c = x * cx + y * cy + ((cx + cy) >> 1);
    const dh = flat ? hy : -hx, dc = flat ? cy : -cx;
    for (let b = 0, i = 0; b < B; b++, h += dh, c += dc) {
      const q = min(H, c >> 16), up = h >> 8;
      while (i > 0 && up - half < low[i - 1] + ((tilt[i - 1] * q) >> 12) + tall[i - 1]) i--;
      while (i < n && up - half >= low[i] + ((tilt[i] * q) >> 12) + tall[i]) i++;
      let col = 0, cov = 0;
      for (let j = i; j < n && j < i + 2; j++) {
        const e = up - low[j] - ((tilt[j] * q) >> 12), v = min(led, min(e, tall[j] - e) + half);
        if (v <= cov) continue;
        const o = j * (H + 1) + q, u = lit[o], f = u + (((lit[o + H + 1] - u) * ((clip(e, 0, tall[j]) * part8[j]) >> 10)) >> 6);
        cov = v, col = tone[clip(f >> 3, 0, 1023)];
      }
      if (cov < led) { const m = cov * whole; col = (((col & 0xff00ff) * (m >> 8)) >>> 8 & 0xff00ff) | (((col & 0xff00) * (m >> 8)) >>> 8 & 0xff00); }
      display.setPixel(flat ? x : W - 1 - b, H - 1 - (flat ? b : y), col & 255, (col >> 8) & 255, (col >> 16) & 255);
    }
  }
}
