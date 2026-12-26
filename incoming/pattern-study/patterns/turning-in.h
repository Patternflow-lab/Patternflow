// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Turning In
// Author:  patternflow-lab
// Lineage: original, pattern round 718; a solid given slice by slice, each slice a circle with lobes, wrung about its axis, lit by the slope of its surface, with the nearer part of a slice hiding the farther
// Twin:    incoming/pattern-study/patterns/turning-in.js (the JavaScript is the source of truth)
//
// The device's copy of Turning In, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A row of the panel is one slice of the form. It gets six sines for
// its width, its lean and how far it is wrung, and then 64 points round the
// front of it: a point is two sines for each kind of lobe there is, its place,
// the slope of the surface there, one divide and two look-ups for the length
// of the slope and one for each lamp. Between two points the row is filled in
// quarters of an LED with a depth test, about five quarters to a point. An
// LED is then four quarters added up and a look-up for each of the two
// lights. Nothing here is a float but the knobs, and nothing is allocated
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

namespace TurningIn {
const char* NAME = "Turning In";
const char* const KNOB_LABELS[4] = {"Carve", "Wring", "Waist", "Lamps"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t FINE = 2, SUB = W_ * FINE;                 // a row is cut this fine to find what hides what
constexpr int32_t STEPS = 36, FROM = -7680, STRIDE = 1365;  // how many points of a slice are looked at, the angle of the first and the angle between, 65536ths of a turn: the front and a little round either side
constexpr uint32_t MOON[5] = {0x000000, 0x0f1012, 0x383a42, 0x9e9ea6, 0xf8f3ea};  // what a level of the one light looks like
constexpr uint32_t WINE[5] = {0x000000, 0x190c10, 0x3e1821, 0x743646, 0xac707e};  // and of the other
constexpr uint32_t GO[5] = {2300000, 1730000, 1310000, 1910000, 2520000};         // the slow angles; the last is the turning
constexpr int32_t SOFT = 3277;  // 65536 over how far in from the outline the light comes up, 256ths of the width

float carveK = 0.0f, wringK = 2.0f, waistK = 0.0f, lampsK = 0.06f;  // where the Lab opens them

static uint32_t *PALE = nullptr, *DEEP = nullptr;
static int16_t SIN[1025], UNIT[1024], LIFT[1025], CA[STEPS], SA[STEPS];
static int32_t PART[1024], k_[4], want[4], deep_[SUB], acc, way = 256, to = 256;
static int16_t pale_[SUB], wine_[SUB];
static uint32_t ph[5];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }  // t in 256ths
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t near14(int32_t a) { return SIN[(a >> 6) & 1023]; }  // the same to the nearest entry
static inline int32_t cos14(int32_t a) { return sin14(a + 16384); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static uint32_t* ramp(const uint32_t* S) {
  uint32_t* C = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  for (int32_t i = 0; C && i < 1024; i++) {
    const int32_t n = i >> 8, f = i & 255;
    C[i] = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t p = (S[n] >> b) & 255, q = (S[n + 1] >> b) & 255;
      C[i] = (C[i] << 8) | (uint32_t)(p + (((q - p) * f) >> 8));
    }
  }
  return C;
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 10; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}

void setup() {
  if (!DEEP) {
    PALE = ramp(MOON);
    if (PALE) DEEP = ramp(WINE);
    if (!DEEP) return;
  }
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < 1024; i++) UNIT[i] = (int16_t)(524288 / root(256 * (64 + i))), PART[i] = 65536 / imax(1, i);  // one over the length of a normal, by the square of its slope in 64ths, Q12
  for (int32_t i = 0; i <= 1024; i++) LIFT[i] = (int16_t)imin(1023, (i * root(i * 1024) + i * i) >> 11);                // how bright a face looks by how squarely the light meets it
  for (int32_t i = 0; i < STEPS; i++) CA[i] = (int16_t)(cos14(FROM + i * STRIDE) >> 2), SA[i] = (int16_t)(sin14(FROM + i * STRIDE) >> 2);  // Q12
  for (int32_t c = 0; c < SUB; c++) deep_[c] = -1000000, pale_[c] = wine_[c] = 0;
  first = true, acc = 0, way = to = 256;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  way += clip(to - way, -4, 4);
  for (int32_t i = 0; i < 4; i++) ph[i] += GO[i];
  ph[4] += (uint32_t)((int32_t)(GO[4] >> 8) * way);
}

