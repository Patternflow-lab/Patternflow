// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Selangor
// Author:  patternflow-lab
// Lineage: The synchronous fireflies of the Selangor river, flashing in unison on riverside trees (Hugh Smith, Bangkok, 1935; John Buck, 1938, years from memory); clocks that pull one another into step (Yoshiki Kuramoto, 1975, year from memory); a lag in the pull that turns unison into a travelling wave (Hidetsugu Sakaguchi and Kuramoto, 1986, year from memory); each firefly is a phase and each tree feels the mean of its own and its neighbours' phases; the drawing original, pattern round 377
// Twin:    incoming/pattern-study/patterns/selangor.js (the JavaScript is the source of truth)
//
// The device's copy of Selangor, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the shore, the twelve crowns, the sky, the glow kernels
// and 75 KB of pictures from PFMem, places 420 fireflies and runs the swarm for
// twelve seconds, all integers. Every 8 ms step walks the 420 fireflies twice,
// once to read each tree's beat and once to move each one on, and mixes twelve
// trees with at most ten neighbours each. A frame lights the sky (two layers of
// cloud on lattices that slide past, one lookup and a few shifts an LED), the
// mist band (two value-noise reads an LED over 27 rows), the crowns (one table
// read an LED) and, for each firefly that is lit, a glow of at most 13 by 13
// LEDs with each LED reading one kernel entry; the water reads each LED under
// the shore once. No libm call runs, nothing is allocated after setup(), and
// the statics come to about 22 KB. The clocks are 32-bit integers that wrap by
// themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Selangor {
const char* NAME = "Selangor";
const char* const KNOB_LABELS[4] = {"Link", "Swarm", "Pacemaker", "Moon"};
constexpr bool ABSOLUTE_READY = true;

constexpr int W = 64;
constexpr int H = 128;
constexpr int HY = 56;
constexpr int NT = 12;
constexpr int NF = 420;
constexpr int STEP_US = 8000;
constexpr int OM0 = 419;
constexpr int LANT_MS = 26000;
constexpr int LAND = 12;
constexpr int CLOUD_AT = 126;

// knobs, opening where the Lab opens them
float linkK = 0.0f;
float swarmK = 2.0f;
float pacerK = 0.0f;
float moonK = 0.06f;

static const int TCX[NT] = {3, 13, 21, 25, 28, 30, 61, 50, 42, 38, 35, 34};
static const int TCY[NT] = {36, 49, 53, 54, 55, 55, 30, 48, 52, 54, 55, 55};
static const int TRX[NT] = {18, 12, 8, 5, 3, 2, 17, 11, 7, 5, 3, 2};
static const int TRY[NT] = {38, 17, 10, 6, 4, 3, 36, 16, 9, 6, 4, 3};
static const int TNM[NT] = {72, 56, 40, 24, 12, 6, 72, 56, 40, 24, 12, 6};
static const int TZ16[6] = {48, 88, 152, 256, 432, 720};
static const int RAD[6] = {6, 5, 4, 3, 2, 1};
static const int A2[6] = {9, 6, 4, 2, 1, 0};
static const int SCL[6] = {80, 110, 140, 150, 80, 60};
static const int WAMP[6] = {2, 2, 1, 1, 0, 0};
static const int PMIN[6] = {48, 40, 24, 12, 8, 8};
static const int PCAP[6] = {20, 18, 14, 10, 8, 6};
static const uint8_t TCOL[NT][3] = {
  {205, 255, 60}, {190, 255, 70}, {200, 255, 55}, {185, 255, 75}, {195, 255, 60}, {180, 255, 80},
  {170, 255, 80}, {185, 255, 70}, {165, 255, 90}, {180, 255, 75}, {160, 255, 95}, {175, 255, 85},
};

// tables that never change after setup()
int16_t SIN[1024];  // Q14, 1024 steps a turn
int32_t YE[W];      // the shore: where the water starts, by column
int32_t TYB[NT];    // the row each tree stands on
int32_t LX[NT * 3], LY[NT * 3], LRX2[NT * 3], LRY2[NT * 3];
uint8_t PROF[256];  // one flash by phase
uint8_t SKYROW[HY * 3 + 3];
int32_t KOFF[7];
uint8_t KS[169 + 121 + 81 + 49 + 25 + 9];
uint8_t MOONKR[17 * 17];
uint8_t REFL[80];
int16_t LANX[256], LANY[256];
uint8_t LANC[256], LANI[256];
int16_t LANM[256];

static uint8_t* FB = nullptr;      // what the panel gets every frame, from PFMem
static uint8_t* ID = nullptr;      // which tree is in front at each LED
static uint8_t* AL = nullptr;      // how solid it is there
static uint8_t* LF = nullptr;      // how bright a leaf
static uint8_t* SKYADD = nullptr;  // the Milky Way and the stars
static uint8_t* SKYB = nullptr;    // the sky as it looks now, clouds and moonlight in
static uint8_t* MIRT = nullptr;    // which tree is turned over into each LED of the water, 255 for none

