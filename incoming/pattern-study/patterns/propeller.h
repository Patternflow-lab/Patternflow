// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Propeller
// Author:  patternflow-lab
// Lineage: original, pattern round 465; the magnetic propeller of AE Aquarii, a white dwarf turning every 33 seconds that flings its companion's gas out of the binary instead of taking it in (Wynn, King and Horne, 1997), the gas as diamagnetic blobs dragged by the field (King, 1993), and the Roche potential of a binary (Edouard Roche, 1849), all from memory
// Twin:    incoming/pattern-study/patterns/propeller.js (the JavaScript is the source of truth)
//
// The device's copy of Propeller, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step moves each blob of gas once through the turning binary: the
// pull of each star comes from a table of mu / r^3 by r^2, 32 steps an
// octave, read with one count of leading zeros and one interpolation, so no
// square root or division runs for gravity. Inside four magnetospheres the
// field's drag adds one division for the poles. Every other step the blobs
// are counted on a 16 x 32 grid of 4 x 4-LED cells: each cell's mass, mean
// velocity and spread, and each blob gives up a share of its velocity against
// the mean; a blob twelve LEDs off the panel is let go there. A frame lays
// each blob on the LEDs as a box two LEDs wide, with no edge test when the box
// is inside the panel, adds the companion's light from a map built when the
// Ratio moves, and sends every LED through one tone table and one colour ramp.
// The blobs (48 KB), the companion's map (64 KB), the light on the LEDs
// (64 KB), the collision grid (20 KB) and the gravity tables (5 KB) are
// allocated once in setup(); the first update runs fifteen seconds of the
// binary. No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Propeller {
const char* NAME = "Propeller";
const char* const KNOB_LABELS[4] = {"Spin", "Field", "Ratio", "Clumps"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 900;     // steps run before the first frame, 15 s
constexpr int NB = 2048;         // blobs of gas
constexpr int32_t WX8 = 36 * 256;  // the white dwarf on the panel, in 256ths of an LED
constexpr int32_t WY8 = 46 * 256;
constexpr int64_t SPA = 10240;     // 256ths of an LED to the separation, 40 LEDs
constexpr int64_t RC = 12740;      // the binary's axis tipped 0.68 radians on the panel, Q14
constexpr int64_t RS = -10302;
constexpr int GCW = 16;  // collision cells of 4x4 LEDs
constexpr int GCH = 32;
constexpr int NG = GCW * GCH;
constexpr uint32_t RWD2 = 52613;     // the white dwarf's radius squared, 0.014 of the separation, Q28
constexpr int32_t BOUND = 43620762;  // a blob 2.6 separations from the white dwarf on either axis is gone

float spinK = 0.0f, fieldK = 2.0f, ratioK = 0.0f, clumpsK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t DR2[1024];
static int32_t OMG[65];
static int32_t RMT[65];
static int32_t QT[65];
static uint8_t TONE[4096];
static uint8_t RR[256];
static uint8_t RG[256];
static uint8_t RB[256];
static uint8_t FL[256];
static uint8_t KW[64 * 9];
static const int32_t KS[8] = {2800, 1980, 1400, 990, 700, 494, 350, 248};

// blobs: place from the white dwarf in Q24 of the separation, velocity Q20, warmth Q16, mass, size class, cell
static int32_t* BX = nullptr;
static int32_t* BY = nullptr;
static int32_t* VX = nullptr;
static int32_t* VY = nullptr;
static int32_t* BT = nullptr;
static uint8_t* BM = nullptr;
static uint8_t* BS = nullptr;
static int16_t* BC = nullptr;
static int32_t* FT1 = nullptr;  // mu / r^3 of the dwarf and the companion by r^2
static int32_t* FT2 = nullptr;
static int32_t* DL = nullptr;   // the companion's light by LED
static int32_t* DC = nullptr;   // and its light times warmth
static int32_t* GM = nullptr;   // collision cells
static int64_t* GX = nullptr;
static int64_t* GY = nullptr;
static int64_t* GQ = nullptr;
static int32_t* GUX = nullptr;
static int32_t* GUY = nullptr;
static int32_t* GRC = nullptr;
static int32_t* LL = nullptr;  // light
static int32_t* LT = nullptr;  // light times warmth

static int32_t nxV = 0;
static int32_t dx0 = 0, dx1 = 0, dy0 = 0, dy1 = 0;
static int32_t qiV = -1, riV = -1, siV = -1;
static int64_t mu1 = 0, mu2 = 0;
static int32_t b1V = 0, rmV = 0;
static int64_t invV = 0;
static int64_t w1V = 0;
static uint32_t psiV = 0, dpsiV = 0;
static int32_t raccV = 0, wobV = 0, wobvV = 0, trainV = 0, trainWaitV = 0, flashV = 0;
static int32_t nV = 0;
static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;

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
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }
// a draw near a bell curve, standard deviation 4096
static inline int32_t gauss() {
  int32_t g = (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g -= 8190;
  return (g * 1773) >> 10;
}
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

static bool ready() {
  return BX && BY && VX && VY && BT && BM && BS && BC && FT1 && FT2 && DL && DC && GM && GX && GY && GQ && GUX && GUY && GRC && LL && LT;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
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
  // the field's grip against (r / rm)^2 in 64ths: 4096 / (1 + (r / rm)^8)
  for (int64_t i = 0; i < 1024; i++) DR2[i] = (int32_t)(68719476736LL / (16777216 + i * i * i * i));
  {
    // the knobs' scales by repeated products in Q16
    int64_t a = 131072;
    int64_t b = 671089;
    int64_t c = 39322;
    const int64_t up3 = 67825;
    const int64_t up14 = 66929;
    const int64_t up22 = 67171;
    int64_t a0 = a;
    int64_t c0 = c;
    for (int k = 0; k < 32; k++) {
      a0 = (a0 * 65536) / up3;
      c0 = (c0 * 65536) / up22;
      OMG[31 - k] = (int32_t)a0;
      QT[31 - k] = (int32_t)c0;
    }
    OMG[32] = (int32_t)a;
    QT[32] = (int32_t)c;
    for (int k = 33; k < 65; k++) {
      a = (a * up3) / 65536;
      c = (c * up22) / 65536;
      OMG[k] = (int32_t)a;
      QT[k] = (int32_t)c;
    }
    RMT[0] = (int32_t)b;
    for (int k = 1; k < 65; k++) {
      b = (b * up14) / 65536;
      RMT[k] = (int32_t)b;
    }
  }
  for (int64_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)((235 * isqrt64((65536 * i) / (i + 150))) / 256);
  {
    static const int16_t st[7][4] = {
        {0, 120, 8, 2}, {40, 190, 30, 6}, {90, 245, 92, 18}, {140, 255, 160, 52}, {190, 255, 220, 140}, {225, 250, 240, 215}, {255, 150, 190, 255},
    };
    for (int k = 0; k < 6; k++) {
      const int32_t a = st[k][0];
      const int32_t b = st[k + 1][0];
      for (int32_t i = a; i <= b; i++) {
        RR[i] = (uint8_t)(st[k][1] + fdiv((int64_t)(st[k + 1][1] - st[k][1]) * (i - a), b - a));
        RG[i] = (uint8_t)(st[k][2] + fdiv((int64_t)(st[k + 1][2] - st[k][2]) * (i - a), b - a));
        RB[i] = (uint8_t)(st[k][3] + fdiv((int64_t)(st[k + 1][3] - st[k][3]) * (i - a), b - a));
      }
    }
  }
  for (int c = 0; c < 256; c++) FL[c] = (uint8_t)((5120 + RR[c] - 1) / RR[c]);
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++)
      for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++) {
          const int ox = imax(0, imin(fx + 16, i * 8 + 8) - imax(fx, i * 8));
          const int oy = imax(0, imin(fy + 16, j * 8 + 8) - imax(fy, j * 8));
          KW[(fy * 8 + fx) * 9 + j * 3 + i] = (uint8_t)((ox * oy * 9) >> 4);
        }
  if (!BX) {
    BX = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
    BY = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
    VX = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
    VY = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
    BT = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
    BM = (uint8_t*)PFMem::alloc(NB);
    BS = (uint8_t*)PFMem::alloc(NB);
    BC = (int16_t*)PFMem::alloc(NB * sizeof(int16_t));
    FT1 = (int32_t*)PFMem::alloc(609 * sizeof(int32_t));
    FT2 = (int32_t*)PFMem::alloc(609 * sizeof(int32_t));
    DL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    DC = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    GM = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    GX = (int64_t*)PFMem::alloc(NG * sizeof(int64_t));
    GY = (int64_t*)PFMem::alloc(NG * sizeof(int64_t));
    GQ = (int64_t*)PFMem::alloc(NG * sizeof(int64_t));
    GUX = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    GUY = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    GRC = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    LL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    LT = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
  }
  if (!ready()) return;
  for (int i = 0; i < NB; i++) {
    BX[i] = BY[i] = VX[i] = VY[i] = BT[i] = 0;
    BM[i] = BS[i] = 0;
    BC[i] = 0;
  }
  for (int i = 0; i < NG; i++) {
    GUX[i] = GUY[i] = GRC[i] = 0;
  }
  nxV = 0;
  qiV = riV = siV = -1;
  psiV = 0;
  raccV = wobV = wobvV = trainV = trainWaitV = flashV = 0;
  nV = 0;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(spinK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(fieldK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(ratioK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(clumpsK * 4096.0f)));
}

