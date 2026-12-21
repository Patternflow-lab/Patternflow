// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Active Emulsion
// Author:  patternflow-lab
// Lineage: chemically active droplets that grow and divide, after Zwicker, Seyboldt, Weber, Hyman and Jülicher, "Growth and division of active droplets provides a model for protocells", Nature Physics 2017; Ostwald ripening; original, pattern round 606
// Twin:    incoming/pattern-study/patterns/active-emulsion.js (the JavaScript is the source of truth)
//
// The device's copy of Active Emulsion, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// drop's cubic falloff, the glint's falloff, the dye ramp and the fresh-fuel
// ring, and takes 81 KB from the heap there: the frame's field buffers (the
// strongest and second strongest drop at every LED, the glints, the hungry
// cores) and the microscope's profiles. Every other tick feeds and splits up
// to 120 drops, presses every pair that touches and spreads the fuel over 512
// cells, at twice the step. A frame stamps each drop's field once, twice while
// it splits or wobbles, and shades every LED from the two strongest drops at
// it. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ActiveEmulsion {
const char* NAME = "Active Emulsion";
const char* const KNOB_LABELS[4] = {"Turnover", "Crowd", "Tension", "Contrast"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t NMAX = 120;
constexpr int32_t GW = 16, GH = 32;
constexpr int32_t RF = 371;
constexpr int32_t T0 = 590;
constexpr int32_t FILM_LO = 472, FILM_HI = 991;
constexpr int32_t VMIN = 600;
constexpr int32_t MIX_T = 12;
constexpr int32_t FUEL1 = 379, FUEL2 = 676;
constexpr int32_t LAMP = 345;
constexpr int32_t DRIFT1 = 290, DRIFT2 = 437;
constexpr int32_t SUPPLY = 44;
constexpr int32_t TAKE = 28;
constexpr int32_t FLUX = 3600;
constexpr int32_t DECAY = 378;
constexpr int32_t CS0 = 1024, CSL = 1300000;
constexpr int32_t DYES[6][3] = {
    {0, 230, 170}, {30, 150, 255}, {150, 70, 255}, {255, 40, 190}, {255, 70, 50}, {255, 190, 20},
};
constexpr int32_t A_DIVT[3] = {150, 90, 48};
constexpr int32_t A_WA[3] = {120, 72, 36};
constexpr int32_t A_WFQ[3] = {520, 900, 1500};
constexpr int32_t A_WDC[3] = {252, 246, 236};
constexpr int32_t A_STIFF[3] = {30, 80, 150};
constexpr int32_t A_REACH[3] = {230, 248, 262};
constexpr int32_t A_MERGE[3] = {2, 20, 128};
constexpr int32_t A_SEP[3] = {400, 330, 296};

static int16_t SN[4097];
static int16_t KF[1025];
static int32_t KG[257];
static int16_t HM[256];
static int32_t PRING[97];
static uint8_t* RAMP = nullptr;  // 1024 * 3
static uint16_t* F1 = nullptr;   // W * H
static uint16_t* F2 = nullptr;   // W * H
static uint8_t* I1 = nullptr;    // W * H
static uint8_t* I2 = nullptr;    // W * H
static uint8_t* GLB = nullptr;   // W * H
static uint8_t* HB = nullptr;    // W * H
static int16_t* LB = nullptr;    // 1024
static int32_t* WRT = nullptr;   // 1024
static int32_t* WGT = nullptr;   // 1024
static int32_t* WBT = nullptr;   // 1024
static int32_t BG[3];
static bool tablesBuilt = false;

// the slide
static int32_t init = 0, accu = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t n = 0;
static int32_t X[NMAX], Y[NMAX], VX[NMAX], VY[NMAX], V[NMAX], R[NMAX], DYE[NMAX];
static int32_t P[NMAX], AX[NMAX], WA[NMAX], WP[NMAX], WX[NMAX];
static int32_t FT[NMAX], MT[NMAX], LK[NMAX], MAP[NMAX], SJ[NMAX], FR[NMAX];
static int32_t CA[GW * GH], CB2[GW * GH];
static int32_t* C = CA;
static int32_t* C2 = CB2;
static int32_t tt = 0, f1 = 0, f2 = 0, lamp = 0, d1 = 0, d2 = 0, ox = 0, oy = 0;
static int32_t pon = 0, px = 0, py = 0, pr = 0, pnext = 0;
static int32_t qnext = 0, qf = 0, qx = 0, qy = 0;
static int32_t lastMode = 9999;
static int32_t CR[NMAX + 1], CG[NMAX + 1], CBL[NMAX + 1];

float turnoverK = 0.0f, crowdK = 2.0f, tensionK = 0.0f, contrastK = 0.06f;  // where the Lab opens them

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8);
}

// floor(sqrt(n)), bit by bit
static uint32_t isqrt(uint64_t v) {
  uint64_t r = 0, b = (uint64_t)1 << 62;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return (uint32_t)r;
}

