// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ice Lantern
// Author:  patternflow-lab
// Lineage: original, pattern round 479.
// Twin:    incoming/pattern-study/patterns/ice-lantern.js (the JavaScript is the source of truth)
//
// The device's copy of Ice Lantern, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Two steps a frame at 30 frames a second. A step moves the hot air
// of 1540 block cells up one row, melts and refreezes them, and sweeps the
// light over all 2048 cells every other step, each way in turn. Drawing works out one
// tone a cell, lays each line of cells out at the LEDs' places once, and gives each
// LED a tone between two lines and a colour from the nearer line's mix of ice,
// through one palette table. The cell fields are allocated once in setup().
// work.ts puts it at 7.4 ms a frame on the board at the opening and 7.6 ms at the
// heaviest knob setting.
// Everything is integers, so this copy and the JavaScript draw the same LEDs.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace IceLantern {
const char* NAME = "Ice Lantern";
const char* const KNOB_LABELS[4] = {"Cold", "Wicks", "Clarity", "Wax"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int GW = 32;  // the ice is worked on cells of two by two LEDs
constexpr int GH = 64;
constexpr int NC = GW * GH;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 1200;    // steps run before the first frame
constexpr int BX0 = 2;           // the block, in cells
constexpr int BX1 = 30;
constexpr int BY0 = 6;
constexpr int BY1 = 61;
constexpr int32_t AIRTH = 2048;  // a cell with less ice than this is open
constexpr int MAXC = 7;
constexpr int32_t EXA = 4096;    // how far the eye settles, 4096ths
constexpr int MAXK = 12;

float coldK = 0.0f, wicksK = 2.0f, clarityK = 0.0f, waxK = 0.06f;  // where the Lab opens them

static int16_t QS[1025];
static uint8_t MASK[NC];
static uint8_t FACE[NC];
static uint8_t INNER[NC];
static int16_t CORE[NC];
static uint8_t ICEP[256 * 3];
static uint8_t HOLP[256 * 3];
static int32_t LAT[9 * 17];

static int32_t* IC = nullptr;   // ice, 4096 solid
static int32_t* CL = nullptr;   // how cloudy the ice refrozen there is
static int32_t* HT = nullptr;   // hot air
static int32_t* HN = nullptr;
static int32_t* EX = nullptr;   // heat given to ice this step
static int32_t* HD = nullptr;   // how hard the ice is to melt there
static int32_t* LT = nullptr;   // light
static int32_t* TR = nullptr;   // how much light a cell passes on
static int32_t* SRC = nullptr;  // light held at a flame
static int32_t* VV = nullptr;   // how bright each cell looks
static int32_t* MM = nullptr;   // and how much of it is ice
static int16_t* RV = nullptr;   // both laid across each row of cells at the LEDs' places
static int16_t* RM = nullptr;
static uint32_t* PAL = nullptr;  // the colour of each level for ice from none to solid in sixteenths
static int32_t IXT[W], FXT[W];   // where each column of LEDs falls between two cells, and how far
static uint8_t* BUB = nullptr;  // air bubbles frozen into the block
static int32_t SM[BY0 * GW];    // steam over the block, from the warm air its open chimneys let out
static uint8_t* FR = nullptr;
static uint8_t* FG = nullptr;
static uint8_t* FB = nullptr;

// the candles
static int32_t CS[MAXC], CX[MAXC], CY[MAXC], CA[MAXC], CLF[MAXC], CW[MAXC], CK[MAXC], CF[MAXC], CD[MAXC], CT[MAXC],
    CV[MAXC];
// the cracks
static int32_t KX[MAXK], KY[MAXK], KDX[MAXK], KDY[MAXK], KL[MAXK], KA[MAXK], KS[MAXK];

static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 2048, k3V = 0, k4V = 245;
static int32_t exS = 0;
static int32_t palBg = -1;
static uint32_t fs = 0;
static uint32_t steps = 0;
static int32_t tacc = 0;
static bool inited = false;

static bool ready() { return IC && CL && HT && HN && EX && HD && LT && TR && SRC && VV && MM && RV && RM && PAL && BUB && FR && FG && FB; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }

static inline int32_t sn(int32_t a) {
  a &= 65535;
  const int32_t q = a >> 14;
  const int32_t i = (a & 16383) >> 4;
  if (q == 0) return QS[i];
  if (q == 1) return QS[1024 - i];
  if (q == 2) return -QS[i];
  return -QS[1024 - i];
}
// 2 to the power y/4096 times b
static inline int32_t pow2(int32_t b, int32_t y) {
  const int32_t e = y >> 12;
  const int32_t f = y - (e << 12);
  const int32_t fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const int32_t v = b * fr;
  return e >= 0 ? (v >> 12) << e : v >> (12 - e);
}
// log2 of v in 256ths, for v >= 1, the bits under the top one read as a straight line
static inline int32_t lg(int32_t v) {
  if (v < 1) return 0;
  const int32_t e = 31 - __builtin_clz((uint32_t)v);
  const int32_t f = e >= 8 ? (v >> (e - 8)) & 255 : (v << (8 - e)) & 255;
  return (e << 8) + f;
}

static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(coldK * 4096.0f)));
  k2V = imax(0, imin(4096, PFMath::ifloor(wicksK * 1024.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(clarityK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(waxK * 4096.0f)));
}

static void ramp(uint8_t* out, const int32_t (*pts)[4], int n) {
  for (int i = 0; i < n - 1; i++) {
    const int32_t* a = pts[i];
    const int32_t* b = pts[i + 1];
    for (int32_t t = a[0]; t <= b[0]; t++) {
      const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
      for (int c = 0; c < 3; c++) out[t * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8));
    }
  }
}

