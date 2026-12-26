// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Breathing Room
// Author:  patternflow-lab
// Lineage: original, pattern round 723; half planes laid over one another from the back to the front, each with its light read from a table of distances to its edge
// Twin:    incoming/pattern-study/patterns/breathing-room.js (the JavaScript is the source of truth)
//
// The device's copy of Breathing Room, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. TBD

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BreathingRoom {
const char* NAME = "Breathing Room";
const char* const KNOB_LABELS[4] = {"Room", "Panes", "Turn", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, NP = 6;  // microseconds, 60 ticks a second
// Of every pane: which way it lies from the middle, 65536ths of a turn, which light it takes, and how far out it stands, LEDs.
constexpr int32_t LIES[NP] = {28400, 4200, 50400, 13800, 39300, 59400}, KIND[NP] = {0, 1, 1, 0, 0, 1}, OUT_[NP] = {0, 1, 3, 3, -9, -8};
constexpr uint32_t SWAY[NP] = {743000u, 611000u, 883000u, 541000u, 957000u, 687000u}, HEAVE[NP] = {5230000u, 4870000u, 5630000u, 4430000u, 6010000u, 4650000u}, LAMP[NP] = {1510000u, 1190000u, 1730000u, 1370000u, 1090000u, 1610000u};  // how fast each swings, breathes and has its lamp go along its edge, 4294967296ths of a turn in a tick
constexpr uint32_t WAY[5] = {467000u, 389000u, 331000u, 5110000u, 3370000u};  // where the middle of the room wanders, how the whole of it leans, and the two waves of its breath
constexpr int32_t LONG = 1024, NEAR = 80;  // the table of distances, eighths of an LED, and where in it the edge lies
constexpr uint32_t WARM[5][5] = {  // what a level of light looks like going up, for five places of the last knob
  {0x000000, 0x103538, 0x206241, 0x41944f, 0x8bd068}, // leaf
  {0x000000, 0x3d0f1a, 0x803020, 0xc06f34, 0xe5b760}, // gold
  {0x000000, 0x360f25, 0x742047, 0xb1415b, 0xd67a6d}, // raspberry
  {0x000000, 0x390e26, 0x771c34, 0xb13947, 0xd47461}, // crim
  {0x000000, 0x291245, 0x5e2972, 0x984291, 0xd275a1}, // orchid
};
constexpr uint32_t COOL[5][5] = {
  {0x000000, 0x11163d, 0x222e70, 0x35509d, 0x5687c7}, // cobalt
  {0x000000, 0x0e1f44, 0x1c4776, 0x2c72a1, 0x4da5c3}, // azure
  {0x000000, 0x112c3d, 0x215766, 0x378884, 0x55b6a4}, // teal
  {0x000000, 0x11163d, 0x222e70, 0x35509d, 0x5687c7}, // cobalt
  {0x000000, 0x0e2f36, 0x1d5a4a, 0x2e8460, 0x5eb480}, // emer
};

float roomK = 0.0f, panesK = 2.0f, turnK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static uint32_t *one = nullptr, *two = nullptr;
static int16_t SIN[1025], LIGHT[LONG], KEEP[LONG], GLOW[256];
static int32_t k_[4], want[4], acc = 0, hue = -1000, push = 0, back = 0;
static int32_t a_[W_], b_[W_], sx[NP], sy[NP], s0[NP], gx[NP], gy[NP], g0[NP];
static uint32_t sway[NP], heave[NP], lamp[NP], way_[5];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t at(uint32_t p) { return sin14((int32_t)(p >> 16)); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

// The colours of 1024 levels of light, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    uint32_t c = 0;
    int32_t top = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | (uint32_t)v, top = imax(top, v);
    }
    C[i] = top > 20 ? c : 0;  // under what the panel shows
  }
}

void setup() {
  if (!one) one = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (one && !two) two = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (!two) return;
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < LONG; i++) {  // how bright a pane is so far in from its edge, 1023rds, and how much it lets through of what is behind it, 256ths
    const int32_t s = i - NEAR, on = clip(s * 21 + 128, 0, 256), u = clip(65536 - (s * 65536) / 272, 0, 65536) >> 1;  // it fades out over 34 LEDs
    LIGHT[i] = (int16_t)((((u * 1023) / 32768) * on) >> 8);
    KEEP[i] = (int16_t)(s < -6 ? 256 - (i * i * 150) / 5476 : ((256 - on) * 106) >> 8);  // the shade it casts on the one behind
  }
  for (int32_t i = 0; i < 256; i++) GLOW[i] = (int16_t)(206 + ((SIN[i * 4] * 50) >> 14));  // the lamp behind an edge, 256ths
  first = true, acc = 0, hue = -1000, push = 0, back = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < NP; i++) sway[i] += SWAY[i], heave[i] += HEAVE[i], lamp[i] += LAMP[i];
  for (int32_t i = 0; i < 5; i++) way_[i] += WAY[i];
  push -= push >> 6, back += (push - back) >> 5;  // a tap, and the panes following it
}

