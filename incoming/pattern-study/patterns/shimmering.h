// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Shimmering
// Author:  patternflow-lab
// Lineage: the defensive shimmering of the giant honeybee Apis dorsata against hornets, described by Kastberger and others (2008); each bee is a cell of an excitable medium that rises when its neighbours rise and then rests; original, pattern round 534
// Twin:    incoming/pattern-study/patterns/shimmering.js (the JavaScript is the source of truth)
//
// The device's copy of Shimmering, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer and nothing is allocated after setup(). setup()
// lays out the bees, finds each one's nearest twelve, and builds six per-LED
// tables (which bee covers the LED, where on its body, what lies under it,
// the light, the light on the bee, and what shows where no bee does), about
// 72 KB of the 111 KB it takes once with PFMem. Each LED then costs three or
// four table reads, its colour read from a table by the bee's step of the
// lift, and four multiplies. The leaf light and the five sunflecks are worked
// out once for each pair of rows at every fourth LED. A 10 ms step walks the
// bees three times, and a risen bee pushes its neighbours once.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Shimmering {
const char* NAME = "Shimmering";
const char* const KNOB_LABELS[4] = {"Nerve", "Hornets", "Reach", "Cover"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t STEP = 10;
constexpr int NBMAX = 1100;
constexpr int NN = 12;
constexpr int32_t CY = 12;
constexpr int32_t CH = 112;
constexpr int32_t CW = 31;
constexpr int GX = 8;
constexpr int GY = 16;
constexpr int32_t PH_ACT = 40;
constexpr int32_t PH_END = 112;
constexpr int32_t FIRE = 4;
constexpr int NHMAX = 4;

// knobs, opening where the Lab opens them
float nerveK = 0.0f;
float hornetsK = 2.0f;
float reachK = 0.0f;
float coverK = 0.06f;

static int16_t SIN[1024];
static int32_t LIFT[PH_END + 1];
static int16_t COL[(PH_ACT + 1) * 11 * 3];
static int8_t BR[W];
static uint8_t WAX[24];
static bool tabled = false;

static const int8_t CDX[11] = {0, -1, 0, 1, -1, 0, 1, -1, 0, 1, 0};
static const int8_t CDY[11] = {-2, -1, -1, -1, 0, 0, 0, 1, 1, 1, 2};
static const int16_t REST[11][3] = {
    {50, 32, 14}, {92, 60, 24}, {106, 70, 28}, {92, 60, 24}, {134, 92, 32}, {124, 94, 50},
    {134, 92, 32}, {98, 64, 22}, {106, 70, 24}, {98, 64, 22}, {120, 82, 28},
};
static const int16_t RAISE[11][3] = {
    {236, 184, 92}, {250, 204, 108}, {255, 228, 148}, {250, 204, 108}, {255, 226, 150}, {255, 222, 136},
    {255, 226, 150}, {64, 42, 16},   {58, 38, 14},    {64, 42, 16},    {58, 38, 14},
};
static const int8_t HBODY[] = {
    -4, 0, 3, -3, 0, 2, -2, 0, 3, -1, 0, 2, 0, 0, 1, 1, 0, 1, 2, 0, 0, 3, 0, 0,
    -3, 1, 2, -2, 1, 3, -1, 1, 2, 0, 1, 1, 1, 1, 1, 2, 1, 0,
};
static const int8_t HWA[] = {-3, -1, -2, -1, -1, -1, 0, -1, -2, -2, -1, -2, -3, 2, -2, 2, -1, 2, 0, 2, -2, 3, -1, 3};
static const int8_t HWB[] = {-2, -1, -1, -1, 0, -1, -2, 2, -1, 2, 0, 2};
static const int16_t HCOL[4][3] = {
    {255, 196, 52}, {16, 9, 3}, {255, 138, 24}, {12, 6, 2},
};

static int32_t isqrt(int32_t n) {
  int32_t x = 0;
  int32_t b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= x + b) {
      n -= x + b;
      x = (x >> 1) + b;
    } else
      x >>= 1;
    b >>= 2;
  }
  return x;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int p = 0; p <= PH_END; p++) LIFT[p] = 0;
  for (int32_t p = 1; p <= PH_ACT; p++) {
    if (p <= 5)
      LIFT[p] = (p * 256) / 5;
    else if (p <= 16)
      LIFT[p] = 256;
    else {
      const int32_t u = PH_ACT + 1 - p;
      LIFT[p] = (u * u * 111) >> 8;
    }
  }
  for (int p = 0; p <= PH_ACT; p++)
    for (int c = 0; c < 11; c++)
      for (int ch = 0; ch < 3; ch++)
        COL[(p * 11 + c) * 3 + ch] = (int16_t)(REST[c][ch] + (((RAISE[c][ch] - REST[c][ch]) * LIFT[p]) >> 8));
  for (int x = 0; x < W; x++) BR[x] = (int8_t)(9 - ((x * 3) >> 6) + (((x - 20) * (x - 20)) >> 9));
  static const char* rows[6] = {"#...", "#...", "####", "..#.", "..#.", "####"};
  for (int y = 0; y < 6; y++)
    for (int x = 0; x < 4; x++) WAX[y * 4 + x] = rows[y][x] == '#' ? 1 : 0;
  tabled = true;
}

