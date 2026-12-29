// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Delay Line
// Author:  patternflow-lab
// Lineage: original, pattern round 782, sheet 784; a delay line is the part of a PAL colour television that holds back one line of the picture until the next one comes (W. Bruch, 1963), a picture taken a line at a time bends whatever turns in it, as in J. H. Lartigue's racing car (1912), and sheet 100, Rolling Shutter, did that to words
// Twin:    incoming/pattern-study/patterns/delay-line.js (the JavaScript is the source of truth)
//
// The device's copy of Delay Line, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A row has one angle and one colour, so the divisions, five at most, are done
// once a row. Along the row an LED takes one sum and a few comparisons.
// Nothing is drawn from the frame before, only from the last seven blows and when each
// quarter of the panel was last heated by hand.
//
// Only the knobs are floats, and libm is never called. The statics are under 10 KB,
// and 8 of those are one turn of a sine.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DelayLine {
const char* NAME = "Delay Line";
const char* const KNOB_LABELS[4] = {"Lag", "Slices", "Width", "Swing"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, KEPT = 7, REST = 1200, MORE = 1000, FAST = 220, COOL = 260, ROLL = 550, ROUND = 17;  // how many blows are remembered, how long it is from one to the next at least and how much longer it can be, how long the quickest swing takes, how long until a line has lost half its heat, how soon after one tap the next is part of a roll, all in thousandths of a second, and how much further the slowest swing goes round, in sixteenths of a turn
constexpr int32_t LAG[3] = {0, 900, 3000};  // K1's, thousandths of a second at the left, in the middle and at the right
constexpr int32_t WIDE[3] = {2560, 1280, 1280}, EDGE[4][3] = {{210, 170, 8}, {210, 250, 304}, {676, 426, 352}, {764, 1016, 1204}}, HUB = 720;  // K3's, all in sixteenths of an LED: how far it is from one fat slab to the next, where a thin one begins and ends and where a fat one does, and the place everything turns about
constexpr int32_t HEAT[21] = {0, 70, 255, 10, 30, 175, 75, 0, 45, 215, 15, 0, 255, 110, 0, 255, 210, 80, 255, 252, 235};  // from cold to white hot
constexpr int32_t LOW_[4] = {-256, 0, -256, 15}, HIGH_[4] = {256, 512, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM[4] = {-1.0f, 0.0f, -1.0f, 0.06f}, TO[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // and as the knobs have them

float lagK = 0.0f, slicesK = 2.0f, widthK = 0.0f, swingK = 0.06f;  // where the Lab opens them

static int32_t age[KEPT], turn_[KEPT], off_[KEPT], wait_[KEPT], told[KEPT], heat[4], pose[KEPT], k_[4];
static int32_t tick_, tap_, part_, base;
static uint32_t ink[256], dice;
static int16_t sine[4096];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t pick(const int32_t (&t)[3], int32_t k) { return k < 0 ? t[1] + (((t[1] - t[0]) * k) >> 8) : t[1] + (((t[2] - t[1]) * k) >> 8); }
static int32_t roll(uint32_t n) {
  dice ^= dice << 13, dice ^= dice >> 17, dice ^= dice << 5;
  return (int32_t)((dice >> 8) % n);
}

static inline int32_t slow() {  // how far K4 is up, 256 for all the way, and it comes on early so that the first of the turn is seen
  const int32_t k = (k_[3] - 15) * 256 / 241;
  return (k * (768 - k)) >> 9;
}
static inline int32_t far_() { return slow() * ROUND; }

static void blow(int32_t who) {  // the next blow, 40 to 120 degrees on and up to 20 LEDs off the middle, with a longer wait after a longer way, and who hears of it: 0 for one line after another, 15 for all of them at once, and 1, 2, 4 or 8 for one quarter of the panel
  const int32_t way = roll(3) ? 1 : -1, by = 460 + roll(900), to = turn_[0] + way * by, aside = roll(41) - 20;
  base = (base + (turn_[0] < turn_[1] ? -far_() : far_())) & 4095;
  for (int32_t i = KEPT - 1; i; i--) age[i] = age[i - 1], turn_[i] = turn_[i - 1], off_[i] = off_[i - 1], wait_[i] = wait_[i - 1], told[i] = told[i - 1];
  age[0] = who ? 0 : age[1] - wait_[1], turn_[0] = to, off_[0] = aside, wait_[0] = REST + (by - 460) * MORE / 900, told[0] = who;
  for (int32_t q = 0; q < 4; q++) if ((who >> q) & 1 && heat[q] >= ROLL) heat[q] = 0;  // struck again while it is hot, it turns and gets no hotter
  const int32_t round = turn_[KEPT - 1] & -4096;
  for (int32_t i = 0; i < KEPT; i++) turn_[i] -= round;
}
static int32_t heard(int32_t i, int32_t late, int32_t part) {  // the last blow a line has heard of, from the i-th back
  while (i < KEPT - 1 && (told[i] ? !(told[i] & part) : age[i] < late)) i++;
  return least(i, KEPT - 1);
}

void setup() {
  dice = esp_random() | 1u;
  for (int32_t i = 0; i < 2048; i++) {  // half a turn of a sine out of whole numbers, 8192 to one, and the other half is the same below nothing
    const int32_t p = (i * (2048 - i)) >> 7;
    sine[i] = (int16_t)(131072 * p / (163840 - 4 * p)), sine[i + 2048] = (int16_t)-sine[i];
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t at = i * 1536 / 255, j = least(5, at >> 8), f = at - j * 256;
    ink[i] = 0;
    for (int32_t z = 0; z < 3; z++) ink[i] = ink[i] * 256 + (uint32_t)((HEAT[j * 3 + z] * (256 - f) + HEAT[j * 3 + 3 + z] * f) >> 8);
  }
  for (int32_t i = 0; i < KEPT; i++) age[i] = 0, turn_[i] = 0, off_[i] = 0, wait_[i] = 0, told[i] = 0;
  for (int32_t q = 0; q < 4; q++) heat[q] = ROLL;
  tick_ = 0, tap_ = ROLL, part_ = 8, base = 0, k_[3] = LOW_[3];
  turn_[0] = roll(4096);
  for (int32_t i = 0; i < KEPT; i++) blow(0);
  for (int32_t i = KEPT - 1; i >= 0; i--) age[i] += 700 - age[0];  // it opens with one on its way down
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&lagK, &slicesK, &widthK, &swingK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM[i], TO[i], (TO[i] - FROM[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  tick_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = tick_ / 1000;
  tick_ -= ms * 1000;
  for (int32_t i = 0; i < KEPT; i++) age[i] += ms;
  for (int32_t q = 0; q < 4; q++) heat[q] = least(60000, heat[q] + ms);
  tap_ = least(ROLL, tap_ + ms);
  if (age[0] >= wait_[0]) blow(0);
  if (input.btnPressed[3]) {  // in a roll one quarter of the panel is struck after another, so that no LED goes bright and dark as fast as a hand can drum
    part_ = part_ == 8 ? 1 : part_ * 2;
    blow(tap_ < ROLL ? part_ : 15), tap_ = 0;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t lag = pick(LAG, k_[0]), quick = lag >> 2 > FAST ? lag >> 2 : FAST;  // when the news is slow the swing is too, so that it is bent over a quarter of the panel and not over a few lines
  const int32_t whole = (k_[1] - 256) >> 1, cut = k_[1] >> 1;  // the line K2's first cut has come up to, and the second
  const int32_t wide = pick(WIDE, k_[2]) * 1024, a0 = pick(EDGE[0], k_[2]) * 1024, a1 = pick(EDGE[1], k_[2]) * 1024, b0 = pick(EDGE[2], k_[2]) * 1024, b1 = pick(EDGE[3], k_[2]) * 1024;  // the same, 16384 to an LED
  const int32_t easy = slow(), on = far_();
  pose[1] = turn_[1] + base, pose[0] = pose[1] + turn_[0] - turn_[1] + (turn_[0] < turn_[1] ? -on : on);  // K4 turns the others about the last blow but one
  for (int32_t i = 2; i < KEPT; i++) pose[i] = pose[i - 1] + turn_[i] - turn_[i - 1] + (turn_[i] < turn_[i - 1] ? -on : on);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t tall = y < whole ? H_ : y < cut ? 16 : 2, late = (y % tall) * lag / (tall - 1), part = 1 << (y >> 5), i = heard(0, late, part);
    const int32_t since = told[i] ? age[i] : age[i] - late, swing = told[i] ? 0 : quick + (((wait_[i] - quick) * easy) >> 8);
    int32_t a = pose[i], o = off_[i] * 256, cool = since - swing;  // how long ago it struck
    if (told[i]) cool = heat[y >> 5];
    if (cool < 0) {  // still turning
      const int32_t from = heard(i + 1, late, part), f = since * 1024 / swing;
      a = pose[from] + (((a - pose[from]) * f) >> 10), o = off_[from] * 256 + (((off_[i] - off_[from]) * f) >> 2), cool += wait_[i];
    }
    const int32_t c = sine[(a + 1024) & 4095], e = sine[a & 4095];
    const uint32_t light = ink[255 * COOL / (COOL + cool)];
    int32_t u = ((2 * y - H_ + 1) * e - (W_ - 1) * c - o * 64 + HUB * 1024) % wide;
    if (u < 0) u += wide;
    for (int32_t x = 0; x < W_; x++) {
      const uint32_t lit = (u < a1 ? u >= a0 : u >= b0 && u < b1) ? light : 0;
      PFCanvas::setPixel(x, y, (uint8_t)(lit >> 16), (uint8_t)(lit >> 8), (uint8_t)lit);
      u += 2 * c;
      if (u >= wide) u -= wide; else if (u < 0) u += wide;
    }
  }
  PFCanvas::present();
}
}  // namespace DelayLine
