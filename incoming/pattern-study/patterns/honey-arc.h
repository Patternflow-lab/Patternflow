// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Honey Arc
// Author:  patternflow-lab
// Lineage: self-organised pattern on honey bee combs (Scott Camazine, 1991); original, pattern round 603
// Twin:    incoming/pattern-study/patterns/honey-arc.js (the JavaScript is the source of truth)
//
// The device's copy of Honey Arc, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, a bee's
// parts on a grid of a quarter LED for a worker and the queen, and lays the
// comb out once: for each LED the cell it belongs to, where in the cell it
// lies and how far from the wall, and a fixed speckle. That is 48 KB taken
// from the heap there with two 24 KB frames, the comb alone and the frame,
// and never again. A tick ages the 264 cells and walks up to 89 bees. A
// frame works out each cell's light with two sines and repaints only the
// cells whose look has changed, copies the comb into the frame, then lays
// each bee over the part of each row she can cover, reading her parts from
// the grid. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HoneyArc {
const char* NAME = "Honey Arc";
const char* const KNOB_LABELS[4] = {"Nectar", "Bees", "Queen", "Meadow"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 3600;
constexpr int32_t TOP = 5, BOT = 123;
constexpr int32_t NR = 24, NCOL = 11, NCELL = NR * NCOL;
constexpr int32_t ENX0 = 6, ENX1 = 22;
constexpr int32_t EMPTY = 0, NECTAR = 1, HONEY = 2, POLLEN = 3, EGG = 4, LARVA = 5, BROOD = 6, HATCH = 7;
constexpr int32_t DAY = 480;
constexpr int32_t EGG_T = 3 * DAY, LARVA_T = 6 * DAY, BROOD_T = 12 * DAY, HATCH_T = 300, CLEAN_T = 400;
constexpr int32_t FULL = 1000, RIPE = 1500, PFULL = 1000;
constexpr int32_t NB = 89;
constexpr int32_t Q0 = 0, AT0 = 1, FO0 = 7, HO0 = 23;
constexpr int32_t HOUSE[5] = {4, 8, 12, 20, 32};
constexpr int32_t WALK = 0, PAUSE = 1, DIP = 2, ENTER = 3, LEAVE = 4, SEEK = 5, LAY = 6, REST = 7, FOLLOW = 8;
constexpr int32_t ENTX = 14 << 8, ENTY = 125 << 8;

constexpr int32_t POLC[8][3] = {{236, 128, 24}, {240, 196, 36}, {168, 70, 28},  {128, 140, 52},
                                {226, 212, 160}, {118, 104, 150}, {226, 84, 30}, {204, 160, 92}};

static int16_t SN[4097];
static int16_t CX[NCELL], CY[NCELL], ROW[NCELL], SIDE[NCELL];
static int16_t NBR[NCELL * 6];
static int16_t* CID = nullptr;  // the cell an LED belongs to, or -1 on the bars
static int8_t* LX = nullptr;    // where in its cell
static int8_t* LY = nullptr;
static uint8_t* WD = nullptr;  // how far from the wall, 0..31
static uint8_t* HS = nullptr;  // a fixed speckle
static uint8_t* FB = nullptr;  // the frame, so the bees can be laid over the comb
static uint8_t* CB = nullptr;  // the comb alone, each cell repainted only when it changes
static uint8_t WOOD[10 * W * 3];
// a bee's parts on a grid of a quarter LED, for a worker and for the queen
constexpr int32_t BA0 = -164, BNA = 66, BNW = 16;
static uint16_t BT[2 * BNA * BNW];
static bool tablesBuilt = false;

// the colony
static uint8_t K[NCELL], P[NCELL], D[NCELL];
static int32_t A[NCELL], R[NCELL];
static uint8_t bon[NB], bst[NB], bld[NB];
static int32_t bx[NB], by[NB], bh[NB], btm[NB], btg[NB], bag[NB];
static int32_t init = 0, nv = 0, nk = 2, qv = 0, mv = 0;
static uint32_t accu = 0, tk = 0;
static uint32_t rs = 1, rw = 1;
static int32_t c1 = 0, c2 = 0, sun = 256, sunT = 256, sunN = 600;
static int32_t KEY1[NCELL], KEY2[NCELL];
static int32_t painted = 0;

float nectarK = 0.0f, beesK = 2.0f, queenK = 0.0f, meadowK = 0.06f;  // where the Lab opens them

static inline uint32_t hash(uint32_t i) {
  uint32_t h = (i + 7919u) * 2654435761u;
  h ^= h >> 13;
  h = h * 1274126177u;
  h ^= h >> 16;
  return h;
}

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static inline int32_t inside(int32_t d, int32_t w, int32_t ra, int32_t rb) {
  const int32_t v = d * d * rb * rb + w * w * ra * ra, lim = ra * ra * rb * rb;
  return v < lim ? 2 : v < lim + (lim >> 1) ? 1 : 0;
}

static inline int32_t cellAt(int32_t r, int32_t c) { return r < 0 || r >= NR || c < 0 || c >= NCOL ? -1 : r * NCOL + c; }

static void tables() {
  if (tablesBuilt) return;
  if (!CID) CID = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (!LX) LX = (int8_t*)PFMem::alloc(W * H);
  if (!LY) LY = (int8_t*)PFMem::alloc(W * H);
  if (!WD) WD = (uint8_t*)PFMem::alloc(W * H);
  if (!HS) HS = (uint8_t*)PFMem::alloc(W * H);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!CB) CB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!CID || !LX || !LY || !WD || !HS || !FB || !CB) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  for (int32_t q = 0; q < 2; q++)
    for (int32_t ai = 0; ai < BNA; ai++)
      for (int32_t wi = 0; wi < BNW; wi++) {
        const int32_t a = BA0 + (ai << 2) + 2, w = (wi << 2) + 2;
        const int32_t abA = q ? -56 : -38, abR = q ? 88 : 62, abW = q ? 40 : 36;
        const int32_t m1 = inside(a - abA, w, abR, abW);
        const int32_t band = !q && (((a + 176) >> 5) & 1) && a < abA + abR - 12 ? 1 : 0;
        const int32_t m2 = inside(a - 30, w, 30, 30);
        const int32_t m3 = inside(a - 68, w, 22, 26);
        const int32_t pol = (a + 4) * (a + 4) + (w - 40) * (w - 40) < 256 ? 1 : 0;
        const int32_t wf = inside(a + 26, w - 16, 46, 14) == 2 ? 1 : 0;
        const int32_t wn = inside(a + 26, w - 40, 46, 14) == 2 ? 1 : 0;
        BT[(q * BNA + ai) * BNW + wi] =
            (uint16_t)(m1 | (m2 << 2) | (m3 << 4) | (band << 6) | (pol << 7) | (wf << 8) | (wn << 9));
      }
  for (int32_t r = 0; r < NR; r++)
    for (int32_t c = 0; c < NCOL; c++) {
      const int32_t i = r * NCOL + c;
      CY[i] = (int16_t)(7 + 5 * r);
      CX[i] = (int16_t)((r & 1) ? 6 * c : 3 + 6 * c);
      ROW[i] = (int16_t)r;
      SIDE[i] = (int16_t)((CX[i] < 32 ? 32 - CX[i] : CX[i] - 32) >> 1);
    }
  for (int32_t r = 0; r < NR; r++)
    for (int32_t c = 0; c < NCOL; c++) {
      const int32_t i = r * NCOL + c;
      const int32_t o = (r & 1) ? -1 : 0;
      NBR[i * 6] = (int16_t)cellAt(r, c - 1);
      NBR[i * 6 + 1] = (int16_t)cellAt(r, c + 1);
      NBR[i * 6 + 2] = (int16_t)cellAt(r - 1, c + o);
      NBR[i * 6 + 3] = (int16_t)cellAt(r - 1, c + o + 1);
      NBR[i * 6 + 4] = (int16_t)cellAt(r + 1, c + o);
      NBR[i * 6 + 5] = (int16_t)cellAt(r + 1, c + o + 1);
    }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      HS[p] = (uint8_t)(hash((uint32_t)p) & 255);
      if (y < TOP || y >= BOT) {
        CID[p] = -1;
        LX[p] = 0;
        LY[p] = 0;
        WD[p] = 0;
        int32_t k = 200 + ((sinQ(x * 700 + ((sinQ(x * 260 + y * 9000) * 3) >> 4)) * 40) >> 14) + ((HS[p] * 20) >> 8);
        if (y == TOP - 1 || y == BOT) k = (k * 150) >> 8;
        int32_t r = (172 * k) >> 8, g = (124 * k) >> 8, b = (72 * k) >> 8;
        if (y > BOT + 1 && y < H - 1 && x >= ENX0 && x <= ENX1) {
          r = 10;
          g = 7;
          b = 4;
        }
        const int32_t o = ((y < TOP ? y : y - BOT + TOP) * W + x) * 3;
        WOOD[o] = (uint8_t)r;
        WOOD[o + 1] = (uint8_t)g;
        WOOD[o + 2] = (uint8_t)b;
        continue;
      }
      const int32_t r0 = y >= 7 ? (y - 7) / 5 : -1;
      int32_t best = -1, d1 = 1 << 30, d2 = 1 << 30;
      for (int32_t r = r0 - 1; r <= r0 + 2; r++)
        for (int32_t c = 0; c < NCOL; c++) {
          const int32_t i = cellAt(r, c);
          if (i < 0) continue;
          const int32_t dx = x - CX[i], dy = y - CY[i];
          const int32_t d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            d1 = d;
            best = i;
          } else if (d < d2)
            d2 = d;
        }
      CID[p] = (int16_t)best;
      LX[p] = (int8_t)(x - CX[best]);
      LY[p] = (int8_t)(y - CY[best]);
      const int32_t w = d2 - d1;
      WD[p] = (uint8_t)(w > 31 ? 31 : w);
    }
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
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd() >> 16) * (uint32_t)n) >> 16); }
// the weather's own generator, so the knobs never change the sky
static inline uint32_t rndw() {
  uint32_t x = rw;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rw = x;
  return rw;
}
static inline int32_t rndwi(int32_t n) { return (int32_t)(((rndw() >> 16) * (uint32_t)n) >> 16); }

