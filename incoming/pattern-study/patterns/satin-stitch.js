// ===== Patternflow pattern =====
// Title:   Satin Stitch
// Family:  satinstitch
// Idea:    Silk is bright where it lies across the light and dark where it lies along it, so flowers worked in satin stitch, every petal's threads laid their own way, take turns to blaze as a lamp is walked round the cloth, and a flower seems to turn while nothing in it moves, and all the while a needle fills one drawing after another and pulls out the oldest.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 652
// Round:   652
// ===============================
// @matrix 64x128
// @knobs Lay=-1..1, Blooms=0..4, Fill=-1..1, Floss=-1..1
//
// Knob 1: Lay. Which way the threads lie. At -1 every thread of a flower lies one way and the whole
// flower lights and darkens at once; in the middle each petal is laid along itself with a crease down
// it; at 1 every petal lies across the one beside it, so half of them blaze while the other half are dark.
// Knob 2: Blooms. How many flowers there are: one that fills the panel at 0, four in the middle, eleven
// at 4.
// Knob 3: Fill. How much of the cloth is worked: only the edges of things at -1, whole petals in the
// middle, and at 1 the cloth itself, in rounds of thread about every flower that lie over the leaves.
// Knob 4: Floss. What is in the basket: one colour at -1, spun as thick cord, a few colours to a flower in
// the middle, and at 1 the finest silk, smooth as a mirror, in a new colour for every petal.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const MG = 11; // most flowers
const IDS = 128; // places in a flower and its leaves, two to a petal
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (v) => (v > 0 ? Math.floor(Math.sqrt(v)) : 0);
const hyp = (a, b) => isqrt(a * a + b * b);
const hash = (a, b) => {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
  return (h ^ (h >>> 16)) & 255;
};

// Bhaskara's sine, 2048 to the turn, Q14
const SIN = new Int32Array(2048);
for (let a = 0; a < 2048; a++) {
  const p = a & 1023, q = p * (1024 - p);
  const v = tdiv(16384 * 4 * (q >> 2), 327680 - (q >> 2));
  SIN[a] = a < 1024 ? v : -v;
}
const sn = (a) => SIN[a & 2047], cs = (a) => SIN[(a + 512) & 2047];
// the angle whose tangent is i / 256, an eighth of a turn 256
const ATN = new Int32Array(257);
for (let i = 0, a = 0; i < 257; i++) {
  while (a < 256 && SIN[a + 1] * 256 <= SIN[a + 513] * i) a++;
  ATN[i] = a;
}
const atan2 = (y, x) => {
  const ax = iabs(x), ay = iabs(y);
  if (!ax && !ay) return 0;
  let a = ax >= ay ? ATN[tdiv(ay * 256, ax)] : 512 - ATN[tdiv(ax * 256, ay)];
  if (x < 0) a = 1024 - a;
  return (y < 0 ? -a : a) & 2047;
};
// how bright a thread is by how it lies to the light, half a turn 1024
const SHEEN = new Uint8Array(1024);
for (let a = 0; a < 1024; a++) {
  const x = SIN[a] >> 6;
  SHEEN[a] = clip((x * x * x) >> 16, 0, 255);
}
// what sets a thread apart from the next: how it leans and how bright it is
const LEAN = new Int32Array(256), SHINE = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  LEAN[i] = ((hash(i, 11) - 128) * 60) >> 7;
  SHINE[i] = 214 + ((hash(i, 29) * 84) >> 8);
}

// Threads: in the dark, as they are, in the light
const DYE = [
  [[78, 0, 14], [232, 24, 36], [255, 160, 116]], // red
  [[84, 16, 0], [250, 92, 12], [255, 210, 120]], // orange
  [[92, 46, 0], [250, 176, 20], [255, 246, 170]], // yellow
  [[0, 44, 30], [12, 146, 84], [150, 246, 150]], // green
  [[0, 34, 66], [0, 134, 196], [130, 234, 255]], // blue
  [[66, 0, 50], [228, 36, 140], [255, 170, 222]], // pink
  [[74, 60, 58], [214, 198, 186], [255, 255, 246]], // cream
  [[34, 8, 78], [112, 58, 222], [204, 176, 255]], // violet
  [[26, 50, 0], [112, 168, 16], [226, 252, 130]], // lime
  [[0, 50, 54], [0, 160, 150], [170, 255, 226]], // teal
];
const RAMP = new Int32Array(DYE.length * 128);
const ramp = (T, c, o, a) => {
  for (let i = 0; i < 128; i++) {
    let p = 0;
    for (let h = 0; h < 3; h++) {
      const v = i < 64 ? T[0][h] + (((T[1][h] - T[0][h]) * i) >> 6) : T[1][h] + (((T[2][h] - T[1][h]) * (i - 64)) >> 6);
      p = (p << 8) | v;
    }
    c[o + i] = p;
  }
};
DYE.forEach((T, k) => ramp(T, RAMP, k * 128));
// what goes together: the outer petals, their tips, the ring inside, the eye
const SET = [
  [0, 5, 2, 6], [1, 2, 7, 2], [4, 6, 1, 2], [5, 6, 0, 2], [7, 5, 1, 2], [6, 2, 1, 0], [2, 1, 0, 7], [9, 6, 5, 2],
  [0, 1, 6, 4], [4, 9, 5, 2], [6, 5, 4, 1], [5, 1, 7, 2], [1, 0, 6, 9], [7, 4, 2, 6],
];
const EVERY = [0, 1, 2, 9, 4, 7, 5, 6];
const LEAF = [3, 3, 8, 9, 3, 8];
// The cloth
const CLOTH = [[18, 28, 104], [92, 14, 36], [66, 20, 88], [34, 40, 60]];

