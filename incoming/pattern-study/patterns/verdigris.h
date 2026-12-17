// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Verdigris
// Author:  patternflow-lab
// Lineage: original, pattern round 585
// Twin:    incoming/pattern-study/patterns/verdigris.js (the JavaScript is the source of truth)
// Round:   585
//
// The device's copy of Verdigris, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps from
// integers so the JavaScript builds the same one. The roof is nine bytes an
// LED from PFMem, 72 KB in all: which sheet, how far down it, how quickly the
// air works there, the light, two bulges, a streak, a speckle and the green
// the rain has washed onto it. Laying the roof out again, on a turn of
// Courses, costs five value noises an LED once. A tick walks the sheets of one
// storm and the 64 rivulets, and while the roof is wet two columns of 128 LEDs
// for the green the rain carries down. A sheet laid clears its LEDs' green in
// one pass over the roof. A frame works out each of the 128 sheets' age and
// where its green stops once, then reads eight bytes an LED and does about a
// dozen multiplies. A row adds up the three cloud shadows over the stretch
// each one covers, in a buffer of 64 that the row clears behind it, and the
// rivulets' six LEDs each are drawn again over the roof. The statics are about
// 23 KB. No libm call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Verdigris {
const char* NAME = "Verdigris";
const char* const KNOB_LABELS[4] = {"Mends", "Courses", "Rain", "Salt"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = 64;
constexpr int32_t H = 128;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t MAXSH = 128;
constexpr int32_t NCOL = 8;
constexpr int32_t MAXK = 16;
constexpr int32_t NDR = 64;
constexpr int32_t WARM = 1800;
constexpr int32_t AMAX = 65536;
constexpr int32_t SHINE = 600;
constexpr int32_t NCO[5] = {5, 7, 9, 12, 16};
constexpr int32_t SWD[5] = {44, 31, 24, 18, 14};
constexpr int32_t P_CALM = 0, P_LIFT = 1, P_GONE = 2, P_LAY = 3;
constexpr int32_t LT = 84, PEEL = 16, GT = 90, LAYT = 22, LAYP = 8;
constexpr uint8_t S_ON = 0, S_LIFT = 1, S_GONE = 2, S_LAY = 3;
constexpr int32_t MW[5] = {1000, 600, 320, 175, 100};
constexpr int32_t RHT[5] = {12, 22, 34, 46, 60};
constexpr int32_t RWT[5] = {14, 24, 34, 46, 64};
constexpr int32_t TAU[5] = {25000, 11000, 5000, 3200, 2100};
constexpr int32_t CRR[5] = {105, 225, 384, 540, 705};
constexpr int32_t PCR[5] = {128, 190, 255, 255, 255};
constexpr int32_t SWT[5] = {4000, 2200, 1300, 700, 360};
constexpr int32_t SLN[5] = {200, 300, 420, 600, 840};
constexpr int32_t DRK[5] = {60, 90, 130, 170, 220};
constexpr int32_t SGN[5] = {0, 60, 140, 220, 300};
constexpr int32_t SFR[5] = {180, 220, 256, 310, 370};
constexpr int32_t CLW[5] = {1400, 700, 380, 220, 140};
constexpr int32_t NCL = 3;
constexpr int32_t CLD = 120;
constexpr int32_t DSAT = 56;
constexpr int32_t KP[11] = {0, 10, 24, 44, 70, 104, 136, 164, 190, 220, 255};
constexpr int32_t KN[33] = {240, 132, 88, 226, 112, 72, 196, 88, 54, 150, 66, 42, 100, 50, 36, 62, 40, 34, 50, 46, 38, 50, 70, 54, 56, 108, 86, 70, 142, 116, 98, 172, 146};
constexpr int32_t KC[33] = {236, 128, 84, 214, 102, 66, 170, 76, 48, 118, 54, 36, 72, 40, 30, 44, 30, 26, 38, 32, 28, 42, 48, 36, 58, 76, 54, 76, 104, 76, 102, 128, 98};
constexpr int32_t KS[33] = {240, 132, 88, 228, 114, 76, 200, 92, 60, 160, 74, 50, 118, 62, 46, 82, 62, 52, 62, 82, 74, 54, 108, 102, 60, 140, 132, 84, 172, 162, 132, 202, 192};
constexpr int32_t DKR = 112, DKG = 82, DKB = 56;
constexpr int32_t RIMR = 226, RIMG = 136, RIMB = 92;
constexpr int32_t SKR = 206, SKG = 212, SKB = 220;
constexpr int32_t HIR = 255, HIG = 226, HIB = 196;
constexpr int32_t CRR2 = 208, CRG2 = 230, CRB2 = 222;
constexpr int32_t OVT[6] = {200, 150, 110, 76, 48, 24};

float mendsK = 0.0f;
float coursesK = 2.0f;
float rainK = 0.0f;
float saltK = 0.06f;

static int16_t SN[4096];

// the roof, LED by LED, from PFMem
static uint8_t* ID = nullptr;
static uint8_t* VV = nullptr;
static uint8_t* ER = nullptr;
static uint8_t* SH = nullptr;
static int8_t* LA = nullptr;
static int8_t* LB = nullptr;
static uint8_t* FL = nullptr;
static uint8_t* SP = nullptr;
static uint8_t* ST = nullptr;

// the sheets
static int32_t BI[MAXSH], SR[MAXSH], SC[MAXSH], LIM[MAXSH], GAP[MAXSH], FLP[MAXSH], TB[MAXSH], TR[MAXSH];
static uint8_t SS[MAXSH];
// the storm and the repair
static int32_t ph = P_CALM, waitT = 0, pt = 0, cn = 0, li = 0, aim = 0;
static int32_t CK[MAXK];
// the weather
static int32_t rainT = 0, rainLen = 0, nextRain = 0, WT = 0, scol = 0;
static int32_t DX[NDR], DY[NDR], DV[NDR], DL[NDR], DR[NDR];
// the clouds
static int32_t wind = 0, nextCloud = 0;
static int32_t CX[NCL], CY[NCL], CVX[NCL], CVY[NCL], CR[NCL], CT[NCL];
static int32_t FCX[NCL], FCY[NCL], FR2[NCL], FK[NCL];
static int32_t CDR[W];
// the patina's colours
static int32_t RR[256], RG[256], RB[256], RP[256], PCT[256];
static int32_t STR = 80, STG = 160, STB = 132;

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static uint32_t seed = 0;
static int32_t T = 0, sa = 0;
static int32_t mends = 0, ni = 2, rv = 0, sv = 0, rsv = 9999, cr = 256, pc = 255, sg = 140;
static int32_t nco = 9, sw = 24;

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

static inline int32_t sinF(int32_t a) { return SN[(a >> 4) & 4095]; }
static inline int32_t cosF(int32_t a) { return SN[((a >> 4) + 1024) & 4095]; }

static inline uint32_t hash32(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}
static inline int32_t hv(uint32_t sd, int32_t a, int32_t b) {
  return (int32_t)(hash32((uint32_t)b * 0x27d4eb2du + (uint32_t)a * 0x165667b1u + sd) & 255u);
}
// value noise, 0..255, on cells 1 << bx across and 1 << by down
static int32_t vn(uint32_t sd, int32_t x, int32_t y, int32_t bx, int32_t by) {
  const int32_t ix = x >> bx, iy = y >> by;
  const int32_t fx = ((x & ((1 << bx) - 1)) << 8) >> bx, fy = ((y & ((1 << by) - 1)) << 8) >> by;
  const int32_t a = hv(sd, ix, iy), b = hv(sd, ix + 1, iy), c = hv(sd, ix, iy + 1), d = hv(sd, ix + 1, iy + 1);
  const int32_t t0 = a + (((b - a) * fx) >> 8), t1 = c + (((d - c) * fx) >> 8);
  return t0 + (((t1 - t0) * fy) >> 8);
}

// a knob's table read at v, -256..256
static int32_t tab(const int32_t* t, int32_t v) {
  const int32_t u = v + 256, i = u >> 7, f = u & 127;
  return i >= 4 ? t[4] : t[i] + (((t[i + 1] - t[i]) * f) >> 7);
}

static void consts() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
}

