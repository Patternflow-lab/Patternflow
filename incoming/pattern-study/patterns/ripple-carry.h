// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ripple Carry
// Author:  patternflow-lab
// Lineage: the binary counter of mechanical marble computers, the Digi-Comp II of 1965 and Turing Tumble, where a ball tips a two-way bit and the bit's new lean decides where the ball goes next; original, pattern round 573
// Twin:    incoming/pattern-study/patterns/ripple-carry.js (the JavaScript is the source of truth)
//
// The device's copy of Ripple Carry, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and the two tables, a sine of 1024 steps and
// the square roots of i << 12 for 2048 steps, are built from integers so the
// JavaScript builds the same ones. A tick moves at most 51 toggles, each an add
// or two against its stop, and 32 marbles, each a step along a straight fall, a
// rail, the lift or a toggle's arm; a marble on a rail or in the lift looks
// over the other 31 for the one ahead of it, and a waiting marble looks along
// its row's rods at four toggles at most. A frame copies the board, which is
// laid once, draws the rods as rows of pixels, then each toggle twice, its
// glow and its bar: for each LED near the bar two multiplies give the distance
// along and across it, and a table read only past the bar's ends. A marble is
// two table reads an LED over about 25 LEDs. The glow's added light saturates
// at 255, so the light is summed in a 64 x 128 x 3 byte buffer and the board
// is kept in a second; setup() takes both from PFMem, 24 KB each. No libm call
// runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace RippleCarry {
const char* NAME = "Ripple Carry";
const char* const KNOB_LABELS[4] = {"Links", "Marbles", "Wear", "Pitch"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int NBM = 12;
constexpr int NT = 3 + 4 * NBM;
constexpr int NM = 32;
constexpr int NLK = 3 * NBM;
constexpr int WARM = 3600;

constexpr int32_t CX[4] = {2432, 6272, 10112, 13952};
constexpr int32_t TRX[3] = {32 << 8, 17 << 8, 47 << 8};
constexpr int32_t TRY[3] = {17 << 8, 27 << 8, 27 << 8};
constexpr int32_t TRHL = 1152;
constexpr int32_t Y0 = 38 << 8, Y1 = 112 << 8;
constexpr int32_t RN = 730;
constexpr int32_t TOPY = 640;
constexpr int32_t LOWY = 2432;
constexpr int32_t LX = 0;
constexpr int32_t UEND = 15744;
constexpr int32_t GATEX = 37 << 8;
constexpr int32_t RAILY = 30848;
constexpr int32_t GUTX = 1664;
constexpr int32_t SP = 1178;
constexpr int32_t G = 20, VMAX = 704, V0 = 96;
constexpr int32_t RACC = 10;
constexpr int32_t TOPV = 256, LOWV = 256, RAILV = 358;
constexpr int32_t LV = 128;
constexpr int32_t GATE = 10;
constexpr int32_t AACC = 900;
constexpr int32_t AMIN = 1800;
constexpr int32_t BMAX = 6;
constexpr int32_t GD = 3;
constexpr int32_t HW = 224;
constexpr int32_t PNB[5] = {5, 6, 8, 10, 12};
constexpr int32_t PHL[5] = {1408, 1280, 1152, 1024, 896};
constexpr int32_t POOL[5] = {2, 5, 10, 18, 32};

constexpr int32_t OFF = 0, LIFT = 1, TOP = 2, FALL = 3, WAIT = 4, RIDE = 5, RAIL = 6, LOW = 7;
constexpr int32_t FT_TOG = 0, FT_GUT = 1, FT_RAIL = 2, FT_LOW = 3;

// knobs, opening where the Lab opens them
float linksK = 0.0f;
float marblesK = 2.0f;
float wearK = 0.0f;
float pitchK = 0.06f;

static int16_t SIN[1025];
static int16_t SQT[2048];  // square root of i << 12

static uint8_t* buf = nullptr;  // the light, 64 x 128 x 3, from PFMem
static uint8_t* bg = nullptr;   // the board, the same size, from PFMem

static int init = 0;
static int32_t acc = 0;
static uint32_t rs = 1;
static int32_t T = 0, GT = 0;
static int32_t np = 10, wa = 256, ps = 2, nb = 8, A = 61, E = 92, p16 = 1664, thr = 16384;

static int32_t TB[NT], TA[NT], TV[NT], TT[NT], TM[NT], TC[NT], TD[NT], TDB[NT], TDR[NT], TR[NT], TF[NT], TS[NT], TK[NT],
    TPX[NT], TPY[NT], THL[NT];
static int32_t LK[NLK], LA[NLK];
static int32_t MM[NM], MX[NM], MY[NM], MV[NM], MS[NM], ML[NM], MUX[NM], MUY[NM], MX0[NM], MY0[NM], MX1[NM], MY1[NM],
    MK[NM], MT[NM], MSD[NM], MRR[NM], MRV[NM];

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

static inline int tg(int c, int i) { return 3 + c * NBM + i; }
static inline int32_t lean(int32_t b) { return b ? -(A << 8) : (A << 8); }

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  SIN[1024] = SIN[0];
  for (int i = 0; i < 2048; i++) SQT[i] = (int16_t)isqrt(i << 12);
}

