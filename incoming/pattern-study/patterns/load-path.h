// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Load Path
// Author:  patternflow-lab
// Lineage: original, pattern round 597
// Twin:    incoming/pattern-study/patterns/load-path.js (the JavaScript is the source of truth)
//
// The device's copy of Load Path, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// spreading table and takes 67 KB from PFMem: the 24 KB frame, the 270 loose
// blocks' 27 numbers each, and the light along every cross layer. A tick moves
// the four lamps over the table, each tower's players one step, and each loose
// block: it looks at the surface under its few columns and at the blocks that
// came to rest in the last eight ticks. A frame works out each tower's light
// layer by layer (three thirds, then up to 30 places along a cross block),
// paints the blocks, and lights the lying blocks from what they lie on, eight
// passes at most. No libm call runs after setup() and nothing is allocated
// after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LoadPath {
const char* NAME = "Load Path";
const char* const KNOB_LABELS[4] = {"Core", "Towers", "Frost", "Tremor"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t WARM = 1500;
constexpr int32_t FLOOR = 120;
constexpr int32_t FL = FLOOR << 8;
constexpr int32_t NTM = 5, LM = 40, NP = 270;
constexpr int32_t NLAMP = 4;
constexpr int32_t G = 24;
constexpr int32_t FRESH = 8, NFR = 96;

constexpr int32_t TWW[5] = {30, 22, 16, 12, 10};
constexpr int32_t TWT[5] = {5, 4, 4, 3, 3};
constexpr int32_t TWL[5] = {15, 17, 18, 18, 18};
constexpr int32_t TWA[5] = {10, 7, 5, 4, 3};
constexpr int32_t TWX[25] = {17, 0, 0, 0, 0, 7, 35, 0, 0, 0, 4, 24, 44, 0, 0, 3, 18, 34, 49, 0, 2, 14, 27, 40, 52};
constexpr int32_t RISK[8] = {0, 14, 5, 3, 14, 1, 3, 0};
constexpr int32_t POP[8] = {0, 1, 1, 2, 1, 2, 2, 3};
constexpr int32_t PALC[15] = {255, 200, 120, 30, 186, 255, 255, 52, 128, 120, 236, 44, 150, 80, 255};
constexpr int32_t NPAL = 5;

constexpr int32_t K_WM[3] = {1024, 256, 20};
constexpr int32_t K_WE[3] = {20, 256, 1024};
constexpr int32_t K_T[3] = {252, 243, 226};
constexpr int32_t K_RIM[3] = {256, 236, 204};
constexpr int32_t K_IN[3] = {40, 150, 232};
constexpr int32_t K_KNOCK[3] = {0, 1500, 240};
constexpr int32_t K_KS[3] = {0, 60, 160};
constexpr int32_t FQN = 16;

// knobs, opening where the Lab opens them
float coreK = 0.0f;
float towersK = 2.0f;
float frostK = 0.0f;
float tremorK = 0.06f;

static int16_t SN[4097];
static int16_t KT[FQN * 64 * 3];
static int32_t LF[64];
static int32_t SS[257];
static uint8_t* FB = nullptr;
static int32_t* BLK = nullptr;  // the loose blocks' numbers, 27 arrays of NP
static int32_t* PR = nullptr;   // the light along each cross layer, LM * 32 * 3

static int32_t *BX, *BY, *BVX, *BVY, *BA, *BW, *BHX, *BHY, *BT, *BSL, *BAG, *BRX, *BRY, *BSU, *BGF, *BTOP, *BL;
static int32_t *FX0, *FY0, *FH0, *FV0, *FK, *FJ, *FT;
static uint8_t BM[NP];

static int32_t init = 0, accu = 0;
static uint32_t rs = 1;
static int32_t cv = 0, ni = -1, fv = 0, qv = 0;
static int32_t n = 0, tw = 0, th = 0, ta = 0, l0 = 0, lmax = 0;
static int32_t X0[NTM], NL[NTM], PH[NTM], PT[NTM], SP[NTM], SV[NTM];
static uint8_t LB[NTM * LM];
static int32_t ST[NTM], STT[NTM], SD[NTM], PK[NTM], PJ[NTM], PD[NTM], TK[NTM], TJ[NTM], PF[NTM];
static int32_t CPX[NTM], CPY[NTM], CTH[NTM], COM[NTM], CDR[NTM];
static int32_t SURF[W];
static int32_t FR[NFR];
static int32_t nf = 0;
static int32_t LPA[NLAMP * 2], LC0[NLAMP], LC1[NLAMP], LFD[NLAMP], LNX[NLAMP];
static int32_t E[W * 3];
static int32_t knock = 0;

static int32_t SL[LM * 9];
static int32_t PRES[LM * 3];
static int32_t IN[9];
static int32_t DEN[32];
static int32_t LTMP[3];
static int32_t HG[3];
static int32_t EX[2];
static int32_t FG[4];
static int32_t RL[NP * 3];
static int32_t HL[3];
static int32_t HP[32 * 3];
static uint8_t RD[NP];
static int32_t TOPL[NTM * 3];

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
static inline int32_t rndm(int32_t m) { return (int32_t)(rnd() % (uint32_t)m); }
static inline int32_t md(int32_t a, int32_t b, int32_t c) { return (int32_t)(((int64_t)a * b) / c); }
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8);
}
static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)-q;
  }
  SN[4096] = SN[0];
  for (int32_t f = 0; f < FQN; f++) {
    const int32_t sg = 5 + f * 7;
    const int32_t s2 = sg * sg;
    for (int32_t u = 0; u < 64; u++) {
      const int32_t p = u * 4 + 2;
      int64_t sum = 0;
      int64_t k[3];
      for (int32_t j = 0; j < 3; j++) {
        const int32_t c = ((j * 2 + 1) * 256) / 6;
        const int32_t d = p - c;
        k[j] = 16777216 / (s2 + d * d);
        sum += k[j];
      }
      for (int32_t j = 0; j < 3; j++) KT[(f * 64 + u) * 3 + j] = (int16_t)((k[j] * 4096) / sum);
    }
  }
  for (int32_t d = 0; d < 64; d++) LF[d] = (256 * 49) / (49 + d * d);
  for (int32_t i = 0; i <= 256; i++) SS[i] = (i * i * (768 - 2 * i)) >> 16;
}

// ---- the lamps ----

