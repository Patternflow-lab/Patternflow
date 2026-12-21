// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hand Pull
// Author:  patternflow-lab
// Lineage: screen printing (serigraphy): flood stroke and print stroke, photo-emulsion and cut-film stencils, halftone screens, registration, split fountain; original, pattern round 607
// Twin:    incoming/pattern-study/patterns/hand-pull.js (the JavaScript is the source of truth)
//
// The device's copy of Hand Pull, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 1024 steps, the
// ease, the lamp, the gloss and the three textures from a fixed seed, and
// takes 82 KB from the heap there: the five stencils at full resolution,
// their tones at half, and the sheet as composed so far. A stencil is built
// six rows a tick while its frame comes down, from at most four shapes. The
// printed layers are composed once, when a colour lands or a knob turns, and
// the open mesh of the screen on the press once per stencil row; a frame
// reads those back and lights them. Only the sheet coming down from the rack
// asks its stencil LED by LED. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HandPull {
const char* NAME = "Hand Pull";
const char* const KNOB_LABELS[4] = {"Stencil", "Screens", "Register", "Pressure"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t NL = 5;
constexpr int32_t SX0 = 3, SX1 = 61, SY0 = 5, SY1 = 123;
constexpr int32_t HW = 32, HH = 64;
constexpr int32_t NP = 4, PS = 8;
constexpr int32_t P_LOWER = 36, P_FLOOD = 48, P_WAIT = 16, P_PULL = 84, P_LIFT = 40, P_PAUSE = 36;
constexpr int32_t SWAP = 96;
constexpr int32_t PH_SWAP = 0, PH_LOWER = 1, PH_FLOOD = 2, PH_WAIT = 3, PH_PULL = 4, PH_LIFT = 5, PH_PAUSE = 6, PH_HOLD = 7;
constexpr int32_t PERIOD = 112;
constexpr int32_t SUN_A = 2595, SUN_B = 1813, SUN_C = 9897;
constexpr int32_t SUN_W = 380, SUN_H = 600, SUN_SHEAR = 90, SUN_EDGE = 96;
constexpr int32_t INKS[12][4] = {
    {255, 46, 128, 150}, {255, 200, 30, 170}, {255, 104, 20, 190}, {215, 28, 40, 205},
    {0, 150, 225, 140},  {28, 36, 150, 215},  {0, 140, 100, 190}, {95, 35, 150, 205},
    {22, 22, 28, 245},   {238, 232, 218, 245}, {90, 180, 240, 150}, {240, 110, 150, 160},
};
constexpr int32_t LIGHT[7] = {1, 10, 0, 11, 2, 4, 9};
constexpr int32_t MID[6] = {4, 6, 3, 7, 5, 2};
constexpr int32_t DARK[5] = {5, 7, 8, 3, 6};
constexpr int32_t BRIGHT[6] = {9, 1, 0, 10, 2, 11};
constexpr int32_t STOCKS[12][4] = {
    {238, 214, 160, 0}, {246, 246, 242, 0}, {160, 198, 236, 0}, {238, 160, 182, 0},
    {192, 140, 88, 170}, {176, 232, 176, 0}, {16, 16, 20, 228},  {22, 32, 104, 228},
    {116, 22, 34, 228},  {16, 84, 50, 228},  {86, 88, 92, 200},  {84, 30, 100, 228},
};
constexpr int32_t DEEP = 6;
constexpr int32_t EMU[6][3] = {{30, 70, 170}, {90, 40, 150}, {24, 120, 88}, {160, 30, 100}, {170, 40, 30}, {170, 150, 30}};
constexpr int32_t ANG[8] = {181, 181, 247, 66, 66, 247, 256, 0};
constexpr int32_t T_DISC = 1, T_RING = 2, T_HDISC = 3, T_ARCH = 4, T_BAND = 5, T_RAYS = 6, T_PEAK = 7, T_BOX = 8;

static int16_t SN[1024];
static int16_t EASE[4097];
static int16_t LX[W], LY[H];
static int16_t GLOSS[W * 2 + H];
static uint8_t BN[HW * HH], STK[HW * HH], SKIP[HW * HH];
static uint8_t* Q = nullptr;  // NL * W * H, each screen's stencil: 128 at its edge, more inside
static uint8_t* T = nullptr;  // NL * HW * HH, each screen's tone, 255 solid
// the sheet's finished layers composed once, and the current screen's open mesh: the colour, and in
// CF the top layer's ink (bits 0, 1) and the mesh (bits 2, 3)
static uint8_t* CR = nullptr;  // W * H
static uint8_t* CG = nullptr;  // W * H
static uint8_t* CB = nullptr;  // W * H
static uint8_t* CF = nullptr;  // W * H
static bool tablesBuilt = false;

// the press
static int32_t init = 0, accu = 0, now = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 0;
static int32_t PRIM[NL * NP * PS];
static int32_t NPR[NL], TONE[NL * 8], GEN[NL];
static int32_t INK[NL * 4], INKB[NL * 3];
static int32_t FNT[NL], FMID[NL], EMUI[NL], ANGI[NL], PU[NL], PV[NL];
static int32_t UX[NL], UY[NL], JX[NL], JY[NL], NX[NL], NY[NL];
static int32_t PINX[NL], PINY[NL], LVL[NL], RO[NL], TP[NL];
static int32_t stock = 0, nstock = 0;
static int32_t deck[12], dk = 0;
static int32_t printed = 0, cur = 0, ph = PH_LOWER, pt = 0, hold = 0;
static int32_t motif = 0, mdeck[6], mk = 6, runLeft = 0, spoil = 0, sheets = 0;
static int32_t sa = 0, sb = 0, sc = 0;  // the sun's three phases, Q16 of a 1024-step turn
static int32_t starts = 0;
static int32_t ckey[5] = {-999, 0, 0, 0, 0};
static int32_t mkey[6] = {-999, 0, 0, 0, 0, 0};

// per screen this frame
static int32_t OX[NL], OY[NL], OP[NL];
static int16_t IR[NL * W], IG[NL * W], IB[NL * W];
static int32_t THR = 128, BR = 0, HT = 256, DRY = 0, STARVE = 0, GAIN = 0, COV = 240, POOL = 0;
static int32_t C3[3];

float stencilK = 0.0f, screensK = 2.0f, registerK = 0.0f, pressureK = 0.06f;  // where the Lab opens them

static inline int32_t sin10(int32_t a) { return SN[a & 1023]; }
// a sine from a Q16 phase, between the table's steps
static inline int32_t sinQ(int32_t a) {
  const int32_t i = (a >> 16) & 1023, f = a & 65535;
  return SN[i] + (((SN[(i + 1) & 1023] - SN[i]) * f) >> 16);
}

// floor(sqrt(n)) for n under 2^32, bit by bit
static inline int32_t isqrt(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}

static uint32_t ts = 0x9e3779b9u;
static uint32_t trnd() {
  uint32_t x = ts;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  ts = x;
  return ts;
}

static void tables() {
  if (tablesBuilt) return;
  if (!Q) Q = (uint8_t*)PFMem::alloc(NL * W * H);
  if (!T) T = (uint8_t*)PFMem::alloc(NL * HW * HH);
  if (!CR) CR = (uint8_t*)PFMem::alloc(W * H);
  if (!CG) CG = (uint8_t*)PFMem::alloc(W * H);
  if (!CB) CB = (uint8_t*)PFMem::alloc(W * H);
  if (!CF) CF = (uint8_t*)PFMem::alloc(W * H);
  if (!Q || !T || !CR || !CG || !CB || !CF) return;
  tablesBuilt = true;
  memset(Q, 0, NL * W * H);
  memset(T, 0, NL * HW * HH);
  memset(CR, 0, W * H);
  memset(CG, 0, W * H);
  memset(CB, 0, W * H);
  memset(CF, 0, W * H);
  for (int32_t i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((65536 * v) / (327680 - v));
    SN[i] = (int16_t)q;
    SN[i + 512] = (int16_t)(-q);
  }
  // the fixed textures: the brush's wander, the dry brush's streaks and the mesh's skips
  static uint8_t A[8 * 16], B[16 * 32], S[32 * 8];
  ts = 0x9e3779b9u;
  for (int32_t i = 0; i < 8 * 16; i++) A[i] = (uint8_t)(trnd() >> 24);
  for (int32_t i = 0; i < 16 * 32; i++) B[i] = (uint8_t)(trnd() >> 24);
  for (int32_t i = 0; i < 32 * 8; i++) S[i] = (uint8_t)(trnd() >> 24);
  for (int32_t i = 0; i < HW * HH; i++) SKIP[i] = (uint8_t)(trnd() >> 24);
  for (int32_t y = 0; y < HH; y++)
    for (int32_t x = 0; x < HW; x++) {
      const int32_t ax = x >> 2, ay = y >> 2, fx = (x & 3) << 6, fy = (y & 3) << 6;
      const int32_t a00 = A[ay * 8 + ax], a10 = A[ay * 8 + ((ax + 1) & 7)];
      const int32_t a01 = A[((ay + 1) & 15) * 8 + ax], a11 = A[((ay + 1) & 15) * 8 + ((ax + 1) & 7)];
      const int32_t ta = a00 * 256 + (a10 - a00) * fx, tb = a01 * 256 + (a11 - a01) * fx;
      const int32_t va = (ta * 256 + (tb - ta) * fy) >> 16;
      const int32_t bx = x >> 1, by = y >> 1, gx = (x & 1) << 7, gy = (y & 1) << 7;
      const int32_t b00 = B[by * 16 + bx], b10 = B[by * 16 + ((bx + 1) & 15)];
      const int32_t b01 = B[((by + 1) & 31) * 16 + bx], b11 = B[((by + 1) & 31) * 16 + ((bx + 1) & 15)];
      const int32_t tc = b00 * 256 + (b10 - b00) * gx, td = b01 * 256 + (b11 - b01) * gx;
      const int32_t vb = (tc * 256 + (td - tc) * gy) >> 16;
      BN[y * HW + x] = (uint8_t)((va * 2 + vb) / 3);
      const int32_t sy = y >> 3, hy = (y & 7) << 5;
      const int32_t s0 = S[sy * 32 + x], s1 = S[((sy + 1) & 7) * 32 + x];
      STK[y * HW + x] = (uint8_t)((s0 * 256 + (s1 - s0) * hy) >> 8);
    }
  for (int32_t x = 0; x < W; x++) LX[x] = (int16_t)(256 - ((x * 40) >> 6));
  for (int32_t y = 0; y < H; y++) LY[y] = (int16_t)(256 - ((y * 52) >> 7));
  for (int32_t i = 0; i < W * 2 + H; i++) {
    int32_t d = i - 120;
    if (d < 0) d = -d;
    GLOSS[i] = (int16_t)(d < 14 ? ((14 - d) * (14 - d) * 256) / 196 : 0);
  }
  for (int32_t i = 0; i <= 4096; i++) EASE[i] = (int16_t)(((int64_t)i * i * (3 * 4096 - 2 * i)) / (4096 * 4096));
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }
static inline int32_t rnds(int32_t k) { return rndi(2 * k + 1) - k; }

// the order the stocks come in: shuffled once, then a deep sheet and a pale one by turns, each
// stack worked through before it comes round again
static void shuffleStocks() {
  for (int32_t h = 0; h < 2; h++) {
    int32_t P[6] = {0, 1, 2, 3, 4, 5};
    for (int32_t i = 5; i > 0; i--) {
      const int32_t j = rndi(i + 1);
      const int32_t t = P[i];
      P[i] = P[j];
      P[j] = t;
    }
    for (int32_t i = 0; i < 6; i++) deck[i * 2 + 1 - h] = h * 6 + P[i];
  }
  dk = 0;
}
static int32_t nextStock() { return deck[dk++ % 12]; }
static int32_t nextMotif() {
  if (mk >= 6) {
    for (int32_t i = 0; i < 6; i++) mdeck[i] = i;
    for (int32_t i = 5; i > 0; i--) {
      const int32_t j = rndi(i + 1);
      const int32_t t = mdeck[i];
      mdeck[i] = mdeck[j];
      mdeck[j] = t;
    }
    // the same design never twice running
    if (mdeck[0] == motif) {
      const int32_t t = mdeck[0];
      mdeck[0] = mdeck[5];
      mdeck[5] = t;
    }
    mk = 0;
  }
  return mdeck[mk++];
}

// ---- a screen's shapes ----
static void prim(int32_t l, int32_t k, int32_t t, int32_t a, int32_t b, int32_t c, int32_t d, int32_t e, int32_t f, int32_t g) {
  int32_t* P = PRIM + (l * NP + k) * PS;
  P[0] = t;
  P[1] = a;
  P[2] = b;
  P[3] = c;
  P[4] = d;
  P[5] = e;
  P[6] = f;
  P[7] = g;
  if (NPR[l] < k + 1) NPR[l] = k + 1;
}
static void setTone(int32_t l, int32_t t, int32_t a, int32_t b, int32_t c, int32_t d, int32_t e, int32_t f) {
  int32_t* A = TONE + l * 8;
  A[0] = t;
  A[1] = a;
  A[2] = b;
  A[3] = c;
  A[4] = d;
  A[5] = e;
  A[6] = f;
}
static void inkOf(int32_t l, int32_t i) {
  for (int32_t c = 0; c < 4; c++) INK[l * 4 + c] = INKS[i][c];
}

// the shapes of screen l in design m; coordinates in sixteenths of an LED. Every draw from the
// generator is taken in the order the JavaScript takes it, one statement at a time.
static void shapes(int32_t l, int32_t m) {
  const int32_t cx = 512, top = SY0 * 16, bot = SY1 * 16;
  if (m == 0) {
    // a sun over bands
    const int32_t hz = 1080 + rnds(240);
    if (l == 0) {
      const int32_t c = 24 + rndi(40);
      const int32_t d = 6 + rndi(10);
      const int32_t e = rndi(1024);
      prim(l, 0, T_BAND, hz, 2200, c, d, e, 0, 0);
      setTone(l, 1, 0, hz, bot, 120 + rndi(60), 255, 0);
    } else if (l == 1) {
      const int32_t r = 260 + rndi(160);
      const int32_t sx = cx + rnds(200), sy = hz - r / 3 - rndi(200);
      prim(l, 0, T_DISC, sx, sy, r, 0, 0, 0, 0);
      setTone(l, 2, sx, sy, r / 3, 255, r + 40, 70 + rndi(60));
    } else if (l == 2) {
      const int32_t k = 8 + rndi(10), phs = rndi(1024);
      for (int32_t i = 0; i < 3; i++) {
        const int32_t y0 = hz + 120 + i * (150 + rndi(60));
        const int32_t b = y0 + 36 + rndi(30);
        const int32_t c = 20 + rndi(20);
        prim(l, i, T_BAND, y0, b, c, k, phs + i * 200, 0, 0);
      }
    } else if (l == 3) {
      const int32_t sx = cx + rnds(200), sy = hz - 300 - rndi(200);
      const int32_t c = 9 + rndi(8);
      const int32_t d = rndi(1024);
      const int32_t g = 330 + rndi(120);
      prim(l, 0, T_RAYS, sx, sy, c, d, 9000, 0, g);
      setTone(l, 2, sx, sy, 300, 255, 1100, 30);
    } else {
      const int32_t r = 340 + rndi(160);
      const int32_t a = cx + rnds(160);
      const int32_t b = hz - 260 - rndi(200);
      const int32_t d = 14 + rndi(10);
      prim(l, 0, T_RING, a, b, r, d, 0, 0, 0);
      prim(l, 1, T_BAND, hz - 14, hz + 14, 0, 0, 0, 0, 0);
    }
  } else if (m == 1) {
    // tall arches standing on the foot of the sheet
    const int32_t ay = 620 + rnds(160), ax = cx + rnds(60), base = 1840 + rnds(40);
    if (l == 0) {
      prim(l, 0, T_HDISC, ax, ay, 400 + rndi(40), 0, base, 0, 0);
      const int32_t a = rndi(2);
      const int32_t d = 70 + rndi(60);
      setTone(l, 1, a, top, base, d, 255, 0);
    } else if (l == 4) {
      prim(l, 0, T_DISC, ax, ay, 60 + rndi(70), 0, 0, 0, 0);
      prim(l, 1, T_BOX, 0, base, 1024, base + 80 + rndi(80), 0, 0, 0);
    } else {
      const int32_t r = 80 + (4 - l) * 90 + rnds(20), w = 30 + rndi(26);
      prim(l, 0, T_ARCH, ax, ay, r, w, base, 0, 0);
      if (rndi(2)) prim(l, 1, T_DISC, ax, ay, 30 + rndi(40), 0, 0, 0, 0);
      if (rndi(3) == 0) {
        const int32_t a = 2 + rndi(2);
        const int32_t e = 60 + rndi(80);
        setTone(l, 1, a, 48, 976, 255, e, 0);
      }
    }
  } else if (m == 2) {
    // a field of discs on a loose grid
    if (l == 0) {
      const int32_t y0 = top + rndi(300), y1 = bot - rndi(300);
      const int32_t a = 48 + rndi(120);
      const int32_t c = 976 - rndi(120);
      prim(l, 0, T_BOX, a, y0, c, y1, 0, 0, 0);
      const int32_t ta = rndi(2);
      const int32_t te = 40 + rndi(60);
      setTone(l, 1, ta, y0, y1, 255, te, 0);
    } else {
      const int32_t cols = 2 + rndi(2), rows = 4 + rndi(2);
      const int32_t sx = 928 / cols, sy = 1888 / rows;
      for (int32_t k = 0; k < NP; k++) {
        const int32_t i = rndi(cols), j = rndi(rows);
        const int32_t r = (sx * (40 + rndi(50))) / 200;
        const int32_t ccx = 48 + sx * i + (sx >> 1) + rnds(40), ccy = top + sy * j + (sy >> 1) + rnds(40);
        if (l == 4 && k > 1) break;
        prim(l, k, l == 3 ? T_RING : T_DISC, ccx, ccy, l == 4 ? (r * 3) >> 2 : r, 24 + rndi(16), 0, 0, 0);
      }
      if (l == 2) {
        const int32_t a = cx + rnds(300);
        const int32_t b = 1024 + rnds(500);
        setTone(l, 2, a, b, 100, 255, 900, 40);
      }
    }
  } else if (m == 3) {
    // rays from a point
    const int32_t rx = rndi(1024), ry = rndi(3) == 0 ? top - 100 : bot + 100 - rndi(300);
    if (l == 0) {
      const int32_t c = 7 + rndi(8);
      const int32_t d = rndi(1024);
      const int32_t e = rnds(4000);
      prim(l, 0, T_RAYS, rx, ry, c, d, e, 0, 0);
      setTone(l, 2, rx, ry, 300, 255, 2000, 60 + rndi(60));
    } else if (l == 1) {
      const int32_t a = cx + rnds(250);
      const int32_t b = 1024 + rnds(500);
      const int32_t c = 180 + rndi(160);
      prim(l, 0, T_DISC, a, b, c, 0, 0, 0, 0);
    } else if (l == 2) {
      const int32_t y0 = 700 + rndi(900);
      const int32_t b = y0 + 160 + rndi(200);
      const int32_t c = 30 + rndi(50);
      const int32_t d = 4 + rndi(6);
      const int32_t e = rndi(1024);
      prim(l, 0, T_BAND, y0, b, c, d, e, 0, 0);
      setTone(l, 1, 2, 48, 976, 255, 50 + rndi(80), 0);
    } else if (l == 3) {
      const int32_t c = 18 + rndi(10);
      const int32_t d = rndi(1024);
      prim(l, 0, T_RAYS, rx, ry, c, d, 11000, 0, 0);
    } else {
      const int32_t a = cx + rnds(250);
      const int32_t b = 1024 + rnds(500);
      const int32_t c = 260 + rndi(160);
      const int32_t d = 16 + rndi(10);
      prim(l, 0, T_RING, a, b, c, d, 0, 0, 0);
    }
  } else if (m == 4) {
    // ridges one behind another
    if (l == 0) {
      prim(l, 0, T_BOX, 0, 0, 1024, 1000 + rndi(400), 0, 0, 0);
      setTone(l, 1, 0, top, 1400, 255, 50 + rndi(50), 0);
    } else if (l == 1) {
      const int32_t a = 200 + rndi(620);
      const int32_t b = 300 + rndi(500);
      const int32_t c = 120 + rndi(140);
      prim(l, 0, T_DISC, a, b, c, 0, 0, 0, 0);
    } else {
      const int32_t base = 480 + l * 240 + rnds(60);
      const int32_t n = l == 4 ? 1 : 2 + rndi(2);
      for (int32_t k = 0; k < n; k++) {
        const int32_t sl = 200 + rndi(260) + l * 40;
        const int32_t inv = 65536 / isqrt((uint32_t)(65536 + sl * sl));
        const int32_t a = 60 + rndi(900);
        const int32_t b = base + rnds(120);
        prim(l, k, T_PEAK, a, b, sl, inv, 0, 0, 0);
      }
      if (l == 2) setTone(l, 1, 0, base - 300, bot, 90 + rndi(60), 255, 0);
    }
  } else {
    // blocks and discs
    if (l == 0) {
      const int32_t x0 = rndi(2) ? 48 : 200 + rndi(200);
      const int32_t b = top + rndi(200);
      const int32_t c = x0 == 48 ? 640 + rndi(300) : 976;
      const int32_t d = 1300 + rndi(600);
      prim(l, 0, T_BOX, x0, b, c, d, 0, 0, 0);
      const int32_t ta = 2 + rndi(2);
      const int32_t te = 60 + rndi(70);
      setTone(l, 1, ta, 48, 976, 255, te, 0);
    } else if (l == 1) {
      const int32_t a = 200 + rndi(620);
      const int32_t b = 500 + rndi(1000);
      const int32_t c = 200 + rndi(160);
      prim(l, 0, T_DISC, a, b, c, 0, 0, 0, 0);
    } else if (l == 2) {
      const int32_t y0 = 300 + rndi(1300);
      prim(l, 0, T_BOX, 0, y0, 1024, y0 + 110 + rndi(80), 0, 0, 0);
      const int32_t x0 = 120 + rndi(700);
      prim(l, 1, T_BOX, x0, top, x0 + 110 + rndi(80), bot, 0, 0, 0);
    } else if (l == 3) {
      const int32_t a = 200 + rndi(620);
      const int32_t b = 800 + rndi(800);
      const int32_t c = 240 + rndi(160);
      prim(l, 0, T_HDISC, a, b, c, 0, 0, 0, 0);
    } else {
      const int32_t a = 200 + rndi(620);
      const int32_t b = 400 + rndi(1200);
      const int32_t c = 200 + rndi(120);
      prim(l, 0, T_RING, a, b, c, 64, 0, 0, 0);
      const int32_t a2 = 200 + rndi(620);
      const int32_t b2 = 400 + rndi(1200);
      const int32_t c2 = 80 + rndi(60);
      prim(l, 1, T_DISC, a2, b2, c2, 0, 0, 0, 0);
    }
  }
}

// a fresh screen: its shapes, tone, ink, halftone angle, brush, emulsion, pinhole and fountain
static void freshScreen(int32_t l, int32_t m, int32_t pal) {
  NPR[l] = 0;
  GEN[l] = 0;
  ANGI[l] = rndi(4);
  PU[l] = rndi(PERIOD << 8);
  PV[l] = rndi(PERIOD << 8);
  NX[l] = rndi(32);
  NY[l] = rndi(64);
  EMUI[l] = rndi(6);
  setTone(l, 0, 0, 0, 0, 0, 0, 0);
  shapes(l, m);
  // a screen without a fade of its own gets one now and then, a halftone across or down the sheet
  if (TONE[l * 8] == 0 && rndi(3) == 0) {
    const int32_t ax = rndi(4);
    setTone(l, 1, ax, ax & 2 ? 48 : SY0 * 16, ax & 2 ? 976 : SY1 * 16, 255, 70 + rndi(90), 0);
  }
  inkOf(l, pal);
  PINX[l] = -1;
  if (rndi(100) < 10) {
    PINX[l] = SX0 + 6 + rndi(44);
    PINY[l] = SY0 + 8 + rndi(100);
  }
  FNT[l] = 0;
  if (rndi(100) < 14) {
    const int32_t j = DARK[rndi(5)];
    INKB[l * 3] = INKS[j][0];
    INKB[l * 3 + 1] = INKS[j][1];
    INKB[l * 3 + 2] = INKS[j][2];
    FNT[l] = 48 + rndi(64);
    FMID[l] = 320 + rndi(384);
  }
}

// the signed distance from a point to screen l's shapes, Q4, negative inside
static int32_t dist(int32_t l, int32_t px, int32_t py) {
  const int32_t n = NPR[l];
  int32_t best = 1 << 20;
  for (int32_t k = 0; k < n; k++) {
    const int32_t* P = PRIM + (l * NP + k) * PS;
    const int32_t t = P[0];
    const int32_t a = P[1], b = P[2], c = P[3], d = P[4], e = P[5], f = P[6], g = P[7];
    int32_t sd;
    if (t == T_DISC || t == T_RING || t == T_HDISC || t == T_ARCH) {
      const int32_t dx = px - a, dy = py - b;
      const int32_t r = isqrt((uint32_t)(dx * dx + dy * dy));
      sd = r - c;
      if ((t == T_HDISC || t == T_ARCH) && py >= b && e > 0) {
        // below the arch's middle its sides run straight down to the base
        sd = (dx < 0 ? -dx : dx) - c;
        if (py - e > sd) sd = py - e;
      }
      if (t == T_RING || t == T_ARCH) sd = (sd < 0 ? -sd : sd) - d;
      if ((t == T_HDISC || t == T_ARCH) && py - (e > 0 ? e : b) > sd) sd = py - (e > 0 ? e : b);
    } else if (t == T_BAND) {
      const int32_t w = (c * sin10(d * (px >> 4) + e)) >> 14;
      const int32_t yt = a + w, yb = b + w;
      sd = yt - py > py - yb ? yt - py : py - yb;
    } else if (t == T_RAYS) {
      const int32_t dx = px - a, dy = py - b;
      const int32_t r = isqrt((uint32_t)(dx * dx + dy * dy));
      if (r < 8)
        sd = 0;
      else {
        const int32_t ux = (dx * 16384) / r, uy = (dy * 16384) / r;
        const int32_t cr = SN[(d + 256) & 1023], sr = SN[d & 1023];
        const int32_t rx = (ux * cr + uy * sr) >> 14, ry = (uy * cr - ux * sr) >> 14;
        int32_t pr = 16384, pi = 0;
        for (int32_t i = 0; i < c; i++) {
          const int32_t nr = (pr * rx - pi * ry) >> 14;
          pi = (pr * ry + pi * rx) >> 14;
          pr = nr;
        }
        sd = (((e - pi) >> 4) * r) / (c << 10);
      }
      if (f > 0 && r - f > sd) sd = r - f;
      if (g > 0 && g - r > sd) sd = g - r;
    } else if (t == T_PEAK) {
      int32_t dx = px - a;
      if (dx < 0) dx = -dx;
      sd = ((((dx * c) >> 8) - (py - b)) * d) >> 8;
    } else {
      sd = a - px;
      if (px - c > sd) sd = px - c;
      if (b - py > sd) sd = b - py;
      if (py - d > sd) sd = py - d;
    }
    if (sd < best) best = sd;
  }
  return best;
}

// the tone of screen l at a point, 0..255
static int32_t toneAt(int32_t l, int32_t px, int32_t py) {
  const int32_t* A = TONE + l * 8;
  const int32_t t = A[0];
  if (t == 0) return 255;
  int32_t u, u0, u1, v0, v1;
  if (t == 1) {
    // along y (axis 0, 1) or x (2, 3); the odd axes run the other way
    const int32_t ax = A[1];
    u = ax & 2 ? px : py;
    u0 = A[2];
    u1 = A[3];
    v0 = ax & 1 ? A[5] : A[4];
    v1 = ax & 1 ? A[4] : A[5];
  } else {
    const int32_t dx = px - A[1], dy = py - A[2];
    u = isqrt((uint32_t)(dx * dx + dy * dy));
    u0 = A[3];
    u1 = A[5];
    v0 = A[4];
    v1 = A[6];
  }
  if (u1 <= u0) return v0;
  if (u <= u0) return v0;
  if (u >= u1) return v1;
  return v0 + ((v1 - v0) * (u - u0)) / (u1 - u0);
}

// build up to n rows of screen l's stencil
static void build(int32_t l, int32_t n) {
  int32_t y = GEN[l];
  const int32_t end = y + n > H ? H : y + n;
  uint8_t* q8 = Q + l * W * H;
  uint8_t* t8 = T + l * HW * HH;
  for (; y < end; y++) {
    const int32_t py = y * 16 + 8;
    for (int32_t x = 0; x < W; x++) {
      const int32_t sd = dist(l, x * 16 + 8, py);
      const int32_t q = 128 - sd * 3;
      q8[y * W + x] = (uint8_t)(q < 0 ? 0 : q > 255 ? 255 : q);
    }
    if (y & 1) {
      const int32_t yh = y >> 1;
      for (int32_t xh = 0; xh < HW; xh++) t8[yh * HW + xh] = (uint8_t)toneAt(l, xh * 32 + 16, yh * 32 + 16);
    }
  }
  GEN[l] = end;
}

// the screens for the next sheet, every one cut fresh: on a pale sheet the inks go from light to
// dark, on a deep one from dark to light
static void cutScreens(bool deep) {
  const int32_t* A = deep ? MID : LIGHT;
  const int32_t* B = deep ? LIGHT : MID;
  const int32_t* C = deep ? BRIGHT : DARK;
  const int32_t na = deep ? 6 : 7, nb = deep ? 7 : 6, nc = deep ? 6 : 5;
  int32_t prev = -1;
  for (int32_t l = 0; l < NL; l++) {
    int32_t i;
    do {
      i = l == 0 ? A[rndi(na)] : l == 1 ? B[rndi(nb)] : l == NL - 1 ? C[rndi(3)] : C[rndi(nc)];
    } while (i == prev);
    prev = i;
    freshScreen(l, motif, i);
  }
}
// a new design every few sheets; deep says the sheet the screens are cut for is a deep stock
static void newDesign(bool deep) {
  motif = nextMotif();
  runLeft = 2 + rndi(3);
  cutScreens(deep);
}
static void nextSheet(bool deep) {
  runLeft--;
  if (runLeft <= 0)
    newDesign(deep);
  else
    cutScreens(deep);
}

// how many colours a sheet gets, from Screens: two at 0, three at the opening, five at 4
static inline int32_t nScreens() { return 2 + ((k2 * 3 + 256) >> 10); }

// a pull's slip: a direction and a share of the Register reach
static void slip(int32_t l) {
  const int32_t a = rndi(1024), m = 160 + rndi(96);
  UX[l] = (SN[(a + 256) & 1023] * m) >> 14;
  UY[l] = (SN[a & 1023] * m) >> 14;
  JX[l] = 0;
  JY[l] = 0;
}

static void startScreen() {
  const int32_t l = cur;
  ph = PH_LOWER;
  pt = 0;
  starts++;
  slip(l);
  // now and then a sheet slips badly under the screen, never the first of the day
  if (rndi(100) < 4 && sheets > 0) {
    JX[l] = rnds(8);
    JY[l] = rnds(10);
    if (JX[l] * JX[l] + JY[l] * JY[l] < 25) JY[l] = JY[l] < 0 ? -7 : 7;
    spoil = 1;
  }
}

static void tick() {
  now++;
  pt++;
  sa = (sa + SUN_A) & 67108863;
  sb = (sb + SUN_B) & 67108863;
  sc = (sc + SUN_C) & 67108863;
  const int32_t l = cur;
  if (ph == PH_SWAP) {
    // the next sheet comes from the rack with its first colour on: its stencil is read in as it slides
    if (GEN[0] < H) build(0, 2);
    if (pt >= SWAP) {
      stock = nstock;
      if (GEN[0] < H) build(0, H);
      printed = 1;
      cur = 1;
      spoil = 0;
      sheets++;
      startScreen();
    }
  } else if (ph == PH_LOWER) {
    // the stencil is built row by row as the frame comes down over the sheet
    if (GEN[l] < H) build(l, 6);
    if (pt >= P_LOWER) {
      if (GEN[l] < H) build(l, H);
      ph = PH_FLOOD;
      pt = 0;
    }
  } else if (ph == PH_FLOOD) {
    if (pt >= P_FLOOD) {
      ph = PH_WAIT;
      pt = 0;
    }
  } else if (ph == PH_WAIT) {
    if (pt >= P_WAIT) {
      ph = PH_PULL;
      pt = 0;
    }
  } else if (ph == PH_PULL) {
    if (pt >= P_PULL) {
      // the ink on the screen runs down, and a low screen starves at the end of the stroke
      RO[l] = LVL[l] < 90 ? 90 - LVL[l] : 0;
      LVL[l] -= 20 + rndi(24);
      if (LVL[l] < 60) LVL[l] = 200 + rndi(56);
      TP[l] = now;
      printed = l + 1;
      ph = PH_LIFT;
      pt = 0;
    }
  } else if (ph == PH_LIFT) {
    if (pt >= P_LIFT) {
      ph = PH_PAUSE;
      pt = 0;
    }
  } else if (ph == PH_PAUSE) {
    if (pt >= P_PAUSE) {
      if (spoil || printed >= nScreens() || printed >= NL) {
        ph = PH_HOLD;
        pt = 0;
        hold = spoil ? 40 : 300 + rndi(240);
      } else {
        cur = printed;
        startScreen();
      }
    }
  } else if (ph == PH_HOLD) {
    // the Screens knob can ask for more while the sheet waits
    if (!spoil && printed < nScreens() && printed < NL && pt > 20) {
      cur = printed;
      startScreen();
    } else if (pt >= hold) {
      // the print goes up to the rack and the next sheet comes down: the screens are recut for it
      // now, and the print leaving is drawn from its last composition
      ph = PH_SWAP;
      pt = 0;
      nstock = nextStock();
      nextSheet(nstock >= DEEP);
      slip(0);
      TP[0] = now - 200;
    }
  }
}

void setup() { tables(); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &stencilK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &screensK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &registerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pressureK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(stencilK, -256, 256);
  k2 = knob256(screensK, 0, 1024);
  k3 = knob256(registerK, -256, 256);
  k4 = knob256(pressureK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    sa = rndi(1024) << 16;
    sb = rndi(1024) << 16;
    sc = rndi(1024) << 16;
    shuffleStocks();
    stock = nextStock();
    motif = rndi(6);
    // the ink in each screen's well, which runs down pull by pull until the printer tops it up
    for (int32_t l = 0; l < NL; l++) LVL[l] = 160 + rndi(96);
    newDesign(stock >= DEEP);
    slip(0);
    build(0, H);
    TP[0] = now - 200;
    printed = 1;
    cur = 1;
    startScreen();
    // the panel opens halfway down the first sheet's last stroke: the blade finishes, the screen
    // lifts off the new colour, and the print lies there wet
    for (int32_t t = 0; t < 2400; t++) {
      tick();
      if (ph == PH_HOLD || (ph == PH_PULL && cur + 1 >= nScreens() && pt >= (P_PULL >> 1))) break;
    }
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- drawing ----
// whether screen l puts ink at (x, y), the stencil's knobs applied: 0 none, 1 ink, 2 pooled ink
static int32_t inked(int32_t l, int32_t x, int32_t y) {
  const int32_t xs = x - OX[l], ys = y - OY[l];
  if (xs < 0 || xs >= W || ys < 0 || ys >= GEN[l]) return 0;
  if (PINX[l] >= 0 && xs >= PINX[l] && xs < PINX[l] + 2 && ys >= PINY[l] && ys < PINY[l] + 2) return 1;
  int32_t q = Q[l * W * H + ys * W + xs];
  if (q + 110 < THR) return 0;
  const int32_t hx = (xs >> 1) + NX[l], hy = (ys >> 1) + NY[l];
  const int32_t ni = (hy & 63) * HW + (hx & 31);
  if (BR) q += ((BN[ni] - 128) * BR) >> 8;
  if (q < THR) return 0;
  const int32_t t = T[l * HW * HH + (ys >> 1) * HW + (xs >> 1)];
  // halftone: a dot whose area is the tone
  if (HT) {
    const int32_t tt = 255 - (((255 - t) * HT) >> 8);
    if (tt < 215) {
      const int32_t a = ANG[ANGI[l] * 2], b = ANG[ANGI[l] * 2 + 1];
      const int32_t px = xs * 16 + 8, py = ys * 16 + 8, M = PERIOD << 8;
      int32_t u = (px * a + py * b + PU[l]) % M, v = (py * a - px * b + PV[l]) % M;
      if (u < 0) u += M;
      if (v < 0) v += M;
      const int32_t fu = (u >> 8) - (PERIOD >> 1), fv = (v >> 8) - (PERIOD >> 1);
      const int32_t r2 = ((tt * (tt + 255) * 25) >> 9) + GAIN;
      if (fu * fu + fv * fv >= r2) return 0;
    }
  }
  // dry brush: the fainter the tone, the more the streaks break
  if (DRY) {
    const int32_t d = ((255 - t) * DRY) >> 8;
    if (STK[ni] < d + (DRY >> 1)) return 0;
  }
  // a starved pull skips the mesh, worse toward the end of the stroke when the ink ran low
  const int32_t sv = STARVE + ((RO[l] * (ys - SY0)) >> 7);
  if (sv > 0 && SKIP[ni] < sv) return 0;
  return q < THR + POOL ? 2 : 1;
}

// lay screen l's ink at column x over the colour in C3
static void lay(int32_t l, int32_t x, int32_t how, int32_t opf) {
  const int32_t o = l * W + x;
  const int32_t ir = IR[o], ig = IG[o], ib = IB[o];
  int32_t op = OP[l];
  if (op < opf) op = opf;
  for (int32_t c = 0; c < 3; c++) {
    const int32_t k = c == 0 ? ir : c == 1 ? ig : ib;
    const int32_t cu = C3[c];
    const int32_t mul = (cu * k) >> 8;
    int32_t tgt = mul + (((k - mul) * op) >> 8);
    if (how == 2) tgt = (tgt * (256 - POOL)) >> 8;
    C3[c] = cu + (((tgt - cu) * COV) >> 8);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // Stencil: halftone weight peaks at the opening, the brush grows to 1
  HT = 256 - (k1 < 0 ? -k1 : k1);
  BR = k1 > 0 ? (k1 * 360) >> 8 : 0;
  DRY = k1 > 0 ? (k1 * 190) >> 8 : 0;
  // Pressure
  THR = 128 - ((k4 * 72) >> 8);
  GAIN = (k4 * 9) >> 1;
  STARVE = k4 < 0 ? (-k4 * 110) >> 8 : 0;
  COV = k4 < 0 ? 236 + ((k4 * 60) >> 8) : 236 + ((k4 * 20) >> 8);
  POOL = k4 > 0 ? (k4 * 64) >> 8 : 0;
  // Register: up to nine LEDs, growing with the square of the knob
  const int32_t rr = k3 + 256, reach = (rr * rr * 9) >> 10;
  const int32_t vis = printed;
  for (int32_t l = 0; l < NL; l++) {
    OX[l] = ((UX[l] * reach) >> 16) + JX[l];
    OY[l] = ((UY[l] * reach) >> 16) + JY[l];
    OP[l] = INK[l * 4 + 3];
    const int32_t r = INK[l * 4], g = INK[l * 4 + 1], b = INK[l * 4 + 2];
    const int32_t fw = FNT[l];
    for (int32_t x = 0; x < W; x++) {
      int32_t tr = r, tg = g, tb = b;
      if (fw) {
        int32_t f = ((x * 16 + 8 - FMID[l]) * 256) / fw + 128;
        f = f < 0 ? 0 : f > 256 ? 256 : f;
        tr = r + (((INKB[l * 3] - r) * f) >> 8);
        tg = g + (((INKB[l * 3 + 1] - g) * f) >> 8);
        tb = b + (((INKB[l * 3 + 2] - b) * f) >> 8);
      }
      IR[l * W + x] = (int16_t)tr;
      IG[l * W + x] = (int16_t)tg;
      IB[l * W + x] = (int16_t)tb;
    }
  }
  // where the sheets are: sliding up during a swap
  int32_t off = 0, noff = 9999;
  if (ph == PH_SWAP) {
    const int32_t e = EASE[(pt * 4096) / SWAP];
    off = -((e * 132) >> 12);
    noff = off + 132;
  }
  const int32_t* st = STOCKS[stock];
  const int32_t* ns = STOCKS[nstock];
  const int32_t opf = st[3];
  // the finished layers, composed again only when one is added, the sheet changes or a knob turns;
  // while the print leaves for the rack it keeps its last composition
  if (ph != PH_SWAP) {
    if (ckey[0] != k1 || ckey[1] != k3 || ckey[2] != k4 || ckey[3] != vis || ckey[4] != sheets) {
      ckey[0] = k1;
      ckey[1] = k3;
      ckey[2] = k4;
      ckey[3] = vis;
      ckey[4] = sheets;
      for (int32_t y = SY0; y < SY1; y++)
        for (int32_t x = SX0; x < SX1; x++) {
          C3[0] = st[0];
          C3[1] = st[1];
          C3[2] = st[2];
          int32_t top = 0;
          for (int32_t l = 0; l < vis; l++) {
            const int32_t how = inked(l, x, y);
            if (how) lay(l, x, how, opf);
            top = how;
          }
          const int32_t i = y * W + x;
          CR[i] = (uint8_t)C3[0];
          CG[i] = (uint8_t)C3[1];
          CB[i] = (uint8_t)C3[2];
          CF[i] = (uint8_t)((CF[i] & 12) | top);
        }
    }
  }
  // the screen over the sheet: rows covered, and the blade
  int32_t covTop = 0, covBot = -1, blade = -999, flood = -999, phase = 0;
  if (ph == PH_LOWER) {
    covBot = ((EASE[(pt * 4096) / P_LOWER] * 136) >> 12) - 4;
    phase = 1;
  } else if (ph == PH_FLOOD) {
    covBot = H;
    flood = H * 16 + 32 - ((EASE[(pt * 4096) / P_FLOOD] * (H * 16 + 64)) >> 12);
    phase = 2;
  } else if (ph == PH_WAIT) {
    covBot = H;
    phase = 3;
  } else if (ph == PH_PULL) {
    covBot = H;
    blade = ((EASE[(pt * 4096) / P_PULL] * (H * 16 + 96)) >> 12) - 48;
    phase = 4;
  } else if (ph == PH_LIFT) {
    covBot = H - ((EASE[(pt * 4096) / P_LIFT] * 136) >> 12);
    phase = 5;
  }
  // the current screen's open mesh, worked out again while its stencil is read in or a knob turns
  if (phase) {
    if (mkey[0] != k1 || mkey[1] != k3 || mkey[2] != k4 || mkey[3] != cur || mkey[4] != GEN[cur] || mkey[5] != starts) {
      mkey[0] = k1;
      mkey[1] = k3;
      mkey[2] = k4;
      mkey[3] = cur;
      mkey[4] = GEN[cur];
      mkey[5] = starts;
      for (int32_t y = SY0; y < SY1; y++)
        for (int32_t x = SX0; x < SX1; x++) {
          const int32_t i = y * W + x;
          CF[i] = (uint8_t)((CF[i] & 3) | (inked(cur, x, y) << 2));
        }
    }
  }
  // wet ink's shine
  const int32_t lastL = vis - 1;
  int32_t wet = 0;
  if (lastL >= 0 && ph != PH_SWAP) {
    const int32_t age = now - TP[lastL];
    wet = age < 200 ? 200 - age : 0;
  }
  // the sun: where its patch is and how bright, a cloud across it now and then
  const int32_t scx = 512 + ((470 * sinQ(sa)) >> 14), scy = 1024 + ((900 * sinQ(sb)) >> 14);
  const int32_t sI = 150 + ((106 * (sinQ(sc) + 16384)) >> 15);
  const int32_t* emu = EMU[EMUI[cur]];
  const int32_t lr = INK[cur * 4], lg = INK[cur * 4 + 1], lb = INK[cur * 4 + 2];
  for (int32_t y = 0; y < H; y++) {
    const int32_t ly = LY[y];
    // which sheet this row shows, and where on it
    int32_t sy = y - off, sheet = 0;
    if (sy >= SY1 + 2) {
      sy = y - noff;
      sheet = 1;
    }
    const bool onSheet = sy >= SY0 && sy < SY1;
    const bool covered = phase && y >= covTop && y < covBot;
    for (int32_t x = 0; x < W; x++) {
      int32_t r, g, b;
      const bool onX = x >= SX0 && x < SX1;
      int32_t topHow = 0;
      if (onSheet && onX) {
        if (sheet == 0) {
          const int32_t i = sy * W + x;
          r = CR[i];
          g = CG[i];
          b = CB[i];
          topHow = CF[i] & 3;
        } else {
          // the sheet coming down from the rack, its first colour on
          C3[0] = ns[0];
          C3[1] = ns[1];
          C3[2] = ns[2];
          const int32_t how = inked(0, x, sy);
          if (how) lay(0, x, how, ns[3]);
          r = C3[0];
          g = C3[1];
          b = C3[2];
        }
      } else {
        // the bed, darker at the sheet's lower and right edge, and its tabs of tape
        r = 40;
        g = 42;
        b = 44;
        if (sheet == 0 && ((sy == SY1 && onX) || (x == SX1 && onSheet)) && ph != PH_SWAP) {
          r = 14;
          g = 14;
          b = 16;
        }
        if ((x < 2 && ((y >= 28 && y < 34) || (y >= 92 && y < 98))) || (y >= 124 && y < 126 && x >= 28 && x < 36)) {
          r = 92;
          g = 88;
          b = 74;
        }
      }
      // the screen over it
      if (covered) {
        const int32_t open = onSheet && onX ? CF[sy * W + x] >> 2 : 0;
        const int32_t yq = y * 16 + 8;
        if (open) {
          int32_t state = 0;  // 0 dry mesh, 1 ink in the mesh, 2 printed
          if (phase == 2)
            state = yq > flood ? 1 : 0;
          else if (phase == 3)
            state = 1;
          else if (phase == 4)
            state = yq < blade ? 2 : 1;
          else if (phase == 5)
            state = 3;
          if (state == 2) {
            C3[0] = r;
            C3[1] = g;
            C3[2] = b;
            lay(cur, x, open, opf);
            r = (C3[0] * 225) >> 8;
            g = (C3[1] * 225) >> 8;
            b = (C3[2] * 225) >> 8;
          } else if (state == 1) {
            r = (r * 118 + IR[cur * W + x] * 92) >> 8;
            g = (g * 118 + IG[cur * W + x] * 92) >> 8;
            b = (b * 118 + IB[cur * W + x] * 92) >> 8;
          } else {
            r = (r * 225) >> 8;
            g = (g * 225) >> 8;
            b = (b * 225) >> 8;
          }
        } else {
          // the emulsion is a coloured film: the print shows through it in its colour, and it
          // catches light of its own, which is what shows of it over a deep sheet
          const int32_t ef = 56 + (opf >> 1);
          r = ((r * (64 + emu[0])) >> 8) + ((emu[0] * ef) >> 8);
          g = ((g * (64 + emu[1])) >> 8) + ((emu[1] * ef) >> 8);
          b = ((b * (64 + emu[2])) >> 8) + ((emu[2] * ef) >> 8);
        }
        // the frame's edge as it comes down or lifts
        if ((phase == 1 || phase == 5) && y == covBot - 1) {
          r = (r * 150) >> 8;
          g = (g * 150) >> 8;
          b = (b * 150) >> 8;
        }
      } else if (topHow && wet) {
        // fresh ink shines, with the lamp's reflection in a band across it
        const int32_t sh = (wet * (40 + GLOSS[x * 2 + y])) >> 8;
        r += ((255 - r) * sh) >> 9;
        g += ((255 - g) * sh) >> 9;
        b += ((255 - b) * sh) >> 9;
      }
      // the flood bar and the squeegee
      if (phase == 2) {
        const int32_t d = y * 16 + 8 - flood;
        if (d >= -8 && d < 8) {
          r = 120;
          g = 124;
          b = 130;
        } else if (d >= -40 && d < -8) {
          r = (r * 80 + lr * 150) >> 8;
          g = (g * 80 + lg * 150) >> 8;
          b = (b * 80 + lb * 150) >> 8;
        }
      } else if (phase == 4) {
        const int32_t d = y * 16 + 8 - blade;
        if (d >= -24 && d < 0) {
          r = 34;
          g = 34;
          b = 40;
        } else if (d >= -40 && d < -24) {
          r = (r * 110) >> 8;
          g = (g * 110) >> 8;
          b = (b * 110) >> 8;
        } else if (d >= 0 && d < 16) {
          r = lr + ((255 - lr) >> 2);
          g = lg + ((255 - lg) >> 2);
          b = lb + ((255 - lb) >> 2);
        } else if (d >= 16 && d < 40) {
          r = (lr * 200) >> 8;
          g = (lg * 200) >> 8;
          b = (lb * 200) >> 8;
        }
      }
      const int32_t lx = LX[x];
      r = (r * lx * ly) >> 16;
      g = (g * lx * ly) >> 16;
      b = (b * lx * ly) >> 16;
      // the window's patch of sun, the rest of the bed in the room's shade
      const int32_t pv = y * 16 + 8 - scy;
      const int32_t pu = x * 16 + 8 - scx - ((pv * SUN_SHEAR) >> 8);
      const int32_t au = pu < 0 ? -pu : pu, av = pv < 0 ? -pv : pv;
      int32_t inn = 0;
      if (au < SUN_W && av < SUN_H) {
        int32_t eu = ((SUN_W - au) * 256) / SUN_EDGE, ev = ((SUN_H - av) * 256) / SUN_EDGE;
        if (eu > 256) eu = 256;
        if (ev > 256) ev = 256;
        inn = (((eu * ev) >> 8) * sI) >> 8;
      }
      // in the sun the colours warm and even black paper greys a little
      r = (r * (190 + ((80 * inn) >> 8))) >> 8;
      g = (g * (190 + ((70 * inn) >> 8))) >> 8;
      b = (b * (190 + ((46 * inn) >> 8))) >> 8;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      r += ((255 - r) * inn * 56) >> 16;
      g += ((255 - g) * inn * 50) >> 16;
      b += ((255 - b) * inn * 40) >> 16;
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r), (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g),
                         (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b));
    }
  }
  PFCanvas::present();
}

}  // namespace HandPull
