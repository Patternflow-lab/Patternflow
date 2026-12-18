// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tumble Dry
// Author:  patternflow-lab
// Lineage: original, pattern round 593
// Twin:    incoming/pattern-study/patterns/tumble-dry.js (the JavaScript is the source of truth)
//
// The device's copy of Tumble Dry, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, takes
// 68 KB from PFMem for the picture, the fronts of the dryers and five tables
// over a drum's box (each LED's angle and radius, the drum lamp, the glare and
// where mist gathers), and finds each LED's angle once by the nearest of 256
// directions. A tick moves each drum's nodes, at most 65 of them, through the
// air, then twice holds each thing's links together, pushes every pair of
// nodes that touch apart and lets the paddles and the wall push what they
// meet; an isqrt is spent on each link and on each touching pair. A frame
// copies the fronts, reads the turning drum from a table by radius and angle,
// and draws each thing as one piece of cloth, every LED in its box measured
// against its links. No libm call runs after setup() and nothing is allocated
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

namespace TumbleDry {
const char* NAME = "Tumble Dry";
const char* const KNOB_LABELS[4] = {"Spin", "Load", "Damp", "Reverse"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int WARM = 300;
constexpr int ND = 2;
constexpr int32_t CX = 32;
constexpr int32_t CYS[ND] = {31, 97};
constexpr int32_t RO = 30, RG = 27, RB = 13;
constexpr int32_t RW = 26 * 256;
constexpr int32_t PH = 5 * 256, PT = 256;
constexpr int32_t G = 21;
constexpr int32_t ACC = 6;
constexpr int GM = 13, KM = 5;
constexpr int32_t NLOAD[5] = {3, 5, 6, 8, 10};

constexpr int32_t TYK[5] = {2, 3, 4, 4, 5};
constexpr int32_t TYL[5] = {1344, 1856, 1856, 2176, 2176};
constexpr int32_t TYW[5] = {768, 1344, 1504, 1152, 1664};
constexpr int32_t TYP[5] = {3, 3, 2, 2, 1};

constexpr uint8_t PAL[ND][27] = {
    {236, 232, 220, 244, 226, 188, 168, 198, 236, 242, 168, 190, 240, 222, 132, 196, 198, 204, 158, 222, 192, 204, 182, 232, 236, 232, 220},
    {70, 110, 190, 210, 44, 52, 44, 150, 84, 170, 60, 140, 226, 170, 40, 236, 110, 36, 24, 150, 160, 176, 160, 100, 96, 84, 204},
};
constexpr int32_t STR[ND][3] = {{44, 54, 110}, {236, 232, 220}};

constexpr int32_t K_W[3] = {230, 400, 820};
constexpr int32_t K_KEEP[3] = {249, 253, 255};
constexpr int32_t K_FLAP[3] = {3, 1, 0};
constexpr int32_t K_MIN[3] = {210, 150, 70};
constexpr int32_t K_MU[3] = {90, 140, 220};
constexpr int32_t K_ADH[3] = {0, 4, 11};
constexpr int32_t K_WET[3] = {256, 226, 188};
constexpr int32_t K_OPEN[3] = {110, 70, 20};
constexpr int32_t K_FOG[3] = {0, 0, 130};
constexpr int32_t K_REV[3] = {5400, 1200, 300};

constexpr int BW = 64, BH = 64;
constexpr int NN = ND * GM * KM;
constexpr int NT = ND * GM;

// knobs, opening where the Lab opens them
float spinK = 0.0f;
float loadK = 2.0f;
float dampK = 0.0f;
float reverseK = 0.06f;

static int16_t SN[4097];
static uint8_t PAT[28 * 256];
static uint8_t* FB = nullptr;   // the picture, from PFMem
static uint8_t* BASE = nullptr; // the fronts of the dryers, from PFMem
static uint8_t* BOX = nullptr;  // five tables over a drum's box, from PFMem
static uint8_t* AR = nullptr;
static uint8_t* RR = nullptr;
static uint8_t* LIT = nullptr;
static uint8_t* GLR = nullptr;
static uint8_t* FOGW = nullptr;

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t sv = 0, ni = 2, dv = 0, rv = 15;

static int32_t X[NN], Y[NN], OX[NN], OY[NN];
static uint8_t NC[NN], NC2[NN];
static int32_t TK[NT], TL[NT], TW[NT], TP[NT], TF[NT], TA[NT], TC[NT * 3];
static int32_t A[ND], OMG[ND], DIR[ND], RT[ND], PZ[ND], SPD[ND], NA[ND];

static int32_t LAX[KM], LAY[KM], LDX[KM], LDY[KM], LL2[KM], LIL[KM];
static int32_t LX0[KM], LX1[KM], LY0[KM], LY1[KM];
static int32_t XS[BH], XE[BH];
static uint8_t MASK[BW * BH]; // the LEDs of a drum's box that washing already covers this frame
static int16_t GLI[256];
static uint8_t GLV[256];
static int32_t GLN = 0;
static int32_t BX0[GM], BX1[GM], BY0[GM], BY1[GM];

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

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline int32_t at3(const int32_t* P, int32_t v) {
  return v < 0 ? P[0] + (((P[1] - P[0]) * (v + 256)) >> 8) : P[1] + (((P[2] - P[1]) * v) >> 8);
}

static int32_t isqrt(int32_t nn) {
  if (nn <= 0) return 0;
  int32_t r = 0;
  int32_t b = 1 << ((31 - __builtin_clz((uint32_t)nn)) & ~1);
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
  for (int i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  SN[4096] = SN[0];
}

static void buildBox() {
  int32_t UX[256], UY[256];
  for (int a = 0; a < 256; a++) {
    UX[a] = cosQ(a * 256);
    UY[a] = sinQ(a * 256);
  }
  for (int by = 0; by < BH; by++) {
    for (int bx = 0; bx < BW; bx++) {
      const int32_t hx = 2 * (bx - 32) + 1, hy = 2 * (by - 32) + 1;
      int32_t best = -2147483647, ba = 0;
      for (int a = 0; a < 256; a++) {
        const int32_t d = hx * UX[a] + hy * UY[a];
        if (d > best) {
          best = d;
          ba = a;
        }
      }
      const int i = by * BW + bx;
      AR[i] = (uint8_t)ba;
      const int32_t r = isqrt(hx * hx + hy * hy) >> 1;
      RR[i] = (uint8_t)(r > 255 ? 255 : r);
      int32_t l = 236 - ((hy + 64) * 90) / 128;
      const int32_t ly = hy + 44;
      const int32_t ld = hx * hx + ly * ly;
      if (ld < 400) l += ((400 - ld) * 50) / 400;
      LIT[i] = (uint8_t)(l < 0 ? 0 : l > 255 ? 255 : l);
      int32_t g = 0;
      if (r >= RG - 5 && r <= RG - 2 && ba >= 138 && ba <= 186) {
        const int32_t e = ba < 162 ? ba - 138 : 186 - ba;
        g = e * 3 + (r == RG - 3 || r == RG - 4 ? 20 : 0);
      }
      if (r >= 9 && r <= 11 && ba >= 22 && ba <= 30) g = 24;
      GLR[i] = (uint8_t)g;
      const int32_t f = ((hy + 8) * 255) / 52;
      FOGW[i] = (uint8_t)(f < 0 ? 0 : f > 255 ? 255 : f);
    }
  }
  for (int by = 0; by < BH; by++) {
    XS[by] = BW;
    XE[by] = -1;
    for (int bx = 0; bx < BW; bx++) {
      if (RR[by * BW + bx] >= RG) continue;
      if (XS[by] == BW) XS[by] = bx;
      XE[by] = bx;
    }
  }
  GLN = 0;
  for (int i = 0; i < BW * BH && GLN < 256; i++) {
    if (GLR[i] == 0 || RR[i] >= RG) continue;
    GLI[GLN] = (int16_t)i;
    GLV[GLN] = GLR[i];
    GLN++;
  }
  for (int r = 0; r < 28; r++) {
    for (int a = 0; a < 256; a++) {
      int32_t v;
      if (r < 2)
        v = 78;
      else if (r < RB) {
        v = 52;
        if (r % 3 == 1 && ((a + r * 5) & 15) < 3) v = 24;
        if (r == RB - 1) v = 34;
      } else {
        v = 36 + (r - RB) * 4;
        if ((a & 7) == 0 && (r & 1) == 1) v -= 16;
        const int32_t pa = (a * 3 + 2) & 255;
        if (pa < 5)
          v = 96 + (r - RB) * 6;
        else if (pa < 7)
          v = 20;
      }
      PAT[r * 256 + a] = (uint8_t)v;
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y * W + x) * 3;
      int32_t r = 112 - ((y & 63) >> 2), g = 114 - ((y & 63) >> 2), b = 120 - ((y & 63) >> 2);
      if (y == 0 || y == 127) {
        r = 70;
        g = 72;
        b = 78;
      }
      if (y >= 61 && y <= 66) {
        r = 34;
        g = 36;
        b = 42;
        if (y == 61 || y == 66) {
          r = 56;
          g = 58;
          b = 64;
        }
        if (y >= 63 && y <= 64 && x >= 28 && x <= 35) {
          r = 150;
          g = 152;
          b = 160;
        }
        if (y == 63 && x >= 30 && x <= 33) {
          r = 16;
          g = 16;
          b = 18;
        }
      }
      for (int d = 0; d < ND; d++) {
        const int32_t hx = 2 * (x - CX) + 1, hy = 2 * (y - CYS[d]) + 1;
        const int32_t r2 = hx * hx + hy * hy;
        if (r2 < 4 * RO * RO) {
          const int32_t rr = isqrt(r2) >> 1;
          int32_t v = 150 + ((-hx - hy) * 40) / 84;
          if (rr >= RO - 1) v -= 40;
          if (rr <= RG) v = 30;
          r = v;
          g = v + 2;
          b = v + 8;
        }
      }
      BASE[i] = (uint8_t)(r < 0 ? 0 : r > 255 ? 255 : r);
      BASE[i + 1] = (uint8_t)(g < 0 ? 0 : g > 255 ? 255 : g);
      BASE[i + 2] = (uint8_t)(b < 0 ? 0 : b > 255 ? 255 : b);
    }
  }
}

static void place(int d, int j, int32_t x, int32_t y, int32_t a) {
  const int t = d * GM + j;
  const int32_t k = TK[t], L = TL[t];
  const int32_t ux = (cosQ(a) * L) >> 14, uy = (sinQ(a) * L) >> 14;
  for (int n = 0; n < k; n++) {
    const int q = t * KM + n;
    X[q] = x + ux * n;
    Y[q] = y + uy * n;
    OX[q] = X[q];
    OY[q] = Y[q];
    NC[q] = 0;
  }
  TA[t] = 0;
}

static void pick(int d, int j) {
  const int t = d * GM + j;
  int32_t w = rndi(11), ty = 0;
  while (w >= TYP[ty]) {
    w -= TYP[ty];
    ty++;
  }
  TK[t] = TYK[ty];
  TL[t] = TYL[ty];
  TW[t] = TYW[ty];
  const int32_t c = rndi(9);
  TC[t * 3] = PAL[d][c * 3];
  TC[t * 3 + 1] = PAL[d][c * 3 + 1];
  TC[t * 3 + 2] = PAL[d][c * 3 + 2];
  const int32_t p = rndi(20);
  TP[t] = p < 12 ? 0 : p < 17 ? 1 : 2;
  TF[t] = rndi(128);
}

static void drum(int d) {
  if (PZ[d] > 0) {
    PZ[d]--;
    if (PZ[d] == 0) {
      DIR[d] = -DIR[d];
      RT[d] = (at3(K_REV, rv) * (224 + rndi(64))) >> 8;
    }
  } else if (--RT[d] <= 0)
    PZ[d] = 80;
  const int32_t tw = PZ[d] > 0 ? 0 : (DIR[d] * at3(K_W, sv) * SPD[d]) >> 8;
  const int32_t om = OMG[d];
  OMG[d] = om < tw ? (tw - om > ACC ? om + ACC : tw) : om > tw ? (om - tw > ACC ? om - ACC : tw) : om;
  A[d] = (A[d] + OMG[d]) & 65535;
  const int32_t OM = OMG[d], AA = A[d];

  const int32_t n = NA[d];
  const int32_t keep = at3(K_KEEP, dv), flap = at3(K_FLAP, dv), mn = at3(K_MIN, dv);
  const int32_t mu = at3(K_MU, dv), adh = at3(K_ADH, dv);
  for (int j = 0; j < n; j++) {
    const int t = d * GM + j;
    const int32_t k = TK[t];
    int32_t on = 0;
    for (int m = 0; m < k; m++) on |= NC[t * KM + m];
    TA[t] = on ? (TA[t] > 32 ? TA[t] - 32 : 0) : TA[t] < 239 ? TA[t] + 16 : 255;
    for (int m = 0; m < k; m++) {
      const int q = t * KM + m;
      const int32_t kp = m == 0 ? keep : keep - flap;
      const int32_t vx = ((X[q] - OX[q]) * kp) >> 8, vy = ((Y[q] - OY[q]) * kp) >> 8;
      OX[q] = X[q];
      OY[q] = Y[q];
      X[q] += vx;
      Y[q] += vy + G;
      if (NC[q] && adh > 0) {
        const int32_t lim = RW - TW[t];
        X[q] += (X[q] * adh) / lim;
        Y[q] += (Y[q] * adh) / lim;
      }
      NC2[q] = 0;
    }
  }
  int32_t PUX[3], PUY[3];
  for (int p = 0; p < 3; p++) {
    PUX[p] = cosQ(AA + p * 21845);
    PUY[p] = sinQ(AA + p * 21845);
  }
  {
    for (int j = 0; j < n; j++) {
      const int t = d * GM + j;
      const int32_t k = TK[t], L = TL[t], Lf = (L * mn) >> 8, Lm = Lf + (((L - Lf) * TA[t]) >> 8);
      for (int m = 0; m + 1 < k; m++) {
        const int a = t * KM + m, b = a + 1;
        const int32_t dx = X[b] - X[a], dy = Y[b] - Y[a];
        int32_t dd = isqrt(dx * dx + dy * dy);
        if (dd == 0) dd = 1;
        int32_t e = 0;
        if (dd > L)
          e = dd - L;
        else if (dd < Lm)
          e = dd - Lm;
        else
          continue;
        const int32_t cx = (dx * e) / (2 * dd), cy = (dy * e) / (2 * dd);
        X[a] += cx;
        Y[a] += cy;
        X[b] -= cx;
        Y[b] -= cy;
      }
    }
    for (int j = 0; j < n; j++) {
      const int t = d * GM + j;
      const int32_t k = TK[t], hw = TW[t];
      int32_t x0 = X[t * KM], x1 = x0, y0 = Y[t * KM], y1 = y0;
      for (int m = 1; m < k; m++) {
        const int32_t x = X[t * KM + m], y = Y[t * KM + m];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      BX0[j] = x0 - hw;
      BX1[j] = x1 + hw;
      BY0[j] = y0 - hw;
      BY1[j] = y1 + hw;
    }
    for (int j = 0; j < n; j++) {
      const int ta = d * GM + j;
      const int32_t ka = TK[ta], wa = TW[ta];
      for (int j2 = j + 1; j2 < n; j2++) {
        if (BX0[j2] >= BX1[j] || BX0[j] >= BX1[j2] || BY0[j2] >= BY1[j] || BY0[j] >= BY1[j2]) continue;
        const int tb = d * GM + j2;
        const int32_t kb = TK[tb], wb = TW[tb];
        const int32_t rr = ((wa + wb) * 7) >> 3;
        for (int m = 0; m < ka; m++) {
          const int a = ta * KM + m;
          for (int m2 = 0; m2 < kb; m2++) {
            const int b = tb * KM + m2;
            int32_t dx = X[b] - X[a], dy = Y[b] - Y[a];
            if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) continue;
            const int32_t d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr) continue;
            int32_t dd = isqrt(d2);
            if (dd == 0) {
              dx = 1;
              dd = 1;
            }
            const int32_t e = rr - dd;
            const int32_t cx = (dx * e) / (2 * dd), cy = (dy * e) / (2 * dd);
            X[a] -= cx;
            Y[a] -= cy;
            X[b] += cx;
            Y[b] += cy;
          }
        }
      }
    }
    for (int j = 0; j < n; j++) {
      const int t = d * GM + j;
      const int32_t k = TK[t], hw = TW[t];
      const int32_t lim = RW - hw;
      for (int m = 0; m < k; m++) {
        const int q = t * KM + m;
        for (int p = 0; p < 3; p++) {
          const int32_t ux = PUX[p], uy = PUY[p];
          const int32_t sr = (X[q] * ux + Y[q] * uy) >> 14;
          if (sr <= RW - PH - hw) continue;
          const int32_t tq = (Y[q] * ux - X[q] * uy) >> 14;
          const int32_t reach = hw + PT;
          if (tq >= reach || tq <= -reach) continue;
          const int32_t side = tq > 0 ? 1 : tq < 0 ? -1 : OM >= 0 ? 1 : -1;
          const int32_t dq = side * reach - tq;
          X[q] += (-uy * dq) >> 14;
          Y[q] += (ux * dq) >> 14;
          if (side * OM > 0) {
            const int32_t pv = (((sr * OM) >> 8) * 1608) >> 16;
            const int32_t vx = X[q] - OX[q], vy = Y[q] - OY[q];
            const int32_t vt = (vy * ux - vx * uy) >> 14;
            if (side > 0 ? vt < pv : vt > pv) {
              const int32_t dvv = pv - vt;
              OX[q] -= (-uy * dvv) >> 14;
              OY[q] -= (ux * dvv) >> 14;
            }
          }
        }
        const int32_t x = X[q], y = Y[q];
        const int32_t d2 = x * x + y * y;
        if (d2 <= lim * lim) continue;
        int32_t dd = isqrt(d2);
        if (dd == 0) dd = 1;
        const int32_t nx = (x * 16384) / dd, ny = (y * 16384) / dd;
        X[q] = (nx * lim) >> 14;
        Y[q] = (ny * lim) >> 14;
        const int32_t vx = X[q] - OX[q], vy = Y[q] - OY[q];
        int32_t vr = (vx * nx + vy * ny) >> 14;
        int32_t vt = (vy * nx - vx * ny) >> 14;
        if (vr > 0) vr = 0;
        const int32_t wv = (((lim * OM) >> 8) * 1608) >> 16;
        vt += ((wv - vt) * mu) >> 8;
        OX[q] = X[q] - ((vr * nx - vt * ny) >> 14);
        OY[q] = Y[q] - ((vr * ny + vt * nx) >> 14);
        NC2[q] = 1;
      }
    }
  }
  for (int j = 0; j < n; j++) {
    const int t = d * GM + j;
    const int32_t k = TK[t];
    for (int m = 0; m < k; m++) NC[t * KM + m] = NC2[t * KM + m];
  }
}

static void loadDrums(int32_t nk) {
  const int32_t n = NLOAD[nk];
  for (int d = 0; d < ND; d++) {
    for (int j = NA[d]; j < n; j++) {
      const int32_t px = (rndi(17) - 8) * 256;
      const int32_t py = -10 * 256 + rndi(4) * 256;
      place(d, j, px, py, rndi(65536));
    }
    NA[d] = n;
  }
}

void setup() {
  tables();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!BASE) BASE = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!BOX) BOX = (uint8_t*)PFMem::alloc((size_t)BW * BH * 5);
  if (BOX) {
    AR = BOX;
    RR = BOX + BW * BH;
    LIT = BOX + 2 * BW * BH;
    GLR = BOX + 3 * BW * BH;
    FOGW = BOX + 4 * BW * BH;
  }
  if (FB && BASE && BOX) buildBox();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &spinK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &loadK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dampK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &reverseK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !BASE || !BOX) return;
  sv = knob256(spinK, -256, 256);
  int32_t nk = (knob256(loadK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  dv = knob256(dampK, -256, 256);
  rv = knob256(reverseK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int d = 0; d < ND; d++) {
      for (int j = 0; j < GM; j++) pick(d, j);
      DIR[d] = rndi(2) ? 1 : -1;
      SPD[d] = 236 + rndi(41);
      RT[d] = 60 + ((at3(K_REV, rv) * rndi(256)) >> 8);
      A[d] = rndi(65536);
      const int32_t n = NLOAD[nk];
      for (int j = 0; j < n; j++) {
        const int32_t a = 4096 + rndi(8192);
        const int32_t rr = RW - 2048 - rndi(2048);
        const int32_t px = (cosQ(a) * rr) >> 14, py = (sinQ(a) * rr) >> 14;
        place(d, j, px, py, rndi(65536));
      }
      NA[d] = n;
      OMG[d] = (DIR[d] * at3(K_W, sv) * SPD[d]) >> 8;
    }
    ni = nk;
    for (int t = 0; t < WARM; t++) {
      drum(0);
      drum(1);
    }
  }
  if (nk != ni) {
    ni = nk;
    loadDrums(nk);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    drum(0);
    drum(1);
  }
}

