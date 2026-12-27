// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cut and Come Again
// Author:  patternflow-lab
// Lineage: The sliced and shifted prints of 1960s op art, with a mass on a spring for each slice and the phases of a pendulum wave for where they go. Pattern round 730
// Twin:    incoming/pattern-study/patterns/cut-and-come-again.js (the JavaScript is the source of truth)
//
// The device's copy of Cut and Come Again, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Sixty times a second each slice, sixteen at most, takes a step on
// its spring: two sines from a table and a few multiplies. A frame then finds
// how far every LED is from the middle of its slice's target. The first LED of
// a row takes a square root bit by bit, and each one after it starts from the
// LED before and takes two Newton steps, two divides. The colour is one
// look-up. The colours are laid out again only while the last knob turns, 1088
// places. Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated after setup(). PFMem gives 4 KB for the colours, and the sines are
// 2 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CutAndComeAgain {
const char* NAME = "Cut and Come Again";
const char* const KNOB_LABELS[4] = {"Lean", "Cuts", "Swing", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, MOST = 16;  // a tick is in microseconds, 60 a second
constexpr int32_t WIDE[4] = {26, 12, 20, 10}, LONG = 1088;  // how wide each colour's ring is, LEDs, and all four together, 16ths of an LED
constexpr uint32_t INK[4][4] = {
  {0x2030c8, 0xf05898, 0xff9a40, 0xffe070}, // cobalt, pink, orange, yellow
  {0x006a78, 0xf0503c, 0xffa850, 0xffe8a0}, // teal, vermilion, apricot, cream
  {0x1a2a90, 0xf05a60, 0xffd050, 0x30c09a}, // navy, coral, yellow, mint
  {0x4a2a9a, 0xf0586a, 0xffa860, 0xb8e8e0}, // violet, rose, apricot, ice
};
constexpr int32_t FAR_[7] = {3, 26, 26, 28, 28, 30, 26};  // how far the slices swing in each figure, LEDs

float leanK = 0.0f, cutsK = 2.0f, swingK = 0.0f, colourK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];
static uint32_t* ink = nullptr;
static int32_t k_[4], want[4], x_[MOST], v_[MOST];
static int32_t acc = 0, turn = 0, fig = 0, was = 0, last = 0, left = 0, since = 0, swing = 0, flow = 0, hue = -1;
static uint32_t seed = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t down(int32_t a, int32_t b) { return a >= 0 ? a / b : -((b - 1 - a) / b); }  // a divide that rounds down, b over 0
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 4096; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}

// Where slice i of n is in its swing in figure f, 1024ths of a turn: all together, every other one, the same with a lag down the pile, in threes, a snake, an arrow, in pairs. Two or three slices only ever go against each other.
static int32_t phase(int32_t f, int32_t i, int32_t n) {
  if (f == 1 || (f && n < 4)) return (i & 1) * 512;
  if (f == 2) return (i & 1) * 512 + i * 48;
  if (f == 3) return (i % 3) * 341;
  if (f == 4) return i * 150;
  if (f == 5) return abs(i * 2 + 1 - n) * 90;
  return f == 6 ? ((i >> 1) & 1) * 512 : 0;
}
static inline int32_t slices(int32_t k) { return k < 512 ? 2 + (((k - 256) * 3) >> 8) : 5 + (((k - 512) * 11) >> 8); }

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  flow = (flow + LONG * 16 - 14) % (LONG * 16), swing = (swing + 4) & 1023, since++;
  if (abs(want[1] - k_[1]) + abs(want[2] - k_[2]) > 3) left = fig ? imax(left, 120) : 0;  // a hand on the second or third knob does not have to wait for the next cut
  if (--left <= 0) {  // whole for two seconds, then cut for six
    was = fig, since = 0;
    if (fig) fig = 0, left = 120;
    else {
      const uint32_t h = hash(seed + (uint32_t)turn);
      fig = turn ? 1 + (last + (int32_t)(h % 5u)) % 6 : 1, last = fig, left = 380, swing = 256 + (int32_t)((h >> 8) & 1u) * 512, turn++;
    }
  }
  const int32_t n = slices(k_[1]), big = k_[2] < 0 ? mix(256, 16, -k_[2]) : mix(256, 460, k_[2]), late = 40 / n;
  for (int32_t i = 0; i < n; i++) {
    const int32_t f = since > i * late ? fig : was;  // the news goes down the pile
    const int32_t a = SIN[(SIN[(swing + phase(f, i, n)) & 1023] >> 6) & 1023];  // it hangs at the ends of its swing and hurries through the middle
    const int32_t to = ((((a * FAR_[f]) >> 6) * big) >> 8) + down(k_[0] * (i * 2 + 1 - n) * 40, n);
    v_[i] += (((to - x_[i]) * 7) >> 8) - ((v_[i] * 20) >> 8), x_[i] += v_[i];  // 256ths of an LED
  }
  for (int32_t i = n; i < MOST; i++) x_[i] = x_[n - 1], v_[i] = 0;
}
// The rings from the middle out, one colour for each 16th of an LED, with one LED between two colours to go from the one to the other.
static void paint() {
  const int32_t t = imin(767, k_[3] * 3), c = t >> 8, f = t & 255;
  uint32_t C[4];
  for (int32_t i = 0; i < 4; i++) {
    C[i] = 0;
    for (int32_t b = 16; b >= 0; b -= 8) C[i] = (C[i] << 8) | (uint32_t)mix((INK[c][i] >> b) & 255, (INK[c + 1][i] >> b) & 255, f);
  }
  for (int32_t i = 0, p = 0; i < 4; i++) for (int32_t j = 0; j < WIDE[i] * 16; j++, p++) {
    const int32_t e = imin(16, j) * 16;
    const uint32_t o = C[(i + 3) & 3];
    uint32_t v = 0;
    for (int32_t b = 16; b >= 0; b -= 8) v = (v << 8) | (uint32_t)mix((o >> b) & 255, (C[i] >> b) & 255, e);
    ink[p] = v;
  }
}

