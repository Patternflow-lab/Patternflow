// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Two-Way Time
// Author:  patternflow-lab
// Lineage: original, pattern round 757; the record a seismologist or a radar takes before anybody draws the ground from it, and the layers of equal travel time Pierre Goupillaud wrote down for it in 1961 (from memory)
// Twin:    incoming/pattern-study/patterns/two-way-time.js (the JavaScript is the source of truth)
//
// The device's copy of Two-Way Time, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Inside a layer light only moves along, so there is nothing to work out
// there. Sums are done at the four seams, once for every half row of the
// record, and what leaves each seam either way is written down. An LED reads
// the seam on its left and the seam on its right as many half rows ago as the
// light took to come. That is the same all the way down a column, so a column
// works it out once and then steps down the record two at a time.
//
// Only the knobs are floats, and libm is never called. The record takes 14 KB,
// the colours 4 KB and the sines 2 KB, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TwoWayTime {
const char* NAME = "Two-Way Time";
const char* const KNOB_LABELS[4] = {"Seams", "Flashes", "Slant", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, B_ = 4, PAST = 224, N_ = (PAST + H_ + 2) * 2;  // seams, rows of record before the top one, and half rows in all
constexpr int32_t REST[B_] = {3000, 6500, 9800, 13200};  // where the seams stand, 256 is an LED
constexpr int32_t WIDE[B_] = {1700, 2200, 2200, 1800};  // how far they wander
constexpr int32_t UNLIKE[B_ + 1] = {-170, 220, -210, 230, -180};  // how much slower or quicker each layer is, 256 is all of it. They drift, so the kinks open and close
constexpr uint8_t INK[5][24] = {  // what goes in, dark to light, and then what is turned back
  {30, 40, 66, 124, 142, 182, 214, 222, 238, 255, 253, 248, 60, 26, 10, 204, 110, 56, 255, 190, 128, 255, 246, 230},
  {60, 30, 8, 214, 136, 50, 255, 224, 160, 255, 252, 240, 0, 16, 62, 0, 70, 170, 70, 170, 230, 230, 246, 255},
  {44, 40, 70, 150, 140, 206, 236, 226, 244, 255, 252, 246, 60, 0, 44, 212, 30, 92, 255, 132, 108, 255, 240, 224},
  {70, 26, 0, 226, 100, 20, 255, 190, 110, 255, 250, 232, 24, 0, 70, 84, 30, 200, 176, 150, 255, 244, 242, 255},
  {46, 46, 48, 142, 142, 144, 222, 221, 218, 255, 253, 248, 26, 28, 34, 98, 104, 118, 184, 190, 204, 246, 249, 255},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float seamsK = 0.0f, flashesK = 2.0f, slantK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static int16_t go[B_ + 1][N_], back[B_ + 1][N_];  // what leaves each seam, onward and turned back
static uint32_t tint[2][512];
static int16_t sin_[1024], fall_[257];
static int32_t k_[4], in_[2], at_[B_], to_[B_];
static uint32_t ms = 0, seed = 1;
static int32_t acc = 0, lit = -1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 30; b; b >>= 2) {
    if (v >= r + b) v -= r + b, r = (r >> 1) + b;
    else r >>= 1;
  }
  return r;
}
static inline int32_t turn(uint32_t rate) { return (int32_t)((ms * rate) >> 8); }  // 65536 is a turn. It comes round without a seam
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023, v = sin_[i]; return v + (((sin_[(i + 1) & 1023] - v) * (a & 63)) >> 6); }
static int32_t next(uint32_t n) { seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5; return (int32_t)((seed >> 8) % n); }

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t i = 0, e = 16384 << 8; i <= 256; i++, e -= e / 46) fall_[i] = (int16_t)(e >> 8);
  memset(go, 0, sizeof go), memset(back, 0, sizeof back);
  for (int i = 0; i < B_; i++) at_[i] = to_[i] = 0;
  acc = 0, lit = -1, first = true;
  seed = esp_random();
  if (!seed) seed = 1;
  ms = (uint32_t)next(1000000), in_[0] = next(1 << 24), in_[1] = next(1 << 24);
}

