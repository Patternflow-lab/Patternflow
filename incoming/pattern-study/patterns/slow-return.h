// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slow Return
// Author:  patternflow-lab
// Lineage: original, pattern round 591
// Twin:    incoming/pattern-study/patterns/slow-return.js (the JavaScript is the source of truth)
//
// The device's copy of Slow Return, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the soft
// knee to the panel and the light by depth, and takes 129 KB from PFMem: the
// foam's 2048 cells, the LED-sized copies of them, the lamp's falloff with the
// foam's grain in it, and the two light tables. A tick, 30 a second, lays each
// hand's pads into the foam as round-ended pads, one integer square root and
// three divisions a pad and a multiply or two for each cell a pad's box
// covers, then on the last tick before a frame its shadow the same way a
// little wider, and moves every cell's two parts toward what presses on it
// with two multiplies. The first update() runs a minute of ticks without the
// shadows, about 150 frames' work, so the slab opens already marked. A frame
// spreads the cells over the LEDs in one pass, the depth and the shadow packed
// in one integer, and lights each LED from two tables of 128 x 128 slopes,
// rebuilt only when Raking moves: nine multiplies an LED. No libm call runs
// after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SlowReturn {
const char* NAME = "Slow Return";
const char* const KNOB_LABELS[4] = {"Memory", "Hands", "Fidget", "Raking"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int DW = W + 2;
constexpr int GW = 32;
constexpr int GH = 64;
constexpr int GN = GW * GH;
constexpr int32_t TICK = 33333;
constexpr int WARM = 1800;
constexpr int HMAX = 6;
constexpr int32_t NHANDS[5] = {1, 2, 3, 4, 6};
constexpr int NC = 21;
constexpr int32_t Z0 = 224;

constexpr int32_t G_PALM = 0, G_TIPS = 1, G_POKE = 2, G_FIST = 3, G_DRUM = 4, G_DRAG = 5, G_LEAN = 6;

constexpr int32_t CAPS[NC * 8] = {
    -56, 152, 56, 152, 67, 230, 230, 0,
    77, 104, 99, 16, 61, 218, 205, 0,
    -93, 120, -106, 8, 53, 205, 192, 0,
    -102, -35, 93, -42, 46, 200, 200, 0,
    -40, 56, 40, 56, 80, 108, 108, 0,
    -106, -67, -144, -208, 32, 115, 205, 1,
    -38, -80, -53, -269, 35, 115, 205, 2,
    22, -83, 24, -291, 37, 115, 205, 3,
    80, -74, 102, -256, 35, 115, 205, 4,
    122, 64, 224, -40, 38, 128, 218, 5,
    0, 0, 0, 0, 37, 240, 240, 1,
    0, 0, 0, 0, 40, 240, 240, 2,
    0, 0, 0, 0, 42, 240, 240, 3,
    0, 0, 0, 0, 40, 240, 240, 4,
    0, 0, 0, 0, 43, 240, 240, 5,
    -96, -72, -96, -72, 42, 245, 245, 0,
    -34, -90, -34, -90, 42, 245, 245, 0,
    29, -94, 29, -94, 42, 245, 245, 0,
    90, -80, 90, -80, 42, 245, 245, 0,
    -96, -24, 88, -32, 38, 150, 150, 0,
    0, 208, 0, 928, 88, 170, 235, 0,
};
constexpr int32_t SPREAD[5] = {-159, -68, 0, 80, 182};
constexpr int32_t PMASK[7] = {0x7fff, 0x7c00, 0x2000, 0xf8000, 0x3c00, 0x3800, 0x10001f};
constexpr int32_t SMASK[7] = {0x3ff, 0x3ff, 0x11f, 0xf801f, 0x3ff, 0x3ff, 0x1003ff};

constexpr int32_t K_KIN[3] = {13063, 3541, 1541};
constexpr int32_t K_KOUT[3] = {3047, 100, 16};
constexpr int32_t K_EF[3] = {218, 51, 20};
constexpr int32_t KE = 27925;
constexpr int32_t K_TAN[3] = {40, 93, 366};
constexpr int32_t K_COT[3] = {1616, 704, 179};
constexpr int32_t K_WG[6][3] = {{90, 36, 10}, {10, 16, 14}, {4, 14, 22}, {4, 10, 16}, {0, 10, 22}, {0, 12, 24}};
constexpr int32_t K_PH0[3] = {150, 90, 45};
constexpr int32_t K_PH1[3] = {180, 120, 60};
constexpr int32_t K_POKES[3] = {1, 3, 5};
constexpr int32_t K_KNEAD[3] = {2, 3, 5};

constexpr int32_t KEYC[3] = {464, 390, 270};
constexpr int32_t FILC[3] = {30, 44, 64};
constexpr int32_t AMB[3] = {6, 5, 8};
constexpr int32_t BOC[3] = {150, 104, 58};

// knobs, opening where the Lab opens them
float memK = 0.0f;
float handsK = 2.0f;
float fidgetK = 0.0f;
float rakingK = 0.06f;

static int16_t SN[4096];
static uint8_t TM[1024];
static int16_t AO[257], BR[257], BG[257], BB[257];

// from PFMem
static int32_t* E = nullptr;
static int32_t* V = nullptr;
static int16_t* P = nullptr;
static int16_t* S = nullptr;
static int32_t* C = nullptr;
static int32_t* HU = nullptr;
static int16_t* DD = nullptr;
static int16_t* SS = nullptr;
static uint16_t* LF = nullptr;
static uint8_t* KEYT = nullptr;
static uint8_t* FILT = nullptr;

static int init = 0;
static uint32_t rs = 1;
static int32_t accu = 0, T = 0;
static int32_t mv = 0, fv = 0, rv = 15, rvb = 99999, nh = 3;
static int32_t kin = 3541, kout = 218, ef = 51, cot = 704, drop = 372;
static int32_t act = 200, actT = 200, actN = 600, cd = 0;
static int32_t ON[HMAX], K[HMAX], X[HMAX], Y[HMAX], A[HMAX], M[HMAX], SC[HMAX], AGE[HMAX];
static int32_t TA[HMAX], TH[HMAX], TR[HMAX], STR[HMAX], DX[HMAX], DY[HMAX], Q1[HMAX], Q2[HMAX];
static int32_t PM[HMAX], SM[HMAX], Z[HMAX], LV[HMAX];
static int32_t GL[HMAX * 6];
static int32_t LC[HMAX * NC * 5];
static int32_t TMP[NC * 4];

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

static inline int32_t at3(const int32_t* Q, int32_t v) {
  return v < 0 ? Q[0] + (((Q[1] - Q[0]) * (v + 256)) >> 8) : Q[1] + (((Q[2] - Q[1]) * v) >> 8);
}

static int32_t isqrt(int32_t nn) {
  if (nn <= 0) return 0;
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > nn) b >>= 2;
  while (b != 0) {
    if (nn >= r + b) {
      nn -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 1024; i++) TM[i] = (uint8_t)(i <= 200 ? i : 200 + (55 * (i - 200)) / (i - 200 + 80));
  for (int32_t i = 0; i < 257; i++) {
    const int32_t ao = 256 - ((i * 32 * 90) >> 12);
    AO[i] = (int16_t)(ao < 120 ? 120 : ao);
    int32_t bo = (i * 32 * 120) >> 12;
    if (bo > 120) bo = 120;
    BR[i] = (int16_t)(((bo * BOC[0]) >> 8) + AMB[0]);
    BG[i] = (int16_t)(((bo * BOC[1]) >> 8) + AMB[1]);
    BB[i] = (int16_t)(((bo * BOC[2]) >> 8) + AMB[2]);
  }
}

static void falloff() {
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      uint32_t h = ((uint32_t)x * 0x9e3779b1u) ^ ((uint32_t)(y + 977) * 0x85ebca6bu);
      h ^= h >> 15;
      h *= 0x2c1b3c6du;
      h ^= h >> 12;
      const int32_t gr = (int32_t)((h >> 24) & 255);
      const int32_t lf = ((256 - ((x * 56) >> 6)) * (256 - (((y < 44 ? 44 - y : y - 44) * 3) >> 3))) >> 8;
      LF[y * W + x] = (uint16_t)((lf * (256 + (((gr - 128) * 9) >> 7))) >> 8);
    }
  }
}