// How far across its share of the round a petal reaches, by how far out, 256 the whole of it
const cap = (u, b) => (u < b ? 256 : isqrt(65536 - tdiv((u - b) * (u - b) * 65536, (64 - b) * (64 - b))));
const LIM = [
  (u) => cap(u, 34), // round
  (u) => (u < 38 ? 150 + tdiv(u * 106, 38) : cap(u, 38)), // long
  (u) => (u < 22 ? 230 + tdiv(u * 26, 22) : 256 - tdiv((u - 22) * (u - 22) * 90, 1764) - tdiv((u - 22) * 166, 42)), // pointed
  (u) => (u < 30 ? 140 + tdiv(u * 116, 30) : cap(u, 30)), // notched
  () => 250, // a band
].map((f) => Int32Array.from({ length: 66 }, (_, u) => clip(f(u > 64 ? 64 : u), 0, 256)));
// A leaf's half width along it
const LF = Int32Array.from({ length: 66 }, (_, u) => {
  const q = u > 64 ? 64 : u, v = q < 26 ? tdiv(q * 32, 26) : 32 + tdiv((q - 26) * 32, 38);
  return isqrt(SIN[v * 16] * 4);
});

// Flowers, ring by ring from the middle: from, to, petals, form, colour, tips' colour, where the tips
// begin, how far round it leans on the way out. Never more than 48 petals: the leaves count down from 63
const KIND = [
  [[0, 52, 6, 4, 3, 3, 0, 0], [30, 120, 6, 0, 2, 2, 0, 0], [78, 192, 10, 0, 1, 0, 90, 0], [130, 256, 12, 0, 0, 1, 170, 0]],
  [[0, 62, 6, 4, 3, 3, 0, 0], [46, 256, 10, 1, 0, 1, 150, 0]],
  [[0, 50, 6, 4, 3, 3, 0, 0], [36, 128, 8, 2, 2, 2, 0, 0], [76, 256, 8, 3, 0, 1, 140, 0]],
  [[0, 40, 6, 4, 3, 3, 0, 0], [42, 92, 10, 4, 2, 2, 0, 0], [96, 136, 14, 4, 1, 1, 0, 0], [130, 256, 16, 2, 0, 1, 180, 0]],
  [[0, 48, 6, 4, 3, 3, 0, 0], [36, 256, 8, 1, 0, 1, 130, 420]],
  [[0, 40, 6, 4, 3, 3, 0, 0], [28, 116, 8, 2, 1, 1, 0, 0], [70, 184, 12, 2, 2, 1, 150, 0], [120, 256, 16, 2, 0, 1, 170, 0]],
  [[0, 56, 6, 4, 3, 3, 0, 0], [40, 150, 6, 0, 2, 1, 140, -300], [90, 256, 10, 1, 0, 1, 150, 300]],
  [[0, 40, 6, 4, 3, 3, 0, 0], [42, 104, 10, 4, 0, 0, 0, 0], [108, 172, 12, 4, 2, 1, 128, 0], [172, 256, 18, 0, 0, 0, 0, 0]],
];
const BIG = [0, 5, 3, 7, 6], MID = [0, 1, 2, 3, 4, 5, 6, 7], SMALL = [1, 2, 4, 3];
const COUNT = [1, 2, 4, 7, 11], SPAN = [46, 31, 22, 16, 12];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = (s, m) => {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return Math.floor((s.rs / 65536) % m);
};

// EMPTY waits to be drawn, PETALS and LEAVES are being drawn on the cloth in chalk
const EMPTY = 0, PETALS = 1, LEAVES = 2, SEWING = 3, DONE = 4, UNPICKING = 5;
const newState = () => ({
  init: 0, rs: 1, acc: 0, t: 0, k1: 0, k2: 0, k3: 0, k4: 0, n: 0, want: 0,
  ph: 0, // where the lamp is, 1 / 16 of 1 / 2048 of a turn
  wait: 0, one: 0, cl: 0, bg: 0,
  rush: 0, // the whole cloth is being worked anew, by a needle to every flower
  rx: 0, ry: 0, rr: 0, rw: 0, // a flick at the cloth: where, how far it has run, how long until the next
  G: Array.from({ length: MG }, () => ({
    st: EMPTY, x: 0, y: 0, R: 0, nx: 0, ny: 0, nR: 0, kind: 0, ph: 0, set: 0, base: 0, row: 0, nq: 0, leaves: 0, keep: 0, at: 0, all: 0, pace: 0, age: 0, ver: 0,
    X0: new Int32Array(64), Y0: new Int32Array(64), A: new Int32Array(64), L: new Int32Array(64), B: new Int32Array(64), // each petal: its root, its lie, how long and how wide
    cut: new Int32Array(64), // and how much of it is left when it has to make way
  })),
  own: new Uint16Array(N), ord: new Uint8Array(N), edge: new Uint8Array(N), // whose an LED is, how far along the petal, how far in
  gd: new Uint8Array(N), gr: new Uint8Array(N), // the rounds of thread behind: which way, which round
  dt: new Uint8Array(N),
  ia: new Int32Array(MG * IDS), is: new Int8Array(MG * IDS), // each half petal: the petal's lie, which half
  ix: new Int32Array(MG * IDS), iy: new Int32Array(MG * IDS), // its middle, LEDs
  c1: new Uint8Array(MG * IDS), c2: new Uint8Array(MG * IDS), tip: new Uint8Array(MG * IDS),
});