// floor(sqrt(n)) for n under 2^32, bit by bit
static inline uint32_t isqrt32(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

// floor division by a positive divisor, as the JavaScript's Math.floor
static inline int64_t fdiv(int64_t a, int64_t b) {
  int64_t q = a / b;
  if ((a % b) != 0 && a < 0) q--;
  return q;
}

static void tables() {
  if (tablesBuilt) return;
  if (!RAMP) RAMP = (uint8_t*)PFMem::alloc(1024 * 3);
  if (!F1) F1 = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!F2) F2 = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!I1) I1 = (uint8_t*)PFMem::alloc(W * H);
  if (!I2) I2 = (uint8_t*)PFMem::alloc(W * H);
  if (!GLB) GLB = (uint8_t*)PFMem::alloc(W * H);
  if (!HB) HB = (uint8_t*)PFMem::alloc(W * H);
  if (!LB) LB = (int16_t*)PFMem::alloc(1024 * sizeof(int16_t));
  if (!WRT) WRT = (int32_t*)PFMem::alloc(1024 * sizeof(int32_t));
  if (!WGT) WGT = (int32_t*)PFMem::alloc(1024 * sizeof(int32_t));
  if (!WBT) WBT = (int32_t*)PFMem::alloc(1024 * sizeof(int32_t));
  if (!RAMP || !F1 || !F2 || !I1 || !I2 || !GLB || !HB || !LB || !WRT || !WGT || !WBT) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  for (int32_t i = 0; i <= 1024; i++) {
    const int64_t a = 1024 - i;
    KF[i] = (int16_t)((a * a * a * 4096) / 1073741824);
  }
  for (int32_t i = 0; i < 256; i++) HM[i] = (int16_t)(256 - ((i * 210) >> 8));
  for (int32_t i = 0; i <= 256; i++) KG[i] = ((256 - i) * (256 - i)) >> 8;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t t = i * 5;
    int32_t k = t / 1023;
    if (k > 4) k = 4;
    const int32_t f = ((t - k * 1023) * 256) / 1023;
    for (int32_t c = 0; c < 3; c++) RAMP[i * 3 + c] = (uint8_t)(DYES[k][c] + (((DYES[k + 1][c] - DYES[k][c]) * f) >> 8));
  }
  for (int32_t i = 0; i <= 96; i++) PRING[i] = ((96 - i) * (96 - i) * 256) / 9216;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

// a drop's radius from its volume: r^2 = V / pi, both Q8
static inline int32_t radiusOf(int32_t v) {
  const int64_t a = ((int64_t)v * 20861) / 256;
  return a < 4294967296LL ? (int32_t)isqrt32((uint32_t)a) : (int32_t)isqrt((uint64_t)a);
}

static inline int32_t wrapX(int32_t d) { return ((d + 8192) & 16383) - 8192; }
static inline int32_t wrapY(int32_t d) { return ((d + 16384) & 32767) - 16384; }

static int32_t addDrop(int32_t x, int32_t y, int32_t v, int32_t dye) {
  if (n >= NMAX) return -1;
  const int32_t i = n++;
  X[i] = x & 16383;
  Y[i] = y & 32767;
  VX[i] = 0;
  VY[i] = 0;
  V[i] = v;
  R[i] = radiusOf(v);
  DYE[i] = dye < 0 ? 0 : dye > 1023 ? 1023 : dye;
  P[i] = 0;
  AX[i] = 0;
  WA[i] = 0;
  WP[i] = 0;
  WX[i] = 0;
  FT[i] = -1;
  MT[i] = 0;
  LK[i] = 0;
  SJ[i] = 228 + rndi(57);
  FR[i] = 0;
  return i;
}

static inline int32_t splitRadius(int32_t tb) { return 2432 - ((tb * 1408) >> 8); }
static inline int32_t anchorDye(int32_t k) { return (k * 1023) / 5; }

static int32_t dyeNear(int32_t x, int32_t y) {
  int32_t best = 409600, dye = -1;
  for (int32_t j = 0; j < n; j++) {
    if (FT[j] >= 0) continue;
    const int32_t dx = wrapX(X[j] - x) >> 4, dy = wrapY(Y[j] - y) >> 4;
    const int32_t dd = dx * dx + dy * dy;
    if (dd < best) {
      best = dd;
      dye = DYE[j];
    }
  }
  if (dye < 0) return anchorDye(rndi(6));
  return dye + rndi(25) - 12;
}

static void seed() {
  const int32_t nd = 10 + rndi(6);
  const int32_t a0 = rndi(6);
  int32_t cx[3], cy[3];
  for (int32_t j = 0; j < 3; j++) {
    cx[j] = (int32_t)(rnd() & 16383);
    cy[j] = (int32_t)((j * 10923 + (int32_t)(rnd() & 4095)) & 32767);
  }
  for (int32_t i = 0; i < nd; i++) {
    const int32_t j = i % 3;
    const int32_t r = 768 + rndi(768);
    const int32_t v = (r * r) / 81 + 1;
    const int32_t x = (cx[j] + (int32_t)(rnd() & 4095) - 2048) & 16383;
    const int32_t y = (cy[j] + (int32_t)(rnd() & 8191) - 4096) & 32767;
    const int32_t dye = anchorDye((a0 + 2 * j) % 6) + rndi(61) - 30;
    addDrop(x, y, v, dye);
  }
}

