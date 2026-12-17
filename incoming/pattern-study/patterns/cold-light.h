// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cold Light
// Author:  patternflow-lab
// Lineage: original, pattern round 572; the chemical light stick (a peroxide vial inside a tube of oxalate ester and dye, bent to crack the glass, brighter and shorter-lived when warm), from memory
// Twin:    incoming/pattern-study/patterns/cold-light.js (the JavaScript is the source of truth)
//
// The device's copy of Cold Light, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones: the sine, smoothstep, the fade (exp(-i/128)
// by repeated multiplication), the depth of liquid across a round tube, the
// reciprocals for the box sums and the floor light's knee. A frame works out
// each lit stick's colour in 65 bins along it, sheds those onto a 16x32 floor
// grid, blurs the grid twice with box sums and reads each LED row from two
// grid rows, stepping across the row. The heap is stamped again only on a
// frame where a stick moves or is still being bent, and then only from the
// lowest such stick up: the still sticks under it are copied back from a
// stamped copy, row by row over the rows the moving sticks covered, and each
// LED's coverage, tube depth and colour bin are worked out again only over
// the rows that changed. A stamped slab runs over its rotated box with the
// distances stepped one LED at a time. PFMem holds 288 KB in 28 buffers;
// statics are 18 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ColdLight {
const char* NAME = "Cold Light";
const char* const KNOB_LABELS[4] = {"Curl", "Sticks", "Shake", "Chill"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int HW = 16;
constexpr int HH = 32;
constexpr int MAXS = 34;
static const int32_t COUNTS[5] = {6, 10, 16, 22, 30};
constexpr int NB = 32;
constexpr int32_t STEP_US = 16667;
constexpr int PREWARM = 4500;
constexpr int32_t KMAX = 7282;
constexpr int32_t SPENT = 87040;
constexpr int32_t FLASH_US = 500000;
static const int32_t DYE[6][3] = {
    {60, 255, 70}, {200, 255, 40}, {255, 110, 10}, {255, 40, 140}, {30, 150, 255}, {140, 60, 255}};
static const int8_t PICK[10] = {0, 0, 0, 1, 2, 3, 3, 4, 4, 5};
constexpr int NC = 64;
constexpr int MAXK = 36;

float curlK = 0.0f;
float sticksK = 2.0f;
float shakeK = 0.0f;
float chillK = 0.06f;

static int16_t SIN[1024];
static int32_t SM[257];
static int32_t EXP[1024];
static int32_t PROF[257];
static int32_t RCP[16];
static int32_t PMQ[257];
static uint8_t KN[381];
static bool tabled = false;

// frame buffers, from PFMem
static int8_t* ID = nullptr;
static int8_t* ID2 = nullptr;
static uint16_t* DD = nullptr;
static uint16_t* DD2 = nullptr;
static uint16_t* SB = nullptr;
static uint16_t* SB2 = nullptr;
static int8_t* bID = nullptr;
static int8_t* bID2 = nullptr;
static uint16_t* bDD = nullptr;
static uint16_t* bDD2 = nullptr;
static uint16_t* bSB = nullptr;
static uint16_t* bSB2 = nullptr;
static uint8_t* AT = nullptr;
static uint8_t* AU = nullptr;
static uint16_t* PM = nullptr;
static uint16_t* PU = nullptr;
static uint16_t* BI = nullptr;
static uint16_t* BU = nullptr;
static int32_t* HR = nullptr;
static int32_t* HG = nullptr;
static int32_t* HB = nullptr;
static int32_t* HT = nullptr;
static int32_t* CR = nullptr;
static int32_t* CG = nullptr;
static int32_t* CB = nullptr;
static int32_t* SPX = nullptr;
static int32_t* SPY = nullptr;
static int32_t* SPB = nullptr;
static int32_t LR[HW], LG[HW], LB[HW];
static int32_t LIT[MAXS], NS[MAXS], WF[MAXS], SR2[MAXS], SIR[MAXS], SI2[MAXS];
static int32_t XR[W], XG[W], XB[W];
static int32_t dirty = 1, lastCurl = 999;
static int32_t bOrd[MAXS];
static int32_t baseN = 0, baseCurl = 999, rmin = H, rmax = -1, smin = H, smax = -1;

// the sticks
static int32_t on_[MAXS], ph[MAXS], mv[MAXS];
static int32_t sx[MAXS], sy[MAXS], sa[MAXS], fx[MAXS], fy[MAXS], fa[MAXS], tx[MAXS], ty[MAXS], ta[MAXS], mt[MAXS], md[MAXS];
static int32_t col[MAXS], su[MAXS], sv[MAXS], lv[MAXS], lf[MAXS], er[MAXS], el[MAXS], hold[MAXS], nzd[MAXS], nzo[MAXS];
static int32_t sc[MAXS], eLs[MAXS], eRs[MAXS], age[MAXS], prog[MAXS], mx[MAXS], ks[MAXS], sp[MAXS];
static uint8_t nz[MAXS * 16];
static int32_t ord[MAXS];
static int32_t nOrd = 0;
static int32_t nSticks = 16, curl = 0, shake = 0, chill = 0;
static int32_t nextCrack = 0, nextHeap = 0, acc = 0;
static int32_t deck[10], dk = 10;
static int32_t init = 0;


static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
  EXP[0] = 32768;
  for (int i = 1; i < 1024; i++) EXP[i] = (EXP[i - 1] * 65026) >> 16;
  for (int q = 0; q <= 256; q++) {
    const int32_t m = (256 - q) * 256;
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= m) r++;
    PROF[q] = r;
  }
  for (int q = 0; q <= 256; q++) PMQ[q] = 72 + ((PROF[q] * 184) >> 8);
  for (int v = 0; v <= 380; v++) KN[v] = (uint8_t)(400 / (v + 20));
  RCP[0] = 0;
  for (int n = 1; n < 16; n++) RCP[n] = 65536 / n;
  tabled = true;
}

