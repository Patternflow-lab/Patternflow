// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Reflow
// Author:  patternflow-lab
// Lineage: original, pattern round 579
// Twin:    incoming/pattern-study/patterns/reflow.js (the JavaScript is the source of truth)
//
// The device's copy of Reflow, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps from
// integers, the way the JavaScript does. A tick moves the belt, lays a new board
// into a ring of 256 rows when the old one has scrolled past, and walks the
// parts on the panel: each pad's temperature follows the air in one multiply,
// and a part pulled by molten solder is a damped spring in three axes. The
// smoke is 16 by 32 cells stepped once a tick, and the board's browning one add
// a row. A frame paints the board from the ring row by row with the oven's
// light, then each part's pads, its shadow and its body in its own small box:
// the body is rotated by two sine reads and drawn with a soft edge, the solder
// as a rounded square found from two multiplies a LED. The smoke is laid over
// the lot from its cells, two lines blended a LED. The ring and the frame are
// 40 KB from PFMem in setup(). No libm call runs after setup() and nothing is
// allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Reflow {
const char* NAME = "Reflow";
const char* const KNOB_LABELS[4] = {"Ramp", "Parts", "Belt", "Flux"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = 64;
constexpr int32_t H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t RING = 256;
constexpr int32_t BELT = 13;
constexpr int32_t WARM = (H + 40) << 8;
constexpr int32_t MAXP = 96;
constexpr int32_t MAXJ = 8;
constexpr int32_t TL = 217 * 16;
constexpr int32_t SETS = TL - 48;
constexpr int32_t X0 = 3, X1 = 60;
constexpr int32_t SCL[5] = {344, 296, 256, 216, 184};
constexpr int32_t DEN[5] = {9, 13, 19, 27, 38};
constexpr int32_t MIX[5][6] = {
    {3, 3, 2, 3, 3, 2},
    {4, 4, 2, 2, 2, 2},
    {6, 5, 2, 2, 1, 1},
    {7, 6, 2, 1, 1, 1},
    {8, 7, 2, 1, 0, 1},
};
constexpr int32_t BHL[6] = {80, 80, 46, 78, 100, 80};
constexpr int32_t BHW[6] = {40, 40, 26, 56, 100, 80};
constexpr int32_t CAP[6] = {26, 30, 0, 0, 0, 0};
constexpr int32_t NJ[6] = {2, 2, 3, 8, 2, 4};
constexpr int32_t RU[6] = {80, 80, 46, 78, 120, 92};
constexpr int32_t RV[6] = {40, 40, 50, 84, 100, 80};
constexpr int32_t KJ[6] = {30, 28, 26, 18, 12, 16};
// pads: u, v, hu, hv, lead u, lead v, lead hu, lead hv
constexpr int16_t PAD[6][8][8] = {
    {{-90, 0, 26, 46, 0, 0, 0, 0}, {90, 0, 26, 46, 0, 0, 0, 0}},
    {{-90, 0, 26, 46, 0, 0, 0, 0}, {90, 0, 26, 46, 0, 0, 0, 0}},
    {{-30, 46, 14, 18, -30, 38, 8, 12}, {30, 46, 14, 18, 30, 38, 8, 12}, {0, -46, 14, 18, 0, -38, 8, 12}},
    {
        {-54, 84, 13, 22, -54, 70, 8, 14},
        {-18, 84, 13, 22, -18, 70, 8, 14},
        {18, 84, 13, 22, 18, 70, 8, 14},
        {54, 84, 13, 22, 54, 70, 8, 14},
        {-54, -84, 13, 22, -54, -70, 8, 14},
        {-18, -84, 13, 22, -18, -70, 8, 14},
        {18, -84, 13, 22, 18, -70, 8, 14},
        {54, -84, 13, 22, 54, -70, 8, 14},
    },
    {{-112, 0, 30, 34, -106, 0, 14, 14}, {112, 0, 30, 34, 106, 0, 14, 14}},
    {{-90, -48, 18, 20, -84, -48, 8, 10}, {90, -48, 18, 20, 84, -48, 8, 10}, {-90, 48, 18, 20, -84, 48, 8, 10}, {90, 48, 18, 20, 84, 48, 8, 10}},
};
constexpr int32_t MASK[5][6] = {
    {22, 92, 46, 40, 128, 62},
    {22, 22, 26, 36, 38, 44},
    {18, 44, 118, 34, 70, 150},
    {128, 22, 20, 158, 44, 36},
    {66, 26, 98, 92, 48, 128},
};
constexpr int32_t MASKW[5] = {9, 5, 3, 2, 2};
constexpr int32_t FW = 16, FH = 32;
constexpr int32_t FCAP = 1 << 22;
constexpr int32_t FTH = 4 << 13;
constexpr int32_t SCORCH = 240 * 16;
constexpr int32_t NROD = 13, ROD0 = 4;
constexpr int32_t RW[6] = {256, 200, 96, 30, 8, 0};
constexpr int32_t FIN[2][3] = {{196, 160, 92}, {184, 184, 190}};
constexpr int32_t INV[9] = {0, 256, 128, 85, 64, 51, 43, 37, 32};
constexpr int32_t GY[8] = {127, 96, 64, 52, 40, 30, 16, 0};
constexpr int32_t GT[8] = {192, 200, 206, 214, 238, 236, 150, 70};
constexpr int32_t SY[8] = {127, 110, 96, 84, 72, 62, 40, 0};
constexpr int32_t ST[8] = {168, 182, 190, 230, 262, 250, 160, 70};
constexpr int32_t GLOSS[12] = {0, 256, 256, 200, 230, 120, 60, 60, 150, 60, 200, 0};

// knobs, opening where the Lab opens them
float rampK = 0.0f;
float partsK = 2.0f;
float beltK = 0.0f;
float fluxK = 0.06f;

static int16_t SN[4096];
static uint8_t* RINGB = nullptr;  // the board, a ring of rows, from PFMem
static uint8_t* FB = nullptr;     // the frame, from PFMem
static uint8_t RB[RING];
static int32_t DZ[RING];
static int32_t OV[H], LR[H], LG[H], LB[H], AR[H], AG[H], AB[H];
static int32_t RG[NROD];
static int32_t FM[FW * FH];
static uint8_t LIVE[FW * FH];
static uint8_t LROW[FH];
static uint16_t RM[RING];  // the codes each ring row holds, as bits

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t sc = 0, genR = 0, b0 = 0, b1 = 0, ni = 2, rv = 0, bv = 0, belt = BELT, fv = 0;

static uint8_t pOn[MAXP], pTy[MAXP], pSt[MAXP];
static int32_t pX[MAXP], pY[MAXP], pA[MAXP], pVX[MAXP], pVY[MAXP], pVA[MAXP];
static int32_t pTX[MAXP], pTY[MAXP], pTA[MAXP];
static int16_t pPS[MAXP], pLag[MAXP], pLf[MAXP], pOX[MAXP], pOY[MAXP];
static int8_t pPiv[MAXP];
static uint16_t pPr[MAXP];
static int16_t jT[MAXP * MAXJ], jW[MAXP * MAXJ];
static uint8_t jK[MAXP * MAXJ], jM[MAXP * MAXJ];
static int32_t jR[MAXP * MAXJ];
static int32_t kx0[48], kx1[48], ky0[48], ky1[48];
static int32_t px0[3], px1[3], py0[3], py1[3];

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

static inline int32_t hash(int32_t x, int32_t y, int32_t t) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)t * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int32_t)((h ^ (h >> 16)) & 255u);
}

