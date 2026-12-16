// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Nishikigoi
// Author:  patternflow-lab
// Lineage: original, pattern round 564; the coloured carp (nishikigoi) of garden ponds, kohaku, tancho, showa, sanke, asagi and ogon, and the way pond water takes colour and edge from what lies deeper in it
// Twin:    incoming/pattern-study/patterns/nishikigoi.js (the JavaScript is the source of truth)
//
// The device's copy of Nishikigoi, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The pond runs 30 ticks a second: each fish
// steers from a dozen sums over the other fish and the food, its sixteen
// body points follow the head with an integer square root each, and the
// surface is a 32 x 64 damped wave, one pass of adds and a multiply per cell.
// The bed seen through the water and the clouds' shade is kept as one RGB
// buffer, and each tick refreshes a sixteenth of its rows as the clouds move.
// A frame copies that buffer, darkens it under the shadows (a disc on every
// third body point), and draws each fish in two passes inside its own box:
// the first keeps the strongest cover of its twenty discs per LED, the second
// shades only the covered LEDs once. The slopes are spread across each row of
// cells once per frame, so an LED reads its view a little off with two
// lerps, and a row whose waves and neighbours stay under 64 is still: no
// slope there reaches one LED or lights the glint table, so it reads straight
// through. The heaviest setting is ten fish. No libm call runs after setup(),
// nothing is allocated after it, and the per-LED and per-cell arrays come
// from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Nishikigoi {
const char* NAME = "Nishikigoi";
const char* const KNOB_LABELS[4] = {"Follow", "Koi", "Feed", "Murk"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int CW = 32;
constexpr int CH = 64;
constexpr int NC = CW * CH;
constexpr int32_t TICK = 33333;
constexpr int WARM = 300;
constexpr int NF = 10;
constexpr int SEG = 16;
constexpr int NP = 40;
constexpr int SCR = 48;
static const int32_t KOI[5] = {1, 3, 5, 7, 10};
static const int32_t VORD[10] = {0, 3, 2, 1, 4, 6, 5, 0, 3, 2};
static const int32_t PROF[16] = {20, 26, 29, 31, 31, 30, 29, 27, 24, 21, 18, 15, 13, 11, 10, 9};
static const int32_t AMP[16] = {0, 0, 0, 6, 12, 20, 30, 42, 56, 72, 90, 110, 132, 156, 182, 210};
static const int32_t SHD[8] = {256, 252, 240, 222, 198, 170, 138, 108};
static const int32_t PALS[7][4][3] = {
  {{250, 246, 238}, {232, 42, 22}, {250, 246, 238}, {236, 234, 226}},
  {{250, 246, 238}, {232, 42, 22}, {250, 246, 238}, {236, 234, 226}},
  {{244, 240, 232}, {226, 44, 24}, {26, 24, 28}, {84, 80, 80}},
  {{255, 196, 52}, {255, 226, 128}, {255, 196, 52}, {255, 206, 90}},
  {{96, 134, 170}, {234, 96, 44}, {52, 74, 104}, {214, 110, 60}},
  {{246, 92, 26}, {252, 120, 40}, {246, 92, 26}, {250, 120, 56}},
  {{250, 246, 238}, {232, 42, 22}, {26, 24, 28}, {236, 234, 226}},
};
// the clouds' shade is a lattice of 8 x 12 values, 12 cells apart, that wraps and drifts over the pond
constexpr int LW = 8;
constexpr int LH = 12;
constexpr int LS = 12;
constexpr int32_t CXW = LW * LS * 256;
constexpr int32_t CYW = LH * LS * 256;
static const int32_t PEB[6][3] = {{118, 112, 104}, {140, 126, 98}, {92, 96, 102}, {150, 140, 128}, {124, 98, 78}, {104, 108, 96}};

float followK = 0.0f;
float koiK = 2.0f;
float feedK = 0.0f;
float murkK = 0.06f;

static int16_t SIN[1024];
static int16_t AT[257];
static int16_t GLR[256], GLG[256], GLB[256];
static int16_t SS[257];
static bool tabled = false;

// the bed and the view under the surface
// the bed, the bed through the water, and the view under the surface hold red, green and blue side by side
static uint8_t* BD = nullptr;
static uint8_t* DEP = nullptr;
static uint8_t* VW = nullptr;
static uint8_t* UV = nullptr;
static uint8_t* SH = nullptr;
static uint8_t* PO = nullptr;
// the surface: this tick, last tick, slopes
static int16_t* WA = nullptr;
static int16_t* WB = nullptr;
// the slopes, each row of cells spread across the 64 LED columns
static int16_t* HX = nullptr;
static int16_t* HY = nullptr;
static int32_t RX[CW], RY[CW];
// the highest a row of cells stands, and the rows too low for any slope to show
static int32_t AM[CH];
static uint8_t Q[CH];
static int32_t SX0[H], SX1[H];

static int32_t init = 0, acc = 0, now = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, lm = -999;
// fish
static int32_t FX[NF], FY[NF], FH[NF], FS[NF], FC[NF], FZ[NF], FT[NF], FL[NF], FV[NF], FP[NF];
static int32_t W1[NF], W2[NF], F1[NF], F2[NF], ACT[NF], SIP[NF], DTM[NF], STT[NF];
static int32_t SAX[NF], SAY[NF], EAT[NF], LD[NF], FM[NF], FO[NF], GXX[NF], GYY[NF], GT[NF];
static int32_t PX[NF * SEG], PY[NF * SEG], UX[NF * SEG], UY[NF * SEG];
static uint8_t TEX[NF * SEG * 8];
// food
static int32_t QX[NP], QY[NP], QA[NP], QL[NP];
static int32_t nq = 0;
static int32_t feedT = 120, startT = 0, rainT = 0, rainL = 0, rainN = 0, windX = 0, windY = 0, windT = 0;
// clouds: the lattice now and where each point is heading, where it lies, how it drifts, and the light each cell gets
static int32_t CV[LW * LH], CT[LW * LH];
static int32_t cox = 0, coy = 0, cvx = 0, cvy = 0, cwT = 0;
static uint16_t* SN = nullptr;
// tables that Murk sets
static int16_t TB[256], WVR[257], WVG[257], WVB[257];
static int32_t clar = 0;
static int32_t ORD[NF];
static int32_t PAL[32 * 3];
static uint8_t SCOV[SCR * SCR], SCK[SCR * SCR];
// the discs a fish is drawn from: centre, across, 1 / radius, bin down the body, fin or not
constexpr int ND = SEG + 4;
static int32_t DCX[ND], DCY[ND], DNX[ND], DNY[ND], DIR[ND], DU[ND], DFIN[ND];
static int nd = 0;
// the span each row of the scratch box was stamped over
static int32_t SR0[SCR], SR1[SCR];
// the bed's pebbles, used once when the pond opens
constexpr int GW = 12;
constexpr int GHH = 23;
static int32_t BCX[GW * GHH], BCY[GW * GHH], BCR[GW * GHH], BCC[GW * GHH];

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

// the angle of (dx, dy) in 4096ths of a turn, 0 along +x and growing toward +y
static inline int32_t ang(int32_t dx, int32_t dy) {
  const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ax >= ay ? AT[(ay * 256) / ax] : 1024 - AT[(ax * 256) / ay];
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}
static inline int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
static inline int32_t clampW(int32_t v) { return v < -16000 ? -16000 : v > 16000 ? 16000 : v; }
// one cell of the damped wave from its height, its four neighbours' sum and its height a tick ago
static inline int32_t wave(int32_t a, int32_t sum, int32_t b) {
  int32_t v = 2 * a - b + (((sum - 4 * a) * 34) >> 8);
  v -= v >> 6;
  return clampW(v);
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int r = 0; r <= 256; r++) AT[r] = (int16_t)((512 * r + ((178 * r * (256 - r)) >> 8)) >> 8);
  // smoothstep in 256ths
  for (int f = 0; f <= 256; f++) SS[f] = (int16_t)((f * f * (768 - 2 * f)) >> 16);
  // what a tilt toward the sky adds to each channel, by its brightness
  for (int sp = 0; sp < 256; sp++) {
    const int32_t gl = (sp * sp) >> 8;
    GLR[sp] = (int16_t)(4 + ((gl * 220) >> 8));
    GLG[sp] = (int16_t)(7 + ((gl * 236) >> 8));
    GLB[sp] = (int16_t)(9 + ((gl * 240) >> 8));
  }
  tabled = true;
}

