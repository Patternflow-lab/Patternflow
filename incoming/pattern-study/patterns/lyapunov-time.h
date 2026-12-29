// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lyapunov Time
// Author:  patternflow-lab
// Lineage: original, pattern round 783, sheet 785
// Twin:    incoming/pattern-study/patterns/lyapunov-time.js (the JavaScript is the source of truth)
//
// The device's copy of Lyapunov Time, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every frame plays each of the 128 runs again from when they were alike,
// which is some 2000 meetings. A meeting takes five 32-bit divisions, or ten
// where a gap is about to close. Then an LED takes one look in a table.
//
// Only the knobs are floats, and libm is never called. The statics are under 4 KB.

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

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = 5, ONE = 1 << 20, RING = 1 << 14, SPEED = 540, HAIR = 420, MOST = 160, AHEAD = 650000, SOON = 1800000, TERM = 4000000, TORN = 8;
constexpr int32_t MASS[N_] = {10, 1, 13, 1, 9}, ALL = 34;  // three heavy ones and two light ones between them
constexpr int32_t INKS[2][5][3] = {{{0, 0, 0}, {50, 50, 66}, {132, 132, 152}, {214, 212, 220}, {255, 253, 250}}, {{0, 0, 0}, {70, 0, 28}, {206, 14, 60}, {255, 120, 96}, {255, 240, 220}}};  // ahead of the picked one, and behind it
constexpr int32_t LOW_[4] = {-256, 0, 0, 15}, HIGH_[4] = {256, 512, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TO[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // and as the knobs have them

float reachK = 0.0f, runsK = 2.0f, crowdK = 0.0f, leanK = 0.06f;  // where the Lab opens them

struct Runs {
  int32_t x[N_], v[N_], lean[N_], base, from, since;
};
static Runs sets[2];
static Runs* now_;
static Runs* was_;
static int32_t x_[N_], v_[N_], k_[4], lead_[N_], wall_[2][N_];
static int32_t tall_, lean_, span_, deep_, torn_;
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

static void run(const Runs& h, int32_t c) {  // the whole of one run from when they were all alike, 65536 to 1.05 s
  const int32_t d = (c * HAIR) >> 5;
  for (int32_t i = 0; i < N_; i++) x_[i] = h.x[i], v_[i] = h.v[i] + ((d * h.lean[i]) >> 8);
  for (int32_t n = 0, left = h.since >> 4; n < MOST; n++) {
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
static int32_t row(int32_t y) {  // which run is seen there: as there are fewer of them each takes up more lines
  return clip(64 + ((under((y - 64) * 256, tall_) * tall_ + (tall_ >> 1)) >> 8), 0, H_ - 1);
}
static inline int32_t kin(int32_t y, const Runs& h) { return ((y - h.from) * deep_) >> 2; }  // how unlike the picked one that run is, 256 to a line
static inline int32_t lay(int32_t c) { return (c * lean_) >> 8; }  // and how far it is pushed over, 16384 to the ring
static void pick() {  // one run is picked and the others take after it, and from there they part again
  Runs* const h = now_;
  Runs* const g = was_;
  const int32_t y = row(24 + roll(80));
  run(*h, kin(y, *h));
  int32_t e = 0, on = 0;
  for (int32_t i = 0; i < N_; i++) on += MASS[i] * v_[i];
  on /= ALL;
  for (int32_t i = 0; i < N_; i++) v_[i] -= on;  // and as many go one way as the other
  for (int32_t i = 0; i < N_; i++) e += MASS[i] * (v_[i] >> 9) * (v_[i] >> 9);
  const int32_t turns = under(x_[0], ONE) * ONE, pace = most(1, root((uint32_t)(e / ALL))), mid = roll(3) * 2;
  for (int32_t i = 0; i < N_; i++) {
    g->x[i] = x_[i] - turns, g->v[i] = (int32_t)((int64_t)v_[i] * SPEED / pace), g->lean[i] = 128 + roll(129);
    if (!roll(2)) g->lean[i] = -g->lean[i];
  }
  g->base = (((g->x[mid] + g->v[mid]) >> 6) + roll(3277) - 1638) & (RING - 1), g->from = y, g->since = AHEAD;  // one of the heavy ones is to cross the middle of the panel
  now_ = g, was_ = h;
}

void setup() {
  dice = esp_random() | 1u;
  now_ = &sets[0], was_ = &sets[1];
  for (Runs& h : sets) {
    h.base = 0, h.from = 64, h.since = 0;
    for (int32_t i = 0; i < N_; i++) h.x[i] = 0, h.v[i] = 0, h.lean[i] = 0;
  }
  for (int32_t i = 0; i < N_; i++) lead_[i] = 0;
  tall_ = 256, lean_ = 0, span_ = 104, deep_ = 1024, torn_ = 0;
  for (int32_t z = 0; z < 2; z++) for (int32_t i = 0; i < 256; i++) {
    const int32_t lit = 220 + ((i * 803) >> 8), j = lit >> 8, f = lit & 255;
    uint32_t v = 0;
    for (int32_t c = 0; c < 3; c++) v = v * 256 + (uint32_t)((INKS[z][j][c] * (256 - f) + INKS[z][least(4, j + 1)][c] * f) >> 8);
    ink[z * 256 + i] = v;
  }
  for (int32_t i = 0; i < N_; i++) {
    now_->x[i] = (int32_t)((int64_t)(i * 256 + 50 + roll(156)) * ONE / (N_ * 256)), now_->v[i] = 80000 + roll(260000);
    if (!roll(2)) now_->v[i] = -now_->v[i];
  }
  pick(), pick();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&reachK, &runsK, &crowdK, &leanK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM[i], TO[i], (TO[i] - FROM[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  tall_ = 8192 - ((k_[1] * 31) >> 1), lean_ = k_[3] - 15;
  span_ = 104 - ((k_[2] * 70) >> 8), deep_ = 1024 + k_[2] * 4;  // how many LEDs the ring takes up, and as it is seen from further off so are the runs
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  now_->since += us, was_->since += us;
  if (now_->since >= TERM || (now_->since > SOON && torn_ > TORN) || input.btnPressed[1]) pick();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t news = 24 + (now_->since - AHEAD) / 2500, all = span_ * 256, reach = k_[0] > 0 ? 256 + k_[0] * 2 : 256, dim = 31457280 / (span_ * reach);  // the news of who was picked goes 400 lines a second
  for (int32_t z = 0; z < 2; z++) {
    run(z ? *was_ : *now_, 0);
    for (int32_t i = 0; i < N_; i += 2) wall_[z][i] = x_[i] >> 6;
  }
  torn_ = 0;
  for (int32_t y = 0, last = -1, seen = -1; y < H_; y++) {
    const int32_t at = row(y), gap = at - now_->from, z = (gap < 0 ? -gap : gap) <= news ? 0 : 1;
    const Runs& h = z ? *was_ : *now_;
    if (at != last || z != seen) {
      const int32_t c = kin(at, h), off = h.base + lay(c);
      const bool same = z == seen;
      run(h, c), last = at, seen = z;
      for (int32_t u = 0; u < W_ * 3; u++) line_[u] = 0;
      for (int32_t i = 0; i < N_; i += 2) {  // light goes from where the picked one has it to where this one has it, and the two light ones are not shown
        const int32_t a = wall_[z][i], b = x_[i] >> 6, lead = clip(b - a, -RING, RING), wide = lead < 0 ? -lead : lead, part = lead - lead_[i];
        const bool ahead = b > a;
        const int32_t far = least(all - 256, (((wide * reach) >> 8) * span_) >> 6), tail = k_[0] < 0 ? most(384, (far * (256 + k_[0])) >> 8) : most(256, far);
        const int32_t front = ((((a - off) & (RING - 1)) * span_) >> 6) + 8192 + (ahead ? far : -far), left = ahead ? front - tail : front;
        if (same && (part < 0 ? -part : part) > (480 * tall_) >> 8) torn_++;  // lines next to each other no longer agree
        lead_[i] = lead;
        const uint32_t* const tone = ink + (ahead ? 0 : 256);
        for (int32_t lo = left - under(left + tail, all) * all; lo < W_ * 256; lo += all) {
          const int32_t hi = lo + tail, from = ahead ? hi - far : lo + far, end = least(W_, (hi + 255) >> 8);
          for (int32_t u = most(0, lo >> 8); u < end; u++) {
            const int32_t p = least(hi, u * 256 + 256) - most(lo, u * 256), way = u * 256 + 128 - from;
            const uint32_t t = tone[least(255, ((((way < 0 ? -way : way) * dim) >> 8) + wide * 5) >> 8)];  // the further apart the brighter
            uint8_t* const o = line_ + u * 3;
            o[0] += (((int32_t)(t >> 16) - o[0]) * p) >> 8, o[1] += (((int32_t)((t >> 8) & 255) - o[1]) * p) >> 8, o[2] += (((int32_t)(t & 255) - o[2]) * p) >> 8;
          }
        }
      }
    }
    const uint8_t* o = line_;
    for (int32_t u = 0; u < W_; u++, o += 3) PFCanvas::setPixel(u, y, o[0], o[1], o[2]);
  }
  PFCanvas::present();
}
}  // namespace LyapunovTime
