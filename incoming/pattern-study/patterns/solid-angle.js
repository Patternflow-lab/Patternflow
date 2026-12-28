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
const W = 64, H = 128, ROW = 65, CURVE = 393216;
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
  const s = params.st = { k: ints(4), want: ints(4), first: 1, sin: ints(1024), atan: new Uint16Array(1025), us: 0, turn: 0, off: 0, slow: 0, flip: 0, n: 0, lit: -1, tint: [ints(1024), ints(1024)], x1: ints(10), y1: ints(10), x2: ints(10), y2: ints(10), mid: ints(10), front: ints(10), back: ints(10), hue: ints(10), know: ints(10), pos: ints(10), rel: ints(10), a: ints(10), w: ints(10), live: ints(10), far: 0, per: 0, m: 0, va: ints(ROW * 5), vb: ints(ROW * 5), side: ints(ROW * 5), sig: ints(ROW * 5), have: new Uint8Array(ROW * 5) };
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
const lo = ints(10), hi = ints(10);
function solve(s, o, x, y) { // what an LED sees
  let side = 0, a = 0, b = 0, sig = 0;
  for (let q = 0; q < s.m; q++) {
    const i = s.live[q], u = s.x1[i] - x, v = s.y1[i] - y, z = s.x2[i] - x, t = s.y2[i] - y, f = angle(s, u, v), g = angle(s, z, t), up = u * t - z * v > 0;
    let w = (up ? g - f : f - g) & 65535;
    if (w > 32768) w = w > 49152 ? 0 : 32768;
    side |= up << i, s.a[i] = up ? f : g, s.w[i] = w;
  }
  for (let q = 0; q < s.m; q++) {
    const i = s.live[q], up = (side >> i) & 1, shine = up ? s.front[i] : s.back[i], w = s.w[i];
    if (!shine) continue;
    let m = (s.know[i] & (up ? s.pos[i] : ~s.pos[i])) | (~s.know[i] & (side ^ s.rel[i])), n = 0, left = w;
    for (let r = 0; r < s.m; r++) {
      const j = s.live[r];
      if (j === i || !((m >> j) & 1)) continue;
      const c = wrap(s.a[j] - s.a[i]), l = c > 0 ? c : 0, h = Math.min(w, c + s.w[j]);
      if (h <= l) continue;
      sig = (Math.imul(sig, 37) + i * 40 + j * 4 + (c > 0) * 2 + (c + s.w[j] < w)) | 0;
      let k = n++;
      while (k > 0 && lo[k - 1] > l) lo[k] = lo[k - 1], hi[k] = hi[k - 1], k--;
      lo[k] = l, hi[k] = h;
    }
    for (let k = 0, e = 0; k < n; k++) if (hi[k] > e) left -= hi[k] - Math.max(lo[k], e), e = hi[k];
    const dim = clip(((s.far - Math.abs(s.mid[i] - y)) * s.per) >> 12, 0, 256);
    left = (left * ((shine * dim) >> 8)) >> 8;
    if (s.hue[i] ^ up ^ 1) b += left; else a += left;
  }
  s.va[o] = a, s.vb[o] = b, s.side[o] = side, s.sig[o] = sig, s.have[o] = 1;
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
  const s = params.st, d = place(s);
  s.far = div(d * 5, 2), s.per = div(512 << 12, d);
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  const put = (x, y, a, b) => { const c = s.tint[0][Math.min(1023, a >> 6)] + s.tint[1][Math.min(1023, b >> 6)]; display.setPixel(x, y, Math.min(255, c >> 20), Math.min(255, (c >> 10) & 1023), Math.min(255, c & 1023)); };
  s.have.fill(0);
  for (let y = 0; y < H; y += 4) {
    s.m = 0;
    for (let i = 0; i < s.n; i++) { const e = Math.abs(s.mid[i] - (y * 32 + 64)), f = div(d * 5, 2) + 64 - e; if (f > 0) s.live[s.m++] = i; }
    if (y) for (let x = 0; x < ROW; x++) { const o = 4 * ROW + x; s.va[x] = s.va[o], s.vb[x] = s.vb[o], s.side[x] = s.side[o], s.sig[x] = s.sig[o], s.have[x] = s.have[o]; }
    s.have.fill(0, y ? ROW : 0);
    const need = (x, r) => { const o = r * ROW + x; if (!s.have[o]) solve(s, o, x * 32 + 16, (y + r) * 32 + 16); return o; };
    const near = (x, r, e, m) => { const l = (x - m) * 32, t = (y + r - m) * 32, g = (e + 2 * m) * 32; for (let q = 0; q < s.m; q++) { const i = s.live[q]; if ((s.x1[i] - l >>> 0 < g && s.y1[i] - t >>> 0 < g) || (s.x2[i] - l >>> 0 < g && s.y2[i] - t >>> 0 < g)) return true; } return false; };
    for (let x = 0; x < W; x += 4) {
      const p = need(x, 0), q = need(x + 4, 0), u = need(x, 4), v = need(x + 4, 4);
      const flat = s.side[p] === s.side[q] && s.side[p] === s.side[u] && s.side[p] === s.side[v];
      if (flat && s.sig[p] === s.sig[q] && s.sig[p] === s.sig[u] && s.sig[p] === s.sig[v] && !near(x, 0, 4, 8)) {
        for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
          const f = (t) => ((t[p] * (4 - c) + t[q] * c) * (4 - r) + (t[u] * (4 - c) + t[v] * c) * r) >> 4;
          put(x + c, y + r, f(s.va), f(s.vb));
        }
        continue;
      }
      const z = need(x + 2, 2), f = [need(x + 2, 0), need(x, 2), need(x + 4, 2), need(x + 2, 4)];
      const off = (t) => Math.abs(t[z] * 4 - t[p] - t[q] - t[u] - t[v]) < 700 && Math.abs(t[f[0]] * 2 - t[p] - t[q]) < 350 && Math.abs(t[f[1]] * 2 - t[p] - t[u]) < 350 && Math.abs(t[f[2]] * 2 - t[q] - t[v]) < 350 && Math.abs(t[f[3]] * 2 - t[u] - t[v]) < 350;
      const calm = flat && s.side[z] === s.side[p] && off(s.va) && off(s.vb);
      for (let g = 0; g < 4; g++) {
        const a = x + (g & 1) * 2, b = (g >> 1) * 2, i = need(a, b), j = need(a + 2, b), k = need(a, b + 2), l = need(a + 2, b + 2);
        const ok = calm || (s.side[i] === s.side[j] && s.side[i] === s.side[k] && s.side[i] === s.side[l] && s.sig[i] === s.sig[j] && s.sig[i] === s.sig[k] && s.sig[i] === s.sig[l] && !near(a, b, 2, 3));
        put(a, y + b, s.va[i], s.vb[i]);
        for (let e = 1; e < 4; e++) {
          const c = e & 1, r = e >> 1;
          if (ok) { const n = e === 1 ? j : e === 2 ? k : l, m = e === 3 ? s.va[i] + s.va[j] + s.va[k] + s.va[l] >> 2 : s.va[i] + s.va[n] >> 1, o = e === 3 ? s.vb[i] + s.vb[j] + s.vb[k] + s.vb[l] >> 2 : s.vb[i] + s.vb[n] >> 1; put(a + c, y + b + r, m, o); }
          else { const o = need(a + c, b + r); put(a + c, y + b + r, s.va[o], s.vb[o]); }
        }
      }
    }
  }
}