void update(float dt, const InputFrame& input) {
  if (!two) return;
  static float* const knob[4] = {&roomK, &panesK, &turnK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < (uint32_t)NP; i++) sway[i] = hash(seed + i), heave[i] = (hash(seed) >> 3) + (hash(seed + i + 6) >> 4), lamp[i] = hash(seed + i + 12);
    for (uint32_t i = 0; i < 5; i++) way_[i] = i < 3 ? hash(seed + i + 18) : 3400000000u + (hash(seed + i + 18) >> 4);  // it starts with the room drawn in and about to open
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) push = 16384;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline uint32_t over(uint32_t a, uint32_t b) { return a + b - ((a * b + 128) >> 8); }  // two lights on one LED, which never pass white

void draw() {
  if (!two) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t n = imin(NP, (k_[1] + 767) >> 8), cx = 8192 + ((at(way_[0]) * 1300) >> 14), cy = 16384 + ((at(way_[1]) * 3000) >> 14);  // where the middle is, 256ths of an LED
  const int32_t breath = (at(way_[3]) * 1100 + at(way_[4]) * 900) >> 14, room = (k_[0] < 0 ? mix(3700, 1600, -k_[0]) : mix(3700, 5700, k_[0])) + breath - ((back * 5) >> 3), turn = k_[2] * 64 + ((at(way_[2]) * 1900) >> 14);
  for (int32_t i = 0; i < n; i++) {
    const int32_t here = clip(k_[1] + 512 - i * 256, 0, 256), w = (LIES[i] + turn + ((at(sway[i]) * 3300) >> 14)) & 65535, x = sin14(w + 16384), y = sin14(w);  // which way out of the room, Q14
    const int32_t wide = iabs(x) + ((iabs(y) * 7) >> 2), far = ((room * wide) >> 14) + ((at(heave[i]) * 1100) >> 14) + OUT_[i] * 256 + (256 - here) * 80;  // the room is longer than it is wide; a pane that is not all here yet stands outside
    sx[i] = x * 256, sy[i] = y * 256, s0[i] = (128 - cx) * x + (128 - cy) * y - far * 16384;
    gx[i] = -y * 1500, gy[i] = x * 1500, g0[i] = (int32_t)(lamp[i] - (uint32_t)(cx >> 8) * (uint32_t)gx[i] - (uint32_t)(cy >> 8) * (uint32_t)gy[i]);
  }
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t u = imin(1023, (k_[3] + 256) * 2), c = u >> 8;
    ramp(one, WARM[c], WARM[c + 1], u & 255), ramp(two, COOL[c], COOL[c + 1], u & 255);
  }
  for (int32_t v = 0; v < H_; v++) {
    memset(a_, 0, sizeof(a_)), memset(b_, 0, sizeof(b_));
    for (int32_t i = n - 1; i >= 0; i--) {
      int32_t *to = KIND[i] ? b_ : a_, *no = KIND[i] ? a_ : b_;
      const uint32_t dx = (uint32_t)sx[i], du = (uint32_t)gx[i];
      uint32_t d = (uint32_t)s0[i] + (uint32_t)v * (uint32_t)sy[i], g = (uint32_t)g0[i] + (uint32_t)v * (uint32_t)gy[i];
      for (int32_t u = 0; u < W_; u++, d += dx, g += du) {
        const int32_t m = ((int32_t)d >> 19) + NEAR;
        if (m < 0) continue;
        const int32_t e = m < LONG ? m : LONG - 1, keep = KEEP[e];
        to[u] = ((to[u] * keep) >> 8) + ((LIGHT[e] * GLOW[g >> 24]) >> 8), no[u] = (no[u] * keep) >> 8;
      }
    }
    for (int32_t u = 0; u < W_; u++) {
      const uint32_t p = one[a_[u]], q = two[b_[u]];
      const uint32_t c = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
      if (c) PFCanvas::setPixel(u, v, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace BreathingRoom
