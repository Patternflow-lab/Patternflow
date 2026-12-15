// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lens Graph
// Author:  patternflow-lab
// Lineage: the beta-skeleton (David Kirkpatrick and John Radke, 1985, year from memory), with the Gabriel graph at beta 1 (K. Ruben Gabriel and Robert Sokal, 1969, year from memory) and the relative neighbourhood graph at beta 2 (Godfried Toussaint, 1980, year from memory); the walk of the points and the drawing original, pattern round 334
// Twin:    incoming/pattern-study/patterns/lens-graph.js (the JavaScript is the source of truth)
//
// The device's copy of Lens Graph, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The walk, the graph and the drawing are integer arithmetic on small
// tables setup() builds: a 1024-step sine, a circle's half-width, a beta
// table, a spacing table, a line's cross-section, a point's profile and three
// colour ramps, about 16 KB of statics with the graph's tables, and one 24 KB
// scratch of three 64 by 128 byte planes (lens, line, point) from PFMem, taken
// once. After setup() no libm call runs and nothing is allocated.
//
// A frame clears the planes, strokes each live line (a few dozen steps, three
// or four reads across), fills each lens by scanline (a table read and two
// multiplies per disc per row, then a run of adds), and stamps each point as a
// 14 by 14 profile read. Then one pass over the 8192 LED reads the three planes
// and the ramps and writes the pixel. At the opening that is about 25 lines and
// 16 lenses; with 36 points and the thinnest lens it is about 95 lines, drawn
// dimmer, and only the lenses with a point near their rim are filled.
//
// The walk runs 30 steps a second whatever the frame rate. The graph is
// rebuilt every second step: a blocked pair costs one test, a joined pair one
// per point, about 5,000 tests at 36 points. The first update runs 400 steps
// (13 s) once, so the points open spread out for the knobs as they are. The
// clocks are 32-bit integers.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LensGraph {
const char* NAME = "Lens Graph";
const char* const KNOB_LABELS[4] = {"Lens", "Sites", "Relax", "Reach"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NP = 40;
constexpr int32_t TICK_US = 33333;
constexpr int PRE_TICKS = 400;
constexpr int MARG = 768;
constexpr int PN = 48;
constexpr int DN = 400;

// knobs, opening where the Lab opens them
float lens = 0.0f;
float sites = 2.0f;
float relax = 0.0f;
float reach = 0.06f;

int16_t SM[256];
uint16_t CIRC[257];
int16_t BETA[256];
int16_t HC[128];
int32_t SPC[NP + 1];
uint8_t PROF[PN];
uint8_t DOT[DN];
uint8_t LUT_L[768];
uint8_t LUT_E[768];
uint8_t LUT_D[768];
int16_t SINT[1024];
uint32_t PH_INC[8];

uint8_t* PL = nullptr;  // three planes of FRAME_W * FRAME_H: lens, line, point

bool ready = false;
int n = 0, B = 256, K16 = 0, hc = 0, wx = 16, wy = 16, rel = 0, cnt = 0;
int32_t px[NP], py[NP], vx[NP], vy[NP], ax[NP], ay[NP], Xw[NP], Yw[NP];
uint8_t vis[NP], heat[NP];
uint8_t ex[NP * NP], al[NP * NP], blk[NP * NP], prs[NP * NP], prb[NP * NP];
uint32_t rng = 1, ph[8];
int32_t acc = 0, tick = 0;
int cx[4], cy[4];

struct Lens {
  int c1x, c1y, c2x, c2y, R2, d2;
};

inline uint32_t rnd() {
  uint32_t s = rng;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  rng = s;
  return s;
}

inline int isqrt(int v) {
  if (v <= 0) return 0;
  int res = 0;
  int bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit != 0) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

void setup() {
  for (int i = 0; i < 256; i++) {
    const float t = (float)i / 255.0f;
    SM[i] = (int16_t)PFMath::ifloor(255.0f * t * t * (3.0f - 2.0f * t) + 0.5f);
  }
  for (int k = 0; k <= 256; k++) {
    const float u = (float)k / 256.0f;
    const float q = 1.0f - u * u;
    CIRC[k] = (uint16_t)PFMath::ifloor(256.0f * sqrtf(q > 0.0f ? q : 0.0f) + 0.5f);
  }
  for (int i = 0; i < 256; i++)
    BETA[i] = (int16_t)PFMath::ifloor(256.0f * powf(2.0f, -0.15f + (1.75f * (float)i) / 255.0f) + 0.5f);
  for (int i = 0; i < 128; i++) {
    const float b = (float)(128 + i) / 256.0f;
    const float q = 1.0f / (b * b) - 1.0f;
    HC[i] = (int16_t)PFMath::ifloor(128.0f * sqrtf(q > 0.0f ? q : 0.0f) + 0.5f);
  }
  for (int m = 1; m <= NP; m++) SPC[m] = isqrt(440401920 / m);
  for (int k = 0; k < PN; k++) {
    const float d = (float)k / 32.0f;
    float t = (1.45f - d) / 0.8f;
    t = t < 0.0f ? 0.0f : t > 1.0f ? 1.0f : t;
    PROF[k] = (uint8_t)PFMath::ifloor(255.0f * t * t * (3.0f - 2.0f * t) + 0.5f);
  }
  for (int k = 0; k < DN; k++) {
    const float r = sqrtf((float)k / 8.0f);
    float c = (3.0f - r) / 1.1f;
    c = c < 0.0f ? 0.0f : c > 1.0f ? 1.0f : c;
    c = c * c * (3.0f - 2.0f * c);
    float h = 1.0f - r / 6.5f;
    h = h < 0.0f ? 0.0f : h;
    const float halo = 0.34f * h * h;
    DOT[k] = (uint8_t)PFMath::ifloor(255.0f * (c > halo ? c : halo) + 0.5f);
  }
  for (int i = 0; i < 256; i++) {
    const float mn = (float)i / 110.0f;
    const float lv = powf(mn < 1.0f ? mn : 1.0f, 0.9f);
    LUT_L[i * 3] = (uint8_t)PFMath::ifloor(104.0f * lv + 0.5f);
    LUT_L[i * 3 + 1] = (uint8_t)PFMath::ifloor(70.0f * lv + 0.5f);
    LUT_L[i * 3 + 2] = (uint8_t)PFMath::ifloor(196.0f * lv + 0.5f);
    const float t = (float)i / 255.0f;
    const float m = t * t;
    const float ev = powf(t, 0.75f);
    LUT_E[i * 3] = (uint8_t)PFMath::ifloor((0.0f + 96.0f * m) * ev + 0.5f);
    LUT_E[i * 3 + 1] = (uint8_t)PFMath::ifloor((150.0f + 92.0f * m) * ev + 0.5f);
    LUT_E[i * 3 + 2] = (uint8_t)PFMath::ifloor((156.0f + 30.0f * m) * ev + 0.5f);
    const float dv = powf(t, 0.6f);
    float h = (t - 0.82f) / 0.18f;
    h = h < 0.0f ? 0.0f : h > 1.0f ? 1.0f : h;
    const float u = powf(t, 0.7f);
    LUT_D[i * 3] = (uint8_t)PFMath::ifloor(((120.0f + 135.0f * u) * (1.0f - h) + 255.0f * h) * dv + 0.5f);
    LUT_D[i * 3 + 1] = (uint8_t)PFMath::ifloor(((48.0f + 128.0f * u) * (1.0f - h) + 196.0f * h) * dv + 0.5f);
    LUT_D[i * 3 + 2] = (uint8_t)PFMath::ifloor(((6.0f + 34.0f * u) * (1.0f - h) + 96.0f * h) * dv + 0.5f);
  }
  for (int i = 0; i < 1024; i++)
    SINT[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  static const int PERIOD_X[4] = {61, 83, 47, 71};
  static const int PERIOD_Y[4] = {53, 97, 67, 79};
  for (int k = 0; k < 4; k++) {
    PH_INC[k] = (uint32_t)(4294967296ULL / (uint64_t)(PERIOD_X[k] * 30));
    PH_INC[4 + k] = (uint32_t)(4294967296ULL / (uint64_t)(PERIOD_Y[k] * 30));
  }
  PL = (uint8_t*)PFMem::alloc(3 * FRAME_W * FRAME_H);
  memset(blk, 255, sizeof(blk));
}

// the emptiest of eight random spots among the first c points
inline void place(int i, int c) {
  int bx = 0, by = 0, bd = -1;
  for (int k = 0; k < 8; k++) {
    const int x = MARG + (int)(((rnd() >> 16) * (uint32_t)(FRAME_W * 256 - 2 * MARG)) >> 16);
    const int y = MARG + (int)(((rnd() >> 16) * (uint32_t)(FRAME_H * 256 - 2 * MARG)) >> 16);
    int m = 0x7fffffff;
    for (int j = 0; j < c; j++) {
      if (j == i) continue;
      const int dx = px[j] - x;
      const int dy = py[j] - y;
      const int d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    if (m > bd) {
      bd = m;
      bx = x;
      by = y;
    }
  }
  px[i] = bx;
  py[i] = by;
  const int k = SPC[n] >> 4;
  vx[i] = (((int)(((rnd() >> 16) * (uint32_t)(2 * k + 1)) >> 16)) - k) * 2;
  vy[i] = (((int)(((rnd() >> 16) * (uint32_t)(2 * k + 1)) >> 16)) - k) * 2;
}

inline void weigh() {
  for (int i = 0; i < NP; i++) {
    Xw[i] = (px[i] * wx) >> 8;
    Yw[i] = (py[i] * wy) >> 8;
  }
}

// the lens of points i and j in the weighted plane (Q4): two centres and the squared radius
inline void lensOf(int i, int j, Lens& g) {
  const int x0 = Xw[i];
  const int y0 = Yw[i];
  const int dx = Xw[j] - x0;
  const int dy = Yw[j] - y0;
  const int d2 = dx * dx + dy * dy;
  if (B >= 256) {
    const int tB = B >> 1;
    const int tA = 256 - tB;
    g.c1x = x0 + ((tA * dx) >> 8);
    g.c1y = y0 + ((tA * dy) >> 8);
    g.c2x = x0 + ((tB * dx) >> 8);
    g.c2y = y0 + ((tB * dy) >> 8);
    g.R2 = (int)(((int64_t)d2 * (int64_t)(B * B)) >> 18);
  } else {
    const int mx = x0 + (dx >> 1);
    const int my = y0 + (dy >> 1);
    const int ox = (hc * -dy) >> 8;
    const int oy = (hc * dx) >> 8;
    g.c1x = mx + ox;
    g.c1y = my + oy;
    g.c2x = mx - ox;
    g.c2y = my - oy;
    g.R2 = (int)(((int64_t)d2 * (int64_t)K16) >> 16);
  }
  g.d2 = d2;
}

// Rebuild the graph: a pair is joined when no other point is inside its lens.
void buildGraph() {
  Lens g;
  weigh();
  for (int j = n; j < NP; j++)
    for (int i = 0; i < j; i++) ex[i * NP + j] = 0;
  for (int i = 0; i < n; i++) {
    for (int j = i + 1; j < n; j++) {
      const int idx = i * NP + j;
      const int was = ex[idx];
      lensOf(i, j, g);
      const int R2 = g.R2;
      if (g.d2 < 256) {
        ex[idx] = 0;
        continue;
      }
      // a joined pair gives way 3% inside the rim, a blocked one joins 3% outside it
      const int T = was ? R2 - (R2 >> 5) : R2 + (R2 >> 5);
      const int b = blk[idx];
      if (b < n && b != i && b != j) {
        const int ux = Xw[b] - g.c1x;
        const int uy = Yw[b] - g.c1y;
        const int vx2 = Xw[b] - g.c2x;
        const int vy2 = Yw[b] - g.c2y;
        const int e1 = ux * ux + uy * uy;
        const int e2 = vx2 * vx2 + vy2 * vy2;
        if ((e1 > e2 ? e1 : e2) < T) {
          ex[idx] = 0;
          continue;
        }
      }
      int best = 0x7fffffff, bestR = -1;
      bool hit = false;
      for (int r = 0; r < n; r++) {
        if (r == i || r == j) continue;
        const int ux = Xw[r] - g.c1x;
        const int uy = Yw[r] - g.c1y;
        const int vx2 = Xw[r] - g.c2x;
        const int vy2 = Yw[r] - g.c2y;
        const int e1 = ux * ux + uy * uy;
        const int e2 = vx2 * vx2 + vy2 * vy2;
        const int m = e1 > e2 ? e1 : e2;
        if (m < T) {
          blk[idx] = (uint8_t)r;
          hit = true;
          break;
        }
        if (m < best) {
          best = m;
          bestR = r;
        }
      }
      if (hit) {
        ex[idx] = 0;
        continue;
      }
      ex[idx] = 1;
      prb[idx] = bestR < 0 ? 255 : (uint8_t)bestR;
      int p = 0;
      if (bestR >= 0) {
        const int u = R2 >> 6;
        if (u > 0 && best < R2 + (R2 >> 1)) {
          p = ((3 * u - 2 * (best >> 6)) * 255) / u;
          p = p < 0 ? 0 : p > 255 ? 255 : p;
        }
      }
      prs[idx] = (uint8_t)p;
    }
  }
}

// One step of the walk, 1/30 s.
void step() {
  const int s = SPC[n];
  const int relP = rel > 0 ? rel : 0;
  const int relN = rel < 0 ? -rel : 0;
  int Rr = (s * (128 + ((115 * relP) >> 8))) >> 8;
  if (Rr < 2560) Rr = 2560;
  const int Kr = (2048 * (256 + ((384 * relP) >> 8))) >> 8;
  for (int i = 0; i < n; i++) {
    ax[i] = 0;
    ay[i] = 0;
  }
  // the four centres drift on paths that never close
  for (int k = 0; k < 8; k++) ph[k] += PH_INC[k];
  for (int k = 0; k < 4; k++) {
    cx[k] = 8192 + ((5632 * (int)SINT[ph[k] >> 22]) >> 14);
    cy[k] = 16384 + ((12800 * (int)SINT[ph[4 + k] >> 22]) >> 14);
  }
  const int Rr2 = Rr * Rr;
  for (int i = 0; i < n; i++) {
    for (int j = i + 1; j < n; j++) {
      int dx = px[j] - px[i];
      const int dy = py[j] - py[i];
      int d2 = dx * dx + dy * dy;
      if (d2 >= Rr2) continue;
      if (d2 == 0) {
        dx = 1;
        d2 = 1;
      }
      int d = isqrt(d2);
      if (d == 0) d = 1;
      const int f = (Kr * (Rr - d)) / Rr;
      const int fx = (f * dx) / d;
      const int fy = (f * dy) / d;
      ax[i] -= fx;
      ay[i] -= fy;
      ax[j] += fx;
      ay[j] += fy;
    }
  }
  if (relN > 0) {
    const int kc = (64 * relN) >> 8;
    for (int i = 0; i < n; i++) {
      int bd = 0x7fffffff, bk = 0;
      for (int k = 0; k < 4; k++) {
        const int dx = cx[k] - px[i];
        const int dy = cy[k] - py[i];
        const int d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          bk = k;
        }
      }
      ax[i] += ((cx[bk] - px[i]) * kc) >> 10;
      ay[i] += ((cy[bk] - py[i]) * kc) >> 10;
    }
  }
  const int K = (s * 15) >> 9;
  const int xmax = FRAME_W * 256 - MARG;
  const int ymax = FRAME_H * 256 - MARG;
  for (int i = 0; i < n; i++) {
    int u = vx[i];
    int v = vy[i];
    u += (ax[i] * 1092) >> 15;
    v += (ay[i] * 1092) >> 15;
    u += (int)(((rnd() >> 16) * (uint32_t)(2 * K + 1)) >> 16) - K;
    v += (int)(((rnd() >> 16) * (uint32_t)(2 * K + 1)) >> 16) - K;
    u -= (u * 41) / 1024;
    v -= (v * 41) / 1024;
    int x = px[i] + ((u * 1092) >> 15);
    int y = py[i] + ((v * 1092) >> 15);
    if (x < MARG) {
      x = 2 * MARG - x;
      u = u < 0 ? -u : u;
    } else if (x > xmax) {
      x = 2 * xmax - x;
      u = u > 0 ? -u : u;
    }
    if (y < MARG) {
      y = 2 * MARG - y;
      v = v < 0 ? -v : v;
    } else if (y > ymax) {
      y = 2 * ymax - y;
      v = v > 0 ? -v : v;
    }
    px[i] = x;
    py[i] = y;
    vx[i] = u;
    vy[i] = v;
  }
}

inline void tickOnce() {
  step();
  tick++;
  if ((tick & 1) == 0) buildGraph();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lens, -0.15f, 1.6f, 1.75f / 48.0f);
  PFParams::apply(input, 1, &sites, 1.5f, 4.5f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &relax, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &reach, -1.0f, 1.0f, 2.0f / 48.0f);
  const float k0 = lens < -0.15f ? -0.15f : lens > 1.6f ? 1.6f : lens;
  int bi = PFMath::ifloor((k0 + 0.15f) * (255.0f / 1.75f) + 0.5f);
  bi = bi < 0 ? 0 : bi > 255 ? 255 : bi;
  B = BETA[bi];
  if (B < 256) {
    K16 = 1073741824 / (B * B);
    hc = HC[B - 128];
  }
  const float k1 = sites < 1.5f ? 1.5f : sites > 4.5f ? 4.5f : sites;
  const int nn = PFMath::ifloor(k1 * 8.0f + 0.5f);
  const float k2 = relax < -1.0f ? -1.0f : relax > 1.0f ? 1.0f : relax;
  rel = PFMath::ifloor(k2 * 256.0f);
  const float k3 = reach < -1.0f ? -1.0f : reach > 1.0f ? 1.0f : reach;
  const int re = PFMath::ifloor(k3 * 256.0f);
  wx = 16 + (re > 0 ? (re * 48) >> 8 : 0);
  wy = 16 + (re < 0 ? (-re * 48) >> 8 : 0);
  const int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);

  if (!ready) {
    ready = true;
    rng = esp_random();
    if (rng == 0) rng = 0x9e3779b9u;
    n = nn;
    for (int k = 0; k < 8; k++) ph[k] = rnd();
    for (int i = 0; i < NP; i++) place(i, i < n ? i : n);
    for (int i = 0; i < n; i++) vis[i] = 255;
    for (int t = 0; t < PRE_TICKS; t++) step();
    buildGraph();
    int c = 0;
    for (int i = 0; i < NP; i++)
      for (int j = i + 1; j < NP; j++) {
        al[i * NP + j] = ex[i * NP + j] ? 255 : 0;
        c += ex[i * NP + j];
      }
    cnt = c;
    return;
  }

  if (nn > n) {
    for (int i = n; i < nn; i++)
      if (vis[i] == 0) place(i, i);
  }
  n = nn;

  acc += us > 100000 ? 100000 : us;
  int ticks = 0;
  while (acc >= TICK_US && ticks < 4) {
    acc -= TICK_US;
    tickOnce();
    ticks++;
  }
  if (ticks == 4 && acc >= TICK_US) acc = 0;

  const int inc = (us * 1337) >> 20;
  const int dec = (us * 1050) >> 20;
  const int vi = (us * 667) >> 20;
  for (int i = 0; i < NP; i++) {
    const int v = vis[i];
    if (i < n) vis[i] = (uint8_t)(v + vi > 255 ? 255 : v + vi);
    else vis[i] = (uint8_t)(v - vi < 0 ? 0 : v - vi);
  }
  int c = 0;
  for (int i = 0; i < NP; i++) {
    for (int j = i + 1; j < NP; j++) {
      const int idx = i * NP + j;
      const int a = al[idx];
      if (ex[idx]) al[idx] = (uint8_t)(a + inc > 255 ? 255 : a + inc);
      else if (a > 0) al[idx] = (uint8_t)(a - dec < 0 ? 0 : a - dec);
      if (al[idx]) c++;
    }
  }
  cnt = c;
}

