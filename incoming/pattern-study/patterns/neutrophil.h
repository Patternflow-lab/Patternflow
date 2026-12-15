// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Neutrophil
// Author:  patternflow-lab
// Lineage: David Rogers' 16 mm film of a neutrophil chasing a bacterium among red cells (Vanderbilt, 1950s) and the chemotaxis of white cells toward bacterial peptides; original code, pattern round 499.
// Twin:    incoming/pattern-study/patterns/neutrophil.js (the JavaScript is the source of truth)
//
// The device's copy of Neutrophil, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, rebuilds each of up to 4 white cells' 32 radii,
// tests up to 100 red cells against each white cell's edge, finds neighbouring
// red cells through a grid of 16-LED squares and springs them apart without a
// square root, holds the bacteria apart and in line, and pushes each bacterium
// out from under the red cells in its square. Every fourth step each white cell sums
// the pull of up to 56 bacteria, with an integer square root and a division
// each. A frame paints the scent round each free bacterium from one sprite,
// rebuilt only when Scent turns; each red cell from one of 48 sprites, 11 by 11
// LEDs, picked by size and by where it sits inside its LED; each bacterium over
// its box; and each white cell over its box, 33 by 33 LEDs at most, where the
// inside takes no square root and the band near the edge reads its distance
// and heading from tables. setup() builds the sine, arctangent, light and
// sprite tables and allocates the frame, 24 KB, and the red sprites, 5.8 KB,
// once. No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Neutrophil {
const char* NAME = "Neutrophil";
const char* const KNOB_LABELS[4] = {"Crowd", "Hunters", "Scent", "Division"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int32_t PRE = 600;     // steps before the first frame
constexpr int32_t WQ = W << 8;   // the field, in 256ths of an LED
constexpr int32_t HQ = H << 8;
constexpr int32_t NR = 100;      // red cells at most
constexpr int32_t NB = 56;       // bacteria at most
constexpr int32_t NH = 4;        // white cells at most
constexpr int32_t NK = 32;       // radii round a white cell's edge
constexpr int32_t R0 = 1792;     // a white cell's radius, 7 LEDs
constexpr int32_t RR = 1120;     // a red cell's radius
constexpr int32_t BL0 = 768;     // a bacterium's length after it splits, 3 LEDs
constexpr int32_t DIG = 480;     // steps a bacterium lasts inside a white cell
constexpr int32_t FULL = 3;      // a white cell holding this many stops hunting
constexpr int32_t HOLD = 5;      // and it takes in no more than this
constexpr int32_t TOUCH = 300;   // white cells nearer than this, in 16ths of an LED, turn away from each other
constexpr int32_t NGR = 16;      // granules in a white cell
constexpr int32_t RPN = 660;
constexpr int32_t HZR = 8;   // the scent's sprite reaches this many LEDs at most
constexpr int32_t FOG = 96;  // the scent never lights green past this
constexpr int32_t RM = 16;   // a white cell is drawn over a box this many LEDs each way at most
constexpr int32_t NSQ = 1024;
constexpr int32_t BPN = 330;
static const int32_t BUMP[4] = {256, 220, 140, 60};  // a veil across its radii

float crowdK = 0.0f, huntersK = 2.0f, scentK = 0.0f, divisionK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t ATAN[1025];  // the angle off the vertical, 0..512, of a slope k/1024
static int16_t RP[RPN];     // a red cell's light by normalised squared distance
static int16_t BP[BPN];     // a bacterium's light by squared distance from its axis
static int16_t MEM[40];     // a white cell's rim by depth inside its edge
static int32_t TMP[NK];
static int16_t HZ[(2 * HZR + 1) * (2 * HZR + 1)];
static uint8_t* SPR = nullptr;  // a red cell for each of three sizes and a quarter LED of offset each way
static int16_t ANG[(2 * RM + 1) * (2 * RM + 1)];  // the heading of each LED round a white cell's middle
static int16_t SQ[NSQ + 1];                         // square roots of 64ths, in 256ths, to be read between
static int32_t GHEAD[32], GNEXT[NR], GCELL[NR];  // red cells by square, 16 LEDs a side
static uint8_t AROUND[32 * 9];                   // the nine squares round each square
static int8_t SPRX[3 * 16 * 11 * 2];             // where each row of each red cell starts and ends
static int32_t hzReach = -1;
static int32_t hzR = 2;
static int8_t HZX[2 * HZR + 1];  // how far each row of it reaches
static uint8_t* FB = nullptr;

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t nS = 0;  // steps, counted round 1024
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
// the plasma's drift, 65536ths of an LED a step, and what is left over of it
static int32_t fvx = 0, fvy = 0, ftx = 0, fty = 0, fT = 0, fax = 0, fay = 0, bT = 0;
static int32_t nF = 0;  // bacteria free at the end of the last step
// red cells
static int32_t ra_[NR], rx_[NR], ry_[NR], rvx_[NR], rvy_[NR], rr_[NR], rk_[NR], rt_[NR];
// bacteria: 0 none, 1 free, 2 inside a white cell
static int32_t bs_[NB], bx_[NB], by_[NB], ba_[NB], bp_[NB], bg_[NB], bt_[NB], bh_[NB], box_[NB], boy_[NB];
// white cells
static int32_t ha_[NH], hx_[NH], hy_[NH], hd_[NH], hT_[NH], hold_[NH], hph_[NH], hnx_[NH], hny_[NH], hnd_[NH];
static int32_t pol_[NH];  // how drawn out along its heading, 0..256
static int32_t hgx_[NH], hgy_[NH];  // the bacteria's pull, as last summed
static int32_t pa_[NH * NK], pr_[NH * NK];
static int32_t gq_[NH * NGR], gp_[NH * NGR], gt_[NH * NGR];  // granules: angle, depth and how far through its glint

static bool ready() { return FB != nullptr && SPR != nullptr; }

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
static inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
// a shift that rounds toward zero, so neither way is favoured
static inline int32_t sh(int32_t v, int32_t k) { return v < 0 ? -((-v) >> k) : v >> k; }
static inline int32_t ease(int32_t v, int32_t t, int32_t k) {
  int32_t d = sh(t - v, k);
  if (d == 0 && t != v) d = t > v ? 1 : -1;
  return v + d;
}
// the shortest way across the wrapping field
static inline int32_t wdx(int32_t d) { return ((d + (WQ >> 1)) & (WQ - 1)) - (WQ >> 1); }
static inline int32_t wdy(int32_t d) { return ((d + (HQ >> 1)) & (HQ - 1)) - (HQ >> 1); }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t res = 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)n)) & ~1);
  while (bit != 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

// a raised parabola, squared: 256 at 0, 0 at w and past it
static int32_t bump(int32_t x, int32_t w) {
  if (x < 0) x = -x;
  if (x >= w) return 0;
  const int32_t b = 256 - (x * x * 256) / (w * w);
  return (b * b) >> 8;
}

// the same by the squared distance against the squared width
static int32_t bump2(int32_t d2, int32_t w2) {
  if (d2 >= w2) return 0;
  const int32_t b = 256 - (d2 * 256) / w2;
  return (b * b) >> 8;
}

// the heading of (dx, dy): 0 up, 1024 right, 2048 down, 3072 left
static int32_t angleOf(int32_t dx, int32_t dy) {
  const int32_t ax = dx < 0 ? -dx : dx;
  const int32_t ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) return 0;
  int32_t a;
  if (ax <= ay) a = ATAN[(ax * 1024) / ay];
  else a = 1024 - ATAN[(ay * 1024) / ax];
  if (dy <= 0) return dx >= 0 ? a : (4096 - a) & 4095;
  return dx >= 0 ? 2048 - a : 2048 + a;
}

