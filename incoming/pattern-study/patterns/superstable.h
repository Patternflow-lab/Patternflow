// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Superstable
// Author:  patternflow-lab
// Lineage: original, pattern round 767; the population rule of R. May (1976) with its growth switched in turn between settings and drawn by its Lyapunov exponent (M. Markus and B. Hess, 1989), from memory, here kept running instead of drawn once, with a few rows starting afresh in every beat
// Twin:    incoming/pattern-study/patterns/superstable.js (the JavaScript is the source of truth)
//
// The device's copy of Superstable, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Thirty times a second every LED moves its number four times, in whole
// numbers with no divide. How firmly it has settled is a logarithm, read out of
// the way a float is written down, so no table and no libm is asked for it. Each
// LED's numbers are read and written back once. The first frame runs 60 beats.
//
// Only the knobs and that one product are floats. PFMem gives 64 KB for the LEDs'
// numbers. The light takes 8 KB, and the sines and the settings' logarithms 2 KB each. What
// the knobs do to the picture is worked out once a row.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_mem.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Superstable {
const char* NAME = "Superstable";
const char* const KNOB_LABELS[4] = {"Sway", "Order", "Twist", "Pleats"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_;
constexpr int32_t MID[3] = {13670, 12857, 12411}, ACROSS[3] = {6014, -3832, -797}, DOWN[3] = {-1313, -588, -7033}, DEEP[3] = {3690, 6039, -1194};  // the three settings in the middle of the panel, a quarter of the growth in 16384ths, and how much each changes from one LED to the next across, down and into the cut, in 256ths of that
constexpr int32_t SWING[3] = {140, 330, 380}, RATE[3] = {4618244, 5506368, 3869340};  // how far the cut drifts in, across and down, in sixteenths of an LED, and how much of a turn it makes in a beat
constexpr int32_t SWAY = 48, CLIMB = 7000000, WRING = 356, CREASE = 768, TURN = 614, SLIDE = 34;  // what the knobs come to at their ends: how many LEDs a swing goes to each side and how much of one it climbs in a beat, how far the top row is turned in 1024ths of a whole turn, how many more pleats, how far a slat turns over and how many LEDs it slides
constexpr uint8_t ORDER[20] = {2, 2, 2, 2, 0, 2, 0, 1, 2, 1, 0, 1, 2, 2, 1, 1, 0, 1, 0, 1};  // which setting each of the four moves of a beat takes, for each whole number of knob 2
constexpr int32_t BEAT = 33333, FULL = 1 << 30, START[2] = {32768, 13107}, LOST = 4000, QUICK = 12, HEAL = 48, HOLD = 2, REST = 15;  // thirty beats a second, the two numbers a tap starts them from, how unsettled it leaves them, how long the light keeps up after a knob has turned, how long more rows start again, how many beats a row waits for its light, and how long a tap has to be waited for
constexpr uint8_t INK[42] = {  // six steps of light and the grain in the dark, for the LEDs that settled the one way and for the other
  0, 0, 0, 44, 0, 20, 140, 0, 50, 240, 40, 90, 255, 170, 170, 255, 246, 240, 80, 5, 38,
  0, 0, 0, 0, 24, 34, 0, 80, 100, 20, 160, 176, 160, 232, 230, 244, 255, 254, 5, 48, 68,
};
constexpr int32_t LOW_[4] = {0, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256}, MOST[4] = {999, 96, 999, 999};  // where the knobs end, and how far each may go in a beat

float swayK = 0.0f, orderK = 2.0f, twistK = 0.0f, pleatsK = 0.06f;  // where the Lab opens them

static uint16_t *x_ = nullptr, *m_ = nullptr;  // each LED's number, and where it stands when a beat begins
static int16_t *e_ = nullptr, *was_ = nullptr;  // how settled it is, below nothing when it is, and what the last beat said of it
static uint32_t tint[1056][2];
static int16_t grow_[1024], sin_[1024];
static int32_t k_[4], to[4], ph[3], sway = 0, us = 0, quick = 0, heal = 0, next = 0, rest = 0;
static bool first = true, from = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t bits(float v) { int32_t b; __builtin_memcpy(&b, &v, 4); return b; }  // how a float is written down, which is its logarithm near enough
static inline float left(uint32_t w) { return (float)(int32_t)(FULL - w); }

void setup() {
  if (!x_) x_ = (uint16_t*)PFMem::alloc(N_ * 4 * sizeof(uint16_t));
  if (!x_) return;
  m_ = x_ + N_, e_ = (int16_t*)(m_ + N_), was_ = e_ + N_;
  for (int32_t i = 0; i < 1024; i++) grow_[i] = (int16_t)((bits((float)(i ? i : 1)) - bits(256.0f)) >> 12);  // what the four settings add, 512 to a doubling of each
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t i = 0; i < 3; i++) ph[i] = (int32_t)esp_random();
  for (int32_t i = 0; i < 1056; i++) {  // the light of an LED by how settled it is, and past 768 the grain of the ones that are not
    const int32_t v = i < 757 ? (768 - i) * 89 - 1000 : 0, t = i < 768 ? clip(v * 1434 / (6000 + v), 0, 1279) : clip(((i - 768) * 89) >> 5, 0, 256), j = i < 768 ? (t >> 8) * 3 : 18, f = t & 255;
    for (int32_t n = 0; n < 2; n++) {
      uint32_t c = 0;
      for (int32_t z = 2; z >= 0; z--) { const int32_t p = n * 21 + j + z; c = (c << 8) | (uint32_t)(i < 768 ? (INK[p] * (256 - f) + INK[p + 3] * f) >> 8 : (INK[p] * t) >> 8); }
      tint[i][n] = c;
    }
  }
  for (int32_t i = 0; i < N_; i++) x_[i] = START[0], m_[i] = 0, e_[i] = was_[i] = 0;
  for (int32_t i = 0; i < 4; i++) k_[i] = to[i] = 0;
  us = quick = heal = next = rest = sway = 0, first = true, from = false;
}