// Fill the lens whose centres and squared radius are in g (weighted plane, Q4) into the lens plane: `add` inside, `rim` along its outline.
void paintLens(const Lens& g, int add, int rim) {
  uint8_t* LP = PL;
  const int R = isqrt(g.R2);
  if (R <= 0) return;
  const int cx1 = (g.c1x * 256) / wx;
  const int cy1 = (g.c1y * 256) / wy;
  const int cx2 = (g.c2x * 256) / wx;
  const int cy2 = (g.c2y * 256) / wy;
  const int Rx = (R * 256) / wx;
  const int Ry = (R * 256) / wy;
  if (Ry < 1) return;
  const int IRy = 16777216 / Ry;
  const int top = (cy1 > cy2 ? cy1 : cy2) - Ry;
  const int bot = (cy1 < cy2 ? cy1 : cy2) + Ry;
  int y0 = (top + 127) >> 8;
  int y1 = ((bot + 127) >> 8) - 1;
  y0 = y0 < 0 ? 0 : y0;
  y1 = y1 > FRAME_H - 1 ? FRAME_H - 1 : y1;
  int pl = -1, pr = -1, lastY = -1, lastS = 0, lastE = 0;
  for (int y = y0; y <= y1; y++) {
    const int yc = y * 256 + 128;
    int a1 = yc - cy1;
    a1 = a1 < 0 ? -a1 : a1;
    int a2 = yc - cy2;
    a2 = a2 < 0 ? -a2 : a2;
    if (a1 >= Ry || a2 >= Ry) continue;
    const int h1 = (Rx * (int)CIRC[(a1 * IRy) >> 16]) >> 8;
    const int h2 = (Rx * (int)CIRC[(a2 * IRy) >> 16]) >> 8;
    const int l1 = cx1 - h1;
    const int l2 = cx2 - h2;
    const int r1 = cx1 + h1;
    const int r2 = cx2 + h2;
    const int xl = l1 > l2 ? l1 : l2;
    const int xr = r1 < r2 ? r1 : r2;
    if (xl >= xr) continue;
    int xs = (xl + 127) >> 8;
    int xe = ((xr + 127) >> 8) - 1;
    const bool cutL = xs < 0;
    const bool cutR = xe > FRAME_W - 1;
    xs = xs < 0 ? 0 : xs;
    xe = xe > FRAME_W - 1 ? FRAME_W - 1 : xe;
    if (xs > xe) continue;
    uint8_t* row = LP + y * FRAME_W;
    for (int x = xs; x <= xe; x++) {
      const int v = row[x] + add;
      row[x] = (uint8_t)(v > 255 ? 255 : v);
    }
    if (rim > 0) {
      if (pl < 0) {
        for (int x = xs; x <= xe; x++) {
          const int v = row[x] + rim;
          row[x] = (uint8_t)(v > 255 ? 255 : v);
        }
      } else {
        if (!cutL) {
          const int a = pl < xs ? pl : xs;
          const int b = pl < xs ? xs : pl;
          for (int x = a; x <= b; x++) {
            const int v = row[x] + rim;
            row[x] = (uint8_t)(v > 255 ? 255 : v);
          }
        }
        if (!cutR) {
          const int a = pr < xe ? pr : xe;
          const int b = pr < xe ? xe : pr;
          for (int x = a; x <= b; x++) {
            const int v = row[x] + rim;
            row[x] = (uint8_t)(v > 255 ? 255 : v);
          }
        }
      }
    }
    pl = xs;
    pr = xe;
    lastY = y;
    lastS = xs;
    lastE = xe;
  }
  if (rim > 0 && lastY >= 0) {
    uint8_t* row = LP + lastY * FRAME_W;
    for (int x = lastS; x <= lastE; x++) {
      const int v = row[x] + rim;
      row[x] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

// A line about 2 LED thick with soft shoulders, from (x0, y0) to (x1, y1) in Q8 LED, strength a, kept as the brightest of what is already there.
void stroke(int x0, int y0, int x1, int y1, int a) {
  uint8_t* EP = PL + FRAME_W * FRAME_H;
  const int dx = x1 - x0;
  const int dy = y1 - y0;
  const int adx = dx < 0 ? -dx : dx;
  const int ady = dy < 0 ? -dy : dy;
  if (adx == 0 && ady == 0) return;
  const int len = isqrt(dx * dx + dy * dy);
  if (adx >= ady) {
    int ax0 = x0, ay0 = y0, bx = x1, by = y1;
    if (ax0 > bx) {
      ax0 = x1;
      ay0 = y1;
      bx = x0;
      by = y0;
    }
    const int cosq = (adx * 256) / len;
    const int slope = ((by - ay0) * 32768) / (bx - ax0);
    const int reach = 95027 / cosq;  // 1.45 LED across the line, as a distance along the column, Q8
    int i0 = ax0 >> 8;
    int i1 = bx >> 8;
    i0 = i0 < 0 ? 0 : i0;
    i1 = i1 > FRAME_W - 1 ? FRAME_W - 1 : i1;
    for (int ix = i0; ix <= i1; ix++) {
      int u = ix * 256 + 128;
      u = u < ax0 ? ax0 : u > bx ? bx : u;
      const int m = ay0 + (((u - ax0) * slope) >> 15);
      const int j1 = (m + reach) >> 8;
      for (int iy = (m - reach) >> 8; iy <= j1; iy++) {
        if (iy < 0 || iy > FRAME_H - 1) continue;
        int v = iy * 256 + 128 - m;
        v = v < 0 ? -v : v;
        if (v > reach) continue;
        const int pd = (v * cosq) >> 11;
        if (pd >= PN) continue;
        const int val = ((int)PROF[pd] * a) >> 8;
        uint8_t* k = EP + iy * FRAME_W + ix;
        if (val > *k) *k = (uint8_t)val;
      }
    }
  } else {
    int ax0 = x0, ay0 = y0, bx = x1, by = y1;
    if (ay0 > by) {
      ax0 = x1;
      ay0 = y1;
      bx = x0;
      by = y0;
    }
    const int sinq = (ady * 256) / len;
    const int slope = ((bx - ax0) * 32768) / (by - ay0);
    const int reach = 95027 / sinq;
    int j0 = ay0 >> 8;
    int j1 = by >> 8;
    j0 = j0 < 0 ? 0 : j0;
    j1 = j1 > FRAME_H - 1 ? FRAME_H - 1 : j1;
    for (int iy = j0; iy <= j1; iy++) {
      int u = iy * 256 + 128;
      u = u < ay0 ? ay0 : u > by ? by : u;
      const int m = ax0 + (((u - ay0) * slope) >> 15);
      const int i1 = (m + reach) >> 8;
      for (int ix = (m - reach) >> 8; ix <= i1; ix++) {
        if (ix < 0 || ix > FRAME_W - 1) continue;
        int v = ix * 256 + 128 - m;
        v = v < 0 ? -v : v;
        if (v > reach) continue;
        const int pd = (v * sinq) >> 11;
        if (pd >= PN) continue;
        const int val = ((int)PROF[pd] * a) >> 8;
        uint8_t* k = EP + iy * FRAME_W + ix;
        if (val > *k) *k = (uint8_t)val;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  uint8_t* LP = PL;
  uint8_t* EP = PL + FRAME_W * FRAME_H;
  uint8_t* DP = PL + 2 * FRAME_W * FRAME_H;
  memset(PL, 0, 3 * FRAME_W * FRAME_H);
  memset(heat, 0, sizeof(heat));
  weigh();
  Lens g;
  // a dense graph is drawn dimmer, so that a tangle of lines does not glare
  int over = cnt - 50;
  over = over < 0 ? 0 : over > 70 ? 70 : over;
  const int gain = 256 - ((over * 3) >> 1);
  const int sc = 256 + (((n - 12) * 96) / 24);

  for (int i = 0; i < NP; i++) {
    for (int j = i + 1; j < NP; j++) {
      const int idx = i * NP + j;
      const int a0 = al[idx];
      if (a0 == 0) continue;
      const int vm = vis[i] < vis[j] ? vis[i] : vis[j];
      const int a = ((int)SM[a0] * vm) >> 8;
      if (a == 0) continue;
      lensOf(i, j, g);
      int p, hot;
      if (ex[idx]) {
        p = ((int)prs[idx] * a) >> 8;
        hot = prb[idx];
      } else {
        p = a;
        hot = blk[idx];
      }
      if (hot < NP && p > heat[hot]) heat[hot] = (uint8_t)p;
      const int add = (10 * (256 + p) * a) >> 16;
      const int rim = p > 60 ? (56 * (p - 60) * a) >> 16 : 0;
      if ((add > 0 || rim > 0) && (cnt <= 56 || p >= 40)) paintLens(g, add, rim);
      stroke(px[i], py[i], px[j], py[j], ((a - ((a * p) >> 10)) * gain) >> 8);
    }
  }

  for (int i = 0; i < NP; i++) {
    const int vs = vis[i];
    if (vs == 0) continue;
    const int x = px[i];
    const int y = py[i];
    const int sh = ((256 - (heat[i] >> 2)) * sc) >> 8;
    const int cX = x >> 8;
    const int cY = y >> 8;
    for (int iy = cY - 7; iy <= cY + 6; iy++) {
      if (iy < 0 || iy > FRAME_H - 1) continue;
      const int ddy = iy * 256 + 128 - y;
      for (int ix = cX - 7; ix <= cX + 6; ix++) {
        if (ix < 0 || ix > FRAME_W - 1) continue;
        const int ddx = ix * 256 + 128 - x;
        const int k = (ddx * ddx + ddy * ddy) >> 13;
        const int q = (k * sh) >> 8;
        if (q >= DN) continue;
        const int v = ((int)DOT[q] * vs) >> 8;
        uint8_t* o = DP + iy * FRAME_W + ix;
        if (v > *o) *o = (uint8_t)v;
      }
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int k = y * FRAME_W + x;
      const int l = LP[k];
      const int e = EP[k];
      const int d = DP[k];
      int r = 3, gg = 5, b = 22;
      if (l) {
        r += LUT_L[l * 3];
        gg += LUT_L[l * 3 + 1];
        b += LUT_L[l * 3 + 2];
      }
      if (e) {
        const int ee = d ? (e * (255 - d)) >> 8 : e;
        r += LUT_E[ee * 3];
        gg += LUT_E[ee * 3 + 1];
        b += LUT_E[ee * 3 + 2];
      }
      if (d) {
        r += LUT_D[d * 3];
        gg += LUT_D[d * 3 + 1];
        b += LUT_D[d * 3 + 2];
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(gg > 255 ? 255 : gg), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace LensGraph
