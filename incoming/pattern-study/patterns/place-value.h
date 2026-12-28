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
// division there is, and eight LEDs that lie well inside one half are filled at
// once. Three sheets, whatever the knobs say, so a setting is dearer than
// another only by the edges it has.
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
const char* const KNOB_LABELS[4] = {"Fold", "Weight", "Bend", "Spread"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, STEP = 16667, SHEETS = 3;  // sixty steps a second
constexpr int32_t DEEP[3] = {-40, -256, 140}, OWN[3] = {0, 120, -150}, BIG[3] = {0, -100, 110}, NEAR_[3] = {0, 0, 7000};  // for each sheet, how far it turns, how much it bends by itself, how much finer it gets, and how much nearer the middle of its light comes, by which its bands go from broad to narrow
constexpr int32_t TURN = 14000, SLIDE = 14, STEEP = 48000, MIDDLE = 590558003, LEAN = 8000;  // how far the second one goes of 65536 to a turn, how many LEDs it slides, one over 22400 for the slope of the light, the light at the middle of the panel, and how far the light swings from side to side
constexpr int32_t APART = 7500, SWING = 5000, WRING = 2500, PRY = 11000, UP = 14000;  // how far open the sheets are, 16384 for as far as DEEP says, and how far they go to either side of that. How much further round an end of the panel is than its middle, how far a tap pries them, and how far K4 opens them on top of that
constexpr int32_t FOLD = 256, CREASE = 400, PLEAT = 1000;  // how steep a side of a fold is, 256 for as far across as up, how far one row goes of 65536 from one fold to the next, and how much farther it goes with K1 all the way up
constexpr int32_t FAN = 50, PULL = 4, HOLD = 66, CALM = 96, BLUR = 16;  // the round goes on this much a step, and a tap this much of 256. How long it holds them. From what speed an edge is smeared, and how many steps of going it is smeared over
constexpr int32_t SHARE[15] = {230, 26, 0, 196, 52, 8, 146, 73, 37, 90, 86, 80, 56, 80, 120};  // K2's five stops, and in each what every sheet is worth of 256
constexpr int32_t TINT[24] = {0, 0, 0, 0, 30, 38, 0, 66, 78, 6, 122, 132, 78, 72, 216, 138, 140, 244, 226, 220, 255, 255, 253, 248};  // eight lights, and between the fourth and the fifth, where the first sheet comes in, another colour
constexpr int32_t LOW_[4] = {0, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256};

float foldK = 0.0f, weightK = 2.0f, bendK = 0.0f, spreadK = 0.06f;  // where the Lab opens them

struct Row { int32_t v, g, d; };  // the light of a sheet at a row's first LED, how it goes on from there, and how that changes
static Row now_[SHEETS], next_[SHEETS];
static int32_t sine[257], sum[W_], spin[SHEETS], k_[4];
static uint8_t ink[1024][3];
static int32_t us_ = 0, fan_ = 3600, tie = 0, goal = 0, hold_ = 0, open_ = 0, wrung = 0, fold = 0, crease = 0, was_ = 0, wound = 0, a_ = 0, b_ = 0, c_ = 0, d_ = 0, side = 0, way = 0;
static int32_t steep = 0, bent = 0, mu = 0, mw = 0, sx = 0, sy = 0, ph = 0;
static bool first = true, ask = false;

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
  for (int32_t i = 0; i < 1024; i++) {  // from one light to the next
    const int32_t v = i * 7, j = (v >> 10) * 3, g = v & 1023;
    for (int32_t z = 0; z < 3; z++) ink[i][z] = (uint8_t)((TINT[j + z] * (1024 - g) + TINT[j + 3 + z] * g) >> 10);
  }
  us_ = 0, fan_ = 3600, tie = 0, goal = 0, hold_ = 0, first = true, ask = false;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  a_ = (int32_t)(esp_random() >> 16);
  b_ = (int32_t)(esp_random() >> 16);
  c_ = (int32_t)(esp_random() >> 16);
  d_ = (int32_t)(esp_random() >> 16);
  side = (int32_t)(esp_random() >> 16) & 32768;
}

