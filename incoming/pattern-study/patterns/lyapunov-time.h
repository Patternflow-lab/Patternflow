// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lyapunov Time
// Author:  patternflow-lab
// Lineage: original, pattern round 783, sheet 785; two motions that start all but alike part at a rate that A. M. Lyapunov put a number to (1892), and his time is how long it is until nothing can be said of the one from the other. The bodies are hard rods on a ring, the gas that can be worked out on paper, and L. Boltzmann's molecular chaos (1872) is what is left of them after enough meetings. Sheet 762, Reversibility, played one such crowd backwards, and here that is only how the next lot is set out
// Twin:    incoming/pattern-study/patterns/lyapunov-time.js (the JavaScript is the source of truth)
//
// The device's copy of Lyapunov Time, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every frame plays each of the 128 lines again from when they were alike,
// which is some 800 meetings, 1000 with the knobs turned up, and 2700 at the most.
// Before a meeting each of the five gaps takes a 32-bit division, and a second
// one where it may be the next to close. After that a line is three spans of
// light, and an LED in one takes a multiplication and a look in a table.
//
// Only the knobs are floats, and libm is never called. The statics are 5.2 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LyapunovTime {
const char* NAME = "Lyapunov Time";
const char* const KNOB_LABELS[4] = {"Reach", "Runs", "Crowd", "Lean"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = 5, ONE = 1 << 20, RING = 1 << 14, SPEED = 240, HAIR = 900, MOST = 160, AHEAD = 400000, WIDE = 1000000, SHUT = 380000, REST = 420000, SOON = 1400000, TERM = 2600000, TORN = 1;
constexpr int32_t MASS[N_] = {10, 1, 13, 1, 9}, ALL = 34;  // three heavy ones and two light ones between them
constexpr int32_t INKS[2][5][3] = {{{0, 0, 0}, {50, 50, 66}, {132, 132, 152}, {214, 212, 220}, {255, 253, 250}}, {{0, 0, 0}, {70, 0, 28}, {206, 14, 60}, {255, 120, 96}, {255, 240, 220}}};  // ahead of the picked one, and behind it
constexpr int32_t LOW_[4] = {-256, 0, 0, 15}, HIGH_[4] = {256, 512, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TO[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // and as the knobs have them

float reachK = 0.0f, runsK = 2.0f, crowdK = 0.0f, leanK = 0.06f;  // where the Lab opens them

static int32_t x_[N_], v_[N_], x0_[N_], v0_[N_], hair_[N_], k_[4], wall_[3], was_[3];
static int16_t lead_[H_][3], gap_[H_][3], shown_[H_][3];
static int32_t base_, from_, since_, last_, shut_, lean_, span_, deep_, torn_;
static uint32_t ink[512], dice;
static uint8_t line_[W_ * 3];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t under(int32_t a, int32_t by) { return a >= 0 ? a / by : -((by - 1 - a) / by); }  // a division that rounds down
static int32_t roll(uint32_t n) {
  dice ^= dice << 13, dice ^= dice >> 17, dice ^= dice << 5;
  return (int32_t)((dice >> 8) % n);
}
static inline int32_t mid5(int32_t a, int32_t b, int32_t c, int32_t d, int32_t e) {
  const int32_t f = most(least(a, b), least(d, e)), g = least(most(a, b), most(d, e));
  return most(least(f, g), least(most(f, g), c));
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static inline int32_t until(int32_t gap, int32_t r, int32_t soon) {  // how long a gap lasts that closes at r, when that is sooner
  if (r <= 0) return soon;
  const uint32_t g = (uint32_t)most(0, gap) << 11, by = (uint32_t)r, q = g / by;  // in two steps, so that 32 bits will do
  if (q > (uint32_t)soon >> 5) return soon;
  return least(soon, (int32_t)((q << 5) + ((g - q * by) << 5) / by));
}

static void run(int32_t c, int32_t left) {  // the whole of one run from when they were all alike, 65536 to 1.05 s
  const int32_t d = (c * HAIR) >> 5;
  for (int32_t i = 0; i < N_; i++) x_[i] = x0_[i], v_[i] = v0_[i] + ((d * hair_[i]) >> 8);
  for (int32_t n = 0; n < MOST; n++) {
    int32_t soon = left, who = -1;
    for (int32_t i = 0; i < N_; i++) {  // the last of them runs into the first again, there are no walls
      const int32_t j = i ? i - 1 : N_ - 1, t = until(x_[i] - x_[j] + (i ? 0 : ONE), v_[j] - v_[i], soon);
      if (t < soon) soon = t, who = i;
    }
    for (int32_t i = 0; i < N_; i++) x_[i] += (int32_t)(((int64_t)v_[i] * soon) >> 16);
    left -= soon;
    if (who < 0) return;
    const int32_t a = who ? who - 1 : N_ - 1, both = 2 * (MASS[a] * v_[a] + MASS[who] * v_[who]) / (MASS[a] + MASS[who]);  // nothing is lost when two of them meet
    v_[a] = both - v_[a], v_[who] = both - v_[who];
  }
}
static inline int32_t mid(int32_t y, int32_t h) { return y / h * h * 256 + h * 128; }  // the middle of the block a line is in, 256 to a line
static int32_t row(int32_t y) {  // which run is seen there: blocks of 32 lines come apart into four each and those into single ones, and the pieces of one start out alike
  const bool fine = k_[1] > 255;
  const int32_t f = fine ? k_[1] * 2 - 512 : k_[1] * 2;
  return (mid(y, fine ? 8 : 32) * (512 - f) + mid(y, fine ? 1 : 8) * f) >> 9;
}
static inline int32_t kin(int32_t at) { return ((at - from_) * deep_) >> 10; }  // how unlike the picked one that run is, 256 to a line
static void pick(int32_t ago) {  // one run is picked, and what the others are ahead of it or behind it is what is seen from there on
  const int32_t y = 24 + roll(80), at = row(y);
  run(kin(at), since_ >> 4);
  int32_t e = 0, on = 0;
  for (int32_t i = 0; i < N_; i++) on += MASS[i] * v_[i];
  on /= ALL;
  for (int32_t i = 0; i < N_; i++) v_[i] -= on;  // as many go one way as the other
  for (int32_t i = 0; i < N_; i++) e += MASS[i] * (v_[i] >> 9) * (v_[i] >> 9);
  const int32_t pace = most(1, root((uint32_t)(e / ALL)));
  for (int32_t i = 0; i < N_; i++) x0_[i] = x_[i], v0_[i] = -(int32_t)((int64_t)v_[i] * SPEED / pace);
  run(0, ago >> 4);  // it is played backwards for a while, and the others are to have been like it since then
  const int32_t turns = under(x_[0], ONE) * ONE, odd = roll(2) * 4, way = roll(2) ? 1 : -1;
  for (int32_t i = 0; i < N_; i++) x0_[i] = x_[i] - turns, v0_[i] = -v_[i], hair_[i] = i == odd ? (128 + roll(129)) * way : (160 + roll(161)) * -way;  // one of the heavy ones is pushed the other way, or all of the light would lie to one side
  for (int32_t i = 0; i < 3; i++) {
    const int32_t it = shown_[y][i];
    for (int32_t u = 0; u < H_; u++) gap_[u][i] = (int16_t)clip(shown_[u][i] - it, -RING, RING);
  }
  from_ = at, since_ = ago, shut_ = 0;
}

void setup() {
  dice = esp_random() | 1u;
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  from_ = 16384, since_ = 0, lean_ = 0, span_ = 104, deep_ = 1024, torn_ = 0;
  for (int32_t i = 0; i < 3; i++) wall_[i] = 0, was_[i] = 0;
  for (int32_t y = 0; y < H_; y++) for (int32_t i = 0; i < 3; i++) lead_[y][i] = 0, gap_[y][i] = 0, shown_[y][i] = 0;
  for (int32_t z = 0; z < 2; z++) for (int32_t i = 0; i < 256; i++) {
    const int32_t lit = 220 + ((i * 803) >> 8), j = lit >> 8, f = lit & 255;
    uint32_t v = 0;
    for (int32_t c = 0; c < 3; c++) v = v * 256 + (uint32_t)((INKS[z][j][c] * (256 - f) + INKS[z][least(4, j + 1)][c] * f) >> 8);
    ink[z * 256 + i] = v;
  }
  for (int32_t i = 0; i < N_; i++) {
    x0_[i] = (int32_t)((int64_t)(i * 256 + 50 + roll(156)) * ONE / (N_ * 256)), v0_[i] = 80000 + roll(260000), hair_[i] = 0;
    if (!roll(2)) v0_[i] = -v0_[i];
  }
  base_ = roll(RING), pick(WIDE), last_ = shut_ = REST;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&reachK, &runsK, &crowdK, &leanK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM[i], TO[i], (TO[i] - FROM[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  lean_ = (k_[3] - 15) * (1220 - k_[3]) / 964, span_ = 26624 / (256 + ((((k_[2] * (1280 - k_[2])) >> 10) * 695) >> 8)), deep_ = 1024 + k_[2] * 2;  // how many LEDs the ring takes up, and as it is seen from further off so are the runs
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  since_ += us, last_ = least(last_ + us, REST), shut_ = least(shut_ + us, REST);
  const bool hit = input.btnPressed[1];
  if (hit && last_ >= REST) pick(WIDE), last_ = 0, shut_ = REST;  // they are wide apart in the frame it is pressed
  else if (hit) memcpy(gap_, shown_, sizeof(gap_)), shut_ = 0;  // in a quick roll of taps the next ones hold it where it is
  else if (since_ >= TERM || (since_ > SOON && torn_ > TORN)) pick(AHEAD);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t all = span_ * 256, reach = k_[0] > 0 ? 256 + k_[0] * 2 : 256, dim = 31457280 / (span_ * reach);
  const int32_t thin = k_[0] < 0 ? 256 + ((k_[0] * 256 - k_[0] * k_[0]) >> 9) : 256, t = most(0, SHUT - shut_) / 1485, shut = (t * t) >> 8;  // what they were apart when it was picked closes in 0.38 s
  run(0, since_ >> 4);
  for (int32_t i = 0; i < 3; i++) wall_[i] = x_[i * 2] >> 6;
  torn_ = 0;
  for (int32_t y = 0, last = -1; y < H_; y++) {
    const int32_t at = row(y);
    if (at != last) run(kin(at), since_ >> 4), last = at;
    for (int32_t i = 0; i < 3; i++) lead_[y][i] = (int16_t)clip((x_[i * 2] >> 6) - wall_[i], -RING, RING);
  }
  for (int32_t y = 0; y < H_; y++) {
    const int32_t off = base_ + (((y - 64) * deep_) >> 10) * lean_, a = most(0, y - 2), b = most(0, y - 1), c = least(H_ - 1, y + 1), d = least(H_ - 1, y + 2);  // how far that line is pushed over, 16384 to the ring, and the two lines on either side of it
    memset(line_, 0, sizeof(line_));
    for (int32_t i = 0; i < 3; i++) {  // light goes from where the picked one has it to where this one has it, and the two light ones are not shown
      const int32_t now = mid5(lead_[a][i], lead_[b][i], lead_[y][i], lead_[c][i], lead_[d][i]), step = now - was_[i];  // of the five lines round it the middle one, so that one stray line does not fray the edge
      if (y && (step < 0 ? -step : step) > 640) torn_++;  // lines next to each other no longer agree
      was_[i] = now;
      const int32_t it = now + (((gap_[y][i] - now) * shut) >> 8), wide = it < 0 ? -it : it;
      shown_[y][i] = (int16_t)it;
      const bool ahead = it > 0;
      const int32_t far = least(all - 256, (((wide * reach) >> 8) * span_) >> 6), tail = k_[0] < 0 ? most(384, (far * thin) >> 8) : most(256, far);
      const int32_t front = ((((wall_[i] - off) & (RING - 1)) * span_) >> 6) + 8192 + (ahead ? far : -far), left = ahead ? front - tail : front;
      const uint32_t* const tone = ink + (ahead ? 0 : 256);
      for (int32_t lo = left - under(left + tail, all) * all; lo < W_ * 256; lo += all) {
        const int32_t hi = lo + tail, from = ahead ? hi - far : lo + far, end = least(W_, (hi + 255) >> 8);
        for (int32_t u = most(0, lo >> 8); u < end; u++) {
          const int32_t p = least(hi, u * 256 + 256) - most(lo, u * 256), way = u * 256 + 128 - from;
          const uint32_t ton = tone[least(255, ((((way < 0 ? -way : way) * dim) >> 8) + wide * 5) >> 8)];  // the further apart the brighter
          uint8_t* const o = line_ + u * 3;
          if (p > 255) o[0] = (uint8_t)(ton >> 16), o[1] = (uint8_t)(ton >> 8), o[2] = (uint8_t)ton;  // most LEDs are covered whole
          else o[0] += (((int32_t)(ton >> 16) - o[0]) * p) >> 8, o[1] += (((int32_t)((ton >> 8) & 255) - o[1]) * p) >> 8, o[2] += (((int32_t)(ton & 255) - o[2]) * p) >> 8;
        }
      }
    }
    const uint8_t* o = line_;
    for (int32_t u = 0; u < W_; u++, o += 3) PFCanvas::setPixel(u, y, o[0], o[1], o[2]);
  }
  PFCanvas::present();
}
}  // namespace LyapunovTime
