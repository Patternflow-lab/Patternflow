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
// Only the knobs are floats, and libm is never called. The statics are 29 KB.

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

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, WAVES = 24, COLS = 17, ROWS = 33, SEEN = 7, SPAN = 194, PAST = 1164;  // the last two are how many places one pair of lights has in the table of ways, the columns and then the rows, and where the ways of a moment ago begin in it
constexpr int32_t ANGLE[5] = {1000, 2300, 3900, 5400, 6700}, WIDE[7] = {22, 185, 230, 322, 414, 495, 610}, TALL[7] = {10, 80, 100, 198, 297, 410, 540}, ROUGH[7] = {80, 240, 256, 256, 256, 256, 256}, PLAIN[7] = {4600, 2700, 2300, 2150, 2000, 1900, 1700}, WEAVE[3] = {0, 160, 256};  // K1's, how far a wave moves on for half an LED, 65536 to a wave, K2's, how large the lit part of each hole is, the one way and the other, how much of the light the glass scatters and how much goes straight on, and K3's, how bright the third hole is, of 256
constexpr int32_t DOWN_[5] = {560, 260, 0, 280, 540}, OVER[5] = {-560, -260, 0, 280, 540}, RIM[5] = {0, 0, 0, 5000, 7000}, CX[5] = {10, 0, -30, -50, -50};  // K4's, how much farther one light goes than the other for a half LED squared, down the panel and across it, how far out from the middle of the rings the two are equally long, and where that middle is, in half LEDs from that of the panel
constexpr int32_t REACH = 1800, STREAK = 3100, STEP = 16270, WAY = 11500, APART = 13000, SWAY = 1500, SWING = 1200, STRAY = 12288, KNOCK = 23000, CY = 40, EXPO = 300;  // after how many 256ths of a wave the lines are down to a third, how the grain lies, how fine it is, how the lines lie, how far those of the third light lie from them, how far each of the two sways, 65536 to a turn, how far the seam goes to and fro, how far a tap turns the lines, how high up the middle of the rings is, and how long the picture is exposed
constexpr int32_t FLOW = 2100, DRIFT[4] = {150, 211, 97, 173};  // how fast the lines run through the seam and how fast each of the four sways, 4294967296 to a turn and for a millionth of a second
constexpr int32_t ONE[27] = {0, 0, 0, 10, 2, 0, 33, 9, 0, 69, 23, 0, 112, 43, 0, 163, 69, 0, 212, 96, 0, 236, 118, 18, 236, 122, 26};  // the one lamp, from nothing to all of it
constexpr int32_t TWO[27] = {0, 0, 0, 0, 2, 10, 0, 10, 33, 0, 25, 69, 0, 47, 112, 0, 74, 163, 0, 104, 208, 14, 132, 229, 19, 133, 229};  // and the other, whose waves are four fifths as long
constexpr int32_t LOW_[4] = {-256, 256, 0, -256}, HIGH_[4] = {256, 1024, 256, 256}, FAST[4] = {6, 6, 4, 4}, LAG = 40, RACE = 17000;  // the ends of the four knobs, 256 to one, how fast each follows the hand, how far one can lie behind it before the lines fade, and how far a line can run in a moment before it does

float angleK = 0.0f, frostK = 2.0f, thirdK = 0.0f, roundK = 0.06f;  // where the Lab opens them

static int32_t sine[256], both[256], bell[256], k_[4], slow_[4], spotX[WAVES], spotY[WAVES], turnX[WAVES], turnY[WAVES], pace_[WAVES], now_[SEEN * COLS], on_[SEEN * COLS], lay[PAST + 3 * SPAN];
static int16_t swing[320], fog[ROWS * SEEN * COLS];
static uint32_t at_[WAVES], drift_[4], flow_, ink[2][1024];
static int32_t tick_ = 0, turn_ = 0, melt_ = 0;
static bool first = true, knocked = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sign(int32_t a) { return a > 0 ? 1 : a < 0 ? -1 : 0; }
static inline int32_t lit(int32_t v) { v >>= 15; return (uint32_t)v < 1024u ? v : v < 0 ? 0 : 1023; }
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
  for (int32_t i = 0; i < 320; i++) swing[i] = (int16_t)(sine[i & 255] >> 3);  // the same an eighth as large, and a quarter of a turn longer for the cosine
  for (int32_t i = 0; i < 256; i++) both[i] = swing[i + 64] * 65536 + swing[i];  // and the two of them side by side, to be added up at once
  for (int32_t i = 0; i < 1024; i++) {  // a lamp gets brighter in three steps, and its red, green and blue lie side by side in one number
    const int32_t v = (least(i, 120) * 160 / 3 + 89 * ease(i, 90, 150) + 77 * ease(i, 300, 390) + 64 * ease(i, 480, 1000)) >> 8, f = v & 31;
    uint32_t one = 0, two = 0;
    for (int32_t j = (v >> 5) * 3, z = 0; z < 3; z++, j++) one = one * 1024 + (uint32_t)((ONE[j] * (32 - f) + ONE[j + 3] * f) >> 5), two = two * 1024 + (uint32_t)((TWO[j] * (32 - f) + TWO[j + 3] * f) >> 5);
    ink[0][i] = one, ink[1][i] = two;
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
    const int32_t to = knocked ? 16384 : clip((behind - LAG) * 160, 0, 15000);
    melt_ += clip(to - melt_, -260, 560);
    if (knocked && melt_ >= 16384) knocked = false, turn_ = (turn_ + KNOCK) & 65535;
  }
  for (int32_t i = 0; i < WAVES; i++) at_[i] += (uint32_t)(pace_[i] * us);
  for (int32_t i = 0; i < 4; i++) drift_[i] += (uint32_t)(DRIFT[i] * us);
  flow_ += (uint32_t)(FLOW * us);
}

