// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cord Board
// Author:  patternflow-lab
// Lineage: original, pattern round 545; the manual cord switchboard, where a calling line lights its lamp and an operator joins it to the called line with a pair of weighted cords from the keyshelf
// Twin:    incoming/pattern-study/patterns/cord-board.js (the JavaScript is the source of truth)
//
// The device's copy of Cord Board, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The board runs 30 ticks a second: a call
// queue, twelve cord pairs stepping through their states, and a damped swing
// for each of the 24 cords. A frame copies the board drawn at load, adds the
// glow of the lit lamps from an 8 x 8 table, and draws each cord that is up,
// the oldest call first, as a quadratic curve cut into at most 40 straight pieces. A piece is
// stepped along its longer axis, one row or column at a time, and each step
// paints four LEDs across the cord from a cross-section table of coverage and
// shade, once for the shadow and once for the cloth. No libm call runs after
// setup(), nothing is allocated after it, and the frame and the board come
// from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CordBoard {
const char* NAME = "Cord Board";
const char* const KNOB_LABELS[4] = {"Rush", "Towns", "Tidy", "Sag"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 1200;
constexpr int JC = 12, JR = 16, NJ = JC * JR;
constexpr int NP = 12;
constexpr int SHELF = 104;
constexpr int32_t LIFT = 13;
constexpr int32_t DROP = 26;
constexpr int32_t HW = 282;
static const int32_t CLOTH[18] = {214, 34, 40, 26, 150, 72, 226, 150, 34, 40, 84, 212, 214, 200, 168, 160, 52, 150};

static inline int32_t jx(int32_t c) { return 4 + c * 5; }
static inline int32_t jy(int32_t r) { return 6 + r * 6; }
static inline int32_t hx(int32_t p, int32_t k) { return 2 + p * 5 + k * 2; }

// knobs, opening where the Lab opens them
float rushK = 0.0f;
float townsK = 2.0f;
float tidyK = 0.0f;
float sagK = 0.06f;

static int32_t SIN[1024];
static int32_t RATE[513];
static int32_t COV[64], LUM[64], GLOW[64];
static bool tabled = false;

static uint8_t* BG = nullptr;
static uint8_t* FB = nullptr;

static int init = 0;
static int32_t acc = 0, tk = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static uint8_t busy[NJ];
static int32_t lampT[NJ];
static int32_t qj[64];
static int32_t qn = 0;
static int32_t st[NP], pa[NP], pb[NP], tm[NP];
static int32_t uu[NP * 2], sw[NP * 2], sv[NP * 2];
static uint8_t sup[NP * 2];
static int32_t t0[NP];
static int32_t ORD[NP];
static int32_t ph1 = 0, ph2 = 0, burstT = 0, burstN = 0;
static int32_t PT[2];
static int32_t XS[40], YS[40];

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  {
    int32_t v = 327 * 256;
    for (int i = 0; i <= 512; i++) {
      RATE[i] = v >> 8;
      v = (int32_t)(((int64_t)v * 65929) >> 16);
    }
  }
  for (int b = 0; b < 16; b++) {
    const int32_t f = b * 16 + 8;
    for (int i = 0; i < 4; i++) {
      const int32_t lo = (i - 1) * 256 - f, hi = lo + 256;
      const int32_t ov = (hi < HW ? hi : HW) - (lo > -HW ? lo : -HW);
      COV[b * 4 + i] = ov <= 0 ? 0 : ov > 255 ? 255 : ov;
      const int32_t uq = ((lo + 128) * 256) / HW;
      int32_t l = 150 - ((uq * 80) >> 8);
      if (uq > -200 && uq < -60) l += 50;
      LUM[b * 4 + i] = l < 40 ? 40 : l > 255 ? 255 : l;
    }
  }
  for (int oy = -3; oy <= 4; oy++)
    for (int ox = -3; ox <= 4; ox++) {
      const int32_t dx = 2 * ox - 1, dy = 2 * oy - 1;
      const int32_t d2 = dx * dx + dy * dy;
      const int32_t g = 2600 / (8 + d2) - 26;
      GLOW[(oy + 3) * 8 + ox + 3] = g > 0 ? g : 0;
    }
  tabled = true;
}

