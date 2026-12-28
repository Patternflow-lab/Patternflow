// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Arc Length
// Author:  patternflow-lab
// Lineage: original, pattern round 756, sheet 758; the box and ball system of Takahashi and Satsuma, with movers that can only carry so much, for the pieces (from memory)
// Twin:    incoming/pattern-study/patterns/arc-length.js (the JavaScript is the source of truth)
//
// The device's copy of Arc Length, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame goes over the line once to let the glow down and over the panel
// once to look the colour up, whatever the knobs say. The movers go 87 LEDs each
// in a thirtieth of a second. Two or three times a second, and while K1 turns,
// the line is laid out again, which is one more pass.
//
// Only the knobs are floats, and libm is never called. The line takes 16 KB, the
// glow 8 KB and the colours 1 KB, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ArcLength {
const char* NAME = "Arc Length";
const char* const KNOB_LABELS[4] = {"Fold", "Pieces", "Afterglow", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = 8192, MOVERS = 8, LIT = 8192, HOLD = 116, LEFT = 80, CARRY = 260, ROWS = 11, TOTAL = 2100;
constexpr int32_t STOP[6] = {0, 30, 80, 116, 180, 255};  // an LED is at 255 as the light is put down, is let down to 116 while it is there and goes to nothing after
constexpr uint8_t LIGHT[5][18] = {  // for each tint, what those six are
  {0, 0, 0, 0, 0, 34, 16, 8, 118, 196, 84, 0, 255, 168, 36, 255, 246, 222},
  {0, 0, 0, 12, 0, 26, 52, 0, 96, 0, 96, 206, 80, 206, 255, 240, 252, 255},
  {0, 0, 0, 0, 10, 16, 0, 46, 62, 206, 30, 60, 255, 132, 120, 255, 240, 232},
  {0, 0, 0, 14, 0, 0, 66, 6, 0, 104, 34, 214, 190, 134, 255, 248, 240, 255},
  {0, 0, 0, 0, 2, 30, 6, 14, 96, 120, 120, 132, 206, 204, 206, 255, 252, 244},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256}, MANY[5] = {1, 2, 4, 10, 24};
constexpr int32_t SHARE[5] = {40, 130, 150, 260, 700};  // five sizes of piece, 256 for the mean
constexpr int32_t FADE[5] = {2600, 130, 36, 15, 6};     // how fast the glow goes once the light has moved on, in steps a second
constexpr int32_t COOL[5] = {1400, 260, 80, 36, 14};   // and how fast the light is let down while it is there

float foldK = 0.0f, piecesK = 2.0f, trailK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint16_t line_[N_];  // where on the panel each LED of the line is, and whether the light is on it
static uint8_t glow[N_];    // by place on the panel
static uint32_t ink[256], dice = 0;
static int32_t at_[MOVERS], load_[MOVERS], order_[5], edge_[ROWS + 1], k_[4], lit_ = -1, fold = 0, bent = -1, seed = 0, down_ = 0, us = 0, walk_ = 0, hot_ = 0, cold_ = 0;
static int32_t turn_ = 0, deal_ = 0, who = 0, run_ = 0, gap = 0, haul = 0, soon = 0, tick = 0, beat = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t draw16() { dice = dice * 1664525u + 1013904223u; return (int32_t)(dice >> 16); }

void setup() {
  for (int32_t i = 0; i < N_; i++) line_[i] = 0, glow[i] = 0;
  dice = esp_random();
  seed = draw16(), down_ = draw16() & 127;
  for (int32_t i = 0; i < 5; i++) order_[i] = i;
  for (int32_t i = 0; i < MOVERS; i++) at_[i] = i * (N_ / MOVERS), load_[i] = 0;
  lit_ = bent = -1, fold = us = walk_ = hot_ = cold_ = turn_ = deal_ = who = run_ = gap = haul = tick = 0, soon = 15000, beat = 400, first = true;
}

static inline int32_t sway(int32_t a) { const int32_t x = a & 511, v = x < 256 ? x : 512 - x; return ((v * v * (768 - 2 * v)) >> 16) - 128; }  // -128 to 128 and back, 512 a turn
static void lay() {  // the line goes up and down in columns, to the right through one row of them and to the left through the next
  int32_t sum = 0;
  edge_[0] = 0;
  for (int32_t k = 0; k < ROWS; k++) {
    const int32_t part = clip(fold - k * 256, 0, 256), r = (int32_t)(((uint32_t)((k + 1) * 40503 + seed) * 0x9E3779B1u) >> 16);
    sum += (part * (168 + sway((r >> 7) + ((tick * (5 + (r & 3))) >> 1)))) >> 6, edge_[k + 1] = sum;
  }
  uint16_t* to = line_;
  for (int32_t k = 0; k < ROWS; k++) {
    const int32_t top = edge_[k] * H_ / sum, high = edge_[k + 1] * H_ / sum - top;
    if (high) for (int32_t u = 0; u < W_; u++) for (int32_t v = 0; v < high; v++, to++) *to = (uint16_t)((*to & LIT) | (((top + (u & 1 ? high - 1 - v : v) + down_) & 127) * W_ + (k & 1 ? W_ - 1 - u : u)));
  }
}
static void next() {  // the next piece to lay down and the dark after it
  if (!turn_) for (int32_t i = 4; i > 0; i--) { const int32_t j = draw16() % (i + 1), t = order_[i]; order_[i] = order_[j], order_[j] = t; }
  const int32_t i = least(3, k_[1] >> 8), many = MANY[i] * 256 + (MANY[i + 1] - MANY[i]) * (k_[1] - i * 256);
  const int32_t mean = TOTAL * 256 / many, dark = (N_ - TOTAL) * 256 / many, odd = clip((many - 256) >> 2, 0, 256);
  run_ = most(2, (mean * (256 + (((SHARE[order_[turn_]] - 256) * odd) >> 8))) >> 8), turn_ = (turn_ + 1) % 5;
  gap = run_ + (((dark - mean) * (256 + ((((draw16() >> 7) - 256) * odd) >> 9))) >> 8);
}
static inline uint8_t bright(int32_t have) { return (uint8_t)least(255, HOLD + 24 + (have >> 1)); }  // how an LED comes on, by how much is still to be put down, so that only a long piece is white
static void walk(int32_t n) {  // every mover goes n LEDs along the line. It takes up what it meets and puts it down in the first dark places after
  for (int32_t m = 0; m < MOVERS; m++) {
    int32_t d = at_[m], have = load_[m];
    for (int32_t i = 0; i < n; i++, d = (d + 1) & (N_ - 1)) {
      const int32_t c = line_[d];
      if (deal_ && who == m) {  // this one goes round once and deals the line afresh
        if (!run_ && !gap) next();
        if (run_) { run_--; if (!(c & LIT)) line_[d] = (uint16_t)(c | LIT), glow[c] = bright(run_); } else gap--, line_[d] = (uint16_t)(c & 8191);
        have = 0, deal_--;
      } else if (c & LIT) { if (have < CARRY || haul) line_[d] = (uint16_t)(c & 8191), have++; }
      else if (have && !haul) line_[d] = (uint16_t)(c | LIT), glow[c] = bright(have--);
    }
    at_[m] = d, load_[m] = have;
  }
}
static void go(int32_t n) {
  if (haul) {  // after a tap they only take, each an eighth of the line, and then one of them has the lot
    const int32_t m = least(n, haul);
    walk(m), n -= m, haul -= m;
    if (!haul) { int32_t all = 0; for (int32_t i = 0; i < MOVERS; i++) all += load_[i], load_[i] = 0; load_[draw16() & 7] = all, soon = 5200; }
  }
  walk(n);
}
static void deal() {
  if (!deal_) { who = 0, run_ = gap = 0; for (int32_t m = 1; m < MOVERS; m++) if (load_[m] < load_[who]) who = m; }
  deal_ = N_;
}
static void step(int32_t d) {  // d thousandths of a second
  walk_ += d * 2600;  // so eight movers pass an LED two and a half times a second, and it cannot come on more often than that
  const int32_t n = walk_ / 1000;
  walk_ -= n * 1000, go(n);
  const int32_t z = k_[2] + 256, i = least(3, z >> 7);
  hot_ += d * (COOL[i] + (((COOL[i + 1] - COOL[i]) * (z - i * 128)) >> 7)), cold_ += d * (FADE[i] + (((FADE[i + 1] - FADE[i]) * (z - i * 128)) >> 7));
  const int32_t hot = hot_ / 1000, cold = cold_ / 1000;
  hot_ -= hot * 1000, cold_ -= cold * 1000;
  for (int32_t j = 0; j < N_; j++) {
    const int32_t c = line_[j], p = c & 8191, g = glow[p];
    glow[p] = (uint8_t)(c & LIT ? (g > HOLD ? most(HOLD, g - hot) : least(HOLD, g + 24)) : most(0, g - (g > LEFT ? most(cold, 20) : cold)));
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&foldK, &piecesK, &trailK, &tintK};
  const int32_t was = k_[1];
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], s = d / 6;
    k_[i] = first ? w : k_[i] + (s ? s : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = us / 1000;
  us -= d * 1000;
  if ((beat -= d) < 0) beat += 400, bent = -1, down_ += tick++ & 1;
  fold = 720 + ((k_[0] * (k_[0] < 0 ? 464 : 2096)) >> 8);
  if (fold != bent) bent = fold, lay();
  if (first) { first = false, deal(); for (int32_t i = 0; i < 130; i++) step(33); }
  else if (k_[1] != was) deal();
  if (input.btnPressed[0] && !haul) haul = N_ / MOVERS, deal_ = 0;
  if ((soon -= d) < 0) soon += 16000 + (draw16() >> 3), deal();
  step(d);
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  int32_t one[18];
  for (int32_t i = 0; i < 18; i++) one[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t i = 0, j = 0; i < 256; i++) {
    while (j < 4 && i > STOP[j + 1]) j++;
    const int32_t h = (i - STOP[j]) * 256 / (STOP[j + 1] - STOP[j]);
    uint32_t c = 0;
    for (int32_t z = 0; z < 3; z++) c = (c << 8) | (uint32_t)((one[j * 3 + z] * (256 - h) + one[j * 3 + 3 + z] * h) >> 8);
    ink[i] = c;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit_) lit_ = k_[3], light();
  const uint8_t* g = glow;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++) { const uint32_t c = ink[*g++]; PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
  PFCanvas::present();
}
}  // namespace ArcLength
