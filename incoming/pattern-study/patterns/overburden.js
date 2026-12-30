// ===== Patternflow pattern =====
// Title:   Overburden
// Family:  overburden
// Idea:    A block is cracked through and there is grit in the cracks. Weight gets over a crack only where something touches, so it comes down the block from one piece of grit to the next, and an LED is as bright as the weight that goes through it there. As the grit is crushed the cracks close and the light spreads out along them. Every few seconds something strikes the floor from under it. The blow goes up through the block as one sheet of light, the pieces fly apart in the dark, and when they come down the grit has rolled and the weight finds itself another way
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 795, sheet 797. Overburden is the rock that lies on top of a seam and presses on it. Clear models under load were first read by their light by Coker and Filon (A Treatise on Photo-elasticity, 1931). From memory
// Round:   797
// ===============================
// @matrix 64x128
// @knobs Cracks=-1..1, Pull=0..4, Grit=-1..1, Lie=0..1
// Buttons: K2 tap strikes the floor
//
// Knob 1: how far the block is cracked. All in one piece at one end, four cracks through it half way, and seven at the other end
// Knob 2: how hard the pieces are pulled down. At one end nothing weighs anything and they hang in the dark, and at the other they are pressed together until the cracks are hairlines
// Knob 3: the grit. At one end of the knob there is none, the cracks shut tight and the light is even. From there it gets into one crack after another until all have it, half way, and then it rolls to the same side in one after another, coarser and harder, until the block leans over and the weight goes straight down
// Knob 4: which way down is, from the foot of the panel round to its side
// Tap K2 and the floor is struck in that same frame. The pieces have weight. What K2 and K3 do to the light starts in that same frame too, and the pieces take part of a second to come after
const W = 64, H = 128, MOST = 10, S = 5, ONE = 1 << 20, TALL = 100; // the panel, the most pieces, the places along a crack where its sides can touch, an LED, and how tall the block is
const { max, min, imul, fround } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const HARD = 2200000, NEAR = 1 << 23, WEAR = 4500; // how fast the floor jumps, the 8 LEDs from which the air in a crack begins to bear, and how slowly the grit is crushed
const INK = [[5, 60, 88], [0, 98, 104], [18, 140, 96], [122, 200, 96], [232, 232, 130], [255, 246, 214]]; // from a piece that carries nothing to one that carries all it can

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, rest: 0, wait: 1700, lies: 1, n: 0, stroke: 0, floor: new Int32Array(4),
    line: new Int32Array((MOST + 1) * (H + 1)), rank: new Int32Array(MOST + 1), spot: new Int32Array(MOST), grit: new Int32Array(MOST), full: new Int32Array(MOST), // of every crack, whether it goes through yet or not. The first is the floor and the last the top
    id: new Int32Array(MOST + 1), light: new Int32Array(MOST), film: new Int32Array(MOST + 1), at: new Int32Array(2 * MOST), go: new Int32Array(2 * MOST), push: new Int32Array(2 * MOST + 2), // of every piece, counted up from the floor
    place: new Int32Array(MOST), wide: new Int32Array(MOST), bolt: new Int32Array(MOST + 1), held: new Uint8Array(MOST + 1), off: new Uint8Array(MOST),
    load: new Int32Array((MOST + 1) * S), lit: new Int32Array((MOST + 1) * (H + 1)), mid: new Int32Array(MOST * 33), thin: new Int32Array(MOST * 33), hot: new Int32Array(MOST * 33), top: new Int32Array(MOST * (H + 1)), low: new Int32Array(MOST * (H + 1)), from: new Int32Array(MOST), inv: new Int32Array(MOST), bump: new Int32Array(129), tone: new Uint32Array(1024), sin: 0, cos: 4096, sine: new Int32Array(129), cosine: new Int32Array(129),
  };
  for (let i = 0; i <= 128; i++) { // round to the upright in 128, spaced so that the cracks go over the corners of the panel at one pace
    const a = 2 * i, b = 128 - i, c = fround(4096 / fround(Math.sqrt(a * a + b * b))); // in the panel's own precision
    s.sine[i] = Math.floor(fround(fround(a * c) + 0.5)), s.cosine[i] = Math.floor(fround(fround(b * c) + 0.5));
    s.bump[i] = div(102400, 400 + i * i) - 6; // 250 in the middle of a beam and nothing at its edge
  }
  for (let i = 0; i < 1024; i++) {
    const u = min(1279, div(i * 1279 * 1123, 1023 * (i + 100))), a = u >> 8;
    for (let z = 0; z < 3; z++) s.tone[i] |= (INK[a][z] + (((INK[a + 1][z] - INK[a][z]) * (u & 255)) >> 8)) << (8 * z);
  }
  const { line, rank } = s, R = H + 1; // four cracks go right through the block, and five finer ones lie between them
  for (let i = 0; i < R; i++) line[MOST * R + i] = TALL * 128;
  for (let i = 1; i < 5; i++) crease(s, 2 * i, 2560 * i, 160, 700);
  for (let i = 1; i < MOST; i += 2) {
    crease(s, i, 128, 10, 40);
    for (let q = 0; q < R; q++) { const a = line[(i - 1) * R + q]; line[i * R + q] = a + (((line[(i + 1) * R + q] - a) * line[i * R + q]) >> 8); }
  }
  for (let i = 1; i < 5; i++) rank[2 * i] = i; // in what order they open, the four first
  for (let i = 0; i < 5; i++) rank[2 * i + 1] = i + 5;
  for (let i = 4; i > 1; i--) { const j = 1 + deal(s, i), t = rank[2 * i]; rank[2 * i] = rank[2 * j], rank[2 * j] = t; }
  for (let i = 4; i > 0; i--) { const j = deal(s, i + 1), t = rank[2 * i + 1]; rank[2 * i + 1] = rank[2 * j + 1], rank[2 * j + 1] = t; }
  for (let i = 0; i < MOST; i++) fill(s, i);
  crack(s, 5);
  for (let i = 0; i < 10; i++) s.at[i] = (i >> 1) * div((H - TALL) * ONE, 5); // they start out apart, evenly
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 65535) * n) >>> 16; }; // chance, from 0 to n - 1

