// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Overhead Lines
// Author:  patternflow-lab
// Lineage: original, pattern round 595
// Twin:    incoming/pattern-study/patterns/overhead-lines.js (the JavaScript is the source of truth)
//
// The device's copy of Overhead Lines, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the sun's
// glow by squared distance, and the birds: thirteen kinds in eight poses, each
// LED of a 20 by 18 box counted from sixteen points, 37 KB from PFMem, with the
// 24 KB frame beside it. A tick walks the 128 birds once. Each bird on a wire
// adds its corner to the wire's 64 columns, two multiplies a column, and the
// wire's two springs are three lines each. A sitting bird looks for its nearest
// neighbour once every sixteen ticks, and spot() reads every bird for each of
// its eight tries, so a landing costs about a thousand compares. A frame is the
// sky one row at a time, the glow by a table, four clouds column by column with
// one division a column, the wires' bands, then each bird's box from the table,
// most of it zero. No libm call runs after setup() and nothing is allocated
// after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OverheadLines {
const char* NAME = "Overhead Lines";
const char* const KNOB_LABELS[4] = {"Hour", "Wires", "Flock", "Slack"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int NB = 128;
constexpr int NWM = 5;
constexpr int WARM = 240;
constexpr int NS = 13;
constexpr int SW = 20, SH = 18;
constexpr int AXP = 10, AYP = 17, AYF = 7;
constexpr int NP = 8;
constexpr int HW = 24, HH = 10, HAX = 12, HAY = 5;
constexpr int32_t XA = -(8 << 8), XB = 72 << 8;
constexpr int32_t WTH = 400;
constexpr int NC = 4;

constexpr int32_t PER[3][25] = {
    {0, -16, 21, 10, 60, 16, -30, 9, 25, -30, 5, 2, -14, -12, -46, 14, 5, -14, -12, -34, 23, 3, 1, -5, 2},
    {0, -23, 25, 18, 60, 20, -48, 13, 37, -47, 12, 5, -18, -14, -37, 9, 8, -18, -14, -37, 9, 8, 2, -7, 3},
    {-2, -34, 39, 28, 60, 30, -69, 18, 53, -64, 17, 8, -30, -21, -57, 12, 14, -30, -21, -57, 12, 14, 5, -12, 5},
};
constexpr int32_t FLY[3][11] = {
    {7, 6, 4, 20, 54, 6, 4, 2, 20, 3, 440},
    {9, 8, 6, 20, 42, 9, 6, 3, 10, 5, 512},
    {13, 11, 8, 32, 68, 13, 10, 6, 16, 9, 760},
};
constexpr int32_t BEAT[5][2] = {{-6, -14}, {-2, -3}, {2, 9}, {-4, 3}, {-2, -1}};

constexpr int32_t SKY[3][2][5][4] = {
    {
        {{84, 140, 210, 0}, {120, 170, 225, 0}, {170, 200, 232, 0}, {200, 215, 230, 0}, {255, 240, 210, 50}},
        {{104, 140, 186, 0}, {142, 168, 200, 0}, {192, 200, 206, 0}, {222, 214, 200, 0}, {255, 230, 190, 70}},
    },
    {
        {{34, 48, 104, 0}, {104, 92, 140, 0}, {232, 146, 92, 0}, {250, 190, 110, 0}, {255, 180, 90, 160}},
        {{40, 40, 100, 0}, {118, 80, 132, 0}, {226, 120, 120, 0}, {248, 168, 130, 0}, {255, 140, 120, 160}},
    },
    {
        {{18, 22, 60, 0}, {34, 32, 78, 0}, {120, 60, 66, 0}, {190, 96, 54, 0}, {255, 110, 50, 120}},
        {{20, 18, 64, 0}, {44, 30, 80, 0}, {100, 50, 80, 0}, {170, 80, 80, 0}, {240, 90, 90, 110}},
    },
};
constexpr int32_t STOP[4] = {0, 48, 96, 127};
constexpr int32_t CLOUD[3][2][2][3] = {
    {{{250, 250, 252}, {172, 184, 204}}, {{224, 226, 232}, {160, 164, 178}}},
    {{{100, 82, 130}, {255, 178, 112}}, {{112, 74, 118}, {250, 140, 128}}},
    {{{30, 26, 48}, {176, 72, 50}}, {{34, 26, 52}, {132, 56, 70}}},
};

constexpr int32_t K_ELB[3] = {1630, 2610, 5000};
constexpr int32_t K_MASS[3] = {128, 256, 600};
constexpr int32_t K_VMAX[3] = {250, 150, 96};
constexpr int32_t K_WB[3] = {7600, 5400, 2700};
constexpr int32_t K_GLIDE[3] = {2, 1, 0};
constexpr int32_t K_AIR[3] = {620, 380, 150};
constexpr int32_t K_LEAVE[3] = {40, 80, 190};
constexpr int32_t K_GROUP[3] = {5, 4, 2};
constexpr int32_t F_OCC[3] = {24, 200, 440};
constexpr int32_t F_FLUSH[3] = {3600, 1800, 1200};
constexpr int32_t DWMIN = 600, DWR = 1800;
constexpr int32_t ALL = 110;
constexpr int32_t F_ELB[3] = {320, 256, 190};
constexpr int32_t S_SAG[3] = {600, 28000, 90000};
constexpr int32_t S_TENT[3] = {16, 180, 1400};
constexpr int32_t S_K1[3] = {700, 180, 40};
constexpr int32_t S_C1[3] = {240, 60, 18};
constexpr int32_t S_KICK[3] = {20, 80, 200};
constexpr int32_t NSAG[5] = {256, 256, 256, 192, 154};

// knobs, opening where the Lab opens them
float hourK = 0.0f;
float wiresK = 2.0f;
float flockK = 0.0f;
float slackK = 0.06f;

static int16_t SN[4096];
static uint16_t GLT[1024];
static int32_t U[W], PW[W], S2[W];
static int32_t SEG[H], SF[H], SR[H], SG[H], SB[H], DY2[H];
static uint8_t HAWK[HH * HW];
static uint8_t* SPR = nullptr;  // the birds' boxes, from PFMem
static uint8_t* FB = nullptr;   // the frame, from PFMem

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t hr = 0, ni = 2, fl = 0, sl = 0, n = 3;
static int32_t ST[NB], X[NB], Y[NB], VX[NB], VY[NB], WI[NB], PX[NB], F[NB], PH[NB], TM[NB], DW[NB];
static int32_t PO[NB], PT[NB], OX[NB], OY[NB], HX0[NB], EX[NB], EY[NB], NX[NB], LD[NB];
static int32_t WO[NWM], WTL[NWM], A[NWM], VA[NWM], B[NWM], VB[NWM];
static int32_t YW[NWM * W], DEF[NWM * W];
static int32_t ft = 0, ht = 0, hk = 0, hx = 0, hy = 0, hv = 0, hp = 0, quiet = 0, occ = 256, ot = 0;
static int32_t fa = 0, fb = 0, fc = 0, fr = 0, pv = 0, pw = 0, sa = 0, cw = 1;
static int32_t CX[NC], CY[NC], CL[NC], CT[NC], CV[NC], CP[NC];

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
static inline int32_t at3(const int32_t* P, int32_t v) {
  return v < 0 ? P[0] + (((P[1] - P[0]) * (v + 256)) >> 8) : P[1] + (((P[2] - P[1]) * v) >> 8);
}
static inline int32_t ab(int32_t v) { return v < 0 ? -v : v; }

// ---- the birds' shapes, counted in setup ----
static inline int32_t kpP(int32_t k, int j) {
  return k <= 6 ? PER[0][j] + ((PER[1][j] - PER[0][j]) * k) / 6 : PER[1][j] + ((PER[2][j] - PER[1][j]) * (k - 6)) / 6;
}
static inline int32_t kpF(int32_t k, int j) {
  return k <= 6 ? FLY[0][j] + ((FLY[1][j] - FLY[0][j]) * k) / 6 : FLY[1][j] + ((FLY[2][j] - FLY[1][j]) * (k - 6)) / 6;
}

static bool inEll(int32_t x, int32_t y, int32_t cx, int32_t cy, int32_t rx, int32_t ry, int32_t tilt) {
  const int32_t dx = x - cx;
  const int32_t dy = y - cy + ((dx * tilt) >> 8);
  const int32_t a = dx * ry, b = dy * rx, c = rx * ry;
  return a * a + b * b <= c * c;
}
static bool inCap(int32_t x, int32_t y, int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t r1, int32_t r2) {
  if (r1 <= 0 && r2 <= 0) return false;
  const int32_t abx = bx - ax, aby = by - ay;
  const int32_t apx = x - ax, apy = y - ay;
  const int32_t den = abx * abx + aby * aby;
  const int32_t t = apx * abx + apy * aby;
  int32_t d2, r;
  if (den == 0 || t <= 0) {
    d2 = apx * apx + apy * apy;
    r = r1;
  } else if (t >= den) {
    const int32_t qx = x - bx, qy = y - by;
    d2 = qx * qx + qy * qy;
    r = r2;
  } else {
    d2 = apx * apx + apy * apy - (t * t) / den;
    r = r1 + ((r2 - r1) * t) / den;
  }
  return d2 <= r * r;
}

static bool sitting(int32_t k, int32_t pose, int32_t x, int32_t y) {
  const int32_t bcx = kpP(k, 0), bcy = kpP(k, 1), brx = kpP(k, 2), bry = kpP(k, 3);
  if (inEll(x, y, bcx, bcy, brx, bry, kpP(k, 4))) return true;
  int32_t hx_ = kpP(k, 5), hy_ = kpP(k, 6), kx = kpP(k, 8), ky = kpP(k, 9);
  if (pose == 1) {
    const int32_t back = hx_ - bcx;
    hx_ = bcx + (back >> 2);
    hy_ = hy_ + 2;
    kx = hx_ - (kx - kpP(k, 5));
    ky = hy_ + (ky - kpP(k, 6));
  }
  if (inEll(x, y, hx_, hy_, kpP(k, 7), kpP(k, 7), 0)) return true;
  if (inEll(x, y, kx, ky, kpP(k, 10), kpP(k, 11), 0)) return true;
  if (inCap(x, y, kpP(k, 12), kpP(k, 13), kpP(k, 14), kpP(k, 15), kpP(k, 16), kpP(k, 16) - 1)) return true;
  if (inCap(x, y, kpP(k, 17), kpP(k, 18), kpP(k, 19), kpP(k, 20), kpP(k, 21), kpP(k, 21))) return true;
  if (inCap(x, y, kpP(k, 22), kpP(k, 23), kpP(k, 22), 0, kpP(k, 24), kpP(k, 24))) return true;
  if (pose == 2) {
    const int32_t f = kpF(k, 10);
    const int32_t sx = bcx + 2, sy = bcy - (bry >> 1);
    const int32_t r1 = kpF(k, 5), r2 = kpF(k, 6);
    if (inCap(x, y, sx, sy, sx - ((10 * f) >> 8), sy - ((22 * f) >> 8), r1, r2)) return true;
    if (inCap(x, y, sx - 3, sy, sx - ((18 * f) >> 8), sy - ((17 * f) >> 8), r1, r2)) return true;
  }
  return false;
}

static bool flying(int32_t k, int32_t beat, int32_t x, int32_t y) {
  const int32_t f = kpF(k, 10);
  if (inEll(x, y, 0, 0, kpF(k, 0), kpF(k, 1), 0)) return true;
  if (inCap(x, y, 0, 1, 0, kpF(k, 8), kpF(k, 9), 1)) return true;
  const int32_t ye = (BEAT[beat][0] * f) >> 8, yt = (BEAT[beat][1] * f) >> 8;
  for (int32_t side = -1; side <= 1; side += 2) {
    const int32_t sx = side * kpF(k, 2), ex = side * kpF(k, 3), tx = side * kpF(k, 4);
    if (inCap(x, y, sx, -1, ex, -1 + ye, kpF(k, 5), kpF(k, 6))) return true;
    if (inCap(x, y, ex, -1 + ye, tx, -1 + yt, kpF(k, 6), kpF(k, 7))) return true;
  }
  return false;
}

static bool hawkAt(int32_t x, int32_t y) {
  if (inCap(x, y, 0, -8, 0, 10, 4, 4)) return true;
  if (inEll(x, y, 0, -11, 4, 4, 0)) return true;
  if (inCap(x, y, 0, 10, 0, 22, 5, 7)) return true;
  for (int32_t side = -1; side <= 1; side += 2) {
    if (inCap(x, y, side * 4, -3, side * 34, -6, 7, 5)) return true;
    if (inCap(x, y, side * 34, -6, side * 58, -1, 5, 2)) return true;
  }
  return false;
}

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 1024; i++) GLT[i] = (uint16_t)(24576 / (96 + i));
  for (int32_t x = 0; x < W; x++) {
    const int32_t u = (((x << 8) + 128 - XA) * 4096) / (XB - XA);
    U[x] = u;
    PW[x] = (4 * u * (4096 - u)) >> 12;
    S2[x] = SN[u & 4095] >> 2;
  }
  for (int32_t y = 0; y < H; y++) {
    int32_t seg = 0;
    while (seg < 2 && y > STOP[seg + 1]) seg++;
    SEG[y] = seg;
    SF[y] = ((y - STOP[seg]) * 256) / (STOP[seg + 1] - STOP[seg]);
  }
  for (int32_t j = 0; j < HH; j++)
    for (int32_t i = 0; i < HW; i++) {
      int32_t c = 0;
      for (int32_t b = 0; b < 4; b++)
        for (int32_t a = 0; a < 4; a++)
          if (hawkAt((i - HAX) * 8 + 1 + 2 * a, (j - HAY) * 8 + 1 + 2 * b)) c++;
      HAWK[j * HW + i] = (uint8_t)c;
    }
}

