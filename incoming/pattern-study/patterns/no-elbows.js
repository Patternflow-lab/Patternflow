// ===== Patternflow pattern =====
// Title:   No Elbows
// Family:  octopus
// Idea:    An octopus has no bones, so an elbow is wherever it puts one: it reaches by running one bend out along an arm, holds on with what is left curled up, and each of the eight makes up its own mind. What an arm touches it tastes, and the colour of it runs up that arm and out over the whole skin.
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
const MOST = 5, ARMS = 8, NODES = 64, STARS = 4;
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
const FACE = new Int32Array(512).fill(8); // how light a round thing is there, of 64, and a rim of half an LED round the thinnest
for (let i = 0; i < 256; i++) FACE[i] = 8 + tdiv(isqrt(65536 - i * i) * 32, 256);
const PER = new Int32Array(1024); // one over a radius, Q16, by every eighth one
for (let i = 0; i < 1024; i++) PER[i] = tdiv(65536, i * 8 + 4);
const ROWS = 81;
const REST = new Int32Array(ROWS); // one over what is left of the arm there, Q14
for (let i = 0; i < ROWS; i++) REST[i] = tdiv(16384, ROWS + 2 - i);
const THICK = new Int32Array(ROWS), KISS = new Int32Array(ROWS); // half an arm's width by LEDs along it, and how many suckers there are up to there, 256 to one
for (let i = 0, k = 0; i < ROWS; i++) {
  const x = tdiv((80 - i) * 65536, 80), h = isqrt(x), f = Math.max(9 - i, 0), g = Math.max(6 - i, 0), wide = ((1090 * ((h * isqrt(h << 8)) >> 8)) >> 8) + 190 + ((f * f * 540) >> 7);
  THICK[i] = wide - tdiv(wide * g * g * g, 360); // round where it starts
  KISS[i] = k;
  k += tdiv(65536, Math.max((wide * 3) >> 2, 400));
}
// the head and the mantle from the chin up: how far from the last, and half the width, 256ths of an LED
const BULB = [0, 300, 256, 900, 512, 1440, 832, 1700, 768, 1960, 768, 2010, 768, 1860, 768, 1760, 768, 1990, 768, 2480, 768, 2900, 768, 3130, 768, 3200, 768, 3150, 768, 2960, 768, 2620, 768, 2080, 512, 1560, 384, 900, 192, 300];
const TEX = 28; // the rays of a starfish in its own little picture
const FLAT = new Uint8Array(4096), RIDGE = new Uint8Array(4096); // a starfish: how far inside its rim, 128 on it, and how light it is
for (let i = 0; i < 4096; i++) {
  const x = ((i & 63) - 32) * 64, y = ((i >> 6) - 32) * 64, d = isqrt(x * x + y * y), R = TEX * 64, w = iabs((angle(x, y) % 13107) - 6553), q = 256 - tdiv(w * 256, 6554), rim = (R * (106 + ((150 * q * q) >> 16))) >> 8;
  FLAT[i] = clip(128 + tdiv((rim - d) * 256, R), 0, 255);
  RIDGE[i] = clip(128 - tdiv(d * 55, R) + (q > 200 && ((d * 7) >> 8) & 1 ? 30 : 0), 40, 160);
}
const TONE = new Int32Array(37 * 64); // and how light an arm is there: by how much one side of it faces the light, then across it
for (let i = 0; i < 37; i++) for (let j = 0; j < 64; j++) TONE[i * 64 + j] = FACE[Math.min(iabs(j * 16 - 504), 511)] - (((j * 16 - 504) * (i - 18)) >> 8);
const PAD = 32, KIND = 104, SUIT = KIND * 5; // 64 shades of a colour with room on either side, and the five colours of a suit
const SUCKER = new Int32Array(768); // a sucker in 16 by 16, over what is under the arm: none for the thinnest, its rim, and its cup too for the thickest
for (let i = 0; i < 256; i++) {
  const x = (i & 15) * 2 - 15, y = (i >> 4) * 2 - 15, d = x * x + y * y;
  SUCKER[i] = KIND;
  SUCKER[256 + i] = d < 190 ? KIND * 2 : KIND;
  SUCKER[512 + i] = d < 40 ? KIND * 3 : d < 190 ? KIND * 2 : KIND;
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
  // the stroke: it snaps shut and eases open again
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
  o.veil += clip((o.hid ? -8 : FAR) - o.veil, -3, 3);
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
  const want = k < 512 ? 246 + tdiv((512 - k) * 210, 512) : k < 640 ? 246 - tdiv((k - 512) * 22, 128) : 190 - tdiv((k - 640) * 80, 384), seat = k < 512 ? 54 * LED + tdiv((512 - k) * 12 * LED, 512) : 54 * LED;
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
const FREE = 0x80000000; // an LED with nothing on it: how much of it is free, of 128, in the top byte over its colour
function newState() {
  const oct = [];
  for (let k = 0; k < MOST; k++) {
    const arm = [];
    for (let i = 0; i < ARMS; i++) arm.push({ px: 0, py: 0, th: 0, b: 0, t0: 0, b0: 0, t: 0, run: 1, hold: 0, q: 1500, q0: 1500, q1: 1500, far: 0, sth: 0, sb: 0, loose: 0, w: (i * 9000 + k * 3000) & 65535, side: 1 });
    oct.push({ x: 0, y: 0, vx: 0, vy: 0, be: 49152, bv: 0, bend: 0, ph: 34, per: 70, shut: 0, now: 0, old: 0, front: FAR * 2, wait: 240 + k * 70, hid: 0, veil: FAR, tap: -1, prey: 0, src: -1, at: 0, arm });
  }
  const star = [];
  for (let k = 0; k < STARS; k++) star.push({ x: 0, y: 0, c: 0, big: 0, grow: 0, rot: 0, wan: 0, wait: 0 });
  return { star, rs: 1, t: 0, acc: 0, init: false, k1: 0, k2: 512, k3: 0, k4: 0, n: 0, sc: 256, sy: 54 * LED, cx: 0, cy: 0, fx: 0, fy: 0, vx: 0, vy: 0, bx: 0, by: 0, hd: 0, mode: 0, left: 0, sw: 0, land: 0, bag: 0, T0: 0, T1: 0, edge: 0, turn: 0, ax: 0, ay: 0, far: 256, zoom: 256, oct, px: new Uint32Array(N), bed: new Uint32Array(N), id: new Uint8Array(N), dye: new Uint32Array(MOST * 2 * SUIT), X: new Int32Array(64), Y: new Int32Array(64), R: new Int32Array(64), C: new Int32Array(64), S: new Int32Array(64), D: new Int32Array(64), A: new Int32Array(64), half: 0, drawn: false, ya: 0, yb: 0, e: 0, m: 0, row: new Int32Array(W), row1: new Int32Array(W), G0: new Uint32Array(384), G1: new Uint32Array(384) };
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  if (s.half) return; // nothing moves until the other half of the picture is there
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
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- how it looks ----------------------------------------------------------
// from the front to the back: eyes, heads, arms, webs, over a bed with the starfish on it
const rgb = (r, g, b) => (r << 16) | (g << 8) | b;
const HOLD = 0x1000000;
const part = (v, k) => (((((v & 0xff00ff) * k) >>> 7) & 0xff00ff) | ((((v & 0xff00) * k) >>> 7) & 0xff00)) >>> 0;
const dim = (v, k) => ((((v & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((v & 0xff00) * k) >>> 8) & 0xff00);
const mix = (a, b, k) => ((((a & 0xff00ff) * (256 - k) + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * (256 - k) + (b & 0xff00) * k) >>> 8) & 0xff00);
// 64 shades of one colour, from its shade to its shine; what the light misses goes violet
function shades(D, o, r, g, b) {
  for (let e = 0; e < KIND; e++) {
    const i = clip(e - PAD, 0, 63), k = Math.min(36 + tdiv(i * 9, 2), 256), hi = Math.max(i - 42, 0) * 9, f = (c, w) => ((c * k + w * (256 - k)) >> 8) + (((255 - c) * hi) >> 8);
    D[o + e] = rgb(f(r, 34), f(g, 0), f(b, 70));
  }
}
function ramp(D, L, r, g, b) {
  for (let e = 0; e < 384; e++) {
    const i = clip(e - 64, 0, 255), j = Math.min(tdiv(i * 3, 256), 2), f = i * 3 - j * 256, c = (k, m) => (((L[1 + j * 3 + k] * (256 - f) + L[4 + j * 3 + k] * f) >> 8) * m) >> 8;
    D[e] = (rgb(c(0, r), c(1, g), c(2, b)) | FREE) >>> 0;
  }
}
// what one part of one of them is painted with
function skin(s, o, k, id, from, tip) {
  const bare = Math.min(o.veil, s.k3 < 0 ? tdiv((256 + s.k3) * 104, 256) - 8 : FAR), loud = s.k3 > 0 ? tdiv((256 - s.k3) * 104, 256) - 8 : FAR * 2, sweep = o.front < FAR * 2;
  return { D: k * 2 * SUIT + PAD, id: k * 16 + id, from, tip, at: o.at, front: o.front, crawl: o.front * 40, sweep, bare, loud, odd: sweep || bare < FAR || loud < FAR, inv: tdiv(65536, s.sc), spin: 32 + (k * 16 + id) * 11 };
}
// a share a, of 256, of LED p goes to v: from what is left of the bed there
function put(s, K, p, v, a) {
  const q = s.px[p], k = ((q >>> 24) * a) >> 8;
  s.px[p] = (q - k * HOLD - part(s.bed[p], k) + part(v, k)) >>> 0;
  if (a >= 128 && !s.id[p]) s.id[p] = K.id; // the further to the front the smaller
}
// the skin of LED p: how light l, which of the five colours, and where on the part it is
function cover(s, K, p, a, l, kind, sl, grain) {
  const up = p >= W * 2 && p & 63 ? s.id[p - W * 2 - 1] : 0;
  if (up && up < K.id) l = (l >> 1) - 1; // what is over it keeps the light off
  if (K.odd) {
    const sp = sl >> 8, out = K.from + sp + (grain >> 5);
    if (!kind && out > K.loud && ((sl + K.crawl) >> 11) & 1) kind = KIND * 4;
    if (out > K.bare) return put(s, K, p, dim(s.bed[p], clip(110 + l * 4, 110, 256)), a); // the bed, as dark as it is round
    if (K.sweep && (K.tip ? iabs(K.at - sp) + (grain >> 5) : K.at + out) >= K.front) kind += SUIT;
  }
  put(s, K, p, s.dye[K.D + kind + l], a);
}
// Where an arm crosses line q, upright if it goes sideways there and level if it does not: the LEDs of that line, round mid.
function rung(s, K, q, mid, r, flat, sec, C, S, way, at) {
  const small = s.sc < 170, half = ((r + 128) * sec) >> 12, a0 = Math.max((mid - half + 255) >> 8, flat ? s.ya : 0), a1 = Math.min((mid + half) >> 8, flat ? s.yb : W - 1); // small: too small for a grain and for one sucker from the next
  if (q < (flat ? 0 : s.ya) || q > (flat ? W - 1 : s.yb) || a0 > a1) return;
  const per = PER[r >> 3], dU = (flat ? C : -S) * way * per, dL = (flat ? S : C) * K.inv, tone = (((C * 15 - S * 9) >> 14) * way + 18) * 64 + 32; // how light it is across
  const under = 40 + Math.max(15 - (at >> 8), 0) * 18, cup = small ? 0 : r > 1450 ? 512 : r > 330 ? 256 : 0, row = 3 * N + (((at >> 7) + K.id * 5) & 127) * W + 32, go = flat ? W : 1;
  let U = ((a0 * 256 - mid) * dU) >> 8, L = (a0 * 256 - mid) * (dL >> 8);
  for (let i = a0, p = flat ? a0 * W + q : q * W + a0; i <= a1; i++, p += go, U += dU, L += dL) {
    if (s.px[p] < HOLD) continue;
    const u = U >> 14, a = Math.min((((256 - iabs(u)) * r) >> 8) + 128, 256);
    if (a <= 0) continue;
    const sl = at + (L >> 14);
    let l = TONE[tone + (u >> 4)], kind = 0, grain = 128;
    if (u > under) {
      kind = small ? KIND * 2 : KIND;
      l = 24 + ((l * 5) >> 3);
      if (cup) {
        const m = clip(sl >> 8, 0, ROWS - 2), ph = KISS[m] + (((KISS[m + 1] - KISS[m]) * (sl & 255)) >> 8);
        kind = SUCKER[cup + (Math.max((Math.min(u, 256) - 64) * 21, 0) >> 8) * 16 + ((ph & 255) >> 4)];
      }
    } else if (!small) (grain = LAND[row + (u >> 4)]), (l += (grain - 120) >> 4);
    cover(s, K, p, a, l, kind, sl, grain);
  }
}
// The head and the mantle, through its nodes, whose width changes quickly. Every LED belongs to the piece between the two
// cuts it lies between, and a row of a piece goes from one of its four sides to another: an edge is where it crosses the
// row, 2^18 to an LED, and how far it moves in a row.
const STEEP = 512; // less than this and the row runs along it
function side(s, X, Y, nx, ny, y) {
  const m = tdiv(-ny * 1024, nx);
  s.e = X * 1024 + (y * 256 - Y) * m;
  s.m = m * 256;
}
function bulb(s, K, nn) {
  for (let j = 0; j < nn - 1; j++) {
    const X = s.X[j], Y = s.Y[j], X1 = s.X[j + 1], Y1 = s.Y[j + 1], C = s.C[j], S = s.S[j], b = j ? j - 1 : 0, e = j < nn - 2 ? j + 1 : j, r0 = s.R[j], r1 = s.R[j + 1], at = s.A[j], thick = Math.max(r0, r1) + 128;
    const ax = (s.C[b] + C) >> 1, ay = (s.S[b] + S) >> 1, bx = (s.C[e] + C) >> 1, by = (s.S[e] + S) >> 1;
    const kink = Math.max(iabs((s.C[b] * S - s.S[b] * C) >> 14), iabs((s.C[e] * S - s.S[e] * C) >> 14)), wy = (iabs(C) * thick + iabs(S) * ((thick * kink) >> 14)) >> 14;
    const ya = Math.max((Math.min(Y, Y1) - wy + 255) >> 8, s.ya), yb = Math.min((Math.max(Y, Y1) + wy) >> 8, s.yb);
    if (ya > yb || Math.min(X, X1) - thick * 2 >= W * LED || Math.max(X, X1) + thick * 2 < 0) continue;
    // the cut it starts at, the cut it ends at, and its two long sides
    let e0 = 0, m0 = 0, e1 = 0, m1 = 0, e2 = 0, m2 = 0, half = 0;
    if (iabs(ax) >= STEEP) side(s, X, Y, ax, ay, ya), (e0 = s.e), (m0 = s.m);
    if (iabs(bx) >= STEEP) side(s, X1, Y1, bx, by, ya), (e1 = s.e), (m1 = s.m);
    if (iabs(S) >= STEEP) side(s, X, Y, S, -C, ya), (e2 = s.e), (m2 = s.m), (half = tdiv(thick << 14, iabs(S)) * 1024);
    const slope = tdiv((r1 - r0) * 256, s.D[j]), norm = tdiv(65536, isqrt(65536 + slope * slope)), light = (C * 15 - S * 9) >> 14;
    for (let y = ya; y <= yb; y++, e0 += m0, e1 += m1, e2 += m2) {
      const dy = y * 256 - Y;
      let lo = 0, hi = W - 1;
      if (ax >= STEEP) lo = Math.max(lo, (e0 + 262143) >> 18);
      else if (ax <= -STEEP) hi = Math.min(hi, e0 >> 18);
      else if (dy * ay < 0) continue;
      if (bx >= STEEP) hi = Math.min(hi, (e1 - 1) >> 18);
      else if (bx <= -STEEP) lo = Math.max(lo, (e1 >> 18) + 1);
      else if ((y * 256 - Y1) * by >= 0) continue;
      if (half) (lo = Math.max(lo, (e2 - half + 262143) >> 18)), (hi = Math.min(hi, (e2 + half) >> 18));
      let al = (lo * 256 - X) * C + dy * S, ac = dy * C - (lo * 256 - X) * S;
      for (let x = lo, p = y * W + lo; x <= hi; x++, p++, al += C * 256, ac -= S * 256) {
        if (s.px[p] < HOLD) continue;
        const along = al >> 14, across = ac >> 14, r = r0 + ((along * slope) >> 8), a = Math.min((((r - iabs(across)) * norm) >> 8) + 128, 256);
        if (a <= 0) continue;
        const u = clip((across * PER[clip(r >> 3, 0, 1023)]) >> 8, -256, 256), sl = at + ((along * K.inv) >> 8), grain = LAND[3 * N + (((sl >> 7) + K.id * 5) & 127) * W + (((across >> 7) + K.spin) & 63)];
        cover(s, K, p, a, FACE[iabs(u)] - ((u * light) >> 8) + ((grain - 120) >> 4), 0, sl, grain);
      }
    }
  }
}
function node(s, j, x, y, r, h, at) {
  s.X[j] = x;
  s.Y[j] = y;
  s.R[j] = r;
  s.C[j] = cos(h);
  s.S[j] = sin(h);
  s.A[j] = at;
}
// An arm, walked from the head to its tip a line of LEDs at a time, and straight on until it has turned by this much, a big one less and a small one more.
const KINK = 1100;
function arm(s, o, k, i, id) {
  const A = o.arm[i], K = skin(s, o, k, id, 8, i === o.src), sc = s.sc, a = mouth(s, o, i), sw = s.sw;
  const th = A.loose ? A.sth : A.th + ((i16(A.sth - A.th) * sw) >> 8), b = Math.max(A.loose ? A.sb : A.b + ((((A.sb - A.b) >> 4) * sw) >> 4), 4 * LED);
  const most = Math.min((b * 3) >> 1, 8000), bow = clip(i16(a - th) >> 1, -most, most), bend = tdiv(bow * 512, b), wave = 1500 + ((sw * 1500) >> 8), tight = A.q * 11, kink = tdiv(KINK << 16, sc); // no tighter a bend than it is thick
  let x = s.bx - s.cx, y = s.by - s.cy, hc = th - bow, flat = 0, q = 0, mid = 0, dir = 0, slope = 0, sec = 0, r = 0, dr = 0, C = 0, S = 0;
  for (let at = 0; ; ) {
    const m = Math.min(at >> 8, ROWS - 2), rest = ((LEN - at) * sc) >> 8, r0 = r;
    const h = (at < b ? th + bow - ((bend * at) >> 8) : hc) + ((((((sin((at * 5 - A.w) & 65535) * wave) >> 14) * Math.min(at, 20 * LED)) >> 8) * 13) >> 8);
    const c1 = cos(h), s1 = sin(h), want = iabs(c1) * (flat ? 9 : 8) > iabs(s1) * (flat ? 8 : 9) ? 1 : 0;
    // the corner where it goes over from lines of one kind to lines of the other
    if (dir && want !== flat) for (let j = (r * 3) >> 10; j > 0; j--) (q += dir), (mid += slope), rung(s, K, q, mid, r0, flat, sec, C, S, A.side, Math.min(at, LEN - 1));
    r = Math.max(((THICK[m] + (((THICK[m + 1] - THICK[m]) * (at & 255)) >> 8)) * sc) >> 8, 150);
    // the end of it, or what is left of it cannot get back to where it shows
    if (at >= LEN || Math.max(x - W * LED, y - (s.yb + 1) * LED, -x, s.ya * LED - y) > r + 2 * LED + rest) break;
    C = c1;
    S = s1;
    const c = want ? C : S, to = c < 0 ? -1 : 1, X = want ? x : y;
    q = want !== flat || dir !== to ? (to > 0 ? (X + 255) >> 8 : X >> 8) : q + to;
    dir = to;
    flat = want;
    sec = tdiv(1 << 26, iabs(c));
    slope = ((want ? S : C) * sec) >> 18; // from one line to the next
    const d = q * LED - X, step = ((sec >> 4) * K.inv) >> 8, turn = at < b ? iabs(bend) : (((tight * REST[m]) >> 14) * Math.min((at - b) >> 3, 256)) >> 8; // the further out the tighter
    const n = clip(tdiv(kink, (turn + (wave >> 3)) * step), 1, at < 5 * LED ? 1 : 6), far = ((iabs(d) * step) >> 8) + (n - 1) * step;
    mid = (want ? y : x) + ((d * dir * slope) >> 8);
    dr = r > 150 ? (((THICK[m + 1] - THICK[m]) * sc) >> 8) * step >> 8 : 0;
    for (let j = 0, z = at + ((iabs(d) * step) >> 8); ; z += step) {
      rung(s, K, q, mid, r, flat, sec, C, S, A.side, Math.min(z, LEN - 1));
      if (++j === n) break;
      q += dir;
      mid += slope;
      r = Math.max(r + dr, 150);
    }
    if (want) (x = q * LED), (y = mid);
    else (y = q * LED), (x = mid);
    if (at >= b) hc += A.side * ((turn * far) >> 8);
    at = Math.min(at + far, LEN);
  }
}
const near = (d2, inv, R) => (ROOT[Math.min(Math.imul(d2, inv) >> 16, 1023)] * R) >> 8; // the root of it, 256ths of an LED
function eye(s, o, K, x, y) { // the pupil stays level whichever way the head leans
  const R = ((860 * s.sc) >> 8) + 128, r = (640 * s.sc) >> 8, my = (y + 128) & -256, thin = Math.max((R * 38) >> 8, 130), D = K.D + KIND + (o.front > o.at + 8 ? 0 : SUIT), inv = tdiv(384 << 16, (R >> 4) * (R >> 4)), gold = o.now === 2 ? 0x9cf0ff : 0xffc828, li = tdiv(65536, R);
  for (let qy = Math.max((my - R + 255) >> 8, s.ya); qy <= Math.min((my + R) >> 8, s.yb); qy++) for (let qx = Math.max((x - R + 255) >> 8, 0); qx <= Math.min((x + R) >> 8, W - 1); qx++) {
    const dx = qx * 256 - x, dy = qy * 256 - my, d = near((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4), inv, R), a = Math.min(R - d, 256);
    if (a <= 0) continue;
    const slit = (clip(thin + 128 - iabs(dy), 0, 256) * clip(((r * 210) >> 8) + 128 - iabs(dx), 0, 256)) >> 8, iris = clip(r + 128 - d, 0, 256), v = s.dye[D + clip(38 - (((dx * 9 + dy * 15) * li) >> 16), 0, 63)];
    put(s, K, qy * W + qx, mix(v, mix(d > r - 60 ? 0x140a28 : gold, 0x08041c, slit), iris), a);
  }
}
// the web they all grow out of
function web(s, K, x, y, r) {
  const R = r + 128, inv = tdiv(384 << 16, (R >> 4) * (R >> 4)), li = tdiv(65536, R);
  for (let qy = Math.max((y - R + 255) >> 8, s.ya); qy <= Math.min((y + R) >> 8, s.yb); qy++) for (let qx = Math.max((x - R + 255) >> 8, 0); qx <= Math.min((x + R) >> 8, W - 1); qx++) {
    const p = qy * W + qx;
    if (s.px[p] < HOLD) continue;
    const dx = qx * 256 - x, dy = qy * 256 - y, d = near((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4), inv, R), a = Math.min(R - d, 256);
    if (a > 0) cover(s, K, p, a, 26 - (((dx * 9 + dy * 15) * li) >> 16), 0, d, 128);
  }
}
function octopus(s, o, k) {
  const D = k * 2 * SUIT, sc = s.sc;
  for (let e = 0; e < 2; e++) {
    const S = SKINS[e ? o.old : o.now], at = D + e * SUIT;
    shades(s.dye, at, S[0], S[1], S[2]);
    shades(s.dye, at + KIND, S[3], S[4], S[5]);
    shades(s.dye, at + KIND * 2, S[6], S[7], S[8]);
    shades(s.dye, at + KIND * 3, S[3] >> 1, S[4] >> 1, S[5] >> 1);
    shades(s.dye, at + KIND * 4, S[9], S[10], S[11]);
  }
  const x0 = o.x - s.cx, y0 = o.y - s.cy, c = cos(o.be), n = sin(o.be), K = skin(s, o, k, 1, 0, false);
  // eyes, then the head and the mantle, then the arms from the outside in
  for (let e = -1; e < 2; e += 2) eye(s, o, K, x0 + ((c * 5 * sc) >> 14) - ((n * e * 7 * sc) >> 14), y0 + ((n * 5 * sc) >> 14) + ((c * e * 7 * sc) >> 14));
  let x = x0 - ((((c * 2112) >> 8) * sc) >> 14), y = y0 - ((((n * 2112) >> 8) * sc) >> 14), h = o.be, at = -1600;
  const puff = (sin(s.t * 420 + k * 9000) >> 9) - ((o.shut * 34) >> 8), skip = sc < 170 ? 2 : 1; // small ones by every other node
  let nn = 0;
  for (let j = 0; j < 20; j += skip, nn++) {
    let step = 0;
    for (let i = 1; i <= skip && j + i < 20; i++) step += BULB[(j + i) * 2];
    const r = BULB[j * 2 + 1] + (j > 7 ? (BULB[j * 2 + 1] * puff) >> 8 : 0), d = (step * sc) >> 8;
    node(s, nn, x, y, (r * sc) >> 8, h, at);
    s.D[nn] = d;
    x += (s.C[nn] * d) >> 14;
    y += (s.S[nn] * d) >> 14;
    at += step;
    if (j > 6) h += (o.bend * skip) >> 2;
  }
  bulb(s, K, nn);
  [7, 0, 6, 1, 5, 2, 4, 3].forEach((i, j) => arm(s, o, k, i, j + 2));
  web(s, skin(s, o, k, 10, 8, false), x0 - ((c * 6 * sc) >> 14), y0 - ((n * 6 * sc) >> 14), ((3300 - o.shut * 5) * sc) >> 8);
}
// a starfish and its shadow, lying on the bed, from row ya to row yb
function starfish(s, S) {
  const R = (((1700 * Math.max(s.sc, 170)) >> 8) * ease(S.big)) >> 8, x = S.x - s.cx, y = S.y - s.cy;
  if (R < 200) return;
  const wan = Math.min(S.wan, 256), tone = (j, v) => (SKINS[S.c][j] * (256 - wan) + v * wan) >> 8, r = tone(0, 226), g = tone(1, 220), b = tone(2, 214);
  const c = cos(S.rot), n = sin(S.rot), li = tdiv(65536, R), into = (v) => tdiv((v >> 8) * TEX, R) * 256, du = tdiv(TEX * 256 * c, R), dv = tdiv(TEX * 256 * n, R), su = into(300 * c - 400 * n), sv = into(300 * n + 400 * c);
  const xa = Math.max((x - R - 128 + 255) >> 8, 0), xb = Math.min((x + R + 428) >> 8, W - 1);
  const inside = (u, v) => ((u | v) >>> 0 < 1048576 ? clip((((FLAT[(v >> 14) * 64 + (u >> 14)] - 128) * R) >> 8) + 128, 0, 256) : 0);
  for (let qy = Math.max((y - R - 128 + 255) >> 8, s.ya); qy <= Math.min((y + R + 528) >> 8, s.yb); qy++) {
    const dy = qy * 256 - y;
    let dx = xa * 256 - x, u = into(dx * c - dy * n) + 524288, v = into(dx * n + dy * c) + 524288;
    for (let qx = xa, p = qy * W + xa; qx <= xb; qx++, p++, dx += 256, u += du, v += dv) {
      const a = inside(u, v), low = a < 256 ? inside(u - su, v - sv) : 0;
      let q = s.bed[p] & 0xffffff;
      if (low) q = dim(q, 256 - ((low * 90) >> 8));
      if (a) {
        const l = clip(RIDGE[(v >> 14) * 64 + (u >> 14)] * 2 - (((dx * 9 + dy * 15) * li) >> 14), 90, 330);
        q = mix(q, rgb(Math.min((r * l) >> 8, 255), Math.min((g * l) >> 8, 255), Math.min((b * l) >> 8, 255)), a);
      }
      s.bed[p] = (q | FREE) >>> 0;
    }
  }
}
// one row of a ground, between its LEDs as the picture is, 256 to a step
function line(s, T, y, D) {
  const O = T & (N - 1), u = (s.cx & 255) >> 4, v = (s.cy & 255) >> 4, r0 = T - O + (((y << 6) + O) & 8128), r1 = T - O + ((((y + 1) << 6) + O) & 8128), x0 = (s.cx >> 8) + O;
  let c = LAND[r0 + (x0 & 63)] * (16 - v) + LAND[r1 + (x0 & 63)] * v;
  for (let x = 0; x < W; x++) {
    const x1 = (x0 + x + 1) & 63, d = LAND[r0 + x1] * (16 - v) + LAND[r1 + x1] * v;
    D[x] = c * 16 + (d - c) * u;
    c = d;
  }
}
// the bed, from row ya to row yb
function ground(s) {
  const gx = s.cx >> 8, gy = s.cy >> 8, rim = (s.edge - s.cy) >> 8, U = s.X, V = s.Y, D = s.row, E = s.row1;
  // the sun through the waves: big soft patches that drift, worked out every 8 LEDs
  const sun = (x, y) => ((sin(x * 700 + y * 390 + s.t * 61) + sin(x * -910 + y * 520 + s.t * 43 + (sin(y * 330 - s.t * 29) >> 1))) * 15) >> 5;
  for (let y = s.ya, p = y * W; y <= s.yb; y++) {
    for (let i = 0; i < 9; i++) {
      if (y & 7) U[i] += V[i];
      else (U[i] = sun(gx + i * 8, gy + y)), (V[i] = (sun(gx + i * 8, gy + y + 8) - U[i]) >> 3);
    }
    // the new ground above its edge, the old one below, and both where the edge is
    if (y >= rim - 8) line(s, s.T0, y + gy, D);
    if (y < rim + 8) line(s, s.T1, y + gy, E);
    for (let x = 0; x < W; x++, p++) {
      const up = y < rim + 8 && (y < rim - 8 || y < rim + ((LAND[3 * N + ((x + gx) & 63)] - 128) >> 4)), i = x >> 3;
      s.bed[p] = (up ? s.G1 : s.G0)[((up ? E : D)[x] + U[i] + ((U[i + 1] - U[i]) >> 3) * (x & 7) + 16384) >> 8];
    }
  }
}
// the picture from row ya to row yb
function paint(s, ya, yb) {
  const a = ya * W, b = (yb + 1) * W;
  s.ya = ya;
  s.yb = yb;
  ground(s);
  for (let k = 0; k < STARS; k++) if (s.star[k].big) starfish(s, s.star[k]);
  s.px.set(s.bed.subarray(a, b), a);
  s.id.fill(0, a, b);
  for (let k = 0; k < s.n; k++) octopus(s, s.oct[k], k);
  // Their shadows, where the bed is what shows: further off the further up they are.
  const ox = 1 + ((s.sw * 5) >> 8), oy = 2 + ((s.sw * 9) >> 8), who = (x, y) => (x < 0 || y < 0 ? 0 : s.id[y * W + x]);
  for (let y = ya, p = a; y <= yb; y++) for (let x = 0; x < W; x++, p++) if (!s.id[p]) {
    const v = s.px[p];
    s.px[p] = v - dim(s.bed[p], ((v >>> 24) * ((who(x - ox, y - oy) ? 70 : 0) + (who(x - ox - 1, y - oy - 1) ? 60 : 0))) >> 7);
  }
}
// One that swims is all new in every frame. Otherwise little of it moves far, or there are many of them: then a picture
// takes two frames, its upper half in the one and its lower half in the other, and shows when both are there.
export function draw(display, params) {
  const s = params.st, whole = !s.drawn || (s.n === 1 && s.sw > 0);
  if (s.half) paint(s, H / 2, H - 1);
  else if (whole) paint(s, 0, H - 1);
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) display.setPixel(x, y, (s.px[p] >> 16) & 255, (s.px[p] >> 8) & 255, s.px[p] & 255);
  if (s.half || whole) s.half = 0;
  else paint(s, 0, H / 2 - 1), (s.half = 1);
  s.drawn = true;
}