static void pipette() {
  const int32_t x = (int32_t)(rnd() & 16383);
  const int32_t y = (int32_t)(rnd() & 32767);
  int32_t cnt[6] = {0, 0, 0, 0, 0, 0};
  for (int32_t j = 0; j < n; j++) cnt[(DYE[j] * 5 + 511) / 1023]++;
  const int32_t k0 = rndi(6);
  int32_t kb = k0;
  for (int32_t k = 1; k < 6; k++)
    if (cnt[(k0 + k) % 6] < cnt[kb]) kb = (k0 + k) % 6;
  const int32_t dye = anchorDye(kb);
  const int32_t kk = 4 + rndi(3);
  for (int32_t i = 0; i < kk; i++) {
    const int32_t a = (int32_t)(rnd() & 65535);
    const int32_t d = 768 + rndi(2560);
    const int32_t r = 896 + rndi(384);
    const int32_t dd = dye + rndi(33) - 16;
    addDrop(x + ((cosQ(a) * d) >> 14), y + ((sinQ(a) * d) >> 14), (r * r) / 81 + 1, dd);
  }
  qf = 40;
  qx = x;
  qy = y;
  const int32_t gx = x >> 10, gy = y >> 10;
  const int32_t tb = (k1 + 256) >> 1;
  for (int32_t yy = -2; yy <= 2; yy++) {
    for (int32_t xx = -2; xx <= 2; xx++) {
      const int32_t o = ((gy + yy) & (GH - 1)) * GW + ((gx + xx) & (GW - 1));
      C[o] += ((4096 - C[o]) * tb) >> 8;
    }
  }
}

