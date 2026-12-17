// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Snapweed
// Author:  patternflow-lab
// Lineage: original, pattern round 583; after Himalayan balsam (Impatiens glandulifera), whose
//          ripe capsules split at a touch, and the bumblebees that work its flowers
// Twin:    incoming/pattern-study/patterns/snapweed.js (the JavaScript is the source of truth)
//
// The device's copy of Snapweed, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps and the
// sun's glow by squared distance from integers, so the JavaScript builds the
// same ones. A tick springs at most 7 stalks, steps 70 nodes through their
// lives, flies 3 bees, the nearest open flower found by one pass over the nodes,
// and moves at most 192 seeds, each tested against the stalks of its own row. A frame paints the sky a row at a time with one table
// read for the glow, then the stalks a row of LEDs at a time, and every leaf,
// pedicel, flower, pod, valve and bee as a tapered capsule: inside its box each LED
// costs two multiplies for its place along and across, and a few for the
// shading. The frame and the sky's lightness are 32 KB from PFMem in setup().
// No libm call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Snapweed {
const char* NAME = "Snapweed";
const char* const KNOB_LABELS[4] = {"Season", "Stalks", "Fling", "Touch"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int WARM = 3600;
constexpr int NS = 7;
constexpr int NN = 10;
constexpr int NP = NS * NN;
constexpr int NL = 6;
constexpr int MS = 192;
constexpr int NC = 5;
constexpr int NB = 3;
constexpr int32_t BVM = 100;
constexpr int32_t COUNTS[5] = {1, 2, 3, 5, 7};
constexpr int32_t SLOT[7] = {2, 1, 0, 1, 0, 2, 0};
constexpr int32_t LS[3] = {176, 256, 352};
constexpr int32_t VS[5] = {256, 256, 256, 216, 172};
constexpr int32_t GY[3] = {110, 119, 131};
constexpr int32_t HZ[3] = {150, 70, 0};
constexpr int32_t G = 9;
constexpr int32_t RP = 1 << 20;
constexpr int32_t THR[5] = {RP * 4, (RP * 15) >> 4, (RP * 12) >> 4, (RP * 10) >> 4, (RP * 8) >> 4};
constexpr int32_t VMIN[3] = {26, 46, 80};
constexpr int32_t VSPAN[3] = {22, 44, 60};

// knobs, opening where the Lab opens them
float seasonK = 0.0f;
float stalksK = 2.0f;
float flingK = 0.0f;
float touchK = 0.06f;

static int16_t SN[4096];
static int32_t GL[1024];

static uint8_t* FB = nullptr;  // the frame, from PFMem
static uint8_t* BL = nullptr;  // the sky's lightness behind each LED
static uint8_t* SKY = nullptr;  // the sky as last painted, and its lightness
static uint8_t* SBL = nullptr;
static int32_t KK[4 + NC * 2];

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t n = 3;
static int32_t thr = THR[2], s4 = 256, vmin = 0, vspan = 0, rate = 1, plen = 256, pw = 300, lwd = 640, wa = 256, hs = 256;
// stalks
static int32_t LV[3] = {176, 256, 352};
static int32_t SX[NS], SB[NS], SHt[NS], SH0[NS], SL[NS], SF[NS], SW[NS], SV[NS], SK[NS], SR[NS], ORD[NS];
static int32_t LF[NS * NL], LA[NS * NL], LL[NS * NL];
// nodes
static int32_t NF[NP], ND[NP], NA[NP], ST[NP], AG[NP], DU[NP], RI[NP], NR[NP];
static int32_t AX[NP], AY[NP], DX[NP], DY[NP], PX[NP], PY[NP], PL[NP], EX[NP], EY[NP];
// seeds
static int32_t QX[MS], QY[MS], QU[MS], QV[MS], QA[MS], QR[MS], QL[MS], QOX[MS], QOY[MS];
static int32_t nq = 0;
// bees, and when each flower was last worked
static int32_t BX[NB], BY[NB], BU[NB], BV[NB], BM[NB], BT[NB], BH[NB], BR[NB], BTX[NB], BTY[NB];
static int32_t NV[NP];
static int32_t nb = 2;
// weather
static uint32_t w1 = 0, w2 = 0, w3 = 0, w4 = 0;
static int32_t gt = 0, gnext = 0, gamp = 0, gx = 0, gd = 0, gs = 0, wd = 1;
// clouds
static int32_t CX[NC], CY[NC], CL[NC], CT[NC], CV[NC];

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

static void consts() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t d2 = i * 4;
    GL[i] = (150 * 40) / (40 + d2) + (110 * 700) / (700 + d2);
  }
}

// a cloud: a long thin streak at some height, drifting with the high wind
static void cloud(int32_t c, int32_t anywhere) {
  CL[c] = 14 + rndi(25);
  CT[c] = 2 + rndi(3);
  CY[c] = 6 + rndi(64);
  CV[c] = wd * (3 + rndi(6));
  const int32_t off = (CL[c] + 2) << 8;
  CX[c] = anywhere ? rndi(W) << 8 : wd > 0 ? -off : (W << 8) + off;
}

