// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Limited Angle
// Author:  patternflow-lab
// Lineage: original, pattern round 778, sheet 780; back projection, the way the first body scanners put a picture together again out of its shadows (J. Radon, 1917; G. N. Ramachandran and A. V. Lakshminarayanan, 1971), stopped after a few directions, which is where its name comes from, a scan that cannot go all the way round; sheet 67, Radon Transform, draws the same sums as a diagram
// Twin:    incoming/pattern-study/patterns/limited-angle.js (the JavaScript is the source of truth)
//
// The device's copy of Limited Angle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No slab is looked up LED by LED. For each direction the four of them
// are sixteen corners of a line graph, and two running sums over 416 samples
// turn those into what every line has on it. A third one gives what lies round
// about. The echoes K3 brings in are the same corners written down again a
// little to the side, 144 in all, so they cost next to nothing. A direction is
// measured when the first LED asks for it, eleven at the opening and twenty
// five at the most. An LED adds one number to know how far it is through its
// strip and takes two samples, or three where two strips meet.
//
// Only the knobs are floats, and libm is never called. The samples are 21 KB
// and the rest of the statics are 7 KB.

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
const char* const KNOB_LABELS[4] = {"Span", "Ways", "Echo", "Grain"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, TICK = 16667;
constexpr int32_t HALF_ = 168, SAMP = 2 * HALF_, PAD = 40, ALL = SAMP + 2 * PAD, ONE = 1 << 20, HELD = 32, TOP = 6000;  // what is measured, two samples to an LED and 84 LEDs to either side of the middle, some more at both ends, one direction from the next, how many directions there is room for, and the most there can be of the light
constexpr int32_t SLAB[4][3] = {{96, 5, 96}, {70, 3, 130}, {44, 12, 60}, {15, 15, -120}};  // how long and how wide each is, in LEDs, and how dense, 64 for one, less than none for the block that takes light away
constexpr int32_t TURN[4] = {347, -426, 282, 177}, WANDER[4] = {125, 157, 190, 223}, CLIMB[4] = {98, 122, 147, 171}, ACROSS = 22, UP_ = 34, SCAN = 59, AXIS = 46;  // how fast each turns and goes about, how far, how fast the directions turn and how fast the strips do, 4294967296 to a turn and for a millionth of a second
constexpr int32_t SPAN[4] = {0, 30000, 56000, 90000}, WAYS[4] = {2200, 4096, 7500, 13000}, MOST = 22;  // K1's, how far the directions turn over the panel, 65536 to a turn, K2's, how far it is from one to the next, and the most directions there can be over the panel
constexpr int32_t ECHO_[4] = {-200, 200, -130, 130};  // how much of a sum is laid back beside its own line, on the first, second, third and fourth line to either side of it, of 256; together it is none
constexpr int32_t ROUND_[5] = {39, 38, 36, 24, 9}, FULL_[5] = {-220, 150, 256, 640, 1240}, LESS[5] = {-520, -60, 110, 540, 1230};  // K4's, how many samples to either side are round about, how much of what is measured is kept, and how much of what is round about is taken away, of 256
constexpr int32_t INK[15] = {0, 0, 0, 18, 20, 30, 96, 100, 112, 232, 230, 224, 255, 255, 250};  // from none to the most, dark blue, a cold grey, a warm white
constexpr int32_t LOW_[4] = {-256, 256, 0, -256}, HIGH_[4] = {512, 1024, 768, 256}, FAST[4] = {5, 4, 4, 4}, LAG = 80, RUSH = 190;  // the ends of the four knobs, 256 to one, how fast each follows the hand, how far one can lie behind it before the light goes down, and by how much, of 256

float spanK = 0.0f, waysK = 2.0f, echoK = 0.0f, grainK = 0.06f;  // where the Lab opens them

static int16_t seen[HELD * SAMP];
static int32_t sine[256], dose[ALL + 3], sum[ALL + 1], which[HELD], cos_[HELD], sin_[HELD], k_[4];
static uint32_t turn_[4], wander_[4], climb_[4], scan_, axis_, seed_ = 0;
static uint8_t ink[512][3];
static int32_t whip_ = 0, rush_ = 0, tick_ = 0;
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
  memset(k_, 0, sizeof k_);
  whip_ = 0, rush_ = 0, tick_ = 0, first = true;
  seed_ = esp_random();
  for (int32_t b = 0; b < 4; b++) turn_[b] = dice() << 16, wander_[b] = dice() << 16, climb_[b] = dice() << 16;
  scan_ = dice() << 16, axis_ = dice() << 16;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&spanK, &waysK, &echoK, &grainK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  first = false;
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (input.btnPressed[0]) whip_ = least(65536, whip_ + 32768);  // half a turn to go
  tick_ += us;
  while (tick_ >= TICK) {
    tick_ -= TICK;
    int32_t far = 0;
    for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; far = most(far, size(d)), k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST[i], FAST[i]); }
    const int32_t dim = clip((far - LAG) * 64, 0, 16384) - rush_;  // it dims at once and comes back slowly
    rush_ += dim > 0 ? (dim >> 3) + 1 : dim >> 5;
    if (whip_) {
      const int32_t d = least(most(56, 160 - k_[2] * 2 - ((size(k_[3]) * 7) >> 4) - (most(0, -k_[0]) >> 1)), (whip_ >> 5) + 1);
      whip_ = most(0, whip_ - d), axis_ += (uint32_t)(d * 32768);
      for (int32_t b = 0; b < 4; b++) turn_[b] += (uint32_t)((TURN[b] < 0 ? -d : d) * 65536);
    }
  }
  for (int32_t b = 0; b < 4; b++) turn_[b] += (uint32_t)(TURN[b] * us), wander_[b] += (uint32_t)(WANDER[b] * us), climb_[b] += (uint32_t)(CLIMB[b] * us);
  scan_ += (uint32_t)(SCAN * us), axis_ += (uint32_t)(AXIS * us);
}

