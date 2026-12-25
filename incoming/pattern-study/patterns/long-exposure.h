// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Long Exposure
// Author:  patternflow-lab
// Lineage: original, pattern round 704; the harmonograph (Blackburn's pendulum, 1844), two swings at right angles that nearly agree, with a third one toward the eye
// Twin:    incoming/pattern-study/patterns/long-exposure.js (the JavaScript is the source of truth)
//
// The device's copy of Long Exposure, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The path is not kept: a frame walks back along
// it from the light, some 300 points at the opening and twice that with Memory
// all the way up. A point is five sines and a divide, and it covers 12 to 60
// LEDs, or 400 where Brush is all the way up: each is an addition, a table, a
// multiply and a comparison. Then the 8192 LEDs are read once, and the lit ones
// go through the table of colours. The light on the panel is 16 KB of statics.
// No libm, and nothing allocated at all.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LongExposure {
const char* NAME = "Long Exposure";
const char* const KNOB_LABELS[4] = {"Figure", "Memory", "Lean", "Brush"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t CUT = 224;  // where the light of one point ends
// what is left of the light, from forgotten to new; the edge of a stroke goes through the same colours as its end
static const uint32_t HUES[7] = {0x000000, 0x140c34, 0x40247c, 0x8a4490, 0xd87c80, 0xf8c094, 0xfff0d8};
static const uint32_t RATE[4] = {23, 15, 34, 27};  // the slow changes, in 2^32nds of a turn a microsecond: 187, 286, 126 and 159 seconds
constexpr int32_t PACE = 613;                      // and the pendulum's own swing up and down: seven seconds

float figureK = 0.0f, memoryK = 2.0f, leanK = 0.0f, brushK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
static int16_t FALL[CUT];  // e to the minus q, q in 64ths, Q8, let down to nothing at the cut
static uint8_t TONE[512][3];
static int32_t SHARP[256];  // how steeply a light of each size falls, by eighths of a size
static uint16_t E[W * H];   // the light on the panel
static uint32_t ph[4], px, py, pz;
static int32_t k1, k2, k3, k4, q, push;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t slow(int32_t i, int32_t by) { return (sin16((int32_t)(ph[i] >> 16)) * by) >> 14; }
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 14; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), s = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)s;
    SIN[i + 512] = (int16_t)-s;
  }
  constexpr uint32_t rest = 499712u;  // what e to the minus q is there
  uint32_t fall = 16777216u;
  for (int32_t i = 0; i < CUT; i++) {
    FALL[i] = (int16_t)(((uint64_t)(fall - rest) * 256u) / (16777216u - rest));
    fall = (uint32_t)(((uint64_t)fall * 64520u) >> 16);
  }
  for (int32_t i = 0; i < 512; i++) {
    const int32_t at = root(i * 4612), k = imin(5, at >> 8), f = at - k * 256;  // the root, so that the last of it lingers
    for (int32_t c = 0; c < 3; c++) {
      const int32_t a = (HUES[k] >> (16 - 8 * c)) & 255, b = (HUES[k + 1] >> (16 - 8 * c)) & 255;
      TONE[i][c] = (uint8_t)(a + (((b - a) * f) >> 8));
    }
  }
  for (int32_t i = 1; i < 256; i++) SHARP[i] = 4194304 / (i * i);
  for (int32_t i = 0; i < 4; i++) ph[i] = esp_random();
  px = esp_random();
  py = esp_random();
  pz = esp_random();
  push = 0;
  q = 384;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &figureK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &memoryK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &leanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &brushK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = clip(PFMath::ifloor(figureK * 256.0f), -256, 256);
  k2 = clip(PFMath::ifloor(memoryK * 256.0f), 0, 1024);
  k3 = clip(PFMath::ifloor(leanK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(brushK * 256.0f), -256, 256);
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (input.btnPressed[0]) push = 65536;
  push -= push * (us >> 6) / 26000;
  for (int32_t i = 0; i < 4; i++) ph[i] += (uint32_t)us * RATE[i];
  // how often it swings across for each time up and down, Q8: near one, one and a half or two, and never quite
  q = 384 + ((k1 * 128) >> 8) + slow(0, 14);
  const int32_t pace = PACE + ((push * 1500) >> 16);
  py += (uint32_t)us * (uint32_t)pace;
  px += (uint32_t)us * (uint32_t)((pace * q) >> 8);
  pz += (uint32_t)us * (uint32_t)((pace * 171) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  memset(E, 0, sizeof(E));
  const int32_t lean = clip(k3 + slow(3, 60), -256, 256);
  const int32_t tall = 832 + slow(1, 56), wide = ((344 + slow(2, 56)) * (256 - ((mag(lean) * 118) >> 8))) >> 8;  // sixteenths of an LED
  const int32_t x0 = (int32_t)(px >> 16), y0 = (int32_t)(py >> 16), z0 = (int32_t)(pz >> 16);
  const int32_t thin = 264 + (k4 < 0 ? k4 >> 2 : k4 >> 1), swell = 290 + (k4 < 0 ? (k4 * 290) >> 8 : (((k4 * 900) >> 8) * (1152 - k2)) >> 9);  // a broad stroke is narrower the more of it is kept, so that the figure stays open
  // how much of the path is remembered, in 65536ths of a swing
  const int32_t kept = 10500 + k2 * 124 - (k2 > 512 ? (k2 - 512) * 26 : 0), length = kept + (((kept >> 4) * (push >> 6)) >> 6);
  const int32_t share = 268435456 / length;
  int32_t hx = 0, hy = 0, hs = 1, OFF[W];
  // back along the path from the light: it is not kept anywhere, so a knob bends all of it at once
  for (int32_t u = 0; u < length;) {
    const int32_t ax = x0 - ((u * q) >> 8), ay = y0 - u;
    const int32_t up = (sin16(ay) * tall) >> 14, x = 504 + ((sin16(ax) * wide) >> 14) - ((up * lean * 86) >> 16), y = 1016 + up;
    const int32_t near = (sin16(z0 - ((u * 171) >> 8)) + 16384) >> 7;  // 0 far, 256 near
    const int32_t size = (thin + ((near * near * swell) >> 16)) & ~7;  // Q8
    if (!u) {
      hx = x;
      hy = y;
      hs = 380 + (size >> 1);
    }
    const int32_t left = 256 - (((u >> 4) * share) >> 16), light = ((170 + ((near * 85) >> 8)) * left * left) >> 16;
    const int32_t sharp = SHARP[size >> 3], reach = (size * 30) >> 8;
    const int32_t x1 = imax(0, (x - reach + 15) >> 4), x2 = imin(W - 1, (x + reach) >> 4), y1 = imax(0, (y - reach + 15) >> 4), y2 = imin(H - 1, (y + reach) >> 4);
    if (light < 2) break;
    for (int32_t i = x1; i <= x2; i++) OFF[i] = ((i * 16 - x) * (i * 16 - x) * sharp) >> 14;
    for (int32_t j = y1; j <= y2; j++) {
      const int32_t down = ((j * 16 - y) * (j * 16 - y) * sharp) >> 14;
      uint16_t* p = E + j * W;
      if (down >= CUT) continue;
      int32_t a = x1, b = x2;
      while (a <= b && OFF[a] + down >= CUT) a++;
      while (b > a && OFF[b] + down >= CUT) b--;
      for (int32_t i = a; i <= b; i++) {
        const int32_t d = OFF[i] + down;
        const int32_t e = FALL[d] * light;
        if (e > p[i]) p[i] = (uint16_t)e;
      }
    }
    // on by half the width of the line
    const int32_t vy = mag((sin16(ay + 16384) * tall) >> 14), vx = mag((((sin16(ax + 16384) * wide) >> 14) * q) >> 8);
    u += size * 500 / (imax(vx, vy) + (imin(vx, vy) >> 1) + 60);
  }
  // the light itself, a little larger than its line
  const int32_t sharp = 268435456 / (hs * hs);
  const uint16_t* p = E;
  for (int32_t y = 0; y < H; y++) {
    const int32_t dd = (y * 16 - hy) * (y * 16 - hy);
    for (int32_t x = 0; x < W; x++, p++) {
      if (*p < 128 && dd >= 25600) continue;
      const uint8_t* t = TONE[*p >> 7];
      int32_t r = t[0], g = t[1], b = t[2];
      if (dd < 25600) {
        const int32_t d = (((x * 16 - hx) * (x * 16 - hx) + dd) * sharp) >> 14;
        if (d < CUT) {
          r += ((255 - r) * FALL[d]) >> 8;
          g += ((226 - g) * FALL[d]) >> 8;
          b += ((190 - b) * FALL[d]) >> 8;
        }
      }
      if (r > 15 || g > 15 || b > 15) PFCanvas::setPixel(x, y, r, g, b);
    }
  }
  PFCanvas::present();
}
}  // namespace LongExposure