static void lamps() {
  for (int32_t x = 0; x < W; x++) {
    E[x * 3] = 22;
    E[x * 3 + 1] = 22;
    E[x * 3 + 2] = 24;
  }
  for (int32_t k = 0; k < NLAMP; k++) {
    LPA[k * 2] = (LPA[k * 2] + 23 + k * 7) & 65535;
    LPA[k * 2 + 1] = (LPA[k * 2 + 1] + 9 + k * 5) & 65535;
    const int32_t lx = ((8 + 16 * k) << 8) + ((sinQ(LPA[k * 2]) * 9 + sinQ(LPA[k * 2 + 1]) * 4) >> 6);
    if (LFD[k] < 256) LFD[k] += 2;
    if (--LNX[k] <= 0) {
      LC0[k] = LC1[k];
      int32_t c = rndi(NPAL);
      for (int32_t tries = 0; tries < NPAL; tries++) {
        int32_t used = 0;
        for (int32_t m = 0; m < NLAMP; m++)
          if (m != k && LC1[m] == c) used = 1;
        if (!used) break;
        c = (c + 1) % NPAL;
      }
      LC1[k] = c;
      LFD[k] = 0;
      LNX[k] = 1200 + rndi(1800);
    }
    const int32_t f = LFD[k];
    for (int32_t ch = 0; ch < 3; ch++) {
      const int32_t col = PALC[LC0[k] * 3 + ch] + (((PALC[LC1[k] * 3 + ch] - PALC[LC0[k] * 3 + ch]) * f) >> 8);
      for (int32_t x = 0; x < W; x++) {
        int32_t d = ((x << 8) + 128 - lx) >> 8;
        if (d < 0) d = -d;
        if (d > 63) d = 63;
        E[x * 3 + ch] += (col * LF[d]) >> 8;
      }
    }
  }
}

// ---- the towers ----

static void layout(int32_t ni_) {
  n = ni_ + 1;
  tw = TWW[ni_];
  th = TWT[ni_];
  l0 = TWL[ni_];
  ta = TWA[ni_];
  lmax = (FLOOR - 4) / th;
  for (int32_t t = 0; t < NTM; t++) X0[t] = TWX[ni_ * 5 + t];
}

static inline int32_t spanX(int32_t j) { return j == 0 ? 0 : j == 1 ? ta : tw - ta; }
static inline int32_t spanW(int32_t j) { return j == 1 ? tw - 2 * ta : ta; }

static void fresh(int32_t t) {
  NL[t] = l0;
  for (int32_t k = 0; k < LM; k++) LB[t * LM + k] = k < l0 ? 7 : 0;
  PH[t] = 0;
  ST[t] = 0;
  STT[t] = 0;
  SD[t] = 40 + rndi(120);
  SP[t] = 0;
  SV[t] = 0;
}

static int32_t risk(int32_t t) {
  const int32_t nl = NL[t];
  int32_t r = 0;
  for (int32_t k = 0; k < nl - 1; k++) r += RISK[LB[t * LM + k]] * (nl - 1 - k);
  return r;
}

static int32_t choose(int32_t t) {
  const int32_t nl = NL[t];
  const int32_t top = LB[t * LM + nl - 1];
  const int32_t kmax = top == 7 ? nl - 2 : nl - 3;
  const int32_t wm = at3(K_WM, cv), we = at3(K_WE, cv);
  int32_t sum = 0;
  for (int32_t pass = 0; pass < 2; pass++) {
    int32_t pick = pass ? rndm(sum) : 0;
    for (int32_t k = 0; k <= kmax; k++) {
      const int32_t b = LB[t * LM + k];
      if (POP[b] < 2) continue;
      for (int32_t j = 0; j < 3; j++) {
        if (!(b & (1 << j))) continue;
        const int32_t nb = b & ~(1 << j);
        int32_t wg = j == 1 ? wm : we;
        if (nb == 1 || nb == 4) wg >>= 5;
        else if (nb == 2) wg >>= 1;
        if (wg < 1) wg = 1;
        if (pass == 0) sum += wg;
        else {
          pick -= wg;
          if (pick < 0) return k * 4 + j;
        }
      }
    }
    if (sum == 0) return -1;
  }
  return -1;
}

static int32_t topSlot(int32_t t) {
  const int32_t nl = NL[t];
  const int32_t top = LB[t * LM + nl - 1];
  if (top == 7) {
    if (nl >= lmax) return -1;
    return nl * 4 + rndi(3);
  }
  int32_t miss[3];
  int32_t nm = 0;
  for (int32_t j = 0; j < 3; j++)
    if (!(top & (1 << j))) miss[nm++] = j;
  return (nl - 1) * 4 + miss[rndi(nm)];
}

static void prePulls(int32_t t, int32_t m) {
  for (int32_t i = 0; i < m; i++) {
    const int32_t c = choose(t);
    if (c < 0) return;
    const int32_t ts = topSlot(t);
    if (ts < 0) return;
    LB[t * LM + (c >> 2)] &= (uint8_t)~(1 << (c & 3));
    const int32_t k = ts >> 2;
    LB[t * LM + k] |= (uint8_t)(1 << (ts & 3));
    if (k + 1 > NL[t]) NL[t] = k + 1;
  }
}

// ---- the light in a tower ----

static void presence(int32_t t) {
  const int32_t nl = NL[t];
  for (int32_t k = 0; k < nl; k++) {
    const int32_t b = LB[t * LM + k];
    for (int32_t j = 0; j < 3; j++) PRES[k * 3 + j] = b & (1 << j) ? 256 : 0;
  }
  const int32_t st = ST[t];
  if (st == 2) PRES[PK[t] * 3 + PJ[t]] = 256 - (STT[t] * 256) / SD[t];
  else if (st == 4) PRES[TK[t] * 3 + TJ[t]] = (STT[t] * 256) / SD[t];
}

static void propagate(int32_t t) {
  presence(t);
  const int32_t nl = NL[t], x0 = X0[t], w = tw;
  const int32_t fq = ((fv + 256) * (FQN - 1) + 256) >> 9;
  const int32_t T = at3(K_T, fv);
  for (int32_t j = 0; j < 3; j++) {
    const int32_t xa = x0 + spanX(j), sw = spanW(j);
    for (int32_t ch = 0; ch < 3; ch++) {
      int32_t sum = 0;
      for (int32_t x = xa; x < xa + sw; x++) sum += E[x * 3 + ch];
      IN[j * 3 + ch] = sum / sw;
    }
  }
  for (int32_t k = 0; k < nl; k++) {
    if ((k & 1) == 0) {
      for (int32_t j = 0; j < 3; j++)
        for (int32_t ch = 0; ch < 3; ch++) SL[k * 9 + j * 3 + ch] = (IN[j * 3 + ch] * T) >> 8;
      if (k + 1 >= nl) break;
      const int32_t g0 = PRES[k * 3], g1 = PRES[k * 3 + 1], g2 = PRES[k * 3 + 2];
      const int32_t cnt = PRES[(k + 1) * 3] + PRES[(k + 1) * 3 + 1] + PRES[(k + 1) * 3 + 2];
      for (int32_t xi = 0; xi < w; xi++) {
        const int32_t u = (xi * 64 + 32) / w;
        const int32_t kk = (fq * 64 + u) * 3;
        DEN[xi] = ((((KT[kk] * g0 + KT[kk + 1] * g1 + KT[kk + 2] * g2) >> 8) * 3) + 4096) >> 2;
      }
      for (int32_t ch = 0; ch < 3; ch++) {
        const int32_t a0 = (SL[k * 9 + ch] * g0) >> 8, a1 = (SL[k * 9 + 3 + ch] * g1) >> 8, a2 = (SL[k * 9 + 6 + ch] * g2) >> 8;
        for (int32_t xi = 0; xi < w; xi++) {
          const int32_t u = (xi * 64 + 32) / w;
          const int32_t kk = (fq * 64 + u) * 3;
          const int32_t p = (a0 * KT[kk] + a1 * KT[kk + 1] + a2 * KT[kk + 2]) / DEN[xi];
          PR[((k + 1) * 32 + xi) * 3 + ch] = (p * T) >> 8;
        }
        for (int32_t j = 0; j < 3; j++) {
          const int32_t xa = spanX(j), sw = spanW(j);
          int32_t sum = 0;
          for (int32_t x = xa; x < xa + sw; x++) sum += PR[((k + 1) * 32 + x) * 3 + ch];
          IN[j * 3 + ch] = ((sum / sw) * (512 + (cnt * 2) / 3)) >> 10;
        }
      }
      k++;
    }
  }
}