// Where the next flower goes: the widest place between the others, and better not half off the panel
function place(s, g) {
  const o = s.G[g], one = s.n === 1, want = SPAN[COUNT.indexOf(s.n)] * (210 + rnd(s, 80));
  let best = -1 << 20;
  for (let i = 0; i < 48; i++) {
    const x = one ? (24 + rnd(s, 16)) * 256 : rnd(s, W * 256), y = one ? (44 + rnd(s, 40)) * 256 : rnd(s, H * 256);
    let r = want, e = x < W * 128 ? x : W * 256 - x;
    if (y < e) e = y;
    if (H * 256 - y < e) e = H * 256 - y;
    for (let k = 0; k < s.n; k++) {
      const v = s.G[k];
      if (k === g || !v.R) continue;
      const d = hyp(x - v.x, y - v.y) - v.R;
      if (d < r) r = d;
    }
    const w = r - (e * 2 < want ? (want - e * 2) >> 2 : 0);
    if (w > best) {
      best = w;
      o.nx = x;
      o.ny = y;
      o.nR = clip(r, 1100, want);
    }
  }
}

function plan(s, g) {
  const o = s.G[g];
  if (!o.R) {
    if (!o.nR) place(s, g);
    o.x = o.nx;
    o.y = o.ny;
    o.R = o.nR;
    o.nR = 0;
  }
  const list = o.R > 28 * 256 ? BIG : o.R > 14 * 256 ? MID : SMALL;
  const was = o.kind;
  for (let i = 0; i < 4; i++) {
    o.kind = list[rnd(s, list.length)];
    if (o.kind !== was) break;
  }
  for (let i = 0; i < 8; i++) {
    o.set = rnd(s, SET.length);
    if (s.G.every((v, j) => j === g || j >= s.n || v.st === EMPTY || SET[v.set][0] !== SET[o.set][0])) break;
  }
  o.ph = rnd(s, 2048);
  o.base = rnd(s, 1024);
  o.ver = rnd(s, 256);
  o.row = clip((o.y - o.R) >> 8, 0, H);
  let q = 0, all = 0;
  KIND[o.kind].forEach((K, r) => {
    const [ri, ro, n, form, a, b, tip, lean] = K, C = SET[o.set];
    for (let k = 0; k < n; k++, q++) {
      const w = ((ri + ro) * lean) >> 9, A = (o.ph + r * 60 + tdiv(k * 2048, n) + w) & 2047, m = (((ri + ro) >> 1) * o.R) >> 8;
      const S = (o.ph + r * 60 + tdiv(k * 2048, n) + ((ri * lean) >> 8)) & 2047, i0 = (ri * o.R) >> 8;
      o.A[q] = (A + tdiv(lean, 2)) & 2047;
      o.L[q] = ((ro - ri) * o.R) >> 8;
      o.B[q] = clip(tdiv(m * 3217, 1024 * n), 200, 3000);
      o.X0[q] = o.x + ((i0 * cs(S)) >> 14);
      o.Y0[q] = o.y + ((i0 * sn(S)) >> 14);
      for (let h = 0; h < 2; h++) {
        const id = g * IDS + q * 2 + h;
        s.ia[id] = form === 4 && r & 1 ? (o.A[q] + 512) & 2047 : o.A[q];
        s.is[id] = form === 4 ? 0 : h ? 1 : -1;
        s.ix[id] = (o.x + ((m * cs(A)) >> 14)) >> 8;
        s.iy[id] = (o.y + ((m * sn(A)) >> 14)) >> 8;
        s.c1[id] = C[a];
        s.c2[id] = C[b];
        s.tip[id] = tip || 255;
      }
      all += o.L[q];
    }
  });
  o.at = o.leaves << 8;
  o.nq = q;
  o.all = all;
  o.st = PETALS;
}

