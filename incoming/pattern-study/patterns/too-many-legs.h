// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Too Many Legs
// Author:  patternflow-lab
// Lineage: original, pattern round 654, after the many-legged beasts of Ice Age caves and the reading of them as animation by firelight (Marc Azema and Florent Rivere, 2012)
// Twin:    incoming/pattern-study/patterns/too-many-legs.js (the JavaScript is the source of truth)
// Round:   654
//
// The device's copy of Too Many Legs, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. To be measured.

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace TooManyLegs {
const char* NAME = "Too Many Legs";
const char* const KNOB_LABELS[4] = {"Flame", "Beasts", "Folds", "Soot"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t MB = 10;       // most beasts
constexpr int32_t MS = 18;       // places on the wall: the beasts, then the hands
constexpr int32_t FULL = 512;    // a beast all drawn
constexpr int32_t NS = 14;       // most sparks
constexpr int32_t REACH = 1300;  // steps of distance from the flame
static const uint8_t COUNT[5] = {1, 2, 3, 6, 10};  // beasts, by Knob 2

float flameK = 0.0f, beastsK = 2.0f, foldsK = 0.0f, sootK = 0.06f;  // where the Lab opens them

// The beasts, in hundredths of their length, facing right, y down: every point there is, then the lines of
// charcoal (first point, how many, half its width in tenths), then each beast.
struct Line {
  int16_t at;
  uint8_t n, r;
};
struct Kind {
  int16_t at;         // the outline, from the root of the tail along the back to the head and under the belly
  uint8_t n;
  uint8_t line, lines;
  int8_t t[6];        // the root, middle and tip of the tail
  int8_t l[8];        // where the far and the near hind leg and the far and the near foreleg come out
  uint8_t len, th;    // how long a leg is, half its thickness in tenths
  int16_t sw;         // how far it swings, Q8
  uint8_t pale;       // how deep the belly is left pale
};
static const int8_t PT[530] = {
    12, 24, 22, 20, 36, 23, 50, 20, 60, 15, 69, 7, 77, 2, 84, 4, 90, 11, 95, 17, 94, 22, 88, 22, 82, 19, 78,
    24, 74, 33, 66, 42, 50, 46, 36, 44, 26, 41, 16, 37, 11, 30, 55, 16, 63, 9, 70, 3, 77, -1, 77, 3, 79, -4,
    85, 10, 86, 11, 8, 28, 16, 24, 28, 21, 40, 12, 52, 5, 63, 4, 73, 9, 82, 16, 90, 23, 95, 34, 93, 43, 86,
    46, 80, 55, 72, 52, 62, 50, 48, 46, 32, 43, 22, 42, 11, 40, 6, 34, 44, 10, 56, 5, 66, 6, 76, 14, 76, 26,
    79, 40, 80, 51, 82, 17, 89, 13, 91, 4, 86, 29, 87, 30, 7, 24, 18, 20, 36, 21, 52, 18, 66, 13, 77, 12,
    85, 13, 92, 19, 99, 28, 97, 33, 90, 31, 83, 30, 79, 37, 72, 44, 60, 45, 44, 43, 30, 43, 18, 41, 9, 37,
    5, 30, 85, 13, 95, 9, 99, 1, 97, -7, 82, 13, 87, 6, 86, -3, 81, -8, 89, 19, 90, 20, 79, 16, 75, 15, 12,
    30, 22, 27, 38, 28, 53, 26, 61, 20, 66, 12, 71, 8, 78, 9, 86, 15, 88, 19, 83, 21, 76, 20, 73, 27, 70,
    36, 60, 41, 44, 41, 30, 39, 18, 38, 11, 35, 72, 8, 63, -3, 60, -14, 66, -27, 61, -8, 52, -13, 49, -20,
    60, -16, 54, -24, 54, -30, 75, 8, 80, -5, 88, -14, 89, -27, 83, -9, 93, -8, 99, -13, 88, -16, 97, -19,
    101, -26, 79, 13, 80, 14, 8, 35, 13, 25, 25, 17, 40, 11, 53, 6, 61, 9, 67, 2, 75, -4, 84, 1, 88, 13, 90,
    28, 94, 42, 101, 50, 95, 54, 87, 45, 82, 33, 78, 42, 72, 54, 56, 56, 40, 56, 24, 55, 12, 50, 7, 43, 24,
    18, 38, 12, 52, 6, 64, 4, 74, -3, 83, 1, 84, 27, 97, 35, 108, 29, 107, 18, 80, 14, 81, 15, 20, 55, 19,
    61, 44, 56, 43, 63, 60, 55, 59, 62, 10, 28, 20, 23, 36, 25, 52, 22, 62, 16, 69, 8, 76, 5, 83, 8, 90, 15,
    91, 20, 86, 22, 81, 21, 83, 28, 77, 25, 73, 34, 66, 42, 50, 45, 34, 43, 20, 41, 11, 36, 76, 6, 71, -8,
    58, -17, 42, -14, 34, -4, 80, 7, 78, -8, 68, -20, 82, 13, 83, 14, 7, 30, 15, 22, 30, 19, 46, 17, 58, 10,
    67, 9, 74, 17, 83, 22, 92, 26, 99, 35, 98, 42, 90, 44, 80, 41, 74, 46, 66, 50, 50, 51, 34, 50, 20, 48,
    9, 42, 5, 36, 95, 30, 102, 20, 104, 4, 87, 24, 91, 17, 92, 10, 72, 14, 73, 6, 86, 32, 87, 33, 40, 18,
    42, 32, 39, 49, 9, 27, 20, 23, 36, 25, 50, 24, 61, 19, 69, 13, 77, 8, 86, 9, 92, 14, 97, 19, 96, 25, 88,
    28, 81, 28, 77, 34, 70, 41, 54, 43, 38, 41, 24, 41, 13, 38, 8, 33, 76, 9, 78, 5, 81, 8, 87, 14, 88, 15,
    90, 24, 96, 23};
static const Line LINE[36] = {
    {42, 4, 40}, {50, 2, 16}, {54, 2, 14}, {98, 4, 34}, {106, 3, 40}, {112, 3, 22}, {118, 2, 16}, {162, 4,
    20}, {170, 4, 18}, {178, 2, 14}, {182, 2, 24}, {224, 4, 17}, {232, 3, 14}, {238, 3, 14}, {244, 4, 17},
    {252, 3, 14}, {258, 3, 14}, {264, 2, 14}, {314, 3, 28}, {320, 3, 30}, {326, 4, 22}, {334, 2, 16}, {338,
    2, 20}, {342, 2, 20}, {346, 2, 20}, {390, 5, 24}, {400, 3, 20}, {406, 2, 14}, {450, 3, 30}, {456, 3,
    24}, {462, 2, 22}, {466, 2, 16}, {470, 3, 22}, {516, 3, 22}, {522, 2, 15}, {526, 2, 14}};
static const Kind BEAST[8] = {
    {0, 21, 0, 3, {12, 24, 4, 31, 1, 43}, {20, 34, 25, 36, 66, 37, 71, 35}, 33, 26, 256, 12},  // horse
    {58, 20, 3, 4, {8, 28, 1, 22, -2, 12}, {14, 37, 20, 39, 58, 45, 66, 46}, 26, 30, 200, 0},  // bison
    {122, 20, 7, 4, {7, 24, 1, 34, 0, 49}, {13, 34, 19, 37, 63, 39, 70, 38}, 31, 28, 230, 0},  // bull
    {186, 19, 11, 7, {12, 30, 8, 29, 6, 32}, {16, 34, 21, 36, 61, 36, 67, 34}, 36, 21, 256, 8},  // stag
    {268, 23, 18, 7, {8, 35, 3, 42, 3, 50}, {18, 48, 27, 50, 56, 50, 66, 50}, 21, 46, 130, 0},  // mammoth
    {350, 20, 25, 3, {10, 28, 6, 22, 4, 21}, {17, 35, 23, 37, 62, 38, 68, 36}, 30, 25, 230, 10},  // ibex
    {410, 20, 28, 5, {7, 30, 2, 36, 2, 44}, {15, 42, 22, 44, 58, 45, 66, 45}, 22, 38, 170, 0},  // rhinoceros
    {476, 20, 33, 3, {9, 27, -4, 29, -14, 18}, {16, 34, 22, 37, 62, 38, 69, 36}, 31, 29, 256, 8},  // lion
};
// The gallop: how the upper and the lower half of a hind leg and of a foreleg lean at each of eight
// moments, degrees forward of straight down
static const int8_t HIND[16] = {35, 5, 15, -15, -10, -35, -36, -60, -26, -98, 10, -84, 40, -50, 48, -8};
static const int8_t FORE[16] = {52, 42, 32, 22, 6, 0, -20, -25, -34, -66, -10, -108, 26, -88, 50, -28};
static const int8_t WAG[8] = {0, 3, 4, 3, 0, -3, -4, -3};  // the tip of the tail
// where the beasts go: the middle and the ground under them, how wide and how high they may be, LEDs, and
// which way they look
static const uint8_t PLACE[22][5] = {
    {31, 94, 74, 62, 0}, {33, 60, 62, 54, 0}, {31, 122, 62, 54, 1}, {31, 44, 58, 44, 1}, {33, 84, 58, 44,
    0}, {31, 125, 58, 44, 1}, {20, 25, 36, 26, 0}, {47, 43, 34, 26, 1}, {17, 64, 36, 27, 0}, {46, 84, 36,
    27, 0}, {17, 105, 34, 26, 1}, {44, 125, 38, 27, 1}, {14, 20, 28, 20, 0}, {48, 24, 28, 20, 1}, {18, 44,
    28, 20, 0}, {51, 49, 26, 20, 0}, {13, 69, 26, 20, 1}, {44, 74, 30, 21, 1}, {16, 94, 28, 20, 0}, {50, 99,
    26, 20, 0}, {14, 119, 28, 20, 1}, {46, 124, 30, 20, 0}};
static const uint8_t FROM[5] = {0, 1, 3, 6, 12};  // the first of them, by how many
// a hand: how each finger leans, how long, and where it comes out of the palm, LEDs Q8
static const int16_t FINGER[5][4] = {
    {-165, 1150, -560, 200}, {-48, 1500, -420, -560}, {-8, 1640, -110, -640},
    {34, 1500, 210, -590}, {82, 1180, 500, -430}};

enum { EMPTY = 0, WHOLE = 1, DRAWING = 2, FADING = 3 };

struct Cell {
  int8_t nx, ny;            // how the rock slopes, Q6
  uint8_t grain, stain;
  uint8_t own;              // whose LED it is, 0 for nobody's
  uint8_t wash, ink;        // earth and charcoal
  uint8_t leg, rim;         // which of the eight sets of legs cover it whole, and which half
  uint8_t when;             // at what moment of the drawing it is drawn
  uint8_t glow;             // a spark over it
  uint8_t pad;
};
struct Slope {
  int8_t ax, ay, fx, fy;    // of the bumps, and of the folds
};
struct Beast {
  int32_t st, k, x, y, s, f, earth, line, prog, seen, ph, cx, cy, a;
};
static uint8_t* mem = nullptr;
static Cell* CE;
static Slope* SL;
static uint32_t* ROCK;      // 8 kinds of rock by 256 steps of light, packed colours
static uint32_t* EARTH;     // 5 paints by 256
static uint32_t* PAINT;     // 7 paints by 256, for how much soot there is
static int32_t* NEAR;
static int32_t* SLOPE;
static int32_t* E1;
static int32_t* E2;
static uint16_t* LEGS;      // how dark every mix of the eight sets of legs is, for each beast
static int16_t SIN[1024];
static Beast B[MS];
static int32_t SPARK[NS][5];
static bool tablesBuilt = false;

static bool init = false, fresh = false;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, n = 0, want = 0, todo = MS;
static int32_t fx = 0, fy = 0, vx = 0, vy = 0, gx = 0, gy = 0, dwell = 0, at = 0;  // the flame, LEDs Q16, and where it is going
static int32_t dip = 0, flare = 0, nextDip = 0, nextNew = 0, lit = -999, bent = -999, sooty = -999, high = 0;
static uint32_t t = 0, rs = 1;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }

// Newton from above, down to the whole number under the root
static int32_t isqrt(uint32_t v) {
  if (!v) return 0;
  uint32_t r = 1u << ((33 - __builtin_clz(v)) >> 1);
  for (;;) {
    const uint32_t q = (r + v / r) >> 1;
    if (q >= r) return (int32_t)r;
    r = q;
  }
}
static inline int32_t hyp(int32_t a, int32_t b) { return isqrt((uint32_t)(a * a) + (uint32_t)(b * b)); }
static inline int32_t sn(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 256) & 1023]; }

