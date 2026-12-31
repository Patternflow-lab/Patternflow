// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dynamic Aperture
// Author:  patternflow-lab
// Lineage: original, pattern round 789, sheet 791. A ring that stores a beam
//          has sextupole magnets in it, whose push grows with the square of how
//          far out a particle flies. Near the middle the beam goes round for
//          hours, and past a certain edge the same magnets throw it out. That
//          edge is the dynamic aperture. Michel Henon, who came to it from the
//          orbits of stars, worked out the same map in 1969. From memory
// Twin:    incoming/pattern-study/patterns/dynamic-aperture.js (the JavaScript is the source of truth)
//
// The device's copy of Dynamic Aperture, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The strikes are taken back for a point at every other LED, 2145 of
// them. Until the next strike or a turn of the first two knobs only the oldest
// one changes, so what the other five make is kept. Four points in one pane, or
// in one gap, have nothing else between them. Only where an edge runs through
// is it looked at, four times to an LED.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DynamicAperture {
const char* NAME = "Dynamic Aperture";
const char* const KNOB_LABELS[4] = {"Crease", "Force", "Ribbon", "Gap"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t NX = 33, NY = 65, HELD = 6, FAR_ = 87040;  // a point at every other LED, the strikes it is bent by, and 340 LEDs, 256 to one
constexpr int32_t LOW_[4] = {0, 0, 0, -256}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {0.0f, 0.0f, 0.0f, -1.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t GLOW[5][3] = {{0, 0, 0}, {0, 0, 96}, {40, 24, 255}, {176, 96, 255}, {255, 232, 240}};  // from pulled apart to not at all
constexpr int16_t LIT[4] = {0, 256, 256, 512};  // of an LED, by two of its four looks
constexpr uint16_t TURNS[5] = {10600, 14200, 18400, 22800, 25200};  // how far round it is from one strike to the next, 65536 to a circle

float creaseK = 0.0f, forceK = 2.0f, ribbonK = 0.0f, gapK = 0.06f;  // where the Lab opens them

static uint8_t ink_[1025][3];
static int16_t wave_[1025], lit_[2][NX], haze_[2][NX];
static int32_t mx_[NX * NY], my_[NX * NY], px_[3][NX], py_[3][NX], over_[NX], co_[HELD], si_[HELD], bend_[HELD], fold_[HELD], push_[HELD];
static uint8_t in_[NX * NY];
static bool kept_;
static int32_t k_[4], at_[HELD], hit_[HELD], turn_, left_, age_, wait_, part_, rest_;
static uint32_t dice_, n_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}

static void strike() {  // the longer it waited, the harder it comes. A tap soon after another is a light one
  for (int32_t i = HELD - 1; i > 0; i--) hit_[i] = hit_[i - 1], at_[i] = at_[i - 1];
  const uint32_t h = mix(dice_, ++n_);
  if (--left_ < 0) left_ = 5 + ((h >> 8) & 3), turn_ = TURNS[(h >> 12) % 5];
  hit_[0] = clip(100 + ((age_ * 66) >> 8), 130, 380), at_[0] = (at_[0] + turn_) & 65535;
  kept_ = false, age_ = 0, wait_ = 450 + (((h & 255) * 650) >> 8);  // milliseconds to the next
}

void setup() {
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  dice_ = esp_random(), n_ = 0, turn_ = 0, left_ = 0, wait_ = 0, part_ = 0, rest_ = 0;
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t z = 64 * (i & 256 ? 256 - (i & 255) : i & 255), zz = (z * z) >> 14, a = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    wave_[i] = (int16_t)(i & 512 ? -a : a);  // a sine, 16384 to one
    const int32_t u = i * 4, j = least(3, u >> 10), g = u - (j << 10);
    for (int32_t z = 0; z < 3; z++) ink_[i][z] = (uint8_t)(GLOW[j][z] + (((GLOW[j + 1][z] - GLOW[j][z]) * g) >> 10));
  }
  for (int32_t i = 0; i < HELD; i++) at_[i] = 0, hit_[i] = 0;
  at_[0] = (int32_t)(dice_ & 65535);
  for (int32_t i = 0; i < HELD; i++) age_ = 700, strike();
  age_ = 300;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&creaseK, &forceK, &ribbonK, &gapK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    const int32_t v = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (v != k_[i] && i < 2) kept_ = false;
    k_[i] = v;
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000, age_ += ms, rest_ = most(0, rest_ - ms);
  const bool tap = input.btnPressed[1] && !rest_;
  if (tap) rest_ = 240;  // pressed again sooner it does nothing, so it can not be made to flash
  if (tap || age_ >= wait_) strike();
}

