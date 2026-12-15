// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lapse
// Author:  patternflow-lab
// Lineage: Hopkins' bioclimatic law (A. D. Hopkins, 1918: spring comes about four days later for every hundred and twenty metres of height) and the lapse rate of the air, 6.5 degrees a kilometre; the plants keep a growing-degree count for leaf-out and an autumn threshold, the snow a degree-day melt. Original code, pattern round 495
// Twin:    incoming/pattern-study/patterns/lapse.js (the JavaScript is the source of truth)
//
// The device's copy of Lapse, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A beat, about ten a second, runs one to five steps. A step lives one
// quarter day for each of the 256 warmth levels: its snow, its fresh snow and
// three plant phases, a few compares and adds each. Then it paints the colour
// table, 16 plant ranks by 256 levels, from eight plant colours per level.
// Texels go into a cache of 130 by 66, about a third of its rows a frame:
// four height reads for the slope, one table read for 1/sqrt, the level from
// the height, the slope's aspect, the texel's own warmth and the cold pooled
// in its hollow and under the inversion top, a colour read, the cast shadow
// from the stored horizon, the clouds' shadow from a grid every fourth texel,
// about twenty multiplies. The LEDs keep a buffer of their own, and a row is
// blended again from its two texel rows only when one of them was repainted
// or the view moved.
// setup() builds the sine, 1/sqrt and level tables, about 27 KB of statics
// with the state, and allocates the map (height, horizon, hollow, plant and
// warmth, 120 KB), the colour table and plant phases (18 KB), the texel cache
// (26 KB) and the LED buffer (25 KB), once. The first update makes the map
// from value noise and lives two years before the first frame.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Lapse {
const char* NAME = "Lapse";
const char* const KNOB_LABELS[4] = {"Climate", "Relief", "Conifers", "Inversion"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t MW = 128;
constexpr int32_t MH = 192;
constexpr int32_t MN = MW * MH;
constexpr int32_t NL = 256;
constexpr int32_t TICK = 51370;
constexpr int32_t TSWING = 28000;
constexpr int32_t BEAT = 2 * TICK;
constexpr int32_t YEAR = 1460;
constexpr int32_t PREYEARS = 2;
constexpr int32_t OPEN = 990;
constexpr int32_t AMP = 90;
constexpr int32_t SUN0 = 330;
constexpr int32_t SUN1 = 182;

static const int32_t TMEAN[11] = {-30, -6, 16, 36, 58, 80, 102, 124, 146, 170, 196};
static const int32_t RELM[11] = {10, 22, 38, 56, 76, 98, 122, 148, 176, 206, 238};
static const int32_t RSC[11] = {1, 3, 5, 8, 11, 14, 18, 22, 26, 31, 36};
static const int32_t CONB[11] = {-220, -170, -120, -80, -40, 0, 40, 90, 150, 210, 280};
static const int32_t POOL[11] = {-48, -36, -24, -12, -2, 8, 16, 26, 38, 52, 68};
static const int32_t INVH[11] = {0, 0, 0, 0, 0, 60, 300, 560, 820, 1080, 1350};
static const int32_t FOGK[11] = {0, 0, 0, 0, 0, 12, 50, 100, 140, 180, 220};

static const int32_t BASE[3] = {50, 30, 20};
static const int32_t FREQ[3] = {1600, 1200, 700};
static const int32_t GROW[3] = {3, 4, 4};
static const int32_t TCK[3] = {110, 90, 80};
static const int32_t TTURN[3] = {76, 70, 66};

static const int32_t SNOWC[3] = {222, 230, 242};
static const int32_t ICE[3] = {168, 206, 236};
static const int32_t ROCK[3] = {134, 126, 118};
static const int32_t SCREE[3] = {164, 154, 136};
static const int32_t CONS[3] = {24, 76, 50};
static const int32_t CONW[3] = {20, 62, 46};
static const int32_t KRUM[3] = {34, 86, 52};
static const int32_t LAR[12] = {112, 94, 82, 166, 200, 128, 112, 160, 90, 106, 146, 82};
static const int32_t MEA[12] = {144, 128, 102, 136, 176, 104, 108, 152, 84, 124, 146, 86};
static const int32_t DECS[4][12] = {
    {96, 82, 76, 156, 196, 104, 76, 132, 64, 70, 118, 58},
    {98, 80, 74, 150, 186, 112, 70, 122, 70, 66, 110, 64},
    {122, 112, 104, 172, 204, 120, 104, 150, 76, 98, 140, 70},
    {92, 80, 66, 134, 170, 96, 64, 110, 58, 62, 100, 54},
};
static const int32_t DAUT[4][6] = {
    {214, 168, 56, 200, 104, 40},
    {226, 120, 44, 204, 56, 40},
    {226, 206, 70, 226, 170, 50},
    {178, 156, 62, 172, 104, 50},
};
static const int32_t LAUT[6] = {232, 200, 70, 226, 150, 50};
static const int32_t MAUT[2][6] = {
    {188, 160, 86, 168, 124, 76},
    {204, 96, 66, 164, 62, 60},
};
static const int32_t LITTER[3] = {168, 116, 68};
static const int32_t DRYD[3] = {122, 120, 62};
static const int32_t DRYM[3] = {180, 162, 96};
static const int32_t FOGC[3] = {204, 210, 222};
static const int32_t FOGA[3] = {130, 138, 162};
static const int32_t AMBC[3] = {84, 94, 120};
static const int32_t DIRC[3] = {240, 232, 212};

static int16_t SIN[4096];
static int16_t RSQ[2048];
static int16_t WV[NL];
static int32_t SN[NL];
static int32_t FR[NL];
static int32_t ROWA[64 * 3];
static int32_t ROWB[64 * 3];
constexpr int32_t CR = 130;
constexpr int32_t CC = 66;
constexpr int32_t ROWS = 43;
static int32_t RTAG[CR];
static int32_t CTAG[CC];
static uint8_t DONE[H + 1];
static int32_t RST[CR];
static int32_t LKV[H];
static int32_t LKA[H];
static int32_t LKB[H];
static int32_t CLG[17 * 34];
static int32_t CLR[17];
static int32_t HIST[256];
static int32_t BINS[256];
static int32_t BM[(MW >> 3) * (MH >> 3)];
static int32_t TC[3];
static int32_t KC[8 * 3];
static int32_t SC[3];

static uint16_t* HM = nullptr;  // height, 0..4095
static uint8_t* HZ = nullptr;   // the steepest rise toward the sun
static int8_t* VA = nullptr;    // how far below the land around it
static uint8_t* SPJ = nullptr;  // plant rank and own warmth
static uint8_t* LUT = nullptr;  // colour by plant rank and level
static int32_t* PP = nullptr;   // plant phases
static int32_t* FF = nullptr;   // warmth gathered toward leaf-out
static uint8_t* TEX = nullptr;  // the texel cache, map rows and columns taken round CR and CC
static uint8_t* OUT = nullptr;  // the LEDs

static uint32_t seed = 1;
static int32_t salt = 0;
static bool inited = false;
static int32_t tacc = 0, sacc = 0, stamp = 0;
static bool dirty = true, fresh = true, first = true;
static int32_t rowNext = 0;
static int32_t k1V = 0, k2V = 0, k3V = 0, k4V = 245;
static float climateK = 0.0f, reliefK = 2.0f, conifersK = 0.0f, inversionK = 0.06f;
static int32_t tmean = 70, relm = 98, rs = 11, conb = 0, pool = 8, fogk = 12, invh = 60;
static int32_t yt = 0, an = 0, at = 0, atm = 0, ya = 0, scl = 140, dry = 60, storm = 0, calm = 10, prec = 0;
static int32_t tsea = 0, tsm = 0, melt = 8;
static int32_t cx = 0, cy = 0, wob = 0, wx = 0, wy = 0, fog = 0, cloud = 0;
// the frame's sun, knobs and view, held from one pair of steps to the next
static int32_t fVer = 0, sVer = 0;
static int32_t fIx = 0, fIy = 0, fFx = 0, fFy = 0, fRs = 0, fRelm = 0, fPool = 0, fInvh = 0, fFog = 0;
static int32_t fCosE = 0, fS4 = 0, fTanE = 0, fDifn = 0, fDflat = 0;
static bool fFogOn = false;
// the view the LEDs show, which follows the painted rows
static int32_t sIx = 0, sIy = 0, sFx = 0, sFy = 0;

static bool ready() { return HM && HZ && VA && SPJ && LUT && PP && FF && TEX && OUT; }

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
static inline int32_t between(int32_t lo, int32_t hi) { return lo + rndInt(hi - lo + 1); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }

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

static inline uint32_t hash3(int32_t a, int32_t b, int32_t c, int32_t s) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)c * 2246822519u + (uint32_t)s;
  h = (h ^ (h >> 13)) * 1274126177u;
  h = h ^ (h >> 16);
  return h;
}

