// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dispersion
// Author:  patternflow-lab
// Lineage: original, pattern round 749; the spreading of a free quantum particle let go from a point (E. H. Kennard, 1927, from memory), with one sign turned over
// Twin:    incoming/pattern-study/patterns/dispersion.js (the JavaScript is the source of truth)
//
// The device's copy of Dispersion, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 10 ms a frame on the board. A wave is one row across times one row down, so an LED takes
// one number from each and multiplies them. How far the old curves are pushed and the light they give
// are looked up in tables.
//
// Only the knobs are floats, and libm is never called. The waves take 21 KB,
// and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Dispersion {
const char* NAME = "Dispersion";
const char* const KNOB_LABELS[4] = {"Bend", "Point", "Turn", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, LIFE = 240;  // a tick is in microseconds, 60 a second; the ticks from one to the next
constexpr int32_t WIDE = 576, MID = 288;  // what a row of a wave holds, in quarters of an LED, and its middle
constexpr int32_t LIGHT[5][9] = {  // the bright curves, the dark ones, and what is under both
  {240, 120, 14, 60, 20, 170, 40, 14, 20},
  {215, 200, 185, 225, 8, 24, 24, 14, 20},
  {40, 200, 200, 8, 36, 205, 4, 18, 44},
  {60, 80, 240, 170, 14, 90, 14, 10, 60},
  {190, 190, 185, 92, 94, 104, 22, 22, 24},
};
constexpr int32_t EDGE = 1000, REACH = 1040, RIM = 218;  // how much room the new one takes up, how far out the last one starts to be seen, and how fast, 256 over the 300 it takes
constexpr int32_t HOLD = 90;  // the ticks before a tap can let go of one more
constexpr int32_t FULL = 23040, TURN = 67108863;

float bendK = 0.0f, pointK = 2.0f, turnK = 0.0f, lightK = 0.06f;  // where the Lab opens them

struct Row { int16_t re[WIDE], im[WIDE]; };
struct Wave { int32_t x, y, age, way, from, full, midX, midY; };
static Row across[3], down[3];
static Wave wave[3];  // the first is the newest, the next is the one it is let go in, and the last is one a tap has cut short
static int16_t outX[2][WIDE], outY[2][WIDE];  // how far out from its middle, for the first two
static int16_t sin_[1025], bell[1024], near_[1024], away[1024];
static uint32_t tint[3][257];  // the light, for so much of each of the three, ten bits to a colour
static int32_t k_[4], want[4];
static int32_t acc = 0, still = 0, other = 0, turn_ = 0, lean_ = 0;
static bool first = true, tapped = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static int32_t root(int32_t v) {  // the whole part of a square root
  if (v <= 0) return 0;
  uint32_t n = (uint32_t)v, r = 0, b = 1u << ((31 - __builtin_clz(n)) & ~1);
  while (b) { const uint32_t t = r + b; if (n >= t) n -= t, r = (r >> 1) + b; else r >>= 1; b >>= 2; }
  return (int32_t)r;
}
static int32_t fall(int32_t x) { int32_t v = x < 65536 ? 32768 - (x >> 1) : 0; for (int32_t i = 0; i < 8; i++) v = (int32_t)(((uint32_t)v * (uint32_t)v) >> 15); return v >> 3; }  // e to the minus x, x in 256ths, out of 4096
static int32_t sine(int32_t a) { const int32_t i = (a >> 16) & 1023, f = a & 65535; return sin_[i] + (((sin_[i + 1] - sin_[i]) * f) >> 16); }  // 2^26 is a turn
static int32_t cosine(int32_t a) { return sine(a + 16777216); }
static inline int32_t open(int32_t d) { return clip(((d - REACH) * RIM) >> 8, 0, 256); }
static int32_t push(int32_t d) { return d > EDGE ? root(16777216 - EDGE * 16384 / d * 1024) : 0; }  // what was in the middle has gone out to here, so from here look in by this much, out of 4096
static int32_t left(int32_t i) { return i == 0 ? wave[0].full : i == 1 ? wave[1].full * (LIFE * LIFE - wave[0].age * wave[0].age) / (LIFE * LIFE) : wave[2].full * still / HOLD; }  // how much there is of each, out of 256

static void release(int32_t x, int32_t y) {  // the next one, let go here
  const int32_t was = left(1);
  wave[2] = wave[1], wave[2].full = was, wave[1] = wave[0];
  wave[0] = {x, y, 0, wave[1].way ? 0 : 1, turn_, 256, MID, MID}, other ^= 1;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  if (still > 0) still--;
  for (int32_t i = 0; i < 3; i++) wave[i].age++;
  turn_ = (turn_ - 125000) & TURN, lean_ = (lean_ + 7000) & TURN;
  if (wave[0].age >= LIFE || (tapped && !still)) { const uint32_t r = esp_random(); const int32_t y = 48 + (int32_t)((r >> 16) % 125); release((int32_t)((r >> 8) % 129) - 64, other ? y : -y), still = HOLD, tapped = false; }  // in the lower half and then in the upper
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[1024 - i] = (int16_t)-v; }
  for (int32_t i = 0; i < 1024; i++) bell[i] = (int16_t)fall((i * i) >> 9), near_[i] = (int16_t)push(i * 4 + 2), away[i] = (int16_t)push(i * 128 + 64);
  acc = still = other = turn_ = 0, lean_ = 11100000, first = true, tapped = false;
  for (int32_t i = 0; i < 3; i++) wave[i] = {0, 0, 0, 0, 0, 0, MID, MID};
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&bendK, &pointK, &turnK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) { for (int32_t i = 0; i < 4; i++) k_[i] = want[i]; first = false, release(24, -56); }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static void lay(Row& row, int16_t* out, int32_t middle, int32_t much, int32_t thin, int32_t curve, uint32_t start) {  // one wave along one of its two sides
  for (int32_t i = 0; i < WIDE; i++) {
    const int32_t d = i - middle, u = (mag(d) * thin) >> 8, w = u > 4095 ? 4095 : u, g = (much * bell[w > 1023 ? 1023 : w]) >> 12;
    const uint32_t t = ((uint32_t)(d * d) * (uint32_t)curve + start) >> 22;
    if (out) out[i] = (int16_t)((w * w) >> 9);
    row.re[i] = (int16_t)((g * sin_[(t + 256) & 1023]) >> 14), row.im[i] = (int16_t)((g * sin_[t]) >> 14);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  uint32_t ink[9];
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
  for (int32_t i = 0; i < 9; i++) ink[i] = (uint32_t)((LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8);
  const auto pack = [](uint32_t r, uint32_t g, uint32_t b) { return r | (g << 10) | (b << 20); };
  const auto top = [](uint32_t v) { return v > 255 ? 255u : v; };
  for (uint32_t i = 0; i <= 256; i++) {
    const uint32_t w = (i * 410) >> 8, z = w > 140 ? w - 140 : 0, d = (i * i) >> 8;  // the bright curves are white in the middle
    tint[0][i] = pack(top((i * ink[0] + z * 252) >> 8), top((i * ink[1] + z * 248) >> 8), top((i * ink[2] + z * 244) >> 8));
    tint[1][i] = pack((i * ink[3]) >> 8, (i * ink[4]) >> 8, (i * ink[5]) >> 8), tint[2][i] = pack((d * ink[6]) >> 8, (d * ink[7]) >> 8, (d * ink[8]) >> 8);
  }
  const int32_t lean = lean_ + k_[2] * 25600, si = sine(lean), co = cosine(lean);
  const int32_t fine = 1300 + k_[1] * 4, S = 899380 / fine * 3860 / fine, bend = ((k_[0] * (768 - k_[0])) >> 9) * 11 / 8 - 256;  // the smaller the point, the finer the curves
  const int32_t some = still && wave[2].full ? 3 : 2;
  for (int32_t i = 0; i < some; i++) {
    Wave& v = wave[i];
    const int32_t part = v.age >= LIFE ? 16384 : v.age * 16384 / LIFE, far = ((sine((((part * (65536 - part)) >> 14) / 3) << 10) * 2400) >> 14) + v.age * 2;  // it bursts, and then it only drifts
    const int32_t U = 77 + far * 3860 / fine, N = S * S + U * U, thin = root((int32_t)(8589934592ull * (uint32_t)S / (uint32_t)N)), curve = (int32_t)(683565276ull * (uint32_t)U / (uint32_t)N), much = root((int32_t)(176160768ull * (uint32_t)S / (uint32_t)root(N)));
    const int32_t way = v.way ? curve : -curve;
    v.midX = MID + ((v.x * co - v.y * si) >> 14), v.midY = MID + ((v.x * si + v.y * co) >> 14);
    lay(across[i], i < 2 ? outX[i] : nullptr, v.midX, (much * left(i)) >> 8, thin, way, (uint32_t)(turn_ - v.from) * 64u), lay(down[i], i < 2 ? outY[i] : nullptr, v.midY, much, thin, way * bend / 256, 0);
  }
  const int32_t small = 1024000 / (920 - ((k_[1] > 512 ? k_[1] - 512 : 0) * 340 >> 9));  // the smallest points push less
  const auto look = [small](int32_t d) { const int32_t t = (d * small) >> 10; return (int32_t)(t < 4096 ? near_[t >> 2] : away[t >> 7]); };
  const int32_t x0 = wave[0].midX, y0 = wave[0].midY, x1 = wave[1].midX, y1 = wave[1].midY;
  for (int32_t y = 0; y < H_; y++) {
    int32_t u = -126 * co - (y * 4 - 254) * si, v = -126 * si + (y * 4 - 254) * co;
    for (int32_t x = 0; x < W_; x++, u += co * 4, v += si * 4) {
      const int32_t i = MID + (u >> 14), j = MID + (v >> 14);
      const int32_t a = across[0].re[i], b = across[0].im[i], c = down[0].re[j], d = down[0].im[j], d0 = outX[0][i] + outY[0][j], room = open(d0);
      int32_t re = (a * c - b * d) >> 11, im = (a * d + b * c) >> 11;
      if (room) {  // out here the last one is still seen
        const int32_t f0 = look(d0), I = x0 + (((i - x0) * f0) >> 12), J = y0 + (((j - y0) * f0) >> 12);
        const int32_t e = across[1].re[I], g = across[1].im[I], h = down[1].re[J], m = down[1].im[J];
        re += (((e * h - g * m) >> 11) * room) >> 8, im += (((e * m + g * h) >> 11) * room) >> 8;
        const int32_t d1 = some > 2 ? outX[1][I] + outY[1][J] : 0, less = (room * open(d1)) >> 8;
        if (less) {
          const int32_t f1 = look(d1), K = x1 + (((I - x1) * f1) >> 12), L = y1 + (((J - y1) * f1) >> 12);
          const int32_t n = across[2].re[K], o = across[2].im[K], p = down[2].re[L], r = down[2].im[L];
          re += (((n * p - o * r) >> 11) * less) >> 8, im += (((n * r + o * p) >> 11) * less) >> 8;
        }
      }
      re = clip(re, -FULL, FULL), im = clip(im, -FULL, FULL);
      const uint32_t q = (uint32_t)(re * re + im * im) >> 8, k = 1073741824u / (q + 9200);  // how much of it is here, 256 for all an LED can show
      const uint32_t t = tint[2][(q * k) >> 22] + tint[re > 0 ? 0 : 1][(((uint32_t)(re * re) >> 8) * k) >> 22];  // and how much of that points one way
      PFCanvas::setPixel(x, y, (uint8_t)top(t & 1023), (uint8_t)top((t >> 10) & 1023), (uint8_t)top(t >> 20));
    }
  }
  PFCanvas::present();
}
}  // namespace Dispersion