static uint32_t rs = 1;
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rin(int32_t a, int32_t b) { return a + (int32_t)(rnd() % (uint32_t)(b - a + 1)); }

static int32_t halfWidth(int32_t y) {
  const int32_t u = y - CY;
  if (u < 0 || u >= CH) return 0;
  return (isqrt((CH * CH - u * u) << 16) * CW) / CH;
}

// the state
static bool built = false;
static bool first = true;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int32_t nb = 0;
static int16_t bx[NBMAX], by[NBMAX];
static uint8_t rank[NBMAX];
static int16_t tj[NBMAX], vb[NBMAX], ph[NBMAX], vis[NBMAX];
static uint8_t nnb[NBMAX];
static int16_t cstart[GX * GY + 1];
static int16_t clist[NBMAX];
static int32_t bgr[H * 3];
// the big ones, taken once in setup()
static int32_t* fat = nullptr;
static int32_t* stim = nullptr;
static int32_t* gone = nullptr;
static int16_t* nbr = nullptr;
static int16_t* own = nullptr;
static uint8_t* cel = nullptr;
static uint8_t* kind = nullptr;
static uint8_t* lt = nullptr;
static uint8_t* bas = nullptr;
static uint8_t* lv = nullptr;
// hornets
static int32_t hs[NHMAX], ht[NHMAX], hx[NHMAX], hy[NHMAX], hz[NHMAX], hvx[NHMAX], hvy[NHMAX];
static int32_t hax[NHMAX], hay[NHMAX], hzt[NHMAX], hph[NHMAX], hcar[NHMAX];
static int32_t p1 = 0, p2 = 0;
static int32_t q[10];
static int32_t bird = 0, bon = 0, bxq = 0, byq = 0, bvx = 0, bvy = 0;

