// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hold Still
// Author:  patternflow-lab
// Lineage: original, pattern round 586
// Twin:    incoming/pattern-study/patterns/hold-still.js (the JavaScript is the source of truth)
//
// The device's copy of Hold Still, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the soap
// film's 256 colours from 65 constants, a lamp's fall-off along one axis, the
// film's two swirls, a bubble's rim and face, the reflection's spot, the wall's
// rows and columns, a circle's half widths and the soft knee to the panel, all
// from integers so the JavaScript builds the same ones. A tick moves at most 6
// lamps and 128 bubbles. Each bubble reads the lamps' light at its middle (one
// multiply and a table read a lamp it is near), and when its clock runs, the
// air from three eddies (four sine reads each), a few shifts, and a look at
// each bubble that stood still last tick, which costs a square root only when
// the two touch. A frame clears the lamps' light and adds each pool inside its
// own square as its row's light times its column's, one multiply an LED. It
// lays the wall from a row less a column with the pools in one pass. Each
// bubble is drawn a row at a time over only the columns its rim reaches, found
// from the half-width table, and a bubble in the dark skips the middle of each
// row, where its rim has faded. An LED of a rim costs a distance, two
// multiplies for the distance to the rim and the face, two table reads for the
// film's swirls, whose angles step along the row, and two multiplies a channel.
// The two reflections are drawn inside squares of 3 by 3 LEDs. The pools are
// 16 KB and the frame 48 KB from PFMem in setup(). No libm call runs after
// setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HoldStill {
const char* NAME = "Hold Still";
const char* const KNOB_LABELS[4] = {"Hold", "Lamps", "Soap", "Roam"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int NB = 128;
constexpr int NL = 6;
constexpr int32_t COUNTS[5] = {1, 2, 3, 4, 6};
constexpr int32_t RADL[5] = {30, 26, 23, 20, 16};
constexpr int WARM = 600;
constexpr int32_t POPT = 20 * 256;
constexpr int32_t MOON = 84;
constexpr int32_t RISE = 300;
constexpr int32_t DRAG = 7;
constexpr int32_t HOLDT = 1080;
constexpr int32_t GUST = 1300;
constexpr int32_t VM[5] = {14, 120, 300, 800, 2000};
constexpr int32_t HOMEX[5][6] = {
    {32, 0, 0, 0, 0, 0},
    {24, 40, 0, 0, 0, 0},
    {20, 44, 22, 0, 0, 0},
    {20, 44, 20, 44, 0, 0},
    {18, 46, 18, 46, 18, 46},
};
constexpr int32_t HOMEY[5][6] = {
    {64, 0, 0, 0, 0, 0},
    {40, 90, 0, 0, 0, 0},
    {30, 64, 100, 0, 0, 0},
    {24, 52, 80, 108, 0, 0},
    {18, 36, 56, 74, 94, 112},
};
constexpr int32_t RMIN[3] = {440, 620, 920};
constexpr int32_t RMAX[3] = {870, 1540, 2180};
constexpr int32_t LMIN[3] = {220, 720, 1500};
constexpr int32_t LMAX[3] = {520, 1800, 3000};
constexpr int32_t TMIN[3] = {110, 150, 186};
constexpr int32_t TMAX[3] = {160, 210, 250};
constexpr int32_t PK0[3] = {9, 3, 2};
constexpr int32_t PK1[3] = {9, 5, 3};
constexpr int32_t PI0[3] = {20, 64, 90};
constexpr int32_t PI1[3] = {36, 106, 120};
constexpr uint8_t FILM[65 * 3] = {
    0, 0, 0, 60, 63, 76, 116, 120, 140, 164, 167, 190, 204, 204, 225, 235, 230, 243, 255, 246, 243, 255, 250, 227,
    255, 242, 193, 255, 223, 143, 255, 192, 74, 238, 154, 0, 202, 95, 53, 158, 7, 129, 103, 0, 185, 0, 92, 225,
    0, 157, 252, 0, 189, 250, 103, 219, 235, 166, 241, 205, 214, 251, 161, 251, 249, 100, 255, 234, 0, 255, 207, 9,
    255, 169, 104, 255, 120, 162, 255, 60, 204, 218, 0, 231, 160, 66, 242, 59, 124, 237, 0, 199, 239, 0, 238, 222,
    0, 249, 176, 71, 242, 99, 167, 243, 78, 225, 233, 103, 255, 213, 145, 255, 184, 182, 255, 150, 209, 255, 116, 224,
    255, 94, 226, 242, 101, 216, 195, 128, 196, 131, 160, 170, 0, 189, 146, 0, 226, 158, 0, 235, 157, 55, 226, 150,
    143, 223, 173, 197, 213, 193, 235, 198, 205, 255, 179, 209, 255, 160, 204, 255, 146, 192, 255, 139, 177, 249, 143, 162,
    222, 154, 154, 190, 169, 154, 154, 184, 163, 121, 196, 176, 102, 204, 188, 110, 208, 195, 137, 208, 197, 169, 204, 194,
    194, 198, 189,
};
constexpr int32_t EKX[3] = {1170, 2114, 728};
constexpr int32_t EKY[3] = {910, 1489, 504};
constexpr int32_t EAX[3] = {220, 120, 230};
constexpr int32_t EAY[3] = {283, 170, 332};
constexpr int32_t EWX[3] = {37, -23, 11};
constexpr int32_t EWY[3] = {-29, 17, 13};
constexpr int32_t POOLR[3] = {112, 150, 160};
constexpr int32_t POOLG[3] = {126, 128, 124};
constexpr int32_t POOLB[3] = {150, 92, 80};
constexpr int32_t LAMPR[3] = {190, 220, 236};
constexpr int32_t LAMPG[3] = {205, 190, 180};
constexpr int32_t LAMPB[3] = {230, 150, 110};

// knobs, opening where the Lab opens them
float holdK = 0.0f;
float lampsK = 2.0f;
float soapK = 0.0f;
float roamK = 0.06f;

static int16_t SN[4096];
static int16_t PAL[256 * 3];
static int16_t LP[256];
static int16_t EP[113];
static int16_t FP[256];
static int16_t HP[80];
static uint8_t TM[1024];
static int16_t GP[256];
static int16_t CW[65];
static int32_t GX[W];
static int8_t S22[1024], S12[1024];
static int16_t WY[H * 3], WX[W * 3];

static uint16_t* LB = nullptr;  // the lamps' light on the wall, from PFMem
static uint16_t* FB = nullptr;  // the frame before the knee, from PFMem

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t hv = 0, ni = 2, n = 3, sv = 0, rv = 15;
static int32_t LX[NL], LY[NL], LVX[NL], LVY[NL], LTX[NL], LTY[NL], LD[NL], LPH[NL], LW[NL], LV[NL];
static int32_t EPX[3], EPY[3];
static uint8_t BA[NB];
static int32_t BX[NB], BY[NB], BVX[NB], BVY[NB], BRU[NB], BLU[NB], BTU[NB], BS[NB], BAGE[NB], BPOP[NB];
static int32_t BPH[NB], BSW[NB], BD[NB], BHT[NB], BL[NB], BLI[NB];
static uint8_t BH[NB];
static int32_t HL[NB], hn = 0;
static int32_t pt = 30, gt = 2400, gk = -1, gd = 0, gdir = 1, gen = 0, ot = 6000, okk = -1, od = 0, gl = 256,
               bt = 3000;
static int32_t lb = 0, airx = 0, airy = 0;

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
static inline int32_t sinF(int32_t a) { return SN[(a >> 4) & 4095]; }
static inline int32_t cosF(int32_t a) { return SN[((a >> 4) + 1024) & 4095]; }

static int32_t isqrt(int32_t v) {
  int32_t r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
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
  for (int32_t i = 0; i < 256; i++) {
    const int32_t k = i >> 2, f = i & 3;
    for (int32_t c = 0; c < 3; c++) {
      const int32_t a = FILM[k * 3 + c], b = FILM[(k + 1) * 3 + c];
      PAL[i * 3 + c] = (int16_t)(a + (((b - a) * f) >> 2));
    }
  }
  for (int32_t u = 0; u < 256; u++) LP[u] = (int16_t)(((256 - u) * (256 - u)) >> 8);
  for (int32_t i = 0; i < 113; i++) {
    const int32_t e = i * 8 - 640;
    int32_t a;
    if (e >= -80)
      a = 256 - (((e + 80) * 256) / 260);
    else
      a = ((e + 400) * 256) / 320;
    if (a < 0) a = 0;
    EP[i] = (int16_t)((a * a) >> 8);
  }
  for (int32_t u = 0; u < 256; u++) FP[u] = (int16_t)(8 + ((((u * u) >> 8) * u * 60) >> 16));
  for (int32_t i = 0; i < 80; i++) {
    const int32_t t = 256 - ((i * 4 * 256) / 316);
    HP[i] = (int16_t)(t > 0 ? (t * t) >> 8 : 0);
  }
  for (int32_t u = 0, v = 1 << 14; u < 256; u++, v = (v * 64269) >> 16) GP[u] = (int16_t)((v + 32) >> 6);
  for (int32_t i = 0; i < 1024; i++) {
    S22[i] = (int8_t)((22 * SN[i * 4]) >> 14);
    S12[i] = (int8_t)((12 * SN[i * 4]) >> 14);
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t f = 256 - ((y * 150) >> 7);
    WY[y * 3] = (int16_t)((10 * f) >> 8);
    WY[y * 3 + 1] = (int16_t)((15 * f) >> 8);
    WY[y * 3 + 2] = (int16_t)((31 * f) >> 8);
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t f = (x * 24) >> 6;
    WX[x * 3] = (int16_t)((10 * f + 128) >> 8);
    WX[x * 3 + 1] = (int16_t)((15 * f + 128) >> 8);
    WX[x * 3 + 2] = (int16_t)((31 * f + 128) >> 8);
  }
  for (int32_t k = 0; k <= 64; k++) CW[k] = (int16_t)isqrt(65536 - 16 * k * k);
  for (int32_t v = 0; v < 1024; v++) TM[v] = (uint8_t)(v < 176 ? v : 176 + (((v - 176) * 79) / (v - 176 + 79)));
}

static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8);
}
static inline int32_t soap(const int32_t* A) { return at3(A, sv); }
static inline int32_t radiusOf(int32_t i) {
  return ((soap(RMIN) + (((soap(RMAX) - soap(RMIN)) * BRU[i]) >> 8)) * BS[i]) >> 8;
}
static inline int32_t lifeOf(int32_t i) {
  const int32_t l = soap(LMIN) + (((soap(LMAX) - soap(LMIN)) * BLU[i]) >> 8);
  return BS[i] > 256 ? l * 2 : l;
}