// set the stalks down: spread across the bed, each on its row
static void lay() {
  for (int32_t i = 0; i < n; i++) SR[i] = SLOT[i];
  for (int32_t i = n - 1; i > 0; i--) {
    const int32_t u = rndi(i + 1);
    const int32_t r = SR[i];
    SR[i] = SR[u];
    SR[u] = r;
  }
  for (int32_t t = 0; t < n; t++) {
    const int32_t row = SR[t];
    const int32_t sc = LV[row];
    const int32_t span = (W << 8) / n;
    SX[t] = ((span * (2 * t + 1)) >> 1) + rndi((span >> 1) + 1) - (span >> 2);
    SB[t] = GY[row] << 8;
    SH0[t] = (84 + rndi(25)) * sc;
    SHt[t] = (SH0[t] * hs) >> 8;
    SL[t] = (rndi(13) - 6) * sc;
    if (SX[t] < 16 << 8) SL[t] = rndi(7) * sc;
    if (SX[t] > 48 << 8) SL[t] = -rndi(7) * sc;
    SF[t] = 200 + rndi(113);
    SW[t] = 0;
    SV[t] = 0;
    SK[t] = 0;
    for (int32_t k = 0; k < NL; k++) {
      const int32_t j = t * NL + k;
      LF[j] = 24 + k * 18 + rndi(11);
      LA[j] = ((k + t) & 1 ? 1 : -1) * (9000 + rndi(4500));
      LL[j] = (10 + rndi(6)) * sc;
    }
    for (int32_t k = 0; k < NN; k++) {
      const int32_t j = t * NN + k;
      NF[j] = 92 + k * 17 + rndi(7) - 3;
      ND[j] = (k + t) & 1 ? 1 : -1;
      NA[j] = 5500 + rndi(4500);
      const int32_t u = rndi(8);
      ST[j] = u < 2 ? 0 : u < 3 ? 1 : 2;
      AG[j] = 0;
      DU[j] = u < 2 ? rndi(900) : 300 + rndi(301);
      RI[j] = u < 3 ? 0 : rndi(1 << 16) * 13;
      NR[j] = 150 + rndi(221);
      PL[j] = 0;
    }
  }
  for (int32_t j = 0; j < NP; j++) NV[j] = -100000;
  for (int32_t b = 0; b < NB; b++) {
    BT[b] = -1;
    if (BM[b] < 2) {
      BM[b] = 2;
      BTX[b] = BX[b];
      BTY[b] = BY[b];
    }
  }
  int32_t m = 0;
  for (int32_t row = 0; row < 3; row++)
    for (int32_t t = 0; t < n; t++)
      if (SR[t] == row) ORD[m++] = t;
  nq = 0;
}

static void burst(int32_t t, int32_t k) {
  const int32_t j = t * NN + k;
  ST[j] = 3;
  AG[j] = 0;
  const int32_t row = SR[t], sc = LV[row];
  const int32_t cx = PX[j] + ((EX[j] * PL[j]) >> 15), cy = PY[j] + ((EY[j] * PL[j]) >> 15);
  const int32_t k2 = 5 + rndi(6);
  for (int32_t i = 0; i < k2 && nq < MS; i++) {
    const int32_t q = nq++;
    const int32_t a = rndi(65536);
    const int32_t v = ((((vmin + rndi(vspan + 1)) * sc) >> 8) * 1092) >> 8;
    QX[q] = cx;
    QY[q] = cy;
    QOX[q] = cx;
    QOY[q] = cy;
    QU[q] = (sinF(a) * v) >> 14;
    QV[q] = ((-cosF(a) * v) >> 14) - 40;
    QA[q] = 0;
    QR[q] = row;
    QL[q] = -1;
  }
  SV[t] += (ND[j] * -180 * sc) >> 8;
}

static inline int32_t lipX(int32_t j) {
  const int32_t sc = LV[SR[j / NN]];
  return PX[j] + ((sinF(32768 - ND[j] * 6000) * ((520 * sc) >> 8)) >> 14);
}
static inline int32_t lipY(int32_t j) {
  const int32_t sc = LV[SR[j / NN]];
  return PY[j] + ((-cosF(32768 - ND[j] * 6000) * ((520 * sc) >> 8)) >> 14);
}

static int32_t pick(int32_t b) {
  const int32_t x = BX[b] >> 8, y = BY[b] >> 8;
  int32_t best = -1, bs = 1 << 30;
  for (int32_t t = 0; t < n; t++) {
    const int32_t near = SR[t] == BR[b] ? 0 : 10;
    for (int32_t k = 0; k < NN; k++) {
      const int32_t j = t * NN + k;
      if (ST[j] != 1 || AG[j] > DU[j] - 90 || T - NV[j] < 1800) continue;
      bool taken = false;
      for (int32_t c = 0; c < NB; c++)
        if (c != b && BT[c] == j) taken = true;
      if (taken) continue;
      int32_t dx = (PX[j] >> 8) - x, dy = (PY[j] >> 8) - y;
      if (dx < 0) dx = -dx;
      if (dy < 0) dy = -dy;
      const int32_t sc = dx + dy + near + rndi(24);
      if (sc < bs) {
        bs = sc;
        best = j;
      }
    }
  }
  return best;
}

