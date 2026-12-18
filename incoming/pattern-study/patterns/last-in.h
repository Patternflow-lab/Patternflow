// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Last In
// Author:  patternflow-lab
// Lineage: original, pattern round 596
// Twin:    incoming/pattern-study/patterns/last-in.js (the JavaScript is the source of truth)
//
// The device's copy of Last In, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps and takes
// 88 KB from PFMem: the 24 KB frame, a 24 KB copy of the ground as it looks
// with its snow, the ground's kind, its snow, the yard slot under each LED, and
// two height maps. A tick moves fourteen trucks, each looking three LEDs ahead
// against every other truck, five gantries and two quay cranes through their
// steps, and settles the snow on one row in eight of the ground, repainting
// only the LEDs whose snow changed; the 96 roofs settle every eighth tick. A
// frame copies the ground in 32-bit words, draws the water with two sine reads
// an LED, then the boxes, each from six colours worked out once for it, the
// trucks and the cranes into the frame and the height map, each one's shadow
// swept tier by tier into the shadow map, one pass that darkens where the
// shadow stands above the surface, and three cloud shadows with one division a
// row. No libm call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LastIn {
const char* NAME = "Last In";
const char* const KNOB_LABELS[4] = {"Tier", "Cranes", "Berth", "Snow"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 900;
constexpr int32_t NBAY = 8, ROWS = 6, TMAX = 5, NSLOT = 2 * NBAY * ROWS;
constexpr int32_t BY0 = 8, BP = 14, BLEN = 13;
constexpr int32_t RX0[2] = {23, 43};
constexpr int32_t LANEX[3] = {14, 19, 60};
constexpr int32_t LEG[4] = {18, 41, 42, 63};
constexpr int32_t ROADT = 3, ROADB = 124;
constexpr int32_t TL = 17;
constexpr int32_t NT = 14;
constexpr int32_t NGM = 5;
constexpr int32_t MAXB = 620;
constexpr int32_t NDBM = 7;
constexpr int32_t NC = 3;
constexpr int32_t SX = 256, SY = 128;
constexpr int32_t PAINT[10][3] = {
    {176, 46, 34}, {124, 28, 44}, {34, 74, 168}, {64, 136, 196}, {18, 128, 122},
    {40, 118, 46}, {222, 108, 22}, {112, 62, 150}, {128, 130, 134}, {118, 70, 42},
};
constexpr int32_t NPAINT = 10;
constexpr int32_t CABS[6][3] = {{214, 214, 210}, {190, 40, 34}, {40, 70, 160}, {210, 170, 30}, {40, 110, 60}, {110, 112, 116}};
constexpr int32_t GROUND[6][3] = {
    {40, 40, 44}, {92, 88, 70}, {30, 30, 33}, {66, 66, 66}, {128, 126, 118}, {12, 32, 52},
};
constexpr int32_t SNOW[3] = {226, 232, 242};
constexpr int32_t L1 = ROADB - ROADT;

// knobs, opening where the Lab opens them
float tierK = 0.0f;
float cranesK = 2.0f;
float berthK = 0.0f;
float snowK = 0.06f;

static int16_t SN[4096];
static int32_t CLT[257];
static uint8_t* FB = nullptr;   // the frame
static uint8_t* GF = nullptr;   // the ground as it looks with its snow, redrawn where the snow changes
static uint8_t* GT = nullptr;   // the ground's kind
static uint8_t* SLT = nullptr;  // the yard slot an LED lies in, plus one
static uint8_t* G = nullptr;    // snow on the ground
static uint8_t* HM = nullptr;   // the height of what is drawn
static uint8_t* SHM = nullptr;  // the height of the shadow over it

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t tk = 0;
static int32_t T = 3, ng = 3, ndb = 4, cap = 0;
// boxes
static uint8_t COL[MAXB], BSN[MAXB];
static int8_t RES[MAXB];
static int16_t FREE[MAXB];
static int32_t nfree = 0;
// the yard
static uint8_t HT[NSLOT];
static int16_t STK[NSLOT * TMAX];
static uint8_t YRS[2 * NBAY];
// the ship
static int32_t shp = 0, shy = 0, shn = 0, sht = 0, shu = 0, shl = 0, line = 0;
static uint8_t DHT[NDBM * 3];
static int16_t DSTK[NDBM * 3 * 4];
static uint8_t DRU[NDBM], DRL[NDBM];
static int32_t nq = 0;
static int32_t QY[2], QX[2], QZ[2], QPH[2], QTM[2], QCAR[2], QTR[2], QLO[2], QHI[2], QSRC[2], QDST[2], QALT[2];
// gantries
static int32_t GB[NGM], GLO[NGM], GHI[NGM], GY[NGM], GX[NGM], GZ[NGM], GPH[NGM], GTM[NGM], GCAR[NGM], GTR[NGM];
static int32_t GBAY[NGM], GSRC[NGM], GDST[NGM], GMD[NGM];
// trucks
static int32_t TST[NT], TLN[NT], TS[NT], TSTOP[NT], TJOB[NT], TSTG[NT], TBOX[NT], TBAY[NT], TTGT[NT], TCAB[NT];
static int32_t TTM[NT * 2], TARR[NT], TV[NT], TQ[NT];
static int32_t gate = 0, shift = 0, burst = 0;
// light
static int32_t CX[NC], CY[NC], CRX[NC], CRY[NC];
static int32_t sph = 0, wph = 0;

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
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int32_t v = i * (2048 - i);
    const int32_t q = (int32_t)(((int64_t)v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t u = 256 - i;
    CLT[i] = (u * u * 80) >> 16;
  }
}

static void ground() {
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      int32_t t = 0;
      if (x < 12) t = 5;
      else if (x == 12) t = 4;
      else if (x < 18) t = (x == 13 || x == 17) ? 2 : 3;
      else if ((x == LEG[0] || x == LEG[1] || x == LEG[2] || x == LEG[3]) && y >= 6 && y < 122) t = 2;
      GT[p] = (uint8_t)t;
      SLT[p] = 0;
    }
  for (int32_t b = 0; b < 2; b++)
    for (int32_t bay = 0; bay < NBAY; bay++)
      for (int32_t r = 0; r < ROWS; r++) {
        const int32_t si = (b * NBAY + bay) * ROWS + r;
        const int32_t x0 = RX0[b] + r * 3, y0 = BY0 + bay * BP;
        for (int32_t y = y0; y < y0 + BLEN; y++)
          for (int32_t x = x0; x < x0 + 2; x++) SLT[y * W + x] = (uint8_t)(si + 1);
        GT[(y0 - 1) * W + x0] = 1;
        GT[(y0 - 1) * W + x0 + 1] = 1;
        GT[(y0 + BLEN) * W + x0] = 1;
        GT[(y0 + BLEN) * W + x0 + 1] = 1;
      }
  for (int32_t x = 13; x < W; x++)
    if ((x & 3) < 2) {
      GT[(ROADT - 2) * W + x] = 1;
      GT[(ROADB + 3) * W + x] = 1;
    }
}

// the ground's grain
static inline int32_t noi(int32_t p) {
  uint32_t h = (uint32_t)(p & 63) * 374761393u + (uint32_t)(p >> 6) * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int32_t)((h >> 24) & 7) - 3;
}
// one LED of ground with the snow on it
static inline void gpaint(int32_t p) {
  const int32_t* c = GROUND[GT[p]];
  const int32_t n = noi(p);
  const int32_t a = G[p];
  uint8_t* o = GF + p * 3;
  for (int32_t ch = 0; ch < 3; ch++) {
    int32_t v = c[ch] + n;
    v += ((SNOW[ch] - 14 - v) * a) >> 8;
    o[ch] = (uint8_t)v;
  }
}

