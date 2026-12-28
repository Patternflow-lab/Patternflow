// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Parallax Barrier
// Author:  patternflow-lab
// Lineage: original, pattern round 763, sheet 765; the parallax barrier, slits in front of a picture that show each eye another part of it (Auguste Berthier, 1896; Frederic E. Ives, 1901), and the moire of two gratings laid over each other (Lord Rayleigh, 1874), all from memory
// Twin:    incoming/pattern-study/patterns/parallax-barrier.js (the JavaScript is the source of truth)
//
// The device's copy of Parallax Barrier, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Where each slit is, and which sheets reach it, does not change on the
// way down the panel, so it is found once a frame. A line of the panel is then
// cut into runs that lie under the same sheets, and how much of the slit each
// lamp gets through is worked out once to a run. The LEDs between the slits
// are only written as black.
//
// Only the knobs are floats, and libm is never called. The tables are 6 KB, and
// nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ParallaxBarrier {
const char* NAME = "Parallax Barrier";
const char* const KNOB_LABELS[4] = {"Turn", "Slits", "View", "Lamps"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = 3, MOST = 16, STEP = 33333, HALF_ = 32768;  // three sheets, sixteen slits at most, thirty steps a second, and 65536 from one slit to the next, half of it open
constexpr int32_t SHUT = 10, HOLD = 34, BACK = 110, CUT = 96;  // steps a tap takes to line them up, to let them lie, and to let them out again, and how steeply a sheet is cut off at its top and its foot
constexpr uint8_t LAMP[60] = {  // for each pair and each lamp, what a narrow slit lets through and what a wide one does
  190, 0, 14, 255, 26, 24, 0, 74, 130, 0, 200, 220,
  200, 40, 0, 255, 110, 24, 0, 50, 190, 0, 145, 231,
  76, 0, 210, 116, 50, 255, 0, 104, 74, 90, 236, 176,
  196, 0, 70, 255, 40, 124, 0, 96, 60, 0, 196, 120,
  92, 89, 83, 166, 160, 150, 92, 89, 83, 166, 160, 150,
};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256}, AGES[3] = {84, 150, 176}, LIFT[3] = {60, 256, 140};  // and of 256, how far along the first sheets are, and how far each lifts off

float turnK = 0.0f, slitsK = 2.0f, viewK = 0.0f, lampsK = 0.06f;  // where the Lab opens them

struct Sheet {
  int32_t x0, x1, y0, y1, age, life, side, off, lean, slip, apart, tilt;
};
static Sheet sheet[N_];
static int32_t sine[257], far_[768], sum[W_ * 3], pair_[12], edge[MOST * 2 + 1], from_[MOST], to_[MOST], mid[MOST], cut[W_];
static uint8_t under[MOST];
static uint32_t dice = 0;
static int32_t k_[4], want[4], lit_ = -1, us = 0, clock_ = 0, tap = 0, open_ = 0, way = 1;
static bool first = true, owe = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t draw16() { dice = dice * 1664525u + 1013904223u; return (int32_t)(dice >> 16); }
static inline int32_t some(int32_t n) { return (draw16() * n) >> 16; }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one
static inline int32_t ease(int32_t u) { const int32_t v = clip(u, 0, 512); return (v * v * (1536 - 2 * v)) >> 12; }  // 32768 for one
static inline int32_t turn(int32_t a) { return ((a + HALF_) & 65535) - HALF_; }
static inline int32_t many(int32_t w) { return w < 512 ? 576 + ((w * 7) >> 3) : 1024 + (w - 512) * 6; }  // 256 to a slit