// value noise on the map's torus; 0..65280
static int32_t tnoise(int32_t x, int32_t y, int32_t cs, int32_t o, int32_t s) {
  x %= MW * 256;
  y %= MH * 256;
  const int32_t nx = MW >> cs;
  const int32_t ny = MH >> cs;
  const int32_t ix = x >> (cs + 8);
  const int32_t iy = y >> (cs + 8);
  int32_t fx = (x >> cs) & 255;
  int32_t fy = (y >> cs) & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int32_t x1 = (ix + 1) % nx;
  const int32_t y1 = (iy + 1) % ny;
  const int32_t a = (int32_t)(hash3(ix, iy, o, s) & 255);
  const int32_t b = (int32_t)(hash3(x1, iy, o, s) & 255);
  const int32_t c = (int32_t)(hash3(ix, y1, o, s) & 255);
  const int32_t d = (int32_t)(hash3(x1, y1, o, s) & 255);
  const int32_t top = a * 256 + (b - a) * fx;
  const int32_t bot = c * 256 + (d - c) * fx;
  return top + (((bot - top) * fy) >> 8);
}

// value noise on the open plane, for the clouds; 0..65280
static int32_t fnoise(int32_t x, int32_t y, int32_t cs, int32_t o, int32_t s) {
  const int32_t ix = x >> (cs + 8);
  const int32_t iy = y >> (cs + 8);
  int32_t fx = (x >> cs) & 255;
  int32_t fy = (y >> cs) & 255;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int32_t a = (int32_t)(hash3(ix, iy, o, s) & 255);
  const int32_t b = (int32_t)(hash3(ix + 1, iy, o, s) & 255);
  const int32_t c = (int32_t)(hash3(ix, iy + 1, o, s) & 255);
  const int32_t d = (int32_t)(hash3(ix + 1, iy + 1, o, s) & 255);
  const int32_t top = a * 256 + (b - a) * fx;
  const int32_t bot = c * 256 + (d - c) * fx;
  return top + (((bot - top) * fy) >> 8);
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(climateK * 4096.0f)));
  k2V = imax(-4096, imin(4096, PFMath::ifloor(reliefK * 2048.0f) - 4096));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(conifersK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(inversionK * 4096.0f)));
}

