// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dodgems
// Author:  patternflow-lab
// Lineage: original, pattern round 590
// Twin:    incoming/pattern-study/patterns/dodgems.js (the JavaScript is the source of truth)
//
// The device's copy of Dodgems, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps and the
// soft knee to the panel. A tick drives each car: a dodger reads every other
// car near its nose, a rammer three for a new target now and then, and each
// steers with one integer square root and one division. The cars then meet in
// pairs, skipped at once unless their middles are within 12 LEDs, as two
// circles each, and the rail is met by each circle. The floor, its plates and
// the lamps in the steel, is built into 24 KB from PFMem when Slick moves,
// from a table of a lamp's light by the square of the distance. A frame goes
// to the panel one row at a time: the floor's row, the bulbs on the fascia,
// then every car whose box the row crosses twice, its shadow and then its
// tub, two multiplies for where the LED is on the car and one for how far
// from its middle, and last the poles' lamps, the sparks and the flashes. No
// libm call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Dodgems {
const char* NAME = "Dodgems";
const char* const KNOB_LABELS[4] = {"Ram", "Cars", "Slick", "Skill"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int NMAX = 24;
constexpr int32_t NCARS[5] = {6, 10, 14, 19, 24};
constexpr int WARM = 600;
constexpr int32_t FX0 = 4, FX1 = 60, FY0 = 4, FY1 = 124;
constexpr int32_t CD = 7963, CR = 15040;
constexpr int32_t KX0 = (FX0 << 12) + CR + 16384, KX1 = (FX1 << 12) - CR - 16384;
constexpr int32_t KY0 = (FY0 << 12) + CR + 16384, KY1 = (FY1 << 12) - CR - 16384;
constexpr int32_t KR = 16384;
constexpr int32_t MAXW = 153791;
constexpr int32_t TQ = 9000;

constexpr int32_t K_BEGIN[3] = {256, 42, 0};
constexpr int32_t K_RAM[3] = {0, 120, 256};
constexpr int32_t K_PAT[3] = {150, 50, 14};
constexpr int32_t K_RGAIN[3] = {500, 800, 1100};
constexpr int32_t K_PUSH[3] = {300, 200, 140};
constexpr int32_t K_DGAIN[3] = {600, 900, 1200};
constexpr int32_t K_G[3] = {110, 44, 7};
constexpr int32_t K_GW[3] = {30, 12, 3};
constexpr int32_t K_DRAG[3] = {6, 3, 1};
constexpr int32_t K_AMP[3] = {16, 60, 255};
constexpr int32_t K_RAD[3] = {120, 30, 9};

constexpr int32_t PAINT[8][3] = {
    {214, 28, 30}, {236, 182, 18}, {16, 178, 196}, {218, 218, 208},
    {34, 190, 64}, {240, 104, 16}, {40, 84, 228}, {232, 70, 150},
};
constexpr int32_t HAIR[5][3] = {{46, 30, 18}, {20, 16, 14}, {150, 108, 48}, {96, 54, 26}, {120, 118, 112}};
constexpr int32_t CLASH[8] = {1, 7, -1, 2, 3, 4, 0, -1};
constexpr int32_t COAT[8][3] = {{40, 60, 150}, {150, 40, 40}, {210, 210, 200}, {30, 110, 60},
                                {140, 90, 40}, {90, 40, 120}, {20, 20, 24}, {200, 140, 30}};
constexpr int32_t LAMPS[64] = {
    11, 10, 0, 256, 30, 17, 1, 200, 51, 9, 2, 230, 18, 33, 3, 180, 44, 30, 0, 256, 8, 52, 1, 220,
    33, 48, 2, 190, 55, 55, 0, 240, 21, 70, 0, 256, 46, 75, 3, 200, 10, 92, 2, 210, 36, 90, 1, 240,
    56, 99, 0, 200, 24, 110, 3, 230, 47, 117, 0, 256, 6, 120, 1, 180,
};
constexpr int32_t LAMPC[4][3] = {{255, 214, 168}, {255, 160, 60}, {255, 110, 140}, {110, 160, 255}};

// knobs, opening where the Lab opens them
float ramK = 0.0f;
float carsK = 2.0f;
float slickK = 0.0f;
float skillK = 0.06f;

static int16_t SN[4096];
static uint8_t TM[1024];
static uint8_t* FL = nullptr;  // the floor, from PFMem

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t rv = 0, ni = 2, sv = 0, kv = 0, n = 14, svb = 999;
static int32_t X[NMAX], Y[NMAX], VX[NMAX], VY[NMAX], A[NMAX], WA[NMAX];
static int32_t COL[NMAX], HR[NMAX], CO[NMAX], U1[NMAX], U2[NMAX];
static int32_t EMP[NMAX], TGT[NMAX], TT[NMAX], STALL[NMAX], REV[NMAX], RS[NMAX], ESC[NMAX], LN[NMAX];
static int32_t WX[NMAX], WY[NMAX], PAN[NMAX], PS[NMAX], SPK[NMAX], SPX[NMAX], SPY[NMAX], HIT[NMAX], THR[NMAX];
static int32_t FXq[16], FYq[16], FT[16], fi = 0;
static int32_t on = 1, sess = 0, go = 0, chase = 0, offl = 0;
static int32_t KL[481];
static int32_t RR[W], GG[W], BB[W], CC[NMAX], SS[NMAX], BXS[NMAX], BYS[NMAX], BXC[NMAX], BYC[NMAX];
static int32_t YS0[NMAX], YS1[NMAX], YC0[NMAX], YC1[NMAX], PBX[NMAX], PBY[NMAX];

static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t sinA(int32_t a) { return SN[(a >> 12) & 4095]; }
static inline int32_t cosA(int32_t a) { return SN[((a >> 12) + 1024) & 4095]; }

static inline int32_t at3(const int32_t* P, int32_t v) {
  return v < 0 ? P[0] + (((P[1] - P[0]) * (v + 256)) >> 8) : P[1] + (((P[2] - P[1]) * v) >> 8);
}

static int32_t isqrt(int32_t nn) {
  if (nn <= 0) return 0;
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > nn) b >>= 2;
  while (b != 0) {
    if (nn >= r + b) {
      nn -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  for (int32_t v = 0; v < 1024; v++) TM[v] = (uint8_t)(v < 176 ? v : 176 + (((v - 176) * 79) / (v - 176 + 79)));
}

// a car standing somewhere clear of the others
static void place(int32_t i) {
  for (int k = 0; k < 40; k++) {
    const int32_t x = KX0 + rndi((KX1 - KX0) >> 8) * 256;
    const int32_t y = KY0 + rndi((KY1 - KY0) >> 8) * 256;
    int ok = 1;
    for (int32_t j = 0; j < i; j++) {
      const int32_t dx = (x - X[j]) >> 8, dy = (y - Y[j]) >> 8;
      if (dx * dx + dy * dy < 172 * 172) {
        ok = 0;
        break;
      }
    }
    X[i] = x;
    Y[i] = y;
    if (ok) break;
  }
  A[i] = rndi(65536) << 8;
  VX[i] = 0;
  VY[i] = 0;
  WA[i] = 0;
}

static void riders() {
  for (int i = 0; i < NMAX; i++) {
    U1[i] = rndi(256);
    U2[i] = rndi(256);
    EMP[i] = rndi(256) < 22 ? 1 : 0;
    HR[i] = rndi(5);
    CO[i] = rndi(8);
    if (CO[i] == CLASH[COL[i]]) CO[i] = (CO[i] + 3) & 7;
    TGT[i] = -1;
    TT[i] = 0;
    STALL[i] = 0;
    REV[i] = 0;
    ESC[i] = 0;
    PAN[i] = 0;
    WX[i] = 10 + rndi(44);
    WY[i] = 10 + rndi(108);
    RS[i] = rndi(2) ? 1 : -1;
    LN[i] = (10 + rndi(14)) * 16;
  }
}

static inline int32_t kind(int32_t i) {
  if (EMP[i]) return 0;
  if (U1[i] < at3(K_BEGIN, kv)) return 3;
  return U2[i] < at3(K_RAM, rv) ? 2 : 1;
}

static int32_t steerTo(int32_t i, int32_t dx, int32_t dy, int32_t gain) {
  const int32_t c = cosA(A[i]), sn = sinA(A[i]);
  const int32_t m = isqrt(dx * dx + dy * dy);
  if (m == 0) return 0;
  const int32_t cr = (c * dy - sn * dx) / m;
  const int32_t d = c * dx + sn * dy;
  if (d < 0) return cr < 0 ? -256 : 256;
  const int32_t st = (cr * gain) >> 14;
  return st > 256 ? 256 : st < -256 ? -256 : st;
}

static int32_t drive(int32_t i) {
  const int32_t k = kind(i);
  THR[i] = 0;
  if (k == 0 || !on) return 0;
  const int32_t c = cosA(A[i]), sn = sinA(A[i]);
  const int32_t vf = (VX[i] * c + VY[i] * sn) >> 14;
  if (REV[i] > 0) {
    THR[i] = -1;
    if (--REV[i] == 0) ESC[i] = k == 2 ? 70 + rndi(80) : 40 + rndi(50);
    return 256 * RS[i];
  }
  if (ESC[i] > 0) {
    ESC[i]--;
    THR[i] = 1;
    return (k == 2 ? -40 : -150) * RS[i];
  }
  const int32_t pat = k == 3 ? 70 + (U2[i] >> 1) : at3(K_PAT, kv);
  if (vf < 160) {
    if (++STALL[i] > pat) {
      STALL[i] = 0;
      REV[i] = 30 + rndi(40);
      RS[i] = rndi(2) ? 1 : -1;
      LN[i] = (10 + rndi(14)) * 16;
      TGT[i] = -1;
    }
  } else if (STALL[i] > 0)
    STALL[i] -= 2;
  THR[i] = 1;
  const int32_t ix = X[i] >> 8, iy = Y[i] >> 8;
  int32_t st = 0;
  if (k == 2) {
    int32_t t = TGT[i];
    if (--TT[i] <= 0 || t < 0 || t >= n || t == i) {
      int32_t best = -1, bd = 1 << 30;
      for (int q = 0; q < 3; q++) {
        const int32_t j = rndi(n);
        if (j == i || STALL[j] > 20 || REV[j] > 0) continue;
        const int32_t dx = (X[j] >> 8) - ix, dy = (Y[j] >> 8) - iy;
        if (dx * dx + dy * dy < 65536) continue;
        int32_t d = dx * dx + dy * dy - 200704;
        if (d < 0) d = -d;
        if (d < bd) {
          bd = d;
          best = j;
        }
      }
      t = TGT[i] = best;
      TT[i] = 150 + rndi(300);
    }
    if (t < 0) return 0;
    const int32_t dx = ((X[t] + VX[t] * 24) >> 8) - ix, dy = ((Y[t] + VY[t] * 24) >> 8) - iy;
    st = steerTo(i, dx, dy, at3(K_RGAIN, kv));
  } else if (k == 1) {
    int32_t qy = iy;
    if (qy < 38 * 16) qy = 38 * 16;
    if (qy > 90 * 16) qy = 90 * 16;
    const int32_t rx = ix - 32 * 16, ry = iy - qy;
    const int32_t rm = isqrt(rx * rx + ry * ry) + 1;
    int32_t dx = (-ry * 256) / rm, dy = (rx * 256) / rm;
    const int32_t off = LN[i] - rm;
    dx += (rx * off) / rm;
    dy += (ry * off) / rm;
    int brake = 0;
    const int32_t push0 = at3(K_PUSH, kv);
    for (int32_t j = 0; j < n; j++) {
      if (j == i) continue;
      const int32_t ox = (X[j] >> 8) - ix, oy = (Y[j] >> 8) - iy;
      if (ox > 224 || ox < -224 || oy > 224 || oy < -224) continue;
      const int32_t ahead = (ox * c + oy * sn) >> 14;
      if (ahead <= 0) continue;
      const int32_t d2 = ox * ox + oy * oy;
      if (d2 >= 50176) continue;
      const int32_t d = isqrt(d2) + 1;
      const int32_t side = (oy * c - ox * sn) >> 14;
      const int32_t vj = (VX[j] < 0 ? -VX[j] : VX[j]) + (VY[j] < 0 ? -VY[j] : VY[j]);
      const bool still = vj < 100;
      const int32_t push = ((224 - d) * push0) >> (still ? 7 : 8);
      const int32_t sg = side > 0 ? -1 : 1;
      dx += (-sn * sg * push) >> 14;
      dy += (c * sg * push) >> 14;
      if (!still && d < 120 && side < 48 && side > -48) brake = 1;
    }
    if (brake && U1[i] > 150) THR[i] = 0;
    st = steerTo(i, dx, dy, at3(K_DGAIN, kv));
  } else {
    if (PAN[i] > 0) {
      PAN[i]--;
      return 256 * PS[i];
    }
    if (rndi(900) == 0) {
      PAN[i] = 60 + rndi(150);
      PS[i] = rndi(2) ? 1 : -1;
    }
    const int32_t wx = (WX[i] << 4) - ix, wy = (WY[i] << 4) - iy;
    if (--TT[i] <= 0 || wx * wx + wy * wy < 4096) {
      WX[i] = 10 + rndi(44);
      WY[i] = 10 + rndi(108);
      TT[i] = 180 + rndi(300);
    }
    st = steerTo(i, (WX[i] << 4) - ix, (WY[i] << 4) - iy, 3000);
    if (rndi(256) < 4) THR[i] = 0;
  }
  return st;
}

static void wall(int32_t i, int32_t px, int32_t py, int32_t cx, int32_t cy) {
  const int32_t qx = px < KX0 ? KX0 : px > KX1 ? KX1 : px;
  const int32_t qy = py < KY0 ? KY0 : py > KY1 ? KY1 : py;
  const int32_t dx = (px - qx) >> 4, dy = (py - qy) >> 4;
  if (dx == 0 && dy == 0) return;
  const int32_t d = isqrt(dx * dx + dy * dy);
  const int32_t lim = KR >> 4;
  if (d <= lim) return;
  const int32_t nx = (-dx * 4096) / d, ny = (-dy * 4096) / d;
  const int32_t pen = (d - lim) << 4;
  X[i] += (nx * pen) >> 12;
  Y[i] += (ny * pen) >> 12;
  const int32_t vn = (VX[i] * nx + VY[i] * ny) >> 12;
  if (vn >= 0) return;
  const int32_t J = (-vn * 384) >> 8;
  const int32_t jx = (J * nx) >> 12, jy = (J * ny) >> 12;
  VX[i] += jx;
  VY[i] += jy;
  const int32_t rx = (cx - X[i] - ((nx * CR) >> 12)) >> 4, ry = (cy - Y[i] - ((ny * CR) >> 12)) >> 4;
  WA[i] += ((-(rx * jy - ry * jx)) * 60) >> 8;
}

static void tick() {
  T++;
  if (--sess <= 0) {
    if (on) {
      on = 0;
      sess = offl = 420 + rndi(240);
    } else {
      on = 1;
      sess = 2400 + rndi(1800);
      go = 48;
    }
  }
  if (!on && sess == offl >> 1) riders();
  if (go > 0) go--;
  if (on && T % 6 == 0) chase = (chase + 1) % 3;
  const int32_t G = at3(K_G, sv);
  const int32_t GW = at3(K_GW, sv);
  const int32_t DRAG = at3(K_DRAG, sv);
  for (int32_t i = 0; i < n; i++) {
    const int32_t wheel = drive(i);
    const int32_t c = cosA(A[i]), sn = sinA(A[i]);
    const int32_t th = THR[i] == 1 ? 16 : THR[i] == -1 ? -10 : 0;
    int32_t vf = (VX[i] * c + VY[i] * sn) >> 14;
    int32_t vs = (-VX[i] * sn + VY[i] * c) >> 14;
    vf += th - ((vf * (DRAG + (THR[i] ? 14 : 0))) >> 10);
    vs -= (vs * G) >> 8;
    VX[i] = (vf * c - vs * sn) >> 14;
    VY[i] = (vf * sn + vs * c) >> 14;
    int32_t w = WA[i];
    w -= (w * GW) >> 8;
    if (THR[i] != 0 || wheel != 0) {
      const int32_t want = (wheel * MAXW) >> 8;
      int32_t dw = want - w;
      if (dw > TQ) dw = TQ;
      if (dw < -TQ) dw = -TQ;
      w += dw;
    }
    WA[i] = w;
    A[i] = (A[i] + w) & 16777215;
    X[i] += VX[i];
    Y[i] += VY[i];
    if (SPK[i] > 0)
      SPK[i]--;
    else if (on && THR[i] != 0 && rndi(256) < 5) {
      SPK[i] = 5 + rndi(6);
      SPX[i] = rndi(3) - 1;
      SPY[i] = rndi(3) - 1;
    }
    if (HIT[i] > 0) HIT[i]--;
  }
  const int32_t lim = (2 * CR) >> 4;
  for (int32_t i = 0; i < n; i++) {
    for (int32_t j = i + 1; j < n; j++) {
      const int32_t ddx = (X[j] - X[i]) >> 8, ddy = (Y[j] - Y[i]) >> 8;
      if (ddx > 192 || ddx < -192 || ddy > 192 || ddy < -192) continue;
      for (int a = 0; a < 2; a++) {
        const int32_t ca = cosA(A[i]), sa = sinA(A[i]);
        const int32_t sgA = a ? 1 : -1;
        const int32_t ax = X[i] + sgA * ((ca * CD) >> 14), ay = Y[i] + sgA * ((sa * CD) >> 14);
        for (int b = 0; b < 2; b++) {
          const int32_t cb = cosA(A[j]), sb = sinA(A[j]);
          const int32_t sgB = b ? 1 : -1;
          const int32_t bx = X[j] + sgB * ((cb * CD) >> 14), by = Y[j] + sgB * ((sb * CD) >> 14);
          const int32_t dx = (bx - ax) >> 4, dy = (by - ay) >> 4;
          if (dx > lim || dx < -lim || dy > lim || dy < -lim) continue;
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 >= lim * lim) continue;
          const int32_t d = isqrt(d2);
          int32_t nx, ny;
          if (d == 0) {
            nx = 4096;
            ny = 0;
          } else {
            nx = (dx * 4096) / d;
            ny = (dy * 4096) / d;
          }
          const int32_t pen = ((lim - d) << 4) >> 1;
          X[i] -= (nx * pen) >> 12;
          Y[i] -= (ny * pen) >> 12;
          X[j] += (nx * pen) >> 12;
          Y[j] += (ny * pen) >> 12;
          if (REV[i] == 0 && on && kind(i) == 2) {
            if (TGT[i] == j) TGT[i] = -1;
            REV[i] = 14 + rndi(20);
          }
          if (REV[j] == 0 && on && kind(j) == 2) {
            if (TGT[j] == i) TGT[j] = -1;
            REV[j] = 14 + rndi(20);
          }
          const int32_t vn = ((VX[j] - VX[i]) * nx + (VY[j] - VY[i]) * ny) >> 12;
          if (vn >= 0) continue;
          const int32_t J = (-vn * 230) >> 8;
          const int32_t jx = (J * nx) >> 12, jy = (J * ny) >> 12;
          VX[i] -= jx;
          VY[i] -= jy;
          VX[j] += jx;
          VY[j] += jy;
          const int32_t px = ax + ((nx * CR) >> 12), py = ay + ((ny * CR) >> 12);
          const int32_t rix = (px - X[i]) >> 4, riy = (py - Y[i]) >> 4;
          const int32_t rjx = (px - X[j]) >> 4, rjy = (py - Y[j]) >> 4;
          WA[i] += ((-(rix * jy - riy * jx)) * 80) >> 8;
          WA[j] += ((rjx * jy - rjy * jx) * 80) >> 8;
          if (-vn > 260) {
            const int32_t f = fi;
            fi = (fi + 1) & 15;
            FXq[f] = px >> 8;
            FYq[f] = py >> 8;
            FT[f] = 10 + (-vn > 700 ? 6 : 0);
            HIT[i] = HIT[j] = 8;
            if (on && !EMP[i]) {
              SPK[i] = 6 + rndi(5);
              SPX[i] = rndi(3) - 1;
              SPY[i] = rndi(3) - 1;
            }
            if (on && !EMP[j]) {
              SPK[j] = 6 + rndi(5);
              SPX[j] = rndi(3) - 1;
              SPY[j] = rndi(3) - 1;
            }
          }
        }
      }
    }
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t ca = cosA(A[i]), sa = sinA(A[i]);
    for (int a = 0; a < 2; a++) {
      const int32_t sg = a ? 1 : -1;
      const int32_t px = X[i] + sg * ((ca * CD) >> 14), py = Y[i] + sg * ((sa * CD) >> 14);
      wall(i, px, py, px, py);
    }
  }
  for (int f = 0; f < 16; f++)
    if (FT[f] > 0) FT[f]--;
}

void setup() {
  tables();
  if (!FL) FL = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ramK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &carsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &slickK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &skillK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FL) return;
  rv = knob256(ramK, -256, 256);
  int32_t nk = (knob256(carsK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  sv = knob256(slickK, -256, 256);
  kv = knob256(skillK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ni = nk;
    n = NCARS[nk];
    int32_t PERM[8] = {0, 1, 2, 3, 4, 5, 6, 7};
    for (int32_t i = 7; i > 0; i--) {
      const int32_t j = rndi(i + 1);
      const int32_t t = PERM[i];
      PERM[i] = PERM[j];
      PERM[j] = t;
    }
    for (int32_t i = 0; i < NMAX; i++) {
      place(i);
      COL[i] = PERM[(i + (i >> 3)) & 7];
    }
    riders();
    on = 1;
    sess = 1500 + rndi(1200);
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nk != ni) {
    const int32_t nn = NCARS[nk];
    for (int32_t i = n; i < nn; i++) place(i);
    ni = nk;
    n = nn;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

static void buildFloor() {
  const int32_t amp = at3(K_AMP, sv);
  const int32_t rad = at3(K_RAD, sv);
  for (int32_t d2 = 0; d2 <= rad * 4; d2++) KL[d2] = (amp * rad) / (rad + d2 * 2) - amp / 9;
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = (y * W + x) * 3;
      int32_t r, g, b;
      if (x < 2 || x > 61 || y < 2 || y > 125) {
        const bool ln = x == 1 || x == 62 || y == 1 || y == 126;
        r = ln ? 70 : 40;
        g = ln ? 46 : 8;
        b = ln ? 16 : 12;
      } else if (x < FX0 || x >= FX1 || y < FY0 || y >= FY1) {
        const bool top = x == 3 || x == 60 || y == 3 || y == 124;
        r = top ? 30 : 14;
        g = top ? 30 : 14;
        b = top ? 34 : 17;
      } else {
        const int32_t course = (y - FY0) / 14;
        const int32_t px = x - FX0 + (course & 1) * 7;
        const int32_t plate = px / 14 + course * 5;
        const bool seam = (y - FY0) % 14 == 0 || px % 14 == 0;
        const int32_t tone = (int32_t)((((uint32_t)plate * 0x9e3779b1u) >> 28) & 7) - 3;
        r = 13 + (tone >> 1);
        g = 17 + (tone >> 1);
        b = 25 + (tone >> 1);
        if (seam) {
          r = (r * 5) >> 3;
          g = (g * 5) >> 3;
          b = (b * 5) >> 3;
        }
        for (int l = 0; l < 64; l += 4) {
          const int32_t dx = x - LAMPS[l], dy = y - LAMPS[l + 1];
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 > rad * 4) continue;
          const int32_t k = KL[d2] * LAMPS[l + 3];
          const int32_t* lc = LAMPC[LAMPS[l + 2]];
          r += (k * lc[0]) >> 16;
          g += (k * lc[1]) >> 16;
          b += (k * lc[2]) >> 16;
        }
      }
      FL[p] = (uint8_t)(r > 255 ? 255 : r);
      FL[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      FL[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

static inline int32_t blvl(int32_t k) {
  if (go > 0) return ((go >> 3) & 1) ? 0 : 255;
  if (!on) return 120;
  return (k + chase) % 3 == 0 ? 255 : 70;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FL) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  if (svb != sv) {
    svb = sv;
    buildFloor();
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t c = CC[i] = cosA(A[i]);
    const int32_t sn = SS[i] = sinA(A[i]);
    int32_t p = (1512 * c) >> 14, q = (1058 * sn) >> 14;
    BXS[i] = isqrt(p * p + q * q) + 64;
    p = (1512 * sn) >> 14;
    q = (1058 * c) >> 14;
    BYS[i] = isqrt(p * p + q * q) + 64;
    p = (1393 * c) >> 14;
    q = (972 * sn) >> 14;
    BXC[i] = isqrt(p * p + q * q) + 64;
    p = (1393 * sn) >> 14;
    q = (972 * c) >> 14;
    BYC[i] = isqrt(p * p + q * q) + 64;
    const int32_t cy = Y[i] >> 4;
    YS0[i] = (cy + 330 - BYS[i] + 127) >> 8;
    YS1[i] = (cy + 330 + BYS[i] - 128) >> 8;
    YC0[i] = (cy - BYC[i] + 127) >> 8;
    YC1[i] = (cy + BYC[i] - 128) >> 8;
    PBX[i] = (X[i] >> 12) - ((c * 3) >> 14);
    PBY[i] = (Y[i] >> 12) - ((sn * 3) >> 14);
  }
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0, p = y * W * 3; x < W; x++, p += 3) {
      RR[x] = FL[p];
      GG[x] = FL[p + 1];
      BB[x] = FL[p + 2];
    }
    if (y < 5 || y > 122) {
      const int32_t yy = y < 8 ? 1 : 126;
      for (int32_t x = 0; x < W; x++) {
        int32_t bx = x - 6 + 2;
        bx = bx < 0 ? 0 : bx > 54 ? 54 : bx;
        const int32_t k = bx >> 2, cx = 6 + (k << 2);
        const int32_t d = (x - cx) * (x - cx) + (y - yy) * (y - yy);
        if (d < 10) {
          const int32_t l = (blvl((yy == 1 ? 31 : 76) + k) * (10 - d)) >> 4;
          RR[x] += (l * 255) >> 8;
          GG[x] += (l * 196) >> 8;
          BB[x] += (l * 120) >> 8;
        }
      }
    }
    {
      int32_t k = (y - 3 + 2) >> 2;
      k = k < 0 ? 0 : k > 30 ? 30 : k;
      const int32_t cy = 3 + (k << 2);
      for (int side = 0; side < 2; side++) {
        const int32_t xx = side ? 62 : 1;
        const int32_t lv = blvl((side ? 45 : 0) + k);
        for (int32_t o = 0; o < 4; o++) {
          const int32_t x = side ? 62 - o : 1 + o;
          const int32_t d = (x - xx) * (x - xx) + (y - cy) * (y - cy);
          if (d >= 10) continue;
          const int32_t l = (lv * (10 - d)) >> 4;
          RR[x] += (l * 255) >> 8;
          GG[x] += (l * 196) >> 8;
          BB[x] += (l * 120) >> 8;
        }
      }
    }
    const int32_t yq = (y << 8) + 128;
    for (int pass = 0; pass < 2; pass++) {
      for (int32_t i = 0; i < n; i++) {
        if (pass ? y < YC0[i] || y > YC1[i] : y < YS0[i] || y > YS1[i]) continue;
        const int32_t cx = X[i] >> 4, cy = Y[i] >> 4;
        const int32_t ox = pass ? 0 : 230, oy = pass ? 0 : 330;
        const int32_t ccy = cy + oy;
        const int32_t bx = pass ? BXC[i] : BXS[i];
        const int32_t c = CC[i], sn = SS[i];
        const int32_t ccx = cx + ox;
        int32_t x0 = (ccx - bx) >> 8;
        int32_t x1 = (ccx + bx) >> 8;
        if (x0 < 0) x0 = 0;
        if (x1 > W - 1) x1 = W - 1;
        const int32_t dy = yq - ccy;
        int32_t U = ((x0 << 8) + 128 - ccx) * c + dy * sn;
        int32_t V = -((x0 << 8) + 128 - ccx) * sn + dy * c;
        const int32_t dU = c << 8, dV = -(sn << 8);
        int32_t em = EMP[i];
        if (!on && !em) {
          const int32_t half = offl >> 1, el = offl - sess;
          const int32_t at = 40 + ((U2[i] * (half - 80)) >> 8);
          em = el < half ? (el > at ? 1 : 0) : el < half + at ? 1 : 0;
        }
        const int32_t* col = PAINT[COL[i]];
        const int32_t* hr = HAIR[HR[i]];
        for (int32_t x = x0; x <= x1; x++, U += dU, V += dV) {
          const int32_t u = U >> 16;
          const int32_t v = V >> 16;
          const int32_t e = (u * u * 35 + v * v * 72) >> 14;
          if (pass == 0) {
            const int32_t es = (e * 215) >> 8;
            if (es >= 256) continue;
            const int32_t dk = es < 160 ? 120 : ((256 - es) * 5) >> 2;
            RR[x] -= (RR[x] * dk) >> 8;
            GG[x] -= (GG[x] * dk) >> 8;
            BB[x] -= (BB[x] * dk) >> 8;
            continue;
          }
          if (e >= 256) continue;
          const int32_t al = e < 224 ? 256 : (256 - e) << 3;
          const int32_t dx = (x << 8) + 128 - ccx;
          int32_t r, g, b;
          if (e > 150) {
            int32_t lit = -(dx + dy) >> 4;
            lit = lit < 0 ? 0 : lit > 60 ? 60 : lit;
            r = 20 + lit;
            g = 20 + lit;
            b = 24 + lit;
          } else {
            const int32_t sh = 256 - ((e * 96) >> 8);
            r = (col[0] * sh) >> 8;
            g = (col[1] * sh) >> 8;
            b = (col[2] * sh) >> 8;
            if (u < 11 && u > -205 && v < 140 && v > -140) {
              const int32_t hu = u + 76;
              const int32_t hd = hu * hu + v * v;
              if (!em && hd < 65 * 65) {
                r = (hr[0] * 300) >> 8;
                g = (hr[1] * 300) >> 8;
                b = (hr[2] * 300) >> 8;
              } else if (!em && hd < 127 * 127 && u > -162) {
                const int32_t* co = COAT[CO[i]];
                r = (co[0] * 200) >> 8;
                g = (co[1] * 200) >> 8;
                b = (co[2] * 200) >> 8;
              } else {
                r = (r * 90) >> 8;
                g = (g * 90) >> 8;
                b = (b * 90) >> 8;
              }
            } else {
              const int32_t hx = dx + 324, hy = dy + 367;
              const int32_t hd = (hx * hx + hy * hy) >> 8;
              if (hd < 1400) {
                const int32_t kk = ((1400 - hd) * 7) >> 6;
                r += kk;
                g += kk;
                b += kk;
              }
            }
          }
          RR[x] += ((r - RR[x]) * al) >> 8;
          GG[x] += ((g - GG[x]) * al) >> 8;
          BB[x] += ((b - BB[x]) * al) >> 8;
        }
      }
    }
    for (int32_t i = 0; i < n; i++) {
      const int32_t by = PBY[i];
      if (y < by - 2 || y > by + 2) continue;
      if (EMP[i] && !SPK[i]) continue;
      const int32_t bx = PBX[i];
      if (by == y && bx >= 0 && bx < W) {
        RR[bx] += 120;
        GG[bx] += 96;
        BB[bx] += 60;
      }
      const int32_t sk = SPK[i];
      if (sk > 0) {
        const int32_t sx = bx + SPX[i], sy = by + SPY[i];
        const int32_t dy = y - sy;
        if (dy >= -1 && dy <= 1) {
          const int32_t lv = 40 + sk * 26;
          for (int32_t dx = -1; dx <= 1; dx++) {
            const int32_t x = sx + dx;
            if (x < 0 || x >= W) continue;
            const bool core = dx == 0 && dy == 0;
            const int32_t l = core ? lv * 2 : (dx == 0 || dy == 0) ? lv >> 1 : lv >> 3;
            RR[x] += (l * 150) >> 8;
            GG[x] += (l * 190) >> 8;
            BB[x] += l;
          }
        }
      }
    }
    for (int f = 0; f < 16; f++) {
      const int32_t ft = FT[f];
      if (!ft) continue;
      const int32_t fx = FXq[f] >> 4, fy = FYq[f] >> 4;
      const int32_t dy = y - fy;
      if (dy < -2 || dy > 2) continue;
      for (int32_t dx = -2; dx <= 2; dx++) {
        const int32_t x = fx + dx;
        if (x < 0 || x >= W) continue;
        const int32_t d = dx * dx + dy * dy;
        if (d > 5) continue;
        const int32_t l = ((6 - d) * ft * 9) >> 2;
        RR[x] += l;
        GG[x] += l;
        BB[x] += (l * 220) >> 8;
      }
    }
    for (int32_t x = 0; x < W; x++) {
      int32_t r = RR[x], g = GG[x], b = BB[x];
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      PFCanvas::setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
  PFCanvas::present();
}

}  // namespace Dodgems