static inline void bgpx(int x, int y, int r, int g, int b) {
  const int q = (y * W + x) * 3;
  BG[q] = (uint8_t)r;
  BG[q + 1] = (uint8_t)g;
  BG[q + 2] = (uint8_t)b;
}

// the board, the jacks, the dark lamps and the shelf, drawn once
static void background() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      int32_t r, g, b;
      if (y < SHELF) {
        const int32_t gr = (sinq(x * 61 + (sinq(y * 5 + x * 17) >> 9)) >> 11) + (sinq(x * 23 + y * 2) >> 12);
        const int32_t lift = y < 2 ? 18 - y * 8 : 0;
        r = 22 + gr + lift;
        g = 13 + (gr >> 1) + (lift >> 1);
        b = 8 + (gr >> 2) + (lift >> 2);
      } else if (y == SHELF) {
        r = 84; g = 56; b = 32;
      } else if (y == SHELF + 1) {
        r = 50; g = 33; b = 20;
      } else if (y < 122) {
        const int32_t t = y - SHELF;
        r = 34 + t; g = 23 + ((t * 5) >> 3); b = 15 + (t >> 1);
      } else if (y == 122) {
        r = 104; g = 70; b = 42;
      } else {
        r = 46; g = 30; b = 18;
      }
      bgpx(x, y, r < 0 ? 0 : r, g < 0 ? 0 : g, b < 0 ? 0 : b);
    }
  for (int r = 0; r < JR; r++)
    for (int c = 0; c < JC; c++) {
      const int x = jx(c), y = jy(r);
      bgpx(x, y, 70, 68, 64); bgpx(x + 1, y, 48, 47, 44); bgpx(x, y + 1, 44, 43, 40); bgpx(x + 1, y + 1, 8, 8, 9);
      bgpx(x, y - 2, 40, 26, 12); bgpx(x + 1, y - 2, 34, 22, 10); bgpx(x, y - 1, 32, 20, 9); bgpx(x + 1, y - 1, 28, 18, 8);
    }
  for (int p = 0; p < NP; p++) {
    bgpx(3 + p * 5, 117, 14, 10, 7); bgpx(4 + p * 5, 117, 10, 7, 5);
  }
}

static void reset() {
  init = 0;
  acc = 0;
  tk = 0;
  k1 = 0; k2 = 512; k3 = 0; k4 = 15;
  qn = 0;
  for (int j = 0; j < NJ; j++) { busy[j] = 0; lampT[j] = -1; }
  for (int p = 0; p < NP; p++) { st[p] = 0; pa[p] = 0; pb[p] = 0; tm[p] = 0; t0[p] = 0; }
  for (int i = 0; i < NP * 2; i++) { uu[i] = 0; sw[i] = 0; sv[i] = 0; sup[i] = 0; }
  ph1 = ph2 = burstT = burstN = 0;
}

void setup() {
  if (!tabled) tables();
  if (!BG) BG = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (BG && FB) reset();
}