static int32_t lerpK(const int32_t* tab, int32_t k) {
  const int32_t q = (k + 4096) * 10;
  const int32_t i = q >> 13;
  const int32_t f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

static void applyKnobs() {
  const int32_t t = lerpK(TMEAN, k1V);
  const int32_t c = lerpK(CONB, k3V);
  if (t != tmean || c != conb) dirty = true;
  tmean = t;
  conb = c;
  relm = lerpK(RELM, k2V);
  rs = lerpK(RSC, k2V);
  pool = lerpK(POOL, k4V);
  fogk = lerpK(FOGK, k4V);
  invh = lerpK(INVH, k4V);
}

// -------- the map --------

static void rankBins(int32_t n) {
  int32_t acc = 0;
  for (int32_t b = 0; b < 256; b++) {
    const int32_t c = HIST[b];
    BINS[b] = imin(n - 1, ((acc + (c >> 1)) * n) / MN);
    acc += c;
  }
}

static int32_t rawHeight(int32_t x, int32_t y, int32_t s) {
  const int32_t X = x * 256;
  const int32_t Y = y * 256;
  const int32_t X2 = X + ((tnoise(X, Y, 5, 1, s) - 32640) >> 3) + MW * 256;
  const int32_t Y2 = Y + ((tnoise(X, Y, 5, 2, s) - 32640) >> 3) + MH * 256;
  const int32_t big = tnoise(X2, Y2, 5, 3, s);
  const int32_t r16 = tnoise(X2, Y2, 4, 4, s);
  const int32_t r8 = tnoise(X2, Y2, 3, 5, s);
  const int32_t n4 = tnoise(X2, Y2, 2, 6, s);
  const int32_t rg16 = 65280 - iabs(2 * r16 - 65280);
  const int32_t rg8 = 65280 - iabs(2 * r8 - 65280);
  return big * 7 + ((((rg16 * 5 + rg8) >> 8) * ((big >> 8) + 64)) / 320) + (n4 >> 1);
}

static int32_t grove(int32_t x, int32_t y, int32_t cs, int32_t o, int32_t s) {
  const int32_t X = x * 256 + ((tnoise(x * 256, y * 256, 4, o, s) - 32640) >> 4) + MW * 256;
  const int32_t Y = y * 256 + ((tnoise(x * 256, y * 256, 4, o + 1, s) - 32640) >> 4) + MH * 256;
  return (tnoise(X, Y, cs, o + 2, s) * 3 + tnoise(X, Y, cs - 1, o + 3, s)) >> 2;
}

static void makeMap() {
  const int32_t s = salt;
  int32_t lo = 1 << 30;
  int32_t hi = -1;
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) {
      const int32_t v = rawHeight(x, y, s);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) {
      int32_t h = (int32_t)(((int64_t)(rawHeight(x, y, s) - lo) * 4095) / (hi - lo));
      h = (((h * h) / 4095) * 3 + h) / 4;
      HM[y * MW + x] = (uint16_t)h;
    }
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) {
      const int32_t h0 = HM[y * MW + x];
      int32_t best = 0;
      for (int32_t k = 1; k <= 40; k++) {
        const int32_t xx = (x - k + MW) & (MW - 1);
        const int32_t yy = (y - k + MH) % MH;
        const int32_t d = HM[yy * MW + xx] - h0;
        if (d > best * k) best = d / k;
      }
      HZ[y * MW + x] = (uint8_t)imin(255, best);
    }
  const int32_t BW = MW >> 3;
  const int32_t BH = MH >> 3;
  for (int32_t by = 0; by < BH; by++)
    for (int32_t bx = 0; bx < BW; bx++) {
      int32_t acc = 0;
      for (int32_t y = 0; y < 8; y++)
        for (int32_t x = 0; x < 8; x++) acc += HM[(by * 8 + y) * MW + bx * 8 + x];
      BM[by * BW + bx] = acc >> 6;
    }
  for (int32_t y = 0; y < MH; y++) {
    const int32_t py = 2 * y - 7 + 2 * MH;
    const int32_t b0 = (py >> 4) % BH;
    const int32_t b1 = (b0 + 1) % BH;
    const int32_t fy = (py & 15) << 4;
    for (int32_t x = 0; x < MW; x++) {
      const int32_t px = 2 * x - 7 + 2 * MW;
      const int32_t a0 = (px >> 4) % BW;
      const int32_t a1 = (a0 + 1) % BW;
      const int32_t fx = (px & 15) << 4;
      const int32_t top = BM[b0 * BW + a0] * (256 - fx) + BM[b0 * BW + a1] * fx;
      const int32_t bot = BM[b1 * BW + a0] * (256 - fx) + BM[b1 * BW + a1] * fx;
      const int32_t b = (top * (256 - fy) + bot * fy) >> 16;
      const int32_t v = (b - (int32_t)HM[y * MW + x]) >> 3;
      VA[y * MW + x] = (int8_t)imax(-127, imin(127, v));
    }
  }
  for (int32_t i = 0; i < 256; i++) HIST[i] = 0;
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) HIST[grove(x, y, 3, 7, s) >> 8]++;
  rankBins(7);
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) SPJ[y * MW + x] = (uint8_t)(BINS[grove(x, y, 3, 7, s) >> 8] << 4);
  for (int32_t i = 0; i < 256; i++) HIST[i] = 0;
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) HIST[grove(x, y, 3, 17, s) >> 8]++;
  rankBins(2);
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) SPJ[y * MW + x] = (uint8_t)(SPJ[y * MW + x] + ((BINS[grove(x, y, 3, 17, s) >> 8] * 7) << 4));
  for (int32_t i = 0; i < 256; i++) HIST[i] = 0;
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) HIST[grove(x, y, 4, 13, s) >> 8]++;
  rankBins(16);
  for (int32_t y = 0; y < MH; y++)
    for (int32_t x = 0; x < MW; x++) SPJ[y * MW + x] = (uint8_t)(SPJ[y * MW + x] | BINS[grove(x, y, 4, 13, s) >> 8]);
}

