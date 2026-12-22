// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Smear Frames
// Author:  patternflow-lab
// Lineage: The principles of animation: timing and spacing, slow in and slow out, squash and stretch, anticipation, arcs, follow-through and overlapping action (Frank Thomas and Ollie Johnston, The Illusion of Life, 1981); the smear frame, multiples and speed lines of the Warner and UPA shorts of the 1940s and 50s (from memory); the drawing original, pattern round 336
// Twin:    incoming/pattern-study/patterns/smear-frames.js (the JavaScript is the source of truth)
//
// The device's copy of Smear Frames, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs;
// setup() builds the sine (1024 steps, a Taylor polynomial in 64-bit integers),
// the decay (257 steps of exp(-i/32) by repeated multiplication) and the
// ground's two ramps. The play is four actors in steps of 4 ms, four steps a
// frame: a step evaluates the eased arc three or four times an actor and moves
// two blobs on their springs, one integer square root each. The first update
// runs 1000 steps, four seconds of play, once. A frame copies the ground into
// the 24 KB frame, then stamps each actor as a mask over its own box only (an
// actor of 20 LED and its stretch is a box of about 30 by 30): the shape test
// is a sum of squares in the actor's rotated, stretched coordinates (fourth
// powers for the box), stepped by additions along a row; the mask grows by
// three passes of neighbours and is painted once. A stretched actor costs one
// integer square root for its stretch and two for its direction. The mask
// (68 by 132, 9 KB) and the frame sit in PFMem; the statics are about 5 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SmearFrames {
const char* NAME = "Smear Frames";
const char* const KNOB_LABELS[4] = {"Spacing", "Squash", "Smear", "Follow"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128, MW = W + 4;  // the mask keeps a clear border of two LED
constexpr int NA = 4;
constexpr int32_t STEP = 4000;  // us a step
constexpr int32_t VWIN = 40000, SMEAR_US = 80000, MULT_US = 260000, STREAK_US = 300000, ZIP_US = 1600000, DUST_US = 600000;
constexpr int PREWARM = 1000;
constexpr int HOLD = 0, ANTIC = 1, MOVE = 2;

// knobs, opening where the Lab opens them
float spacing = 0.0f;
float squash = 2.0f;
float smear = 0.0f;
float follow = 0.06f;

int16_t SIN[1024];  // Q14, 1024 a turn
int16_t DEC[257];   // exp(-i/32), Q12
int16_t GX[W];
int16_t GY[H];
uint8_t BGP[65 * 3];

// the actors: ball, soft box, bean, drop. Lengths Q8 LED, body coordinates Q10.
const int32_t RA[NA] = {2560, 2368, 2816, 2240}, RB[NA] = {2560, 2368, 1792, 2240};
const int32_t NU[NA] = {2560, 2368, 1792, 2240};
const int32_t REACH[NA] = {2688, 2944, 3072, 3488};
const int32_t RS[NA] = {2560, 2368, 2304, 2240};
const uint8_t FILL[NA][3] = {{244, 72, 54}, {255, 192, 30}, {64, 164, 252}, {64, 222, 156}};
const int32_t SHX[NA] = {-360, -420, -700, -380}, SHY[NA] = {-400, -440, -560, -120}, SHR[NA] = {215, 225, 250, 220};
const int32_t FDX[NA] = {8192, 4240, -9830, 4240}, FDY[NA] = {-14189, -15826, -13107, 15826};
int32_t R1[NA], R2[NA], F1D[NA], F2D[NA];
const int32_t LAT[4] = {-184, -66, 56, 172}, LF[4] = {180, 256, 220, 150};
const int32_t DASH[16] = {0, 140, 172, 256, 0, 90, 120, 256, 0, 190, 214, 256, 0, 110, 150, 256};
const int32_t DR[3] = {204, 256, 204};
const uint8_t INK[3] = {6, 6, 26}, SHINE[3] = {255, 250, 236}, STREAK[3] = {226, 214, 252}, DUST[3] = {196, 182, 226};
uint8_t TINT[NA * 2][3];

struct Actor {
  int32_t ph;
  uint32_t t0;
  int32_t dur;
  uint32_t mt;
  int32_t md, p0x, p0y, qx, qy, p1x, p1y, d0x, d0y, d1x, d1y;
  int32_t has, zh;
  uint32_t zt;
  int32_t zx, zy, zdx, zdy, tx, ty;
  uint32_t lt;
  int32_t lx, ly, lpx, lpy, imp, peak;
  int32_t f[8];
};
struct State {
  bool init;
  uint32_t clock;
  int32_t acc, k2, k3, L, K, C, lag, tau, ne;
};
Actor ACT[NA];
State st;
int32_t EL[8 * 16];
uint8_t* fb = nullptr;  // the frame, 64 x 128 x 3, from PFMem
uint8_t* M = nullptr;   // the mask, 68 x 132, from PFMem
int32_t UX = 16384, UY = 0, PX = 0, PY = 0, BX = 0, BY = 0, EA = 0, TA = 0, TB = 0;

inline uint32_t rnd32() { return esp_random(); }

int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 28;
  while (b > n) b >>= 2;
  for (; b != 0; b >>= 2) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
  }
  return r;
}
// a smoothstep, Q12; the spacing folds in L>>8 of them and blends towards the next
inline int32_t ss(int32_t x) { return (((x * x) >> 12) * (12288 - 2 * x)) >> 12; }
int32_t ease(int32_t t, int32_t L) {
  int32_t a = t;
  for (int32_t j = 0; j < (L >> 8); j++) a = ss(a);
  return (L & 255) ? a + (((ss(a) - a) * (L & 255)) >> 8) : a;
}
// the unit vector of (dx, dy) Q8 into UX, UY, Q14; returns the length in 1/16 LED
int32_t unit(int32_t dx, int32_t dy) {
  const int32_t x4 = dx >> 4, y4 = dy >> 4, l = isqrt(x4 * x4 + y4 * y4);
  UX = l ? (x4 * 16384) / l : 16384;
  UY = l ? (y4 * 16384) / l : 0;
  return l;
}
inline int32_t dist2(int32_t ax, int32_t ay, int32_t bx, int32_t by) {
  return ((ax - bx) >> 4) * ((ax - bx) >> 4) + ((ay - by) >> 4) * ((ay - by) >> 4);
}

