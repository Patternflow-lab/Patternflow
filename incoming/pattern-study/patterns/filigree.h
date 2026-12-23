// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Filigree
// Author:  patternflow-lab
// Lineage: original, pattern round 684; where points settle under a two-dimensional sine map of the Clifford and de Jong kind, over a range of maps at once, with the step before for depth
// Twin:    incoming/pattern-study/patterns/filigree.js (the JavaScript is the source of truth)
//
// The device's copy of Filigree, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, thirty a second, dims the 8192 LEDs
// and drops 130 points into the map. Each is folded 40 times, four reads of
// the sine and six multiplies a fold. After the first four folds it is also
// turned to face the panel, which is six multiplies more, and its light is
// shared out among four LEDs. That is 5200 folds and most of the time. A frame
// reads each lit LED with the four beside it and looks up its light and its
// colour. setup() builds the tables and runs the first 4 seconds. The statics
// are 30 KB, the light of every LED and the sine, so that they stay in fast
// memory; PFMem gives 8.5 KB for the colours. No libm, and nothing allocated
// after setup().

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
const char* const KNOB_LABELS[4] = {"Folds", "Weave", "Veil", "Turn"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, N = 64 * 128, CELLS = N / 4;
constexpr int32_t TICK = 33333;  // microseconds
constexpr int32_t CHAINS = 130, SKIP = 4, KEEP = 36;
constexpr int32_t FULL = 65535, SWELL = 56, GOAL = 280000, HOT = 84;
static const uint32_t RATE[13] = {1090000, 1790000, 1340000, 2230000, 940000, 1560000, 1540000, 2540000, 1240000, 1910000, 1130000, 1810000, 477218};  // the slow clocks, 2^32 to a turn; the last carries the lace round
// each colour as it looks dim, then where it is brighter; the first is the cool one
static const uint8_t DYE[3][3][3] = {{{20, 8, 60}, {92, 62, 178}, {208, 190, 250}}, {{56, 6, 32}, {216, 80, 104}, {255, 178, 156}}, {{78, 24, 2}, {250, 152, 52}, {255, 224, 164}}};

float foldsK = 0.0f, weaveK = 2.0f, veilK = 0.0f, turnK = 0.06f;  // where the Lab opens them

static int16_t SIN[2048];
static uint16_t held[N + 2 * W], many[CELLS + 64], warm[CELLS + 64];  // a dark row above and below, for the reads beside
static uint16_t *const D = held + W, *const M = many + 32, *const C = warm + 32;
static uint8_t TONE[1024];
static uint32_t* INK = nullptr;
static uint32_t rs, ph[13];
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
  for (int32_t i = 0; i < 13; i++) ph[i] += RATE[i];
  spin += ((goal - turn) - spin * 64) >> 10;
  turn += spin;
  const int32_t fade = clip(8 + (mag(spin) >> 8), 8, 32);
  quick = fade;
  for (int32_t i = 0; i < N; i++) D[i] = (uint16_t)(D[i] - ((D[i] * (uint32_t)fade + 255) >> 8));
  for (int32_t i = 0; i < CELLS; i++) {
    M[i] = (uint16_t)(M[i] - ((M[i] * (uint32_t)fade + 255) >> 8));
    C[i] = (uint16_t)(C[i] - ((C[i] * (uint32_t)fade + 255) >> 8));
  }
  // the four numbers of the map, 4096 to one
  const int32_t sway = wander(0, 650), a = 8020 + knob[0] * 6 + sway, b = 7960 + (knob[1] - 512) * 4 + (sway >> 1) + wander(2, 600), c = -6850 + wander(4, 800), e = -900 + knob[2] * 9 + wander(6, 700);
  const int32_t A = (a * 5215) >> 12, B = (b * 5215) >> 12;
  // the way it is turned: it lingers where the loops face the panel and passes quickly through the side
  const int32_t way = (int32_t)(ph[12] >> 21), th = (knob[3] * 2 + 120 + wander(8, 120) + way - ((SIN[(way * 2) & 2047] * 326) >> 14) + (turn >> 8)) & 2047;
  const int32_t tip = wander(10, 130) & 2047, lean = wander(1, 250) & 2047, near = 320 + wander(5, 50);  // 256 to one
  const int32_t wide = 4096 + mag(e), tall = 4096 + mag(c), fit = ((7077888 / wide) * 16384) / (16384 + ((mag(SIN[(th * 2) & 2047]) * SWELL) >> 8));  // seen from between it is widest
  const int32_t X = (1769472 / tall) * 8, Y = (SIN[(th + 512) & 2047] * fit) >> 14, Z = (SIN[th] * fit) >> 14, cp = SIN[(tip + 512) & 2047], sp = SIN[tip], cr = (SIN[(lean + 512) & 2047] * near) >> 8, sr = (SIN[lean] * near) >> 8;
  const int32_t px = (X * cp) >> 14, py = -((Z * sp) >> 14), pz = (Y * sp) >> 14;
  const int32_t ux = -((px * sr) >> 14), uy = (Y * cr - py * sr) >> 14, uz = (Z * cr - pz * sr) >> 14, vx = (px * cr) >> 14, vy = (py * cr + Y * sr) >> 14, vz = (pz * cr + Z * sr) >> 14;
  const int32_t mu = 252 + wander(3, 40), mv = 508 + wander(7, 80), hz = 8388608 / wide;
  for (int32_t n = 0; n < CHAINS; n++) {
    const uint32_t r = rnd(), q = rnd();
    // each start takes its map from a range of them, so a loop is drawn as a sheet and not as a wire
    const int32_t far = (int32_t)(r & 4095), cc = c + ((1500 * far) >> 12), ee = e + ((4200 * far) >> 12);
    int32_t x = (int32_t)(r >> 16) - 32768, y = (int32_t)(q >> 17) - 16384;
    for (int32_t i = -SKIP; i < KEEP; i++) {
      const int32_t p = SIN[((A * y) >> 18) & 2047] + ((cc * SIN[(((A * x) >> 18) + 512) & 2047]) >> 12), w = SIN[((B * x) >> 18) & 2047] + ((ee * SIN[(((B * y) >> 18) + 512) & 2047]) >> 12), z = y;
      x = p;
      y = w;
      if (i < 0) continue;
      const int32_t u = mu + ((x * ux + y * uy + z * uz) >> 17), v = mv + ((x * vx + y * vy + z * vz) >> 17);  // 8ths of an LED
      if ((uint32_t)u >= 504u || (uint32_t)v >= 1016u) continue;
      // one point of light, shared between the four LEDs it falls among
      const uint32_t f = u & 7, g = v & 7;
      uint16_t* o = D + (v >> 3) * W + (u >> 3);
      add(o, (8 - f) * (8 - g));
      add(o + 1, f * (8 - g));
      add(o + W, (8 - f) * g);
      add(o + W + 1, f * g);
      if (i & 1) continue;
      const int32_t k = (v >> 4) * 32 + (u >> 4);
      if (M[k] >= 65000) continue;
      M[k] = (uint16_t)(M[k] + 32);
      C[k] = (uint16_t)(C[k] + clip(16 + ((z * hz) >> 21), 0, 32));
    }
  }
}
static inline int32_t toned(uint32_t held, uint32_t by) {
  const uint32_t i = (held * by) >> 14;
  return TONE[i > 1023u ? 1023u : i];
}
static inline int32_t burns(int32_t l) { return l > HOT ? l * 5 - HOT * 4 : l; }
static void expose() { gain = clip(gain + clip((GOAL - sum) >> 11, -4, 4), 110, 1000); }

