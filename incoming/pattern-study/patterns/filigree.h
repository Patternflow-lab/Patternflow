// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Filigree
// Author:  patternflow-lab
// Lineage: original, pattern round 684
// Twin:    incoming/pattern-study/patterns/filigree.js (the JavaScript is the source of truth)
//
// Cost.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Filigree {
const char* NAME = "Filigree";
const char* const KNOB_LABELS[4] = {"Folds", "Weave", "Open", "Side"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, N = 64 * 128, CELLS = N / 4;
constexpr int32_t TICK = 33333;  // microseconds
constexpr int32_t CHAINS = 200, SKIP = 6, KEEP = 34;
constexpr int32_t FULL = 65535, SWELL = 60, GOAL = 330000;
static const uint32_t RATE[10] = {1140000, 1890000, 1400000, 2330000, 990000, 1640000, 1610000, 2670000, 1300000, 2010000};
static const uint8_t GOLD[3] = {255, 196, 120}, ROSE[3] = {230, 40, 90};

float foldsK = 0.0f, weaveK = 2.0f, openK = 0.0f, sideK = 0.06f;  // where the Lab opens them

static int16_t SIN[2048];
static uint16_t D[N], M[CELLS], C[CELLS];
static uint32_t HUE[33];
static uint16_t* TONE = nullptr;
static uint32_t rs, ph[10];
static int32_t acc, gain, sum, turn, spin, goal, quick, knob[4];

static inline int32_t clip(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
static uint32_t root(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}
static int32_t wander(int32_t i, int32_t by) { return ((SIN[ph[i] >> 21] * 5 + SIN[ph[i + 1] >> 21] * 3) * by) >> 17; }
static inline void add(uint16_t* p, uint32_t by) {
  const uint32_t t = *p + by;
  *p = (uint16_t)(t > (uint32_t)FULL ? (uint32_t)FULL : t);
}

static void step() {
  for (int32_t i = 0; i < 10; i++) ph[i] += RATE[i];
  spin += ((goal - turn) - spin * 64) >> 10;
  turn += spin;
  const int32_t fade = clip(8 + (mag(spin) >> 8), 8, 32);
  quick = fade;
  for (int32_t i = 0; i < N; i++) D[i] = (uint16_t)(D[i] - ((D[i] * (uint32_t)fade + 255) >> 8));
  for (int32_t i = 0; i < CELLS; i++) {
    M[i] = (uint16_t)(M[i] - ((M[i] * (uint32_t)fade + 255) >> 8));
    C[i] = (uint16_t)(C[i] - ((C[i] * (uint32_t)fade + 255) >> 8));
  }
  const int32_t a = 7900 + knob[0] * 8 + wander(0, 700), b = 8100 + (knob[1] - 512) * 4 + wander(2, 700), c = -6900 + wander(4, 500), e = 2000 + knob[2] * 9 + wander(6, 500);
  const int32_t th = (knob[3] * 2 + wander(8, 200) + (turn >> 8)) & 2047;
  const int32_t wide = 4096 + mag(e), tall = 4096 + mag(c), fit = ((7077888 / wide) * 16384) / (16384 + ((mag(SIN[th]) * SWELL) >> 8));
  const int32_t uy = (SIN[(th + 512) & 2047] * fit) >> 14, uz = (SIN[th] * fit) >> 14, vx = 1769472 / tall, hz = 8388608 / wide;
  for (int32_t n = 0; n < CHAINS; n++) {
    const uint32_t r = rnd(), q = rnd();
    const int32_t A = ((a + (int32_t)(r & 31) - 16) * 5215) >> 12, B = ((b + (int32_t)((r >> 5) & 31) - 16) * 5215) >> 12;
    int32_t x = (int32_t)(r >> 16) - 32768, y = (int32_t)(q >> 17) - 16384;
    for (int32_t i = -SKIP; i < KEEP; i++) {
      const int32_t p = SIN[((A * y) >> 18) & 2047] + ((c * SIN[(((A * x) >> 18) + 512) & 2047]) >> 12), w = SIN[((B * x) >> 18) & 2047] + ((e * SIN[(((B * y) >> 18) + 512) & 2047]) >> 12), z = y;
      x = p;
      y = w;
      if (i < 0) continue;
      const int32_t u = 252 + ((y * uy + z * uz) >> 17), v = 508 + ((x * vx) >> 14);
      if ((uint32_t)u >= 504u || (uint32_t)v >= 1016u) continue;
      const int32_t f = u & 7, g = v & 7, k = (v >> 4) * 32 + (u >> 4);
      uint16_t* o = D + (v >> 3) * W + (u >> 3);
      add(o, (uint32_t)((8 - f) * (8 - g)));
      add(o + 1, (uint32_t)(f * (8 - g)));
      add(o + W, (uint32_t)((8 - f) * g));
      add(o + W + 1, (uint32_t)(f * g));
      if (M[k] >= 65000) continue;
      M[k] = (uint16_t)(M[k] + 16);
      C[k] = (uint16_t)(C[k] + clip(8 + ((z * hz) >> 22), 0, 16));
    }
  }
}
static inline uint32_t toned(uint32_t held, uint32_t by) {
  const uint32_t i = (held * by) >> 14;
  return TONE[i > 1023u ? 1023u : i];
}
static void expose() { gain = clip(gain + clip((GOAL - sum) >> 12, -4, 4), 180, 420); }

void setup() {
  if (!TONE) TONE = (uint16_t*)PFMem::alloc(1024 * sizeof(uint16_t));
  if (!TONE) return;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t v = i * (1024 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - v));
    SIN[i] = (int16_t)q;
    SIN[i + 1024] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 32; i++) {
    uint32_t col = 0;
    for (int32_t k = 0; k < 3; k++) col = col << 8 | (uint32_t)(ROSE[k] + (((GOLD[k] - ROSE[k]) * i) >> 5));
    HUE[i] = col;
  }
  for (int32_t i = 0, e = 16777216; i < 1024; i++) {
    const int32_t v = 65536 - (e >> 8);
    const int32_t l = (int32_t)(((int64_t)v * root(v >= 65536 ? 4294967295u : (uint32_t)v << 16)) >> 16), w = (l > 39322 ? l - 39322 : 0) >> 7, h = (w * w * 179) >> 16;
    const int32_t top = (l * 9) >> 11;
    TONE[i] = (uint16_t)(((((top > 255 ? 255 : top) * (255 - h)) >> 8) << 8) | h);
    e -= (int32_t)(((int64_t)e * 171) / 16384);
  }
  for (int32_t i = 0; i < N; i++) D[i] = 0;
  for (int32_t i = 0; i < CELLS; i++) M[i] = C[i] = 0;
  acc = turn = spin = goal = 0;
  gain = 256;
  quick = 8;
  knob[0] = 0, knob[1] = 512, knob[2] = 0, knob[3] = 15;
  rs = esp_random();
  if (!rs) rs = 1;
  for (int32_t i = 0; i < 10; i++) ph[i] = rnd();
  for (int32_t i = 0; i < 120; i++) step();
  for (int32_t i = 0; i < 40; i++) {
    sum = 0;
    for (int32_t n = 0; n < N; n++) sum += (int32_t)(toned(D[n], (uint32_t)gain) >> 8);
    expose();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &foldsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &weaveK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &openK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sideK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!TONE) return;
  knob[0] = clip(PFMath::ifloor(foldsK * 256.0f), -256, 256);
  knob[1] = clip(PFMath::ifloor(weaveK * 256.0f), 0, 1024);
  knob[2] = clip(PFMath::ifloor(openK * 256.0f), -256, 256);
  knob[3] = clip(PFMath::ifloor(sideK * 256.0f), -256, 256);
  if (input.btnPressed[0]) goal += 262144;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    step();
    expose();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (TONE) {
    const uint32_t by = (uint32_t)((gain * quick) >> 3);
    int32_t total = 0;
    for (int32_t j = 0, q = 0; j < FRAME_H; j += 2)
      for (int32_t i = 0; i < W; i += 2, q++) {
        if (!M[q]) continue;
        const uint32_t part = (C[q] * 32u) / M[q], col = HUE[part > 32u ? 32u : part], rb = col & 0xff00ff, gr = (col >> 8) & 255;
        for (int32_t n = 0; n < 4; n++) {
          const int32_t x = i + (n & 1), y = j + (n >> 1);
          const uint32_t t = toned(D[y * W + x], by), l = t >> 8, w = t & 255;
          total += (int32_t)l;
          if (l < 8) continue;
          const uint32_t two = ((rb * l) >> 8) & 0xff00ff;
          PFCanvas::setPixel(x, y, (uint8_t)((two >> 16) + w), (uint8_t)(((gr * l) >> 8) + w), (uint8_t)((two & 255) + w));
        }
      }
    sum = total;
  }
  PFCanvas::present();
}
}  // namespace Filigree
