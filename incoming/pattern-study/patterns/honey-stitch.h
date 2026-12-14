// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Honey Stitch
// Author:  patternflow-lab
// Lineage: the fluid-mechanical sewing machine of Chiu-Webster and Lister (Journal of Fluid Mechanics, 2006) and the geometrical model of liquid rope coiling of Brun, Audoly, Ribe, Eaves and Lister (Physical Review Letters, 2015), here reduced to a curvature that grows with the contact point's offset from under the nozzle. Pattern round 40 (Lotion Stitch) drew the same machine with one nozzle and a contact point swung by formula for each regime; original code, pattern round 493
// Twin:    incoming/pattern-study/patterns/honey-stitch.js (the JavaScript is the source of truth)
//
// The device's copy of Honey Stitch, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 120 a second, moves up to five contact points by a sine-table
// heading and a curvature made of one cross product and one multiply, and
// stamps each thread's cross-section, about 30 cells, into the belt ring. A
// frame blends the two belt rows each LED falls between into a height row,
// then gives each LED its belt rib or its honey: six height reads, a slope
// against the lamp, a colour row from the jar and height table, a highlight
// from a squared table and one read up and to the left for the shadow, about
// thirty multiplies; then the falling threads, row by row from each nozzle
// tip. setup() builds the sine, cross-section, colour and highlight tables,
// about 17 KB of statics with the state, and allocates the belt ring (32 KB),
// the height rows, the lamp and the frame, 73 KB, once. Before the first
// frame the belt runs for twenty-five seconds or longer.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace HoneyStitch {
const char* NAME = "Honey Stitch";
const char* const KNOB_LABELS[4] = {"Belt", "Nozzles", "Body", "Traverse"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t RING = 256;
constexpr int32_t TICK = 8333;
constexpr int32_t PRESTEPS = 3000;
constexpr int32_t NZ = 5;
constexpr int32_t NY = 21;
constexpr int32_t LIFT = 10;
constexpr int32_t SHR = H + 4;

static const int32_t RATIO[11] = {34, 52, 72, 92, 116, 138, 160, 184, 210, 240, 288};
static const int32_t RCS[11] = {900, 1040, 1200, 1380, 1580, 1800, 2000, 2180, 2350, 2500, 2640};
static const int32_t WIDS[11] = {14, 15, 16, 17, 19, 21, 24, 27, 31, 35, 40};
static const int32_t LAYS[11] = {88, 84, 80, 76, 72, 68, 64, 60, 57, 54, 51};
static const int32_t AMPS[11] = {92, 100, 108, 116, 124, 132, 140, 148, 156, 164, 172};
static const int32_t RAIL[11] = {0, 160, 320, 520, 760, 1040, 1360, 1720, 2120, 2560, 3072};
static const int32_t RAILW[11] = {0, 22, 30, 38, 46, 56, 66, 76, 86, 96, 108};

static const int32_t JARS[8][9] = {
    {255, 246, 170, 252, 214, 84, 232, 170, 36},
    {250, 242, 150, 242, 204, 64, 210, 150, 26},
    {255, 232, 130, 255, 200, 56, 232, 150, 20},
    {255, 222, 120, 255, 180, 46, 236, 126, 16},
    {255, 204, 96, 248, 148, 30, 208, 96, 12},
    {255, 184, 110, 236, 116, 40, 180, 62, 18},
    {240, 160, 80, 200, 90, 24, 140, 46, 10},
    {220, 130, 60, 168, 70, 18, 112, 34, 8},
};

static int16_t SIN[4096];
static int16_t PROF[257];
static uint8_t BODY[32 * 64 * 3];
static uint8_t SPEC[512];
static int32_t RIB[W];

static uint16_t* HB = nullptr;  // the belt: height 8 bits, jar 5 bits, tag 3 bits
static uint8_t* SH = nullptr;   // the height this frame, rows -2..H+1
static uint8_t* LIT = nullptr;  // the lamp on the belt
static uint8_t* FB = nullptr;   // the frame

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float beltK = 0.0f, nozzlesK = 2.0f, bodyK = 0.0f, traverseK = 0.06f;
static int32_t nNow = 3, steps = 0, row = 0, bf = 0;
static int32_t pw1 = 0, pw2 = 0, pr1 = 0, pr2 = 0, railNow = 0;
static int32_t nx[NZ], rx[NZ], ry[NZ], th[NZ], pp[NZ], pw[NZ], mode[NZ], tm[NZ], flow[NZ];
static int32_t tone[NZ], tgo[NZ], ttm[NZ], cxs[NZ], cys[NZ], wd[NZ];

static bool ready() { return HB && SH && LIT && FB; }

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
static inline int32_t sinT(int32_t a) { return SIN[(a >> 8) & 4095]; }
static inline int32_t cosT(int32_t a) { return SIN[((a >> 8) + 1024) & 4095]; }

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

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(beltK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(nozzlesK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(bodyK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(traverseK * 4096.0f)));
}

static int32_t lerpK(const int32_t* tab, int32_t k) {
  const int32_t q = (k + 4096) * 10;
  const int32_t i = q >> 13;
  const int32_t f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

static inline int32_t countOf() { return imin(NZ, 1 + ((k2V * 5) >> 13)); }
static inline int32_t laneOf(int32_t i, int32_t n) { return (W * 256 * (2 * i + 1)) / (2 * n); }

static void restart(int32_t i) {
  mode[i] = 3;
  tm[i] = 60;
  flow[i] = 0;
  rx[i] = between(-96, 96);
  ry[i] = between(-96, 96);
  th[i] = (int32_t)(nextR() >> 12);
}

static void clearRow(int32_t r) {
  uint16_t* p = HB + r * W;
  for (int32_t x = 0; x < W; x++) p[x] = 0;
}

static void stamp(int32_t cx, int32_t cy, int32_t w, int32_t amp, int32_t tn) {
  const int32_t tag = (steps >> 5) & 7;
  const int32_t w2 = w * w;
  const int32_t rw2 = 16777216 / w2;
  const int32_t r = w * 16 + 255;
  const int32_t x0 = imax(0, (cx - r) >> 8);
  const int32_t x1 = imin(W - 1, (cx + r) >> 8);
  const int32_t yq = cy - bf;
  const int32_t j0 = (yq - r) >> 8;
  const int32_t j1 = (yq + r) >> 8;
  for (int32_t jj = j0; jj <= j1; jj++) {
    if (jj < -6 || jj >= H) continue;
    const int32_t dy = (jj * 256 + bf - cy) >> 4;
    const int32_t base = ((jj - row) & (RING - 1)) * W;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = (x * 256 - cx) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= w2) continue;
      const int32_t pr = PROF[(d2 * rw2) >> 16];
      const int32_t hp = (pr * amp) >> 8;
      const int32_t c = HB[base + x];
      const int32_t h = c & 255;
      int32_t nh;
      if (h == 0) nh = hp;
      else if (((tag - (c >> 13)) & 7) <= 1) nh = imax(h, hp);
      else nh = imax(h, imin(255, hp + ((h * pr) >> 9)));
      if (nh > h) HB[base + x] = (uint16_t)(nh | ((hp * 2 > h ? tn : (c >> 8) & 31) << 8) | (tag << 13));
    }
  }
}

