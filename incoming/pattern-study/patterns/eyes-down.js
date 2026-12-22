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
// Knob 1: Tip. Which way the box is held. Upright in the middle, on its side half way out either way and upside down at
// both ends: the heap pours to the new floor and every pupil goes with it.
// Knob 2: Pompoms. How many share the box, from five as wide as half the panel at 0 to a crowd of forty at 4.
// Knob 3: Eyes. What is glued to each one: a single great eye at -1, mostly pairs in the middle, a whole faceful at 1.
// Knob 4: Shag. How long the wool is. Clipped to felt at -1, and at 1 so long that it hangs and swings with the pupils.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const NB = 48; // most pompoms, those on their way out among them
const NE = 8; // most eyes on one
const MANY = [5, 8, 13, 23, 40], MEAN = [4250, 3400, 2660, 2000, 1500]; // how many, and their radius in 256ths of a LED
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
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const dim = (c, k) => ((((c & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k) >>> 8) & 0xff00);

const DYES = [0xff2e7a, 0xffc21a, 0x20c8f0, 0x7be028, 0x9a4cff, 0xff6a1a, 0xfff0e0, 0x18d0a0, 0xff3030, 0x3a66ff];
const MATES = [6, 5, 6, 1, 0, 6, 8, 1, 1, 2]; // the yarn wound in with each
// each yarn from the dark between its tufts to the light on their tips
const RAMP = new Uint32Array(640);
for (let c = 0; c < 10; c++)
  for (let k = 0; k < 64; k++) RAMP[c * 64 + k] = k < 32 ? dim(DYES[c], k * 8 + 8) : mix(DYES[c], 0xffffff, (k - 32) * 4);

const TS = 64, TC = 16; // the wool is drawn once, 64 cells across and 16 to a pompom's radius
const TUFTS = 520;
const WOOL = [new Uint8Array(4096), new Uint8Array(4096), new Uint8Array(4096)]; // clipped, plain and long
const NEED = new Uint8Array(4096); // how long the wool must be to reach a cell
const YARN = new Uint8Array(4096); // which tufts are of the other yarn: here and there, a belt, a half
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
        S[p] += (((v * (k === 2 ? 88 + ((168 * t) >> 8) : 108 + ((148 * t) >> 8))) >> 8) - S[p]) * a >> 8;
        if (k === 1 && a > 128) YARN[p] = yarn;
        if (k === 2 && a > 128) NEED[p] = Math.min(NEED[p], clip(((t - 30) * 290) >> 8, 0, 254));
      }
  }
}
NEED.fill(255);
for (let y = 0, p = 0; y < TS; y++)
  for (let x = 0; x < TS; x++, p++) {
    const u = x * 2 - 63, v = y * 2 - 63;
    if (u * u + v * v < 760) NEED[p] = 0;
  }
wool(WOOL[0], 500, 0);
wool(WOOL[1], 1520, 1);
wool(WOOL[2], 2700, 2);
// a quarter of the cells, for small pompoms
const SMALL = [0, 1, 2, 3, 4].map(() => new Uint8Array(1024));
for (let y = 0, p = 0; y < 32; y++)
  for (let x = 0; x < 32; x++, p++) {
    const q = y * 128 + x * 2;
    for (let i = 0; i < 3; i++) SMALL[i][p] = (WOOL[i][q] + WOOL[i][q + 1] + WOOL[i][q + 64] + WOOL[i][q + 65] + 2) >> 2;
    SMALL[3][p] = (NEED[q] + NEED[q + 1] + NEED[q + 64] + NEED[q + 65] + 2) >> 2;
    SMALL[4][p] = YARN[q];
  }
// by the square of the way out from the middle, 128 to the radius: the light on wool there, how far it can hang,
// and how much of the light's own side it still shows
const ROUND = new Int32Array(768), HANG = new Int32Array(768), LEAN = new Int32Array(768);
for (let i = 0; i < 768; i++) {
  const d = i * 512;
  ROUND[i] = 226 - (d >> 10) + (d > 50000 ? Math.min((d - 50000) >> 9, 150) : 0);
  HANG[i] = clip((isqrt(d) - 100) * 14, 0, 4400);
  LEAN[i] = d > 52000 ? tdiv(58400, isqrt(d)) : 256;
}

