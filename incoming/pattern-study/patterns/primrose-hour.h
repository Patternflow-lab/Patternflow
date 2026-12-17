// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Primrose Hour
// Author:  patternflow-lab
// Lineage: the opening of evening primrose flowers (Oenothera) at dusk, where a bud opens in a minute or two once the light falls, the petals unrolling in visible jerks out of a twisted cone, and each flower lasts about a night before it wilts; the flowering spike, which opens a few buds a night from the bottom up, set round the stalk in a spiral; original, pattern round 571
// Twin:    incoming/pattern-study/patterns/primrose-hour.js (the JavaScript is the source of truth)
//
// The device's copy of Primrose Hour, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A tick walks at most eight stalks of
// fourteen buds each through their states and places each flower, and steers
// three moths. A frame copies the sky, which is laid again only when the phase
// of the night moves on, then draws each stalk far to near: the stem a row at
// a time, and each leaf, bract, pod, bud, tube and sepal as a blade, which
// steps two sums along each row and reads one table for its width an LED. A
// flower's outline is 17 values, or 128 directions while it wilts; each LED
// inside the petals' reach is an atan from a table, one multiply against the
// outline and a square root from a table, and each LED of the halo another
// multiply and two reads. A spike holds two to four flowers at a time, so the
// panel holds sixteen open at most. The halo's added light saturates at 255,
// so the light is summed in a 64 x 128 x 3 byte buffer, and the sky is kept in
// a second; setup() takes both from PFMem, 24 KB each. No libm call runs after
// setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PrimroseHour {
const char* NAME = "Primrose Hour";
const char* const KNOB_LABELS[4] = {"Wait", "Spikes", "Cup", "Wilt"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 33333;
constexpr int NS = 8;
constexpr int NN = 14;
constexpr int NL = 9;
constexpr int NM = 3;
constexpr int32_t GY = 123;
constexpr int32_t HZ = 117;
constexpr int32_t NLB = 1800;
constexpr int32_t OPN = 120;
constexpr int32_t FTK = 27;
constexpr int32_t GRT = 150;
constexpr int32_t FDT = 90;
constexpr int WARM = 1800 + 420;
constexpr int32_t BUD = 0, OPENING = 1, OPEN = 2, WILTING = 3, FALLING = 4, POD = 5;

// knobs, opening where the Lab opens them
float waitK = 0.0f;
float spikesK = 2.0f;
float cupK = 0.0f;
float wiltK = 0.06f;

static int16_t SIN[1025];
static int16_t ATN[257];
static int32_t RCP[641];
static int16_t SQT[1024];
static int16_t PRF[5 * 257];
static int16_t SWL[257], SEAM[257], SEPF[257], OPF[257];
static int16_t DK[257], TG[257];
static int16_t HALO[411];
static int16_t SKT4[H], SKB[H * 3];

static uint8_t* buf = nullptr;  // the light, 64 x 128 x 3, from PFMem
static uint8_t* sky = nullptr;  // the sky as it stands at phase skyP, the same size, from PFMem
static int32_t skyP = -1;

static int init = 0;
static int32_t acc = 0;
static uint32_t T = 0;
static uint32_t rs = 1;
static int32_t n = 3;
static int32_t PT = 0, NLc = NLB, NC = 0, MT = 400, GT = 900, GA = 0, GS = 0;
static int32_t k1 = 0, k3 = 0, k4 = 15;
static int32_t SX[NS], SXT[NS], STP[NS], SLE[NS], SSC[NS], SST[NS], SQ[NS], SF[NS], SR[NS], SW1[NS], SW2[NS], SV1[NS],
    SV2[NS], SOR[NS], SPH[NS];
static int32_t LV[NS * NL], LA[NS * NL], LL[NS * NL];
static int32_t NV[NS * NN], NSD[NS * NN], NR[NS * NN], NZ[NS * NN], NTH[NS * NN], NST[NS * NN], NQ[NS * NN],
    NA[NS * NN], NON[NS * NN], NNOD[NS * NN], NOX[NS * NN], NDZ[NS * NN];
static int32_t MX[NM], MY[NM], MVX[NM], MVY[NM], MST[NM], MTG[NM], MTM[NM], MVS[NM], MW[NM];
static int32_t FX[NS * NN], FY[NS * NN];
static int32_t EDR[128], IRE[128], R2E[128];
static int32_t EA[17], RA[17], IA[17], FB[17];
// (1 << 24) / max(i * i, 16), the division the outline makes 128 times a wilting flower
static int32_t RQ[257];

static inline uint32_t rnd32() { return esp_random(); }

static inline int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)v)) & ~1), res = 0;
  while (bit) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else
      res >>= 1;
    bit >>= 2;
  }
  return res;
}
static inline int32_t hash8(int32_t v) { return (int32_t)(((uint32_t)v * 2654435761u) >> 24); }
static inline int32_t ss8(int32_t t) { return (t * t * (768 - 2 * t)) >> 16; }
static inline int32_t sin10(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cos10(int32_t a) { return SIN[(a + 256) & 1023]; }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }

