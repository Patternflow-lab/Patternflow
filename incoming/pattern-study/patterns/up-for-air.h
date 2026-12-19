// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Up for Air
// Author:  patternflow-lab
// Lineage: the dancing-raisins kitchen experiment; carbon dioxide bubbles nucleating on rough surfaces and growing by diffusion; the tea-leaf paradox of a stirred cup (Einstein 1926); original, pattern round 608
// Twin:    incoming/pattern-study/patterns/up-for-air.js (the JavaScript is the source of truth)
//
// The device's copy of Up for Air, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// wrinkle texture, the light by row and column and the bubbles' growth curve,
// and takes 136 KB from the heap there: the frame's three colour sums and its
// depth buffer, and the 400 free bubbles. A tick grows up to twelve bubbles on
// each of up to 24 raisins, moves the free bubbles and presses every pair of
// raisins that touch. A frame paints the glass and the soda once per LED, then
// each raisin's ellipse and its bubbles over it. No libm call runs after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace UpForAir {
const char* NAME = "Up for Air";
const char* const KNOB_LABELS[4] = {"Fizz", "Raisins", "Wrinkle", "Stir"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t NR = 24;
constexpr int32_t NS = 12;
constexpr int32_t NB = 400;
constexpr int32_t NG = 9;
constexpr int32_t AXIS = 32 << 8;
constexpr int32_t RG = 24 << 8;
constexpr int32_t RG2 = RG * RG;
constexpr int32_t YS0 = 26 << 8;
constexpr int32_t YB = 113 << 8;
constexpr int32_t RIM = 8;
constexpr int32_t BOX = 121;
constexpr int32_t OMAX = 620;
constexpr int32_t COUNTS[5] = {3, 6, 10, 16, 24};
constexpr int32_t SIZE[3] = {300, 256, 216};
constexpr int32_t A_WA[3] = {12, 64, 140};
constexpr int32_t A_TA[3] = {60, 128, 190};
constexpr int32_t A_TR[3] = {150, 40, 0};
constexpr int32_t A_SK[3] = {80, 150, 210};
constexpr int32_t SODA[3] = {70, 196, 186};
constexpr int32_t SKIN[2][3] = {{46, 10, 34}, {120, 62, 14}};
constexpr int32_t RIMC[2][3] = {{170, 32, 52}, {255, 150, 40}};
constexpr int32_t A_FZ[3] = {40, 256, 660};
constexpr int32_t A_NS[3] = {3, 7, 12};
constexpr int32_t A_RD[3] = {6000, 4600, 3600};
constexpr int32_t A_NUC[3] = {70, 256, 560};
constexpr int32_t A_SHED[3] = {0, 3, 14};
constexpr int32_t A_SHEDV[3] = {0, 1, 3};

static int16_t SN[4097];
static uint8_t TEX[64 * 64];
static int32_t GR[64];
static int32_t LY[H];
static int32_t COLF[W], EX[W];
static int32_t WL[H];
static int32_t SHD[64];
static int32_t* FR = nullptr;  // W * H
static int32_t* FG = nullptr;  // W * H
static int32_t* FB = nullptr;  // W * H
static int8_t* ZB = nullptr;   // W * H
static int32_t* SH = nullptr;  // W * H
static int32_t* BX = nullptr;  // NB
static int32_t* BZ = nullptr;  // NB
static int32_t* BY = nullptr;  // NB
static int32_t* BR = nullptr;  // NB
static int32_t* BV = nullptr;  // NB
static int32_t ORD[NR];
static bool tablesBuilt = false;

// the glass
static int32_t init = 0, accu = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t n = 0;
static int32_t X[NR], Z[NR], Y[NR], VX[NR], VZ[NR], VY[NR], A[NR], VA[NR];
static int32_t AX[NR], AY[NR], M[NR], KD[NR], ON[NR], BOT[NR], TT[NR], GQ[NR], TOX[NR], TOY[NR];
static int32_t SA[NR * NS], SR[NR * NS];
static int32_t nb = 0;
static int32_t GX[NG], GZ[NG], GY[NG], GP[NG], GF[NG], GO[NG], GT[NG];
static int32_t FH[W], SP[W];
static int32_t C = 52000, om = 0, dp = 0;
static int32_t pour = 0, pourx = 0, pnext = 0;
static int32_t tt = 0;

float fizzK = 0.0f, raisinsK = 2.0f, wrinkleK = 0.0f, stirK = 0.06f;  // where the Lab opens them

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (((T[1] - T[0]) * (v + 256)) >> 8) : T[1] + (((T[2] - T[1]) * v) >> 8);
}

