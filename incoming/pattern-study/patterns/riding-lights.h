// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Riding Lights
// Author:  patternflow-lab
// Lineage: original, pattern round 704; trochoidal swells (Gerstner 1802, the lamps crowd together on a crest) under a lattice of points in true perspective
// Twin:    incoming/pattern-study/patterns/riding-lights.js (the JavaScript is the source of truth)
//
// The device's copy of Riding Lights, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A frame lifts some 400 lamps at the opening and
// 700 with every row out: for each, seven swells of two sine lookups and three
// multiplies, and two divides to put it on the panel. A lamp then covers 10 to
// 90 LEDs, each a square, a table and three multiplies. The 8192 LEDs are
// written once at the end. The panel's light is kept in 24 KB of statics so
// that it stays in fast memory. No libm, and nothing allocated at all.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace RidingLights {
const char* NAME = "Riding Lights";
const char* const KNOB_LABELS[4] = {"Swell", "Rows", "Heading", "Vantage"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t FAR_ROWS = 30;  // rows at most
constexpr int32_t SEAS = 7;       // swells at once, the last one across the others
constexpr int32_t CUT = 288;      // where a lamp's light ends
// a lamp's colour by how high it rides, deep in the trough to pale on the crest
static const uint32_t HUES[7] = {0x04304c, 0x064a68, 0x0c6a84, 0x2c9698, 0x94b890, 0xf0ba70, 0xffd494};

struct Swell {
  int32_t n, d, way, turns, rate, a, dx, dz, ax, az;
  uint32_t ph;
};

float swellK = 0.0f, rowsK = 2.0f, headingK = 0.0f, vantageK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];       // Q14, Bhaskara's rational sine
static int16_t FALL[CUT];       // e to the minus q, q in 64ths, Q8: how a lamp falls off with the square of the distance
static uint8_t TONE[256][3];
static uint8_t F[W * H][3];     // the light on the panel
static int32_t Z[FAR_ROWS + 1], STEP[FAR_ROWS + 1], WIDE[FAR_ROWS + 1], SHARP[FAR_ROWS + 1], REACH[FAR_ROWS + 1], DIM[FAR_ROWS + 1];
static Swell SEA[SEAS];
static uint32_t rs;
static int32_t rows, k1, k2, k3, k4, eye, level_, ring;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) { return SIN[(a >> 6) & 1023]; }
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 14; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}
// A new swell: it grows, goes by and dies down in 16 to 30 seconds, and the next comes from another side and is longer or
// shorter. Six are about at any time, each at another moment of its life. The seventh crosses them.
static void born(int32_t i) {
  Swell& w = SEA[i];
  const int32_t k = 84 + rnd(120);  // how many turns to a unit of the sea, in 1024ths
  w.n = 0;
  w.d = 16000000 + rnd(14000) * 1000;
  w.way = rnd(22000) - 11000 + (i == SEAS - 1 ? 16384 : 0);
  w.turns = k;
  w.rate = 150 + ((k * 495) >> 8);  // a longer one runs faster, and takes more time over it
  w.ph = (uint32_t)rnd(65536) << 16;
}

// where each row lies, how far apart its lamps are and how large and bright each is
static void laid() {
  const int32_t far = 16 * 256 + ((k2 * 5) >> 1), wide = 8 * 256 + ((k2 * 3) >> 1);  // rows, and lamps to a side, Q8
  rows = imin(FAR_ROWS, far >> 8);
  eye = 4650 + k4 * (k4 < 0 ? 8 : 16);
  level_ = 344 - k4 * 2 + (k4 < 0 ? k4 >> 1 : 0);  // the far edge, in sixteenths of an LED
  for (int32_t r = 0; r <= rows; r++) {
    const int32_t q = r * 262144 / far, z = 1800 + q * 4 + ((q * q) >> 10) * 12;
    Z[r] = z;
    STEP[r] = (2150 + ((z * 635) >> 10)) * 4096 / wide;
    WIDE[r] = imin(24, (z * 23 + 25600) / STEP[r]);  // no further out than the panel's edge
    const int32_t size = clip((3350000 - k2 * 2180) * (k4 < 0 ? 256 + (k4 >> 2) : 256) / (z * 256), 205, 860);  // Q8
    SHARP[r] = 268435456 / (size * size);
    REACH[r] = (size * 34) >> 8;
    DIM[r] = 120 + 330000 / (z + 1100);
  }
}

