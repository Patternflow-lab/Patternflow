// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cut Loose
// Author:  patternflow-lab
// Lineage: the fighter kites (patang, gudiparan) of India, Pakistan and Afghanistan, flown at Uttarayan and Basant on manja, line coated in glue and powdered glass; original code, pattern round 497.
// Twin:    incoming/pattern-study/patterns/cut-loose.js (the JavaScript is the source of truth)
//
// The device's copy of Cut Loose, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves up to 36 kites, each with an integer
// square root against its line and one more for its aim when it is not
// hunting, and tests every pair of lines for a crossing
// with cross products and one division where they do cross. A frame paints
// the kites far to near over the sky: each kite's line as up to 200 points
// on a curve, found by forward differences, and its tail as a chain of 12
// points, each point split between two LEDs,
// then the diamond over the box its corners make, 25 by 25 LEDs at most, in
// eight colours worked out once for the kite. The sky is painted into a buffer of its own only when Hour turns,
// and copied under each frame. setup() builds the sine, arctangent and glow
// tables and allocates the frame and the sky, 48 KB, once. No libm call
// runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CutLoose {
const char* NAME = "Cut Loose";
const char* const KNOB_LABELS[4] = {"Tails", "Kites", "Edge", "Hour"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int32_t NMAX = 36;     // kites at most
constexpr int32_t PRE = 600;     // steps before the first frame
constexpr int32_t AY = (H + 14) << 8;  // the flyers' hands, under the panel
constexpr int32_t VP = 150;      // a pulled near kite in an average wind, 256ths of an LED a step
constexpr int32_t SPIN = 62;     // a slack fighter's spin, 4096ths of a turn a step
constexpr int32_t PULLW = 340;   // a fighter is pulled while its nose is within this of the target (30 degrees)
constexpr int32_t FALL = 90;     // steps the parted line takes to fall away
constexpr int32_t GLINT = 14;    // steps a crossing glints after it last moved
constexpr int32_t SNAP = 20;     // steps the parting flashes
constexpr int32_t LAUNCH = 24;   // steps between two kites climbing in
constexpr int32_t NT = 12;       // points along a tail
constexpr int32_t NPAL = 8;      // the bright papers; two dark ones follow
constexpr int32_t NALL = 10;
constexpr int32_t NG = 2600;
constexpr int32_t SUNX = 14;

float tailsK = 0.0f, kitesK = 2.0f, edgeK = 0.0f, hourK = 0.06f;  // where the Lab opens them

static const int32_t PAPER[NALL][3] = {
    {236, 32, 104}, {255, 158, 24}, {40, 184, 96}, {32, 132, 236}, {250, 242, 226},
    {232, 40, 40},  {136, 64, 220}, {255, 224, 40}, {26, 30, 84},  {36, 20, 24},
};
// the light at three hours: sun high behind the viewer, low behind the kites, set
static const int32_t TOP[3][3] = {{52, 112, 214}, {20, 26, 84}, {18, 16, 52}};
static const int32_t HOR[3][3] = {{168, 208, 240}, {252, 168, 96}, {214, 84, 52}};
static const int32_t GLOWC[3][3] = {{255, 252, 240}, {255, 226, 150}, {255, 150, 70}};
static const int32_t GS[3] = {70, 200, 210};     // glow strength
static const int32_t FL[3] = {228, 64, 24};      // light falling on the paper's face
static const int32_t BL[3] = {36, 236, 150};     // light through the paper
static const int32_t DS[3] = {128, 220, 0};      // how much of it is the sun's own, not the sky's behind
static const int32_t SUNY[3] = {-70, 118, 146};  // the sun's height in LEDs
static const int32_t LDARK[3][3] = {{70, 80, 100}, {60, 36, 40}, {20, 12, 20}};
static const int32_t LGLINT[3][3] = {{255, 255, 255}, {255, 240, 190}, {255, 190, 120}};

static int16_t SIN[4096];
static int16_t ATAN[1025];  // the angle off the vertical, 0..512, of a slope k/1024
static int16_t GLOW[NG];    // the sun's glow by squared distance in LEDs, a sixteenth at a time
static int32_t ROW[H * 3];  // the sky's colour by row
static uint8_t* FB = nullptr;
static uint8_t* SKY = nullptr;  // the sky alone, painted again only when the hour turns
static int32_t skyK = -99999;

static int32_t on_[NMAX], mode_[NMAX];  // mode 0 flown, 1 cut loose, 2 reeled in
static int32_t ax_[NMAX], R_[NMAX], z_[NMAX];
static int32_t x_[NMAX], y_[NMAX], vx_[NMAX], vy_[NMAX];
static int32_t hd_[NMAX], pull_[NMAX], toff_[NMAX], tgt_[NMAX];
static int32_t tx_[NMAX], ty_[NMAX], planT_[NMAX];
static int32_t wear_[NMAX], str_[NMAX];
static int32_t c1_[NMAX], c2_[NMAX], pat_[NMAX], ph_[NMAX];
static int32_t slack_[NMAX], cutT_[NMAX], dl_[NMAX];
static int32_t gx_[NMAX], gy_[NMAX], gt_[NMAX];
static int32_t fx_[NMAX], fy_[NMAX], ft_[NMAX];
static int32_t ord_[NMAX];
static int32_t tlx_[NMAX * NT], tly_[NMAX * NT];  // the tail, from the kite's foot down

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t steps = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t g_ = 256, gTo = 256, gT = 0;   // the wind, 256ths of its average
static int32_t lx_ = 0, lxTo = 0, lxT = 0;    // the wind across, 256ths of an LED a step
static int32_t lt_ = 0;                       // steps until the next kite may climb in

// this frame's light
static int32_t Lsy, Lgs, Lfl, Lbl, Lds, Lgr, Lgg, Lgb, Ldr, Ldg, Ldb, Llr, Llg, Llb;

static bool ready() { return FB && SKY; }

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
static inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
// a shift that rounds toward zero, so neither way is favoured
static inline int32_t sh(int32_t v, int32_t k) { return v < 0 ? -((-v) >> k) : v >> k; }
// v a 2^k-th of the way to t, and at least one unit while it is not there
static inline int32_t ease(int32_t v, int32_t t, int32_t k) {
  int32_t d = sh(t - v, k);
  if (d == 0 && t != v) d = t > v ? 1 : -1;
  return v + d;
}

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

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(tailsK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(kitesK * 2048.0f), 0, 8192);
  k3V = clampI(PFMath::ifloor(edgeK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(hourK * 4096.0f), -4096, 4096);
}

// 3 at 0, 20 at the opening, 36 at 4
static inline int32_t countOf() { return k2V <= 4096 ? 3 + ((k2V * 17) >> 12) : 20 + (((k2V - 4096) * 16) >> 12); }
static inline int32_t tauOf(int32_t i) { return clampI(96 + ((k1V * 176) >> 12) + toff_[i], 0, 256); }
static inline int32_t aggOf() {
  const int32_t e = (k3V + 4096) >> 5;
  return (e * e) >> 8;  // 0 at -1, 64 at the opening, 256 at 1
}
// 0 at -1, 10 at -0.5, 48 at the opening, 256 at 1
static inline int32_t edgeOf() {
  const int32_t e = (k3V + 4096) >> 5;
  const int32_t e2 = (e * e) >> 8;
  return (e2 + ((e2 * e) >> 8)) >> 1;
}

static void launch(int32_t i, bool inAir) {
  on_[i] = 1;
  mode_[i] = 0;
  const int32_t z = rndInt(256);
  z_[i] = z;
  ax_[i] = (rndInt(72) - 4) << 8;
  R_[i] = (132 - ((z * 60) >> 8) - rndInt(24)) << 8;  // a far flyer's kite stands lower, toward the horizon
  toff_[i] = rndInt(193) - 96;
  c1_[i] = rndInt(NPAL);
  c2_[i] = (c1_[i] + 1 + rndInt(NALL - 1)) % NALL;
  pat_[i] = rndInt(4);
  str_[i] = (1400 + rndInt(1400)) << 3;
  wear_[i] = 0;
  ph_[i] = rndInt(4096);
  gt_[i] = 0;
  ft_[i] = 0;
  cutT_[i] = 0;
  planT_[i] = 0;
  tgt_[i] = -1;
  pull_[i] = 1;
  vx_[i] = 0;
  vy_[i] = 0;
  slack_[i] = 0;
  if (inAir) {
    const int32_t a = rndInt(1100) - 550;
    const int32_t S = SIN[a & 4095];
    const int32_t C = SIN[(a + 1024) & 4095];
    x_[i] = ax_[i] + ((S * (R_[i] >> 8)) >> 6);
    y_[i] = AY - ((C * (R_[i] >> 8)) >> 6);
    hd_[i] = rndInt(4096);
  } else {
    x_[i] = clampI(ax_[i], 6 << 8, 58 << 8) + ((rndInt(17) - 8) << 8);
    y_[i] = (H + 6) << 8;
    hd_[i] = (4096 - 160 + rndInt(321)) & 4095;
  }
  for (int32_t k = 0; k < NT; k++) {
    tlx_[i * NT + k] = x_[i];
    tly_[i * NT + k] = y_[i];
  }
}

static void plan(int32_t i, int32_t n) {
  const int32_t tau = tauOf(i);
  tgt_[i] = -1;
  if (rndInt(256) < ((aggOf() * (256 - tau)) >> 8)) {
    int32_t best = -1;
    int32_t bd = 1 << 30;
    for (int32_t t = 0; t < 4; t++) {
      const int32_t j = rndInt(n);
      if (j == i || !on_[j] || mode_[j] != 0) continue;
      const int32_t d = iabs(x_[j] - x_[i]) + iabs(y_[j] - y_[i]);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    if (best >= 0) {
      tgt_[i] = best;
      planT_[i] = 180 + rndInt(300);
      return;
    }
  }
  tx_[i] = clampI(ax_[i] + ((rndInt(45) - 22) << 8), 6 << 8, 58 << 8);  // in its own flyer's part of the sky
  ty_[i] = (6 + rndInt(70)) << 8;
  planT_[i] = 120 + rndInt(240);
}

static void cut(int32_t i, int32_t px, int32_t py) {
  mode_[i] = 1;
  cutT_[i] = 0;
  const int32_t dx = (px - x_[i]) >> 4;
  const int32_t dy = (py - y_[i]) >> 4;
  dl_[i] = clampI(isqrt(dx * dx + dy * dy) << 4, 16 << 8, 70 << 8);
  fx_[i] = px;
  fy_[i] = py;
  ft_[i] = FALL;
  gt_[i] = 0;
}

static void flyStep(int32_t i, int32_t n) {
  const int32_t tau = tauOf(i);
  const int32_t fighter = 256 - tau;
  if (planT_[i] <= 0 || (tgt_[i] >= 0 && (!on_[tgt_[i]] || mode_[tgt_[i]] != 0))) plan(i, n);
  planT_[i]--;
  int32_t tx = tx_[i];
  int32_t ty = ty_[i];
  const int32_t j = tgt_[i];
  if (j >= 0) {
    // just under the hunted kite, on its line
    tx = x_[j] + (((ax_[j] - x_[j]) * 64) >> 8);
    ty = y_[j] + (((AY - y_[j]) * 64) >> 8);
  }
  const int32_t x = x_[i];
  const int32_t y = y_[i];
  if (y > (H - 14) << 8) ty = 20 << 8;  // too low: up
  else if (y < 3 << 8) ty = 50 << 8;    // too high: down
  if (x < -(6 << 8)) tx = 20 << 8;
  else if (x > 70 << 8) tx = 44 << 8;
  if (j < 0) {
    // the line is only so long: a flyer not hunting aims a little inside its reach
    const int32_t rx = (tx - ax_[i]) >> 4;
    const int32_t ry = (ty - AY) >> 4;
    const int32_t rd = isqrt(rx * rx + ry * ry);
    const int32_t rr = (R_[i] >> 4) - (10 << 4);
    if (rd > rr) {
      tx = ax_[i] + (rx * rr) / rd * 16;
      ty = AY + (ry * rr) / rd * 16;
    }
    // there: the flyer picks the next place soon
    if (iabs(tx - x) + iabs(ty - y) < 6 << 8 && planT_[i] > 20) planT_[i] = 20;
  }
  const int32_t want = angleOf((tx - x) >> 4, (ty - y) >> 4);
  int32_t hd = hd_[i];
  const int32_t e = ((want - hd + 2048) & 4095) - 2048;
  const int32_t up = (lx_ * 5) & 4095;
  const int32_t eu = ((up - hd + 2048) & 4095) - 2048;
  int32_t pull = (iabs(e) < PULLW || (pull_[i] && iabs(e) < PULLW + 200)) ? 1 : 0;
  if (tau > 128) pull = 1;
  int32_t dh = 0;
  if (!pull) dh += sh((e > 0 ? SPIN : -SPIN) * fighter, 8);
  else dh += sh(sh(e, 4) * fighter, 8);
  if (pull) dh += sh(eu * tau, 12); // on a slack line nothing holds it into the wind
  dh += sh(SIN[(ph_[i] + steps * 9) & 4095] * tau, 19);
  hd = (hd + dh) & 4095;
  hd_[i] = hd;
  pull_[i] = pull;
  // speed along the nose, or a slack drift
  const int32_t depthF = 256 - ((z_[i] * 150) >> 8);
  int32_t sp = (((VP * g_) >> 8) * depthF) >> 8;
  sp = (sp * (256 - (tau >> 1))) >> 8;
  int32_t wvx, wvy;
  if (pull) {
    wvx = sh(SIN[hd] * sp, 14);
    wvy = -sh(SIN[(hd + 1024) & 4095] * sp, 14);
  } else {
    wvx = lx_;
    wvy = 24 - (g_ >> 4);
  }
  vx_[i] += sh(wvx - vx_[i], 3);
  vy_[i] += sh(wvy - vy_[i], 3);
  int32_t nx = x + vx_[i];
  int32_t ny = y + vy_[i];
  // the line holds it within its length of the hand
  const int32_t dx4 = (nx - ax_[i]) >> 4;
  const int32_t dy4 = (ny - AY) >> 4;
  const int32_t d4 = isqrt(dx4 * dx4 + dy4 * dy4);
  const int32_t R4 = R_[i] >> 4;
  if (d4 > R4) {
    nx = ax_[i] + ((nx - ax_[i]) * R4) / d4;
    ny = AY + ((ny - AY) * R4) / d4;
    const int32_t vr = (vx_[i] * dx4 + vy_[i] * dy4) / d4;
    if (vr > 0) {
      vx_[i] -= (vr * dx4) / d4;
      vy_[i] -= (vr * dy4) / d4;
    }
    slack_[i] = 0;
  } else {
    slack_[i] = R4 - d4;
  }
  x_[i] = nx;
  y_[i] = ny;
}

static void looseStep(int32_t i) {
  const int32_t t = ++cutT_[i];
  // it flutters as the line goes, then settles into a slow turn
  hd_[i] = (hd_[i] + 40 + (t < 40 ? (40 - t) * 3 : 0)) & 4095;
  const int32_t vy = t < 60 ? -10 : clampI(-10 + ((t - 60) >> 3), -10, 22);
  vx_[i] += sh(lx_ * 2 - vx_[i], 5);
  vy_[i] += sh(vy - vy_[i], 5);
  x_[i] += vx_[i];
  y_[i] += vy_[i];
  // it falls away downwind, quickly at first
  z_[i] = imin(255, z_[i] + (t < 90 ? 2 : 1));
  const int32_t x = x_[i];
  const int32_t y = y_[i];
  if (z_[i] >= 255 || x < -(24 << 8) || x > 88 << 8 || y > (H + 24) << 8 || y < -(30 << 8)) on_[i] = 0;
}

static void reelStep(int32_t i) {
  vx_[i] += sh(sh(ax_[i] - x_[i], 6) - vx_[i], 3);
  vy_[i] += sh(220 - vy_[i], 3);
  x_[i] += vx_[i];
  y_[i] += vy_[i];
  hd_[i] = (hd_[i] + ((((0 - hd_[i] + 2048) & 4095) - 2048) >> 4)) & 4095;
  if (y_[i] > (H + 12) << 8) on_[i] = 0;
}

// a tail's length in 256ths of an LED, for a kite of half spine a
static inline int32_t tailLen(int32_t a, int32_t tau) { return (((tau * a) >> 8) * 1080) >> 8; }

// the tail hangs from the kite's foot as a chain: each point is drawn down and
// downwind, then set back one segment from the point above it
static void tailStep(int32_t i) {
  const int32_t o = i * NT;
  const int32_t tau = mode_[i] == 2 ? 0 : tauOf(i);
  const int32_t a = 2560 - ((z_[i] * 1664) >> 8);
  const int32_t hd = hd_[i];
  const int32_t fx = x_[i] - ((SIN[hd] * a) >> 14);
  const int32_t fy = y_[i] + ((SIN[(hd + 1024) & 4095] * a) >> 14);
  tlx_[o] = fx;
  tly_[o] = fy;
  const int32_t seg = tailLen(a, tau) / (NT - 1);
  if (seg < 64) {
    for (int32_t k = 1; k < NT; k++) {
      tlx_[o + k] = fx;
      tly_[o + k] = fy;
    }
    return;
  }
  // one Newton step toward 1/length puts each point back near one segment away
  const int32_t s4 = seg >> 4;
  const int32_t inv = (2048 << 12) / (s4 * s4);
  for (int32_t k = 1; k < NT; k++) {
    const int32_t sway = sh(SIN[(ph_[i] + steps * 40 - k * 300) & 4095] * seg, 16);
    const int32_t dx = tlx_[o + k] + lx_ * 4 + sway - tlx_[o + k - 1];
    const int32_t dy = tly_[o + k] + (seg >> 2) - tly_[o + k - 1];
    const int32_t r2 = imin((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4), 3 * s4 * s4);
    const int32_t f = clampI(6144 - ((r2 * inv) >> 12), 1024, 6144);
    tlx_[o + k] = tlx_[o + k - 1] + sh(dx * f, 12);
    tly_[o + k] = tly_[o + k - 1] + sh(dy * f, 12);
  }
}

// do the lines of i and j cross on the panel? Positions in 16ths of an LED.
static void fight(int32_t i, int32_t j, int32_t er) {
  const int32_t x1 = ax_[i] >> 4;
  const int32_t y1 = AY >> 4;
  const int32_t x2 = x_[i] >> 4;
  const int32_t y2 = y_[i] >> 4;
  const int32_t x3 = ax_[j] >> 4;
  const int32_t y3 = y1;
  const int32_t x4 = x_[j] >> 4;
  const int32_t y4 = y_[j] >> 4;
  const int32_t d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (d == 0) return;
  const int32_t un = (x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3);
  const int32_t vn = (x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1);
  if (d > 0) {
    if (un <= 0 || un >= d || vn <= 0 || vn >= d) return;
  } else if (un >= 0 || un <= d || vn >= 0 || vn <= d) {
    return;
  }
  // they saw only up among the kites, in the upper half of both lines
  const int32_t t = (int32_t)(((int64_t)un * 256) / d);
  if (t < 128 || (int32_t)(((int64_t)vn * 256) / d) < 128) return;
  const int32_t px = x1 + (((x2 - x1) * t) >> 8);
  const int32_t py = y1 + (((y2 - y1) * t) >> 8);
  if (py >= (H - 2) << 4 || py < 0 || px < 0 || px >= W << 4) return;
  const int32_t si = iabs(vx_[i]) + iabs(vy_[i]);
  const int32_t sj = iabs(vx_[j]) + iabs(vy_[j]);
  const int32_t rate = ((si + sj - 40) * er) >> 9;
  if (rate <= 0) return;
  wear_[i] += rate;
  wear_[j] += rate;
  if (si + sj > 40) {
    gx_[i] = px << 4;
    gy_[i] = py << 4;
    gt_[i] = GLINT;
  }
  if (wear_[i] >= str_[i]) cut(i, px << 4, py << 4);
  else if (wear_[j] >= str_[j]) cut(j, px << 4, py << 4);
}

static void step() {
  steps++;
  // the wind
  if (--gT <= 0) {
    gTo = rndInt(8) == 0 ? 420 : 140 + rndInt(232);
    gT = 120 + rndInt(420);
  }
  g_ = ease(g_, gTo, 6);
  if (--lxT <= 0) {
    lxTo = rndInt(41) - 20;
    lxT = 300 + rndInt(600);
  }
  lx_ = ease(lx_, lxTo, 5);
  const int32_t n = countOf();
  if (lt_ > 0) lt_--;
  for (int32_t i = 0; i < NMAX; i++) {
    if (ft_[i] > 0) ft_[i]--;
    if (!on_[i]) {
      if (i < n && lt_ == 0) {
        launch(i, false);
        lt_ = LAUNCH;
      }
      continue;
    }
    if (i >= n && mode_[i] == 0) mode_[i] = 2;
    if (mode_[i] == 0) flyStep(i, n);
    else if (mode_[i] == 1) looseStep(i);
    else reelStep(i);
    if (on_[i]) tailStep(i);
    if (gt_[i] > 0) gt_[i]--;
    wear_[i] -= wear_[i] >> 11;
  }
  const int32_t er = edgeOf();
  for (int32_t i = 0; i < NMAX; i++) {
    if (!on_[i] || mode_[i] != 0) continue;
    for (int32_t j = i + 1; j < NMAX; j++) {
      if (!on_[j] || mode_[j] != 0) continue;
      fight(i, j, er);
      if (mode_[i] != 0) break;
    }
  }
}

static void begin() {
  seed = rnd32();
  if (!seed) seed = 1;
  tacc = 0;
  steps = 0;
  g_ = 256;
  gTo = 256;
  gT = 0;
  lx_ = 0;
  lxTo = 0;
  lxT = 0;
  lt_ = 0;
  for (int32_t i = 0; i < NMAX; i++) {
    on_[i] = 0;
    mode_[i] = 0;
    ft_[i] = 0;
    gt_[i] = 0;
  }
  const int32_t n = countOf();
  for (int32_t i = 0; i < n; i++) launch(i, true);
  for (int32_t s = 0; s < PRE; s++) step();
}

// -------- drawing --------

static inline int32_t lerpI(int32_t a, int32_t b, int32_t w) { return a + (((b - a) * w) >> 8); }

static void light() {
  const int32_t h = k4V;
  const int32_t a = h <= 0 ? 0 : 1;
  const int32_t b = a + 1;
  const int32_t w = h <= 0 ? (h + 4096) >> 4 : h >> 4;
  Lsy = lerpI(SUNY[a], SUNY[b], w);
  Lgs = lerpI(GS[a], GS[b], w);
  Lfl = lerpI(FL[a], FL[b], w);
  Lbl = lerpI(BL[a], BL[b], w);
  Lds = lerpI(DS[a], DS[b], w);
  Lgr = lerpI(GLOWC[a][0], GLOWC[b][0], w);
  Lgg = lerpI(GLOWC[a][1], GLOWC[b][1], w);
  Lgb = lerpI(GLOWC[a][2], GLOWC[b][2], w);
  Ldr = lerpI(LDARK[a][0], LDARK[b][0], w);
  Ldg = lerpI(LDARK[a][1], LDARK[b][1], w);
  Ldb = lerpI(LDARK[a][2], LDARK[b][2], w);
  Llr = lerpI(LGLINT[a][0], LGLINT[b][0], w);
  Llg = lerpI(LGLINT[a][1], LGLINT[b][1], w);
  Llb = lerpI(LGLINT[a][2], LGLINT[b][2], w);
  for (int32_t y = 0; y < H; y++) {
    const int32_t f = (y * y) >> 6;
    for (int32_t c = 0; c < 3; c++) {
      const int32_t t = lerpI(TOP[a][c], TOP[b][c], w);
      const int32_t o = lerpI(HOR[a][c], HOR[b][c], w);
      ROW[y * 3 + c] = t + (((o - t) * f) >> 8);
    }
  }
}

// the sun's glow, 0..256, at an LED
static inline int32_t glowAt(int32_t x, int32_t y) {
  const int32_t dx = x - SUNX;
  const int32_t dy = y - Lsy;
  const int32_t k = (dx * dx + dy * dy) >> 4;
  return k < NG ? (GLOW[k] * Lgs) >> 8 : 0;
}

static void sky() {
  uint8_t* p = SKY;
  for (int32_t y = 0; y < H; y++) {
    const int32_t r0 = ROW[y * 3];
    const int32_t g0 = ROW[y * 3 + 1];
    const int32_t b0 = ROW[y * 3 + 2];
    const int32_t dy = y - Lsy;
    const int32_t dy2 = dy * dy;
    for (int32_t x = 0; x < W; x++, p += 3) {
      const int32_t dx = x - SUNX;
      const int32_t k = (dx * dx + dy2) >> 4;
      int32_t gw = k < NG ? (GLOW[k] * Lgs) >> 8 : 0;
      if (gw > 256) gw = 256;
      p[0] = (uint8_t)(r0 + (((Lgr - r0) * gw) >> 8));
      p[1] = (uint8_t)(g0 + (((Lgg - g0) * gw) >> 8));
      p[2] = (uint8_t)(b0 + (((Lgb - b0) * gw) >> 8));
    }
  }
}

// blend a colour into an LED, a of 256
static inline void mix(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t a) {
  if (a <= 0 || x < 0 || y < 0 || x >= W || y >= H) return;
  if (a > 256) a = 256;
  uint8_t* p = FB + (y * W + x) * 3;
  p[0] = (uint8_t)(p[0] + (((r - p[0]) * a) >> 8));
  p[1] = (uint8_t)(p[1] + (((g - p[1]) * a) >> 8));
  p[2] = (uint8_t)(p[2] + (((b - p[2]) * a) >> 8));
}

// a thread from (x0, y0) through the pull of (cx, cy) to (x1, y1), fading to nothing at (x0, y0)
static void thread(int32_t x0, int32_t y0, int32_t cx, int32_t cy, int32_t x1, int32_t y1, int32_t a, int32_t hz) {
  const int32_t adx = iabs(x1 - x0);
  const int32_t ady = iabs(y1 - y0);
  const bool steep = ady >= adx;
  const int32_t n = clampI((steep ? ady : adx) >> 8, 4, 200);
  // the curve by forward differences, in 65536ths of an LED
  const int32_t Ax = ((cx - x0) * 512) / n;
  const int32_t Ay = ((cy - y0) * 512) / n;
  const int32_t Bx = ((x0 - 2 * cx + x1) * 256) / (n * n);
  const int32_t By = ((y0 - 2 * cy + y1) * 256) / (n * n);
  // the stretch under the panel is skipped: the curve hangs below its chord
  int32_t k = 1;
  const int32_t lim = (H + 3) << 8;
  if (y0 > lim && y1 < y0) k = imax(1, ((y0 - lim) * n) / (y0 - y1));
  int32_t fx = (x0 << 8) + Ax * k + Bx * k * k;
  int32_t fy = (y0 << 8) + Ay * k + By * k * k;
  int32_t gx = Ax + Bx * (2 * k + 1);
  int32_t gy = Ay + By * (2 * k + 1);
  const int32_t tstep = 65536 / n;
  int32_t t16 = tstep * k;
  const int32_t alk = (a * (256 - hz)) >> 8;
  int32_t r = 0, g = 0, b = 0, ck = -99;
  for (; k <= n; k++, fx += gx, gx += Bx * 2, fy += gy, gy += By * 2, t16 += tstep) {
    const int32_t px = fx >> 8;
    const int32_t py = fy >> 8;
    if (py >= (H + 1) << 8 || py < -256 || px < -256 || px >= (W + 1) << 8) continue;
    if (k - ck >= 8) {
      // every eighth point, against the sky behind it: a pale thread on dark sky, a dark one on bright
      ck = k;
      const int32_t sp = (clampI(py >> 8, 0, H - 1) * W + clampI(px >> 8, 0, W - 1)) * 3;
      int32_t L = SKY[sp] > SKY[sp + 1] ? SKY[sp] : SKY[sp + 1];
      if (SKY[sp + 2] > L) L = SKY[sp + 2];
      const int32_t w = clampI((L - 96) * 3, 0, 256);
      r = Llr + (((Ldr - Llr) * w) >> 8);
      g = Llg + (((Ldg - Llg) * w) >> 8);
      b = Llb + (((Ldb - Llb) * w) >> 8);
    }
    const int32_t al = (alk * (t16 >> 8)) >> 8;
    // split across the two LEDs either side of the curve
    if (steep) {
      const int32_t X = (px - 128) >> 8;
      const int32_t f = (px - 128) & 255;
      mix(X, py >> 8, r, g, b, (al * (256 - f)) >> 8);
      mix(X + 1, py >> 8, r, g, b, (al * f) >> 8);
    } else {
      const int32_t Y = (py - 128) >> 8;
      const int32_t f = (py - 128) & 255;
      mix(px >> 8, Y, r, g, b, (al * (256 - f)) >> 8);
      mix(px >> 8, Y + 1, r, g, b, (al * f) >> 8);
    }
  }
}

// a kite's eight colours: either paper, over a spar or not, upper or lower half
static int32_t KC8[24];

static void kite(int32_t i) {
  const int32_t z = z_[i];
  const int32_t hz = (z * 110) >> 8;
  const int32_t a = 2560 - ((z * 1664) >> 8);  // half the spine, 10 LEDs near, 3.5 far
  const int32_t b = (a * 230) >> 8;
  const int32_t ia = (1 << 16) / a;
  const int32_t ib = (1 << 16) / b;
  const int32_t hd = hd_[i];
  const int32_t S = SIN[hd];
  const int32_t C = SIN[(hd + 1024) & 4095];
  const int32_t cx = x_[i];
  const int32_t cy = y_[i];
  // the light through the paper and the haze, once, from the sky behind its middle
  const uint8_t* sp = SKY + (clampI(cy >> 8, 0, H - 1) * W + clampI(cx >> 8, 0, W - 1)) * 3;
  const int32_t sky3[3] = {sp[0], sp[1], sp[2]};
  int32_t L = sky3[0] > sky3[1] ? sky3[0] : sky3[1];
  if (sky3[2] > L) L = sky3[2];
  const int32_t lit0 = Lfl + ((Lbl * (Lds + (((256 - Lds) * L) >> 8))) >> 8);
  const int32_t litS = (lit0 * (256 - ((Lbl * 150) >> 8))) >> 8;  // a spar's shadow
  for (int32_t q = 0; q < 8; q++) {
    const int32_t* c = PAPER[(q & 1) ? c2_[i] : c1_[i]];
    int32_t lit = (q & 2) ? litS : lit0;
    if (q & 4) lit = (lit * 232) >> 8;
    for (int32_t k = 0; k < 3; k++) {
      int32_t v = (c[k] * lit) >> 8;
      if (v > 255) v = 255;
      KC8[q * 3 + k] = v + (((sky3[k] - v) * hz) >> 8);
    }
  }
  const int32_t pat = pat_[i];
  const int32_t pu = (a * 40) >> 8;
  const int32_t pv = (b * 60) >> 8;
  const int32_t aS = (a * iabs(S)) >> 14;
  const int32_t aC = (a * iabs(C)) >> 14;
  const int32_t bS = (b * iabs(S)) >> 14;
  const int32_t bC = (b * iabs(C)) >> 14;
  const int32_t rX = ((aS > bC ? aS : bC) >> 8) + 2;
  const int32_t rY = ((aC > bS ? aC : bS) >> 8) + 2;
  const int32_t X0 = imax(0, (cx >> 8) - rX);
  const int32_t X1 = imin(W - 1, (cx >> 8) + rX);
  const int32_t Y0 = imax(0, (cy >> 8) - rY);
  const int32_t Y1 = imin(H - 1, (cy >> 8) + rY);
  const bool spars = a >= 768;
  const int32_t bow = (a * 80) >> 8;
  for (int32_t Y = Y0; Y <= Y1; Y++) {
    const int32_t ry = (Y << 8) + 128 - cy;
    const int32_t rx0 = (X0 << 8) + 128 - cx;
    int32_t U = rx0 * S - ry * C;
    int32_t V = rx0 * C + ry * S;
    for (int32_t X = X0; X <= X1; X++, U += S << 8, V += C << 8) {
      const int32_t u = U >> 14;
      const int32_t v = V >> 14;
      const int32_t m = (iabs(u) * ia + iabs(v) * ib) >> 8;
      if (m >= 256 + 64) continue;
      int32_t cov = (((256 - m) * b) >> 8) + 128;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      bool two;
      if (pat == 0) two = v < 0;
      else if (pat == 1) two = u > pu;
      else if (pat == 2) two = m < 120;
      else two = iabs(v) < pv;
      int32_t q = two ? 1 : 0;
      if (spars && (iabs(v) < 90 || iabs(u - bow) < 90)) q |= 2;
      if (v < 0) q |= 4;
      const int32_t* kc = KC8 + q * 3;
      if (cov == 256) {
        uint8_t* p = FB + (Y * W + X) * 3;
        p[0] = (uint8_t)kc[0];
        p[1] = (uint8_t)kc[1];
        p[2] = (uint8_t)kc[2];
      } else {
        mix(X, Y, kc[0], kc[1], kc[2], cov);
      }
    }
  }
}

static void tail(int32_t i) {
  const int32_t o = i * NT;
  const int32_t hz = (z_[i] * 110) >> 8;
  const int32_t* c = PAPER[c2_[i]];
  const int32_t lit = Lfl + ((Lbl * (Lds + (((256 - Lds) * 160) >> 8))) >> 8);
  const int32_t r = imin(255, (c[0] * lit) >> 8);
  const int32_t g = imin(255, (c[1] * lit) >> 8);
  const int32_t b = imin(255, (c[2] * lit) >> 8);
  for (int32_t k = 1; k < NT; k++) {
    const int32_t x0 = tlx_[o + k - 1];
    const int32_t y0 = tly_[o + k - 1];
    const int32_t dx = tlx_[o + k] - x0;
    const int32_t dy = tly_[o + k] - y0;
    const bool steep = iabs(dy) >= iabs(dx);
    const int32_t m = ((steep ? iabs(dy) : iabs(dx)) >> 8) + 1;
    const int32_t al = ((256 - hz) * (256 - (k * 170) / NT)) >> 8;
    const int32_t sx = dx / m;
    const int32_t sy = dy / m;
    int32_t px = x0 + sx, py = y0 + sy;
    for (int32_t j = 1; j <= m; j++, px += sx, py += sy) {
      if (steep) {
        const int32_t f = (px - 128) & 255;
        mix((px - 128) >> 8, py >> 8, r, g, b, (al * (256 - f)) >> 8);
        mix(((px - 128) >> 8) + 1, py >> 8, r, g, b, (al * f) >> 8);
      } else {
        const int32_t f = (py - 128) & 255;
        mix(px >> 8, (py - 128) >> 8, r, g, b, (al * (256 - f)) >> 8);
        mix(px >> 8, ((py - 128) >> 8) + 1, r, g, b, (al * f) >> 8);
      }
    }
  }
}

// the line parting: a flash that spreads and fades
static void snap(int32_t i, int32_t age) {
  const int32_t X = fx_[i] >> 8;
  const int32_t Y = fy_[i] >> 8;
  const int32_t a = ((SNAP - age) * 256) / SNAP;
  const int32_t L = 1 + (age >> 1);
  mix(X, Y, 255, 250, 230, a);
  for (int32_t k = 1; k <= L; k++) {
    const int32_t w = (a * (L + 1 - k)) / (L + 1);
    mix(X - k, Y, 255, 236, 190, w);
    mix(X + k, Y, 255, 236, 190, w);
    mix(X, Y - k, 255, 236, 190, w);
    mix(X, Y + k, 255, 236, 190, w);
  }
}

static void glint(int32_t i) {
  const int32_t X = gx_[i] >> 8;
  const int32_t Y = gy_[i] >> 8;
  const int32_t f = ((steps + i) & 1) ? 256 : 150;
  const int32_t a = (gt_[i] * f) / GLINT;
  mix(X, Y, 255, 250, 225, a);
  mix(X - 1, Y, 255, 240, 200, a >> 1);
  mix(X + 1, Y, 255, 240, 200, a >> 1);
  mix(X, Y - 1, 255, 240, 200, a >> 1);
  mix(X, Y + 1, 255, 240, 200, a >> 1);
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
  for (int32_t k = 0; k < NG; k++) {
    const int32_t d2 = k * 16;
    GLOW[k] = (int16_t)((256 * 360) / (360 + d2) + ((256 * 12) / (12 + d2)) * 2);
  }
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!SKY) SKY = (uint8_t*)PFMem::alloc(W * H * 3);
  skyK = -99999;
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tailsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kitesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &edgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hourK, -1.0f, 1.0f, 2.0f / 48.0f);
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
  if (k4V != skyK) {
    skyK = k4V;
    light();
    sky();
  }
  memcpy(FB, SKY, W * H * 3);
  // far first
  int32_t m = 0;
  for (int32_t i = 0; i < NMAX; i++)
    if (on_[i] || ft_[i] > 0) ord_[m++] = i;
  for (int32_t a = 1; a < m; a++) {
    const int32_t v = ord_[a];
    int32_t b = a - 1;
    while (b >= 0 && z_[ord_[b]] < z_[v]) {
      ord_[b + 1] = ord_[b];
      b--;
    }
    ord_[b + 1] = v;
  }
  for (int32_t q = 0; q < m; q++) {
    const int32_t i = ord_[q];
    const int32_t hz = (z_[i] * 110) >> 8;
    const int32_t la = 190;
    if (ft_[i] > 0) {
      // the parted line falling away
      const int32_t f = ft_[i];
      const int32_t mx = (ax_[i] + fx_[i]) >> 1;
      const int32_t my = ((AY + fy_[i]) >> 1) + (FALL - f) * 90;
      thread(ax_[i], AY, mx, my, fx_[i], fy_[i], (la * f) / FALL, hz);
    }
    if (!on_[i]) continue;
    if (mode_[i] == 1) {
      // the cut line hanging under it
      const int32_t ex = x_[i] - vx_[i] * 24;
      const int32_t ey = y_[i] + dl_[i];
      thread(ex, ey, x_[i] - vx_[i] * 6, y_[i] + (dl_[i] >> 1), x_[i], y_[i], la, hz);
    } else {
      const int32_t sag = 1024 + (slack_[i] << 6);
      const int32_t mx = (ax_[i] + x_[i]) >> 1;
      const int32_t my = ((AY + y_[i]) >> 1) + sag;
      thread(ax_[i], AY, mx, my, x_[i], y_[i], la, hz);
    }
    if (mode_[i] != 2 && tauOf(i) > 40) tail(i);
    kite(i);
    if (gt_[i] > 0 && mode_[i] == 0) glint(i);
  }
  // the partings over everything
  for (int32_t i = 0; i < NMAX; i++)
    if (ft_[i] > FALL - SNAP) snap(i, FALL - ft_[i]);
  const uint8_t* p = FB;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}

}  // namespace CutLoose
