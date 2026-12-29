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
// Cost. A step comes thirty times a second. It lays the ground at 2145 places,
// goes over the panel seven times offering trades, and moves what is shown of
// every light. Whether two lights trade is a coin toss no branch can guess, so
// the trades have no branch, and the pairs of a row are laid side by side
// first. That is estimated at 11 ms on the board, from the time a PC takes.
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
const char* const KNOB_LABELS[4] = {"Bend", "Folds", "Strips", "Cells"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = FRAME_W * FRAME_H;
constexpr int32_t STEP = 33333, COLD = 25;  // thirty steps a second, and how far uphill a light goes for every thirty-second of e that it is less likely to
constexpr int32_t LOW_[4] = {-256, 256, -256, 0}, HIGH_[4] = {512, 1792, 512, 256};
constexpr int32_t SWING[4] = {0, 40, 64, 92}, WIND[4] = {330, 330, 430, 700};  // K1's, how many half LEDs to each side, and how much of a swing goes by in two rows, 65536 to one
constexpr int32_t FOLD[7] = {300, 1700, 2700, 3500, 4300, 5100, 5800}, TALL[7] = {6000, 4300, 3700, 3400, 3200, 3000, 2800};  // K2's, how often the ground folds and how high it stands
constexpr int32_t WIDE[7] = {1500, 440, 256, 175, 125, 94, 72}, LOOSE[4] = {256, 256, 300, 400};  // K3's, how much wider every strip is than the one before it, 32 to an LED, and what K1 stretches that by, 256 to one, for a curl wants wide strips
constexpr int32_t TILT[4] = {-60, 12, 90, 200};  // K1's too, how many rows higher the dark band is at the right edge than at the left
constexpr int32_t LAP[4] = {184, 184, 80, 30}, FINE[7] = {256, 256, 256, 220, 180, 140, 110}, EASE[7] = {256, 256, 200, 160, 130, 110, 96};  // the finer the picture the slower it goes, or the lights would never catch up: the swing under K1 and K3, the turning under K2
constexpr int32_t GOLD[15] = {0, 0, 0, 14, 5, 0, 132, 62, 6, 246, 176, 66, 255, 244, 212}, BLUE[15] = {0, 0, 0, 2, 2, 22, 14, 22, 160, 76, 108, 252, 206, 220, 255};  // from a light of middling weight, which is black, to the heaviest and the lightest

float bendK = 0.0f, foldsK = 2.0f, stripsK = 0.0f, cellsK = 0.06f;  // where the Lab opens them

static int16_t sine[256], odds[320], hill[33 * 65], pit[268];
static uint8_t gold[128][3], blue[128][3], strip[160], lean[33];
static uint8_t light[N_], warm[N_], cool[N_];  // the lights, and how much of each colour an LED shows
static int32_t now_[4];
static int32_t us_, turn_, drift_, sway_, beat_, climb_, over_, tick_, busy_, lap_;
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
  us_ = 0, turn_ = 3000, drift_ = 0, sway_ = 0, beat_ = 0, climb_ = 0, over_ = 0, tick_ = 0, busy_ = 0, lap_ = 20000, first = true;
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
  for (int32_t i = 0; i < 128; i++) for (int32_t z = 0; z < 3; z++) {
    const int32_t j = (i >> 5) * 3 + z, f = i & 31;
    gold[i][z] = (uint8_t)(GOLD[j] + (((GOLD[j + 3] - GOLD[j]) * f) >> 5)), blue[i][z] = (uint8_t)(BLUE[j] + (((BLUE[j + 3] - BLUE[j]) * f) >> 5));
  }
  for (int32_t i = 0; i < N_; i++) light[i] = (uint8_t)(i & 255), warm[i] = cool[i] = 0;  // these are the lights there are
  shuffle(light, N_);
}