static inline int32_t hash(int32_t a, int32_t b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return (int32_t)((h ^ (h >> 16)) & 255);
}
// smooth noise, 0..255; u and v in 256ths of a cell
static int32_t noise(int32_t u, int32_t v) {
  const int32_t i = u >> 8, j = v >> 8;
  int32_t f = u & 255, g = v & 255;
  f = (f * f * (768 - 2 * f)) >> 16;
  g = (g * g * (768 - 2 * g)) >> 16;
  const int32_t a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  const int32_t p = a * 256 + (b - a) * f, q = c * 256 + (d - c) * f;
  return (p * 256 + (q - p) * g) >> 16;
}
// the same of the time: how fast, and which
static inline int32_t waver(uint32_t f, int32_t v) { return noise((int32_t)(t * f), v); }

static int32_t rnd(uint32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs % m);
}

static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}

static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }

// colours by how much light falls on them
static void ramp(const uint8_t (*stops)[3], uint32_t* out) {
  for (int32_t i = 0; i < 256; i++) {
    const int32_t v = i * 6, j = imin(v / 255, 5), f = v - j * 255;
    uint32_t c = 0;
    for (int32_t h = 0; h < 3; h++) c = c << 8 | (uint32_t)(stops[j][h] + (stops[j + 1][h] - stops[j][h]) * f / 255);
    out[i] = c;
  }
}
// two kinds of rock, stained with iron and glazed with lime, and six between them
static const uint8_t IRON[7][3] = {{0, 0, 0}, {44, 16, 12}, {104, 44, 26}, {168, 82, 44}, {214, 128, 72}, {240, 172, 108}, {255, 208, 146}};
static const uint8_t LIME[7][3] = {{0, 0, 0}, {40, 22, 17}, {96, 60, 40}, {160, 108, 68}, {210, 156, 102}, {240, 196, 138}, {254, 224, 172}};
// red earth, yellow earth, brown, charcoal, and the dark red some are drawn in
static const uint8_t GROUND[5][7][3] = {
    {{0, 0, 0}, {46, 10, 6}, {112, 26, 14}, {178, 46, 24}, {220, 72, 38}, {244, 100, 56}, {255, 130, 80}},
    {{0, 0, 0}, {44, 18, 6}, {110, 52, 12}, {178, 94, 18}, {226, 136, 28}, {250, 172, 46}, {255, 200, 78}},
    {{0, 0, 0}, {30, 12, 8}, {72, 30, 20}, {116, 54, 34}, {154, 80, 52}, {182, 104, 72}, {206, 132, 96}},
    {{0, 0, 0}, {4, 2, 2}, {10, 5, 4}, {16, 8, 7}, {22, 12, 10}, {28, 16, 14}, {36, 22, 20}},
    {{0, 0, 0}, {28, 4, 4}, {66, 10, 8}, {104, 18, 12}, {134, 26, 16}, {156, 34, 20}, {174, 44, 26}},};

