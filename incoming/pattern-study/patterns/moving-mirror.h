// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Moving Mirror
// Author:  patternflow-lab
// Lineage: original, pattern round 774, sheet 776. Light shut in with a mirror that moves is Gerald T. Moore's of 1970, and where a swinging mirror was when it met the light is Johannes Kepler's equation of 1609 with a mirror for the planet. That a swing pulls the light into step with it is what Vladimir Arnold worked out for maps of a circle in 1961
// Twin:    incoming/pattern-study/patterns/moving-mirror.js (the JavaScript is the source of truth)
//
// The device's copy of Moving Mirror, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Light keeps to its line, so how bright it is depends only on when it
// would cross the middle of the panel. Thirty times a second that is worked
// out for each of the two ways it goes in each of the two rooms, at 832 halves
// of an LED, from what it was one trip earlier. An LED then takes two reads out
// of those four lines, one of where the mirror is, and three multiplications.
//
// Only the knobs are floats, and libm is never called. What is kept are the
// tables, 31 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MovingMirror {
const char* NAME = "Moving Mirror";
const char* const KNOB_LABELS[4] = {"Hang", "Swing", "Glass", "Slow"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, STEP = 33333, TURN = 1048576, PLACES = 512;  // thirty steps a second, two swings of the mirror, and how many places of them are worked out
constexpr int32_t KEPT = 130, HASTE = 400, EVEN = 1066, WAKE = 200;  // what a trip costs the light, 256 for half of it, the most it costs while a hand is moving the mirror, how much light there is on the whole, and how much of its waves a trip leaves as they were, 256 for all
constexpr int32_t BLUR = 40, THIN = 220, HURRY = 2200;  // how far a wave may be moved in a step before it is blurred, 1024 to one, how sharp it has to be to be drawn whole, and how far the picture may carry it in a step, 65536 to one
constexpr int32_t HANG[9] = {-2816, 0, 4096, 7424, 10752, 12544, 14336, 16768, 19200}, KEEP[9] = {3840, 4096, 6144, 7424, 10752, 12416, 14080, 16000, 17920}, ROAM = 1500;  // K1's stops, how far from the left wall the mirror hangs, 256 to an LED, how wide a room its swing keeps time with, and how far it drifts
constexpr int32_t PUSH[7] = {1200, 5400, 6200, 7000, 8000, 9400, 11000}, LONG[7] = {24576, 14336, 11776, 10240, 8704, 6656, 4096}, WIDE[7] = {0, 0, 0, 3000, 6000, 9400, 12800}, OCTAVE = 11000;  // K2's, how fast it swings, 16384 for the light itself, how long the light's own wave is, 256 to an LED, how much of the swing is the one half as fast, 16384 for all of it, and how much of it comes by itself
constexpr int32_t ARCH[9] = {400, 170, 60, 40, 30, 0, 0, 0, -280}, RIPPLE[5] = {0, 130, 50, 30, 0}, SAG[9] = {0, 0, 0, 0, 0, 480, 700, 920, 1150}, BREATH = 70;  // K3's, how much slower the light is in the middle of the panel and in two places, 256 for as much as lets it stand still, how much later the middle is than the sides, 1024 for as long as light takes across two thirds of the panel, and how much of the first comes and goes by itself
constexpr int32_t SLOW[7] = {115, 180, 256, 360, 530, 820, 1300}, RUN[7] = {126, 158, 184, 200, 212, 224, 236}, ROUND[2] = {1130, 744};  // K4's, how many rows down the light takes to go so far across, 256 for one to one, how far the picture goes in a step, 256 to a row, and how fast the two slow turns go that everything drifts by, 1048576 to a turn
constexpr int32_t INK[21] = {0, 0, 0, 0, 10, 24, 0, 36, 60, 0, 104, 110, 50, 190, 150, 255, 236, 190, 255, 250, 235};  // from no light to all of it
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1536, 256, 512}, FAST[4] = {6, 16, 10, 8}, SHARE = 208;  // the knobs' ends, 256 for one, how far each may go in a step, and how much of that they share between them, 256 for all of it
constexpr int32_t LINE = 832, BACK[2] = {60416, 44032};  // how many halves of an LED light is worked out for along its way, and how long before it crosses the middle of the panel that starts, on its way out and on its way home

float hangK = 0.0f, swingK = 2.0f, glassK = 0.0f, slowK = 0.06f;  // where the Lab opens them