static inline bool openCell(int c) { return MASK[c] != 1 || IC[c] < AIRTH; }
// where a candle stood the hollow takes on the ice of the walls beside it, still open
static inline void seal(int c) {
  const int32_t a = (IC[c - 1] + IC[c + 1]) >> 1;
  const int32_t v = a > AIRTH - 1 ? AIRTH - 1 : a;
  if (IC[c] < v) IC[c] = v;
}
static inline void give(int c, int32_t v) {
  if (MASK[c] != 1) {
    if (c < BY0 * GW) SM[c] += v;
    return;
  }
  if (IC[c] < AIRTH) HN[c] += v;
  else EX[c] += v;
}

static void place(int i) {
  int32_t bx = 0;
  int32_t by = 0;
  int32_t best = -1;
  for (int k = 0; k < 4; k++) {
    const int32_t x = BX0 + 2 + rndInt(BX1 - BX0 - 4);
    const int32_t y = BY0 + 6 + rndInt(BY1 - BY0 - 9);
    int32_t far = 99;
    for (int j = 0; j < MAXC; j++) {
      if (j == i || CS[j] == 0) continue;
      int32_t d = CX[j] - x;
      if (d < 0) d = -d;
      if (d < far) far = d;
    }
    if (far > best) {
      best = far;
      bx = x;
      by = y;
    }
  }
  // a candle lit inside an old hollow stands on its floor
  for (int k = 0; k < 3 && by + 1 < BY1 && IC[(by + 1) * GW + bx] < AIRTH; k++) by++;
  CX[i] = bx;
  CY[i] = by;
  CS[i] = 1;
  CA[i] = 0;
  CF[i] = 0;
  CD[i] = 0;
  CV[i] = 0;
  CT[i] = 0;
  const int32_t life = pow2(900, (k4V * 7) >> 2);
  CLF[i] = (life * (3072 + rndInt(2048))) >> 12;
  IC[by * GW + bx] = 0;
  IC[(by - 1) * GW + bx] = 0;
}

// one cell of a light sweep: the faces of the block send most of the light that reaches them back in
static inline void glow(int c) {
  if (SRC[c] > 0) {
    LT[c] = SRC[c];
    return;
  }
  if (INNER[c])
    LT[c] = (((LT[c - 1] + LT[c + 1] + LT[c - GW] + LT[c + GW]) >> 2) * TR[c]) >> 12;
  else if (MASK[c] == 1) {
    const int32_t own = (LT[c] * 3900) >> 12;
    const int32_t a = MASK[c - 1] == 1 ? LT[c - 1] : own;
    const int32_t b = MASK[c + 1] == 1 ? LT[c + 1] : own;
    const int32_t u = MASK[c - GW] == 1 ? LT[c - GW] : own;
    const int32_t d = MASK[c + GW] == 1 ? LT[c + GW] : own;
    LT[c] = (((a + b + u + d) >> 2) * TR[c]) >> 12;
  } else
    LT[c] = (((LT[c - 1] + LT[c + 1] + LT[c - GW] + LT[c + GW]) >> 2) * TR[c]) >> 12;
}

