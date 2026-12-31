// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Conical Phase
// Author:  patternflow-lab
// Lineage: original, pattern round 805, sheet 807. The cone every spin of a
//          helimagnet leans on, and how a field closes it. From memory
// Twin:    incoming/pattern-study/patterns/conical-phase.js (the JavaScript is the source of truth)
//
// The device's copy of Conical Phase, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. How strong the field is and how far it leans the sheet are a square
// along a row, five products to an LED. Which way a mirror leans is one 32 bit
// number that has the same step added from each LED to the next, and its top
// ten bits look up the cosine. How bright and which colour is one more look.
// draw() divides nothing and takes no root. A knob that moves makes a table over,
// and that and a tap are where the few divisions are. The tables take 16 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ConicalPhase {
const char* NAME = "Conical Phase";
const char* const KNOB_LABELS[4] = {"Field", "Tube", "Agree", "Far"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, -1.0f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t STEP = 8;  // 1024 to a second
constexpr uint32_t NEXT[2] = {3242174893u, 2447445414u};  // how much further round every mirror leans than the one on its left and the one above it, 4294967296 to a turn
constexpr int32_t WALK = 7400000;  // how much further round they all go in a step
constexpr uint32_t SWEEP = 4194304u;  // and how much further round again the field takes them, once round where it is as strong as closes the cones
constexpr int32_t LEAN = 27648;  // how far a mirror leans where there is no field, 65536 from one lamp to the next of its kind
constexpr int32_t TILT[3] = {6920602, 235930, 1376};  // how far the field leans the whole sheet, in the middle, by an LED, and by an LED times an LED
constexpr int32_t HOLD[3] = {2950, 2050, 2560};  // how strong the field is in the middle, 4096 to what closes the cones, and how much K1 takes away and adds
constexpr int32_t PULL[2] = {26214, 275};  // how much stronger it is by an LED and by an LED times an LED, 4194304 to what closes the cones
constexpr int32_t NEAR_ = 2662;  // K4 has the lamps nearer or further off by as much as this, 4096 to where they open
constexpr int32_t AIM = 32768;  // what stays where it is when they do. It is off to one side, so that everything slides
constexpr int32_t DRIVE[2] = {18931, -1262}, TIE[2] = {8300, 6310}, DRAG = 253;  // what turns the two magnets, how hard they turn each other, and how much of it is lost, 65536 to all
constexpr int32_t FLICK[2] = {22649242, 72};  // how quickly a tap would turn the two on if it came at once, 4294967296 to a turn in a step, and how much of the push goes into it in a step and of the turning is lost, 1024 to all
constexpr int32_t AGREE = 58;  // how nearly all the mirrors lean one way with K3 up, 64 to every one
// the two lamps, 65536 from one to the next of its kind: where each hangs, how broad it is and how far its light falls off with K2 down, in the middle and up
constexpr int32_t LAMP[2][7] = {{18022, 0, 3300, 2458, 12288, 12288, 4915}, {-13517, 0, 2300, 1229, 8602, 9830, 4915}};
constexpr int32_t INK[2][4][4] = {{{0, 4, 4, 7}, {90, 88, 80, 71}, {170, 200, 187, 167}, {256, 255, 250, 238}}, {{0, 4, 4, 7}, {90, 15, 25, 64}, {200, 40, 66, 170}, {256, 40, 66, 170}}};

float fieldK = 0.0f, tubeK = 2.0f, agreeK = 0.0f, farK = 0.06f;  // where the Lab opens them

static uint32_t seed_, tone_[2048];
static int32_t k_[4], on_, part_, left_, rest_, a_[2], v_[2], push_, spin_, off_, walk_, side_[1024];
static int16_t cos_[1024], lean_[1025];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wide(int64_t a, int64_t b, int32_t k) { return (int32_t)((a * b) >> k); }  // a product too large for 32 bits, and down again
static inline int32_t add(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }  // the turning goes round and round, past 32 bits and on
static inline int32_t sub(int32_t a, int32_t b) { return (int32_t)((uint32_t)a - (uint32_t)b); }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

static void tune() {  // the light of the two lamps, by how far a mirror leans
  const int32_t q = k_[1] >> 5, i = q < 4096 ? 1 : 3, h = q < 4096 ? q : q - 4096, t = (h * (12288 - h)) >> 13;  // most at first
  int32_t core[2], soft[2];
  for (int32_t z = 0; z < 2; z++) {
    const int32_t* const l = LAMP[z];
    core[z] = l[i] + (((l[i + 2] - l[i]) * t) >> 12), soft[z] = l[i + 1] + (((l[i + 3] - l[i + 1]) * t) >> 12);
  }
  for (int32_t n = 0; n < 2048; n++) {
    int32_t best = 0, ink = 0;
    for (int32_t z = 0; z < 2; z++) {
      const int32_t d = mag((int16_t)(n * 32 - LAMP[z][0])), v = clip(256 - (d - core[z]) * 256 / soft[z], 0, 256);
      if (v > best) best = v, ink = z;
    }
    int32_t j = 0;
    while (j < 2 && best > INK[ink][j + 1][0]) j++;
    const int32_t* const c = INK[ink][j];
    const int32_t* const e = INK[ink][j + 1];
    tone_[n] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[n] |= (uint32_t)(c[z] + (e[z] - c[z]) * (best - c[0]) / (e[0] - c[0])) << (8 * z - 8);
  }
}

static void step() {  // two magnets that turn in each other's field, one of them driven
  const int32_t p = sine((add(a_[0], a_[1]) >> 16) & 65535), m = sine((sub(a_[0], a_[1]) >> 16) & 65535);
  v_[0] += DRIVE[0] - ((TIE[0] * p) >> 14) - ((TIE[1] * m) >> 14) - wide(v_[0], DRAG, 16);
  v_[1] += DRIVE[1] - ((TIE[0] * p) >> 14) + ((TIE[1] * m) >> 14) - wide(v_[1], DRAG, 16);
  a_[0] = add(a_[0], v_[0]), a_[1] = add(a_[1], v_[1]), off_ = add(off_, spin_);
  const int32_t push = wide(push_, FLICK[1], 10);
  push_ -= push, spin_ += push - wide(spin_, FLICK[1], 10), walk_ = add(walk_, WALK);
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = v_[0] = v_[1] = push_ = spin_ = off_ = walk_ = 0, rest_ = 999;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t i = 0; i < 1024; i++) cos_[i] = (int16_t)sine(i * 64 + 16384);
  for (int32_t i = 0; i <= 1024; i++) lean_[i] = (int16_t)root(268435456u - (uint32_t)(i * i) * 256u);
  for (int32_t i = 0; i < 2; i++) a_[i] = (int32_t)((uint32_t)deal(65536) << 16);
  for (int32_t i = 1500 + deal(1000); i > 0; i--) step();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&fieldK, &tubeK, &agreeK, &farK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(999, rest_ + t);
  bool moved = !on_, aside = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE), moved = moved || i == 1, aside = aside || i == 2;
  }
  on_ = 1;
  if (moved) tune();
  if (aside) for (int32_t i = 0, k = wide(k_[2], 114688 - ((3 * k_[2]) >> 2), 16); i < 1024; i++) side_[i] = (int32_t)((uint32_t)(1023 - i) * (uint32_t)(k * AGREE));  // every mirror goes on round, all the same way, to where they agree
  if (input.btnPressed[3] && rest_ > 350) {  // both the way they are going, and less far the thinner the lamps are and the more of them there are
    const int32_t less = least(least(3440 + (k_[1] >> 6), 4096), 16777216 / (4096 + (((k_[3] >> 4) * NEAR_) >> 12))), far = wide(FLICK[0], (((less * less) >> 12) * less) >> 12, 12);
    rest_ = 0, push_ = v_[1] < 0 ? -far : far;
  }
  for (left_ += t; left_ >= STEP; left_ -= STEP) step();
}

