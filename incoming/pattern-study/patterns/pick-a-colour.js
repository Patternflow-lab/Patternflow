// ===== Patternflow pattern =====
// Title:   Pick a Colour
// Family:  papermouth
// Fabric:  origami
// Idea:    Two paper fortune tellers as wide as the panel, white and shut. They snap open, one upright and one across, and there is a colour inside; they snap the other way and there is another. They count three or four or five like that, then one of them opens out flat and holds still, all eight colours showing, and that is the answer. Every time a mouth shuts its colours are changed where nobody can see.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the paper fortune teller of the school yard, also folded as a salt cellar. The sheet is eight stiff right triangles round one point, so where its four tips are says where every other corner has to be, and each frame works that out whole. Pattern round 734
// Round:   734
// ===============================
// @matrix 64x128
// @knobs Open=-1..1, Mouths=1..6, Turn=-1..1, Colour=0..1
// Buttons: K1 tap throws every mouth open flat, both ways at once. For two seconds after that it does nothing.
// Knob 1: Open. At one end the paper stays shut but for a crack, at the other it never shuts and shows everything it has inside.
// Knob 2: Mouths. How many there are, from one bigger than the panel to six.
// Knob 3: Turn. Turns the paper where it stands, every other one the other way, an eighth of a turn at either end.
// Knob 4: Colour. The ground and the paper on it: white on turquoise, then pink on blue, then ice on crimson.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 8333, MOST = 6, PAST = 128, ONE = 4096, EYE = 20480, FLAT = 2950; // a tick is in microseconds, 120 a second; mouths at most; ticks remembered; one, for the paper, is half the side of the sheet; how far off the eye is; and how far open is flat out
const INKS = [ // each colour in the light and in the shade, where it turns to its neighbour and not to grey. Two and two go together
  0xff3c78, 0xc8006e, 0xffd200, 0xff7800,
  0x8a3cff, 0x4a10d0, 0xff7a1e, 0xe02020,
  0x00d060, 0x008878, 0xe0f000, 0x58c800,
  0x2070ff, 0x1818b8, 0xff78b8, 0xd8207c,
];
const SETS = [ // the ground, the shadow on it, the paper in the light and the paper in the shade
  0x00b4c8, 0x006c9c, 0xffffff, 0x8880ff,
  0x1050f0, 0x1020a0, 0xffdcf0, 0xff60a8,
  0xf02058, 0x98104c, 0xe0fcff, 0x40a8ff,
];
const LAY = [ // where each one stands and how much room it has, in LEDs, for one and up to six
  [32, 64, 92],
  [32, 33, 59, 32, 95, 59],
  [31, 36, 62, 18, 88, 34, 46, 108, 34],
  [21, 20, 38, 43, 49, 38, 21, 79, 38, 43, 108, 38],
  [32, 64, 50, 15, 20, 30, 49, 20, 30, 15, 108, 30, 49, 108, 30],
  [16, 22, 32, 48, 22, 32, 16, 64, 32, 48, 64, 32, 16, 106, 32, 48, 106, 32],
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
const newState = () => ({ acc: 0, tone: -1, first: 1, seed: 0, count: 0, rest: 0, flat: 0, left: 16, more: 0, n: 0, side: 0, q: 0, v: 0, w: 0, u: 0, l: 0, p: 0, a: 0, b: 0, to: 0, who: 0, at: 0, k: ints(4), want: ints(4), hq: ints(PAST), hw: ints(PAST), hn: ints(PAST), hl: ints(PAST), ha: ints(PAST), hh: ints(PAST), x: ints(MOST), y: ints(MOST), c: ints(MOST) });
const many = (s) => clip((s.k[1] + 128) >> 8, 1, MOST);
const glide = (d) => d >> 4 || (d > 0 ? 1 : 0);

function step(s) {
  for (let i = 0; i < 4; i++) s.k[i] += glide(s.want[i] - s.k[i]);
  s.rest -= s.rest > 0 ? 1 : 0, s.flat -= s.flat > 0 ? 1 : 0;
  if (--s.left <= 0) { // over to the other way. Three to five of these, then the answer
    s.n++, s.side = s.side > 0 ? -65536 : 65536;
    const h = hash(s.seed + s.count++);
    s.to = (s.side > 0 ? 1 : -1) * (70 + (h & 127)) * 64; // and it leans in the hand
    if (--s.more > 0) s.left = 78;
    else s.more = 4 + ((h >>> 8) % 3), s.left = 236, s.who++;
  }
  s.v += (((s.side - s.q) * 60) >> 11) - ((s.v * 254) >> 10), s.q += s.v; // a spring, so it opens too far and comes back
  s.u += ((((s.flat ? 65536 : 0) - s.w) * 37) >> 11) - ((s.u * 230) >> 10), s.w += s.u;
  s.p += (((s.to - s.l) * 30) >> 11) - ((s.p * 174) >> 10), s.l += s.p;
  s.b += ((((s.left > 78 && !s.flat && s.who ? 65536 : 0) - s.a) * 37) >> 11) - ((s.b * 230) >> 10), s.a += s.b;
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
  if (s.first) s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.more = 4 + (hash(s.seed + s.count++) & 1), start(s);
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) s.rest = 260, s.flat = 150, s.left = 240, s.more = 4;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

const TRIS = MOST * 24, tx = ints(TRIS), ty = ints(TRIS), mx_ = ints(TRIS), my_ = ints(TRIS), by = ints(TRIS), sl = ints(TRIS), sa = ints(TRIS), sb = ints(TRIS); // a triangle from its top corner down: the top, the middle one, how low it goes, and three slopes
const ink = ints(MOST * 16), f0 = ints(MOST * 16), fx = ints(MOST * 16), fy = ints(MOST * 16); // a face's colour, and how lit it is across the panel
const top = ints(MOST * 2), low = ints(MOST * 2);
const px = ints(13), py = ints(13); // O, then C and P four times over, then Mx and My twice
const line = [new Uint8Array(W * 4), new Uint8Array(W * 4), new Uint8Array(W * 4), new Uint8Array(W * 4)];

function tri(t, ax, ay, bx, by_, cx, cy) { // corners in 256ths of an LED
  if (by_ < ay) { let v = ax; ax = bx, bx = v, v = ay, ay = by_, by_ = v; }
  if (cy < ay) { let v = ax; ax = cx, cx = v, v = ay, ay = cy, cy = v; }
  if (cy < by_) { let v = bx; bx = cx, cx = v, v = by_, by_ = cy, cy = v; }
  tx[t] = ax, ty[t] = ay, mx_[t] = bx, my_[t] = by_, by[t] = cy;
  sl[t] = cy > ay ? over((cx - ax) * 4096, cy - ay) : 0, sa[t] = by_ > ay ? over((bx - ax) * 4096, by_ - ay) : 0, sb[t] = cy > by_ ? over((cx - bx) * 4096, cy - by_) : 0;
}
function fill(t, y, id) { // the four lines of samples in one row of LEDs
  for (let j = 0, yy = y * 256 + 32; j < 4; j++, yy += 64) {
    if (yy < ty[t] || yy >= by[t]) continue;
    const a = tx[t] + ((sl[t] * (yy - ty[t])) >> 12), b = yy < my_[t] ? tx[t] + ((sa[t] * (yy - ty[t])) >> 12) : mx_[t] + ((sb[t] * (yy - my_[t])) >> 12);
    const from = clip(((a < b ? a : b) + 31) >> 6, 0, W * 4), till = clip(((a < b ? b : a) + 31) >> 6, 0, W * 4);
    if (till > from) line[j].fill(id, from, till);
  }
}
export function draw(display, params) {
  const s = params.st, { k } = s;
  const reach = k[0] < 0 ? 2703 + ((k[0] * 2050) >> 8) : 2703 - ((k[0] * 1230) >> 8), least = k[0] < 0 ? 287 + ((k[0] * 123) >> 8) : 287 + ((k[0] * 1430) >> 8); // how far a mouth opens, and how far it is open when it is shut
  let m = 0;
  for (let i = 0; i < MOST; i++) {
    const cell = s.c[i], cx = s.x[i], cy = s.y[i], big = (cell * 140) >> 8; // 256ths of an LED
    if (cell < 512) continue;
    const odd = i & 1, h = (s.at - i * 9) & (PAST - 1), q = odd ? s.hq[h] : -s.hq[h], n = s.hn[h], w = Math.max(s.hw[h], (i + s.hh[h]) & 1 ? s.ha[h] : 0); // each is a little behind the one before
    const turn = (odd ? -1 : 1) * (k[2] * 2 + (s.hl[h] >> 6)), co = sine(1024 + Math.abs(turn)), ss = turn < 0 ? -sine(-turn) : sine(turn);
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
    put(0, 0, 0, 0);
    for (let c = 0; c < 4; c++) put(1 + c, c & 1 ? -X : X, c & 2 ? -Y : Y, Z), put(5 + c, c & 1 ? -Px : Px, c & 2 ? -Py : Py, Pz);
    put(9, ax, 0, az), put(10, -ax, 0, az), put(11, 0, bv, bz), put(12, 0, -bv, bz);
    // the lamp is up and to the left, turned back by as much as the paper is turned
    const lx = (-1720 * co - 2540 * ss) >> 14, ly = (1720 * ss - 2540 * co) >> 14, lz = 2703;
    const face = (x, y, z) => (z < 0 ? [-x, -y, -z] : [x, y, z]);
    const [ux, uy, uz] = face((Y * az) >> 12, (Z * ax - X * az) >> 12, (-Y * ax) >> 12), [vx, vy, vz] = face((Y * bz - Z * bv) >> 12, (-X * bz) >> 12, (X * bv) >> 12);
    const wx = Px - X, wy = Py - Y, wz = Pz - Z;
    const [ox, oy, oz] = face((-Y * wz - ez * wy) >> 12, (ez * wx - ex * wz) >> 12, (ex * wy + Y * wx) >> 12), [qx, qy, qz] = face((gy * wz - gz * wy) >> 12, (gz * wx + X * wz) >> 12, (-X * wy - gy * wx) >> 12);
    const at = m * 16, body = MOST * 8 + at, shade = m * 8, base = i * 3 + (i >> 2), wide = (((n + odd) & ~1) + base) & 3, tall = (((n + 1 - odd) & ~1) + 1 + base) & 3;
    const drop = (cell * 33) >> 8, slip = (drop * 154) >> 8;
    let lo = 1e6, hi = -1e6;
    for (let p = 0; p < 13; p++) lo = Math.min(lo, py[p]), hi = Math.max(hi, py[p]);
    top[m] = (lo + drop) >> 8, low[m] = (hi + drop) >> 8, top[MOST + m] = lo >> 8, low[MOST + m] = hi >> 8;
    for (let c = 0; c < 4; c++) {
      const C = 1 + c, P = 5 + c, A = 9 + (c & 1), B = 11 + (c >> 1), fxs = c & 1 ? -1 : 1, fys = c & 2 ? -1 : 1, pair = fxs * fys;
      for (let g = 0; g < 2; g++) { // the two faces inside, darker down the throat
        const e = at + c * 2 + g, M = g ? B : A, lit = clip((((g ? vx * fxs * lx + vy * fys * ly + vz * lz : ux * fxs * lx + uy * fys * ly + uz * lz) >> 12) - 205) * 345 >> 12, 0, 256);
        const x1 = px[C] - px[0], y1 = py[C] - py[0], x2 = px[M] - px[0], y2 = py[M] - py[0], det = (x1 * y2 - x2 * y1) >> 8;
        tri(body + c * 2 + g, px[0], py[0], px[C], py[C], px[M], py[M]);
        ink[e] = ((g ? tall : wide) * 2 + (pair > 0 ? 0 : 1)) * 64;
        if (Math.abs(det) < 64) fx[e] = fy[e] = 0, f0[e] = (lit * 115 + 20352) & ~255;
        else fx[e] = over((y2 - y1) * 40704, det), fy[e] = over((x1 - x2) * 40704, det), f0[e] = lit * 115 + 128 - ((fx[e] * (px[0] - 128) + fy[e] * (py[0] - 128)) >> 8);
      }
      const seen = (((px[A] - px[C]) >> 2) * ((py[P] - py[C]) >> 2) - ((py[A] - py[C]) >> 2) * ((px[P] - px[C]) >> 2)) * pair > 0; // the outside, when it is not underneath
      for (let g = 0; g < 2; g++) {
        const e = at + 8 + c * 2 + g, M = g ? B : A, lit = clip((((g ? qx * fxs * lx + qy * fys * ly + qz * lz : ox * fxs * lx + oy * fys * ly + oz * lz) >> 12) - 205) * 320 >> 12, 0, 255);
        if (seen) tri(body + 8 + c * 2 + g, px[C], py[C], px[M], py[M], px[P], py[P]);
        else tri(body + 8 + c * 2 + g, 0, 0, 0, 0, 0, 0);
        ink[e] = 512, f0[e] = lit * 256, fx[e] = fy[e] = 0;
        const S = seen ? P : C;
        tri(shade + c * 2 + g, px[0] + slip, py[0] + drop, px[M] + slip, py[M] + drop, px[S] + slip, py[S] + drop);
      }
    }
    m++;
  }
  if (s.tone !== k[3]) { // the ground and the paper change together
    s.tone = k[3];
    const t = Math.min(511, k[3] * 2), g = (t >> 8) * 4;
    for (let i = 0; i < 4; i++) tint[i] = blend(SETS[g + i], SETS[g + 4 + i], t & 255);
    for (let j = 0; j < 64; j++) ramp[512 + j] = blend(tint[3], tint[2], (j * 260) >> 6);
  }
  const ground = tint[0], dim = tint[1];
  for (let y = 0; y < H; y++) {
    for (let j = 0; j < 4; j++) line[j].fill(0);
    for (let i = 0; i < m; i++) if (y >= top[i] && y <= low[i]) for (let e = 0; e < 8; e++) fill(i * 8 + e, y, 1);
    for (let i = 0; i < m; i++) if (y >= top[MOST + i] && y <= low[MOST + i]) {
for (let e = 0; e < 16; e++) fill(MOST * 8 + i * 16 + e, y, 2 + i * 16 + e);
    }
    for (let x = 0; x < W; x++) {
      let rb = 0, gr = 0, last = -1, c = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const id = line[j][x * 4 + i];
        if (id !== last) {
          last = id;
          if (id < 2) c = id ? dim : ground;
          else { const e = id - 2; c = ramp[ink[e] + (clip((f0[e] + fx[e] * x + fy[e] * y) >> 8, 0, 255) >> 2)]; }
        }
        rb += c & 0xff00ff, gr += (c >> 8) & 255;
      }
      display.setPixel(x, y, rb >>> 20, gr >> 4, (rb >> 4) & 255);
    }
  }
}