static void makeStick(int i) {
  on_[i] = 1;
  ph[i] = 0;
  mv[i] = 0;
  if (dk >= 10) {
    for (int k = 0; k < 10; k++) deck[k] = PICK[k];
    for (int k = 9; k > 0; k--) {
      const int32_t j = rndi(k + 1), t = deck[k];
      deck[k] = deck[j];
      deck[j] = t;
    }
    dk = 0;
  }
  col[i] = deck[dk++];
  su[i] = rndi(256);
  sv[i] = rndi(256);
  lv[i] = rndi(256);
  lf[i] = 192 + rndi(128);
  er[i] = rndi(256);
  el[i] = rndi(256);
  hold[i] = 4000000 + rndi(500) * 10000;
  for (int k = 0; k < 16; k++) nz[i * 16 + k] = (uint8_t)rndi(256);
  nzd[i] = rndi(2) ? 1 : -1;
  nzo[i] = rndi(4096);
  const int32_t x1 = rndi(256);
  const int32_t x2 = rndi(256);
  sx[i] = 8192 + (x1 + x2 - 256) * 24;
  const int32_t y1 = rndi(256);
  const int32_t y2 = rndi(256);
  sy[i] = 16384 + (y1 + y2 - 256) * 52;
  sa[i] = rndi(65536);
  sc[i] = 0; eLs[i] = 0; eRs[i] = 0; age[i] = 0; prog[i] = 0; mx[i] = 0; ks[i] = 1; sp[i] = 0;
}

static int freeSlot() {
  for (int i = 0; i < MAXS; i++)
    if (!on_[i]) return i;
  return -1;
}

static void removeStick(int i) {
  on_[i] = 0;
  dirty = 1;
  int k = 0;
  for (int j = 0; j < nOrd; j++)
    if (ord[j] != i) ord[k++] = ord[j];
  nOrd = k;
}

static void toss() {
  const int i = freeSlot();
  if (i < 0) return;
  makeStick(i);
  tx[i] = sx[i]; ty[i] = sy[i]; ta[i] = sa[i];
  const int32_t d = rndi(65536);
  fx[i] = tx[i] + ((cosA(d) * 110) >> 6);
  fy[i] = ty[i] + ((sinA(d) * 110) >> 6);
  fa[i] = ta[i] + rndi(32768) - 16384;
  sx[i] = fx[i]; sy[i] = fy[i]; sa[i] = fa[i];
  mv[i] = 1;
  mt[i] = 0;
  md[i] = 800000 + rndi(300) * 1000;
  ord[nOrd++] = i;
  dirty = 1;
}

static void pull(int i) {
  const int32_t x = sx[i], y = sy[i];
  const int32_t dl = x, dr = 64 * 256 - x, dt = y, db = 128 * 256 - y;
  fx[i] = x; fy[i] = y; fa[i] = sa[i];
  tx[i] = x; ty[i] = y; ta[i] = sa[i];
  if (dl <= dr && dl <= dt && dl <= db) tx[i] = x - dl - 70 * 256;
  else if (dr <= dt && dr <= db) tx[i] = x + dr + 70 * 256;
  else if (dt <= db) ty[i] = y - dt - 70 * 256;
  else ty[i] = y + db + 70 * 256;
  mv[i] = 2;
  mt[i] = 0;
  md[i] = 600000;
  int k = 0;
  for (int j = 0; j < nOrd; j++)
    if (ord[j] != i) ord[k++] = ord[j];
  ord[k] = i;
}

static void crack(int i) {
  ph[i] = 1;
  age[i] = 0;
  prog[i] = 0;
  mx[i] = 0;
  sc[i] = 1536 + rndi(5120);
  eLs[i] = 256;
  eRs[i] = 256;
  ks[i] = rndi(2) ? 1 : -1;
  fx[i] = sx[i]; fy[i] = sy[i]; fa[i] = sa[i];
  const int32_t ox = rndi(9);
  tx[i] = sx[i] + (ox - 4) * 256;
  const int32_t oy = rndi(9);
  ty[i] = sy[i] + (oy - 4) * 256;
  ta[i] = sa[i] + rndi(3641) - 1820;
  mv[i] = 3;
  mt[i] = 0;
  md[i] = 600000;
  int k = 0;
  for (int j = 0; j < nOrd; j++)
    if (ord[j] != i) ord[k++] = ord[j];
  ord[k] = i;
  dirty = 1;
}

