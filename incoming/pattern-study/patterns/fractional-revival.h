// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Fractional Revival
// Author:  patternflow-lab
// Lineage: original, pattern round 749; a free quantum particle on a ring, and the fractions of its round at which it stands in several places at once (I. Sh. Averbukh and N. F. Perelman, 1989, from memory)
// Twin:    incoming/pattern-study/patterns/fractional-revival.js (the JavaScript is the source of truth)
//
// The device's copy of Fractional Revival, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 9 ms a frame on the board. Each LED takes one wave across and one down from
// two sums made afresh every frame, turns the product by the time and looks its light up in a table.
//
// Only the knobs are floats, and libm is never called. The two sums take 16 KB,
// and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FractionalRevival {
const char* NAME = "Fractional Revival";
const char* const KNOB_LABELS[4] = {"Seeds", "Point", "Turn", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, MOST = 52;  // a tick is in microseconds, 60 a second; the most waves in a sum
constexpr int32_t ROUND_ = 1024, HALF = 512;  // a side is a ring of 256 LEDs, in quarters of one
constexpr int32_t WHEN[7] = {0, 536870912, 858993459, 357913941, 613566757, 268435456, 214748365}, SHARE[7] = {1, 3, 4, 4, 5, 6, 7};  // the times at which one point is 1, 4, 5, 6, 7, 8 and 10, two rounds being 2^32, and how much shorter it swings around each
constexpr int32_t NEXT[5] = {0, 1, 3, 0, 2}, LINE[5] = {0, 0, 0, 0, 1};  // which of those each swing starts from, and whether they stand in a line
constexpr int32_t PACE = 66000, REACH = 30000, BEGIN = 320000;  // out and back is half a turn of 2^26. How far out it goes, and where a new point begins
constexpr int32_t LIGHT[5][9] = {  // the bright curves, the dark ones, and what is under both
  {240, 120, 14, 60, 20, 170, 40, 14, 20},
  {215, 200, 185, 225, 8, 24, 24, 14, 20},
  {40, 200, 200, 8, 36, 205, 4, 18, 44},
  {60, 80, 240, 170, 14, 90, 14, 10, 60},
  {190, 190, 185, 60, 62, 70, 22, 22, 24},
};
constexpr int32_t FULL = 23040, TURN = 67108863;

float seedsK = 0.0f, pointK = 2.0f, turnK = 0.0f, lightK = 0.06f;  // where the Lab opens them

static int32_t re_[2][ROUND_], im_[2][ROUND_], p_[HALF / 2 + 1], q_[HALF / 2 + 1];  // across and down, and where a sum is made
static int16_t sin_[1025], wave_[1024], bell[1024];
static uint32_t tint[3][257];  // the light, for so much of each of the three, ten bits to a colour
static int32_t k_[4], want[4], c_[MOST + 1];
static int32_t acc = 0, at = 0, run = 0, still = 0, mx = 0, my = 0, turn_ = 0, lean_ = 0;
static bool first = true, tapped = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static int32_t root(int32_t v) {  // the whole part of a square root
  if (v <= 0) return 0;
  uint32_t n = (uint32_t)v, r = 0, b = 1u << ((31 - __builtin_clz(n)) & ~1);
  while (b) { const uint32_t t = r + b; if (n >= t) n -= t, r = (r >> 1) + b; else r >>= 1; b >>= 2; }
  return (int32_t)r;
}
static int32_t fall(int32_t x) { int32_t v = x < 65536 ? 32768 - (x >> 1) : 0; for (int32_t i = 0; i < 8; i++) v = (int32_t)(((uint32_t)v * (uint32_t)v) >> 15); return v >> 3; }  // e to the minus x, x in 256ths, out of 4096
static int32_t sine(int32_t a) { const int32_t i = (a >> 16) & 1023, f = a & 65535; return sin_[i] + (((sin_[i + 1] - sin_[i]) * f) >> 16); }  // 2^26 is a turn
static int32_t cosine(int32_t a) { return sine(a + 16777216); }

static void sum(int32_t* re, int32_t* im, int32_t th, int32_t far) {  // a point let go on a ring, after so much time, and as far from it as anyone can see
  const int32_t half = (far + 3 < HALF ? far + 3 : HALF) >> 1;
  for (int32_t x = 0; x <= half; x++) p_[x] = c_[0] * 4096, q_[x] = 0;
  for (int32_t n = 1; n <= MOST && c_[n]; n++) {
    const int32_t t = (int32_t)(((uint32_t)(n * n) * (uint32_t)th) >> 22), a = (c_[n] * sin_[(t + 256) & 1023]) >> 13, b = -((c_[n] * sin_[t]) >> 13);
    for (int32_t x = 0, f = 0; x <= half; x++, f = (f + n * 2) & 1023) { const int32_t w = wave_[f]; p_[x] += a * w, q_[x] += b * w; }
  }
  for (int32_t x = 0; x <= half; x++) p_[x] >>= 12, q_[x] >>= 12;
  re[0] = p_[0], im[0] = q_[0];
  for (int32_t x = 1; x <= half; x++) {  // both ways, and halfway between
    const int32_t y = x * 2, a = (p_[x - 1] + p_[x]) >> 1, b = (q_[x - 1] + q_[x]) >> 1;
    re[y] = re[ROUND_ - y] = p_[x], im[y] = im[ROUND_ - y] = q_[x], re[y - 1] = re[ROUND_ + 1 - y] = a, im[y - 1] = im[ROUND_ + 1 - y] = b;
  }
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  if (still > 0) still--;
  if (tapped && !still) { const uint32_t r = esp_random(); mx = (int32_t)((r >> 8) % 161) - 80, my = (int32_t)((r >> 16) % 353) - 176, still = 30, at = (at & 33554432) + BEGIN, run = (run + 1) % 5; }
  tapped = false;
  const int32_t was = at >> 25;
  at = (at + PACE) & TURN;
  if (at >> 25 != was) run = (run + 1) % 5;  // back in its points, and through them
  turn_ = (turn_ - 150000) & TURN, lean_ = (lean_ + 7000) & TURN;
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[1024 - i] = (int16_t)-v; }
  for (int32_t i = 0; i < 1024; i++) wave_[i] = sin_[(i + 256) & 1023] >> 2, bell[i] = (int16_t)fall((i * i) >> 9);
  acc = still = mx = my = turn_ = 0, lean_ = 11100000, first = true, tapped = false;
  at = run = 0;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&seedsK, &pointK, &turnK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) { for (int32_t i = 0; i < 4; i++) k_[i] = want[i]; first = false, at = BEGIN; }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t n = NEXT[run] + ((mag(k_[0]) * 3 + 128) >> 8);
  const bool line = k_[0] < -42 || (k_[0] < 43 && LINE[run]);
  const auto quick = [](int32_t v) { return sine(v * 1024); };
  const int32_t time = n ? quick(sine(at)) : sine(at);  // several of them are quicker to leave their points, and stay open longer
  uint32_t ink[9];
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (int32_t i = 0; i < 9; i++) ink[i] = (uint32_t)((LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8);
  const auto pack = [](uint32_t r, uint32_t g, uint32_t b) { return r | (g << 10) | (b << 20); };
  const auto top = [](uint32_t v) { return v > 255 ? 255u : v; };
  const uint32_t near = (uint32_t)clip(256 - ((mag(time) * 3) >> 4), 0, 256);  // how close all of it is to its points
  for (uint32_t i = 0; i <= 256; i++) {
    const uint32_t w = (i * 410) >> 8, z = w > 140 ? w - 140 : 0, d = (i * i) >> 8, h = (i * near) >> 8;  // the bright curves are white in the middle, and all of it is for the moment it is packed into a point
    tint[0][i] = pack(top((i * ink[0] + z * 252) >> 8), top((i * ink[1] + z * 248) >> 8), top((i * ink[2] + z * 244) >> 8));
    tint[1][i] = pack((i * ink[3]) >> 8, (i * ink[4]) >> 8, (i * ink[5]) >> 8), tint[2][i] = pack((d * ink[6] + h * 252) >> 8, (d * ink[7] + h * 248) >> 8, (d * ink[8] + h * 244) >> 8);
  }
  const int32_t fine = 1300 + k_[1] * 5, wide = 1048576 / fine;  // the smaller the point, the more waves
  int32_t all = 0;
  for (int32_t n = 0; n <= MOST; n++) { const int32_t w = (n * wide) >> 4, g = w < 1024 ? bell[w] : 0; c_[n] = g < 24 ? 0 : g, all += (n ? 2 : 1) * ((c_[n] * c_[n]) >> 8); }
  all = root(all);
  for (int32_t n = 0; n <= MOST; n++) c_[n] = c_[n] * 256 / all;
  const int32_t lean = lean_ + k_[2] * 25600, si = sine(lean), co = cosine(lean), pi = sine(turn_), pr = cosine(turn_);
  const int32_t out = REACH * 4260 / fine;
  const int32_t wide_ = 126 + mag(mx), high = 254 + mag(my), c0 = mag(co), s0 = mag(si);
  const auto wait = [&](int32_t i) { return (out / SHARE[i] * (time >> 2)) >> 2; };
  sum(re_[0], im_[0], WHEN[n] + wait(n), (wide_ * c0 + high * s0) >> 14), sum(re_[1], im_[1], line ? -wait(0) : WHEN[n] - wait(n), (wide_ * s0 + high * c0) >> 14);  // across goes ahead in time while down goes back
  for (int32_t y = 0; y < H_; y++) {
    const int32_t Y = y * 4 - 254 - my, X = -126 - mx;
    int32_t across = X * co - Y * si, down = X * si + Y * co;
    for (int32_t x = 0; x < W_; x++, across += co * 4, down += si * 4) {
      const int32_t i = (across >> 14) & 1023, j = (down >> 14) & 1023, a = re_[0][i], b = im_[0][i], u = re_[1][j], v = im_[1][j];
      const int32_t re = clip((a * u - b * v) >> 13, -FULL, FULL), im = clip((a * v + b * u) >> 13, -FULL, FULL);
      const uint32_t q = (uint32_t)(re * re + im * im) >> 8, k = 1073741824u / (q + 9000);  // how much of it is here, 256 for all an LED can show
      const int32_t o = (re * pr - im * pi) >> 14;
      const uint32_t t = tint[2][(q * k) >> 22] + tint[o > 0 ? 0 : 1][(((uint32_t)(o * o) >> 8) * k) >> 22];  // and how much of that points one way
      PFCanvas::setPixel(x, y, (uint8_t)top(t & 1023), (uint8_t)top((t >> 10) & 1023), (uint8_t)top(t >> 20));
    }
  }
  PFCanvas::present();
}
}  // namespace FractionalRevival
