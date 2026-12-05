// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Newton's Cradle
// Author:  patternflow-lab
// Lineage: Newton's cradle, the desk toy (Simon Prebble's frame, 1967, year from memory) and the Hertz contact law (1881, from memory); the integer chain model and the drawing original, pattern round 349
// Twin:    incoming/pattern-study/patterns/newtons-cradle.js (the JavaScript is the source of truth)
//
// The device's copy of Newton's Cradle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers, 2048 steps a second (34 a frame at 60 fps) over
// at most 7 balls: a contact is one integer square root, three multiplies and
// two velocity updates, a pendulum two multiplies. No libm call runs at all,
// nothing is allocated after setup(), and the statics come to about 20 KB. The
// picture is built in a 24 KB frame from PFMem and copied out. A LED of the
// wall is a table read and three blends, and a last pass of three multiplies
// carries the room's light over the whole frame; a ball is drawn by testing the
// LEDs of its bounding box (about 15 by 15 for three balls, 6 by 6 for seven),
// two table reads and three blends for each LED it covers, and the same again
// for its reflection. The balls are shaded from two 48 by 48 sprites, polished
// and matte, that setup() builds from integers and a 256 step colour ramp for
// steel and one for felt. When Contact moves, the two sprites and the ramps are
// mixed once (about 5000 operations), not per LED.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NewtonsCradle {
const char* NAME = "Newton's Cradle";
const char* const KNOB_LABELS[4] = {"Balls", "Lift", "Contact", "Heft"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int MODEL_HZ = 2048;
constexpr int STEP_UNIT = 1000000;
constexpr int MAXSUB = 140;
constexpr int OMEGA2 = 10312;
constexpr int INV_OMEGA = 57;
constexpr int DRAG = 60;
constexpr int LIFT_STEPS = 1434;
constexpr int HOLD_STEPS = 720;
constexpr int QUIET_STEPS = 720;
constexpr int SWING_CAP = 81920;
constexpr int HOR = 76;
// nine slow clocks that move the light, periods of 42 to 187 s
constexpr int CLK[9] = {101, -67, 52, -29, 37, 23, -43, 59, 31};
constexpr uint32_t CL0[9] = {0x7c0a3f91u, 0x14c2b6e5u, 0x3e7d19b3u, 0x5a6e03c1u, 0x69b84d27u, 0x74d1e0a9u, 0x72386cf5u, 0x64a9c13bu, 0x6c5d7e81u};
constexpr int YC = 58 * 256;
constexpr int YATT = 9 * 256;
constexpr int YP = HOR * 256;
constexpr int L8 = YC - YATT;
constexpr int PH_SWING = 0;
constexpr int PH_SETTLE = 1;
constexpr int PH_LIFT = 2;
constexpr int PH_HOLD = 3;
constexpr int SPN = 48;

static const int WROW[8] = {0, 0, 0, 36, 42, 46, 48, 50};

// stiffness from hard steel to soft felt, 16 K, 34 steps of Contact; the
// JavaScript's exp() rounded, written out so the two agree to the digit
static const int32_t KT[34] = {
  3200000, 2555616, 2040992, 1629998, 1301765, 1039629, 830279, 663086, 529560, 422923, 337759, 269744,
  215426, 172046, 137401, 109732, 87636, 69988, 55895, 44639, 35650, 28471, 22738, 18159,
  14503, 11582, 9250, 7387, 5900, 4712, 3763, 3005, 2400, 2400
};

static const uint8_t BAR[21] = {104, 92, 78, 206, 184, 150, 190, 168, 136, 154, 134, 108, 116, 100, 82, 78, 66, 54, 50, 42, 34};
static const uint8_t STEEL[28] = {0, 20, 16, 16, 40, 46, 40, 40, 90, 84, 86, 92, 140, 132, 134, 140, 190, 196, 188, 170, 230, 250, 226, 178, 255, 255, 248, 228};
static const uint8_t FELT[24] = {0, 24, 15, 10, 60, 62, 40, 28, 120, 104, 72, 48, 180, 142, 100, 66, 230, 180, 128, 86, 255, 206, 150, 104};
static const int ER[10] = {-1024, -600, -200, 60, 120, 150, 300, 520, 760, 1024};
static const int EE[10] = {132, 152, 138, 118, 104, 44, 34, 46, 80, 112};
static const int PLANK[4] = {248, 232, 255, 240};

// knobs, opening where the Lab opens them
float kBalls = 3.0f;
float kLift = 1.0f;
float kContact = 0.0f;
float kHeft = 0.06f;

uint8_t ROW[H * 3];
uint8_t GLX[128];
uint8_t GLY[H];
uint8_t GLW[72];
uint8_t PL[W];
uint8_t REFL[H];
uint8_t BC[SPN * SPN];
uint8_t SC[SPN * SPN];
uint8_t BM[SPN * SPN];
uint8_t SM[SPN * SPN];
uint8_t BX[SPN * SPN];
uint8_t SX[SPN * SPN];
uint8_t RS[768];
uint8_t RF[768];
uint8_t RAMP[768];
uint8_t* fb = nullptr;  // the frame being built, from PFMem
int32_t CX[8], CY[8];

// the model
int n = 0, hq = 0, ck = -1, mq = -1, liftUsed = 0, phase = PH_SWING, tick = 0, quiet = 0, swing = 0, acc = 0, settle = 0, rest = 0;
int Kq = 0, lam = 0;
int32_t u[8], v[8], mass[8], invm[8], rr[8], rad[8], cen[8], us0[8], ut[8], glow[8], dpk[8];
uint8_t pin[8];
uint32_t cl[9];

static inline int32_t mulS(int32_t a, int32_t b, int k) { return (int32_t)(((int64_t)a * (int64_t)b) >> k); }
static inline uint32_t rnd32() { return esp_random(); }

static inline int isqrt(int val) {
  int r = 0;
  for (int b = 2048; b > 0; b >>= 1) {
    const int t = r + b;
    if (t * t <= val) r = t;
  }
  return r;
}

static inline int bump(int d, int r) {
  const int q = 256 - ((d * d * 256) / (r * r));
  return q <= 0 ? 0 : (q * q) >> 8;
}

static inline int envAt(int ny) {
  if (ny <= ER[0]) return EE[0];
  for (int k = 1; k < 10; k++)
    if (ny <= ER[k]) return EE[k - 1] + (((EE[k] - EE[k - 1]) * (ny - ER[k - 1])) / (ER[k] - ER[k - 1]));
  return EE[9];
}

static void ramp(uint8_t* out, const uint8_t* s, int len) {
  for (int t = 0; t < 256; t++) {
    int k = 0;
    while (k + 8 < len && t > s[k + 4]) k += 4;
    const int t0 = s[k], t1 = s[k + 4];
    for (int c = 0; c < 3; c++) {
      const int c0 = s[k + 1 + c], cc = s[k + 5 + c];
      out[t * 3 + c] = (uint8_t)(c0 + (((cc - c0) * (t - t0)) / (t1 - t0)));
    }
  }
}

void setup() {
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  n = 0; hq = 0; ck = -1; mq = -1; liftUsed = 0; phase = PH_SWING; tick = 0; quiet = 0; swing = 0; acc = 0; settle = 0; rest = 0;
  Kq = 0; lam = 0;
  for (int i = 0; i < 9; i++) cl[i] = CL0[i];
  for (int i = 0; i < 8; i++) {
    u[i] = v[i] = mass[i] = invm[i] = rr[i] = rad[i] = cen[i] = us0[i] = ut[i] = glow[i] = dpk[i] = 0;
    pin[i] = 0;
  }
  for (int y = 0; y < H; y++) {
    int r, g, b;
    if (y < 2) {
      r = 24; g = 15; b = 11;
    } else if (y < 9) {
      r = BAR[(y - 2) * 3]; g = BAR[(y - 2) * 3 + 1]; b = BAR[(y - 2) * 3 + 2];
    } else if (y < HOR) {
      int t = y - 12;
      t = t < 0 ? 0 : t;
      const int tt = HOR - 12;
      r = 46 - ((14 * t) / tt); g = 27 - ((8 * t) / tt); b = 16 - ((4 * t) / tt);
      if (y < 18) {
        const int sh = 100 + (y - 9) * 19;
        r = (r * sh) >> 8; g = (g * sh) >> 8; b = (b * sh) >> 8;
      }
    } else if (y == HOR) {
      r = 96; g = 72; b = 52;
    } else if (y == HOR + 1) {
      r = 62; g = 46; b = 34;
    } else {
      const int t = y - HOR - 2;
      const int tt = H - 1 - HOR - 2;
      r = 40 - ((16 * t) / tt); g = 24 - ((10 * t) / tt); b = 15 - ((6 * t) / tt);
    }
    ROW[y * 3] = (uint8_t)r; ROW[y * 3 + 1] = (uint8_t)g; ROW[y * 3 + 2] = (uint8_t)b;
    int gy;
    if (y < 10) gy = 150;
    else if (y < HOR + 2) gy = 0;
    else gy = (bump(y > HOR + 12 ? y - HOR - 12 : HOR + 12 - y, 30) * 110) >> 8;
    GLY[y] = (uint8_t)(gy > 255 ? 255 : gy);
    REFL[y] = (uint8_t)(y <= HOR + 1 ? 0 : 236 - (((y - HOR - 2) * 206) / (H - 3 - HOR)));
  }
  for (int x = 0; x < W; x++) {
    const int pk = PLANK[x >> 4];
    PL[x] = (uint8_t)((x & 15) == 0 ? (pk * 205) >> 8 : pk);
  }
  for (int x = 0; x < 128; x++) {
    const int g = bump(x > 64 ? x - 64 : 64 - x, 46);
    GLX[x] = (uint8_t)(g > 255 ? 255 : g);
  }
  for (int d = 0; d < 72; d++) GLW[d] = (uint8_t)bump(d, 70);
  ramp(RS, STEEL, 28);
  ramp(RF, FELT, 24);
  // the ball sprites: the body and the highlight of a unit sphere on a 48 by 48 grid, lit from the upper left
  static uint8_t done[SPN * SPN];
  for (int iy = 0; iy < SPN; iy++)
    for (int ix = 0; ix < SPN; ix++) {
      const int k = iy * SPN + ix;
      done[k] = 0;
      const int nx = ((2 * ix + 1 - SPN) * 1024) / SPN;
      const int ny = ((2 * iy + 1 - SPN) * 1024) / SPN;
      const int rho2 = nx * nx + ny * ny;
      if (rho2 >= 1048576) continue;
      done[k] = 1;
      const int nz = isqrt(1048576 - rho2);
      int dif = (nx * -430 + ny * -563 + nz * 737) >> 10;
      dif = dif < 0 ? 0 : dif;
      int c = (nx * -231 + ny * -303 + nz * 927) >> 10;
      c = c < 0 ? 0 : c > 1024 ? 1024 : c;
      const int c2s = (c * c) >> 10;
      const int c4 = (c2s * c2s) >> 10;
      const int c8 = (c4 * c4) >> 10;
      const int c16 = (c8 * c8) >> 10;
      const int c32 = (c16 * c16) >> 10;
      const int c64 = (c32 * c32) >> 10;
      const int sd2 = (nx + 430) * (nx + 430) + (ny + 520) * (ny + 520);
      int q = 256 - ((sd2 * 11) >> 14);
      q = q < 0 ? 0 : q;
      const int soft = (((q * q) >> 8) * 64) >> 8;
      const int r2q = rho2 >> 10;
      const int rho4 = (r2q * r2q) >> 10;
      int rd = (nx * 635 + ny * 563) >> 10;
      rd = rd < 0 ? 0 : rd;
      const int rim = (((rd * rho4) >> 10) * 110) >> 10;
      int b = envAt(ny) + ((nx * -24) >> 10) + soft + rim;
      BC[k] = (uint8_t)(b > 255 ? 255 : b);
      const int s = ((c64 * 255) >> 10) + ((c8 * 40) >> 10);
      SC[k] = (uint8_t)(s > 255 ? 255 : s);
      b = 20 + ((dif * 168) >> 10) + (((1024 - ny) * 26) >> 11) + (rim >> 1);
      BM[k] = (uint8_t)(b > 255 ? 255 : b);
      SM[k] = (uint8_t)((c8 * 70) >> 10);
    }
  for (int iy = 0; iy < SPN; iy++)
    for (int ix = 0; ix < SPN; ix++) {
      const int k = iy * SPN + ix;
      if (done[k]) continue;
      int jx = ix, jy = iy;
      while (!done[jy * SPN + jx]) {
        jx += jx < 24 ? 1 : -1;
        jy += jy < 24 ? 1 : -1;
      }
      const int j = jy * SPN + jx;
      BC[k] = BC[j]; SC[k] = SC[j]; BM[k] = BM[j]; SM[k] = SM[j];
    }
}

// masses, radii and rest positions for the count and the Heft
static void shapeRow() {
  int sum = 0;
  for (int i = 0; i < n; i++) {
    const int t = ((2 * i - (n - 1)) * 256) / (n - 1);
    const int m = 256 + ((hq * t * 154) >> 16);
    mass[i] = m;
    invm[i] = 16777216 / m;
    rr[i] = 256 + (((m - 256) * 100) >> 8);
    sum += rr[i];
  }
  const int half = WROW[n] * 128;
  for (int i = 0; i < n; i++) {
    const int r = (rr[i] * half) / sum;
    rad[i] = r;
    cen[i] = i == 0 ? 32 * 256 - half + r : cen[i - 1] + rad[i - 1] + r;
  }
}

static void setContact() {
  const int idx = ck >> 3;
  const int fr = ck & 7;
  Kq = KT[idx] + (((KT[idx + 1] - KT[idx]) * fr) >> 3);
  lam = 150 + ((ck * 2400) >> 8);
}

static void stepModel() {
  for (int i = 0; i < n - 1; i++) {
    int d = (int)(u[i] - u[i + 1]);
    glow[i] -= (glow[i] * 7) >> 11;
    dpk[i] -= (dpk[i] * 7) >> 11;
    if (d > 0 && !pin[i] && !pin[i + 1]) {
      if (d > 262144) d = 262144;
      const int cl = (int)(v[i] - v[i + 1]);
      int J = mulS(Kq, d * isqrt(d), 23);
      int M = 256 + mulS(lam, cl, 24);
      if (M < 0) M = 0;
      J = mulS(J, M, 8);
      if (J > 1500000) J = 1500000;
      v[i] -= mulS(J, invm[i], 16);
      v[i + 1] += mulS(J, invm[i + 1], 16);
      if (cl > 0) {
        const int g = cl >> 5;
        const int gg = g > 65280 ? 65280 : g;
        if (gg > glow[i]) glow[i] = gg;
      }
      if (d > dpk[i]) dpk[i] = d;
    }
  }
  const int drag = DRAG + (settle ? 8192 : 0);
  for (int i = 0; i < n; i++) {
    if (pin[i]) continue;
    int vi = (int)v[i];
    const int ui = (int)u[i];
    const int rs = mulS(ui < 0 ? -ui : ui, OMEGA2, 20);
    vi += ui < 0 ? rs : -rs;
    const int dr = mulS(vi < 0 ? -vi : vi, drag, 20);
    vi += vi < 0 ? dr : -dr;
    v[i] = vi;
    u[i] = ui + (vi < 0 ? -((-vi) >> 11) : vi >> 11);
  }
}

// the hand: how many balls, which end, how high; three draws in this order
static void beginLift(int lq, bool instant) {
  const int side = (int)(rnd32() >> 31);
  const int maxc = (n >> 1) < 2 ? 2 : (n >> 1);
  const int cmax = 1 + ((lq * (maxc - 1) + 128) >> 8);
  const uint32_t pick = rnd32();
  const int count = instant ? cmax : cmax - (int)(((uint64_t)cmax * (uint64_t)(pick >> 16) * (uint64_t)(pick >> 16)) >> 32);
  const int jit = (int)(rnd32() >> 24) - 128;
  const int room = (64 - WROW[n]) * 128 + 256;
  int u0 = (room * (77 + ((lq * 166) >> 8))) >> 8;
  u0 = (u0 * (256 + ((jit * 64) >> 7))) >> 8;
  if (u0 > room) u0 = 2 * room - u0;
  const int target = (side ? 1 : -1) * (u0 << 8);
  for (int i = 0; i < n; i++) {
    const bool lifted = side ? i >= n - count : i < count;
    pin[i] = lifted ? 1 : 0;
    if (lifted) {
      us0[i] = instant ? target : u[i];
      ut[i] = target;
      if (instant) {
        u[i] = target;
        v[i] = 0;
      }
    }
  }
  liftUsed = lq;
  phase = instant ? PH_HOLD : PH_LIFT;
  tick = instant ? -400 : 0;
  settle = 0;
  quiet = 0;
}

static void releaseBalls() {
  for (int i = 0; i < n; i++)
    if (pin[i]) {
      pin[i] = 0;
      v[i] = 0;
    }
  phase = PH_SWING;
  tick = 0;
  quiet = 0;
  swing = 0;
  rest = (int)(rnd32() >> 20) * 2;
}

static void rebuild(int count, int lq) {
  n = count;
  for (int i = 0; i < 8; i++) {
    u[i] = 0;
    v[i] = 0;
    glow[i] = 0;
    dpk[i] = 0;
    pin[i] = 0;
  }
  shapeRow();
  beginLift(lq, true);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kBalls, 3.0f, 7.0f, 4.0f / 24.0f);
  PFParams::apply(input, 1, &kLift, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 2, &kContact, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &kHeft, -1.0f, 1.0f, 2.0f / 48.0f);
  int cnt = PFMath::ifloor(kBalls + 0.5f);
  cnt = cnt < 3 ? 3 : cnt > 7 ? 7 : cnt;
  const int lq = PFMath::ifloor(kLift * 256.0f + 0.5f);
  const int hnew = PFMath::ifloor(kHeft * 256.0f + 0.5f);
  ck = PFMath::ifloor(kContact * 256.0f + 0.5f);
  setContact();
  if (n != cnt) {
    hq = hnew;
    rebuild(cnt, lq);
  } else if (hq != hnew) {
    hq = hnew;
    shapeRow();
  }
  if ((phase == PH_SWING || phase == PH_LIFT || phase == PH_HOLD) && (lq - liftUsed > 20 || liftUsed - lq > 20)) {
    for (int i = 0; i < n; i++) pin[i] = 0;
    phase = PH_SETTLE;
    settle = 1;
    quiet = 0;
  }

  uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  us = us > 100000u ? 100000u : us;
  for (int i = 0; i < 9; i++) cl[i] += (uint32_t)((int32_t)us * CLK[i]);

  acc += (int)us * MODEL_HZ;
  int steps = 0;
  while (acc >= STEP_UNIT && steps < MAXSUB) {
    acc -= STEP_UNIT;
    steps++;
    stepModel();
    if (phase == PH_LIFT) {
      tick++;
      const int s12 = (tick * 4096) / LIFT_STEPS;
      const int a = (s12 * s12) >> 12;
      const int e12 = (a * (12288 - 2 * s12)) >> 12;
      for (int i = 0; i < n; i++)
        if (pin[i]) {
          u[i] = us0[i] + ((((ut[i] - us0[i]) >> 4) * e12) >> 8);
          v[i] = 0;
        }
      if (tick >= LIFT_STEPS) {
        phase = PH_HOLD;
        tick = 0;
      }
    } else if (phase == PH_HOLD) {
      tick++;
      if (tick >= HOLD_STEPS) releaseBalls();
    }
  }
  if (acc >= STEP_UNIT) acc = 0;

  if (phase == PH_SWING || phase == PH_SETTLE) {
    swing += steps;
    int mx = 0;
    for (int i = 0; i < n; i++) {
      const int ua = (int)(u[i] >> 8);
      const int va = (((int)(v[i] >> 8)) * INV_OMEGA) >> 8;
      const int a2 = ua * ua + va * va;
      if (a2 > mx) mx = a2;
    }
    const int room = (64 - WROW[n]) * 128 + 256;
    const int u0 = (room * (77 + ((liftUsed * 166) >> 8))) >> 8;
    const int th = 115 + ((u0 * 31) >> 8);
    if (mx < th * th) quiet += steps;
    else quiet = 0;
    if (quiet >= QUIET_STEPS + (settle ? 0 : rest) || swing > SWING_CAP) beginLift(lq, false);
  }
}

