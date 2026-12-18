// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Suncatcher
// Author:  patternflow-lab
// Lineage: original, pattern round 593
// Twin:    incoming/pattern-study/patterns/suncatcher.js (the JavaScript is the source of truth)
//
// The device's copy of Suncatcher, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, a table of
// 1 / sqrt(1 - c * c) and the rainbow's 64 colours, takes 56 KB from PFMem and
// builds the room into it once: for each LED the wall it sees, that wall's
// colour and how much sky reaches it. A tick turns each crystal on its thread
// and swings it, a few multiplies each. A frame first lights the room one LED
// at a time: where the sun through the window would fall is a few multiplies
// back along the sun's line to the window's plane. Then for each crystal one
// rotation matrix, and for each of its facets three rays, one per colour, each
// met with the room's six planes by six divisions at most and put on the
// picture by two more; the rainbow is two short bands drawn into the boxes they
// cover. No libm call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Suncatcher {
const char* NAME = "Suncatcher";
const char* const KNOB_LABELS[4] = {"Cut", "Crystals", "Twist", "Hour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int WARM = 240;
constexpr int NMAX = 6;
constexpr int32_t NCRY[5] = {1, 2, 3, 4, 6};
constexpr int NS = 48;

constexpr int32_t XL = -1434, XR = 1843, YF = -1485, YC = 1178, ZB = 4096, ZF = -1024;
constexpr int32_t WZ0 = 1536, WZ1 = 2970, WY0 = -563, WY1 = 973, WZM = 2253, WYM = 307, MUN = 36, FRM = 60;
constexpr int32_t F = 58, CX = 32, CY = 60;
constexpr int32_t YAW = 2913;

constexpr int32_t SPK[44] = {
    0,  120, 0,   0,   6,  255, 0,   0,   14, 255, 84,  0,   20, 255, 170, 0,   25, 240, 236, 0,   31, 70,
    255, 24, 37,  0,   236, 150, 42,  0,   170, 255, 49, 20,  50, 255, 56,  96,  0,  250, 63,  70,  0,  150,
};

constexpr int16_t BALL[NS * 3] = {
    3327,   16043,  0,      -4204,  15360,  3851,   637,    14677,  -7253,  5184,   13995,  6761,   -9405,  13312,
    -1664,  8806,   12629,  -5602,  -2911,  11947,  10828,  -5484,  11264,  -10559, 11750,  10581,  4291,   -12068,
    9899,   4981,   5742,   9216,   -12269, 4186,   8533,   13345,  -12442, 7851,   -7211,  14389,  7168,   -3163,
    -8653,  6485,   12308,  -1969,  5803,   -15195, 11901,  5120,   10030,  -15758, 4437,   652,    11304,  3755,
    -11249, -743,   3072,   16076,  -10385, 2389,   -12445, 16149,  1707,   2173,   -13423, 1024,   9339,   3595,
    341,    -15981, 8144,   -341,   14212,  -15578, -1024,  -4970,  14792,  -1707,  -6834,  -6258,  -2389,  14952,
    -5447,  -3072,  -15144, 14117,  -3755,  7419,   -15251, -4437,  4020,   8417,   -5120,  -13091, 2595,   -5803,
    15101,  -11896, -6485,  -9213,  14682,  -7168,  -1216,  -9766,  -7851,  10556,  68,     -8533,  -13986, 9102,
    -9216,  10033,  -13000, -9899,  -1205,  9964,   -10581, -7562,  -2130,  -11264, 11706,  -5972,  -11947, -9490,
    10066,  -12629, 2759,   -8498,  -13312, 4361,   2962,   -13995, -7988,  2745,   -14677, 6744,   -5152,  -15360,
    -2442,  3179,   -16043, -980,
};
constexpr int16_t PEND[16 * 3] = {
    13583,  9162,  0,      11114, 7182,  9661,   -1573,  10087, 12815,  -8822,  7943,  11292,
    -14947, 6664,  -783,   -10004, 9630, -8696,  -490,   8438,  -14035, 9187,   7438,  -11345,
    13884,  -7438, 4511,   4533,  -9630, 12456,  -5607,  -6664, 13878,  -13021, -8438, 5261,
    -12053, -10087, -4627, -5802, -6924, -13669, 4474,   -8923, -12992, 12768,  -7943, -6506,
};
constexpr int16_t PRISM[9] = {16026, 0, 3406, -12365, 0, 10749, -6402, 0, -15082};
constexpr int32_t WB = 120, WR = 520;
constexpr int32_t WP[16] = {300, 220, 280, 200, 320, 240, 260, 230, 250, 310, 210, 270, 230, 290, 260, 240};

constexpr int32_t K_EL[3] = {8374, 6006, 2913};
constexpr int32_t K_AZ[3] = {3277, 5825, 8738};
constexpr int32_t K_SG[3] = {238, 214, 172};
constexpr int32_t K_SB[3] = {210, 160, 92};
constexpr int32_t K_K[3] = {141, 272, 460};
constexpr int32_t K_D[3] = {364, 55, 27};
constexpr int32_t K_GA[3] = {3000, 26000, 60000};
constexpr int32_t K_SA[3] = {4000, 22000, 36000};
constexpr int32_t K_WM[3] = {6, 40, 640};
constexpr int32_t K_GU0[3] = {900, 240, 120};
constexpr int32_t K_GU1[3] = {1800, 480, 240};
constexpr int32_t K_DISP[3] = {1092, 1911, 5461};
constexpr int32_t K_WIDE[3] = {256, 256, 512};

// knobs, opening where the Lab opens them
float cutK = 0.0f;
float crystalsK = 2.0f;
float twistK = 0.0f;
float hourK = 0.06f;

static int16_t SN[4097];
static int32_t IS[256];
static int32_t SPR[64], SPG[64], SPB[64];
static int32_t CYAW = 0, SYAW = 0;
static uint8_t* FB = nullptr;   // the picture, from PFMem
static uint8_t* ALB = nullptr;  // each LED's wall colour, from PFMem
static uint8_t* BASE = nullptr; // and in the light from the sky, from PFMem
static uint8_t GLS[W * H / 8];   // the LEDs that see the glass

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t cv = 0, ni = 2, tv = 0, hv = 15, n = 3;
static int32_t PX[NMAX], PY[NMAX], PZ[NMAX], VX[NMAX], VY[NMAX], VZ[NMAX], JZ[NMAX], JL[NMAX];
static int32_t TH[NMAX], T0[NMAX], OM[NMAX], WV[NMAX], WT[NMAX], WC[NMAX];
static int32_t BX[NMAX], BZ[NMAX], VBX[NMAX], VBZ[NMAX];
static int32_t gust = 300;
static int32_t P1 = 0, P2 = 0, P3 = 0, P4 = 0;
static int32_t cl = 256, ct = 256, ctm = 0, cloudy = 0;
static int32_t ccv = 9999;
static int32_t NX[NS], NY[NS], NZ[NS], NW[NS];
static int32_t TC[W], PC[W], TR[H], PR[H], DX[W], DZ[W], DY[H];
static int32_t RB[12];
static int32_t PL[3];
// the crystal on the picture, LED by LED from where its middle hangs
constexpr int8_t DROP[16] = {0, -1, -1, 0, 0, 0, 1, 0, -1, 1, 0, 1, 1, 1, 0, 2};
static int32_t GL[NMAX], GS[NMAX];

static int32_t sunX = 0, sunY = 0, sunZ = 0, sunR = 0, sunG = 0, sunB = 0;
static int32_t hitX = 0, hitY = 0, hitZ = 0, hitP = 0, hitT = 0;
static int32_t prjX = 0, prjY = 0, prjZ = 0;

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

static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline uint8_t sat(int32_t v) { return (uint8_t)(v > 255 ? 255 : v); }

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  SN[4096] = SN[0];
  CYAW = cosQ(YAW);
  SYAW = sinQ(YAW);
  for (int32_t i = 0; i < 256; i++) IS[i] = (1 << 26) / isqrt((65536 - i * i) << 12);
  for (int k = 0; k + 4 < 44; k += 4) {
    const int32_t a = SPK[k], b = SPK[k + 4];
    for (int32_t s = a; s <= b; s++) {
      const int32_t f = ((s - a) << 8) / (b - a);
      SPR[s] = SPK[k + 1] + (((SPK[k + 5] - SPK[k + 1]) * f) >> 8);
      SPG[s] = SPK[k + 2] + (((SPK[k + 6] - SPK[k + 2]) * f) >> 8);
      SPB[s] = SPK[k + 3] + (((SPK[k + 7] - SPK[k + 3]) * f) >> 8);
    }
  }
}