static void step() {
  steps++;
  const int32_t n = countOf();
  if (n != nNow) {
    for (int32_t i = 0; i < NZ; i++) {
      if (i < n && mode[i] == 4) {
        nx[i] = laneOf(imin(i, n - 1), n);
        restart(i);
      }
      if (i >= n && mode[i] != 4) {
        mode[i] = 1;
        tm[i] = imin(tm[i], 40);
      }
    }
    nNow = n;
  }
  pw1 = (pw1 + 119) & 1048575;
  pw2 = (pw2 + 46) & 1048575;
  const int32_t wander = (sinT(pw1) * 5 + sinT(pw2) * 3) >> 12;
  const int32_t lay = lerpK(LAYS, k3V);
  const int32_t ratio = lerpK(RATIO, k1V);
  const int32_t v = (((lay * ratio) >> 8) * (256 + wander)) >> 8;
  bf += v;
  while (bf >= 256) {
    bf -= 256;
    row++;
    clearRow((-row - 8) & (RING - 1));
  }
  const int32_t ra = lerpK(RAIL, k4V);
  const int32_t rw = lerpK(RAILW, k4V);
  pr1 = (pr1 + rw) & 1048575;
  pr2 = (pr2 + ((rw * 5) >> 3)) & 1048575;
  const int32_t rail = (ra * (sinT(pr1) * 5 + sinT(pr2) * 3)) >> 17;
  const int32_t drail = rail - railNow;
  railNow = rail;
  const int32_t rc = lerpK(RCS, k3V);
  const int32_t irc2 = 16777216 / ((rc * rc) >> 8);
  const int32_t wid = lerpK(WIDS, k3V);
  const int32_t amp = lerpK(AMPS, k3V);
  for (int32_t i = 0; i < NZ; i++) {
    if (mode[i] == 4) continue;
    const int32_t lane = laneOf(imin(i, nNow - 1), nNow);
    nx[i] += (lane - nx[i]) >> 6;
    if (mode[i] == 0) {
      flow[i] = imin(256, flow[i] + 5);
      if (--tm[i] <= 0) {
        mode[i] = 1;
        tm[i] = 84;
      }
    } else if (mode[i] == 1) {
      flow[i] = imax(0, flow[i] - 3);
      if (--tm[i] <= 0) {
        stamp(cxs[i], cys[i], (wid * 3) >> 1, (amp * 5) >> 2, tone[i]);
        if (i >= nNow) {
          mode[i] = 4;
          continue;
        }
        mode[i] = 2;
        tm[i] = between(140, 300);
      }
    } else if (mode[i] == 2) {
      if (--tm[i] == 70) stamp(nx[i] + rail, NY * 256 - 128, wid + 6, amp, tone[i]);
      if (tm[i] <= 0) restart(i);
      continue;
    } else if (mode[i] == 3) {
      flow[i] = imin(256, flow[i] + 5);
      if (--tm[i] <= 0) {
        mode[i] = 0;
        tm[i] = between(3600, 9000);
      }
    }
    if (--ttm[i] <= 0) {
      const int32_t sgn = rndInt(2) ? 4 : -4;
      const int32_t mul = between(1, 2);
      tgo[i] = (tone[i] + 32 + sgn * mul) & 31;
      ttm[i] = between(14400, 28800);
    }
    if (tone[i] != tgo[i] && (steps & 63) == 0) tone[i] = (tone[i] + (((tgo[i] - tone[i]) & 31) < 16 ? 1 : 31)) & 31;
    pp[i] = (pp[i] + pw[i]) & 1048575;
    const int32_t br = sinT(pp[i]) >> 9;
    const int32_t fl = (flow[i] * (256 + br)) >> 8;
    const int32_t u = (lay * (224 + (fl >> 3))) >> 8;
    const int32_t tx = cosT(th[i]);
    const int32_t ty = sinT(th[i]);
    const int32_t cr = ((rx[i] * ty) >> 8) - ((ry[i] * tx) >> 8);
    int32_t k = ((cr >> 2) * irc2) >> 12;
    if (k > 40000) k = 40000;
    if (k < -40000) k = -40000;
    th[i] = (th[i] + ((((u * k) >> 6) * 652) >> 10)) & 1048575;
    rx[i] = imax(-8192, imin(8192, rx[i] + ((u * tx) >> 14) - drail));
    ry[i] = imax(-8192, imin(8192, ry[i] + ((u * ty) >> 14) + v));
    const int32_t cx = nx[i] + rail + rx[i];
    const int32_t cy = NY * 256 + ry[i];
    cxs[i] = cx;
    cys[i] = cy;
    const int32_t w = 4 + ((wid * fl) >> 8);
    wd[i] = w;
    if (fl > 8) stamp(cx, cy, w, (amp * (128 + (fl >> 1))) >> 8, tone[i]);
  }
}

