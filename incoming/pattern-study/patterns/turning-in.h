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
// Cost. A slice of the form is worked out for every other row, 28 points
// round the front of it: a point is two sines for each kind of lobe there is,
// its place, the slope of the surface there, one divide, a look-up for the
// length of the slope and one for each lamp. The row between two slices lies
// halfway. Along a row the stretches that go from right to left face the eye,
// and those are filled in half LEDs with a depth test and three adds; both
// lights travel in one word. An LED is then two halves added up, a multiply
// for each light and a look-up for each. Nothing here is a float but the
// knobs, and nothing is allocated after setup().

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
constexpr int32_t STEPS = 28, FROM = -6900, STRIDE = 1739;  // how many points of a slice are looked at, the angle of the first and the angle between, 65536ths of a turn: the front and a little round either side
constexpr uint32_t MOON[5] = {0x000000, 0x0c1013, 0x2e3a42, 0x84a0aa, 0xcee2e6};  // what a level of the one light looks like
constexpr uint32_t WINE[5] = {0x000000, 0x190c10, 0x3e1821, 0x743646, 0xa4626f};  // and of the other
constexpr uint32_t GO[5] = {1690000, 1270000, 950000, 1390000, 2700000};          // the slow angles; the last is the turning
constexpr int32_t SOFT = 52432;  // 1048576 over how far in from the outline the light comes up, 256ths of the width

float carveK = 0.0f, wringK = 2.0f, waistK = 0.0f, lampsK = 0.06f;  // where the Lab opens them

static uint32_t *PALE = nullptr, *DEEP = nullptr, both_[SUB];
static int16_t SIN[1025], UNIT[1024], LIFT[1025], CA[STEPS], SA[STEPS];
static int32_t PART[1024], k_[4], want[4], deep_[SUB], acc, way = 256, to = 256;
static uint32_t ph[5];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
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

struct Slice {  // the points round one slice: where they are and how much of each light they have
  int32_t x[STEPS], z[STEPS];
  uint32_t mn[STEPS];
};
static Slice slices[2];
static int32_t p0, p1, p2, p3, p4, e2, e3, e7, even, loose, full, swell, lx, lz, rx, rz;  // what a frame is made with

static void slice(Slice& o, int32_t y) {
  const int32_t v = y - 64, a0 = y * 490 + p0, a1 = y * 940 - p1, a3 = y * 420 + p3;
  const int32_t w = full + (((sin14(a0) * 3 + sin14(a1)) * (swell >> 4)) >> 12), dw = (((cos14(a0) * 3 * 193 + cos14(a1) * 369) >> 12) * swell) >> 14;  // half the width of the slice, and how fast it grows, Q12
  const int32_t cx = 8192 + ((sin14(y * 260 - p2) * 3) >> 6), tw = (((v * even + ((sin14(a3) * loose) >> 8)) * way) >> 8) + p4, dt = (((even + (((cos14(a3) >> 7) * loose * 5) >> 8)) * way >> 8) * 101) >> 8;
  const int32_t two = e2, three = e3, seven = e7, klx = lx, klz = lz, krx = rx, krz = rz;
  for (int32_t i = 0, A = FROM + tw; i < STEPS; i++, A += STRIDE) {
    const int32_t ca = CA[i], sa = SA[i];
    int32_t g = 4096, ga = 0;
    if (two) g += (near14(A * 2 + 16384) * two) >> 14, ga -= (near14(A * 2) * two) >> 13;
    if (three) g += (near14(A * 3 + 16384) * three) >> 14, ga -= (near14(A * 3) * three * 3) >> 14;
    if (seven) g += (near14(A * 7 + 16384) * seven) >> 14, ga -= (near14(A * 7) * seven * 7) >> 14;
    const int32_t r = (w * g) >> 12, a = ga * 4096 / g, b = ((dw * g) >> 12) + ((((w * ga) >> 8) * dt) >> 12);  // how the surface leans round the slice and up the form, Q12
    const int32_t nx = ca + ((a * sa) >> 12), nz = sa - ((a * ca) >> 12), one = UNIT[imin(1023, (a * a + b * b) >> 18)];
    o.x[i] = (cx + ((r * ca) >> 12)) >> 4, o.z[i] = (r * sa) >> 12;  // across, 8ths of a fine column
    const int32_t m = LIFT[clip((((nx * klx + nz * klz + b * 1100) >> 12) * one) >> 14, 0, 1024)];
    const int32_t n = LIFT[clip((((nx * krx + nz * krz - b * 700) >> 12) * one) >> 14, 0, 1024)] + ((imax(0, nz) * one) >> 17);
    o.mn[i] = (uint32_t)(m * 524288 + n * 8 + 32 * 65537);  // both lights in one word, 8ths of a level, and four levels up so that a slope rounded down never goes under nothing
  }
}