static void bee(int32_t b) {
  int32_t m = BM[b];
  if (m == 3) {
    if (b < nb && rndi(256) < 2) {
      BX[b] = rndi(2) ? (W + 6) << 8 : -(6 << 8);
      BY[b] = (24 + rndi(60)) << 8;
      BU[b] = 0;
      BV[b] = 0;
      BM[b] = 2;
      BT[b] = -1;
      BTX[b] = BX[b];
      BTY[b] = BY[b];
    }
    return;
  }
  if (b >= nb && m != 4) {
    BM[b] = m = 4;
    BT[b] = -1;
    BTX[b] = BX[b] < W << 7 ? -(10 << 8) : (W + 10) << 8;
    BTY[b] = BY[b] - (20 << 8);
  }
  if (m == 1) {
    const int32_t j = BT[b], t = j / NN;
    if (ST[j] == 1 && --BH[b] > 0) {
      BX[b] = lipX(j);
      BY[b] = lipY(j);
      if ((BH[b] & 15) == 0) SK[t] += 14;
      return;
    }
    SK[t] += 30;
    BV[b] = -60;
    BM[b] = m = 2;
    BT[b] = -1;
    BTX[b] = BX[b];
    BTY[b] = BY[b];
  }
  if (m == 0 && ST[BT[b]] != 1) {
    BM[b] = m = 2;
    BT[b] = -1;
    BTX[b] = BX[b];
    BTY[b] = BY[b];
  }
  if (m == 2) {
    const int32_t ex = BTX[b] - BX[b], ey = BTY[b] - BY[b];
    const bool there = ex < 512 && ex > -512 && ey < 512 && ey > -512;
    if (there || (T & 31) == b * 8) {
      const int32_t j = pick(b);
      if (j >= 0) {
        BM[b] = m = 0;
        BT[b] = j;
        BR[b] = SR[j / NN];
      } else if (there) {
        BTX[b] = (6 + rndi(52)) << 8;
        BTY[b] = (16 + rndi(70)) << 8;
      }
    }
  }
  int32_t tx = BTX[b], ty = BTY[b];
  if (m == 0) {
    tx = lipX(BT[b]);
    ty = lipY(BT[b]);
  }
  const int32_t dx = tx - BX[b], dy = ty - BY[b];
  int32_t u = BU[b] + (dx >> 6) - (BU[b] >> 3), v = BV[b] + (dy >> 6) - (BV[b] >> 3);
  u = u > BVM ? BVM : u < -BVM ? -BVM : u;
  v = v > BVM ? BVM : v < -BVM ? -BVM : v;
  BU[b] = u;
  BV[b] = v;
  BX[b] += u;
  BY[b] += v;
  if (m == 0 && dx < 160 && dx > -160 && dy < 160 && dy > -160) {
    const int32_t j = BT[b];
    BM[b] = 1;
    BH[b] = 50 + rndi(100);
    NV[j] = T;
    SK[j / NN] += 70;
    BU[b] = 0;
    BV[b] = 0;
  } else if (m == 4 && (BX[b] < -(8 << 8) || BX[b] > (W + 8) << 8)) {
    BM[b] = 3;
  }
}

static void tick() {
  T++;
  w1 += 160;
  w2 += 389;
  w3 += 3;
  w4 += 3;
  for (int32_t c = 0; c < NC; c++) {
    CX[c] += CV[c];
    const int32_t off = (CL[c] + 2) << 8;
    if (CX[c] > (W << 8) + off || CX[c] < -off) cloud(c, 0);
  }
  const int32_t push = ((wa - 48) * (wa - 48)) >> 5;
  const int32_t wind = ((((sinF((int32_t)w1) * 3 + sinF((int32_t)w2) * 2) >> 6) * wa) >> 8) + wd * (wa > 268 ? push + ((push * (wa - 268)) >> 9) : push);
  if (gt > 0) {
    gt--;
    gx += gd;
  } else if (--gnext <= 0) {
    gamp = 120 + rndi(181);
    gt = gamp;
    gd = ((W + 48) << 8) / gamp;
    gx = -(24 << 8);
    if (rndi(2)) {
      gx = (W + 24) << 8;
      gd = -gd;
    }
    gs = 96 + rndi(161);
    gnext = 1800 + rndi(3601);
  }
  for (int32_t t = 0; t < n; t++) {
    int32_t wt = wind;
    if (gt > 0) {
      int32_t d = (SX[t] - gx) >> 8;
      if (d < 0) d = -d;
      if (d < 20) {
        const int32_t e = (((gs * (400 - d * d)) / 400) * wa) >> 8;
        wt += (gd > 0 ? 9 : -9) * e;
      }
    }
    const int32_t target = (wt * SF[t] * LV[SR[t]]) >> 16;
    SV[t] += (((target - SW[t]) * 12) >> 8) - ((SV[t] * 20) >> 8);
    SW[t] += SV[t] >> 2;
    SK[t] = (SK[t] * 220) >> 8;
  }
  for (int32_t b = 0; b < NB; b++) bee(b);
  for (int32_t t = 0; t < n; t++) {
    const int32_t sc = LV[SR[t]];
    const int32_t lean = SL[t] + SW[t];
    for (int32_t k = 0; k < NN; k++) {
      const int32_t j = t * NN + k;
      const int32_t f = NF[j];
      const int32_t ax = SX[t] + ((lean * f * f) >> 16), ay = SB[t] - ((SHt[t] * f) >> 8);
      const int32_t an = ND[j] * NA[j] + ((SW[t] * 3) >> 1);
      const int32_t dx = sinF(an), dy = -cosF(an);
      AX[j] = ax;
      AY[j] = ay;
      DX[j] = dx;
      DY[j] = dy;
      PX[j] = ax + ((dx * 3 * sc) >> 14);
      PY[j] = ay + ((dy * 3 * sc) >> 14);
      const int32_t pa = 32768 - ND[j] * (NA[j] >> 1) + SW[t] * 3;
      EX[j] = sinF(pa);
      EY[j] = -cosF(pa);
      const int32_t st = ST[j];
      AG[j]++;
      if (st == 0) {
        if (AG[j] >= DU[j]) {
          ST[j] = 1;
          AG[j] = 0;
          DU[j] = 300 + rndi(301);
        }
      } else if (st == 1) {
        if (AG[j] >= DU[j]) {
          ST[j] = 2;
          AG[j] = 0;
          RI[j] = 0;
          NR[j] = 150 + rndi(221);
        }
      } else if (st == 2) {
        RI[j] += (rate * NR[j]) >> 8;
        if (RI[j] > RP + (RP >> 2)) RI[j] = RP + (RP >> 2);
        const int32_t ri = RI[j];
        const int32_t grow = ri >= RP >> 1 ? 256 : 96 + (((ri >> 12) * 160) >> 7);
        PL[j] = (((plen * sc) >> 8) * grow) >> 8;
        if (ri >= RP && rndi(65536) < 24) {
          burst(t, k);
        } else if (ri >= thr && SK[t] > 24) {
          const int32_t span = (RP + (RP >> 2) - thr) >> 10;
          int32_t w = (((ri - thr) >> 10) << 8) / (span > 0 ? span : 1);
          if (w > 256) w = 256;
          if (rndi(256) < (((SK[t] - 24) * w) >> 8)) burst(t, k);
        }
      } else if (AG[j] >= 200) {
        ST[j] = 0;
        AG[j] = 0;
        DU[j] = 120 + ((s4 * 600) >> 9) + rndi(901 + ((s4 * 900) >> 9));
      }
    }
  }
  int32_t q = 0;
  while (q < nq) {
    QOX[q] = QX[q];
    QOY[q] = QY[q];
    QV[q] += G;
    QU[q] -= QU[q] >> 7;
    QX[q] += QU[q];
    QY[q] += QV[q];
    QA[q]++;
    const int32_t row = QR[q];
    const bool dead = QX[q] < -512 || QX[q] > (W << 8) + 512 || QY[q] >= GY[row] << 8 || QY[q] < -(64 << 8);
    if (!dead && QA[q] > 4) {
      const int32_t x = QX[q], y = QY[q];
      for (int32_t t = 0; t < n; t++) {
        if (SR[t] != row) continue;
        const int32_t sc = LV[row];
        const int32_t top = SB[t] - SHt[t];
        if (QL[q] != t && y > top && y < SB[t]) {
          const int32_t f = (((SB[t] - y) >> 4) << 8) / (SHt[t] >> 4);
          const int32_t sxp = SX[t] + (((SL[t] + SW[t]) * f * f) >> 16);
          const int32_t dxs = x - sxp;
          if (dxs > -(sc << 1) && dxs < sc << 1) {
            QL[q] = t;
            QU[q] = -(QU[q] >> 1);
          }
        }
      }
    }
    if (dead) {
      const int32_t e = --nq;
      QX[q] = QX[e];
      QY[q] = QY[e];
      QU[q] = QU[e];
      QV[q] = QV[e];
      QA[q] = QA[e];
      QR[q] = QR[e];
      QL[q] = QL[e];
      QOX[q] = QOX[e];
      QOY[q] = QOY[e];
    } else {
      q++;
    }
  }
}

