// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Marx Generator
// Author:  patternflow-lab
// Lineage: Marx generator (Erwin Otto Marx, 1924); original, pattern round 598
// Twin:    incoming/pattern-study/patterns/marx-generator.js (the JavaScript is the source of truth)
//
// The device's copy of Marx Generator, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps and the
// spark falloffs, and takes 43 KB from PFMem: the 24 KB frame, the glowing
// air (32 x 66 cells), the haze (16 x 32 cells, twice) and the haze's colours.
// A tick charges the stages or fires the next gap, regrows the corona's five
// brushes, cools the air; every fourth tick the haze moves, every second tick
// the ten spent channels and sixteen puffs drift. A frame lights the haze cell
// by cell from the corona, the sparks and the bolt, draws the smoke threads,
// the tower and the bolt. No libm call runs after setup() and nothing is
// allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace MarxGenerator {
const char* NAME = "Marx Generator";
const char* const KNOB_LABELS[4] = {"Reach", "Stages", "Gap", "Air"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 1800;
constexpr int32_t CX = 32;
constexpr int32_t FLOOR = 123;
constexpr int32_t YB = 118, YT = 38;
constexpr int32_t TX = 32, TY = 27, TR = 7;
constexpr int32_t NSM = 12;
constexpr int32_t NST = 5;
constexpr int32_t NSP = 12;
constexpr int32_t NBM = 100;
constexpr int32_t NBB = 6, NBP = 9;
constexpr int32_t NFL = 32;
constexpr int32_t GW = 32, GR = 66;
constexpr int32_t SIDEX = 9;
constexpr int32_t SW = 16, SR = 32;
constexpr int32_t OPEN = 90;
constexpr int32_t NGH = 10, NGP = 50;
constexpr int32_t GLIFE = 2400;
constexpr int32_t NPF = 16, NPP = 6;
constexpr int32_t PLIFE = 1200;

constexpr int32_t K_GX[3] = {16, 27, 28};
constexpr int32_t K_GY[3] = {24, 66, 120};
constexpr int32_t K_VF[3] = {1500, 2400, 3500};
constexpr int32_t K_BR[3] = {6, 14, 26};
constexpr int32_t K_STALL[3] = {0, 24, 140};
constexpr int32_t K_BRAN[3] = {20, 46, 80};
constexpr int32_t C_CORE[9] = {200, 214, 255, 250, 228, 255, 255, 236, 214};
constexpr int32_t C_HALO[9] = {60, 90, 255, 160, 70, 255, 255, 96, 150};
constexpr int32_t C_HOT[9] = {120, 140, 255, 196, 110, 255, 255, 150, 90};
constexpr int32_t C_COLD[9] = {10, 18, 120, 60, 10, 150, 170, 40, 10};
constexpr int32_t C_SMK[9] = {60, 84, 130, 96, 70, 140, 140, 92, 80};
constexpr int32_t K_AFT[3] = {14, 22, 40};
constexpr int32_t K_WIG[3] = {150, 190, 240};

// knobs, opening where the Lab opens them
float reachK = 0.0f;
float stagesK = 2.0f;
float gapK = 0.0f;
float airK = 0.06f;

static int16_t SN[4097];
static int16_t PC[1024];
static int16_t PH[1024];
static int32_t LT[128];
static int32_t LF[192];
static uint8_t* FB = nullptr;
static int32_t* AIR = nullptr;  // the glowing air, the haze twice and the haze's colours
static int32_t *GL = nullptr, *HZ = nullptr, *HZ2 = nullptr, *CL = nullptr;

static int32_t init = 0, accu = 0;
static uint32_t rs = 1;
static uint32_t tk = 0;
static int32_t rv = 0, nv = 2, gv = 0, av = 0, ns = 8;
static int32_t q = 0, vf = 2400, load = 0, loadN = 0, loadT = 0;
static int32_t ph = 0, fk = 0, ft = 0, stall = -1, sw = 0, bt = 0, bn = 0, bs = 1, restrike = 0, fork = 0;
static int32_t SP[NSM], SH[NSM], SJ[NSM * 3];
static int32_t BX[NST * NSP], BY[NST * NSP], BL[NST], BF[NST];
static int32_t LX[NBM], LY[NBM];
static int32_t RX[NBB * NBP], RY[NBB * NBP], RN[NBB];
static int32_t nb = 0;
static int32_t FX[NBM], FY[NBM];
static int32_t fn = 0;
static int32_t MX[NFL], MY[NFL], MVX[NFL], MVY[NFL], MT[NFL];
static int32_t gp = 0;
static int32_t f1 = 0, f2 = 0, f3 = 0, f4 = 0, dr = 0, drN = 0, drT = 0;
static int32_t HX[NGH * NGP], HY[NGH * NGP], HN[NGH], HA[NGH];
static int32_t PX[NPF * NPP], PY[NPF * NPP], PA[NPF];
static int32_t SXA[3], SYA[3];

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
static inline int32_t rnds(int32_t m) { return rndi(2 * m + 1) - m; }
static inline int32_t md(int32_t a, int32_t b, int32_t c) { return (int32_t)(((int64_t)a * b) / c); }
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8);
}
static inline int32_t at3c(const int32_t* A, int32_t j, int32_t v) {
  return v < 0 ? A[j] + (((A[j + 3] - A[j]) * (v + 256)) >> 8) : A[j + 3] + (((A[j + 6] - A[j + 3]) * v) >> 8);
}
static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }
static inline int32_t vlen(int32_t dx, int32_t dy) {
  if (dx < 0) dx = -dx;
  if (dy < 0) dy = -dy;
  return dx > dy ? dx + ((3 * dy) >> 3) : dy + ((3 * dx) >> 3);
}

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t s = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)s;
    SN[i + 2048] = (int16_t)(-s);
  }
  SN[4096] = SN[0];
  for (int32_t i = 0; i < 1024; i++) {
    PC[i] = (int16_t)(i < 256 ? 256 - ((i * i) >> 8) : 0);
    PH[i] = (int16_t)((256 * 16) / (16 + i) - (256 * 16) / (16 + 1023));
  }
  for (int32_t d = 0; d < 128; d++) LT[d] = (256 * 64) / (64 + d * d);
  for (int32_t d = 0; d < 192; d++) LF[d] = (256 * 144) / (144 + d * d);
}

