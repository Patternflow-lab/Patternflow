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
// and what colour that is, and looks at its four neighbours in case it was left
// over from a road that is covered. A new road is laid five LEDs in eight milliseconds,
// or five in one when somebody asked for it, and the two it opens with all at once.
//
// Only the knobs are floats, and libm is never called. The road takes 16 KB,
// the tables 5 KB more, and nothing is allocated.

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
constexpr int32_t NEAR_ = 24, FAR_ = 99999;  // LEDs this close along the road belong together, and there is nothing past the edge of the panel
constexpr int32_t SLOW = 5, FAST = 40;  // how fast a road is laid, in LEDs every eight milliseconds
constexpr uint8_t LIGHT[120] = {  // black, nearly black, the colour it cools to and the same a little brighter, the colour it burns in and the same a little brighter, nearly white, and white
  0, 0, 0, 64, 0, 0, 180, 0, 0, 220, 0, 0, 236, 4, 0, 255, 14, 0, 255, 222, 200, 255, 255, 250,
  0, 0, 0, 0, 0, 70, 0, 16, 196, 0, 30, 230, 0, 44, 244, 0, 80, 255, 200, 230, 255, 250, 255, 255,
  0, 0, 0, 0, 4, 40, 0, 18, 96, 0, 26, 120, 255, 44, 0, 255, 70, 0, 255, 226, 190, 255, 252, 244,
  0, 0, 0, 70, 28, 0, 200, 92, 0, 226, 112, 0, 250, 140, 0, 255, 172, 0, 255, 240, 196, 255, 255, 246,
  0, 0, 0, 0, 22, 24, 0, 62, 66, 0, 80, 84, 255, 0, 92, 255, 36, 116, 255, 220, 226, 255, 250, 252,
};
constexpr int32_t AT[8] = {0, 16, 36, 116, 126, 178, 196, 239}, TOP_ = 239;  // where on the way up each of them is. Above TOP_ are the sixteen steps by which a piece comes on
constexpr int32_t WAVES[5] = {80, 140, 230, 450, 1100};  // 256 is one wave to the whole road
constexpr int32_t RISE = 8, STAY = 640;  // out of 1024, how long a piece takes to come on and to go out
constexpr int32_t PLAN[8] = {6, 38, 10, 18, 50, 30, 3, 99};  // which of the seven large folds of a plain road go against their turn. With any other choice a line can run right across the panel
constexpr int32_t TEETH[8] = {9, 57, 81, 97, 105, 25, 49, 65};  // and the same for a road with teeth. With other choices up to three times as much of the panel lies in crumbs
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float foldK = 0.0f, wavesK = 2.0f, tailK = 0.0f, lightK = 0.06f;  // where the Lab opens them

static uint16_t at[N_];  // how far along the road each LED is. The three bits above that are which road it belongs to
static uint32_t tint[256];
static int16_t sin_[1024];
static uint8_t tone[1024], show_[1024];
static int32_t k_[4], want[4];
static int32_t us = 0, t_ = 20000, a_ = 9000, b_ = 30000, kind = 1, share_ = 3, i_ = N_, x_ = 0, y_ = 0, way = 0, from = 0, ox = 0, oy = 0, side = 0, rate = SLOW, owed = 0, since = 0, tail = 999, lit = -1;
static int32_t sig[2];
static uint32_t luck[2];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline bool near(int32_t a, int32_t b) { return a - b < NEAR_ && b - a < NEAR_; }
static int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 65536 is a turn

