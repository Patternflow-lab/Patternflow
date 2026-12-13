// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Apocentre
// Author:  patternflow-lab
// Lineage: original, pattern round 462; the shell galaxies David Malin and David Carter found by unsharp masking (1980) and the phase wrapping of radial debris that Peter Quinn showed makes them (1984), from memory
// Twin:    incoming/pattern-study/patterns/apocentre.js (the JavaScript is the source of truth)
//
// The device's copy of Apocentre, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step adds a fixed turn to the phase of each of 2,048 bundles of
// stars and a smaller one to the way its orbit points, read off one table by
// the bundle's amplitude. A frame gathers the light on a polar grid round the
// core, 64 ways round by 148 half-LED steps out: each bundle reads its
// distance and its way off two tables by its phase, works out how long a
// stretch of its orbit its stars cover, reads its light off three tables and
// lays that stretch on the two nearest ways as four steps up and down. One
// sum outward along each way, with a quarter of each neighbouring way mixed
// in, turns the steps into stretches and takes off the floor into 16 bits,
// and stops at the farthest cell any LED on that way reads. Each LED then
// reads four cells by its angle and distance from one packed table, skips
// the blend when all four are dark, adds the elliptical's core on the rows it
// reaches and goes through one tone table and the ramp. The two phase tables
// are built again when the Swing moves, 4,096 angles and square roots, once.
// The bundles (44 KB), the grid (57 KB), the per-LED tables (96 KB) and the
// phase tables (16 KB) are allocated once in setup(), which also builds every
// table; the first update runs two and a half minutes of small galaxies
// falling in.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Apocentre {
const char* NAME = "Apocentre";
const char* const KNOB_LABELS[4] = {"Tear", "Fan", "Swing", "Nucleus"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t CX8 = 8064;  // the core, at LED 31.5, 63.5, in 256ths of an LED
constexpr int32_t CY8 = 16256;
constexpr int P = 2048;            // bundles of stars torn from the small galaxies
constexpr int32_t TICK = 16667;    // microseconds a step, 60 steps a second
constexpr int32_t PRE = 9000;      // steps run before the first frame, 150 seconds
constexpr int32_t AMAXQ = 960;     // the farthest a bundle turns back, 60 LEDs, in sixteenths of an LED
constexpr int32_t ADW = 1248;      // where a new small galaxy starts its fall, 78 LEDs out
constexpr int NWT = 1280;
constexpr uint32_t QUARTER = 1073741824u;  // a quarter turn of phase
constexpr int32_t GAIN = 3800;
constexpr int NKL = 1700;
constexpr int NA = 64;    // the light is gathered on a polar grid: 64 ways round the core
constexpr int NRB = 148;  // and 148 steps out from it, each half an LED
constexpr int32_t EMAX = (NRB - 2) * 256;

float tearK = 0.0f, fanK = 2.0f, swingK = 0.0f, nucleusK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint16_t ATN[1025];
static uint32_t WT[NWT];
static int16_t LUM[512];
static int16_t DLS[512];
static int16_t DLC[512];
static uint8_t TONE[4096];
// the floor the debris has to rise over, by the step out of the grid, higher near the middle where the elliptical's
// glare would hide it
static int32_t FLR[NRB];
static uint16_t IR[512];
// how far out along each way any LED reads, in cells
static int16_t KN[NA];
static uint8_t PR[256];
static uint8_t PG[256];
static uint8_t PB[256];

static uint16_t* Q_ = nullptr;   // where in the spread of energies a bundle sits, 0 the outermost
static int16_t* U_ = nullptr;    // its way out of the axis, in units of the fan, standard deviation 4096
static uint16_t* AX = nullptr;   // the axis it left along, in 65536ths of a turn
static uint16_t* TP = nullptr;   // the farthest its small galaxy's stars turn back, in sixteenths of an LED
static uint32_t* TH = nullptr;   // its phase on its orbit: the far turning point at 0, the core at a quarter
static int32_t* PS = nullptr;    // how far its orbit has turned, in 2^32 of a turn
static int16_t* S0 = nullptr;    // a little turning of its own, from a small miss
static int32_t* BORN = nullptr;  // the step it was torn off, -1 for none yet
static uint32_t* LF = nullptr;   // the small galaxy's own light at each LED
static int32_t* HOST = nullptr;  // and the elliptical's own small bright core
// each LED's place on the polar grid, packed: the cell in and out of which it reads (14 bits), how far it sits
// toward the next cell out (8 bits) and toward the next way round (8 bits), and whether that next way is the first
static uint32_t* LP = nullptr;
static int32_t HY0 = H, HY1 = -1;  // the rows the core's glow reaches
static int32_t* G = nullptr;      // the debris's light on the polar grid, as steps up and down
static uint16_t* GV = nullptr;    // and the sums less the floor, as the LEDs read them
static uint32_t* KL = nullptr;    // a bundle's light a step out of the grid by the length of its stretch
// for each phase, how far out a bundle stands as a share of its amplitude and how far its way is turned from the
// axis, which the Swing sets; built again when the Swing moves
static uint16_t* RT = nullptr;
static uint16_t* PHI = nullptr;
static int32_t k3t = -1;

static int32_t nxtV = 0;
static int32_t nV = 0;  // steps so far
// the small galaxy now falling, if any: amplitude in sixteenths of an LED, phase, axis, passes so far
static int32_t dlV = 0, dAV = ADW, daxV = 0, passV = 0, waitV = 0;
static int32_t dtpV = AMAXQ, dfanV = 4096, dpsV = 0, dmsV = 4096;  // its size, its cone, its turning and its mass
static uint32_t dthV = 0;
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

// the floor of a square root, exact
static inline int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  const uint32_t u = (uint32_t)n;
  uint32_t x = (uint32_t)1 << ((32 - __builtin_clz(u) + 1) >> 1);
  for (;;) {
    const uint32_t y = (x + u / x) >> 1;
    if (y >= x) return (int32_t)x;
    x = y;
  }
}
// the same for the 64-bit sums the period table needs, in setup only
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