// the material for a Contact: polished steel at 0 to felt at 1
static void material() {
  const int m = ck;
  for (int i = 0; i < SPN * SPN; i++) {
    BX[i] = (uint8_t)(BC[i] + (((BM[i] - BC[i]) * m) >> 8));
    SX[i] = (uint8_t)(SC[i] + (((SM[i] - SC[i]) * m) >> 8));
  }
  for (int i = 0; i < 768; i++) RAMP[i] = (uint8_t)(RS[i] + (((RF[i] - RS[i]) * m) >> 8));
}

// a ball, shaded from the sprite; flip draws its reflection in the table
static void drawBall(int cx, int cy, int r, int dk, int amul, bool flip) {
  const int x0 = ((cx - r) >> 8) - 1, x1 = ((cx + r) >> 8) + 1;
  const int y0 = ((cy - r) >> 8) - 1, y1 = ((cy + r) >> 8) + 1;
  const int r2 = r * r;
  const int inv2r = 16777216 / (2 * r);
  const int sc = (24 * 65536) / r;
  const int lim = (r + 256) * (r + 256);
  for (int y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++) {
    const int dy = y * 256 + 128 - cy;
    const int fa = flip ? (REFL[y] * amul) >> 8 : amul;
    if (fa == 0) continue;
    int iy = (((flip ? -dy : dy) * sc) >> 16) + 24;
    iy = iy < 0 ? 0 : iy > 47 ? 47 : iy;
    for (int x = x0 < 0 ? 0 : x0; x <= (x1 > W - 1 ? W - 1 : x1); x++) {
      const int dx = x * 256 + 128 - cx;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= lim) continue;
      int a = 256;
      const int diff = r2 - d2;
      if (diff < 512 * r) {
        int e8 = mulS(diff, inv2r, 24);
        if (flip) e8 >>= 1;
        a = (e8 + 256) >> 1;
        if (a <= 0) continue;
        if (a > 256) a = 256;
      }
      a = (a * fa) >> 8;
      int ix = ((dx * sc) >> 16) + 24;
      ix = ix < 0 ? 0 : ix > 47 ? 47 : ix;
      const int k = iy * SPN + ix;
      int t = ((BX[k] * dk) >> 8) + SX[k];
      t = t > 255 ? 255 : t;
      const int p = (y * W + x) * 3;
      const int q = t * 3;
      fb[p] = (uint8_t)(fb[p] + (((RAMP[q] - fb[p]) * a) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] + (((RAMP[q + 1] - fb[p + 1]) * a) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] + (((RAMP[q + 2] - fb[p + 2]) * a) >> 8));
    }
  }
}

