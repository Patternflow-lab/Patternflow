// ===== Patternflow pattern =====
// Title:   Smear Frames
// Family:  animation
// Idea:    Four flat cartoon shapes in ink outlines hop between random key spots the way a hand-drawn animator moves them: a wind-up, an eased arc, one smeared drawing for a frame too fast to in-between, a squash on arrival and a wobble while their trailing blobs catch up.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: The principles of animation: timing and spacing, slow in and slow out, squash and stretch, anticipation, arcs, follow-through and overlapping action (Frank Thomas and Ollie Johnston, The Illusion of Life, 1981); the smear frame, multiples and speed lines of the Warner and UPA shorts of the 1940s and 50s (from memory); the drawing original, pattern round 336
// Round:   336
// ===============================
// @matrix 64x128
// @knobs Spacing=-1..1, Squash=0..3, Smear=-1..1, Follow=0..1
//
// Knob 1: Spacing. How the in-betweens of a move are spaced in time. At -1 they are even, a robotic glide that is never smeared; at 0, the opening, slow in and slow out (one smoothstep, the middle at 1.5 times the mean speed); every 0.2 to the right folds in one more, until at 1 the shape waits and then crosses in a frame or two at 11 times the mean speed, so the move is mostly its smear. The hold starts on landing, so a snappier move holds longer.
// Knob 2: Squash. How far the shapes squash and stretch, area kept: 0 rigid, 2 the opening (a wind-up squash to 0.7, a stretch up to 2 times along the flight, an arrival squash near 0.55), 3 rubbery (up to 2.5 times). It also sets the wind-up's length, 0.12 s at 0 to 0.33 s at 3, and the overshoot on landing.
// Knob 3: Smear. How a frame too fast to in-between is drawn. At 0, the opening, the shape is pulled into one tapered smear along its last 80 ms of path, one outline round the lot. To the left the smear shortens and up to four shrinking copies spread back along the last 260 ms, the multiples. To the right the smear shortens, the squash and stretch drop by up to 65 percent, four broken speed lines two LED wide trail the last 300 ms of path, and a cloud of three puffs hangs 1.6 s where the shape set off, a smaller one 0.6 s where it lands.
// Knob 4: Follow. Follow-through: each shape trails two paler blobs on a spring and wobbles as it settles. At 0 the spring is stiff (7 Hz, damping 0.92, at most one radius of lag) and the settle dies in 60 ms; at the opening 0.06 the blobs peek out behind in fast moves; at 1 it is loose (1.5 Hz, damping 0.14, up to 3.2 radii of lag), the blobs stream behind and swing past, and the settle rings about 2 s while the hold waits for it.
//
// The picture. A dusky plum ground, lighter towards the middle, and four flat shapes 17 to 22 LED across, each with a two-LED navy ink line and a small shine: a tomato ball, a sunflower soft box (a superellipse of power four), a sky-blue bean (a bent capsule) and a mint drop. Their two blobs, in paler tints, rest tucked inside the body and show only while they lag.
//
// The acting. An actor holds a key pose 0.3 to 1.2 s, then picks the best of 16 random spots 24 to 92 LED away and far from where the others rest. After its wind-up it flies on a quadratic arc bulging 0.16 to 0.42 of the distance to one side, in 0.24 s plus 3.5 ms a LED. At 98 percent of the path it lands, squashing harder the faster it flew. A frame is too fast when its last 80 ms of path is 0.6 of a radius or more. Four seconds of play run before the first frame.
//
// The drawing. Each layer (a dust cloud, a copy, or a body with its smear and blobs) is a mask grown by two LED, the growth inked and the mask filled, in painter's order.
//
// The device twin, smear-frames.h, is integer-exact: shapes are tested in rotated, stretched coordinates by sums of squares, the stretch costs one integer square root, the tables are built in exact integers, the play runs in 4 ms steps of integer microseconds, and every random number is one 32-bit draw.

const W = 64, H = 128, MW = W + 4; // the mask keeps a clear border of two LED
const NA = 4, STEP = 4000; // us a step
const VWIN = 40000, SMEAR_US = 80000, MULT_US = 260000, STREAK_US = 300000, ZIP_US = 1600000, DUST_US = 600000, PREWARM = 1000;
const HOLD = 0, ANTIC = 1, MOVE = 2;