// a ripple's dent, centre, sides and corners
static void drop(int32_t x, int32_t y, int32_t a) {
  const int32_t cx = x >> 9, cy = y >> 9;
  if (cx < 1 || cy < 1 || cx > CW - 2 || cy > CH - 2) return;
  const int32_t c = cy * CW + cx;
  int16_t* A = WA;
  const int32_t h = a >> 1, q = a >> 2;
  A[c] = (int16_t)clampW(A[c] + a);
  A[c - 1] = (int16_t)clampW(A[c - 1] + h);
  A[c + 1] = (int16_t)clampW(A[c + 1] + h);
  A[c - CW] = (int16_t)clampW(A[c - CW] + h);
  A[c + CW] = (int16_t)clampW(A[c + CW] + h);
  A[c - CW - 1] = (int16_t)clampW(A[c - CW - 1] + q);
  A[c - CW + 1] = (int16_t)clampW(A[c - CW + 1] + q);
  A[c + CW - 1] = (int16_t)clampW(A[c + CW - 1] + q);
  A[c + CW + 1] = (int16_t)clampW(A[c + CW + 1] + q);
}

// a patch on fish o's pattern; vc in eighths of a bin, so a blot can sit between bins
static void blot(int32_t o, int32_t uc, int32_t vc, int32_t ru, int32_t rv, uint8_t c) {
  for (int32_t u = 1; u < SEG; u++)
    for (int32_t b = 0; b < 8; b++) {
      const int32_t du = (u - uc) * 8, dv = b * 8 + 4 - vc;
      if ((du * du) / (ru * ru) + (dv * dv) / (rv * rv) < 64) TEX[o + u * 8 + b] = c;
    }
}

// a fish's pattern: SEG bins down the body by 8 across, 0 base, 1 patch, 2 third
static void texture(int i) {
  const int32_t v = FV[i], o = i * SEG * 8;
  const uint8_t fill = v == 2 ? 2 : 0;
  for (int k = 0; k < SEG * 8; k++) TEX[o + k] = fill;
  if (v == 0 || v == 6) {
    const int32_t n = 2 + rndi(3);
    for (int32_t p = 0; p < n; p++) {
      const int32_t a = 1 + rndi(13);
      const int32_t b = 20 + rndi(24);
      const int32_t c = 2 + rndi(3);
      const int32_t d = 2 + rndi(2);
      blot(o, a, b, c, d, 1);
    }
    if (v == 6) {
      const int32_t m = 1 + rndi(3);
      for (int32_t p = 0; p < m; p++) {
        const int32_t a = 3 + rndi(10);
        const int32_t b = 16 + rndi(32);
        const int32_t c = 1 + rndi(2);
        blot(o, a, b, c, 1, 2);
      }
    }
  } else if (v == 1) {
    blot(o, 2, 28, 2, 2, 1);
  } else if (v == 2) {
    const int32_t n = 2 + rndi(2);
    for (int32_t p = 0; p < n; p++) {
      const int32_t a = 1 + rndi(12);
      const int32_t b = 16 + rndi(32);
      const int32_t c = 2 + rndi(3);
      const int32_t d = 2 + rndi(2);
      blot(o, a, b, c, d, 1);
    }
    const int32_t m = 1 + rndi(2);
    for (int32_t p = 0; p < m; p++) {
      const int32_t a = 2 + rndi(11);
      const int32_t b = 8 + rndi(48);
      const int32_t c = 2 + rndi(2);
      blot(o, a, b, c, 2, 0);
    }
  } else if (v == 3) {
    for (int32_t u = 1; u < SEG - 2; u++) { TEX[o + u * 8 + 3] = 1; TEX[o + u * 8 + 4] = 1; }
  } else if (v == 4) {
    for (int32_t u = 0; u < SEG; u++)
      for (int32_t b = 0; b < 8; b++) {
        if (b < 2 || b > 5 || u < 2) TEX[o + u * 8 + b] = 1;
        else if (u < 4) TEX[o + u * 8 + b] = 2;
      }
  }
}

// the depths a fish keeps to, and how often it comes up to sip: near the top when it is fed often, low when it never is
static inline int32_t dlo(int32_t k) { return 10 + (((256 - k) * 100) >> 9); }
static inline int32_t dsp(int32_t k) { return 50 + (((256 - k) * 80) >> 9); }
static inline int32_t sipT(int32_t k) { return 300 + (((256 - k) * 1200) >> 9); }

// a new fish in slot i; at the edge when it swims in, anywhere when the pond opens
static void spawn(int i, int inside, int32_t n) {
  FV[i] = VORD[i];
  FL[i] = 16 + rndi(9);
  FC[i] = 40 + rndi(24);
  FS[i] = FC[i];
  F1[i] = 3 + rndi(5);
  F2[i] = 7 + rndi(9);
  W1[i] = rndi(65536);
  W2[i] = rndi(65536);
  FP[i] = rndi(65536);
  SIP[i] = 150 + rndi(sipT(k3));
  DTM[i] = 60 + rndi(300);
  STT[i] = 0;
  EAT[i] = 0;
  LD[i] = -1;
  FM[i] = 60 + rndi(240);
  FO[i] = 0;
  GXX[i] = (10 + rndi(44)) << 8;
  GYY[i] = (12 + rndi(104)) << 8;
  GT[i] = 150 + rndi(300);
  if (inside) {
    // the pond opens with each fish in its own band, top to bottom
    const int32_t band = 100 / n;
    FX[i] = (12 + rndi(40)) << 8;
    FY[i] = (14 + band * i + rndi(band)) << 8;
    GXX[i] = (10 + rndi(44)) << 8;
    GYY[i] = FY[i];
    FH[i] = rndi(65536);
    FZ[i] = (dlo(k3) + rndi(dsp(k3))) << 8;
  } else {
    const int32_t side = rndi(4);
    FX[i] = side == 0 ? -2560 : side == 1 ? 74 << 8 : (8 + rndi(48)) << 8;
    FY[i] = side == 2 ? -3072 : side == 3 ? 140 << 8 : (16 + rndi(96)) << 8;
    FH[i] = (ang(32 * 256 - FX[i], 64 * 256 - FY[i]) << 4) & 65535;
    FZ[i] = (60 + rndi(100)) << 8;
  }
  FT[i] = FZ[i];
  texture(i);
  // the body trails straight behind the head
  const int32_t hx = cosq(FH[i] >> 6), hy = sinq(FH[i] >> 6);
  const int32_t lk = (FL[i] * 256) / (SEG - 1);
  for (int k = 0; k < SEG; k++) {
    PX[i * SEG + k] = FX[i] - ((hx * lk * k) >> 14);
    PY[i * SEG + k] = FY[i] - ((hy * lk * k) >> 14);
    UX[i * SEG + k] = hx >> 6;
    UY[i * SEG + k] = hy >> 6;
  }
  ACT[i] = 1;
}