// -------- the year --------

static void step() {
  dirty = true;
  yt++;
  if (yt >= YEAR) {
    yt = 0;
    ya = between(-20, 20);
    scl = between(60, 180);
    dry = between(0, 200);
  }
  atm--;
  if (atm <= 0) {
    at = ya + between(-30, 30);
    atm = between(10, 40);
  }
  an += ((at - an) * 16) >> 8;
  if (storm > 0) {
    storm--;
    if (storm == 0) calm = between(8, 44);
  } else {
    calm--;
    if (calm <= 0) {
      storm = between(3, 11);
      prec = between(16, 48);
    }
  }
  const int32_t a = (yt * 4096) / YEAR;
  const int32_t cs = SIN[(a + 1024) & 4095];
  tsea = tmean + an - ((AMP * cs) >> 14);
  tsm += (tsea * 16 - tsm) >> 5;
  const int32_t el = SUN0 - ((SUN1 * cs) >> 14);
  melt = 6 + (SIN[el & 4095] >> 11);
  const bool rising = yt < YEAR / 2;
  const int32_t tsmT = tsm >> 4;
  for (int32_t l = 0; l < NL; l++) {
    const int32_t wv = WV[l];
    const int32_t T = tsea + wv;
    const int32_t TS = tsmT + wv;
    int32_t s = SN[l];
    if (storm > 0 && T < 12) {
      s += prec;
      FR[l] = 256;
    }
    if (T > 0) s -= (T * melt) >> 3;
    if (s < 0) s = 0;
    if (s > 60000) s = 60000;
    SN[l] = s;
    if (FR[l] > 0) FR[l] = imax(0, FR[l] - (T > 0 ? 16 + (T >> 2) : 3));
    for (int32_t k = 0; k < 3; k++) {
      const int32_t o = k * NL + l;
      int32_t p = PP[o];
      if (p == 0) {
        if (rising && TS > BASE[k] && (k != 2 || s < 40)) {
          FF[o] += TS - BASE[k];
          if (FF[o] >= FREQ[k]) {
            p = 1;
            FF[o] = 0;
          }
        } else if (!rising) {
          FF[o] = 0;
        }
      } else if (p < 256) {
        p += GROW[k] + imax(0, imin(3, (T - BASE[k]) >> 5));
        if (p > 256) p = 256;
      } else if (p < 512) {
        if (p < 500) p += 1;
        if ((yt >= 640 && p >= 300 && TS < TTURN[k] + ((yt - 820) >> 3)) || T < -20) p = 512;
      } else if (p < 768) {
        p += 2 + imax(0, imin(4, (TCK[k] - T) >> 5));
        if (T < -30) p += 4;
      } else {
        p += 4;
        if (p >= 1024) {
          p = 0;
          FF[o] = 0;
        }
      }
      PP[o] = p;
    }
  }
  const int32_t fogGoal = storm > 0 ? 0 : (!rising || yt < 200) ? fogk : fogk >> 2;
  fog += (fogGoal - fog) >> 3;
  const int32_t cloudGoal = storm > 0 ? 200 : (scl * (16384 - cs)) >> 15;
  cloud += (cloudGoal - cloud) >> 2;
}