// sine, Q14, 1024 a turn, from a Taylor polynomial in exact integers (numbers are exact below 2^53)
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const ONE = 16777216, X = Math.floor((i * 52707179) / 512), x2 = Math.floor((X * X) / ONE);
  let t = ONE;
  for (const k of [72, 42, 20, 6]) t = ONE - Math.floor(Math.floor((x2 * t) / ONE) / k);
  const s = Math.floor((Math.floor((X * t) / ONE) + 512) / 1024);
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}
// exp(-i/32), Q12
const DEC = new Int32Array(257);
for (let i = 0, v = 1048576; i <= 256; i++) {
  DEC[i] = v >> 8;
  v = Math.floor((v * 1016315) / 1048576);
}
// the ground: dusky plum, lifted gently towards the middle
const GX = new Int32Array(W), GY = new Int32Array(H), BGP = new Uint8Array(65 * 3);
for (let x = 0; x < W; x++) GX[x] = 256 - ((((2 * x - 63) * (2 * x - 63) * 256) / 4624) | 0);
for (let y = 0; y < H; y++) GY[y] = 256 - ((((2 * y - 127) * (2 * y - 127) * 256) / 18496) | 0);
for (let g = 0; g <= 64; g++) {
  const B = [32, 22, 52], L = [22, 15, 32];
  for (let c = 0; c < 3; c++) BGP[g * 3 + c] = B[c] + ((L[c] * g) >> 6);
}

// the actors: ball, soft box, bean, drop. Lengths Q8 LED, body coordinates Q10.
const RA = [2560, 2368, 2816, 2240], RB = [2560, 2368, 1792, 2240]; // half width, half height
const NU = [2560, 2368, 1792, 2240]; // what body u and v are divided by
const REACH = [2688, 2944, 3072, 3488]; // farthest point of the shape from its centre
const RS = [2560, 2368, 2304, 2240]; // the radius speed is measured in
const FILL = [[244, 72, 54], [255, 192, 30], [64, 164, 252], [64, 222, 156]];
const SHX = [-360, -420, -700, -380], SHY = [-400, -440, -560, -120], SHR = [215, 225, 250, 220];
const FDX = [8192, 4240, -9830, 4240], FDY = [-14189, -15826, -13107, 15826]; // which way the blobs trail before the first move, Q14
// the blobs: radii, and where they rest, tucked inside the body behind its centre
const R1 = RS.map((r) => (r * 82) >> 8), R2 = RS.map((r) => (r * 56) >> 8);
const F1D = RS.map((r) => (r * 141) >> 8), F2D = RS.map((r) => (r * 51) >> 8);
const LAT = [-184, -66, 56, 172], LF = [180, 256, 220, 150]; // speed lines: across the body, length
const DASH = [0, 140, 172, 256, 0, 90, 120, 256, 0, 190, 214, 256, 0, 110, 150, 256];
const DR = [204, 256, 204];
const INK = [6, 6, 26], SHINE = [255, 250, 236], STREAK = [226, 214, 252], DUST = [196, 182, 226];
const TINT = [];
for (let a = 0; a < NA; a++)
  for (const w of [40, 84]) TINT.push(FILL[a].map((c) => c + (((255 - c) * w) >> 8)));

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function isqrt(n) {
  let r = 0, b = 1 << 28;
  while (b > n) b >>= 2;
  for (; b !== 0; b >>= 2) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
  }
  return r;
}
// a smoothstep, Q12; the spacing folds in L>>8 of them and blends towards the next
const ss = (x) => (((x * x) >> 12) * (12288 - 2 * x)) >> 12;
function ease(t, L) {
  let a = t;
  for (let j = 0; j < L >> 8; j++) a = ss(a);
  return L & 255 ? a + (((ss(a) - a) * (L & 255)) >> 8) : a;
}
// the unit vector of (dx, dy) Q8 into UX, UY, Q14; returns the length in 1/16 LED
let UX = 16384, UY = 0, PX = 0, PY = 0, BX = 0, BY = 0, EA = 0, TA = 0, TB = 0;
function unit(dx, dy) {
  const x4 = dx >> 4, y4 = dy >> 4, l = isqrt(x4 * x4 + y4 * y4);
  UX = l ? ((x4 * 16384) / l) | 0 : 16384;
  UY = l ? ((y4 * 16384) / l) | 0 : 0;
  return l;
}
const dist2 = (ax, ay, bx, by) => ((ax - bx) >> 4) * ((ax - bx) >> 4) + ((ay - by) >> 4) * ((ay - by) >> 4);

