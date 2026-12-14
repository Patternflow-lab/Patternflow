// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wisps
// Author:  patternflow-lab
// Lineage: original, pattern round 466; the inner Crab Nebula as Hubble and Chandra film it, the wisps that leave the termination shock at about half the speed of light (Hester and others, 2002), the jet and torus a magnetised wind makes (Komissarov and Lyubarsky, 2003), the Crab's gamma-ray flares (AGILE and Fermi, 2010), the Doppler boost of a relativistic flow, and the cometary nebulae of fast pulsars such as the Mouse (Gaensler and others, 2004), all from memory
// Twin:    incoming/pattern-study/patterns/wisps.js (the JavaScript is the source of truth)
//
// The device's copy of Wisps, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step moves each particle of shocked wind once outward, its speed from
// a table of (rs / r)^1.5 by radius, and each particle of the jets once along
// the axis with one division for its slowing; the ring's knots, the inner
// knot, the wisps and the jet's wander are a few dozen more operations. A
// frame lays each particle on the panel with a dozen multiplications and one
// Doppler lookup: fresh light as a box two LEDs wide on the LEDs, old light
// between four cells of a 32 x 64 grid that keeps three quarters of its last
// frame. The grid goes back over the LEDs one row at a time, two cells to a
// row and two to an LED, in the same pass as the tone table and the colour
// ramp, and a row with no light of either kind is skipped. The particles
// (39 KB), the light on the LEDs (64 KB), the coarse grid (16 KB) and the
// speed table (4 KB) are allocated once in setup(); the first update runs
// twelve seconds of the wind. No libm call runs, and nothing is allocated
// after setup(). The board estimate is 7.1 ms at the opening and 9.6 ms at
// the dearest knob setting, Power at its top.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Wisps {
const char* NAME = "Wisps";
const char* const KNOB_LABELS[4] = {"Kick", "Tilt", "Power", "Flow"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t TICK = 16667;    // microseconds a step, 60 steps a second
constexpr int32_t PRE = 720;       // steps run before the first frame, 12 s
constexpr int32_t CX8 = 32 * 256;  // the pulsar on the panel, in 256ths of an LED
constexpr int32_t CY8 = 70 * 256;
constexpr int NW = 2048;  // particles of shocked wind
constexpr int NJ = 512;  // particles of the jets
constexpr int NWS = 4;  // sources of wisps, each its own arc at its own time
constexpr int NK = 24;    // knots round the shock ring
constexpr int32_t LEAN = 182;  // the spin axis leans 0.28 radians from the panel's up

float kickK = 0.0f, tiltK = 2.0f, powerK = 0.0f, flowK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t DOP[512];
static int32_t GAM[257];
static uint16_t AGEB[1024];
static uint8_t AGEC[1024];
static uint8_t TONE[4096];
static uint8_t RR[256], RG[256], RB[256], FL[256];
static uint8_t KW[64 * 9];
static uint16_t SHW[128], SHV[128], SHJ[128];

// the state
static int32_t* WR = nullptr;
static int16_t* WA = nullptr;
static int16_t* WZ = nullptr;
static int16_t* WC = nullptr;
static uint16_t* WW = nullptr;
static uint16_t* WG = nullptr;
static uint8_t* WV = nullptr;
static uint8_t* WK = nullptr;
static int32_t* JS = nullptr;
static int8_t* JD = nullptr;
static int16_t* JO1 = nullptr;
static int16_t* JO2 = nullptr;
static uint16_t* JW = nullptr;
static uint16_t* JG = nullptr;
static uint8_t* JV = nullptr;
static int32_t* QT = nullptr;
static int32_t* LL = nullptr;
static int32_t* LT = nullptr;
static int32_t* CL = nullptr;
static int32_t* CT = nullptr;
static int32_t KA[NK], KB[NK], KT[NK];
static int32_t RL[34], RT[34];
static uint8_t CROW[64];  // which rows of the coarse grid hold light
static int32_t YLO = 0, YHI = -1;  // and the rows of LEDs the sharp light reached this frame  // one row of the coarse grid mixed for the LEDs, with an empty cell each end
static int32_t wpV = 0, jpV = 0, qrsV = -1;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t rsV = 33792, betaV = 115, vsV = 805, rxV = 870, fjV = 77, zsV = 2130, kapV = 330, trV = 0, jrV = 0, wscV = 938, wwsV = 1023;
static int32_t tacc8 = 0, jacc8 = 0;
static int32_t WT[NWS], WD[NWS], WCA[NWS], WCH[NWS], WAM[NWS], WZC[NWS];  // the wisp sources
static int32_t ikV = 600, iktV = 600, flV = 0, fwV = 2400;
static int32_t jxV = 0, jyV = 0, jvxV = 0, jvyV = 0, kpV = 0, kqV = 0, kpvV = 288, kqvV = 96;
static int32_t nV = 0;
static uint32_t seed = 1;
static int32_t tacc = 0;
static bool cfill = false;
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
  return WR && WA && WZ && WC && WW && WG && WV && WK && JS && JD && JO1 && JO2 && JW && JG && JV && QT && LL && LT && CL && CT;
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
  // Doppler boost: D^3 by mu, Q8, and 1 / gamma^3 by beta, Q12
  for (int j = 0; j < 512; j++) {
    const int64_t d = 512 - j;
    DOP[j] = (int32_t)(uint32_t)(4294967296LL / (d * d * d));
  }
  for (int i = 0; i <= 256; i++) {
    const int64_t s = 65536 - i * i;
    GAM[i] = (int32_t)((s * isqrt64(s)) >> 12);
  }
  // fading as the electrons cool
  {
    int64_t b = 65535;
    int64_t c = 65535;
    for (int k = 0; k < 1024; k++) {
      AGEB[k] = (uint16_t)b;
      AGEC[k] = (uint8_t)(c >> 8);
      b = (b * 63600) / 65536;
      c = (c * 64572) / 65536;
    }
  }
  for (int i = 0; i < 4096; i++) TONE[i] = (uint8_t)((240 * isqrt64(((int64_t)65536 * i) / (i + 110))) / 256);
  {
    static const int16_t st[7][4] = {
        {0, 70, 10, 90}, {50, 100, 22, 160}, {110, 72, 60, 235}, {170, 50, 120, 255},
        {215, 80, 175, 255}, {245, 165, 225, 255}, {255, 240, 250, 255},
    };
    for (int k = 0; k < 6; k++) {
      const int a = st[k][0];
      const int b = st[k + 1][0];
      for (int i = a; i <= b; i++) {
        RR[i] = (uint8_t)(st[k][1] + fdiv((int64_t)(st[k + 1][1] - st[k][1]) * (i - a), b - a));
        RG[i] = (uint8_t)(st[k][2] + fdiv((int64_t)(st[k + 1][2] - st[k][2]) * (i - a), b - a));
        RB[i] = (uint8_t)(st[k][3] + fdiv((int64_t)(st[k + 1][3] - st[k][3]) * (i - a), b - a));
      }
    }
  }
  for (int c = 0; c < 256; c++) {
    const int m = imax(RR[c], imax(RG[c], RB[c]));
    FL[c] = (uint8_t)((5120 + m - 1) / m);
  }
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++)
      for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++) {
          const int ox = imax(0, imin(fx + 16, i * 8 + 8) - imax(fx, i * 8));
          const int oy = imax(0, imin(fy + 16, j * 8 + 8) - imax(fy, j * 8));
          KW[(fy * 8 + fx) * 9 + j * 3 + i] = (uint8_t)((ox * oy * 9) >> 4);
        }
  for (int g = 0; g < 128; g++) {
    SHW[g] = (uint16_t)(g < 4 ? 256 : g >= 20 ? 0 : ((20 - g) * 256) / 16);
    SHV[g] = (uint16_t)(g < 25 ? 256 : g >= 70 ? 0 : ((70 - g) * 256) / 45);
    SHJ[g] = (uint16_t)(g < 40 ? 256 : g >= 110 ? 0 : ((110 - g) * 256) / 70);
  }
  if (!WR) {
    WR = (int32_t*)PFMem::alloc(NW * sizeof(int32_t));
    WA = (int16_t*)PFMem::alloc(NW * sizeof(int16_t));
    WZ = (int16_t*)PFMem::alloc(NW * sizeof(int16_t));
    WC = (int16_t*)PFMem::alloc(NW * sizeof(int16_t));
    WW = (uint16_t*)PFMem::alloc(NW * sizeof(uint16_t));
    WG = (uint16_t*)PFMem::alloc(NW * sizeof(uint16_t));
    WV = (uint8_t*)PFMem::alloc(NW);
    WK = (uint8_t*)PFMem::alloc(NW);
    JS = (int32_t*)PFMem::alloc(NJ * sizeof(int32_t));
    JD = (int8_t*)PFMem::alloc(NJ);
    JO1 = (int16_t*)PFMem::alloc(NJ * sizeof(int16_t));
    JO2 = (int16_t*)PFMem::alloc(NJ * sizeof(int16_t));
    JW = (uint16_t*)PFMem::alloc(NJ * sizeof(uint16_t));
    JG = (uint16_t*)PFMem::alloc(NJ * sizeof(uint16_t));
    JV = (uint8_t*)PFMem::alloc(NJ);
    QT = (int32_t*)PFMem::alloc(1024 * sizeof(int32_t));
    LL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    LT = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    CL = (int32_t*)PFMem::alloc(2048 * sizeof(int32_t));
    CT = (int32_t*)PFMem::alloc(2048 * sizeof(int32_t));
  }
  if (!ready()) return;
  for (int i = 0; i < NW; i++) {
    WR[i] = 0;
    WA[i] = 0;
    WZ[i] = 0;
    WC[i] = 0;
    WW[i] = 0;
    WG[i] = 0;
    WV[i] = 0;
    WK[i] = 0;
  }
  for (int i = 0; i < NJ; i++) {
    JS[i] = 0;
    JD[i] = 0;
    JO1[i] = 0;
    JO2[i] = 0;
    JW[i] = 0;
    JG[i] = 0;
    JV[i] = 0;
  }
  for (int i = 0; i < 2048; i++) {
    CL[i] = 0;
    CT[i] = 0;
  }
  for (int p = 0; p < NPIX; p++) {
    LL[p] = 0;  // and draw() clears it behind itself from then on
    LT[p] = 0;
  }
  for (int k = 0; k < NK; k++) {
    KA[k] = 0;
    KB[k] = 0;
    KT[k] = 0;
  }
  wpV = 0;
  jpV = 0;
  qrsV = -1;
  tacc8 = 0;
  jacc8 = 0;
  for (int q = 0; q < NWS; q++) {
    WT[q] = 20 + q * 37;
    WD[q] = 0;
    WCA[q] = 0;
    WCH[q] = 0;
    WAM[q] = 0;
    WZC[q] = 0;
  }
  ikV = 600;
  iktV = 600;
  flV = 0;
  fwV = 2400;
  jxV = 0;
  jyV = 0;
  jvxV = 0;
  jvyV = 0;
  kpV = 0;
  kqV = 0;
  kpvV = 288;
  kqvV = 96;
  nV = 0;
  tacc = 0;
  cfill = false;
  inited = false;
}

