// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Candle Choir
// Author:  patternflow-lab
// Lineage: oscillation and synchronization of candle flames (Hiroyuki Kitahata and colleagues, Journal of Physical Chemistry A, 2009), where a bundle of three or more candles flickers about ten times a second and two bundles lock in phase when close and in antiphase a little farther apart; flame puffing, the periodic pinch-off of a flame's tip by the ring vortex around it; original, pattern round 562
// Twin:    incoming/pattern-study/patterns/candle-choir.js (the JavaScript is the source of truth)
//
// The device's copy of Candle Choir, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A tick moves at most five bundles' beats,
// each pulled by the others through a sine table read, and at most 32
// flamelets and smoke puffs. A frame first lays each bundle's light across a
// 64-LED row as a table, then works a row at a time into a 64-LED line: the
// wall's light is one multiply-add a bundle, a candle LED is a table read and
// three multiplies, a flame LED inside its row's span is a reciprocal multiply
// and one read of a 32 x 40 colour table that is rebuilt only when Soot turns,
// a smoke plume LED and a table streak LED are a reciprocal multiply and a
// table read, and a flamelet LED is four multiplies over the flamelets alight.
// No libm call runs after setup() and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CandleChoir {
const char* NAME = "Candle Choir";
const char* const KNOB_LABELS[4] = {"Huddle", "Bundles", "Wick", "Soot"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int WARM = 900;
constexpr int TY = 121;
constexpr int NB = 5;
constexpr int NF = 32;
constexpr int32_t PIN = 159;
constexpr int32_t GUT = 104 << 12;
constexpr int32_t OMQ = 1201;

// knobs, opening where the Lab opens them
float huddleK = 0.0f;
float bundlesK = 2.0f;
float wickK = 0.0f;
float sootK = 0.06f;

static int16_t SIN[1025];
static int16_t PROF[257];
static int16_t GROW[256], NECK[256], BULGE[256];
static int16_t BUMP[65];
static uint8_t RAMP[257 * 3];
static int16_t GX[64], GY[128];
static int16_t GXR[NB * 64];
static int16_t TG[128];
static int32_t RCP[1025];
static int16_t CC[64];
static int32_t CA[64];
static const int32_t RF[7] = {0, 256, 190, 140, 100, 70, 48};
static const int32_t SIDE[3] = {256, 214, 140};
static const int32_t WAX[4][3] = {
    {232, 212, 172},  // ivory
    {226, 158, 66},   // honey
    {200, 196, 188},  // white
    {150, 38, 30},    // oxblood
};
static const int32_t KEYS[7][4] = {
    {0, 0, 0, 0},
    {40, 60, 6, 0},
    {90, 170, 40, 2},
    {140, 240, 105, 12},
    {190, 255, 170, 45},
    {230, 255, 215, 120},
    {256, 255, 240, 190},
};
static uint8_t FCOL[32 * 40 * 3];

static int init = 0;
static int32_t acc = 0;
static uint32_t T = 0;
static uint32_t rs = 1;
static int32_t nb = 3, kq = -9999;
static int32_t BX[NB], BK[NB], BTOP[NB], BRATE[NB], BCOL[NB], BPH[NB], BOM[NB], BAMP[NB];
static int32_t BLV[NB], BST[NB], BTM[NB], BDR[NB], BDT[NB], BWK[NB], BSA[NB], BSB[NB], BSF[NB], BSG[NB];
static int32_t CO[NB * 5];
static int32_t FX[NF], FY[NF], FV[NF], FW[NF], FH[NF], FL[NF], FD[NF], FT[NF];
static int32_t GN = 0, GT = -1, GD = 1, gl = 0;
static int32_t k1 = 0, k3 = 0, k4 = 15;

static inline uint32_t rnd32() { return esp_random(); }

static inline int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023, f = a & 63;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 6);
}

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd() >> 16) * (uint32_t)n) >> 16); }

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  SIN[1024] = SIN[0];
  for (int u = 0; u <= 256; u++) {
    if (u < 64) {
      const int32_t t = u * 4;
      PROF[u] = (int16_t)(150 + ((106 * ((t * t * (768 - 2 * t)) >> 16)) >> 8));
    } else {
      const int32_t f = ((256 - u) * 256) / 192;
      const int32_t r = isqrt(f << 8), q = isqrt(r << 8);
      PROF[u] = (int16_t)((r * q) >> 8);
    }
  }
  for (int p = 0; p < 256; p++) {
    GROW[p] = NECK[p] = BULGE[p] = 0;
    if (p < PIN) {
      const int32_t t = (p * 256) / PIN;
      GROW[p] = (int16_t)((t + ((t * t * (768 - 2 * t)) >> 16)) >> 1);
    } else if (p < 205)
      GROW[p] = (int16_t)((140 * (205 - p)) / (205 - PIN));
    if (p >= 102 && p < PIN) {
      const int32_t t = ((p - 102) * 256) / (PIN - 102);
      NECK[p] = (int16_t)((t * t * 230) >> 16);
    }
    if (p >= 51 && p < PIN) BULGE[p] = (int16_t)(((p - 51) * 200) / (PIN - 51));
  }
  for (int i = 0; i <= 64; i++) {
    const int32_t t = 4096 - i * i;
    BUMP[i] = (int16_t)((((t * t) >> 12) * 256) >> 12);
  }
  for (int h = 0; h <= 256; h++) {
    int k = 0;
    while (KEYS[k + 1][0] < h) k++;
    const int32_t* a = KEYS[k];
    const int32_t* b = KEYS[k + 1];
    const int32_t t = ((h - a[0]) * 256) / (b[0] - a[0]);
    for (int c = 0; c < 3; c++) RAMP[h * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8));
  }
  for (int d = 0; d < 64; d++) GX[d] = (int16_t)((4096 * 196) / (196 + d * d));
  for (int d = 0; d < 128; d++) GY[d] = (int16_t)((4096 * 484) / (484 + d * d));
  TG[0] = 256;
  for (int d = 1; d < 128; d++) TG[d] = (int16_t)((TG[d - 1] * 208) >> 8);
  RCP[0] = 1 << 21;
  for (int i = 1; i <= 1024; i++) RCP[i] = (32 << 16) / (i * 8);
  for (int g = 0; g < 64; g++) {
    CC[g] = (int16_t)(g <= 2 ? 320 : g <= 7 ? 320 - (g - 2) * 30 : g <= 12 ? 170 - (g - 7) * 30 : g < 22 ? 20 - (g - 12) * 2 : 0);
    CA[g] = g <= 2 ? 0 : g < 5 ? (g - 2) * 10923 : 32768;
  }
}