// gravity tables: mu / r^3 in Q9 at r^2 = (32 + m) 2^(e - 5) in Q28 for e from 13
static void buildGravity() {
  for (int e = 13; e < 32; e++)
    for (int m = 0; m < 32; m++) {
      const int64_t r2 = (int64_t)(32 + m) << (e - 5);
      const int64_t r3 = r2 * isqrt64(r2);
      const int i = (e - 13) * 32 + m;
      const int64_t a = (mu1 * 34359738368LL) / r3;
      const int64_t b = (mu2 * 34359738368LL) / r3;
      FT1[i] = (int32_t)(a > 2147483647LL ? 2147483647LL : a);
      FT2[i] = (int32_t)(b > 2147483647LL ? 2147483647LL : b);
    }
  FT1[608] = FT1[607];
  FT2[608] = FT2[607];
}

// the effective potential of the turning binary, negated, Q16, at a place from the white dwarf in Q24
static int64_t depth(int64_t X, int64_t Y) {
  const int64_t r1 = isqrt64(X * X + Y * Y);
  const int64_t dX = X - 16777216;
  const int64_t r2 = isqrt64(dX * dX + Y * Y);
  const int64_t cx = X - mu2 * 256;
  return (mu1 * 16777216) / (r1 > 1 ? r1 : 1) + (mu2 * 16777216) / (r2 > 1 ? r2 : 1) + (cx * cx + Y * Y) / 8589934592LL;
}