static void step() {
  const int32_t n = 1 + ((k2V * 7 + 2048) >> 12);
  const int32_t fp = 2700 + (((k4V + 4096) * 1396) >> 13);
  // the candles
  for (int i = 0; i < MAXC; i++) {
    if (CS[i] == 0) {
      if (i < n) {
        if (CW[i] > 0) CW[i]--;
        else place(i);
      }
      continue;
    }
    CA[i]++;
    CK[i] += (rndInt(1024) - 512 - CK[i]) >> 2;
    if (rndInt(60) == 0) CT[i] = rndInt(2800) - 1400;
    CV[i] += (CT[i] - CV[i]) >> 5;
    int32_t f;
    if (CS[i] == 1) {
      f = (CA[i] * 4096) / 120;
      if (CA[i] >= 120) {
        CS[i] = 2;
        f = 4096;
      }
    } else if (CS[i] == 2) {
      f = 4096;
      if (CA[i] >= CLF[i] || i >= n) {
        CS[i] = 3;
        CA[i] = 0;
      }
    } else {
      f = ((240 - CA[i]) * 4096) / 240;
      if (CA[i] >= 240) {
        CS[i] = 0;
        CW[i] = 30 + rndInt(180);
        f = 0;
        seal(CY[i] * GW + CX[i]);
        seal((CY[i] - 1) * GW + CX[i]);
      }
    }
    // a flame under ice starves; the higher its chimney climbs the more air it gets
    int32_t y = CY[i] - 2;
    const int32_t x = CX[i];
    while (y >= BY0 && MASK[y * GW + x] == 1 && IC[y * GW + x] < AIRTH) y--;
    const int32_t reach = (y < BY0 || MASK[y * GW + x] != 1) ? 4096 : ((CY[i] - 2 - y) * 4096) / (CY[i] - 1 - BY0);
    CD[i] += (reach - CD[i]) >> 5;
    const int32_t fl = CS[i] == 3 ? CK[i] : CK[i] >> 3;
    const int32_t air = 1400 + ((CD[i] * 2696) >> 12);
    CF[i] = (((((f * fp) >> 12) * air) >> 12) * (4096 + fl + CV[i])) >> 12;
  }

  // hot air: each open cell sends most of its heat up and a little to each side; ice it meets is warmed
  for (int i = 0; i < MAXC; i++)
    if (CS[i] != 0) HT[(CY[i] - 1) * GW + CX[i]] += (CF[i] * 1600) >> 12;
  for (int y = BY0; y < BY1; y++) {
    for (int x = BX0; x < BX1; x++) {
      const int c = y * GW + x;
      if (MASK[c] != 1 || IC[c] >= AIRTH) continue;
      int32_t h = HT[c];
      if (h <= 0) continue;
      h -= h >> 6;
      const int up = c - GW;
      int32_t tu, ts;
      if (openCell(up)) {
        tu = (h * 29) >> 5;
        ts = h >> 5;
      } else {
        tu = h >> 1;
        ts = h >> 3;
      }
      give(up, tu);
      give(c - 1, ts);
      give(c + 1, ts);
      HN[c] += h - tu - ts - ts;
    }
  }
  for (int c = BY0 * GW; c < BY1 * GW; c++) {
    HT[c] = HN[c];
    HN[c] = 0;
  }

  // melting, and the cold closing what is not warmed; then how much light each cell passes on
  const int32_t ab = 2 + (((4096 - k3V) * 20) >> 12) + (k3V < 0 ? (-k3V * 8) >> 12 : 0);
  const int32_t mk = pow2(2000, -((k1V * 3) >> 1));
  const int32_t fz = pow2(768, k1V * 2);
  for (int y = BY0; y < BY1; y++) {
    for (int x = BX0; x < BX1; x++) {
      const int c = y * GW + x;
      if (MASK[c] != 1) continue;
      int32_t v = IC[c];
      const int32_t e = EX[c];
      if (e > 0) {
        v -= (((e * mk) >> 12) * HD[c]) >> 12;
        if (v < 0) v = 0;
        EX[c] = 0;
      }
      if (v < 4096 && HT[c] < 40) {
        int32_t nb = v >= AIRTH ? 2 : 0;
        if (IC[c - 1] >= AIRTH && MASK[c - 1] == 1) nb++;
        if (IC[c + 1] >= AIRTH && MASK[c + 1] == 1) nb++;
        if (IC[c - GW] >= AIRTH && MASK[c - GW] == 1) nb++;
        if (MASK[c + GW] == 2 || (IC[c + GW] >= AIRTH && MASK[c + GW] == 1)) nb++;
        const int32_t inc = (fz * nb) >> 10;
        v += inc;
        if (v > 4096) v = 4096;
        const int32_t cl = CL[c] + inc * 2;
        CL[c] = cl > 4096 ? 4096 : cl;
      }
      IC[c] = v;
      if (v < AIRTH)
        TR[c] = 4060;
      else {
        const int32_t cl = CL[c] + ((CORE[c] * (4096 - k3V)) >> 13);
        TR[c] = 4094 - (((ab + ((cl * 12) >> 12)) * v) >> 12);
      }
    }
  }
  if ((steps & 7) == 0)
    for (int c = 0; c < NC; c++) CL[c] -= CL[c] >> 8;
  for (int i = 0; i < MAXC; i++) {
    if (CS[i] == 0) continue;
    IC[CY[i] * GW + CX[i]] = 0;
    IC[(CY[i] - 1) * GW + CX[i]] = 0;
    TR[CY[i] * GW + CX[i]] = 4060;
  }

  // light: a sweep every other step, each way in turn, the flames held at their brightness
  if ((steps & 1) == 0) {
    for (int i = 0; i < MAXC; i++)
      if (CS[i] != 0) SRC[(CY[i] - 1) * GW + CX[i]] = CF[i] * 64;
    if (steps & 2) {
      for (int y = GH - 2; y >= 1; y--)
        for (int x = GW - 2; x >= 1; x--) glow(y * GW + x);
    } else {
      for (int y = 1; y < GH - 1; y++)
        for (int x = 1; x < GW - 1; x++) glow(y * GW + x);
    }
    for (int i = 0; i < MAXC; i++)
      if (CS[i] != 0) SRC[(CY[i] - 1) * GW + CX[i]] = 0;
  }
  // now and then the warmed ice cracks beside a chimney, all at once, and the crack fades as it fills
  for (int k = 0; k < MAXK; k++) {
    if (KS[k] > 0) {
      KA[k]++;
      KS[k] -= 1 + (KS[k] >> 10);
      if (KS[k] < 0) KS[k] = 0;
    }
  }
  if (rndInt(50) == 0) {
    const int32_t i = rndInt(MAXC);
    if (CS[i] == 2) {
      int k = 0;
      for (int j = 1; j < MAXK; j++)
        if (KS[j] < KS[k]) k = j;
      const int32_t a = rndInt(65536);
      KX[k] = CX[i] * 2 + rndInt(9) - 4;
      KY[k] = CY[i] * 2 - 2 - rndInt(24);
      KDX[k] = sn(a + 16384) >> 6;
      KDY[k] = sn(a) >> 6;
      KL[k] = 8 + rndInt(22);
      KA[k] = 0;
      KS[k] = 4096;
    }
  }
  // the steam rises, spreads a little and thins in the cold
  for (int y = 0; y < BY0; y++) {
    for (int x = 1; x < GW - 1; x++) {
      const int c = y * GW + x;
      const int32_t below = y + 1 < BY0 ? SM[c + GW] : 0;
      int32_t v = SM[c] + ((below - SM[c]) >> 3) + ((SM[c - 1] + SM[c + 1] - 2 * SM[c]) >> 4);
      v -= v >> 5;
      SM[c] = v < 0 ? 0 : v;
    }
  }
  // the eye settles to how much flame there is
  int32_t sum = 0;
  for (int i = 0; i < MAXC; i++) sum += CF[i];
  const int32_t ex = sum > 0 ? lg(sum) - 3072 : -384;
  exS += (((ex < -384 ? -384 : ex) << 4) - exS) >> 7;
  steps++;
}