void setup() {
  consts();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!BL) BL = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!SKY) SKY = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!SBL) SBL = (uint8_t*)PFMem::alloc((size_t)W * H);
  for (int32_t i = 0; i < 4 + NC * 2; i++) KK[i] = -9999;
  init = 0;
  accu = 0;
  T = 0;
  nq = 0;
  gt = 0;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &seasonK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stalksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &flingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &touchK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !BL || !SKY || !SBL) return;
  const int32_t tv = knob256(touchK, -256, 256) + 256;
  const int32_t ti = tv >> 7, tf = tv & 127;
  thr = ti >= 4 ? THR[4] : THR[ti] + (((THR[ti + 1] - THR[ti]) >> 7) * tf);
  wa = 48 + ((tv * 208) >> 8);
  int32_t ni = (knob256(stalksK, 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const int32_t nn = COUNTS[ni];
  for (int32_t row = 0; row < 3; row++) LV[row] = (LS[row] * VS[ni]) >> 8;
  const int32_t fv = knob256(flingK, -256, 256);
  if (fv < 0) {
    vmin = VMIN[1] + (((VMIN[1] - VMIN[0]) * fv) >> 8);
    vspan = VSPAN[1] + (((VSPAN[1] - VSPAN[0]) * fv) >> 8);
  } else {
    vmin = VMIN[1] + (((VMIN[2] - VMIN[1]) * fv) >> 8);
    vspan = VSPAN[1] + (((VSPAN[2] - VSPAN[1]) * fv) >> 8);
  }
  plen = 1408 + fv * 2;
  pw = 340 - ((fv * 60) >> 8);
  lwd = 640 + ((fv * 140) >> 8);
  const int32_t h2 = 256 + ((fv * 128) >> 8);
  if (h2 != hs) {
    hs = h2;
    for (int32_t t = 0; t < NS; t++) SHt[t] = (SH0[t] * hs) >> 8;
  }
  s4 = knob256(seasonK, -256, 256) + 256;
  rate = RP / (1700 - ((s4 * 900) >> 9));
  nb = s4 < 171 ? 3 : s4 < 342 ? 2 : 1;
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    w1 = rnd();
    w2 = rnd();
    w3 = rnd();
    w4 = rnd();
    wd = rndi(2) ? 1 : -1;
    for (int32_t c = 0; c < NC; c++) cloud(c, 1);
    gnext = 1800 + rndi(3601);
    for (int32_t b = 0; b < NB; b++) {
      BX[b] = (8 + rndi(48)) << 8;
      BY[b] = (20 + rndi(60)) << 8;
      BM[b] = b < nb ? 2 : 3;
      BT[b] = -1;
      BR[b] = 2;
      BTX[b] = BX[b];
      BTY[b] = BY[b];
    }
    n = nn;
    lay();
    for (int i = 0; i < WARM; i++) tick();
    gt = 0;
    gnext = 300 + rndi(301);
  }
  if (nn != n) {
    n = nn;
    lay();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

static inline int32_t clamp255(int32_t v) { return v > 255 ? 255 : v; }

static void ground(uint8_t* F, int32_t row);

static void sky() {
  const int32_t sx = 32 + ((sinF((int32_t)w3) * 18) >> 14);
  const int32_t sy = 44 + ((s4 * 56) >> 9) + ((sinF((int32_t)w4) * 6) >> 14);
  const int32_t tr = 70 - ((s4 * 14) >> 9), tg = 92 - ((s4 * 44) >> 9), tb = 150 - ((s4 * 30) >> 9);
  const int32_t hr = 250, hg = 186 - ((s4 * 70) >> 9), hb = 96 - ((s4 * 10) >> 9);
  int32_t cover = 0;
  for (int32_t c = 0; c < NC; c++) {
    const int32_t dx = (((CX[c] >> 8) - sx) * 256) / (CL[c] + 6), dy = ((CY[c] - sy) * 256) / (CT[c] + 6);
    const int32_t u = 256 - ((dx * dx) >> 8);
    const int32_t v = 256 - ((dy * dy) >> 8);
    if (u > 0 && v > 0) cover += (u * v) >> 8;
  }
  if (cover > 256) cover = 256;
  const int32_t gk = 256 - ((cover * 150) >> 8);
  bool same = KK[0] == sx && KK[1] == sy && KK[2] == gk && KK[3] == s4;
  for (int32_t c = 0; c < NC; c++)
    same = same && KK[4 + c * 2] == CX[c] >> 8 && KK[5 + c * 2] == CY[c] * 4096 + CL[c] * 16 + CT[c];
  if (same) {
    memcpy(FB, SKY, (size_t)W * H * 3);
    memcpy(BL, SBL, (size_t)W * H);
    return;
  }
  KK[0] = sx;
  KK[1] = sy;
  KK[2] = gk;
  KK[3] = s4;
  for (int32_t c = 0; c < NC; c++) {
    KK[4 + c * 2] = CX[c] >> 8;
    KK[5 + c * 2] = CY[c] * 4096 + CL[c] * 16 + CT[c];
  }
  uint8_t* const FBs = SKY;
  uint8_t* const BLs = SBL;
  for (int32_t y = 0; y < H; y++) {
    int32_t u = (y * 256) / (sy + 16);
    if (u > 256) u = 256;
    int32_t r = tr + (((hr - tr) * u) >> 8), g = tg + (((hg - tg) * u) >> 8), b = tb + (((hb - tb) * u) >> 8);
    if (y > sy + 16) {
      int32_t d = (y - sy - 16) * 3;
      if (d > 160) d = 160;
      r = (r * (256 - d)) >> 8;
      g = (g * (256 - d)) >> 8;
      b = (b * (256 - d)) >> 8;
    }
    const int32_t dy = y - sy;
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = x - sx;
      int32_t d2 = (dx * dx + dy * dy) >> 2;
      if (d2 > 1023) d2 = 1023;
      const int32_t gl = (GL[d2] * gk) >> 8;
      const int32_t rr = clamp255(r + gl), gg = clamp255(g + ((gl * 220) >> 8)), bb = clamp255(b + ((gl * 150) >> 8));
      const int32_t o = (y * W + x) * 3;
      FBs[o] = (uint8_t)rr;
      FBs[o + 1] = (uint8_t)gg;
      FBs[o + 2] = (uint8_t)bb;
      BLs[y * W + x] = (uint8_t)((rr * 77 + gg * 150 + bb * 29) >> 8);
    }
  }
  for (int32_t c = 0; c < NC; c++) {
    const int32_t cx = CX[c] >> 8, cy = CY[c], cl = CL[c], ct = CT[c];
    const int32_t iu = 65536 / cl, iv = 65536 / (ct + 1);
    for (int32_t y = cy - ct - 1; y <= cy + ct + 1; y++) {
      if (y < 0 || y >= H) continue;
      const int32_t dy = y - cy;
      for (int32_t x = cx - cl; x <= cx + cl; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t du = ((x - cx) * iu) >> 8;
        const int32_t u = 256 - ((du * du) >> 8);
        if (u <= 0) continue;
        const int32_t th = ((ct + 1) * (128 + (u >> 1))) >> 8;
        const int32_t ad = dy < 0 ? -dy : dy;
        if (ad > th) continue;
        const int32_t dv = (ad * iv) >> 8;
        int32_t d = (u * (256 - ((dv * dv) >> 8))) >> 8;
        if (d <= 0) continue;
        const int32_t o = (y * W + x) * 3;
        const int32_t ddx = x - sx, ddy = y - sy;
        int32_t d2 = (ddx * ddx + ddy * ddy) >> 2;
        if (d2 > 1023) d2 = 1023;
        const int32_t lit = dy > 0 ? (GL[d2] * gk) >> 8 : (GL[d2] * gk) >> 10;
        const int32_t r = clamp255(60 + ((lit * 200) >> 8)), g = clamp255(40 + ((lit * 110) >> 8)),
                      b = clamp255(64 + ((lit * 60) >> 8));
        d = (d * 200) >> 8;
        FBs[o] = (uint8_t)(FBs[o] + (((r - FBs[o]) * d) >> 8));
        FBs[o + 1] = (uint8_t)(FBs[o + 1] + (((g - FBs[o + 1]) * d) >> 8));
        FBs[o + 2] = (uint8_t)(FBs[o + 2] + (((b - FBs[o + 2]) * d) >> 8));
        BLs[y * W + x] = (uint8_t)((FBs[o] * 77 + FBs[o + 1] * 150 + FBs[o + 2] * 29) >> 8);
      }
    }
  }
  ground(SKY, 0);
  ground(SKY, 1);
  memcpy(FB, SKY, (size_t)W * H * 3);
  memcpy(BL, SBL, (size_t)W * H);
}

static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t c) {
  if (x < 0 || x >= W || y < 0 || y >= H || c <= 0) return;
  const int32_t o = (y * W + x) * 3;
  if (c >= 256) {
    FB[o] = (uint8_t)r;
    FB[o + 1] = (uint8_t)g;
    FB[o + 2] = (uint8_t)b;
  } else {
    FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * c) >> 8));
    FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * c) >> 8));
    FB[o + 2] = (uint8_t)(FB[o + 2] + (((b - FB[o + 2]) * c) >> 8));
  }
}

