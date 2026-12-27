// ===== Patternflow pattern =====
// Title:   Bad Hair Day
// Family:  shag
// Idea:    Long blue fur covers the whole panel. A finger nobody sees is drawn through it, and the hair lies down to both sides of it and shows an undercoat as bright as a fire. The furrow stays open a moment, then cools along its whole length while the hair gets up and closes over it, and by then the finger is somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The shaggy puppets of children's television and the fur of the first computer-animated monsters, where every hair is a spring that is combed one way and remembers it. Pattern round 737
// Round:   737
// ===============================
// @matrix 64x128
// @knobs Curl=-1..1, Length=0..3, Comb=-1..1, Dye=-1..2
// Buttons: K1 tap blows the whole coat open from the middle.
// Knob 1: Curl. Hair that is wet and hangs in needles, then dry and shaggy, then curled over at the ends, all of it the same way, in rows like waves.
// Knob 2: Length. From a clipped coat to hair that would hang half the way across the panel.
// Knob 3: Comb. Which way the coat lies. It lies down the panel in the middle, and turning the knob brushes all of it round to the left or to the right, until it lies nearly across.
// Knob 4: Dye. The coat and what is under it: green over pink, blue over fire, violet over lime, and berry over ice blue.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667; // a tick is in microseconds, 60 a second
const GX = 29, GY = 45, NODES = GX * GY, EDGE = 24; // the coat moves at places four LEDs apart, which go on 24 LEDs past the panel, because the hair that grows out there hangs into sight
const LX = 12, LY = 21, TUFTS = LX * LY, HAIRS = 8, MOST = 48, ROW = W + 2; // tufts, the hairs in each, and the most steps a hair is drawn in
const LIE = 212 * 256, PUSH = 3300, KEEP = 24, SHUT = 52, BLOW = 122; // how flat hair lies, 65536ths; how far off a finger pushes it, 256ths of an LED; ticks a furrow stays open once it is drawn; ticks between two strokes, and ticks before another tap counts
const DYES = [ // the coat from its shade to its tips, then the undercoat from the skin to where the hair ends, three colours each
  [0x042c20, 0x14a048, 0xe0ff80, 0xffd8e8, 0xff60a8, 0xe01080],
  [0x04164c, 0x1070f0, 0xa8f0ff, 0xffe858, 0xff9010, 0xff2c10],
  [0x1c0650, 0x7a2cf0, 0xf0c8ff, 0xf0ff70, 0x60e858, 0x00a890],
  [0x30042c, 0xc41c94, 0xffc0e8, 0xd0fff4, 0x28d0f0, 0x1058e0],
];
const HOT = [0, 0, 4, 10, 16, 20, 26, 32]; // how many of its shades a hair spends on the undercoat, by how open the coat is there
const SHADE = [0, 90, 150, 130, 80, 40, 0, 0]; // how much darker the coat is at the lips of a furrow, by how open it is there
const LOW = [-256, 0, -256, -256], HIGH = [256, 768, 256, 512]; // where the knobs begin and end, 256ths
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const ints = (n) => new Int32Array(n);
const SIN = ints(256);
const sin = (a) => SIN[a & 255], cos = (a) => SIN[(a + 64) & 255];
const far = (x, y) => { const p = Math.abs(x), q = Math.abs(y), a = Math.max(p, q), b = Math.min(p, q); return Math.max(a, (a * 123 + b * 51) >> 7); }; // how long x, y is, to a twenty-fifth
const newState = () => ({ acc: 0, first: 1, ran: 0, k: ints(4), want: ints(4), rnd: 0, t: 0, leg: 0, legs: 1, turn: 0, puff: 0, dyed: -1, qx: ints(4), qy: ints(4), ink: ints(256), skin: ints(256),
  mx: ints(NODES), my: ints(NODES), mu: ints(NODES), mv: ints(NODES), tx: ints(NODES), ty: ints(NODES), tu: ints(NODES), tv: ints(NODES), px: ints(NODES), py: ints(NODES), hold: ints(NODES), wait: ints(NODES), slow: ints(NODES), open: ints(NODES),
  rx: ints(TUFTS), ry: ints(TUFTS), node: ints(TUFTS), wx: ints(TUFTS), wy: ints(TUFTS), size: ints(TUFTS), tone: ints(TUFTS), spin: ints(TUFTS),
  hx: ints(TUFTS * HAIRS), hy: ints(TUFTS * HAIRS), hs: ints(TUFTS * HAIRS), hl: ints(TUFTS * HAIRS), hn: ints(TUFTS * HAIRS), cx: ints(MOST), cy: ints(MOST), cw: ints(MOST), cz: ints(MOST), buf: ints(ROW * (H + 2)), film: ints(W * H), warm: ints(512), cool: ints(512) });