// A row of a flower, drawn on the cloth
function petals(s, g, y) {
  const o = s.G[g], K = KIND[o.kind], inv = tdiv(1 << 24, o.R), dy = y * 256 + 128 - o.y;
  const x0 = clip((o.x - o.R) >> 8, 0, W), x1 = clip(((o.x + o.R) >> 8) + 2, 0, W);
  for (let x = x0; x < x1; x++) {
    const dx = x * 256 + 128 - o.x, r = hyp(dx, dy), rn = (r * (inv >> 6)) >> 10;
    if (rn > 262) continue;
    const th = atan2(dy, dx);
    let q0 = 0;
    for (let i = 0; i < K.length; i++) {
      const [ri, ro, n, form, , , , lean] = K[i];
      if (rn < ri - 6 || rn > ro + 8) {
        q0 += n;
        continue;
      }
      const len = ((ro - ri) * o.R) >> 8, u = clip(tdiv((rn - ri) * 256, ro - ri), 0, 255);
      const t = ((th - o.ph - i * 60 - ((rn * lean) >> 8)) & 2047) * n, a = ((t + 1024) & 2047) - 1024;
      const k = ((t + 1024) >> 11) % n, half = a > 0 ? 1 : 0;
      const arc = tdiv(r * 3217, 1024 * n), v = u >> 2, L = LIM[form];
      const cut = form === 3 ? clip(60 - (iabs(a) >> 2), 0, 60) >> 1 : 0; // the notch
      const f = L[v] - (iabs(a) >> 2), dl = iabs(L[v + 1] - L[v > 0 ? v - 1 : 0]);
      const sl = clip(tdiv(((dl * arc) >> 8) * 8192, len), 0, 4000); // how the side leans, Q8
      let e = tdiv(((f * arc) >> 8) * 256, isqrt(65536 + sl * sl));
      const e2 = ((ro - cut - rn) * o.R) >> 8, e3 = ((rn - ri) * o.R) >> 8;
      if (e2 < e) e = e2;
      if (form === 4 && e3 < e) e = e3;
      if (e > -110) {
        const p = y * W + x;
        if (s.own[p]) break; // it goes under what is there
        s.own[p] = g * IDS + (q0 + k) * 2 + half + 1;
        s.ord[p] = u;
        s.edge[p] = clip((e >> 4) + 8, 0, 255);
        break;
      }
      q0 += n;
    }
  }
}

// How far every LED is from the nearest thing on the cloth, thirds of an LED
function spread(s) {
  const { own, dt } = s;
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      if (own[p]) {
        dt[p] = 0;
        continue;
      }
      let d = 120;
      if (x > 0 && dt[p - 1] + 3 < d) d = dt[p - 1] + 3;
      if (y > 0) {
        if (dt[p - W] + 3 < d) d = dt[p - W] + 3;
        if (x > 0 && dt[p - W - 1] + 4 < d) d = dt[p - W - 1] + 4;
        if (x < W - 1 && dt[p - W + 1] + 4 < d) d = dt[p - W + 1] + 4;
      }
      dt[p] = d;
    }
  let best = 0, at = 0;
  for (let y = H - 1, p = N - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--, p--) {
      let d = dt[p];
      if (!d) continue;
      if (x < W - 1 && dt[p + 1] + 3 < d) d = dt[p + 1] + 3;
      if (y < H - 1) {
        if (dt[p + W] + 3 < d) d = dt[p + W] + 3;
        if (x < W - 1 && dt[p + W + 1] + 4 < d) d = dt[p + W + 1] + 4;
        if (x > 0 && dt[p + W - 1] + 4 < d) d = dt[p + W - 1] + 4;
      }
      dt[p] = d;
      if (d > best) {
        best = d;
        at = p;
      }
    }
  return best * N + at;
}

const reach = (s, x, y, a) => {
  let l = 0;
  for (; l < 15; l++) {
    const X = (x * 256 + 128 + (((l + 1) * cs(a)) >> 6)) >> 8, Y = (y * 256 + 128 + (((l + 1) * sn(a)) >> 6)) >> 8;
    if (X < -3 || Y < -3 || X > W + 2 || Y > H + 2) break;
    if (X >= 0 && Y >= 0 && X < W && Y < H && s.dt[Y * W + X] < 5) break;
  }
  return l;
};

// One leaf, or a berry, in the widest place left. False when there is no more room.
function leaf(s, g) {
  const o = s.G[g], b = spread(s), d = tdiv(b, N), at = b % N, q = 63 - o.leaves;
  if (d < 10 || o.leaves > 15) return false;
  const x = at & 63, y = at >> 6, out = atan2(y * 256 - o.y, x * 256 - o.x);
  let A = 0, l1 = 0, l2 = 0, most = -1;
  for (let i = 0; i < 16; i++) {
    const a = i * 64 + 13, f = reach(s, x, y, a), k = reach(s, x, y, a + 1024);
    const v = (f + k) * (160 + (iabs(cs(a - out)) >> 8));
    if (v > most) {
      most = v;
      A = a;
      l1 = f;
      l2 = k;
    }
  }
  if (cs(A - out) < 0) {
    A += 1024;
    const f = l1;
    l1 = l2;
    l2 = f;
  }
  const L = (l1 + l2) * 256 + 128;
  let w = clip(d * 76, 300, 1500);
  if (w * 3 > L) w = tdiv(L, 3);
  const round = l1 + l2 < 7;
  o.leaves++;
  o.A[q] = round ? 0 : A & 2047;
  o.L[q] = round ? clip(d * 150 - 60, 500, 1700) : L;
  o.B[q] = round ? o.L[q] >> 1 : w;
  o.cut[q] = 256;
  o.X0[q] = x * 256 + 128 - (round ? o.L[q] >> 1 : (l2 * cs(A)) >> 6);
  o.Y0[q] = y * 256 + 128 - (round ? 0 : (l2 * sn(A)) >> 6);
  o.all += o.L[q];
  const c = round ? SET[o.set][rnd(s, 4)] : LEAF[rnd(s, 6)], c2 = round ? c : LEAF[rnd(s, 6)];
  for (let h = 0; h < 2; h++) {
    const id = g * IDS + q * 2 + h;
    s.ia[id] = round ? rnd(s, 2048) : A & 2047;
    s.is[id] = round ? 0 : h ? 1 : -1;
    s.ix[id] = x;
    s.iy[id] = y;
    s.c1[id] = c;
    s.c2[id] = c2;
    s.tip[id] = round ? 255 : 170;
  }
  const ca = cs(A), sa = sn(A), R = round ? o.B[q] : (L >> 1) + 256, cx = round ? x * 256 + 128 : o.X0[q] + ((L * ca) >> 15), cy = round ? y * 256 + 128 : o.Y0[q] + ((L * sa) >> 15);
  for (let Y = clip((cy - R) >> 8, 0, H); Y < clip(((cy + R) >> 8) + 2, 0, H); Y++)
    for (let X = clip((cx - R) >> 8, 0, W); X < clip(((cx + R) >> 8) + 2, 0, W); X++) {
      let e, u, half = 0;
      if (round) {
        const dx = X * 256 + 128 - cx;
        e = R - hyp(dx, Y * 256 + 128 - cy);
        u = clip(tdiv((dx + R) * 128, R), 0, 255);
      } else {
        const dx = X * 256 + 128 - o.X0[q], dy = Y * 256 + 128 - o.Y0[q];
        const l = (dx * ca + dy * sa) >> 14, v = (dy * ca - dx * sa) >> 14;
        if (l < -60 || l > L + 60) continue;
        u = clip(tdiv(l * 256, L), 0, 255);
        e = ((w * LF[u >> 2]) >> 8) - iabs(v);
        half = v > 0 ? 1 : 0;
        if (w > 520 && iabs(v) - 40 < e) e = iabs(v) - 40; // the crease
      }
      const p = Y * W + X;
      if (e <= -110 || (s.own[p] && s.edge[p] >= (e >> 4) + 8)) continue;
      s.own[p] = g * IDS + q * 2 + half + 1;
      s.ord[p] = u;
      s.edge[p] = clip((e >> 4) + 8, 0, 255);
    }
  return true;
}