// ---- boxes ----
static int32_t boxNew(int32_t c) {
  if (nfree <= 0) return -1;
  const int32_t id = FREE[--nfree];
  COL[id] = (uint8_t)c;
  BSN[id] = 0;
  RES[id] = -1;
  return id;
}
static void boxFree(int32_t id) {
  RES[id] = -1;
  FREE[nfree++] = (int16_t)id;
}
static inline int32_t slotOf(int32_t b, int32_t bay, int32_t r) { return (b * NBAY + bay) * ROWS + r; }
static void push(int32_t si, int32_t id) {
  if (HT[si]) {
    const int32_t u = STK[si * TMAX + HT[si] - 1] - 1;
    BSN[u] = (uint8_t)(BSN[u] >> 2);
  }
  STK[si * TMAX + HT[si]] = (int16_t)(id + 1);
  HT[si]++;
}
static int32_t pop(int32_t si) {
  HT[si]--;
  const int32_t id = STK[si * TMAX + HT[si]] - 1;
  STK[si * TMAX + HT[si]] = 0;
  return id;
}
static int32_t bayCount(int32_t b, int32_t bay) {
  int32_t n = 0;
  for (int32_t r = 0; r < ROWS; r++) n += HT[slotOf(b, bay, r)];
  return n;
}
static int32_t yardCount() {
  int32_t n = 0;
  for (int32_t i = 0; i < NSLOT; i++) n += HT[i];
  return n;
}
static int32_t gateColour() { return rndi(4) == 0 ? line : rndi(NPAINT); }

// ---- trucks ----
static inline int32_t L0(int32_t l) { return 70 - LANEX[l]; }
static inline int32_t PEND(int32_t l) { return L0(l) + L1 + 70 + TL - LANEX[l]; }
static inline int32_t ptX(int32_t l, int32_t d) {
  const int32_t a = L0(l);
  if (d <= a) return 70 - d;
  if (d <= a + L1) return LANEX[l];
  return LANEX[l] + d - a - L1;
}
static inline int32_t ptY(int32_t l, int32_t d) {
  const int32_t a = L0(l);
  if (d <= a) return ROADT;
  if (d <= a + L1) return ROADT + d - a;
  return ROADB;
}
static bool covers(int32_t j, int32_t seg, int32_t l, int32_t v) {
  const int32_t lj = TLN[j];
  const int32_t h = TS[j] >> 8, t = h - (TL - 1);
  const int32_t a = L0(lj);
  if (seg == 0) {
    if (t > a || h < 0) return false;
    const int32_t x0 = 70 - imin(h, a), x1 = 70 - imax(t, 0);
    return v >= x0 && v <= x1;
  }
  if (seg == 1) {
    if (lj != l) return false;
    const int32_t d0 = imax(t, a), d1 = imin(h, a + L1);
    if (d0 > d1) return false;
    return v >= ROADT + d0 - a && v <= ROADT + d1 - a;
  }
  const int32_t d0 = imax(t, a + L1);
  if (d0 > h) return false;
  return v >= LANEX[lj] + d0 - a - L1 && v <= LANEX[lj] + h - a - L1;
}
static bool blocked(int32_t i, int32_t d) {
  const int32_t l = TLN[i], a = L0(l);
  for (int32_t k = 0; k < 3; k++) {
    const int32_t e = d + k;
    int32_t seg, v;
    if (e <= a) {
      seg = 0;
      v = 70 - e;
    } else if (e <= a + L1) {
      seg = 1;
      v = ROADT + e - a;
    } else {
      seg = 2;
      v = LANEX[l] + e - a - L1;
    }
    for (int32_t j = 0; j < NT; j++) {
      if (j == i || TST[j] == 0 || TST[j] == 3) continue;
      if (covers(j, seg, l, v)) return true;
      if (seg == 2) {
        const int32_t lj = TLN[j];
        if (lj != l && (v == LANEX[lj] || v == LANEX[lj] + 1) && covers(j, 1, lj, ROADB)) return true;
      }
    }
  }
  return false;
}
static inline int32_t stopAt(int32_t l, int32_t y0) { return (L0(l) + y0 + 16 - ROADT) << 8; }

static int32_t truckNew() {
  for (int32_t j = 0; j < NT; j++) {
    if (TST[j] == 0 || TST[j] == 3) continue;
    for (int32_t x = 64; x <= 72; x += 4)
      if (covers(j, 0, 0, x)) return -1;
  }
  for (int32_t i = 0; i < NT; i++)
    if (TST[i] == 0) {
      TST[i] = 1;
      TS[i] = 0;
      TV[i] = 26;
      TBOX[i] = 0;
      TTGT[i] = -1;
      TSTG[i] = 0;
      TQ[i] = -1;
      TCAB[i] = rndi(6);
      return i;
    }
  return -1;
}
static int32_t jobBay() {
  const int32_t g = rndi(ng);
  return GB[g] * NBAY + GLO[g] + rndi(GHI[g] - GLO[g] + 1);
}
static int32_t pickBox() {
  for (int32_t tries = 0; tries < 12; tries++) {
    const int32_t k = jobBay();
    const int32_t si = k * ROWS + rndi(ROWS);
    const int32_t h = HT[si];
    if (!h) continue;
    const int32_t t = rndi(h);
    const int32_t id = STK[si * TMAX + t] - 1;
    if (RES[id] >= 0) continue;
    return si * TMAX + t;
  }
  return -1;
}
static int32_t roomBay() {
  const int32_t lim = ROWS * T - (T - 1);
  for (int32_t tries = 0; tries < 12; tries++) {
    const int32_t k = jobBay();
    if (bayCount(k >> 3, k & 7) + YRS[k] < lim) return k;
  }
  return -1;
}
static void sendPick(int32_t i, int32_t at) {
  const int32_t si = at / TMAX;
  const int32_t b = si / (NBAY * ROWS), bay = (si / ROWS) % NBAY;
  const int32_t id = STK[at] - 1;
  RES[id] = (int8_t)i;
  TTGT[i] = id;
  TLN[i] = 1 + b;
  TBAY[i] = bay;
  TSTOP[i] = stopAt(1 + b, BY0 + bay * BP);
}
static void sendDrop(int32_t i, int32_t k) {
  YRS[k]++;
  TLN[i] = 1 + (k >> 3);
  TBAY[i] = k & 7;
  TSTOP[i] = stopAt(1 + (k >> 3), BY0 + (k & 7) * BP);
}
static bool gateTruck() {
  const int32_t cp = 2 * NBAY * ROWS * T;
  int32_t pend = 0;
  for (int32_t k = 0; k < 2 * NBAY; k++) pend += YRS[k];
  const int32_t fill = yardCount() + pend;
  const int32_t want = (cp * 150) >> 8;
  const bool drop = rndi(256) < (fill < want ? 200 : 56);
  if (drop) {
    const int32_t k = roomBay();
    if (k < 0) return false;
    const int32_t id = boxNew(gateColour());
    if (id < 0) return false;
    const int32_t i = truckNew();
    if (i < 0) {
      boxFree(id);
      return false;
    }
    TJOB[i] = 1;
    TBOX[i] = id + 1;
    BSN[id] = (uint8_t)((cap * rndi(128)) >> 8);
    sendDrop(i, k);
    return true;
  }
  const int32_t at = pickBox();
  if (at < 0) return false;
  const int32_t i = truckNew();
  if (i < 0) return false;
  TJOB[i] = 0;
  sendPick(i, at);
  return true;
}