// a soft shadow of a ball on the wall behind it
static void drawShadow(int cx, int cy, int r) {
  const int x0 = ((cx - r) >> 8) - 1, x1 = ((cx + r) >> 8) + 1;
  const int y0 = ((cy - r) >> 8) - 1, y1 = ((cy + r) >> 8) + 1;
  const int r2 = r * r;
  const int inv2r = 16777216 / (2 * r);
  const int lim = (r + 384) * (r + 384);
  for (int y = y0 < 0 ? 0 : y0; y <= (y1 > HOR - 1 ? HOR - 1 : y1); y++) {
    const int dy = y * 256 + 128 - cy;
    for (int x = x0 < 0 ? 0 : x0; x <= (x1 > W - 1 ? W - 1 : x1); x++) {
      const int dx = x * 256 + 128 - cx;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= lim) continue;
      const int e8 = mulS(r2 - d2, inv2r, 24) >> 1;
      int a = (e8 + 256) >> 1;
      if (a <= 0) continue;
      if (a > 256) a = 256;
      const int f = 256 - ((a * 104) >> 8);
      const int p = (y * W + x) * 3;
      fb[p] = (uint8_t)((fb[p] * f) >> 8);
      fb[p + 1] = (uint8_t)((fb[p + 1] * f) >> 8);
      fb[p + 2] = (uint8_t)((fb[p + 2] * f) >> 8);
    }
  }
}

