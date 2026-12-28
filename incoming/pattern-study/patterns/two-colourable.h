// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Two-Colourable
// Author:  patternflow-lab
// Lineage: original, pattern round 752, sheet 754; the theorem that the fields between any closed curves need only two colours, and light that falls away from a long lamp as one over the distance, and faster far off (both from memory)
// Twin:    incoming/pattern-study/patterns/two-colourable.js (the JavaScript is the source of truth)
//
// The device's copy of Two-Colourable, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. How far off a curve is gets worked out at the corners of squares four
// LEDs wide and stepped to in between, and so is its light, except in a square the
// curve runs through. So a frame grows with how many squares have a curve in
// them, which is K2, and there is one more curve for two seconds after a tap.
//
// Only the knobs are floats, and libm is never called. The two lights take 8 KB,
// the fall of a lamp and the sines 6 KB, the corners 2 KB, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TwoColourable {
const char* NAME = "Two-Colourable";
const char* const KNOB_LABELS[4] = {"Cross", "Curves", "Bend", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, MOST = 8, STEP = 4, COLS = W_ / STEP + 1;
constexpr uint8_t LIGHT[5][36] = {  // two lamps, and each from nothing to its hottest
  {0, 0, 0, 54, 0, 10, 160, 4, 18, 244, 46, 20, 255, 150, 90, 255, 242, 222, 0, 0, 0, 0, 18, 26, 6, 66, 82, 60, 138, 154, 150, 206, 212, 255, 255, 250},
  {0, 0, 0, 50, 12, 0, 160, 54, 0, 246, 130, 14, 255, 206, 110, 255, 248, 224, 0, 0, 0, 4, 6, 50, 6, 30, 150, 20, 100, 230, 130, 200, 250, 240, 250, 255},
  {0, 0, 0, 0, 26, 34, 0, 96, 96, 20, 190, 150, 160, 246, 196, 250, 255, 236, 0, 0, 0, 22, 0, 56, 80, 14, 150, 150, 60, 236, 214, 160, 255, 248, 240, 255},
  {0, 0, 0, 46, 0, 34, 150, 0, 76, 240, 40, 110, 255, 150, 170, 255, 240, 236, 0, 0, 0, 0, 20, 40, 0, 74, 110, 60, 160, 200, 170, 232, 246, 250, 255, 255},
  {0, 0, 0, 14, 14, 18, 60, 60, 66, 130, 130, 134, 210, 210, 210, 255, 255, 250, 0, 0, 0, 14, 14, 18, 60, 60, 66, 130, 130, 134, 210, 210, 210, 255, 255, 250},
};
constexpr int32_t LEAN[8] = {1450, 1770, 1210, 1610, 1350, 1900, 1150, 0}, SLIDE[8] = {2110, 1670, 2460, 1890, 2650, 1780, 2250, 0}, RUN[8] = {2210, -2690, 3010, -2030, 2470, -3190, 2830, 2600};  // how fast each curve leans and slides and runs along itself, all different, so no picture comes round again
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float crossK = 0.0f, curvesK = 2.0f, bendK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint32_t one_[1024], two_[1024], run[MOST], ms = 0;
static uint16_t glow[2048], seed[32], level[128];
static int16_t sin_[1024];
static int32_t k_[4], at[MOST], cs[MOST], sn[MOST], sway[MOST], beat[MOST], hour[MOST], power[MOST], acc = 0, lit_ = -1, hush = 9999, taps = 0;
static int32_t knot[COLS][MOST], next_[COLS][MOST], shine[COLS][MOST], soon[COLS][MOST];
static bool first = true, over = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most_(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mag(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t ease(int32_t v) { return (v * v * (768 - 2 * v)) >> 16; }
static inline int32_t apart(int32_t k) { return 170 - ((k * (k < 0 ? 86 : 170)) >> 8); }  // how much they keep to one way, 256 for never crossing
static inline int32_t turn(int32_t rate) { return (int32_t)((ms * (uint32_t)rate) >> 8); }  // 65536 is a turn. It comes round without a seam
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023, v = sin_[i]; return v + (((sin_[(i + 1) & 1023] - v) * (a & 63)) >> 6); }  // 16384 is one

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t i = 0; i < 2048; i++) glow[i] = (uint16_t)(4096 * 88 / (88 + i) * 320 / (320 + i));  // sixteen to an LED. Half gone four LEDs away, and faster further off
  for (int32_t i = 0; i < 128; i++) { const int32_t v = 65536 + i * i * 64; int32_t r = 256; while (r * r < v) r++; level[i] = (uint16_t)(65536 / r); }  // how much nearer a steep curve is than it looks, by its slope in thirty-seconds
  for (int32_t i = 0; i < 32; i++) seed[i] = (uint16_t)(esp_random() >> 16);
  for (int32_t i = 0; i < MOST; i++) run[i] = (uint32_t)seed[17 + i] << 8;
  ms = 0, acc = 0, lit_ = -1, hush = 9999, taps = 0, first = true, over = false;
}
void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&crossK, &curvesK, &bendK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 0 || i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], s = d / 6;
    k_[i] = first ? w : k_[i] + (s ? s : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000;
  acc -= d * 1000, ms += (uint32_t)d;
  const int32_t near = apart(k_[0]);
  for (int32_t i = 0; i < MOST; i++) run[i] += (uint32_t)(d * (RUN[i] + (((RUN[0] - RUN[i]) * near) >> 8) + ((sine(((int32_t)run[0] >> 8) - ((int32_t)run[i] >> 8)) * near) >> 9)));  // each at its own pace, but the less they cross the harder the first one pulls the rest into step
  if (hush < 1800) { hush += d; if (hush >= 1800) hush = 9999, over = !over; }  // it is off the panel, and what it turned over stays so
  else if (input.btnPressed[0]) hush = 0, taps++;
}