static void turned() {
  const int32_t n2 = clip(PFMath::ifloor(rowsK * 256.0f), 0, 1024), n4 = clip(PFMath::ifloor(vantageK * 256.0f), -256, 256);
  k1 = clip(PFMath::ifloor(swellK * 256.0f), -256, 256);
  k3 = clip(PFMath::ifloor(headingK * 256.0f), -256, 256);
  if (n2 == k2 && n4 == k4) return;
  k2 = n2;
  k4 = n4;
  laid();
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  uint32_t fall = 16777216u;
  for (int32_t i = 0; i < CUT; i++) {
    FALL[i] = (int16_t)((fall + 32768u) >> 16);
    fall = (uint32_t)(((uint64_t)fall * 64520u) >> 16);
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t s = (i * i * (765 - 2 * i)) >> 16, at = s * 6, k = imin(5, at >> 8), f = at - k * 256;  // eased at both ends
    for (int32_t c = 0; c < 3; c++) {
      const int32_t a = (HUES[k] >> (16 - 8 * c)) & 255, b = (HUES[k + 1] >> (16 - 8 * c)) & 255;
      TONE[i][c] = (uint8_t)(a + (((b - a) * f) >> 8));
    }
  }
  k2 = k4 = 9999;
  ring = -1;
  turned();
  rs = esp_random();
  if (!rs) rs = 1;
  for (int32_t i = 0; i < SEAS; i++) {
    born(i);
    SEA[i].n = (int32_t)(((int64_t)SEA[i].d * ((i * 42 + 40) & 255)) >> 8);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &swellK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rowsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &headingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &vantageK, -1.0f, 1.0f, 2.0f / 48.0f);
  turned();
  const int32_t us = clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  for (int32_t i = 0; i < SEAS; i++) {
    Swell& w = SEA[i];
    w.n += us;
    if (w.n >= w.d) born(i);
    w.ph += (uint32_t)us * (uint32_t)w.rate;
  }
  if (input.btnPressed[0]) ring = 0;
  if (ring >= 0) ring += us >> 3;  // two of the sea's lengths a second
  if (ring > 1500000) ring = -1;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  memset(F, 0, sizeof(F));
  // how high each swell stands, Q8, and which way it goes; the crossing one is hardly there until the knob brings it
  const int32_t amp = 236 + ((k1 * (k1 < 0 ? 196 : 24)) >> 8);
  for (int32_t i = 0; i < SEAS; i++) {
    Swell& w = SEA[i];
    const int32_t way = 3000 + k3 * (k3 < 0 ? 40 : 28) + w.way;
    w.a = (((amp * (i < SEAS - 1 ? 104 : 24 + (k1 > 0 ? (k1 * 84) >> 8 : 0))) >> 8) * sin16((int32_t)((int64_t)w.n * 32768 / w.d))) >> 14;
    w.dx = sin16(way);
    w.dz = sin16(way + 16384);
    w.ax = (w.a * w.dx) >> 9;
    w.az = (w.a * w.dz) >> 9;
  }
  const int32_t rung = ring >> 6, loud = ring < 0 ? 0 : clip(2400 - (rung >> 4), 0, 2400);  // the ring's distance and how high it lifts
  int32_t UP[50], LX[50], LZ[50], OFF[W];
  for (int32_t r = rows; r >= 0; r--) {
    const int32_t z0 = Z[r], step = STEP[r], sharp = SHARP[r], reach = REACH[r], dim = DIM[r], n = WIDE[r] * 2 + 2, left = (r & 1) - n;
    memset(UP, 0, n * sizeof(int32_t));
    memset(LX, 0, n * sizeof(int32_t));
    memset(LZ, 0, n * sizeof(int32_t));
    for (const Swell& w : SEA) {
      // the swell's angle at the row's first lamp and from one lamp to the next, in 64ths
      const int32_t by = (((step * w.dx) >> 14) * w.turns) >> 2, a = w.a, ax = w.ax, az = w.az;
      int32_t at = (int32_t)(w.ph >> 16) * 64 + ((((z0 * w.dz) >> 14) * w.turns) * 4) + ((by * left) >> 1);
      for (int32_t c = 0; c < n; c++, at += by) {
        UP[c] += SIN[(at >> 12) & 1023] * a;
        // on a crest the lamps draw together
        const int32_t lean = SIN[((at >> 12) + 256) & 1023];
        LX[c] += lean * ax;
        LZ[c] += lean * az;
      }
    }
    for (int32_t c = 0; c < n; c++) {
      const int32_t x0 = ((2 * c + left) * step) >> 5, x = x0 + (LX[c] >> 18), z = z0 + (LZ[c] >> 18);
      int32_t h = UP[c] >> 12;
      if (loud) {
        const int32_t off = root(x0 * x0 + z0 * z0) - rung, near = 800 - (off < 0 ? -off : off);
        if (near > 0) h += (((near * near) >> 10) * loud) >> 10;
      }
      const int32_t sx = 504 + x * 832 / z, sy = level_ + (eye - h) * 960 / z;
      const int32_t x1 = imax(0, (sx - reach + 15) >> 4), x2 = imin(W - 1, (sx + reach) >> 4), y1 = imax(0, (sy - reach + 15) >> 4), y2 = imin(H - 1, (sy + reach) >> 4);
      if (x1 > x2 || y1 > y2) continue;
      const int32_t t = clip(((h + 1000) * 30) >> 8, 0, 255), lit = imin(140, (dim * (150 + ((t * 3 * 36) >> 8))) >> 8);
      const int32_t cr = imin(255, (TONE[t][0] * lit) >> 7), cg = imin(255, (TONE[t][1] * lit) >> 7), cb = imin(255, (TONE[t][2] * lit) >> 7);
      for (int32_t i = x1; i <= x2; i++) OFF[i] = ((i * 16 - sx) * (i * 16 - sx) * sharp) >> 14;
      for (int32_t y = y1; y <= y2; y++) {
        const int32_t down = ((y * 16 - sy) * (y * 16 - sy) * sharp) >> 14;
        uint8_t* p = F[y * W + x1];
        for (int32_t i = x1; i <= x2; i++, p += 3) {
          const int32_t q = OFF[i] + down;
          if (q >= CUT) continue;
          // light over light, and never past full
          const int32_t e = FALL[q];
          p[0] += (uint8_t)(((255 - p[0]) * cr * e) >> 16);
          p[1] += (uint8_t)(((255 - p[1]) * cg * e) >> 16);
          p[2] += (uint8_t)(((255 - p[2]) * cb * e) >> 16);
        }
      }
    }
  }
  const uint8_t* p = F[0];
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p += 3)
      if (p[0] > 15 || p[1] > 15 || p[2] > 15) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}
}  // namespace RidingLights
