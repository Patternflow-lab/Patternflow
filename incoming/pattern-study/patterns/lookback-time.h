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
// Cost. Sixteen seconds of five turning shells are kept, 32 times to a second.
// A frame first looks up how far round each shell was for every quarter of an
// LED away from the lamp, 576 of them. An LED is then one division for where it
// is, and two or three products for each shell its light has gone through. There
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
const char* const KNOB_LABELS[4] = {"Speed", "Cover", "Clear", "Ratchet"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// So many moments of every shell are kept, 32 to a second, and so many steps out from the lamp, 4 to an LED.
constexpr int32_t SHELLS = 5, PAST = 512, BINS = 576;
// Where the four knobs start, and what takes each from there to 65536.
constexpr float LOW_[4] = {-1.0f, 0.0f, -1.0f, 0.06f}; constexpr float SPAN[4] = {32768.0f, 16384.0f, 32768.0f, 69719.0f};
// The picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second.
constexpr int32_t GLIDE = 136;
// How far out each shell is, 4 to an LED, and how many plates are on it all the way round.
constexpr int32_t START[SHELLS] = {-48, 56, 176, 304, 424}, PLATES[SHELLS] = {15, 11, 17, 23, 31};
// How far a shell turns in a tick, 65536 to a plate and a gap. How fast it swings, 2^32 to a round in a tick, and how far, 8192 to a plate and a gap.
constexpr int32_t DRIFT[SHELLS] = {600, -480, 390, -290, 230}; constexpr uint32_t ROCK[SHELLS] = {17800000, 23900000, 15600000, 20100000, 18300000}; constexpr int32_t FAR[SHELLS] = {2496, 1924, 2539, 1650, 1396};
// With K4 up a shell stands still every half of a plate and a gap. Where the standing places are, and how many times faster than its turning it goes from one to the next.
constexpr int32_t REST[SHELLS] = {28358, 18603, 1385, 17294, 16689}, CATCH = 12;
// How many moments light needs for a quarter of an LED, 65536 to one, with K1 up, and what K1 adds on the way down.
constexpr int32_t SLOW[2] = {4700, 30000};
// Where the lamp is, 16 to an LED, across and down, and how far that is off the panel. And how far K3 spreads the shells, in doublings, 4096 to one, halfway up and what the knob and its square add.
constexpr int32_t LX = 96, LY = -544, OUT = 551, SPREAD[3] = {5300, 6900, 2400};
// How far a tap turns a shell in the first tick, and how many ticks before a tap counts in full.
constexpr int32_t KICK = 8192, CALM = 40;
// How long until the lamp flares again, at least and up to so much more.
constexpr int32_t HOLD[2] = {150, 130};

struct Ink { uint32_t rb, g; };  // red and blue in one number, so that two colours are mixed in two products
constexpr Ink of(uint32_t c) { return {c & 0xff00ffu, (c >> 8) & 255u}; }
// The light and what a plate makes of it, near the lamp and far.
constexpr Ink LITE[5] = {of(0xfffff0), of(0xf4ff9c), of(0xbcf04c), of(0x48dc78), of(0x20c8a0)}, DIM[5] = {of(0x140030), of(0x0c0020), of(0x060014), of(0x000010), of(0x000010)};

float speedK = 0.0f, coverK = 2.0f, clearK = 0.0f, ratchetK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], on_, part_;
static uint32_t seed_, rock_[SHELLS * 2];
static int32_t at_[SHELLS], rate_[SHELLS], kick_[SHELLS];
static int32_t head_, late_, calm_, next_, lit_, sway_, far_;
static uint16_t turn_[1025], sec_[1025];  // the eighth of a turn, 8192 to it, and how much longer the slant is, 16384 to one
static uint16_t gone_[SHELLS][PAST], edge_[SHELLS][BINS], fine_[SHELLS][BINS];
static int16_t swung_[SHELLS][PAST];
static uint8_t glow_[PAST], flare_[PAST];
static Ink lite_[BINS / 4], dim_[BINS / 4];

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
static Ink ramp(const Ink* inks, int32_t t) {  // a colour from a list of five, 1024 to all of the way
  const int32_t v = least(1023, t) * 4;
  return mix(inks[v >> 10], inks[(v >> 10) + 1], (v & 1023) >> 2);
}
static inline int32_t polar(int32_t dx, int32_t dy, int32_t& a) {  // how far and which way, 65536 to a turn from straight down toward the right
  const int32_t ax = mag(dx), ay = mag(dy), hi = most(most(ax, ay), 1), i = least(ax, ay) * 1024 / hi;
  a = ay >= ax ? turn_[i] : 16384 - turn_[i];
  if (dy < 0) a = 32768 - a;
  if (dx < 0) a = -a;
  return (hi * sec_[i]) >> 14;
}

