// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lookback Time
// Author:  patternflow-lab
// Lineage: original, pattern round 829, sheet 831. Light from a lamp is slow,
//          and the plates it goes through turn while it is on its way, so the
//          farther out you look the longer ago you see them. From memory
// Twin:    incoming/pattern-study/patterns/lookback-time.js (the JavaScript is the source of truth)
//
// The device's copy of Lookback Time, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Sixteen seconds of three turning shells are kept, 32 times to a second.
// A frame first looks up how far round each shell was for every quarter of an
// LED away from the lamp, 576 of them. Where an LED is comes from two
// divisions for every four, and then it is a few products for each shell its
// light has gone through. There
// are no floats in the drawing. 29 KB of statics, no PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LookbackTime {
const char* NAME = "Lookback Time";
const char* const KNOB_LABELS[4] = {"Speed", "Cover", "Spread", "Fold"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// So many moments of every shell are kept, 32 to a second, and so many steps out from the lamp, 4 to an LED.
constexpr int32_t SHELLS = 3, PAST = 512, BINS = 576;
// Where the four knobs start, and what takes each from there to 65536.
constexpr float LOW_[4] = {-1.0f, 0.0f, -1.0f, 0.06f}; constexpr float SPAN[4] = {32768.0f, 16384.0f, 32768.0f, 69719.0f};
// The picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves.
constexpr int32_t GLIDE = 136;
// How far out each shell is, 4 to an LED, and how many plates are on it all the way round.
constexpr int32_t START[SHELLS] = {-48, 80, 190}, PLATES[SHELLS] = {13, 9, 17};
// How far a shell turns in a tick, 65536 to a plate and a gap. How fast it swings, 2^32 to a round in a tick, and how far, 8192 to a plate and a gap.
constexpr int32_t DRIFT[SHELLS] = {600, -480, 390}; constexpr uint32_t ROCK[SHELLS] = {17800000, 23900000, 15600000}; constexpr int32_t FAR[SHELLS] = {2496, 1924, 2539};
// K4 turns the light round the lamp on its way, farther out and farther, and back again. How far out the corners are, 4 to an LED, and how far it has been turned there, 65536 to all the way round.
constexpr int32_t CORNERS = 5, FOLDS[CORNERS][2] = {{0, 0}, {110, 4500}, {260, -3000}, {460, 2000}, {700, -1500}};
// How many moments light needs for a quarter of an LED, 65536 to one, with K1 up, and what K1 adds on the way down.
constexpr int32_t SLOW[2] = {4700, 25000};
// Where the lamp is, 16 to an LED, across and down, and how far that is from the corner of the panel. And how far K3 spreads the shells, in doublings, 4096 to one, halfway up and what the knob and its square add.
constexpr int32_t LX = -160, LY = -288, OUT = 329, SPREAD[3] = {5400, 5600, 700};
// How wide a plate is with K2 down, for each of them that is on the shell, 65536 to a plate and a gap. And how wide with K2 up.
constexpr int32_t THREAD = 300, WHOLE = 40000;
// How far a tap slides the plates, 65536 to a plate and a gap, how long before a tap counts in full, and how long the plates take to get there, slower and slower, 1024 to a second.
constexpr int32_t KICK = 24576, CALM = 2560, EASE = 900;
// How many ticks the lamp is white, at least and up to so much more, and how many it is not. And how much of the way from one to the other it goes in a tick, 256 to all of it.
constexpr int32_t HOLD[2][2] = {{56, 56}, {40, 40}}, TURN = 18;

struct Ink { uint32_t rb, g; };  // red and blue in one number, so that two colours are mixed in two products
constexpr Ink of(uint32_t c) { return {c & 0xff00ffu, (c >> 8) & 255u}; }
// The light, from the dim side of a plate to the bright one, and none.
constexpr Ink WHITE[2] = {of(0x586068), of(0xffffff)}, GREEN[2] = {of(0x005c50), of(0x18ffb0)}, DARK = of(0x000410);

float speedK = 0.0f, coverK = 2.0f, spreadK = 0.0f, foldK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], on_, part_;
static uint32_t seed_, rock_[SHELLS * 2];
static int32_t at_[SHELLS], rate_[SHELLS];
static int32_t head_, late_, calm_, slid_, push_, rest_, next_, lamp_;
static uint16_t turn_[1025], sec_[1025];  // the eighth of a turn, 8192 to it, and how much longer the slant is, 16384 to one
static uint16_t gone_[SHELLS][PAST], near_[BINS];
struct Ring { uint16_t edge, fine; };  // where the middle of a plate was, and how sharp its edge is there
static Ring ring_[BINS][SHELLS];
static uint8_t through_[BINS], rim_[BINS];
static int16_t swung_[SHELLS][PAST], fold_[BINS];
static uint8_t hue_[PAST];
static Ink dim_[BINS / 4], lit_[BINS / 4];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t arc(int32_t i) {  // the angle whose tangent is i 1024ths, 65536 to a turn
  constexpr int32_t STEP[14] = {8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1};
  int32_t x = i * 1024, y = 1048576, a = 0;  // turned back by smaller and smaller halvings
  for (int32_t n = 0; n < 14; n++) {
    const int32_t up = x > 0 ? 1 : -1, nx = x - up * (y >> n), ny = y + up * (x >> n);
    a += up * STEP[n], x = nx, y = ny;
  }
  return clip(a, 0, 8192);
}
static int32_t root(int32_t v) {  // the whole root of a whole number under 2^31
  int32_t r = 0;
  for (int32_t b = 32768; b; b >>= 1) {
    const int32_t q = r + b;
    if (q <= 46340 && q * q <= v) r = q;
  }
  return r;
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint64_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static int32_t two(int32_t x) {  // 2 to the x 4096ths, 4096 to one
  const int32_t i = x >> 12, f = x & 4095, m = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  return i < 0 ? m >> -i : m << i;
}
static inline Ink mix(Ink a, Ink b, int32_t much) {  // 256 to all of b
  const uint32_t t = (uint32_t)much, k = 256u - t;
  return {((a.rb * k + b.rb * t) >> 8) & 0xff00ffu, (a.g * k + b.g * t) >> 8};
}
static inline int32_t polar(int32_t dx, int32_t dy, int32_t& a) {  // how far from the lamp, 16 to an LED, and which way, 65536 to a turn from straight down toward the right
  const int32_t hi = most(dx, dy), i = least(dx, dy) * 1024 / hi;
  a = dy >= dx ? turn_[i] : 16384 - turn_[i];
  return (hi * sec_[i]) >> 14;
}

static void tick() {  // one moment more of every shell, and of the lamp
  head_ = (head_ + 1) & (PAST - 1);
  for (int32_t b = 0; b < SHELLS; b++) {
    at_[b] = (at_[b] + rate_[b]) & 65535, rock_[b] += ROCK[b], rock_[b + SHELLS] += ROCK[b] * 5u / 4u;
    gone_[b][head_] = (uint16_t)at_[b];
    swung_[b][head_] = (int16_t)((FAR[b] * sine((int32_t)(rock_[b] >> 16)) + ((FAR[b] * 5) >> 3) * sine((int32_t)(rock_[b + SHELLS] >> 16))) >> 14);
  }
  if (--next_ <= 0) lamp_ = 1 - lamp_, next_ = HOLD[lamp_][0] + deal(HOLD[lamp_][1]);
  hue_[head_] = (uint8_t)clip(hue_[(head_ - 1) & (PAST - 1)] + (lamp_ ? TURN : -TURN), 0, 255);
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  on_ = part_ = head_ = late_ = slid_ = push_ = rest_ = lamp_ = 0, calm_ = CALM, next_ = 20;
  for (int32_t i = 0; i <= 1024; i++) turn_[i] = (uint16_t)arc(i), sec_[i] = (uint16_t)root(268435456 + i * i * 256);
  for (int32_t q = 0; q < BINS; q++) near_[q] = (uint16_t)(667552 / (q + (OUT >> 2)));  // how much of a turn goes by in an LED along an arc, 1048576 to all of it
  for (int32_t i = 1; i < CORNERS; i++) for (int32_t q = FOLDS[i - 1][0]; q < least(BINS, FOLDS[i][0]); q++) fold_[q] = (int16_t)(FOLDS[i - 1][1] + (FOLDS[i][1] - FOLDS[i - 1][1]) * (q - FOLDS[i - 1][0]) / (FOLDS[i][0] - FOLDS[i - 1][0]));
  for (int32_t b = 0; b < SHELLS; b++) {
    at_[b] = deal(65536);
    rate_[b] = (DRIFT[b] * (928 + deal(192))) >> 10;
    rock_[b] = (uint32_t)deal(65536) << 16;
    rock_[b + SHELLS] = (uint32_t)deal(65536) << 16;
  }
  for (int32_t i = 0; i < PAST; i++) hue_[i] = 0;
  for (int32_t i = 0; i < PAST; i++) tick();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&speedK, &coverK, &spreadK, &foldK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 65536.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 65536.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 65536);
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (to == k_[i]) continue;
    k_[i] += !on_ || t >= left_[i] ? to - k_[i] : (to - k_[i]) * t / left_[i], left_[i] -= t;
  }
  on_ = 1;
  if (input.btnPressed[2]) push_ += KICK * calm_ / CALM, calm_ = 0, rest_ = EASE;
  const int32_t go = rest_ <= t * 2 ? push_ : push_ * t * 2 / rest_;
  push_ -= go, rest_ = most(0, rest_ - t), slid_ = (slid_ + go) & 65535, calm_ = least(CALM, calm_ + t);
  for (late_ += t; late_ >= 32; late_ -= 32) tick();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t back = (65536 - k_[0]) >> 4, slow = SLOW[0] + ((SLOW[1] * ((back * (3200 + ((back * 896) >> 12))) >> 12)) >> 12);
  const int32_t wide = (k_[2] >> 3) - 4096, away = two(SPREAD[0] + ((SPREAD[1] * wide) >> 12) + ((SPREAD[2] * ((wide * wide) >> 12)) >> 12));
  const int32_t grown = ((k_[1] >> 4) * (5120 - (k_[1] >> 6))) >> 12, bent = ((k_[3] >> 4) * (7168 - (k_[3] >> 6))) >> 12, now = (head_ + PAST - 1) * 65536 + late_ * 2048;
  int32_t start[SHELLS], half[SHELLS], up[SHELLS], down[SHELLS];
  for (int32_t b = 0; b < SHELLS; b++) {  // how much of a plate and a gap half of a plate is, and how fast it gets brighter across the one and dimmer across the other
    start[b] = most(START[b], (START[b] * away) >> 12), half[b] = (PLATES[b] * THREAD + (((WHOLE - PLATES[b] * THREAD) * grown) >> 12)) >> 1;
    up[b] = 8388608 / half[b], down[b] = 8388608 / (32768 - half[b]);
  }
  for (int32_t q = 0; q < BINS; q += 4) {  // what colour the lamp was, step by step away from it. Out there is the light that left it some time ago
    const int32_t at = now - q * slow, i = at >> 16, a = hue_[i & (PAST - 1)], hue = a + (((hue_[(i + 1) & (PAST - 1)] - a) * ((at >> 8) & 255)) >> 8);
    dim_[q >> 2] = mix(WHITE[0], GREEN[0], hue), lit_[q >> 2] = mix(WHITE[1], GREEN[1], hue);
  }
  for (int32_t b = 0; b < SHELLS; b++) {  // and where the middle of a plate was on each shell when the light went through it
    const uint16_t* const gone = gone_[b];
    const int16_t* const swung = swung_[b];
    const int32_t first = most(0, start[b] - 1), slid = (b & 1 ? -slid_ : slid_) + half[b];
    int32_t was = 0;
    for (int32_t q = first; q < BINS; q++) {
      const int32_t at = now - most(0, q - start[b]) * slow, i = at >> 16, f = (at >> 8) & 255, a = i & (PAST - 1), c = (i + 1) & (PAST - 1);
      int32_t by = gone[a] + (((int16_t)(gone[c] - gone[a]) * f) >> 8) + ((swung[a] + (((swung[c] - swung[a]) * f) >> 8)) * 8);
      by = by + slid + ((fold_[q] * bent) >> 12) * PLATES[b];
      const int32_t along = mag((int16_t)(by - was)) * 4, round = (near_[q] * PLATES[b]) >> 4;
      const int32_t steep = q == first ? round : most(round, along) + ((least(round, along) * 3) >> 3);
      ring_[q][b] = {(uint16_t)by, (uint16_t)least(65535, 131072 / steep)}, through_[q] = (uint8_t)(b + 1), rim_[q] = (uint8_t)least(4, q - start[b] + 2), was = by;
    }
  }
  for (int32_t y = 0; y < H; y++) {
    int32_t a0, a1, r0 = polar(8 - LX, y * 16 + 8 - LY, a0);
    for (int32_t x = 0; x < W; x += 4) {  // an arc is as good as straight over four LEDs
      const int32_t r1 = polar(x * 16 + 72 - LX, y * 16 + 8 - LY, a1);
      const int32_t dr = r1 - r0, da = a1 - a0;
      int32_t r = (r0 - OUT) * 4, a = a0 * 4;
      for (int32_t n = 0; n < 4; n++, r += dr, a += da) {
        const int32_t q = least(r >> 4, BINS - 1), way = a >> 2, last = through_[q] - 1;
        const Ring* const ring = ring_[q];
        int32_t v = -256, w;  // all of it dark, and 256 is all of it lit. Every plate turns one into the other
        for (int32_t b = 0; b < last; b++) {
          w = (int16_t)(way * PLATES[b] - ring[b].edge);
          v = (v * clip(((mag(w) - half[b]) * ring[b].fine) >> 8, -256, 256)) >> 8;
        }
        w = (int16_t)(way * PLATES[last] - ring[last].edge);
        const int32_t c = clip(((mag(w) - half[last]) * ring[last].fine) >> 8, -256, 256);
        v = (v * (256 + (((c - 256) * rim_[q]) >> 2))) >> 8;
        Ink col = DARK;  // more than half of the panel
        if (v > -255) {
          const int32_t o = half[last], sheen = mag(w) <= o ? ((w + o) * up[last]) >> 16 : w > 0 ? 256 - (((w - o) * down[last]) >> 16) : ((-o - w) * down[last]) >> 16;
          col = mix(dim_[q >> 2], lit_[q >> 2], sheen);
          if (v < 256) col = mix(DARK, col, (v + 256) >> 1);
        }
        PFCanvas::setPixel(x + n, y, (uint8_t)(col.rb >> 16), (uint8_t)col.g, (uint8_t)col.rb);
      }
      r0 = r1, a0 = a1;
    }
  }
  PFCanvas::present();
}
}  // namespace LookbackTime
