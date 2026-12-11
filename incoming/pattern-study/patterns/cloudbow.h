// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cloudbow
// Author:  patternflow-lab
// Lineage: the glory Venus Express's camera found on the cloud tops of Venus in July 2011, which told the size of the droplets there (from memory, not checked), and the glories and white cloudbows seen from aircraft over marine stratocumulus on Earth, with its open and closed cells; the planet is made up, an ocean world under water cloud; the glory as J0^2 + J2^2 of x sin(theta), the Bessel functions summed over the circle in integers, and the bows as Airy's integral (George Biddell Airy, 1838) squared with z = (theta_r - theta) (16 a^2 / h lambda^2)^(1/3), its values taken from the power series and written into the file, each averaged over seven drop sizes; the probe's view is an orthographic fisheye, so the disc stays the same size while the probe climbs and falls; original, pattern round 420
// Twin:    incoming/pattern-study/patterns/cloudbow.js (the JavaScript is the source of truth)
//
// The device's copy of Cloudbow, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the optics once: Bessel J0 and
// J2 by a 64-step integral, the glory over seven drop sizes and three
// colours, Airy's Ai(-z) squared for the bows from the table in the file,
// and the tables for the sine, the arcsine, the arctangent, the reciprocals,
// the square root, Minnaert's law, the cloud's albedo and the Sun's glint.
// Then the planet: 2048 cell seeds on a golden spiral, each splatted over
// the 512 by 256 texels within 11 degrees of it to find every texel's
// nearest and second-nearest seed, so a texel keeps its cell and its place
// between the seed and the wall in one 16-bit word. Each LED on the disc
// keeps its place on the fisheye and its slope. Each frame works out the
// openness of the 2048 cells, a handful of sines each. A LED on the day side
// finds its normal, the angle to the antisolar point and its latitude and
// longitude from the tables, reads four texels and the drop map, and looks up
// the glory and the two bows in three colours. The cell map, two scratch
// maps used only in setup(), the per-LED lists and the cells come from one
// PFMem block in setup() (about 890 KB, PSRAM where there is some). No libm
// call runs after setup(), nothing is allocated after it, and the static
// tables and state come to about 26 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Cloudbow {
const char* NAME = "Cloudbow";
const char* const KNOB_LABELS[4] = {"Droplet", "Distance", "Cover", "Sun"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

float dropK = 0.0f, distK = 2.0f, coverK = 0.0f, sunK = 0.06f;  // where the Lab opens them

static const int W = 64;
static const int H = 128;
static const int CX = 512;
static const int CY = 1024;
static const int RD = 29;
static const int R16 = RD * 16;
static const int RING16 = 40;  // 2.5 LEDs
static const int TW = 512;
static const int TH = 256;
static const int DW = 256;
static const int DH = 128;
static const int NLV = 96;
static const int NT = 577;
static const int NCELL = 2048;
static const int NDCAP = 2900;
static const int NRCAP = 600;
static const int NRCP = 2240;
static const int GN = 1024;
static const int BN = 1280;
static const int JN = 1600;

static const int XG[3] = {1297, 1489, 1748};
static const int BR1[3] = {7687, 7594, 7477};
static const int BR2[3] = {9217, 9384, 9596};
static const int BW[3] = {2121, 1918, 1704};
static const int SZ[7] = {205, 222, 239, 256, 273, 290, 307};
static const int SZW[7] = {1, 2, 3, 4, 3, 2, 1};
static const int SZ23[7] = {221, 234, 245, 256, 267, 278, 289};
static const int SUNC[3] = {255, 252, 246};
static const int OCEANC[3] = {6, 18, 44};
static const int HAZEC[3] = {40, 78, 170};
static const int GLINTC[3] = {170, 160, 140};
static const int ICEC[3] = {150, 166, 186};

static const int16_t AIRY[161] = {
  16, 20, 26, 33, 42, 54, 68, 86, 108, 135, 168, 209, 258, 317, 388, 472, 572, 690, 829, 989, 1176, 1389, 1633, 1908, 2217, 2560, 2938, 3351,
  3796, 4271, 4770, 5289, 5817, 6345, 6860, 7349, 7794, 8179, 8483, 8688, 8775, 8724, 8520, 8151, 7606, 6884, 5988, 4929, 3726, 2407, 1009, -424,
  -1840, -3185, -4399, -5424, -6206, -6699, -6865, -6684, -6153, -5286, -4122, -2718, -1151, 487, 2094, 3561, 4787, 5677, 6159, 6187, 5747, 4861,
  3588, 2024, 291, -1466, -3094, -4446, -5393, -5838, -5728, -5064, -3900, -2343, -547, 1306, 3019, 4405, 5304, 5608, 5272, 4324, 2867, 1066, -864,
  -2686, -4170, -5123, -5411, -4990, -3903, -2290, -363, 1614, 3363, 4631, 5228, 5059, 4139, 2597, 659, -1379, -3201, -4517, -5111, -4877, -3844,
  -2176, -144, 1913, 3640, 4737, 5004, 4385, 2982, 1041, -1090, -3020, -4385, -4924, -4526, -3259, -1360, 805, 2810, 4253, 4839, 4440, 3129, 1170,
  -1032, -3016, -4358, -4763, -4136, -2606, -501, 1714, 3544, 4572, 4558, 3497, 1626, -625, -2727, -4182, -4636, -3972, -2344,
};

static const int16_t ZONE[33][2] = {
  {70, 110}, {70, 110}, {60, 120}, {30, 170}, {-20, 220}, {-60, 240}, {-60, 245}, {20, 200}, {110, 130}, {130, 120},
  {-90, 230}, {-110, 240}, {20, 190}, {150, 120}, {150, 110}, {40, 200}, {-130, 255}, {40, 200}, {150, 110},
  {150, 120}, {20, 190}, {-110, 240}, {-90, 230}, {130, 120}, {110, 130}, {20, 200}, {-60, 245}, {-60, 240}, {-20, 220},
  {30, 170}, {60, 120}, {70, 110}, {70, 110},
};

// ---- tables, as the JavaScript builds them at load ----
static int16_t SIN[1024];
static int16_t ASN[2049];
static int16_t ATN[1026];
static int16_t SQT[768];
static bool tabled = false;

static inline int floorDiv(int a, int b) {
  int q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

static int sin16(int a) {
  const int i = (a >> 6) & 1023;
  const int f = a & 63;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
static int cos16(int a) { return sin16(a + 16384); }

static int isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n && x < 46341) x <<= 1;
  int64_t lo = x >> 1;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return (int)lo;
}

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int asinq(int s) {
  int v = s + 16384;
  if (v < 0) v = 0;
  if (v > 32767) v = 32767;
  const int j = v >> 4;
  const int f = v & 15;
  return ASN[j] + (((ASN[j + 1] - ASN[j]) * f) >> 4);
}

static int32_t* RCP = nullptr;  // in the PFMem block
static int atan2q(int y, int x) {
  const int ax = x < 0 ? -x : x;
  const int ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) {
    const int r = (ay * RCP[(ax >> 3) + 1]) >> 11;
    const int q = r >> 6;
    a = ATN[q] + (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  } else {
    const int r = (ax * RCP[(ay >> 3) + 1]) >> 11;
    const int q = r >> 6;
    a = 16384 - ATN[q] - (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

static int sqrtq(int n) {
  if (n <= 0) return 0;
  const int msb = 31 - __builtin_clz((unsigned)n);
  const int j = (msb - 14) >> 1;
  const int m = j >= 0 ? n >> (2 * j) : n << (-2 * j);
  const int r = SQT[(m >> 6) - 256];
  return j >= 4 ? r << (j - 4) : r >> (4 - j);
}

static void buildTrig() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int j = 0; j <= 2048; j++) {
    const int s = j * 16 - 16384;
    int lo = -16384;
    int hi = 16384;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sin16(m) <= s) lo = m;
      else hi = m;
    }
    ASN[j] = (int16_t)lo;
  }
  for (int q = 0; q <= 1025; q++) {
    int lo = 0;
    int hi = 8192;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sin16(m) * 1024 <= q * cos16(m)) lo = m;
      else hi = m;
    }
    ATN[q] = (int16_t)lo;
  }
  for (int i = 0; i < 768; i++) SQT[i] = (int16_t)isqrt(((i + 256) * 64 + 32) * 256);
  tabled = true;
}

