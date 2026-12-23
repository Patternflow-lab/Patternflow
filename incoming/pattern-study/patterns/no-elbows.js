// ===== Patternflow pattern =====
// Title:   No Elbows
// Family:  octopus
// Idea:    An octopus has no bones, so an elbow is wherever it puts one: it reaches by running one bend out along an arm, holds on with what is left curled up, and each of the eight makes up its own mind while the skin takes on the ground and gives it back in another colour.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 676
// Round:   676
// ===============================
// @matrix 64x128
// @knobs Reach=-1..1, Company=0..4, Mood=-1..1, Swim=-1..1
//
// Knob 1: Reach. How far out along the arms the bends run: wound up in coils round the head at -1, hooks and half-open curls at 0, flung out straight past the edges at 1.
// Knob 2: Company. How many share the ground: one so close that only its eyes and arms fit at 0, one whole one in the middle, five small ones at 4.
// Knob 3: Mood. What the skin says: at -1 it wears the ground it sits on, from the arm tips in, until only the eyes and the shadow are left; at 1 loud bands run out to the tips.
// Knob 4: Swim. Sat still on spread arms at -1, walking and now and then away in the middle, and at 1 always swimming, the arms opening and snapping shut behind.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const MOST = 5, ARMS = 8, NODES = 63, STARS = 4;
const LED = 256; // everything is in 256ths of an LED
const LEN = 80 * LED; // an arm
const FAR = 140; // further than any part of it is from its eyes, LEDs
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const i16 = (v) => (v << 16) >> 16;
function isqrt(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
const SINE = new Int32Array(1025); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1025; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SINE[a] = (a & 1023) < 512 ? v : -v;
}
function sin(a) { // 65536 to the turn
  const i = (a >> 6) & 1023, v = SINE[i];
  return v + (((SINE[i + 1] - v) * (a & 63)) >> 6);
}
const cos = (a) => sin(a + 16384);
function angle(x, y) { // of a vector, 65536 to the turn
  const ax = iabs(x), ay = iabs(y);
  if (!ax && !ay) return 0;
  const flat = ax >= ay, r = tdiv(Math.min(ax, ay) * 4096, Math.max(ax, ay));
  let a = (r * (8192 + ((2847 * (4096 - r)) >> 12))) >> 12;
  if (!flat) a = 16384 - a;
  if (x < 0) a = 32768 - a;
  return (y < 0 ? -a : a) & 65535;
}
const ease = (t) => (((t * t) >> 8) * (768 - 2 * t)) >> 8; // 0 to 256

// ---- what never changes ----------------------------------------------------
const ROOT = new Int32Array(1024); // how far off the middle, 256 at the rim, by the square of it, 384 at the rim
for (let i = 0; i < 1024; i++) ROOT[i] = isqrt(tdiv(i * 65536, 384));
const FACE = new Int32Array(257); // how light a round thing is there, of 64
for (let i = 0; i <= 256; i++) FACE[i] = 8 + tdiv(isqrt(65536 - i * i) * 32, 256);
const PER = new Int32Array(1024); // one over a radius, Q16, by every eighth one
for (let i = 0; i < 1024; i++) PER[i] = tdiv(65536, i * 8 + 4);
const ROWS = 81;
const THICK = new Int32Array(ROWS), KISS = new Int32Array(ROWS); // half an arm's width by LEDs along it, and how many suckers there are up to there, 256 to one
for (let i = 0, k = 0; i < ROWS; i++) {
  const x = tdiv((80 - i) * 65536, 80), h = isqrt(x), f = Math.max(9 - i, 0);
  THICK[i] = ((1090 * ((h * isqrt(h << 8)) >> 8)) >> 8) + 190 + ((f * f * 540) >> 7);
  KISS[i] = k;
  k += tdiv(65536, Math.max((THICK[i] * 3) >> 2, 400));
}
const BULB = [1700, 1960, 2010, 1860, 1760, 1990, 2480, 2900, 3130, 3200, 3150, 2960, 2600, 2100]; // half the head and the mantle, every three LEDs up from the mouth
const SUCKER = new Uint8Array(256); // a sucker in 16 by 16: 1 its rim, 2 its cup
for (let i = 0; i < 256; i++) {
  const x = (i & 15) * 2 - 15, y = (i >> 4) * 2 - 15, d = x * x + y * y;
  SUCKER[i] = d < 40 ? 2 : d < 190 ? 1 : 0;
}