static void tables() {
  if (tablesBuilt) return;
  constexpr size_t A = N * sizeof(Cell), Z = N * sizeof(Slope);
  if (!mem) mem = (uint8_t*)PFMem::alloc(A + Z + (8 + 5 + 7) * 256 * 4 + 4 * REACH * 4 + MB * 256 * 2);
  if (!mem) return;
  uint8_t* p = mem;
  CE = (Cell*)p, p += A;
  SL = (Slope*)p, p += Z;
  ROCK = (uint32_t*)p, p += 8 * 256 * 4;
  EARTH = (uint32_t*)p, p += 5 * 256 * 4;
  PAINT = (uint32_t*)p, p += 7 * 256 * 4;
  NEAR = (int32_t*)p, p += REACH * 4;
  SLOPE = (int32_t*)p, p += REACH * 4;
  E1 = (int32_t*)p, p += REACH * 4;
  E2 = (int32_t*)p, p += REACH * 4;
  LEGS = (uint16_t*)p;
  memset(CE, 0, A);
  memset(LEGS, 0, MB * 256 * 2);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t h = a & 511, q = h * (512 - h), s = (int32_t)((int64_t)65536 * q / (327680 - q));
    SIN[a] = (int16_t)(a < 512 ? s : -s);
  }
  for (int32_t k = 0; k < 8; k++) {
    uint8_t S[7][3];
    for (int32_t i = 0; i < 7; i++)
      for (int32_t h = 0; h < 3; h++) S[i][h] = (uint8_t)(IRON[i][h] + (LIME[i][h] - IRON[i][h]) * k / 7);
    ramp(S, ROCK + k * 256);
  }
  for (int32_t k = 0; k < 5; k++) ramp(GROUND[k], EARTH + k * 256);
  tablesBuilt = true;
}

// ---- the rock ----