// state
int32_t FPH[NF], FDW[NF];
int16_t FX[NF], FY[NF], FWP[NF];
uint8_t FTR[NF], FTHR[NF], FPF[NF];
int32_t TFIRST[NT];
int32_t ZX[NT], ZY[NT], ZN[NT], NZX[NT], NZY[NT], FXT[NT], FYT[NT];
int32_t TTHR[NT], TOM[NT], DARK[NT], TRS[NT], ESUM[NT], ES[NT];
int32_t MCOL[W];
int32_t LC[NT];
uint8_t CLB[W * HY];  // how much cloud covers the sky at each LED
uint8_t MVC[W * 23];  // how thick the mist is, rows 44 to 66
uint8_t RTM[W];       // which of the six near trees can turn over into a column
uint8_t LTA[6 * 7], LTB[10 * 10];
int32_t CXI[W], CXS[W], CYI[HY], CYS[HY];

bool built = false;
uint32_t tms = 0u, tr = 0u, hs = 0u;
int acc = 0;
int linkQ = 128, swQ = 128, pmQ = 0, moonQ = 15, actThr = 100;
int lt = -1, lc = 30000, side = 0, lat = 90, ckey = -1, cml = -1;

static uint32_t rs = 1u;
static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int hsh(uint32_t k, int id, uint32_t seed) {
  uint32_t h = (k ^ ((uint32_t)(id + 1) * 0x9e3779b1u) ^ seed) * 0x85ebca6bu;
  h ^= h >> 15;
  h *= 0xc2b2ae35u;
  h ^= h >> 13;
  return (int)(h & 255u);
}