static void light() {
  const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 96) * 4, 0, 256);
  int32_t ink[36], left = 65536;
  for (int32_t i = 0; i < 36; i++) ink[i] = (LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8;
  for (int32_t i = 0; i < 1024; i++, left -= (left * 7) >> 11) {  // the more light there already is, the less one more lamp adds
    const int32_t q = ((65536 - left) * 5) >> 6, n = q >> 10 < 4 ? q >> 10 : 4, j = n * 3, h = q - (n << 10);
    uint32_t a = 0, b = 0;
    for (int32_t z = 2; z >= 0; z--) a = (a << 10) | (uint32_t)((ink[j + z] * (1024 - h) + ink[j + 3 + z] * h) >> 10), b = (b << 10) | (uint32_t)((ink[18 + j + z] * (1024 - h) + ink[21 + j + z] * h) >> 10);
    one_[i] = a, two_[i] = b;
  }
}
static int32_t lay() {  // where the curves are now
  const int32_t cross = k_[0], near = apart(cross), meet = most_(0, cross * 2 - 256), many = 512 + (k_[1] >> 1) + most_(0, k_[1] - 512), n = (many + 255) >> 8;
  const int32_t bend = k_[2] < 0 ? 256 + k_[2] : 256 + ((k_[2] * 460) >> 8), base = (int32_t)seed[0] + turn(460);
  for (int32_t i = 0; i < n; i++) {
    const int32_t spread = i * 25033 - ((i * 25033 + 16384) & ~32767), lean = (sine(turn(LEAN[i]) + (int32_t)seed[1 + i]) * 2400) >> 14;  // a golden turn on from the last, and leaning a little
    const int32_t way = base + spread + lean - (((spread + lean) * ((near * near) >> 8)) >> 8), c = sine(way + 16384), q = sine(way), reach = 5200 + ((mag(q) * 5600) >> 14);
    const int32_t slid = (sine(turn(SLIDE[i]) + (int32_t)seed[9 + i]) * reach) >> 14, rank = ((many - 256 - i * 512) * 12800) / many + (slid >> 2);
    int32_t o = slid + (((rank - slid) * near) >> 8) - ((slid * meet * 15) >> 12);
    if (i == n - 1) o -= ((((n << 8) - many) * ((n << 8) - many)) * 5) >> 3;  // the last one waits outside, and all of the panel is on its lit side
    const int32_t own = 1500 + (((int32_t)seed[17 + i] * 1700) >> 16), often = 400 + (((int32_t)seed[24 + i] * 260) >> 16);
    cs[i] = c, sn[i] = q;
    sway[i] = ((own + (((2300 - own) * near) >> 8)) * bend) >> 8, beat[i] = often + (((500 - often) * near) >> 8), hour[i] = (int32_t)run[i] >> 8;
    at[i] = o - ((((sway[i] * sine(hour[i])) >> 14) * meet) >> 8);
    const int32_t lead = (sine(turn(1650) + (i * 16777216) / many) + 16384) >> 1;  // the lead goes round
    power[i] = ((116 + ((((lead * lead) >> 14) * 420) >> 14)) * (420 - ((many * 26) >> 8))) >> 8;  // and the more there are the less each one gives
  }
  if (hush < 1800) {  // the one a tap sends across
    const int32_t way = (int32_t)seed[8] + taps * 25033, t = (hush * 256) / 1800;
    cs[n] = sine(way + 16384), sn[n] = sine(way), at[n] = (t - 128) * 220, sway[n] = (2300 * bend) >> 8, beat[n] = 480, hour[n] = (int32_t)run[7] >> 8, power[n] = ease(clip(least(t, 256 - t) * 6, 0, 256)) + (ease(clip(least(t, 256 - t) * 6, 0, 256)) >> 1);
    return n + 1;
  }
  return n;
}