// the angle of a point, in 65536ths of a turn
static int32_t atan2i(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x;
  const int32_t ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ay <= ax ? ATN[(ay * 1024) / ax] : 16384 - ATN[(ax * 1024) / ay];
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

static bool ready() {
  return Q_ && U_ && AX && TP && TH && PS && S0 && BORN && LF && HOST && LP && G && GV && RT && PHI && KL;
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
  {
    // the angle whose tangent is i / 1024, for i up to 1024, in 65536ths of a turn, read off the sine table
    int32_t a = 0;
    for (int32_t i = 0; i <= 1024; i++) {
      while (a < 512 && SIN[a] * 1024 < i * COS(a)) a++;
      ATN[i] = (uint16_t)(a * 16);
    }
  }
  // how far a bundle's phase turns in a step for each amplitude: a radial orbit in a cored logarithmic potential,
  // flat rotation speed 18 LEDs a second and a core of 3 LEDs, so wider orbits take longer and the debris wraps
  for (int64_t a = 0; a < NWT; a++) {
    const int64_t s = isqrt64((501 * a) * (501 * a) + (int64_t)30159 * 30159);
    WT[a] = (uint32_t)((int64_t)2061584302080LL / s);
  }
  for (int32_t i = 0; i < 512; i++) {
    LUM[i] = (int16_t)imin(96 + i * 8, imin(256, imax(77, 320 - ((i * 233) >> 8))));
    const int32_t d = imin(521, 81 + ((i * 978) >> 10));
    DLS[i] = SIN[d];
    DLC[i] = (int16_t)(16384 - COS(d));
  }
  // a bundle's light a step out of the grid by its distance out in eighths of an LED, since round the core it
  // spreads over a width that grows with r
  for (int32_t k = 0; k < 512; k++) {
    const int32_t rc = k * 32 + 16;
    IR[k] = (uint16_t)(16777216 / (rc > 512 ? rc : 512));
  }
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)((255 * i) / (i + 700));
  for (int32_t k = 0; k < NRB; k++) FLR[k] = 1625 + 100000 / (k + 8);
  {
    // one old starlight from grey-brown to pale gold
    static const int16_t st[6][4] = {
        {0, 0, 0, 0}, {30, 44, 32, 20}, {90, 112, 88, 56}, {160, 176, 148, 102}, {220, 208, 192, 150}, {255, 218, 208, 176},
    };
    for (int k = 0; k < 5; k++) {
      const int16_t* a = st[k];
      const int16_t* b = st[k + 1];
      for (int t = a[0]; t <= b[0]; t++) {
        const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
        PR[t] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
        PG[t] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
        PB[t] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
      }
    }
  }
  if (!Q_) {
    Q_ = (uint16_t*)PFMem::alloc(P * sizeof(uint16_t));
    U_ = (int16_t*)PFMem::alloc(P * sizeof(int16_t));
    AX = (uint16_t*)PFMem::alloc(P * sizeof(uint16_t));
    TP = (uint16_t*)PFMem::alloc(P * sizeof(uint16_t));
    TH = (uint32_t*)PFMem::alloc(P * sizeof(uint32_t));
    PS = (int32_t*)PFMem::alloc(P * sizeof(int32_t));
    S0 = (int16_t*)PFMem::alloc(P * sizeof(int16_t));
    BORN = (int32_t*)PFMem::alloc(P * sizeof(int32_t));
    LF = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
    HOST = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
    LP = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
    G = (int32_t*)PFMem::alloc(NA * NRB * sizeof(int32_t));
    GV = (uint16_t*)PFMem::alloc(NA * NRB * sizeof(uint16_t));
    RT = (uint16_t*)PFMem::alloc(4096 * sizeof(uint16_t));
    PHI = (uint16_t*)PFMem::alloc(4096 * sizeof(uint16_t));
    KL = (uint32_t*)PFMem::alloc(NKL * sizeof(uint32_t));
  }
  if (ready()) {
    // by the length of its stretch in sixteenths of an LED: spread over the stretch and dimmed again by it, so the
    // bundles falling through fade and the ones turning back stand out
    for (int32_t j = 0; j < NKL; j++) {
      const int64_t lc = j * 16 + 8;
      KL[j] = (uint32_t)(((int64_t)GAIN * 16777216) / (lc * (lc > 256 ? lc : 256)));
    }
    for (int i = 0; i < P; i++) {
      Q_[i] = 0;
      U_[i] = 0;
      AX[i] = 0;
      TP[i] = AMAXQ;
      TH[i] = 0;
      PS[i] = 0;
      S0[i] = 0;
      BORN[i] = -1;
    }
    // the elliptical's own small bright core
    HY0 = H;
    HY1 = -1;
    for (int a = 0; a < NA; a++) KN[a] = 0;
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int32_t dx = 2 * x - 63;
        const int32_t dy = 2 * y - 127;
        const int32_t r4 = dx * dx + dy * dy;
        const int32_t den = 256 + (r4 * 256) / 25;
        const int32_t o = y * W + x;
        LF[o] = 0;
        HOST[o] = (((5625 * 256) / den) * 256) / den;
        if (HOST[o] > 0) {
          if (y < HY0) HY0 = y;
          if (y > HY1) HY1 = y;
        }
        // its place on the polar grid
        const int32_t pa = atan2i(dy, dx) >> 2;
        int32_t pr = isqrt(r4 * 65536) - 128;
        if (pr < 0) pr = 0;
        LP[o] = (uint32_t)(((pa >> 8) * NRB + (pr >> 8)) | ((pr & 255) << 14) | ((pa & 255) << 22) | (pa >> 8 == 63 ? 1 << 30 : 0));
        // how far out along each way any LED reads; past it the sum is never looked at
        const int16_t k = (int16_t)((pr >> 8) + 2);
        if (k > KN[pa >> 8]) KN[pa >> 8] = k;
        if (k > KN[((pa >> 8) + 1) & 63]) KN[((pa >> 8) + 1) & 63] = k;
      }
  }
  nxtV = 0;
  nV = 0;
  dlV = 0;
  dAV = ADW;
  dthV = 0;
  daxV = 0;
  passV = 0;
  waitV = 0;
  dtpV = AMAXQ;
  dfanV = 4096;
  dpsV = 0;
  dmsV = 4096;
  k3t = -1;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(tearK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(fanK * 4096.0f)));
  k3V = imax(0, imin(4096, PFMath::ifloor(swingK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(nucleusK * 4096.0f)));
}

