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
// Buttons: K2 tap strikes the floor, or the ceiling
//
// Knob 1: how far the block is cracked. All in one piece at one end, four cracks through it half way, and seven at the other end
// Knob 2: which way the pieces are pulled, and how hard. At one end all of them hang from the ceiling, and their light is violet. From there they let go one after another, the lowest first, and turn green, until all lie on the floor, half way, and then more and more is laid on top until the cracks are hairlines
// Knob 3: the grit. At one end of the knob there is none, the cracks shut tight and the light is even. From there it gets into one crack after another until every crack has some, half way. Past that it rolls to one side, coarser and harder, until the block leans over and the weight goes straight down
// Knob 4: which way down is, from the foot of the panel round to its side. As the block lies down the one next to it comes in along a crack of its own, violet because it is pulled the other way
// Tap K2 and the floor is struck in that same frame, or the ceiling when more of them hang there. A tap that comes right after a blow waits for it to pass, a third of a second at most, and two taps are a second apart. The pieces have weight. What K2 and K3 do to the light starts in that same frame too, and the pieces take part of a second to come after
const W = 64, H = 128, MOST = 10, S = 5, ONE = 1 << 20, TALL = 100; // the panel, the most pieces, the places along a crack where its sides can touch, an LED, and how tall the block is
const { max, min, imul, fround } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256]; // the ends of the four knobs, 256 to one
const HARD = 2200000, NEAR = 1 << 23, WEAR = 4500; // how fast the floor jumps, the 8 LEDs from which the air in a crack begins to bear, and how slowly the grit is crushed
const INK = [[5, 60, 88], [0, 98, 104], [18, 140, 96], [122, 200, 96], [232, 232, 130], [255, 246, 214]]; // from a piece that carries nothing to one that carries all it can, where the weight goes down
const EMBER = [[56, 34, 92], [104, 56, 132], [166, 84, 142], [222, 134, 146], [248, 208, 180], [255, 246, 214]]; // and where it goes up

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, knock: 0, mine: 0, rest: 0, calm: 0, wait: 1700, lies: 1, n: 0, stroke: 0, plate: new Int32Array(8),
    line: new Int32Array((MOST + 1) * (H + 1)), rank: new Int32Array(MOST + 1), spot: new Int32Array(MOST), grit: new Int32Array(MOST), full: new Int32Array(MOST), // of every crack, whether it goes through yet or not. The first is the floor and the last the top
    id: new Int32Array(MOST + 1), light: new Int32Array(MOST), film: new Int32Array(MOST + 1), at: new Int32Array(2 * MOST), go: new Int32Array(2 * MOST), push: new Int32Array(2 * MOST + 2), // of every piece, counted up from the floor
    place: new Int32Array(MOST), pull: new Int32Array(MOST), wide: new Int32Array(MOST), bolt: new Int32Array(MOST + 1), held: new Uint8Array(MOST + 1), off: new Uint8Array(MOST),
    load: new Int32Array((MOST + 1) * S), lit: new Int32Array((MOST + 1) * (H + 1)), mid: new Int32Array(MOST * 33), thin: new Int32Array(MOST * 33), hot: new Int32Array(MOST * 33), top: new Int32Array(MOST * (H + 1)), low: new Int32Array(MOST * (H + 1)), from: new Int32Array(MOST), inv: new Int32Array(MOST), bump: new Int32Array(129), hue: new Int32Array(MOST), tone: new Uint32Array(2048), sin: 0, cos: 4096, seam: new Int32Array(H + 1), sine: new Int32Array(129), cosine: new Int32Array(129),
  };
  for (let i = 0; i <= 128; i++) { // round to the upright in 128, spaced so that the cracks go over the corners of the panel at one pace
    const a = 2 * i, b = 128 - i, c = fround(4096 / fround(Math.sqrt(a * a + b * b))); // in the panel's own precision
    s.sine[i] = Math.floor(fround(fround(a * c) + 0.5)), s.cosine[i] = Math.floor(fround(fround(b * c) + 0.5));
    s.bump[i] = div(102400, 400 + i * i) - 6; // 250 in the middle of a beam and nothing at its edge
  }
  for (let i = 0; i < 1024; i++) {
    const u = min(1279, div(i * 1279 * 1123, 1023 * (i + 100))), a = u >> 8;
    [INK, EMBER].forEach((ink, j) => { for (let z = 0; z < 3; z++) s.tone[1024 * j + i] |= (ink[a][z] + (((ink[a + 1][z] - ink[a][z]) * (u & 255)) >> 8)) << (8 * z); });
  }
  const { line, rank } = s, R = H + 1; // four cracks go right through the block, and five finer ones lie between them
  for (let i = 0; i < R; i++) line[MOST * R + i] = TALL * 128;
  crease(s, 0, 0, 300, 700); // the crack between this block and the next one along
  for (let q = 0; q < R; q++) s.seam[q] = line[q] * 1024, line[q] = 0;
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