static void stalk(int32_t t) {
  const int32_t row = SR[t], sc = LV[row], hz = HZ[row];
  const int32_t sb = SB[t], sh = SHt[t], lean = SL[t] + SW[t];
  const int32_t y0 = (sb - sh) >> 8, y1 = sb >> 8;
  const int32_t wb = (340 * sc) >> 8, wt = (190 * sc) >> 8;
  const int32_t ih = 4194304 / (sh >> 4);
  for (int32_t y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    int32_t f = (((sb - (y << 8) - 128) >> 4) * ih) >> 14;
    if (f < 0) f = 0;
    if (f > 256) f = 256;
    const int32_t xc = SX[t] + ((lean * f * f) >> 16);
    const int32_t hw = wb - (((wb - wt) * f) >> 8);
    const int32_t xa = (xc - hw) >> 8, xb = (xc + hw) >> 8;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t d = xc - (x << 8) - 128;
      const int32_t ad = d < 0 ? -d : d;
      int32_t c = hw - ad + 128;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      if (x < 0 || x >= W) continue;
      const int32_t l = BL[y * W + x];
      int32_t r = 34 + ((l * 120) >> 8), g = 8 + ((l * 26) >> 8), b = 14 + ((l * 30) >> 8);
      if (hz) {
        const int32_t o = (y * W + x) * 3;
        r += ((FB[o] - r) * hz) >> 8;
        g += ((FB[o + 1] - g) * hz) >> 8;
        b += ((FB[o + 2] - b) * hz) >> 8;
      }
      put(x, y, r, g, b, c);
    }
  }
}