// how high it stands at a LED: its bumps, and apart from them its folds
static void lie(int32_t x, int32_t y, int32_t seed, int32_t& h, int32_t& g) {
  const int32_t u = x * 256, v = y * 256;
  h = noise(u / 21 + seed, v / 27) * 9 + noise(u / 10 + seed, v / 15 + 4000) * 2 + ((noise(u / 3, v / 5 + seed) * 5) >> 3);
  // folds hang down and wander: broad round ribs with a soft hollow between, some deep and some shallow
  const int32_t z = x * 74 + (noise(u / 26 + 9000, v / 38 + seed) - 128) * 4 + noise(u / 12, v / 56 + seed);
  const int32_t c = 16384 - ((sn(z) + 16384) >> 1), e = 16384 - ((((c * c) >> 14) * c) >> 14);
  g = (e * (26 + (noise(u / 19 + 700, v / 60 + seed) >> 2))) >> 10;
}
static void rock(int32_t seed) {
  // three rows of it at a time are enough for the slopes
  int32_t h[3][W], g[3][W];
  for (int32_t x = 0; x < W; x++) {
    lie(x, 0, seed, h[1][x], g[1][x]);
    h[0][x] = h[1][x];
    g[0][x] = g[1][x];
  }
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      if (y < H - 1) lie(x, y + 1, seed, h[2][x], g[2][x]);
      else h[2][x] = h[1][x], g[2][x] = g[1][x];
    }
    for (int32_t x = 0; x < W; x++) {
      Cell& c = CE[y * W + x];
      Slope& s = SL[y * W + x];
      const int32_t l = x ? x - 1 : x, r = x < W - 1 ? x + 1 : x, u = x * 256, v = y * 256;
      s.ax = (int8_t)clip((h[1][l] - h[1][r]) >> 3, -127, 127);
      s.ay = (int8_t)clip((h[0][x] - h[2][x]) >> 3, -127, 127);
      s.fx = (int8_t)clip((g[1][l] - g[1][r]) >> 3, -127, 127);
      s.fy = (int8_t)clip((g[0][x] - g[2][x]) >> 3, -127, 127);
      const int32_t n1 = noise(u / 2 + 300, v * 10 / 17), n2 = hash(x + 40, y + 90);
      c.grain = (uint8_t)clip(212 + ((n1 * 46) >> 8) + ((n2 * 16) >> 8), 0, 255);
      c.stain = (uint8_t)clip((noise(u / 17 + seed, v / 24 + 2000) * 11 + (n1 >> 1) - 640) >> 8, 0, 7);
    }
    memcpy(h[0], h[1], sizeof(h[0]));
    memcpy(h[1], h[2], sizeof(h[0]));
    memcpy(g[0], g[1], sizeof(g[0]));
    memcpy(g[1], g[2], sizeof(g[0]));
  }
}
static void bend() {
  const int32_t a = k3 < 0 ? 256 + ((k3 * 230) >> 8) : 256, b = k3 > 0 ? k3 : 0;
  for (int32_t p = 0; p < N; p++) {
    CE[p].nx = (int8_t)clip((SL[p].ax * a + SL[p].fx * b) >> 8, -127, 127);
    CE[p].ny = (int8_t)clip((SL[p].ay * a + SL[p].fy * b) >> 8, -127, 127);
  }
  bent = k3;
}

// ---- painting ----

static inline void bare(Cell& c) { c.own = c.wash = c.ink = c.leg = c.rim = c.when = 0; }
// A LED of the wall for this beast: its own or nobody's, or a hand's, which it goes over
static inline bool mine(Cell& c, int32_t id) {
  if (c.own == id) return true;
  if (c.own && c.own <= MB) return false;
  bare(c);
  c.own = (uint8_t)id;
  return true;
}

// A stroke from a to b, LEDs Q8, ra and rb half its width at either end: charcoal, put down at moment w,
// or with a bit, one of the eight sets of legs
static void stroke(int32_t id, int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t ra, int32_t rb, int32_t w, int32_t bit) {
  const int32_t r = imax(ra, rb) + 160, dx = bx - ax, dy = by - ay, l = imax((dx * dx + dy * dy) >> 8, 1);
  const int32_t x0 = clip((imin(ax, bx) - r) >> 8, 0, W), x1 = clip(((imax(ax, bx) + r) >> 8) + 1, 0, W);
  const int32_t y0 = clip((imin(ay, by) - r) >> 8, 0, H), y1 = clip(((imax(ay, by) + r) >> 8) + 1, 0, H);
  for (int32_t y = y0; y < y1; y++)
    for (int32_t x = x0; x < x1; x++) {
      const int32_t ex = x * 256 + 128 - ax, ey = y * 256 + 128 - ay, k = clip((ex * dx + ey * dy) / l, 0, 256);
      const int32_t qx = ex - ((dx * k) >> 8), qy = ey - ((dy * k) >> 8), c = ra + (((rb - ra) * k) >> 8) - hyp(qx, qy) + 128;
      if (c <= 40) continue;
      Cell& o = CE[y * W + x];
      if (bit && o.own == id && o.wash > 150) continue;
      if (!mine(o, id)) continue;
      if (bit) {
        if (c > 168) o.leg |= (uint8_t)bit;
        if (c > 72) o.rim |= (uint8_t)bit;
        if (!o.when) o.when = (uint8_t)w;
      } else {
        const int32_t v = (imin(c, 255) * (205 + (o.grain - 212))) >> 8;
        if (v > o.ink) {
          o.ink = (uint8_t)v;
          o.when = (uint8_t)w;
        }
      }
    }
}