static int32_t light(int32_t x, int32_t y) {
  const int32_t R = RADL[ni];
  const int32_t RI = 65536 / (R * R);
  const int32_t lim = R << 4;
  int32_t L = 0, best = 0;
  lb = -1;
  for (int32_t i = 0; i < n; i++) {
    const int32_t dx = (x - LX[i]) >> 8, dy = (y - LY[i]) >> 8;
    if (dx >= lim || dx <= -lim || dy >= lim || dy <= -lim) continue;
    const int32_t u = ((dx * dx + dy * dy) * RI) >> 16;
    if (u >= 256) continue;
    const int32_t l = (LP[u] * LV[i]) >> 8;
    L += l;
    if (l > best) {
      best = l;
      lb = i;
    }
  }
  return (L * gl) >> 8;
}

static void target(int32_t i) {
  const int32_t m = rv + 256;
  int32_t sp = m >> 2;
  if (sp > 64) sp = 64;
  int32_t tx = HOMEX[ni][i], ty = HOMEY[ni][i];
  if (sp > 0) {
    tx += rndi(2 * sp + 1) - sp;
    ty += rndi(4 * sp + 1) - 2 * sp;
  }
  tx = tx < 6 ? 6 : tx > 58 ? 58 : tx;
  ty = ty < 8 ? 8 : ty > 120 ? 120 : ty;
  LTX[i] = tx << 12;
  LTY[i] = ty << 12;
}