void setup() {
  if (!ink) ink = (uint32_t*)PFMem::alloc(LONG * sizeof(uint32_t));
  if (!ink) return;
  for (int32_t i = 0; i < 512; i++) {  // Q14, Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = imin(16384, (int32_t)(((int64_t)v * 65536) / (327680 - v)));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < MOST; i++) x_[i] = 0, v_[i] = 0;
  first = true, acc = 0, turn = 0, fig = 0, was = 0, last = 0, left = 0, since = 0, swing = 0, flow = 0, hue = -1;
}

void update(float dt, const InputFrame& input) {
  if (!ink) return;
  static float* const knob[4] = {&leanK, &cutsK, &swingK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), i == 1 ? 768 : 256);
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    seed = esp_random(), flow = 4800, left = 24, last = 0;
  }
  if (input.btnPressed[0]) for (int32_t i = 0; i < MOST; i++) {  // no two next to each other go alike
    const uint32_t h = hash(seed + (uint32_t)(turn * 64 + since + i));
    v_[i] += (i & 1 ? 1 : -1) * (1100 + (int32_t)(h & 1023u));
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  if (!ink) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) hue = k_[3], paint();
  const int32_t n = slices(k_[1]);
  for (int32_t i = 0; i < n; i++) {
    const int32_t top = (i * H_) / n, end = ((i + 1) * H_) / n, apart = i ? imin(150, abs(x_[i] - x_[i - 1]) >> 4) : 0;  // where two slices have slid apart the upper one throws a shadow on the lower
    for (int32_t y = top; y < end; y++) {
      const int32_t dy = y * 16 + 8 - 1024, dark = y < top + 2 ? 256 - (apart >> (y - top)) : 256;
      int32_t dx = 8 - 512 - (x_[i] >> 4), r = imax(1, root(dx * dx + dy * dy));  // 16ths of an LED
      for (int32_t u = 0; u < W_; u++, dx += 16) {
        const int32_t d = dx * dx + dy * dy;
        r = (r + d / r) >> 1, r = (r + d / r) >> 1;  // Newton, from the LED before
        int32_t p = r + (flow >> 4);
        while (p >= LONG) p -= LONG;
        const uint32_t c = ink[p];
        PFCanvas::setPixel(u, y, (uint8_t)((((c >> 16) & 255u) * (uint32_t)dark) >> 8), (uint8_t)((((c >> 8) & 255u) * (uint32_t)dark) >> 8), (uint8_t)(((c & 255u) * (uint32_t)dark) >> 8));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace CutAndComeAgain
