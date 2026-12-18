// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lathe Light
// Author:  patternflow-lab
// Lineage: original, pattern round 594
// Twin:    incoming/pattern-study/patterns/lathe-light.js (the JavaScript is the source of truth)
//
// The device's copy of Lathe Light, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, an
// exponential of 256, and the angle and radius of every offset up to 25 LEDs,
// each angle found once as the nearest of 256 directions; it takes 148 KB from
// PFMem for the picture, the rug, four bytes an LED saying which cymbal or drum
// it shows, each cymbal LED's place in its tables by angle and by radius, and
// each cymbal's two tables by angle. A tick plays the drummer's next eighth
// when it is due, moves six tilts and six rings, and glides the lights and
// their pools toward the section's. A frame lights each cymbal at 256 angles
// for the three lights (the bronze and the spoke, per channel), draws the
// glints into the picture first (one on each bell for each light, one on the
// bow when it is a mirror, and the hammer dimples whose slope meets a light),
// then reads each cymbal LED from its tables and adds its glint. The rug is
// done a row at a time as 64-bit masks: one for each light's pool and its rim,
// one for each light's shadows, laid down once a frame from each cymbal's
// span table. An LED of the rug picks one of 64 colours by the bits it sits
// under and scales it by the rug's own weave. No libm call runs after setup()
// and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LatheLight {
const char* NAME = "Lathe Light";
const char* const KNOB_LABELS[4] = {"Finish", "Cymbals", "Feel", "Spread"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int WARM = 300;
constexpr int NCY = 6, NDR = 4, NL = 3;
constexpr int32_t NFOR[5] = {1, 2, 4, 5, 6};

constexpr int32_t CX[NCY] = {44, 20, 12, 48, 44, 12};
constexpr int32_t CY[NCY] = {86, 28, 101, 52, 14, 66};
constexpr int32_t CR[NCY] = {19, 17, 11, 10, 13, 12};
constexpr int32_t CHT[NCY] = {2, 5, 3, 6, 7, 4};
constexpr int32_t HGT[NCY] = {24, 27, 15, 29, 31, 26};
constexpr int32_t BELQ[NCY] = {18, 14, 10, 10, 14, 12};
constexpr int32_t RCV[NCY] = {46, 40, 30, 26, -34, 38};
constexpr int32_t TINT[NCY][3] = {
    {236, 158, 66}, {255, 182, 84}, {250, 190, 96}, {255, 200, 112}, {214, 124, 62}, {246, 172, 78},
};
constexpr int32_t KSP[NCY] = {460, 870, 6468, 1841, 719, 760};
constexpr int32_t KDA[NCY] = {546, 874, 5461, 1820, 1092, 800};
constexpr int32_t KPR[NCY] = {1500, 2700, 0, 3600, 2100, 2550};
constexpr int32_t KRD[NCY] = {137, 364, 2731, 910, 546, 328};
constexpr int32_t KRE[NCY] = {150, 256, 90, 280, 230, 240};

constexpr int32_t DX[NDR] = {27, 25, 40, 51};
constexpr int32_t DY[NDR] = {108, 72, 64, 114};
constexpr int32_t DRR[NDR] = {12, 9, 10, 12};

constexpr int32_t K_P[3] = {600, 3600, 6000};
constexpr int32_t K_WL[3] = {70, 256, 90};
constexpr int32_t K_WB[3] = {0, 40, 256};
constexpr int32_t K_WH[3] = {256, 30, 0};
constexpr int32_t K_KB[3] = {340, 280, 120};
constexpr int32_t K_GAIN[3] = {110, 256, 360};
constexpr int32_t K_BPM[3] = {72, 110, 138};
constexpr int32_t K_GAP[3] = {0, 5461, 21845};
constexpr int32_t K_SPP[3] = {0, 256, 420};

constexpr int32_t BELLK[9] = {64, 128, 64, 128, 256, 128, 64, 128, 64};
constexpr int RQN = 80;

// knobs, opening where the Lab opens them
float finishK = 0.0f;
float cymbalsK = 2.0f;
float feelK = 0.0f;
float spreadK = 0.06f;

static int16_t SN[4097];
static int16_t ST[256], CT[256];
static uint8_t EXPT[256];
static uint8_t ANGT[51 * 51], RQT[51 * 51];
static int8_t SPAN[NCY * 51];

static uint8_t* FB = nullptr;   // the picture, from PFMem
static uint8_t* BASE = nullptr; // the floor, from PFMem
static uint8_t* PIX = nullptr;  // four bytes an LED, from PFMem
static uint8_t* OWN = nullptr;
static uint8_t* ANG = nullptr;
static uint8_t* RQ = nullptr;
static uint8_t* SM = nullptr;
static int32_t* TAB = nullptr;  // each cymbal's tables by angle, from PFMem
static uint16_t* IDX = nullptr; // for a cymbal's LED, where it reads them by angle and by radius, from PFMem
static uint16_t* TI = nullptr;
static uint16_t* QI = nullptr;
static int32_t* DFT = nullptr;
static int32_t* SPT = nullptr;

static uint8_t BRT[NCY * RQN], SWT[NCY * RQN];
static uint8_t HB[NDR * 64];
static int16_t RSW[NCY * RQN];
static int16_t RIM[256 * 3];

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t fv = 0, nkS = 2, ev = 0, gv = 15, ncy = 4;

static int32_t TX[NCY], TY[NCY], VX[NCY], VY[NCY], RG[NCY], P1[NCY], P2[NCY], P3[NCY], BETA[NCY], BOOST[NCY];
static uint8_t DC[256];
static int8_t DDX[256], DDY[256];
static int16_t DSX[256], DSY[256];
static int32_t NDIM = 0;

static int32_t ph = 0, inc = 0, stp = 0, bar = 0, secLeft = 0, secType = 0, fill = 0, first = 1, prevBreak = 0;
static int32_t chokeT = 0, chokeC = 0, swirl = 0;
static int32_t HU[NL], SA[NL], OGEL[NL * 3];
static int32_t fade = 256, phiC = 0, phiT = 0, walk = 0, elC = 13600, elT = 13600;
static int32_t LP[NL], LE[NL];
static int32_t LI[NL], OLI[NL], JT[NL], JC[NL];
static int32_t PXT[NL], PYT[NL], PRT[NL], PXC[NL], PYC[NL], PRC[NL];

static int32_t LC[NL * 3], LX[NL], LY[NL], LZ[NL], HX[NL], HY[NL], HZ[NL], SX[NL], SY[NL], LA[NL];
static int32_t ETX[NCY], ETY[NCY];
static int32_t PCX[NL], PCY[NL], PRI[NL], PRO[NL];
static int32_t CL[NCY * NL * 3];
static int16_t NLA[NL * 256];
static int32_t LUT[64 * 3];
static uint64_t SHM[NL][H];

// the bits of x0 to x1 along a row, clipped to the panel
static inline uint64_t rangeMask(int32_t x0, int32_t x1) {
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (x1 < x0) return 0;
  return (~0ULL >> (63 - x1)) & (~0ULL << x0);
}

static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline int32_t at3(const int32_t* P, int32_t v) {
  return v < 0 ? P[0] + (((P[1] - P[0]) * (v + 256)) >> 8) : P[1] + (((P[2] - P[1]) * v) >> 8);
}

static void gel(int32_t h, int32_t sat, int32_t* out) {
  h %= 1536;
  const int32_t f = h & 255;
  int32_t r, g, b;
  switch (h >> 8) {
    case 0: r = 255; g = f; b = 0; break;
    case 1: r = 255 - f; g = 255; b = 0; break;
    case 2: r = 0; g = 255; b = f; break;
    case 3: r = 0; g = 255 - f; b = 255; break;
    case 4: r = f; g = 0; b = 255; break;
    default: r = 255; g = 0; b = 255 - f;
  }
  out[0] = 255 - (((255 - r) * sat) >> 8);
  out[1] = 255 - (((255 - g) * sat) >> 8);
  out[2] = 255 - (((255 - b) * sat) >> 8);
}

// the floor of the square root, without a branch the data decides inside its loop
static int32_t isqrt(int32_t nn) {
  if (nn <= 0) return 0;
  int32_t r = 0;
  int32_t b = 1 << ((31 - __builtin_clz((uint32_t)nn)) & ~1);
  while (b != 0) {
    const int32_t t = r + b;
    const int32_t ge = -(int32_t)(nn >= t);
    nn -= t & ge;
    r = (r >> 1) + (b & ge);
    b >>= 2;
  }
  return r;
}

static void fixedTables() {
  for (int i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  SN[4096] = SN[0];
  for (int a = 0; a < 256; a++) {
    ST[a] = (int16_t)sinQ(a * 256);
    CT[a] = (int16_t)cosQ(a * 256);
  }
  int64_t v = 255 * 65536;
  for (int i = 0; i < 256; i++) {
    EXPT[i] = (uint8_t)((v + 32768) >> 16);
    v = (v * 63520) >> 16;
  }
  for (int dy = -25; dy <= 25; dy++) {
    for (int dx = -25; dx <= 25; dx++) {
      int32_t best = 0, bd = -2147483647;
      for (int a = 0; a < 256; a++) {
        const int32_t d = dx * CT[a] + dy * ST[a];
        if (d > bd) {
          bd = d;
          best = a;
        }
      }
      const int k = (dy + 25) * 51 + dx + 25;
      ANGT[k] = (uint8_t)(dx == 0 && dy == 0 ? 0 : best);
      RQT[k] = (uint8_t)isqrt((dx * dx + dy * dy) * 16);
    }
  }
  for (int c = 0; c < NCY; c++) {
    const int32_t r = CR[c];
    for (int dy = -25; dy <= 25; dy++) {
      int32_t hw = -1;
      for (int dx = 0; dx <= r; dx++)
        if (dx * dx + dy * dy <= r * r + r) hw = dx;
      SPAN[c * 51 + dy + 25] = (int8_t)hw;
    }
  }
}

static void rebuild() {
  const int32_t n = ncy;
  for (int i = 0; i < W * H; i++) OWN[i] = 255;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      int32_t top = -1, th = -1;
      for (int c = 0; c < n; c++) {
        const int32_t dx = x - CX[c], dy = y - CY[c], r = CR[c];
        if (dx < -25 || dx > 25 || dy < -25 || dy > 25) continue;
        if (dx * dx + dy * dy > r * r + r) continue;
        if (CHT[c] > th) {
          th = CHT[c];
          top = c;
        }
      }
      if (top >= 0) {
        const int k = (y - CY[top] + 25) * 51 + x - CX[top] + 25;
        OWN[i] = (uint8_t)top;
        ANG[i] = ANGT[k];
        RQ[i] = RQT[k];
        TI[i] = (uint16_t)(top * 768 + ANGT[k] * 3);
        QI[i] = (uint16_t)(top * RQN + RQT[k]);
        continue;
      }
      int32_t dr = -1;
      for (int d = 0; d < NDR; d++) {
        const int32_t dx = x - DX[d], dy = y - DY[d], r = DRR[d];
        if (dx * dx + dy * dy <= r * r + r) dr = d;
      }
      const int j = i * 3;
      if (dr >= 0) {
        const int k = (y - DY[dr] + 25) * 51 + x - DX[dr] + 25;
        ANG[i] = ANGT[k];
        RQ[i] = RQT[k];
        OWN[i] = (uint8_t)((RQ[i] >= DRR[dr] * 4 - 5 ? 16 : 8) + dr);
        BASE[j] = BASE[j + 1] = BASE[j + 2] = (uint8_t)((HB[dr * 64 + RQ[i]] * 2 + 1) / 3);
      } else {
        const int32_t ex = x < 63 - x ? x : 63 - x, ey = y < 127 - y ? y : 127 - y;
        const int32_t edge = ex < ey ? ex : ey;
        int32_t v;
        if (edge < 2)
          v = 22;
        else if (edge < 5)
          v = edge == 3 ? 92 : 50;
        else
          v = 74 + ((x * 7 + y * 13) & 3) * 3 + (((x + y) >> 1) & 1) * 4;
        BASE[j] = (uint8_t)(v + 4);
        BASE[j + 1] = (uint8_t)v;
        BASE[j + 2] = (uint8_t)(v - 3 > 0 ? v - 3 : 0);
      }
    }
  }
}