static int32_t broodAround(int32_t i) {
  int32_t n = 0;
  for (int32_t j = 0; j < 6; j++) {
    const int32_t q = NBR[i * 6 + j];
    if (q >= 0 && K[q] >= EGG) n++;
  }
  return n;
}
static int32_t nearCell(int32_t i) {
  int32_t j = NBR[i * 6 + rndi(6)];
  if (j < 0) return -1;
  if (rnd() & 1) {
    const int32_t q = NBR[j * 6 + rndi(6)];
    if (q >= 0) j = q;
  }
  return j;
}
static int32_t cellUnder(int32_t x, int32_t y) {
  const int32_t lx = x >> 8, ly = y >> 8;
  if (lx < 0 || lx >= W || ly < TOP || ly >= BOT) return -1;
  return CID[ly * W + lx];
}

static void layout() {
  for (int32_t i = 0; i < NCELL; i++) {
    const int32_t ex = ((CX[i] - 32) * 256) / 21, ey = ((CY[i] - 84) * 256) / 34;
    const int32_t e = ((ex * ex + ey * ey) >> 8) + ((sinQ(CX[i] * 1300 + CY[i] * 700) * 20) >> 14);
    const int32_t u = rndi(256);
    int32_t k = EMPTY, a = 0;
    const int32_t nc = 1 + (((mv + 256) * 7) >> 9);
    P[i] = (uint8_t)rndi(nc > 8 ? 8 : nc);
    if (CY[i] < 20 + ((nv * 14) >> 8) || (e > 420 - (nv >> 1) && CY[i] < 84)) {
      k = u < 200 ? HONEY : u < 236 ? NECTAR : EMPTY;
      a = k == NECTAR ? 300 + rndi(700) : rndi(3000);
    } else if (e > 256 - ((mv + 256) >> 4)) {
      k = u < 140 ? POLLEN : u < 180 ? NECTAR : EMPTY;
      a = k == POLLEN ? 300 + rndi(700) : k == NECTAR ? 200 + rndi(600) : 0;
    } else if (u < 230 + (qv < 0 ? qv >> 1 : 0)) {
      const int32_t g = rndi(EGG_T + LARVA_T + BROOD_T);
      if (g < EGG_T) {
        k = EGG;
        a = g;
      } else if (g < EGG_T + LARVA_T) {
        k = LARVA;
        a = g - EGG_T;
      } else {
        k = BROOD;
        a = g - EGG_T - LARVA_T;
      }
      D[i] = (uint8_t)(60 + rndi(100));
    }
    K[i] = (uint8_t)k;
    A[i] = a;
    R[i] = k == HONEY || k == BROOD ? 255 : k == NECTAR ? rndi(RIPE) : 0;
  }
}