static void setBinary() {
  const int32_t qi = (k3V + 4096) >> 7;
  const int32_t ri = k2V >> 8;
  const int32_t si = (k1V + 4096) >> 7;
  if (qi == qiV && ri == riV && si == siV) return;
  const bool qChanged = qi != qiV;
  qiV = qi;
  riV = ri;
  siV = si;
  if (qChanged) {
    const int64_t q = QT[qi];
    mu1 = 4294967296LL / (65536 + q);
    mu2 = 65536 - mu1;
    buildGravity();
    // the inner Lagrange point, by bisection between the two stars
    int64_t lo = 1677722;
    int64_t hi = 15099494;
    for (int k = 0; k < 26; k++) {
      const int64_t X = (lo + hi) >> 1;
      const int64_t d2 = 16777216 - X;
      const int64_t f = (mu2 * 16777216) / ((d2 * d2) / 16777216) - (mu1 * 16777216) / ((X * X) / 16777216) + ((X - mu2 * 256) >> 8);
      if (f > 0) hi = X;
      else lo = X;
    }
    b1V = (int32_t)lo;
    // the companion: every LED inside its Roche lobe, lit by how far inside
    const int64_t pl = depth(b1V, 0);
    for (int p = 0; p < NPIX; p++) {
      DL[p] = 0;
      DC[p] = 0;
    }
    dx0 = W;
    dx1 = -1;
    dy0 = H;
    dy1 = -1;
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int64_t sx = x * 256 + 128 - WX8;
        const int64_t sy = y * 256 + 128 - WY8;
        const int64_t X = fdiv((sx * RS - sy * RC) * 16, SPA) * 64;
        const int64_t Y = fdiv((sx * RC + sy * RS) * 16, SPA) * 64;
        if (X < b1V) continue;
        const int64_t dX = X - 16777216;
        if (dX * dX + Y * Y > 101330991615590LL) continue;
        const int64_t d = depth(X, Y) - pl;
        if (d <= 0) continue;
        const int32_t sd = (int32_t)isqrt64(d < 1048575 ? d : 1048575);
        const int32_t l = ((120 + imin(1400, sd * 3)) * 3) / 10;
        DL[y * W + x] = l;
        DC[y * W + x] = l * (12 + imin(30, sd >> 4));
        if (x < dx0) dx0 = x;
        if (x > dx1) dx1 = x;
        if (y < dy0) dy0 = y;
        if (y > dy1) dy1 = y;
      }
  }
  rmV = RMT[ri];
  const int64_t rm16 = rmV >> 8;
  const int64_t rm2 = (rm16 * rm16) / 16;
  invV = 274877906944LL / rm2;
  const int64_t ks = (mu1 * 68719476736LL) / (rm16 * rm16 * rm16);
  const int64_t ok = isqrt64(ks * 1048576);
  w1V = ((OMG[si] * ok) >> 16) - 4096;
  if (w1V < 0) w1V = 0;
  dpsiV = (uint32_t)(20000000 + (OMG[si] - 43690) * 300);
}