static void sprites() {
  for (int32_t k = 0; k < NS; k++)
    for (int32_t p = 0; p < NP; p++)
      for (int32_t j = 0; j < SH; j++)
        for (int32_t i = 0; i < SW; i++) {
          int32_t c = 0;
          for (int32_t b = 0; b < 4; b++)
            for (int32_t a = 0; a < 4; a++) {
              const int32_t x = (i - AXP) * 8 + 1 + 2 * a;
              if (p < 3) {
                if (sitting(k, p, x, (j - AYP) * 8 + 1 + 2 * b)) c++;
              } else if (flying(k, p - 3, x, (j - AYF) * 8 + 1 + 2 * b))
                c++;
            }
          SPR[((k * NP + p) * SH + j) * SW + i] = (uint8_t)c;
        }
}

// ---- the evening ----
static inline int32_t kindOf() { return ((hr + 256) * 12 + 256) >> 9; }
static inline int32_t elbOf() { return (at3(K_ELB, hr) * at3(F_ELB, fl)) >> 8; }

static void cloud(int32_t c, bool edge) {
  CL[c] = (14 + rndi(22)) << 8;
  CT[c] = (3 + rndi(4)) << 8;
  CY[c] = (8 + rndi(84)) << 8;
  CV[c] = 3 + rndi(6);
  CP[c] = rndi(4096);
  if (edge)
    CX[c] = cw > 0 ? -CL[c] : (W << 8) + CL[c];
  else
    CX[c] = rndi(W << 8);
}