// where each crystal hangs in the window
static void layout() {
  for (int32_t i = 0; i < n; i++) {
    const int32_t z = WZ0 + 200 + ((WZ1 - WZ0 - 400) * (2 * i + 1)) / (2 * n) + JZ[i];
    const int32_t y = WY1 - 160 - JL[i];
    const int32_t x = XL + 95;
    PX[i] = x;
    PY[i] = y;
    PZ[i] = z;
    const int32_t l = isqrt(x * x + y * y + z * z);
    VX[i] = (-x * 16384) / l;
    VY[i] = (-y * 16384) / l;
    VZ[i] = (-z * 16384) / l;
  }
}

// ---- the room, built once ----
static void buildRoom() {
  for (int32_t x = 0; x < W; x++) {
    const int32_t dcx = ((2 * x + 1 - 2 * CX) * 2048) / F;
    const int32_t dx = ((dcx * CYAW) >> 14) - (SYAW >> 2);
    const int32_t dz = ((dcx * SYAW) >> 14) + (CYAW >> 2);
    DX[x] = dx;
    DZ[x] = dz;
    int32_t t = (ZB * 4096) / dz, p = 4;
    if (dx < 0) {
      const int32_t u = (XL * 4096) / dx;
      if (u < t) {
        t = u;
        p = 2;
      }
    } else if (dx > 0) {
      const int32_t u = (XR * 4096) / dx;
      if (u < t) {
        t = u;
        p = 3;
      }
    }
    TC[x] = t;
    PC[x] = p;
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t dy = ((2 * CY - 2 * y - 1) * 2048) / F;
    DY[y] = dy;
    if (dy < 0) {
      TR[y] = (YF * 4096) / dy;
      PR[y] = 0;
    } else {
      TR[y] = (YC * 4096) / dy;
      PR[y] = 1;
    }
  }
  const int32_t wx = XL, wy = (WY0 + WY1) >> 1, wz = (WZ0 + WZ1) >> 1;
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t tc = TC[x], tr = TR[y];
      const int32_t t = tc <= tr ? tc : tr, p = tc <= tr ? PC[x] : PR[y];
      const int32_t px = (t * DX[x]) >> 12, py = (t * DY[y]) >> 12, pz = (t * DZ[x]) >> 12;
      int32_t r = 214, g = 200, b = 182;
      if (p == 0) {
        const int32_t u = px - XL;
        const int32_t bi = u / 135;
        const int32_t h = (int32_t)(((uint32_t)(bi + 7) * 0x9e3779b1u) >> 24);
        const int32_t sh = 196 + (h & 63) - 32;
        r = (sh * 232) >> 8;
        g = (sh * 150) >> 8;
        b = (sh * 84) >> 8;
        if (bi & 1) {
          r = (r * 224) >> 8;
          g = (g * 220) >> 8;
          b = (b * 216) >> 8;
        }
      } else if (p == 1) {
        r = 190;
        g = 186;
        b = 180;
      } else if (py < YF + 92) {
        r = 236;
        g = 232;
        b = 224;
        if (py > YF + 80) {
          r = 170;
          g = 166;
          b = 160;
        }
      }
      if (p == 2) {
        if (pz > WZ0 - FRM && pz < WZ1 + FRM && py > WY0 - FRM && py < WY1 + FRM) {
          r = 240;
          g = 238;
          b = 232;
        }
      }
      const int32_t i = y * W + x;
      ALB[i * 3] = (uint8_t)r;
      ALB[i * 3 + 1] = (uint8_t)g;
      ALB[i * 3 + 2] = (uint8_t)b;
      const int32_t vx = wx - px, vy = wy - py, vz = wz - pz;
      const int32_t l2 = vx * vx + vy * vy + vz * vz;
      const int32_t l = isqrt(l2) + 1;
      int32_t fn = p == 0 ? vy : p == 1 ? -vy : p == 2 ? 0 : p == 3 ? -vx : -vz;
      if (fn < 0) fn = 0;
      const int32_t fw = -vx > 0 ? -vx : 0;
      const int32_t ff = (((fn << 10) / l) * ((fw << 10) / l)) >> 10;
      const int32_t d2 = l2 >> 10;
      int32_t a = 34 + (ff * 110) / (380 + (d2 >> 1));
      int32_t e = 4096;
      if (p != 0) e = imin(e, py - YF);
      if (p != 1) e = imin(e, YC - py);
      if (p != 2) e = imin(e, px - XL);
      if (p != 3) e = imin(e, XR - px);
      if (p != 4) e = imin(e, ZB - pz);
      if (e < 400) a = (a * (160 + (e * 96) / 400)) >> 8;
      if (p == 2) a += 16;
      if (a > 255) a = 255;
      if (a < 0) a = 0;
      BASE[i * 3] = (uint8_t)((r * a) >> 8);
      BASE[i * 3 + 1] = (uint8_t)((g * a) >> 8);
      BASE[i * 3 + 2] = (uint8_t)((b * a) >> 8);
      if (p == 2 && pz > WZ0 && pz < WZ1 && py > WY0 && py < WY1) {
        const int32_t k = ((py - WY0) << 8) / (WY1 - WY0);
        int32_t gr = 230 - ((k * 90) >> 8), gg = 236 - ((k * 50) >> 8), gb = 246;
        int32_t mz = pz - WZM, my = py - WYM;
        if (mz < 0) mz = -mz;
        if (my < 0) my = -my;
        int32_t m = mz < my ? mz : my;
        m -= MUN - 40;
        if (m < 80) {
          const int32_t k2 = m <= 0 ? 186 : 186 - (m * 186) / 80;
          gr = (gr * (256 - k2)) >> 8;
          gg = (gg * (256 - k2)) >> 8;
          gb = (gb * (250 - k2)) >> 8;
        }
        BASE[i * 3] = (uint8_t)gr;
        BASE[i * 3 + 1] = (uint8_t)gg;
        BASE[i * 3 + 2] = (uint8_t)gb;
        GLS[i >> 3] |= (uint8_t)(1 << (i & 7));
      }
    }
  }
}