// red cells by square, 4 across and 8 down, so a cell meets only the cells of the squares round its own
static void grid() {
  for (int32_t c = 0; c < 32; c++) GHEAD[c] = -1;
  for (int32_t i = 0; i < NR; i++) {
    if (ra_[i] == 0) continue;
    const int32_t c = ((ry_[i] >> 12) << 2) + (rx_[i] >> 12);
    GCELL[i] = c;
    GNEXT[i] = GHEAD[c];
    GHEAD[c] = i;
  }
}

static void pairRed(int32_t i, int32_t j) {
  const int32_t lim = (rr_[i] + rr_[j] - 96) >> 4;
  const int32_t dx = wdx(rx_[j] - rx_[i]) >> 4;
  if (dx >= lim || dx <= -lim) return;
  const int32_t dy = wdy(ry_[j] - ry_[i]) >> 4;
  if (dy >= lim || dy <= -lim) return;
  const int32_t l2 = lim * lim;
  const int32_t d2 = dx * dx + dy * dy;
  if (d2 >= l2) return;
  // a quarter of the overlap each, near enough, without a square root
  const int32_t px = (dx * (l2 - d2) * 2) / l2;
  const int32_t py = (dy * (l2 - d2) * 2) / l2;
  rx_[i] = (rx_[i] - px) & (WQ - 1);
  ry_[i] = (ry_[i] - py) & (HQ - 1);
  rx_[j] = (rx_[j] + px) & (WQ - 1);
  ry_[j] = (ry_[j] + py) & (HQ - 1);
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(crowdK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(huntersK * 2048.0f), 0, 8192);
  k3V = clampI(PFMath::ifloor(scentK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(divisionK * 4096.0f), -4096, 4096);
}

// 10 at -1, 55 at the opening, 100 at 1
static inline int32_t redsOf() { return 10 + (((k1V + 4096) * 90) >> 13); }
// 1 at 0, 2 at the opening, 4 at 4
static inline int32_t huntersOf() { return 1 + ((k2V * 3) >> 13); }
// the scent's reach in 16ths of an LED: 2 LEDs at -1, 16 at the opening, 60 at 1
static inline int32_t reachOf() {
  const int32_t e = (k3V + 4096) >> 5;
  return 32 + ((e * e * 928) >> 16);
}
// growth a step, in 65536ths of a doubling: none at -1, one in 10 s at the opening, 5 s at 1
static inline int32_t growOf() { return ((k4V + 4096) * 218) >> 13; }
// the glass feeds 8 free bacteria at -1, 29 at the opening, 48 at 1, and they split slower as they near that
static inline int32_t roomOf() { return 8 + (((k4V + 4096) * 40) >> 13); }
// more drift in, a few together, while fewer than 2 at -1, 7 at the opening, 12 at 1 are free
static inline int32_t fewOf() { return 2 + (((k4V + 4096) * 10) >> 13); }

static void placeRed(int32_t i) {
  rx_[i] = rndInt(WQ);
  ry_[i] = rndInt(HQ);
  rvx_[i] = 0;
  rvy_[i] = 0;
  const int32_t k = rndInt(3);
  rk_[i] = k;
  rr_[i] = 1080 + k * 40;
  rt_[i] = rndInt(256);
}

static void placeHunter(int32_t h) {
  hx_[h] = rndInt(WQ);
  hy_[h] = rndInt(HQ);
  hd_[h] = rndInt(4096);
  hnd_[h] = hd_[h];
  hT_[h] = 0;
  hold_[h] = 0;
  hnx_[h] = 0;
  hny_[h] = 0;
  pol_[h] = 0;
  hgx_[h] = 0;
  hgy_[h] = 0;
  const int32_t o = h * NK;
  for (int32_t k = 0; k < NK; k++) {
    pa_[o + k] = 0;
    pr_[o + k] = R0;
  }
  for (int32_t g = 0; g < NGR; g++) {
    gq_[h * NGR + g] = rndInt(4096);
    gp_[h * NGR + g] = 60 + rndInt(140);
    gt_[h * NGR + g] = rndInt(4096);
  }
}

static void placeBug(int32_t j, int32_t x, int32_t y, int32_t a) {
  bs_[j] = 1;
  bx_[j] = x;
  by_[j] = y;
  ba_[j] = a;
  bp_[j] = rndInt(6000);
  bg_[j] = 200 + rndInt(113);
  bt_[j] = 0;
}

// a white cell's radius at heading th, in 256ths of an LED
static inline int32_t radiusAt(int32_t o, int32_t th) {
  const int32_t k = th >> 7;
  const int32_t f = th & 127;
  const int32_t r0 = pr_[o + k];
  const int32_t r1 = pr_[o + ((k + 1) & (NK - 1))];
  return r0 + (((r1 - r0) * f) >> 7);
}

static void divide(int32_t j) {
  int32_t k = 0;
  while (k < NB && bs_[k] != 0) k++;
  if (k == NB) {
    bp_[j] = 65535;
    return;
  }
  const int32_t ux = SIN[ba_[j]];
  const int32_t uy = -SIN[(ba_[j] + 1024) & 4095];
  const int32_t ox = (ux * (BL0 >> 1)) >> 14;
  const int32_t oy = (uy * (BL0 >> 1)) >> 14;
  const int32_t na = (ba_[j] + rndInt(161) - 80) & 4095;
  placeBug(k, (bx_[j] + ox) & (WQ - 1), (by_[j] + oy) & (HQ - 1), na);
  bt_[k] = 256;
  bx_[j] = (bx_[j] - ox) & (WQ - 1);
  by_[j] = (by_[j] - oy) & (HQ - 1);
  ba_[j] = (ba_[j] + rndInt(161) - 80) & 4095;
  bp_[j] = rndInt(6000);
}

static void hunt(int32_t h, int32_t reach) {
  const int32_t o = h * NK;
  // the bacteria's pull, summed afresh every fourth step
  if (((nS + h) & 3) == 0) {
    int32_t gx = 0;
    int32_t gy = 0;
    if (hold_[h] < FULL) {
      const int32_t L2 = reach * reach;
      for (int32_t j = 0; j < NB; j++) {
        if (bs_[j] != 1) continue;
        const int32_t dx = wdx(bx_[j] - hx_[h]) >> 4;
        const int32_t dy = wdy(by_[j] - hy_[h]) >> 4;
        const int32_t d2 = dx * dx + dy * dy;
        const int32_t d = isqrt(d2) + 1;
        int32_t w = (L2 << 8) / (d2 + L2);
        // a bacterium another white cell is nearer to pulls a quarter as hard
        for (int32_t g = 0; g < NH; g++) {
          if (g == h || ha_[g] == 0) continue;
          const int32_t ex = wdx(bx_[j] - hx_[g]) >> 4;
          const int32_t ey = wdy(by_[j] - hy_[g]) >> 4;
          if (ex * ex + ey * ey < d2) {
            w >>= 2;
            break;
          }
        }
        gx += (w * dx) / d;
        gy += (w * dy) / d;
      }
    }
    hgx_[h] = gx;
    hgy_[h] = gy;
  }
  const int32_t gx = hgx_[h];
  const int32_t gy = hgy_[h];
  const int32_t gm = isqrt(gx * gx + gy * gy);
  int32_t spread = 900;
  if (gm > 20) {
    const int32_t t = angleOf(gx, gy);
    const int32_t dd = ((t - hd_[h] + 2048) & 4095) - 2048;
    const int32_t c = gm > 256 ? 256 : gm;
    hd_[h] = (hd_[h] + sh(dd * c, 12)) & 4095;
    spread = 900 - c * 3;
  }
  hd_[h] = (hd_[h] + rndInt(49) - 24) & 4095;
  // veils shrink, and a new one goes out
  for (int32_t k = 0; k < NK; k++) {
    const int32_t a = pa_[o + k];
    pa_[o + k] = a - (a >> 6) - (a > 0 ? 1 : 0);
  }
  if (--hT_[h] <= 0) {
    hT_[h] = 6 + rndInt(12);
    const int32_t at = (hd_[h] + rndInt(spread * 2 + 1) - spread) & 4095;
    const int32_t kc = (at + 64) >> 7;
    const int32_t amp = 360 + rndInt(360);
    for (int32_t j = -2; j <= 2; j++) {
      const int32_t k = (kc + j) & (NK - 1);
      const int32_t v = pa_[o + k] + ((amp * BUMP[j < 0 ? -j : j]) >> 8);
      pa_[o + k] = v > 1600 ? 1600 : v;
    }
  }
  // the edge: veils out, the tail drawn in, a ripple, then scaled to keep the area
  hph_[h] = (hph_[h] + 7) & 4095;
  int32_t S = 0;
  for (int32_t k = 0; k < NK; k++) {
    const int32_t th = k << 7;
    const int32_t c1 = SIN[(th - hd_[h] + 1024) & 4095];
    const int32_t c2 = SIN[((th - hd_[h]) * 2 + 1024) & 4095];
    int32_t r = R0 + pa_[o + k] + ((SIN[(th * 5 + hph_[h]) & 4095] * 40) >> 14);
    // a broad front, a waist, and a narrow tail behind
    int32_t shape = ((c2 * 200) >> 14) + (c1 > 0 ? (c1 * 260) >> 14 : 0);
    if (c1 < 0) {
      int32_t t = -c1 >> 6;
      t = (t * t) >> 8;
      t = (t * t) >> 8;
      t = (t * t) >> 8;
      shape += (t * 560) >> 8;
    }
    r += (shape * pol_[h]) >> 8;
    TMP[k] = r;
    S += r * r;
  }
  const int32_t q = (NK * R0 * R0 * 16) / (S >> 4);
  const int32_t f = isqrt(q << 8);
  for (int32_t k = 0; k < NK; k++) TMP[k] = (TMP[k] * f) >> 8;
  for (int32_t k = 0; k < NK; k++) pr_[o + k] = (TMP[(k + NK - 1) & (NK - 1)] + 2 * TMP[k] + TMP[(k + 1) & (NK - 1)]) >> 2;
  // the cell flows into its veils
  int32_t vx = 0;
  int32_t vy = 0;
  for (int32_t k = 0; k < NK; k++) {
    const int32_t th = k << 7;
    const int32_t a = pa_[o + k];
    vx += (a * SIN[th]) >> 8;
    vy -= (a * SIN[(th + 1024) & 4095]) >> 8;
  }
  const int32_t sp = hold_[h] >= FULL ? 30 : 56;
  const int32_t mvx = sh(vx * sp, 20);
  const int32_t mvy = sh(vy * sp, 20);
  hx_[h] = (hx_[h] + mvx) & (WQ - 1);
  hy_[h] = (hy_[h] + mvy) & (HQ - 1);
  // the faster it goes, the longer it draws out
  const int32_t v = isqrt(mvx * mvx + mvy * mvy);
  pol_[h] = ease(pol_[h], v * 40 > 256 ? 256 : v * 40, 6);
  // the nucleus lags behind the heading and sits toward the rear
  const int32_t nd = ((hd_[h] - hnd_[h] + 2048) & 4095) - 2048;
  hnd_[h] = (hnd_[h] + sh(nd, 6)) & 4095;
  hnx_[h] = ease(hnx_[h], -((SIN[hd_[h]] * 420) >> 14), 6);
  hny_[h] = ease(hny_[h], (SIN[(hd_[h] + 1024) & 4095] * 420) >> 14, 6);
  // granules stir
  for (int32_t g = 0; g < NGR; g++) {
    const int32_t i = h * NGR + g;
    gq_[i] = (gq_[i] + rndInt(21) - 10) & 4095;
    gp_[i] = clampI(gp_[i] + rndInt(7) - 3, 50, 190);
    gt_[i] = (gt_[i] + 30 + g * 5) & 4095;
  }
}

// red cells overlapping a white cell's edge are pushed out, and push it back a little
static void shoulder(int32_t h) {
  const int32_t o = h * NK;
  int32_t rmax = 0;
  for (int32_t k = 0; k < NK; k++)
    if (pr_[o + k] > rmax) rmax = pr_[o + k];
  for (int32_t i = 0; i < NR; i++) {
    if (ra_[i] == 0) continue;
    const int32_t dx = wdx(rx_[i] - hx_[h]) >> 4;
    const int32_t dy = wdy(ry_[i] - hy_[h]) >> 4;
    const int32_t lim = (rmax + rr_[i]) >> 4;
    if (dx > lim || dx < -lim || dy > lim || dy < -lim) continue;
    const int32_t d2 = dx * dx + dy * dy;
    if (d2 >= lim * lim) continue;
    int32_t d = isqrt(d2);
    int32_t ux = dx;
    int32_t uy = dy;
    if (d == 0) {
      d = 1;
      ux = 1;
    }
    const int32_t rb = radiusAt(o, angleOf(ux, uy));
    const int32_t ov = ((rb + rr_[i] - 360) >> 4) - d;
    if (ov <= 0) continue;
    const int32_t px = (ux * ov * 12) / d;
    const int32_t py = (uy * ov * 12) / d;
    rx_[i] = (rx_[i] + px) & (WQ - 1);
    ry_[i] = (ry_[i] + py) & (HQ - 1);
    hx_[h] = (hx_[h] - sh(px, 3)) & (WQ - 1);
    hy_[h] = (hy_[h] - sh(py, 3)) & (HQ - 1);
  }
}

static void step() {
  nS = (nS + 1) & 1023;
  const int32_t nR = redsOf();
  const int32_t nH = huntersOf();
  const int32_t reach = reachOf();
  const int32_t room = roomOf();
  const int32_t grow = nF < room ? (growOf() * (room - nF)) / room : 0;
  // the plasma drifts one way, then turns to another
  if (--fT <= 0) {
    fT = 600 + rndInt(900);
    const int32_t a = rndInt(4096);
    const int32_t m = 160 + rndInt(420);
    ftx = (SIN[a] * m) >> 14;
    fty = (-SIN[(a + 1024) & 4095] * m) >> 14;
  }
  fvx = ease(fvx, ftx, 7);
  fvy = ease(fvy, fty, 7);
  fax += fvx;
  fay += fvy;
  const int32_t mx = fax >> 8;
  const int32_t my = fay >> 8;
  fax -= mx << 8;
  fay -= my << 8;
  // red cells come into focus or go out of it, drift and jostle
  for (int32_t i = 0; i < NR; i++) {
    if (i < nR) {
      if (ra_[i] == 0) placeRed(i);
      ra_[i] = ra_[i] + 4 > 256 ? 256 : ra_[i] + 4;
    } else if (ra_[i] > 0) {
      ra_[i] = ra_[i] - 4 < 0 ? 0 : ra_[i] - 4;
    }
    if (ra_[i] == 0) continue;
    rvx_[i] += rndInt(5) - 2 - sh(rvx_[i], 6);
    rvy_[i] += rndInt(5) - 2 - sh(rvy_[i], 6);
    rx_[i] = (rx_[i] + mx + sh(rvx_[i], 4)) & (WQ - 1);
    ry_[i] = (ry_[i] + my + sh(rvy_[i], 4)) & (HQ - 1);
  }
  // white cells
  for (int32_t h = 0; h < NH; h++) {
    if (h < nH) {
      if (ha_[h] == 0) placeHunter(h);
      ha_[h] = ha_[h] + 4 > 256 ? 256 : ha_[h] + 4;
    } else if (ha_[h] > 0) {
      ha_[h] = ha_[h] - 4 < 0 ? 0 : ha_[h] - 4;
      if (ha_[h] == 0) {
        for (int32_t j = 0; j < NB; j++)
          if (bs_[j] == 2 && bh_[j] == h) bs_[j] = 0;
      }
    }
    if (ha_[h] == 0) continue;
    hunt(h, reach);
    shoulder(h);
  }
  // white cells keep apart
  for (int32_t h = 0; h < NH; h++) {
    if (ha_[h] == 0) continue;
    for (int32_t g = h + 1; g < NH; g++) {
      if (ha_[g] == 0) continue;
      const int32_t dx = wdx(hx_[g] - hx_[h]) >> 4;
      const int32_t dy = wdy(hy_[g] - hy_[h]) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= TOUCH * TOUCH) continue;
      // two white cells that touch turn away from each other
      const int32_t away = angleOf(dx, dy);
      const int32_t th = ((away + 2048 - hd_[h] + 2048) & 4095) - 2048;
      const int32_t tg = ((away - hd_[g] + 2048) & 4095) - 2048;
      hd_[h] = (hd_[h] + sh(th, 4)) & 4095;
      hd_[g] = (hd_[g] + sh(tg, 4)) & 4095;
      const int32_t lim = R0 >> 3;
      if (d2 >= lim * lim) continue;
      const int32_t d = isqrt(d2) + 1;
      const int32_t ov = lim - d;
      const int32_t px = (dx * ov * 6) / d;
      const int32_t py = (dy * ov * 6) / d;
      hx_[h] = (hx_[h] - px) & (WQ - 1);
      hy_[h] = (hy_[h] - py) & (HQ - 1);
      hx_[g] = (hx_[g] + px) & (WQ - 1);
      hy_[g] = (hy_[g] + py) & (HQ - 1);
    }
  }
  // red cells keep apart
  grid();
  for (int32_t i = 0; i < NR; i++) {
    if (ra_[i] == 0) continue;
    const int32_t c9 = GCELL[i] * 9;
    for (int32_t n = 0; n < 9; n++)
      for (int32_t j = GHEAD[AROUND[c9 + n]]; j > i; j = GNEXT[j]) pairRed(i, j);
  }
  // bacteria drift, grow and split
  int32_t freeN = 0;
  for (int32_t j = 0; j < NB; j++) {
    if (bs_[j] != 1) continue;
    freeN++;
    bx_[j] = (bx_[j] + mx + rndInt(5) - 2) & (WQ - 1);
    by_[j] = (by_[j] + my + rndInt(5) - 2) & (HQ - 1);
    ba_[j] = (ba_[j] + rndInt(9) - 4) & 4095;
    if (bt_[j] < 256) bt_[j] += 4;
    bp_[j] += (grow * bg_[j]) >> 8;
    if (bp_[j] >= 65536) divide(j);
  }
  nF = freeN;
  for (int32_t j = 0; j < NB; j++) {
    if (bs_[j] != 1) continue;
    // apart from each other
    for (int32_t k = j + 1; k < NB; k++) {
      if (bs_[k] != 1) continue;
      const int32_t dx = wdx(bx_[k] - bx_[j]) >> 4;
      const int32_t dy = wdy(by_[k] - by_[j]) >> 4;
      if (dx >= 96 || dx <= -96 || dy >= 96 || dy <= -96) continue;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= 9216) continue;
      // rods lying near each other swing into line, so a colony reads as rods
      const int32_t da = (((ba_[k] - ba_[j] + 1024) & 2047) - 1024);
      ba_[j] = (ba_[j] + sh(da, 5)) & 4095;
      ba_[k] = (ba_[k] - sh(da, 5)) & 4095;
      if (d2 >= 2500) continue;
      const int32_t px = (dx * (2500 - d2) * 3) / 5000;
      const int32_t py = (dy * (2500 - d2) * 3) / 5000;
      bx_[j] = (bx_[j] - px) & (WQ - 1);
      by_[j] = (by_[j] - py) & (HQ - 1);
      bx_[k] = (bx_[k] + px) & (WQ - 1);
      by_[k] = (by_[k] + py) & (HQ - 1);
    }
    // out from under red cells
    const int32_t c9 = (((by_[j] >> 12) << 2) + (bx_[j] >> 12)) * 9;
    for (int32_t n = 0; n < 9; n++) {
      for (int32_t i = GHEAD[AROUND[c9 + n]]; i >= 0; i = GNEXT[i]) {
        const int32_t lim = (rr_[i] >> 4) - 6;
        const int32_t dx = wdx(bx_[j] - rx_[i]) >> 4;
        if (dx >= lim || dx <= -lim) continue;
        const int32_t dy = wdy(by_[j] - ry_[i]) >> 4;
        if (dy >= lim || dy <= -lim) continue;
        const int32_t l2 = lim * lim;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= l2) continue;
        bx_[j] = (bx_[j] + (dx * (l2 - d2) * 2) / l2) & (WQ - 1);
        by_[j] = (by_[j] + (dy * (l2 - d2) * 2) / l2) & (HQ - 1);
      }
    }
    // taken in by a white cell's edge
    for (int32_t h = 0; h < NH; h++) {
      if (ha_[h] < 128 || bt_[j] < 128 || hold_[h] >= HOLD) continue;
      const int32_t dx = wdx(bx_[j] - hx_[h]) >> 4;
      const int32_t dy = wdy(by_[j] - hy_[h]) >> 4;
      if (dx >= 260 || dx <= -260 || dy >= 260 || dy <= -260) continue;
      const int32_t d = isqrt(dx * dx + dy * dy);
      const int32_t rb = radiusAt(h * NK, angleOf(dx, dy)) >> 4;
      if (d >= rb + 8) continue;
      bs_[j] = 2;
      bh_[j] = h;
      box_[j] = dx << 4;
      boy_[j] = dy << 4;
      bt_[j] = 0;
      hold_[h]++;
      break;
    }
  }
  // bacteria inside a white cell are drawn toward its middle and go
  for (int32_t j = 0; j < NB; j++) {
    if (bs_[j] != 2) continue;
    bt_[j]++;
    const int32_t ox = box_[j] >> 4;
    const int32_t oy = boy_[j] >> 4;
    if (ox * ox + oy * oy > 2500) {
      box_[j] -= sh(box_[j], 6);
      boy_[j] -= sh(boy_[j], 6);
    }
    ba_[j] = (ba_[j] + 3) & 4095;
    if (bt_[j] >= DIG) {
      bs_[j] = 0;
      hold_[bh_[j]]--;
    }
  }
  // a new bacterium drifts in while few are free
  if (freeN < fewOf() && --bT <= 0) {
    bT = 90 + rndInt(90);
    const int32_t x = rndInt(WQ);
    const int32_t y = rndInt(HQ);
    const int32_t n = 2 + rndInt(3);
    for (int32_t c = 0; c < n; c++) {
      int32_t k = 0;
      while (k < NB && bs_[k] != 0) k++;
      if (k == NB) break;
      const int32_t ex = (x + rndInt(1537) - 768) & (WQ - 1);
      const int32_t ey = (y + rndInt(1537) - 768) & (HQ - 1);
      const int32_t ea = rndInt(4096);
      placeBug(k, ex, ey, ea);
    }
  }
}