// floor(sqrt(n)) for n under 2^32, bit by bit
static inline int32_t isqrt(uint32_t v) {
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
  return (int32_t)r;
}

// a fixed generator for the tables, the same as the JavaScript's
static uint32_t trs = 0x9e3779b9u;
static inline uint32_t trnd() {
  uint32_t x = trs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  trs = x;
  return trs;
}

static void tables() {
  if (tablesBuilt) return;
  if (!FR) FR = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!FG) FG = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!FB) FB = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!ZB) ZB = (int8_t*)PFMem::alloc(W * H);
  if (!SH) SH = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!BX) BX = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
  if (!BZ) BZ = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
  if (!BY) BY = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
  if (!BR) BR = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
  if (!BV) BV = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
  if (!FR || !FG || !FB || !ZB || !SH || !BX || !BZ || !BY || !BR || !BV) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  // the wrinkles: noise blurred twice, with the colour sums as scratch
  {
    int32_t* a = FR;
    int32_t* b = FG;
    trs = 0x9e3779b9u;
    for (int32_t i = 0; i < 4096; i++) a[i] = (int32_t)(trnd() >> 24);
    for (int32_t pass = 0; pass < 2; pass++) {
      for (int32_t y = 0; y < 64; y++)
        for (int32_t x = 0; x < 64; x++) {
          int32_t sum = 0;
          for (int32_t dy = -1; dy <= 1; dy++)
            for (int32_t dx = -1; dx <= 1; dx++) sum += a[((y + dy) & 63) * 64 + ((x + dx) & 63)];
          b[y * 64 + x] = sum;
        }
      int32_t lo = 1 << 30, hi = 0;
      for (int32_t i = 0; i < 4096; i++) {
        if (b[i] < lo) lo = b[i];
        if (b[i] > hi) hi = b[i];
      }
      for (int32_t i = 0; i < 4096; i++) a[i] = ((b[i] - lo) * 255) / (hi - lo);
    }
    for (int32_t i = 0; i < 4096; i++) TEX[i] = (uint8_t)a[i];
  }
  for (int32_t i = 0; i < 64; i++) GR[i] = 600 / (i + 12);
  {
    int32_t v = 4096;
    for (int32_t y = BOX - 1; y >= 0; y--) {
      LY[y] = v >> 4;
      v = (v * 4050) / 4096;
    }
    for (int32_t y = BOX; y < H; y++) LY[y] = 256;
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t dx = (x << 8) + 128 - AXIS;
    const int32_t d = dx < 0 ? -dx : dx;
    COLF[x] = 256 - ((d >> 4) * (d >> 4) * 90) / ((RG >> 4) * (RG >> 4));
    if (COLF[x] < 120) COLF[x] = 120;
    EX[x] = d < RG ? isqrt((uint32_t)(RG2 - dx * dx)) >> 3 : 0;
  }
  {
    int32_t v = 4096;
    for (int32_t y = BOX - 1; y >= 0; y--) {
      WL[y] = 40 + ((v * 190) >> 16);
      v = (v * 3880) / 4096;
    }
    for (int32_t y = BOX; y < H; y++) WL[y] = 0;
  }
  {
    int32_t v = 256 << 8;
    for (int32_t k = 0; k < 64; k++) {
      SHD[k] = v >> 8;
      v = (v * 61) / 64;
    }
  }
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

void setup() { tables(); }

// a random place in the glass's disc, at most rmax from the axis, Q8
static void inDisc(int32_t rmax, int32_t* ox, int32_t* oz) {
  for (;;) {
    const int32_t x = rndi(2 * rmax + 1) - rmax;
    const int32_t z = rndi(2 * rmax + 1) - rmax;
    if (x * x + z * z <= rmax * rmax) {
      *ox = x;
      *oz = z;
      return;
    }
  }
}

// a place on the glass where bubbles start: four on the bottom, the rest on the wall
static void placeSite(int32_t g) {
  if (g < 4) {
    int32_t px, pz;
    inDisc(RG - 512, &px, &pz);
    GX[g] = px;
    GZ[g] = pz;
    GY[g] = YB - 64;
  } else {
    const int32_t a = (int32_t)(rnd() & 65535);
    GX[g] = (cosQ(a) * (RG - 96)) >> 14;
    GZ[g] = (sinQ(a) * (RG - 96)) >> 14;
    GY[g] = YS0 + 2560 + rndi(YB - YS0 - 4096);
  }
  GF[g] = 300 + rndi(400);
}

