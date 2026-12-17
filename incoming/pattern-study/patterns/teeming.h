// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Teeming
// Author:  patternflow-lab
// Lineage: sand casting and the gating of a casting tree, where a gate low on a part fills it calmly from below and a gate high on it lets the metal fall in, and the sprue's level stands still while a part below its gate fills, like a chain of communicating vessels; original, pattern round 574
// Twin:    incoming/pattern-study/patterns/teeming.js (the JavaScript is the source of truth)
//
// The device's copy of Teeming, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. A flask is laid once: the parts and gates as
// pixels, a two-pass chamfer for the distance to the sand, and the area of
// each row from the bottom, so a tick of pouring is a few compares over at
// most eight parts and a row stamped when the level crosses it. When the
// stack steps down the upper flask's rows are copied to the lower's. A frame
// is one pass over the LEDs of each flask, a table read for each filled
// pixel's colour from its age and its distance to the sand, then the streams,
// jets, flames, ladle and sparks on top. Six per-pixel arrays, the frame
// buffer and the last tree's picture, 91 KB together, come from PFMem in
// setup(). No libm call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Teeming {
const char* NAME = "Teeming";
const char* const KNOB_LABELS[4] = {"Gate", "Cavities", "Pour", "Damp"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t SH = 55;
constexpr int32_t OA = 15, OB = OA + SH;
constexpr int NP = 8;
constexpr int NSP = 48;
constexpr int NST = 48;  // wisps of steam at most
constexpr uint16_t EMPTY = 65535;
constexpr int32_t POUR = 0, HOLD = 1, DROP = 2, STEP = 3;
constexpr int32_t THOLD = 100, TKNOCK = 150, TDROP = 50, TSTEP = 100, LAG = 30, TDOWN = 32;
constexpr int32_t FL = 3;  // how far a bare tree drops onto the board
constexpr int32_t POOL[5] = {1, 2, 3, 4, 6};
constexpr int32_t CUPHW[5] = {5, 4, 4, 3, 3};
constexpr int32_t SANDS[12] = {40, 40, 40, 66, 58, 42, 46, 52, 36, 64, 38, 28};  // green sand, silica, olivine, red
constexpr int32_t RATE[10] = {80, 105, 139, 182, 240, 316, 416, 547, 720, 720};
constexpr int32_t RK[8] = {0, 6554, 14418, 24904, 36045, 47186, 57672, 65536};
// iron, bronze, aluminium
constexpr int32_t RC[3][8][3] = {
    {{34, 31, 30}, {60, 12, 8}, {128, 18, 5}, {205, 44, 5}, {246, 104, 12}, {255, 172, 42}, {255, 226, 124}, {255, 250, 218}},
    {{88, 56, 28}, {96, 30, 10}, {150, 30, 6}, {215, 62, 8}, {250, 120, 16}, {255, 182, 54}, {255, 212, 108}, {255, 230, 156}},
    {{76, 74, 72}, {96, 66, 58}, {118, 46, 34}, {150, 36, 18}, {188, 50, 18}, {214, 74, 24}, {230, 102, 36}, {240, 132, 56}},
};
constexpr int32_t HOT[12] = {255, 236, 170, 12, 255, 210, 112, 9, 246, 150, 84, 8};
constexpr int32_t SPK[3] = {256, 96, 16};
constexpr int32_t KM[3] = {256, 320, 640};
constexpr int32_t MOUTH[9] = {255, 180, 70, 255, 156, 30, 240, 100, 30};
constexpr int32_t LCOS[17] = {252, 250, 247, 244, 241, 237, 232, 227, 222, 216, 210, 203, 196, 189, 181, 173, 165};
constexpr int32_t LSIN[17] = {44, 55, 66, 77, 88, 98, 108, 118, 128, 138, 147, 156, 165, 173, 181, 189, 196};
// where the nearest cavity is from a pixel of sand, nearest first
constexpr int32_t RDX[24] = {-1, 1, 0, 0, -1, 1, -1, 1, -2, 2, 0, 0, -2, 2, -2, 2, -1, 1, -1, 1, -2, 2, -2, 2};
constexpr int32_t RDY[24] = {0, 0, -1, 1, -1, -1, 1, 1, 0, 0, -2, 2, -1, -1, 1, 1, -2, -2, 2, 2, -2, -2, 2, 2};

// knobs, opening where the Lab opens them
float gateK = 0.0f;
float cavitiesK = 2.0f;
float pourK = 0.0f;
float dampK = 0.06f;

static int32_t EXPT[256];
static uint8_t COL[3 * 257 * 3];
static int32_t KQ[27];

static uint8_t* own = nullptr;   // 0 sand, 1 the sprue's system, 2 + j the hollow of part j under its gate
static uint8_t* dist = nullptr;  // distance to the sand, 1..8
static uint16_t* tf = nullptr;   // the tick of its flask's clock a pixel filled, EMPTY before
static uint8_t* grain = nullptr; // low four bits the sand's grain, high four when it falls at the knock
static uint8_t* hole = nullptr;  // metal: a gas hole's rank; sand: 255 a vent, 1..24 the rind
static uint8_t* scr = nullptr;
static uint8_t* buf = nullptr;   // the frame, 64 x 128 x 3
static uint8_t* pile = nullptr;  // the last bare tree on the board, 64 x 55 x 3

static int32_t AS[H + 1];
static int32_t AB[NP * (H + 1)];
static int32_t pcx[NP], pcy[NP], prx[NP], pry[NP], pside[NP];
static int32_t gbv[NP], gm[NP], gsv[NP];
static int32_t capS[NP], capB[NP], VB[NP], LB[NP];
static uint16_t spT[W], spTB[W];
static int32_t sx[NSP], sy[NSP], svx[NSP], svy[NSP], sl[NSP];
static int32_t wx[NST], wy[NST], wvx[NST], wvy[NST], wa[NST], wl[NST], wf[NST];
static int32_t vent[NP];
static int32_t ws = 0, wsB = 0;
static uint32_t rq = 0x2545f491u;  // steam's own generator, so the flasks' draws stay as they are
static int32_t heatA[W], heatB[W];
static int32_t tcs[2], tint[2], mtl[2];

static int init = 0;
static int32_t acc = 0;
static uint32_t rs = 1;
static int32_t so = OA, n = 0, np = 2, gq = 8, rate = 240, w = 135;
static uint32_t seedA = 1, seedB = 1;
static int32_t VS = 0, LS = H, capT = 0, recv = 0;
static int32_t mt = 0, mtB = 0, aEnd = 0, bEnd = 0, kB = 0;
static int32_t phase = POUR, pt = 0, spill = 0, spe = 0, spa = 0, T = 0;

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
static inline int32_t hash8(uint32_t a) { return (int32_t)((a * 2654435761u) >> 24); }

static void tables() {
  EXPT[0] = 65535;
  for (int i = 1; i < 256; i++) EXPT[i] = (int32_t)(((uint32_t)EXPT[i - 1] * 63520u) >> 16);
  for (int m = 0; m < 3; m++)
    for (int i = 0; i <= 256; i++) {
      const int32_t Tq = i < 256 ? EXPT[i] : 0;
      int k = 0;
      while (k < 6 && Tq >= RK[k + 1]) k++;
      const int32_t f = ((Tq - RK[k]) << 8) / (RK[k + 1] - RK[k]);
      for (int c = 0; c < 3; c++)
        COL[(m * 257 + i) * 3 + c] = (uint8_t)(RC[m][k][c] + (((RC[m][k + 1][c] - RC[m][k][c]) * f) >> 8));
    }
  for (int m = 0; m < 3; m++)
    for (int d = 0; d < 9; d++) KQ[m * 9 + d] = ((2097152 / (120 + 230 * (d < 1 ? 1 : d))) * KM[m]) >> 8;
}

// ---- the mould ----

static bool inside(int32_t t, int32_t dx, int32_t dy, int32_t rx, int32_t ry) {
  const int32_t u = (dx * 256) / rx, v = (dy * 256) / ry;
  const int32_t e = u * u + v * v;
  if (t == 0) return e <= 65536;
  if (t == 1) return e <= 65536 && e >= 18000;
  if (t == 2) {
    if (e > 65536) return false;
    if (e >= 34000 || e <= 7000) return true;
    return (u < 0 ? -u : u) <= 40 || (v < 0 ? -v : v) <= 40;
  }
  if (t == 3) {
    if (v < -256 || v > 256) return false;
    if (v < 0) return u * u * 2 + v * v <= 65536;
    const int32_t hw = 181 + ((v * 75) >> 8);
    return (u < 0 ? -u : u) <= hw;
  }
  const int32_t au = u < 0 ? -u : u, av = v < 0 ? -v : v;
  return av <= 222 && 222 * au + 128 * av <= 56832 && e >= 10000;
}

static void build(int32_t o, uint32_t seed) {
  const int32_t y0 = o, y1 = o + SH;
  const uint32_t keep = rs;
  rs = seed;
  int32_t cnt = POOL[np] + rndi(3) - 1;
  if (cnt < 1) cnt = 1;
  const bool comb = cnt <= 3 && rndi(2) == 0;
  const int32_t lf = comb ? rndi(2) : 0;
  const int32_t tc = comb ? (lf ? 6 + rndi(4) : 54 + rndi(4)) : cnt >= 4 ? 22 + rndi(21) : 10 + rndi(45);
  const int f = o == OA ? 0 : 1;
  tcs[f] = tc;
  tint[f] = (rndi(4) << 9) | (110 + rndi(300));
  mtl[f] = rndi(3);
  for (int i = y0 * W; i < y1 * W; i++) {
    own[i] = 0;
    tf[i] = EMPTY;
    hole[i] = 0;
    grain[i] = (uint8_t)(rnd() >> 24);
  }
  for (int k = 0; k < 5; k++) {
    const int32_t hw = CUPHW[k];
    for (int x = tc - hw; x < tc + hw; x++) own[(o + 1 + k) * W + x] = 1;
  }
  for (int y = o + 6; y <= o + 49; y++) {
    const int32_t hw = y > o + 44 ? 3 : 2;
    for (int x = tc - hw; x < tc + hw; x++) own[y * W + x] = 1;
  }
  if (comb) {
    for (int y = o + 45; y <= o + 47; y++)
      for (int x = lf ? tc + 2 : 3; x <= (lf ? 60 : tc - 4); x++) own[y * W + x] = 1;
    const int32_t sx0 = lf ? tc + 5 : 3, sw = ((lf ? 60 : tc - 6) - sx0 + 1) / cnt;
    for (int j = 0; j < cnt; j++) {
      int32_t rx = ((sw - 6) >> 1) - rndi(2);
      if (rx > 14) rx = 14 - rndi(3);
      if (rx < 3) rx = 3;
      const int32_t ry = 6 + rndi(10);
      const int32_t cx = sx0 + j * sw + (sw >> 1), cy = o + 42 - ry - rndi(3);
      int32_t t = rndi(5);
      if ((t == 1 || t == 2 || t == 4) && (rx < 7 || ry < 7)) t = t == 2 ? 3 : 0;
      pside[j] = lf;
      pcx[j] = cx;
      pcy[j] = cy;
      prx[j] = rx;
      pry[j] = ry;
      for (int y = cy - ry; y <= cy + ry; y++)
        for (int x = cx - rx; x <= cx + rx; x++)
          if (inside(t, x - cx, y - cy, rx, ry)) own[y * W + x] = (uint8_t)(10 + j);
    }
  }
  const int32_t first = comb ? 0 : rndi(2);
  const bool okL = tc >= 20, okR = tc <= 44;
  int32_t nl = 0, nr = 0;
  for (int j = 0; j < cnt && !comb; j++) {
    const int32_t sd = okL && okR ? (j + first) & 1 : okR ? 1 : 0;
    pside[j] = sd;
    if (sd) nr++;
    else nl++;
  }
  int32_t kl = 0, kr = 0;
  const int32_t py0 = o + 9, py1 = o + 47;
  for (int j = 0; j < cnt && !comb; j++) {
    const int32_t sd = pside[j], m = sd ? nr : nl, k = sd ? kr++ : kl++;
    const int32_t sh = (py1 - py0) / m;
    int32_t ry = (sh >> 1) - 2 - rndi(3);
    if (ry > 15) ry = 15 - rndi(3);
    if (ry < 5) ry = 5;
    int32_t rx = 7 + rndi(6);
    if (cnt >= 4) rx = 6 + rndi(5);
    if (!(okL && okR)) rx += 3;
    const int32_t cap = sd ? (56 - tc) >> 1 : (tc - 8) >> 1;
    if (rx > cap) rx = cap;
    int32_t cy = py0 + k * sh + (sh >> 1);
    const int32_t room = (sh >> 1) - ry - 1;
    if (room > 0) cy += rndi(2 * room + 1) - room;
    const int32_t lo = sd ? tc + 5 + rx : 2 + rx, hi = sd ? 61 - rx : tc - 6 - rx;
    const int32_t cx = lo + rndi(hi - lo + 1);
    int32_t t = rndi(5);
    if ((t == 1 || t == 2 || t == 4) && (rx < 7 || ry < 7)) t = t == 2 ? 3 : 0;
    pcx[j] = cx;
    pcy[j] = cy;
    prx[j] = rx;
    pry[j] = ry;
    for (int y = cy - ry; y <= cy + ry; y++)
      for (int x = cx - rx; x <= cx + rx; x++)
        if (inside(t, x - cx, y - cy, rx, ry)) own[y * W + x] = (uint8_t)(10 + j);
  }
  for (int j = 0; j < cnt; j++) {
    int32_t rt = H, rb = -1;
    for (int y = pcy[j] - pry[j]; y <= pcy[j] + pry[j]; y++)
      for (int x = pcx[j] - prx[j]; x <= pcx[j] + prx[j]; x++)
        if (own[y * W + x] == 10 + j) {
          if (y < rt) rt = y;
          if (y > rb) rb = y;
        }
    const int32_t gh = pry[j] >= 10 ? 3 : 2;
    const int32_t gmax = rb, gmin = rt + gh - 1;
    const int32_t g = gmax - ((gq * (gmax - gmin)) >> 4);
    gbv[j] = g;
    const int32_t sd = pside[j];
    int32_t gs = sd ? tc + 2 : tc - 3;
    if (comb) {
      const int32_t rx0 = sd ? pcx[j] - prx[j] - 3 : pcx[j] + prx[j] + 2;
      for (int y = g - gh + 1; y <= o + 44; y++) {
        own[y * W + rx0] = 1;
        own[y * W + rx0 + 1] = 1;
      }
      gs = sd ? rx0 + 2 : rx0 - 1;
    }
    gsv[j] = gs;
    for (int y = g - gh + 1; y <= g; y++) {
      int x = gs;
      while (x > 0 && x < W - 1 && own[y * W + x] != 10 + j) x += sd ? 1 : -1;
      if (own[y * W + x] != 10 + j) continue;
      if (y == g) gm[j] = x;
      for (int xx = gs; xx != x; xx += sd ? 1 : -1) own[y * W + xx] = 1;
    }
  }
  for (int j = 0; j < cnt; j++) {
    const int32_t x = pcx[j];
    int32_t y = pcy[j] - pry[j];
    while (y < pcy[j] && own[y * W + x] != 10 + j) y++;
    int clear = 1;
    for (int32_t yy = y - 1; yy > o; yy--)
      if (own[yy * W + x]) {
        clear = 0;
        break;
      }
    if (clear)
      for (int32_t yy = y - 1; yy > o; yy--) hole[yy * W + x] = 255;
    if (o == OA) vent[j] = clear ? x : -1;
  }
  if (o == OA)
    for (int j = cnt; j < NP; j++) vent[j] = -1;
  for (int32_t y = y0 + 1; y < y1 - 2; y++)
    for (int32_t x = 1; x < W - 1; x++) {
      const int i = y * W + x;
      if (own[i] || hole[i]) continue;
      for (int c = 0; c < 24; c++) {
        const int32_t xx = x + RDX[c], yy = y + RDY[c];
        if (xx < 1 || xx > W - 2 || yy <= y0 || yy >= y1 - 2) continue;
        if (own[yy * W + xx]) {
          hole[i] = (uint8_t)(c + 1);
          break;
        }
      }
    }
  uint8_t* d = scr;
  for (int i = y0 * W; i < y1 * W; i++) d[i] = own[i] ? 255 : 0;
  for (int y = y0; y < y1; y++)
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      if (!d[i]) continue;
      int32_t v = d[i];
      const int32_t l = x > 0 ? d[i - 1] + 3 : 3, u = y > y0 ? d[i - W] + 3 : 3;
      const int32_t ul = x > 0 && y > y0 ? d[i - W - 1] + 4 : 4, ur = x < W - 1 && y > y0 ? d[i - W + 1] + 4 : 4;
      if (l < v) v = l;
      if (u < v) v = u;
      if (ul < v) v = ul;
      if (ur < v) v = ur;
      d[i] = (uint8_t)v;
    }
  for (int y = y1 - 1; y >= y0; y--)
    for (int x = W - 1; x >= 0; x--) {
      const int i = y * W + x;
      if (!d[i]) continue;
      int32_t v = d[i];
      const int32_t r = x < W - 1 ? d[i + 1] + 3 : 3, dn = y < y1 - 1 ? d[i + W] + 3 : 3;
      const int32_t dr = x < W - 1 && y < y1 - 1 ? d[i + W + 1] + 4 : 4, dl = x > 0 && y < y1 - 1 ? d[i + W - 1] + 4 : 4;
      if (r < v) v = r;
      if (dn < v) v = dn;
      if (dr < v) v = dr;
      if (dl < v) v = dl;
      d[i] = (uint8_t)v;
    }
  for (int i = y0 * W; i < y1 * W; i++) {
    const int32_t q = (d[i] + 1) / 3;
    dist[i] = (uint8_t)(q < 1 ? 1 : q > 8 ? 8 : q);
  }
  for (int j = 0; j < cnt; j++)
    for (int a = 0; a < 10; a++) {
      const int32_t x = pcx[j] - prx[j] + rndi(2 * prx[j] + 1);
      const int32_t y = pcy[j] - pry[j] + rndi(pry[j]);
      const int i = y * W + x;
      if (own[i] == 10 + j && dist[i] >= 2) hole[i] = (uint8_t)(1 + rndi(255));
    }
  for (int y = y0; y < y1; y++)
    for (int x = 0; x < W; x++) {
      const int i = y * W + x, q = own[i];
      if (q >= 10) own[i] = (uint8_t)(y > gbv[q - 10] ? 2 + q - 10 : 1);
    }
  AS[y1] = 0;
  for (int j = 0; j < NP; j++) AB[j * (H + 1) + y1] = 0;
  for (int y = y1 - 1; y >= y0; y--) {
    int32_t c = 0;
    for (int j = 0; j < NP; j++) AB[j * (H + 1) + y] = AB[j * (H + 1) + y + 1];
    for (int x = 0; x < W; x++) {
      const int q = own[y * W + x];
      if (q == 1) c++;
      else if (q >= 2) AB[(q - 2) * (H + 1) + y]++;
    }
    AS[y] = AS[y + 1] + c;
  }
  so = o;
  n = cnt;
  for (int j = 0; j < NP; j++) {
    capS[j] = j < n ? AS[gbv[j] + 1] * 256 : 0;
    capB[j] = j < n ? AB[j * (H + 1) + y0] * 256 : 0;
    VB[j] = 0;
    LB[j] = y1;
  }
  capT = AS[o + 1] * 256;
  VS = 0;
  LS = y1;
  recv = 0;
  mt = 0;
  rs = keep;
}