static int32_t lifeMs(int i) {
  const int32_t c = chill;
  const int32_t e = ((c < 0 ? -c : c) * 355) >> 10;
  const int32_t f = c >= 0 ? EXP[e] >> 7 : 8388608 / EXP[e];
  return (((1100 * nSticks * lf[i]) >> 8) * f) >> 8;
}

static void heap() {
  int cnt = 0;
  for (int i = 0; i < MAXS; i++)
    if (on_[i] && mv[i] != 2) cnt++;
  if (cnt > nSticks) {
    int best = -1;
    int32_t bv = -1;
    for (int j = 0; j < nOrd; j++) {
      const int i = ord[j];
      if (mv[i] || ph[i] != 2) continue;
      if (sp[i] > bv) { bv = sp[i]; best = i; }
    }
    if (best < 0) {
      for (int j = 0; j < nOrd; j++) {
        const int i = ord[j];
        if (!mv[i] && ph[i] == 0) { best = i; break; }
      }
    }
    if (best < 0) {
      for (int j = 0; j < nOrd; j++) {
        const int i = ord[j];
        if (mv[i] || ph[i] != 1) continue;
        if (prog[i] > bv) { bv = prog[i]; best = i; }
      }
    }
    if (best >= 0) pull(best);
  } else if (cnt < nSticks) {
    toss();
  } else {
    int best = -1;
    int32_t bv = -1;
    for (int j = 0; j < nOrd; j++) {
      const int i = ord[j];
      if (mv[i] || ph[i] != 2 || sp[i] < hold[i]) continue;
      if (sp[i] > bv) { bv = sp[i]; best = i; }
    }
    if (best >= 0) {
      pull(best);
      toss();
    }
  }
}

static void step() {
  const int32_t sh = shake;
  const int32_t v = 256 + (((sh + 256) * (sh + 256) * 12) >> 10);
  const int32_t vs = (v * 4369) >> 18;
  const int32_t mxr = sh > 0 ? (sh * 2) >> 8 : 0;
  for (int i = 0; i < MAXS; i++) {
    if (!on_[i]) continue;
    if (mv[i]) {
      mt[i] += STEP_US;
      if (mt[i] >= md[i]) {
        if (mv[i] == 2) { removeStick(i); continue; }
        mv[i] = 0;
        sx[i] = tx[i]; sy[i] = ty[i]; sa[i] = ta[i];
      } else {
        const int32_t t = (mt[i] * 256) / md[i];
        int32_t e;
        if (mv[i] == 1) {
          const int32_t om = 256 - t;
          e = 256 - ((om * om * om) >> 16);
        } else if (mv[i] == 3) e = SM[t];
        else e = (t * t) >> 8;
        sx[i] = fx[i] + (((tx[i] - fx[i]) * e) >> 8);
        sy[i] = fy[i] + (((ty[i] - fy[i]) * e) >> 8);
        sa[i] = fa[i] + (((ta[i] - fa[i]) * e) >> 8);
      }
    }
    if (ph[i] == 1) {
      if (age[i] < 1000000000) age[i] += STEP_US;
      const int32_t base = 32 + (((sh + 256) * 224) >> 9);
      int32_t fl = base + ((el[i] * 96) >> 8), fr = base + ((er[i] * 96) >> 8);
      fl = (fl > 256 ? 256 : fl) * 32;
      fr = (fr > 256 ? 256 : fr) * 32;
      if (eLs[i] < fl) eLs[i] = imin(fl, eLs[i] + vs);
      if (eRs[i] < fr) eRs[i] = imin(fr, eRs[i] + vs);
      mx[i] = imin(256, mx[i] + mxr);
      prog[i] += 546133 / lifeMs(i);
      if (prog[i] >= SPENT) { ph[i] = 2; sp[i] = 0; }
    } else if (ph[i] == 2) {
      if (sp[i] < 1000000000) sp[i] += STEP_US;
    }
    if (mv[i] || (ph[i] == 1 && age[i] < 650000)) dirty = 1;
    nzo[i] = (nzo[i] + nzd[i]) & 4095;
  }
  nextCrack -= STEP_US;
  if (nextCrack <= 0) {
    int cand = 0;
    for (int i = 0; i < MAXS; i++)
      if (on_[i] && !mv[i] && ph[i] == 0) cand++;
    if (cand > 0) {
      int32_t k = rndi(cand);
      for (int i = 0; i < MAXS; i++) {
        if (!(on_[i] && !mv[i] && ph[i] == 0)) continue;
        if (k-- == 0) { crack(i); break; }
      }
      nextCrack = 2500000 + rndi(300) * 10000;
    } else nextCrack = 500000;
  }
  nextHeap -= STEP_US;
  if (nextHeap <= 0) {
    nextHeap = 400000;
    heap();
  }
}

static bool ready() { return ID && ID2 && DD && DD2 && SB && SB2 && bID && bID2 && bDD && bDD2 && bSB && bSB2 && AT && AU && PM && PU && BI && BU && HR && HG && HB && HT && CR && CG && CB && SPX && SPY && SPB; }

