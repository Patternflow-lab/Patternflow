// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Detailed Balance
// Author:  patternflow-lab
// Lineage: original, pattern round 772, sheet 774. Lights that change places and never change in number are Kyozi Kawasaki's rule of 1966, how often one goes uphill is Nicholas Metropolis's of 1953, trading far off first and close by last is Donald Shell's way of sorting, of 1959, and a system is in detailed balance when every change is made as often backwards as forwards
// Twin:    incoming/pattern-study/patterns/detailed-balance.js (the JavaScript is the source of truth)
//
// The device's copy of Detailed Balance, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// COSTS
//
// Only the knobs are floats, and libm is never called. The lights are 8 KB, what
// is shown of them 16 KB, the ground 4 KB and the tables 3 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DetailedBalance {
const char* NAME = "Detailed Balance";
const char* const KNOB_LABELS[4] = {"Join", "Folds", "Dark", "Cells"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = FRAME_W * FRAME_H;
constexpr int32_t STEP = 33333, COLD = 25;  // thirty steps a second, and how far uphill a light goes for every thirty-second of e that it is less likely to
constexpr int32_t LOW_[4] = {0, 0, -256, 0}, HIGH_[4] = {768, 1536, 512, 256};
constexpr int32_t FAR_[4] = {1, 3, 5, 9};  // how many LEDs away a light may change places, the far ones first
constexpr int32_t EDGE[6] = {1, 3, 6, 10, 15, 22};  // where a strip ends, two LEDs to one
constexpr int32_t FOLD[7] = {300, 1000, 2200, 3200, 4400, 5700, 7200}, TALL[7] = {6000, 5000, 4300, 3800, 3300, 3000, 2800};  // K2's, how often the ground folds and how high it stands
constexpr int32_t DARK[4] = {0, 9000, 9000, 6500}, RUNG[4] = {512, 512, 1300, 3000};  // K3's, how deep the pit is that the dark lies in, and how close one is to the next, 65536 LEDs to one
constexpr int32_t GOLD[15] = {0, 0, 0, 46, 20, 2, 178, 98, 14, 248, 194, 92, 255, 246, 218}, BLUE[15] = {0, 0, 0, 8, 8, 70, 28, 40, 206, 98, 128, 255, 214, 224, 255};  // from a light of middling weight, which is black, to the heaviest and the lightest

float joinK = 0.0f, foldsK = 2.0f, darkK = 0.0f, cellsK = 0.06f;  // where the Lab opens them

static int16_t sine[256], odds[320], hill[33 * 65], pit[152];
static uint8_t gold[128][3], blue[128][3], strip[33];
static uint8_t light[N_], warm[N_], cool[N_];  // the lights, and how much of each colour an LED shows
static int32_t now_[4];
static int32_t us_, turn_, drift_, sway_, beat_, climb_, over_, tick_;
static uint32_t dice_;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t pick(const int32_t* stops, int32_t last, int32_t at) { const int32_t i = least(last, at >> 8); return stops[i] + (((stops[i + 1] - stops[i]) * (at - i * 256)) >> 8); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8); }  // 16384 for one
static inline uint32_t roll() { return dice_ = dice_ * 1664525u + 1013904223u; }
template <class T> static void shuffle(T* t, int32_t n) { for (int32_t i = n - 1; i > 0; i--) { const uint32_t j = ((roll() >> 16) * (uint32_t)(i + 1)) >> 16; const T v = t[i]; t[i] = t[j], t[j] = v; } }

void setup() {
  us_ = 0, turn_ = 3000, drift_ = 0, sway_ = 0, beat_ = 0, climb_ = 0, over_ = 0, tick_ = 0, first = true;
  dice_ = esp_random();
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int16_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t i = 0, e = 65535, m = 0; i < 256; i++) {  // how far uphill each roll of the dice lets a light go
    while (e > 65408 - i * 256) e = (int32_t)(((int64_t)e * 63520) >> 16), m++;
    odds[i] = (int16_t)(-m * COLD - 1);
  }
  shuffle(odds, 256);
  for (int32_t i = 0; i < 64; i++) odds[256 + i] = odds[i];
  for (int32_t q = 0, n = 0; q < 33; q++) { if (n < 6 && q == EDGE[n]) n++; strip[q] = (uint8_t)n; }
  for (int32_t i = 0; i < 128; i++) for (int32_t z = 0; z < 3; z++) {
    const int32_t j = (i >> 5) * 3 + z, f = i & 31;
    gold[i][z] = (uint8_t)(GOLD[j] + (((GOLD[j + 3] - GOLD[j]) * f) >> 5)), blue[i][z] = (uint8_t)(BLUE[j] + (((BLUE[j + 3] - BLUE[j]) * f) >> 5));
  }
  for (int32_t i = 0; i < N_; i++) light[i] = (uint8_t)(i & 255), warm[i] = cool[i] = 0;  // these are the lights there are
  shuffle(light, N_);
}