// a hand comes in from an edge, clear of the hands already down
static void spawn() {
  int h = 0;
  while (h < HMAX && ON[h]) h++;
  if (h >= HMAX) return;
  int lean = 0;
  for (int j = 0; j < HMAX; j++)
    if (ON[j] && K[j] == G_LEAN) lean = 1;
  int32_t k = G_PALM;
  if (!lean && rndi(28) == 0)
    k = G_LEAN;
  else {
    int32_t tot = 0;
    for (int g = 0; g < 6; g++) tot += at3(K_WG[g], fv);
    int32_t r = rndi(tot);
    for (int g = 0; g < 6; g++) {
      const int32_t w = at3(K_WG[g], fv);
      if (r < w) {
        k = g;
        break;
      }
      r -= w;
    }
  }
  int32_t bx = 32, by = 64, ba = 0, best = -1;
  for (int t = 0; t < 8; t++) {
    const int32_t e = rndi(10);
    int32_t x, y, a;
    if (e < 3) {
      x = 16 + rndi(29);
      y = 14 + rndi(101);
      a = 0;
    } else if (e < 6) {
      x = 47 - rndi(29);
      y = 14 + rndi(101);
      a = 2048;
    } else if (e < 8) {
      x = 12 + rndi(41);
      y = 16 + rndi(35);
      a = 1024;
    } else {
      x = 12 + rndi(41);
      y = 111 - rndi(35);
      a = 3072;
    }
    int32_t dmin = 1 << 30;
    for (int j = 0; j < HMAX; j++) {
      if (!ON[j]) continue;
      const int32_t dx = x - (X[j] >> 8), dy = y - (Y[j] >> 8);
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 < dmin) dmin = d2;
    }
    if (dmin > best) {
      best = dmin;
      bx = x;
      by = y;
      ba = a;
    }
    if (dmin >= 900) break;
  }
  const int32_t a = (ba + rndi(801) - 400) & 4095;
  K[h] = k;
  X[h] = bx << 8;
  Y[h] = by << 8;
  A[h] = a;
  M[h] = rndi(2) ? 1 : -1;
  SC[h] = (rndi(12) == 0 && k != G_LEAN) ? 158 : 226 + rndi(56);
  AGE[h] = 0;
  TA[h] = 16 + rndi(10);
  TR[h] = 14 + rndi(8);
  DX[h] = 0;
  DY[h] = 0;
  Q1[h] = 0;
  Q2[h] = 0;
  PM[h] = PMASK[k];
  SM[h] = SMASK[k];
  int32_t sp = 40 + rndi(100);
  const int32_t c = SN[(a + 1024) & 4095], sn = SN[a];
  if (k == G_PALM) {
    TH[h] = at3(K_PH0, fv) + rndi(at3(K_PH1, fv));
    STR[h] = 180 + rndi(76);
    DX[h] = rndi(5) - 2;
    DY[h] = rndi(5) - 2;
    Q1[h] = rndi(4096);
    Q2[h] = 40 + rndi(40);
    sp = 60 + rndi(196);
  } else if (k == G_TIPS) {
    TH[h] = 30 + rndi(80);
    STR[h] = 236;
    Q1[h] = rndi(4096);
    sp = 120 + rndi(136);
  } else if (k == G_POKE) {
    const int32_t pc = 18 + rndi(10);
    Q1[h] = pc;
    TH[h] = (1 + rndi(at3(K_POKES, fv))) * pc - 8;
    STR[h] = 256;
    if (rndi(3) == 0) PM[h] |= 0x1000;
  } else if (k == G_FIST) {
    const int32_t pc = 20 + rndi(8);
    Q1[h] = pc;
    TH[h] = (at3(K_KNEAD, fv) + rndi(3)) * pc;
    STR[h] = 250;
  } else if (k == G_DRUM) {
    Q1[h] = rndi(2);
    TH[h] = (3 + rndi(5)) * 18;
    STR[h] = 256;
    DX[h] = rndi(41) - 20;
    DY[h] = rndi(41) - 20;
  } else if (k == G_DRAG) {
    TH[h] = 30 + rndi(36);
    STR[h] = 215;
    const int32_t v = 70 + rndi(110);
    if (rndi(3) == 0) {
      const int32_t m = rndi(2) ? 1 : -1;
      DX[h] = (m * sn * v) >> 14;
      DY[h] = (-m * c * v) >> 14;
    } else {
      DX[h] = (-c * v) >> 14;
      DY[h] = (-sn * v) >> 14;
    }
  } else {
    TH[h] = 210 + rndi(240);
    STR[h] = 245;
  }
  for (int p = 0; p < NC; p++) {
    int32_t au = CAPS[p * 8], av = CAPS[p * 8 + 1], bu = CAPS[p * 8 + 2], bv = CAPS[p * 8 + 3];
    if (p >= 5 && p < 10) {
      const int32_t ang = (SPREAD[p - 5] * sp) >> 8;
      const int32_t cs = SN[(ang + 1024) & 4095], ss = SN[ang & 4095];
      const int32_t du = bu - au, dv = bv - av;
      bu = au + ((du * cs - dv * ss) >> 14);
      bv = av + ((du * ss + dv * cs) >> 14);
    } else if (p >= 10 && p < 15) {
      const int f = (p - 5) * 4;
      au = TMP[f] + (((TMP[f + 2] - TMP[f]) * 210) >> 8);
      av = TMP[f + 1] + (((TMP[f + 3] - TMP[f + 1]) * 210) >> 8);
      bu = au;
      bv = av;
    }
    TMP[p * 4] = au;
    TMP[p * 4 + 1] = av;
    TMP[p * 4 + 2] = bu;
    TMP[p * 4 + 3] = bv;
  }
  const int32_t m = M[h], sc = SC[h];
  const int base = h * NC * 5;
  for (int p = 0; p < NC; p++) {
    const int q = base + p * 5;
    LC[q] = (TMP[p * 4] * m * sc) >> 8;
    LC[q + 1] = (TMP[p * 4 + 1] * sc) >> 8;
    LC[q + 2] = (TMP[p * 4 + 2] * m * sc) >> 8;
    LC[q + 3] = (TMP[p * 4 + 3] * sc) >> 8;
    LC[q + 4] = (CAPS[p * 8 + 4] * sc) >> 8;
  }
  ON[h] = 1;
}