void draw() {
  const int32_t by = 4096 + (((k_[3] >> 4) * NEAR_) >> 12);  // how far off the lamps are, 4096 to where they open
  const int32_t ta = (add(sub(a_[0], off_), ((v_[0] - spin_) * left_) >> 3) >> 16) & 65535, tb = (add(add(a_[1], off_), ((v_[1] + spin_) * left_) >> 3) >> 16) & 65535;
  const int32_t ca = sine(ta + 16384), sa = sine(ta), cb = sine(tb + 16384), sb = sine(tb);
  const int32_t f0 = wide(TILT[0], by, 12), f1 = wide(TILT[1], by, 12), f2 = wide(TILT[2], by, 12), amp = wide(LEAN, by, 12), aim = AIM - ((AIM * by) >> 12);
  const int32_t fx = wide(f1, ca, 14), fy = wide(f1, sa, 14), fd = wide(f2, cb, 14), fm = wide(f2, sb, 13), mid = wide(f0, cb, 14);
  const int32_t hold = (HOLD[0] + ((HOLD[k_[0] < 0 ? 1 : 2] * (k_[0] >> 4)) >> 12)) * 1024, hx = wide(PULL[0], cb, 14), hy = wide(PULL[0], sb, 14), hd = wide(PULL[1], ca, 14), hm = wide(PULL[1], sa, 13);
  const uint32_t walk = (uint32_t)walk_ + (uint32_t)((WALK * left_) >> 3) - (uint32_t)(hold >> 12) * SWEEP;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  for (int32_t y = 0; y < H; y++) {
    const int32_t q = 2 * y - 127;
    // across a row both are a square and no more, in half LEDs from the middle
    const int32_t a0 = mid - fy * q - fd * q * q, a1 = fx + fm * q, b0 = hold + hy * q - hd * q * q, b1 = hx + hm * q;
    uint32_t turn = NEXT[1] * (uint32_t)(y - 64) - NEXT[0] * 32u;
    for (int32_t x = 0, p = -63; x < W; x++, p += 2, turn += NEXT[0]) {
      const int32_t h = (b0 + p * (b1 + p * hd)) >> 12;
      int32_t at = ((a0 + p * (a1 + p * fd)) >> 10) + aim;
      if (h < 1024) at += (((lean_[h < 0 ? 0 : h] * cos_[(turn + (uint32_t)side_[turn >> 22] + walk + (uint32_t)h * SWEEP) >> 22]) >> 14) * amp) >> 14;
      const uint32_t rgb = tone_[(at & 65535) >> 5];
      PFCanvas::setPixel(x, y, (uint8_t)rgb, (uint8_t)(rgb >> 8), (uint8_t)(rgb >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace ConicalPhase
