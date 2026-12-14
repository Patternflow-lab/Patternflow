// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lofted
// Author:  patternflow-lab
// Lineage: original, pattern round 470; the particle ejections OSIRIS-REx photographed round Bennu in January 2019, pebbles thrown from the sunlit ground at tens of centimetres a second that hop, orbit or escape (Lauretta and others, Science, 2019); a torque-free rigid body by Euler's equations and the flips about its middle axis that Dzhanibekov filmed in orbit in 1985 and that the tumbling of asteroids like Toutatis follows; Lommel-Seeliger scattering for dark regolith and Henyey-Greenstein forward scattering for the pebbles; all from memory
// Twin:    incoming/pattern-study/patterns/lofted.js (the JavaScript is the source of truth)
//
// The device's copy of Lofted, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step turns the body by Euler's equations (a dozen 64-bit products),
// moves each pebble under the pull of the two lobes, read from a table of
// mu / r^3 by r^2, and tests the pebbles near a lobe for landing. A frame casts
// a ray for each LED inside each lobe's silhouette box: its place in the lobe's
// unit sphere steps along the row by three additions, and the hit is two
// 64-bit products and a square root from a 3072-entry table. Only LEDs on the
// sunlit side read the boulders' tilt from a 64 x 64 octahedral map and test
// the other lobe's shadow; LEDs just off the limb read the dust's glow from a
// table. Each pebble then tests both lobes for hiding it and for shadowing it
// and lays a box two LEDs wide. The pebbles (25 KB), the light on the LEDs
// (32 KB), the boulder map (12 KB) and the gravity table (13 KB) are allocated
// once in setup(); the first update builds the boulders and runs ten seconds
// of the tumble and the throws. No libm call runs, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Lofted {
const char* NAME = "Lofted";
const char* const KNOB_LABELS[4] = {"Phase", "Elongation", "Spin", "Launch"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t PRE = 600;
constexpr int NP = 640;
constexpr int32_t CXL = 32;
constexpr int32_t CYL = 62;
constexpr int64_t MU = 1509949;
constexpr int NGT = 3201;
constexpr int NB = 60;
constexpr int64_t L0 = 58562;

float phaseK = 0.0f, elongK = 2.0f, spinK = 0.0f, launchK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t SQT[3072];
static int16_t RCP[512];
static int32_t RL1[512];
static uint8_t TONE[4096];
static uint8_t RR[256], RG[256], RB[256];
static int16_t GL[256];
static uint8_t KW[64 * 9];
static int32_t PF[257];

// the state
static int32_t* PX = nullptr;
static int32_t* PY = nullptr;
static int32_t* PZ = nullptr;
static int32_t* VX = nullptr;
static int32_t* VY = nullptr;
static int32_t* VZ = nullptr;
static int32_t* PB = nullptr;
static int32_t* PG = nullptr;
static int32_t* PW = nullptr;
static int32_t* PA = nullptr;
static int32_t* LL = nullptr;
static int8_t* BG = nullptr;
static int32_t* GT = nullptr;

static int32_t Rm[9];
static int32_t Lb[3], Wb[3];
static int32_t AX[6], OFF[2], MF[2], IT[3], IV[3];
static int32_t eT = 16629, shapeK = -1;
static int32_t nP = 0;
static int32_t bk = 0, bu[3], bleft = 0, bsp = 4096, bnext = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t stepV = 0;
static int32_t al = 1593, sxV = 0, syV = 0, szV = 0;
static uint32_t seed = 1;
static int32_t tacc = 0;
static bool inited = false;
static int16_t XLO[H], XHI[H];
static int32_t LC[6], TM[18];
static int32_t TU[3];
static int32_t SN[3], SP[3];
// per frame, per lobe
static int32_t LD[6], LS[6], LA[2], LDS[2], LSS[2];
static int64_t LIA[2], LTH[2], LDG[2], LDGS[2], LRS[2];
static int32_t BX0[2], BX1[2], BY0[2], BY1[2];
static int32_t ORw[6], OXw[6], OCw[6];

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
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }
// a product shifted down, as Math.floor of the JavaScript's quotient by a power of two
static inline int64_t fl(int64_t a, int k) { return a >> k; }
// division rounding down, as Math.floor of the JavaScript's quotient
static inline int64_t fdiv(int64_t a, int64_t b) {
  int64_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

// the floor of a square root, exact
static int64_t isqrt64(int64_t n) {
  if (n <= 0) return 0;
  const uint64_t u = (uint64_t)n;
  uint64_t x = (uint64_t)1 << ((64 - __builtin_clzll(u) + 1) >> 1);
  for (;;) {
    const uint64_t y = (x + u / x) >> 1;
    if (y >= x) return (int64_t)x;
    x = y;
  }
}
static inline int blen(int64_t n) { return n <= 0 ? 0 : 64 - __builtin_clzll((uint64_t)n); }
static inline int64_t fsqrt(int64_t d) {
  if (d <= 0) return 0;
  int sh = blen(d) - 12;
  if (sh & 1) sh++;
  if (sh >= 0) return ((int64_t)SQT[(d >> sh) - 1024] << (sh >> 1)) >> 9;
  return (int64_t)(SQT[(d << -sh) - 1024] >> (9 - (sh >> 1)));
}

static bool ready() { return PX && PY && PZ && VX && VY && VZ && PB && PG && PW && PA && LL && BG && GT; }

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int j = 0; j < 3072; j++) SQT[j] = (int16_t)isqrt64((int64_t)(j + 1024) * 262144);
  for (int i = 0; i < 512; i++) RCP[i] = (int16_t)(1048576 / (512 + i));
  for (int k = 0; k < 512; k++) RL1[k] = 16777216 / (k * 16 + 8);
  for (int i = 0; i < 4096; i++) TONE[i] = (uint8_t)((200 * isqrt64(((int64_t)65536 * i) / (i + 600))) >> 8);
  {
    const int st[4][4] = {{0, 255, 212, 176}, {96, 255, 222, 184}, {160, 255, 232, 196}, {255, 255, 242, 214}};
    for (int k = 0; k < 3; k++) {
      const int a = st[k][0];
      const int b = st[k + 1][0];
      for (int i = a; i <= b; i++) {
        RR[i] = (uint8_t)(st[k][1] + fdiv((int64_t)(st[k + 1][1] - st[k][1]) * (i - a), b - a));
        RG[i] = (uint8_t)(st[k][2] + fdiv((int64_t)(st[k + 1][2] - st[k][2]) * (i - a), b - a));
        RB[i] = (uint8_t)(st[k][3] + fdiv((int64_t)(st[k + 1][3] - st[k][3]) * (i - a), b - a));
      }
    }
  }
  for (int i = 0; i < 256; i++) {
    const int32_t x = 256 - i;
    GL[i] = (int16_t)((((x * x) >> 4) * ((x * x) >> 4)) / 4096);
  }
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++) {
      const int wx[3] = {8 - fx, 8, fx};
      const int wy[3] = {8 - fy, 8, fy};
      for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++) KW[(fy * 8 + fx) * 9 + j * 3 + i] = (uint8_t)(wx[i] * wy[j]);
    }
  {
    const int64_t g2 = 3318;
    auto xs = [&](int32_t a) -> int64_t { return 16384 + g2 + fdiv((int64_t)2 * 7373 * COS(a), 16384); };
    auto p15 = [&](int64_t x) -> int64_t { return x * isqrt64(x * 16384); };
    const int64_t ref = p15(xs(1593));
    for (int k = 0; k <= 256; k++) PF[k] = (int32_t)((4096 * ref) / p15(xs(imin(2048, k * 8))));
  }
  if (!PX) {
    PX = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    PY = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    PZ = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    VX = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    VY = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    VZ = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    PB = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    PG = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    PW = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    PA = (int32_t*)PFMem::alloc(NP * sizeof(int32_t));
    LL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    BG = (int8_t*)PFMem::alloc(4096 * 3);
    GT = (int32_t*)PFMem::alloc((NGT + 1) * sizeof(int32_t));
  }
  if (!ready()) return;
  for (int k = 0; k <= NGT; k++) {
    const int64_t r2 = imax(36, k * 8);
    const int64_t r8 = isqrt64(r2 * 65536);
    GT[k] = (int32_t)((MU * 262144) / (r2 * r8));
  }
  for (int i = 0; i < NP; i++) {
    PX[i] = PY[i] = PZ[i] = VX[i] = VY[i] = VZ[i] = PB[i] = PG[i] = PW[i] = PA[i] = 0;
  }
  for (int p = 0; p < NPIX; p++) LL[p] = 0;  // and draw() clears it behind itself from then on
  for (int i = 0; i < 4096 * 3; i++) BG[i] = 0;
  for (int y = 0; y < H; y++) {
    XLO[y] = W;
    XHI[y] = -1;
  }
  for (int i = 0; i < 9; i++) Rm[i] = (i % 4 == 0) ? 65536 : 0;
  for (int i = 0; i < 3; i++) Lb[i] = Wb[i] = 0;
  eT = 16629;
  shapeK = -1;
  nP = 0;
  bk = 0;
  bleft = 0;
  bsp = 4096;
  bnext = 0;
  k1V = 0;
  k2V = 8192;
  k3V = 0;
  k4V = 245;
  stepV = 0;
  seed = 1;
  tacc = 0;
  inited = false;
}