function crease(s, i, mid, low, more) { // a crack runs nearly straight for a while and then steps up or down
  const { line } = s, o = i * (H + 1);
  let side = deal(s, 2) * 2 - 1, x = 0, a = mid + side * (low + deal(s, more));
  for (let j = 0; j < 7; j++) {
    const step = j & 1, y = min(H, x + (step ? 6 + deal(s, 9) : 14 + deal(s, 40)));
    if (step) side = -side;
    const b = mid + side * (low + deal(s, more));
    for (let q = x; q <= y; q++) line[o + q] = a + div((b - a) * (q - x), max(1, y - x));
    x = y, a = b;
  }
  for (; x < H; x++) line[o + x + 1] = a;
}

function fill(s, i) { // the grit in a crack rolls to another place along it
  s.spot[i] = 1 + deal(s, 3) + 4 * deal(s, 2), s.grit[i] = s.full[i] = (3 + deal(s, 8)) * ONE;
}

function crack(s, n) { // which of the cracks go through. A crack more leaves everything where it is, and one less joins two pieces that then move as one
  const { rank, id, light, film, at, go } = s, was = s.n, A = new Int32Array(2 * MOST), G = new Int32Array(2 * MOST);
  if (was === n) return;
  for (let j = 0, i = 0; j < MOST; j++) { // what every layer between two cracks was doing
    while (i + 1 < was && id[i + 1] <= j) i++;
    for (let z = 0; z < 2; z++) A[2 * j + z] = at[2 * i + z], G[2 * j + z] = go[2 * i + z];
  }
  s.n = n;
  for (let j = 0, i = 0; j < MOST; j++) {
    if (!j || rank[j] < n) id[i++] = j;
    if (was && rank[j] >= was) s.grit[j] >>= 2; // there is not much in it yet
  }
  id[n] = MOST;
  for (let i = 0; i <= n; i++) film[i] = max(8, 4 * min(i ? id[i] - id[i - 1] : MOST, i < n ? id[i + 1] - id[i] : MOST)); // a thicker one drives out more air
  for (let i = 0; i < n; i++) {
    const m = id[i + 1] - id[i];
    light[i] = div(717, m);
    for (let z = 0; z < 2; z++) {
      let a = 0, g = 0;
      for (let j = id[i]; j < id[i + 1]; j++) a += A[2 * j + z] >> 4, g += G[2 * j + z] >> 4;
      at[2 * i + z] = div(a, m) * 16, go[2 * i + z] = div(g, m) * 16;
    }
  }
}

function strike(s) { // the floor jumps at whatever lies on it, more at one side than at the other
  const calm = s.k[1] < 200, side = deal(s, 257), hard = (HARD + deal(s, HARD >> 1)) >> (calm ? 9 : 8);
  s.stroke = 60, s.floor.fill(0);
  s.floor[2] = hard * (150 + side), s.floor[3] = hard * (406 - side);
  if (calm) for (let i = 0; i < 2 * s.n; i++) s.go[i] += (deal(s, HARD) - (HARD >> 1)) >> 1; // with next to no pull few of them lie on it, and the air takes the blow to the rest
}