void newState() {
  for (int a = 0; a < NA; a++) {
    Actor& A = ACT[a];
    A.ph = HOLD;
    A.t0 = 0;
    A.dur = 0;
    A.mt = 0;
    A.md = 1;
    A.p0x = A.p0y = A.qx = A.qy = A.p1x = A.p1y = 0;
    A.d0x = 16384;
    A.d0y = 0;
    A.d1x = 16384;
    A.d1y = 0;
    A.has = A.zh = 0;
    A.zt = 0;
    A.zx = A.zy = A.zdx = A.zdy = A.tx = A.ty = 0;
    A.lt = 0;
    A.lx = 16384;
    A.ly = 0;
    A.lpx = A.lpy = A.imp = A.peak = 0;
    for (int i = 0; i < 8; i++) A.f[i] = 0;
  }
  st.init = false;
  st.clock = 0;
  st.acc = 0;
  st.k2 = 512;
  st.k3 = 0;
  st.L = 256;
  st.K = st.C = st.lag = st.tau = 0;
  st.ne = 0;
  for (int i = 0; i < 8 * 16; i++) EL[i] = 0;
}

// the path of the last move at a time (P0 before, P1 after) into PX, PY; returns the eased progress, Q12
int32_t pathAt(const Actor& A, uint32_t time) {
  const int32_t el = (int32_t)(time - A.mt);
  if (el <= 0 || el >= A.md) {
    PX = el <= 0 ? A.p0x : A.p1x;
    PY = el <= 0 ? A.p0y : A.p1y;
    return el <= 0 ? 0 : 4096;
  }
  int32_t t = ((el >> 4) << 12) / (A.md >> 4);
  t = t > 4096 ? 4096 : t;
  const int32_t s = ease(t, st.L);
  const int32_t w0 = ((4096 - s) * (4096 - s)) >> 12, w2 = (s * s) >> 12, w1 = 4096 - w0 - w2;
  PX = (w0 * A.p0x + w1 * A.qx + w2 * A.p1x) >> 12;
  PY = (w0 * A.p0y + w1 * A.qy + w2 * A.p1y) >> 12;
  return s;
}
// path covered over the last win us, in radii, Q12
int32_t speedOf(const Actor& A, int a, int32_t win) {
  pathAt(A, st.clock);
  const int32_t hx = PX, hy = PY;
  pathAt(A, st.clock - (uint32_t)win);
  return (unit(hx - PX, hy - PY) * 65536) / RS[a];
}
// the body's centre now into BX, BY: the path, the wind-up lean, the settle's overshoot
void bodyAt(const Actor& A, int a) {
  const uint32_t clock = st.clock;
  const int32_t s = pathAt(A, clock);
  EA = 0;
  if (A.ph == ANTIC) {
    const int32_t t = ((((int32_t)(clock - A.t0)) >> 4) << 12) / (A.dur >> 4);
    EA = (t * t) >> 12;
  } else if (A.ph == MOVE)
    EA = s < 1024 ? 4096 - 4 * s : 0;
  const int32_t lean = (((RS[a] * 56) >> 8) * EA) >> 12;
  BX = PX - ((A.d0x * lean) >> 14);
  BY = PY - ((A.d0y * lean) >> 14);
  const int32_t tau = (int32_t)(clock - A.lt);
  if (A.has && tau < st.tau * 8) {
    const int32_t di = (tau * 32) / st.tau;
    {
      const int32_t amp = (((((A.imp * st.k2) >> 8) * RS[a]) >> 12) * 77) >> 8;
      const int32_t o = (((amp * DEC[di]) >> 12) * SIN[(((tau >> 4) * 4510) >> 16) & 1023]) >> 14;
      BX += (A.lx * o) >> 14;
      BY += (A.ly * o) >> 14;
    }
  }
}