static void lay() {
  for (int t = 0; t < 3; t++) {
    TPX[t] = TRX[t];
    TPY[t] = TRY[t];
    THL[t] = TRHL;
  }
  for (int c = 0; c < 4; c++) {
    for (int i = 0; i < NBM; i++) {
      const int t = tg(c, i);
      TPX[t] = CX[c];
      TPY[t] = i < nb ? Y0 + ((Y1 - Y0) * i) / (nb - 1) : Y1;
      THL[t] = PHL[ps];
    }
  }
}

static void put(int x, int y, uint8_t r, uint8_t g, uint8_t b) {
  uint8_t* o = bg + (y * W + x) * 3;
  o[0] = r;
  o[1] = g;
  o[2] = b;
}

static void board() {
  const int32_t s1 = rndi(1024);
  const int32_t s2 = rndi(1024);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int32_t ph = x * 40 + ((sin10(y * 3 + s1) * 30) >> 14) + ((sin10(y * 11 + x * 7 + s2) * 10) >> 14);
      const int32_t g = (sin10(ph * 3) + 16384) >> 11;
      const int32_t n = hash8(x * 131 + y * 7919) & 3;
      uint8_t* o = bg + (y * W + x) * 3;
      o[0] = (uint8_t)(8 + ((g * 9) >> 4) + n);
      o[1] = (uint8_t)(5 + ((g * 7) >> 4) + (n >> 1));
      o[2] = (uint8_t)(3 + ((g * 5) >> 4) + (n >> 1));
    }
  }
  for (int c = 0; c < 4; c++) {
    const int x = (CX[c] - GUTX) >> 8;
    for (int y = 34; y < 122; y++) {
      uint8_t* o = bg + (y * W + x) * 3;
      o[0] = (uint8_t)((o[0] * 150) >> 8);
      o[1] = (uint8_t)((o[1] * 150) >> 8);
      o[2] = (uint8_t)((o[2] * 150) >> 8);
    }
  }
  for (int x = 0; x < W; x++) {
    put(x, 5, 92, 66, 28);
    put(x, 6, 4, 3, 2);
  }
  for (int x = 34; x < W; x++) {
    put(x, 12, 92, 66, 28);
    put(x, 13, 4, 3, 2);
  }
  for (int y = 7; y < 12; y++) put(34, y, 70, 50, 22);
  for (int x = 0; x < W; x++) {
    put(x, 123, 92, 66, 28);
    put(x, 124, 4, 3, 2);
  }
}

static void first() {
  rs = rnd32() | 1u;
  rs = rs ^ (rnd32() & 0xffff0000u);
  if (rs == 0) rs = 1;
  for (int t = 0; t < NT; t++) TB[t] = (int32_t)(rnd() >> 31);
  for (int l = 0; l < NLK; l++) LK[l] = (int32_t)(rnd() >> 16);
  board();
  lay();
  for (int t = 0; t < NT; t++) TA[t] = TT[t] = lean(TB[t]);
  for (int m = 0; m < NM; m++) MM[m] = OFF;
}

static inline bool idle(int t) { return !TM[t] && !TC[t] && !TD[t] && !TR[t]; }
static inline bool free_(int t) { return !TC[t] && !TD[t] && !TR[t]; }