static int32_t stepUs(int32_t y) { return TICK - ((TSWING * SIN[(((y * 8192) / YEAR) + 1024) & 4095]) >> 14); }

static void beat() {
  sacc += (512 * TICK) / stepUs(yt);
  while (sacc >= 256) {
    sacc -= 256;
    step();
  }
  wob = (wob + 6) & 4095;
  cx += 80 + ((48 * SIN[wob]) >> 14);
  cy -= 136;
  if (cy < 0) cy += MH * 4096 * 64;
  wx += 44;
  wy += 18;
  fresh = true;
}

static void begin() {
  seed = rnd32() | 1;
  salt = (int32_t)nextR();
  makeMap();
  cx = (int32_t)(nextR() >> 25) * 4096;
  cy = (int32_t)(nextR() >> 24) * 4096 + 2000 * 4096;
  ya = between(-20, 20);
  scl = 140;
  dry = 60;
  atm = 0;
  yt = OPEN - 1;
  const int32_t a = (OPEN * 4096) / YEAR;
  tsea = tmean - ((AMP * SIN[(a + 1024) & 4095]) >> 14);
  tsm = tsea * 16;
  for (int32_t l = 0; l < NL; l++) {
    SN[l] = 0;
    FR[l] = 0;
  }
  for (int32_t i = 0; i < 3 * NL; i++) {
    PP[i] = 0;
    FF[i] = 0;
  }
  for (int32_t i = 0; i < CR; i++) {
    RTAG[i] = -1;
    RST[i] = 0;
  }
  for (int32_t i = 0; i < CC; i++) CTAG[i] = -1;
  for (int32_t i = 0; i < H; i++) LKV[i] = -1;
  const int32_t n0 = PREYEARS * YEAR;
  for (int32_t n = 0; n < n0; n++) {
    if (n == n0 - 700) {
      ya = 0;
      at = 0;
    }
    if (n >= n0 - 70) {
      storm = 0;
      calm = 60;
    }
    step();
  }
}

// -------- colours --------

static inline void mix(const int32_t* a, int32_t ia, const int32_t* b, int32_t ib, int32_t t) {
  TC[0] = a[ia] + (((b[ib] - a[ia]) * t) >> 8);
  TC[1] = a[ia + 1] + (((b[ib + 1] - a[ia + 1]) * t) >> 8);
  TC[2] = a[ia + 2] + (((b[ib + 2] - a[ia + 2]) * t) >> 8);
}

static int32_t BC[3];
static int32_t LT[3];
static int32_t DL[3];
static void phase(int32_t p, const int32_t* base, const int32_t* aut, int32_t bt, const int32_t* dc, int32_t dry) {
  LT[0] = LITTER[0] + ((aut[3] - LITTER[0]) >> 2);
  LT[1] = LITTER[1] + ((aut[4] - LITTER[1]) >> 2);
  LT[2] = LITTER[2] + ((aut[5] - LITTER[2]) >> 2);
  BC[0] = LT[0] + (((base[0] - LT[0]) * bt) >> 8);
  BC[1] = LT[1] + (((base[1] - LT[1]) * bt) >> 8);
  BC[2] = LT[2] + (((base[2] - LT[2]) * bt) >> 8);
  DL[0] = base[9] + (((dc[0] - base[9]) * dry) >> 8);
  DL[1] = base[10] + (((dc[1] - base[10]) * dry) >> 8);
  DL[2] = base[11] + (((dc[2] - base[11]) * dry) >> 8);
  if (p == 0) {
    mix(BC, 0, BC, 0, 0);
  } else if (p < 256) {
    mix(base, 0, base, 3, p);
  } else if (p < 512) {
    const int32_t q = p - 256;
    if (q < 128) mix(base, 3, base, 6, q * 2);
    else mix(base, 6, DL, 0, (q - 128) * 2);
  } else if (p < 768) {
    const int32_t q = p - 512;
    if (q < 128) mix(DL, 0, aut, 0, q * 2);
    else mix(aut, 0, aut, 3, (q - 128) * 2);
  } else {
    const int32_t q = p - 768;
    if (q < 128) mix(aut, 3, LT, 0, q * 2);
    else mix(LT, 0, BC, 0, (q - 128) * 2);
  }
}

static inline void put(int32_t slot) {
  KC[slot * 3] = TC[0];
  KC[slot * 3 + 1] = TC[1];
  KC[slot * 3 + 2] = TC[2];
}