static void tick() {  // one moment more of every shell, and of the lamp
  head_ = (head_ + 1) & (PAST - 1), calm_ = least(CALM, calm_ + 1), sway_ = (sway_ + 300) & 65535;
  for (int32_t b = 0; b < SHELLS; b++) {
    at_[b] = (at_[b] + rate_[b] + kick_[b]) & 65535, kick_[b] -= kick_[b] >> 3;
    rock_[b] += ROCK[b], rock_[b + SHELLS] += ROCK[b] * 5u / 4u;
    gone_[b][head_] = (uint16_t)at_[b];
    swung_[b][head_] = (int16_t)((FAR[b] * sine((int32_t)(rock_[b] >> 16)) + ((FAR[b] * 5) >> 3) * sine((int32_t)(rock_[b + SHELLS] >> 16))) >> 14);
  }
  if (--next_ <= 0) lit_ = 1, next_ = HOLD[0] + deal(HOLD[1]);
  const int32_t f = flare_[(head_ - 1) & (PAST - 1)];
  flare_[head_] = (uint8_t)(lit_ ? least(255, f + 64) : f - ((f + 7) >> 3));
  if (lit_ && f >= 191) lit_ = 0;
  glow_[head_] = (uint8_t)(224 + ((sine(sway_) * 31) >> 14));
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  on_ = part_ = head_ = late_ = lit_ = 0, calm_ = CALM, next_ = 60;
  for (int32_t i = 0; i <= 1024; i++) turn_[i] = (uint16_t)arc(i), sec_[i] = (uint16_t)root(268435456 + i * i * 256);
  int32_t a;
  far_ = polar(W * 16 - LX, H * 16 - LY, a) - OUT;  // from where the panel begins to the corner farthest from the lamp
  for (int32_t b = 0; b < SHELLS; b++) {
    at_[b] = deal(65536), kick_[b] = 0;
    rate_[b] = (DRIFT[b] * (928 + deal(192))) >> 10;
    rock_[b] = (uint32_t)deal(65536) << 16;
    rock_[b + SHELLS] = (uint32_t)deal(65536) << 16;
  }
  sway_ = deal(65536);
  for (int32_t i = 0; i < PAST; i++) flare_[i] = glow_[i] = 0;
  for (int32_t i = 0; i < PAST; i++) tick();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&speedK, &coverK, &clearK, &ratchetK};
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
  if (input.btnPressed[2]) {
    for (int32_t b = 0; b < SHELLS; b++) kick_[b] = (b & 1 ? -1 : 1) * (KICK * calm_ / CALM);
    calm_ = 0;
  }
  for (late_ += t; late_ >= 32; late_ -= 32) tick();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t back = (65536 - k_[0]) >> 4, slow = SLOW[0] + ((SLOW[1] * ((back * (3200 + ((back * 896) >> 12))) >> 12)) >> 12), held = k_[3] >> 4;
  const int32_t wide = (k_[2] >> 3) - 4096, away = two(SPREAD[0] + ((SPREAD[1] * wide) >> 12) + ((SPREAD[2] * ((wide * wide) >> 12)) >> 12));
  const int32_t now = (head_ + PAST - 1) * 65536 + late_ * 2048;
  int32_t start[SHELLS], open[SHELLS];
  for (int32_t b = 0; b < SHELLS; b++) start[b] = (START[b] * away) >> 12, open[b] = PLATES[b] * 262 + (((65536 - PLATES[b] * 524) * (k_[1] >> 4)) >> 12);  // and how much of a plate and a gap the plate is. A thread of it is always left
  for (int32_t q = 0; q < BINS; q += 4) {  // the colours, step by step away from the lamp. Out there is the light that left it some time ago
    const int32_t at = now - q * slow, i = at >> 16, f = (at >> 8) & 255, a = i & (PAST - 1), c = (i + 1) & (PAST - 1);
    const int32_t glow = glow_[a] + (((glow_[c] - glow_[a]) * f) >> 8), flare = flare_[a] + (((flare_[c] - flare_[a]) * f) >> 8), t = q * 4096 / far_;
    lite_[q >> 2] = mix(mix(of(0), ramp(LITE, t), most(glow, flare)), of(0xffffff), (flare * 200) >> 8), dim_[q >> 2] = ramp(DIM, t);
  }
  for (int32_t b = 0; b < SHELLS; b++) {  // and how far round each shell was when the light went through it
    const uint16_t* const gone = gone_[b];
    const int16_t* const swung = swung_[b];
    const int32_t first = most(0, start[b] - 2);
    int32_t was = 0;
    for (int32_t q = first; q < BINS; q++) {
      const int32_t at = now - most(0, q - start[b]) * slow, i = at >> 16, f = (at >> 8) & 255, a = i & (PAST - 1), c = (i + 1) & (PAST - 1);
      int32_t by = gone[a] + (((int16_t)(gone[c] - gone[a]) * f) >> 8) + ((swung[a] + (((swung[c] - swung[a]) * f) >> 8)) * 8);
      const int32_t part = (by + REST[b]) & 32767;
      by = (by + (((clip((part - 16384) * CATCH + 16384, 0, 32768) - part) * held) >> 12)) & 65535;
      const int32_t along = mag((int16_t)(by - was)) * 4, round = 41722 * PLATES[b] / most(4, q + (OUT >> 2));
      const int32_t steep = q == first ? round : most(round, along) + ((least(round, along) * 3) >> 3);
      edge_[b][q] = (uint16_t)by, fine_[b][q] = (uint16_t)least(65535, 131072 / steep), was = by;
    }
  }
  for (int32_t y = 0; y < H; y++) for (int32_t x = 0; x < W; x++) {
    int32_t a;
    const int32_t r = polar(x * 16 + 8 - LX, y * 16 + 8 - LY, a), q = clip((r - OUT) >> 2, 0, BINS - 1);
    int32_t v = 256;  // all of it one way, and -256 is all of it the other
    for (int32_t b = 0; b < SHELLS && q > start[b] - 2; b++) {
      const int32_t u = (a * PLATES[b] - edge_[b][q]) & 65535, o = open[b], fine = fine_[b][q], d = q - start[b] + 2;
      int32_t c = u < o ? -least(256, (least(u, o - u) * fine) >> 8) : least(256, (least(u - o, 65536 - u) * fine) >> 8);
      if (d < 4) c = 256 + (((c - 256) * d) >> 2);
      v = (v * c) >> 8;
    }
    const Ink col = mix(dim_[q >> 2], lite_[q >> 2], (v + 256) >> 1);
    PFCanvas::setPixel(x, y, (uint8_t)(col.rb >> 16), (uint8_t)col.g, (uint8_t)col.rb);
  }
  PFCanvas::present();
}
}  // namespace LookbackTime