static void blockLight(int32_t t, int32_t k, int32_t j, int32_t* out) {
  propagate(t);
  for (int32_t ch = 0; ch < 3; ch++) {
    if ((k & 1) == 0) out[ch] = SL[k * 9 + j * 3 + ch];
    else {
      int32_t sum = 0;
      for (int32_t x = 0; x < tw; x++) sum += PR[(k * 32 + x) * 3 + ch];
      out[ch] = sum / tw;
    }
  }
}

// ---- loose blocks ----

static int32_t freeSlot() {
  for (int32_t i = 0; i < NP; i++)
    if (BM[i] == 0) return i;
  return -1;
}

static int32_t swayOff(int32_t t, int32_t k) {
  const int32_t nl = NL[t] > 0 ? NL[t] : 1;
  return ((SP[t] * (k + 1)) / nl + 128) >> 8;
}

static int32_t loosen(int32_t t, int32_t k, int32_t j, int32_t dx, int32_t dy, int32_t mode) {
  const int32_t i = freeSlot();
  if (i < 0) return -1;
  const int32_t x0 = X0[t];
  const int32_t off = swayOff(t, k);
  if ((k & 1) == 0) {
    BX[i] = ((x0 + off + spanX(j)) << 8) + (spanW(j) << 7) + dx;
    BHX[i] = spanW(j) << 7;
  } else {
    BX[i] = ((x0 + off) << 8) + (tw << 7) + dx;
    BHX[i] = tw << 7;
  }
  BY[i] = ((FLOOR - (k + 1) * th) << 8) + (th << 7) + dy;
  BHY[i] = th << 7;
  BVX[i] = 0;
  BVY[i] = 0;
  BA[i] = 0;
  BW[i] = 0;
  BM[i] = (uint8_t)mode;
  BT[i] = t;
  BSL[i] = 0;
  BAG[i] = 0;
  BSU[i] = -2;
  BGF[i] = 256;
  blockLight(t, k, j, LTMP);
  BL[i * 3] = LTMP[0];
  BL[i * 3 + 1] = LTMP[1];
  BL[i * 3 + 2] = LTMP[2];
  return i;
}

static void wake();
static int32_t* heldGeom(int32_t t);

static void dropHeld(int32_t t) {
  const int32_t st = ST[t];
  const int32_t i = freeSlot();
  if (i < 0) return;
  const int32_t* g = heldGeom(t);
  BX[i] = g[0];
  BY[i] = g[1];
  BHX[i] = g[2];
  BHY[i] = th << 7;
  BVX[i] = 0;
  BVY[i] = 0;
  BA[i] = 0;
  BW[i] = 0;
  BM[i] = 1;
  BT[i] = t;
  BSL[i] = 0;
  BAG[i] = 0;
  BSU[i] = -2;
  BGF[i] = 0;
  BL[i * 3] = 0;
  BL[i * 3 + 1] = 0;
  BL[i * 3 + 2] = 0;
  if (st == 2) LB[t * LM + PK[t]] &= (uint8_t)~(1 << PJ[t]);
  if (st == 4) LB[t * LM + TK[t]] &= (uint8_t)~(1 << TJ[t]);
}

static void collapse(int32_t t) {
  const int32_t nl = NL[t];
  int32_t kb = -1, rb = -1;
  for (int32_t k = 0; k < nl - 1; k++) {
    const int32_t r = RISK[LB[t * LM + k]] * (nl - 1 - k);
    if (r > rb) {
      rb = r;
      kb = k;
    }
  }
  if (rb <= 0) kb = rndi((nl >> 1) + 1);
  if (kb > nl - 2) kb = nl - 2;
  if (kb < 0) kb = 0;
  const int32_t b = LB[t * LM + kb];
  int32_t dir;
  if ((kb & 1) == 0) {
    if (b == 1 || b == 3) dir = 1;
    else if (b == 4 || b == 6) dir = -1;
    else dir = rndi(2) ? 1 : -1;
  } else dir = POP[b] == 1 ? 0 : rndi(2) ? 1 : -1;
  const int32_t x0 = X0[t] + swayOff(t, kb);
  int32_t px;
  if (dir == 0) px = (x0 << 8) + (tw << 7);
  else if ((kb & 1) == 1) px = dir > 0 ? (x0 + tw) << 8 : x0 << 8;
  else {
    int32_t lo = 3, hi = -1;
    for (int32_t j = 0; j < 3; j++)
      if (b & (1 << j)) {
        if (j < lo) lo = j;
        if (j > hi) hi = j;
      }
    px = dir > 0 ? (x0 + spanX(hi) + spanW(hi)) << 8 : (x0 + spanX(lo)) << 8;
  }
  const int32_t py = (FLOOR - (kb + 1) * th) << 8;
  CPX[t] = px;
  CPY[t] = py;
  CTH[t] = 0;
  COM[t] = dir * 260;
  CDR[t] = dir;
  if (ST[t] >= 2 && ST[t] <= 4) dropHeld(t);
  for (int32_t k = kb + 1; k < nl; k++) {
    const int32_t bb = LB[t * LM + k];
    for (int32_t j = 0; j < 3; j++) {
      if (!(bb & (1 << j))) continue;
      const int32_t i = loosen(t, k, j, 0, 0, 4);
      if (i < 0) continue;
      BRX[i] = BX[i] - px;
      BRY[i] = BY[i] - py;
      if (k & 1) BVX[i] = (j - 1) * 6;
    }
    LB[t * LM + k] = 0;
  }
  NL[t] = kb + 1;
  PH[t] = 1;
  PT[t] = 0;
  ST[t] = 0;
  wake();
}

