// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dot Gain
// Author:  patternflow-lab
// Lineage: original, pattern round 776, sheet 778; the halftone screen of the printing trade and the dot gain a press adds to it, wet dots spreading until they join; and lateral inhibition, a short reach that agrees and a longer one that disagrees, as in N. V. Swindale's model of ocular dominance stripes (1980)
// Twin:    incoming/pattern-study/patterns/dot-gain.js (the JavaScript is the source of truth)
//
// The device's copy of Dot Gain, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A step goes over the panel twice. The first pass adds every light to
// the eight round it, three rows at a time, and adds what is asked and the
// screen, which are both read from tables that are filled once a step. The
// second moves the light. What a light hears from farther off is worked out
// on a copy with a quarter of the lights, every other step: two running
// means along the diagonals. K4 past the opening adds the grain, which is
// read once for every four lights. A frame is one step, sometimes two, and
// one more pass to hand the colours on.
//
// Only the knobs are floats, and libm is never called. What is kept is how
// far each LED is on and its colour, 16 KB as bytes, the coarse copy and
// the grain, 4 KB, and tables of 10 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DotGain {
const char* NAME = "Dot Gain";
const char* const KNOB_LABELS[4] = {"Lay", "Fall", "Pitch", "Hear"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, DIAG = W_ + H_ - 1, HW = W_ >> 1, HH = H_ >> 1, HD = HW + HH - 1, STEP = 16667, FULL_ = 120, PAD = 8, PRE = 48, SPAN = 190, LOOSE = 16;  // sixty steps a second, how far a light can be on or off, how many steps are run before the first frame, how far the fall is kept either side of the middle, and for how many steps the lights let go of one another after the screen has moved under them
constexpr int32_t RATE = 90, SPIN = 100, BREATH = 300;  // how far a light goes in a step toward what it is told, of 2048 for all the way, and how far the fall turns in a step and how far it breathes, 65536 to a turn
constexpr int32_t CROSSED[5] = {0, 90, 128, 166, 256}, SPREAD[5] = {0, 110, 154, 177, 192}, LEAN = 40;  // K1's, how deep the second ruling is from all the way down to the middle, of 256, how much of its closeness a ruling has lost by the far corner from the middle to all the way up, of 256, and how much deeper one ruling is than the other, which changes over as the fall turns
constexpr int32_t SWELL[5] = {1500, 1650, 1800, 1650, 1500}, FOLD[5] = {50, 200, 330, 300, 230}, HEAVE[5] = {340, 200, 160, 250, 340}, LIN[5] = {256, 256, 256, 200, 150}, ROUND[5] = {0, 0, 60, 160, 256};  // K2's, how far the fall goes from the middle to either side, 1024 for as much as one well of the screen, how many turns of it lie across 64 LEDs, of 256, how far all of it rises and sinks, and how much of the fall is a slope and how much is round, of 256
constexpr int32_t PITCH[5] = {2048, 2816, 3840, 5120, 7168}, WIDE_ = 60;  // K3's, how many LEDs the screen takes to come round, 256 to an LED, and how far along the diagonals a light hears, of 512 of those
constexpr int32_t HEAR[9] = {0, 150, 260, 360, 462, 420, 400, 600, 560}, GRID[9] = {1400, 1100, 900, 740, 610, 480, 280, 0, 0}, ROUGH[9] = {0, 0, 0, 0, 0, 420, 750, 900, 1100}, DRIFT = 5, CROSS = 7;  // K4's, how much a light makes of what it hears, how deep the wells of the screen are, how deep the grain that takes their place, and how far the two sheets of the grain slide in a step, 256 for two LEDs
constexpr int32_t INK[15] = {190, 252, 255, 80, 232, 255, 0, 165, 255, 0, 100, 220, 0, 65, 175};  // the colour of a light, from where the least is asked to where the most is
constexpr int32_t LOW_[4] = {-256, 512, 0, -512}, HIGH_[4] = {256, 1536, 1024, 512}, FAST[4] = {10, 16, 10, 12};

float layK = 0.0f, fallK = 2.0f, pitchK = 0.0f, hearK = 0.06f;  // where the Lab opens them

static int8_t u_[N_], lo[HW * HH], pot[HW * HH];
static uint8_t tint[N_], shade[64 * 16 * 3], tt[2 * SPAN + 1];
static int32_t sine[256], ln[HH + 2 * PAD], raw[HW], rows[3 * W_], dr[W_], px[DIAG], py[DIAG], ax[W_], by_[H_], ft[2 * SPAN + 1], k_[4];
static int32_t us_ = 0, turn_ = 0, breath_ = 0, drift = 0, cross = 0, side_ = 256, goal_ = 256, loose = 0;
static bool first = true, ask = false, odd = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
template <int M> static int32_t pick(const int32_t (&stops)[M], int32_t at, int32_t bits) {
  const int32_t i = at >> bits < M - 2 ? at >> bits : M - 2;
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits);
}
static int32_t wave(int32_t a) {  // 16384 for one
  const int32_t i = (a >> 8) & 255, z = sine[i];
  return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8);
}

