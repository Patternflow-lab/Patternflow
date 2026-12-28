// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Length Scales
// Author:  patternflow-lab
// Lineage: original, pattern round 752, sheet 754; several Turing patterns at once, each LED moved by the one that varies least there (J. McCabe, 2010, on A. Turing, 1952, both from memory), worked out on a pyramid of averages
// Twin:    incoming/pattern-study/patterns/length-scales.js (the JavaScript is the source of truth)
//
// The device's copy of Length Scales, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Thirty times a second the heights are averaged down five times, from
// 64 x 128 to 2 x 4, and every LED weighs four sizes against each other. The
// averages are only ever made smaller or larger by two, so no size costs more
// than another. A board that draws faster than thirty redraws the same heights.
//
// Only the knobs are floats, and libm is never called. The heights take 16 KB
// and what the four sizes ask for another 16 KB, both from PFMem in setup().
// The averages, the sines and the light are about 22 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LengthScales {
const char* NAME = "Length Scales";
const char* const KNOB_LABELS[4] = {"Nest", "Share", "Depth", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, W1 = 32, H1 = 64, N1 = W1 * H1, SIZES = 4;
constexpr uint8_t LIGHT[5][24] = {  // the crest of one light, its body, its edge and the dark between, then the edge, body, bright and crest of the other
  {170, 100, 255, 92, 6, 190, 26, 0, 62, 0, 0, 0, 0, 44, 84, 0, 146, 160, 110, 236, 186, 255, 255, 232},
  {90, 150, 255, 8, 40, 190, 4, 0, 54, 0, 0, 0, 84, 0, 60, 220, 50, 60, 255, 170, 100, 255, 248, 222},
  {255, 96, 110, 160, 0, 44, 46, 0, 22, 0, 0, 0, 0, 30, 80, 0, 110, 200, 120, 220, 250, 250, 255, 255},
  {96, 216, 190, 0, 92, 104, 0, 26, 44, 0, 0, 0, 60, 0, 40, 196, 20, 92, 255, 140, 150, 255, 244, 226},
  {140, 140, 150, 58, 58, 66, 16, 16, 20, 0, 0, 0, 34, 34, 40, 120, 120, 126, 206, 206, 208, 255, 255, 250},
};
constexpr int32_t PUSH[SIZES] = {120, 160, 212, 284}, HOUR[SIZES] = {3900, 3170, 2710, 2290}, ALONG[SIZES] = {1284, -960, 552, -360}, DOWN[SIZES] = {720, 1020, -900, -660};  // for each size, the finest first, how hard it pushes, how fast its hour comes round, and which way that drifts
constexpr int32_t CALM[SIZES] = {480, 400, 240, 128}, FEWER[SIZES] = {1200, 900, 360, 0}, MORE[SIZES] = {300, 240, 110, 0};  // how restless each size is taken to be, and what K1 adds and takes away
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};
constexpr int32_t AT[SIZES + 1] = {0, N1, N1 + N1 / 4, N1 + N1 / 4 + N1 / 16, N1 + N1 / 4 + N1 / 16 + N1 / 64};

float nestK = 0.0f, shareK = 2.0f, depthK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static int16_t* g = nullptr;  // the heights
static int16_t* e[SIZES] = {nullptr, nullptr, nullptr, nullptr};  // what each size asks for, one for every four LEDs
static int16_t low[N1 + N1 / 4 + N1 / 16 + N1 / 64 + N1 / 256], one_[N1], two_[N1], small_[2][N1 / 4];
static int16_t sin_[1024], root[320], soft[3][W_];
static int32_t sum[W_], line[SIZES][W1], k_[4];
static uint32_t tint[1024], ms = 0, seed = 0;
static int32_t acc = 0, due = 0, lit = -1, hush = 9999;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static inline int32_t turn(int32_t rate) { return (int32_t)((ms * (uint32_t)rate) >> 8); }  // 65536 is a turn. It comes round without a seam
static inline int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }
static inline uint32_t roll() { return seed = seed * 1664525u + 1013904223u; }