static int32_t* heldGeom(int32_t t) {
  const int32_t st = ST[t], w = tw, x0 = X0[t];
  const int32_t f = (STT[t] * 256) / SD[t];
  const int32_t sk = PK[t], sj = PJ[t];
  const int32_t sx = (sk & 1) == 0 ? ((x0 + spanX(sj)) << 8) + (spanW(sj) << 7) : (x0 << 8) + (w << 7);
  const int32_t sh = (sk & 1) == 0 ? spanW(sj) << 7 : w << 7;
  const int32_t sy = ((FLOOR - (sk + 1) * th) << 8) + (th << 7);
  const int32_t ex = (x0 << 8) + (w << 7) + PD[t] * ((w << 7) + sh + 512);
  const int32_t tk = TK[t], tj = TJ[t];
  const int32_t tx = (tk & 1) == 0 ? ((x0 + spanX(tj)) << 8) + (spanW(tj) << 7) : (x0 << 8) + (w << 7);
  const int32_t thx = (tk & 1) == 0 ? spanW(tj) << 7 : w << 7;
  const int32_t ty = ((FLOOR - (tk + 1) * th) << 8) + (th << 7);
  if (st == 1) {
    HG[0] = sx + ((sinQ(STT[t] * 2900) * 96) >> 14);
    HG[1] = sy;
    HG[2] = sh;
  } else if (st == 2) {
    HG[0] = sx + (((ex - sx) * SS[f]) >> 8);
    HG[1] = sy;
    HG[2] = sh;
  } else if (st == 3) {
    const int32_t e = SS[f];
    HG[0] = ex + (((tx - ex) * e) >> 8);
    const int32_t lift = (ty - (6 << 8)) - sy;
    HG[1] = f >= 128 ? ty - (6 << 8) : sy + ((lift * SS[f * 2]) >> 8);
    HG[2] = sh + (((thx - sh) * e) >> 8);
  } else {
    HG[0] = tx;
    HG[1] = ty - (((256 - SS[f]) * (6 << 8)) >> 8);
    HG[2] = thx;
  }
  return HG;
}

static void lay(int32_t i) {
  const int32_t top = BTOP[i] - 2 * BHY[i];
  int32_t xa = (BX[i] - BHX[i] + 128) >> 8, xb = (BX[i] + BHX[i] - 128) >> 8;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  for (int32_t x = xa; x <= xb; x++)
    if (top < SURF[x]) SURF[x] = top;
}

static void surfaces() {
  for (int32_t x = 0; x < W; x++) SURF[x] = FL;
  for (int32_t t = 0; t < n; t++) {
    const int32_t nl = NL[t];
    if (nl <= 0) continue;
    const int32_t top = (FLOOR - nl * th) << 8;
    const int32_t x0 = X0[t] + (PH[t] == 4 ? 0 : swayOff(t, nl - 1));
    for (int32_t x = x0; x < x0 + tw; x++)
      if (x >= 0 && x < W && top < SURF[x]) SURF[x] = top;
  }
  nf = 0;
  for (int32_t i = 0; i < NP; i++) {
    if (BM[i] != 2) continue;
    if (BAG[i] >= FRESH) lay(i);
    else if (nf < NFR) FR[nf++] = i;
  }
}

static int32_t towerAt(int32_t x) {
  for (int32_t t = 0; t < n; t++) {
    if (NL[t] <= 0) continue;
    const int32_t x0 = X0[t];
    if (x >= x0 && x < x0 + tw) return t;
  }
  return -1;
}

static int32_t* extent(int32_t i, int32_t aq) {
  int32_t c = cosQ(aq), sn = sinQ(aq);
  if (c < 0) c = -c;
  if (sn < 0) sn = -sn;
  EX[0] = (BHX[i] * c + BHY[i] * sn) >> 14;
  EX[1] = (BHX[i] * sn + BHY[i] * c) >> 14;
  return EX;
}

static void land(int32_t i, int32_t top) {
  BTOP[i] = top;
  BM[i] = 2;
  BVX[i] = 0;
  BVY[i] = 0;
  BW[i] = 0;
  const int32_t aq = (BA[i] >> 8) & 65535;
  BRX[i] = ((aq + 16384) >> 15) & 1 ? 32768 : 0;
  BY[i] = top - extent(i, aq)[1];
  int32_t sup = -1;
  if (top < FL) {
    const int32_t xa = BX[i] - BHX[i], xb = BX[i] + BHX[i];
    sup = -2;
    for (int32_t m = 0; m < NP && sup == -2; m++) {
      if (m == i || BM[m] != 2) continue;
      if (BTOP[m] - 2 * BHY[m] != top) continue;
      if (BX[m] + BHX[m] <= xa || BX[m] - BHX[m] >= xb) continue;
      sup = m;
    }
    if (sup == -2) {
      int32_t x = BX[i] >> 8;
      if (x < 0) x = 0;
      if (x > W - 1) x = W - 1;
      int32_t tt = towerAt(x);
      if (tt < 0) tt = towerAt((xa + 256) >> 8) >= 0 ? towerAt((xa + 256) >> 8) : towerAt((xb - 256) >> 8);
      sup = tt >= 0 ? -10 - tt : -1;
    }
  }
  BSU[i] = sup;
  BAG[i] = 0;
  if (nf < NFR) FR[nf++] = i;
}

static inline bool busy(int32_t t) { return PH[t] == 0 || PH[t] == 4; }