// The rounds of thread behind, a row at a time: about the nearest flower
function behind(s, y) {
  for (let x = 0; x < W; x++) {
    let d = 1 << 20, bx = 0, by = 0;
    for (let i = 0; i < s.n; i++) {
      const o = s.G[i];
      if (o.st === EMPTY) continue;
      const dx = x * 256 + 128 - o.x, dy = y * 256 + 128 - o.y, v = hyp(dx, dy) - o.R;
      if (v < d) {
        d = v;
        bx = dx;
        by = dy;
      }
    }
    const p = y * W + x;
    s.gd[p] = ((atan2(by, bx) + 512) & 1023) >> 2;
    s.gr[p] = d < 0 ? 0 : clip(tdiv(d, 330) + 1, 1, 255);
  }
}

// The leaves of the others that stand where a flower is going to come up
function makeWay(s, g) {
  const o = s.G[g];
  for (let k = 0; k < s.n; k++) {
    const v = s.G[k];
    if (k === g || v.st < SEWING) continue;
    for (let q = 64 - v.leaves; q < 64; q++) {
      const id = k * IDS + q * 2;
      if (v.cut[q] === 256 && hyp(s.ix[id] * 256 - o.nx, s.iy[id] * 256 - o.ny) < o.nR + (v.L[q] >> 3)) v.cut[q] = 255;
    }
  }
}

// Off the cloth: a flower, and its leaves unless they are to stay
const clear = (s, g, keep) => {
  for (let p = 0; p < N; p++) {
    const id = s.own[p] - 1;
    if (id >= 0 && id >> 7 === g && (!keep || (id & 127) < 96)) s.own[p] = 0;
  }
};

// A leaf that makes way, and when it is gone
function shrink(s, g) {
  const o = s.G[g];
  for (let q = 64 - o.leaves; q < 64; q++) {
    if (o.cut[q] > 255 || !o.cut[q]) continue;
    o.cut[q] -= 5;
    if (o.cut[q] > 0) continue;
    o.cut[q] = 0;
    const id = g * IDS + q * 2 + 1;
    for (let p = 0; p < N; p++) if (s.own[p] === id || s.own[p] === id + 1) s.own[p] = 0;
  }
}

// How many rounds of thread there are about a flower, and whether they lie over a leaf
const reachOf = (s) => (s.k3 > 0 ? (s.k3 * s.k3 * 26) >> 16 : 0);
const under = (s, g, q) => q > 47 && reachOf(s) > 0 && s.gr[s.iy[g * IDS + q * 2] * W + s.ix[g * IDS + q * 2]] <= reachOf(s);

const PACE = [15, 13, 10, 7, 5]; // seconds a flower takes, by how many there are
function ready(s, g) {
  const o = s.G[g];
  o.st = SEWING;
  s.wait = tdiv(PACE[COUNT.indexOf(s.n)] * 75, 2); // where there are several the next is pulled out while this one is finished
  o.pace = tdiv(o.all, s.rush ? 130 : PACE[COUNT.indexOf(s.n)] * 60) + 1;
}

// What is worked when: the leaves first, then the flower from its eye out
const nth = (o, i) => (i < o.leaves ? 63 - i : i - o.leaves);
const whole = (o) => (o.nq + o.leaves) << 8;