static void buildRamp() {
  const int32_t a = sv < 0 ? -sv : sv;
  const int32_t* K = sv < 0 ? KC : KS;
  int32_t kr[33];
  for (int32_t j = 0; j < 33; j++) kr[j] = KN[j] + (((K[j] - KN[j]) * a) >> 8);
  for (int32_t j = 0; j < 33; j += 3) {
    const int32_t l = (kr[j] * 77 + kr[j + 1] * 150 + kr[j + 2] * 29) >> 8;
    kr[j] += ((l - kr[j]) * DSAT) >> 8;
    kr[j + 1] += ((l - kr[j + 1]) * DSAT) >> 8;
    kr[j + 2] += ((l - kr[j + 2]) * DSAT) >> 8;
  }
  for (int32_t j = 0; j < 10; j++) {
    const int32_t p0 = KP[j], p1 = KP[j + 1];
    for (int32_t p = p0; p <= p1; p++) {
      const int32_t f = ((p - p0) << 8) / (p1 - p0);
      RR[p] = kr[j * 3] + (((kr[j * 3 + 3] - kr[j * 3]) * f) >> 8);
      RG[p] = kr[j * 3 + 1] + (((kr[j * 3 + 4] - kr[j * 3 + 1]) * f) >> 8);
      RB[p] = kr[j * 3 + 2] + (((kr[j * 3 + 5] - kr[j * 3 + 2]) * f) >> 8);
      RP[p] = (RR[p] << 16) | (RG[p] << 8) | RB[p];
    }
  }
  rsv = sv;
}