static inline int32_t doublings(int32_t q) {  // 64 to one
  const int32_t l = 31 - __builtin_clz((uint32_t)q | 1u);
  return l * 64 + (l > 6 ? (q >> (l - 6)) & 63 : (q << (6 - l)) & 63);
}
static inline int32_t sine(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 6;
  return wave_[i] + (((wave_[i + 1] - wave_[i]) * (a & 63)) >> 6);
}
static inline int32_t apart(int32_t ax, int32_t ay, int32_t bx, int32_t by) {  // 256 when they are as far apart as at first
  const int32_t u = (bx - ax) >> 5, v = (by - ay) >> 5;
  return u * u + v * v;
}
static inline bool back(int32_t i, int32_t& X, int32_t& Y) {  // one strike taken back. Whether it is still on the sheet
  const int32_t a = (co_[i] * X + si_[i] * Y) >> 14, b = a >> 3;  // how far out it flies, along the way the magnet pushes by
  const int32_t v = clip(((((b * b) >> 8) * bend_[i]) >> 9) + ((((a < 0 ? -a : a) >> 2) * fold_[i]) >> 10) - push_[i], -120000, 120000);
  X += (si_[i] * v) >> 14, Y -= (co_[i] * v) >> 14;
  if (X <= FAR_ && X >= -FAR_ && Y <= FAR_ && Y >= -FAR_) return true;
  X = clip(X, -FAR_, FAR_), Y = clip(Y, -FAR_, FAR_);
  return false;
}
static inline int32_t where(int32_t a, int32_t b, int32_t c, int32_t d, int32_t wide) {  // 1 with all four in one pane, 0 with all four in one gap, 2 with an edge between them
  const int32_t lo = least(least(a, b), least(c, d)), hi = most(most(a, b), most(c, d));
  if ((lo >> 16) != (hi >> 16)) return 2;
  return (hi & 65535) < wide ? 1 : (lo & 65535) >= wide ? 0 : 2;
}
static inline uint32_t looks(int32_t a, int32_t b, int32_t c, int32_t d, int32_t wide) {  // which of sixteen looks between the four points are in a pane, the first one in the highest bit
  const uint32_t open = (uint32_t)wide << 16, down = (uint32_t)(c - a) * 16384u, across = (uint32_t)(b - a) * 16384u, twist = (uint32_t)(d - c - b + a) * 2048u;
  uint32_t m = 0, row = (uint32_t)a * 65536u + (uint32_t)(c + b - 2 * a) * 8192u + (uint32_t)(d - c - b + a) * 1024u, step = across + twist;
  for (int32_t g = 0; g < 4; g++, row += down + twist, step += 2 * twist) {
    uint32_t u = row;
    for (int32_t f = 0; f < 4; f++, u += step) m = 2 * m + (u < open);
  }
  return m;
}

