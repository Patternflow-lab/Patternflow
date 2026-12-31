// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Period Two
// Author:  patternflow-lab
// Lineage: original, pattern round 794, sheet 796. The coupled map lattice is
//          Kunihiko Kaneko's, from 1984. His maps lean on their nearest
//          neighbours, and these on a whole stretch of the row and the column.
//          From memory
// Twin:    incoming/pattern-study/patterns/period-two.js (the JavaScript is the source of truth)
//
// The device's copy of Period Two, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A beat of the rule is one look into a table for each LED, two running
// sums and three products. A frame nobody touches does none of that, a beat does it
// twice and a frame with K1 turning three times. The other knobs only change
// which number an LED shows, and that is read from tables. The numbers are bytes.
// Three sets of them, 24 KB, are statics, and the fourth lies in PSRAM and is read
// once for a beat or a turn of K1. With the tables the statics come to 29 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PeriodTwo {
const char* NAME = "Period Two";
const char* const KNOB_LABELS[4] = {"Melt", "Zoom", "Bend", "Clocks"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = W * H;
constexpr int32_t LOW_[4] = {0, 0, 0, -256}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {0.0f, 0.0f, 0.0f, -1.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr int32_t BEAT = 896;  // 1024 to a second
constexpr int32_t HARD = 3830, MILD = 3600;  // the a of the rule at either end of K1, 2048 to one
constexpr int32_t LOOSE = 120, TIGHT = 190;  // and how much of an LED's number comes from the others there, of 256
constexpr int32_t ALONG = 16, DOWN = 24;  // how many LEDs it listens to either way along the row and down the column
constexpr int32_t SCALE[9] = {72, 96, 130, 182, 256, 308, 368, 436, 512};  // how far apart two LEDs next to each other look, for each half turn of K2, 256 to one
constexpr int32_t SWAY = 18, RIPPLE = 5, SWING = 20, LEAN = 32;  // how far K3 moves a column, and in the finer wave, and a row, and more than any of them goes
constexpr int32_t DEEP = H + 2 * LEAN;  // the rows of the panel and what K3 can bring in from beyond them
constexpr int32_t SWEEP = 192, STILL = 24;  // how long the beat takes to run down the panel, 256 to a beat, and how far K4 turns from the middle before the first strip parts
constexpr int32_t AHEAD = 3;  // beats the panel is ahead of the numbers that are kept
constexpr int32_t INK[6][4] = {{0, 14, 46, 49}, {100, 31, 105, 93}, {150, 92, 148, 123}, {166, 215, 125, 109}, {230, 230, 175, 152}, {255, 245, 226, 209}};  // where each colour stands from low to high, and the colour

float meltK = 0.0f, zoomK = 2.0f, bendK = 0.0f, clocksK = 0.06f;  // where the Lab opens them

static int8_t one_[N], two_[N], next_[N], rule_[256];
static int8_t *base_ = nullptr, *cur_ = one_, *last_ = two_;
static uint32_t tone_[256], seed_;
static int16_t clock_[H + W], when_[H + W], drop_[W], fall_[W], push_[DEEP], down_[DEEP], row_[H], late_[H], col_[W], side_[W];
static int32_t sum_[W], k_[4], did_[4], part_, beat_, wait_, owed_, spot_, rest_, pull_, near_, far_, scale_;
static bool half_, spent_;

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t wave(int32_t i, int32_t n) {  // round once in n, from -256 to 256
  const int32_t h = n >> 1, a = i % n, b = a % h, w = 1024 * b * (h - b) / (h * h);
  return a < h ? w : -w;
}

static void tune() {  // what the knobs stand for
  const int32_t a = HARD - ((k_[0] * (HARD - MILD)) >> 8), z = ((k_[1] * 5) >> 8) * 256 / 5, at = least(7, z >> 7), t = k_[3] < 0 ? -k_[3] : k_[3];  // K2 goes in 20 steps. Without them a fine thread turned over in every frame of the way
  pull_ = LOOSE + ((k_[0] * (TIGHT - LOOSE)) >> 8);
  for (int32_t i = 0; i < 256; i++) {
    const int32_t x = i - 128;
    rule_[i] = (int8_t)most(-127, 127 - ((a * x * x / 127) >> 11));
  }
  near_ = ALONG - ((3 * ALONG * k_[0]) >> 10), far_ = DOWN + (((63 - DOWN) * k_[0]) >> 8);
  scale_ = SCALE[at] + (((SCALE[at + 1] - SCALE[at]) * (z - 128 * at) + 64) >> 7);
  const int32_t size = least(256, scale_);  // from far off the folds stay as deep as they are, or K2 and K3 together would send too many threads over one LED
  for (int32_t i = 0; i < W; i++) {
    const int32_t lean = -((k_[2] * (SWAY * wave(i + 9, 64) + RIPPLE * wave(i + 40, 32)) + 32768) >> 16);
    col_[i] = (int16_t)(32 + (((i - 32) * scale_) >> 8)), drop_[i] = (int16_t)(LEAN + lean), fall_[i] = (int16_t)(((lean * size) >> 8) + (col_[i] & 64));  // the next width over hangs half a length lower
    side_[i] = k_[3] > 0 && t > when_[H + i] ? clock_[H + i] : (int16_t)0;
  }
  for (int32_t i = 0; i < H; i++) row_[i] = (int16_t)(64 + (((i - 64) * scale_) >> 8)), late_[i] = k_[3] < 0 && t > when_[i] ? clock_[i] : (int16_t)0;
  for (int32_t i = 0; i < DEEP; i++) down_[i] = (int16_t)((SWEEP * i) >> 7), push_[i] = (int16_t)((-((k_[2] * SWING * wave((i + 96) & 127, 128) + 32768) >> 16) * size) >> 8);
}

static void step(const int8_t* from, int8_t* to) {  // one beat of the rule for every LED. The sums run along the row and down the columns, so a long stretch costs what a short one does
  const int32_t near = near_, far = far_, own = (256 - pull_) << 8, row = (pull_ << 7) / (2 * near + 1), col = (pull_ << 7) / (2 * far + 1);  // what each counts for, 65536 in all
  for (int32_t p = 0; p < N; p++) next_[p] = rule_[from[p] + 128];
  for (int32_t c = 0; c < W; c++) sum_[c] = 0;
  for (int32_t q = -far; q < far; q++) {
    const int8_t* const r = next_ + (q & 127) * W;
    for (int32_t c = 0; c < W; c++) sum_[c] += r[c];
  }
  for (int32_t q = 0; q < H; q++) {
    const int8_t *const r = next_ + q * W, *const into = next_ + ((q + far) & 127) * W, *const out = next_ + ((q - far) & 127) * W;
    int8_t* const d = to + q * W;
    int32_t u = 0;
    for (int32_t c = -near; c < near; c++) u += r[c & 63];
    for (int32_t c = 0; c < W; c++) {
      const int32_t v = sum_[c] + into[c];
      u += r[(c + near) & 63];
      d[c] = (int8_t)((r[c] * own + u * row + v * col + 32768) >> 16);
      sum_[c] = v - out[c], u -= r[(c - near) & 63];
    }
  }
}

static void ahead() {  // the last two beats again from the numbers kept, so that a knob shows in the frame it is turned
  step(base_, last_);
  for (int32_t i = 2; i < AHEAD; i++) step(last_, last_);
  step(last_, cur_);
}

static void miss(bool big) {  // a patch takes one beat more than the rest
  const int32_t soft = big ? 0 : pull_, kick = (k_[0] * 48) >> 8, seen = least(256, scale_);
  int32_t high = 0, x = 0, y = 0, q = 0;
  for (int32_t p = 0; p < N; p++) high += base_[p] > 63;
  const bool more = 2 * high > N;
  const int32_t off = (more ? 2 * high - N : N - 2 * high) >> 6;
  for (int32_t i = 0; i < 8; i++) {
    x = 32 + (((deal(W) - 32) * seen) >> 8), q = big ? (spot_ + 48 + deal(33)) & 127 : deal(H), y = 64 + (((q - 64) * seen) >> 8);
    if ((base_[y * W + x] > 63) == more) break;
  }
  if (big) spot_ = q;
  int32_t w, h;
  if (big) w = 25 + 2 * deal(6), h = 45 + 2 * deal(12);
  else w = 13 + 2 * deal(9) + (off >> 2), h = 21 + 2 * deal(16) + (off >> 1);
  if (!big && deal(256) < k_[0]) {  // the more it has melted, the more often a patch goes right across
    if (deal(2)) w = W;
    else h = H;
  }
  int8_t* const sets[3] = {base_, cur_, last_};
  for (int8_t* const of : sets) for (int32_t q = 0; q < h; q++) for (int32_t c = 0; c < w; c++) {
    int8_t& n = of[((y + q - (h >> 1)) & 127) * W + ((x + c - (w >> 1)) & 63)];
    const int32_t v = rule_[least(127, n + kick) + 128];
    n = (int8_t)(v - ((v * soft) >> 9));
  }
}

void setup() {
  if (!base_) base_ = (int8_t*)PFMem::alloc(N);
  if (!base_) return;
  for (int32_t i = 0, a = 0; i < 256; i++) {
    while (i > INK[a + 1][0]) a++;
    tone_[i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[i] |= (uint32_t)(INK[a][z] + (INK[a + 1][z] - INK[a][z]) * (i - INK[a][0]) / (INK[a + 1][0] - INK[a][0])) << (8 * z - 8);
  }
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  for (int32_t i = 0; i < 4; i++) did_[i] = 999999;
  seed_ = esp_random(), part_ = 0, beat_ = 0, wait_ = 3, owed_ = 0, spot_ = 0, spent_ = false, rest_ = 999, half_ = false, cur_ = one_, last_ = two_;
  for (int32_t p = 0; p < N; p++) base_[p] = (int8_t)(deal(255) - 127);
  for (int32_t i = 0, to = 0, n = 0, own = 0; i < H + W; i++) {  // rows and then columns, a few to a strip. Every other strip is a beat behind, give or take
    if (i == H || i >= to) to = i + (i < H ? 5 + deal(11) : 4 + deal(7)), n++, own = (n & 1) * 256 + deal(103);
    const int32_t q = (n * 159) & 255;
    clock_[i] = (int16_t)own, when_[i] = (int16_t)(STILL + ((q * (q + 256) * 13) >> 13));
  }
  tune();
  for (int32_t i = 0; i < 24; i++) step(base_, base_);
  for (int32_t i = 0; i < 5; i++) miss(false);
  for (int32_t i = 0; i < 6; i++) step(base_, base_);
  ahead();
}

void update(float dt, const InputFrame& input) {
  if (!base_) return;
  float* const knob[4] = {&meltK, &zoomK, &bendK, &clocksK};
  int32_t moved = 0;  // 1 for what only draw() reads, 2 for the rule
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (k_[i] != did_[i]) did_[i] = k_[i], moved |= i ? 1 : 2;
  }
  if (moved) tune();
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, beat_ += t, rest_ = least(999, rest_ + t);
  if (input.btnPressed[3] && rest_ > 400 && !spent_) rest_ = 0, spent_ = true, miss(true);  // one beat can only be missed once
  if (half_ && beat_ >= BEAT / 2) {
    half_ = false;
    if (--wait_ <= 0 && !spent_) wait_ = 1 + deal(4), miss(false);
  }
  if (beat_ >= BEAT) {  // a beat that falls in with a turn of K1 leaves the rest of it for the next frame
    int8_t* const old = last_;
    beat_ -= BEAT, half_ = true, spent_ = false, owed_ = moved & 2, step(base_, base_), last_ = cur_, cur_ = old, step(last_, cur_);
  } else if ((moved | owed_) & 2) owed_ = 0, ahead();
}

void draw() {
  if (!base_) return;
  const int32_t now = 255 - beat_ * 256 / BEAT;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < H; y++) for (int32_t x = 0; x < W; x++) {
    const int32_t j = y + drop_[x], v = (row_[y] + fall_[x]) & 127, u = (col_[x] + push_[j]) & 63;
    const uint32_t c = tone_[((down_[j] + late_[v] + side_[u] + now) & 256 ? last_ : cur_)[v * W + u] + 128];
    PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
  }
  PFCanvas::present();
}
}  // namespace PeriodTwo