static void capsule(int32_t row, int32_t x0, int32_t y0, int32_t dx, int32_t dy, int32_t len, int32_t r0, int32_t r1,
                    int32_t mode, int32_t ripe) {
  const int32_t rm = r0 > r1 ? r0 : r1;
  const int32_t x1 = x0 + ((dx * len) >> 14), y1 = y0 + ((dy * len) >> 14);
  int32_t bx0 = ((x0 < x1 ? x0 : x1) - rm) >> 8, bx1 = ((x0 > x1 ? x0 : x1) + rm) >> 8;
  int32_t by0 = ((y0 < y1 ? y0 : y1) - rm) >> 8, by1 = ((y0 > y1 ? y0 : y1) + rm) >> 8;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  const int32_t hz = HZ[row];
  const int32_t kr = len > 0 ? ((r1 - r0) * 256) / len : 0;
  const int32_t iv = 65536 / (rm > 64 ? rm : 64);
  const int32_t q0 = 8388608 / (r0 > 64 ? r0 : 64), q1 = 8388608 / (r1 > 64 ? r1 : 64);
  const int32_t R = rm + 256, ex0 = x1 - x0, ey0 = y1 - y0;
  const bool slant = ey0 > 64 || ey0 < -64;
  const int32_t py0 = (by0 << 8) + 128 - y0;
  int32_t t1 = slant ? ((py0 - R) * 16384) / ey0 : 0, t2 = slant ? ((py0 + R) * 16384) / ey0 : 0;
  const int32_t kt = slant ? 4194304 / ey0 : 0;
  const bool steep = dy >= 2048 || dy <= -2048;
  const int32_t KS = (rm + 192) * 16384;
  int32_t u1 = steep ? ((py0 * dx - KS) / dy) * 256 : 0, u2 = steep ? ((py0 * dx + KS) / dy) * 256 : 0;
  const int32_t ku = steep ? (dx * 65536) / dy : 0;
  for (int32_t y = by0; y <= by1; y++, t1 += kt, t2 += kt, u1 += ku, u2 += ku) {
    const int32_t py = (y << 8) + 128 - y0;
    int32_t xa = bx0, xb = bx1;
    if (steep) {
      const int32_t ua = u1 < u2 ? u1 : u2, ub = u1 < u2 ? u2 : u1;
      const int32_t lo = ((ua >> 8) + x0 - 128) >> 8, hi = ((ub >> 8) + x0 - 128 + 256) >> 8;
      if (lo > xa) xa = lo;
      if (hi < xb) xb = hi;
      if (xa > xb) continue;
    }
    if (slant) {
      int32_t ta = t1 < t2 ? t1 : t2, tb = t1 < t2 ? t2 : t1;
      if (ta < 0) ta = 0;
      if (tb > 16384) tb = 16384;
      if (ta > tb) continue;
      const int32_t xa0 = x0 + ((ex0 * ta) >> 14), xb0 = x0 + ((ex0 * tb) >> 14);
      const int32_t lo = ((xa0 < xb0 ? xa0 : xb0) - R) >> 8, hi = ((xa0 > xb0 ? xa0 : xb0) + R) >> 8;
      if (lo > xa) xa = lo;
      if (hi < xb) xb = hi;
    }
    const int32_t px0 = (xa << 8) + 128 - x0;
    int32_t A = px0 * dx + py * dy, C = py * dx - px0 * dy;
    const int32_t sA = dx * 256, sC = -(dy * 256);
    for (int32_t x = xa; x <= xb; x++, A += sA, C += sC) {
      const int32_t px = (x << 8) + 128 - x0;
      const int32_t a = A >> 14;
      const int32_t c = C >> 14;
      int32_t cov, u;
      if (a < 0 || a > len) {
        const int32_t ex = a < 0 ? px : px - ((dx * len) >> 14), ey = a < 0 ? py : py - ((dy * len) >> 14);
        const int32_t rr = a < 0 ? r0 : r1;
        const int32_t d2 = (ex * ex + ey * ey) >> 8;
        const int32_t r2 = (rr * rr) >> 8;
        if (d2 >= r2 + rr) continue;
        cov = ((r2 + rr - d2) * (a < 0 ? q0 : q1)) >> 16;
        u = c;
      } else {
        const int32_t r = r0 + ((kr * a) >> 8);
        const int32_t ac = c < 0 ? -c : c;
        cov = r - ac + 128;
        u = c;
      }
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      int32_t au = ((u < 0 ? -u : u) * iv) >> 8;
      if (au > 256) au = 256;
      const int32_t l = BL[y * W + x];
      int32_t r, g, b;
      if (mode == 0) {
        r = 30 + ((l * 70) >> 8);
        g = 14 + ((l * 40) >> 8);
        b = 10 + ((l * 16) >> 8);
      } else if (mode == 1) {
        const int32_t rp = ripe > 256 ? 256 : ripe;
        const int32_t rim = (au * au) >> 8;
        const int32_t k = 150 + ((rim * 106) >> 8);
        r = 24 + ((l * (90 + ((rp * 120) >> 8)) * k) >> 16);
        g = 40 + ((l * 250 * k) >> 16);
        b = 10 + ((l * 40 * k) >> 16);
        if (rp > 100 && au < 150) {
          const int32_t ph = (a * 3 * 256) / (len > 256 ? len : 256);
          const int32_t bead = (ph & 255) - 128;
          if (bead > -60 && bead < 60) {
            const int32_t dk = 256 - (((rp - 100) * 120) >> 8);
            r = (r * dk) >> 8;
            g = (g * dk) >> 8;
            b = (b * dk) >> 8;
          }
        }
      } else if (mode == 2) {
        const int32_t k = 150 + (((256 - au) * 106) >> 8);
        r = 40 + ((l * ((230 * k) >> 8)) >> 8);
        g = 8 + ((l * ((60 * k) >> 8)) >> 8);
        b = 30 + ((l * ((150 * k) >> 8)) >> 8);
      } else if (mode == 3) {
        const int32_t k = 90 + ((au * 166) >> 8);
        r = 16 + ((l * 110 * k) >> 16);
        g = 24 + ((l * 200 * k) >> 16);
        b = 8 + ((l * 40 * k) >> 16);
      } else if (mode == 5) {
        const int32_t k = 110 + ((au * 146) >> 8);
        if (a > (len * 3) >> 3 && a < (len * 5) >> 3) {
          r = 50 + ((l * 210 * k) >> 16);
          g = 34 + ((l * 150 * k) >> 16);
          b = 6 + ((l * 30 * k) >> 16);
        } else {
          r = 16 + ((l * 64 * k) >> 16);
          g = 11 + ((l * 42 * k) >> 16);
          b = 8 + ((l * 26 * k) >> 16);
        }
      } else {
        const int32_t k = au < 50 ? 120 : 200 + ((au * 56) >> 8);
        const int32_t yl = ripe;
        r = 8 + ((l * (40 + ((yl * 90) >> 9)) * k) >> 16);
        g = 14 + ((l * (120 - ((yl * 20) >> 9)) * k) >> 16);
        b = 6 + ((l * 22 * k) >> 16);
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      if (hz) {
        const int32_t o = (y * W + x) * 3;
        r += ((FB[o] - r) * hz) >> 8;
        g += ((FB[o + 1] - g) * hz) >> 8;
        b += ((FB[o + 2] - b) * hz) >> 8;
      }
      const int32_t o = (y * W + x) * 3;
      if (cov >= 256) {
        FB[o] = (uint8_t)r;
        FB[o + 1] = (uint8_t)g;
        FB[o + 2] = (uint8_t)b;
      } else {
        FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * cov) >> 8));
        FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * cov) >> 8));
        FB[o + 2] = (uint8_t)(FB[o + 2] + (((b - FB[o + 2]) * cov) >> 8));
      }
    }
  }
}