// ---- bees ----

static void place(int32_t b, int32_t x, int32_t y, int32_t h, int32_t st, int32_t tm) {
  bon[b] = 1;
  bx[b] = x;
  by[b] = y;
  bh[b] = h & 65535;
  bst[b] = (uint8_t)st;
  btm[b] = tm;
  btg[b] = -1;
  bld[b] = 0;
  bag[b] = 1000;
}

static int32_t steer(int32_t b, int32_t tx, int32_t ty, int32_t step) {
  const int32_t dx = (tx - bx[b]) >> 4, dy = (ty - by[b]) >> 4;
  const int32_t hx = cosQ(bh[b]), hy = sinQ(bh[b]);
  const int32_t cr = hx * dy - hy * dx;
  if (cr > 0)
    bh[b] = (bh[b] + step) & 65535;
  else if (cr < 0)
    bh[b] = (bh[b] - step) & 65535;
  if (hx * dx + hy * dy < 0) bh[b] = (bh[b] + (cr >= 0 ? step : -step)) & 65535;
  return ((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4));
}
static void forward(int32_t b, int32_t v) {
  bx[b] += (cosQ(bh[b]) * v) >> 14;
  by[b] += (sinQ(bh[b]) * v) >> 14;
}
static void fence(int32_t b) {
  const int32_t x = bx[b], y = by[b];
  if (x < 4 << 8)
    steer(b, 32 << 8, y, 900);
  else if (x > 59 << 8)
    steer(b, 32 << 8, y, 900);
  if (y < 11 << 8)
    steer(b, x, 64 << 8, 900);
  else if (y > 117 << 8)
    steer(b, x, 64 << 8, 900);
}

static int32_t pickNectar() {
  for (int32_t t = 0; t < 6; t++) {
    const int32_t i = rndi(NCELL);
    if (K[i] == NECTAR && A[i] < FULL && rndi(30) + 6 + SIDE[i] >= ROW[i]) return i;
  }
  for (int32_t t = 0; t < 10; t++) {
    const int32_t i = rndi(NCELL);
    const int32_t k = K[i];
    if (!((k == EMPTY && A[i] == 0) || (k == NECTAR && A[i] < FULL))) continue;
    if (rndi(30) + 6 + SIDE[i] < ROW[i]) continue;
    if (broodAround(i) > 0 && rndi(4) != 0) continue;
    return i;
  }
  return -1;
}
static int32_t pickPollen(int32_t c) {
  for (int32_t t = 0; t < 10; t++) {
    const int32_t i = rndi(NCELL);
    const int32_t k = K[i];
    if (!((k == EMPTY && A[i] == 0) || (k == POLLEN && P[i] == c && A[i] < PFULL))) continue;
    const int32_t nb = broodAround(i);
    if (nb == 0 && rndi(6) != 0) continue;
    if (nb >= 3 && rndi(4) != 0) continue;
    return i;
  }
  return -1;
}

static void forager(int32_t pollen) {
  int32_t b = -1;
  for (int32_t j = FO0; j < HO0; j++)
    if (!bon[j]) {
      b = j;
      break;
    }
  if (b < 0) return;
  int32_t c = 0;
  if (pollen) {
    const int32_t nc = 1 + (((mv + 256) * 7) >> 9);
    c = rndi(nc > 8 ? 8 : nc);
  }
  const int32_t i = pollen ? pickPollen(c) : pickNectar();
  if (i < 0) return;
  const int32_t ox = rndi(13), oh = rndi(4096);
  place(b, ENTX + ((ox - 6) << 8), ENTY, 49152 + oh - 2048, ENTER, 0);
  btg[b] = i;
  bld[b] = (uint8_t)(pollen ? 2 + c : 1);
}