// The ground, at every other LED. Heavy lights go to where it is high in this table, which is downhill. The pit is for the dark ones
static void lay() {
  const int32_t c = wave(turn_ + 16384), n = wave(turn_), fold = pick(FOLD, 5, now_[1]), tall = pick(TALL, 5, now_[1]), px = wave(sway_) >> 10, py = wave(sway_ * 3 + 9000) >> 9;
  const int32_t slip = ((768 - now_[0]) * 128) / 3;  // how far out of step a strip is with the one beside it, half a fold at the most
  const int32_t grid = most(0, now_[3] - 15), cells = least(256, grid * 5), keep = 256 - ((cells * 240) >> 8), deep = (cells * 5000) >> 8, across = 1000 + ((grid * 4900) >> 8), up = (across * 5) >> 3;
  int16_t* to = hill;
  for (int32_t r = 0; r < 65; r++) {
    const int32_t y = 4 * r - 111 - py, B = (r - 28) * up;
    for (int32_t q = 0; q < 33; q++) {
      const int32_t x = 4 * q - 63 - px, saddle = (x * y * c + ((y * y - x * x) >> 1) * n) >> 14, A = (q - 16) * across;
      const int32_t ground = (wave(((saddle * fold) >> 8) + drift_ + slip * (strip[q] - 4)) * tall) >> 14, board = cells ? ((wave(A + B + sway_ * 9) + wave(B - A + drift_ * 5)) * deep) >> 15 : 0;
      *to++ = (int16_t)(((ground * keep) >> 8) + board);
    }
  }
  const int32_t dark = pick(DARK, 2, now_[2] + 256), rung = pick(RUNG, 2, now_[2] + 256);
  for (int32_t y = 0; y < 152; y++) pit[y] = (int16_t)((wave((y - 72) * rung + climb_) * dark) >> 14);
}

// Every light in p meets the one in the same place in q, and they change places if that is downhill or if the dice say so
template <int32_t n> static inline void meet(uint8_t* __restrict p, uint8_t* __restrict q, const int16_t* __restrict slope, const int16_t* __restrict sink, const int16_t* __restrict dice) {
  for (int32_t i = 0; i < n; i++) {
    const int16_t a = p[i], b = q[i], c = (int16_t)(a - 128), d = (int16_t)(b - 128), by = (int16_t)(a - b), dark = (int16_t)((c < 0 ? -c : c) - (d < 0 ? -d : d));
    const uint8_t swap = (uint8_t)((a ^ b) & ((int32_t)by * slope[i] + (int32_t)dark * sink[i] > dice[i] ? 255 : 0));
    p[i] ^= swap, q[i] ^= swap;
  }
}

// Every LED is paired with the one so far below it, and each pair may change places once
static void tradeDown(int32_t far, int32_t odd) {
  int16_t slope[W_], sink[W_];
  for (int32_t b = odd * far; b < H_ - far; b += 2 * far) for (int32_t y = b; y < least(b + far, H_ - far); y++) {
    const int16_t *const here = hill + (y >> 1) * 33, *const there = hill + ((y + far + (far == 1)) >> 1) * 33, *const pits = pit + y;
    for (int32_t g = 0; g < W_ / 2; g++) {
      const int16_t* const z = pits + 2 * strip[g];
      slope[2 * g] = slope[2 * g + 1] = (int16_t)(there[g] - here[g]), sink[2 * g] = sink[2 * g + 1] = (int16_t)(z[far] - z[0]);
    }
    uint8_t* const p = light + y * W_;
    meet<W_>(p, p + far * W_, slope, sink, odds + (roll() >> 24));
  }
}