// a string, 2.2 LED wide with soft edges, from the bar to a ball; mode 1 draws it as the table shows it, 2 as a shadow
static void drawStrand(int xa, int ya, int xb, int yb, int cr, int cg, int cb, int mode, int rk) {
  const bool refl = mode == 1;
  const int slope = ((xb - xa) * 256) / (yb - ya);
  const int y0 = refl ? (YP >> 8) + 1 : ya >> 8;
  const int y1 = refl ? H - 1 : mode == 2 ? ((yb >> 8) > HOR - 1 ? HOR - 1 : (yb >> 8)) : (yb >> 8);
  for (int y = y0; y <= y1; y++) {
    const int yc = y * 256 + 128;
    const int yo = refl ? 2 * YP - yc : yc;
    if (yo < ya || yo > yb) continue;
    const int x = xa + ((slope * (yo - ya)) >> 8);
    const int fa = refl ? (REFL[y] * rk) >> 8 : 256;
    for (int px = (x - 340) >> 8; px <= (x + 340) >> 8; px++) {
      if (px < 0 || px >= W) continue;
      int d = px * 256 + 128 - x;
      d = d < 0 ? -d : d;
      int cov = 340 - d;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      cov = (cov * fa) >> 8;
      const int p = (y * W + px) * 3;
      if (mode == 2) {
        const int f = 256 - ((cov * 96) >> 8);
        fb[p] = (uint8_t)((fb[p] * f) >> 8);
        fb[p + 1] = (uint8_t)((fb[p + 1] * f) >> 8);
        fb[p + 2] = (uint8_t)((fb[p + 2] * f) >> 8);
        continue;
      }
      fb[p] = (uint8_t)(fb[p] + (((cr - fb[p]) * cov) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] + (((cg - fb[p + 1]) * cov) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] + (((cb - fb[p + 2]) * cov) >> 8));
    }
  }
}

