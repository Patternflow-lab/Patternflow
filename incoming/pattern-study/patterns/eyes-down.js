// ===== Patternflow pattern =====
// Title:   Eyes Down
// Family:  googly
// Idea:    The pupil of a stuck-on googly eye is a loose disc that knows only which way is down, so a box of woollen pompoms tipped about in somebody's hands seems to be full of looks: the wool rolls over with its eyes glued to it, and every pupil in the box drops, swings and rattles to the same new low side.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 657
// Round:   657
// ===============================
// @matrix 64x128
// @knobs Tip=-1..1, Pompoms=0..4, Eyes=-1..1, Shag=-1..1
//
// Knob 1: Tip. Which way the box is held. Upright in the middle, near enough on its side half way out, and past that
// over until the heap lies in one top corner at -1 and in the other at 1. Every pupil goes with it.
// Knob 2: Pompoms. How many share the box, from five as wide as half the panel at 0 to a crowd of twenty-eight at 4.
// Knob 3: Eyes. What is glued to each one: a single great eye at -1, mostly pairs in the middle, a whole faceful at 1.
// Knob 4: Shag. How long the wool is. Clipped to felt at -1, and at 1 so long that it hangs and swings with the pupils.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const Q = 4096; // places are in 4096ths of a LED and turns in 2^20ths
const NE = 8; // most eyes on one
const MANY = [5, 8, 12, 19, 28], MEAN = [4250, 3400, 2720, 2120, 1650]; // how many, and their radius in 256ths of a LED
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (v) => (v > 0 ? Math.floor(Math.sqrt(v)) : 0);
// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sn = (a) => SIN[a & 1023], cs = (a) => SIN[(a + 256) & 1023];
// one colour over another, and the same with what is under it in shade
const mix = (a, b, k) => over(a, b, k, 256 - k);
function over(a, b, k, z) {
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const dim = (c, k) => ((((c & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k) >>> 8) & 0xff00);

const DYES = [0xff2e7a, 0xffc21a, 0x20c8f0, 0x7be028, 0x9a4cff, 0xff6a1a, 0xffdaa8, 0x18d0a0, 0xff3030, 0x3a66ff, 0xff9ac0, 0x9cf4c0, 0xb8a8ff, 0xe030d8];
const MATES = [6, 5, 6, 1, 0, 6, 8, 1, 1, 2, 4, 9, 1, 2]; // the yarn wound in with each
// each yarn from the dark between its tufts to the light on their tips
const RAMP = new Uint32Array(896);
for (let c = 0; c < 14; c++)
  for (let k = 0; k < 64; k++) RAMP[c * 64 + k] = k < 32 ? dim(DYES[c], k * 8 + 8) : mix(DYES[c], 0xffffff, (k - 32) * 4);

const PEARL = new Uint32Array(33); // the white of an eye, from the light round to the shade
for (let i = 0; i < 33; i++) PEARL[i] = mix(0xffffff, 0xb8c4e0, i * 8);

const TS = 64, TC = 16; // the wool is drawn once, 64 cells across and 16 to a pompom's radius
const TUFTS = 520;
// each of these is 4096 cells and then a quarter as many for small pompoms
const WOOL = [0, 1, 2].map(() => new Uint8Array(5120)); // clipped, plain and long
const NEED = new Uint8Array(5120); // how long the wool must be to reach a cell, 255 for never
const YARN = new Uint8Array(5120); // which tufts are of the other yarn: here and there, a belt, a half
let seed = 0;
function step(m) {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  seed >>>= 0;
  return (seed >>> 16) % m;
}
// tuft over tuft, from the rim in to the middle
function wool(S, L, k) {
  seed = 0x5eed1234;
  S.fill(k ? 64 : 150);
  for (let i = 0; i < TUFTS; i++) {
    const thin = k === 2 && i & 1; // long wool lies in fewer, thicker locks
    const ph = (isqrt(tdiv((TUFTS - i) * 65536, TUFTS)) * 244) >> 8, up = sn(ph);
    const th = step(1024), tw = th + step(147) - 73, len = (((L * (90 + ((192 * up) >> 14))) >> 8) * (180 + step(154))) >> 8;
    const wd = (k === 2 ? 440 : 310) + step(130), v = k === 2 ? 176 + step(80) : 184 + step(72), x0 = (cs(th) * ((up * 3768) >> 14)) >> 14, y0 = (sn(th) * ((up * 3768) >> 14)) >> 14;
    const dx = (cs(tw) * len) >> 14, dy = (sn(tw) * len) >> 14, ll = Math.max(len * len, 1);
    const yarn = (step(256) < 90 ? 1 : 0) | (iabs(y0) < 1200 ? 2 : 0) | (x0 > 0 ? 4 : 0);
    if (thin) continue;
    const ax = clip((Math.min(x0, x0 + dx) - wd + 8064) >> 8, 0, 63), bx = clip((Math.max(x0, x0 + dx) + wd + 8320) >> 8, 0, 63);
    const ay = clip((Math.min(y0, y0 + dy) - wd + 8064) >> 8, 0, 63), by = clip((Math.max(y0, y0 + dy) + wd + 8320) >> 8, 0, 63);
    for (let y = ay; y <= by; y++)
      for (let x = ax; x <= bx; x++) {
        const ux = x * 256 - 8064 - x0, uy = y * 256 - 8064 - y0, t = clip(tdiv(ux * dx + uy * dy, (ll >> 4) + 1) * 16, 0, 256);
        const ex = ux - ((dx * t) >> 8), ey = uy - ((dy * t) >> 8), r = (wd * (256 - ((t * 154) >> 8))) >> 8, e = ex * ex + ey * ey;
        if (e >= (r + 128) * (r + 128)) continue;
        const a = Math.min(r + 128 - isqrt(e), 256), p = y * TS + x;
        S[p] += (((v * (k === 2 ? 88 + ((168 * t) >> 8) : 150 + ((106 * t) >> 8))) >> 8) - S[p]) * a >> 8;
        if (k === 1 && a > 128) YARN[p] = yarn;
        if (k === 2 && a > 128) NEED[p] = Math.min(NEED[p], clip(((t - 30) * 290) >> 8, 0, 254));
      }
  }
}
for (let y = 0, p = 0; y < TS; y++) for (let x = 0; x < TS; x++, p++) NEED[p] = (x * 2 - 63) ** 2 + (y * 2 - 63) ** 2 < 760 ? 0 : 255;
wool(WOOL[0], 500, 0);
wool(WOOL[1], 1520, 1);
wool(WOOL[2], 2700, 2);
for (let y = 0, p = 4096; y < 32; y++)
  for (let x = 0; x < 32; x++, p++) {
    const q = y * 128 + x * 2;
    for (const T of [...WOOL, NEED]) T[p] = (T[q] + T[q + 1] + T[q + 64] + T[q + 65] + 2) >> 2;
    YARN[p] = YARN[q];
  }
// The light, for each 16th of a radius across and down from the middle of a pompom: how much falls on wool there, how
// far wool there can hang and how much of its shade falls on what stands behind, in 9, 9 and 7 bits.
const LAMP = new Int32Array(5776);
for (let i = 0, p = 0; i < 76; i++)
  for (let j = 0; j < 76; j++, p++) {
    const u = i * 16 - 600, v = j * 16 - 600, d = u * u + v * v, r = isqrt(d);
    const on = 226 - (d >> 10) + (d > 50000 ? Math.min((d - 50000) >> 9, 150) : 0) - tdiv(u * 41 + v * 60, Math.max(r, 228) + 28);
    LAMP[p] = clip(on, 60, 310) | (clip(((r - 100) * 14) >> 4, 0, 275) << 9) | (clip((87000 - d + 76 * u + 120 * v) >> 9, 0, 120) << 18);
  }

function newState() {
  return {
    rs: 1, acc: 0, k1: 0, k3: 0, k4: 0, want: 2, init: false, b: [], deck: DYES.map((_, i) => i), card: 0,
    lean: 0, aim: 0, pick: 400, hold: 0, way: 1, dn: 0, G: 0, gx: 0, gy: 0, next: 0, ev: 0, et: 0, turn: 0, side: 1, hand: [0, 1, 2, 3], dealt: 0,
    buf: new Uint32Array(N), cut: new Uint16Array(5120), len: 999, P: new Int32Array(1600), np: 0,
  };
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
// the next of a shuffled hand, each once before any comes again
function deal(s, hand, at) {
  const n = hand.length, j = at + rnd(s, n - at), c = hand[j];
  hand[j] = hand[at];
  hand[at] = c;
  return c;
}

// Where its eyes are glued and how big they are, in 256ths of its radius, in the three ways K3 goes between: one great
// eye, a pair, a faceful.
function face(s, b) {
  const E = b.e, sp = 82 + rnd(s, 20), up = -18 - rnd(s, 40), kind = rnd(s, 9), few = s.want > 2, n = few ? 3 + (rnd(s, 3) >> 1) : 5 + rnd(s, 3), a0 = rnd(s, 1024);
  for (let i = 0; i < NE; i++) {
    const e = { x: [0, 0, 0], y: [0, 0, 0], r: [0, 0, 0], ex: 0, ey: 0, er: 0, X: 0, Y: 0, qx: 0, qy: 0, vx: 0, vy: 0, on: 0 };
    if (i === 0) {
      e.x[0] = rnd(s, 20) - 10;
      e.y[0] = rnd(s, 20) - 10;
      e.r[0] = 208 + rnd(s, 28);
      e.x[1] = kind ? -sp : 0;
      e.y[1] = kind ? up : up >> 1;
      e.r[1] = kind ? 80 + rnd(s, 28) : 128;
      e.r[2] = 62 + rnd(s, 30);
      if (few) (e.x[2] = (cs(a0) * 112) >> 14), (e.y[2] = (sn(a0) * 112) >> 14), (e.r[2] += 24);
    } else {
      e.x[0] = E[0].x[0];
      e.y[0] = E[0].y[0];
      if (i === 1 && kind) {
        e.x[1] = sp;
        e.y[1] = up + rnd(s, 30) - 15;
        e.r[1] = 74 + rnd(s, 34);
      } else if (i === 2 && kind === 1) {
        e.x[1] = rnd(s, 20) - 10;
        e.y[1] = up + 112;
        e.r[1] = 62;
      }
      if (i < n) {
        const a = a0 + tdiv(i * 1024, few ? n : n - 1), d = (few ? 104 : 150) + rnd(s, 24);
        e.x[2] = (cs(a) * d) >> 14;
        e.y[2] = (sn(a) * d) >> 14;
        e.r[2] = (few ? 84 : 56) + rnd(s, 34);
      }
      if (!e.r[1]) {
        e.x[1] = e.x[2];
        e.y[1] = e.y[2];
      }
    }
    E.push(e);
  }
}
function look(s, b) {
  const j = s.k3 < 0 ? 0 : 1, f = s.k3 < 0 ? s.k3 + 256 : s.k3;
  for (let i = 0; i < NE; i++) {
    const e = b.e[i];
    e.ex = e.x[j] + (((e.x[j + 1] - e.x[j]) * f) >> 8);
    e.ey = e.y[j] + (((e.y[j + 1] - e.y[j]) * f) >> 8);
    // the faceful is glued on one eye after another
    e.er = j && !e.r[1] ? (e.r[2] * clip((f - i * 36 + 36) * 6, 0, 256)) >> 8 : e.r[j] + (((e.r[j + 1] - e.r[j]) * f) >> 8);
  }
}
function pompom(s) {
  const b = { x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, x0: 0, y0: 0, a0: 0, r: 0, q: 1, goal: 0, big: 0, c: 0, d: 0, yarn: 0, hx: 0, hy: 0, hu: 0, hv: 0, out: 0, e: [] };
  style(s, b);
  return b;
}
function style(s, b) {
  b.e.length = 0;
  b.x = (8 + rnd(s, 48)) * Q;
  b.y = (8 + rnd(s, 112)) * Q;
  b.a = rnd(s, 1024) * 1024;
  b.big = 206 + rnd(s, 100);
  b.c = deal(s, s.deck, s.card);
  s.card = (s.card + 1) % 14;
  b.d = MATES[b.c];
  const k = rnd(s, 8);
  b.yarn = k < 4 ? 0 : k < 6 ? 1 : k === 6 ? 2 : 4;
  face(s, b);
  look(s, b);
}
function crowd(s) {
  const n = MANY[s.want];
  while (s.b.length < n) s.b.push(pompom(s));
  for (let i = 0; i < s.b.length; i++) s.b[i].goal = i < n ? (MEAN[s.want] * s.b[i].big) >> 8 : 0;
}

// how far round a turn carries the rim
const along = (a, r) => (((a * r) >> 12) * 402) >> 10;

// what the hands do now and then
function hands(s) {
  if (s.et > 0) s.et--;
  else if (--s.next <= 0) {
    s.ev = deal(s, s.hand, s.dealt);
    s.dealt = (s.dealt + 1) & 3;
    s.et = [78, 66, 200, 64][s.ev];
    s.next = 240 + rnd(s, 420);
    s.side = rnd(s, 2) ? 1 : -1;
  } else return;
  const { ev, et } = s;
  if (ev === 0) {
    // let go of: nothing weighs anything until it lands, and it all comes up off the floor
    if (et === 77) {
      const a = 768 + (s.dn >> 6);
      for (const b of s.b) {
        const v = 1200 + rnd(s, 3600);
        b.vx += ((cs(a) * v) >> 14) + rnd(s, 3000) - 1500;
        b.vy += ((sn(a) * v) >> 14) + rnd(s, 3000) - 1500;
      }
    }
    s.G = et ? 0 : 12000;
  } else if (ev === 1) {
    // shaken
    const k = (sn(et * 62) * 1500) >> 14, a = 256 + (s.dn >> 6);
    s.gx -= (sn(a) * k) >> 14;
    s.gy += (cs(a) * k) >> 14;
  } else if (ev === 2) {
    // turned right over
    const u = 200 - et;
    s.turn = s.side * tdiv(u * u * (600 - 2 * u), 7813) * 64;
    if (!et) s.turn = 0;
  } else if (et % 21 === 0) s.G = -9000; // knocked on, from under
}

// Every so often one is lifted out from among the rest, and another dropped in where it went.
function swap(s) {
  const { b: B } = s, n = MANY[s.want];
  if (--s.pick <= 0) {
    s.pick = tdiv(3000 + rnd(s, 2000), n);
    const b = B[rnd(s, B.length)];
    if (b.goal && !b.out) b.out = 1;
  }
  for (const b of B) {
    if (b.out !== 1) continue;
    const m = b.r * 24, at = 768 + (s.dn >> 6) + rnd(s, 200) - 100; // off the edge, whichever way is up
    if (b.x > -m && b.x < W * Q + m && b.y > -m && b.y < H * Q + m) continue;
    style(s, b);
    b.goal = b.r = (MEAN[s.want] * b.big) >> 8;
    b.x = clip((W * Q) / 2 + cs(at) * 70, -m, W * Q + m);
    b.y = clip((H * Q) / 2 + sn(at) * 70, -m, H * Q + m);
    b.vx = b.vy = b.w = b.hx = b.hy = b.hu = b.hv = 0;
    b.out = 2;
  }
}

function tick(s) {
  // tipped one way, given time to settle, and tipped the other
  if (--s.hold <= 0) {
    s.hold = 90 + rnd(s, 150);
    if (rnd(s, 5)) s.way = -s.way;
    s.aim = s.way * (rnd(s, 4) ? 6000 + rnd(s, 7500) : 14000 + rnd(s, 9000));
  }
  s.lean += tdiv(s.aim - s.lean, 26);
  s.G = 430;
  s.gx = 0;
  s.gy = 0;
  hands(s);
  // down is an angle in 65536ths of a turn, and the short way round to where it is going; far over it is held firmer
  const to = s.k1 * 96 + tdiv(s.lean * (360 - iabs(s.k1)), 360) + s.turn, d = ((to - s.dn + 98304) & 65535) - 32768;
  s.dn = (s.dn + tdiv(d, 7)) & 65535;
  const a = 256 + (s.dn >> 6);
  s.gx += (cs(a) * s.G) >> 14;
  s.gy += (sn(a) * s.G) >> 14;
  swap(s);
  const { b: B, gx, gy } = s;
  for (let i = 0; i < B.length; i++) {
    const b = B[i];
    b.r += tdiv(b.goal - b.r, 9);
    if (iabs(b.goal - b.r) < 9) b.r = b.goal;
    if (b.r < 128) {
      if (!b.goal) {
        B.splice(i--, 1);
        continue;
      }
      b.r = 128;
    }
    const up = b.out === 1 ? -3 : 1;
    b.vx = clip(b.vx + gx * up - (b.vx >> 6), -14000, 14000);
    b.vy = clip(b.vy + gy * up - (b.vy >> 6), -14000, 14000);
    b.w -= b.w >> 5;
    b.x0 = b.x;
    b.y0 = b.y;
    b.a0 = b.a;
    b.x += b.vx;
    b.y += b.vy;
    b.a += b.w;
  }
  near(s);
  for (let i = 0; i < 4; i++) press(s);
  for (const b of B) {
    b.vx = b.x - b.x0;
    b.vy = b.y - b.y0;
    b.w = clip(b.a - b.a0, -60000, 60000);
    b.a &= 1048575;
    // long wool hangs, and lags behind
    b.hu += tdiv((gx - b.hx) * 3, 32) - (b.hu >> 3);
    b.hv += tdiv((gy - b.hy) * 3, 32) - (b.hv >> 3);
    b.hx = clip(b.hx + b.hu - (b.vx >> 6), -900, 900);
    b.hy = clip(b.hy + b.hv - (b.vy >> 6), -900, 900);
    const c = cs(b.a >> 10), z = sn(b.a >> 10);
    for (const e of b.e) {
      if (!e.er) {
        e.on = 0;
        continue;
      }
      roll(s, b, e, c, z);
    }
  }
}
// which are near enough to touch before the next tick
function near(s) {
  const { b: B, P } = s, n = B.length, thick = 244 + ((s.k4 + 256) >> 4); // longer wool keeps them further apart
  let k = 0;
  for (let i = 0; i < n; i++) {
    const p = B[i], rp = (p.r * thick) >> 8, m = (p.r >> 4) * (p.r >> 4);
    p.q = tdiv(10683392, p.r);
    for (let j = i + 1; j < n && k < 1600; j++) {
      const q = B[j], R = rp + ((q.r * thick) >> 8), far = R + 400, dx = (p.x - q.x) >> 4, dy = (p.y - q.y) >> 4;
      if (dx >= far || dx <= -far || dy >= far || dy <= -far || dx * dx + dy * dy >= far * far) continue;
      const mj = (q.r >> 4) * (q.r >> 4);
      P[k] = i | (j << 8);
      P[k + 1] = R;
      P[k + 2] = tdiv(mj * 256, m + mj);
      k += 4;
    }
  }
  s.np = k;
}
// everything out of everything else, the lighter one further, and what rubs turns
function press(s) {
  const { b: B, P, np } = s;
  for (let k = 0; k < np; k += 4) {
    const p = B[P[k] & 255], q = B[P[k] >> 8], R = P[k + 1], dx = (p.x - q.x) >> 4, dy = (p.y - q.y) >> 4;
    if (dx >= R || dx <= -R || dy >= R || dy <= -R) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R) continue;
    const d = Math.max(isqrt(d2), 1), v = tdiv(1048576, d), nx = (dx * v) >> 10, ny = d2 ? (dy * v) >> 10 : 1024, o = (R - d) * 10; // wool gives
    const wi = P[k + 2], wj = 256 - wi, oi = (o * wi) >> 8, oj = (o * wj) >> 8;
    p.x += (oi * nx) >> 10;
    p.y += (oi * ny) >> 10;
    q.x -= (oj * nx) >> 10;
    q.y -= (oj * ny) >> 10;
    const sx = p.x - p.x0 - q.x + q.x0, sy = p.y - p.y0 - q.y + q.y0;
    const slip = ((sy * nx - sx * ny) >> 10) - along(p.a - p.a0, p.r) - along(q.a - q.a0, q.r);
    const l = clip((-slip * 85) >> 8, -(o >> 3), o >> 3), li = (l * wi) >> 8, lj = (l * wj) >> 8;
    p.x -= (li * ny) >> 10;
    p.y += (li * nx) >> 10;
    q.x += (lj * ny) >> 10;
    q.y -= (lj * nx) >> 10;
    p.a -= (li * p.q) >> 9;
    q.a -= (lj * q.q) >> 9;
  }
  for (const p of B) {
    const r = (p.r * 250) >> 4;
    if (p.out === 1) continue;
    if (p.out === 2) {
      // on its way in over the edge
      const x = clip(p.x, r, W * Q - r), y = clip(p.y, r, H * Q - r);
      if (p.x === x && p.y === y) p.out = 0;
      p.x += clip(x - p.x, -500, 500);
      p.y += clip(y - p.y, -500, 500);
      continue;
    }
    if (p.x < r) wall(p, r - p.x, 1, 0);
    else if (p.x > W * Q - r) wall(p, p.x + r - W * Q, -1, 0);
    if (p.y < r) wall(p, r - p.y, 0, 1);
    else if (p.y > H * Q - r) wall(p, p.y + r - H * Q, 0, -1);
  }
}
function wall(p, o, nx, ny) {
  p.x += nx * o;
  p.y += ny * o;
  const slip = (p.y - p.y0) * nx - (p.x - p.x0) * ny - along(p.a - p.a0, p.r), l = clip((-slip * 85) >> 8, -(o >> 3), o >> 3);
  p.x -= l * ny;
  p.y += l * nx;
  p.a -= (l * p.q) >> 9;
}
// A pupil falls like anything else, until the rim of its eye stops it. It keeps no more than a little of the knock and
// slides on round, so it swings to rest at the bottom.
function roll(s, b, e, c, z) {
  const X = b.x + ((((e.ex * c - e.ey * z) >> 14) * b.r) >> 4), Y = b.y + ((((e.ex * z + e.ey * c) >> 14) * b.r) >> 4);
  const mx = e.on ? X - e.X : b.vx, my = e.on ? Y - e.Y : b.vy;
  e.X = X;
  e.Y = Y;
  if (!e.on) {
    e.on = 1;
    e.vx = mx;
    e.vy = my;
  }
  let rx = e.vx + s.gx - mx, ry = e.vy + s.gy - my;
  rx = clip(rx - (rx >> 6), -30000, 30000);
  ry = clip(ry - (ry >> 6), -30000, 30000);
  e.qx += rx;
  e.qy += ry;
  const L = (((e.er * b.r) >> 8) * 100) >> 8, qx = e.qx >> 4, qy = e.qy >> 4, q2 = qx * qx + qy * qy; // as far as it can go
  if (q2 > L * L) {
    const k = tdiv(1048576, isqrt(q2)), nx = (qx * k) >> 10, ny = (qy * k) >> 10, vn = (rx * nx + ry * ny) >> 10;
    e.qx = (nx * L) >> 6;
    e.qy = (ny * L) >> 6;
    if (vn > 0) {
      const k = (vn * 370) >> 8;
      rx -= (k * nx) >> 10;
      ry -= (k * ny) >> 10;
    }
    rx -= rx >> 5;
    ry -= ry >> 5;
  }
  e.vx = rx + mx;
  e.vy = ry + my;
}

export function setup() {}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  const k3 = kn(kv[2], -256, 256), want = (kn(kv[1], 0, 1024) + 128) >> 8, moved = k3 !== s.k3;
  s.k1 = kn(kv[0], -256, 256);
  s.k3 = k3;
  s.k4 = kn(kv[3], -256, 256);
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.dn = (s.k1 * 96) & 65535;
    s.next = 1000;
    s.want = want;
    crowd(s);
    for (const b of s.b) b.r = b.goal;
    for (let i = 0; i < 200; i++) tick(s);
    s.hold = 20;
    s.next = 150 + rnd(s, 150);
    s.init = true;
  } else if (want !== s.want) {
    s.want = want;
    crowd(s);
  }
  if (moved) for (const b of s.b) look(s, b);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// The wool as long as K4 has it: how much of a cell it covers, how light it is and which yarn, in 7, 6 and 3 bits.
function trim(s) {
  const { cut, k4 } = s, j = k4 < 0 ? 0 : 1, f = k4 < 0 ? k4 + 256 : k4, S = WOOL[j], L = WOOL[j + 1], long = (((k4 + 256) * 90) >> 8) + 36;
  for (let p = 0; p < 5120; p++) cut[p] = ((NEED[p] > 250 ? 0 : clip((long - NEED[p]) * 2, 0, 64)) << 9) | ((S[p] + (((L[p] - S[p]) * f) >> 8)) >> 2 << 3) | YARN[p];
  s.len = k4;
}

export function draw(display, params) {
  const s = params.st, { buf } = s;
  if (s.len !== s.k4) trim(s);
  for (let y = 0; y < H; y++) {
    // the box is lined with striped paper
    const c = mix(0x2a1478, 0x0f0638, y * 2), d = mix(0x4426a0, 0x1c0e58, y * 2);
    for (let x = 0, p = y; x < W; x++, p += H) buf[p] = (x + 4) & 8 ? c : d;
  }
  for (const b of s.b) {
    ball(s, b);
    for (let i = NE - 1; i >= 0; i--) if (b.e[i].on) eye(buf, b, b.e[i]); // the second comes out from behind the great one
  }
  for (let x = 0, p = 0; x < W; x++)
    for (let y = 0; y < H; y++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
// how much of a LED a disc covers, from the square of the way to its middle
const cover = (rr, inv, d2) => clip((((rr - d2) * inv) >> 19) + 128, 0, 256);
function ball(s, b) {
  const { buf, cut, k4 } = s, { r, yarn } = b;
  if (r < 200) return;
  const X = b.x >> 4, Y = b.y >> 4, ir = tdiv(1048576, r), c = cs(b.a >> 10), z = sn(b.a >> 10), long = (k4 + 256) >> 1;
  const small = r < 2200 ? 1 : 0, T0 = small << 12, m = (64 >> small) - 1, tc = TC >> small, g0 = b.c * 64, g1 = b.d * 64;
  // which way the wool hangs, as the pompom sees it, and how far down that puts it all
  const hx = (clip(b.hx, -512, 512) * long) >> 8, hy = (clip(b.hy, -512, 512) * long) >> 8;
  const hang = (((((hy * c - hx * z) >> 14) * tc) >> 8) << 16) + ((((hx * c + hy * z) >> 14) * tc) >> 8);
  const CX = X + ((hx * r) >> 10), CY = Y + ((hy * r) >> 10), reach = 298 + ((long * 120) >> 8), R = (r * reach) >> 8, far = reach * reach;
  // from one LED to the next in 1024ths of a cell, down in the high half of the word and across in the low
  const k = tdiv(tc << 18, r), kc = (k * c) >> 14, kz = (k * z) >> 14, on = (kc << 16) + kz;
  for (let x = Math.max((CX - R) >> 8, 0), xe = Math.min((CX + R) >> 8, W - 1); x <= xe; x++) {
    const dx = x * 256 + 128 - X, u = (dx * ir) >> 12, u2 = ((x * 256 + 128 - CX) * ir) >> 12;
    if (u2 * u2 >= far) continue;
    const e = (isqrt(far - u2 * u2) * r) >> 8, col = ((u + 608) >> 4) * 76 + 38;
    const y0 = Math.max((CY - e + 127) >> 8, 0), pe = x * H + Math.min((CY + e - 128) >> 8, H - 1), dy = y0 * 256 + 128 - Y;
    let v = dy * ir, t = ((((dy * kc - dx * kz) >> 8) + (32768 >> small)) << 16) + ((dx * kc + dy * kz) >> 8) + (32768 >> small);
    for (let p = x * H + y0; p <= pe; p++, v += ir * 256, t = (t + on) | 0) {
      const l = LAMP[col + (v >> 16)], w = (t - Math.imul((l >> 9) & 511, hang)) | 0, c = cut[T0 + (((w >> (20 + small)) & (m * (m + 1))) | ((w >> 10) & m))], a = (c >> 9) * 4;
      const q = RAMP[(c & yarn ? g1 : g0) + Math.min((((c >> 3) & 63) * (l & 511)) >> 8, 63)];
      buf[p] = over(buf[p], q, a, ((256 - a) * (256 - (l >> 18))) >> 8); // what stands behind is in its shade
    }
  }
}
function eye(buf, b, e) {
  const r = (e.er * b.r) >> 8;
  if (r < 300) return;
  const X = e.X >> 4, Y = e.Y >> 4, deep = clip((r - 700) >> 1, 0, 140), rs = deep ? r + 90 : r, fx = deep ? 40 : 0, fy = deep ? 130 : 0; // its shadow, but none from a tiny one
  const ir = tdiv(262144, r), is = tdiv(262144, rs), slope = tdiv(737280, r), rr = r * r, out = (r + 128) * (r + 128), ss = rs * rs, so = (rs + 128) * (rs + 128);
  for (let x = Math.max((X - r) >> 8, 0), xe = Math.min((X + rs + fx) >> 8, W - 1); x <= xe; x++) {
    const dx = x * 256 + 128 - X, xx = dx * dx, sx = (dx - fx) * (dx - fx);
    for (let y = Math.max((Y - isqrt(out - xx) + 127) >> 8, 0), p = x * H + y, ye = Math.min((Y + fy - 128 + isqrt(so - sx)) >> 8, H - 1); y <= ye; y++, p++) {
      const dy = y * 256 + 128 - Y, w = cover(rr, ir, xx + dy * dy);
      buf[p] = over(buf[p], PEARL[clip(((dx + dy * 2 + r) * slope) >> 21, 0, 32)], w, ((256 - w) * (256 - ((cover(ss, is, sx + (dy - fy) * (dy - fy)) * deep) >> 8))) >> 8);
    }
  }
  // the pupil, and in one wide enough to spare the LEDs the light it carries about
  dot(buf, X + (e.qx >> 4), Y + (e.qy >> 4), (r * 156) >> 8, 0x060410);
  if (r > 1700) dot(buf, X + (e.qx >> 4) - ((r * 46) >> 8), Y + (e.qy >> 4) - ((r * 52) >> 8), (r * 54) >> 8, 0xffffff);
}
function dot(buf, X, Y, r, c) {
  const ir = tdiv(262144, r), rr = r * r, out = (r + 128) * (r + 128);
  for (let x = Math.max((X - r) >> 8, 0), xe = Math.min((X + r) >> 8, W - 1); x <= xe; x++) {
    const dx = x * 256 + 128 - X, xx = dx * dx, e = isqrt(out - xx);
    for (let y = Math.max((Y - e + 127) >> 8, 0), p = x * H + y, ye = Math.min((Y + e - 128) >> 8, H - 1); y <= ye; y++, p++) {
      const dy = y * 256 + 128 - Y;
      buf[p] = mix(buf[p], c, cover(rr, ir, xx + dy * dy));
    }
  }
}
