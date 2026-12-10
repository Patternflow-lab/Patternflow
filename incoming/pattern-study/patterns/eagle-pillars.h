// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Eagle Pillars
// Author:  patternflow-lab
// Lineage: original, pattern round 393; the dust columns of the Eagle Nebula (M16) as the Hubble pictures show them, photoevaporated by the hot stars of NGC 6611
// Twin:    incoming/pattern-study/patterns/eagle-pillars.js (the JavaScript is the source of truth)
//
// The device's copy of Eagle Pillars, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, a
// relief of the dust columns summed from capsule chains (each column is the
// greater of its capsules at a point, so a chain is one smooth tube), a grain
// and two tiling noises, the stars, the colour ramps and the shapes a ring and
// a new star take. A frame is then five passes over the 8192 LEDs, none of
// them with a libm call. The first reads the relief and the grain and makes
// the silhouette. The second lights the faces turned to the stars from the
// silhouette one LED toward them and the relief three LEDs toward them. The
// third walks the panel from the foot up the way the stars lie and lets the
// gas leave each lit rim with a decay a row. The fourth stamps the rings and
// the stars of the births, and the haze is a 16 by 32 grid of noise lumps read
// across the panel with the same interpolation First Wall used. The last pass
// reads two streak noises along the way the gas flows and puts the layers
// together. No libm call runs after setup() and nothing is allocated. PFMem
// gives the twelve 8 and 16 KB tables.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace EaglePillars {
const char* NAME = "Eagle Pillars";
const char* const KNOB_LABELS[4] = {"Flux", "Aim", "Clump", "Birth"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int NEV = 6;
constexpr int NTIP = 8;
constexpr int NST = 64;

// knobs, opening where the Lab opens them
float fluxK = 0.0f;
float aimK = 2.0f;
float clumpK = 0.0f;
float birthK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static inline int phase(uint32_t t, uint32_t m) {
  return (int)(((t * m) >> 16) & 1023u);
}

static inline int fadeq(int f) {
  return (f * f * (768 - 2 * f)) >> 16;
}

// value noise on a lattice of cx by cy LEDs, wrapped at nx by ny cells when they are given
static int vn(int x, int y, int cx, int cy, int s, int nx, int ny) {
  const int ix = x / cx;
  const int iy = y / cy;
  const int fx = fadeq(((x - ix * cx) * 256) / cx);
  const int fy = fadeq(((y - iy * cy) * 256) / cy);
  int ix1 = ix + 1;
  int iy1 = iy + 1;
  int ia = ix;
  int ib = iy;
  if (nx) {
    ia %= nx;
    ix1 %= nx;
  }
  if (ny) {
    ib %= ny;
    iy1 %= ny;
  }
  const int a = (int)(hashv(ia, ib, s) & 255u);
  const int b = (int)(hashv(ix1, ib, s) & 255u);
  const int c = (int)(hashv(ia, iy1, s) & 255u);
  const int d = (int)(hashv(ix1, iy1, s) & 255u);
  const int top = a + (((b - a) * fx) >> 8);
  const int bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static void ramp(uint8_t out[3][256], const int* st, const int* cr, const int* cg, const int* cb, int n) {
  for (int s = 0; s + 1 < n; s++) {
    const int w = st[s + 1] - st[s];
    for (int i = 0; i < w; i++) {
      out[0][st[s] + i] = (uint8_t)(cr[s] + (((cr[s + 1] - cr[s]) * i) / w));
      out[1][st[s] + i] = (uint8_t)(cg[s] + (((cg[s + 1] - cg[s]) * i) / w));
      out[2][st[s] + i] = (uint8_t)(cb[s] + (((cb[s + 1] - cb[s]) * i) / w));
    }
  }
  out[0][255] = (uint8_t)cr[n - 1];
  out[1][255] = (uint8_t)cg[n - 1];
  out[2][255] = (uint8_t)cb[n - 1];
}

// dust seen by the glow of the nebula behind it, the burning rim, the gas leaving it, the haze, the ring of a new star
static uint8_t DU[3][256], RM[3][256], HL[3][256], BG[3][256], EVC[3][256];
static uint32_t BGP[256], HLP[256], RMP[256], EVP[256];  // the same ramps with red, green and blue in one word

// the chains of capsules that build the columns: depth, point count, then x, y and radius of each point in sixteenths of an LED; -1 ends them
static const int CHD[] = {
    2, 6, 256, 2240, 304, 272, 1792, 288, 256, 1408, 256, 272, 1088, 232,
    304, 832, 192, 320, 672, 160, 2, 4, 288, 736, 144, 240, 576, 112,
    192, 416, 88, 160, 288, 61, 2, 4, 352, 736, 144, 384, 576, 112,
    416, 432, 88, 432, 304, 56, 2, 4, 400, 928, 128, 480, 800, 104,
    544, 704, 80, 576, 592, 56, 2, 2, 112, 1728, 144, 128, 1600, 144,
    2, 2, 416, 1568, 128, 416, 1472, 128, 2, 2, 96, 1312, 128, 128,
    1216, 128, 2, 2, 432, 1184, 120, 432, 1088, 120, 2, 2, 112, 960,
    128, 144, 864, 128, 2, 2, 448, 960, 112, 432, 864, 112, 1, 5,
    704, 2240, 272, 688, 1824, 256, 672, 1504, 232, 656, 1280, 192, 640, 1120,
    152, 1, 3, 624, 1152, 128, 592, 992, 104, 576, 832, 64, 1, 3,
    688, 1184, 128, 736, 1040, 104, 784, 896, 64, 1, 2, 544, 1600, 120,
    560, 1504, 120, 1, 2, 832, 1664, 128, 816, 1568, 128, 1, 2, 560,
    1344, 104, 576, 1280, 104, 0, 4, 1008, 2240, 240, 992, 1888, 224, 976,
    1632, 192, 944, 1472, 160, 0, 3, 912, 1504, 128, 896, 1344, 104, 880,
    1200, 64, 0, 2, 864, 1888, 104, 880, 1792, 104, 0, 2, 736, 432,
    112, 752, 336, 80, 1, 2, 64, 144, 96, 48, 64, 72, -1
};
static const int TIPX[NTIP] = {10, 27, 36, 36, 49, 55, 47, 4};
static const int TIPY[NTIP] = {16, 17, 35, 50, 54, 73, 19, 4};

static void buildRamps() {
  {
    static const int S[5] = {0, 50, 120, 200, 255};
    static const int A[5] = {3, 28, 66, 104, 130};
    static const int B[5] = {2, 12, 32, 58, 84};
    static const int C[5] = {3, 8, 18, 30, 44};
    ramp(DU, S, A, B, C, 5);
  }
  {
    static const int S[6] = {0, 40, 100, 170, 220, 255};
    static const int A[6] = {0, 96, 226, 255, 255, 255};
    static const int B[6] = {0, 34, 100, 190, 236, 252};
    static const int C[6] = {0, 8, 22, 80, 168, 232};
    ramp(RM, S, A, B, C, 6);
  }
  {
    static const int S[7] = {0, 24, 60, 110, 170, 230, 255};
    static const int A[7] = {0, 3, 40, 150, 230, 255, 255};
    static const int B[7] = {0, 30, 70, 100, 160, 215, 240};
    static const int C[7] = {0, 36, 50, 30, 50, 120, 190};
    ramp(HL, S, A, B, C, 7);
  }
  {
    static const int S[5] = {0, 70, 130, 190, 255};
    static const int A[5] = {1, 4, 6, 28, 120};
    static const int B[5] = {3, 22, 56, 84, 84};
    static const int C[5] = {10, 40, 66, 64, 40};
    ramp(BG, S, A, B, C, 5);
  }
  {
    static const int S[6] = {0, 40, 100, 170, 230, 255};
    static const int A[6] = {0, 4, 30, 170, 255, 255};
    static const int B[6] = {0, 20, 100, 225, 255, 255};
    static const int C[6] = {0, 40, 150, 255, 255, 255};
    ramp(EVC, S, A, B, C, 6);
  }
}

static uint16_t* HH = nullptr;  // relief of the dust, sum of the columns
static uint8_t* ZB = nullptr;   // which column the strongest one belongs to
static uint8_t* TX = nullptr;   // grain
static uint8_t* NF = nullptr;   // 64 by 256 streaks the gas boils off in, tiling
static uint8_t* NS = nullptr;   // 64 by 64 lumps of haze, tiling
static uint8_t* SBR = nullptr;  // the stars
static uint8_t* SGC = nullptr;
static int16_t* V = nullptr;
static uint8_t* Ob = nullptr;
static uint8_t* LIT = nullptr;
static uint8_t* HA = nullptr;
static uint8_t* EV = nullptr;
static uint32_t* DCP = nullptr;  // per LED: sky colour index, then the dust's red, green and blue

static uint8_t FT[256], HZT[256], LG[256];
static uint8_t VG[H];
static int FZ[3];
static uint8_t RP[32], CORE[128], SPK[12], WIDE[200];
static uint16_t SPC[29 * 29];  // a star and its spikes seen from its tip, 29 by 29
static uint8_t SPW[29 * 29];   // the glow round it
static int TSB[8];
static int HGR[32 * W];
static int GP[W], GC[W], XN[W], X0[W], X1[W], XF[W], HX0[W], HX1[W], HXF[W];
static int HZC[16 * 32];
static int TWK[16];
static const int STC[3][3] = {{255, 255, 255}, {175, 205, 255}, {255, 224, 176}};

static bool tabled = false;
static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  buildRamps();
  for (int i = 0; i < 256; i++) {
    BGP[i] = (uint32_t)BG[0][i] | ((uint32_t)BG[1][i] << 8) | ((uint32_t)BG[2][i] << 16);
    HLP[i] = (uint32_t)HL[0][i] | ((uint32_t)HL[1][i] << 8) | ((uint32_t)HL[2][i] << 16);
    RMP[i] = (uint32_t)RM[0][i] | ((uint32_t)RM[1][i] << 8) | ((uint32_t)RM[2][i] << 16);
    EVP[i] = (uint32_t)EVC[0][i] | ((uint32_t)EVC[1][i] << 8) | ((uint32_t)EVC[2][i] << 16);
  }
  for (int i = 0; i < NPX; i++) {
    HH[i] = 0;
    ZB[i] = 0;
    SBR[i] = 0;
    SGC[i] = 0;
  }
  {
    // V and NF are free until the first frame: one holds a chain's field, the other the strongest capsule at each LED
    uint16_t* Fw = (uint16_t*)V;
    uint16_t* bestv = (uint16_t*)NF;
    for (int i = 0; i < NPX; i++) bestv[i] = 0;
    int p = 0;
    while (CHD[p] >= 0) {
      const int z = CHD[p];
      const int n = CHD[p + 1];
      const int* pts = &CHD[p + 2];
      for (int i = 0; i < NPX; i++) Fw[i] = 0;
      for (int k = 0; k + 1 < n; k++) {
        const int cx0 = pts[k * 3], cy0 = pts[k * 3 + 1], r0 = pts[k * 3 + 2];
        const int cx1 = pts[k * 3 + 3], cy1 = pts[k * 3 + 4], r1 = pts[k * 3 + 5];
        const int rm = r0 > r1 ? r0 : r1;
        const int ax = cx1 - cx0;
        const int ay = cy1 - cy0;
        const int l2 = ax * ax + ay * ay;
        const int mnx = cx0 < cx1 ? cx0 : cx1, mxx = cx0 > cx1 ? cx0 : cx1;
        const int mny = cy0 < cy1 ? cy0 : cy1, mxy = cy0 > cy1 ? cy0 : cy1;
        int x0 = (mnx - rm) >> 4;
        int x1 = (mxx + rm) >> 4;
        int y0 = (mny - rm) >> 4;
        int y1 = (mxy + rm) >> 4;
        x0 = x0 < 0 ? 0 : x0;
        x1 = x1 > W - 1 ? W - 1 : x1;
        y0 = y0 < 0 ? 0 : y0;
        y1 = y1 > H - 1 ? H - 1 : y1;
        for (int y = y0; y <= y1; y++) {
          for (int x = x0; x <= x1; x++) {
            const int px = x * 16 + 8;
            const int py = y * 16 + 8;
            int t = l2 == 0 ? 0 : (((px - cx0) * ax + (py - cy0) * ay) * 256) / l2;
            t = t < 0 ? 0 : t > 256 ? 256 : t;
            const int dx = px - (cx0 + ((ax * t) >> 8));
            const int dy = py - (cy0 + ((ay * t) >> 8));
            const int rr = r0 + (((r1 - r0) * t) >> 8);
            const int r2 = rr * rr;
            const int d2 = dx * dx + dy * dy;
            if (d2 >= r2) continue;
            const int q = (d2 * 256) / r2;
            const int u = 256 - q;
            const int f = (u * u) >> 8;
            const int i = y * W + x;
            if (f > Fw[i]) Fw[i] = (uint16_t)f;
          }
        }
      }
      for (int i = 0; i < NPX; i++) {
        const int f = Fw[i];
        if (f == 0) continue;
        HH[i] = (uint16_t)(HH[i] + f);
        if (f > bestv[i]) {
          bestv[i] = (uint16_t)f;
          ZB[i] = (uint8_t)z;
        }
      }
      p += 2 + n * 3;
    }
  }
  for (int i = 0; i < NPX; i++)
    if (HH[i] > 1023) HH[i] = 1023;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int o1 = vn(x, y, 14, 22, 11, 0, 0);
      const int o2 = vn(x, y, 7, 11, 12, 0, 0);
      const int o3 = vn(x, y, 4, 6, 13, 0, 0);
      const int o4 = vn(x, y, 2, 3, 14, 0, 0);
      int t = (o1 * 115 + o2 * 75 + o3 * 40 + o4 * 26) >> 8;
      t = 128 + (((t - 128) * 3) >> 1);
      TX[y * W + x] = (uint8_t)(t < 0 ? 0 : t > 255 ? 255 : t);
    }
  }
  for (int y = 0; y < 256; y++) {
    for (int x = 0; x < 64; x++) {
      const int o1 = vn(x, y, 8, 64, 21, 8, 4);
      const int o2 = vn(x, y, 4, 32, 22, 16, 8);
      const int o3 = vn(x, y, 2, 16, 23, 32, 16);
      NF[y * 64 + x] = (uint8_t)((o1 * 128 + o2 * 77 + o3 * 51) >> 8);
    }
  }
  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 64; x++) {
      const int o1 = vn(x, y, 16, 16, 31, 4, 4);
      const int o2 = vn(x, y, 8, 8, 32, 8, 8);
      NS[y * 64 + x] = (uint8_t)((o1 * 160 + o2 * 96) >> 8);
    }
  }
  for (int i = 0; i < 256; i++) {
    {
      int l = (i * (64 + (i >> 1))) >> 7;
      LG[i] = (uint8_t)(l > 255 ? 255 : l);
    }
    int g = 150 + (((i - 128) * 5) >> 1);
    g = g < 0 ? 0 : g > 255 ? 255 : g;
    FT[i] = (uint8_t)((g * g) >> 8);
    int h = 128 + (((i - 120) * 3) >> 1);
    HZT[i] = (uint8_t)(h < 0 ? 0 : h > 255 ? 255 : h);
  }
  for (int y = 0; y < H; y++) VG[y] = (uint8_t)(255 - ((y * 110) >> 7));
  FZ[0] = 96;
  FZ[1] = 44;
  FZ[2] = 0;
  for (int i = 0; i < 32; i++) {
    const int a = 255 - i * 8;
    RP[i] = (uint8_t)(a < 0 ? 0 : (a * a) >> 8);
  }
  for (int i = 0; i < 128; i++) CORE[i] = (uint8_t)(i >= 100 ? 0 : ((255 * 8) / (8 + i * 3) > 6 ? (255 * 8) / (8 + i * 3) - 6 : 0));
  for (int i = 0; i < 200; i++) WIDE[i] = (uint8_t)((255 * 40) / (40 + i * 2) > 23 ? (255 * 40) / (40 + i * 2) - 23 : 0);
  for (int i = 0; i < 12; i++) {
    const int v = 200 - i * 20;
    SPK[i] = (uint8_t)(v < 0 ? 0 : v);
  }
  for (int dy = -14; dy <= 14; dy++) {
    for (int dx = -14; dx <= 14; dx++) {
      const int d2 = dx * dx + dy * dy;
      const int ax = dx < 0 ? -dx : dx;
      const int ay = dy < 0 ? -dy : dy;
      int c = d2 < 100 ? (int)CORE[d2] : 0;
      if (ay == 0 && ax < 12) c += SPK[ax];
      if (ax == 0 && ay < 12) c += SPK[ay];
      SPC[(dy + 14) * 29 + dx + 14] = (uint16_t)c;
      SPW[(dy + 14) * 29 + dx + 14] = d2 < 200 ? WIDE[d2] : 0;
    }
  }
  {
    uint32_t sr = 0x51ed27u;
    auto srnd = [&sr]() -> uint32_t {
      sr ^= sr << 13;
      sr ^= sr >> 17;
      sr ^= sr << 5;
      return sr;
    };
    auto put = [](int px, int py, int v, int g, int c) {
      if (px < 0 || px >= W || py < 0 || py >= H) return;
      const int i = py * W + px;
      if (v > SBR[i]) {
        SBR[i] = (uint8_t)v;
        SGC[i] = (uint8_t)(g | (c << 4));
      }
    };
    for (int n = 0; n < NST; n++) {
      const int x = (int)(srnd() % (uint32_t)W);
      const int y = (int)(srnd() % (uint32_t)H);
      const int g = n & 15;
      const int c = (int)((srnd() >> 8) % 3u);
      const bool big = n < 7;
      const int br = big ? 255 : 60 + (int)(srnd() % 150u);
      put(x, y, br, g, c);
      if (big) {
        put(x - 1, y, 110, g, c);
        put(x + 1, y, 110, g, c);
        put(x, y - 1, 110, g, c);
        put(x, y + 1, 110, g, c);
        put(x - 2, y, 44, g, c);
        put(x + 2, y, 44, g, c);
        put(x, y - 2, 44, g, c);
        put(x, y + 2, 44, g, c);
      }
    }
  }
  for (int x = 0; x < W; x++) {
    const int ux = x * 16 - 24;
    const int gx = ux >> 6;
    HX0[x] = gx < 0 ? 0 : gx;
    HX1[x] = gx + 1 > 15 ? 15 : gx + 1;
    HXF[x] = (ux & 63) >> 2;
  }
  tabled = true;
}

