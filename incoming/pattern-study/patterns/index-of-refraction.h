// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Index of Refraction
// Author:  patternflow-lab
// Lineage: original, pattern round 749; light bent by a rippled surface, and the caustics it draws (from memory)
// Twin:    incoming/pattern-study/patterns/index-of-refraction.js (the JavaScript is the source of truth)
//
// The device's copy of Index of Refraction, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A line is looked at every 8 LEDs, and the three points between are worked
// out only where some of the three colours can reach the panel. That is 1,400 to
// 7,000 points a frame, four sines each. The light is then laid down an LED at a time.
//
// Only the knobs are floats, and libm is never called. The statics take 32 KB,
// 25 of them for the light of the three colours, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace IndexOfRefraction {
const char* NAME = "Index of Refraction";
const char* const KNOB_LABELS[4] = {"Swell", "Lines", "Cross", "Lamp"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

// Everything after this line is whole numbers.
constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, XX = W_ + 2, YY = H_ + 2;  // a tick is in microseconds, 60 a second. The light is kept with one LED to spare all round
constexpr uint8_t LAMP[5][9] = {  // the three colours, from the least bent to the most
  {255, 110, 30, 40, 165, 110, 0, 50, 255},
  {255, 150, 20, 120, 90, 60, 130, 20, 255},
  {0, 220, 140, 120, 110, 120, 140, 20, 255},
  {255, 12, 10, 150, 160, 150, 130, 50, 50},
  {130, 130, 124, 130, 130, 124, 130, 130, 124},
};
constexpr int32_t WIDE = 30, APART = 110;  // how much further the last colour is bent than the first, 256 to one, and how much more of that a tap makes
constexpr int32_t COS_ = 15652, SIN_ = 4842;  // the way the lines run, 16384 to one
constexpr int32_t WAVES = 4, ASIDE[WAVES] = {-8738, -2549, 4005, 10194};  // how far each wave's way is from straight across the lines, 65536 to a turn
constexpr int32_t HIGH_[WAVES] = {4126, 3432, 2037, 990}, ALONG[WAVES] = {3495, 5041, 7085, 10486};  // how far each can push, in 256ths of an LED, and what its turn goes on by in 2 LEDs
constexpr uint32_t ACROSS[WAVES] = {111848, 161319, 226719, 335544}, PACE[WAVES] = {19692, 23648, 28035, 34106};  // and in a 256th of one, and in a tick
constexpr int32_t CHOP[WAVES] = {-205, -70, 0, 140};  // how knob 3 shares the height out again on its way up, from the long waves to the shortest
constexpr int32_t FAR_ = 17, BY = 2048;  // how far a line is followed each way from its middle, 8 LEDs to one, and how far past the panel light is let go
constexpr int32_t LOWEST[4] = {-256, 0, -256, 0}, TOP[4] = {256, 1024, 256, 256};

float swellK = 0.0f, linesK = 2.0f, crossK = 0.0f, lampK = 0.06f;  // where the Lab opens them

struct Wave { int32_t x, y, u, v; uint32_t at; };
struct Dot { int32_t x[3], y[3]; };  // where the three colours of one point come down
static Wave wave[WAVES];
static Dot dot[5];
static uint8_t light[3][XX * YY];
static int16_t sin_[513];
static uint8_t tone[1024];
static int32_t part[65];
static uint32_t tint[3][256];  // each colour at so much light, ten bits to red, green and blue
static uint32_t at_[WAVES];
static int32_t k_[4], want[4], bent[3];
static int32_t acc = 0, roll_ = 0, apart = 0, go = 0, lit = -1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static int32_t root(int32_t v) { int32_t r = 0; for (int32_t b = 1 << 14; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
static int32_t fall(int32_t x) { int32_t v = 32768 - (x >> 1); if (v < 0) v = 0; for (int i = 0; i < 8; i++) v = (v * v) >> 15; return v >> 3; }  // e to the minus x, x in 256ths, out of 4096
static inline int32_t sine(uint32_t a) {  // 2^32 is a turn, 16384 is one
  const int16_t* const p = sin_ + ((a >> 22) & 511);
  const int32_t v = p[0] + (((p[1] - p[0]) * (int32_t)((a >> 6) & 65535)) >> 16);
  return a >> 31 ? -v : v;
}
static int32_t gapOf() {  // from one line to the next, in 256ths of an LED: 8.3 LEDs down to 3
  const int32_t e = 3123 - ((k_[1] * 1500) >> 10), f = e & 1023;
  return ((1024 + f - ((f * (1024 - f) * 86) >> 18)) << (e >> 10)) >> 2;
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i << 6, y = (x * x) >> 14;
    sin_[i] = sin_[512 - i] = (int16_t)((x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14);
  }
  for (int32_t i = 0; i < 1024; i++) {  // how bright so much light looks
    const int32_t v = (4096 - fall((i * i * 11 + i * 1897) >> 8)) >> 4;
    tone[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int32_t i = 1; i <= 64; i++) part[i] = 65536 / i;
  for (int32_t i = 0; i < WAVES; i++) at_[i] = esp_random();
  acc = roll_ = apart = go = 0, lit = -1, first = true;
}

static void step() {
  for (int i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0; }
  const int32_t up = (k_[0] * 230) >> 8, one = (k_[2] * 77) >> 8;
  const uint32_t pace = (uint32_t)((65536 / (256 + (up > 0 ? up : 0)) * (256 + (one < 0 ? one : 0))) >> 8);  // high water, and waves all one way, go slower
  for (int i = 0; i < WAVES; i++) at_[i] += PACE[i] * pace;
  roll_ = (roll_ + 838861 / gapOf()) & 65535;  // the lines crawl along, three LEDs a second
  go -= go >> 5, apart += (go - apart) >> 3;  // a tap parts the colours in a sixth of a second, and they come together again in three
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&swellK, &linesK, &crossK, &lampK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOWEST[i], TOP[i]);
  }
  if (first) { first = false; for (int i = 0; i < 4; i++) k_[i] = want[i]; }
  if (input.btnPressed[0]) go = 16384;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline void add(uint8_t* o, int32_t v) { const int32_t z = *o + ((v + 128) >> 8); *o = (uint8_t)(z > 255 ? 255 : z); }
static void lay(uint8_t* B, int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t E) {  // a piece of line, two LEDs of it before the water
  const int32_t dx = x1 - x0, dy = y1 - y0, ax = mag(dx), ay = mag(dy), n = clip(((ax > ay ? ax : ay) + 255) >> 8, 1, 64), r = part[n], ix = (dx * r) >> 8, iy = (dy * r) >> 8, e = (E * r) >> 8;
  int32_t x = x0 * 256 + 65536, y = y0 * 256 + 65536;
  for (int32_t i = 0; i < n; i++, x += ix, y += iy) {
    const uint32_t X = (uint32_t)(x >> 16), Y = (uint32_t)(y >> 16);
    if (X > (uint32_t)W_ || Y > (uint32_t)H_) continue;
    const int32_t fx = (x >> 8) & 255, d = (e * ((y >> 8) & 255)) >> 8, u = e - d, ur = (u * fx) >> 8, dr = (d * fx) >> 8;  // its light, shared by the four LEDs round it
    uint8_t* const o = B + Y * XX + X;
    add(o, u - ur), add(o + 1, ur), add(o + XX, d - dr), add(o + XX + 1, dr);
  }
}

static uint32_t see(Dot& d, int32_t n, int32_t v) {  // where the water sends the point n of this line, and the sides of the panel it is well past in all three colours
  int32_t x = 0, y = 0;
  for (const Wave& w : wave) { const int32_t q = sine(w.at + (uint32_t)n * (uint32_t)w.u) >> 2; x += (w.x * q) >> 12, y += (w.y * q) >> 12; }
  const int32_t u = n * 512, X = 8192 + ((u * COS_ - v * SIN_) >> 14), Y = 16384 + ((u * SIN_ + v * COS_) >> 14);
  uint32_t off = 15;
  for (int c = 0; c < 3; c++) {
    const int32_t px = d.x[c] = X + ((x * bent[c]) >> 14), py = d.y[c] = Y + ((y * bent[c]) >> 14);
    off &= (px < -BY ? 1u : 0u) | (px > W_ * 256 + BY ? 2u : 0u) | (py < -BY ? 4u : 0u) | (py > H_ * 256 + BY ? 8u : 0u);
  }
  return off;
}

static void inks() {  // the colours, when the knob has moved
  const int32_t l = lit >> 6 > 3 ? 3 : lit >> 6, f = clip((lit * 4 - l * 256 - 64) * 2, 0, 256);
  for (int32_t c = 0; c < 3; c++) {
    int32_t ink[3];
    for (int32_t i = 0; i < 3; i++) ink[i] = (LAMP[l][c * 3 + i] * (256 - f) + LAMP[l + 1][c * 3 + i] * f) >> 8;
    for (int32_t i = 0; i < 256; i++) tint[c][i] = (uint32_t)((ink[0] * i) >> 8) | (uint32_t)((ink[1] * i) >> 8) << 10 | (uint32_t)((ink[2] * i) >> 8) << 20;
  }
}

void draw() {
  const int32_t gap = gapOf(), high = k_[0] < 0 ? 256 + ((k_[0] * 236) >> 8) : 256 + ((k_[0] * 120) >> 8), cross = k_[2] < 0 ? 256 + ((k_[2] * 230) >> 8) : 256 + ((k_[2] * 45) >> 8);
  const int32_t wide = high < 256 ? WIDE : WIDE * 256 / high, more = (apart * APART) >> 14, chop = k_[2] > 0 ? k_[2] : 0;
  bent[0] = 256 - more, bent[1] = 256 + (wide >> 1), bent[2] = 256 + wide + more;
  memset(light, 0, sizeof(light));
  int32_t mx = 0, my = 0;
  for (int32_t i = 0; i < WAVES; i++) {
    const uint32_t a = (uint32_t)((ASIDE[i] * cross) >> 8) << 16;
    const int32_t u = -sine(a), v = sine(a + 1073741824u), h = (((HIGH_[i] * (256 + ((chop * CHOP[i]) >> 8))) >> 8) * high) >> 8, q = sine(0u - at_[i]) >> 2;
    Wave& w = wave[i];
    w.x = (h * ((u * COS_ - v * SIN_) >> 14)) >> 8, w.y = (h * ((u * SIN_ + v * COS_) >> 14)) >> 8, w.u = ALONG[i] * u, w.v = v;  // x and y in 64ths of a 256th
    mx += (w.x * q) >> 18, my += (w.y * q) >> 18;
  }
  const int32_t mu = -(mx * COS_ + my * SIN_) >> 25, mv = -(my * COS_ - mx * SIN_) >> 14, E = root(gap * 4);  // the light in the middle of the panel fell in from here, eight LEDs to one the first way
  const int32_t out = 18000 + high * 64, to = (mv + out) / gap;  // the higher the water, the further off light can come in from
  for (int32_t j = (mv - out) / gap; j <= to; j++) {
    const int32_t v = j * gap + ((roll_ * gap) >> 16);
    for (int32_t i = 0; i < WAVES; i++) wave[i].at = (uint32_t)((v * wave[i].v) >> 14) * ACROSS[i] - at_[i];
    uint32_t was = see(dot[0], (mu - FAR_) * 4, v);
    for (int32_t m = mu - FAR_; m < mu + FAR_; m++) {
      const uint32_t off = see(dot[4], m * 4 + 4, v);
      if (!(was & off)) {
        for (int32_t i = 1; i < 4; i++) see(dot[i], m * 4 + i, v);
        for (int32_t c = 0; c < 3; c++) for (int32_t i = 0; i < 4; i++) {
          const int32_t x0 = dot[i].x[c], y0 = dot[i].y[c], x1 = dot[i + 1].x[c], y1 = dot[i + 1].y[c];
          if ((x0 < -256 && x1 < -256) || (y0 < -256 && y1 < -256) || (x0 >= W_ * 256 && x1 >= W_ * 256) || (y0 >= H_ * 256 && y1 >= H_ * 256)) continue;
          lay(light[c], x0, y0, x1, y1, E);
        }
      }
      dot[0] = dot[4];
      was = off;
    }
  }
  if (lit != k_[3]) lit = k_[3], inks();
  for (int32_t y = 0; y < H_; y++) {
    const uint8_t *a = light[0] + (y + 1) * XX + 1, *b = light[1] + (y + 1) * XX + 1, *c = light[2] + (y + 1) * XX + 1;
    for (int32_t x = 0; x < W_; x++) {
      const uint32_t z = tint[0][a[x]] + tint[1][b[x]] + tint[2][c[x]];
      PFCanvas::setPixel(x, y, tone[z & 1023], tone[(z >> 10) & 1023], tone[z >> 20]);
    }
  }
  PFCanvas::present();
}
}  // namespace IndexOfRefraction