static void half(const int16_t* a, int16_t* b, int32_t w, int32_t h) {  // an average of each four and a little of their neighbours. The sides of the panel are mirrors
  const int32_t m = w >> 1;
  for (int32_t y = 0; y < h; y += 2, a += 2 * w, b += m) {
    const int16_t *p = y ? a - w : a, *q = a + w, *n = y < h - 2 ? q + w : q;
    for (int32_t x = 0; x < w; x++) sum[x] = p[x] + 3 * (a[x] + q[x]) + n[x];
    for (int32_t x = 0; x < m; x++) { const int32_t j = x * 2; b[x] = (int16_t)((sum[j ? j - 1 : 0] + 3 * (sum[j] + sum[j + 1]) + sum[x < m - 1 ? j + 2 : j + 1] + 32) >> 6); }
  }
}
static void twice(const int16_t* a, int16_t* b, int32_t w, int32_t h) {  // and back up again, smoothly
  for (int32_t y = 0; y < h * 2; y++, b += w * 2) {
    const int16_t *r = a + (y >> 1) * w, *q = a + clip((y >> 1) + (y & 1) * 2 - 1, 0, h - 1) * w;
    int32_t l = 3 * r[0] + q[0], c = l;
    for (int32_t x = 0; x < w; x++) { const int32_t n = x < w - 1 ? 3 * r[x + 1] + q[x + 1] : c; b[x * 2] = (int16_t)((3 * c + l + 8) >> 4), b[x * 2 + 1] = (int16_t)((3 * c + n + 8) >> 4), l = c, c = n; }
  }
}
static void grow() {
  const int32_t nest = k_[0], share = ((k_[1] - 512) * 210) >> 8;
  half(g, low, W_, H_);
  for (int32_t l = 0; l < SIZES; l++) half(low + AT[l], low + AT[l + 1], W1 >> l, H1 >> l);
  const int32_t way = 8192 + ((sine(turn(330)) * 6500) >> 14), bx = (sine(way + 16384) * 1400) >> 14, by = (sine(way) * 1400) >> 14, tide = turn(900);  // a slow tide under the broadest size, so it never settles into level bands
  const int16_t* was = low;
  int16_t* up = one_;
  for (int32_t l = 0; l < SIZES; l++) {  // what a size makes of a place is how far its own average stands above the next one up
    const int16_t* from = low + AT[l + 1];
    for (int32_t j = l; j >= 0; j--) { int16_t* const to = j == 0 ? up : small_[j & 1]; twice(from, to, W1 >> (j + 1), H1 >> (j + 1)), from = to; }
    const int32_t calm = CALM[l] + ((nest < 0 ? -nest * FEWER[l] : -nest * MORE[l]) >> 8), hour = turn(HOUR[l]) + l * 21000, far = l == SIZES - 1 ? 260 : 0;
    int16_t* const mine = e[l];
    for (int32_t y = 0, i = 0; y < H1; y++) {
      int32_t a = hour + y * DOWN[l], b = y * by + tide;
      for (int32_t x = 0; x < W1; x++, i++, a += ALONG[l], b += bx) {
        const int32_t w = (calm * (270 + ((sine(a) * 230) >> 14))) >> 8, pull = far ? (sine(b) * far) >> 14 : 0;
        mine[i] = (int16_t)clip(((was[i] - up[i] + pull + share) * w) >> 7, -32767, 32767);
      }
    }
    was = up, up = up == one_ ? two_ : one_;
  }
  for (int32_t y = 0; y < H_; y++) {  // and every LED does what the calmest size says
    const int32_t r = (y >> 1) * W1, q = clip((y >> 1) + (y & 1) * 2 - 1, 0, H1 - 1) * W1;
    int16_t* const o = g + y * W_;
    for (int32_t l = 0; l < SIZES; l++) for (int32_t x = 0; x < W1; x++) line[l][x] = 3 * e[l][r + x] + e[l][q + x];
    for (int32_t x = 0; x < W_; x++) {
      const int32_t c = x >> 1, d = clip(c + (x & 1) * 2 - 1, 0, W1 - 1);
      int32_t best = 1 << 30, push = 0;
      for (int32_t l = 0; l < SIZES; l++) { const int32_t v = 3 * line[l][c] + line[l][d], a = v < 0 ? -v : v; if (a < best) best = a, push = v < 0 ? -PUSH[l] : PUSH[l]; }
      o[x] = (int16_t)(o[x] + push - ((o[x] * 42) >> 10));
    }
  }
}