// ---- grounds: five tiles of 64 by 128 --------------------------------------
const TILES = 5;
const LAND = new Uint8Array(N * TILES);
let seed = 676676;
function dice(m) {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  seed >>>= 0;
  return (seed >>> 16) % m;
}
{
  const A = new Int32Array(N), B = new Int32Array(N), C = new Int32Array(N), at = (x, y) => (y & 127) * W + (x & 63);
  const grid = new Int32Array(32 * 16);
  // smooth noise, 0 to 255, cell LEDs to a cell, added to T
  const noise = (T, cell, amp) => {
    const gw = W / cell, gh = H / cell;
    for (let i = 0; i < gw * gh; i++) grid[i] = dice(256);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const gx = tdiv(x, cell), gy = tdiv(y, cell), fx = ease(tdiv((x % cell) * 256, cell)), fy = ease(tdiv((y % cell) * 256, cell)), g = (i, j) => grid[((gy + j) % gh) * gw + ((gx + i) % gw)];
      const a = g(0, 0) * (256 - fx) + g(1, 0) * fx, b = g(0, 1) * (256 - fx) + g(1, 1) * fx;
      T[y * W + x] += ((((a >> 4) * (256 - fy) + (b >> 4) * fy) >> 12) * amp) >> 8;
    }
  };
  // a mean over 2r + 1 LEDs each way
  const blur = (S, D, r) => {
    const w = 2 * r + 1;
    for (let y = 0; y < H; y++) for (let x = 0, sum = 0; x < W; x++) {
      if (!x) for (let i = -r; i <= r; i++) sum += S[at(i, y)];
      else sum += S[at(x + r, y)] - S[at(x - r - 1, y)];
      C[y * W + x] = sum;
    }
    for (let x = 0; x < W; x++) for (let y = 0, sum = 0; y < H; y++) {
      if (!y) for (let i = -r; i <= r; i++) sum += C[at(x, i)];
      else sum += C[at(x, y + r)] - C[at(x, y - r - 1)];
      D[y * W + x] = tdiv(sum, w * w);
    }
  };
  // lit from the upper left, and put away
  const keep = (T, k, lamp) => {
    let lo = 1 << 30, hi = -(1 << 30);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = (B[y * W + x] = T[y * W + x] * 4 + (T[at(x + 1, y + 1)] - T[at(x - 1, y - 1)]) * lamp);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (let p = 0; p < N; p++) LAND[k * N + p] = tdiv((B[p] - lo) * 255, hi - lo);
  };
  // 0: brain coral, ridges that keep their distance
  noise(A, 4, 256);
  for (let k = 0; k < 14; k++) {
    const D = new Int32Array(N);
    blur(A, B, 1);
    blur(A, D, 3);
    for (let p = 0; p < N; p++) A[p] = clip(128 + (B[p] - D[p]) * 5, 0, 255);
  }
  blur(A, B, 1);
  A.set(B);
  keep(A, 0, 2);
  // 1: sand, ripples that wander, fork and run out
  A.fill(0);
  noise(A, 16, 256);
  noise(A, 32, 256);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, ph = y * 8192 + sin(x * 1024) + A[p] * 330;
    A[p] = 128 + (sin(ph) >> 8) + ((sin(ph * 2 + 9000) * 5) >> 12) + (A[p] >> 2);
  }
  keep(A, 1, 1);
  // 2: cobbles
  const sx = [], sy = [];
  for (let k = 0; k < 4000 && sx.length < 90; k++) {
    const x = dice(W * 4), y = dice(H * 4);
    let ok = true;
    for (let i = 0; i < sx.length && ok; i++) {
      const dx = ((x - sx[i] + 384) & 255) - 128, dy = ((y - sy[i] + 768) & 511) - 256;
      ok = dx * dx + dy * dy > 28 * 28;
    }
    if (ok) sx.push(x), sy.push(y);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let a = 1 << 30, b = 1 << 30, who = 0;
    for (let i = 0; i < sx.length; i++) {
      const dx = ((x * 4 - sx[i] + 384) & 255) - 128, dy = ((y * 4 - sy[i] + 768) & 511) - 256, d = dx * dx + dy * dy;
      if (d < a) (b = a), (a = d), (who = i);
      else if (d < b) b = d;
    }
    const gap = Math.min((isqrt(b * 16) - isqrt(a * 16)) * 4, 200);
    A[y * W + x] = gap + ((who * 37) & 63);
  }
  keep(A, 2, 1);
  // 3: soft lumps, and the mottle of the skin
  A.fill(0);
  noise(A, 8, 200);
  noise(A, 4, 90);
  noise(A, 16, 100);
  keep(A, 3, 2);
  // 4: weed, blades that all lean the way the water went
  A.fill(0);
  noise(A, 16, 256);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, lean = sin(y * 512 + A[p] * 60) >> 11;
    B[p] = ((x + lean) & 63) * 7 + y;
  }
  const root = new Int32Array(64);
  for (let i = 0; i < 64; i++) root[i] = dice(128);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, bend = x * 256 + (sin(y * 1024 + A[p] * 160) >> 5), c = (bend >> 9) & 31, u = (bend & 511) - 256, up = (y + root[c]) & 63;
    C[p] = Math.max(200 - ((u * u) >> 9) - up * 2, 0) + (up < 6 ? 50 - up * 8 : 0);
  }
  keep(C, 4, 1);
}
// tile, and its colours from the hollows up
const LANDS = [
  [0, 0, 44, 68, 0, 78, 100, 0, 108, 122, 40, 150, 146],
  [1, 120, 58, 14, 186, 106, 30, 232, 158, 58, 255, 214, 120],
  [3, 38, 0, 70, 92, 10, 124, 150, 26, 150, 226, 84, 176],
  [4, 0, 30, 26, 0, 76, 48, 16, 130, 60, 140, 196, 70],
  [2, 4, 6, 44, 16, 30, 112, 40, 70, 176, 100, 140, 226],
  [0, 96, 4, 34, 140, 12, 42, 176, 30, 48, 226, 84, 66],
  [2, 96, 50, 66, 176, 96, 96, 226, 150, 130, 255, 214, 180],
  [3, 44, 50, 0, 116, 116, 0, 186, 170, 16, 240, 226, 90],
];
// skin, under the arms, suckers and bands
const SKINS = [
  [255, 84, 36, 255, 160, 110, 255, 238, 210, 120, 8, 40],
  [240, 24, 116, 255, 140, 180, 255, 232, 238, 70, 0, 96],
  [255, 190, 16, 255, 224, 130, 255, 255, 236, 16, 50, 220],
  [255, 236, 206, 255, 112, 120, 255, 246, 232, 214, 20, 40],
  [134, 44, 255, 214, 150, 255, 250, 234, 255, 20, 214, 200],
  [10, 206, 214, 160, 242, 224, 255, 255, 240, 226, 30, 96],
  [236, 20, 28, 255, 130, 100, 255, 230, 200, 255, 210, 50],
  [140, 226, 30, 220, 250, 140, 255, 255, 230, 0, 96, 84],
  [34, 84, 255, 140, 180, 255, 240, 246, 255, 255, 160, 10],
];
const SUITS = [0, 1, 2, 6, 3, 4, 8, 5, 1, 6, 2, 5, 7, 3, 0, 1, 0, 6, 3, 2, 0, 2, 7, 6, 1, 3, 5, 2, 7, 8, 8, 4, 6, 1, 5, 6, 8, 1, 5, 4]; // five of them stand out on each ground
// where they sit, by how many there are
const SEATS = [32, 54, 0, 0, 0, 0, 0, 0, 0, 0, 20, 34, 42, 92, 0, 0, 0, 0, 0, 0, 17, 30, 46, 66, 18, 104, 0, 0, 0, 0, 16, 26, 47, 50, 17, 78, 46, 108, 0, 0, 15, 22, 47, 40, 21, 66, 48, 90, 16, 114];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}