static void placeLamp(int32_t i) {
  target(i);
  LX[i] = LTX[i];
  LY[i] = LTY[i];
  LVX[i] = 0;
  LVY[i] = 0;
  LD[i] = rndi(120);
  LPH[i] = rndi(65536);
  LW[i] = 40 + rndi(60);
  LV[i] = 216;
}

static int32_t freeSlot() {
  for (int32_t i = 0; i < NB; i++)
    if (!BA[i]) return i;
  return -1;
}

static int32_t blow(int32_t x, int32_t y, int32_t vx, int32_t vy, int big) {
  const int32_t i = freeSlot();
  if (i < 0) return -1;
  BA[i] = 1;
  BH[i] = 0;
  BX[i] = x;
  BY[i] = y;
  BVX[i] = vx;
  BVY[i] = vy;
  BRU[i] = rndi(256);
  BLU[i] = rndi(256);
  BTU[i] = rndi(256);
  BS[i] = big ? 560 : 256;
  BAGE[i] = 0;
  BPOP[i] = -1;
  BPH[i] = rndi(65536);
  BSW[i] = 200 + rndi(500);
  BD[i] = rndi(65536);
  BHT[i] = 0;
  BL[i] = 0;
  BLI[i] = -1;
  return i;
}

static void puff() {
  const int32_t k = soap(PK0) + rndi(soap(PK1));
  const int32_t e = rndi(10);
  int32_t x, y, vx, vy;
  if (e < 5) {
    x = (6 + rndi(52)) << 12;
    y = 133 << 12;
    vx = 0;
    vy = -1250;
  } else if (e < 8) {
    x = -6 * 4096;
    y = (12 + rndi(108)) << 12;
    vx = 1100;
    vy = -300;
  } else {
    x = 70 << 12;
    y = (12 + rndi(108)) << 12;
    vx = -1100;
    vy = -300;
  }
  for (int32_t j = 0; j < k; j++) {
    const int32_t jx = rndi(6 * 4096 + 1) - 3 * 4096;
    const int32_t jy = rndi(6 * 4096 + 1) - 3 * 4096;
    const int32_t wx = rndi(501) - 250;
    const int32_t wy = rndi(501) - 250;
    blow(x + jx, y + jy, vx + wx, vy + wy, 0);
  }
}