// how far into its cooling the metal at i is by its flask's clock, 0..256, for metal m9 / 9
static inline int32_t cool(int i, int32_t clock, int32_t m9) {
  const int32_t k = ((clock - tf[i]) * KQ[m9 + dist[i]]) >> 16;
  return k < 0 ? 0 : k > 256 ? 256 : k;
}

static void stampRow(int32_t y, int32_t q) {
  const int b = y * W;
  for (int x = 0; x < W; x++)
    if (own[b + x] == q && tf[b + x] == EMPTY) tf[b + x] = (uint16_t)mt;
}

static int32_t pourIn(int32_t f) {
  int32_t rem = f;
  recv = 0;
  for (int guard = 0; guard < 24 && rem > 0; guard++) {
    int32_t c = 0;
    for (int j = 0; j < n; j++)
      if (VB[j] < capB[j] && capS[j] <= VS) c++;
    if (c) {
      const int32_t share = (rem + c - 1) / c;
      for (int j = 0; j < n && rem > 0; j++) {
        if (VB[j] >= capB[j] || capS[j] > VS) continue;
        int32_t t = capB[j] - VB[j];
        if (t > share) t = share;
        if (t > rem) t = rem;
        VB[j] += t;
        rem -= t;
        recv |= 1 << j;
      }
      continue;
    }
    int32_t cap = capT;
    for (int j = 0; j < n; j++)
      if (VB[j] < capB[j] && capS[j] > VS && capS[j] < cap) cap = capS[j];
    int32_t ad = cap - VS;
    if (ad > rem) ad = rem;
    VS += ad;
    rem -= ad;
    if (VS >= capT) break;
  }
  int32_t r = LS;
  while (r > so + 1 && AS[r - 1] * 256 <= VS) {
    r--;
    stampRow(r, 1);
  }
  LS = r;
  for (int j = 0; j < n; j++) {
    int32_t rb = LB[j];
    const int32_t top = gbv[j] + 1, base = j * (H + 1);
    while (rb > top && AB[base + rb - 1] * 256 <= VB[j]) {
      rb--;
      stampRow(rb, 2 + j);
    }
    LB[j] = rb;
  }
  if (r < so + SH) {
    const int b = r * W;
    for (int x = 0; x < W; x++)
      if (own[b + x] == 1) tf[b + x] = (uint16_t)mt;
  }
  return rem;
}