static void rows(int32_t n, int32_t y) {  // how far off each curve is along one row, 4096 to an LED, at every fourth LED, and what light it sends there
  const int32_t yy = y * 2 - 127;
  for (int32_t i = 0; i < n; i++) {
    const int32_t c = cs[i], q = sn[i], b = beat[i], w = sway[i], h = hour[i], o = at[i] * 16, sb = (w * b) >> 8, pw = power[i];
    for (int32_t j = 0; j < COLS; j++) {
      const int32_t xx = j * STEP * 2 - 63, a = ((((yy * c - xx * q) >> 8) * b) >> 7) + h, steep = ((mag(sb * sin_[((a >> 6) + 256) & 1023]) >> 14) * 25) >> 13;
      const int32_t v = ((((xx * c + yy * q) >> 3) - o - ((w * sine(a)) >> 10)) * (int32_t)level[least(127, steep)]) >> 8;
      next_[j][i] = v, soon[j][i] = (glow[least(2047, mag(v) >> 8)] * pw) >> 8;
    }
  }
}

static inline void ink(int32_t x, int32_t y, int32_t g, int32_t h, int32_t lit, int32_t dark) {  // in the dark a little of the other light comes through
  const uint32_t c = one_[least(1023, (g * lit + h * dark) >> 12)] + two_[least(1023, (h * lit + g * dark) >> 12)], R = c & 1023, G = (c >> 10) & 1023, B = c >> 20;
  PFCanvas::setPixel(x, y, (uint8_t)(R > 255 ? 255 : R), (uint8_t)(G > 255 ? 255 : G), (uint8_t)(B > 255 ? 255 : B));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit_) lit_ = k_[3], light();
  const int32_t n = lay();
  rows(n, 0);
  for (int32_t top = 0; top < H_; top += STEP) {
    for (int32_t j = 0; j < COLS; j++) for (int32_t i = 0; i < n; i++) knot[j][i] = next_[j][i], shine[j][i] = soon[j][i];
    rows(n, top + STEP);
    for (int32_t j = 0; j < COLS - 1; j++) {  // a square of four LEDs by four
      const int32_t *V = knot[j], *W = knot[j + 1], *T = next_[j], *U = next_[j + 1], *sl = shine[j], *sr = shine[j + 1], *tl = soon[j], *tr = soon[j + 1];
      int32_t turned = over ? -4096 : 4096, a[2] = {0, 0}, ar[2] = {0, 0}, ad[2] = {0, 0}, ax[2] = {0, 0}, m = 0, d[MOST], go[MOST], down[MOST], tilt[MOST], pw[MOST], odd[MOST];
      for (int32_t i = 0; i < n; i++) {
        const int32_t v = V[i], w = W[i], t = T[i], u = U[i];
        if ((v > 12288 && w > 12288 && t > 12288 && u > 12288) || (v < -12288 && w < -12288 && t < -12288 && u < -12288)) {  // three LEDs off or more, so it is all one side, and its light is as good as straight
          const int32_t l = sl[i], r = sr[i] - l, z = i & 1;
          if (v < 0) turned = -turned;
          a[z] += l, ar[z] += r, ad[z] += tl[i] - l, ax[z] += tr[i] - tl[i] - r;
        } else odd[m] = i & 1, pw[m] = power[i], d[m] = v * 4, go[m] = w - v, down[m] = t - v, tilt[m++] = (u - t - w + v) >> 2;
      }
      const int32_t day = turned > 0 ? 256 : 0, night = turned > 0 ? 0 : 84;
      for (int32_t y = 0; y < STEP; y++) {
        const int32_t up = (ar[1] * 4 + ax[1] * y) >> 2, vp = (ar[0] * 4 + ax[0] * y) >> 2;
        int32_t p = a[1] * 4 + ad[1] * y, q = a[0] * 4 + ad[0] * y;
        for (int32_t x = 0; x < STEP; x++, p += up, q += vp) {
          if (!m) { ink(j * STEP + x, top + y, p >> 2, q >> 2, day, night); continue; }  // no curve in this square, so it is lit or dark all over
          int32_t side = turned, lamp[2] = {q >> 2, p >> 2};
          for (int32_t i = 0; i < m; i++) {
            const int32_t v = (d[i] + go[i] * x) >> 2, e = v < 0 ? -v : v;
            if (e < 2800) side = (side * (v * 4096 / 2800)) >> 12;
            else if (v < 0) side = -side;
            lamp[odd[i]] += (glow[least(2047, e >> 8)] * pw[i]) >> 8;
          }
          const int32_t lit = (side + 4096) >> 5;
          ink(j * STEP + x, top + y, lamp[1], lamp[0], lit, ((256 - lit) * 84) >> 8);
        }
        for (int32_t i = 0; i < m; i++) d[i] += down[i], go[i] += tilt[i];
      }
    }
  }
  PFCanvas::present();
}
}  // namespace TwoColourable
