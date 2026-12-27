// ===== Patternflow pattern =====
// Title:   One Door Closes
// Family:  enfilade
// Idea:    x
// Author:  patternflow-lab
// Date:    2026-12-27
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: x. Pattern round 739
// Round:   739
// ===============================
// @matrix 64x128
// @knobs Ajar=-1..1, Rooms=0..4, Bend=-1..1, Paint=0..1
// Buttons: K1 tap slams the next door in your face, and another one opens.
//
// Everything is integers, so the device copy next to this file lands on the same LED.
//
const W = 64, H = 128, TICK = 16667, SUB = 4, HALF = 512, TALL = 1024, THICK = 70, LENS = 819, NEAR = 24, SEE = 8, RINGS = 16;
const ROOMS = [ // ceiling, the wall ahead, the wall on the left, the wall on the right, the floor
  [0xff9cc4, 0xff3c8c, 0xc01474, 0xff68a8, 0x840c60], [0xfff2a8, 0xffcc28, 0xf08a10, 0xffe060, 0xd84c0c], [0x60b4ff, 0x2060f4, 0x1030ac, 0x3c84ff, 0x101870],
  [0xffb888, 0xff6820, 0xd43010, 0xff8c44, 0x981a1c], [0xa4f4e4, 0x1cc0bc, 0x087c98, 0x50dcd0, 0x084870], [0xd4a8ff, 0x8838ec, 0x5018b0, 0xa464ff, 0x300c80],
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const div = (a, b) => Math.trunc(a / b);
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const ints = (n) => new Int32Array(n);
const sine = (i) => { const v = i * (512 - i); return Math.floor((v * 16384 * 4) / (327680 - v)); }; // Bhaskara's, Q14, half a turn in 512
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), seed: 0, cur: 1, at: 0, v: 0, ex: 0, shut: 0, wait: 0,
  off: ints(RINGS), wide: ints(RINGS), top: ints(RINGS), kind: ints(RINGS), paint: ints(RINGS), leaf: ints(RINGS), open: ints(RINGS), vel: ints(RINGS),
  z: ints(SEE + 2), c: ints(SEE + 2), RB: ints(H), G: ints(H) });

function build(s, n, salt) { // the wall at the end of room n, its doorway and its door, and what the room is painted
  const i = n & (RINGS - 1), p = (n - 1) & (RINGS - 1), h = hash(s.seed + n * 7 + salt);
  s.wide[i] = 210 + (h & 127), s.off[i] = div((((h >>> 7) & 255) - 128) * (430 - s.wide[i]), 128), s.top[i] = -780 + ((h >>> 15) & 511);
  s.kind[i] = [0, 1, 2, 0, 1, 3, 1, 4][(h >>> 24) & 7], s.open[i] = s.vel[i] = 0;
  s.paint[i] = (s.paint[p] + 1 + ((h >>> 27) % 4)) % 6;
  s.leaf[i] = (s.paint[i] + 1 + ((h >>> 20) % 4)) % 6;
}
const deep = (s) => (s.k[1] < 512 ? 2400 - ((s.k[1] * 1250) >> 9) : 1150 - (((s.k[1] - 512) * 470) >> 9)); // how long a room is
function step(s) {
  const { k } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  const D = deep(s), gone = (s.at * D) >> 16, trig = k[0] < 0 ? mix(1500, 640, -k[0]) : mix(1500, 9000, k[0]);
  for (let j = 0; j < SEE; j++) {
    const i = (s.cur + j) & (RINGS - 1), z = (j + 1) * D - gone;
    let to = z < trig ? 4096 : z < trig + 900 ? 260 : 0;
    if (j === 0 && s.shut > 0) to = 0;
    s.vel[i] += ((to - s.open[i]) * (j === 0 && s.shut > 0 ? 60 : 14)) >> 10;
    s.vel[i] -= (s.vel[i] * 150) >> 10;
    s.open[i] += s.vel[i];
    if (s.open[i] < 0) s.open[i] = 0, s.vel[i] = 0;
  }
  if (s.shut > 0) s.shut--;
  const i0 = s.cur & (RINGS - 1), dist = D - gone;
  const vt = s.open[i0] > 2300 ? 30 : clip((dist - 640) >> 4, s.shut > 0 ? -14 : 0, 30); // world units a tick
  s.v += ((vt * 256 - s.v) * 22) >> 8;
  s.at += Math.floor((s.v * 256) / D);
  if (s.at < 0) s.at = 0;
  const f = clip(div(Math.max(0, dist) * 256, D), 0, 256), e = (f * f * (768 - 2 * f)) >> 16; // the eye heads for the next doorway
  s.ex = mix(s.off[i0], s.off[(s.cur - 1) & (RINGS - 1)], e);
  if (s.at >= 65536) { s.at -= 65536, s.cur++; build(s, s.cur + SEE, 0); }
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) { s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0; for (let n = 0; n <= 1 + SEE; n++) build(s, n, 0); s.at = 9000; }
  if (input && input.btnPressed && input.btnPressed[0] && s.shut === 0) { s.shut = 50; }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