void draw() {
  const int32_t hard = k_[1] < 512 ? 64 + ((k_[1] * 24) >> 6) : 256 + (((k_[1] - 512) * 56) >> 8), square = (357 * hard) >> 8, line = (2500 * (hard > 256 ? 256 + ((hard - 256) >> 2) : hard)) >> 8, soft = 256 - k_[0], sharp = least(256, 3 * k_[0]);
  const int32_t gone = (least(256, age_ * 256 / wait_) * 160) >> 8;  // the oldest strike is let go while the newest waits, five eighths of it. The rest goes when the next one comes
  for (int32_t i = kept_ ? HELD - 1 : 0; i < HELD; i++) {
    const int32_t w = (hit_[i] * (i == HELD - 1 ? 256 - gone : 256)) >> 8;
    co_[i] = sine(at_[i] + 16384), si_[i] = sine(at_[i]), bend_[i] = (((square * w) >> 8) * soft) >> 8, fold_[i] = (((line * w) >> 8) * sharp) >> 8, push_[i] = ((4992 + hard * 8) * w) >> 8;
  }
  if (!kept_) for (int32_t y = 0, j = 0; y < NY; y++) for (int32_t x = 0; x < NX; x++, j++) {  // where every point was before all the strikes but the oldest, the last one taken back first
    int32_t X = x * 512 - 4096, Y = y * 512 - 21504, i = 0;
    while (i < HELD - 1 && back(i, X, Y)) i++;
    mx_[j] = X, my_[j] = Y, in_[j] = i == HELD - 1;
  }
  kept_ = true;
  const int32_t wide = 45875 - k_[3] * 60, lo = (65536 - wide) >> 1, more = 2048 + k_[2] * 6;  // of 65536 to a pane and the gap after it
  const int32_t across = wide + (((65536 - wide) * k_[2]) >> 9), on = (65536 - across) >> 1, glow = k_[2];  // the gaps that run the other way get half as wide, and fill with light
  const int32_t mean = ((wide >> 8) * (across >> 8)) >> 6, rest = glow ? ((wide >> 8) * (256 - (across >> 8))) >> 6 : 0;
  const int32_t melt = 1838 - 2 * doublings(more);  // from there on a pane is about as fine as the LEDs, and melts into the gap round it
  for (int32_t x = 0; x < NX; x++) over_[x] = 0;
  uint8_t stays[3][NX];
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = -1; y < NY; y++) {
    const int32_t c = (y + 3) % 3, d = (y + 4) % 3;
    if (y < NY - 1) {  // the row below, before the oldest strike as well
      const int32_t* const mx = mx_ + (y + 1) * NX, *const my = my_ + (y + 1) * NX;
      const uint8_t* const in = in_ + (y + 1) * NX;
      for (int32_t x = 0; x < NX; x++) {
        int32_t X = mx[x], Y = my[x];
        stays[d][x] = in[x] && back(HELD - 1, X, Y);
        px_[d][x] = X, py_[d][x] = Y;
      }
    }
    if (y < 0) continue;
    const int32_t *const pc = px_[c], *const qc = py_[c], *const pd = px_[d], *const qd = py_[d];
    int16_t *const lc = lit_[y & 1], *const hc = haze_[y & 1];
    for (int32_t x = 0, last = 0; x < NX; x++) {  // how far the sheet is pulled apart there. The farther, the darker, and black at six and a half times
      const int32_t next = x < NX - 1 ? apart(pc[x], qc[x], pc[x + 1], qc[x + 1]) : 0, below = y < NY - 1 ? apart(pc[x], qc[x], pd[x], qd[x]) : 0;
      const int32_t q = most(0, doublings((most(last, next) + most(over_[x], below)) >> 1) - 512);
      last = next, over_[x] = below, hc[x] = (int16_t)q, lc[x] = stays[c][x] ? (int16_t)clip(1024 - ((q * 759) >> 8), 0, 1024) : 0;
    }
    if (!y) continue;
    const int32_t b = (y + 2) % 3, top = 2 * y - 2;
    const int32_t *const pb = px_[b], *const qb = py_[b];
    const int16_t *const lb = lit_[(y - 1) & 1], *const hb = haze_[(y - 1) & 1];
    for (int32_t x = 0; x < NX - 1; x++) {  // two by two LEDs between four points
      const int32_t l0 = lb[x], l1 = lb[x + 1], l2 = lc[x], l3 = lc[x + 1];
      int32_t fine = 0;
      uint32_t m = 0, w = 0;  // four looks for every LED, for the panes and for the gaps that fill
      if (l0 | l1 | l2 | l3) {
        fine = clip((((hb[x] + hb[x + 1] + hc[x] + hc[x + 1]) >> 2) - melt) * 2, 0, 256);
        if (fine < 256) {
          const int32_t u0 = pb[x] * 8 - on, u1 = pb[x + 1] * 8 - on, u2 = pc[x] * 8 - on, u3 = pc[x + 1] * 8 - on, us = where(u0, u1, u2, u3, across);
          const uint32_t mu = us == 1 ? 65535u : us ? looks(u0, u1, u2, u3, across) : 0;
          if (mu || glow) {
            const int32_t v0 = ((qb[x] * more) >> 8) - lo, v1 = ((qb[x + 1] * more) >> 8) - lo, v2 = ((qc[x] * more) >> 8) - lo, v3 = ((qc[x + 1] * more) >> 8) - lo, vs = where(v0, v1, v2, v3, wide);
            const uint32_t mv = vs == 1 ? 65535u : vs ? looks(v0, v1, v2, v3, wide) : 0;
            m = mu & mv, w = glow ? mv & ~mu : 0;
          }
        }
      }
      if (!(m | w) && !fine) {  // nothing but gap, or black
        PFCanvas::setPixel(2 * x, top, 0, 0, 0), PFCanvas::setPixel(2 * x + 1, top, 0, 0, 0), PFCanvas::setPixel(2 * x, top + 1, 0, 0, 0), PFCanvas::setPixel(2 * x + 1, top + 1, 0, 0, 0);
        continue;
      }
      for (int32_t r = 0; r < 2; r++, m <<= 8, w <<= 8) {
        int32_t n0 = LIT[(m >> 14) & 3] + LIT[(m >> 10) & 3], n1 = LIT[(m >> 12) & 3] + LIT[(m >> 8) & 3];
        n0 += ((mean - n0) * fine) >> 8, n1 += ((mean - n1) * fine) >> 8;
        const int32_t g = 1 + 2 * r, le = l0 * (4 - g) + l2 * g, ri = l1 * (4 - g) + l3 * g, o = (le * 3 + ri) >> 4, p = (le + ri * 3) >> 4;
        const uint8_t *const a = ink_[o], *const e = ink_[p];
        if (!(w | (uint32_t)(glow * fine))) {
          PFCanvas::setPixel(2 * x, top + r, (uint8_t)((a[0] * n0) >> 10), (uint8_t)((a[1] * n0) >> 10), (uint8_t)((a[2] * n0) >> 10));
          PFCanvas::setPixel(2 * x + 1, top + r, (uint8_t)((e[0] * n1) >> 10), (uint8_t)((e[1] * n1) >> 10), (uint8_t)((e[2] * n1) >> 10));
          continue;
        }
        int32_t g0 = LIT[(w >> 14) & 3] + LIT[(w >> 10) & 3], g1 = LIT[(w >> 12) & 3] + LIT[(w >> 8) & 3];
        g0 += ((rest - g0) * fine) >> 8, g1 += ((rest - g1) * fine) >> 8;
        const uint8_t *const i = ink_[(o * glow) >> 8], *const j = ink_[(p * glow) >> 8];
        PFCanvas::setPixel(2 * x, top + r, (uint8_t)((a[0] * n0 + i[0] * g0) >> 10), (uint8_t)((a[1] * n0 + i[1] * g0) >> 10), (uint8_t)((a[2] * n0 + i[2] * g0) >> 10));
        PFCanvas::setPixel(2 * x + 1, top + r, (uint8_t)((e[0] * n1 + j[0] * g1) >> 10), (uint8_t)((e[1] * n1 + j[1] * g1) >> 10), (uint8_t)((e[2] * n1 + j[2] * g1) >> 10));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace DynamicAperture