void pickKey(int a, bool first) {
  Actor& A = ACT[a];
  const uint32_t clock = st.clock;
  const int32_t m = REACH[a] + 768, sx = W * 256 - 2 * m, sy = H * 256 - 2 * m;
  int32_t best = -1, kx = 0, ky = 0;
  for (int c = 0; c < 16; c++) {
    const int32_t rx = (int32_t)(rnd32() >> 16);
    const int32_t x = m + ((rx * sx) >> 16);
    const int32_t ry = (int32_t)(rnd32() >> 16);
    const int32_t y = m + ((ry * sy) >> 16);
    const int32_t dm = dist2(x, y, A.p1x, A.p1y);
    if (!first && (dm < 147456 || dm > 2166784)) continue;
    int32_t dmin = 295936;
    for (int j = 0; j < (first ? a : NA); j++) {
      const int32_t d = dist2(x, y, ACT[j].p1x, ACT[j].p1y);
      if (j != a && d < dmin) dmin = d;
    }
    if (dmin > best) {
      best = dmin;
      kx = x;
      ky = y;
    }
  }
  const int32_t sign = (int32_t)(rnd32() >> 31);
  const int32_t bulge = 655 + ((((int32_t)(rnd32() >> 16)) * 1065) >> 16);
  const int32_t hold = (int32_t)(rnd32() >> 16);
  A.t0 = clock;
  if (first) {
    A.p0x = A.p1x = kx;
    A.p0y = A.p1y = ky;
    A.mt = clock;
    A.tx = FDX[a];
    A.ty = FDY[a];
    A.dur = 60000 + a * 220000 + ((hold * 3125) >> 16) * 64;
    return;
  }
  if (best < 0) {
    A.dur = 200000;
    return;
  }
  A.p0x = A.p1x;
  A.p0y = A.p1y;
  A.p1x = kx;
  A.p1y = ky;
  const int32_t dx = kx - A.p0x, dy = ky - A.p0y, mx = (A.p0x + kx) >> 1, my = (A.p0y + ky) >> 1;
  int32_t k = sign ? bulge : -bulge;
  for (int tries = 0; tries < 3; tries++) {
    A.qx = mx + ((-dy * k) >> 12);
    A.qy = my + ((dx * k) >> 12);
    const int32_t ax = (mx + A.qx) >> 1, ay = (my + A.qy) >> 1;
    if (ax >= 768 && ax <= W * 256 - 768 && ay >= 768 && ay <= H * 256 - 768) break;
    k = tries == 0 ? -k : k >> 2;
  }
  A.md = 240000 + ((unit(dx, dy) * 3500) >> 4);
  unit(A.qx - A.p0x, A.qy - A.p0y);
  A.d0x = UX;
  A.d0y = UY;
  unit(kx - A.qx, ky - A.qy);
  A.d1x = UX;
  A.d1y = UY;
  A.tx = -A.d0x;
  A.ty = -A.d0y;
  A.ph = ANTIC;
  A.dur = 120000 + ((st.k2 * 70000) >> 8);
  A.mt = clock + (uint32_t)A.dur;
}

void land(Actor& A) {
  A.has = 1;
  A.lt = st.clock;
  A.lx = A.d1x;
  A.ly = A.d1y;
  A.tx = -A.d1x;
  A.ty = -A.d1y;
  A.lpx = A.p1x;
  A.lpy = A.p1y;
  A.imp = 492 + ((655 * (A.peak > 8192 ? 8192 : A.peak)) >> 12);
}