function step(s, pull) { // one part in 1500 of a second
  const { at, go, push, wide, place, bolt, load, held, off, light, film, floor } = s, n = s.n, room = (H - TALL) * ONE, free = min(64, 4 + (pull >> 4));
  if (s.stroke && !--s.stroke) floor.fill(0);
  floor[0] += floor[2] >> 4, floor[1] += floor[3] >> 4;
  push.fill(0), held.fill(0);
  for (let i = 0; i <= n; i++) { // every crack, and the floor and the ceiling too
    const last = i === n, a = 2 * i, open = i && !last ? wide[i] : 0;
    const la = i ? at[a - 2] : floor[0], ra = i ? at[a - 1] : floor[1], lb = last ? room : at[a], rb = last ? room : at[a + 1], l = lb - la, r = rb - ra;
    let all = 0, turn = 0;
    if (l < NEAR + open || r < NEAR + open) {
      const wl = (last ? 0 : go[a]) - (i ? go[a - 2] : floor[2]), wr = (last ? 0 : go[a + 1]) - (i ? go[a - 1] : floor[3]), dg = (r - l) >> 3, dw = (wr - wl) >> 3;
      for (let j = 0, g = l, w = wl; j <= 8; j += 2, g += 2 * dg, w += 2 * dw) if (g < NEAR) { // the sides push back where they are pressed together, and the air has to be driven out first
        const q = 64 - (max(g, 0) >> 17), f = (max(0, -g) >> 6) - (((w >> 7) * ((q * q * film[i]) >> 9)) >> 5);
        if (f > 0) all += f, turn += f * j, load[i * S + (j >> 1)] += f;
      }
      if (open) { // the grit gives, more the more lies on it
        const j = place[i], p = open - l - dg * j, f = (p >> 9) - ((wl + dw * j) >> 7);
        if (p > 0 && f > 0) all += f, turn += f * j, bolt[i] += f;
      }
    }
    if (!all) {
      if (i && !last && !off[i] && l > 2 * ONE && r > 2 * ONE) off[i] = 1, fill(s, s.id[i]); // once a crack is open all the way across
      continue;
    }
    turn >>= 3, all -= turn;
    if (!last) push[a] += all, push[a + 1] += turn, off[i] = 0;
    if (i) push[a - 2] -= all, push[a - 1] -= turn;
    held[i] = 1;
  }
  for (let i = 0, on = 1; i < n; i++) { if (!held[i]) on = 0; held[i] = on; } // which of them lie on the floor, one on the other
  for (let i = 0; i < n; i++) {
    const a = 2 * i, x = push[a], y = push[a + 1];
    go[a] += (((4 * x - 2 * y) >> 6) * light[i] >> 4) - pull - (((go[a] >> 9) * free) >> 6), go[a + 1] += (((4 * y - 2 * x) >> 6) * light[i] >> 4) - pull - (((go[a + 1] >> 9) * free) >> 6);
    at[a] += go[a] >> 4, at[a + 1] += go[a + 1] >> 4;
  }
}