static uint8_t ink[256][3], tone[480], pace[4][PLACES];
static uint16_t two[256], next_[PLACES], raw[PLACES], lamp[PLACES], edge[PLACES], sum[2][PLACES], rise[2][PLACES], phase[4][PLACES], line[4][LINE];
static int16_t sine[PLACES], sway[PLACES], haste[PLACES], gain[PLACES], high[2][PLACES];
static int32_t go[PLACES], k_[4], slow_[2], back_[2], one_[2], rush_[2];
static int32_t us_ = 0, at_ = 0, wave_ = 0, flip = 256, goal = 256, turn_ = 0, down_ = 0, slope_ = 256, run_ = 0, sag_ = 0, arch_ = 0, grain_ = 0;
static bool first = true, ask = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sign(int32_t v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
template <int N> static int32_t pick(const int32_t (&stops)[N], int32_t at, int32_t bits) {
  const int32_t i = least(N - 2, at >> bits);
  return stops[i] + (((stops[i + 1] - stops[i]) * (at - (i << bits))) >> bits);
}

void setup() {
  int64_t x = 268435456, y = 0, v = 16777216;
  for (int32_t i = 0; i < PLACES; i++) {  // a turn in 512 steps, by turning the last step on
    sine[i] = (int16_t)((y + 8192) >> 14);
    const int64_t u = (x * 16775953 - y * 205882) >> 24;
    y = (y * 16775953 + x * 205882) >> 24, x = u;
  }
  for (int32_t i = 0; i < 256; i++) two[i] = (uint16_t)((v + 32768) >> 16), v = (v * 16822705) >> 24;  // 256 to 512, each the last times the 256th root of two
  for (int32_t i = 0; i < 480; i++) {  // how bright so much light looks, as much again for each time it doubles, and from 256 on for every eighth
    int32_t a = 256 + (((i < 256 ? i : (i - 224) * 8) * 410) >> 4), n = 0, j = 0;
    while (a >= 512) a >>= 1, n++;
    while (j < 255 && two[j + 1] <= a) j++;
    tone[i] = (uint8_t)least(255, ((n * 256 + j) * 170) >> 10);
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t a = i * 6, j = least(5, a >> 8), g = a - (j << 8);
    for (int32_t z = 0; z < 3; z++) ink[i][z] = (uint8_t)((INK[j * 3 + z] * (256 - g) + INK[j * 3 + 3 + z] * g) >> 8);
  }
  for (int32_t m = 0; m < 2; m++) for (int32_t j = 0; j < PLACES; j++) sum[m][j] = EVEN, rise[m][j] = 256, high[m][j] = 0;
  memset(phase, 0, sizeof phase), memset(pace, 0, sizeof pace), memset(line, 0, sizeof line);
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t i = 0; i < 2; i++) back_[i] = one_[i] = rush_[i] = 0;
  us_ = 0, flip = goal = 256, down_ = sag_ = arch_ = grain_ = 0, first = true, ask = false;
  at_ = (int32_t)(esp_random() >> 12);
  wave_ = (int32_t)(esp_random() >> 16);
  slow_[0] = (int32_t)(esp_random() >> 11);
  slow_[1] = (int32_t)(esp_random() >> 11);
}

static int32_t raise(int32_t x) {  // two to the power of x, 256 for one either way
  x = clip(x, -2048, 1535);
  const int32_t v = two[x & 255], n = x >> 8;
  return n < 0 ? v >> -n : v << n;
}
static inline int32_t fine(int32_t v) { return v < THIN ? v * v / THIN : least(16384, v); }  // a wave as close as the LEDs are is let go
static inline int32_t apart(int32_t a) { return size(((a + 32768) & 65535) - 32768); }  // how far round a wave two places are
template <typename T> static inline int32_t between(const T* t, int32_t y) { const int32_t z = y >> 11, v = t[z]; return v + (((t[(z + 1) & 511] - v) * (y & 2047)) >> 11); }