// the flame's colour by height and by distance from its axis, for this soot
static void flameTable() {
  const int32_t sq = (k4 + 256) >> 1;
  for (int ui = 0; ui < 32; ui++) {
    const int32_t u = ui * 8 + 4;
    const int32_t vb = u < 26 ? 150 + (106 * u) / 26 : u <= 128 ? 256 : 256 - (((u - 128) * 120) >> 7);
    const int32_t tip = u > 150 ? ((u - 150) * 256) / 106 : 0;
    for (int ei = 0; ei < 40; ei++) {
      const int32_t e = ei * 8 + 4;
      int32_t r = 0, g = 0, b = 0;
      if (e < 256) {
        const int32_t rad = isqrt((256 - ((e * e) >> 8)) << 8);
        int32_t heat = (rad * vb) >> 8;
        if (u < 30 && e < 110) heat = (heat * (140 + u * 4)) >> 8;
        heat = (heat * (300 - ((sq * 110) >> 8) - ((((sq * tip) >> 8) * 150) >> 8))) >> 8;
        if (heat > 256) heat = 256;
        r = RAMP[heat * 3];
        g = RAMP[heat * 3 + 1];
        b = RAMP[heat * 3 + 2];
        if (u < 80) {
          const int32_t de = e > 200 ? e - 200 : 200 - e;
          if (de < 110) {
            const int32_t bl = ((((((80 - u) * 256) / 80) * BUMP[(de * 64) / 110]) >> 8) * (256 - sq)) >> 8;
            r += (12 * bl) >> 8;
            g += (30 * bl) >> 8;
            b += (150 * bl) >> 8;
          }
        }
      } else {
        const int32_t fr = ((316 - e) * 256) / 60;
        r = (100 * fr) >> 8;
        g = ((34 - (sq >> 4)) * fr) >> 8;
        b = (4 * fr) >> 8;
      }
      const int o = (ui * 40 + ei) * 3;
      FCOL[o] = (uint8_t)(r > 255 ? 255 : r);
      FCOL[o + 1] = (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g);
      FCOL[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  kq = k4;
}

// a fresh bundle in slot i, about to be lit
static void freshBundle(int i) {
  const int32_t old = BCOL[i];
  // the table keeps about the same number of candles alight: a fresh bundle makes up what the others lack
  const int32_t lo = nb <= 4 ? 3 : 2, hi = nb <= 3 ? 5 : nb == 4 ? 4 : 3;
  const int32_t per = nb <= 3 ? 8 : nb == 4 ? 7 : 5;  // candles a bundle, in halves
  int32_t others = 0, m = 0;
  for (int j = 0; j < nb; j++)
    if (j != i && BK[j] > 0) {
      others += BK[j];
      m++;
    }
  const int32_t k = (per * (m + 1) - 2 * others + 2 * rndi(3) - 1) >> 1;
  BK[i] = k < lo ? lo : k > hi ? hi : k;
  int32_t c = rndi(3);
  if (c >= old) c++;
  BCOL[i] = c;
  BTOP[i] = (46 + rndi(26)) << 12;
  BRATE[i] = 22 + rndi(16);
  BPH[i] = (int32_t)(rnd() & 65535);
  BOM[i] = (4 - BK[i]) * 35 + rndi(141) - 70;
  BAMP[i] = 0;
  BLV[i] = 0;
  BST[i] = 3;
  BTM[i] = 0;
  BDR[i] = -1;
  BDT[i] = 0;
  BWK[i] = 176 + rndi(96);
  BSA[i] = (int32_t)(rnd() & 65535);
  BSB[i] = (int32_t)(rnd() & 65535);
  BSF[i] = 120 + rndi(60);
  BSG[i] = 290 + rndi(90);
  for (int c2 = 0; c2 < 5; c2++) CO[i * 5 + c2] = rndi(4);
}

// where the bundles stand: their wax side by side, centred, with equal gaps that Huddle sets
static void targets(int32_t* tx) {
  const int32_t n = nb;
  int32_t wsum = 0;
  for (int i = 0; i < n; i++) wsum += 3 * BK[i];
  int32_t gap = 0;
  if (n > 1) {
    const int32_t room = ((60 - wsum) * 256) / (n - 1);
    const int32_t gmin = room < 256 ? room : 256;
    const int32_t gmax = room > (30 << 8) ? (30 << 8) : room;
    gap = gmin + (((gmax - gmin) * ((k1 + 256) >> 1)) >> 8);
  }
  int32_t x = (32 << 8) - (((wsum << 8) + gap * (n - 1)) >> 1);
  for (int i = 0; i < n; i++) {
    tx[i] = x + ((3 * BK[i]) << 7);
    x += ((3 * BK[i]) << 8) + gap;
  }
}

static void spawn(int32_t x, int32_t y, int32_t v, int32_t w, int32_t h, int32_t d, int32_t t) {
  int j = 0;
  int32_t low = 99999;
  for (int k = 0; k < NF; k++) {
    if (FL[k] <= 0) {
      j = k;
      low = -1;
      break;
    }
    if (FL[k] < low) {
      low = FL[k];
      j = k;
    }
  }
  FX[j] = x;
  FY[j] = y;
  FV[j] = v;
  FW[j] = w;
  FH[j] = h;
  FD[j] = d;
  FT[j] = t;
  FL[j] = 256;
}

static inline int32_t power(int i) {
  const int32_t k = BK[i] - (BDR[i] >= 0 ? 1 : 0);
  const int32_t ws = 192 + ((k3 * 112) >> 8);
  return (k * ws * BWK[i]) >> 8;
}
static inline int32_t meanLen(int32_t p) { return ((5120 + p * 5) * (186 + ((((k4 + 256) >> 1) * 140) >> 8))) >> 8; }
static inline int32_t baseHw(int i, int32_t p) { return (BK[i] - (BDR[i] >= 0 ? 1 : 0)) * 400 + 128 + (p >> 3); }
static inline int32_t lenAt(int32_t L0, int32_t a, int32_t ph) {
  return (L0 * (256 + ((a * (((GROW[ph >> 8] * 240) >> 8) - 90)) >> 8))) >> 8;
}
static inline int32_t lean(int i) {
  const int32_t w = (sin16(BSA[i]) * 200 + sin16(BSB[i]) * 110) >> 14;
  return w + gl;
}

static void tick() {
  const int32_t n = nb;
  int32_t tx[NB] = {0, 0, 0, 0, 0};
  targets(tx);
  // the draught
  if (GT < 0) {
    if (--GN <= 0) {
      GT = 0;
      GD = (rnd() & 1) ? 1 : -1;
    }
  } else {
    GT++;
    if (GT >= 240) {
      GT = -1;
      GN = 1500 + rndi(3000);
    }
  }
  const int32_t env = GT < 0 ? 0 : GT < 30 ? (GT * 256) / 30 : GT < 120 ? 256 : ((240 - GT) * 256) / 120;
  gl = (GD * env * 1400) >> 8;
  const int32_t om0 = OMQ - ((k3 * 164) >> 8);
  int32_t ph0[NB];
  for (int i = 0; i < n; i++) ph0[i] = BPH[i];
  for (int i = 0; i < n; i++) {
    BX[i] += (tx[i] - BX[i]) >> 4;
    BSA[i] = (BSA[i] + BSF[i]) & 65535;
    BSB[i] = (BSB[i] + BSG[i]) & 65535;
    const int32_t st = BST[i];
    if (st == 0) {
      BTOP[i] += BRATE[i];
      if (BTOP[i] >= GUT) {
        BST[i] = 1;
        BTM[i] = 90;
      }
      if (BDR[i] < 0) {
        if (BK[i] >= 3 && rndi(2400) == 0) {
          BDR[i] = rndi(BK[i]);
          BDT[i] = 120 + rndi(180);
        }
      } else if (--BDT[i] <= 0)
        BDR[i] = -1;
      BLV[i] += (256 - BLV[i]) >> 4;
      // the wick grows a cap of carbon and the flame with it, till the cap drops off
      if ((int32_t)(T & 15) == (i << 1)) BWK[i]++;
      if (BWK[i] > 224 && rndi(65536) < (BWK[i] - 224) * 4) {
        const int32_t cx = BX[i] + ((lean(i) * 40) >> 8);
        spawn(cx, (BTOP[i] >> 4) - 384, -40, 110, 110, gl >> 3, 2);
        BWK[i] = 150 + rndi(40);
      }
    } else if (st == 1) {
      BLV[i] -= (BLV[i] >> 4) + 1;
      if (BLV[i] < 0) BLV[i] = 0;
      if (--BTM[i] <= 0) {
        BST[i] = 2;
        BTM[i] = 120 + rndi(240);
        BLV[i] = 0;
      }
    } else if (st == 2) {
      if (--BTM[i] <= 0) freshBundle(i);
    } else {
      BLV[i] += ((256 - BLV[i]) >> 5) + 1;
      if (BLV[i] >= 250) {
        BLV[i] = 256;
        BST[i] = 0;
      }
    }
    // smoke from a wick that has gone out
    const int32_t top = BTOP[i] >> 4;
    if ((st == 1 || (st == 2 && BTM[i] > 60)) && (T & 7) == 0) {
      spawn(BX[i] + rndi(256) - 128, top - 512, 40, 300, 420, 0, 1);
    }
    if (st == 0 && BDR[i] >= 0 && (T & 15) == 0 && BDT[i] > 60) {
      const int32_t cx = BX[i] - ((3 * BK[i]) << 7) + 3 * (BDR[i] << 8) + 384;
      spawn(cx, top - 256, 30, 200, 300, 0, 1);
    }
    // the beat
    const int32_t p = power(i);
    int32_t at = ((p - 200) * 256) / 450;
    at = at < 0 ? 0 : at > 256 ? 256 : at;
    if (GT >= 0) at = (at * (256 - ((env * 3) >> 2))) >> 8;
    BAMP[i] += (at - BAMP[i]) >> 5;
    int32_t v = om0 + BOM[i] + (BDR[i] >= 0 ? 90 : 0);
    if (BST[i] == 0) {
      for (int j = 0; j < n; j++) {
        if (j == i || BST[j] != 0) continue;
        const int32_t dxq = BX[j] > BX[i] ? BX[j] - BX[i] : BX[i] - BX[j];
        const int32_t dyq = BTOP[j] > BTOP[i] ? (BTOP[j] - BTOP[i]) >> 4 : (BTOP[i] - BTOP[j]) >> 4;
        int32_t g = (dxq - ((3 * (BK[i] + BK[j])) << 7) + (dyq >> 4)) >> 8;
        g = g < 0 ? 0 : g > 63 ? 63 : g;
        const int32_t c = (CC[g] * ((BAMP[j] * BLV[j]) >> 8)) >> 8;
        v += (c * sin16((ph0[j] - ph0[i] - CA[g]) & 65535)) >> 14;
      }
    }
    v += rndi(49) - 24;
    if (env > 0) v += ((rndi(1201) - 600) * env) >> 8;
    const int32_t old = BPH[i];
    const int32_t nw = (old + v) & 65535;
    BPH[i] = nw;
    // the tip pinches off
    const int32_t pq = PIN << 8;
    if (((old - pq) & 65535) > ((nw - pq) & 65535) && BST[i] == 0) {
      const int32_t a = (BAMP[i] * BLV[i]) >> 8;
      if (a > 40) {
        const int32_t L0 = meanLen(p), lp = (L0 * (256 + ((a * 150) >> 8))) >> 8;
        const int32_t hw = baseHw(i, p);
        const int32_t fh = ((((lp * 56) >> 8) * a) >> 8) + 384;
        const int32_t fw = ((((hw * 200) >> 8) * (128 + (a >> 1))) >> 8) + 128;
        const int32_t y = top - ((lp * 196) >> 8);
        const int32_t x = BX[i] + ((lean(i) * 150) >> 8);
        spawn(x, y, (lp * 3) >> 8, fw, fh, (gl * 3) >> 8, 0);
      }
    }
  }
  // flamelets rise, shrink and burn out; smoke rises, spreads and thins
  const int32_t sq = (k4 + 256) >> 1;
  for (int k = 0; k < NF; k++) {
    if (FL[k] <= 0) continue;
    FY[k] -= FV[k];
    FX[k] += FD[k] >> 4;
    if (FT[k] == 2) {
      FL[k] -= 10;
      FV[k] -= 3;
      if (FY[k] >= (TY << 8)) FL[k] = 0;
    } else if (FT[k] == 0) {
      FL[k] -= 7;
      FW[k] -= FW[k] >> 5;
      FH[k] -= FH[k] >> 6;
      if (FL[k] <= 0 && sq > 64) spawn(FX[k], FY[k], 22, 300 + sq * 2, 600 + sq * 2, FD[k], 1);
    } else {
      FL[k] -= 2;
      FV[k] += FV[k] < 60 ? 1 : 0;
      FW[k] += (T & 3) == 0 ? 3 : 0;
      FX[k] += (sin16((FY[k] * 3 + k * 9000) & 65535) * 12) >> 14;
    }
    if (FY[k] < -2048) FL[k] = 0;
  }
  T++;
}

static void first() {
  rs = rnd32() | 1u;
  rs = rs ^ (rnd32() & 0xffff0000u);
  if (rs == 0) rs = 1;
  for (int i = 0; i < NB; i++) {
    BCOL[i] = i & 3;
    freshBundle(i);
    BST[i] = 0;
    BLV[i] = 256;
    BTOP[i] = (52 + rndi(40)) << 12;
  }
  int32_t tx[NB] = {0, 0, 0, 0, 0};
  targets(tx);
  for (int i = 0; i < NB; i++) BX[i] = tx[i];
  GN = 1800 + rndi(3600);
}

static void reset() {
  T = 0;
  rs = 1;
  nb = 3;
  GN = 0;
  GT = -1;
  GD = 1;
  gl = 0;
  for (int i = 0; i < NB; i++) {
    BX[i] = BK[i] = BTOP[i] = BRATE[i] = BCOL[i] = BPH[i] = BOM[i] = BAMP[i] = 0;
    BLV[i] = BST[i] = BTM[i] = BDR[i] = BDT[i] = BWK[i] = BSA[i] = BSB[i] = BSF[i] = BSG[i] = 0;
  }
  for (int i = 0; i < NB * 5; i++) CO[i] = 0;
  for (int k = 0; k < NF; k++) FX[k] = FY[k] = FV[k] = FW[k] = FH[k] = FL[k] = FD[k] = FT[k] = 0;
}

void setup() {
  consts();
  init = 0;
  acc = 0;
  kq = -9999;
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &huddleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bundlesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &wickK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sootK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(huddleK, -256, 256);
  const int32_t k2 = knob256(bundlesK, 0, 1024);
  k3 = knob256(wickK, -256, 256);
  k4 = knob256(sootK, -256, 256);
  const int32_t n = ((k2 + 128) >> 8) + 1;
  if (!init) {
    init = 1;
    nb = n;
    first();
    for (int t = 0; t < WARM; t++) tick();
  }
  if (n != nb) {
    const int32_t was = nb;
    for (int i = was; i < n; i++) freshBundle(i);
    nb = n;
    int32_t tx[NB] = {0, 0, 0, 0, 0};
    targets(tx);
    for (int i = was; i < n; i++) BX[i] = tx[i];
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  if (k4 != kq) flameTable();
  const int32_t n = nb;
  int32_t FLN[NB], FHW[NB], FLE[NB], FNK[NB], FBU[NB], FB[NB], FI[NB], FCY[NB];
  int32_t PLD[NB], PTX[NB], PTY[NB], PPH[NB];
  const int32_t sq = (k4 + 256) >> 1;
  for (int i = 0; i < n; i++) {
    const int32_t p = power(i);
    const int32_t a = (BAMP[i] * BLV[i]) >> 8;
    const int32_t L0 = meanLen(p);
    const int32_t ph = BPH[i] & 65535;
    int32_t L = lenAt(L0, a, ph);
    L = (L * BLV[i]) >> 8;
    FLN[i] = L;
    FHW[i] = (baseHw(i, p) * (96 + ((BLV[i] * 160) >> 8))) >> 8;
    FLE[i] = lean(i);
    FNK[i] = (NECK[ph >> 8] * a) >> 8;
    FBU[i] = (BULGE[ph >> 8] * a) >> 8;
    FB[i] = (BTOP[i] >> 4) - 256;
    FI[i] = (((L >> 8) * (FHW[i] >> 4)) * BLV[i]) >> 8;
    FCY[i] = (FB[i] - (L >> 2)) >> 8;
    // a sooty flame's plume starts at its tip
    PLD[i] = BST[i] == 0 && sq > 140 ? (((((sq - 140) * 256) / 116) * BLV[i]) >> 8) : 0;
    PTX[i] = BX[i] + FLE[i];
    PTY[i] = FB[i] - L;
    PPH[i] = ((int32_t)((T * 900u) & 65535u) + i * 21000) & 65535;
  }
  int32_t row[W * 3];
  int32_t gsr[W];
  int32_t gyr[NB];
  // each bundle's light across the row, and the flamelets and smoke that are alight
  for (int i = 0; i < n; i++) {
    const int32_t cx = BX[i] >> 8;
    for (int x = 0; x < W; x++) {
      const int32_t d = x > cx ? x - cx : cx - x;
      GXR[i * W + x] = GX[d > 63 ? 63 : d];
    }
  }
  int act[NF];
  int na = 0;
  for (int k = 0; k < NF; k++)
    if (FL[k] > 0) act[na++] = k;
  for (int y = 0; y < H; y++) {
    const int32_t yq = (y << 8) + 128;
    // the wall and the table in the flames' light
    for (int i = 0; i < n; i++) {
      const int32_t d = y > FCY[i] ? y - FCY[i] : FCY[i] - y;
      gyr[i] = (FI[i] * GY[d > 127 ? 127 : d]) >> 12;
    }
    for (int x = 0; x < W; x++) gsr[x] = 0;
    for (int i = 0; i < n; i++) {
      const int32_t g = gyr[i];
      const int16_t* gr = GXR + i * W;
      for (int x = 0; x < W; x++) gsr[x] += g * gr[x];
    }
    for (int x = 0; x < W; x++) {
      const int32_t gsum = gsr[x] >> 12;
      gsr[x] = gsum;
      int32_t r, g, b;
      if (y >= TY) {
        const int32_t wood = y == TY ? 70 : 34 - (y - TY) * 3;
        r = 10 + ((gsum * wood) >> 10);
        g = 6 + ((gsum * wood) >> 11);
        b = 3 + ((gsum * wood) >> 13);
      } else {
        r = 4 + ((gsum * 30) >> 10);
        g = 3 + ((gsum * 16) >> 10);
        b = 3 + ((gsum * 8) >> 10);
      }
      row[x * 3] = r;
      row[x * 3 + 1] = g;
      row[x * 3 + 2] = b;
    }
    // the candles
    if (y < TY) {
      for (int i = 0; i < n; i++) {
        const int32_t k = BK[i];
        const int32_t x0 = (BX[i] - ((3 * k) << 7) + 128) >> 8;
        const int32_t top = BTOP[i] >> 12;
        if (y < top) continue;
        const int32_t* wc = WAX[BCOL[i]];
        const int32_t lit = FI[i] >> 2;
        for (int c = 0; c < k; c++) {
          const int32_t ct = top + CO[i * 5 + c];
          if (y < ct) continue;
          const int32_t d = y - ct;
          const int32_t tg = (TG[d > 127 ? 127 : d] * lit) >> 8;
          for (int side = 0; side < 3; side++) {
            const int32_t x = x0 + 3 * c + side;
            if (x < 0 || x >= W) continue;
            int32_t l = ((gsr[x] * 3) >> 5) + tg + 30;
            if (y == ct) l += lit >> 1;
            if (l > 300) l = 300;
            l = (l * SIDE[side]) >> 8;
            if (BDR[i] == c && BST[i] == 0) l = (l * 160) >> 8;
            row[x * 3] = (wc[0] * l) >> 8;
            row[x * 3 + 1] = (wc[1] * l) >> 8;
            row[x * 3 + 2] = (wc[2] * l) >> 8;
          }
        }
      }
    }
    // the varnished table gives each flame back as a short streak under its bundle
    if (y > TY) {
      const int32_t rf = RF[y - TY];
      for (int i = 0; i < n; i++) {
        const int32_t v0 = (FI[i] * rf) >> 13;
        if (v0 <= 0) continue;
        const int32_t cx = BX[i] + ((FLE[i] * 64) >> 8);
        const int32_t hw = (FHW[i] >> 1) + 256;
        const int32_t rc = RCP[(hw >> 3) > 1024 ? 1024 : (hw >> 3)];
        int32_t xa = (cx - hw) >> 8, xb = (cx + hw) >> 8;
        if (xa < 0) xa = 0;
        if (xb > W - 1) xb = W - 1;
        for (int32_t x = xa; x <= xb; x++) {
          const int32_t dx = (x << 8) + 128 - cx;
          const int32_t bi = ((dx < 0 ? -dx : dx) * rc) >> 15;
          if (bi >= 64) continue;
          const int32_t v = (v0 * BUMP[bi]) >> 8;
          row[x * 3] += v;
          row[x * 3 + 1] += (v * 150) >> 8;
          row[x * 3 + 2] += (v * 50) >> 8;
        }
      }
    }
    // the flames
    for (int i = 0; i < n; i++) {
      const int32_t L = FLN[i];
      if (L < 256) continue;
      const int32_t dyq = FB[i] - yq;
      if (dyq < -256 || dyq >= L) continue;
      const int32_t u = dyq <= 0 ? 0 : (dyq * 256) / L;
      int32_t hw = (FHW[i] * PROF[u]) >> 8;
      if (FBU[i]) {
        const int32_t du = u > 205 ? u - 205 : 205 - u;
        if (du < 60) hw += (hw * ((FBU[i] * BUMP[(du * 64) / 60]) >> 8)) >> 8;
      }
      if (FNK[i]) {
        const int32_t du = u > 150 ? u - 150 : 150 - u;
        if (du < 30) hw -= (hw * ((FNK[i] * BUMP[(du * 64) / 30]) >> 8)) >> 8;
      }
      if (hw < 48) continue;
      const int32_t cx = BX[i] + ((FLE[i] * ((u * u) >> 8)) >> 8);
      const int32_t rc = RCP[(hw >> 3) > 1024 ? 1024 : (hw >> 3)];
      const int32_t span = ((hw * 5) >> 2) + 128;
      int32_t xa = (cx - span) >> 8, xb = (cx + span) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const int32_t ui = (u >> 3) > 31 ? 31 : (u >> 3);
      const int32_t ro = ui * 120;
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t dx = (x << 8) + 128 - cx;
        const int32_t ei = ((dx < 0 ? -dx : dx) * rc) >> 16;
        if (ei >= 40) continue;
        const int32_t o = ro + ei * 3;
        row[x * 3] += FCOL[o];
        row[x * 3 + 1] += FCOL[o + 1];
        row[x * 3 + 2] += FCOL[o + 2];
      }
    }
    // the plumes: a thread of smoke from each sooty tip that wavers and widens as it rises
    for (int i = 0; i < n; i++) {
      const int32_t pd = PLD[i];
      if (pd <= 0) continue;
      const int32_t h = PTY[i] - yq;
      if (h < 0 || h >= (64 << 8)) continue;
      const int32_t hl = h >> 8;
      const int32_t cx = PTX[i] + ((hl * 22 * sin16((PPH[i] - hl * 2400) & 65535)) >> 14) + ((gl * hl) >> 5);
      const int32_t w = 160 + hl * 14;
      const int32_t rw = RCP[w >> 3];
      int32_t dens = (pd * (256 - hl * 4)) >> 8;
      if (hl < 3) dens = (dens * (hl + 1)) >> 2;
      int32_t xa = (cx - w) >> 8, xb = (cx + w) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t dx = (x << 8) + 128 - cx;
        const int32_t e = ((dx < 0 ? -dx : dx) * rw) >> 13;
        if (e >= 256) continue;
        const int32_t sm = (dens * (256 - e)) >> 8;
        const int32_t lw = row[x * 3] >> 2;
        row[x * 3] += (sm * (30 + lw)) >> 8;
        row[x * 3 + 1] += (sm * (26 + (lw >> 1))) >> 8;
        row[x * 3 + 2] += (sm * (24 + (lw >> 2))) >> 8;
      }
    }
    // flamelets and smoke
    for (int j = 0; j < na; j++) {
      const int k = act[j];
      const int32_t life = FL[k];
      const int32_t fw = FW[k];
      const int32_t dy = yq - FY[k];
      const int32_t fh = dy < 0 && FT[k] == 0 ? (FH[k] * 5) >> 2 : FH[k];
      if (dy <= -fh || dy >= fh) continue;
      const int32_t qy = ((dy < 0 ? -dy : dy) * 256) / fh;
      const int32_t qy2 = (qy * qy) >> 8;
      const int32_t span = fw;
      int32_t xa = (FX[k] - span) >> 8, xb = (FX[k] + span) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const int32_t rw = RCP[(fw >> 3) > 1024 ? 1024 : (fw >> 3)];
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t dx = (x << 8) + 128 - FX[k];
        const int32_t qx = ((dx < 0 ? -dx : dx) * rw) >> 13;
        const int32_t q = qy2 + ((qx * qx) >> 8);
        if (q >= 256) continue;
        const int32_t dens = ((256 - q) * life) >> 8;
        if (FT[k] != 1) {
          const int32_t q2 = ((256 - q) * (256 - q)) >> 8;
          int32_t h = (((q2 * (120 + (life >> 1))) >> 8) * life) >> 8;
          if (h > 256) h = 256;
          row[x * 3] += RAMP[h * 3];
          row[x * 3 + 1] += RAMP[h * 3 + 1];
          row[x * 3 + 2] += RAMP[h * 3 + 2];
        } else {
          const int32_t sm = (dens * (24 + ((k4 + 256) >> 2))) >> 8;
          const int32_t lw = row[x * 3] >> 2;
          row[x * 3] += (sm * (30 + lw)) >> 8;
          row[x * 3 + 1] += (sm * (26 + (lw >> 1))) >> 8;
          row[x * 3 + 2] += (sm * (24 + (lw >> 2))) >> 8;
        }
      }
    }
    for (int x = 0; x < W; x++) {
      const int32_t r = row[x * 3], g = row[x * 3 + 1], b = row[x * 3 + 2];
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r), (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g),
                         (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace CandleChoir
