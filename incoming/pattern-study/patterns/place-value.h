// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Place Value
// Author:  patternflow-lab
// Lineage: original, pattern round 766, sheet 768; brightness from weighted bits, the way an LED panel is driven (binary code modulation), and the place values of binary numbers
// Twin:    incoming/pattern-study/patterns/place-value.js (the JavaScript is the source of truth)
//
// The device's copy of Place Value, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The light of a sheet along one row is a square, so a row of a sheet is
// worked out once, in three numbers, and an LED costs two additions to go on
// to and a dozen small steps to say which half of the sheet it is in and how
// near the edge. How soft the edge is gets asked every eighth LED, with the one
// division there is. Four sheets, whatever the knobs say, so no setting is
// dearer than another.
//
// Only the knobs are floats, and libm is never called. Nothing is kept but
// tables, 4 KB with the colours.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PlaceValue {
const char* NAME = "Place Value";
const char* const KNOB_LABELS[4] = {"Spread", "Weight", "Bend", "Wring"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, STEP = 16667, SHEETS = 3;  // sixty steps a second, and two sheets with what is left of the light as the last
constexpr int32_t DEEP[3] = {256, 150, 60}, OWN[3] = {0, 100, -120}, BIG[3] = {0, -100, 60};  // for each of them, how far it turns, how much it bends by itself, and how much finer it gets
constexpr int32_t TURN = 14000, SLIDE = 14, STEEP = 48000, MIDDLE = 590558003, LEAST = 2600, MOST = 16000;  // how far the first one goes of 65536 to a turn, how many LEDs it slides, one over 22400 for the slope of the light, the light at the middle of the panel, and how much further open or shut an end of the panel is than its middle, at least and at most
constexpr int32_t FAN = 50, RUSH = 48, HOLD = 66, REST = 24, CALM = 96, BLUR = 16;  // the round goes on this much a step. The steps a tap takes, how long it holds them shut, and how long till it takes another. From what speed an edge is smeared, and how many steps of going it is smeared over
constexpr int32_t SHARE[15] = {220, 36, 0, 196, 50, 10, 128, 64, 64, 80, 84, 92, 40, 88, 128};  // K2's five stops, and in each what every sheet is worth of 256
constexpr int32_t TINT[18] = {0, 0, 0, 2, 28, 32, 12, 90, 76, 72, 168, 136, 240, 200, 168, 255, 248, 236};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float spreadK = 0.0f, weightK = 2.0f, bendK = 0.0f, wringK = 0.06f;  // where the Lab opens them

struct Row { int32_t v, g, d; };  // the light of a sheet at a row's first LED, how it goes on from there, and how that changes
static Row now_[SHEETS], next_[SHEETS];
static int32_t sine[257], sum[W_], spin[SHEETS], k_[4];
static uint8_t ink[1024][3];
static int32_t us_ = 0, fan_ = 3600, was_ = 3600, had_ = 0, tie = 0, rush_ = 0, rest_ = 0, from_ = 0, far_ = 0, hold_ = 0, a_ = 0, b_ = 0, c_ = 0, d_ = 0;
static int32_t steep = 0, bent = 0, mu = 0, mw = 0, sx = 0, sy = 0, ph = 0;
static bool first = true, ask = false, shut_ = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int64_t least64(int64_t a, int64_t b) { return a < b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wave(int32_t a) { const int32_t i = (a >> 8) & 255, z = sine[i]; return z + (((sine[i + 1] - z) * (a & 255)) >> 8); }  // 16384 for one

void setup() {
  int64_t x = 268435456, y = 0;
  for (int32_t i = 0; i < 257; i++) {  // a turn in 256 steps, by turning the last step on
    sine[i] = (int32_t)((y + 8192) >> 14);
    const int64_t u = (x * 16772163 - y * 411733) >> 24;
    y = (y * 16772163 + x * 411733) >> 24, x = u;
  }
  for (int32_t i = 0; i < 1024; i++) {  // from black to white in six steps, and the dark ones a little longer
    const int32_t v = ((i * (640 + ((i * 384) >> 10))) >> 10) * 5, j = (v >> 10) * 3, g = v & 1023;
    for (int32_t z = 0; z < 3; z++) ink[i][z] = (uint8_t)((TINT[j + z] * (1024 - g) + TINT[j + 3 + z] * g) >> 10);
  }
  us_ = 0, fan_ = was_ = 3600, had_ = 0, tie = 0, rush_ = 0, rest_ = 0, hold_ = 0, first = true, ask = false, shut_ = false;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  a_ = (int32_t)(esp_random() >> 16);
  b_ = (int32_t)(esp_random() >> 16);
  c_ = (int32_t)(esp_random() >> 16);
  d_ = (int32_t)(esp_random() >> 16);
}

static void step(const int32_t* want) {
  was_ = fan_, had_ = k_[0];
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], top = i == 1 ? 48 : 24, e = d / 8; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -top, top); }
  if (rest_) rest_--;
  else if (ask) {
    const int32_t half = fan_ & 32767;
    const bool shut = half < 4000 || half > 28768;
    ask = false, from_ = fan_, rush_ = RUSH, rest_ = RUSH + REST, hold_ = shut ? 0 : HOLD, shut_ = !shut;
    far_ = shut ? (half < 16384 ? 16384 - half : 49152 - half) : 32768 - half;
  }
  if (rush_) {  // a tap takes the sheets on to where they shut, or to where they are widest open
    const int32_t u = 256 - (--rush_ * 256) / RUSH;
    fan_ = (from_ + ((far_ * ((u * u * (768 - 2 * u)) >> 16)) >> 8)) & 65535;
  } else if (hold_) hold_--;
  else fan_ = (fan_ + FAN) & 65535, shut_ = false;
  tie = clip(tie + (shut_ ? 9 : -4), 0, 256);
  a_ = (a_ + 11) & 65535, b_ = (b_ + 17) & 65535, c_ = (c_ + 13) & 65535, d_ = (d_ + 7) & 65535;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&spreadK, &weightK, &bendK, &wringK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 || i == 2 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  first = false;
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

