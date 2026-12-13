// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Copy of a Copy
// Author:  patternflow-lab
// Lineage: original, pattern round 447; serial reproduction of drawings, as in Frederic Bartlett's Remembering (1932)
// Twin:    incoming/pattern-study/patterns/copy-of-a-copy.js (the JavaScript is the source of truth)
//
// The device's copy of Copy of a Copy, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A shape is a handful of numbers (place, size, four lobes of wobble,
// turn, ink, stripes), and a step moves the top frame's four and eases the
// other twenty-eight toward a copy of the frame above. draw() turns each
// shape into a 32-corner outline once a frame, then for every row finds where
// two sub-rows cross the outline and adds up the cover of each LED, so an LED
// costs a few adds per shape over it, and a stripe is one table read. setup()
// builds a 4096-step sine, 256 inks and the stripe's shadow. Nothing is
// allocated, and no libm call runs.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CopyOfACopy {
const char* NAME = "Copy of a Copy";
const char* const KNOB_LABELS[4] = {"Habit", "Generations", "Care", "Slips"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NS = 4;     // shapes a frame holds
constexpr int GMAX = 8;   // frames
constexpr int M = GMAX * NS;
constexpr int NV = 32;    // corners of a shape's outline
constexpr int GAP = 2;    // dark rows between two frames
constexpr int32_t TICK = 33333;
constexpr int WARM = 600;
constexpr int32_t RATE = 150;
constexpr int UCAP = 26;

static int16_t SIN[4097];
static uint8_t INK[256 * 3];
static int32_t STR[64];
static const int32_t FAV[4] = {4010, 450, 2000, 3050};
static const int32_t NEST[4] = {1900, 1450, 1000, 580};
static const int32_t AMP[4] = {800, 650, 480, 380};

// the shapes in every frame
static int32_t X[M], Y[M], RX[M], RY[M], A[M * 4], P[M * 4], ROT[M], HUE[M], DET[M], SANG[M], PRES[M];
// the original's wander
static int32_t BX[NS], BY[NS], AX[NS], AY[NS], Q1[NS], Q2[NS], R1[NS], R2[NS], PR[NS * 4];
static uint8_t leaving[NS];
static int32_t nextRep = 0;
// the copyists' hands
static int32_t EX[M], EY[M], ER[M], EH[M], EA[M], TX[M], TY[M], TR[M], TH[M], TA[M];
static int32_t nextHand = 0;
static int32_t SLT[M];
static uint8_t SLK[M];
static int32_t slipAcc = 0;
static int32_t RK[NS * 3];
static int32_t HA[8], HB[8], LT[4];
// drawing
static int32_t VX[NV * NS], VY[NV * NS], OY0[NS], OY1[NS], OCX[NS], OCY[NS];
static int32_t XS[16], XT[16], COV[W], ORD[NS], RR[W], RG[W], RB[W];

static uint32_t seed = 1;
static int32_t tacc = 0;
static bool inited = false;
static int32_t k1V = 0, G = 5, careV = 2048, slipV = 2170;

float habitK = 0.0f, genK = 2.0f, careK = 0.0f, slipK = 0.06f;  // where the Lab opens them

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
static inline int32_t rndR(int32_t a, int32_t b) { return a + rndInt(b - a + 1); }
static inline int32_t sinA(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cosA(int32_t a) { return SIN[(a + 1024) & 4095]; }
static inline int32_t sinP(int32_t p) { return SIN[(p >> 12) & 4095]; }
static inline int32_t wrapA(int32_t d) { return ((d + 2048) & 4095) - 2048; }
static inline int32_t clampI(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t absI(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t minI(int32_t a, int32_t b) { return a < b ? a : b; }
// division rounded down for a divisor above 0, as Math.floor gives it
static inline int32_t fdiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }

// where a shape at x, y of these sizes, turn and wobble may stand so it stays wholly inside its frame
static int32_t kx = 0, ky = 0, fhV = 24, uV = 24;
static void inside(int32_t x, int32_t y, int32_t rx, int32_t ry, int32_t rot, int32_t wob) {
  const int32_t c = absI(cosA(rot));
  const int32_t sn = absI(sinA(rot));
  const int32_t g = 4096 + (wob > 4096 ? 4096 : wob);
  const int32_t ex = (((rx * c + ry * sn) >> 15) * g) >> 12;
  const int32_t ey = (((rx * sn + ry * c) >> 15) * g) >> 12;
  const int32_t ew = (ex * uV) >> 6;
  const int32_t eh = (ey * uV) / fhV;
  kx = ew >= 2048 ? 2048 : clampI(x, ew, 4096 - ew);
  ky = eh >= 2048 ? 0 : clampI(y, eh - 2048, 2048 - eh);
}
static inline int32_t wobble(int s) { return absI(A[s * 4]) + absI(A[s * 4 + 1]) + absI(A[s * 4 + 2]) + absI(A[s * 4 + 3]); }

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  // the inks: full colour lifted off black
  for (int h = 0; h < 256; h++) {
    const int32_t s6 = h * 6;
    const int32_t sec = s6 >> 8;
    const int32_t f = s6 & 255;
    int32_t r, g, b;
    if (sec == 0) { r = 255; g = f; b = 0; }
    else if (sec == 1) { r = 255 - f; g = 255; b = 0; }
    else if (sec == 2) { r = 0; g = 255; b = f; }
    else if (sec == 3) { r = 0; g = 255 - f; b = 255; }
    else if (sec == 4) { r = f; g = 0; b = 255; }
    else { r = 255; g = 0; b = 255 - f; }
    INK[h * 3] = (uint8_t)(34 + ((r * 221) >> 8));
    INK[h * 3 + 1] = (uint8_t)(34 + ((g * 221) >> 8));
    INK[h * 3 + 2] = (uint8_t)(34 + ((b * 221) >> 8));
  }
  for (int i = 0; i < 64; i++) STR[i] = absI(i - 32) * 8;
  inited = false;
  tacc = 0;
}

// ---- the original ----

static void newShape(int i) {
  int64_t far = -1;
  for (int t = 0; t < 4; t++) {
    const int32_t x = rndR(700, 3396);
    const int32_t y = rndR(-1000, 1000);
    int32_t m = 0x7fffffff;
    for (int j = 0; j < NS; j++) {
      if (j == i || PRES[j] == 0) continue;
      const int32_t dx = x - BX[j];
      const int32_t dy = (y - BY[j]) >> 1;
      const int32_t d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    if (m > far) {
      far = m;
      BX[i] = x;
      BY[i] = y;
    }
  }
  AX[i] = rndR(120, 420);
  AY[i] = rndR(150, 520);
  Q1[i] = rndInt(65536) << 8;
  Q2[i] = rndInt(65536) << 8;
  R1[i] = rndR(7000, 20000);
  R2[i] = rndR(6000, 17000);
  RX[i] = rndR(900, 1350);
  RY[i] = (RX[i] * rndR(2900, 5000)) >> 12;
  for (int k = 0; k < 4; k++) {
    A[i * 4 + k] = rndR(-AMP[k], AMP[k]);
    P[i * 4 + k] = rndInt(4096);
    PR[i * 4 + k] = rndR(-5, 5);
  }
  ROT[i] = rndInt(4096);
  // an ink none of the others holds
  int32_t h = rndInt(4096);
  for (int t = 0; t < 3; t++) {
    int32_t near = 4096;
    for (int j = 0; j < NS; j++) {
      if (j == i || PRES[j] == 0) continue;
      const int32_t d = absI(wrapA(h - HUE[j]));
      if (d < near) near = d;
    }
    if (near > 560) break;
    h = rndInt(4096);
  }
  HUE[i] = h;
  DET[i] = rndR(2600, 4096);
  SANG[i] = rndInt(4096);
}

static void moveOriginal() {
  // the drawn shapes keep some room between them, so the first copyist sees four shapes and not one heap
  for (int i = 0; i < NS; i++) {
    if (PRES[i] == 0) continue;
    for (int j = i + 1; j < NS; j++) {
      if (PRES[j] == 0) continue;
      const int32_t sum = ((RX[i] + RX[j]) * uV) >> 6;
      const int32_t dx = X[j] - X[i];
      if (absI(dx) < sum - (sum >> 3)) {
        const int32_t push = dx >= 0 ? 8 : -8;
        BX[i] = clampI(BX[i] - push, 600, 3496);
        BX[j] = clampI(BX[j] + push, 600, 3496);
      }
    }
  }
  for (int i = 0; i < NS; i++) {
    Q1[i] = (Q1[i] + R1[i]) & 0xffffff;
    Q2[i] = (Q2[i] + R2[i]) & 0xffffff;
    inside(BX[i] + ((sinP(Q1[i]) * AX[i]) >> 15), BY[i] + ((sinP(Q2[i]) * AY[i]) >> 15), RX[i], RY[i], ROT[i], wobble(i));
    X[i] = kx;
    Y[i] = ky;
    for (int k = 0; k < 4; k++) P[i * 4 + k] = (P[i * 4 + k] + PR[i * 4 + k]) & 4095;
    if (leaving[i]) {
      PRES[i] -= 96;
      if (PRES[i] <= 0) {
        PRES[i] = 0;
        leaving[i] = 0;
        newShape(i);
      }
    } else if (PRES[i] < 4096) {
      PRES[i] = minI(4096, PRES[i] + 64);
    }
  }
  if (--nextRep <= 0) {
    leaving[rndInt(NS)] = 1;
    nextRep = rndR(360, 660);
  }
}

// ---- the copyists ----

static void newHand(int g) {
  for (int i = 0; i < NS; i++) {
    const int s = g * NS + i;
    TX[s] = rndR(-260, 260);
    TY[s] = rndR(-330, 330);
    TR[s] = rndR(-200, 200);
    TH[s] = rndR(-130, 130);
    TA[s] = rndR(-260, 260);
  }
}

static void rankFrame(int f) {
  const int o = f * NS;
  for (int i = 0; i < NS; i++) {
    int32_t rx = 0, ry = 0, rs = 0;
    const int32_t si = RX[o + i] * RY[o + i];
    for (int j = 0; j < NS; j++) {
      if (j == i) continue;
      if (X[o + j] < X[o + i] || (X[o + j] == X[o + i] && j < i)) rx++;
      if (Y[o + j] < Y[o + i] || (Y[o + j] == Y[o + i] && j < i)) ry++;
      const int32_t sj = RX[o + j] * RY[o + j];
      if (sj > si || (sj == si && j < i)) rs++;
    }
    RK[i * 3] = rx;
    RK[i * 3 + 1] = ry;
    RK[i * 3 + 2] = rs;
  }
}

static void habit(int h, int i, int s, int32_t* out) {
  const int32_t rkx = RK[i * 3];
  const int32_t rky = RK[i * 3 + 1];
  const int32_t rks = RK[i * 3 + 2];
  if (h == 0) {
    out[0] = 512 + rkx * 1024;
    out[1] = 0;
    out[2] = 1100;
    out[3] = 1100;
    out[4] = 0;
    out[5] = 0;
    out[6] = 0;
    out[7] = 0;
  } else if (h == 1) {
    out[0] = 2048;
    out[1] = -1380 + rky * 920;
    out[2] = 3900;
    out[3] = 330;
    out[4] = 0;
    out[5] = 0;
    out[6] = 0;
    out[7] = 0;
  } else if (h == 2) {
    out[0] = 2048;
    out[1] = 0;
    out[2] = NEST[rks];
    out[3] = NEST[rks];
    out[4] = 0;
    out[5] = 0;
    out[6] = 0;
    out[7] = 0;
  } else {
    out[0] = clampI(X[s] + ((X[s] - 2048) >> 2), 450, 3646);
    out[1] = clampI(Y[s] + (Y[s] >> 2), -1500, 1500);
    out[2] = 860;
    out[3] = 860;
    out[4] = 7000;
    out[5] = 4096;
    out[6] = 4096;
    out[7] = 0;
  }
}

static void copyFrame(int g) {
  const int src = (g - 1) * NS;
  const int dst = g * NS;
  const int32_t pull = 2700 - ((careV * 1700) >> 12);
  const int32_t errS = 4096 - ((careV * 3500) >> 12);
  const int32_t h0 = k1V >> 12;
  const int32_t h1 = h0 >= 3 ? 3 : h0 + 1;
  // copyists stay near the closer stop and cross over quickly between them
  int32_t hf = h0 >= 3 ? 0 : (k1V & 4095);
  hf = (((hf * hf) >> 12) * (12288 - 2 * hf)) >> 12;
  hf = (((hf * hf) >> 12) * (12288 - 2 * hf)) >> 12;
  rankFrame(g - 1);
  for (int i = 0; i < NS; i++) {
    const int s = src + i;
    const int d = dst + i;
    habit(h0, i, s, HA);
    habit(h1, i, s, HB);
    int32_t at[8];
    for (int k = 0; k < 8; k++) at[k] = HA[k] + (((HB[k] - HA[k]) * hf) >> 12);
    int32_t tX = X[s] + (((at[0] - X[s]) * pull) >> 12) + ((EX[d] * errS) >> 12);
    int32_t tY = Y[s] + (((at[1] - Y[s]) * pull) >> 12) + ((EY[d] * errS) >> 12);
    const int32_t eR = 4096 + ((ER[d] * errS) >> 12);
    const int32_t tRX = ((RX[s] + (((at[2] - RX[s]) * pull) >> 12)) * eR) >> 12;
    const int32_t tRY = ((RY[s] + (((at[3] - RY[s]) * pull) >> 12)) * eR) >> 12;
    const int32_t wsc = at[4];
    const int32_t wlo = at[7];
    const int32_t tD = DET[s] + (((at[5] - DET[s]) * ((pull * 3) >> 2)) >> 12);
    const int32_t tidy = ((((-ROT[s] + 1024) & 2047) - 1024) * minI(4096, pull * 2)) >> 12;
    const int32_t tR = ROT[s] + tidy + (((180 - tidy) * at[6]) >> 12);
    int32_t bd = 4096;
    for (int f = 0; f < 4; f++) {
      const int32_t dd = wrapA(FAV[f] - HUE[s]);
      if (absI(dd) < absI(bd)) bd = dd;
    }
    int32_t tH = HUE[s] + ((bd * pull) >> 12) + ((EH[d] * errS) >> 12);
    int32_t tP = PRES[s];
    if (SLT[d] > 0) {
      SLT[d]--;
      const int k = SLK[d];
      if (k == 0) tP = 0;
      else if (k == 1) tH += 1365;
      else tX = 4096 - tX;
    }
    // higher lobes are lost faster; the spiky habit swells the shape's stronger of four or five points and drops the rest
    const int top = absI(A[s * 4 + 2]) >= absI(A[s * 4 + 3]) ? 2 : 3;
    int32_t wob = 0;
    for (int k = 0; k < 4; k++) {
      const int32_t a = A[s * 4 + k];
      const int32_t pk = minI(4096, (pull * (k + 2)) / 3);
      const int32_t sc = k == top ? wsc : wlo;
      const int32_t cap = k == top ? 2400 : 1200;
      LT[k] = clampI(a + (((((a * sc) >> 12) - a) * pk) >> 12) + (k < 2 ? ((EA[d] * errS) >> 12) : 0), -cap, cap);
      wob += absI(LT[k]);
    }
    inside(tX, tY, tRX, tRY, tR & 4095, wob);
    tX = kx;
    tY = ky;
    X[d] += ((tX - X[d]) * RATE) >> 12;
    Y[d] += ((tY - Y[d]) * RATE) >> 12;
    RX[d] += ((clampI(tRX, 300, 4200) - RX[d]) * RATE) >> 12;
    RY[d] += ((clampI(tRY, 300, 4200) - RY[d]) * RATE) >> 12;
    DET[d] += ((tD - DET[d]) * RATE) >> 12;
    ROT[d] = (ROT[d] + ((wrapA(tR - ROT[d]) * RATE) >> 12)) & 4095;
    HUE[d] = (HUE[d] + ((wrapA(tH - HUE[d]) * RATE) >> 12)) & 4095;
    PRES[d] += ((tP - PRES[d]) * RATE) >> 12;
    SANG[d] = (SANG[d] + ((wrapA(SANG[s] - SANG[d]) * RATE) >> 12)) & 4095;
    for (int k = 0; k < 4; k++) {
      A[d * 4 + k] += ((LT[k] - A[d * 4 + k]) * RATE) >> 12;
      P[d * 4 + k] = (P[d * 4 + k] + ((wrapA(P[s * 4 + k] - P[d * 4 + k]) * RATE) >> 12)) & 4095;
    }
  }
}

static void hands() {
  for (int s = NS; s < M; s++) {
    EX[s] += (TX[s] - EX[s]) >> 6;
    EY[s] += (TY[s] - EY[s]) >> 6;
    ER[s] += (TR[s] - ER[s]) >> 6;
    EH[s] += (TH[s] - EH[s]) >> 6;
    EA[s] += (TA[s] - EA[s]) >> 6;
  }
  if (--nextHand <= 0) {
    newHand(1 + rndInt(GMAX - 1));
    nextHand = rndR(450, 900);
  }
  slipAcc += (((slipV * slipV) >> 12) * slipV) >> 13;
  if (slipAcc >= 65536) {
    slipAcc -= 65536;
    const int g = 1 + rndInt(G - 1);
    const int i = rndInt(NS);
    const int s = g * NS + i;
    const int32_t k = rndInt(10);
    const int32_t len = rndR(150, 390);
    if (SLT[s] == 0) {
      SLT[s] = len;
      SLK[s] = (uint8_t)(k < 4 ? 0 : k < 7 ? 1 : 2);
    }
  }
}

static void initWorld() {
  uint32_t s = rnd32();
  if (s == 0) s = 0x9e3779b9u;
  seed = s;
  for (int q = 0; q < M; q++) {
    X[q] = Y[q] = RX[q] = RY[q] = ROT[q] = HUE[q] = DET[q] = SANG[q] = PRES[q] = 0;
    EX[q] = EY[q] = ER[q] = EH[q] = EA[q] = TX[q] = TY[q] = TR[q] = TH[q] = TA[q] = 0;
    SLT[q] = 0;
    SLK[q] = 0;
  }
  for (int q = 0; q < M * 4; q++) A[q] = P[q] = 0;
  for (int i = 0; i < NS; i++) {
    BX[i] = BY[i] = 0;
    leaving[i] = 0;
  }
  slipAcc = 0;
  for (int i = 0; i < NS; i++) {
    newShape(i);
    PRES[i] = 4096;
  }
  moveOriginal();
  for (int g = 1; g < GMAX; g++) {
    for (int i = 0; i < NS; i++) {
      const int d = g * NS + i;
      X[d] = X[i];
      Y[d] = Y[i];
      RX[d] = RX[i];
      RY[d] = RY[i];
      ROT[d] = ROT[i];
      HUE[d] = HUE[i];
      DET[d] = DET[i];
      SANG[d] = SANG[i];
      PRES[d] = PRES[i];
      for (int k = 0; k < 4; k++) {
        A[d * 4 + k] = A[i * 4 + k];
        P[d * 4 + k] = P[i * 4 + k];
      }
    }
    newHand(g);
    for (int i = 0; i < NS; i++) {
      const int d = g * NS + i;
      EX[d] = TX[d];
      EY[d] = TY[d];
      ER[d] = TR[d];
      EH[d] = TH[d];
      EA[d] = TA[d];
    }
  }
  nextRep = rndR(200, 400);
  nextHand = rndR(300, 600);
}

static void step() {
  moveOriginal();
  hands();
  for (int g = 1; g < GMAX; g++) copyFrame(g);
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(habitK * 4096.0f), 0, 12288);
  G = 3 + clampI(PFMath::ifloor(genK + 0.5f), 0, 5);
  fhV = (H - GAP * (G - 1)) / G;
  uV = fhV < UCAP ? fhV : UCAP;
  careV = clampI(PFMath::ifloor((careK + 1.0f) * 2048.0f), 0, 4096);
  slipV = clampI(PFMath::ifloor((slipK + 1.0f) * 2048.0f), 0, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &habitK, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &genK, 0.0f, 5.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &careK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slipK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// ---- drawing ----

static void outline(int s, int n, int32_t y0, int32_t fh, int32_t u16) {
  const int32_t pr = PRES[s];
  const int32_t grow = 2048 + (pr >> 1);
  const int32_t rx16 = (((RX[s] * u16) >> 12) * grow) >> 12;
  const int32_t ry16 = (((RY[s] * u16) >> 12) * grow) >> 12;
  const int32_t cx = X[s] >> 2;
  const int32_t cy = y0 * 16 + fh * 8 + ((Y[s] * fh * 16) >> 12);
  const int32_t cr = cosA(ROT[s]);
  const int32_t sr = sinA(ROT[s]);
  int32_t ymin = 1 << 20;
  int32_t ymax = -(1 << 20);
  for (int j = 0; j < NV; j++) {
    const int32_t th = j * (4096 / NV);
    int32_t rho = 4096;
    for (int k = 0; k < 4; k++) rho += (A[s * 4 + k] * cosA((k + 2) * th + P[s * 4 + k])) >> 15;
    if (rho < 1200) rho = 1200;
    const int32_t lx = (((rho * rx16) >> 12) * cosA(th)) >> 15;
    const int32_t ly = (((rho * ry16) >> 12) * sinA(th)) >> 15;
    const int32_t vx = cx + ((lx * cr - ly * sr) >> 15);
    const int32_t vy = cy + ((lx * sr + ly * cr) >> 15);
    VX[n * NV + j] = vx;
    VY[n * NV + j] = vy;
    if (vy < ymin) ymin = vy;
    if (vy > ymax) ymax = vy;
  }
  OY0[n] = ymin;
  OY1[n] = ymax;
  OCX[n] = cx;
  OCY[n] = cy;
}

// sort the first n crossings and add the cover between each pair into COV, keeping the LEDs touched
static int32_t cx0 = 0, cx1 = 0;
static void spans(int32_t* L, int n) {
  for (int a = 1; a < n; a++) {
    const int32_t v = L[a];
    int b = a - 1;
    while (b >= 0 && L[b] > v) {
      L[b + 1] = L[b];
      b--;
    }
    L[b + 1] = v;
  }
  for (int a = 0; a + 1 < n; a += 2) {
    const int32_t xs = L[a] < 0 ? 0 : L[a];
    const int32_t xe = L[a + 1] > 1024 ? 1024 : L[a + 1];
    if (xs >= xe) continue;
    const int32_t p0 = xs >> 4;
    const int32_t p1 = (xe - 1) >> 4;
    if (p0 < cx0) cx0 = p0;
    if (p1 > cx1) cx1 = p1;
    if (p0 == p1) {
      COV[p0] += xe - xs;
    } else {
      COV[p0] += 16 - (xs & 15);
      COV[p1] += ((xe - 1) & 15) + 1;
      for (int32_t p = p0 + 1; p < p1; p++) COV[p] += 16;
    }
  }
}

// outline o's cover of the two sub-rows at Ya and Yb (16ths) into COV, LEDs cx0..cx1
static void coverRow(int o, int32_t Ya, int32_t Yb) {
  const int b0 = o * NV;
  int na = 0, nb = 0;
  for (int j = 0; j < NV; j++) {
    const int j2 = j == NV - 1 ? 0 : j + 1;
    int32_t xa = VX[b0 + j], ya = VY[b0 + j], xb = VX[b0 + j2], yb = VY[b0 + j2];
    if (ya == yb) continue;
    if (ya > yb) {
      int32_t t = xa;
      xa = xb;
      xb = t;
      t = ya;
      ya = yb;
      yb = t;
    }
    if (Yb < ya || Ya >= yb) continue;
    if (Ya >= ya && na < 16) XS[na++] = xa + fdiv((Ya - ya) * (xb - xa), yb - ya);
    if (Yb < yb && nb < 16) XT[nb++] = xa + fdiv((Yb - ya) * (xb - xa), yb - ya);
  }
  cx0 = W;
  cx1 = -1;
  spans(XS, na);
  spans(XT, nb);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t fh = (H - GAP * (G - 1)) / G;
  const int32_t top = (H - (G * fh + GAP * (G - 1))) >> 1;
  const int32_t u16 = (fh < UCAP ? fh : UCAP) * 16;
  // the dark rows above, between and below the frames
  for (int32_t y = 0; y < H; y++) {
    const int32_t r = y - top;
    if (r >= 0 && r < G * (fh + GAP) - GAP && r % (fh + GAP) < fh) continue;
    for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
  }
  for (int g = 0; g < G; g++) {
    const int32_t y0 = top + g * (fh + GAP);
    const int o = g * NS;
    for (int i = 0; i < NS; i++) ORD[i] = i;
    for (int a = 1; a < NS; a++) {
      const int32_t v = ORD[a];
      const int32_t sv = RX[o + v] * RY[o + v];
      int b = a - 1;
      while (b >= 0 && RX[o + ORD[b]] * RY[o + ORD[b]] < sv) {
        ORD[b + 1] = ORD[b];
        b--;
      }
      ORD[b + 1] = v;
    }
    for (int n = 0; n < NS; n++) outline(o + ORD[n], n, y0, fh, u16);
    for (int32_t y = y0; y < y0 + fh; y++) {
      for (int x = 0; x < W; x++) {
        RR[x] = 20;
        RG[x] = 17;
        RB[x] = 28;
      }
      const int32_t Ya = y * 16 + 4;
      const int32_t Yb = y * 16 + 12;
      for (int n = 0; n < NS; n++) {
        const int s = o + ORD[n];
        // a shape coming or going stays faint until it is nearly whole, so it never sits half lit like a smudge
        const int32_t pr = (PRES[s] * PRES[s]) >> 12;
        if (pr < 64) continue;
        if (Yb < OY0[n] || Ya >= OY1[n]) continue;
        coverRow(n, Ya, Yb);
        const int hq = (HUE[s] >> 4) * 3;
        const int32_t ir = INK[hq], ig = INK[hq + 1], ib = INK[hq + 2];
        const int32_t sa = (SANG[s] + ROT[s]) & 4095;
        const int32_t dxs = cosA(sa);
        const int32_t dys = sinA(sa);
        const int32_t det = DET[s];
        const int32_t py = y * 16 + 8 - OCY[n];
        for (int32_t x = cx0; x <= cx1; x++) {
          const int32_t c = COV[x];
          if (c == 0) continue;
          COV[x] = 0;
          const int32_t a = (c * 8 * pr) >> 12;
          const int32_t proj = ((x * 16 + 8 - OCX[n]) * dxs + py * dys) >> 15;
          const int32_t m = 256 - ((det * STR[proj & 63]) >> 13);
          RR[x] += ((((ir * m) >> 8) - RR[x]) * a) >> 8;
          RG[x] += ((((ig * m) >> 8) - RG[x]) * a) >> 8;
          RB[x] += ((((ib * m) >> 8) - RB[x]) * a) >> 8;
        }
      }
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, (uint8_t)RR[x], (uint8_t)RG[x], (uint8_t)RB[x]);
    }
  }
  PFCanvas::present();
}
}  // namespace CopyOfACopy