static inline void blend(int32_t o, int32_t r, int32_t g, int32_t b, int32_t k) {
  FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * k) >> 8));
  FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * k) >> 8));
  FB[o + 2] = (uint8_t)(FB[o + 2] + (((b - FB[o + 2]) * k) >> 8));
}

static inline int32_t lit(int32_t v, int32_t l) {
  const int32_t c = (v * l) >> 8;
  return c > 255 ? 255 : c;
}

// ---- the oven ----

static void oven() {
  const int32_t u = rv + 256;
  int32_t py[8], pt[8];
  for (int32_t i = 0; i < 8; i++) {
    py[i] = GY[i] + (((SY[i] - GY[i]) * u) >> 9);
    pt[i] = (GT[i] << 4) + ((((ST[i] - GT[i]) << 4) * u) >> 9);
  }
  int32_t k = 0;
  for (int32_t y = H - 1; y >= 0; y--) {
    while (k < 6 && y < py[k + 1]) k++;
    const int32_t y0 = py[k], y1 = py[k + 1];
    const int32_t d = y0 - y1;
    const int32_t f = d > 0 ? ((y0 - y) << 8) / d : 256;
    OV[y] = pt[k] + (((pt[k + 1] - pt[k]) * f) >> 8);
    int32_t h = ((OV[y] - 120 * 16) << 8) / (150 * 16);
    if (h < 0) h = 0;
    if (h > 256) h = 256;
    int32_t g = (OV[y] - 200 * 16) * 2;
    if (g < 0) g = 0;
    g >>= 4;
    LR[y] = 150 + ((h * 108) >> 8) + g;
    LG[y] = 168 + ((h * 12) >> 8) + (g >> 1);
    LB[y] = 190 - ((h * 102) >> 8);
  }
  for (int32_t i = 0; i < NROD; i++) {
    int32_t g = (OV[ROD0 + i * 10] - 2800) / 9;
    if (g < 0) g = 0;
    if (g > 150) g = 150;
    RG[i] = g;
  }
}

// ---- the boards ----

static int32_t pickMask() {
  int32_t r = rndi(21);
  for (int32_t i = 0; i < 5; i++) {
    if (r < MASKW[i]) return i;
    r -= MASKW[i];
  }
  return 0;
}

static inline void put(int32_t x, int32_t R, uint8_t code) {
  if (x < 0 || x >= W) return;
  RINGB[(R & (RING - 1)) * W + x] = code;
  RM[R & (RING - 1)] |= (uint16_t)(1u << code);
}

static void box(int32_t x0, int32_t x1, int32_t r0, int32_t r1, uint8_t code, uint8_t over) {
  if (x0 < X0 + 1) x0 = X0 + 1;
  if (x1 > X1 - 1) x1 = X1 - 1;
  for (int32_t r = r0; r <= r1; r++) {
    const int32_t o = (r & (RING - 1)) * W;
    for (int32_t x = x0; x <= x1; x++)
      if (RINGB[o + x] < over) RINGB[o + x] = code;
    RM[r & (RING - 1)] |= (uint16_t)(1u << code);
  }
}

static void via(int32_t cx, int32_t R) {
  for (int32_t dy = -2; dy <= 1; dy++)
    for (int32_t dx = -2; dx <= 1; dx++) {
      const int32_t ex = dx < 0 ? -dx - 1 : dx, ey = dy < 0 ? -dy - 1 : dy;
      if (ex + ey > 1 && ex == 1 && ey == 1) continue;
      if (cx + dx <= X0 || cx + dx >= X1) continue;
      put(cx + dx, R + dy, ex == 0 && ey == 0 ? 5 : 4);
    }
}

// a part set down on its pads, a little off
static void part(int32_t p, int32_t ty, int32_t o, int32_t cx, int32_t cy, int32_t s, int32_t bx, int32_t by) {
  pOn[p] = 1;
  pTy[p] = (uint8_t)ty;
  pSt[p] = 0;
  pPS[p] = (int16_t)s;
  pTX[p] = cx;
  pTY[p] = cy;
  pTA[p] = o * 16384;
  pPr[p] = (uint16_t)(rnd() & 0xffff);
  pOX[p] = (int16_t)bx;
  pOY[p] = (int16_t)by;
  const bool big = rndi(100) < 12;
  const int32_t sp = big ? 520 : 300, sa = big ? 4400 : 2400;
  pX[p] = cx + rndi(2 * sp + 1) - sp;
  pY[p] = cy + rndi(2 * sp + 1) - sp;
  pA[p] = pTA[p] + rndi(2 * sa + 1) - sa;
  pVX[p] = pVY[p] = pVA[p] = 0;
  pLag[p] = 0;
  pLf[p] = 0;
  pPiv[p] = 0;
  const int32_t c = o ? 0 : 1, sn = o ? 1 : 0;
  for (int32_t j = 0; j < MAXJ; j++) {
    const int32_t q = p * MAXJ + j;
    jM[q] = 0;
    jW[q] = 0;
    jT[q] = 0;
    jK[q] = 0;
    jR[q] = 0;
    if (j >= NJ[ty]) continue;
    const int16_t* pd = PAD[ty][j];
    const int32_t pu = (pd[0] * s) >> 4, pv = (pd[1] * s) >> 4;
    const int32_t hu = (pd[2] * s) >> 4, hv = (pd[3] * s) >> 4;
    const int32_t pcx = cx + pu * c - pv * sn, pcy = cy + pu * sn + pv * c;
    const int32_t hx = o ? hv : hu, hy = o ? hu : hv;
    const int32_t x0 = (pcx - hx + 128) >> 8, x1 = (pcx + hx - 129) >> 8;
    const int32_t r0 = (pcy - hy + 128) >> 8, r1 = (pcy + hy - 129) >> 8;
    int32_t pour = 0;
    for (int32_t i = 0; i < 3; i++)
      if (px1[i] > px0[i] && (pcx >> 8) >= px0[i] && (pcx >> 8) <= px1[i] && (pcy >> 8) >= py0[i] && (pcy >> 8) <= py1[i]) pour = 1;
    if (!pour && ty != 3) {
      const int32_t dir = ty == 2 ? 1 : 0;
      int32_t sg = (dir ? pv : pu) < 0 ? -1 : 1;
      if (dir && o) sg = -sg;
      const int32_t len = 3 + rndi(5);
      const int32_t ax = dir ? (o ? 1 : 0) : o ? 0 : 1;
      const int32_t ex0 = pcx >> 8, ey0 = pcy >> 8;
      for (int32_t k = 0; k < len + 3; k++) {
        const int32_t tx = ax ? ex0 + sg * k : ex0, tr = ax ? ey0 : ey0 + sg * k;
        if (tx <= X0 + 1 || tx >= X1 - 1 || tr <= b0 || tr >= b1 - 2) break;
        box(tx, tx + (ax ? 0 : 1), tr, tr + (ax ? 1 : 0), 2, 2);
      }
      const int32_t vx = ax ? ex0 + sg * (len + 3) : ex0, vr = ax ? ey0 : ey0 + sg * (len + 3);
      if (vx > X0 + 2 && vx < X1 - 2 && vr >= b0 + 3 && vr <= b1 - 3 && (rnd() & 3) == 0) via(vx, vr);
    }
    for (int32_t r = r0; r <= r1; r++)
      for (int32_t x = x0; x <= x1; x++)
        if (x > X0 && x < X1) put(x, r, 3);
    jK[q] = (uint8_t)(pour ? (KJ[ty] * 190) >> 8 : KJ[ty]);
    jT[q] = (int16_t)(150 * 16 + rndi(160));
    jR[q] = (int32_t)(rnd() & 0xffffff);
  }
}