function strike(s) { // the floor jumps at whatever lies on it, more at one side than at the other, or the ceiling does when more of them lie there
  const { plate } = s, o = s.k[1] < 240 ? 4 : 0, side = deal(s, 257), hard = (HARD + deal(s, HARD >> 1)) >> (s.lies ? 8 : 9); // half as hard while some are on their way
  s.stroke = 60, s.calm = 0, plate.fill(0);
  plate[o + 2] = (o ? -hard : hard) * (150 + side), plate[o + 3] = (o ? -hard : hard) * (406 - side);
}

function step(s) { // one part in 1500 of a second
  const { at, go, push, pull, wide, place, bolt, load, held, off, light, film, plate } = s, n = s.n, room = (H - TALL) * ONE;
  if (s.stroke && !--s.stroke) plate.fill(0);
  for (let i = 0; i < 6; i += i & 1 ? 3 : 1) plate[i] += plate[i + 2] >> 4;
  push.fill(0), held.fill(0);
  for (let i = 0; i <= n; i++) { // every crack, and the floor and the ceiling too
    const last = i === n, a = 2 * i, open = i && !last ? wide[i] : 0;
    const la = i ? at[a - 2] : plate[0], ra = i ? at[a - 1] : plate[1], lb = last ? room + plate[4] : at[a], rb = last ? room + plate[5] : at[a + 1], l = lb - la, r = rb - ra;
    let all = 0, turn = 0;
    if (l < NEAR + open || r < NEAR + open) {
      const wl = (last ? plate[6] : go[a]) - (i ? go[a - 2] : plate[2]), wr = (last ? plate[7] : go[a + 1]) - (i ? go[a - 1] : plate[3]), dg = (r - l) >> 3, dw = (wr - wl) >> 3;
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
  for (let i = 0; i < n; i++) {
    const a = 2 * i, x = push[a], y = push[a + 1];
    go[a] += (((4 * x - 2 * y) >> 6) * light[i] >> 4) - pull[i] - (go[a] >> 9), go[a + 1] += (((4 * y - 2 * x) >> 6) * light[i] >> 4) - pull[i] - (go[a + 1] >> 9);
    at[a] += go[a] >> 4, at[a + 1] += go[a + 1] >> 4;
  }
}

function pack(s) { // which way every piece is pulled, and the grit as the third knob has it, a quarter of the way later in every next crack
  const { k, n } = s, far = k[1] - 512, hard = 512 + (max(far, -far) >> 2), give = 1024 - max(0, far);
  for (let i = 0; i < n; i++) {
    const down = k[1] > (s.id[i] + s.id[i + 1]) * 24;
    s.pull[i] = (down ? hard : -hard) * 1118 >> 9, s.hue[i] = down ? 0 : 1024;
  }
  if (far > 0) s.pull[n - 1] += (far * clip(s.calm - 900, 0, 1024) * 3 >> 9) * 1118 >> 9; // what is laid on top bears down slowly once they have been struck
  for (let i = 1; i < n; i++) {
    const c = s.id[i], r = s.rank[c], turn = r < 5 ? r * 64 - 64 : r * 51 - 230;
    s.place[i] = k[2] > turn ? 7 : s.spot[c], s.wide[i] = (((s.grit[c] >> 8) * (k[2] > 0 ? 256 + (k[2] >> 1) : clip((k[2] + 256 - turn) * 4, 0, 256))) >> 10) * give;
  }
  return hard;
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
  s.part -= t * 2000, s.wait -= t, s.rest = min(9999, s.rest + t), s.calm = min(9999, s.calm + t);
  if (hand) { // nothing strikes by itself while a hand turns a knob, and the turning stirs up what was crushed
    s.wait = max(s.wait, 900);
    for (let c = 1; c < MOST; c++) s.grit[c] += (s.full[c] - s.grit[c]) >> 3;
  }
  crack(s, 5 + ((k[0] * (k[0] < 0 ? 4 : 3) + 128) >> 8));
  const hard = pack(s);
  if (input && input.btnPressed && input.btnPressed[1] && (s.rest > 1500 || !s.mine)) s.knock = 1; // a tap waits for a blow that came by itself to pass, and there is a second between two taps
  const tap = s.knock && s.rest > 1250;
  if (tap || s.wait <= 0) strike(s), s.wait = 2000 + deal(s, 2600), s.rest = tap ? 0 : 750, s.mine = tap, s.knock = 0;
  s.load.fill(0), s.bolt.fill(0);
  for (let i = 0; i < t; i++) step(s);
  if (t) { // whether all of them are at rest
    let lies = 1;
    for (let i = 0; i < s.n; i++) if (!s.held[s.pull[i] > 0 ? i : i + 1]) lies = 0;
    if (lies && !s.lies) s.wait = max(s.wait, 1000); // the last of them has only just come to rest
    s.lies = lies;
  }
  for (let i = 1; i < s.n; i++) if (s.held[i]) { // the weight crushes the grit
    const c = s.id[i]; s.grit[c] -= div((s.grit[c] >> 10) * t * ((hard * (256 - max(0, k[2]))) >> 8), WEAR);
  }
  spread(s, max(1, t));
  const q = clip(div((k[3] - 16) * 128, 240), 0, 128); // it starts where the knob opens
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
    for (let q = 0; q <= H; q++) { const g = h + ((tilt * q) >> 12); top[p + q] = line[hi + q] + g, low[p + q] = i ? max(line[lo + q] + g, top[p + q - R]) : line[lo + q] + g; } // where two are pressed into each other it is the lower one that shows
    from[i] = low[p + x], inv[i] = div(65536, max(256, top[p + y] - low[p + x]));
  }
}

export function draw(display, params) {
  if (!params.st) setup(params);
  const s = params.st, { seam, lit, tone, sin, cos, n, mid, thin, hot, hue, bump, top, low, from, inv } = s, R = H + 1;
  const flat = cos >= sin, far = (H * cos + W * sin) >> 12, led = div(16384, far), half = led >> 1, whole = div(65536, led); // how far it is from the floor to the ceiling, in LEDs, and an LED with 1 << 14 from the one to the other
  const A = flat ? W : H, B = flat ? H : W;
  const hx = -div(sin * 2048, far), hy = div(cos * 2048, far), cx = cos * 32, cy = sin * 32; // how much higher and further across the next LED is, to the right and up. The one has 9 bits more than a height has, the other 16 more than half an LED
  const base = (128 << 16) + cos * 448; // where the next block starts. It is clear of the panel while this one stands upright
  const glow = (j, o, q, up, turn) => { // the light in piece j, up there and q across
    const u = clip(((up - from[j]) * inv[j]) >> 8, 0, 255), m = 33 * j + (u >> 3), d = q - mid[m], z = (max(d, -d) * thin[m]) >> 8;
    return tone[min((lit[o] + (((lit[o + R] - lit[o]) * u) >> 8) + (z < 128 ? (hot[m] * bump[z]) >> 3 : 0)) >> 4, 1023) + (hue[j] ^ turn)];
  };
  for (let a = 0; a < A; a++) {
    const x = flat ? a : W - 1, y = flat ? 0 : H - 1 - a, dh = flat ? hy : -hx, dc = flat ? cy : -cx;
    let h = (W - 1 - x) * -hx + y * hy + ((hy - hx) >> 1), c = x * cx + y * cy + ((cx + cy) >> 1);
    for (let b = 0, i = 0; b < B; b++, h += dh, c += dc) {
      const d = c - base, e = d - seam[h >> 16], next = e >= 0, near = ((max(e, -e) >> 10) - 96) * led >> 6; // how near the crack between the two is
      const q = clip((next ? d : c) >> 16, 0, H), up = next ? 16384 - led - (h >> 9) : h >> 9; // the next block hangs from where this one lies
      let o = i * R + q, col = 0;
      if (i < n && near >= led && up - low[o] >= led - half && top[o] - led - up >= led - half) col = glow(i, o, q, up, next ? 1024 : 0); // most of them lie well inside the piece the last one lay in
      else {
        while (i > 0 && up + half < top[o - R]) i--, o -= R;
        while (i < n && up + half >= top[o]) i++, o += R;
        let cov = 0, j = i;
        if (i < n) cov = min(led, min(up - low[o], top[o] - led - up) + half);
        if (cov < led && i + 1 < n) {
          const v = min(led, min(up - low[o + R], top[o + R] - led - up) + half);
          if (v > max(0, cov)) cov = v, j++, o += R;
        }
        cov = min(cov, near);
        if (cov > 0) {
          const m = (cov * whole) >> 8;
          col = glow(j, o, q, up, next ? 1024 : 0);
          if (cov < led) col = (((col & 0xff00ff) * m) >>> 8 & 0xff00ff) | (((col & 0xff00) * m) >>> 8 & 0xff00);
        }
      }
      display.setPixel(flat ? x : W - 1 - b, H - 1 - (flat ? b : y), col & 255, (col >> 8) & 255, (col >> 16) & 255);
    }
  }
}