static void begin() {
  seed = rnd32() | 1;
  for (int c = 0; c < NC; c++) {
    IC[c] = MASK[c] == 1 ? 4096 : 0;
    CL[c] = 0;
    HT[c] = 0;
    HN[c] = 0;
    LT[c] = 0;
    EX[c] = 0;
  }
  for (int c = 0; c < BY0 * GW; c++) SM[c] = 0;
  for (int j = 0; j < 9 * 17; j++) LAT[j] = rndInt(4096);
  for (int y = 0; y < GH; y++) {
    for (int x = 0; x < GW; x++) {
      const int lx = x >> 2;
      const int ly = y >> 2;
      const int32_t fx = (x & 3) * 64;
      const int32_t fy = (y & 3) * 64;
      const int32_t a = LAT[ly * 9 + lx];
      const int32_t b = LAT[ly * 9 + lx + 1];
      const int32_t c = LAT[ly * 9 + 9 + lx];
      const int32_t d = LAT[ly * 9 + 9 + lx + 1];
      const int32_t top = a + (((b - a) * fx) >> 8);
      const int32_t bot = c + (((d - c) * fx) >> 8);
      const int32_t v = top + (((bot - top) * fy) >> 8);
      HD[y * GW + x] = 2400 + ((v * 2400) >> 12) + rndInt(500);
    }
  }
  fs = nextR();
  for (int p = 0; p < NPIX; p++) {
    const int32_t r = rndInt(4096);
    BUB[p] = (uint8_t)(r < 200 ? 60 + rndInt(196) : 0);
  }
  for (int i = 0; i < MAXC; i++) {
    CS[i] = 0;
    CX[i] = 0;
    CY[i] = 0;
    CA[i] = 0;
    CLF[i] = 0;
    CK[i] = 0;
    CF[i] = 0;
    CD[i] = 0;
    CT[i] = 0;
    CV[i] = 0;
    CW[i] = rndInt(400);
  }
  for (int k = 0; k < MAXK; k++) {
    KS[k] = 0;
    KA[k] = 0;
  }
  exS = 0;
  steps = 0;
  for (int32_t k = 0; k < PRE; k++) step();
}

