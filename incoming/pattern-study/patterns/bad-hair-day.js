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
// @knobs Hairdo=-1..1, Length=0..3, Curl=-1..1, Dye=0..1
// Buttons: K1 tap
const Q = globalThis.Q || {}; const qq = (n, d) => (Q[n] === undefined ? d : Q[n]);
const W = 64, H = 128, TICK = 16667;
const GX = 15, GY = 23, NODES = GX * GY, EDGE = 24; // the coat is worked out at places eight LEDs apart, 24 LEDs past the panel on every side
const LX = 13, LY = 24, LOCKS = LX * LY, HAIRS = 14, STEPS = 48;
const FLAT = 65536; // a hair lying flat
const DYES = [ // shadow, coat, tips, the undercoat at the skin and further out
  [0x34064c, 0xff2478, 0xffb4d4, 0xffe860, 0xff8a10],
  [0x06245c, 0x1890f0, 0xb8f0ff, 0xffd070, 0xff4a20],
  [0x043c30, 0x28c060, 0xe8ff90, 0xffb0e0, 0xff2890],
  [0x4a0c30, 0xff7a10, 0xffe890, 0xb0fff0, 0x10b0e8],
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
  mx: ints(NODES), my: ints(NODES), tx: ints(NODES), ty: ints(NODES), mu: ints(NODES), mv: ints(NODES), tu: ints(NODES), tv: ints(NODES), open: ints(NODES),
  rx: ints(LOCKS), ry: ints(LOCKS), node: ints(LOCKS), wx: ints(LOCKS), wy: ints(LOCKS), size: ints(LOCKS), tone: ints(LOCKS), spin: ints(LOCKS),
  hx: ints(LOCKS * HAIRS), hy: ints(LOCKS * HAIRS), hs: ints(LOCKS * HAIRS), hl: ints(LOCKS * HAIRS), cx: ints(STEPS), cy: ints(STEPS), cw: ints(STEPS), cl: ints(STEPS),
  jx: 32 * 256, jy: 40 * 256, ax: 0, ay: 0, bx: 0, by: 0, leg: 0, legs: 1, stay: 0, blow: 0, puff: 0, buf: ints(W * H), ink: ints(256), skin: ints(256) });
