// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lighthouse Disk
// Author:  patternflow-lab
// Lineage: original, pattern round 468; the puffed-up inner rim that shadows a flared disk (Dullemond, Dominik and Natta, 2001), the moving shadows in scattered light of disks like HD 135344B and the travelling shadows of Hubble's Variable Nebula, the rings and gaps ALMA sees in HL Tau, a dust trap like Oph IRS 48's, light travel time over a scatterer's (r - z) / c, all from memory
// Twin:    incoming/pattern-study/patterns/lighthouse-disk.js (the JavaScript is the source of truth)
//
// The device's copy of Lighthouse Disk, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A grain's place is its starting angle plus its track's turn times the
// step, so a step moves no grain. A step keeps the star's light and the rim's
// turn in rings of 2048 steps, opens a gap or a clump on the rim now and
// then, and every eighth step writes a row of the rim's history: how far the
// rim stood below or above its top at 256 places round it, one byte each. A
// frame goes track by track (a track is a sixteenth of the radius table wide
// and turns as one, so its grains stay in order round it), puts each grain
// through the tilt, works out how many steps ago the light it shows left the
// star, and reads two bytes of that moment's row and one table for how much of
// the light got past. Each grain is written into a list that only the lit
// ones stay in, so the first pass has no branch to guess; the second pass
// lays the lit grains on a half-size grid with four additions. The grid is
// drawn back up with fixed 9 3 3 1 weights between the first and last lit
// cell of each row (the JavaScript goes over every LED and gets the same), and
// the rim's wall and the star go on at full size. The grains (16 KB), the
// rim's history (64 KB), the half grid (8 KB), the light on the LEDs, which
// also holds the list (32 KB), and the star's and the rim's histories (16 KB)
// are allocated once in setup(); the first update runs thirty seconds of the
// rim and the star. No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LighthouseDisk {
const char* NAME = "Lighthouse Disk";
const char* const KNOB_LABELS[4] = {"Lag", "Tilt", "Rim", "Flare"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int HW = 32;  // the dust's light is gathered on a half-size grid and drawn back up smooth
constexpr int HH = 64;
constexpr int32_t TICK = 16667;          // microseconds a step, 60 steps a second
constexpr int32_t PRE = 1800;            // steps run before the first frame, 30 s
constexpr int32_t CX8 = 32 * 256 + 128;  // the star on the panel, the middle of LED (32, 64), in 256ths of an LED
constexpr int32_t CY8 = 64 * 256 + 128;
constexpr int NG = 4000;                 // dust grains
constexpr int NT = 160;                  // tracks they run on, at most
constexpr int NRIM = 96;                 // grains on the rim's lit wall
constexpr int NS = 12;                   // places on the rim where a gap or a clump can stand
constexpr int32_t RAMP = 64;             // steps a gap takes to open or close
constexpr int HL = 2048;                 // steps of the star's light kept, longer than the light's longest road
constexpr int32_t TB = 8;                // steps between two rows of the rim's history
constexpr int NROW = 256;                // rows of the rim's history, 2048 steps
constexpr uint32_t OMQ = 24745;          // the rim's mean turn a step in 2^24ths of a turn, once in 11.3 s
constexpr int32_t RRIM = 410;            // the rim's radius, Q12 of the disk's

float lagK = 0.0f, tiltK = 2.0f, rimK = 0.0f, flareK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t KEP[257];
static int32_t BFLAT[257], BFLR[257], HFLR[257];
static int32_t PH[257];
static int16_t PROF[256];
static int16_t TRANS[256];
static uint8_t TONE[4096];
static uint8_t RR[256], RG[256], RB[256];
static uint8_t KW[64 * 9];
static uint16_t BLOOM[81];

// the rings of dust, Q12 of the disk's radius, and how many grains each holds; the last is the vortex
static const int32_t RINGS[6][3] = {
    {480, 860, 192}, {1140, 1560, 440}, {1860, 2140, 424}, {2700, 3020, 656}, {3300, 3980, 2104}, {2240, 2420, 184},
};

// the state
static int32_t* GP = nullptr;   // a grain: where it was at step 0, 2^24ths of a turn
static int32_t* LO = nullptr;   // the dust's light, half size
static int32_t* LL = nullptr;   // the light on the LEDs
static int32_t* LH = nullptr;   // the star's light, Q12, by step
static int32_t* TH = nullptr;   // the rim's turn by step, 2^24ths of a turn
static uint8_t* RT = nullptr;   // the rim's history: a row every TB steps of its height at 256 places round it
// a place on the rim: the step it opens and the step it starts to close, where it stands and its drift a step, its
// width and its height
static int32_t SB[NS], SD[NS], SP[NS], SV[NS], SW[NS], SA[NS], SF[NS], SQ[NS];
static int32_t RH[256];
// a track, a sixteenth of the Q12 radius wide: its first grain, its radius, Q12, and its turn a step
static int32_t TS[NT + 1], TRK[NT], TW[NT];
static int ntV = 0;
static int32_t BT[257], HT[257], HR[257];
// made again each frame: by a grain's radius, how far its surface stands toward us and to the side and how much it
// leans toward us, and by a height out of the rim's history, how much light gets past
static int32_t ZK[257], XK[257], MK[257];
static int32_t TT[256];
// the first and last lit cell of each half row, and the first and last LED of each row the tone goes over
static int8_t HLO[HH], HHI[HH], XL[H], XH[H];
static int32_t spwV = 0;
static int32_t lvV = 4096, ltV = 4096, ljV = 0, fwV = 0, dwV = 0, dlV = 0, ovV = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245, kfV = -99999;
static int32_t nV = 0;
static uint32_t seed = 1;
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

static bool ready() { return GP && LO && LL && LH && TH && RT; }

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
  // Kepler: a grain's turn a step, (RRIM / r)^1.5 of the rim's
  for (int k = 0; k <= 256; k++) {
    const int64_t v = isqrt64(((int64_t)RRIM * 16777216) / (k * 16 + 8));
    KEP[k] = (int32_t)(((int64_t)OMQ * (((v * v) / 4096) * v / 4096)) / 4096);
  }
  // the light a flat disk and a flared one catch, and how high the flared surface stands
  for (int k = 0; k <= 256; k++) {
    const int64_t r = k * 16 + 8;
    const int64_t q = imin(4096, (int32_t)((614 * 4096) / r));
    const int64_t s = isqrt64(q * 4096);
    BFLAT[k] = (int32_t)((((q * q) / 4096) * s) / 4096);
    BFLR[k] = (int32_t)s;
    const int64_t r4 = isqrt64(isqrt64(r * 4096) * 4096);
    HFLR[k] = (int32_t)((737 * ((r * r4) / 4096)) / 4096);
  }
  // forward scattering, Henyey-Greenstein with g = 0.3, over its value side on
  for (int j = 0; j <= 256; j++) {
    const int64_t mu = j * 32 - 4096;
    const int64_t x = 4096 + 369 - fdiv(2458 * mu, 4096);
    const int64_t x15 = (x * isqrt64(x * 4096)) / 4096;
    PH[j] = (int32_t)((3727 * 4096) / x15);
  }
  {
    const int64_t ph0 = PH[128];
    for (int j = 0; j <= 256; j++) PH[j] = (int32_t)(((int64_t)PH[j] * 4096) / ph0);
  }
  for (int i = 0; i < 256; i++) {
    const int32_t t = (4096 * 4096) / (4096 + i * i);
    PROF[i] = (int16_t)((t * t) >> 12);
  }
  for (int i = 0; i < 256; i++) {
    const int32_t s = imax(0, imin(4096, (int32_t)fdiv((int64_t)(i - 64) * 4096, 128)));
    TRANS[i] = (int16_t)((s * ((s * (12288 - 2 * s)) / 4096)) / 4096);
  }
  for (int i = 0; i < 4096; i++) TONE[i] = (uint8_t)imax(0, (int32_t)((262 * isqrt64(((int64_t)65536 * i) / (i + 400))) / 256) - 14);
  {
    static const int16_t st[5][4] = {
        {0, 120, 140, 255}, {70, 150, 170, 255}, {140, 210, 214, 250}, {200, 255, 240, 214}, {255, 255, 236, 196},
    };
    for (int k = 0; k < 4; k++) {
      const int a = st[k][0];
      const int b = st[k + 1][0];
      for (int i = a; i <= b; i++) {
        RR[i] = (uint8_t)(st[k][1] + fdiv((int64_t)(st[k + 1][1] - st[k][1]) * (i - a), b - a));
        RG[i] = (uint8_t)(st[k][2] + fdiv((int64_t)(st[k + 1][2] - st[k][2]) * (i - a), b - a));
        RB[i] = (uint8_t)(st[k][3] + fdiv((int64_t)(st[k + 1][3] - st[k][3]) * (i - a), b - a));
      }
    }
  }
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++)
      for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++) {
          const int ox = imax(0, imin(fx + 16, i * 8 + 8) - imax(fx, i * 8));
          const int oy = imax(0, imin(fy + 16, j * 8 + 8) - imax(fy, j * 8));
          KW[(fy * 8 + fx) * 9 + j * 3 + i] = (uint8_t)((ox * oy * 9) >> 4);
        }
  for (int j = 0; j < 9; j++)
    for (int i = 0; i < 9; i++) {
      const int d2 = (i - 4) * (i - 4) + (j - 4) * (j - 4);
      const int32_t t = (4096 * 36) / (36 + d2 * 25);
      BLOOM[j * 9 + i] = (uint16_t)((t * t) >> 16);
    }
  if (!GP) {
    GP = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    LO = (int32_t*)PFMem::alloc(HW * HH * sizeof(int32_t));
    LL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    LH = (int32_t*)PFMem::alloc(HL * sizeof(int32_t));
    TH = (int32_t*)PFMem::alloc(HL * sizeof(int32_t));
    RT = (uint8_t*)PFMem::alloc(NROW * 256);
  }
  if (!ready()) return;
  for (int g = 0; g < NG; g++) GP[g] = 0;
  for (int i = 0; i < HW * HH; i++) LO[i] = 0;
  for (int p = 0; p < NPIX; p++) LL[p] = 0;
  for (int i = 0; i < HL; i++) LH[i] = 0;
  for (int i = 0; i < HL; i++) TH[i] = 0;
  for (int i = 0; i < NROW * 256; i++) RT[i] = 128;
  for (int s = 0; s < NS; s++) {
    SB[s] = 0;
    SD[s] = 0;
    SP[s] = 0;
    SV[s] = 0;
    SW[s] = 0;
    SA[s] = 0;
    SF[s] = 0;
    SQ[s] = 0;
  }
  spwV = 0;
  lvV = 4096;
  ltV = 4096;
  ljV = 0;
  fwV = 0;
  dwV = 0;
  dlV = 0;
  ovV = 0;
  k1V = 0;
  k2V = 8192;
  k3V = 0;
  k4V = 245;
  kfV = -99999;
  nV = 0;
  seed = 1;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(lagK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(tiltK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(rimK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(flareK * 4096.0f)));
}