static bool busy(int t) {
  if (t < 3) return !free_(t);
  const int c = (t - 3) / NBM, i = (t - 3) % NBM;
  int lo = c, hi = c;
  while (lo > 0 && LA[i * 3 + lo - 1]) lo--;
  while (hi < 3 && LA[i * 3 + hi]) hi++;
  for (int k = lo; k <= hi; k++)
    if (!free_(tg(k, i))) return true;
  return false;
}

static void tip(int t, int32_t nbit, int32_t mis) {
  if (mis)
    TR[t] = 1;
  else
    TB[t] = nbit;
  TT[t] = lean(nbit);
  TM[t] = 1;
  TK[t] = 0;
}

static void fall(int m, int32_t x1, int32_t y1, int32_t kind, int32_t tgt) {
  const int32_t dx = x1 - MX[m], dy = y1 - MY[m];
  int32_t L = isqrt(dx * dx + dy * dy);
  if (L < 1) L = 1;
  MUX[m] = (dx * 4096) / L;
  MUY[m] = (dy * 4096) / L;
  MS[m] = 0;
  ML[m] = L;
  MX0[m] = MX[m];
  MY0[m] = MY[m];
  MX1[m] = x1;
  MY1[m] = y1;
  MK[m] = kind;
  MT[m] = tgt;
  if (MV[m] < V0) MV[m] = V0;
  MM[m] = FALL;
}

static void fallTo(int m, int t) {
  const int32_t a = lean(TB[t]) >> 8;
  fall(m, TPX[t] + ((RN * sin10(a)) >> 14), TPY[t] - ((RN * cos10(a)) >> 14), FT_TOG, t);
}

static void strike(int t, int m) {
  const int32_t b = TB[t], nbit = b ^ 1;
  const int32_t mis = (int32_t)(rnd() & 0xffffu) < p16 ? 1 : 0;
  tip(t, nbit, mis);
  TF[t] = 256;
  TC[t] = m + 1;
  MM[m] = RIDE;
  MT[m] = t;
  MSD[m] = b ? 1 : -1;
  MRR[m] = 0;
  MRV[m] = 0;
  MV[m] = 0;
  if (t >= 3) {
    const int c = (t - 3) / NBM, i = (t - 3) % NBM;
    int lo = c, hi = c;
    while (lo > 0 && LA[i * 3 + lo - 1]) lo--;
    while (hi < 3 && LA[i * 3 + hi]) hi++;
    for (int k = lo; k <= hi; k++) {
      if (k == c) continue;
      const int f = tg(k, i);
      TD[f] = (k > c ? k - c : c - k) * GD;
      TDB[f] = nbit;
      TDR[f] = mis;
    }
  }
}

static void leave(int m, int t) {
  TC[t] = 0;
  MV[m] = MRV[m];
  const int32_t sd = MSD[m];
  if (t == 0)
    fallTo(m, sd > 0 ? 2 : 1);
  else if (t < 3)
    fallTo(m, tg((t - 1) * 2 + (sd > 0 ? 1 : 0), 0));
  else {
    const int c = (t - 3) / NBM, i = (t - 3) % NBM;
    if (sd < 0)
      fall(m, CX[c] - GUTX, MY[m] + 768, FT_GUT, 0);
    else if (i + 1 < nb)
      fallTo(m, tg(c, i + 1));
    else
      fall(m, MX[m], RAILY, FT_RAIL, 0);
  }
}

static void toggles() {
  for (int q = 0; q < 3 + 4 * nb; q++) {
    const int t = q < 3 ? q : tg((q - 3) / nb, (q - 3) % nb);
    if (TD[t] > 0) {
      TD[t]--;
      if (TD[t] == 0) {
        if (lean(TDB[t]) != TA[t]) TF[t] = 200;
        tip(t, TDB[t], TDR[t]);
      }
    }
    if (TM[t]) {
      const int32_t d = TT[t] - TA[t];
      if (d == 0 && TV[t] == 0)
        TM[t] = 0;
      else {
        TV[t] += d > 0 ? AACC : d < 0 ? -AACC : 0;
        TA[t] += TV[t];
        const int32_t sg = TT[t] > 0 ? 1 : -1;
        if ((TA[t] - TT[t]) * sg > 0) {
          TA[t] = TT[t];
          TV[t] = -((TV[t] * E) >> 8);
          TK[t]++;
          if ((TV[t] < AMIN && TV[t] > -AMIN) || TK[t] >= BMAX) {
            TV[t] = 0;
            TM[t] = 0;
          }
        }
      }
    }
    if (TF[t]) TF[t] = (TF[t] * 242) >> 8;
    if (TS[t]) TS[t] = (TS[t] * 248) >> 8;
    if (!TM[t] && !TC[t] && !TD[t]) {
      if (TR[t]) {
        TR[t] = 0;
        TS[t] = 256;
        TT[t] = lean(TB[t]);
        TM[t] = 1;
        TK[t] = 0;
      } else {
        TA[t] = TT[t] = lean(TB[t]);
      }
    }
  }
}