const rand = (s) => { s.rnd = (Math.imul(s.rnd, 1103515245) + 12345) | 0; return (s.rnd >>> 16) & 0x7fff; };
const within = (s, a, b) => a + (((b - a) * rand(s)) >> 15);
function comb(s, x, y, out) { // which way the coat is combed at a place, LEDs
  const k = s.k[0], dx = x - 32, dy = y - 64;
  let vx = sin(y * 2 + ((s.t * qq('sway', 128)) >> 10)) * 74 + sin(x * 3 - y + ((s.t * qq('sway', 128)) >> 9)) * 26, vy = 52000; // brushed down, and it stirs
  if (k < 0) { const side = clip(dx * 7000, -56000, 56000); vx = mix(vx, side, -k), vy = mix(vy, 26000, -k); }
  else if (k > 0) { const d = Math.max(1, far(dx, dy)), g = Math.min(256, d * 40); vx = mix(vx, Math.trunc((-dy * 46000 + dx * 26000) / d) * g >> 8, k), vy = mix(vy, Math.trunc((dx * 46000 + dy * 26000) / d) * g >> 8, k); }
  out[0] = vx, out[1] = vy;
}
function aim(s) { // where the wind goes next
  s.ax = s.jx, s.ay = s.jy;
  s.bx = within(s, 14, 50) * 256;
  s.by = (s.jy < 64 * 256 ? within(s, 70, 108) : within(s, 18, 58)) * 256;
  s.leg = 0, s.legs = within(s, 26, 44), s.stay = within(s, 50, 100);
}
const o2 = [0, 0];
function step(s) {
  const { k, mx, my, tx, ty, mu, mv, tu, tv } = s;
  s.t++;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.leg++;
  if (s.leg <= s.legs) { const u = Math.trunc((s.leg * 256) / s.legs), e = (u * u * (768 - 2 * u)) >> 16; s.jx = mix(s.ax, s.bx, e), s.jy = mix(s.ay, s.by, e); }
  else { s.jx = s.bx + sin(s.leg * 3) * qq('circ', 3), s.jy = s.by + cos(s.leg * 3) * qq('circ', 3) - 256 * qq('circ', 3); if (s.leg > s.legs + s.stay) aim(s); }
  if (s.puff > 0) s.puff--;
  { const stir = s.leg <= s.legs + qq('tail', 14) || s.puff > 25 ? qq('am', 44) : qq('al', 88); s.film_a = (s.film_a || stir) + clip(stir - (s.film_a || stir), -8, 2); }
  const R = 24, blast = s.puff > 74 ? 256 : s.puff > 53 ? (s.puff - 53) * 12 : 0;
  for (let j = 0, n = 0; j < GY; j++) for (let i = 0; i < GX; i++, n++) {
    const x = i * 8 - EDGE, y = j * 8 - EDGE;
    comb(s, x, y, o2);
    let gx = o2[0], gy = o2[1];
    { const dx = x * 256 - s.jx, dy = y * 256 - s.jy, d = Math.max(64, far(dx, dy));
      const p = qq('jet', 1) * clip(((R + 10) * 256 - d) >> 3, 0, 256), f = sin(s.t * 9 + n * 71) * qq('flut', 16);
      const ox = Math.trunc((dx * 256) / d) * 240, oy = Math.trunc((dy * 256) / d) * 240;
      gx = mix(gx, ox - ((oy * f) >> 16), p), gy = mix(gy, oy + ((ox * f) >> 16), p); }
    if (blast) { const dx = x - 32, dy = y - 64, d = Math.max(1, far(dx, dy)); gx = mix(gx, Math.trunc((dx * 65000) / d), blast), gy = mix(gy, Math.trunc((dy * 65000) / d), blast); }
    mu[n] = ((mu[n] + (((gx - mx[n]) * qq('k1', 20)) >> 8)) * qq('d1', 190)) >> 8, mv[n] = ((mv[n] + (((gy - my[n]) * qq('k1', 20)) >> 8)) * qq('d1', 190)) >> 8;
    mx[n] += mu[n], my[n] += mv[n];
    tu[n] = ((tu[n] + (((mx[n] - tx[n]) * qq('k2', 26)) >> 8)) * qq('d2', 190)) >> 8, tv[n] = ((tv[n] + (((my[n] - ty[n]) * qq('k2', 26)) >> 8)) * qq('d2', 190)) >> 8;
    tx[n] += tu[n], ty[n] += tv[n];
  }
  for (let j = 1; j < GY - 1; j++) for (let i = 1; i < GX - 1; i++) { const n = j * GX + i; s.open[n] = clip((tx[n + 1] - tx[n - 1] + ty[n + GX] - ty[n - GX]) >> 8, 0, 255); }
}
function grow(s) {
  for (let j = 0, i = 0; j < LY; j++) for (let c = 0; c < LX; c++, i++) {
    const x = (c * 8 - 18) * 256 + (j & 1) * 1024 + within(s, -900, 900), y = (j * 7 - 22) * 256 + within(s, -900, 900);
    s.rx[i] = x, s.ry[i] = y;
    const gx = x + EDGE * 256, gy = y + EDGE * 256;
    s.node[i] = (gy >> 11) * GX + (gx >> 11), s.wx[i] = (gx >> 3) & 255, s.wy[i] = (gy >> 3) & 255;
    s.size[i] = within(s, 190, 330), s.tone[i] = within(s, 0, 7), s.spin[i] = within(s, 0, 256);
    for (let h = 0; h < HAIRS; h++) { const o = i * HAIRS + h, a = within(s, 0, 256), r = within(s, 100, 1300); s.hx[o] = (cos(a) * r) >> 8, s.hy[o] = (sin(a) * r) >> 8, s.hs[o] = within(s, 0, 4) - (r >> 8), s.hl[o] = within(s, 200, 256); }
  }
}
function dye(s) {
  const t = clip((Math.max(0, s.k[3] - 16) * 16) / 5, 0, 767) | 0, p = t >> 8, f = t & 255;
  const c = [0, 1, 2, 3, 4].map((i) => blend(DYES[p][i], DYES[Math.min(3, p + 1)][i], f));
  const shut = [c[0], blend(c[0], c[1], 70), blend(c[0], c[1], 200)], wide = [c[3], c[4], blend(c[4], c[1], 170)];
  for (let a = 0; a < 8; a++) for (let u = 0; u < 32; u++) {
    const o = Math.trunc((a * 256) / 7), m = [0, 1, 2].map((i) => (o < 128 ? blend(shut[i], blend(c[0], c[4], 200), o * 2) : blend(blend(c[0], c[4], 200), wide[i], o * 2 - 256)));
    s.ink[a * 32 + u] = u < 7 ? blend(m[0], m[1], (u * 256) / 7 | 0) : u < 14 ? blend(m[1], m[2], ((u - 7) * 256) / 7 | 0) : u < 20 ? blend(m[2], c[1], ((u - 14) * 256) / 6 | 0) : blend(c[1], c[2], ((u - 20) * 256) / 11 | 0);
  }
  for (let a = 0; a < 256; a++) s.skin[a] = a < 128 ? blend(blend(c[0], 0, 60), blend(c[0], c[4], 200), a * 2) : blend(blend(c[0], c[4], 200), c[3], a * 2 - 256);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  const LOW = [-256, 0, -256, 0], HIGH = [256, 768, 256, 256];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { s.first = 0, s.k.set(s.want), s.rnd = Math.floor(Math.random() * 4294967296) | 0; grow(s); aim(s); s.leg = s.legs, s.jx = s.bx, s.jy = s.by;
    for (let j = 0, n = 0; j < GY; j++) for (let i = 0; i < GX; i++, n++) { comb(s, i * 8 - EDGE, j * 8 - EDGE, o2); s.mx[n] = s.tx[n] = o2[0], s.my[n] = s.ty[n] = o2[1]; } }
  if (input && input.btnPressed && input.btnPressed[0] && !s.puff) s.puff = 110;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { buf, ink, skin, cx, cy, cw, cl, mx, my, tx, ty, open } = s;
  dye(s);
  buf.fill(0);
  const long = 5 * 256 + s.k[1] * 7;
  const wet = Math.max(0, -s.k[2]), curl = Math.max(0, s.k[2]), taper = mix(mix(215, 240, wet), 190, curl), thin = 256 - ((wet * 130) >> 8) - ((curl * 130) >> 8);
  for (let i = 0; i < LOCKS; i++) {
    const n = s.node[i], u = s.wx[i], v = s.wy[i];
    const at = (f) => mix(mix(f[n], f[n + 1], u), mix(f[n + GX], f[n + GX + 1], u), v);
    const L = (long * s.size[i]) >> 8, ex = ((at(tx) >> 4) * L) >> 12, ey = ((at(ty) >> 4) * L) >> 12, kx = ((at(mx) >> 4) * L) >> 13, ky = ((at(my) >> 4) * L) >> 13, a = clip(at(open) >> 5, 0, 7);
    const reach = far(ex, ey), m = clip((reach >> 8) + 3 + ((curl * 14) >> 8), 4, STEPS), x0 = s.rx[i], y0 = s.ry[i];
    if (Math.max(x0, x0 + ex) < -1536 || Math.min(x0, x0 + ex) > (W + 6) * 256 || Math.max(y0, y0 + ey) < -1536 || Math.min(y0, y0 + ey) > (H + 6) * 256) continue;
    for (let j = 0; j < m; j++) { const t = Math.trunc((j * 256) / (m - 1)), q = (2 * t * (256 - t)) >> 8, r = (t * t) >> 8, c = (curl * t) >> 8, w = s.spin[i] + ((t * 3) >> 1);
      cx[j] = x0 + ((kx * q + ex * r) >> 8) + ((cos(w) * c * 5) >> 8), cy[j] = y0 + ((ky * q + ey * r) >> 8) + ((sin(w) * c * 5) >> 8), cw[j] = (((256 - ((taper * t) >> 8)) * thin) >> 8), cl[j] = (cos(w + 40) * c) >> 13; }
    const light = clip((-ex) >> 10, -3, 3) + s.tone[i] - 3;
    for (let h = i * HAIRS, end = h + HAIRS; h < end; h++) {
      const ox = s.hx[h], oy = s.hy[h], sh = light + s.hs[h], stop = (m * s.hl[h]) >> 8;
      for (let j = 0; j < stop; j++) {
        const x = (cx[j] + ((ox * cw[j]) >> 8)) >> 8, y = (cy[j] + ((oy * cw[j]) >> 8)) >> 8;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const t = Math.trunc((j * 200) / (m - 1)), z = ((t + s.tone[i] * 5 + 1) << 8) | (a << 5) | clip((t * 34 >> 8) + sh + cl[j], 0, 31), p = y * W + x;
        if (z > buf[p]) buf[p] = z;
      }
    }
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    const z = buf[p]; let c;
    if (z) c = ink[z & 255];
    else { const gx = x + EDGE, gy = y + EDGE, n = (gy >> 3) * GX + (gx >> 3), u = (gx & 7) * 32, v = (gy & 7) * 32; c = skin[mix(mix(open[n], open[n + 1], u), mix(open[n + GX], open[n + GX + 1], u), v)]; }
    const al = s.fresh ? s.film_a : 256, f = s.film || (s.film = ints(W * H * 3)), o = p * 3;
    f[o] += (((c >> 16) * 256 - f[o]) * al) >> 8, f[o + 1] += (((c >> 8) & 255) * 256 - f[o + 1]) * al >> 8, f[o + 2] += ((c & 255) * 256 - f[o + 2]) * al >> 8;
    display.setPixel(x, y, f[o] >> 8, f[o + 1] >> 8, f[o + 2] >> 8);
  }
  s.fresh = 1;
}