// the spread of energies, in sixteenths of an LED of amplitude
static inline int32_t spreadOf() { return 416 + ((288 * k1V) >> 12); }

// a burst of bundles torn off as the small galaxy passes the core, leaving along its way with its phase
static void burst(int32_t count) {
  for (int32_t j = 0; j < count; j++) {
    const int32_t i = nxtV;
    nxtV = nxtV + 1 == P ? 0 : nxtV + 1;
    Q_[i] = (uint16_t)(nextR() >> 16);
    U_[i] = (int16_t)((gauss() * dfanV) >> 12);
    S0[i] = (int16_t)(((gauss() * 197) >> 12) + dpsV);
    AX[i] = (uint16_t)daxV;
    TP[i] = (uint16_t)dtpV;
    TH[i] = dthV;
    PS[i] = 0;
    BORN[i] = nV;
  }
}

// a new small galaxy at the far end of an axis within 30 degrees of the panel's long way, from above or below
static void newDwarf() {
  const int32_t side = (nextR() >> 31) ? 16384 : 49152;
  daxV = (side + rndInt(10923) - 5461) & 65535;
  // each small galaxy its own size, its own cone, its own mass, and its own slow turning, a degree or a few each
  // orbit, as debris turns in an elliptical that is not quite round, so no two leave the same shells
  dtpV = AMAXQ - rndInt(193);
  dfanV = 2867 + rndInt(2459);
  dmsV = 2048 + rndInt(4097);
  {
    const int32_t m = 200 + rndInt(500);
    dpsV = (nextR() >> 31) ? m : -m;
  }
  dAV = ADW;
  dthV = 0;
  dlV = 1;
  passV = 0;
  // the next one waits on this one's light: about 33 seconds for an average galaxy, longer after a heavy, small or
  // narrow one, whose shells shine brighter, so the sky holds about the same light from one quarter hour to the next
  const int32_t lt = 3084 + (((AMAXQ - dtpV) * 2885) >> 8);
  const int32_t lf = 4446 - (((dfanV - 2867) * 1255) >> 12);
  waitV = (((((dmsV * lt) >> 12) * lf) >> 12) * 1980) >> 12;
}