void setup() {
  // a quarter of a sine wave in 1024 steps, 16384ths, from a series in whole numbers
  for (int32_t t = 0; t <= 1024; t++) {
    const int64_t z = (int64_t)t * 64;
    const int64_t z2 = (z * z) / 65536;
    int64_t p = 11;
    p = 307 - (p * z2) / 65536;
    p = 5223 - (p * z2) / 65536;
    p = 42334 - (p * z2) / 65536;
    p = 102944 - (p * z2) / 65536;
    const int64_t v = ((((p * z) / 65536) * 16384) + 32768) / 65536;
    QS[t] = (int16_t)(v < 16384 ? v : 16384);
  }
  // what each cell is: 0 night air, 1 the block, 2 snow
  for (int y = 0; y < GH; y++) {
    for (int x = 0; x < GW; x++) {
      uint8_t m = 0;
      if (y >= BY1) m = 2;
      else if (x >= BX0 && x < BX1 && y >= BY0) m = 1;
      if (m == 1 && y == BY0 && (x == BX0 || x == BX1 - 1)) m = 0;
      MASK[y * GW + x] = m;
    }
  }
  for (int c = 0; c < NC; c++) FACE[c] = 0;
  for (int y = 1; y < GH - 1; y++) {
    for (int x = 1; x < GW - 1; x++) {
      const int c = y * GW + x;
      if (MASK[c] == 1 && (MASK[c - 1] != 1 || MASK[c + 1] != 1 || MASK[c - GW] != 1 || MASK[c + GW] != 1)) FACE[c] = 1;
    }
  }
  for (int c = 0; c < NC; c++) INNER[c] = (MASK[c] == 1 && !FACE[c]) ? 1 : 0;
  // the cloudy core every block freezes with, from the outside in
  for (int c = 0; c < NC; c++) CORE[c] = 0;
  for (int y = BY0; y < BY1; y++) {
    for (int x = BX0; x < BX1; x++) {
      int32_t d = x - BX0;
      if (BX1 - 1 - x < d) d = BX1 - 1 - x;
      if (y - BY0 < d) d = y - BY0;
      int32_t v = (d - 3) * 700;
      v = v < 0 ? 0 : v > 4096 ? 4096 : v;
      CORE[y * GW + x] = (int16_t)v;
    }
  }
  static const int32_t ICE_PTS[7][4] = {
      {0, 0, 1, 4}, {40, 2, 10, 34}, {90, 10, 50, 110}, {150, 50, 140, 200}, {200, 150, 210, 235}, {235, 215, 232, 238}, {255, 245, 242, 225},
  };
  static const int32_t HOL_PTS[6][4] = {
      {0, 0, 0, 0}, {60, 60, 12, 0}, {120, 170, 55, 4}, {180, 240, 115, 18}, {228, 255, 170, 55}, {255, 255, 220, 130},
  };
  for (int x = 0; x < W; x++) {
    int32_t gx = x * 128 - 64;
    if (gx < 0) gx = 0;
    IXT[x] = gx >> 8;
    FXT[x] = gx & 255;
    if (IXT[x] >= GW - 1) {
      IXT[x] = GW - 2;
      FXT[x] = 255;
    }
  }
  ramp(ICEP, ICE_PTS, 7);
  ramp(HOLP, HOL_PTS, 6);
  if (!IC) {
    IC = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    CL = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    HT = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    HN = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    EX = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    HD = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    LT = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    TR = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    SRC = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    VV = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    MM = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    RV = (int16_t*)PFMem::alloc(GH * W * sizeof(int16_t));
    RM = (int16_t*)PFMem::alloc(GH * W * sizeof(int16_t));
    PAL = (uint32_t*)PFMem::alloc(17 * 256 * sizeof(uint32_t));
    for (int c = 0; c < NC; c++) TR[c] = MASK[c] == 0 ? 3300 : MASK[c] == 2 ? 3800 : 4096;
    BUB = (uint8_t*)PFMem::alloc(NPIX);
    FR = (uint8_t*)PFMem::alloc(NPIX);
    FG = (uint8_t*)PFMem::alloc(NPIX);
    FB = (uint8_t*)PFMem::alloc(NPIX);
  }
  inited = false;
  palBg = -1;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &coldK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &wicksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &clarityK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &waxK, -1.0f, 1.0f, 2.0f / 48.0f);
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