function newState() {
  const A = [];
  for (let a = 0; a < NA; a++)
    A.push({
      ph: HOLD, t0: 0, dur: 0, mt: 0, md: 1, p0x: 0, p0y: 0, qx: 0, qy: 0, p1x: 0, p1y: 0, d0x: 16384, d0y: 0, d1x: 16384, d1y: 0,
      has: 0, zh: 0, zt: 0, zx: 0, zy: 0, zdx: 0, zdy: 0, tx: 0, ty: 0, lt: 0, lx: 16384, ly: 0, lpx: 0, lpy: 0, imp: 0, peak: 0, f: new Int32Array(8),
    });
  return {
    init: false, clock: 0, acc: 0, A, k2: 512, k3: 0, L: 256, K: 0, C: 0, lag: 0, tau: 0,
    fb: new Uint8Array(W * H * 3), M: new Uint8Array(MW * (H + 4)), EL: new Int32Array(8 * 16), ne: 0,
  };
}

// the path of the last move at a time (P0 before, P1 after) into PX, PY; returns the eased progress, Q12
function pathAt(st, A, time) {
  const el = (time - A.mt) | 0;
  if (el <= 0 || el >= A.md) {
    PX = el <= 0 ? A.p0x : A.p1x;
    PY = el <= 0 ? A.p0y : A.p1y;
    return el <= 0 ? 0 : 4096;
  }
  let t = (((el >> 4) << 12) / (A.md >> 4)) | 0;
  t = t > 4096 ? 4096 : t;
  const s = ease(t, st.L);
  const w0 = ((4096 - s) * (4096 - s)) >> 12, w2 = (s * s) >> 12, w1 = 4096 - w0 - w2;
  PX = (w0 * A.p0x + w1 * A.qx + w2 * A.p1x) >> 12;
  PY = (w0 * A.p0y + w1 * A.qy + w2 * A.p1y) >> 12;
  return s;
}
// path covered over the last win us, in radii, Q12
function speedOf(st, A, a, win) {
  pathAt(st, A, st.clock);
  const hx = PX, hy = PY;
  pathAt(st, A, (st.clock - win) >>> 0);
  return ((unit(hx - PX, hy - PY) * 65536) / RS[a]) | 0;
}
// the body's centre now into BX, BY: the path, the wind-up lean, the settle's overshoot
function bodyAt(st, A, a) {
  const clock = st.clock, s = pathAt(st, A, clock);
  EA = 0;
  if (A.ph === ANTIC) {
    const t = (((((clock - A.t0) | 0) >> 4) << 12) / (A.dur >> 4)) | 0;
    EA = (t * t) >> 12;
  } else if (A.ph === MOVE) EA = s < 1024 ? 4096 - 4 * s : 0;
  const lean = (((RS[a] * 56) >> 8) * EA) >> 12;
  BX = PX - ((A.d0x * lean) >> 14);
  BY = PY - ((A.d0y * lean) >> 14);
  const tau = (clock - A.lt) | 0;
  if (A.has && tau < st.tau * 8) {
    const di = ((tau * 32) / st.tau) | 0, amp = (((((A.imp * st.k2) >> 8) * RS[a]) >> 12) * 77) >> 8;
    const o = (((amp * DEC[di]) >> 12) * SIN[(((tau >> 4) * 4510) >> 16) & 1023]) >> 14;
    BX += (A.lx * o) >> 14;
    BY += (A.ly * o) >> 14;
  }
}