void setup() {
  if (!g) g = (int16_t*)PFMem::alloc(2 * W_ * H_);
  for (int32_t l = 0; l < SIZES; l++) if (!e[l]) e[l] = (int16_t*)PFMem::alloc(2 * N1);
  if (!g || !e[0] || !e[1] || !e[2] || !e[3]) return;
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t i = 0, r = 0; i < 320; i++) { while (r * r < i * 256) r++; root[i] = (int16_t)r; }  // four to an LED
  acc = due = 0, lit = -1, hush = 9999, first = true;
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  seed = esp_random();
  ms = roll() >> 12;
  for (int32_t i = 0; i < W_ * H_; i++) g[i] = (int16_t)((int32_t)(roll() >> 20) - 2048);
  for (int32_t i = 0; i < 80; i++) ms += 33, grow();  // it has been going for a while
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&nestK, &shareK, &depthK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], s = d / 6;
    k_[i] = first ? w : k_[i] + (s ? s : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  if (!g || !e[3]) return;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000;
  acc -= d * 1000, ms += (uint32_t)d, due += d;
  if (hush < 1500) {
    hush += d;
    if (hush >= 1500) { hush = 9999; for (int32_t i = 0; i < W_ * H_; i++) g[i] = (int16_t)-g[i]; }  // the line is off the panel, and what it showed is so
  } else if (input.btnPressed[0]) hush = 0;
  if (due >= 32) due = due - 32 < 31 ? due - 32 : 31, grow();
}

static void light() {
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  int32_t ink[24];
  for (int32_t i = 0; i < 24; i++) ink[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t q = i * 7, j = (q >> 10) * 3, h = q & 1023;
    uint32_t c = 0;
    for (int32_t z = 2; z >= 0; z--) c = (c << 8) | (uint32_t)((ink[j + z] * (1024 - h) + ink[j + 3 + z] * h) >> 10);
    tint[i] = c;
  }
}
static void smooth(int32_t y, int16_t* to) {  // one line of heights, each LED with its neighbours
  const int16_t *r = g + y * W_, *p = y ? r - W_ : r, *n = y < H_ - 1 ? r + W_ : r;
  for (int32_t x = 0; x < W_; x++) sum[x] = p[x] + 2 * r[x] + n[x];
  for (int32_t x = 0; x < W_; x++) to[x] = (int16_t)((sum[x ? x - 1 : 0] + 2 * sum[x] + sum[x < W_ - 1 ? x + 1 : x]) >> 4);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!g || !e[3]) { PFCanvas::present(); return; }
  if (k_[3] != lit) lit = k_[3], light();
  const int32_t deep = k_[2] > 0 ? k_[2] : 0, flat = k_[2] < 0 ? -k_[2] : 0, high = 256 - ((deep * 150) >> 8), slope = (deep * 340) >> 8, open = hush * 400 / 1500;
  smooth(0, soft[1]);
  for (int32_t x = 0; x < W_; x++) soft[0][x] = soft[1][x];
  for (int32_t y = 0; y < H_; y++) {
    const int16_t *p = soft[y % 3], *r = soft[(y + 1) % 3];
    int16_t* const n = soft[(y + 2) % 3];
    if (y < H_ - 1) smooth(y + 1, n); else for (int32_t x = 0; x < W_; x++) n[x] = r[x];
    for (int32_t x = 0; x < W_; x++) {
      int32_t v = r[x];
      if (deep) v = (v * high + (((r[x < W_ - 1 ? x + 1 : x] - r[x ? x - 1 : 0]) * 5 + (n[x] - p[x]) * 6) >> 3) * slope) >> 8;  // the side of a fold that faces the lamp
      if (flat) v += ((clip(v * 8, -3400, 3400) - v) * flat) >> 8;
      if (hush < 1500) v = (v * (256 - 2 * ease(clip((open - root[((x * 2 - 63) * (x * 2 - 63) + (y * 2 - 127) * (y * 2 - 127)) >> 6]) * 4, 0, 256)))) >> 8;
      const uint32_t c = tint[clip(((v * 100) >> 10) + 512, 0, 1023)];
      PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace LengthScales