static int32_t bin128(int32_t x, int32_t y) {
  int32_t ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  while (ax > 640 || ay > 640) {
    ax >>= 1;
    ay >>= 1;
  }
  int32_t a;
  if (ax >= ay)
    a = ATN[(ay * RCP[ax]) >> 8];
  else
    a = 256 - ATN[(ax * RCP[ay]) >> 8];
  if (x < 0) a = 512 - a;
  if (y < 0) a = 1024 - a;
  return (a >> 3) & 127;
}

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  SIN[1024] = SIN[0];
  for (int t = 0; t <= 256; t++) {
    const int32_t num = t * (256 - t);
    const int32_t f = 16037 + ((4345 * t) >> 8);
    ATN[t] = (int16_t)(((t * 128) >> 8) + ((((num * f) >> 16) * 163) >> 16));
  }
  RCP[0] = 65536;
  for (int i = 1; i <= 640; i++) RCP[i] = 65536 / i;
  for (int i = 0; i < 1024; i++) SQT[i] = (int16_t)isqrt(i * 1024);
  for (int i = 0; i <= 256; i++) RQ[i] = (1 << 24) / (i * i > 16 ? i * i : 16);
  for (int t = 0; t <= 256; t++) {
    const int32_t lf = t < 85 ? (t * 256) / 85 : ((256 - t) * 256) / 171;
    PRF[t] = (int16_t)isqrt(lf * 256);
    PRF[257 + t] = (int16_t)(t < 80 ? 150 + (106 * t) / 80 : ((256 - t) * 256) / 176);
    PRF[514 + t] = (int16_t)(t < 24 ? 120 + t * 5 : t > 220 ? ((256 - t) * 240) / 36 : 240);
    PRF[771 + t] = 256;
    PRF[1028 + t] = (int16_t)(256 - ((t * 200) >> 8));
  }
  for (int q = 0; q <= 256; q++) {
    SWL[q] = (int16_t)(q < 64 ? (q * 90) >> 6 : 90);
    SEAM[q] = (int16_t)(q < 64 ? q * 4 : q < 96 ? 256 - (q - 64) * 8 : 0);
    SEPF[q] = (int16_t)(q < 64 ? 0 : q < 90 ? ss8(((q - 64) * 256) / 26) : 256);
    int32_t o = 0;
    if (q >= 84) {
      const int32_t j = q - 84;
      const int32_t k = j / 43, f = j - k * 43;
      const int32_t lo = k * 64,
                    step = f < 12 ? (ss8((f * 256) / 12) * 270) >> 8 : f < 20 ? 270 - (((f - 12) * 14) >> 3) : 256;
      o = lo + ((64 * step) >> 8);
      if (k >= 4) o = 256;
    }
    OPF[q] = (int16_t)(o > 256 ? 256 : o);
  }
  for (int p = 0; p <= 256; p++) {
    DK[p] = (int16_t)(p < 90    ? ss8((p * 256) / 90)
                      : p < 150 ? 256
                      : p < 220 ? 256 - ss8(((p - 150) * 256) / 70)
                                : 0);
    TG[p] = (int16_t)(p < 220 ? (p * 656) / 220 : 656);
  }
  for (int y = 0; y < H; y++) {
    const int32_t t = y <= HZ ? (y * 256) / HZ : ((H - 1 - y) * 256) / (H - 1 - HZ);
    const int32_t t2 = (t * t) >> 8;
    SKT4[y] = (int16_t)((t2 * t2) >> 8);
    SKB[y * 3] = (int16_t)(2 + ((t2 * 6) >> 8));
    SKB[y * 3 + 1] = (int16_t)(3 + ((t2 * 5) >> 8));
    SKB[y * 3 + 2] = (int16_t)(9 + ((t2 * 8) >> 8));
  }
  for (int u = 0; u <= 410; u++) {
    const int32_t d = u < 180 ? 0 : u - 180;
    int32_t h = (256 * 900) / (900 + ((d * d) >> 4));
    if (u > 346) h = (h * (410 - u)) >> 6;
    HALO[u] = (int16_t)h;
  }
}

static int32_t slot(int32_t m, int32_t i) { return (((i * 2 + 1) * 64) << 8) / (m * 2); }
static int32_t scaleOf(int32_t m, int32_t i) {
  if (m == 1) return 288;
  return (i & 1) ? 208 - (m > 4 ? 24 : 0) : 272 - (m > 4 ? (i % 4 == 0 ? 0 : 24) : 0);
}

static void freshSpike(int i, int grown) {
  const int32_t sc = scaleOf(n, i);
  SSC[i] = sc;
  {
    const int32_t r = rndi(7);
    SXT[i] = slot(n, i) + ((r - 3) << 8);
  }
  if (!grown) SX[i] = SXT[i];
  {
    const int32_t r = rndi(24);
    STP[i] = (GY - (((80 + r) * sc) >> 8)) << 8;
  }
  if (STP[i] < (6 << 8)) STP[i] = 6 << 8;
  {
    const int32_t r = rndi(9);
    SLE[i] = (r - 4) << 8;
  }
  SW1[i] = (int32_t)(rnd() & 0xffff);
  SW2[i] = (int32_t)(rnd() & 0xffff);
  {
    const int32_t r = rndi(60);
    SV1[i] = 150 + r;
  }
  {
    const int32_t r = rndi(90);
    SV2[i] = 337 + r;
  }
  SOR[i] = rndi(2) ? 1 : -1;
  SPH[i] = rndi(1024);
  for (int l = 0; l < NL; l++) {
    const int j = i * NL + l;
    {
      const int32_t r = rndi(8);
      LV[j] = 10 + (l * 120) / NL + r;
    }
    const int32_t side = (l & 1) ? SOR[i] : -SOR[i];
    {
      const int32_t r = rndi(70);
      LA[j] = side * (60 + r);
    }
    {
      const int32_t r = rndi(384);
      LL[j] = (((11 - (l * 5) / NL) * 256 + r) * sc) >> 8;
    }
  }
  for (int k = 0; k < NN; k++) {
    const int j = i * NN + k;
    NV[j] = 100 + (k * 150) / NN;
    const int32_t ang = (k * 391 + SPH[i]) & 1023;
    NOX[j] = sin10(ang) >> 6;
    NDZ[j] = cos10(ang) >> 6;
    NSD[j] = NOX[j] < 0 ? -1 : 1;
    NR[j] = rndi(256);
    {
      const int32_t r = rndi(60);
      NZ[j] = 226 + r;
    }
    NTH[j] = rndi(32);
    NST[j] = BUD;
    NQ[j] = 0;
    NA[j] = 0;
    NON[j] = 0;
    NNOD[j] = 0;
  }
  SF[i] = 0;
  {
    const int32_t r = rndi(3);
    SR[i] = 3 + r;
  }
  SST[i] = grown ? 1 : 0;
  SQ[i] = grown ? 256 : 0;
}

static int32_t sway(int i) {
  const int32_t a = (SIN[(SW1[i] >> 6) & 1023] * 300) >> 14;
  const int32_t b = (SIN[(SW2[i] >> 6) & 1023] * 120) >> 14;
  const int32_t lag = (SXT[i] >> 8) * 2;
  int32_t g = GS - lag;
  g = g < 0 ? 0 : g > 256 ? 256 : g;
  const int32_t gg = (GA * ss8(g)) >> 8;
  return a + b + ((gg * SSC[i]) >> 8);
}
static int32_t topOf(int i) {
  const int32_t g = SST[i] == 0 ? ss8(SQ[i]) : 256;
  return (GY << 8) - ((((GY << 8) - STP[i]) * g) >> 8);
}
static int32_t stemX(int i, int32_t v, int32_t sw) {
  const int32_t v2 = (v * v) >> 8;
  return SX[i] + ((SLE[i] * v) >> 8) + ((sw * v2) >> 8);
}
static int32_t lifeOf() { return (NLB * (k4 <= 0 ? 128 + ((k4 * 80) >> 8) : 128 + k4)) >> 8; }
static int32_t wiltOf() { return 120 + (((k4 + 256) * 360) >> 9); }
static int32_t thresh(int32_t r) {
  const int32_t c = k1 <= 0 ? 150 + (((k1 + 256) * 180) >> 8) : 330;
  const int32_t sp = k1 <= 0 ? 12 + (((k1 + 256) * 308) >> 8) : 320 + ((k1 * 320) >> 8);
  const int32_t th = c + (((r - 128) * sp) >> 7);
  return th < 4 ? 4 : th > 620 ? 620 : th;
}