static void begin() {
  // a fresh glass each time the pattern is chosen
  memset(ra_, 0, sizeof(ra_));
  memset(bs_, 0, sizeof(bs_));
  memset(ha_, 0, sizeof(ha_));
  fvx = fvy = ftx = fty = fT = fax = fay = bT = nF = 0;
  nS = 0;
  seed = rnd32();
  if (!seed) seed = 1;
  for (int32_t s = 0; s < PRE; s++) step();
}

// -------- drawing --------

static inline uint8_t* at(int32_t x, int32_t y) { return FB + ((y & (H - 1)) * W + (x & (W - 1))) * 3; }
static inline void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t a) {
  uint8_t* p = at(x, y);
  const int32_t R = p[0] + ((r * a) >> 8);
  const int32_t G = p[1] + ((g * a) >> 8);
  const int32_t B = p[2] + ((b * a) >> 8);
  p[0] = (uint8_t)(R > 255 ? 255 : R);
  p[1] = (uint8_t)(G > 255 ? 255 : G);
  p[2] = (uint8_t)(B > 255 ? 255 : B);
}
// a rod lights a pixel to its own colour and no further, so a heap of them stays green
static inline void lit(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t a) {
  uint8_t* p = at(x, y);
  const int32_t R = (r * a) >> 8;
  const int32_t G = (g * a) >> 8;
  const int32_t B = (b * a) >> 8;
  if (R > p[0]) p[0] = (uint8_t)R;
  if (G > p[1]) p[1] = (uint8_t)G;
  if (B > p[2]) p[2] = (uint8_t)B;
}
// the scent piles up where bacteria crowd but never past a dim green
static inline void fog(int32_t x, int32_t y, int32_t a) {
  uint8_t* p = at(x, y);
  int32_t G = p[1] + ((140 * a) >> 8);
  if (G > FOG) G = FOG;
  p[0] = (uint8_t)((G * 73) >> 8);
  p[1] = (uint8_t)G;
  p[2] = (uint8_t)((G * 164) >> 8);
}
static inline void mix(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t a) {
  uint8_t* p = at(x, y);
  p[0] = (uint8_t)(p[0] + (((r - p[0]) * a) >> 8));
  p[1] = (uint8_t)(p[1] + (((g - p[1]) * a) >> 8));
  p[2] = (uint8_t)(p[2] + (((b - p[2]) * a) >> 8));
}
// the scent round a free bacterium, faint green, worked out again only when the reach turns
static void hazeSprite(int32_t reach) {
  hzReach = reach;
  hzR = clampI(reach >> 4, 2, HZR);
  const int32_t L2 = reach * reach;
  const int32_t R16 = hzR << 4;
  for (int32_t v = 0; v <= 2 * HZR; v++) HZX[v] = -1;
  for (int32_t v = -HZR; v <= HZR; v++) {
    for (int32_t u = -HZR; u <= HZR; u++) {
      const int32_t d2 = (u * u + v * v) << 8;
      int32_t z = 0;
      if (d2 < R16 * R16) z = (((((L2 << 8) / (d2 + L2)) * bump2(d2, R16 * R16)) >> 8) * 56) >> 8;
      HZ[(v + HZR) * (2 * HZR + 1) + u + HZR] = (int16_t)z;
      if (z > 0 && u > HZX[v + HZR]) HZX[v + HZR] = (int8_t)u;
    }
  }
}
static void haze(int32_t j) {
  const int32_t R = hzR;
  const int32_t X0 = bx_[j] >> 8;
  const int32_t Y0 = by_[j] >> 8;
  const int32_t a = bt_[j];
  for (int32_t v = -R; v <= R; v++) {
    const int32_t row = (v + HZR) * (2 * HZR + 1) + HZR;
    const int32_t e = HZX[v + HZR];
    for (int32_t u = -e; u <= e; u++) fog(X0 + u, Y0 + v, (HZ[row + u] * a) >> 8);
  }
}