static void stainColour() {
  const int32_t q = pc < 205 ? pc : 205;
  STR = RR[q];
  STG = RG[q];
  STB = RB[q];
}

// a sheet's bulge, -128..127, by its kind and where on the sheet
static inline int32_t lobe(int32_t t, int32_t a, int32_t b) {
  if (t == 0) return (a * 3) >> 2;
  if (t == 1) return (b * 3) >> 2;
  if (t == 2) return 80 - (((a * a + b * b) * 160) >> 15);
  return (((a * b) >> 7) * 3) >> 2;
}

// lays the roof out in courses, carrying each new sheet's age over from the old sheet under its middle
static void layout(int32_t nIdx, bool carry) {
  const int32_t n = NCO[nIdx], w = SWD[nIdx], gsh = w / 3;
  if (carry) {
    for (int32_t r = 0; r < 16; r++) {
      int32_t yc = (2 * r + 1) * 64 / n;
      if (yc > H - 1) yc = H - 1;
      const int32_t sh = gsh + ((r & 1) ? w >> 1 : 0);
      for (int32_t c = 0; c < NCOL; c++) {
        int32_t xc = c * w + (w >> 1) - sh;
        xc = xc < 0 ? 0 : xc > W - 1 ? W - 1 : xc;
        const int32_t o = ID[yc * W + xc], k = r * NCOL + c;
        TB[k] = SS[o] != S_ON ? T : BI[o];
        TR[k] = SR[o];
      }
    }
    for (int32_t k = 0; k < MAXSH; k++) {
      BI[k] = TB[k];
      SR[k] = TR[k];
      SS[k] = S_ON;
      LIM[k] = 256;
      GAP[k] = 0;
      FLP[k] = 0;
    }
    ph = P_CALM;
    waitT = 60;
    cn = 0;
  }
  nco = n;
  sw = w;
  const uint32_t sd = seed;
  for (int32_t y = 0; y < H; y++) {
    const int32_t r = (y * n) >> 7;
    const int32_t v = ((y * n) & 127) << 1;
    const bool top = y == 0 || ((y - 1) * n) >> 7 != r;
    const bool bot = y == H - 1 || ((y + 1) * n) >> 7 != r;
    const bool top2 = !top && (y < 2 || ((y - 2) * n) >> 7 != r);
    const int32_t sh = gsh + ((r & 1) ? w >> 1 : 0);
    for (int32_t x = 0; x < W; x++) {
      const int32_t xx = x + sh, c = xx / w, uu = xx - c * w, u = (uu << 8) / w;
      const int32_t i = y * W + x, k = r * NCOL + c;
      ID[i] = (uint8_t)k;
      VV[i] = (uint8_t)v;
      const int32_t e0 = (vn(sd, x, y, 2, 3) * 4 + vn(sd ^ 0x9e3779b9u, x, y, 4, 4) * 3 + vn(sd + 5u, x, y, 0, 4)) >> 3;
      int32_t e = 20 + ((e0 * e0) >> 8);
      if (bot) e += 80;
      else if (v >= 200) e += 40;
      if (top) e += 50;
      if (uu == 0 || uu == w - 1) e += 60;
      else if (uu == 1 || uu == w - 2) e += 25;
      ER[i] = (uint8_t)(e > 255 ? 255 : e);
      const uint32_t hk = hash32((uint32_t)k * 0x9e3779b1u + sd);
      const int32_t spk = (((int32_t)(hash32((uint32_t)i + sd * 31u) & 255u) * 3) + vn(sd + 191u, x, y, 2, 2) * 5) >> 3;
      int32_t d = 128 + (int32_t)(hk & 15u) - 8 + ((spk - 128) >> 3);
      if (bot) d += 30;
      if (top) d -= 52;
      else if (top2) d -= 24;
      if (uu == 0) d -= 40;
      else if (uu == 1) d += 16;
      const int32_t t1 = (int32_t)((hk >> 4) & 3u), t2 = (t1 + 1 + (int32_t)((hk >> 6) % 3u)) & 3, am = 64 + (int32_t)((hk >> 8) & 63u);
      const int32_t a = u - 128, b = v - 128;
      int32_t la = (lobe(t1, a, b) * am) >> 7, lb = (lobe(t2, a, b) * am) >> 7;
      la = la < -127 ? -127 : la > 127 ? 127 : la;
      lb = lb < -127 ? -127 : lb > 127 ? 127 : lb;
      LA[i] = (int8_t)la;
      LB[i] = (int8_t)lb;
      d += ((la + lb) * 3) >> 5;
      SH[i] = (uint8_t)(d < 0 ? 0 : d > 255 ? 255 : d);
      const int32_t f = vn(sd + 77u, x, y, 0, 6);
      const int32_t fl = (f - 100) * 2;
      FL[i] = (uint8_t)(fl < 0 ? 0 : fl > 255 ? 255 : fl);
      SP[i] = (uint8_t)((vn(sd + 191u, x, y, 2, 2) * 3 + vn(sd + 303u, x, y, 1, 1)) >> 2);
    }
  }
}