static bool spot(int32_t elb, int32_t i) {
  for (int32_t tries = 0; tries < 8; tries++) {
    const int32_t w = rndi(n);
    int32_t x;
    const int32_t j = rndi(NB);
    if ((tries & 1) == 0 && ST[j] == 1 && WI[j] == w) {
      x = PX[j] + ((rnd() & 1) ? elb : -elb);
      x += rndi(160) - 80;
    } else
      x = (4 << 8) + rndi(56 << 8);
    if (x < 4 << 8 || x > 59 << 8) continue;
    bool ok = true;
    for (int32_t q = 0; q < NB && ok; q++) {
      if (q == i) continue;
      const int32_t st = ST[q];
      if ((st == 1 || st == 2 || st == 5 || st == 6) && WI[q] == w && ab(PX[q] - x) < elb) ok = false;
    }
    if (ok) {
      WI[i] = w;
      PX[i] = x;
      return true;
    }
  }
  return false;
}

static void lift(int32_t i, bool leave) {
  const int32_t vmax = at3(K_VMAX, hr);
  VY[i] = -((vmax * 3) >> 2) - rndi(vmax >> 2);
  VX[i] = F[i] * (vmax >> 1) + rndi(vmax) - (vmax >> 1);
  if (leave) {
    ST[i] = 4;
    const uint32_t side = rnd() & 1;
    EX[i] = side ? 84 << 8 : -(20 << 8);
    EY[i] = -(10 << 8) - rndi(30 << 8);
  } else {
    ST[i] = 3;
    TM[i] = at3(K_AIR, hr) + rndi(200);
    OX[i] = rndi(52 << 8) - (26 << 8);
    OY[i] = rndi(44 << 8) - (22 << 8);
  }
}