static void physics(int32_t i) {
  BAG[i]++;
  BVY[i] += G;
  if (BVY[i] > 1400) BVY[i] = 1400;
  if (BW[i] > 4000) BW[i] = 4000;
  if (BW[i] < -4000) BW[i] = -4000;
  BA[i] = (BA[i] + ((BW[i] * 10430) >> 8)) & 0xffffff;
  if (BGF[i] > 0) BGF[i] = (BGF[i] * 7) >> 3;
  const int32_t aq = (BA[i] >> 8) & 65535;
  const int32_t* e = extent(i, aq);
  const int32_t ex = e[0], ey = e[1];
  int32_t nx = BX[i] + BVX[i];
  if (nx - ex < 0) {
    nx = ex;
    BVX[i] = -(BVX[i] >> 1);
  } else if (nx + ex > W << 8) {
    nx = (W << 8) - ex;
    BVX[i] = -(BVX[i] >> 1);
  } else if (BVX[i] != 0) {
    const int32_t v = BVX[i];
    const int32_t lead = v > 0 ? (nx + ex - 1) >> 8 : (nx - ex) >> 8;
    const int32_t was = v > 0 ? (BX[i] + ex - 1) >> 8 : (BX[i] - ex) >> 8;
    if (lead != was && lead >= 0 && lead < W && SURF[lead] < BY[i] + ey - 512) {
      nx = BX[i];
      BVX[i] = -((v * 77) >> 8);
      BW[i] = -(BW[i] >> 1);
      const int32_t tt = towerAt(lead);
      if (tt >= 0 && PH[tt] == 0) {
        SV[tt] += v > 0 ? 20 : -20;
        const int32_t sp = v < 0 ? -v : v;
        if (sp > 160 && rndi(65536) < (sp - 160) * 12 + risk(tt) * 6) collapse(tt);
      }
    }
  }
  BX[i] = nx;
  int32_t xa = (BX[i] - ex) >> 8, xb = (BX[i] + ex - 1) >> 8;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  const int32_t bot = BY[i] + ey;
  int32_t top = FL, tl = W, tr = -1;
  for (int32_t x = xa; x <= xb; x++) {
    if (SURF[x] < top) top = SURF[x];
    if (SURF[x] < bot - 512) {
      if (x < tl) tl = x;
      if (x > tr) tr = x;
    }
  }
  if (tr >= 0 && BAG[i] < 300) {
    const int32_t cc = BX[i] >> 8;
    if (tr < cc) {
      BX[i] = ((tr + 1) << 8) + ex;
      if (BVX[i] < 0) BVX[i] = (-BVX[i]) >> 1;
      return;
    }
    if (tl > cc) {
      BX[i] = (tl << 8) - ex;
      if (BVX[i] > 0) BVX[i] = -(BVX[i] >> 1);
      return;
    }
  }
  const int32_t ny = BY[i] + BVY[i];
  for (int32_t q = 0; q < nf; q++) {
    const int32_t f = FR[q];
    if (f == i || BM[f] != 2) continue;
    const int32_t fx = BX[f], fh = BHX[f];
    if (BX[i] + ex <= fx - fh + 64 || BX[i] - ex >= fx + fh - 64) continue;
    if (ny + ey <= BTOP[f] - 2 * BHY[f] + 64 || ny - ey >= BTOP[f] - 64) continue;
    const int32_t d = BX[i] < fx ? -1 : 1;
    const int32_t px = d < 0 ? fx - fh - ex : fx + fh + ex;
    if (px - ex < 0 || px + ex > W << 8) break;
    BX[i] = px;
    BVX[i] = d < 0 ? (BVX[i] < -40 ? BVX[i] : -40) : BVX[i] > 40 ? BVX[i] : 40;
    BY[i] = ny;
    return;
  }
  if (ny + ey < top) {
    BY[i] = ny;
    return;
  }
  BY[i] = top - ey;
  if (BVY[i] > 420 && BSL[i] < 1) {
    BSL[i]++;
    BVY[i] = -((BVY[i] * 60) >> 8);
    BW[i] = (BW[i] >> 1) + rndi(1601) - 800;
    BVX[i] = (BVX[i] * 160) >> 8;
    return;
  }
  if (BAG[i] < 300) {
    const int32_t tt = towerAt(BX[i] >> 8);
    if (tt >= 0 && busy(tt) && top == (FLOOR - NL[tt] * th) << 8) {
      const int32_t mid = (X0[tt] << 8) + (tw << 7);
      BVX[i] += BX[i] < mid ? -70 : 70;
      BVY[i] = -60;
      BW[i] += BX[i] < mid ? -500 : 500;
      if (PH[tt] == 0) {
        SV[tt] += BX[i] < mid ? -8 : 8;
        if (rndi(65536) < risk(tt) * 3) collapse(tt);
      }
      return;
    }
    if (top < FL && (tt < 0 || top != (FLOOR - NL[tt] * th) << 8)) {
      const int32_t ul = xa > 0 ? SURF[xa - 1] : -(1 << 20), ur = xb < W - 1 ? SURF[xb + 1] : -(1 << 20);
      const int32_t lo = ul > ur ? ul : ur;
      if (lo - top > BHY[i] * 4 + 256) {
        const int32_t d = ul > ur ? -1 : 1;
        BVX[i] += d * 60;
        BVY[i] = 0;
        BW[i] += d * 500;
        return;
      }
    }
    int32_t sl = W, sr = -1;
    for (int32_t x = xa; x <= xb; x++)
      if (SURF[x] <= top + 256) {
        if (x < sl) sl = x;
        if (x > sr) sr = x;
      }
    if (BX[i] < sl << 8 || BX[i] > (sr + 1) << 8) {
      const int32_t d = BX[i] < sl << 8 ? -1 : 1;
      BVX[i] += d * 36;
      BVY[i] = 0;
      BW[i] += d * 420;
      return;
    }
  }
  land(i, top);
}

static void drop(int32_t i) {
  BM[i] = 1;
  BVX[i] = 0;
  BVY[i] = 0;
  BW[i] = 0;
  BSL[i] = 0;
  BAG[i] = 0;
  BSU[i] = -2;
  BGF[i] = 0;
}

static void wake() {
  for (int32_t pass = 0; pass < 8; pass++) {
    int32_t ch = 0;
    for (int32_t i = 0; i < NP; i++) {
      if (BM[i] != 2) continue;
      const int32_t top = BTOP[i];
      if (top >= FL) continue;
      const int32_t xa = BX[i] - BHX[i], xb = BX[i] + BHX[i];
      const int32_t sp = BSU[i];
      int32_t ok = sp >= 0 && BM[sp] == 2 && BTOP[sp] - 2 * BHY[sp] == top && BX[sp] + BHX[sp] > xa && BX[sp] - BHX[sp] < xb ? 1 : 0;
      for (int32_t t = 0; t < n && !ok; t++) {
        if (NL[t] <= 0 || busy(t)) continue;
        if (top != (FLOOR - NL[t] * th) << 8) continue;
        if ((X0[t] + tw + 1) << 8 <= xa || (X0[t] - 1) << 8 >= xb) continue;
        ok = 1;
      }
      for (int32_t m = 0; m < NP && !ok; m++) {
        if (m == i || BM[m] != 2) continue;
        if (BTOP[m] - 2 * BHY[m] != top) continue;
        if (BX[m] + BHX[m] <= xa || BX[m] - BHX[m] >= xb) continue;
        ok = 1;
      }
      if (!ok) {
        drop(i);
        ch++;
      }
    }
    if (!ch) break;
  }
  surfaces();
}

static void sweep(int32_t t) {
  const int32_t xa = X0[t] << 8, xb = (X0[t] + tw) << 8, mid = (xa + xb) >> 1;
  for (int32_t i = 0; i < NP; i++) {
    if (BM[i] != 2) continue;
    if (BX[i] + BHX[i] <= xa || BX[i] - BHX[i] >= xb) continue;
    const int32_t d = BX[i] < mid ? -1 : 1;
    const int32_t go = d < 0 ? BX[i] + BHX[i] - xa : xb - (BX[i] - BHX[i]);
    drop(i);
    BVY[i] = -560;
    BVX[i] = d * ((((go >> 8) + 3) * 256) / 46);
    BW[i] = d * 700;
  }
}

static void tip(int32_t t) {
  const int32_t dir = CDR[t];
  PT[t]++;
  if (dir != 0) {
    COM[t] += dir * 34;
    CTH[t] += COM[t];
  }
  const int32_t aq = (CTH[t] * 10430) >> 16;
  const int32_t c = cosQ(aq), sn = sinQ(aq);
  bool release = dir == 0 ? PT[t] >= 9 : CTH[t] * dir >= 86000 || PT[t] >= 110;
  const int32_t sa = X0[t] + swayOff(t, 0), sb = sa + tw;
  int32_t hit = -1;
  for (int32_t i = 0; i < NP; i++) {
    if (BM[i] != 4 || BT[i] != t) continue;
    const int32_t rx = BRX[i], ry = BRY[i];
    if (dir != 0) {
      const int32_t dx = (rx * c - ry * sn) >> 14, dy = (rx * sn + ry * c) >> 14;
      BX[i] = CPX[t] + dx;
      BY[i] = CPY[t] + dy;
      BA[i] = (aq << 8) & 0xffffff;
      if (!release) {
        const int32_t* e = extent(i, aq & 65535);
        const int32_t bot = BY[i] + e[1] - 128;
        int32_t xa = (BX[i] - e[0]) >> 8, xb = (BX[i] + e[0] - 1) >> 8;
        if (xa < 0) xa = 0;
        if (xb > W - 1) xb = W - 1;
        for (int32_t x = xa; x <= xb; x++) {
          if (x >= sa && x < sb) continue;
          if (SURF[x] < bot) {
            release = true;
            hit = x;
            break;
          }
        }
      }
    } else {
      BVY[i] += G;
      BY[i] += BVY[i];
      BX[i] += BVX[i];
    }
  }
  if (!release) return;
  for (int32_t i = 0; i < NP; i++) {
    if (BM[i] != 4 || BT[i] != t) continue;
    if (dir != 0) {
      const int32_t dx = BX[i] - CPX[t], dy = BY[i] - CPY[t];
      BVX[i] = (((-((COM[t] * dy) >> 16)) * 180) >> 8) + rndi(97) - 48;
      BVY[i] = ((((COM[t] * dx) >> 16) * 180) >> 8) + rndi(65) - 40;
      BW[i] = ((COM[t] * 180) >> 8) + rndi(2401) - 1200;
    } else {
      BVX[i] += md(BRX[i], 3, 64) + rndi(41) - 20;
      BW[i] = rndi(3001) - 1500;
    }
    BM[i] = 1;
  }
  if (hit >= 0) {
    const int32_t tt = towerAt(hit);
    if (tt >= 0 && tt != t && PH[tt] == 0) {
      SV[tt] += dir * 40;
      if (rndi(65536) < 9000 + risk(tt) * 12) collapse(tt);
    }
  }
  PH[t] = 2;
  PT[t] = 0;
}