// how far along its patina an LED of sheet k is, 0..255
static inline int32_t pat(int32_t i, int32_t k) {
  int32_t age = T - BI[k];
  age = age < 0 ? 0 : age > AMAX ? AMAX : age;
  const int32_t p = (((age * SC[k]) >> 8) * (112 + ER[i])) >> 12, c = pc - (((255 - ER[i]) * 5) >> 4);
  return p > c ? c : p;
}

// the rain running down one column of LEDs, carrying the green of the sheets it leaves onto the ones it reaches
static void stainCol(int32_t x, int32_t g, bool first) {
  int32_t acc = 0;
  for (int32_t y = 0; y < H; y++) {
    const int32_t i = y * W + x, k = ID[i];
    if (SS[k] != S_ON) {
      acc = 0;
      continue;
    }
    const int32_t p = pat(i, k);
    const int32_t gr = p > 176 ? (p - 176) * 3 : 0;
    acc += ((gr - acc) * 24) >> 8;
    if (p < 176 && acc > 0) {
      int32_t add = (((acc * FL[i]) >> 8) * g) >> 12;
      if (first) {
        int32_t age = T - BI[k];
        age = age < 0 ? 0 : age > 4096 ? 4096 : age;
        add = (add * age) >> 8;
      }
      const int32_t t = ST[i] + add;
      ST[i] = (uint8_t)(t > 255 ? 255 : t);
    }
  }
}

// ---- the storm and the repair ----

static void addSheet(int32_t k) {
  for (int32_t j = 0; j < cn; j++)
    if (CK[j] == k) return;
  if (cn < MAXK) CK[cn++] = k;
}

static void storm() {
  const int32_t hh = tab(RHT, mends), ww = tab(RWT, mends);
  const int32_t h2 = (hh >> 1) + rndi(hh), w2 = (ww >> 1) + rndi(ww);
  int32_t x0 = rndi(W) - (w2 >> 1), y0 = rndi(H) - (h2 >> 1);
  if (aim) {
    x0 = (W >> 2) + (x0 >> 1);
    y0 = (H >> 2) + (y0 >> 1);
    aim = 0;
  }
  cn = 0;
  for (int32_t r = 0; r < nco; r++) {
    const int32_t yc = (2 * r + 1) * 64 / nco;
    if (yc < y0 || yc >= y0 + h2) continue;
    for (int32_t xx = x0; xx < x0 + w2; xx += 2) {
      const int32_t xc = xx < 0 ? 0 : xx > W - 1 ? W - 1 : xx;
      addSheet(ID[yc * W + xc]);
    }
  }
  if (cn == 0) {
    int32_t xc = x0 + (w2 >> 1), yc = y0 + (h2 >> 1);
    xc = xc < 0 ? 0 : xc > W - 1 ? W - 1 : xc;
    yc = yc < 0 ? 0 : yc > H - 1 ? H - 1 : yc;
    addSheet(ID[yc * W + xc]);
  }
  int32_t m = 1;
  for (int32_t j = 1; j < cn; j++)
    if (rndi(100) >= 18) CK[m++] = CK[j];
  cn = m;
  for (int32_t j = 0; j < cn; j++) SS[CK[j]] = S_LIFT;
  ph = P_LIFT;
  pt = 0;
}

static inline int32_t layKey(int32_t k) { return (15 - (k >> 3)) * 8 + (k & 7); }