static void nodes(int32_t t) {
  const int32_t row = SR[t], sc = LV[row];
  for (int32_t k = 0; k < NN; k++) {
    const int32_t j = t * NN + k;
    const int32_t st = ST[j];
    if (st == 0) continue;
    const int32_t ax = AX[j], ay = AY[j], dx = DX[j], dy = DY[j];
    capsule(row, ax, ay, dx, dy, 3 * sc, (110 * sc) >> 8, (110 * sc) >> 8, 0, 0);
    const int32_t px = PX[j], py = PY[j];
    if (st == 1) {
      const int32_t ag = AG[j];
      const int32_t op = ag < 40 ? (ag * 256) / 40 : ag > DU[j] - 40 ? ((DU[j] - ag) * 256) / 40 : 256;
      const int32_t r = (((820 * sc) >> 8) * (128 + (op >> 1))) >> 8;
      const int32_t fa = 32768 - ND[j] * 6000;
      capsule(row, px, py, sinF(fa), -cosF(fa), (520 * sc) >> 8, (r * 3) >> 2, r, 2, 0);
    } else if (st == 2) {
      const int32_t ri = RI[j] >> 12;
      const int32_t ex = EX[j], ey = EY[j], L = PL[j];
      const int32_t rm = ((pw + (((ri > 256 ? 256 : ri) * 90) >> 8)) * sc) >> 8;
      const int32_t l1 = (L * 3) >> 3;
      capsule(row, px, py, ex, ey, l1, (rm * 110) >> 8, rm, 1, ri);
      capsule(row, px + ((ex * l1) >> 14), py + ((ey * l1) >> 14), ex, ey, L - l1, rm, (rm * 90) >> 8, 1, ri);
    } else {
      const int32_t ag = AG[j];
      const int32_t an0 = 32768 - ND[j] * (NA[j] >> 1) + SW[t] * 3;
      if (ag < 20) {
        const int32_t c = (ag * 256) / 20;
        const int32_t L = (PL[j] * (256 - ((c * 190) >> 8))) >> 8;
        for (int32_t v = 0; v < 5; v++) {
          const int32_t an = an0 + (v - 2) * (1200 + c * 12);
          capsule(row, px, py, sinF(an), -cosF(an), L, (110 * sc) >> 8, ((110 + ((c * 90) >> 8)) * sc) >> 8, 3, 0);
        }
      } else {
        const int32_t fall = ag > 120 ? ((ag - 120) * (ag - 120) * G) >> 1 : 0;
        const int32_t gy = GY[row] << 8;
        for (int32_t v = 0; v < 3; v++) {
          const int32_t an = an0 + (v - 1) * 3000;
          const int32_t rr = (400 * sc) >> 8;
          const int32_t cx = px + ((sinF(an) * rr) >> 14);
          const int32_t cy = py + ((-cosF(an) * rr) >> 14) + fall;
          if (cy > gy) continue;
          const int32_t rc = ((150 + v * 20) * sc) >> 8;
          capsule(row, cx, cy, 0, 16384, 0, rc, rc, 3, 0);
        }
      }
    }
  }
}

