// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Coherence Length
// Author:  patternflow-lab
// Lineage: original, pattern round 780, sheet 782; the name is that of the length over which light stays in step with itself (F. Zernike, The concept of degree of coherence and its application to optical problems, 1938), the two holes are those of T. Young, A Course of Lectures on Natural Philosophy, 1807, and the fog is the grain that ground glass makes (J. W. Goodman, Some fundamental properties of speckle, 1976)
// Twin:    incoming/pattern-study/patterns/coherence-length.js (the JavaScript is the source of truth)
//
// The device's copy of Coherence Length, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No picture is kept from one frame to the next, only 24 phases for the
// glass and five for the rest. The light behind the holes is added up for every
// fourth LED each way, and between those it lies on a straight line. How far
// apart two ways are is a part for the column and a part for the row, so an LED
// takes one sum and three looks into a table for each lamp. The second and the
// third pair of lights are only worked out while K3 is up.
//
// Only the knobs are floats, and libm is never called. The statics are 26 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CoherenceLength {
const char* NAME = "Coherence Length";
const char* const KNOB_LABELS[4] = {"Angle", "Frost", "Third", "Round"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, WAVES = 24, COLS = 17, ROWS = 33, SEEN = 7, PAST = 384;
constexpr int32_t ANGLE[5] = {1000, 2300, 3900, 5400, 6700}, WIDE[7] = {22, 150, 230, 322, 414, 495, 610}, TALL[7] = {10, 66, 100, 198, 297, 410, 540}, ROUGH[7] = {80, 200, 256, 256, 256, 256, 256}, PLAIN[7] = {3900, 2900, 2300, 2150, 2000, 1900, 1700}, WEAVE[3] = {0, 160, 256};  // K1's, how far a wave moves on for half an LED, 65536 to a wave, K2's, how large the lit part of each hole is, the one way and the other, how much of the light the glass scatters and how much goes straight on, and K3's, how bright the third hole is, of 256
constexpr int32_t DOWN_[5] = {560, 260, 0, 280, 540}, OVER[5] = {-560, -260, 0, 280, 540}, RIM[5] = {0, 0, 0, 5000, 7000}, CX[5] = {10, 0, -30, -50, -50};  // K4's, how much farther one light goes than the other for a half LED squared, down the panel and across it, how far out from the middle of the rings the two are equally long, and where that middle is, in half LEDs from that of the panel
constexpr int32_t REACH = 1800, STREAK = 3100, STEP = 16270, WAY = 11500, APART = 13000, SWAY = 1500, SWING = 1200, STRAY = 12288, KNOCK = 23000, CY = 40, EXPO = 300;  // in how many hundredths of a wave the lines are down to a third, how the grain lies, how fine it is, how the lines lie, how far those of the third light lie from them, how far each of the two sways, 65536 to a turn, how far the seam goes to and fro, how far a tap turns the lines, how high up the middle of the rings is, and how long the picture is exposed
constexpr int32_t FLOW = 2100, DRIFT[4] = {150, 211, 97, 173};  // how fast the lines run through the seam and how fast each of the four sways, 4294967296 to a turn and for a millionth of a second
constexpr int32_t ONE[27] = {0, 0, 0, 10, 2, 0, 33, 9, 0, 69, 23, 0, 112, 43, 0, 163, 69, 0, 214, 97, 0, 255, 131, 20, 255, 150, 40};  // the one lamp, from nothing to all of it
constexpr int32_t TWO[27] = {0, 0, 0, 0, 2, 10, 0, 10, 33, 0, 25, 69, 0, 47, 112, 0, 74, 163, 0, 105, 214, 15, 145, 255, 30, 170, 255};  // and the other, whose waves are four fifths as long
constexpr int32_t LOW_[4] = {-256, 256, 0, -256}, HIGH_[4] = {256, 1024, 256, 256}, FAST[4] = {6, 6, 4, 4}, LAG = 40, RACE = 17000;  // the ends of the four knobs, 256 to one, how fast each follows the hand, how far one can lie behind it before the lines fade, and how far a line can run in a moment before it does

float angleK = 0.0f, frostK = 2.0f, thirdK = 0.0f, roundK = 0.06f;  // where the Lab opens them

static int32_t sine[256], bell[256], k_[4], slow_[4], spotX[WAVES], spotY[WAVES], turnX[WAVES], turnY[WAVES], pace_[WAVES], fog[(ROWS + 1) * COLS * SEEN], lay[2 * PAST];
static uint32_t at_[WAVES], drift_[4], flow_;
static uint8_t tone[1024], ink[512][3];
static int32_t tick_ = 0, turn_ = 0, melt_ = 0;
static bool first = true, knocked = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sign(int32_t a) { return a > 0 ? 1 : a < 0 ? -1 : 0; }
template <int M> static int32_t pick(const int32_t (&stops)[M], int32_t at) {
  const int32_t i = least(M - 2, at >> 8);
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << 8))) >> 8);
}
static inline int32_t ease(int32_t v, int32_t a, int32_t b) {
  const int32_t t = clip(((v - a) * 256) / (b - a), 0, 256);
  return (t * t * (768 - 2 * t)) >> 16;
}
static inline int32_t wave(int32_t a) {  // 16384 for one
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
  int64_t g = 16777216, r = 16775538;
  for (int32_t i = 0; i < 256; i++) bell[i] = (int32_t)((g + 32768) >> 16), g = (g * r) >> 24, r = (r * 16773861) >> 24;  // 256 in the middle and a third of that at 100
  for (int32_t i = 0; i < 1024; i++) tone[i] = (uint8_t)((least(i, 120) * 160 / 3 + 89 * ease(i, 90, 150) + 77 * ease(i, 225, 300) + 64 * ease(i, 480, 1000)) >> 8);
  for (int32_t v = 0; v < 256; v++) for (int32_t z = 0; z < 3; z++) {
    const int32_t j = (v >> 5) * 3 + z, f = v & 31;
    ink[v][z] = (uint8_t)((ONE[j] * (32 - f) + ONE[j + 3] * f) >> 5);
    ink[256 + v][z] = (uint8_t)((TWO[j] * (32 - f) + TWO[j + 3] * f) >> 5);
  }
  for (int32_t i = 0; i < WAVES; i++) {  // eight points of each hole, one to a ring
    const int32_t a = (int32_t)(esp_random() & 65535u), far = 5800 + 1450 * (i & 7);
    spotX[i] = (wave(a + 16384) * far) >> 14, spotY[i] = (wave(a) * far) >> 14;
    at_[i] = esp_random();
    pace_[i] = (int32_t)esp_random() >> 22;
  }
  for (int32_t i = 0; i < 4; i++) drift_[i] = esp_random();
  memset(k_, 0, sizeof k_);
  flow_ = 0, tick_ = 0, turn_ = 0, melt_ = 0, first = true, knocked = false;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&angleK, &frostK, &thirdK, &roundK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i], slow_[i] = want[i] * 256;
  }
  first = false;
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (input.btnPressed[0]) knocked = true;
  tick_ += us;
  while (tick_ >= TICK) {
    tick_ -= TICK;
    int32_t behind = 0;
    for (int32_t i = 0; i < 4; i++) {
      const int32_t d = want[i] - k_[i], e = d / 6;
      behind = most(behind, size(d)), k_[i] += clip(e ? e : sign(d), -FAST[i], FAST[i]), slow_[i] += (k_[i] * 256 - slow_[i]) >> 3;
    }
    const int32_t to = knocked ? 16384 : clip((behind - LAG) * 160, 0, 12000);
    melt_ += clip(to - melt_, -260, 560);
    if (knocked && melt_ >= 16384) knocked = false, turn_ = (turn_ + KNOCK) & 65535;
  }
  for (int32_t i = 0; i < WAVES; i++) at_[i] += (uint32_t)(pace_[i] * us);
  for (int32_t i = 0; i < 4; i++) drift_[i] += (uint32_t)(DRIFT[i] * us);
  flow_ += (uint32_t)(FLOW * us);
}

