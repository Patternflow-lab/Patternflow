// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dot Gain
// Author:  patternflow-lab
// Lineage: original, pattern round 776, sheet 778; the halftone screen of the printing trade and the dot gain a press adds to it, wet dots spreading until they join; and lateral inhibition, a short reach that agrees and a longer one that disagrees, as in N. V. Swindale's model of ocular dominance stripes (1980)
// Twin:    incoming/pattern-study/patterns/dot-gain.js (the JavaScript is the source of truth)
//
// The device's copy of Dot Gain, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A step goes over the panel five times. Four of them are running
// means, one addition and one subtraction an LED: the near reach across and
// then down, the wide reach up one diagonal and down the other. The fifth
// adds what was heard to what is asked and to the screen, and that is one
// look in the sine table an LED. A frame is one step, sometimes two, and one
// more pass to hand the colours on. With K4 all the way down nothing is
// heard and the four means are left out.
//
// Only the knobs are floats, and libm is never called. What is kept is how
// far each LED is on and the two reaches, 24 KB as bytes, and tables of 4 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DotGain {
const char* NAME = "Dot Gain";
const char* const KNOB_LABELS[4] = {"Lay", "Fall", "Pitch", "Hear"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, DIAG = W_ + H_ - 1, STEP = 16667, FULL_ = 120, PAD = 8, PRE = 48;  // sixty steps a second, how far a light can be on or off, and how many steps are run before the first frame
constexpr int32_t RATE = 90, SPIN = 100, BREATH = 300;  // how far a light goes in a step toward what it is told, of 2048 for all the way, and how far the fall turns in a step and how far it breathes, 65536 to a turn
constexpr int32_t LAYS[3] = {-256, 0, 256};  // K1's stops, bars one way, dots, bars the other
constexpr int32_t SWELL[6] = {0, 650, 1500, 5000, 2600, 2600}, FOLD[6] = {50, 50, 50, 50, 150, 300}, HEAVE[6] = {900, 480, 340, 160, 160, 160};  // K2's, how far the fall goes from the middle to either side, 1024 for as much as one well of the screen, how many turns of it lie across 64 LEDs, of 256, and how far all of it rises and sinks
constexpr int32_t PITCH[5] = {1536, 2048, 2560, 3072, 4096}, NEAR_ = 44, WIDE_ = 75;  // K3's, how many LEDs the screen takes to come round, 256 to an LED, and the two reaches of a light's hearing, of 256 of those: the near one across and down, the wide one along the diagonals
constexpr int32_t HEAR[5] = {0, 260, 520, 760, 900}, GRID[5] = {1000, 800, 610, 330, 40};  // K4's, how much a light makes of what it hears and how deep the wells of the screen are
constexpr int32_t INK[15] = {190, 252, 255, 80, 232, 255, 0, 165, 255, 0, 100, 220, 0, 65, 175};  // the colour of a light, from where the least is asked to where the most is
constexpr int32_t LOW_[4] = {-256, 0, -256, -512}, HIGH_[4] = {256, 1280, 768, 512}, FAST[4] = {10, 16, 10, 12};

float layK = 0.0f, fallK = 2.0f, pitchK = 0.0f, hearK = 0.06f;  // where the Lab opens them

static int8_t u_[N_], ha[N_], hi[N_], near_[H_];
static uint8_t ink[96][3];
static int32_t sine[256], lev[16], ln[H_ + 2 * PAD], px[DIAG], py[DIAG], k_[4], now_[5];
static int32_t us_ = 0, turn_ = 0, breath_ = 0, side_ = 256, goal_ = 256;
static bool first = true, ask = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
template <int M> static int32_t pick(const int32_t (&stops)[M], int32_t at, int32_t bits) {
  const int32_t i = at >> bits < M - 2 ? at >> bits : M - 2;
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits);
}
static int32_t wave(int32_t a) {  // 16384 for one
  const int32_t i = (a >> 8) & 255, z = sine[i];
  return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8);
}

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t t = 0; t < 96; t++) {  // the colour by how much is asked
    const int32_t at = t * 1024 / 95, j = at >> 8 < 3 ? at >> 8 : 3, f = at - (j << 8);
    for (int32_t z = 0; z < 3; z++) ink[t][z] = (uint8_t)((INK[j * 3 + z] * (256 - f) + INK[j * 3 + 3 + z] * f) >> 8);
  }
  for (int32_t v = 0; v < 16; v++) lev[v] = v * (30 - v) * 256 / 225;  // and how much of it shows by how far the light is on
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t i = 0; i < 5; i++) now_[i] = 0;
  us_ = 0, breath_ = 0, side_ = 256, goal_ = 256, first = true, ask = false;
  uint32_t r = esp_random();
  for (int32_t p = 0; p < N_; p++) r = r * 1664525u + 1013904223u, u_[p] = (int8_t)((int32_t)(r >> 24) - 128);  // every light starts somewhere of its own
  turn_ = (int32_t)(esp_random() >> 16);  // and the fall starts turned any way
}

