// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Vacancy Chain
// Author:  patternflow-lab
// Lineage: vacancy chains in hermit crabs (Chase 1988; Lewis and Rotjan 2009, synchronous chains in Coenobita clypeatus), where the crabs queue by size beside a shell too big for the first to find it; original code, pattern round 500
// Twin:    incoming/pattern-study/patterns/vacancy-chain.js (the JavaScript is the source of truth)
//
// The device's copy of Vacancy Chain, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves the water and the ripples, walks up to 24
// crabs, rolls and shoves up to 48 shells and pushes each pair that touches
// apart; a line, when one forms, lays its places once, sixteen ways round.
// A frame works out the ripple light over a half-size grid, every other row
// of it in turn, and skips a cell no water LED reads. It gives each LED the
// floor, the water or the rock, two LEDs at a time, then draws each shell
// twice, its shadow and itself, through a 48 x 48 table of the unit shell,
// only along the stretch of each row the shell covers, and the claws and legs
// as small splats. setup() builds the sine, the arctangent, the noise, the
// pool and the shell table, 13.8 KB of statics with the crabs and shells, and
// allocates the noise, the depth, the floor, the rock, the light, the ripple
// and foam grids, the shell table and the frame, 129.8 KB in all, once.
// Before the first frame the pool runs eleven seconds. No libm call runs, and
// nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace VacancyChain {
const char* NAME = "Vacancy Chain";
const char* const KNOB_LABELS[4] = {"Queue", "Crabs", "Swell", "Tide"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t PRESTEPS = 660;
constexpr int32_t HOLD = 300;
constexpr int32_t NS = 48;
constexpr int32_t NC = 24;
constexpr int32_t NL = 9;
constexpr int32_t T = 48;
constexpr int32_t CW = 32;
constexpr int32_t CH = 64;

static const int32_t KLEN[5] = {266, 236, 340, 292, 420};
static const int32_t KWH[5] = {150, 104, 196, 168, 330};
static const int32_t KNB[5] = {2, 4, 3, 1, 2};
static const int32_t KCOL[30] = {
    150, 156, 172, 78, 84, 104,
    226, 206, 160, 104, 88, 70,
    244, 234, 212, 214, 160, 116,
    176, 168, 156, 112, 104, 96,
    240, 232, 216, 176, 120, 88,
};
static const int32_t PEBR[4] = {118, 170, 96, 142};
static const int32_t PEBG[4] = {110, 160, 100, 120};
static const int32_t PEBB[4] = {104, 140, 96, 98};

static const int32_t AINT[11] = {6000, 4800, 3800, 3000, 2400, 1900, 1500, 1200, 950, 750, 600};
static const int32_t ELIFE[11] = {9000, 7600, 6400, 5400, 4500, 3800, 3100, 2500, 2000, 1600, 1300};
static const int32_t SINT[11] = {9000, 7000, 5400, 4200, 3300, 2600, 2000, 1500, 1100, 800, 600};
static const int32_t SSTR[11] = {10, 14, 18, 22, 26, 30, 36, 44, 52, 60, 70};
static const int32_t TURB[11] = {0, 0, 0, 0, 8, 16, 28, 44, 60, 76, 92};
static const int32_t CAUS[11] = {40, 60, 80, 100, 115, 128, 140, 150, 150, 140, 120};
static const int32_t DRIFT[11] = {2, 3, 4, 5, 6, 8, 10, 13, 16, 20, 24};
static const int32_t FOAMK[11] = {0, 0, 0, 0, 0, 0, 30, 70, 110, 150, 190};
static const int32_t LAP[11] = {1, 2, 3, 4, 6, 8, 10, 13, 16, 20, 24};
static const int32_t EMPT[11] = {0, 0, 1, 1, 2, 2, 2, 3, 3, 3, 3};
static const int32_t LEVEL[11] = {215, 195, 175, 155, 135, 115, 95, 75, 55, 30, 0};
static const int32_t CRABS[11] = {3, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15};

static int16_t SIN[4096];
static int16_t ATN[257];
static int32_t CR[CW + 1];
static int32_t FR[CW + 1];

static uint8_t* NZ = nullptr;
static uint8_t* DEP = nullptr;
static uint8_t* BGW = nullptr;
static uint8_t* BGD = nullptr;
static uint8_t* DMX = nullptr;
static uint8_t* SZ = nullptr;
static uint16_t* SLG = nullptr;
static uint8_t* STH = nullptr;
static int8_t* SNA = nullptr;
static int8_t* SNB = nullptr;
static uint8_t* SMO = nullptr;
static int32_t* CF = nullptr;
static int32_t* FO = nullptr;
static uint8_t* LT = nullptr;
static uint8_t* FB = nullptr;

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t now = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float queueK = 0.0f, crabsK = 2.0f, swellK = 0.0f, tideK = 0.06f;
static int32_t level = 109, aT = 0, sgT = 0, sgP = -1, sgD = 1024, sgS = 0;
static int32_t ox1 = 0, oy1 = 0, ox2 = 0, oy2 = 0, spawnT = 0;
static int32_t drawn = 0;

static int32_t sa[NS], sx[NS], sy[NS], svx[NS], svy[NS], sr[NS], sk[NS], sang[NS], socc[NS], sage[NS];
static int32_t ca[NC], cs_[NC], cc[NC], cgr[NC], cm[NC], ch[NC], cw[NC], cg[NC], ct[NC];
static int32_t cbx[NC], cby[NC], ctg[NC];

static int32_t lnA = 0, lnE = -1, lnN = 0, lnT = 0, lnI = 0, lnW = 0;
static int32_t lnC[NL], lnS[NL], lnX[NL], lnY[NL], lnF[NL];
static int32_t SPOT[2];
static int32_t LIE[NS];

static bool ready() { return NZ && DEP && DMX && BGW && BGD && SZ && SLG && STH && SNA && SNB && SMO && CF && FO && LT && FB; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline int32_t csn(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t isqrt(int32_t v) {
  int32_t r = 0;
  int32_t bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

static inline uint32_t hsh(int32_t x, int32_t y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
static inline int32_t smooth(int32_t f) { return (f * f * (768 - 2 * f)) >> 16; }

static int32_t atan2i(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x;
  const int32_t ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ay <= ax ? ATN[(ay * 256) / ax] : 1024 - ATN[(ax * 256) / ay];
  if (x < 0) a = 2048 - a;
  if (y < 0) a = 4096 - a;
  return a & 4095;
}

static int32_t log2q(int32_t v) {
  int32_t e = 0;
  while (v >> (e + 1)) e++;
  const int32_t m = e > 8 ? v >> (e - 8) : v << (8 - e);
  return e * 256 + m - 256;
}

static inline int32_t nzAt(int32_t x8, int32_t y8) {
  const int32_t x = x8 >> 8;
  const int32_t y = y8 >> 8;
  const int32_t fx = x8 & 255;
  const int32_t fy = y8 & 255;
  const int32_t a = NZ[(y & 127) * W + (x & 63)];
  const int32_t b = NZ[(y & 127) * W + ((x + 1) & 63)];
  const int32_t c = NZ[((y + 1) & 127) * W + (x & 63)];
  const int32_t d = NZ[((y + 1) & 127) * W + ((x + 1) & 63)];
  const int32_t t = a + (((b - a) * fx) >> 8);
  const int32_t u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(queueK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(crabsK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(swellK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(tideK * 4096.0f)));
}

static int32_t lerpK(const int32_t* tab, int32_t k) {
  const int32_t q = (k + 4096) * 10;
  const int32_t i = q >> 13;
  const int32_t f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

// -------- the pool --------

static inline int32_t depthAt(int32_t x8, int32_t y8) {
  int32_t x = x8 >> 8;
  int32_t y = y8 >> 8;
  x = x < 0 ? 0 : x > W - 1 ? W - 1 : x;
  y = y < 0 ? 0 : y > H - 1 ? H - 1 : y;
  return DEP[y * W + x];
}
static inline int32_t lenOf(int32_t s) { return (sr[s] * KLEN[sk[s]]) >> 8; }

static int32_t freeShell() {
  for (int32_t s = 0; s < NS; s++)
    if (!sa[s]) return s;
  return -1;
}
static int32_t freeCrab() {
  for (int32_t c = 0; c < NC; c++)
    if (!ca[c]) return c;
  return -1;
}

static void wetSpot() {
  int32_t bx = 32 * 256;
  int32_t by = 64 * 256;
  int32_t bd = -1;
  for (int32_t k = 0; k < 6; k++) {
    const int32_t xi = 6 + rndInt(52);
    const int32_t x = xi * 256 + rndInt(256);
    const int32_t yi = 8 + rndInt(112);
    const int32_t y = yi * 256 + rndInt(256);
    const int32_t d = depthAt(x, y);
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
    if (d > level + 25) break;
  }
  SPOT[0] = bx;
  SPOT[1] = by;
}

static int32_t addShell(int32_t x, int32_t y, int32_t r, int32_t kind, int32_t ang) {
  const int32_t s = freeShell();
  if (s < 0) return -1;
  sa[s] = 1;
  sx[s] = x;
  sy[s] = y;
  svx[s] = 0;
  svy[s] = 0;
  sr[s] = r;
  sk[s] = kind;
  sang[s] = ang & 4095;
  socc[s] = -1;
  sage[s] = 0;
  return s;
}

static int32_t addCrab(int32_t s, int32_t need) {
  const int32_t c = freeCrab();
  if (c < 0) return -1;
  ca[c] = 1;
  cs_[c] = s;
  cc[c] = need;
  cgr[c] = rndInt(256);
  cm[c] = 0;
  ch[c] = sang[s];
  cw[c] = rndInt(200) - 100;
  cg[c] = rndInt(4096);
  ct[c] = 0;
  ctg[c] = -1;
  socc[s] = c;
  return c;
}

static int32_t kindOf() {
  const int32_t r = rndInt(100);
  return r < 22 ? 0 : r < 40 ? 1 : r < 70 ? 2 : r < 88 ? 3 : 4;
}

static bool fits(int32_t c, int32_t s) {
  const int32_t r = sr[s];
  const int32_t n = cc[c];
  return r >= n + 20 && r <= (n * 440) >> 8;
}
static bool wants(int32_t c, int32_t s) { return fits(c, s) && sr[s] >= (sr[cs_[c]] * 266) >> 8; }

static void spawnCrab() {
  const int32_t left = rndInt(2);
  const int32_t need = 660 + rndInt(240);
  const int32_t r = (need * (276 + rndInt(60))) >> 8;
  const int32_t y = (20 + rndInt(88)) * 256;
  const int32_t x = left ? -6 * 256 : (W + 6) * 256;
  const int32_t s = addShell(x, y, r, kindOf(), left ? 0 : 2048);
  if (s < 0) return;
  const int32_t c = addCrab(s, need);
  if (c < 0) {
    sa[s] = 0;
    return;
  }
  cm[c] = 5;
  ct[c] = 150 + rndInt(120);
  ch[c] = (left ? 0 : 2048) + rndInt(400) - 200;
}

static void arrive(int32_t fromTop) {
  int32_t pick = -1;
  int32_t big = -1;
  int32_t n = 0;
  for (int32_t c = 0; c < NC; c++)
    if (ca[c] && cm[c] != 6) {
      n++;
      if (big < 0 || cc[c] > cc[big]) big = c;
    }
  if (n) {
    if (rndInt(3) == 0)
      pick = big;
    else {
      int32_t k = rndInt(n);
      for (int32_t c = 0; c < NC; c++)
        if (ca[c] && cm[c] != 6) {
          if (k == 0) {
            pick = c;
            break;
          }
          k--;
        }
    }
  }
  int32_t r = pick >= 0 ? (cc[pick] * (300 + rndInt(120))) >> 8 : 1210 + rndInt(770);
  r = r < 770 ? 770 : r > 2090 ? 2090 : r;
  wetSpot();
  int32_t x;
  int32_t y;
  const int32_t side = fromTop ? 0 : rndInt(3);
  if (side == 0) {
    x = SPOT[0];
    y = -8 * 256;
  } else if (side == 1) {
    x = -8 * 256;
    y = SPOT[1];
  } else {
    x = (W + 8) * 256;
    y = SPOT[1];
  }
  const int32_t kind = kindOf();
  const int32_t s = addShell(x, y, r, kind, rndInt(4096));
  if (s < 0) return;
  sa[s] = 2;
  svx[s] = ((SPOT[0] - x) * 144) >> 8;
  svy[s] = ((SPOT[1] - y) * 144) >> 8;
  sage[s] = 0;
}

static int32_t vacancy() {
  int32_t best = -1;
  for (int32_t s = 0; s < NS; s++)
    if (sa[s] == 1 && socc[s] == -1 && sage[s] > 60 && (best < 0 || sr[s] > sr[best])) best = s;
  return best;
}

static inline bool freeC(int32_t c) { return ca[c] && (cm[c] == 0 || cm[c] == 4); }

static int32_t layLine(int32_t e, int32_t a, int32_t bend, int32_t n) {
  int32_t px = sx[e];
  int32_t py = sy[e];
  int32_t gap = lenOf(e) + 370;
  int32_t bad = 0;
  for (int32_t j = 0; j < n; j++) {
    const int32_t L = lenOf(lnS[j]);
    const int32_t reach = (gap + L) >> 4;
    int32_t got = -1;
    for (int32_t t = 0; t < 13 && got < 0; t++) {
      const int32_t aa = t == 0 ? a : t < 9 ? (a + bend * 2 * t) & 4095 : (a - bend * 2 * (t - 8)) & 4095;
      const int32_t qx = px + ((csn(aa) * reach) >> 10);
      const int32_t qy = py + ((sn(aa) * reach) >> 10);
      if (qx < 5 * 256 || qx > 59 * 256 || qy < 6 * 256 || qy > 122 * 256) continue;
      if (depthAt(qx, qy) <= level) continue;
      bool clear = true;
      const int32_t m0 = (sr[lnS[j]] + sr[e]) >> 4;
      const int32_t ex = (qx - sx[e]) >> 4;
      const int32_t ey = (qy - sy[e]) >> 4;
      if (ex * ex + ey * ey < m0 * m0) clear = false;
      for (int32_t k = 0; k + 1 < j && clear; k++) {
        const int32_t m = (sr[lnS[j]] + sr[lnS[k]]) >> 4;
        const int32_t dx = (qx - lnX[k]) >> 4;
        const int32_t dy = (qy - lnY[k]) >> 4;
        if (dx * dx + dy * dy < m * m) clear = false;
      }
      if (clear) got = aa;
    }
    if (got < 0) {
      got = a;
      bad++;
    }
    px += (csn(got) * reach) >> 10;
    py += (sn(got) * reach) >> 10;
    lnX[j] = px;
    lnY[j] = py;
    lnF[j] = (got + 2048) & 4095;
    gap = L + 280;
    a = (got + bend) & 4095;
  }
  return bad;
}

static void startLine(int32_t e) {
  const int32_t most = 1 + (((k1V + 4096) * 8) >> 13);
  int32_t n = 0;
  int32_t shell = e;
  int32_t prev = 1 << 30;
  while (n < most && n < NL) {
    int32_t best = -1;
    for (int32_t c = 0; c < NC; c++) {
      if (!freeC(c) || cc[c] >= prev) continue;
      bool used = false;
      for (int32_t j = 0; j < n; j++)
        if (lnC[j] == c) used = true;
      if (used || !wants(c, shell)) continue;
      if (best < 0 || cc[c] > cc[best]) best = c;
    }
    if (best < 0) break;
    lnC[n] = best;
    lnS[n] = cs_[best];
    prev = cc[best];
    shell = cs_[best];
    n++;
  }
  if (!n) {
    sage[e] = -600;
    return;
  }
  int32_t mx = 0;
  int32_t my = 0;
  for (int32_t j = 0; j < n; j++) {
    mx += (sx[lnS[j]] - sx[e]) >> 4;
    my += (sy[lnS[j]] - sy[e]) >> 4;
  }
  const int32_t pref = atan2i(my, mx);
  const int32_t bend = rndInt(2) ? 60 : -60;
  int32_t bestA = pref;
  int32_t bestBad = 1 << 30;
  for (int32_t t = 0; t < 16; t++) {
    const int32_t off = ((t + 1) >> 1) * 256 * ((t & 1) ? 1 : -1);
    const int32_t a0 = (pref + off) & 4095;
    const int32_t bad = layLine(e, a0, bend, n) * 64 + ((t + 1) >> 1);
    if (bad < bestBad) {
      bestBad = bad;
      bestA = a0;
    }
  }
  layLine(e, bestA, bend, n);
  for (int32_t j = 0; j < n; j++) {
    const int32_t c = lnC[j];
    lnX[j] = lnX[j] < 5 * 256 ? 5 * 256 : lnX[j] > 59 * 256 ? 59 * 256 : lnX[j];
    lnY[j] = lnY[j] < 6 * 256 ? 6 * 256 : lnY[j] > 122 * 256 ? 122 * 256 : lnY[j];
    cm[c] = 1;
    ctg[c] = -1;
  }
  socc[e] = -2;
  lnA = 1;
  lnE = e;
  lnN = n;
  lnT = 0;
  lnI = 0;
  lnW = 0;
}

static int32_t turnTo(int32_t h, int32_t want, int32_t m) {
  const int32_t d = ((want - h + 6144) & 4095) - 2048;
  if (d > m) return (h + m) & 4095;
  if (d < -m) return (h - m + 4096) & 4095;
  return want & 4095;
}

static void goBare(int32_t c, int32_t t) {
  const int32_t s = cs_[c];
  const int32_t L = lenOf(s);
  cbx[c] = sx[s] + ((csn(sang[s]) * (L >> 4)) >> 10);
  cby[c] = sy[s] + ((sn(sang[s]) * (L >> 4)) >> 10);
  ch[c] = sang[s];
  cm[c] = 2;
  ctg[c] = t;
  socc[t] = -2;
}

static int32_t lineIndex(int32_t c) {
  for (int32_t j = 0; j < lnN; j++)
    if (lnC[j] == c) return j;
  return 0;
}

static void step() {
  now++;
  const int32_t k3 = k3V;
  const int32_t tnow = (int32_t)((uint32_t)now * 7u);
  const int32_t fnow = (int32_t)((uint32_t)now * 4u + 900u);
  int32_t lvl = lerpK(LEVEL, k4V);
  const int32_t lap = lerpK(LAP, k3);
  lvl += (sn(tnow) * lap + sn(fnow) * ((lap * 2) / 3)) >> 14;
  if (sgP >= 0) {
    const int32_t p = sgP;
    const int32_t env = p < 50 ? (p * 256) / 50 : 256 - (((p - 50) * 256) / 250);
    sgS = env;
    lvl -= (lerpK(SSTR, k3) * env) >> 8;
    sgP++;
    if (sgP >= 300) {
      sgP = -1;
      sgS = 0;
    }
  }
  level = lvl < 0 ? 0 : lvl > 255 ? 255 : lvl;
  if (--sgT <= 0) {
    const int32_t si = lerpK(SINT, k3);
    sgT = (si >> 1) + rndInt(si);
    sgP = 0;
    sgD = 1024 + rndInt(600) - 300;
    if (aT < lerpK(AINT, k3) >> 1) {
      aT = lerpK(AINT, k3);
      arrive(1);
    }
  }
  if (--aT <= 0) {
    const int32_t ai = lerpK(AINT, k3);
    aT = (ai >> 1) + rndInt(ai);
    arrive(0);
  }
  const int32_t drift = lerpK(DRIFT, k3) + ((sgS * 12) >> 8);
  ox1 = (ox1 + drift) & 16383;
  oy1 = (oy1 + ((drift * 3) >> 2)) & 32767;
  ox2 = (ox2 - ((drift * 2) / 3)) & 16383;
  oy2 = (oy2 + drift) & 32767;

  const int32_t want = lerpK(CRABS, k2V - 4096);
  int32_t have = 0;
  for (int32_t c = 0; c < NC; c++)
    if (ca[c] && cm[c] != 6) have++;
  if (spawnT > 0) spawnT--;
  if (have < want && spawnT == 0) {
    spawnCrab();
    spawnT = 40;
  } else if (have > want && spawnT == 0) {
    for (int32_t c = NC - 1; c >= 0; c--)
      if (freeC(c)) {
        cm[c] = 6;
        break;
      }
    spawnT = 40;
  }

  if (!lnA) {
    const int32_t e = vacancy();
    if (e >= 0) startLine(e);
  } else if (lnA == 1) {
    lnT++;
    bool rdy = true;
    for (int32_t j = 0; j < lnN; j++)
      if (cm[lnC[j]] == 1) rdy = false;
    if (rdy) lnW++;
    if (lnW > HOLD || lnT > HOLD + 1500) {
      lnA = 2;
      lnT = 0;
      lnI = 0;
    }
  } else {
    lnT++;
    if (lnI < lnN && lnT >= 18) {
      lnT = 0;
      const int32_t j = lnI;
      const int32_t c = lnC[j];
      const int32_t t = j == 0 ? lnE : lnS[j - 1];
      goBare(c, t);
      if (j < lnN - 1)
        socc[lnS[j]] = -2;
      else {
        socc[lnS[j]] = -1;
        sage[lnS[j]] = 0;
      }
      lnI++;
    }
    if (lnI >= lnN) {
      bool busy = false;
      for (int32_t j = 0; j < lnN; j++)
        if (cm[lnC[j]] == 2) busy = true;
      if (!busy) lnA = 0;
    }
  }

  int32_t gx = 0;
  int32_t gy = 0;
  int32_t gn = 0;
  for (int32_t c = 0; c < NC; c++)
    if (ca[c] && cm[c] != 5 && cm[c] != 6) {
      gx += sx[cs_[c]] >> 4;
      gy += sy[cs_[c]] >> 4;
      gn++;
    }
  if (gn) {
    gx = (gx / gn) << 4;
    gy = (gy / gn) << 4;
  }
  const int32_t pull = (k1V * 200) >> 12;
  for (int32_t c = 0; c < NC; c++) {
    if (!ca[c]) continue;
    const int32_t m = cm[c];
    const int32_t s = cs_[c];
    cgr[c] += 5;
    if (cgr[c] >= 256) {
      cgr[c] -= 256;
      if (m != 2) cc[c]++;
    }
    if (m == 2) {
      const int32_t t = ctg[c];
      const int32_t dx = sx[t] - cbx[c];
      const int32_t dy = sy[t] - cby[c];
      const int32_t a = atan2i(dy >> 4, dx >> 4);
      ch[c] = turnTo(ch[c], a, 300);
      const int32_t d = isqrt(((dx >> 4) * (dx >> 4)) + ((dy >> 4) * (dy >> 4))) << 4;
      if (d < 200) {
        cs_[c] = t;
        socc[t] = c;
        cm[c] = 3;
        ct[c] = 50;
      } else {
        const int32_t v = d < 48 ? d : 48;
        cbx[c] += (csn(a) * v) >> 14;
        cby[c] += (sn(a) * v) >> 14;
        cg[c] = (cg[c] + 220) & 4095;
      }
      continue;
    }
    int32_t walk = 0;
    int32_t speed = 0;
    if (m == 3) {
      sang[s] = (sang[s] + ((sn(ct[c] * 90) * 60) >> 14)) & 4095;
      ch[c] = sang[s];
      if (--ct[c] <= 0) {
        cm[c] = 0;
        cw[c] = 60 + rndInt(120);
        ch[c] = (ch[c] + rndInt(1400) - 700) & 4095;
      }
    } else if (m == 1) {
      const int32_t j = lineIndex(c);
      const int32_t dx = lnX[j] - sx[s];
      const int32_t dy = lnY[j] - sy[s];
      const int32_t d = isqrt(((dx >> 4) * (dx >> 4)) + ((dy >> 4) * (dy >> 4))) << 4;
      if (d > 140) {
        const int32_t a = atan2i(dy >> 4, dx >> 4);
        ch[c] = turnTo(ch[c], a, 90);
        walk = 1;
        speed = d < 26 ? d : 26;
      } else {
        ch[c] = turnTo(ch[c], lnF[j], 40);
        if (ch[c] == lnF[j]) cm[c] = 7;
      }
    } else if (m == 7) {
      const int32_t j = lineIndex(c);
      ch[c] = lnF[j];
      cg[c] = (cg[c] + 30) & 4095;
    } else if (m == 5 || m == 6) {
      if (m == 5 && --ct[c] <= 0) cm[c] = 0;
      if (m == 6) {
        const int32_t out = sx[s] < 32 * 256 ? 2048 : 0;
        ch[c] = turnTo(ch[c], out, 40);
        if (sx[s] < -9 * 256 || sx[s] > (W + 9) * 256) {
          ca[c] = 0;
          sa[s] = 0;
          continue;
        }
      }
      ch[c] = (ch[c] + rndInt(25) - 12) & 4095;
      walk = 1;
      speed = 14;
    } else {
      if (cc[c] >= sr[s] - 10 && m == 0) {
        int32_t best = -1;
        int32_t bd = 1 << 30;
        for (int32_t t = 0; t < NS; t++) {
          if (sa[t] != 1 || socc[t] != -1 || !wants(c, t)) continue;
          const int32_t dx = (sx[t] - sx[s]) >> 4;
          const int32_t dy = (sy[t] - sy[s]) >> 4;
          const int32_t dd = dx * dx + dy * dy;
          if (dd < bd) {
            bd = dd;
            best = t;
          }
        }
        if (best >= 0) {
          cm[c] = 4;
          ctg[c] = best;
        } else if (cc[c] > sr[s] + 60)
          cm[c] = 6;
      }
      if (cm[c] == 4) {
        const int32_t t = ctg[c];
        if (sa[t] != 1 || socc[t] != -1)
          cm[c] = 0;
        else {
          const int32_t dx = sx[t] - sx[s];
          const int32_t dy = sy[t] - sy[s];
          const int32_t d = isqrt(((dx >> 4) * (dx >> 4)) + ((dy >> 4) * (dy >> 4))) << 4;
          if (d < lenOf(t) + lenOf(s) + 260) {
            goBare(c, t);
            socc[s] = -1;
            sage[s] = 0;
            continue;
          }
          ch[c] = turnTo(ch[c], atan2i(dy >> 4, dx >> 4), 60);
          walk = 1;
          speed = 18;
        }
      } else {
        if (cw[c] > 0) {
          if (--cw[c] == 0) cw[c] = -(40 + rndInt(300));
          ch[c] = (ch[c] + rndInt(41) - 20) & 4095;
          walk = 1;
          speed = 9 + (cc[c] >> 8);
        } else if (++cw[c] >= 0) {
          cw[c] = 60 + rndInt(240);
          ch[c] = (ch[c] + rndInt(1200) - 600) & 4095;
        }
        const int32_t x = sx[s];
        const int32_t y = sy[s];
        if (walk && pull > 0) {
          const int32_t dx = (gx - x) >> 4;
          const int32_t dy = (gy - y) >> 4;
          if (dx * dx + dy * dy > 128 * 128) ch[c] = turnTo(ch[c], atan2i(dy, dx), pull);
        } else if (walk && pull < 0) {
          int32_t nd = 1 << 30;
          int32_t nx = 0;
          int32_t ny = 0;
          for (int32_t o = 0; o < NC; o++) {
            if (o == c || !ca[o]) continue;
            const int32_t dx = (sx[cs_[o]] - x) >> 4;
            const int32_t dy = (sy[cs_[o]] - y) >> 4;
            const int32_t dd = dx * dx + dy * dy;
            if (dd < nd) {
              nd = dd;
              nx = dx;
              ny = dy;
            }
          }
          if (nd < 480 * 480) ch[c] = turnTo(ch[c], (atan2i(ny, nx) + 2048) & 4095, -pull);
        }
        if (depthAt(x, y) <= level) {
          const int32_t gx = depthAt(x + 512, y) - depthAt(x - 512, y);
          const int32_t gy = depthAt(x, y + 512) - depthAt(x, y - 512);
          if (gx || gy) ch[c] = turnTo(ch[c], atan2i(gy, gx), 60);
          walk = 1;
          speed = 12;
          if (cw[c] < 0) cw[c] = 30;
        }
        if (x < 5 * 256)
          ch[c] = turnTo(ch[c], 0, 50);
        else if (x > 59 * 256)
          ch[c] = turnTo(ch[c], 2048, 50);
        if (y < 6 * 256)
          ch[c] = turnTo(ch[c], 1024, 50);
        else if (y > 122 * 256)
          ch[c] = turnTo(ch[c], 3072, 50);
      }
    }
    if (walk) {
      sx[s] += (csn(ch[c]) * speed) >> 14;
      sy[s] += (sn(ch[c]) * speed) >> 14;
      cg[c] = (cg[c] + speed * 9) & 4095;
    }
    if (cm[c] != 3) sang[s] = turnTo(sang[s], ch[c], 80);
  }

  const int32_t push = sgS ? (lerpK(SSTR, k3) * sgS) >> 9 : 0;
  const int32_t life = lerpK(ELIFE, k3);
  for (int32_t s = 0; s < NS; s++) {
    const int32_t a = sa[s];
    if (!a) continue;
    if (a == 2) {
      sx[s] += svx[s] >> 4;
      sy[s] += svy[s] >> 4;
      svx[s] = (svx[s] * 247) >> 8;
      svy[s] = (svy[s] * 247) >> 8;
      sang[s] = (sang[s] + (svx[s] >> 3) + (svy[s] >> 4)) & 4095;
      if (iabs(svx[s]) + iabs(svy[s]) < 40) sa[s] = 1;
      continue;
    }
    if (a == 3) {
      sx[s] += svx[s] >> 4;
      sy[s] += svy[s] >> 4;
      sang[s] = (sang[s] + 23) & 4095;
      if (sx[s] < -10 * 256 || sx[s] > (W + 10) * 256 || sy[s] < -10 * 256 || sy[s] > (H + 10) * 256) sa[s] = 0;
      continue;
    }
    if (socc[s] == -1) {
      sage[s]++;
      if (sage[s] > life && lnE != s) {
        sa[s] = 3;
        const int32_t out = sx[s] < 32 * 256 ? -1 : 1;
        svx[s] = out * 240;
        svy[s] = 60;
        continue;
      }
    }
    const int32_t oc = socc[s];
    if (oc < 0 || (cm[oc] != 5 && cm[oc] != 6)) {
      sx[s] = sx[s] < 512 ? 512 : sx[s] > (W - 2) * 256 ? (W - 2) * 256 : sx[s];
      sy[s] = sy[s] < 512 ? 512 : sy[s] > (H - 2) * 256 ? (H - 2) * 256 : sy[s];
    }
    if (push && depthAt(sx[s], sy[s]) > level) {
      const int32_t held = socc[s] >= 0 ? 2 : 1;
      sx[s] += ((csn(sgD) * push) >> 14) / held;
      sy[s] += ((sn(sgD) * push) >> 14) / held;
    }
  }
  int32_t nl = 0;
  for (int32_t i = 0; i < NS; i++)
    if (sa[i] == 1) LIE[nl++] = i;
  for (int32_t li = 0; li < nl; li++) {
    const int32_t i = LIE[li];
    for (int32_t lj = li + 1; lj < nl; lj++) {
      const int32_t j = LIE[lj];
      const int32_t dx = (sx[j] - sx[i]) >> 4;
      const int32_t dy = (sy[j] - sy[i]) >> 4;
      const int32_t m = (sr[i] + sr[j] + 64) >> 4;
      if (dx > m || dx < -m || dy > m || dy < -m) continue;
      const int32_t dd = dx * dx + dy * dy;
      if (dd >= m * m) continue;
      const int32_t d = isqrt(dd) + 1;
      const int32_t p = ((m - d) * 64) / d;
      const int32_t fi = socc[i] >= 0 ? 1 : 2;
      const int32_t fj = socc[j] >= 0 ? 1 : 2;
      sx[i] -= (dx * p * fi) >> 7;
      sy[i] -= (dy * p * fi) >> 7;
      sx[j] += (dx * p * fj) >> 7;
      sy[j] += (dy * p * fj) >> 7;
    }
  }
}

static void begin() {
  seed = rnd32() | 1u;
  level = lerpK(LEVEL, k4V);
  aT = lerpK(AINT, k3V);
  sgT = 300 + rndInt(lerpK(SINT, k3V));
  ox1 = rndInt(16384);
  oy1 = rndInt(32768);
  ox2 = rndInt(16384);
  oy2 = rndInt(32768);
  const int32_t want = lerpK(CRABS, k2V - 4096);
  wetSpot();
  const int32_t cx0 = SPOT[0];
  const int32_t cy0 = SPOT[1];
  const int32_t gather = k1V > 0 ? (k1V * 220) >> 12 : 0;
  const int32_t tries = k1V < 0 ? 1 + ((-k1V * 4) >> 12) : 1;
  int32_t big = 0;
  for (int32_t k = 0; k < want; k++) {
    int32_t bx = 0;
    int32_t by = 0;
    int32_t bd = -1;
    for (int32_t t = 0; t < tries; t++) {
      wetSpot();
      int32_t nd = 1 << 30;
      for (int32_t s = 0; s < NS; s++)
        if (sa[s]) {
          const int32_t dx = (sx[s] - SPOT[0]) >> 4;
          const int32_t dy = (sy[s] - SPOT[1]) >> 4;
          if (dx * dx + dy * dy < nd) nd = dx * dx + dy * dy;
        }
      if (nd > bd) {
        bd = nd;
        bx = SPOT[0];
        by = SPOT[1];
      }
    }
    SPOT[0] = bx + (((cx0 - bx) * gather) >> 8);
    SPOT[1] = by + (((cy0 - by) * gather) >> 8);
    const int32_t need = 700 + rndInt(770);
    const int32_t r = (need * (262 + rndInt(50))) >> 8;
    const int32_t kind = kindOf();
    const int32_t s = addShell(SPOT[0], SPOT[1], r, kind, rndInt(4096));
    if (s < 0) break;
    addCrab(s, need);
    if (need > big) big = need;
  }
  const int32_t empties = lerpK(EMPT, k3V);
  for (int32_t k = 0; k < empties; k++) {
    wetSpot();
    const int32_t r = 770 + rndInt(880);
    const int32_t kind = kindOf();
    const int32_t s = addShell(SPOT[0], SPOT[1], r, kind, rndInt(4096));
    if (s >= 0) sage[s] = -rndInt(600);
  }
  const int32_t bx = (22 + rndInt(20)) * 256;
  const int32_t by = (50 + rndInt(30)) * 256;
  const int32_t br = ((big * 360) >> 8) > 2090 ? 2090 : (big * 360) >> 8;
  const int32_t s = addShell(bx, by, br, 2, rndInt(4096));
  if (s >= 0) {
    sage[s] = 61;
    startLine(s);
    if (lnA) {
      for (int32_t j = 0; j < lnN; j++) {
        const int32_t c = lnC[j];
        const int32_t t = lnS[j];
        sx[t] = lnX[j];
        sy[t] = lnY[j];
        sang[t] = lnF[j];
        ch[c] = lnF[j];
        cm[c] = 7;
      }
      lnW = HOLD - PRESTEPS - 240;
    }
  }
  for (int32_t k = 0; k < PRESTEPS; k++) step();
}

template <typename TT>
static TT* grabMem(int32_t count) {
  return (TT*)PFMem::alloc(count * (int32_t)sizeof(TT));
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t tt = Q24 - x2 / 72;
      tt = Q24 - ((x2 * tt) / Q24) / 42;
      tt = Q24 - ((x2 * tt) / Q24) / 20;
      tt = Q24 - ((x2 * tt) / Q24) / 6;
      SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  {
    int32_t j = 0;
    for (int32_t t = 0; t <= 256; t++) {
      while (j < 512 && SIN[j + 1] * 256 <= t * SIN[1023 - j]) j++;
      ATN[t] = (int16_t)j;
    }
  }
  if (!NZ) NZ = grabMem<uint8_t>(N);
  if (!DEP) DEP = grabMem<uint8_t>(N);
  if (!BGW) BGW = grabMem<uint8_t>(N * 3);
  if (!BGD) BGD = grabMem<uint8_t>(N * 3);
  if (!DMX) DMX = grabMem<uint8_t>(CW * CH);
  if (!SZ) SZ = grabMem<uint8_t>(T * T);
  if (!SLG) SLG = grabMem<uint16_t>(T * T);
  if (!STH) STH = grabMem<uint8_t>(T * T);
  if (!SNA) SNA = grabMem<int8_t>(T * T);
  if (!SNB) SNB = grabMem<int8_t>(T * T);
  if (!SMO) SMO = grabMem<uint8_t>(T * T);
  if (!CF) CF = grabMem<int32_t>(CW * CH);
  if (!FO) FO = grabMem<int32_t>(CW * CH);
  if (!LT) LT = grabMem<uint8_t>(N);
  if (!FB) FB = grabMem<uint8_t>(N * 3);
  if (ready()) {
    // a smooth noise that wraps at 64 x 128, two octaves
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        int32_t v = 0;
        for (int32_t o = 0; o < 2; o++) {
          const int32_t c = o == 0 ? 8 : 4;
          const int32_t cwn = W / c;
          const int32_t chn = H / c;
          const int32_t gx = x / c;
          const int32_t gy = y / c;
          const int32_t fx = smooth(((x - gx * c) * 256 + 128) / c);
          const int32_t fy = smooth(((y - gy * c) * 256 + 128) / c);
          const int32_t a = (int32_t)(hsh(gx + o * 101, gy + o * 211) & 255);
          const int32_t b = (int32_t)(hsh(((gx + 1) % cwn) + o * 101, gy + o * 211) & 255);
          const int32_t c2 = (int32_t)(hsh(gx + o * 101, ((gy + 1) % chn) + o * 211) & 255);
          const int32_t d = (int32_t)(hsh(((gx + 1) % cwn) + o * 101, ((gy + 1) % chn) + o * 211) & 255);
          const int32_t top = a + (((b - a) * fx) >> 8);
          const int32_t bot = c2 + (((d - c2) * fx) >> 8);
          v += (top + (((bot - top) * fy) >> 8)) * (o == 0 ? 2 : 1);
        }
        v = (v / 3 - 128) * 2 + 128;
        NZ[y * W + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
      }
    // the pool: how deep each LED lies, its floor under water and its rock above it
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int32_t i = y * W + x;
        const int32_t ex = ((x * 2 + 1 - W) * 256) / 76;
        const int32_t ey = ((y * 2 + 1 - 140) * 256) / 150;
        const int32_t r2 = (ex * ex + ey * ey) >> 8;
        const int32_t big = nzAt(x * 64 + 2048, y * 64 + 9000) - 128;
        int32_t d = 236 - ((r2 * 190) >> 8) + ((big * 150) >> 8);
        d = d < 1 ? 1 : d > 255 ? 255 : d;
        DEP[i] = (uint8_t)d;
        const int32_t n = NZ[i];
        const int32_t p = (int32_t)(hsh(x >> 1, (y >> 1) + 900) & 255);
        const int32_t peb = NZ[((y + 37) & 127) * W + ((x * 3 + 11) & 63)];
        int32_t r = 150 + (((n - 128) * 40) >> 8);
        int32_t g = 136 + (((n - 128) * 36) >> 8);
        int32_t b = 104 + (((n - 128) * 28) >> 8);
        if (peb > 200) {
          const int32_t k = p & 3;
          r = PEBR[k];
          g = PEBG[k];
          b = PEBB[k];
        } else if (peb > 188) {
          r = (r * 170) >> 8;
          g = (g * 170) >> 8;
          b = (b * 170) >> 8;
        }
        const int32_t mix = 70 + ((d * 120) >> 8);
        BGW[i * 3] = (uint8_t)(((r + (((34 - r) * mix) >> 8)) * 205) >> 8);
        BGW[i * 3 + 1] = (uint8_t)(((g + (((96 - g) * mix) >> 8)) * 210) >> 8);
        BGW[i * 3 + 2] = (uint8_t)(((b + (((104 - b) * mix) >> 8)) * 215) >> 8);
        const int32_t rn = NZ[((y * 2 + 17) & 127) * W + ((x * 2 + 5) & 63)];
        int32_t k = 130 + (((rn - 128) * 70) >> 8) + (((n - 128) * 30) >> 8);
        k = k < 40 ? 40 : k;
        BGD[i * 3] = (uint8_t)((k * 150) >> 8);
        BGD[i * 3 + 1] = (uint8_t)((k * 136) >> 8);
        BGD[i * 3 + 2] = (uint8_t)((k * 118) >> 8);
      }
    // the deepest LED each cell of the light is read for
    for (int32_t cyc = 0; cyc < CH; cyc++)
      for (int32_t cxc = 0; cxc < CW; cxc++) {
        int32_t m = 0;
        for (int32_t y = cyc * 2 - 1; y <= cyc * 2 + 1; y++)
          for (int32_t x = cxc * 2 - 1; x <= cxc * 2 + 1; x++)
            if (x >= 0 && x < W && y >= 0 && y < H && DEP[y * W + x] > m) m = DEP[y * W + x];
        DMX[cyc * CW + cxc] = (uint8_t)m;
      }
    // the unit shell
    for (int32_t j = 0; j < T; j++)
      for (int32_t i = 0; i < T; i++) {
        const int32_t k = j * T + i;
        SZ[k] = 0;
        SLG[k] = 0;
        STH[k] = 0;
        SNA[k] = 0;
        SNB[k] = 0;
        SMO[k] = 0;
        const int32_t an = ((i * 2 + 1 - T) * 256) / T;
        const int32_t bn = ((j * 2 + 1 - T) * 256) / T;
        const int32_t wf = 205 + ((51 * an) >> 8);
        const int32_t bp = (bn * 256) / wf;
        const int32_t rr = an * an + bp * bp;
        if (rr >= 65536) continue;
        const int32_t z = isqrt(65536 - rr);
        SZ[k] = (uint8_t)(z < 1 ? 1 : z > 255 ? 255 : z);
        SNA[k] = (int8_t)(an >> 1);
        SNB[k] = (int8_t)(bp >> 1);
        const int32_t dx = an + 110;
        const int32_t dy = bp;
        const int32_t d = isqrt(dx * dx + dy * dy) + 6;
        SLG[k] = (uint16_t)(log2q(d) - 640);
        STH[k] = (uint8_t)(atan2i(dy, dx) >> 4);
        SMO[k] = (an > 150 && bp < 120 && bp > -120) ? 1 : 0;
      }
  }
  for (int32_t s = 0; s < NS; s++) sa[s] = 0;
  for (int32_t c = 0; c < NC; c++) ca[c] = 0;
  now = 0;
  level = 109;
  aT = 0;
  sgT = 0;
  sgP = -1;
  sgD = 1024;
  sgS = 0;
  ox1 = oy1 = ox2 = oy2 = 0;
  spawnT = 0;
  drawn = 0;
  lnA = 0;
  lnE = -1;
  lnN = 0;
  lnT = 0;
  lnI = 0;
  lnW = 0;
  inited = false;
  tacc = 0;
}

void update(float dtS, const InputFrame& input) {
  PFParams::apply(input, 0, &queueK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crabsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &swellK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tideK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dtS * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

static void blob(int32_t x8, int32_t y8, int32_t rad, int32_t r, int32_t g, int32_t b) {
  const int32_t ex = (rad >> 8) + 1;
  const int32_t cxp = x8 >> 8;
  const int32_t cyp = y8 >> 8;
  const int32_t r2 = (rad >> 4) * (rad >> 4);
  const int32_t e2 = ((rad + 160) >> 4) * ((rad + 160) >> 4);
  for (int32_t y = cyp - ex; y <= cyp + ex; y++) {
    if (y < 0 || y >= H) continue;
    const int32_t dy = (y * 256 + 128 - y8) >> 4;
    for (int32_t x = cxp - ex; x <= cxp + ex; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = (x * 256 + 128 - x8) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= e2) continue;
      const int32_t o = (y * W + x) * 3;
      if (d2 < r2) {
        FB[o] = (uint8_t)r;
        FB[o + 1] = (uint8_t)g;
        FB[o + 2] = (uint8_t)b;
      } else {
        FB[o] = (uint8_t)((FB[o] + r) >> 1);
        FB[o + 1] = (uint8_t)((FB[o + 1] + g) >> 1);
        FB[o + 2] = (uint8_t)((FB[o + 2] + b) >> 1);
      }
    }
  }
}

static inline void limbAt(int32_t px, int32_t py, int32_t C, int32_t S, int32_t a, int32_t b, int32_t rad, int32_t r,
                          int32_t g, int32_t bb) {
  const int32_t x = px + ((a * C - b * S) >> 14);
  const int32_t y = py + ((a * S + b * C) >> 14);
  blob(x, y, rad, r, g, bb);
}

static void limbs(int32_t c, int32_t px, int32_t py, int32_t ang, int32_t La, int32_t R, bool bareBody) {
  const int32_t C = csn(ang);
  const int32_t S = sn(ang);
  const int32_t g = cg[c];
  if (bareBody) {
    // the soft body curls back and to one side, about as long as the shell it left
    limbAt(px, py, C, S, -((R * 290) >> 8), (R * 90) >> 8, (R * 120) >> 8, 224, 150, 134);
    limbAt(px, py, C, S, -((R * 130) >> 8), (R * 20) >> 8, (R * 170) >> 8, 238, 172, 152);
    limbAt(px, py, C, S, 0, 0, (R * 110) >> 8, 214, 104, 74);
  }
  const int32_t claw = (cc[c] * 46) >> 8;
  for (int32_t side = -1; side <= 1; side += 2)
    for (int32_t l = 0; l < 2; l++) {
      const int32_t swing = (sn(g + l * 2048 + (side > 0 ? 1024 : 0)) * 110) >> 14;
      const int32_t a = ((La * (l ? 40 : 170)) >> 8) + swing;
      const int32_t b = side * (((R * 200) >> 8) + 100);
      limbAt(px, py, C, S, a, b, 90, 96, 44, 36);
    }
  limbAt(px, py, C, S, La + 40, -((R * 96) >> 8), (claw * 2) / 3, 132, 60, 42);
  limbAt(px, py, C, S, La + 80, (R * 90) >> 8, claw, 226, 92, 50);
}

static inline int32_t fdiv(int32_t n, int32_t d) { return n >= 0 ? n / d : -((-n + d - 1) / d); }

// narrows k0..k1 to the steps k at which |v + k * st| < lim, keeping one step more each way
static inline bool span(int32_t v, int32_t st, int32_t lim, int32_t* k0, int32_t* k1) {
  if (st == 0) return v < lim && v > -lim;
  if (st < 0) {
    v = -v;
    st = -st;
  }
  const int32_t lo = fdiv(-lim - v, st);
  const int32_t hi = fdiv(lim - v, st) + 1;
  if (lo > *k0) *k0 = lo;
  if (hi < *k1) *k1 = hi;
  return *k0 <= *k1;
}

static void shell(int32_t s, bool shadow) {
  const int32_t R = sr[s];
  const int32_t k = sk[s];
  const int32_t La = lenOf(s);
  const int32_t ang = sang[s];
  const int32_t C = csn(ang);
  const int32_t S = sn(ang);
  const int32_t LA = (90 * C + 110 * S) >> 7;
  const int32_t LB = (110 * C - 90 * S) >> 7;
  const int32_t IA = ((T >> 1) << 16) / La;
  const int32_t IB = ((T >> 1) << 16) / R;
  const int32_t ex = ((iabs(La * C) + iabs(R * S)) >> 22) + 1;
  const int32_t ey = ((iabs(La * S) + iabs(R * C)) >> 22) + 1;
  const int32_t ox = shadow ? sx[s] + 448 : sx[s];
  const int32_t oy = shadow ? sy[s] + 640 : sy[s];
  const int32_t x0 = (ox >> 8) - ex;
  const int32_t y0 = (oy >> 8) - ey;
  const int32_t x1 = (ox >> 8) + ex;
  const int32_t y1 = (oy >> 8) + ey;
  const int32_t occ = socc[s];
  const int32_t wh = KWH[k];
  const int32_t nb = KNB[k];
  const int32_t c6 = k * 6;
  const int32_t xs = x0 < 0 ? 0 : x0;
  const int32_t xe = x1 < W - 1 ? x1 : W - 1;
  const int32_t stepA = C << 8;
  const int32_t stepB = S << 8;
  // a pixel the table takes lies within La + 8 along and R + 8 across, a little
  // more than the table's own edge; only the LEDs of a row inside both are tried
  const int32_t limA = (La + 9) * 16384;
  const int32_t limB = (R + 9) * 16384;
  for (int32_t y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++) {
    const int32_t dy = y * 256 + 128 - oy;
    const int32_t dx0 = xs * 256 + 128 - ox;
    int32_t A = dx0 * C + dy * S;
    int32_t B = dy * C - dx0 * S;
    int32_t k0 = 0;
    int32_t k1 = xe - xs;
    if (!span(A, stepA, limA, &k0, &k1) || !span(B, -stepB, limB, &k0, &k1)) continue;
    A += k0 * stepA;
    B -= k0 * stepB;
    for (int32_t x = xs + k0; x <= xs + k1; x++, A += stepA, B -= stepB) {
      const int32_t a = A >> 14;
      const int32_t b = B >> 14;
      const int32_t ti = ((a * IA) >> 16) + (T >> 1);
      const int32_t tj = ((b * IB) >> 16) + (T >> 1);
      if (ti < 0 || ti >= T || tj < 0 || tj >= T) continue;
      const int32_t q = tj * T + ti;
      const int32_t z = SZ[q];
      if (!z) continue;
      const int32_t o = (y * W + x) * 3;
      if (shadow) {
        FB[o] = (uint8_t)((FB[o] * 116) >> 8);
        FB[o + 1] = (uint8_t)((FB[o + 1] * 116) >> 8);
        FB[o + 2] = (uint8_t)((FB[o + 2] * 124) >> 8);
        continue;
      }
      const int32_t na = SNA[q];
      const int32_t nbv = SNB[q];
      const int32_t dot = (z * 150 - ((na * LA + nbv * LB) >> 7)) >> 8;
      int32_t sh = 96 + dot;
      if (sh < 40) sh = 40;
      const int32_t ph = ((SLG[q] * wh) >> 8) + STH[q];
      const int32_t f = ph & 255;
      const int32_t band = ((f * nb) >> 8) & 1;
      int32_t r = KCOL[c6 + band * 3];
      int32_t g = KCOL[c6 + band * 3 + 1];
      int32_t bb = KCOL[c6 + band * 3 + 2];
      if (f < 40) sh = (sh * (f < 20 ? 96 : 150)) >> 8;
      if (SMO[q]) {
        if (occ >= 0) {
          r = 168;
          g = 62;
          bb = 44;
        } else
          sh = (sh * 70) >> 8;
      }
      const int32_t lt = 220 + ((LT[y * W + x] * 80) >> 8);
      sh = (sh * lt) >> 8;
      r = (r * sh) >> 8;
      g = (g * sh) >> 8;
      bb = (bb * sh) >> 8;
      if (dot > 200) {
        const int32_t gl = (dot - 200) * 3;
        r += gl;
        g += gl;
        bb += gl;
      }
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
  if (shadow || occ < 0) return;
  limbs(occ, sx[s], sy[s], ang, La, R, false);
}

static void bare(int32_t c) {
  const int32_t n = cc[c];
  limbs(c, cbx[c], cby[c], ch[c], (n * 120) >> 8, (n * 150) >> 8, true);
}

// one LED of a row: the floor under water or the rock above it
template <bool FOAM>
static inline void waterLed(int32_t x, int32_t c0, int32_t fv, const uint8_t* dep, uint8_t* lt8, uint8_t* fb,
                            const uint8_t* bgw, const uint8_t* bgd, int32_t lvl, int32_t caus, int32_t k0, int32_t ra0, int32_t ga0, int32_t ba0) {
  const int32_t o = x * 3;
  const int32_t d = dep[x];
  int32_t r;
  int32_t g;
  int32_t b;
  if (d > lvl) {
    const int32_t lt = (c0 * caus) >> 8;
    lt8[x] = (uint8_t)lt;
    int32_t m = 176 + ((lt * 3) >> 1);
    const int32_t shl = d - lvl;
    if (shl < 10) m += (10 - shl) * 6;
    if (FOAM) {
      const int32_t tb = fv;
      const int32_t m2 = (m * (256 - tb)) >> 8;
      r = ((bgw[o] * m2) >> 8) + (tb >> 1);
      g = ((bgw[o + 1] * m2) >> 8) + ((tb * 150) >> 8);
      b = ((bgw[o + 2] * m2) >> 8) + ((tb * 120) >> 8);
    } else {
      const int32_t m2 = (m * k0) >> 8;
      r = ((bgw[o] * m2) >> 8) + ra0;
      g = ((bgw[o + 1] * m2) >> 8) + ga0;
      b = ((bgw[o + 2] * m2) >> 8) + ba0;
    }
  } else {
    lt8[x] = 0;
    r = bgd[o];
    g = bgd[o + 1];
    b = bgd[o + 2];
    const int32_t up = lvl - d;
    if (up < 14) {
      const int32_t k = up < 2 ? 300 : 170 + up * 5;
      r = (r * k) >> 8;
      g = (g * k) >> 8;
      b = (b * k) >> 8;
    }
  }
  fb[o] = (uint8_t)(r > 255 ? 255 : r);
  fb[o + 1] = (uint8_t)(g > 255 ? 255 : g);
  fb[o + 2] = (uint8_t)(b > 255 ? 255 : b);
}

// a row of the pool, two LEDs to a cell of the light: the even one takes the cell, the odd one halfway to the next
template <bool FOAM>
static void waterRow(int32_t y, int32_t lvl, int32_t caus, int32_t k0, int32_t ra0, int32_t ga0, int32_t ba0) {
  const uint8_t* dep = DEP + y * W;
  uint8_t* lt8 = LT + y * W;
  uint8_t* fb = FB + y * W * 3;
  const uint8_t* bgw = BGW + y * W * 3;
  const uint8_t* bgd = BGD + y * W * 3;
  for (int32_t xa = 0; xa < CW; xa++) {
    const int32_t c = CR[xa];
    const int32_t c1 = c + ((CR[xa + 1] - c) >> 1);
    int32_t f = 0;
    int32_t f1 = 0;
    if (FOAM) {
      f = FR[xa];
      f1 = f + ((FR[xa + 1] - f) >> 1);
    }
    waterLed<FOAM>(xa * 2, c, f, dep, lt8, fb, bgw, bgd, lvl, caus, k0, ra0, ga0, ba0);
    waterLed<FOAM>(xa * 2 + 1, c1, f1, dep, lt8, fb, bgw, bgd, lvl, caus, k0, ra0, ga0, ba0);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  const int32_t k3 = k3V;
  const int32_t caus = lerpK(CAUS, k3) + ((sgS * 60) >> 8);
  const int32_t turb = lerpK(TURB, k3) + ((sgS * lerpK(FOAMK, k3)) >> 9);
  const int32_t foam = lerpK(FOAMK, k3);
  const int32_t lvl = level;
  // the ripple light: nzAt over the grid, written out. The first layer steps two
  // whole cells of the noise a cell, so its weights are the same everywhere.
  {
    const int32_t f1x = ox1 & 255;
    const int32_t f1y = oy1 & 255;
    const int32_t X1 = ox1 >> 8;
    const int32_t Y1 = oy1 >> 8;
    // the foam steps one whole cell of the noise a cell, so its weights are the same everywhere too
    const int32_t ffx = (ox2 >> 1) & 255;
    const int32_t ffy = oy1 & 255;
    const int32_t FX = (ox2 >> 1) >> 8;
    const int32_t FY = oy1 >> 8;
    const int32_t half = drawn++ ? 2 : 1;
    for (int32_t cyc = drawn & 1; cyc < CH; cyc += half) {
      const uint8_t* rA = NZ + ((cyc * 2 + Y1) & 127) * W;
      const uint8_t* rB = NZ + ((cyc * 2 + Y1 + 1) & 127) * W;
      int32_t* row = CF + cyc * CW;
      const uint8_t* dmx = DMX + cyc * CW;
      for (int32_t cxc = 0; cxc < CW; cxc++) {
        if (dmx[cxc] <= lvl) continue;
        const int32_t xa = (cxc * 2 + X1) & 63;
        const int32_t xb = (xa + 1) & 63;
        const int32_t a1 = rA[xa];
        const int32_t c1 = rB[xa];
        const int32_t t1 = a1 + (((rA[xb] - a1) * f1x) >> 8);
        const int32_t u1 = c1 + (((rB[xb] - c1) * f1x) >> 8);
        const int32_t n1 = t1 + (((u1 - t1) * f1y) >> 8);
        // the second layer runs along axes turned 37 degrees, so the two cross in curves, not tiles
        const int32_t x2 = cxc * 307 - cyc * 230 + ox2;
        const int32_t y2 = cxc * 230 + cyc * 307 + oy2;
        const int32_t f2x = x2 & 255;
        const int32_t f2y = y2 & 255;
        const int32_t za = (x2 >> 8) & 63;
        const int32_t zb = ((x2 >> 8) + 1) & 63;
        const uint8_t* sA = NZ + ((y2 >> 8) & 127) * W;
        const uint8_t* sB = NZ + (((y2 >> 8) + 1) & 127) * W;
        const int32_t a2 = sA[za];
        const int32_t c2 = sB[za];
        const int32_t t2 = a2 + (((sA[zb] - a2) * f2x) >> 8);
        const int32_t u2 = c2 + (((sB[zb] - c2) * f2x) >> 8);
        const int32_t n2 = t2 + (((u2 - t2) * f2y) >> 8);
        int32_t v = 255 - iabs(n1 + n2 - 255) * 3;
        if (v < 0) v = 0;
        row[cxc] = (v * v) >> 8;
      }
      if (foam) {
        int32_t* frow = FO + cyc * CW;
        const uint8_t* qA = NZ + ((cyc + FY) & 127) * W;
        const uint8_t* qB = NZ + ((cyc + FY + 1) & 127) * W;
        for (int32_t cxc = 0; cxc < CW; cxc++) {
          if (dmx[cxc] <= lvl) continue;
          const int32_t xa = (cxc + FX) & 63;
          const int32_t xb = (xa + 1) & 63;
          const int32_t a = qA[xa];
          const int32_t c = qB[xa];
          const int32_t t = a + (((qA[xb] - a) * ffx) >> 8);
          const int32_t u = c + (((qB[xb] - c) * ffx) >> 8);
          const int32_t f = t + (((u - t) * ffy) >> 8) - 150;
          const int32_t tb = turb + (f > 0 ? (f * foam) >> 6 : 0);
          frow[cxc] = tb > 200 ? 200 : tb;
        }
      }
    }
  }
  const int32_t tb0 = turb > 200 ? 200 : turb;
  const int32_t k0 = 256 - tb0;
  const int32_t ra0 = tb0 >> 1;
  const int32_t ga0 = (tb0 * 150) >> 8;
  const int32_t ba0 = (tb0 * 120) >> 8;
  for (int32_t y = 0; y < H; y++) {
    const int32_t ya = (y >> 1) * CW;
    const int32_t yb = (y >> 1) + 1 < CH ? ya + CW : ya;
    if (y & 1) {
      for (int32_t cxc = 0; cxc < CW; cxc++) {
        const int32_t a = CF[ya + cxc];
        CR[cxc] = a + ((CF[yb + cxc] - a) >> 1);
      }
    } else {
      for (int32_t cxc = 0; cxc < CW; cxc++) CR[cxc] = CF[ya + cxc];
    }
    CR[CW] = CR[CW - 1];
    if (foam) {
      if (y & 1) {
        for (int32_t cxc = 0; cxc < CW; cxc++) {
          const int32_t a = FO[ya + cxc];
          FR[cxc] = a + ((FO[yb + cxc] - a) >> 1);
        }
      } else {
        for (int32_t cxc = 0; cxc < CW; cxc++) FR[cxc] = FO[ya + cxc];
      }
      FR[CW] = FR[CW - 1];
    }
    if (foam)
      waterRow<true>(y, lvl, caus, 0, 0, 0, 0);
    else
      waterRow<false>(y, lvl, caus, k0, ra0, ga0, ba0);
  }
  for (int32_t s = 0; s < NS; s++)
    if (sa[s]) shell(s, true);
  for (int32_t s = 0; s < NS; s++)
    if (sa[s] && socc[s] < 0) shell(s, false);
  for (int32_t s = 0; s < NS; s++)
    if (sa[s] && socc[s] >= 0) shell(s, false);
  for (int32_t c = 0; c < NC; c++)
    if (ca[c] && cm[c] == 2) bare(c);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  PFCanvas::present();
}

}  // namespace VacancyChain