// And with the one so far to its right. The pairs of a row are laid side by side first
static void tradeAcross(int32_t far, int32_t odd) {
  uint8_t at[2][32], from[2][32], to[2][32], near[2][32], off[2][32], p[32], q[32];  // which LEDs, where the ground is under each of the two, and how much lower the pit lies there
  int32_t many[2] = {0, 0};
  for (int32_t o = 0; o < 2; o++) for (int32_t e = o * far; e < W_ - far; e += 2 * far) for (int32_t x = e; x < least(e + far, W_ - far); x++) {
    const int32_t i = many[o]++, g = x >> 1, h = (x + far + (far == 1)) >> 1;
    at[o][i] = (uint8_t)x, from[o][i] = (uint8_t)g, to[o][i] = (uint8_t)h, near[o][i] = (uint8_t)(2 * strip[g]), off[o][i] = (uint8_t)(2 * strip[h]);
  }
  int16_t slope[32] = {}, sink[32] = {}, dice[32] = {};
  for (int32_t i = 0; i < 32; i++) p[i] = q[i] = 0;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t o = (odd + y) & 1, n = many[o];
    const int16_t *const cut = odds + (roll() >> 24), *const here = hill + (y >> 1) * 33, *const pits = pit + y;
    const uint8_t *const x = at[o], *const g = from[o], *const h = to[o], *const a = near[o], *const b = off[o];
    uint8_t *const row = light + y * W_, *const next = row + far;
    for (int32_t i = 0; i < n; i++) p[i] = row[x[i]], q[i] = next[x[i]], dice[i] = cut[x[i]], slope[i] = (int16_t)(here[h[i]] - here[g[i]]), sink[i] = (int16_t)(pits[b[i]] - pits[a[i]]);
    meet<32>(p, q, slope, sink, dice);
    for (int32_t i = 0; i < n; i++) row[x[i]] = p[i], next[x[i]] = q[i];
  }
}

static void trades() {
  tick_ = (tick_ + 1) & 1023;
  for (int32_t n = 3; n >= 0; n--) {
    tradeDown(FAR_[n], tick_ & 1);
    if (n != 3 - (tick_ >> 1 & 1)) tradeAcross(FAR_[n], tick_ & 1);  // across there is less far to go, and one of the two long ways is enough
  }
}

static void step(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) now_[i] += clip(want[i] - now_[i], -32, 32);
  beat_ = (beat_ + 180) & 65535, sway_ = (sway_ + 46) & 65535, drift_ = (drift_ + 220 + (over_ ? 2048 : 0)) & 65535, climb_ = (climb_ + 240) & 65535;
  turn_ = (turn_ + 48 + (most(0, wave(beat_)) >> 6)) & 65535;
  if (over_) over_--;
  lay(), trades();
  const int32_t t = tick_ * 5;
  for (int32_t i = 0; i < N_; i++) {  // what an LED shows follows the light it holds, an eighth of the way in a step, or it would flicker
    const int32_t v = light[i], o = (i * 5 + (i >> 6) * 3 + t) & 7, g = most(v - 128, 0), b = most(127 - v, 0);
    warm[i] = (uint8_t)(warm[i] + ((g - warm[i] + o) >> 3)), cool[i] = (uint8_t)(cool[i] + ((b - cool[i] + o) >> 3));
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&joinK, &foldsK, &darkK, &cellsK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) now_[i] = want[i];
  }
  if (first) {  // it opens with the lights already where the ground wants them
    lay();
    for (int32_t n = 0; n < 24; n++) trades();
    for (int32_t i = 0; i < N_; i++) warm[i] = (uint8_t)most(0, light[i] - 128), cool[i] = (uint8_t)most(0, 127 - light[i]);
  }
  first = false;
  if (input.btnPressed[0]) over_ = 16;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0, i = 0; y < FRAME_H; y++) for (int32_t x = 0; x < FRAME_W; x++, i++) {
    const uint8_t *const p = gold[warm[i]], *const q = blue[cool[i]];
    PFCanvas::setPixel(x, y, (uint8_t)least(255, p[0] + q[0]), (uint8_t)least(255, p[1] + q[1]), (uint8_t)least(255, p[2] + q[2]));
  }
  PFCanvas::present();
}
}  // namespace DetailedBalance