// four points a side, through every point: Catmull and Rom's curve in 128ths
static const int16_t CR[4][4] = {{0, 128, 0, 0}, {-9, 111, 29, -3}, {-8, 72, 72, -8}, {-3, 29, 111, -9}};
static int32_t PX[128], PY[128];
// m points of the beast's own plane put on the wall and smoothed; how many
static int32_t curve(const Beast& b, const int8_t* a, int32_t m, bool closed) {
  int32_t QX[32], QY[32];
  for (int32_t j = 0; j < m; j++) {
    QX[j] = b.x + (b.f ? -a[j * 2] : a[j * 2]) * b.s;
    QY[j] = b.y + a[j * 2 + 1] * b.s;
  }
  int32_t o = 0;
  const int32_t e = closed ? m : m - 1;
  for (int32_t j = 0; j < e; j++) {
    const int32_t p = closed ? (j + m - 1) % m : imax(j - 1, 0), q = (j + 1) % m, r = closed ? (j + 2) % m : imin(j + 2, m - 1);
    for (int32_t k = 0; k < 4; k++, o++) {
      const int16_t* c = CR[k];
      PX[o] = (QX[p] * c[0] + QX[j] * c[1] + QX[q] * c[2] + QX[r] * c[3]) >> 7;
      PY[o] = (QY[p] * c[0] + QY[j] * c[1] + QY[q] * c[2] + QY[r] * c[3]) >> 7;
    }
  }
  if (!closed) {
    PX[o] = QX[m - 1];
    PY[o++] = QY[m - 1];
  }
  return o;
}

static void paint(int32_t i) {
  const Beast& b = B[i];
  const Kind& S = BEAST[b.k];
  const int32_t id = i + 1;
  // earth rubbed inside the outline
  int32_t m = curve(b, PT + S.at, S.n, true);
  int32_t lo = 1 << 20, hi = -lo;
  for (int32_t j = 0; j < m; j++) {
    lo = imin(lo, PY[j]);
    hi = imax(hi, PY[j]);
  }
  const int32_t yb = clip((hi >> 8) + 1, 0, H);
  for (int32_t y = clip(lo >> 8, 0, H); y < yb; y++) {
    int32_t ACC[W];
    memset(ACC, 0, sizeof(ACC));
    for (int32_t r = 0; r < 4; r++) {
      const int32_t Y = y * 256 + 32 + r * 64;
      int32_t CUT[16], c = 0;
      for (int32_t j = 0; j < m && c < 16; j++) {
        const int32_t q = j + 1 < m ? j + 1 : 0;
        if ((PY[j] <= Y) == (PY[q] <= Y)) continue;
        const int32_t X = PX[j] + (Y - PY[j]) * (PX[q] - PX[j]) / (PY[q] - PY[j]);
        int32_t k = c++;
        for (; k > 0 && CUT[k - 1] > X; k--) CUT[k] = CUT[k - 1];
        CUT[k] = X;
      }
      for (int32_t k = 0; k + 1 < c; k += 2) {
        const int32_t a = clip(CUT[k], 0, W * 256), z = clip(CUT[k + 1], 0, W * 256);
        for (int32_t x = a >> 8; x * 256 < z; x++) ACC[x] += imin(z, x * 256 + 256) - imax(a, x * 256);
      }
    }
    // paler down to the belly
    const int32_t v = (y * 256 + 128 - b.y) * 16 / b.s, pale = S.pale ? clip(256 - (v - (44 - S.pale) * 16) * 13 / S.pale, 70, 256) : 256;
    for (int32_t x = 0; x < W; x++) {
      Cell& o = CE[y * W + x];
      if (ACC[x] < 64 || !mine(o, id)) continue;
      const int32_t g = o.grain - 212;
      o.wash = (uint8_t)((((imin(ACC[x] >> 2, 255) * (186 + g)) >> 8) * pale) >> 8);
    }
  }
  // the line round it, from the tail over the back
  const int32_t wide = imax((b.s * 435) >> 8, 150);
  for (int32_t j = 0; j < m; j++) {
    const int32_t q = j + 1 < m ? j + 1 : 0;
    stroke(id, PX[j], PY[j], PX[q], PY[q], wide, wide, 1 + j * 110 / m, 0);
  }
  // horns, manes, eyes
  for (int32_t h = 0; h < S.lines; h++) {
    const Line& l = LINE[S.line + h];
    m = curve(b, PT + l.at, l.n, false);
    const int32_t r = imax(l.r * b.s / 10, 128);
    for (int32_t j = 0; j + 1 < m; j++) stroke(id, PX[j], PY[j], PX[j + 1], PY[j + 1], r, h < 2 && j + 6 > m ? (r * (m - j)) >> 3 : r, 112 + h * 6 + (j >> 1), 0);
  }
  // every leg at every moment of the gallop, and the tail
  const int32_t th = S.th * b.s / 10, up = (S.len * b.s) >> 1, down = (S.len * b.s * 9) >> 4, side = b.f ? -1 : 1;
  for (int32_t k = 0; k < 8; k++) {
    for (int32_t g = 0; g < 4; g++) {
      const bool front = g > 1;
      const int32_t z = ((front ? k + 5 : k) + (g & 1 ? 0 : front ? 7 : 1)) & 7;
      const int8_t* G = front ? FORE : HIND;
      const int32_t a = G[z * 2] * S.sw * 1024 / (360 * 256), c = G[z * 2 + 1] * S.sw * 1024 / (360 * 256);
      const int32_t hx = b.x + side * S.l[g * 2] * b.s, hy = b.y + S.l[g * 2 + 1] * b.s;
      const int32_t kx = hx + side * ((sn(a) * up) >> 14), ky = hy + ((cs(a) * up) >> 14);
      const int32_t ex = kx + side * ((sn(c) * down) >> 14), ey = ky + ((cs(c) * down) >> 14);
      const int32_t thin = imax((th * 5) >> 3, 140);
      stroke(id, hx, hy, kx, ky, (th * 13) >> 3, imax(th, 150), 150 + k * 6, 1 << k);
      stroke(id, kx, ky, ex, ey, imax(th, 150), thin, 154 + k * 6, 1 << k);
      stroke(id, ex, ey, ex + side * ((cs(c >> 1) * th * 5) >> 16), ey - ((sn(c >> 1) * th * 5) >> 16), thin, thin, 156 + k * 6, 1 << k);
    }
    const int8_t* T = S.t;
    const int32_t w = WAG[k] * b.s, r = imax(b.s, 128);
    const int32_t x0 = b.x + side * T[0] * b.s, y0 = b.y + T[1] * b.s, x1 = b.x + side * T[2] * b.s, y1 = b.y + T[3] * b.s - (w >> 1);
    stroke(id, x0, y0, x1, y1, r, r, 144, 1 << k);
    stroke(id, x1, y1, b.x + side * T[4] * b.s, b.y + T[5] * b.s - w, r, (r * 5) >> 2, 146, 1 << k);
  }
}

