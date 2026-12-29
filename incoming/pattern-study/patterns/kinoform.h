// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Kinoform
// Author:  patternflow-lab
// Lineage: original, pattern round 779, sheet 781; the two plates come out of a formula that was bred and not written, by crossing random formulas and keeping what looked best for four generations (K. Sims, Artificial Evolution for Computer Graphics, 1991); the name is that of the flat lens whose thickness is wrapped at every wavelength (L. B. Lesem, P. M. Hirsch and J. A. Jordan, 1969), after the stepped lighthouse lens of A. Fresnel, 1822
// Twin:    incoming/pattern-study/patterns/kinoform.js (the JavaScript is the source of truth)
//
// The device's copy of Kinoform, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No picture is kept from one frame to the next, only five phases. The
// first plate is worked out for every fourth LED, and those between lie on a
// straight line. Where a pane ends, each LED is worked out by itself. How much
// of a tooth goes into one LED is known for a whole row, and where a tooth
// drops back inside an LED both sides are looked up and mixed.
//
// Only the knobs are floats, and libm is never called. The statics are 5 KB.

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
const char* const KNOB_LABELS[4] = {"Bend", "Lens", "Turn", "Source"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;
constexpr int32_t BEND[4] = {0, 6000, 13500, 17000}, LENS[4] = {-40, 34, 92, 160}, EASE[4] = {60, 256, 158, 60}, THIN[4] = {48, 256, 80, 24}, PANES[4] = {2240, 2240, 1150, 900}, BARS[4] = {660, 660, 1040, 1200}, OVER[4] = {400, 400, 280, 210}, TURN[3] = {31500, 42500, 49152}, SOURCE[11] = {-640, -290, -176, -154, -132, -110, -88, -66, -44, -22, 0};  // K1's, the lean at the edge of a pane, 65536 to a turn, K2's, how strong the lens is, 1048576 for a tooth to a half LED squared, how much of the lean is left at each of those and how much of the lens as K1 goes up, of 256, how close the panes are then, how close the teeth, and how fast a tap turns them over, K3's, the way the fan is laid out, 65536 to a turn, and K4's, where it comes from, in half LEDs from the middle of the panel
constexpr int32_t RAYS = 125000, NEAR_ = 461, DOWN_ = 11000, SLANT = 18774, SWAY = 2600, ROCK = 1500, ASIDE = 50, ABOVE = 150, FAR_ = -15000;  // how close the blades of the fan are, how near the eye is to where they come from, how much closer they get on the way there, how the panes lie, how far that sways and how far the fan does, 65536 to a turn, where the middle of the lens is, in half LEDs from that of the panel, and what is taken off so that it turns about the lower half
constexpr int32_t PANE = 470, BAR = 640, RAY = 400, TILT = 61, SWING = 83;  // how fast each of them goes, 4294967296 to a turn and for a millionth of a second
constexpr int32_t RED_[27] = {0, 0, 0, 10, 1, 1, 29, 2, 2, 60, 5, 4, 128, 14, 7, 196, 36, 24, 242, 86, 64, 252, 178, 160, 255, 248, 240};  // from level to a whole tooth apart, for the one plate
constexpr int32_t STEEL[27] = {0, 0, 0, 3, 4, 5, 8, 10, 14, 18, 23, 30, 45, 56, 66, 92, 108, 118, 156, 172, 178, 224, 232, 228, 255, 255, 250};  // and for the other
constexpr int32_t LOW_[4] = {-256, 256, 0, -64}, HIGH_[4] = {512, 1024, 512, 256}, FAST[4] = {6, 6, 5, 3}, LAG = 60, RUSH = 150;  // the ends of the four knobs, 256 to one, how fast each follows the hand, how far one can lie behind it before the light goes down, and by how much, of 256

float bendK = 0.0f, lensK = 2.0f, turnK = 0.0f, sourceK = 0.06f;  // where the Lab opens them

static int32_t sine[256], k_[4], row[FRAME_W];
static uint8_t ink[1024][3];
static uint32_t pane_, bar_, ray_, tilt_, swing_;
static int32_t lean_ = 16384, to_ = 16384, rush_ = 0, tick_ = 0, at_, gain_, lens_, bars_;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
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
static inline int32_t bow(int32_t x, int32_t y, int32_t th) {  // how far through its tooth the first plate is, seen leaning by th
  const int32_t c = wave(th + 16384), n = wave(th), X = (x * c - y * n) >> 4, Y = (x * n + y * c) >> 4;
  return (((X * bars_) >> 10) + (((x * x + y * y + ((ABOVE * Y - ASIDE * X) >> 9) + FAR_) * lens_) >> 4) - at_) & 65535;
}
static inline const uint8_t* light(int32_t d) { return ink[clip((d * gain_) >> 15, -512, 511) + 512]; }
static inline void mix(int32_t (&c)[3], int32_t d, int32_t m) {
  const uint8_t* const j = light(d);
  for (int32_t z = 0; z < 3; z++) c[z] += ((j[z] - c[z]) * m) >> 8;
}

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t v = 0; v < 512; v++) for (int32_t z = 0; z < 3; z++) {  // 512 and up for the one, 511 and down for the other
    const int32_t j = (v >> 6) * 3 + z, f = v & 63;
    ink[512 + v][z] = (uint8_t)((RED_[j] * (64 - f) + RED_[j + 3] * f) >> 6);
    ink[511 - v][z] = (uint8_t)((STEEL[j] * (64 - f) + STEEL[j + 3] * f) >> 6);
  }
  memset(k_, 0, sizeof k_);
  lean_ = 16384, to_ = 16384, rush_ = 0, tick_ = 0, first = true;
  pane_ = esp_random(), bar_ = esp_random(), ray_ = esp_random(), tilt_ = esp_random(), swing_ = esp_random();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &lensK, &turnK, &sourceK};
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
    const int32_t over = pick(OVER, k_[0] + 256);
    int32_t behind = 0;
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; behind = most(behind, size(d)), k_[i] += clip(e ? e : sign(d), -FAST[i], FAST[i]); }
    const int32_t dim = clip((behind - LAG) * 128, 0, 16384) - rush_, d = to_ - lean_, e = d / 16;  // it dims at once and comes back slowly
    rush_ += dim > 0 ? (dim >> 2) + 1 : dim >> 5;
    lean_ += clip(e ? e : sign(d), -over, over);
  }
  pane_ += (uint32_t)(PANE * us), bar_ += (uint32_t)(BAR * us), ray_ += (uint32_t)(RAY * us), tilt_ += (uint32_t)(TILT * us), swing_ += (uint32_t)(SWING * us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t bend = (((pick(BEND, k_[0] + 256) * pick(EASE, k_[1] - 256)) >> 8) * lean_) >> 14, turn = pick(TURN, k_[2]) + ((wave((int32_t)swing_ >> 16) * ROCK) >> 14), from = pick(SOURCE, (k_[3] + 64) * 8);
  const int32_t panes = pick(PANES, k_[0] + 256), slant = SLANT + ((wave((int32_t)tilt_ >> 16) * SWAY) >> 14), qx = wave(slant + 16384) * panes, qy = wave(slant) * panes;  // how far through a pane it is from one half LED to the next, 4294967296 for all of it
  const int32_t edge = (size(qx) + size(qy)) >> 16, ray = (int32_t)ray_ >> 8;
  const int32_t rx = ((wave(turn + 16384) * RAYS) >> 5) * 8, ry = wave(turn) * DOWN_;
  at_ = (int32_t)bar_ >> 16, gain_ = 256 - ((rush_ * RUSH) >> 14), bars_ = pick(BARS, k_[0] + 256), lens_ = (pick(LENS, k_[1] - 256) * pick(THIN, k_[0] + 256)) >> 8;
  for (int32_t y = -1, last = 0, over = 0; y < H_; y++) {  // the row above the first is not drawn, it is there to be measured from
    const int32_t Y = 2 * y - 127, far = ((size(Y - from) * 39) >> 2) + NEAR_, px = rx / far;
    const int32_t down = ry / far * 256, t = clip((2 * size(px) + size(down - over) + size(px - last) * 32) >> 8, 400, 9000), half = t >> 1, tp = 16777216 / t;  // how much of a tooth of the fan goes into one LED of this row. The two after it are half of that and its inverse
    last = px, over = down;
    if (y < 0) continue;
    const int32_t w = 2 * bars_ + ((edge * size(bend)) >> 13) + ((size(lens_) * (Y + ABOVE)) >> 2), wh = w >> 1, wp = 16777216 / w;  // the same for the first plate
    int32_t p = down - 63 * px - ray;  // the fan, 16777216 to a tooth
    uint32_t q = (uint32_t)Y * (uint32_t)qy - 63u * (uint32_t)qx + pane_;
    for (int32_t x = 0; x < W_; x += 4) {  // every fourth LED is leant over, and those between lie on a straight line, unless a pane ends there
      const uint32_t e = q + 8u * (uint32_t)qx;
      const int32_t X = 2 * x - 63, f = (int32_t)q >> 16, g = (int32_t)e >> 16, u = bow(X, Y, (f * bend) >> 15);
      if (size(g - f) < 32768) {
        const int32_t on = (int16_t)(bow(X + 8, Y, (g * bend) >> 15) - u);
        row[x] = u, row[x + 1] = (u + (on >> 2)) & 65535, row[x + 2] = (u + (on >> 1)) & 65535, row[x + 3] = (u + ((on * 3) >> 2)) & 65535;
      } else for (int32_t i = 0; i < 4; i++) row[x + i] = bow(X + 2 * i, Y, (((int32_t)(q + 2u * (uint32_t)i * (uint32_t)qx) >> 16) * bend) >> 15);
      q = e;
    }
    q -= 128u * (uint32_t)qx;
    for (int32_t x = 0; x < W_; x++, p += 2 * px, q += 2u * (uint32_t)qx) {
      const int32_t f = (int32_t)q >> 16, gap = 32768 - size(f), u = row[x], v = (p >> 8) & 65535, m = least(u, 65536 - u), n = least(v, 65536 - v);
      const uint8_t* const i = light(u - v);
      int32_t c[3] = {i[0], i[1], i[2]};
      if (m < wh) mix(c, (u < 32768 ? 65535 : 0) - v, 128 - ((m * wp) >> 16));  // where a tooth drops back inside an LED there is some of both sides
      if (n < half) mix(c, u - (v < 32768 ? 65535 : 0), 128 - ((n * tp) >> 16));
      if (gap < edge) mix(c, bow(2 * x - 63, Y, -((f * bend) >> 15)) - v, ((edge - gap) << 7) / edge);  // and where one pane ends there is some of the next
      PFCanvas::setPixel(x, y, (uint8_t)c[0], (uint8_t)c[1], (uint8_t)c[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Kinoform