static void bees(int32_t row) {
  const int32_t sc = LV[row];
  for (int32_t b = 0; b < NB; b++) {
    if (BM[b] == 3 || BR[b] != row) continue;
    const bool on = BM[b] == 1;
    const int32_t x = BX[b];
    const int32_t y = BY[b] + (on ? 0 : (sinF((int32_t)(((uint32_t)T * 2900u + (uint32_t)(b * 21000)) & 65535u)) * 90) >> 14);
    const int32_t dir = on ? -ND[BT[b]] : BU[b] >= 0 ? 1 : -1;
    const int32_t bs = 128 + (sc >> 1);
    const int32_t len = (420 * bs) >> 8, rad = (150 * bs) >> 8;
    const int32_t hx = dir * 15900, hy = on ? 4000 : -2500;
    capsule(row, x - ((hx * (len >> 1)) >> 14), y - ((hy * (len >> 1)) >> 14), hx, hy, len, rad, (rad * 3) >> 2, 5, 0);
    const int32_t wc = (T & 1) ? 170 : 100;
    const int32_t wx = x >> 8, wy = (y - rad - 64) >> 8;
    put(wx, wy, 225, 228, 240, wc);
    put(wx - dir, wy, 225, 228, 240, wc >> 1);
    if (bs > 280) put(wx - dir, wy - 1, 225, 228, 240, wc >> 1);
  }
}

static void leaves(int32_t t) {
  const int32_t row = SR[t], sc = LV[row];
  const int32_t lean = SL[t] + SW[t];
  for (int32_t k = 0; k < NL; k++) {
    const int32_t j = t * NL + k;
    const int32_t f = LF[j];
    const int32_t ax = SX[t] + ((lean * f * f) >> 16), ay = SB[t] - ((SHt[t] * f) >> 8);
    const int32_t an = LA[j] + SW[t] + wd * (wa - 48) * 16 + ((sinF((int32_t)(w2 * 3u + (uint32_t)(j * 9000))) * wa) >> 11);
    const int32_t dx = sinF(an), dy = -cosF(an);
    const int32_t L = (LL[j] * hs) >> 8;
    const int32_t l1 = (L * 110) >> 8;
    const int32_t mx = ax + ((dx * l1) >> 14), my = ay + ((dy * l1) >> 14);
    const int32_t lw = (lwd * sc) >> 8;
    capsule(row, ax, ay, dx, dy, l1, (60 * sc) >> 8, lw, 4, s4);
    const int32_t an2 = an + (LA[j] > 0 ? 1800 : -1800);
    capsule(row, mx, my, sinF(an2), -cosF(an2), L - l1, lw, (50 * sc) >> 8, 4, s4);
  }
}

static void seeds() {
  for (int32_t q = 0; q < nq; q++) {
    const int32_t row = QR[q];
    const int32_t x1 = QX[q], y1 = QY[q], x0 = QOX[q], y0 = QOY[q];
    const int32_t dx = x1 - x0, dy = y1 - y0;
    const int32_t adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
    int32_t m = ((adx > ady ? adx : ady) >> 8) + 1;
    if (m > 6) m = 6;
    const int32_t dk = row == 2 ? 240 : row == 1 ? 200 : 130;
    for (int32_t i = 0; i <= m; i++) {
      const int32_t x = (x0 + (dx * i) / m) >> 8, y = (y0 + (dy * i) / m) >> 8;
      const int32_t c = i == m ? dk : (dk * (i + 1)) / (m + 2);
      put(x, y, 26, 14, 10, c);
      if (row > 0 && i == m) {
        const int32_t c2 = row == 2 ? c : c >> 1;
        put(x + 1, y, 26, 14, 10, c2);
        put(x, y + 1, 26, 14, 10, c2);
        put(x + 1, y + 1, 26, 14, 10, c2 >> 1);
      }
    }
  }
}

static void ground(uint8_t* F, int32_t row) {
  const int32_t hz = HZ[row];
  for (int32_t y = GY[row]; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      const bool top = y == GY[row];
      int32_t r = top ? 70 : 38, g = top ? 40 : 22, b = top ? 34 : 20;
      if (hz) {
        r += ((F[o] - r) * hz) >> 8;
        g += ((F[o + 1] - g) * hz) >> 8;
        b += ((F[o + 2] - b) * hz) >> 8;
      }
      F[o] = (uint8_t)r;
      F[o + 1] = (uint8_t)g;
      F[o + 2] = (uint8_t)b;
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !BL || !SKY || !SBL) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  sky();
  int32_t m = 0;
  for (int32_t row = 0; row < 3; row++) {
    while (m < n && SR[ORD[m]] == row) {
      const int32_t t = ORD[m++];
      stalk(t);
      leaves(t);
      nodes(t);
    }
    bees(row);
  }
  seeds();
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  PFCanvas::present();
}
}  // namespace Snapweed