// Along the petals by so much thread, a petal 256 whatever its length. Leaves go more quickly, and what nobody will see at once
function sew(s, g, by) {
  const o = s.G[g];
  if (by > 0) {
    if (o.at >= whole(o)) return false;
    const r = nth(o, o.at >> 8);
    o.at += clip(tdiv(by * (under(s, g, r) ? 2048 : r > 47 ? 640 : 256), o.L[r]), 1, 256);
    if (o.at < whole(o)) return true;
    o.at = whole(o);
    return false;
  }
  const end = o.keep ? o.leaves << 8 : 0;
  if (o.at <= end) return false;
  const r = nth(o, (o.at - 1) >> 8);
  o.at -= clip(tdiv(-by * 256, o.L[r]), 1, 256);
  if (o.at < end) o.at = end;
  return o.at > end;
}

function tick(s) {
  s.t = (s.t + 1) | 0;
  s.ph = (s.ph + 40 + ((sn(tdiv(s.t * 13, 7)) * 17 + sn(tdiv(s.t * 13, 11)) * 14) >> 14)) & 32767;
  // now and then something flicks the cloth, and a ripple runs out across it
  if (--s.rw < 0) {
    s.rx = rnd(s, W);
    s.ry = rnd(s, H);
    s.rr = 1;
    s.rw = 1500 + rnd(s, 1500);
  } else if (s.rr) s.rr = s.rr > 1500 ? 0 : s.rr + 9;
  let busy = false; // one is drawn on the cloth at a time
  const hurry = s.want !== s.n;
  let low = DONE; // how far the one furthest behind is
  for (let g = 0; g < s.n; g++) if (s.G[g].st < low) low = s.G[g].st;
  if (s.rush && low === DONE) {
    s.rush = 0;
    s.wait = 200 + tdiv(1200, s.n);
    for (let g = 0; g < s.n; g++) s.G[g].age = 880 - g * 60;
  }
  for (let g = 0; g < s.n; g++) {
    const o = s.G[g];
    shrink(s, g);
    if (o.st === EMPTY) {
      if (busy || hurry) continue;
      plan(s, g);
      busy = true;
    } else if (o.st === PETALS) {
      busy = true;
      const end = clip(((o.y + o.R) >> 8) + 2, 0, H);
      for (let i = 0; i < (s.rush ? 12 : 5) && o.row < end; i++) petals(s, g, o.row++);
      if (o.row >= end) o.st = LEAVES;
    } else if (o.st === LEAVES) {
      if (s.rush && (low < LEAVES || s.t % s.n !== g)) continue; // no leaf before every flower has its place
      busy = true;
      if (!leaf(s, g)) ready(s, g);
    } else if (o.st === SEWING) {
      if (!sew(s, g, o.pace)) {
        o.st = DONE;
        o.age = 0;
        if (s.n < 3) s.wait = 70 + rnd(s, 60);
      }
    } else if (o.st === UNPICKING) {
      if (!sew(s, g, -o.pace * 4)) {
        clear(s, g, o.keep);
        o.st = EMPTY;
        if (!o.keep) o.R = o.leaves = 0;
      }
    } else o.age++;
  }
  if (s.k3 > 0) {
    behind(s, (s.bg & 1) * 64 + (s.bg >> 1));
    s.bg = (s.bg + 1) & 127;
  }
  if (hurry) {
    let left = 0;
    for (let g = 0; g < s.n; g++) {
      const o = s.G[g];
      if (o.st === EMPTY) {
        if (!o.leaves) continue;
        o.nq = 0; // only its leaves were left
        o.at = o.leaves << 8;
      }
      left++;
      o.keep = 0;
      const fast = tdiv(o.all, 140) + 1;
      if (o.st !== UNPICKING || o.pace < fast) o.pace = fast;
      o.st = UNPICKING;
    }
    if (!left) {
      s.n = s.want;
      s.rush = 1;
      for (const o of s.G) o.R = o.nR = 0;
    }
    return;
  }
  let out = 0; // what is on the way
  for (let g = 0; g < s.n; g++) if (s.G[g].st !== DONE) out += s.G[g].st === SEWING ? 1 : 2;
  if (!s.rush && out <= (s.n > 2 ? 1 : 0) && --s.wait < 0) {
    let old = -1;
    for (let g = 0; g < s.n; g++) if (s.G[g].st === DONE && (old < 0 || s.G[g].age > s.G[old].age)) old = g;
    if (old >= 0 && s.G[old].age > 900) {
      s.G[old].st = UNPICKING;
      s.G[old].keep = rnd(s, 4) < (s.n < 3 ? 3 : 2) ? 1 : 0; // its leaves stay, and the next flower comes up in the same place
      if (!s.G[old].keep) {
        place(s, old);
        makeWay(s, old);
      }
    }
  }
}

// A line on the cloth from here to there, LEDs Q8, h either side of it
function line(x0, y0, x1, y1, h, c, m) {
  const dx = x1 - x0, dy = y1 - y0, l = hyp(dx, dy) || 1, ux = tdiv(dx * 256, l), uy = tdiv(dy * 256, l), r = h + 256;
  const a = clip(((x0 < x1 ? x0 : x1) - r) >> 8, 0, W), b = clip((((x0 > x1 ? x0 : x1) + r) >> 8) + 1, 0, W);
  const t = clip(((y0 < y1 ? y0 : y1) - r) >> 8, 0, H), u = clip((((y0 > y1 ? y0 : y1) + r) >> 8) + 1, 0, H);
  for (let y = t; y < u; y++)
    for (let x = a; x < b; x++) {
      const X = x * 256 + 128 - x0, Y = y * 256 + 128 - y0, s = (X * ux + Y * uy) >> 8;
      const e = s < 0 ? -s : s > l ? s - l : 0, d = iabs(Y * ux - X * uy) >> 8;
      const k = (clip(h + 128 - (d > e ? d + (e >> 2) : e + (d >> 2)), 0, 256) * m) >> 8;
      if (k > 0) {
        const p = y * W + x, o = OUT[p], z = 256 - k;
        OUT[p] = ((((c & 0xff00ff) * k + (o & 0xff00ff) * z) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k + (o & 0xff00) * z) >>> 8) & 0xff00);
      }
    }
}