// tables that follow Murk: how much light gets through by depth, and the colour the water adds
static void murk() {
  const int32_t m = k4 + 256;
  const int32_t kk = 14 + (m * m * 236) / 262144;
  int32_t t = 16384;
  for (int d = 0; d < 256; d++) { TB[d] = (int16_t)(t >> 6); t = (t * (16384 - kk)) >> 14; }
  const int32_t wr = 8 + ((m * 22) >> 9), wg = 22 + ((m * 34) >> 9), wb = 28 + ((m * 2) >> 9);
  for (int T = 0; T <= 256; T++) {
    WVR[T] = (int16_t)((wr * (256 - T)) >> 8);
    WVG[T] = (int16_t)((wg * (256 - T)) >> 8);
    WVB[T] = (int16_t)((wb * (256 - T)) >> 8);
  }
  clar = TB[220];
}

// the pebble bed, and how deep it lies
static void bed() {
  // one pebble in each 6 x 6 cell, nudged off the cell's centre
  for (int g = 0; g < GW * GHH; g++) {
    BCX[g] = ((g % GW) * 6 + 1 + rndi(4)) * 16;
    BCY[g] = ((g / GW) * 6 + 1 + rndi(4)) * 16;
    BCR[g] = 40 + rndi(32);
    BCC[g] = rndi(6);
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int gx = x / 6, gy = y / 6;
      int32_t b1 = 1 << 30, b2 = 1 << 30, bi = 0;
      for (int oy = -1; oy <= 1; oy++)
        for (int ox = -1; ox <= 1; ox++) {
          const int qx = gx + ox, qy = gy + oy;
          if (qx < 0 || qy < 0 || qx >= GW || qy >= GHH) continue;
          const int g = qy * GW + qx;
          const int32_t dx = x * 16 + 8 - BCX[g], dy = y * 16 + 8 - BCY[g];
          const int32_t d = ((dx * dx + dy * dy) * 64) / BCR[g];
          if (d < b1) { b2 = b1; b1 = d; bi = g; } else if (d < b2) b2 = d;
        }
      // dark in the gaps where two pebbles meet, lit toward the upper left of each
      const int32_t gap = b2 - b1;
      const int32_t edge = gap > 2048 ? 256 : (gap * 256) >> 11;
      const int g = bi;
      const int32_t lx = x * 16 + 8 - BCX[g], ly = y * 16 + 8 - BCY[g];
      int32_t lit = 200 - ((lx + ly) >> 1);
      lit = lit < 120 ? 120 : lit > 280 ? 280 : lit;
      const int32_t f = (lit * (20 + ((edge * 180) >> 8))) >> 8;
      const int32_t* p = PEB[BCC[g]];
      const int i = y * W + x;
      int32_t v;
      v = (p[0] * f) >> 8; BD[i * 3] = (uint8_t)(v > 255 ? 255 : v);
      v = (p[1] * f) >> 8; BD[i * 3 + 1] = (uint8_t)(v > 255 ? 255 : v);
      v = (p[2] * f) >> 8; BD[i * 3 + 2] = (uint8_t)(v > 255 ? 255 : v);
      // the bed slopes down from the banks to a deep middle
      const int32_t ex = x < 32 ? x : 63 - x, ey = y < 64 ? y : 127 - y;
      const int32_t e = ex < ey ? ex : ey;
      DEP[i] = (uint8_t)(e >= 24 ? 250 : 170 + (e * 80) / 24);
    }
}

// the light on one row of cells: 280 in sun, down to 150 under a thick cloud
static void sky(int cy) {
  const int32_t lv = ((cy * 256 + coy) * 21846) >> 18;
  const int32_t j0 = (lv >> 8) % LH, j1 = (j0 + 1) % LH, fv = SS[lv & 255];
  for (int cx = 0; cx < CW; cx++) {
    const int32_t lu = ((cx * 256 + cox) * 21846) >> 18;
    const int32_t i0 = (lu >> 8) % LW, i1 = (i0 + 1) % LW, fu = SS[lu & 255];
    const int32_t a0 = CV[j0 * LW + i0], b0 = CV[j1 * LW + i0];
    const int32_t a = a0 + (((CV[j0 * LW + i1] - a0) * fu) >> 8), b = b0 + (((CV[j1 * LW + i1] - b0) * fu) >> 8);
    const int32_t c = a + (((b - a) * fv) >> 8);
    int32_t cover = (c - 120) * 2;
    cover = cover < 0 ? 0 : cover > 256 ? 256 : cover;
    SN[cy * CW + cx] = (uint16_t)(280 - ((cover * 130) >> 8));
  }
}

// the bed as the water and the sky show it, one row of cells
static void see(int cy) {
  sky(cy);
  for (int y = 2 * cy; y < 2 * cy + 2; y++)
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      const int32_t T = TB[DEP[p]], S = SN[cy * CW + (x >> 1)];
      const int32_t l = (T * S) >> 8;
      const uint8_t* b = BD + p * 3;
      uint8_t* v = VW + p * 3;
      v[0] = (uint8_t)(((b[0] * l) >> 8) + ((WVR[T] * S) >> 8));
      v[1] = (uint8_t)(((b[1] * l) >> 8) + ((WVG[T] * S) >> 8));
      v[2] = (uint8_t)(((b[2] * l) >> 8) + ((WVB[T] * S) >> 8));
    }
}

static void scatterFood() {
  // a hand on the bank throws a handful a little way out
  const int32_t n = 6 + (((k3 + 256) * 14) >> 9) + rndi(4);
  const int32_t side = rndi(4);
  int32_t fx, fy;
  if (side < 2) {
    fx = side == 0 ? 10 + rndi(14) : 40 + rndi(14);
    fy = 18 + rndi(92);
  } else {
    fx = 12 + rndi(40);
    fy = side == 2 ? 12 + rndi(20) : 96 + rndi(20);
  }
  for (int32_t p = 0; p < n; p++) {
    int q = -1;
    for (int j = 0; j < NP; j++) if (QL[j] == 0) { q = j; break; }
    if (q < 0) break;
    const int32_t r = 1 + rndi(6);
    const int32_t a = rndi(1024);
    QX[q] = (fx << 8) + ((cosq(a) * r) >> 6);
    QY[q] = (fy << 8) + ((sinq(a) * r) >> 6);
    QA[q] = -1 - rndi(10);
    QL[q] = 1;
  }
}