static void step() {
  const int32_t n = nV;
  // a new gap or clump on the rim every 0.5 to 1.5 s, in the first place that has closed: a gap while fewer than
  // ten stand open, a clump while fewer than two stand, and after that either
  spwV--;
  if (spwV <= 0) {
    spwV = 30 + rndInt(60);
    int ng = 0;
    int nc = 0;
    int fr = -1;
    for (int s = 0; s < NS; s++) {
      if (n - SD[s] > RAMP) {
        if (fr < 0) fr = s;
      } else if (SA[s] < 0) ng++;
      else nc++;
    }
    if (fr >= 0) {
      const bool gap = ng < 10 ? true : nc < 2 ? false : rndInt(2) == 0;
      SB[fr] = n;
      SD[fr] = n + 200 + rndInt(500);
      SP[fr] = (int32_t)((nextR() >> 8) & 16777215u);
      SV[fr] = rndInt(1601) - 800;
      SW[fr] = 860 + rndInt(440);
      if (gap) SA[fr] = -(4915 + rndInt(3277));
      else SA[fr] = 4915 + rndInt(3277);
      SF[fr] = 11 + rndInt(24);  // it breathes once in 2 to 6 s
      SQ[fr] = rndInt(4096);
    }
  }
  // the star: it flickers by a quarter over a second or so, once in 35 to 90 s it flares, once in 50 to 120 s a clump
  // crosses it and it dims
  fwV--;
  if (fwV <= 0) {
    ltV += 3072 + rndInt(4096);
    fwV = 2100 + rndInt(3300);
  }
  dwV--;
  if (dwV <= 0) {
    dlV = 150 + rndInt(120);
    dwV = 3000 + rndInt(4200);
  }
  ljV += rndInt(613) - 306 - (ljV >> 6);
  ltV -= (ltV - 4096) >> 7;
  const int32_t target = dlV > 0 ? 600 : ltV + ljV;
  if (dlV > 0) dlV--;
  lvV += (target - lvV) >> 4;
  LH[n & (HL - 1)] = lvV;
  // the rim: its pace wanders a sixth either way over tens of seconds, as the inner disk's gas pushes on it
  ovV += rndInt(569) - 284 - (ovV >> 10);
  const int32_t om = (int32_t)OMQ + imax(-9000, imin(9000, ovV));
  TH[n & (HL - 1)] = (int32_t)(((uint32_t)TH[(n - 1) & (HL - 1)] + (uint32_t)om) & 16777215u);
  // every TB steps a row of the rim's history: the gaps and clumps that stand now, each laid over the places it reaches
  if ((n & (TB - 1)) == 0) {
    for (int b = 0; b < 256; b++) RH[b] = 0;
    for (int s = 0; s < NS; s++) {
      const int32_t age = n - SB[s];
      const int32_t tail = SD[s] + RAMP - n;
      if (age <= 0 || tail <= 0) continue;
      int32_t env = age < tail ? age : tail;
      env = env >= 64 ? 256 : env << 2;
      // and it breathes: its depth swings from nothing to twice over two to six seconds
      const int32_t amp = (((SA[s] * env) >> 8) * (4096 + ((SIN[(SQ[s] + SF[s] * age) & 4095] * 4096) >> 14))) >> 12;
      const uint32_t ps = ((uint32_t)SP[s] + (uint32_t)(SV[s] * age)) & 16777215u;
      const int32_t sw = SW[s];
      const int32_t reach = (65536 / sw + 15) >> 4;
      const int32_t c = (int32_t)(ps >> 16);
      for (int32_t j = -reach; j <= reach; j++) {
        const int32_t b = (c + j) & 255;
        int32_t q = (int32_t)(((((uint32_t)b << 16) - ps) & 16777215u) >> 12) - 2048;
        q = q < 0 ? q + 2048 : 2048 - q;
        const int32_t idx = (q * sw) >> 8;
        if (idx < 256) RH[b] += (amp * PROF[idx]) >> 12;
      }
    }
    uint8_t* row = RT + ((n >> 3) & (NROW - 1)) * 256;
    for (int b = 0; b < 256; b++) row[b] = (uint8_t)(imax(-128, imin(127, RH[b] >> 6)) + 128);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lagK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tiltK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rimK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &flareK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    // the grains, track by track, as many on each as its area holds and in order round it: a track turns as one, so its
    // grains stay in order and a frame meets the lit ones in runs
    int g = 0;
    int nt = 0;
    for (int kr = 0; kr < 6; kr++) {
      const int32_t lo = RINGS[kr][0];
      const int32_t hi = RINGS[kr][1];
      const int64_t cnt = RINGS[kr][2];
      const bool vortex = kr == 5;
      const uint32_t vp = (nextR() >> 8) & 16777215u;
      const int64_t den = (int64_t)hi * hi - (int64_t)lo * lo;
      int32_t prev = 0;
      for (int32_t k = lo >> 4; k <= (hi - 1) >> 4; k++) {
        const int32_t a = imax(lo, k * 16);
        const int32_t b = imin(hi, k * 16 + 16);
        const int32_t cum = (int32_t)((cnt * ((int64_t)b * b - (int64_t)lo * lo)) / den);
        const int32_t c = cum - prev;
        prev = cum;
        if (c <= 0) continue;
        TS[nt] = g;
        TRK[nt] = (a + b) >> 1;
        // a dust trap turns as one at its middle's pace
        TW[nt] = KEP[vortex ? 2320 >> 4 : k];
        const uint32_t stride = 16777216u / (uint32_t)c;
        for (int32_t i = 0; i < c; i++, g++) {
          if (vortex) {
            // the trap's grains crowd round one place on the ring, 67 degrees either way at most
            const uint32_t x = nextR() >> 11;
            const uint32_t y = nextR() >> 11;
            const uint32_t z = nextR() >> 11;
            GP[g] = (int32_t)((vp + x + y + z - 3145728u) & 16777215u);
            // and go into order round the track
            for (int j = g; j > TS[nt] && GP[j - 1] > GP[j]; j--) {
              const int32_t p = GP[j];
              GP[j] = GP[j - 1];
              GP[j - 1] = p;
            }
          } else {
            // one in each equal share of the track, anywhere in it
            GP[g] = (int32_t)((uint32_t)i * stride + (((nextR() >> 16) * (stride >> 8)) >> 8));
          }
        }
        nt++;
      }
    }
    TS[nt] = g;
    ntV = nt;
    for (int s = 0; s < NS; s++) SD[s] = -100000;
    for (int i = 0; i < HL; i++) LH[i] = 4096;
    // before step 0 the rim turned at its mean pace and stood at 0 at step 0
    for (int i = 0; i < HL; i++) TH[i] = (int32_t)((OMQ * (uint32_t)(i - HL)) & 16777215u);
    for (int i = 0; i < NROW * 256; i++) RT[i] = 128;
    fwV = 600 + rndInt(2400);
    dwV = 1500 + rndInt(3000);
    for (int32_t k = 0; k < PRE; k++) {
      step();
      nV++;
    }
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
    nV++;
  }
}