// a value 0..255 that wanders: a new target every seg milliseconds, eased between
static int wander(uint32_t t, int id, int seg, uint32_t seed) {
  const uint32_t k = t / (uint32_t)seg;
  const int f = (int)(((t - k * (uint32_t)seg) * 256u) / (uint32_t)seg);
  const int a = hsh(k, id, seed), b = hsh(k + 1u, id, seed);
  const int sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

static int h2(int ix, int iy, int seed) {
  uint32_t h = ((uint32_t)ix * 0x27d4eb2du) ^ ((uint32_t)iy * 0x165667b1u) ^ ((uint32_t)(seed + 1) * 0x9e3779b1u);
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h ^= h >> 13;
  h *= 0xc2b2ae35u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

// value noise 0..255 on a lattice of cell LEDs
static int vn(int x, int y, int cell, int seed) {
  const int ix = x / cell, iy = y / cell;
  const int fx = ((x - ix * cell) * 256) / cell;
  const int fy = ((y - iy * cell) * 256) / cell;
  const int a = h2(ix, iy, seed), b = h2(ix + 1, iy, seed);
  const int c = h2(ix, iy + 1, seed), d = h2(ix + 1, iy + 1, seed);
  const int sx = (fx * fx * (768 - 2 * fx)) >> 16;
  const int sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int top = a + (((b - a) * sx) >> 8);
  const int bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

static inline int iabs(int v) { return v < 0 ? -v : v; }

static int treeAlpha(int i, int x, int y) {
  int best = -9999;
  for (int j = 0; j < 3; j++) {
    const int o = i * 3 + j;
    const int dx = x - LX[o], dy = y - LY[o];
    const int q = (((dx * dx) << 8) / LRX2[o]) + (((dy * dy) << 8) / LRY2[o]);
    const int e = 256 - q;
    if (e > best) best = e;
  }
  if (best < -140) return 0;
  const int nz = ((vn(x + i * 13, y, 4, 11 + i) + vn(x, y + i * 7, 2, 53 + i)) >> 1) - 128;
  const int e2 = best + ((nz * 140) >> 8);
  const int a = e2 * 3;
  return a < 0 ? 0 : a > 255 ? 255 : a;
}

static void build() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int x = 0; x < W; x++) YE[x] = HY + ((iabs(2 * x - 63) * 27) >> 6);
  for (int i = 0; i < NT; i++) TYB[i] = YE[TCX[i]];
  for (int i = 0; i < NT; i++) {
    LX[i * 3] = TCX[i];
    LY[i * 3] = TCY[i];
    LRX2[i * 3] = TRX[i] * TRX[i] > 1 ? TRX[i] * TRX[i] : 1;
    LRY2[i * 3] = TRY[i] * TRY[i] > 1 ? TRY[i] * TRY[i] : 1;
    for (int j = 1; j < 3; j++) {
      const int a = hsh((uint32_t)(j * 3), i, 7u), b = hsh((uint32_t)(j * 3 + 1), i, 7u);
      LX[i * 3 + j] = TCX[i] + (((a - 128) * TRX[i]) >> 8);
      LY[i * 3 + j] = TCY[i] + (((b - 128) * TRY[i]) >> 8);
      const int rx = (TRX[i] * (j == 1 ? 190 : 160)) >> 8;
      const int ry = (TRY[i] * (j == 1 ? 190 : 160)) >> 8;
      LRX2[i * 3 + j] = rx * rx > 1 ? rx * rx : 1;
      LRY2[i * 3 + j] = ry * ry > 1 ? ry * ry : 1;
    }
  }
  // the crowns: which tree is in front at each LED, how solid, how bright a leaf
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int o = y * W + x;
      ID[o] = 255;
      AL[o] = 0;
      LF[o] = 0;
      if (y > YE[x]) continue;
      int found = 0;
      for (int d = 0; d < 6 && !found; d++) {
        for (int b = 0; b < 2; b++) {
          const int i = b * 6 + d;
          const int a = treeAlpha(i, x, y);
          if (a > 0) {
            ID[o] = (uint8_t)i;
            AL[o] = (uint8_t)a;
            LF[o] = (uint8_t)(25 + (((((vn(x, y, 4, 31 + i) * vn(x + 3, y + 5, 2, 71 + i)) >> 8) * 190) >> 8)) + ((vn(x + 5, y + 9, 7, 91 + i) * 40) >> 8));
            found = 1;
            break;
          }
        }
      }
      if (!found && y > HY) {
        ID[o] = LAND;
        AL[o] = 255;
        LF[o] = (uint8_t)(20 + ((vn(x, y, 3, 17) * vn(x + 7, y * 2, 5, 19)) >> 9) + (vn(x, y, 9, 23) >> 2));
      }
    }
  }
  for (int x = 0; x < W; x++) {
    int m = 0;
    for (int k = 0; k < 6; k++) {
      const int t = (k & 1) * 6 + (k >> 1);
      if (x >= TCX[t] - TRX[t] - 2 && x <= TCX[t] + TRX[t] + 2) m |= 1 << k;
    }
    RTM[x] = (uint8_t)m;
  }
  // the water: which crown, turned over about its tree's foot, shows at each LED
  for (int y = 0; y < H; y++) {
    for (int sx = 0; sx < W; sx++) {
      int mt = 255;
      for (unsigned cm = RTM[sx]; cm != 0u; cm &= cm - 1u) {
        const int k = __builtin_ctz(cm);
        const int t = (k & 1) * 6 + (k >> 1);
        if (y <= TYB[t]) continue;
        const int ys = 2 * TYB[t] - y;
        if (ys < 0 || ys >= H) continue;
        const int q = ys * W + sx;
        if (ID[q] == t && AL[q] >= 128) {
          mt = t;
          break;
        }
      }
      MIRT[y * W + sx] = (uint8_t)mt;
    }
  }
  // the sky: dusk still lingering at the horizon, the Milky Way, a few stars
  for (int y = 0; y < HY; y++) {
    const int t = (y * 256) / HY;
    SKYROW[y * 3] = (uint8_t)(5 + ((30 * t) >> 8));
    SKYROW[y * 3 + 1] = (uint8_t)(10 + ((50 * t) >> 8));
    SKYROW[y * 3 + 2] = (uint8_t)(40 + ((52 * t) >> 8));
  }
  for (int y = 0; y < HY; y++) {
    for (int x = 0; x < W; x++) {
      const int cr = iabs((x - 6) * 66 + (y - 62) * 46);
      const int d = cr / 80;
      const int band = (255 * 100) / (100 + d * d);
      const int mw = (band * (90 + ((vn(x, y, 5, 5) * 165) >> 8))) >> 8;
      SKYADD[y * W + x] = (uint8_t)((mw * 45) >> 8);
    }
  }
  for (int y = HY; y < H; y++)
    for (int x = 0; x < W; x++) SKYADD[y * W + x] = 0;
  for (int k = 0; k < 24; k++) {
    const int sx = 14 + ((hsh((uint32_t)(k * 2), 99, 3u) * 36) >> 8);
    const int sy = (hsh((uint32_t)(k * 2 + 1), 99, 3u) * 50) >> 8;
    const int v = 50 + ((hsh((uint32_t)k, 98, 3u) * 90) >> 8);
    if (SKYADD[sy * W + sx] < v) SKYADD[sy * W + sx] = (uint8_t)v;
  }
  // a flash: a sudden start, a hold, then it fades
  PROF[0] = 90;
  for (int i = 1; i < 9; i++) PROF[i] = 255;
  for (int i = 9; i < 256; i++) {
    const int v = (PROF[i - 1] * 246) >> 8;
    PROF[i] = (uint8_t)(v < 6 ? 0 : v);
  }
  // glow kernels, one per depth: a flat disc with a soft edge, the near ones large like out-of-focus lamps
  int off = 0;
  for (int c = 0; c < 6; c++) {
    KOFF[c] = off;
    const int R = RAD[c], dim = 2 * R + 1, r2 = R * R + 1;
    for (int dy = -R; dy <= R; dy++) {
      for (int dx = -R; dx <= R; dx++) {
        const int d2 = dx * dx + dy * dy;
        int w = 0;
        if (d2 <= A2[c]) w = 255;
        else if (d2 < r2) w = ((r2 - d2) * 255) / (r2 - A2[c]);
        KS[off + (dy + R) * dim + dx + R] = (uint8_t)w;
      }
    }
    off += dim * dim;
  }
  for (int dy = -8; dy <= 8; dy++) {
    for (int dx = -8; dx <= 8; dx++) {
      const int d2 = dx * dx + dy * dy;
      int w = d2 <= 16 ? 255 : d2 < 26 ? ((26 - d2) * 255) / 10 : 0;
      const int hl = d2 > 64 ? 0 : (((60 * 64) / (64 + d2)) * (65 - d2)) / 65;
      if (hl > w) w = hl;
      MOONKR[(dy + 8) * 17 + dx + 8] = (uint8_t)w;
    }
  }
  for (int d = 0; d < 80; d++) REFL[d] = (uint8_t)(d < 64 ? 205 - ((d * 110) >> 6) : 95);
  // the lantern: from 45 m to under a metre, by how far along it is
  int64_t zq = 720 * 256;
  for (int u = 0; u < 256; u++) {
    const int z16 = (int)(zq >> 8);
    zq = (zq * 64501) >> 16;
    const int s = (40 * 256 * 16) / z16;
    LANX[u] = (int16_t)(s >> 8);
    LANY[u] = (int16_t)(HY + (s >> 8));
    const int sc = s >> 8;
    LANC[u] = (uint8_t)(sc >= 14 ? 0 : sc >= 9 ? 1 : sc >= 5 ? 2 : sc >= 3 ? 3 : sc >= 1 ? 4 : 5);
    LANI[u] = (uint8_t)(u < 24 ? ((u * 190) / 24) + 50 : 240);
    int m = 0;
    for (int d = 0; d < 6; d++) {
      if (z16 * 16 >= TZ16[d] * 10 && z16 * 10 <= TZ16[d] * 16) m |= (1 << d) | (1 << (d + 6));
    }
    LANM[u] = (int16_t)m;
  }
}