function pickKey(st, a, first) {
  const A = st.A[a], clock = st.clock;
  const m = REACH[a] + 768, sx = W * 256 - 2 * m, sy = H * 256 - 2 * m;
  let best = -1, kx = 0, ky = 0;
  for (let c = 0; c < 16; c++) {
    const x = m + (((rnd32() >>> 16) * sx) >> 16), y = m + (((rnd32() >>> 16) * sy) >> 16);
    const dm = dist2(x, y, A.p1x, A.p1y);
    if (!first && (dm < 147456 || dm > 2166784)) continue;
    let dmin = 295936;
    for (let j = 0; j < (first ? a : NA); j++) {
      const d = dist2(x, y, st.A[j].p1x, st.A[j].p1y);
      if (j !== a && d < dmin) dmin = d;
    }
    if (dmin > best) {
      best = dmin;
      kx = x;
      ky = y;
    }
  }
  const sign = rnd32() >>> 31, bulge = 655 + (((rnd32() >>> 16) * 1065) >> 16), hold = rnd32() >>> 16;
  A.t0 = clock;
  if (first) {
    A.p0x = A.p1x = kx, A.p0y = A.p1y = ky, A.mt = clock, A.tx = FDX[a], A.ty = FDY[a];
    A.dur = 60000 + a * 220000 + ((hold * 3125) >> 16) * 64;
    return;
  }
  if (best < 0) {
    A.dur = 200000;
    return;
  }
  A.p0x = A.p1x, A.p0y = A.p1y, A.p1x = kx, A.p1y = ky;
  const dx = kx - A.p0x, dy = ky - A.p0y, mx = (A.p0x + kx) >> 1, my = (A.p0y + ky) >> 1;
  let k = sign ? bulge : -bulge;
  for (let tries = 0; tries < 3; tries++) {
    A.qx = mx + ((-dy * k) >> 12);
    A.qy = my + ((dx * k) >> 12);
    const ax = (mx + A.qx) >> 1, ay = (my + A.qy) >> 1;
    if (ax >= 768 && ax <= W * 256 - 768 && ay >= 768 && ay <= H * 256 - 768) break;
    k = tries === 0 ? -k : k >> 2;
  }
  A.md = 240000 + ((unit(dx, dy) * 3500) >> 4);
  unit(A.qx - A.p0x, A.qy - A.p0y);
  A.d0x = UX, A.d0y = UY;
  unit(kx - A.qx, ky - A.qy);
  A.d1x = UX, A.d1y = UY, A.tx = -A.d0x, A.ty = -A.d0y, A.ph = ANTIC;
  A.dur = 120000 + ((st.k2 * 70000) >> 8);
  A.mt = (clock + A.dur) >>> 0;
}

function land(st, A) {
  A.has = 1, A.lt = st.clock, A.lx = A.d1x, A.ly = A.d1y, A.tx = -A.d1x, A.ty = -A.d1y, A.lpx = A.p1x, A.lpy = A.p1y;
  A.imp = 492 + ((655 * (A.peak > 8192 ? 8192 : A.peak)) >> 12);
}

// a blob on its spring towards (tx, ty), Q12, kept within lagMax of it
function spring(st, f, n, tx, ty, lagMax) {
  let px = f[n], py = f[n + 1], vx = f[n + 2], vy = f[n + 3];
  vx += (st.K * (tx - px) - st.C * vx) >> 14;
  vy += (st.K * (ty - py) - st.C * vy) >> 14;
  vx = vx > 163840 ? 163840 : vx < -163840 ? -163840 : vx;
  vy = vy > 163840 ? 163840 : vy < -163840 ? -163840 : vy;
  px += vx;
  py += vy;
  const dx = (px - tx) >> 8, dy = (py - ty) >> 8, l = isqrt(dx * dx + dy * dy), lm = lagMax >> 8;
  if (l > lm) {
    px = tx + (((((px - tx) >> 4) * lm) / l) | 0) * 16;
    py = ty + (((((py - ty) >> 4) * lm) / l) | 0) * 16;
  }
  f[n] = px, f[n + 1] = py, f[n + 2] = vx, f[n + 3] = vy;
}
// where the blobs rest, from the body's centre and from the first blob
const rest1 = (a, b, d) => (b << 4) + ((d * F1D[a]) >> 10);
const rest2 = (a, b, d) => b + ((d * F2D[a]) >> 10);

function step(st) {
  const clock = (st.clock = (st.clock + STEP) >>> 0);
  for (let a = 0; a < NA; a++) {
    const A = st.A[a], el = (clock - A.t0) | 0;
    if (A.ph === HOLD && el >= A.dur) pickKey(st, a, false);
    else if (A.ph === ANTIC && el >= A.dur) {
      A.ph = MOVE, A.t0 = A.mt = clock, A.peak = 0;
      A.zh = 1, A.zt = clock, A.zx = A.p0x, A.zy = A.p0y, A.zdx = A.d0x, A.zdy = A.d0y; // the zip-off: where the dust cloud hangs
    }
    if (A.ph === MOVE) {
      const rho = speedOf(st, A, a, VWIN);
      if (rho > A.peak) A.peak = rho;
      // it lands at 98 percent of the path, and holds (longer while the settle rings) from there
      if (pathAt(st, A, clock) >= 4014 || ((clock - A.t0) | 0) >= A.md) {
        land(st, A);
        A.ph = HOLD, A.t0 = clock;
        A.dur = 300000 + (rnd32() >>> 16) * 14 + 2 * st.tau;
      }
    }
    bodyAt(st, A, a);
    const f = A.f;
    spring(st, f, 0, rest1(a, BX, A.tx), rest1(a, BY, A.ty), st.lag * RS[a]);
    spring(st, f, 4, rest2(a, f[0], A.tx), rest2(a, f[1], A.ty), (st.lag * R1[a]) >> 1);
  }
}

