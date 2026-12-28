// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Piecewise Isometry
// Author:  patternflow-lab
// Lineage: original, pattern round 765, sheet 767; piecewise isometries (A. Goetz, 1996 and after) and mixing by cutting and shuffling (J. Ottino, R. Lueptow and others, 2010 and after), both from memory
// Twin:    incoming/pattern-study/patterns/piecewise-isometry.js (the JavaScript is the source of truth)
//
// The device's copy of Piecewise Isometry, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing is kept of the picture. Every row of LEDs is asked along three
// lines where its light came from. A line starts as one stretch, and the turns
// are taken back one at a time from the last to the first: the plate cuts the
// stretch where it goes in and where it comes out, and what lies between is
// turned back whole. A turn costs a stretch one square root and a dozen
// multiplications, however many LEDs it covers. Along what is left the light
// rises evenly, so an LED costs a look in a table and two additions, and the
// LEDs a cut goes through are shared out by how much of them each side has. Four
// or five turns are taken back at any setting, so no knob makes it much dearer.
//
// Only the knobs are floats, and libm is never called. The tables are 14 KB, and
// nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PiecewiseIsometry {
const char* NAME = "Piecewise Isometry";
const char* const KNOB_LABELS[4] = {"Turn", "Folds", "Meet", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, M_ = 9, ONE = 4096, MOST = 128;  // the last nine turns are kept, 4096 is all of one, and a row of LEDs is in so many stretches at most
constexpr int32_t BEAT = 2600, NEXT = 2028, SNAP = 1600;  // a plate takes 2.6 s and the other starts while it slows, and a tap's takes 1.6 s
constexpr int32_t ROUND = 24576, REACH = 35840, ROWS = 3, MANY = 12288;  // a plate goes 135 degrees, it is 140 LEDs from its middle to its rim, and a row of LEDs is asked along three lines
constexpr int32_t STEEP[5] = {14, 17, 22, 33, 48};  // how much the light rises in an LED, of 1024 from none to all
constexpr uint8_t DYE[5][21] = {  // for each, seven steps from none to all
  {0, 0, 0, 10, 14, 22, 34, 44, 62, 92, 96, 104, 190, 158, 134, 250, 214, 184, 255, 250, 240},
  {0, 0, 0, 20, 14, 10, 74, 54, 30, 160, 116, 58, 232, 184, 110, 255, 228, 176, 255, 251, 236},
  {0, 0, 0, 8, 0, 34, 40, 10, 110, 110, 60, 210, 216, 130, 230, 255, 206, 226, 255, 250, 250},
  {0, 0, 0, 0, 14, 24, 0, 52, 72, 30, 120, 120, 180, 170, 110, 255, 212, 140, 255, 250, 228},
  {0, 0, 0, 14, 14, 18, 50, 50, 58, 108, 106, 112, 176, 172, 170, 232, 226, 216, 255, 252, 246},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float turnK = 0.0f, foldsK = 2.0f, meetK = 0.0f, lightK = 0.06f;  // where the Lab opens them

struct Turn { int32_t plate, at, ms, far; };            // one that was made, the last one first
struct Back { int32_t cx, cy, c, q; };                  // the same one as it stands now, for taking it back
struct Cut { int32_t from, to, x, y, c, q; };           // a stretch of a line, where the line would start in the sheet, and which way it runs there
static Turn turn[M_];
static Back back[M_];
static Cut cut[MOST];
static int16_t sine[257];
static int32_t roots[257];
static uint32_t ink[2048], whole[W_];                   // up to all and at once down again, the three colours in one word with ten bits for each
static uint32_t sum[W_][3];
static uint32_t dice = 0;
static int32_t k_[4], lit_ = -1, us = 0, go = 0, clock_ = 0, head = 0, wait_ = 0, hold_ = 0, side_ = 0, n_ = 0, gx = 0, gy = 0, cos_ = 0, sin_ = 0, base = 0;
static bool first = true, owe = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t draw16() { dice = dice * 1664525u + 1013904223u; return (int32_t)(dice >> 16); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one
static inline int32_t root(uint32_t v) {  // the whole part of a square root, out of a table of 256
  if (!v) return 0;
  const int32_t z = __builtin_clz(v) & 30;
  v <<= z;
  const int32_t i = v >> 24, a = roots[i];
  return (a + (((roots[i + 1] - a) * (int32_t)((v >> 8) & 65535)) >> 16)) >> (z >> 1);
}
static inline int32_t steep() {  // 256 to one of the 1024, in an LED
  const int32_t f = least(3, k_[1] >> 8);
  return STEEP[f] * 256 + (STEEP[f + 1] - STEEP[f]) * (k_[1] - f * 256);
}

static void begin(int32_t plate) {  // plates 0 and 1 are the two, and 2 is one of them brought by a tap
  for (int32_t i = M_ - 1; i > 0; i--) turn[i] = turn[i - 1];
  Turn& t = turn[0];
  t.plate = plate, t.ms = 0, t.far = 3300 + (draw16() >> 5);  // no two turns go quite as far, from eight tenths to a third over
  if (plate == 2) t.at = (clock_ / 3 + side_ * 32768) & 65535;  // it stays where it came in
}

void setup() {
  dice = esp_random();
  int32_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 257; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int16_t)((y + 8192) >> 14);
    const int32_t u = (int32_t)(((int64_t)x * 16772163 - (int64_t)y * 411733) >> 24);
    y = (int32_t)(((int64_t)y * 16772163 + (int64_t)x * 411733) >> 24), x = u;
  }
  for (uint32_t i = 0; i < 257; i++) {  // 4096 times the square root of i, a bit at a time
    uint64_t v = (uint64_t)i << 24, r = 0;
    for (uint64_t b = 1ull << 32; b; b >>= 2) {
      if (v >= r + b) v -= r + b, r = (r >> 1) + b;
      else r >>= 1;
    }
    roots[i] = (int32_t)r;
  }
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15, lit_ = -1, us = go = hold_ = n_ = 0, first = true, owe = false;
  for (int32_t i = 0; i < M_; i++) turn[i] = Turn{};
  head = draw16();
  clock_ = draw16() * 16;
  side_ = draw16() >> 15;
  for (int32_t i = 0; i < M_; i++) begin(side_), side_ ^= 1, turn[0].ms = BEAT;  // it opens as if it had been at it for a while
  turn[0].ms = 700, wait_ = NEXT - 700;
}

void update(float dt, const InputFrame& input) {
  int32_t want[4], step[4], far = 0;
  float* const knob[4] = {&turnK, &foldsK, &meetK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  if (input.btnPressed[0]) owe = true;
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t real = us / 1000, up = steep(), f = least(3, k_[1] >> 8), top = real ? real * 1050 : 1;
  const int32_t weigh[4] = {((up + 3072) * 120) >> 8, (STEEP[f + 1] - STEEP[f]) * 260 + ((up * 52) >> 8), (up * 116) >> 8, 0};  // how far the light goes past an LED for a 256th of a knob
  for (int32_t i = 0; i < 4; i++) {
    if (first) k_[i] = want[i];
    const int32_t d = want[i] - k_[i], s = d * real / 160;
    step[i] = s || !real ? s : d > 0 ? 1 : d < 0 ? -1 : 0;
    far += (step[i] < 0 ? -step[i] : step[i]) * weigh[i];
  }
  for (int32_t i = 0; i < 4; i++) k_[i] += far > top && weigh[i] ? step[i] * top / far : step[i];  // the picture follows the hand as fast as it can without a flicker
  const int32_t slow = least(far, top) * 256 / top, quick = (least(4096, 1500000000 / up * 256 / REACH) * (1024 - slow * 3)) >> 10;  // and the plates wait for the hand
  first = false;
  us -= real * 1000, clock_ = (int32_t)((uint32_t)clock_ + (uint32_t)real);
  go += real * quick;  // the oftener the light falls the slower a plate turns, so that no LED flickers
  const int32_t ms = go >> 12;
  go &= 4095, wait_ -= ms, hold_ = most(0, hold_ - ms);
  for (int32_t i = 0; i < M_; i++) turn[i].ms = least(BEAT, turn[i].ms + ms);
  if (wait_ <= 0) begin(side_), side_ ^= 1, wait_ += NEXT;
  if (owe && !hold_) begin(2), side_ ^= 1, owe = false, hold_ = SNAP, wait_ = most(wait_, SNAP);  // the two wait for it
}

static void lay() {  // where every plate is now, and how far round
  const int32_t t = clock_ / 3, edge = 480 - ((most(0, k_[1] - 512) * 15) >> 5), past = edge - (k_[2] < 0 ? k_[2] : (k_[2] * (edge - 64)) >> 8), far = (REACH >> 4) - past + (wave(clock_ / 5) >> 7);  // a rim comes 46 LEDs past the middle, 30 or 4, less where there are many folds, and the line they stand on goes round in three minutes and a quarter
  int32_t later = 0;
  n_ = 0;
  for (int32_t i = 0; i < M_ && later < MANY; i++) {
    const Turn& m = turn[i];
    Back& b = back[i];
    const bool tap = m.plate == 2;
    const int32_t on = tap ? m.at : t + m.plate * 32768, off = tap ? (REACH >> 4) - 128 : far;
    const int32_t u = clip(m.ms * ONE / (tap ? SNAP : BEAT), 0, ONE), e = (((u * u) >> 12) * (3 * ONE - 2 * u)) >> 12;
    const int32_t a = ((((tap ? 16384 : (ROUND * m.far) >> 12) * e) >> 12) * least(ONE, MANY - later)) >> 12;
    b.cx = 8192 + ((off * wave(on)) >> 10), b.cy = 16384 - ((off * wave(on + 16384)) >> 10), b.c = wave(a + 16384), b.q = -wave(a);
    later += e, n_++;
  }
  const int32_t g = (int32_t)((uint32_t)head + (uint32_t)clock_), up = steep();
  cos_ = wave(k_[0] * 64 + 16384), sin_ = wave(k_[0] * 64);
  gx = (wave(g + 16384) * up) >> 14, gy = (wave(g) * up) >> 14, base = 512 + clock_ / 12;
}
static inline void share(int32_t x, uint32_t v, uint32_t part) {  // an LED a cut goes through
  const uint32_t i = ink[v >> 21];
  uint32_t* const o = sum[x];
  o[0] += (i & 1023) * part, o[1] += ((i >> 10) & 1023) * part, o[2] += (i >> 20) * part;
}
static void row(int32_t y) {  // along three lines across a row of LEDs, which piece each stretch of them is in, and where that piece lay in the sheet
  int32_t n = ROWS;
  for (int32_t i = 0; i < ROWS; i++) {
    const int32_t v = y * 256 + 43 + i * 85 - 16384;
    cut[i] = Cut{0, W_ * 256, 8192 - ((8192 * cos_ + v * sin_) >> 14), 16384 + ((v * cos_ - 8192 * sin_) >> 14), cos_, sin_};
  }
  for (int32_t i = 0; i < n_; i++) {  // every turn is taken back, from the last to the first
    const Back& k = back[i];
    for (int32_t j = 0, m = n; j < m; j++) {
      Cut& w = cut[j];
      const int32_t dx = w.x - k.cx, dy = w.y - k.cy, off = (dx * w.q - dy * w.c) >> 14;
      if (off >= REACH || off <= -REACH) continue;
      const int32_t mid = -((dx * w.c + dy * w.q) >> 14), h = root((uint32_t)(REACH * REACH - off * off)), t0 = most(mid - h, w.from), t1 = least(mid + h, w.to);
      if (t1 <= t0) continue;  // it goes by, and what goes through the plate does so from t0 to t1
      if (t0 > w.from && n < MOST) cut[n] = w, cut[n++].to = t0;
      if (t1 < w.to && n < MOST) cut[n] = w, cut[n++].from = t1;
      w = Cut{t0, t1, k.cx + ((dx * k.c - dy * k.q + 8192) >> 14), k.cy + ((dx * k.q + dy * k.c + 8192) >> 14), (w.c * k.c - w.q * k.q + 8192) >> 14, (w.c * k.q + w.q * k.c + 8192) >> 14};
    }
  }
  for (int32_t j = 0; j < n; j++) {
    const Cut& w = cut[j];
    const int32_t rise = (w.c * gx + w.q * gy) >> 14;  // the light along it rises evenly, 256 to one of the 1024
    const int32_t x0 = w.from >> 8, x1 = (w.to - 1) >> 8;
    uint32_t v = (uint32_t)((((w.x - 8192) * gx + (w.y - 16384) * gy) >> 8) + ((rise * (2 * x0 + 1)) >> 1)) + (uint32_t)base * 256u;
    const uint32_t step = (uint32_t)rise << 13;  // and up and down once is a whole word
    int32_t x = x0;
    v <<= 13;
    if (x0 == x1) { share(x0, v, w.to - w.from); continue; }
    if (w.from & 255) share(x0, v, 256 - (w.from & 255)), x++, v += step;
    const int32_t end = w.to >> 8;
    for (; x < end; x++, v += step) whole[x] += ink[v >> 21];
    if (w.to & 255) share(x, v, w.to & 255);
  }
}
static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  int32_t one[21];
  for (int32_t i = 0; i < 21; i++) one[i] = (DYE[l][i] * (256 - f) + DYE[l + 1][i] * f) >> 8;
  for (int32_t i = 0; i < 2048; i++) {  // it rises for fifteen sixteenths of the way and falls in the last, so a piece is a plane with one edge to it
    const int32_t u = i < 1920 ? i * 1023 / 1920 : ((2048 - i) * 1023) >> 7, v = (u * (700 + ((u * 324) >> 10))) >> 10, j = v / 171, h = (v - j * 171) * 256 / 171;  // a little darker in the middle
    uint32_t c = 0;
    for (int32_t z = 0; z < 3; z++) c |= (uint32_t)((one[j * 3 + z] * (256 - h) + one[j * 3 + 3 + z] * h) >> 8) << (z * 10);
    ink[i] = c;
  }
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit_) lit_ = k_[3], light();
  lay();
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++) whole[x] = 0, sum[x][0] = sum[x][1] = sum[x][2] = 0;
    row(y);
    for (int32_t x = 0; x < W_; x++) {
      const uint32_t v = whole[x];
      PFCanvas::setPixel(x, y, ((v & 1023) * 256 + sum[x][0]) / (ROWS * 256), (((v >> 10) & 1023) * 256 + sum[x][1]) / (ROWS * 256), ((v >> 20) * 256 + sum[x][2]) / (ROWS * 256));
    }
  }
  PFCanvas::present();
}
}  // namespace PiecewiseIsometry