static void place() {
  int f = 0;
  for (int i = 0; i < NT; i++) {
    TFIRST[i] = f;
    for (int k = 0; k < TNM[i]; k++, f++) {
      // the best of the tries: the one farthest from the fireflies already in this tree
      int px = TCX[i], py = TCY[i], bestd = -1;
      for (int att = 0; att < 48; att++) {
        const int x = TCX[i] - TRX[i] + ((hsh((uint32_t)(f * 7 + att), 5, 9u) * (2 * TRX[i] + 1)) >> 8);
        const int y = TCY[i] - TRY[i] + ((hsh((uint32_t)(f * 7 + att), 6, 9u) * (2 * TRY[i] + 1)) >> 8);
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int o = y * W + x;
        if (ID[o] != i || AL[o] < 200) continue;
        int dmin = 9999;
        for (int g = TFIRST[i]; g < f; g++) {
          const int dx = FX[g] - x, dy = FY[g] - y;
          const int d = dx * dx + dy * dy;
          if (d < dmin) dmin = d;
        }
        if (dmin > bestd) {
          bestd = dmin;
          px = x;
          py = y;
        }
        if (bestd >= 9) break;
      }
      FX[f] = (int16_t)px;
      FY[f] = (int16_t)py;
      FTR[f] = (uint8_t)i;
      FTHR[f] = (uint8_t)hsh((uint32_t)f, 3, 21u);
      FDW[f] = ((hsh((uint32_t)f, 4, 21u) - 128) * 20) >> 7;
      FWP[f] = (int16_t)(hsh((uint32_t)f, 8, 21u) * 4);
    }
  }
}