void setup() {
  if (!ID) ID = (int8_t*)PFMem::alloc(W * H);
  if (!ID2) ID2 = (int8_t*)PFMem::alloc(W * H);
  if (!DD) DD = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!DD2) DD2 = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!SB) SB = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!SB2) SB2 = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!bID) bID = (int8_t*)PFMem::alloc(W * H);
  if (!bID2) bID2 = (int8_t*)PFMem::alloc(W * H);
  if (!bDD) bDD = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!bDD2) bDD2 = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!bSB) bSB = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!bSB2) bSB2 = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!AT) AT = (uint8_t*)PFMem::alloc(W * H);
  if (!AU) AU = (uint8_t*)PFMem::alloc(W * H);
  if (!PM) PM = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!PU) PU = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!BI) BI = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!BU) BU = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!HR) HR = (int32_t*)PFMem::alloc(HW * HH * 4);
  if (!HG) HG = (int32_t*)PFMem::alloc(HW * HH * 4);
  if (!HB) HB = (int32_t*)PFMem::alloc(HW * HH * 4);
  if (!HT) HT = (int32_t*)PFMem::alloc(HW * HH * 4);
  if (!CR) CR = (int32_t*)PFMem::alloc(MAXS * (NC + 1) * 4);
  if (!CG) CG = (int32_t*)PFMem::alloc(MAXS * (NC + 1) * 4);
  if (!CB) CB = (int32_t*)PFMem::alloc(MAXS * (NC + 1) * 4);
  if (!SPX) SPX = (int32_t*)PFMem::alloc(MAXS * MAXK * 4);
  if (!SPY) SPY = (int32_t*)PFMem::alloc(MAXS * MAXK * 4);
  if (!SPB) SPB = (int32_t*)PFMem::alloc(MAXS * MAXK * 4);
  if (!ready()) return;
  if (!tabled) tables();
  init = 0;
  for (int i = 0; i < MAXS; i++) { on_[i] = 0; ph[i] = 0; mv[i] = 0; }
  nOrd = 0;
  nSticks = 16; curl = 0; shake = 0; chill = 0;
  nextCrack = 0; nextHeap = 0; acc = 0;
  dk = 10;
  dirty = 1; lastCurl = 999;
  baseN = 0; baseCurl = 999; rmin = H; rmax = -1; smin = H; smax = -1;
  for (int i = 0; i < MAXS; i++) { LIT[i] = 0; NS[i] = 0; }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &curlK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sticksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shakeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &chillK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  const float cl = curlK < -1.0f ? -1.0f : curlK > 1.0f ? 1.0f : curlK;
  int32_t lb = PFMath::ifloor(sticksK + 0.5f);
  lb = lb < 0 ? 0 : lb > 4 ? 4 : lb;
  const float sk = shakeK < -1.0f ? -1.0f : shakeK > 1.0f ? 1.0f : shakeK;
  const float ch = chillK < -1.0f ? -1.0f : chillK > 1.0f ? 1.0f : chillK;
  curl = PFMath::ifloor((cl + 1.0f) * 256.0f) - 256;
  shake = PFMath::ifloor((sk + 1.0f) * 256.0f) - 256;
  chill = PFMath::ifloor((ch + 1.0f) * 256.0f) - 256;
  nSticks = COUNTS[lb];

  if (!init) {
    for (int k = 0; k < nSticks; k++) {
      makeStick(k);
      ord[nOrd++] = k;
    }
    nextCrack = 500000;
    nextHeap = 400000;
    for (int k = 0; k < PREWARM; k++) step();
    nextCrack = 1200000;
    init = 1;
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

static int32_t thinOf(int i) {
  const int32_t t = (curl + 256) >> 1;
  const int32_t th = (((t * 5) >> 2) - 32 - su[i]) * 8;
  return th < 0 ? 0 : th > 256 ? 256 : th;
}
static int32_t curlOf(int i, int32_t th) {
  const int32_t t = (curl + 256) >> 1;
  int32_t c = 2 * t - 256 + sv[i];
  c = c < 0 ? 0 : c > 256 ? 256 : c;
  return (c * th) >> 8;
}

static int32_t bendOf(int i) {
  if (ph[i] == 0) return 0;
  if (ph[i] == 2) return 38;
  const int32_t a = age[i];
  if (a < 120000) return (a * 256) / 120000;
  if (a < 220000) return 256;
  if (a < 600000) return 256 - ((a - 220000) * 218) / 380000;
  return 38;
}

static void stampSlab(int i, int32_t cx, int32_t cy, int32_t c, int32_t s, int32_t end, int32_t ro, int32_t ro2,
                      int32_t hh, int32_t sbk, int32_t bpl) {
  const int32_t ac = c < 0 ? -c : c, as = s < 0 ? -s : s;
  const int32_t hx = end != 0 && ro > hh ? ro : hh;
  const int32_t ex = (ac * hx + as * ro) >> 14, ey = (as * hx + ac * ro) >> 14;
  int32_t y0 = (cy - ey + 127) >> 8, y1 = (cy + ey - 128) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  int32_t x0 = (cx - ex + 127) >> 8, x1 = (cx + ex - 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 > y1 || x0 > x1) return;
  if (y0 < rmin) rmin = y0;
  if (y1 > rmax) rmax = y1;
  const int8_t me = (int8_t)i;
  const int32_t ac256 = c * 256, as256 = s * 256;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - cy, dx0 = x0 * 256 + 128 - cx;
    int32_t sa_ = dx0 * c + dy * s, se = dy * c - dx0 * s;
    int32_t p = y * W + x0;
    for (int32_t x = x0; x <= x1; x++, p++, sa_ += ac256, se -= as256) {
      const int32_t al = sa_ >> 14;
      int32_t d2;
      if (end != 0 && al * end > 0) {
        const int32_t pe = se >> 14;
        d2 = pe * pe + al * al;
      } else if (al > hh || al < -hh) continue;
      else {
        const int32_t pe = se >> 14;
        d2 = pe * pe;
      }
      if (d2 >= ro2) continue;
      const int32_t ds = d2 >> 4;
      if (ID[p] != me) {
        ID2[p] = ID[p];
        DD2[p] = DD[p];
        SB2[p] = SB[p];
        ID[p] = me;
      } else if (ds >= DD[p]) continue;
      DD[p] = (uint16_t)ds;
      const int32_t sb = sbk + ((al * bpl) >> 16);
      SB[p] = (uint16_t)(sb < 0 ? 0 : sb > 8191 ? 8191 : sb);
    }
  }
}