static void tick() {
  now++;
  // wind that drifts the food
  if (--windT <= 0) {
    windT = 300 + rndi(600);
    const int32_t a = rndi(1024);
    const int32_t m = rndi(5);
    windX = (cosq(a) * m) >> 14;
    windY = (sinq(a) * m) >> 14;
  }
  // clouds drift on their own wind and slowly change shape; a sixteenth of the rows takes up the new light each tick
  if (--cwT <= 0) {
    cwT = 1800 + rndi(3600);
    const int32_t a = rndi(1024);
    const int32_t m = 3 + rndi(6);
    cvx = (cosq(a) * m) >> 14;
    cvy = (sinq(a) * m) >> 14;
  }
  cox += cvx;
  coy += cvy;
  if (cox < 0) cox += CXW; else if (cox >= CXW) cox -= CXW;
  if (coy < 0) coy += CYW; else if (coy >= CYW) coy -= CYW;
  if (now % 45 == 0) {
    const int32_t j = rndi(LW * LH);
    CT[j] = rndi(256);
  }
  for (int j = 0; j < LW * LH; j++) {
    if (CV[j] < CT[j]) CV[j]++;
    else if (CV[j] > CT[j]) CV[j]--;
  }
  for (int cy = now & 15; cy < CH; cy += 16) see(cy);
  // food
  if (k3 > -240) {
    if (--feedT <= 0) {
      scatterFood();
      const int32_t span = 150 + (((256 - k3) * (256 - k3) * 1000) >> 18);
      feedT = span + rndi(span);
    }
  }
  int32_t cnt = 0;
  for (int q = 0; q < NP; q++) {
    if (QL[q] == 0) continue;
    QA[q]++;
    if (QA[q] == 0) drop(QX[q], QY[q], -900);
    if (QA[q] > 0) {
      QX[q] += windX + ((sinq((now * 5 + q * 97) & 1023) * 3) >> 14);
      QY[q] += windY + ((sinq((now * 4 + q * 61) & 1023) * 3) >> 14);
      cnt++;
      if (QA[q] > 1100 || QX[q] < -512 || QX[q] > 16896 || QY[q] < -512 || QY[q] > 33280) QL[q] = 0;
    } else cnt++;
  }
  nq = cnt;
  // something startles the pond
  if (--startT <= 0) {
    startT = 1800 + rndi(2700);
    if (now > 60) {
      const int32_t sx = (8 + rndi(48)) << 8;
      const int32_t sy = (10 + rndi(108)) << 8;
      for (int i = 0; i < NF; i++) {
        if (ACT[i] == 0) continue;
        STT[i] = 25 + rndi(25);
        SAX[i] = FX[i] - sx;
        SAY[i] = FY[i] - sy;
        FT[i] = (200 + rndi(40)) << 8;
        if (FZ[i] < 50 << 8) {
          const int t = i * SEG + SEG - 1;
          drop(PX[t], PY[t], -3600);
        }
      }
    }
  }
  // a shower now and then
  if (rainL > 0) {
    rainL--;
    const int32_t half = rainN >> 1, e = rainL > half ? rainN - rainL : rainL;
    const int32_t rate = (e * 900) / (half + 1);
    if (rndi(256) < rate) {
      const int32_t rx = rndi(64) << 8;
      const int32_t ry = rndi(128) << 8;
      const int32_t ra = -500 - rndi(500);
      drop(rx, ry, ra);
    }
    if (rndi(256) < rate - 256) {
      const int32_t rx = rndi(64) << 8;
      const int32_t ry = rndi(128) << 8;
      const int32_t ra = -500 - rndi(500);
      drop(rx, ry, ra);
    }
  } else if (--rainT <= 0) {
    rainT = 2700 + rndi(4500);
    rainN = 450 + rndi(450);
    rainL = rainN;
  }
  // fish
  const int32_t want = KOI[(k2 + 128) >> 8];
  int32_t act = 0;
  for (int i = 0; i < NF; i++) if (ACT[i] == 1) act++;
  if (act < want) {
    for (int i = 0; i < NF && act < want; i++) if (ACT[i] == 0) { spawn(i, 0, 0); act++; }
  } else if (act > want) {
    for (int i = NF - 1; i >= 0 && act > want; i--) if (ACT[i] == 1) { ACT[i] = 2; act--; }
  }
  const int32_t fw = (k1 + 256) >> 1;
  const int32_t reach = 12 + ((fw * 40) >> 8);
  const int32_t sep = 80 + (((256 - fw) * 96) >> 8);
  for (int i = 0; i < NF; i++) {
    if (ACT[i] == 0) continue;
    const int32_t x = FX[i], y = FY[i];
    const int32_t hd = FH[i];
    const int32_t hx = cosq(hd >> 6), hy = sinq(hd >> 6);
    int32_t dx = hx >> 4, dy = hy >> 4;
    int32_t turn = 0;
    int32_t target = FC[i];
    int32_t maxT = 360;
    // two slow swings of its own
    W1[i] = (W1[i] + F1[i]) & 65535;
    W2[i] = (W2[i] + F2[i]) & 65535;
    turn += (sinq(W1[i] >> 6) * 5 + sinq(W2[i] >> 6) * 3) >> 12;
    const int32_t lx = x >> 8, ly = y >> 8;
    if (ACT[i] == 2) {
      // leaving: head for the nearest edge and go
      const int32_t ex = lx < 32 ? -1 : 1, ey = ly < 64 ? -1 : 1;
      const int32_t nx = lx < 32 ? lx : 63 - lx, ny = ly < 64 ? ly : 127 - ly;
      if (nx < ny) dx += ex * 2048; else dy += ey * 2048;
      if (lx < -16 || lx > 80 || ly < -18 || ly > 146) { ACT[i] = 0; continue; }
    } else {
      // somewhere in the pond to make for, picked again every few seconds or on arriving
      const int32_t gx = (GXX[i] - x) >> 4, gy = (GYY[i] - y) >> 4;
      const int32_t gd = isqrt(gx * gx + gy * gy + 1);
      if (--GT[i] <= 0 || gd < 96) {
        GXX[i] = (10 + rndi(44)) << 8;
        GYY[i] = (12 + rndi(104)) << 8;
        GT[i] = 150 + rndi(300);
      }
      dx += (gx * 420) / (gd + 1);
      dy += (gy * 420) / (gd + 1);
      // keep off the banks
      const int32_t M = 10;
      if (lx < M) dx += (M - lx) * 160;
      if (lx > 63 - M) dx -= (lx - 63 + M) * 160;
      if (ly < M) dy += (M - ly) * 160;
      if (ly > 127 - M) dy -= (ly - 127 + M) * 160;
    }
    // a fish takes a mood to follow for a while, more often as Follow turns up
    if (--FM[i] <= 0) {
      FO[i] = rndi(256) < fw ? 1 : 0;
      FM[i] = FO[i] ? 150 + rndi(150 + fw) : 90 + rndi(400 - fw);
    }
    const int32_t fo = fw >= 240 ? 1 : fw <= 16 ? 0 : FO[i];
    // keep off other fish, and look for one to follow
    int32_t best = -1, bd = reach * reach;
    int32_t ax = 0, ay = 0;
    for (int j = 0; j < NF; j++) {
      if (j == i || ACT[j] == 0) continue;
      const int32_t ox = (FX[j] - x) >> 4, oy = (FY[j] - y) >> 4;
      const int32_t d2 = (ox * ox + oy * oy) >> 8;
      // off its head, its middle and its tail, unless one of us swims well above the other
      const int32_t dz = FZ[j] - FZ[i];
      if (d2 < 1296 && dz < 70 << 8 && dz > -(70 << 8)) {
        for (int k = 0; k < SEG; k += 5) {
          const int32_t px = (PX[j * SEG + k] - x) >> 4, py = (PY[j * SEG + k] - y) >> 4;
          const int32_t e2 = px * px + py * py;
          if (e2 < sep * sep) {
            const int32_t d = isqrt(e2 + 1);
            const int32_t push = ((sep - d) * (300 - fw)) >> 5;
            dx -= (px * push) / (d + 1);
            dy -= (py * push) / (d + 1);
          }
        }
      }
      if (d2 < 400) { ax += cosq(FH[j] >> 6); ay += sinq(FH[j] >> 6); }
      // its tail, ahead of us
      const int t = j * SEG + SEG - 1;
      const int32_t tx = (PX[t] - x) >> 4, ty = (PY[t] - y) >> 4;
      const int32_t td = (tx * tx + ty * ty) >> 8;
      if (fo && td < bd && tx * (hx >> 8) + ty * (hy >> 8) > 0 && td * 4 < d2 * 3) {
        // never one that is following us, however far down the line
        int32_t c = j, nn = 0;
        while (c >= 0 && c != i && nn < NF) { c = LD[c]; nn++; }
        if (c != i) { bd = td; best = j; }
      }
    }
    LD[i] = best;
    if (best >= 0) {
      const int t = best * SEG + SEG - 1;
      const int32_t tx = PX[t] - UX[t] * 3 - x, ty = PY[t] - UY[t] * 3 - y;
      const int32_t td = isqrt(((tx >> 4) * (tx >> 4) + (ty >> 4) * (ty >> 4)) + 1);
      const int32_t pull = 512 + fw * 6;
      dx += ((tx >> 4) * pull) / (td + 1);
      dy += ((ty >> 4) * pull) / (td + 1);
      if (td < 48) target = FC[i] - 6; else target = FC[i] + 10;
    }
    dx += (ax * fw) >> 16;
    dy += (ay * fw) >> 16;
    // food
    int32_t eating = 0;
    if (nq > 0 && STT[i] == 0 && ACT[i] == 1) {
      int32_t qb = -1, qd = 40 * 40;
      for (int q = 0; q < NP; q++) {
        if (QL[q] == 0 || QA[q] < 4) continue;
        const int32_t ox = (QX[q] - x) >> 4, oy = (QY[q] - y) >> 4;
        const int32_t d2 = (ox * ox + oy * oy) >> 8;
        if (d2 < qd) { qd = d2; qb = q; }
      }
      if (qb >= 0) {
        eating = 1;
        const int32_t ox = (QX[qb] - x) >> 4, oy = (QY[qb] - y) >> 4;
        const int32_t d = isqrt(ox * ox + oy * oy + 1);
        dx += (ox * 4096) / (d + 1);
        dy += (oy * 4096) / (d + 1);
        target = (FC[i] * 7) >> 2;
        maxT = 640;
        FT[i] = 0;
        // the mouth takes it
        const int32_t mx = x + ((hx * FL[i]) >> 10), my = y + ((hy * FL[i]) >> 10);
        const int32_t mdx = (QX[qb] - mx) >> 4, mdy = (QY[qb] - my) >> 4;
        if (mdx * mdx + mdy * mdy < 40 * 40 && FZ[i] < 30 << 8) {
          QL[qb] = 0;
          drop(QX[qb], QY[qb], -2600);
          EAT[i] = 8;
        }
      }
    }
    // bolting
    if (STT[i] > 0) {
      STT[i]--;
      const int32_t ox = SAX[i] >> 4, oy = SAY[i] >> 4;
      const int32_t d = isqrt(ox * ox + oy * oy + 1);
      dx += (ox * 6144) / (d + 1);
      dy += (oy * 6144) / (d + 1);
      target = FC[i] * 4;
      maxT = 1400;
    }
    // turn toward the sum
    int32_t da = ((ang(dx, dy) << 4) - hd) & 65535;
    if (da >= 32768) da -= 65536;
    int32_t tt = da > maxT ? maxT : da < -maxT ? -maxT : da;
    tt += turn;
    FH[i] = (hd + tt) & 65535;
    FS[i] += (target - FS[i]) >> 3;
    const int32_t nh = FH[i] >> 6;
    FX[i] += (cosq(nh) * FS[i]) >> 14;
    FY[i] += (sinq(nh) * FS[i]) >> 14;
    // depth
    if (!eating && STT[i] == 0 && --DTM[i] <= 0) {
      DTM[i] = 120 + rndi(330);
      FT[i] = (dlo(k3) + rndi(dsp(k3))) << 8;
    }
    if (!eating && STT[i] == 0 && --SIP[i] <= 0) {
      SIP[i] = 150 + rndi(sipT(k3));
      FT[i] = 0;
      DTM[i] = 70 + rndi(40);
    }
    const int32_t dz = FT[i] - FZ[i];
    if (dz > 8) FZ[i] += (dz >> 5) + 8;
    else if (dz < -8) FZ[i] -= ((-dz) >> 4) + 8;
    else FZ[i] = FT[i];
    // a sip breaks the surface
    if (FZ[i] < 6 << 8 && FT[i] == 0 && !eating && (now + i * 7) % 23 == 0) {
      drop(x + ((hx * FL[i]) >> 10), y + ((hy * FL[i]) >> 10), -1800);
    }
    if (EAT[i] > 0) EAT[i]--;
    // the tail beat runs back along the body
    FP[i] = (FP[i] + 900 + FS[i] * 24) & 65535;
    // the body follows the head
    const int o = i * SEG;
    const int32_t lk = (FL[i] * 256) / (SEG - 1);
    PX[o] = FX[i];
    PY[o] = FY[i];
    UX[o] = cosq(nh) >> 6;
    UY[o] = sinq(nh) >> 6;
    for (int k = 1; k < SEG; k++) {
      const int32_t ex = PX[o + k] - PX[o + k - 1], ey = PY[o + k] - PY[o + k - 1];
      const int32_t d = isqrt((ex >> 2) * (ex >> 2) + (ey >> 2) * (ey >> 2)) << 2;
      if (d > 0) {
        PX[o + k] = PX[o + k - 1] + (ex * lk) / d;
        PY[o + k] = PY[o + k - 1] + (ey * lk) / d;
        UX[o + k] = (-ex * 256) / d;
        UY[o + k] = (-ey * 256) / d;
      }
    }
    // a tail slap when it bolts at the surface
    if (STT[i] > 0 && FZ[i] < 40 << 8 && (now & 3) == 0) drop(PX[o + SEG - 1], PY[o + SEG - 1], -1500);
  }
  // the surface: a damped wave, banks reflecting (a cell on the bank stands in for its missing neighbour)
  int16_t* A = WA;
  int16_t* B = WB;
  for (int cy = 0; cy < CH; cy++) {
    const int16_t* ar = A + cy * CW;
    const int16_t* an = cy > 0 ? ar - CW : ar;
    const int16_t* as = cy < CH - 1 ? ar + CW : ar;
    int16_t* br = B + cy * CW;
    int32_t v = wave(ar[0], ar[0] + ar[1] + an[0] + as[0], br[0]);
    br[0] = (int16_t)v;
    int32_t am = v < 0 ? -v : v;
    for (int cx = 1; cx < CW - 1; cx++) {
      v = wave(ar[cx], ar[cx - 1] + ar[cx + 1] + an[cx] + as[cx], br[cx]);
      br[cx] = (int16_t)v;
      const int32_t av = v < 0 ? -v : v;
      am = av > am ? av : am;
    }
    v = wave(ar[CW - 1], ar[CW - 2] + ar[CW - 1] + an[CW - 1] + as[CW - 1], br[CW - 1]);
    br[CW - 1] = (int16_t)v;
    const int32_t av = v < 0 ? -v : v;
    AM[cy] = av > am ? av : am;
  }
  WA = B;
  WB = A;
}