// the facets at cut cv, -256..256
static void facets() {
  for (int32_t k = 0; k < NS; k++) {
    int32_t x, y, z, w;
    if (cv <= 0) {
      const int32_t a = cv + 256;
      const int32_t bx = BALL[k * 3], by = BALL[k * 3 + 1], bz = BALL[k * 3 + 2];
      if (k < 16) {
        x = bx + (((PEND[k * 3] - bx) * a) >> 8);
        y = by + (((PEND[k * 3 + 1] - by) * a) >> 8);
        z = bz + (((PEND[k * 3 + 2] - bz) * a) >> 8);
        w = WB + (((WP[k] - WB) * a) >> 8);
      } else {
        x = bx;
        y = by;
        z = bz;
        w = (WB * (256 - a)) >> 8;
      }
    } else if (k < 16) {
      const int32_t a = cv, m = k % 3;
      x = PEND[k * 3] + (((PRISM[m * 3] - PEND[k * 3]) * a) >> 8);
      y = PEND[k * 3 + 1] + (((PRISM[m * 3 + 1] - PEND[k * 3 + 1]) * a) >> 8);
      z = PEND[k * 3 + 2] + (((PRISM[m * 3 + 2] - PEND[k * 3 + 2]) * a) >> 8);
      w = k < 3 ? WP[k] + (((WR - WP[k]) * a) >> 8) : (WP[k] * (256 - a)) >> 8;
    } else {
      x = 0;
      y = 16384;
      z = 0;
      w = 0;
    }
    int32_t l = isqrt(x * x + y * y + z * z);
    if (!l) l = 1;
    NX[k] = (x * 16384) / l;
    NY[k] = (y * 16384) / l;
    NZ[k] = (z * 16384) / l;
    NW[k] = w;
  }
  ccv = cv;
}