// a pad pressed into the foam, a paraboloid round its axis
static void rasterP(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t r, int32_t wa, int32_t wb, int32_t lv) {
  const int32_t dx = bx - ax, dy = by - ay;
  const int32_t len = isqrt(dx * dx + dy * dy);
  int32_t ux = 0, uy = 0, il = 0;
  if (len > 0) {
    ux = (dx * 4096) / len;
    uy = (dy * 4096) / len;
    il = (1 << 24) / len;
  }
  const int32_t r2 = r * r;
  if (r2 <= 0) return;
  const int32_t ir = (1 << 24) / r2;
  int32_t cx0 = ((ax < bx ? ax : bx) - r - 8) >> 5, cx1 = ((ax > bx ? ax : bx) + r - 8) >> 5;
  int32_t cy0 = ((ay < by ? ay : by) - r - 8) >> 5, cy1 = ((ay > by ? ay : by) + r - 8) >> 5;
  if (cx0 < 0) cx0 = 0;
  if (cy0 < 0) cy0 = 0;
  if (cx1 > GW - 1) cx1 = GW - 1;
  if (cy1 > GH - 1) cy1 = GH - 1;
  for (int32_t cy = cy0; cy <= cy1; cy++) {
    const int32_t qy = cy * 32 + 8 - ay;
    for (int32_t cx = cx0; cx <= cx1; cx++) {
      const int32_t qx = cx * 32 + 8 - ax;
      int32_t pr = (qx * ux + qy * uy) >> 12;
      if (pr < 0)
        pr = 0;
      else if (pr > len)
        pr = len;
      const int32_t ex = qx - ((ux * pr) >> 12), ey = qy - ((uy * pr) >> 12);
      const int32_t d2 = ex * ex + ey * ey;
      if (d2 >= r2) continue;
      const int32_t v = ((r2 - d2) * ir) >> 16;
      const int32_t t = len > 0 ? (pr * il) >> 16 : 256;
      const int32_t w = wa + (((wb - wa) * t) >> 8);
      const int32_t val = (((v * w) >> 8) * lv) >> 8;
      const int32_t i = cy * GW + cx;
      if (val > P[i]) P[i] = (int16_t)val;
    }
  }
}