static void replay(int32_t goal) {
  int guard = 0;
  while (VS < goal && VS < capT && guard < 8000) {
    if (mt < 65000) mt++;
    pourIn(rate);
    guard++;
  }
}

static void remake() {
  const int32_t age = mtB - bEnd;
  build(OB, seedB);
  replay(capT);
  bEnd = mt;
  mtB = mt + age;
  if (mtB > 65000) mtB = 65000;
  const int32_t ph = phase;
  const int32_t to = ph == POUR ? VS / ((capT >> 10) ? (capT >> 10) : 1) : 1024;
  build(OA, seedA);
  replay(to >= 1024 ? capT : (capT >> 10) * to);
  if (ph == HOLD) {
    aEnd = mt;
    mt += pt;
    if (mt > 65000) mt = 65000;
    spe = 0;
    for (int x = 0; x < W; x++) spT[x] = EMPTY;
  }
}

static void spark(int32_t cnt) {
  for (int k = 0; k < NSP && cnt > 0; k++) {
    if (sl[k] > 0) continue;
    sx[k] = (tcs[0] << 8) - 128 + rndi(256);
    sy[k] = OA << 8;
    svx[k] = rndi(520) - 260;
    svy[k] = -(70 + rndi(240));
    sl[k] = 18 + rndi(40);
    cnt--;
  }
}