static void sync() {
  for (int i = 0; i < nb; i++) {
    for (int c = 0; c < 3; c++) {
      if (!LA[i * 3 + c]) continue;
      const int a = tg(c, i), b = tg(c + 1, i);
      if (TB[a] != TB[b] && idle(a) && idle(b)) {
        tip(b, TB[a], 0);
        TF[b] = 160;
      }
    }
  }
}

static bool liftIn() {
  for (int j = 0; j < NM; j++)
    if (MM[j] == LIFT && MY[j] > RAILY - SP) return false;
  return true;
}

static void marbles() {
  for (int m = 0; m < NM; m++) {
    const int32_t md = MM[m];
    if (md == OFF) {
      if (m < np && liftIn()) {
        MM[m] = LIFT;
        MX[m] = LX;
        MY[m] = RAILY;
        MV[m] = 0;
      }
    } else if (md == LIFT) {
      int32_t lim = TOPY;
      for (int j = 0; j < NM; j++) {
        if (j != m && MM[j] == LIFT && MY[j] < MY[m] && MY[j] + SP > lim) lim = MY[j] + SP;
      }
      int32_t y = MY[m] - LV;
      if (y < lim) y = lim;
      if (y < MY[m]) MY[m] = y;
      if (MY[m] == TOPY) {
        bool room = true;
        for (int j = 0; j < NM; j++)
          if (MM[j] == TOP && MX[j] < LX + SP) room = false;
        if (room) MM[m] = TOP;
      }
    } else if (md == TOP) {
      int32_t lim = UEND;
      bool low = true;
      for (int j = 0; j < NM; j++) {
        if (j != m && MM[j] == TOP && MX[j] > MX[m] && MX[j] - SP < lim) lim = MX[j] - SP;
        if (MM[j] == FALL && MK[j] == FT_LOW) {
          low = false;
          if (UEND - SP < lim) lim = UEND - SP;
        }
        if (MM[j] == LOW && MX[j] > UEND - SP) low = false;
      }
      int32_t x = MX[m] + TOPV;
      if (x > lim) x = lim;
      if (x > MX[m]) MX[m] = x;
      if (MX[m] == UEND && low) {
        MV[m] = V0;
        fall(m, UEND, LOWY, FT_LOW, 0);
      }
    } else if (md == LOW) {
      int32_t lim = GATEX;
      for (int j = 0; j < NM; j++) {
        if (j != m && MM[j] == LOW && MX[j] < MX[m] && MX[j] + SP > lim) lim = MX[j] + SP;
      }
      int32_t x = MX[m] - LOWV;
      if (x < lim) x = lim;
      if (x < MX[m]) MX[m] = x;
    } else if (md == FALL) {
      int32_t v = MV[m] + G;
      if (v > VMAX) v = VMAX;
      MV[m] = v;
      MS[m] += v;
      if (MS[m] >= ML[m]) {
        MX[m] = MX1[m];
        MY[m] = MY1[m];
        const int32_t k = MK[m];
        if (k == FT_TOG)
          MM[m] = WAIT;
        else if (k == FT_GUT)
          fall(m, MX[m], RAILY, FT_RAIL, 0);
        else if (k == FT_LOW)
          MM[m] = LOW;
        else
          MM[m] = RAIL;
      } else {
        MX[m] = MX0[m] + ((MUX[m] * MS[m]) >> 12);
        MY[m] = MY0[m] + ((MUY[m] * MS[m]) >> 12);
      }
    } else if (md == WAIT) {
      if (!busy(MT[m])) strike(MT[m], m);
    } else if (md == RIDE) {
      const int t = MT[m];
      MRV[m] += RACC;
      MRR[m] += MRV[m];
      const int32_t a = TA[t] >> 8, c = cos10(a), sn = sin10(a), r = MRR[m] * MSD[m];
      MX[m] = TPX[t] + ((r * c) >> 14) + ((RN * sn) >> 14);
      MY[m] = TPY[t] + ((r * sn) >> 14) - ((RN * c) >> 14);
      if (MRR[m] >= THL[t]) leave(m, t);
    } else if (md == RAIL) {
      int32_t lim = LX;
      for (int j = 0; j < NM; j++) {
        if (j != m && MM[j] == RAIL && MX[j] < MX[m] && MX[j] + SP > lim) lim = MX[j] + SP;
      }
      int32_t x = MX[m] - RAILV;
      if (x < lim) x = lim;
      if (x < MX[m]) MX[m] = x;
      if (MX[m] == LX) {
        if (m >= np)
          MM[m] = OFF;
        else if (liftIn())
          MM[m] = LIFT;
      }
    }
  }
}