function pack(s) { // the grit as the third knob has it, a fifth of the way later in every next crack
  const k = s.k[2], give = min(1024, 1536 - s.k[1]);
  for (let i = 1; i < s.n; i++) {
    const c = s.id[i], r = s.rank[c], turn = r < 5 ? r * 51 : r * 51 - 230;
    s.place[i] = k > turn ? 7 : s.spot[c], s.wide[i] = (((s.grit[c] >> 8) * (k > 0 ? 256 + (k >> 1) : clip((k + 256 - turn) * 5, 0, 256))) >> 10) * give;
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
  if (hand) { // nothing strikes by itself while a hand turns a knob, and the turning stirs up what was crushed
    s.wait = max(s.wait, 900);
    for (let c = 1; c < MOST; c++) s.grit[c] += (s.full[c] - s.grit[c]) >> 3;
  }
  crack(s, 5 + ((k[0] * (k[0] < 0 ? 4 : 3) + 128) >> 8)), pack(s);
  const tap = input && input.btnPressed && input.btnPressed[1] && s.rest > 1000;
  if (tap || s.wait <= 0) strike(s), s.wait = k[1] < 200 ? 1200 + deal(s, 1000) : 2000 + deal(s, 2600), s.rest = tap ? 0 : 600;
  s.load.fill(0), s.bolt.fill(0);
  for (let i = 0; i < t; i++) step(s, (k[1] * 1118) >> 9);
  if (t) {
    const lies = s.held[s.n - 1];
    if (lies && !s.lies && k[1] > 99) s.wait = max(s.wait, 1000); // the last of them has only just come down
    s.lies = lies;
  }
  for (let i = 1; i < s.n; i++) if (s.held[i]) { // the weight crushes the grit
    const c = s.id[i]; s.grit[c] -= div((s.grit[c] >> 10) * t * ((k[1] * (256 - max(0, k[2]))) >> 8), WEAR);
  }
  spread(s, max(1, t));
  const q = clip(div((k[3] - 24) * 128, 232), 0, 128); // a little of the knob goes by before it starts
  s.sin = s.sine[q], s.cos = s.cosine[q];
}

function spread(s, t) { // from the 5 places to every LED across
  const { at, line, id, load, lit, bolt, place, top, low, from, inv, n } = s, R = H + 1;
  for (let i = 0; i <= n; i++) {
    const o = i * S, p = i * R;
    for (let j = 0; j < H; j += 32) for (let m = 0, u = min(32767, div(load[o + (j >> 5)], 2 * t)), v = min(32767, div(load[o + (j >> 5) + 1], 2 * t)) - u; m <= 32; m++) lit[p + j + m] = u + ((v * m) >> 5);
  }
  for (let i = 0; i < n; i++) { // the light of the grit goes through a piece as a beam, from where it lies under it to where it lies on top of it
    const a = i ? div(bolt[i], t) : 0, b = i + 1 < n ? div(bolt[i + 1], t) : 0, x = a > 0 ? place[i] * 16 : i + 1 < n ? place[i + 1] * 16 : 64, y = b > 0 ? place[i + 1] * 16 : x, v = a > 0 ? 24 : 96, w = b > 0 ? 24 : 96;
    for (let j = 0; j <= 32; j++) {
      const o = 33 * i + j, wd = v + (((w - v) * j) >> 5) + ((j * (32 - j)) >> 4);
      s.mid[o] = x + (((y - x) * j) >> 5), s.thin[o] = div(32768, wd), s.hot[o] = min(4095, div(a + (((b - a) * j) >> 5), wd));
    }
    const p = i * R, lo = id[i] * R, hi = id[i + 1] * R, h = at[2 * i] >> 13, tilt = (at[2 * i + 1] - at[2 * i]) >> 8;
    for (let q = 0; q <= H; q++) { const g = h + ((tilt * q) >> 12); low[p + q] = line[lo + q] + g, top[p + q] = line[hi + q] + g; }
    from[i] = low[p + x], inv[i] = div(65536, max(256, top[p + y] - low[p + x]));
  }
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { lit, tone, sin, cos, n, mid, thin, hot, bump, top, low, from, inv } = s, R = H + 1;
  const flat = cos >= sin, far = (H * cos + W * sin) >> 12, wide = (W * cos + H * sin) >> 12; // how far it is from the floor to the ceiling, and across, in LEDs
  const led = div(16384, far), half = led >> 1, whole = div(65536, led); // an LED, with 1 << 14 from the floor to the ceiling
  const A = flat ? W : H, B = flat ? H : W;
  const hx = -div(sin * 2048, far), hy = div(cos * 2048, far), cx = div(cos * 2048, wide), cy = div(sin * 2048, wide); // how much higher and further across the next LED is, to the right and up. The one has 9 bits more than a height has, the other 16 more than one of the 128 parts across
  for (let a = 0; a < A; a++) {
    let x = flat ? a : W - 1, y = flat ? 0 : H - 1 - a, h = (W - 1 - x) * -hx + y * hy + ((hy - hx) >> 1), c = x * cx + y * cy + ((cx + cy) >> 1);
    const dh = flat ? hy : -hx, dc = flat ? cy : -cx;
    for (let b = 0, i = 0; b < B; b++, h += dh, c += dc) {
      const q = min(H, c >> 16), up = h >> 9;
      while (i > 0 && up + half < top[(i - 1) * R + q]) i--;
      while (i < n && up + half >= top[i * R + q]) i++;
      let col = 0, cov = 0;
      for (let j = i, o = i * R + q; j < n && j < i + 2 && cov < led; j++, o += R) {
        const v = min(led, min(up - low[o], top[o] - led - up) + half);
        if (v <= cov) continue;
        const u = clip(((up - from[j]) * inv[j]) >> 8, 0, 255), m = 33 * j + (u >> 3), d = q - mid[m], z = (max(d, -d) * thin[m]) >> 8;
        let f = lit[o] + (((lit[o + R] - lit[o]) * u) >> 8);
        if (z < 128) f += (hot[m] * bump[z]) >> 3;
        cov = v, col = tone[clip(f >> 4, 0, 1023)];
      }
      if (cov < led) { const m = cov * whole; col = (((col & 0xff00ff) * (m >> 8)) >>> 8 & 0xff00ff) | (((col & 0xff00) * (m >> 8)) >>> 8 & 0xff00); }
      display.setPixel(flat ? x : W - 1 - b, H - 1 - (flat ? b : y), col & 255, (col >> 8) & 255, (col >> 16) & 255);
    }
  }
}