// a wisp of steam off the wet sand: over the upper flask from its cup or a vent, or, b, off the
// lower flask where its sand has just been knocked from the hot castings
static void steam(int32_t b) {
  int k = 0;
  while (k < NST && wl[k] > 0) k++;
  if (k == NST) return;
  uint32_t r = rq;
  r ^= r << 13;
  r ^= r >> 17;
  r ^= r << 5;
  rq = r;
  int32_t x, y = OA;
  if (b) {
    int32_t f = ((kB << 8) / (256 + w)) >> 1;
    if (f > SH - 3) f = SH - 3;
    if (f < 2) return;
    x = 2 + (int32_t)(((r >> 16) * 60u) >> 16);
    y = OB + 1 + (int32_t)(((r & 65535u) * (uint32_t)f) >> 16);
  } else {
    const int32_t j = (int32_t)(((r >> 16) * (uint32_t)(n + 1)) >> 16);
    if (j == n) x = tcs[0] - 3 + (int32_t)(r & 7);
    else if (vent[j] >= 0 && (((recv >> j) & 1) || VS >= capS[j])) x = vent[j] + (int32_t)((r >> 3) & 1) - (int32_t)((r >> 4) & 1);
    else return;
  }
  wx[k] = (x << 8) + 128;
  wy[k] = y << 8;
  wvx[k] = (int32_t)((r >> 5) & 63) - 32;
  wvy[k] = -(48 + (int32_t)((r >> 11) & 63));
  wa[k] = 0;
  wl[k] = 40 + (int32_t)((r >> 20) & 63);
  wf[k] = b;
}

