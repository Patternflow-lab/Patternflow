// ===== Patternflow pattern =====
// Title:   Pick a Colour
// Family:  papermouth
// Fabric:  origami
// Idea:    Two paper fortune tellers, each nearly as wide as the panel. They snap open, one upright and one across, and there are two colours inside; they snap the other way and there are two more. They count two or three or four like that, then one of them opens out flat and holds still with everything inside it showing, and that is the answer. Every time a mouth shuts its colours are changed where nobody can see.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the paper fortune teller of the school yard, also folded as a salt cellar. The sheet is eight stiff right triangles round one point, so where its four tips are says where every other corner has to be, and each frame works that out whole. Pattern round 734
// Round:   734
// ===============================
// @matrix 64x128
// @knobs Open=-1..1, Mouths=1..6, Turn=-1..1, Colour=0..1
// Buttons: K1 tap throws every mouth open flat, both ways at once. For two seconds after that it does nothing.
// Knob 1: Open. At one end the paper opens no more than a crack and the answer only halfway, at the other it never shuts and shows everything it has inside.
// Knob 2: Mouths. How many there are, from one as wide as the panel to six.
// Knob 3: Turn. Turns the paper where it stands, every other one the other way, a sixth of a turn at either end.
// Knob 4: Colour. The ground and the paper on it: white on turquoise, then on violet, then on midnight blue.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 8333, MOST = 6, PAST = 128, ONE = 4096, EYE = 20480, FLAT = 2950, EDGES = 60; // a tick is in microseconds, 120 a second; mouths at most; ticks remembered; one, for the paper, is half the side of the sheet; how far off the eye is; how far open is flat out; and the edges of one mouth
const INKS = [ // each colour in the light and in the shade, where it turns to its neighbour and not to grey
  0xff3c78, 0xc8006e, 0xffd200, 0xff7800,
  0x8a3cff, 0x4a10d0, 0xff7a1e, 0xe02020,
  0x00d060, 0x008878, 0xe0f000, 0x58c800,
  0x2070ff, 0x1818b8, 0xff78b8, 0xd8207c,
];
const SETS = [ // the ground, the shadow on it, the paper in the light and the paper in the shade
  0x00b4c8, 0x006c9c, 0xffffff, 0x8880ff,
  0x8038a8, 0x541478, 0xfffaf0, 0x58c0e8,
  0x182070, 0x080c38, 0xfff6e4, 0x8c80ff,
];
const PAIRS = [0, 1, 6, 7, 0, 2, 4, 7, 2, 3, 4, 1, 6, 3]; // which inks go together, and no ink is in the next pair or in the one three on
const LAY = [ // where each one stands and how much room it has, in LEDs, for one and up to six
  [32, 64, 62],
  [32, 32, 56, 32, 96, 56],
  [23, 22, 43, 41, 64, 43, 23, 106, 43],
  [19, 18, 34, 45, 48, 34, 19, 80, 34, 45, 110, 34],
  [17, 16, 31, 47, 40, 31, 17, 64, 31, 47, 88, 31, 17, 112, 31],
  [16, 22, 30, 48, 22, 30, 16, 64, 30, 48, 64, 30, 16, 106, 30, 48, 106, 30],
];
const LOW = [-256, 256, -256, 0], HIGH = [256, 1536, 256, 256]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const blend = (a, b, t) => ((((a & 0xff00ff) * (256 - t) + (b & 0xff00ff) * t) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - t) + (b & 0xff00) * t) >>> 8) & 0xff00); // red and blue at once, then green
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const over = (a, b) => Math.trunc(a / b);
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const sine = (i) => { const v = i * (2048 - i); return Math.floor((v * 65536) / (5242880 - v)); }; // Bhaskara's, Q14, half a turn in 2048
const ints = (n) => new Int32Array(n);
const ramp = new Uint32Array(9 * 64), tint = new Uint32Array(4); // eight inks and the paper, from shade to light
for (let i = 0; i < 8; i++) for (let j = 0; j < 64; j++) ramp[i * 64 + j] = blend(INKS[i * 2 + 1], INKS[i * 2], (j * 260) >> 6);
const newState = () => ({ acc: 0, tone: -1, first: 1, seed: 0, count: 0, rest: 0, flat: 0, left: 16, more: 0, n: 0, side: 0, q: 0, v: 0, w: 0, u: 0, l: 0, p: 0, a: 0, b: 0, to: 0, who: 0, still: 0, at: 0, k: ints(4), want: ints(4), hq: ints(PAST), hw: ints(PAST), hn: ints(PAST), hl: ints(PAST), ha: ints(PAST), hh: ints(PAST), x: ints(MOST), y: ints(MOST), c: ints(MOST) });
const many = (s) => clip((s.k[1] + 128) >> 8, 1, MOST);
const glide = (d) => d >> 4 || (d > 0 ? 1 : 0);