export function setup(params) {
  params.st = newState();
}

const clampi = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = clampi(Math.floor(kv[0] * 256), -256, 256), k4 = clampi(Math.floor(kv[3] * 256), 0, 256);
  st.k2 = clampi(Math.floor(kv[1] * 256), 0, 768);
  st.k3 = clampi(Math.floor(kv[2] * 256), -256, 256);
  st.L = k1 < 0 ? k1 + 256 : 256 + k1 * 5;
  const wh = 2883 - ((2265 * k4) >> 8); // omega times the step, Q14: 7 Hz to 1.5 Hz
  st.K = (wh * wh) >> 14;
  st.C = (2 * (236 - ((200 * k4) >> 8)) * wh) >> 8; // damping 0.92 to 0.14
  st.lag = 16 + ((35 * k4) >> 8); // most lag, radii Q4
  st.tau = 60000 + ((440000 * k4) >> 8); // the settle's decay, us
  if (!st.init) {
    st.init = true;
    for (let a = 0; a < NA; a++) pickKey(st, a, true);
    for (let a = 0; a < NA; a++) {
      const f = st.A[a].f;
      bodyAt(st, st.A[a], a);
      f[0] = rest1(a, BX, st.A[a].tx);
      f[1] = rest1(a, BY, st.A[a].ty);
      f[4] = rest2(a, f[0], st.A[a].tx);
      f[5] = rest2(a, f[1], st.A[a].ty);
    }
    // four seconds of play before the first frame, so the opening is already acting
    for (let n = 0; n < PREWARM; n++) step(st);
  }
  let us = Math.round(dt * 1e6);
  st.acc += us > 100000 ? 100000 : us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// ---- drawing: elements [0] kind (0 body, 1 capsule), [1..4] box, [5..] the kind's own, [13] mask bits
function addBody(st, a, cx, cy, n, ext, bits) {
  st.EL.set([0, (cx - ext) >> 8, (cy - ext) >> 8, (cx + ext) >> 8, (cy + ext) >> 8, a, cx, cy, n[0], n[1], n[2], n[3], 0, bits], st.ne++ * 16);
}
function addCaps(st, ax, ay, bx, by, ra, rb, bits) {
  const len = unit(bx - ax, by - ay) * 16, rm = ra > rb ? ra : rb, sh = len < 256;
  st.EL.set([1, ((ax < bx ? ax : bx) - rm) >> 8, ((ay < by ? ay : by) - rm) >> 8, ((ax > bx ? ax : bx) + rm) >> 8, ((ay > by ? ay : by) + rm) >> 8,
    ax, ay, UX, UY, sh ? 0 : len, sh ? rm : ra, sh ? 0 : (((rb - ra) * 65536) / len) | 0, rm, bits], st.ne++ * 16);
}