// ---- the ship ----
static inline int32_t shipLen(int32_t n) { return n * BP + 16; }
static inline int32_t shipTop() { return shy >> 8; }
static inline int32_t deckY0(int32_t db) { return shipTop() + 7 + db * BP; }
static void shipNew() {
  shn = ndb;
  nq = shn >= 5 ? 2 : 1;
  line = rndi(NPAINT);
  memset(DHT, 0, sizeof(DHT));
  memset(DSTK, 0, sizeof(DSTK));
  memset(DRU, 0, sizeof(DRU));
  memset(DRL, 0, sizeof(DRL));
  int32_t n = 0;
  for (int32_t k = 0; k < shn * 3; k++) {
    const int32_t h = 1 + rndi(4);
    for (int32_t t = 0; t < h; t++) {
      const int32_t id = boxNew(rndi(8) < 5 ? line : rndi(NPAINT));
      if (id < 0) break;
      BSN[id] = 0;
      DSTK[k * 4 + DHT[k]] = (int16_t)(id + 1);
      DHT[k]++;
      n++;
    }
  }
  shu = (n * 160) >> 8;
  shl = (n * 130) >> 8;
  for (int32_t q = 0; q < nq; q++) {
    QLO[q] = nq == 1 ? 0 : q == 0 ? 0 : shn >> 1;
    QHI[q] = nq == 1 ? shn - 1 : q == 0 ? (shn >> 1) - 1 : shn - 1;
    QPH[q] = 0;
    QCAR[q] = 0;
    QTR[q] = -1;
    QALT[q] = 0;
  }
}
static void shipClear() {
  for (int32_t k = 0; k < NDBM * 3; k++)
    while (DHT[k] > 0) {
      DHT[k]--;
      boxFree(DSTK[k * 4 + DHT[k]] - 1);
      DSTK[k * 4 + DHT[k]] = 0;
    }
  shn = 0;
}
static inline int32_t deckCount(int32_t db) { return DHT[db * 3] + DHT[db * 3 + 1] + DHT[db * 3 + 2]; }
static void shipTrucks() {
  for (int32_t q = 0; q < nq; q++) {
    int32_t pend = 0;
    for (int32_t i = 0; i < NT; i++)
      if (TST[i] != 0 && TQ[i] == q) pend++;
    if (pend >= 2) continue;
    const bool unload = shu > 0 && (QALT[q] == 0 || shl == 0);
    if (unload) {
      int32_t best = -1, bv = 0;
      for (int32_t db = QLO[q]; db <= QHI[q]; db++) {
        const int32_t v = deckCount(db) - DRU[db];
        if (v > bv) {
          bv = v;
          best = db;
        }
      }
      if (best < 0) {
        shu = 0;
        continue;
      }
      const int32_t i = truckNew();
      if (i < 0) return;
      DRU[best]++;
      shu--;
      TJOB[i] = 2;
      TQ[i] = q;
      TLN[i] = 0;
      TBAY[i] = best;
      TSTOP[i] = stopAt(0, deckY0(best));
      QALT[q] = 1;
    } else if (shl > 0) {
      int32_t best = -1, bv = 0;
      for (int32_t db = QLO[q]; db <= QHI[q]; db++) {
        const int32_t v = 12 - deckCount(db) - DRL[db];
        if (v > bv) {
          bv = v;
          best = db;
        }
      }
      if (best < 0) continue;
      const int32_t at = pickBox();
      if (at < 0) continue;
      const int32_t i = truckNew();
      if (i < 0) return;
      DRL[best]++;
      shl--;
      TJOB[i] = 3;
      TQ[i] = q;
      sendPick(i, at);
      TBAY[i] = ((at / TMAX) / ROWS) % NBAY;
      TTM[i] = best;
      QALT[q] = 0;
    }
  }
}

static void release(int32_t i) {
  if (TBOX[i]) {
    if (TLN[i] > 0 && (TJOB[i] == 1 || TSTG[i] == 1)) YRS[(TLN[i] - 1) * NBAY + TBAY[i]]--;
  } else {
    if (TTGT[i] >= 0) RES[TTGT[i]] = -1;
    TTGT[i] = -1;
    if (TJOB[i] == 3) {
      const int32_t db = TTM[i];
      if (shp && db < shn && DRL[db] > 0) DRL[db]--;
      TSTG[i] = 1;
      TQ[i] = -1;
    }
  }
  TST[i] = 1;
  TSTOP[i] = -1;
}
static bool covered(int32_t l, int32_t bay) {
  if (l == 0) return true;
  for (int32_t g = 0; g < ng; g++)
    if (GB[g] == l - 1 && bay >= GLO[g] && bay <= GHI[g]) return true;
  return false;
}