// A hand laid on the rock and earth blown round it
static void hand(int32_t i) {
  const Beast& b = B[i];
  const int32_t id = i + 1, c = cs(b.a), s = sn(b.a);
  int32_t F[5][5];
  for (int32_t j = 0; j < 5; j++) {
    const int16_t* f = FINGER[j];
    const int32_t x = b.f ? -f[2] : f[2], y = f[3], a = (b.f ? -f[0] : f[0]) + b.a;
    F[j][0] = b.cx + ((x * c - y * s) >> 14);
    F[j][1] = b.cy + ((x * s + y * c) >> 14);
    F[j][2] = (sn(a) * f[1]) >> 14;
    F[j][3] = -((cs(a) * f[1]) >> 14);
    F[j][4] = (f[1] * f[1]) >> 8;
  }
  const int32_t X = b.cx >> 8, Y = b.cy >> 8, yb = imin(Y + 14, H), xb = imin(X + 17, W);
  for (int32_t y = imax(Y - 17, 0); y < yb; y++)
    for (int32_t x = imax(X - 16, 0); x < xb; x++) {
      Cell& o = CE[y * W + x];
      if (o.own) continue;
      const int32_t px = x * 256 + 128, py = y * 256 + 128;
      int32_t d = hyp(px - b.cx, py - b.cy) - 700;
      for (int32_t j = 0; j < 5; j++) {
        const int32_t* f = F[j];
        const int32_t qx = px - f[0], qy = py - f[1], k = clip((qx * f[2] + qy * f[3]) / f[4], 0, 256);
        d = imin(d, hyp(qx - ((f[2] * k) >> 8), qy - ((f[3] * k) >> 8)) - 215);
      }
      const int32_t e = clip(256 - (d + iabs(d >> 3)) / 7 - ((o.grain - 212) << 1) + 40, 0, 256), v = (((e * e) >> 8) * clip(d + 110, 0, 256)) >> 8;
      if (v < 12) continue;
      o.own = (uint8_t)id;
      o.wash = (uint8_t)imin(v, 255);
      o.when = (uint8_t)clip(d >> 4, 1, 200);
    }
}

static void wipe(int32_t id) {
  for (int32_t p = 0; p < N; p++)
    if (CE[p].own == id) bare(CE[p]);
}

// Which beast goes in a place, and how big: as big as fits, and not one that is on the wall already
static void place(int32_t i) {
  Beast& b = B[i];
  const uint8_t* P = PLACE[FROM[want] + i];
  int32_t k = 0;
  for (int32_t j = 0; j < 9; j++) {
    k = rnd(8);
    bool dup = false;
    for (int32_t q = 0; q < n; q++) dup = dup || (q != i && B[q].st != EMPTY && B[q].k == k);
    if (!dup) break;
  }
  const Kind& S = BEAST[k];
  int32_t top = 99, right = 0;
  const int8_t* a = PT + S.at;
  for (int32_t j = 0; j < S.n; j++) {
    top = imin(top, a[j * 2 + 1]);
    right = imax(right, a[j * 2]);
  }
  for (int32_t h = 0; h < S.lines; h++) {
    const Line& l = LINE[S.line + h];
    a = PT + l.at;
    for (int32_t j = 0; j < l.n; j++) {
      top = imin(top, a[j * 2 + 1]);
      right = imax(right, a[j * 2]);
    }
  }
  const int32_t foot = S.l[3] + S.len, deep = foot - top;
  b.k = k;
  b.s = imin(P[2] * 256 / (right - 2), P[3] * 256 / deep);
  b.f = P[4];
  const int32_t half = ((right + 2) * b.s) >> 1;
  b.x = P[0] * 256 + rnd(512) - 256 + (b.f ? half : -half);
  b.y = P[1] * 256 + rnd(384) - 192 - foot * b.s;
  b.cx = P[0] * 256;
  b.cy = b.y + 36 * b.s;
  static const uint8_t WHICH[5] = {0, 1, 0, 2, 1};
  b.earth = WHICH[rnd(5)];
  b.line = rnd(5) ? 3 : 4;
  b.ph = rnd(65536);
  b.seen = 256;
}
// A hand goes where the wall is barest
static void lay(int32_t i) {
  Beast& b = B[i];
  int32_t best = 1 << 20;
  for (int32_t j = 0; j < 14; j++) {
    const int32_t x = 4 + rnd(56), y = 8 + rnd(114);
    int32_t c = 0;
    for (int32_t v = -10; v <= 8; v += 3)
      for (int32_t u = -9; u <= 9; u += 3) {
        const bool off = x + u < 0 || x + u >= W || y + v < 0 || y + v >= H;
        c += off ? 1 : CE[(y + v) * W + x + u].own ? 2 : 0;
      }
    if (c < best) {
      best = c;
      b.cx = x * 256;
      b.cy = y * 256;
    }
  }
  b.a = rnd(280) - 140;
  b.f = rnd(2);
  b.earth = rnd(4) ? 5 : 6;
  b.seen = 256;
}