function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += glide(s.want[i] - s.k[i]);
  s.rest -= s.rest > 0 ? 1 : 0, s.flat -= s.flat > 0 ? 1 : 0;
  if (--s.left <= 0) { // over to the other way. Two to four of these, then the answer
    s.n++, s.still = 0, s.side = s.side > 0 ? -65536 : 65536;
    const h = hash(s.seed + s.count++);
    s.to = (h & 4096 ? 1 : -1) * (40 + (h & 255)) * 64; // and it leans in the hand
    if (--s.more > 0) s.left = 78;
    else s.more = 3 + ((h >>> 8) % 3), s.left = 236, s.who++, s.still = 1;
  }
  s.v += (((s.side - s.q) * 60) >> 11) - ((s.v * 254) >> 10), s.q += s.v; // a spring, so it opens too far and comes back
  s.u += ((((s.flat ? 65536 : 0) - s.w) * 37) >> 11) - ((s.u * 230) >> 10), s.w += s.u;
  s.p += (((s.to - s.l) * 30) >> 11) - ((s.p * 174) >> 10), s.l += s.p;
  s.b += ((((s.still && s.left > 78 ? 65536 : 0) - s.a) * 37) >> 11) - ((s.b * 230) >> 10), s.a += s.b;
  s.at = (s.at + 1) & (PAST - 1), s.hq[s.at] = s.q, s.hw[s.at] = s.w, s.hn[s.at] = s.n, s.hl[s.at] = s.l, s.ha[s.at] = s.a, s.hh[s.at] = s.who;
  const n = many(s), lay = LAY[n - 1];
  for (let i = 0; i < MOST; i++) {
    if (i < n && !s.c[i]) s.x[i] = lay[i * 3] << 8, s.y[i] = lay[i * 3 + 1] << 8; // one more swells up out of nothing
    if (i < n) s.x[i] += glide((lay[i * 3] << 8) - s.x[i]), s.y[i] += glide((lay[i * 3 + 1] << 8) - s.y[i]), s.c[i] += glide((lay[i * 3 + 2] << 8) - s.c[i]);
    else s.c[i] += glide(-s.c[i]);
  }
}
function start(s) { const n = many(s), lay = LAY[n - 1]; for (let i = 0; i < n; i++) s.x[i] = lay[i * 3] << 8, s.y[i] = lay[i * 3 + 1] << 8, s.c[i] = lay[i * 3 + 2] << 8; }
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.first = 0, s.k.set(s.want), s.q = s.side = -65536, s.hq.fill(s.q), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.more = 4 + (hash(s.seed + s.count++) & 1), start(s);
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) s.rest = 260, s.flat = 150, s.left = 240, s.more = 4, s.still = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const LISTS = MOST + 1, HOLDS = MOST * 8, ALL = HOLDS + MOST * EDGES; // the shadows share one list of edges and then every mouth has its own
const from = ints(ALL), till = ints(ALL), across = ints(ALL), slope = ints(ALL), addRB = ints(ALL), addG = ints(ALL); // the lines of samples an edge crosses, where, and what changes there from left to right: red and blue in one number, green and how much is covered in the other
const starts = ints(LISTS * H), after = ints(ALL), live = ints(ALL), size = ints(LISTS), alive = ints(LISTS); // the first edge that begins in each row of LEDs, the one after it, and the edges being crossed now
const px = ints(29), py = ints(29); // the four tips and four middles at the rim, at the edge of the ink and at the edge of the heart, then O, then the four P
const rb = ints(32), ga = ints(32); // the colours of the faces: rim, ink, heart and outside, eight of each
const sumRB = ints(W + 2), sumG = ints(W + 2), row = new Uint32Array(W);
const head = (l) => (l ? HOLDS + (l - 1) * EDGES : 0);