static void seedRaisins() {
  int32_t px, pz;
  for (int32_t i = 0; i < NR; i++) {
    AX[i] = 900 + rndi(360);
    AY[i] = 600 + rndi(200);
    M[i] = (((AX[i] * AY[i]) >> 8) * 60) >> 8;
    KD[i] = rndi(10) < 3 ? 1 : 0;
    GQ[i] = 130 + rndi(260);
    TOX[i] = rndi(64);
    TOY[i] = rndi(64);
    A[i] = (int32_t)(rnd() & 65535);
    for (int32_t k = 0; k < NS; k++) {
      SA[i * NS + k] = (int32_t)(rnd() & 65535);
      SR[i * NS + k] = 0;
    }
    inDisc(RG - 1536, &px, &pz);
    X[i] = px;
    Z[i] = pz;
    Y[i] = YB - AY[i];
    ON[i] = 0;
  }
  for (int32_t g = 0; g < NG; g++) {
    placeSite(g);
    GP[g] = (int32_t)(rnd() & 65535);
    GO[g] = 1;
    GT[g] = 240 + rndi(1800);
  }
}

// the surface's height at a squared distance from the axis (Q8 squared), Q8
static inline int32_t surfAt(int32_t r2) { return YS0 + (dp >> 1) - (dp * (r2 >> 8)) / (RG2 >> 8); }

static inline void addBubble(int32_t x, int32_t z, int32_t y, int32_t r, int32_t v) {
  if (nb >= NB) return;
  const int32_t b = nb++;
  BX[b] = x;
  BZ[b] = z;
  BY[b] = y;
  BR[b] = r;
  BV[b] = v;
}

static inline int32_t colOf(int32_t x) {
  const int32_t c = (AXIS + x) >> 8;
  return c < 8 ? 8 : c > 55 ? 55 : c;
}