// Paint what is still to be painted, one a call: the beasts first
static void next() {
  const int32_t i = todo++;
  Beast& b = B[i];
  if (i < n) {
    place(i);
    paint(i);
    b.st = fresh ? DRAWING : WHOLE;
    b.prog = fresh ? -i * 24 : FULL;
  } else if (i >= MB) {
    lay(i);
    hand(i);
    b.st = WHOLE;
    b.prog = 0;
  }
}
static void start() {
  n = COUNT[want];
  todo = 0;
  for (int32_t p = 0; p < N; p++) bare(CE[p]);
  for (int32_t i = 0; i < MS; i++) B[i].st = EMPTY;
}

// how many hands there is soot for, or for want of it earth
static int32_t hands() { return 1 + (k4 > 0 ? (k4 * 7) >> 8 : (-k4 * 2) >> 8); }

// The paints for how much soot there is: three earths to fill beasts in, two to draw them, and two to blow
// round hands
static void grind() {
  const int32_t more = k4 > 0 ? k4 : 0, less = k4 < 0 ? -k4 : 0;
  uint32_t* P = PAINT;
  for (int32_t l = 0; l < 256; l++) {
    const uint32_t soot = EARTH[768 + l], dark = EARTH[1024 + l];
    for (int32_t k = 0; k < 3; k++) P[k * 256 + l] = mix(EARTH[k * 256 + l], soot, (uint32_t)((more * 236) >> 8));
    P[768 + l] = mix(soot, dark, (uint32_t)less);
    P[1024 + l] = mix(dark, soot, (uint32_t)more);
    P[1280 + l] = mix(EARTH[l], soot, (uint32_t)more);
    P[1536 + l] = mix(EARTH[512 + l], soot, (uint32_t)more);
  }
  sooty = k4;
}

// ---- the flame ----

// It goes to a beast and stays with it a while
static void go(int32_t i) {
  const Beast& b = B[i];
  at = i;
  gx = clip(b.cx + rnd(7000) - 3500, 1600, 14700) * 256;
  gy = clip(b.cy + rnd(5000) - 1700, 1800, 31000) * 256;
  dwell = 100 + rnd(190);
}

// a spark: where it is and how it goes, LEDs Q8, and how long it has yet
static void strike(int32_t i) {
  int32_t* S = SPARK[i];
  if (S[4] > 0) return;
  S[0] = (fx >> 8) + rnd(2400) - 1200;
  S[1] = (fy >> 8) + rnd(1600) - 800;
  S[2] = rnd(60) - 30;
  S[3] = -50 - rnd(70);
  S[4] = 50 + rnd(90);
}

static void tick() {
  t++;
  if (todo < MS) next();
  // the flame moves off, and slows as it comes near
  vx += (gx - fx) / 1300 - vx / 18;
  vy += (gy - fy) / 1300 - vy / 18;
  fx += vx;
  fy += vy;
  if (--dwell <= 0) {
    int32_t i = rnd((uint32_t)n);
    if (i == at && n > 1) i = (i + 1) % n;
    go(i);
  }
  // it gutters now and then, and flares as it catches again
  if (--nextDip <= 0) {
    nextDip = 2600 + rnd(2600);
    dip = 90;
  }
  if (dip > 0 && --dip == 0) {
    flare = 256;
    for (int32_t i = 0; i < NS; i++) strike(i);
  } else if (flare > 0) flare -= 4;
  if (!rnd(50)) strike(rnd(NS));
  // sparks go up from it for as long as they are hot
  for (int32_t i = 0; i < NS; i++) {
    int32_t* S = SPARK[i];
    if (S[4] <= 0) continue;
    S[4]--;
    S[2] += ((noise((int32_t)(t * 9u) + i * 5 * 300, i * 5 * 700) - 128) >> 4) - (S[2] >> 5);
    S[0] += S[2];
    S[1] += S[3];
  }
  // the beasts run as fast as the light on them moves
  const int32_t v = clip(hyp(vx >> 4, vy >> 4), 0, 1500);
  for (int32_t i = 0; i < MS; i++) {
    Beast& b = B[i];
    if (b.st == EMPTY) continue;
    if (i >= MB) {
      // hands: as many as there is earth for
      b.prog = clip(b.prog + (i - MB < hands() ? 5 : -8), 0, FULL);
      continue;
    }
    const int32_t d = hyp((b.cx - (fx >> 8)) >> 4, (b.cy - (fy >> 8)) >> 4), near = clip(384 - ((d * 256) >> 10), 90, 256);
    b.ph = (b.ph + 560 + ((v * near) >> 8)) & 65535;
    if (b.st == DRAWING) {
      b.prog += fresh ? 6 : 2;
      if (b.prog >= FULL) {
        b.prog = FULL;
        b.st = WHOLE;
      }
    } else if (b.st == FADING && --b.seen <= 0) {
      // the old one is gone under the lime, and another is drawn in its place
      wipe(i + 1);
      place(i);
      paint(i);
      b.st = DRAWING;
      b.prog = -60;
      fresh = false;
      go(i);
      dwell = 330;
    }
  }
  if (--nextNew <= 0) {
    nextNew = 900 + rnd(900);
    int32_t i = rnd((uint32_t)n);
    if (i == at) i = (i + 1) % n;  // not the one in the light
    if (todo >= MS && B[i].st == WHOLE) B[i].st = FADING;
  }
}

