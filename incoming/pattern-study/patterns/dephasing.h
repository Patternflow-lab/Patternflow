// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dephasing
// Author:  patternflow-lab
// Lineage: original, pattern round 753; phases that spread and come back together, as spins do in an echo (E. Hahn, 1950, from memory), with the delays dealt out by the R2 sequence (M. Roberts, 2018, from memory) so no two neighbours are ever close
// Twin:    incoming/pattern-study/patterns/dephasing.js (the JavaScript is the source of truth)
//
// The device's copy of Dephasing, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every LED asks the sine table three times and the light once, and
// nothing is kept from frame to frame. Turning K3 deals the pieces again and
// turning K4 builds the light again.
//
// Only the knobs are floats, and libm is never called. The light takes 4 KB,
// the sines 2 KB and the pieces 2 KB, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Dephasing {
const char* NAME = "Dephasing";
const char* const KNOB_LABELS[4] = {"Drift", "Folds", "Cut", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr uint8_t LIGHT[5][30] = {  // two folds, one after the other. Each is the colour of its tail, three on the way up and the crest
  {0, 10, 30, 0, 56, 90, 0, 140, 124, 120, 226, 176, 246, 255, 240, 24, 0, 40, 96, 0, 84, 206, 10, 90, 255, 120, 130, 255, 242, 234},
  {0, 4, 50, 0, 30, 160, 0, 110, 240, 100, 210, 255, 244, 254, 255, 0, 8, 30, 0, 50, 84, 0, 140, 100, 170, 230, 30, 255, 255, 214},
  {30, 0, 4, 110, 0, 10, 220, 0, 10, 255, 60, 40, 255, 226, 214, 12, 12, 18, 60, 60, 72, 140, 140, 150, 220, 220, 220, 255, 255, 250},
  {26, 4, 0, 100, 20, 0, 206, 70, 10, 255, 160, 90, 255, 244, 224, 14, 0, 40, 60, 0, 130, 130, 40, 220, 206, 150, 255, 250, 244, 255},
  {8, 8, 14, 44, 44, 56, 120, 120, 132, 210, 210, 214, 255, 255, 250, 8, 8, 14, 44, 44, 56, 120, 120, 132, 210, 210, 214, 255, 255, 250},
};
constexpr int32_t SIZE[5] = {1, 2, 1, 2, 3}, ACROSS[5] = {49472, 49472, 40503, 16064, 49472}, DOWN[5] = {37345, 37345, 25033, 37345, 37345}, SLIP[5] = {256, 230, 256, 230, 176}, KIND[8] = {1, 0, 3, 2, 4, 0, 3, 2};  // five weaves: how many LEDs a piece is across, how much later the next one over and the next one down are, how much of that they keep, since a big piece far out of step hides the fold, and which weave comes after which
constexpr int32_t WIDE[7] = {1, 1, 1, 1, 3, 8, 99}, TALL[7] = {99, 8, 3, 1, 1, 1, 1};  // the seven ways to cut
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float driftK = 0.0f, foldsK = 2.0f, cutK = 0.0f, lightK = 0.06f;  // where the Lab opens them

static uint32_t tint[1024];
static int16_t sin_[1024], far_[256];
static uint16_t gx[5][W_], gy[5][H_];
static int32_t k_[4];
static uint32_t ms = 6800;
static int32_t acc = 0, cut_ = -1, lit = -1, kind = 0, hush = 9999, from = 256;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static inline int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 65536 is a turn
static inline int32_t turn(uint32_t rate) { return (int32_t)((ms * rate) >> 8); }  // it comes round without a seam

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t i = 0; i < 256; i++) far_[i] = (int16_t)ease(clip((i < 128 ? i - 40 : 215 - i) * 4, 0, 256));  // out of step for the middle of its time, and in step at both ends
  ms = 6800, acc = kind = 0, cut_ = lit = -1, hush = 9999, from = 256, first = true;
}