static void place(int32_t i) {  // one big sheet at the right, a big one anywhere, and a small one
  Sheet& s = sheet[i];
  const bool big = !(i & 1);
  const int32_t w = big ? 28 + some(19) : 14 + some(27);
  const int32_t h = big ? 6 + some(6) : 3 + some(7), rim = big ? 4 : 0;
  s.x0 = i ? rim + some(W_ + 1 - w - 2 * rim) : W_ - w - some(7), s.x1 = s.x0 + w;
  s.y0 = (big ? 1 + some(15 - h) : some(17 - h)) * 8, s.y1 = s.y0 + h * 8;  // eight LEDs to a course, so that breaks often fall at one height
  s.life = 120 + some(90), s.age = -some(24);  // four to seven seconds from lined up to lined up, after up to a second of lying still
  s.side = draw16() & 32768 ? 1 : -1, s.off = 5000 + some(9000), s.lean = (118 + some(80)) * way;  // they all lean one way, since two that crossed would make diamonds
}
static void slant() {  // so many LEDs further down that a sheet starts, for its cut to run on across the black between two lines
  for (int32_t x = 0; x < W_; x++) cut[x] = (128 - (x * 2 - 63) * way * CUT) >> 8;
}
static void settle() {  // how far each sheet has slid, how far apart the lamps are through it, and how far it is turned
  const int32_t bent = 256 + (k_[0] < 0 ? k_[0] : (k_[0] * 3) >> 2);
  for (int32_t i = 0; i < N_; i++) {
    Sheet& s = sheet[i];
    const int32_t u = most(0, s.age) * 1024 / s.life;  // it slides half a slit over, is shut for a moment, and goes on the same way until it lines up with the next
    s.slip = (s.side * (u < 512 ? ease(u * 17 / 16) : -ease((1024 - u) * 17 / 16)) * open_) >> 8;
    const int32_t z = size(s.slip), arch = ((z * (HALF_ - z)) >> 16) + ((((z * z) >> 16) * LIFT[i]) >> 8);  // it is off furthest where it is shut, and lies flat again where it lines up
    s.apart = (s.off * arch) >> 12;
    s.tilt = ((bent * s.lean) >> 8) * ((ease(least(u, 1024 - u) * 2) * open_) >> 15) / (s.y1 - s.y0);  // so much from its top to its foot however tall it is, for one fold to a line and not a row of them
  }
}
static void step() {
  const int32_t both = size(want[1] - k_[1]) > 32 && size(want[2] - k_[2]) > 16 ? 1 : 0, by = (k_[2] < 0 ? 35840 : 10240) / many(k_[1]);  // a knob is caught up with, and however fast K2 and K3 are turned, only so many slits a second go by
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], s = d / 6, top = i == 1 ? (k_[1] < 512 ? 16 : 4) >> both : i == 2 ? by >> both : 64;
    k_[i] += clip(s ? s : d > 0 ? 1 : d < 0 ? -1 : 0, -top, top);
  }
  clock_ = (int32_t)((uint32_t)clock_ + 26u);  // the lamps go once round in eighty-four seconds
  if (tap) {
    tap++;
    open_ = tap <= SHUT ? 256 - (ease(tap * 512 / SHUT) >> 7) : tap <= HOLD ? 0 : ease((tap - HOLD) * 512 / (BACK - HOLD)) >> 7;
    if (tap == HOLD) {
      way = -way, slant();
      for (int32_t i = 0; i < N_; i++) place(i), sheet[i].age = (sheet[i].life * (60 + some(60))) >> 8;
    }
    if (tap >= BACK) tap = owe ? 1 : 0, owe = false, open_ = 256;
  } else for (int32_t i = 0; i < N_; i++) if (++sheet[i].age >= sheet[i].life) place(i);  // it lines up, so it can go anywhere and nobody sees it go
  settle();
}