static void newNight() {
  NC++;
  PT = 0;
  {
    const int32_t r = rndi(49);
    NLc = (NLB * (232 + r)) >> 8;
  }
  for (int i = 0; i < n; i++) {
    if (SST[i] != 1) continue;
    for (int k = SF[i]; k < SF[i] + SR[i] && k < NN; k++) {
      const int j = i * NN + k;
      if (NST[j] == BUD) {
        NST[j] = POD;
        NON[j] = NC;
      }
    }
    SF[i] += SR[i];
    const int32_t r = rndi(3);
    SR[i] = 3 + r;
  }
}

static void place(int i, int k, int32_t sw, int32_t top) {
  const int j = i * NN + k;
  const int32_t v = NV[j];
  const int32_t y = (GY << 8) - ((((GY << 8) - top) * v) >> 8);
  const int32_t x = stemX(i, v, sw);
  const int32_t sc = SSC[i];
  const int32_t r = (1400 * sc * NZ[j]) >> 16;
  FX[j] = x + ((NOX[j] * (((r * 190) >> 8) + ((300 * sc) >> 8))) >> 8);
  FY[j] = y - ((r * 150) >> 8) - ((400 * sc) >> 8);
}

static void moths(int32_t D) {
  int open = 0;
  for (int i = 0; i < n; i++)
    for (int k = 0; k < NN; k++)
      if (NST[i * NN + k] == OPEN) open++;
  if (MT > 0) MT--;
  if (MT == 0 && D >= 140 && open > 0) {
    for (int m = 0; m < NM; m++) {
      if (MST[m]) continue;
      const int32_t left = rndi(2);
      MX[m] = left ? -(6 << 8) : (W + 6) << 8;
      {
        const int32_t r = rndi(60);
        MY[m] = (20 + r) << 8;
      }
      MVX[m] = left ? 160 : -160;
      MVY[m] = 0;
      MST[m] = 1;
      MTG[m] = -1;
      {
        const int32_t r = rndi(6);
        MVS[m] = 3 + r;
      }
      MTM[m] = 0;
      break;
    }
    const int32_t r = rndi(150);
    MT = 60 + r;
  }
  for (int m = 0; m < NM; m++) {
    if (!MST[m]) continue;
    MW[m] = (MW[m] + 23) & 1023;
    int32_t tx = 0, ty = 0;
    if (MST[m] == 1 || MST[m] == 2) {
      int32_t t = MTG[m];
      if (t >= 0 && (NST[t] != OPEN || t / NN >= n)) t = -1;
      if (t < 0) {
        if (MVS[m] <= 0) {
          MST[m] = 3;
          continue;
        }
        int32_t best = -1, bd = 1 << 30;
        for (int i = 0; i < n; i++)
          for (int k = 0; k < NN; k++) {
            const int j = i * NN + k;
            if (NST[j] != OPEN) continue;
            const int32_t dx = (FX[j] - MX[m]) >> 8, dy = (FY[j] - MY[m]) >> 8;
            const int32_t r = rndi(400);
            const int32_t d = dx * dx + dy * dy + r;
            if (d < bd) {
              bd = d;
              best = j;
            }
          }
        if (best < 0) {
          MST[m] = 3;
          continue;
        }
        MTG[m] = best;
        MST[m] = 1;
        t = best;
      }
      const int32_t sd = NSD[t];
      tx = FX[t] + sd * 900;
      ty = FY[t] - 300;
      if (MST[m] == 2) {
        MTM[m]--;
        tx += (SIN[(MW[m] * 3) & 1023] * 120) >> 14;
        ty += (SIN[(MW[m] * 5 + 300) & 1023] * 90) >> 14;
        NNOD[t] = 256;
        if (MTM[m] <= 0) {
          MVS[m]--;
          MTG[m] = -1;
          MST[m] = 1;
          MVY[m] -= 120;
        }
      } else {
        const int32_t dx = tx - MX[m], dy = ty - MY[m];
        if (dx > -260 && dx < 260 && dy > -260 && dy < 260) {
          MST[m] = 2;
          const int32_t r = rndi(70);
          MTM[m] = 50 + r;
        }
      }
    } else {
      tx = MX[m] < (32 << 8) ? -(12 << 8) : (W + 12) << 8;
      ty = MY[m] - (20 << 8);
      if (MX[m] < -(10 << 8) || MX[m] > ((W + 10) << 8)) {
        MST[m] = 0;
        continue;
      }
    }
    int32_t ax = ((tx - MX[m]) * 18) >> 8, ay = ((ty - MY[m]) * 18) >> 8;
    ax += (SIN[(MW[m] * 2 + m * 333) & 1023] * 24) >> 14;
    ay += (SIN[(MW[m] * 7 + m * 171) & 1023] * 20) >> 14;
    MVX[m] = ((MVX[m] * 200) >> 8) + ax;
    MVY[m] = ((MVY[m] * 200) >> 8) + ay;
    const int32_t lim = MST[m] == 2 ? 90 : 220;
    if (MVX[m] > lim) MVX[m] = lim;
    if (MVX[m] < -lim) MVX[m] = -lim;
    if (MVY[m] > lim) MVY[m] = lim;
    if (MVY[m] < -lim) MVY[m] = -lim;
    MX[m] += MVX[m];
    MY[m] += MVY[m];
  }
}