const rand = (s) => { s.rnd = (Math.imul(s.rnd, 1103515245) + 12345) | 0; return (s.rnd >>> 16) & 0x7fff; };
const within = (s, a, b) => a + (((b - a) * rand(s)) >> 15);
const combed = (s) => 64 + ((s.k[2] * 54) >> 8); // which way the coat lies, 256ths of a turn

function aim(s) { // the next stroke: down the coat, in from the side and round, or across it
  const { qx, qy } = s, kind = s.turn++ % 3;
  const x = within(s, 14, 50), y = within(s, 0, 36), z = within(s, 0, 40);
  if (kind === 0) qx[0] = x, qy[0] = -22, qx[1] = 64 - x + z, qy[1] = 30, qx[2] = x - 20 + y, qy[2] = 98, qx[3] = 12 + z, qy[3] = 150;
  else if (kind === 1) qx[0] = -22, qy[0] = 16 + y, qx[1] = 92, qy[1] = y - 8, qx[2] = 74, qy[2] = y + 82, qx[3] = z, qy[3] = 150;
  else qx[0] = -22, qy[0] = 84 + y, qx[1] = 40, qy[1] = 100 + y, qx[2] = 20, qy[2] = 26, qx[3] = 86, qy[3] = 4 + z;
  const flip = rand(s), back = rand(s);
  if (flip & 1) for (let i = 0; i < 4; i++) qx[i] = W - qx[i];
  if (back & 1) for (let i = 0; i < 2; i++) { const u = qx[i], v = qy[i]; qx[i] = qx[3 - i], qy[i] = qy[3 - i], qx[3 - i] = u, qy[3 - i] = v; }
  s.leg = 0, s.legs = within(s, 64, 92);
}
function press(s, X, Y, ux, uy) { // the finger at X, Y, 256ths of an LED, going the way ux, uy: the hair in its way is swept along, and out to whichever side is nearer
  const { px, py, hold, wait } = s, r = PUSH + 1280, x1 = clip(((X + r) >> 10) + 7, 0, GX - 1), y1 = clip(((Y + r) >> 10) + 7, 0, GY - 1);
  for (let j = clip(((Y - r) >> 10) + 6, 0, GY - 1); j <= y1; j++) for (let i = clip(((X - r) >> 10) + 6, 0, GX - 1), n = j * GX + i; i <= x1; i++, n++) {
    const dx = (i * 4 - EDGE) * 256 - X, dy = (j * 4 - EDGE) * 256 - Y, h = clip((r - far(dx, dy)) >> 2, 0, 320);
    if (h * 8 < hold[n] || dx * ux + dy * uy < -131072) continue; // what it has passed it leaves alone
    const side = dy * ux - dx * uy > 0 ? 165 : -165;
    px[n] = ux * 195 - uy * side, py[n] = uy * 195 + ux * side, hold[n] = h * 8, wait[n] = s.legs - s.leg + KEEP;
  }
}
function step(s) {
  const { k, mx, my, tx, ty, mu, mv, tu, tv, hold, wait, px, py, qx, qy, slow } = s;
  s.t++, s.ran++;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  if (++s.leg <= s.legs && !s.puff) {
    const t = Math.floor((s.leg * 256) / s.legs), v = 256 - t, a = (v * v) >> 8, b = (v * t) >> 8, c = (t * t) >> 8;
    const on = (q) => (q[0] * a * v + 3 * q[1] * a * t + 3 * q[2] * b * t + q[3] * c * t) >> 8, go = (q) => (q[1] - q[0]) * a + 2 * (q[2] - q[1]) * b + (q[3] - q[2]) * c;
    const gx = go(qx), gy = go(qy), g = Math.max(1, far(gx, gy));
    press(s, on(qx), on(qy), Math.trunc((gx * 256) / g), Math.trunc((gy * 256) / g));
  } else if (s.leg > s.legs + SHUT) aim(s);
  if (s.puff > 0) { // the whole coat is blown away from the middle, by a ring that has left the panel in a quarter of a second
    const r = (BLOW - s.puff--) * 1800;
    if (r < 24000) for (let j = 0, n = 0; j < GY; j++) for (let i = 0; i < GX; i++, n++) {
      const dx = i * 4 - EDGE - 32, dy = j * 4 - EDGE - 64, d = Math.max(1, far(dx, dy));
      if (d * 256 < r && d * 256 > r - 5400) px[n] = Math.trunc((dx * 64000) / d), py[n] = Math.trunc((dy * 64000) / d), hold[n] = 2640, wait[n] = 50;
    }
  }
  const lie = combed(s);
  for (let j = 0, n = 0; j < GY; j++) for (let i = 0; i < GX; i++, n++) { // the hair is two springs, one on the end of the other, so that the tips come after
    const h = Math.min(256, hold[n] >> 2), way = lie + ((sin(j * 8 + (s.t >> 3)) * 10 + sin(i * 12 - j * 4 + (s.t >> 2)) * 4) >> 8);
    let gx = (cos(way) * LIE) >> 8, gy = (sin(way) * LIE) >> 8;
    if (h) gx = mix(gx, px[n], h), gy = mix(gy, py[n], h), wait[n] > 0 ? wait[n]-- : hold[n] = Math.max(0, hold[n] - slow[n]);
    mu[n] = ((mu[n] + (((gx - mx[n]) * 22) >> 8)) * 196) >> 8, mv[n] = ((mv[n] + (((gy - my[n]) * 22) >> 8)) * 196) >> 8;
    mx[n] += mu[n], my[n] += mv[n];
    tu[n] = ((tu[n] + (((mx[n] - tx[n]) * 26) >> 8)) * 196) >> 8, tv[n] = ((tv[n] + (((my[n] - ty[n]) * 26) >> 8)) * 196) >> 8;
    tx[n] += tu[n], ty[n] += tv[n];
  }
}
function grow(s) {
  const lie = combed(s);
  for (let n = 0; n < NODES; n++) s.slow[n] = within(s, 40, 50), s.mx[n] = s.tx[n] = (cos(lie) * LIE) >> 8, s.my[n] = s.ty[n] = (sin(lie) * LIE) >> 8;
  for (let j = 0, i = 0; j < LY; j++) for (let c = 0; c < LX; c++, i++) {
    const x = (c * 9 - 20) * 256 + (j & 1) * 1152 + within(s, -900, 900), y = (j * 8 - 24) * 256 + within(s, -900, 900);
    const gx = clip(x + EDGE * 256, 0, (GX - 1) * 1024 - 1), gy = clip(y + EDGE * 256, 0, (GY - 1) * 1024 - 1);
    s.rx[i] = x, s.ry[i] = y, s.node[i] = (gy >> 10) * GX + (gx >> 10), s.wx[i] = (gx >> 2) & 255, s.wy[i] = (gy >> 2) & 255;
    s.size[i] = within(s, 200, 320), s.tone[i] = within(s, 0, 7), s.spin[i] = within(s, 0, 16);
    for (let h = i * HAIRS, end = h + HAIRS; h < end; h++) { const a = within(s, 0, 256), r = within(s, 100, 1550); s.hx[h] = (cos(a) * r) >> 8, s.hy[h] = (sin(a) * r) >> 8, s.hs[h] = Math.max(2, within(s, 6, 13) - (r >> 8)), s.hl[h] = h & 1 ? within(s, 140, 215) : within(s, 215, 256), s.hn[h] = clip((y + s.hy[h] + EDGE * 256 + 512) >> 10, 0, GY - 1) * GX + clip((x + s.hx[h] + EDGE * 256 + 512) >> 10, 0, GX - 1); }
  }
}
function dye(s) { // 32 shades from the skin to the tips, in eight degrees of how far the coat is open there
  const t = Math.min(767, s.k[3] + 256), a = DYES[t >> 8], b = DYES[(t >> 8) + 1], c = ints(6), part = (u, from, to) => clip(Math.floor(((u - from) * 256) / (to - from)), 0, 256);
  if (t === s.dyed) return;
  s.dyed = t;
  for (let i = 0; i < 6; i++) c[i] = blend(a[i], b[i], clip(((t & 255) - 48 - i * 24) * 8, 0, 256)); // one colour changes after another, so that there is no muddy half way
  for (let u = 0; u < 32; u++) {
    const over = u < 18 ? blend(c[0], c[1], part(u, 0, 18)) : blend(c[1], c[2], part(u, 18, 31));
    for (let o = 0; o < 8; o++) { const hot = HOT[o], v = Math.floor((u * 16) / Math.max(1, hot)) + (7 - o) * 2; s.ink[o * 32 + u] = u < hot ? (v < 7 ? blend(c[3], c[4], part(v, 0, 7)) : blend(c[4], c[5], part(v, 7, 13))) : blend(over, c[0], SHADE[o]); }
  }
  const dark = blend(c[0], c[1], 30);
  for (let o = 0; o < 256; o++) s.skin[o] = o < 64 ? dark : o < 112 ? blend(dark, c[5], (o - 64) * 5) : o < 160 ? blend(c[5], c[4], (o - 112) * 5) : blend(c[4], c[3], Math.min(256, (o - 160) * 4));
}
export function setup(params) {
  for (let i = 0; i < 256; i++) SIN[i] = Math.floor(Math.sin((i * Math.PI) / 128) * 256 + 0.5);
  params.st = newState();
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { // it opens with a finger already on its way
    s.first = 0, s.k.set(s.want), s.rnd = Math.floor(Math.random() * 4294967296) | 0, grow(s), aim(s);
    for (let i = 0; i < 40; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.puff) s.puff = BLOW, s.leg = s.legs - 50;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { k, buf, film, ink, skin, cx, cy, cw, cz, mx, my, tx, ty, hold, open } = s;
  dye(s);
  for (let j = 1; j < GY - 1; j++) for (let i = 1, n = j * GX + 1; i < GX - 1; i++, n++) open[n] = (clip((tx[n + 1] - tx[n - 1] + ty[n + GX] - ty[n - GX]) >> 8, 0, 255) * clip(((hold[n] - 100) * 27) >> 8, 0, 256)) >> 8; // the coat is open where the hair on one side leans away from the hair on the other, and what it shows cools before the coat has closed over it
  for (let y = 0; y < H; y++) for (let i = 0, p = (y + 1) * ROW + 1, n = ((y + EDGE) >> 2) * GX + (EDGE >> 2), v = (y & 3) * 64, a = mix(open[n], open[n + GX], v); i < W / 4; i++, p += 4) { // the skin first
    const b = mix(open[++n], open[n + GX], v), d = b - a;
    buf[p] = a, buf[p + 1] = a + (d >> 2), buf[p + 2] = a + (d >> 1), buf[p + 3] = a + ((d * 3) >> 2), a = b;
  }
  const long = k[1] < 512 ? mix(2800, 5600, k[1] >> 1) : mix(5600, 8000, k[1] - 512); // 256ths of an LED
  const wet = Math.max(0, -k[0]), curl = Math.max(0, k[0]), taper = 215 + ((wet * 25 - curl * 25) >> 8), thin = 256 - ((wet * 170 + curl * 90) >> 8), extra = Math.max(0, k[1] - 512), many = 8 - (Math.max(Math.max(wet, curl) * 4 + extra, extra * 4) >> 8);
  for (let i = 0; i < TUFTS; i++) {
    const n = s.node[i], u = s.wx[i], v = s.wy[i], x0 = s.rx[i], y0 = s.ry[i], L = (((long * s.size[i]) >> 8) * (256 - ((curl * 100) >> 8))) >> 8;
    const at = (f) => mix(mix(f[n], f[n + 1], u), mix(f[n + GX], f[n + GX + 1], u), v);
    const ex = ((at(tx) >> 4) * L) >> 12, ey = ((at(ty) >> 4) * L) >> 12;
    if (Math.max(x0, x0 + ex) < -1536 || Math.min(x0, x0 + ex) > (W + 6) * 256 || Math.max(y0, y0 + ey) < -1536 || Math.min(y0, y0 + ey) > (H + 6) * 256) continue;
    const kx = ((at(mx) >> 4) * L) >> 13, ky = ((at(my) >> 4) * L) >> 13, mine = at(open), reach = far(ex, ey), m = clip((reach >> 8) + 2 + ((curl * 17) >> 8), 4, MOST), one = Math.floor(65536 / (m - 1)), next = Math.abs(ex) > Math.abs(ey) ? ROW : 1; // a hair is two LEDs thick, across the way it lies
    const top = reach * 2 < L && mine > 127 ? 0 : 19, light = clip((-ex - ey) >> 10, -3, 3) + (s.tone[i] >> 1) - 1; // a tuft that stands up shows its undercoat to the end
    let from = m, till = 0;
    for (let j = 0; j < m; j++) { // the middle of the tuft, how far its hairs are from it, its shade, and how high above the skin it is
      const t = (j * one + 128) >> 8, q = (2 * t * (256 - t)) >> 8, r = (t * t) >> 8, c = (curl * t) >> 8, w = s.spin[i] + t;
      cx[j] = x0 * 256 + kx * q + ex * r + cos(w) * c * 7, cy[j] = y0 * 256 + ky * q + ey * r + sin(w) * c * 7;
      cw[j] = ((256 - ((taper * t) >> 8)) * thin) >> 8, cz[j] = ((((t * 200) >> 8) + s.tone[i] * 5 + 1) << 8) + clip(((t * 24 + light * t) >> 8) + ((cos(w + 40) * c) >> 14) - 3, 0, top);
      if (cx[j] > -7 * 65536 && cx[j] < (W + 7) * 65536 && cy[j] > -7 * 65536 && cy[j] < (H + 7) * 65536) from = Math.min(from, j), till = j + 1;
    }
    for (let h = i * HAIRS, end = h + many; h < end; h++) {
      const ox = s.hx[h], oy = s.hy[h], stop = Math.min(till, (m * s.hl[h]) >> 8), o = Math.max(mine, open[s.hn[h]]) >> 5, look = (o << 5) + s.hs[h];
      for (let j = o ? from : Math.max(from, m >> 2); j < stop; j++) { // the root of a hair is out of sight where the coat is shut
        const x = (cx[j] + ox * cw[j]) >> 16, y = (cy[j] + oy * cw[j]) >> 16;
        if (x < -1 || y < -1 || x >= W || y >= H) continue;
        const p = (y + 1) * ROW + x + 1, z = cz[j] + look;
        buf[p] = Math.max(buf[p], z), buf[p + next] = Math.max(buf[p + next], z - 2); // what is higher hides what is lower
      }
    }
  }
  const slip = 180 - (curl >> 2) - (s.puff ? 60 : 0), keep = !s.shown ? 256 : s.ran > 1 ? slip : (s.ran * slip * 5) >> 3; // the last frame lingers a little, or hair this fine would flicker
  s.shown = 1, s.ran = 0;
  for (let i = 0; i < 512; i++) { const c = i < 256 ? skin[i] : ink[i - 256]; s.warm[i] = (c & 0xff00ff) * keep + 0x800080, s.cool[i] = (c & 0xff00) * keep + 0x8000; } // red and blue go in one number, green in another
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    const z = buf[(y + 1) * ROW + x + 1], c = z < 256 ? z : 256 | (z & 255);
    const f = film[p], v = (film[p] = ((((f & 0xff00ff) * (256 - keep) + (s.warm[c] >>> 0)) >>> 8) & 0xff00ff) | ((((f & 0xff00) * (256 - keep) + s.cool[c]) >> 8) & 0xff00));
    display.setPixel(x, y, v >> 16, (v >> 8) & 255, v & 255);
  }
}