struct Move { int32_t a[4], by; };  // a setting at the start of each slat of a row, and how much the next LED adds to it
template <bool CLIP> static inline int32_t most(int32_t a) { const int32_t r = a >> 12; return CLIP ? clip(r, 6144, 16380) : r; }
template <bool CLIP> static void row(const Move* at, uint16_t* __restrict x, uint16_t* __restrict m, int16_t* e, const int16_t* above, const int16_t* below, int16_t* __restrict was, int32_t keep, int32_t late, int32_t slow) {
  const int32_t da = at[0].by, db = at[1].by, dg = at[2].by, dw = at[3].by;
  int32_t f = e[0], last = f;
  for (int32_t s = 0; s < 4; s++) for (int32_t q = s * 16, a = at[0].a[s], b = at[1].a[s], g = at[2].a[s], w = at[3].a[s], end = q + 16; q < end; q++) {
    const uint32_t old = x[q], r0 = most<CLIP>(a), r1 = most<CLIP>(b), r2 = most<CLIP>(g), r3 = most<CLIP>(w);
    const uint32_t w0 = old * (65536 - old), z1 = ((w0 >> 14) * r0) >> 14, w1 = z1 * (65536 - z1), z2 = ((w1 >> 14) * r1) >> 14, w2 = z2 * (65536 - z2), z3 = ((w2 >> 14) * r2) >> 14, w3 = z3 * (65536 - z3);
    const int32_t all = (bits((left(w0) * left(w1)) * (left(w2) * left(w3))) >> 15) - 63232, sum = (all > -10752 ? all : -10752) + grow_[(r0 + r1 + r2 + r3) >> 6];  // how much a push grows or dies in the four moves
    x[q] = (uint16_t)(((w3 >> 14) * r3) >> 14), m[q] = (uint16_t)(m[q] + (((int32_t)old - m[q]) >> slow));
    const int32_t right = q < W_ - 1 ? e[q + 1] : f, near = above[q] + last + right + below[q];  // the light runs over into the ones round it, so one that settles alone in the dark does not show
    const int32_t then = was[q], calm = then + ((sum - then) >> late);
    last = f + ((calm + then - f) >> (keep + (f > 0))) + (((near - 4 * f) * 3) >> 5);  // over a few beats, for the ones that take two or four to come round. The ones that settle nowhere take longer to change, so the dark stays quiet
    e[q] = (int16_t)last, was[q] = (int16_t)calm, f = right;
    a += da, b += db, g += dg, w += dw;
  }
}