// How bright the wall is by the square of how far it is from the flame, in 16ths of a LED squared: what falls
// on it whichever way it faces, and what falls on it for facing the flame
static void light() {
  const int32_t r = k1 < 0 ? 47 + ((k1 * 30) >> 8) : 47 + ((k1 * 74) >> 8), h = k1 < 0 ? 15 + ((k1 * 7) >> 8) : 15 + ((k1 * 17) >> 8), r2 = r * r;
  for (int32_t i = 0; i < REACH; i++) {
    const int32_t d = i * 16 + 8, f = r2 * 4096 / (r2 + d);  // Q12
    NEAR[i] = (f * 88) >> 4;
    SLOPE[i] = f * 150 * 16 / isqrt((uint32_t)(d + h * h) << 8);
  }
  high = h;
  lit = k1;
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &flameK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &beastsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &foldsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sootK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(flameK, -256, 256);
  k3 = knob256(foldsK, -256, 256);
  k4 = knob256(sootK, -256, 256);
  const int32_t w = (knob256(beastsK, 0, 1024) + 128) >> 8;
  if (!init) {
    rs = (uint32_t)esp_random();
    if (!rs) rs = 1;
    rock(rnd(8192));
    want = w;
    start();
    while (todo < MS) next();
    for (int32_t i = MB; i < MS; i++) B[i].prog = i - MB < hands() ? FULL : 0;
    go(n >> 1);
    fx = gx;
    fy = gy;
    go((n >> 1) + 1 < n ? (n >> 1) + 1 : 0);
    nextDip = 1500 + rnd(1200);
    nextNew = 900 + rnd(600);
    init = true;
  } else if (w != want) {
    want = w;
    fresh = true;
    start();
    go(0);
  }
  if (bent != k3) bend();
  if (lit != k1) light();
  if (sooty != k4) grind();
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  acc += clip(us, 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // how the flame wavers
  int32_t fl = 214 + ((waver(24, 40) * 38) >> 8) + ((waver(71, 9000) * 24) >> 8);
  if (dip > 0) fl = (fl * (70 + ((waver(60, 3000) * 60) >> 8) + (dip > 70 ? (dip - 70) * 6 : 0))) >> 8;
  fl += flare >> 2;
  const int32_t tx = (fx >> 12) + ((waver(33, 1800) - 128) >> 3), ty = (fy >> 12) + ((waver(29, 5200) - 128) >> 3);  // LEDs Q4
  for (int32_t i = 0; i < REACH; i++) {
    E1[i] = (NEAR[i] * fl) >> 8;
    E2[i] = (SLOPE[i] * fl) >> 8;
  }
  // which of the eight sets of legs each beast shows, and how dark every mix of them is
  const int32_t every = imax(imax(k1, flare >> 1), 0), ghost = 24 + ((every * 76) >> 8);
  int32_t W1[MS], W2[MS];
  const uint32_t* fill[MS];
  const uint32_t* line[MS];
  for (int32_t i = 0; i < MS; i++) {
    const Beast& b = B[i];
    if (b.st == EMPTY) continue;
    fill[i] = PAINT + b.earth * 256;
    line[i] = PAINT + b.line * 256;
    W1[i] = i < MB && k4 > 0 ? (b.seen * (256 + ((k4 * 90) >> 8))) >> 8 : b.seen;
    W2[i] = b.seen;
    if (i >= MB) continue;
    const int32_t a = b.ph >> 5;
    int32_t POSE[8];
    for (int32_t k = 0; k < 8; k++) {
      int32_t d = (a - k * 256) & 2047;
      if (d > 1024) d = 2048 - d;
      const int32_t w = clip(256 - d, 0, 256), e = (w * w * (768 - 2 * w)) >> 16;
      POSE[k] = imax((e * (256 - (every >> 1))) >> 8, ghost);
    }
    uint16_t* L = LEGS + i * 256;
    for (int32_t m = 1; m < 256; m++) L[m] = (uint16_t)imin(L[m & (m - 1)] + POSE[__builtin_ctz((unsigned)m)], 256);
  }
  // a spark is two LEDs wide, laid over the LEDs it is between
  int16_t some[NS * 4];
  int32_t sparks = 0;
  for (int32_t i = 0; i < NS; i++) {
    const int32_t* S = SPARK[i];
    const int32_t heat = imin(S[4] * 8, 256);
    if (heat <= 0) continue;
    const int32_t X = S[0] - 128, Y = S[1] - 128, u = X & 255, v = Y & 255;
    for (int32_t j = 0; j < 4; j++) {
      const int32_t x = (X >> 8) + (j & 1), y = (Y >> 8) + (j >> 1);
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int32_t g = ((j & 1 ? u : 256 - u) * (j & 2 ? v : 256 - v) * heat) >> 16, p = y * W + x;
      if (!CE[p].glow) some[sparks++] = (int16_t)p;
      CE[p].glow = (uint8_t)imin(CE[p].glow + g, 255);
    }
  }
  const int32_t top = high << 10;
  const Cell* o = CE;
  for (int32_t y = 0; y < H; y++) {
    const int32_t dy = ty - y * 16 - 8, dy2 = dy * dy;
    int32_t dx = tx - 8;
    for (int32_t x = 0; x < W; x++, o++, dx -= 16) {
      const int32_t e = (dx * dx + dy2) >> 12, q = top + o->nx * dx + o->ny * dy;
      int32_t l = E1[e];
      if (q > 0) l += (E2[e] * (q >> 6)) >> 6;
      l = (l * o->grain) >> 16;
      if (l > 255) l = 255;
      uint32_t c = ROCK[(o->stain << 8) + l];
      if (o->own) {
        const int32_t i = o->own - 1;
        int32_t w = (o->wash * W1[i]) >> 8, k = 0;
        if (i < MB) {
          k = o->ink;
          if (o->rim) k = imax(k, (LEGS[(i << 8) + o->leg] + LEGS[(i << 8) + o->rim]) >> 1);
          k = (k * W2[i]) >> 8;
        }
        const int32_t g = B[i].prog;
        if (g < FULL) {
          k = (k * clip((g - o->when) * 16, 0, 256)) >> 8;
          w = (w * clip((g - (i < MB ? 200 + o->grain : o->when)) * 4, 0, 256)) >> 8;
        }
        if (w > 0) c = mix(c, fill[i][l], (uint32_t)imin(w, 256));
        if (k > 0) c = mix(c, line[i][l], (uint32_t)k);
      }
      if (o->glow) c = mix(c, 0xfff0b0u, o->glow);
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  for (int32_t i = 0; i < sparks; i++) CE[some[i]].glow = 0;
  PFCanvas::present();
}
}  // namespace TooManyLegs
