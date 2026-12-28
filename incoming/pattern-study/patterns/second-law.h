// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Second Law
// Author:  patternflow-lab
// Lineage: original, pattern round 761, sheet 763; the conduction of heat (J. Fourier, 1822) and the second law of thermodynamics (R. Clausius, 1850), both from memory
// Twin:    incoming/pattern-study/patterns/second-law.js (the JavaScript is the source of truth)
//
// The device's copy of Second Law, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. One number to an LED, how much light it holds. Thirty times a second
// the blades are laid over it, it evens out with the four beside it, and it
// goes a little of the way back. K1 all the way up evens it out five times to a
// step, and that is the dearest place. The page asks every LED how far it is
// from every blade. Here a row is cut to the LEDs the blade can have touched
// first, and the same question is asked of those.
//
// Only the knobs are floats, and libm is never called. The tables are 21 KB
// with the plate and the dye in them, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SecondLaw {
const char* NAME = "Second Law";
const char* const KNOB_LABELS[4] = {"Melt", "Blades", "Cross", "Dye"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_, B_ = 6, WIPE = B_ - 1, STEP = 33333, FULL = 65535;  // five blades and the one a tap sends, thirty steps a second, and 65535 for all the light there is
constexpr int32_t LIFE = 420, THICK = 1024;  // a blade is let go after fourteen seconds if it has not crossed by then, and it is four LEDs through, of 256 each
constexpr int32_t FLOW[5] = {250, 2400, 9600, 30000, 65000};  // what crosses from an LED to the next in a step, out of 65536 for all that is between them
constexpr uint8_t DYE[5][21] = {  // for each, seven steps from none to all
  {0, 0, 6, 20, 6, 34, 104, 6, 36, 226, 28, 34, 248, 118, 112, 206, 196, 236, 232, 248, 255},
  {0, 6, 8, 0, 44, 38, 6, 112, 84, 116, 156, 126, 246, 142, 156, 255, 198, 204, 255, 250, 244},
  {0, 0, 16, 8, 16, 90, 40, 60, 200, 150, 90, 220, 250, 120, 150, 255, 190, 160, 255, 248, 236},
  {4, 0, 16, 36, 14, 92, 80, 60, 190, 84, 140, 224, 100, 210, 214, 186, 246, 222, 255, 255, 250},
  {0, 0, 2, 26, 24, 26, 74, 68, 66, 134, 124, 116, 194, 184, 172, 238, 230, 216, 255, 252, 246},
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float meltK = 0.0f, bladesK = 2.0f, crossK = 0.0f, dyeK = 0.06f;  // where the Lab opens them

struct Blade {
  int32_t x, y, turn, lean, back, pace, half, age;
  bool on, hot;
};
static Blade blade[B_];
static int16_t sine[257];
static uint16_t heat[N_], above[W_];
static int32_t col[W_], row[H_];
static uint8_t ink[1024][3];
static uint32_t dice = 0;
static int32_t k_[4], lit_ = -1, us = 0, clock_ = 0, head = 0, mean = 0, side_ = 1;
static bool first = true, owe = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t draw16() { dice = dice * 1664525u + 1013904223u; return (int32_t)(dice >> 16); }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one

static void room() {  // what every LED would come to if no blade came
  for (int32_t x = 0; x < W_; x++) col[x] = 16000 + ((wave(x * 330 + (clock_ >> 4)) * 6200) >> 14);
  for (int32_t y = 0; y < H_; y++) row[y] = 16000 + ((wave(y * 290 - (clock_ >> 5)) * 7600) >> 14);
}
static void place(int32_t i, int32_t fifths) {  // so far from the middle of the panel to its last corner, the way the blade goes, with one of its ends in view and the other a long way off
  Blade& b = blade[i];
  const int32_t c = wave(b.turn + 16384) >> 2, q = wave(b.turn) >> 2, at = ((size(c) * 32 + size(q) * 64) >> 4) * fifths / 5, end = 15360 - (draw16() >> 2), side = i == WIPE ? 0 : draw16() & 32768 ? end : -end;
  b.x = 131072 + ((at * c - side * q) >> 8), b.y = 262144 + ((at * q + side * c) >> 8);
}
static inline int32_t wide() { return k_[2] < 0 ? ((k_[2] + 256) * 148) >> 8 : 148 + ((k_[2] * 118) >> 8); }
static inline int32_t aim(const Blade& b) { return (int32_t)((uint32_t)head + (uint32_t)(b.back + ((b.lean * wide()) >> 8))); }
static void enter(int32_t i) {
  Blade& b = blade[i];
  int32_t more = 0;
  for (int32_t j = 0; j < B_; j++) if (blade[j].on) more += blade[j].hot ? 9000 : -9000;
  b.hot = mean + more + ((draw16() - 32768) >> 4) < 32768;  // whichever there is less of
  side_ = -side_;
  b.on = true, b.age = 0, b.half = 20480;
  b.pace = 1500 + (draw16() >> 7);  // eleven to fifteen LEDs a second, from either side of the panel
  b.lean = side_ * (9000 + (draw16() >> 2));
  b.back = draw16() & 32768;
  b.turn = aim(b);
}
static void pass(const Blade& b, int32_t thick, int32_t much, bool old, int32_t whole) {  // what is within so far behind the blade comes to what the blade is, and less of it the longer ago that was
  const int32_t c = wave(b.turn + 16384) >> 2, q = wave(b.turn) >> 2, bx = b.x >> 4, by = b.y >> 4, to = b.hot ? 32768 + ((32767 * whole) >> 8) : 32768 - 128 * whole, half = b.half + 128, all = thick + 256;
  const int32_t du = c * 256, dv = q * 256, near = 128 * 4096, far = (128 - all) * 4096;  // u from far to near is where the blade has been
  for (int32_t y = 0; y < H_; y++) {
    int32_t u = (y * 256 - by) * q - bx * c, x = 0, end = W_;
    if (du > 0) {
      if (u < far) x = (far - u) / du;
      if (u >= near) continue;
      const int32_t n = (near - u) / du + 1;
      if (n < end) end = n;
    } else if (du < 0) {
      if (u > near) x = (u - near) / -du;
      if (u <= far) continue;
      const int32_t n = (u - far) / -du + 1;
      if (n < end) end = n;
    } else if (u >= near || u <= far) continue;
    if (x >= end) continue;
    int32_t v = (y * 256 - by) * c + bx * q - dv * x;
    u += du * x;
    uint16_t* h = heat + y * W_ + x;
    for (; x < end; x++, h++, u += du, v -= dv) {
      const int32_t d = 128 - (u >> 12), e = half - size(v >> 12);
      if (d <= 0 || d >= all || e <= 0) continue;
      int32_t w = (least(least(256, d), least(e, all - d)) * much) >> 8;
      if (old) w = w * (all - d) / all;
      *h = (uint16_t)(*h + (((to - *h) * w) >> 8));
    }
  }
}
static bool gone(const Blade& b) {  // within eight LEDs of the last corner of the panel
  const int32_t c = wave(b.turn + 16384) >> 2, q = wave(b.turn) >> 2, bx = b.x >> 4, by = b.y >> 4;
  for (int32_t n = 0; n < 4; n++) if (((((n & 1) * 16128 - bx) * c + ((n >> 1) * 32512 - by) * q) >> 12) > 2048) return false;
  return true;
}
static void wipe() {  // what a tap sends
  Blade& b = blade[WIPE];
  if (b.on) { owe = true; return; }  // one at a time
  b.on = true, b.age = 0, b.hot = mean < 32768, b.turn = head + 16384 + ((draw16() - 32768) >> 2), b.pace = 12288, b.half = 60000;  // ninety LEDs a second
  place(WIPE, -5);
}
static void step() {
  const int32_t n = 512 + (k_[1] < 512 ? k_[1] >> 1 : k_[1] - 256);  // 256 to a blade, and between two whole ones the last is faint
  clock_ = (int32_t)((uint32_t)clock_ + 40u), head = (int32_t)((uint32_t)head + 5u);  // the whole of it turns once in seven minutes
  for (int32_t i = 0; i < B_; i++) {
    Blade& b = blade[i];
    const int32_t whole = i < WIPE ? clip(n - i * 256, 0, 256) : 256;
    if (!b.on) {
      if (i == WIPE || !whole) continue;
      enter(i), place(i, -4);
    }
    if (i < WIPE) b.turn = (int32_t)((uint32_t)b.turn + (uint32_t)clip((int32_t)((uint32_t)aim(b) - (uint32_t)b.turn), -200, 200));
    b.x += (b.pace * wave(b.turn + 16384)) >> 14, b.y += (b.pace * wave(b.turn)) >> 14;
    if (++b.age > LIFE || gone(b) || !whole) { b.on = false; continue; }
    if (i < WIPE) pass(b, THICK, least(110, least(b.age * 6, (LIFE - b.age) * 6)), false, whole);
    else pass(b, THICK * 2, 230, false, 256);
  }
  if (owe && !blade[WIPE].on) owe = false, wipe();
  const int32_t k = k_[0] + 256, g = least(3, k >> 7), all = FLOW[g] + (((FLOW[g + 1] - FLOW[g]) * (k - g * 128)) >> 7), times = all / 13108 + 1, part = all / times >> 2;
  for (int32_t m = 0; m < times; m++) {  // more than a fifth at once would not settle, so it is done in up to five goes
    for (int32_t x = 0; x < W_; x++) above[x] = heat[x];
    uint16_t* h = heat;
    for (int32_t y = 0; y < H_; y++) {
      const uint16_t* under = y < H_ - 1 ? h + W_ : h;  // the last row has itself below it, and that is read before it is written
      int32_t left = h[0], o = h[0];
      for (int32_t x = 0; x < W_; x++, h++) {
        const int32_t right = x < W_ - 1 ? h[1] : o;
        *h = (uint16_t)(o + (((left + right + above[x] + under[x] - 4 * o) * part + 8192) >> 14));
        left = o, above[x] = (uint16_t)o, o = right;
      }
    }
  }
  room();
  int32_t sum = 0;
  uint16_t* h = heat;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0, r = row[y]; x < W_; x++, h++) {  // and it all goes back, two thirds of the way in five seconds and a half
    const int32_t o = *h;
    *h = (uint16_t)(o + (((col[x] + r - o) * 400 + 32768) >> 16)), sum += o >> 3;
  }
  mean = sum >> 10;
}

void setup() {
  dice = esp_random();
  int32_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 257; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int16_t)((y + 8192) >> 14);
    const int32_t u = (int32_t)(((int64_t)x * 16772163 - (int64_t)y * 411733) >> 24);
    y = (int32_t)(((int64_t)y * 16772163 + (int64_t)x * 411733) >> 24), x = u;
  }
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15, lit_ = -1, us = mean = 0, side_ = 1, first = true, owe = false;
  for (int32_t i = 0; i < B_; i++) blade[i] = Blade{};
  head = draw16(), clock_ = draw16() * 16;
  room();
  for (int32_t j = 0; j < N_; j++) heat[j] = (uint16_t)(col[j & 63] + row[j >> 6]);
  for (int32_t i = 0; i < 3; i++) {  // it opens with three blades some way across, and what they would have left by then
    enter(i), blade[i].hot = !(i & 1);
    place(i, i * 2 - 2), pass(blade[i], 23040, 256, true, 256);
  }
  for (int32_t i = 0; i < 40; i++) step();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&meltK, &bladesK, &crossK, &dyeK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], s = d / 6;
    k_[i] = first ? w : k_[i] + (s ? s : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  if (input.btnPressed[0]) wipe();
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us >= STEP) us -= STEP, step();
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  int32_t one[21];
  for (int32_t i = 0; i < 21; i++) one[i] = (DYE[l][i] * (256 - f) + DYE[l + 1][i] * f) >> 8;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t j = i / 171, h = (i - j * 171) * 256 / 171;
    for (int32_t z = 0; z < 3; z++) ink[i][z] = (uint8_t)((one[j * 3 + z] * (256 - h) + one[j * 3 + 3 + z] * h) >> 8);
  }
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit_) lit_ = k_[3], light();
  const uint16_t* h = heat;
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, h++) {
    const uint8_t* c = ink[*h >> 6];
    PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
  }
  PFCanvas::present();
}
}  // namespace SecondLaw