static inline void splatBox(int32_t X8, int32_t Y8, int32_t l) {
  const int32_t cx = (X8 >> 8) - 1;
  const int32_t cy = (Y8 >> 8) - 1;
  const uint8_t* kw = KW + (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  for (int jy = 0; jy < 3; jy++) {
    const int32_t y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (int jx = 0; jx < 3; jx++) {
      const int32_t x = cx + jx;
      if (x < 0 || x >= W) continue;
      LL[y * W + x] += (l * kw[jy * 3 + jx]) >> 8;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  const int32_t m = nV - 1;  // the last step taken
  for (int i = 0; i < HW * HH; i++) LO[i] = 0;
  // the flare of the disk's surface: the light it catches and how high it stands, made again when it turns
  if (k4V != kfV) {
    kfV = k4V;
    const int32_t f = (k4V + 4096) >> 1;
    for (int k = 0; k <= 256; k++) {
      BT[k] = ((4096 - f) * BFLAT[k] + f * BFLR[k]) >> 12;
      HT[k] = (HFLR[k] * f) >> 12;
      HR[k] = (HT[k] * 16384) / (k * 16 + 8);
    }
  }
  // the tilt, 30 to 80 degrees, and the disk's radius on the panel
  const int32_t inc = 341 + ((k2V * 569) >> 14);
  const int32_t si = SIN[inc];
  const int32_t ci = COS(inc);
  const int32_t rp8 = imin(15360, (30 * 256 * 16384) / ci);
  for (int k = 0; k <= 256; k++) {
    ZK[k] = (HT[k] * ci) >> 14;
    XK[k] = (HT[k] * si) >> 14;
    MK[k] = (HR[k] * ci) >> 16;
  }
  // the light's road across the disk against the rim's turn
  const int32_t lam = k1V < 0 ? 2600 + ((k1V * 2477) >> 12) : 2600 + ((k1V * 2724) >> 12);
  const int32_t lagq = (lam * 678) >> 12;
  // the rim's top
  const int32_t r0 = k3V < 0 ? 2048 + ((k3V * 4915) >> 12) : 2048 + ((k3V * 2048) >> 12);
  for (int q = 0; q < 256; q++) TT[q] = TRANS[imax(0, imin(255, (-(r0 + ((q - 128) << 6)) >> 5) + 128))];
  // first the grains the light reaches, listed in LL, which the LEDs do not need yet: the grain, its track and how many
  // steps ago its light left the star, in one number. Every grain is written and only a lit one kept, so the list is
  // made without a branch
  int nl = 0;
  for (int t = 0; t < ntV; t++) {
    const int32_t r = TRK[t];
    const int32_t zk = ZK[r >> 4];
    // a flared surface stands up out of the rim's shadow: how far, in steps of the rim's history
    const int32_t lq = imax(0, 4 * HR[r >> 4] - 6252) >> 6;
    const uint32_t wm = (uint32_t)TW[t] * (uint32_t)m;
    const int g1 = TS[t + 1];
    for (int g = TS[t]; g < g1; g++) {
      const uint32_t ph = ((uint32_t)GP[g] + wm) & 16777215u;
      const int32_t v = (r * SIN[ph >> 12]) >> 14;
      // the steps since the light it shows left the star: its road less how far it stands toward us
      int32_t d = ((r - ((v * si) >> 14) - zk) * lagq) >> 12;
      if (d < 0) d = 0;
      // where on the rim that light left from, in the rim's own turning frame, and how much of it got past
      const uint32_t psi = (ph - (uint32_t)TH[(m - d) & (HL - 1)]) & 16777215u;
      const uint8_t* row = RT + (((m - d) >> 3) & (NROW - 1)) * 256;
      const int32_t b = (int32_t)(psi >> 16);
      const int32_t h0 = row[b];
      const int32_t tr = TT[imax(0, ((h0 * 256 + (row[(b + 1) & 255] - h0) * (int32_t)((psi >> 8) & 255) + 128) >> 8) - lq)];
      LL[nl] = (int32_t)((uint32_t)g | ((uint32_t)t << 13) | ((uint32_t)d << 21));
      nl += tr > 64 ? 1 : 0;
    }
  }
  // then each of them on the half grid, by the light the star gave then, how much the surface catches and how much
  // of it turns toward us
  for (int i = 0; i < nl; i++) {
    const uint32_t e = (uint32_t)LL[i];
    const int g = (int)(e & 8191u);
    const int t = (int)((e >> 13) & 255u);
    const int32_t d = (int32_t)(e >> 21);
    const int32_t r = TRK[t];
    const int32_t k = r >> 4;
    const int32_t lq = imax(0, 4 * HR[k] - 6252) >> 6;
    const uint32_t ph = ((uint32_t)GP[g] + (uint32_t)TW[t] * (uint32_t)m) & 16777215u;
    const int32_t a = (int32_t)(ph >> 12);
    const int32_t sa = SIN[a];
    const int32_t v = (r * sa) >> 14;
    const uint32_t psi = (ph - (uint32_t)TH[(m - d) & (HL - 1)]) & 16777215u;
    const uint8_t* row = RT + (((m - d) >> 3) & (NROW - 1)) * 256;
    const int32_t b = (int32_t)(psi >> 16);
    const int32_t h0 = row[b];
    const int32_t tr = TT[imax(0, ((h0 * 256 + (row[(b + 1) & 255] - h0) * (int32_t)((psi >> 8) & 255) + 128) >> 8) - lq)];
    const int32_t mu = ((sa * si) >> 16) + MK[k];
    const int32_t bph = (BT[k] * PH[imax(0, imin(256, (mu + 4096) >> 5))]) >> 12;
    const int32_t l = (((((tr * LH[(m - d) & (HL - 1)]) >> 12) * bph) >> 12) * 5) >> 2;
    if (l <= 0) continue;
    const int32_t X8 = CX8 + (((((v * ci) >> 14) - XK[k]) * rp8) >> 12);
    const int32_t Y8 = CY8 - ((((r * COS(a)) >> 14) * rp8) >> 12);
    const int32_t hx = (X8 >> 1) - 128;
    const int32_t hy = (Y8 >> 1) - 128;
    const int32_t bx = hx >> 8;
    const int32_t by = hy >> 8;
    const int32_t fx = hx & 255;
    const int32_t fy = hy & 255;
    const int32_t w1 = (l * fy) >> 8;
    const int32_t w0 = l - w1;
    const int32_t w01 = (w0 * fx) >> 8;
    const int32_t w11 = (w1 * fx) >> 8;
    if (bx >= 0 && bx < HW - 1 && by >= 0 && by < HH - 1) {
      int32_t* o = LO + by * HW + bx;
      o[0] += w0 - w01;
      o[1] += w01;
      o[HW] += w1 - w11;
      o[HW + 1] += w11;
      continue;
    }
    if (bx < -1 || bx >= HW || by < -1 || by >= HH) continue;
    if (by >= 0) {
      if (bx >= 0) LO[by * HW + bx] += w0 - w01;
      if (bx + 1 < HW) LO[by * HW + bx + 1] += w01;
    }
    if (by + 1 < HH) {
      if (bx >= 0) LO[(by + 1) * HW + bx] += w1 - w11;
      if (bx + 1 < HW) LO[(by + 1) * HW + bx + 1] += w11;
    }
  }
  for (int p = 0; p < NPIX; p++) LL[p] = 0;
  // the half grid drawn back up: each LED a quarter of the way between its cell and the next, 9 3 3 1. Only between
  // the first and the last lit cell of the two half rows an LED row reads: the rest of it stays 0. The JavaScript
  // goes over every LED and gets the same
  for (int cy = 0; cy < HH; cy++) {
    int lo = HW;
    int hi = -1;
    for (int cx = 0; cx < HW; cx++)
      if (LO[cy * HW + cx] != 0) {
        if (lo == HW) lo = cx;
        hi = cx;
      }
    HLO[cy] = (int8_t)lo;
    HHI[cy] = (int8_t)hi;
  }
  for (int y = 0; y < H; y++) {
    const int cy = y >> 1;
    const int oy = (y & 1) ? (cy + 1 < HH ? cy + 1 : cy) : (cy > 0 ? cy - 1 : 0);
    const int lo = imin(HLO[cy], HLO[oy]);
    const int hi = imax(HHI[cy], HHI[oy]);
    int x0 = imax(0, 2 * lo - 1);
    int x1 = imin(W - 1, 2 * hi + 2);
    // the rim's wall and the star land inside this window round the star
    if (y >= 54 && y <= 75) {
      x0 = imin(x0, 22);
      x1 = imax(x1, 43);
    }
    XL[y] = (int8_t)x0;
    XH[y] = (int8_t)x1;
    const int32_t* ra = LO + cy * HW;
    const int32_t* rb = LO + oy * HW;
    int32_t* pl = LL + y * W;
    for (int x = 2 * lo - 1 < 0 ? 0 : 2 * lo - 1; x <= imin(W - 1, 2 * hi + 2); x++) {
      const int cx = x >> 1;
      const int ox = (x & 1) ? (cx + 1 < HW ? cx + 1 : cx) : (cx > 0 ? cx - 1 : 0);
      const int32_t s = 9 * ra[cx] + 3 * ra[ox] + 3 * rb[cx] + rb[ox];
      if (s > 0) pl[x] = s >> 4;
    }
  }
  // the rim's wall, lit straight by the star: bright where it stands high, gone at a gap, brightest on the far side
  const int32_t lnow = LH[m & (HL - 1)];
  const uint8_t* rnow = RT + ((m >> 3) & (NROW - 1)) * 256;
  for (int j = 0; j < NRIM; j++) {
    const uint32_t psi = ((uint32_t)j * 174763u) & 16777215u;
    const int32_t a = (int32_t)(((psi + (uint32_t)TH[m & (HL - 1)]) & 16777215u) >> 12);
    const int32_t h = r0 + ((rnow[psi >> 16] - 128) << 6);
    if (h <= 0) continue;
    const int32_t sa = SIN[a];
    const int32_t v = (RRIM * sa) >> 14;
    const int32_t u = (RRIM * COS(a)) >> 14;
    const int32_t face = 4096 - ((sa * si) >> 16);
    const int32_t l = ((((h < 6144 ? h : 6144) * face) >> 12) * (lnow >> 4)) >> 8;
    splatBox(CX8 + ((((v * ci) >> 14) * rp8) >> 12), CY8 - ((u * rp8) >> 12), l);
  }
  // the star
  for (int j = 0; j < 9; j++)
    for (int i = 0; i < 9; i++) LL[(60 + j) * W + 28 + i] += (lnow * BLOOM[j * 9 + i]) >> 6;
  for (int y = 0; y < H; y++) {
    const int32_t* pl = LL + y * W;
    for (int x = XL[y]; x <= XH[y]; x++) {
      const int32_t v = pl[x];
      if (v <= 0) continue;
      const int32_t t = TONE[v >= 32760 ? 4095 : v >> 3];
      if (t < 20) continue;
      PFCanvas::setPixel(x, y, (RR[t] * t) >> 8, (RG[t] * t) >> 8, (RB[t] * t) >> 8);
    }
  }
  PFCanvas::present();
}
}  // namespace LighthouseDisk