static bool ready() { return BG && FB; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static void enqueue(int32_t j) {
  if (busy[j] || qn >= 64) return;
  busy[j] = 1;
  lampT[j] = tk;
  qj[qn++] = j;
}

static void kick(int i, int32_t lo, int32_t span) {
  const int32_t k = lo + rndi(span);
  sv[i] += rndi(2) ? k : -k;
}

// the free pair an operator picks for a calling line in column c, or -1
static int32_t pickPair(int32_t c) {
  const int32_t tq = k3 + 256;
  const int32_t wd = tq >> 1, rr = 528 - tq;
  const int32_t maxd = 1 + (((512 - tq) * (512 - tq)) >> 15);
  int32_t best = -1, bc = 0x7fffffff;
  for (int32_t p = 0; p < NP; p++) {
    const int32_t n = rndi(rr);
    if (st[p] != 0) continue;
    const int32_t d = p > c ? p - c : c - p;
    if (d > maxd) continue;
    const int32_t cost = d * wd + n;
    if (cost < bc) {
      bc = cost;
      best = p;
    }
  }
  return best;
}

// the line a caller asks for: mostly in its own town
static int32_t pickCalled(int32_t a) {
  const int32_t towns = 1 + ((k2 + 128) >> 8);
  const int32_t ta = ((a % JC) * towns) / JC;
  const int32_t c0 = (ta * JC + towns - 1) / towns, c1 = ((ta + 1) * JC + towns - 1) / towns;
  const bool local = towns == 1 || rndi(100) >= 8;
  for (int k = 0; k < 16; k++) {
    int32_t b;
    if (local) { const int32_t c = c0 + rndi(c1 - c0); const int32_t r = rndi(JR); b = r * JC + c; }
    else b = rndi(NJ);
    if (b == a || busy[b]) continue;
    return b;
  }
  return -1;
}

static void tick() {
  tk++;
  ph1 = (ph1 + 13) & 0xffff;
  ph2 = (ph2 + 36) & 0xffff;
  const int32_t day = 256 + ((sinq(ph1 >> 6) * 92) >> 14) + ((sinq(ph2 >> 6) * 44) >> 14);
  const int32_t lam = (RATE[k1 + 256] * day) >> 8;
  if ((int32_t)(rnd32() >> 16) < lam) enqueue(rndi(NJ));
  if (tk >= burstT) {
    burstT = tk + 2100 + rndi(3600);
    burstN = 5 + rndi(6);
  }
  if (burstN > 0 && (tk & 3) == 0) {
    burstN--;
    enqueue(rndi(NJ));
  }
  for (int32_t i = 0; i < qn && i < 3; i++) {
    const int32_t j = qj[i];
    if (tk - lampT[j] < 12) break;
    const int32_t p = pickPair(j % JC);
    if (p < 0) continue;
    for (int32_t k = i; k < qn - 1; k++) qj[k] = qj[k + 1];
    qn--;
    st[p] = 1;
    pa[p] = j;
    pb[p] = -1;
    t0[p] = tk;
    break;
  }
  for (int p = 0; p < NP; p++) {
    const int f = p * 2, b = f + 1;
    switch (st[p]) {
      case 1:
        uu[f] += LIFT;
        if (uu[f] >= 256) {
          uu[f] = 256;
          lampT[pa[p]] = -1;
          kick(f, 90, 140);
          st[p] = 2;
          tm[p] = 15 + rndi(30);
        }
        break;
      case 2:
        if (--tm[p] <= 0) {
          const int32_t c = pickCalled(pa[p]);
          if (c < 0) {
            st[p] = 5;
            tm[p] = 8;
            sup[f] = 1;
          } else {
            busy[c] = 1;
            pb[p] = c;
            st[p] = 3;
          }
        }
        break;
      case 3:
        uu[b] += LIFT;
        if (uu[b] >= 256) {
          uu[b] = 256;
          kick(b, 90, 140);
          st[p] = 4;
          tm[p] = 150 + rndi(450);
        }
        break;
      case 4:
        if (--tm[p] <= 0) {
          st[p] = 5;
          tm[p] = 10 + rndi(24);
          sup[f] = 1;
          sup[b] = pb[p] >= 0 ? 1 : 0;
        }
        break;
      case 5:
        if (--tm[p] <= 0) {
          st[p] = 6;
          kick(f, 40, 80);
          kick(b, 40, 80);
        }
        break;
      case 6:
        uu[f] -= DROP;
        uu[b] -= DROP;
        if (uu[f] <= 0 && uu[b] <= 0) {
          uu[f] = 0;
          uu[b] = 0;
          sup[f] = 0;
          sup[b] = 0;
          busy[pa[p]] = 0;
          if (pb[p] >= 0) busy[pb[p]] = 0;
          st[p] = 0;
        }
        if (uu[f] < 0) uu[f] = 0;
        if (uu[b] < 0) uu[b] = 0;
        break;
    }
  }
  for (int i = 0; i < NP * 2; i++) {
    sv[i] -= (sw[i] * 7) >> 8;
    sv[i] -= (sv[i] * 9) >> 8;
    sw[i] += sv[i];
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &rushK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &townsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tidyK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sagK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(rushK, -256, 256);
  k2 = knob256(townsK, 0, 1024);
  k3 = knob256(tidyK, -256, 256);
  k4 = knob256(sagK, -256, 256);
  if (!init) {
    init = 1;
    background();
    for (int j = 0; j < NJ; j++) lampT[j] = -1;
    ph1 = rndi(65536);
    ph2 = rndi(65536);
    burstT = 900 + rndi(2400);
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// one cord's cross-section painted across a row (ym = 1) or a column (ym = 0)
static inline void span(int32_t major, int32_t c, int ym, int32_t cr, int32_t cg, int32_t cb, int32_t braid) {
  const int32_t base = (c >> 8) - 1, t = ((c & 255) >> 4) * 4;
  for (int i = 0; i < 4; i++) {
    const int32_t cov = COV[t + i];
    if (cov == 0) continue;
    const int32_t m = base + i;
    int32_t x, y;
    if (ym) { x = m; y = major; } else { x = major; y = m; }
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int32_t l = LUM[t + i] + braid;
    const int q = (y * W + x) * 3;
    FB[q] = (uint8_t)(FB[q] + (((((cr * l) >> 8) - FB[q]) * cov) >> 8));
    FB[q + 1] = (uint8_t)(FB[q + 1] + (((((cg * l) >> 8) - FB[q + 1]) * cov) >> 8));
    FB[q + 2] = (uint8_t)(FB[q + 2] + (((((cb * l) >> 8) - FB[q + 2]) * cov) >> 8));
  }
}

// a cord's shadow on the board: the same cross-section darkening what is behind
static inline void shade(int32_t major, int32_t c, int ym) {
  const int32_t base = (c >> 8) - 1, t = ((c & 255) >> 4) * 4;
  for (int i = 0; i < 4; i++) {
    const int32_t cov = COV[t + i];
    if (cov == 0) continue;
    const int32_t m = base + i;
    int32_t x, y;
    if (ym) { x = m; y = major; } else { x = major; y = m; }
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int q = (y * W + x) * 3;
    const int32_t k = (cov * 150) >> 8;
    FB[q] = (uint8_t)(FB[q] - ((FB[q] * k) >> 8));
    FB[q + 1] = (uint8_t)(FB[q + 1] - ((FB[q + 1] * k) >> 8));
    FB[q + 2] = (uint8_t)(FB[q + 2] - ((FB[q + 2] * k) >> 8));
  }
}

// a thick segment between two Q8 points, stepped along its longer axis, half open
static void segment(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int col, int32_t id, int shadow) {
  const int32_t adx = iabs(x1 - x0), ady = iabs(y1 - y0);
  if (ady >= adx) {
    if (ady == 0) return;
    if (y1 < y0) {
      int32_t t = x0; x0 = x1; x1 = t;
      t = y0; y0 = y1; y1 = t;
    }
    const int32_t sl = ((x1 - x0) * 256) / (y1 - y0);
    const int32_t r0 = (y0 + 127) >> 8, r1 = (y1 + 127) >> 8;
    for (int32_t r = r0; r < r1; r++) {
      const int32_t c = x0 + ((((r << 8) + 128 - y0) * sl) >> 8);
      if (shadow) shade(r, c, 1);
      else span(r, c, 1, CLOTH[col], CLOTH[col + 1], CLOTH[col + 2], ((r + id) & 2) ? 14 : -14);
    }
  } else {
    if (x1 < x0) {
      int32_t t = x0; x0 = x1; x1 = t;
      t = y0; y0 = y1; y1 = t;
    }
    const int32_t sl = ((y1 - y0) * 256) / (x1 - x0);
    const int32_t r0 = (x0 + 127) >> 8, r1 = (x1 + 127) >> 8;
    for (int32_t r = r0; r < r1; r++) {
      const int32_t c = y0 + ((((r << 8) + 128 - x0) * sl) >> 8);
      if (shadow) shade(r, c, 0);
      else span(r, c, 0, CLOTH[col], CLOTH[col + 1], CLOTH[col + 2], ((r + id) & 2) ? 14 : -14);
    }
  }
}

// where a plug is: its top-left LED, Q8, partway from its hole up and over to its jack
static void plugAt(int i, int32_t j) {
  const int32_t p = i >> 1, k = i & 1;
  const int32_t ax = hx(p, k) << 8, ay = (SHELF - 3) << 8;
  const int32_t bx = jx(j % JC) << 8, by = jy(j / JC) << 8;
  const int32_t u0 = uu[i];
  const int32_t u = st[p] == 6 ? u0 : (u0 * u0 * (768 - 2 * u0)) >> 16;
  const int32_t x1 = ax, y1 = ay + (((by - ay) * u) >> 8);
  const int32_t x2 = ax + (((bx - ax) * u) >> 8), y2 = by;
  PT[0] = x1 + (((x2 - x1) * u) >> 8);
  PT[1] = y1 + (((y2 - y1) * u) >> 8);
}

// the points of one cord, from its plug's foot down to its hole, into XS and YS; returns how many
static int cordPoints(int i, int32_t j) {
  plugAt(i, j);
  const int32_t tx = PT[0] + 256, ty = PT[1] + (4 << 8);
  const int32_t p = i >> 1, k = i & 1;
  const int32_t bx = (hx(p, k) + 1) << 8, by = (SHELF - 1) << 8;
  const int32_t slack = (k4 + 256) >> 1;
  const int32_t mx = (tx + bx) >> 1, my = (ty + by) >> 1;
  const int32_t lean = by > ty ? (((by - ty) >> 2) * slack) >> 8 : 0;
  const int32_t px = k ? tx + lean : tx - lean;
  int32_t cx = mx + (((px - mx) * slack) >> 8), cy = my + (((by - my) * slack) >> 8);
  cx += (sw[i] * (48 + slack)) >> 8;
  const int32_t ex = iabs(cx - tx) + iabs(bx - cx), ey = iabs(cy - ty) + iabs(by - cy);
  int32_t n = 3 + ((ex > ey ? ex + (ey >> 1) : ey + (ex >> 1)) >> 10);
  if (n > 39) n = 39;
  const int32_t stp = 65536 / n;
  for (int32_t m = 0; m <= n; m++) {
    const int32_t t = m == n ? 256 : (m * stp) >> 8;
    const int32_t ax = tx + (((cx - tx) * t) >> 8), ay = ty + (((cy - ty) * t) >> 8);
    const int32_t bx2 = cx + (((bx - cx) * t) >> 8), by2 = cy + (((by - cy) * t) >> 8);
    XS[m] = ax + (((bx2 - ax) * t) >> 8);
    YS[m] = ay + (((by2 - ay) * t) >> 8);
  }
  return (int)n;
}

static void glow(int x, int y, int32_t r, int32_t g, int32_t b) {
  for (int oy = -3; oy <= 4; oy++) {
    const int yy = y + oy;
    if (yy < 0 || yy >= H) continue;
    for (int ox = -3; ox <= 4; ox++) {
      const int xx = x + ox;
      if (xx < 0 || xx >= W) continue;
      const int32_t w = GLOW[(oy + 3) * 8 + ox + 3];
      if (w == 0) continue;
      const int q = (yy * W + xx) * 3;
      const int32_t vr = FB[q] + ((r * w) >> 8), vg = FB[q + 1] + ((g * w) >> 8), vb = FB[q + 2] + ((b * w) >> 8);
      FB[q] = (uint8_t)(vr > 255 ? 255 : vr);
      FB[q + 1] = (uint8_t)(vg > 255 ? 255 : vg);
      FB[q + 2] = (uint8_t)(vb > 255 ? 255 : vb);
    }
  }
}

static inline void put(int x, int y, int r, int g, int b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int q = (y * W + x) * 3;
  FB[q] = (uint8_t)r;
  FB[q + 1] = (uint8_t)g;
  FB[q + 2] = (uint8_t)b;
}

static void plugSprite(int x, int y, int col) {
  put(x, y, 214, 212, 204); put(x + 1, y, 160, 158, 152);
  put(x, y + 1, 176, 174, 168); put(x + 1, y + 1, 118, 116, 112);
  put(x, y + 2, 138, 136, 132); put(x + 1, y + 2, 92, 90, 88);
  put(x, y + 3, (CLOTH[col] * 150) >> 8, (CLOTH[col + 1] * 150) >> 8, (CLOTH[col + 2] * 150) >> 8);
  put(x + 1, y + 3, (CLOTH[col] * 100) >> 8, (CLOTH[col + 1] * 100) >> 8, (CLOTH[col + 2] * 100) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  {
    // a word at a time: both buffers come from PFMem, which hands out aligned blocks
    const uint32_t* src = (const uint32_t*)BG;
    uint32_t* dst = (uint32_t*)FB;
    for (int i = 0; i < NPX * 3 / 4; i++) dst[i] = src[i];
  }
  for (int j = 0; j < NJ; j++) {
    const int32_t t0 = lampT[j];
    if (t0 < 0) continue;
    const int32_t age = tk - t0;
    if (age >= 90 && ((age >> 4) & 1)) continue;
    const int x = jx(j % JC), y = jy(j / JC) - 2;
    glow(x, y, 200, 110, 26);
    put(x, y, 255, 226, 150); put(x + 1, y, 255, 200, 110);
    put(x, y + 1, 255, 190, 96); put(x + 1, y + 1, 240, 160, 70);
  }
  for (int i = 0; i < NP * 2; i++) {
    const int x = hx(i >> 1, i & 1);
    if (sup[i]) {
      glow(x, 107, 170, 40, 20);
      put(x, 107, 255, 178, 150); put(x + 1, 107, 255, 120, 92);
      put(x, 108, 255, 108, 80); put(x + 1, 108, 214, 72, 50);
    } else {
      put(x, 107, 92, 40, 30); put(x + 1, 107, 70, 30, 22);
      put(x, 108, 58, 24, 18); put(x + 1, 108, 44, 18, 13);
    }
  }
  for (int p = 0; p < NP; p++) {
    const int32_t sp = st[p];
    const int ty = sp == 1 || sp == 2 ? 111 : sp == 3 ? 115 : 113;
    const int kx = 3 + p * 5;
    for (int y = ty + 1; y < 117; y++) { put(kx, y, 96, 96, 102); put(kx + 1, y, 62, 62, 68); }
    if (ty == 113) { put(kx, ty, 150, 150, 156); put(kx + 1, ty, 104, 104, 110); }
    else { put(kx, ty, 236, 236, 240); put(kx + 1, ty, 170, 170, 178); }
  }
  for (int p = 0; p < NP; p++) {
    int k = p;
    while (k > 0 && t0[ORD[k - 1]] > t0[p]) { ORD[k] = ORD[k - 1]; k--; }
    ORD[k] = p;
  }
  for (int pass = 0; pass < 2; pass++) {
    for (int o = 0; o < NP * 2; o++) {
      const int p = ORD[o >> 1], i = p * 2 + (o & 1);
      if (uu[i] <= 0) continue;
      const int32_t j = (i & 1) ? pb[p] : pa[p];
      if (j < 0) continue;
      const int n = cordPoints(i, j);
      const int col = (p % 6) * 3;
      for (int m = 0; m < n; m++) {
        if (pass == 0) segment(XS[m] + 256, YS[m] + 384, XS[m + 1] + 256, YS[m + 1] + 384, col, i, 1);
        else segment(XS[m], YS[m], XS[m + 1], YS[m + 1], col, i * 3, 0);
      }
    }
  }
  for (int i = 0; i < NP * 2; i++) {
    const int p = i >> 1, col = (p % 6) * 3;
    if (uu[i] > 0) {
      const int32_t j = (i & 1) ? pb[p] : pa[p];
      if (j < 0) continue;
      plugAt(i, j);
      plugSprite((PT[0] + 128) >> 8, (PT[1] + 128) >> 8, col);
    } else {
      plugSprite(hx(p, i & 1), SHELF - 3, col);
    }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  PFCanvas::present();
}

}  // namespace CordBoard