// ---- the spin axis and the equator's basis, as the JavaScript works them out at load ----
static int AXV[3], E1V[3], E2V[3];
static void buildAxis() {
  const int eps = 6372;
  const int zet = -2549;
  const int ce = cos16(eps);
  const int se = sin16(eps);
  AXV[0] = (ce * sin16(zet)) >> 14;
  AXV[1] = -((ce * cos16(zet)) >> 14);
  AXV[2] = -se;
  const int d = -AXV[2];
  const int ex = -((d * AXV[0]) >> 14);
  const int ey = -((d * AXV[1]) >> 14);
  const int ez = -16384 - ((d * AXV[2]) >> 14);
  const int n = isqrt((int64_t)ex * ex + (int64_t)ey * ey + (int64_t)ez * ez);
  E2V[0] = floorDiv(ex * 16384, n);
  E2V[1] = floorDiv(ey * 16384, n);
  E2V[2] = floorDiv(ez * 16384, n);
  E1V[0] = (AXV[1] * E2V[2] - AXV[2] * E2V[1]) >> 14;
  E1V[1] = (AXV[2] * E2V[0] - AXV[0] * E2V[2]) >> 14;
  E1V[2] = (AXV[0] * E2V[1] - AXV[1] * E2V[0]) >> 14;
}

// ---- tables ----
static int16_t CGT[1026];
static int16_t* P23 = nullptr;  // these four in the PFMem block too
static int16_t* MN0 = nullptr;
static int16_t* MN1 = nullptr;
static int16_t SSF[33 * 33];
static int16_t CF[256];
static int16_t RT[256];
static int16_t GL[257];
static int16_t* TT = nullptr;
static int16_t PRF[33 * 33];
static int16_t PMEAN[33];
static int16_t HZR[64];
static uint16_t IRS[257];
static int16_t LOD[257];
static int16_t LMB[257];
static int16_t LVA[NLV];
static int16_t SB[65 * 33];
static int16_t TS[257 * 3];
static uint8_t ALV[1025];

// ---- the PFMem block ----
static uint8_t* MEM = nullptr;
static uint16_t* CE = nullptr;
static uint16_t* B1 = nullptr;
static uint16_t* B2 = nullptr;
static int16_t* J0T = nullptr;
static int16_t* J2T = nullptr;
static uint8_t* GT = nullptr;
static uint8_t* BT = nullptr;
static int16_t* UX = nullptr;
static int16_t* UY = nullptr;
static int16_t* Q2 = nullptr;
static int16_t* MU = nullptr;
static int16_t* AL = nullptr;
static int16_t* NX = nullptr;
static int16_t* NY = nullptr;
static int16_t* NZ = nullptr;
static int16_t* VX = nullptr;
static int16_t* VY = nullptr;
static int16_t* VZ = nullptr;
static int16_t* LAT = nullptr;
static uint16_t* LON = nullptr;
static int16_t* M8 = nullptr;
static int16_t* LDA = nullptr;
static int16_t* LMA = nullptr;
static int16_t* AMA = nullptr;
static uint32_t* RINGT = nullptr;  // over B1 and B2 once the cells are built
static int16_t* TAUC = nullptr;
static int32_t* LVC = nullptr;
static uint8_t* RX = nullptr;
static uint8_t* RY = nullptr;
static int16_t* RC = nullptr;
static int16_t* RS = nullptr;
static uint8_t* RH = nullptr;
static int16_t* SXS = nullptr;
static int16_t* SYS = nullptr;
static int16_t* SZS = nullptr;
static uint32_t* CK = nullptr;
static uint16_t* CP = nullptr;
static int16_t* LC = nullptr;
static int16_t* TC = nullptr;
static int32_t* CPK = nullptr;
static int32_t* D1C = nullptr;
static int32_t* D2C = nullptr;
static int32_t* CROW = nullptr;
static uint16_t* CLON = nullptr;
static uint8_t* DMAP = nullptr;
static int16_t* ICE = nullptr;
static int16_t* CLR = nullptr;
static int16_t* SLR = nullptr;
static int16_t* CO = nullptr;
static int16_t* SI = nullptr;