// the small galaxy and its heart: one step down its orbit, and a burst at each pass through the core
static void stepDwarf() {
  waitV--;
  if (waitV <= 0) newDwarf();
  if (!dlV) return;
  const uint32_t old = dthV;
  dthV = dthV + WT[dAV];
  if (((old - QUARTER) >> 31) != ((dthV - QUARTER) >> 31)) {
    const int32_t k4 = k4V;
    const int32_t share = passV == 0 ? 1024 - ((614 * k4) >> 12) : (246 * k4) >> 12;
    burst((((P * share) >> 12) * dmsV) >> 12);
    passV++;
    dAV = (dAV * 13107) >> 14;
    if ((passV == 1 && k4 < 205) || passV > 6) dlV = 0;
  }
}

// every bundle one step along its orbit
static void stepBundles() {
  const int32_t S = spreadOf();
  const int32_t RS = (10486 * k3V) >> 12;
  for (int i = 0; i < P; i++) {
    if (BORN[i] < 0) continue;
    const uint32_t w = WT[(int32_t)TP[i] - ((S * (int32_t)Q_[i]) >> 16)];
    TH[i] = TH[i] + w;
    PS[i] = (int32_t)((uint32_t)PS[i] + (uint32_t)((((int32_t)(w >> 8)) * (RS + S0[i])) >> 8));
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tearK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fanK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &swingK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &nucleusK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    // two and a half minutes before the first frame: the small galaxies step by step, and every bundle's phase,
    // which only adds a fixed amount a step while the knobs hold, in one go at the end
    waitV = 1;
    for (int32_t k = 0; k < PRE; k++) {
      stepDwarf();
      nV++;
    }
    const int32_t S = spreadOf();
    const int32_t RS = (10486 * k3V) >> 12;
    for (int i = 0; i < P; i++) {
      if (BORN[i] < 0) continue;
      const uint32_t m = (uint32_t)(PRE - 1 - BORN[i]);
      const uint32_t w = WT[(int32_t)TP[i] - ((S * (int32_t)Q_[i]) >> 16)];
      TH[i] = TH[i] + w * m;
      const int32_t d = (((int32_t)(w >> 8)) * (RS + S0[i])) >> 8;
      PS[i] = (int32_t)((uint32_t)PS[i] + (uint32_t)d * m);
    }
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    stepBundles();
    stepDwarf();
    nV++;
  }
}

