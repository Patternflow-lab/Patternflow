// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Near Field
// Author:  patternflow-lab
// Lineage: original, pattern round 755; the self images of a grating (Henry Fox Talbot, 1836, and Lord Rayleigh's sum for them, 1881, both from memory), for a grating that can run two ways, on a screen that is not square to the light
// Twin:    incoming/pattern-study/patterns/near-field.js (the JavaScript is the source of truth)
//
// The device's copy of Near Field, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The sum over the overtones is done once for a slit of one width, into a
// table of every distance by every place in a square. The light through a hole
// is one number across times one number down, so an LED looks the table up
// twice. The table is kept at four sharpnesses, for squares that shrink with
// the distance, and only an LED between two of them looks at both. Where an LED
// is, how far off and how sharp are worked out every eight LEDs, with the one
// divide, and run straight between. A ring is worked out only in the eights it
// is on. Turning Hole works one of the four tables out again each frame.
//
// Only the knobs are floats, and libm is never called. The tables take 17 KB,
// the colours 2 KB and the sines 2 KB, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NearField {
const char* NAME = "Near Field";
const char* const KNOB_LABELS[4] = {"Lean", "Hole", "Cross", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, Q_ = 128, ROW_ = 34;  // the table's steps over a quarter of the way to the next image, its row, half a square and a bit
constexpr int32_t FINE[4] = {5, 8, 12, 17};  // how many overtones of the grating are kept. A square of a few LEDs can hold only a few
constexpr int32_t WIDE[5] = {3300, 4600, 6400, 9200, 13500};  // the hole as a share of the square, 65536 is all of it
constexpr uint8_t INK[5][12] = {  // from the first glow to the light of an image
  {0, 52, 80, 0, 164, 180, 255, 178, 88, 255, 246, 225},
  {10, 14, 90, 70, 40, 230, 255, 110, 90, 255, 240, 200},
  {44, 0, 40, 160, 0, 80, 255, 130, 40, 255, 245, 205},
  {0, 26, 80, 0, 110, 210, 70, 235, 225, 245, 255, 240},
  {30, 32, 40, 110, 120, 140, 215, 225, 235, 255, 255, 255},
};
constexpr int32_t LOW_[4] = {-256, 0, 0, 0}, HIGH_[4] = {256, 1024, 256, 256};

float leanK = 0.0f, holeK = 2.0f, crossK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint8_t field[4][(Q_ + 2) * ROW_];
static uint32_t tint[512];
static int16_t sin_[1024];
static int32_t k_[4], have[4];
static uint32_t ms = 0, seed = 1;
static int32_t acc = 0, lit = -1, far_ = 0, ring = 0, cx = 0, cy = 0;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 30; b; b >>= 2) {
    if (v >= r + b) v -= r + b, r = (r >> 1) + b;
    else r >>= 1;
  }
  return r;
}
static inline int32_t turn(uint32_t rate) { return (int32_t)((ms * rate) >> 8); }  // 65536 is a turn. It comes round without a seam
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023, v = sin_[i]; return v + (((sin_[(i + 1) & 1023] - v) * (a & 63)) >> 6); }
static int32_t next(uint32_t n) { seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5; return (int32_t)((seed >> 8) % n); }

void setup() {
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  memset(field, 0, sizeof field);
  for (int i = 0; i < 4; i++) have[i] = -1;
  acc = 0, lit = -1, far_ = ring = cx = cy = 0, first = true;
  seed = esp_random();
  if (!seed) seed = 1;
  ms = (uint32_t)next(1000000);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&leanK, &holeK, &crossK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000;
  acc -= d * 1000, ms += (uint32_t)d;
  if (ring) {
    ring += d;
    if (ring > 2300) ring = 0, far_ = (far_ + 32768) & 65535;  // it has left the panel, and all of the screen is half a length on
  } else if (input.btnPressed[0]) ring = 1, cx = next(64), cy = 24 + next(80);
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
  int32_t ink[12], e = 65536;
  for (int32_t i = 0; i < 12; i++) ink[i] = (INK[l][i] * (256 - f) + INK[l + 1][i] * f) >> 8;
  for (int32_t i = 0; i < 512; i++, e -= (e * (256 + i)) >> 16) {
    const int32_t q = least(1023, (65536 - e) >> 6), j = q >> 8, g = q & 255;
    uint32_t c = 0;
    for (int32_t z = 2; z >= 0; z--) c = (c << 8) | (uint32_t)(((j ? ink[j * 3 - 3 + z] : 0) * (256 - g) + ink[j * 3 + z] * g) >> 8);
    tint[i] = c;
  }
}

