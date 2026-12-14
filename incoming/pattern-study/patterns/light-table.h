// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Light Table
// Author:  patternflow-lab
// Lineage: sand animation on backlit glass, as Caroline Leaf began it in 1969 (year from memory); Beer-Lambert attenuation for the light through the sand and an angle of repose for the slumping; original code, pattern round 489.
// Twin:    incoming/pattern-study/patterns/light-table.js (the JavaScript is the source of truth)
//
// The device's copy of Light Table, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. The sand is one height a LED, 8192 of them. A step, 60 a second,
// presses the hand's disc into the sand once (a stencil of up to 133 cells,
// each giving a share of its sand to the cell just outside the rim that the
// stencil names), and lets the sand slide wherever a step between two cells
// is steeper than Grit allows, one pass over the table in alternating
// directions, two compares a cell. Every fifteenth step counts the sand. A
// frame reads, for each LED, the height and its four neighbours, looks the
// height up in three Beer-Lambert tables, multiplies by the lamp and the
// glass's falloff and adds the sand's own face lit from above, and writes it
// with setPixel(). setup() builds the sine and light tables and the tool
// stencils, about 21 KB of statics, and allocates the heights, the grain
// and the falloff, 56 KB, once. No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LightTable {
const char* NAME = "Light Table";
const char* const KNOB_LABELS[4] = {"Palm", "Depth", "Grit", "Tint"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t NT = 1024;
constexpr int32_t RMAX = 11;
constexpr int32_t PRE = 720;
constexpr int32_t XLO = 4 * 16;
constexpr int32_t XHI = 59 * 16;
constexpr int32_t YLO = 4 * 16;
constexpr int32_t YHI = 123 * 16;
constexpr int32_t NST = 1835;  // stencil cells for radii 1..RMAX

constexpr int32_t LIFT = 0;
constexpr int32_t STROKE = 1;
constexpr int32_t SPIRAL = 2;
constexpr int32_t COMB = 3;
constexpr int32_t DOTS = 4;
constexpr int32_t POUR = 5;
constexpr int32_t LEVEL = 6;
constexpr int32_t WIPE = 7;

static int16_t SIN[4096];
static int16_t TR[NT], TG[NT], TB[NT];
static uint8_t OPR[NT], OPG[NT], OPB[NT];  // the sand's own face by depth
static uint8_t CR[NT], CG[NT], CB[NT];     // the lamp through the sand, this frame
// where the slide looks, a span of each row, this step and the next
static int16_t ALO[H], AHI[H], NLO[H], NHI[H];
static int32_t SOFF[RMAX + 2], SCNT[RMAX + 2];
static int8_t SDX[NST], SDY[NST], STX[NST], STY[NST];

static int32_t* HT = nullptr;   // the sand's height a LED, 256 a layer
static int16_t* VIG = nullptr;  // the glass's falloff, Q8
static int8_t* GRN = nullptr;   // a fixed grain, -128..127

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t stepN = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float palmK = 0.0f, depthK = 2.0f, gritK = 0.0f, tintK = 0.06f;
static int32_t totS = 0, clearS = 0, lastWipe = 0;
// the gesture under way
static int32_t gk = LIFT, gt = 0, gd = 30, gr = 2, gc = 200, gs = 0;
static int32_t gx[3] = {0, 0, 0}, gy[3] = {0, 0, 0};
static int32_t ga = 0, gb = 0, gq = 0, carry = 0, rate = 0;
static int32_t hx = 1, hy = 0, tx8 = 256, ty8 = 0;

static bool ready() { return HT && VIG && GRN; }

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
static inline int32_t clampX(int32_t x) { return x < 0 ? 0 : x > W - 1 ? W - 1 : x; }
static inline int32_t clampY(int32_t y) { return y < 0 ? 0 : y > H - 1 ? H - 1 : y; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n;
  int32_t y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return x;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(palmK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(depthK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(gritK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(tintK * 4096.0f)));
}

static inline int32_t depthOf() { return 128 + ((k2V * 112) >> 10); }
static inline int32_t slopeOf() { return 280 + ((k3V * 200) >> 12); }
static inline int32_t grainOf() { return 40 + ((k3V * 24) >> 12); }

// -------- the sand --------

// cells in rows y0..y1 and columns x0..x1 changed, so the slide looks at
// them and the cells beside them
static void mark(int16_t* lo, int16_t* hi, int32_t y0, int32_t y1, int32_t x0, int32_t x1) {
  const int32_t a = y0 - 1 < 0 ? 0 : y0 - 1;
  const int32_t b = y1 + 1 > H - 1 ? H - 1 : y1 + 1;
  const int32_t l = x0 - 1 < 0 ? 0 : x0 - 1;
  const int32_t r = x1 + 1 > W - 1 ? W - 1 : x1 + 1;
  if (l > r) return;
  for (int32_t y = a; y <= b; y++) {
    if (l < lo[y]) lo[y] = (int16_t)l;
    if (r > hi[y]) hi[y] = (int16_t)r;
  }
}

static void clearSpans(int16_t* lo, int16_t* hi) {
  for (int32_t y = 0; y < H; y++) {
    lo[y] = (int16_t)W;
    hi[y] = -1;
  }
}

static void push(int32_t cx, int32_t cy, int32_t r, int32_t cut) {
  int32_t* h = HT;
  const int32_t o = SOFF[r];
  const int32_t c = SCNT[r];
  mark(ALO, AHI, cy - r - 1, cy + r + 1, cx - r - 1, cx + r + 1);
  for (int32_t e = 0; e < c; e++) {
    const int32_t x = cx + SDX[o + e];
    const int32_t y = cy + SDY[o + e];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int32_t i = y * W + x;
    const int32_t q = (h[i] * cut) >> 8;
    if (q <= 0) continue;
    int32_t tx, ty;
    if (SDX[o + e] == 0 && SDY[o + e] == 0) {
      tx = cx + hx * (r + 1);
      ty = cy + hy * (r + 1);
    } else {
      tx = cx + STX[o + e];
      ty = cy + STY[o + e];
    }
    tx = clampX(tx);
    ty = clampY(ty);
    h[i] -= q;
    h[ty * W + tx] += q;
  }
}

static void grab(int32_t cx, int32_t cy, int32_t r) {
  int32_t* h = HT;
  const int32_t o = SOFF[r];
  const int32_t c = SCNT[r];
  mark(ALO, AHI, cy - r, cy + r, cx - r, cx + r);
  for (int32_t e = 0; e < c; e++) {
    const int32_t x = cx + SDX[o + e];
    const int32_t y = cy + SDY[o + e];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int32_t i = y * W + x;
    carry += h[i];
    h[i] = 0;
  }
}

static void drop(int32_t cx, int32_t cy, int32_t a) {
  if (a <= 0) return;
  int32_t* h = HT;
  mark(ALO, AHI, cy - 1, cy + 1, cx - 1, cx + 1);
  int32_t left = a;
  for (int32_t dy = -1; dy <= 1; dy++) {
    for (int32_t dx = -1; dx <= 1; dx++) {
      if (dx == 0 && dy == 0) continue;
      const int32_t w = (dx == 0 || dy == 0) ? 2 : 1;
      const int32_t q = (a * w) >> 4;
      const int32_t x = clampX(cx + dx);
      const int32_t y = clampY(cy + dy);
      h[y * W + x] += q;
      left -= q;
    }
  }
  h[clampY(cy) * W + clampX(cx)] += left;
}

// the flat of the hand: each cell inside moves a share of the way to a level,
// the disc's own mean when to is below 0, which keeps the sand where it is,
// or to, which spreads it from wherever it is thick to wherever it is thin
static void level(int32_t cx, int32_t cy, int32_t r, int32_t sh, int32_t to) {
  int32_t* h = HT;
  const int32_t o = SOFF[r];
  const int32_t c = SCNT[r];
  int32_t sum = 0;
  int32_t cnt = 0;
  for (int32_t e = 0; e < c; e++) {
    const int32_t x = cx + SDX[o + e];
    const int32_t y = cy + SDY[o + e];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    sum += h[y * W + x];
    cnt++;
  }
  if (cnt == 0) return;
  mark(ALO, AHI, cy - r, cy + r, cx - r, cx + r);
  const int32_t mean = to < 0 ? sum / cnt : to;
  int32_t moved = 0;
  for (int32_t e = 0; e < c; e++) {
    const int32_t x = cx + SDX[o + e];
    const int32_t y = cy + SDY[o + e];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int32_t i = y * W + x;
    const int32_t d = (mean - h[i]) >> sh;
    h[i] += d;
    moved += d;
  }
  if (to >= 0) return;
  const int32_t i = clampY(cy) * W + clampX(cx);
  h[i] -= moved;
  if (h[i] < 0) h[i] = 0;
}

// sand slides down any step steeper than the slope; the passes alternate
// direction so neither way is favoured. A row where nothing moved last time
// and nothing beside it changed since holds still, so the pass skips it.
static inline int32_t slide(int32_t* h, int32_t i, int32_t j, int32_t s) {
  const int32_t d = h[i] - h[j];
  if (d > s) {
    const int32_t m = (d - s) >> 2;
    h[i] -= m;
    h[j] += m;
    return m;
  }
  if (d < -s) {
    const int32_t m = (-d - s) >> 2;
    h[i] += m;
    h[j] -= m;
    return m;
  }
  return 0;
}

static void relax() {
  int32_t* h = HT;
  const int32_t s = slopeOf();
  if ((stepN & 1) == 0) {
    for (int32_t y = 0; y < H; y++) {
      const int32_t x0 = ALO[y];
      const int32_t x1 = AHI[y];
      if (x0 > x1) continue;
      int32_t ml = W;
      int32_t mh = -1;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t i = y * W + x;
        if (x < W - 1 && slide(h, i, i + 1, s) != 0) {
          if (x < ml) ml = x;
          mh = x + 1;
        }
        if (y < H - 1 && slide(h, i, i + W, s) != 0) {
          if (x < ml) ml = x;
          if (x > mh) mh = x;
        }
      }
      if (mh >= 0) mark(NLO, NHI, y - 1, y + 1, ml, mh);
    }
  } else {
    for (int32_t y = H - 1; y >= 0; y--) {
      const int32_t x0 = ALO[y];
      const int32_t x1 = AHI[y];
      if (x0 > x1) continue;
      int32_t ml = W;
      int32_t mh = -1;
      for (int32_t x = x1; x >= x0; x--) {
        const int32_t i = y * W + x;
        if (x > 0 && slide(h, i, i - 1, s) != 0) {
          ml = x - 1;
          if (x > mh) mh = x;
        }
        if (y > 0 && slide(h, i, i - W, s) != 0) {
          if (x < ml) ml = x;
          if (x > mh) mh = x;
        }
      }
      if (mh >= 0) mark(NLO, NHI, y - 1, y + 1, ml, mh);
    }
  }
  memcpy(ALO, NLO, sizeof(ALO));
  memcpy(AHI, NHI, sizeof(AHI));
  clearSpans(NLO, NHI);
}

static void recount() {
  int32_t* h = HT;
  int32_t tot = 0;
  int32_t clear = 0;
  for (int32_t i = 0; i < N; i++) {
    tot += h[i];
    if (h[i] < 48) clear++;
  }
  totS = tot;
  clearS = (clear * 4096) >> 13;
  const int32_t want = depthOf() * N;
  int32_t a = (want - tot) / N;
  if (a > 64) a = 64;
  if (a < -64) a = -64;
  if (a > 2 || a < -2) {
    for (int32_t i = 0; i < N; i++) {
      const int32_t v = h[i] + a;
      h[i] = v < 0 ? 0 : v;
    }
    mark(ALO, AHI, 0, H - 1, 0, W - 1);
  }
}

// -------- the hand --------

static void bez(int32_t u, int32_t& x, int32_t& y, int32_t& dx, int32_t& dy) {
  const int32_t a = (4096 - u) >> 4;
  const int32_t b = u >> 4;
  const int32_t aa = a * a;
  const int32_t ab = 2 * a * b;
  const int32_t bb = b * b;
  x = (aa * gx[0] + ab * gx[1] + bb * gx[2]) >> 16;
  y = (aa * gy[0] + ab * gy[1] + bb * gy[2]) >> 16;
  dx = (gx[1] - gx[0]) * a + (gx[2] - gx[1]) * b;
  dy = (gy[1] - gy[0]) * a + (gy[2] - gy[1]) * b;
}

static void heading(int32_t dx, int32_t dy) {
  int32_t ax = dx < 0 ? -dx : dx;
  int32_t ay = dy < 0 ? -dy : dy;
  while (ax > 16383 || ay > 16383) {
    dx >>= 1;
    dy >>= 1;
    ax >>= 1;
    ay >>= 1;
  }
  const int32_t l = isqrt(dx * dx + dy * dy);
  if (l == 0) return;
  tx8 = (dx * 256) / l;
  ty8 = (dy * 256) / l;
  hx = ax * 2 > ay ? (dx > 0 ? 1 : -1) : 0;
  hy = ay * 2 > ax ? (dy > 0 ? 1 : -1) : 0;
}

static void setCurve(int32_t len16) {
  const int32_t p0 = between(XLO, XHI);
  const int32_t p1 = between(YLO, YHI);
  const int32_t a = rndInt(4096);
  const int32_t ex = p0 + ((SIN[(a + 1024) & 4095] * len16) >> 14);
  const int32_t ey = p1 + ((SIN[a] * len16) >> 14);
  gx[0] = p0;
  gy[0] = p1;
  gx[2] = ex < XLO ? XLO : ex > XHI ? XHI : ex;
  gy[2] = ey < YLO ? YLO : ey > YHI ? YHI : ey;
  const int32_t mx = (gx[0] + gx[2]) >> 1;
  const int32_t my = (gy[0] + gy[2]) >> 1;
  const int32_t bend = ((between(0, 8192) - 4096) * len16) >> 13;
  const int32_t cx = mx - (((gy[2] - gy[0]) * bend) >> 10);
  const int32_t cy = my + (((gx[2] - gx[0]) * bend) >> 10);
  gx[1] = cx < XLO ? XLO : cx > XHI ? XHI : cx;
  gy[1] = cy < YLO ? YLO : cy > YHI ? YHI : cy;
}

static int32_t curveLen() {
  const int32_t ax = (gx[1] - gx[0]) >> 4, ay = (gy[1] - gy[0]) >> 4;
  const int32_t bx = (gx[2] - gx[1]) >> 4, by = (gy[2] - gy[1]) >> 4;
  return isqrt(ax * ax + ay * ay) + isqrt(bx * bx + by * by);
}

static inline bool palmy() { return rndInt(8192) < k1V + 4096; }

static void choose() {
  const int32_t c = clearS;
  int32_t k;
  if (stepN - lastWipe > gq && gq > 0) k = WIPE;
  else if (c > 900) k = rndInt(8) < 5 ? POUR : LEVEL;
  else if (c < 100) k = rndInt(4) < 3 ? STROKE : SPIRAL;
  else {
    const int32_t p = (k1V + 4096) >> 1;
    const int32_t wComb = 600 - ((p * 450) >> 12);
    const int32_t wLevel = 120 + ((p * 380) >> 12);
    const int32_t w[6] = {1100, 640, wComb, 520, 620, wLevel};
    const int32_t kinds[6] = {STROKE, SPIRAL, COMB, DOTS, POUR, LEVEL};
    int32_t sum = 0;
    for (int32_t j = 0; j < 6; j++) sum += w[j];
    int32_t r = rndInt(sum);
    k = STROKE;
    for (int32_t j = 0; j < 6; j++) {
      if (r < w[j]) {
        k = kinds[j];
        break;
      }
      r -= w[j];
    }
  }
  gk = k;
  gt = 0;
  const bool palm = palmy();
  if (k == STROKE) {
    gr = palm ? between(4, 6) : between(1, 2);
    gc = palm ? between(60, 110) : between(200, 250);
    setCurve(between(30, 90) * 16);
    gd = (curveLen() * (palm ? 28 : 20)) >> 4;
  } else if (k == COMB) {
    gr = 1;
    gs = between(4, 6);
    gc = between(170, 240);
    setCurve(between(40, 100) * 16);
    gd = (curveLen() * 22) >> 4;
  } else if (k == SPIRAL) {
    gr = palm ? between(3, 5) : between(1, 2);
    gc = between(170, 240);
    const int32_t p0 = between(XLO, XHI);
    const int32_t p1 = between(YLO, YHI);
    const int32_t rr = between(10, 24) * 16;
    gx[0] = p0 < XLO + rr ? XLO + rr : p0 > XHI - rr ? XHI - rr : p0;
    gy[0] = p1 < YLO + rr ? YLO + rr : p1 > YHI - rr ? YHI - rr : p1;
    gx[1] = between(2, 4) * 16;
    gx[2] = rr;
    ga = rndInt(4096);
    const int32_t sg = rndInt(2) == 0 ? 1 : -1;
    gb = sg * between(5000, 9000);
    gd = ((rr >> 4) * 13 * between(5, 9)) >> 4;
  } else if (k == DOTS) {
    gr = palm ? between(3, 5) : between(2, 3);
    gc = 210;
    gs = between(4, 8);
    setCurve(between(30, 80) * 16);
    gd = gs * 16;
  } else if (k == POUR) {
    int32_t best = 0;
    int32_t bi = 0;
    for (int32_t j = 0; j < 24; j++) {
      const int32_t x = between(4, 59);
      const int32_t y = between(4, 123);
      const int32_t v = HT[y * W + x];
      if (v > best) {
        best = v;
        bi = y * W + x;
      }
    }
    carry = 0;
    const int32_t gr2 = between(3, 4);
    grab(bi & (W - 1), bi >> 6, gr2);
    setCurve(between(30, 80) * 16);
    gd = (curveLen() * 30) >> 4;
    rate = carry / (gd > 0 ? gd : 1) + 1;
  } else if (k == LEVEL) {
    gr = between(8, 11);
    setCurve(between(20, 50) * 16);
    gd = (curveLen() * 28) >> 4;
  } else {
    gr = RMAX;
    gd = 6 * 110;
    lastWipe = stepN;
    gq = 10800 + rndInt(7200);
  }
  if (gd < 8) gd = 8;
}

static void lift() {
  gk = LIFT;
  gt = 0;
  gd = between(6, 30);
}

static void hand() {
  if (gk == LIFT) {
    gt++;
    if (gt >= gd) choose();
    return;
  }
  const int32_t u = (gt * 4096) / gd;
  const int32_t k = gk;
  if (k == STROKE || k == LEVEL || k == POUR) {
    int32_t x, y, dx, dy;
    bez(u, x, y, dx, dy);
    heading(dx, dy);
    const int32_t cx = (x + 8) >> 4;
    const int32_t cy = (y + 8) >> 4;
    if (k == STROKE) push(cx, cy, gr, gc);
    else if (k == LEVEL) level(cx, cy, gr, 2, -1);
    else {
      const int32_t a = carry < rate ? carry : rate;
      carry -= a;
      drop(cx, cy, a);
    }
  } else if (k == COMB) {
    int32_t x, y, dx, dy;
    bez(u, x, y, dx, dy);
    heading(dx, dy);
    for (int32_t f = -1; f <= 1; f++) {
      const int32_t ox = (-ty8 * gs * f) >> 4;
      const int32_t oy = (tx8 * gs * f) >> 4;
      push((x + ox + 8) >> 4, (y + oy + 8) >> 4, 1, gc);
    }
  } else if (k == SPIRAL) {
    const int32_t ang = (ga + ((gb * u) >> 12)) & 4095;
    const int32_t rr = gx[1] + (((gx[2] - gx[1]) * u) >> 12);
    const int32_t x = gx[0] + ((SIN[(ang + 1024) & 4095] * rr) >> 14);
    const int32_t y = gy[0] + ((SIN[ang] * rr) >> 14);
    const int32_t s = gb > 0 ? 1 : -1;
    heading(-SIN[ang] * s, SIN[(ang + 1024) & 4095] * s);
    push((x + 8) >> 4, (y + 8) >> 4, gr, gc);
  } else if (k == DOTS) {
    const int32_t per = 16;
    const int32_t j = gt / per;
    const int32_t ph = gt - j * per;
    if (ph < 9) {
      const int32_t uj = ((j * 2 + 1) * 4096) / (gs * 2);
      int32_t x, y, dx, dy;
      bez(uj, x, y, dx, dy);
      const int32_t r = 1 + ((gr - 1) * ph) / 8;
      push((x + 8) >> 4, (y + 8) >> 4, r, gc);
    }
  } else {
    const int32_t row = gt / 110;
    const int32_t ph = gt - row * 110;
    const int32_t to = totS / N;
    const int32_t y = 10 + row * 21 + ((SIN[(ph * 41 + row * 1365) & 4095] * 3) >> 14);
    const int32_t xx = (row & 1) ? 63 - (ph * 64) / 110 : (ph * 64) / 110;
    hx = (row & 1) ? -1 : 1;
    hy = 0;
    level(xx, y, RMAX, 1, to);
    level(xx, y + 10 > H - 1 ? H - 1 : y + 10, RMAX - 2, 1, to);
  }
  gt++;
  if (gt > gd) lift();
}

static void step() {
  stepN++;
  hand();
  relax();
  if (stepN % 15 == 0) recount();
}

static void begin() {
  seed = rnd32() | 1u;
  int32_t* h = HT;
  const int32_t d = depthOf();
  const int32_t p1 = rndInt(4096);
  const int32_t p2 = rndInt(4096);
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t s = SIN[(x * 37 + y * 11 + p1) & 4095] + SIN[(y * 23 - x * 19 + p2) & 4095];
      h[y * W + x] = d + ((s * d) >> 17);
    }
  }
  clearSpans(ALO, AHI);
  clearSpans(NLO, NHI);
  mark(ALO, AHI, 0, H - 1, 0, W - 1);
  stepN = 0;
  lastWipe = 0;
  gq = 7200 + rndInt(7200);
  recount();
  lift();
  for (int32_t s = 0; s < PRE; s++) step();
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
  {
    int32_t r = 32768, g = 32768, b = 32768;
    for (int32_t k = 0; k < NT; k++) {
      TR[k] = (int16_t)(r >> 7);
      TG[k] = (int16_t)(g >> 7);
      TB[k] = (int16_t)(b >> 7);
      r = (int32_t)(((int64_t)r * 64319) >> 16);
      g = (int32_t)(((int64_t)g * 63421) >> 16);
      b = (int32_t)(((int64_t)b * 61565) >> 16);
    }
    for (int32_t k = 0; k < NT; k++) {
      const int32_t op = 256 - TG[k];
      OPR[k] = (uint8_t)((70 * op) >> 8);
      OPG[k] = (uint8_t)((52 * op) >> 8);
      OPB[k] = (uint8_t)((36 * op) >> 8);
    }
  }
  {
    int32_t n = 0;
    for (int32_t r = 1; r <= RMAX; r++) {
      SOFF[r] = n;
      for (int32_t dy = -r; dy <= r; dy++) {
        for (int32_t dx = -r; dx <= r; dx++) {
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 > r * r + r) continue;
          SDX[n] = (int8_t)dx;
          SDY[n] = (int8_t)dy;
          if (d2 == 0) {
            STX[n] = 0;
            STY[n] = 0;
          } else {
            const int32_t l8 = isqrt(d2 << 16);
            const int32_t nx = (r + 1) * dx * 256;
            const int32_t ny = (r + 1) * dy * 256;
            STX[n] = (int8_t)((2 * nx + (nx >= 0 ? l8 : -l8)) / (2 * l8));
            STY[n] = (int8_t)((2 * ny + (ny >= 0 ? l8 : -l8)) / (2 * l8));
          }
          n++;
        }
      }
      SCNT[r] = n - SOFF[r];
    }
  }
  if (!HT) HT = grabMem<int32_t>(N);
  if (!VIG) VIG = grabMem<int16_t>(N);
  if (!GRN) GRN = grabMem<int8_t>(N);
  if (!ready()) {
    HT = nullptr;
    return;
  }
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = 2 * x - 63;
      const int32_t dy = 2 * y - 127;
      const int32_t r2 = dx * dx * 4 + dy * dy;
      VIG[y * W + x] = (int16_t)(256 - ((r2 * 60) >> 15));
      uint32_t s = (uint32_t)(y * W + x + 1) * 0x9e3779b1u;
      s ^= s >> 15;
      s *= 0x85ebca77u;
      s ^= s >> 13;
      s *= 0xc2b2ae3du;
      s ^= s >> 16;
      GRN[y * W + x] = (int8_t)((int32_t)((s >> 24) & 255) - 128);
    }
  }
  inited = false;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &palmK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &depthK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gritK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tintK, -1.0f, 1.0f, 2.0f / 48.0f);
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
  const int32_t* h = HT;
  int32_t LR, LG, LB;
  {
    const int32_t nR = 250, nG = 244, nB = 228;
    if (k4V < 0) {
      const int32_t a = -k4V;
      LR = nR + (((255 - nR) * a) >> 12);
      LG = nG + (((150 - nG) * a) >> 12);
      LB = nB + (((56 - nB) * a) >> 12);
    } else {
      LR = nR + (((150 - nR) * k4V) >> 12);
      LG = nG + (((204 - nG) * k4V) >> 12);
      LB = nB + (((255 - nB) * k4V) >> 12);
    }
  }
  const int32_t gam = grainOf();
  for (int32_t k = 0; k < NT; k++) {
    CR[k] = (uint8_t)((LR * TR[k]) >> 8);
    CG[k] = (uint8_t)((LG * TG[k]) >> 8);
    CB[k] = (uint8_t)((LB * TB[k]) >> 8);
  }
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t i = y * W + x;
      const int32_t v = h[i];
      const int32_t hl = x > 0 ? h[i - 1] : v;
      const int32_t hr = x < W - 1 ? h[i + 1] : v;
      const int32_t hu = y > 0 ? h[i - W] : v;
      const int32_t hd = y < H - 1 ? h[i + W] : v;
      // light spreads a little in the sand, so an LED sees its neighbours' depth too
      int32_t he = ((4 * v + hl + hr + hu + hd) >> 3) + ((GRN[i] * gam) >> 8);
      if (he < 0) he = 0;
      int32_t k = he >> 3;
      if (k > NT - 1) k = NT - 1;
      const int32_t vg = VIG[i];
      int32_t r = (CR[k] * vg) >> 8;
      int32_t g = (CG[k] * vg) >> 8;
      int32_t b = (CB[k] * vg) >> 8;
      int32_t e = 28 + ((hr - hl + hd - hu) >> 5);
      if (e < 0) e = 0;
      if (e > 64) e = 64;
      r += (OPR[k] * e) >> 7;
      g += (OPG[k] * e) >> 7;
      b += (OPB[k] * e) >> 7;
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}

}  // namespace LightTable