// The mean along one line of `len` LEDs of `src`, over `r` 256ths of a step to either side, with the ends mirrored
static void box(const int8_t* src, int32_t at, int32_t stride, int32_t len, int32_t r, int8_t* dst, int32_t to, int32_t by) {
  const int32_t n = r >> 8, f = r & 255, den = 256 * (2 * n + 1) + 2 * f, rec = (16777216 + (den >> 1)) / den;
  for (int32_t j = 0, p = at; j < len; j++, p += stride) ln[PAD + j] = src[p];
  for (int32_t j = 1; j <= n + 1; j++) ln[PAD - j] = ln[PAD + (j < len ? j : len) - 1], ln[PAD + len - 1 + j] = ln[PAD + (len > j ? len - j : 0)];
  int32_t sum = 0;
  for (int32_t d = -n; d <= n; d++) sum += ln[PAD + d];
  for (int32_t j = 0; j < len; j++, to += by) {
    dst[to] = (int8_t)(((sum + (((ln[PAD + j - n - 1] + ln[PAD + j + n + 1]) * f) >> 8)) * rec + 32768) >> 16);
    sum += ln[PAD + j + n + 1] - ln[PAD + j - n];
  }
}
// How much light is asked for at an LED, 1024 for as much as one well of the screen holds back
static inline int32_t fall(int32_t x, int32_t y) {
  return now_[0] + ((wave(((((2 * x - 63) * now_[2] + (2 * y - 127) * now_[3]) >> 9) * now_[4]) >> 4) * now_[1]) >> 14);
}
static void step(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 8; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST[i], FAST[i]); }
  if (ask) { ask = false; if (side_ == goal_) goal_ = -goal_; }
  if (side_ != goal_) side_ += side_ < goal_ ? 8 : -8;
  turn_ = (turn_ + SPIN) & 65535, breath_ = (breath_ + BREATH) & 65535;
  const int32_t lay = pick(LAYS, k_[0] + 256, 8), L = pick(PITCH, k_[2] + 256, 8), hear = pick(HEAR, k_[3] + 512, 8), grid = pick(GRID, k_[3] + 512, 8);
  const int32_t up = lay < 0 ? 256 + lay : 256, down = lay > 0 ? 256 - lay : 256, K = 16777216 / L, ra = (L * NEAR_) >> 8, ri = (L * WIDE_) >> 8;
  for (int32_t i = 0; i < DIAG; i++) px[i] = -((((wave(16384 + (i - 96) * K) * grid) >> 14) * up) >> 8), py[i] = -((((wave(16384 + (i - 95) * K) * grid) >> 14) * down) >> 8);  // the wells of the screen, along one diagonal and along the other
  now_[0] = (((wave(breath_) * pick(HEAVE, k_[1], 8)) >> 14) * side_) >> 8, now_[1] = (pick(SWELL, k_[1], 8) * side_) >> 8, now_[2] = wave(turn_ + 16384), now_[3] = wave(turn_), now_[4] = pick(FOLD, k_[1], 8);
  if (hear) {
    for (int32_t y = 0; y < H_; y++) box(u_, y * W_, 1, W_, ra, ha, y * W_, 1);  // the near reach across, and it goes down further on
    for (int32_t c = 0; c < DIAG; c++) { const int32_t x = c < H_ ? 0 : c - H_ + 1, at = (c - x) * W_ + x; box(u_, at, 1 - W_, (c < W_ ? c : W_ - 1) - x + 1, ri, hi, at, 1 - W_); }  // the wide reach up one diagonal
    for (int32_t c = 0; c < DIAG; c++) { const int32_t x = c < H_ ? 0 : c - H_ + 1, y = c < H_ ? H_ - 1 - c : 0, at = y * W_ + x; box(hi, at, W_ + 1, least(W_ - x, H_ - y), ri, hi, at, W_ + 1); }  // and down the other
  }
  for (int32_t x = 0; x < W_; x++) {
    if (hear) box(ha, x, W_, H_, ra, near_, 0, 1);
    for (int32_t y = 0, p = x; y < H_; y++, p += W_) {  // what is heard, what is asked, and the screen
      const int32_t d = (hear ? ((near_[y] - hi[p]) * hear) >> 5 : 0) + fall(x, y) + px[x + y] + py[x - y + 127];
      u_[p] = (int8_t)clip(u_[p] + d * RATE / 2048, -FULL_, FULL_);
    }
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&layK, &fallK, &pitchK, &hearK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  if (first) { first = false; for (int32_t i = 0; i < PRE; i++) step(want); }
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0, p = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, p++) {
    const uint8_t* const c = ink[clip((fall(x, y) + 1536) >> 5, 0, 95)];
    const int32_t v = lev[clip((u_[p] + FULL_) >> 4, 0, 15)];
    PFCanvas::setPixel(x, y, (uint8_t)((c[0] * v) >> 8), (uint8_t)((c[1] * v) >> 8), (uint8_t)((c[2] * v) >> 8));
  }
  PFCanvas::present();
}
}  // namespace DotGain