static void repair() {
  if (ph == P_CALM) {
    if (--waitT <= 0) storm();
    return;
  }
  pt++;
  if (ph == P_LIFT) {
    const int32_t env = pt >= 48 ? 256 : (pt << 8) / 48;
    for (int32_t j = 0; j < cn; j++) {
      const int32_t k = CK[j];
      const int32_t w = sinF((int32_t)((uint32_t)T * 2400u + (uint32_t)k * 11000u));
      GAP[k] = (env * (48 + (w >> 9))) >> 8;
      FLP[k] = (env * (w >> 8)) >> 8;
      LIM[k] = pt > LT - PEEL ? 256 - (pt - (LT - PEEL)) * 16 : 256;
    }
    if (pt >= LT) {
      for (int32_t j = 0; j < cn; j++) {
        const int32_t k = CK[j];
        SS[k] = S_GONE;
        LIM[k] = 0;
        GAP[k] = 0;
        FLP[k] = 0;
      }
      ph = P_GONE;
      pt = 0;
    }
    return;
  }
  if (ph == P_GONE) {
    if (pt >= GT) {
      for (int32_t j = 1; j < cn; j++) {
        const int32_t k = CK[j], key = layKey(k);
        int32_t q = j - 1;
        while (q >= 0 && layKey(CK[q]) > key) {
          CK[q + 1] = CK[q];
          q--;
        }
        CK[q + 1] = k;
      }
      ph = P_LAY;
      pt = 0;
      li = 0;
    }
    return;
  }
  const int32_t k = CK[li];
  if (pt <= LAYT) {
    if (pt == 1) {
      SS[k] = S_LAY;
      BI[k] = T;
      SR[k] = 200 + rndi(112);
      SC[k] = (SR[k] * cr) >> 8;
      for (int32_t i = 0; i < N; i++)
        if (ID[i] == k) ST[i] = 0;
    }
    LIM[k] = (pt << 8) / LAYT;
    if (pt == LAYT) {
      SS[k] = S_ON;
      LIM[k] = 256;
    }
  } else if (pt >= LAYT + LAYP) {
    li++;
    pt = 0;
    if (li >= cn) {
      ph = P_CALM;
      const int32_t mw = tab(MW, mends);
      waitT = (mw >> 1) + rndi(mw);
      cn = 0;
    }
  }
}

// ---- the weather ----

static void weather() {
  if (rainT > 0) {
    rainT--;
    const int32_t up = (rainLen - rainT) * 8, down = rainT * 8;
    int32_t I = up < down ? up : down;
    if (I > 256) I = 256;
    if (WT < I) WT = WT + 6 > I ? I : WT + 6;
    const int32_t dk = (I * tab(DRK, rv)) >> 8;
    for (int32_t a = 0; a < 2; a++) {
      if (rndi(256) < dk) {
        for (int32_t d = 0; d < NDR; d++) {
          if (DL[d] > 0) continue;
          const int32_t r = rndi(nco);
          DX[d] = rndi(W);
          DY[d] = ((r * H + nco - 1) / nco) << 8;
          DV[d] = 40 + rndi(70);
          DL[d] = 1;
          DR[d] = r;
          break;
        }
      }
    }
  } else {
    if (WT > 0) WT--;
    if (--nextRain <= 0) {
      const int32_t sl = tab(SLN, rv), swt = tab(SWT, rv);
      rainLen = (sl >> 1) + rndi(sl);
      rainT = rainLen;
      nextRain = (swt >> 1) + rndi(swt);
    }
  }
  if (--nextCloud <= 0) {
    const int32_t cw = tab(CLW, rv);
    nextCloud = (cw >> 1) + rndi(cw);
    for (int32_t c = 0; c < NCL; c++) {
      if (CT[c] > 0) continue;
      const int32_t a = wind + rndi(12000) - 6000;
      const int32_t r = 28 + rndi(48), sp = 70 + rndi(90);
      const int32_t ca = cosF(a), sa2 = sinF(a);
      const int32_t dist = r + 72, lat = rndi(96) - 48;
      CX[c] = (32 << 8) - ((ca * dist) >> 6) - ((sa2 * lat) >> 6);
      CY[c] = (64 << 8) - ((sa2 * dist) >> 6) + ((ca * lat) >> 6);
      CVX[c] = (ca * sp) >> 14;
      CVY[c] = (sa2 * sp) >> 14;
      CR[c] = r;
      CT[c] = ((2 * dist) << 8) / sp;
      break;
    }
  }
  for (int32_t c = 0; c < NCL; c++) {
    if (CT[c] <= 0) continue;
    CX[c] += CVX[c];
    CY[c] += CVY[c];
    CT[c]--;
  }
  for (int32_t d = 0; d < NDR; d++) {
    if (DL[d] <= 0) continue;
    DY[d] += DV[d];
    const int32_t y = DY[d] >> 8;
    if (y >= H || ((y * nco) >> 7) != DR[d]) DL[d] = 0;
  }
  if (WT > 160 && sg > 0) {
    stainCol(scol, sg, false);
    scol = (scol + 1) & 63;
    stainCol(scol, sg, false);
    scol = (scol + 1) & 63;
  }
}