// ---- the cranes ----
static int32_t bestRow(int32_t b, int32_t bay, int32_t excl, int32_t lim) {
  int32_t best = -1, bv = 1 << 20;
  for (int32_t r = 0; r < ROWS; r++) {
    if (r == excl) continue;
    const int32_t h = HT[slotOf(b, bay, r)];
    if (h >= lim) continue;
    const int32_t d = excl < 0 ? 0 : r > excl ? r - excl : excl - r;
    const int32_t v = h * 16 + d;
    if (v < bv) {
      bv = v;
      best = r;
    }
  }
  return best;
}
static inline int32_t rowX(int32_t b, int32_t r) { return ((RX0[b] + r * 3) << 8) + 128; }
static inline int32_t laneX(int32_t l) { return (LANEX[l] << 8) + 128; }
static inline int32_t bayY(int32_t bay) { return ((BY0 + bay * BP + 6) << 8) + 128; }
static inline int32_t step(int32_t v, int32_t to, int32_t d) {
  return v < to ? (to - v > d ? v + d : to) : (v - to > d ? v - d : to);
}
static bool gantryPlan(int32_t g) {
  const int32_t b = GB[g], bay = GBAY[g], i = GTR[g];
  if (i >= 0 && GMD[g] == 0) {
    const int32_t id = TTGT[i];
    for (int32_t r = 0; r < ROWS; r++) {
      const int32_t si = slotOf(b, bay, r);
      for (int32_t t = 0; t < HT[si]; t++)
        if (STK[si * TMAX + t] - 1 == id) {
          GSRC[g] = r;
          if (t == HT[si] - 1) GDST[g] = 6;
          else {
            int32_t d = bestRow(b, bay, r, T);
            if (d < 0) d = bestRow(b, bay, r, TMAX);
            GDST[g] = d;
          }
          return GDST[g] >= 0;
        }
    }
    return false;
  }
  if (i >= 0) {
    int32_t d = bestRow(b, bay, -1, T);
    if (d < 0) d = bestRow(b, bay, -1, TMAX);
    GSRC[g] = 6;
    GDST[g] = d;
    return d >= 0;
  }
  return false;
}
static void gantryIdle(int32_t g) {
  const int32_t b = GB[g];
  int32_t best = -1, ba = 1 << 30;
  for (int32_t i = 0; i < NT; i++)
    if (TST[i] == 2 && TLN[i] == 1 + b && TBAY[i] >= GLO[g] && TBAY[i] <= GHI[g] && TARR[i] < ba) {
      ba = TARR[i];
      best = i;
    }
  if (best >= 0) {
    GTR[g] = best;
    GBAY[g] = TBAY[best];
    GMD[g] = TBOX[best] ? 1 : 0;
    if (gantryPlan(g)) {
      GPH[g] = 1;
      return;
    }
    GTR[g] = -1;
    release(best);
    return;
  }
  for (int32_t bay = GLO[g]; bay <= GHI[g]; bay++)
    for (int32_t r = 0; r < ROWS; r++)
      if (HT[slotOf(b, bay, r)] > T) {
        const int32_t d = bestRow(b, bay, r, T);
        if (d < 0) continue;
        GTR[g] = -1;
        GBAY[g] = bay;
        GMD[g] = 2;
        GSRC[g] = r;
        GDST[g] = d;
        GPH[g] = 1;
        return;
      }
}
static void gantryTick(int32_t g) {
  const int32_t b = GB[g];
  const int32_t ph = GPH[g];
  if (ph == 0) {
    gantryIdle(g);
    return;
  }
  const int32_t bay = GBAY[g];
  const int32_t clear = (T + 1) << 8;
  auto xOf = [&](int32_t r) { return r == 6 ? laneX(1 + b) : rowX(b, r); };
  auto lvlOf = [&](int32_t r, bool carrying) {
    return r == 6 ? 2 << 8 : (HT[slotOf(b, bay, r)] + (carrying ? 1 : 0)) << 8;
  };
  if (ph == 1) {
    GY[g] = step(GY[g], bayY(bay), 64);
    if (GY[g] == bayY(bay)) GPH[g] = 2;
  } else if (ph == 2) {
    GX[g] = step(GX[g], xOf(GSRC[g]), 72);
    GZ[g] = step(GZ[g], clear, 18);
    if (GX[g] == xOf(GSRC[g])) GPH[g] = 3;
  } else if (ph == 3) {
    const int32_t to = lvlOf(GSRC[g], false);
    GZ[g] = step(GZ[g], to, 18);
    if (GZ[g] == to) {
      GPH[g] = 4;
      GTM[g] = 10;
    }
  } else if (ph == 4) {
    if (--GTM[g] <= 0) {
      const int32_t r = GSRC[g];
      if (r == 6) {
        const int32_t i = GTR[g];
        GCAR[g] = TBOX[i];
        TBOX[i] = 0;
      } else
        GCAR[g] = pop(slotOf(b, bay, r)) + 1;
      BSN[GCAR[g] - 1] >>= 1;
      GPH[g] = 5;
    }
  } else if (ph == 5) {
    GZ[g] = step(GZ[g], clear, 18);
    if (GZ[g] == clear) GPH[g] = 6;
  } else if (ph == 6) {
    GX[g] = step(GX[g], xOf(GDST[g]), 72);
    if (GX[g] == xOf(GDST[g])) GPH[g] = 7;
  } else if (ph == 7) {
    const int32_t to = lvlOf(GDST[g], true);
    GZ[g] = step(GZ[g], to, 18);
    if (GZ[g] == to) {
      GPH[g] = 8;
      GTM[g] = 10;
    }
  } else if (ph == 8) {
    if (--GTM[g] <= 0) {
      const int32_t r = GDST[g], id = GCAR[g] - 1;
      GCAR[g] = 0;
      if (r == 6) {
        const int32_t i = GTR[g];
        TBOX[i] = id + 1;
        RES[id] = -1;
      } else
        push(slotOf(b, bay, r), id);
      GPH[g] = 9;
    }
  } else if (ph == 9) {
    GZ[g] = step(GZ[g], clear, 18);
    if (GZ[g] == clear) {
      const int32_t i = GTR[g];
      if (GMD[g] == 2) GPH[g] = 0;
      else if ((GMD[g] == 0 && GDST[g] == 6) || GMD[g] == 1) {
        if (GMD[g] == 1) YRS[b * NBAY + bay]--;
        TST[i] = 1;
        TSTOP[i] = -1;
        GTR[g] = -1;
        GPH[g] = 0;
      } else if (gantryPlan(g))
        GPH[g] = 2;
      else
        GPH[g] = 0;
    }
  }
}
static void gantryDrop(int32_t g) {
  const int32_t i = GTR[g];
  if (GCAR[g]) {
    const int32_t id = GCAR[g] - 1;
    GCAR[g] = 0;
    const int32_t b = GB[g], bay = GBAY[g];
    if (GDST[g] == 6 && i >= 0) {
      TBOX[i] = id + 1;
      RES[id] = -1;
    } else {
      const int32_t r = bestRow(b, bay, -1, TMAX);
      if (r >= 0) push(slotOf(b, bay, r), id);
      else {
        if (RES[id] >= 0) TTGT[RES[id]] = -1;
        boxFree(id);
      }
    }
  }
  if (i >= 0) {
    if (GMD[g] == 0 && TBOX[i]) {
      TST[i] = 1;
      TSTOP[i] = -1;
    } else if (GMD[g] == 1 && !TBOX[i]) {
      YRS[GB[g] * NBAY + GBAY[g]]--;
      TST[i] = 1;
      TSTOP[i] = -1;
    }
  }
  GTR[g] = -1;
  GPH[g] = 0;
}
static void gantriesSet(int32_t n) {
  for (int32_t g = n; g < ng; g++) gantryDrop(g);
  for (int32_t g = 0; g < NGM; g++) {
    if (g >= n) continue;
    const int32_t b = g & 1;
    const int32_t nb = (n + 1 - b) >> 1;
    const int32_t k = g >> 1;
    const int32_t lo = (k * NBAY) / nb, hi = ((k + 1) * NBAY) / nb - 1;
    if (g >= ng || GB[g] != b || GLO[g] != lo || GHI[g] != hi) {
      if (g < ng) gantryDrop(g);
      GB[g] = b;
      GLO[g] = lo;
      GHI[g] = hi;
      if (g >= ng) {
        GY[g] = bayY((lo + hi) >> 1);
        GX[g] = rowX(b, 2);
        GZ[g] = (TMAX + 1) << 8;
      }
    }
  }
  ng = n;
}
static void quayTick(int32_t q) {
  const int32_t ph = QPH[q];
  const int32_t clear = 6 << 8;
  auto xOf = [&](int32_t r) { return r == 6 ? laneX(0) : ((2 + r * 3) << 8) + 128; };
  const int32_t db = QTR[q] >= 0 ? TBAY[QTR[q]] : 0;
  auto lvlOf = [&](int32_t r, bool carrying) {
    return r == 6 ? 2 << 8 : (1 + DHT[db * 3 + r] + (carrying ? 1 : 0)) << 8;
  };
  if (q >= nq) {
    QY[q] = step(QY[q], q == 0 ? 14 << 8 : (H - 14) << 8, 26);
    QX[q] = step(QX[q], laneX(0), 51);
    QZ[q] = step(QZ[q], clear, 14);
    return;
  }
  if (ph == 0) {
    if (shp != 2) {
      QX[q] = step(QX[q], laneX(0), 51);
      return;
    }
    int32_t best = -1, ba = 1 << 30;
    for (int32_t i = 0; i < NT; i++)
      if (TST[i] == 2 && TLN[i] == 0 && TQ[i] == q && TARR[i] < ba) {
        ba = TARR[i];
        best = i;
      }
    if (best < 0) return;
    QTR[q] = best;
    const int32_t d = TBAY[best];
    if (TBOX[best]) {
      int32_t r = 0;
      for (int32_t k = 1; k < 3; k++)
        if (DHT[d * 3 + k] < DHT[d * 3 + r]) r = k;
      QSRC[q] = 6;
      QDST[q] = r;
    } else {
      int32_t r = 0;
      for (int32_t k = 1; k < 3; k++)
        if (DHT[d * 3 + k] > DHT[d * 3 + r]) r = k;
      QSRC[q] = r;
      QDST[q] = 6;
    }
    QPH[q] = 1;
    return;
  }
  const int32_t yTo = ((deckY0(db) + 6) << 8) + 128;
  if (ph == 1) {
    QY[q] = step(QY[q], yTo, 26);
    QZ[q] = step(QZ[q], clear, 12);
    if (QY[q] == yTo) QPH[q] = 2;
  } else if (ph == 2) {
    QX[q] = step(QX[q], xOf(QSRC[q]), 64);
    if (QX[q] == xOf(QSRC[q])) QPH[q] = 3;
  } else if (ph == 3) {
    const int32_t to = lvlOf(QSRC[q], false);
    QZ[q] = step(QZ[q], to, 14);
    if (QZ[q] == to) {
      QPH[q] = 4;
      QTM[q] = 8;
    }
  } else if (ph == 4) {
    if (--QTM[q] <= 0) {
      const int32_t r = QSRC[q];
      if (r == 6) {
        const int32_t i = QTR[q];
        QCAR[q] = TBOX[i];
        TBOX[i] = 0;
      } else {
        const int32_t k = db * 3 + r;
        if (DHT[k] > 0) {
          DHT[k]--;
          QCAR[q] = DSTK[k * 4 + DHT[k]];
          DSTK[k * 4 + DHT[k]] = 0;
        }
        if (DRU[db] > 0) DRU[db]--;
      }
      QPH[q] = 5;
    }
  } else if (ph == 5) {
    QZ[q] = step(QZ[q], clear, 14);
    if (QZ[q] == clear) QPH[q] = 6;
  } else if (ph == 6) {
    QX[q] = step(QX[q], xOf(QDST[q]), 64);
    if (QX[q] == xOf(QDST[q])) QPH[q] = 7;
  } else if (ph == 7) {
    const int32_t to = lvlOf(QDST[q], true);
    QZ[q] = step(QZ[q], to, 14);
    if (QZ[q] == to) {
      QPH[q] = 8;
      QTM[q] = 8;
    }
  } else if (ph == 8) {
    if (--QTM[q] <= 0) {
      const int32_t r = QDST[q], v = QCAR[q];
      QCAR[q] = 0;
      const int32_t i = QTR[q];
      if (r == 6) TBOX[i] = v;
      else if (v) {
        const int32_t k = db * 3 + r;
        if (DHT[k] < 4) {
          DSTK[k * 4 + DHT[k]] = (int16_t)v;
          DHT[k]++;
        } else
          boxFree(v - 1);
        if (DRL[db] > 0) DRL[db]--;
      }
      TST[i] = 1;
      TSTOP[i] = -1;
      if (TJOB[i] == 3) TQ[i] = -1;
      QTR[q] = -1;
      QPH[q] = 9;
    }
  } else if (ph == 9) {
    QZ[q] = step(QZ[q], clear, 14);
    if (QZ[q] == clear) QPH[q] = 0;
  }
}
static void shipTick() {
  const int32_t want = ndb;
  if (shp == 0) {
    if (want > 0 && --sht <= 0) {
      shipNew();
      shp = 1;
      shy = (H + 2) << 8;
    }
    return;
  }
  const int32_t top = ((H - shipLen(shn)) >> 1) << 8;
  if (shp == 1) {
    shy = step(shy, top, 38);
    for (int32_t q = 0; q < nq; q++) QY[q] = step(QY[q], ((deckY0(QLO[q]) + 6) << 8) + 128, 38);
    if (shy == top) shp = 2;
  } else if (shp == 2) {
    if (want == 0) {
      shu = 0;
      shl = 0;
    }
    shipTrucks();
    int32_t busy = shu + shl;
    for (int32_t i = 0; i < NT; i++)
      if (TST[i] != 0 && TQ[i] >= 0) busy++;
    for (int32_t q = 0; q < nq; q++)
      if (QPH[q] != 0) busy++;
    if (!busy) {
      shp = 3;
      sht = 0;
    }
  } else if (shp == 3) {
    if (++sht > 60) shy -= 38;
    if ((shy >> 8) + shipLen(shn) < -2) {
      shipClear();
      shp = 0;
      nq = 0;
      sht = 300 + rndi(600);
    }
  }
}