static void tick() {
  tt++;
  const int32_t tb = (k1 + 256) >> 1;
  const int32_t v3 = k3;
  f1 = (f1 + FUEL1) & 65535;
  f2 = (f2 + FUEL2) & 65535;
  lamp = (lamp + LAMP) & 65535;
  d1 = (d1 + DRIFT1) & 65535;
  d2 = (d2 + DRIFT2) & 65535;
  ox = (ox + ((cosQ(d1) * 3 + sinQ(d2) * 2) >> 11)) & 262143;
  oy = (oy + ((sinQ(d1) * 3 + cosQ(d2) * 2) >> 11)) & 524287;
  const int32_t fuel = 256 + ((sinQ(f1) * 70 + sinQ(f2) * 40) >> 14);
  const int32_t T = (tb * fuel) >> 8;
  const int32_t rsplit = splitRadius(tb);
  const int32_t divT = at3(A_DIVT, v3);
  const int32_t wa0 = at3(A_WA, v3);
  const int32_t wfq = at3(A_WFQ, v3);
  const int32_t wdc = at3(A_WDC, v3);
  const int32_t stiff = at3(A_STIFF, v3);
  const int32_t reach = at3(A_REACH, v3);
  const int32_t pmerge = at3(A_MERGE, v3);
  const int32_t phi = 48 + ((k2 * 36) >> 8);
  if ((tt & 1) == 0) {
    const int32_t sp = (T * SUPPLY * phi) >> 14;
    for (int32_t q = 0; q < GW * GH; q++) C[q] += (sp * (4096 - C[q])) >> 12;
    for (int32_t q = 0; q < GW * GH; q++) C2[q] = C[q];
    for (int32_t y = 0; y < GH; y++) {
      const int32_t dn = ((y + 1) & (GH - 1)) * GW, me = y * GW;
      for (int32_t x = 0; x < GW; x++) {
        const int32_t r = (x + 1) & (GW - 1), c0 = C[me + x];
        const int32_t fx = ((c0 - C[me + r]) * 60) >> 8, fy = ((c0 - C[dn + x]) * 60) >> 8;
        C2[me + x] -= fx + fy;
        C2[me + r] += fx;
        C2[dn + x] += fy;
      }
    }
    int32_t* t = C;
    C = C2;
    C2 = t;
  }
  if (pon) {
    pr += 90;
    if (pr > 20480) {
      pon = 0;
      pnext = 2700 + rndi(3900);
    }
  } else if (--pnext <= 0) {
    pon = 1;
    px = (int32_t)(rnd() & 16383);
    py = (int32_t)(rnd() & 32767);
    pr = 0;
  }
  if (--qnext <= 0) {
    pipette();
    qnext = 1800 + rndi(2400);
  }
  if (qf > 0) qf--;

  const int32_t pa = pr > 1536 ? (pr - 1536) >> 4 : 0, pb = (pr + 1536) >> 4;
  const int32_t plo = pa * pa, phi2 = pb * pb;
  const int32_t n0 = n;
  for (int32_t i = 0; i < n0; i++) {
    if (FT[i] >= 0) continue;
    const int32_t r = R[i];
    const int32_t Ti = tb;
    int32_t rsi = (rsplit * SJ[i]) >> 8;
    if (pon) {
      const int32_t dx = wrapX(X[i] - px) >> 4, dy = wrapY(Y[i] - py) >> 4, dd = dx * dx + dy * dy;
      if (dd > plo && dd < phi2) rsi = (rsi * 204) >> 8;
    }
    if ((tt & 1) == 0 && P[i] == 0) {
    const int32_t gx = (X[i] >> 10) & (GW - 1), gy = (Y[i] >> 10) & (GH - 1);
    int32_t csum = 0;
    for (int32_t yy = -1; yy <= 1; yy++) {
      const int32_t rowc = ((gy + yy) & (GH - 1)) * GW;
      for (int32_t xx = -1; xx <= 1; xx++) csum += C[rowc + ((gx + xx) & (GW - 1))];
    }
    const int32_t c = (csum * 455) >> 12;
    const int32_t cs = CS0 + CSL / (r > 128 ? r : 128);
    const int32_t flux = (((FLUX * (c - cs)) >> 12) * r) >> 11;
    const int32_t g = flux - ((((DECAY * V[i]) >> 16) * Ti) >> 6);
    {
      V[i] += g;
      const int32_t fr = FR[i] + flux * TAKE, dc = fr >> 8;
      FR[i] = fr - (dc << 8);
      if (dc != 0) {
        for (int32_t yy = -1; yy <= 1; yy++) {
          const int32_t rowc = ((gy + yy) & (GH - 1)) * GW;
          for (int32_t xx = -1; xx <= 1; xx++) C[rowc + ((gx + xx) & (GW - 1))] -= dc;
        }
      }
    }
    if (V[i] < 1) V[i] = 1;
    R[i] = radiusOf(V[i]);
    }
    if (P[i] == 0 && Ti > 0 && R[i] > rsi && LK[i] == 0 && n < NMAX) {
      P[i] = 1;
      AX[i] = (int32_t)(rnd() & 65535);
    }
    if (P[i] > 0) {
      P[i] += 4096 / divT;
      if (P[i] >= 4096) {
        const int32_t half = (V[i] * (216 + rndi(81))) >> 9;
        const int32_t rc = radiusOf(half);
        const int32_t sep = (rc * at3(A_SEP, v3)) >> 8;
        const int32_t ca = cosQ(AX[i]), sa = sinQ(AX[i]);
        const int32_t ex = (ca * sep) >> 14, ey = (sa * sep) >> 14;
        const int32_t kx = (ca * 40) >> 14, ky = (sa * 40) >> 14;
        const int32_t dd = DYE[i] + rndi(41) - 20;
        const int32_t j = addDrop(X[i] + ex, Y[i] + ey, V[i] - half, dd);
        V[i] = half;
        R[i] = rc;
        X[i] = (X[i] - ex) & 16383;
        Y[i] = (Y[i] - ey) & 32767;
        VX[i] -= kx;
        VY[i] -= ky;
        P[i] = 0;
        WA[i] = wa0;
        WX[i] = AX[i];
        WP[i] = 16384;
        if (j >= 0) {
          VX[j] = kx;
          VY[j] = ky;
          WA[j] = wa0;
          WX[j] = AX[i];
          WP[j] = 16384;
        }
      }
    }
    if (WA[i] > 0) {
      WP[i] = (WP[i] + wfq) & 65535;
      WA[i] = (WA[i] * wdc) >> 8;
    }
    const int32_t kick = 1536 / ((r >> 4) + 24);
    VX[i] += ((((int32_t)(rnd() >> 16) & 255) - 128) * kick) >> 9;
    VY[i] += ((((int32_t)(rnd() >> 16) & 255) - 128) * kick) >> 9;
  }

  for (int32_t i = 0; i < ((tt & 1) ? n : 0); i++) {
    if (FT[i] >= 0) continue;
    for (int32_t j = i + 1; j < n; j++) {
      if (FT[j] >= 0) continue;
      const int32_t dx = wrapX(X[j] - X[i]), dy = wrapY(Y[j] - Y[i]);
      const int32_t rr = ((R[i] + R[j]) * reach) >> 8;
      if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
      const int32_t qx2 = dx >> 4, qy2 = dy >> 4;
      const int32_t dd2 = qx2 * qx2 + qy2 * qy2, rq = rr >> 4;
      if (dd2 >= rq * rq) continue;
      const int32_t d = (int32_t)isqrt32((uint32_t)dd2) + 1;
      const int32_t push = (((rq - d) << 4) * stiff) >> 7;
      const int32_t fx = (int32_t)fdiv((int64_t)qx2 * push, d) >> 3, fy = (int32_t)fdiv((int64_t)qy2 * push, d) >> 3;
      const int32_t wi = (int32_t)(((int64_t)V[j] * 256) / ((int64_t)V[i] + V[j]));
      VX[i] -= (fx * wi) >> 8;
      VY[i] -= (fy * wi) >> 8;
      VX[j] += (fx * (256 - wi)) >> 8;
      VY[j] += (fy * (256 - wi)) >> 8;
      const int32_t deep = ((R[i] + R[j]) * 212) >> 12;
      if (d < deep && P[i] == 0 && P[j] == 0 && LK[i] == 0 && LK[j] == 0 && rndi(1024) < pmerge) {
        const int32_t big = V[i] >= V[j] ? i : j, sm = big == i ? j : i;
        FT[sm] = big;
        MT[sm] = MIX_T;
        LK[big]++;
        if (sm == i) break;
      }
    }
  }

  for (int32_t i = 0; i < n; i++) {
    const int32_t b = FT[i];
    if (b < 0) continue;
    const int32_t dv = V[i] / MT[i];
    const int32_t vb = V[b] + dv;
    V[b] = vb;
    V[i] -= dv;
    R[b] = radiusOf(vb);
    R[i] = radiusOf(V[i] > 1 ? V[i] : 1);
    X[i] = (X[i] + (int32_t)fdiv(wrapX(X[b] - X[i]), 3)) & 16383;
    Y[i] = (Y[i] + (int32_t)fdiv(wrapY(Y[b] - Y[i]), 3)) & 32767;
    if (--MT[i] <= 0) {
      V[i] = 0;
      LK[b]--;
      WA[b] = wa0;
      WX[b] = (int32_t)(rnd() & 65535);
      WP[b] = 0;
    }
  }

  for (int32_t i = 0; i < n; i++) {
    VX[i] = (VX[i] * 222) >> 8;
    VY[i] = (VY[i] * 222) >> 8;
    X[i] = (X[i] + VX[i]) & 16383;
    Y[i] = (Y[i] + VY[i]) & 32767;
  }

  int32_t m = 0;
  for (int32_t i = 0; i < n; i++) {
    const bool gone = FT[i] < 0 ? (V[i] < VMIN && P[i] == 0 && LK[i] == 0) : V[i] == 0;
    MAP[i] = gone ? -1 : m;
    if (!gone) m++;
  }
  if (m < n) {
    for (int32_t i = 0; i < n; i++) {
      const int32_t k = MAP[i];
      if (k < 0 || k == i) continue;
      X[k] = X[i];
      Y[k] = Y[i];
      VX[k] = VX[i];
      VY[k] = VY[i];
      V[k] = V[i];
      R[k] = R[i];
      DYE[k] = DYE[i];
      P[k] = P[i];
      AX[k] = AX[i];
      WA[k] = WA[i];
      WP[k] = WP[i];
      WX[k] = WX[i];
      FT[k] = FT[i];
      MT[k] = MT[i];
      LK[k] = LK[i];
      SJ[k] = SJ[i];
      FR[k] = FR[i];
    }
    n = m;
    for (int32_t i = 0; i < n; i++)
      if (FT[i] >= 0) FT[i] = MAP[FT[i]];
  }

  if (pon) {
    const int32_t pa2 = pr > 1536 ? (pr - 1536) >> 4 : 0, pb2 = (pr + 1536) >> 4;
    const int32_t plo2 = pa2 * pa2, phi22 = pb2 * pb2;
    for (int32_t q = 0; q < GW * GH; q++) {
      const int32_t dx = wrapX(((q & (GW - 1)) << 10) + 512 - px) >> 4, dy = wrapY(((q >> 4) << 10) + 512 - py) >> 4;
      const int32_t dd = dx * dx + dy * dy;
      if (dd > plo2 && dd < phi22) C[q] += ((4096 - C[q]) * tb) >> 11;
    }
  }
  if (n < NMAX - 8) {
    const int32_t q = rndi(GW * GH), cq = C[q];
    if (cq > 2900 && rndi(4096) < (((cq - 2900) * T) >> 7)) {
      const int32_t x = ((q & (GW - 1)) << 10) + rndi(1024);
      const int32_t y = ((q >> 4) << 10) + rndi(1024);
      bool fre = true;
      for (int32_t j = 0; j < n; j++) {
        const int32_t dx = wrapX(X[j] - x) >> 4, dy = wrapY(Y[j] - y) >> 4, rq = (R[j] + 768) >> 4;
        if (dx * dx + dy * dy < rq * rq) {
          fre = false;
          break;
        }
      }
      if (fre) {
        const int32_t r = 320 + rndi(256);
        const int32_t v = (r * r) / 81 + 1;
        const int32_t dye = dyeNear(x, y);
        addDrop(x, y, v, dye);
        const int32_t dc = (v * TAKE) >> 8, gx = q & (GW - 1), gy = q >> 4;
        for (int32_t yy = -1; yy <= 1; yy++) {
          const int32_t rowc = ((gy + yy) & (GH - 1)) * GW;
          for (int32_t xx = -1; xx <= 1; xx++) {
            const int32_t o = rowc + ((gx + xx) & (GW - 1));
            C[o] = C[o] > dc ? C[o] - dc : 0;
          }
        }
      }
    }
  }
}