export function draw(display, params) {
  const s = params.st, { z, c, RB, G } = s, D = deep(s), gone = (s.at * D) >> 16, curve = s.k[2];
  let col = 0;
  const px = ints(H * 3);
  for (let j = 0; j <= SEE; j++) { z[j] = j * D - gone; c[j] = (((z[j] * z[j]) >> 10) * curve) >> 9; }
  const Y = (h, t) => 1024 + div(h * LENS, t); // where a height is at a depth, 16ths of an LED
  const span = (a, b, rgb) => {
    if (b <= a) return;
    if (a < 0) a = 0; if (b > H * 16) b = H * 16;
    const rb = rgb & 0xff00ff, g = (rgb >> 8) & 255;
    for (let v = a >> 4; v * 16 < b; v++) { const o = Math.min(b, v * 16 + 16) - Math.max(a, v * 16); RB[v] += rb * o, G[v] += g * o; }
  };
  for (let i = 0; i < W * SUB; i++) {
    if (i % SUB === 0) RB.fill(0), G.fill(0);
    const u = (2 * i + 1 - W * SUB) * 10; // Q12
    let y0 = 0, y1 = H * 16, done = false;
    for (let j = 0; j < SEE && !done; j++) {
      const n = (s.cur + j) & (RINGS - 1), b = (n - 1) & (RINGS - 1), room = ROOMS[s.paint[n]], zk = z[j + 1];
      // the side walls
      const sl = div((c[j + 1] - c[j]) * 4096, D), q = u - sl;
      const edge = c[j + 1] - ((sl * zk) >> 12) - s.ex;
      let end = zk, side = 0;
      if (q > 0) { const t = div((edge + HALF) * 4096, q); if (t < end) end = t, side = 1; } else if (q < 0) { const t = div((edge - HALF) * 4096, q); if (t < end) end = t, side = -1; }
      if (end < NEAR) end = NEAR;
      // the light that comes in over the floor
      const w = s.wide[n], x0 = c[j + 1] + s.off[n] - s.ex, kind = s.kind[n], op = Math.min(4096, s.open[n]);
      const floor = (a, bb) => { // from a, further off, to bb, nearer
        if (bb <= a) return;
        if (op > 40) {
          const turn = kind < 3 ? 4096 - Math.trunc(sine(Math.min(511, 256 + (op * 256 >> 12))) / 4) : op;
          let l = x0 - w, r = x0 + w; const got = (w * 2 * turn) >> 12;
          if (kind === 0 || kind === 3) l = r - got; else if (kind === 1) r = l + got; else if (kind === 2) l = x0 - (got >> 1), r = x0 + (got >> 1);
          // along the column: l - p d <= u t <= r + p d with d = zk - t
          const p = 500, P = 1500, reach = 200 + ((op * 900) >> 12); let ta = Math.max(NEAR, zk - reach), tb = zk;
          const cut = (m, k0, up) => { if (m === 0) { if ((k0 > 0) === up) tb = -1; return; } const t = div(k0 * 4096, m); if ((m > 0) === up) ta = Math.max(ta, t); else tb = Math.min(tb, t); };
          cut(u - p, l - ((p * zk) >> 12), true); cut(u + P, r + ((P * zk) >> 12), false);
          if (tb > ta) {
            const la = clip(Y(TALL, tb), a, bb), lb = clip(Y(TALL, ta), a, bb), lit = ROOMS[s.paint[(n + 1) & (RINGS - 1)]][0];
            span(a, la, room[4]), span(la, lb, lit), span(lb, bb, room[4]);
            return;
          }
        }
        span(a, bb, room[4]);
      };
      // the door that was opened into this room
      const kd = s.kind[b];
      if (kd < 3) for (let m = kd === 2 ? 0 : kd; m <= (kd === 2 ? 1 : kd); m++) {
        const wb = s.wide[b], len = kd === 2 ? wb : wb * 2, sg = m ? 1 : -1; // m 0 hangs on the left, 1 on the right
        const ang = (s.open[b] * 270) >> 12, cs = sine(clip(256 + ang, 0, 512)) * 1, sn = sine(ang);
        const cosv = ang <= 256 ? cs : -sine(clip(ang - 256, 0, 512));
        const hx = c[j] + s.off[b] + sg * wb - s.ex, hz = z[j] + THICK, dx = -sg * cosv, dz = sn; // Q14
        const den = dx - ((u * dz) >> 12);
        if (den === 0) continue;
        const along = div((((u * hz) >> 12) - hx) * 16384, den);
        if (along < 0 || along > len) continue;
        const t = hz + ((dz * along) >> 14);
        if (t < NEAR || t >= end) continue;
        const la = clip(Y(s.top[b], t), y0, y1), lb = clip(Y(TALL, t), y0, y1), tone = ROOMS[s.leaf[b]];
        floor(lb, y1), span(la, lb, tone[sg > 0 ? (cosv > 8000 ? 1 : 2) : (cosv > 8000 ? 1 : 3)]);
        y1 = la;
      }
      const yc = clip(Y(-TALL, end), y0, y1), yf = clip(Y(TALL, end), y0, y1);
      span(y0, yc, room[0]), floor(yf, y1), y0 = yc, y1 = yf;
      if (side) { span(y0, y1, room[side > 0 ? 3 : 2]); done = true; break; }
      const x = (u * zk) >> 12, dx = x - x0;
      if (dx < -w || dx >= w) { span(y0, y1, room[1]); done = true; break; }
      const yl = clip(Y(s.top[n], zk), y0, y1);
      span(y0, yl, room[1]), y0 = yl;
      const tone = ROOMS[s.leaf[n]];
      if (kind === 3 && dx < w - ((op * w * 2) >> 12)) { span(y0, y1, tone[1]); done = true; break; }
      if (kind === 4) { const ye = clip(Y(TALL - (((TALL - s.top[n]) * op) >> 12), zk), y0, y1); span(y0, ye, tone[1]), y0 = ye; }
      const far = zk + THICK, x2 = ((u * far) >> 12) - x0, next = ROOMS[s.paint[(n + 1) & (RINGS - 1)]];
      if (x2 < -w || x2 >= w) { const t = Math.max(NEAR, div((x0 + (x2 < 0 ? -w : w)) * 4096, u)), a = clip(Y(s.top[n], t), y0, y1), bb = clip(Y(TALL, t), y0, y1); span(y0, a, next[2]), span(bb, y1, next[0]), span(a, bb, next[x2 < 0 ? 2 : 3]); done = true; break; }
      const a = clip(Y(s.top[n], far), y0, y1), bb = clip(Y(TALL, far), y0, y1);
      span(y0, a, next[2]), span(bb, y1, next[0]), y0 = a, y1 = bb;
      if (y0 >= y1) done = true;
    }
    if (!done) span(y0, y1, 0xfffae8);
    if (i % SUB === SUB - 1) { for (let v = 0; v < H; v++) display.setPixel(col, v, (RB[v] >>> 22) & 255, G[v] >> 6, (RB[v] >> 6) & 255); col++; }
  }
}