static void tick() {
  T++;
  PT++;
  if (PT >= NLc) newNight();
  const int32_t p = (PT * 256) / NLc;
  const int32_t D = DK[p], G = TG[p];
  for (int i = 0; i < NS; i++) {
    SW1[i] = (SW1[i] + SV1[i]) & 0xffff;
    SW2[i] = (SW2[i] + SV2[i]) & 0xffff;
  }
  if (GT > 0)
    GT--;
  else {
    {
      const int32_t r = rndi(1500);
      GT = 1200 + r;
    }
    GS = 0;
    const int32_t sgn = rndi(2) ? 1 : -1;
    const int32_t r = rndi(400);
    GA = sgn * (500 + r);
  }
  if (GA != 0) {
    GS += 6;
    if (GS > 1100) {
      GA = 0;
      GS = 0;
    } else if (GS > 700)
      GA = (GA * 247) >> 8;
  }
  const int32_t life = lifeOf(), wt = wiltOf();
  const int32_t cap = n <= 2 ? 4 : n <= 4 ? 3 : 2;
  for (int i = 0; i < n; i++) {
    if (SX[i] != SXT[i]) {
      const int32_t d = SXT[i] - SX[i];
      SX[i] += d > 64 ? 64 : d < -64 ? -64 : d;
    }
    if (SST[i] == 0) {
      SQ[i] += 256 / GRT + 1;
      if (SQ[i] >= 256) {
        SQ[i] = 256;
        SST[i] = 1;
      }
    } else if (SST[i] == 2) {
      SQ[i] -= 256 / FDT + 1;
      if (SQ[i] <= 0) freshSpike(i, 0);
      continue;
    }
    // a spike carries only a few flowers at a time; a bud past that waits for one to wilt, or aborts
    int32_t held = 0;
    for (int k = 0; k < NN; k++) {
      const int32_t st = NST[i * NN + k];
      if (st == OPENING || st == OPEN || st == WILTING) held++;
    }
    for (int k = 0; k < NN; k++) {
      const int j = i * NN + k;
      const int32_t st = NST[j];
      if (NNOD[j] > 0) NNOD[j] -= 8;
      if (st == BUD) {
        if (SST[i] == 1 && k >= SF[i] && k < SF[i] + SR[i] && D > 0 && held < cap && G >= thresh(NR[j])) {
          NST[j] = OPENING;
          NQ[j] = 0;
          NON[j] = NC;
          held++;
        }
      } else if (st == OPENING) {
        if (++NQ[j] >= OPN) {
          NST[j] = OPEN;
          NA[j] = 0;
        }
      } else if (st == OPEN) {
        if (++NA[j] >= life) {
          NST[j] = WILTING;
          NQ[j] = 0;
        }
      } else if (st == WILTING) {
        if (++NQ[j] >= wt) {
          NST[j] = FALLING;
          NQ[j] = 0;
        }
      } else if (st == FALLING) {
        if (++NQ[j] >= FTK) NST[j] = POD;
      }
    }
    if (SST[i] == 1 && SF[i] >= NN) {
      SST[i] = 2;
      SQ[i] = 256;
    }
  }
  for (int i = 0; i < n; i++) {
    const int32_t sw = sway(i), top = topOf(i);
    for (int k = 0; k < NN; k++) place(i, k, sw, top);
  }
  moths(D);
}

static void first() {
  rs = rnd32() | 1u;
  rs = rs ^ (rnd32() & 0xffff0000u);
  if (rs == 0) rs = 1;
  for (int i = 0; i < NS; i++) {
    freshSpike(i, 0);
    SST[i] = 1;
    SQ[i] = 256;
    SF[i] = rndi(8);
    for (int k = 0; k < SF[i]; k++) {
      NST[i * NN + k] = POD;
      NON[i * NN + k] = -2;
    }
  }
  NLc = NLB;
  PT = 0;
}

static void reset() {
  T = 0;
  rs = 1;
  n = 3;
  PT = 0;
  NLc = NLB;
  NC = 0;
  MT = 400;
  GT = 900;
  GA = 0;
  GS = 0;
  for (int i = 0; i < NS; i++)
    SX[i] = SXT[i] = STP[i] = SLE[i] = SSC[i] = SST[i] = SQ[i] = SF[i] = SR[i] = SW1[i] = SW2[i] = SV1[i] = SV2[i] =
        SOR[i] = SPH[i] = 0;
  for (int j = 0; j < NS * NL; j++) LV[j] = LA[j] = LL[j] = 0;
  for (int j = 0; j < NS * NN; j++)
    NV[j] = NSD[j] = NR[j] = NZ[j] = NTH[j] = NST[j] = NQ[j] = NA[j] = NON[j] = NNOD[j] = NOX[j] = NDZ[j] = FX[j] =
        FY[j] = 0;
  for (int m = 0; m < NM; m++) MX[m] = MY[m] = MVX[m] = MVY[m] = MST[m] = MTG[m] = MTM[m] = MVS[m] = MW[m] = 0;
}