// The ground, at every other LED. Heavy lights go to where it is high in this table, which is downhill. The pit is for the dark ones
static void lay() {
  const int32_t c = wave(turn_ + 16384), n = wave(turn_), fold = pick(FOLD, 5, now_[1] - 256), tall = pick(TALL, 5, now_[1] - 256), px = wave(sway_) >> 10, py = wave(sway_ * 3 + 9000) >> 9;
  const int32_t swing = pick(SWING, 2, now_[0] + 256), wind = pick(WIND, 2, now_[0] + 256), wide = (pick(WIDE, 5, (now_[2] + 256) * 2) * pick(LOOSE, 2, now_[0] + 256)) >> 8;
  for (int32_t i = 0, n = 0, end = wide; i < 94; i++) {  // the narrowest strip has its middle here, and to both sides of it they get wider
    while (i * 32 >= end) end += wide * (++n + 1);
    strip[66 + i] = (uint8_t)(n & 1);
    if (i < 66) strip[65 - i] = (uint8_t)(n & 1);
  }
  const int32_t grid = most(0, now_[3] - 15), cells = least(256, grid * 9), keep = 256 - ((cells * 240) >> 8), deep = (cells * 5000) >> 8, across = 1300 + ((grid * 4700) >> 8), up = (across * 5) >> 3;
  int16_t* at = hill;
  for (int32_t r = 0; r < 65; r++) {
    const int32_t y = 4 * r - 111 - py, B = (r - 28) * up, to = (wave(r * wind + lap_) * swing) >> 14;
    for (int32_t q = 0; q < 33; q++) {
      const int32_t u = 4 * q - 64 + to, x = u - px, saddle = (x * y * c + ((y * y - x * x) >> 1) * n) >> 14, A = (q - 16) * across;
      const int32_t ground = (wave(((saddle * fold) >> 8) + drift_ + strip[(u >> 1) + 78] * 32768) * tall) >> 14, board = cells ? ((wave(A + B + sway_ * 9) + wave(B - A + drift_ * 5)) * deep) >> 15 : 0;
      *at++ = (int16_t)(((ground * keep) >> 8) + board);
    }
  }
  const int32_t tilt = pick(TILT, 2, now_[0] + 256);
  for (int32_t q = 0; q < 33; q++) lean[q] = (uint8_t)(((q * tilt) >> 5) & 127);  // the band comes round again every 128 rows
  for (int32_t y = 0; y < 268; y++) pit[y] = (int16_t)((wave((y - 72) * 512 + climb_) * 12000) >> 14);  // one over the height of the panel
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
      const int16_t* const z = pits + lean[g];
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
    at[o][i] = (uint8_t)x, from[o][i] = (uint8_t)g, to[o][i] = (uint8_t)h, near[o][i] = lean[g], off[o][i] = lean[h];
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

// Far away first and close by last. The distances change from step to step, or lights would only ever meet the same few
static void trades() {
  tick_ = (tick_ + 1) & 1023;
  const int32_t o = tick_ & 1, u = (tick_ >> 1) & 1, v = (tick_ >> 2) & 1;
  tradeDown(v ? 7 : 11, o), tradeAcross(u ? 5 : 9, o), tradeDown(v ? 4 : 5, o), tradeDown(v ? 2 : 3, o), tradeAcross(v ? 2 : 3, o), tradeDown(1, o), tradeAcross(1, o);
}

static void step(const int32_t* want) {
  busy_ = most(0, busy_ - 1);
  for (int32_t i = 0; i < 4; i++) { if (want[i] != now_[i]) busy_ = 12; now_[i] += clip(want[i] - now_[i], -32, 32); }
  beat_ = (beat_ + 180) & 65535, sway_ = (sway_ + 46) & 65535, drift_ = (drift_ + 220 + (over_ ? 2048 : 0)) & 65535, climb_ = (climb_ + 240) & 65535;
  turn_ = (turn_ + (((48 + (most(0, wave(beat_)) >> 6)) * pick(EASE, 5, now_[1] - 256)) >> 8)) & 65535;
  lap_ = (lap_ + ((pick(LAP, 2, now_[0] + 256) * pick(FINE, 5, (now_[2] + 256) * 2)) >> 8)) & 65535;
  if (over_) over_--, busy_ = 12;
  lay(), trades();
  const int32_t t = tick_ * 5, soft = busy_ ? 3 : 4, all = (1 << soft) - 1;
  for (int32_t i = 0; i < N_; i++) {  // what an LED shows follows the light it holds, a sixteenth of the way in a step and an eighth while a knob turns, or it would flicker
    const int32_t v = light[i], o = (i * 5 + (i >> 6) * 3 + t) & all, g = most(v - 128, 0), b = most(127 - v, 0);
    warm[i] = (uint8_t)(warm[i] + ((g - warm[i] + o) >> soft)), cool[i] = (uint8_t)(cool[i] + ((b - cool[i] + o) >> soft));
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &foldsK, &stripsK, &cellsK};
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