void setup() { tables(); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &turnoverK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crowdK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tensionK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &contrastK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(turnoverK, -256, 256);
  k2 = knob256(crowdK, 0, 1024);
  k3 = knob256(tensionK, -256, 256);
  k4 = knob256(contrastK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    f1 = (int32_t)(rnd() & 65535);
    f2 = (int32_t)(rnd() & 65535);
    lamp = (int32_t)(rnd() & 65535);
    d1 = (int32_t)(rnd() & 65535);
    d2 = (int32_t)(rnd() & 65535);
    pnext = 3000 + rndi(2400);
    qnext = 2400 + rndi(3600);
    for (int32_t q = 0; q < GW * GH; q++) C[q] = 2000;
    seed();
    // the slide has been under the lamp a while when the panel opens
    for (int32_t t = 0; t < 2400; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// the three ways of looking, blended by Contrast (v Q8, -256..256)
static void profiles(int32_t v) {
  const int32_t wd = v < 0 ? -v : 0, wp = v > 0 ? v : 0, wf = 256 - wd - wp;
  BG[0] = (4 * wf + 1 * wd + 50 * wp) >> 8;
  BG[1] = (6 * wf + 1 * wd + 60 * wp) >> 8;
  BG[2] = (12 * wf + 3 * wd + 70 * wp) >> 8;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t q = (i * 8 * 256) / T0;
    int32_t fb = 0, fw = 0;
    if (q >= 256) {
      int32_t dp = ((q - 256) * 256) / 154;
      if (dp > 256) dp = 256;
      fb = 150 + ((70 * (256 - dp)) >> 8);
      if (q < 420) fb += (104 * (420 - q) * (420 - q)) / 26896;
    } else
      fb = (((q * q) >> 8) * q * 56) >> 16;
    int32_t db = 0, dw = 0;
    {
      const int32_t e = q - 300;
      const int32_t w = e < 0 ? 150 : 440, ae = e < 0 ? -e : e;
      if (ae < w) {
        const int32_t k = ((w - ae) * (w - ae) * 256) / (w * w);
        db = (k * 240) >> 8;
        dw = (k * 60) >> 8;
      }
      if (q >= 256) db += 32;
    }
    int32_t pb = 0, pw = 0, pg = 256;
    if (q >= 256) {
      pg = 40;
      pb = 84;
    } else if (q > 50) {
      const int32_t e = q - 200;
      const int32_t w = e < 0 ? 150 : 56, ae = e < 0 ? -e : e;
      if (ae < w) {
        const int32_t k = ((w - ae) * (w - ae) * 256) / (w * w);
        pw = (k * 210) >> 8;
        pg = 256 - ((k * 60) >> 8);
      }
    }
    LB[i] = (int16_t)((fb * wf + db * wd + pb * wp) >> 8);
    const int32_t lw = (fw * wf + dw * wd + pw * wp) >> 8, lg = (256 * wf + 256 * wd + pg * wp) >> 8;
    WRT[i] = 255 * lw + BG[0] * lg;
    WGT[i] = 255 * lw + BG[1] * lg;
    WBT[i] = 255 * lw + BG[2] * lg;
  }
}

// one lobe of drop id into the buffers: its field out to reach Rq (Q4), at amp (Q8)
static void lobe(int32_t id, int32_t cx, int32_t cy, int32_t Rq, int32_t amp) {
  const int32_t R2 = Rq * Rq;
  if (R2 < 64) return;
  const int32_t inv = 1073741824 / R2;
  const int32_t Rc = (Rq * 838) >> 10, R2c = Rc * Rc;
  const int32_t y0 = (cy - Rc) >> 4, y1 = (cy + Rc) >> 4;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << 4) + 8 - cy, dy2 = dy * dy;
    if (dy2 >= R2c) continue;
    const int32_t row = (y & 127) << 6;
    const int32_t xs = (cx - Rc) >> 4, xe = (cx + Rc) >> 4;
    for (int32_t x = xs; x <= xe; x++) {
      const int32_t dx = (x << 4) + 8 - cx, dd = dx * dx + dy2;
      if (dd >= R2c) continue;
      const int32_t kf = KF[(uint32_t)(dd * inv) >> 20];
      const int32_t k = amp == 256 ? kf : (kf * amp) >> 8;
      const int32_t o = row + (x & 63);
      if (F1[o] == 0) {
        F1[o] = (uint16_t)k;
        I1[o] = (uint8_t)id;
        F2[o] = 0;
        GLB[o] = 0;
        HB[o] = 0;
        continue;
      }
      const int32_t i1 = I1[o];
      if (i1 == id)
        F1[o] = (uint16_t)(F1[o] + k);
      else if (I2[o] == id) {
        const int32_t v = F2[o] + k;
        if (v > F1[o]) {
          F2[o] = F1[o];
          I2[o] = (uint8_t)i1;
          F1[o] = (uint16_t)v;
          I1[o] = (uint8_t)id;
        } else
          F2[o] = (uint16_t)v;
      } else if (k > F1[o]) {
        F2[o] = F1[o];
        I2[o] = (uint8_t)i1;
        F1[o] = (uint16_t)k;
        I1[o] = (uint8_t)id;
      } else if (k > F2[o]) {
        F2[o] = (uint16_t)k;
        I2[o] = (uint8_t)id;
      }
    }
  }
}