void setup() {
  consts();
  if (!buf) buf = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!sky) sky = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  skyP = -1;
  init = 0;
  acc = 0;
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &waitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &spikesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &cupK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &wiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(waitK, -256, 256);
  const int32_t k2 = knob256(spikesK, 0, 1024);
  k3 = knob256(cupK, -256, 256);
  k4 = knob256(wiltK, -256, 256);
  const int32_t ni = (k2 + 128) >> 8;
  const int32_t want = ni == 0 ? 1 : ni == 1 ? 2 : ni == 2 ? 4 : ni == 3 ? 6 : 8;
  if (!init) {
    init = 1;
    n = want;
    first();
    for (int t = 0; t < WARM; t++) tick();
  }
  if (want != n) {
    const int32_t was = n;
    n = want;
    for (int i = 0; i < n; i++) {
      const int32_t r = rndi(7);
      SXT[i] = slot(n, i) + ((r - 3) << 8);
      SSC[i] = scaleOf(n, i);
    }
    for (int i = was; i < n; i++) {
      freshSpike(i, 0);
      SST[i] = 1;
      SQ[i] = 256;
      SF[i] = rndi(8);
      for (int k = 0; k < SF[i]; k++) {
        NST[i * NN + k] = POD;
        NON[i * NN + k] = NC - 2;
      }
    }
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static void blade(int32_t bx, int32_t by, int32_t ux, int32_t uy, int32_t L, int32_t wm, int32_t prof, int32_t r,
                  int32_t g, int32_t b, int32_t a, int32_t tt = 1 << 30, int32_t r2 = 0, int32_t g2 = 0,
                  int32_t b2 = 0) {
  if (L < 64 || a <= 0) return;
  const int32_t tx = bx + ((ux * L) >> 8), ty = by + ((uy * L) >> 8);
  int32_t x0 = ((bx < tx ? bx : tx) - wm - 256) >> 8, x1 = ((bx > tx ? bx : tx) + wm + 256) >> 8;
  int32_t y0 = ((by < ty ? by : ty) - wm - 256) >> 8, y1 = ((by > ty ? by : ty) + wm + 256) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const int32_t iL = (1 << 24) / L;
  const int32_t pb = prof * 257;
  // the JavaScript bounds each row with two exact divisions; here a reciprocal a blade and a wider spare give
  // bounds at least as wide, and the LEDs between the two do nothing either way
  const int32_t K = (wm + 128) << 8;
  const int32_t auy = uy < 0 ? -uy : uy, aux = ux < 0 ? -ux : ux;
  const int64_t rUy = auy >= 32 ? ((int64_t)1 << 32) / uy : 0, rUx = aux >= 32 ? ((int64_t)1 << 32) / ux : 0;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t ry = (y << 8) + 128 - by;
    int32_t xa = x0, xb = x1;
    if (auy >= 32) {
      int32_t ra = (int32_t)(((int64_t)(ry * ux - K) * rUy) >> 32), rb = (int32_t)(((int64_t)(ry * ux + K) * rUy) >> 32);
      if (ra > rb) {
        const int32_t sw = ra;
        ra = rb;
        rb = sw;
      }
      const int32_t ea = (bx + ra - 134) >> 8, eb = (bx + rb - 122) >> 8;
      if (ea > xa) xa = ea;
      if (eb < xb) xb = eb;
    }
    if (aux >= 32) {
      int32_t ra = (int32_t)(((int64_t)(-ry * uy - 256) * rUx) >> 32),
              rb = (int32_t)(((int64_t)((L << 8) - ry * uy + 256) * rUx) >> 32);
      if (ra > rb) {
        const int32_t sw = ra;
        ra = rb;
        rb = sw;
      }
      const int32_t ea = (bx + ra - 134) >> 8, eb = (bx + rb - 122) >> 8;
      if (ea > xa) xa = ea;
      if (eb < xb) xb = eb;
    }
    if (xa > xb) continue;
    // along the row the two products step by a constant, the same sums the JavaScript multiplies out
    const int32_t rx0 = (xa << 8) + 128 - bx;
    int32_t T = rx0 * ux + ry * uy, Dn = rx0 * uy - ry * ux;
    const int32_t sT = ux << 8, sD = uy << 8;
    uint8_t* o = buf + (y * W + xa) * 3;
    for (int32_t x = xa; x <= xb; x++, T += sT, Dn += sD, o += 3) {
      const int32_t t = T >> 8;
      if ((uint32_t)t > (uint32_t)L) continue;
      int32_t d = Dn >> 8;
      if (d < 0) d = -d;
      const int32_t hw = (wm * PRF[pb + ((t * iL) >> 16)]) >> 8;
      int32_t c = hw - d + 128;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      c = (c * a) >> 8;
      if (t < tt) {
        o[0] = (uint8_t)(o[0] + (((r - o[0]) * c) >> 8));
        o[1] = (uint8_t)(o[1] + (((g - o[1]) * c) >> 8));
        o[2] = (uint8_t)(o[2] + (((b - o[2]) * c) >> 8));
      } else {
        o[0] = (uint8_t)(o[0] + (((r2 - o[0]) * c) >> 8));
        o[1] = (uint8_t)(o[1] + (((g2 - o[1]) * c) >> 8));
        o[2] = (uint8_t)(o[2] + (((b2 - o[2]) * c) >> 8));
      }
    }
  }
}