// The light is one curve, u u + c w w, from dark to light and back again, with its own middle outside the panel. A sheet is that same curve turned about the middle of the panel.
static void lay() {
  const int32_t bend = size(k_[2]);
  bent = -25 + ((k_[2] * (k_[2] < 0 ? 225 : 175)) >> 8);
  steep = STEEP + 180 * bend + (k_[1] < 512 ? 80 * (512 - k_[1]) : 0);
  mu = 19968 - 24 * bend + ((wave(a_) * 12) >> 6), mw = (wave(b_) * 40) >> 6;
  sx = wave(d_ + 16384), sy = wave(d_);
  ph = MIDDLE + wave(fan_) * 6554;
}
// How far open the sheets are at this point of the round. They stay shut a while, and K1 up keeps them shut for less
static inline int32_t gape(int32_t f, int32_t k) { const int32_t q = (f * size(f)) >> 14; return k < 0 ? (q * (256 + ((k * 244) >> 8))) >> 8 : (q * (256 - k) + ((f * k * 3) >> 1)) >> 8; }
// Along a row the light of a sheet is a square, so three numbers give all of it: where it starts, how it goes on, and how that changes
static void row(int32_t y, Row* to) {
  const int32_t wrung = ((((y * 2 - 127) * (((LEAST + ((k_[3] * MOST) >> 8)) * (256 - tie)) >> 8)) >> 7) * (k_[0] < 0 ? 256 + ((k_[0] * 200) >> 8) : 256 + (k_[0] >> 2))) >> 8;
  const int32_t open = gape(wave(fan_), k_[0]) + wrung, before = gape(wave(was_), had_) + wrung, big = least(16384, size(open));
  for (int32_t j = 0; j < SHEETS; j++) {
    const int32_t at = (open * DEEP[j]) >> 8, r = (at * TURN) >> 14, a = wave(c_ + r + 16384), b = wave(c_ + r);
    const int32_t dx = -8064 - ((((at * sx) >> 14) * SLIDE) >> 6), dy = y * 256 - 16256 - ((((at * sy) >> 14) * SLIDE) >> 6);
    const int32_t st = steep + (steep * ((big * BIG[j]) >> 14)) / 256, c = bent + ((big * OWN[j]) >> 14);
    const int32_t u = ((dx * a + dy * b) >> 14) - mu, w = ((dy * a - dx * b) >> 14) - mw;
    to[j].v = (int32_t)(uint32_t)(ph + ((st * ((((int64_t)u * u - (int64_t)mu * mu) * 256 + c * ((int64_t)w * w - (int64_t)mw * mw)) >> 8)) >> 16));
    to[j].g = (int32_t)((st * (((int64_t)u * a * 256 - (int64_t)w * b * c) >> 15)) >> 14);
    to[j].d = (int32_t)(((int64_t)st * (((a * a) >> 14) * 256 + c * ((b * b) >> 14))) >> 22);
    spin[j] = most(0, size(r - ((((before * DEEP[j]) >> 8) * TURN) >> 14)) - CALM) * BLUR;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t l = least(3, k_[1] >> 8), g = k_[1] - l * 256;
  int32_t worth[SHEETS];
  for (int32_t j = 0; j < SHEETS; j++) worth[j] = (SHARE[l * 3 + j] * (256 - g) + SHARE[l * 3 + 3 + j] * g) >> 8;
  lay(), row(0, now_);
  for (int32_t y = 0; y < H_; y++) {
    memset(sum, 0, sizeof sum), row(y + 1, next_);
    for (int32_t j = 0; j < SHEETS; j++) {
      const Row s = now_[j], t = next_[j];
      const bool rest = j == SHEETS - 1;
      const int32_t dv = (int32_t)((uint32_t)t.v - (uint32_t)s.v), dg = t.g - s.g, dp = t.d - s.d, p = 65536 >> (rest ? j : j + 1), top = 65536 - p, w = worth[j], fast = spin[j];
      const auto thin = [&](int32_t x, int32_t go) -> int32_t {  // how much of a sheet one LED takes in, and how far it goes by in a fraction of a second
        const int32_t across = go >> 14, down = (int32_t)((uint32_t)dv + (uint32_t)x * ((uint32_t)dg + (uint32_t)x * (uint32_t)dp)) >> 14;
        int32_t all = size(across) + size(down);
        if (fast) { const int64_t by = (int64_t)down * (x - 32) - (int64_t)across * (y - 64); all = (int32_t)least64(131072, all + (by < 0 ? -by : by) * fast / 10430); }
        return 8388608 / clip(all, 128, 131072);
      };
      uint32_t v = (uint32_t)s.v;
      int32_t gx = s.g + s.d, after = thin(0, gx);
      for (int32_t x = 0; x < W_;) {
        int32_t inv = after;
        after = thin(x + 8, gx + 16 * s.d);
        const int32_t on = (after - inv) >> 3;
        {  // eight LEDs that are all well inside one half of a sheet need no asking one by one
          const uint32_t v7 = v + (uint32_t)(7 * gx + 42 * s.d);
          const int32_t u0 = (int32_t)(v >> 14) & 131071, u7 = (int32_t)(v7 >> 14) & 131071, q0 = u0 & (p - 1), q7 = u7 & (p - 1);
          if (!((u0 ^ u7) & ~(p - 1))) {
            const int32_t in = least(least(q0, p - 1 - q0), least(q7, p - 1 - q7)) - ((size(s.d) * 13) >> 14) - 1;
            if (in > 0 && (uint32_t)in * (uint32_t)(least(inv, after) - 8) >= 128u << 16) {
              if (!rest) { const int32_t lit = ((u0 > 65535 ? ~u0 : u0) & p ? 256 : 0) * w; if (lit) for (int32_t i = 0; i < 8; i++) sum[x + i] += lit; }
              else { const uint32_t turn = u0 > 65535 ? 0xffffffffu : 0; for (int32_t i = 0, go = gx; i < 8; i++) sum[x + i] += (int32_t)((((v >> 14) ^ turn) & (uint32_t)(p - 1)) >> 6) * w, v += (uint32_t)go, go += 2 * s.d; }
              v = v7 + (uint32_t)(gx + 14 * s.d), gx += 16 * s.d, x += 8;
              continue;
            }
          }
        }
        for (const int32_t end = x + 8; x < end; x++) {
          const int32_t u = (int32_t)(v >> 14) & 131071, o = u > 65535 ? 131071 - u : u, q = o & (p - 1);
          const bool high = q * 2 >= p, fold = high ? o >= top : o < p;
          const int32_t near = (int32_t)(((uint32_t)(high != fold ? p - q : q) * (uint32_t)inv) >> 16), n = near < 128 ? near : 128;
          if (!rest) sum[x] += (o & p ? 128 + n : 128 - n) * w;
          else sum[x] += ((fold ? q : high ? q - (((128 - n) * p) >> 8) : q + (((128 - n) * p) >> 8)) >> 6) * w;
          v += (uint32_t)gx, gx += 2 * s.d, inv += on;
        }
      }
      now_[j] = t;
    }
    for (int32_t x = 0; x < W_; x++) { const uint8_t* const c = ink[clip(sum[x], 0, 65535) >> 6]; PFCanvas::setPixel(x, y, c[0], c[1], c[2]); }
  }
  PFCanvas::present();
}
}  // namespace PlaceValue