// ---- a tick ----
static void truckTick(int32_t i) {
  const int32_t st = TST[i];
  if (st == 3) {
    if (--TTM[i] > 0) return;
    TST[i] = 1;
    TS[i] = 0;
    TV[i] = 26;
    TSTG[i] = 1;
    if (TJOB[i] == 2) {
      const int32_t k = TBOX[i] ? roomBay() : -1;
      if (k < 0) {
        if (TBOX[i]) boxFree(TBOX[i] - 1);
        TBOX[i] = 0;
        TLN[i] = 2;
        TSTOP[i] = -1;
      } else
        sendDrop(i, k);
      TQ[i] = -1;
    } else {
      const int32_t db = TTM[i + NT];
      if (shp == 2 && db < shn) {
        TLN[i] = 0;
        TBAY[i] = db;
        TSTOP[i] = stopAt(0, deckY0(db));
      } else {
        TLN[i] = 0;
        TSTOP[i] = -1;
        TQ[i] = -1;
      }
    }
    return;
  }
  if (st == 2) {
    if (!covered(TLN[i], TBAY[i])) release(i);
    return;
  }
  if (st != 1) return;
  const int32_t sp = TS[i];
  int32_t vt = 51;
  if (TSTOP[i] >= 0) {
    const int32_t d = TSTOP[i] - sp;
    if (d <= 32) {
      TS[i] = TSTOP[i];
      TST[i] = 2;
      TV[i] = 0;
      TARR[i] = tk;
      return;
    }
    const int32_t v2 = (d >> 4) + 6;
    if (v2 < vt) vt = v2;
  }
  int32_t v = TV[i] + 2;
  if (v > vt) v = vt;
  if (blocked(i, (sp + v + 255) >> 8)) v = 0;
  TV[i] = v;
  TS[i] = sp + v;
  const int32_t l = TLN[i];
  for (int32_t k = 1; k < TL; k += 6) {
    const int32_t d = (TS[i] >> 8) - k;
    const int32_t x = ptX(l, d), y = ptY(l, d);
    const bool dn = d > L0(l) && d <= L0(l) + L1;
    for (int32_t c = 0; c < 2; c++) {
      const int32_t xx = dn ? x + c : x, yy = dn ? y : y + c;
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      const int32_t p = yy * W + xx;
      G[p] = (uint8_t)(G[p] > 40 ? G[p] - 40 : 0);
      gpaint(p);
    }
  }
  if ((TS[i] >> 8) >= PEND(l)) {
    const int32_t j = TJOB[i];
    if ((j == 2 || j == 3) && TSTG[i] == 0) {
      TST[i] = 3;
      TTM[i + NT] = TTM[i];
      TTM[i] = 120 + rndi(200);
    } else {
      if (TBOX[i]) boxFree(TBOX[i] - 1);
      TBOX[i] = 0;
      TST[i] = 0;
      TQ[i] = -1;
    }
  }
}
static inline int32_t settle(int32_t v, int32_t to, int32_t rate) {
  const int32_t d = to - v;
  if (!d) return v;
  int32_t st = (d * rate) >> 11;
  if (!st) st = d > 0 ? 1 : -1;
  return v + st;
}
static void snowTick() {
  const int32_t spell = 128 + (SN[wph >> 12] >> 7);
  const int32_t rate = 32 + ((cap * spell) >> 8);
  const int32_t ph = tk & 7;
  const int32_t gc = (cap * 230) >> 8;
  for (int32_t y = ph; y < H; y += 8)
    for (int32_t p = y * W + 12; p < y * W + W; p++) {
      const int32_t si = SLT[p];
      const int32_t to = (si && HT[si - 1]) ? 0 : gc;
      const int32_t v = G[p];
      if (v == to) continue;
      G[p] = (uint8_t)settle(v, to, rate);
      gpaint(p);
    }
  if (ph) return;
  for (int32_t si = 0; si < NSLOT; si++) {
    const int32_t h = HT[si];
    if (!h) continue;
    const int32_t id = STK[si * TMAX + h - 1] - 1;
    BSN[id] = (uint8_t)settle(BSN[id], cap, rate);
  }
  if (shp) {
    for (int32_t k = 0; k < shn * 3; k++) {
      const int32_t h = DHT[k];
      if (!h) continue;
      const int32_t id = DSTK[k * 4 + h - 1] - 1;
      BSN[id] = (uint8_t)settle(BSN[id], cap, rate);
    }
  }
}
static void tick() {
  tk++;
  if (--gate <= 0) {
    const bool ok = gateTruck();
    const int32_t gi = 600 / ng;
    gate = ok ? gi + rndi(gi) : 20;
    if (burst > 0) {
      burst--;
      gate = ok ? 40 + rndi(30) : 20;
    }
  }
  if (--shift <= 0) {
    burst = 3 + rndi(4);
    shift = 7200 + rndi(5400);
  }
  for (int32_t i = 0; i < NT; i++) truckTick(i);
  for (int32_t g = 0; g < ng; g++) gantryTick(g);
  shipTick();
  for (int32_t q = 0; q < 2; q++) quayTick(q);
  snowTick();
  for (int32_t c = 0; c < NC; c++) {
    CX[c] += 7;
    CY[c] += 11;
    if ((CY[c] >> 8) - CRY[c] > H || (CX[c] >> 8) - CRX[c] > W) {
      CRX[c] = 18 + rndi(16);
      CRY[c] = 26 + rndi(22);
      if (rndi(2)) {
        CX[c] = (rndi(W + 20) - 20) * 256;
        CY[c] = -CRY[c] * 256;
      } else {
        CX[c] = -CRX[c] * 256;
        CY[c] = (rndi(H) - 20) * 256;
      }
    }
  }
  wph = (wph + 173) & 0xffffff;
  sph = (sph + 1931) & 0xffffff;
}