static void rebuildStart(int32_t t) {
  const int32_t nl = NL[t];
  for (int32_t k = 0; k < nl; k++) {
    const int32_t b = LB[t * LM + k];
    for (int32_t j = 0; j < 3; j++)
      if (b & (1 << j)) loosen(t, k, j, 0, 0, 2);
    LB[t * LM + k] = 0;
  }
  NL[t] = 0;
  PH[t] = 4;
  PT[t] = 0;
  int32_t idx = 0;
  for (int32_t i = 0; i < NP; i++) {
    if (BM[i] == 0 || BT[i] != t) continue;
    FX0[i] = BX[i];
    FY0[i] = BY[i];
    const int32_t q = (BA[i] >> 22) & 1;
    FH0[i] = q ? BHY[i] : BHX[i];
    FV0[i] = q ? BHX[i] : BHY[i];
    FK[i] = idx / 3;
    FJ[i] = idx % 3;
    FT[i] = -idx * 3;
    BM[i] = 3;
    idx++;
  }
  sweep(t);
  wake();
}

static void flights(int32_t t) {
  int32_t left = 0;
  for (int32_t i = 0; i < NP; i++) {
    if (BM[i] != 3 || BT[i] != t) continue;
    FT[i]++;
    const int32_t k = FK[i], j = FJ[i];
    if (FT[i] >= 26) {
      LB[t * LM + k] |= (uint8_t)(1 << j);
      if (k + 1 > NL[t]) NL[t] = k + 1;
      BM[i] = 0;
      sweep(t);
      continue;
    }
    left++;
  }
  if (left == 0) {
    PH[t] = 0;
    ST[t] = 0;
    STT[t] = 0;
    SD[t] = 60 + rndi(120);
  }
}

static int32_t* flightGeom(int32_t i) {
  const int32_t t = BT[i], k = FK[i], j = FJ[i];
  int32_t f = FT[i] < 0 ? 0 : (FT[i] * 256) / 26;
  if (f > 256) f = 256;
  const int32_t e = SS[f];
  const int32_t x0 = X0[t];
  const int32_t tx = (k & 1) == 0 ? ((x0 + spanX(j)) << 8) + (spanW(j) << 7) : (x0 << 8) + (tw << 7);
  const int32_t thx = (k & 1) == 0 ? spanW(j) << 7 : tw << 7;
  const int32_t ty = ((FLOOR - (k + 1) * th) << 8) + (th << 7);
  FG[0] = FX0[i] + (((tx - FX0[i]) * e) >> 8);
  FG[1] = FY0[i] + (((ty - FY0[i]) * e) >> 8) - ((sinQ(f * 128) * (10 << 8)) >> 14);
  FG[2] = FH0[i] + (((thx - FH0[i]) * e) >> 8);
  FG[3] = FV0[i] + ((((th << 7) - FV0[i]) * e) >> 8);
  return FG;
}

static void play(int32_t t) {
  const int32_t st = ST[t];
  STT[t]++;
  if (STT[t] < SD[t]) return;
  STT[t] = 0;
  if (st == 0) {
    const int32_t c = choose(t);
    if (c < 0) {
      collapse(t);
      return;
    }
    PK[t] = c >> 2;
    PJ[t] = c & 3;
    PD[t] = PJ[t] == 0 && (PK[t] & 1) == 0 ? -1 : PJ[t] == 2 && (PK[t] & 1) == 0 ? 1 : rndi(2) ? 1 : -1;
    const int32_t ts = topSlot(t);
    PF[t] = ts < 0 ? 1 : 0;
    TK[t] = ts < 0 ? NL[t] - 1 : ts >> 2;
    TJ[t] = ts < 0 ? 0 : ts & 3;
    ST[t] = 1;
    SD[t] = 20 + rndi(24);
  } else if (st == 1) {
    ST[t] = 2;
    SD[t] = 36;
    SV[t] += rndi(2) ? 6 : -6;
  } else if (st == 2) {
    LB[t * LM + PK[t]] &= (uint8_t)~(1 << PJ[t]);
    const int32_t r = risk(t);
    int32_t p = r * 26 + (NL[t] - l0 > 0 ? (NL[t] - l0) * 300 : 0);
    if (PF[t]) p = 65536;
    if (p > 60000) p = 60000;
    ST[t] = 3;
    SD[t] = 44;
    if (rndi(65536) < p) {
      STT[t] = 0;
      SD[t] = 44;
      collapse(t);
      return;
    }
  } else if (st == 3) {
    const int32_t k = TK[t];
    LB[t * LM + k] |= (uint8_t)(1 << TJ[t]);
    if (k + 1 > NL[t]) NL[t] = k + 1;
    ST[t] = 4;
    SD[t] = 14;
  } else {
    ST[t] = 0;
    SD[t] = 30 + rndi(70);
    SV[t] += rndi(2) ? 4 : -4;
  }
}