static void begin() {
  seed = rnd32() | 1u;
  nNow = countOf();
  steps = 0;
  row = 0;
  bf = 0;
  railNow = 0;
  pw1 = (int32_t)(nextR() >> 12);
  pw2 = (int32_t)(nextR() >> 12);
  pr1 = (int32_t)(nextR() >> 12);
  pr2 = (int32_t)(nextR() >> 12);
  for (int32_t i = 0; i < NZ; i++) {
    nx[i] = laneOf(imin(i, nNow - 1), nNow);
    pp[i] = (int32_t)(nextR() >> 12);
    pw[i] = between(60, 130);
    tone[i] = between(0, 31);
    tgo[i] = tone[i];
    ttm[i] = between(6000, 28000);
    restart(i);
    mode[i] = i < nNow ? 0 : 4;
    flow[i] = 256;
    tm[i] = between(600, 9000);
    cxs[i] = 0;
    cys[i] = 0;
    wd[i] = 0;
  }
  for (int32_t k = 0; k < W * RING; k++) HB[k] = 0;
  for (int32_t s = 0; s < PRESTEPS * 3 && (s < PRESTEPS || row < H); s++) step();
}

static inline void blend(int32_t i, int32_t r, int32_t g, int32_t b, int32_t cov) {
  const int32_t k = i * 3;
  FB[k] = (uint8_t)(FB[k] + (((r - FB[k]) * cov) >> 8));
  FB[k + 1] = (uint8_t)(FB[k + 1] + (((g - FB[k + 1]) * cov) >> 8));
  FB[k + 2] = (uint8_t)(FB[k + 2] + (((b - FB[k + 2]) * cov) >> 8));
}