static int32_t every() {  // from one flash to the next, 256 is a row
  constexpr int32_t P[5] = {128, 92, 64, 48, 37};
  const int32_t h = least(3, k_[1] >> 8);
  return P[h] * 256 + (P[h + 1] - P[h]) * (k_[1] - h * 256);
}
static int32_t slant() { return 330 + ((k_[2] * (k_[2] < 0 ? 190 : 320)) >> 8); }  // rows light takes to cross an LED, 256 is one

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&seamsK, &flashesK, &slantK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 || i == 2 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000, P = every();  // 65536 is one flash
  acc -= d * 1000, ms += (uint32_t)d;
  in_[0] = (in_[0] + d * 65536 * 4 / P) & 0xffffff, in_[1] = (in_[1] + d * 65536 * 3 / P) & 0xffffff;
  bool still = true;
  for (int i = 0; i < B_; i++) if (abs(to_[i] - at_[i]) > 200) still = false;
  if (still && input.btnPressed[0]) {  // all of them one way, and back the next time
    const int32_t way = to_[0] > 0 ? -1 : 1;
    for (int i = 0; i < B_; i++) to_[i] = way * (700 + next(1500));
  }
  const int32_t cap = most(1, P * d / (slant() * 24));  // slow light and close flashes make more of a shove, so there the seams go gently
  for (int i = 0; i < B_; i++) {
    const int32_t far = to_[i] - at_[i], g = far * d / 520;
    at_[i] += clip(g ? g : far > 0 ? 1 : far < 0 ? -1 : 0, -cap, cap);
  }
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (int32_t m = 0; m < 2; m++) {
    int32_t ink[12];
    for (int32_t i = 0; i < 12; i++) ink[i] = (INK[l][m * 12 + i] * (256 - f) + INK[l + 1][m * 12 + i] * f) >> 8;
    for (int32_t i = 0; i < 512; i++) {
      const int32_t e = 65536 * 76 / (76 + i), q = least(1023, (65536 - e) >> 6), j = q >> 8, g = q & 255;
      uint32_t c = 0;
      for (int32_t z = 2; z >= 0; z--) c = (c << 8) | (uint32_t)(((j ? ink[j * 3 - 3 + z] : 0) * (256 - g) + ink[j * 3 + z] * g) >> 8);
      tint[m][i] = c;
    }
  }
}