static inline int32_t plateY(int32_t k) { return YB - ((YB - YT) * k) / ns; }
static inline int32_t gapX(int32_t k) { return k & 1 ? CX + SIDEX : CX - SIDEX; }
static inline int32_t gapY(int32_t k) { return (plateY(k) + plateY(k + 1)) >> 1; }
static inline int32_t groundX(int32_t side) { return CX + side * at3(K_GX, rv); }
static inline int32_t groundY() { return at3(K_GY, rv); }

static void brush(int32_t i) {
  const int32_t side = i < 2 ? -1 : i < 4 ? 1 : rndi(2) ? 1 : -1;
  int32_t a = (side < 0 ? 32768 : 0) + rnds(9000);
  a += side < 0 ? -3000 : 3000;
  int32_t x = (TX << 8) + 128 + ((cosQ(a) * TR) >> 6);
  int32_t y = (TY << 8) + 128 + ((sinQ(a) * TR) >> 6);
  const int32_t b = i * NSP;
  for (int32_t p = 0; p < NSP; p++) {
    BX[b + p] = x;
    BY[b + p] = y;
    a += rnds(7000);
    x += (cosQ(a) * 2) >> 6;
    y += (sinQ(a) * 2) >> 6;
  }
  BL[i] = 0;
}

static int32_t bolt(int32_t* X, int32_t* Y, int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t branches) {
  const int32_t step = 3 << 8;
  const int32_t wig = at3(K_WIG, av);
  int32_t x = x0, y = y0, n = 0;
  X[n] = x;
  Y[n++] = y;
  while (n < NBM - 2) {
    const int32_t dx = x1 - x, dy = y1 - y;
    const int32_t d = vlen(dx, dy);
    if (d < (step * 5) >> 2) break;
    const int32_t ux = md(dx, step, d), uy = md(dy, step, d);
    const int32_t j = rnds(wig);
    const int32_t nx = x + ux - ((uy * j) >> 8), ny = y + uy + ((ux * j) >> 8);
    const int32_t mx = (x + nx) >> 1, my = (y + ny) >> 1;
    const int32_t k2 = rnds(70);
    X[n] = mx - ((uy * k2) >> 8);
    Y[n++] = my + ((ux * k2) >> 8);
    X[n] = nx;
    Y[n++] = ny;
    if (branches && nb < NBB && rndi(256) < at3(K_BRAN, gv)) {
      const int32_t r = nb++;
      const int32_t t = rndi(2) ? 1 : -1;
      int32_t bx = nx, by = ny;
      const int32_t sa = 150 + rndi(120);
      const int32_t sb = 150 + rndi(120);
      const int32_t vx = ux - ((t * uy * sa) >> 8), vy = uy + ((t * ux * sb) >> 8);
      const int32_t m = 3 + rndi(NBP - 3);
      const int32_t rb = r * NBP;
      RX[rb] = bx;
      RY[rb] = by;
      for (int32_t p = 1; p < m; p++) {
        const int32_t jj = rnds(200);
        bx += ((vx * 180) >> 8) - ((vy * jj) >> 9);
        by += ((vy * 180) >> 8) + ((vx * jj) >> 9);
        RX[rb + p] = bx;
        RY[rb + p] = by;
      }
      RN[r] = m;
    }
    x = nx;
    y = ny;
  }
  X[n] = x1;
  Y[n++] = y1;
  return n;
}

static void stampG(int32_t x, int32_t y, int32_t amt) {
  const int32_t cx = (x - 256) >> 1, cy = (y - 256 + gp) >> 1;
  const int32_t i0 = cx >> 8, j0 = cy >> 8;
  const int32_t fx = cx & 255, fy = cy & 255;
  for (int32_t dj = 0; dj < 2; dj++) {
    const int32_t j = j0 + dj;
    if (j < 0 || j >= GR) continue;
    const int32_t wy = dj ? fy : 256 - fy;
    for (int32_t di = 0; di < 2; di++) {
      const int32_t i = i0 + di;
      if (i < 0 || i >= GW) continue;
      const int32_t wx = di ? fx : 256 - fx;
      const int32_t c = j * GW + i;
      const int32_t v = GL[c] + ((((amt * wx) >> 8) * wy) >> 8);
      GL[c] = v > 4095 ? 4095 : v;
    }
  }
}

static void stampLine(const int32_t* X, const int32_t* Y, int32_t n, int32_t amt) {
  for (int32_t i = 0; i < n; i++) stampG(X[i], Y[i], amt);
}

static void stampD(int32_t x, int32_t y, int32_t amt) {
  const int32_t cx = (x - 512) >> 2, cy = (y - 512) >> 2;
  const int32_t i0 = cx >> 8, j0 = cy >> 8;
  const int32_t fx = cx & 255, fy = cy & 255;
  for (int32_t dj = 0; dj < 2; dj++) {
    const int32_t j = j0 + dj;
    if (j < 0 || j >= SR) continue;
    const int32_t wy = dj ? fy : 256 - fy;
    for (int32_t di = 0; di < 2; di++) {
      const int32_t i = i0 + di;
      if (i < 0 || i >= SW) continue;
      const int32_t wx = di ? fx : 256 - fx;
      const int32_t c = j * SW + i;
      const int32_t v = HZ[c] + ((((amt * wx) >> 8) * wy) >> 8);
      HZ[c] = v > 4095 ? 4095 : v;
    }
  }
}