static void corolla(int32_t cx, int32_t cy, int32_t R, int32_t ix, int32_t is, int32_t th, int32_t o, int32_t w,
                    int32_t glow, int32_t al, int32_t seed) {
  if (R < 200 || al <= 0) return;
  const int32_t cup = k3 > 0 ? k3 : 0, refl = k3 < 0 ? -k3 : 0;
  const int32_t nd = ((40 + ((refl * 24) >> 8) - ((cup * 30) >> 8)) * o) >> 8;
  int32_t bd = 150 - ((refl * 60) >> 8) + ((cup * 70) >> 8);
  bd = 100 + (((bd - 100) * o) >> 8);
  bd = bd + (((128 - bd) * w) >> 8);
  int32_t rmax = 0;
  const bool n17 = w <= 0;
  // the outline repeats every 32 directions, so its 17 distinct values are worked once; a wilting flower adds
  // a hash per direction on top of them
  for (int ap = 0; ap < 17; ap++) {
    int32_t f = 256;
    if (ap < 3)
      f -= (nd * (3 - ap) * (3 - ap)) / 9;
    else if (ap > 8) {
      const int32_t e = ap - 8;
      f -= ((256 - bd) * e * e) >> 6;
    }
    FB[ap] = f;
    if (!n17) continue;
    const int32_t re = (R * f) >> 8;
    EA[ap] = re;
    const int32_t re4 = re >> 4;
    const int32_t r2 = re4 * re4;
    RA[ap] = r2 > 16 ? r2 : 16;
    const int32_t a4 = re4 < 0 ? -re4 : re4;
    IA[ap] = a4 <= 256 ? RQ[a4] : (1 << 24) / RA[ap];
    if (re > rmax) rmax = re;
  }
  // an open flower reads the 17 values by its petal angle; a wilting one gets its own 128
  if (!n17)
    for (int32_t a = 0; a < 128; a++) {
      const int32_t ps = ((a - th) & 31) - 16;
      const int32_t ap = ps < 0 ? -ps : ps;
      const int32_t f = FB[ap] - ((w * hash8(a * 7 + seed)) >> 9);
      const int32_t re = (R * f) >> 8;
      EDR[a] = re;
      const int32_t re4 = re >> 4;
      const int32_t r2 = re4 * re4;
      R2E[a] = r2 > 16 ? r2 : 16;
      const int32_t a4 = re4 < 0 ? -re4 : re4;
      IRE[a] = a4 <= 256 ? RQ[a4] : (1 << 24) / R2E[a];
      if (re > rmax) rmax = re;
    }
  const int32_t *pE = n17 ? EA : EDR, *pR = n17 ? RA : R2E, *pI = n17 ? IA : IRE;
  const int32_t isu = (is * (256 + ((cup * 300) >> 8))) >> 8, isd = (is * (256 - ((cup * 100) >> 8))) >> 8;
  const int32_t RB = (rmax + 256) >> 4, RB2 = RB * RB;
  const int32_t R4 = R >> 4, IR = (1 << 24) / (R4 * R4 > 16 ? R4 * R4 : 16);
  const int32_t HQ = glow > 0 ? ((R4 * 410) >> 8) + 2 : 0, HQ2 = HQ * HQ;
  const int32_t pyr = ((RB + 1) << 12) / (isu < isd ? isu : isd);
  const int32_t yr = (HQ << 4) > pyr ? HQ << 4 : pyr;
  int32_t y0 = (cy - yr - 256) >> 8, y1 = (cy + yr + 256) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  int32_t pr = 252, pg = 226, pb = 92;
  if (w > 0) {
    if (w < 128) {
      pg -= (w * 70) >> 7;
      pb -= (w * 20) >> 7;
      pr -= (w * 12) >> 7;
    } else {
      const int32_t u = w - 128;
      pr = 240 - ((u * 64) >> 7);
      pg = 156 - ((u * 74) >> 7);
      pb = 72 + ((u * 14) >> 7);
    }
  }
  const int32_t shade = 256 - ((cup * 120) >> 8);
  // the halo alone, for a pixel the petals cannot reach
  auto halo = [&](uint8_t* o3, int32_t dx, int32_t dyr) {
    const int32_t r2g = (dx >> 4) * (dx >> 4) + dyr * dyr;
    const int32_t qg = (r2g * IR) >> 16;
    if (qg >= 1024) return;
    const int32_t ug = SQT[qg >> 2];
    if (ug >= 410) return;
    const int32_t hv = (HALO[ug] * glow) >> 8;
    // the light adds up but saturates here, so every value stays a byte
    const int32_t hr = o3[0] + ((hv * 220) >> 8), hg = o3[1] + ((hv * 190) >> 8), hb = o3[2] + ((hv * 70) >> 8);
    o3[0] = (uint8_t)(hr > 255 ? 255 : hr);
    o3[1] = (uint8_t)(hg > 255 ? 255 : hg);
    o3[2] = (uint8_t)(hb > 255 ? 255 : hb);
  };
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << 8) + 128 - cy;
    const int32_t ly = (dy * (dy < 0 ? isu : isd)) >> 12;
    const int32_t dyr = dy >> 4;
    int32_t hx = -1;
    const int32_t pl = RB2 - ly * ly;
    if (pl >= 0) hx = ((isqrt(pl) + 2) << 12) / ix + 16;
    // the petals reach no further than hx; past it only the halo is left to draw
    int32_t px0 = 1, px1 = 0;
    if (hx >= 0) {
      px0 = (cx - hx - 256) >> 8;
      px1 = (cx + hx + 256) >> 8;
    }
    const int32_t hl = HQ2 - dyr * dyr;
    if (hl > 0) {
      const int32_t hh = (isqrt(hl) + 2) << 4;
      if (hh > hx) hx = hh;
    }
    if (hx < 0) continue;
    int32_t x0 = (cx - hx - 256) >> 8, x1 = (cx + hx + 256) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    uint8_t* row = buf + y * W * 3;
    if (px0 < x0) px0 = x0;
    if (px1 > x1) px1 = x1;
    if (px0 > px1) {
      px0 = x1 + 1;
      px1 = x1;
    }
    if (glow > 0)
      for (int32_t x = x0; x < px0; x++) halo(row + x * 3, (x << 8) + 128 - cx, dyr);
    for (int32_t x = px0; x <= px1; x++) {
      const int32_t dx = (x << 8) + 128 - cx;
      const int32_t lx = (dx * ix) >> 12;
      const int32_t r2 = lx * lx + ly * ly;
      uint8_t* o3 = row + x * 3;
      if (r2 <= RB2) {
        const int32_t a = bin128(lx, ly);
        const int32_t ps = ((a - th) & 31) - 16;
        const int32_t ap = ps < 0 ? -ps : ps;
        const int32_t id = n17 ? ap : a;
        const int32_t q = r2 < pR[id] * 4 ? (r2 * pI[id]) >> 16 : 1024;
        if (q < 1024) {
          const int32_t u = SQT[q >> 2];
          int32_t c = (((256 - u) * pE[id]) >> 8) + 128;
          if (c > 0) {
            if (c > 256) c = 256;
            c = (c * al) >> 8;
            int32_t lr = pr, lg = pg, lb = pb;
            if (u < 100) {
              const int32_t t = 100 - u;
              lr -= (t * 70) / 100;
              lg -= (t * 24) / 100;
              lb -= (t * 60) / 100;
            } else if (u > 150) {
              const int32_t t = u - 150;
              lg += (t * 18) >> 7;
              lb += (t * 70) >> 7;
            }
            int32_t k = 256;
            if (ap > 10) k -= (ap - 10) * 16;
            if (u > 215) k -= (u - 215) * 2;
            if (o < 256 && ps < 0) k -= ((256 - o) * 60) >> 8;
            if (cup > 0 && ly > 0) {
              k = (k * shade) >> 8;
              if (u > 210) k += ((u - 210) * cup) >> 6;
            }
            if (refl > 0) k -= (refl * (u > 128 ? 0 : 128 - u)) >> 9;
            lr = (lr * k) >> 8;
            lg = (lg * k) >> 8;
            lb = (lb * k) >> 8;
            // past the edge k goes below zero, and the fringe darkens to black, no further
            lr = lr > 255 ? 255 : lr < 0 ? 0 : lr;
            lg = lg > 255 ? 255 : lg < 0 ? 0 : lg;
            lb = lb > 255 ? 255 : lb < 0 ? 0 : lb;
            o3[0] = (uint8_t)(o3[0] + (((lr - o3[0]) * c) >> 8));
            o3[1] = (uint8_t)(o3[1] + (((lg - o3[1]) * c) >> 8));
            o3[2] = (uint8_t)(o3[2] + (((lb - o3[2]) * c) >> 8));
            if (c >= 250) continue;
          }
        }
      }
      if (glow > 0) halo(o3, dx, dyr);
    }
    if (glow > 0)
      for (int32_t x = px1 + 1; x <= x1; x++) halo(row + x * 3, (x << 8) + 128 - cx, dyr);
  }
}