void setup() {
  dice = esp_random();
  int32_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 257; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (y + 8192) >> 14;
    const int32_t u = (int32_t)(((int64_t)x * 16772163 - (int64_t)y * 411733) >> 24);
    y = (int32_t)(((int64_t)y * 16772163 + (int64_t)x * 411733) >> 24), x = u;
  }
  for (int32_t i = 0; i < 768; i++) far_[i] = least(256, 832000 / (2600 + i * 32));  // what is left of a lamp so far off, for the distance squared over 32
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15, lit_ = -1, us = 0, tap = HOLD + 8, open_ = 0, first = true, owe = false;  // it is switched on with everything lined up, and comes apart in the first two seconds and a bit
  clock_ = draw16() * 4, way = draw16() & 32768 ? 1 : -1;
  slant();
  for (int32_t i = 0; i < N_; i++) place(i), sheet[i].age = (sheet[i].life * AGES[i]) >> 8;
  settle();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&turnK, &slitsK, &viewK, &lampsK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  first = false;
  if (input.btnPressed[0]) { if (tap) owe = true; else tap = 1; }
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us >= STEP) us -= STEP, step();
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  for (int32_t i = 0; i < 12; i++) pair_[i] = (LAMP[l * 12 + i] * (256 - f) + LAMP[l * 12 + 12 + i] * f) >> 8;
}
static inline int32_t over(int32_t j, int32_t x, int32_t y) {  // which sheets lie over this LED of a slit
  const int32_t v = y + cut[x];
  int32_t on = 0;
  for (int32_t i = 0; i < N_; i++) if ((under[j] >> i) & 1 && v >= sheet[i].y0 && v < sheet[i].y1) on |= 1 << i;
  return on;
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit_) lit_ = k_[3], light();
  const int32_t n = many(k_[1]), m = (n + 255) >> 8;
  const int32_t a = ((k_[2] * 440) >> 8) - (((256 - size(k_[2])) * 250) >> 8) + ((wave((int32_t)((uint32_t)clock_ * 2u)) * 200) >> 14);
  for (int32_t j = 0; j <= m * 2; j++) {  // the sheet from an angle, a line and the bar beside it getting smaller with how far off they are, in 1024ths of an LED, and what does not fit is squeezed against the left
    const int32_t u = most(-1024, 1024 - j * 262144 / n);
    edge[j] = 32768 + (u + a) * 32768 / (1024 + ((a * u) >> 10));
  }
  for (int32_t j = 0; j < m; j++) {  // whole LEDs, and every line goes over to the next at a moment of its own
    const int32_t wide = (edge[j * 2] - edge[j * 2 + 2]) >> 2, odd = (j * 397 + 200) & 1023, at = most(0, 2048 - (j * 2 + 1) * 262144 / n) >> 5;
    from_[j] = (edge[j * 2 + 2] + wide + odd) >> 10, to_[j] = most(from_[j] + 1, (edge[j * 2] - wide + odd) >> 10), mid[j] = edge[j * 2 + 1] >> 10, under[j] = 0;
    for (int32_t i = 0; i < N_; i++) if (at >= sheet[i].x0 && at < sheet[i].x1) under[j] |= 1 << i;  // a slit is under a sheet or it is not
  }
  const int32_t c = wave((int32_t)((uint32_t)clock_ + 16384u)), q = wave(clock_), r = 34 + (wave(clock_ >> 2) >> 11), lx = (c * 17) >> 14, ly = (q * r) >> 14;  // the lamps go round the middle of the panel, across from each other
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t i = 0; i < W_ * 3; i++) sum[i] = 0;
    for (int32_t j = 0; j < m; j++) {
      const int32_t x0 = from_[j], x1 = to_[j], stop = least(W_, x1), wide = x1 - x0, rise = mid[j] * 2 - 63;
      for (int32_t x = x0, e = 0; x < stop; x = e) {  // as far as the same sheets lie over it
        const int32_t on = under[j] ? over(j, x, y) : 0;
        for (e = under[j] ? x + 1 : stop; e < stop && over(j, e, y) == on;) e++;
        for (int32_t l = 0; l < 2; l++) {
          int32_t lo = 0, hi = HALF_;
          for (int32_t i = 0; i < N_; i++) if ((on >> i) & 1) {
            const Sheet& s = sheet[i];
            const int32_t o = turn(s.slip + s.tilt * ((y * 2 - s.y0 - s.y1 - ((rise * way * CUT) >> 7)) >> 1) + (l ? s.apart : -s.apart));
            lo = most(lo, o), hi = least(hi, o + HALF_);
          }
          if (hi - lo < 512) continue;
          const int32_t dx = mid[j] - (l ? 32 + lx : 32 - lx), dy = y - (l ? 64 + ly : 64 - ly), i = far_[(dx * dx + dy * dy) >> 5], f = (least(256, (hi - lo) >> 6) * i) >> 8;
          const int32_t* p = pair_ + l * 6;
          const int32_t a0 = x0 * 256 + ((wide * lo) >> 7), a1 = x0 * 256 + ((wide * hi) >> 7);
          const int32_t red = (((p[0] << 8) + (p[3] - p[0]) * f) >> 8) * i, green = (((p[1] << 8) + (p[4] - p[1]) * f) >> 8) * i, blue = (((p[2] << 8) + (p[5] - p[2]) * f) >> 8) * i;
          int32_t at = most(x, a0 >> 8), * o = sum + at * 3;
          for (; at < e && at * 256 < a1; at++, o += 3) {
            const int32_t much = least(a1, at * 256 + 256) - most(a0, at * 256);
            o[0] += (red * much) >> 8, o[1] += (green * much) >> 8, o[2] += (blue * much) >> 8;
          }
        }
      }
    }
    const int32_t* o = sum;
    for (int32_t x = 0; x < W_; x++, o += 3) PFCanvas::setPixel(x, y, (uint8_t)least(255, o[0] >> 8), (uint8_t)least(255, o[1] >> 8), (uint8_t)least(255, o[2] >> 8));
  }
  PFCanvas::present();
}
}  // namespace ParallaxBarrier