static void flame(int32_t x, int32_t y) {
  for (int32_t i = 0; i < NFL; i++) {
    if (MT[i] > 0) continue;
    MX[i] = x;
    MY[i] = y;
    MVX[i] = rnds(260);
    MVY[i] = -rndi(200) + 20;
    MT[i] = 200 + rndi(56);
    return;
  }
}

static void fireBolt() {
  ph = 2;
  bt = 0;
  nb = 0;
  fn = 0;
  int32_t best = 0, bi = 0;
  for (int32_t i = 0; i < NST; i++)
    if (BL[i] > best) {
      best = BL[i];
      bi = i;
    }
  const int32_t side = BX[bi * NSP] < TX << 8 ? -1 : 1;
  bs = side;
  const int32_t r = rndi(64);
  const int32_t x0 = BX[bi * NSP], y0 = BY[bi * NSP];
  if (r == 0) {
    bn = bolt(LX, LY, x0, y0, (CX + side * 15) << 8, (FLOOR << 8) + 128, 1);
  } else {
    bn = bolt(LX, LY, x0, y0, groundX(side) << 8, (groundY() << 8) - 512, 1);
    if (r < 6) {
      fork = 1;
      const int32_t o = (bi == 0 ? 2 : 0) * NSP;
      fn = bolt(FX, FY, BX[o], BY[o], groundX(-side) << 8, (groundY() << 8) - 512, 0);
    }
  }
  restrike = rndi(3);
  stampLine(LX, LY, bn, 900);
  for (int32_t i = 0; i < 6; i++) {
    const int32_t p = rndi(2) ? bn - 1 : 0;
    flame(LX[p], LY[p]);
  }
  for (int32_t k = 0; k < ns; k++) SH[k] += 300;
}

static void hazeStep() {
  if (--drT <= 0) {
    drT = 150 + rndi(450);
    drN = rnds(70);
  }
  dr += drN > dr ? 1 : drN < dr ? -1 : 0;
  f1 = (f1 + 149) & 65535;
  f2 = (f2 + 97) & 65535;
  f3 = (f3 + 211) & 65535;
  f4 = (f4 + 61) & 65535;
  for (int32_t j = 0; j < SR; j++)
    for (int32_t i = 0; i < SW; i++) {
      const int32_t lift = i >= 4 && i < 12 ? 22 : 10;
      const int32_t vx = ((sinQ(j * 5200 + f1) * 40) >> 14) + ((sinQ(i * 9300 - j * 6100 + f2) * 30) >> 14) + dr;
      const int32_t vy = -lift + ((sinQ(i * 6100 + f3) * 24) >> 14) + ((sinQ(j * 8100 + i * 4500 + f4) * 20) >> 14);
      int32_t px = (i << 8) - vx;
      const int32_t py = (j << 8) - vy;
      if (px < 0) px = 0;
      if (px > (SW - 1) << 8) px = (SW - 1) << 8;
      const int32_t i0 = px >> 8, fx = px & 255;
      const int32_t i1 = i0 + 1 < SW ? i0 + 1 : i0;
      const int32_t j0 = py >> 8, fy = py & 255;
      int32_t top = 0, bot = 0;
      if (j0 >= 0 && j0 < SR) top = HZ[j0 * SW + i0] * (256 - fx) + HZ[j0 * SW + i1] * fx;
      if (j0 + 1 >= 0 && j0 + 1 < SR) bot = HZ[(j0 + 1) * SW + i0] * (256 - fx) + HZ[(j0 + 1) * SW + i1] * fx;
      const int32_t v = (((top + 128) >> 8) * (256 - fy) + ((bot + 128) >> 8) * fy + 128) >> 8;
      HZ2[j * SW + i] = v - ((v + 511) >> 9);
    }
  for (int32_t c = 0; c < SW * SR; c++) HZ[c] = HZ2[c];
}

static void newCharge() {
  ph = 0;
  q = 0;
  for (int32_t i = 0; i < NST; i++) BF[i] = rndi(96);
  vf = (at3(K_VF, gv) * (232 + rndi(48))) >> 8;
  stall = rndi(4096) < at3(K_STALL, gv) ? 1 + rndi(ns - 1) : -1;
  for (int32_t i = 0; i < NST; i++) brush(i);
}

static void layout(int32_t nk) {
  ns = 4 + 2 * nk;
  nv = nk;
  ph = 0;
  q = 0;
  for (int32_t k = 0; k < NSM; k++) SP[k] = SH[k] = 0;
  newCharge();
}

static void leaveTrail() {
  int32_t slot = 0, old = -1;
  for (int32_t g = 0; g < NGH; g++) {
    const int32_t a = HA[g] == 0 ? GLIFE + 1 : HA[g];
    if (a > old) {
      old = a;
      slot = g;
    }
  }
  int32_t n = 0;
  for (int32_t p = 0; p < bn && n < NGP; p += 2) {
    HX[slot * NGP + n] = LX[p];
    HY[slot * NGP + n] = LY[p];
    n++;
  }
  HN[slot] = n;
  HA[slot] = 1;
}

static void puff(int32_t k) {
  int32_t slot = 0, old = -1;
  for (int32_t f = 0; f < NPF; f++) {
    const int32_t a = PA[f] == 0 ? PLIFE + 1 : PA[f];
    if (a > old) {
      old = a;
      slot = f;
    }
  }
  const int32_t side = k & 1 ? 1 : -1;
  int32_t x = ((gapX(k) + side * 2) << 8) + 128, y = (gapY(k) << 8) + 128;
  int32_t a = (side > 0 ? 0 : 32768) + rnds(6000);
  for (int32_t p = 0; p < NPP; p++) {
    PX[slot * NPP + p] = x;
    PY[slot * NPP + p] = y;
    a += 4000 + rnds(3000);
    x += (cosQ(a) * 2) >> 6;
    y += (sinQ(a) * 2) >> 6;
  }
  PA[slot] = 1;
}

