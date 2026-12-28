// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Twelve Folds
// Author:  patternflow-lab
// Lineage: original, pattern round 751; the paperfolding curves (C. Davis and D. Knuth, 1970, from memory), two of them end to end
// Twin:    incoming/pattern-study/patterns/twelve-folds.js (the JavaScript is the source of truth)
//
// The device's copy of Twelve Folds, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. An LED looks up how far along the road it is, how much light is there
// and what colour that is. A new road is laid five LEDs a millisecond, and the
// very first one all at once.
//
// Only the knobs are floats, and libm is never called. The road takes 16 KB,
// the tables 8 KB more, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TwelveFolds {
const char* NAME = "Twelve Folds";
const char* const KNOB_LABELS[4] = {"Fold", "Waves", "Tail", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, N_ = 8192, HALF_ = 4096;  // the LEDs, and the strip, which is as long as half of them and lies there twice
constexpr uint8_t LIGHT[90] = {  // black, two on the way up, the colour itself, nearly white, and white
  0, 0, 0, 30, 0, 0, 150, 0, 0, 255, 8, 0, 255, 214, 190, 255, 255, 250,
  0, 0, 0, 0, 0, 40, 0, 14, 170, 0, 70, 255, 186, 224, 255, 250, 255, 255,
  0, 0, 0, 34, 8, 0, 140, 40, 0, 255, 120, 0, 255, 232, 170, 255, 255, 244,
  0, 0, 0, 24, 0, 44, 104, 0, 160, 190, 30, 255, 240, 206, 255, 255, 252, 255,
  0, 0, 0, 20, 20, 24, 78, 80, 90, 160, 162, 172, 236, 238, 244, 255, 255, 255,
};
constexpr int32_t AT[6] = {0, 24, 92, 150, 186, 239}, TOP_ = 239;  // where on the way up each of them is. Above TOP_ are the sixteen steps by which a piece comes on
constexpr int32_t WAVES[5] = {130, 210, 310, 1300, 5600};  // 256 is one wave to the whole road
constexpr int32_t HOLD = 20000, RISE = 14, STAY = 640;  // the milliseconds between one folding and the next, and out of 1024 how long a piece takes to come on and to go out
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float foldK = 0.0f, wavesK = 2.0f, tailK = 0.0f, lightK = 0.06f;  // where the Lab opens them

static uint16_t at[N_];  // how far along the road each LED is. N_ is which of two roads it belongs to
static uint32_t tint[256];
static int16_t sin_[1024];
static uint8_t tone[512], show_[1024];
static int32_t k_[4], want[4];
static int32_t us = 0, t_ = 20000, a_ = 9000, b_ = 30000, wait_ = 0, sig = 0, i_ = N_, x_ = 0, y_ = 0, way = 0, from = 0, ox = 0, oy = 0, side = 0, tail = 999, lit = -1;
static uint32_t luck = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 65536 is a turn

static int32_t folds() {  // twelve bits, the smallest fold first: which way each of them went
  const int32_t k = k_[0], m = k < 0 ? (128 - k * 12) >> 8 : 0, c = k > 0 ? 12 - ((k * 10 + 128) >> 8) : 12, all = (int32_t)(luck >> 31);
  int32_t g = 0;
  for (int32_t b = 0; b < 12; b++) g |= ((b < m ? b & 1 : b >= c ? (b - c + 1) & 1 : 0) ^ all) << b;
  return g ^ (1 << (5 + ((luck >> 4) & 7) % 7)) ^ (1 << (5 + ((luck >> 8) & 7) % 7));  // two of the large ones go as they like
}
static void begin(bool again) {
  if (again) luck = esp_random();
  sig = folds(), i_ = x_ = y_ = wait_ = 0, way = from = (int32_t)((luck >> 12) & 3), ox = (int32_t)((luck >> 14) & 63), oy = (int32_t)((luck >> 20) & 127), side ^= N_;
}
static void walk(int32_t n) {  // one crease after another. An LED is the middle of what lies between two creases, and it is told how far along the road it is
  for (; n > 0 && i_ < N_; n--) {
    const int32_t x = x_ + (way & 1 ? 0 : 1 - way), y = y_ + (way & 1 ? 2 - way : 0), p = ((x_ + x + y_ + y - 1) >> 1) + ox, q = ((x_ + x - y_ - y - 1) >> 1) + oy, u = p & 63;
    at[((q - p + u) & 127) * W_ + u] = (uint16_t)(i_ | side), x_ = x, y_ = y;
    const int32_t j = (i_++ & (HALF_ - 1)) + 1;
    if (j == HALF_) way = (from + 2) & 3;  // the second strip lies the other way round, and that closes the road
    else { int32_t b = 0; while (!((j >> b) & 1)) b++; way = (way + (((j >> (b + 1)) ^ (sig >> b)) & 1 ? 1 : 3)) & 3; }
  }
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  us = wait_ = sig = x_ = y_ = way = from = ox = oy = side = 0, t_ = 20000, a_ = 9000, b_ = 30000, i_ = N_, tail = 999, lit = -1, first = true;
  luck = esp_random();
  memset(at, 0, sizeof(at));
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&foldK, &wavesK, &tailK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = us / 1000;
  us -= ms * 1000;
  if (first) { first = false; for (int32_t i = 0; i < 4; i++) k_[i] = want[i]; begin(false), walk(N_); }
  k_[0] = want[0];
  for (int32_t i = 1; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += e ? e : d > 0 ? 1 : d < 0 ? -1 : 0; }
  t_ = (t_ + ms * 9) & 65535, a_ = (a_ + ms * 3) & 65535, b_ = (b_ + ms * 5) & 65535, wait_ += ms;
  if (input.btnPressed[0] || wait_ > HOLD) begin(true);
  else if (wait_ > 250 && folds() != sig) begin(false);
  walk(ms * 5);
}

static void light() {  // the colours from dark to white, and the steps up out of the dark
  const int32_t l = lit >> 6 > 3 ? 3 : lit >> 6, f = clip((lit - l * 64 - 16) * 8, 0, 256);
  int32_t ink[18];
  for (int32_t o = 0; o < 18; o++) ink[o] = (LIGHT[l * 18 + o] * (256 - f) + LIGHT[l * 18 + 18 + o] * f) >> 8;
  for (int32_t v = 0, i = 0; v < 256; v++) {
    if (v <= TOP_) while (i < 4 && v > AT[i + 1]) i++;
    const int32_t h = v > TOP_ ? 256 : (v - AT[i]) * 256 / (AT[i + 1] - AT[i]), dim = v > TOP_ ? (v - TOP_) * (v - TOP_) : 256;
    uint32_t c = 0;
    for (int32_t z = 2; z >= 0; z--) c = (c << 8) | (uint32_t)((((ink[i * 3 + z] * (256 - h) + ink[i * 3 + 3 + z] * h) >> 8) * dim) >> 8);
    tint[v] = c;
  }
}
static void fade() {  // what is left of the light at an LED, by how long ago it came past
  const int32_t k = tail, stay = STAY + ((k < 0 ? k * (STAY - 40) : k * (1024 - RISE - STAY)) >> 8), g = k > 0 ? k : 0;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t x = clip(256 - (i - RISE) * 256 / stay, 0, 256), y = 256 - x, z = 256 - ((((y * y) >> 8) * y) >> 8);
    show_[i] = (uint8_t)(i < RISE ? TOP_ + 1 + i * 16 / RISE : ((x * 256 + (z - x) * g) * TOP_) >> 16);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t i = k_[1] >> 8 > 3 ? 3 : k_[1] >> 8, w = (WAVES[i] * (256 - k_[1] + i * 256) + WAVES[i + 1] * (k_[1] - i * 256)) >> 8, far = clip(w * 66, 9000, 50000), whole = w < 600 ? ~3 : w < 1600 ? ~1 : ~0;
  if (k_[3] != lit) lit = k_[3], light();
  if (k_[2] != tail) tail = k_[2], fade();
  for (int32_t j = 0; j < 512; j++) {  // the light along the road. 64 LEDs of it are one piece and change together, or fewer when there are many waves
    const int32_t u = (j & whole) << 7, a = t_ - ((w * (u - 32768)) >> 8) + ((sine(2 * u + a_) * (far >> 6)) >> 8) + ((sine(5 * u - b_) * (far >> 8)) >> 8);
    tone[j] = show_[(a >> 6) & 1023];
  }
  const bool laying = i_ < N_;
  const uint16_t* p = at;
  for (int32_t y = 0; y < FRAME_H; y++) for (int32_t x = 0; x < W_; x++) {
    const int32_t v = *p++, e = i_ - (v & (N_ - 1));
    int32_t o = tone[(v & (N_ - 1)) >> 4];
    if (laying && (v & N_) == side && e < 2 * TOP_ && (o > TOP_ || TOP_ - (e >> 1) > o)) o = TOP_ - (e >> 1);  // the road is white where it has just been laid
    const uint32_t c = tint[o];
    PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
  }
  PFCanvas::present();
}
}  // namespace TwelveFolds