// a point of light on the LEDs, its place in 256ths of an LED, shared among the four nearest
static inline void dot(int32_t X, int32_t Y, uint32_t l) {
  const int32_t ix = X >> 8;
  const int32_t iy = Y >> 8;
  if (ix < -1 || iy < -1 || ix >= W || iy >= H) return;
  const uint32_t fx = (uint32_t)(X & 255);
  const uint32_t fy = (uint32_t)(Y & 255);
  const uint32_t a = (l * (256 - fx)) >> 8;
  const uint32_t b = l - a;
  const uint32_t l00 = (a * (256 - fy)) >> 8;
  const uint32_t l01 = (b * (256 - fy)) >> 8;
  const uint32_t l10 = a - l00;
  const uint32_t l11 = b - l01;
  if (iy >= 0) {
    const int32_t o = iy * W + ix;
    if (ix >= 0) LF[o] += l00;
    if (ix + 1 < W) LF[o + 1] += l01;
  }
  if (iy + 1 < H) {
    const int32_t o = (iy + 1) * W + ix;
    if (ix >= 0) LF[o] += l10;
    if (ix + 1 < W) LF[o + 1] += l11;
  }
}

// a stretch of light along one way round the grid, from S to E in 256ths of a step out, as steps up and down that
// the sum outward turns into the stretch
static inline void streak(int32_t base, int32_t q, int32_t is, int32_t fs, int32_t ie, int32_t fe) {
  const int32_t d0 = (q * (256 - fs)) >> 8;
  G[base + is] += d0;
  G[base + is + 1] += q - d0;
  const int32_t e0 = (q * (256 - fe)) >> 8;
  G[base + ie] -= e0;
  G[base + ie + 1] -= q - e0;
}