static bool built = false;
static bool first = true;
static int fr = 0;
static int kThr = 0, kKc = 0, kPhi = 0, kEg = 0, kDH = 0, kGL = 0;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int flS = 0, amS = 2048, clS = 0, biS = 61;
static uint32_t nextEv = 0u;
static int ei = 0, evK = 0, lastTip = 0;
static int32_t evT[NEV];
static int evP[NEV];

void setup() {
  if (!HH) HH = (uint16_t*)PFMem::alloc((size_t)NPX * 2);
  if (!ZB) ZB = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!TX) TX = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!NF) NF = (uint8_t*)PFMem::alloc((size_t)64 * 256);
  if (!NS) NS = (uint8_t*)PFMem::alloc((size_t)64 * 64);
  if (!SBR) SBR = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!SGC) SGC = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!V) V = (int16_t*)PFMem::alloc((size_t)NPX * 2);
  if (!Ob) Ob = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!LIT) LIT = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!HA) HA = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!EV) EV = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!DCP) DCP = (uint32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!HH || !ZB || !TX || !NF || !NS || !SBR || !SGC || !V || !Ob || !LIT || !HA || !EV || !DCP) return;
  buildTables();
  if (!tabled) return;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  for (int i = 0; i < NEV; i++) {
    evT[i] = (int32_t)(tms - 400000u);
    evP[i] = 0;
  }
  first = true;
  fr = 0;
  tr = 0u;
  flS = 0;
  amS = 2048;
  clS = 0;
  biS = 61;
  nextEv = 0u;
  ei = 0;
  evK = 0;
  lastTip = 0;
  built = true;
}