function newState() {
  return {
    rs: 1, acc: 0, k1: 0, k3: 0, k4: 0, want: 2, init: false, b: [], deck: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], card: 0,
    lean: 0, aim: 0, hold: 0, way: 1, dn: 0, G: 0, gx: 0, gy: 0, next: 0, ev: 0, et: 0, turn: 0, side: 1, hand: [0, 1, 2, 3], dealt: 0,
    buf: new Uint32Array(N),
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
  const E = b.e, sp = 82 + rnd(s, 20), up = -18 - rnd(s, 40), kind = rnd(s, 9), n = 5 + rnd(s, 3), a0 = rnd(s, 1024);
  for (let i = 0; i < NE; i++) {
    const e = { x: [0, 0, 0], y: [0, 0, 0], r: [0, 0, 0], ex: 0, ey: 0, er: 0, X: 0, Y: 0, qx: 0, qy: 0, vx: 0, vy: 0, on: 0 };
    if (i === 0) {
      e.x[0] = rnd(s, 40) - 20;
      e.y[0] = rnd(s, 40) - 20;
      e.r[0] = 146 + rnd(s, 26);
      e.x[1] = kind ? -sp : 0;
      e.y[1] = kind ? up : up >> 1;
      e.r[1] = kind ? 80 + rnd(s, 28) : 128;
      e.r[2] = 56 + rnd(s, 30);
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
        const a = a0 + tdiv(i * 1024, n - 1), d = 138 + rnd(s, 30);
        e.x[2] = (cs(a) * d) >> 14;
        e.y[2] = (sn(a) * d) >> 14;
        e.r[2] = 46 + rnd(s, 32);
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
  for (const e of b.e) {
    e.ex = e.x[j] + (((e.x[j + 1] - e.x[j]) * f) >> 8);
    e.ey = e.y[j] + (((e.y[j + 1] - e.y[j]) * f) >> 8);
    e.er = e.r[j] + (((e.r[j + 1] - e.r[j]) * f) >> 8);
  }
}
// Places are in 4096ths of a LED and turns in 2^20ths.
function pompom(s) {
  const b = { x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0, x0: 0, y0: 0, a0: 0, r: 0, goal: 0, big: 0, c: 0, d: 0, yarn: 0, hx: 0, hy: 0, hu: 0, hv: 0, e: [] };
  b.x = (8 + rnd(s, 48)) * 4096;
  b.y = (8 + rnd(s, 112)) * 4096;
  b.a = rnd(s, 1024) * 1024;
  b.big = 206 + rnd(s, 100);
  b.c = deal(s, s.deck, s.card);
  s.card = (s.card + 1) % 10;
  b.d = MATES[b.c];
  const k = rnd(s, 8);
  b.yarn = k < 4 ? 0 : k < 6 ? 1 : k === 6 ? 2 : 4;
  face(s, b);
  look(s, b);
  return b;
}
function crowd(s) {
  const n = MANY[s.want];
  while (s.b.length < n) s.b.push(pompom(s));
  for (let i = 0; i < s.b.length; i++) s.b[i].goal = i < n ? (MEAN[s.want] * s.b[i].big) >> 8 : 0;
}

// how far round a turn carries the rim, and how much of a turn a way along the rim is
const along = (a, r) => (((a * r) >> 12) * 402) >> 10;
const about = (l, r) => tdiv(l * 10433, r);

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
    // let go of: nothing weighs anything until it lands
    if (et === 77) for (const b of s.b) (b.vx += rnd(s, 1500) - 750), (b.vy += rnd(s, 1500) - 750);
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
  // down is an angle in 65536ths of a turn, and the short way round to where it is going
  const to = s.k1 * 128 + s.lean + s.turn, d = ((to - s.dn + 98304) & 65535) - 32768;
  s.dn = (s.dn + tdiv(d, 7)) & 65535;
  const a = 256 + (s.dn >> 6);
  s.gx += (cs(a) * s.G) >> 14;
  s.gy += (sn(a) * s.G) >> 14;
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
    b.vx = clip(b.vx + gx - (b.vx >> 6), -14000, 14000);
    b.vy = clip(b.vy + gy - (b.vy >> 6), -14000, 14000);
    b.w -= b.w >> 5;
    b.x0 = b.x;
    b.y0 = b.y;
    b.a0 = b.a;
    b.x += b.vx;
    b.y += b.vy;
    b.a += b.w;
  }
  for (let it = 0; it < 5; it++) press(s);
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
// everything out of everything else, the lighter one further, and what rubs turns
function press(s) {
  const B = s.b, n = B.length;
  const thick = 244 + ((s.k4 + 256) >> 4); // longer wool keeps them further apart
  for (let i = 0; i < n; i++) {
    const p = B[i], rp = (p.r * thick) >> 8;
    for (let j = i + 1; j < n; j++) {
      const q = B[j], R = rp + ((q.r * thick) >> 8), dx = (p.x - q.x) >> 4, dy = (p.y - q.y) >> 4;
      if (dx >= R || dx <= -R || dy >= R || dy <= -R) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R) continue;
      const d = Math.max(isqrt(d2), 1), nx = tdiv(dx * 1024, d), ny = d2 ? tdiv(dy * 1024, d) : 1024, o = (R - d) * 10; // wool gives
      const mi = (p.r >> 4) * (p.r >> 4), mj = (q.r >> 4) * (q.r >> 4), wi = tdiv(mj * 256, mi + mj), wj = 256 - wi;
      const oi = (o * wi) >> 8, oj = (o * wj) >> 8;
      p.x += (oi * nx) >> 10;
      p.y += (oi * ny) >> 10;
      q.x -= (oj * nx) >> 10;
      q.y -= (oj * ny) >> 10;
      const sx = p.x - p.x0 - q.x + q.x0, sy = p.y - p.y0 - q.y + q.y0;
      const slip = ((sy * nx - sx * ny) >> 10) - along(p.a - p.a0, p.r) - along(q.a - q.a0, q.r);
      const l = clip(tdiv(-slip, 3), -(o >> 3), o >> 3), li = (l * wi) >> 8, lj = (l * wj) >> 8;
      p.x -= (li * ny) >> 10;
      p.y += (li * nx) >> 10;
      q.x += (lj * ny) >> 10;
      q.y -= (lj * nx) >> 10;
      p.a -= about(2 * li, p.r);
      q.a -= about(2 * lj, q.r);
    }
  }
  for (const p of B) {
    const r = (p.r * 250) >> 4;
    wall(p, r - p.x, 1, 0);
    wall(p, p.x + r - W * 4096, -1, 0);
    wall(p, r - p.y, 0, 1);
    wall(p, p.y + r - H * 4096, 0, -1);
  }
}
function wall(p, o, nx, ny) {
  if (o <= 0) return;
  p.x += nx * o;
  p.y += ny * o;
  const slip = (p.y - p.y0) * nx - (p.x - p.x0) * ny - along(p.a - p.a0, p.r), l = clip(tdiv(-slip, 3), -(o >> 3), o >> 3);
  p.x -= l * ny;
  p.y += l * nx;
  p.a -= about(2 * l, p.r);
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
  const L = (((e.er * b.r) >> 8) * 112) >> 8, qx = e.qx >> 4, qy = e.qy >> 4, q2 = qx * qx + qy * qy; // as far as it can go
  if (q2 > L * L) {
    const q = isqrt(q2), nx = tdiv(qx * 1024, q), ny = tdiv(qy * 1024, q), vn = (rx * nx + ry * ny) >> 10;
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
    s.dn = (s.k1 * 128) & 65535;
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

export function draw(display, params) {
  const s = params.st, { buf } = s;
  for (let y = 0; y < H; y++) {
    const c = mix(0x4a24a0, 0x180a50, y * 2);
    for (let x = 0, p = y; x < W; x++, p += H) buf[p] = c;
  }
  for (const b of s.b) {
    ball(s, b);
    for (const e of b.e) if (e.on) eye(buf, b, e);
  }
  for (let x = 0, p = 0; x < W; x++)
    for (let y = 0; y < H; y++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
function ball(s, b) {
  const { buf, k4 } = s, r = b.r;
  if (r < 200) return;
  const X = b.x >> 4, Y = b.y >> 4, ir = tdiv(1048576, r), c = cs(b.a >> 10), z = sn(b.a >> 10);
  const small = r < 2200, T = small ? SMALL : WOOL, j = k4 < 0 ? 0 : 1, f = k4 < 0 ? k4 + 256 : k4, S = T[j], S2 = T[j + 1], Q = small ? SMALL[3] : NEED, Y2 = small ? SMALL[4] : YARN;
  const sh = small ? 1 : 0, ts = 6 - sh, lim = 64 >> sh, tc = TC >> sh, mid = 8192 >> sh;
  const long = (k4 + 256) >> 1; // 0 to 256
  const reach = 296 + ((long * 150) >> 8), R = (r * reach) >> 8, far = reach * reach;
  const g0 = b.c * 64, g1 = b.d * 64, { yarn } = b;
  // which way the wool hangs, as the pompom sees it
  const hu = ((b.hx * c + b.hy * z) >> 14) * long >> 8, hv = ((b.hy * c - b.hx * z) >> 14) * long >> 8;
  const ox = (((b.hx * long) >> 8) * r) >> 10, oy = (((b.hy * long) >> 8) * r) >> 10; // and how far down that puts it all
  for (let x = Math.max((X + ox - R) >> 8, 0); x <= Math.min((X + ox + R) >> 8, W - 1); x++) {
    const u = ((x * 256 + 128 - X) * ir) >> 12, uu = u * u, u2 = ((x * 256 + 128 - X - ox) * ir) >> 12;
    if (u2 * u2 >= far) continue;
    const e = (isqrt(far - u2 * u2) * r) >> 8;
    for (let y = Math.max((Y + oy - e) >> 8, 0), p = x * H + y, ye = Math.min((Y + oy + e) >> 8, H - 1); y <= ye; y++, p++) {
      const v = ((y * 256 + 128 - Y) * ir) >> 12, d = uu + v * v, i = Math.min(d >> 9, 767), h = HANG[i];
      const tu = ((((u * c + v * z) >> 14) - ((h * hu) >> 14)) * tc + mid) >> 8, tv = ((((v * c - u * z) >> 14) - ((h * hv) >> 14)) * tc + mid) >> 8;
      let a = 0, q = 0;
      if (tu >= 0 && tv >= 0 && tu < lim && tv < lim) {
        q = (tv << ts) + tu;
        a = clip((long + 36 - Q[q]) * 8, 0, 256);
      }
      if (a < 256) {
        // what stands behind is in its shade
        const w = clip((92000 - (d - 76 * u - 120 * v + 5000)) >> 9, 0, 120);
        if (w) buf[p] = dim(buf[p], 256 - w);
      }
      if (!a) continue;
      const wool = S[q] + (((S2[q] - S[q]) * f) >> 8), li = clip(ROUND[i] - ((((u * 41 + v * 60) >> 8) * LEAN[i]) >> 8), 60, 310);
      const col = RAMP[(Y2[q] & yarn ? g1 : g0) + Math.min((wool * li) >> 10, 63)];
      buf[p] = a > 255 ? col : mix(buf[p], col, a);
    }
  }
}
// how much of a LED a disc covers, from the square of the way to its middle
const cover = (r, inv, d2) => (d2 >= (r + 128) * (r + 128) ? 0 : r > 128 && d2 <= (r - 128) * (r - 128) ? 256 : clip((((r * r - d2) * inv) >> 20) + 128, 0, 256));
function eye(buf, b, e) {
  const r = (e.er * b.r) >> 8;
  if (r < 200) return;
  const X = e.X >> 4, Y = e.Y >> 4, rp = (r * 143) >> 8, px = X + (e.qx >> 4), py = Y + (e.qy >> 4), rh = Math.max(r >> 2, 130), hx = X - ((r * 90) >> 8), hy = Y - ((r * 100) >> 8);
  const ir = tdiv(524288, r), ip = tdiv(524288, rp), ih = tdiv(524288, rh), is = tdiv(23040, r), rs = r + 90;
  const iS = tdiv(524288, rs);
  for (let x = Math.max((X - r - 200) >> 8, 0); x <= Math.min((X + r + 260) >> 8, W - 1); x++) {
    const cx = x * 256 + 128, dx = cx - X;
    for (let y = Math.max((Y - r - 128) >> 8, 0), p = x * H + y; y <= Math.min((Y + r + 330) >> 8, H - 1); y++, p++) {
      const cy = y * 256 + 128, dy = cy - Y, w = cover(r, ir, dx * dx + dy * dy);
      if (w < 256) {
        const k = cover(rs, iS, (dx - 40) * (dx - 40) + (dy - 130) * (dy - 130));
        if (k) buf[p] = dim(buf[p], 256 - ((k * 140) >> 8));
        if (!w) continue;
      }
      let q = mix(0xffffff, 0xb8c4e0, clip(((dx + dy * 2 + r) * is) >> 8, 0, 256));
      const k = cover(rp, ip, (cx - px) * (cx - px) + (cy - py) * (cy - py));
      if (k) {
        q = mix(q, 0x060410, k);
        const g = cover(rh, ih, (cx - hx) * (cx - hx) + (cy - hy) * (cy - hy));
        if (g) q = mix(q, 0xffffff, g);
      }
      buf[p] = w > 255 ? q : mix(buf[p], q, w);
    }
  }
}
