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
// Cost. Sixty times a second each slice, nine at most, takes a step on
// its spring: two sines from a table and a few multiplies. A frame then finds
// which slice every LED is in, with two adds and a compare, and how far it is
// from the middle of that slice's target. The first LED a row has in a slice
// takes a square root bit by bit, and each one after it starts from the LED
// before and takes two Newton steps, two divides. The colour is one look-up.
// The LEDs along a cut, eight cuts at most, are a blend of the slices on both
// sides, a square root more for each of them, and three LEDs beyond it are in
// the shadow, one blend. The colours are laid out again only while the last knob turns, 1088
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
const char* const KNOB_LABELS[4] = {"Slant", "Cuts", "Swing", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, MOST = 9;  // a tick is in microseconds, 60 a second
constexpr int32_t WIDE[4] = {30, 12, 16, 10}, LONG = 1088;  // how wide each colour's ring is, LEDs, and all four together, 16ths of an LED
constexpr uint32_t INK[4][4] = {
  {0x1a2070, 0xf05898, 0xff9a40, 0xffe070}, // midnight, pink, orange, yellow
  {0x004858, 0xf0503c, 0xffa850, 0xffe8a0}, // teal, vermilion, apricot, cream
  {0x1a2468, 0xf05a60, 0xffd050, 0x30c09a}, // navy, coral, yellow, mint
  {0x2e2068, 0xf0586a, 0xffa860, 0xb8e8e0}, // violet, rose, apricot, ice
};
constexpr int32_t FAR_[7] = {0, 26, 26, 28, 28, 30, 26};  // how far the slices swing in each figure, LEDs

float slantK = 0.0f, cutsK = 2.0f, swingK = 0.0f, colourK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];
static uint32_t* ink = nullptr;
static int32_t k_[4], want[4], x_[MOST], v_[MOST], off_[MOST];
static int32_t acc = 0, turn = 0, fig = 0, was = 0, last = 0, left = 0, since = 0, rest = 0, swing = 0, flow = 0, hue = -1;
static uint32_t seed = 0;
static bool first = true, flip = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  uint32_t v = 0;
  for (int32_t s = 16; s >= 0; s -= 8) v = (v << 8) | (uint32_t)mix((a >> s) & 255, (b >> s) & 255, t);
  return v;
}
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

// Where slice i of n is in its swing in figure f, 1024ths of a turn: all together, every other one, the same with a lag down the pile, in threes, a snake, an arrow, in pairs. Two slices only ever go against each other.
static int32_t phase(int32_t f, int32_t i, int32_t n) {
  if (f == 1 || (f && n < 3)) return (i & 1) * 512;
  if (f == 2) return (i & 1) * 512 + i * 48;
  if (f == 3) return (i % 3) * 341;
  if (f == 4) return i * 150;
  if (f == 5) return abs(i * 2 + 1 - n) * 90;
  return f == 6 ? ((i >> 1) & 1) * 512 : 0;
}
static inline int32_t slices(int32_t k) { return 1 + ((k + 128) >> 8); }

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  flow = (flow + LONG * 16 - 14) % (LONG * 16), swing = (swing + 4) & 1023, since++, rest -= rest > 0 ? 1 : 0;
  if (abs(want[0] - k_[0]) + abs(want[1] - k_[1]) + abs(want[2] - k_[2]) > 3) left = fig ? imax(left, 120) : 0;  // a hand on one of the first three knobs does not have to wait for the next cut
  if (--left <= 0) {  // whole for three seconds, then cut for six
    was = fig, since = 0;
    if (fig) fig = 0, left = 180;
    else {
      const uint32_t h = hash(seed + (uint32_t)turn);
      fig = turn ? 1 + (last + (int32_t)(h % 5u)) % 6 : 1, last = fig, left = 380, swing = 256 + (int32_t)((h >> 8) & 1u) * 512, turn++;
      bool still = true;
      for (int32_t i = 0; i < MOST; i++) if (abs(x_[i]) > 200) still = false;
      if (still) {  // the slant leans the other way every time and the blade comes down a little to one side, but not under slices that are still swinging
        flip = !flip;
        for (int32_t i = 1; i < MOST; i++) off_[i] = turn > 1 ? (int32_t)(hash(h + (uint32_t)i) & 127u) - 64 : 0;
      }
    }
  }
  const int32_t n = slices(k_[1]), big = k_[2] < 0 ? mix(190, 0, -k_[2]) : mix(190, 350, k_[2]), late = 40 / n;
  for (int32_t i = 0; i < n; i++) {
    const int32_t f = since > i * late ? fig : was;  // the news goes down the pile
    const int32_t a = SIN[(SIN[(swing + phase(f, i, n)) & 1023] >> 6) & 1023];  // it hangs at the ends of its swing and hurries through the middle
    const int32_t to = (((a * FAR_[f]) >> 6) * big) >> 8;
    v_[i] += (((to - x_[i]) * 7 + 128) >> 8) - ((v_[i] * 32 + 128) >> 8), x_[i] += v_[i];  // 256ths of an LED
  }
  for (int32_t i = n; i < MOST; i++) x_[i] = x_[n - 1], v_[i] = 0;
}
// The rings from the middle out, one colour for each 16th of an LED, with one LED between two colours to go from the one to the other.
static void paint() {
  const int32_t t = imin(767, k_[3] * 3), c = t >> 8, f = t & 255;
  uint32_t C[4];
  for (int32_t i = 0; i < 4; i++) C[i] = blend(INK[c][i], INK[c + 1][i], f);
  for (int32_t i = 0, p = 0; i < 4; i++) for (int32_t j = 0; j < WIDE[i] * 16; j++, p++) {
    ink[p] = blend(C[(i + 3) & 3], C[i], imin(16, j) * 16);
  }
}