static bool ready() { return BD && DEP && VW && UV && SH && PO && WA && WB && HX && HY && SN; }

static void reset() {
  for (int i = 0; i < NPX; i++) {
    DEP[i] = 0; SH[i] = 0; PO[i] = 0;
  }
  for (int i = 0; i < NPX * 3; i++) { BD[i] = 0; VW[i] = 0; UV[i] = 0; }
  for (int c = 0; c < NC; c++) { WA[c] = 0; WB[c] = 0; }
  for (int c = 0; c < CH * W; c++) { HX[c] = 0; HY[c] = 0; }
  for (int c = 0; c < CH; c++) { AM[c] = 0; Q[c] = 0; }
  for (int i = 0; i < NF; i++) {
    FX[i] = 0; FY[i] = 0; FH[i] = 0; FS[i] = 0; FC[i] = 0; FZ[i] = 0; FT[i] = 0; FL[i] = 0; FV[i] = 0; FP[i] = 0;
    W1[i] = 0; W2[i] = 0; F1[i] = 0; F2[i] = 0; ACT[i] = 0; SIP[i] = 0; DTM[i] = 0; STT[i] = 0;
    SAX[i] = 0; SAY[i] = 0; EAT[i] = 0; LD[i] = 0; FM[i] = 0; FO[i] = 0; GXX[i] = 0; GYY[i] = 0; GT[i] = 0; ORD[i] = 0;
  }
  for (int k = 0; k < NF * SEG; k++) { PX[k] = 0; PY[k] = 0; UX[k] = 0; UY[k] = 0; }
  for (int k = 0; k < NF * SEG * 8; k++) TEX[k] = 0;
  for (int k = 0; k < SCR * SCR; k++) { SCOV[k] = 0; SCK[k] = 0; }
  for (int q = 0; q < NP; q++) { QX[q] = 0; QY[q] = 0; QA[q] = 0; QL[q] = 0; }
  init = 0; acc = 0; now = 0; nq = 0;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15; lm = -999;
  feedT = 120; startT = 0; rainT = 0; rainL = 0; rainN = 0; windX = 0; windY = 0; windT = 0;
  for (int j = 0; j < LW * LH; j++) { CV[j] = 0; CT[j] = 0; }
  cox = 0; coy = 0; cvx = 0; cvy = 0; cwT = 0;
  for (int c = 0; c < NC; c++) SN[c] = 0;
}

