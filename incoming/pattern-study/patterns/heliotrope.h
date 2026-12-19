// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Heliotrope
// Author:  patternflow-lab
// Lineage: solar tracking in young sunflowers, which turn east to west by day and back at night on a circadian clock and stop once they bloom out (Atamian et al., Science 2016); original, pattern round 609
// Twin:    incoming/pattern-study/patterns/heliotrope.js (the JavaScript is the source of truth)
//
// The device's copy of Heliotrope, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// cloud tile, the leaf texture, the field of up to 1,700 plants and the
// discs the heads are drawn from, and takes about 300 KB from the heap there
// (PSRAM on the board): the frame's three colour sums and its depth buffer,
// the plants and their state, the tiles. A tick reads the cloud shadow under
// every plant and turns it. A frame paints the sky and the leaves once per
// LED, then each standing plant as a disc turned by its azimuth and
// elevation, read back through the inverse of its projection. No libm call
// runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Heliotrope {
const char* NAME = "Heliotrope";
const char* const KNOB_LABELS[4] = {"Age", "Stand", "Cloud", "Facing"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t HOR = 38;
constexpr int32_t F = 56;
constexpr int32_t EYE = 260;
constexpr int32_t CAN = 150;
constexpr int32_t RF = 900;
constexpr int32_t NPMAX = 1700;
constexpr int32_t HCQ = 60 << 8;
constexpr int32_t DAYF = 235 << 8;
constexpr int32_t DAYT = 13500;
constexpr int32_t ELMAX = 10500;
constexpr int32_t DENS[5] = {26, 80, 165, 216, 256};
constexpr int32_t COVER[3] = {-120, 108, 232};
constexpr int32_t TRK[3] = {256, 236, 0};
constexpr int32_t NOD[3] = {1400, 0, -7600};
constexpr int32_t SIZE[3] = {150, 256, 290};

static int16_t SN[4097];
static int32_t ATX[W];
static int32_t SKR[H], SKG[H], SKB[H];
static int32_t GLW[W], FC[W];
static int32_t RGX[H], RGZ[H], RDX[H], RDZ[H], RHZ[H], RFAR[H];
static int32_t LAR[9], LAG[9], LAB[9];
static int32_t CLL[41], CLA[41], CLR[41], CLG[41], CLB[41];
static uint8_t* CT = nullptr;   // 128 * 128, the clouds
static uint8_t* LT = nullptr;   // 64 * 64, the leaves
static int16_t* PX = nullptr;   // NPMAX
static int16_t* PZ = nullptr;   // NPMAX
static int16_t* PH = nullptr;   // NPMAX
static int16_t* PR = nullptr;   // NPMAX
static uint8_t* PK = nullptr;   // NPMAX
static int16_t* PU = nullptr;   // NPMAX, where it stands on the cloud tile, Q8 cells
static int16_t* PV = nullptr;   // NPMAX
static int16_t* RAD = nullptr;  // 64 * 64
static uint8_t* ANG = nullptr;  // 64 * 64
static uint8_t* TF = nullptr;   // 64 * 64 * 3
static uint8_t* TB = nullptr;   // 64 * 64 * 3
static uint8_t* MF = nullptr;   // 64 * 64
static uint8_t* MB = nullptr;   // 64 * 64
static int32_t* A = nullptr;    // NPMAX
static int32_t* E = nullptr;    // NPMAX
static int32_t* RT = nullptr;   // NPMAX
static int32_t* SW = nullptr;   // NPMAX
static int32_t* SF = nullptr;   // NPMAX
static int32_t* SHF = nullptr;  // NPMAX
static int32_t* FR = nullptr;   // W * H
static int32_t* FG = nullptr;   // W * H
static int32_t* FB = nullptr;   // W * H
static int32_t* ZB = nullptr;   // W * H
constexpr int32_t GN = W * (H - HOR);
static uint8_t* LCR = nullptr;  // GN, the leaves' colour before the light
static uint8_t* LCG = nullptr;  // GN
static uint8_t* LCB = nullptr;  // GN
static uint8_t* LFV = nullptr;  // GN, the far heads' grain
static int32_t NP = 0;
static bool tablesBuilt = false;

static int32_t init = 0, accu = 0;
static uint32_t rs = 1;
static int32_t t = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, tk1 = -9999, lyaw = -1;
static int32_t ph = 0, dstep = 0, saz = 0, sel = 0, sunI = 0, moonI = 0;
static int32_t ox = 0, oz = 0, wdx = 0, wdz = 0, wo = 0, wt = 0, wnext = 0, dw = 0;
static int32_t fa = 16384, fe = 0, fsh = 256;

float ageK = 0.0f, standK = 2.0f, cloudK = 0.0f, facingK = 0.06f;  // where the Lab opens them

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }
static inline int32_t wrap(int32_t d) { return ((d + 32768) & 65535) - 32768; }
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (((T[1] - T[0]) * (v + 256)) >> 8) : T[1] + (((T[2] - T[1]) * v) >> 8);
}
static inline int32_t at3v(int32_t a, int32_t b, int32_t c, int32_t v) {
  return v < 0 ? a + (((b - a) * (v + 256)) >> 8) : b + (((c - b) * v) >> 8);
}
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t k) { return a + (((b - a) * k) >> 8); }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }

// the angle of (x, y) in Q16 turns, counterclockwise from x, from a rational arctangent
static int32_t iatan2(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t a;
  if (ax >= ay) {
    const int32_t q = ay * 32768 / ax;
    a = ((q * 8192) >> 15) + ((((q * (32768 - q)) >> 15) * 2848) >> 15);
  } else {
    const int32_t q = ax * 32768 / ay;
    a = 16384 - (((q * 8192) >> 15) + ((((q * (32768 - q)) >> 15) * 2848) >> 15));
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  return a & 65535;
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

// smooth noise on the 128 x 128 cloud tile, 0..255, with the colour sums as scratch
static void cloudTile() {
  static const int32_t OCT[4][2] = {{32, 3}, {16, 4}, {8, 3}, {4, 1}};
  const int32_t n = 128;
  for (int32_t i = 0; i < W * H; i++) {
    FR[i] = 0;
    FG[i] = 0;
  }
  int32_t* lat = FB;
  for (int32_t o = 0; o < 4; o++) {
    const int32_t sp = OCT[o][0], wgt = OCT[o][1];
    const int32_t m = n / sp;
    for (int32_t i = 0; i < m * m; i++) lat[i] = (int32_t)(trnd() >> 24);
    for (int32_t y = 0; y < n; y++) {
      const int32_t ly = y / sp, fy = ((y % sp) * 256) / sp;
      const int32_t wy = (fy * fy * (768 - 2 * fy)) >> 16;
      for (int32_t x = 0; x < n; x++) {
        const int32_t lx = x / sp, fx = ((x % sp) * 256) / sp;
        const int32_t wx = (fx * fx * (768 - 2 * fx)) >> 16;
        const int32_t a = lat[ly * m + lx], b = lat[ly * m + ((lx + 1) % m)];
        const int32_t c = lat[((ly + 1) % m) * m + lx], d = lat[((ly + 1) % m) * m + ((lx + 1) % m)];
        const int32_t top = a + (((b - a) * wx) >> 8), bot = c + (((d - c) * wx) >> 8);
        const int32_t i = y * n + x;
        int32_t* acc = i < W * H ? &FR[i] : &FG[i - W * H];
        *acc += (top + (((bot - top) * wy) >> 8)) * wgt;
      }
    }
  }
  int32_t lo = 1 << 30, hi = 0;
  for (int32_t i = 0; i < n * n; i++) {
    const int32_t v = i < W * H ? FR[i] : FG[i - W * H];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (int32_t i = 0; i < n * n; i++) {
    const int32_t v = i < W * H ? FR[i] : FG[i - W * H];
    CT[i] = (uint8_t)(((v - lo) * 255) / (hi - lo));
  }
}

// the leaves, 64 x 64 texels of 8 cm that wrap: a leaf in each 4 x 4 cell, lit in the middle and dark at the edges
static void leafTile() {
  int32_t* CX = FB;
  int32_t* CY = FB + 256;
  int32_t* CB = FB + 512;
  for (int32_t i = 0; i < 256; i++) {
    CX[i] = ((i & 15) << 6) + 8 + (int32_t)((trnd() >> 24) % 48);
    CY[i] = ((i >> 4) << 6) + 8 + (int32_t)((trnd() >> 24) % 48);
    CB[i] = 150 + (int32_t)((trnd() >> 24) % 106);
  }
  for (int32_t y = 0; y < 64; y++)
    for (int32_t x = 0; x < 64; x++) {
      const int32_t px = (x << 4) + 8, py = (y << 4) + 8;
      int32_t d1 = 1 << 30, d2 = 1 << 30, b1 = 0;
      for (int32_t dy = -1; dy <= 1; dy++)
        for (int32_t dx = -1; dx <= 1; dx++) {
          const int32_t c = ((((y >> 2) + dy) & 15) << 4) | (((x >> 2) + dx) & 15);
          int32_t ex = CX[c] - px, ey = CY[c] - py;
          if (ex > 512) ex -= 1024;
          if (ex < -512) ex += 1024;
          if (ey > 512) ey -= 1024;
          if (ey < -512) ey += 1024;
          const int32_t d = ex * ex + ey * ey;
          if (d < d1) {
            d2 = d1;
            d1 = d;
            b1 = CB[c];
          } else if (d < d2)
            d2 = d;
        }
      const int32_t gap = isqrt((uint32_t)d2) - isqrt((uint32_t)d1);
      const int32_t e = gap > 24 ? 256 : gap * 10 + 16;
      LT[y * 64 + x] = (uint8_t)((b1 * e) >> 8);
    }
}

static void tables() {
  if (tablesBuilt) return;
  if (!CT) CT = (uint8_t*)PFMem::alloc(128 * 128);
  if (!LT) LT = (uint8_t*)PFMem::alloc(64 * 64);
  if (!PX) PX = (int16_t*)PFMem::alloc(NPMAX * sizeof(int16_t));
  if (!PZ) PZ = (int16_t*)PFMem::alloc(NPMAX * sizeof(int16_t));
  if (!PH) PH = (int16_t*)PFMem::alloc(NPMAX * sizeof(int16_t));
  if (!PR) PR = (int16_t*)PFMem::alloc(NPMAX * sizeof(int16_t));
  if (!PK) PK = (uint8_t*)PFMem::alloc(NPMAX);
  if (!PU) PU = (int16_t*)PFMem::alloc(NPMAX * sizeof(int16_t));
  if (!PV) PV = (int16_t*)PFMem::alloc(NPMAX * sizeof(int16_t));
  if (!RAD) RAD = (int16_t*)PFMem::alloc(64 * 64 * sizeof(int16_t));
  if (!ANG) ANG = (uint8_t*)PFMem::alloc(64 * 64);
  if (!TF) TF = (uint8_t*)PFMem::alloc(64 * 64 * 3);
  if (!TB) TB = (uint8_t*)PFMem::alloc(64 * 64 * 3);
  if (!MF) MF = (uint8_t*)PFMem::alloc(64 * 64);
  if (!MB) MB = (uint8_t*)PFMem::alloc(64 * 64);
  if (!A) A = (int32_t*)PFMem::alloc(NPMAX * sizeof(int32_t));
  if (!E) E = (int32_t*)PFMem::alloc(NPMAX * sizeof(int32_t));
  if (!RT) RT = (int32_t*)PFMem::alloc(NPMAX * sizeof(int32_t));
  if (!SW) SW = (int32_t*)PFMem::alloc(NPMAX * sizeof(int32_t));
  if (!SF) SF = (int32_t*)PFMem::alloc(NPMAX * sizeof(int32_t));
  if (!SHF) SHF = (int32_t*)PFMem::alloc(NPMAX * sizeof(int32_t));
  if (!FR) FR = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!FG) FG = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!FB) FB = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!ZB) ZB = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!LCR) LCR = (uint8_t*)PFMem::alloc(GN);
  if (!LCG) LCG = (uint8_t*)PFMem::alloc(GN);
  if (!LCB) LCB = (uint8_t*)PFMem::alloc(GN);
  if (!LFV) LFV = (uint8_t*)PFMem::alloc(GN);
  if (!CT || !LT || !PX || !PZ || !PH || !PR || !PK || !PU || !PV || !RAD || !ANG || !TF || !TB || !MF || !MB || !A || !E || !RT || !SW || !SF ||
      !SHF || !FR || !FG || !FB || !ZB || !LCR || !LCG || !LCB || !LFV)
    return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  trs = 0x9e3779b9u;
  cloudTile();
  leafTile();
  // the field: a plant every 50 cm or so, all round you but for the step you stand on
  NP = 0;
  for (int32_t gz = -13; gz < 25 && NP < NPMAX; gz++)
    for (int32_t gx = -25; gx < 25 && NP < NPMAX; gx++) {
      const int32_t x = gx * 50 + 25 + (int32_t)((trnd() >> 24) % 31) - 15;
      const int32_t z = gz * 50 + 25 + (int32_t)((trnd() >> 24) % 31) - 15;
      const int32_t d2 = x * x + z * z;
      const int32_t r1 = (int32_t)(trnd() >> 24);
      const int32_t r2 = (int32_t)(trnd() >> 24);
      const int32_t r3 = (int32_t)(trnd() >> 24);
      if (d2 > RF * RF || d2 < 34 * 34) continue;
      if (z < 0 && (x < 0 ? -x : x) * 4 < -z * 7) continue;  // the wedge behind you that Facing never turns to
      PX[NP] = (int16_t)x;
      PZ[NP] = (int16_t)z;
      PH[NP] = (int16_t)(176 + ((r1 * 50) >> 8));
      PR[NP] = (int16_t)(210 + ((r2 * 90) >> 8));
      PK[NP] = (uint8_t)r3;
      PU[NP] = (int16_t)(x * 128 / 125);
      PV[NP] = (int16_t)(z * 128 / 125);
      NP++;
    }
  for (int32_t x = 0; x < W; x++) ATX[x] = wrap(iatan2(2 * x - 63, 2 * F));
  for (int32_t j = 0; j < 64; j++)
    for (int32_t i = 0; i < 64; i++) {
      const int32_t a = i * 32 + 16 - 1024, b = j * 32 + 16 - 1024;
      RAD[j * 64 + i] = (int16_t)(isqrt((uint32_t)(a * a + b * b)) >> 2);
      ANG[j * 64 + i] = (uint8_t)(iatan2(b, a) >> 8);
    }
}