// a glint: the lamp focused by a drop, out to Rq (Q4)
static void glint(int32_t cx, int32_t cy, int32_t Rq, int32_t amp) {
  const int32_t R2 = Rq * Rq;
  if (R2 < 64) return;
  const int32_t inv = 1073741824 / R2;
  const int32_t y0 = (cy - Rq) >> 4, y1 = (cy + Rq) >> 4;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << 4) + 8 - cy, dy2 = dy * dy;
    if (dy2 >= R2) continue;
    const int32_t row = (y & 127) << 6;
    const int32_t xs = (cx - Rq) >> 4, xe = (cx + Rq) >> 4;
    for (int32_t x = xs; x <= xe; x++) {
      const int32_t dx = (x << 4) + 8 - cx, dd = dx * dx + dy2;
      if (dd >= R2) continue;
      const int32_t k = (KG[(uint32_t)(dd * inv) >> 22] * amp) >> 8;
      const int32_t o = row + (x & 63);
      if (k > GLB[o]) GLB[o] = (uint8_t)k;
    }
  }
}

// the dim core of a hungry drop, out to Rq (Q4), at depth h (Q8)
static void hunger(int32_t cx, int32_t cy, int32_t Rq, int32_t h) {
  const int32_t R2 = Rq * Rq;
  if (R2 < 64) return;
  const int32_t inv = 1073741824 / R2;
  const int32_t y0 = (cy - Rq) >> 4, y1 = (cy + Rq) >> 4;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << 4) + 8 - cy, dy2 = dy * dy;
    if (dy2 >= R2) continue;
    const int32_t row = (y & 127) << 6;
    const int32_t xs = (cx - Rq) >> 4, xe = (cx + Rq) >> 4;
    for (int32_t x = xs; x <= xe; x++) {
      const int32_t dx = (x << 4) + 8 - cx, dd = dx * dx + dy2;
      if (dd >= R2) continue;
      int32_t k = (KG[(uint32_t)(dd * inv) >> 22] * h) >> 8;
      if (k > 255) k = 255;
      const int32_t o = row + (x & 63);
      if (k > HB[o]) HB[o] = (uint8_t)k;
    }
  }
}