void setup() {
  if (!BD) BD = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!DEP) DEP = (uint8_t*)PFMem::alloc(NPX);
  if (!VW) VW = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!UV) UV = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!SH) SH = (uint8_t*)PFMem::alloc(NPX);
  if (!PO) PO = (uint8_t*)PFMem::alloc(NPX);
  if (!WA) WA = (int16_t*)PFMem::alloc(NC * sizeof(int16_t));
  if (!WB) WB = (int16_t*)PFMem::alloc(NC * sizeof(int16_t));
  if (!HX) HX = (int16_t*)PFMem::alloc(CH * W * sizeof(int16_t));
  if (!HY) HY = (int16_t*)PFMem::alloc(CH * W * sizeof(int16_t));
  if (!SN) SN = (uint16_t*)PFMem::alloc(NC * sizeof(uint16_t));
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &followK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &koiK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &feedK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &murkK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(followK, -256, 256);
  k2 = knob256(koiK, 0, 1024);
  k3 = knob256(feedK, -256, 256);
  k4 = knob256(murkK, -256, 256);
  if (k4 != lm) {
    murk();
    lm = k4;
    if (init)
      for (int cy = 0; cy < CH; cy++) see(cy);
  }
  if (!init) {
    init = 1;
    bed();
    for (int j = 0; j < LW * LH; j++) {
      CV[j] = rndi(256);
      CT[j] = CV[j];
    }
    cox = rndi(CXW);
    coy = rndi(CYW);
    for (int cy = 0; cy < CH; cy++) see(cy);
    const int32_t n = KOI[(k2 + 128) >> 8];
    for (int i = 0; i < n; i++) spawn(i, 1, n);
    feedT = 9999;
    startT = 2400 + rndi(1800);
    rainT = 3600 + rndi(3600);
    windT = 0;
    for (int t = 0; t < WARM; t++) tick();
    // the first handful: at four seconds at the opening, at one when Feed is all the way up
    feedT = 30 + (((256 - k3) * 90) >> 8);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// the fish being drawn, and its box on the screen
static int32_t bx0 = 0, by0 = 0, bx1 = 0, by1 = 0, sharp = 256;

// a disc's cover, keeping the strongest; which disc gave it is kept, and its shade is worked out once, in fish()
static void stamp(int32_t cx, int32_t cy, int32_t r, int32_t nx, int32_t ny, int32_t u, int32_t cap, int fin) {
  const int d = nd++;
  DCX[d] = cx;
  DCY[d] = cy;
  DNX[d] = nx;
  DNY[d] = ny;
  DIR[d] = 65536 / r;
  DU[d] = u;
  DFIN[d] = fin;
  const int32_t r2 = r * r;
  const int32_t inv = 65536 / (2 * r);
  // the cover reaches nothing a little past r + 128 / sharp LEDs
  const int32_t ro = r + 40000 / sharp;
  int32_t qx0 = (cx - ro) >> 8, qx1 = (cx + ro) >> 8, qy0 = (cy - ro) >> 8, qy1 = (cy + ro) >> 8;
  if (qx0 < bx0) qx0 = bx0;
  if (qy0 < by0) qy0 = by0;
  if (qx1 >= bx1) qx1 = bx1 - 1;
  if (qy1 >= by1) qy1 = by1 - 1;
  // the same as the JavaScript's early outs, without the branches: cover at or under what is there keeps it
  for (int32_t y = qy0; y <= qy1; y++) {
    if (qx0 < SR0[y - by0]) SR0[y - by0] = qx0;
    if (qx1 > SR1[y - by0]) SR1[y - by0] = qx1;
    const int32_t ddy = y * 256 + 128 - cy;
    const int32_t dy2 = ddy * ddy;
    uint8_t* sc = SCOV + (y - by0) * SCR - bx0;
    uint8_t* sk = SCK + (y - by0) * SCR - bx0;
    for (int32_t x = qx0; x <= qx1; x++) {
      const int32_t ddx = x * 256 + 128 - cx;
      const int32_t e = (((r2 - ddx * ddx - dy2) >> 4) * inv) >> 12;
      int32_t a = 128 + ((e * sharp) >> 8);
      a = a < 0 ? 0 : a > cap ? cap : a;
      const int32_t old = sc[x];
      const bool up = a > old;
      sc[x] = (uint8_t)(up ? a : old);
      sk[x] = (uint8_t)(up ? d : sk[x]);
    }
  }
}

// draw fish i into the view under the surface
static void fish(int i) {
  const int o = i * SEG;
  const int32_t L = FL[i];
  const int32_t z = FZ[i] >> 8;
  const int32_t T = TB[z];
  // the light where its head is
  const int32_t hx = FX[i] >> 9, hy = FY[i] >> 9;
  const int32_t S = SN[(hy < 0 ? 0 : hy > CH - 1 ? CH - 1 : hy) * CW + (hx < 0 ? 0 : hx > CW - 1 ? CW - 1 : hx)];
  const int32_t wr = (WVR[T] * S) >> 8, wg = (WVG[T] * S) >> 8, wb = (WVB[T] * S) >> 8;
  // the fish's colours, lit and sunk
  const int32_t (*pal)[3] = PALS[FV[i]];
  for (int c = 0; c < 4; c++)
    for (int b = 0; b < 8; b++) {
      const int e = (c * 8 + b) * 3;
      const int32_t l = (SHD[b] * T * S) >> 16;
      const int32_t r = ((pal[c][0] * l) >> 8) + wr, g = ((pal[c][1] * l) >> 8) + wg, bb = ((pal[c][2] * l) >> 8) + wb;
      PAL[e] = r > 255 ? 255 : r;
      PAL[e + 1] = g > 255 ? 255 : g;
      PAL[e + 2] = bb > 255 ? 255 : bb;
    }
  // a box round the body
  int32_t x0 = 1 << 30, y0 = 1 << 30, x1 = -(1 << 30), y1 = -(1 << 30);
  for (int k = 0; k < SEG; k++) {
    const int32_t px = PX[o + k], py = PY[o + k];
    if (px < x0) x0 = px;
    if (px > x1) x1 = px;
    if (py < y0) y0 = py;
    if (py > y1) y1 = py;
  }
  const int32_t pad = (L * 40 + 1024) >> 8;
  bx0 = (x0 >> 8) - pad;
  by0 = (y0 >> 8) - pad;
  bx1 = (x1 >> 8) + pad + 1;
  by1 = (y1 >> 8) + pad + 1;
  if (bx1 - bx0 > SCR) bx1 = bx0 + SCR;
  if (by1 - by0 > SCR) by1 = by0 + SCR;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W) bx1 = W;
  if (by1 > H) by1 = H;
  if (bx0 >= bx1 || by0 >= by1) return;
  for (int32_t y = by0; y < by1; y++) {
    SR0[y - by0] = bx1;
    SR1[y - by0] = bx0 - 1;
  }
  // how sharp the edge is: a LED's ramp near the surface, four deep down
  sharp = 256 - ((z * 190) >> 8);
  nd = 0;
  const int32_t beat = 10 + (FS[i] >> 3);
  const int32_t ph = FP[i] >> 6;
  // fins first so the body wins where they meet
  {
    const int q = o + 3;
    const int32_t nx = -UY[q], ny = UX[q];
    const int32_t side = L * PROF[3] + 205 + ((sinq(ph * 2 + 300) * 60) >> 14);
    for (int32_t sd = -1; sd <= 1; sd += 2) {
      const int32_t fx = PX[q] + ((nx * side * sd) >> 8) - UX[q] * 2;
      const int32_t fy = PY[q] + ((ny * side * sd) >> 8) - UY[q] * 2;
      stamp(fx, fy, L * 15, nx, ny, 3, 130, 1);
    }
  }
  {
    const int t = o + SEG - 1;
    const int32_t nx = -UY[t], ny = UX[t];
    const int32_t sw = (L * beat * AMP[SEG - 1]) >> 8;
    const int32_t off = (sw * sinq(ph - (SEG - 1) * 64 - 90)) >> 14;
    const int32_t bx = PX[t] - ((UX[t] * L * 20) >> 8), by = PY[t] - ((UY[t] * L * 20) >> 8);
    for (int32_t sd = -1; sd <= 1; sd += 2) {
      const int32_t lat = off + sd * L * 13;
      stamp(bx + ((nx * lat) >> 8), by + ((ny * lat) >> 8), L * 12, nx, ny, SEG - 1, 150, 1);
    }
  }
  for (int k = SEG - 1; k >= 0; k--) {
    const int q = o + k;
    const int32_t nx = -UY[q], ny = UX[q];
    const int32_t sw = (L * beat * AMP[k]) >> 8;
    const int32_t off = (sw * sinq(ph - k * 64)) >> 14;
    const int32_t r = L * PROF[k];
    stamp(PX[q] + ((nx * off) >> 8), PY[q] + ((ny * off) >> 8), r < 210 ? 210 : r, nx, ny, k, 255, 0);
  }
  // onto the view: which bin across the disc the LED is in gives the patch and the shade.
  // The scratch box is left clear for the next fish
  for (int32_t y = by0; y < by1; y++)
    for (int32_t x = SR0[y - by0]; x <= SR1[y - by0]; x++) {
      const int si = (y - by0) * SCR + (x - bx0);
      const int32_t a = SCOV[si];
      if (a == 0) continue;
      SCOV[si] = 0;
      const int d = SCK[si];
      const int32_t ddx = x * 256 + 128 - DCX[d], ddy = y * 256 + 128 - DCY[d];
      const int32_t lat = ((((ddx * DNX[d] + ddy * DNY[d]) >> 8) * DIR[d]) >> 8);
      int32_t b = (lat + 256) >> 6;
      b = b < 0 ? 0 : b > 7 ? 7 : b;
      const int32_t ab = lat < 0 ? -lat : lat;
      int32_t sb = ab >> 5;
      sb = sb > 7 ? 7 : sb;
      const int32_t c = DFIN[d] ? 3 : TEX[(o + DU[d]) * 8 + b];
      const int p = y * W + x, e = (c * 8 + sb) * 3;
      uint8_t* u = UV + p * 3;
      u[0] = (uint8_t)(u[0] + (((PAL[e] - u[0]) * a) >> 8));
      u[1] = (uint8_t)(u[1] + (((PAL[e + 1] - u[1]) * a) >> 8));
      u[2] = (uint8_t)(u[2] + (((PAL[e + 2] - u[2]) * a) >> 8));
    }
}

