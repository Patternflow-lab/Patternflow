// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Limited Angle
#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LimitedAngle {
const char* NAME = "Limited Angle";
const char* const KNOB_LABELS[4] = {"Span", "Ways", "Lap", "Grain"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, TICK = 16667;
constexpr int32_t HALF_ = 168, SAMP = 2 * HALF_, PAD = 40, ALL = SAMP + 2 * PAD, ONE = 1 << 23, TOP = 6000;
constexpr int32_t SLAB[4][3] = {{96, 5, 96}, {70, 3, 130}, {44, 12, 60}, {15, 15, -120}};
constexpr int32_t TURN[4] = {347, -426, 282, 177}, WANDER[4] = {125, 157, 190, 223}, CLIMB[4] = {98, 122, 147, 171}, ACROSS = 22, UP_ = 34, SCAN = 59, AXIS = 46;
constexpr int32_t SPAN[4] = {0, 30000, 56000, 90000}, WAYS[4] = {1200, 4096, 7500, 13000}, LAP[4] = {256, 500, 760, 1024}, MOST = 22;
constexpr int32_t ROUND_[3] = {39, 36, 9}, FULL_[3] = {0, 256, 1240}, LESS[3] = {-250, 110, 1230};
constexpr int32_t INK[15] = {0, 0, 0, 18, 20, 30, 96, 100, 112, 232, 230, 224, 255, 255, 250};
constexpr int32_t LOW_[4] = {-256, 256, 0, -256}, HIGH_[4] = {512, 1024, 768, 256}, FAST[4] = {8, 8, 10, 6};

float spanK = 0.0f, waysK = 2.0f, lapK = 0.0f, grainK = 0.06f;  // where the Lab opens them

static int16_t lit[N_], seen[SAMP];
static int32_t sine[256], dose[ALL + 3], sum[ALL + 1], k_[4];
static uint32_t turn_[4], wander_[4], climb_[4], scan_, axis_, seed_ = 0;
static uint8_t ink[512][3];
static int32_t whip_ = 0, tick_ = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t high(uint32_t a) { return (int32_t)a >> 16; }
template <int M> static int32_t pick(const int32_t (&stops)[M], int32_t at) {
  const int32_t i = least(M - 2, at >> 8);
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8);
}
static inline int32_t wave(int32_t a) {  // 16384 for one
  const int32_t i = (a >> 8) & 255, z = sine[i];
  return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8);
}
static uint32_t dice() { return (seed_ = seed_ * 1664525u + 1013904223u) >> 16; }

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t v = 0, left = 65536; v < 512; v++) {  // light tends to a most and never gets there
    const int32_t at = least(1023, ((65536 - left) * 1060) >> 16), j = at >> 8, f = at & 255;
    for (int32_t z = 0; z < 3; z++) ink[v][z] = (uint8_t)((INK[j * 3 + z] * (256 - f) + INK[j * 3 + 3 + z] * f) >> 8);
    left -= (left * 430) >> 16;
  }
  memset(lit, 0, sizeof lit), memset(k_, 0, sizeof k_);
  whip_ = 0, tick_ = 0, first = true;
  seed_ = esp_random();
  for (int32_t b = 0; b < 4; b++) turn_[b] = dice() << 16, wander_[b] = dice() << 16, climb_[b] = dice() << 16;
  scan_ = dice() << 16, axis_ = dice() << 16;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&spanK, &waysK, &lapK, &grainK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  first = false;
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (input.btnPressed[0]) whip_ = least(65536, whip_ + 32768);
  tick_ += us;
  while (tick_ >= TICK) {
    tick_ -= TICK;
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST[i], FAST[i]); }
    if (whip_) {
      const int32_t d = least(240, (whip_ >> 5) + 1);
      whip_ = most(0, whip_ - d), axis_ += (uint32_t)(d * 32768);
      for (int32_t b = 0; b < 4; b++) turn_[b] += (uint32_t)((TURN[b] < 0 ? -d : d) * 65536);
    }
  }
  for (int32_t b = 0; b < 4; b++) turn_[b] += (uint32_t)(TURN[b] * us), wander_[b] += (uint32_t)(WANDER[b] * us), climb_[b] += (uint32_t)(CLIMB[b] * us);
  scan_ += (uint32_t)(SCAN * us), axis_ += (uint32_t)(AXIS * us);
}