static void build() {
  int32_t n = 0;
  for (int32_t j = 0; j < 38; j++) {
    const int32_t y0 = CY + 1 + 3 * j;
    for (int32_t i = 0; i < 22; i++) {
      int32_t x = 1 + 3 * i + ((j & 1) ? 2 : 0);
      int32_t y = y0;
      const uint32_t r = rnd();
      if ((r & 3u) == 0u)
        x += 1;
      else if ((r & 3u) == 1u)
        x -= 1;
      if (((r >> 2) & 7u) == 0u) y += 1;
      if (x < 0 || x >= W || y >= H) continue;
      const int32_t hw = halfWidth(y);
      int32_t xa = (x << 8) + 128 - 32 * 256;
      if (xa < 0) xa = -xa;
      const int32_t off = xa - hw;
      if (off > 5 * 256 || (hw == 0 && y < CY + CH)) continue;
      if (y >= CY + CH + 3) continue;
      int32_t rk;
      if (off <= 0 && y < CY + CH)
        rk = (int32_t)(rnd() % 150u);
      else {
        const int32_t o = off > 0 ? off : 0;
        rk = 150 + ((o * 80) >> 10) + (int32_t)(rnd() % 24u);
        if (rk > 255) rk = 255;
        if (rk < 150) rk = 150;
      }
      bx[n] = (int16_t)x;
      by[n] = (int16_t)y;
      rank[n] = (uint8_t)rk;
      tj[n] = (int16_t)(rnd() % 112u);
      vb[n] = (int16_t)(212 + (int32_t)(rnd() % 45u));
      n++;
      if (n >= NBMAX) break;
    }
    if (n >= NBMAX) break;
  }
  nb = n;
  static int16_t cnt[GX * GY];
  static int16_t fill[GX * GY];
  for (int c = 0; c < GX * GY; c++) {
    cnt[c] = 0;
    fill[c] = 0;
  }
  for (int32_t b = 0; b < n; b++) cnt[(by[b] >> 3) * GX + (bx[b] >> 3)]++;
  cstart[0] = 0;
  for (int c = 0; c < GX * GY; c++) cstart[c + 1] = (int16_t)(cstart[c] + cnt[c]);
  for (int32_t b = 0; b < n; b++) {
    const int c = (by[b] >> 3) * GX + (bx[b] >> 3);
    clist[cstart[c] + fill[c]] = (int16_t)b;
    fill[c]++;
  }
  int32_t dd[NN];
  for (int32_t b = 0; b < n; b++) {
    int k = 0;
    const int cx = bx[b] >> 3;
    const int cy = by[b] >> 3;
    for (int gy = cy - 1; gy <= cy + 1; gy++) {
      if (gy < 0 || gy >= GY) continue;
      for (int gx = cx - 1; gx <= cx + 1; gx++) {
        if (gx < 0 || gx >= GX) continue;
        const int c = gy * GX + gx;
        for (int q = cstart[c]; q < cstart[c + 1]; q++) {
          const int o = clist[q];
          if (o == b) continue;
          const int32_t dx = bx[o] - bx[b];
          const int32_t dy = by[o] - by[b];
          const int32_t d = dx * dx + dy * dy;
          if (d > 49) continue;
          if (k == NN && d >= dd[NN - 1]) continue;
          int at = k < NN ? k : NN - 1;
          while (at > 0 && dd[at - 1] > d) {
            dd[at] = dd[at - 1];
            nbr[b * NN + at] = nbr[b * NN + at - 1];
            at--;
          }
          dd[at] = d;
          nbr[b * NN + at] = (int16_t)o;
          if (k < NN) k++;
        }
      }
    }
    nnb[b] = (uint8_t)k;
  }
  for (int i = 0; i < W * H; i++) {
    own[i] = -1;
    cel[i] = 0;
  }
  for (int32_t b = 0; b < n; b++) {
    for (int c = 0; c < 11; c++) {
      const int x = bx[b] + CDX[c];
      const int y = by[b] + CDY[c];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      own[y * W + x] = (int16_t)b;
      cel[y * W + x] = (uint8_t)c;
    }
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t hw = halfWidth(y);
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t xq = (x << 8) + 128 - 32 * 256;
      const int32_t xa = xq < 0 ? -xq : xq;
      const int32_t bry = BR[x];
      uint8_t k = 0;
      if (y >= bry - 2 && y <= bry + 2)
        k = 2;
      else if (hw > 0 && xa < hw)
        k = 1;
      kind[i] = k;
      int32_t rim;
      if (hw > 256) {
        const int32_t r = (xa << 8) / hw;
        rim = r > 256 ? 256 : r;
      } else
        rim = 256;
      int32_t l = 250 - ((x * 40) >> 6) - (((y - CY) * 50) >> 7) - ((rim * rim * 70) >> 16);
      if (l < 90) l = 90;
      if (l > 255) l = 255;
      lt[i] = (uint8_t)l;
    }
    const int32_t t = (y * 256) / H;
    bgr[3 * y] = 22 - ((t * 10) >> 8);
    bgr[3 * y + 1] = 60 - ((t * 22) >> 8);
    bgr[3 * y + 2] = 62 - ((t * 18) >> 8);
  }
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      const uint8_t k = kind[i];
      int32_t r, g, b;
      if (k == 2) {
        const int32_t d = y - BR[x];
        const int32_t t = ((x * 5 + y * 3) % 7) == 0 ? 20 : 0;
        const int32_t v = (d == -2 ? 118 : 84 - d * 14) - t;
        r = (v * 92) >> 7;
        g = (v * 64) >> 7;
        b = (v * 42) >> 7;
      } else if (k == 1) {
        const uint8_t w = WAX[(y % 6) * 4 + (x & 3)];
        const bool cap = (((x >> 2) * 7 + (y / 3) * 13) % 5) == 0;
        r = w ? 150 : cap ? 178 : 70;
        g = w ? 116 : cap ? 140 : 46;
        b = w ? 50 : cap ? 64 : 18;
      } else {
        r = bgr[3 * y];
        g = bgr[3 * y + 1];
        b = bgr[3 * y + 2];
      }
      bas[3 * i] = (uint8_t)r;
      bas[3 * i + 1] = (uint8_t)g;
      bas[3 * i + 2] = (uint8_t)b;
      lv[i] = (uint8_t)(own[i] >= 0 ? (lt[i] * vb[own[i]]) >> 8 : lt[i]);
      if (k == 2) own[i] = -1;
    }
  }
}