const pack = (r, g, b) => (clip(r >> 7, 0, 255) << 16) | (clip(g >> 7, 0, 255) << 8) | clip(b >> 7, 0, 255);
const dye = (f, c) => { rb[f] = c & 0xff00ff, ga[f] = ((c & 0xff00) << 8) | 1; };
function edge(l, p, q, r, g) { // from corner p to corner q, and what lies to the right of it if it goes up
  if (!r && !g) return;
  if (py[q] > py[p]) { const v = p; p = q, q = v, r = -r, g = -g; }
  let a = (py[q] + 31) >> 6; // the top end is q
  const b = Math.min((py[p] + 31) >> 6, H * 4);
  if (a >= b || b <= 0) return;
  const e = head(l) + size[l], step = over((px[p] - px[q]) * 4096, py[p] - py[q]);
  let x = px[q] * 4096 + step * (a * 64 + 32 - py[q]);
  if (a < 0) x -= step * 64 * a, a = 0;
  from[e] = a, till[e] = b, across[e] = x, slope[e] = step * 64, addRB[e] = r, addG[e] = g;
  const y = l * H + (a >> 2);
  after[e] = starts[y], starts[y] = e, size[l]++;
}
function lay(l, y, dim) { // one row of LEDs of one list, over what is in the row
  const o = head(l), top = y * 4, end = top + 4;
  for (let e = starts[l * H + y]; e >= 0; e = after[e]) live[o + alive[l]++] = e;
  if (!alive[l]) return;
  let lo = W, hi = 0;
  for (let i = 0; i < alive[l]; i++) {
    const e = live[o + i], b = Math.min(till[e], end), at = across[e], g = slope[e], n = at >> 20;
    if (from[e] <= top && b === end && n === (at + g * 3) >> 20 && n >= 0 && n < W) { // steep enough to stay in one LED for all four lines
      const f = ((at & 0xfffff) * 4 + g * 6) >> 15;
      across[e] += g * 4;
      sumRB[n] += addRB[e] * (128 - f), sumRB[n + 1] += addRB[e] * f, sumG[n] += addG[e] * (128 - f), sumG[n + 1] += addG[e] * f;
      if (n < lo) lo = n;
      if (n > hi) hi = n;
    } else for (let j = Math.max(from[e], top); j < b; j++) { // 32nds of an LED
      const x = clip(across[e] >> 15, 0, W * 32), k = x >> 5, f = x & 31;
      across[e] += slope[e];
      sumRB[k] += addRB[e] * (32 - f), sumRB[k + 1] += addRB[e] * f, sumG[k] += addG[e] * (32 - f), sumG[k + 1] += addG[e] * f;
      if (k < lo) lo = k;
      if (k > hi) hi = k;
    }
    if (till[e] <= end) live[o + i--] = live[o + --alive[l]];
  }
  let v = 0, u = 0;
  const stop = Math.min(hi + 2, W), same = (q) => q < stop && !sumRB[q] && !sumG[q];
  for (let q = lo; q < stop;) { // a run of LEDs of one colour, up to the next that an edge crosses
    let w, red, green, blue;
    v = (v + sumRB[q]) | 0, u = (u + sumG[q]) | 0, sumRB[q] = sumG[q] = 0;
    if (l) w = (u << 16) >> 16, blue = (v << 16) >> 16, red = (v - blue) >> 16, green = (u - w) >> 16;
    else w = clip(u, 0, 128), red = ((dim >> 16) & 255) * w, green = ((dim >> 8) & 255) * w, blue = (dim & 255) * w; // two shadows are no darker than one
    if (w >= 128) { const c = pack(red, green, blue); do row[q++] = c; while (same(q)); }
    else if (w > 0) { // an edge of the paper, and what is under it
      const t = 128 - w;
      do { const under = row[q]; row[q++] = pack(((under >> 16) & 255) * t + red, ((under >> 8) & 255) * t + green, (under & 255) * t + blue); } while (same(q));
    } else do q++; while (same(q));
  }
  sumRB[W] = sumRB[W + 1] = sumG[W] = sumG[W + 1] = 0;
}