static void tick() {
  T++;
  if (mt < 65000) mt++;
  if (mtB < 65000) mtB++;
  pt++;
  for (int k = 0; k < NSP; k++) {
    if (sl[k] <= 0) continue;
    sx[k] += svx[k];
    sy[k] += svy[k];
    svy[k] += 11;
    sl[k]--;
    if (sx[k] < 0 || sx[k] >= W << 8 || sy[k] > OA << 8) sl[k] = 0;
  }
  for (int k = 0; k < NST; k++) {
    if (wl[k] <= 0) continue;
    wx[k] += wvx[k];
    wy[k] += wvy[k];
    wa[k]++;
    if (wa[k] >= wl[k] || wy[k] < -(4 << 8)) wl[k] = 0;
  }
  if ((phase == POUR && pt >= TDOWN) || phase == HOLD) {
    ws += (w * w) >> 9;
    while (ws >= 256) {
      ws -= 256;
      steam(0);
    }
    if (kB > 0 && kB < 2 * TKNOCK + 40) {
      wsB += (w * w) >> 8;
      while (wsB >= 256) {
        wsB -= 256;
        steam(1);
      }
    }
  }
  if (kB > 0 && kB < 2 * TKNOCK + 40) kB++;
  const bool pouring = (phase == POUR && pt >= TDOWN) || (phase == HOLD && pt < LAG);
  if (pouring) {
    spa += (rate * (96 + w) * SPK[mtl[0]]) >> 18;
    if (spa >= 256) {
      spark(spa >> 8);
      spa &= 255;
    }
  }
  if (phase == POUR) {
    if (pt < TDOWN) return;
    const int32_t rem = pourIn(rate);
    if (!kB && VS * 2 >= capT) kB = 1;
    if (VS >= capT) {
      phase = HOLD;
      pt = 0;
      spill = rem;
      spe = 0;
      aEnd = mt;
    }
  } else if (phase == HOLD) {
    if (pt < LAG) spill += rate;
    if (!kB) kB = 1;
    const int32_t e = spill >> 9;
    while (spe < e && spe < 26) {
      spe++;
      const int32_t l = tcs[0] - 6 - spe, r = tcs[0] + 5 + spe;
      if (l > 0) spT[l] = (uint16_t)mt;
      if (r < W - 1) spT[r] = (uint16_t)mt;
    }
    if (pt >= THOLD && kB >= ((TKNOCK * (256 + w)) >> 8)) {
      phase = DROP;
      pt = 0;
    }
  } else if (phase == DROP) {
    if (pt >= TDROP) {
      const int32_t cb = mtl[1] * 771, m9 = mtl[1] * 9, holeT = (w * w) >> 8;
      memset(pile, 0, (size_t)W * SH * 3);
      for (int x = 0; x < W; x++) {
        uint8_t* q = pile + ((SH - 2) * W + x) * 3;
        q[0] = 48;
        q[1] = 48;
        q[2] = 54;
      }
      for (int ly = 1; ly < SH - 2 - FL; ly++)
        for (int x = 1; x < W - 1; x++) {
          const int i = (OB + ly) * W + x;
          if (!own[i] || tf[i] == EMPTY) continue;
          const int32_t k = cool(i, mtB, m9);
          int32_t r = COL[cb + k * 3], g = COL[cb + k * 3 + 1], bl = COL[cb + k * 3 + 2];
          const int32_t sh = 256 - (((80 - dist[i] * 10) * k) >> 8);
          r = (r * sh) >> 8;
          g = (g * sh) >> 8;
          bl = (bl * sh) >> 8;
          if (hole[i] && hole[i] <= holeT && k > 6) {
            r >>= 2;
            g >>= 2;
            bl >>= 2;
          }
          uint8_t* q = pile + ((ly + FL) * W + x) * 3;
          q[0] = (uint8_t)r;
          q[1] = (uint8_t)g;
          q[2] = (uint8_t)bl;
        }
      const int a = OA * W, b = OB * W;
      for (int i = 0; i < SH * W; i++) {
        own[b + i] = own[a + i];
        dist[b + i] = dist[a + i];
        tf[b + i] = tf[a + i];
        grain[b + i] = grain[a + i];
        hole[b + i] = hole[a + i];
      }
      for (int x = 0; x < W; x++) spTB[x] = spT[x];
      tcs[1] = tcs[0];
      tint[1] = tint[0];
      mtl[1] = mtl[0];
      mtB = mt;
      bEnd = aEnd;
      kB = 0;
      seedB = seedA;
      seedA = rnd() | 1u;
      build(OA, seedA);
      spe = 0;
      spill = 0;
      for (int x = 0; x < W; x++) spT[x] = EMPTY;
      phase = STEP;
      pt = 0;
    }
  } else if (pt >= TSTEP) {
    phase = POUR;
    pt = TDOWN;
    mt = 0;
  }
}

static void reset() {
  T = 0;
  rs = 1;
  phase = POUR;
  pt = 0;
  spa = 0;
  spill = 0;
  spe = 0;
  kB = 0;
  for (int k = 0; k < NSP; k++) sx[k] = sy[k] = svx[k] = svy[k] = sl[k] = 0;
  for (int k = 0; k < NST; k++) wx[k] = wy[k] = wvx[k] = wvy[k] = wa[k] = wl[k] = wf[k] = 0;
  ws = 0;
  wsB = 0;
  rq = 0x2545f491u;
}