// How far open the sheets are, how much further round they are at an end of the panel, and how far they are folded
static void gape() {
  const int32_t f = wave(fan_), e = size(tie), t = (e * e * (768 - 2 * e)) >> 16, down = least(0, k_[3]), up = most(0, k_[3]), n = k_[0];
  crease = CREASE + ((n * n * PLEAT) >> 16);
  const int32_t own = APART + ((APART * down + UP * up) >> 8) + ((f * (SWING + ((4200 * down - 2000 * up) >> 8))) >> 14), end = WRING + ((wave(b_) * WRING) >> 14), all = (n < 128 ? n * 2 : 128 + n) * FOLD * 64 / crease;
  open_ = tie < 0 ? own + ((PRY * t) >> 8) : (own * (256 - t)) >> 8, wrung = tie < 0 ? end : (end * (256 - t)) >> 8, fold = tie < 0 ? all : (all * (256 - t)) >> 8;
}
static void step(const int32_t* want) {
  was_ = open_, wound = wrung;
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], top = i == 1 ? 28 : i ? 12 : 5, e = d / 8; k_[i] += clip(e ? e : d > 0 ? 1 : d < 0 ? -1 : 0, -top, top); }
  if (ask && (tie == goal || (!goal && size(tie) < 128))) ask = false, goal = size(open_) < 3000 ? -256 : 256, hold_ = HOLD;
  if (tie != goal) tie = tie < goal ? least(goal, tie + PULL) : most(goal, tie - PULL);
  else if (hold_) hold_--;
  else goal = 0;
  fan_ = (fan_ + FAN) & 65535;
  a_ = (a_ + 11) & 65535, b_ = (b_ + 17) & 65535, c_ = (c_ + 22) & 65535, d_ = (d_ + 7) & 65535;
  gape();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&foldK, &weightK, &bendK, &spreadK};
  int32_t want[4];
  for (int i = 0; i < 4; i++) {
    const float low = i > 1 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (first) k_[i] = want[i];
  }
  if (first) gape(), was_ = open_, wound = wrung;
  first = false;
  if (input.btnPressed[0]) ask = true;
  us_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us_ >= STEP) us_ -= STEP, step(want);
}

// The light is one curve, u u + c w w, from dark to light and back again, with its own middle outside the panel. A sheet is that same curve turned about the middle of the panel.
static void lay() {
  const int32_t bend = size(k_[2]);
  bent = -25 + ((k_[2] * (k_[2] < 0 ? 225 : 281)) >> 8);
  steep = STEEP + (k_[2] < 0 ? 50 : 200) * bend + (k_[1] < 512 ? 80 * (512 - k_[1]) : 0);
  mu = 19968 - (k_[2] < 0 ? 30 : 46) * bend + ((wave(a_) * 12) >> 6), mw = (wave(b_) * 40) >> 6;
  way = side + ((wave(c_) * LEAN) >> 14);  // which way the light rises. It never goes so far round that it lies level
  sx = wave(d_ + 16384), sy = wave(d_);
  ph = MIDDLE + wave(a_ * 3) * 10486;
}
// Along a row the light of a sheet is a square, so three numbers give all of it: where it starts, how it goes on, and how that changes
static void row(int32_t y, Row* to) {
  const int32_t now = ((y * 2 - 127) * wrung) >> 7, then = ((y * 2 - 127) * wound) >> 7, big = least(16384, size(open_)), turn = ((((y * 2 - 127) * crease) >> 1) + b_ * 3) & 65535, folded = (((turn < 32768 ? turn : 65535 - turn) - 16384) * fold) >> 14;
  for (int32_t j = 0; j < SHEETS; j++) {
    const int32_t at = (open_ * DEEP[j]) >> 8, r = ((at + now) * TURN) >> 14, a = wave(way + r + 16384), b = wave(way + r);
    const int32_t dx = folded - 8064 - ((((at * sx) >> 14) * SLIDE) >> 6), dy = y * 256 - 16256 - ((((at * sy) >> 14) * SLIDE) >> 6);
    const int32_t st = steep + (steep * ((big * BIG[j]) >> 14)) / 256, c = bent + ((big * OWN[j]) >> 14), m = mu - ((big * NEAR_[j]) >> 14);
    const int32_t u = ((dx * a + dy * b) >> 14) - m, w = ((dy * a - dx * b) >> 14) - mw;
    to[j].v = (int32_t)(uint32_t)(ph + ((st * ((((int64_t)u * u - (int64_t)m * m) * 256 + c * ((int64_t)w * w - (int64_t)mw * mw)) >> 8)) >> 16));
    to[j].g = (int32_t)((st * (((int64_t)u * a * 256 - (int64_t)w * b * c) >> 15)) >> 14);
    to[j].d = (int32_t)(((int64_t)st * (((a * a) >> 14) * 256 + c * ((b * b) >> 14))) >> 22);
    spin[j] = most(0, size(r - ((((was_ * DEEP[j]) >> 8) + then) * TURN >> 14)) - CALM) * BLUR;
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
      const int32_t dv = (int32_t)((uint32_t)t.v - (uint32_t)s.v), dg = t.g - s.g, dp = t.d - s.d, p = 32768 >> j, top = 65536 - p, w = worth[j], fast = spin[j];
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
              const int32_t lit = ((u0 > 65535 ? ~u0 : u0) & p ? 256 : 0) * w;
              if (lit) for (int32_t i = 0; i < 8; i++) sum[x + i] += lit;
              v = v7 + (uint32_t)(gx + 14 * s.d), gx += 16 * s.d, x += 8;
              continue;
            }
          }
        }
        for (const int32_t end = x + 8; x < end; x++) {
          const int32_t u = (int32_t)(v >> 14) & 131071, o = u > 65535 ? 131071 - u : u, q = o & (p - 1);
          const bool high = q * 2 >= p, back = high ? o >= top : o < p;
          const int32_t near = (int32_t)(((uint32_t)(high != back ? p - q : q) * (uint32_t)inv) >> 16), n = near < 128 ? near : 128;
          sum[x] += (o & p ? 128 + n : 128 - n) * w;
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