static inline int32_t houseTarget() { return HOUSE[nk]; }

static int32_t queenSeek() {
  const int32_t b = Q0;
  int32_t i = cellUnder(bx[b], by[b]);
  if (i < 0) i = 13 * NCOL + 5;
  const int32_t strong = qv + 256;
  int32_t best = -1, bs = -1;
  for (int32_t a = 0; a < 6; a++) {
    const int32_t j = NBR[i * 6 + a];
    if (j < 0) continue;
    for (int32_t c = -1; c < 6; c++) {
      const int32_t q = c < 0 ? j : NBR[j * 6 + c];
      if (q < 0 || K[q] != EMPTY || A[q] != 0) continue;
      const int32_t sc = ((broodAround(q) * strong) >> 6) + (c < 0 ? 12 : 0) + rndi(16);
      if (sc > bs) {
        bs = sc;
        best = q;
      }
    }
  }
  return best;
}

static void tickBees() {
  // the queen
  {
    const int32_t b = Q0;
    btm[b]--;
    const int32_t st = bst[b];
    if (st == WALK) {
      bh[b] = (bh[b] + ((rndi(256) - 128) * 3)) & 65535;
      const int32_t dx = bx[b] - (32 << 8), dy = by[b] - (84 << 8);
      if ((dx >> 8) * (dx >> 8) * 5 + (dy >> 8) * (dy >> 8) * 2 > 1800) steer(b, 32 << 8, 84 << 8, 500);
      fence(b);
      forward(b, 18);
      if (btm[b] <= 0) {
        const int32_t j = queenSeek();
        if (j >= 0) {
          bst[b] = SEEK;
          btg[b] = j;
          btm[b] = 400;
        } else
          btm[b] = 16 + rndi(30);
      }
    } else if (st == SEEK) {
      const int32_t j = btg[b];
      const int32_t d = steer(b, CX[j] << 8, CY[j] << 8, 900);
      forward(b, d > 2 ? 40 : 14);
      if (d < 3) {
        bst[b] = LAY;
        btm[b] = 16;
      } else if (btm[b] <= 0 || K[j] != EMPTY) {
        bst[b] = WALK;
        btm[b] = 30;
      }
    } else if (st == LAY) {
      if (btm[b] <= 0) {
        const int32_t j = btg[b];
        if (K[j] == EMPTY && A[j] == 0) {
          K[j] = EGG;
          A[j] = 0;
        }
        if (rndi(512) < 60 - (qv >> 3)) {
          bst[b] = REST;
          btm[b] = 120 + rndi(200);
        } else {
          bst[b] = WALK;
          btm[b] = 2 + rndi(40 - ((qv * 36) >> 8));
        }
      }
    } else if (st == REST) {
      if (btm[b] <= 0) {
        bst[b] = WALK;
        btm[b] = 30 + rndi(90);
      }
    }
  }
  // her attendants
  const int32_t qx = bx[Q0], qy = by[Q0];
  const bool still = bst[Q0] == REST || bst[Q0] == LAY;
  for (int32_t k = 0; k < 6; k++) {
    const int32_t b = AT0 + k;
    const int32_t ang = (bh[Q0] + 5461 + k * 10923) & 65535;
    const int32_t rr = still ? 10 : 13;
    const int32_t tx = qx + ((cosQ(ang) * rr) >> 6), ty = qy + ((sinQ(ang) * rr) >> 6);
    const int32_t d = steer(b, tx, ty, 800);
    if (d > 2)
      forward(b, d > 30 ? 30 : 16);
    else
      steer(b, qx, qy, 1200);
  }
  // foragers
  for (int32_t b = FO0; b < HO0; b++) {
    if (!bon[b]) continue;
    const int32_t st = bst[b];
    if (st == ENTER) {
      const int32_t j = btg[b];
      const int32_t d = steer(b, CX[j] << 8, CY[j] << 8, 900);
      forward(b, 58);
      if (d < 5) {
        bst[b] = DIP;
        btm[b] = 80 + rndi(60);
      }
    } else if (st == DIP) {
      if (--btm[b] <= 0) {
        const int32_t j = btg[b];
        const int32_t ld = bld[b];
        if (ld == 1) {
          if (K[j] == EMPTY && A[j] == 0) {
            K[j] = NECTAR;
            A[j] = 0;
            R[j] = 0;
          }
          if (K[j] == NECTAR) {
            A[j] += 200;
            if (A[j] > FULL) A[j] = FULL;
          }
        } else if (ld >= 2) {
          const int32_t c = ld - 2;
          if (K[j] == EMPTY && A[j] == 0) {
            K[j] = POLLEN;
            A[j] = 0;
            P[j] = (uint8_t)c;
          }
          if (K[j] == POLLEN) {
            A[j] += 300;
            if (A[j] > PFULL) A[j] = PFULL;
          }
        }
        bld[b] = 0;
        bst[b] = LEAVE;
        bh[b] = (bh[b] + 32768) & 65535;
      }
    } else if (st == LEAVE) {
      const int32_t d = steer(b, ENTX, ENTY + (3 << 8), 900);
      forward(b, 64);
      if (d < 6) bon[b] = 0;
    }
  }
  // house bees
  const int32_t want = houseTarget();
  int32_t have = 0;
  for (int32_t b = HO0; b < NB; b++)
    if (bon[b] && bst[b] != LEAVE) have++;
  if (have < want && (tk & 15) == 0) {
    for (int32_t b = HO0; b < NB; b++)
      if (!bon[b]) {
        const int32_t ox = rndi(13), oh = rndi(8192), ot = rndi(200);
        place(b, ENTX + ((ox - 6) << 8), ENTY, 49152 + oh - 4096, ENTER, 120 + ot);
        break;
      }
  } else if (have > want) {
    for (int32_t b = NB - 1; b >= HO0; b--)
      if (bon[b] && bst[b] != LEAVE) {
        bst[b] = LEAVE;
        break;
      }
  }
  for (int32_t b = HO0; b < NB; b++) {
    if (!bon[b]) continue;
    if (bag[b] < 1000) bag[b]++;
    const int32_t st = bst[b];
    if (st == LEAVE) {
      const int32_t d = steer(b, ENTX, ENTY + (3 << 8), 900);
      forward(b, 34);
      if (d < 6) bon[b] = 0;
      continue;
    }
    if (st == ENTER) {
      fence(b);
      forward(b, 30);
      if (--btm[b] <= 0) {
        bst[b] = WALK;
        btm[b] = 60;
      }
      continue;
    }
    if (st == WALK) {
      int32_t g = btg[b];
      if (g < 0 || steer(b, CX[g] << 8, CY[g] << 8, 160) < 9) {
        g = rndi(NCELL);
        btg[b] = g;
      }
      bh[b] = (bh[b] + ((rndi(256) - 128) * 4)) & 65535;
      fence(b);
      forward(b, 26);
    } else if (st == PAUSE) {
      if ((tk & 7) == 0) bh[b] = (bh[b] + ((rndi(256) - 128) * 4)) & 65535;
    }
    if (--btm[b] <= 0) {
      const int32_t u = rndi(256);
      if (st != WALK) {
        bst[b] = WALK;
        btm[b] = 60 + rndi(240);
      } else if (u < 90) {
        bst[b] = PAUSE;
        btm[b] = 60 + rndi(200);
      } else if (u < 170) {
        const int32_t i = cellUnder(bx[b] + ((cosQ(bh[b]) * 5) >> 6), by[b] + ((sinQ(bh[b]) * 5) >> 6));
        if (i >= 0 && (K[i] == LARVA || K[i] == NECTAR || K[i] == EMPTY)) {
          bst[b] = DIP;
          btm[b] = 90 + rndi(220);
        } else
          btm[b] = 40 + rndi(120);
      } else
        btm[b] = 60 + rndi(240);
    }
  }
}