static void stampStick(int i) {
  const int32_t th = thinOf(i);
  const int32_t T8 = curlOf(i, th);
  const int32_t r = 640 - ((th * 340) >> 8);
  SR2[i] = r * r;
  SIR[i] = 16777216 / (r * r);
  SI2[i] = 65536 / (2 * r);
  const int32_t L = 12288 + th * 18 + (lv[i] - 128) * 6;
  const int32_t n = ((L + 512) >> 10) * 2;
  const int32_t half = n >> 1;
  const int32_t ds = L / n;
  const int32_t dh = (T8 * 256) / n;
  const int32_t bpl = 536870912 / L;
  const int32_t km = (KMAX * (288 - T8)) >> 8;
  const int32_t kh = (ks[i] * ((km * bendOf(i)) >> 8)) >> 1;
  const int32_t kc = ((sc[i] * n) >> 13) - half;
  const int32_t ro = r + 128, ro2 = ro * ro;
  const int32_t hh = (ds >> 1) + 96;
  WF[i] = (r * ds) >> 9;
  NS[i] = n + 1;
  const int32_t a = sa[i];
  const int o = i * MAXK;
  for (int32_t side = 1; side >= -1; side -= 2) {
    int32_t px = sx[i] * 256, py = sy[i] * 256;
    for (int32_t m = side > 0 ? 0 : 1; m <= half; m++) {
      const int32_t k = m * side;
      const int32_t d = k - kc;
      const int32_t h = a + dh * k + (d <= -2 ? -kh : d >= 2 ? kh : (kh * d) >> 1);
      const int32_t c = cosA(h), s = sinA(h);
      if (m > 0) {
        px += side * ((c * ds) >> 6);
        py += side * ((s * ds) >> 6);
      }
      const int32_t cx = px >> 8, cy = py >> 8;
      const int32_t sbk = ((k + half) * 8192) / n;
      stampSlab(i, cx, cy, c, s, m == half ? side : 0, ro, ro2, hh, sbk, bpl);
      SPX[o + k + half] = cx;
      SPY[o + k + half] = cy;
      SPB[o + k + half] = sbk;
    }
  }
}

static void splatStick(int i) {
  if (!LIT[i]) return;
  const int o = i * MAXK, cb = i * (NC + 1);
  const int32_t wf = WF[i];
  for (int k = 0; k < NS[i]; k++) {
    const int b = cb + ((SPB[o + k] + 64) >> 7);
    const int32_t r = (CR[b] * wf) >> 8, g = (CG[b] * wf) >> 8, bl = (CB[b] * wf) >> 8;
    const int32_t gx = (SPX[o + k] - 512) >> 2, gy = (SPY[o + k] - 512) >> 2;
    const int32_t c0 = gx >> 8, r0 = gy >> 8, wx = gx & 255, wy = gy & 255;
    for (int q = 0; q < 4; q++) {
      const int32_t cc = c0 + (q & 1), rr = r0 + (q >> 1);
      if (cc < 0 || cc >= HW || rr < 0 || rr >= HH) continue;
      const int32_t w = (((q & 1) ? wx : 256 - wx) * ((q >> 1) ? wy : 256 - wy)) >> 8;
      const int oo = rr * HW + cc;
      HR[oo] += (r * w) >> 8;
      HG[oo] += (g * w) >> 8;
      HB[oo] += (bl * w) >> 8;
    }
  }
}