static void wave(int32_t m, int32_t hole) {  // how high the light swings, for each distance and each place in a square, along one of the two ways
  uint8_t* const T = field[m];
  const int32_t N = FINE[m], up = 1048576 / root(hole);  // however wide the hole, as much light gets through
  int32_t c[18];
  c[0] = hole >> 2;
  for (int32_t n = 1; n <= N; n++) c[n] = (sine((hole * n) >> 1) * 10430 / (n * 16384) * sine(16384 - 16384 * n / (N + 1))) >> 14;
  for (int32_t x = 0; x <= 32; x++) {
    int32_t v[18];
    for (int32_t n = 1; n <= N; n++) v[n] = (c[n] * sin_[(n * x * 16 + 256) & 1023]) >> 12;
    for (int32_t z = 0; z <= Q_; z++) {
      int32_t a = c[0] << 2, b = 0;
      for (int32_t n = 1; n <= N; n++) { const int32_t p = n * n * z * 2; a += (v[n] * sin_[(p + 256) & 1023]) >> 14, b -= (v[n] * sin_[p & 1023]) >> 14; }
      a >>= 2, b >>= 2;
      T[z * ROW_ + x] = (uint8_t)least(255, (((root(a * a + b * b) * up) >> 20) * (256 - ((z * 3) >> 2))) >> 8);  // brightest where an image stands, and deeper blue the further it is from one
    }
  }
}