static void genBoard() {
  const int32_t R = genR;
  const int32_t gap = 10 + rndi(12);
  const int32_t L = 62 + rndi(44);
  const int32_t m = pickMask();
  const int32_t fin = rndi(10) < 7 ? 0 : 1;
  const int32_t style = 1 + m + fin * 8;
  for (int32_t r = R; r < R + gap + L; r++) {
    const int32_t rr = r & (RING - 1);
    const bool board = r >= R + gap;
    RB[rr] = (uint8_t)(board ? style : 0);
    DZ[rr] = 0;
    RM[rr] = board ? 0x142 : 0x101;
    const int32_t o = rr * W;
    for (int32_t x = 0; x < W; x++) {
      uint8_t c = 0;
      if (x < X0 || x > X1) c = 8;
      else if (board) c = x == X0 || x == X1 || r == R + gap || r == R + gap + L - 1 ? 6 : 1;
      RINGB[o + x] = c;
    }
  }
  const int32_t B0 = R + gap, B1 = B0 + L;
  b0 = B0;
  b1 = B1;
  const int32_t np = rndi(3);
  for (int32_t i = 0; i < 3; i++) px0[i] = px1[i] = py0[i] = py1[i] = 0;
  for (int32_t i = 0; i < np; i++) {
    const int32_t w = 12 + rndi(26), h = 10 + rndi(22);
    const int32_t x0 = X0 + 2 + rndi(X1 - X0 - 3 - w > 1 ? X1 - X0 - 3 - w : 1);
    const int32_t r0 = B0 + 3 + rndi(L - 6 - h > 1 ? L - 6 - h : 1);
    px0[i] = x0;
    px1[i] = x0 + w;
    py0[i] = r0;
    py1[i] = r0 + h;
    box(x0, x0 + w, r0, r0 + h, 2, 2);
  }
  const int32_t nt = 2 + rndi(4);
  for (int32_t i = 0; i < nt; i++) {
    const int32_t x = X0 + 3 + rndi(X1 - X0 - 6);
    const int32_t r0 = B0 + 2 + rndi(L >> 1), r1 = r0 + 8 + rndi(L >> 1);
    box(x, x + 1, r0, r1 < B1 - 3 ? r1 : B1 - 3, 2, 2);
    via(x + 1, r0);
  }
  const int32_t cr = rndi(4);
  for (int32_t i = 0; i < 2; i++) {
    const int32_t c = (cr + i * 2) & 3;
    const int32_t hx = (c & 1) ? X1 - 5 : X0 + 5, hr = (c & 2) ? B1 - 6 : B0 + 5;
    for (int32_t dy = -3; dy <= 3; dy++)
      for (int32_t dx = -3; dx <= 3; dx++) {
        const int32_t d = dx * dx + dy * dy;
        if (d <= 10) put(hx + dx, hr + dy, d <= 4 ? 11 : 10);
      }
  }
  for (int32_t i = 0; i < 2; i++) {
    int32_t fx, fr;
    if (i) {
      fx = X1 - 9 - rndi(6);
      fr = B0 + 4 + rndi(4);
    } else {
      fx = X0 + 9 + rndi(6);
      fr = B1 - 5 - rndi(4);
    }
    for (int32_t dy = -2; dy <= 2; dy++)
      for (int32_t dx = -2; dx <= 2; dx++) {
        const int32_t d = dx * dx + dy * dy;
        if (d <= 5) put(fx + dx, fr + dy, d <= 1 ? 3 : 9);
      }
  }
  const int32_t s = SCL[ni];
  const int32_t tries = ((L * DEN[ni]) >> 6) + 2;
  const int32_t* mix = MIX[ni];
  int32_t wsum = 0;
  for (int32_t i = 0; i < 6; i++) wsum += mix[i];
  int32_t nk = 0;
  const int32_t bx = rndi(181) - 90;
  const int32_t by = rndi(181) - 90;
  for (int32_t t = 0; t < tries * 8 && nk < 48; t++) {
    int32_t r = rndi(wsum), ty = 0;
    while (r >= mix[ty]) {
      r -= mix[ty];
      ty++;
    }
    const int32_t o = rndi(2);
    int32_t eu = BHL[ty], ev = BHW[ty];
    for (int32_t j = 0; j < NJ[ty]; j++) {
      const int16_t* pd = PAD[ty][j];
      const int32_t au = (pd[0] < 0 ? -pd[0] : pd[0]) + pd[2], av = (pd[1] < 0 ? -pd[1] : pd[1]) + pd[3];
      if (au > eu) eu = au;
      if (av > ev) ev = av;
    }
    eu = ((eu * s) >> 4) + 256;
    ev = ((ev * s) >> 4) + 256;
    const int32_t ex = o ? ev : eu, ey = o ? eu : ev;
    const int32_t lo = ((X0 + 2) << 8) + ex, hi = ((X1 - 1) << 8) - ex;
    const int32_t top = ((B0 + 3) << 8) + ey, bot = ((B1 - 3) << 8) - ey;
    if (hi <= lo || bot <= top) continue;
    const int32_t cx = (((lo >> 8) + (int32_t)(((rnd() >> 16) * (uint32_t)((hi - lo) >> 8)) >> 16)) << 8) + 128;
    const int32_t cy = (((top >> 8) + (int32_t)(((rnd() >> 16) * (uint32_t)((bot - top) >> 8)) >> 16)) << 8) + 128;
    const int32_t a0 = cx - ex, a1 = cx + ex, b0 = cy - ey, b1 = cy + ey;
    bool hit = false;
    for (int32_t k = 0; k < nk; k++)
      if (a0 < kx1[k] && a1 > kx0[k] && b0 < ky1[k] && b1 > ky0[k]) {
        hit = true;
        break;
      }
    if (hit) continue;
    int32_t p = -1;
    for (int32_t i = 0; i < MAXP; i++)
      if (!pOn[i]) {
        p = i;
        break;
      }
    if (p < 0) break;
    kx0[nk] = a0;
    kx1[nk] = a1;
    ky0[nk] = b0;
    ky1[nk] = b1;
    nk++;
    part(p, ty, o, cx, cy, s, bx, by);
  }
  genR = B1;
}