// a blob on its spring towards (tx, ty), Q12, kept within lagMax of it
void spring(int32_t* f, int n, int32_t tx, int32_t ty, int32_t lagMax) {
  int32_t px = f[n], py = f[n + 1], vx = f[n + 2], vy = f[n + 3];
  vx += (st.K * (tx - px) - st.C * vx) >> 14;
  vy += (st.K * (ty - py) - st.C * vy) >> 14;
  vx = vx > 163840 ? 163840 : vx < -163840 ? -163840 : vx;
  vy = vy > 163840 ? 163840 : vy < -163840 ? -163840 : vy;
  px += vx;
  py += vy;
  const int32_t dx = (px - tx) >> 8, dy = (py - ty) >> 8, l = isqrt(dx * dx + dy * dy), lm = lagMax >> 8;
  if (l > lm) {
    px = tx + ((((px - tx) >> 4) * lm) / l) * 16;
    py = ty + ((((py - ty) >> 4) * lm) / l) * 16;
  }
  f[n] = px;
  f[n + 1] = py;
  f[n + 2] = vx;
  f[n + 3] = vy;
}
// where the blobs rest, from the body's centre and from the first blob
inline int32_t rest1(int a, int32_t b, int32_t d) { return b * 16 + ((d * F1D[a]) >> 10); }
inline int32_t rest2(int a, int32_t b, int32_t d) { return b + ((d * F2D[a]) >> 10); }

void step() {
  const uint32_t clock = (st.clock = st.clock + (uint32_t)STEP);
  for (int a = 0; a < NA; a++) {
    Actor& A = ACT[a];
    const int32_t el = (int32_t)(clock - A.t0);
    if (A.ph == HOLD && el >= A.dur)
      pickKey(a, false);
    else if (A.ph == ANTIC && el >= A.dur) {
      A.ph = MOVE;
      A.t0 = A.mt = clock;
      A.peak = 0;
      A.zh = 1;  // the zip-off: where the dust cloud hangs
      A.zt = clock;
      A.zx = A.p0x;
      A.zy = A.p0y;
      A.zdx = A.d0x;
      A.zdy = A.d0y;
    }
    if (A.ph == MOVE) {
      const int32_t rho = speedOf(A, a, VWIN);
      if (rho > A.peak) A.peak = rho;
      // it lands at 98 percent of the path, and holds (longer while the settle rings) from there
      if (pathAt(A, clock) >= 4014 || (int32_t)(clock - A.t0) >= A.md) {
        land(A);
        A.ph = HOLD;
        A.t0 = clock;
        A.dur = 300000 + ((int32_t)(rnd32() >> 16)) * 14 + 2 * st.tau;
      }
    }
    bodyAt(A, a);
    int32_t* f = A.f;
    spring(f, 0, rest1(a, BX, A.tx), rest1(a, BY, A.ty), st.lag * RS[a]);
    spring(f, 4, rest2(a, f[0], A.tx), rest2(a, f[1], A.ty), (st.lag * R1[a]) >> 1);
  }
}

void setup() {
  for (int i = 0; i <= 256; i++) {
    const int64_t ONE = 16777216, X = ((int64_t)i * 52707179) >> 9, x2 = (X * X) >> 24;
    int64_t t = ONE;
    static const int64_t KS[4] = {72, 42, 20, 6};
    for (int q = 0; q < 4; q++) t = ONE - ((x2 * t) >> 24) / KS[q];
    const int32_t s = (int32_t)((((X * t) >> 24) + 512) >> 10);
    SIN[i] = (int16_t)s;
    SIN[512 - i] = (int16_t)s;
    SIN[(512 + i) & 1023] = (int16_t)-s;
    SIN[(1024 - i) & 1023] = (int16_t)-s;
  }
  {
    int64_t v = 1048576;
    for (int i = 0; i <= 256; i++) {
      DEC[i] = (int16_t)(v >> 8);
      v = (v * 1016315) >> 20;
    }
  }
  for (int x = 0; x < W; x++) GX[x] = (int16_t)(256 - (((2 * x - 63) * (2 * x - 63) * 256) / 4624));
  for (int y = 0; y < H; y++) GY[y] = (int16_t)(256 - (((2 * y - 127) * (2 * y - 127) * 256) / 18496));
  for (int g = 0; g <= 64; g++) {
    static const int B[3] = {32, 22, 52}, L[3] = {22, 15, 32};
    for (int c = 0; c < 3; c++) BGP[g * 3 + c] = (uint8_t)(B[c] + ((L[c] * g) >> 6));
  }
  for (int a = 0; a < NA; a++) {
    R1[a] = (RS[a] * 82) >> 8;
    R2[a] = (RS[a] * 56) >> 8;
    F1D[a] = (RS[a] * 141) >> 8;
    F2D[a] = (RS[a] * 51) >> 8;
    static const int WT[2] = {40, 84};
    for (int w = 0; w < 2; w++)
      for (int c = 0; c < 3; c++) TINT[a * 2 + w][c] = (uint8_t)(FILL[a][c] + (((255 - FILL[a][c]) * WT[w]) >> 8));
  }
  fb = (uint8_t*)PFMem::alloc(W * H * 3);
  M = (uint8_t*)PFMem::alloc(MW * (H + 4));
  newState();
}

inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