void setup() {
  tables();
  if (!own) own = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!dist) dist = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!tf) tf = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (!grain) grain = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!hole) hole = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!scr) scr = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!buf) buf = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!pile) pile = (uint8_t*)PFMem::alloc((size_t)W * SH * 3);
  init = 0;
  acc = 0;
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gateK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cavitiesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &pourK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!own || !dist || !tf || !grain || !hole || !scr || !buf || !pile) return;
  const int32_t g = (knob256(gateK, -256, 256) + 256) >> 5;
  int32_t p2 = (knob256(cavitiesK, 0, 1024) + 128) >> 8;
  if (p2 > 4) p2 = 4;
  const int32_t p = knob256(pourK, -256, 256) + 256;
  rate = RATE[p >> 6] + (((RATE[(p >> 6) + 1] - RATE[p >> 6]) * (p & 63)) >> 6);
  w = (knob256(dampK, -256, 256) + 256) >> 1;
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs = rs ^ (rnd32() & 0xffff0000u);
    seedB = rnd() | 1u;
    seedA = rnd() | 1u;
    np = p2;
    gq = g;
    build(OB, seedB);
    replay(capT);
    bEnd = mt;
    mtB = mt + 300;
    for (int x = 0; x < W; x++) {
      spT[x] = EMPTY;
      spTB[x] = EMPTY;
    }
    build(OA, seedA);
    replay((capT >> 10) * 360);
    phase = POUR;
    pt = TDOWN;
  }
  if (g != gq || p2 != np) {
    gq = g;
    np = p2;
    if (phase == POUR || phase == HOLD) remake();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// ---- drawing ----

static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* o = buf + (y * W + x) * 3;
  o[0] = (uint8_t)r;
  o[1] = (uint8_t)g;
  o[2] = (uint8_t)b;
}
static inline void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* o = buf + (y * W + x) * 3;
  const int32_t R = o[0] + r, G = o[1] + g, B = o[2] + b;
  o[0] = (uint8_t)(R > 255 ? 255 : R);
  o[1] = (uint8_t)(G > 255 ? 255 : G);
  o[2] = (uint8_t)(B > 255 ? 255 : B);
}
static inline int32_t tri(int32_t p) {
  const int32_t q = p & 255;
  return q < 128 ? q : 255 - q;
}
static inline void hot(int32_t x, int32_t y, int32_t ph, int32_t m) {
  const int32_t f = tri(ph) >> 2, h = m * 4;
  put(x, y, HOT[h], HOT[h + 1] - f, HOT[h + 2] - ((f * HOT[h + 3]) >> 2));
}

static inline int32_t kth(int32_t x, int32_t ly, int32_t gr, int32_t salt) {
  const int32_t clump = hash8((uint32_t)(((ly >> 2) << 4) + (x >> 2) + salt)) >> 4;
  const int32_t j = (((gr >> 4) * (256 - w) + clump * w) >> 8) << 1;
  return (((ly << 1) + j) * (256 + w)) >> 8;
}

static void flask(int32_t o, int32_t yo, int32_t clock, int32_t kb, int32_t mf, int32_t* heat, int f) {
  const int32_t salt = tint[f], t3 = (salt >> 9) * 3, fb = ((salt & 511) * (330 - ((w * 210) >> 8))) >> 8;
  const int32_t cb = mtl[f] * 771, m9 = mtl[f] * 9;
  int32_t sr = (SANDS[t3] * fb) >> 8, sg = (SANDS[t3 + 1] * fb) >> 8, sb = (SANDS[t3 + 2] * fb) >> 8;
  if (sr < 8) sr = 8;
  if (sg < 8) sg = 8;
  if (sb < 8) sb = 8;
  const int32_t holeT = (w * w) >> 8;
  for (int ly = 0; ly < SH - 1; ly++) {
    const int32_t y = o + ly, syy = y + yo;
    if (syy < 0 || syy >= H) continue;
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      uint8_t* q = buf + (syy * W + x) * 3;
      if (ly == SH - 2) {
        q[0] = 48;
        q[1] = 48;
        q[2] = 54;
        continue;
      }
      if (ly == 0) continue;
      if (x == 0 || x == W - 1) {
        if (!kb) {
          const bool rv = (ly & 15) == 7;
          q[0] = rv ? 90 : 58;
          q[1] = rv ? 92 : 60;
          q[2] = rv ? 100 : 68;
        }
        continue;
      }
      const int32_t gr = grain[i], h = hole[i];
      const int c = own[i];
      const bool sand = !kb || kb < kth(x, ly, gr, salt) + (c || !h || h == 255 ? 0 : h <= 8 ? 36 : 18);
      if (!c) {
        if (sand && h == 255) {
          q[0] = (uint8_t)((sr * 3) >> 3);
          q[1] = (uint8_t)((sg * 3) >> 3);
          q[2] = (uint8_t)((sb * 3) >> 3);
        } else if (sand) {
          const int32_t g = (gr & 15) - 8;
          int32_t r = sr + g, gg = sg + g, b = sb + (g >> 1);
          if (h) {
            const int j = i + RDY[h - 1] * W + RDX[h - 1];
            if (tf[j] != EMPTY) {
              const int32_t k = cool(j, clock, m9);
              const bool near = h <= 8;
              const int32_t bu = k >= 32 ? 256 : k << 3;
              const int32_t dk = (bu * (near ? 96 + (w >> 1) : 48 + (w >> 2))) >> 8;
              r = (r * (256 - dk)) >> 8;
              gg = (gg * (256 - dk)) >> 8;
              b = (b * (256 - dk)) >> 8;
              const int32_t hot = 256 - k * 3;
              if (hot > 0) {
                const int32_t gl = near ? hot : hot >> 1;
                r += (gl * 180) >> 8;
                gg += (gl * 50) >> 8;
                b += (gl * 6) >> 8;
                if (r > 255) r = 255;
              }
            }
          }
          q[0] = (uint8_t)r;
          q[1] = (uint8_t)gg;
          q[2] = (uint8_t)b;
        }
      } else if (tf[i] != EMPTY) {
        const int32_t k = cool(i, clock, m9);
        int32_t r = COL[cb + k * 3], g = COL[cb + k * 3 + 1], b = COL[cb + k * 3 + 2];
        const int32_t sh = 256 - (((80 - dist[i] * 10) * k) >> 8);
        r = (r * sh) >> 8;
        g = (g * sh) >> 8;
        b = (b * sh) >> 8;
        if (hole[i] && hole[i] <= holeT && k > 6) {
          r >>= 2;
          g >>= 2;
          b >>= 2;
        }
        if (k < 160) heat[x] += 160 - k;
        if (mf) {
          put(x, syy + mf - 1, r, g, b);
          continue;
        }
        q[0] = (uint8_t)r;
        q[1] = (uint8_t)g;
        q[2] = (uint8_t)b;
      } else if (sand) {
        q[0] = (uint8_t)((sr * 5) >> 4);
        q[1] = (uint8_t)((sg * 5) >> 4);
        q[2] = (uint8_t)((sb * 5) >> 4);
      }
    }
  }
  if (kb) {
    for (int ly = 1; ly < SH - 2; ly++)
      for (int x = 1; x < W - 1; x++) {
        const int i = (o + ly) * W + x;
        if (own[i]) continue;
        const int32_t gr = grain[i], h = hole[i];
        const int32_t a = kb - kth(x, ly, gr, salt) - (!h || h == 255 ? 0 : h <= 8 ? 36 : 18);
        if (a < 0) continue;
        const int32_t dy = (a * a * 3) >> 4;
        if (dy > 14 || ly + dy > SH - 3) continue;
        const int32_t syy = o + ly + dy + yo;
        if (syy < 0 || syy >= H) continue;
        if (buf[(syy * W + x) * 3] > 90) continue;
        const int32_t g = (gr & 15) - 8;
        put(x, syy, (sr + g) >> 1, (sg + g) >> 1, (sb + (g >> 1)) >> 1);
      }
  }
}