static void drawFall(int32_t i) {
  const int32_t x0 = nx[i] + railNow;
  const int32_t y0 = (NY - LIFT) * 256;
  const int32_t x1 = cxs[i];
  const int32_t y1 = cys[i];
  const int32_t t = tone[i];
  const int32_t r = BODY[(t * 64 + 30) * 3];
  const int32_t g = BODY[(t * 64 + 30) * 3 + 1];
  const int32_t b = BODY[(t * 64 + 30) * 3 + 2];
  const bool on = mode[i] != 2 && mode[i] != 4;
  const int32_t fdy = y1 - y0;
  if (on && (fdy > 256 || fdy < -256)) {
    const int32_t ya = imax(0, imin(y0, y1) >> 8);
    const int32_t yb = imin(H - 1, imax(y0, y1) >> 8);
    const int32_t slope = ((x1 - x0) * 256) / fdy;
    const int32_t fl = flow[i];
    for (int32_t y = ya; y <= yb; y++) {
      const int32_t f = ((y * 256 - y0) * 256) / fdy;
      const int32_t xc = x0 + ((slope * (y * 256 - y0)) >> 8);
      const int32_t hw = ((((wd[i] * 16) * (220 - ((f * 3) >> 3))) >> 8) * (64 + (fl * 3) / 4)) >> 8;
      const int32_t xa = (xc - hw - 128) >> 8;
      const int32_t xb = (xc + hw + 128) >> 8;
      const int32_t xe = imin(W - 1, xb);
      for (int32_t x = imax(0, xa); x <= xe; x++) {
        const int32_t d = iabs(x * 256 - xc);
        int32_t cov = hw + 128 - d;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        const int32_t lit = 230;
        const int32_t hl = (cov >= 192 && x * 256 < xc - (hw >> 2)) ? 110 : 0;
        blend(y * W + x, imin(255, ((r * lit) >> 8) + hl), imin(255, ((g * lit) >> 8) + ((hl * 3) >> 2)), imin(255, ((b * lit) >> 8) + (hl >> 2)), (cov * 220) >> 8);
      }
    }
  }
  const int32_t tx = x0 >> 8;
  const int32_t ty = NY - LIFT - 1;
  for (int32_t dy = -1; dy <= 0; dy++)
    for (int32_t dx = -1; dx <= 1; dx++) {
      const int32_t x = tx + dx;
      if (x < 0 || x >= W) continue;
      const int32_t v = dy < 0 ? (dx < 0 ? 150 : 96) : dx < 0 ? 104 : 70;
      blend((ty + dy) * W + x, v, (v * 9) >> 4, (v * 5) >> 4, 256);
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
  for (int32_t i = 0; i <= 256; i++) PROF[i] = (int16_t)imin(255, isqrt((256 - i) * 254));
  for (int32_t t = 0; t < 32; t++) {
    const int32_t a = t >> 2;
    const int32_t b = (a + 1) & 7;
    const int32_t f = t & 3;
    for (int32_t h = 0; h < 64; h++) {
      for (int32_t c = 0; c < 3; c++) {
        const int32_t lo = (JARS[a][c] * (4 - f) + JARS[b][c] * f) >> 2;
        const int32_t mi = (JARS[a][3 + c] * (4 - f) + JARS[b][3 + c] * f) >> 2;
        const int32_t hi = (JARS[a][6 + c] * (4 - f) + JARS[b][6 + c] * f) >> 2;
        int32_t v = h < 24 ? lo + ((mi - lo) * h) / 24 : mi + ((hi - mi) * (h - 24)) / 40;
        const int32_t cover = h < 20 ? 90 + h * 8 : 256;
        v = (v * cover) >> 8;
        BODY[(t * 64 + h) * 3 + c] = (uint8_t)v;
      }
    }
  }
  for (int32_t i = 0; i < 512; i++) {
    const int32_t s = i - 150;
    SPEC[i] = (uint8_t)(s <= 0 ? 0 : imin(255, (s * s) / 110));
  }
  for (int32_t x = 0; x < W; x++) RIB[x] = 26 + ((x % 3) == 0 ? 7 : 0) + ((x * 37) % 5 == 1 ? 3 : 0);
  if (!HB) HB = grabMem<uint16_t>(W * RING);
  if (!SH) SH = grabMem<uint8_t>(W * SHR);
  if (!LIT) LIT = grabMem<uint8_t>(N);
  if (!FB) FB = grabMem<uint8_t>(N * 3);
  if (LIT) {
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int32_t dx = x - 22;
        const int32_t dy = y - 10;
        const int32_t d2 = dx * dx + ((dy * dy * 3) >> 2);
        LIT[y * W + x] = (uint8_t)(60 + (195 * 4200) / (4200 + d2));
      }
  }
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &beltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &nozzlesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bodyK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &traverseK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  for (int32_t yy = 0; yy < SHR; yy++) {
    const int32_t y = yy - 2;
    const uint16_t* pa = HB + ((y - row - 1) & (RING - 1)) * W;
    const uint16_t* pb = HB + ((y - row) & (RING - 1)) * W;
    uint8_t* o = SH + yy * W;
    for (int32_t x = 0; x < W; x++) o[x] = (uint8_t)(((pa[x] & 255) * bf + (pb[x] & 255) * (256 - bf)) >> 8);
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t rb = ((y - row) & (RING - 1)) * W;
    const int32_t ra = ((y - row - 1) & (RING - 1)) * W;
    const int32_t seam = (ra == 0 ? bf : 0) + (rb == 0 ? 256 - bf : 0);
    const int32_t o = (y + 2) * W;
    const int32_t age = 256 - y;
    for (int32_t x = 0; x < W; x++) {
      const int32_t i = y * W + x;
      const int32_t lit = LIT[i];
      const int32_t h = SH[o + x];
      int32_t r = 0;
      int32_t g = 0;
      int32_t b = 0;
      if (h < 32) {
        int32_t base = RIB[x] + ((seam * 22) >> 8);
        const int32_t sh = SH[o + x - 2 * W - (x > 0 ? 1 : 0)] - h;
        if (sh > 0) base = (base * (256 - imin(200, sh * 2))) >> 8;
        r = (base * lit) >> 8;
        g = (((base * 31) >> 5) * lit) >> 8;
        b = (((base * 40) >> 5) * lit) >> 8;
      }
      if (h > 0) {
        const int32_t c = HB[(h == (HB[rb + x] & 255) ? rb : ra) + x];
        const int32_t t = (c >> 8) & 31;
        const int32_t s = ((int32_t)SH[o + x + (x < W - 1 ? 1 : 0)] - (int32_t)SH[o + x - (x > 0 ? 1 : 0)]) * 3 +
                          ((int32_t)SH[o + x + W] - (int32_t)SH[o + x - W]) * 4;
        const int32_t sp = SPEC[imax(0, imin(511, 150 + ((((s * age) >> 8) * 5) >> 4)))];
        int32_t shade = 256 + (s >> 3);
        if (shade < 176) shade = 176;
        if (shade > 320) shade = 320;
        const int32_t q = (t * 64 + (h >> 2)) * 3;
        const int32_t ls = (lit * shade) >> 8;
        int32_t hr = (BODY[q] * ls) >> 8;
        int32_t hg = (BODY[q + 1] * ls) >> 8;
        int32_t hb = (BODY[q + 2] * ls) >> 8;
        if (h < 32) {
          const int32_t e = h * 7 + 32;
          hr = (hr * e + r * (256 - e)) >> 8;
          hg = (hg * e + g * (256 - e)) >> 8;
          hb = (hb * e + b * (256 - e)) >> 8;
        }
        const int32_t spl = (sp * lit) >> 8;
        r = imin(255, hr + spl);
        g = imin(255, hg + ((spl * 15) >> 4));
        b = imin(255, hb + ((spl * 10) >> 4));
      }
      const int32_t k = i * 3;
      FB[k] = (uint8_t)r;
      FB[k + 1] = (uint8_t)g;
      FB[k + 2] = (uint8_t)b;
    }
  }
  for (int32_t i = 0; i < NZ; i++)
    if (mode[i] != 4) drawFall(i);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t k = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  PFCanvas::present();
}
}  // namespace HoneyStitch