static void profiles() {
  for (int c = 0; c < NCY; c++) {
    const int32_t top = CR[c] * 4, bq = BELQ[c];
    for (int q = 0; q < RQN; q++) {
      int32_t b, w;
      if (q < bq) {
        b = 226 - (q * 30) / bq;
        w = 0;
      } else if (q < bq + 4) {
        b = 118;
        w = 0;
      } else {
        const int32_t ripple = (sinQ(q * 4681) * 14) >> 14;
        b = (c == 4 ? 150 : 172) + ripple;
        w = q < bq + 10 ? ((q - bq - 4) * 256) / 6 : 256;
        if (q >= top - 3) {
          b = c == 4 ? 190 : 122;
          w = 180;
        }
      }
      BRT[c * RQN + q] = (uint8_t)b;
      SWT[c * RQN + q] = (uint8_t)(w > 255 ? 255 : w);
    }
  }
  for (int d = 0; d < NDR; d++) {
    for (int q = 0; q < 64; q++) {
      int32_t v = 150 + (q * 40) / (DRR[d] * 4);
      if (q < 10) v -= 30;
      HB[d * 64 + q] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

static int32_t aimAt(int c) {
  const int32_t dx = 32 - CX[c], dy = 170 - CY[c];
  int32_t best = 0, bd = -2147483647;
  for (int a = 0; a < 256; a++) {
    const int32_t d = dx * CT[a] + dy * ST[a];
    if (d > bd) {
      bd = d;
      best = a;
    }
  }
  return best * 256;
}

static void hit(int c, int32_t str) {
  if (c >= ncy) {
    if (ncy > 2) return;
    c %= ncy;
  }
  const int32_t g = at3(K_GAIN, ev);
  const int32_t imp = (((((980 * str) >> 8) * KRE[c]) >> 8) * g) >> 8;
  const int32_t b = BETA[c] + rndi(4096) - 2048;
  VX[c] -= (imp * cosQ(b)) >> 14;
  VY[c] -= (imp * sinQ(b)) >> 14;
  int32_t rg = (str * KRE[c] * g) >> 8;
  if (rg > 65536) rg = 65536;
  if (rg > RG[c]) RG[c] = rg;
}

static void section() {
  const int32_t f = ev;
  const bool wasBreak = secType == 2 && !first;
  const int32_t r = rndi(256);
  const int32_t heavy = (f + 256) >> 3;
  if (!first && !wasBreak && r < 22) {
    secType = 2;
    secLeft = 1 + rndi(2);
  } else {
    secType = r < 22 + heavy ? 3 : rndi(2);
    secLeft = 4 + rndi(2) * 4;
  }
  int32_t bpm = at3(K_BPM, f) + rndi(17) - 8;
  if (secType == 3) bpm -= 10;
  inc = (bpm * 65536) / 1800;
  fill = rndi(512) < f + 256 ? 1 : 0;
  int32_t gc[3];
  for (int l = 0; l < NL; l++) {
    gel(HU[l] >> 4, SA[l], gc);
    for (int k = 0; k < 3; k++) OGEL[l * 3 + k] = (OGEL[l * 3 + k] * (256 - fade) + gc[k] * fade) >> 8;
  }
  const int32_t h0 = rndi(1536), hs = (256 + rndi(384)) * (rndi(2) ? 1 : -1);
  for (int l = 0; l < NL; l++) {
    HU[l] = ((h0 + 1536 + l * hs) % 1536) << 4;
    SA[l] = l == 1 ? 120 + rndi(136) : 200 + rndi(56);
  }
  for (int l = 0; l < NL; l++) OLI[l] = LI[l];
  const int32_t low = rndi(4) == 0 ? rndi(NL) : -1;
  for (int l = 0; l < NL; l++) {
    LI[l] = secType == 2 ? (l == 1 ? 256 : 40) : l == low ? 70 : 190 + rndi(67);
    JT[l] = rndi(4097) - 2048;
    PXT[l] = (8 + rndi(49)) << 8;
    PYT[l] = (14 + rndi(101)) << 8;
    PRT[l] = (30 + rndi(17)) << 8;
  }
  fade = first ? 256 : 0;
  phiT = rndi(65536);
  elT = 12000 + rndi(3400);
  if (first) {
    phiC = phiT;
    elC = elT;
    for (int l = 0; l < NL; l++) {
      OLI[l] = LI[l];
      JC[l] = JT[l];
      PXC[l] = PXT[l];
      PYC[l] = PYT[l];
      PRC[l] = PRT[l];
    }
  }
  walk = (14 + rndi(27)) * (rndi(2) ? 1 : -1);
  prevBreak = wasBreak ? 1 : 0;
  first = 0;
}

static void eighth() {
  const int32_t f = ev, st = stp, t = secType;
  if (st == 0 && bar == 0) {
    if (t != 2) {
      hit(1, 255);
      if (prevBreak) {
        hit(5, 255);
        hit(3, 230);
        hit(4, 230);
        hit(0, 200);
      } else if (f > 0 && rndi(256) < f)
        hit(5, 220);
      if (!prevBreak && t != 3 && rndi(5) == 0) {
        chokeC = 1;
        chokeT = 30 + rndi(40);
      }
    }
    return;
  }
  if (t == 2) return;
  if (fill && secLeft == 1 && st >= 4) return;
  const int32_t busy = (f + 256) >> 1;
  if (t == 0) {
    const int32_t open = rndi(1024) < busy ? 1 : 0;
    hit(2, open ? 230 : (st & 1) ? 80 : 140);
    if (st == 0 && (bar & 3) == 0) hit(1, 200);
  } else if (t == 1) {
    if ((st & 1) == 0)
      hit(0, 170);
    else if (rndi(512) < busy)
      hit(0, 100);
    if (st == 2 || st == 6) hit(2, 50);
  } else {
    if ((st & 1) == 0) hit(1, 150);
    if ((st == 2 || st == 6) && f > 0) hit(4, 120 + (f >> 1));
  }
  if (rndi(4096) < busy) hit(3, 220);
  if (f > 64 && st == 0 && rndi(256) < f) hit(5, 200);
}

static void tick() {
  ph += inc;
  while (ph >= 65536) {
    ph -= 65536;
    eighth();
    stp = (stp + 1) & 7;
    if (stp == 0) {
      bar++;
      secLeft--;
      if (secLeft <= 0) {
        section();
        bar = 0;
      }
    }
  }
  if (chokeT > 0 && --chokeT == 0) {
    RG[chokeC] = 0;
    BOOST[chokeC] = 14;
  }
  if (ev < 0) {
    swirl = (swirl + 700) & 65535;
    const int32_t m = (-ev * 3) >> 8;
    VX[0] += (m * cosQ(swirl)) >> 14;
    VY[0] += (m * sinQ(swirl)) >> 14;
    if (RG[0] < (-ev << 6)) RG[0] = -ev << 6;
  }
  for (int c = 0; c < NCY; c++) {
    int32_t vx = VX[c], vy = VY[c];
    const int32_t tx = TX[c], ty = TY[c];
    const int32_t nvx = vx - ((KSP[c] * tx) >> 16) - ((KDA[c] * vx) >> 16) - ((KPR[c] * vy) >> 16);
    const int32_t nvy = vy - ((KSP[c] * ty) >> 16) - ((KDA[c] * vy) >> 16) + ((KPR[c] * vx) >> 16);
    vx = nvx;
    vy = nvy;
    if (BOOST[c] > 0) {
      BOOST[c]--;
      vx = (vx * 200) >> 8;
      vy = (vy * 200) >> 8;
      TX[c] = (tx * 230) >> 8;
      TY[c] = (ty * 230) >> 8;
    }
    VX[c] = vx;
    VY[c] = vy;
    TX[c] += vx;
    TY[c] += vy;
    RG[c] -= (RG[c] * KRD[c]) >> 16;
    P1[c] = (P1[c] + 5134 + c * 311) & 65535;
    P2[c] = (P2[c] + 6881 - c * 257) & 65535;
    P3[c] = (P3[c] + 3011) & 65535;
  }
  phiT = (phiT + walk) & 65535;
  const int32_t sd = ((phiT - phiC + 32768) & 65535) - 32768;
  phiC = (phiC + (sd >> 7)) & 65535;
  elC += (elT - elC) >> 7;
  for (int l = 0; l < NL; l++) {
    JC[l] += (JT[l] - JC[l]) >> 7;
    PXC[l] += (PXT[l] - PXC[l]) >> 7;
    PYC[l] += (PYT[l] - PYC[l]) >> 7;
    PRC[l] += (PRT[l] - PRC[l]) >> 7;
  }
  for (int l = 0; l < NL; l++) {
    LP[l] = (LP[l] + 23 + l * 9) & 65535;
    LE[l] = (LE[l] + 17 + l * 6) & 65535;
  }
  if (fade < 256) fade += 2;
}

void setup() {
  fixedTables();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!BASE) BASE = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!PIX) PIX = (uint8_t*)PFMem::alloc((size_t)W * H * 4);
  if (!TAB) TAB = (int32_t*)PFMem::alloc((size_t)NCY * 256 * 3 * 2 * sizeof(int32_t));
  if (!IDX) IDX = (uint16_t*)PFMem::alloc((size_t)W * H * 2 * sizeof(uint16_t));
  if (IDX) {
    TI = IDX;
    QI = IDX + W * H;
  }
  if (PIX) {
    OWN = PIX;
    ANG = PIX + W * H;
    RQ = PIX + 2 * W * H;
    SM = PIX + 3 * W * H;
  }
  if (TAB) {
    DFT = TAB;
    SPT = TAB + NCY * 256 * 3;
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &finishK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cymbalsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &feelK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &spreadK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !BASE || !PIX || !TAB || !IDX) return;
  fv = knob256(finishK, -256, 256);
  int32_t nk = (knob256(cymbalsK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  ev = knob256(feelK, -256, 256);
  gv = knob256(spreadK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    profiles();
    for (int c = 0; c < NCY; c++) {
      BETA[c] = aimAt(c);
      P1[c] = rndi(65536);
      P2[c] = rndi(65536);
    }
    for (int l = 0; l < NL; l++) {
      LP[l] = rndi(65536);
      LE[l] = rndi(65536);
    }
    int32_t nd = 0;
    for (int c = 0; c < NCY; c++) {
      const int32_t m = (CR[c] * CR[c]) / 6, rmin = (BELQ[c] >> 2) + 2, rmax = CR[c] - 1;
      for (int k = 0; k < m && nd < 256; k++) {
        const int32_t a = rndi(65536);
        const int32_t rr = rmin + rndi(rmax - rmin + 1);
        DC[nd] = (uint8_t)c;
        DDX[nd] = (int8_t)((rr * cosQ(a) + 8192) >> 14);
        DDY[nd] = (int8_t)((rr * sinQ(a) + 8192) >> 14);
        const int32_t sx = (((rr << 14) / RCV[c]) * cosQ(a)) >> 14;
        const int32_t sy = (((rr << 14) / RCV[c]) * sinQ(a)) >> 14;
        DSX[nd] = (int16_t)(sx + rndi(6001) - 3000);
        DSY[nd] = (int16_t)(sy + rndi(6001) - 3000);
        nd++;
      }
    }
    NDIM = nd;
    ncy = NFOR[nk];
    nkS = nk;
    rebuild();
    section();
    bar = 0;
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nk != nkS) {
    nkS = nk;
    ncy = NFOR[nk];
    rebuild();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

static inline int32_t pool(int l, int32_t x, int32_t y) {
  const int32_t dx = x - PCX[l], dy = y - PCY[l];
  const int32_t d2 = dx * dx + dy * dy;
  return d2 >= PRO[l] ? 0 : d2 <= PRI[l] ? 256 : 128;
}

static void blob(int c, int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  for (int j = -1; j <= 1; j++) {
    const int32_t yy = y + j;
    if (yy < 0 || yy >= H) continue;
    for (int k = -1; k <= 1; k++) {
      const int32_t xx = x + k;
      if (xx < 0 || xx >= W) continue;
      const int i = yy * W + xx;
      if (OWN[i] != c) continue;
      const int32_t kv = BELLK[(j + 1) * 3 + k + 1];
      const int o = i * 3;
      const int32_t nr = FB[o] + ((r * kv) >> 8), ng = FB[o + 1] + ((g * kv) >> 8), nb = FB[o + 2] + ((b * kv) >> 8);
      FB[o] = (uint8_t)(nr > 255 ? 255 : nr);
      FB[o + 1] = (uint8_t)(ng > 255 ? 255 : ng);
      FB[o + 2] = (uint8_t)(nb > 255 ? 255 : nb);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !BASE || !PIX || !TAB || !IDX) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t n = ncy, f = fv;
  const int32_t gap = at3(K_GAP, gv);
  for (int l = 0; l < NL; l++) {
    int32_t gc[3];
    gel(HU[l] >> 4, SA[l], gc);
    for (int k = 0; k < 3; k++) LC[l * 3 + k] = (OGEL[l * 3 + k] * (256 - fade) + gc[k] * fade) >> 8;
    const int32_t li = (OLI[l] * (256 - fade) + LI[l] * fade) >> 8;
    for (int k = 0; k < 3; k++) LC[l * 3 + k] = (LC[l * 3 + k] * li) >> 8;
    const int32_t phi = (phiC + (l - 1) * gap + JC[l] + ((sinQ(LP[l]) * 2500) >> 14)) & 65535;
    LA[l] = phi;
    const int32_t se = elC + ((sinQ(LE[l]) * 900) >> 14);
    const int32_t ce = isqrt(268435456 - se * se);
    const int32_t lx = (ce * cosQ(phi)) >> 14, ly = (ce * sinQ(phi)) >> 14, lz = se;
    LX[l] = lx;
    LY[l] = ly;
    LZ[l] = lz;
    const int32_t hz0 = lz + 16384;
    const int32_t m = isqrt(lx * lx + ly * ly + hz0 * hz0);
    HX[l] = (lx * 16384) / m;
    HY[l] = (ly * 16384) / m;
    HZ[l] = (hz0 * 16384) / m;
    SX[l] = (HX[l] * 16384) / HZ[l];
    SY[l] = (HY[l] * 16384) / HZ[l];
  }
  const int32_t spp = at3(K_SPP, gv);
  for (int l = 0; l < NL; l++) {
    const int32_t px = PXC[1] + (((PXC[l] - PXC[1]) * spp) >> 8), py = PYC[1] + (((PYC[l] - PYC[1]) * spp) >> 8);
    PCX[l] = ((px + ((sinQ(LP[l] * 3) * 2048) >> 14)) >> 4) + 8;
    PCY[l] = ((py + ((cosQ(LE[l] * 3) * 3072) >> 14)) >> 4) + 8;
    const int32_t ri = (PRC[l] >> 4) - 8, ro = (PRC[l] >> 4) + 8;
    PRI[l] = ri * ri;
    PRO[l] = ro * ro;
  }
  for (int k = 0; k < 64; k++) {
    int32_t r = 20, g = 20, b = 22;
    for (int l = 0; l < NL; l++) {
      if ((k >> l) & 1) {
        r += LC[l * 3];
        g += LC[l * 3 + 1];
        b += LC[l * 3 + 2];
      }
      if ((k >> (l + 3)) & 1) {
        r += LC[l * 3] >> 1;
        g += LC[l * 3 + 1] >> 1;
        b += LC[l * 3 + 2] >> 1;
      }
    }
    LUT[k * 3] = r;
    LUT[k * 3 + 1] = g;
    LUT[k * 3 + 2] = b;
  }
  const int32_t P = at3(K_P, f), wL = at3(K_WL, f), wB = at3(K_WB, f), wH = at3(K_WH, f), kb = at3(K_KB, f);
  for (int l = 0; l < NL; l++) {
    for (int a = 0; a < 256; a++) NLA[l * 256 + a] = (int16_t)(LZ[l] + ((4000 * ((CT[a] * LX[l] + ST[a] * LY[l]) >> 14)) >> 14));
  }
  for (int c = 0; c < n; c++) {
    const int32_t rg8 = RG[c] >> 8;
    const int32_t sh = (rg8 * 1100) >> 8;
    const int32_t tx = TX[c] + ((sh * sinQ(P1[c])) >> 14), ty = TY[c] + ((sh * sinQ(P2[c])) >> 14);
    ETX[c] = tx;
    ETY[c] = ty;
    const int32_t pe = (P * (256 - ((rg8 * 150) >> 8))) >> 8;
    const int32_t tr = (TINT[c][0] * kb) >> 8, tg = (TINT[c][1] * kb) >> 8, tb = (TINT[c][2] * kb) >> 8;
    const int base = c * 768;
    for (int l = 0; l < NL; l++) {
      const int32_t pf = 72 + ((pool(l, CX[c] * 16 + 8, CY[c] * 16 + 8) * 184) >> 8);
      for (int k = 0; k < 3; k++) CL[(c * NL + l) * 3 + k] = (LC[l * 3 + k] * pf) >> 8;
    }
    int32_t GX[NL], GY[NL], TT[NL];
    for (int l = 0; l < NL; l++) {
      GX[l] = HX[l] + ((tx * HZ[l]) >> 14);
      GY[l] = HY[l] + ((ty * HZ[l]) >> 14);
      TT[l] = (tx * LX[l] + ty * LY[l]) >> 14;
    }
    for (int a = 0; a < 256; a++) {
      const int32_t sa = ST[a], ca = CT[a];
      int32_t sr = 0, sg = 0, sb = 0;
      for (int l = 0; l < NL; l++) {
        const int32_t d = (GY[l] * ca - GX[l] * sa) >> 14;
        const int32_t idx = (((d * d) >> 14) * pe) >> 10;
        const int32_t e = idx < 256 ? EXPT[idx] : 0;
        const int cl = (c * NL + l) * 3;
        const int32_t lr = CL[cl], lg = CL[cl + 1], lb = CL[cl + 2];
        sr += lr * e;
        sg += lg * e;
        sb += lb * e;
      }
      const int o = base + a * 3;
      SPT[o] = (sr * wL) >> 16;
      SPT[o + 1] = (sg * wL) >> 16;
      SPT[o + 2] = (sb * wL) >> 16;
      if (a & 3) {
        DFT[o] = DFT[o - 3];
        DFT[o + 1] = DFT[o - 2];
        DFT[o + 2] = DFT[o - 1];
        continue;
      }
      int32_t dr = 0, dg = 0, db = 0;
      for (int l = 0; l < NL; l++) {
        const int cl = (c * NL + l) * 3;
        int32_t nl = NLA[l * 256 + a] - TT[l];
        if (nl < 0) nl = 0;
        dr += (CL[cl] * nl) >> 14;
        dg += (CL[cl + 1] * nl) >> 14;
        db += (CL[cl + 2] * nl) >> 14;
      }
      DFT[o] = ((56 + ((dr * 120) >> 8)) * tr) >> 8;
      DFT[o + 1] = ((56 + ((dg * 120) >> 8)) * tg) >> 8;
      DFT[o + 2] = ((56 + ((db * 120) >> 8)) * tb) >> 8;
    }
    const int sw = c * RQN;
    for (int q = 0; q < RQN; q++) {
      const int32_t wv = (rg8 * sinQ(q * 2900 - P3[c] * 4)) >> 14;
      RSW[sw + q] = (int16_t)((SWT[sw + q] * (256 + ((wv * 110) >> 8))) >> 8);
    }
  }
  for (int a = 0; a < 256; a++) {
    int32_t r = 0, g = 0, b = 0;
    for (int l = 0; l < NL; l++) {
      const int32_t ad = ((a - (LA[l] >> 8) + 128) & 255) - 128;
      const int32_t idx = (ad * ad * 227) >> 8;
      const int32_t e = idx < 256 ? EXPT[idx] : 0;
      r += LC[l * 3] * e;
      g += LC[l * 3 + 1] * e;
      b += LC[l * 3 + 2] * e;
    }
    RIM[a * 3] = (int16_t)(r >> 8);
    RIM[a * 3 + 1] = (int16_t)(g >> 8);
    RIM[a * 3 + 2] = (int16_t)(b >> 8);
  }
  // each light's shadows, one bit an LED along each row
  for (int l = 0; l < NL; l++)
    for (int y = 0; y < H; y++) SHM[l][y] = 0;
  for (int l = 0; l < NL; l++) {
    for (int c = 0; c < n; c++) {
      const int32_t r = CR[c];
      const int32_t cx = CX[c] + (((-HGT[c] * LX[l] * 16) / LZ[l] + 8) >> 4);
      const int32_t cy = CY[c] + (((-HGT[c] * LY[l] * 16) / LZ[l] + 8) >> 4);
      for (int32_t y = cy - r; y <= cy + r; y++) {
        if (y < 0 || y >= H) continue;
        const int32_t hw = SPAN[c * 51 + y - cy + 25];
        SHM[l][y] |= rangeMask(cx - hw, cx + hw);
      }
    }
  }
  // the glints first, into FB, which stays zero everywhere else: each cymbal LED adds its glint and clears it below
  for (int c = 0; c < n; c++) {
    const int32_t tx = ETX[c], ty = ETY[c], cx = CX[c], cy = CY[c];
    const int32_t bq = BELQ[c];
    for (int l = 0; l < NL; l++) {
      const int cl = (c * NL + l) * 3;
      const int32_t lr = CL[cl], lg = CL[cl + 1], lb = CL[cl + 2];
      const int32_t gx = SX[l] + tx, gy = SY[l] + ty;
      const int32_t bx = (7 * 16 * gx) >> 14, by = (7 * 16 * gy) >> 14;
      if (bx * bx + by * by < bq * bq * 16) blob(c, cx + ((bx + 8) >> 4), cy + ((by + 8) >> 4), (lr * 200) >> 8, (lg * 200) >> 8, (lb * 200) >> 8);
      if (wB > 0) {
        const int32_t mx = (RCV[c] * 16 * gx) >> 14, my = (RCV[c] * 16 * gy) >> 14;
        const int32_t lim = (CR[c] - 1) * 16;
        if (mx * mx + my * my < lim * lim && mx * mx + my * my > bq * bq * 16) {
          blob(c, cx + ((mx + 8) >> 4), cy + ((my + 8) >> 4), (lr * wB) >> 8, (lg * wB) >> 8, (lb * wB) >> 8);
        }
      }
    }
  }
  if (wH > 0) {
    for (int k = 0; k < NDIM; k++) {
      const int c = DC[k];
      if (c >= n) continue;
      const int32_t sx = DSX[k] - ETX[c], sy = DSY[k] - ETY[c];
      int32_t r = 0, g = 0, b = 0;
      for (int l = 0; l < NL; l++) {
        const int32_t ex = sx - SX[l], ey = sy - SY[l];
        if (ex > 2731 || ex < -2731 || ey > 2731 || ey < -2731) continue;
        const int32_t idx = (((ex * ex + ey * ey) >> 14) * 9) >> 4;
        if (idx >= 256) continue;
        const int32_t e = EXPT[idx];
        const int cl = (c * NL + l) * 3;
        r += CL[cl] * e;
        g += CL[cl + 1] * e;
        b += CL[cl + 2] * e;
      }
      if (r + g + b < 6000) continue;
      blob(c, CX[c] + DDX[k], CY[c] + DDY[k], ((r >> 8) * wH) >> 8, ((g >> 8) * wH) >> 8, ((b >> 8) * wH) >> 8);
    }
  }
  for (int y = 0; y < H; y++) {
    const int32_t qy = y * 16 + 8;
    // along this row, the pools that light each LED fully and those whose rim it is on, less the shadows
    uint64_t FL[NL], RM[NL];
    for (int l = 0; l < NL; l++) {
      FL[l] = RM[l] = 0;
      const int32_t dy = qy - PCY[l], dy2 = dy * dy;
      const int32_t ro = PRO[l] - dy2;
      if (ro <= 0) continue;
      int32_t m = isqrt(ro - 1);
      const int32_t xo0 = (PCX[l] - m - 8 + 15) >> 4, xo1 = (PCX[l] + m - 8) >> 4;
      const int32_t ri = PRI[l] - dy2;
      int32_t xi0 = xo1 + 1, xi1 = xo1;
      if (ri >= 0) {
        m = isqrt(ri);
        xi0 = (PCX[l] - m - 8 + 15) >> 4;
        xi1 = (PCX[l] + m - 8) >> 4;
      }
      const uint64_t full = rangeMask(xi0, xi1);
      FL[l] = full & ~SHM[l][y];
      RM[l] = rangeMask(xo0, xo1) & ~full & ~SHM[l][y];
    }
    for (int x = 0; x < W; x++) {
      const int i = y * W + x, j = i * 3;
      const int32_t o = OWN[i];
      if (o < 8) {
        const int t = TI[i], qi = QI[i];
        const int32_t w = RSW[qi], b = BRT[qi];
        int32_t r = (b * DFT[t] + w * SPT[t]) >> 8;
        int32_t g = (b * DFT[t + 1] + w * SPT[t + 1]) >> 8;
        int32_t bl = (b * DFT[t + 2] + w * SPT[t + 2]) >> 8;
        r = (r > 255 ? 255 : r) + FB[j];
        g = (g > 255 ? 255 : g) + FB[j + 1];
        bl = (bl > 255 ? 255 : bl) + FB[j + 2];
        FB[j] = FB[j + 1] = FB[j + 2] = 0;
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
        continue;
      }
      if (o >= 16 && o != 255) {
        const int a = ANG[i] * 3;
        const int32_t r = 34 + RIM[a], g = 34 + RIM[a + 1], b = 40 + RIM[a + 2];
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
        continue;
      }
      const int k = ((int)((FL[0] >> x) & 1) | (int)((FL[1] >> x) & 1) << 1 | (int)((FL[2] >> x) & 1) << 2 | (int)((RM[0] >> x) & 1) << 3 |
                     (int)((RM[1] >> x) & 1) << 4 | (int)((RM[2] >> x) & 1) << 5) * 3;
      const int32_t lr = LUT[k], lg = LUT[k + 1], lb = LUT[k + 2];
      const int32_t r = (BASE[j] * lr * 3) >> 10, g = (BASE[j + 1] * lg * 3) >> 10, b = (BASE[j + 2] * lb * 3) >> 10;
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  // the nut on each stand
  for (int c = 0; c < n; c++) {
    if (OWN[CY[c] * W + CX[c]] != c) continue;
    PFCanvas::setPixel(CX[c], CY[c], 150, 150, 160);
  }
  PFCanvas::present();
}

}  // namespace LatheLight