static void flames(const int32_t* heat, int32_t o, int32_t y, int32_t hmax) {
  for (int x = 1; x < W - 1; x++) {
    if (hole[(o + 1) * W + x] != 255) continue;
    int32_t h = (heat[x] * w) >> 15;
    if (h <= 0) continue;
    const int32_t fl = 128 + tri(x * 53 + T * 7) + (tri(x * 97 - T * 13) >> 1);
    h = (h * fl) >> 8;
    if (h > hmax) h = hmax;
    const int32_t sway = tri(x * 29 + T * 4) - 64;
    for (int k = 0; k < h; k++) {
      const int32_t xs = x + (sway * k) / (h * 24);
      const int32_t f = (k * 256) / h;
      int32_t r, g, b;
      if (k == 0) {
        r = 50;
        g = 80;
        b = 220;
      } else if (f < 96) {
        r = 255;
        g = 214;
        b = 110;
      } else if (f < 176) {
        r = 255;
        g = 150;
        b = 36;
      } else {
        r = 200;
        g = 64;
        b = 14;
      }
      const int32_t a = 160 + (w >> 2) - (f >> 2);
      add(xs, y - k, (r * a) >> 8, (g * a) >> 8, (b * a) >> 8);
      if (f < 96 && k > 0) {
        add(xs - 1, y - k, (r * a) >> 10, (g * a) >> 10, (b * a) >> 10);
        add(xs + 1, y - k, (r * a) >> 10, (g * a) >> 10, (b * a) >> 10);
      }
    }
  }
}

static void flash(const uint16_t* sp, int32_t y, int32_t clock, int32_t m) {
  for (int x = 1; x < W - 1; x++) {
    if (sp[x] == EMPTY) continue;
    int32_t k = ((clock - sp[x]) * KQ[m * 9 + 1]) >> 16;
    k = k < 0 ? 0 : k > 256 ? 256 : k;
    const int c = (m * 257 + k) * 3;
    put(x, y, COL[c], COL[c + 1], COL[c + 2]);
  }
}