// the colour of each level for ice from none to solid in sixteenths, with the wet wall of a hollow where it is
// half melted; it changes with Clarity, so it is laid again when that knob moves
static void layPalette(int32_t bg) {
  for (int32_t mq = 0; mq <= 16; mq++) {
    const int32_t m = mq << 8;
    const int32_t q = (m * (4096 - m)) >> 12;
    const int32_t qq = (q * q) >> 10;
    for (int32_t t = 0; t < 256; t++) {
      const int32_t ti = t * 3;
      int32_t r = HOLP[ti] + (((ICEP[ti] - HOLP[ti]) * m) >> 12);
      int32_t g = HOLP[ti + 1] + (((ICEP[ti + 1] - HOLP[ti + 1]) * m) >> 12);
      int32_t b = HOLP[ti + 2] + (((ICEP[ti + 2] - HOLP[ti + 2]) * m) >> 12);
      const int32_t rim = (((qq * t) >> 11) * (2048 + (bg >> 1))) >> 12;
      r += rim;
      g += (rim * 7) >> 3;
      b += (rim * 5) >> 3;
      PAL[mq * 256 + t] = (uint32_t)(r > 255 ? 255 : r) | ((uint32_t)(g > 255 ? 255 : g) << 8) | ((uint32_t)(b > 255 ? 255 : b) << 16);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  const int32_t sci = 2000 - ((k3V * 1400) >> 12);
  const int32_t bg = 4096 - sci;
  if (bg != palBg) {
    palBg = bg;
    layPalette(bg);
  }
  // how bright each cell looks
  for (int c = 0; c < NC; c++) {
    const uint8_t m = MASK[c];
    const int32_t l = LT[c] >> 3;
    int32_t v;
    int32_t mm = 4096;
    if (m == 1) {
      // a hollow with its flame's hot air in it glows with the flame; one gone cold is a dark slot in the ice
      const int32_t ic = IC[c];
      int32_t h = HT[c];
      if (HT[c - 1] > h) h = HT[c - 1];
      if (HT[c + 1] > h) h = HT[c + 1];
      if (HT[c - GW] > h) h = HT[c - GW];
      if (HT[c - 2 * GW] > h) h = HT[c - 2 * GW];
      const int32_t w = h >= 512 ? 4096 : h * 8;
      const int32_t cl = CL[c] + ((CORE[c] * (4096 - k3V)) >> 13);
      const int32_t vi = (l * (sci + ((cl * 4000) >> 12))) >> 13;
      const int32_t va = (l * (1024 + ((3072 * w) >> 12))) >> 12;
      v = va + (((vi - va) * ic) >> 12) + (FACE[c] ? 300 : 60);
      mm = ic + (((((4096 - ic) * (4096 - w)) >> 12) * 3) >> 2);
    } else if (m == 2)
      v = (l * 5) >> 2;
    else if (c < BY0 * GW) {
      const int32_t s = SM[c];
      v = ((l * 3) >> 2) + s;
      mm = 4096 - (s > 4096 ? 2048 : s >> 1);
    } else
      v = (l * 3) >> 2;
    int32_t t = ((lg(v + 40) - 1536 - ((exS * EXA) >> 16)) * 33) >> 8;
    t = t < 0 ? 0 : t > 255 ? 255 : t;
    VV[c] = t;
    MM[c] = mm;
  }
  for (int cy = 0; cy < GH; cy++) {
    for (int x = 0; x < W; x++) {
      const int32_t fx = FXT[x];
      const int c = cy * GW + IXT[x];
      RV[cy * W + x] = (int16_t)(VV[c] + (((VV[c + 1] - VV[c]) * fx) >> 8));
      RM[cy * W + x] = (int16_t)(MM[c] + (((MM[c + 1] - MM[c]) * fx) >> 8));
    }
  }
  for (int y = 0; y < H; y++) {
    int32_t gy = y * 128 - 64;
    if (gy < 0) gy = 0;
    int32_t iy = gy >> 8;
    int32_t fy = gy & 255;
    if (iy >= GH - 1) {
      iy = GH - 2;
      fy = 255;
    }
    const int16_t* rv0 = RV + iy * W;
    const int16_t* rv1 = rv0 + W;
    // how much of it is ice changes by whole cells down the column; the brightness runs smooth
    const int16_t* rm = RM + (fy < 128 ? iy : iy + 1) * W;
    for (int x = 0; x < W; x++) {
      const int32_t v0 = rv0[x];
      const int32_t t = v0 + (((rv1[x] - v0) * fy) >> 8);
      const int32_t m = rm[x];
      const uint32_t col = PAL[((m + 128) >> 8) * 256 + t];
      const int p = y * W + x;
      const int32_t bb = BUB[p];
      if (bb && m > 2048) {
        const int32_t s = (((bb * t) >> 8) * bg) >> 12;
        const int32_t r = (int32_t)(col & 255) + (s >> 1);
        const int32_t g = (int32_t)((col >> 8) & 255) + s;
        const int32_t b = (int32_t)(col >> 16) + s;
        FR[p] = (uint8_t)(r > 255 ? 255 : r);
        FG[p] = (uint8_t)(g > 255 ? 255 : g);
        FB[p] = (uint8_t)(b > 255 ? 255 : b);
      } else {
        FR[p] = (uint8_t)(col & 255);
        FG[p] = (uint8_t)((col >> 8) & 255);
        FB[p] = (uint8_t)(col >> 16);
      }
    }
  }
  // rime on the outside of the block, as deep as the night is cold, lit by what light gets out
  const int32_t fd = ((k1V + 4096) * 4) >> 13;
  if (fd > 0) {
    for (int32_t y = 12 - fd; y < 122; y++) {
      const int32_t dy = y < 12 ? 12 - y : 0;
      for (int32_t x = 0; x < W; x++) {
        if (y >= 12 && x == 4) x = 60;
        const int32_t dx = x < 4 ? 4 - x : x > 59 ? x - 59 : 0;
        const int32_t d = dx > dy ? dx : dy;
        if (d < 1 || d > fd) continue;
        const int32_t h = (int32_t)(((uint32_t)(y * W + x) ^ fs) * 0x9e3779b1u >> 24);
        if (h <= 20 + d * 50) continue;
        const int c = ((y < 12 ? 12 : y) >> 1) * GW + ((x < 4 ? 4 : x > 59 ? 59 : x) >> 1);
        int32_t b = (((h >> 1) + 30) * (20 + VV[c])) >> 8;
        if (b > 255) b = 255;
        const int p = y * W + x;
        const int32_t r = (b * 13) >> 4;
        const int32_t g = (b * 15) >> 4;
        if (FR[p] < r) FR[p] = (uint8_t)r;
        if (FG[p] < g) FG[p] = (uint8_t)g;
        if (FB[p] < b) FB[p] = (uint8_t)b;
      }
    }
  }
  // the cracks, bright where the light inside reaches them
  for (int k = 0; k < MAXK; k++) {
    if (KS[k] == 0) continue;
    int32_t len = KA[k] * 3;
    if (len > KL[k]) len = KL[k];
    int32_t px = (KX[k] << 8) + 128;
    int32_t py = (KY[k] << 8) + 128;
    for (int32_t j = 0; j < len; j++) {
      const int32_t x = px >> 8;
      const int32_t y = py >> 8;
      px += KDX[k];
      py += KDY[k];
      if (x < 0 || x >= W || y < 0 || y >= H) break;
      const int c = (y >> 1) * GW + (x >> 1);
      if (MASK[c] != 1 || IC[c] < AIRTH) break;
      const int p = y * W + x;
      const int32_t s = (((VV[c] * KS[k]) >> 12) * (KL[k] - j + 4)) / (KL[k] + 4);
      const int32_t r = FR[p] + ((s * 3) >> 2);
      const int32_t g = FG[p] + s;
      const int32_t b = FB[p] + s;
      FR[p] = (uint8_t)(r > 255 ? 255 : r);
      FG[p] = (uint8_t)(g > 255 ? 255 : g);
      FB[p] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the candles and their flames
  for (int i = 0; i < MAXC; i++) {
    if (CS[i] == 0) continue;
    const int32_t x0 = CX[i] * 2;
    const int32_t y0 = CY[i] * 2;
    const int32_t f = CF[i];
    // the wax, lit through from the flame on top of it, the side away from the light darker, dull while the wick is only catching or dying
    const int32_t lw = f > 4096 ? 4096 : f;
    for (int dy = 0; dy < 2; dy++) {
      for (int dx = 0; dx < 2; dx++) {
        const int p = (y0 + dy) * W + x0 + dx;
        const int32_t s = ((1024 + ((lw * 3) >> 2)) * (dy ? 150 : 230)) >> 12;
        FR[p] = (uint8_t)(40 + ((s * (dx ? 200 : 255)) >> 8));
        FG[p] = (uint8_t)(30 + ((s * (dx ? 160 : 210)) >> 8));
        FB[p] = (uint8_t)(20 + ((s * (dx ? 100 : 140)) >> 8));
      }
    }
    // the flame: blue at its root, white, yellow, and an orange tip that leans with the flicker
    const int32_t hf = (f * (5 + (CK[i] >> 8))) >> 12;
    if (hf == 0 && y0 >= 1) {
      // too small a flame to stand: an ember on the wick
      const int32_t e = 90 + ((lw * 120) >> 10);
      const int32_t er = e > 255 ? 255 : e;
      for (int dx = 0; dx < 2; dx++) {
        const int p = (y0 - 1) * W + x0 + dx;
        FR[p] = (uint8_t)er;
        FG[p] = (uint8_t)((er * 110) >> 8);
        FB[p] = (uint8_t)((er * 20) >> 8);
      }
    }
    for (int32_t k = 0; k < hf; k++) {
      const int32_t y = y0 - 1 - k;
      if (y < 0) break;
      const bool top = k >= 2;
      const uint8_t g = k == 0 ? 225 : k == 1 ? 240 : k == 2 ? 200 : k == 3 ? 140 : 90;
      const uint8_t b = k == 0 ? 210 : k == 1 ? 190 : k == 2 ? 90 : k == 3 ? 40 : 15;
      const uint8_t r = k == 0 ? 180 : 255;
      for (int dx = 0; dx < 2; dx++) {
        if (top && dx == (CK[i] > 0 ? 0 : 1)) continue;
        const int p = y * W + x0 + dx;
        FR[p] = r;
        FG[p] = g;
        FB[p] = b;
      }
    }
  }
  for (int32_t p = 0; p < NPIX; p++) PFCanvas::setPixel(p & 63, p >> 6, FR[p], FG[p], FB[p]);
  PFCanvas::present();
}
}  // namespace IceLantern
