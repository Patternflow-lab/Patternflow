// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Molecular Chaos
// Author:  patternflow-lab
// Lineage: original, pattern round 783, sheet 785
// Twin:    incoming/pattern-study/patterns/molecular-chaos.js (the JavaScript is the source of truth)
//
// The device's copy of Molecular Chaos, in the form Pattern Lab's C++ export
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

namespace MolecularChaos {
const char* NAME = "Molecular Chaos";
const char* const KNOB_LABELS[4] = {"Hair", "Width", "Slant", "Runs"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = 5, ONE = 1 << 20, SPAN_ = 100 * 256, SPEED = 430, MOST = 160, TERM = 3600000, ROLL = 450000;
constexpr int32_t MASS[N_] = {8, 1, 20, 1, 7}, ALL = 37;  // three heavy ones and two light ones between them
constexpr int32_t GIRTH[N_] = {72, 14, 196, 12, 66};  // and how they share the width, 360 in all
constexpr int32_t INKS[2][5][3] = {{{0, 0, 0}, {0, 30, 36}, {0, 104, 110}, {40, 200, 180}, {226, 255, 240}}, {{0, 0, 0}, {44, 32, 22}, {138, 108, 76}, {230, 200, 150}, {255, 250, 236}}};  // on its way to the right, and to the left
constexpr int32_t LOW_[4] = {-256, 0, -256, 15}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM[4] = {-1.0f, 0.0f, -1.0f, 0.06f}, TO[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them

float hairK = 0.0f, widthK = 2.0f, slantK = 0.0f, runsK = 0.06f;  // where the Lab opens them

struct Runs {
  int32_t x[N_], v[N_], lean[N_], base, tilt, from, since;
};
static Runs sets[2];
static Runs* now_;
static Runs* was_;
static int32_t x_[N_], v_[N_], wide[N_], k_[4];
static int32_t join_, steep, hair, room;
static bool held;
static uint32_t ink[512], dice;
static uint16_t line_[W_ * 3];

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
  const int32_t d = ((c - h.from) * hair) >> 5;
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
static int32_t row(int32_t y) {  // which run is seen there: one line after another joins the line it is paired with, and then the pairs do
  const int32_t whole = join_ >> 8, turn = ((((y >> (whole + 1)) * 5 + 3) * 29) & 63) * 4, n = whole + (turn < (join_ & 255) ? 1 : 0), low = (1 << n) - 1;
  return (((y & ~low) | (22 & low)) - 64) * 256;
}
static inline int32_t aside(const Runs& h, int32_t c) { return h.base + (((((c - h.from) * h.tilt) >> 8) * steep) >> 8); }  // and how far to the side
static void pick() {  // one run is picked and the others take after it, and from there they part again
  Runs* const h = now_;
  Runs* const g = was_;
  const bool again = h->since < ROLL;  // a roll of taps holds them all in line with the same one, so that no LED goes bright and dark as fast as a hand can drum
  const int32_t near = row(24 + roll(80)), c = again ? h->from : near, at = aside(*h, c);
  run(*h, c);
  int32_t e = 0, on = 0;
  for (int32_t i = 0; i < N_; i++) on += MASS[i] * v_[i];
  on /= ALL;
  for (int32_t i = 0; i < N_; i++) v_[i] -= on;  // and as many go one way as the other
  for (int32_t i = 0; i < N_; i++) e += MASS[i] * (v_[i] >> 9) * (v_[i] >> 9);
  const int32_t turns = under(x_[0], ONE), pace = most(1, root((uint32_t)(e / ALL)));
  for (int32_t i = 0; i < N_; i++) {
    g->x[i] = x_[i] - turns * ONE, g->v[i] = (int32_t)((int64_t)v_[i] * SPEED / pace), g->lean[i] = 128 + roll(129);
    if (!roll(2)) g->lean[i] = -g->lean[i];
  }
  g->base = ((at - turns * room) % SPAN_ + SPAN_) % SPAN_, g->tilt = 90 + roll(110), g->from = c, g->since = 0;
  if (h->tilt > 0) g->tilt = -g->tilt;
  if (again) {
    g->tilt = h->tilt;
    for (int32_t i = 0; i < N_; i++) g->lean[i] = 0;
  }
  held = again, now_ = g, was_ = h;
}

void setup() {
  dice = esp_random() | 1u;
  now_ = &sets[0], was_ = &sets[1];
  for (Runs& h : sets) {
    h.base = 0, h.tilt = 0, h.from = 0, h.since = 0;
    for (int32_t i = 0; i < N_; i++) h.x[i] = 0, h.v[i] = 0, h.lean[i] = 0;
  }
  join_ = 0, steep = 256, hair = 0, room = 0, held = false;
  for (int32_t z = 0; z < 2; z++) for (int32_t i = 0; i < 256; i++) {
    const int32_t b = 255 - ((i * 243) >> 8), lit = b * b * 1023 / 65025, j = lit >> 8, f = lit & 255;
    uint32_t v = 0;
    for (int32_t c = 0; c < 3; c++) v = v * 256 + (uint32_t)((INKS[z][j][c] * (256 - f) + INKS[z][j + 1][c] * f) >> 8);
    ink[z * 256 + i] = v;
  }
  for (int32_t i = 0; i < N_; i++) {
    now_->x[i] = (int32_t)((int64_t)(i * 256 + 50 + roll(156)) * ONE / (N_ * 256)), now_->v[i] = 80000 + roll(260000);
    if (!roll(2)) now_->v[i] = -now_->v[i];
  }
  now_->base = roll(SPAN_), now_->tilt = roll(2) ? 1 : -1;
  pick(), pick(), now_->since = 500000;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&hairK, &widthK, &slantK, &runsK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM[i], TO[i], (TO[i] - FROM[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  hair = k_[0] < 0 ? 220 - ((((k_[0] * k_[0]) >> 8) * -k_[0] * 220) >> 16) : 220 + ((k_[0] * 400) >> 8), join_ = (k_[3] - 15) * 1280 / 241;
  steep = 256 + (k_[2] < 0 ? (k_[2] * 210) >> 8 : (k_[2] * 330) >> 8), room = SPAN_;
  const int32_t all = k_[1] < 512 ? 100 + ((k_[1] * 12934) >> 9) : 13034 + (((k_[1] - 512) * 7000) >> 9);
  for (int32_t i = 0; i < N_; i++) wide[i] = 280 + GIRTH[i] * all / 360, room -= wide[i];
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  now_->since += us, was_->since += us;
  if (now_->since >= (held ? ROLL : TERM) || input.btnPressed[3]) pick();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t news = 512 + now_->since * 8 / 125;  // the news of who was picked goes 250 lines a second
  int32_t per[N_];
  for (int32_t i = 0; i < N_; i++) per[i] = 16711680 / most(wide[i], 1500);
  const Runs* seen = nullptr;
  for (int32_t y = 0, last = 1 << 30; y < H_; y++) {
    const int32_t c = row(y), far = c - now_->from;
    const Runs* const h = (far < 0 ? -far : far) <= news ? now_ : was_;
    if (c != last || h != seen) {
      run(*h, c), last = c, seen = h;
      for (int32_t u = 0; u < W_ * 3; u++) line_[u] = 0;
      const int32_t at = aside(*h, c);
      for (int32_t i = 0, off = 0; i < N_; off += wide[i], i++) {
        const int32_t w = wide[i], z = off + (int32_t)(((int64_t)(x_[i] >> 8) * room) >> 12) - at;
        const uint32_t* const tone = ink + (v_[i] > 0 ? 0 : 256);
        for (int32_t a = z - under(z + w, SPAN_) * SPAN_; a < W_ * 256; a += SPAN_) {
          const int32_t b = a + w, end = least(W_, (b + 255) >> 8);
          for (int32_t u = most(0, a >> 8); u < end; u++) {
            const int32_t l = most(a, u * 256), r = least(b, u * 256 + 256), mid = (l + r) >> 1;
            const uint32_t lit = tone[((v_[i] > 0 ? b - mid : mid - a) * per[i]) >> 16];  // it is bright in front and goes dark towards its back
            uint16_t* const o = line_ + u * 3;
            o[0] += (uint16_t)(((lit >> 16) * (r - l)) >> 8), o[1] += (uint16_t)((((lit >> 8) & 255) * (r - l)) >> 8), o[2] += (uint16_t)(((lit & 255) * (r - l)) >> 8);
          }
        }
      }
    }
    const uint16_t* o = line_;
    for (int32_t u = 0; u < W_; u++, o += 3) PFCanvas::setPixel(u, y, (uint8_t)least(255, o[0]), (uint8_t)least(255, o[1]), (uint8_t)least(255, o[2]));
  }
  PFCanvas::present();
}
}  // namespace MolecularChaos
