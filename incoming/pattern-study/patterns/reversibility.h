// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Reversibility
// Author:  patternflow-lab
// Lineage: original, pattern round 762; the driven pendulum, and Loschmidt's objection to Boltzmann in 1876, that every motion can be run backwards (from memory)
// Twin:    incoming/pattern-study/patterns/reversibility.js (the JavaScript is the source of truth)
//
// The device's copy of Reversibility, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A step is one reading of a table and two additions an LED, and there
// are thirty steps a second. Everybody going home after a turn of K2 is four
// times that. Drawing is a look at the four neighbours, two readings of a
// running sum and one division an LED.
//
// Only the knobs are floats, and libm is never called. How fast each pendulum
// goes is 16 KB of PFMem, taken once. Where it is stays in fast memory with the
// tables, 31 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Reversibility {
const char* NAME = "Reversibility";
const char* const KNOB_LABELS[4] = {"Moment", "Push", "Cuts", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, FAR_ = 360, NEAR_ = 45, START = 240, SHOW = 200, RATE = 7680;  // time is counted in steps, thirty a second, and kept in 256ths of one
constexpr uint8_t INK[5][30] = {  // five steps of light for the pendulums that turn one way, five for the others
  {8, 7, 6, 46, 42, 38, 128, 120, 110, 212, 204, 192, 255, 252, 244, 2, 4, 24, 14, 28, 96, 60, 90, 190, 170, 190, 236, 250, 252, 255},
  {0, 10, 12, 6, 48, 50, 50, 128, 122, 160, 212, 200, 246, 255, 250, 18, 4, 14, 84, 30, 54, 190, 100, 120, 240, 184, 186, 255, 246, 240},
  {4, 4, 14, 26, 30, 52, 96, 106, 136, 190, 198, 220, 255, 255, 255, 16, 2, 4, 74, 8, 12, 176, 34, 30, 238, 130, 104, 255, 240, 226},
  {4, 4, 14, 26, 30, 52, 96, 106, 136, 190, 198, 220, 255, 255, 255, 16, 0, 36, 64, 14, 120, 140, 70, 220, 214, 170, 250, 250, 240, 255},
  {4, 4, 14, 26, 30, 52, 96, 106, 136, 190, 198, 220, 255, 255, 255, 8, 7, 6, 46, 42, 38, 128, 120, 110, 212, 204, 192, 255, 252, 244},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float timeK = 0.0f, pushK = 2.0f, cutsK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint16_t at_[N_];         // where each pendulum is
static int16_t* go_ = nullptr;  // how far it goes in a step, 16 to one
static uint8_t tint[17][128][3];
static int16_t sin_[1024], push_[1024];
static int32_t sum[1025];
static int32_t k_[4], n_ = 0, t_ = 0, way = 1, rush = 0, pace = 256, hand = 0, used = 0, out_ = 0, show = 0, wave[2], off_[2];
static uint32_t seed = 1;
static int32_t acc = 0, lit = -1, cut = -1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 65536 is a turn
static int32_t next(uint32_t n) { seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5; return (int32_t)((seed >> 8) % n); }

static void roll(int32_t i) {  // the second push goes round at a pace of its own. It is a new one each time, and can only be changed while they are all together
  const int32_t w = 380 + next(160);
  wave[i] = w * (next(2) * 2 - 1);
  off_[i] = next(65536);
}
static void force() {
  const int32_t i = n_ < 0 ? 0 : 1, a = off_[i] + wave[i] * n_, hard = (used * 72 + most(0, used - 512) * 136) >> 8;
  for (int32_t j = 0; j < 1024; j++) push_[j] = (int16_t)((sin_[j] * 297 + sine(j * 64 - a) * hard) >> 14);
}
static void home(int32_t i) {
  if (k_[1] == used) roll(i);  // with a new push they go the same way again, so what is seen is what the push does
  used = k_[1];
}
static void on() {
  force();
  for (int32_t i = 0; i < N_; i++) {
    const int32_t v = (int16_t)(go_[i] - push_[at_[i] >> 6]);
    go_[i] = (int16_t)v, at_[i] = (uint16_t)(at_[i] + (v >> 4));
  }
  if (!++n_) home(1);
}
static void undo() {
  n_--, force();
  for (int32_t i = 0; i < N_; i++) {
    const int32_t v = go_[i], a = (uint16_t)(at_[i] - (v >> 4));
    at_[i] = (uint16_t)a, go_[i] = (int16_t)(v + push_[a >> 6]);
  }
  if (!n_) home(0);
}

void setup() {
  if (!go_) go_ = (int16_t*)PFMem::alloc(N_ * sizeof(int16_t));
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[(512 + i) & 1023] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  seed = esp_random();
  if (!seed) seed = 1;
  acc = 0, lit = -1, cut = -1, first = true, n_ = 0, t_ = 0, way = 1, rush = 0, pace = 256, hand = 0, used = 0, out_ = 0, show = 0;
  const int32_t a = 58000 + next(3000), c = sine(a + 16384), d = sine(a), cx = 30000 + next(5000), cy = 1000 + next(1400);  // the panel is laid askew over all the ways a pendulum can start, near the top, where the least thing decides
  if (go_) for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++) {
    const int32_t X = x * 2 - 63, Y = y * 2 - 127;
    at_[y * W_ + x] = (uint16_t)(cx + ((X * c - Y * d) >> 6)), go_[y * W_ + x] = (int16_t)(cy + (((X * d + Y * c) * 3) >> 9));
  }
  roll(0), roll(1);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&timeK, &pushK, &cutsK, &tintK};
  const int32_t was = k_[0];
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 || i == 2 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  if (!go_) return;
  const int32_t c = k_[0] * (FAR_ - NEAR_), e = 256 - (k_[0] < 0 ? -k_[0] : k_[0]), wide = NEAR_ * 256 + ((e * e) >> 8) * (FAR_ - NEAR_), lo = c - wide, hi = c + wide;
  if (first) {
    first = false, used = k_[1], way = k_[0] < 0 ? -1 : 1, t_ = clip(-START * 256, lo, hi);
    while (n_ > t_ >> 8) undo();
    while (n_ < t_ >> 8) on();
  } else hand += (k_[0] - was) * FAR_;
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  acc += us * RATE;
  const int32_t go = acc / 1000000, fast = go * 4;
  acc -= go * 1000000;
  if (input.btnPressed[0]) way = -way, rush = rush ? rush : 512;
  int32_t to = t_;
  if (k_[1] != used && !show) {  // everybody home, and while the hand is still turning, a little way out again under each new push
    out_ = most(out_, to < 0 ? -to : to), way = to < 0 ? -1 : 1;
    to = to < 0 ? least(0, to + fast) : most(0, to - fast);
    if (!to && !n_) used = k_[1], show = SHOW * 256;
  } else if (to > hi) to = most(hi, to - fast), way = -1;
  else if (to < lo) to = least(lo, to + fast), way = 1;
  else {
    const int32_t h = clip(hand, -fast, fast);
    hand -= h;
    if ((to < 0 ? -to : to) >= out_) out_ = 0;
    to = clip(to + h + way * (show ? go * 2 : out_ ? fast : (go * (256 + rush)) >> 8), lo, hi);
    if (to == hi) way = -1;
    else if (to == lo) way = 1;
  }
  if ((to < 0 ? -to : to) >= show) show = 0;
  rush = most(0, rush - us / 4000);
  if (go) pace = clip((to < t_ ? t_ - to : to - t_) * 256 / go, pace - (go >> 4), pace + (go >> 1));  // 256 is the usual one. It is quick to blur and slow to clear
  t_ = to;
  while (n_ < to >> 8) on();
  while (n_ > to >> 8) undo();
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 112) * 8, 0, 256);
  int32_t ink[30];
  for (int32_t i = 0; i < 30; i++) ink[i] = (INK[l][i] * (256 - f) + INK[l + 1][i] * f) >> 8;
  for (int32_t i = 0; i < 128; i++) {
    const int32_t j = i >> 5, g = least(32, i - j * 32 + (i >> 6));
    for (int32_t z = 0; z < 3; z++) {
      const int32_t a = ink[j * 3 + z] * (32 - g) + ink[j * 3 + 3 + z] * g, b = ink[j * 3 + 15 + z] * (32 - g) + ink[j * 3 + 18 + z] * g;
      for (int32_t m = 0; m < 17; m++) tint[m][i][z] = (uint8_t)((a * (16 - m) + b * m) >> 9);
    }
  }
}
static void cuts() {  // what a pendulum gives by where it is: more and more up to the top, and there it is cut off. Kept as a running sum, so that any stretch of it can be read at once
  const int32_t many = 512 + k_[2], whole = many >> 8, part = many & 255;  // 256 to a cut. A new one opens at the top as a thin line
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t c = (i * many) >> 2;
    const bool last = c >> 16 == whole;
    const int32_t b = last ? least(65535, ((c & 65535) * 256) / part) : c & 65535, v = b > 63000 ? ((65536 - b) * 127) >> 12 : least(127, ((b >> 8) * (b >> 8)) >> 9);
    sum[i + 1] = sum[i] + (last ? (v * least(32, part)) >> 5 : v);
  }
}