static void hornetPatrol(int h) {
  hs[h] = 1;
  ht[h] = rin(400, 1200);
  hax[h] = rin(6, 58) << 8;
  hay[h] = rin(22, 104) << 8;
  hzt[h] = rin(100, 200);
}

static void hornetEnter(int h) {
  const uint32_t left = rnd() & 1u;
  hx[h] = left ? -6 * 256 : (W + 6) << 8;
  hy[h] = rin(24, 100) << 8;
  hz[h] = 200;
  hvx[h] = 0;
  hvy[h] = 0;
  hcar[h] = 0;
  hornetPatrol(h);
}

void setup() {
  if (!tabled) tables();
  built = false;
  first = true;
  tr = 0;
  acc = 0;
  k1s = k2s = k3s = k4s = 0;
  if (!fat) fat = (int32_t*)PFMem::alloc(NBMAX * sizeof(int32_t));
  if (!stim) stim = (int32_t*)PFMem::alloc(NBMAX * sizeof(int32_t));
  if (!gone) gone = (int32_t*)PFMem::alloc(NBMAX * sizeof(int32_t));
  if (!nbr) nbr = (int16_t*)PFMem::alloc(NBMAX * NN * sizeof(int16_t));
  if (!own) own = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (!cel) cel = (uint8_t*)PFMem::alloc(W * H);
  if (!kind) kind = (uint8_t*)PFMem::alloc(W * H);
  if (!lt) lt = (uint8_t*)PFMem::alloc(W * H);
  if (!bas) bas = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!lv) lv = (uint8_t*)PFMem::alloc(W * H);
  if (!fat || !stim || !gone || !nbr || !own || !cel || !kind || !lt) return;
  for (int b = 0; b < NBMAX; b++) {
    bx[b] = by[b] = 0;
    rank[b] = 0;
    tj[b] = vb[b] = ph[b] = 0;
    nnb[b] = 0;
    fat[b] = stim[b] = gone[b] = 0;
  }
  for (int i = 0; i < NBMAX * NN; i++) nbr[i] = 0;
  for (int h = 0; h < NHMAX; h++) {
    hs[h] = ht[h] = hx[h] = hy[h] = hz[h] = hvx[h] = hvy[h] = 0;
    hax[h] = hay[h] = hzt[h] = hph[h] = hcar[h] = 0;
  }
  bird = bon = bxq = byq = bvx = bvy = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  build();
  for (int h = 0; h < NHMAX; h++) {
    hornetEnter(h);
    hph[h] = (int32_t)(rnd() & 1023u);
  }
  hx[0] = 40 << 8;
  hy[0] = 54 << 8;
  hz[0] = 76;
  hs[0] = 2;
  hax[0] = 34 << 8;
  hay[0] = 58 << 8;
  hx[1] = 14 << 8;
  hy[1] = 92 << 8;
  hz[1] = 150;
  hzt[1] = 64;
  hax[1] = 20 << 8;
  hay[1] = 94 << 8;
  ht[1] = 320;
  for (int h = 2; h < 4; h++) {
    hx[h] = (h == 2 ? 50 : 12) << 8;
    hy[h] = (h == 2 ? 30 : 60) << 8;
    hax[h] = hx[h];
    hay[h] = hy[h];
    hz[h] = 90;
    hzt[h] = 70;
    ht[h] = 300;
  }
  bird = rin(3000, 7000);
  p1 = (int32_t)(rnd() & 0xffffu);
  p2 = (int32_t)(rnd() & 0xffffu);
  for (int k = 0; k < 10; k++) q[k] = (int32_t)(rnd() & 0xffffu);
  built = true;
}