static void arrive(int32_t i) {
  const uint32_t side = rnd() & 1;
  X[i] = side ? 72 << 8 : -(8 << 8);
  Y[i] = (4 + rndi(60)) << 8;
  VX[i] = side ? -100 : 100;
  VY[i] = 0;
  F[i] = side ? -1 : 1;
  PH[i] = rndi(65536);
  PO[i] = 0;
  if (spot(elbOf(), i))
    ST[i] = 2;
  else {
    ST[i] = 3;
    TM[i] = 120 + rndi(240);
    OX[i] = rndi(52 << 8) - (26 << 8);
    OY[i] = rndi(44 << 8) - (22 << 8);
  }
}

static void settle(int32_t i) {
  ST[i] = 1;
  X[i] = PX[i];
  DW[i] = DWMIN + rndi(DWR);
  PO[i] = 2;
  PT[i] = 10 + rndi(10);
  const int32_t w = WI[i];
  const int32_t m = at3(K_MASS, hr);
  const int32_t kick = (m * at3(S_KICK, sl)) >> 8;
  const int32_t x = PX[i] >> 8;
  VA[w] += (kick * PW[x]) >> 12;
  VB[w] += (kick * S2[x]) >> 12;
}

static void fright(int32_t w, int32_t x0, int32_t leaveAdd) {
  for (int32_t i = 0; i < NB; i++) {
    if ((ST[i] == 1 || ST[i] == 5) && (w < 0 || WI[i] == w)) {
      ST[i] = 6;
      TM[i] = (ab(X[i] - x0) >> 9) + rndi(6);
      NX[i] = leaveAdd;
    }
  }
}

static void wires() {
  const int32_t sag = (at3(S_SAG, sl) * NSAG[n - 1]) >> 8;
  const int32_t k1 = at3(S_K1, sl), c1 = at3(S_C1, sl);
  const int32_t am = (((at3(S_TENT, sl) * at3(K_MASS, hr)) >> 8) * NSAG[n - 1]) >> 8;
  for (int32_t p = 0; p < n * W; p++) DEF[p] = 0;
  for (int32_t i = 0; i < NB; i++) {
    const int32_t st = ST[i];
    const bool on = st == 1 || st == 5 || st == 6;
    const int32_t ld = LD[i];
    if (!on && ld == 0) continue;
    const int32_t nl = on ? ld + ((259 - ld) >> 2) : ld - ((ld + 3) >> 2);
    LD[i] = nl;
    const int32_t w = WI[i];
    if (w >= n) continue;
    int32_t bx = (st == 5 ? X[i] : PX[i]) >> 8;
    bx = bx < 0 ? 0 : bx > W - 1 ? W - 1 : bx;
    const int32_t v = U[bx];
    A[w] -= (((am * (nl - ld)) >> 8) * (2 * (v < 2048 ? v : 4096 - v))) >> 8;
    if (nl == 0) continue;
    const int32_t a = (am * nl) >> 8;
    int32_t* D = DEF + w * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t u = U[x];
      D[x] += (a * (u < v ? (4 * u * (4096 - v)) >> 12 : (4 * v * (4096 - u)) >> 12)) >> 12;
    }
  }
  for (int32_t w = 0; w < n; w++) {
    VA[w] += -((A[w] * k1) >> 12) - ((VA[w] * c1) >> 12);
    A[w] += VA[w];
    VB[w] += -((B[w] * k1 * 4) >> 12) - ((VB[w] * c1 * 2) >> 12);
    B[w] += VB[w];
    const int32_t d = sag + A[w];
    const int32_t yc = 20 + ((2 * w + 1) * 92) / (2 * n) + WO[w];
    const int32_t ya = (yc << 8) + (WTL[w] << 8) - ((sag * 115) >> 12);
    const int32_t yb = (yc << 8) - (WTL[w] << 8) - ((sag * 115) >> 12);
    const int32_t d8 = d >> 4, b8 = B[w] >> 4;
    for (int32_t x = 0; x < W; x++)
      YW[w * W + x] = ya + (((yb - ya) * U[x]) >> 12) + ((d8 * PW[x]) >> 12) + ((b8 * S2[x]) >> 12) + DEF[w * W + x];
  }
}

