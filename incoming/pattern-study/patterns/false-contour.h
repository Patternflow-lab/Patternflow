// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: False Contour
// Author:  patternflow-lab
// Lineage: original, pattern round 815, sheet 817. A light made of halves,
//          quarters and eighths that are late for one another. From memory
// Twin:    incoming/pattern-study/patterns/false-contour.js (the JavaScript is the source of truth)
//
// The device's copy of False Contour, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. All of it is whole numbers. In a row the light is straight, so an LED
// is an addition and a look at a table for each of the four parts, and nothing
// is multiplied there. What is worked out for a row is where each part of the
// light was by then, from two beats that are kept. The table of what a part
// gives at every step, past black and past white as well, is made again only
// while K2 or K3 turns. All of it is static, 20 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FalseContour {
const char* NAME = "False Contour";
const char* const KNOB_LABELS[4] = {"Lag", "Slices", "Spill", "Rows"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t N = 6, PARTS = 4, BEATS = 512, STEPS = 1024;  // how many slices there are, into how many parts they come apart, for the finest three stay together, how much of the past is kept, 64 to a second, and how many steps there are from black to white
constexpr int32_t PULL = 1250, SPRING = 5, FORCE = 800, STIR = 131;  // the weight: how hard it is pulled down, how stiff the spring is beside that, how much it always has in it, and how hard it is rocked, 4096 to one
constexpr int32_t LEAN = 8600, WAVER = 4600, SLOW = 2900;  // which way the light hangs, how far that goes to either side, 65536 to a turn, and how slowly
constexpr int32_t SLIDE = 900;  // how far the light goes up and down as the weight bounces, 4096 to all of it
constexpr int32_t PX = 30, PY = 58, LONG = 124;  // the point it turns about, and how many LEDs there are from black to white
constexpr int32_t LAG = 9200, FAN = 1300, APART = -480, SLIP[2] = {1000, 500};  // how late a slice is for the one before, 256 to a beat, how much less it bends with K1 in the middle, 4096 to all, how far it is pushed from it with K1 up, 4096 to all from black to white, and how far all of them come up on the way to the middle and from there to the end
constexpr int32_t TWIST[2] = {13000, -17000}, ROLL = 27;  // how far a row 64 LEDs from that point is turned, with K4 down and with it up, 65536 to a turn, and how late the last row is for the first, 32 to as much of a beat as that, 256 to one
constexpr int32_t WHOLE = -8500;  // how far the light turns as a whole with K4 up, 65536 to a turn
constexpr int32_t SHOVE = 250, RISE = 600, FALL = 2200;  // how far taps push each part from the one before, 4096 to all from black to white, and how long it takes to and how soon that goes, 1024 to a second
constexpr int32_t SPILL = 4400, BRIM = 240, FALLS[2] = {220, 110};  // how far K3 turns the light up, 4096 to as much again, how many steps past its ends it stays white or black with K3 down, and within how many it is back at the other after that, at first and with K3 up
constexpr uint8_t INK[6][3] = {{4, 0, 3}, {50, 12, 32}, {110, 46, 72}, {132, 178, 206}, {186, 216, 234}, {252, 254, 255}};  // what a fifth more of the light each time looks like

float lagK = 0.0f, slicesK = 2.0f, spillK = 0.0f, rowsK = 0.06f;  // where the Lab opens them

static int32_t k_[4], set_, part_, left_, far_, held_;
static int32_t x_, y_, u_, v_, c_, n_;  // where the weight is, how fast it goes, 65536 to one, how long it has, and the last beat that is kept
static int16_t hc_[BEATS], hs_[BEATS], ho_[BEATS];  // at every beat, which way the light got brighter, 16384 to one, and how far up it was
static uint8_t t_[PARTS * STEPS], wide_[PARTS * 3 * STEPS], row_[W];
static int32_t was_, lag_, fan_, whole_, slip_, shove_, roll_, twist_, over_, brim_, falls_;
static uint32_t ink_[256];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static int32_t root(int32_t n) {
  int32_t r = 0;
  for (int32_t b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
static uint32_t tone(int32_t i) {
  const int32_t j = least(4, i / 51), f = i - j * 51;
  uint32_t all = 0;
  for (int32_t z = 0; z < 3; z++) all |= (uint32_t)(INK[j][z] + (INK[j + 1][z] - INK[j][z]) * f / 51) << (8 * z);
  return all;
}

static void beat() {  // the weight goes on, 64 times a second. It swings and bounces, and each feeds the other, so no two swings are alike
  c_ = (c_ + 1) & 0x3fffffff;
  const int32_t X = x_ >> 4, Y = y_ >> 4, r = most(1024, root(X * X + Y * Y)), d = r - 4096 + 4096 / SPRING, f = d * SPRING * PULL / r;  // 4096 to one, which is how long the spring is when it hangs still
  u_ += (((STIR * sine((int32_t)(((uint32_t)c_ * 62u) & 65535u))) >> 14) - ((X * f) >> 12)) >> 2, v_ += (PULL - ((Y * f) >> 12)) >> 2;
  const int32_t U = u_ >> 4, V = v_ >> 4;
  constexpr int32_t still = PULL * (2 * SPRING - 1) / (2 * SPRING);
  const int32_t has = ((U * U + V * V) >> 13) + ((((d * d) >> 13) * SPRING * PULL) >> 12) - ((Y * PULL) >> 12) + still, lack = clip(FORCE - has, -4096, 4096);  // what it lost it gets back
  u_ = clip(u_ + u_ * lack / (1 << 20), -131072, 131072), v_ = clip(v_ + v_ * lack / (1 << 20), -131072, 131072);
  x_ += u_ >> 6, y_ += v_ >> 6;
  const int32_t a = LEAN + ((WAVER * sine((int32_t)((((uint32_t)c_ * (uint32_t)SLOW) >> 8) & 65535u))) >> 14), ca = sine((a + 16384) & 65535), sa = sine(a & 65535), cx = X * 16384 / r, cy = Y * 16384 / r;
  n_ = (n_ + 1) & (BEATS - 1);
  hc_[n_] = (int16_t)((cx * ca + cy * sa) >> 14), hs_[n_] = (int16_t)((cy * ca - cx * sa) >> 14), ho_[n_] = (int16_t)(((r - 4096) * SLIDE) >> 12);
}

static void cut(int32_t slices) {  // how much light every part gives at every step from black to white
  const int32_t soft = most(1, over_ * 14400 / (4096 * LONG));  // one LED, 16 to a step
  memset(t_, 0, sizeof(t_));
  for (int32_t b = 0; b < N; b++) {
    int32_t k = most(1, b);
    while (k > 1 && slices <= k * 256) k--;  // one whose turn has not come does what the one before does
    const int32_t light = 255 * (64 - (32 >> b)) / 63 - 255 * (64 - (64 >> b)) / 63, h = 8192 >> k, g = b ? (h * clip(slices - k * 256, 0, 256)) >> 8 : 0, from = 2 * h - g, to = 2 * h + g;
    uint8_t* const o = t_ + least(b, PARTS - 1) * STEPS;
    for (int32_t i = 0; i < STEPS; i++) {  // on both sides of every place where that one comes on, a piece so wide turns over
      const int32_t p = i * 16 + 8, q = p & (4 * h - 1), low = p < from ? -65536 : -q, high = p >= 16384 - 4 * h + to ? 65536 : 4 * h - q;
      const int32_t d = q < from ? most(q - from, low) : q < 2 * h ? least(q - from, 2 * h - q) : q < to ? most(2 * h - q, q - to) : least(q - to, high);  // how far it is from the next edge
      o[i] = (uint8_t)(o[i] + ((light * clip(128 + d * 256 / soft, 0, 256) + 128) >> 8));
    }
  }
  for (int32_t i = 0; i < 3 * STEPS; i++) {  // and past both ends, where it falls back in a few steps and starts again
    const int32_t q = i - STEPS, out = (q < 0 ? -1 - q : q - STEPS) - brim_, m = most(0, out) % (falls_ + STEPS);
    int32_t at = q, lit = 256;
    if (q < 0 || q >= STEPS) {
      at = STEPS - 1;
      if (out < 0) at = q < 0 ? 0 : STEPS - 1;
      else if (m < falls_) lit = (falls_ - m) * 256 / falls_, lit = q < 0 ? 256 - lit : lit;
      else at = q < 0 ? STEPS - 1 - m + falls_ : m - falls_;
    }
    for (int32_t b = 0; b < PARTS; b++) wide_[b * 3 * STEPS + i] = (uint8_t)((t_[b * STEPS + at] * lit) >> 8);
  }
}

void setup() {
  k_[0] = 65536, k_[1] = 131072, k_[2] = k_[3] = 0;
  set_ = part_ = left_ = far_ = held_ = u_ = v_ = n_ = 0, was_ = -1;
  const uint32_t r = esp_random();
  c_ = (int32_t)(r & 65535u) * 64, x_ = 18000 + (int32_t)((r >> 16) & 16383u), y_ = 60000;
  for (int32_t i = 0; i < 256; i++) ink_[i] = tone(i);
  for (int32_t i = 1024 + (int32_t)((r >> 8) & 1023u); i > 0; i--) beat();  // it has swung for a while before anyone looks
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&lagK, &slicesK, &spillK, &rowsK};
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t w = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f);
    const int32_t to = i == 0 ? w + 65536 : i == 3 ? most(0, w - 3932) * 512 / 481 : w, d = to - k_[i];
    if (d) k_[i] = !set_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  if (input.btnPressed[1]) far_ += (4096 - far_) >> 1;
  far_ -= (far_ * t + (far_ ? FALL : 0)) / (t + FALL);
  held_ = least(far_, held_ + 4096 * t / RISE);
  const int32_t k1 = (k_[0] - 65536) >> 4, k2 = k_[1] >> 5, k3 = k_[2] >> 4, k = k_[3] >> 4, k4 = k + ((((k * (4096 - k)) >> 12) * (2048 - k)) >> 12);  // 4096 to all
  const int32_t sq = (k2 * k2) >> 12, up = 4096 - k3, fan = least(4096, k1 + 4096), less = most(0, 4096 - k3 * 8);
  lag_ = (LAG * ((fan * (2867 + ((fan * 1229) >> 12))) >> 12)) >> 12, shove_ = (SHOVE * held_ + APART * most(0, k1)) >> 12, fan_ = (FAN * ((fan * fan) >> 12)) >> 12, whole_ = (WHOLE * k4) >> 12, slip_ = (SLIP[0] * least(0, k1) + SLIP[1] * most(0, k1)) >> 12;
  twist_ = TWIST[0] + (((TWIST[1] - TWIST[0]) * k4) >> 12), roll_ = (mag(twist_) * ROLL) >> 5;
  over_ = 4096 + ((SPILL * ((k3 * (5734 - ((k3 * 1638) >> 12))) >> 12)) >> 12), brim_ = (((less * less) >> 12) * BRIM) >> 12, falls_ = FALLS[1] + ((((up * up) >> 12) * (FALLS[0] - FALLS[1])) >> 12);
  const int32_t is = k3 * 8192 + k2;
  if (is != was_) was_ = is, cut(256 + (((k2 + ((sq * sq) >> 12)) * 5) >> 5));  // the faster the finer the pieces are
  left_ += us * 64;
  while (left_ >= 1000000) left_ -= 1000000, beat();
  set_ = 1;
}

void draw() {  // every part where the light was when its turn came
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t now = n_ * 256 + left_ / 3907 - 256, by = 262144 / LONG * (over_ >> 2) / 1024;  // 1024 to a step, and over an LED 4096 times as much
  const int32_t over = over_;
  for (int32_t y = 0; y < H; y++) {
    const int32_t turn = ((y - PY) * (y - PY) * twist_) >> 12;
    memset(row_, 0, sizeof(row_));
    for (int32_t b = 0; b < PARTS; b++) {
      const int32_t a = whole_ + ((turn * (4096 - b * fan_)) >> 12), ca = sine((a + 16384) & 65535), sa = sine(a & 65535);
      const int32_t z = now - b * lag_ - ((roll_ * y) >> 7), i = (z >> 8) & (BEATS - 1), j = (i + 1) & (BEATS - 1), g = z & 255;
      const int32_t u = hc_[i] + (((hc_[j] - hc_[i]) * g) >> 8), v = hs_[i] + (((hs_[j] - hs_[i]) * g) >> 8), o = ho_[i] + (((ho_[j] - ho_[i]) * g) >> 8) + b * shove_ + slip_;
      const int32_t step = (((u * ca - v * sa) >> 14) * by) >> 12, down = (((v * ca + u * sa) >> 14) * by) >> 12;
      const uint8_t* const t = wide_ + (b * 3 + 1) * STEPS;
      int32_t f = STEPS * 100 + over * 103 + ((o * over) >> 4) + down * (y - PY) - step * PX;
      for (int32_t x = 0; x < W; x++, f += step) row_[x] = (uint8_t)(row_[x] + t[clip(f >> 10, -STEPS, 2 * STEPS - 1)]);
    }
    for (int32_t x = 0; x < W; x++) {
      const uint32_t v = ink_[row_[x]];
      PFCanvas::setPixel(x, y, (uint8_t)v, (uint8_t)(v >> 8), (uint8_t)(v >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace FalseContour