static void readKnobs() {
  k1V = imax(0, imin(4096, PFMath::ifloor(kickK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(tiltK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(powerK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(flowK * 4096.0f)));
}

// what the knobs make, every step
static void setWind() {
  rsV = (33792 * (4096 + ((k3V * 1229) >> 12))) >> 12;
  betaV = 115 + (k4V >= 0 ? (k4V * 120) >> 12 : (k4V * 108) >> 12);
  vsV = betaV * 7;
  rxV = 870 + (k4V >= 0 ? (k4V * 700) >> 12 : (k4V * 300) >> 12);
  fjV = 77;
  zsV = 2130;
  kapV = 330;
  // the same count of particles at any size of the shock: a bigger nebula spreads the same wind thinner
  trV = (((400 * (256 - fjV)) >> 8) * 36864) / rsV;
  wscV = (rsV * 455) >> 14;
  wwsV = ((256 - fjV) * 1464) >> 8;
  jrV = (512 * fjV) >> 8;
  if (qrsV != rsV) {
    qrsV = rsV;
    for (int i = 0; i < 1024; i++) {
      const int64_t r = (int64_t)i * 256 + 128;
      int64_t q = ((int64_t)rsV * 4096) / r;
      if (q > 4096) q = 4096;
      QT[i] = (int32_t)((q * isqrt64(q * 4096)) >> 12);
    }
  }
}

// a particle of the wind at angle a round the ring, weight w, its height z0 plus a spread of zs over 2^zsh
static void addWind(int32_t a, int32_t w, uint8_t kind, int32_t z0, int zsh) {
  for (int n = 0; n < NW; n++) {
    const int i = wpV;
    wpV = (wpV + 1) % NW;
    if (WR[i] != 0) continue;
    WR[i] = rsV + ((rsV * (rndInt(129) - 64)) >> 11);
    WA[i] = (int16_t)(a & 4095);
    const int32_t z = imax(-15000, imin(15000, z0 + ((gauss() * zsV) >> zsh)));
    WZ[i] = (int16_t)z;  // the sine of its latitude, Q14
    WC[i] = (int16_t)isqrt64(268435456 - z * z);  // and the cosine
    WW[i] = (uint16_t)w;
    WG[i] = 0;
    // a wisp is one wave of compression and keeps together; the steady wind spreads
    WV[i] = (uint8_t)(kind ? 124 + rndInt(9) : 112 + rndInt(33));
    WK[i] = kind;
    return;
  }
}

static void addJet(int32_t side, int32_t w) {
  for (int n = 0; n < NJ; n++) {
    const int i = jpV;
    jpV = (jpV + 1) % NJ;
    if (JS[i] != 0) continue;
    JS[i] = (rsV * 77) >> 8;
    JD[i] = (int8_t)side;
    JO1[i] = (int16_t)((gauss() * 1700) >> 12);
    JO2[i] = (int16_t)((gauss() * 1700) >> 12);
    JW[i] = (uint16_t)w;
    JG[i] = 0;
    JV[i] = (uint8_t)(104 + rndInt(49));
    return;
  }
}

static void step() {
  // wisps: each source now and then bursts the shock's output into one arc of the ring for a few steps. Four
  // of them at their own times keep the torus as bright as a whole while its arcs come and go
  for (int q = 0; q < NWS; q++) {
    if (WD[q] > 0) {
      WD[q]--;
      // spread along the arc a particle to each of wam equal parts, strongest in its middle
      const int32_t wam = WAM[q];
      for (int k = 0; k < wam; k++) {
        const int32_t u = (int32_t)(((int64_t)(2 * k) * 4096 + rndInt(8192)) / (2 * wam)) - 2048;
        const int32_t taper = 4096 - ((u * u) >> 10);
        addWind(WCA[q] + ((u * WCH[q]) >> 11), ((300 + ((1400 * taper) >> 12)) * wwsV) >> 10, 1, WZC[q], 14);
      }
    } else {
      WT[q]--;
      if (WT[q] <= 0) {
        WCA[q] = rndInt(4096);
        WCH[q] = 350 + rndInt(650);
        WD[q] = 6 + rndInt(8);
        WAM[q] = 5 + rndInt(6);
        WT[q] = ((60 + rndInt(180)) * (4096 - ((k3V * 1600) >> 12))) >> 12;
        WZC[q] = (gauss() * zsV) >> 12;  // a wisp keeps to one latitude of the torus
      }
    }
  }
  // the steady wind into the ring
  tacc8 += trV;
  while (tacc8 >= 256) {
    tacc8 -= 256;
    const int32_t a = rndInt(4096);
    addWind(a, ((200 + rndInt(160)) * wscV) >> 10, 0, 0, 12);
  }
  // and into the jets, the one toward us a little busier
  jacc8 += jrV;
  while (jacc8 >= 256) {
    jacc8 -= 256;
    const int32_t side = rndInt(256) < 150 ? 1 : -1;
    addJet(side, 1000 + rndInt(800));
  }
  // the wind runs out, slowing as (rs / r)^1.5
  const int32_t rmax = (rsV * rxV) >> 8;
  for (int i = 0; i < NW; i++) {
    const int32_t r = WR[i];
    if (r == 0) continue;
    const int32_t ix = r >> 8;
    const int32_t g = WG[i] + 1;
    if (ix >= 1024 || r >= rmax || g >= 480) {
      WR[i] = 0;
      continue;
    }
    const int32_t v = (vsV * WV[i] * QT[ix]) >> 19;
    WR[i] = r + (v > 4 ? v : 4);
    WG[i] = (uint16_t)g;
  }
  // the jets run out, slowing past one and a half shock radii
  const int32_t s0 = (rsV * 3) >> 1;
  const int32_t smax = rsV * 6;
  for (int i = 0; i < NJ; i++) {
    const int32_t s = JS[i];
    if (s == 0) continue;
    const int32_t g = JG[i] + 1;
    if (s >= smax || g >= 3000) {
      JS[i] = 0;
      continue;
    }
    const int32_t v = (int32_t)(((int64_t)1434 * JV[i] * (s0 >> 4)) / (((s0 + s) >> 4) * 128));
    JS[i] = s + v;
    JG[i] = (uint16_t)g;
  }
  // the knots on the ring flicker toward new lights
  for (int k = 0; k < NK; k++) {
    if (rndInt(24) == 0) {
      if (rndInt(256) < 70) KT[k] = 700 + rndInt(1400);
      else KT[k] = rndInt(400);
    }
    KB[k] += (KT[k] - KB[k]) >> 3;
    KA[k] = (KA[k] + rndInt(9) - 4 + 65536) & 65535;
  }
  // the inner knot flickers, and now and then flares
  if (rndInt(12) == 0) iktV = 300 + rndInt(900);
  ikV += (iktV - ikV) >> 3;
  flV -= flV >> 7;
  fwV--;
  if (fwV <= 0) {
    fwV = 1800 + rndInt(3600);
    flV = 30000;
    for (int k = 0; k < 12; k++) addJet(1, 6000 + rndInt(4000));
  }
  // the jet's wander: a slow drift on two axes, pulled back toward the axis
  jvxV += ((gauss() * 8) >> 12) - ((jxV + 1024) >> 11);
  jvyV += ((gauss() * 8) >> 12) - ((jyV + 1024) >> 11);
  jvxV -= (jvxV + 128) >> 8;
  jvyV -= (jvyV + 128) >> 8;
  jxV = imax(-4096, imin(4096, jxV + ((jvxV + 16) >> 5)));
  jyV = imax(-4096, imin(4096, jyV + ((jvyV + 16) >> 5)));
  // the kink's phases run at speeds that wander, so its shapes do not come round again
  kpvV = imax(192, imin(384, kpvV + rndInt(9) - 4));
  kqvV = imax(48, imin(160, kqvV + rndInt(9) - 4));
  kpV = (kpV + kpvV) & 65535;
  kqV = (kqV + kqvV) & 65535;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kickK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &tiltK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &powerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &flowK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  setWind();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    for (int k = 0; k < NK; k++) {
      KA[k] = (k * 65536) / NK + rndInt(1024);
      KB[k] = rndInt(600);
      KT[k] = KB[k];
    }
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
  if (cy < YLO) YLO = cy < 0 ? 0 : cy;
  if (cy + 2 > YHI) YHI = cy + 2 >= H ? H - 1 : cy + 2;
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

// a particle on the coarse grid: X8, Y8 in 256ths of an LED, the box two cells wide
static inline void splatC(int32_t X8, int32_t Y8, int32_t l, int32_t c) {
  // the particle between the four cells round it, bilinear: cell cx's middle is at 512 cx + 256
  const int32_t gx = X8 - 256;
  const int32_t gy = Y8 - 256;
  const int32_t cx = gx >> 9;
  const int32_t cy = gy >> 9;
  if (cx < -1 || cx > 31 || cy < -1 || cy > 63) return;
  const int32_t fx = (gx >> 5) & 15;
  const int32_t fy = (gy >> 5) & 15;
  if (cx >= 0 && cx <= 30 && cy >= 0 && cy <= 62) {
    // all four inside the grid
    CROW[cy] = 1;
    CROW[cy + 1] = 1;
    int32_t* pl = CL + cy * 32 + cx;
    int32_t* pt = CT + cy * 32 + cx;
    const int32_t l0 = (l * (16 - fy)) >> 4;
    const int32_t l1 = (l * fy) >> 4;
    const int32_t e00 = (l0 * (16 - fx)) >> 4;
    const int32_t e01 = (l0 * fx) >> 4;
    const int32_t e10 = (l1 * (16 - fx)) >> 4;
    const int32_t e11 = (l1 * fx) >> 4;
    pl[0] += e00;
    pt[0] += e00 * c;
    pl[1] += e01;
    pt[1] += e01 * c;
    pl[32] += e10;
    pt[32] += e10 * c;
    pl[33] += e11;
    pt[33] += e11 * c;
    return;
  }
  for (int j = 0; j < 2; j++) {
    const int32_t y = cy + j;
    if (y < 0 || y >= 64) continue;
    CROW[y] = 1;
    const int32_t ly = (l * (j == 0 ? 16 - fy : fy)) >> 4;
    for (int i = 0; i < 2; i++) {
      const int32_t x = cx + i;
      if (x < 0 || x >= 32) continue;
      const int32_t e = (ly * (i == 0 ? 16 - fx : fx)) >> 4;
      CL[y * 32 + x] += e;
      CT[y * 32 + x] += e * c;
    }
  }
}

// both: the sharp share on the LEDs, the rest on the coarse grid
static inline void put(int32_t X8, int32_t Y8, int32_t l, int32_t c, int32_t sh) {
  const int32_t f = (l * sh) >> 8;
  if (f > 0) splat(X8, Y8, f, c);
  if (l - f > 0) splatC(X8, Y8, l - f, c);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // the coarse grid keeps three quarters of what it held
  for (int y = 0; y < 64; y++) CROW[y] = 0;
  if (cfill) {
    for (int y = 0; y < 64; y++) {
      int32_t any = 0;
      for (int i = y * 32; i < y * 32 + 32; i++) {
        CL[i] -= (CL[i] + 3) >> 2;
        CT[i] -= (CT[i] + 3) >> 2;
        any |= CL[i];
      }
      CROW[y] = any != 0 ? 1 : 0;
    }
  }
  YLO = H;
  YHI = -1;
  // the view: the axis at angle th to us, leaning LEAN on the panel
  const int32_t th = 228 + ((k2V * 773) >> 14);
  const int32_t ct = COS(th);
  const int32_t sn = SIN[th];
  const int32_t cl = COS(LEAN);
  const int32_t sl = SIN[LEAN];
  const int32_t e1x = cl;
  const int32_t e1y = sl;
  const int32_t e2x = (-sl * ct) >> 14;
  const int32_t e2y = (cl * ct) >> 14;
  const int32_t nx = (-sl * sn) >> 14;
  const int32_t ny = (cl * sn) >> 14;
  const int32_t gs = GAM[betaV];
  // a pulsar that moves sits higher, so its tail has room below
  const int32_t cy8 = CY8 - ((k1V * 3584) >> 12);
  // the wind
  for (int i = 0; i < NW; i++) {
    const int32_t r = WR[i];
    if (r == 0) continue;
    const int32_t a = WA[i];
    const int32_t ca = COS(a);
    const int32_t sa = SIN[a];
    const int32_t r8 = r >> 4;
    // on a sphere of radius r: round the axis by the cosine of its latitude, along it by the sine
    const int32_t rc = (r8 * WC[i]) >> 14;
    const int32_t h8 = (r8 * WZ[i]) >> 14;
    const int32_t px = (ca * e1x + sa * e2x) >> 14;
    const int32_t py = (ca * e1y + sa * e2y) >> 14;
    // a moving pulsar's gas squeezes its tail: across the tail the wind closes in as it ages, to 0.4 at full kick
    const int32_t wsq = 4096 - ((k1V * (WG[i] < 256 ? WG[i] : 256) * 154) >> 16);
    const int32_t X8 = CX8 + (((((rc * px) >> 14) + ((h8 * nx) >> 14)) * wsq) >> 12);
    const int32_t wg0 = WG[i];
    const int32_t Y8 = cy8 - ((rc * py) >> 14) - ((h8 * ny) >> 14) + ((((wg0 * wg0) >> 8) * k1V) >> 6);
    const int32_t q = QT[r >> 8];
    const int32_t b = (betaV * q) >> 12;
    const int32_t mu = (-b * ((sa * sn) >> 14)) >> 14;
    const int32_t dop = (DOP[256 + mu] * GAM[b]) >> 12;
    const int32_t g = WG[i] >> 2;
    const int32_t l = ((((int32_t)WW[i] * AGEB[g]) >> 16) * dop) >> 8;
    int32_t c = AGEC[g] + (mu >> 2);
    c = c < 0 ? 0 : c > 255 ? 255 : c;
    put(X8, Y8, l, c, g > 127 ? 0 : WK[i] ? SHV[g] : SHW[g]);
  }
  // the knots on the ring
  const int32_t rs8 = rsV >> 4;
  for (int k = 0; k < NK; k++) {
    const int32_t a = KA[k] >> 4;
    const int32_t ca = COS(a);
    const int32_t sa = SIN[a];
    const int32_t px = (ca * e1x + sa * e2x) >> 14;
    const int32_t py = (ca * e1y + sa * e2y) >> 14;
    const int32_t mu = (-betaV * ((sa * sn) >> 14)) >> 14;
    const int32_t dop = (DOP[256 + mu] * gs) >> 12;
    splat(CX8 + ((rs8 * px) >> 14), cy8 - ((rs8 * py) >> 14), (KB[k] * dop) >> 8, 235);
  }
  // the shock itself, a thin ring brightest on the side that comes toward us
  for (int k = 0; k < 128; k++) {
    const int32_t a = k * 32 + (nV & 31);
    const int32_t ca = COS(a);
    const int32_t sa = SIN[a];
    const int32_t px = (ca * e1x + sa * e2x) >> 14;
    const int32_t py = (ca * e1y + sa * e2y) >> 14;
    const int32_t mu = (-betaV * ((sa * sn) >> 14)) >> 14;
    const int32_t dop = (DOP[256 + mu] * gs) >> 12;
    splat(CX8 + ((rs8 * px) >> 14), cy8 - ((rs8 * py) >> 14), (260 * dop) >> 8, 225);
  }
  // the jets, kinked
  const int32_t mj = (ct * 128) >> 14;
  const int32_t dj1 = (DOP[256 + mj] * GAM[128]) >> 12;
  const int32_t dj2 = (DOP[256 - mj] * GAM[128]) >> 12;
  const int32_t kp = kpV >> 4;
  const int32_t kq2 = kqV >> 4;
  const int32_t kq = 16777216 / (rsV * 3);
  for (int i = 0; i < NJ; i++) {
    const int32_t s = JS[i];
    if (s == 0) continue;
    const int32_t side = JD[i];
    const int32_t ps = (s * kq) >> 12;
    const int32_t ph = (ps - kp + (side > 0 ? 0 : 1700)) & 4095;
    const int32_t ph2 = ((ps * 3) >> 3) - kq2 + (side > 0 ? 0 : 900);
    const int32_t amp = (((((s >> 4) * kapV) >> 12) * (10240 + ((6144 * SIN[ph2 & 4095]) >> 14))) >> 14);
    const int32_t grow = 256 + ((s >> 4) >> 6);
    const int32_t o1 = ((amp * COS(ph)) >> 14) + ((JO1[i] * grow) >> 12) + (((s >> 4) * jxV) >> 14);
    const int32_t o2 = ((amp * SIN[ph]) >> 14) + ((JO2[i] * grow) >> 12) + (((s >> 4) * jyV) >> 14);
    const int32_t s8 = (s >> 4) * side;
    const int32_t X8 = CX8 + ((s8 * nx) >> 14) + ((o1 * e1x) >> 14) + ((o2 * e2x) >> 14);
    const int32_t jg0 = JG[i];
    const int32_t Y8 = ((((jg0 * jg0) >> 8) * k1V) >> 6) + cy8 - ((s8 * ny) >> 14) - ((o1 * e1y) >> 14) - ((o2 * e2y) >> 14);
    const int32_t g = JG[i] >> 2;
    const int32_t l = ((((int32_t)JW[i] * AGEB[g]) >> 16) * (side > 0 ? dj1 : dj2)) >> 8;
    put(X8, Y8, l, AGEC[g], g > 127 ? 0 : SHJ[g]);
  }
  // the inner knot, a short bar across the axis a quarter of the shock out toward the jet
  const int32_t ik8 = (rsV >> 4) >> 2;
  const int32_t kx = CX8 + ((ik8 * nx) >> 14);
  const int32_t ky = cy8 - ((ik8 * ny) >> 14);
  const int32_t il = ikV + flV;
  const int32_t ic = 220 + ((flV >> 9) > 35 ? 35 : flV >> 9);
  splat(kx - (e1x >> 7), ky + (e1y >> 7), il, ic);
  splat(kx + (e1x >> 7), ky - (e1y >> 7), il, ic);
  // the pulsar
  splat(CX8, cy8, 6000, 255);
  // the first frame fills the grid as if it had been held for long
  if (!cfill) {
    cfill = true;
    for (int i = 0; i < 2048; i++) {
      CL[i] *= 4;
      CT[i] *= 4;
    }
  }
  // the coarse grid back onto the LEDs, each LED from the four cells round it, 3/4 and 1/4 a side
  for (int y = 0; y < H; y++) {
    const int ya = (y - 1) >> 1;
    // a row with no light of either kind is dark
    if (!(ya >= 0 && CROW[ya]) && !(ya + 1 < 64 && CROW[ya + 1]) && (y < YLO || y > YHI)) continue;
    const int32_t wa = (y & 1) ? 3 : 1;  // the weight of cell row ya; row ya + 1 has 4 - wa
    // the two cell rows mixed into one, a cell of nothing at each end
    const int32_t* l0 = ya >= 0 ? CL + ya * 32 : nullptr;
    const int32_t* t0 = ya >= 0 ? CT + ya * 32 : nullptr;
    const int32_t* l1 = ya + 1 < 64 ? CL + (ya + 1) * 32 : nullptr;
    const int32_t* t1 = ya + 1 < 64 ? CT + (ya + 1) * 32 : nullptr;
    for (int cx = 0; cx < 32; cx++) {
      RL[cx + 1] = (l0 ? l0[cx] * wa : 0) + (l1 ? l1[cx] * (4 - wa) : 0);
      RT[cx + 1] = (t0 ? t0[cx] * wa : 0) + (t1 ? t1[cx] * (4 - wa) : 0);
    }
    // then along the row: LED x takes cell (x - 1) >> 1 by 3 or 1 and the next by the rest, and goes through
    // the tone and the ramp at once; the LEDs' light is cleared behind it for the next frame
    int32_t* pl = LL + y * W;
    int32_t* pt = LT + y * W;
    for (int x = 0; x < W; x++) {
      const int i = (x + 1) >> 1;
      const int32_t ua = (x & 1) ? 3 : 1;
      int32_t v = pl[x];
      int32_t tt = pt[x];
      pl[x] = 0;
      pt[x] = 0;
      const int32_t l = RL[i] * ua + RL[i + 1] * (4 - ua);
      if (l != 0) {
        v += l >> 8;
        tt += (RT[i] * ua + RT[i + 1] * (4 - ua)) >> 8;
      }
      if (v <= 0) continue;
      const int32_t t0 = TONE[v >= 16380 ? 4095 : v >> 2];
      if (t0 < 8) continue;
      const int32_t q = tt / v;
      const int32_t c = q < 255 ? q : 255;
      const int32_t fl = FL[c];
      if (t0 < (fl >> 1)) continue;
      const int32_t t = t0 < fl ? fl : t0;
      PFCanvas::setPixel(x, y, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
    }
  }
  PFCanvas::present();
}
}  // namespace Wisps