// the sun's way into the room, Q14, and its colour
static void sun() {
  const int32_t el = at3(K_EL, hv) + ((sinQ(P1 >> 8) * 455 + sinQ(P2 >> 8) * 273) >> 14);
  const int32_t az = at3(K_AZ, hv) + ((sinQ(P3 >> 8) * 728 + sinQ(P4 >> 8) * 364) >> 14);
  const int32_t ce = cosQ(el);
  sunX = (ce * cosQ(az)) >> 14;
  sunY = -sinQ(el);
  sunZ = (ce * sinQ(az)) >> 14;
  sunR = 255;
  sunG = at3(K_SG, hv);
  sunB = at3(K_SB, hv);
}

static void tick() {
  const int32_t K = at3(K_K, tv);
  const int32_t D = at3(K_D, tv);
  const int32_t gA = at3(K_GA, tv);
  const int32_t sA = at3(K_SA, tv);
  const int32_t wM = at3(K_WM, tv);
  if (--gust <= 0) {
    gust = at3(K_GU0, tv);
    gust += rndi(at3(K_GU1, tv));
    for (int i = 0; i < NMAX; i++) {
      OM[i] += ((rndi(513) - 256) * gA) >> 8;
      VBX[i] += ((rndi(513) - 256) * sA) >> 8;
      VBZ[i] += ((rndi(513) - 256) * sA) >> 8;
    }
  }
  for (int i = 0; i < NMAX; i++) {
    if (--WC[i] <= 0) {
      WC[i] = 240 + rndi(900);
      WT[i] = rndi(2 * wM + 1) - wM;
      if (tv < -128) WT[i] = (WT[i] >> 2) + wM;
    }
    WV[i] += (WT[i] - WV[i]) >> 6;
    T0[i] += WV[i];
    const int32_t dth = TH[i] - T0[i];
    OM[i] += -((dth * K) >> 12) - ((OM[i] * D) >> 16);
    TH[i] += OM[i] >> 8;
    if (TH[i] > (1 << 24) || TH[i] < -(1 << 24)) {
      const int32_t sh = TH[i] & ~65535;
      TH[i] -= sh;
      T0[i] -= sh;
    }
    VBX[i] += -((BX[i] * 7361) >> 12) - ((VBX[i] * 136) >> 16);
    VBZ[i] += -((BZ[i] * 7361) >> 12) - ((VBZ[i] * 136) >> 16);
    BX[i] += VBX[i] >> 8;
    BZ[i] += VBZ[i] >> 8;
  }
  P1 = (P1 + 2883) & 0xffffff;
  P2 = (P2 + 1852) & 0xffffff;
  P3 = (P3 + 3830) & 0xffffff;
  P4 = (P4 + 1325) & 0xffffff;
  if (--ctm <= 0) {
    if (cloudy) {
      cloudy = 0;
      ct = 256;
      ctm = 1500;
      ctm += rndi(2400);
    } else {
      cloudy = 1;
      ct = 120 + rndi(70);
      ctm = 180;
      ctm += rndi(300);
    }
  }
  if (cloudy && (ctm & 31) == 0) {
    int32_t c = ct + rndi(41) - 20;
    ct = c < 100 ? 100 : c > 200 ? 200 : c;
  }
  if (cl < ct)
    cl += ct - cl > 3 ? 3 : ct - cl;
  else if (cl > ct)
    cl -= cl - ct > 3 ? 3 : cl - ct;
}