static int8_t X0[H];
static int8_t X1[H];
static int16_t NB[H];
static int nd = 0;
static int nring = 0;

// ---- state ----
static bool built = false;
static bool first = true;
static uint32_t tr = 0;
static int32_t tms = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int frame = 0;
static int sr = 8192;
static int ax = 0, ay = 0, az = 16384;
static int rot = 0, drift = 0;
static uint32_t rotAcc = 0, driftAcc = 0;
static int aBase = 256;
static int tauMean = 0;
static int msA = 0, msB = 0;
static int srView = -1;
static int drawn = 0;

static void buildTables() {
  for (int i = 0; i <= 1025; i++) {
    const int v = 16384 - i * 16;
    CGT[i] = (int16_t)(v <= 0 ? 0 : isqrt((int64_t)v * 16384));
  }
  for (int i = 0; i <= JN + 1; i++) {
    const int xt = (i * 333772) / 1024;
    int s0 = 0;
    int s2 = 0;
    for (int k = 0; k < 64; k++) {
      const int tk = (2 * k + 1) * 256;
      const int xs = ((xt >> 3) * sin16(tk)) >> 11;
      s0 += cos16(xs);
      s2 += cos16(2 * tk - xs);
    }
    J0T[i] = (int16_t)(s0 >> 6);
    J2T[i] = (int16_t)(s2 >> 6);
  }
  for (int j = 0; j <= GN; j++) {
    const int sn = sin16(j * 8 + 4);
    for (int c = 0; c < 3; c++) {
      int acc = 0;
      for (int s = 0; s < 7; s++) {
        const int xi = (((XG[c] * SZ[s]) >> 4) * sn) >> 14;
        int idx = xi >> 4;
        const int f = xi & 15;
        if (idx > JN) idx = JN;
        const int j0 = J0T[idx] + (((J0T[idx + 1] - J0T[idx]) * f) >> 4);
        const int j2 = J2T[idx] + (((J2T[idx + 1] - J2T[idx]) * f) >> 4);
        acc += (((j0 * j0) >> 14) + ((j2 * j2) >> 14)) * SZW[s];
      }
      int v = acc >> 4;
      const int xr = (XG[c] * sn) >> 14;
      if (xr > 288) {
        const int e = 256 - (((xr - 288) * 256) / 160);
        v = e <= 0 ? 0 : (v * e) >> 8;
      }
      v = (v * 640) >> 14;
      GT[j * 3 + c] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
  for (int k = 0; k <= BN; k++) {
    const int v = k * 32 - 8192;
    for (int c = 0; c < 3; c++) {
      int acc = 0;
      for (int s = 0; s < 7; s++) {
        const int zq = floorDiv(v * SZ23[s], 2 * BW[c]);
        const int ii = zq + 512;
        int a2;
        if (ii < 0) a2 = 0;
        else {
          const int i = ii >> 4;
          const int f = ii & 15;
          if (i >= 160) a2 = 0;
          else {
            const int a = AIRY[i] + (((AIRY[i + 1] - AIRY[i]) * f) >> 4);
            a2 = (a * a) >> 14;
          }
          if (zq > 256) a2 = zq >= 435 ? 0 : (a2 * (435 - zq)) / 179;
        }
        acc += a2 * SZW[s];
      }
      const int v2 = acc >> 4;
      int o = (v2 * 255) / 4699;
      if (o > 255) o = 255;
      BT[k * 3 + c] = (uint8_t)o;
    }
  }
  for (int i = 0; i <= 1024; i++) {
    const int sq = i * i * 256;
    int lo = 0;
    int hi = 1024;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (m * m * m <= sq) lo = m;
      else hi = m;
    }
    P23[i] = (int16_t)lo;
  }
  for (int i = 0; i <= 256; i++) {
    const int r2 = isqrt(i << 8);
    const int r4 = isqrt(r2 << 8);
    MN0[i] = (int16_t)((r2 * r4) >> 8);
    MN1[i] = (int16_t)(r4 == 0 ? 400 : (65536 / r4) > 400 ? 400 : (65536 / r4));
  }
  for (int a = 0; a <= 32; a++) {
    for (int b = 0; b <= 32; b++) SSF[a * 33 + b] = (int16_t)(a + b == 0 ? 0 : (256 * a) / (a + b));
  }
  {
    int e = 16777216;
    for (int i = 0; i < 256; i++) {
      CF[i] = (int16_t)(256 - (e >> 16));
      e -= (e >> 6) + (e >> 8) + (e >> 11);
    }
  }
  for (int i = 0; i < 256; i++) RT[i] = (int16_t)((i * 129280) / ((i + 250) * 255));
  for (int k = 0; k <= 256; k++) {
    const int x40 = (k * 1000) / 1024;
    int e = 16777216;
    for (int i = 0; i < x40 && e > 0; i++) e -= (e >> 6) + (e >> 7) + (e >> 10) + (e >> 12);
    GL[k] = (int16_t)(e >> 16);
  }
  for (int i = 0; i <= 256; i++) {
    const int t = i > 64 ? 256 : i * 4;
    TT[i * 3] = 256;
    TT[i * 3 + 1] = (int16_t)(150 + ((106 * t) >> 8));
    TT[i * 3 + 2] = (int16_t)(92 + ((164 * t) >> 8));
  }
  for (int o = 0; o <= 32; o++) {
    const int hole = ((o * 216) >> 5) - 41;
    const int seam = 120 + (((32 - o) * 104) >> 5);
    int sum = 0;
    for (int e = 0; e <= 32; e++) {
      const int ev = e * 8;
      int lit = ev - hole + 6;
      lit = lit <= 0 ? 0 : lit >= 42 ? 256 : (lit * 256) / 42;
      lit = (lit * lit * (768 - 2 * lit)) >> 16;
      int sm = ev - 204;
      sm = sm <= 0 ? 0 : sm >= 52 ? 256 : (sm * 256) / 52;
      sm = (sm * sm * (768 - 2 * sm)) >> 16;
      const int dark = (sm * seam) >> 8;
      const int dome = 256 - ((((ev * ev) >> 8) * (((32 - o) * 46) >> 5)) >> 8);
      const int v = (((lit * (256 - dark)) >> 8) * dome) >> 8;
      PRF[o * 33 + e] = (int16_t)v;
      if (e < 32) sum += v * (2 * e + 1);
    }
    PMEAN[o] = (int16_t)(sum / 1024);
  }
  {
    int e = 16777216;
    for (int i = 0; i < 64; i++) {
      HZR[i] = (int16_t)(e >> 16);
      e -= (e >> 4) + (e >> 6) + (e >> 9);
    }
  }
  for (int i = 0; i <= 256; i++) {
    const int q = isqrt((256 - i) * 256);
    const int v = q == 0 ? 65535 : (2097152 / q);
    IRS[i] = (uint16_t)(v > 65535 ? 65535 : v);
  }
  for (int i = 0; i <= 256; i++) LMB[i] = (int16_t)(102 + ((154 * isqrt(i << 8)) >> 8));
  for (int i = 0; i <= 256; i++) {
    int v = 110 - i;
    v = v <= 0 ? 0 : v >= 80 ? 256 : (v * 256) / 80;
    LOD[i] = (int16_t)v;
  }
  for (int a = 0; a <= 64; a++) {
    const int lt = a * 4 > 256 ? 256 : a * 4;
    for (int b = 0; b <= 32; b++) {
      const int m8 = b * 8;
      const int ms = (MN0[lt] * MN1[m8]) >> 8;
      const int ss = SSF[(lt >> 3) * 33 + b];
      SB[a * 33 + b] = (int16_t)(((((ms * 185) >> 8) + ((ss * 45) >> 8)) * LMB[m8]) >> 8);
    }
  }
  for (int i = 0; i <= 256; i++)
    for (int c = 0; c < 3; c++) TS[i * 3 + c] = (int16_t)((SUNC[c] * TT[i * 3 + c]) >> 8);
}

static void buildRing() {
  {
    int64_t v = (int64_t)64 * 65536;
    for (int l = 0; l < NLV; l++) {
      LVA[l] = (int16_t)((v + 32768) >> 16);
      v = (v * 67477) / 65536;
    }
    int l = 0;
    for (int a = 0; a <= 1024; a++) {
      while (l < NLV - 1 && 2 * a > LVA[l] + LVA[l + 1]) l++;
      ALV[a] = (uint8_t)l;
    }
  }
  for (int l = 0; l < NLV; l++) {
    const int aF = LVA[l];
    const int P = P23[aF];
    const int kb = 130 + (aF > 512 ? 60 : (aF * 60) >> 9);
    for (int j = 0; j < NT; j++) {
      const int th = 2 * asinq(j * 16);
      uint32_t packed = 0;
      const int u = (th * aF) >> 8;
      for (int c = 0; c < 3; c++) {
        int gv = 0;
        if (u < GN * 8) {
          const int p = (u >> 3) * 3 + c;
          gv = GT[p] + (((GT[p + 3] - GT[p]) * (u & 7)) >> 3);
        }
        const int k = ((((BR1[c] - th) * P) >> 8) + 8192) >> 5;
        const int v1 = k < 0 ? 0 : BT[(k > BN ? BN : k) * 3 + c];
        const int k2 = (((((th - BR2[c]) * P) >> 8) * 171 >> 8) + 8192) >> 5;
        const int v2 = k2 < 0 ? 0 : BT[(k2 > BN ? BN : k2) * 3 + c];
        const int bv = v1 + ((v2 * 108) >> 8);
        const int term = ((gv * 280) >> 8) + ((bv * kb) >> 8);
        packed |= (uint32_t)term << (10 * c);
      }
      RINGT[l * NT + j] = packed;
    }
  }
}

static void buildCells() {
  for (int k = 0; k < NCELL; k++) {
    const int z = 16384 - ((2 * k + 1) * 16384) / NCELL;
    const int lon = (int)(((uint32_t)k * 25033u) & 65535u);
    const int rz = isqrt(268435456 - z * z);
    const int cl = cos16(lon);
    const int sl = sin16(lon);
    const int j1 = (int)(rnd() % 847u) - 423;
    const int j2 = (int)(rnd() % 847u) - 423;
    const int zc = (z * cl) >> 14;
    const int zs = (z * sl) >> 14;
    int px = ((rz * cl) >> 14) - ((sl * j1) >> 14) - ((zc * j2) >> 14);
    int py = ((rz * sl) >> 14) + ((cl * j1) >> 14) - ((zs * j2) >> 14);
    int pz = z + ((rz * j2) >> 14);
    const int n = isqrt(px * px + py * py + pz * pz);
    px = (px * 16384) / n;
    py = (py * 16384) / n;
    pz = (pz * 16384) / n;
    SXS[k] = (int16_t)px;
    SYS[k] = (int16_t)py;
    SZS[k] = (int16_t)pz;
    D1C[k] = ((px * 9459 + py * 9459 + pz * 9459) >> 14) * 10;
    D2C[k] = ((px * 13377 - py * 7723 + pz * 5461) >> 14) * 7;
    const uint32_t per = 26000u + (rnd() % 45000u);
    CK[k] = (uint32_t)(4294967296ULL / per);
    CP[k] = (uint16_t)(rnd() & 65535u);
    const int lq = asinq(pz) + 16384;
    int zi = (lq * 32) >> 15;
    int f = ((lq * 32) & 32767) >> 7;
    if (zi > 31) {
      zi = 31;
      f = 255;
    }
    const int wx = sin16(px * 2 + pz * 3 + 9000) + sin16(py * 3 - pz * 2 - 3000) + sin16(px * 3 - py * 2 + pz + 17000);
    LC[k] = (int16_t)(ZONE[zi][0] + (((ZONE[zi + 1][0] - ZONE[zi][0]) * f) >> 8) + ((wx * 23) >> 14));
    const int ca = ZONE[zi][1] + (((ZONE[zi + 1][1] - ZONE[zi][1]) * f) >> 8);
    TC[k] = (int16_t)(((190 + (int)(rnd() % 66u)) * ca) >> 8);
  }
  const int n = TW * TH;
  for (int i = 0; i < n; i++) {
    B1[i] = 65535;
    B2[i] = 65535;
    CE[i] = 0;
  }
  for (int c = 0; c < TW; c++) {
    CO[c] = (int16_t)cos16(c * 128 + 64);
    SI[c] = (int16_t)sin16(c * 128 + 64);
  }
  for (int r = 0; r < TH; r++) {
    CLR[r] = (int16_t)cos16(r * 128 + 64 - 16384);
    SLR[r] = (int16_t)sin16(r * 128 + 64 - 16384);
  }
  for (int k = 0; k < NCELL; k++) {
    const int sx = SXS[k];
    const int sy = SYS[k];
    const int sz = SZS[k];
    const int slat = asinq(sz);
    const int slon = atan2q(sy, sx);
    const int dr = (slat + 16384) >> 8;
    CROW[k] = (dr > DH - 1 ? DH - 1 : dr) * DW;
    CLON[k] = (uint16_t)slon;
    int rr0 = ((slat - 2003 + 16384) >> 7) - 1;
    if (rr0 < 0) rr0 = 0;
    int rr1 = ((slat + 2003 + 16384) >> 7) + 1;
    if (rr1 > TH - 1) rr1 = TH - 1;
    for (int r = rr0; r <= rr1; r++) {
      const int cl = CLR[r];
      const int sl = SLR[r];
      int span;
      if (cl < 1002) span = TW / 2;
      else {
        span = 256384 / cl + 2;
        if (span > TW / 2) span = TW / 2;
      }
      const int c0 = (slon >> 7) - span;
      const int nc = 2 * span + 1 > TW ? TW : 2 * span + 1;
      const int dz = sl - sz;
      const int dz2 = dz * dz;
      for (int dc = 0; dc < nc; dc++) {
        const int c = (c0 + dc) & (TW - 1);
        const int i = r * TW + c;
        const int dx = ((cl * CO[c]) >> 14) - sx;
        const int dy = ((cl * SI[c]) >> 14) - sy;
        int d = (dx * dx + dy * dy + dz2) >> 8;
        if (d > 65535) d = 65535;
        if (d < B1[i]) {
          B2[i] = B1[i];
          B1[i] = (uint16_t)d;
          CE[i] = (uint16_t)k;
        } else if (d < B2[i]) B2[i] = (uint16_t)d;
      }
    }
  }
  for (int i = 0; i < n; i++) {
    const int a1 = isqrt((int)B1[i] << 8);
    const int a2 = isqrt((int)B2[i] << 8);
    const int s = a1 + a2;
    int e = s == 0 ? 0 : (a1 * 512) / s;
    if (e > 255) e = 255;
    CE[i] = (uint16_t)((CE[i] << 5) | (e >> 3));
  }
  for (int c = 0; c < TW; c++) {
    const int lon = c * 128;
    ICE[c] = (int16_t)(12197 + ((sin16(lon * 3 + 7000) * 364) >> 14) + ((sin16(lon * 7 + 1500) * 182) >> 14) + ((sin16(lon * 13) * 91) >> 14));
  }
  for (int r = 0; r < DH; r++) {
    const int lat = r * 256 + 128 - 16384;
    for (int c = 0; c < DW; c++) {
      const int lon = c * 256 + 128;
      const int v = sin16(lon + 9000 + (sin16(lat * 2) >> 2)) * 3 + sin16(lon * 2 + lat * 3 + 21000) * 2 +
                    sin16(lat * 3 - 4000 + (sin16(lon) >> 1)) * 2;
      int m = 128 + ((v * 51) >> 17);
      if (m < 83) m = 83;
      if (m > 186) m = 186;
      DMAP[r * DW + c] = (uint8_t)m;
    }
  }
}

static void buildLeds() {
  int n = 0;
  int nr = 0;
  const int rin = R16 + 10;
  const int rout = R16 + RING16;
  for (int y = 0; y < H; y++) {
    X0[y] = 1;
    X1[y] = 0;
    NB[y] = (int16_t)n;
    const int py = y * 16 + 8 - CY;
    for (int x = 0; x < W; x++) {
      const int px = x * 16 + 8 - CX;
      const int rr = px * px + py * py;
      if (rr < rin * rin) {
        if (X0[y] > X1[y]) X0[y] = (int8_t)x;
        X1[y] = (int8_t)x;
        int ux = floorDiv(px * 16384, R16);
        int uy = floorDiv(py * 16384, R16);
        int q2 = (ux * ux + uy * uy) >> 14;
        const int r = isqrt(rr);
        int al = floorDiv((R16 + 8 - r) * 256, 16);
        if (al > 256) al = 256;
        if (al < 0) al = 0;
        if (q2 > 16300) {
          const int sc = isqrt(((int64_t)16300 * 268435456) / (q2 == 0 ? 1 : q2));
          ux = (ux * sc) >> 14;
          uy = (uy * sc) >> 14;
          q2 = (ux * ux + uy * uy) >> 14;
        }
        UX[n] = (int16_t)ux;
        UY[n] = (int16_t)uy;
        Q2[n] = (int16_t)q2;
        const int mu = isqrt((int64_t)(16384 - q2) * 16384);
        const int m8 = mu >> 6;
        MU[n] = (int16_t)mu;
        AL[n] = (int16_t)al;
        M8[n] = (int16_t)m8;
        LDA[n] = LOD[m8];
        LMA[n] = LMB[m8];
        int am = 256;
        if (m8 >= 40) {
          am = 10240 / (m8 + 1);
          if (am > 256) am = 256;
        }
        AMA[n] = (int16_t)am;
        n++;
      }
      if (rr >= (R16 - 8) * (R16 - 8) && rr < rout * rout) {
        const int r = isqrt(rr);
        RX[nr] = (uint8_t)x;
        RY[nr] = (uint8_t)y;
        RC[nr] = (int16_t)floorDiv(px * 16384, r);
        RS[nr] = (int16_t)floorDiv(py * 16384, r);
        const int h = r - R16 + 4;
        RH[nr] = (uint8_t)(h < 0 ? 0 : h > 63 ? 63 : h);
        nr++;
      }
    }
  }
  nd = n;
  nring = nr;
}

static void buildView(int s) {
  srView = s;
  const int s2 = (s * s) >> 14;
  for (int i = 0; i < nd; i++) {
    const int ux = UX[i];
    const int uy = UY[i];
    const int q2 = Q2[i];
    const int mu = MU[i];
    const int cg = CGT[(q2 * s2) >> 18];
    const int kk = cg - ((mu * s) >> 14);
    const int nx = (ux * kk) >> 14;
    const int ny = (uy * kk) >> 14;
    const int nz = -((mu * cg + q2 * s) >> 14);
    NX[i] = (int16_t)nx;
    NY[i] = (int16_t)ny;
    NZ[i] = (int16_t)nz;
    VX[i] = (int16_t)((ux * s) >> 14);
    VY[i] = (int16_t)((uy * s) >> 14);
    VZ[i] = (int16_t)cg;
    LAT[i] = (int16_t)asinq((nx * AXV[0] + ny * AXV[1] + nz * AXV[2]) >> 14);
    const int e1 = (nx * E1V[0] + ny * E1V[1] + nz * E1V[2]) >> 14;
    const int e2 = (nx * E2V[0] + ny * E2V[1] + nz * E2V[2]) >> 14;
    LON[i] = (uint16_t)atan2q(e1, e2);
  }
}

void setup() {
  buildTrig();
  buildAxis();
  if (!MEM) {
    const size_t i32 = (size_t)NRCP * 4 + NCELL * 4 * 5 + NDCAP * 4;
    const size_t i16 = (size_t)TW * TH * 2 * 3 + (JN + 2) * 2 * 2 + NDCAP * 2 * 18 + (1025 + 257 * 2 + 257 * 3) * 2 + NRCAP * 2 * 2 + NCELL * 2 * 7 + TW * 2 * 3 + TH * 2 * 2;
    const size_t i8 = (size_t)(GN * 3 + 3) + (BN * 3 + 3) + NRCAP * 3 + DW * DH;
    MEM = (uint8_t*)PFMem::alloc(i32 + i16 + i8 + 64);
    if (MEM) {
      uint8_t* p = MEM;
      RCP = (int32_t*)p;
      p += NRCP * 4;
      CK = (uint32_t*)p;
      p += NCELL * 4;
      CPK = (int32_t*)p;
      p += NCELL * 4;
      D1C = (int32_t*)p;
      p += NCELL * 4;
      D2C = (int32_t*)p;
      p += NCELL * 4;
      CROW = (int32_t*)p;
      p += NCELL * 4;
      LVC = (int32_t*)p;
      p += NDCAP * 4;
      B1 = (uint16_t*)p;  // B1 and B2 sit together, so the ring table can take both once setup() is done with them
      p += TW * TH * 2;
      B2 = (uint16_t*)p;
      p += TW * TH * 2;
      RINGT = (uint32_t*)B1;
      CE = (uint16_t*)p;
      p += TW * TH * 2;
      J0T = (int16_t*)p;
      p += (JN + 2) * 2;
      J2T = (int16_t*)p;
      p += (JN + 2) * 2;
      P23 = (int16_t*)p;
      p += 1025 * 2;
      MN0 = (int16_t*)p;
      p += 257 * 2;
      MN1 = (int16_t*)p;
      p += 257 * 2;
      TT = (int16_t*)p;
      p += 257 * 3 * 2;
      int16_t** led[18] = {&UX, &UY, &Q2, &MU, &AL, &NX, &NY, &NZ, &VX, &VY, &VZ, &LAT, (int16_t**)&LON, &M8, &LDA, &LMA, &AMA, &TAUC};
      for (int k = 0; k < 18; k++) {
        *led[k] = (int16_t*)p;
        p += NDCAP * 2;
      }
      RC = (int16_t*)p;
      p += NRCAP * 2;
      RS = (int16_t*)p;
      p += NRCAP * 2;
      SXS = (int16_t*)p;
      p += NCELL * 2;
      SYS = (int16_t*)p;
      p += NCELL * 2;
      SZS = (int16_t*)p;
      p += NCELL * 2;
      CP = (uint16_t*)p;
      p += NCELL * 2;
      LC = (int16_t*)p;
      p += NCELL * 2;
      TC = (int16_t*)p;
      p += NCELL * 2;
      CLON = (uint16_t*)p;
      p += NCELL * 2;
      ICE = (int16_t*)p;
      p += TW * 2;
      CO = (int16_t*)p;
      p += TW * 2;
      SI = (int16_t*)p;
      p += TW * 2;
      CLR = (int16_t*)p;
      p += TH * 2;
      SLR = (int16_t*)p;
      p += TH * 2;
      GT = p;
      p += GN * 3 + 3;
      BT = p;
      p += BN * 3 + 3;
      RX = p;
      p += NRCAP;
      RY = p;
      p += NRCAP;
      RH = p;
      p += NRCAP;
      DMAP = p;
      RCP[0] = 0;
      for (int i = 1; i < NRCP; i++) RCP[i] = 16777216 / i;
    }
  }
  built = false;
  if (!MEM) return;
  first = true;
  tr = 0;
  tms = 0;
  k1s = k2s = k3s = k4s = 0;
  frame = 0;
  sr = 8192;
  ax = 0;
  ay = 0;
  az = 16384;
  rot = drift = 0;
  rotAcc = driftAcc = 0;
  aBase = 256;
  tauMean = 0;
  msA = msB = 0;
  srView = -1;
  drawn = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  buildTables();
  buildCells();
  buildRing();
  buildLeds();
  built = true;
}

static int wave(uint32_t k, int32_t t, int a) { return (SIN[((k * (uint32_t)t) >> 22) & 1023u] * a) >> 14; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &dropK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &distK, 1.4f, 4.0f, 2.6f / 48.0f);
  PFParams::apply(input, 2, &coverK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built) return;
  const float k1 = dropK < -1.0f ? -1.0f : dropK > 1.0f ? 1.0f : dropK;
  const float k2 = distK < 1.4f ? 1.4f : distK > 4.0f ? 4.0f : distK;
  const float k3 = coverK < -1.0f ? -1.0f : coverK > 1.0f ? 1.0f : coverK;
  const float k4 = sunK < -1.0f ? -1.0f : sunK > 1.0f ? 1.0f : sunK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  tms = (int32_t)((uint32_t)tms + msu);
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    tms = 200000;
    rotAcc = 0;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  const int32_t t = tms;
  const int q1 = k1s;
  aBase = q1 < 0 ? 320 + ((q1 * 192) >> 12) : 320 + ((q1 * 704) >> 12);
  int s = 67108864 / k2s;
  s += (s * wave(25718u, t, 655)) >> 14;
  if (s > 12600) s = 12600;
  sr = s & ~31;
  const int q4 = k4s;
  const int deg = q4 < 0 ? 1024 + ((q4 * 832) >> 12) : 1024 + ((q4 * 2816) >> 12);
  const int base = (deg * 182) >> 6;
  const int ox = -((base * 5604) >> 14) + wave(38009u, t, 1092) + wave(91384u, t, 364);
  const int oy = -((base * 15396) >> 14) + wave(48258u, t, 910) + wave(28443u, t, 546);
  const int al = isqrt(ox * ox + oy * oy);
  const int ps = al == 0 ? 0 : atan2q(oy, ox);
  const int sa = sin16(al);
  ax = (sa * cos16(ps)) >> 14;
  ay = (sa * sin16(ps)) >> 14;
  az = cos16(al);
  rotAcc += (uint32_t)ms * 16519u;
  rot = (int)((rotAcc >> 16) & 65535u);
  driftAcc += (uint32_t)ms * 4772u;
  drift = (int)((driftAcc >> 16) & 65535u);
  const int q3 = k3s;
  const int lean = 128 - ((q3 * 220) >> 12);
  const int af = q3 < 0 ? 256 + ((q3 * 110) >> 12) : 256;
  const int w1 = (int)(((uint32_t)t * 28633u) >> 16);
  const int w2 = (int)(((uint32_t)t * 19661u) >> 16);
  for (int half = 0; half < 2; half++) {
    if (frame > 0 && half != (frame & 1)) continue;
    int msum = 0;
    for (int k = half; k < NCELL; k += 2) {
      const int reg = (sin16(D1C[k] + w1) + sin16(D2C[k] - w2 + 20000)) >> 1;
      const int ph = (int)(((CK[k] * (uint32_t)t) >> 16) + CP[k]) & 65535;
      int aF = (aBase * DMAP[CROW[k] + (((CLON[k] - drift) & 65535) >> 8)]) >> 7;
      if (aF > 1024) aF = 1024;
      if (aF < 64) aF = 64;
      int o = lean + LC[k] + ((reg * 96) >> 14) + ((sin16(ph) * 44) >> 14) + (ALV[aF] - 55) * 2;
      if (o < 0) o = 0;
      if (o > 256) o = 256;
      const int tf = (TC[k] * af) >> 8;
      CPK[k] = ((o >> 3) * 33) | (tf << 16);
      msum += (PMEAN[o >> 3] * tf) >> 8;
    }
    if (half == 0) msA = msum;
    else msB = msum;
  }
  tauMean = (msA + msB) >> 11;
  if (sr != srView) buildView(sr);
  frame++;
}