static void buildLut() {
  const int32_t tpk = tmean + AMP;
  const int32_t winter = (yt < 300 || yt > 1200) ? 256 : 0;
  const int32_t bt = yt < 760 ? 256 : yt < 900 ? 0 : imin(256, ((yt - 900) * 256) >> 9);
  for (int32_t l = 0; l < NL; l++) {
    const int32_t tj = tpk + WV[l];
    const int32_t s = SN[l];
    const int32_t cov = s >= 400 ? 256 : (s * 16) / 25;
    const int32_t fr = FR[l];
    if (s > 6000 && fr < 80) {
      const int32_t t = imin(256, (s - 6000) >> 5);
      SC[0] = SNOWC[0] + (((ICE[0] - SNOWC[0]) * t) >> 8);
      SC[1] = SNOWC[1] + (((ICE[1] - SNOWC[1]) * t) >> 8);
      SC[2] = SNOWC[2] + (((ICE[2] - SNOWC[2]) * t) >> 8);
    } else {
      SC[0] = SNOWC[0];
      SC[1] = SNOWC[1];
      SC[2] = SNOWC[2];
    }
    const int32_t pd = PP[l];
    const int32_t pl = PP[NL + l];
    const int32_t pm = PP[2 * NL + l];
    for (int32_t sp = 0; sp < 4; sp++) {
      phase(pd, DECS[sp], DAUT[sp], bt, DRYD, dry);
      put(sp);
    }
    phase(pl, LAR, LAUT, bt, DRYD, 0);
    put(4);
    phase(pm, MEA, MAUT[0], 256, DRYM, dry);
    put(5);
    phase(pm, MEA, MAUT[1], 256, DRYM, dry >> 1);
    put(6);
    mix(CONS, 0, CONW, 0, winter);
    put(7);
    const bool leafy = pd > 160 && pd < 768;
    const bool lleafy = pl > 160 && pl < 768;
    const int32_t pc = imax(0, imin(256, conb + (150 - tj) * 3));
    for (int32_t r = 0; r < 16; r++) {
      int32_t cr, cg, cb, sm;
      const int32_t a = r < 7 ? r : r - 7;
      const int32_t b = r < 7 ? 0 : 1;
      const int32_t tj2 = tj + (a - 3) * 6;
      if (r == 15) {
        cr = ROCK[0];
        cg = ROCK[1];
        cb = ROCK[2];
        sm = ((cov * 110) >> 8) + ((fr * 50) >> 8);
      } else if (tj2 >= 100) {
        if (a * 40 < pc) {
          cr = KC[21];
          cg = KC[22];
          cb = KC[23];
          sm = imax((cov * 40) >> 8, (fr * 140) >> 8);
        } else {
          const int32_t sp = (a >= 4 ? 1 : 0) + b * 2;
          cr = KC[sp * 3];
          cg = KC[sp * 3 + 1];
          cb = KC[sp * 3 + 2];
          sm = leafy ? (cov * 60) >> 8 : (cov * 130) >> 8;
        }
      } else if (tj2 >= 78) {
        if (a < 4) {
          cr = KC[12];
          cg = KC[13];
          cb = KC[14];
          sm = lleafy ? (cov * 80) >> 8 : (cov * 200) >> 8;
        } else {
          cr = KRUM[0];
          cg = KRUM[1];
          cb = KRUM[2];
          sm = imax((cov * 110) >> 8, (fr * 160) >> 8);
        }
      } else if (tj2 >= 22) {
        const int32_t sl = a < 4 ? 5 : 6;
        cr = KC[sl * 3];
        cg = KC[sl * 3 + 1];
        cb = KC[sl * 3 + 2];
        sm = (cov * 250) >> 8;
      } else {
        cr = SCREE[0];
        cg = SCREE[1];
        cb = SCREE[2];
        sm = (cov * 236) >> 8;
      }
      cr += ((SC[0] - cr) * sm) >> 8;
      cg += ((SC[1] - cg) * sm) >> 8;
      cb += ((SC[2] - cb) * sm) >> 8;
      const int32_t o = (r * NL + l) * 3;
      LUT[o] = (uint8_t)cr;
      LUT[o + 1] = (uint8_t)cg;
      LUT[o + 2] = (uint8_t)cb;
    }
  }
}

template <typename T>
static T* grabMem(int32_t count) {
  return (T*)PFMem::alloc(count * (int32_t)sizeof(T));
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
  for (int32_t i = 0; i < 2048; i++) RSQ[i] = (int16_t)(16777216 / isqrt((256 + i) * 65536));
  for (int32_t l = 0; l < NL; l++) WV[l] = (int16_t)((l * 8) / 5 - 320);
  if (!HM) HM = grabMem<uint16_t>(MN);
  if (!HZ) HZ = grabMem<uint8_t>(MN);
  if (!VA) VA = grabMem<int8_t>(MN);
  if (!SPJ) SPJ = grabMem<uint8_t>(MN);
  if (!LUT) LUT = grabMem<uint8_t>(16 * NL * 3);
  if (!PP) PP = grabMem<int32_t>(3 * NL);
  if (!FF) FF = grabMem<int32_t>(3 * NL);
  if (!TEX) TEX = grabMem<uint8_t>(CR * CC * 3);
  if (!OUT) OUT = grabMem<uint8_t>(W * H * 3);
  inited = false;
  tacc = 0;
  sacc = 0;
  dirty = true;
  fresh = true;
  first = true;
  rowNext = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &climateK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &reliefK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &conifersK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &inversionK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  applyKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= BEAT) {
    tacc -= BEAT;
    beat();
  }
}