static int nearestBee(int32_t px, int32_t py, int32_t r, int32_t cthr) {
  const int32_t x = px >> 8;
  const int32_t y = py >> 8;
  int best = -1;
  int32_t bd = r * r + 1;
  for (int32_t gy = (y >> 3) - 1; gy <= (y >> 3) + 1; gy++) {
    if (gy < 0 || gy >= GY) continue;
    for (int32_t gx = (x >> 3) - 1; gx <= (x >> 3) + 1; gx++) {
      if (gx < 0 || gx >= GX) continue;
      const int c = gy * GX + gx;
      for (int q = cstart[c]; q < cstart[c + 1]; q++) {
        const int o = clist[q];
        if (gone[o] || rank[o] >= cthr) continue;
        const int32_t dx = bx[o] - x;
        const int32_t dy = by[o] - y;
        const int32_t d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
    }
  }
  return best;
}

static void hornetStep(int h, int32_t nh, int32_t cthr, int32_t sight) {
  const int32_t s = hs[h];
  if (s == 0) {
    if (h < nh && --ht[h] <= 0) hornetEnter(h);
    return;
  }
  if (h >= nh && s != 4) {
    hs[h] = 4;
    hcar[h] = 0;
  }
  hph[h] = (hph[h] + 37) & 1023;
  int32_t ax = 0;
  int32_t ay = 0;
  if (s == 1) {
    ax = (hax[h] - hx[h]) >> 9;
    ay = (hay[h] - hy[h]) >> 9;
    hz[h] += (hzt[h] - hz[h]) >> 4;
    if ((rnd() & 63u) == 0u) {
      hvx[h] += (int32_t)(rnd() % 161u) - 80;
      hvy[h] += (int32_t)(rnd() % 121u) - 60;
    }
    if (--ht[h] <= 0) {
      const int b = nearestBee(hx[h], hy[h], 14, cthr);
      if (b >= 0) {
        hs[h] = 2;
        hax[h] = (bx[b] << 8) + 128;
        hay[h] = (by[b] << 8) + 128;
      } else
        hornetPatrol(h);
    }
  } else if (s == 2) {
    ax = (hax[h] - hx[h]) >> 7;
    ay = (hay[h] - hy[h]) >> 7;
    hz[h] -= 2;
    const int b = nearestBee(hx[h], hy[h], 3, cthr);
    if (b >= 0 && ph[b] > 0 && LIFT[ph[b]] > 120 && hz[h] < 90) {
      hs[h] = 3;
      hvx[h] += (int32_t)(rnd() % 241u) - 120;
      hvy[h] -= (int32_t)(rnd() % 60u);
    } else if (hz[h] <= 10) {
      if (b >= 0 && (ph[b] > PH_ACT || (ph[b] == 0 && (rnd() & 3u) == 0u))) {
        gone[b] = rin(500, 1400);
        ph[b] = 0;
        hcar[h] = 1;
        hs[h] = 4;
      } else
        hs[h] = 3;
    }
  } else if (s == 3) {
    hz[h] += 5;
    if (hz[h] >= 190) hornetPatrol(h);
  } else {
    hz[h] += hz[h] < 230 ? 4 : 0;
    ax = hx[h] < (32 << 8) ? -24 : 24;
    ay = -6;
    if (hx[h] < -10 * 256 || hx[h] > ((W + 10) << 8)) {
      hs[h] = 0;
      ht[h] = rin(300, 1000);
      hcar[h] = 0;
    }
  }
  hvx[h] = hvx[h] + ax - (hvx[h] >> 3);
  hvy[h] = hvy[h] + ay - (hvy[h] >> 3);
  hx[h] += hvx[h] >> 2;
  hy[h] += hvy[h] >> 2;
  if (hy[h] < (18 << 8)) hy[h] = 18 << 8;
  if (hy[h] > (124 << 8)) hy[h] = 124 << 8;
  if (hz[h] < 0) hz[h] = 0;
  if (hz[h] > 255) hz[h] = 255;
  if (hz[h] < sight && s != 4) {
    const int32_t u = sight - hz[h];
    const int32_t amt = (u * u) >> 5;
    const int32_t rr = 3 + (u >> 4);
    const int32_t x = hx[h] >> 8;
    const int32_t y = hy[h] >> 8;
    for (int32_t gy = (y >> 3) - 1; gy <= (y >> 3) + 1; gy++) {
      if (gy < 0 || gy >= GY) continue;
      for (int32_t gx = (x >> 3) - 1; gx <= (x >> 3) + 1; gx++) {
        if (gx < 0 || gx >= GX) continue;
        const int c = gy * GX + gx;
        for (int q = cstart[c]; q < cstart[c + 1]; q++) {
          const int o = clist[q];
          const int32_t dx = bx[o] - x;
          const int32_t dy = by[o] - y;
          if (dx * dx + dy * dy <= rr * rr) stim[o] += amt;
        }
      }
    }
  }
}

static void step() {
  const int32_t cthr = 56 + (((k4s + 4096) * 200) >> 13);
  const int32_t thr0 = 200 - ((k1s * 180) >> 12);
  const int32_t nuse = 6 + (((k3s + 4096) * 6) >> 13);
  const int32_t push = 110 + (((k3s + 4096) * 230) >> 13);
  const int32_t pfar = (push * 3) >> 2;
  const int32_t nh = (k2s + 512) >> 10;
  const int32_t sight = 130 + ((k1s * 40) >> 12);
  for (int h = 0; h < NHMAX; h++) hornetStep(h, nh, cthr, sight);
  if ((int32_t)(rnd() & 16383u) < 1 + (((k1s + 4096) * 12) >> 13) + ((k1s > 0 ? k1s * 30 : 0) >> 12)) {
    const int32_t b = (int32_t)(rnd() % (uint32_t)nb);
    stim[b] += 900;
  }
  if (bon) {
    bxq += bvx;
    byq += bvy;
    if (bxq < -24 * 256 || bxq > ((W + 24) << 8)) {
      bon = 0;
      bird = rin(4500, 11000);
    }
  } else if (--bird <= 0) {
    bon = 1;
    const uint32_t left = rnd() & 1u;
    bxq = left ? -20 * 256 : (W + 20) << 8;
    byq = rin(10, 60) << 8;
    bvx = left ? 300 : -300;
    bvy = 40 + (int32_t)(rnd() % 80u);
  }
  for (int32_t b = 0; b < nb; b++) {
    if (gone[b]) {
      gone[b]--;
      stim[b] = 0;
      continue;
    }
    const int32_t p = ph[b];
    if (p > 0) {
      if (p == FIRE && rank[b] < cthr) {
        const int base = b * NN;
        const int32_t m = nnb[b] < nuse ? nnb[b] : nuse;
        for (int32_t k = 0; k < m; k++) stim[nbr[base + k]] += k < 6 ? push : pfar;
      }
      ph[b] = (int16_t)(p + 1 >= PH_END ? 0 : p + 1);
    }
    fat[b] -= fat[b] >> 8;
  }
  if (bon) {
    const int32_t cx = bxq >> 8;
    const int32_t cy = byq >> 8;
    for (int32_t b = 0; b < nb; b++) {
      const int32_t dx = bx[b] - cx;
      const int32_t dy = (by[b] - cy) * 2;
      if (dx * dx + dy * dy < 196) stim[b] += 700;
    }
  }
  for (int32_t b = 0; b < nb; b++) {
    if (ph[b] == 0 && !gone[b] && rank[b] < cthr && stim[b] > thr0 + tj[b] + (fat[b] >> 4)) {
      ph[b] = 1;
      fat[b] += 960;
    }
    stim[b] = (stim[b] * 3) >> 2;
  }
  p1 = (p1 + 7) & 0xffff;
  p2 = (p2 + 5) & 0xffff;
  q[0] = (q[0] + 14) & 0xffff;
  q[1] = (q[1] + 10) & 0xffff;
  q[2] = (q[2] + 22) & 0xffff;
  q[3] = (q[3] + 6) & 0xffff;
  q[4] = (q[4] + 18) & 0xffff;
  q[5] = (q[5] + 34) & 0xffff;
  q[6] = (q[6] + 9) & 0xffff;
  q[7] = (q[7] + 27) & 0xffff;
  q[8] = (q[8] + 25) & 0xffff;
  q[9] = (q[9] + 8) & 0xffff;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = nerveK < -1.0f ? -1.0f : nerveK > 1.0f ? 1.0f : nerveK;
  const float k2 = hornetsK < 0.0f ? 0.0f : hornetsK > 4.0f ? 4.0f : hornetsK;
  const float k3 = reachK < -1.0f ? -1.0f : reachK > 1.0f ? 1.0f : reachK;
  const float k4 = coverK < -1.0f ? -1.0f : coverK > 1.0f ? 1.0f : coverK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  tr -= msu * 1000u;
  if (msu > 250u) msu = 250u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  k2s = t2;
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &nerveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &hornetsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &coverK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// ---- drawing ----------------------------------------------------------------

static int32_t shx[NHMAX], shy[NHMAX], shr[NHMAX], shk[NHMAX], shi[NHMAX];
static int32_t fr = 0, fg = 0, fb = 0;

static int act[NHMAX];
static int na = 0;
static int16_t sxa[W], sya[H], sxb[W], syb[H], sxc[W], syc[H], sxd[W], syd[H], sxe[W], sye[H];
static int32_t fcx[5];
static const int32_t FR[5] = {22, 17, 13, 15, 11};
static int32_t sun[W];
static int32_t lw[W], lb[W], ls[W];
static int32_t ly = -1;

static inline int32_t tri(int32_t v) {
  const int32_t t = (v >> 6) - 512;
  return (t < 0 ? -t : t) - 256;
}

static void bump(int16_t* tab, int n, int32_t c, int32_t r) {
  for (int i = 0; i < n; i++) {
    const int32_t t = ((i - c) * (i - c) * 256) / (r * r);
    tab[i] = (int16_t)(t >= 256 ? 0 : ((256 - t) * (256 - t)) >> 8);
  }
}

static void rowPrep(int32_t y) {
  na = 0;
  for (int h = 0; h < NHMAX; h++) {
    if (!shk[h]) continue;
    const int32_t dy = (y << 4) + 8 - shy[h];
    if (dy < shr[h] && dy > -shr[h]) act[na++] = h;
  }
  const int32_t yy = y & ~1;
  if (yy == ly) return;
  ly = yy;
  for (int x = 0; x < W; x++) sun[x] = 0;
  const int16_t* fx[5] = {sxa, sxb, sxc, sxd, sxe};
  const int32_t fy[5] = {sya[yy], syb[yy], syc[yy], syd[yy], sye[yy]};
  for (int f = 0; f < 5; f++) {
    if (!fy[f]) continue;
    const int32_t x0 = fcx[f] - FR[f] + 1 < 0 ? 0 : fcx[f] - FR[f] + 1;
    const int32_t x1 = fcx[f] + FR[f] > W ? W : fcx[f] + FR[f];
    for (int32_t x = (x0 + 3) & ~3; x < x1; x += 4) sun[x] += (fx[f][x] * fy[f] * 3) >> 10;
  }
  const int32_t qa = yy * 16 + (p1 >> 6);
  const int32_t qb = yy * 30 + (p2 >> 6);
  for (int x = 0; x < W; x += 4) {
    const int32_t leaf = 224 + ((SIN[(x * 24 + qa) & 1023] + SIN[(qb - x * 20) & 1023]) >> 10);
    const int32_t s = 256 + sun[x];
    const int32_t v = (leaf * s) >> 8;
    for (int d = 0; d < 4; d++) {
      lw[x + d] = v;
      lb[x + d] = s;
      ls[x + d] = leaf;
    }
  }
}

static inline __attribute__((always_inline)) void shade(int32_t x, int32_t y) {
  const int i = y * W + x;
  const int o = own[i];
  int32_t r, g, b, l;
  if (o >= 0 && vis[o] >= 0) {
    const int32_t p = vis[o];
    const int j = (p * 11 + cel[i]) * 3;
    r = COL[j];
    g = COL[j + 1];
    b = COL[j + 2];
    const int32_t v = lv[i];
    const int32_t L = LIFT[p];
    l = ((L ? v + (((256 - v) * L) >> 8) : v) * lw[x]) >> 8;
  } else {
    const uint8_t k = kind[i];
    r = bas[3 * i];
    g = bas[3 * i + 1];
    b = bas[3 * i + 2];
    l = k == 1 ? (lt[i] * lw[x]) >> 8 : k == 2 ? lb[x] : ls[x];
  }
  for (int n = 0; n < na; n++) {
    const int h = act[n];
    const int32_t dx = (x << 4) + 8 - shx[h];
    if (dx >= shr[h] || dx <= -shr[h]) continue;
    const int32_t dy = (y << 4) + 8 - shy[h];
    const int32_t r2 = shr[h] * shr[h];
    const int32_t d2 = dx * dx + dy * dy;
    if (d2 < r2) l = (l * (256 - (((((r2 - d2) * shi[h]) >> 12) * shk[h]) >> 12))) >> 8;
  }
  r = (r * l) >> 8;
  g = (g * l) >> 8;
  b = (b * l) >> 8;
  if (l > 256) {
    const int32_t m = r > g ? (r > b ? r : b) : g > b ? g : b;
    if (m > 255) {
      r = (r * 255) / m;
      g = (g * 255) / m;
      b = (b * 255) / m;
    }
  }
  fr = r;
  fg = g;
  fb = b;
}

static inline void put(int x, int y, int32_t r, int32_t g, int32_t b) {
  PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const int32_t cthr = 56 + (((k4s + 4096) * 200) >> 13);
  for (int32_t b = 0; b < nb; b++) vis[b] = (int16_t)((gone[b] || rank[b] >= cthr) ? -1 : ph[b] <= PH_ACT ? ph[b] : 0);
  for (int h = 0; h < NHMAX; h++) {
    shk[h] = 0;
    if (hs[h] == 0) continue;
    const int32_t z = hz[h];
    shx[h] = (hx[h] >> 4) + ((z * 160) >> 8);
    shy[h] = (hy[h] >> 4) + ((z * 220) >> 8);
    shr[h] = 56 + (z >> 2);
    shk[h] = 150 - (z >> 1);
    shi[h] = 16777216 / (shr[h] * shr[h]);
  }
  fcx[0] = 32 + ((tri(q[0]) * 26) >> 8);
  fcx[1] = 32 + ((tri(q[2]) * 24) >> 8);
  fcx[2] = 32 + ((tri(q[4]) * 22) >> 8);
  bump(sxa, W, fcx[0], FR[0]);
  bump(sya, H, 64 + ((tri(q[1]) * 46) >> 8), FR[0]);
  bump(sxb, W, fcx[1], FR[1]);
  bump(syb, H, 64 + ((tri(q[3]) * 50) >> 8), FR[1]);
  bump(sxc, W, fcx[2], FR[2]);
  bump(syc, H, 64 + ((tri(q[5]) * 48) >> 8), FR[2]);
  fcx[3] = 32 + ((tri(q[6]) * 24) >> 8);
  fcx[4] = 32 + ((tri(q[8]) * 24) >> 8);
  bump(sxd, W, fcx[3], FR[3]);
  bump(syd, H, 64 + ((tri(q[7]) * 50) >> 8), FR[3]);
  bump(sxe, W, fcx[4], FR[4]);
  bump(sye, H, 64 + ((tri(q[9]) * 52) >> 8), FR[4]);
  ly = -1;
  for (int y = 0; y < FRAME_H; y++) {
    rowPrep(y);
    for (int x = 0; x < FRAME_W; x++) {
      shade(x, y);
      put(x, y, fr, fg, fb);
    }
  }
  if (bon) {
    const int32_t cx = bxq >> 8;
    const int32_t cy = byq >> 8;
    for (int32_t y = cy - 8; y <= cy + 8; y++) {
      if (y < 0 || y >= H) continue;
      rowPrep(y);
      for (int32_t x = cx - 16; x <= cx + 16; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = x - cx;
        const int32_t dy = (y - cy) * 2;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= 256) continue;
        shade(x, y);
        const int32_t k = 256 - (((256 - d2) * 120) >> 8);
        put(x, y, (fr * k) >> 8, (fg * k) >> 8, (fb * k) >> 8);
      }
    }
  }
  for (int h = 0; h < NHMAX; h++) {
    if (hs[h] == 0) continue;
    const int32_t face = hvx[h] < 0 ? -1 : 1;
    const int32_t cx = hx[h] >> 8;
    const int32_t cy = (hy[h] + (SIN[hph[h]] >> 6)) >> 8;
    const bool beat = (hph[h] >> 8) & 1;
    const int8_t* wing = beat ? HWB : HWA;
    const int wlen = beat ? (int)sizeof(HWB) : (int)sizeof(HWA);
    for (int q = 0; q < wlen; q += 2) {
      const int32_t x = cx + wing[q] * face;
      const int32_t y = cy + wing[q + 1];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      rowPrep(y);
      shade(x, y);
      put(x, y, (fr + 200) >> 1, (fg + 204) >> 1, (fb + 214) >> 1);
    }
    for (int q = 0; q < (int)sizeof(HBODY); q += 3) {
      const int32_t x = cx + HBODY[q] * face;
      const int32_t y = cy + HBODY[q + 1];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int16_t* col = HCOL[HBODY[q + 2]];
      put(x, y, col[0], col[1], col[2]);
    }
    if (hcar[h]) {
      for (int32_t d = 0; d < 2; d++) {
        const int32_t x = cx + d * face;
        const int32_t y = cy + 2;
        if (x >= 0 && x < W && y < H) put(x, y, 190, 128, 36);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Shimmering