static void steer(int32_t i, int32_t tx, int32_t ty, int32_t vmax) {
  int32_t dx = (tx - X[i]) >> 4, dy = (ty - Y[i]) >> 4;
  dx = dx > vmax ? vmax : dx < -vmax ? -vmax : dx;
  dy = dy > vmax ? vmax : dy < -vmax ? -vmax : dy;
  VX[i] += ((dx - VX[i]) * 40) >> 8;
  VY[i] += ((dy - VY[i]) * 40) >> 8;
  X[i] += VX[i];
  Y[i] += VY[i];
}

static inline int32_t yw(int32_t i) { return YW[WI[i] * W + (PX[i] >> 8)]; }

static void tick() {
  T++;
  const int32_t elb = elbOf(), vmax = at3(K_VMAX, hr), wb = at3(K_WB, hr);
  wires();

  fa = (fa + 30757) & 0xffffff;
  fb = (fb + 48373) & 0xffffff;
  fc = (fc + 8668) & 0xffffff;
  fr = (fr + 13981) & 0xffffff;
  const int32_t fcx = (32 << 8) + ((5120 * SN[fa >> 12]) >> 14) + ((1536 * SN[fc >> 12]) >> 14);
  const int32_t fcy = (34 << 8) + ((4096 * SN[fb >> 12]) >> 14) + ((1280 * SN[(fc >> 12) ^ 1024]) >> 14);
  const int32_t rcs = SN[((fr >> 12) + 1024) & 4095], rsn = SN[fr >> 12];

  if (--ft <= 0) {
    const int32_t fm = at3(F_FLUSH, fl);
    ft = (fm >> 1) + rndi(fm);
    if (rndi(256) < ALL)
      fright(-1, rndi(64 << 8), 0);
    else {
      const int32_t w = rndi(n);
      fright(w, rndi(64 << 8), 0);
    }
  }
  if (hk) {
    hx += hv;
    hp = (hp + 20000) & 0xffffff;
    hy += (SN[hp >> 12] * 3) >> 14;
    const int32_t h8 = hx >> 8;
    if (hk == 1 && h8 > -6 && h8 < 70) {
      hk = 2;
      fright(-1, hx, 120);
      quiet = 600 + rndi(600);
    }
    if ((hv > 0 && h8 > 90) || (hv < 0 && h8 < -26)) hk = 0;
  } else if (--ht <= 0) {
    ht = 4500 + rndi(9000);
    hk = 1;
    const uint32_t side = rnd() & 1;
    hx = side ? 92 << 8 : -(28 << 8);
    hv = side ? -90 : 90;
    hy = (10 + rndi(30)) << 8;
  }

  if (--ot <= 0) {
    ot = 300;
    occ += rndi(65) - 32;
    occ = occ < 170 ? 170 : occ > 340 ? 340 : occ;
  }
  int32_t na = 0;
  for (int32_t i = 0; i < NB; i++)
    if (ST[i] != 0 && ST[i] != 4) na++;
  const int32_t cap = ((57 << 8) / elb) * n;
  const int32_t want = (cap * ((at3(F_OCC, fl) * occ) >> 8)) >> 8;
  if (quiet > 0)
    quiet--;
  else if (na < want && rndi(65536) < (want - na) * 300) {
    int32_t g = 1 + rndi(at3(K_GROUP, hr));
    for (int32_t i = 0; i < NB && g > 0; i++)
      if (ST[i] == 0) {
        arrive(i);
        g--;
      }
  }

  for (int32_t i = 0; i < NB; i++) {
    const int32_t st = ST[i];
    if (st == 0) continue;
    if (st == 1) {
      X[i] = PX[i];
      const int32_t y = yw(i);
      const int32_t vy = y - Y[i];
      if (ab(vy - VY[i]) > 24 && PO[i] != 2) {
        PO[i] = 2;
        PT[i] = 8 + rndi(10);
      }
      VY[i] = vy;
      Y[i] = y;
      if (--DW[i] <= 0) {
        lift(i, rndi(256) < 128);
        continue;
      }
      if (--PT[i] <= 0) {
        PO[i] = rndi(5) == 0 ? 1 : 0;
        PT[i] = 60 + rndi(300);
        if (rndi(4) == 0) F[i] = -F[i];
      }
      if (((T + i) & 15) == 0) {
        int32_t best = 1 << 30, bd = 0;
        for (int32_t q = 0; q < NB; q++) {
          if (q == i) continue;
          const int32_t sq = ST[q];
          if ((sq == 1 || sq == 5 || sq == 2) && WI[q] == WI[i]) {
            const int32_t d = PX[q] - PX[i];
            if (ab(d) < best) {
              best = ab(d);
              bd = d;
            }
          }
        }
        if (best < elb - 128) {
          const int32_t to = PX[i] + (bd > 0 ? -(elb - best + 64) : elb - best + 64);
          if (to < 3 << 8 || to > 60 << 8)
            lift(i, true);
          else {
            ST[i] = 5;
            HX0[i] = PX[i];
            PX[i] = to;
            TM[i] = 0;
          }
          continue;
        }
        if (sl > 0 && ((T + i * 7) & 31) == 0 && rndi(256) < sl) {
          const int32_t x = PX[i] >> 8;
          const int32_t xl = x < 3 ? 0 : x - 3, xr = x > 60 ? 63 : x + 3;
          const int32_t slope = YW[WI[i] * W + xr] - YW[WI[i] * W + xl];
          if (ab(slope) > 300 - sl) {
            const int32_t to = PX[i] + (slope > 0 ? elb >> 1 : -(elb >> 1));
            bool ok = to >= 3 << 8 && to <= 60 << 8;
            for (int32_t q = 0; q < NB && ok; q++) {
              if (q == i) continue;
              const int32_t sq = ST[q];
              if ((sq == 1 || sq == 5 || sq == 2) && WI[q] == WI[i] && ab(PX[q] - to) < elb) ok = false;
            }
            if (ok) {
              ST[i] = 5;
              HX0[i] = PX[i];
              PX[i] = to;
              TM[i] = 0;
              F[i] = slope > 0 ? 1 : -1;
            }
          }
        }
      }
    } else if (st == 5) {
      const int32_t t = ++TM[i];
      X[i] = HX0[i] + (((PX[i] - HX0[i]) * t) >> 4);
      Y[i] = YW[WI[i] * W + (X[i] >> 8)] - t * (16 - t) * 6;
      PO[i] = 2;
      if (t >= 16) {
        ST[i] = 1;
        PO[i] = 0;
        PT[i] = 30 + rndi(120);
      }
    } else if (st == 6) {
      X[i] = PX[i];
      Y[i] = yw(i);
      if (TM[i] < 4) PO[i] = 2;
      if (--TM[i] <= 0) lift(i, rndi(256) < at3(K_LEAVE, hr) + NX[i]);
    } else if (st == 2) {
      const int32_t ty = yw(i);
      const int32_t dx = PX[i] - X[i], dy = ty - Y[i];
      if (ab(dx) < 512 && ab(dy) < 512) {
        X[i] += dx >> 2;
        Y[i] += dy >> 2;
        VX[i] = 0;
        VY[i] = 0;
        if (ab(dx) < 48 && ab(dy) < 48) settle(i);
      } else {
        steer(i, PX[i], ty - 256, vmax);
        if (dx > 64)
          F[i] = 1;
        else if (dx < -64)
          F[i] = -1;
      }
      PH[i] = (PH[i] + wb + (i & 7) * 40) & 0xffffff;
    } else if (st == 3) {
      const int32_t ox = OX[i], oy = OY[i];
      const int32_t tx = fcx + ((ox * rcs - oy * rsn) >> 14);
      const int32_t ty = fcy + (((ox * rsn + oy * rcs) >> 14) >> 1);
      steer(i, tx, ty, vmax);
      PH[i] = (PH[i] + wb + (i & 7) * 40) & 0xffffff;
      if (--TM[i] <= 0) {
        if (spot(elb, i))
          ST[i] = 2;
        else if (rndi(4) == 0)
          lift(i, true);
        else
          TM[i] = 60 + rndi(120);
      }
    } else if (st == 4) {
      steer(i, EX[i], EY[i], vmax);
      PH[i] = (PH[i] + wb + (i & 7) * 40) & 0xffffff;
      if (X[i] < -(16 << 8) || X[i] > 80 << 8 || Y[i] < -(14 << 8)) ST[i] = 0;
    }
  }

  for (int32_t c = 0; c < NC; c++) {
    CX[c] += cw * CV[c];
    if (CX[c] - CL[c] > W << 8 || CX[c] + CL[c] < 0) cloud(c, true);
  }
  pv = (pv + 4441) & 0xffffff;
  pw = (pw + 1847) & 0xffffff;
  sa = (sa + 2731) & 0xffffff;
}