// What there is of the slabs along every line that runs in one direction, and the same with less of what lies round about
static void measure(int32_t c, int32_t n, int32_t th, int32_t grain, int32_t each) {
  memset(dose, 0, sizeof dose);
  int32_t rise = 0, v = 0, all = 0;
  const auto edge = [&](int32_t at, int32_t by) {  // from here on it rises by so much more for every sample
    if (at < 0) { v += ((by >> 3) * -at) >> 4, rise += by; return; }
    const int32_t j = at >> 7, late = (by * (at & 127)) >> 7;
    if (j < ALL) dose[j + 1] += by - late, dose[j + 2] += late;
  };
  for (int32_t b = 0; b < 4; b++) {
    const int32_t a = high(turn_[b]) - th, x = (ACROSS * wave(high(wander_[b]))) >> 6, y = (UP_ * wave(high(climb_[b]))) >> 6;
    const int32_t mid = ((x * c + y * n) >> 14) + (HALF_ + PAD) * 128, A = (SLAB[b][0] * size(wave(a + 16384))) >> 7, B = (SLAB[b][1] * size(wave(a))) >> 7, o1 = most(most(A, B), 320), o2 = most(192, least(A, B));
    const int32_t by = clip(SLAB[b][0] * SLAB[b][1] * SLAB[b][2] * 128 / o1, -TOP, TOP) * 1024 / o2;
    edge(mid - o1 - o2, by), edge(mid - o1 + o2, -by), edge(mid + o1 - o2, -by), edge(mid + o1 + o2, by);
  }
  for (int32_t j = 0; j < ALL; j++) rise += dose[j], v += rise, dose[j] = v >> 4, all += v >> 4, sum[j + 1] = all;
  const int32_t u = grain + 256, near = pick(ROUND_, u), full = pick(FULL_, u), less = pick(LESS, u), part = 32768 / (2 * near + 1);
  for (int32_t j = 0, p = PAD; j < SAMP; j++, p++) seen[j] = (int16_t)(clip((dose[p] * full - ((((sum[p + near + 1] - sum[p - near]) >> 3) * part) >> 12) * less) >> 8, -TOP, TOP) * each >> 7);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t axis = high(axis_), scan = high(scan_), cb = wave(axis + 16384), sb = wave(axis);
  const int32_t len = (W_ * size(cb) + H_ * size(sb)) >> 14, span = pick(SPAN, k_[0] + 256), step = most(pick(WAYS, k_[1] - 256), span / MOST), lap = pick(LAP, k_[2]), grain = least(256, k_[3] + (k_[2] >> 3));
  const int32_t nv = span * 512 / step, ex = nv * cb / len, ey = nv * sb / len, reach = lap * 32768, soft = most(most(65536, nv * 16384 / len), most(0, 256 - (k_[1] - 256) * 2) * 65536), out = reach + (soft >> 1), each = 32768 / lap, far = (nv >> 10) + (lap >> 8) + 2;
  const int32_t full = out - soft, slope = 268435456 / soft;  // so near its own strip a direction is heard in full, and from there on less and less
  memset(lit, 0, sizeof lit);
  for (int32_t v = -far; v <= far; v++) {
    const int32_t mid = ((-63 * ex) >> 1) + ((-127 * ey) >> 1) - v * ONE, side = size(ex) * 63 + size(ey) * 127;
    if (size(v) * ONE - (side >> 1) >= out) continue;  // it is nowhere on the panel
    const int32_t th = scan + v * step, c = wave(th + 16384), n = wave(th);
    measure(c, n, th, grain, each);
    for (int32_t y = 0; y < H_; y++) {
      const int32_t D = mid + y * ey, e = size(ex) > 255 ? size(ex) : 0, a = e ? (ex > 0 ? -D : D) : size(D), u0 = ((-63 * c + (2 * y - 127) * n) >> 1) + HALF_ * 8192 + 4096;  // the strip has its middle at a / e
      int16_t* const row = lit + y * W_;
      const auto upto = [&](int32_t z) { return z < 0 ? (int32_t)0 : e ? least(W_, z / e + 1) : W_; };  // how many LEDs of the row lie so far along
      const auto fade = [&](int32_t x, int32_t to, int32_t w, int32_t by) { for (int32_t u = u0 + x * c; x < to; x++, u += c, w += by) row[x] = (int16_t)(row[x] + (((((w >> 12) * slope) >> 8) * seen[u >> 13]) >> 8)); };
      const int32_t x0 = upto(a - out), f0 = upto(a - full), f1 = upto(a + full), x1 = upto(a + out);
      fade(x0, f0, out - a + e * x0, e);
      for (int32_t x = f0, u = u0 + f0 * c; x < f1; x++, u += c) row[x] = (int16_t)(row[x] + seen[u >> 13]);
      fade(f1, x1, out + a - e * f1, -e);
    }
  }
  const int16_t* p = lit;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++) { const uint8_t* const i = ink[clip(*p++ >> 4, 0, 511)]; PFCanvas::setPixel(x, y, i[0], i[1], i[2]); }
  PFCanvas::present();
}
}  // namespace LimitedAngle