// The light in the two rooms a step on, from what it was a trip before and where the mirror was when it met it
static void lay() {
  const int32_t c = pick(HANG, k_[0] + 256, 6) + ((((sine[(slow_[1] >> 11) & 511] * ROAM) >> 14) * (256 - size(k_[0]))) >> 8);
  const int32_t per = pick(KEEP, k_[0] + 256, 6) * 2, turn = turn_ = 134217728 / per;  // how far light gets in a swing, 256 to an LED, and how much of two swings an LED is
  const int32_t hard = pick(PUSH, k_[1], 8), push = ((hard + ((sine[(slow_[0] >> 11) & 511] * (hard >> 2)) >> 14)) * flip) >> 8, far = (push * 10430) >> 10;  // how fast it swings at most, and how far, in turns
  const int32_t wide = most(pick(WIDE, k_[1], 8), (sine[((slow_[0] + slow_[1]) >> 12) & 511] * OCTAVE) >> 14), lean = (slow_[1] >> 10) & 511;
  for (int32_t i = 0; i < PLACES; i++) {  // where the mirror is over two swings, and how fast, 16384 for the most it may
    const int32_t j = (i * 2) & 511, h = (i + lean) & 511;
    sway[i] = (int16_t)(((sine[j] * (16384 - wide)) >> 15) + ((sine[h] * wide) >> 14)), haste[i] = (int16_t)(((sine[(j + 128) & 511] * (16384 - wide)) >> 14) + ((sine[(h + 128) & 511] * wide) >> 14));
  }
  const int32_t wave = pick(LONG, k_[1], 8), many = per * 512 / wave, grain = 16777216 / wave, half = turn >> 12, was = down_;
  slope_ = pick(SLOW, k_[3] + 256, 7), run_ = least(pick(RUN, k_[3] + 256, 7), HURRY * slope_ / grain), down_ = turn * 256 / slope_;  // how much of two swings a row of the panel is, 1048576 to one
  at_ = (at_ + ((down_ * run_) >> 8)) & (TURN - 1), wave_ = (wave_ + ((grain * 256 / slope_ * run_) >> 8)) & 65535;
  const int32_t slip = (size(down_ - was) * 40) >> 11, sag = pick(SAG, k_[2] + 256, 6), arch = pick(ARCH, k_[2] + 256, 6);
  const int32_t drift = (((size(sag - sag_) * 7 + size(arch - arch_) * 10) * grain) >> 8) + size(grain - grain_) * 40;  // how far the glass and the length of the waves have moved them, 65536 for a wave
  sag_ = sag, arch_ = arch, grain_ = grain;
  for (int32_t m = 0; m < 2; m++) {  // the room to the left of the mirror, and the one to the right
    const int32_t width = m ? W_ * 256 - c : c, one = (width * turn) >> 8, f = m ? -far : far, p = m ? -push : push, back = width * 512 / wave * 256, shift = back - back_[m];
    rush_[m] = least(HASTE, most(size(one - one_[m]) >> 4, rush_[m] - (rush_[m] >> 3) - (rush_[m] ? 1 : 0)));  // moved by hand, the mirror makes the light forget where it has been
    one_[m] = one, back_[m] = back;
    const int32_t kept = raise(-KEPT - rush_[m]), wake = WAKE - (rush_[m] >> 2);
    for (int32_t j = 0, i = -128, v = i * 2048 + ((f * sway[384]) >> 14); j < PLACES; j++) {  // where the mirror was when it met the light that comes by now, x + f sway x = y, which is Kepler's equation as long as it is one plain swing
      int32_t n = (i + 1) * 2048 + ((f * sway[(i + 1) & 511]) >> 14);
      while (n <= j * 2048) i++, v = n, n = (i + 1) * 2048 + ((f * sway[(i + 1) & 511]) >> 14);
      const int32_t g = (j * 2048 - v) * 256 / (n - v), a = sway[i & 511], w = haste[i & 511];
      go[j] = -((f * (a + (((sway[(i + 1) & 511] - a) * g) >> 8))) >> 13);
      const int32_t b = (p * (w + (((haste[(i + 1) & 511] - w) * g) >> 8))) >> 14, q = (b * b) >> 14;  // how fast it was, and what that does to the light, 256 for twice as many waves in as much room
      gain[j] = (int16_t)(-((((b * (16384 + ((q * (5461 + ((q * (3277 + ((q * 2341) >> 14))) >> 14))) >> 14))) >> 14) * 739) >> 14));
    }
    for (int32_t side = 1; side >= 0; side--) {  // light on its way home to the still wall, which has met the mirror once more, and light on its way out, which is that same light a trip later
      const int32_t to = m * 2 + side, moved = side ? shift : 0;
      for (int32_t j = 0; j < PLACES; j++) {
        int32_t i = sum[m][j], h = high[m][j] * 32, r = rise[m][j];
        if (side) {
          const int32_t y = (j * 2048 - one) & (TURN - 1), e = between(go, y), l = gain[y >> 11], b = (j * 2048 + e - 2 * one) & (TURN - 1);
          i = least(500000, (between(sum[m], b) * (raise(2 * l) >> 2)) >> 6), h = e + between(high[m], b) * 32, r = (between(rise[m], b) * raise(l)) >> 8;
          sum[m][j] = (uint16_t)least(65535, (EVEN * (256 - kept) + i * kept) >> 8), high[m][j] = (int16_t)((h * wake) >> 13), rise[m][j] = (uint16_t)least(65535, (256 * (256 - wake) + r * wake) >> 8);
        }
        raw[j] = (uint16_t)least(2047, i >> 3), edge[j] = (uint16_t)fine(wave * 5 / (r + 1)), next_[j] = (uint16_t)(((h >> 4) * many) >> 8);
      }
      const int32_t h = most(1, half), g = (h + 1) >> 1;
      int32_t run = 0;
      for (int32_t j = -half; j < half; j++) run += raw[j & 511];
      for (int32_t j = 0; j < PLACES; j++) run += raw[(j + half) & 511], lamp[j] = (uint16_t)(run / (2 * half + 1)), run -= raw[(j - half) & 511];  // as wide as an LED, so that a thin beam stays whole
      for (int32_t j = 0; j < PLACES; j++) {  // turned by hand the waves run faster than an eye can follow and are drawn the more blurred the faster they are
        const int32_t v = next_[j], d = (apart(v - phase[to][j] - moved) + apart(next_[(j + slip) & 511] - v) + drift) >> 6, o = pace[to][j], z = least(255, o + ((d - o) >> (d > o ? 1 : 3)) + (d > o ? 1 : 0));
        const int32_t w = least(edge[j], least(least(edge[(j - g) & 511], edge[(j + g) & 511]), least(edge[(j - h) & 511], edge[(j + h) & 511])));
        phase[to][j] = (uint16_t)v, pace[to][j] = (uint8_t)z, raw[j] = (uint16_t)(z > BLUR ? least(w, 48) * BLUR / z : w);
      }
      const int32_t t = at_ - ((BACK[side] * turn) >> 8), u = wave_ - ((BACK[side] * grain) >> 8) - (side ? back : 0) - 16384;
      for (int32_t j = 0; j < LINE; j++) {  // how bright it is, by when it would cross the middle
        const int32_t a = ((t + ((j * turn) >> 1)) >> 11) & 511, v = 16384 - apart(u + ((j * grain) >> 1) + phase[to][a]);
        line[to][j] = (uint16_t)((clip(16 + ((v * raw[a]) >> 14), 0, 32) * lamp[a]) >> 6);
      }
    }
  }
  const int32_t swing = ((far >> 6) * per) >> 13;
  for (int32_t i = 0; i < PLACES; i++) sway[i] = (int16_t)(c + ((swing * sway[i]) >> 14));  // and from here on, how far from the left wall it is
}
static void step(const int32_t* want) {
  int32_t turns[4], all = 0;
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = turns[i] = clip(d / 4 ? d / 4 : sign(d), -FAST[i], FAST[i]); all += size(e) * 256 / FAST[i]; }
  for (int32_t i = 0; i < 4; i++) { const int32_t e = turns[i], f = all > SHARE ? e * SHARE / all : e; k_[i] += f ? f : sign(e); }
  if (ask && flip == goal) ask = false, goal = -goal;
  if (flip != goal) flip += flip < goal ? 16 : -16;
  for (int32_t i = 0; i < 2; i++) slow_[i] = (slow_[i] + ROUND[i]) & (2 * TURN - 1);  // two turns, so that half as fast comes round as well
  lay();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&hangK, &swingK, &glassK, &slowK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = LOW_[i] / 256.0f, top = HIGH_[i] / 256.0f;
    PFParams::apply(input, i, knob[i], low, top, (top - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  if (first) {
    for (int i = 0; i < 32; i++) lay(), rush_[0] = rush_[1] = 0;
    memset(pace, 0, sizeof pace), first = false, lay();
  }
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  int32_t place[W_], late[W_];
  const int32_t turn = turn_, at = at_, sag = sag_, rough = (pick(RIPPLE, k_[2] + 256, 7) * 2608) >> 8;
  const int32_t bent = ((((((sine[(slow_[0] >> 11) & 511] * BREATH) >> 14) * (256 - size(k_[2]))) >> 8) - arch_) * 2608) >> 8, off = us_ * run_ / STEP;
  for (int32_t x = 0; x < W_; x++) {  // how far across it is to the light, which is slower where the glass is thick, and how much later it is seen
    place[x] = x * 256 + 128 + ((bent * sine[(x * 8 + 4) & 511] + rough * sine[(x * 16 + 8) & 511]) >> 14);
    late[x] = (((x * 2 - 63) * (x * 2 - 63) - 1323) * sag) >> 8;
  }
  for (int32_t y = 0; y < H_; y++) {
    const int32_t from = ((y - 64) * 256 + off) * 256 / slope_;
    for (int32_t x = 0; x < W_; x++) {
      const int32_t p = place[x], t = from + late[x], near = p - sway[((at + ((t * turn) >> 8)) >> 11) & 511], m = near < 0 ? 0 : 2, d = m ? W_ * 256 - p : p;
      const int32_t v = ((line[m][(t - d + BACK[0]) >> 7] + line[m + 1][(t + d + BACK[1]) >> 7]) * clip(size(near) - 64, 0, 320) * 205) >> 16;  // the mirror itself is dark
      const uint8_t* const z = ink[tone[v < 256 ? v : 224 + (v >> 3)]];
      PFCanvas::setPixel(x, y, z[0], z[1], z[2]);
    }
  }
  PFCanvas::present();
}
}  // namespace MovingMirror