// the frame's ring and flash, set by draw() for shadeRow()
static int32_t sPcx = 0, sPr2 = 0, sPband = 0, sPinv = 0, sQcx = 0, sQa = 0;

// one row of LEDs from the field buffers
template <bool RING, bool FLASH>
static void shadeRow(int32_t y, int32_t pdy, int32_t qdy) {
  const int32_t row = y << 6;
  const int32_t bgr = BG[0], bgg = BG[1], bgb = BG[2];
  for (int32_t x = 0; x < W; x++) {
    const int32_t o = row + x;
    const int32_t f = F1[o];
    int32_t r = bgr, g = bgg, b = bgb;
    if (f >= 24) {
      int32_t k = f >> 3;
      if (k > 1023) k = 1023;
      const int32_t id = I1[o];
      int32_t lb = (LB[k] * HM[HB[o]]) >> 8;
      if (F2[o] > FILM_LO && f < FILM_HI) lb = (lb * 90) >> 8;
      r = (CR[id] * lb + WRT[k]) >> 8;
      g = (CG[id] * lb + WGT[k]) >> 8;
      b = (CBL[id] * lb + WBT[k]) >> 8;
      const int32_t gl = GLB[o];
      if (gl && f >= T0) {
        r += (gl * 250) >> 8;
        g += (gl * 244) >> 8;
        b += (gl * 226) >> 8;
      }
    }
    if (RING) {
      const int32_t dx = ((((x << 4) + 8 - sPcx) + 512) & 1023) - 512;
      const int32_t dd = dx * dx + pdy * pdy;
      int32_t e = dd - sPr2;
      if (e < 0) e = -e;
      if (e < sPband) {
        const int32_t w = PRING[(e * sPinv) >> 20];
        r += (w * 18) >> 8;
        g += (w * 30) >> 8;
        b += (w * 34) >> 8;
      }
    }
    if (FLASH) {
      const int32_t dx = ((((x << 4) + 8 - sQcx) + 512) & 1023) - 512;
      const int32_t dd = dx * dx + qdy * qdy;
      if (dd < 65536) {
        const int32_t w = ((65536 - dd) * sQa) >> 16;
        r += w >> 1;
        g += w >> 1;
        b += w >> 1;
      }
    }
    PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  if (k4 != lastMode) {
    profiles(k4);
    lastMode = k4;
  }
  memset(F1, 0, W * H * sizeof(uint16_t));
  const int32_t v = k4;
  const int32_t wd = v < 0 ? -v : 0, wp = v > 0 ? v : 0, wf = 256 - wd - wp;
  const int32_t gs = (40 * wf + 70 * wd + 40 * wp) >> 8;
  const int32_t lc = cosQ(lamp), ls = sinQ(lamp);
  for (int32_t i = 0; i < n; i++) {
    const int32_t id = FT[i] >= 0 ? FT[i] : i;
    const int32_t cx = ((X[i] >> 4) + (ox >> 8)) & 1023, cy = ((Y[i] >> 4) + (oy >> 8)) & 2047;
    const int32_t r = R[i] >> 4;
    const int32_t Rq = (r * RF) >> 8;
    const int32_t gx = (lc * r * 6) >> 18, gy = (ls * r * 6) >> 18;
    if (P[i] > 0) {
      int32_t p = P[i] >> 4;
      p = (p * p * (768 - 2 * p)) >> 16;
      const int32_t rc = radiusOf(V[i] >> 1) >> 4;
      const int32_t Rl = Rq + (((((rc * RF) >> 8) - Rq) * p) >> 8);
      const int32_t sep = (((rc * at3(A_SEP, k3)) >> 8) * p) >> 8;
      const int32_t ex = (cosQ(AX[i]) * sep) >> 14, ey = (sinQ(AX[i]) * sep) >> 14;
      const int32_t amp = 128 + (p >> 1);
      lobe(id, cx + ex, cy + ey, Rl, amp);
      lobe(id, cx - ex, cy - ey, Rl, amp);
      const int32_t gr = (rc * 9) >> 4;
      const int32_t gx2 = (lc * rc * 6) >> 18, gy2 = (ls * rc * 6) >> 18;
      glint(cx + ex - gx2, cy + ey - gy2, gr, gs);
      glint(cx - ex - gx2, cy - ey - gy2, gr, gs);
    } else {
      const int32_t wo = WA[i] ? ((((WA[i] * r) >> 8) * sinQ(WP[i])) >> 14) : 0;
      if (wo > 4 || wo < -4) {
        const int32_t ex = (cosQ(WX[i]) * wo) >> 14, ey = (sinQ(WX[i]) * wo) >> 14;
        lobe(id, cx + ex, cy + ey, Rq, 128);
        lobe(id, cx - ex, cy - ey, Rq, 128);
      } else
        lobe(id, cx, cy, Rq, 256);
      if (FT[i] < 0) glint(cx - gx, cy - gy, (r * 9) >> 4, gs);
    }
  }
  const int32_t rsplit = splitRadius((k1 + 256) >> 1);
  for (int32_t i = 0; i < n; i++) {
    if (FT[i] >= 0) continue;
    const int32_t rsi = (rsplit * SJ[i]) >> 8, r0 = (rsi * 154) >> 8;
    int32_t h = P[i] > 0 ? 256 : R[i] > r0 ? ((R[i] - r0) * 256) / (rsi - r0) : 0;
    if (h <= 0) continue;
    if (h > 256) h = 256;
    const int32_t cx = ((X[i] >> 4) + (ox >> 8)) & 1023, cy = ((Y[i] >> 4) + (oy >> 8)) & 2047;
    hunger(cx, cy, (R[i] * 3) >> 6, h);
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t d = DYE[i] * 3;
    CR[i] = RAMP[d];
    CG[i] = RAMP[d + 1];
    CBL[i] = RAMP[d + 2];
  }
  const int32_t prq = pr >> 4;
  sPcx = ((px >> 4) + (ox >> 8)) & 1023;
  const int32_t pcy = ((py >> 4) + (oy >> 8)) & 2047;
  sPr2 = prq * prq;
  sPband = prq * 192;
  sPinv = prq > 0 ? 1048576 / (2 * prq) : 0;
  sQcx = ((qx >> 4) + (ox >> 8)) & 1023;
  const int32_t qcy = ((qy >> 4) + (oy >> 8)) & 2047;
  sQa = qf > 0 ? qf * 3 : 0;
  for (int32_t y = 0; y < H; y++) {
    const int32_t pdy = ((((y << 4) + 8 - pcy) + 1024) & 2047) - 1024;
    const int32_t qdy = ((((y << 4) + 8 - qcy) + 1024) & 2047) - 1024;
    const bool ring = pon && pdy * pdy < sPr2 + sPband, flash = sQa && qdy * qdy < 65536;
    // most rows have neither the wave's ring nor the pipette's flash, and run the plain loop
    if (ring)
      flash ? shadeRow<true, true>(y, pdy, qdy) : shadeRow<true, false>(y, pdy, qdy);
    else
      flash ? shadeRow<false, true>(y, pdy, qdy) : shadeRow<false, false>(y, pdy, qdy);
  }
  PFCanvas::present();
}

}  // namespace ActiveEmulsion