// a pad's shadow on the foam, soft by b
static void rasterS(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t rsd, int32_t b, int32_t str) {
  const int32_t dx = bx - ax, dy = by - ay;
  const int32_t len = isqrt(dx * dx + dy * dy);
  int32_t ux = 0, uy = 0;
  if (len > 0) {
    ux = (dx * 4096) / len;
    uy = (dy * 4096) / len;
  }
  const int32_t out = rsd + b, inn = rsd > b ? rsd - b : 0;
  const int32_t o2 = out * out, span = o2 - inn * inn;
  if (span <= 0) return;
  const int32_t isp = (1 << 24) / span;
  int32_t cx0 = ((ax < bx ? ax : bx) - out - 8) >> 5, cx1 = ((ax > bx ? ax : bx) + out - 8) >> 5;
  int32_t cy0 = ((ay < by ? ay : by) - out - 8) >> 5, cy1 = ((ay > by ? ay : by) + out - 8) >> 5;
  if (cx0 < 0) cx0 = 0;
  if (cy0 < 0) cy0 = 0;
  if (cx1 > GW - 1) cx1 = GW - 1;
  if (cy1 > GH - 1) cy1 = GH - 1;
  for (int32_t cy = cy0; cy <= cy1; cy++) {
    const int32_t qy = cy * 32 + 8 - ay;
    for (int32_t cx = cx0; cx <= cx1; cx++) {
      const int32_t qx = cx * 32 + 8 - ax;
      int32_t pr = (qx * ux + qy * uy) >> 12;
      if (pr < 0)
        pr = 0;
      else if (pr > len)
        pr = len;
      const int32_t ex = qx - ((ux * pr) >> 12), ey = qy - ((uy * pr) >> 12);
      const int32_t d2 = ex * ex + ey * ey;
      if (d2 >= o2) continue;
      int32_t cov = ((o2 - d2) * isp) >> 16;
      if (cov > 256) cov = 256;
      const int32_t val = (cov * str) >> 8;
      const int32_t i = cy * GW + cx;
      if (val > S[i]) S[i] = (int16_t)val;
    }
  }
}