// ---- a tick ----

static inline int32_t airAt(int32_t ys) {
  if (ys < 0) return OV[0];
  if (ys < H) return OV[ys];
  const int32_t t = OV[H - 1] - ((ys - H + 1) << 3);
  return t < 2000 ? 2000 : t;
}

static void tick() {
  T++;
  sc += belt;
  const int32_t so = sc >> 8;
  while (genR <= so + H + 2) genBoard();
  const int32_t wf = 110 + (((fv + 256) * 146) >> 9);
  const int32_t pull = (22 * wf) >> 8;
  const int32_t reach = fv >= 0 ? 240 + (fv >> 4) : 240 + ((fv * 170) >> 8);
  int32_t tsb = 34 - (rv >> 3) - (fv >> 5);
  if (tsb < 4) tsb = 4;
  const int32_t ff = ((fv + 256) * (fv + 256)) >> 9;
  const int32_t em = (ff * ff * ff) >> 9;
  for (int32_t p = 0; p < MAXP; p++) {
    if (!pOn[p]) continue;
    const int32_t ys = (pY[p] >> 8) - so;
    if (ys < -24) {
      pOn[p] = 0;
      continue;
    }
    const int32_t ty = pTy[p];
    const int32_t nj = NJ[ty];
    int32_t nm = 0, nc = 0, first = -1;
    const int32_t s = pPS[p];
    const int32_t o = pTA[p] ? 1 : 0;
    for (int32_t j = 0; j < nj; j++) {
      const int32_t q = p * MAXJ + j;
      const int16_t* pd = PAD[ty][j];
      const int32_t pu = (pd[0] * s) >> 4, pv = (pd[1] * s) >> 4;
      const int32_t pcy = pTY[p] + ((o ? pu : pv) >> 2);
      const int32_t air = airAt((pcy >> 8) - so);
      int32_t t = jT[q];
      t += ((air - t) * jK[q]) >> 12;
      jT[q] = (int16_t)t;
      if (em && t > 185 * 16 && t < TL + 12 * 16) {
        const int32_t fx = (pTX[p] + (o ? -pv : pu)) >> 10, fy = ((pcy >> 8) - so) >> 2;
        if (fx >= 0 && fx < FW && fy >= 0 && fy < FH) {
          const int32_t i = fy * FW + fx;
          FM[i] = FM[i] + em > FCAP ? FCAP : FM[i] + em;
        }
      }
      const uint8_t m = jM[q];
      if (t >= TL) {
        if (m != 1) jM[q] = 1;
      } else if (m == 1 && t < SETS) jM[q] = 2;
      if (jM[q] == 1) {
        nm++;
        if (first < 0) first = j;
        if (jW[q] < 256) jW[q] += 16;
      } else if (jM[q] == 0) nc++;
    }
    const int32_t st = pSt[p];
    if (st >= 4) continue;
    if (st <= 1 && ty <= 1) {
      if (nm == 1 && nc == 1) {
        pLag[p]++;
        if (pLag[p] > tsb + (pPr[p] & 127)) {
          pSt[p] = 2;
          pPiv[p] = first == 0 ? -1 : 1;
        }
      } else pLag[p] = 0;
    }
    int32_t f = 0;
    if (pSt[p] >= 2) f = pull;
    else if (nm > 0) {
      f = (nm * pull * INV[nj]) >> 8;
      pSt[p] = 1;
    }
    if (pSt[p] == 2) {
      pLf[p] += 4 + (pLf[p] >> 3);
      if (pLf[p] >= 256) {
        pLf[p] = 256;
        pSt[p] = 3;
      }
    }
    if (f > 0) {
      const int32_t gx = pX[p] + (((pTX[p] - pX[p]) * reach) >> 8);
      const int32_t gy = pY[p] + (((pTY[p] - pY[p]) * reach) >> 8);
      const int32_t ga = pA[p] + (((pTA[p] - pA[p]) * reach) >> 8);
      pVX[p] += ((gx - pX[p]) * f) >> 8;
      pVY[p] += ((gy - pY[p]) * f) >> 8;
      pVA[p] += ((ga - pA[p]) * f) >> 8;
      pVX[p] -= (pVX[p] * 40 + 128) >> 8;
      pVY[p] -= (pVY[p] * 40 + 128) >> 8;
      pVA[p] -= (pVA[p] * 40 + 128) >> 8;
      pX[p] += pVX[p];
      pY[p] += pVY[p];
      pA[p] += pVA[p];
    }
    if (pSt[p] >= 1 && nm == 0 && nc == 0) {
      pVX[p] = pVY[p] = pVA[p] = 0;
      if (pSt[p] == 2) pLf[p] = 256;
      pSt[p] = pSt[p] >= 2 ? 5 : 4;
    }
  }
  // the fumes rise, swing in the draught and thin out
  for (int32_t cy = 0; cy < FH && (T & 1) == 0; cy++) {
    const int32_t wd = sinF(T * 13 + cy * 3000) >> 8;
    const int32_t dk = cy < 9 ? 3 + (9 - cy) * 5 : 3;
    const int32_t aw = wd > 0 ? wd : -wd;
    for (int32_t cx = 0; cx < FW; cx++) {
      const int32_t i = cy * FW + cx;
      int32_t v = FM[i];
      const int32_t dn = cy < FH - 1 ? FM[i + FW] : 0;
      const int32_t lf = cx > 0 ? FM[i - 1] : v, rt = cx < FW - 1 ? FM[i + 1] : v;
      v += ((dn - v) * 12) >> 8;
      v += ((lf + rt - 2 * v) * 8) >> 8;
      v += (((wd > 0 ? lf : rt) - v) * aw) >> 8;
      v -= (v * dk) >> 10;
      FM[i] = v;
    }
  }
  // the board browns over the peak
  for (int32_t y = 0; y < H; y++) {
    const int32_t rr = (so + y) & (RING - 1);
    const int32_t h = OV[y] - SCORCH;
    if (h > 0 && RB[rr]) DZ[rr] += h;
  }
}