static void gate() {
  if (GT > 0) {
    GT--;
    return;
  }
  int f = -1;
  for (int m = 0; m < NM; m++)
    if (MM[m] == LOW && (f < 0 || MX[m] < MX[f])) f = m;
  if (f < 0 || MX[f] > GATEX + 64) return;
  if (!free_(0)) return;
  for (int m = 0; m < NM; m++) {
    const int32_t md = MM[m];
    if (MT[m] == 0 && (md == WAIT || md == RIDE || (md == FALL && MK[m] == FT_TOG))) return;
  }
  GT = GATE;
  MV[f] = V0;
  fallTo(f, 0);
}

static void tick() {
  T++;
  sync();
  toggles();
  marbles();
  gate();
}

static void repitch() {
  lay();
  for (int t = 3; t < NT; t++) {
    TC[t] = 0;
    TM[t] = 0;
    TV[t] = 0;
    TD[t] = 0;
    TR[t] = 0;
    TS[t] = 0;
    TA[t] = TT[t] = lean(TB[t]);
  }
  for (int m = 0; m < NM; m++) {
    const int32_t md = MM[m];
    const bool inCol = ((md == WAIT || md == RIDE) && MT[m] >= 3) ||
                       (md == FALL && (MK[m] == FT_GUT || (MK[m] == FT_TOG && MT[m] >= 3)));
    if (inCol) {
      MV[m] = V0;
      fall(m, MX[m], RAILY, FT_RAIL, 0);
    }
  }
}

static void reset() {
  T = 0;
  GT = 0;
  rs = 1;
  for (int t = 0; t < NT; t++)
    TB[t] = TA[t] = TV[t] = TT[t] = TM[t] = TC[t] = TD[t] = TDB[t] = TDR[t] = TR[t] = TF[t] = TS[t] = TK[t] = TPX[t] =
        TPY[t] = THL[t] = 0;
  for (int l = 0; l < NLK; l++) LK[l] = LA[l] = 0;
  for (int m = 0; m < NM; m++)
    MM[m] = MX[m] = MY[m] = MV[m] = MS[m] = ML[m] = MUX[m] = MUY[m] = MX0[m] = MY0[m] = MX1[m] = MY1[m] = MK[m] =
        MT[m] = MSD[m] = MRR[m] = MRV[m] = 0;
}