static void shape() {
  if (k3t == k3V) return;
  k3t = k3V;
  for (int32_t t = 0; t < 4096; t++) {
    const int32_t c = COS(t);
    const int32_t ky = (k3V * SIN[t]) >> 13;
    PHI[t] = (uint16_t)atan2i(ky, c);
    RT[t] = (uint16_t)isqrt(c * c + ky * ky);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  shape();
  for (int i = 0; i < NA * NRB; i++) G[i] = 0;
  const int32_t S = spreadOf();
  const int32_t fanT = 834 + ((1669 * k2V) >> 12);
  for (int i = 0; i < P; i++) {
    if (BORN[i] < 0) continue;
    const int32_t A8 = ((int32_t)TP[i] - ((S * (int32_t)Q_[i]) >> 16)) << 4;
    const int32_t ti = (int32_t)(TH[i] >> 20);
    // the phase runs from the far turning point: the bundle stands A cos out along its axis and b sin across it
    const int32_t r8 = (A8 * (int32_t)RT[ti]) >> 14;
    const int32_t s = SIN[ti];
    const int32_t age = nV - BORN[i];
    const int32_t ai = age >> 6 > 511 ? 511 : age >> 6;
    // the length of road the bundle's stars spread over: long while it falls through, short where it turns back
    const int32_t as = s < 0 ? -s : s;
    const int32_t lr = ((((A8 * as) >> 14) * DLS[ai]) >> 13) + ((A8 * DLC[ai]) >> 14) + 154;
    int32_t S0v = (r8 - lr) * 2;
    if (S0v < 0) S0v = 0;
    if (S0v >= EMAX) continue;
    int32_t E0v = r8 * 2;
    if (E0v > EMAX) E0v = EMAX;
    const int32_t j = lr >> 4 < NKL ? lr >> 4 : NKL - 1;
    const int32_t dens = ((((int32_t)LUM[ai] * (int32_t)KL[j]) >> 13) * (int32_t)IR[r8 >> 5]) >> 11;
    if (dens < 16) continue;
    const int32_t ang = (AX[i] + ((fanT * U_[i]) >> 12) + (PS[i] >> 16) + PHI[ti]) & 65535;
    const int32_t ia = ang >> 10;
    const int32_t fa = (ang >> 2) & 255;
    const int32_t q0 = (dens * (256 - fa)) >> 8;
    streak(ia * NRB, q0, S0v >> 8, S0v & 255, E0v >> 8, E0v & 255);
    streak(((ia + 1) & 63) * NRB, dens - q0, S0v >> 8, S0v & 255, E0v >> 8, E0v & 255);
  }
  // the sum outward along each way, less the floor; each step is shared a quarter to each neighbouring way first,
  // so an arc is not a row of beads
  for (int a = 0; a < NA; a++) {
    const int o0 = a * NRB;
    const int op = ((a + NA - 1) & 63) * NRB;
    const int on = ((a + 1) & 63) * NRB;
    const int kn = KN[a];
    int32_t run = 0;
    for (int k = 0; k < kn; k++) {
      run += (G[op + k] + 2 * G[o0 + k] + G[on + k]) >> 2;
      const int32_t v = run - FLR[k];
      GV[o0 + k] = (uint16_t)(v < 0 ? 0 : v > 65535 ? 65535 : v);
    }
  }
  // the small galaxy on its way in, a soft knot; after its first pass, the heart that the Nucleus keeps
  int32_t ky0 = 1, ky1 = 0;
  if (dlV) {
    const int32_t rd = ((dAV << 4) * COS((int32_t)(dthV >> 20))) >> 14;
    const int32_t ai = daxV >> 4;
    const int32_t X = CX8 + ((rd * COS(ai)) >> 14);
    const int32_t Y = CY8 + ((rd * SIN[ai]) >> 14);
    const int32_t l = passV == 0 ? 3750 : (k4V * 18) >> 6;
    if (l > 0) {
      ky0 = (Y >> 8) - 1;
      ky1 = (Y >> 8) + 2;
      const uint32_t L = (uint32_t)l;
      dot(X, Y, L);
      dot(X - 256, Y, L >> 1);
      dot(X + 256, Y, L >> 1);
      dot(X, Y - 256, L >> 1);
      dot(X, Y + 256, L >> 1);
      dot(X - 256, Y - 256, L >> 2);
      dot(X + 256, Y - 256, L >> 2);
      dot(X - 256, Y + 256, L >> 2);
      dot(X + 256, Y + 256, L >> 2);
    }
  }
  for (int32_t y = 0; y < H; y++) {
    const bool hr = y >= HY0 && y <= HY1;
    const bool kr = y >= ky0 && y <= ky1;
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      const uint32_t p = LP[o];
      const int32_t g0 = (int32_t)(p & 16383);
      const int32_t g1 = g0 + ((p & 1073741824u) ? -63 * NRB : NRB);
      const int32_t c00 = GV[g0];
      const int32_t c01 = GV[g0 + 1];
      const int32_t c10 = GV[g1];
      const int32_t c11 = GV[g1 + 1];
      int32_t v = 0;
      if ((c00 | c01 | c10 | c11) != 0) {
        const int32_t fr = (int32_t)((p >> 14) & 255);
        const int32_t a0 = c00 + (((c01 - c00) * fr) >> 8);
        const int32_t a1 = c10 + (((c11 - c10) * fr) >> 8);
        v = a0 + (((a1 - a0) * (int32_t)((p >> 22) & 255)) >> 8);
      }
      if (hr) v += HOST[o];
      if (kr) {
        v += (int32_t)LF[o];
        LF[o] = 0;
      }
      if (v <= 0) continue;
      const int32_t t = TONE[v >= 16384 ? 4095 : v >> 2];
      if (t == 0) continue;
      PFCanvas::setPixel(x, y, PR[t], PG[t], PB[t]);
    }
  }
  PFCanvas::present();
}
}  // namespace Apocentre