static void red(int32_t i) {
  const int32_t a = ra_[i];
  const int32_t cx = rx_[i];
  const int32_t cy = ry_[i];
  const int32_t X0 = cx >> 8;
  const int32_t Y0 = cy >> 8;
  const int32_t sp = rk_[i] * 16 + (((cy & 255) >> 6) << 2) + ((cx & 255) >> 6);
  const int32_t t = rt_[i];
  const int32_t cg = 70 + ((t * 36) >> 8);
  const int32_t cb = 46 + ((t * 18) >> 8);
  for (int32_t v = -5; v <= 5; v++) {
    const int32_t line = sp * 11 + v + 5;
    const int32_t row = line * 11 + 5;
    const int32_t hi = SPRX[line * 2 + 1];
    uint8_t* yw = FB + ((Y0 + v) & (H - 1)) * W * 3;
    for (int32_t u = SPRX[line * 2]; u <= hi; u++) {
      const int32_t I = (SPR[row + u] * a) >> 8;
      uint8_t* p = yw + ((X0 + u) & (W - 1)) * 3;
      const int32_t r = (255 * I) >> 8;
      const int32_t g = (cg * I) >> 8;
      const int32_t b = (cb * I) >> 8;
      if (r > p[0]) p[0] = (uint8_t)r;
      if (g > p[1]) p[1] = (uint8_t)g;
      if (b > p[2]) p[2] = (uint8_t)b;
    }
  }
}