// fish i's shadow on the bed, soft and offset toward the lower right by its height above it
static void shadow(int i, int32_t str) {
  const int o = i * SEG;
  const int32_t L = FL[i];
  const int32_t h = 230 - (FZ[i] >> 8);
  const int32_t ox = h * 3, oy = h * 5;
  for (int k = 0; k < SEG; k += 3) {
    const int q = o + k;
    const int32_t r = L * PROF[k] + 200;
    const int32_t cx = PX[q] + ox, cy = PY[q] + oy;
    const int32_t ro = r + 300;
    int32_t qx0 = (cx - ro) >> 8, qx1 = (cx + ro) >> 8, qy0 = (cy - ro) >> 8, qy1 = (cy + ro) >> 8;
    if (qx0 < 0) qx0 = 0;
    if (qy0 < 0) qy0 = 0;
    if (qx1 > W - 1) qx1 = W - 1;
    if (qy1 > H - 1) qy1 = H - 1;
    const int32_t r2 = r * r, inv = 65536 / (2 * r);
    for (int32_t y = qy0; y <= qy1; y++) {
      if (qx0 < SX0[y]) SX0[y] = qx0;
      if (qx1 > SX1[y]) SX1[y] = qx1;
      const int32_t ddy = y * 256 + 128 - cy;
      for (int32_t x = qx0; x <= qx1; x++) {
        const int32_t ddx = x * 256 + 128 - cx;
        const int32_t e = (((r2 - ddx * ddx - ddy * ddy) >> 4) * inv) >> 12;
        int32_t a = 128 + (e >> 1);
        a = a < 0 ? 0 : a > 255 ? 255 : a;
        a = (a * str) >> 8;
        const int p = y * W + x;
        const int32_t old = SH[p];
        SH[p] = (uint8_t)(a > old ? a : old);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the bed through the water
  memcpy(UV, VW, NPX * 3);
  // shadows on the bed only where it can be seen, darkening it only where they fall
  const int32_t str = (clar * 150) >> 8;
  if (str > 6) {
    for (int y = 0; y < H; y++) { SX0[y] = W; SX1[y] = -1; }
    for (int i = 0; i < NF; i++)
      if (ACT[i] != 0) shadow(i, str);
    for (int y = 0; y < H; y++)
      for (int x = SX0[y]; x <= SX1[y]; x++) {
        const int p = y * W + x;
        const int32_t sh = SH[p];
        if (sh == 0) continue;
        SH[p] = 0;
        const int32_t T = TB[DEP[p]], S = SN[(y >> 1) * CW + (x >> 1)];
        const int32_t l = (((T * (256 - sh)) >> 8) * S) >> 8;
        const uint8_t* bd = BD + p * 3;
        uint8_t* u = UV + p * 3;
        u[0] = (uint8_t)(((bd[0] * l) >> 8) + ((WVR[T] * S) >> 8));
        u[1] = (uint8_t)(((bd[1] * l) >> 8) + ((WVG[T] * S) >> 8));
        u[2] = (uint8_t)(((bd[2] * l) >> 8) + ((WVB[T] * S) >> 8));
      }
  }
  // fish from the deepest up
  int n = 0;
  for (int i = 0; i < NF; i++) {
    if (ACT[i] == 0) continue;
    int j = n++;
    while (j > 0 && FZ[ORD[j - 1]] < FZ[i]) { ORD[j] = ORD[j - 1]; j--; }
    ORD[j] = i;
  }
  for (int j = 0; j < n; j++) fish(ORD[j]);
  // the surface's slopes, each row of cells spread across the LED columns
  // LED 2m + 1 sits a quarter of the way from cell m to cell m + 1, LED 2m + 2 three quarters.
  // A row of cells is quiet when every height in it and beside it is under 64, so no slope reaches 128
  const int16_t* A = WA;
  for (int cy = 0; cy < CH; cy++) Q[cy] = AM[cy] < 64 && (cy == 0 || AM[cy - 1] < 64) && (cy == CH - 1 || AM[cy + 1] < 64) ? 1 : 0;
  for (int cy = 0; cy < CH; cy++) {
    // only a row an LED row that is not quiet reads
    if (Q[cy] && (cy == 0 || Q[cy - 1]) && (cy == CH - 1 || Q[cy + 1])) continue;
    const int16_t* ar = A + cy * CW;
    const int16_t* an = cy > 0 ? ar - CW : ar;
    const int16_t* as = cy < CH - 1 ? ar + CW : ar;
    RX[0] = ar[1] - ar[0];
    for (int cx = 1; cx < CW - 1; cx++) RX[cx] = ar[cx + 1] - ar[cx - 1];
    RX[CW - 1] = ar[CW - 1] - ar[CW - 2];
    for (int cx = 0; cx < CW; cx++) RY[cx] = as[cx] - an[cx];
    int16_t* hx = HX + cy * W;
    int16_t* hy = HY + cy * W;
    hx[0] = (int16_t)RX[0];
    hy[0] = (int16_t)RY[0];
    for (int m = 0; m < CW - 1; m++) {
      const int32_t dx = RX[m + 1] - RX[m], dy = RY[m + 1] - RY[m];
      hx[2 * m + 1] = (int16_t)(RX[m] + ((dx * 64) >> 8));
      hx[2 * m + 2] = (int16_t)(RX[m] + ((dx * 192) >> 8));
      hy[2 * m + 1] = (int16_t)(RY[m] + ((dy * 64) >> 8));
      hy[2 * m + 2] = (int16_t)(RY[m] + ((dy * 192) >> 8));
    }
    hx[W - 1] = (int16_t)RX[CW - 1];
    hy[W - 1] = (int16_t)RY[CW - 1];
  }
  // the food floats on top: how much of each LED a pellet covers
  for (int p = 0; p < NPX; p++) PO[p] = 0;
  for (int q = 0; q < NP; q++) {
    if (QL[q] == 0 || QA[q] < 0) continue;
    const int32_t cx = QX[q] - 128, cy = QY[q] - 128;
    const int32_t soak = QA[q] > 800 ? 256 - ((QA[q] - 800) * 256) / 300 : 256;
    const int32_t x0 = cx >> 8, y0 = cy >> 8, fx = cx & 255, fy = cy & 255;
    for (int j = 0; j < 4; j++) {
      const int32_t x = x0 + (j & 1), y = y0 + (j >> 1);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const int32_t wx = (j & 1) ? fx : 256 - fx, wy = (j & 2) ? fy : 256 - fy;
      const int32_t a = ((((wx * wy) >> 8) * soak) >> 8) + 40;
      const int p = y * W + x;
      const int32_t v = PO[p] + a;
      PO[p] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
  // look through it: each LED reads the view a little off where the surface tilts, and the tilt toward the sky shines
  for (int y = 0; y < H; y++) {
    const int32_t fy = (2 * y - 1) * 64;
    const int32_t cy0 = fy < 0 ? 0 : fy >> 8, ty = fy < 0 ? 0 : fy & 255;
    const int32_t cy1 = cy0 < CH - 1 ? cy0 + 1 : cy0;
    const int16_t* H0 = HX + cy0 * W;
    const int16_t* H1 = HX + cy1 * W;
    const int16_t* V0 = HY + cy0 * W;
    const int16_t* V1 = HY + cy1 * W;
    // where the water is still the view is not bent and nothing shines
    const bool still = Q[cy0] && Q[cy1];
    for (int x = 0; x < W; x++) {
      int p = y * W + x;
      int32_t sp = 0;
      if (!still) {
        const int32_t ga = H0[x], gx = ga + (((H1[x] - ga) * ty) >> 8);
        const int32_t ha = V0[x], gy = ha + (((V1[x] - ha) * ty) >> 8);
        int32_t sx = x + ((gx + 512) >> 10), sy = y + ((gy + 512) >> 10);
        sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
        sy = sy < 0 ? 0 : sy > H - 1 ? H - 1 : sy;
        p = sy * W + sx;
        sp = (-(gx + gy)) >> 4;
        sp = sp < 0 ? 0 : sp > 255 ? 255 : sp;
      }
      const uint8_t* u = UV + p * 3;
      int32_t r = u[0] + GLR[sp], g = u[1] + GLG[sp], b = u[2] + GLB[sp];
      const int32_t po = PO[y * W + x];
      if (po > 0) {
        r += ((206 - r) * po) >> 8;
        g += ((148 - g) * po) >> 8;
        b += ((84 - b) * po) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace Nishikigoi
