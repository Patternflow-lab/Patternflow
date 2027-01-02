// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Attenuation Length
// Author:  patternflow-lab
// Lineage: original, pattern round 830, sheet 832. Two stacks of bent plates
//          come up through a thin sheet of light, burn where it cuts them and
//          carry the light down until it dies away. From memory
// Twin:    incoming/pattern-study/patterns/attenuation-length.js (the JavaScript is the source of truth)
//
// The device's copy of Attenuation Length, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every LED looks straight down and asks each stack how far it is to the
// first plate. Nothing is stepped through: a look that is between two plates
// jumps to the next one in one product, and it takes a few such jumps. What
// colour a depth is stands in a table made once a frame. An LED on the back
// edge of a cut looks twice. There are no divisions and no floats in the
// drawing. 12.5 KB of statics, no PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace AttenuationLength {
const char* NAME = "Attenuation Length";
const char* const KNOB_LABELS[4] = {"Bend", "Whole", "Lean", "Cross"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// How deep it is looked, 4096 to the way from one plate to the next, which is 58 LEDs, and how many colours there are on the way down.
constexpr int32_t DEEP = 6144, STEPS = DEEP >> 5;
// Where the four knobs start, and what takes each from there to 65536.
constexpr float LOW_[4] = {-1.0f, 0.0f, -1.0f, 0.06f}; constexpr float SPAN[4] = {32768.0f, 32768.0f, 32768.0f, 69719.0f};
// The picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves.
constexpr int32_t GLIDE = 136;
// The three ways a plate goes: up and down its face, along its edge, and through it to the next one. How much of a round goes by in an LED, 1048576 to all of it, in a step down, and how many steps down a round is.
constexpr int32_t PER[3] = {8218, 7860, 18079}, RATE[3] = {1862, 1781, 4096}, BACK[3] = {36909876, 38587597, 33554432};
// How thick a plate is, how tall and how long, 65536 to the way to the next one. And how many needles it can be cut into, as a power of two.
constexpr int32_t THICK = 4194, TALL = 55050, LONG = 57672, MANY = 3;
// How far the plates lie over with K3 down, what it adds and how far they rock, 65536 to a turn. How far K4 turns the second stack and how far that rocks. How far both turn back and forth, how far a plate's sides slant, and how far those rock.
constexpr int32_t LEAN[3] = {1900, 9000, 730}, ACROSS[2] = {23990, 1565}, TURN[3] = {3650, 3960, 1560};
// How fast each of the slow swings goes, 4194304 to a round in 1024ths of a second. The last four run along the bends.
constexpr int32_t SWINGS = 10; constexpr uint32_t SLOW[SWINGS] = {60, 15, 18, 22, 28, 36, 31, 41, 47, 53};
// How hard a stack is pushed up, and what holds it back: always so much, and so much for every LED that is being cut.
constexpr int32_t PUSH = 1258291, HELD[2] = {2867, 6};
// How far down a pulse gets in 1024ths of a second, how long it is, and how long before a tap counts in full.
constexpr int32_t RUN = 11, PULSE = 1100, FULL = 1229, PULSES = 8;
// The light on its way down, one list to a stack, what a pulse is, and how much of it the end, the side and the face of a plate give back.
struct Stop { int32_t at; uint32_t c; };
constexpr Stop INK[2][7] = {
  {{0, 0xfffaf0}, {260, 0xe8ec90}, {800, 0xbcc838}, {1500, 0x848c18}, {2400, 0x3c4208}, {3700, 0x121604}, {6144, 0}},
  {{0, 0xfffaf0}, {260, 0xc8ccff}, {800, 0x8084f8}, {1500, 0x4844c8}, {2400, 0x221c70}, {3700, 0x0c0a2a}, {6144, 0}},
};
constexpr uint32_t HOT[2] = {0xf4f8a8, 0xd0d4ff}; constexpr int32_t SIDE[3] = {205, 230, 256};

float bendK = 0.0f, wholeK = 2.0f, leanK = 0.0f, crossK = 0.06f;  // where the Lab opens them

static int32_t k_[4], to_[4], left_[4], on_, part_;
static uint32_t seed_, swing_[SWINGS];
static int32_t way_, pos_[2][3], m_[2][3][3], along_[2][2], flat_[2], cut_[2];
static uint16_t lag_[2][32], high_[2][32][32];
static int32_t bow_[2][150];
static uint32_t tone_[2][STEPS], ink_[6][STEPS];
static int32_t age_[PULSES], loud_[PULSES], next_, calm_;

struct Stack { int32_t gx[3], gy[3], r[3], inv[3], at0[3], edge; };  // how a stack runs over the panel and down
static Stack stack_[2];
struct Met { int32_t side, v; };  // what a look ran into: which side of a plate, and how far in from the plate's back

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }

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
static inline int32_t swung(int32_t i) { return (int32_t)((swing_[i] >> 6) & 65535u); }
static inline uint32_t mix(uint32_t a, uint32_t b, int32_t much) {  // two colours, 256 to all of the second. Red and blue go together
  const uint32_t t = (uint32_t)much, k = 256u - t;
  return ((((a & 0xff00ffu) * k + (b & 0xff00ffu) * t) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * k + (b & 0xff00u) * t) >> 8) & 0xff00u);
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  on_ = part_ = next_ = 0, calm_ = FULL;
  for (int32_t i = 0; i < SWINGS; i++) swing_[i] = (uint32_t)deal(65536) * 64u;
  way_ = deal(65536) * 256;
  for (int32_t f = 0; f < 2; f++) for (int32_t i = 0; i < 3; i++) pos_[f][i] = deal(65536) * 8192;
  for (int32_t f = 0; f < 2; f++) for (int32_t i = 0; i < 32; i++) lag_[f][i] = (uint16_t)deal(65536);
  for (int32_t f = 0; f < 2; f++) for (int32_t i = 0; i < 32; i++) for (int32_t n = 0; n < 32; n++) high_[f][i][n] = (uint16_t)deal(65536);
  for (int32_t f = 0; f < 2; f++) {
    cut_[f] = 650;
    for (int32_t n = 0, j = 1; n < STEPS; n++) {
      const int32_t t = n * 32 + 16;
      while (t >= INK[f][j].at) j++;
      const Stop a = INK[f][j - 1], b = INK[f][j];
      tone_[f][n] = mix(a.c, b.c, (t - a.at) * 256 / (b.at - a.at));
    }
  }
  for (int32_t i = 0; i < PULSES; i++) age_[i] = DEEP * 2, loud_[i] = 0;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &wholeK, &leanK, &crossK};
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
  for (int32_t i = 0; i < PULSES; i++) age_[i] = least(DEEP * 2, age_[i] + t * RUN);
  if (input.btnPressed[1]) age_[next_] = 0, loud_[next_] = 256 * calm_ / FULL, next_ = (next_ + 1) & (PULSES - 1), calm_ = 0;
  calm_ = least(FULL, calm_ + t);
  for (int32_t i = 0; i < SWINGS; i++) swing_[i] += SLOW[i] * (uint32_t)t;
  way_ = (way_ + 65 * t) & 16777215;
  for (int32_t f = 0; f < 2; f++) {  // how each stack stands. m holds for every way of the three how it runs across the panel, down the panel and into it, 16384 to one
    const int32_t a = (way_ >> 8) + ((TURN[0] * sine(swung(0))) >> 14) + (f ? ((k_[3] * (ACROSS[0] >> 2)) >> 14) + ((ACROSS[1] * sine(swung(1))) >> 14) : 0);
    const int32_t l = LEAN[0] + ((k_[2] * (LEAN[1] >> 2)) >> 14) + ((LEAN[2] * sine(swung(2 + f))) >> 14), b = TURN[1] + ((TURN[2] * sine(swung(4 + f))) >> 14);
    const int32_t ca = sine(a + 16384), sa = sine(a), c = sine(l + 16384), n = sine(l), cb = sine(b + 16384), sb = sine(b);
    const int32_t ex = f ? sa : -sa, ey = f ? -ca : ca, fx = -((n * ca) >> 14), fy = -((n * sa) >> 14);
    int32_t(&m)[3][3] = m_[f];
    along_[f][0] = ex, along_[f][1] = ey, flat_[f] = c;  // the way along an edge
    m[0][0] = (cb * fx - sb * ex) >> 14, m[0][1] = (cb * fy - sb * ey) >> 14, m[0][2] = (cb * c) >> 14;
    m[1][0] = (cb * ex + sb * fx) >> 14, m[1][1] = (cb * ey + sb * fy) >> 14, m[1][2] = (sb * c) >> 14;
    m[2][0] = (c * ca) >> 14, m[2][1] = (c * sa) >> 14, m[2][2] = n;
    const int32_t up = PUSH / (HELD[0] + HELD[1] * cut_[f]) * t;
    for (int32_t i = 0; i < 3; i++) pos_[f][i] = (pos_[f][i] - ((up * ((m[i][2] * RATE[i]) >> 14)) >> 8)) & 536870911;
  }
}