static void hatchBee(int32_t i) {
  int32_t b = -1;
  for (int32_t j = HO0; j < NB; j++)
    if (!bon[j]) {
      b = j;
      break;
    }
  if (b < 0) return;
  int32_t old = -1, age = -1;
  for (int32_t j = HO0; j < NB; j++)
    if (bon[j] && bst[j] != LEAVE && bst[j] != ENTER && bag[j] > age) {
      age = bag[j];
      old = j;
    }
  const int32_t h = rndi(65536), t = rndi(120);
  place(b, CX[i] << 8, CY[i] << 8, h, PAUSE, 120 + t);
  bag[b] = 0;
  if (old >= 0) bst[old] = LEAVE;
}

static void tick() {
  tk++;
  const int32_t weak = qv < 0 ? -qv : 0;
  int32_t hc = 0, pc = 0;
  for (int32_t i = 0; i < NCELL; i++) {
    const int32_t k = K[i];
    if (k == HONEY || k == NECTAR)
      hc++;
    else if (k == POLLEN)
      pc++;
    if (k == EMPTY) {
      if (A[i] > 0) A[i]--;
    } else if (k == NECTAR) {
      if (R[i] < RIPE)
        R[i]++;
      else if (A[i] >= FULL - 200) {
        K[i] = HONEY;
        R[i] = 0;
        A[i] = 0;
      }
    } else if (k == HONEY) {
      if (R[i] < 255) R[i] += 2;
      if (A[i] < 60000) A[i]++;
    } else if (k == EGG) {
      if (++A[i] >= EGG_T) {
        K[i] = LARVA;
        A[i] = 0;
      }
    } else if (k == LARVA) {
      if (++A[i] >= LARVA_T) {
        K[i] = BROOD;
        A[i] = 0;
        R[i] = 0;
      } else if (weak > 0 && rndi(65536) < (weak >> 3)) {
        K[i] = EMPTY;
        A[i] = CLEAN_T >> 1;
      } else if (rndi(65536) < 60) {
        const int32_t j = nearCell(i);
        if (j >= 0) {
          const int32_t kj = K[j];
          if (kj == POLLEN) {
            A[j] -= 160;
            if (A[j] <= 0) {
              K[j] = EMPTY;
              A[j] = 0;
            }
          } else if (kj == NECTAR) {
            A[j] -= 160;
            if (A[j] <= 0) {
              K[j] = EMPTY;
              A[j] = 0;
            }
          } else if (kj == HONEY && R[j] >= 255) {
            K[j] = NECTAR;
            A[j] = FULL - 220;
            R[j] = RIPE;
          }
        }
      }
    } else if (k == BROOD) {
      if (R[i] < 255) R[i] += 3;
      if (++A[i] >= BROOD_T) {
        K[i] = HATCH;
        A[i] = 0;
      }
    } else if (k == HATCH) {
      if (++A[i] >= HATCH_T) {
        K[i] = EMPTY;
        A[i] = CLEAN_T;
        D[i] = (uint8_t)(D[i] + 18 > 210 ? 210 : D[i] + 18);
        hatchBee(i);
      }
    }
  }
  if (rndi(65536) < hc * 5) {
    for (int32_t t = 0; t < 6; t++) {
      const int32_t i = rndi(NCELL);
      if (K[i] != HONEY && K[i] != NECTAR) continue;
      const int32_t d0 = NBR[i * 6 + 4], d1 = NBR[i * 6 + 5];
      const bool edge = (d0 >= 0 && K[d0] != HONEY) || (d1 >= 0 && K[d1] != HONEY);
      if (!edge && rndi(4) != 0) continue;
      if (K[i] == HONEY) {
        if (R[i] < 255) continue;
        K[i] = NECTAR;
        A[i] = FULL - 250;
        R[i] = RIPE;
      } else {
        A[i] -= 250;
        if (A[i] <= 0) {
          K[i] = EMPTY;
          A[i] = 0;
        }
      }
      break;
    }
  }
  if (rndi(65536) < pc * 5) {
    for (int32_t t = 0; t < 6; t++) {
      const int32_t i = rndi(NCELL);
      if (K[i] != POLLEN) continue;
      A[i] -= 300;
      if (A[i] <= 0) {
        K[i] = EMPTY;
        A[i] = 0;
      }
      break;
    }
  }
  const int32_t pn = 160 + (((nv + 256) * 600) >> 8);
  if (rndi(65536) < pn) forager(0);
  const int32_t pp = 60 + (((mv + 256) * 170) >> 8);
  if (rndi(65536) < pp) forager(1);
  tickBees();
  c1 = (c1 + 3) & 65535;
  c2 = (c2 + 5) & 65535;
  if (--sunN <= 0) {
    sunT = 200 + rndwi(120);
    sunN = 600 + rndwi(2400);
  }
  if ((tk & 3) == 0) sun += sun < sunT ? 1 : sun > sunT ? -1 : 0;
}