static void air(int32_t x, int32_t y) {
  int32_t vx = 0, vy = -RISE;
  for (int32_t j = 0; j < 3; j++) {
    const int32_t ax = ((x * EKX[j]) >> 12) + EPX[j], ay = ((y * EKY[j]) >> 12) + EPY[j];
    const int32_t sx = sinF(ax), cx = cosF(ax), sy = sinF(ay), cy = cosF(ay);
    vx += (EAX[j] * ((sx * cy) >> 14)) >> 14;
    vy -= (EAY[j] * ((cx * sy) >> 14)) >> 14;
  }
  vx += (gdir * GUST * gen) >> 8;
  airx = vx;
  airy = vy;
}

// a moving bubble that meets a stopped one stops against it
static void touch(int32_t i) {
  const int32_t r0 = soap(RMIN), rd = soap(RMAX) - r0;
  const int32_t ri = ((r0 + ((rd * BRU[i]) >> 8)) * BS[i]) >> 8;
  for (int32_t k = 0; k < hn; k++) {
    const int32_t j = HL[k];
    if (j == i || !BA[j]) continue;
    const int32_t rc = ((ri + (((r0 + ((rd * BRU[j]) >> 8)) * BS[j]) >> 8)) * 232) >> 8;
    const int32_t dx = (BX[i] - BX[j]) >> 4, dy = (BY[i] - BY[j]) >> 4;
    if (dx >= rc || dx <= -rc || dy >= rc || dy <= -rc) continue;
    const int32_t d2 = dx * dx + dy * dy;
    if (d2 >= rc * rc) continue;
    int32_t d = isqrt(d2), nx = dx, ny = dy, push = rc - d;
    if (d < 16) {
      nx = 0;
      ny = -256;
      d = 256;
      push = rc;
    }
    BX[i] += ((nx * push) / d) << 4;
    BY[i] += ((ny * push) / d) << 4;
    const int32_t vn = (BVX[i] * nx + BVY[i] * ny) / d;
    if (vn < 0) {
      BVX[i] -= (vn * nx) / d;
      BVY[i] -= (vn * ny) / d;
    }
  }
}

