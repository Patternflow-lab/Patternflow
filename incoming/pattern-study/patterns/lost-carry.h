// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lost Carry
// Author:  patternflow-lab
// Lineage: original, pattern round 769, sheet 771; munching squares, the display hack Jackson Wright found on the PDP-1 at MIT in 1962 (HAKMEM, items 146 to 148), and addition inside one word with the carries held back at chosen places
// Twin:    incoming/pattern-study/patterns/lost-carry.js (the JavaScript is the source of truth)
//
// The device's copy of Lost Carry, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing that was struck is remembered. Some forty lines are lit at a
// time, and every frame works each of them out again from its number, one
// light a column: one addition with the carries held back, and four LEDs
// written, a few more where the line is steep, and up to eighteen while a knob
// is on the move. The rest is one pass over the panel to hand the colours on.
//
// Only the knobs are floats, and libm is never called. What is kept is how
// bright each LED is, 8 KB, and tables of 2 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LostCarry {
const char* NAME = "Lost Carry";
const char* const KNOB_LABELS[4] = {"Lose", "Apart", "Slope", "Arch"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, STEP = 16667;  // sixty steps a second
constexpr int32_t BEAT = 6, REST[5] = {24, 36, 52, 80, 128};  // steps to a beat, and how many beats a line stays lit: every other one, every fourth, eighth and sixteenth, and one in sixteen
constexpr int32_t CUT[3] = {800, 420, 60}, TIP = 170, SWING = 30000;  // K1's stops, how steep the cuts lie, 256 for one row down to a column across, how far that sways, and how far their ends lean one way and the other
constexpr int32_t ROAM[3] = {0, 4096, 7400}, SIDE = 40;  // K1's too, how far the crest of a line wanders from the crest of the last ones, 256 to a column, and how many columns are kept either side of the panel for that
constexpr int32_t TILT[5] = {0, 0, 0, -190, -520}, SWEEP = 400;  // K1's last one, how far a light that landed wrong is turned away from its line, 256 for one row to a column, and K3's, how much higher the bend gets on the steep half, 256 for twice as high
constexpr int32_t STRIDE[4] = {170, 768, 820, 860}, FAN[4] = {0, 24, 210, 390};  // K2's, how far apart two lines are, 256 to a row, and how far one is turned from the next
constexpr int32_t SLOPE[4] = {-90, 154, 420, 760}, SPACE[4] = {256, 256, 400, 620}, LIFE[4] = {256, 256, 190, 110};  // K3's, how steep a line is, how much farther apart they are than K2 says, and how much of their time they stay, 256 for all of it
constexpr int32_t WAVE[9] = {0, 5200, 6500, 8500, 9500, 8600, 7000, 5400, 4200}, TURN[9] = {150, 165, 185, 215, 260, 340, 450, 600, 800};  // K4's, how high a line is bent, 256 to a row, and how much of a turn that takes from one column to the next, 16384 for a whole one
constexpr int32_t FULL_ = 112, FRESH = 15, HEAD = 12;  // how bright a line is of 127, how much brighter one just struck is, and for how many steps
constexpr int32_t GLOW[3] = {150, 96, 56};  // how much of its light the three rows behind it have
constexpr int32_t STEEP[9] = {256, 256, 220, 190, 166, 146, 130, 118, 108};  // and how much it has itself where the line runs down so many rows from one column to the next
constexpr int32_t SMEAR[8] = {256, 160, 120, 100, 86, 76, 69, 63}, MOVE[10] = {4, 6, 0, 3, 3, 0, 4, 0, 0, 4}, HEAVY = 24;  // turned by hand, a light is drawn along the way it has just come: what it has left over so many rows more than one, how many steps of that way, and which line stands still as K2 packs them
constexpr int32_t RIGHT_[15] = {0, 0, 0, 34, 34, 38, 104, 104, 110, 206, 206, 210, 255, 255, 255}, WRONG[15] = {0, 0, 0, 14, 4, 84, 44, 22, 214, 112, 116, 255, 232, 238, 255};  // light that lands where the sum says, and light that does not
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1536, 512, 256}, FAST[4] = {6, 12, 6, 2};

