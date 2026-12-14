// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Repose
// Author:  patternflow-lab
// Lineage: photoelastic disc experiments on granular force chains (Dantu 1957, Behringer's group from the 1990s) and the angle of repose of a heap built from a point source; Flamant's point load on an elastic half plane for the stress round each contact; original code, pattern round 487.
// Twin:    incoming/pattern-study/patterns/repose.js (the JavaScript is the source of truth)
//
// The device's copy of Repose, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves up to 160 discs in eight sub-steps: the
// discs are kept sorted by height with an insertion sort, each pair closer in
// height than two radii is tested, and a touching pair costs one integer
// square root, two divisions and a search of six remembered contacts. A frame
// clears the picture, draws the four shelves, and for each disc walks the LEDs
// inside it, summing the point-load stress of each of its contacts with one
// table reciprocal and taking one integer square root, which a table turns
// into the interference colour. setup() builds the sine, colour and
// reciprocal tables and allocates the discs, the contacts and the frame,
// about 96 KB, once. No libm call runs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Repose {
const char* NAME = "Repose";
const char* const KNOB_LABELS[4] = {"Mix", "Orders", "Pour", "Friction"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;
constexpr int32_t SUB = 3;
constexpr int32_t N = 160;
constexpr int32_t SL = 6;
constexpr int32_t RL = 10;
constexpr int32_t ONE = 65536;
constexpr int32_t OFFY = 1073741823;
constexpr int32_t G = 185;
constexpr int32_t KN = 1515;
constexpr int32_t CN = 1600;
constexpr int32_t KT = 761;
constexpr int32_t CT = 427;
constexpr int32_t CR = 341;
constexpr int32_t VCAP = 53333;
constexpr int32_t VFAST = 8000;
constexpr int32_t NEAR = 4096;
constexpr int32_t RMAXR = 311296;
constexpr int32_t PRE = 300;
constexpr int32_t NM = 384;
constexpr int32_t SOFT = 48;
constexpr int32_t FCAP = 16000;
constexpr int32_t FMIN = 43;
constexpr int32_t FDRAW = 150;
constexpr int32_t NSH = 4;
constexpr int32_t NRECIP = 4400;
static const int32_t SHY[NSH] = {34, 66, 98, 126};
static const int32_t SHA[NSH] = {0, 17, 0, 17};
static const int32_t SHB[NSH] = {47, 64, 47, 64};
static const int32_t INTV[9] = {100, 70, 50, 36, 26, 19, 14, 10, 7};
static const int32_t LAM[9] = {680, 640, 610, 575, 545, 515, 485, 455, 425};

static int16_t SIN[4096];
static uint8_t MLR[NM], MLG[NM], MLB[NM];
static uint16_t* RECIP = nullptr;
static uint8_t* FB = nullptr;
// the LEDs drawn this frame, so that only they are sent and cleared after
static const int32_t TLN = 8192;
static uint16_t* TL = nullptr;
static int32_t tn = 0;

// the discs
static int32_t* X = nullptr;
static int32_t* Y = nullptr;
static int32_t* VX = nullptr;
static int32_t* VY = nullptr;
static int32_t* WS = nullptr;   // spin, as the speed of the rim
static int32_t* R = nullptr;
static int32_t* U = nullptr;    // place in the size mix
static int32_t* ON = nullptr;
static int32_t* IM = nullptr;   // a 3 LED disc's mass over this one's, Q12
static int32_t* FX = nullptr;
static int32_t* FY = nullptr;
static int32_t* DW = nullptr;
static int32_t* SXI = nullptr;  // shelf contact: tangential spring, force smoothed and shown
static int32_t* SFS = nullptr;
static int32_t* SFD = nullptr;
static int32_t* WFS = nullptr;  // wall contact
static int32_t* WFD = nullptr;
static int32_t* WSG = nullptr;
static int32_t* LFS = nullptr;  // lip contact
static int32_t* LFD = nullptr;
static int32_t* LNX = nullptr;
static int32_t* LNY = nullptr;
static int32_t* SX = nullptr;   // where the disc is shown, 16ths of an LED
static int32_t* SY = nullptr;
static int32_t* ORD = nullptr;
// contacts remembered (a) and being built (b)
static uint8_t* PA = nullptr;
static uint8_t* PB = nullptr;
static int32_t* XA = nullptr;
static int32_t* XB = nullptr;
static int32_t* FA = nullptr;
static int32_t* FBF = nullptr;
static int32_t* DA = nullptr;
static int32_t* DB = nullptr;
static int16_t* UA = nullptr;  // the normal as shown
static int16_t* UB = nullptr;
static int16_t* VA = nullptr;
static int16_t* VB = nullptr;
static int32_t* CA = nullptr;
static int32_t* CB = nullptr;
// a disc's contacts as drawn
static int16_t* RX = nullptr;
static int16_t* RY = nullptr;
static int32_t* RF = nullptr;
static int32_t RC[N];
static int32_t CXK[RL], CYK[RL];
// a disc's LEDs: offset from its middle, distance squared, place in the frame, and the two stresses
static int32_t PXO[128], PYO[128], PQ[128], PO[128], PH[128], PSS[128];

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t pwait = 0, px = 10 * ONE, ptx = 10 * ONE, pt = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float mixK = 0.0f, ordersK = 2.0f, pourK = 0.0f, frictionK = 0.06f;

static bool ready() { return FB && RECIP && X && PA && PB && RX && CA && CB; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t rootFrom(int32_t n, int32_t x) {
  int32_t y = (x + n / x) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return x;
}


static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(mixK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(ordersK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(pourK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(frictionK * 4096.0f)));
}

static int32_t radiusOf(int32_t u) {
  const int32_t k = k1V;
  const int32_t sp = (u & 2048) != 0 ? 1 : -1;
  const int32_t c = (u & 2047) - 1024;
  int32_t a, b;
  if (k <= 0) {
    a = ((k + 4096) * 32768) >> 12;
    b = 0;
  } else {
    a = 32768 + ((k * 8192) >> 12);
    b = (k * 36045) >> 12;
  }
  return 229376 + sp * a + ((c * b) >> 10);
}

static void massOf(int32_t i) {
  const int32_t r8 = R[i] >> 8;
  const int32_t t = (768 * 4096) / r8;
  IM[i] = (t * 768) / r8;
}

static int32_t intervalOf() {
  const int32_t v = k3V + 4096;
  const int32_t i = v >> 10;
  if (i >= 8) return INTV[8];
  return INTV[i] + (((INTV[i + 1] - INTV[i]) * (v & 1023)) >> 10);
}

static void spawn(int32_t i, int32_t x, int32_t y) {
  ON[i] = 1;
  U[i] = (int32_t)(nextR() & 4095u);
  R[i] = radiusOf(U[i]);
  massOf(i);
  X[i] = x;
  Y[i] = y;
  VX[i] = 0;
  VY[i] = 0;
  WS[i] = 0;
  SXI[i] = 0;
  SFS[i] = 0;
  WFS[i] = 0;
  LFS[i] = 0;
  SFD[i] = 0;
  WFD[i] = 0;
  LFD[i] = 0;
  SX[i] = x >> 12;
  SY[i] = y >> 12;
  CA[i] = 0;
}

static void retire(int32_t i) {
  ON[i] = 0;
  Y[i] = OFFY;
  X[i] = 0;
  VX[i] = 0;
  VY[i] = 0;
  CA[i] = 0;
}

static inline int32_t shown(int32_t fs, int32_t fd) {
  const int32_t h = (fd >> 3) + 2;
  return (fs - fd > h || fd - fs > h) ? fs : fd;
}

static inline void keepNormal(int32_t q, int32_t nx, int32_t ny, int32_t ux, int32_t uy) {
  if (nx - ux > 160 || ux - nx > 160 || ny - uy > 160 || uy - ny > 160) {
    ux = nx;
    uy = ny;
  }
  UB[q] = (int16_t)ux;
  VB[q] = (int16_t)uy;
}

static void fade(int32_t i, int32_t j, int32_t nx, int32_t ny) {
  const int32_t base = i * SL;
  const int32_t na = CA[i];
  for (int32_t s = 0; s < na; s++) {
    if (PA[base + s] != j + 1) continue;
    int32_t fs = FA[base + s];
    fs -= fs >> 3;
    const int32_t fd = shown(fs, DA[base + s]);
    if (fd < FMIN) return;
    const int32_t nb = CB[i];
    if (nb < SL) {
      const int32_t q = base + nb;
      PB[q] = (uint8_t)(j + 1);
      XB[q] = 0;
      FBF[q] = fs;
      DB[q] = fd;
      keepNormal(q, nx, ny, UA[base + s], VA[base + s]);
      CB[i] = nb + 1;
    }
    return;
  }
}

static void pair(int32_t i, int32_t j, int32_t mu, int32_t mur) {
  const int32_t dx = X[j] - X[i];
  const int32_t dy = Y[j] - Y[i];
  const int32_t rr = R[i] + R[j] + NEAR;
  if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) return;
  const int32_t dxq = dx >> 5;
  const int32_t dyq = dy >> 5;
  const int32_t nq = rr >> 5;
  const int32_t d2 = dxq * dxq + dyq * dyq;
  if (d2 >= nq * nq) return;
  int32_t dist = d2 > 0 ? rootFrom(d2, nq) : 0;
  if (dist < 1) dist = 1;
  const int32_t nx = (dxq * 4096) / dist;
  const int32_t ny = (dyq * 4096) / dist;
  const int32_t rrq = (R[i] + R[j]) >> 5;
  if (dist >= rrq) {
    fade(i, j, nx, ny);
    return;
  }
  const int32_t ov = (rrq - dist) << 5;
  const int32_t rvx = VX[j] - VX[i];
  const int32_t rvy = VY[j] - VY[i];
  const int32_t vn = (rvx * nx + rvy * ny) >> 12;
  int32_t f = ((KN * ov) >> 12) - ((CN * vn) >> 12);
  if (f < 0) f = 0;
  else if (f > 65535) f = 65535;
  const int32_t vt = ((rvy * nx - rvx * ny) >> 12) - (WS[i] + WS[j]);
  int32_t xi = 0, fs = 0, fd = 0, ux = nx, uy = ny;
  const int32_t base = i * SL;
  const int32_t na = CA[i];
  for (int32_t s = 0; s < na; s++) {
    if (PA[base + s] == j + 1) {
      xi = XA[base + s];
      fs = FA[base + s];
      fd = DA[base + s];
      ux = UA[base + s];
      uy = VA[base + s];
      break;
    }
  }
  xi += vt;
  int32_t ft = -((KT * xi) >> 12) - ((CT * vt) >> 12);
  const int32_t lim = (mu * f) >> 12;
  if (ft > lim) {
    ft = lim;
    xi = -((lim * 4096) / KT);
  } else if (ft < -lim) {
    ft = -lim;
    xi = (lim * 4096) / KT;
  }
  fs += (f - fs) >> 4;
  fd = shown(fs, fd);
  const int32_t nb = CB[i];
  if (nb < SL) {
    const int32_t q = base + nb;
    PB[q] = (uint8_t)(j + 1);
    XB[q] = xi;
    FBF[q] = fs;
    DB[q] = fd;
    keepNormal(q, nx, ny, ux, uy);
    CB[i] = nb + 1;
  }
  const int32_t ex = (f * nx - ft * ny) >> 12;
  const int32_t ey = (f * ny + ft * nx) >> 12;
  FX[j] += ex;
  FY[j] += ey;
  FX[i] -= ex;
  FY[i] -= ey;
  int32_t mr = -(((WS[i] - WS[j]) * CR) >> 12);
  const int32_t ml = (mur * f) >> 12;
  if (mr > ml) mr = ml;
  else if (mr < -ml) mr = -ml;
  DW[i] += mr - ft;
  DW[j] -= mr + ft;
}

static void bounds(int32_t i, int32_t mu, int32_t mur) {
  const int32_t x = X[i];
  const int32_t y = Y[i];
  const int32_t r = R[i];
  bool shelf = false;
  bool lip = false;
  int32_t s0 = 0;
  while (s0 < NSH && y >= SHY[s0] * ONE) s0++;
  for (int32_t s = s0; s < s0 + 1 && s < NSH; s++) {
    const int32_t sy = SHY[s] * ONE;
    const int32_t ov = y + r - sy;
    if (ov <= 0) continue;
    const int32_t a = SHA[s] * ONE;
    const int32_t b = SHB[s] * ONE;
    if (x >= a && x <= b) {
      int32_t f = ((KN * ov) >> 12) + ((CN * VY[i]) >> 12);
      if (f < 0) f = 0;
      else if (f > 65535) f = 65535;
      const int32_t vt = VX[i] - WS[i];
      int32_t xi = SXI[i] + vt;
      int32_t ft = -((KT * xi) >> 12) - ((CT * vt) >> 12);
      const int32_t lim = (mu * f) >> 12;
      if (ft > lim) {
        ft = lim;
        xi = -((lim * 4096) / KT);
      } else if (ft < -lim) {
        ft = -lim;
        xi = (lim * 4096) / KT;
      }
      SXI[i] = xi;
      FY[i] -= f;
      FX[i] += ft;
      int32_t mr = -((WS[i] * CR) >> 12);
      const int32_t ml = (mur * f) >> 12;
      if (mr > ml) mr = ml;
      else if (mr < -ml) mr = -ml;
      DW[i] += mr - ft;
      SFS[i] += (f - SFS[i]) >> 4;
      SFD[i] = shown(SFS[i], SFD[i]);
      shelf = true;
    } else {
      const int32_t cx = x < a ? a : b;
      const int32_t ddx = (cx - x) >> 5;
      const int32_t ddy = (sy - y) >> 5;
      const int32_t q = ddx * ddx + ddy * ddy;
      const int32_t rq = r >> 5;
      if (q >= rq * rq) continue;
      int32_t dist = q > 0 ? rootFrom(q, rq) : 0;
      if (dist < 1) dist = 1;
      const int32_t nx = (ddx * 4096) / dist;
      const int32_t ny = (ddy * 4096) / dist;
      const int32_t vn = (VX[i] * nx + VY[i] * ny) >> 12;
      int32_t f = ((KN * ((rq - dist) << 5)) >> 12) + ((CN * vn) >> 12);
      if (f < 0) f = 0;
      else if (f > 65535) f = 65535;
      FX[i] -= (f * nx) >> 12;
      FY[i] -= (f * ny) >> 12;
      LFS[i] += (f - LFS[i]) >> 4;
      LFD[i] = shown(LFS[i], LFD[i]);
      LNX[i] = nx;
      LNY[i] = ny;
      lip = true;
    }
  }
  if (!shelf) {
    SXI[i] = 0;
    SFS[i] = 0;
    SFD[i] = 0;
  }
  if (!lip) {
    LFS[i] = 0;
    LFD[i] = 0;
  }
  bool wall = false;
  if (x - r < 0) {
    int32_t f = ((KN * (r - x)) >> 12) - ((CN * VX[i]) >> 12);
    if (f < 0) f = 0;
    else if (f > 65535) f = 65535;
    FX[i] += f;
    WFS[i] += (f - WFS[i]) >> 4;
    WFD[i] = shown(WFS[i], WFD[i]);
    WSG[i] = -1;
    wall = true;
  } else if (x + r > W * ONE) {
    int32_t f = ((KN * (x + r - W * ONE)) >> 12) + ((CN * VX[i]) >> 12);
    if (f < 0) f = 0;
    else if (f > 65535) f = 65535;
    FX[i] -= f;
    WFS[i] += (f - WFS[i]) >> 4;
    WFD[i] = shown(WFS[i], WFD[i]);
    WSG[i] = 1;
    wall = true;
  }
  if (!wall) {
    WFS[i] = 0;
    WFD[i] = 0;
  }
}

static void substep(int32_t mu, int32_t mur) {
  for (int32_t i = 1; i < N; i++) {
    const int32_t d = ORD[i];
    const int32_t yd = Y[d];
    int32_t j = i - 1;
    while (j >= 0 && Y[ORD[j]] > yd) {
      ORD[j + 1] = ORD[j];
      j--;
    }
    ORD[j + 1] = d;
  }
  memset(FX, 0, N * 4);
  memset(FY, 0, N * 4);
  memset(DW, 0, N * 4);
  memset(CB, 0, N * 4);
  for (int32_t ii = 0; ii < N; ii++) {
    const int32_t a = ORD[ii];
    if (ON[a] == 0) break;
    const int32_t ra = R[a] + NEAR + RMAXR;
    for (int32_t jj = ii + 1; jj < N; jj++) {
      const int32_t b = ORD[jj];
      if (ON[b] == 0) break;
      const int32_t dy = Y[b] - Y[a];
      if (dy >= ra) break;
      const int32_t rr = R[a] + R[b] + NEAR;
      const int32_t dx = X[b] - X[a];
      if (dy >= rr || dx >= rr || dx <= -rr) continue;
      if (a < b) pair(a, b, mu, mur);
      else pair(b, a, mu, mur);
    }
  }
  for (int32_t i = 0; i < N; i++) {
    if (ON[i] == 0) continue;
    bounds(i, mu, mur);
    const int32_t im = IM[i];
    int32_t fx = FX[i], fy = FY[i], dw = DW[i];
    if (fx > 131071) fx = 131071;
    else if (fx < -131071) fx = -131071;
    if (fy > 131071) fy = 131071;
    else if (fy < -131071) fy = -131071;
    if (dw > 65535) dw = 65535;
    else if (dw < -65535) dw = -65535;
    int32_t vx = VX[i] + ((fx * im) >> 12);
    int32_t vy = VY[i] + G + ((fy * im) >> 12);
    int32_t w = WS[i] + ((2 * dw * im) >> 12);
    vx -= vx >> 9;
    vy -= vy >> 9;
    w -= w >> 7;
    if (vx > VCAP) vx = VCAP;
    else if (vx < -VCAP) vx = -VCAP;
    if (vy > VCAP) vy = VCAP;
    else if (vy < -VCAP) vy = -VCAP;
    if (w > VCAP) w = VCAP;
    else if (w < -VCAP) w = -VCAP;
    VX[i] = vx;
    VY[i] = vy;
    WS[i] = w;
    X[i] += vx;
    Y[i] += vy;
    if (Y[i] > (H + 10) * ONE || X[i] < -8 * ONE || X[i] > (W + 8) * ONE) retire(i);
  }
  uint8_t* t8 = PA;
  PA = PB;
  PB = t8;
  int32_t* t = XA;
  XA = XB;
  XB = t;
  t = FA;
  FA = FBF;
  FBF = t;
  t = DA;
  DA = DB;
  DB = t;
  int16_t* t16 = UA;
  UA = UB;
  UB = t16;
  t16 = VA;
  VA = VB;
  VB = t16;
  t = CA;
  CA = CB;
  CB = t;
}

static void pour() {
  if (--pt <= 0) {
    const int32_t span = 1 + (((k3V + 4096) * 30) >> 13);
    ptx = 6 * ONE + rndInt(span * 16) * 4096;
    pt = 120 + rndInt(180);
  }
  px += (ptx - px) >> 5;
  if (pwait > 0) {
    pwait--;
    return;
  }
  int32_t freeI = -1;
  for (int32_t i = 0; i < N; i++) {
    if (ON[i] == 0) {
      freeI = i;
      break;
    }
  }
  if (freeI < 0) return;
  for (int32_t i = 0; i < N; i++) {
    if (ON[i] == 0) continue;
    if (Y[i] < 4 * ONE && X[i] - px < 9 * ONE && px - X[i] < 9 * ONE) return;
  }
  const int32_t jit = (rndInt(2049) - 1024) * 16;
  spawn(freeI, px + jit, -5 * ONE);
  VY[freeI] = 10667;
  const int32_t iv = intervalOf();
  pwait = iv + rndInt((iv >> 1) + 1);
}

static void step() {
  const int32_t k4 = k4V;
  const int32_t mu = 2100 + ((k4 * 1700) >> 12);
  const int32_t mur = k4 <= 0 ? 0 : (k4 * 160) >> 12;
  for (int32_t i = 0; i < N; i++) {
    if (ON[i] == 0) continue;
    const int32_t tr = radiusOf(U[i]);
    const int32_t d = tr - R[i];
    if (d != 0) {
      R[i] += d > 1024 ? 1024 : d < -1024 ? -1024 : d;
      massOf(i);
    }
  }
  pour();
  for (int32_t s = 0; s < SUB; s++) substep(mu, mur);
  for (int32_t i = 0; i < N; i++) {
    if (ON[i] == 0) continue;
    const int32_t x4 = X[i] >> 12;
    const int32_t y4 = Y[i] >> 12;
    if (x4 - SX[i] > 2 || SX[i] - x4 > 2) SX[i] = x4;
    if (y4 - SY[i] > 2 || SY[i] - y4 > 2) SY[i] = y4;
  }
}

static void begin() {
  seed = rnd32() | 1u;
  for (int32_t i = 0; i < N; i++) {
    retire(i);
    ORD[i] = i;
  }
  int32_t n = 0;
  for (int32_t s = 0; s < NSH; s++) {
    const bool left = SHA[s] == 0;
    for (int32_t row = 0; row < 4; row++) {
      for (int32_t c = 0; c < 5 - row; c++) {
        const int32_t off = ((c * 80 + row * 40 + 40) * ONE) / 10;
        const int32_t x = left ? off : W * ONE - off;
        const int32_t y = SHY[s] * ONE - ((40 + row * 69) * ONE) / 10;
        spawn(n, x, y);
        n++;
      }
    }
  }
  pt = 0;
  pwait = 0;
  for (int32_t s = 0; s < PRE; s++) step();
}

static void addContact(int32_t i, int32_t nx, int32_t ny, int32_t f) {
  const int32_t c = RC[i];
  if (c >= RL) return;
  const int32_t q = i * RL + c;
  RX[q] = (int16_t)nx;
  RY[q] = (int16_t)ny;
  const int32_t g = (f * 9) >> 4;
  RF[q] = g > FCAP ? FCAP : g;
  RC[i] = c + 1;
}

static void drawDisc(int32_t i, int32_t sc) {
  const int32_t cx = SX[i];
  const int32_t cy = SY[i];
  const int32_t r4 = R[i] >> 12;
  int32_t xa = (cx - r4) >> 4;
  int32_t xb = (cx + r4) >> 4;
  int32_t ya = (cy - r4) >> 4;
  int32_t yb = (cy + r4) >> 4;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  if (ya < 0) ya = 0;
  if (yb > H - 1) yb = H - 1;
  if (xa > xb || ya > yb) return;
  const int32_t rq = r4 * r4;
  const int32_t sp = (VX[i] < 0 ? -VX[i] : VX[i]) + (VY[i] < 0 ? -VY[i] : VY[i]);
  const int32_t ri = r4 > 12 && sp < VFAST ? (r4 - 12) * (r4 - 12) : 0;
  const int32_t nc = RC[i];
  if (nc == 0) {
    for (int32_t py = ya; py <= yb; py++) {
      const int32_t oy = py * 16 + 8 - cy;
      for (int32_t pxx = xa; pxx <= xb; pxx++) {
        const int32_t ox = pxx * 16 + 8 - cx;
        const int32_t q = ox * ox + oy * oy;
        if (q > rq || q < ri) continue;
        const int32_t t = py * W + pxx;
        if (tn < TLN) TL[tn] = (uint16_t)t;
        tn++;
        uint8_t* o = FB + t * 3;
        if (o[0] < 30) o[0] = 30;
        if (o[1] < 34) o[1] = 34;
        if (o[2] < 42) o[2] = 42;
      }
    }
    return;
  }
  const int32_t base = i * RL;
  for (int32_t k = 0; k < nc; k++) {
    CXK[k] = (RX[base + k] * r4) >> 12;
    CYK[k] = (RY[base + k] * r4) >> 12;
  }
  int32_t np = 0;
  for (int32_t py = ya; py <= yb; py++) {
    const int32_t oy = py * 16 + 8 - cy;
    for (int32_t pxx = xa; pxx <= xb; pxx++) {
      const int32_t ox = pxx * 16 + 8 - cx;
      const int32_t q = ox * ox + oy * oy;
      if (q > rq) continue;
      PXO[np] = ox;
      PYO[np] = oy;
      PQ[np] = q;
      const int32_t t = py * W + pxx;
      if (tn < TLN) TL[tn] = (uint16_t)t;
      tn++;
      PO[np] = t * 3;
      PH[np] = 0;
      PSS[np] = 0;
      np++;
    }
  }
  for (int32_t k = 0; k < nc; k++) {
    const int32_t rx = RX[base + k];
    const int32_t ry = RY[base + k];
    const int32_t f = RF[base + k];
    const int32_t kx = CXK[k];
    const int32_t ky = CYK[k];
    for (int32_t p = 0; p < np; p++) {
      const int32_t vx = PXO[p] - kx;
      const int32_t vy = PYO[p] - ky;
      const int32_t dot = -((vx * rx + vy * ry) >> 12);
      if (dot <= 0) continue;
      const int32_t xx = vx * vx;
      const int32_t yy = vy * vy;
      int32_t d2 = xx + yy;
      if (d2 > 17599) d2 = 17599;
      const int32_t rc = RECIP[d2 >> 2];
      const int32_t a = (f * ((dot * rc) >> 6)) >> 10;
      PH[p] += (a * (((xx - yy) * rc) >> 9)) >> 12;
      PSS[p] += (a * ((vx * vy * rc) >> 8)) >> 12;
    }
  }
  for (int32_t p = 0; p < np; p++) {
    int32_t hx = PH[p];
    int32_t sxy = PSS[p];
    const int32_t q = PQ[p];
    if (hx < 0) hx = -hx;
    if (sxy < 0) sxy = -sxy;
    const int32_t tau = hx > sxy ? hx + ((sxy * 3) >> 3) : sxy + ((hx * 3) >> 3);
    int32_t n = (tau * sc) >> 12;
    if (n > NM - 1) n = NM - 1;
    int32_t cr = MLR[n], cg = MLG[n], cb = MLB[n];
    if (q >= ri) {
      cr += 30;
      cg += 34;
      cb += 42;
      if (cr > 255) cr = 255;
      if (cg > 255) cg = 255;
      if (cb > 255) cb = 255;
    }
    uint8_t* o = FB + PO[p];
    if (cr > o[0]) o[0] = (uint8_t)cr;
    if (cg > o[1]) o[1] = (uint8_t)cg;
    if (cb > o[2]) o[2] = (uint8_t)cb;
  }
}

static void shelves() {
  for (int32_t s = 0; s < NSH; s++) {
    for (int32_t yy = SHY[s]; yy < SHY[s] + 2 && yy < H; yy++) {
      for (int32_t x = SHA[s]; x < SHB[s]; x++) {
        const int32_t t = yy * W + x;
        if (tn < TLN) TL[tn] = (uint16_t)t;
        tn++;
        uint8_t* o = FB + t * 3;
        o[0] = 40;
        o[1] = 38;
        o[2] = 46;
      }
    }
  }
}

template <typename T>
static T* grab(int32_t count) {
  return (T*)PFMem::alloc(count * (int32_t)sizeof(T));
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t tt = Q24 - x2 / 72;
      tt = Q24 - ((x2 * tt) / Q24) / 42;
      tt = Q24 - ((x2 * tt) / Q24) / 20;
      tt = Q24 - ((x2 * tt) / Q24) / 6;
      SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int32_t i = 0; i < NM; i++) {
    int32_t ch[3];
    for (int32_t c = 0; c < 3; c++) {
      int32_t s = 0;
      for (int32_t l = 0; l < 3; l++) {
        const int32_t a = ((i * 32 * 550) / LAM[c * 3 + l]) & 4095;
        const int32_t v = SIN[a];
        s += (v * v) >> 14;
      }
      ch[c] = ((s / 3) * 236) >> 14;
    }
    const int32_t top = ch[0] > ch[1] ? (ch[0] > ch[2] ? ch[0] : ch[2]) : ch[1] > ch[2] ? ch[1] : ch[2];
    MLR[i] = (uint8_t)(top < 20 ? 0 : ch[0]);
    MLG[i] = (uint8_t)(top < 20 ? 0 : ch[1]);
    MLB[i] = (uint8_t)(top < 20 ? 0 : ch[2]);
  }
  if (!RECIP) RECIP = grab<uint16_t>(NRECIP);
  if (!FB) {
    FB = grab<uint8_t>(W * H * 3);
    memset(FB, 0, W * H * 3);
  }
  if (!TL) TL = grab<uint16_t>(TLN);
  if (!X) {
    X = grab<int32_t>(N);
    Y = grab<int32_t>(N);
    VX = grab<int32_t>(N);
    VY = grab<int32_t>(N);
    WS = grab<int32_t>(N);
    R = grab<int32_t>(N);
    U = grab<int32_t>(N);
    ON = grab<int32_t>(N);
    IM = grab<int32_t>(N);
    FX = grab<int32_t>(N);
    FY = grab<int32_t>(N);
    DW = grab<int32_t>(N);
    SXI = grab<int32_t>(N);
    SFS = grab<int32_t>(N);
    SFD = grab<int32_t>(N);
    WFS = grab<int32_t>(N);
    WFD = grab<int32_t>(N);
    WSG = grab<int32_t>(N);
    LFS = grab<int32_t>(N);
    LFD = grab<int32_t>(N);
    LNX = grab<int32_t>(N);
    LNY = grab<int32_t>(N);
    SX = grab<int32_t>(N);
    SY = grab<int32_t>(N);
    ORD = grab<int32_t>(N);
    CA = grab<int32_t>(N);
    CB = grab<int32_t>(N);
  }
  if (!PA) {
    PA = grab<uint8_t>(N * SL);
    XA = grab<int32_t>(N * SL);
    FA = grab<int32_t>(N * SL);
    DA = grab<int32_t>(N * SL);
    UA = grab<int16_t>(N * SL);
    VA = grab<int16_t>(N * SL);
  }
  if (!PB) {
    PB = grab<uint8_t>(N * SL);
    XB = grab<int32_t>(N * SL);
    FBF = grab<int32_t>(N * SL);
    DB = grab<int32_t>(N * SL);
    UB = grab<int16_t>(N * SL);
    VB = grab<int16_t>(N * SL);
  }
  if (!RX) {
    RX = grab<int16_t>(N * RL);
    RY = grab<int16_t>(N * RL);
    RF = grab<int32_t>(N * RL);
  }
  if (!ready() || !Y || !LNY || !SY || !ORD || !XA || !FA || !DA || !UA || !VA || !XB || !FBF || !DB || !UB || !VB || !RY || !RF) {
    FB = nullptr;
    return;
  }
  for (int32_t k = 0; k < NRECIP; k++) {
    const int32_t d = 4 * k + 2 < SOFT ? SOFT : 4 * k + 2;
    RECIP[k] = (uint16_t)(1048576 / d);
  }
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mixK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &ordersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &pourK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &frictionK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  tn = 0;
  shelves();
  memset(RC, 0, sizeof(RC));
  for (int32_t i = 0; i < N; i++) {
    if (ON[i] == 0) continue;
    const int32_t base = i * SL;
    for (int32_t s = 0; s < CA[i]; s++) {
      const int32_t f = DA[base + s];
      if (f < FDRAW) continue;
      const int32_t j = PA[base + s] - 1;
      addContact(i, UA[base + s], VA[base + s], f);
      addContact(j, -UA[base + s], -VA[base + s], f);
    }
    if (SFD[i] >= FDRAW) addContact(i, 0, 4096, SFD[i]);
    if (WFD[i] >= FDRAW) addContact(i, WSG[i] * 4096, 0, WFD[i]);
    if (LFD[i] >= FDRAW) addContact(i, LNX[i], LNY[i], LFD[i]);
  }
  const int32_t sc = 128 + ((k2V * 5) >> 4);
  for (int32_t i = 0; i < N; i++)
    if (ON[i] != 0) drawDisc(i, sc);
  if (tn > TLN) {
    // more LEDs than the list holds: send the whole frame
    const uint8_t* p = FB;
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
    memset(FB, 0, W * H * 3);
    PFCanvas::present();
    return;
  }
  // setFrame() left the frame dark, so only the LEDs drawn are sent, then cleared for the next
  for (int32_t k = 0; k < tn; k++) {
    const int32_t t = TL[k];
    const uint8_t* o = FB + t * 3;
    PFCanvas::setPixel(t & (W - 1), t >> 6, o[0], o[1], o[2]);
  }
  for (int32_t k = 0; k < tn; k++) {
    uint8_t* o = FB + TL[k] * 3;
    o[0] = 0;
    o[1] = 0;
    o[2] = 0;
  }
  PFCanvas::present();
}

}  // namespace Repose