static void glowStick(int i, int32_t peak, int32_t ag) {
  const int base = i * (NC + 1);
  const int32_t p_ = ph[i];
  int32_t g0 = 0;
  if (p_ == 1) {
    int32_t idx = prog[i] >> 8;
    if (idx > 1023) idx = 1023;
    const int32_t a = age[i];
    const int32_t rise = a >= 700000 ? 256 : a / 2734;
    g0 = ((((EXP[idx] >> 7) * rise) >> 8) * peak) >> 8;
  } else if (p_ == 2) {
    g0 = 20 - (sp[i] >> 18);
    if (g0 < 0) g0 = 0;
  }
  int32_t fa_ = 0;
  if (p_ == 1 && age[i] < FLASH_US) {
    const int32_t q = 256 - (age[i] * 256) / FLASH_US;
    fa_ = (((q * q) >> 8) * 420) >> 8;
  }
  LIT[i] = g0 > 0 || fa_ > 0 ? 1 : 0;
  if (!LIT[i]) return;
  const int32_t A = (ag * (256 - mx[i])) >> 8;
  const int32_t c = sc[i], no = nzo[i], nb = i * 16;
  const int32_t* dy = DYE[col[i]];
  int32_t hL = 0, hR = 0;
  if (p_ == 1) {
    const int32_t base = 32 + (((shake + 256) * 224) >> 9);
    int32_t fl = base + ((el[i] * 96) >> 8), fr = base + ((er[i] * 96) >> 8);
    fl = (fl > 256 ? 256 : fl) * 32 - eLs[i];
    fr = (fr > 256 ? 256 : fr) * 32 - eRs[i];
    hL = fl < 0 ? 0 : fl > 256 ? 256 : fl;
    hR = fr < 0 ? 0 : fr > 256 ? 256 : fr;
  }
  for (int b = 0; b <= NC; b++) {
    const int32_t pos = b * 128;
    const int32_t dist = pos >= c ? pos - c : c - pos;
    const int32_t ext = pos >= c ? eRs[i] : eLs[i];
    const int32_t hk = pos >= c ? hR : hL;
    const int32_t p = (b * 64 + no) & 4095;
    const int32_t k = p >> 8, f = p & 255;
    const int32_t n0 = nz[nb + k], n1 = nz[nb + ((k + 1) & 15)];
    const int32_t nzv = n0 + (((n1 - n0) * SM[f]) >> 8);
    int32_t fr = ext - dist + (((nzv - 128) * A) >> 8);
    fr = fr < 0 ? 0 : fr > 384 ? 256 : (fr * 171) >> 8;
    const int32_t sv_ = 256 - ((A * nzv) >> 8);
    int32_t g = (((g0 * fr) >> 8) * sv_) >> 8;
    if (hk > 0) {
      const int32_t hd = ext - dist - 256;
      const int32_t t = 384 - (hd < 0 ? -hd : hd);
      if (t > 0) g += (((g0 * ((t * 171) >> 8)) >> 8) * hk) >> 8;
    }
    const int32_t wd = 896 - dist;
    const int32_t w = (wd > 0 ? (fa_ * wd) / 896 : 0) + (g > 220 ? g - 220 : 0);
    CR[base + b] = ((dy[0] * g) >> 8) + w;
    CG[base + b] = ((dy[1] * g) >> 8) + w;
    CB[base + b] = ((dy[2] * g) >> 8) + w;
  }
}

static bool still(int i) { return !mv[i] && !(ph[i] == 1 && age[i] < 650000); }

static void copyRows(bool toBase, int32_t y0, int32_t y1) {
  if (y0 > y1) return;
  const int a = y0 * W, n = (y1 + 1 - y0) * W;
  if (toBase) {
    memcpy(bID + a, ID + a, n);
    memcpy(bID2 + a, ID2 + a, n);
    memcpy(bDD + a, DD + a, n * 2);
    memcpy(bDD2 + a, DD2 + a, n * 2);
    memcpy(bSB + a, SB + a, n * 2);
    memcpy(bSB2 + a, SB2 + a, n * 2);
  } else {
    memcpy(ID + a, bID + a, n);
    memcpy(ID2 + a, bID2 + a, n);
    memcpy(DD + a, bDD + a, n * 2);
    memcpy(DD2 + a, bDD2 + a, n * 2);
    memcpy(SB + a, bSB + a, n * 2);
    memcpy(SB2 + a, bSB2 + a, n * 2);
  }
}

static int32_t restamp() {
  const int n = nOrd;
  int keep = 0;
  if (curl == baseCurl) {
    while (keep < baseN && keep < n && ord[keep] == bOrd[keep] && still(ord[keep])) keep++;
  }
  int lo = 0;
  while (lo < n && still(ord[lo])) lo++;
  int32_t f0, f1;
  const bool full = keep < baseN || curl != baseCurl;
  if (full) {
    memset(ID, 0xFF, W * H);
    memset(ID2, 0xFF, W * H);
    baseN = 0;
    baseCurl = curl;
    f0 = 0;
    f1 = H - 1;
  } else {
    copyRows(false, smin, smax);
    f0 = smin;
    f1 = smax;
  }
  rmin = H;
  rmax = -1;
  for (int j = baseN; j < lo; j++) {
    stampStick(ord[j]);
    bOrd[j] = ord[j];
  }
  if (full) copyRows(true, 0, H - 1);
  else if (lo > baseN) copyRows(true, rmin, rmax);
  if (lo > baseN) baseN = lo;
  if (rmin < f0) f0 = rmin;
  if (rmax > f1) f1 = rmax;
  rmin = H;
  rmax = -1;
  for (int j = lo; j < n; j++) stampStick(ord[j]);
  smin = rmin;
  smax = rmax;
  if (rmin < f0) f0 = rmin;
  if (rmax > f1) f1 = rmax;
  return f0 > f1 ? -1 : f0 * 256 + f1;
}