// a rod round its axis, centre (cx, cy) in 256ths, length len
static void rod(int32_t cx, int32_t cy, int32_t ang, int32_t len, int32_t r, int32_t g, int32_t b, int32_t a, int32_t pinch) {
  const int32_t ux = SIN[ang];
  const int32_t uy = -SIN[(ang + 1024) & 4095];
  const int32_t hl = len >> 5;
  const int32_t R = (len >> 9) + 3;
  const int32_t X0 = cx >> 8;
  const int32_t Y0 = cy >> 8;
  for (int32_t v = -R; v <= R; v++) {
    for (int32_t u = -R; u <= R; u++) {
      const int32_t dx = (((X0 + u) << 8) + 128 - cx) >> 4;
      const int32_t dy = (((Y0 + v) << 8) + 128 - cy) >> 4;
      const int32_t t = (dx * ux + dy * uy) >> 14;
      const int32_t s = (dy * ux - dx * uy) >> 14;
      int32_t q = (t < 0 ? -t : t) - hl;
      if (q < 0) q = 0;
      const int32_t n = (q * q + s * s) >> 2;
      if (n >= BPN) continue;
      int32_t I = BP[n];
      if (pinch > 0 && t > -6 && t < 6) I = (I * (256 - pinch)) >> 8;
      lit(X0 + u, Y0 + v, r, g, b, (I * a) >> 8);
    }
  }
}