void setup() {
  if (!INK) INK = (uint32_t*)PFMem::alloc(17 * 128 * sizeof(uint32_t));
  if (!INK) return;
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t v = i * (1024 - i), q = (int32_t)(((int64_t)v * 65536) / (1310720 - v));
    SIN[i] = (int16_t)q;
    SIN[i + 1024] = (int16_t)-q;
  }
  for (int32_t t = 0; t <= 16; t++)
    for (int32_t l = 0; l < 128; l++) {
      static const uint8_t from[3] = {0, 40, 92}, wide[3] = {40, 52, 35};
      const int32_t n = t > 8 ? 1 : 0, f = t - 8 * n, m = l < 40 ? 0 : l < 92 ? 1 : 2, past = l - from[m];
      uint32_t col = 0;
      for (int32_t k = 0; k < 3; k++) {
        const int32_t p = m ? DYE[n][m - 1][k] * (8 - f) + DYE[n + 1][m - 1][k] * f : 0, q = DYE[n][m][k] * (8 - f) + DYE[n + 1][m][k] * f;  // 8ths
        col = col << 8 | (uint32_t)((p * (wide[m] - past) + q * past) / (8 * wide[m]));
      }
      INK[t * 128 + l] = col;
    }
  for (int32_t i = 0, e = 16777216; i < 1024; i++) {
    // light by the points an LED holds: e falls away
    const int32_t v = 65536 - (e >> 8), l = ((int32_t)(((int64_t)v * root(v >= 65536 ? 4294967295u : (uint32_t)v << 16)) >> 16) + v) / 1024;
    TONE[i] = (uint8_t)(l > 127 ? 127 : l);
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
  for (int32_t i = 0; i < 13; i++) ph[i] = rnd();
  ph[12] = (ph[12] >> 3) - 402653184u;  // it opens nearly face on
  for (int32_t i = 0; i < 120; i++) step();
  for (int32_t i = 0; i < 60; i++) {
    sum = 0;
    for (int32_t n = 0; n < N; n++) sum += burns(toned(D[n], (uint32_t)gain));
    expose();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &foldsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &weaveK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &veilK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &turnK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!INK) return;
  knob[0] = clip(PFMath::ifloor(foldsK * 256.0f), -256, 256);
  knob[1] = clip(PFMath::ifloor(weaveK * 256.0f), 0, 1024);
  knob[2] = clip(PFMath::ifloor(veilK * 256.0f), -256, 256);
  knob[3] = clip(PFMath::ifloor(turnK * 256.0f), -256, 256);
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
  if (INK) {
    const uint32_t by = (uint32_t)((gain * quick) >> 3);
    int32_t total = 0;
    for (int32_t j = 0, q = 0; j < FRAME_H; j += 2)
      for (int32_t i = 0; i < W; i += 2, q++) {
        // the colour is shared by four LEDs, and leans a little on the cells beside
        const uint32_t m = M[q] * 4u + M[q - 1] + M[q + 1] + M[q - 32] + M[q + 32];
        if (!m) continue;
        const uint32_t c = C[q] * 4u + C[q - 1] + C[q + 1] + C[q - 32] + C[q + 32], part = (c * 16 + (m >> 1)) / m;
        const uint32_t* ink = INK + (part > 16u ? 16u : part) * 128;
        for (int32_t n = 0; n < 4; n++) {
          const int32_t x = i + (n & 1), y = j + (n >> 1);
          const uint16_t* o = D + y * W + x;
          const int32_t l = toned((o[0] * 4u + o[-1] + o[1] + o[-W] + o[W]) >> 3, by);
          if (l < 4) continue;
          total += burns(l);
          const uint32_t k = ink[l];
          PFCanvas::setPixel(x, y, (uint8_t)(k >> 16), (uint8_t)(k >> 8), (uint8_t)k);
        }
      }
    sum = total;
  }
  PFCanvas::present();
}
}  // namespace Filigree