static void tick(bool shade) {
  T++;
  if (--actN <= 0) {
    actT = 130 + rndi(127);
    actN = 450 + rndi(900);
  }
  if (act < actT)
    act++;
  else if (act > actT)
    act--;
  int32_t n = 0;
  for (int h = 0; h < HMAX; h++) n += ON[h];
  if (cd > 0)
    cd--;
  else if (n < nh) {
    spawn();
    cd = ((18 + rndi(70)) * 256) / act;
  }
  memset(P, 0, sizeof(int16_t) * GN);
  memset(S, 0, sizeof(int16_t) * GN);
  for (int h = 0; h < HMAX; h++) {
    if (!ON[h]) continue;
    const int32_t age = ++AGE[h];
    const int32_t ta = TA[h], th = TH[h], tr = TR[h];
    const int32_t k = K[h];
    const int gb = h * 6;
    for (int g = 0; g < 6; g++) GL[gb + g] = 256;
    int32_t z = 0, lvl = 0;
    if (age < ta) {
      const int32_t rem = ta - age;
      z = (Z0 * rem * rem) / (ta * ta);
    } else if (age < ta + th) {
      const int32_t tc = age - ta;
      lvl = tc < 6 ? ((tc + 1) * 256) / 6 : 256;
      if (k == G_PALM) {
        const int32_t rock = (SN[(Q1[h] + tc * Q2[h]) & 4095] * 30) >> 14;
        GL[gb] = 240 + (rock >> 1);
        for (int g = 1; g < 6; g++) GL[gb + g] = 226 - rock;
        X[h] += DX[h];
        Y[h] += DY[h];
      } else if (k == G_TIPS) {
        for (int g = 1; g < 6; g++) GL[gb + g] = 200 + ((SN[(Q1[h] + tc * 37 + g * 800) & 4095] * 56) >> 14);
      } else if (k == G_POKE) {
        const int32_t pc = Q1[h], cyc = tc % pc;
        if (cyc >= pc - 8) {
          if (cyc == pc - 8) {
            DX[h] = (rndi(161) - 80) * 4;
            DY[h] = (rndi(161) - 80) * 4;
          }
          X[h] += DX[h];
          Y[h] += DY[h];
          lvl = 0;
          z = 40;
        } else
          lvl = cyc < 3 ? (cyc + 1) * 85 : 256;
      } else if (k == G_FIST) {
        const int32_t pc = Q1[h], cyc = tc % pc;
        int32_t gl = cyc < pc - 7 ? (cyc + 1) * 64 : 256 - (cyc - (pc - 7) + 1) * 64;
        if (gl > 256) gl = 256;
        if (gl < 0) gl = 0;
        GL[gb] = gl;
      } else if (k == G_DRUM) {
        const int32_t rd = tc % 18;
        for (int f = 0; f < 4; f++) {
          const int32_t slot = Q1[h] ? 3 - f : f;
          GL[gb + 1 + f] = (rd >= slot * 3 && rd < slot * 3 + 2) ? 256 : 0;
        }
        GL[gb + 5] = 0;
        X[h] += DX[h];
        Y[h] += DY[h];
      } else if (k == G_DRAG) {
        if (tc >= 6) {
          X[h] += DX[h];
          Y[h] += DY[h];
        }
      }
    } else if (age < ta + th + tr) {
      const int32_t e = age - ta - th;
      z = (Z0 * e * e) / (tr * tr);
      lvl = e < 4 ? 256 - (e + 1) * 64 : 0;
    } else {
      ON[h] = 0;
      continue;
    }
    Z[h] = z;
    LV[h] = lvl;
    const int32_t a = A[h];
    const int32_t c = SN[(a + 1024) & 4095], sn = SN[a];
    const int32_t evx = -c, evy = -sn;
    const int32_t eux = sn, euy = -c;
    const int32_t ox = X[h] >> 4, oy = Y[h] >> 4;
    const int32_t pm = PM[h], sm = SM[h];
    const int base = h * NC * 5;
    int32_t str = 150 - (z * 70) / Z0;
    const int32_t tl = ta + th + tr - age;
    if (age < 6) str = (str * age) / 6;
    if (tl < 6) str = (str * tl) / 6;
    int32_t so = ((z + 32) * cot) >> 8;
    if (so > 640) so = 640;
    const int32_t sox = so, soy = (so * 51) >> 8;
    const int32_t blur = 10 + ((z * 60) >> 8);
    const int32_t lv0 = (lvl * STR[h]) >> 8;
    for (int p = 0; p < NC; p++) {
      const int32_t bit = 1 << p;
      if (!(pm & bit) && !(sm & bit)) continue;
      const int q = base + p * 5;
      const int32_t au = LC[q], av = LC[q + 1], bu = LC[q + 2], bv = LC[q + 3], r = LC[q + 4];
      const int32_t ax = ox + ((au * eux + av * evx) >> 14), ay = oy + ((au * euy + av * evy) >> 14);
      const int32_t bx = ox + ((bu * eux + bv * evx) >> 14), by = oy + ((bu * euy + bv * evy) >> 14);
      if ((pm & bit) && lv0 > 0) {
        const int32_t lv = (lv0 * GL[gb + CAPS[p * 8 + 7]]) >> 8;
        if (lv > 0) rasterP(ax, ay, bx, by, r, CAPS[p * 8 + 5], CAPS[p * 8 + 6], lv);
      }
      if (shade && (sm & bit) && str > 0) rasterS(ax + sox, ay + soy, bx + sox, by + soy, r + 16, blur, str);
    }
  }
  for (int i = 0; i < GN; i++) {
    const int32_t p = P[i];
    const int32_t pe = (p * ef) >> 8;
    E[i] += (((pe << 4) - E[i]) * KE) >> 16;
    const int32_t d = ((p - pe) << 12) - V[i];
    V[i] += ((d >> 4) * (d > 0 ? kin : kout)) >> 12;
  }
}

