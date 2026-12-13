// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Stripped
// Author:  patternflow-lab
// Lineage: original, pattern round 461; ram-pressure stripping (James Gunn and Richard Gott, 1972), the jellyfish galaxies of the GASP survey (Bianca Poggianti and others, 2017) and the star-forming tails of ESO 137-001, all from memory
// Twin:    incoming/pattern-study/patterns/stripped.js (the JavaScript is the source of truth)
//
// The device's copy of Stripped, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step moves 2,048 parcels of gas and the clusters born in them: the
// halo's pull read off one of two tables by the squared distance, the wind's
// drag (three products in the disc, three out of it), a draw from the
// generator, and two additions a coordinate. The 1,024 old stars only turn by
// a step each. A frame lays each old star and each cluster on the four
// nearest LEDs, each parcel of gas on the four nearest cells of a 32 x 64
// grid, then reads each LED's light from its own sum and from four cells of
// that grid, divides once for the warmth where it is lit, and goes through
// one tone table and the warmth ramp. A new Lean turns every parcel through a
// 3 x 3 matrix, once. The parcels (36 KB), the old stars (8 KB) and the
// frame's sums (80 KB) are allocated once in setup(), which also builds every
// table; the first update sets the clouds and runs 30 seconds of wind.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Stripped {
const char* NAME = "Stripped";
const char* const KNOB_LABELS[4] = {"Plunge", "Lean", "Sway", "Boil"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t GX = 32;  // the galaxy's middle on the panel
constexpr int32_t GY = 34;
constexpr int NCL = 64;             // clouds of gas
constexpr int NPC = 32;             // parcels a cloud
constexpr int NG = NCL * NPC;       // gas parcels and the clusters born in them
constexpr int NO = 1024;            // old stars
constexpr int32_t TICK = 33333;     // microseconds a step
constexpr int PRE = 900;            // steps run before the first frame, 30 seconds
constexpr int32_t LIFE = 420;       // steps a young cluster lives, 14 seconds
constexpr int32_t VCQ = 14199;      // the flat rotation speed, 6.5 LEDs a second, in 65536ths of an LED a step
constexpr int32_t VW = 26214;       // the speed the wind drags gas up to, 12 LEDs a second
constexpr int32_t RSTRIP = 23;      // past this many LEDs from the middle a cloud has left the disc
constexpr uint32_t FLOOR = 150;
constexpr int CW = 32;  // the gas glow is laid on a grid of 2 x 2 LED cells
constexpr int CH = 64;
constexpr int32_t VC2 = 49224;  // vc^2 in Q20 LEDs squared a step squared
constexpr int32_t WOLD = 118;   // the old stars' warmth
constexpr int32_t WGAS = 26;    // the gas's
constexpr int32_t LOLD = 210;   // light an old star lays down
constexpr int32_t LGAS = 56;    // and a parcel of gas in the disc, on the coarse grid
constexpr int32_t LTAIL = 104;  // and one stripped out of it, lit by the new stars and the hot gas it mixes with

// where the old stars' radii fall: the quantiles of r e^-r at 0, 1/32, ... 32/32 of 0.95, in 256ths of the scale
static const int16_t QT[33] = {0,   68,  100, 127, 151, 174, 195, 217, 237, 258, 279, 300, 321, 342, 364, 386,  410,
                               433, 458, 484, 512, 541, 571, 604, 640, 678, 721, 769, 824, 888, 967, 1068, 1214};

float plungeK = 0.0f, leanK = 2.0f, swayK = 0.0f, boilK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint16_t GF[1024];
static uint16_t GC[1024];
static int16_t VCR[256];
static uint16_t OMR[256];
static int16_t LY[LIFE];
static uint8_t WY[LIFE];
static uint8_t PR[256];
static uint8_t PG[256];
static uint8_t PB[256];
static uint8_t TONE[4096];

// gas parcels and young clusters: place and speed in 65536ths of an LED (a step), from the galaxy's middle; x to the
// right, y down the panel, z toward you
static int32_t* PX = nullptr;
static int32_t* PY = nullptr;
static int32_t* PZ = nullptr;
static int32_t* VX = nullptr;
static int32_t* VY = nullptr;
static int32_t* VZ = nullptr;
static uint8_t* KD = nullptr;   // how hard the wind takes it, 128ths: a thin parcel more, a dense one less
static int16_t* AGE = nullptr;  // -1 for gas, -2 for a parcel gone; a cluster's age in steps
static int16_t* OUT = nullptr;  // steps since the gas left the disc
// old stars: radius in 256ths of an LED, angle in 65536ths of a turn and its turn a step, height off the disc
static int16_t* OR_ = nullptr;
static uint16_t* OA = nullptr;
static uint16_t* OD = nullptr;
static int16_t* OZ = nullptr;
static uint32_t* LF = nullptr;  // light at each LED
static uint32_t* TF = nullptr;  // and light times warmth
static uint32_t* LC = nullptr;  // the gas glow on the coarse grid
static uint32_t* TC = nullptr;
static int16_t LIVE[NCL];  // parcels of each cloud not yet gone

// the disc's frame in Q14: two axes in it and its normal
static int32_t E1[3], E2[3], NN[3];
static int32_t lkV = -1;  // the Lean the frame was built for
// the wind: its way in Q14, its push now (Q20 of the drag a step), and the slow swings that move them
static int32_t wxV = 0, wyV = 16384, wzV = 0, gamV = 0;
static int32_t ph1 = 0, ph2 = 1365, ph3 = 2730;
static int32_t gust = 0, glen = 0, gamp = 0, gwait = 600;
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
// division rounded down, as the JavaScript's Math.floor does, for a positive divisor
static inline int32_t fdiv(int32_t a, int32_t b) {
  int32_t q = a / b;
  if ((a % b) != 0 && a < 0) q--;
  return q;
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

static bool ready() { return PX && PY && PZ && VX && VY && VZ && KD && AGE && OUT && OR_ && OA && OD && OZ && LF && TF && LC && TC; }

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
  // gravity of a halo with a flat rotation curve and a core of 2 LEDs, vc^2 / (r^2 + 4): the fine table steps a
  // quarter of an LED squared out to 16 LEDs, the coarse one 64 LEDs squared out to 256
  for (int32_t i = 0; i < 1024; i++) {
    GF[i] = (uint16_t)((VC2 * 4) / (i + 16));
    GC[i] = (uint16_t)(VC2 / (64 * i + 4));
  }
  // the circular speed at a radius, by eighths of an LED, and the turn a step there in 65536ths of a turn
  for (int32_t i = 0; i < 256; i++) VCR[i] = (int16_t)((VCQ * i) / isqrt(i * i + 256));
  for (int32_t i = 1; i < 256; i++) OMR[i] = (uint16_t)((VCR[i] * 8 * 10430) / (i * 65536));
  OMR[0] = OMR[1];
  {
    // a young cluster's light and warmth by its age in steps
    int32_t v = 4096;
    for (int32_t a = 0; a < LIFE; a++) {
      const int32_t rise = a < 12 ? ((a + 1) * 4096) / 13 : 4096;
      if (a >= 12) v = v - v / 110;
      const int32_t tail = LIFE - a < 60 ? ((LIFE - a) * 4096) / 60 : 4096;
      LY[a] = (int16_t)((((rise * v) >> 12) * tail) >> 12);
      WY[a] = (uint8_t)(255 - (a * 150) / LIFE);
    }
  }
  {
    // one ramp of the galaxy's own light by warmth: the red of glowing hydrogen, the amber and gold of old stars, the
    // white and blue-white of new ones
    static const int16_t st[7][4] = {
        {0, 255, 30, 64},     {45, 255, 70, 60},    {90, 255, 118, 34},  {125, 255, 176, 80},
        {170, 255, 222, 176}, {215, 228, 234, 255}, {255, 168, 196, 255},
    };
    for (int k = 0; k < 6; k++) {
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
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)(i ? 22 + (i * 226) / (i + 260) : 0);
  if (!PX) {
    PX = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    PY = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    PZ = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    VX = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    VY = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    VZ = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    KD = (uint8_t*)PFMem::alloc(NG);
    AGE = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    OUT = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    OR_ = (int16_t*)PFMem::alloc(NO * sizeof(int16_t));
    OA = (uint16_t*)PFMem::alloc(NO * sizeof(uint16_t));
    OD = (uint16_t*)PFMem::alloc(NO * sizeof(uint16_t));
    OZ = (int16_t*)PFMem::alloc(NO * sizeof(int16_t));
    LF = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
    TF = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
    LC = (uint32_t*)PFMem::alloc(CW * CH * sizeof(uint32_t));
    TC = (uint32_t*)PFMem::alloc(CW * CH * sizeof(uint32_t));
  }
  if (ready()) {
    for (int i = 0; i < W * H; i++) {
      LF[i] = 0;
      TF[i] = 0;
    }
    for (int i = 0; i < CW * CH; i++) {
      LC[i] = 0;
      TC[i] = 0;
    }
  }
  lkV = -1;
  wxV = 0;
  wyV = 16384;
  wzV = 0;
  gamV = 0;
  ph1 = 0;
  ph2 = 1365;
  ph3 = 2730;
  gust = glen = gamp = 0;
  gwait = 600;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(plungeK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(leanK * 4096.0f)));
  k3V = imax(0, imin(4096, PFMath::ifloor(swayK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(boilK * 4096.0f)));
}

// the disc's frame for a Lean: the wind runs down and away at 35 degrees; the disc's normal is turned from straight
// into the wind by the Lean, up to 70 degrees, toward the right and 15 degrees back
static void frame(int32_t k2) {
  const int32_t lam = (k2 * 796) >> 14;
  const int32_t ce = 13421;
  const int32_t se = 9397;
  const int32_t cb = 15826;
  const int32_t sb = -4240;
  const int32_t cl = COS(lam);
  const int32_t sl = SIN[lam];
  const int32_t nx = (sl * cb) >> 14;
  const int32_t ny = ((cl * -ce) >> 14) + ((((sl * sb) >> 14) * -se) >> 14);
  const int32_t nz = ((cl * se) >> 14) + ((((sl * sb) >> 14) * -ce) >> 14);
  const int32_t pn = nx;
  int32_t ax = 16384 - ((pn * nx) >> 14);
  int32_t ay = -((pn * ny) >> 14);
  int32_t az = -((pn * nz) >> 14);
  const int32_t len = isqrt(ax * ax + ay * ay + az * az);
  ax = fdiv(ax * 16384, len);
  ay = fdiv(ay * 16384, len);
  az = fdiv(az * 16384, len);
  NN[0] = nx;
  NN[1] = ny;
  NN[2] = nz;
  E1[0] = ax;
  E1[1] = ay;
  E1[2] = az;
  E2[0] = (ny * az - nz * ay) >> 14;
  E2[1] = (nz * ax - nx * az) >> 14;
  E2[2] = (nx * ay - ny * ax) >> 14;
}

// a 3 x 3 matrix in Q14 times a vector of 65536ths, each sum floored once
static inline void turn3(const int32_t* m, int32_t x, int32_t y, int32_t z, int32_t* o) {
  o[0] = (int32_t)(((int64_t)m[0] * x + (int64_t)m[1] * y + (int64_t)m[2] * z) >> 14);
  o[1] = (int32_t)(((int64_t)m[3] * x + (int64_t)m[4] * y + (int64_t)m[5] * z) >> 14);
  o[2] = (int32_t)(((int64_t)m[6] * x + (int64_t)m[7] * y + (int64_t)m[8] * z) >> 14);
}

// a new Lean turns the disc, and the gas turns with it about the middle, the tails too
static void setLean() {
  const int32_t k2 = k2V;
  if (k2 == lkV) return;
  if (lkV < 0) {
    frame(k2);
    lkV = k2;
    return;
  }
  int32_t o1[3], o2[3], on[3];
  for (int k = 0; k < 3; k++) {
    o1[k] = E1[k];
    o2[k] = E2[k];
    on[k] = NN[k];
  }
  frame(k2);
  lkV = k2;
  int32_t tm[9];
  for (int i = 0; i < 3; i++)
    for (int j = 0; j < 3; j++) tm[i * 3 + j] = (E1[i] * o1[j] + E2[i] * o2[j] + NN[i] * on[j]) >> 14;
  int32_t tv[3];
  for (int i = 0; i < NG; i++) {
    turn3(tm, PX[i], PY[i], PZ[i], tv);
    PX[i] = tv[0];
    PY[i] = tv[1];
    PZ[i] = tv[2];
    turn3(tm, VX[i], VY[i], VZ[i], tv);
    VX[i] = tv[0];
    VY[i] = tv[1];
    VZ[i] = tv[2];
  }
}

// a parcel of a cloud set at radius r0 (256ths of an LED) and angle a0 (65536ths of a turn) in the gas disc, on a
// circular orbit, scattered a little round the cloud's middle
static void parcel(int i, int32_t r0, int32_t a0) {
  int32_t r = r0 + rndInt(257) + rndInt(257) - 256;
  if (r < 160) r = 160;
  const int32_t a = (a0 + rndInt(481) + rndInt(481) - 480) & 65535;
  const int32_t z = rndInt(129) - 64;
  const int32_t ca = COS(a >> 4);
  const int32_t sa = SIN[a >> 4];
  const int32_t v = VCR[imin(255, r >> 5)];
  PX[i] = (((ca * E1[0] + sa * E2[0]) >> 14) * r + NN[0] * z) >> 6;
  PY[i] = (((ca * E1[1] + sa * E2[1]) >> 14) * r + NN[1] * z) >> 6;
  PZ[i] = (((ca * E1[2] + sa * E2[2]) >> 14) * r + NN[2] * z) >> 6;
  VX[i] = (((-sa * E1[0] + ca * E2[0]) >> 14) * v) >> 14;
  VY[i] = (((-sa * E1[1] + ca * E2[1]) >> 14) * v) >> 14;
  VZ[i] = (((-sa * E1[2] + ca * E2[2]) >> 14) * v) >> 14;
  KD[i] = (uint8_t)(77 + rndInt(103));
  AGE[i] = -1;
  OUT[i] = 0;
}

// a cloud comes into the gas disc, even in area from 2.5 to 20 LEDs out, every gone parcel of it at once
static void cloud(int c) {
  const int32_t u = rndInt(4096);
  const int32_t r = isqrt((400 + (u * 25200) / 4096) * 1024);
  const int32_t a = (int32_t)(nextR() & 65535);
  int32_t n = 0;
  for (int i = c * NPC; i < c * NPC + NPC; i++) {
    if (AGE[i] != -2) continue;
    parcel(i, r, a);
    n++;
  }
  LIVE[c] = (int16_t)(LIVE[c] + n);
}

// a parcel is gone: off the panel, boiled away, or a cluster that has burned out
static inline void gone(int i) {
  AGE[i] = -2;
  LIVE[i >> 5]--;
}

static void build() {
  // old stars: an exponential disc 5.6 LEDs long, its radii read off the quantiles of r e^-r, and a bulge
  for (int i = 0; i < NO; i++) {
    int32_t r, z;
    if (i < 128) {
      r = 32 + rndInt(640);
      r += rndInt(128);
      z = rndInt(769) - 384;
    } else {
      const int32_t u = rndInt(4096);
      const int32_t k = u >> 7;
      const int32_t q = QT[k] + (((QT[k + 1] - QT[k]) * (u & 127)) >> 7);
      r = (q * 1434) >> 8;
      if (r < 96) r = 96;
      z = rndInt(193) - 96;
    }
    OR_[i] = (int16_t)r;
    OA[i] = (uint16_t)(nextR() & 65535);
    OD[i] = OMR[imin(255, r >> 5)];
    OZ[i] = (int16_t)z;
  }
  for (int i = 0; i < NG; i++) AGE[i] = -2;
  for (int c = 0; c < NCL; c++) LIVE[c] = 0;
  for (int c = 0; c < NCL; c++) cloud(c);
}

// the wind this step: its way swings with the path, and its push rises and falls with the gas the galaxy meets
static void wind() {
  ph1 = (ph1 + 7) & 65535;
  ph2 = (ph2 + 19) & 65535;
  ph3 = (ph3 + 31) & 65535;
  const int32_t s1 = SIN[ph2 >> 4];
  const int32_t s2 = SIN[ph3 >> 4];
  const int32_t amp = 70 + ((k3V * 400) >> 12);
  const int32_t psi = (((((s1 * 10) >> 4) + ((s2 * 6) >> 4)) >> 4) * amp) >> 10;
  const int32_t ce = 13421;
  const int32_t se = 9397;
  wxV = (SIN[psi & 4095] * ce) >> 14;
  wyV = (COS(psi & 4095) * ce) >> 14;
  wzV = -se;
  const int32_t k = k1V;
  const int32_t f = 4096 + k + ((((k * k) >> 12) * 1843) >> 12);
  int32_t g = (5898 * f) >> 12;
  g = (g * (16384 + ((SIN[ph1 >> 4] * 13) >> 6))) >> 14;
  if (gust > 0) {
    const int32_t a = gust;
    int32_t e;
    if (a < 45) e = (a * 4096) / 45;
    else if (a < 105) e = 4096;
    else e = ((glen - a) * 4096) / (glen - 105);
    g = g + ((((g * gamp) >> 12) * e) >> 12);
    gust++;
    if (gust >= glen) gust = 0;
  } else {
    gwait--;
    if (gwait <= 0) {
      gust = 1;
      glen = 225;
      gamp = 2800 + rndInt(2400);
      gwait = 600 + rndInt(1050);
    }
  }
  gamV = g;
}

// one step of every parcel and cluster, and of the old stars
static void step() {
  wind();
  for (int i = 0; i < NO; i++) OA[i] = (uint16_t)((OA[i] + OD[i]) & 65535);
  const int32_t g = gamV;
  const int32_t wx = wxV;
  const int32_t wy = wyV;
  const int32_t wz = wzV;
  // a cloud in the disc is blown up off it by the stars it has made, about every two thirds of a second
  if ((nextR() & 63) < 3) {
    const int c = rndInt(NCL);
    const int32_t side = NN[0] * wx + NN[1] * wy + NN[2] * wz < 0 ? -1 : 1;
    const int32_t kv = 7000 + rndInt(4000);
    for (int i = c * NPC; i < c * NPC + NPC; i++) {
      if (AGE[i] != -1 || OUT[i] > 0) continue;
      VX[i] += (side * NN[0] * kv) >> 14;
      VY[i] += (side * NN[1] * kv) >> 14;
      VZ[i] += (side * NN[2] * kv) >> 14;
      KD[i] = (uint8_t)imin(255, KD[i] + 64);
    }
  }
  const int32_t tdisk = 4 + (g >> 9);
  const int32_t ttail = 16;
  const int32_t tboil = 33 + ((((k4V * k4V) >> 12) * 1060) >> 12) + ((k4V * 60) >> 12);
  for (int i = 0; i < NG; i++) {
    int32_t a = AGE[i];
    if (a == -2) continue;
    const int32_t x = PX[i];
    const int32_t y = PY[i];
    const int32_t z = PZ[i];
    const int32_t X = x >> 12;
    const int32_t Y = y >> 12;
    const int32_t Z = z >> 12;
    const int32_t r2 = X * X + Y * Y + Z * Z;
    if (r2 >= 16777216) {
      gone(i);
      continue;
    }
    const int32_t gp = r2 < 65536 ? GF[r2 >> 6] : GC[r2 >> 14];
    int32_t ax = -((x * gp) >> 20);
    int32_t ay = -((y * gp) >> 20);
    int32_t az = -((z * gp) >> 20);
    if (a < 0) {
      const int32_t ge = (g * KD[i]) >> 7;
      if (OUT[i] == 0) {
        const int32_t vw = ((VX[i] >> 3) * wx + (VY[i] >> 3) * wy + (VZ[i] >> 3) * wz) >> 11;
        int32_t dv = VW - vw;
        if (dv > 110000) dv = 110000;
        if (dv > 0) {
          const int32_t ar = ((dv >> 3) * ge) >> 17;
          ax += (ar * wx) >> 14;
          ay += (ar * wy) >> 14;
          az += (ar * wz) >> 14;
        }
      } else {
        ax += (((((VW * wx) >> 14) - VX[i]) >> 3) * ge) >> 17;
        ay += (((((VW * wy) >> 14) - VY[i]) >> 3) * ge) >> 17;
        az += (((((VW * wz) >> 14) - VZ[i]) >> 3) * ge) >> 17;
      }
      const int32_t u = (int32_t)(nextR() & 65535);
      if (r2 > RSTRIP * RSTRIP * 256) {
        const int32_t o = OUT[i];
        if (o < 32000) OUT[i] = (int16_t)(o + 1);
        if (u < tboil) {
          gone(i);
          continue;
        }
        if (o > 30 && u >= 65536 - ttail) AGE[i] = 0;
      } else {
        OUT[i] = 0;
        if (u >= 65536 - tdisk) AGE[i] = 0;
      }
    } else {
      a++;
      if (a >= LIFE) {
        gone(i);
        continue;
      }
      AGE[i] = (int16_t)a;
    }
    const int32_t nvx = VX[i] + ax;
    const int32_t nvy = VY[i] + ay;
    const int32_t nvz = VZ[i] + az;
    VX[i] = nvx;
    VY[i] = nvy;
    VZ[i] = nvz;
    const int32_t nx = x + nvx;
    const int32_t ny = y + nvy;
    PX[i] = nx;
    PY[i] = ny;
    PZ[i] = z + nvz;
    if (ny > 6291456 || ny < -3145728 || nx > 3145728 || nx < -3145728) gone(i);
  }
  for (int c = 0; c < NCL; c++)
    if (LIVE[c] <= 4) cloud(c);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &plungeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &leanK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &swayK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &boilK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    setLean();
    build();
    // half a minute of wind before the first frame, so the panel opens on grown tails
    for (int k = 0; k < PRE; k++) step();
  }
  setLean();
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// a point of light on the LEDs, its place in 65536ths of an LED on the panel, shared among the four nearest
static inline void dot(int32_t X, int32_t Y, uint32_t l, uint32_t w) {
  const int32_t ix = X >> 16;
  const int32_t iy = Y >> 16;
  if (ix < -1 || iy < -1 || ix >= W || iy >= H) return;
  const uint32_t fx = (uint32_t)((X >> 8) & 255);
  const uint32_t fy = (uint32_t)((Y >> 8) & 255);
  const uint32_t a = (l * (256 - fx)) >> 8;
  const uint32_t b = l - a;
  const uint32_t l00 = (a * (256 - fy)) >> 8;
  const uint32_t l01 = (b * (256 - fy)) >> 8;
  const uint32_t l10 = a - l00;
  const uint32_t l11 = b - l01;
  if (iy >= 0) {
    const int32_t o = iy * W + ix;
    if (ix >= 0) {
      LF[o] += l00;
      TF[o] += l00 * w;
    }
    if (ix + 1 < W) {
      LF[o + 1] += l01;
      TF[o + 1] += l01 * w;
    }
  }
  if (iy + 1 < H) {
    const int32_t o = (iy + 1) * W + ix;
    if (ix >= 0) {
      LF[o] += l10;
      TF[o] += l10 * w;
    }
    if (ix + 1 < W) {
      LF[o + 1] += l11;
      TF[o + 1] += l11 * w;
    }
  }
}
// the same on the coarse grid, whose cells sit at LEDs 2c + 0.5
static inline void glow(int32_t X, int32_t Y, uint32_t l, uint32_t w) {
  const int32_t U = (X - 32768) >> 1;
  const int32_t V = (Y - 32768) >> 1;
  const int32_t ix = U >> 16;
  const int32_t iy = V >> 16;
  if (ix < -1 || iy < -1 || ix >= CW || iy >= CH) return;
  const uint32_t fx = (uint32_t)((U >> 8) & 255);
  const uint32_t fy = (uint32_t)((V >> 8) & 255);
  const uint32_t a = (l * (256 - fx)) >> 8;
  const uint32_t b = l - a;
  const uint32_t l00 = (a * (256 - fy)) >> 8;
  const uint32_t l01 = (b * (256 - fy)) >> 8;
  const uint32_t l10 = a - l00;
  const uint32_t l11 = b - l01;
  if (iy >= 0) {
    const int32_t o = iy * CW + ix;
    if (ix >= 0) {
      LC[o] += l00;
      TC[o] += l00 * w;
    }
    if (ix + 1 < CW) {
      LC[o + 1] += l01;
      TC[o + 1] += l01 * w;
    }
  }
  if (iy + 1 < CH) {
    const int32_t o = (iy + 1) * CW + ix;
    if (ix >= 0) {
      LC[o] += l10;
      TC[o] += l10 * w;
    }
    if (ix + 1 < CW) {
      LC[o + 1] += l11;
      TC[o + 1] += l11 * w;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // the old stars, in the disc's frame, in 1024ths of an LED so each sum of two products stays inside 31 bits
  for (int i = 0; i < NO; i++) {
    const int32_t a = OA[i] >> 4;
    const int32_t r = OR_[i];
    const int32_t c = (COS(a) * r) >> 12;
    const int32_t s = (SIN[a] * r) >> 12;
    const int32_t z = OZ[i] * 4;
    const int32_t X = (GX << 16) + ((((c * E1[0] + s * E2[0]) >> 14) + ((z * NN[0]) >> 14)) * 64);
    const int32_t Y = (GY << 16) + ((((c * E1[1] + s * E2[1]) >> 14) + ((z * NN[1]) >> 14)) * 64);
    dot(X, Y, LOLD, WOLD);
  }
  // the gas glows faintly on the coarse grid; a young cluster is a bright point with a red glow round it
  for (int i = 0; i < NG; i++) {
    const int32_t a = AGE[i];
    if (a == -2) continue;
    const int32_t X = (GX << 16) + PX[i];
    const int32_t Y = (GY << 16) + PY[i];
    if (a < 0) glow(X, Y, OUT[i] > 0 ? LTAIL : LGAS, WGAS);
    else {
      const uint32_t l = (uint32_t)LY[a];
      dot(X, Y, l + (l >> 1), WY[a]);
      glow(X, Y, l >> 4, WGAS);
    }
  }
  for (int32_t y = 0; y < H; y++) {
    // the coarse rows above and below this LED row, and how much of each
    const int32_t cy0 = (y - 1) >> 1;
    const uint32_t wy1 = (y & 1) ? 64 : 192;
    const int32_t r0 = cy0 < 0 ? -1 : cy0 * CW;
    const int32_t r1 = cy0 + 1 >= CH ? -1 : (cy0 + 1) * CW;
    for (int32_t x = 0; x < W; x++) {
      const int32_t cx0 = (x - 1) >> 1;
      const uint32_t wx1 = (x & 1) ? 64 : 192;
      uint32_t lc = 0;
      uint32_t tc = 0;
      if (r0 >= 0) {
        const uint32_t wr = 256 - wy1;
        if (cx0 >= 0) {
          const uint32_t w = (wr * (256 - wx1)) >> 8;
          lc += LC[r0 + cx0] * w;
          tc += TC[r0 + cx0] * w;
        }
        if (cx0 + 1 < CW) {
          const uint32_t w = (wr * wx1) >> 8;
          lc += LC[r0 + cx0 + 1] * w;
          tc += TC[r0 + cx0 + 1] * w;
        }
      }
      if (r1 >= 0) {
        if (cx0 >= 0) {
          const uint32_t w = (wy1 * (256 - wx1)) >> 8;
          lc += LC[r1 + cx0] * w;
          tc += TC[r1 + cx0] * w;
        }
        if (cx0 + 1 < CW) {
          const uint32_t w = (wy1 * wx1) >> 8;
          lc += LC[r1 + cx0 + 1] * w;
          tc += TC[r1 + cx0 + 1] * w;
        }
      }
      const int32_t o = y * W + x;
      const uint32_t ls = LF[o] + (lc >> 8);
      const uint32_t ts = TF[o] + (tc >> 8);
      LF[o] = 0;
      TF[o] = 0;
      if (ls <= FLOOR) continue;
      const int32_t t = imin(255, (int32_t)(ts / ls));
      const int32_t lum = TONE[imin(4095, (int32_t)((ls - FLOOR) >> 1))];
      PFCanvas::setPixel(x, y, (uint8_t)((PR[t] * lum) >> 8), (uint8_t)((PG[t] * lum) >> 8), (uint8_t)((PB[t] * lum) >> 8));
    }
  }
  for (int i = 0; i < CW * CH; i++) {
    LC[i] = 0;
    TC[i] = 0;
  }
  PFCanvas::present();
}
}  // namespace Stripped