static void bug(int32_t j) {
  const int32_t len = BL0 + ((BL0 * (bp_[j] >> 4)) >> 12);
  const int32_t pinch = bp_[j] > 52000 ? ((bp_[j] - 52000) * 170) >> 14 : 0;
  rod(bx_[j], by_[j], ba_[j], len, 80, 255, 120, bt_[j], pinch);
}

// a soft round spot of radius rad 16ths, mixed in
static void blob(int32_t cx, int32_t cy, int32_t rad, int32_t r, int32_t g, int32_t b, int32_t a) {
  const int32_t X0 = cx >> 8;
  const int32_t Y0 = cy >> 8;
  const int32_t R = (rad >> 4) + 1;
  const int32_t w2 = rad * rad;
  const int32_t inv = (256 << 16) / w2;
  for (int32_t v = -R; v <= R; v++) {
    for (int32_t u = -R; u <= R; u++) {
      const int32_t dx = (((X0 + u) << 8) + 128 - cx) >> 4;
      const int32_t dy = (((Y0 + v) << 8) + 128 - cy) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= w2) continue;
      const int32_t q = 256 - ((d2 * inv) >> 16);
      mix(X0 + u, Y0 + v, r, g, b, (((q * q) >> 8) * a) >> 8);
    }
  }
}

