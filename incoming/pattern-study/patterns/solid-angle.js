// ===== Patternflow pattern =====
// Title:   Solid Angle
// Family:  solidangle
// Idea:    A few thin slabs turn in a line. One face of each is a lamp and the other lets nothing through, so an LED gets as much light as the lamps take up of what there is to see from it, less what nearer slabs hide. One lamp in two has the other colour, and where both reach the light goes nearly white
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 752
// Round:   752
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Slabs=0..4, Faces=-1..1, Light=0..1
// Buttons: K1 tap turns every slab half way round, so that the lamps shine the other way
//
// Knob 1: how far each slab is turned from the one above it. To the left they all stand the same way and turn as one, and to the right each stands the other way round from the next
// Knob 2: how many slabs there are, from two on the panel to five
// Knob 3: the faces. To the left one lamp in two goes out and a single colour is left, and to the right the backs of the slabs come on in the other colour
// Knob 4: the light, from amber and azure through gold and violet, rose and teal, and red and bone white to bone white alone
//
// Everything after this line is whole numbers, and firmware does the same sums. An LED is 32 long and a turn is 65536.
const W = 64, H = 128, MOST = 10; // the LEDs, and the most slabs there can be
const CURVE = 393216, FULL = 1100; // how soon more light stops looking brighter, and one more than the most light there is
const EDGE = 6; // this near to the end of a slab, where it lies is worked out for every LED
const TWIST = 21000, BACK = 140; // how far a slab is turned from the one above it with the knob in the middle, and how bright the backs get, out of 256
const LIGHT = [ // two lamps to each place of the knob: black, a glow, the colour, the same brighter, nearly white, and white
  0x000000, 0x2a0400, 0xb82a00, 0xff7a14, 0xfff0c8, 0xffffff, 0x000000, 0x00061e, 0x0038a8, 0x1e8cff, 0xdcf4ff, 0xffffff,
  0x000000, 0x200c00, 0xa05000, 0xffb428, 0xfff8d8, 0xffffff, 0x000000, 0x0a0024, 0x3a14a8, 0x7864ff, 0xece6ff, 0xffffff,
  0x000000, 0x240010, 0xa80a3c, 0xff5a5a, 0xffe8dc, 0xffffff, 0x000000, 0x000f14, 0x00505c, 0x14b49c, 0xdcfff0, 0xffffff,
  0x000000, 0x200000, 0xa00800, 0xff3c14, 0xffe4c8, 0xffffff, 0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff,
  0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff, 0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff,
];
const AT = [0, 52, 196, 392, 528, 1140]; // where on the way up each of them is
const SPACE = [2731, 2048, 1365, 1170, 1080]; // from one slab to the next
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const wrap = (a) => (a << 16) >> 16; // the short way round
const ints = (n) => new Int32Array(n);
const each = (m, f) => { for (; m; m &= m - 1) f(31 - Math.clz32(m & -m)); }; // every slab whose bit is set, in order
const sine = (s, a) => { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); };
export function setup(params) {
  const s = params.st = {
    k: ints(4), want: ints(4), us: 0, first: 1, fresh: 1, low: 0, turn: 0, off: 0, slow: 0, flip: 0, lit: -1, tint: [ints(FULL), ints(FULL)], sin: ints(1024), atan: ints(1025),
    kept: new Uint8Array(W * H * 3), // the picture, half of which is new in every frame
    n: 0, len: 1, far: 0, per: 0, x1: ints(MOST), y1: ints(MOST), x2: ints(MOST), y2: ints(MOST), mid: ints(MOST), front: ints(MOST), back: ints(MOST), hue: ints(MOST), a: ints(MOST), w: ints(MOST), know: ints(MOST), pos: ints(MOST), rel: ints(MOST), dims: ints(MOST * 5),
    f: ints(34 * MOST), g: ints(34 * MOST), left: ints(34 * MOST), sigs: ints(34 * MOST), whos: ints(34 * MOST), sides: ints(34), broad: ints(34), close: ints(34), // two rows of seventeen places, one in four each way, and all there is to see from them
    last: -1, nearer: ints(MOST), sig: 0, who: 0, tips: ints(16), pins: ints(16),
    bx: 0, by: 0, p: ints(4), made: 0, tip: 0, cut: 0, fine: false, at: ints(MOST * 16), wide: ints(MOST * 16), over: ints(MOST * 16), ups: ints(MOST), sum: [ints(16), ints(16)],
  };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0, a = 0; i <= 1024; i++) { while (a < 8192 && sine(s, a + 1) * 1024 <= sine(s, 16384 + a + 1) * i) a++; s.atan[i] = a; }
}
function angle(s, x, y) { // which way (x, y) lies
  const u = Math.abs(x), v = Math.abs(y);
  if (!(u | v)) return 0;
  const a = u > v ? s.atan[div(v * 1024, u)] : 16384 - s.atan[div(u * 1024, v)], b = x < 0 ? 32768 - a : a;
  return (y < 0 ? -b : b) & 65535;
}
function space(s) { const i = Math.min(3, s.k[1] >> 8), f = s.k[1] - i * 256; return (SPACE[i] * (256 - f) + SPACE[i + 1] * f) >> 8; }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.us, 1000);
  s.us -= ms * 1000;
  if (s.first) s.first = 0, s.k.set(s.want), s.turn = 1 << 20, s.off = 892000, s.slow = 0;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += div(d, 6) || Math.sign(d); }
  s.turn = (s.turn + ms * 1472) >>> 0, s.slow = (s.slow + ms * 2) >>> 0, s.off = (s.off + ms * div(83886, space(s))) >>> 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.flip = Math.min(65535, s.flip + 32768);
  const go = Math.min(s.flip, ms * Math.min(70, 8 + (s.flip >> 7)));
  s.flip -= go, s.turn = (s.turn + go * 256) >>> 0;
}
function cross(s, i, x, y) { return (s.x1[i] - x) * (s.y2[i] - y) - (s.x2[i] - x) * (s.y1[i] - y); } // more than nothing on the side the lamp of slab i shines to
function root(v) { let r = 0; for (let b = 1 << 11; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
function place(s) { // where the slabs are now, and which of them lie wholly to one side of which
  const d = space(s), k = s.k[0], sway = sine(s, s.slow), out = Math.min(448 + ((sine(s, (s.slow * 3) >>> 1) * 64) >> 14), (d * 9) >> 4);
  const twist = TWIST + ((k * (k < 0 ? TWIST : 32768 - TWIST)) >> 8) + div(((sway * 1500) >> 14) * (k < 0 ? 256 + k : 256 - k), 256);
  const h = d >> 1, reach = (root(h * h + out * out) * 248) >> 8, part = (s.off & 1048575) >> 8, base = s.off >>> 20, many = div(2048 + d * 2, d) + 1;
  s.len = reach * 2, s.n = 0;
  for (let r = -many; r <= many; r++) {
    const p = r * 4096 - part, y = 2048 + ((p * d) >> 12), out_ = y < 0 ? -y : y - 4096;
    if (out_ * 4 > d * 3 || s.n >= MOST) continue;
    const i = s.n++, e = (base + r) & 1, a = (s.turn >>> 8) + ((p * twist) >> 12), x = 1024 + (e ? out : -out), c = (sine(s, a + 16384) * reach) >> 14, v = (sine(s, a) * reach) >> 14;
    const on = clip(300 - div(out_ * 800, d), 0, 256); // a slab goes dark while it leaves the panel
    s.x1[i] = x - c, s.y1[i] = y - v, s.x2[i] = x + c, s.y2[i] = y + v, s.mid[i] = y, s.hue[i] = e;
    s.front[i] = e && s.k[2] < 0 ? (on * (256 + s.k[2])) >> 8 : on, s.back[i] = s.k[2] > 0 ? (((on * s.k[2]) >> 8) * BACK) >> 8 : 0;
  }
  for (let i = 0; i < s.n; i++) {
    s.know[i] = s.pos[i] = 0;
    for (let j = 0; j < s.n; j++) if (j !== i) { const a = cross(s, i, s.x1[j], s.y1[j]) > 0, b = cross(s, i, s.x2[j], s.y2[j]) > 0; if (a === b) s.know[i] |= 1 << j, s.pos[i] |= a << j; }
  }
  for (let i = 0; i < s.n; i++) { s.rel[i] = 0; for (let j = 0; j < s.n; j++) s.rel[i] |= ((s.pos[j] >> i) & 1) << j; }
  return d;
}
const lo = ints(MOST), hi = ints(MOST);
function clear(s, i, m) { // how much of face i is left when the slabs in m stand before it
  const a = s.a[i], w = s.w[i]; let n = 0, left = w, mark = 0, seen = 0;
  each(m, (j) => {
    const c = wrap(s.a[j] - a), e = c + s.w[j];
    if (e <= 0 || c >= w) return;
    const l = c > 0 ? c : 0, h = w < e ? w : e; let k = n++;
    seen |= 1 << j, mark = (Math.imul(mark, 37) + j * 4 + (c > 0) * 2 + (e < w)) | 0;
    while (k > 0 && lo[k - 1] > l) lo[k] = lo[k - 1], hi[k] = hi[k - 1], k--;
    lo[k] = l, hi[k] = h;
  });
  s.sig = mark, s.who = seen;
  for (let k = 0, e = 0; k < n; k++) if (hi[k] > e) left -= hi[k] - (lo[k] > e ? lo[k] : e), e = hi[k];
  return left;
}
function before(s, i, side) { // the slabs that stand nearer than face i, from a place that sees the lamps in side
  return ((s.know[i] & ((side >> i) & 1 ? s.pos[i] : ~s.pos[i])) | (~s.know[i] & (side ^ s.rel[i]))) & ~(1 << i);
}
function dim(s, i, y) { return clip(((s.far - Math.abs(s.mid[i] - y)) * s.per) >> 12, 0, 256); } // a lamp reaches two slabs along
function look(s, o, all, x, y) { // everything there is to see from one LED in sixteen
  let side = 0, big = 0, on = 0;
  each(all, (i) => {
    const u = s.x1[i] - x, v = s.y1[i] - y, z = s.x2[i] - x, t = s.y2[i] - y, f = angle(s, u, v), g = angle(s, z, t), up = u * t - z * v > 0, d = (up ? g - f : f - g) & 65535, w = d > 32768 ? (d > 49152 ? 0 : 32768) : d;
    side |= up << i, s.f[o * MOST + i] = f, s.g[o * MOST + i] = g, s.a[i] = up ? f : g, s.w[i] = w;
    if (w > 8192) { big |= 1 << i; if (w > 31400) on |= 1 << i; }
  });
  s.sides[o] = side, s.broad[o] = big, s.close[o] = on;
  if (side !== s.last) s.last = side, each(all, (i) => { s.nearer[i] = before(s, i, side) & all; });
  each(all, (i) => {
    const shine = (side >> i) & 1 ? s.front[i] : s.back[i], q = o * MOST + i;
    s.left[q] = shine ? (clear(s, i, s.nearer[i]) * ((shine * s.dims[i * 5]) >> 8)) >> 8 : 0, s.sigs[q] = shine ? s.sig : 0, s.whos[q] = shine ? s.who : 0;
  });
}
function row(s, r) { // the same for a row of them
  const y = r * 32 + 16; let m = 0;
  for (let i = 0; i < s.n; i++) { s.dims[i * 5] = dim(s, i, y); if (Math.abs(s.mid[i] - y) < s.far + 200) m |= 1 << i; }
  s.last = -1;
  for (let x = 0; x <= 16; x++) look(s, ((r >> 2) & 1) * 17 + x, m, x * 128 + 16, y);
  return m;
}
const HALF_X = [2, 0, 2, 4, 2], HALF_Y = [0, 2, 2, 2, 4]; // the places half way between the corners of sixteen LEDs
const half = (a, b, c) => [a >> 1, b >> 1, (a + b + c) >> 2, (a + c) >> 1, (b + c) >> 1]; // and what is there, when the first corner has nothing
function make(s, need) { // where slabs start and how wide they are, from all sixteen LEDs in hand or from those five places
  need &= ~s.made, s.made |= need;
  each(need, (j) => {
    const n = s.fine ? 16 : 5, end = (s.tip >> j) & 1, lies = (s.cut >> j) & 1, f0 = s.f[s.p[0] + j], g0 = s.g[s.p[0] + j], d = (v, q, o) => wrap(v[s.p[q] + j] - o);
    const f1 = d(s.f, 1, f0), f2 = d(s.f, 2, f0), f3 = d(s.f, 3, f0), g1 = d(s.g, 1, g0), g2 = d(s.g, 2, g0), g3 = d(s.g, 3, g0), F = half(f1, f2, f3), G = half(g1, g2, g3);
    s.ups[j] = 0;
    for (let e = 0; e < n; e++) {
      const c = s.fine ? e & 3 : HALF_X[e], r = s.fine ? e >> 2 : HALF_Y[e], x = (s.bx + c) * 32 + 16, y = (s.by + r) * 32 + 16, u = c * (4 - r), v = (4 - c) * r, q = c * r;
      const f = end ? angle(s, s.x1[j] - x, s.y1[j] - y) : f0 + (s.fine ? (f1 * u + f2 * v + f3 * q) >> 4 : F[e]), g = end ? angle(s, s.x2[j] - x, s.y2[j] - y) : g0 + (s.fine ? (g1 * u + g2 * v + g3 * q) >> 4 : G[e]);
      const t = lies ? cross(s, j, x, y) : wrap(g - f), up = t > 0, z = (up ? g - f : f - g) & 65535, i = j * 16 + e;
      s.over[i] = t, s.at[i] = up ? f : g, s.wide[i] = z > 32768 ? (z > 49152 ? 0 : 32768) : z, s.ups[j] |= up << e;
    }
  });
}
function part(s, i, near, s0) { // face i, where it changes among these sixteen which slabs hide it
  const n = s.fine ? 16 : 5, on = s.cut & near; let turned = 0;
  make(s, near | (1 << i));
  each(near | (1 << i), (j) => { if (s.ups[j] !== ((s0 >> j) & 1 ? (1 << n) - 1 : 0)) turned |= 1 << j; }); // those whose other side can be seen from some of the places
  const thin = (j, e) => s.wide[j * 16 + e] > 16384 && Math.abs(s.over[j * 16 + e]) < s.len * 16, over = (j, e) => 128 + div(s.over[j * 16 + e] * 8, s.len); // whether slab j runs through this LED, and how much of the LED is then on its bright side
  const seen = (side, e) => { const all = before(s, i, side) & near; each(all, (j) => { s.a[j] = s.at[j * 16 + e], s.w[j] = s.wide[j * 16 + e]; }); return all; };
  for (let e = 0; e < n; e++) {
    let side = s0;
    each(turned, (j) => { side = (side & ~(1 << j)) | (((s.ups[j] >> e) & 1) << j); });
    const u = (side >> i) & 1, fade = s.dims[i * 5 + (s.fine ? e >> 2 : HALF_Y[e])], own = (s.cut >> i) & 1 && thin(i, e), c = over(i, e);
    const front = own ? (s.front[i] * c) >> 8 : u ? s.front[i] : 0, back = own ? (s.back[i] * (256 - c)) >> 8 : u ? 0 : s.back[i];
    if (!(front | back)) continue;
    const all = seen(side, e);
    s.a[i] = s.at[i * 16 + e], s.w[i] = s.wide[i * 16 + e];
    let v = clear(s, i, all), done = own;
    each(on, (j) => {
      if (done || !thin(j, e)) return;
      done = true; // another slab runs through it, and from the rest of the LED the light is what is seen from its other side
      const all = seen(side ^ (1 << j), e), c = (side >> j) & 1 ? over(j, e) : 256 - over(j, e);
      s.a[j] = s.at[j * 16 + e] + s.wide[j * 16 + e], s.w[j] = 32768;
      v = (v * c + clear(s, i, all) * (256 - c)) >> 8;
    });
    s.sum[s.hue[i]][e] += (v * ((front * fade) >> 8)) >> 8, s.sum[s.hue[i] ^ 1][e] += (v * ((back * fade) >> 8)) >> 8;
  }
}
function light(s) {
  const l = Math.min(3, s.lit >> 6), f = s.lit - l * 64;
  for (let h = 0; h < 2; h++) for (let v = 0; v < FULL; v++) {
    const y = div(v * v * 1500, v * v + CURVE); let i = 0, c = 0; // v is 512 where one lamp fills half of what there is to see
    while (i < 4 && y > AT[i + 1]) i++;
    const g = div((y - AT[i]) * 256, AT[i + 1] - AT[i]);
    for (let z = 16; z >= 0; z -= 8) {
      const ink = (n) => (((LIGHT[l * 12 + h * 6 + n] >> z) & 255) * (64 - f) + ((LIGHT[l * 12 + 12 + h * 6 + n] >> z) & 255) * f) >> 6;
      c = c * 1024 + ((ink(i) * (256 - g) + ink(i + 1) * g) >> 8);
    }
    s.tint[h][v] = c;
  }
}
function put(s, x, y, u, v) { // the light of both colours on one LED
  const z = s.tint[0][u >> 6] + s.tint[1][v >> 6], o = (y * W + x) * 3;
  s.kept[o] = Math.min(255, z >> 20), s.kept[o + 1] = Math.min(255, (z >> 10) & 1023), s.kept[o + 2] = Math.min(255, z & 1023);
}
function ends(s, i, x, y, m, o) { // which sixteens along this row of them have the end of slab i within m LEDs
  y -= s.by * 32;
  if (y < -m * 32 || y >= (4 + m) * 32) return;
  for (let a = Math.max(0, (x - (4 + m) * 32 + 128) >> 7), b = Math.min(15, (x + m * 32) >> 7); a <= b; a++) o[a] |= 1 << i;
}
function paint(s) { // the light on one half of the panel. The other half has its turn in the next frame
  const d = place(s), end = s.low ? H : H / 2, v = [ints(4), ints(4)], P = s.p, who = ints(MOST);
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  s.far = d * 2, s.per = div(512 << 12, d), s.by = s.low ? H / 2 : 0, s.low ^= 1;
  s.kept.fill(0, s.by * W * 3, end * W * 3);
  for (let m0 = row(s, s.by); s.by < end; s.by += 4) {
    const m1 = row(s, s.by + 4), all = m0 & m1, top = ((s.by >> 2) & 1) * 17;
    m0 = m1, s.tips.fill(0), s.pins.fill(0);
    for (let i = 0; i < s.n; i++) {
      for (let q = 0; q < 5; q++) s.dims[i * 5 + q] = dim(s, i, (s.by + q) * 32 + 16);
      ends(s, i, s.x1[i], s.y1[i], EDGE, s.tips), ends(s, i, s.x2[i], s.y2[i], EDGE, s.tips), ends(s, i, s.x1[i], s.y1[i], 2, s.pins), ends(s, i, s.x2[i], s.y2[i], 2, s.pins);
    }
    for (s.bx = 0; s.bx < W; s.bx += 4) {
      const k = s.bx >> 2, c0 = top + k, c1 = c0 + 1, c2 = 17 - top + k, c3 = c2 + 1, s0 = s.sides[c0], s1 = s.sides[c1], s2 = s.sides[c2], s3 = s.sides[c3], same = ~((s0 ^ s1) | (s0 ^ s2) | (s0 ^ s3));
      P[0] = c0 * MOST, P[1] = c1 * MOST, P[2] = c2 * MOST, P[3] = c3 * MOST, s.made = 0;
      s.tip = s.tips[k] & all; // slabs that end near here
      s.cut = (s.pins[k] | s.close[c0] | s.close[c1] | s.close[c2] | s.close[c3] | (~same & (s.broad[c0] | s.broad[c1] | s.broad[c2] | s.broad[c3]))) & all; // and slabs that lie across these sixteen
      s.fine = s.cut !== 0;
      v[0].fill(0), v[1].fill(0);
      let some = 0;
      each(all, (i) => {
        const up = (s0 >> i) & 1, one = (same >> i) & 1, p0 = P[0] + i, p1 = P[1] + i, p2 = P[2] + i, p3 = P[3] + i;
        if (one && !(up ? s.front[i] : s.back[i])) return;
        const v0 = s.left[p0], v1 = s.left[p1], v2 = s.left[p2], v3 = s.left[p3], h = s.hue[i] ^ 1;
        const near = (s.tip | s.cut) & (before(s, i, s0) | ~same) & ~(1 << i); // those of them that may stand before this lamp
        if ((s.cut >> i) & 1 || (one && (near || (s.tip >> i) & 1 || s.sigs[p0] !== s.sigs[p1] || s.sigs[p0] !== s.sigs[p2] || s.sigs[p0] !== s.sigs[p3]) && v0 + v1 + v2 + v3 >= 1600)) {
          who[i] = (s.whos[p0] | s.whos[p1] | s.whos[p2] | s.whos[p3] | near) & all, some |= 1 << i;
          if (s.fine) return;
        }
        v[h ^ up][0] += v0, v[h ^ ((s1 >> i) & 1)][1] += v1, v[h ^ ((s2 >> i) & 1)][2] += v2, v[h ^ ((s3 >> i) & 1)][3] += v3;
      });
      s.sum[0].fill(0), s.sum[1].fill(0);
      each(some, (i) => part(s, i, who[i], s0));
      if (some && !s.fine) { // the corners have it all already, and between them the rest of the light is even
        const S = v.map((q, h) => {
          const w = [0, 0, 0, 0], t = s.sum[h];
          each(some, (i) => { if ((s.hue[i] ^ ((s0 >> i) & 1) ^ 1) === h) for (let e = 0; e < 4; e++) w[e] += s.left[P[e] + i]; });
          const a = q[0] - w[0], o = half(q[1] - w[1] - a, q[2] - w[2] - a, q[3] - w[3] - a).map((r, e) => r + a + t[e]);
          return [q[0], o[0], q[1], o[1], o[2], o[3], q[2], o[4], q[3]];
        });
        for (let q = 0; q < 4; q++) {
          const o = q + (q >> 1), x = s.bx + (q & 1) * 2, y = s.by + (q >> 1) * 2, [a, b] = S;
          put(s, x, y, a[o], b[o]), put(s, x + 1, y, (a[o] + a[o + 1]) >> 1, (b[o] + b[o + 1]) >> 1);
          put(s, x, y + 1, (a[o] + a[o + 3]) >> 1, (b[o] + b[o + 3]) >> 1), put(s, x + 1, y + 1, (a[o] + a[o + 1] + a[o + 3] + a[o + 4]) >> 2, (b[o] + b[o + 1] + b[o + 3] + b[o + 4]) >> 2);
        }
        continue;
      }
      const mix = (a, c, r) => ((a[0] * (4 - c) + a[1] * c) * (4 - r) + (a[2] * (4 - c) + a[3] * c) * r) >> 4;
      for (let e = 0; e < 16; e++) put(s, s.bx + (e & 3), s.by + (e >> 2), mix(v[0], e & 3, e >> 2) + s.sum[0][e], mix(v[1], e & 3, e >> 2) + s.sum[1][e]);
    }
  }
}
export function draw(display, params) {
  const s = params.st, p = s.kept;
  if (s.fresh) s.fresh = 0, paint(s);
  paint(s);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, p[o], p[o + 1], p[o + 2]);
}
