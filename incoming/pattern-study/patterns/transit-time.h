// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Transit Time
// Author:  patternflow-lab
// Lineage: original, pattern round 790, sheet 792. The tube is called a reflex
//          klystron. Its electrons go past a gap where the voltage swings, so
//          some leave faster than others, and a plate ahead turns them all
//          round. The fast ones go farther and are gone longer, and so they
//          come home together with slow ones that left after them. How long each
//          is away is its transit time, and the bunches are what makes the tube
//          ring. From memory
// Twin:    incoming/pattern-study/patterns/transit-time.js (the JavaScript is the source of truth)
//
// The device's copy of Transit Time, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No grain is remembered, so there is nothing to step. Every frame goes
// through all that can be in the air, thirty to forty thousand of them, at two
// multiplications for how fast and how far and one for the slant. Those thrown
// at one time are taken together, which leaves out the columns none of them can
// be seen in.
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TransitTime {
const char* NAME = "Transit Time";
const char* const KNOB_LABELS[4] = {"Grains", "Throw", "Uneven", "Pleats"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, LEFT_ = 78, COLS = LEFT_ + W;  // the panel, and the columns to the left of it that lean into it
constexpr int32_t PULL = 832, LOST = 4928;  // LEDs a second a second, and the speed past which a grain does not come back. Speeds are 64 to one
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {-1.0f, 0.0f, -1.0f, -1.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t INK[2][4][3] = {{{62, 20, 196}, {104, 90, 236}, {186, 180, 250}, {250, 248, 255}}, {{118, 0, 80}, {210, 60, 56}, {250, 160, 84}, {255, 244, 206}}};  // rising and falling, from alone to crowded

float grainsK = 0.0f, throwK = 2.0f, unevenK = 0.0f, pleatsK = 0.06f;  // where the Lab opens them

static uint8_t up_[W * H], down_[W * H], ink_[64][6], glow_[64], lean_[H + 1];
static int16_t wave_[1025], beat_[1024], odds_[256], swing_[256];
static int32_t late_[COLS], jog_[COLS], ago_[COLS], turn_[COLS], last_[COLS];
static int32_t k_[4], part_, step_, way_, rest_;
static uint32_t dice_, phase_, sway_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static inline int32_t many(int32_t k) { return k < 0 ? 640 + ((8320 * (256 + k) * (256 + k)) >> 16) : 8960 + k * 8; }  // grains a second in a column, 256 to one

void setup() {
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  dice_ = esp_random(), part_ = 0, step_ = 0, way_ = 1, rest_ = 0;
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t z = 64 * (i & 256 ? 256 - (i & 255) : i & 255), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    wave_[i] = (int16_t)(i & 512 ? -h : h);  // a sine, 16384 to one
  }
  for (int32_t i = 0; i < 1024; i++) {
    int32_t v = wave_[i];
    for (int32_t r = 0; r < 2; r++) v = (v * (24576 - ((v * v) >> 15))) >> 14;  // hard and soft throws last longer than the change from one to the other
    beat_[i] = (int16_t)clip(v, -16384, 16384);
  }
  for (int32_t i = 0; i < 256; i++) odds_[i] = (int16_t)(102 + (((int32_t)(mix(dice_, (uint32_t)i + 1u) & 255u) * 154) >> 8));  // no two swings of the throw are as wide
  for (int32_t l = 0; l < 64; l++) for (int32_t d = 0; d < 2; d++) for (int32_t z = 0; z < 3; z++) {
    const int32_t u = most(0, l - 1) * 768 / 62, j = least(2, u >> 8), g = u - (j << 8);
    ink_[l][d * 3 + z] = (uint8_t)(l ? INK[d][j][z] + (((INK[d][j + 1][z] - INK[d][j][z]) * g) >> 8) : 0);
  }
  for (int32_t g = 0; g < 64; g++) glow_[g] = (uint8_t)(g < 42 ? 1 + (42 - g) * 62 / 42 : 1);  // by how far it is to the next grain, 64 to an LED. Two thirds of an LED apart they still leave holes, so only closer ones burn
  for (int32_t x = 0; x < COLS; x++) late_[x] = (x * 40503 + 9973) & 65535, jog_[x] = (late_[x] * (x - LEFT_ + 6)) >> 8;  // no two columns next to each other throw at once
  for (int32_t y = 0; y <= H; y++) lean_[y] = (uint8_t)((y * 154) >> 8);  // LEDs to the right for LEDs up
  phase_ = mix(dice_, 401u), sway_ = mix(dice_, 402u);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&grainsK, &throwK, &unevenK, &pleatsK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  part_ += us * 1024;
  const int32_t t = part_ / 15625;  // 65536 to a second
  part_ -= t * 15625, rest_ = most(0, rest_ - us);
  if (input.btnPressed[2] && !rest_) way_ = -way_, rest_ = 240000;  // pressed again sooner it does nothing, so it can not be made to flash
  phase_ += (uint32_t)(way_ * t * 41), sway_ += (uint32_t)(way_ * t * 4693);  // the throw goes from hard to soft and back in 6.2 seconds, and in 14 the slant of it goes over and back
  step_ = (step_ + way_ * t * many(k_[0])) & 0xffffff;
}

static inline int32_t sine(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 6;
  return wave_[i] + (((wave_[i + 1] - wave_[i]) * (a & 63)) >> 6);
}
static inline int32_t high(int32_t v, int32_t a) { return a <= 0 ? 0 : clip((a * (v - ((PULL * a) >> 11))) >> 16, 0, H); }  // LEDs up, for a speed and a time, 1024 to a second
static inline void show(uint8_t* to, int32_t x, int32_t y, uint8_t c) {  // of those going one way the most crowded is seen
  const int32_t X = x - LEFT_ + lean_[y];
  if ((uint32_t)X >= (uint32_t)W) return;
  uint8_t* const p = to + (H - 1 - y) * W + X;
  if (c > *p) *p = c;
}

void draw() {
  const int32_t every = 16777216 / many(k_[0]), now = (int32_t)(((uint32_t)(step_ >> 8) * (uint32_t)every) >> 16);  // from one grain to the next, 65536 to a second
  const int32_t hard = 1728 + ((k_[1] * 784) >> 8), wide = (hard * (61 + ((k_[2] * (k_[2] < 0 ? 53 : 120)) >> 8))) >> 8;
  const int32_t more = most(0, k_[0]), burn = 65536 / (256 + ((more * 3) >> 1)), close = 64 + ((more * 128) >> 8);  // past the middle a grain stands for up to two and a half, and fills what is open between it and the one before
  const int32_t pleat = ((1669 * (256 + k_[3])) >> 8) + (k_[3] > 0 ? (k_[3] * k_[3] * 3000) >> 16 : 0), phase = (int32_t)(phase_ >> 8), sway = (int32_t)(sway_ >> 16);
  uint8_t* const rise = way_ < 0 ? down_ : up_, *const fall = way_ < 0 ? up_ : down_;
  for (int32_t i = 0; i < 256; i++) swing_[i] = (int16_t)((wide * odds_[i]) >> 8);
  for (int32_t x = 0; x < COLS; x++) ago_[x] = (int32_t)(((uint32_t)late_[x] * (uint32_t)every) >> 16), turn_[x] = (ago_[x] * 41) >> 8, last_[x] = 1 << 30;
  memset(up_, 0, sizeof up_), memset(down_, 0, sizeof down_);
  const int32_t fast = hard + wide, slow = hard - wide, end = 2048 * least(fast, LOST) / PULL + (every >> 6);
  int32_t tilt = (pleat * sine(sway + ((every * 4693) >> 16) - ((now * 4693) >> 16))) >> 14;
  for (int32_t old = now; (old >> 6) < end; old += every) {  // all that were thrown at one time, the newest first
    const int32_t a0 = (old - every) >> 6, a1 = old >> 6, young = tilt;
    tilt = (pleat * sine(sway - (((old >> 4) * 4693) >> 12))) >> 14;
    const int32_t top = least(H, most(high(fast, a0), high(fast, a1)) + 1), foot = least(high(slow, a0), high(slow, a1));
    if (foot >= H) continue;
    const int32_t from = LEFT_ - lean_[top], until = COLS - lean_[foot], bend = young - tilt;
    int32_t base = phase - ((old * 41) >> 8) + tilt * (from - LEFT_ + 6);
    for (int32_t x = from; x < until; x++, base += tilt) {
      const int32_t p = base + turn_[x] + ((bend * jog_[x]) >> 8), a = (old - ago_[x]) >> 6;
      const int32_t v = hard + ((swing_[(p >> 16) & 255] * beat_[(p >> 6) & 1023]) >> 14), pull = PULL * a;
      const int32_t h = a * (v - (pull >> 11)), was = last_[x], gap = (h > was ? h - was : was - h) >> 10;  // 64 to an LED
      last_[x] = h;
      if ((uint32_t)h >= (uint32_t)(H << 16)) continue;
      const bool falls = (pull >> 10) > v;
      if (falls && v > LOST) continue;
      uint8_t* const to = falls ? fall : rise;
      const int32_t near = gap < 256 ? (gap * burn) >> 8 : 64, y = h >> 16;
      const uint8_t c = near < 64 ? glow_[near] : 1;
      show(to, x, y, c);
      if (gap <= 64 || gap > close) continue;
      const int32_t z = was >> 16;
      for (int32_t q = least(y, z) + 1; q < most(y, z); q++) if ((uint32_t)q < (uint32_t)H) show(to, x, q, c);
    }
  }
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0, i = 0; y < H; y++) for (int32_t x = 0; x < W; x++, i++) {
    const int32_t a = up_[i], b = down_[i];
    const uint8_t *const u = ink_[a], *const d = ink_[b] + 3;
    if (!b) PFCanvas::setPixel(x, y, u[0], u[1], u[2]);
    else if (!a) PFCanvas::setPixel(x, y, d[0], d[1], d[2]);
    else {  // both ways at once. The more crowded one has more of the say
      const int32_t w = a * a * 256 / (a * a + b * b), v = 256 - w;
      PFCanvas::setPixel(x, y, (uint8_t)((u[0] * w + d[0] * v) >> 8), (uint8_t)((u[1] * w + d[1] * v) >> 8), (uint8_t)((u[2] * w + d[2] * v) >> 8));
    }
  }
}
}  // namespace TransitTime