void setup() {
  consts();
  if (!buf) buf = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!bg) bg = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  init = 0;
  acc = 0;
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &linksK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &marblesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &wearK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pitchK, -1.0f, 1.0f, 2.0f / 48.0f);
  const int32_t u = knob256(linksK, -256, 256) + 256;
  thr = (u * u) >> 2;
  int32_t ni = (knob256(marblesK, 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  np = POOL[ni];
  wa = knob256(wearK, -256, 256) + 256;
  A = 90 - ((wa * 56) >> 9);
  E = 60 + ((((wa * wa) >> 9) * 130) >> 9);
  p16 = ((((wa * wa) >> 9) * wa) >> 9) * 26;
  int32_t p = ((knob256(pitchK, -256, 256) + 256) * 5) >> 9;
  if (p > 4) p = 4;
  if (!init) {
    init = 1;
    ps = p;
    nb = PNB[p];
    first();
    for (int l = 0; l < NLK; l++) LA[l] = LK[l] < thr ? 1 : 0;
    for (int t = 0; t < WARM; t++) tick();
  }
  for (int l = 0; l < NLK; l++) LA[l] = LK[l] < thr ? 1 : 0;
  if (p != ps) {
    ps = p;
    nb = PNB[p];
    repitch();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void blend(uint8_t* o, int32_t r, int32_t g, int32_t b, int32_t cov) {
  o[0] = (uint8_t)(o[0] + (((r - o[0]) * cov) >> 8));
  o[1] = (uint8_t)(o[1] + (((g - o[1]) * cov) >> 8));
  o[2] = (uint8_t)(o[2] + (((b - o[2]) * cov) >> 8));
}

static void rod(int32_t x0, int32_t x1, int32_t y, int32_t fl) {
  const int32_t r = 150 + (((255 - 150) * fl) >> 9), g = 108 + (((236 - 108) * fl) >> 9), b = 46 + (((190 - 46) * fl) >> 9);
  const int32_t ya = (y - 320) >> 8, yb = (y + 320) >> 8;
  for (int32_t yy = ya; yy <= yb; yy++) {
    if (yy < 0 || yy >= H) continue;
    int32_t dy = yy * 256 + 128 - y;
    if (dy < 0) dy = -dy;
    int32_t cov = 176 + 128 - dy;
    if (cov <= 0) continue;
    if (cov > 256) cov = 256;
    for (int32_t x = x0 >> 8; x < (x1 >> 8); x++) blend(buf + (yy * W + x) * 3, r, g, b, cov);
  }
}

static void bar(int t, bool glow, int32_t cr, int32_t cg, int32_t cb, int32_t am) {
  const int32_t px = TPX[t], py = TPY[t], hl = THL[t];
  const int32_t a = TA[t] >> 8, c = cos10(a), sn = sin10(a);
  const int32_t mg = glow ? 896 : HW + 256, reach = glow ? 768 : HW + 128;
  const int32_t rx = ((hl * (c < 0 ? -c : c)) >> 14) + mg, ry = ((hl * (sn < 0 ? -sn : sn)) >> 14) + mg;
  const int32_t xa = (px - rx) >> 8, xb = (px + rx) >> 8, ya = (py - ry) >> 8, yb = (py + ry) >> 8;
  for (int32_t y = ya; y <= yb; y++) {
    if (y < 0 || y >= H) continue;
    const int32_t dy = y * 256 + 128 - py;
    for (int32_t x = xa; x <= xb; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = x * 256 + 128 - px;
      int32_t al = (dx * c + dy * sn) >> 14;
      int32_t pe = (dy * c - dx * sn) >> 14;
      if (al < 0) al = -al;
      if (pe < 0) pe = -pe;
      const int32_t ex = al - hl;
      if (pe >= reach || ex >= reach) continue;
      const int32_t d = ex > 0 ? SQT[(pe * pe + ex * ex) >> 12] : pe;
      uint8_t* o = buf + (y * W + x) * 3;
      if (glow) {
        if (d >= 768) continue;
        int32_t gq = ((768 - d) * 85) >> 8;
        gq = (gq * gq) >> 8;
        const int32_t add = (gq * am) >> 8;
        int32_t v = o[0] + ((84 * add) >> 8);
        o[0] = (uint8_t)(v > 255 ? 255 : v);
        v = o[1] + ((42 * add) >> 8);
        o[1] = (uint8_t)(v > 255 ? 255 : v);
        v = o[2] + ((8 * add) >> 8);
        o[2] = (uint8_t)(v > 255 ? 255 : v);
      } else {
        int32_t cov = HW + 128 - d;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        blend(o, cr, cg, cb, cov);
      }
    }
  }
}

static void pin(int32_t x, int32_t y, int32_t cov) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  blend(buf + (y * W + x) * 3, 190, 142, 66, cov);
}

static int32_t amber(int t) {
  const int32_t A8 = A << 8;
  int32_t n = A8 - TA[t];
  if (n < 0) n = 0;
  if (n > 2 * A8) n = 2 * A8;
  return (n * 128) / A8;
}

static void ball(int32_t mx, int32_t my) {
  const int32_t xa = (mx - 704) >> 8, xb = (mx + 704) >> 8, ya = (my - 704) >> 8, yb = (my + 704) >> 8;
  for (int32_t y = ya; y <= yb; y++) {
    if (y < 0 || y >= H) continue;
    const int32_t dy = y * 256 + 128 - my;
    for (int32_t x = xa; x <= xb; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = x * 256 + 128 - mx;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= 495616) continue;
      const int32_t d = SQT[d2 >> 12];
      int32_t cov = 704 - d;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      const int32_t nz = d2 < 331776 ? SQT[(331776 - d2) >> 12] : 0;
      int32_t lam = ((-115 * dx - 154 * dy + 169 * nz) * 455) >> 18;
      if (lam < 0) lam = 0;
      if (lam > 256) lam = 256;
      const int32_t l2 = (lam * lam) >> 8, l4 = (l2 * l2) >> 8, l8 = (l4 * l4) >> 8, l16 = (l8 * l8) >> 8;
      int32_t wb = dy - 64;
      wb = wb < 0 ? 0 : (wb * 3) >> 3;
      const int32_t sh = 60 + ((lam * 196) >> 8);
      int32_t r = ((128 * sh) >> 8) + ((255 * l16) >> 8) + ((120 * wb) >> 8);
      int32_t g = ((134 * sh) >> 8) + ((248 * l16) >> 8) + ((70 * wb) >> 8);
      int32_t b = ((146 * sh) >> 8) + ((230 * l16) >> 8) + ((20 * wb) >> 8);
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      blend(buf + (y * W + x) * 3, r, g, b, cov);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !buf || !bg) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memcpy(buf, bg, (size_t)W * H * 3);
  for (int i = 0; i < nb; i++) {
    for (int c = 0; c < 3; c++) {
      if (!LA[i * 3 + c]) continue;
      const int a = tg(c, i), b = tg(c + 1, i);
      rod(CX[c], CX[c + 1], TPY[a], TF[a] > TF[b] ? TF[a] : TF[b]);
    }
  }
  const int n = 3 + 4 * nb;
  for (int q = 3; q < n; q++) {
    const int t = tg((q - 3) / nb, (q - 3) % nb);
    const int32_t am = amber(t);
    if (am > 0) bar(t, true, 0, 0, 0, am);
  }
  for (int q = 0; q < n; q++) {
    const int t = q < 3 ? q : tg((q - 3) / nb, (q - 3) % nb);
    int32_t r, g, b;
    if (t < 3) {
      r = 150;
      g = 116;
      b = 64;
    } else {
      const int32_t am = amber(t);
      r = 36 + (((250 - 36) * am) >> 8);
      g = 112 + (((160 - 112) * am) >> 8);
      b = 136 + (((50 - 136) * am) >> 8);
    }
    const int32_t f = TF[t];
    r += ((255 - r) * f) >> 8;
    g += ((236 - g) * f) >> 8;
    b += ((190 - b) * f) >> 8;
    const int32_t sl = TS[t];
    r += ((232 - r) * sl) >> 8;
    g += ((52 - g) * sl) >> 8;
    b += ((36 - b) * sl) >> 8;
    bar(t, false, r, g, b, 0);
    bool joined = false;
    if (t >= 3) {
      const int c = (q - 3) / nb, i = (q - 3) % nb;
      joined = (c > 0 && LA[i * 3 + c - 1]) || (c < 3 && LA[i * 3 + c]);
    }
    const int32_t hx = TPX[t] >> 8, hy = TPY[t] >> 8;
    pin(hx, hy, joined ? 220 : 160);
    if (joined) {
      pin(hx - 1, hy, 120);
      pin(hx + 1, hy, 120);
      pin(hx, hy - 1, 120);
      pin(hx, hy + 1, 120);
    }
  }
  for (int m = 0; m < NM; m++) {
    const int32_t md = MM[m];
    if (md == OFF) continue;
    if (MX[m] < -768 || MX[m] > (W << 8) + 768) continue;
    ball(MX[m], MY[m]);
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* o = buf + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  PFCanvas::present();
}
}  // namespace RippleCarry
