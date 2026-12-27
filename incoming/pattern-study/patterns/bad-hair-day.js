// ===== Patternflow pattern =====
// Title:   Bad Hair Day
// Family:  shag
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: draft
// Round:   737
// ===============================
// @matrix 64x128
// @knobs Curl=-1..1, Length=0..3, Comb=-1..1, Dye=0..1
// Buttons: K1 tap
const Q = globalThis.Q || {}; const qq = (n, d) => (Q[n] === undefined ? d : Q[n]);
const W = 64, H = 128, TICK = 16667;
const GX = 29, GY = 45, NODES = GX * GY, EDGE = 24; // the coat is worked out at places four LEDs apart, 24 LEDs past the panel on every side
const LX = 12, LY = 21, LOCKS = LX * LY, HAIRS = 18, STEPS = 48;
const DYES = [ // shadow, coat, tips; the undercoat at the skin, along the hair, and where it ends
  [0x04164c, 0x1070f0, 0xa8f0ff, 0xffe858, 0xff9010, 0xff2c10],
  [0x042c20, 0x14a048, 0xe0ff80, 0xffd8e8, 0xff60a8, 0xe01080],
  [0x1c0650, 0x7a2cf0, 0xf0c8ff, 0xf0ff70, 0x60e858, 0x00a890],
  [0x30042c, 0xc41c94, 0xffc0e8, 0xd0fff4, 0x28d0f0, 0x1058e0],
];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const ints = (n) => new Int32Array(n);
const SIN = ints(256);
for (let i = 0; i < 256; i++) SIN[i] = Math.round(Math.sin((i * Math.PI) / 128) * 256);
const sin = (a) => SIN[a & 255], cos = (a) => SIN[(a + 64) & 255];
const far = (x, y) => { x = Math.abs(x), y = Math.abs(y); const a = Math.max(x, y), b = Math.min(x, y); return Math.max(a, (a * 123 + b * 51) >> 7); };
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), rnd: 0, t: 0,
  mx: ints(NODES), my: ints(NODES), tx: ints(NODES), ty: ints(NODES), mu: ints(NODES), mv: ints(NODES), tu: ints(NODES), tv: ints(NODES), open: ints(NODES), px: ints(NODES), py: ints(NODES), hold: ints(NODES), slow: ints(NODES),
  rx: ints(LOCKS), ry: ints(LOCKS), node: ints(LOCKS), wx: ints(LOCKS), wy: ints(LOCKS), size: ints(LOCKS), tone: ints(LOCKS), spin: ints(LOCKS),
  hx: ints(LOCKS * HAIRS), hy: ints(LOCKS * HAIRS), hs: ints(LOCKS * HAIRS), hl: ints(LOCKS * HAIRS), cx: ints(STEPS), cy: ints(STEPS), cw: ints(STEPS), cl: ints(STEPS),
  qx: ints(4), qy: ints(4), leg: 0, legs: 1, turn: 0, puff: 0, buf: ints(W * H), ink: ints(256), skin: ints(256), film: ints(W * H * 3), fresh: 0 });