static void step() {
  const uint32_t tnow = tms;
  // the lantern comes now and then, and the trees it passes go dark
  int mask = 0;
  if (lt < 0) {
    lc -= 8;
    if (lc <= 0) {
      lt = 0;
      side = (int)(rnd() & 1u);
      lat = 25 + (int)(rnd() % 110u);
      lc = 90000 + (int)(rnd() % 60000u);
    }
  } else {
    lt += 8;
    if (lt >= LANT_MS) lt = -1;
  }
  if (lt >= 0) mask = LANM[(lt * 255) / LANT_MS];
  for (int t = 0; t < NT; t++) {
    if ((mask >> t) & 1) {
      DARK[t] += 12;
      if (DARK[t] > 255) DARK[t] = 255;
      TRS[t] = 1;
    } else {
      DARK[t] -= 3;
      if (DARK[t] < 0) DARK[t] = 0;
      if (TRS[t] && DARK[t] < 200) {
        TRS[t] = 0;
        const int base = (int)(rnd() & 65535u);
        for (int f = TFIRST[t]; f < TFIRST[t] + TNM[t]; f++) FPH[f] = (base + (int)(rnd() % 6000u) - 3000) & 65535;
      }
    }
  }
  // where each tree is in its beat, summed as the fireflies moved on in the step before
  for (int t = 0; t < NT; t++) {
    if (ZN[t] > 0) {
      NZX[t] = ZX[t] / ZN[t];
      NZY[t] = ZY[t] / ZN[t];
    } else {
      NZX[t] = 0;
      NZY[t] = 0;
    }
  }
  // what each tree hears: itself, its neighbours down the bank and across the river, each a little behind or ahead
  const int lq = linkQ;
  const int gl0 = lq >= 150 ? 256 : (lq * 256) / 150;
  const int gain = (gl0 * (110 + ((wander(tnow, 77, 21000, hs) * 146) >> 8))) >> 8;
  const int nk = lq <= 40 ? 0 : lq >= 120 ? 256 : ((lq - 40) * 256) / 80;
  const int hi = lq > 128 ? (lq - 128) * 2 : 0;
  const int alpha = (210 * (256 - hi)) >> 8;
  const int pmD8 = 1280 - 5 * pmQ;
  for (int t = 0; t < NT; t++) {
    const int bk = t >= 6 ? 1 : 0, d = t - bk * 6;
    const int dd = iabs(d * 256 - pmD8);
    int fx = 256 * NZX[t], fy = 256 * NZY[t], ws = 256;
    for (int b2 = 0; b2 < 2; b2++) {
      for (int dk = d - 2; dk <= d + 2; dk++) {
        if (dk < 0 || dk > 5) continue;
        const int k = b2 * 6 + dk;
        if (k == t) continue;
        const int ad = iabs(dk - d);
        int w;
        if (b2 == bk) w = ad == 1 ? 256 : 96;
        else w = ad == 0 ? 150 : ad == 1 ? 60 : 0;
        w = (w * nk) >> 8;
        if (w == 0) continue;
        const int kd = iabs(dk * 256 - pmD8);
        int lag = 0;
        if (kd < dd) lag = alpha;
        else if (kd > dd) lag = -alpha;
        else lag = b2 == bk ? 0 : (b2 > bk ? -6 : 6);
        const int c = SIN[(lag + 256) & 1023], s = SIN[lag & 1023];
        // rotate the neighbour's beat back by the lag
        const int rx = (NZX[k] * c + NZY[k] * s) >> 14;
        const int ry = (NZY[k] * c - NZX[k] * s) >> 14;
        fx += w * rx;
        fy += w * ry;
        ws += w;
      }
    }
    FXT[t] = fx / ws;
    FYT[t] = fy / ws;
  }
  // every firefly moves on in its own beat and is pulled toward what its tree hears
  const int gk = (200 * gain) >> 8;
  const int dsc = 256 + (256 - gain) * 3;
  for (int t = 0; t < NT; t++) {
    ESUM[t] = 0;
    ZX[t] = 0;
    ZY[t] = 0;
    ZN[t] = 0;
  }
  for (int f = 0; f < NF; f++) {
    const int t = FTR[f];
    const int idx = FPH[f] >> 6;
    int dph = TOM[t] + ((FDW[f] * dsc) >> 8);
    if (DARK[t] == 0) {
      const int coup = (FYT[t] * SIN[(idx + 256) & 1023] - FXT[t] * SIN[idx]) >> 14;
      dph += (gk * coup) >> 14;
    }
    const int ph = (FPH[f] + dph) & 65535;
    FPH[f] = ph;
    int pf = 0;
    if (FTHR[f] < TTHR[t]) {
      pf = PROF[ph >> 8];
      const int nx = ph >> 6;
      ZX[t] += SIN[(nx + 256) & 1023];
      ZY[t] += SIN[nx];
      ZN[t]++;
    }
    if (DARK[t] > 0) pf = (pf * (255 - DARK[t])) >> 8;
    FPF[f] = (uint8_t)pf;
    ESUM[t] += pf;
  }
  for (int t = 0; t < NT; t++) {
    const int e = ESUM[t] / TNM[t];
    ES[t] += (e - ES[t]) >> 2;
  }
}

static void prep() {
  const uint32_t tnow = tms;
  const int act = 150 + ((wander(tnow, 5, 24000, hs) * 106) >> 8);
  const int sw = 24 + ((swQ * 232) >> 8);
  actThr = (act * sw) >> 8;
  const int pmD8 = 1280 - 5 * pmQ;
  for (int t = 0; t < NT; t++) {
    const int d = t >= 6 ? t - 6 : t;
    const int dd = iabs(d * 256 - pmD8);
    const int wq = 94249;
    const int bump = (256 * wq) / (wq + dd * dd);
    TOM[t] = OM0 + (((wander(tnow, 20 + t, 17000, hs) - 128) * 6) >> 7) + ((bump * 8) >> 8);
    const int own = 90 + ((wander(tnow, 40 + t, 7000 + t * 500, hs) * 166) >> 8);
    const int th = (((actThr * own) >> 8) * (80 + ((bump * 176) >> 8))) >> 8;
    TTHR[t] = (th * (256 + swQ)) >> 8;
  }
}