void setKnobs() {
  const int32_t k1 = clampi(PFMath::ifloor(spacing * 256.0f), -256, 256), k4 = clampi(PFMath::ifloor(follow * 256.0f), 0, 256);
  st.k2 = clampi(PFMath::ifloor(squash * 256.0f), 0, 768);
  st.k3 = clampi(PFMath::ifloor(smear * 256.0f), -256, 256);
  st.L = k1 < 0 ? k1 + 256 : 256 + k1 * 5;
  const int32_t wh = 2883 - ((2265 * k4) >> 8);  // omega times the step, Q14: 7 Hz to 1.5 Hz
  st.K = (wh * wh) >> 14;
  st.C = (2 * (236 - ((200 * k4) >> 8)) * wh) >> 8;  // damping 0.92 to 0.14
  st.lag = 16 + ((35 * k4) >> 8);                     // most lag, radii Q4
  st.tau = 60000 + ((440000 * k4) >> 8);              // the settle's decay, us
  if (!st.init) {
    st.init = true;
    for (int a = 0; a < NA; a++) pickKey(a, true);
    for (int a = 0; a < NA; a++) {
      int32_t* f = ACT[a].f;
      bodyAt(ACT[a], a);
      f[0] = rest1(a, BX, ACT[a].tx);
      f[1] = rest1(a, BY, ACT[a].ty);
      f[4] = rest2(a, f[0], ACT[a].tx);
      f[5] = rest2(a, f[1], ACT[a].ty);
    }
    // four seconds of play before the first frame, so the opening is already acting
    for (int n = 0; n < PREWARM; n++) step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &spacing, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &squash, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &smear, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &follow, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!fb || !M) return;
  setKnobs();
  const int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  st.acc += us > 100000 ? 100000 : us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step();
  }
}

// ---- drawing: elements [0] kind (0 body, 1 capsule), [1..4] box, [5..] the kind's own, [13] mask bits
void addBody(int a, int32_t cx, int32_t cy, const int32_t* n, int32_t ext, int32_t bits) {
  const int o = st.ne++ * 16;
  EL[o] = 0;
  EL[o + 1] = (cx - ext) >> 8;
  EL[o + 2] = (cy - ext) >> 8;
  EL[o + 3] = (cx + ext) >> 8;
  EL[o + 4] = (cy + ext) >> 8;
  EL[o + 5] = a;
  EL[o + 6] = cx;
  EL[o + 7] = cy;
  for (int i = 0; i < 4; i++) EL[o + 8 + i] = n[i];
  EL[o + 13] = bits;
}
void addCaps(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t ra, int32_t rb, int32_t bits) {
  const int o = st.ne++ * 16;
  const int32_t len = unit(bx - ax, by - ay) * 16, rm = ra > rb ? ra : rb;
  EL[o] = 1;
  EL[o + 1] = ((ax < bx ? ax : bx) - rm) >> 8;
  EL[o + 2] = ((ay < by ? ay : by) - rm) >> 8;
  EL[o + 3] = ((ax > bx ? ax : bx) + rm) >> 8;
  EL[o + 4] = ((ay > by ? ay : by) + rm) >> 8;
  EL[o + 5] = ax;
  EL[o + 6] = ay;
  EL[o + 7] = UX;
  EL[o + 8] = UY;
  EL[o + 9] = len < 256 ? 0 : len;
  EL[o + 10] = len < 256 ? rm : ra;
  EL[o + 11] = len < 256 ? 0 : ((rb - ra) * 65536) / len;
  EL[o + 12] = rm;
  EL[o + 13] = bits;
}