static void tick() {
  T++;
  for (int32_t j = 0; j < 3; j++) {
    EPX[j] = (EPX[j] + EWX[j]) & 65535;
    EPY[j] = (EPY[j] + EWY[j]) & 65535;
  }
  if (gk >= 0) {
    gk++;
    if (gk >= gd) {
      gk = -1;
      gen = 0;
    } else
      gen = SN[((gk * 32768) / gd) >> 4] >> 6;
  } else if (--gt <= 0) {
    gk = 0;
    gd = 150 + rndi(100);
    gdir = rndi(2) ? 1 : -1;
    gt = 1800 + rndi(3600);
  }
  if (okk >= 0) {
    okk++;
    const int32_t k = okk;
    if (k >= od) {
      okk = -1;
      gl = 256;
    } else if (k < 12)
      gl = (k & 2) ? 200 : 30;
    else if (k < od - 30)
      gl = 0;
    else
      gl = ((k - (od - 30)) * 256) / 30;
  } else if (--ot <= 0) {
    okk = 0;
    od = 72 + rndi(60);
    ot = 4800 + rndi(6000);
  }
  const int32_t m = rv + 256;
  const int32_t ri = m >> 7, rf = m & 127;
  const int32_t vmax = ri >= 4 ? VM[4] : VM[ri] + (((VM[ri + 1] - VM[ri]) * rf) >> 7);
  for (int32_t i = 0; i < n; i++) {
    LPH[i] = (LPH[i] + LW[i]) & 65535;
    LV[i] = 216 + ((40 * sinF(LPH[i])) >> 14);
    const int32_t dx = LTX[i] - LX[i], dy = LTY[i] - LY[i];
    if (LD[i] > 0) {
      if (--LD[i] == 0) target(i);
    } else if (dx < 8192 && dx > -8192 && dy < 8192 && dy > -8192) {
      LD[i] = (((30 + rndi(200)) * (600 - m)) >> 8) + 1;
    }
    int32_t ux = dx >> 5, uy = dy >> 5;
    ux = ux > vmax ? vmax : ux < -vmax ? -vmax : ux;
    uy = uy > vmax ? vmax : uy < -vmax ? -vmax : uy;
    LVX[i] += (ux - LVX[i]) >> 4;
    LVY[i] += (uy - LVY[i]) >> 4;
    LX[i] += LVX[i];
    LY[i] += LVY[i];
  }
  if (--pt <= 0) {
    puff();
    pt = soap(PI0) + rndi(soap(PI1));
  }
  if (--bt <= 0) {
    const int32_t x = (14 + rndi(36)) << 12;
    blow(x, 142 << 12, 0, -900, 1);
    bt = 2400 + rndi(3600);
  }
  for (int32_t i = 0; i < NB; i++) {
    if (!BA[i]) continue;
    const int32_t x = BX[i], y = BY[i];
    const int32_t L = light(x, y);
    const int32_t li = lb;
    int32_t rate;
    if (hv <= 0) {
      const int32_t coef = -512 + (((-hv) * 1280) >> 8);
      rate = 256 + ((L * coef) >> 8);
      rate = rate < 0 ? 0 : rate > 1024 ? 1024 : rate;
    } else {
      rate = 256 - (((512 + 2 * hv) * L) >> 8);
      if (rate <= 0) {
        rate = 0;
        BHT[i] = (hv * HOLDT) >> 8;
      } else if (BHT[i] > 0) {
        BHT[i]--;
        rate = 0;
      }
    }
    if (rate == 0) {
      BH[i] = 1;
      if (L >= BL[i]) {
        BL[i] = L;
        BLI[i] = li;
      }
      continue;
    }
    BH[i] = 0;
    BL[i] = L;
    BLI[i] = li;
    if (BPOP[i] >= 0) {
      BPOP[i] += rate;
      if (BPOP[i] >= POPT) BA[i] = 0;
      continue;
    }
    air(x, y);
    BVX[i] += ((((airx - BVX[i]) * DRAG) >> 8) * rate) >> 8;
    BVY[i] += ((((airy - BVY[i]) * DRAG) >> 8) * rate) >> 8;
    BX[i] += (BVX[i] * rate) >> 8;
    BY[i] += (BVY[i] * rate) >> 8;
    if (hn > 0) touch(i);
    BAGE[i] += rate;
    BPH[i] = (BPH[i] + ((BSW[i] * rate) >> 8)) & 65535;
    if (BAGE[i] >= lifeOf(i) << 8) BPOP[i] = 0;
    const int32_t r = (radiusOf(i) >> 8) + 3;
    const int32_t bx = BX[i] >> 12, by = BY[i] >> 12;
    if (by < -r || bx < -r - 8 || bx > W + r + 8 || by > H + 40) BA[i] = 0;
  }
  hn = 0;
  for (int32_t i = 0; i < NB; i++)
    if (BA[i] && BH[i] && BPOP[i] < 0) HL[hn++] = i;
}

