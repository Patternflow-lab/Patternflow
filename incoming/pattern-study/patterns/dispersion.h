// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dispersion
// Author:  patternflow-lab
// Lineage: original, pattern round 749; the spreading of a free quantum particle let go from a point (E. H. Kennard, 1927, from memory), with its phase made uneven round the circle
// Twin:    incoming/pattern-study/patterns/dispersion.js (the JavaScript is the source of truth)
//
// The device's copy of Dispersion, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. 10 to 11 ms a frame on the board. The direction and the strength of each wave are worked out
// for every other LED of every other line, 2,145 places, and the LEDs between take the halfway of
// their neighbours. An LED that only the newest wave reaches is one table look-up and one multiply.
//
// Only the knobs are floats, and libm is never called. The tables take 19 KB,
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
const char* const KNOB_LABELS[4] = {"Close", "Point", "Twist", "Light"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667, LIFE = 250, HOLD = 120;  // a tick is in microseconds, 60 a second; the ticks from one wave to the next, and the ticks before a tap can let go of one more
constexpr int32_t LIGHT[5][9] = {  // the bright curves, the dark ones, and what is under both
  {240, 120, 14, 60, 20, 170, 40, 14, 20},
  {215, 200, 185, 225, 8, 24, 24, 14, 20},
  {40, 200, 200, 8, 36, 205, 4, 18, 44},
  {60, 80, 240, 170, 14, 90, 14, 10, 60},
  {190, 190, 185, 92, 94, 104, 22, 22, 24},
};
constexpr int32_t EDGE = 1000, REACH = 1100, RIM = 297;  // how much room the new one takes up, how far out the last one starts to be seen, and how fast, 256 over the 220 it takes
constexpr int32_t TURN = 67108863, N_ = FRAME_W / 2 + 1;  // and how many of a line are worked out

float closeK = 0.0f, pointK = 2.0f, twistK = 0.0f, lightK = 0.06f;  // where the Lab opens them

struct Wave {
  int32_t x, y, age, way, from, full;  // where it was let go, in sixteenths of an LED, and when
  int32_t lean, one, one0, three, three0, all, wind;  // its shape: how it lies, the two uneven parts and where they start, a part that is even, and its own winding
  int32_t kd, end, cu, much, tw, turn;  // worked out for each frame
};
static Wave wave[3];  // the first is the newest, the next is the one it is let go in, and the last is one a tap has cut short
static int16_t curve[3][257];  // how far each turns forward or back, round the circle
static int16_t sin_[1025], arc[258], bell[1024], show[1024], near_[1026], away[1024], curl[1026];
static int32_t node[2][6][N_];  // the direction and the strength of each of the three
static uint32_t tint[3][257];  // the light, for so much of each of the three, ten bits to a colour
static int32_t k_[4], want[4];
static int32_t acc = 0, lit = -1, still = 0, other = 0, turn_ = 0;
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
static int32_t push(int32_t d) { return d > EDGE ? root(16777216 - EDGE * 16384 / d * 1024) : 0; }  // what was in the middle has gone out to here, so from here look in by this much, out of 4096
static inline int32_t open(int32_t d) { return clip(((d - REACH) * RIM) >> 8, 0, 256); }
static int32_t left(int32_t i) { return i == 0 ? wave[0].full : i == 1 ? (wave[1].full * (256 - wave[0].age * wave[0].age * 64 / (LIFE * LIFE))) >> 8 : wave[2].full * (still > 60 ? still - 60 : 0) / (HOLD - 60); }  // how much there is of each, out of 256

static void ready(int32_t n) {  // how far it has spread, and its shape
  Wave& w = wave[n];
  const int32_t k = 36 + ((k_[0] * (896 - k_[0]) * 176) >> 17), fine = 1300 + ((k_[1] * 29) >> 3), S = 899380 / fine * 3860 / fine;
  const int32_t part = w.age >= LIFE ? 16384 : w.age * 16384 / LIFE, far = ((sine((((part * (65536 - part)) >> 14) / 3) << 10) * 1500) >> 14) + w.age * 2;  // it bursts, and then it only drifts
  const int32_t U = 77 + far * 3860 / fine, N = S * S + U * U;
  w.kd = (int32_t)(4194304ull * (uint32_t)S / (uint32_t)N), w.end = 1073741823 / w.kd, w.cu = (int32_t)(5340353ull * (uint32_t)U / (uint32_t)N), w.much = 140000 * S / root(N), w.turn = (turn_ - w.from) >> 10, w.tw = ((w.wind * (256 - mag(k_[2]))) >> 8) + k_[2] * 35;
  const int32_t two = 3300 - k * 10, some = 256 - (k >> 2), one = (w.one * some) >> 8, three = (w.three * some) >> 8, all = w.all + k * 12;
  const auto at = [](int32_t a) { return (int32_t)sin_[((a + 16384) >> 6) & 1023]; };
  for (int32_t i = 0; i <= 256; i++) { const int32_t a = i << 8, c = ((two * at(a * 2) + one * at(a + w.one0) + three * at(a * 3 + w.three0)) >> 14) + all; curve[n][i] = (int16_t)(w.way ? c : -c); }  // the next one is always let go the other way about
}
static inline int32_t out(const Wave& w, int32_t q) { return q > w.end ? 65535 : (q * w.kd) >> 14; }  // how far out that is, 256 where it has fallen to a third
static inline int32_t phase(const Wave& w, const int16_t* c, int32_t x, int32_t y, int32_t q, int32_t d) {  // which way it points here, 65536 to a turn
  const int32_t p = mag(x), r = mag(y), hi = p > r ? p : r, t = hi ? (p > r ? r : p) * 65536 / hi : 0, i = t >> 8;
  int32_t a = arc[i] + (((arc[i + 1] - arc[i]) * (t & 255)) >> 8);
  if (r > p) a = 16384 - a;
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  const int32_t j = d >> 2, g = j < 1024 ? curl[j] + (((curl[j + 1] - curl[j]) * (d & 3)) >> 2) : 3072;
  a = (a - w.lean - ((w.tw * g) >> 10)) & 65535;
  const int32_t m = a >> 8, v = c[m] + (((c[m + 1] - c[m]) * (a & 255)) >> 8);
  return (((q * w.cu) >> 15) * v) >> 6;
}

static void release(int32_t x, int32_t y, int32_t age) {  // the next one, let go here
  const uint32_t a = esp_random(), b = esp_random();
  const int32_t was = left(1);
  wave[2] = wave[1], wave[2].full = was, wave[1] = wave[0], other ^= 1;
  Wave& w = wave[0];
  w.x = x, w.y = y, w.age = age, w.way = wave[1].way ^ 1, w.from = turn_, w.full = 256;
  w.lean = (int32_t)(a & 65535), w.one = (int32_t)((a >> 16) & 255) * 12, w.one0 = (int32_t)(a >> 24) << 8, w.three = (int32_t)(b & 255) * 5, w.three0 = (int32_t)((b >> 8) & 255) << 8, w.all = ((int32_t)((b >> 16) & 255) - 128) * 6, w.wind = ((int32_t)(b >> 24) - 128) * 36 + (b >> 31 ? 1500 : -1500);
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : d > 0 ? 1 : 0; }
  if (still > 0) still--;
  turn_ = (turn_ - 125000) & TURN;
  for (int32_t i = 0; i < 3; i++) wave[i].age++, wave[i].lean = (wave[i].lean + 7) & 65535;
  if (wave[0].age >= LIFE || (tapped && !still)) {
    int32_t X = 0, Y = 0, most = -99999;
    ready(0);
    const Wave& w = wave[0];
    for (int32_t i = 0; i < 12; i++) {  // of twelve places, the one that will be brightest in a second. In the lower half and then in the upper
      const uint32_t r = esp_random();
      const int32_t y = 192 + (int32_t)((r >> 16) % 500), x = (int32_t)((r >> 8) % 513) - 256, v = other ? y : -y, dx = x - w.x, dy = v - w.y, q = (dx * dx + dy * dy) >> 4, d = out(w, q);
      const int32_t h = d < 3072 ? sin_[((phase(w, curve[0], dx, dy, q, d) + w.turn + 9384) >> 6) & 1023] : -99998;
      if (h > most) most = h, X = x, Y = v;
    }
    release(X, Y, 0), still = HOLD, tapped = false;
  }
}

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[1024 - i] = (int16_t)-v; }
  for (int32_t i = 0, a = 0; i <= 256; i++) { while (sine(a << 10) * 256 < cosine(a << 10) * i) a++; arc[i] = arc[i + 1] = (int16_t)a; }
  for (int32_t i = 0; i < 1024; i++) bell[i] = (int16_t)fall(i * 4 + 2), show[i] = (int16_t)root(i * i * 1024 / (i * i + 2300) * 16384), away[i] = (int16_t)push(i * 128 + 64);
  for (int32_t i = 0; i <= 1024; i++) { const int32_t r = root(i * 16384); near_[i] = (int16_t)push(i * 4), curl[i] = (int16_t)(r > 3072 ? 3072 : r); }  // how far out in units of its own size, 1024 to one, and no further than three
  acc = still = other = turn_ = 0, lit = -1, first = true, tapped = false;
  for (int32_t i = 0; i < 3; i++) wave[i] = {};
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&closeK, &pointK, &twistK, &lightK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 2 ? -1.0f : 0.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) { for (int32_t i = 0; i < 4; i++) k_[i] = want[i]; first = false, release(-90, 170, 230), release(96, -224, 34); }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline void spot(int32_t i, int32_t x, int32_t v, int32_t room, int32_t some, int32_t small, const int32_t* has, const int32_t (*mid)[3], int32_t* const* to, int32_t n) {  // the direction and the strength of each wave here, from this one on
  for (; i < some; i++) {
    const Wave w = wave[i];
    const int32_t dx = x - w.x, dy = v - w.y, q = (dx * dx + dy * dy) >> 4, d = out(w, q);
    int32_t g = 0;
    if (d < 4096) { const int32_t u = (((w.much * bell[d >> 2]) >> 12) * has[i]) >> 13; g = (show[u > 1023 ? 1023 : u] * room) >> 8; }  // the strong ones are held to 4096
    to[i * 2][n] = d < 3072 ? phase(w, curve[i], dx, dy, q, d) : 0, to[i * 2 + 1][n] = g;
    if (i + 1 >= some) return;
    const int32_t t = (d * small) >> 10, j = t >> 2, f = t < 4096 ? near_[j] + (((near_[j + 1] - near_[j]) * (t & 3)) >> 2) : away[t >> 7];
    if (!f && mid) {  // all of it was in the middle of this one
      for (int32_t m = i + 1; m < some; m++) to[m * 2][n] = mid[i][m], to[m * 2 + 1][n] = 0;
      return;
    }
    room = (room * open(d)) >> 8, x = w.x + ((dx * f) >> 12), v = w.y + ((dy * f) >> 12);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (lit != k_[3]) {  // the light has been turned
    lit = k_[3];
    uint32_t ink[9];
    const int32_t l = k_[3] >> 6 > 3 ? 3 : k_[3] >> 6, f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
    for (int32_t i = 0; i < 9; i++) ink[i] = (uint32_t)((LIGHT[l][i] * (256 - f) + LIGHT[l + 1][i] * f) >> 8);
    const auto top = [&](uint32_t v, int32_t n) { return v > 255 - ink[n] ? 255 - ink[n] : v; };  // so the two together never pass 255
    const auto pack = [](uint32_t r, uint32_t g, uint32_t b) { return r | (g << 10) | (b << 20); };
    for (uint32_t i = 0; i <= 256; i++) {
      const uint32_t w = (i * 410) >> 8, z = w > 140 ? w - 140 : 0, d = (i * i) >> 8;  // the bright curves are white in the middle
      tint[0][i] = pack(top((i * ink[0] + z * 252) >> 8, 6), top((i * ink[1] + z * 248) >> 8, 7), top((i * ink[2] + z * 244) >> 8, 8));
      tint[1][i] = pack((i * ink[3]) >> 8, (i * ink[4]) >> 8, (i * ink[5]) >> 8), tint[2][i] = pack((d * ink[6]) >> 8, (d * ink[7]) >> 8, (d * ink[8]) >> 8);
    }
  }
  const int32_t some = left(2) ? 3 : 2, small = 1024000 / (920 - ((k_[1] > 512 ? k_[1] - 512 : 0) * 340 >> 9));  // the smallest points push less
  const int32_t has[3] = {256, left(1), left(2)};
  for (int32_t i = 0; i < some; i++) ready(i);
  int32_t mid[2][3], line[6][W_ + 1];
  for (int32_t i = 0; i + 1 < some; i++) {  // what the older ones are in the middle of a newer one
    int32_t a[6], *to[6] = {a, a + 1, a + 2, a + 3, a + 4, a + 5};
    spot(i + 1, wave[i].x, wave[i].y, 0, some, small, has, nullptr, to, 0);
    for (int32_t m = i + 1; m < some; m++) mid[i][m] = a[m * 2];
  }
  const auto nodes = [&](int32_t y, int32_t (*row)[N_], const int32_t (*was)[N_]) {  // every other LED of every other line. The ones between are halfway
    int32_t* const to[6] = {row[0], row[1], row[2], row[3], row[4], row[5]};
    for (int32_t n = 0; n < N_; n++) spot(0, n * 32 - 504, y * 16 - 1016, 256, some, small, has, mid, to, n);
    for (int32_t i = 0; i < some * 2; i += 2) {  // curves too fine for the LEDs go dark before they break into dots
      const int32_t *p = row[i], *b = was[i];
      int32_t* const g = row[i + 1];
      int32_t near = p[1];
      for (int32_t n = 0; n < N_; near = p[n++]) { const int32_t f = (52000 - mag(p[n] - near) - mag(p[n] - b[n])) >> 6; if (f < 256) g[n] = f > 0 ? (g[n] * f) >> 8 : 0; }
    }
  };
  const int32_t t0 = wave[0].turn + 16384, t1 = wave[1].turn + 16384, t2 = wave[2].turn + 16384;
  nodes(0, node[0], node[0]);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t odd = y & 1, on = (y >> 1) & 1;
    if (!odd) nodes(y + 2, node[on ^ 1], node[on]);
    for (int32_t i = 0; i < some * 2; i++) {
      const int32_t *a = node[on][i], *b = node[on ^ 1][i];
      int32_t* const to = line[i];
      int32_t was = odd ? (a[0] + b[0]) >> 1 : a[0];
      for (int32_t n = 1; n < N_; n++) { const int32_t v = odd ? (a[n] + b[n]) >> 1 : a[n]; to[n * 2 - 2] = was, to[n * 2 - 1] = (was + v) >> 1, was = v; }
    }
    for (int32_t x = 0; x < W_; x++) {
      const int32_t g = line[1][x], h = line[3][x];
      int32_t one = (g * sin_[((line[0][x] + t0) >> 6) & 1023]) >> 14, all = (g * g) >> 16;  // how much of it is here, and how much of that points one way
      if (h) one += (h * sin_[((line[2][x] + t1) >> 6) & 1023]) >> 14, all += (h * h) >> 16;
      if (some > 2) { const int32_t m = line[5][x]; one += (m * sin_[((line[4][x] + t2) >> 6) & 1023]) >> 14, all += (m * m) >> 16; }
      const int32_t part = (one * one) >> 16;
      const uint32_t c = tint[2][all > 256 ? 256 : all] + tint[one > 0 ? 0 : 1][part > 256 ? 256 : part];
      PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 10), (uint8_t)(c >> 20));
    }
  }
  PFCanvas::present();
}
}  // namespace Dispersion