static int32_t share() {  // how much of a toothed road is laid before the next one starts, in eighths. The more of it, the less of a plain one, from seven eighths to three
  return 3 + ((abs(k_[0]) * 3 + 128) >> 8);
}
static int32_t turns(int32_t of) {  // how many of the smallest folds take turns. The road turns the same way at all the others, and that cuts teeth into its edges: small ones after two, large ones after four, and none when all twelve take turns
  const int32_t k = k_[0];
  return !of || k < -160 ? 12 : k < -32 ? 4 : 2;
}
static int32_t folds(int32_t of) {  // twelve bits, the smallest fold first: which way each of them went
  const int32_t m = turns(of);
  const uint32_t r = luck[of];
  int32_t g = 0;
  for (int32_t b = 0; b < 12; b++) g |= ((b < m ? b & 1 : 0) ^ (int32_t)(r >> 31)) << b;
  return g ^ ((m < 12 ? TEETH[(r >> 4) & 7] ^ (m == 4 ? 15 : 0) : PLAN[(r >> 4) & 7]) << 5);
}
static void begin(int32_t of, bool again, int32_t fast) {  // a new strip, over whatever lies there
  if (again) luck[of] = esp_random();
  const uint32_t r = luck[of];
  const int32_t j = (int32_t)((r >> 12) & 3), c = turns(of) == 2 ? 4 : 0, a = (j & 1) * 8 + c, b = (j & 2) * 4 + c;  // so placed that the edge of the panel cuts no crumbs off it
  kind = of, sig[of] = folds(of), share_ = share(), i_ = x_ = y_ = since = 0, way = from = (int32_t)((r >> 20) & 3), rate = fast, side = (side + N_) & 65535;
  ox = (r >> 31 ? b : a) + (int32_t)((r >> 14) & 3) * 16, oy = (r >> 31 ? a : b) + (int32_t)((r >> 16) & 7) * 16;
}
static void walk(int32_t n) {  // one crease after another. An LED is the middle of what lies between two creases, and it is told how far along the road it is
  for (; n > 0 && i_ < N_; n--) {
    const int32_t x = x_ + (way & 1 ? 0 : 1 - way), y = y_ + (way & 1 ? 2 - way : 0), p = ((x_ + x + y_ + y - 1) >> 1) + ox, q = ((x_ + x - y_ - y - 1) >> 1) + oy, u = p & 63;
    at[((q - p + u) & 127) * W_ + u] = (uint16_t)(i_ | side), x_ = x, y_ = y;
    const int32_t j = (i_++ & (HALF_ - 1)) + 1;
    if (j == HALF_) way = (from + 2) & 3;  // the second strip lies the other way round, and that closes the road
    else { int32_t b = 0; while (!((j >> b) & 1)) b++; way = (way + (((j >> (b + 1)) ^ (sig[kind] >> b)) & 1 ? 1 : 3)) & 3; }
  }
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  us = x_ = y_ = way = from = ox = oy = side = owed = since = 0, t_ = 20000, a_ = 9000, b_ = 30000, kind = 1, share_ = 3, i_ = N_, rate = SLOW, tail = 999, lit = -1, first = true;
  luck[0] = esp_random(), luck[1] = esp_random(), sig[0] = sig[1] = 0;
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
  if (first) { first = false; for (int32_t i = 0; i < 4; i++) k_[i] = want[i]; begin(0, false, SLOW), walk(N_), begin(1, false, SLOW), walk(share_ << 10); }  // it opens with one of each lying there
  k_[0] = want[0];
  for (int32_t i = 1; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 6; k_[i] += e ? e : d > 0 ? 1 : d < 0 ? -1 : 0; }
  t_ = (t_ + ms * 9) & 65535, a_ = (a_ + ms * 3) & 65535, b_ = (b_ + ms * 5) & 65535, since += ms;
  const int32_t step = share() - share_, more = step ? step : folds(1) != sig[1] ? 1 : 0;
  if (input.btnPressed[0]) begin(kind ^ 1, true, FAST);
  else if (more && since > 250) begin(more > 0 ? 1 : 0, false, FAST);
  else if (i_ >= (kind ? share_ * 1024 : 11008 - share_ * 1280)) begin(kind ^ 1, true, SLOW);  // so there is always something left of the one before
  owed += ms * rate, walk(owed >> 3), owed &= 7;
}