export function setup() {}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  s.want = COUNT[(s.k2 + 128) >> 8];
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.n = s.want;
    s.ph = rnd(s, 32768);
    s.cl = rnd(s, CLOTH.length);
    s.one = [6, 2, 0, 4, 5][rnd(s, 5)];
    for (let g = 0; g < s.n; g++) {
      const o = s.G[g];
      plan(s, g);
      for (; o.row < H; ) petals(s, g, o.row++);
    }
    for (let g = 0; g < s.n; g++) {
      const o = s.G[g];
      for (let i = 0; i < 3 && leaf(s, g); i++);
    }
    for (let g = 0; g < s.n; g++) {
      const o = s.G[g];
      while (leaf(s, g));
      ready(s, g);
      o.at = whole(o);
      o.st = DONE;
      o.age = 1200 - g * 100;
    }
    // the panel opens with one flower on the way
    if (s.n > 1) {
      let g = 0;
      for (let i = 1; i < s.n; i++) if (iabs(s.G[i].y - 15000) + iabs(s.G[i].x - 8192) < iabs(s.G[g].y - 15000) + iabs(s.G[g].x - 8192)) g = i;
      const o = s.G[g];
      o.st = SEWING;
      o.at = (o.leaves << 8) + o.nq * 170;
    }
    s.wait = 400;
    s.rw = 700 + rnd(s, 600);
    for (let y = 0; y < H; y++) behind(s, y);
    s.init = 1;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

const FA = new Int32Array(MG * IDS), FX = new Int32Array(MG * IDS), FY = new Int32Array(MG * IDS), FO = new Int32Array(MG * IDS);
const FL = new Int32Array(MG * IDS), C1 = new Int32Array(MG * IDS), C2 = new Int32Array(MG * IDS), TP = new Int32Array(MG * IDS);
const OUT = new Int32Array(N), GR = new Int32Array(128), LEANS = new Int32Array(256), CORD = new Int32Array(16);