void setup() {
  tables();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!ALB) ALB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!BASE) BASE = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (FB && ALB && BASE) buildRoom();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crystalsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hourK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !ALB || !BASE) return;
  cv = knob256(cutK, -256, 256);
  int32_t nk = (knob256(crystalsK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  tv = knob256(twistK, -256, 256);
  hv = knob256(hourK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int i = 0; i < NMAX; i++) {
      JZ[i] = rndi(121) - 60;
      JL[i] = rndi(700);
      TH[i] = rndi(65536);
      T0[i] = TH[i] + rndi(16385) - 8192;
      OM[i] = rndi(20001) - 10000;
      WC[i] = rndi(600);
      BX[i] = rndi(401) - 200;
      BZ[i] = rndi(401) - 200;
    }
    P1 = rndi(65536) << 8;
    P2 = rndi(65536) << 8;
    P3 = rndi(65536) << 8;
    P4 = rndi(65536) << 8;
    ctm = 1800 + rndi(2400);
    ni = nk;
    n = NCRY[nk];
    layout();
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nk != ni) {
    ni = nk;
    n = NCRY[nk];
    layout();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// a ray from (cx, cy, cz) along a Q14 direction to the first wall; false if it is lost
static bool hit(int32_t cx, int32_t cy, int32_t cz, int32_t dx, int32_t dy, int32_t dz) {
  int32_t t = 1 << 30, p = -1;
  if (dy < 0) {
    const int32_t u = ((YF - cy) * 16384) / dy;
    if (u < t) {
      t = u;
      p = 0;
    }
  } else if (dy > 0) {
    const int32_t u = ((YC - cy) * 16384) / dy;
    if (u < t) {
      t = u;
      p = 1;
    }
  }
  if (dx < 0) {
    const int32_t u = ((XL - cx) * 16384) / dx;
    if (u < t) {
      t = u;
      p = 2;
    }
  } else if (dx > 0) {
    const int32_t u = ((XR - cx) * 16384) / dx;
    if (u < t) {
      t = u;
      p = 3;
    }
  }
  if (dz > 0) {
    const int32_t u = ((ZB - cz) * 16384) / dz;
    if (u < t) {
      t = u;
      p = 4;
    }
  } else if (dz < 0) {
    const int32_t u = ((ZF - cz) * 16384) / dz;
    if (u < t) {
      t = u;
      p = 5;
    }
  }
  if (p < 0 || p == 5) return false;
  hitX = cx + ((dx * t) >> 14);
  hitY = cy + ((dy * t) >> 14);
  hitZ = cz + ((dz * t) >> 14);
  hitP = p;
  hitT = t;
  if (p == 2 && hitZ > WZ0 && hitZ < WZ1 && hitY > WY0 && hitY < WY1) return false;
  return true;
}

// a world point to the picture, in 1/16 LED
static bool proj(int32_t px, int32_t py, int32_t pz) {
  const int32_t xc = (px * CYAW + pz * SYAW) >> 14;
  const int32_t zc = (pz * CYAW - px * SYAW) >> 14;
  if (zc < 256) return false;
  prjX = CX * 16 + (F * 16 * xc) / zc;
  prjY = CY * 16 - (F * 16 * py) / zc;
  prjZ = zc;
  return true;
}

// a stretch of rainbow from a to b, spectrum s0..s1, half width hw, all in 1/16 LED
static void band(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t s0, int32_t s1, int32_t hw, int32_t I,
                 int32_t capA, int32_t capB, int32_t tr, int32_t tg, int32_t tb, int32_t Lm) {
  const int32_t ddx = bx - ax, ddy = by - ay;
  if (ddx > 4000 || ddx < -4000 || ddy > 4000 || ddy < -4000) return;
  int32_t L = isqrt(ddx * ddx + ddy * ddy);
  int32_t ux = 4096, uy = 0;
  if (L >= 4) {
    ux = (ddx * 4096) / L;
    uy = (ddy * 4096) / L;
  } else
    L = 4;
  if (L > Lm) return;
  const int32_t x0 = ((ax < bx ? ax : bx) - hw - 16) >> 4, x1 = ((ax > bx ? ax : bx) + hw + 16) >> 4;
  const int32_t y0 = ((ay < by ? ay : by) - hw - 16) >> 4, y1 = ((ay > by ? ay : by) + hw + 16) >> 4;
  if (x1 < 0 || y1 < 0 || x0 >= W || y0 >= H) return;
  const int32_t IH = (256 << 12) / hw, IH2 = (256 << 12) / (hw * hw), IL = (1 << 16) / L;
  const int32_t xa = x0 < 0 ? 0 : x0, xb = x1 >= W ? W - 1 : x1;
  const int32_t ya = y0 < 0 ? 0 : y0, yb = y1 >= H ? H - 1 : y1;
  for (int32_t y = ya; y <= yb; y++) {
    const int32_t qy = (y << 4) + 8 - ay;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t qx = (x << 4) + 8 - ax;
      int32_t pp = (qx * uy - qy * ux) >> 12;
      if (pp < 0) pp = -pp;
      if (pp >= hw) continue;
      const int32_t al = (qx * ux + qy * uy) >> 12;
      int32_t fade = 256, sp;
      if (al < 0) {
        if (!capA || al <= -hw) continue;
        fade = 256 + ((al * IH) >> 12);
        sp = s0;
      } else if (al > L) {
        if (!capB || al - L >= hw) continue;
        fade = 256 - (((al - L) * IH) >> 12);
        sp = s1;
      } else
        sp = s0 + ((((al * IL) >> 8) * (s1 - s0)) >> 8);
      const int32_t prof = 256 - ((pp * pp * IH2) >> 12);
      const int32_t v = (((I * prof) >> 8) * fade) >> 8;
      const int32_t i = (y * W + x) * 3;
      FB[i] = sat(FB[i] + ((((SPR[sp] * v) >> 8) * tr) >> 8));
      FB[i + 1] = sat(FB[i + 1] + ((((SPG[sp] * v) >> 8) * tg) >> 8));
      FB[i + 2] = sat(FB[i + 2] + ((((SPB[sp] * v) >> 8) * tb) >> 8));
    }
  }
}

// Where on the picture the patch of sun can fall on the floor, the right wall
// and the back wall: the window's corners carried along the sun's line to
// each, and a box round them. Only the LEDs in a box are tried for sun.
static int32_t PB[12];
static void patchBox(int32_t Sx, int32_t Sy, int32_t Sz) {
  for (int w = 0; w < 3; w++) {
    int32_t x0 = 9999, x1 = -9999, y0 = 9999, y1 = -9999, all = 0;
    const int32_t d = w == 0 ? -Sy : w == 1 ? Sx : Sz;
    if (d > 0) {
      for (int c = 0; c < 4; c++) {
        const int32_t cy = (c & 1) ? WY1 + 32 : WY0 - 32, cz = (c & 2) ? WZ1 + 32 : WZ0 - 32;
        int32_t px, py, pz;
        if (w == 0) {
          const int32_t u = YF - cy;
          px = XL + (u * Sx) / Sy;
          py = YF;
          pz = cz + (u * Sz) / Sy;
        } else if (w == 1) {
          const int32_t u = XR - XL;
          px = XR;
          py = cy + (u * Sy) / Sx;
          pz = cz + (u * Sz) / Sx;
        } else {
          const int32_t u = ZB - cz;
          px = XL + (u * Sx) / Sz;
          py = cy + (u * Sy) / Sz;
          pz = ZB;
        }
        if (px > 16000 || px < -16000 || py > 16000 || py < -16000 || pz > 16000 || !proj(px, py, pz)) {
          all = 1;
          break;
        }
        const int32_t qx = prjX >> 4, qy = prjY >> 4;
        if (qx < x0) x0 = qx;
        if (qx > x1) x1 = qx;
        if (qy < y0) y0 = qy;
        if (qy > y1) y1 = qy;
      }
      if (all) {
        x0 = 0;
        x1 = W - 1;
        y0 = 0;
        y1 = H - 1;
      } else {
        x0--;
        x1++;
        y0--;
        y1++;
      }
    }
    PB[w * 4] = x0;
    PB[w * 4 + 1] = x1;
    PB[w * 4 + 2] = y0;
    PB[w * 4 + 3] = y1;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !ALB || !BASE) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  sun();
  const int32_t Sx = sunX, Sy = sunY, Sz = sunZ;
  const int32_t KY = (-Sy * 4096) / Sx, KZ = (Sz * 4096) / Sx;
  const int32_t bounce = 256 + ((cl * 80) >> 8);
  const int32_t sky = 120 + ((cl * 120) >> 8);
  for (int32_t i = 0; i < W * H; i++) {
    const int32_t f = (GLS[i >> 3] >> (i & 7)) & 1 ? sky : bounce;
    FB[i * 3] = sat((BASE[i * 3] * f) >> 8);
    FB[i * 3 + 1] = sat((BASE[i * 3 + 1] * f) >> 8);
    FB[i * 3 + 2] = sat((BASE[i * 3 + 2] * f) >> 8);
  }
  const int32_t sr = (sunR * cl) >> 8, sg = (sunG * cl) >> 8, sb = (sunB * cl) >> 8;
  patchBox(Sx, Sy, Sz);
  for (int w = 0; w < 3; w++) {
    const int32_t pw = w == 0 ? 0 : w == 1 ? 3 : 4;
    const int32_t inc = w == 0 ? -Sy : w == 1 ? Sx : Sz;
    if (inc <= 0) continue;
    const int32_t xa = PB[w * 4] < 0 ? 0 : PB[w * 4], xb = PB[w * 4 + 1] >= W ? W - 1 : PB[w * 4 + 1];
    const int32_t ya = PB[w * 4 + 2] < 0 ? 0 : PB[w * 4 + 2], yb = PB[w * 4 + 3] >= H ? H - 1 : PB[w * 4 + 3];
    for (int32_t y = ya; y <= yb; y++) {
      const int32_t tr = TR[y], pr = PR[y], dy = DY[y];
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t tc = TC[x];
        const int32_t t = tc <= tr ? tc : tr, p = tc <= tr ? PC[x] : pr;
        if (p != pw) continue;
        const int32_t px = (t * DX[x]) >> 12, py = (t * dy) >> 12, pz = (t * DZ[x]) >> 12;
        const int32_t dxp = px - XL;
        const int32_t wy = py + ((KY * dxp) >> 12), wz = pz - ((KZ * dxp) >> 12);
        int32_t e = wz - WZ0;
        if (WZ1 - wz < e) e = WZ1 - wz;
        if (wy - WY0 < e) e = wy - WY0;
        if (WY1 - wy < e) e = WY1 - wy;
        int32_t mz = wz - WZM, my = wy - WYM;
        if (mz < 0) mz = -mz;
        if (my < 0) my = -my;
        const int32_t m = (mz < my ? mz : my) - MUN;
        if (m < e) e = m;
        e += 16;
        if (e <= 0) continue;
        const int32_t lit = e >= 32 ? 256 : e << 3;
        const int32_t k = (((lit * inc) >> 14) * 400) >> 8;
        const int32_t i = (y * W + x) * 3;
        FB[i] = sat(FB[i] + ((ALB[i] * ((k * sr) >> 8)) >> 8));
        FB[i + 1] = sat(FB[i + 1] + ((ALB[i + 1] * ((k * sg) >> 8)) >> 8));
        FB[i + 2] = sat(FB[i + 2] + ((ALB[i + 2] * ((k * sb) >> 8)) >> 8));
      }
    }
  }

  // the rainbows
  if (ccv != cv) facets();
  const int32_t disp = at3(K_DISP, cv);
  const int32_t wide = at3(K_WIDE, cv);
  for (int c = 0; c < NMAX; c++) {
    GL[c] = 0;
    GS[c] = 0;
  }
  for (int32_t c = 0; c < n; c++) {
    const int32_t cx = PX[c], cy = PY[c], cz = PZ[c];
    const int32_t ct2 = cosQ(TH[c]), st = sinQ(TH[c]);
    const int32_t ca = cosQ(BX[c]), sa = sinQ(BX[c]);
    const int32_t cb = cosQ(BZ[c]), sbz = sinQ(BZ[c]);
    const int32_t a00 = cb, a01 = -sbz, a02 = 0;
    const int32_t a10 = (ca * sbz) >> 14, a11 = (ca * cb) >> 14, a12 = -sa;
    const int32_t a20 = (sa * sbz) >> 14, a21 = (sa * cb) >> 14, a22 = ca;
    const int32_t m00 = (ct2 * a00 + st * a20) >> 14, m01 = (ct2 * a01 + st * a21) >> 14,
                  m02 = (ct2 * a02 + st * a22) >> 14;
    const int32_t m10 = a10, m11 = a11, m12 = a12;
    const int32_t m20 = (-st * a00 + ct2 * a20) >> 14, m21 = (-st * a01 + ct2 * a21) >> 14,
                  m22 = (-st * a02 + ct2 * a22) >> 14;
    const int32_t vx = VX[c], vy = VY[c], vz = VZ[c];
    for (int32_t k = 0; k < NS; k++) {
      const int32_t w = NW[k];
      if (w <= 0) continue;
      const int32_t n0x = NX[k], n0y = NY[k], n0z = NZ[k];
      const int32_t nx = (m00 * n0x + m01 * n0y + m02 * n0z) >> 14;
      const int32_t ny = (m10 * n0x + m11 * n0y + m12 * n0z) >> 14;
      const int32_t nz = (m20 * n0x + m21 * n0y + m22 * n0z) >> 14;
      const int32_t cs = (nx * Sx + ny * Sy + nz * Sz) >> 14;
      int32_t ex, ey, ez, sx, sy2, sz, I;
      const int32_t ac = cs < 0 ? -cs : cs;
      if (ac < 1966) continue;
      const int32_t is = IS[(ac > 16320 ? 16320 : ac) >> 6];
      if (cs > 0) {
        sx = Sx;
        sy2 = Sy;
        sz = Sz;
        ex = ((nx - ((cs * Sx) >> 14)) * is) >> 12;
        ey = ((ny - ((cs * Sy) >> 14)) * is) >> 12;
        ez = ((nz - ((cs * Sz) >> 14)) * is) >> 12;
        I = (w * (cs > 8192 ? 256 : (cs - 1966) * 256 / 6226)) >> 8;
      } else {
        sx = Sx - ((2 * cs * nx) >> 14);
        sy2 = Sy - ((2 * cs * ny) >> 14);
        sz = Sz - ((2 * cs * nz) >> 14);
        ex = ((nx + ((cs * sx) >> 14)) * is) >> 12;
        ey = ((ny + ((cs * sy2) >> 14)) * is) >> 12;
        ez = ((nz + ((cs * sz) >> 14)) * is) >> 12;
        I = (w * 200) >> 8;
      }
      const int32_t d0 = cs > 0 ? 2913 + ((6918 * (16384 - cs)) >> 14) : 546;
      int ok = 0;
      for (int32_t q = 0; q < 3; q++) {
        const int32_t dd = d0 + ((disp * q) >> 1);
        const int32_t co = cosQ(dd), si = sinQ(dd);
        const int32_t dx = (sx * co + ex * si) >> 14, dy = (sy2 * co + ey * si) >> 14, dz = (sz * co + ez * si) >> 14;
        const int32_t dv = (dx * vx + dy * vy + dz * vz) >> 14;
        if (dv > 16300) {
          const int32_t gl = ((dv - 16300) * w) >> 6;
          if (gl > GL[c]) {
            GL[c] = gl;
            GS[c] = q * 31 + 1;
          }
        }
        if (!hit(cx, cy, cz, dx, dy, dz)) break;
        if (!proj(hitX, hitY, hitZ)) break;
        RB[q * 4] = prjX;
        RB[q * 4 + 1] = prjY;
        const int32_t pl = hitP;
        int32_t inc = pl < 2 ? dy : pl < 4 ? dx : dz;
        if (inc < 0) inc = -inc;
        const int32_t dm = hitT >> 6;
        RB[q * 4 + 2] = ((((I * inc) >> 14) * 280) / (64 + dm));
        int32_t hw = (F * 8 * (56 + (hitT >> 4))) / prjZ;
        hw = (hw * wide) >> 8;
        RB[q * 4 + 3] = hw < 26 ? 26 : hw > 64 ? 64 : hw;
        PL[q] = hitP;
        ok++;
      }
      if (ok < 3) continue;
      const int32_t tr = (sunR * cl) >> 8, tg = (sunG * cl) >> 8, tb = (sunB * cl) >> 8;
      band(RB[0], RB[1], RB[4], RB[5], 0, 31, (RB[3] + RB[7]) >> 1, (RB[2] + RB[6]) >> 1, 1, 0, tr, tg, tb,
           PL[0] == PL[1] ? 640 : 320);
      band(RB[4], RB[5], RB[8], RB[9], 32, 63, (RB[7] + RB[11]) >> 1, (RB[6] + RB[10]) >> 1, 0, 1, tr, tg, tb,
           PL[1] == PL[2] ? 640 : 320);
    }
  }

  // the threads and the crystals against the sky
  for (int32_t c = 0; c < n; c++) {
    if (!proj(PX[c], WY1, PZ[c])) continue;
    const int32_t tx = prjX, ty = prjY;
    if (!proj(PX[c], PY[c], PZ[c])) continue;
    const int32_t gx = prjX, gy = prjY;
    const int32_t yA = ty >> 4, yB = gy >> 4;
    for (int32_t y = yA; y < yB; y++) {
      if (y < 0 || y >= H) continue;
      const int32_t den = yB - yA ? yB - yA : 1;
      const int32_t x = (tx + ((gx - tx) * (y - yA)) / den) >> 4;
      if (x < 0 || x >= W) continue;
      const int32_t i = (y * W + x) * 3;
      FB[i] = (uint8_t)((FB[i] * 120) >> 8);
      FB[i + 1] = (uint8_t)((FB[i + 1] * 120) >> 8);
      FB[i + 2] = (uint8_t)((FB[i + 2] * 120) >> 8);
    }
    const int32_t lx = gx >> 4, ly = gy >> 4;
    int32_t gl = GL[c];
    if (gl > 400) gl = 400;
    const int32_t sp = GS[c] ? GS[c] - 1 : -1;
    for (int32_t k = 0; k < 8; k++) {
      const int32_t x = lx + DROP[k * 2], y = ly + DROP[k * 2 + 1];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int32_t i = (y * W + x) * 3;
      const int32_t f = ((TH[c] >> 9) + k * 23) & 63;
      const int32_t lv = k == 2 || k == 5 ? 150 : 110;
      int32_t fl = cosQ(TH[c] * 2 + k * 11000) - 9000;
      fl = fl > 0 ? (fl * cl) >> 13 : 0;
      if (k == 2 || k == 5) fl += 40;
      FB[i] = sat(((FB[i] * 110) >> 8) + ((SPR[f] * lv) >> 8) + fl);
      FB[i + 1] = sat(((FB[i + 1] * 110) >> 8) + ((SPG[f] * lv) >> 8) + fl);
      FB[i + 2] = sat(((FB[i + 2] * 110) >> 8) + ((SPB[f] * lv) >> 8) + fl);
    }
    if (gl > 16) {
      const int32_t ar = gl > 200 ? 3 : gl > 80 ? 2 : 1;
      for (int32_t k = -ar; k <= ar; k++) {
        for (int h = 0; h < 2; h++) {
          const int32_t x = lx + (h ? k : 0), y = ly + (h ? 0 : k);
          if (h == 0 && k == 0) continue;
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const int32_t i = (y * W + x) * 3;
          const int32_t d = k < 0 ? -k : k;
          const int32_t v = d == 0 ? gl : (gl * (d == 1 ? 150 : d == 2 ? 70 : 30)) >> 8;
          int32_t r = FB[i], g = FB[i + 1], b = FB[i + 2];
          if (sp >= 0) {
            r += (SPR[sp] * v) >> 8;
            g += (SPG[sp] * v) >> 8;
            b += (SPB[sp] * v) >> 8;
          } else {
            r += v;
            g += v;
            b += v;
          }
          FB[i] = sat(r);
          FB[i + 1] = sat(g);
          FB[i + 2] = sat(b);
        }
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

}  // namespace Suncatcher