static void cloth(int d, int t, int32_t wet) {
  const int32_t cy = CYS[d];
  const int32_t k = TK[t];
  const int q0 = t * KM;
  const int32_t hw = (TW[t] * (256 + ((TA[t] * at3(K_OPEN, dv)) >> 8))) >> 12, w2 = hw * hw;
  const int32_t step = TL[t] >> 4;
  int32_t x0 = 1 << 20, x1 = -(1 << 20), y0 = 1 << 20, y1 = -(1 << 20);
  for (int m = 0; m < k; m++) {
    const int32_t x = (CX * 256 + X[q0 + m]) >> 4, y = (cy * 256 + Y[q0 + m]) >> 4;
    LAX[m] = x;
    LAY[m] = y;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  for (int m = 0; m + 1 < k; m++) {
    const int32_t dx = LAX[m + 1] - LAX[m], dy = LAY[m + 1] - LAY[m];
    LDX[m] = dx;
    LDY[m] = dy;
    int32_t l2 = dx * dx + dy * dy;
    if (l2 == 0) l2 = 1;
    LL2[m] = l2;
    int32_t l = isqrt(l2);
    if (l == 0) l = 1;
    LIL[m] = 65536 / l;
    LX0[m] = (LAX[m] < LAX[m + 1] ? LAX[m] : LAX[m + 1]) - hw;
    LX1[m] = (LAX[m] > LAX[m + 1] ? LAX[m] : LAX[m + 1]) + hw;
    LY0[m] = (LAY[m] < LAY[m + 1] ? LAY[m] : LAY[m + 1]) - hw;
    LY1[m] = (LAY[m] > LAY[m + 1] ? LAY[m] : LAY[m + 1]) + hw;
  }
  x0 = (x0 - hw) >> 4;
  x1 = (x1 + hw) >> 4;
  y0 = (y0 - hw) >> 4;
  y1 = (y1 + hw) >> 4;
  const int32_t cr = (TC[t * 3] * wet) >> 8, cg = (TC[t * 3 + 1] * wet) >> 8, cb = (TC[t * 3 + 2] * wet) >> 8;
  const int32_t sr = (STR[d][0] * wet) >> 8, sg = (STR[d][1] * wet) >> 8, sb = (STR[d][2] * wet) >> 8;
  const int32_t pat = TP[t], crease = TF[t];
  for (int32_t y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const int32_t by0 = y - cy + 32;
    if (by0 < 0 || by0 >= BH) continue;
    const int32_t cyy = y * 16 + 8;
    int32_t rx0 = 1 << 20, rx1 = -(1 << 20), lm = 0;
    for (int m = 0; m + 1 < k; m++) {
      if (cyy < LY0[m] || cyy > LY1[m]) continue;
      lm |= 1 << m;
      if (LX0[m] < rx0) rx0 = LX0[m];
      if (LX1[m] > rx1) rx1 = LX1[m];
    }
    if (lm == 0) continue;
    int32_t xa = (rx0 + 7) >> 4, xb = (rx1 - 8) >> 4;
    if (xa < XS[by0]) xa = XS[by0];
    if (xb > XE[by0]) xb = XE[by0];
    for (int32_t x = xa; x <= xb; x++) {
      const int bi = by0 * BW + x;
      if (MASK[bi]) continue;
      int32_t e2 = w2, along = 0, across = 0;
      const int32_t cx = x * 16 + 8;
      for (int m = 0; m + 1 < k; m++) {
        if (((lm >> m) & 1) == 0 || cx < LX0[m] || cx > LX1[m]) continue;
        const int32_t px = cx - LAX[m], py = cyy - LAY[m];
        const int32_t dx = LDX[m], dy = LDY[m];
        const int32_t dot = px * dx + py * dy;
        const int32_t ac = ((px * dy - py * dx) * LIL[m]) >> 16;
        int32_t f;
        if (dot <= 0)
          f = px * px + py * py;
        else if (dot >= LL2[m]) {
          const int32_t qx = px - dx, qy = py - dy;
          f = qx * qx + qy * qy;
        } else
          f = ac * ac;
        if (f < e2) {
          e2 = f;
          along = m * step + ((dot * LIL[m]) >> 16);
          across = ac;
          break;
        }
      }
      if (e2 >= w2) continue;
      int32_t sh = e2 * 4 < w2 ? 256 : e2 * 5 < w2 * 3 ? 222 : 170;
      const int32_t ca = (along + (crease & 127)) & 127;
      if (ca < 3)
        sh -= 50;
      else if (ca < 6)
        sh += 16;
      int32_t r = cr, g = cg, b = cb;
      if (pat != 0) {
        int32_t on = (along >> 5) & 1;
        if (pat == 2) on = ((along >> 6) ^ ((across + 1024) >> 6)) & 1;
        if (on) {
          r = sr;
          g = sg;
          b = sb;
        }
      }
      MASK[bi] = 1;
      sh = (sh * LIT[bi]) >> 8;
      const int i = (y * W + x) * 3;
      const int32_t rr = (r * sh) >> 8, gg = (g * sh) >> 8, bb = (b * sh) >> 8;
      FB[i] = (uint8_t)(rr > 255 ? 255 : rr);
      FB[i + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      FB[i + 2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !BASE || !BOX) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  {
    // the fronts, four bytes at a time; both buffers come from PFMem, aligned
    uint32_t* dst = (uint32_t*)FB;
    const uint32_t* src = (const uint32_t*)BASE;
    for (int i = 0; i < W * H * 3 / 4; i++) dst[i] = src[i];
  }
  const int32_t wet = at3(K_WET, dv), fog = at3(K_FOG, dv);
  for (int d = 0; d < ND; d++) {
    const int32_t cy = CYS[d];
    const int32_t ra = A[d] >> 8;
    for (int by = 0; by < BH; by++) {
      const int32_t y = cy - 32 + by;
      if (y < 0 || y >= H) continue;
      for (int x = XS[by]; x <= XE[by]; x++) {
        const int bi = by * BW + x;
        const int32_t r = RR[bi];
        const int32_t v = (PAT[r * 256 + ((AR[bi] - ra) & 255)] * LIT[bi]) >> 8;
        const int i = (y * W + x) * 3;
        FB[i] = (uint8_t)((v * 232) >> 8);
        FB[i + 1] = (uint8_t)((v * 240) >> 8);
        FB[i + 2] = (uint8_t)v;
      }
    }
    // the washing from the front back, so each LED is shaded once
    for (int w = 0; w < BW * BH; w++) MASK[w] = 0;
    for (int pass = 1; pass >= 0; pass--) {
      for (int j = NA[d] - 1; j >= 0; j--) {
        const int t = d * GM + j;
        const int32_t k = TK[t];
        int32_t on = 0;
        for (int m = 0; m < k; m++) on |= NC[t * KM + m];
        if ((on ? 0 : 1) != pass) continue;
        cloth(d, t, wet);
      }
    }
    if (fog > 0) {
      for (int by = 28; by < BH; by++) {
        const int32_t y = cy - 32 + by;
        if (y < 0 || y >= H) continue;
        for (int x = XS[by]; x <= XE[by]; x++) {
          const int32_t f = (FOGW[by * BW + x] * fog) >> 8;
          if (f <= 0) continue;
          const int i = (y * W + x) * 3;
          FB[i] = (uint8_t)(FB[i] + (((196 - FB[i]) * f) >> 8));
          FB[i + 1] = (uint8_t)(FB[i + 1] + (((200 - FB[i + 1]) * f) >> 8));
          FB[i + 2] = (uint8_t)(FB[i + 2] + (((206 - FB[i + 2]) * f) >> 8));
        }
      }
    }
    for (int k = 0; k < GLN; k++) {
      const int bi = GLI[k];
      const int32_t y = cy - 32 + bi / BW;
      if (y < 0 || y >= H) continue;
      const int i = (y * W + (bi & 63)) * 3;
      const int32_t gl = GLV[k];
      const int32_t r = FB[i] + gl, g = FB[i + 1] + gl, b = FB[i + 2] + gl;
      FB[i] = (uint8_t)(r > 255 ? 255 : r);
      FB[i + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[i + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
    const int lx = d == 0 ? 8 : 54;
    const bool turning = PZ[d] == 0;
    for (int y = 63; y <= 64; y++) {
      for (int x = lx; x <= lx + 1; x++) {
        const int i = (y * W + x) * 3;
        FB[i] = turning ? 40 : 250;
        FB[i + 1] = turning ? 220 : 150;
        FB[i + 2] = turning ? 90 : 20;
      }
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
  PFCanvas::present();
}

}  // namespace TumbleDry