// one element into the mask, or with a colour straight into the frame
void raster(int o, const uint8_t* col) {
  const int32_t bits = EL[o + 13];
  const int32_t x0 = EL[o + 1] < 0 ? 0 : EL[o + 1], y0 = EL[o + 2] < 0 ? 0 : EL[o + 2];
  const int32_t x1 = EL[o + 3] > W - 1 ? W - 1 : EL[o + 3], y1 = EL[o + 4] > H - 1 ? H - 1 : EL[o + 4];
  if (EL[o] == 0) {
    const int32_t a = EL[o + 5], n00 = EL[o + 8], n01 = EL[o + 9], n10 = EL[o + 10], n11 = EL[o + 11];
    const int32_t sx = SHX[a], sy = SHY[a], sr2 = SHR[a] * SHR[a];
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t Y = y * 256 + 128 - EL[o + 7], X = x0 * 256 + 128 - EL[o + 6];
      int32_t U = n00 * X + n01 * Y, V = n10 * X + n11 * Y, mi = (y + 2) * MW + x0 + 2;
      for (int32_t x = x0; x <= x1; x++, U += n00 * 256, V += n10 * 256, mi++) {
        const int32_t u = U >> 14, v = V >> 14;
        if (u <= -4096 || u >= 4096 || v <= -4096 || v >= 4096) continue;
        bool inside;
        if (a == 0)
          inside = u * u + v * v <= 1048576;
        else if (a == 1) {
          if (u <= -1024 || u >= 1024 || v <= -1024 || v >= 1024) continue;
          const int32_t u2 = (u * u) >> 10, v2 = (v * v) >> 10;
          inside = u2 * u2 + v2 * v2 <= 1048576;
        } else if (a == 2) {
          const int32_t vb = v - ((((u * u) >> 10) * 190) >> 10);
          int32_t du = (u < 0 ? -u : u) - 585;
          du = du < 0 ? 0 : du;
          inside = du * du + vb * vb <= 1048576;
        } else if (v >= 0)
          inside = u * u + v * v <= 1048576;
        else {
          const int32_t uu = (u * (1024 + ((-v * 640) >> 10))) >> 10, vv = (v * 683) >> 10;
          inside = uu * uu + vv * vv <= 1048576;
        }
        if (!inside) continue;
        const int32_t du = u - sx, dv = ((v - sy) * 3) >> 1;
        M[mi] |= (uint8_t)(((bits & 16) && du * du + dv * dv <= sr2) ? bits : bits & ~16);
      }
    }
    return;
  }
  const int32_t ax = EL[o + 5], ay = EL[o + 6], ux = EL[o + 7], uy = EL[o + 8], len = EL[o + 9], ra = EL[o + 10], slope = EL[o + 11], rm = EL[o + 12];
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t Y = y * 256 + 128 - ay, X = x0 * 256 + 128 - ax;
    int32_t AL = X * ux + Y * uy, AC = Y * ux - X * uy, mi = (y + 2) * MW + x0 + 2, fi = (y * W + x0) * 3;
    for (int32_t x = x0; x <= x1; x++, AL += ux * 256, AC -= uy * 256, mi++, fi += 3) {
      const int32_t ac = AC >> 14, al = AL >> 14;
      if (ac > rm || ac < -rm) continue;
      const int32_t t = al < 0 ? 0 : al > len ? len : al, da = al - t, r = ra + ((t * slope) >> 16);
      if (da > rm || da < -rm || da * da + ac * ac > r * r) continue;
      if (col) {
        fb[fi] = col[0];
        fb[fi + 1] = col[1];
        fb[fi + 2] = col[2];
      } else
        M[mi] |= (uint8_t)bits;
    }
  }
}

// one layer: the union of its elements (bit 1; 64 the shape, 32 and 128 the blobs, 16 the shine) filled, inked two LED round
void layer(const uint8_t* col, const uint8_t* shine, const uint8_t* t1, const uint8_t* t2) {
  const int n = st.ne;
  st.ne = 0;
  int32_t x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (int o = 0; o < n * 16; o += 16) {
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
  for (int32_t y = y0 - 1; y <= y1 + 1; y++) memset(M + (y + 2) * MW + x0 + 1, 0, x1 - x0 + 3);
  for (int o = 0; o < n * 16; o += 16) raster(o, nullptr);
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t i = (y + 2) * MW + x0 + 2, e = i + x1 - x0; i <= e; i++) M[i] |= (uint8_t)(((M[i - 1] | M[i] | M[i + 1]) & 1) << 1);
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t i = (y + 2) * MW + x0 + 2, e = i + x1 - x0; i <= e; i++) M[i] |= (uint8_t)(((M[i - MW] | M[i] | M[i + MW]) & 2) << 1);
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t i = (y + 2) * MW + x0 + 2, e = i + x1 - x0; i <= e; i++)
      M[i] |= (uint8_t)(((M[i - 1] | M[i + 1] | M[i - MW] | M[i + MW] | M[i]) & 4) << 1);
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0, i = (y + 2) * MW + x0 + 2, f = (y * W + x0) * 3; x <= x1; x++, i++, f += 3) {
      const uint8_t m = M[i];
      const uint8_t* c = (m & 64) ? ((m & 16) ? shine : col) : (m & 32) ? t1 : (m & 128) ? t2 : (m & 8) ? INK : nullptr;
      if (!c) continue;
      fb[f] = c[0];
      fb[f + 1] = c[1];
      fb[f + 2] = c[2];
    }
}

// the stretch tensor: a log stretch e along (dx, dy) as a traceless symmetric matrix
void addT(int32_t e, int32_t dx, int32_t dy) {
  TA += (e * (((dx * dx) >> 14) - ((dy * dy) >> 14))) >> 14;
  TB += (e * ((2 * dx * dy) >> 14)) >> 14;
}

