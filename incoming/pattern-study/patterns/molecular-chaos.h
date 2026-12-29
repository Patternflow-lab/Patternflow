// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Molecular Chaos
// Author:  patternflow-lab
// Lineage: original, pattern round 783, sheet 785
// Twin:    incoming/pattern-study/patterns/molecular-chaos.js (the JavaScript is the source of truth)
//
// The device's copy of Molecular Chaos, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every frame plays each of the 128 runs again from when they were alike,
// which is some 2000 meetings and 5400 at the most. A meeting takes at most
// six 32-bit divisions twice over. Then an LED takes one look in a table.
//
// Only the knobs are floats, and libm is never called. The statics are under 4 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MolecularChaos {
const char* NAME = "Molecular Chaos";
const char* const KNOB_LABELS[4] = {"Runs", "Width", "Share", "Hair"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = 5, ONE = 1 << 20, SPAN_ = 70 * 256, EDGE = -3 * 256, SPEED = 580, MOST = 160;
constexpr int32_t MASS[N_] = {10, 1, 7, 1, 12};  // three heavy ones and two light ones between them
constexpr int32_t EVEN[N_] = {72, 72, 72, 72, 72}, PLAIN[N_] = {112, 40, 80, 32, 96}, LORD[N_] = {6, 4, 340, 4, 6};  // how they share the width
constexpr int32_t INKS[2][5][3] = {{{0, 0, 0}, {0, 30, 36}, {0, 104, 110}, {40, 200, 180}, {226, 255, 240}}, {{0, 0, 0}, {44, 32, 22}, {138, 108, 76}, {230, 200, 150}, {255, 250, 236}}};  // on its way to the right, and to the left
constexpr int32_t LOW_[4] = {0, 0, -256, 15}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM[4] = {0.0f, 0.0f, -1.0f, 0.06f}, TO[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them

float runsK = 0.0f, widthK = 2.0f, shareK = 0.0f, hairK = 0.06f;  // where the Lab opens them

static int32_t x_[N_], v_[N_], x0_[N_], v0_[N_], lean[N_], wide[N_], k_[4];
static int32_t from_, since_, tall, hair, room;
static uint32_t ink[512], dice;
static uint16_t line_[W_ * 3];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static int32_t roll(uint32_t n) {
  dice ^= dice << 13, dice ^= dice >> 17, dice ^= dice << 5;
  return (int32_t)((dice >> 8) % n);
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static inline int32_t until(int32_t gap, int32_t r, int32_t soon) {  // how long a gap lasts that closes at r, when that is sooner
  if (r <= 0) return soon;
  const uint32_t g = (uint32_t)most(0, gap) << 11, by = (uint32_t)r, q = g / by;  // in two steps, so that 32 bits will do
  if (q > (uint32_t)soon >> 5) return soon;
  return least(soon, (int32_t)((q << 5) + ((g - q * by) << 5) / by));
}

static void run(int32_t c, int32_t left) {  // the whole of one run from when they were all alike, 65536 to 1.05 s
  const int32_t d = ((c - from_) * hair) >> 5;
  for (int32_t i = 0; i < N_; i++) x_[i] = x0_[i], v_[i] = v0_[i] + ((d * lean[i]) >> 8);
  for (int32_t n = 0; n < MOST; n++) {
    int32_t soon = left, who = -1, t = until(x_[0], -v_[0], soon);
    if (t < soon) soon = t, who = 0;
    t = until(ONE - x_[N_ - 1], v_[N_ - 1], soon);
    if (t < soon) soon = t, who = N_;
    for (int32_t i = 1; i < N_; i++) {
      t = until(x_[i] - x_[i - 1], v_[i - 1] - v_[i], soon);
      if (t < soon) soon = t, who = i;
    }
    for (int32_t i = 0; i < N_; i++) x_[i] += (int32_t)(((int64_t)v_[i] * soon) >> 16);
    left -= soon;
    if (who < 0) return;
    if (who == 0) v_[0] = -v_[0];
    else if (who == N_) v_[N_ - 1] = -v_[N_ - 1];
    else {  // nothing is lost when two of them meet
      const int32_t a = who - 1, both = 2 * (MASS[a] * v_[a] + MASS[who] * v_[who]) / (MASS[a] + MASS[who]);
      v_[a] = both - v_[a], v_[who] = both - v_[who];
    }
  }
}
static inline int32_t row(int32_t y) { return (((y - 64) * 256 + (tall >> 1) + tall * 200) / tall - 200) * tall; }  // which run is seen there, 256 to a line
static void comb() {  // every run takes after one of them, and from there they part again
  const int32_t c = row(8 + roll(112));
  run(c, since_ >> 4);
  int32_t e = 0;
  for (int32_t i = 0; i < N_; i++) e += MASS[i] * (v_[i] >> 9) * (v_[i] >> 9);
  const int32_t now = most(1, root((uint32_t)(e / 31)));
  for (int32_t i = 0; i < N_; i++) {
    x0_[i] = clip(x_[i], 0, ONE), v0_[i] = (int32_t)((int64_t)v_[i] * SPEED / now), lean[i] = 128 + roll(129);
    if (!roll(2)) lean[i] = -lean[i];
  }
  from_ = c, since_ = 0;
}

void setup() {
  dice = esp_random() | 1u;
  from_ = 0, since_ = 0, tall = 256, hair = 0;
  for (int32_t z = 0; z < 2; z++) for (int32_t i = 0; i < 256; i++) {
    const int32_t b = 255 - ((i * 243) >> 8), lit = b * b * 1023 / 65025, j = lit >> 8, f = lit & 255;
    uint32_t v = 0;
    for (int32_t c = 0; c < 3; c++) v = v * 256 + (uint32_t)((INKS[z][j][c] * (256 - f) + INKS[z][j + 1][c] * f) >> 8);
    ink[z * 256 + i] = v;
  }
  for (int32_t i = 0; i < N_; i++) {
    x0_[i] = (int32_t)((int64_t)(i * 256 + 50 + roll(156)) * ONE / (N_ * 256)), v0_[i] = 80000 + roll(260000), lean[i] = 0;
    if (!roll(2)) v0_[i] = -v0_[i];
  }
  comb();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&runsK, &widthK, &shareK, &hairK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM[i], TO[i], (TO[i] - FROM[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  tall = 256 + ((k_[0] * k_[0] * 34) >> 8), hair = 172 + k_[3] * 3 / 2;
  const int32_t all = k_[1] < 512 ? 1434 + ((k_[1] * 9318) >> 9) : 10752 + (((k_[1] - 512) * 4659) >> 9), far = k_[2] < 0 ? -k_[2] : k_[2];
  const int32_t* to = k_[2] < 0 ? EVEN : LORD;
  int32_t sum = 0;
  for (int32_t i = 0; i < N_; i++) sum += wide[i] = PLAIN[i] * 256 + (to[i] - PLAIN[i]) * far;
  room = SPAN_;
  for (int32_t i = 0; i < N_; i++) wide[i] = 200 + (wide[i] >> 4) * (all - 1000) / (sum >> 4), room -= wide[i];
  since_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (since_ >= 4000000 || input.btnPressed[3]) comb();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  int32_t per[N_];
  for (int32_t i = 0; i < N_; i++) per[i] = 16711680 / wide[i];
  for (int32_t y = 0, was = 1 << 30; y < H_; y++) {
    const int32_t c = row(y);
    if (c != was) {
      run(c, since_ >> 4), was = c;
      for (int32_t u = 0; u < W_ * 3; u++) line_[u] = 0;
      for (int32_t i = 0, off = EDGE; i < N_; i++) {
        const int32_t a = off + (((x_[i] >> 8) * room) >> 12), b = a + wide[i], end = least(W_, (b + 255) >> 8);
        off += wide[i];
        for (int32_t u = most(0, a >> 8); u < end; u++) {
          const int32_t l = most(a, u * 256), r = least(b, u * 256 + 256), f = ((((l + r) >> 1) - a) * per[i]) >> 16;
          const uint32_t lit = ink[v_[i] > 0 ? 255 - f : 256 + f];  // it is bright in front and goes dark towards its back
          uint16_t* const o = line_ + u * 3;
          o[0] += (uint16_t)(((lit >> 16) * (r - l)) >> 8), o[1] += (uint16_t)((((lit >> 8) & 255) * (r - l)) >> 8), o[2] += (uint16_t)(((lit & 255) * (r - l)) >> 8);
        }
      }
    }
    const uint16_t* o = line_;
    for (int32_t u = 0; u < W_; u++, o += 3) PFCanvas::setPixel(u, y, (uint8_t)least(255, o[0]), (uint8_t)least(255, o[1]), (uint8_t)least(255, o[2]));
  }
  PFCanvas::present();
}
}  // namespace MolecularChaos