// ---- how it lives ----------------------------------------------------------
const FAN = 50800; // the arms leave the head over this much of a turn
const fan = (s, o, i) => (o.be + 32768 + tdiv((i * 2 - 7) * (FAN - ((s.k4 * (s.k4 < 0 ? 7000 : 24000)) >> 8)), 14)) & 65535;
function mouth(s, o, i) { // where arm i leaves the head, in the world
  const a = fan(s, o, i), c = cos(o.be), n = sin(o.be);
  s.bx = o.x - ((c * 4 * s.sc) >> 14) + ((cos(a) * 5 * s.sc) >> 14);
  s.by = o.y - ((n * 4 * s.sc) >> 14) + ((sin(a) * 5 * s.sc) >> 14);
  return a;
}
// an arm lets go and picks somewhere else to hold
function reach(s, o, i, quick) {
  const A = o.arm[i], a = (mouth(s, o, i) + rnd(s, 8192) - 4096) & 65535, up = Math.max(s.k1, 0), in_ = Math.max(-s.k1, 0);
  let far = tdiv(LEN * (70 + rnd(s, 90)), 256);
  far = tdiv(far * (256 - tdiv(in_ * 190, 256)), 256);
  far += tdiv((LEN - far) * up, 256);
  // most of the time it stays in the picture
  if (s.n === 1 && rnd(s, 256) > up + 40) {
    const c = cos(a), n = sin(a), sx = s.bx - s.cx, sy = s.by - s.cy;
    let e = 200 * LED;
    if (c > 800) e = Math.min(e, tdiv((W * LED - sx) * 64, c >> 8));
    if (c < -800) e = Math.min(e, tdiv(sx * 64, -c >> 8));
    if (n > 800) e = Math.min(e, tdiv((H * LED - sy) * 64, n >> 8));
    if (n < -800) e = Math.min(e, tdiv(sy * 64, -n >> 8));
    far = Math.min(far, Math.max(tdiv(e * 256, s.sc) - 6 * LED - rnd(s, 8 * LED), 9 * LED));
  }
  const d = (far * s.sc) >> 8;
  A.px = s.bx + ((cos(a) * (d >> 4)) >> 10) + o.vx * 24;
  A.py = s.by + ((sin(a) * (d >> 4)) >> 10) + o.vy * 24;
  A.t0 = A.th;
  A.b0 = A.b;
  A.t = 0;
  A.run = quick ? 22 + rnd(s, 12) : 30 + rnd(s, 34);
  A.hold = 40 + rnd(s, 200);
  A.q0 = A.q;
  A.q1 = 1200 + rnd(s, 1300) + in_ * 2;
  A.far = far;
}
function life(s, o, k) {
  // it goes where the picture goes, and overshoots
  const seat = (s.n - 1) * 10 + k * 2, one = s.n === 1, tx = s.cx + SEATS[seat] * LED + (one ? s.ax - ((cos(o.be) * 11 * s.sc) >> 14) : 0) + ((sin(s.t * (71 + k * 17) + k * 9000) * s.sc) >> 11), ty = s.cy + (one ? s.sy + s.ay : SEATS[seat + 1] * LED) + ((sin(s.t * (53 + k * 13) + k * 21000) * s.sc) >> 11);
  const ox = o.vx;
  o.vx += (((tx - o.x) * 5) >> 9) - (((o.vx - s.vx) * 26) >> 8);
  o.vy += (((ty - o.y) * 5) >> 9) - (((o.vy - s.vy) * 26) >> 8);
  // the stroke: shut quickly, glide, and open
  const stroke = s.sw > 100;
  if (stroke) {
    o.ph++;
    if (o.ph >= o.per) (o.ph = 0), (o.per = 62 + rnd(s, 26));
    if (o.ph < 14) o.vy -= 30, (o.vx += ((s.vx - o.vx) * 20) >> 8);
  }
  const shut = o.ph < 14 ? ease(tdiv(o.ph * 256, 14)) : o.ph < 34 ? 256 : 256 - ease(Math.min(tdiv((o.ph - 34) * 256, 28), 256));
  o.shut += (((stroke ? shut : 0) - o.shut) * 60) >> 8;
  o.x += o.vx;
  o.y += o.vy;
  // the mantle leans back from where it is going and wobbles
  const lean = clip((o.vx * 34 * (256 - s.sw)) >> 8, -5200, 5200) + ((sin(s.t * 47 + k * 14000) * 5) >> 4) + ((o.vx * 40 * s.sw) >> 8);
  const turn = tdiv(((k & 1 ? -s.turn : s.turn) >> (one ? 0 : 1)) * (256 - s.sw), 256);
  o.bv += (((49152 + turn + clip(lean, -7000, 7000) - o.be) * 5) >> 8) - ((o.bv * 40) >> 8);
  o.be += o.bv;
  o.bend += ((clip((ox - o.vx) * 90 + o.bv * 3, -2600, 2600) - o.bend) * 24) >> 8;
  for (let i = 0; i < ARMS; i++) {
    const A = o.arm[i], a = mouth(s, o, i), side = i < 4 ? 1 : -1;
    // away from the ground they trail behind it
    if (s.sw > 0) {
      const open = 256 - o.shut, w = (o.be + 32768 + tdiv((i * 2 - 7) * (4200 + open * 74), 14)) & 65535;
      A.sth = w;
      A.sb = LEN - tdiv(LEN * open * (150 - ((Math.max(s.k1, 0) * 110) >> 8)), 65536) - tdiv(LEN * Math.max(-s.k1, 0) * 110, 65536);
    }
    if (s.sw > 128 && s.mode === 1) A.loose = 1;
    else if (A.loose) A.loose = 0, (A.th = i16(A.sth)), (A.b = A.sb), reach(s, o, i, true);
    if (!A.loose) {
      const dx = A.px - s.bx, dy = A.py - s.by, d = tdiv(isqrt((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4)) * 4096, s.sc), w = angle(dx, dy);
      if (A.t < A.run) {
        A.t++;
        const e = ease(tdiv(A.t * 256, A.run));
        A.th = A.t0 + ((i16(w - A.t0) * e) >> 8);
        A.b = A.b0 + (((d - A.b0) * e) >> 8) - ((((Math.min(A.b0, d) >> 1) * ((e * (256 - e)) >> 8)) >> 8) * 3);
        A.q = A.q0 + (((A.q1 - A.q0) * e) >> 8);
      } else {
        A.th = i16(w);
        A.b = d;
        if (--A.hold < 0 || iabs(i16(w - a)) > 9000 || d > LEN || d > A.far + 9 * LED || d < (A.far >> 1)) reach(s, o, i, false);
      }
    }
    A.w = (A.w + 190 + i * 13 + ((s.sw * 260) >> 8)) & 65535;
    A.side = side;
  }
  // the skin: what an arm touches it tastes, and the colour of it runs in along that arm and all over
  const T = o.tap;
  if (T >= 0) {
    if (o.arm[T].loose) o.tap = -1;
    else if (o.arm[T].t >= o.arm[T].run) {
      const S = s.star[o.prey];
      if (S.big > 200 && !S.wan) taste(s, o, S.c, T, o.arm[T].b >> 8), (S.wan = 1);
      o.tap = -1;
    }
  }
  if (o.front < FAR * 2) o.front += o.front < o.at ? 1 : 2;
  else if (o.tap < 0 && --o.wait < 0) {
    if (o.hid) (o.hid = 0), (o.wait = 60);
    else if (o.wait === -1 && !s.sw && s.k3 > -200 && rnd(s, 6) === 0) (o.hid = 1), (o.wait = 170 + rnd(s, 130));
    else if (s.sw || !hunt(s, o)) {
      if (o.wait < -300) taste(s, o, suit(s), -1, 0);
    }
  }
  if (o.hid && s.sw) (o.hid = 0), (o.wait = 60);
  o.veil += clip((o.hid ? 0 : FAR) - o.veil, -3, 3);
}
function taste(s, o, c, i, at) {
  o.old = o.now;
  o.now = c;
  o.src = i;
  o.at = at;
  o.front = 0;
  o.wait = 150 + rnd(s, 200);
}
// a colour that stands out here and that nobody wears
function suit(s) {
  let j = rnd(s, 5);
  for (let i = 0; i < 5; i++, j = (j + 1) % 5) {
    const c = SUITS[s.land * 5 + j];
    let ok = true;
    for (let m = 0; m < s.n; m++) if (s.oct[m].now === c) ok = false;
    for (let m = 0; m < STARS; m++) if (s.star[m].big && !s.star[m].wan && s.star[m].c === c) ok = false;
    if (ok) break;
  }
  return SUITS[s.land * 5 + j];
}
// the nearest starfish an arm can get to
function hunt(s, o) {
  let best = -1, near = 1 << 30;
  for (let k = 0; k < STARS; k++) {
    const S = s.star[k];
    if (S.big < 256 || S.wan || S.c === o.now) continue;
    const dx = (S.x - o.x) >> 4, dy = (S.y - o.y) >> 4, d = tdiv(isqrt(dx * dx + dy * dy) * 4096, s.sc);
    if (d > 20 * LED && d < 66 * LED && d < near) (near = d), (best = k);
  }
  if (best < 0) return false;
  const S = s.star[best];
  let arm = 0, off = 1 << 30;
  for (let i = 0; i < ARMS; i++) {
    const a = mouth(s, o, i), w = iabs(i16(angle(S.x - s.bx, S.y - s.by) - a));
    if (w < off) (off = w), (arm = i);
  }
  if (off > 9000) return false;
  const A = o.arm[arm];
  A.px = S.x;
  A.py = S.y;
  A.t0 = A.th;
  A.b0 = A.b;
  A.t = 0;
  A.run = 34;
  A.hold = 110 + rnd(s, 80);
  A.q0 = A.q;
  A.q1 = 2400;
  A.far = near;
  o.tap = arm;
  o.prey = best;
  return true;
}
// starfish open where nobody sits, and when they have been tasted they go
function sea(s) {
  for (let k = 0; k < STARS; k++) {
    const S = s.star[k], y = (S.y - s.cy) >> 8, x = (S.x - s.cx) >> 8;
    if (S.big) {
      if (S.wan && S.wan < 256) S.wan = Math.min(S.wan + 6, 256);
      if (S.wan === 256 && --S.wait < 0) S.grow = -5;
      if (y > H + 10 || y < -10 || x < -10 || x > W + 10) S.big = S.grow = 0, S.wait = 40 + rnd(s, 60);
      S.big = clip(S.big + S.grow, 0, 256);
      if (!S.big) S.wait = 40 + rnd(s, 90);
      S.rot = (S.rot + 20) & 65535;
    } else if (--S.wait < 0) {
      const nx = 6 + rnd(s, W - 12), ny = 8 + rnd(s, H - 16);
      let ok = true;
      for (let m = 0; m < s.n; m++) {
        const o = s.oct[m], dx = nx - ((o.x - s.cx) >> 8), dy = ny - ((o.y - s.cy) >> 8), lim = (22 * s.sc) >> 8;
        if (dx * dx + dy * dy < lim * lim || (iabs(dx) < lim && dy < 0 && dy > -2 * lim)) ok = false;
      }
      for (let m = 0; m < STARS; m++) if (m !== k && s.star[m].big) {
        const dx = nx - ((s.star[m].x - s.cx) >> 8), dy = ny - ((s.star[m].y - s.cy) >> 8);
        if (dx * dx + dy * dy < 400) ok = false;
      }
      if (ok) (S.c = suit(s)), (S.x = s.cx + nx * LED), (S.y = s.cy + ny * LED), (S.big = 1), (S.grow = 7), (S.wan = 0), (S.wait = 60 + rnd(s, 60)), (S.rot = rnd(s, 65536));
    }
  }
}
function pose(s) { // how it will sit there, and how near
  s.turn = rnd(s, 26000) - 13000;
  s.ax = rnd(s, 12 * LED) - 6 * LED;
  s.ay = rnd(s, 26 * LED) - 8 * LED;
  s.far = 214 + rnd(s, 80);
}
function land(s) { // somewhere else, coming in from the top; all of them before any comes back
  const G = s.G0;
  s.G0 = s.G1;
  s.G1 = G;
  s.T0 = s.T1;
  if (s.bag === 255) s.bag = 1 << s.land;
  do s.land = rnd(s, LANDS.length); while ((s.bag >> s.land) & 1);
  s.bag |= 1 << s.land;
  const L = LANDS[s.land], tile = rnd(s, 3) ? L[0] : rnd(s, TILES), y = rnd(s, H), x = rnd(s, W), sun = rnd(s, 3);
  const r = 140 + rnd(s, 116), g = 140 + rnd(s, 116), b = 140 + rnd(s, 116);
  s.T1 = tile * N + y * W + x;
  ramp(G, L, sun === 0 ? 256 : r, sun === 1 ? 256 : g, sun === 2 ? 256 : b);
  s.edge = s.cy - 10 * LED;
  pose(s);
}
function cue(s) {
  // the knob makes the walks shorter and the swims longer
  if (--s.left < 0) {
    if (s.mode === 0) (s.mode = 1), (s.left = 130 + rnd(s, 60)), land(s);
    else (s.mode = 0), (s.left = 620 + rnd(s, 420)), (s.hd = rnd(s, 65536));
  }
  if (s.k4 > 170 && s.mode === 0) s.left = Math.min(s.left, 0);
  if (s.k4 > 170 && s.mode === 1 && s.left < 40) (s.left = 420 + rnd(s, 200)), land(s);
  if (s.k4 < -60 && s.mode === 0) s.left = Math.max(s.left, 60);
  s.sw = clip(s.sw + (s.mode ? 10 : -7), 0, 256);
  // the picture walks with them, and stops and looks
  s.hd = (s.hd + (sin(s.t * 37) >> 8)) & 65535;
  const go = Math.max(tdiv(sin(s.t * 83) * 26, 16384) + 14, 0), slow = 256 - Math.min(Math.max(-s.k4, 0) * 2, 256), wx = s.mode ? sin(s.t * 60) >> 9 : (((cos(s.hd) * go) >> 14) * slow) >> 8, wy = s.mode ? -170 : (((sin(s.hd) * go) >> 14) * slow) >> 8;
  s.fx += ((wx * 16 - s.fx) * 10) >> 8;
  s.fy += ((wy * 16 - s.fy) * 10) >> 8;
  s.vx = s.fx >> 4;
  s.vy = s.fy >> 4;
  s.cx += s.vx;
  s.cy += s.vy;
}
// how many and how near
function crowd(s, jump) {
  const k = s.k2, n = k < 640 ? 1 : k < 800 ? 2 : k < 896 ? 3 : k < 976 ? 4 : 5; // 256 to a step of the knob
  const want = k < 512 ? 256 + tdiv((512 - k) * 200, 512) : k < 640 ? 256 - tdiv((k - 512) * 30, 128) : 190 - tdiv((k - 640) * 68, 384), seat = k < 512 ? 54 * LED + tdiv((512 - k) * 12 * LED, 512) : 54 * LED;
  if (jump) (s.zoom = s.far), (s.sc = (want * s.zoom) >> 8), (s.sy = seat);
  else (s.zoom += s.t & 1 ? clip(s.far - s.zoom, -1, 1) : 0), (s.sc += clip(((want * s.zoom) >> 8) - s.sc, -3, 3)), (s.sy += clip(seat - s.sy, -60, 60));
  for (let i = s.n; i < n; i++) { // newcomers swim in from the side
    const o = s.oct[i], seat = (n - 1) * 10 + i * 2, right = SEATS[seat] > 32;
    o.x = s.cx + (jump ? SEATS[seat] * LED : right ? 110 * LED : -46 * LED);
    o.y = s.cy + (n > 1 ? SEATS[seat + 1] * LED : s.sy);
    o.vx = o.vy = 0;
    s.n = Math.max(s.n, i + 1);
    o.old = o.now = suit(s);
    o.front = FAR * 2;
    for (let a = 0; a < ARMS; a++) {
      const w = mouth(s, o, a);
      o.arm[a].th = i16(w);
      o.arm[a].b = 20 * LED;
      reach(s, o, a, true);
    }
  }
  s.n = n;
}
// a long way out the ground is the same again, so go back there
function home(s, dx, dy) {
  s.cx += dx;
  s.cy += dy;
  s.edge += dy;
  for (const S of s.star) (S.x += dx), (S.y += dy);
  for (const o of s.oct) {
    o.x += dx;
    o.y += dy;
    for (const A of o.arm) (A.px += dx), (A.py += dy);
  }
}
const ROUND = 1 << 24;
function tick(s) {
  if (iabs(s.cx) > ROUND || iabs(s.cy) > ROUND) home(s, s.cx > ROUND ? -ROUND : s.cx < -ROUND ? ROUND : 0, s.cy > ROUND ? -ROUND : s.cy < -ROUND ? ROUND : 0);
  crowd(s, false);
  cue(s);
  sea(s);
  for (let k = 0; k < s.n; k++) life(s, s.oct[k], k);
  s.t = (s.t + 1) >>> 0;
}
function newState() {
  const oct = [];
  for (let k = 0; k < MOST; k++) {
    const arm = [];
    for (let i = 0; i < ARMS; i++) arm.push({ px: 0, py: 0, th: 0, b: 0, t0: 0, b0: 0, t: 0, run: 1, hold: 0, q: 1500, q0: 1500, q1: 1500, far: 0, sth: 0, sb: 0, loose: 0, w: (i * 9000 + k * 3000) & 65535, side: 1 });
    oct.push({ x: 0, y: 0, vx: 0, vy: 0, be: 49152, bv: 0, bend: 0, ph: 34, per: 70, shut: 0, now: 0, old: 0, front: FAR * 2, wait: 240 + k * 70, hid: 0, veil: FAR, tap: -1, prey: 0, src: -1, at: 0, arm });
  }
  const star = [];
  for (let k = 0; k < STARS; k++) star.push({ x: 0, y: 0, c: 0, big: 0, grow: 0, rot: 0, wan: 0, wait: 0 });
  return { star, rs: 1, t: 0, acc: 0, init: false, k1: 0, k2: 512, k3: 0, k4: 0, n: 0, sc: 256, sy: 54 * LED, cx: 0, cy: 0, fx: 0, fy: 0, vx: 0, vy: 0, bx: 0, by: 0, hd: 0, mode: 0, left: 0, sw: 0, land: 0, bag: 0, T0: 0, T1: 0, edge: 0, turn: 0, ax: 0, ay: 0, far: 256, zoom: 256, oct, px: new Uint32Array(N), bg: new Uint32Array(N), best: new Uint16Array(N).fill(65535), list: new Uint16Array(4096), lay: new Uint8Array(N), nl: 0, dye: new Uint32Array(MOST * 2 * 5 * 64), X: new Int32Array(64), Y: new Int32Array(64), R: new Int32Array(64), C: new Int32Array(64), S: new Int32Array(64), L: new Int32Array(64), A: new Int32Array(64), G0: new Uint32Array(384), G1: new Uint32Array(384) };
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.k1 = kn(kv[0]);
  s.k2 = clip(Math.floor(kv[1] * 256), 0, 1024);
  s.k3 = kn(kv[2]);
  s.k4 = kn(kv[3]);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.t = rnd(s, 65536);
    land(s);
    s.edge = s.cy + 2 * H * LED;
    s.hd = rnd(s, 65536);
    s.left = 500 + rnd(s, 300);
    crowd(s, true);
    for (let i = 0; i < 90; i++) tick(s);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- how it looks ----------------------------------------------------------
const rgb = (r, g, b) => (r << 16) | (g << 8) | b;
const FULL = 128; // all of an LED free, in the top byte over its colour
const part = (v, k) => (((((v & 0xff00ff) * k) >>> 7) & 0xff00ff) | ((((v & 0xff00) * k) >>> 7) & 0xff00)) >>> 0;
// 64 shades of one colour, from its shade to its shine
function shades(D, o, r, g, b) {
  for (let i = 0; i < 64; i++) {
    const k = Math.min(36 + tdiv(i * 9, 2), 256), hi = Math.max(i - 42, 0) * 9, f = (c, w) => ((c * k + w * (256 - k)) >> 8) + (((255 - c) * hi) >> 8);
    D[o + i] = rgb(f(r, 34), f(g, 0), f(b, 70)); // what the light misses goes violet
  }
}
function ramp(D, L, r, g, b) {
  for (let e = 0; e < 384; e++) {
    const i = clip(e - 64, 0, 255), j = Math.min(tdiv(i * 3, 256), 2), f = i * 3 - j * 256, c = (k, m) => (((L[1 + j * 3 + k] * (256 - f) + L[4 + j * 3 + k] * f) >> 8) * m) >> 8;
    D[e] = rgb(c(0, r), c(1, g), c(2, b));
  }
}
function ground(s) {
  const F = s.bg, gx = s.cx >> 8, gy = s.cy >> 8, fx = (s.cx & 255) >> 4, fy = (s.cy & 255) >> 4, edge = (s.edge - s.cy) >> 8, U = s.X;
  // the sun through the waves: big soft patches that drift, worked out every 8 LEDs
  const sun = (i, y) => ((sin((gx + i * 8) * 700 + (gy + y) * 390 + s.t * 61) + sin((gx + i * 8) * -910 + (gy + y) * 520 + s.t * 43 + (sin((gy + y) * 330 - s.t * 29) >> 1))) * 17) >> 9;
  for (let y = 0, p = 0; y < H; y++) {
    if (!(y & 7)) for (let i = 0; i < 9; i++) (U[i] = sun(i, y)), (U[i + 16] = (sun(i, y + 8) - U[i]) >> 3);
    else for (let i = 0; i < 9; i++) U[i] += U[i + 16];
    let lit = 0, more = 0;
    for (let x = 0; x < W; x++, p++) {
      if (!(x & 7)) (lit = U[x >> 3]), (more = (U[(x >> 3) + 1] - lit) >> 3);
      else lit += more;
      const up = y - edge < ((LAND[3 * N + ((x + gx) & 63)] - 128) >> 4), O = up ? s.T1 : s.T0, T = O - (O & (N - 1));
      const x0 = (x + gx + O) & 63, x1 = (x0 + 1) & 63, r0 = T + ((((y + gy) << 6) + O) & 8128), r1 = T + ((((y + gy + 1) << 6) + O) & 8128);
      const v = ((LAND[r0 + x0] * (16 - fx) + LAND[r0 + x1] * fx) * (16 - fy) + (LAND[r1 + x0] * (16 - fx) + LAND[r1 + x1] * fx) * fy) >> 8;
      F[p] = (up ? s.G1 : s.G0)[v + (lit >> 4) + 64];
    }
  }
}
// a round thing at node j: which LEDs are nearest to it of all of its own kind
function stamp(s, j) {
  const X = s.X[j], Y = s.Y[j], r = s.R[j], R = r + 128;
  const xa = Math.max((X - R + 255) >> 8, 0), xb = Math.min((X + R) >> 8, W - 1), ya = Math.max((Y - R + 255) >> 8, 0), yb = Math.min((Y + R) >> 8, H - 1);
  if (xa > xb || ya > yb) return;
  const r16 = r >> 4, inv = tdiv(384 << 16, r16 * r16), lim = (r16 + 8) * (r16 + 8), B = s.best, F = s.px;
  for (let y = ya; y <= yb; y++) {
    const dy = (y * 256 - Y) >> 4, d0 = dy * dy;
    for (let x = xa, p = y * W + xa; x <= xb; x++, p++) {
      const dx = (x * 256 - X) >> 4, d = dx * dx + d0;
      if (d >= lim || F[p] < 0x1000000) continue;
      const key = (Math.min(Math.imul(d, inv) >> 16, 1022) << 6) | j, b = B[p];
      if (key < b) {
        if (b === 65535) {
          if (s.nl >= 4096) continue;
          s.list[s.nl++] = p;
        }
        B[p] = key;
      }
    }
  }
}
const EYE = [0xffc828, 0x9cf0ff];
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const HOLD = 0x1000000;
function put(s, p, v, a, id) {
  const q = s.px[p], k = ((q >>> 24) * a) >> 8;
  s.px[p] = (q - k * HOLD + part(v, k)) >>> 0;
  if (a >= 128 && !s.lay[p]) s.lay[p] = id;
}
const dim = (v, k) => ((((v & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((v & 0xff00) * k) >>> 8) & 0xff00);
// everything the nodes of one part cover
function paint(s, o, k, id, nn, side, from, tip) {
  const inv = tdiv(65536, s.sc), D = k * 640, bare = Math.min(o.veil, s.k3 < 0 ? tdiv((256 + s.k3) * 104, 256) - 8 : FAR), loud = s.k3 > 0 ? tdiv((256 - s.k3) * 104, 256) - 8 : FAR * 2, big = s.sc > 200;
  for (let i = 0; i < s.nl; i++) {
    const p = s.list[i], key = s.best[p], j = key & 63, r = s.R[j];
    s.best[p] = 65535;
    const a = Math.min(((r * (256 - ROOT[key >> 6])) >> 8) + 128, 256);
    if (a <= 0) continue;
    const dx = (p & 63) * 256 - s.X[j], dy = (p >> 6) * 256 - s.Y[j], per = PER[Math.min(r >> 3, 1023)];
    const across = (dy * s.C[j] - dx * s.S[j]) >> 14, along = (dx * s.C[j] + dy * s.S[j]) >> 14, u = clip((across * per) >> 8, -256, 256);
    const sl = s.A[j] + ((along * inv) >> 8), sp = Math.max(sl >> 8, 0);
    let l = FACE[iabs(u)] - ((u * s.L[j]) >> 8);
    if (!side && j === nn - 1 && along > 0) l = FACE[Math.min(ROOT[key >> 6], 256)] - (((dx * 9 + dy * 15) * per) >> 16);
    const grain = LAND[3 * N + ((sp * 2 + id * 5) & 127) * W + ((((across * inv) >> 15) + 32 + id * 11) & 63)];
    const far = from + sp + (grain >> 5), set = (tip ? iabs(o.at - sp) + (grain >> 5) : o.at + far) < o.front ? 0 : 320;
    let kind = 0;
    if (side) {
      const w = u * side;
      if (w > 40 + Math.max(15 - sp, 0) * 18) {
        kind = 1;
        if (w > 64 && r > 330) {
          const m = Math.min(sp, ROWS - 2), ph = KISS[m] + (((KISS[m + 1] - KISS[m]) * (sl & 255)) >> 8), q = SUCKER[(((w - 64) * 21) >> 8) * 16 + ((ph & 255) >> 4)];
          if (q) kind = q === 2 && r > 1450 ? 3 : 2;
        }
      } else l += (grain - 128) >> 4;
    } else l += (grain - 110) >> 4;
    if (kind < 1 && far > loud && ((sl + o.front * 40) >> 11) & 1) kind = 4;
    // what is over it keeps the light off
    const up = p - W * 2 - 1;
    let shade = false;
    if (up >= 0 && (p & 63) > 0) {
      const q = s.lay[up];
      shade = q > 0 && q !== id;
    }
    if (kind && kind < 4) l = 24 + ((l * 5) >> 3);
    l = clip(shade ? (l >> 1) - 1 : l, 0, 63);
    let c;
    if (far > bare) {
      c = dim(s.bg[p], Math.min(110 + l * 4, 256));
    } else c = s.dye[D + set + kind * 64 + l];
    put(s, p, c, a, id);
  }
  s.nl = 0;
}
function node(s, j, x, y, r, h, at) {
  const c = cos(h), n = sin(h);
  s.X[j] = x;
  s.Y[j] = y;
  s.R[j] = r;
  s.C[j] = c;
  s.S[j] = n;
  s.A[j] = at;
  s.L[j] = (c * 15 - n * 9) >> 14; // how much one side of it faces the light
}
function arm(s, o, k, i) {
  const A = o.arm[i], sc = s.sc, a = mouth(s, o, i), sw = s.sw;
  const th = A.loose ? A.sth : A.th + ((i16(A.sth - A.th) * sw) >> 8), b = Math.max(A.loose ? A.sb : A.b + (((A.sb - A.b) >> 4) * sw >> 4), 4 * LED), side = A.side;
  const bow = clip(i16(a - th) >> 1, -8000, 8000), wave = 1500 + ((sw * 1500) >> 8);
  let x = s.bx - s.cx, y = s.by - s.cy, hc = th - bow, nn = 0;
  for (let at = 0; at < LEN && nn < NODES; nn++) {
    const m = at >> 8, r = THICK[m] + (((THICK[m + 1] - THICK[m]) * (at & 255)) >> 8), step = Math.max((r * 115) >> 8, tdiv(65536, sc));
    let h = hc;
    if (at < b) h = th + bow - tdiv(bow * 2 * (at >> 4), b >> 4);
    h += (((sin((at * 5 - A.w) & 65535) * wave) >> 14) * Math.min(at, 20 * LED) >> 8) * 13 >> 8;
    node(s, nn, x, y, Math.max((r * sc) >> 8, 150), h, at);
    const d = (step * sc) >> 8;
    x += (s.C[nn] * d) >> 14;
    y += (s.S[nn] * d) >> 14;
    at += step;
    if (at > b) hc += side * ((tdiv(A.q * 256, ((LEN - at) >> 8) + 3) >> 8) * 11 * Math.min((at - b) >> 3, 256) >> 8) * step >> 8;
  }
  s.nl = 0;
  for (let j = 0; j < nn; j++) stamp(s, j);
  paint(s, o, k, k * 16 + i + 2, nn, side, 8, i === o.src);
}
function eye(s, o, k, x, y) { // the pupil stays level whichever way the head leans
  const R = (860 * s.sc) >> 8, r = (640 * s.sc) >> 8, cy = (y + 128) & -256, id = k * 16 + 1, thin = Math.max((R * 40) >> 8, 130), D = k * 640 + (o.front > o.at + 8 ? 0 : 320);
  for (let py = Math.max((cy - R - 128) >> 8, 0); py <= Math.min((cy + R + 255) >> 8, H - 1); py++) for (let px = Math.max((x - R - 128) >> 8, 0); px <= Math.min((x + R + 255) >> 8, W - 1); px++) {
    const dx = px * 256 - x, dy = py * 256 - cy, d = isqrt(dx * dx + dy * dy), a = clip(R + 128 - d, 0, 256);
    if (!a) continue;
    const q = py * W + px, slit = (clip(thin + 128 - iabs(dy), 0, 256) * clip(((r * 210) >> 8) + 128 - iabs(dx), 0, 256)) >> 8, iris = clip(r + 128 - d, 0, 256);
    let v = s.dye[D + 64 + clip(38 - tdiv((dx * 9 + dy * 15), R), 0, 63)];
    v = mix(v, mix(d > r - 60 ? 0x140a28 : EYE[o.now === 2 ? 1 : 0], 0x08041c, slit), iris);
    put(s, q, v, a, id);
  }
}
function octopus(s, o, k) {
  const D = k * 640, sc = s.sc;
  for (let e = 0; e < 2; e++) {
    const S = SKINS[e ? o.old : o.now], at = D + e * 320;
    shades(s.dye, at, S[0], S[1], S[2]);
    shades(s.dye, at + 64, S[3], S[4], S[5]);
    shades(s.dye, at + 128, S[6], S[7], S[8]);
    shades(s.dye, at + 192, S[3] >> 1, S[4] >> 1, S[5] >> 1);
    shades(s.dye, at + 256, S[9], S[10], S[11]);
  }
  const x0 = o.x - s.cx, y0 = o.y - s.cy, c = cos(o.be), n = sin(o.be);
  // eyes, then the head and the mantle, then the arms from the outside in
  for (let e = -1; e < 2; e += 2) eye(s, o, k, x0 + ((c * 5 * sc) >> 14) - ((n * e * 7 * sc) >> 14), y0 + ((n * 5 * sc) >> 14) + ((c * e * 7 * sc) >> 14));
  s.nl = 0;
  let x = x0 - ((c * 2 * sc) >> 14), y = y0 - ((n * 2 * sc) >> 14), h = o.be;
  const nn = BULB.length, puff = (sin(s.t * 420 + k * 9000) >> 9) - ((o.shut * 34) >> 8);
  for (let j = 0; j < nn; j++) {
    const r = BULB[j] + (j > 4 ? (BULB[j] * puff) >> 8 : 0);
    node(s, j, x, y, (r * sc) >> 8, h, j * 3 * LED);
    x += (s.C[j] * 3 * sc) >> 14;
    y += (s.S[j] * 3 * sc) >> 14;
    h += j > 3 ? o.bend >> 2 : 0;
  }
  for (let j = 0; j < nn; j++) stamp(s, j);
  paint(s, o, k, k * 16 + 1, nn, 0, 0, false);
  for (const i of [7, 0, 6, 1, 5, 2, 4, 3]) arm(s, o, k, i);
  // the web they all grow out of
  node(s, 0, x0 - ((c * 6 * sc) >> 14), y0 - ((n * 6 * sc) >> 14), ((3300 - o.shut * 5) * sc) >> 8, o.be, 0);
  s.nl = 0;
  stamp(s, 0);
  paint(s, o, k, k * 16 + 10, 1, 0, 8, false);
}
// a starfish, lying on the ground
function starfish(s, S) {
  const R = (((1700 * Math.max(s.sc, 170)) >> 8) * ease(S.big)) >> 8, x = S.x - s.cx, y = S.y - s.cy;
  if (R < 200) return;
  const K = SKINS[S.c];
  for (let py = Math.max((y - R - 128) >> 8, 0); py <= Math.min((y + R + 640) >> 8, H - 1); py++) for (let px = Math.max((x - R - 128) >> 8, 0); px <= Math.min((x + R + 640) >> 8, W - 1); px++) {
    for (let low = 1; low >= 0; low--) { // its shadow, and then it
      const dx = px * 256 - x - low * 300, dy = py * 256 - y - low * 400, d = isqrt(dx * dx + dy * dy);
      if (d > R + 128) continue;
      const w = iabs((((angle(dx, dy) + S.rot) & 65535) % 13107) - 6553), q = 256 - tdiv(w * 256, 6554), rim = (R * (106 + ((150 * q * q) >> 16))) >> 8, a = clip(rim - d + 128, 0, 256), p = py * W + px;
      if (!a) continue;
      const v = s.bg[p];
      if (low) s.bg[p] = dim(v, 256 - ((a * 90) >> 8));
      else {
        const l = clip(256 - tdiv(d * 110, R) - tdiv((dx * 9 + dy * 15) * 4, R) + (q > 200 && (d >> 8) & 1 ? 60 : 0), 90, 330), wan = Math.min(S.wan, 256), c = (j, g) => Math.min((((K[j] * (256 - wan) + g * wan) >> 8) * l) >> 8, 255);
        s.bg[p] = mix(v, rgb(c(0, 226), c(1, 220), c(2, 214)), a);
      }
    }
  }
}
export function draw(display, params) {
  const s = params.st, F = s.px, B = s.bg;
  ground(s);
  for (let k = 0; k < STARS; k++) if (s.star[k].big) starfish(s, s.star[k]);
  s.lay.fill(0);
  F.fill(FULL * HOLD);
  for (let k = 0; k < s.n; k++) octopus(s, s.oct[k], k);
  // their shadow on the ground, further off the further up they are
  const ox = 1 + ((s.sw * 5) >> 8), oy = 2 + ((s.sw * 9) >> 8), o2 = (oy + 1) * W + ox + 1, o1 = oy * W + ox;
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    let v = F[p], left = v >>> 24;
    if (left) {
      const k = 256 - (x >= ox && y >= oy && s.lay[p - o1] ? 70 : 0) - (x > ox && y > oy && s.lay[p - o2] ? 60 : 0);
      v = (v & 0xffffff) + dim(B[p], (left * k) >> 7);
    }
    display.setPixel(x, y, (v >> 16) & 255, (v >> 8) & 255, v & 255);
  }
}