// the flash where two balls meet: a lens, taller than wide, as bright as the knock was hard
static void drawFlash(int cx, int cy, int hw, int hh, int g) {
  const int x0 = ((cx - hw) >> 8) - 1, x1 = ((cx + hw) >> 8) + 1;
  const int y0 = ((cy - hh) >> 8) - 1, y1 = ((cy + hh) >> 8) + 1;
  for (int y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++) {
    const int qy = ((y * 256 + 128 - cy) * 256) / hh;
    for (int x = x0 < 0 ? 0 : x0; x <= (x1 > W - 1 ? W - 1 : x1); x++) {
      const int qx = ((x * 256 + 128 - cx) * 256) / hw;
      const int q2 = qx * qx + qy * qy;
      if (q2 >= 65536) continue;
      int w = (65536 - q2) >> 8;
      w = (w * w) >> 8;
      const int add = (w * g) >> 8;
      const int p = (y * W + x) * 3;
      const int r = fb[p] + ((add * 255) >> 8), gg = fb[p + 1] + ((add * 214) >> 8), b = fb[p + 2] + ((add * 140) >> 8);
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

static inline int tri(int p) {
  const int t = p < 128 ? p : 255 - p;
  return (t * t * (768 - 2 * t)) >> 16;
}

// clock i as a slow wave, 0 to a - 1
static inline int osc(int i, int a) { return (tri((int)(cl[i] >> 24)) * a) >> 7; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (n == 0 || !fb) {
    PFCanvas::present();
    return;
  }
  if (mq != ck) {
    mq = ck;
    material();
  }
  // the wall, the bar and the table under the lamp, which breathes a little
  const int ex = 214 + osc(0, 42);
  const int wm = osc(1, 24);
  const int bk = 226 + osc(6, 30);
  const int tt = 216 + osc(7, 40);
  const int bs = 226 + osc(8, 30);
  const int rk = ((256 - ((ck * 160) >> 8)) * (170 + osc(4, 86))) >> 8;
  const int tk = 256 - ((ck * 56) >> 8);
  const int lamp = 168 + osc(5, 80);
  const int lo = 60 - osc(2, 20);
  const int ly = 14 + osc(3, 12);
  const int gr = (60 * lamp) >> 8, gg = (34 * lamp) >> 8, gb = (12 * lamp) >> 8;
  for (int y = 0; y < H; y++) {
    const bool tab = y > HOR + 1;
    const int r0 = tab ? (ROW[y * 3] * tk) >> 8 : ROW[y * 3];
    const int g0 = tab ? (ROW[y * 3 + 1] * tk) >> 8 : ROW[y * 3 + 1];
    const int b0 = tab ? (ROW[y * 3 + 2] * tk) >> 8 : ROW[y * 3 + 2];
    const bool wall = y >= 10 && y < HOR;
    const int wy = tab ? (GLY[y] * rk) >> 8 : wall ? GLW[y > ly ? y - ly : ly - y] : GLY[y];
    int p = y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      const int g = (GLX[x + lo] * wy) >> 8;
      const int pk = wall ? PL[x] : 256;
      fb[p] = (uint8_t)(((r0 * pk) >> 8) + ((g * gr) >> 8));
      fb[p + 1] = (uint8_t)(((g0 * pk) >> 8) + ((g * gg) >> 8));
      fb[p + 2] = (uint8_t)(((b0 * pk) >> 8) + ((g * gb) >> 8));
    }
  }
  // where each ball is
  for (int i = 0; i < n; i++) {
    const int u8 = (int)(u[i] >> 8);
    CX[i] = cen[i] + u8;
    CY[i] = YC - ((u8 * u8) / (2 * L8));
  }
  for (int i = 0; i < n; i++) {
    drawShadow(CX[i] + 922, CY[i] + 1075, (int)rad[i] + 154);
    const int hs = ((int)rad[i] * 56) >> 8;
    const int top = CY[i] - (int)rad[i] + 256;
    drawStrand((int)cen[i] - hs + 768, YATT + 512, CX[i] + 768, top + 512, 0, 0, 0, 2, 0);
    drawStrand((int)cen[i] + hs + 768, YATT + 512, CX[i] + 768, top + 512, 0, 0, 0, 2, 0);
  }
  // wire of steel at hard contacts, cord at soft ones: a lit strand and one in shade
  const int lr = ((214 - ((14 * ck) >> 8)) * bs) >> 8, lg = ((202 - ((48 * ck) >> 8)) * bs) >> 8, lb = ((180 - ((74 * ck) >> 8)) * bs) >> 8;
  const int dr = ((132 - ((18 * ck) >> 8)) * bs) >> 8, dg = ((126 - ((38 * ck) >> 8)) * bs) >> 8, db = ((116 - ((52 * ck) >> 8)) * bs) >> 8;
  // the table's mirror: strings, then balls
  for (int i = 0; i < n; i++) {
    const int hs = ((int)rad[i] * 56) >> 8;
    const int top = CY[i] - (int)rad[i] + 256;
    drawStrand((int)cen[i] - hs, YATT, CX[i], top, lr, lg, lb, 1, rk);
    drawStrand((int)cen[i] + hs, YATT, CX[i], top, dr, dg, db, 1, rk);
  }
  for (int i = 0; i < n; i++) drawBall(CX[i], 2 * YP - CY[i], (int)rad[i], ((256 - ((((int)mass[i] - 256) * 90) >> 8)) * bs) >> 8, (150 * rk) >> 8, true);
  // the strings, a lit one and one in shade
  for (int i = 0; i < n; i++) {
    const int hs = ((int)rad[i] * 56) >> 8;
    const int top = CY[i] - (int)rad[i] + 256;
    drawStrand((int)cen[i] - hs, YATT, CX[i], top, lr, lg, lb, 0, 0);
    drawStrand((int)cen[i] + hs, YATT, CX[i], top, dr, dg, db, 0, 0);
  }
  for (int i = 0; i < n; i++) drawBall(CX[i], CY[i], (int)rad[i], ((256 - ((((int)mass[i] - 256) * 90) >> 8)) * bs) >> 8, 256, false);
  for (int i = 0; i < n - 1; i++) {
    const int g = (int)(glow[i] >> 8);
    if (g < 8) continue;
    const int ri = (int)rad[i], rj = (int)rad[i + 1];
    const int a8 = isqrt(((ri * rj) / (ri + rj)) * (int)(dpk[i] >> 8));
    drawFlash((CX[i] + ri + CX[i + 1] - rj) >> 1, (CY[i] + CY[i + 1]) >> 1, 150 + a8, 300 + ((a8 * 3) >> 1), g);
  }
  // the room's light and warmth over the whole frame, the bar and the table each with a tone of their own
  for (int y = 0; y < H; y++) {
    const int rf = y < 10 ? bk : y > HOR + 1 ? tt : 256;
    const int fr = (ex * rf) >> 8;
    const int fg = (((ex * (256 - (wm >> 1))) >> 8) * rf) >> 8;
    const int fl = (((ex * (256 - wm)) >> 8) * rf) >> 8;
    int p = y * W * 3;
    for (int x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, (fb[p] * fr) >> 8, (fb[p + 1] * fg) >> 8, (fb[p + 2] * fl) >> 8);
  }
  PFCanvas::present();
}
}  // namespace NewtonsCradle