float loseK = 0.0f, apartK = 2.0f, slopeK = 0.0f, archK = 0.06f;  // where the Lab opens them

static uint8_t lit[W_ * H_], ink[256][3];
static int32_t sine[256], k_[4], now_[10], old_[10], fold[W_ + 2 * SIDE], was_[W_ + 2 * SIDE];
static int32_t us_ = 0, n_ = 0, sub_ = 0, base_ = 0, tie = 0, goal = 0, hold_ = 0;
static bool first = true, ask = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t times(int32_t a, int32_t b) { return (int32_t)((uint32_t)a * (uint32_t)b); }
template <int N> static int32_t pick(const int32_t (&stops)[N], int32_t at, int32_t bits) {
  const int32_t i = at >> bits < N - 2 ? at >> bits : N - 2;
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits);
}
static int32_t wave(int32_t a) {  // 16384 for one
  const int32_t i = (a >> 8) & 255, z = sine[i];
  return z + (((sine[(i + 1) & 255] - z) * (a & 255)) >> 8);
}

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 256; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t i = 0; i < 256; i++) {  // from no light to all of it, for either of the two
    const int32_t* const c = i > 127 ? WRONG : RIGHT_;
    const int32_t v = (i & 127) * 4, j = v >> 7 < 3 ? v >> 7 : 3, g = v - (j << 7), most = j < 3 ? 128 : 124;
    for (int32_t z = 0; z < 3; z++) ink[i][z] = (uint8_t)((c[j * 3 + z] * (most - g) + c[j * 3 + 3 + z] * g) / most);
  }
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t i = 0; i < 10; i++) now_[i] = old_[i] = 0;
  for (int32_t i = 0; i < W_ + 2 * SIDE; i++) fold[i] = was_[i] = 0;
  us_ = 0, sub_ = 0, tie = 0, goal = 0, hold_ = 0, first = true, ask = false;
  n_ = (int32_t)(esp_random() >> 16);
  base_ = (int32_t)(esp_random() >> 17);
}