// The needle at the stitch it is on, and the thread behind it; or, when a flower is pulled out, the thread
// that comes away
function needle(s, g) {
  const o = s.G[g], q = nth(o, o.at >> 8), u = o.at & 255, id = g * IDS + q * 2, A = o.A[q];
  if (under(s, g, q)) return;
  const c = RAMP[C1[id] + 84], l = (o.L[q] * u) >> 8, wide = (o.B[q] * 200) >> 8;
  const f = (s.t * 60) & 2047; // two stitches a second and a bit
  const side = (sn(f) * wide) >> 14; // across the petal and back
  const x = o.X0[q] + ((l * cs(A) - side * sn(A)) >> 14), y = o.Y0[q] + ((l * sn(A) + side * cs(A)) >> 14);
  if (o.st === UNPICKING) {
    let px = x, py = y;
    for (let i = 1; i < 9; i++) {
      const w = (sn(s.t * 90 - i * 300) * (120 + i * 60)) >> 14;
      const X = x + i * 900 + w, Y = y - i * 1100 + (w >> 1);
      line(px, py, X, Y, 90, c, 256 - i * 14);
      px = X;
      py = Y;
    }
    return;
  }
  // it leans over the way it goes, dips under and comes up again
  const up = 128 + (cs(f * 2) >> 7), B = 1700 + ((sn(f + 300) * 90) >> 14), n = 900 + ((2300 * up) >> 8);
  const ex = x + ((n * cs(B)) >> 14), ey = y + ((n * sn(B)) >> 14);
  line(x + 200, y + 330, ex + 420, ey + 640, 150, 0, 170);
  // the thread hangs from its eye back to the stitch before
  const bx = x + ((side * sn(A)) >> 13), by = y - ((side * cs(A)) >> 13), sag = 900 + ((sn(f + 900) * 500) >> 14);
  let px = bx, py = by;
  for (let i = 1; i < 7; i++) {
    const w = i * (6 - i) * sag >> 3;
    const X = bx + tdiv((ex - bx) * i, 6) + (w >> 1), Y = by + tdiv((ey - by) * i, 6) + w;
    line(px, py, X, Y, 110, c, 256);
    px = X;
    py = Y;
  }
  line(x, y, ex, ey, 150, 0xe8f0ff, 256);
  line(ex - ((cs(B) * 260) >> 14), ey - ((sn(B) * 260) >> 14), ex, ey, 170, 0xffc040, 256);
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  // the lamp: which way its light runs, and how that turns across the panel
  const lamp = s.ph >> 4, gx = (sn(tdiv(s.t * 9, 8)) * 10) >> 6, gy = (sn(tdiv(s.t * 17, 7) + 700) * 7) >> 6; // Q8 a LED
  const flat = s.k1 < 0 ? -s.k1 : 0, cross = s.k1 > 0 ? s.k1 : 0;
  // the thread: how wide, how far its strands lean, and how round it stands
  const cord = s.k4 < -16 ? -s.k4 : 0, fine = s.k4 > 24 ? s.k4 : 0, thin = 223 - ((cord * 128) >> 8);
  for (let i = 0; i < 256; i++) LEANS[i] = (LEAN[i] * (256 + (cord >> 1) - ((fine * 220) >> 8))) >> 8;
  for (let i = 0; i < 16; i++) CORD[i] = 256 - (((iabs(i * 2 - 15) * iabs(i * 2 - 15)) * cord * 230) >> 16);
  for (let g = 0; g < s.n; g++) {
    const o = s.G[g];
    if (o.st === EMPTY) continue;
    const q0 = o.at >> 8, all = o.nq + o.leaves;
    for (let i = 0; i < all; i++) {
      const q = nth(o, i), lim = i < q0 ? 256 : i === q0 ? o.at & 255 : 0;
      for (let h = 0; h < 2; h++) {
        const id = g * IDS + q * 2 + h;
        let a = s.ia[id];
        const L = i < o.leaves;
        const split = s.is[id] * (235 - ((235 * flat) >> 8) - (L ? 0 : (235 * cross) >> 8));
        if (!L) a += ((((o.base + (cross ? (q & 1) * 512 : 0) - a + 512) & 1023) - 512) * (flat + cross)) >> 8;
        a += split;
        const x = s.ix[id], y = s.iy[id];
        FX[id] = (-sn(a) * thin) >> 14;
        FY[id] = (cs(a) * thin) >> 14;
        FO[id] = (hash(id, o.ver) << 8) - x * FX[id] - y * FY[id];
        FA[id] = a - lamp - (((x - 32) * gx + (y - 64) * gy) >> 8) + ((sn(s.t * 5 + x * 24 + y * 15) * 40) >> 14) + 4096;
        if (s.rr) {
          const w = iabs((hyp(x - s.rx, y - s.ry) << 3) - s.rr);
          if (w < 112) FA[id] += (112 - w) * 3;
        }
        FL[id] = i < o.leaves && o.cut[q] < lim ? o.cut[q] : lim;
        let c = s.c1[id], d = s.c2[id];
        const v = hash(q + 77, o.ver);
        if (s.k4 < -16 && v <= -s.k4) c = d = s.one;
        else if (s.k4 > 24 && v <= s.k4) {
          c = EVERY[(q + o.ver) & 7];
          d = EVERY[(q + o.ver + 1) & 7];
        }
        C1[id] = c * 128;
        C2[id] = d * 128;
        TP[id] = s.tip[id];
      }
    }
  }
  const cloth = CLOTH[s.cl];
  ramp([cloth.map((v) => v >> 1), cloth.map((v) => (v * 460) >> 8), cloth.map((v) => clip(v * 2 + 80, 0, 255))], GR, 0);
  const warp = [(cloth[0] << 16) | (cloth[1] << 8) | cloth[2], (((cloth[0] * 180) >> 8) << 16) | (((cloth[1] * 180) >> 8) << 8) | ((cloth[2] * 180) >> 8)];
  const chalk = [26, 14].map((k) => cloth.reduce((p, v) => (p << 8) | (v + (v >> 2) + k), 0));
  const some = 256 + s.k3, inside = s.k3 < 0 ? 26 + ((((some * some) >> 8) * some * 110) >> 16) : 256, rounds = reachOf(s);
  const { own, ord, edge, gd, gr } = s;
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const id = own[p] - 1, w = warp[(x ^ y) & 1];
      let c = w;
      const over = rounds > 0 && gr[p] <= rounds;
      if (over && gr[p]) {
        const j = (gr[p] * 37) & 255, a = gd[p] * 4 + LEAN[j] - lamp - (((x - 32) * gx + (y - 64) * gy) >> 8) + 4096;
        c = GR[clip((SHEEN[a & 1023] * SHINE[j]) >> 9, 0, 127)];
      }
      if (id >= 0 && !(over && (id & 127) >= 96)) {
        const e = edge[p], u = ord[p];
        if (u < FL[id] && e <= inside) {
          const b = x * FX[id] + y * FY[id] + FO[id], j = (b >> 8) & 255;
          const v = clip((((SHEEN[(FA[id] + LEANS[j]) & 1023] * SHINE[j]) >> 9) * CORD[(b >> 4) & 15]) >> 8, 0, 127);
          const t = RAMP[(u + LEAN[j] > TP[id] ? C2[id] : C1[id]) + v], k = clip((e - 2) * 16, 0, 256);
          if (k >= 256) c = t;
          else {
            const z = 128 - (k >> 1);
            c = ((((t & 0xff00ff) * k + (c & 0xff00ff) * z) >>> 8) & 0xff00ff) | ((((t & 0xff00) * k + (c & 0xff00) * z) >>> 8) & 0xff00);
          }
        } else if (FL[id] < 256 && u >= FL[id] && e > 11) c = chalk[(x ^ y) & 1];
      }
      OUT[p] = c;
    }
  for (let g = 0; g < s.n; g++) {
    const o = s.G[g];
    if ((o.st === SEWING || o.st === UNPICKING) && o.at < whole(o)) needle(s, g);
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, OUT[p] >> 16, (OUT[p] >> 8) & 255, OUT[p] & 255);
}