static void initState() {
  rs = rnd32() | 1u;
  rw = rnd32() | 1u;
  layout();
  place(Q0, 32 << 8, 82 << 8, rndi(65536), WALK, 60);
  bag[Q0] = 1000;
  for (int32_t k = 0; k < 6; k++) {
    const int32_t h = rndi(65536);
    place(AT0 + k, (32 << 8) + ((cosQ(k * 10923) * 10) >> 6), (82 << 8) + ((sinQ(k * 10923) * 10) >> 6), h, FOLLOW, 0);
  }
  const int32_t n = houseTarget();
  for (int32_t b = HO0; b < HO0 + n; b++) {
    const int32_t x = rndi(52), y = rndi(100), h = rndi(65536), t = rndi(200);
    place(b, (6 + x) << 8, (14 + y) << 8, h, WALK, 1 + t);
  }
  for (int32_t t = 0; t < WARM; t++) tick();
}

void setup() { tables(); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &nectarK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &beesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &queenK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &meadowK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  nv = knob256(nectarK, -256, 256);
  int32_t n = (knob256(beesK, 0, 1024) + 128) >> 8;
  nk = n > 4 ? 4 : n;
  qv = knob256(queenK, -256, 256);
  mv = knob256(meadowK, -256, 256);
  if (!init) {
    init = 1;
    initState();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += (uint32_t)us;
  while (accu >= (uint32_t)TICK) {
    accu -= (uint32_t)TICK;
    tick();
  }
}

// ---- the picture ----

static inline uint8_t c8(int32_t v) { return (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v); }


static void drawBee(int32_t b) {
  const int32_t x_ = bx[b], y_ = by[b];
  const int32_t c = cosQ(bh[b]), sn = sinQ(bh[b]);
  const bool queen = b == Q0;
  const int32_t st = bst[b];
  const int32_t young = bag[b] < 600 ? 600 - bag[b] : 0;
  const bool dip = st == DIP || st == LAY;
  const int32_t tq = queen ? BNA : 0;
  const int32_t aLo = queen ? -164 : -116, aC = (aLo + 96) >> 1, aH = (96 - aLo) >> 1;
  const int32_t ac = c < 0 ? -c : c, as = sn < 0 ? -sn : sn;
  const int32_t ox = (aC * c) >> 14, oy = (aC * sn) >> 14;
  const int32_t ex = (aH * ac + 58 * as) >> 14, ey = (aH * as + 58 * ac) >> 14;
  const int32_t x0 = ((x_ >> 4) + ox - ex - 8) >> 4, x1 = (((x_ >> 4) + ox + ex - 8) >> 4) + 1;
  const int32_t y0 = ((y_ >> 4) + oy - ey - 8) >> 4, y1 = (((y_ >> 4) + oy + ey - 8) >> 4) + 1;
  const bool fan = st == PAUSE && ((int32_t)((tk + (uint32_t)(b * 7)) & 31)) < 3;
  const int32_t ld = bld[b];
  for (int32_t y = y0 < TOP - 2 ? TOP - 2 : y0; y <= y1 && y < H; y++) {
    const int32_t ry = (y << 4) + 8 - (y_ >> 4);
    int32_t xs = x0 < 0 ? 0 : x0, xe = x1 < W - 1 ? x1 : W - 1;
    const int32_t pa = aLo * 16384 - ry * sn, pb = 97 * 16384 - ry * sn;
    const int32_t qa = ry * c - 59 * 16384, qb = ry * c + 58 * 16384;
    int32_t lo = -4096, hi = 4096;
    if (c > 0) {
      lo = pa / c;
      hi = pb / c;
    } else if (c < 0) {
      lo = pb / c;
      hi = pa / c;
    } else if (pa > 0 || pb <= 0)
      continue;
    if (sn > 0) {
      const int32_t l2 = qa / sn, h2 = qb / sn;
      if (l2 > lo) lo = l2;
      if (h2 < hi) hi = h2;
    } else if (sn < 0) {
      const int32_t l2 = qb / sn, h2 = qa / sn;
      if (l2 > lo) lo = l2;
      if (h2 < hi) hi = h2;
    } else if (qa > 0 || qb < 0)
      continue;
    const int32_t bx4 = (x_ >> 4) - 8;
    const int32_t xl = ((lo + bx4) >> 4) - 1, xh = ((hi + bx4) >> 4) + 1;
    if (xl > xs) xs = xl;
    if (xh < xe) xe = xh;
    const int32_t rx0 = (xs << 4) + 8 - (x_ >> 4);
    int32_t aq = rx0 * c + ry * sn, wq = ry * c - rx0 * sn;
    const int32_t da = c << 4, dw = -sn << 4;
    for (int32_t x = xs; x <= xe; x++, aq += da, wq += dw) {
      const int32_t a = aq >> 14;
      const int32_t w = wq >> 14;
      if (a < aLo || a > 96 || w < -58 || w > 58) continue;
      const int32_t aw = w < 0 ? -w : w;
      const int32_t code = BT[((tq + ((a - BA0) >> 2)) << 4) + (aw >> 2)];
      if (code == 0) continue;
      const int32_t p = (y * W + x) * 3;
      const int32_t r0 = FB[p], g0 = FB[p + 1], b0 = FB[p + 2];
      int32_t r = r0, g = g0, bl = b0, cov = 0;
      int32_t m = code & 3;
      if (m) {
        cov = m;
        if (queen) {
          r = 168;
          g = 104;
          bl = 44;
        } else if (code & 64) {
          r = 46;
          g = 28;
          bl = 12;
        } else {
          r = 232 - (young >> 3);
          g = 150 - (young >> 4);
          bl = 34 + (young >> 3);
        }
        const int32_t sh = 256 - aw * 3;
        r = (r * sh) >> 8;
        g = (g * sh) >> 8;
        bl = (bl * sh) >> 8;
      }
      m = (code >> 2) & 3;
      if (m) {
        cov = m > cov ? m : cov;
        const int32_t f = (HS[y * W + x] >> 4) - 8;
        r = 128 + f + (young >> 4);
        g = 92 + f + (young >> 4);
        bl = 46 + f + (young >> 3);
      }
      if (!dip) {
        m = (code >> 4) & 3;
        if (m) {
          cov = m > cov ? m : cov;
          r = 30;
          g = 22;
          bl = 14;
        }
      }
      if (ld >= 2 && (code & 128)) {
        cov = 2;
        r = POLC[ld - 2][0];
        g = POLC[ld - 2][1];
        bl = POLC[ld - 2][2];
      }
      if (!queen && cov == 2 && (code & (fan ? 512 : 256))) {
        r += 34;
        g += 34;
        bl += 30;
      }
      if (cov == 2) {
        FB[p] = c8(r);
        FB[p + 1] = c8(g);
        FB[p + 2] = c8(bl);
      } else if (cov == 1) {
        FB[p] = c8((r + r0) >> 1);
        FB[p + 1] = c8((g + g0) >> 1);
        FB[p + 2] = c8((bl + b0) >> 1);
      }
    }
  }
}

// Each cell is painted into the comb picture only when something it is painted from has
// changed: its kind, its light, how dark its wax is, or what it holds.
static int32_t cellKey(int32_t i) {
  const int32_t k = K[i], a = A[i];
  if (k == EMPTY) return (a * 16) / CLEAN_T;
  if (k == NECTAR) {
    const int32_t lv = a > FULL ? FULL : a;
    return ((lv >> 3) << 1) | (lv > 500 ? 1 : 0);
  }
  if (k == HONEY) return ((38 + R[i]) / 9) | ((a > 6000 ? 30 : (a * 30) / 6000) << 9);
  if (k == POLLEN) return ((a > PFULL ? PFULL : a) >> 3) | (P[i] << 7);
  if (k == LARVA) return (a * 5) / LARVA_T;
  if (k == BROOD) return (38 + R[i]) / 9;
  if (k == HATCH) return (a * 6) / HATCH_T;
  return 0;
}

static void paintCell(int32_t i, int32_t L) {
  const int32_t k = K[i], dk = D[i];
  const int32_t xa = CX[i] - 4, ya = CY[i] - 4;
  for (int32_t y = ya < TOP ? TOP : ya; y <= CY[i] + 4 && y < BOT; y++)
    for (int32_t x = xa < 0 ? 0 : xa; x <= CX[i] + 4 && x < W; x++) {
      const int32_t p = y * W + x;
      if (CID[p] != i) continue;
      const int32_t q = p * 3;
      const int32_t wd = WD[p], dx = LX[p], dy = LY[p];
      int32_t r, g, b;
      const int32_t dome = wd > 26 ? 256 : 126 + wd * 5;
      if (wd <= 5) {
        const int32_t t = 150 + ((L * 60) >> 8);
        r = ((122 - (dk >> 2)) * t) >> 8;
        g = ((84 - (dk >> 2)) * t) >> 8;
        b = ((42 - (dk >> 3)) * t) >> 8;
      } else {
        const int32_t fl = ((10 + wd * 2) * (40 + ((L * (220 - dk)) >> 8))) >> 8;
        const int32_t fr = (200 * fl) >> 8, fg = (120 * fl) >> 8, fb = (44 * fl) >> 8;
        if (k == EMPTY) {
          r = fr;
          g = fg;
          b = fb;
          if (A[i] > 0) {
            const int32_t m = 256 - (((A[i] * 16) / CLEAN_T) << 3);
            r = (r * m) >> 8;
            g = (g * m) >> 8;
            b = (b * m) >> 8;
          }
        } else if (k == NECTAR) {
          const int32_t lv = A[i] > FULL ? FULL : A[i];
          const int32_t t = 60 + (lv >> 3) + ((L * (220 - (dk >> 1))) >> 10);
          const int32_t rim = wd < 10 ? 50 : 0;
          r = ((230 * t) >> 8) + rim;
          g = ((140 * t) >> 8) + rim;
          b = ((30 * t) >> 8) + (rim >> 2);
          if (dy == -1 && (dx == -1 || dx == 0) && lv > 500) {
            r = 255;
            g = 226;
            b = 150;
          }
        } else if (k == HONEY) {
          const int32_t cap = R[i];
          if (wd * 9 >= 30 + cap) {
            const int32_t t = 170 + ((L * 100) >> 9);
            r = (238 * t) >> 8;
            g = (150 * t) >> 8;
            b = (34 * t) >> 8;
          } else {
            const int32_t old = A[i] > 6000 ? 30 : (A[i] * 30) / 6000;
            const int32_t t = (dome * (214 + ((L * 40) >> 8))) >> 8;
            r = ((252 - old) * t) >> 8;
            g = ((232 - old * 2) * t) >> 8;
            b = ((160 - old * 3) * t) >> 8;
          }
        } else if (k == POLLEN) {
          const int32_t* pc = POLC[P[i]];
          const int32_t lv = A[i] > PFULL ? PFULL : A[i];
          const int32_t t = (((120 + (lv >> 3)) * dome) >> 8) * (232 + (HS[p] >> 3)) >> 8;
          r = (pc[0] * t) >> 8;
          g = (pc[1] * t) >> 8;
          b = (pc[2] * t) >> 8;
        } else if (k == EGG) {
          r = fr;
          g = fg;
          b = fb;
          if (dx == 0 && (dy == 0 || dy == -1)) {
            r = 246;
            g = 244;
            b = 228;
          }
        } else if (k == LARVA) {
          const int32_t rr = dx * dx + dy * dy;
          const int32_t sz = 1 + ((A[i] * 5) / LARVA_T);
          r = (fr + 200) >> 1;
          g = (fg + 190) >> 1;
          b = (fb + 150) >> 1;
          if (rr <= sz && (sz < 3 || rr >= sz - 3)) {
            r = 248;
            g = 242;
            b = 224;
          }
        } else {
          int32_t t = ((dome * (226 + ((-dx - dy) * 8))) >> 8) + (HS[p] >> 4) - 8;
          const int32_t cap = R[i];
          if (k == BROOD && wd * 9 >= 30 + cap) t = 80;
          r = ((214 - (dk >> 3)) * t) >> 8;
          g = ((188 - (dk >> 3)) * t) >> 8;
          b = ((150 - (dk >> 3)) * t) >> 8;
          if (k == HATCH) {
            const int32_t hole = (A[i] * 6) / HATCH_T;
            if (dx * dx + dy * dy <= hole) {
              const int32_t f = (HS[p] >> 4) - 8;
              r = 104 + f;
              g = 96 + f;
              b = 84 + f;
            }
          }
        }
      }
      CB[q] = c8(r);
      CB[q + 1] = c8(g);
      CB[q + 2] = c8(b);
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
  if (!painted) {
    painted = 1;
    for (int32_t i = 0; i < NCELL; i++) KEY1[i] = -1;
    for (int32_t y = 0; y < H; y++) {
      if (y >= TOP && y < BOT) continue;
      for (int32_t x = 0; x < W; x++) {
        const int32_t o = ((y < TOP ? y : y - BOT + TOP) * W + x) * 3, q = (y * W + x) * 3;
        CB[q] = WOOD[o];
        CB[q + 1] = WOOD[o + 1];
        CB[q + 2] = WOOD[o + 2];
      }
    }
  }
  for (int32_t i = 0; i < NCELL; i++) {
    const int32_t x = CX[i], y = CY[i];
    const int32_t L = (sun + ((sinQ(x * 610 + y * 230 + c1) * 26) >> 14) + ((sinQ(x * 380 - y * 410 + c2) * 18) >> 14)) & ~3;
    const int32_t k1 = K[i] | (L << 3) | (D[i] << 13), k2 = cellKey(i);
    if (k1 != KEY1[i] || k2 != KEY2[i]) {
      KEY1[i] = k1;
      KEY2[i] = k2;
      paintCell(i, L);
    }
  }
  memcpy(FB, CB, W * H * 3);
  for (int32_t b = HO0; b < NB; b++)
    if (bon[b]) drawBee(b);
  for (int32_t b = FO0; b < HO0; b++)
    if (bon[b]) drawBee(b);
  for (int32_t b = AT0; b < FO0; b++) drawBee(b);
  drawBee(Q0);
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int32_t q = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  PFCanvas::present();
}
}  // namespace HoneyArc