// texels tx0..tx1-1 of row ty into the cache
static void paintSpan(int32_t ty, int32_t tx0, int32_t tx1) {
  const int32_t uy = fIy + ty;
  const int32_t my = uy % MH;
  const int32_t ro = my * MW;
  const int32_t ru = ((my + MH - 1) % MH) * MW;
  const int32_t rd = ((my + 1) % MH) * MW;
  const int32_t ck = (uy % CR) * CC;
  stamp++;
  RST[uy % CR] = stamp;
  const int32_t gyy = ty >> 2;
  const int32_t fyy = (ty & 3) * 64;
  for (int32_t g = 0; g < 17; g++) {
    const int32_t a = CLG[gyy * 17 + g];
    CLR[g] = a + (((CLG[(gyy + 1) * 17 + g] - a) * fyy) >> 8);
  }
  for (int32_t tx = tx0; tx < tx1; tx++) {
    const int32_t ux = fIx + tx;
    const int32_t mx = ux & (MW - 1);
    const int32_t i = ro + mx;
    const int32_t h = HM[i];
    const int32_t gx = (int32_t)HM[ro + ((mx + 1) & (MW - 1))] - (int32_t)HM[ro + ((mx + MW - 1) & (MW - 1))];
    const int32_t gy = (int32_t)HM[rd + mx] - (int32_t)HM[ru + mx];
    const int32_t sx = (gx * fRs) >> 1;
    const int32_t sy = (gy * fRs) >> 1;
    const int32_t s2 = (sx * sx + sy * sy) >> 12;
    int32_t dot = (((((((sx + sy) * 2896) >> 12) * fCosE) >> 14) + fS4) * RSQ[s2 < 32767 ? s2 >> 4 : 2047]) >> 12;
    if (dot < 0) dot = 0;
    int32_t asp = ((sx + sy) * 15) >> 12;
    if (asp > 30) asp = 30;
    if (asp < -30) asp = -30;
    const int32_t pj = SPJ[i];
    const int32_t va = VA[i];
    const int32_t he = h < fInvh ? fInvh + (((fInvh - h) * 3) >> 2) : h;
    const int32_t w = -((he * fRelm) >> 12) + asp + (pj & 15) - 7 - ((va * fPool) >> 7);
    int32_t l = ((w + 320) * 5) >> 3;
    if (l < 0) l = 0;
    if (l > 255) l = 255;
    const int32_t o = ((s2 > 3300 ? 15 : pj >> 4) * NL + l) * 3;
    int32_t d = (dot * fDifn) >> 12;
    const int32_t hs = (HZ[i] * fRs * 2896) >> 12;
    const int32_t sf = hs > fTanE ? 256 - imin(230, (hs - fTanE) >> 2) : 256;
    d = (d * sf) >> 8;
    const int32_t g = tx >> 2;
    const int32_t c0 = CLR[g];
    const int32_t cv = c0 + (((CLR[g < 16 ? g + 1 : 16] - c0) * ((tx & 3) * 64)) >> 8);
    d = (d * cv) >> 8;
    int32_t R = (LUT[o] * (AMBC[0] + ((d * DIRC[0]) >> 8))) >> 8;
    int32_t G = (LUT[o + 1] * (AMBC[1] + ((d * DIRC[1]) >> 8))) >> 8;
    int32_t B = (LUT[o + 2] * (AMBC[2] + ((d * DIRC[2]) >> 8))) >> 8;
    if (fFogOn && h < fInvh) {
      const int32_t f0 = (fInvh - h) * 2;
      const int32_t f = ((f0 < 256 ? f0 : 256) * fFog) >> 8;
      const int32_t hf = hs - (((fInvh - h) * fRs) >> 4);
      const int32_t sg = hf > fTanE ? 256 - imin(230, (hf - fTanE) >> 2) : 256;
      const int32_t df = (((fDflat * sg) >> 8) * cv) >> 8;
      R += ((((FOGC[0] * (FOGA[0] + ((df * DIRC[0]) >> 8))) >> 8) - R) * f) >> 8;
      G += ((((FOGC[1] * (FOGA[1] + ((df * DIRC[1]) >> 8))) >> 8) - G) * f) >> 8;
      B += ((((FOGC[2] * (FOGA[2] + ((df * DIRC[2]) >> 8))) >> 8) - B) * f) >> 8;
    }
    uint8_t* t = TEX + (ck + (ux % CC)) * 3;
    t[0] = (uint8_t)(R > 255 ? 255 : R);
    t[1] = (uint8_t)(G > 255 ? 255 : G);
    t[2] = (uint8_t)(B > 255 ? 255 : B);
  }
}

// texel row ty of the cache blended across at the view (ix, fx), into out
static void across(int32_t* out, int32_t ix, int32_t iy, int32_t fx, int32_t ty) {
  const int32_t rk = ((iy + ty) % CR) * CC;
  int32_t k0 = (rk + (ix % CC)) * 3;
  for (int32_t x = 0; x < W; x++) {
    const int32_t k1 = (rk + ((ix + x + 1) % CC)) * 3;
    out[x * 3] = TEX[k0] + ((((int32_t)TEX[k1] - (int32_t)TEX[k0]) * fx) >> 8);
    out[x * 3 + 1] = TEX[k0 + 1] + ((((int32_t)TEX[k1 + 1] - (int32_t)TEX[k0 + 1]) * fx) >> 8);
    out[x * 3 + 2] = TEX[k0 + 2] + ((((int32_t)TEX[k1 + 2] - (int32_t)TEX[k0 + 2]) * fx) >> 8);
    k0 = k1;
  }
}