static void fire(uint32_t t) {
  const int e = ei;
  ei = e + 1 == NEV ? 0 : e + 1;
  int tip = (int)(hashv(evK, 77, seedv) % (uint32_t)NTIP);
  if (tip == lastTip) tip = (tip + 3) % NTIP;
  lastTip = tip;
  evT[e] = (int32_t)t;
  evP[e] = tip;
  evK++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fluxK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &aimK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &clumpK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &birthK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !HH) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int tfl = PFMath::ifloor(fluxK * 1024.0f);
  const int tam = PFMath::ifloor(aimK * 1024.0f);
  const int tcl = PFMath::ifloor(clumpK * 1024.0f);
  const int tbi = PFMath::ifloor(birthK * 1024.0f);
  if (first) {
    first = false;
    flS = tfl;
    amS = tam;
    clS = tcl;
    biS = tbi;
    nextEv = t + 2500u;
    fire(t - 9000u);
    fire(t - 2600u);
  } else {
    const int a = ms > 256 ? 256 : ms;
    flS += ((tfl - flS) * a) >> 10;
    amS += ((tam - amS) * a) >> 10;
    clS += ((tcl - clS) * a) >> 10;
    biS += ((tbi - biS) * a) >> 10;
  }
  if ((int32_t)(t - nextEv) >= 0) {
    fire(t);
    const int q = 1024 - biS;
    const int base = 6000 + ((q * q) >> 10) * 60;
    const int jit = (int)(hashv(evK, 5, seedv) & 1023u);
    nextEv = t + (uint32_t)((base * (614 + (jit >> 1))) >> 10);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !HH) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  const int fl = flS;
  const int cl = clS;
  const int frn = fr;
  const bool full = frn == 0;
  // where the stars are, as a turn of 1024
  const int phi = (((amS - 2048) * 62) >> 10) - 41;
  const int sph = SIN[phi & 1023] >> 6;
  const int cph = SIN[(phi + 256) & 1023] >> 6;
  const int m8 = (sph * 256) / cph;
  const int thr = 132 + ((fl * 30) >> 10);
  const int kc = 110 + ((cl * 110) >> 10);
  const int kg = 150 + ((cl * 150) >> 10);
  const int kz = 250 + ((cl * 150) >> 10);
  const int hg = 256 + ((biS * 160) >> 10);
  const int slope = 40;
  const int eg = 330 + ((fl * 90) >> 10);
  const int es = 170;
  const int dH = 218 + ((fl * 16) >> 10);
  const int gL = 230 + ((fl * 50) >> 10);
  // The shape of the dust, its lit rims and the gas leaving them change only when a knob moves.
  if (full || thr != kThr || kc != kKc || phi != kPhi || eg != kEg || dH != kDH || gL != kGL) {
    kThr = thr;
    kKc = kc;
    kPhi = phi;
    kEg = eg;
    kDH = dH;
    kGL = gL;
    // one LED and three LEDs toward the stars: the silhouette's burning edge and the slope's shading
    const int dxk = (sph + 128) >> 8;
    const int dyk = -((cph + 128) >> 8);
    const int dx2 = (sph * 3 + 128) >> 8;
    const int dy2 = -((cph * 3 + 128) >> 8);
    for (int x = 0; x < W; x++) {
      const int u = x + dxk;
      XN[x] = u < 0 ? 0 : u > W - 1 ? W - 1 : u;
      const int xs = x * 256 - m8;
      int xi = xs >> 8;
      int xf = xs & 255;
      if (xi < 0) {
        xi = 0;
        xf = 0;
      }
      if (xi >= W - 1) {
        xi = W - 1;
        xf = 0;
      }
      X0[x] = xi;
      X1[x] = xi + 1 > W - 1 ? W - 1 : xi + 1;
      XF[x] = xf;
    }
    // relief and silhouette
    for (int i = 0; i < NPX; i++) {
      const int v = (int)HH[i] + (((TX[i] - 128) * kc) >> 8);
      V[i] = (int16_t)v;
      const int o = ((v - thr) * slope) >> 4;
      Ob[i] = (uint8_t)(o < 0 ? 0 : o > 255 ? 255 : o);
    }
    // light on the faces turned to the stars
    for (int y = 0; y < H; y++) {
      const int yn = y + dyk;
      const int y2 = y + dy2;
      for (int x = 0; x < W; x++) {
        const int i = y * W + x;
        const int o1 = yn >= 0 ? (int)Ob[yn * W + XN[x]] : 0;
        int u2 = x + dx2;
        u2 = u2 < 0 ? 0 : u2 > W - 1 ? W - 1 : u2;
        const int vn2 = y2 >= 0 ? (int)V[y2 * W + u2] : 0;
        const int ed = (int)Ob[i] - o1;
        int sh = (((int)V[i] - vn2) * es) >> 10;
        sh = sh < 0 ? 0 : sh > 140 ? 140 : sh;
        const int l = ed > 0 ? ((ed * eg) >> 8) + sh : sh;
        LIT[i] = (uint8_t)(l > 255 ? 255 : l);
      }
    }
    // gas leaving the rims, row by row from the foot up the way the stars lie
    for (int x = 0; x < W; x++) GP[x] = 0;
    for (int y = H - 1; y >= 0; y--) {
      for (int x = 0; x < W; x++) {
        const int i = y * W + x;
        const int o = Ob[i];
        int h = 0;
        if (o < 200) {
          const int src = (GP[X0[x]] * (256 - XF[x]) + GP[X1[x]] * XF[x]) >> 8;
          h = (src * dH) >> 8;
          h = (h * (255 - o)) >> 8;
        }
        HA[i] = (uint8_t)h;
        const int g = h + ((LIT[i] * gL) >> 8);
        GC[x] = g > 255 ? 255 : g;
      }
      for (int x = 0; x < W; x++) GP[x] = GC[x];
    }
  }
  // events: a ring and the star at its heart; a tip also shines on its own when Birth is high.
  // A quarter of the rows are drawn each frame.
  const int ep = frn & 3;
  const int estep = full ? 1 : 4;
  for (int j = 0; j < NTIP; j++) {
    const int lvl = biS + 1024 - j * 220;
    int b = lvl <= 0 ? 0 : lvl >> 3;
    b = b > 110 ? 110 : b;
    TSB[j] = (b * (216 + ((SIN[(phase(t, 23 + j * 7) + j * 128) & 1023] * 40) >> 14))) >> 8;
  }
  for (int y = full ? 0 : ep; y < H; y += estep) {
    uint8_t* row = EV + y * W;
    for (int x = 0; x < W; x++) row[x] = 0;
  }
  for (int e = 0; e < NEV; e++) {
    const int age = (int32_t)(t - (uint32_t)evT[e]);
    if (age < 0 || age > 110000) continue;
    const int tp = evP[e];
    const int cx = TIPX[tp];
    const int cy = TIPY[tp];
    if (age < 16000) {
      const int r = (age * 21) >> 13;
      const int q = ((16000 - age) * 256) / 16000;
      const int amp = (q * q) >> 8;
      const int wd = 3 + (r >> 3);
      const int reach = r + wd + 1;
      const int inv = (65536 * 4) / (2 * r + 2);
      const int wm = 1920 / wd;
      const int lim = 2 * r * wd + wd * wd;
      const int ya = cy - reach < 0 ? 0 : cy - reach;
      const int yb = cy + reach > H - 1 ? H - 1 : cy + reach;
      const int xa = cx - reach < 0 ? 0 : cx - reach;
      const int xb = cx + reach > W - 1 ? W - 1 : cx + reach;
      for (int y = full ? ya : ya + ((ep - ya) & 3); y <= yb; y += estep) {
        const int dy = y - cy;
        for (int x = xa; x <= xb; x++) {
          const int dx = x - cx;
          const int dd = dx * dx + dy * dy - r * r;
          if (dd > lim || dd < -lim) continue;
          int off = (dd * inv) >> 16;
          if (off < 0) off = -off;
          const int idx = (off * wm) >> 8;
          if (idx > 31) continue;
          const int i = y * W + x;
          const int a = ((int)RP[idx] * amp) >> 8;
          const int s = (int)EV[i] + (a >> 1);
          EV[i] = (uint8_t)(s > 255 ? 255 : s);
        }
      }
    }
    // the star flares for a moment, settles, then fades over a minute and a half
    int sb;
    if (age < 350) sb = (age * 255) / 350;
    else if (age < 3000) sb = 255 - (((age - 350) * 120) / 2650);
    else if (age < 20000) sb = 135 - (((age - 3000) * 35) / 17000);
    else if (age < 110000) sb = 100 - (((age - 20000) * 100) / 90000);
    else sb = 0;
    if (sb > TSB[tp]) TSB[tp] = sb;
  }
  for (int j = 0; j < NTIP; j++) {
    const int sb = TSB[j];
    if (sb <= 0) continue;
    const int cx = TIPX[j];
    const int cy = TIPY[j];
    const int ya = cy - 14 < 0 ? 0 : cy - 14;
    const int yb = cy + 14 > H - 1 ? H - 1 : cy + 14;
    const int xa = cx - 14 < 0 ? 0 : cx - 14;
    const int xb = cx + 14 > W - 1 ? W - 1 : cx + 14;
    for (int y = full ? ya : ya + ((ep - ya) & 3); y <= yb; y += estep) {
      const int dy = y - cy;
      const int kr = (dy + 14) * 29 + 14 - cx;
      for (int x = xa; x <= xb; x++) {
        const int kk = kr + x;
        const int c = (((int)SPC[kk] * sb) >> 8) + (((int)SPW[kk] * sb) >> 9);
        if (c == 0) continue;
        const int i = y * W + x;
        const int s = (int)EV[i] + c;
        EV[i] = (uint8_t)(s > 255 ? 255 : s);
      }
    }
  }
  // haze, a 16 by 32 grid of lumps moving toward the stars, and the colour the dust and the sky take from it:
  // the grid is made every eighth frame and an eighth of the rows are coloured from it each frame
  const int hp = frn & 7;
  if (full || hp == 0) {
    const int ha = (int)(((t * 211u) >> 10) & 0xffffu);
    const int du = (ha * sph) >> 8;
    const int dv = (ha * cph) >> 8;
    const int hb = (int)(((t * 123u) >> 10) & 0xffffu);
    const int eu = (hb * sph) >> 8;
    const int ev = (hb * cph) >> 8;
    for (int gy = 0; gy < 32; gy++) {
      for (int gx = 0; gx < 16; gx++) {
        const int px = gx * 1024 + 512;
        const int py = gy * 1024 + 512;
        const int n1 = NS[((((py + dv) >> 8) & 63) << 6) + (((px - du) >> 8) & 63)];
        const int n2 = NS[(((((py + ev) >> 8) + 37) & 63) << 6) + ((((px - eu) >> 8) + 23) & 63)];
        const int hzv = 128 + ((((int)HZT[(n1 * 5 + n2 * 3) >> 3] - 128) * kz) >> 8);
        HZC[gy * 16 + gx] = hzv < 0 ? 0 : hzv > 255 ? 255 : hzv;
      }
    }
    for (int gy = 0; gy < 32; gy++) {
      for (int x = 0; x < W; x++) {
        const int a0 = HZC[gy * 16 + HX0[x]];
        HGR[gy * W + x] = a0 + (((HZC[gy * 16 + HX1[x]] - a0) * HXF[x]) >> 4);
      }
    }
  }
  for (int y = full ? 0 : hp; y < H; y += full ? 1 : 8) {
    const int uy = y * 16 - 24;
    const int gy = uy >> 6;
    const int fy = (uy & 63) >> 2;
    const int g0 = (gy < 0 ? 0 : gy) * W;
    const int g1 = (gy + 1 > 31 ? 31 : gy + 1) * W;
    const int vg = VG[y];
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int hz = (HGR[g0 + x] * (16 - fy) + HGR[g1 + x] * fy) >> 4;
      int bgi = (((hz * vg) >> 8) * hg) >> 8;
      bgi += (bgi * bgi) >> 10;
      bgi = bgi > 200 ? 200 + ((bgi - 200) >> 2) : bgi;
      bgi = bgi > 255 ? 255 : bgi;
      int di = 70 + (((TX[i] - 128) * kg) >> 8) + (hz >> 3) + (((int)V[i] - 100) >> 4);
      di = di < 0 ? 0 : di > 255 ? 255 : di;
      const int fz = FZ[ZB[i]];
      const int dr = (DU[0][di] * (256 - fz) + BG[0][bgi] * fz) >> 8;
      const int dg = (DU[1][di] * (256 - fz) + BG[1][bgi] * fz) >> 8;
      const int db = (DU[2][di] * (256 - fz) + BG[2][bgi] * fz) >> 8;
      DCP[i] = (uint32_t)bgi | ((uint32_t)dr << 8) | ((uint32_t)dg << 16) | ((uint32_t)db << 24);
    }
  }
  for (int g = 0; g < 16; g++) TWK[g] = 150 + ((SIN[(phase(t, 14 + g * 2) + g * 64) & 1023] * 105) >> 14);
  const int vt1 = (int)(((t * 367u) >> 10) & 0xffffu);
  const int vt2 = (int)(((t * 211u) >> 10) & 0xffffu);
  const int flick = 256 + ((SIN[phase(t, 29)] * 26) >> 14) + ((SIN[phase(t, 71)] * 18) >> 14);
  const int lg = ((200 + ((SIN[phase(t, 41)] * 30) >> 14)) * flick) >> 8;
  for (int y = 0; y < H; y++) {
    const int a8 = -y * cph;
    const int p8 = y * sph;
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int o = Ob[i];
      const uint32_t dc = DCP[i];
      int r, g, b;
      if (o == 255) {
        r = (int)(((dc >> 8) & 255u) * 255u) >> 8;
        g = (int)(((dc >> 16) & 255u) * 255u) >> 8;
        b = (int)((dc >> 24) * 255u) >> 8;
      } else {
        const int bgi = (int)(dc & 255u);
        const uint32_t bp = BGP[bgi];
        r = (int)(bp & 255u);
        g = (int)((bp >> 8) & 255u);
        b = (int)(bp >> 16);
        const int ha = HA[i];
        if (ha != 0) {
          const int xa = a8 + x * sph;
          const int xp = p8 + x * cph;
          const int f1 = NF[((((xa - vt1) >> 8) & 255) << 6) + ((xp >> 8) & 63)];
          const int f2 = NF[((((xa - vt2) >> 8) & 255) << 6) + (((xp >> 8) + 21) & 63)];
          int hv = (ha * FT[(f1 + f2) >> 1]) >> 7;
          hv = hv > 180 ? 180 + ((hv - 180) >> 2) : hv;
          hv = hv > 255 ? 255 : hv;
          if (hv != 0) {
            const int k = 255 - o;
            const uint32_t hp2 = HLP[hv];
            r += (int)((hp2 & 255u) * (uint32_t)k) >> 8;
            g += (int)(((hp2 >> 8) & 255u) * (uint32_t)k) >> 8;
            b += (int)((hp2 >> 16) * (uint32_t)k) >> 8;
          }
        }
        if (o != 0) {
          const int k = 255 - o;
          r = ((r * k) >> 8) + ((int)(((dc >> 8) & 255u) * (uint32_t)o) >> 8);
          g = ((g * k) >> 8) + ((int)(((dc >> 16) & 255u) * (uint32_t)o) >> 8);
          b = ((b * k) >> 8) + ((int)((dc >> 24) * (uint32_t)o) >> 8);
        }
        const int sb = SBR[i];
        if (sb != 0 && o < 200) {
          const int* sc = STC[SGC[i] >> 4];
          const int w = (((sb * TWK[SGC[i] & 15]) >> 8) * (255 - o)) >> 8;
          r += (sc[0] * w) >> 8;
          g += (sc[1] * w) >> 8;
          b += (sc[2] * w) >> 8;
        }
      }
      const int lt = LIT[i];
      if (lt != 0) {
        int le = (lt * (150 + (TX[i] >> 1)) * lg) >> 16;
        le = le > 255 ? 255 : le;
        const uint32_t rp = RMP[le];
        r += (int)(rp & 255u);
        g += (int)((rp >> 8) & 255u);
        b += (int)(rp >> 16);
      }
      const int evv = EV[i];
      if (evv != 0) {
        const uint32_t ep2 = EVP[evv];
        r += (int)(ep2 & 255u);
        g += (int)((ep2 >> 8) & 255u);
        b += (int)(ep2 >> 16);
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  fr = frn + 1;
  PFCanvas::present();
}
}  // namespace EaglePillars