void setup() {
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!ID) ID = (uint8_t*)PFMem::alloc(W * H);
  if (!AL) AL = (uint8_t*)PFMem::alloc(W * H);
  if (!LF) LF = (uint8_t*)PFMem::alloc(W * H);
  if (!SKYADD) SKYADD = (uint8_t*)PFMem::alloc(W * H);
  if (!SKYB) SKYB = (uint8_t*)PFMem::alloc(W * HY * 3);
  if (!MIRT) MIRT = (uint8_t*)PFMem::alloc(W * H);
  if (!FB || !ID || !AL || !LF || !SKYADD || !SKYB || !MIRT) return;
  linkQ = 128;
  swQ = 128;
  pmQ = 0;
  moonQ = 15;
  actThr = 100;
  lat = 90;
  side = 0;
  ckey = -1;
  cml = -1;
  build();
  place();
  rs = esp_random() | 1u;
  hs = rnd() & 0xffffu;
  tr = 0u;
  acc = 0;
  tms = 20000u + (rnd() % 20000u);
  lc = 25000 + (int)(rnd() % 20000u);
  lt = -1;
  for (int f = 0; f < NF; f++) FPH[f] = (int)(rnd() & 65535u);
  for (int t = 0; t < NT; t++) {
    DARK[t] = 0;
    TRS[t] = 0;
    ES[t] = 0;
  }
  built = true;
  for (int i = 0; i < 1500; i++) {
    tms += 8u;
    prep();
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &linkK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &swarmK, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &pacerK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &moonK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !FB) return;
  linkQ = PFMath::ifloor((linkK + 1.0f) * 128.0f);
  swQ = PFMath::ifloor((swarmK - 1.0f) * 128.0f);
  pmQ = PFMath::ifloor(pacerK * 256.0f);
  moonQ = PFMath::ifloor(moonK * 256.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  tms += ms;
  prep();
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

// drifting cloud: two layers of value noise on lattices that slide past at different speeds, so the sky never repeats
static void cloudLayer(uint8_t* lat2, int nx, int cellShift, int ax, int ay, bool second) {
  const int cs = 1 << cellShift;
  const int ix0 = ax >> cellShift, iy0 = ay >> cellShift;
  const int ny = (((HY << 8) + cs - 1) >> cellShift) + 2;
  for (int j = 0; j < ny; j++)
    for (int i = 0; i < nx; i++) lat2[j * nx + i] = (uint8_t)h2(ix0 + i, iy0 + j, second ? 311 : 303);
  const int fxo = ax & (cs - 1), fyo = ay & (cs - 1);
  for (int x = 0; x < W; x++) {
    const int u = (x << 8) + fxo;
    CXI[x] = u >> cellShift;
    const int fx = (u & (cs - 1)) >> (cellShift - 8);
    CXS[x] = (fx * fx * (768 - 2 * fx)) >> 16;
  }
  for (int y = 0; y < HY; y++) {
    const int u = (y << 8) + fyo;
    CYI[y] = u >> cellShift;
    const int fy = (u & (cs - 1)) >> (cellShift - 8);
    CYS[y] = (fy * fy * (768 - 2 * fy)) >> 16;
  }
  for (int y = 0; y < HY; y++) {
    const int row = CYI[y] * nx, sy = CYS[y];
    for (int x = 0; x < W; x++) {
      const int li = row + CXI[x];
      const int a = lat2[li], b = lat2[li + 1], c = lat2[li + nx], d = lat2[li + nx + 1];
      const int sx = CXS[x];
      const int top = a + (((b - a) * sx) >> 8);
      const int bot = c + (((d - c) * sx) >> 8);
      const int v = top + (((bot - top) * sy) >> 8);
      const int o = y * W + x;
      if (!second) {
        CLB[o] = (uint8_t)v;
      } else {
        const int dd = (CLB[o] * 5 + v * 3) >> 3;
        const int cd = (dd - CLOUD_AT) * 3;
        CLB[o] = (uint8_t)(cd < 0 ? 0 : cd > 255 ? 204 : (cd * 204) >> 8);
      }
    }
  }
}

static void clouds(uint32_t t) {
  cloudLayer(LTA, 6, 12, (int)((t * 59u) >> 8), (int)((t * 17u) >> 8), false);
  cloudLayer(LTB, 10, 11, (int)((t * 101u) >> 8), (int)((t * 23u) >> 8), true);
}

// the sky at every LED: dusk, Milky Way and stars, lit by the moon, behind the cloud
static void skyColors(int skyK, int mwK) {
  for (int y = 0; y < HY; y++) {
    const int yy = y * 3;
    const int r0 = (SKYROW[yy] * skyK) >> 8, g0 = (SKYROW[yy + 1] * skyK) >> 8, b0 = (SKYROW[yy + 2] * skyK) >> 8;
    for (int x = 0; x < W; x++) {
      const int o = y * W + x;
      const int add = (SKYADD[o] * mwK) >> 8;
      const int ck = 255 - CLB[o];
      const int r = ((r0 + ((add * 200) >> 8)) * ck) >> 8;
      const int g = ((g0 + ((add * 225) >> 8)) * ck) >> 8;
      const int b = ((b0 + add) * ck) >> 8;
      SKYB[o * 3] = (uint8_t)(r > 255 ? 255 : r);
      SKYB[o * 3 + 1] = (uint8_t)(g > 255 ? 255 : g);
      SKYB[o * 3 + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

// low mist: two value-noise layers on a slow drift, thickest at the horizon
static void mist(uint32_t t) {
  const int md = (int)(t >> 7);
  for (int y = 44; y <= 66; y++) {
    const int pr = 255 - iabs(y - HY) * 20;
    for (int x = 0; x < W; x++) {
      const int mi = (vn(x + md, y * 3 + 30, 12, 123) * pr) >> 8;
      const int ml2 = (vn(x * 2 + (md >> 1) + 200, y * 3, 16, 77) * pr) >> 8;
      int v = (mi * ml2) >> 7;
      if (v > 200) v = 200;
      MVC[(y - 44) * W + x] = (uint8_t)v;
    }
  }
}

static void addSprite(int cx, int cy, int c, int v, int cr, int cg, int cb) {
  const int R = RAD[c], dim = 2 * R + 1, ko = KOFF[c];
  for (int dy = -R; dy <= R; dy++) {
    const int y = cy + dy;
    if (y < 0 || y >= H) continue;
    for (int dx = -R; dx <= R; dx++) {
      const int x = cx + dx;
      if (x < 0 || x >= W) continue;
      const int w = KS[ko + (dy + R) * dim + dx + R];
      if (w == 0) continue;
      const int vv = (w * v) >> 8;
      const int o = (y * W + x) * 3;
      const int r = FB[o] + ((cr * vv) >> 8), g = FB[o + 1] + ((cg * vv) >> 8), b = FB[o + 2] + ((cb * vv) >> 8);
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

void draw() {
  PFCanvas::setFrame(W, H);
  if (!built || !FB) {
    PFCanvas::present();
    return;
  }
  const uint32_t tnow = tms;
  const int ml = moonQ;
  const int skyK = 256 + ((ml * 380) >> 8);
  const int mwK = 256 - ((ml * 180) >> 8);
  // the light the trees throw along the river at their feet, by column
  for (int x = 0; x < W; x++) MCOL[x] = 0;
  for (int t = 0; t < NT; t++) {
    const int e = ES[t];
    if (e == 0) continue;
    const int r = TRX[t] + 12;
    const int x0 = TCX[t] - r < 0 ? 0 : TCX[t] - r, x1 = TCX[t] + r > W - 1 ? W - 1 : TCX[t] + r;
    for (int x = x0; x <= x1; x++) {
      const int dx = x - TCX[t];
      MCOL[x] += (e * 256 * (TRX[t] + 3)) / ((256 + dx * dx * 4) * 8);
    }
  }
  const int key = (int)(tnow >> 7);
  bool fresh = false;
  if (key != ckey) {
    ckey = key;
    clouds((uint32_t)key << 7);
    mist((uint32_t)key << 7);
    fresh = true;
  }
  if (fresh || ml != cml) {
    cml = ml;
    skyColors(skyK, mwK);
  }
  // the scene above the water: sky, crowns lit by their own flashes
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int o = y * W + x;
      const int f = o * 3;
      if (y > YE[x]) {
        FB[f] = 0;
        FB[f + 1] = 0;
        FB[f + 2] = 0;
        continue;
      }
      const int a = AL[o];
      int sr = 0, sg = 0, sb = 0;
      if (a < 255 && y < HY) {
        sr = SKYB[f];
        sg = SKYB[f + 1];
        sb = SKYB[f + 2];
      }
      const int id = ID[o];
      if (y >= 44 && y <= 66 && (id >= NT || id % 6 >= 2)) {
        // low mist, lit by the trees' flashes
        const int mv = MVC[(y - 44) * W + x];
        int li = (MCOL[x] * mv) >> 8;
        if (li > 200) li = 200;
        sr += ((mv * 40) >> 8) + ((li * 200) >> 8);
        sg += ((mv * 60) >> 8) + ((li * 240) >> 8);
        sb += ((mv * 80) >> 8) + ((li * 70) >> 8);
      }
      if (id >= NT && a == 255) {
        const int lum = LF[o];
        int lit = (MCOL[x] * lum) >> 10;
        if (lit > 160) lit = 160;
        sr += ((lum * 30) >> 8) + ((lit * 200) >> 8);
        sg += ((lum * 70) >> 8) + ((lit * 240) >> 8);
        sb += ((lum * 70) >> 8) + ((lit * 70) >> 8);
      }
      if (a == 0 || (id >= NT && a == 255)) {
        FB[f] = (uint8_t)(sr > 255 ? 255 : sr);
        FB[f + 1] = (uint8_t)(sg > 255 ? 255 : sg);
        FB[f + 2] = (uint8_t)(sb > 255 ? 255 : sb);
        continue;
      }
      int lr = 0, lg = 0, lb = 0;
      if (id < NT) {
        const int lum = LF[o];
        int gl = (ES[id] * lum * 16) >> 8;
        if (gl > 205) gl = 205;
        lr = ((gl * TCOL[id][0]) >> 8) + ((lum * (24 + ((ml * 90) >> 8))) >> 8);
        lg = ((gl * TCOL[id][1]) >> 8) + ((lum * (56 + ((ml * 110) >> 8))) >> 8);
        lb = ((gl * TCOL[id][2]) >> 8) + ((lum * (60 + ((ml * 150) >> 8))) >> 8);
      }
      const int r = ((sr * (255 - a)) >> 8) + ((lr * a) >> 8);
      const int g = ((sg * (255 - a)) >> 8) + ((lg * a) >> 8);
      const int b = ((sb * (255 - a)) >> 8) + ((lb * a) >> 8);
      FB[f] = (uint8_t)(r > 255 ? 255 : r);
      FB[f + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[f + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the moon
  if (ml > 20) {
    for (int dy = -8; dy <= 8; dy++) {
      for (int dx = -8; dx <= 8; dx++) {
        const int w = MOONKR[(dy + 8) * 17 + dx + 8];
        if (w == 0) continue;
        const int x = 33 + dx, y = 13 + dy;
        const int vv = (((w * ml) >> 8) * (255 - CLB[y * W + x])) >> 8;
        const int o = (y * W + x) * 3;
        const int r = FB[o] + ((vv * 215) >> 8), g = FB[o + 1] + ((vv * 228) >> 8), b = FB[o + 2] + ((vv * 255) >> 8);
        FB[o] = (uint8_t)(r > 255 ? 255 : r);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  // the fireflies, at most so many lit lamps a tree
  for (int t = 0; t < NT; t++) LC[t] = 0;
  for (int f = 0; f < NF; f++) {
    const int pf = FPF[f];
    const int t = FTR[f];
    const int c = t >= 6 ? t - 6 : t;
    if (pf < PMIN[c] || LC[t] >= PCAP[c]) continue;
    LC[t]++;
    const int ph = (int)(tnow >> 4) * 3 + FWP[f];
    const int wx = (SIN[ph & 1023] * WAMP[c]) >> 14;
    const int wy = (SIN[(ph + 311) & 1023] * WAMP[c]) >> 14;
    addSprite(FX[f] + wx, FY[f] + wy, c, (pf * SCL[c]) >> 8, TCOL[t][0], TCOL[t][1], TCOL[t][2]);
    if (c < 3 && pf >= 96) addSprite(FX[f] + wx, FY[f] + wy, c + 3, (pf * 190) >> 8, TCOL[t][0], TCOL[t][1], TCOL[t][2]);
  }
  // the water: each tree turned over about the row it stands on, the sky about the horizon, all shaken by ripples
  const uint32_t tq = tnow >> 2;
  for (int y = 1; y < H; y++) {
    int rq = 0;
    for (int x = 0; x < W; x++) {
      if ((x & 3) == 0) rq = SIN[((uint32_t)(y * 19 + (x >> 2) * 11) + tq) & 1023u];
      const int ye = YE[x];
      if (y <= ye) continue;
      const int d = y - ye;
      const int ra = 1 + (d >> 5);
      int sx = x + ((rq * (ra > 3 ? 3 : ra)) >> 14);
      sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
      const int mt = MIRT[y * W + sx];
      const int so = mt == 255 ? -1 : ((2 * TYB[mt] - y) * W + sx) * 3;
      const int m = REFL[d < 80 ? d : 79];
      const int o = (y * W + x) * 3;
      int r, g, b;
      if (so >= 0) {
        r = FB[so];
        g = FB[so + 1];
        b = FB[so + 2];
      } else {
        int ys = 2 * HY - y;
        if (ys < 0) ys = 0;
        const int mq = ys * W + sx;
        r = SKYB[mq * 3];
        g = SKYB[mq * 3 + 1];
        b = SKYB[mq * 3 + 2];
        if (ID[mq] < NT && AL[mq] >= 128) {
          r = FB[mq * 3];
          g = FB[mq * 3 + 1];
          b = FB[mq * 3 + 2];
        }
      }
      FB[o] = (uint8_t)((r * m * 200) >> 16);
      FB[o + 1] = (uint8_t)((g * m * 240) >> 16);
      FB[o + 2] = (uint8_t)((b * m * 255) >> 16);
    }
  }
  // the lantern, afloat on the river, with its light running down the water
  if (lt >= 0) {
    const int u = (lt * 255) / LANT_MS;
    const int dxl = (LANX[u] * lat) >> 8;
    const int lx = 32 + (side ? dxl : -dxl);
    const int ly = LANY[u];
    const int sc = ly - HY;
    const int len = 2 * sc + 6;
    for (int k = 2; k < len; k++) {
      const int y = ly + k;
      if (y >= H) break;
      const int x = lx + ((SIN[((uint32_t)(y * 41) + tq * 5u) & 1023u] * (1 + (k >> 4))) >> 14);
      const int v = ((((LANI[u] * (len - k)) / (len * 2))) * (150 + (SIN[((uint32_t)(y * 53) + tq * 6u) & 1023u] >> 7))) >> 8;
      for (int dx = -(sc >> 3); dx <= (sc >> 3); dx++) {
        const int xx = x + dx;
        if (xx < 0 || xx >= W) continue;
        const int o = (y * W + xx) * 3;
        const int r = FB[o] + ((v * 255) >> 8), g = FB[o + 1] + ((v * 150) >> 8), b = FB[o + 2] + ((v * 60) >> 8);
        FB[o] = (uint8_t)(r > 255 ? 255 : r);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
    addSprite(lx, ly, LANC[u], LANI[u], 255, 150, 60);
    addSprite(lx, ly, LANC[u] + 2 > 5 ? 5 : LANC[u] + 2, LANI[u], 255, 205, 130);
  }
  for (int y = 0; y < H; y++) {
    int f = y * W * 3;
    for (int x = 0; x < W; x++, f += 3) {
      int r = FB[f], g = FB[f + 1], b = FB[f + 2];
      if ((r | g | b) == 0) continue;
      if (g > 236) {
        // the bright cores bloom toward white
        int bl = (g - 236) * 10;
        bl = bl > 200 ? 200 : bl;
        r += ((255 - r) * bl) >> 9;
        g += ((255 - g) * bl) >> 9;
        b += ((255 - b) * bl) >> 9;
      }
      PFCanvas::setPixel(x, y, r, g, b);
    }
  }
  PFCanvas::present();
}
}  // namespace Selangor