const rand = (s) => { s.rnd = (Math.imul(s.rnd, 1103515245) + 12345) | 0; return (s.rnd >>> 16) & 0x7fff; };
const within = (s, a, b) => a + (((b - a) * rand(s)) >> 15);
function aim(s) { // the next stroke: down the coat, across it, or in from a side and out again
  const { qx, qy } = s, way = s.turn++ % 3, flip = rand(s) & 1;
  if (way === 0) { const x = within(s, 14, 50); qx[0] = x, qy[0] = -22, qx[1] = 78 - x + within(s, -14, 14), qy[1] = 30, qx[2] = x - 20 + within(s, 0, 40), qy[2] = 98, qx[3] = within(s, 10, 54), qy[3] = 150; }
  else if (way === 1) { const y = within(s, 16, 52); qx[0] = -22, qy[0] = y, qx[1] = 92, qy[1] = y - 24, qx[2] = 74, qy[2] = y + 66, qx[3] = within(s, 2, 34), qy[3] = 150; }
  else { const y = within(s, 84, 118); qx[0] = -22, qy[0] = y, qx[1] = 40, qy[1] = y + 16, qx[2] = 20, qy[2] = 26, qx[3] = 86, qy[3] = within(s, 6, 40); }
  if (flip) for (let i = 0; i < 4; i++) qx[i] = 64 - qx[i];
  if (rand(s) & 1) { let v = qx[0]; qx[0] = qx[3], qx[3] = v, v = qx[1], qx[1] = qx[2], qx[2] = v, v = qy[0], qy[0] = qy[3], qy[3] = v, v = qy[1], qy[1] = qy[2], qy[2] = v; }
  s.leg = 0, s.legs = within(s, qq('lo', 64), qq('hi', 92));
}
function press(s, X, Y, ux, uy, R) { // one finger at X, Y, 256ths of an LED, going the way ux, uy: hair in its way is pushed to whichever side is nearer
  const r = R + 1280, x0 = clip(((X - r) >> 10) + 6, 0, GX - 1), x1 = clip(((X + r) >> 10) + 7, 0, GX - 1), y0 = clip(((Y - r) >> 10) + 6, 0, GY - 1), y1 = clip(((Y + r) >> 10) + 7, 0, GY - 1);
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const n = j * GX + i, dx = (i * 4 - EDGE) * 256 - X, dy = (j * 4 - EDGE) * 256 - Y, h = clip((r - far(dx, dy)) >> 2, 0, 320);
    if (h < s.hold[n] || (dx * ux + dy * uy) < -131072) continue;
    const side = dx * -uy + dy * ux > 0 ? 1 : -1;
    s.px[n] = side * -uy * 225 + ux * 100, s.py[n] = side * ux * 225 + uy * 100, s.hold[n] = h;
  }
}
function step(s) {
  const { k, mx, my, tx, ty, mu, mv, tu, tv, hold, px, py, qx, qy, slow } = s;
  s.t++;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  if (++s.leg <= s.legs && !s.puff) {
    const t = Math.trunc((s.leg * 256) / s.legs), v = 256 - t, a = v * v >> 8, b = v * t >> 8, c = t * t >> 8;
    const on = (q) => (q[0] * a * v + 3 * q[1] * a * t + 3 * q[2] * b * t + q[3] * c * t) >> 8, go = (q) => (q[1] - q[0]) * a + 2 * (q[2] - q[1]) * b + (q[3] - q[2]) * c;
    const X = on(qx), Y = on(qy), gx = go(qx), gy = go(qy), g = Math.max(1, far(gx, gy)), ux = Math.trunc((gx * 256) / g), uy = Math.trunc((gy * 256) / g);
    press(s, X, Y, ux, uy, qq('R', 3000));
  } else if (s.leg > s.legs + qq('rest', 40)) aim(s);
  if (s.puff > 0) { // everything is blown away from the middle, and the ring it goes in is wide open in a fifth of a second
    const r = (110 - s.puff--) * 1800;
    if (r < 24000) for (let j = 0, n = 0; j < GY; j++) for (let i = 0; i < GX; i++, n++) { const dx = i * 4 - EDGE - 32, dy = j * 4 - EDGE - 64, d = Math.max(1, far(dx, dy)); if (d * 256 < r && d * 256 > r - 5400) px[n] = Math.trunc((dx * 64000) / d), py[n] = Math.trunc((dy * 64000) / d), hold[n] = 330; }
  }
  const d1 = qq('d1', 196), turn = 64 + Math.trunc((k[2] * 120) / 256);
  for (let j = 0, n = 0; j < GY; j++) for (let i = 0; i < GX; i++, n++) {
    const y = j * 4, x = i * 4, h = Math.min(256, hold[n]);
    const way = turn + ((sin(y * 2 + (s.t >> 3)) * 10 + sin(x * 3 - y + (s.t >> 2)) * 4) >> 8); let gx = cos(way) * 212, gy = sin(way) * 212;
    if (h) { gx = mix(gx, px[n], h), gy = mix(gy, py[n], h); hold[n] = Math.max(0, hold[n] - slow[n]); }
    mu[n] = ((mu[n] + (((gx - mx[n]) * 22) >> 8)) * d1) >> 8, mv[n] = ((mv[n] + (((gy - my[n]) * 22) >> 8)) * d1) >> 8;
    mx[n] += mu[n], my[n] += mv[n];
    tu[n] = ((tu[n] + (((mx[n] - tx[n]) * 26) >> 8)) * d1) >> 8, tv[n] = ((tv[n] + (((my[n] - ty[n]) * 26) >> 8)) * d1) >> 8;
    tx[n] += tu[n], ty[n] += tv[n];
  }
  const { open } = s;
  for (let j = 1; j < GY - 1; j++) for (let i = 1; i < GX - 1; i++) { const n = j * GX + i; open[n] = clip((tx[n + 1] - tx[n - 1] + ty[n + GX] - ty[n - GX]) >> 8, 0, 255); }
}
function grow(s) {
  for (let n = 0; n < NODES; n++) s.slow[n] = within(s, qq('s0', 2), qq('s1', 4));
  for (let j = 0, i = 0; j < LY; j++) for (let c = 0; c < LX; c++, i++) {
    const x = (c * 9 - 20) * 256 + (j & 1) * 1152 + within(s, -900, 900), y = (j * 8 - 24) * 256 + within(s, -900, 900);
    s.rx[i] = x, s.ry[i] = y;
    const gx = clip(x + EDGE * 256, 0, (GX - 1) * 1024 - 1), gy = clip(y + EDGE * 256, 0, (GY - 1) * 1024 - 1);
    s.node[i] = (gy >> 10) * GX + (gx >> 10), s.wx[i] = (gx >> 2) & 255, s.wy[i] = (gy >> 2) & 255;
    s.size[i] = within(s, 200, 320), s.tone[i] = within(s, 0, 7), s.spin[i] = within(s, 0, 256);
    for (let h = 0; h < HAIRS; h++) { const o = i * HAIRS + h, a = within(s, 0, 256), r = within(s, 100, 1550); s.hx[o] = (cos(a) * r) >> 8, s.hy[o] = (sin(a) * r) >> 8, s.hs[o] = within(s, 0, 7) - (r >> 8), s.hl[o] = within(s, 200, 256); }
  }
}
function dye(s) {
  const t = clip(Math.trunc((Math.max(0, s.k[3] - 16) * 16) / 5), 0, 767), p = t >> 8, f = t & 255;
  const c = [0, 1, 2, 3, 4, 5].map((i) => blend(DYES[p][i], DYES[p + 1][i], f)), step = (u, a, b) => Math.trunc(((u - a) * 256) / (b - a));
  for (let a = 0; a < 8; a++) for (let u = 0; u < 32; u++) {
    const o = Math.trunc((a * 256) / 7);
    const hot = u < 9 ? blend(c[3], c[4], step(u, 0, 9)) : blend(c[4], c[5], Math.min(256, step(u, 9, 16)));
    const cold = u < 18 ? blend(c[0], c[1], step(u, 0, 18)) : blend(c[1], c[2], step(u, 18, 31));
    s.ink[a * 32 + u] = u < 17 ? blend(cold, hot, Math.min(256, o * 2)) : u < 19 ? blend(cold, c[5], o >> 1) : cold;
  }
  for (let a = 0; a < 256; a++) s.skin[a] = a < 128 ? blend(blend(c[0], 0, 90), c[4], a * 2) : blend(c[4], c[3], Math.min(256, (a - 128) * 4));
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  const LOW = [-256, 0, -256, 0], HIGH = [256, 768, 256, 256];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { s.first = 0, s.k.set(s.want), s.rnd = Math.floor(Math.random() * 4294967296) | 0; grow(s); aim(s); { const way = 64 + Math.trunc((s.k[2] * 120) / 256); s.mx.fill(cos(way) * 212), s.tx.fill(cos(way) * 212), s.my.fill(sin(way) * 212), s.ty.fill(sin(way) * 212); } for (let i = 0; i < 40; i++) step(s); }
  if (input && input.btnPressed && input.btnPressed[0] && !s.puff) s.puff = 110, s.leg = s.legs - 50;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { buf, ink, skin, cx, cy, cw, cl, mx, my, tx, ty, open } = s;
  dye(s);
  buf.fill(0);
  const kl = s.k[1] - 512, long = kl < 0 ? mix(4900, 1300, -kl >> 1) : mix(4900, 7600, kl);
  const wet = Math.max(0, -s.k[0]), curl = Math.max(0, s.k[0]), taper = mix(mix(215, 240, wet), 190, curl), thin = 256 - ((wet * 170) >> 8) - ((curl * 130) >> 8);
  for (let i = 0; i < LOCKS; i++) {
    const n = s.node[i], u = s.wx[i], v = s.wy[i];
    const at = (f) => mix(mix(f[n], f[n + 1], u), mix(f[n + GX], f[n + GX + 1], u), v);
    const L = (long * s.size[i]) >> 8, ex = ((at(tx) >> 4) * L) >> 12, ey = ((at(ty) >> 4) * L) >> 12, kx = ((at(mx) >> 4) * L) >> 13, ky = ((at(my) >> 4) * L) >> 13;
    const reach = far(ex, ey), m = clip((reach >> 8) + 3 + ((curl * 14) >> 8), 4, STEPS), x0 = s.rx[i], y0 = s.ry[i];
    if (Math.max(x0, x0 + ex) < -1536 || Math.min(x0, x0 + ex) > (W + 6) * 256 || Math.max(y0, y0 + ey) < -1536 || Math.min(y0, y0 + ey) > (H + 6) * 256) continue;
    const short = reach * 2 < L, mine = at(open), light = clip((-ex - ey) >> 10, -3, 3) + (s.tone[i] >> 1) - 1;
    for (let j = 0; j < m; j++) { const t = Math.trunc((j * 256) / (m - 1)), q = (2 * t * (256 - t)) >> 8, r = (t * t) >> 8, c = (curl * t) >> 8, w = s.spin[i] + ((t * 3) >> 1);
      cx[j] = x0 + ((kx * q + ex * r) >> 8) + ((cos(w) * c * 5) >> 8), cy[j] = y0 + ((ky * q + ey * r) >> 8) + ((sin(w) * c * 5) >> 8), cw[j] = (((256 - ((taper * t) >> 8)) * thin) >> 8), cl[j] = 3 + ((t * 24) >> 8) + (((cos(w + 40) * c) >> 13)) + ((light * t) >> 8); }
    for (let h = i * HAIRS, end = h + HAIRS; h < end; h++) {
      const ox = s.hx[h], oy = s.hy[h], sh = s.hs[h], stop = (m * s.hl[h]) >> 8, a = Math.max(mine, open[clip(((y0 + ((oy * thin) >> 8)) >> 10) + 6, 0, GY - 1) * GX + clip(((x0 + ((ox * thin) >> 8)) >> 10) + 6, 0, GX - 1)]) >> 5, cap = short && a > 3 ? 9 : 31;
      for (let j = 0; j < stop; j++) {
        const x = (cx[j] + ((ox * cw[j]) >> 8)) >> 8, y = (cy[j] + ((oy * cw[j]) >> 8)) >> 8;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const z = ((Math.trunc((j * 200) / (m - 1)) + s.tone[i] * 5 + 1) << 8) | (a << 5) | clip(cl[j] + sh, 0, cap), p = y * W + x;
        if (z > buf[p]) buf[p] = z;
      }
    }
  }
  const { film } = s, al = s.fresh ? qq('al', 150) : 256;
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    const z = buf[p]; let c;
    if (z) c = ink[z & 255];
    else { const gx = x + EDGE, gy = y + EDGE, n = (gy >> 2) * GX + (gx >> 2), u = (gx & 3) * 64, v = (gy & 3) * 64; c = skin[mix(mix(open[n], open[n + 1], u), mix(open[n + GX], open[n + GX + 1], u), v)]; }
    const o = p * 3;
    film[o] += (((c >> 16) * 256 - film[o]) * al) >> 8, film[o + 1] += ((((c >> 8) & 255) * 256 - film[o + 1]) * al) >> 8, film[o + 2] += (((c & 255) * 256 - film[o + 2]) * al) >> 8;
    display.setPixel(x, y, film[o] >> 8, film[o + 1] >> 8, film[o + 2] >> 8);
  }
  s.fresh = 1;
}