static void hunter(int32_t h) {
  const int32_t a = ha_[h];
  const int32_t o = h * NK;
  int32_t rmax = 0;
  int32_t rmin = 1 << 20;
  for (int32_t k = 0; k < NK; k++) {
    const int32_t r = pr_[o + k];
    if (r > rmax) rmax = r;
    if (r < rmin) rmin = r;
  }
  const int32_t R = (rmax >> 8) + 2 > RM ? RM : (rmax >> 8) + 2;
  const int32_t hd = hd_[h];
  const int32_t ph = hph_[h] * 3;
  const int32_t cx = hx_[h];
  const int32_t cy = hy_[h];
  const int32_t X0 = cx >> 8;
  const int32_t Y0 = cy >> 8;
  // inside the inner circle the rim is out of reach and no veil runs; past the outer one nothing shows
  const int32_t rin = (rmin >> 4) - 40;
  const int32_t in2 = rin > 0 ? rin * rin : -1;
  const int32_t rout = (rmax >> 4) + 14 > 255 ? 255 : (rmax >> 4) + 14;
  const int32_t out2 = rout * rout;
  for (int32_t v = -R; v <= R; v++) {
    const int32_t arow = (v + RM) * (2 * RM + 1) + RM;
    for (int32_t u = -R; u <= R; u++) {
      const int32_t dx = (((X0 + u) << 8) + 128 - cx) >> 4;
      const int32_t dy = (((Y0 + v) << 8) + 128 - cy) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= out2) continue;
      if (d2 < in2) {
        mix(X0 + u, Y0 + v, 62, 68, 98, a);
        continue;
      }
      const int32_t n = d2 >> 6;
      const int32_t d = (SQ[n] + (((SQ[n + 1] - SQ[n]) * (d2 & 63)) >> 6)) >> 4;
      const int32_t th = ANG[arow + u];
      const int32_t rb = radiusAt(o, th) >> 4;
      const int32_t e = rb - d;
      if (e < -14) continue;
      // the rim is brightest and ruffled across the front, faint along the tail
      const int32_t c = SIN[(th - hd + 1024) & 4095];
      const int32_t front = c > 0 ? c >> 6 : 0;
      const int32_t wob = (SIN[(th * 7 + ph) & 4095] + 16384) >> 7;
      int32_t m = e < 26 ? MEM[e + 14] : 0;
      m = (m * (90 + ((front * 166) >> 8))) >> 8;
      m = (m * (256 - ((front * wob) >> 9))) >> 8;
      if (e >= 0) {
        // the body, and a thin dim veil where the edge has run out ahead of it
        const int32_t k = th >> 7;
        const int32_t veil = pa_[o + k] >> 4 > 40 ? 40 : pa_[o + k] >> 4;
        int32_t r = 62;
        int32_t g = 68;
        int32_t b = 98;
        if (e < veil) {
          r = 26;
          g = 30;
          b = 48;
        }
        r += (215 * m) >> 8;
        g += (225 * m) >> 8;
        b += (255 * m) >> 8;
        mix(X0 + u, Y0 + v, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b, a);
      } else {
        add(X0 + u, Y0 + v, 170, 180, 230, (m * a) >> 8);
      }
    }
  }
  // granules
  for (int32_t g = 0; g < NGR; g++) {
    const int32_t i = h * NGR + g;
    const int32_t th = gq_[i];
    const int32_t rr = (radiusAt(o, th) * gp_[i]) >> 8;
    const int32_t gx = cx + ((SIN[th] * rr) >> 14);
    const int32_t gy = cy - ((SIN[(th + 1024) & 4095] * rr) >> 14);
    const int32_t tw = (SIN[gt_[i]] + 16384) >> 7;
    blob(gx, gy, 20, 180, 190, 225, (a * (40 + ((tw * 130) >> 8))) >> 8);
  }
  // the nucleus: three lobes across the heading, bent back at the ends
  const int32_t nd = hnd_[h];
  const int32_t ux = SIN[nd];
  const int32_t uy = -SIN[(nd + 1024) & 4095];
  for (int32_t l = -1; l <= 1; l++) {
    const int32_t along = l == 0 ? 0 : -200;
    const int32_t ax = cx + hnx_[h] + ((-uy * l * 620) >> 14) + ((ux * along) >> 14);
    const int32_t ay = cy + hny_[h] + ((ux * l * 620) >> 14) + ((uy * along) >> 14);
    blob(ax, ay, 40, 120, 66, 200, (a * 200) >> 8);
  }
}