static void beat() {
  for (int32_t i = 0; i < 4; i++) {  // the picture follows the knobs
    const int32_t d = to[i] - k_[i], s = d / 2;
    if (d) k_[i] += clip(s ? s : d > 0 ? 1 : -1, -MOST[i], MOST[i]), quick = QUICK, heal = HEAL;
  }
  if (quick) quick--;
  if (heal) heal--;
  if (rest) rest--;
  const int32_t keep = quick ? 2 : 4, few = quick ? 1 : 2, many = heal ? 3 : 2;  // the light keeps up while a knob turns
  next = (next + many) & 127;  // a few rows start again in every beat, so that each LED is where its own settings put it and not where the picture was before
  int32_t go[3], c[3], cc[4], uu[4], vv[4];
  for (int32_t i = 0; i < 3; i++) go[i] = (sin_[(uint32_t)ph[i] >> 22] * SWING[i]) >> 14, ph[i] = (int32_t)((uint32_t)ph[i] + (uint32_t)RATE[i]);
  sway = (int32_t)((uint32_t)sway + (uint32_t)CLIMB);
  const int32_t cut = clip(k_[3] - 15, -241, 241), fold = 256 + (cut > 0 ? cut * CREASE / 241 : 0), over = 256 - (cut < 0 ? -cut * TURN / 241 : 0), slide = cut < 0 ? -cut * SLIDE * 16 / 241 : 0;
  for (int32_t i = 0; i < 3; i++) c[i] = MID[i] * 256 + ((DEEP[i] * go[0] + ACROSS[i] * go[1] + DOWN[i] * go[2]) >> 4);
  const int32_t at = (k_[1] >> 8 > 3 ? 3 : k_[1] >> 8) * 4, f = k_[1] - at * 64;
  for (int32_t n = 0; n < 4; n++) {  // the setting of each of the four moves, part of the way from one order to the next
    const int32_t i = ORDER[at + n], j = ORDER[at + n + 4], g = 256 - f;
    cc[n] = (c[i] * g + c[j] * f) >> 8, uu[n] = (ACROSS[i] * g + ACROSS[j] * f) >> 8, vv[n] = (DOWN[i] * g + DOWN[j] * f) >> 8;
  }
  uint16_t *x = x_, *m = m_;
  int16_t *e = e_, *was = was_;
  for (int32_t y = 0; y < H_; y++, x += W_, m += W_, e += W_, was += W_) {
    const int32_t p = ((((2 * y - 127) * fold) >> 5) + 1024) & 4095, d = p < 2048 ? p - 1024 : 3072 - p;  // where the row is in its pleat, in sixteenths of an LED from the middle
    const int32_t turn = ((k_[2] * WRING * (2 * y - 127)) >> 15) & 1023, si = sin_[turn], co = sin_[(turn + 256) & 1023], x0 = ((k_[0] * SWAY * sin_[(y * 20 + (int32_t)((uint32_t)sway >> 22)) & 1023]) >> 18) - 504;
    Move at[4];
    int32_t high = 0, low = 1 << 30;
    for (int32_t n = 0; n < 4; n++) {
      const int32_t a = (uu[n] * co + vv[n] * si) >> 14, b = (vv[n] * co - uu[n] * si) >> 14, by = (a * over) >> 4, start = cc[n] * 16 + a * x0 + b * (d - slide) + (((a * 16 - by) * 15) >> 1);
      at[n].by = by;
      for (int32_t s = 0; s < 4; s++) {
        const int32_t v = at[n].a[s] = start + a * 256 * s + (s & 1 ? b * slide * 2 : 0), z = v + by * 15;
        high = v > high ? v : high, high = z > high ? z : high, low = v < low ? v : low, low = z < low ? z : low;
      }
    }
    const int32_t since = (next - y) & 127, late = since < many * HOLD ? 31 : few, slow = late > 9 ? 31 : 4;  // the light of a row that has just started again waits until it has settled
    if (since < many) for (int32_t q = 0; q < W_; q++) x[q] = (uint16_t)START[from];
    if (high >> 12 > 16380 || low >> 12 < 6144) row<true>(at, x, m, e, y ? e - W_ : e, y < H_ - 1 ? e + W_ : e, was, keep, late, slow);
    else row<false>(at, x, m, e, y ? e - W_ : e, y < H_ - 1 ? e + W_ : e, was, keep, late, slow);
  }
}

void update(float dt, const InputFrame& input) {
  if (!x_) return;
  float* const knob[4] = {&swayK, &orderK, &twistK, &pleatsK};
  for (int i = 0; i < 4; i++) {
    const float lo = i > 1 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    to[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = to[i];
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 60; i++) beat();
  }
  if (input.btnPressed[0] && !rest) {
    from = !from, quick = 0, rest = REST;
    for (int32_t i = 0; i < N_; i++) x_[i] = (uint16_t)(START[from]), e_[i] = (int16_t)LOST;
  }
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us >= BEAT) us -= BEAT, beat();
}

void draw() {
  if (!x_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint16_t* m = m_;
  const int16_t* e = e_;
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++, m++, e++) {
      const uint32_t* const t = tint[clip((*e + 24576) >> 5, 0, 1055)];
      const uint32_t h = (uint32_t)clip(((*m - 20000) * 9) >> 10, 0, 256), a = t[0], b = t[1], c = a & 0xff00ff, f = a >> 8 & 255;  // which of the two ways it settled is where it stands when the beat begins
      const uint32_t rb = (c + ((((b & 0xff00ff) - c) * h) >> 8)) & 0xff00ff, g = f + ((((b >> 8 & 255) - f) * h) >> 8);
      PFCanvas::setPixel(x, y, (uint8_t)rb, (uint8_t)g, (uint8_t)(rb >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace Superstable