// ---- the opening ----
static void opening(int32_t n0) {
  for (int32_t i = 0; i < MAXB; i++) {
    FREE[i] = (int16_t)(MAXB - 1 - i);
    RES[i] = -1;
  }
  nfree = MAXB;
  for (int32_t i = 0; i < NT; i++) TQ[i] = -1;
  const int32_t fillTo = (ROWS * T * 150) >> 8;
  for (int32_t k = 0; k < 2 * NBAY; k++) {
    const int32_t b = k >> 3, bay = k & 7;
    const int32_t ln = rndi(NPAINT);
    const int32_t n = fillTo - 3 + rndi(7);
    for (int32_t m = 0; m < n; m++) {
      const int32_t ex = rndi(ROWS);
      const int32_t r = bestRow(b, bay, ex, T);
      if (r < 0) break;
      const int32_t si = slotOf(b, bay, r);
      if (HT[si] >= T) continue;
      const int32_t id = boxNew(rndi(3) == 0 ? ln : rndi(NPAINT));
      if (id < 0) break;
      BSN[id] = (uint8_t)((cap * (64 + rndi(192))) >> 8);
      push(si, id);
    }
    for (int32_t m = 0; m < 6; m++) {
      const int32_t a = slotOf(b, bay, rndi(ROWS));
      const int32_t c = slotOf(b, bay, rndi(ROWS));
      if (HT[a] > 1 && HT[c] < T) push(c, pop(a));
    }
  }
  for (int32_t p = 0; p < W * H; p++) {
    G[p] = (uint8_t)(GT[p] == 5 ? 0 : (cap * (150 + noi(p) * 16)) >> 8);
    if (GT[p] != 5) gpaint(p);
  }
  gantriesSet(n0);
  for (int32_t g = 0; g < ng; g++) GY[g] = bayY(GLO[g] + rndi(GHI[g] - GLO[g] + 1));
  if (ndb > 0) {
    shipNew();
    shp = 2;
    shy = ((H - shipLen(shn)) >> 1) << 8;
    for (int32_t q = 0; q < nq; q++) {
      QY[q] = ((deckY0(QLO[q]) + 6) << 8) + 128;
      QX[q] = laneX(0);
    }
  } else
    sht = 200;
  for (int32_t q = nq; q < 2; q++) {
    QY[q] = q == 0 ? 14 << 8 : (H - 14) << 8;
    QX[q] = laneX(0);
  }
  for (int32_t q = 0; q < 2; q++) {
    QZ[q] = 6 << 8;
    QTR[q] = -1;
  }
  for (int32_t c = 0; c < NC; c++) {
    CRX[c] = 18 + rndi(16);
    CRY[c] = 26 + rndi(22);
    CX[c] = (rndi(W + 40) - 20) * 256;
    CY[c] = (c * 60 - 40 + rndi(30)) * 256;
  }
  gate = 1;
  shift = 3600 + rndi(3600);
  wph = rndi(65536) << 8;
  sph = rndi(65536) << 8;
}