static void buildBoulders() {
  int32_t bx[NB], by[NB], bz[NB], br[NB], br2[NB], bh[NB];
  for (int i = 0; i < NB; i++) {
    int32_t x, y, z;
    int64_t r2;
    do {
      x = rndInt(32769) - 16384;
      y = rndInt(32769) - 16384;
      z = rndInt(32769) - 16384;
      r2 = (int64_t)x * x + (int64_t)y * y + (int64_t)z * z;
    } while (r2 <= 16777216 || r2 > 268435456);
    const int64_t len = isqrt64(r2);
    bx[i] = (int32_t)(((int64_t)x * 16384) / len);
    by[i] = (int32_t)(((int64_t)y * 16384) / len);
    bz[i] = (int32_t)(((int64_t)z * 16384) / len);
    const int32_t r1 = rndInt(64);
    const int32_t r2b = rndInt(64);
    const int32_t r3 = rndInt(64);
    br[i] = 2200 + ((r1 * r2b * r3) >> 6);  // chord radius, Q14
    br2[i] = (br[i] * br[i]) >> 14;
    bh[i] = 2458 + rndInt(1639);
  }
  for (int j = 0; j < 64; j++)
    for (int i = 0; i < 64; i++) {
      int32_t u = (2 * i + 1 - 64) * 256;
      int32_t v = (2 * j + 1 - 64) * 256;
      const int32_t z = 16384 - iabs(u) - iabs(v);
      if (z < 0) {
        const int32_t u0 = u;
        u = (16384 - iabs(v)) * (u0 < 0 ? -1 : 1);
        v = (16384 - iabs(u0)) * (v < 0 ? -1 : 1);
      }
      const int64_t len = isqrt64((int64_t)u * u + (int64_t)v * v + (int64_t)z * z);
      const int32_t dx = (int32_t)(((int64_t)u * 16384) / len);
      const int32_t dy = (int32_t)(((int64_t)v * 16384) / len);
      const int32_t dz = (int32_t)(((int64_t)z * 16384) / len);
      int32_t best = 0, bi = -1, bq = 0, bd = 0;
      for (int k = 0; k < NB; k++) {
        const int32_t dot = (dx * bx[k] + dy * by[k] + dz * bz[k]) >> 14;
        const int32_t c2 = 2 * (16384 - dot);
        if (c2 >= br2[k]) continue;
        const int32_t q = (c2 * 4096) / br2[k];
        const int32_t hq = (((((4096 - q) * (4096 - q)) >> 12) * bh[k]) >> 12) * br[k];
        if (hq > best) {
          best = hq;
          bi = k;
          bq = q;
          bd = dot;
        }
      }
      const int o = (j * 64 + i) * 3;
      if (bi < 0) {
        BG[o] = 0;
        BG[o + 1] = 0;
        BG[o + 2] = 0;
        continue;
      }
      // the ground tilts away from the boulder's top: minus the tangent toward its centre, scaled by the slope
      const int32_t gs = (((9011 * bh[bi]) >> 12) * (4096 - bq)) >> 12;
      const int32_t tx = bx[bi] - ((bd * dx) >> 14);
      const int32_t ty = by[bi] - ((bd * dy) >> 14);
      const int32_t tz = bz[bi] - ((bd * dz) >> 14);
      const int32_t t3[3] = {tx, ty, tz};
      for (int c = 0; c < 3; c++) {
        int32_t g = (-((gs * t3[c]) / br[bi])) / 32;
        g = g > 127 ? 127 : g < -127 ? -127 : g;
        BG[o + c] = (int8_t)g;
      }
    }
}