static void tick() {
  lamps();
  surfaces();
  const int32_t kn = at3(K_KNOCK, qv);
  if (kn > 0) {
    if (--knock <= 0) {
      knock = (kn >> 1) + rndi(kn);
      const int32_t ks = at3(K_KS, qv);
      for (int32_t t = 0; t < n; t++) {
        if (PH[t] != 0) continue;
        SV[t] += rndi(2) ? ks : -ks;
        const int32_t p = md(risk(t), ks, 5);
        if (rndi(65536) < p) collapse(t);
      }
    }
  } else knock = 120;
  for (int32_t t = 0; t < n; t++) {
    SV[t] += -((SP[t] * 3) >> 7) - ((SV[t] * 3) >> 8);
    SP[t] += SV[t];
    const int32_t ph = PH[t];
    if (ph == 0) play(t);
    else if (ph == 1) tip(t);
    else if (ph == 2) {
      PT[t]++;
      int32_t moving = 0;
      for (int32_t i = 0; i < NP; i++)
        if (BT[i] == t && (BM[i] == 1 || BM[i] == 4)) moving++;
      if (moving == 0 || PT[t] > 420) {
        PH[t] = 3;
        PT[t] = 0;
        SD[t] = 200 + rndi(200);
      }
    } else if (ph == 3) {
      if (++PT[t] >= SD[t]) rebuildStart(t);
    } else flights(t);
  }
  for (int32_t i = 0; i < NP; i++) {
    if (BM[i] == 1) physics(i);
    else if (BM[i] == 2) {
      if (BAG[i] < 1000) BAG[i]++;
      if (BGF[i] < 256) {
        BGF[i] += 24;
        if (BGF[i] > 256) BGF[i] = 256;
      }
      const int32_t aq = (BA[i] >> 8) & 65535;
      if (aq != BRX[i]) {
        int32_t d = ((BRX[i] - aq + 32768) & 65535) - 32768;
        if (d > 2400) d = 2400;
        if (d < -2400) d = -2400;
        const int32_t na = (aq + d) & 65535;
        BA[i] = na << 8;
        BY[i] = BTOP[i] - extent(i, na)[1];
      }
    }
  }
}

static void restart(int32_t ni_) {
  layout(ni_);
  for (int32_t i = 0; i < NP; i++) BM[i] = 0;
  for (int32_t t = 0; t < NTM; t++) {
    NL[t] = 0;
    for (int32_t k = 0; k < LM; k++) LB[t * LM + k] = 0;
  }
  for (int32_t t = 0; t < n; t++) {
    fresh(t);
    prePulls(t, 8 + rndi(14));
  }
}