static inline bool ready() { return E && V && P && S && C && HU && DD && SS && KEYT && FILT && LF; }

void setup() {
  tables();
  if (!E) E = (int32_t*)PFMem::alloc(sizeof(int32_t) * GN);
  if (!V) V = (int32_t*)PFMem::alloc(sizeof(int32_t) * GN);
  if (!P) P = (int16_t*)PFMem::alloc(sizeof(int16_t) * GN);
  if (!S) S = (int16_t*)PFMem::alloc(sizeof(int16_t) * GN);
  if (!C) C = (int32_t*)PFMem::alloc(sizeof(int32_t) * GN);
  if (!HU) HU = (int32_t*)PFMem::alloc(sizeof(int32_t) * W * GH);
  if (!DD) DD = (int16_t*)PFMem::alloc(sizeof(int16_t) * DW * (H + 2));
  if (!SS) SS = (int16_t*)PFMem::alloc(sizeof(int16_t) * W * H);
  if (!KEYT) KEYT = (uint8_t*)PFMem::alloc(16384);
  if (!FILT) FILT = (uint8_t*)PFMem::alloc(16384);
  if (!LF) LF = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * W * H);
  if (ready()) {
    memset(E, 0, sizeof(int32_t) * GN);
    memset(V, 0, sizeof(int32_t) * GN);
    memset(P, 0, sizeof(int16_t) * GN);
    memset(S, 0, sizeof(int16_t) * GN);
    falloff();
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &memK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &handsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fidgetK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rakingK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  mv = knob256(memK, -256, 256);
  int32_t ni = (knob256(handsK, 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  nh = NHANDS[ni];
  fv = knob256(fidgetK, -256, 256);
  rv = knob256(rakingK, -256, 256);
  kin = at3(K_KIN, mv);
  kout = at3(K_KOUT, mv);
  ef = at3(K_EF, mv);
  cot = at3(K_COT, rv);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    act = 150 + rndi(100);
    actT = act;
    actN = 300 + rndi(600);
    for (int t = 0; t < WARM; t++) tick(t == WARM - 1);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick(accu < TICK);
  }
}

// ---- the picture ----

// the lamp at its height: how a wall of each slope takes the lamp and the window
static void light() {
  const int32_t t = at3(K_TAN, rv);
  drop = (t * 683) >> 8;
  int32_t ll = isqrt(65536 + 4096 + t * t);
  const int32_t lx = (-256 * 256) / ll, ly = (-64 * 256) / ll, lz = (t * 256) / ll;
  ll = isqrt(90 * 90 + 64 * 64 + 230 * 230);
  const int32_t fx = (90 * 256) / ll, fy = (-64 * 256) / ll, fz = (230 * 256) / ll;
  for (int32_t iy = 0; iy < 128; iy++) {
    for (int32_t ix = 0; ix < 128; ix++) {
      const int32_t nx = (ix - 64) * 16, ny = (iy - 64) * 16;
      const int32_t len = isqrt(nx * nx + ny * ny + 65536);
      int32_t kk = (nx * lx + ny * ly + 256 * lz) / len;
      int32_t ff = (nx * fx + ny * fy + 256 * fz) / len;
      kk = kk < 0 ? 0 : kk > 255 ? 255 : kk;
      ff = ff < 0 ? 0 : ff > 255 ? 255 : ff;
      KEYT[iy * 128 + ix] = (uint8_t)kk;
      FILT[iy * 128 + ix] = (uint8_t)ff;
    }
  }
}

// cells to LEDs: each LED takes a quarter of the farther cell and three of the nearer, both ways.
// The depth and the shadow go together, the depth above bit 12 and the shadow below it.
static void up() {
  for (int cy = 0; cy < GH; cy++) {
    const int row = cy * GW, o = cy * W;
    HU[o] = 4 * C[row];
    for (int c = 0; c < GW - 1; c++) {
      const int32_t a = C[row + c], b = C[row + c + 1];
      HU[o + 2 * c + 1] = 3 * a + b;
      HU[o + 2 * c + 2] = a + 3 * b;
    }
    HU[o + W - 1] = 4 * C[row + GW - 1];
  }
  for (int y = 0; y < H; y++) {
    int r0, r1;
    int32_t w0, w1;
    if (y & 1) {
      const int c0 = y >> 1;
      r0 = c0 * W;
      r1 = (c0 + 1 > GH - 1 ? GH - 1 : c0 + 1) * W;
      w0 = 3;
      w1 = 1;
    } else {
      const int c1 = y >> 1;
      r0 = (c1 - 1 < 0 ? 0 : c1 - 1) * W;
      r1 = c1 * W;
      w0 = 1;
      w1 = 3;
    }
    const int o = y * W, q = (y + 1) * DW + 1;
    for (int x = 0; x < W; x++) {
      const int32_t v = w0 * HU[r0 + x] + w1 * HU[r1 + x];
      DD[q + x] = (int16_t)(v >> 16);
      SS[o + x] = (int16_t)((v & 4095) >> 4);
    }
    DD[q - 1] = DD[q];
    DD[q + W] = DD[q + W - 1];
  }
  for (int x = 0; x < DW; x++) {
    DD[x] = DD[DW + x];
    DD[(H + 1) * DW + x] = DD[H * DW + x];
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !ready()) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  if (rvb != rv) {
    rvb = rv;
    light();
  }
  for (int i = 0; i < GN; i++) C[i] = (((V[i] >> 8) + E[i]) << 12) + S[i];
  up();
  // locals, so the stores into the frame do not make the compiler read these again
  const int16_t* const dd = DD;
  const int16_t* const ssd = SS;
  const uint16_t* const lf = LF;
  const uint8_t* const keyt = KEYT;
  const uint8_t* const filt = FILT;
  const int32_t dr = drop;
  // A dent is never deeper than 16 times the hardest press, 3920, so a slope stays within 62 of
  // the table's middle and no LED comes out over 600.
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    int q = (y + 1) * DW + 1;
    int32_t hz = -dd[q];
    for (int x = 0; x < W; x++, q++) {
      const int p = row + x;
      const int32_t d = dd[q];
      const int ti = ((((dd[q + DW] - dd[q - DW]) * 8) >> 9) + 64) * 128 + (((dd[q + 1] - dd[q - 1]) * 8) >> 9) + 64;
      hz -= dr;
      if (-d > hz) hz = -d;
      int32_t sh = hz + d;
      if (sh > 256) sh = 256;
      const int32_t shh = ssd[p];
      if (shh > sh) sh = shh;
      const int32_t k = (keyt[ti] * (256 - sh) * (int32_t)lf[p]) >> 16;
      const int32_t di = d >> 5;
      const int32_t f = (filt[ti] * AO[di]) >> 8;
      const int32_t r = ((k * KEYC[0] + f * FILC[0]) >> 8) + BR[di];
      const int32_t g = ((k * KEYC[1] + f * FILC[1]) >> 8) + BG[di];
      const int32_t b = ((k * KEYC[2] + f * FILC[2]) >> 8) + BB[di];
      PFCanvas::setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
  PFCanvas::present();
}

}  // namespace SlowReturn
