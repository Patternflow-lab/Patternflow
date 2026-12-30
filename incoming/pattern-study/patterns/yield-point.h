// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Yield Point
// Author:  patternflow-lab
// Lineage: original, pattern round 787, sheet 789. J. D. Eshelby worked out what a
//          spot that changes its shape does to the solid round it (1957). Glass
//          and foam under load give way one such spot at a time, and each can
//          set off the next. Kept here are the angle and how it falls off with
//          the distance. From memory
// Twin:    incoming/pattern-study/patterns/yield-point.js (the JavaScript is the source of truth)
//
// The device's copy of Yield Point, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. What one spot does to the places round it is worked out once, for 128
// by 128 places with a division each, when a knob moves and never otherwise.
// The twelve spots are laid over one another when one more gives way or a knob
// moves. In every other frame an LED is one multiplication and one look at the
// colors.
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace YieldPoint {
const char* NAME = "Yield Point";
const char* const KNOB_LABELS[4] = {"Stretch", "Far", "Arms", "Turn"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, ALL = W_ * H_, SLIPS = 12;  // the panel, and how many slips it remembers
constexpr uint8_t PULLED[5][3] = {{0, 0, 0}, {0, 4, 64}, {0, 44, 232}, {84, 164, 255}, {230, 242, 255}};
constexpr uint8_t PRESSED[5][3] = {{0, 0, 0}, {0, 26, 6}, {70, 138, 0}, {206, 238, 30}, {252, 255, 222}};  // from nothing to the most, five stops each
constexpr int32_t LOW_[4] = {-256, 0, 0, 15}, HIGH_[4] = {256, 512, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TO_[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // and as the knobs have them

float stretchK = 0.0f, farK = 2.0f, armsK = 0.0f, turnK = 0.06f;  // where the Lab opens them

static int16_t sin_[1025];
static uint8_t ink_[2048][3];
static int16_t* kernel_ = nullptr;  // what one slip does, for 128 by 128 places round it. The other half is the same turned over
static int16_t* sum_ = nullptr;     // all of them together, for every LED
static int32_t x_[SLIPS], y_[SLIPS], a_[SLIPS], k_[4], power_[1024];
static int32_t part_, wait_, more_, way_, on_, hit_, load_, stale_;
static uint32_t dice_, count_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static inline int32_t wave(int32_t a) {  // 16384 to one, 65536 to a turn
  const int32_t j = (a & 65535) >> 6;
  return sin_[j] + (((sin_[j + 1] - sin_[j]) * (a & 63)) >> 6);
}
static int32_t power(int32_t e) {  // two to the power e, 4096 to one either way
  const int32_t i = e >> 12, f = e & 4095, m = 4096 + ((f * (2840 + ((f * (921 + ((f * 335) >> 12))) >> 12))) >> 12);
  return i >= 0 ? m << i : m >> -i;
}

static void slip(bool big) {  // a first slip comes at the one of six places farthest from the last few, and the ones it sets off run on from it, a stride each
  const uint32_t h = dice_ = mix(dice_, 7 + count_++), g = mix(h, 9);
  int32_t best = -1, bx = 0, by = 0;
  if (big) {
    for (uint32_t i = 0; i < 6; i++) {
      const uint32_t t = mix(h, i + 1);
      const int32_t x = 5 + (int32_t)(((t & 4095) * 55) >> 12), y = 8 + (int32_t)(((t >> 20) * 113) >> 12);
      int32_t near = 1 << 20;
      for (int32_t j = 0; j < 6; j++) near = least(near, (x - x_[j]) * (x - x_[j]) + (((y - y_[j]) * (y - y_[j])) >> 1));
      if (near > best) best = near, bx = x, by = y;
    }
    on_ = by < 64 ? 1 : -1;
    if (g >> 30) way_ = -way_;
  } else {
    const int32_t far = 22 + (int32_t)(g & 15);
    by = clip(y_[0] + on_ * far, 3, 124), bx = x_[0] + on_ * (far >> 1) + (int32_t)((g >> 8) % 9) - 4;
    if (bx < 2 || bx > 61) bx = clip(x_[0] - on_ * 14, 4, 59);
  }
  for (int32_t i = SLIPS - 1; i; i--) x_[i] = x_[i - 1], y_[i] = y_[i - 1], a_[i] = big ? (a_[i - 1] * 108) >> 8 : a_[i - 1];
  x_[0] = bx, y_[0] = by, a_[0] = (int32_t)(big ? 400 + (g & 127) : 120 + (g & 63)) * way_;
  stale_ |= 1;
}

void setup() {
  if (!kernel_) kernel_ = (int16_t*)PFMem::alloc(16384 * sizeof(int16_t));
  if (!sum_) sum_ = (int16_t*)PFMem::alloc(ALL * sizeof(int16_t));
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  count_ = 0, part_ = 0, wait_ = 900, more_ = 0, way_ = 1, on_ = 1, hit_ = 0, load_ = 1400, stale_ = 3;
  for (int32_t i = 0; i < SLIPS; i++) x_[i] = y_[i] = a_[i] = 0;
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14;
    sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[1024 - i] = (int16_t)-v;
  }
  for (int32_t side = 0; side < 2; side++) {
    const uint8_t(*const list)[3] = side ? PRESSED : PULLED;
    for (int32_t i = 0; i < 1024; i++) {
      const int32_t u = least(1023, i * i * 1127 / (i * i + 106850)), j = u >> 8;
      for (int32_t z = 0; z < 3; z++) ink_[side * 1024 + i][z] = (uint8_t)(list[j][z] + (((list[j + 1][z] - list[j][z]) * (u & 255)) >> 8));
    }
  }
  dice_ = esp_random();
  for (int32_t i = 0; i < SLIPS; i++) slip(i % 3 == 0);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&stretchK, &farK, &armsK, &turnK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    const int32_t v = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (v != k_[i]) k_[i] = v, stale_ = 3;
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000, load_ += ms, wait_ -= ms;
  if (input.btnPressed[2]) wait_ = 0, more_ = 0;
  if (wait_ > 0) return;
  const bool first = !more_;
  slip(first);
  if (first) more_ = load_ < 900 ? 1 : 1 + (int32_t)(dice_ & 3), hit_ = load_ < 900 ? 0 : 320, load_ = 0;  // the longer it held, the harder it gives. Pressed again too soon it does neither, so it can not be made to flash
  wait_ = --more_ ? 110 + (int32_t)((dice_ >> 8) & 63) : 1000 + (int32_t)((dice_ >> 8) % 1700);
}

static void spread() {  // what one slip does to every place round it
  const int32_t e = 3246 - k_[2] * 4 + ((k_[0] * (k_[0] < 0 ? 2800 - k_[2] * 4 : 4096 - k_[2] * 6)) >> 8), wide = power(-e), along = power(e);  // half the log of how much farther it reaches along the grain than across
  const int32_t th = 11300 - (k_[3] - 15) * 11300 / 241, c = wave(th + 16384), q = wave(th);
  const int32_t near = 512 - k_[1], fall = 1300 - k_[2] * 3 + ((near * 2300) >> 9), pivot = 69000 + k_[2] * 150 - ((near * 15000) >> 9);  // half the power it falls off with, 4096 to one, and how far out it is one
  const int32_t blunt = most(wide, along) >> 4, core = 60 + ((blunt * blunt * 60) >> 16);
  const int32_t arms = k_[2] * 2, part = arms & 255;
  const int32_t two = arms < 256 ? 256 - part : 0, four = arms < 256 ? part : arms < 512 ? 256 - part : 0, six = arms < 256 ? 0 : arms < 512 ? part : 256;
  for (int32_t i = 0; i < 1024; i++) power_[i] = least(32767, power(((pivot - i * 128) * fall) >> 12));  // 32 to a doubling
  int16_t* out = kernel_;
  for (int32_t y = 0; y < 128; y++)
    for (int32_t x = -64; x < 64; x++) {
      const int32_t dx = x * 2 + 1, dy = y * 2 + 1, u = (((dx * c + dy * q) >> 12) * wide) >> 12, v = (((dy * c - dx * q) >> 12) * along) >> 12;  // eight to an LED
      const int32_t a = u * u, b = v * v, r = a + b + core, z = 31 - __builtin_clz((uint32_t)r);
      const int32_t m = z > 14 ? r >> (z - 14) : r << (14 - z), d = z > 14 ? (a - b) >> (z - 14) : (a - b) * (1 << (14 - z));
      const int32_t t = d * 4096 / m, t2 = (t * t) >> 12;  // the cosine of twice the angle, and from it that of four times and six times
      const int32_t g = (t * two + (t2 * 2 - 4096) * four + ((t * (t2 * 4 - 12288)) >> 12) * six) >> 8;
      *out++ = (int16_t)clip((g * power_[z * 32 + ((m - 16384) >> 9)]) >> 12, -32767, 32767);
    }
}

static void gather() {  // lays the slips over one another
  const int32_t weak = (k_[2] * 160) >> 8;  // the more wedges, the less the weak ones count, or there would be nothing but splinters
  int32_t row[W_];
  int16_t* out = sum_;
  for (int32_t j = 0; j < H_; j++) {
    memset(row, 0, sizeof(row));
    for (int32_t i = 0; i < SLIPS; i++) {
      const int32_t f = a_[i] - clip(a_[i], -weak, weak), d = j - y_[i];
      if (d >= 0) {
        const int16_t* p = kernel_ + d * 128 + 64 - x_[i];
        for (int32_t n = 0; n < W_; n++) row[n] += (f * *p++) >> 8;
      } else {
        const int16_t* p = kernel_ + (-1 - d) * 128 + 63 + x_[i];
        for (int32_t n = 0; n < W_; n++) row[n] += (f * *p--) >> 8;
      }
    }
    for (int32_t n = 0; n < W_; n++) *out++ = (int16_t)clip(row[n] >> 2, -32767, 32767);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!kernel_ || !sum_) return;
  if (stale_ & 2) spread();
  if (stale_) gather();
  stale_ = 0;
  const int32_t gain = 280 + ((least(load_, 3000) * 100) >> 11) + (most(0, hit_ - load_) >> 1);  // bright for a third of a second when it gives, and then more and more light until the next
  const int16_t* in = sum_;
  for (int32_t y = 0; y < H_; y++)
    for (int32_t x = 0; x < W_; x++) {
      const int32_t v = (*in++ * gain) >> 11;
      const uint8_t* const c = ink_[v < 0 ? 1024 + least(1023, -v) : least(1023, v)];
      PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
    }
  PFCanvas::present();
}
}  // namespace YieldPoint