static inline int32_t flowX(int32_t x, int32_t y) {
  return (dr >> 1) + ((sinQ(y * 1300 + f1) * 30) >> 14) + ((sinQ(x * 2300 - y * 1500 + f2) * 20) >> 14);
}
static inline int32_t flowY(int32_t x, int32_t y, int32_t lift) {
  return -lift + ((sinQ(x * 1500 + f3) * 18) >> 14) + ((sinQ(y * 2000 + x * 1100 + f4) * 12) >> 14);
}

static void drift() {
  for (int32_t f = 0; f < NPF; f++) {
    if (PA[f] == 0) continue;
    PA[f] += 2;
    if (PA[f] > PLIFE) {
      PA[f] = 0;
      continue;
    }
    const int32_t b = f * NPP;
    const int32_t lift = 3 + (PA[f] < 200 ? ((200 - PA[f]) * 12) / 200 : 0);
    for (int32_t p = 0; p < NPP; p++) {
      const int32_t x = PX[b + p] >> 8, y = PY[b + p] >> 8;
      PX[b + p] += flowX(x, y) + rnds(5);
      PY[b + p] += flowY(x, y, lift) + rnds(5);
    }
  }
  for (int32_t g = 0; g < NGH; g++) {
    if (HA[g] == 0) continue;
    HA[g] += 2;
    if (HA[g] > GLIFE) {
      HA[g] = 0;
      continue;
    }
    const int32_t b = g * NGP;
    const int32_t lift = 2 + (HA[g] < 300 ? ((300 - HA[g]) * 26) / 300 : 0);
    for (int32_t p = 0; p < HN[g]; p++) {
      const int32_t x = HX[b + p] >> 8, y = HY[b + p] >> 8;
      HX[b + p] += flowX(x, y) + rnds(5);
      HY[b + p] += flowY(x, y, lift) + rnds(5);
    }
    for (int32_t p = 1; p < HN[g] - 1; p++) {
      HX[b + p] += (HX[b + p - 1] + HX[b + p + 1] - 2 * HX[b + p]) >> 5;
      HY[b + p] += (HY[b + p - 1] + HY[b + p + 1] - 2 * HY[b + p]) >> 5;
    }
  }
}

static void tick() {
  tk++;
  if (--loadT <= 0) {
    loadT = 400 + rndi(1400);
    loadN = rnds(40);
  }
  if ((tk & 7) == 0) load += loadN > load ? 1 : loadN < load ? -1 : 0;
  if (ph == 0) {
    q += ((4096 - q) * (30 + (load >> 3))) >> 12;
    if (q >= vf) {
      ph = 1;
      fk = 0;
      ft = 0;
    }
  }
  const int32_t qf = ph == 0 ? (q * 256) / vf : ph == 1 || ph == 3 ? 256 : 0;
  const int32_t reach = (at3(K_BR, gv) * ((qf * qf) >> 8)) >> 8;
  for (int32_t i = 0; i < NST; i++) {
    if (rndi(8) == 0) brush(i);
    int32_t L = (reach * (160 + BF[i])) / 512 + rndi(2);
    if (L > NSP) L = NSP;
    BL[i] = L;
  }
  if (ph == 1) {
    if (--ft <= 0) {
      const int32_t k = fk;
      if (k == stall) {
        ph = 3;
        sw = 20 + rndi(50);
      } else {
        SP[k] = 256;
        SH[k] += 120;
        for (int32_t j = 0; j < 3; j++) SJ[k * 3 + j] = rnds(200);
        stampG(gapX(k) << 8, (gapY(k) << 8) + 128, 1200);
        stampD(gapX(k) << 8, (gapY(k) << 8) + 128, 7000);
        if (rndi(2)) puff(k);
        fk = k + 1;
        ft = 1 + (k < 2 ? 3 : k < 4 ? 2 : k < 7 ? 1 : 0) + rndi(2);
        if (fk >= ns) fireBolt();
      }
    }
  } else if (ph == 3) {
    if (--sw <= 0) {
      if (rndi(2)) {
        ph = 1;
        stall = -1;
        ft = 1;
      } else {
        newCharge();
        q = vf >> 2;
      }
    }
  } else if (ph == 2) {
    bt++;
    if (bt <= 14) stampLine(LX, LY, bn, bt == 7 && restrike ? 700 : 120);
    if (bt > 15 + at3(K_AFT, av)) {
      fork = 0;
      leaveTrail();
      newCharge();
    }
  }
  for (int32_t k = 0; k < NSM; k++) {
    if (SP[k] > 0 && !(ph == 1 || ph == 3 || (ph == 2 && bt < 15))) SP[k] = (SP[k] * 200) >> 8;
    if (SP[k] > 0 && (ph == 1 || ph == 3)) {
      if (rndi(3) == 0) {
        const int32_t j = rndi(3);
        SJ[k * 3 + j] = rnds(200);
      }
      if (ph == 3) SP[k] = (SP[k] * 252) >> 8;
    }
    if (SH[k] > 0) SH[k] -= (SH[k] >> 6) + 1;
    if (SH[k] > 1200) SH[k] = 1200;
  }
  for (int32_t i = 0; i < NFL; i++) {
    if (MT[i] <= 0) continue;
    MVY[i] += 6;
    MX[i] += MVX[i];
    MY[i] += MVY[i];
    if (MY[i] >= FLOOR << 8) {
      MY[i] = FLOOR << 8;
      MVY[i] = -((MVY[i] * 80) >> 8);
      MVX[i] = (MVX[i] * 150) >> 8;
      MT[i] -= 10;
    }
    MT[i] -= 5;
    if (MX[i] < 0 || MX[i] >= W << 8) MT[i] = 0;
  }
  for (int32_t c = 0; c < GW * GR; c++) GL[c] = (GL[c] * 242) >> 8;
  gp += 30;
  while (gp >= 512) {
    gp -= 512;
    for (int32_t c = 0; c < GW * (GR - 1); c++) GL[c] = GL[c + GW];
    for (int32_t c = GW * (GR - 1); c < GW * GR; c++) GL[c] = 0;
  }
  if ((tk & 3) == 0) hazeStep();
  if ((tk & 1) == 0) drift();
}