// one element into the mask, or with a colour straight into the frame
function raster(st, o, col) {
  const EL = st.EL, M = st.M, fb = st.fb, bits = EL[o + 13];
  const x0 = EL[o + 1] < 0 ? 0 : EL[o + 1], y0 = EL[o + 2] < 0 ? 0 : EL[o + 2];
  const x1 = EL[o + 3] > W - 1 ? W - 1 : EL[o + 3], y1 = EL[o + 4] > H - 1 ? H - 1 : EL[o + 4];
  if (EL[o] === 0) {
    const a = EL[o + 5], n00 = EL[o + 8], n01 = EL[o + 9], n10 = EL[o + 10], n11 = EL[o + 11];
    const sx = SHX[a], sy = SHY[a], sr2 = SHR[a] * SHR[a];
    for (let y = y0; y <= y1; y++) {
      const Y = y * 256 + 128 - EL[o + 7], X = x0 * 256 + 128 - EL[o + 6];
      let U = n00 * X + n01 * Y, V = n10 * X + n11 * Y, mi = (y + 2) * MW + x0 + 2;
      for (let x = x0; x <= x1; x++, U += n00 * 256, V += n10 * 256, mi++) {
        const u = U >> 14, v = V >> 14;
        if (u <= -4096 || u >= 4096 || v <= -4096 || v >= 4096) continue;
        let inside;
        if (a === 0) inside = u * u + v * v <= 1048576;
        else if (a === 1) {
          if (u <= -1024 || u >= 1024 || v <= -1024 || v >= 1024) continue;
          const u2 = (u * u) >> 10, v2 = (v * v) >> 10;
          inside = u2 * u2 + v2 * v2 <= 1048576;
        } else if (a === 2) {
          const vb = v - ((((u * u) >> 10) * 190) >> 10);
          let du = (u < 0 ? -u : u) - 585;
          du = du < 0 ? 0 : du;
          inside = du * du + vb * vb <= 1048576;
        } else if (v >= 0) inside = u * u + v * v <= 1048576;
        else {
          const uu = (u * (1024 + ((-v * 640) >> 10))) >> 10, vv = (v * 683) >> 10;
          inside = uu * uu + vv * vv <= 1048576;
        }
        if (!inside) continue;
        const du = u - sx, dv = ((v - sy) * 3) >> 1;
        M[mi] |= bits & 16 && du * du + dv * dv <= sr2 ? bits : bits & ~16;
      }
    }
    return;
  }
  const ax = EL[o + 5], ay = EL[o + 6], ux = EL[o + 7], uy = EL[o + 8], len = EL[o + 9], ra = EL[o + 10], slope = EL[o + 11], rm = EL[o + 12];
  for (let y = y0; y <= y1; y++) {
    const Y = y * 256 + 128 - ay, X = x0 * 256 + 128 - ax;
    let AL = X * ux + Y * uy, AC = Y * ux - X * uy, mi = (y + 2) * MW + x0 + 2, fi = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, AL += ux * 256, AC -= uy * 256, mi++, fi += 3) {
      const ac = AC >> 14, al = AL >> 14;
      if (ac > rm || ac < -rm) continue;
      const t = al < 0 ? 0 : al > len ? len : al, da = al - t, r = ra + ((t * slope) >> 16);
      if (da > rm || da < -rm || da * da + ac * ac > r * r) continue;
      if (col) fb.set(col, fi);
      else M[mi] |= bits;
    }
  }
}

// one layer: the union of its elements (bit 1; 64 the shape, 32 and 128 the blobs, 16 the shine) filled, inked two LED round
function layer(st, col, shine, t1, t2) {
  const EL = st.EL, M = st.M, fb = st.fb, n = st.ne;
  st.ne = 0;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let o = 0; o < n * 16; o += 16) {
    x0 = EL[o + 1] < x0 ? EL[o + 1] : x0;
    y0 = EL[o + 2] < y0 ? EL[o + 2] : y0;
    x1 = EL[o + 3] > x1 ? EL[o + 3] : x1;
    y1 = EL[o + 4] > y1 ? EL[o + 4] : y1;
  }
  x0 = x0 < 2 ? 0 : x0 - 2;
  y0 = y0 < 2 ? 0 : y0 - 2;
  x1 = x1 > W - 3 ? W - 1 : x1 + 2;
  y1 = y1 > H - 3 ? H - 1 : y1 + 2;
  if (x1 < x0 || y1 < y0) return;
  for (let y = y0 - 1; y <= y1 + 1; y++) M.fill(0, (y + 2) * MW + x0 + 1, (y + 2) * MW + x1 + 4);
  for (let o = 0; o < n * 16; o += 16) raster(st, o, null);
  for (let y = y0; y <= y1; y++) for (let i = (y + 2) * MW + x0 + 2, e = i + x1 - x0; i <= e; i++) M[i] |= ((M[i - 1] | M[i] | M[i + 1]) & 1) << 1;
  for (let y = y0; y <= y1; y++) for (let i = (y + 2) * MW + x0 + 2, e = i + x1 - x0; i <= e; i++) M[i] |= ((M[i - MW] | M[i] | M[i + MW]) & 2) << 1;
  for (let y = y0; y <= y1; y++) for (let i = (y + 2) * MW + x0 + 2, e = i + x1 - x0; i <= e; i++) M[i] |= ((M[i - 1] | M[i + 1] | M[i - MW] | M[i + MW] | M[i]) & 4) << 1;
  for (let y = y0; y <= y1; y++)
    for (let x = x0, i = (y + 2) * MW + x0 + 2, f = (y * W + x0) * 3; x <= x1; x++, i++, f += 3) {
      const m = M[i];
      const c = m & 64 ? (m & 16 ? shine : col) : m & 32 ? t1 : m & 128 ? t2 : m & 8 ? INK : null;
      if (c !== null) fb.set(c, f);
    }
}