static void readKnobs() {
  k1V = imax(0, imin(4096, PFMath::ifloor(phaseK * 4096.0f)));
  k2V = imax(4096, imin(12288, PFMath::ifloor(elongK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(spinK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(launchK * 4096.0f)));
}

static void shape() {
  if (shapeK == k2V) return;
  shapeK = k2V;
  const int32_t e = (k2V - 4096) >> 1;
  int32_t* a = AX;
  a[0] = 320 - ((32 * e) >> 12);
  a[1] = 288 - ((40 * e) >> 12);
  a[2] = 256 - ((48 * e) >> 12);
  a[3] = 240 - ((32 * e) >> 12);
  a[4] = 224 - ((40 * e) >> 12);
  a[5] = 200 - ((40 * e) >> 12);
  const int64_t m0 = (a[0] * a[1] * a[2]) >> 8;
  const int64_t m1 = (a[3] * a[4] * a[5]) >> 8;
  const int64_t sep = (int64_t)416 * e;
  const int64_t x0 = -((sep * m1) / ((m0 + m1) * 4096));
  const int64_t x1 = (sep * m0) / ((m0 + m1) * 4096);
  OFF[0] = (int32_t)(x0 * 4096);
  OFF[1] = (int32_t)(x1 * 4096);
  MF[0] = (int32_t)((16384 * m0) / (m0 + m1));
  MF[1] = 16384 - MF[0];
  const int64_t ixx = m0 * (a[1] * a[1] + a[2] * a[2]) + m1 * (a[4] * a[4] + a[5] * a[5]);
  const int64_t iyy = m0 * (a[0] * a[0] + a[2] * a[2] + 5 * x0 * x0) + m1 * (a[3] * a[3] + a[5] * a[5] + 5 * x1 * x1);
  const int64_t izz = m0 * (a[0] * a[0] + a[1] * a[1] + 5 * x0 * x0) + m1 * (a[3] * a[3] + a[4] * a[4] + 5 * x1 * x1);
  IT[0] = (int32_t)((ixx * 16384) / iyy);
  IT[1] = 16384;
  IT[2] = (int32_t)((izz * 16384) / iyy);
  for (int k = 0; k < 3; k++) IV[k] = 1073741824 / IT[k];
}

static void spinTarget() {
  const int64_t eL = 268435456 / IT[0];
  const int64_t eS = 268435456 / IT[2];
  const int64_t mid = 16629;
  if (k3V < 0) eT = (int32_t)(mid + fdiv((int64_t)(-k3V) * fdiv((eL - mid) * 7, 8), 4096));
  else eT = (int32_t)(mid - fdiv((int64_t)k3V * fdiv((mid - eS) * 7, 8), 4096));
}

static inline void omega(const int32_t* L, int32_t* w) {
  for (int k = 0; k < 3; k++) w[k] = (int32_t)fl((int64_t)L[k] * IV[k], 16);
}

static void tumble() {
  int32_t LH[3], WH[3];
  int32_t* L = Lb;
  int32_t* w = Wb;
  omega(L, w);
  LH[0] = L[0] + (int32_t)fl((int64_t)L[1] * w[2] - (int64_t)L[2] * w[1], 25);
  LH[1] = L[1] + (int32_t)fl((int64_t)L[2] * w[0] - (int64_t)L[0] * w[2], 25);
  LH[2] = L[2] + (int32_t)fl((int64_t)L[0] * w[1] - (int64_t)L[1] * w[0], 25);
  omega(LH, WH);
  L[0] += (int32_t)fl((int64_t)LH[1] * WH[2] - (int64_t)LH[2] * WH[1], 24);
  L[1] += (int32_t)fl((int64_t)LH[2] * WH[0] - (int64_t)LH[0] * WH[2], 24);
  L[2] += (int32_t)fl((int64_t)LH[0] * WH[1] - (int64_t)LH[1] * WH[0], 24);
  omega(L, w);
  const int64_t s2 = (int64_t)L[0] * L[0] + (int64_t)L[1] * L[1] + (int64_t)L[2] * L[2];
  if (s2 > 0) {
    const int64_t slw = (int64_t)L[0] * w[0] + (int64_t)L[1] * w[1] + (int64_t)L[2] * w[2];
    const int64_t eQ = fdiv(slw * 16384, s2);
    const int64_t de = eQ - eT;
    for (int k = 0; k < 3; k++) {
      const int64_t g = w[k] - fl(eQ * L[k], 14);
      L[k] -= (int32_t)fl(de * g, 17);
    }
  }
  const int64_t s3 = (int64_t)L[0] * L[0] + (int64_t)L[1] * L[1] + (int64_t)L[2] * L[2];
  const int64_t L02 = L0 * L0;
  const int64_t f = fdiv((3 * L02 - s3) * 8192, L02);
  for (int k = 0; k < 3; k++) L[k] = (int32_t)fl((int64_t)L[k] * f, 14);
  omega(L, w);
  int64_t T[9], S[9];
  for (int i = 0; i < 3; i++) {
    const int64_t r0 = Rm[i * 3];
    const int64_t r1 = Rm[i * 3 + 1];
    const int64_t r2 = Rm[i * 3 + 2];
    T[i * 3] = r0 + fl(r1 * w[2] - r2 * w[1], 24);
    T[i * 3 + 1] = r1 + fl(r2 * w[0] - r0 * w[2], 24);
    T[i * 3 + 2] = r2 + fl(r0 * w[1] - r1 * w[0], 24);
  }
  for (int a = 0; a < 3; a++)
    for (int b = 0; b < 3; b++) S[a * 3 + b] = fl(T[a] * T[b] + T[3 + a] * T[3 + b] + T[6 + a] * T[6 + b], 16);
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 3; j++) {
      int64_t v = 0;
      for (int k = 0; k < 3; k++) v += T[i * 3 + k] * ((k == j ? 196608 : 0) - S[k * 3 + j]);
      Rm[i * 3 + j] = (int32_t)fl(v, 17);
    }
}

// the world normal, Q14, and the world point, Q16 LEDs, of direction u on lobe k
static void siteNormal(int k, const int32_t* u) {
  const int32_t ax = AX[k * 3];
  const int32_t ay = AX[k * 3 + 1];
  const int32_t az = AX[k * 3 + 2];
  const int64_t bx = ((ax * u[0]) >> 2) + OFF[k];
  const int64_t by = (ay * u[1]) >> 2;
  const int64_t bz = (az * u[2]) >> 2;
  int64_t nx = ((int64_t)u[0] * 4096) / ax;
  int64_t ny = ((int64_t)u[1] * 4096) / ay;
  int64_t nz = ((int64_t)u[2] * 4096) / az;
  const int64_t nl = isqrt64(nx * nx + ny * ny + nz * nz);
  nx = (nx * 16384) / nl;
  ny = (ny * 16384) / nl;
  nz = (nz * 16384) / nl;
  for (int i = 0; i < 3; i++) {
    SN[i] = (int32_t)fl(Rm[i * 3] * nx + Rm[i * 3 + 1] * ny + Rm[i * 3 + 2] * nz, 16);
    SP[i] = (int32_t)fl(Rm[i * 3] * bx + Rm[i * 3 + 1] * by + Rm[i * 3 + 2] * bz, 16);
  }
}

static int pickSite(int32_t* out) {
  for (int tries = 0; tries < 8; tries++) {
    const int k = rndInt(3) < 2 ? 0 : 1;
    int32_t x, y, z;
    int64_t r2;
    do {
      x = rndInt(32769) - 16384;
      y = rndInt(32769) - 16384;
      z = rndInt(32769) - 16384;
      r2 = (int64_t)x * x + (int64_t)y * y + (int64_t)z * z;
    } while (r2 <= 16777216 || r2 > 268435456);
    const int64_t len = isqrt64(r2);
    out[0] = (int32_t)(((int64_t)x * 16384) / len);
    out[1] = (int32_t)(((int64_t)y * 16384) / len);
    out[2] = (int32_t)(((int64_t)z * 16384) / len);
    siteNormal(k, out);
    if (SN[0] * sxV + SN[1] * syV + SN[2] * szV > 67108864) return k;
  }
  return -1;
}

static void launch(int k, const int32_t* u, int32_t sp, int32_t cone) {
  if (nP >= NP) return;
  siteNormal(k, u);
  const int i = nP++;
  int64_t dx = SN[0] + rndInt(2 * cone + 1) - cone;
  int64_t dy = SN[1] + rndInt(2 * cone + 1) - cone;
  int64_t dz = SN[2] + rndInt(2 * cone + 1) - cone;
  const int64_t dl = imax(1, (int32_t)isqrt64(dx * dx + dy * dy + dz * dz));
  dx = (dx * 16384) / dl;
  dy = (dy * 16384) / dl;
  dz = (dz * 16384) / dl;
  const int32_t x = SP[0] + SN[0] * 4 + (rndInt(129) - 64) * 512;
  const int32_t y = SP[1] + SN[1] * 4 + (rndInt(129) - 64) * 512;
  const int32_t z = SP[2] + SN[2] * 4 + (rndInt(129) - 64) * 512;
  PX[i] = x;
  PY[i] = y;
  PZ[i] = z;
  const int64_t xa = x >> 8, ya = y >> 8, za = z >> 8;
  const int64_t r8 = imax(256, (int32_t)isqrt64(xa * xa + ya * ya + za * za));
  const int64_t ve = isqrt64((2 * MU * 1048576) / r8);
  const int32_t rv = rndInt(1639);
  const int64_t v = fl(fl(ve * sp, 12) * (3277 + rv), 12);
  const int64_t wx = fl((int64_t)Rm[0] * Wb[0] + (int64_t)Rm[1] * Wb[1] + (int64_t)Rm[2] * Wb[2], 16);
  const int64_t wy = fl((int64_t)Rm[3] * Wb[0] + (int64_t)Rm[4] * Wb[1] + (int64_t)Rm[5] * Wb[2], 16);
  const int64_t wz = fl((int64_t)Rm[6] * Wb[0] + (int64_t)Rm[7] * Wb[1] + (int64_t)Rm[8] * Wb[2], 16);
  VX[i] = (int32_t)(fl(v * dx, 14) + fl(wy * z - wz * y, 24));
  VY[i] = (int32_t)(fl(v * dy, 14) + fl(wz * x - wx * z, 24));
  VZ[i] = (int32_t)(fl(v * dz, 14) + fl(wx * y - wy * x, 24));
  const int32_t q1 = rndInt(41);
  const int32_t q2 = rndInt(41);
  const int32_t q3 = rndInt(41);
  PB[i] = 450 + ((q1 * q2 * q3) >> 4);
  PG[i] = rndInt(4096);
  PW[i] = 20 + rndInt(41);
  PA[i] = 0;
}

static void kill(int i) {
  const int j = --nP;
  PX[i] = PX[j];
  PY[i] = PY[j];
  PZ[i] = PZ[j];
  VX[i] = VX[j];
  VY[i] = VY[j];
  VZ[i] = VZ[j];
  PB[i] = PB[j];
  PG[i] = PG[j];
  PW[i] = PW[j];
  PA[i] = PA[j];
}

static void sun() {
  al = 1593 - (853 * k1V) / 4096;
  const int32_t ps = 1400;
  const int32_t sa = SIN[al & 4095];
  sxV = (sa * COS(ps)) >> 14;
  syV = (sa * SIN[ps]) >> 14;
  szV = COS(al);
}

static void lobes() {
  for (int k = 0; k < 2; k++) {
    const int64_t o = OFF[k];
    LC[k * 3] = (int32_t)fl(Rm[0] * o, 16);
    LC[k * 3 + 1] = (int32_t)fl(Rm[3] * o, 16);
    LC[k * 3 + 2] = (int32_t)fl(Rm[6] * o, 16);
    for (int i = 0; i < 3; i++) {
      const int32_t a = AX[k * 3 + i];
      for (int j = 0; j < 3; j++) TM[k * 9 + i * 3 + j] = (int32_t)(((int64_t)Rm[j * 3 + i] * 16) / a);
    }
  }
}

static void step() {
  tumble();
  lobes();
  const int32_t sp = 2950 + (int32_t)fdiv((int64_t)k4V * 2048, 4096);
  bnext--;
  if (bnext <= 0) {
    bnext = 480 + rndInt(1500);
    const int k = pickSite(bu);
    if (k >= 0) {
      bk = k;
      const bool big = rndInt(5) == 0;
      bleft = big ? 220 + rndInt(120) : 70 + rndInt(130);
      bsp = big ? 4710 : 4096;
      const int32_t kick = (int32_t)((L0 * bleft) >> 13);
      for (int c = 0; c < 3; c++) Lb[c] += rndInt(2 * kick + 1) - kick;
    }
  }
  if (bleft > 0) {
    for (int e = 0; e < 5 && bleft > 0; e++, bleft--) launch(bk, bu, (int32_t)fl((int64_t)sp * bsp, 12), 5000);
  }
  if (rndInt(14) == 0) {
    const int k = pickSite(TU);
    if (k >= 0) {
      const int32_t r = rndInt(1639);
      launch(k, TU, (int32_t)fl((int64_t)sp * (2867 + r), 12), 7000);
    }
  }
  for (int i = 0; i < nP;) {
    int32_t x = PX[i];
    int32_t y = PY[i];
    int32_t z = PZ[i];
    int64_t ax = 0, ay = 0, az = 0;
    bool land = false;
    for (int k = 0; k < 2; k++) {
      const int64_t dx = x - LC[k * 3];
      const int64_t dy = y - LC[k * 3 + 1];
      const int64_t dz = z - LC[k * 3 + 2];
      const int32_t ex = (int32_t)(dx >> 10);
      const int32_t ey = (int32_t)(dy >> 10);
      const int32_t ez = (int32_t)(dz >> 10);
      const int32_t r2 = ex * ex + ey * ey + ez * ez;
      int32_t b = r2 >> 15;
      if (b >= NGT) b = NGT - 1;
      const int64_t g0 = GT[b];
      const int64_t g = g0 + fl((GT[b + 1] - g0) * (r2 & 32767), 15);
      const int64_t gk = fl(g * MF[k], 14);
      ax -= fl(dx * gk, 30);
      ay -= fl(dy * gk, 30);
      az -= fl(dz * gk, 30);
      const int32_t am = AX[k * 3] >> 4;
      if (r2 < (am + 1) * (am + 1) * 4096) {
        const int T = k * 9;
        const int64_t ox = fl(TM[T] * dx + TM[T + 1] * dy + TM[T + 2] * dz, 20);
        const int64_t oy = fl(TM[T + 3] * dx + TM[T + 4] * dy + TM[T + 5] * dz, 20);
        const int64_t oz = fl(TM[T + 6] * dx + TM[T + 7] * dy + TM[T + 8] * dz, 20);
        if (ox * ox + oy * oy + oz * oz < 16777216) land = true;
      }
    }
    VX[i] += (int32_t)ax;
    VY[i] += (int32_t)ay;
    VZ[i] += (int32_t)az;
    x += VX[i];
    y += VY[i];
    z += VZ[i];
    PX[i] = x;
    PY[i] = y;
    PZ[i] = z;
    PA[i]++;
    const bool far = iabs(x) > 9830400 || iabs(y) > 9830400 || iabs(z) > 9830400;
    if (land || far || PA[i] > 5400) kill(i);
    else i++;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &phaseK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &elongK, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &spinK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &launchK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  shape();
  spinTarget();
  sun();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    buildBoulders();
    for (int c = 0; c < 3; c++) Lb[c] = rndInt(2 * (int32_t)L0 + 1) - (int32_t)L0;
    Lb[1] += (int32_t)L0;
    const int64_t ll = imax(1, (int32_t)isqrt64((int64_t)Lb[0] * Lb[0] + (int64_t)Lb[1] * Lb[1] + (int64_t)Lb[2] * Lb[2]));
    for (int c = 0; c < 3; c++) Lb[c] = (int32_t)(((int64_t)Lb[c] * L0) / ll);
    bnext = 360 + rndInt(120);
    for (int32_t k = 0; k < PRE; k++) {
      step();
      stepV = (stepV + 1) % 1048576;
    }
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
    stepV = (stepV + 1) % 1048576;
  }
}

static inline void touch(int y, int x0, int x1) {
  if (x0 < XLO[y]) XLO[y] = (int16_t)x0;
  if (x1 > XHI[y]) XHI[y] = (int16_t)x1;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  lobes();
  const bool twoLobes = k2V > 4300;
  const int nl = twoLobes ? 2 : 1;
  const int32_t sx16 = sxV * 4;
  const int32_t sy16 = syV * 4;
  const int32_t sz16 = szV * 4;
  int y0 = H, y1 = -1;
  for (int k = 0; k < nl; k++) {
    const int T = k * 9;
    for (int i = 0; i < 3; i++) {
      LD[k * 3 + i] = TM[T + i * 3 + 2] >> 4;
      LS[k * 3 + i] = (TM[T + i * 3] * sx16 + TM[T + i * 3 + 1] * sy16 + TM[T + i * 3 + 2] * sz16) >> 20;
    }
    const int32_t dx = LD[k * 3];
    const int32_t dy = LD[k * 3 + 1];
    const int32_t dz = LD[k * 3 + 2];
    LA[k] = dx * dx + dy * dy + dz * dz;
    LIA[k] = (int64_t)1099511627776LL / LA[k];
    LDS[k] = dx * LS[k * 3] + dy * LS[k * 3 + 1] + dz * LS[k * 3 + 2];
    const int32_t ssx = LS[k * 3];
    const int32_t ssy = LS[k * 3 + 1];
    const int32_t ssz = LS[k * 3 + 2];
    LSS[k] = ssx * ssx + ssy * ssy + ssz * ssz;
    LTH[k] = isqrt64(LSS[k]) * 4064;
    LDG[k] = (int64_t)LA[k] * 9395241;
    LDGS[k] = LDG[k] / 256 > 1 ? LDG[k] / 256 : 1;
    LRS[k] = (int64_t)1099511627776LL / (isqrt64(LSS[k]) * 4096 > 1 ? isqrt64(LSS[k]) * 4096 : 1);
    const int64_t cx = LC[k * 3];
    const int64_t cy = LC[k * 3 + 1];
    const int64_t cz = LC[k * 3 + 2];
    for (int i = 0; i < 3; i++) {
      OXw[k * 3 + i] = 2 * TM[T + i * 3];
      OCw[k * 3 + i] = (int32_t)(-2 * fl(TM[T + i * 3] * cx + TM[T + i * 3 + 1] * cy + TM[T + i * 3 + 2] * cz, 16));
    }
    int64_t ex = 0, ey = 0;
    for (int i = 0; i < 3; i++) {
      const int64_t a = AX[k * 3 + i];
      ex += fl((int64_t)Rm[i] * Rm[i], 16) * a * a;
      ey += fl((int64_t)Rm[3 + i] * Rm[3 + i], 16) * a * a;
    }
    const int32_t hw = (int32_t)(isqrt64(ex / 65536) >> 4) + 2;
    const int32_t hh = (int32_t)(isqrt64(ey / 65536) >> 4) + 2;
    const int32_t scx = CXL + (int32_t)fl(cx, 16);
    const int32_t scy = CYL - (int32_t)fl(cy, 16);
    BX0[k] = imax(0, scx - hw);
    BX1[k] = imin(W - 1, scx + hw);
    BY0[k] = imax(0, scy - hh);
    BY1[k] = imin(H - 1, scy + hh);
    if (BY0[k] < y0) y0 = BY0[k];
    if (BY1[k] > y1) y1 = BY1[k];
  }
  const int32_t BI = 3600;
  const int32_t GB = (2200 * PF[al >> 3]) >> 12;
  for (int py = y0; py <= y1; py++) {
    int x0 = W, x1 = -1;
    for (int k = 0; k < nl; k++) {
      if (py < BY0[k] || py > BY1[k]) continue;
      if (BX0[k] < x0) x0 = BX0[k];
      if (BX1[k] > x1) x1 = BX1[k];
    }
    if (x1 < x0) continue;
    const int32_t Yh = 123 - 2 * py;
    for (int k = 0; k < nl; k++) {
      const int T = k * 9;
      for (int i = 0; i < 3; i++) ORw[k * 3 + i] = TM[T + i * 3] * (2 * x0 - 63) + TM[T + i * 3 + 1] * Yh + OCw[k * 3 + i];
    }
    for (int px = x0; px <= x1; px++) {
      int best = -1;
      int32_t bz = -2147483647;
      int64_t bD = 0;
      int64_t glow = 0;
      for (int k = 0; k < nl; k++) {
        if (px < BX0[k] || px > BX1[k] || py < BY0[k] || py > BY1[k]) continue;
        const int32_t ox = ORw[k * 3] >> 5;
        const int32_t oy = ORw[k * 3 + 1] >> 5;
        const int32_t oz = ORw[k * 3 + 2] >> 5;
        const int32_t Bq = ox * LD[k * 3] + oy * LD[k * 3 + 1] + oz * LD[k * 3 + 2];
        const int32_t Cq = ox * ox + oy * oy + oz * oz - 16777216;
        const int64_t D = (int64_t)Bq * Bq - (int64_t)LA[k] * Cq;
        if (D < 0) {
          if (-D < LDG[k]) {
            const int64_t gi = (-D) / LDGS[k];
            const int64_t zc = -fl((int64_t)Bq * LIA[k], 32);
            const int64_t sc = (int64_t)ox * LS[k * 3] + (int64_t)oy * LS[k * 3 + 1] + (int64_t)oz * LS[k * 3 + 2] +
                               ((zc * (LDS[k] >> 2)) >> 6);
            if (sc > 0) glow += fl((int64_t)GL[gi > 255 ? 255 : gi] * fl(sc * LRS[k], 28), 12);
          }
          continue;
        }
        const int64_t sd = fsqrt(D);
        const int32_t z8 = (int32_t)fl((sd - Bq) * LIA[k], 32);
        if (z8 > bz) {
          bz = z8;
          best = k;
          bD = sd;
        }
      }
      if (best < 0 && glow > 0) {
        const int64_t g = (glow * GB) >> 12;
        if (g > 0) LL[py * W + px] = (int32_t)g;
      }
      if (best >= 0) {
        const int k = best;
        const int32_t ox = ORw[k * 3] >> 5;
        const int32_t oy = ORw[k * 3 + 1] >> 5;
        const int32_t oz = ORw[k * 3 + 2] >> 5;
        int64_t mu = bD;
        int64_t m0 = (int64_t)ox * LS[k * 3] + (int64_t)oy * LS[k * 3 + 1] + (int64_t)oz * LS[k * 3 + 2] +
                     ((bz * (LDS[k] >> 2)) >> 6);
        if (m0 + LTH[k] > 0) {
          int32_t hx = ox + ((bz * LD[k * 3]) >> 8);
          const int32_t hy = oy + ((bz * LD[k * 3 + 1]) >> 8);
          int32_t hz = oz + ((bz * LD[k * 3 + 2]) >> 8);
          if (k == 1) {
            hx = -hx;
            hz = -hz;
          }
          const int32_t l1 = iabs(hx) + iabs(hy) + iabs(hz);
          const int32_t rl = RL1[imin(511, l1 >> 4)];
          int32_t u = (hx * rl) >> 12;
          int32_t v = (hy * rl) >> 12;
          if (hz < 0) {
            const int32_t u0 = u;
            u = u0 < 0 ? -(4096 - iabs(v)) : 4096 - iabs(v);
            v = v < 0 ? -(4096 - iabs(u0)) : 4096 - iabs(u0);
          }
          int32_t iu = (u + 4096) >> 7;
          int32_t iv = (v + 4096) >> 7;
          iu = iu < 0 ? 0 : iu > 63 ? 63 : iu;
          iv = iv < 0 ? 0 : iv > 63 ? 63 : iv;
          const int o = (iv * 64 + iu) * 3;
          int32_t gx = BG[o] * 32;
          const int32_t gy = BG[o + 1] * 32;
          int32_t gz = BG[o + 2] * 32;
          if (k == 1) {
            gx = -gx;
            gz = -gz;
          }
          m0 += gx * LS[k * 3] + gy * LS[k * 3 + 1] + gz * LS[k * 3 + 2];
          mu += gx * LD[k * 3] + gy * LD[k * 3 + 1] + gz * LD[k * 3 + 2];
          if (mu < 1) mu = 1;
          if (m0 > 0 && nl == 2) {
            const int j = 1 - k;
            const int32_t qx = (ORw[j * 3] >> 5) + ((bz * LD[j * 3]) >> 8);
            const int32_t qy = (ORw[j * 3 + 1] >> 5) + ((bz * LD[j * 3 + 1]) >> 8);
            const int32_t qz = (ORw[j * 3 + 2] >> 5) + ((bz * LD[j * 3 + 2]) >> 8);
            const int64_t tau = (int64_t)qx * LS[j * 3] + (int64_t)qy * LS[j * 3 + 1] + (int64_t)qz * LS[j * 3 + 2];
            if (tau < 0) {
              const int64_t cj = (int64_t)qx * qx + (int64_t)qy * qy + (int64_t)qz * qz - 16777216;
              if (cj <= 0 || tau * tau >= (int64_t)LSS[j] * cj) m0 = 0;
            }
          }
          if (m0 > 0 && m0 + mu >= 1024) {
            const int64_t tot = m0 + mu;
            const int sh = blen(tot) - 10;
            const int64_t r10 = ((m0 >> sh) * RCP[(tot >> sh) - 512]) / 1024;
            LL[py * W + px] = (int32_t)((r10 * BI) >> 10);
          }
        }
      }
      for (int k = 0; k < nl; k++) {
        ORw[k * 3] += OXw[k * 3];
        ORw[k * 3 + 1] += OXw[k * 3 + 1];
        ORw[k * 3 + 2] += OXw[k * 3 + 2];
      }
    }
    touch(py, x0, x1);
  }
  const int32_t pf = PF[al >> 3];
  for (int i = 0; i < nP; i++) {
    const int32_t x = PX[i];
    const int32_t y = PY[i];
    const int32_t z = PZ[i];
    const int32_t X8 = CXL * 8 + (x >> 13);
    const int32_t Y8 = CYL * 8 - (y >> 13);
    const int32_t cx = (X8 >> 3) - 1;
    const int32_t cy = (Y8 >> 3) - 1;
    if (cx < -2 || cx > W || cy < -2 || cy > H) continue;
    bool dark = false;
    for (int k = 0; k < nl && !dark; k++) {
      const int T = k * 9;
      const int64_t dx = x - LC[k * 3];
      const int64_t dy = y - LC[k * 3 + 1];
      const int64_t dz = z - LC[k * 3 + 2];
      const int64_t ox = fl(TM[T] * dx + TM[T + 1] * dy + TM[T + 2] * dz, 20);
      const int64_t oy = fl(TM[T + 3] * dx + TM[T + 4] * dy + TM[T + 5] * dz, 20);
      const int64_t oz = fl(TM[T + 6] * dx + TM[T + 7] * dy + TM[T + 8] * dz, 20);
      const int64_t c = ox * ox + oy * oy + oz * oz - 16777216;
      if (c <= 0) {
        dark = true;
        break;
      }
      const int64_t tv = ox * LD[k * 3] + oy * LD[k * 3 + 1] + oz * LD[k * 3 + 2];
      if (tv < 0 && tv * tv >= (int64_t)LA[k] * c) dark = true;
      const int64_t ts = ox * LS[k * 3] + oy * LS[k * 3 + 1] + oz * LS[k * 3 + 2];
      if (ts < 0 && ts * ts >= (int64_t)LSS[k] * c) dark = true;
    }
    if (dark) continue;
    const int32_t tw = 3072 + (SIN[(PG[i] + PW[i] * stepV) & 4095] >> 4);
    const int32_t l = (((PB[i] * pf) >> 12) * tw) >> 12;
    const uint8_t* kw = KW + ((Y8 & 7) * 8 + (X8 & 7)) * 9;
    for (int j = 0; j < 3; j++) {
      const int yy = cy + j;
      if (yy < 0 || yy >= H) continue;
      int lo = W, hi = -1;
      for (int ii = 0; ii < 3; ii++) {
        const int xx = cx + ii;
        if (xx < 0 || xx >= W) continue;
        const int32_t wgt = kw[j * 3 + ii];
        if (wgt == 0) continue;
        LL[yy * W + xx] += (l * wgt) >> 8;
        if (xx < lo) lo = xx;
        hi = xx;
      }
      if (hi >= lo) touch(yy, lo, hi);
    }
  }
  for (int y = 0; y < H; y++) {
    const int a = XLO[y];
    const int b = XHI[y];
    if (b < a) continue;
    for (int x = a; x <= b; x++) {
      const int p = y * W + x;
      const int32_t v = LL[p];
      if (v <= 0) continue;
      LL[p] = 0;
      const int32_t t = TONE[v > 4095 ? 4095 : v];
      if (t < 6) continue;
      PFCanvas::setPixel(x, y, (uint8_t)((RR[t] * t) >> 8), (uint8_t)((RG[t] * t) >> 8), (uint8_t)((RB[t] * t) >> 8));
    }
    XLO[y] = W;
    XHI[y] = -1;
  }
  PFCanvas::present();
}
}  // namespace Lofted