static void boxH(const int32_t* src, int32_t* dst, int32_t rb) {
  const int32_t rc = RCP[2 * rb + 1];
  for (int y = 0; y < HH; y++) {
    const int32_t* sr = src + y * HW;
    int32_t* dr = dst + y * HW;
    int32_t s = 0;
    int x = 0;
    for (; x < rb; x++) s += sr[x];
    for (x = 0; x < rb; x++) {
      s += sr[x + rb];
      dr[x] = (s * rc) >> 16;
    }
    for (; x < HW - rb; x++) {
      s += sr[x + rb];
      dr[x] = (s * rc) >> 16;
      s -= sr[x - rb];
    }
    for (; x < HW; x++) {
      dr[x] = (s * rc) >> 16;
      s -= sr[x - rb];
    }
  }
}
static void boxV(const int32_t* src, int32_t* dst, int32_t rb) {
  const int32_t rc = RCP[2 * rb + 1];
  const int up = rb * HW;
  for (int x = 0; x < HW; x++) {
    int32_t s = 0;
    int y = 0, q = x;
    for (; y < rb; y++) s += src[y * HW + x];
    for (y = 0; y < rb; y++, q += HW) {
      s += src[q + up];
      dst[q] = (s * rc) >> 16;
    }
    for (; y < HH - rb; y++, q += HW) {
      s += src[q + up];
      dst[q] = (s * rc) >> 16;
      s -= src[q - up];
    }
    for (; y < HH; y++, q += HW) {
      dst[q] = (s * rc) >> 16;
      s -= src[q - up];
    }
  }
}
static void blur(int32_t* g, int32_t rb) {
  for (int k = 0; k < 2; k++) {
    boxH(g, HT, rb);
    boxV(HT, g, rb);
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
  const int32_t ch = chill;
  const int32_t peak = 170 + (((ch + 256) * 85) >> 8);
  const int32_t rb = 1 + (((ch + 256) * 3 + 128) >> 9);
  const int32_t fg = 110 + (((ch + 256) * 60) >> 9);
  const int32_t af = 35840 / fg;
  const int32_t ag = ((256 - shake) * 110) >> 8;

  for (int j = 0; j < nOrd; j++) glowStick(ord[j], peak, ag);
  if (dirty || curl != lastCurl) {
    const int32_t rows = restamp();
    dirty = 0;
    lastCurl = curl;
    const int pe = rows < 0 ? 0 : ((rows & 255) + 1) * W;
    for (int p = rows < 0 ? 0 : (rows >> 8) * W; p < pe; p++) {
      const int i = ID[p];
      if (i < 0) continue;
      int32_t a = 128 + (((SR2[i] - DD[p] * 16) * SI2[i]) >> 8);
      AT[p] = (uint8_t)(a < 0 ? 0 : a > 255 ? 255 : a);
      int32_t q = (DD[p] * SIR[i]) >> 12;
      PM[p] = (uint16_t)PMQ[q > 256 ? 256 : q];
      BI[p] = (uint16_t)(i * (NC + 1) + ((SB[p] + 64) >> 7));
      const int j = ID2[p];
      if (j < 0) continue;
      a = 128 + (((SR2[j] - DD2[p] * 16) * SI2[j]) >> 8);
      AU[p] = (uint8_t)(a < 0 ? 0 : a > 255 ? 255 : a);
      q = (DD2[p] * SIR[j]) >> 12;
      PU[p] = (uint16_t)PMQ[q > 256 ? 256 : q];
      BU[p] = (uint16_t)(j * (NC + 1) + ((SB2[p] + 64) >> 7));
    }
  }
  memset(HR, 0, HW * HH * 4);
  memset(HG, 0, HW * HH * 4);
  memset(HB, 0, HW * HH * 4);
  for (int j = 0; j < nOrd; j++) splatStick(ord[j]);
  blur(HR, rb);
  blur(HG, rb);
  blur(HB, rb);
  for (int k = 0; k < HW * HH; k++) {
    const int32_t r = HR[k] > 40000 ? 40000 : HR[k], g = HG[k] > 40000 ? 40000 : HG[k], b = HB[k] > 40000 ? 40000 : HB[k];
    HR[k] = r - 20 + (r <= 380 ? KN[r] : 0);
    HG[k] = g - 20 + (g <= 380 ? KN[g] : 0);
    HB[k] = b - 20 + (b <= 380 ? KN[b] : 0);
  }

  for (int y = 0, p = 0; y < H; y++) {
    const int32_t pos = y * 64 - 96;
    int32_t r0 = pos >> 8, r1 = r0 + 1;
    const int32_t wy = pos & 255;
    r0 = (r0 < 0 ? 0 : r0 > HH - 1 ? HH - 1 : r0) * HW;
    r1 = (r1 < 0 ? 0 : r1 > HH - 1 ? HH - 1 : r1) * HW;
    for (int c = 0; c < HW; c++) {
      LR[c] = ((HR[r0 + c] + (((HR[r1 + c] - HR[r0 + c]) * wy) >> 8)) * fg) >> 8;
      LG[c] = ((HG[r0 + c] + (((HG[r1 + c] - HG[r0 + c]) * wy) >> 8)) * fg) >> 8;
      LB[c] = ((HB[r0 + c] + (((HB[r1 + c] - HB[r0 + c]) * wy) >> 8)) * fg) >> 8;
    }
    XR[0] = XR[1] = LR[0];
    XG[0] = XG[1] = LG[0];
    XB[0] = XB[1] = LB[0];
    XR[62] = XR[63] = LR[HW - 1];
    XG[62] = XG[63] = LG[HW - 1];
    XB[62] = XB[63] = LB[HW - 1];
    for (int c = 0; c < HW - 1; c++) {
      const int32_t dr = LR[c + 1] - LR[c], dg = LG[c + 1] - LG[c], db = LB[c + 1] - LB[c];
      int32_t vr = LR[c] * 256 + dr * 32, vg = LG[c] * 256 + dg * 32, vb = LB[c] * 256 + db * 32;
      for (int t = 4 * c + 2; t < 4 * c + 6; t++) {
        XR[t] = vr >> 8;
        XG[t] = vg >> 8;
        XB[t] = vb >> 8;
        vr += dr * 64;
        vg += dg * 64;
        vb += db * 64;
      }
    }
    for (int x = 0; x < W; x++, p++) {
      const int32_t hr = XR[x], hg = XG[x], hb = XB[x];
      int32_t fr = 2 + hr, fgg = 2 + hg, fb = 3 + hb;
      fr = fr > 255 ? 255 : fr;
      fgg = fgg > 255 ? 255 : fgg;
      fb = fb > 255 ? 255 : fb;
      const int i = ID[p];
      if (i >= 0) {
        const int32_t ar = (hr * af) >> 8, ag2 = (hg * af) >> 8, ab = (hb * af) >> 8;
        const int32_t lum = (ar + 2 * ag2 + ab) >> 2;
        const int32_t at = AT[p];
        int32_t ur = 0, ug = 0, ub = 0;
        const int j = ID2[p];
        if (j >= 0 && (at < 255 || LIT[j])) {
          const int32_t au = AU[p];
          int32_t er = 0, eg = 0, eb = 0;
          if (LIT[j]) {
            const int32_t pm = PU[p];
            const int b = BU[p];
            er = (CR[b] * pm) >> 8;
            eg = (CG[b] * pm) >> 8;
            eb = (CB[b] * pm) >> 8;
            er = er > 255 ? 255 : er;
            eg = eg > 255 ? 255 : eg;
            eb = eb > 255 ? 255 : eb;
          }
          if (at < 255) {
            const int32_t* dj = DYE[col[j]];
            const int32_t rim = (lum * (256 - PU[p])) >> 8;
            int32_t tr = er + (ar >> 1) + ((dj[0] * lum) >> 10) + rim;
            int32_t tg = eg + (ag2 >> 1) + ((dj[1] * lum) >> 10) + rim;
            int32_t tb = eb + (ab >> 1) + ((dj[2] * lum) >> 10) + rim;
            tr = tr > 255 ? 255 : tr;
            tg = tg > 255 ? 255 : tg;
            tb = tb > 255 ? 255 : tb;
            fr += ((tr - fr) * au) >> 8;
            fgg += ((tg - fgg) * au) >> 8;
            fb += ((tb - fb) * au) >> 8;
          }
          ur = (er * au) >> 8;
          ug = (eg * au) >> 8;
          ub = (eb * au) >> 8;
        }
        int32_t er = 0, eg = 0, eb = 0;
        if (LIT[i]) {
          const int32_t pm = PM[p];
          const int b = BI[p];
          er = (CR[b] * pm) >> 8;
          eg = (CG[b] * pm) >> 8;
          eb = (CB[b] * pm) >> 8;
        }
        const int32_t* dy = DYE[col[i]];
        const int32_t rim = (lum * (256 - PM[p])) >> 8;
        int32_t tr = er + (ar >> 1) + ((dy[0] * lum) >> 10) + rim + ((ur * 140) >> 8);
        int32_t tg = eg + (ag2 >> 1) + ((dy[1] * lum) >> 10) + rim + ((ug * 140) >> 8);
        int32_t tb = eb + (ab >> 1) + ((dy[2] * lum) >> 10) + rim + ((ub * 140) >> 8);
        tr = tr > 253 ? 255 : tr + 2;
        tg = tg > 253 ? 255 : tg + 2;
        tb = tb > 252 ? 255 : tb + 3;
        if (at == 255) {
          fr = tr;
          fgg = tg;
          fb = tb;
        } else {
          fr += ((tr - fr) * at) >> 8;
          fgg += ((tg - fgg) * at) >> 8;
          fb += ((tb - fb) * at) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)fr, (uint8_t)fgg, (uint8_t)fb);
    }
  }
  PFCanvas::present();
}

}  // namespace ColdLight