static void spread(int32_t angle, int32_t bend, int32_t o) {  // how far apart the ways of the first two lights are, and of the first and the third, as a part for each column and a part for each row
  const int32_t at = (bend + 256) * 2, down = pick(DOWN_, at), over = pick(OVER, at), rim = (down * pick(RIM, at)) >> 4, cx = pick(CX, at), lean = pick(ANGLE, (angle + 256) * 2);
  const int32_t way = WAY + turn_ + ((wave((int32_t)drift_[0] >> 16) * SWAY) >> 14), next = way + APART + ((wave((int32_t)drift_[1] >> 16) * SWING) >> 14);
  const int32_t ax = (wave(way + 16384) * lean) >> 14, ay = (wave(way) * lean) >> 14, bx = (wave(next + 16384) * lean) >> 14, by = (wave(next) * lean) >> 14;
  const int32_t oa = ((wave((int32_t)drift_[2] >> 16) * STRAY) >> 10) - rim, ob = ((wave((int32_t)drift_[3] >> 16) * STRAY) >> 10) + (rim >> 1);
  for (int32_t x = 0; x < W_; x++, o += 2) { const int32_t X = 2 * x - 63, c = (over * (X - cx) * (X - cx)) >> 4; lay[o] = ax * X + c, lay[o + 1] = bx * X - (c >> 1); }
  for (int32_t y = 0; y < H_; y++, o += 2) { const int32_t Y = 2 * y - 127, c = (down * (Y - CY) * (Y - CY)) >> 4; lay[o] = ay * Y + c + oa, lay[o + 1] = by * Y - (c >> 1) + ob; }
}