static inline int32_t get(const uint8_t* t, int32_t a, int32_t zf) {
  t += a >> 10;
  const uint32_t l = t[0] | (uint32_t)t[ROW_] << 16, r = t[1] | (uint32_t)t[ROW_ + 1] << 16, p = (l << 7) + (r - l) * (uint32_t)((a & 1023) >> 3);  // two rows of the table in one word, and one multiply for both
  return ((int32_t)(p & 65535) * (128 - zf) + (int32_t)(p >> 16) * zf) >> 14;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (k_[3] != lit) lit = k_[3], light();
  const int32_t h = least(3, k_[1] >> 8), hole = WIDE[h] + (((WIDE[h + 1] - WIDE[h]) * (k_[1] - h * 256)) >> 8);
  for (int32_t m = 0; m < 4; m++) if (have[m] != hole) {  // one of the four a frame, while the knob turns
    const int32_t was = have[m];
    have[m] = hole, wave(m, hole);
    if (was >= 0) break;
  }
  // Which way the screen leans, and the slits, which turn with it and stay askew of the lean. Square across it they would throw no fans, and straight along it the dark closes to an eye
  const int32_t b = turn(280) + ((sine(turn(940)) * 1300) >> 14), a = 10200 + ((sine(turn(610)) * 1500) >> 14) - b, c = sine(a + 16384), n = sine(a), wy = sine(b + 16384), wx = sine(b);
  const int32_t lean = 136 + ((k_[0] * (k_[0] < 0 ? 90 : 130)) >> 8), swell = 270, whole = 240 - ((k_[2] * 140) >> 8), away = far_ + ((sine(turn(760)) * 4200) >> 14), slide = turn(300), bow = turn(520);
  // A tap: a ring that leaves half a length behind it
  const int32_t t = ring, R = (t * 22) >> 8, side = 36 * R + 300, per = 8388608 / side;  // the ring's middle, and how far to either side of it, in squares of an LED
  const int32_t mix = 256 - whole, keep = whole << 6;
  int32_t u1 = 0, v1 = 0, d1 = 0, m1 = 0;
  const auto here = [&](int32_t x, int32_t Y) {  // where in its square a place is, along the two ways, how far the light has come there, and which of the tables suits
    const int32_t X = 2 * x - 63, w = (X * wx + Y * wy) >> 7, p = 4096 + ((w * swell) >> 12), r = (26843136 / p) >> 2;  // a square is 40 LEDs where p is 4096
    u1 = ((((X * c + Y * n) >> 6) * r) >> 9) + slide, v1 = (((Y * c - X * n) >> 6) * r) >> 9;
    d1 = away + ((w * lean) >> 8) + ((sine(bow + X * 230 + Y * 160) * 2600) >> 14), m1 = ((p * 85) >> 8) - 355;
  };
  const auto blend = [](int32_t m) { return clip((clip(m, 0, 767) & 255) * 4 - 384, 0, 256); };  // most of the way from one table to the next is all the one or all the other
  for (int32_t y = 0; y < H_; y++) {
    const int32_t Y = 2 * y - 127, dy = y - cy;
    here(0, Y);
    for (int32_t e = 8; e <= W_; e += 8) {  // worked out every eight LEDs, and a straight line from one to the next
      int32_t u = u1, v = v1, d = d1, m = m1;
      here(e, Y);
      const int32_t us = (u1 - u) >> 3, vs = (v1 - v) >> 3, ds = (d1 - d) >> 3, ms_ = (m1 - m) >> 3;
      // Eight LEDs the ring is not on are all inside it or all outside
      bool on = false;
      if (t) {
        const int32_t a = e - 8 - cx, b = a + 7, q = R * R - dy * dy, close = a > 0 ? a : b < 0 ? b : 0, off = a + b > 0 ? b : a;
        on = q - close * close > -side && q - off * off < side;
        if (!on && q - close * close >= side) d += 32768;
      }
      // Eight that want one table and no other look at that one
      const int32_t last = m + 7 * ms_, o = clip(m, 0, 767) >> 8, g0 = blend(m);
      const bool one = o == clip(last, 0, 767) >> 8 && g0 == blend(last) && !(g0 & 255);
      const uint8_t* const T1 = field[o + (g0 >> 8)];
      // The two kinds of eight are the same loop twice, so that the plain one, nearly all of them, asks nothing an LED
      const auto eight = [&](const auto plain) {
        for (int32_t x = e - 8; x < e; x++, u += us, v += vs, d += ds, m += ms_) {
          int32_t z = d, dim = 256;
          if (!plain() && on) { const int32_t dx = x - cx, f = ((clip(R * R - dx * dx - dy * dy, -side, side) * per + 32768) >> 16) + 128; z += (f * f * (768 - 2 * f)) >> 9, dim -= (f * (256 - f) * 5) >> 9; }
          // The far half of the way to the next image is the near half over again, half a square across, and a quarter of it is enough to keep
          const int32_t back = -((z >> 14) & 1), half = ((z >> 15) ^ back) << 15;
          z = ((z & 16383) ^ back) - back + (back & 16384);
          const int32_t A = abs((int16_t)(u ^ half)), B = abs((int16_t)(v ^ half)), zf = z & 127, at = (z >> 7) * ROW_;
          int32_t i, j;
          if (plain() || one) {
            i = get(T1 + at, A, zf), j = get(T1 + at, B, zf);
          } else {
            const int32_t g = blend(m);
            const uint8_t *const T = field[clip(m, 0, 767) >> 8] + at, *const N = T + sizeof field[0];
            i = (get(T, A, zf) * (256 - g) + get(N, A, zf) * g) >> 8, j = (get(T, B, zf) * (256 - g) + get(N, B, zf) * g) >> 8;
          }
          const int32_t l = (i * (j * mix + keep)) >> 8;  // along a slit the light goes through as it came
          const uint32_t q = tint[least(511, (plain() ? l << 8 : l * dim) >> 13)];
          PFCanvas::setPixel(x, y, (uint8_t)q, (uint8_t)(q >> 8), (uint8_t)(q >> 16));
        }
      };
      if (one && !on) eight([] { return true; });
      else eight([] { return false; });
    }
  }
  PFCanvas::present();
}
}  // namespace NearField