// a dust cloud of three puffs under one outline: pops up, drifts apart and shrinks away over life us,
// round (px, py), fwd along (dx, dy); size is the big puff's radius in RS/256
void puffs(int a, int32_t tau, int32_t life, int32_t px, int32_t py, int32_t dx, int32_t dy, int32_t fwd0, int32_t size, int32_t wL) {
  if (tau < 0 || tau >= life) return;
  const int32_t rs = RS[a], tn = (tau * 256) / life;
  const int32_t bump = tn < 20 ? (tn * 256) / 20 : 256 - (((tn - 20) * (tn - 20) * 256) / 55696);
  for (int32_t j = 0; j < 3; j++) {
    const int32_t r = (((((((rs * size) >> 8) * DR[j]) >> 8) * bump) >> 8) * wL) >> 8;
    if (r < 512) continue;
    const int32_t side = ((rs * (180 + ((100 * tn) >> 8))) >> 8) * (j - 1);
    const int32_t fwd = fwd0 - (j == 1 ? (rs * 80) >> 8 : 0) - ((((rs * 100) >> 8) * tn) >> 8) * (fwd0 < 0 ? 1 : -1);
    const int32_t cx = px + ((dx * fwd) >> 14) - ((dy * side) >> 14), cy = py + ((dy * fwd) >> 14) + ((dx * side) >> 14);
    addCaps(cx, cy, cx, cy, r, r, 65);
  }
  layer(DUST, DUST, DUST, DUST);
}