static void spread(int32_t angle, int32_t bend, int32_t* o) {  // how far apart the ways of the first two lights are, of the first and the third and of the second and the third, as a part for each column and a part for each row
  const int32_t at = (bend + 256) * 2, down = pick(DOWN_, at), over = pick(OVER, at), rim = (down * pick(RIM, at)) >> 4, cx = pick(CX, at), lean = pick(ANGLE, (angle + 256) * 2);
  const int32_t way = WAY + turn_ + ((wave((int32_t)drift_[0] >> 16) * SWAY) >> 14), next = way + APART + ((wave((int32_t)drift_[1] >> 16) * SWING) >> 14);
  const int32_t ax = (wave(way + 16384) * lean) >> 14, ay = (wave(way) * lean) >> 14, bx = (wave(next + 16384) * lean) >> 14, by = (wave(next) * lean) >> 14;
  const int32_t oa = ((wave((int32_t)drift_[2] >> 16) * STRAY) >> 10) - rim, ob = ((wave((int32_t)drift_[3] >> 16) * STRAY) >> 10) + (rim >> 1);
  for (int32_t i = 0; i < SPAN; i++, o++) {
    const bool x = i <= W_;
    const int32_t u = x ? 2 * i - 63 : 2 * (i - W_ - 1) - 127, v = u - (x ? cx : CY), c = ((x ? over : down) * v * v) >> 4;
    const int32_t a = x ? ax * u + c : ay * u + c + oa, b = x ? bx * u - (c >> 1) : by * u - (c >> 1) + ob;
    o[0] = a, o[SPAN] = b, o[2 * SPAN] = b - a;
  }
}

static inline void grain(int32_t i, uint32_t* now, int32_t rough, int32_t plain, int32_t& re, int32_t& im) {  // the light behind one hole, and on to the next place for it
  int32_t c = 0;
  for (const int32_t e = i + 8; i < e; i++) { const uint32_t a = now[i]; now[i] = a + (uint32_t)turnX[i], c += both[a >> 24]; }
  const int32_t n = (int16_t)c;
  re = ((((c - n) >> 16) * rough) >> 13) + plain, im = (n * rough) >> 13;
}

static inline int32_t clear(const int32_t* c, const int32_t* r, int32_t gain, bool still) {  // how clear the lines of a pair are in this place, of 2400
  const int32_t d = *c + *r, e = ((size(d) >> 8) * (6553600 / REACH)) >> 16, h = e > 255 ? 0 : (bell[e] * gain) >> 5;
  return still ? h : (h * clip((RACE - size(c[PAST] + r[PAST] - d)) >> 5, 0, 256)) >> 8;  // lines that race past the eye run together
}