static void scatter() {
  for (int32_t j = 0; j < 52; j++) {
    const int32_t x = (2 + rndi(60)) << 12;
    const int32_t y = (4 + rndi(120)) << 12;
    const int32_t i = blow(x, y, 0, -RISE, 0);
    if (i >= 0) BAGE[i] = ((lifeOf(i) * rndi(256)) >> 8) << 8;
  }
}

void setup() {
  tables();
  if (!LB) LB = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!FB) FB = (uint16_t*)PFMem::alloc((size_t)W * H * 3 * 2);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &holdK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lampsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &soapK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &roamK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!LB || !FB) return;
  hv = knob256(holdK, -256, 256);
  int32_t nk = (knob256(lampsK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  sv = knob256(soapK, -256, 256);
  rv = knob256(roamK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ni = nk;
    n = COUNTS[nk];
    for (int32_t i = 0; i < NL; i++) placeLamp(i);
    for (int32_t j = 0; j < 3; j++) {
      EPX[j] = rndi(65536);
      EPY[j] = rndi(65536);
    }
    gt = 900 + rndi(2400);
    ot = 3600 + rndi(4800);
    bt = 1200 + rndi(2400);
    scatter();
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nk != ni) {
    const int32_t nn = COUNTS[nk];
    ni = nk;
    for (int32_t i = n; i < nn; i++) placeLamp(i);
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

// a reflection of strength k/65536 around (hx4, hy4) in 1/16 LED, in the colour r, g, b
static void spot(int32_t hx4, int32_t hy4, int32_t k, int32_t r, int32_t g, int32_t b) {
  int32_t y0 = (hy4 - 17 + 7) >> 4, y1 = (hy4 + 17 - 8) >> 4;
  int32_t x0 = (hx4 - 17 + 7) >> 4, x1 = (hx4 + 17 - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (x0 < 0) x0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (x1 > W - 1) x1 = W - 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t ey = y * 16 + 8 - hy4;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t ex = x * 16 + 8 - hx4;
      const int32_t h2 = ex * ex + ey * ey;
      if (h2 >= 316) continue;
      const int32_t h = (HP[h2 >> 2] * k) >> 16;
      const int32_t o = (y * W + x) * 3;
      FB[o] += (h * r) >> 8;
      FB[o + 1] += (h * g) >> 8;
      FB[o + 2] += (h * b) >> 8;
    }
  }
}

static void bubble(int32_t i) {
  const int32_t pop = BPOP[i];
  const int32_t r8 = radiusOf(i);
  const int32_t r4 = r8 >> 4;
  const int32_t cx4 = BX[i] >> 8, cy4 = BY[i] >> 8;
  const int32_t p = pop >= 0 ? (pop * 256) / POPT : 0;
  const int32_t rr4 = pop >= 0 ? r4 + ((r4 * p * 3) >> 9) : r4;
  const int32_t rsq = rr4 * rr4;
  const int32_t I8 = (8 << 16) / rr4;
  const int32_t RN = (1 << 16) / r4;
  const int32_t RIB = (1 << 24) / (r4 * r4);
  const int32_t ro = rr4 + 11;
  const int32_t QO = (64 << 16) / ro;
  int32_t y0 = (cy4 - ro + 7) >> 4, y1 = (cy4 + ro - 8) >> 4;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (y0 > y1 || cx4 + ro < 0 || cx4 - ro > W * 16) return;
  int32_t Lb = BL[i];
  if (Lb > 300) Lb = 300;
  const int32_t gR = (MOON * 150 + Lb * at3(LAMPR, hv)) >> 8, gG = (MOON * 180 + Lb * at3(LAMPG, hv)) >> 8;
  const int32_t gB = (MOON * 256 + Lb * at3(LAMPB, hv)) >> 8;
  const int32_t life = lifeOf(i) << 8;
  int32_t af = ((BAGE[i] >> 8) * 256) / (life >> 8);
  if (af > 256) af = 256;
  const int32_t T0 = soap(TMIN) + (((soap(TMAX) - soap(TMIN)) * BTU[i]) >> 8);
  const int32_t Tb = 6 + (((T0 - 6) * (256 - af)) >> 8);
  const int32_t ph1 = BPH[i], ph2 = (-((BPH[i] * 3) >> 1)) & 65535;
  const int32_t da = (BD[i] + (BPH[i] >> 3)) & 65535;
  const int32_t c = cosF(da), sn = sinF(da);
  const int32_t RC = (RN * c) >> 8, RS = (RN * sn) >> 8;
  const int32_t U1 = (RC * 140) >> 10, V1 = (RS * 140) >> 10;
  const int32_t U2 = (RS * 90) >> 10, V2 = -((RC * 90) >> 10);
  const int32_t U3 = (RC * 900) >> 10, V3 = (RS * 900) >> 10;
  const int32_t hole = pop >= 0 ? rsq - 1 : Lb < 24 ? rsq - 40 * rr4 - 64 : 0;
  const int32_t rh = hole > 0 ? isqrt(hole) : 0;
  const int32_t QH = rh > 0 ? ((64 << 16) + rh - 1) / rh : 0;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy4 = y * 16 + 8 - cy4;
    const int32_t ady = dy4 < 0 ? -dy4 : dy4;
    if (ady >= ro) continue;
    const int32_t dy2 = dy4 * dy4;
    const int32_t w = (ro * (CW[(ady * QO) >> 16] + 1) + 255) >> 8;
    int32_t xa = (cx4 - w + 7) >> 4, xb = (cx4 + w - 8) >> 4;
    if (xa < 0) xa = 0;
    if (xb > W - 1) xb = W - 1;
    int32_t ka = W, kb = W;
    if (ady < rh) {
      const int32_t wh = (rh * CW[(ady * QH + 65535) >> 16]) >> 8;
      ka = (cx4 - wh + 7) >> 4;
      kb = (cx4 + wh - 8) >> 4;
      if (ka > kb) ka = kb = W;
    }
    const int32_t dyn = (dy4 * RN) >> 8;
    const int32_t td = Tb + ((dyn * 34) >> 8);
    for (int part = 0; part < 2; part++) {
      const int32_t xs = part == 0 ? xa : (kb + 1 > xa ? kb + 1 : xa);
      const int32_t xe = part == 0 ? (ka - 1 < xb ? ka - 1 : xb) : xb;
      if (xs > xe) continue;
      const int32_t ox = xs * 16 + 8 - cx4;
      uint16_t* f = FB + (y * W + xs) * 3;
      if (pop >= 0) {
        int32_t b3 = ((ox * U3 + dy4 * V3) >> 4) + ph1;
        for (int32_t dx4 = ox, x = xs; x <= xe; x++, dx4 += 16, f += 3, b3 += U3) {
          const int32_t e8 = ((dx4 * dx4 + dy2 - rsq) * I8) >> 16;
          if (e8 >= 168 || e8 < 0) continue;
          const int32_t fr = SN[(b3 >> 4) & 4095];
          if (fr <= 0) continue;
          const int32_t a = (((EP[(e8 + 640) >> 3] * (256 - p)) >> 8) * (fr >> 6)) >> 8;
          f[0] += (200 * a * gR) >> 16;
          f[1] += (205 * a * gG) >> 16;
          f[2] += (215 * a * gB) >> 16;
        }
        continue;
      }
      int32_t b1 = ((ox * U1 + dy4 * V1) >> 4) + ph1;
      int32_t b2 = ((ox * U2 + dy4 * V2) >> 4) + ph2;
      for (int32_t dx4 = ox, x = xs; x <= xe; x++, dx4 += 16, f += 3, b1 += U1, b2 += U2) {
        const int32_t d2 = dx4 * dx4 + dy2;
        const int32_t e8 = ((d2 - rsq) * I8) >> 16;
        if (e8 >= 168) continue;
        int32_t a = EP[e8 < -640 ? 0 : (e8 + 640) >> 3];
        const int32_t u = (d2 * RIB) >> 16;
        if (u < 256) a += FP[u];
        if (a > 256) a = 256;
        int32_t t = td + S22[(b1 >> 6) & 1023] + S12[(b2 >> 6) & 1023];
        t = (t < 0 ? 0 : t > 255 ? 255 : t) * 3;
        f[0] += (PAL[t] * a * gR) >> 16;
        f[1] += (PAL[t + 1] * a * gG) >> 16;
        f[2] += (PAL[t + 2] * a * gB) >> 16;
      }
    }
  }
  if (pop >= 0) return;
  const int32_t li = BLI[i];
  if (li >= 0 && Lb > 0) {
    int32_t hx = 0, hy = -((r4 * 150) >> 8);
    const int32_t vx = (LX[li] - BX[i]) >> 8, vy = (LY[li] - BY[i]) >> 8;
    const int32_t len = isqrt(vx * vx + vy * vy);
    if (len > 16) {
      hx = (vx * ((r4 * 150) >> 8)) / len;
      hy = (vy * ((r4 * 150) >> 8)) / len;
    }
    spot(cx4 + hx, cy4 + hy, (Lb > 256 ? 256 : Lb) * 200, 255, 236, 200);
  }
  const int32_t m = -((r4 * 108) >> 8);
  spot(cx4 + m, cy4 + m, 60 * 256, 170, 200, 255);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !LB) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(LB, 0, (size_t)W * H * 2);
  const int32_t R = RADL[ni];
  const int32_t RI = 65536 / (R * R);
  for (int32_t i = 0; i < n; i++) {
    const int32_t lx4 = LX[i] >> 8, ly4 = LY[i] >> 8;
    int32_t x0 = (lx4 >> 4) - R, x1 = (lx4 >> 4) + R, y0 = (ly4 >> 4) - R, y1 = (ly4 >> 4) + R;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t lv = LV[i];
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = x * 16 + 8 - lx4;
      const int32_t u = (dx * dx * RI) >> 16;
      GX[x] = u < 256 ? GP[u] : 0;
    }
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = y * 16 + 8 - ly4;
      const int32_t u = (dy * dy * RI) >> 16;
      if (u >= 256) continue;
      const int32_t gy = (GP[u] * lv) >> 8;
      uint16_t* row = LB + y * W;
      for (int32_t x = x0; x <= x1; x++) row[x] += (GX[x] * gy) >> 8;
    }
  }
  const int32_t pr = (at3(POOLR, hv) * gl) >> 8, pg = (at3(POOLG, hv) * gl) >> 8, pb = (at3(POOLB, hv) * gl) >> 8;
  for (int32_t y = 0, p = 0; y < H; y++) {
    const int32_t r = WY[y * 3], g = WY[y * 3 + 1], b = WY[y * 3 + 2];
    for (int32_t x = 0; x < W; x++, p++) {
      const int32_t o = p * 3, L = LB[p];
      FB[o] = (uint16_t)(r - WX[x * 3] + ((L * pr) >> 8));
      FB[o + 1] = (uint16_t)(g - WX[x * 3 + 1] + ((L * pg) >> 8));
      FB[o + 2] = (uint16_t)(b - WX[x * 3 + 2] + ((L * pb) >> 8));
    }
  }
  for (int32_t i = 0; i < NB; i++)
    if (BA[i]) bubble(i);
  for (int32_t y = 0, o = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++, o += 3) {
      const int32_t r = FB[o], g = FB[o + 1], b = FB[o + 2];
      PFCanvas::setPixel(x, y, TM[r > 1023 ? 1023 : r], TM[g > 1023 ? 1023 : g], TM[b > 1023 ? 1023 : b]);
    }
  PFCanvas::present();
}
}  // namespace HoldStill