// mu / r^3, Q9, from a table, for r^2 in Q28
static inline int64_t pull(const int32_t* t, uint32_t r2s) {
  int e = 31 - __builtin_clz(r2s);
  if (e < 13) e = 13;
  const int sh = e - 13;
  const uint32_t v = r2s >> sh;
  const int m = (v >> 8) & 31;
  const int64_t f = v & 255;
  const int i = sh * 32 + m;
  const int64_t a = t[i];
  return a + (((t[i + 1] - a) * f) >> 8);
}

static void release() {
  int i = -1;
  for (int k = 0; k < 16; k++) {
    const int j = (nxV + k) & (NB - 1);
    if (BM[j] == 0) {
      i = j;
      break;
    }
  }
  if (i < 0) return;
  nxV = (i + 1) & (NB - 1);
  const int32_t spread = k4V + 4096;
  int32_t s = 2 + ((spread * 2) >> 13) + (((rndInt(8) - 4) * spread) >> 13);
  int32_t m = 1;
  if (trainV > 0) {
    trainV--;
    s += 3;
    m = 3;
  }
  if (s < 0) s = 0;
  if (s > 7) s = 7;
  BS[i] = (uint8_t)s;
  BM[i] = (uint8_t)m;
  BX[i] = b1V - 50000;
  BY[i] = ((gauss() * 100) >> 12) * 1000 + wobV * 30;
  VX[i] = -60000 - rndInt(40000);
  VY[i] = (gauss() * 10000) >> 12;
  BT[i] = 0;
}

static inline int32_t toScreenX(int64_t X, int64_t Y) { return WX8 + (int32_t)((((X * RS + Y * RC) >> 14) * SPA) >> 24); }
static inline int32_t toScreenY(int64_t X, int64_t Y) { return WY8 - (int32_t)((((X * RC - Y * RS) >> 14) * SPA) >> 24); }