// What there is of the slabs along every line that runs in one direction, and the same with less of what lies round about
static void measure(int32_t c, int32_t n, int32_t th, int32_t grain, int16_t* to) {
  memset(dose, 0, sizeof dose);
  const int32_t apart = 1200 + ((k_[2] * 25) >> 3), far = k_[2] ? 4 : 0, loud = least(256, k_[2]);  // 256 to an LED from one echo to the next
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
    for (int32_t e = -far; e <= far; e++) {
      const int32_t m = mid + e * apart, z = e ? (((by * ECHO_[size(e) - 1]) >> 8) * loud) >> 8 : by;
      edge(m - o1 - o2, z), edge(m - o1 + o2, -z), edge(m + o1 - o2, -z), edge(m + o1 + o2, z);
    }
  }
  for (int32_t j = 0; j < ALL; j++) rise += dose[j], v += rise, dose[j] = v >> 4, all += v >> 4, sum[j + 1] = all;
  // round about is wide to begin with and a few samples in the end, and less of it is left in on the way there
  const int32_t u = (grain + 256) * 2, near = pick(ROUND_, u), full = pick(FULL_, u), less = pick(LESS, u), part = 32768 / (2 * near + 1);
  for (int32_t j = 0, p = PAD; j < SAMP; j++, p++) to[j] = (int16_t)clip((dose[p] * full - ((((sum[p + near + 1] - sum[p - near]) >> 3) * part) >> 12) * less) >> 8, -TOP, TOP);
}

static int32_t scanAt, stepBy;
static int32_t ask(int32_t v) {  // the row of samples for direction v, measured when it is first asked for
  const int32_t j = v & (HELD - 1);
  if (which[j] != v) {
    const int32_t th = scanAt + v * stepBy;
    which[j] = v, cos_[j] = wave(th + 16384), sin_[j] = wave(th);
    measure(cos_[j], sin_[j], th, k_[3] - ((k_[3] * least(k_[2] * 4, 256)) >> 9), seen + j * SAMP);
  }
  return j;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t axis = high(axis_), cb = wave(axis + 16384), sb = wave(axis);
  const int32_t len = (W_ * size(cb) + H_ * size(sb)) >> 14, span = pick(SPAN, k_[0] + 256), step = most(pick(WAYS, k_[1] - 256), span / MOST), nv = span * 512 / step;
  const int32_t dx = cb * nv / (len * 8), dy = sb * nv / (len * 8), soft = most(most(size(dx), size(dy)), most((256 - (k_[1] - 256) * 2) * 4096, 4096));  // from one LED to the next across the strips, and how wide the seam between two of them is
  const int32_t light = 256 - ((rush_ * RUSH) >> 14);
  scanAt = high(scan_), stepBy = step;
  for (int32_t j = 0; j < HELD; j++) which[j] = -1000000;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t Y = 2 * y - 127;
    int32_t E = (Y * dy - 63 * dx) >> 1, last = -1000000, ua = 0, ub = 0, uc = 0, ca = 0, cc = 0, cd = 0;
    const int16_t *a = seen, *b = seen, *c = seen;
    const auto at = [&](int32_t j) { return ((-63 * cos_[j] + Y * sin_[j]) >> 1) + HALF_ * 8192 + 4096; };
    for (int32_t x = 0; x < W_; x++, E += dx) {
      const int32_t v = (E + (ONE >> 1)) >> 20;
      if (v != last) {
        last = v;
        const int32_t i = ask(v), j = ask(v - 1), m = ask(v + 1);
        a = seen + i * SAMP, b = seen + j * SAMP, c = seen + m * SAMP, ca = cos_[i], cc = cos_[j], cd = cos_[m], ua = at(i), ub = at(j), uc = at(m);
      }
      const int32_t g = E - v * ONE;
      int32_t z = a[(ua + x * ca) >> 13];
      if (2 * g >= soft) z += c[(uc + x * cd) >> 13];
      else if (2 * g <= -soft) z += b[(ub + x * cc) >> 13];
      else {
        const int32_t w = 128 + (g >> 4) * 256 / (soft >> 4);
        z += (b[(ub + x * cc) >> 13] * (256 - w) + c[(uc + x * cd) >> 13] * w) >> 8;
      }
      const uint8_t* const i = ink[clip((z * light) >> 12, 0, 511)];
      PFCanvas::setPixel(x, y, i[0], i[1], i[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace LimitedAngle