static inline int texel(int ce) {
  const int pk = CPK[ce >> 5];
  return (PRF[(pk & 65535) + (ce & 31)] * (pk >> 16)) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int rd = (rot - drift) & 65535;
  const bool all = drawn == 0;
  int cyc = drawn % 3;
  drawn++;
  for (int y = 0; y < H; y++) {
    const int x0 = X0[y];
    const int x1 = X1[y];
    int i = NB[y];
    for (int x = x0; x <= x1; x++, i++) {
      const bool turn = cyc == 0;
      cyc = cyc == 2 ? 0 : cyc + 1;
      const int mu0 = -((NX[i] * ax + NY[i] * ay + NZ[i] * az) >> 14);
      if (mu0 < 64) continue;
      const int dx = VX[i] - ax;
      const int dy = VY[i] - ay;
      const int dz = VZ[i] - az;
      const int dd = dx * dx + dy * dy + dz * dz;
      const int sh = sqrtq(dd) >> 1;
      const int lat = LAT[i];
      const int uq = (LON[i] + rot - 64) & 65535;
      const int c0 = uq >> 7;
      int tau;
      int lv;
      if (all || turn) {
        int vq = lat + 16384 - 64;
        if (vq < 0) vq = 0;
        if (vq > (TH - 1) * 128) vq = (TH - 1) * 128;
        const int r0 = vq >> 7;
        const int fr = vq & 127;
        const int o1 = r0 < TH - 1 ? TW : 0;
        const int fc = uq & 127;
        const int c1 = (c0 + 1) & (TW - 1);
        const uint16_t* row = CE + r0 * TW;
        const int t00 = texel(row[c0]);
        const int t01 = texel(row[c1]);
        const int t10 = texel(row[o1 + c0]);
        const int t11 = texel(row[o1 + c1]);
        const int ta = t00 * 128 + (t01 - t00) * fc;
        const int tb = t10 * 128 + (t11 - t10) * fc;
        tau = (ta * 128 + (tb - ta) * fr) >> 14;
        const int lod = LDA[i];
        if (lod > 0) tau += ((tauMean - tau) * lod) >> 8;
        if (tau > 255) tau = 255;
        TAUC[i] = (int16_t)tau;
        const int dr = (lat + 16384) >> 8;
        const int dm = DMAP[(dr > DH - 1 ? DH - 1 : dr) * DW + (((LON[i] + rd) & 65535) >> 8)];
        int aF = (aBase * dm) >> 7;
        if (aF > 1024) aF = 1024;
        if (aF < 64) aF = 64;
        lv = ALV[aF] * NT;
        LVC[i] = lv;
      } else {
        tau = TAUC[i];
        lv = LVC[i];
      }
      const int lit = mu0 >> 6;
      const int lq = lit > 256 ? 256 : lit;
      const int mu8 = M8[i];
      const int cf = CF[tau];
      const int rt = RT[tau];
      const int ss = SSF[(lit >> 3) * 33 + (mu8 >> 3)];
      const int sc = (ss * cf) >> 8;
      const int bs = (SB[(lq >> 2) * 33 + (mu8 >> 3)] * rt) >> 8;
      int gr = 0;
      int gg = 0;
      int gb = 0;
      const int j = sh >> 4;
      if (j < NT - 1) {
        const uint32_t* pe = RINGT + lv + j;
        const int e0 = (int)pe[0];
        const int e1 = (int)pe[1];
        const int f = sh & 15;
        gr = (e0 & 1023) + ((((e1 & 1023) - (e0 & 1023)) * f) >> 4);
        gg = ((e0 >> 10) & 1023) + (((((e1 >> 10) & 1023) - ((e0 >> 10) & 1023)) * f) >> 4);
        gb = (e0 >> 20) + ((((e1 >> 20) - (e0 >> 20)) * f) >> 4);
      }
      const int tt = lq * 3;
      int r = ((bs + ((gr * sc) >> 8)) * TS[tt]) >> 8;
      int g = ((bs + ((gg * sc) >> 8)) * TS[tt + 1]) >> 8;
      int b = ((bs + ((gb * sc) >> 8)) * TS[tt + 2]) >> 8;
      const int ls = (lit * (256 - rt)) >> 8;
      const int hz = (lit * AMA[i]) >> 9;
      const int alat = lat < 0 ? -lat : lat;
      int ice = 0;
      if (alat > ICE[c0]) {
        ice = alat - ICE[c0];
        ice = ice >= 273 ? 256 : (ice * 15) >> 4;
        r += ((OCEANC[0] + (((ICEC[0] - OCEANC[0]) * ice) >> 8)) * ls + HAZEC[0] * hz) >> 8;
        g += ((OCEANC[1] + (((ICEC[1] - OCEANC[1]) * ice) >> 8)) * ls + HAZEC[1] * hz) >> 8;
        b += ((OCEANC[2] + (((ICEC[2] - OCEANC[2]) * ice) >> 8)) * ls + HAZEC[2] * hz) >> 8;
      } else {
        r += (OCEANC[0] * ls + HAZEC[0] * hz) >> 8;
        g += (OCEANC[1] * ls + HAZEC[1] * hz) >> 8;
        b += (OCEANC[2] * ls + HAZEC[2] * hz) >> 8;
      }
      const int ddq = dd >> 22;
      const int nh = (((mu0 + (mu8 << 6)) >> 1) * IRS[ddq > 256 ? 256 : ddq]) >> 13;
      const int gk = (16384 - nh) >> 2;
      if (gk < 256 && ice < 256) {
        const int trn = ((256 - cf) * (256 - cf)) >> 8;
        const int gl = ((((gk < 0 ? 256 : GL[gk]) * (256 - ice)) >> 8) * trn) >> 8;
        r += (GLINTC[0] * gl) >> 8;
        g += (GLINTC[1] * gl) >> 8;
        b += (GLINTC[2] * gl) >> 8;
      }
      const int a = AL[i];
      if (a < 256) {
        r = (r * a) >> 8;
        g = (g * a) >> 8;
        b = (b * a) >> 8;
      }
      PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  const int crr = CGT[((sr * sr) >> 14) >> 4];
  for (int n = 0; n < nring; n++) {
    const int nx = (crr * RC[n]) >> 14;
    const int ny = (crr * RS[n]) >> 14;
    const int m0 = -((nx * ax + ny * ay - sr * az) >> 14);
    if (m0 <= -1500) continue;
    int lt = m0 + 1500;
    lt = lt > 6000 ? 256 : (lt * 256) / 6000;
    const int a = (HZR[RH[n]] * lt) >> 8;
    const int rr = (HAZEC[0] * a) >> 9;
    const int gg = (HAZEC[1] * a) >> 9;
    const int bb = (HAZEC[2] * a) >> 9;
    if (rr > 0 || gg > 0 || bb > 0) PFCanvas::setPixel(RX[n], RY[n], rr, gg, bb);
  }
  PFCanvas::present();
}
}  // namespace Cloudbow