static void flashes(int16_t* out, int32_t phase, int32_t P, int32_t salt) {  // what goes in from one side, at every half row of the record
  const int32_t step = 65536 * 128 / P, rise = 65536 * 400 / P;
  for (int32_t n = 0, t = phase - (N_ - 1) * step; n < N_; n++, t += step) {
    int32_t v = 0;
    for (int32_t o = 0; o < 2; o++) {
      const int32_t i = (t >> 16) - o, r = (int32_t)(((uint32_t)((i & 255) + salt) * 40503u) >> 4), a = t - i * 65536 - r % 26000;  // each comes a little early or late, some are fainter and some die away slower
      if (a < 0) continue;
      const int32_t big = 4700 + ((r >> 5) & 4095);
      v += a < rise ? big * a / rise : (big * fall_[least(256, (a - rise) >> (r & 96 ? 9 : 8))]) >> 14;
    }
    out[n] = (int16_t)v;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit) lit = k_[3], light();
  const int32_t P = every(), all = (slant() * (256 + (sine(turn(430)) >> 8))) >> 8, unlike = 150 + ((k_[0] * (k_[0] < 0 ? 96 : 66)) >> 8);
  const int32_t calm = least(256, P * 5 / all);  // and wander less
  int32_t X[B_ + 2], slow[B_ + 1], late[B_ + 1], turned[B_], through[B_];
  X[0] = 0, X[B_ + 1] = W_ * 256;
  for (int32_t i = 0; i < B_; i++) X[i + 1] = clip(REST[i] + at_[i] + ((sine(turn(520 + i * 139) + i * 23170) * ((WIDE[i] * calm) >> 8)) >> 14), X[i] + 1900, (W_ - 8 * (B_ - i)) * 256);
  for (int32_t i = 0; i <= B_; i++) slow[i] = 256 + (((UNLIKE[i] + ((sine(turn(640 + i * 117) + i * 40503) * 60) >> 14)) * unlike) >> 8);
  for (int32_t i = 0; i < B_; i++) turned[i] = (slow[i + 1] - slow[i]) * 16384 / (slow[i + 1] + slow[i]), through[i] = root(268435456 - turned[i] * turned[i]);
  for (int32_t i = 0; i <= B_; i++) slow[i] = most(40, (slow[i] * all) >> 8), late[i] = most(512, ((X[i + 1] - X[i]) * slow[i]) >> 7);  // to cross the layer, 256 is half a row
  flashes(go[0], in_[0], P, 0);
  flashes(back[B_], in_[1], P + (P >> 1), 77);
  for (int32_t n = 0; n < N_; n++) for (int32_t i = 0; i < B_; i++) {  // at a seam, some goes on and some is turned back
    int32_t l = 0, r = 0;
    const int32_t a = (n << 8) - late[i], b = (n << 8) - late[i + 1];
    if (a >= 256) { const int16_t* const j = go[i] + (a >> 8); l = (j[-1] * (256 - (a & 255)) + j[0] * (a & 255)) >> 8; }
    if (b >= 256) { const int16_t* const j = back[i + 1] + (b >> 8); r = (j[-1] * (256 - (b & 255)) + j[0] * (b & 255)) >> 8; }
    go[i + 1][n] = (int16_t)clip((l * through[i] - r * turned[i]) >> 14, -32000, 32000);
    back[i][n] = (int16_t)clip((r * through[i] + l * turned[i]) >> 14, -32000, 32000);
  }
  for (int32_t x = 0, i = 0; x < W_; x++) {
    const int32_t p = x * 256 + 128;
    while (p >= X[i + 1]) i++;
    const int32_t o = slow[i] >> 1, a = (PAST << 9) - least((PAST - 4) << 9, ((p - X[i]) * slow[i]) >> 7), b = (PAST << 9) - least((PAST - 4) << 9, ((X[i + 1] - p) * slow[i]) >> 7);
    const int32_t t[4] = {a - o, a + (o >> 1), b - o, b + (o >> 1)}, f0 = t[0] & 255, f1 = t[1] & 255, f2 = t[2] & 255, f3 = t[3] & 255;
    const int16_t *g0 = go[i] + (t[0] >> 8), *g1 = go[i] + (t[1] >> 8), *b0 = back[i] + (t[2] >> 8), *b1 = back[i] + (t[3] >> 8);
    for (int32_t y = 0; y < H_; y++, g0 += 2, g1 += 2, b0 += 2, b1 += 2) {
      const int32_t u = (((g0[0] * (256 - f0) + g0[1] * f0) >> 8) + ((g1[0] * (256 - f1) + g1[1] * f1) >> 8)) >> 1;
      const int32_t d = (((b0[0] * (256 - f2) + b0[1] * f2) >> 8) + ((b1[0] * (256 - f3) + b1[1] * f3) >> 8)) >> 1;
      const uint32_t q = tint[0][least(511, (u * u) >> 19)], e = tint[1][least(511, (d * d) >> 19)];
      PFCanvas::setPixel(x, y, (uint8_t)least(255, (int32_t)((q & 255) + (e & 255))), (uint8_t)least(255, (int32_t)(((q >> 8) & 255) + ((e >> 8) & 255))), (uint8_t)least(255, (int32_t)((q >> 16) + (e >> 16))));
    }
  }
  PFCanvas::present();
}
}  // namespace TwoWayTime