void draw() {
  if (!DEEP) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 16), p3 = (int32_t)(ph[3] >> 16), p4 = (int32_t)(ph[4] >> 16);
  const int32_t few = imax(0, -k_[0]), many = imax(0, k_[0]), hard = k_[1] - 512, less = 256 - ((many * 150) >> 8), side = k_[3], drift = sin14(p1 + 9000) >> 12;  // many flutes are wrung less
  e2 = few * 6, e3 = ((256 - few - many) * 980) >> 8, e7 = (many * 440) >> 8;  // how deep two, three and seven lobes are cut, Q12
  even = ((400 + (hard < 0 ? (hard * 340) >> 8 : (hard * 240) >> 9)) * less) >> 8, loose = ((70 + (hard < 0 ? (hard * 40) >> 8 : (hard * 20) >> 9)) * less) >> 8;  // how far a slice is turned from the next, the same all the way up, and more in one place than another
  full = 3968 - ((k_[2] * (k_[2] > 0 ? 320 : 1400)) >> 8) - ((few * 500) >> 8), swell = k_[2] < 0 ? 1500 + ((k_[2] * 1300) >> 8) : 1500 + ((k_[2] * 1500) >> 8);  // the width halfway and how far it goes from there, 256ths of an LED
  const int32_t la = 1500 + ((side * (side > 0 ? 9500 : 2000)) >> 8), lb = 32200 + ((side * (side > 0 ? 2000 : 9500)) >> 8);  // where the two lamps stand: one comes round to the front and the other stays at its side
  const int32_t near1 = 4096 - ((imax(0, sin14(la)) * 600) >> 14) - imax(0, -side) * 5, near2 = 4096 - ((imax(0, sin14(lb)) * 1200) >> 14) - imax(0, side) * 5;  // the one in front is turned down, or it lights the form flat, and so is the one that stays
  lx = (cos14(la) * near1) >> 14, lz = (sin14(la) * near1) >> 14, rx = (cos14(lb) * near2) >> 14, rz = (sin14(lb) * near2) >> 14;
  Slice *was = &slices[0], *is = &slices[1];
  slice(*is, 0);
  for (int32_t y = 0; y < H_; y++) {
    if (y & 1) {  // every other slice is worked out, and the one between lies halfway
      Slice* const t = was;
      was = is, is = t;
      slice(*is, y + 1);
    }
    const int32_t up = y - 64 + drift, fall = clip(400 - ((up * up * 56) >> 9), 0, 256);  // it goes into the dark before the panel ends
    if (fall < 8) continue;
    const Slice &a = y & 1 ? *was : *is, &b = *is;
    int32_t ox = 0, oz = 0, lo = SUB, hi = -1, left = SUB * 16, right = 0;
    uint32_t om = 0;
    for (int32_t i = 0; i < STEPS; i++) {
      const int32_t x = a.x[i] + b.x[i], z = a.z[i] + b.z[i];
      const uint32_t m = a.mn[i] + b.mn[i];
      if (x < ox) {  // going round from right to left the surface faces the eye, and going back it is turned away and hidden; where something is there already the nearer stays
        left = imin(left, x), right = imax(right, ox);
        const int32_t c0 = imax(0, (x + 15) >> 4), c1 = imin(SUB, (ox + 15) >> 4) - 1;
        if (c1 >= c0) {
          const int32_t part = PART[imin(1023, ox - x)], d = ox - c1 * 16;
          const int32_t zs = ((z - oz) * part) >> 4, ms = (((int32_t)(m >> 16) - (int32_t)(om >> 16)) * part) >> 12, ns = (((int32_t)(m & 65535) - (int32_t)(om & 65535)) * part) >> 12;  // to the next column
          const uint32_t both = (uint32_t)ms * 65536u + (uint32_t)ns;
          int32_t zc = oz * 256 + ((zs * d) >> 4), c = c1;
          uint32_t mc = om + (uint32_t)((ms * d) >> 4) * 65536u + (uint32_t)((ns * d) >> 4);
          for (int32_t e = hi + 1; e < c0 && hi >= 0; e++) both_[e] = 0, deep_[e] = -1000000000;
          for (; c >= c0 && c > hi; c--, zc += zs, mc += both) deep_[c] = zc, both_[c] = mc;
          for (; c >= c0 && c >= lo; c--, zc += zs, mc += both)
            if (zc > deep_[c]) deep_[c] = zc, both_[c] = mc;
          for (; c >= c0; c--, zc += zs, mc += both) deep_[c] = zc, both_[c] = mc;
          lo = imin(lo, c0), hi = imax(hi, c1);
        }
      }
      ox = x, oz = z, om = m;
    }
    if (hi < lo) continue;
    if (lo & 1) both_[lo - 1] = both_[lo];
    if (!(hi & 1)) both_[hi + 1] = both_[hi];
    const int32_t soft = SOFT / imax(16, right - left);  // 4096ths for each 16th of a fine column
    for (int32_t x = lo >> 1; x <= hi >> 1; x++) {
      const int32_t q = x * FINE, c = x * 32 + 16, rim = (imin(c - left, right - c) * soft) >> 4;
      const int32_t edge = rim >= 256 ? fall : rim <= 0 ? 0 : (((rim * (512 - rim)) >> 8) * fall) >> 8;
      const uint32_t sum = both_[q] + both_[q + 1];
      const int32_t m = ((int32_t)(sum >> 16) * edge) >> 13, n = ((int32_t)(sum & 65535) * edge) >> 13;
      if (m + n < 90) continue;  // under what the panel shows
      if (m + n < 640) {         // two colours that low never add up to more than a channel holds
        const uint32_t u = PALE[m] + DEEP[n];
        PFCanvas::setPixel(x, y, (uint8_t)(u >> 16), (uint8_t)(u >> 8), (uint8_t)u);
      } else {
        const uint32_t u = PALE[imin(1023, m)], v = DEEP[imin(1023, n)];
        PFCanvas::setPixel(x, y, (uint8_t)imin(255, (int32_t)((u >> 16) + (v >> 16))), (uint8_t)imin(255, (int32_t)(((u >> 8) & 255) + ((v >> 8) & 255))), (uint8_t)imin(255, (int32_t)((u & 255) + (v & 255))));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace TurningIn