static void frosted(int32_t third, bool still) {  // the light behind each hole, at every fourth LED, and what each two of them make together there
  const int32_t frost = (k_[1] - 256) * 2, waves = third ? WAVES : 16;
  const int32_t wide = pick(WIDE, frost), tall = pick(TALL, frost), rough = (pick(ROUGH, frost) * 5793) >> 8, plain = pick(PLAIN, frost), c0 = wave(STREAK + 16384), s0 = wave(STREAK);
  const int32_t expo = (EXPO * 65536) / (65536 + ((third * third) >> 1)), gain = (expo * (256 - (melt_ >> 6))) >> 8;
  uint32_t row[WAVES], now[WAVES];
  for (int32_t i = 0; i < WAVES; i++) {
    const int32_t p = (spotX[i] * wide) >> 8, q = (spotY[i] * tall) >> 8;
    turnX[i] = ((p * c0 - q * s0) >> 14) * STEP, turnY[i] = ((p * s0 + q * c0) >> 14) * STEP;
    row[i] = at_[i] - 8u * (uint32_t)turnX[i] - 16u * (uint32_t)turnY[i];
  }
  for (int32_t gy = 0; gy < ROWS; gy++) {
    for (int32_t i = 0; i < waves; i++) now[i] = row[i], row[i] += (uint32_t)turnY[i];
    int16_t* o = fog + gy * SEEN * COLS;
    const int32_t *l = lay, *const r = lay + W_ + 1 + 4 * gy;
    for (int32_t gx = 0; gx < COLS; gx++, o++, l += 4) {
      int32_t a, b, c, d, e = 0, f = 0, h = clear(l, r, gain, still);
      grain(0, now, rough, plain, a, b), grain(8, now, rough, plain, c, d);
      o[COLS] = (int16_t)((((a * c + b * d) >> 12) * h) >> 14), o[2 * COLS] = (int16_t)((((b * c - a * d) >> 12) * h) >> 14);
      if (third) {
        grain(16, now, rough, plain, e, f), e = (e * third) >> 8, f = (f * third) >> 8;
        h = clear(l + SPAN, r + SPAN, gain, still);
        o[3 * COLS] = (int16_t)((((a * e + b * f) >> 12) * h) >> 14), o[4 * COLS] = (int16_t)((((b * e - a * f) >> 12) * h) >> 14);
        h = clear(l + 2 * SPAN, r + 2 * SPAN, gain, still);
        o[5 * COLS] = (int16_t)((((c * e + d * f) >> 12) * h) >> 14), o[6 * COLS] = (int16_t)((((d * e - c * f) >> 12) * h) >> 14);
      }
      o[0] = (int16_t)((((a * a + b * b + c * c + d * d + e * e + f * f) >> 12) * expo) >> 12);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t third = pick(WEAVE, k_[2] * 2);
  const bool still = size(k_[0] * 256 - slow_[0]) + size(k_[3] * 256 - slow_[3]) < 256;
  const int32_t pairs = third ? 3 : 1;
  spread(k_[0], k_[3], lay);
  if (!still) spread(slow_[0] >> 8, slow_[3] >> 8, lay + PAST);
  for (int32_t i = 0; i < pairs * SPAN; i++) lay[3 * SPAN + i] = (lay[i] * 5) >> 2;  // the same ways for the blue lamp
  frosted(third, still);
  const int32_t flow = (int32_t)(flow_ >> 16), seen = (third ? SEEN : 3) * COLS;
  int32_t one[W_], two[W_];
  for (int32_t y = 0; y < H_; y++) {  // all this is known for every fourth LED, and lies straight between them
    const int16_t* const g = fog + (y >> 2) * SEEN * COLS;
    if (y & 3) for (int32_t i = 0; i < seen; i++) now_[i] += on_[i];
    else for (int32_t i = 0; i < seen; i++) now_[i] = g[i] * 4, on_[i] = g[SEEN * COLS + i] - g[i];
    for (int32_t x = 0, i = 0; x < W_; x += 4, i++) {
      const int32_t a = now_[i] * 2048, b = (now_[i + 1] - now_[i]) * 512;
      for (int32_t j = 0, v = a; j < 4; j++, v += b) one[x + j] = two[x + j] = v;
    }
    for (int32_t p = 0; p < pairs; p++) {  // the first two lights, the first and the third, the second and the third
      const int32_t *const l = lay + p * SPAN, *const k = l + 3 * SPAN, *q = now_ + (1 + 2 * p) * COLS, run = p == 0 ? flow : p == 1 ? -flow : -2 * flow, row = l[W_ + 1 + y] + run, blue = k[W_ + 1 + y] + run;
      for (int32_t x = 0; x < W_; x += 4, q++) {
        int32_t m = q[0], n = q[COLS];
        const int32_t mo = (q[1] - m) >> 2, no = (q[COLS + 1] - n) >> 2;
        if (!(m | n | mo | no)) continue;
        for (int32_t j = x; j < x + 4; j++, m += mo, n += no) {
          const int16_t *const a = swing + (((l[j] + row) >> 8) & 255), *const b = swing + (((k[j] + blue) >> 8) & 255);
          one[j] += m * a[64] - n * a[0], two[j] += m * b[64] - n * b[0];
        }
      }
    }
    for (int32_t x = 0; x < W_; x++) {
      const uint32_t c = ink[0][lit(one[x])] + ink[1][lit(two[x])];
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 20), (uint8_t)(c >> 10), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace CoherenceLength