void setup() {
  if (!ink) ink = (uint32_t*)PFMem::alloc(LONG * sizeof(uint32_t));
  if (!ink) return;
  for (int32_t i = 0; i < 512; i++) {  // Q14, Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = imin(16384, (int32_t)(((int64_t)v * 65536) / (327680 - v)));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < MOST; i++) x_[i] = 0, v_[i] = 0, off_[i] = 0;
  first = true, flip = true, acc = 0, turn = 0, fig = 0, was = 0, last = 0, left = 0, since = 0, rest = 0, swing = 0, flow = 0, hue = -1;
}

void update(float dt, const InputFrame& input) {
  if (!ink) return;
  static float* const knob[4] = {&slantK, &cutsK, &swingK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 8.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    seed = esp_random(), flow = 4800, left = 24, last = 0;
  }
  if (input.btnPressed[0] && !rest) for (int32_t i = 0; i < MOST; i++) {  // no two next to each other go alike, and a tap while they are still flying does nothing, or quick taps would make the panel flash
    const uint32_t h = hash(seed + (uint32_t)(turn * 64 + since + i));
    v_[i] = (i & 1 ? 1 : -1) * (950 + (int32_t)(h & 255u));
    if (i == MOST - 1) rest = 90;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// The colour slice i has t across the slices and u along them, 16ths of an LED from the middle of the panel.
static uint32_t at(int32_t i, int32_t t, int32_t u) {
  const int32_t w = u - ((x_[i] + 8) >> 4);
  int32_t p = root(t * t + w * w) + (flow >> 4);
  while (p >= LONG) p -= LONG;
  return ink[p];
}

void draw() {
  if (!ink) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) hue = k_[3], paint();
  const int32_t n = slices(k_[1]), a = k_[0] < 0 ? 85 + ((k_[0] * 85) >> 8) : 85 + ((k_[0] * 171) >> 8), S = SIN[a], C = SIN[a + 256];  // the way the blade goes, 1024ths of a turn from level
  const int32_t half = S * 512 + C * 1024, wide = (half * 2) / n, f = flow >> 4;  // from the middle of the panel to the first and the last cut, 16384ths of a 16th of an LED
  int32_t edge[MOST + 1];
  for (int32_t i = 0; i <= n; i++) edge[i] = i < n ? wide * i - half + (wide >> 8) * off_[i] : 0x7fffffff;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t py = y * 16 + 8 - 1024;
    int32_t t = py * C - 504 * S, v = -504 * C - py * S, i = 0, r = 0, before = -1;  // across the slices, and along them
    for (int32_t q = 0; q < W_; q++, t += S * 16, v += C * 16) {
      while (t >= edge[i + 1]) i++;
      const int32_t g = t >> 14, u = v >> 14, over = (t - edge[i]) >> 14, room = i < n - 1 ? (edge[i + 1] - t) >> 14 : 99;
      const int32_t w = u - ((x_[i] + 8) >> 4), d = g * g + w * w;  // 16ths of an LED
      if (i == before) r = (r + d / r) >> 1, r = (r + d / r) >> 1;  // Newton, from the LED before
      else r = imax(1, root(d)), before = i;
      int32_t p = r + f;
      while (p >= LONG) p -= LONG;
      uint32_t c = ink[p];
      if (i && over < 48) {  // where two slices have slid apart the one before throws a shadow on this one
        const int32_t apart = imin(140, abs(x_[i] - x_[i - 1]) >> 4);
        if (apart) {
          c = blend(c, 0, (apart * (48 - over) * 1365) >> 16);
          if (over < 8) c = blend(c, at(i - 1, g, u), (8 - over) * 16);
        }
      }
      if (room < 8) {  // half an LED either side of a cut is some of both
        const int32_t apart = imin(140, abs(x_[i + 1] - x_[i]) >> 4);
        if (apart) c = blend(c, blend(at(i + 1, g, u), 0, apart), (8 - room) * 16);
      }
      PFCanvas::setPixel(flip ? W_ - 1 - q : q, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace CutAndComeAgain