void setup() {
  tables();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!SPR) {
    SPR = (uint8_t*)PFMem::alloc((size_t)NS * NP * SH * SW);
    if (SPR) sprites();
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hourK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &wiresK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &flockK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slackK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !SPR) return;
  hr = knob256(hourK, -256, 256);
  int32_t nk = (knob256(wiresK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  fl = knob256(flockK, -256, 256);
  sl = knob256(slackK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ni = nk;
    n = nk + 1;
    for (int32_t w = 0; w < NWM; w++) {
      WO[w] = rndi(9) - 4;
      WTL[w] = rndi(11) - 5;
    }
    ft = 900 + rndi(1800);
    ht = 3000 + rndi(6000);
    pv = rndi(65536) << 8;
    pw = rndi(65536) << 8;
    sa = rndi(65536) << 8;
    cw = (rnd() & 1) ? 1 : -1;
    for (int32_t c = 0; c < NC; c++) cloud(c, false);
    fa = rndi(65536) << 8;
    fb = rndi(65536) << 8;
    wires();
    const int32_t elb = elbOf();
    const int32_t cap = ((57 << 8) / elb) * n;
    const int32_t want = (cap * at3(F_OCC, fl)) >> 8;
    for (int32_t i = 0; i < want && i < NB; i++) {
      F[i] = (rnd() & 1) ? 1 : -1;
      PH[i] = rndi(65536);
      if (i < cap) {
        if (!spot(elb, i)) continue;
        ST[i] = 1;
        X[i] = PX[i];
        Y[i] = YW[WI[i] * W + (PX[i] >> 8)];
        LD[i] = 256;
        DW[i] = rndi(DWMIN + DWR);
        PT[i] = rndi(300);
      } else {
        ST[i] = 3;
        TM[i] = 60 + rndi(240);
        OX[i] = rndi(52 << 8) - (26 << 8);
        OY[i] = rndi(44 << 8) - (22 << 8);
        X[i] = (32 << 8) + OX[i];
        Y[i] = (34 << 8) + (OY[i] >> 1);
      }
    }
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nk != ni) {
    const int32_t nn = nk + 1;
    for (int32_t i = 0; i < NB; i++) {
      const int32_t st = ST[i];
      if ((st == 2 || st == 6 || st == 1 || st == 5) && WI[i] >= nn) {
        if (st == 2) {
          ST[i] = 3;
          TM[i] = 60;
        } else
          lift(i, false);
      }
    }
    for (int32_t w = n; w < nn; w++) {
      A[w] = 0;
      VA[w] = 0;
      B[w] = 0;
      VB[w] = 0;
    }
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

// ---- the picture ----
static void sprite(int32_t k, int32_t pose, int32_t bx, int32_t by, int32_t ay, bool flip) {
  const uint8_t* S = SPR + (k * NP + pose) * SH * SW;
  for (int32_t j = 0; j < SH; j++) {
    const int32_t y = by - ay + j;
    if (y < 0 || y >= H) continue;
    const uint8_t* row = S + j * SW;
    for (int32_t i = 0; i < SW; i++) {
      const int32_t c = row[flip ? SW - 1 - i : i];
      if (!c) continue;
      const int32_t x = bx - AXP + i;
      if (x < 0 || x >= W) continue;
      uint8_t* p = FB + (y * W + x) * 3;
      p[0] = (uint8_t)(p[0] - (((p[0] - 12) * c) >> 4));
      p[1] = (uint8_t)(p[1] - (((p[1] - 10) * c) >> 4));
      p[2] = (uint8_t)(p[2] - (((p[2] - 14) * c) >> 4));
    }
  }
}

static inline int32_t mixSky(int32_t h, int32_t a, int32_t b, int32_t wv) {
  return SKY[h][0][a][b] + (((SKY[h][1][a][b] - SKY[h][0][a][b]) * wv) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !SPR) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the sky's rows: each hour's two weathers blended, then the hours by the knob
  const int32_t wv = 128 + ((80 * SN[pv >> 12] + 48 * SN[pw >> 12]) >> 14);
  int32_t HC[3];
  for (int32_t y = 0; y < H; y++) {
    const int32_t seg = SEG[y], f = SF[y];
    for (int32_t c = 0; c < 3; c++) {
      for (int32_t h = 0; h < 3; h++) {
        const int32_t a = mixSky(h, seg, c, wv), b = mixSky(h, seg + 1, c, wv);
        HC[h] = a + (((b - a) * f) >> 8);
      }
      const int32_t v = at3(HC, hr);
      if (c == 0)
        SR[y] = v;
      else if (c == 1)
        SG[y] = v;
      else
        SB[y] = v;
    }
    const int32_t dy = 150 - y;
    DY2[y] = dy * dy;
  }
  int32_t GC[4];
  for (int32_t c = 0; c < 4; c++) {
    for (int32_t h = 0; h < 3; h++) HC[h] = mixSky(h, 4, c, wv);
    GC[c] = at3(HC, hr);
  }
  const int32_t gr = (GC[0] * GC[3]) >> 8, gg = (GC[1] * GC[3]) >> 8, gb = (GC[2] * GC[3]) >> 8;
  const int32_t sunx = 32 + ((30 * SN[sa >> 12]) >> 14);
  for (int32_t y = 0; y < H; y++) {
    const int32_t r0 = SR[y], g0 = SG[y], b0 = SB[y], dy2 = DY2[y];
    uint8_t* p = FB + y * W * 3;
    for (int32_t x = 0; x < W; x++, p += 3) {
      const int32_t dx = x - sunx;
      int32_t gi = (dx * dx + dy2) >> 4;
      if (gi > 1023) gi = 1023;
      const int32_t g = GLT[gi] - 15;
      int32_t r = r0, g2 = g0, b = b0;
      if (g > 0) {
        r += (gr * g) >> 8;
        g2 += (gg * g) >> 8;
        b += (gb * g) >> 8;
      }
      p[0] = (uint8_t)(r > 255 ? 255 : r);
      p[1] = (uint8_t)(g2 > 255 ? 255 : g2);
      p[2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the clouds, coloured like the hour from their tops to their undersides
  int32_t CC[6];
  for (int32_t c = 0; c < 6; c++) {
    const int32_t e = c < 3 ? 0 : 1, ch = c - e * 3;
    for (int32_t h = 0; h < 3; h++)
      HC[h] = CLOUD[h][0][e][ch] + (((CLOUD[h][1][e][ch] - CLOUD[h][0][e][ch]) * wv) >> 8);
    CC[c] = at3(HC, hr);
  }
  for (int32_t c = 0; c < NC; c++) {
    const int32_t cx = CX[c], cl = CL[c], ct = CT[c], cy = CY[c], cp = CP[c];
    int32_t x0 = (cx - cl) >> 8, x1 = (cx + cl) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t ux = (((x << 8) + 128 - cx) * 256) / cl;
      const int32_t e = 256 - ((ux * ux) >> 8);
      if (e <= 0) continue;
      int32_t lm = 160 + ((SN[(cp + x * 170) & 4095] + (SN[(cp * 3 + x * 430) & 4095] >> 1)) >> 7);
      if (lm < 40) lm = 40;
      const int32_t top = cy - ((((ct * e) >> 8) * lm) >> 8);
      const int32_t bot = cy + ((ct * e) >> 10);
      const int32_t span = bot - top;
      if (span < 64) continue;
      const int32_t inv = 16777216 / span;
      int32_t y = top >> 8;
      if (y < 0) y = 0;
      for (; (y << 8) < bot && y < H; y++) {
        const int32_t yc = (y << 8) + 128;
        int32_t a = yc - top;
        if (bot - yc < a) a = bot - yc;
        a = a < 0 ? 0 : a > 256 ? 256 : a;
        a = (a * 200) >> 8;
        int32_t t = ((yc - top) * inv) >> 16;
        t = t > 256 ? 256 : t;
        uint8_t* p = FB + (y * W + x) * 3;
        p[0] = (uint8_t)(p[0] + ((((CC[0] + (((CC[3] - CC[0]) * t) >> 8)) - p[0]) * a) >> 8));
        p[1] = (uint8_t)(p[1] + ((((CC[1] + (((CC[4] - CC[1]) * t) >> 8)) - p[1]) * a) >> 8));
        p[2] = (uint8_t)(p[2] + ((((CC[2] + (((CC[5] - CC[2]) * t) >> 8)) - p[2]) * a) >> 8));
      }
    }
  }
  // the wires, a dark band under the line, stretched in each column from halfway to the column
  // before to halfway to the next
  for (int32_t w = 0; w < n; w++) {
    const int32_t* L = YW + w * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t yq = L[x];
      const int32_t yp = x > 0 ? L[x - 1] : yq + yq - L[x + 1];
      const int32_t yn = x < W - 1 ? L[x + 1] : yq + yq - L[x - 1];
      const int32_t a = (yp + yq) >> 1, b = (yq + yn) >> 1;
      int32_t lo = a < b ? a : b, hi = a < b ? b : a;
      if (yq < lo) lo = yq;
      if (yq > hi) hi = yq;
      hi += WTH;
      int32_t y = lo >> 8;
      if (y < 0) y = 0;
      for (; (y << 8) < hi && y < H; y++) {
        const int32_t top = y << 8, bot = top + 256;
        const int32_t c = (bot < hi ? bot : hi) - (top > lo ? top : lo);
        const int32_t al = (c * 230) >> 8;
        uint8_t* p = FB + (y * W + x) * 3;
        p[0] = (uint8_t)(p[0] - (((p[0] - 16) * al) >> 8));
        p[1] = (uint8_t)(p[1] - (((p[1] - 13) * al) >> 8));
        p[2] = (uint8_t)(p[2] - (((p[2] - 16) * al) >> 8));
      }
    }
  }
  // the birds
  const int32_t k = kindOf();
  const int32_t glide = at3(K_GLIDE, hr);
  for (int32_t i = 0; i < NB; i++) {
    const int32_t st = ST[i];
    if (st == 0) continue;
    const int32_t bx = (X[i] + 128) >> 8, by = (Y[i] + 128) >> 8;
    if (st == 1 || st == 5 || st == 6)
      sprite(k, PO[i], bx, by, AYP, F[i] < 0);
    else if (st == 2 && ab(PX[i] - X[i]) < 1024 && ab(YW[WI[i] * W + (PX[i] >> 8)] - Y[i]) < 1024)
      sprite(k, 2, bx, by, AYP, F[i] < 0);
    else {
      const int32_t beat = PH[i] >> 14;
      const bool gl = (((beat >> 2) + i) & 3) < glide;
      sprite(k, gl ? 7 : 3 + (beat & 3), bx, by, AYF, false);
    }
  }
  if (hk) {
    const int32_t h8 = hx >> 8, hy8 = hy >> 8;
    for (int32_t j = 0; j < HH; j++) {
      const int32_t y = hy8 - HAY + j;
      if (y < 0 || y >= H) continue;
      for (int32_t i = 0; i < HW; i++) {
        const int32_t c = HAWK[j * HW + i];
        if (!c) continue;
        const int32_t x = h8 - HAX + i;
        if (x < 0 || x >= W) continue;
        uint8_t* p = FB + (y * W + x) * 3;
        p[0] = (uint8_t)(p[0] - (((p[0] - 10) * c) >> 4));
        p[1] = (uint8_t)(p[1] - (((p[1] - 8) * c) >> 4));
        p[2] = (uint8_t)(p[2] - (((p[2] - 10) * c) >> 4));
      }
    }
  }
  const uint8_t* p = FB;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}

}  // namespace OverheadLines