export function draw(display, params) {
  const s = params.st, { k } = s;
  const reach = k[0] < 0 ? 2703 + ((k[0] * 1800) >> 8) : 2703 - ((k[0] * 1700) >> 8), least = k[0] < 0 ? 287 + ((k[0] * 40) >> 8) : 287 + ((k[0] * 1760) >> 8), most = k[0] < 0 ? 256 + ((k[0] * 140) >> 8) : 256; // how far a mouth opens, how far it is open when it is shut, and how much of flat out the answer is
  if (s.tone !== k[3]) { // the ground and the paper change together
    s.tone = k[3];
    const t = Math.min(511, k[3] * 2), g = (t >> 8) * 4;
    for (let i = 0; i < 4; i++) tint[i] = blend(SETS[g + i], SETS[g + 4 + i], t & 255);
    for (let j = 0; j < 64; j++) ramp[512 + j] = blend(tint[3], tint[2], (j * 260) >> 6);
  }
  const ground = tint[0], dim = tint[1];
  size.fill(0), alive.fill(0), starts.fill(-1);
  for (let i = 0; i < MOST; i++) {
    const cell = s.c[i], cx = s.x[i], cy = s.y[i]; // 256ths of an LED
    if (cell < 512) continue;
    const odd = i & 1, h = (s.at - i * 9) & (PAST - 1), q = odd ? s.hq[h] : -s.hq[h], n = s.hn[h], w = Math.max(s.hw[h], (i + s.hh[h]) & 1 ? (s.ha[h] * most) >> 8 : 0); // each is a little behind the one before
    const turn = (odd ? -1 : 1) * (((k[2] * 683) >> 8) + (s.hl[h] >> 6)), co = sine(1024 + Math.abs(turn)), ss = turn < 0 ? -sine(-turn) : sine(turn), big = (cell * (140 - ((w * 18) >> 16) + (k[0] < 0 ? (k[0] * (65536 - w)) >> 19 : 0))) >> 8;
    let X = least + (q > 0 ? (reach * q) >> 16 : 0), Y = least + (q < 0 ? (reach * -q) >> 16 : 0);
    X = clip(X + (((FLAT - X) * w) >> 16), 82, 3604), Y = clip(Y + (((FLAT - Y) * w) >> 16), 82, 3604);
    // a quarter of the sheet: its middle O is at nought, its tip C is at X, Y, Z, and the middles of its two sides are one away from both
    const Z = root(33554432 - X * X - Y * Y), rx = 33554432 - Y * Y, ry = 33554432 - X * X, sx = root(rx - 16777216), sy = root(ry - 16777216);
    const ax = over(X * ONE + Z * sx, rx >> 12), az = over(Z * ONE - X * sx, rx >> 12), bv = over(Y * ONE + Z * sy, ry >> 12), bz = over(Z * ONE - Y * sy, ry >> 12);
    // the flap outside is the same quarter seen in a mirror that stands on C and those two
    const ex = ax - X, ez = az - Z, gy = bv - Y, gz = bz - Z;
    const nx = (-Y * gz - ez * gy) >> 12, ny = (-ez * X - ex * gz) >> 12, nz = (ex * gy - Y * X) >> 12;
    const far = over((nx * X + ny * Y + nz * Z) * 2, (nx * nx + ny * ny + nz * nz) >> 12), Px = (nx * far) >> 12, Py = (ny * far) >> 12, Pz = (nz * far) >> 12;
    // onto the panel
    const put = (p, x, y, z) => { const e = over(EYE * ONE, EYE - z), u = (x * e) >> 12, v = (y * e) >> 12; px[p] = cx + ((((u * co - v * ss) >> 14) * big) >> 12), py[p] = cy + ((((u * ss + v * co) >> 14) * big) >> 12); };
    for (let c = 0; c < 4; c++) put(c, c & 1 ? -X : X, c & 2 ? -Y : Y, Z), put(25 + c, c & 1 ? -Px : Px, c & 2 ? -Py : Py, Pz);
    put(4, ax, 0, az), put(5, -ax, 0, az), put(6, 0, bv, bz), put(7, 0, -bv, bz);
    px[24] = cx, py[24] = cy;
    for (let p = 0; p < 8; p++) px[8 + p] = cx + (((px[p] - cx) * 222) >> 8), py[8 + p] = cy + (((py[p] - cy) * 222) >> 8), px[16 + p] = cx + (((px[p] - cx) * 120) >> 8), py[16 + p] = cy + (((py[p] - cy) * 120) >> 8);
    // the lamp is up and to the left, turned back by as much as the paper is turned
    const lx = (-1720 * co - 2540 * ss) >> 14, ly = (1720 * ss - 2540 * co) >> 14, lz = 2703;
    const face = (x, y, z) => (z < 0 ? [-x, -y, -z] : [x, y, z]);
    const [ux, uy, uz] = face((Y * az) >> 12, (Z * ax - X * az) >> 12, (-Y * ax) >> 12), [vx, vy, vz] = face((Y * bz - Z * bv) >> 12, (-X * bz) >> 12, (X * bv) >> 12);
    const wx = Px - X, wy = Py - Y, wz = Pz - Z;
    const [ox, oy, oz] = face((-Y * wz - ez * wy) >> 12, (ez * wx - ex * wz) >> 12, (ex * wy + Y * wx) >> 12), [qx, qy, qz] = face((gy * wz - gz * wy) >> 12, (gz * wx + X * wz) >> 12, (-X * wy - gy * wx) >> 12);
    const base = i * 3 + 7, wide = (((n + odd) & ~1) - odd + base) % 7, tall = (((n + 1 - odd) & ~1) - 1 + odd + base) % 7; // upright shows one set of four and across shows the other, so each is changed while the paper hides it
    for (let c = 0; c < 4; c++) for (let g = 0; g < 2; g++) {
      const e = c * 2 + g, hx = c & 1 ? -lx : lx, hy = c & 2 ? -ly : ly, pair = c === 0 || c === 3 ? 1 : -1, M = g ? 6 + (c >> 1) : 4 + (c & 1), P = 25 + c;
      const lit = clip((((((g ? vx * hx + vy * hy + vz * lz : ux * hx + uy * hy + uz * lz) >> 12) - 205) * 345) >> 12), 0, 256), dull = clip((((((g ? qx * hx + qy * hy + qz * lz : ox * hx + oy * hy + oz * lz) >> 12) - 205) * 320) >> 12), 0, 255);
      const t = PAIRS[(g ? wide : tall) * 2 + (pair > 0 ? 0 : 1)] * 64;
      dye(e, ramp[512 + (Math.min(255, 150 + (lit >> 1)) >> 2)]), dye(8 + e, ramp[t + (Math.min(255, 150 + ((lit * 110) >> 8)) >> 2)]), dye(16 + e, ramp[t + ((lit * 100) >> 10)]);
      const front = ((px[M] - px[c]) * (py[P] - py[c]) - (py[M] - py[c]) * (px[P] - px[c])) * (g ? -pair : pair) > 0; // is this face of the outside in sight, or underneath
      if (front) dye(24 + e, ramp[512 + (dull >> 2)]);
      else rb[24 + e] = ga[24 + e] = 0;
    }
    const l = 1 + i;
    for (let r = 0; r < 24; r += 8) {
      const past = r ? r - 8 : 24, join = (p, a, b, sign) => edge(l, r < 16 ? r + 8 + p : 24, r + p, (rb[r + a] - rb[r + b]) * sign, (ga[r + a] - ga[r + b]) * sign);
      for (let c = 0; c < 4; c++) {
        const pair = c === 0 || c === 3 ? 1 : -1, a = c * 2, b = a + 1;
        join(c, b, a, pair);
        edge(l, r + 4 + (c & 1), r + c, (rb[r + a] - rb[past + a]) * pair, (ga[r + a] - ga[past + a]) * pair);
        edge(l, r + c, r + 6 + (c >> 1), (rb[r + b] - rb[past + b]) * pair, (ga[r + b] - ga[past + b]) * pair);
      }
      join(4, 0, 4, 1), join(5, 2, 6, -1), join(6, 1, 3, -1), join(7, 5, 7, 1);
    }
    for (let c = 0; c < 4; c++) {
      const pair = c === 0 || c === 3 ? 1 : -1, a = 24 + c * 2, b = a + 1;
      edge(l, 4 + (c & 1), 25 + c, rb[a] * pair, ga[a] * pair), edge(l, 25 + c, 6 + (c >> 1), rb[b] * pair, ga[b] * pair), edge(l, 25 + c, c, (rb[a] - rb[b]) * pair, (ga[a] - ga[b]) * pair);
    }
    // the shadow is the outline, lower and to the right
    const drop = (cell * 33) >> 8, slip = (drop * 154) >> 8;
    for (let c = 0; c < 4; c++) if (!ga[24 + c * 2] && !ga[25 + c * 2]) px[25 + c] = px[c], py[25 + c] = py[c];
    for (let p = 0; p < 29; p++) px[p] += slip, py[p] += drop;
    for (let c = 0; c < 4; c++) { const pair = c === 0 || c === 3 ? 1 : -1; edge(0, 4 + (c & 1), 25 + c, 0, pair), edge(0, 25 + c, 6 + (c >> 1), 0, pair); }
  }
  for (let y = 0; y < H; y++) {
    row.fill(ground);
    for (let l = 0; l < LISTS; l++) if (size[l]) lay(l, y, dim);
    for (let x = 0; x < W; x++) display.setPixel(x, y, row[x] >> 16, (row[x] >> 8) & 255, row[x] & 255);
  }
}
