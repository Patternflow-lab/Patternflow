// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Kinoform
// Author:  patternflow-lab
// Lineage: original, pattern round 779, sheet 781; the formula was bred, not written, by crossing random formulas and keeping what looked best for four generations (K. Sims, Artificial Evolution for Computer Graphics, 1991); the name is that of the flat lens whose profile is wrapped at every wavelength (L. B. Lesem, P. M. Hirsch and J. A. Jordan, 1969), after the stepped lighthouse lens of A. Fresnel, 1822
// Twin:    incoming/pattern-study/patterns/kinoform.js (the JavaScript is the source of truth)
//
// The device's copy of Kinoform, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing is kept from one frame to the next but five phases. A row
// divides twice, for how close the rays are on it. An LED reads the sine table
// four times, twice for the lean of its bar and twice for its ray, and six
// times where it lies on a cut between two panes. K2 all the way up puts more
// LEDs on a cut, and that is the dearest the pattern gets.
//
// Only the knobs are floats, and libm is never called. The statics are 4 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Kinoform {
const char* NAME = "Kinoform";
const char* const KNOB_LABELS[4] = {"Bend", "Panes", "Turn", "Source"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;
constexpr int32_t BEND[4] = {0, 5700, 12500, 22000}, PANES[4] = {420, 1000, 2300, 5000}, TURN[3] = {31500, 40000, 49152}, SOURCE[5] = {-640, -330, -176, -90, 0};  // K1's, the lean at the edge of a pane, 65536 to a turn, K2's, 1024 for a pane to 32 LEDs, K3's, the way the rays are laid out, 65536 to a turn, and K4's, where they come from, in half LEDs from the middle of the panel
constexpr int32_t BARS = 620, RAYS = 104000, NEAR_ = 461, DOWN_ = 9766, OVER = 23000, SLANT = 18774, SWAY = 2600;  // how close the bars are, how close the rays are, how near the eye is to where they come from, how much closer they get on the way there, how often light and dark take turns within one ray, and how the panes lie and how far that sways, 65536 to a turn
constexpr int32_t PANE = 430, BAR = 547, RAY = 342, BEAT = 240, TILT = 61;  // how fast each of them goes, 4294967296 to a turn and for a millionth of a second
constexpr int32_t LIGHT[27] = {0, 0, 0, 50, 31, 23, 98, 70, 50, 148, 111, 79, 185, 149, 110, 214, 181, 140, 239, 214, 175, 247, 232, 203, 255, 248, 228};  // both on the same side, from none to the most
constexpr int32_t DEEP[27] = {0, 0, 0, 17, 2, 4, 33, 3, 8, 49, 6, 12, 63, 7, 15, 77, 9, 18, 91, 11, 21, 106, 14, 25, 120, 16, 28};  // on opposite sides
constexpr int32_t LOW_[4] = {-256, 512, 0, -256}, HIGH_[4] = {512, 1280, 512, 256}, FAST[4] = {6, 6, 5, 5};  // the ends of the four knobs, 256 to one, and how fast each follows the hand

float bendK = 0.0f, panesK = 2.0f, turnK = 0.0f, sourceK = 0.06f;  // where the Lab opens them

static int32_t sine[256], k_[4];
static uint8_t ink[1024][3];
static uint32_t pane_, bar_, ray_, beat_, tilt_;
static int32_t lean_ = 16384, to_ = 16384, tick_ = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t size(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sign(int32_t a) { return a > 0 ? 1 : a < 0 ? -1 : 0; }
template <int M> static int32_t pick(const int32_t (&stops)[M], int32_t at) {
  const int32_t i = least(M - 2, at >> 8);
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8);
}
static inline int32_t wave(int32_t a) {  // 16384 for one
  const int32_t i = (a >> 8) & 255, z = sine[i];
  return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8);
}
static inline int32_t bars(int32_t x, int32_t y, int32_t th, int32_t at) {  // up and down in straight lines, across a way that leans by th
  return size((int16_t)((((x * wave(th + 16384) - y * wave(th)) >> 4) * BARS >> 10) - at)) - 16384;
}

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t v = 0; v < 512; v++) for (int32_t z = 0; z < 3; z++) {  // 512 and up for the light, 511 and down for the red
    const int32_t j = (v >> 6) * 3 + z, f = v & 63;
    ink[512 + v][z] = (uint8_t)((LIGHT[j] * (64 - f) + LIGHT[j + 3] * f) >> 6);
    ink[511 - v][z] = (uint8_t)((DEEP[j] * (64 - f) + DEEP[j + 3] * f) >> 6);
  }
  memset(k_, 0, sizeof k_);
  lean_ = 16384, to_ = 16384, tick_ = 0, first = true;
  pane_ = esp_random(), bar_ = esp_random(), ray_ = esp_random(), beat_ = esp_random(), tilt_ = esp_random();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &panesK, &turnK, &sourceK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  first = false;
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (input.btnPressed[0]) to_ = -to_;
  tick_ += us;
  while (tick_ >= TICK) {
    tick_ -= TICK;
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += clip(e ? e : sign(d), -FAST[i], FAST[i]); }
    const int32_t d = to_ - lean_, e = d / 16;
    lean_ += clip(e ? e : sign(d), -400, 400);
  }
  pane_ += (uint32_t)(PANE * us), bar_ += (uint32_t)(BAR * us), ray_ += (uint32_t)(RAY * us), beat_ += (uint32_t)(BEAT * us), tilt_ += (uint32_t)(TILT * us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t bend = (pick(BEND, k_[0] + 256) * lean_) >> 14, many = pick(PANES, k_[1] - 512) * 4, turn = pick(TURN, k_[2]), from = pick(SOURCE, (k_[3] + 256) * 2);
  const int32_t slant = SLANT + ((wave((int32_t)tilt_ >> 16) * SWAY) >> 14), qx = wave(slant + 16384) * many, qy = wave(slant) * many;  // how far through a pane it is from one half LED to the next, 4294967296 for all of it
  const int32_t edge = least((size(qx) + size(qy)) >> 16, 8192), bar = (int32_t)bar_ >> 16, ray = (int32_t)ray_ >> 8, beat = (int32_t)beat_ >> 16;
  const int32_t rx = ((wave(turn + 16384) * RAYS) >> 4) * 4, ry = wave(turn) * DOWN_;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t Y = 2 * y - 127, far = ((size(Y - from) * 39) >> 2) + NEAR_, px = rx / far;
    int32_t p = ry / far * 256 - 63 * px - ray;  // the ray, 16777216 to one
    uint32_t q = (uint32_t)Y * (uint32_t)qy - 63u * (uint32_t)qx + pane_;
    for (int32_t x = 0; x < W_; x++, p += 2 * px, q += 2u * (uint32_t)qx) {
      const int32_t X = 2 * x - 63, f = (int32_t)q >> 16, th = (f * bend) >> 15, gap = 32768 - size(f);
      int32_t a = bars(X, Y, th, bar);
      if (gap < edge) a += (bars(X, Y, -th, bar) - a) * (edge - gap) / (2 * edge);  // on a cut there is some of both sides
      const int32_t b = wave(((wave(p >> 8) * OVER) >> 14) + beat);
      const uint8_t* const i = ink[clip(((a * b) >> 19) + 512, 0, 1023)];
      PFCanvas::setPixel(x, y, i[0], i[1], i[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Kinoform
