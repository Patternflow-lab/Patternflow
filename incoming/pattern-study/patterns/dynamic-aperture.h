// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dynamic Aperture
// Author:  patternflow-lab
// Lineage: original, pattern round 789, sheet 791. A ring that stores a beam
//          has sextupole magnets in it, whose push grows with the square of how
//          far out a particle flies. Near the middle the beam goes round for
//          hours, and past a certain edge the same magnets throw it out. The
//          edge is called the dynamic aperture, and Michel Henon worked out the
//          same map in 1969, for stars. From memory
// Twin:    incoming/pattern-study/patterns/dynamic-aperture.js (the JavaScript is the source of truth)
//
// The device's copy of Dynamic Aperture, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The kicks are taken back for a point at every other LED, 2145 of them,
// eight kicks each. Between four points everything runs straight, so a look is
// two additions and two comparisons, four looks to an LED. Where the sheet is
// torn too far to be lit nothing is looked at.
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include <math.h>

namespace DynamicAperture {
const char* NAME = "Dynamic Aperture";
const char* const KNOB_LABELS[4] = {"Crease", "Force", "Panes", "Gap"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t NX = 33, NY = 65, HELD = 8, FAR_ = 87040;  // a point at every other LED, the kicks it is bent by, and 340 LEDs, 256 to one
constexpr int32_t LOW_[4] = {0, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {0.0f, 0.0f, -1.0f, -1.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t GLOW[5][3] = {{0, 0, 0}, {0, 0, 96}, {60, 20, 255}, {230, 60, 255}, {255, 226, 255}};  // from pulled apart to not at all
constexpr uint16_t TURNS[5] = {10600, 14200, 18400, 22800, 25200};  // how far round it is from one kick to the next, 65536 to a circle

float creaseK = 0.0f, forceK = 2.0f, panesK = 0.0f, gapK = 0.06f;  // where the Lab opens them

static uint8_t ink_[1025][3];
static int16_t wave_[1025], lit_[NX * NY], haze_[NX * NY];
static int32_t px_[NX * NY], py_[NX * NY], over_[NX];
static int32_t k_[4], at_[HELD], hit_[HELD], turn_, left_, age_, wait_, part_, rest_;
static uint32_t dice_, n_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}

static void kick() {  // the longer it waited, the harder it comes. A tap soon after another is a light one
  for (int32_t i = HELD - 1; i > 0; i--) hit_[i] = hit_[i - 1], at_[i] = at_[i - 1];
  const uint32_t h = mix(dice_, ++n_);
  if (--left_ < 0) left_ = 5 + ((h >> 8) & 3), turn_ = TURNS[(h >> 12) % 5];
  hit_[0] = clip(100 + ((age_ * 66) >> 8), 130, 380), at_[0] = (at_[0] + turn_) & 65535;
  age_ = 0, wait_ = 450 + (((h & 255) * 650) >> 8);  // milliseconds to the next
}

void setup() {
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  dice_ = esp_random(), n_ = 0, turn_ = 0, left_ = 0, wait_ = 0, part_ = 0, rest_ = 0;
  for (int32_t i = 0; i <= 1024; i++) {
    wave_[i] = (int16_t)floor(sin((double)i * 3.141592653589793 / 512.0) * 16384.0 + 0.5);
    const int32_t u = i * 4, j = least(3, u >> 10), g = u - (j << 10);
    for (int32_t z = 0; z < 3; z++) ink_[i][z] = (uint8_t)(GLOW[j][z] + (((GLOW[j + 1][z] - GLOW[j][z]) * g) >> 10));
  }
  for (int32_t i = 0; i < HELD; i++) at_[i] = 0, hit_[i] = 0;
  at_[0] = (int32_t)(dice_ & 65535);
  for (int32_t i = 0; i < HELD; i++) age_ = 700, kick();
  age_ = 300;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&creaseK, &forceK, &panesK, &gapK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000, age_ += ms, rest_ = most(0, rest_ - ms);
  const bool tap = input.btnPressed[1] && !rest_;
  if (tap) rest_ = 170;  // pressed again sooner it does nothing, so it can not be made to flash
  if (tap || age_ >= wait_) kick();
}

static inline int32_t doublings(int32_t q) {  // 64 to one
  const int32_t l = 31 - __builtin_clz((uint32_t)q | 1u);
  return l * 64 + (l > 6 ? (q >> (l - 6)) & 63 : (q << (6 - l)) & 63);
}
static inline int32_t sine(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 6;
  return wave_[i] + (((wave_[i + 1] - wave_[i]) * (a & 63)) >> 6);
}
static inline int32_t apart(int32_t a, int32_t b) {  // 256 when they are as far apart as at first
  const int32_t u = clip((px_[b] - px_[a]) >> 5, -8000, 8000), v = clip((py_[b] - py_[a]) >> 5, -8000, 8000);
  return u * u + v * v;
}

void draw() {
  const int32_t hard = k_[1] < 512 ? 40 + ((k_[1] * 27) >> 6) : 256 + (((k_[1] - 512) * 56) >> 8), square = (357 * hard) >> 8, line = (2500 * (hard > 256 ? 256 + ((hard - 256) >> 2) : hard)) >> 8, soft = 256 - k_[0];
  const int32_t gone = (least(256, age_ * 256 / wait_) * 160) >> 8;  // the oldest kick is let go while the newest waits, five eighths of it. The rest goes when the next one comes
  int32_t co[HELD], si[HELD], bend[HELD], fold[HELD], push[HELD];
  for (int32_t i = 0; i < HELD; i++) {
    const int32_t w = (hit_[i] * (i == HELD - 1 ? 256 - gone : 256)) >> 8;
    co[i] = sine(at_[i] + 16384), si[i] = sine(at_[i]), bend[i] = (((square * w) >> 8) * soft) >> 8, fold[i] = (((line * w) >> 8) * k_[0]) >> 8, push[i] = (7040 * w) >> 8;
  }
  for (int32_t y = 0, j = 0; y < NY; y++) for (int32_t x = 0; x < NX; x++, j++) {  // where every point was before the kicks, the last one taken back first
    int32_t X = x * 512 - 4096, Y = y * 512 - 21504;
    int16_t stays = 1;
    for (int32_t i = 0; i < HELD; i++) {
      const int32_t a = (co[i] * X + si[i] * Y) >> 14, b = a >> 3;  // how far out it flies, along the way the magnet pushes by
      const int32_t v = clip(((((b * b) >> 8) * bend[i]) >> 9) + ((((a < 0 ? -a : a) >> 2) * fold[i]) >> 10) - push[i], -120000, 120000);
      X += (si[i] * v) >> 14, Y -= (co[i] * v) >> 14;
      if (X > FAR_ || X < -FAR_ || Y > FAR_ || Y < -FAR_) { X = clip(X, -FAR_, FAR_), Y = clip(Y, -FAR_, FAR_), stays = 0; break; }
    }
    px_[j] = X, py_[j] = Y, lit_[j] = stays;
  }
  for (int32_t x = 0; x < NX; x++) over_[x] = 0;
  for (int32_t y = 0, j = 0; y < NY; y++) for (int32_t x = 0, last = 0; x < NX; x++, j++) {  // how far the sheet is pulled apart there. The farther, the darker, black at 5.4 doublings
    const int32_t next = x < NX - 1 ? apart(j, j + 1) : 0, below = y < NY - 1 ? apart(j, j + NX) : 0;
    const int32_t q = most(0, doublings((most(last, next) + most(over_[x], below)) >> 1) - 512);
    last = next, over_[x] = below, haze_[j] = (int16_t)q, lit_[j] = lit_[j] ? (int16_t)clip(1024 - ((q * 759) >> 8), 0, 1024) : 0;
  }
  const int32_t scale = 2048 + k_[2] * (k_[2] < 0 ? 4 : 9), wide = 45875 - k_[3] * (k_[3] < 0 ? 69 : 60), lo = (65536 - wide) >> 1, mean = ((wide >> 8) * (wide >> 8)) >> 6;  // 65536 to a pane and the gap after it
  const int32_t melt = 1838 - 2 * doublings(scale);  // from there on a pane is about as fine as the LEDs, and melts into the gap round it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < NY - 1; y++) for (int32_t x = 0; x < NX - 1; x++) {  // two by two LEDs between four points
    const int32_t j = y * NX + x, m = j + NX, l0 = lit_[j], l1 = lit_[j + 1], l2 = lit_[m], l3 = lit_[m + 1];
    if (!(l0 | l1 | l2 | l3)) {
      for (int32_t i = 0; i < 4; i++) PFCanvas::setPixel(2 * x + (i & 1), 2 * y + (i >> 1), 0, 0, 0);
      continue;
    }
    const int32_t fine = clip((((haze_[j] + haze_[j + 1] + haze_[m] + haze_[m + 1]) >> 2) - melt) * 2, 0, 256);
    const int32_t u0 = (px_[j] * scale) >> 8, u1 = (px_[j + 1] * scale) >> 8, u2 = (px_[m] * scale) >> 8, u3 = (px_[m + 1] * scale) >> 8, v0 = (py_[j] * scale) >> 8, v1 = (py_[j + 1] * scale) >> 8, v2 = (py_[m] * scale) >> 8, v3 = (py_[m + 1] * scale) >> 8;
    for (int32_t r = 0; r < 2; r++) {
      int32_t n0 = 0, n1 = 0;
      if (fine < 256) for (int32_t q = 0; q < 2; q++) {  // four looks for every LED
        const int32_t g = 4 * r + 2 * q + 1, ua = u0 * (8 - g) + u2 * g, va = v0 * (8 - g) + v2 * g, ub = u1 * (8 - g) + u3 * g - ua, vb = v1 * (8 - g) + v3 * g - va;
        int32_t u = 8 * ua + ub - (lo << 6), v = 8 * va + vb - (lo << 6);
        for (int32_t f = 1; f < 8; f += 2, u += 2 * ub, v += 2 * vb)
          if (((u >> 6) & 65535) < wide && ((v >> 6) & 65535) < wide) { if (f < 4) n0 += 256; else n1 += 256; }
      }
      n0 += ((mean - n0) * fine) >> 8, n1 += ((mean - n1) * fine) >> 8;
      const int32_t g = 1 + 2 * r, la = l0 * (4 - g) + l2 * g, lb = l1 * (4 - g) + l3 * g;
      const uint8_t *const o = ink_[(la * 3 + lb) >> 4], *const p = ink_[(la + lb * 3) >> 4];
      PFCanvas::setPixel(2 * x, 2 * y + r, (uint8_t)((o[0] * n0) >> 10), (uint8_t)((o[1] * n0) >> 10), (uint8_t)((o[2] * n0) >> 10));
      PFCanvas::setPixel(2 * x + 1, 2 * y + r, (uint8_t)((p[0] * n1) >> 10), (uint8_t)((p[1] * n1) >> 10), (uint8_t)((p[2] * n1) >> 10));
    }
  }
  PFCanvas::present();
}
}  // namespace DynamicAperture