// How far down the first plate of a stack is met. A way down that is outside jumps straight to where it comes in again.
static inline int32_t look(const Stack& s, const uint16_t* lag, const uint16_t (*high)[32], int32_t u0, int32_t u1, int32_t u2, int32_t slit, int32_t far, Met& met) {
  const int32_t left = 65536 - slit, half = slit >> 1;
  int32_t t = 0, side = 2;
  for (int32_t n = 0; n < 24 && t < far; n++) {
    const int32_t a = u2 - ((s.r[2] * t) >> 8), v = (a - (32768 - (THICK >> 1))) & 65535;
    if (v > THICK + 16) { t += (((v - THICK) * s.inv[2]) >> 15) + 1, side = 2; continue; }
    const int32_t plate = (a >> 16) & 31, b = u1 - ((s.r[1] * t) >> 8) + lag[plate], w = (b - (32768 - (LONG >> 1))) & 65535;
    if (w > LONG + 16) { t += (((w - LONG) * s.inv[1]) >> 14) + 1, side = 1; continue; }
    const int32_t z = (b * (1 << MANY) - half) & 65535;
    if (z > left + 64) { t += (((z - left) * s.inv[1]) >> (14 + MANY)) + 1, side = 1; continue; }
    const int32_t d = (u0 - ((s.r[0] * t) >> 8) + high[(b >> 16) & 31][plate] - (32768 - (TALL >> 1))) & 65535;
    if (d > TALL + 16) { t += (((d - TALL) * s.inv[0]) >> 14) + 1, side = 0; continue; }
    met = {side, v};
    return t;
  }
  return far;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = k_[0], bend = k1 < 32768 ? (k1 * 15728) >> 15 : 15728 + (((k1 - 32768) * 10240) >> 12);  // how far the plates are bent, 65536 to the way to the next
  const int32_t gone = 65536 - k_[1], slit = gone < 2622 ? gone * 3 : 7866 + (((gone - 2622) * 10500) >> 14);  // and how much of a needle's room is gap
  for (int32_t f = 0; f < 2; f++) for (int32_t n = 0; n < STEPS; n++) {  // what comes back from every depth, with the pulses on their way down
    uint32_t c = tone_[f][n];
    int32_t lit = 0;
    for (int32_t i = 0; i < PULSES; i++) if (age_[i] < DEEP * 2) lit = most(lit, ((PULSE - mag(n * 32 + 16 - age_[i])) * loud_[i]) >> 10);
    if (lit > 0) c = mix(c, HOT[f], (least(lit, 256) * (DEEP * 2 - n * 32)) >> 14);
    for (int32_t w = 0; w < 3; w++) ink_[f * 3 + w][n] = mix(0, c, 256 - (((256 - SIDE[w]) * least(n, 24) * 43) >> 10));
  }
  for (int32_t f = 0; f < 2; f++) {
    Stack& s = stack_[f];
    for (int32_t i = 0; i < 3; i++) {
      const int32_t* const m = m_[f][i];
      s.gx[i] = (m[0] * PER[i]) >> 14, s.gy[i] = (m[1] * PER[i]) >> 14, s.r[i] = (m[2] * RATE[i]) >> 14, s.inv[i] = BACK[i] / m[2];
      s.at0[i] = (pos_[f][i] >> 4) - ((s.gx[i] * 63 + s.gy[i] * 127) >> 1);
    }
    s.edge = 16777216 / ((PER[2] * flat_[f]) >> 14);
    const int32_t a = swung(6 + f), c = swung(8 + f);
    for (int32_t i = 0; i < 150; i++) bow_[f][i] = (((bend >> 2) * ((27525 * sine(a + i * 490) + 10486 * sine(i * 939 + 65536 - c)) >> 14)) >> 14) + (bend >> 2);
  }
  int32_t many[2] = {0, 0};
  for (int32_t y = 0; y < H; y++) {
    int32_t p[2][3], run[2];
    for (int32_t f = 0; f < 2; f++) {
      for (int32_t i = 0; i < 3; i++) p[f][i] = stack_[f].at0[i] + stack_[f].gy[i] * y;
      run[f] = along_[f][0] * -63 + along_[f][1] * (2 * y - 127) + 2457600;  // 75 LEDs in is the middle of the panel
    }
    for (int32_t x = 0; x < W; x++) {
      int32_t u2[2];
      for (int32_t f = 0; f < 2; f++) {
        const int32_t w = run[f] >> 1, *const b = bow_[f] + (w >> 14);
        u2[f] = (p[f][2] >> 4) + b[0] + (((b[1] - b[0]) * ((w >> 6) & 255)) >> 8);
      }
      Met met = {2, 0}, other = {2, 0};
      int32_t f = 0, t = look(stack_[0], lag_[0], high_[0], p[0][0] >> 4, p[0][1] >> 4, u2[0], slit, DEEP, met);
      const int32_t t1 = t ? look(stack_[1], lag_[1], high_[1], p[1][0] >> 4, p[1][1] >> 4, u2[1], slit, t, other) : t;
      if (t1 < t) t = t1, f = 1, met = other;
      uint32_t c = t < DEEP ? ink_[f * 3 + met.side][t >> 5] : 0;
      if (t == 0) {  // cut. Along its back the edge of a plate ends in the middle of an LED, and there what is behind it shows too
        const int32_t q = (met.v * stack_[f].edge) >> 12, by = met.v + 40;
        many[f]++;
        if (q < 256) {
          int32_t g = 0, d = look(stack_[0], lag_[0], high_[0], p[0][0] >> 4, p[0][1] >> 4, u2[0] - (f ? 0 : by), slit, DEEP, met);
          const int32_t d1 = d ? look(stack_[1], lag_[1], high_[1], p[1][0] >> 4, p[1][1] >> 4, u2[1] - (f ? by : 0), slit, d, other) : d;
          if (d1 < d) d = d1, g = 1, met = other;
          c = mix(d < DEEP ? ink_[g * 3 + met.side][d >> 5] : 0, c, q);
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
      for (int32_t i = 0; i < 3; i++) p[0][i] += stack_[0].gx[i], p[1][i] += stack_[1].gx[i];
      run[0] += along_[0][0] * 2, run[1] += along_[1][0] * 2;
    }
  }
  cut_[0] += (many[0] - cut_[0]) >> 3, cut_[1] += (many[1] - cut_[1]) >> 3;
  PFCanvas::present();
}
}  // namespace AttenuationLength