// The coarse copy smoothed once, every place with the four next to it, and what goes off one edge comes on at the other
static void soft() {
  for (int32_t y = 0; y < HH; y++) {
    for (int32_t x = 0; x < HW; x++) ln[x] = lo[y * HW + x];
    for (int32_t x = 0; x < HW; x++) lo[y * HW + x] = (int8_t)((ln[(x + HW - 1) & (HW - 1)] + 2 * ln[x] + ln[(x + 1) & (HW - 1)] + 2) >> 2);
  }
  for (int32_t x = 0; x < HW; x++) {
    for (int32_t y = 0; y < HH; y++) ln[y] = lo[y * HW + x];
    for (int32_t y = 0; y < HH; y++) lo[y * HW + x] = (int8_t)((ln[(y + HH - 1) & (HH - 1)] + 2 * ln[y] + ln[(y + 1) & (HH - 1)] + 2) >> 2);
  }
}

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t t = 0; t < 64; t++) {  // the colour by how much is asked, and how much of it shows by how far the light is on
    const int32_t at = t * 1024 / 63, j = at >> 8 < 3 ? at >> 8 : 3, f = at - (j << 8);
    for (int32_t v = 0; v < 16; v++) for (int32_t z = 0; z < 3; z++) shade[(t * 16 + v) * 3 + z] = (uint8_t)((((INK[j * 3 + z] * (256 - f) + INK[j * 3 + 3 + z] * f) >> 8) * (v * (30 - v) * 256 / 225)) >> 8);
  }
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  memset(tint, 0, sizeof tint);
  us_ = 0, breath_ = 0, drift = 0, cross = 0, side_ = 256, goal_ = 256, loose = 0, first = true, ask = false, odd = false;
  uint32_t r = esp_random();
  for (int32_t p = 0; p < N_; p++) r = r * 1664525u + 1013904223u, u_[p] = (int8_t)((int32_t)(r >> 24) - 128);  // every light starts somewhere of its own
  turn_ = (int32_t)(esp_random() >> 16);  // the fall starts turned any way
  r = esp_random();  // and the grain is another one every time: every place a number of its own, less what is left of them when they are smoothed far
  for (int32_t p = 0; p < HW * HH; p++) r = r * 1664525u + 1013904223u, lo[p] = (int8_t)((int32_t)(r >> 24) - 128);
  soft();
  memcpy(pot, lo, sizeof pot);
  for (int32_t i = 0; i < 3; i++) soft();
  for (int32_t p = 0; p < HW * HH; p++) pot[p] = (int8_t)clip((pot[p] - lo[p]) * 3, -127, 127), lo[p] = 0;
}