static int32_t toClimb() {
  int32_t qq = q, n = 0;
  while (qq < vf && n < 4000) {
    qq += ((4096 - qq) * (30 + (load >> 3))) >> 12;
    n++;
  }
  return n;
}

void setup() {
  tables();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!AIR) AIR = (int32_t*)PFMem::alloc((size_t)(GW * GR + SW * SR * 5) * sizeof(int32_t));
  if (AIR) {
    GL = AIR;
    HZ = GL + GW * GR;
    HZ2 = HZ + SW * SR;
    CL = HZ2 + SW * SR;
    for (int32_t i = 0; i < GW * GR + SW * SR * 5; i++) AIR[i] = 0;
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stagesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gapK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &airK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !AIR) return;
  rv = knob256(reachK, -256, 256);
  int32_t nk = (knob256(stagesK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  gv = knob256(gapK, -256, 256);
  av = knob256(airK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    layout(nk);
    for (int32_t t = 0; t < WARM; t++) tick();
    int32_t guard = 0, armed = 0;
    while (guard++ < 3000) {
      if (ph != 0) armed = 1;
      else if (armed && toClimb() <= OPEN) break;
      tick();
    }
  }
  if (nk != nv) layout(nk);
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

static inline void addPx(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  uint8_t* o = FB + (y * W + x) * 3;
  const int32_t R = o[0] + r, G = o[1] + g, B = o[2] + b;
  o[0] = (uint8_t)(R > 255 ? 255 : R);
  o[1] = (uint8_t)(G > 255 ? 255 : G);
  o[2] = (uint8_t)(B > 255 ? 255 : B);
}

static inline void setPx(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  uint8_t* o = FB + (y * W + x) * 3;
  o[0] = (uint8_t)(r > 255 ? 255 : r);
  o[1] = (uint8_t)(g > 255 ? 255 : g);
  o[2] = (uint8_t)(b > 255 ? 255 : b);
}

static inline void maxPx(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  uint8_t* o = FB + (y * W + x) * 3;
  if (r > o[0]) o[0] = (uint8_t)(r > 255 ? 255 : r);
  if (g > o[1]) o[1] = (uint8_t)(g > 255 ? 255 : g);
  if (b > o[2]) o[2] = (uint8_t)(b > 255 ? 255 : b);
}

static void arc(const int32_t* X, const int32_t* Y, int32_t n, int32_t cr, int32_t cg, int32_t cb, int32_t hr, int32_t hg,
                int32_t hb, int32_t rc, int32_t rh) {
  const int32_t ic = (1 << 24) / (rc * rc), ih = (1 << 24) / (rh * rh);
  const int32_t R = rh > 400 ? 2 : 1;
  for (int32_t i = 1; i < n; i++) {
    const int32_t x0 = X[i - 1], y0 = Y[i - 1];
    const int32_t dx = X[i] - x0, dy = Y[i] - y0;
    const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
    const int32_t nsg = ((ax > ay ? ax : ay) >> 7) + 1;
    for (int32_t k = 0; k < nsg; k++) {
      const int32_t px = x0 + md(dx, k, nsg), py = y0 + md(dy, k, nsg);
      const int32_t xi = px >> 8, yi = py >> 8;
      for (int32_t yy = yi - R; yy <= yi + R; yy++) {
        if (yy < 0 || yy >= H) continue;
        const int32_t ddy = (yy << 8) + 128 - py;
        const int32_t dy2 = (ddy * ddy) >> 8;
        for (int32_t xx = xi - R; xx <= xi + R; xx++) {
          if (xx < 0 || xx >= W) continue;
          const int32_t ddx = (xx << 8) + 128 - px;
          const int32_t d2 = dy2 + ((ddx * ddx) >> 8);
          int32_t jc = (d2 * ic) >> 8;
          int32_t jh = (d2 * ih) >> 8;
          jc = jc > 1023 ? 1023 : jc;
          jh = jh > 1023 ? 1023 : jh;
          const int32_t vc = PC[jc], vh = PH[jh];
          if (vc == 0 && vh < 4) continue;
          maxPx(xx, yy, ((hr * vh) >> 8) + ((cr * vc) >> 8), ((hg * vh) >> 8) + ((cg * vc) >> 8), ((hb * vh) >> 8) + ((cb * vc) >> 8));
        }
      }
    }
  }
}

static void ball(int32_t x, int32_t y, int32_t r, int32_t br, int32_t bg, int32_t bb, int32_t lit) {
  const int32_t x0 = (x - r) >> 8, x1 = (x + r) >> 8, y0 = (y - r) >> 8, y1 = (y + r) >> 8;
  const int32_t r2 = (r * r) >> 8;
  for (int32_t yy = y0; yy <= y1; yy++) {
    if (yy < 0 || yy >= H) continue;
    const int32_t dy = (yy << 8) + 128 - y;
    for (int32_t xx = x0; xx <= x1; xx++) {
      if (xx < 0 || xx >= W) continue;
      const int32_t dx = (xx << 8) + 128 - x;
      const int32_t d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const int32_t sh = 160 + ((-dx - dy) * 96) / (r + 1);
      const int32_t e = d2 * 4 > r2 * 3 ? 200 : 256;
      const int32_t k = (((sh < 40 ? 40 : sh) * e) >> 8) + lit;
      setPx(xx, yy, (br * k) >> 8, (bg * k) >> 8, (bb * k) >> 8);
    }
  }
}

static inline int32_t rndPix(int32_t i) {
  uint32_t h = (uint32_t)(tk + (uint32_t)(i * 977)) * 2654435761u;
  h ^= h >> 15;
  return (int32_t)(h & 115u);
}

static void seg(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t r, int32_t g, int32_t b, int32_t rr) {
  const int32_t R = rr > 560 ? 2 : 1;
  const int32_t dx = x1 - x0, dy = y1 - y0;
  const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  const int32_t nsg = ((ax > ay ? ax : ay) >> 7) + 1;
  for (int32_t k = 0; k < nsg; k++) {
    const int32_t px = x0 + md(dx, k, nsg), py = y0 + md(dy, k, nsg);
    const int32_t xi = px >> 8, yi = py >> 8;
    for (int32_t yy = yi - R; yy <= yi + R; yy++) {
      if (yy < 0 || yy >= H) continue;
      const int32_t ddy = (yy << 8) + 128 - py;
      const int32_t dy2 = (ddy * ddy) >> 8;
      for (int32_t xx = xi - R; xx <= xi + R; xx++) {
        if (xx < 0 || xx >= W) continue;
        const int32_t ddx = (xx << 8) + 128 - px;
        const int32_t d2 = dy2 + ((ddx * ddx) >> 8);
        if (d2 >= rr) continue;
        const int32_t v = 256 - (d2 * 256) / rr;
        maxPx(xx, yy, (r * v) >> 8, (g * v) >> 8, (b * v) >> 8);
      }
    }
  }
}

static void splat(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  const int32_t cx = x - 128, cy = y - 128;
  const int32_t x0 = cx >> 8, y0 = cy >> 8, fx = cx & 255, fy = cy & 255;
  for (int32_t dj = 0; dj < 2; dj++) {
    const int32_t yy = y0 + dj;
    if (yy < 0 || yy >= H) continue;
    const int32_t wy = dj ? fy : 256 - fy;
    for (int32_t di = 0; di < 2; di++) {
      const int32_t xx = x0 + di;
      if (xx < 0 || xx >= W) continue;
      const int32_t w = ((di ? fx : 256 - fx) * wy) >> 8;
      maxPx(xx, yy, (r * w) >> 7, (g * w) >> 7, (b * w) >> 7);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !AIR) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  for (int32_t i = 0; i < W * H * 3; i++) FB[i] = 0;
  int32_t hot[3], cold[3], core[3], halo[3], smk[3];
  for (int32_t c = 0; c < 3; c++) {
    hot[c] = at3c(C_HOT, c, av);
    cold[c] = at3c(C_COLD, c, av);
    core[c] = at3c(C_CORE, c, av);
    halo[c] = at3c(C_HALO, c, av);
    smk[c] = at3c(C_SMK, c, av);
  }
  int32_t bI = 0;
  if (ph == 2) {
    const int32_t t = bt;
    const int32_t aft = at3(K_AFT, av);
    bI = t <= 3 ? 256 : t <= 6 ? 160 : t <= 9 ? (restrike ? 240 : 140) : t <= 14 ? 150 - (t - 9) * 8 : (100 * (15 + aft - t)) / aft;
    if (bI < 0) bI = 0;
  }
  const int32_t flash = ph == 2 && bt <= 14 ? bI : 0;
  const int32_t qf = ph == 0 ? (q * 256) / vf : ph == 1 || ph == 3 ? 256 : 0;
  const int32_t cor = (qf * qf * qf) >> 16;

  // the glowing air
  for (int32_t y = 0; y < FLOOR; y++) {
    int32_t cy = ((y << 8) - 128 + gp) >> 1;
    if (cy < 0) cy = 0;
    const int32_t j0 = cy >> 8, fy = cy & 255;
    const int32_t j1 = j0 + 1 < GR ? j0 + 1 : j0;
    for (int32_t x = 0; x < W; x++) {
      int32_t cx = (x << 7) - 64;
      if (cx < 0) cx = 0;
      const int32_t i0 = cx >> 8, fx = cx & 255;
      const int32_t i1 = i0 + 1 < GW ? i0 + 1 : i0;
      const int32_t top = GL[j0 * GW + i0] * (256 - fx) + GL[j0 * GW + i1] * fx;
      const int32_t bot = GL[j1 * GW + i0] * (256 - fx) + GL[j1 * GW + i1] * fx;
      const int32_t v = (((top >> 8) * (256 - fy) + (bot >> 8) * fy) >> 8) >> 4;
      if (v < 2) continue;
      const int32_t t = v > 255 ? 255 : v;
      const int32_t r = (cold[0] * (256 - t) + hot[0] * t) >> 8;
      const int32_t g = (cold[1] * (256 - t) + hot[1] * t) >> 8;
      const int32_t b = (cold[2] * (256 - t) + hot[2] * t) >> 8;
      addPx(x, y, (r * t) >> 9, (g * t) >> 9, (b * t) >> 9);
    }
  }
  // the haze
  {
    int32_t fl[3], amb[3];
    for (int32_t c = 0; c < 3; c++) fl[c] = (core[c] + halo[c]) >> 1;
    amb[0] = 24 + ((cold[0] * 200) >> 8);
    amb[1] = 28 + ((cold[1] * 200) >> 8);
    amb[2] = 38 + ((cold[2] * 200) >> 8);
    const int32_t stp = bn > 24 ? 3 : 2;
    for (int32_t j = 0; j < SR; j++)
      for (int32_t i = 0; i < SW; i++) {
        const int32_t c = j * SW + i;
        const int32_t dn = HZ[c];
        if (dn < 16) {
          CL[c * 3] = CL[c * 3 + 1] = CL[c * 3 + 2] = 0;
          continue;
        }
        const int32_t x = (i << 2) + 2, y = (j << 2) + 2;
        int32_t dd = vlen(x - TX, y - TY) - TR;
        if (dd < 0) dd = 0;
        const int32_t wc = (cor * LF[dd > 191 ? 191 : dd]) >> 8;
        int32_t ws = 0;
        for (int32_t k = 0; k < ns; k++)
          if (SP[k] > 0) {
            dd = vlen(x - gapX(k), y - gapY(k));
            ws += (SP[k] * LT[dd > 127 ? 127 : dd]) >> 8;
          }
        int32_t wf = 0;
        if (flash > 0) {
          int32_t best = 999;
          for (int32_t p = 0; p < bn; p += stp) {
            const int32_t e = vlen(x - (LX[p] >> 8), y - (LY[p] >> 8));
            if (e < best) best = e;
          }
          wf = (flash * LF[best > 191 ? 191 : best]) >> 8;
        }
        ws = ws > 256 ? 256 : ws;
        for (int32_t ch = 0; ch < 3; ch++) {
          const int32_t v = (dn * (amb[ch] + ((halo[ch] * wc) >> 8) + ((fl[ch] * (ws + wf)) >> 8))) >> 12;
          CL[c * 3 + ch] = v > 255 ? 255 : v;
        }
      }
    for (int32_t y = 0; y < FLOOR; y++) {
      int32_t cy = ((y << 8) - 384) >> 2;
      if (cy < 0) cy = 0;
      const int32_t j0 = cy >> 8, fy = cy & 255;
      const int32_t j1 = j0 + 1 < SR ? j0 + 1 : j0;
      for (int32_t x = 0; x < W; x++) {
        int32_t cx = ((x << 8) - 384) >> 2;
        if (cx < 0) cx = 0;
        const int32_t i0 = cx >> 8, fx = cx & 255;
        const int32_t i1 = i0 + 1 < SW ? i0 + 1 : i0;
        const int32_t a = (j0 * SW + i0) * 3, b = (j0 * SW + i1) * 3, c = (j1 * SW + i0) * 3, d = (j1 * SW + i1) * 3;
        const int32_t r = (((CL[a] * (256 - fx) + CL[b] * fx) >> 8) * (256 - fy) + ((CL[c] * (256 - fx) + CL[d] * fx) >> 8) * fy) >> 8;
        const int32_t g =
            (((CL[a + 1] * (256 - fx) + CL[b + 1] * fx) >> 8) * (256 - fy) + ((CL[c + 1] * (256 - fx) + CL[d + 1] * fx) >> 8) * fy) >> 8;
        const int32_t bb =
            (((CL[a + 2] * (256 - fx) + CL[b + 2] * fx) >> 8) * (256 - fy) + ((CL[c + 2] * (256 - fx) + CL[d + 2] * fx) >> 8) * fy) >> 8;
        if (r + g + bb > 0) addPx(x, y, r, g, bb);
      }
    }
  }
  // the spent channels' smoke
  for (int32_t g = 0; g < NGH; g++) {
    const int32_t a = HA[g];
    if (a == 0) continue;
    const int32_t u = a < 40 ? (a * 256) / 40 : ((GLIFE - a) * 256) / (GLIFE - 40);
    const int32_t k = (((u * u) >> 8) * (256 + flash * 2)) >> 8;
    const int32_t rr = 300 + (a * 900) / GLIFE;
    const int32_t kk = (k * 420) / rr;
    const int32_t r = (smk[0] * kk) >> 8, gg = (smk[1] * kk) >> 8, bb = (smk[2] * kk) >> 8;
    const int32_t b = g * NGP;
    for (int32_t p = 1; p < HN[g]; p++) seg(HX[b + p - 1], HY[b + p - 1], HX[b + p], HY[b + p], r, gg, bb, rr);
  }
  // the gaps' puffs
  for (int32_t f = 0; f < NPF; f++) {
    const int32_t a = PA[f];
    if (a == 0) continue;
    const int32_t u = a < 30 ? (a * 256) / 30 : ((PLIFE - a) * 256) / (PLIFE - 30);
    const int32_t rr = 300 + (a * 700) / PLIFE;
    const int32_t k = (((((u * u) >> 8) * (256 + flash * 2)) >> 8) * 300) / rr;
    const int32_t r = (smk[0] * k) >> 8, gg = (smk[1] * k) >> 8, bb = (smk[2] * k) >> 8;
    const int32_t b = f * NPP;
    for (int32_t p = 1; p < NPP; p++) seg(PX[b + p - 1], PY[b + p - 1], PX[b + p], PY[b + p], r, gg, bb, rr);
  }
  // the floor
  for (int32_t y = FLOOR; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t e = y == FLOOR ? 2 : 1;
      addPx(x, y, 10 * e + ((flash * 30 * e) >> 8), 10 * e + ((flash * 26 * e) >> 8), 14 * e + ((flash * 44 * e) >> 8));
    }
  // the ground balls on their poles
  const int32_t gy = groundY();
  for (int32_t side = -1; side <= 1; side += 2) {
    const int32_t gx = groundX(side);
    const int32_t lit = (flash * (bs == side || fork ? 200 : 60)) >> 8;
    for (int32_t y = gy + 3; y < FLOOR; y++)
      for (int32_t x = gx - 1; x <= gx; x++)
        if (x >= 0 && x < W) setPx(x, y, 34 + lit, 36 + lit, 44 + lit);
    ball(gx << 8, gy << 8, 3 << 8, 70, 74, 90, lit);
  }
  // the tower
  for (int32_t y = YT; y <= YB; y++) {
    for (int32_t side = -1; side <= 1; side += 2) {
      const int32_t x = CX + side * 5;
      setPx(x, y, 40, 22, 12);
      setPx(x - side, y, 22, 12, 6);
    }
  }
  for (int32_t k = 0; k <= ns; k++) {
    const int32_t y = plateY(k);
    const int32_t cK = (cor * (96 + (160 * k) / ns)) >> 8;
    int32_t L = (flash * 150) >> 8;
    for (int32_t j = 0; j < ns; j++)
      if (SP[j] > 0) {
        int32_t d = y - gapY(j);
        if (d < 0) d = -d;
        L += (LT[d > 127 ? 127 : d] * SP[j]) >> 9;
      }
    L = L > 256 ? 256 : L;
    for (int32_t x = CX - 12; x <= CX + 12; x++) {
      const int32_t edge = x <= CX - 11 || x >= CX + 11 ? 1 : 0;
      const int32_t r = 40 + ((L * 120) >> 8) + ((halo[0] * cK * edge) >> 9);
      const int32_t g = 46 + ((L * 110) >> 8) + ((halo[1] * cK * edge) >> 9);
      const int32_t b = 60 + ((L * 150) >> 8) + ((halo[2] * cK * edge) >> 9);
      setPx(x, y, r, g, b);
      if (y + 1 < H) setPx(x, y + 1, r >> 1, g >> 1, b >> 1);
    }
    for (int32_t side = -1; side <= 1; side += 2) {
      const int32_t x = CX + side * 13;
      addPx(x, y, (halo[0] * cK) >> 9, (halo[1] * cK) >> 9, (halo[2] * cK) >> 9);
    }
  }
  for (int32_t k = 0; k < ns; k++) {
    const int32_t x = gapX(k), y = gapY(k);
    const int32_t lo = plateY(k), hi = plateY(k + 1);
    for (int32_t yy = hi + 2; yy <= y - 3; yy++) setPx(x, yy, 50, 54, 66);
    for (int32_t yy = y + 3; yy <= lo - 1; yy++) setPx(x, yy, 50, 54, 66);
    const int32_t heat = SH[k];
    const int32_t hr = heat >> 3 > 200 ? 200 : heat >> 3, hg = heat > 900 ? (heat - 900) >> 3 : 0;
    const int32_t lit = (SP[k] >> 1) + ((flash * 80) >> 8) + ((cor * 50) >> 8);
    ball((x << 8) + 128, (y << 8) - 256 + 128, 400, 90 + hr, 92 + hg, 108, lit);
    ball((x << 8) + 128, (y << 8) + 512 + 128, 400, 90 + hr, 92 + hg, 108, lit);
    if (SP[k] > 4) {
      const int32_t f = SP[k];
      SXA[0] = (x << 8) + 128 + SJ[k * 3];
      SYA[0] = (y << 8) - 64;
      SXA[1] = (x << 8) + 128 + SJ[k * 3 + 1];
      SYA[1] = (y << 8) + 128;
      SXA[2] = (x << 8) + 128 + SJ[k * 3 + 2];
      SYA[2] = (y << 8) + 320;
      arc(SXA, SYA, 3, (core[0] * f) >> 8, (core[1] * f) >> 8, (core[2] * f) >> 8, (halo[0] * f) >> 8, (halo[1] * f) >> 8,
          (halo[2] * f) >> 8, 160, 560);
    }
  }
  // the top electrode, a ring
  {
    const int32_t L = ((flash * 200) >> 8) + (cor >> 2);
    const int32_t r2o = (TR + 1) * (TR + 1) * 256, r2i = (TR - 2) * (TR - 2) * 256;
    for (int32_t yy = TY - TR - 2; yy <= TY + TR + 2; yy++)
      for (int32_t xx = TX - TR - 2; xx <= TX + TR + 2; xx++) {
        const int32_t dx = (xx << 4) + 8 - (TX << 4) - 8, dy = (yy << 4) + 8 - (TY << 4) - 8;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 > r2o || d2 < r2i) continue;
        const int32_t sh = 150 + ((-dx - dy) >> 1);
        const int32_t k = (sh < 50 ? 50 : sh) + L;
        setPx(xx, yy, (86 * k) >> 8, (90 * k) >> 8, (108 * k) >> 8);
      }
  }
  // the corona's brushes
  for (int32_t i = 0; i < NST; i++) {
    const int32_t n = BL[i];
    if (n < 2) continue;
    const int32_t w = (cor * (140 + rndPix(i))) >> 8;
    const int32_t b = i * NSP;
    for (int32_t p = 1; p < n; p++) {
      const int32_t f = (w * (n - p)) / n;
      seg(BX[b + p - 1], BY[b + p - 1], BX[b + p], BY[b + p], (halo[0] * f) >> 8, (halo[1] * f) >> 8, (halo[2] * f) >> 8, 420);
    }
  }
  // hot metal
  for (int32_t i = 0; i < NFL; i++) {
    const int32_t T = MT[i];
    if (T <= 0) continue;
    const int32_t t = T > 256 ? 256 : T;
    const int32_t w = (t * t) >> 8;
    splat(MX[i], MY[i], w, ((90 + ((t * 150) >> 8)) * w) >> 8, t > 220 ? ((t - 220) * 4 * w) >> 8 : 0);
  }
  // the bolt
  if (ph == 2 && bI > 0) {
    const bool fresh = bt <= 14;
    const int32_t cw = fresh ? 190 + ns * 10 : 120;
    const int32_t hw = fresh ? 600 + ns * 20 : 380;
    const int32_t* c0 = fresh ? core : hot;
    const int32_t* h0 = fresh ? halo : cold;
    arc(LX, LY, bn, (c0[0] * bI) >> 8, (c0[1] * bI) >> 8, (c0[2] * bI) >> 8, (h0[0] * bI) >> 8, (h0[1] * bI) >> 8, (h0[2] * bI) >> 8, cw, hw);
    if (fresh) {
      for (int32_t r = 0; r < nb; r++) {
        const int32_t f = (bI * 150) >> 8;
        arc(RX + r * NBP, RY + r * NBP, RN[r], (core[0] * f) >> 8, (core[1] * f) >> 8, (core[2] * f) >> 8, (halo[0] * f) >> 8,
            (halo[1] * f) >> 8, (halo[2] * f) >> 8, 110, 380);
      }
      if (fork && fn > 1) {
        const int32_t f = (bI * 200) >> 8;
        arc(FX, FY, fn, (core[0] * f) >> 8, (core[1] * f) >> 8, (core[2] * f) >> 8, (halo[0] * f) >> 8, (halo[1] * f) >> 8,
            (halo[2] * f) >> 8, 150, 480);
      }
    }
  }
  const uint8_t* p = FB;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}

}  // namespace MarxGenerator