static int32_t countState(uint8_t st) {
  int32_t c = 0;
  for (int32_t i = 0; i < N; i++)
    if (SS[ID[i]] == st) c++;
  return c;
}

static void tick() {
  T++;
  sa = (sa + 18) & 65535;
  weather();
  repair();
}

void setup() {
  consts();
  if (!ID) ID = (uint8_t*)PFMem::alloc((size_t)N);
  if (!VV) VV = (uint8_t*)PFMem::alloc((size_t)N);
  if (!ER) ER = (uint8_t*)PFMem::alloc((size_t)N);
  if (!SH) SH = (uint8_t*)PFMem::alloc((size_t)N);
  if (!LA) LA = (int8_t*)PFMem::alloc((size_t)N);
  if (!LB) LB = (int8_t*)PFMem::alloc((size_t)N);
  if (!FL) FL = (uint8_t*)PFMem::alloc((size_t)N);
  if (!SP) SP = (uint8_t*)PFMem::alloc((size_t)N);
  if (!ST) ST = (uint8_t*)PFMem::alloc((size_t)N);
  init = 0;
  accu = 0;
  T = 0;
  sa = 0;
  rs = 1;
  seed = 0;
  mends = 0;
  ni = 2;
  rv = 0;
  sv = 0;
  rsv = 9999;
  cr = 256;
  pc = 255;
  sg = 140;
  nco = 9;
  sw = 24;
  ph = P_CALM;
  waitT = pt = cn = li = aim = 0;
  rainT = rainLen = nextRain = WT = scol = 0;
  wind = nextCloud = 0;
  for (int32_t c = 0; c < NCL; c++) CX[c] = CY[c] = CVX[c] = CVY[c] = CR[c] = CT[c] = FCX[c] = FCY[c] = FR2[c] = FK[c] = 0;
  for (int32_t k = 0; k < MAXSH; k++) {
    BI[k] = SR[k] = SC[k] = GAP[k] = FLP[k] = TB[k] = TR[k] = 0;
    LIM[k] = 0;
    SS[k] = 0;
  }
  for (int32_t d = 0; d < NDR; d++) DX[d] = DY[d] = DV[d] = DL[d] = DR[d] = 0;
  for (int32_t x = 0; x < W; x++) CDR[x] = 0;
  for (int32_t j = 0; j < MAXK; j++) CK[j] = 0;
  if (ST)
    for (int32_t i = 0; i < N; i++) ST[i] = 0;
}

static bool ready() { return ID && VV && ER && SH && LA && LB && FL && SP && ST; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mendsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &coursesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rainK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &saltK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  mends = knob256(mendsK, -256, 256);
  int32_t n = (knob256(coursesK, 0, 1024) + 128) >> 8;
  if (n > 4) n = 4;
  rv = knob256(rainK, -256, 256);
  sv = knob256(saltK, -256, 256);
  pc = tab(PCR, rv);
  sg = tab(SGN, rv);
  cr = (tab(CRR, rv) * tab(SFR, sv)) >> 8;
  if (sv != rsv) buildRamp();
  stainColour();
  if (init && n != ni) {
    ni = n;
    layout(n, true);
  }
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    seed = rnd();
    ni = n;
    layout(n, false);
    const int32_t step = tab(TAU, mends) >> 6;
    for (int32_t k = 0; k < MAXSH; k++) {
      int32_t a = rndi(step + 1);
      while (rndi(64) != 0 && a < AMAX) a += step;
      BI[k] = -a;
      SR[k] = 200 + rndi(112);
      SS[k] = S_ON;
      LIM[k] = 256;
    }
    for (int32_t k = 0; k < MAXSH; k++) SC[k] = (SR[k] * cr) >> 8;
    for (int32_t x = 0; x < W; x++) stainCol(x, sg, true);
    nextRain = rndi(tab(SWT, rv));
    wind = rndi(65536);
    nextCloud = rndi(tab(CLW, rv));
    ph = P_CALM;
    waitT = 20 + rndi(40);
    aim = 1;
    for (int32_t t = 0; t < WARM; t++) {
      tick();
      if (ph == P_LIFT && pt == 60 && countState(S_LIFT) >= 600) break;
    }
  }
  for (int32_t k = 0; k < MAXSH; k++) SC[k] = (SR[k] * cr) >> 8;
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