// the stretch tensor: a log stretch e along (dx, dy) as a traceless symmetric matrix
function addT(e, dx, dy) {
  TA += (e * (((dx * dx) >> 14) - ((dy * dy) >> 14))) >> 14;
  TB += (e * ((2 * dx * dy) >> 14)) >> 14;
}

// a dust cloud of three puffs under one outline: pops up, drifts apart and shrinks away over life us,
// round (px, py), fwd along (dx, dy); size is the big puff's radius in RS/256
function puffs(st, a, tau, life, px, py, dx, dy, fwd0, size, wL) {
  if (tau < 0 || tau >= life) return;
  const rs = RS[a], tn = ((tau * 256) / life) | 0;
  const bump = tn < 20 ? ((tn * 256) / 20) | 0 : 256 - (((tn - 20) * (tn - 20) * 256) / 55696 | 0);
  for (let j = 0; j < 3; j++) {
    const r = (((((((rs * size) >> 8) * DR[j]) >> 8) * bump) >> 8) * wL) >> 8;
    if (r < 512) continue;
    const side = ((rs * (180 + ((100 * tn) >> 8))) >> 8) * (j - 1);
    const fwd = fwd0 - (j === 1 ? (rs * 80) >> 8 : 0) - (((rs * 100) >> 8) * tn >> 8) * (fwd0 < 0 ? 1 : -1);
    const cx = px + ((dx * fwd) >> 14) - ((dy * side) >> 14), cy = py + ((dy * fwd) >> 14) + ((dx * side) >> 14);
    addCaps(st, cx, cy, cx, cy, r, r, 65);
  }
  layer(st, DUST, DUST, DUST, DUST);
}