static void tick() {
  tt++;
  const int32_t fz = at3(A_FZ, k1);
  const int32_t g = ((C >> 4) * fz) >> 12;
  const int32_t nsAct = at3(A_NS, k3);
  const int32_t RD = at3(A_RD, k3);
  const int32_t nuc = at3(A_NUC, k3);
  const int32_t shed = at3(A_SHED, k3), shedv = at3(A_SHEDV, k3);
  const int32_t sz = at3(SIZE, k3);
  const int32_t omT = (k4 * OMAX) >> 8;
  om += (omT - om) / 64;
  int32_t d = (om * om) >> 7;
  if (d > 3584) d = 3584;
  dp = d;
  const int32_t f2 = (om * om) >> 11;
  const int32_t cO = cosQ(om), sO = sinQ(om);
  const int32_t rom = (om * 3) >> 2;
  const int32_t cR = cosQ(rom), sR = sinQ(rom);

  C -= (C * 7) >> 16;
  if (pour > 0) {
    pour--;
    C += (65536 - C) >> 5;
    if (pour == 0) pnext = 6000 + rndi(7200);
  } else if (--pnext <= 0) {
    pour = 150 + rndi(90);
    pourx = (rndi(32) - 16) << 8;
  }

  int32_t ci = (k2 + 128) >> 8;
  ci = ci < 0 ? 0 : ci > 4 ? 4 : ci;
  const int32_t want = COUNTS[ci];
  while (n < want) {
    const int32_t i = n++;
    int32_t px, pz;
    inDisc(2560, &px, &pz);
    X[i] = px;
    Z[i] = pz;
    Y[i] = (RIM << 8) - 512;
    VX[i] = 0;
    VZ[i] = 0;
    VY[i] = 0;
    VA[i] = 0;
    BOT[i] = 0;
    ON[i] = 2;
    for (int32_t k = 0; k < NS; k++) SR[i * NS + k] = 0;
  }
  while (n > want) ON[--n] = 0;

  for (int32_t q = 0; q < NG; q++) {
    if (--GT[q] <= 0) {
      if (GO[q]) {
        GO[q] = 0;
        GT[q] = 240 + rndi(960);
      } else {
        placeSite(q);
        GO[q] = 1;
        GT[q] = 480 + rndi(1320);
      }
    }
    if (!GO[q]) continue;
    GP[q] += (g * GF[q]) >> 4;
    if (GP[q] >= 65536) {
      GP[q] -= 65536;
      const int32_t r = 500 + rndi(200);
      addBubble(GX[q], GZ[q], GY[q], r, 4);
    }
  }
  if (pour > 0) {
    for (int32_t k = 0; k < 3; k++) {
      const int32_t y = YS0 + 256 + rndi(6144 + (pour << 5));
      const int32_t x = pourx + rndi(1025) - 512;
      const int32_t z = rndi(1537) - 768;
      const int32_t r = 600 + rndi(2400);
      addBubble(x, z, y, r, 0);
    }
    const int32_t c = colOf(pourx);
    for (int32_t d = -12; d <= 12; d++) {
      const int32_t cc = c + d;
      if (cc >= 8 && cc < 56) FH[cc] += 24 - (d < 0 ? -d : d);
    }
    SP[c] = 255;
  }

  int32_t w = 0;
  for (int32_t b = 0; b < nb; b++) {
    int32_t x = BX[b], z = BZ[b];
    if (om != 0) {
      const int32_t nx = (x * cO - z * sO + 8192) >> 14, nz = (x * sO + z * cO + 8192) >> 14;
      x = nx - (nx * f2) / 65536;
      z = nz - (nz * f2) / 65536;
    }
    int32_t r = BR[b] + ((g * 3) >> 8);
    if (r > 6000) r = 6000;
    const int32_t vt = 56 + ((r * 6) >> 8);
    int32_t v = BV[b];
    v += (vt - v) >> 3;
    const int32_t y = BY[b] - v;
    const int32_t r2 = x * x + z * z;
    if (y <= surfAt(r2)) {
      const int32_t c = colOf(x);
      FH[c] += ((r >> 6) * (r >> 6)) >> 6;
      if (r > 2600) SP[c] = 200;
      continue;
    }
    BX[w] = x;
    BZ[w] = z;
    BY[w] = y;
    BR[w] = r;
    BV[w] = v;
    w++;
  }
  nb = w;

  for (int32_t i = 0; i < n; i++) {
    if (ON[i] == 2) {
      VY[i] += 24;
      Y[i] += VY[i];
      const int32_t ys = surfAt(X[i] * X[i] + Z[i] * Z[i]);
      if (Y[i] >= ys) {
        ON[i] = 1;
        VY[i] >>= 2;
        const int32_t c = colOf(X[i]);
        FH[c] += 200;
        SP[c] = 255;
        for (int32_t k = 0; k < 6; k++) {
          const int32_t bx = X[i] + rndi(1025) - 512;
          const int32_t by = Y[i] + rndi(1024);
          const int32_t br = 900 + rndi(1800);
          addBubble(bx, Z[i], by, br, 0);
        }
      }
      continue;
    }
    const int32_t ax = (AX[i] * sz) >> 8, ay = (AY[i] * sz) >> 8;
    const int32_t ca = cosQ(A[i]), sa = sinQ(A[i]);
    const int32_t r2 = X[i] * X[i] + Z[i] * Z[i];
    const int32_t ys = surfAt(r2);
    const bool atTop = Y[i] - ay <= ys + 64;
    if (atTop)
      TT[i] = 0;
    else if (TT[i] < 100000)
      TT[i]++;
    const int32_t vyi = VY[i] < 0 ? -VY[i] : VY[i];
    const bool fresh = BOT[i] || (TT[i] > 240 && (VY[i] < 0 || vyi < 6));
    int32_t V = 0, tq = 0;
    for (int32_t k = 0; k < NS; k++) {
      const int32_t o = i * NS + k;
      int32_t r = SR[o];
      if (k >= nsAct) {
        SR[o] = 0;
        continue;
      }
      const int32_t ex = (cosQ(SA[o]) * ax) >> 14, ey = (sinQ(SA[o]) * ay) >> 14;
      const int32_t wx = (ex * ca - ey * sa) >> 14, wy = (ex * sa + ey * ca) >> 14;
      if (r == 0) {
        if (fresh && rndi(65536) < ((((g * GQ[i]) >> 8) * nuc) >> 6)) r = 300;
      } else {
        if (fresh) r += (((g * GQ[i]) >> 8) * GR[r >> 8]) >> 8;
        if (atTop && wy < (ay >> 2) && rndi(6) == 0) {
          const int32_t c = colOf(X[i] + wx);
          SP[c] = 160 + (r >> 6);
          FH[c] += r >> 6;
          r = 0;
        } else if (r >= RD) {
          r = RD;
          const int32_t vy = VY[i] < 0 ? -VY[i] : VY[i];
          if (rndi(4096) < (atTop ? 40 + shed * 4 : shed + ((vy * shedv) >> 2))) {
            addBubble(X[i] + wx, Z[i], Y[i] + wy, r, vy);
            r = 0;
          }
        }
      }
      SR[o] = r;
      if (r > 0) {
        const int32_t q = r >> 4;
        const int32_t vol = (((q * q) >> 8) * q) >> 8;
        V += vol;
        tq += (vol * wx) >> 8;
      }
    }
    int32_t F = V - M[i];
    F = F < -600 ? -600 : F > 600 ? 600 : F;
    VY[i] += (-F * 3) >> 8;
    VY[i] -= VY[i] / 16;
    VA[i] -= (tq * 9) >> 10;
    if (atTop) {
      VA[i] += VA[i] >= 0 ? 120 : -120;
      if (VA[i] > 900) VA[i] = 900;
      if (VA[i] < -900) VA[i] = -900;
    }
    VA[i] -= VA[i] / (BOT[i] ? 4 : 16);
    A[i] = (A[i] + VA[i]) & 65535;
    VX[i] += rndi(9) - 4;
    VZ[i] += rndi(9) - 4;
    VX[i] -= VX[i] / (BOT[i] ? 4 : 16);
    VZ[i] -= VZ[i] / (BOT[i] ? 4 : 16);
    int32_t x = X[i] + VX[i] / 2, z = Z[i] + VZ[i] / 2;
    if (om != 0) {
      const int32_t nx = (x * cR - z * sR + 8192) >> 14, nz = (x * sR + z * cR + 8192) >> 14;
      x = nx;
      z = nz;
      if (BOT[i]) {
        x -= (x * f2) / 65536;
        z -= (z * f2) / 65536;
      }
    }
    if (pour > 0) {
      const int32_t dd = x - pourx;
      if (dd > -1536 && dd < 1536 && Y[i] < YS0 + 7680) VY[i] += 5;
    }
    int32_t y = Y[i] + VY[i];
    const int32_t rmax = RG - ((ax * 3) >> 2);
    const int32_t rr = x * x + z * z;
    if (rr > rmax * rmax) {
      const int32_t dd = isqrt((uint32_t)rr) + 1;
      x = (x * rmax) / dd;
      z = (z * rmax) / dd;
    }
    BOT[i] = 0;
    if (y >= YB - ay) {
      y = YB - ay;
      if (VY[i] > 0) VY[i] = 0;
      BOT[i] = 1;
    }
    const int32_t ys2 = surfAt(x * x + z * z);
    const int32_t top = ys2 - (F > 0 ? ay >> 2 : 0) + ay;
    if (y < top) {
      y = top;
      if (VY[i] < 0) VY[i] = 0;
    }
    X[i] = x;
    Z[i] = z;
    Y[i] = y;
  }
  for (int32_t i = 0; i < n; i++) {
    if (ON[i] != 1) continue;
    const int32_t ri = (((AX[i] + AY[i]) >> 1) * sz) >> 8;
    for (int32_t j = i + 1; j < n; j++) {
      if (ON[j] != 1) continue;
      const int32_t rr = ri + ((((AX[j] + AY[j]) >> 1) * sz) >> 8);
      const int32_t dx = X[j] - X[i], dy = Y[j] - Y[i], dz = Z[j] - Z[i];
      if (dx > rr || dx < -rr || dy > rr || dy < -rr || dz > rr || dz < -rr) continue;
      const int32_t d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= rr * rr) continue;
      const int32_t dd = isqrt((uint32_t)d2) + 1;
      const int32_t push = (rr - dd) >> 1;
      const int32_t px = (dx * push) / dd, py = (dy * push) / dd, pz = (dz * push) / dd;
      X[i] -= px;
      Z[i] -= pz;
      X[j] += px;
      Z[j] += pz;
      if (!BOT[i]) Y[i] -= py;
      if (!BOT[j]) Y[j] += py;
      const int32_t rv = VY[j] - VY[i];
      if ((rv > 0) != (dy > 0)) {
        VY[i] += rv >> 2;
        VY[j] -= rv >> 2;
      }
    }
  }
  for (int32_t c = 8; c < 56; c++) {
    int32_t f = FH[c];
    f -= (f >> 8) + (f > 0 ? 1 : 0);
    FH[c] = f < 0 ? 0 : f > 2048 ? 2048 : f;
    SP[c] -= SP[c] >> 3;
  }
  for (int32_t c = 9; c < 55; c++) {
    const int32_t dd = (FH[c - 1] + FH[c + 1] - 2 * FH[c]) >> 3;
    FH[c] += dd;
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fizzK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &raisinsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &wrinkleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &stirK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(fizzK, -256, 256);
  k2 = knob256(raisinsK, 0, 1024);
  k3 = knob256(wrinkleK, -256, 256);
  k4 = knob256(stirK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    seedRaisins();
    int32_t ci = (k2 + 128) >> 8;
    ci = ci < 0 ? 0 : ci > 4 ? 4 : ci;
    n = COUNTS[ci];
    for (int32_t i = 0; i < n; i++) ON[i] = 1;
    pnext = 1800 + rndi(6000);
    // the glass has been standing a while when the panel opens
    for (int32_t t = 0; t < 1200; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// a soft bead at a Q8 point: its light split over the four LEDs round it
static void splat(int32_t x, int32_t y, int32_t z, int32_t c, int32_t cr, int32_t cg, int32_t cb) {
  const int32_t px = x - 128, py = y - 128;
  const int32_t x0 = px >> 8, y0 = py >> 8, fx = px & 255, fy = py & 255;
  const int32_t zq = z >> 8;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const int32_t o = yy * W + xx;
    if (ZB[o] > zq) continue;
    const int32_t wx = (k & 1) ? fx : 256 - fx, wy = (k >> 1) ? fy : 256 - fy;
    const int32_t wgt = (((wx * wy) >> 8) * c) >> 8;
    FR[o] += (cr * wgt) >> 8;
    FG[o] += (cg * wgt) >> 8;
    FB[o] += (cb * wgt) >> 8;
  }
}

// a bubble by its size (r Q12): a bright bead, and round one wider than an LED a ring of four
static void bead(int32_t x, int32_t y, int32_t z, int32_t r, int32_t c, int32_t cr, int32_t cg, int32_t cb) {
  splat(x, y, z, c, cr, cg, cb);
  const int32_t rr = r >> 4;
  if (rr < 160) return;
  const int32_t o = (rr * 3) >> 2, c2 = c >> 1;
  splat(x - o, y, z, c2, cr, cg, cb);
  splat(x + o, y, z, c2, cr, cg, cb);
  splat(x, y - o, z, c2, cr, cg, cb);
  splat(x, y + o, z, c2, cr, cg, cb);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t ysr = YS0 - (dp >> 1);
  const int32_t sz = at3(SIZE, k3);
  const int32_t sk = at3(A_SK, k3);
  memset(SH, 0, W * H * sizeof(int32_t));
  for (int32_t i = 0; i < n; i++) {
    if (!ON[i]) continue;
    const int32_t axs = ((AX[i] * sz) >> 8) + 128;
    const int32_t cx = AXIS + X[i], cy = Y[i] + (Z[i] >> 3);
    const int32_t yc = cy >> 8;
    for (int32_t x = (cx - axs) >> 8; x <= (cx + axs) >> 8; x++) {
      if (x < 8 || x > 55) continue;
      const int32_t q = (((x << 8) + 128 - cx) * 256) / axs;
      if (q <= -256 || q >= 256) continue;
      const int32_t wc = ((256 - ((q * q) >> 8)) * sk) >> 8;
      for (int32_t k = 0; k < 64 && yc - k >= 0; k++) SH[(yc - k) * W + x] += (wc * SHD[k]) >> 8;
    }
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t yq = (y << 8) + 128;
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      ZB[o] = -128;
      int32_t r = 2, gg = 3, b = 5;
      if (y >= BOX) {
        const int32_t f = COLF[x];
        if (y == BOX) {
          r = (200 * f) >> 8;
          gg = (240 * f) >> 8;
          b = (250 * f) >> 8;
        } else {
          r = (110 * f) >> 8;
          gg = (190 * f) >> 8;
          b = (205 * f) >> 8;
        }
      } else if (x == 6 || x == 7 || x == 56 || x == 57) {
        if (y >= RIM) {
          const int32_t l = (x == 6 || x == 57) ? WL[y] : (WL[y] * 180) >> 8;
          r = (100 * l) >> 8;
          gg = (190 * l) >> 8;
          b = (200 * l) >> 8;
        }
      } else if (x > 7 && x < 56) {
        const int32_t e = EX[x];
        const int32_t lc = (LY[y] * COLF[x]) >> 8;
        if (yq >= YB + e) {
          const int32_t ring = yq < YB + e + 384 ? 60 : 0;
          r = ((120 + ring) * COLF[x]) >> 8;
          gg = ((210 + ring) * COLF[x]) >> 8;
          b = ((215 + ring) * COLF[x]) >> 8;
        } else if (yq >= ysr + e) {
          const int32_t sh = SH[o] > 210 ? 210 : SH[o];
          const int32_t ls = (lc * (256 - sh)) >> 8;
          r = 3 + ((SODA[0] * ls) >> 8);
          gg = 4 + ((SODA[1] * ls) >> 8);
          b = 6 + ((SODA[2] * ls) >> 8);
        } else if (yq >= ysr - e) {
          const int32_t l = 60 + ((lc * 3) >> 1);
          r = (SODA[0] * l) >> 8;
          gg = (SODA[1] * l) >> 8;
          b = (SODA[2] * l) >> 8;
        } else {
          r = 2;
          gg = 4;
          b = 6;
        }
        const int32_t dr = yq - (RIM << 8);
        if ((dr >= e - 160 && dr < e + 96) || (dr >= -e - 96 && dr < -e + 160)) {
          r += 50;
          gg += 90;
          b += 96;
        }
      }
      FR[o] = r;
      FG[o] = gg;
      FB[o] = b;
    }
  }
  if (dp > 256) {
    for (int32_t x = 8; x < 56; x++) {
      const int32_t dx = (x << 8) + 128 - AXIS;
      const int32_t yf = YS0 + (dp >> 1) - (dp * ((dx * dx) >> 8)) / (RG2 >> 8);
      for (int32_t y = ysr >> 8; y < H && (y << 8) < yf + 256; y++) {
        const int32_t yq = (y << 8) + 128;
        if (yq < ysr + EX[x]) continue;
        const int32_t o = y * W + x;
        if (yq > yf - 256) {
          FR[o] += 70;
          FG[o] += 90;
          FB[o] += 95;
        } else {
          FR[o] = (FR[o] * 3) >> 2;
          FG[o] = (FG[o] * 3) >> 2;
          FB[o] = (FB[o] * 3) >> 2;
        }
      }
    }
  }
  for (int32_t x = 8; x < 56; x++) {
    const int32_t fh = FH[x];
    const int32_t top = ysr - EX[x] - fh;
    const int32_t bot = ysr + EX[x];
    for (int32_t y = top >> 8; y <= (bot >> 8); y++) {
      if (y < 0) continue;
      const int32_t yq = (y << 8) + 128;
      if (yq < top || yq > bot) continue;
      const int32_t o = y * W + x;
      const int32_t th = fh > 512 ? 256 : fh >> 1;
      const int32_t t = TEX[((y * 3 + (tt >> 3)) & 63) * 64 + ((x * 5) & 63)];
      const int32_t l = (th * (150 + (t >> 1))) >> 8;
      FR[o] += (200 * l) >> 8;
      FG[o] += (225 * l) >> 8;
      FB[o] += (220 * l) >> 8;
    }
    if (SP[x] > 8) {
      const int32_t o = ((ysr + EX[x] - 128) >> 8) * W + x;
      FR[o] += SP[x] >> 1;
      FG[o] += SP[x] >> 1;
      FB[o] += SP[x] >> 1;
    }
  }
  if (pour > 0) {
    const int32_t sx = AXIS + pourx + ((sinQ((tt & 65535) * 1500) * 180) >> 14);
    for (int32_t y = 0; (y << 8) < ysr; y++) {
      for (int32_t k = -2; k <= 2; k++) {
        const int32_t x = (sx >> 8) + k;
        const int32_t dd = ((x << 8) + 128 - sx) >> 4;
        const int32_t wgt = 256 - ((dd * dd) >> 4);
        if (wgt <= 0 || x < 0 || x >= W) continue;
        const int32_t t = TEX[((y + tt * 3) & 63) * 64 + (x & 63)];
        const int32_t l = (wgt * (120 + (t >> 1))) >> 8;
        const int32_t o = y * W + x;
        FR[o] += (150 * l) >> 8;
        FG[o] += (225 * l) >> 8;
        FB[o] += (235 * l) >> 8;
      }
    }
  }
  const int32_t wa = at3(A_WA, k3), ta = at3(A_TA, k3);
  const int32_t tr = at3(A_TR, k3);
  int32_t m = 0;
  for (int32_t i = 0; i < n; i++) {
    if (!ON[i]) continue;
    int32_t j = m++;
    while (j > 0 && Z[ORD[j - 1]] > Z[i]) {
      ORD[j] = ORD[j - 1];
      j--;
    }
    ORD[j] = i;
  }
  for (int32_t q = 0; q < m; q++) {
    const int32_t i = ORD[q];
    const int32_t ax = (AX[i] * sz) >> 8, ay = (AY[i] * sz) >> 8;
    const int32_t cx = AXIS + X[i], cy = Y[i] + (Z[i] >> 3);
    const int32_t ca = cosQ(A[i]), sa = sinQ(A[i]);
    const int32_t iax = 4194304 / ax, iay = 4194304 / ay;
    const int32_t zq = Z[i] >> 8;
    const int32_t kd = KD[i];
    const int32_t fog = (RG - Z[i]) >> 8;
    const int32_t x0 = (cx - ax - 256) >> 8, x1 = (cx + ax + 256) >> 8;
    const int32_t y0 = (cy - ax - 256) >> 8, y1 = (cy + ax + 256) >> 8;
    for (int32_t y = y0; y <= y1; y++) {
      if (y < 0 || y >= H) continue;
      const int32_t dy = (y << 8) + 128 - cy;
      for (int32_t x = x0; x <= x1; x++) {
        if (x < 8 || x > 55) continue;
        const int32_t dx = (x << 8) + 128 - cx;
        const int32_t lx = (dx * ca + dy * sa) >> 14, ly = (dy * ca - dx * sa) >> 14;
        const int32_t nx = (lx * iax) >> 14, ny = (ly * iay) >> 14;
        const int32_t u = (nx * nx + ny * ny) >> 8;
        if (u > 360) continue;
        const int32_t t = TEX[(((ly >> 8) + TOY[i]) & 63) * 64 + (((lx >> 8) + TOX[i]) & 63)];
        if (u >= 256 + (((t - 128) * wa) >> 8)) continue;
        const int32_t o = y * W + x;
        const int32_t sh = 278 - ta + ((t * ta) >> 8);
        int32_t down = 128 + ((dy * (iay >> 1)) >> 14);
        down = down < 0 ? 0 : down > 256 ? 256 : down;
        int32_t rim = u > 140 ? ((u - 140) * down) >> 7 : 0;
        rim += (tr * down) >> 8;
        if (rim > 256) rim = 256;
        int32_t r = (SKIN[kd][0] * sh) >> 8, gg = (SKIN[kd][1] * sh) >> 8, b = (SKIN[kd][2] * sh) >> 8;
        r += (RIMC[kd][0] * rim) >> 8;
        gg += (RIMC[kd][1] * rim) >> 8;
        b += (RIMC[kd][2] * rim) >> 8;
        r += ((FR[o] - r) * fog) >> 7;
        gg += ((FG[o] - gg) * fog) >> 7;
        b += ((FB[o] - b) * fog) >> 7;
        FR[o] = r;
        FG[o] = gg;
        FB[o] = b;
        ZB[o] = (int8_t)zq;
      }
    }
    for (int32_t k = 0; k < NS; k++) {
      const int32_t r = SR[i * NS + k];
      if (r == 0) continue;
      const int32_t o = i * NS + k;
      const int32_t ex = (cosQ(SA[o]) * (ax + (r >> 4))) >> 14, ey = (sinQ(SA[o]) * (ay + (r >> 4))) >> 14;
      const int32_t wx = (ex * ca - ey * sa) >> 14, wy = (ex * sa + ey * ca) >> 14;
      int32_t c = 120 + (r >> 5);
      if (c > 255) c = 255;
      bead(cx + wx, cy + wy, Z[i] + 256, r, c, 200, 245, 240);
    }
  }
  for (int32_t b = 0; b < nb; b++) {
    const int32_t sx = AXIS + BX[b], sy = BY[b] + (BZ[b] >> 3);
    const int32_t row = sy >> 8;
    const int32_t l = row >= 0 && row < H ? LY[row] : 0;
    int32_t c = (((BR[b] >> 4) + 110) * (110 + (l >> 1))) >> 8;
    if (c > 255) c = 255;
    bead(sx, sy, BZ[b], BR[b], c, 170, 235, 230);
  }
  for (int32_t o = 0; o < W * H; o++) {
    const int32_t r = FR[o], g = FG[o], b = FB[o];
    PFCanvas::setPixel(o & 63, o >> 6, (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r), (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g),
                       (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b));
  }
  PFCanvas::present();
}

}  // namespace UpForAir