static void flower(int i, int k, int32_t sc, int32_t al, int32_t sw, int32_t span, int32_t D) {
  const int j = i * NN + k;
  const int32_t st = NST[j];
  if (st != OPENING && st != OPEN && st != WILTING && st != FALLING) return;
  const int32_t v = NV[j];
  const int32_t by = (GY << 8) - ((span * v) >> 8);
  const int32_t bx = stemX(i, v, sw);
  const int32_t sd = NSD[j];
  int32_t o = 256, w = 0, q = 0;
  if (st == OPENING) {
    q = (NQ[j] * 256) / OPN;
    o = OPF[q];
  } else if (st == WILTING)
    w = (NQ[j] * 256) / wiltOf();
  else if (st == FALLING)
    w = 256;
  if (w > 256) w = 256;
  const int32_t L = (1800 * sc) >> 8;
  const int32_t nx = NOX[j];
  const int32_t tipx = bx + ((nx * 120) >> 8) + ((((nx * 70) >> 8) * L) >> 8), tipy = by - 64 - ((246 * L) >> 8);
  int32_t fx = FX[j], fy = FY[j];
  if (NNOD[j] > 0) {
    fx += (sd * NNOD[j] * 140) >> 8;
    fy += (NNOD[j] * 60) >> 8;
  }
  fy += (w * 700) >> 8;
  fx -= (sd * w * 300) >> 8;
  int32_t cx = tipx + (((fx - tipx) * o) >> 8), cy = tipy + (((fy - tipy) * o) >> 8);
  int32_t fal = NDZ[j] < 0 ? (al * 210) >> 8 : al;
  if (st == FALLING) {
    const int32_t t = NQ[j];
    cy += (t * t * 9) >> 1;
    cx += sd * t * 12;
    fal = (al * (FTK - t) * 9) >> 8;
  }
  const int32_t cup = k3 > 0 ? k3 : 0, refl = k3 < 0 ? -k3 : 0;
  int32_t R = (1400 * sc * NZ[j]) >> 16;
  R = (R * (256 + ((refl * 104) >> 8) - ((cup * 100) >> 8))) >> 8;
  R = (R * (64 + ((192 * o) >> 8))) >> 8;
  R = (R * (256 - ((w * 120) >> 8))) >> 8;
  const int32_t isF = 280 + ((refl * 16) >> 8);
  const int32_t is = 170 + (((isF - 170) * o) >> 8) + ((w * 60) >> 8);
  const int32_t tw = ((256 - o) * 24 + w * 10) >> 8;
  if (st != FALLING) {
    const int32_t dx = cx - bx, dy = cy - by;
    const int32_t len = isqrt(dx * dx + dy * dy);
    if (len > 256) blade(bx, by, (dx << 8) / len, (dy << 8) / len, len, 64, 3, 40, 54, 22, al);
  }
  const int32_t sep = st == OPENING ? SEPF[q] : 256;
  if (sep > 0 && st != FALLING) {
    const int32_t an = 24 + ((sep * 380) >> 8);
    const int32_t sx = cx, sy = cy + ((R * 3) >> 3);
    for (int32_t e = -1; e <= 1; e += 2) {
      const int32_t a2 = 256 + e * an;
      blade(sx, sy, cos10(a2) >> 6, -(sin10(a2) >> 6), (R * 7) >> 3, (90 * sc) >> 8, 4, 84, 40, 28, (al * 220) >> 8);
    }
  }
  int32_t glow = st == FALLING ? 0 : (((o * (256 - w)) >> 8) * (22 + ((D * 22) >> 8))) >> 8;
  glow = (glow * (256 + ((refl * 160) >> 8) - ((cup * 220) >> 8))) >> 8;
  const int32_t ix = 256 + (((nx < 0 ? -nx : nx) * 110) >> 8);
  corolla(cx, cy, R, ix, is, (NTH[j] + tw) & 127, o, w, glow, fal, j * 37);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !buf || !sky) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t p = (PT * 256) / NLc;
  const int32_t D = DK[p];
  const int32_t L = 256 - D;
  const int32_t wm = p < 110 ? 256 : p < 170 ? 256 - ((p - 110) * 256) / 60 : p < 220 ? 0 : ((p - 220) * 256) / 36;
  const int32_t hr = 50 + ((wm * 74) >> 8), hg = 80 - ((wm * 24) >> 8), hb = 86 - ((wm * 44) >> 8);
  const int32_t gx = -16 + ((p * 96) >> 8);
  const int32_t nres = (D * 90) >> 8;
  // the sky changes only with the phase, so it is kept and copied
  if (p != skyP) {
    skyP = p;
    for (int32_t x = 0; x < W; x++) {
      int32_t dx = x - gx;
      if (dx < 0) dx = -dx;
      const int32_t wx = dx >= 40 ? 0 : 256 - (dx * 256) / 40;
      const int32_t gl = ((L * (40 + ((wx * 216) >> 8))) >> 8) + ((nres * wx) >> 8);
      for (int32_t y = 0; y < H; y++) {
        const int32_t g4 = (gl * SKT4[y]) >> 8;
        uint8_t* o = sky + (y * W + x) * 3;
        o[0] = (uint8_t)(SKB[y * 3] + ((L * 8) >> 8) + ((g4 * (hr - 8)) >> 8));
        o[1] = (uint8_t)(SKB[y * 3 + 1] + ((L * 14) >> 8) + ((g4 * (hg - 14)) >> 8));
        o[2] = (uint8_t)(SKB[y * 3 + 2] + ((L * 34) >> 8) + ((g4 * (hb - 34)) >> 8));
      }
    }
  }
  memcpy(buf, sky, (size_t)W * H * 3);
  int order[8] = {0, 0, 0, 0, 0, 0, 0, 0};
  for (int i = 0; i < n; i++) order[i] = i;
  for (int a = 1; a < n; a++) {
    const int v = order[a];
    int b = a - 1;
    while (b >= 0 && SSC[order[b]] > SSC[v]) {
      order[b + 1] = order[b];
      b--;
    }
    order[b + 1] = v;
  }
  for (int oi = 0; oi < n; oi++) {
    const int i = order[oi];
    const int32_t sc = SSC[i];
    const int32_t al = SST[i] == 2 ? SQ[i] : 256;
    const int32_t sw = sway(i), top = topOf(i);
    const int32_t span = (GY << 8) - top;
    for (int k = 0; k < NN; k++)
      if (NDZ[i * NN + k] < 0) flower(i, k, sc, al, sw, span, D);
    const int32_t sr = 30, sg = 30, sb = 22;
    const int32_t ty = top >> 8;
    for (int32_t y = ty < 0 ? 0 : ty; y <= GY; y++) {
      const int32_t v = span > 0 ? (((GY << 8) - (y << 8) - 128) * 256) / span : 0;
      if (v < 0 || v > 256) continue;
      const int32_t xc = stemX(i, v, sw);
      const int32_t hw = (sc * (150 - ((v * 80) >> 8))) >> 8;
      const int32_t xa = (xc - hw - 256) >> 8, xb = (xc + hw + 256) >> 8;
      for (int32_t x = xa < 0 ? 0 : xa; x <= (xb > W - 1 ? W - 1 : xb); x++) {
        int32_t d = (x << 8) + 128 - xc;
        if (d < 0) d = -d;
        int32_t c = hw - d + 128;
        if (c <= 0) continue;
        if (c > 256) c = 256;
        c = (c * al) >> 8;
        uint8_t* o = buf + (y * W + x) * 3;
        o[0] = (uint8_t)(o[0] + (((sr - o[0]) * c) >> 8));
        o[1] = (uint8_t)(o[1] + (((sg - o[1]) * c) >> 8));
        o[2] = (uint8_t)(o[2] + (((sb - o[2]) * c) >> 8));
      }
    }
    const int32_t grow = SST[i] == 0 ? SQ[i] : 256;
    // in a crowd the upper leaves are lost among the other stalks, and left out
    const int nl = n > 4 ? NL - 3 : NL;
    for (int l = 0; l < nl; l++) {
      const int j = i * NL + l;
      const int32_t v = LV[j];
      if (v > grow) continue;
      const int32_t by = (GY << 8) - ((span * v) >> 8);
      const int32_t bx = stemX(i, v, sw);
      const int32_t la = LA[j];
      const int32_t side = la < 0 ? -1 : 1, an = la < 0 ? -la : la;
      const int32_t ux = (side * cos10(an)) >> 6, uy = -(sin10(an) >> 6);
      const int32_t len = (LL[j] * (grow < 256 ? 128 + (grow >> 1) : 256)) >> 8;
      blade(bx, by, ux, uy, len, (330 * sc) >> 8, 0, 16, 26, 12, al);
    }
    for (int k = 0; k < NN; k++) {
      const int j = i * NN + k;
      const int32_t v = NV[j];
      if (v > grow) continue;
      const int32_t by = (GY << 8) - ((span * v) >> 8);
      const int32_t bx = stemX(i, v, sw);
      const int32_t sd = NSD[j];
      if (k >= SF[i] - 1) blade(bx, by + 128, sd * 200, -160, (800 * sc) >> 8, (150 * sc) >> 8, 0, 18, 30, 14, al);
      const int32_t st = NST[j];
      if (st == POD || st == FALLING || st == WILTING) {
        const int32_t age = NC - NON[j];
        const int32_t br = age > 3 ? 256 : age * 85;
        blade(bx + ((NOX[j] * 64) >> 8), by, (NOX[j] * 40) >> 8, -253, (1100 * sc) >> 8, (150 * sc) >> 8, 2,
              30 + ((br * 12) >> 8), 46 - ((br * 10) >> 8), 20, al);
      }
      if (st == BUD || (st == OPENING && NQ[j] < 100)) {
        const int32_t dk = k - SF[i];
        int32_t len;
        if (dk < 0)
          len = 0;
        else if (dk < SR[i])
          len = 1800;
        else
          len = 1500 - (dk - SR[i]) * 260;
        if (len < 420) len = 420;
        len = (len * sc) >> 8;
        int32_t wmax = (230 * sc) >> 8;
        const int32_t q = st == OPENING ? (NQ[j] * 256) / OPN : 0;
        wmax = (wmax * (256 + SWL[q])) >> 8;
        const int32_t ux = (NOX[j] * 70) >> 8, uy = -246, ox = bx + ((NOX[j] * 120) >> 8);
        const int32_t fade = st == OPENING ? (q < 64 ? 256 : 256 - (q - 64) * 7) : 256;
        if (fade > 0) {
          blade(ox, by - 64, ux, uy, len, wmax, 1, 52, 60, 22, (fade * al) >> 8, (len * 5) >> 3, 64, 40, 24);
          const int32_t sm = st == OPENING ? SEAM[q] : (dk >= 0 && dk < SR[i] ? ((D * 40) >> 8) : 0);
          if (sm > 0)
            blade(ox + ((ux * len) >> 10), by - 64 + ((uy * len) >> 10), ux, uy, (len * 5) >> 3, 80, 3, 240, 220, 110,
                  (((sm * fade) >> 8) * al) >> 8);
        }
      }
    }
    for (int k = 0; k < NN; k++)
      if (NDZ[i * NN + k] >= 0) flower(i, k, sc, al, sw, span, D);
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t h = 2 + (hash8(x * 13 + 5) % 7) + (hash8(x * 7 + 1) % 3);
    const int32_t lean = (hash8(x * 3 + 9) & 3) - 1;
    for (int32_t d = 0; d < h; d++) {
      const int32_t y = GY + 1 - d;
      const int32_t xx = x + ((lean * d) >> 2);
      if (xx < 0 || xx >= W) continue;
      uint8_t* o = buf + (y * W + xx) * 3;
      o[0] = (uint8_t)((o[0] * 40) >> 8);
      o[1] = (uint8_t)((o[1] * 48) >> 8);
      o[2] = (uint8_t)((o[2] * 52) >> 8);
    }
  }
  for (int32_t y = GY + 2; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      uint8_t* o = buf + (y * W + x) * 3;
      o[0] = 3;
      o[1] = 4;
      o[2] = 6;
    }
  for (int m = 0; m < NM; m++) {
    if (!MST[m]) continue;
    const int32_t mx = MX[m], my = MY[m];
    const int32_t dir = MVX[m] >= 0 ? 1 : -1;
    const bool hov = MST[m] == 2;
    const int32_t wa = 150 + ((SIN[(MW[m] * 4) & 1023] * 40) >> 14);
    for (int32_t y = (my >> 8) - 3; y <= (my >> 8) + 2; y++) {
      if (y < 0 || y >= H) continue;
      const int32_t dy = (y << 8) + 128 - (my - 200);
      for (int32_t x = (mx >> 8) - 5; x <= (mx >> 8) + 5; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = (x << 8) + 128 - mx;
        const int32_t e = (((dx * dx) >> 8) * 256) / 5166 + (((dy * dy) >> 8) * 256) / 425;
        if (e >= 256) continue;
        const int32_t c = ((256 - e) * wa) >> 8;
        uint8_t* o = buf + (y * W + x) * 3;
        o[0] = (uint8_t)(o[0] + (((92 - o[0]) * c) >> 8));
        o[1] = (uint8_t)(o[1] + (((82 - o[1]) * c) >> 8));
        o[2] = (uint8_t)(o[2] + (((70 - o[2]) * c) >> 8));
      }
    }
    blade(mx - dir * 400, my + (hov ? 200 : 0), dir * 236, hov ? -100 : -40, 900, 170, 2, 64, 52, 42, 256);
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* o = buf + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  PFCanvas::present();
}
}  // namespace PrimroseHour