function drawActor(st, a) {
  const A = st.A[a], clock = st.clock, rs = RS[a], fill = FILL[a], ago = (t) => pathAt(st, A, (clock - t) >>> 0);
  const wM = st.k3 < 0 ? -st.k3 : 0, wL = st.k3 > 0 ? st.k3 : 0, wC = 256 - wM - wL, Lg = st.L < 256 ? st.L : 256;
  const k2 = (st.k2 * (256 - ((166 * wL) >> 8))) >> 8; // the speed-line style keeps the drawing crisp

  bodyAt(st, A, a);
  const bx = BX, by = BY;
  TA = TB = 0;
  if (EA) addT(-((((k2 * 819) >> 8) * EA) >> 12), A.d0x, A.d0y);
  pathAt(st, A, clock);
  const hx = PX, hy = PY;
  ago(VWIN);
  const lv = unit(hx - PX, hy - PY);
  if (lv > 4) {
    const rho = ((lv * 65536) / rs) | 0;
    addT((((k2 * 1229) >> 8) * (rho > 6554 ? 6554 : rho)) >> 12, UX, UY);
  }
  const tau = (clock - A.lt) | 0;
  if (A.has && tau < st.tau * 8) {
    const di = ((tau * 32) / st.tau) | 0;
    addT(-((((((A.imp * k2) >> 8) * DEC[di]) >> 12) * SIN[((((tau >> 4) * 4510) >> 16) + 256) & 1023]) >> 14), A.lx, A.ly);
  }
  // the stretch: s along (dc, ds), 1/s across, area kept
  let s = 4096, is = 4096, dc = 16384, ds = 0;
  const eu = isqrt(TA * TA + TB * TB);
  if (eu >= 16) {
    const c2 = ((TA * 16384) / eu) | 0;
    dc = isqrt((16384 + c2) << 13);
    ds = (TB < 0 ? -1 : 1) * isqrt((16384 - c2) << 13);
    s = 4096 + (eu > 6144 ? 6144 : eu);
    is = (16777216 / s) | 0;
  }
  const dc2 = (dc * dc) >> 14, ds2 = (ds * ds) >> 14, dcs = (dc * ds) >> 14;
  const m00 = (dc2 * is + ds2 * s) >> 14, m01 = (dcs * (is - s)) >> 14, m11 = (ds2 * is + dc2 * s) >> 14;
  const N = [((m00 * 4096) / NU[a]) | 0, ((m01 * 4096) / NU[a]) | 0, ((m01 * 4096) / NU[a]) | 0, ((m11 * 4096) / NU[a]) | 0];
  const ext = ((REACH[a] * s) >> 12) + 256;

  // too fast to in-between?
  ago(SMEAR_US);
  const fast = Lg > 0 && (((unit(hx - PX, hy - PY) * 65536) / rs) | 0) >= 2458;

  if (Lg && wL) {
    // speed lines: four broken streaks two LED wide, no ink
    ago(STREAK_US);
    const ls = unit(hx - PX, hy - PY) * 16, ux = UX, uy = UY;
    const span = ((((ls - ((rs * 154) >> 8)) * wL) >> 8) * Lg) >> 8;
    for (let j = 0; j < 4; j++) {
      const L = (span * LF[j]) >> 8, back = (rs * 90) >> 8, lat = (rs * LAT[j]) >> 8;
      if (L < 768) continue;
      const sx = bx - ((ux * back) >> 14) - ((uy * lat) >> 14), sy = by - ((uy * back) >> 14) + ((ux * lat) >> 14);
      for (let d = 0; d < 4; d += 2) {
        const f0 = (L * DASH[j * 4 + d]) >> 8, f1 = (L * DASH[j * 4 + d + 1]) >> 8;
        if (f1 - f0 < 512) continue;
        addCaps(st, sx - ((ux * f0) >> 14), sy - ((uy * f0) >> 14), sx - ((ux * f1) >> 14), sy - ((uy * f1) >> 14), 270, 270, 65);
        raster(st, 0, STREAK);
        st.ne = 0;
      }
    }
  }

  ago(MULT_US);
  if (Lg && wM && unit(hx - PX, hy - PY) * 16 >= (3 * rs) >> 1) {
    // multiples: shrinking copies back along the path, each at least 0.8 of a radius from the one before
    const span = (((MULT_US * wM) >> 8) * Lg) >> 8, sep = (rs * 205) >> 12;
    const ks = [], kx = [], ky = [];
    let lx = hx, ly = hy;
    for (let k = 1; k <= 4; k++) {
      ago((span * k) >> 2);
      if (dist2(PX, PY, lx, ly) < sep * sep) continue;
      ks.push(k), kx.push((lx = PX)), ky.push((ly = PY));
    }
    for (let i = ks.length - 1; i >= 0; i--) {
      const sc = 4096 - 492 * ks[i];
      addBody(st, a, kx[i], ky[i], N.map((v) => ((v * 4096) / sc) | 0), (ext * sc) >> 12, 65);
      layer(st, fill, fill, fill, fill);
    }
  }

  // the body, the smear pulled out behind it, and the two blobs
  addBody(st, a, bx, by, N, ext, 81);
  const f = A.f;
  addCaps(st, f[0] >> 4, f[1] >> 4, f[0] >> 4, f[1] >> 4, R1[a], R1[a], 33);
  addCaps(st, f[4] >> 4, f[5] >> 4, f[4] >> 4, f[5] >> 4, R2[a], R2[a], 129);
  if (fast && wC) {
    const span = (((SMEAR_US * wC) >> 8) * Lg) >> 8;
    const r0 = ((((RA[a] < RB[a] ? RA[a] : RB[a]) * is) >> 12) * 243) >> 8, r3 = (r0 * 77) >> 8 < 410 ? 410 : (r0 * 77) >> 8;
    let px = bx, py = by, pr = r0;
    for (let j = 1; j <= 3; j++) {
      ago(((span * j) / 3) | 0);
      const r = r0 + ((((r3 - r0) * j) / 3) | 0);
      addCaps(st, px, py, PX, PY, pr, r, 65);
      px = PX, py = PY, pr = r;
    }
  }
  layer(st, fill, SHINE, TINT[a * 2], TINT[a * 2 + 1]);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st, fb = st.fb;
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i += 3) {
      const g = ((GX[x] * GY[y]) >> 10) * 3;
      fb[i] = BGP[g], fb[i + 1] = BGP[g + 1], fb[i + 2] = BGP[g + 2];
    }
  // dust behind everything: the cloud left hanging where an actor zipped off, the puff where it landed
  const wL = st.k3 > 0 ? st.k3 : 0;
  if (wL)
    for (let a = 0; a < NA; a++) {
      const A = st.A[a], rs = RS[a];
      if (A.zh) puffs(st, a, (st.clock - A.zt) | 0, ZIP_US, A.zx, A.zy, A.zdx, A.zdy, -((rs * 77) >> 8), 192, wL);
      if (A.has) puffs(st, a, (st.clock - A.lt) | 0, DUST_US, A.lpx, A.lpy, A.lx, A.ly, (rs * 192) >> 8, 115, wL);
    }
  for (let a = 0; a < NA; a++) drawActor(st, a);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 3) display.setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
}