static void ladle(int32_t px, int32_t py, int32_t tk, bool full, bool pouring, int mir, int32_t m) {
  const int32_t c = LCOS[tk], sn = LSIN[tk];
  for (int32_t y = py - 15; y <= py + 14; y++) {
    if (y < 0 || y >= OA) continue;
    for (int32_t x = mir ? px - 3 : px - 30; x <= (mir ? px + 30 : px + 3); x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = mir ? px - x : x - px, dy = y - py;
      const int32_t u = dx * c + dy * sn, v = dy * c - dx * sn;
      const int32_t uc = u + 2048;
      const int32_t au = uc < 0 ? -uc : uc;
      int32_t hw = 2048 - (v * 2) / 12;
      if (v > 2304) {
        const int32_t e = v - 2304;
        hw -= (e * e) >> 10;
      }
      int32_t r = -1, g = 0, b = 0;
      if (v >= 0 && v <= 3072 && au <= hw) {
        r = 44;
        g = 44;
        b = 50;
        if (uc < -hw + 640) {
          r = 76;
          g = 76;
          b = 84;
        } else if (uc > hw - 384) {
          r = 26;
          g = 26;
          b = 30;
        }
        if (v < 320) {
          if (full && au < hw - 300) {
            const int32_t f = tri(x * 37 + T * 5) >> 2;
            r = MOUTH[m * 3];
            g = MOUTH[m * 3 + 1] + f;
            b = MOUTH[m * 3 + 2] + f;
          } else {
            r = 104;
            g = 100;
            b = 104;
          }
        } else if (v < 640 && full && au < hw - 300) {
          r = 170;
          g = 60;
          b = 14;
        }
      }
      if (r < 0 && u >= -8192 && u < -3840 && v >= 896 && v <= 1536) {
        r = 66;
        g = 54;
        b = 44;
        if (v < 1100) {
          r = 92;
          g = 80;
          b = 66;
        }
      }
      if (r < 0 && u >= -128 && u <= 512 && v >= -256 && v <= 192) {
        r = pouring ? 255 : 104;
        g = pouring ? 200 : 100;
        b = pouring ? 110 : 104;
      }
      if (r >= 0) {
        put(x, y, r, g, b);
        continue;
      }
      if (full && v < 0 && v >= -1024 && au <= hw) {
        const int32_t a = 1024 + v;
        add(x, y, (a * 70) >> 10, (a * 26) >> 10, (a * 6) >> 10);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !own || !buf) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t ph = phase, tc = tcs[0];
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      uint8_t* q = buf + (y * W + x) * 3;
      int32_t r = 5, g = 4, b = 4;
      if (y >= OB + SH && ((x % 5) < 2 || y == H - 1)) {
        r = 30;
        g = 30;
        b = 34;
      }
      q[0] = (uint8_t)r;
      q[1] = (uint8_t)g;
      q[2] = (uint8_t)b;
    }
  int32_t yo = 0;
  if (ph == STEP) {
    const int32_t u = (pt << 8) / TSTEP;
    yo = -SH + ((SH * u * u) >> 16);
  }
  for (int x = 0; x < W; x++) {
    heatA[x] = 0;
    heatB[x] = 0;
  }
  int32_t fall = 0;
  if (ph == DROP && pt > 20) {
    fall = ((pt - 20) * (pt - 20)) >> 6;
    if (fall > FL) fall = FL;
  }
  if (ph == STEP)
    for (int ly = 1; ly < SH - 1; ly++)
      for (int x = 0; x < W; x++) {
        const uint8_t* q = pile + (ly * W + x) * 3;
        if (q[0] | q[1] | q[2]) put(x, OB + ly, q[0], q[1], q[2]);
      }
  flask(OB, yo, mtB, ph == STEP ? 0 : kB, ph == DROP ? fall + 1 : 0, heatB, 1);
  flask(OA, yo, mt, 0, 0, heatA, 0);
  if (ph == STEP || !kB) flash(spTB, OB + yo, mtB, mtl[1]);
  if (ph == HOLD || ph == DROP) flash(spT, OA, mt, mtl[0]);
  const int32_t m = mtl[0];
  if (ph == POUR && pt >= TDOWN) {
    const int32_t wide = rate < 150 ? 1 : rate < 450 ? 2 : 4;
    const int32_t x0 = tc - (wide >> 1) - (wide == 1 ? (T >> 2) & 1 : 0);
    for (int y = OA + 1; y < LS; y++)
      for (int32_t x = x0; x < x0 + wide; x++) {
        const int i = y * W + x;
        if (own[i] == 1 && tf[i] == EMPTY) hot(x, y, y * 9 - T * 7 + x * 40, m);
      }
    if (LS > OA + 1) {
      const int32_t y = LS - 1, b = y * W;
      for (int x = 1; x < W - 1; x++)
        if (own[b + x] == 1 && tf[b + x] == EMPTY) hot(x, y, x * 23 + T * 5, m);
    }
    for (int j = 0; j < n; j++) {
      if (LB[j] > gbv[j] + 1 && VB[j] > AB[j * (H + 1) + LB[j]] * 256) {
        const int32_t y = LB[j] - 1, b = y * W;
        for (int x = 1; x < W - 1; x++)
          if (own[b + x] == 2 + j && tf[b + x] == EMPTY) hot(x, y, x * 23 + T * 5, m);
      }
      if (!(recv & (1 << j))) continue;
      const int32_t sd = pside[j], g0 = gbv[j], dir = sd ? 1 : -1;
      for (int32_t x = gsv[j]; x != gm[j] + dir; x += dir) hot(x, g0, x * 31 - T * 9, m);
      const int32_t vx = 70 + (rate >> 1);
      int32_t py = g0, lx = gm[j], lyy = g0;
      for (int k = 1; k < 64; k++) {
        const int32_t nx = gm[j] + dir * ((k * vx) >> 8), ny = g0 + ((k * k * 36) >> 8);
        int stop = 0;
        for (int32_t yy = py; yy <= ny; yy++) {
          if (yy >= H || nx < 0 || nx >= W) {
            stop = 1;
            break;
          }
          const int i = yy * W + nx;
          if (!own[i] || tf[i] != EMPTY) {
            stop = 1;
            break;
          }
          hot(nx, yy, yy * 17 - T * 11, m);
          lx = nx;
          lyy = yy;
        }
        if (stop) break;
        py = ny + 1;
      }
      const int32_t fh = lyy - g0;
      if (fh >= 5) {
        int32_t nd = fh / 3;
        if (nd > 6) nd = 6;
        for (int k = 0; k < nd; k++) {
          const int32_t hh = hash8((uint32_t)T * 7919u + (uint32_t)j * 104729u + (uint32_t)k * 613u);
          const int32_t hx = lx + ((hh & 15) >> 1) - 4, hy = lyy - 1 - (hh >> 6);
          if (hx < 1 || hx >= W - 1 || hy < 0) continue;
          const int i = hy * W + hx;
          if (own[i] && tf[i] == EMPTY) put(hx, hy, HOT[m * 4], HOT[m * 4 + 1] - 20, HOT[m * 4 + 2] - 50);
        }
      }
    }
  }
  if ((ph == POUR || ph == HOLD) && w > 0) {
    flames(heatA, OA, OA, 13);
    if (!kB) flames(heatB, OB, OB, 2);
  }
  int32_t ly = -30, tk = 0;
  if (ph == POUR) {
    ly = pt < TDOWN ? -((TDOWN - pt) >> 1) : 0;
    tk = capT ? (VS * 16) / capT : 0;
  } else if (ph == STEP && pt > TSTEP - TDOWN) {
    ly = -((TSTEP - pt) >> 1);
  } else if (ph == HOLD) {
    tk = pt < LAG ? 16 : 16 - ((pt - LAG) >> 2);
    if (tk < 0) tk = 0;
    ly = pt < LAG ? 0 : -((pt - LAG) >> 2);
  }
  if (tk > 16) tk = 16;
  const bool pouring = (ph == POUR && pt >= TDOWN) || (ph == HOLD && pt < LAG);
  if (ly > -16) {
    const int mir = tc < 32 ? 1 : 0;
    ladle(mir ? tc + 1 : tc - 2, 6 + ly, tk, ph == POUR || pouring, pouring, mir, m);
    if (pouring) {
      const int32_t wide = rate < 150 ? 1 : rate < 450 ? 2 : 3;
      for (int y = 7; y <= OA; y++) {
        const int32_t x0 = (mir ? tc : tc - 1) - (wide >> 1);
        for (int32_t x = x0; x < x0 + wide; x++) hot(x, y, y * 13 - T * 9 + x * 50, m);
      }
    }
  }
  for (int k = 0; k < NST; k++) {
    if (wl[k] <= 0) continue;
    const int32_t a = wa[k], l = wl[k];
    const int32_t rr = 1 + (a * 3) / l, r2 = rr * rr + 1;
    const int32_t v = a < 8 ? a * 10 : ((l - a) * 80) / (l - 8);
    const int32_t cx = wx[k] >> 8, cy = wy[k] >> 8;
    for (int32_t dy = -rr; dy <= rr; dy++) {
      const int32_t y = cy + dy;
      if (y >= OA && !wf[k]) continue;
      for (int32_t dx = -rr; dx <= rr; dx++) {
        const int32_t d = dx * dx + dy * dy;
        if (d >= r2) continue;
        const int32_t c = (v * (r2 - d)) / r2;
        add(cx + dx, y, c, c, c + (c >> 3));
      }
    }
  }
  for (int k = 0; k < NSP; k++) {
    if (sl[k] <= 0) continue;
    const int32_t x = sx[k] >> 8, y = sy[k] >> 8, l = sl[k];
    if (l > 30) add(x, y, 255, 240, 170);
    else if (l > 12) add(x, y, 255, 170, 50);
    else add(x, y, 190, 60, 10);
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* o = buf + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  PFCanvas::present();
}

}  // namespace Teeming