void setup() {
  tables();
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!BLK) BLK = (int32_t*)PFMem::alloc((size_t)NP * 27 * sizeof(int32_t));
  if (!PR) PR = (int32_t*)PFMem::alloc((size_t)LM * 32 * 3 * sizeof(int32_t));
  if (BLK) {
    int32_t** arr[23] = {&BX, &BY, &BVX, &BVY, &BA, &BW, &BHX, &BHY, &BT, &BSL, &BAG, &BRX, &BRY, &BSU, &BGF, &BTOP,
                         &FX0, &FY0, &FH0, &FV0, &FK, &FJ, &FT};
    for (int32_t a = 0; a < 23; a++) *arr[a] = BLK + a * NP;
    BL = BLK + 23 * NP;
    for (int32_t i = 0; i < NP * 27; i++) BLK[i] = 0;
  }
  if (PR)
    for (int32_t i = 0; i < LM * 32 * 3; i++) PR[i] = 0;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &coreK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &towersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &frostK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tremorK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB || !BLK || !PR) return;
  cv = knob256(coreK, -256, 256);
  int32_t nk = (knob256(towersK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  fv = knob256(frostK, -256, 256);
  qv = knob256(tremorK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t k = 0; k < NLAMP; k++) {
      LPA[k * 2] = rndi(65536);
      LPA[k * 2 + 1] = rndi(65536);
      LC0[k] = LC1[k] = k;
      LFD[k] = 256;
      LNX[k] = 600 + rndi(2400);
    }
    knock = 300 + rndi(600);
    ni = nk;
    restart(nk);
    for (int32_t t = 0; t < WARM; t++) tick();
  }
  if (nk != ni) {
    ni = nk;
    restart(nk);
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

static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  uint8_t* o = FB + (y * W + x) * 3;
  o[0] = (uint8_t)(r > 255 ? 255 : r);
  o[1] = (uint8_t)(g > 255 ? 255 : g);
  o[2] = (uint8_t)(b > 255 ? 255 : b);
}

static void rect(int32_t xa, int32_t ya, int32_t bw, int32_t bh, const int32_t* L, int32_t li, const int32_t* prof, int32_t pi,
                 int32_t dim, bool cross) {
  const int32_t rim = at3(K_RIM, fv), body = at3(K_IN, fv);
  for (int32_t iy = 0; iy < bh; iy++) {
    const int32_t y = ya + iy;
    if (y < 0 || y >= FLOOR) continue;
    for (int32_t ix = 0; ix < bw; ix++) {
      const int32_t x = xa + ix;
      if (x < 0 || x >= W) continue;
      int32_t f, am;
      if (iy == bh - 1 || (!cross && ix == bw - 1)) {
        f = body >> 1;
        am = 4;
      } else if (iy == 0 || ix == 0 || (cross && ix == bw - 1)) {
        f = rim;
        am = 24;
      } else {
        f = body;
        am = 10;
      }
      f = (f * dim) >> 8;
      int32_t r, g, b;
      if (prof) {
        const int32_t q = (pi + ix) * 3;
        r = prof[q];
        g = prof[q + 1];
        b = prof[q + 2];
      } else {
        r = L[li];
        g = L[li + 1];
        b = L[li + 2];
      }
      put(x, y, ((r * f) >> 8) + am, ((g * f) >> 8) + am, ((b * f) >> 8) + am + 2);
    }
  }
}

static void looseBlock(int32_t cx, int32_t cy, int32_t hx, int32_t hy, int32_t aq, int32_t lr, int32_t lg, int32_t lb) {
  const int32_t rim = at3(K_RIM, fv), body = at3(K_IN, fv);
  const int32_t c = cosQ(aq), sn = sinQ(aq);
  const int32_t ex = ((hx * (c < 0 ? -c : c) + hy * (sn < 0 ? -sn : sn)) >> 14) + 256;
  const int32_t ey = ((hx * (sn < 0 ? -sn : sn) + hy * (c < 0 ? -c : c)) >> 14) + 256;
  int32_t xa = (cx - ex) >> 8, xb = (cx + ex) >> 8, ya = (cy - ey) >> 8, yb = (cy + ey) >> 8;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  if (ya < 0) ya = 0;
  if (yb > FLOOR - 1) yb = FLOOR - 1;
  for (int32_t y = ya; y <= yb; y++) {
    const int32_t dy = (y << 8) + 128 - cy;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t dx = (x << 8) + 128 - cx;
      const int32_t u = (dx * c + dy * sn) >> 14, v = (-dx * sn + dy * c) >> 14;
      if (u <= -hx || u >= hx || v <= -hy || v >= hy) continue;
      int32_t f, am;
      if (v >= hy - 256) {
        f = body >> 1;
        am = 4;
      } else if (v <= -hy + 256 || u <= -hx + 256 || u >= hx - 256) {
        f = rim;
        am = 24;
      } else {
        f = body;
        am = 10;
      }
      put(x, y, ((lr * f) >> 8) + am, ((lg * f) >> 8) + am, ((lb * f) >> 8) + am + 2);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(FB, 0, (size_t)W * H * 3);
  for (int32_t y = FLOOR - 26; y < FLOOR; y++) {
    const int32_t f = y - (FLOOR - 27);
    for (int32_t x = 0; x < W; x++) {
      uint8_t* o = FB + (y * W + x) * 3;
      o[0] = (uint8_t)((E[x * 3] * f * 7) >> 10);
      o[1] = (uint8_t)((E[x * 3 + 1] * f * 7) >> 10);
      o[2] = (uint8_t)((E[x * 3 + 2] * f * 7) >> 10);
    }
  }
  for (int32_t y = FLOOR; y < H; y++) {
    const int32_t f = y == FLOOR ? 256 : 120 - 10 * (y - FLOOR - 1);
    for (int32_t x = 0; x < W; x++) put(x, y, (E[x * 3] * f) >> 8, (E[x * 3 + 1] * f) >> 8, (E[x * 3 + 2] * f) >> 8);
  }
  const int32_t T = at3(K_T, fv);
  for (int32_t t = 0; t < n; t++) {
    const int32_t nl = NL[t];
    if (nl <= 0) continue;
    propagate(t);
    const int32_t x0 = X0[t], w = tw;
    const int32_t st = ST[t];
    const int32_t hk = st == 1 || st == 2 ? PK[t] : st == 4 ? TK[t] : -1;
    const int32_t hj = st == 1 || st == 2 ? PJ[t] : st == 4 ? TJ[t] : -1;
    for (int32_t k = 0; k < nl; k++) {
      const int32_t b = LB[t * LM + k];
      const int32_t ya = FLOOR - (k + 1) * th;
      const int32_t xo = x0 + swayOff(t, k);
      if ((k & 1) == 0) {
        for (int32_t j = 0; j < 3; j++) {
          if (!(b & (1 << j)) || (k == hk && j == hj)) continue;
          rect(xo + spanX(j), ya, spanW(j), th, SL, k * 9 + j * 3, nullptr, 0, 256, false);
        }
      } else {
        int32_t d = -1;
        for (int32_t j = 0; j < 3 && d < 0; j++)
          if ((b & (1 << j)) && !(k == hk && j == hj)) d = j;
        if (d >= 0) rect(xo, ya, w, th, nullptr, 0, PR, k * 32, d == 0 ? 256 : d == 1 ? 150 : 96, true);
      }
    }
    const int32_t kt = nl - 1;
    for (int32_t ch = 0; ch < 3; ch++) {
      if ((kt & 1) == 0) TOPL[t * 3 + ch] = SL[kt * 9 + 3 + ch];
      else {
        int32_t sum = 0;
        for (int32_t x = 0; x < w; x++) sum += PR[(kt * 32 + x) * 3 + ch];
        TOPL[t * 3 + ch] = sum / w;
      }
    }
    if (st >= 1) {
      const int32_t* g = heldGeom(t);
      const int32_t k = st == 4 ? TK[t] : PK[t];
      const int32_t j = st == 4 ? TJ[t] : PJ[t];
      const int32_t pres = st == 3 ? 0 : PRES[k * 3 + j];
      const int32_t bw = g[2] >> 7;
      const int32_t xa = ((g[0] - g[2] + 128) >> 8) + (st == 3 ? 0 : swayOff(t, k));
      const int32_t ya = (g[1] - (th << 7) + 128) >> 8;
      const int32_t hb = LB[t * LM + k];
      if ((k & 1) == 0 || st == 3) {
        for (int32_t ch = 0; ch < 3; ch++) HL[ch] = st != 3 && (k & 1) == 0 ? (SL[k * 9 + j * 3 + ch] * pres) >> 8 : 0;
        rect(xa, ya, bw, th, HL, 0, nullptr, 0, 256, (k & 1) == 1 && st != 3);
      } else {
        int32_t d = -1;
        for (int32_t jj = 0; jj < 3 && d < 0; jj++)
          if ((hb & (1 << jj)) && jj != j) d = jj;
        for (int32_t x = 0; x < w; x++)
          for (int32_t ch = 0; ch < 3; ch++) HP[x * 3 + ch] = (PR[(k * 32 + x) * 3 + ch] * pres) >> 8;
        const int32_t dim = j == 0 ? 256 : j == 1 ? 150 : 96;
        if (d < 0 || j < d) rect(xa, ya, bw, th, nullptr, 0, HP, 0, dim, true);
        else {
          const int32_t xo = x0 + swayOff(t, k);
          for (int32_t ix = 0; ix < bw; ix++) {
            const int32_t x = xa + ix;
            if (x >= xo && x < xo + w) continue;
            rect(x, ya, 1, th, HP, ix * 3, nullptr, 0, dim, true);
          }
        }
      }
    }
  }
  for (int32_t i = 0; i < NP; i++) RD[i] = 0;
  for (int32_t pass = 0; pass < 8; pass++) {
    for (int32_t i = 0; i < NP; i++) {
      if (BM[i] != 2 || RD[i]) continue;
      const int32_t sp = BSU[i];
      int32_t r, g, b;
      if (sp == -1) {
        int32_t x = BX[i] >> 8;
        if (x < 0) x = 0;
        if (x > W - 1) x = W - 1;
        r = E[x * 3];
        g = E[x * 3 + 1];
        b = E[x * 3 + 2];
      } else if (sp <= -10) {
        const int32_t tt = -10 - sp;
        r = TOPL[tt * 3];
        g = TOPL[tt * 3 + 1];
        b = TOPL[tt * 3 + 2];
      } else if (sp >= 0 && RD[sp]) {
        r = RL[sp * 3];
        g = RL[sp * 3 + 1];
        b = RL[sp * 3 + 2];
      } else if (pass < 7) continue;
      else r = g = b = 0;
      const int32_t gf = (T * BGF[i]) >> 8;
      RL[i * 3] = (r * gf) >> 8;
      RL[i * 3 + 1] = (g * gf) >> 8;
      RL[i * 3 + 2] = (b * gf) >> 8;
      BL[i * 3] = RL[i * 3];
      BL[i * 3 + 1] = RL[i * 3 + 1];
      BL[i * 3 + 2] = RL[i * 3 + 2];
      RD[i] = 1;
    }
  }
  for (int32_t m = 2; m >= 1; m--) {
    for (int32_t i = 0; i < NP; i++) {
      const int32_t bm = BM[i];
      if (m == 2 ? bm != 2 : bm != 1 && bm != 4) continue;
      int32_t lr, lg, lb;
      if (bm == 2) {
        lr = RL[i * 3];
        lg = RL[i * 3 + 1];
        lb = RL[i * 3 + 2];
      } else {
        const int32_t gf = BGF[i];
        lr = (BL[i * 3] * gf) >> 8;
        lg = (BL[i * 3 + 1] * gf) >> 8;
        lb = (BL[i * 3 + 2] * gf) >> 8;
      }
      looseBlock(BX[i], BY[i], BHX[i], BHY[i], (BA[i] >> 8) & 65535, lr, lg, lb);
    }
  }
  for (int32_t i = 0; i < NP; i++) {
    if (BM[i] != 3) continue;
    const int32_t* g = flightGeom(i);
    if (FT[i] < 0) looseBlock(g[0], g[1], g[2], g[3], 0, BL[i * 3], BL[i * 3 + 1], BL[i * 3 + 2]);
    else looseBlock(g[0], g[1], g[2], g[3], 0, 0, 0, 0);
  }
  const uint8_t* p = FB;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}

}  // namespace LoadPath