static void step() {
  wobvV += (gauss() >> 6) - (wobvV >> 6) - (wobV >> 10);
  wobV += wobvV >> 4;
  const int32_t lump = k4V + 4096;
  raccV += imax(0, 65536 + wobV * 2) + (trainV > 0 ? 65536 : 0);
  while (raccV >= 65536) {
    raccV -= 65536;
    release();
  }
  if (trainV <= 0) {
    trainWaitV--;
    if (trainWaitV <= 0) {
      trainV = 30 + (rndInt(60) * (lump + 2048)) / 8192;
      trainWaitV = 300 + (rndInt(1800) * (12288 - lump)) / 8192;
    }
  }
  const bool coll = (nV & 1) == 0;
  if (coll) {
    for (int c = 0; c < NG; c++) {
      GM[c] = 0;
      GX[c] = 0;
      GY[c] = 0;
      GQ[c] = 0;
    }
    for (int i = 0; i < NB; i++) {
      const int32_t m = BM[i];
      if (m == 0) continue;
      const int32_t sx = toScreenX(BX[i], BY[i]);
      const int32_t sy = toScreenY(BX[i], BY[i]);
      if (sx < -3072 || sx > 19456 || sy < -3072 || sy > 35840) {
        BM[i] = 0;
        continue;
      }
      const int32_t cx = sx >> 10;
      const int32_t cy = sy >> 10;
      if (cx < 0 || cy < 0 || cx >= GCW || cy >= GCH) {
        BC[i] = -1;
        continue;
      }
      const int c = cy * GCW + cx;
      BC[i] = (int16_t)c;
      const int64_t ux = VX[i] >> 6;
      const int64_t uy = VY[i] >> 6;
      GM[c] += m;
      GX[c] += m * ux;
      GY[c] += m * uy;
      GQ[c] += m * ((ux * ux + uy * uy) / 256);
    }
    for (int c = 0; c < NG; c++) {
      const int64_t M = GM[c];
      GRC[c] = 0;
      if (M < 3) continue;
      const int64_t mx = fdiv(GX[c], M);
      const int64_t my = fdiv(GY[c], M);
      const int64_t s2 = (GQ[c] * 256) / M - mx * mx - my * my;
      if (s2 <= 0) continue;
      const int64_t sd = isqrt64(s2);
      GUX[c] = (int32_t)mx;
      GUY[c] = (int32_t)my;
      const int64_t rc = (M * sd) / 1024;
      GRC[c] = (int32_t)(rc < 2048 ? rc : 2048);
    }
  }
  psiV += dpsiV;
  const int32_t pa = (int32_t)(psiV >> 20);
  const int64_t pc = COS(pa);
  const int64_t ps = SIN[pa];
  const int32_t lim = 4 * rmV;
  const int64_t xcm = mu2 * 256;
  for (int i = 0; i < NB; i++) {
    const int32_t m = BM[i];
    if (m == 0) continue;
    int32_t X = BX[i];
    int32_t Y = BY[i];
    int32_t vx = VX[i];
    int32_t vy = VY[i];
    int64_t t = BT[i];
    const int c = BC[i];
    if (coll && c >= 0 && GRC[c] > 0) {
      const int64_t rc = GRC[c];
      const int64_t ux = (vx >> 6) - GUX[c];
      const int64_t uy = (vy >> 6) - GUY[c];
      t += (((ux * ux + uy * uy) / 65536) * rc) / 4096 * 2;
      vx -= (int32_t)(((ux * rc) >> 12) * 64);
      vy -= (int32_t)(((uy * rc) >> 12) * 64);
    }
    const int64_t r2 = (int64_t)X * X + (int64_t)Y * Y;
    const int64_t r2q = r2 >> 20;
    const uint32_t r2s = (uint32_t)(r2q < 4294967295LL ? r2q : 4294967295LL);
    if (r2s < RWD2) {
      flashV += m * 8;
      BM[i] = 0;
      continue;
    }
    const int64_t dX = (int64_t)X - 16777216;
    const int64_t d2q = (dX * dX + (int64_t)Y * Y) >> 20;
    const uint32_t d2s = (uint32_t)(d2q < 4294967295LL ? d2q : 4294967295LL);
    if (d2s < 16777216u) {
      BM[i] = 0;
      continue;
    }
    const int64_t f1 = pull(FT1, r2s);
    const int64_t f2 = pull(FT2, d2s);
    const int64_t x4 = X >> 4;
    const int64_t y4 = Y >> 4;
    const int64_t d4 = dX >> 4;
    vx += (int32_t)(-((x4 * f1) >> 18) - ((d4 * f2) >> 18) + ((X - xcm) >> 13) + (vy >> 8));
    vy += (int32_t)(-((y4 * f1) >> 18) - ((y4 * f2) >> 18) + (Y >> 13) - (vx >> 8));
    if (X < lim && X > -lim && Y < lim && Y > -lim) {
      const int64_t di = (int64_t)(((uint64_t)r2s * (uint64_t)invV) >> 32);
      if (di < 1024) {
        const int64_t p = ((int64_t)X * pc + (int64_t)Y * ps) >> 14;
        const int64_t rr = r2 >> 8;
        const int64_t cos2 = (p * p) / (rr > 1 ? rr : 1);
        const int64_t pole = 90 + ((cos2 * 166) >> 8);
        const int64_t kh = (((KS[BS[i]] * (int64_t)DR2[di]) >> 12) * pole) >> 8;
        const int64_t fx = -((w1V * Y) >> 16);
        const int64_t fy = (w1V * X) >> 16;
        const int64_t ux = vx - fx;
        const int64_t uy = vy - fy;
        vx -= (int32_t)((ux * kh) >> 12);
        vy -= (int32_t)((uy * kh) >> 12);
        const int64_t ua = ux >> 8;
        const int64_t ub = uy >> 8;
        const int64_t u2 = (ua * ua + ub * ub) >> 12;
        t += (u2 * kh) >> 12;
      }
    }
    X += vx >> 5;
    Y += vy >> 5;
    if (X > BOUND || X < -BOUND || Y > BOUND || Y < -BOUND) {
      BM[i] = 0;
      continue;
    }
    if (t > 65535) t = 65535;
    t -= t >> 8;
    BX[i] = X;
    BY[i] = Y;
    VX[i] = vx;
    VY[i] = vy;
    BT[i] = (int32_t)t;
  }
  flashV -= flashV >> 4;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &spinK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fieldK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &ratioK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &clumpsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  setBinary();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    trainWaitV = 200;
    for (int32_t k = 0; k < PRE; k++) {
      step();
      nV = (nV + 1) % 262144;
    }
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
    nV = (nV + 1) % 262144;
  }
}