void drawActor(int a) {
  Actor& A = ACT[a];
  const uint32_t clock = st.clock;
  const int32_t rs = RS[a];
  const uint8_t* fill = FILL[a];
  const int32_t wM = st.k3 < 0 ? -st.k3 : 0, wL = st.k3 > 0 ? st.k3 : 0, wC = 256 - wM - wL, Lg = st.L < 256 ? st.L : 256;
  const int32_t k2 = (st.k2 * (256 - ((166 * wL) >> 8))) >> 8;  // the speed-line style keeps the drawing crisp

  bodyAt(A, a);
  const int32_t bx = BX, by = BY;
  TA = TB = 0;
  if (EA) addT(-((((k2 * 819) >> 8) * EA) >> 12), A.d0x, A.d0y);
  pathAt(A, clock);
  const int32_t hx = PX, hy = PY;
  pathAt(A, clock - (uint32_t)VWIN);
  const int32_t lv = unit(hx - PX, hy - PY);
  if (lv > 4) {
    const int32_t rho = (lv * 65536) / rs;
    addT((((k2 * 1229) >> 8) * (rho > 6554 ? 6554 : rho)) >> 12, UX, UY);
  }
  const int32_t tau = (int32_t)(clock - A.lt);
  if (A.has && tau < st.tau * 8) {
    const int32_t di = (tau * 32) / st.tau;
    addT(-((((((A.imp * k2) >> 8) * DEC[di]) >> 12) * SIN[((((tau >> 4) * 4510) >> 16) + 256) & 1023]) >> 14), A.lx, A.ly);
  }
  // the stretch: s along (dc, ds), 1/s across, area kept
  int32_t s = 4096, is = 4096, dc = 16384, ds = 0;
  const int32_t eu = isqrt(TA * TA + TB * TB);
  if (eu >= 16) {
    const int32_t c2 = (TA * 16384) / eu;
    dc = isqrt((16384 + c2) << 13);
    ds = isqrt((16384 - c2) << 13);
    if (TB < 0) ds = -ds;
    s = 4096 + (eu > 6144 ? 6144 : eu);
    is = 16777216 / s;
  }
  const int32_t dc2 = (dc * dc) >> 14, ds2 = (ds * ds) >> 14, dcs = (dc * ds) >> 14;
  const int32_t m00 = (dc2 * is + ds2 * s) >> 14, m01 = (dcs * (is - s)) >> 14, m11 = (ds2 * is + dc2 * s) >> 14;
  const int32_t N[4] = {(m00 * 4096) / NU[a], (m01 * 4096) / NU[a], (m01 * 4096) / NU[a], (m11 * 4096) / NU[a]};
  const int32_t ext = ((REACH[a] * s) >> 12) + 256;

  // too fast to in-between?
  pathAt(A, clock - (uint32_t)SMEAR_US);
  const bool fast = Lg > 0 && ((unit(hx - PX, hy - PY) * 65536) / rs) >= 2458;

  if (Lg && wL) {
    // speed lines: four broken streaks two LED wide, no ink
    pathAt(A, clock - (uint32_t)STREAK_US);
    const int32_t ls = unit(hx - PX, hy - PY) * 16, ux = UX, uy = UY;
    const int32_t span = ((((ls - ((rs * 154) >> 8)) * wL) >> 8) * Lg) >> 8;
    for (int j = 0; j < 4; j++) {
      const int32_t L = (span * LF[j]) >> 8, back = (rs * 90) >> 8, lat = (rs * LAT[j]) >> 8;
      if (L < 768) continue;
      const int32_t sx = bx - ((ux * back) >> 14) - ((uy * lat) >> 14), sy = by - ((uy * back) >> 14) + ((ux * lat) >> 14);
      for (int d = 0; d < 4; d += 2) {
        const int32_t f0 = (L * DASH[j * 4 + d]) >> 8, f1 = (L * DASH[j * 4 + d + 1]) >> 8;
        if (f1 - f0 < 512) continue;
        addCaps(sx - ((ux * f0) >> 14), sy - ((uy * f0) >> 14), sx - ((ux * f1) >> 14), sy - ((uy * f1) >> 14), 270, 270, 65);
        raster(0, STREAK);
        st.ne = 0;
      }
    }
  }

  pathAt(A, clock - (uint32_t)MULT_US);
  if (Lg && wM && unit(hx - PX, hy - PY) * 16 >= (3 * rs) >> 1) {
    // multiples: shrinking copies back along the path, each at least 0.8 of a radius from the one before
    const int32_t span = (((MULT_US * wM) >> 8) * Lg) >> 8, sep = (rs * 205) >> 12;
    int32_t ks[4], kx[4], ky[4];
    int nk = 0;
    int32_t lx = hx, ly = hy;
    for (int32_t k = 1; k <= 4; k++) {
      pathAt(A, clock - (uint32_t)((span * k) >> 2));
      if (dist2(PX, PY, lx, ly) < sep * sep) continue;
      ks[nk] = k;
      kx[nk] = (lx = PX);
      ky[nk] = (ly = PY);
      nk++;
    }
    for (int i = nk - 1; i >= 0; i--) {
      const int32_t sc = 4096 - 492 * ks[i];
      const int32_t NS[4] = {(N[0] * 4096) / sc, (N[1] * 4096) / sc, (N[2] * 4096) / sc, (N[3] * 4096) / sc};
      addBody(a, kx[i], ky[i], NS, (ext * sc) >> 12, 65);
      layer(fill, fill, fill, fill);
    }
  }

  // the body, the smear pulled out behind it, and the two blobs
  addBody(a, bx, by, N, ext, 81);
  const int32_t* f = A.f;
  addCaps(f[0] >> 4, f[1] >> 4, f[0] >> 4, f[1] >> 4, R1[a], R1[a], 33);
  addCaps(f[4] >> 4, f[5] >> 4, f[4] >> 4, f[5] >> 4, R2[a], R2[a], 129);
  if (fast && wC) {
    const int32_t span = (((SMEAR_US * wC) >> 8) * Lg) >> 8;
    const int32_t r0 = ((((RA[a] < RB[a] ? RA[a] : RB[a]) * is) >> 12) * 243) >> 8, r3 = ((r0 * 77) >> 8) < 410 ? 410 : (r0 * 77) >> 8;
    int32_t px = bx, py = by, pr = r0;
    for (int32_t j = 1; j <= 3; j++) {
      pathAt(A, clock - (uint32_t)((span * j) / 3));
      const int32_t r = r0 + (((r3 - r0) * j) / 3);
      addCaps(px, py, PX, PY, pr, r, 65);
      px = PX;
      py = PY;
      pr = r;
    }
  }
  layer(fill, SHINE, TINT[a * 2], TINT[a * 2 + 1]);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!fb || !M) {
    PFCanvas::present();
    return;
  }
  if (!st.init) setKnobs();
  for (int y = 0, i = 0; y < H; y++)
    for (int x = 0; x < W; x++, i += 3) {
      const int g = ((GX[x] * GY[y]) >> 10) * 3;
      fb[i] = BGP[g];
      fb[i + 1] = BGP[g + 1];
      fb[i + 2] = BGP[g + 2];
    }
  // dust behind everything: the cloud left hanging where an actor zipped off, the puff where it landed
  const int32_t wL = st.k3 > 0 ? st.k3 : 0;
  if (wL)
    for (int a = 0; a < NA; a++) {
      const Actor& A = ACT[a];
      const int32_t rs = RS[a];
      if (A.zh) puffs(a, (int32_t)(st.clock - A.zt), ZIP_US, A.zx, A.zy, A.zdx, A.zdy, -((rs * 77) >> 8), 192, wL);
      if (A.has) puffs(a, (int32_t)(st.clock - A.lt), DUST_US, A.lpx, A.lpy, A.lx, A.ly, (rs * 192) >> 8, 115, wL);
    }
  for (int a = 0; a < NA; a++) drawActor(a);
  for (int y = 0, i = 0; y < H; y++)
    for (int x = 0; x < W; x++, i += 3) PFCanvas::setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
  PFCanvas::present();
}

}  // namespace SmearFrames