static void frosted(int32_t third) {  // the light behind each hole, at every fourth LED, and what each two of them make together
  const int32_t frost = (k_[1] - 256) * 2;
  const int32_t wide = pick(WIDE, frost), tall = pick(TALL, frost), rough = (pick(ROUGH, frost) * 5793) >> 8, plain = pick(PLAIN, frost), c0 = wave(STREAK + 16384), s0 = wave(STREAK);
  uint32_t row[WAVES];
  for (int32_t i = 0; i < WAVES; i++) {
    const int32_t p = (spotX[i] * wide) >> 8, q = (spotY[i] * tall) >> 8;
    turnX[i] = ((p * c0 - q * s0) >> 14) * STEP, turnY[i] = ((p * s0 + q * c0) >> 14) * STEP;
    row[i] = at_[i] - 8u * (uint32_t)turnX[i] - 16u * (uint32_t)turnY[i];
  }
  int32_t* o = fog;
  for (int32_t gy = 0; gy < ROWS; gy++) {
    uint32_t now[WAVES];
    for (int32_t i = 0; i < WAVES; i++) now[i] = row[i], row[i] += (uint32_t)turnY[i];
    for (int32_t gx = 0; gx < COLS; gx++, o += SEEN) {
      int32_t re[3], im[3];
      for (int32_t f = 0, i = 0; f < 3; f++) {
        int32_t c = 0, n = 0;
        for (const int32_t e = i + 8; i < e; i++) { const uint32_t a = now[i] >> 24; now[i] += (uint32_t)turnX[i], c += sine[(a + 64) & 255], n += sine[a]; }
        re[f] = ((c * rough) >> 16) + plain, im[f] = (n * rough) >> 16;
      }
      const int32_t a = re[0], b = im[0], c = re[1], d = im[1], e = (re[2] * third) >> 8, f = (im[2] * third) >> 8;
      o[0] = (a * a + b * b + c * c + d * d + e * e + f * f) >> 12;
      o[1] = (a * c + b * d) >> 12, o[2] = (b * c - a * d) >> 12;
      o[3] = (a * e + b * f) >> 12, o[4] = (b * e - a * f) >> 12;
      o[5] = (c * e + d * f) >> 12, o[6] = (d * e - c * f) >> 12;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t third = pick(WEAVE, k_[2] * 2);
  frosted(third);
  const bool still = size(k_[0] * 256 - slow_[0]) + size(k_[3] * 256 - slow_[3]) < 256;
  spread(k_[0], k_[3], 0);
  if (!still) spread(slow_[0] >> 8, slow_[3] >> 8, PAST);
  const int32_t inv = 6553600 / REACH, expo = (EXPO * 65536) / (65536 + ((third * third) >> 1)), flow = (int32_t)(flow_ >> 16), clear = 256 - (melt_ >> 6), pairs = third ? 3 : 1, seen = third ? SEEN : 3;
  const int32_t drawn[3] = {flow, -flow, -2 * flow};
  for (int32_t y = 0; y < H_; y++) {
    const int32_t ra = lay[2 * (W_ + y)], rb = lay[2 * (W_ + y) + 1], qa = lay[PAST + 2 * (W_ + y)], qb = lay[PAST + 2 * (W_ + y) + 1], t = y & 3;
    const int32_t* i = fog + (y >> 2) * COLS * SEEN;
    int32_t now[SEEN], step[SEEN];
    for (int32_t x = 0; x < W_; x++) {
      if (!(x & 3)) {  // the fog is known for every fourth LED and lies straight between them
        for (int32_t v = 0; v < seen; v++) {
          const int32_t a = i[v] * (4 - t) + i[COLS * SEEN + v] * t, b = i[SEEN + v] * (4 - t) + i[(COLS + 1) * SEEN + v] * t;
          now[v] = a * 4, step[v] = b - a;
        }
        i += SEEN;
      }
      int32_t one = now[0] >> 4, two = one;
      const int32_t da = lay[2 * x] + ra, db = lay[2 * x + 1] + rb, gap[3] = {da, db, db - da};
      for (int32_t p = 0; p < pairs; p++) {  // the first two, the first and the third, the second and the third
        const int32_t d = gap[p], e = ((size(d) >> 8) * inv) >> 16;
        if (e > 255) continue;
        int32_t h = (bell[e] * clear) >> 8;
        if (!still) {  // lines that race past the eye run together
          const int32_t ga = lay[PAST + 2 * x] + qa - da, gb = lay[PAST + 2 * x + 1] + qb - db;
          h = (h * clip((RACE - size(p == 0 ? ga : p == 1 ? gb : gb - ga)) >> 5, 0, 256)) >> 8;
        }
        const int32_t u = d + drawn[p], m = now[1 + 2 * p] >> 4, n = now[2 + 2 * p] >> 4, a = (u >> 8) & 255, b = ((u + (d >> 2)) >> 8) & 255;
        one += (((m * sine[(a + 64) & 255] - n * sine[a]) >> 14) * h) >> 7;
        two += (((m * sine[(b + 64) & 255] - n * sine[b]) >> 14) * h) >> 7;
      }
      const uint8_t *const a = ink[tone[clip((one * expo) >> 14, 0, 1023)]], *const b = ink[256 + tone[clip((two * expo) >> 14, 0, 1023)]];
      PFCanvas::setPixel(x, y, (uint8_t)least(255, a[0] + b[0]), (uint8_t)least(255, a[1] + b[1]), (uint8_t)least(255, a[2] + b[2]));
      for (int32_t v = 0; v < seen; v++) now[v] += step[v];
    }
  }
  PFCanvas::present();
}
}  // namespace CoherenceLength