static void start() {
  for (int32_t p = 0; p < MAXP; p++) pOn[p] = 0;
  for (int32_t r = 0; r < RING; r++) {
    RB[r] = 0;
    DZ[r] = 0;
    RM[r] = 0x101;
    for (int32_t x = 0; x < W; x++) RINGB[r * W + x] = x < X0 || x > X1 ? 8 : 0;
  }
  for (int32_t i = 0; i < FW * FH; i++) FM[i] = 0;
  sc = 0;
  genR = H;
  while (sc < WARM) tick();
}

void setup() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  if (!RINGB) RINGB = (uint8_t*)PFMem::alloc((size_t)RING * W);
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  init = 0;
  accu = 0;
  T = 0;
  sc = 0;
  genR = 0;
  ni = 2;
  rv = 0;
  bv = 0;
  belt = BELT;
  fv = 0;
  for (int32_t p = 0; p < MAXP; p++) pOn[p] = 0;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &rampK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &partsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &beltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &fluxK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!RINGB || !FB) return;
  const int32_t r = knob256(rampK, -256, 256);
  int32_t n = (knob256(partsK, 0, 1024) + 128) >> 8;
  if (n > 4) n = 4;
  bv = knob256(beltK, -256, 256);
  belt = bv < 0 ? BELT + ((bv * 5) >> 8) : BELT + ((bv * 11) >> 8);
  fv = knob256(fluxK, -256, 256);
  if (r != rv || !init) {
    rv = r;
    oven();
  }
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ni = n;
    start();
  }
  if (n != ni) {
    ni = n;
    start();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

static void solder(int32_t cx, int32_t cy, int32_t hx, int32_t hy, int32_t m, int32_t so) {
  const int32_t x0 = (cx - hx) >> 8, x1 = (cx + hx) >> 8, y0 = (cy - hy) >> 8, y1 = (cy + hy) >> 8;
  const int32_t ix = 65536 / hx, iy = 65536 / hy;
  const int32_t dull = 130 + (((fv + 256) * 90) >> 9);
  for (int32_t y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const int32_t dy = (y << 8) + 128 - cy;
    const int32_t nv = (dy * iy) >> 8;
    for (int32_t x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
      const int32_t dx = (x << 8) + 128 - cx;
      const int32_t nu = (dx * ix) >> 8;
      const int32_t au = nu < 0 ? -nu : nu, av = nv < 0 ? -nv : nv;
      const int32_t e = au + av - ((au < av ? au : av) >> 1);
      if (e >= 300) continue;
      const int32_t k = e < 236 ? 256 : ((300 - e) << 2);
      const int32_t su = nu + 70, sv = nv + 80;
      const int32_t d2 = (su * su + sv * sv) >> 8;
      int32_t b = 236 - ((e * e) >> 10);
      if (d2 < 30) b += 90 - d2 * 3;
      if (b < 60) b = 60;
      int32_t r, g, bl;
      if (m == 1) {
        const int32_t sh = hash(x, y + so, T >> 1) >> 4;
        const int32_t v = b + sh - 8;
        r = (v * (LR[y] + 40)) >> 8;
        g = (v * LG[y]) >> 8;
        bl = (v * (LB[y] - 20)) >> 8;
      } else {
        const int32_t v = (b * dull) >> 8;
        r = (v * LR[y]) >> 8;
        g = (v * LG[y]) >> 8;
        bl = ((v + 10) * LB[y]) >> 8;
      }
      const int32_t ga = m == 1 ? 2 : 1;
      r += AR[y] * ga;
      g += AG[y] * ga;
      bl += AB[y] * ga;
      blend((y * W + x) * 3, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl < 0 ? 0 : bl, k > 256 ? 256 : k);
    }
  }
}

static void joint(int32_t p, int32_t j, int32_t so) {
  const int32_t q = p * MAXJ + j;
  const int32_t ty = pTy[p], s = pPS[p], o = pTA[p] ? 1 : 0;
  const int16_t* pd = PAD[ty][j];
  const int32_t pu = (pd[0] * s) >> 4, pv = (pd[1] * s) >> 4;
  const int32_t hu = (pd[2] * s) >> 4, hv = (pd[3] * s) >> 4;
  const int32_t cx = pTX[p] + (o ? -pv : pu), cy = pTY[p] + (o ? pu : pv) - (so << 8);
  int32_t hx = o ? hv : hu, hy = o ? hu : hv;
  const int32_t m = jM[q];
  const int32_t fl = fv + 256;
  if (m == 0) {
    // the brick of paste, a little off the pad
    hx = (hx * 215) >> 8;
    hy = (hy * 215) >> 8;
    const int32_t bx = cx + pOX[p], by = cy + pOY[p];
    const int32_t x0 = (bx - hx + 128) >> 8, x1 = (bx + hx - 129) >> 8;
    const int32_t y0 = (by - hy + 128) >> 8, y1 = (by + hy - 129) >> 8;
    for (int32_t y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
      const int32_t l = LR[y], lg = LG[y], lb = LB[y];
      for (int32_t x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const int32_t v = 112 + (hash(x, y + so, 7) >> 3);
        const int32_t oo = (y * W + x) * 3;
        FB[oo] = (uint8_t)lit(v + 4, l);
        FB[oo + 1] = (uint8_t)lit(v, lg);
        FB[oo + 2] = (uint8_t)lit(v - 6, lb);
      }
    }
    return;
  }
  const int32_t wet = jW[q];
  if (fl > 160) {
    // the flux left over pools round the joint
    const int32_t rr = (fl - 160) << 1;
    const int32_t ax = hx + rr + 64, ay = hy + rr + 64;
    const int32_t x0 = (cx - ax) >> 8, x1 = (cx + ax) >> 8, y0 = (cy - ay) >> 8, y1 = (cy + ay) >> 8;
    int32_t k = ((fl - 160) * wet) >> 9;
    if (k > 120) k = 120;
    const int32_t ix = 65536 / ax, iy = 65536 / ay;
    for (int32_t y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
      const int32_t nv = (((y << 8) + 128 - cy) * iy) >> 8;
      const int32_t av = nv < 0 ? -nv : nv;
      const int32_t cr = lit(150, LR[y]) + (AR[y] >> 1), cg = lit(98, LG[y]) + (AG[y] >> 1), cb = lit(26, LB[y]);
      for (int32_t x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const int32_t nu = (((x << 8) + 128 - cx) * ix) >> 8;
        const int32_t au = nu < 0 ? -nu : nu;
        const int32_t e = au + av - ((au < av ? au : av) >> 1);
        if (e >= 256) continue;
        blend((y * W + x) * 3, cr > 255 ? 255 : cr, cg > 255 ? 255 : cg, cb, (k * (256 - e)) >> 8);
      }
    }
  }
  int32_t sp = 150 + ((fl * 110) >> 9);
  sp = 120 + (((sp - 120) * wet) >> 8);
  hx = (hx * sp) >> 8;
  hy = (hy * sp) >> 8;
  if (hx < 140) hx = 140;
  if (hy < 140) hy = 140;
  solder(cx, cy, hx, hy, m, so);
  const int32_t r = jR[q];
  if (ty == 3 && (j & 3) != 3 && ((r >> 16) & 255) < 14) {
    const int32_t m2 = jM[q + 1];
    if (m2 == 1 || m2 == 2) {
      const int16_t* pd2 = PAD[3][j + 1];
      const int32_t mu = (((pd[0] + pd2[0]) >> 1) * s) >> 4, mv = (pd[1] * s) >> 4;
      const int32_t bx = pTX[p] + (o ? -mv : mu), by = pTY[p] + (o ? mu : mv) - (so << 8);
      const int32_t bu = (30 * s) >> 4, bw = (12 * s) >> 4;
      solder(bx, by, o ? bw : bu, o ? bu : bw, m, so);
    }
  }
  const int32_t bt = 6 + ((256 - fv) >> 3) + (rv > 0 ? rv >> 3 : 0);
  if ((r & 255) < bt) {
    const int32_t dir = (r >> 8) & 7;
    const int32_t dd = hx > hy ? hx : hy;
    const int32_t bx = cx + (((dir & 3) - 1) * (dd + 300)), by = cy + ((((dir >> 2) & 1) * 2 - 1) * (dd + 260));
    solder(bx, by, 150, 150, m, so);
  }
}

// the shadow of a part rising onto one end: its footprint drawn out away from the light
static void standShadow(int32_t cx, int32_t cy, int32_t c, int32_t sn, int32_t bhl, int32_t bhw, int32_t up) {
  const int32_t L = (up * 3) << 1;
  const int32_t ac = c < 0 ? -c : c, as = sn < 0 ? -sn : sn;
  const int32_t ex = ((ac * (bhl + 128) + as * (bhw + 128)) >> 14) + 256, ey = ((as * (bhl + 128) + ac * (bhw + 128)) >> 14) + 256;
  const int32_t bx = cx + 200, by = cy + 200;
  const int32_t x0 = (bx - ex) >> 8, x1 = (bx + L + ex) >> 8, y0 = (by - ey) >> 8, y1 = (by + L + ey) >> 8;
  for (int32_t y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const int32_t dy0 = (y << 8) + 128 - by;
    for (int32_t x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
      const int32_t dx0 = (x << 8) + 128 - bx;
      int32_t cov = 0;
      for (int32_t t = 0; t <= L; t += 128) {
        const int32_t dx = dx0 - t, dy = dy0 - t;
        const int32_t u = (dx * c + dy * sn) >> 14, v = (dy * c - dx * sn) >> 14;
        const int32_t au = u < 0 ? -u : u, av = v < 0 ? -v : v;
        const int32_t e = bhl - au < bhw - av ? bhl - au : bhw - av;
        if (e > -128) {
          const int32_t cv = e >= 128 ? 256 : e + 128;
          if (cv > cov) cov = cv;
          if (cov == 256) break;
        }
      }
      if (cov == 0) continue;
      const int32_t oo = (y * W + x) * 3;
      const int32_t k = (cov * 150) >> 8;
      FB[oo] = (uint8_t)(FB[oo] - ((FB[oo] * k) >> 8));
      FB[oo + 1] = (uint8_t)(FB[oo + 1] - ((FB[oo + 1] * k) >> 8));
      FB[oo + 2] = (uint8_t)(FB[oo + 2] - ((FB[oo + 2] * k) >> 8));
    }
  }
}

static void body(int32_t p, int32_t so, bool shadow) {
  const int32_t ty = pTy[p], s = pPS[p];
  const int32_t a = pA[p];
  const int32_t c = cosF(a), sn = sinF(a);
  int32_t cx = pX[p], cy = pY[p] - (so << 8);
  int32_t bhl = (BHL[ty] * s) >> 4;
  const int32_t bhw = (BHW[ty] * s) >> 4;
  const int32_t cap = (CAP[ty] * s) >> 4;
  const int32_t lf = pLf[p];
  int32_t up = 0;
  if (lf > 0) {
    const int32_t ph = (lf * 16384) >> 8;
    const int32_t cl = cosF(ph);
    int32_t nl = (bhl * cl) >> 14;
    const int32_t th = (bhw * 3) >> 2;
    if (nl < (th >> 1)) nl = th >> 1;
    const int32_t sh = pPiv[p] * (bhl - nl);
    cx += (sh * c) >> 14;
    cy += (sh * sn) >> 14;
    bhl = nl;
    up = (sinF(ph) * 256) >> 14;
  }
  if (shadow && up > 0) {
    standShadow(cx, cy, c, sn, bhl, bhw, up);
    return;
  }
  const bool lead = ty >= 2;
  const int32_t eu = (lead && up == 0 ? (RU[ty] * s) >> 4 : bhl) + 128, ev = (lead && up == 0 ? (RV[ty] * s) >> 4 : bhw) + 128;
  const int32_t ac = c < 0 ? -c : c, as = sn < 0 ? -sn : sn;
  const int32_t ex = ((ac * eu + as * ev) >> 14) + 256, ey = ((as * eu + ac * ev) >> 14) + 256;
  const int32_t shx = shadow ? 200 : 0, shy = shx;
  const int32_t x0 = (cx + shx - ex) >> 8, x1 = (cx + shx + ex) >> 8, y0 = (cy + shy - ey) >> 8, y1 = (cy + shy + ey) >> 8;
  const int32_t RC = ((92 * s) >> 4) * ((92 * s) >> 4) >> 8;
  const int32_t RL = ((56 * s) >> 4) * ((56 * s) >> 4) >> 8;
  for (int32_t y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const int32_t dy = (y << 8) + 128 - cy - shy;
    const int32_t l = LR[y], lg = LG[y], lb = LB[y];
    const int32_t xs = x0 < 0 ? 0 : x0;
    const int32_t dx0 = (xs << 8) + 128 - cx - shx;
    int32_t U = dx0 * c + dy * sn, V = dy * c - dx0 * sn;
    const int32_t cU = c << 8, sV = sn << 8;
    for (int32_t x = xs; x <= x1 && x < W; x++, U += cU, V -= sV) {
      const int32_t u = U >> 14, v = V >> 14;
      const int32_t au = u < 0 ? -u : u, av = v < 0 ? -v : v;
      if (au >= eu || av >= ev) continue;
      int32_t cov = 0, r = 0, g = 0, b = 0;
      const int32_t e = bhl - au < bhw - av ? bhl - au : bhw - av;
      if (e > -128) {
        cov = e >= 128 ? 256 : e + 128;
        if (shadow) {
          r = g = b = 0;
        } else if (up > 160 && ty <= 1) {
          r = 190;
          g = 192;
          b = 210;
        } else if (ty <= 1 && au > bhl - cap) {
          const int32_t v2 = (150 * (cap + 1) + (bhl - au) * 40) / (cap + 1);
          r = v2;
          g = v2;
          b = v2 + 8;
        } else if (ty == 1) {
          r = 150;
          g = 110;
          b = 66;
        } else if (ty == 4) {
          const int32_t rr = (u * u + v * v) >> 8;
          if (rr < RC) {
            const int32_t lx = u + (bhl >> 1), ly = v + (bhl >> 1);
            const int32_t ll = (lx * lx + ly * ly) >> 8;
            int32_t v2 = 150 + ((RC - rr) * 60) / (RC + 1);
            if (ll < (RC >> 3)) v2 += 60;
            if (u < -((bhl * 5) >> 3)) {
              r = 40;
              g = 44;
              b = 70;
            } else if ((au < 60 || av < 60) && rr < ((RC * 3) >> 2)) {
              r = g = b = v2 - 70;
            } else {
              r = v2;
              g = v2;
              b = v2 + 10;
            }
          } else {
            r = 30;
            g = 30;
            b = 34;
          }
        } else if (ty == 5) {
          const int32_t rr = (u * u + v * v) >> 8;
          if (rr < RL) {
            const int32_t v2 = 200 + ((RL - rr) * 40) / (RL + 1);
            r = v2 + 20;
            g = v2 - 10;
            b = 60;
          } else {
            r = 214;
            g = 212;
            b = 204;
          }
        } else {
          r = 30;
          g = 30;
          b = 34;
          if (ty == 3 && u < -((bhl * 5) >> 3) && v < -((bhw * 3) >> 3) && u > -bhl + 100 && v > -bhw + 100) {
            r = 14;
            g = 14;
            b = 16;
          }
        }
        if (!shadow && e < 200 && up <= 160) {
          const bool nu = bhl - au < bhw - av;
          const bool facing = nu ? (u < 0) : (v < 0);
          if (facing) {
            r += 40;
            g += 40;
            b += 40;
          } else {
            r = (r * 160) >> 8;
            g = (g * 160) >> 8;
            b = (b * 160) >> 8;
          }
        }
      } else if (lead && up == 0 && !shadow) {
        for (int32_t j = 0; j < NJ[ty]; j++) {
          const int16_t* pd = PAD[ty][j];
          if (pd[6] == 0) continue;
          const int32_t lu = (pd[4] * s) >> 4, lv = (pd[5] * s) >> 4, lhu = (pd[6] * s) >> 4, lhv = (pd[7] * s) >> 4;
          const int32_t du = u - lu, dv = v - lv;
          const int32_t eu = lhu - (du < 0 ? -du : du), ev = lhv - (dv < 0 ? -dv : dv);
          const int32_t el = eu < ev ? eu : ev;
          if (el > -128) {
            cov = el >= 128 ? 256 : el + 128;
            if (shadow) r = g = b = 0;
            else {
              r = 176;
              g = 178;
              b = 186;
            }
            break;
          }
        }
      }
      if (cov <= 0) continue;
      const int32_t oo = (y * W + x) * 3;
      if (shadow) {
        const int32_t k = (cov * 150) >> 8;
        FB[oo] = (uint8_t)(FB[oo] - ((FB[oo] * k) >> 8));
        FB[oo + 1] = (uint8_t)(FB[oo + 1] - ((FB[oo + 1] * k) >> 8));
        FB[oo + 2] = (uint8_t)(FB[oo + 2] - ((FB[oo + 2] * k) >> 8));
        continue;
      }
      if (up > 0 && up <= 160) {
        r += up >> 3;
        g += up >> 3;
        b += up >> 3;
      }
      blend(oo, lit(r, l), lit(g, lg), lit(b, lb), cov);
    }
  }
}

static uint8_t PAL[14 * 3];

// one colour of the row's palette: browned, lit, and the rods' reflection on the gloss
static void shade(int32_t k, int32_t code, int32_t r, int32_t g, int32_t b, int32_t l, int32_t lg, int32_t lb, int32_t y, int32_t sk) {
  if (sk && code != 0 && code != 8 && code != 11 && code != 3 && code != 10) {
    r += ((58 - r) * sk) >> 8;
    g += ((38 - g) * sk) >> 8;
    b += ((14 - b) * sk) >> 8;
  }
  const int32_t gl = GLOSS[code];
  if (gl && AR[y]) {
    r = r * l + AR[y] * gl;
    g = g * lg + AG[y] * gl;
    b = b * lb + AB[y] * gl;
    PAL[k * 3] = (uint8_t)(r >= 65280 ? 255 : r >> 8);
    PAL[k * 3 + 1] = (uint8_t)(g >= 65280 ? 255 : g >> 8);
    PAL[k * 3 + 2] = (uint8_t)(b >= 65280 ? 255 : b >> 8);
    return;
  }
  PAL[k * 3] = (uint8_t)lit(r, l);
  PAL[k * 3 + 1] = (uint8_t)lit(g, lg);
  PAL[k * 3 + 2] = (uint8_t)lit(b, lb);
}

static void palette(int32_t style, int32_t R, int32_t l, int32_t lg, int32_t lb, int32_t y, int32_t sk, int32_t mk) {
  const int32_t* m = MASK[style ? (style - 1) & 7 : 0];
  const int32_t* f = FIN[(style >> 3) ? 1 : 0];
  if (mk & 1) {
    shade(0, 0, 16, 14, 13, l, lg, lb, y, sk);
    shade(12, 0, 30, 27, 25, l, lg, lb, y, sk);
  }
  if (mk & 2) shade(1, 1, m[0], m[1], m[2], l, lg, lb, y, sk);
  if (mk & 4) shade(2, 2, m[3], m[4], m[5], l, lg, lb, y, sk);
  if (mk & 8) shade(3, 3, f[0], f[1], f[2], l, lg, lb, y, sk);
  if (mk & 1024) shade(10, 10, f[0], f[1], f[2], l, lg, lb, y, sk);
  if (mk & 16) shade(4, 4, (m[3] * 300) >> 8, (m[4] * 300) >> 8, (m[5] * 300) >> 8, l, lg, lb, y, sk);
  if (mk & 32) shade(5, 5, (m[0] * 100) >> 8, (m[1] * 100) >> 8, (m[2] * 100) >> 8, l, lg, lb, y, sk);
  if (mk & 64) shade(6, 6, 120, 106, 74, l, lg, lb, y, sk);
  if (mk & 128) shade(7, 7, 150, 132, 92, l, lg, lb, y, sk);
  if (mk & 512) shade(9, 9, 150, 132, 92, l, lg, lb, y, sk);
  if (mk & 2048) shade(11, 11, 8, 8, 10, l, lg, lb, y, sk);
  if (mk & 256) {
    const bool link = (R & 3) == 2;
    shade(8, 8, link ? 36 : 58, link ? 38 : 60, link ? 42 : 66, l, lg, lb, y, sk);
    shade(13, 8, 128, 130, 136, l, lg, lb, y, sk);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB || !RINGB) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t so = sc >> 8;
  const int32_t fl1 = sinF(T * 37) >> 10, fl2 = sinF(T * 23 + 20000) >> 10;
  // the rods' reflections
  for (int32_t y = 0; y < H; y++) {
    int32_t d = (y - ROD0 + 10) % 10, i = (y - ROD0 + 10) / 10 - 1;
    if (d > 5) {
      d = 10 - d;
      i++;
    }
    if (i < 0) i = 0;
    if (i >= NROD) i = NROD - 1;
    const int32_t w = RW[d];
    int32_t g = 0;
    if (w && RG[i]) {
      const int32_t f = 240 + (sinF(T * (19 + i * 5) + i * 9000) >> 10);
      g = (RG[i] * w * f) >> 16;
    }
    AR[y] = g;
    AG[y] = (g * 120) >> 8;
    AB[y] = (g * 34) >> 8;
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t R = so + y;
    const int32_t rr = R & (RING - 1);
    const int32_t style = RB[rr];
    const int32_t w = y < 64 ? fl1 : fl2;
    const int32_t l = LR[y] + w, lg = LG[y] + (w >> 1), lb = LB[y];
    const int32_t o0 = rr * W;
    int32_t sk = DZ[rr] >> 10;
    if (sk > 170) sk = 170;
    palette(style, R, l, lg, lb, y, sk, RM[rr]);
    const bool pins = (R & 3) == 0;
    uint8_t* out = FB + y * W * 3;
    const uint8_t* rowc = RINGB + o0;
    if (!(RM[rr] & 1)) {
      // a row of board: no gap mesh to work out
      for (int32_t x = 0; x < W; x++, out += 3) {
        const int32_t c = rowc[x];
        const uint8_t* pc = PAL + (c == 8 && pins && (x == 1 || x == 62) ? 13 : c) * 3;
        out[0] = pc[0];
        out[1] = pc[1];
        out[2] = pc[2];
      }
    } else {
      for (int32_t x = 0; x < W; x++, out += 3) {
        const int32_t c = rowc[x];
        int32_t k = c;
        if (c == 0) {
          if (((x + R) & 3) == 0 || ((x - R) & 3) == 0) k = 12;
        } else if (c == 8 && pins && (x == 1 || x == 62)) k = 13;
        const uint8_t* pc = PAL + k * 3;
        out[0] = pc[0];
        out[1] = pc[1];
        out[2] = pc[2];
      }
    }
  }
  for (int32_t p = 0; p < MAXP; p++) {
    if (!pOn[p]) continue;
    const int32_t ys = (pY[p] >> 8) - so;
    if (ys < -20 || ys > H + 20) continue;
    for (int32_t j = 0; j < NJ[pTy[p]]; j++) joint(p, j, so);
  }
  for (int32_t p = 0; p < MAXP; p++) {
    if (!pOn[p]) continue;
    const int32_t ys = (pY[p] >> 8) - so;
    if (ys < -20 || ys > H + 20) continue;
    body(p, so, true);
  }
  for (int32_t p = 0; p < MAXP; p++) {
    if (!pOn[p]) continue;
    const int32_t ys = (pY[p] >> 8) - so;
    if (ys < -20 || ys > H + 20) continue;
    body(p, so, false);
  }
  // the fumes over it all, a square of four LEDs at a time; four cells too thin to show are passed over
  for (int32_t cy = 0; cy < FH - 1; cy++) {
    uint8_t any = 0;
    for (int32_t cx = 0; cx < FW - 1; cx++) {
      const int32_t i = cy * FW + cx;
      LIVE[i] = FM[i] >= FTH || FM[i + 1] >= FTH || FM[i + FW] >= FTH || FM[i + FW + 1] >= FTH ? 1 : 0;
      any |= LIVE[i];
    }
    LROW[cy] = any;
  }
  for (int32_t y = 0; y < H; y += 2) {
    int32_t v = (y << 6) - 64;
    if (v < 0) v = 0;
    int32_t c0 = v >> 8, fy = v & 255;
    if (c0 > FH - 2) {
      c0 = FH - 2;
      fy = 256;
    }
    if (!LROW[c0]) continue;
    int32_t fr = lit(158, LR[y]) + (AR[y] >> 1), fg = lit(154, LG[y]) + (AG[y] >> 1), fb = lit(148, LB[y]) + (AB[y] >> 1);
    if (fr > 255) fr = 255;
    if (fg > 255) fg = 255;
    if (fb > 255) fb = 255;
    for (int32_t x = 0; x < W; x += 2) {
      int32_t u = (x << 6) - 64;
      if (u < 0) u = 0;
      int32_t c1 = u >> 8, fu = u & 255;
      if (c1 > FW - 2) {
        c1 = FW - 2;
        fu = 256;
      }
      const int32_t i = c0 * FW + c1;
      if (!LIVE[i]) continue;
      const int32_t a = FM[i] + (((FM[i + 1] - FM[i]) * fu) >> 8);
      const int32_t b = FM[i + FW] + (((FM[i + FW + 1] - FM[i + FW]) * fu) >> 8);
      int32_t d = (a + (((b - a) * fy) >> 8)) >> 13;
      if (d < 4) continue;
      if (d > 160) d = 160;
      const int32_t o = (y * W + x) * 3;
      blend(o, fr, fg, fb, d);
      blend(o + 3, fr, fg, fb, d);
      blend(o + W * 3, fr, fg, fb, d);
      blend(o + W * 3 + 3, fr, fg, fb, d);
    }
  }
  for (int32_t y = 0; y < FRAME_H; y++)
    for (int32_t x = 0; x < FRAME_W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  PFCanvas::present();
}
}  // namespace Reflow