static inline int32_t apart(int32_t a, int32_t b) { const int32_t d = (a - b) & 65535; return d > 32768 ? 65536 - d : d; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!go_) { PFCanvas::present(); return; }
  if (k_[3] != lit) lit = k_[3], light();
  if (k_[2] != cut) cut = k_[2], cuts();
  const int32_t f = t_ & 255, many = 512 + k_[2], quicker = (pace * many) >> 8, even = sum[1024] >> 10;
  int16_t wide[4][W_];                  // a few rows at a time of how wide a stretch of the turn there is between each one and its neighbours,
  uint8_t lost[4][W_], worst[3][W_];  // how far it has lost them, and the most any of them has
  int32_t down[W_];
  for (int32_t x = 0; x < W_; x++) down[x] = apart(at_[x], at_[x + W_]);
  const auto row = [&](int32_t y) {
    int16_t* const w = wide[y & 3];
    uint8_t* const l = lost[y & 3];
    const uint16_t* const at = at_ + y * W_;
    int32_t side = apart(at[0], at[1]);
    for (int32_t x = 0; x < W_; x++) {
      const int32_t was = side, up = down[x];
      if (x < W_ - 1) side = apart(at[x], at[x + 1]);
      if (y < H_ - 1) down[x] = apart(at[x], at[x + W_]);
      const int32_t near = was + side + up + down[x];
      w[x] = (int16_t)(near >> 7), l[x] = (uint8_t)clip((((near * many) >> 8) - 20000) >> 7, 0, 255);
    }
  };
  const auto worse = [&](int32_t y) {
    const uint8_t *const a = lost[(y ? y - 1 : 1) & 3], *const l = lost[y & 3], *const b = lost[(y < H_ - 1 ? y + 1 : y - 1) & 3];
    uint8_t* const w = worst[y % 3];
    for (int32_t x = 0; x < W_; x++) w[x] = (uint8_t)most(most(most(l[x], l[x ? x - 1 : 1]), l[x < W_ - 1 ? x + 1 : W_ - 2]), most(a[x], b[x]));
  };
  row(0), row(1), row(2), worse(0), worse(1);
  for (int32_t y = 0; y < H_; y++) {
    if (y && y < H_ - 2) row(y + 2);
    if (y && y < H_ - 1) worse(y + 1);
    const uint16_t* const at = at_ + y * W_;
    const int16_t *const go = go_ + y * W_, *const w = wide[y & 3];
    const uint8_t *const own = lost[y & 3], *const above = worst[(y ? y - 1 : 1) % 3], *const here = worst[y % 3], *const below = worst[(y < H_ - 1 ? y + 1 : y - 1) % 3];
    for (int32_t x = 0; x < W_; x++) {
      // An LED gives the light of the whole stretch. Where the blades are finer than it, or go past more than twice a second, that comes to one even dusk, and what is left clear in it has to be three LEDs across
      const int32_t gone = most(own[x], least(least(least(here[x], here[x ? x - 1 : 1]), here[x < W_ - 1 ? x + 1 : W_ - 2]), least(above[x], below[x]))), v = go[x];
      const int32_t dusk = most(gone, clip((((v < 0 ? -v : v) * quicker) >> 13) - 1000, 0, 256)), n = w[x] + 1, from = (((at[x] + 32768 + ((v * f) >> 12)) >> 6) - (n >> 1)) & 1023, to = from + n;  // the part of a step that is not taken yet is only drawn
      const int32_t a = (sum[to & 1023] - sum[from] + (to > 1023 ? sum[1024] : 0)) / n;
      const uint8_t* const c = tint[(clip((v >> 9) + 8, 0, 16) * (256 - gone) + 8 * gone) >> 8][(a * (256 - dusk) + even * dusk) >> 8];
      PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Reversibility