static void ring(int32_t cx, int32_t cy, int32_t rad, int32_t r, int32_t g, int32_t b, int32_t a) {
  const int32_t X0 = cx >> 8;
  const int32_t Y0 = cy >> 8;
  const int32_t R = (rad >> 4) + 2;
  for (int32_t v = -R; v <= R; v++) {
    for (int32_t u = -R; u <= R; u++) {
      const int32_t dx = (((X0 + u) << 8) + 128 - cx) >> 4;
      const int32_t dy = (((Y0 + v) << 8) + 128 - cy) >> 4;
      const int32_t w = bump(isqrt(dx * dx + dy * dy) - rad, 14);
      if (w > 0) add(X0 + u, Y0 + v, r, g, b, (w * a) >> 8);
    }
  }
}

// a bacterium inside a white cell: it shortens in its vacuole, turns amber and goes; when it is first taken the cell's burst flares round it
static void eaten(int32_t j) {
  const int32_t h = bh_[j];
  const int32_t t = bt_[j];
  const int32_t x = hx_[h] + box_[j];
  const int32_t y = hy_[h] + boy_[j];
  const int32_t left = DIG - t;
  const int32_t a = ((left < 120 ? (left * 256) / 120 : 256) * ha_[h]) >> 8;
  // the vacuole it lies in, darker than the body
  blob(x, y, 34, 14, 16, 30, (a * 170) >> 8);
  const int32_t len = (BL0 * left) / DIG;
  const int32_t w = (t * 256) / DIG;
  const int32_t r = 60 + ((150 * w) >> 8);
  const int32_t g = 190 - ((110 * w) >> 8);
  const int32_t b = 90 - ((70 * w) >> 8);
  rod(x, y, ba_[j], len, r, g, b, (a * 150) >> 8, 0);
  if (t < 24) ring(x, y, 20 + t, 230, 90, 255, ((24 - t) * 150) / 24);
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
    int32_t k = 0;
    for (int32_t a = 0; a <= 512; a++) {
      const int32_t t = ((int32_t)SIN[a] * 1024) / SIN[1024 - a];
      while (k <= t && k <= 1024) ATAN[k++] = (int16_t)a;
    }
    while (k <= 1024) ATAN[k++] = 512;
  }
  for (int32_t n = 0; n < RPN; n++) {
    const int32_t p = (isqrt(n * 256) * 256) / 280;  // radius in 256ths of the cell's
    const int32_t ringV = p <= 220 ? bump(220 - p, 70) : bump(p - 220, 34);
    const int32_t fill = p < 220 ? 40 + ((bump(p - 96, 60) * 22) >> 8) : 0;
    RP[n] = (int16_t)(ringV > fill ? ringV : fill);
  }
  for (int32_t n = 0; n < BPN; n++) {
    const int32_t d = isqrt(n * 4);
    BP[n] = (int16_t)(d < 10 ? 256 : d < 16 ? 256 - (d - 10) * 30 : (76 * bump(d - 16, 20)) >> 8);
  }
  for (int32_t e = -14; e < 26; e++) MEM[e + 14] = (int16_t)(e < 4 ? bump(4 - e, 18) : bump(e - 4, 22));
  for (int32_t v = -RM; v <= RM; v++)
    for (int32_t u = -RM; u <= RM; u++) ANG[(v + RM) * (2 * RM + 1) + u + RM] = (int16_t)angleOf(u, v);
  for (int32_t n = 0; n <= NSQ; n++) SQ[n] = (int16_t)isqrt(n * 16384);
  if (!SPR) SPR = (uint8_t*)PFMem::alloc(3 * 16 * 121);
  if (!SPR) return;
  for (int32_t k = 0; k < 3; k++) {
    const int32_t r = 1080 + k * 40;
    const int32_t sc = (RR * RR) / ((r * r) >> 8);
    for (int32_t q = 0; q < 16; q++) {
      const int32_t fx = (q & 3) * 64 + 32;
      const int32_t fy = (q >> 2) * 64 + 32;
      for (int32_t v = -5; v <= 5; v++) {
        for (int32_t u = -5; u <= 5; u++) {
          const int32_t dx = ((u << 8) + 128 - fx) >> 4;
          const int32_t dy = ((v << 8) + 128 - fy) >> 4;
          const int32_t n = ((dx * dx + dy * dy) * sc) >> 12;
          int32_t I = 0;
          if (n < RPN) {
            I = (RP[n] * (256 + clampI(-dx - dy, -80, 80))) >> 8;
            if (I > 255) I = 255;
          }
          SPR[(k * 16 + q) * 121 + (v + 5) * 11 + u + 5] = (uint8_t)I;
        }
      }
    }
  }
  for (int32_t t = 0; t < 48 * 11; t++) {
    int32_t lo = 6;
    int32_t hi = -6;
    for (int32_t u = -5; u <= 5; u++) {
      if (SPR[t * 11 + u + 5] == 0) continue;
      if (u < lo) lo = u;
      if (u > hi) hi = u;
    }
    SPRX[t * 2] = (int8_t)lo;
    SPRX[t * 2 + 1] = (int8_t)hi;
  }
  for (int32_t c = 0; c < 32; c++)
    for (int32_t n = 0; n < 9; n++) AROUND[c * 9 + n] = (uint8_t)(((((c >> 2) + n / 3 - 1) & 7) << 2) + (((c & 3) + (n % 3) - 1) & 3));
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &crowdK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &huntersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &scentK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &divisionK, -1.0f, 1.0f, 2.0f / 48.0f);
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
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  memset(FB, 0, W * H * 3);
  if (inited) {
    const int32_t reach = reachOf();
    if (reach != hzReach) hazeSprite(reach);
    for (int32_t j = 0; j < NB; j++)
      if (bs_[j] == 1) haze(j);
    for (int32_t i = 0; i < NR; i++)
      if (ra_[i] > 0) red(i);
    for (int32_t j = 0; j < NB; j++)
      if (bs_[j] == 1) bug(j);
    for (int32_t h = 0; h < NH; h++) {
      if (ha_[h] == 0) continue;
      hunter(h);
      for (int32_t j = 0; j < NB; j++)
        if (bs_[j] == 2 && bh_[j] == h) eaten(j);
    }
  }
  const uint8_t* p = FB;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}

}  // namespace Neutrophil
