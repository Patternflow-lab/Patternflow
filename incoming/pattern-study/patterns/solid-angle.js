// ===== Patternflow pattern =====
// Title:   Solid Angle
// Family:  solidangle
// Idea:    sketch
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 752
// Round:   752
// ===============================
// @matrix 64x128
// @knobs Twist=-1..1, Slabs=0..4, Faces=-1..1, Light=0..1
// Buttons: K1 tap turns every slab over
const W = 64, H = 128, MOST = 10, EDGE = 8, CURVE = 393216;
const LIGHT = [
  0x000000, 0x2a0400, 0xb82a00, 0xff7a14, 0xfff0c8, 0xffffff, 0x000000, 0x00061e, 0x0038a8, 0x1e8cff, 0xdcf4ff, 0xffffff,
  0x000000, 0x200c00, 0xa05000, 0xffb428, 0xfff8d8, 0xffffff, 0x000000, 0x0a0024, 0x3a14a8, 0x7864ff, 0xece6ff, 0xffffff,
  0x000000, 0x240010, 0xa80a3c, 0xff5a5a, 0xffe8dc, 0xffffff, 0x000000, 0x000f14, 0x00505c, 0x14b49c, 0xdcfff0, 0xffffff,
  0x000000, 0x200000, 0xa00800, 0xff3c14, 0xffe4c8, 0xffffff, 0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff,
  0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff, 0x000000, 0x101014, 0x4c4c54, 0xb4b0ac, 0xfffcf0, 0xffffff,
];
const AT = [0, 52, 196, 392, 528, 900];
const SPACE = [2731, 2048, 1365, 1024, 683]; // from one slab to the next, in 32nds of an LED
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const wrap = (a) => (a << 16) >> 16;
function sine(s, a) { const i = (a >> 6) & 1023, v = s.sin[i]; return v + (((s.sin[(i + 1) & 1023] - v) * (a & 63)) >> 6); } // 65536 is a turn
export function setup(params) {
  const s = params.st = { k: ints(4), want: ints(4), first: 1, sin: ints(1024), atan: new Uint16Array(1025), us: 0, turn: 0, off: 0, slow: 0, flip: 0, n: 0, lit: -1, tint: [ints(1024), ints(1024)], x1: ints(MOST), y1: ints(MOST), x2: ints(MOST), y2: ints(MOST), mid: ints(MOST), front: ints(MOST), back: ints(MOST), hue: ints(MOST), know: ints(MOST), pos: ints(MOST), rel: ints(MOST), a: ints(MOST), w: ints(MOST), live: ints(MOST), far: 0, per: 0, m: 0, sig: 0, who: 0, side: ints(340), f: ints(340), g: ints(340), d: ints(340), left: ints(340), sigs: ints(340), whos: ints(340), aa: ints(160), ww: ints(160), uu: ints(160) };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[(1024 - i) & 1023] = -v; }
  for (let i = 0, a = 0; i <= 1024; i++) { while (a < 8192 && sine(s, a + 1) * 1024 <= sine(s, 16384 + a + 1) * i) a++; s.atan[i] = a; }
}
function angle(s, x, y) { // which way (x, y) lies
  const u = x < 0 ? -x : x, v = y < 0 ? -y : y;
  if (!(u | v)) return 0;
  const a = u > v ? s.atan[div(v << 10, u)] : 16384 - s.atan[div(u << 10, v)], b = x < 0 ? 32768 - a : a;
  return (y < 0 ? -b : b) & 65535;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = div(s.us, 1000);
  s.us -= ms * 1000;
  if (s.first) { s.first = 0, s.k.set(s.want), s.turn = 9 << 20, s.off = 1 << 19, s.slow = 0; }
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += div(d, 6) || Math.sign(d); }
  s.turn = (s.turn + ms * 1472) >>> 0, s.slow = (s.slow + ms * 2) >>> 0, s.off = (s.off + ms * div(83886, space(s))) >>> 0;
  if (input && input.btnPressed && input.btnPressed[0]) s.flip = Math.min(s.flip + 32768, 65535);
  const go = Math.min(s.flip, ms * Math.min(70, 8 + (s.flip >> 7)));
  s.flip -= go, s.turn = (s.turn + go * 256) >>> 0;
}
function space(s) { const i = Math.min(3, s.k[1] >> 8), f = s.k[1] - i * 256; return (SPACE[i] * (256 - f) + SPACE[i + 1] * f) >> 8; }
function root(v) { let r = 0; for (let b = 1 << 11; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
function cross(s, i, x, y) { return (s.x1[i] - x) * (s.y2[i] - y) - (s.x2[i] - x) * (s.y1[i] - y); }
function place(s) {
  const d = space(s), k = s.k[0], sway = sine(s, s.slow), out = Math.min(448 + ((sine(s, s.slow * 3 >> 1) * 64) >> 14), (d * 9) >> 4);
  const twist = (k < 0 ? 12500 + ((k * 12500) >> 8) : 12500 + ((k * 20268) >> 8)) + ((sway * 1500) >> 14) * (k < 0 ? 256 + k : 256 - k) / 256 | 0;
  const h = d >> 1, reach = (root(h * h + out * out) * 248) >> 8, base = s.off >>> 20, part = (s.off & 1048575) >> 8, many = div(2048 + d * 2, d) + 1;
  s.n = 0;
  for (let r = -many; r <= many; r++) {
    const p = (r << 12) - part, y = 2048 + ((p * d) >> 12), e = (base + r) & 1;
    if (y < -2 * d || y > 4096 + 2 * d || s.n >= 10) continue;
    const x = 1024 + (e ? out : -out), a = (s.turn >>> 8) + ((p * twist) >> 12), c = (sine(s, a + 16384) * reach) >> 14, v = (sine(s, a) * reach) >> 14, i = s.n++;
    s.x1[i] = x - c, s.y1[i] = y - v, s.x2[i] = x + c, s.y2[i] = y + v, s.mid[i] = y, s.hue[i] = e;
    s.front[i] = e ? Math.min(256, 256 + s.k[2]) : 256, s.back[i] = Math.max(0, s.k[2]);
  }
  for (let i = 0; i < s.n; i++) {
    s.know[i] = s.pos[i] = 0;
    for (let j = 0; j < s.n; j++) if (j !== i) { const a = cross(s, i, s.x1[j], s.y1[j]) > 0, b = cross(s, i, s.x2[j], s.y2[j]) > 0; if (a === b) s.know[i] |= 1 << j, s.pos[i] |= a << j; }
  }
  for (let i = 0; i < s.n; i++) { s.rel[i] = 0; for (let j = 0; j < s.n; j++) s.rel[i] |= ((s.pos[j] >> i) & 1) << j; }
  return d;
}
const lo = ints(MOST), hi = ints(MOST);
function clear(s, i, w, m, a, d) { // how much of face i is left when the slabs in m stand before it. a and d are where every slab starts and how wide it is
  let n = 0, left = w;
  s.sig = 0, s.who = 0;
  for (let r = 0; r < s.m; r++) {
    const j = s.live[r];
    if (!((m >> j) & 1)) continue;
    const c = wrap(a[j] - a[i]), l = c > 0 ? c : 0, e = c + d[j], h = w < e ? w : e;
    if (h <= l) continue;
    s.who |= 1 << j, s.sig = (Math.imul(s.sig, 37) + j * 4 + (c > 0) * 2 + (e < w)) | 0;
    let k = n++;
    while (k > 0 && lo[k - 1] > l) lo[k] = lo[k - 1], hi[k] = hi[k - 1], k--;
    lo[k] = l, hi[k] = h;
  }
  for (let k = 0, e = 0; k < n; k++) if (hi[k] > e) left -= hi[k] - (lo[k] > e ? lo[k] : e), e = hi[k];
  return left;
}
function before(s, i, side) { // the slabs that stand nearer than face i, from where side was looked at
  return ((s.know[i] & ((side >> i) & 1 ? s.pos[i] : ~s.pos[i])) | (~s.know[i] & (side ^ s.rel[i]))) & ~(1 << i);
}
function dim(s, i, y) { return clip(((s.far - Math.abs(s.mid[i] - y)) * s.per) >> 12, 0, 256); }
function live(s, y) { // the slabs near enough to that row to light it
  let m = 0;
  for (let i = 0; i < s.n; i++) if (Math.abs(s.mid[i] - y) < s.far + 200) m |= 1 << i;
  return m;
}
function list(s, m) { s.m = 0; for (let i = 0; i < s.n; i++) if ((m >> i) & 1) s.live[s.m++] = i; }
function look(s, o, x, y) { // everything there is to see from one LED in sixteen
  const a = s.a, w = s.w; let side = 0;
  for (let q = 0; q < s.m; q++) {
    const i = s.live[q], u = s.x1[i] - x, v = s.y1[i] - y, z = s.x2[i] - x, t = s.y2[i] - y, f = angle(s, u, v), g = angle(s, z, t), up = u * t - z * v > 0;
    s.f[o + i] = f, s.g[o + i] = g, side |= up << i, a[i] = up ? f : g;
    const d = (up ? g - f : f - g) & 65535;
    s.d[o + i] = w[i] = d > 32768 ? (d > 49152 ? 0 : 32768) : d;
  }
  s.side[o] = side;
  for (let q = 0; q < s.m; q++) {
    const i = s.live[q], shine = (side >> i) & 1 ? s.front[i] : s.back[i];
    s.left[o + i] = shine ? (clear(s, i, w[i], before(s, i, side), a, w) * ((shine * dim(s, i, y)) >> 8)) >> 8 : 0;
    s.sigs[o + i] = shine ? s.sig : 0, s.whos[o + i] = shine ? s.who : 0;
  }
}
function light(s) {
  const l = Math.min(3, s.lit >> 6), f = s.lit - l * 64;
  for (let h = 0; h < 2; h++) for (let v = 0; v < 1024; v++) {
    const y = div(v * v * 1280, v * v + CURVE); let i = 0, c = 0; // v is 512 where one face fills half of what there is to see
    while (i < 4 && y > AT[i + 1]) i++;
    const g = div((y - AT[i]) * 256, AT[i + 1] - AT[i]);
    for (let z = 16; z >= 0; z -= 8) {
      const one = (n) => (((LIGHT[l * 12 + h * 6 + n] >> z) & 255) * (64 - f) + ((LIGHT[l * 12 + 12 + h * 6 + n] >> z) & 255) * f) >> 6;
      c = c * 1024 + ((one(i) * (256 - g) + one(i + 1) * g) >> 8);
    }
    s.tint[h][v] = c;
  }
}
export function draw(display, params) {
  const s = params.st, d = place(s), P = [0, 0, 0, 0], sa = ints(16), sb = ints(16), a = s.a, w = s.w;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  s.far = div(d * 5, 2), s.per = div(512 << 12, d);
  const row = (y) => { const m = live(s, y * 32 + 16); list(s, m); for (let x = 0; x <= 16; x++) look(s, ((y >> 2 & 1) * 17 + x) * MOST, x * 128 + 16, y * 32 + 16); return m; };
  for (let y = 0, m0 = row(0); y < H; y += 4) {
    const m1 = row(y + 4), top = (y >> 2 & 1) * 17 * MOST, end = 17 * MOST - top;
    list(s, m0 & m1), m0 = m1;
    for (let x = 0; x < W; x += 4) {
      P[0] = top + (x >> 2) * MOST, P[1] = P[0] + MOST, P[2] = end + (x >> 2) * MOST, P[3] = P[2] + MOST;
      let odd = 0, tip = 0, A0 = 0, A1 = 0, A2 = 0, A3 = 0, B0 = 0, B1 = 0, B2 = 0, B3 = 0, made = 0;
      const s0 = s.side[P[0]], same = ~((s0 ^ s.side[P[1]]) | (s0 ^ s.side[P[2]]) | (s0 ^ s.side[P[3]])), l = (x - EDGE) * 32, t = (y - EDGE) * 32, g = (4 + 2 * EDGE) * 32;
      for (let q = 0; q < s.m; q++) { // slabs that end near here, or lie across these sixteen LEDs
        const i = s.live[q];
        if ((s.x1[i] - l >>> 0 < g && s.y1[i] - t >>> 0 < g) || (s.x2[i] - l >>> 0 < g && s.y2[i] - t >>> 0 < g)) tip |= 1 << i, odd |= 1 << i;
        else if (!((same >> i) & 1) && Math.max(s.d[P[0] + i], s.d[P[1] + i], s.d[P[2] + i], s.d[P[3] + i]) > 8192) odd |= 1 << i;
      }
      sa.fill(0), sb.fill(0);
      for (let q = 0; q < s.m; q++) {
        const i = s.live[q], p0 = P[0] + i, p1 = P[1] + i, p2 = P[2] + i, p3 = P[3] + i, up = (s0 >> i) & 1;
        if (!((odd >> i) & 1)) {
          const v0 = s.left[p0], v1 = s.left[p1], v2 = s.left[p2], v3 = s.left[p3];
          if (!s.back[i] && !up && (same >> i) & 1) continue;
          const calm = !odd && s.sigs[p0] === s.sigs[p1] && s.sigs[p0] === s.sigs[p2] && s.sigs[p0] === s.sigs[p3];
          if (calm || !((same >> i) & 1) || v0 + v1 + v2 + v3 < 600) {
            if (s.hue[i] ^ up ^ 1) B0 += v0, B1 += v1, B2 += v2, B3 += v3; else A0 += v0, A1 += v1, A2 += v2, A3 += v3;
            continue;
          }
        }
        const who = s.whos[p0] | s.whos[p1] | s.whos[p2] | s.whos[p3] | odd | 1 << i;
        for (let r = 0; r < s.m; r++) { // where each of them starts and how wide it is, from all sixteen
          const j = s.live[r];
          if (!((who & ~made) >> j & 1)) continue;
          made |= 1 << j;
          const f0 = s.f[P[0] + j], f1 = wrap(s.f[P[1] + j] - f0), f2 = wrap(s.f[P[2] + j] - f0), f3 = wrap(s.f[P[3] + j] - f0), g0 = s.g[P[0] + j], g1 = wrap(s.g[P[1] + j] - g0), g2 = wrap(s.g[P[2] + j] - g0), g3 = wrap(s.g[P[3] + j] - g0), near = (tip >> j) & 1, over = (odd >> j) & 1;
          for (let e = 0; e < 16; e++) {
            const c = e & 3, r = e >> 2, X = (x + c) * 32 + 16, Y = (y + r) * 32 + 16;
            const f = near ? angle(s, s.x1[j] - X, s.y1[j] - Y) : f0 + ((f1 * c * (4 - r) + f2 * (4 - c) * r + f3 * c * r) >> 4), h = near ? angle(s, s.x2[j] - X, s.y2[j] - Y) : g0 + ((g1 * c * (4 - r) + g2 * (4 - c) * r + g3 * c * r) >> 4);
            const up = over ? cross(s, j, X, Y) > 0 : wrap(h - f) > 0, z = (up ? h - f : f - h) & 65535;
            s.aa[j * 16 + e] = up ? f : h, s.ww[j * 16 + e] = z > 32768 ? (z > 49152 ? 0 : 32768) : z, s.uu[j * 16 + e] = up;
          }
        }
        for (let e = 0; e < 16; e++) {
          let side = s0;
          for (let r = 0; r < s.m; r++) { const j = s.live[r]; if ((who >> j) & 1) a[j] = s.aa[j * 16 + e], w[j] = s.ww[j * 16 + e], side = side & ~(1 << j) | s.uu[j * 16 + e] << j; }
          const u = (side >> i) & 1, shine = u ? s.front[i] : s.back[i];
          if (!shine) continue;
          const v = (clear(s, i, w[i], before(s, i, side) & who, a, w) * ((shine * dim(s, i, (y + (e >> 2)) * 32 + 16)) >> 8)) >> 8;
          if (s.hue[i] ^ u ^ 1) sb[e] += v; else sa[e] += v;
        }
      }
      for (let e = 0; e < 16; e++) {
        const c = e & 3, r = e >> 2, u = sa[e] + (((A0 * (4 - c) + A1 * c) * (4 - r) + (A2 * (4 - c) + A3 * c) * r) >> 4), v = sb[e] + (((B0 * (4 - c) + B1 * c) * (4 - r) + (B2 * (4 - c) + B3 * c) * r) >> 4);
        const z = s.tint[0][Math.min(1023, u >> 6)] + s.tint[1][Math.min(1023, v >> 6)];
        display.setPixel(x + c, y + r, Math.min(255, z >> 20), Math.min(255, (z >> 10) & 1023), Math.min(255, z & 1023));
      }
    }
  }
}
