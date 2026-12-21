// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Plasmoid Chain
// Author:  patternflow-lab
// Lineage: original, pattern round 469; the standard flare model of a current sheet over a cusped loop arcade (Carmichael, Sturrock, Hirayama, Kopp and Pneuman), the plasmoid instability of long sheets and the hierarchy of islands it grows (Loureiro and others, 2007; Uzdensky and others, 2010), and the sheet and its blobs as AIA saw them over the limb on 10 September 2017, all from memory
// Twin:    incoming/pattern-study/patterns/plasmoid-chain.js (the JavaScript is the source of truth)
//
// The device's copy of Plasmoid Chain, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step carries the sheet's grain, sixteen strands of 280 half-LED
// bins, one bin back along the outflow each, moves forty islands at most and
// tests each pair once for a merger, and ages 96 loops. A frame lays the sheet
// row by row as slabs across the LEDs, each loop as a run of boxes two LEDs
// wide along its arch, and each island as a ringed ellipse. A box wholly inside
// the panel skips the edge tests, and each row remembers the first and last
// LED its light reached, so the pass through the tone table and the ramp
// visits only those. The grain (18 KB) and the light on the LEDs (64 KB) are
// allocated once in setup(); the first update runs sixty seconds of steps. No
// libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PlasmoidChain {
const char* NAME = "Plasmoid Chain";
const char* const KNOB_LABELS[4] = {"Lundquist", "View", "Inflow", "Lean"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t TICK = 16667;    // microseconds a step, 60 steps a second
constexpr int32_t PRE = 3600;      // steps run before the first frame, 60 s
constexpr int32_t CX8 = 32 * 256;  // the sheet's middle on the panel, 256ths of an LED
constexpr int32_t YB = 121;        // the row where heights start, the Sun's edge
constexpr int32_t YB8 = YB * 256;
constexpr int32_t AX = 4096;       // the arcade's half length along its axis, 16 LEDs in 256ths
constexpr int NP = 40;             // islands at most
constexpr int NL = 56;             // loops at most
constexpr int NB = 280;            // bins of half an LED up the sheet
constexpr int NA = 16;             // strands of the sheet along the arcade, two LEDs apart

float lundK = 0.0f, viewK = 2.0f, inflowK = 0.0f, leanK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t P2[2049];
static int16_t TANH[257];
static int16_t CUSP[257];
static int16_t KNOT[256];
static int16_t RING[513];
static int16_t BLOOM[49];
static int16_t SQ[251];
static uint8_t TONE[4096];
static uint8_t RR[256], RG[256], RB[256], FL[256];
static uint8_t KW[64 * 9];

// the islands: height Q8, size Q12, place along the arcade Q8, half length Q8, flash Q12
static int32_t PH[NP], PW[NP], PA[NP], PL[NP], PF[NP];
static uint8_t PON[NP];
// the loops
static int32_t LD[NL], LH[NL], LTG[NL], LM[NL], LK[NL], LB[NL], LG[NL], LA[NL], LP[NL];
static uint8_t LON[NL];
// the sheet's grain, where each bin's grain comes from, the scratch to carry a strand, and the light
static int32_t* SD = nullptr;
static int32_t* SB = nullptr;
static int32_t* SV = nullptr;
static int32_t* LL = nullptr;
static int32_t* LT = nullptr;
static int16_t XLO[H], XHI[H];  // the LEDs each row's light reached this frame

static int32_t w1V = 0, w4V = 0, swV = 0;
// three slow wanders with no period: a target, its two lags, the steps until the next target
static int32_t DG[3], D1[3], D2[3], DT[3];
static int32_t tlV = 0, delV = 512, rwV = 0, puV = 0, putV = 0, puwV = 0;
static int32_t cfV = 0, cfaV = 0, dnV = 3840, hcV = 6400, hxV = 12544, finV = 4096;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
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
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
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

static bool ready() { return SD && SB && SV && LL && LT; }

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
    // 2^(k / 256) in Q12, by multiplying up and down from one
    P2[1024] = 4096;
    int64_t e = (int64_t)4096 * 65536;
    for (int k = 1; k <= 1024; k++) {
      e = (e * 65713) / 65536;
      P2[1024 + k] = (int32_t)((e + 32768) / 65536);
    }
    e = (int64_t)4096 * 65536;
    for (int k = 1; k <= 1024; k++) {
      e = (e * 65359) / 65536;
      P2[1024 - k] = (int32_t)((e + 32768) / 65536);
    }
  }
  {
    // tanh(u / 32) in Q12, from e^(-u/16)
    int64_t e = 65536;
    for (int u = 0; u <= 128; u++) {
      const int32_t t = (int32_t)((4096 * (65536 - e)) / (65536 + e));
      TANH[128 + u] = (int16_t)t;
      TANH[128 - u] = (int16_t)(-t);
      e = (e * 61566) / 65536;
    }
  }
  for (int k = 0; k <= 256; k++) {
    const int64_t x = k * 64;
    const int64_t r = isqrt64(x * 16384);
    CUSP[k] = (int16_t)isqrt64(((x * r) >> 14) * 16384);
  }
  for (int i = 0; i < 256; i++) {
    const int32_t s = SIN[(i * 16) & 4095];
    const int32_t b = s > 0 ? (s * s) >> 16 : 0;
    KNOT[i] = (int16_t)(2560 + ((b * b) >> 12));
  }
  for (int q = 0; q <= 512; q++) {
    const int32_t r = (int32_t)isqrt64((int64_t)q * 256);
    const int32_t dr = r - 205;
    const int32_t rim = (4096 * 1600) / (1600 + dr * dr);
    int32_t f = 900 + (rim * 3400) / 4096;
    if (r > 256) {
      const int32_t o = r - 256;
      f = (f * 2304) / (2304 + o * o * 4);
    }
    RING[q] = (int16_t)f;
  }
  for (int k = 0; k <= 250; k++) SQ[k] = (int16_t)isqrt64(16777216 - (int64_t)(k * 16) * (k * 16));
  for (int j = 0; j < 7; j++)
    for (int i = 0; i < 7; i++) {
      const int32_t d2 = (i - 3) * (i - 3) + (j - 3) * (j - 3);
      const int32_t t = (4096 * 4) / (4 + d2 * 2);
      BLOOM[j * 7 + i] = (int16_t)((t * t) >> 16);
    }
  for (int i = 0; i < 4096; i++) TONE[i] = (uint8_t)((230 * isqrt64(((int64_t)65536 * i) / (i + 220))) / 256);
  {
    static const int16_t st[6][4] = {
        {0, 150, 16, 6}, {56, 235, 58, 12}, {112, 255, 128, 28}, {164, 255, 190, 80}, {212, 255, 228, 160}, {255, 222, 236, 255},
    };
    for (int k = 0; k < 5; k++) {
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
  if (!SD) {
    SD = (int32_t*)PFMem::alloc(NA * NB * sizeof(int32_t));
    SB = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
    SV = (int32_t*)PFMem::alloc(NB * sizeof(int32_t));
    LL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    LT = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
  }
  if (!ready()) return;
  for (int k = 0; k < NA * NB; k++) SD[k] = 0;
  for (int k = 0; k < NB; k++) {
    SB[k] = 0;
    SV[k] = 0;
  }
  for (int p = 0; p < NPIX; p++) {
    LL[p] = 0;  // and draw() clears it behind itself from then on
    LT[p] = 0;
  }
  for (int i = 0; i < NP; i++) {
    PH[i] = PW[i] = PA[i] = PL[i] = PF[i] = 0;
    PON[i] = 0;
  }
  for (int i = 0; i < NL; i++) {
    LD[i] = LH[i] = LTG[i] = LM[i] = LK[i] = LB[i] = LG[i] = LA[i] = LP[i] = 0;
    LON[i] = 0;
  }
  for (int y = 0; y < H; y++) {
    XLO[y] = W;
    XHI[y] = -1;
  }
  w1V = w4V = swV = 0;
  for (int q = 0; q < 3; q++) DG[q] = D1[q] = D2[q] = DT[q] = 0;
  tlV = 0;
  delV = 512;
  rwV = puV = putV = puwV = 0;
  cfV = cfaV = 0;
  dnV = 3840;
  hcV = 6400;
  hxV = 12544;
  finV = 4096;
  k1V = 0;
  k2V = 8192;
  k3V = 0;
  k4V = 245;
  nV = 0;
  seed = 1;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(lundK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(viewK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(inflowK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(leanK * 4096.0f)));
}

// the outflow at height h (Q8): away from the reconnection point both ways, Q8 a step
static inline int32_t vel(int32_t h) {
  int32_t u = (h - hxV) >> 6;
  u = u < -128 ? -128 : u > 128 ? 128 : u;
  return ((16 + ((finV * 20) >> 12)) * TANH[u + 128]) >> 12;
}

static void newLoop(int32_t d, int32_t heat, int32_t a) {
  int j = -1;
  int32_t low = 1 << 30;
  for (int i = 0; i < NL; i++) {
    if (!LON[i]) {
      j = i;
      break;
    }
    if (LG[i] < low) {
      low = LG[i];
      j = i;
    }
  }
  LON[j] = 1;
  LD[j] = d;
  LH[j] = (d * 3) / 2 + 512;
  LTG[j] = d + (d >> 3);
  LM[j] = 0;
  LK[j] = heat;
  const int32_t r = 1024 + rndInt(3073);
  LG[j] = (r * r) >> 12;
  LB[j] = (LG[j] * 3) >> 2;
  LA[j] = a;
  LP[j] = rndInt(65536);
}

static void step() {
  tlV = (k4V * 1998) >> 12;
  delV = (512 * P2[1024 - ((k1V * 256) >> 12)]) >> 12;
  w1V = (w1V + 1129) & 16777215;
  for (int q = 0; q < 3; q++) {
    DT[q]--;
    if (DT[q] <= 0) {
      DG[q] = rndInt(32769) - 16384;
      DT[q] = 600 + rndInt(1801);
    }
    D1[q] += (DG[q] - D1[q]) >> 9;
    D2[q] += (D1[q] - D2[q]) >> 9;
  }
  rwV += rndInt(129) - 64 - (rwV >> 9);
  const int32_t wv = (SIN[w1V >> 12] >> 1) + (D2[0] >> 1);
  const int32_t dm = (3840 * P2[1024 + ((k3V * 160) >> 12) + ((k1V * 112) >> 12)]) >> 12;
  dnV = dm + ((wv * (dm >> 3)) >> 14) + (rwV >> 2);
  if (dnV < 1792) dnV = 1792;
  if (dnV > 7168) dnV = 7168;
  hcV = (dnV * 3) / 2 + 512;
  hxV = hcV + 6400 + ((D2[1] * 2304) >> 14);
  w4V = (w4V + 1543) & 16777215;
  swV = ((SIN[w4V >> 12] * 3) >> 3) + ((D2[2] * 5) >> 3);
  puwV--;
  if (puwV <= 0) {
    putV = 2048 + rndInt(6144);
    puwV = 2400 + rndInt(4200);
  }
  puV += (putV - puV) >> 6;
  putV -= putV >> 8;
  const int32_t base = P2[1024 + (k3V >> 4)];
  finV = (base * (4096 + puV)) >> 12;
  // the sheet's grain is carried away from the reconnection point and fed afresh there, strand by strand
  const int32_t amp = 2560 + ((k1V * 1280) >> 12);
  const bool carry = (nV & 1) == 0;  // every other step, by two steps' way
  if (carry)
    for (int k = 0; k < NB; k++) {
      const int32_t h = k * 128 + 64;
      SB[k] = (h - vel(h) * 2) * 2;
    }
  int32_t ka = (hxV - 64 - 1023) >> 7;  // the bins within four LEDs of the reconnection point
  int32_t kb = (hxV - 64 + 1023) >> 7;
  if (ka < 0) ka = 0;
  if (kb > NB - 1) kb = NB - 1;
  for (int j = 0; carry && j < NA; j++) {
    int32_t* sd = SD + j * NB;
    for (int k = 0; k < NB; k++) {
      const int32_t src = SB[k];
      const int32_t b = src >> 8;
      const int32_t f = src & 255;
      SV[k] = b < 0 || b >= NB - 1 ? 4096 : (sd[b] * (256 - f) + sd[b + 1] * f) >> 8;
    }
    for (int k = 0; k < NB; k++) {
      int32_t v = SV[k];
      if (k >= ka && k <= kb) {
        const int32_t dh = iabs(k * 128 + 64 - hxV);
        if (dh < 1024 && rndInt(4) == 0) v = 4096 + (((rndInt(8193) - 4096) * amp) >> 12);
      }
      v += (4096 - v) >> 8;
      sd[k] = v;
    }
  }
  // islands are born along the sheet
  const int32_t lu = k1V;
  const int32_t rate = (int32_t)(((int64_t)P2[1024 + ((lu * 660) >> 12)] * finV * 3) >> 13);
  if (rndInt(65536) < rate) {
    for (int i = 0; i < NP; i++)
      if (!PON[i]) {
        PON[i] = 1;
        PH[i] = hcV + 768 + rndInt(25600);
        PW[i] = 2048 + rndInt(2048);
        PA[i] = rndInt(2 * 2458) - 2458;
        PL[i] = 1536 + rndInt(2048);
        PF[i] = 2048;
        break;
      }
  }
  const int32_t grow = (P2[1024 - ((lu * 307) >> 12)] * 34) >> 12;
  for (int i = 0; i < NP; i++) {
    if (!PON[i]) continue;
    const int32_t w = PW[i];
    if (w < 16384) PW[i] = w + (grow * (16384 - w)) / 16384;
    const int32_t v = vel(PH[i]);
    PH[i] += v > 0 ? v : (v * 32768) / (32768 + w);
    PF[i] -= PF[i] >> 5;
  }
  // an island sweeps the strands it lies across, so a dark wake trails it
  for (int i = 0; i < NP; i++) {
    if (!PON[i]) continue;
    const int32_t w8 = PW[i] >> 4;
    if (PH[i] >= hxV) continue;
    const int32_t k0 = imax(0, (PH[i] + (w8 >> 1)) >> 7);
    const int32_t k1 = imin(NB - 1, (PH[i] + w8 * 2) >> 7);
    for (int j = 0; j < NA; j++) {
      const int32_t aj = (AX * (2 * j + 1 - NA)) / NA;
      if (iabs(aj - PA[i]) > PL[i]) continue;
      int32_t* sd = SD + j * NB;
      for (int32_t k = k0; k <= k1; k++) sd[k] -= sd[k] >> 5;
    }
  }
  // islands that touch along the sheet and along the arcade become one
  for (int i = 0; i < NP; i++) {
    if (!PON[i]) continue;
    for (int j = i + 1; j < NP; j++) {
      if (!PON[j]) continue;
      const int32_t dh = iabs(PH[i] - PH[j]);
      if (dh * 16 >= ((PW[i] + PW[j]) * 9) >> 3) continue;
      if (iabs(PA[i] - PA[j]) >= PL[i] + PL[j]) continue;
      const int64_t wi = PW[i] >> 4;
      const int64_t wj = PW[j] >> 4;
      const int64_t qi = wi * wi;
      const int64_t qj = wj * wj;
      const int64_t qs = qi + qj;
      PH[i] += (int32_t)(((int64_t)(PH[j] - PH[i]) * qj) / qs);
      PA[i] += (int32_t)(((int64_t)(PA[j] - PA[i]) * qj) / qs);
      PL[i] = imax(PL[i], PL[j]) + (imin(PL[i], PL[j]) >> 2);
      PW[i] = (int32_t)isqrt64(qs) << 4;
      PF[i] = (int32_t)imin(12288, (int32_t)(PF[i] + PF[j] + 4096 + (qj * 4) / (qi + 1)));
      PON[j] = 0;
    }
  }
  // islands that leave the top go; those that fall onto the cusp close a burst of new loops there
  for (int i = 0; i < NP; i++) {
    if (!PON[i]) continue;
    const int32_t w8 = PW[i] >> 4;
    if (PH[i] > 36864)
      PON[i] = 0;
    else if (PH[i] < hcV + (w8 >> 1) && PH[i] < hxV) {
      PON[i] = 0;
      const int32_t big = w8 >> 8;
      cfV = imin(16384, cfV + 2048 + big * big * 384);
      cfaV = PA[i];
      const int32_t nb = 1 + (big >> 1);
      for (int32_t k = 0; k < nb; k++) {
        const int32_t d = dnV + rndInt(513) - 256;
        const int32_t a = PA[i] + rndInt(PL[i] * 2 + 1) - PL[i];
        newLoop(d, 4096, a);
      }
    }
  }
  cfV -= cfV >> 6;
  // loops close steadily under the sheet
  const int32_t lrate = (((finV * 9) >> 6) * P2[1024 + ((k1V * 640) >> 12)]) >> 12;
  if (rndInt(65536) < lrate) {
    const int32_t heat = imin(4096, 2900 + ((finV * 300) >> 12) + ((k1V * 500) >> 12) + rndInt(600));
    const int32_t d = dnV + rndInt(2049) - 1024;
    const int32_t a0 = rndInt(AX + 1);
    const int32_t a = a0 + rndInt(AX + 1) - AX;
    newLoop(d, heat, a);
  }
  for (int i = 0; i < NL; i++) {
    if (!LON[i]) continue;
    LH[i] += (LTG[i] - LH[i]) >> 9;
    LM[i] += (4096 - LM[i]) >> 9;
    LK[i] -= LK[i] >> 11;
    LB[i] += (LG[i] - LB[i]) >> 6;
    LG[i] -= LG[i] >> 10;
    LP[i] = (LP[i] + (LK[i] > 2300 ? 180 : -140)) & 65535;
    if (LG[i] < 160) LON[i] = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lundK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &viewK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &inflowK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &leanK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    for (int k = 0; k < NA * NB; k++) SD[k] = 4096;
    rwV = rndInt(2049) - 1024;
    w1V = (int32_t)((nextR() >> 8) & 16777215u);
    w4V = (int32_t)((nextR() >> 8) & 16777215u);
    for (int q = 0; q < 3; q++) {
      DG[q] = rndInt(32769) - 16384;
      D1[q] = DG[q];
      D2[q] = DG[q];
      DT[q] = rndInt(1801);
    }
    puwV = 600 + rndInt(2400);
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

// the offset at height h, Q8
static inline int32_t off(int32_t h) {
  int32_t d = h - hcV;
  if (d < 0) d = 0;
  const int32_t dl = d >> 8;
  return ((h * tlV) >> 12) - ((hcV * tlV) >> 12) - ((dnV * tlV) >> 12) + ((swV * ((dl * dl * 140) >> 10)) >> 14);
}

static inline void mark(int32_t y, int32_t x0, int32_t x1) {
  if (x0 < XLO[y]) XLO[y] = (int16_t)x0;
  if (x1 > XHI[y]) XHI[y] = (int16_t)x1;
}

static inline void splat(int32_t X8, int32_t Y8, int32_t l, int32_t c) {
  const int32_t cx = (X8 >> 8) - 1;
  const int32_t cy = (Y8 >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const uint8_t* kw = KW + (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  if (cx >= 0 && cx + 2 < W && cy >= 0 && cy + 2 < H) {
    // inside the panel: no edges to test
    int32_t* pl = LL + cy * W + cx;
    int32_t* pt = LT + cy * W + cx;
    for (int jy = 0; jy < 3; jy++, pl += W, pt += W, kw += 3) {
      mark(cy + jy, cx, cx + 2);
      for (int jx = 0; jx < 3; jx++) {
        const int32_t e = (l * kw[jx]) >> 8;
        pl[jx] += e;
        pt[jx] += e * c;
      }
    }
    return;
  }
  for (int jy = 0; jy < 3; jy++) {
    const int32_t y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (int jx = 0; jx < 3; jx++) {
      const int32_t x = cx + jx;
      if (x < 0 || x >= W) continue;
      const int32_t e = (l * kw[jy * 3 + jx]) >> 8;
      if (e == 0) continue;
      LL[y * W + x] += e;
      LT[y * W + x] += e * c;
      mark(y, x, x);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // where we look from: along the arcade at 0, 26 degrees off it at the top of the knob
  const int32_t u2 = k2V >> 4;
  const int32_t u4 = (u2 * u2) >> 10;
  const int32_t phi = (((u4 * u2) >> 10) * 300) >> 10;
  const int32_t sp = SIN[phi];
  const int32_t cp = COS(phi);
  // the sheet
  const int32_t yTip = YB - (hcV >> 8);
  const int32_t del = delV;
  int32_t wq = ((del * cp) >> 14) + ((((2 * AX) / NA) * sp) >> 14);
  if (wq < 512) wq = 512;
  const int32_t iw = 16777216 / wq;
  const int32_t sa = (((2 * AX) / NA) * del) >> 8;
  const int32_t k1s = 4096 - ((k1V * 3072) >> 12);
  // each strand's place along the arcade, and that place on the panel, once a frame
  int32_t AJ[NA], AJX[NA];
  for (int j = 0; j < NA; j++) {
    AJ[j] = iabs((AX * (2 * j + 1 - NA)) / NA);
    AJX[j] = (((AX * (2 * j + 1 - NA)) / NA) * sp) >> 14;
  }
  for (int32_t y = 0; y < yTip; y++) {
    const int32_t h = (YB - y) * 256 - 128;
    const int32_t dh = h - hcV;
    if (dh <= 0) continue;
    const int32_t xc = CX8 + off(h);
    int32_t r = ((h - hxV) * 4096) / 20480;
    if (r < 0) r = -r;
    const int32_t ah = r >= 4000 ? (AX * 870) >> 12 : (AX * SQ[r >> 4]) >> 12;
    const int32_t fade = (int32_t)(((int64_t)4096 * 25600) / (25600 + (((int64_t)dh * 16 * (dh >> 4)) >> 8)));
    const int32_t dx = iabs(h - hxV);
    const int32_t hot = (int32_t)(((int64_t)1536 * 1048576) / (1048576 + (int64_t)dx * (dx >> 4)));
    const int32_t tip = dh < 512 ? dh * 8 : 4096;
    int32_t e = (fade * (2560 + hot)) >> 12;
    e = (e * tip) >> 12;
    e = (((e * (1024 + (finV >> 1))) >> 12) * k1s) >> 12;
    e = (e * sa) >> 12;
    const int32_t col = 196 + ((hot * 40) >> 12);
    const int32_t k = h >> 7;
    int32_t* pl = LL + y * W;
    int32_t* pt = LT + y * W;
    for (int j = 0; j < NA; j++) {
      int32_t ea = (ah + 1024 - AJ[j]) >> 3;
      if (ea <= 0) continue;
      if (ea > 256) ea = 256;
      const int32_t g = k < NB ? SD[j * NB + k] : 4096;
      const int32_t l = (((e * g) >> 12) * ea) >> 8;
      if (l <= 0) continue;
      const int32_t x0 = xc + AJX[j] - (wq >> 1);
      const int32_t x1 = x0 + wq;
      const int32_t xa = imax(0, x0 >> 8);
      const int32_t xb = imin(W - 1, (x1 - 1) >> 8);
      if (xa > xb) continue;
      mark(y, xa, xb);  // an LED marked and left dark costs the tone pass one test
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t ov = imin(x * 256 + 256, x1) - imax(x * 256, x0);
        if (ov <= 0) continue;
        const int32_t lx = (((l * ov) >> 8) * iw) >> 16;
        pl[x] += lx;
        pt[x] += lx * col;
      }
    }
  }
  // the loops
  const int32_t lc = ((hcV * tlV) >> 12) + ((dnV * tlV) >> 12);
  for (int i = 0; i < NL; i++) {
    if (!LON[i]) continue;
    const int32_t d = LD[i];
    const int32_t hh = LH[i];
    const int32_t m = LM[i];
    const int32_t half = imin(25, ((d + hh) * 17) >> 13) + 2;
    const int32_t col = (LK[i] * 255) >> 12;
    const int32_t hk = LK[i];
    const int32_t lv = (((LB[i] * 9) >> 5) * (1400 + ((hk * 2696) >> 12))) >> 12;
    const int32_t top = (((lv * (4096 - m)) >> 12) * hk) >> 11;
    const int32_t a = LA[i];
    const int32_t lean = (4096 - (m >> 2));
    const int32_t lp8 = LP[i] >> 8;
    // the two legs mirror each other about the top: SIN is odd and COS even in the table, so each height serves both
    for (int32_t j = 0; j <= half; j++) {
      const int32_t th = (1024 * j) / half;
      const int32_t si = SIN[th];
      const int32_t co = COS(th);
      const int32_t prof = ((m * co) >> 12) + (((4096 - m) * CUSP[(16384 - si) >> 6]) >> 12);
      const int32_t hgt = (hh * prof) >> 14;
      const int32_t xs = CX8 + ((((hgt * tlV) >> 12) * lean) >> 12) - lc;
      const int32_t Y8 = YB8 - hgt;
      int32_t l = (lv * KNOT[(j * 60 + lp8) & 255]) >> 12;
      if (j < 3) l += (top * (3 - j)) / 3;
      if (si > 15400) l += (lv * (si - 15400)) >> 10;
      splat(xs + ((((d * si) >> 14) * cp + a * sp) >> 14), Y8, l, col);
      if (j > 0) splat(xs + ((((d * -si) >> 14) * cp + a * sp) >> 14), Y8, l, col);
    }
  }
  // the islands
  for (int i = 0; i < NP; i++) {
    if (!PON[i]) continue;
    const int32_t w8 = PW[i] >> 4;
    const int32_t rc = (w8 * 9) >> 4;
    const int32_t xc = CX8 + off(PH[i]) + ((PA[i] * sp) >> 14);
    const int32_t yc = YB8 - PH[i];
    const int32_t ex = (PL[i] * sp) >> 14;
    const int32_t ec = ((rc * cp) >> 14) + 160;
    const int32_t ey = w8 + 160;
    const int32_t w1 = (2 * rc * cp) >> 14;
    const int32_t w2 = (2 * PL[i] * sp) >> 14;
    const int32_t path = (int32_t)(((int64_t)4 * rc * PL[i]) / imax(imax(w1, w2), 128));
    int32_t up = PH[i] - hxV;
    if (up < 0) up = 0;
    const int32_t thin = (4096 * 4096) / (4096 + ((up * (up >> 4)) >> 8));
    const int32_t lt = ((((4500 + PF[i]) * imin(path, 3072)) >> 11) * thin) >> 12;
    const int32_t col = imin(255, 190 + (PF[i] >> 7));
    const int32_t ix = 16777216 / (ec + ex);
    const int32_t iy = 16777216 / ey;
    const int32_t x0 = imax(0, (xc - ex - ec - 384) >> 8);
    const int32_t x1 = imin(W - 1, (xc + ex + ec + 384) >> 8);
    const int32_t y0 = imax(0, (yc - ey - 384) >> 8);
    const int32_t y1 = imin(H - 1, (yc + ey + 384) >> 8);
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t qy = ((y * 256 + 128 - yc) * iy) >> 16;
      const int32_t qy2 = qy * qy;
      if (qy2 > 131072) continue;
      int32_t* pl = LL + y * W;
      int32_t* pt = LT + y * W;
      if (x0 <= x1) mark(y, x0, x1);
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t qx = ((x * 256 + 128 - xc) * ix) >> 16;
        const int32_t q = (qx * qx + qy2) >> 8;
        if (q > 512) continue;
        const int32_t l = (lt * RING[q]) >> 12;
        pl[x] += l;
        pt[x] += l * col;
      }
    }
  }
  // the cusp's tip flashes where an island lands
  if (cfV > 64) {
    const int32_t X8 = CX8 + off(hcV) + ((cfaV * sp) >> 14);
    const int32_t Y8 = YB8 - hcV;
    const int32_t cx = (X8 >> 8) - 3;
    const int32_t cy = (Y8 >> 8) - 3;
    for (int j = 0; j < 7; j++) {
      const int32_t y = cy + j;
      if (y < 0 || y >= H) continue;
      for (int i = 0; i < 7; i++) {
        const int32_t x = cx + i;
        if (x < 0 || x >= W) continue;
        const int32_t e = (cfV * BLOOM[j * 7 + i]) >> 8;
        if (e == 0) continue;
        LL[y * W + x] += e;
        LT[y * W + x] += e * 220;
        mark(y, x, x);
      }
    }
  }
  // only the LEDs each row's light reached, cleared behind for the next frame
  for (int y = 0; y < H; y++) {
    const int32_t x1 = XHI[y];
    if (x1 < 0) continue;
    const int32_t x0 = XLO[y];
    XLO[y] = W;
    XHI[y] = -1;
    int32_t* pl = LL + y * W;
    int32_t* pt = LT + y * W;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t v = pl[x];
      const int32_t tt = pt[x];
      pl[x] = 0;
      pt[x] = 0;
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
}  // namespace PlasmoidChain