// The mean along one diagonal of `len` places of the coarse copy, over `r` 256ths of a step to either side, with the ends mirrored
static void box(int32_t at, int32_t stride, int32_t len, int32_t r) {
  const int32_t n = r >> 8, f = r & 255, den = 256 * (2 * n + 1) + 2 * f, rec = (16777216 + (den >> 1)) / den;
  for (int32_t j = 0, p = at; j < len; j++, p += stride) ln[PAD + j] = lo[p];
  for (int32_t j = 1; j <= n + 1; j++) ln[PAD - j] = ln[PAD + (j < len ? j : len) - 1], ln[PAD + len - 1 + j] = ln[PAD + (len > j ? len - j : 0)];
  int32_t sum = 0;
  for (int32_t d = -n; d <= n; d++) sum += ln[PAD + d];
  for (int32_t j = 0; j < len; j++, at += stride) {
    lo[at] = (int8_t)(((sum + (((ln[PAD + j - n - 1] + ln[PAD + j + n + 1]) * f) >> 8)) * rec + 32768) >> 16);
    sum += ln[PAD + j + n + 1] - ln[PAD + j - n];
  }
}
// One row of the panel, every light added to the one on its left and the one on its right
static void three(int32_t y, int32_t to) {
  const int8_t* const v = u_ + y * W_;
  int32_t* const o = rows + to;
  o[0] = 2 * v[0] + v[1], o[W_ - 1] = v[W_ - 2] + 2 * v[W_ - 1];
  for (int32_t x = 1; x < W_ - 1; x++) o[x] = v[x - 1] + v[x] + v[x + 1];
}
static void step(const int32_t* want) {
  const int32_t lay0 = k_[0], pitch0 = k_[2];
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 8; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST[i], FAST[i]); }
  if (k_[0] != lay0 || k_[2] != pitch0) loose = least(LOOSE, loose + 2);
  else if (loose) loose--;
  if (ask) { ask = false; if (side_ == goal_) goal_ = -goal_; }
  if (side_ != goal_) side_ += side_ < goal_ ? 8 : -8;
  turn_ = (turn_ + SPIN) & 65535, breath_ = (breath_ + BREATH) & 65535, drift = (drift + DRIFT) & (256 * HH - 1), cross = (cross + CROSS) & (256 * HW - 1);
  const int32_t lay = k_[0], L = pick(PITCH, k_[2], 8), heard = pick(HEAR, k_[3] + 512, 7), deep = pick(GRID, k_[3] + 512, 7), rough = pick(ROUGH, k_[3] + 512, 7);
  const int32_t hold = least(256, (deep * 107) >> 8), hear = heard - ((((heard * loose) >> 4) * hold) >> 8), grid = deep + ((deep * loose * 77) >> 10);  // while the screen moves under them the lights let go, and the screen bites harder
  const int32_t lean = (((wave(2 * turn_) * LEAN) >> 14) * ((least(heard, 462) * 142) >> 8)) >> 8, up = ((lay < 0 ? pick(CROSSED, lay + 256, 6) : 256) * (256 - lean)) >> 8, down = 256 + lean, K = 16777216 / L, wide = lay > 0 ? (K * pick(SPREAD, lay, 6)) >> 8 : 0, reach = (L * WIDE_) >> 9;
  for (int32_t i = 0; i < DIAG; i++) {  // the wells of the screen, ruled along one diagonal and along the other, and K1 past the middle spreads both rulings toward the bottom of the panel
    const int32_t j = DIAG - 1 - i;
    px[i] = -((((wave(16384 + (i - 96) * K - (i * i - 9216) * wide / 380) * grid) >> 14) * up) >> 8), py[i] = -((((wave(16384 + (i - 95) * K + (j * j - 9025) * wide / 380) * grid) >> 14) * down) >> 8);
  }
  const int32_t all = (((wave(breath_) * pick(HEAVE, k_[1] - 512, 8)) >> 14) * side_) >> 8, swell = (pick(SWELL, k_[1] - 512, 8) * side_) >> 8, fold = pick(FOLD, k_[1] - 512, 8), lin = pick(LIN, k_[1] - 512, 8), round = pick(ROUND, k_[1] - 512, 8), bowl = (round * 155) >> 8, cs = wave(turn_ + 16384), sn = wave(turn_);
  for (int32_t x = 0; x < W_; x++) ax[x] = (((2 * x - 63) * cs) >> 8) * lin + (2 * x - 63) * (2 * x - 63) * bowl;  // the fall is a slope that turns, and K2 below the opening bends it round a middle
  for (int32_t y = 0; y < H_; y++) by_[y] = (((2 * y - 127) * sn) >> 8) * lin + (2 * y - 127) * (2 * y - 127) * bowl + (SPAN << 14) - round * 6080;
  for (int32_t i = 0; i <= 2 * SPAN; i++) ft[i] = all + ((wave((i - SPAN) * 2 * fold) * swell) >> 14), tt[i] = (uint8_t)clip((ft[i] + 1536) / 48, 0, 63);  // how much light is asked for along the fall, 1024 for as much as one well holds back, and the colour that goes with it
  odd = !odd;
  if (hear && odd) {  // the wide reach, on a copy with a quarter of the lights, and every other step is often enough for it
    for (int32_t y = 0; y < HH; y++) {
      const int8_t* v = u_ + y * 2 * W_;
      for (int32_t x = 0; x < HW; x++, v += 2) raw[x] = v[0] + v[1] + v[W_] + v[W_ + 1];
      for (int32_t x = 0; x < HW; x++) lo[y * HW + x] = (int8_t)((raw[x ? x - 1 : 0] + 2 * raw[x] + raw[x < HW - 1 ? x + 1 : HW - 1] + 8) >> 4);
    }
    for (int32_t c = 0; c < HD; c++) { const int32_t x = c < HH ? 0 : c - HH + 1; box((c - x) * HW + x, 1 - HW, (c < HW ? c : HW - 1) - x + 1, reach); }  // up one diagonal
    for (int32_t c = 0; c < HD; c++) { const int32_t x = c < HH ? 0 : c - HH + 1, y = c < HH ? HH - 1 - c : 0; box(y * HW + x, HW + 1, least(HW - x, HH - y), reach); }  // and down the other
  }
  three(0, 0);
  for (int32_t y = 0, p = 0, a = 0, c = 0; y < H_; y++) {  // the near reach is the eight round a light and itself, as they stood before this step
    const int32_t b = y < H_ - 1 ? (a == c ? W_ : 3 * W_ - a - c) : c, e = by_[y];
    const int8_t* const q = lo + (y >> 1) * HW;
    if (y < H_ - 1) three(y + 1, b);
    const int32_t* const o = px + y;
    const int32_t* const t = py + 127 - y;
    for (int32_t x = 0; x < W_; x++) {  // what is asked, the screen, and what is heard
      const int32_t i = (ax[x] + e) >> 14;
      dr[x] = ft[i] + o[x] + t[x] + (((rows[a + x] + rows[c + x] + rows[b + x] - 9 * q[x >> 1]) * hear) >> 8), tint[p + x] = tt[i];
    }
    if (rough) {  // the grain, two sheets of it that slide over one another, one down the panel and one across
      if (!(y & 1)) {
        const int32_t n = drift >> 8, f = drift & 255, v = cross >> 8, g = cross & 255;
        const int8_t* const ra = pot + (((y >> 1) + n) & (HH - 1)) * HW;
        const int8_t* const rb = pot + (((y >> 1) + n + 1) & (HH - 1)) * HW;
        const int8_t* const rc = pot + (((y >> 1) + 23) & (HH - 1)) * HW;
        for (int32_t x = 0; x < HW; x++) raw[x] = (((ra[x] * (256 - f) + rb[x] * f + rc[(x + v) & (HW - 1)] * (256 - g) + rc[(x + v + 1) & (HW - 1)] * g) >> 8) * rough) >> 6;
      }
      for (int32_t x = 0; x < W_; x++) dr[x] += raw[x >> 1];
    }
    for (int32_t x = 0; x < W_; x++, p++) u_[p] = (int8_t)clip(u_[p] + ((dr[x] * RATE + 1024) >> 11), -FULL_, FULL_);
    a = c, c = b;
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&layK, &fallK, &pitchK, &hearK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  if (first) { first = false; for (int32_t i = 0; i < PRE; i++) step(want); }
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0, p = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, p++) {
    const uint8_t* const c = shade + (tint[p] * 16 + ((u_[p] + FULL_) >> 4)) * 3;
    PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
  }
  PFCanvas::present();
}
}  // namespace DotGain