// LED rows y0..y1-1 into OUT at a view, only those whose texels or view changed
static void blendRows(int32_t ver, int32_t ix, int32_t iy, int32_t fx, int32_t fy, int32_t y0, int32_t y1) {
  int32_t* a = ROWA;
  int32_t* b = ROWB;
  int32_t have = -1;
  for (int32_t y = y0; y < y1; y++) {
    const int32_t sa = (iy + y) % CR;
    const int32_t sb = (iy + y + 1) % CR;
    if (LKV[y] == ver && LKA[y] == RST[sa] && LKB[y] == RST[sb]) continue;
    if (have == y) {
      int32_t* t = a;
      a = b;
      b = t;
    } else {
      across(a, ix, iy, fx, y);
    }
    across(b, ix, iy, fx, y + 1);
    have = y + 1;
    uint8_t* o = OUT + y * W * 3;
    for (int32_t k = 0; k < W * 3; k++) o[k] = (uint8_t)(a[k] + (((b[k] - a[k]) * fy) >> 8));
    LKV[y] = ver;
    LKA[y] = RST[sa];
    LKB[y] = RST[sb];
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  if (fresh) {
    fresh = false;
    if (rowNext > H) rowNext = 0;
    if (dirty) {
      buildLut();
      dirty = false;
    }
    const int32_t a = (yt * 4096) / YEAR;
    const int32_t el = SUN0 - ((SUN1 * SIN[(a + 1024) & 4095]) >> 14);
    const int32_t sinE = SIN[el & 4095];
    fCosE = SIN[(el + 1024) & 4095];
    fTanE = (sinE * 4096) / fCosE;
    fS4 = sinE >> 2;
    fDifn = (180 * 4096) / imax(fS4, 1500);
    fDflat = (((fS4 * RSQ[0]) >> 12) * fDifn) >> 12;
    fRs = rs;
    fRelm = relm;
    fPool = (pool * imin(rs, 16)) >> 4;
    fInvh = invh;
    fFog = fog;
    fFogOn = fog > 4 && invh > 0;
    fIx = cx >> 12;
    fIy = cy >> 12;
    fFx = (cx >> 4) & 255;
    fFy = (cy >> 4) & 255;
    fVer++;
    if (first) {
      first = false;
      sIx = fIx;
      sIy = fIy;
      sFx = fFx;
      sFy = fFy;
      sVer = fVer;
    }
    for (int32_t gy = 0; gy < 34; gy++)
      for (int32_t gx = 0; gx < 17; gx++) {
        const int32_t X = (fIx + gx * 4) * 256 - wx;
        const int32_t Y = (fIy + gy * 4) * 256 - wy;
        const int32_t n = (fnoise(X, Y, 5, 21, salt) * 3 + fnoise(X, Y, 4, 22, salt)) >> 10;
        const int32_t c = imax(0, imin(256, (n - 200 + (cloud >> 1)) * 4));
        CLG[gy * 17 + gx] = 256 - ((c * 200) >> 8);
      }
  }
  const int32_t r0 = rowNext;
  const int32_t r1 = imin(H + 1, r0 + ROWS);
  rowNext = r1;
  for (int32_t ty = 0; ty <= H; ty++) {
    const int32_t uy = fIy + ty;
    const int32_t slot = uy % CR;
    DONE[ty] = 0;
    if (RTAG[slot] != uy || (ty >= r0 && ty < r1)) {
      paintSpan(ty, 0, W + 1);
      RTAG[slot] = uy;
      DONE[ty] = 1;
    }
  }
  for (int32_t tx = 0; tx <= W; tx++) {
    const int32_t ux = fIx + tx;
    const int32_t slot = ux % CC;
    if (CTAG[slot] != ux) {
      for (int32_t ty = 0; ty <= H; ty++)
        if (!DONE[ty]) paintSpan(ty, tx, tx + 1);
      CTAG[slot] = ux;
    }
  }
  const int32_t yb = r1 > H ? H : imax(0, r1 - 1);
  if (r1 > H) {
    sIx = fIx;
    sIy = fIy;
    sFx = fFx;
    sFy = fFy;
  }
  if (r1 > H) sVer = fVer;
  blendRows(fVer, fIx, fIy, fFx, fFy, 0, yb);
  blendRows(sVer, sIx, sIy, sFx, sFy, yb, H);
  for (int32_t y = 0; y < H; y++) {
    const uint8_t* o = OUT + y * W * 3;
    for (int32_t x = 0; x < W; x++) PFCanvas::setPixel(x, y, o[x * 3], o[x * 3 + 1], o[x * 3 + 2]);
  }
  PFCanvas::present();
}
}  // namespace Lapse