static int32_t still() { return hush < 400 ? from - ((from * ease(hush * 256 / 400)) >> 8) : hush < 1000 ? 0 : ease(clip((hush - 1000) * 256 / 3000, 0, 256)); }  // how much of the delay a tap leaves them, out of 256
void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&driftK, &foldsK, &cutK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000, was = hush;
  acc -= d * 1000, ms += (uint32_t)d;
  if (input.btnPressed[0] && hush > 900) from = still(), hush = 0;
  else hush = clip(hush + d, 0, 9999);
  if (was < 500 && hush >= 500) kind = (kind + 1) & 7;  // nobody sees it: they are all in step
}

static void cut(int32_t c) {  // which piece each LED is in, and how late that piece is
  for (int32_t k = 0; k < 5; k++) {
    for (int32_t x = 0; x < W_; x++) gx[k][x] = (uint16_t)((x / (SIZE[k] * WIDE[c])) * ACROSS[k]);
    for (int32_t y = 0; y < H_; y++) gy[k][y] = (uint16_t)((y / (SIZE[k] * TALL[c])) * DOWN[k]);
  }
}
static void light() {  // a crest that comes up fast and a tail that takes its time
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
  int32_t ink[30];
  for (int32_t i = 0; i < 30; i++) ink[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t n = i >> 9, a = 511 - (i & 511), up = a < 56 ? ease(a * 256 / 56) : 256 - (a - 56) * 256 / 455, v = a < 56 ? up : (up * up) >> 8, q = clip(v * 5, 0, 1279), j = q >> 8, g = q & 255;
    uint32_t c = 0;
    for (int32_t z = 2; z >= 0; z--) c = (c << 8) | (uint32_t)(((j ? ink[n * 15 + j * 3 - 3 + z] : 0) * (256 - g) + ink[n * 15 + j * 3 + z] * g) >> 8);
    tint[i] = c;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t c = clip((k_[2] * 3 + 896) >> 8, 0, 6);
  if (c != cut_) cut_ = c, cut(c);
  if (k_[3] != lit) lit = k_[3], light();
  const int32_t a = turn(801), b = turn(641), e = turn(760), go = turn(7550), on = turn(1602);
  const int32_t many = ((k_[1] < 512 ? 80 + ((k_[1] * 88) >> 8) : 256 + (((k_[1] - 512) * 200) >> 8)) * (256 + ((sine(turn(440) + 20000) * 84) >> 14))) >> 8;  // they spread and crowd by a third, every forty seconds
  const int32_t most = 170 + ((k_[0] * (k_[0] < 0 ? 170 : 86)) >> 8), more = k_[0] > 0 ? k_[0] : 0;
  const int32_t left = still();
  const int32_t lean = 10200 + ((sine(turn(330)) * 110) >> 8), ax = (sine(lean + 16384) * 1475) >> 14, ay = (sine(lean) * 1475) >> 14;  // which way the folds go, swinging slowly
  int32_t late[256], slip[5];
  for (int32_t i = 0; i < 256; i++) late[i] = ((((far_[i] * most) >> 8) + more) * left) >> 8;
  for (int32_t i = 0; i < 5; i++) slip[i] = SLIP[i] + (((256 - SLIP[i]) * more) >> 8);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t v = y - 64;
    int32_t f0 = -32 * ax + v * ay, s1 = -32 * 489 + v * 359 + a, s2 = v * 603 + 32 * 391 - b, q0 = -32 * 260 - v * 400 + on, s3 = -32 * 424 + v * 163 + e;
    for (int32_t x = 0; x < W_; x++, f0 += ax, s1 += 489, s2 -= 391, q0 += 260, s3 += 424) {
      const int32_t f = f0 + ((sine(s1) * 164 + sine(s2) * 134) >> 8), q = q0 + ((sine(s3) * 147) >> 8), k = KIND[((q >> 16) + kind) & 7];
      const int32_t g = (gx[k][x] + gy[k][y]) & 65535, w = ((f * many) >> 8) - go;
      const uint32_t t = tint[(((w + ((((late[(q >> 8) & 255] * slip[k]) >> 8) * g) >> 8)) >> 7) & 511) | ((w >> 7) & 512)];  // how bright is the piece's own time, and which colour is everybody's
      PFCanvas::setPixel(x, y, (uint8_t)t, (uint8_t)(t >> 8), (uint8_t)(t >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace Dephasing