static inline void splat(int32_t X8, int32_t Y8, int32_t l, int32_t c) {
  const int32_t cx = (X8 >> 8) - 1;
  const int32_t cy = (Y8 >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const uint8_t* k = KW + (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  if (cx >= 0 && cx <= W - 3 && cy >= 0 && cy <= H - 3) {
    // all nine inside the panel: no edge to test
    int32_t* pl = LL + cy * W + cx;
    int32_t* pt = LT + cy * W + cx;
    for (int jy = 0; jy < 3; jy++) {
      for (int jx = 0; jx < 3; jx++) {
        const int32_t e = (l * k[jx]) >> 8;
        pl[jx] += e;
        pt[jx] += e * c;
      }
      k += 3;
      pl += W;
      pt += W;
    }
    return;
  }
  for (int jy = 0; jy < 3; jy++) {
    const int32_t y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (int jx = 0; jx < 3; jx++) {
      const int32_t x = cx + jx;
      if (x < 0 || x >= W) continue;
      const int32_t e = (l * k[jy * 3 + jx]) >> 8;
      LL[y * W + x] += e;
      LT[y * W + x] += e * c;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  for (int p = 0; p < NPIX; p++) {
    LL[p] = 0;
    LT[p] = 0;
  }
  // the companion: a dim red star filling its lobe
  for (int32_t y = dy0; y <= dy1; y++)
    for (int32_t x = dx0; x <= dx1; x++) {
      const int p = y * W + x;
      const int32_t l = DL[p];
      if (l == 0) continue;
      LL[p] += l;
      LT[p] += DC[p];
    }
  // the gas
  for (int i = 0; i < NB; i++) {
    const int32_t m = BM[i];
    if (m == 0) continue;
    const int32_t sx = toScreenX(BX[i], BY[i]);
    const int32_t sy = toScreenY(BX[i], BY[i]);
    const int32_t t = BT[i];
    const int32_t l = m * (1800 + (t >> 3));
    const int32_t c = 30 + (int32_t)(((int64_t)t * 225) >> 16);
    splat(sx, sy, l, c);
  }
  // the white dwarf, pulsing as its poles sweep past us
  const int32_t pa = (int32_t)(psiV >> 20);
  const int32_t pul = 1500 + (((COS((pa * 2) & 4095) + 16384) * 5) >> 3) + imin(40000, flashV * 8);
  splat(WX8, WY8, pul, 255);
  for (int p = 0; p < NPIX; p++) {
    const int32_t v = LL[p];
    if (v <= 0) continue;
    const int32_t t0 = TONE[v >= 16380 ? 4095 : v >> 2];
    if (t0 < 8) continue;
    const int32_t q = LT[p] / v;
    const int32_t c = q < 255 ? q : 255;
    const int32_t fl = FL[c];
    if (t0 < (fl >> 1)) continue;
    const int32_t t = t0 < fl ? fl : t0;
    PFCanvas::setPixel(p & 63, p >> 6, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
  }
  PFCanvas::present();
}
}  // namespace Propeller