void setup() {
  tables();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!GF) GF = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!GT) GT = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!SLT) SLT = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!G) G = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!HM) HM = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!SHM) SHM = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (GT && SLT) ground();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tierK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cranesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &berthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &snowK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !GF || !GT || !SLT || !G || !HM || !SHM) return;
  const int32_t k1 = knob256(tierK, -256, 256);
  T = 1 + (((k1 + 256) * 4 + 256) >> 9);
  int32_t nk = ((knob256(cranesK, 0, 1024) + 128) >> 8) + 1;
  if (nk > NGM) nk = NGM;
  const int32_t k3 = knob256(berthK, -256, 256);
  ndb = k3 < -180 ? 0 : 2 + ((k3 + 180) * 5 + 218) / 436;
  const int32_t k4 = knob256(snowK, -256, 256);
  const int32_t sl = k4 < -200 ? 0 : ((k4 + 200) * 256) / 456;
  cap = (sl * sl) >> 8;
  if (cap > 240) cap = 240;
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ng = 0;
    for (int32_t g = 0; g < NGM; g++) GTR[g] = -1;
    opening(nk);
    for (int32_t t = 0; t < WARM; t++) tick();
  }
  if (nk != ng) gantriesSet(nk);
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----
static void paintBox(int32_t x0, int32_t y0, int32_t len, int32_t id, int32_t hgt, int32_t lift) {
  // a box's rows come in four looks, ribbed or not by left or right column, and the door row
  const int32_t* c = PAINT[COL[id]];
  const int32_t sn = BSN[id];
  const int32_t L = 184 + hgt * 11 + lift;
  uint8_t K[3][2][3];  // [even, odd, door][column][channel]
  for (int32_t v = 0; v < 3; v++) {
    const int32_t odd = v == 2 ? ((len - 1) & 1) : v;
    const int32_t rib = odd ? -14 : 0;
    int32_t a = sn + (odd ? 26 : -26);
    a = a < 0 ? 0 : a > 255 ? 255 : a;
    for (int32_t i = 0; i < 2; i++) {
      int32_t l = L + rib + (i == 0 ? 10 : -10);
      if (v == 2) l = (l * 160) >> 8;
      for (int32_t ch = 0; ch < 3; ch++) {
        int32_t q = (c[ch] * l) >> 8;
        q += ((SNOW[ch] - q) * a) >> 8;
        K[v][i][ch] = (uint8_t)(q > 255 ? 255 : q < 0 ? 0 : q);
      }
    }
  }
  const bool x0in = x0 >= 0 && x0 < W, x1in = x0 + 1 >= 0 && x0 + 1 < W;
  for (int32_t j = 0; j < len; j++) {
    const int32_t y = y0 + j;
    if (y < 0 || y >= H) continue;
    const int32_t v = j == len - 1 ? 2 : (j & 1);
    uint8_t* o = FB + (y * W + x0) * 3;
    if (x0in) {
      o[0] = K[v][0][0];
      o[1] = K[v][0][1];
      o[2] = K[v][0][2];
      HM[y * W + x0] = (uint8_t)hgt;
    }
    if (x1in) {
      o[3] = K[v][1][0];
      o[4] = K[v][1][1];
      o[5] = K[v][1][2];
      HM[y * W + x0 + 1] = (uint8_t)hgt;
    }
  }
}
static void castBox(int32_t x0, int32_t y0, int32_t w, int32_t h, int32_t z0, int32_t z1) {
  for (int32_t z = z0 < 1 ? 1 : z0; z <= z1; z++) {
    const int32_t dx = (z * SX) >> 8, dy = (z * SY) >> 8;
    for (int32_t j = 0; j < h; j++) {
      const int32_t y = y0 + j + dy;
      if (y < 0 || y >= H) continue;
      for (int32_t i = 0; i < w; i++) {
        const int32_t x = x0 + i + dx;
        if (x < 0 || x >= W) continue;
        const int32_t p = y * W + x;
        if (SHM[p] < z) SHM[p] = (uint8_t)z;
      }
    }
  }
}
static void fillRect(int32_t x0, int32_t y0, int32_t w, int32_t h, int32_t r, int32_t g, int32_t b, int32_t hm) {
  for (int32_t j = 0; j < h; j++) {
    const int32_t y = y0 + j;
    if (y < 0 || y >= H) continue;
    for (int32_t i = 0; i < w; i++) {
      const int32_t x = x0 + i;
      if (x < 0 || x >= W) continue;
      uint8_t* o = FB + (y * W + x) * 3;
      o[0] = (uint8_t)r;
      o[1] = (uint8_t)g;
      o[2] = (uint8_t)b;
      if (hm >= 0) HM[y * W + x] = (uint8_t)hm;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    PFCanvas::present();
    return;
  }
  // the ground as the snow left it, then the water
  {
    const uint32_t* src = (const uint32_t*)GF;
    uint32_t* dst = (uint32_t*)FB;
    for (int32_t i = 0; i < W * H * 3 / 4; i++) dst[i] = src[i];
  }
  memset(HM, 0, (size_t)W * H);
  memset(SHM, 0, (size_t)W * H);
  const int32_t t1 = sph >> 12, t2 = (sph >> 11) & 4095;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < 12; x++) {
      uint8_t* o = FB + (y * W + x) * 3;
      const int32_t w = (SN[(x * 150 + y * 64 + t1) & 4095] + SN[(y * 90 - x * 120 + t2) & 4095]) >> 9;
      const int32_t gl = w > 30 ? (w - 30) * 2 : 0;
      o[0] = (uint8_t)(12 + (w >> 3) + gl);
      o[1] = (uint8_t)(32 + (w >> 3) + gl);
      o[2] = (uint8_t)(52 + (w >> 2) + (gl >> 1));
    }
  // the ship
  if (shp) {
    const int32_t top = shipTop(), len = shipLen(shn);
    for (int32_t j = 0; j < len; j++) {
      const int32_t y = top + j;
      if (y < 0 || y >= H) continue;
      int32_t w = 10;
      if (j < 7) w = 2 + (j * 8) / 6;
      else if (j >= len - 2) w = 8;
      const int32_t x0 = 1 + ((10 - w) >> 1);
      for (int32_t x = x0; x < x0 + w; x++) {
        uint8_t* o = FB + (y * W + x) * 3;
        const bool rim = x == x0 || x == x0 + w - 1 || j == 0;
        if (rim) {
          o[0] = 96;
          o[1] = 34;
          o[2] = 28;
        } else {
          const bool seam = j >= 7 && j < 7 + shn * BP && (j - 7) % BP == BLEN;
          o[0] = seam ? 30 : 50;
          o[1] = seam ? 36 : 60;
          o[2] = seam ? 34 : 56;
        }
        HM[y * W + x] = 1;
      }
    }
    const int32_t by = top + 7 + shn * BP;
    fillRect(2, by, 8, 5, 204, 204, 198, 5);
    fillRect(2, by, 8, 1, 46, 60, 76, 5);
    fillRect(5, by + 5, 2, 2, 200, 74, 32, 5);
    castBox(2, by, 8, 7, 1, 5);
    for (int32_t db = 0; db < shn; db++)
      for (int32_t r = 0; r < 3; r++) {
        const int32_t k = db * 3 + r, h = DHT[k];
        if (!h) continue;
        const int32_t x0 = 2 + r * 3, y0 = deckY0(db);
        paintBox(x0, y0, BLEN, DSTK[k * 4 + h - 1] - 1, 1 + h, 0);
        castBox(x0, y0, 2, BLEN, 2, 1 + h);
      }
  }
  // the yard
  for (int32_t si = 0; si < NSLOT; si++) {
    const int32_t h = HT[si];
    if (!h) continue;
    const int32_t b = si / (NBAY * ROWS), bay = (si / ROWS) % NBAY, r = si % ROWS;
    const int32_t x0 = RX0[b] + r * 3, y0 = BY0 + bay * BP;
    paintBox(x0, y0, BLEN, STK[si * TMAX + h - 1] - 1, h, 0);
    castBox(x0, y0, 2, BLEN, 1, h);
  }
  // the trucks
  for (int32_t i = 0; i < NT; i++) {
    if (TST[i] == 0 || TST[i] == 3) continue;
    const int32_t l = TLN[i], hd = TS[i] >> 8, a = L0(l);
    const int32_t* cab = CABS[TCAB[i]];
    const int32_t bx = TBOX[i] - 1;
    for (int32_t k = 0; k < TL; k++) {
      const int32_t d = hd - k;
      const int32_t x = ptX(l, d), y = ptY(l, d);
      const bool dn = d > a && d <= a + L1;
      for (int32_t c = 0; c < 2; c++) {
        const int32_t xx = dn ? x + c : x, yy = dn ? y : y + c;
        if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
        const int32_t p = yy * W + xx;
        uint8_t* o = FB + p * 3;
        int32_t r, g, bb, hm;
        if (k == 0) {
          r = 52;
          g = 66;
          bb = 82;
          hm = 2;
        } else if (k < 3) {
          r = cab[0];
          g = cab[1];
          bb = cab[2];
          hm = 2;
        } else if (k == 3) {
          r = 24;
          g = 24;
          bb = 27;
          hm = 1;
        } else if (bx >= 0) {
          const int32_t* cc = PAINT[COL[bx]];
          const int32_t rib = (k & 1) ? 196 : 214;
          int32_t aa = BSN[bx] + ((k & 1) ? 26 : -26);
          aa = aa < 0 ? 0 : aa > 255 ? 255 : aa;
          r = (cc[0] * rib) >> 8;
          g = (cc[1] * rib) >> 8;
          bb = (cc[2] * rib) >> 8;
          r += ((SNOW[0] - r) * aa) >> 8;
          g += ((SNOW[1] - g) * aa) >> 8;
          bb += ((SNOW[2] - bb) * aa) >> 8;
          hm = 2;
        } else {
          const bool bar = (k & 3) == 0;
          r = bar ? 132 : 88;
          g = bar ? 132 : 88;
          bb = bar ? 138 : 94;
          hm = 1;
        }
        o[0] = (uint8_t)r;
        o[1] = (uint8_t)g;
        o[2] = (uint8_t)bb;
        HM[p] = (uint8_t)hm;
        for (int32_t z = 1; z <= hm; z++) {
          const int32_t sx = xx + ((z * SX) >> 8), sy = yy + ((z * SY) >> 8);
          if (sx < W && sy < H) {
            const int32_t q = sy * W + sx;
            if (SHM[q] < z) SHM[q] = (uint8_t)z;
          }
        }
      }
    }
  }
  // carried boxes and the cranes cast too
  for (int32_t g = 0; g < ng; g++) {
    const int32_t yc = GY[g] >> 8;
    if (GCAR[g]) castBox((GX[g] - 128) >> 8, yc - 6, 2, BLEN, (GZ[g] >> 8) - 1, GZ[g] >> 8);
    const int32_t b = GB[g];
    castBox(LEG[b * 2], yc - 3, LEG[b * 2 + 1] - LEG[b * 2] + 1, 1, 7, 7);
    castBox(LEG[b * 2], yc + 3, LEG[b * 2 + 1] - LEG[b * 2] + 1, 1, 7, 7);
    castBox((GX[g] >> 8) - 1, yc - 3, 4, 7, 7, 7);
    castBox(LEG[b * 2], yc - 2, 1, 5, 1, 7);
    castBox(LEG[b * 2 + 1], yc - 2, 1, 5, 1, 7);
  }
  for (int32_t q = 0; q < 2; q++) {
    const int32_t yc = QY[q] >> 8;
    if (QCAR[q]) castBox((QX[q] - 128) >> 8, yc - 6, 2, BLEN, (QZ[q] >> 8) - 1, QZ[q] >> 8);
    castBox(0, yc - 3, 18, 1, 9, 9);
    castBox(0, yc + 3, 18, 1, 9, 9);
  }
  // the shadows
  for (int32_t p = 0; p < W * H; p++) {
    if (SHM[p] <= HM[p]) continue;
    uint8_t* o = FB + p * 3;
    const int32_t r = o[0], g = o[1], b = o[2];
    if (r + g + b > 560) {
      o[0] = (uint8_t)((r * 120) >> 8);
      o[1] = (uint8_t)((g * 140) >> 8);
      o[2] = (uint8_t)((b * 190) >> 8);
    } else {
      o[0] = (uint8_t)((r * 118) >> 8);
      o[1] = (uint8_t)((g * 118) >> 8);
      o[2] = (uint8_t)((b * 130) >> 8);
    }
  }
  // carried boxes, in the air
  for (int32_t g = 0; g < ng; g++)
    if (GCAR[g]) paintBox((GX[g] - 128) >> 8, (GY[g] >> 8) - 6, BLEN, GCAR[g] - 1, GZ[g] >> 8, 28);
  for (int32_t q = 0; q < 2; q++)
    if (QCAR[q]) paintBox((QX[q] - 128) >> 8, (QY[q] >> 8) - 6, BLEN, QCAR[q] - 1, QZ[q] >> 8, 28);
  // the gantries
  for (int32_t g = 0; g < ng; g++) {
    const int32_t yc = GY[g] >> 8, b = GB[g];
    const int32_t xa = LEG[b * 2], xb = LEG[b * 2 + 1];
    fillRect(xa, yc - 6, 1, 13, 168, 128, 18, 1);
    fillRect(xb, yc - 6, 1, 13, 168, 128, 18, 1);
    fillRect(xa, yc - 6, 1, 1, 30, 30, 32, 1);
    fillRect(xb, yc - 6, 1, 1, 30, 30, 32, 1);
    fillRect(xa, yc + 6, 1, 1, 30, 30, 32, 1);
    fillRect(xb, yc + 6, 1, 1, 30, 30, 32, 1);
    fillRect(xa, yc - 3, xb - xa + 1, 1, 236, 190, 36, 7);
    fillRect(xa, yc + 3, xb - xa + 1, 1, 200, 156, 24, 7);
    fillRect(xa, yc - 2, 1, 5, 214, 168, 30, 7);
    fillRect(xb, yc - 2, 1, 5, 214, 168, 30, 7);
    const int32_t tx = (GX[g] >> 8) - 1;
    fillRect(tx, yc - 3, 4, 2, 74, 76, 80, 7);
    fillRect(tx, yc + 2, 4, 2, 74, 76, 80, 7);
    fillRect(tx, yc - 1, 1, 3, 74, 76, 80, 7);
    fillRect(tx + 3, yc - 1, 1, 3, 74, 76, 80, 7);
    fillRect(tx, yc - 3, 4, 1, 120, 122, 126, 7);
  }
  for (int32_t q = 0; q < 2; q++) {
    const int32_t yc = QY[q] >> 8;
    fillRect(0, yc - 3, 18, 1, 150, 182, 214, 9);
    fillRect(0, yc + 3, 18, 1, 118, 148, 182, 9);
    fillRect(13, yc - 2, 1, 5, 100, 128, 160, 9);
    fillRect(17, yc - 2, 1, 5, 100, 128, 160, 9);
    const int32_t tx = (QX[q] >> 8) - 1;
    fillRect(tx, yc - 3, 4, 2, 70, 72, 78, 9);
    fillRect(tx, yc + 2, 4, 2, 70, 72, 78, 9);
    fillRect(tx, yc - 1, 1, 3, 70, 72, 78, 9);
    fillRect(tx + 3, yc - 1, 1, 3, 70, 72, 78, 9);
    fillRect(tx, yc - 3, 4, 1, 116, 118, 124, 9);
  }
  // cloud shadows going over
  for (int32_t c = 0; c < NC; c++) {
    const int32_t cx = CX[c] >> 8, cy = CY[c] >> 8, rx = CRX[c], ry = CRY[c];
    const int32_t ix = 65536 / rx, iy = 65536 / ry;
    for (int32_t y = cy - ry; y <= cy + ry; y++) {
      if (y < 0 || y >= H) continue;
      const int32_t v = ((y - cy) * iy) >> 8;
      const int32_t v2 = v * v;
      for (int32_t x = cx - rx; x <= cx + rx; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t u = ((x - cx) * ix) >> 8;
        const int32_t d = (u * u + v2) >> 8;
        if (d >= 256) continue;
        const int32_t k = 256 - CLT[d];
        uint8_t* o = FB + (y * W + x) * 3;
        o[0] = (uint8_t)((o[0] * k) >> 8);
        o[1] = (uint8_t)((o[1] * k) >> 8);
        o[2] = (uint8_t)((o[2] * (k + 8 > 256 ? 256 : k + 8)) >> 8);
      }
    }
  }
  const uint8_t* p = FB;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}

}  // namespace LastIn