// a triangle wave, 0 at the middle of a petal and 256 between petals
static inline int32_t tri(int32_t a, int32_t n) {
  const int32_t p = (a * n) & 255;
  return p < 128 ? p * 2 : (255 - p) * 2;
}

// the faces and backs of the heads at this age, coloured, and their masks
static void buildHeads(int32_t k) {
  const int32_t rc = at3v(214, 118, 168, k);
  const int32_t ro = at3v(206, 256, 222, k);
  const int32_t dep = at3v(34, 60, 90, k);
  const int32_t rb = at3v(200, 178, 186, k);
  const int32_t PET[3] = {at3v(128, 255, 178, k), at3v(166, 178, 92, k), at3v(40, 18, 22, k)};
  const int32_t DI[3] = {at3v(62, 50, 36, k), at3v(86, 24, 18, k), at3v(30, 8, 8, k)};
  const int32_t DO[3] = {at3v(92, 108, 70, k), at3v(110, 62, 40, k), at3v(34, 14, 12, k)};
  const int32_t BR[3] = {at3v(50, 58, 84, k), at3v(102, 106, 84, k), at3v(26, 28, 26, k)};
  for (int32_t q = 0; q < 4096; q++) {
    const int32_t r = RAD[q], a = ANG[q];
    const int32_t g = tri(a, 21);
    const int32_t edge = ro - ((dep * g) >> 8);
    MF[q] = 0;
    MB[q] = 0;
    if (r < rc) {
      const int32_t f = r * 256 / rc;
      const int32_t kk = f > 200 ? 256 : f * 256 / 200;
      const int32_t ring = f > 150 && f < 200 ? 30 : 0;
      for (int32_t c = 0; c < 3; c++) TF[q * 3 + c] = (uint8_t)clampi(DI[c] + (((DO[c] - DI[c]) * kk) >> 8) + ring, 0, 255);
      MF[q] = 1;
    } else if (r < edge) {
      const int32_t sh = 256 - ((g * 70) >> 8) - (r - rc) * 40 / (ro - rc + 1);
      for (int32_t c = 0; c < 3; c++) TF[q * 3 + c] = (uint8_t)((PET[c] * sh) >> 8);
      MF[q] = 1;
    }
    const int32_t g2 = tri(a + 5, 13);
    const int32_t be = rb - ((26 * g2) >> 8);
    if (r < be) {
      const int32_t sh = 230 - ((r * 50) >> 8) - ((g2 * 30) >> 8);
      for (int32_t c = 0; c < 3; c++) TB[q * 3 + c] = (uint8_t)((BR[c] * sh) >> 8);
      MB[q] = 1;
    } else if (r < edge) {
      const int32_t sh = 190 - ((g * 60) >> 8);
      for (int32_t c = 0; c < 3; c++) TB[q * 3 + c] = (uint8_t)((PET[c] * sh) >> 8);
      MB[q] = 1;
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

// a day starts at sunrise: its length, its wind and its weather
static void newDay() {
  const int32_t len = DAYT - 900 + rndi(1800);
  dw = rndi(220) - 110;
  wnext = 0;
  dstep = (1 << 24) / len;
  const int32_t a = 4000 + rndi(9000);
  wdx = (cosQ(a) * 1300) >> 14;
  wdz = (sinQ(a) * 1300) >> 14;
}

// the cloud tile at a Q8 cell position, 0..255, bilinear
static inline int32_t cloudAt(int32_t u, int32_t v) {
  const int32_t x0 = (u >> 8) & 127, y0 = (v >> 8) & 127, fx = u & 255, fy = v & 255;
  const int32_t x1 = (x0 + 1) & 127, y1 = (y0 + 1) & 127;
  const int32_t a = CT[y0 * 128 + x0], b = CT[y0 * 128 + x1], c = CT[y1 * 128 + x0], d = CT[y1 * 128 + x1];
  const int32_t top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static inline int32_t coverOf() { return clampi(at3(COVER, k3) + wo, 0, 256); }

static void sunNow() {
  const int32_t dp = ph >> 8;
  if (dp < DAYF) {
    const int32_t u = dp * 256 / (DAYF >> 8);
    saz = 16384 + (u >> 1);
    sel = (sinQ(u >> 1) * ELMAX) >> 14;
  } else {
    const int32_t v = (dp - DAYF) * 256 / ((65536 - DAYF) >> 8);
    saz = (49152 + (v >> 1)) & 65535;
    sel = -((sinQ(v >> 1) * 6000) >> 14);
  }
  sunI = clampi((sel + 360) * 256 / 1960, 0, 256);
  moonI = clampi(-sel * 256 / 1200, 0, 256);
}

// the shadow-cast offset on the cloud tile for the sun now, or the moon once the sun is down, Q8 cells
static void shadowShift(int32_t* su, int32_t* sv) {
  const bool moon = sunI == 0;
  const int32_t el = moon ? -sel : sel, az = moon ? saz + 32768 : saz;
  const int32_t se = sinQ(el), ce = cosQ(el);
  const int32_t sd = se < 1640 ? 1640 : se;
  const int32_t hx = (ce * sinQ(az)) >> 14, hz = (ce * cosQ(az)) >> 14;
  *su = HCQ * hx / sd;
  *sv = HCQ * hz / sd;
}

// light at a ground spot, Q8: 256 in the sun, lower under a cloud's shadow
static inline int32_t sunlitAt(int32_t thr, int32_t u, int32_t v) {
  const int32_t d = cloudAt(u, v) - thr;
  return d <= 0 ? 256 : d >= 40 ? 56 : 256 - d * 5;
}

static void tick() {
  t++;
  ph += dstep;
  if (ph >= 1 << 24) {
    ph -= 1 << 24;
    newDay();
  }
  sunNow();
  if (--wnext <= 0) {
    wnext = 600 + rndi(2400);
    wt = dw + rndi(100) - 50;
  }
  if ((t & 7) == 0) wo += wt > wo ? 1 : wt < wo ? -1 : 0;
  ox = (ox + wdx) & ((128 << 16) - 1);
  oz = (oz + wdz) & ((128 << 16) - 1);
  const int32_t thr = 255 - coverOf();
  int32_t su, sv;
  shadowShift(&su, &sv);
  const int32_t cu = (ox >> 8) + su, cv = (oz >> 8) + sv;
  const bool day = (ph >> 8) < DAYF && sunI > 0;
  const int32_t trk = at3(TRK, k1);
  const int32_t nod = at3(NOD, k1);
  const int32_t daz = 16384 + ((wrap(saz - 16384) * trk) >> 8);
  const int32_t del = nod + ((((sel * 3) >> 3) * trk) >> 8);
  const int32_t nel = nod + ((1200 * trk) >> 8);
  const bool night = (ph >> 8) >= DAYF;
  {
    const int32_t lit = sunlitAt(thr, cu, cv);
    fsh += (lit - fsh) >> 3;
    if (!day || fsh > 140 || trk == 0) {
      const int32_t ta = day ? daz : 16384, te = day ? del : nel;
      int32_t st = wrap(ta - fa) * 10 / 4096;
      if (night) st = clampi(wrap(ta - fa), -36, 36);
      fa = (fa + st) & 65535;
      fe += (te - fe) * 10 / 4096;
    }
  }
  for (int32_t i = 0; i < NP; i++) {
    const int32_t u = cu + PU[i], v = cv + PV[i];
    // each plant reads the shade over it every fourth tick
    if (((i + t) & 3) == 0) SHF[i] += (sunlitAt(thr, u, v) - SHF[i]) >> 1;
    // and turns every second tick, twice as far
    if ((i + t) & 1) continue;
    int32_t ta, te;
    const int32_t rt = RT[i] * 2;
    if (day) {
      if (SHF[i] < 140 && trk > 0) continue;  // it holds where it last saw the sun
      ta = daz;
      te = del;
    } else {
      ta = 16384;
      te = nel;
    }
    const int32_t d = wrap(ta - A[i]);
    int32_t st = d * rt / 4096;
    st = st > 120 ? 120 : st < -120 ? -120 : st;
    const int32_t vn = 2 * rt + 28;
    if (night) st = d > vn ? vn : d < -vn ? -vn : d;
    A[i] = (A[i] + st) & 65535;
    E[i] += (te - E[i]) * rt / 4096;
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ageK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &standK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cloudK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &facingK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(ageK, -256, 256);
  k2 = knob256(standK, 0, 1024);
  k3 = knob256(cloudK, -256, 256);
  k4 = knob256(facingK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    newDay();
    dw = 0;
    ph = 17540 << 8;  // so that it opens a little before noon
    ox = rndi(128) << 16;
    oz = rndi(128) << 16;
    wnext = 0;
    sunNow();
    for (int32_t i = 0; i < NP; i++) {
      RT[i] = 7 + rndi(9);
      SW[i] = rndi(65536);
      SF[i] = 90 + rndi(80);
      A[i] = (saz - 1500 + rndi(3000)) & 65535;
      E[i] = rndi(1600) - 800;
      SHF[i] = 256;
    }
    fa = saz;
    // the field has been turning a while when the panel opens, and opens in the sun
    for (int32_t k = 0; k < 900; k++) tick();
    for (int32_t k = 0; k < 64; k++) {
      int32_t su, sv;
      shadowShift(&su, &sv);
      if (sunlitAt(255 - coverOf(), (ox >> 8) + su, (oz >> 8) + sv) == 256) break;
      ox = (ox + (3 << 16)) & ((128 << 16) - 1);
    }
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// the leaves under each LED below the horizon, as their colour before the light, kept until Facing turns
static void leafCache(int32_t fx, int32_t fz, int32_t rx, int32_t rz) {
  for (int32_t y = HOR; y < H; y++) {
    const int32_t rr = 2 * (y - HOR) + 1;
    const int32_t dcm = 2 * F * (EYE - CAN) / rr;
    const int32_t lat = dcm * 256 / F;
    const int32_t xl = (-63 * lat) >> 9;
    const int32_t wx = (xl * rx + dcm * fx) >> 14, wz = (xl * rz + dcm * fz) >> 14;
    const int32_t dlx = (lat * rx) >> 14, dlz = (lat * rz) >> 14;
    int32_t gx = wx << 8, gz = wz << 8;
    RGX[y] = gx;
    RGZ[y] = gz;
    RDX[y] = dlx;
    RDZ[y] = dlz;
    RHZ[y] = clampi(dcm * 200 / 9000, 0, 200);
    RFAR[y] = clampi((dcm - 780) * 256 / 400, 0, 256);
    const int32_t tex = clampi(256 - dcm * 256 / 2600, 0, 256);
    for (int32_t x = 0; x < W; x++) {
      const int32_t c = (y - HOR) * W + x;
      const int32_t tx = gx >> 3, tz = gz >> 3;
      const int32_t lx = (tx >> 8) & 63, lz = (tz >> 8) & 63, fx8 = tx & 255, fz8 = tz & 255;
      const int32_t lx1 = (lx + 1) & 63, lz1 = (lz + 1) & 63;
      const int32_t la = LT[lz * 64 + lx], lb = LT[lz * 64 + lx1], lc = LT[lz1 * 64 + lx], ld = LT[lz1 * 64 + lx1];
      const int32_t ltop = la + (((lb - la) * fx8) >> 8), lbot = lc + (((ld - lc) * fx8) >> 8);
      const int32_t lt = ltop + (((lbot - ltop) * fz8) >> 8);
      const int32_t lv = 140 + (((lt - 140) * tex) >> 8);
      LCR[c] = (uint8_t)((26 * lv) >> 7);
      LCG[c] = (uint8_t)((66 * lv) >> 7);
      LCB[c] = (uint8_t)((18 * lv) >> 7);
      LFV[c] = (uint8_t)(120 + ((LT[(lz ^ 21) * 64 + lx] * 136) >> 8));
      gx += dlx;
      gz += dlz;
    }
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
  if (tk1 != k1) {
    buildHeads(k1);
    tk1 = k1;
  }
  const int32_t yaw = (-k4 * 64) & 65535;
  const int32_t fx = sinQ(yaw), fz = cosQ(yaw), rx = fz, rz = -fx;
  const int32_t sI = sunI;
  const bool moon = sI == 0;
  const int32_t lI = moon ? moonI : sI;
  // the sun's colour: warm when low, white when high
  const int32_t warm = clampi(256 - sel * 256 / 3600, 0, 256);
  const int32_t SCR = moon ? 230 : 255, SCG = moon ? 230 : mix(246, 150, warm), SCB = moon ? 230 : mix(228, 70, warm);
  const int32_t lel = moon ? -sel : sel, laz = moon ? saz + 32768 : saz;
  const int32_t ce = cosQ(lel), se = sinQ(lel);
  const int32_t sx = (ce * sinQ(laz)) >> 14, sy = se, sz = (ce * cosQ(laz)) >> 14;
  const int32_t dayA = sI;
  const int32_t AMR = mix(44, 92, dayA), AMG = mix(62, 100, dayA), AMB = mix(120, 120, dayA);
  const int32_t thr = 255 - coverOf();
  const int32_t cov = coverOf();
  // the sky by row
  const int32_t dim = 256 - ((cov * 90) >> 8);
  for (int32_t y = 0; y < HOR; y++) {
    const int32_t tq = y * 256 / HOR;
    const int32_t t2 = (tq * tq) >> 8;
    const int32_t zr = mix(6, 34, dayA), zg = mix(14, 84, dayA), zb = mix(48, 196, dayA);
    const int32_t wd = (warm * dayA) >> 8;
    const int32_t hr = mix(mix(34, 150, dayA), 236, wd), hg = mix(mix(52, 186, dayA), 150, wd), hb = mix(mix(104, 226, dayA), 96, wd);
    SKR[y] = (mix(zr, hr, t2) * dim) >> 8;
    SKG[y] = (mix(zg, hg, t2) * dim) >> 8;
    SKB[y] = (mix(zb, hb, t2) * dim) >> 8;
  }
  // each column's bearing; the glow toward the sun and how much the far heads face you
  const int32_t fcos = cosQ(wrap(fe)) >> 6;
  for (int32_t x = 0; x < W; x++) {
    const int32_t bear = (yaw + ATX[x]) & 65535;
    const int32_t c = cosQ(wrap(bear - saz)) >> 6;
    const int32_t g = c > 0 ? (c * c) >> 8 : 0;
    GLW[x] = (((g * g) >> 8) * warm) >> 8;
    const int32_t f = -(cosQ(wrap(fa - bear)) >> 6);
    FC[x] = f > 0 ? (f * fcos) >> 8 : 0;
  }
  const int32_t glowOn = sel > -2400 ? 256 : clampi(256 - (-2400 - sel) * 256 / 1800, 0, 256);
  // the sky and its clouds, whose colour and cover go by how far the tile stands above the threshold
  const int32_t ou = ox >> 8, ov = oz >> 8;
  const int32_t cn = 40 + ((moonI * 130) >> 8);
  const int32_t wd = (warm * dayA) >> 8;
  const int32_t cR = mix(cn, 250, dayA), cG = mix(cn, mix(250, 176, wd), dayA), cB = mix(cn, mix(255, 150, wd), dayA);
  for (int32_t d = 1; d <= 40; d++) {
    const int32_t lit = 256 - d * 2;
    CLL[d] = lit;
    CLA[d] = d * 10 > 256 ? 256 : d * 10;
    CLR[d] = (cR * lit) >> 8;
    CLG[d] = (cG * lit) >> 8;
    CLB[d] = (cB * lit) >> 8;
  }
  for (int32_t y = 0; y < HOR; y++) {
    const int32_t r = HOR - y;
    const int32_t dq = F * HCQ / (r * 2 - 1) * 2;
    const int32_t step = HCQ * 2 / (r * 2 - 1);
    const int32_t x0 = (-63 * step) >> 1;
    int32_t u = (((x0 >> 5) * rx + (dq >> 5) * fx) >> 9) + ou;
    int32_t v = (((x0 >> 5) * rz + (dq >> 5) * fz) >> 9) + ov;
    const int32_t du = (step * rx) >> 14, dv = (step * rz) >> 14;
    const int32_t haze = r >= 12 ? 256 : r * 21;
    const int32_t nearH = 256 - (HOR - r) * 256 / HOR;
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      int32_t R = SKR[y], G = SKG[y], B = SKB[y];
      const int32_t gw = GLW[x] ? (((GLW[x] * nearH) >> 8) * glowOn) >> 8 : 0;
      if (gw) {
        R += (gw * 140) >> 8;
        G += (gw * 70) >> 8;
        B += (gw * 20) >> 8;
      }
      int32_t d = CT[((v >> 8) & 127) * 128 + ((u >> 8) & 127)] - thr;  // each LED spans more than a cell up here
      if (d > 0) {
        if (d > 40) d = 40;
        const int32_t al = (CLA[d] * haze) >> 8;
        const int32_t cr = gw ? CLR[d] + ((((gw * 60) >> 8) * CLL[d]) >> 8) : CLR[d];
        R = mix(R, cr, al);
        G = mix(G, CLG[d], al);
        B = mix(B, CLB[d], al);
      }
      FR[o] = R;
      FG[o] = G;
      FB[o] = B;
      if (y >= HOR - 8) ZB[o] = 1 << 20;  // no head reaches higher
      u += du;
      v += dv;
    }
  }
  // the leaves, and past the near plants the far field of heads
  if (lyaw != yaw) {
    leafCache(fx, fz, rx, rz);
    lyaw = yaw;
  }
  int32_t su, sv;
  shadowShift(&su, &sv);
  const int32_t leafSun = (lI * (se > 0 ? 120 + ((se * 136) >> 14) : 120)) >> 8;
  const int32_t pl = (fsh * lI) >> 8;
  const int32_t fhr = (255 * (AMR + ((SCR * pl) >> 8))) >> 8, fhg = (180 * (AMG + ((SCG * pl) >> 8))) >> 8, fhb = (22 * (AMB + ((SCB * pl) >> 8))) >> 8;
  const int32_t skr = SKR[HOR - 1], skg = SKG[HOR - 1], skb = SKB[HOR - 1];
  for (int32_t y = HOR; y < H; y++) {
    const int32_t hz = RHZ[y], far = RFAR[y];
    // where the row's LEDs fall on the cloud tile, Q16 cells
    int32_t qu = ((ou + su) << 8) + RGX[y] * 128 / 125, qv = ((ov + sv) << 8) + RGZ[y] * 128 / 125;
    const int32_t dqu = RDX[y] * 128 / 125, dqv = RDZ[y] * 128 / 125;
    // the light at every eighth LED, the haze taken out of it where no far heads come between
    const int32_t nh = far > 0 ? 256 : 256 - hz;
    for (int32_t k = 0; k <= 8; k++) {
      const int32_t sl = (leafSun * sunlitAt(thr, qu >> 8, qv >> 8)) >> 8;
      LAR[k] = ((AMR + ((SCR * sl) >> 8)) * nh) >> 8;
      LAG[k] = ((AMG + ((SCG * sl) >> 8)) * nh) >> 8;
      LAB[k] = ((AMB + ((SCB * sl) >> 8)) * nh) >> 8;
      qu += dqu * 8;
      qv += dqv * 8;
    }
    const int32_t har = far > 0 ? 0 : (skr * hz) >> 8, hag = far > 0 ? 0 : (skg * hz) >> 8, hab = far > 0 ? 0 : (skb * hz) >> 8;
    int32_t o = y * W, c = (y - HOR) * W;
    for (int32_t k = 0; k < 8; k++) {
      // and a straight line between
      int32_t lr = LAR[k] << 3, lg = LAG[k] << 3, lb = LAB[k] << 3;
      const int32_t dr = LAR[k + 1] - LAR[k], dg = LAG[k + 1] - LAG[k], db = LAB[k + 1] - LAB[k];
      for (int32_t j = 0; j < 8; j++, o++, c++) {
        int32_t R = ((LCR[c] * (lr >> 3)) >> 8) + har, G = ((LCG[c] * (lg >> 3)) >> 8) + hag, B = ((LCB[c] * (lb >> 3)) >> 8) + hab;
        if (far > 0) {
          // heads too small to draw one by one: gold where they face you
          const int32_t kk = (((FC[(k << 3) + j] * far) >> 8) * LFV[c]) >> 8;
          R = mix(mix(R, fhr, kk), skr, hz);
          G = mix(mix(G, fhg, kk), skg, hz);
          B = mix(mix(B, fhb, kk), skb, hz);
        }
        FR[o] = R;
        FG[o] = G;
        FB[o] = B;
        ZB[o] = 1 << 20;
        lr += dr;
        lg += dg;
        lb += db;
      }
    }
  }
  // the plants, each head a disc turned by its azimuth and elevation
  const int32_t kq = k2 >> 8, kf = k2 & 255;
  const int32_t dn = kq >= 4 ? 256 : DENS[kq] + (((DENS[kq + 1] - DENS[kq]) * kf) >> 8);
  const int32_t size = at3(SIZE, k1);
  for (int32_t i = 0; i < NP; i++) {
    if (PK[i] >= dn) continue;
    const int32_t cx = (PX[i] * rx + PZ[i] * rz) >> 14, cz = (PX[i] * fx + PZ[i] * fz) >> 14;
    if (cz < 60) continue;
    const int32_t rr = (15 * PR[i] * size) >> 16;
    const int32_t ax = cx < 0 ? -cx : cx;
    if ((ax - rr - 20) * F > 34 * cz) continue;
    const int32_t dh = EYE - PH[i];
    const int32_t icz = (1 << 20) / cz;
    const int32_t qx = (cx * icz) >> 6, qh = (dh * icz) >> 6;  // across and down over depth, Q14
    const int32_t sxq = 32 * 256 + ((F * qx) >> 6), syq = HOR * 256 + ((F * qh) >> 6);
    // its normal, with a little nodding of its own
    const int32_t ph2 = (int32_t)((uint32_t)SW[i] + (uint32_t)t * (uint32_t)SF[i]);
    const int32_t sw = (sinQ(ph2) * 260) >> 14;
    const int32_t Ai = A[i], Ei = E[i] + sw;
    const int32_t cE = cosQ(Ei), sE = sinQ(Ei), sA = sinQ(Ai), cA = cosQ(Ai);
    const int32_t nx = (cE * sA) >> 14, ny = sE, nz = (cE * cA) >> 14;
    const int32_t ux = cA, uz = -sA;
    const int32_t vx = (ny * uz) >> 14, vy = (nz * ux - nx * uz) >> 14, vz = -((ny * ux) >> 14);
    const int32_t ucx = (ux * rx + uz * rz) >> 14, ucz = (ux * fx + uz * fz) >> 14;
    const int32_t vcx = (vx * rx + vz * rz) >> 14, vcz = (vx * fx + vz * fz) >> 14;
    const int32_t ncx = (nx * rx + nz * rz) >> 14, ncz = (nx * fx + nz * fz) >> 14;
    const int32_t K = (F * rr * icz) >> 12;
    const int32_t Ux = (K * (ucx - ((qx * ucz) >> 14))) >> 14, Uy = -((K * ((qh * ucz) >> 14)) >> 14);
    const int32_t Vx = (K * (vcx - ((qx * vcz) >> 14))) >> 14, Vy = -((K * (vy + ((qh * vcz) >> 14))) >> 14);
    int32_t det = Ux * Vy - Uy * Vx;
    const int32_t su1 = iabs(Ux) + iabs(Uy), sv1 = iabs(Vx) + iabs(Vy);
    const int32_t big = su1 > sv1 ? su1 : sv1;
    const int32_t dmin = big * 150;
    if (det >= 0 && det < dmin) det = dmin;
    if (det < 0 && det > -dmin) det = -dmin;
    if (det == 0) continue;
    // which side faces you, and the light on it
    const int32_t toward = -(ncx * cx - ny * dh + ncz * cz);
    const bool front = toward > 0;
    const int32_t ns = ((nx * sx + ny * sy + nz * sz) >> 14) * (front ? 1 : -1);
    const int32_t lit = (SHF[i] * lI) >> 8;
    const int32_t dif = ns > 0 ? (ns * lit) >> 14 : 0;
    const int32_t back = ns < 0 ? ((-ns * lit) >> 14) >> 2 : 0;
    const int32_t LR = AMR + ((SCR * (dif + back)) >> 8), LG = AMG + ((SCG * (dif + back)) >> 8), LB = AMB + ((SCB * (dif + back)) >> 8);
    const int32_t hz = clampi(cz * 160 / 2600, 0, 160);
    // the haze, taken out of the light and added after
    const int32_t HR = (LR * (256 - hz)) >> 8, HG = (LG * (256 - hz)) >> 8, HB = (LB * (256 - hz)) >> 8;
    const int32_t har = (SKR[HOR - 1] * hz) >> 8, hag = (SKG[HOR - 1] * hz) >> 8, hab = (SKB[HOR - 1] * hz) >> 8;
    const uint8_t* T = front ? TF : TB;
    const uint8_t* M = front ? MF : MB;
    // a step of one LED across and down, in disc units (Q9)
    const int32_t iax = Vy * 131072 / det, iay = -(Vx * 131072 / det);
    const int32_t ibx = -(Uy * 131072 / det), iby = Ux * 131072 / det;
    const int32_t ex = ((iabs(Ux) + iabs(Vx)) >> 8) + 1, ey = ((iabs(Uy) + iabs(Vy)) >> 8) + 1;
    const int32_t x0 = clampi((sxq >> 8) - ex, 0, W - 1), x1 = clampi((sxq >> 8) + ex, 0, W - 1);
    const int32_t y0 = clampi((syq >> 8) - ey, HOR - 8, H - 1), y1 = clampi((syq >> 8) + ey, 0, H - 1);
    const int32_t zq = cz;
    // the stem, close by
    if (cz < 420) {
      const int32_t sw2 = (F * 4 * icz) >> 20;
      const int32_t w2 = sw2 < 1 ? 1 : sw2;
      const int32_t xs0 = (sxq >> 8) - (w2 >> 1);
      const int32_t yst = (syq >> 8) + (ey >> 1);
      int32_t yen = HOR + ((F * (EYE - CAN) * icz) >> 20);
      yen = yen > H ? H : yen;
      const int32_t sr = (40 * LR) >> 8, sg = (84 * LG) >> 8, sb = (26 * LB) >> 8;
      for (int32_t y = yst < 0 ? 0 : yst; y < yen; y++)
        for (int32_t x = xs0; x < xs0 + w2; x++) {
          if (x < 0 || x >= W) continue;
          const int32_t o = y * W + x;
          if (ZB[o] <= zq + 2) continue;
          FR[o] = sr;
          FG[o] = sg;
          FB[o] = sb;
          ZB[o] = zq + 2;
        }
    }
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dyq = (y << 8) + 128 - syq;
      const int32_t dxq = (x0 << 8) + 128 - sxq;
      int32_t a = ((dxq * iax) >> 8) + ((dyq * iay) >> 8);
      int32_t b = ((dxq * ibx) >> 8) + ((dyq * iby) >> 8);
      for (int32_t x = x0; x <= x1; x++, a += iax, b += ibx) {
        if (a <= -512 || a >= 512 || b <= -512 || b >= 512) continue;
        const int32_t q = ((b + 512) >> 4) * 64 + ((a + 512) >> 4);
        if (!M[q]) continue;
        const int32_t o = y * W + x;
        if (ZB[o] <= zq) continue;
        FR[o] = ((T[q * 3] * HR) >> 8) + har;
        FG[o] = ((T[q * 3 + 1] * HG) >> 8) + hag;
        FB[o] = ((T[q * 3 + 2] * HB) >> 8) + hab;
        ZB[o] = zq;
      }
    }
  }
  // by night the eye sees in blue and grey
  const int32_t nt = clampi(256 - sI * 3, 0, 256);
  for (int32_t o = 0; o < W * H; o++) {
    int32_t r = FR[o], g = FG[o], b = FB[o];
    if (nt > 0) {
      const int32_t L = (r * 77 + g * 150 + b * 29) >> 8;
      r = mix(r, (L * 170) >> 8, nt);
      g = mix(g, (L * 220) >> 8, nt);
      b = mix(b, (L * 330) >> 8, nt);
    }
    PFCanvas::setPixel(o & 63, o >> 6, (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r), (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g),
                       (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b));
  }
  PFCanvas::present();
}

}  // namespace Heliotrope