static int32_t AG[MAXSH], PA[MAXSH], SHN[MAXSH], DLK[MAXSH], PK[MAXSH];
static int32_t fcs = 0, fsn = 0, dryk = 256, wt2 = -256;

static void frameConsts() {
  for (int32_t e = 0; e < 256; e++) PCT[e] = pc - (((255 - e) * 5) >> 4);
  fcs = cosF(sa);
  fsn = sinF(sa);
  dryk = 256 - WT;
  wt2 = WT * 2 - 256;
  for (int32_t k = 0; k < MAXSH; k++) {
    int32_t age = T - BI[k];
    age = age < 0 ? 0 : age > AMAX ? AMAX : age;
    AG[k] = age;
    PA[k] = (age * SC[k]) >> 8;
    SHN[k] = age < SHINE ? 256 - ((age << 8) / SHINE) : 0;
    DLK[k] = (SHN[k] * 176) >> 8;
    PK[k] = (SR[k] * 13) & 31;
  }
  for (int32_t c = 0; c < NCL; c++) {
    if (CT[c] <= 0) {
      FR2[c] = 0;
      continue;
    }
    const int32_t r = CR[c], e = r / 3 + 4;
    FCX[c] = CX[c] >> 8;
    FCY[c] = CY[c] >> 8;
    FR2[c] = r * r;
    FK[c] = (256 << 16) / (2 * r * e);
  }
}