static void light() {  // the colours from dark to white, and the steps by which a piece comes on, from its colour to white
  const int32_t l = lit >> 6 > 3 ? 3 : lit >> 6, f = clip((lit - l * 64 - 16) * 8, 0, 256);
  int32_t ink[24];
  for (int32_t o = 0; o < 24; o++) ink[o] = (LIGHT[l * 24 + o] * (256 - f) + LIGHT[l * 24 + 24 + o] * f) >> 8;
  for (int32_t v = 0, i = 0; v < 256; v++) {
    if (v <= TOP_) while (i < 6 && v > AT[i + 1]) i++;
    const bool on = v > TOP_;
    const int32_t a = on ? 9 : i * 3, b = on ? 21 : a + 3, h = on ? (v - TOP_) * (v - TOP_) : (v - AT[i]) * 256 / (AT[i + 1] - AT[i]);
    uint32_t c = 0;
    for (int32_t z = 2; z >= 0; z--) c = (c << 8) | (uint32_t)((ink[a + z] * (256 - h) + ink[b + z] * h) >> 8);
    tint[v] = c;
  }
}
static void fade() {  // what is left of the light at an LED, by how long ago it came past
  const int32_t k = tail, stay = STAY + ((k < 0 ? k * (STAY - 320) : k * (900 - STAY)) >> 8), g = k > 0 ? k : 0;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t x = clip(256 - (i - RISE) * 256 / stay, 0, 256), y = 256 - x, z = 256 - ((((y * y) >> 8) * y) >> 8);
    show_[i] = (uint8_t)(i < RISE ? TOP_ + 1 + i * 16 / RISE : ((x * 256 + (z - x) * (g >> 1)) * TOP_) >> 16);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t i = k_[1] >> 8 > 3 ? 3 : k_[1] >> 8, w = (WAVES[i] * (256 - k_[1] + i * 256) + WAVES[i + 1] * (k_[1] - i * 256)) >> 8, far = clip((w - 90) * 120, 5000, 50000), whole = w < 600 ? ~3 : w < 1600 ? ~1 : ~0;
  if (k_[3] != lit) lit = k_[3], light();
  if (k_[2] != tail) tail = k_[2], fade();
  for (int32_t j = 0; j < 1024; j++) {  // the light along a road, and along the next one half a wave later. 64 LEDs are one piece and change together, or fewer when there are many waves
    const int32_t u = (j & 511 & whole) << 7, a = t_ + ((j >> 9) << 15) - ((w * (u - 32768)) >> 8) + ((sine(2 * u + a_) * (far >> 6)) >> 8) + ((sine(5 * u - b_) * (far >> 8)) >> 8);
    tone[j] = show_[(a >> 6) & 1023];
  }
  const bool laying = i_ < N_;
  const uint16_t* p = at;
  for (int32_t y = 0; y < FRAME_H; y++) for (int32_t x = 0; x < W_; x++, p++) {
    const int32_t l = x > 0 ? p[-1] : FAR_, r = x < 63 ? p[1] : FAR_, u = y > 0 ? p[-W_] : -FAR_, d = y < 127 ? p[W_] : -FAR_;
    int32_t v = *p;
    const int32_t by = near(l, v) + near(r, v) + near(u, v) + near(d, v);
    if (by < 2) v = near(l, u) || near(l, d) ? l : near(r, u) || near(r, d) ? r : by ? v : x > 0 ? l : r;  // the road is covered before or behind this LED, so it goes with what lies round it
    const int32_t e = i_ - (v & (N_ - 1));
    int32_t o = tone[(v >> 4) & 1023];
    if (laying && (v & ~(N_ - 1)) == side && e >= 0 && e < 2 * TOP_ && (o > TOP_ || TOP_ - (e >> 1) > o)) o = TOP_ - (e >> 1);  // the road is white where it has just been laid
    const uint32_t c = tint[o];
    PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
  }
  PFCanvas::present();
}
}  // namespace TwelveFolds