// What the knobs make of the sum: how far it goes on a beat, how far one line is turned from the next, how steep the cuts are, how far a lost carry sets a light back, 64 rows for the highest place and 32 for the next, how long a line stays, how it lies, how far its crest wanders, how far apart K2 alone would set them, how far what landed wrong is turned, and the bend itself
static void lay() {
  const int32_t turn = (tie * tie * (768 - 2 * tie)) >> 16, flat = pick(WAVE, k_[3], 5), high = flat + ((((flat * clip(k_[2] - 256, 0, 256)) >> 8) * (SWEEP - ((k_[3] * SWEEP) >> 8))) >> 8), round = pick(TURN, k_[3], 5) * 4;
  memcpy(old_, now_, sizeof old_);
  memcpy(was_, fold, sizeof was_);
  now_[5] = pick(LIFE, k_[2] + 256, 8), now_[8] = pick(STRIDE, k_[1], 9), now_[0] = (now_[8] * pick(SPACE, k_[2] + 256, 8)) >> 8, now_[1] = pick(FAN, k_[1], 9), now_[2] = pick(CUT, k_[0] + 256, 8);
  for (int32_t m = 0; m < 2; m++) { const int32_t z = 256 - clip(k_[0] + 256 - m * 256, 0, 256), q = 256 - (m ? z : (z * z) >> 8); now_[3 + m] = (q + (((256 - 2 * q) * turn) >> 8)) * (64 >> m); }
  now_[9] = (pick(TILT, k_[0] + 256, 7) * (256 - turn)) >> 8, now_[6] = pick(SLOPE, k_[2] + 256, 8), now_[7] = (pick(ROAM, k_[0] + 256, 8) * (320 - k_[3])) >> 8;
  for (int32_t i = 0; i < W_ + 2 * SIDE; i++) fold[i] = (high * (16384 - wave(16384 + (40 + SIDE - i) * round))) >> 14;
}
static void step(const int32_t* want) {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d / 8; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -FAST[i], FAST[i]); }
  if (ask && !goal && !tie) ask = false, goal = 256, hold_ = 90;
  if (tie != goal) tie += tie < goal ? 8 : -8;
  else if (hold_) hold_--;
  else goal = 0;
  lay();
  if (++sub_ == BEAT) sub_ = 0, n_ = (n_ + 1) & 16777215, base_ = (base_ + now_[0]) & 32767;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&loseK, &apartK, &slopeK, &archK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, high = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  if (first) first = false, lay(), lay();
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t stride = now_[0], fan = now_[1], cut = now_[2], lean = now_[6], roam = now_[7], tilt = now_[9];
  int32_t go[10], off[4], slide[4];
  for (int32_t i = 0; i < 10; i++) go[i] = size(now_[i] - old_[i]) * MOVE[i];
  for (int32_t i = 0; i < 4; i++) off[i] = ((i & 2 ? now_[3] : 0) + (i & 1 ? now_[4] : 0) + 128) >> 8, slide[i] = (i & 2 ? go[3] : 0) + (i & 1 ? go[4] : 0);
  memset(lit, 0, sizeof lit);
  for (int32_t j = REST[4] - 1; j >= 0; j--) {  // every line that may still be lit, the oldest first
    const int32_t n = (n_ - j) & 16777215, rest = REST[n & 1 ? 0 : n & 2 ? 1 : n & 4 ? 2 : n & 8 ? 3 : 4] * BEAT * now_[5] >> 8, age = j * BEAT + sub_;
    if (age >= rest) continue;
    const int32_t u = 256 - age * 256 / rest, v = ((u * (384 - (u >> 1)) * FULL_) >> 16) + (age < HEAD ? (HEAD - age) * FRESH / HEAD : 0);
    if (!v) continue;
    const int32_t tip = cut + ((wave(times(n, 96)) * TIP) >> 14), turned = lean + ((wave(times(n, 1810)) * fan) >> 14), lead = ((wave(times(n, 128)) * SWING) >> 14) + n * 21;
    const int32_t b = (base_ - j * stride + HEAVY * now_[8] - lead) >> 8, late = size(j * (stride - old_[0]) - HEAVY * (now_[8] - old_[8])) * MOVE[0], top = 20 + ((n * 8) >> 8);
    const int32_t from = SIDE * 256 + ((wave(times(n, 455)) * roam) >> 14), left = from >> 8, part = from & 255;
    for (int32_t x = -1, last = 0, next = 0; x < W_; x++) {
      const int32_t e = x - 28, f = fold[left + x], line = turned * e + f + (((fold[left + x + 1] - f) * part) >> 8) + lead, right = line >> 8, wrong = (line + tilt * e) >> 8, run = right - last, stray = wrong - next;
      last = right, next = wrong;
      if (x < 0) continue;
      const int32_t a = (line - tip * e) >> 8, sum = ((a & 79) + (b & 79)) ^ ((a ^ b) & 48), lost = (((a & b) | ((a | b) & ~sum)) >> 4) & 3;  // added with nothing handed on out of two of the places, and which of them had something to hand on
      const int32_t back = off[lost], d = lost ? stray : run, tall = clip(size(d), 1, 8), far = least((late + size(f - was_[left + x]) * 4 + size(e) * (go[1] + go[6] + (lost ? go[9] : 0)) + slide[lost]) >> 8, 7), y = (lost ? wrong : right) + b - back + top + (d < 0 ? tall - 1 : 0), rows = far + tall, w = (((v * SMEAR[far]) >> 8) * STEEP[tall]) >> 8, tint = back ? 128 : 0;
      for (int32_t i = 0; i < rows + 3; i++) {
        const int32_t l = i < rows ? w : (w * GLOW[i - rows]) >> 8;
        uint8_t* const p = &lit[((y - i) & 127) * W_ + x];
        if (l > (*p & 127)) *p = (uint8_t)(l | tint);
      }
    }
  }
  const uint8_t* p = lit;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++) { const uint8_t* const c = ink[*p++]; PFCanvas::setPixel(x, y, c[0], c[1], c[2]); }
  PFCanvas::present();
}
}  // namespace LostCarry