static int32_t isqrt(int32_t n) {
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

// how deep in cloud shadow an LED is, 0..256
static inline int32_t cloud(int32_t x, int32_t y) {
  int32_t sh = 0;
  for (int32_t c = 0; c < NCL; c++) {
    const int32_t r2 = FR2[c];
    if (!r2) continue;
    const int32_t dx = x - FCX[c], dy = y - FCY[c], d2 = dx * dx + dy * dy;
    if (d2 < r2) {
      const int32_t f = ((r2 - d2) * FK[c]) >> 16;
      sh += f > 256 ? 256 : f;
    }
  }
  return sh > 256 ? 256 : sh;
}

// the colour of one LED, r << 16 | g << 8 | b
static inline uint32_t shade(int32_t i, int32_t x, int32_t y, int32_t cd) {
  const int32_t k = ID[i];
  const bool moving = SS[k] != S_ON;
  int32_t r, g, b, v = 0, lim = 256;
  if (moving) {
    v = VV[i];
    lim = LIM[k];
  }
  if (v >= lim) {
    const uint32_t ph2 = hash32((uint32_t)(y >> 2) * 0x51ed27u + seed);
    int32_t tone = 150 + (int32_t)(ph2 & 63u) + (int32_t)(hash32((uint32_t)i ^ seed) & 31u);
    if ((y & 3) == 3) tone = (tone * 110) >> 8;
    tone = (tone * cd) >> 8;
    r = (DKR * tone) >> 8;
    g = (DKG * tone) >> 8;
    b = (DKB * tone) >> 8;
    if (SS[k] == S_GONE) {
      int rim = 0;
      if (x > 0 && SS[ID[i - 1]] <= S_LIFT) rim = 1;
      else if (x < W - 1 && SS[ID[i + 1]] <= S_LIFT) rim = 1;
      else if (y > 0 && SS[ID[i - W]] <= S_LIFT) rim = 1;
      else if (y < H - 1 && SS[ID[i + W]] <= S_LIFT) rim = 1;
      if (rim) {
        r += ((RIMR - r) * 180) >> 8;
        g += ((RIMG - g) * 180) >> 8;
        b += ((RIMB - b) * 180) >> 8;
      }
    }
    return ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
  }
  if (moving && GAP[k] > 0 && v + GAP[k] >= lim) return (22u << 16) | (17u << 8) | 14u;
  const int32_t er = ER[i];
  int32_t p = (PA[k] * (112 + er)) >> 12;
  const int32_t c = PCT[er] - PK[k];
  if (p > c) p = c;
  const int32_t rp = RP[p];
  r = rp >> 16;
  g = (rp >> 8) & 255;
  b = rp & 255;
  const int32_t st = ST[i];
  if (st && p < 200) {
    const int32_t a = (st * 150) >> 8;
    r += ((STR - r) * a) >> 8;
    g += ((STG - g) * a) >> 8;
    b += ((STB - b) * a) >> 8;
  }
  if (sv > 24 && p > 190) {
    const int32_t cc = SP[i] + (p - 190) * 2 - 215;
    if (cc > 0) {
      int32_t a = (cc * 6 * sv) >> 8;
      if (a > 200) a = 200;
      r += ((CRR2 - r) * a) >> 8;
      g += ((CRG2 - g) * a) >> 8;
      b += ((CRB2 - b) * a) >> 8;
    }
  }
  const int32_t age = sv < -24 ? AG[k] : 0;
  if (age > 200) {
    int32_t a = (((FL[i] * (256 - VV[i])) >> 8) * -sv) >> 8;
    const int32_t ag = age > 1736 ? 2048 : (age - 200) * 4 / 3;
    a = (a * ag) >> 11;
    r -= (r * a * 3) >> 10;
    g -= (g * a * 3) >> 10;
    b -= (b * a * 3) >> 10;
  }
  const int32_t shine = SHN[k];
  int32_t m = SH[i] + 128, lob = 0;
  if (cd != 256) m = (m * cd) >> 8;
  if (shine > 0) {
    lob = (LA[i] * fcs + LB[i] * fsn) >> 14;
    m = (m * (256 + ((lob * DLK[k]) >> 8))) >> 8;
  }
  if (moving) {
    m = (m * (256 + FLP[k])) >> 8;
    if (lim < 256 && v + 24 >= lim) m += 60;
  }
  if (WT > 0) {
    int32_t wl = wt2 + er;
    wl = wl < 0 ? 0 : wl > 256 ? 256 : wl;
    m = (m * (256 - ((wl * 60) >> 8))) >> 8;
  }
  r = (r * m) >> 8;
  g = (g * m) >> 8;
  b = (b * m) >> 8;
  if (shine > 0 && lob > 8 && cd > 170) {
    const int32_t spk = (((((shine * (lob - 8)) >> 7) * dryk) >> 8) * (cd - (256 - cd) * 2)) >> 8;
    r += ((HIR - r) * spk) >> 9;
    g += ((HIG - g) * spk) >> 9;
    b += ((HIB - b) * spk) >> 9;
  }
  if (r > 255) r = 255;
  if (g > 255) g = 255;
  if (b > 255) b = 255;
  return ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !ready()) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  frameConsts();
  for (int32_t y = 0; y < H; y++) {
    int32_t x0 = W, x1 = -1;
    for (int32_t c = 0; c < NCL; c++) {
      const int32_t r2 = FR2[c];
      if (!r2) continue;
      const int32_t dy = y - FCY[c], q0 = r2 - dy * dy;
      if (q0 <= 0) continue;
      const int32_t hw = isqrt(q0 - 1), cx = FCX[c], fk = FK[c];
      int32_t a = cx - hw, b = cx + hw;
      if (a < 0) a = 0;
      if (b > W - 1) b = W - 1;
      if (a > b) continue;
      if (a < x0) x0 = a;
      if (b > x1) x1 = b;
      int32_t dx = a - cx, q = q0 - dx * dx;
      for (int32_t x = a; x <= b; x++) {
        const int32_t f = (q * fk) >> 16;
        CDR[x] += f > 256 ? 256 : f;
        q -= 2 * dx + 1;
        dx++;
      }
    }
    for (int32_t x = 0; x < W; x++) {
      int32_t cd = 256;
      if (x >= x0 && x <= x1) {
        const int32_t sh = CDR[x] > 256 ? 256 : CDR[x];
        cd = 256 - ((sh * CLD) >> 8);
      }
      const uint32_t c = shade(y * W + x, x, y, cd);
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)((c >> 8) & 255u), (uint8_t)(c & 255u));
    }
    for (int32_t x = x0; x <= x1; x++) CDR[x] = 0;
  }
  for (int32_t d = 0; d < NDR; d++) {
    if (DL[d] <= 0) continue;
    const int32_t x = DX[d], y0 = DY[d] >> 8;
    for (int32_t j = 0; j < 6; j++) {
      const int32_t y = y0 - j;
      if (y < 0 || y >= H || ((y * nco) >> 7) != DR[d]) continue;
      const uint32_t c = shade(y * W + x, x, y, 256 - ((cloud(x, y) * CLD) >> 8));
      const int32_t o3 = OVT[j] * 3;
      int32_t r = (int32_t)(c >> 16), g = (int32_t)((c >> 8) & 255u), b = (int32_t)(c & 255u);
      r += ((SKR - r) * o3) >> 10;
      g += ((SKG - g) * o3) >> 10;
      b += ((SKB - b) * o3) >> 10;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace Verdigris