void update(float dt, const InputFrame& input) {
  if (!DEEP) return;
  static float* const knob[4] = {&carveK, &wringK, &waistK, &lampsK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false;
    const uint32_t seed = esp_random();
    for (uint32_t i = 0; i < 5; i++) ph[i] = hash(seed + i);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) to = -to;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

struct Slice {  // the points round one slice: where they are, how much of each light they have, and whether they face the eye
  int32_t x[STEPS], z[STEPS], m[STEPS], n[STEPS], up[STEPS];
};
static Slice slices[2];
static int32_t p0, p1, p2, p3, p4, e2, e3, e7, even, loose, full, swell, lx, lz, rx, rz;  // what a frame is made with

static void slice(Slice& o, int32_t y) {
  const int32_t v = y - 64, a0 = y * 490 + p0, a1 = y * 940 - p1, a3 = y * 210 + p3;
  const int32_t w = full + (((sin14(a0) * 3 + sin14(a1)) * (swell >> 4)) >> 12), dw = (((cos14(a0) * 3 * 193 + cos14(a1) * 369) >> 12) * swell) >> 14;  // half the width of the slice, and how fast it grows, Q12
  const int32_t cx = 8192 + ((sin14(y * 260 - p2) * 3) >> 6), tw = (((v * even + ((sin14(a3) * loose) >> 8)) * way) >> 8) + p4, dt = (((even + (((cos14(a3) >> 7) * loose * 5) >> 15)) * way >> 8) * 101) >> 8;
  const int32_t two = e2, three = e3, seven = e7, klx = lx, klz = lz, krx = rx, krz = rz;
  for (int32_t i = 0, A = FROM + tw; i < STEPS; i++, A += STRIDE) {
    const int32_t ca = CA[i], sa = SA[i];
    int32_t g = 4096, ga = 0;
    if (two) g += (near14(A * 2 + 16384) * two) >> 14, ga -= (near14(A * 2) * two) >> 13;
    if (three) g += (near14(A * 3 + 16384) * three) >> 14, ga -= (near14(A * 3) * three * 3) >> 14;
    if (seven) g += (near14(A * 7 + 16384) * seven) >> 14, ga -= (near14(A * 7) * seven * 7) >> 14;
    const int32_t r = (w * g) >> 12, a = ga * 4096 / g, b = ((dw * g) >> 12) + ((((w * ga) >> 8) * dt) >> 12);  // how the surface leans round the slice and up the form, Q12
    const int32_t nx = ca + ((a * sa) >> 12), nz = sa - ((a * ca) >> 12), one = UNIT[imin(1023, (a * a + b * b) >> 18)];
    o.x[i] = (cx + ((r * ca) >> 12)) >> 3, o.z[i] = (r * sa) >> 12, o.up[i] = nz;  // across, 16ths of a fine column, and towards the eye
    o.m[i] = LIFT[clip((((nx * klx + nz * klz + b * 1100) >> 12) * one) >> 14, 0, 1024)];
    o.n[i] = LIFT[clip((((nx * krx + nz * krz - b * 700) >> 12) * one) >> 14, 0, 1024)] + ((imax(0, nz) * one) >> 17);
  }
}

void draw() {
  if (!DEEP) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 16), p3 = (int32_t)(ph[3] >> 16), p4 = (int32_t)(ph[4] >> 16);
  const int32_t few = imax(0, -k_[0]), many = imax(0, k_[0]), hard = k_[1] - 512, la = 1500 + ((k_[3] * 11000) >> 8);
  e2 = few * 6, e3 = ((256 - few - many) * 980) >> 8, e7 = (many * 440) >> 8;  // how deep two, three and seven lobes are cut, Q12
  even = hard < 0 ? 130 + ((hard * 100) >> 8) : 130 + ((hard * 420) >> 9), loose = hard < 0 ? 512 + ((hard * 400) >> 8) : 512 + (hard >> 3);  // how far a slice is turned from the next, the same all the way up, and more in one place than another
  full = 3968 - ((imax(0, k_[2]) * 384) >> 8) - ((few * 500) >> 8), swell = k_[2] < 0 ? 2176 + ((k_[2] * 2000) >> 8) : 2176 + ((k_[2] * 760) >> 8);  // the width halfway and how far it goes from there, 256ths of an LED
  lx = cos14(la) >> 2, lz = sin14(la) >> 2, rx = cos14(la + 30700) >> 2, rz = sin14(la + 30700) >> 2;  // where the lamps stand
  const int32_t drift = sin14(p1 + 9000) >> 11;
  Slice *was = &slices[0], *is = &slices[1];
  slice(*is, 0);
  for (int32_t y = 0; y < H_; y++) {
    if (y & 1) {  // every other slice is worked out, and the one between lies halfway
      Slice* const t = was;
      was = is, is = t;
      slice(*is, y + 1);
    }
    const int32_t up = y - 64 + drift, fall = clip(330 - ((up * up * 38) >> 9), 0, 256);
    if (fall < 8) continue;
    const Slice &a = y & 1 ? *was : *is, &b = *is;
    int32_t ox = 0, oz = 0, om = 0, on = 0, lo = SUB, hi = -1;
    bool seen = false;
    for (int32_t i = 0; i < STEPS; i++) {
      const int32_t x = (a.x[i] + b.x[i]) >> 1, z = (a.z[i] + b.z[i]) >> 1, m = (a.m[i] + b.m[i]) >> 1, n = (a.n[i] + b.n[i]) >> 1;
      const bool now = a.up[i] + b.up[i] > 0;
      if (i && (now || seen) && x != ox) {
        const int32_t x0 = imin(ox, x), x1 = imax(ox, x), c0 = imax(0, (x0 + 15) >> 4), c1 = imin(SUB, (x1 + 15) >> 4), part = PART[imin(1023, x1 - x0)];
        const int32_t dz = z - oz, dm = m - om, dn = n - on;
        for (int32_t c = c0, at = (c0 * 16 - ox) * part, by = 16 * part; c < c1; c++, at += by) {
          const int32_t d = at >> 8, t = d < 0 ? -d : d, v = oz + ((dz * t) >> 8);
          if (v > deep_[c]) deep_[c] = v, pale_[c] = (int16_t)(om + ((dm * t) >> 8)), wine_[c] = (int16_t)(on + ((dn * t) >> 8));
        }
        lo = imin(lo, c0), hi = imax(hi, c1 - 1);
      }
      ox = x, oz = z, om = m, on = n, seen = now;
    }
    const int32_t soft = SOFT / imax(1, hi - lo + 1);  // 256ths for each fine column
    for (int32_t x = lo >> 1; x <= hi >> 1; x++) {
      const int32_t q = x * FINE, into = clip(imin(q + 1 - lo, hi - q) * soft, 0, 256), edge = (((into * (512 - into)) >> 8) * fall) >> 8;
      const int32_t m = ((pale_[q] + pale_[q + 1]) * edge) >> 9, n = ((wine_[q] + wine_[q + 1]) * edge) >> 9;
      if (m + n < 90) continue;  // under what the panel shows
      const uint32_t c = PALE[imin(1023, m)], d = DEEP[imin(1023, n)];
      PFCanvas::setPixel(x, y, (uint8_t)imin(255, (int32_t)((c >> 16) + (d >> 16))), (uint8_t)imin(255, (int32_t)(((c >> 8) & 255) + ((d >> 8) & 255))), (uint8_t)imin(255, (int32_t)((c & 255) + (d & 255))));
    }
    for (int32_t c = lo & ~1; c <= (hi | 1); c++) deep_[c] = -1000000, pale_[c] = wine_[c] = 0;
  }
  PFCanvas::present();
}
}  // namespace TurningIn
