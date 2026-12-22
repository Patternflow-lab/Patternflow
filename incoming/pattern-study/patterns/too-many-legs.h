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
// Cost. Everything is integer. setup() takes 248 KB in one piece from the heap: sixteen bytes an LED for 192
// rows of wall in a ring, 64 more than the panel shows, and the tables of paint and light. PFMem takes PSRAM
// first. The rock slopes, the paint, the charcoal and which of eight sets of legs cover an LED are worked out
// once, out of sight below the panel. So a frame costs an LED a slope times the way to the flame, a look into
// three tables and one or two mixes of colour. Every beast has a table of 256 for how dark each mix of its legs
// is just now. A row of new rock is made for each row the wall goes by. A beast is painted over eleven steps of
// a sixtieth of a second, its earth, its lines in two halves and its eight sets of legs one by one, so no frame
// after the first takes more than two and a half times the usual one. No libm call runs after setup().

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

constexpr int32_t W = 64, H = 128;
constexpr int32_t RH = 192, N = W * RH;  // rows of wall there are at a time, in a ring: the panel's and the next 64
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t MB = 16;       // most beasts on them
constexpr int32_t MH = 12;       // and hands
constexpr int32_t MS = MB + MH;
constexpr int32_t FULL = 512;    // a beast all drawn
constexpr int32_t NS = 14;       // sparks when the flame catches again
constexpr int32_t REACH = 1300;  // steps of distance from the flame
static const uint8_t COUNT[5] = {2, 3, 4, 10, 16};  // beasts on the ring, by Knob 2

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
// Where the beasts go on the ring, by how many: the middle, the row they stand on, and how wide and how high
// they may be, LEDs
static const uint8_t PLACE[35][4] = {
    {32, 70, 62, 50}, {32, 166, 62, 50},
    {32, 58, 62, 50}, {32, 122, 62, 50}, {32, 186, 62, 50},
    {31, 44, 59, 44}, {33, 92, 59, 44}, {32, 140, 59, 44}, {31, 188, 59, 44},
    {19, 30, 36, 27}, {46, 49, 35, 27}, {18, 68, 35, 27}, {46, 87, 36, 27}, {18, 107, 36, 27}, {47, 126, 34, 27},
    {17, 145, 34, 27}, {45, 164, 36, 27}, {18, 183, 36, 27}, {46, 11, 36, 27},
    {14, 20, 28, 20}, {47, 28, 29, 20}, {17, 44, 29, 20}, {50, 52, 27, 20}, {13, 68, 26, 20}, {45, 76, 30, 20},
    {16, 92, 29, 20}, {49, 100, 28, 20}, {14, 116, 28, 20}, {46, 124, 30, 20}, {17, 140, 30, 20}, {50, 148, 27, 20},
    {14, 164, 27, 20}, {46, 172, 30, 20}, {16, 188, 28, 20}, {49, 4, 28, 20},
};
static const uint8_t FROM[5] = {0, 2, 5, 9, 19};  // the first of them, by how many
// the fingers of a hand, thumb first: the lean and the length, then the place on the palm, LEDs Q8
static const int16_t FINGER[5][4] = {
    {-165, 1150, -560, 200}, {-48, 1500, -420, -560}, {-8, 1640, -110, -640},
    {34, 1500, 210, -590}, {82, 1180, 500, -430}};

enum { EMPTY = 0, WHOLE = 1, DRAWING = 2 };

struct Cell {
  int8_t nx, ny;            // how the rock slopes, Q6
  uint8_t grain, stain;
  uint8_t own;              // whose LED it is, 0 for nobody's
  uint8_t wash, ink;        // earth and charcoal
  uint8_t leg, rim;         // which of the eight sets of legs cover it whole, and which half
  uint8_t when;             // at what moment of the drawing it is drawn
  int8_t ax, ay, fx, fy;    // the slopes of its bumps, and of its folds
  uint8_t pad[2];
};
struct Beast {
  int32_t st, k, x, y, s, f, earth, line, prog, ph, cx, cy, a, end;
};
static uint8_t* mem = nullptr;
static Cell* CE;
static uint8_t* GLOW;       // sparks over the panel
static uint32_t* ROCK;      // 8 kinds of rock by 256 steps of light, packed colours
static uint32_t* EARTH;     // 5 paints by 256
static uint32_t* PAINT;     // 7 paints by 256, for how much soot there is
static int32_t* NEAR;
static int32_t* SLOPE;
static int32_t* E1;
static int32_t* E2;
static uint16_t* LEGS;      // how dark every mix of the eight sets of legs is, for each beast
static int16_t SIN[1024];
static uint8_t TONE[1024];
static Beast B[MS];
static int32_t SPARK[NS][5];
static bool tablesBuilt = false;

static bool init = false;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, n = 0, want = 0, fresh = 0, job = -1, step = 0;
static int32_t off = 0, row = 0, seed = 0;  // the panel's top row on the ring, and the next row of wall to make
static int32_t far = 0, pace = 0, steps = 0, went = 0, done = 0, ahead = 0;  // the walk
static int32_t fx = 0, fy = 0, vx = 0, vy = 0, gx = 0, gy = 0, dwell = 0, at = 0;  // the flame, LEDs Q16, and where it is going
static int32_t dip = 0, flare = 0, nextDip = 0, lit = -999, bent = -999, sooty = -999, high = 0;
static int32_t RH3[3][W], RG3[3][W];  // how high the rock stands along three rows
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
static const uint8_t IRON[7][3] = {{0, 0, 0}, {40, 14, 10}, {92, 38, 22}, {148, 68, 36}, {194, 108, 56}, {226, 150, 88}, {246, 188, 124}};
static const uint8_t LIME[7][3] = {{0, 0, 0}, {40, 26, 20}, {98, 70, 50}, {162, 122, 86}, {212, 172, 124}, {242, 210, 160}, {255, 234, 194}};
// red earth, yellow earth, brown, charcoal, and the dark red some are drawn in
static const uint8_t GROUND[5][7][3] = {
    {{0, 0, 0}, {46, 10, 6}, {112, 26, 14}, {178, 46, 24}, {220, 72, 38}, {244, 100, 56}, {255, 130, 80}},
    {{0, 0, 0}, {44, 18, 6}, {110, 52, 12}, {178, 94, 18}, {226, 136, 28}, {250, 172, 46}, {255, 200, 78}},
    {{0, 0, 0}, {30, 12, 8}, {66, 26, 16}, {102, 44, 26}, {132, 62, 36}, {156, 80, 48}, {176, 100, 62}},
    {{0, 0, 0}, {4, 2, 2}, {10, 5, 4}, {16, 8, 7}, {22, 12, 10}, {28, 16, 14}, {36, 22, 20}},
    {{0, 0, 0}, {28, 4, 4}, {66, 10, 8}, {104, 18, 12}, {134, 26, 16}, {156, 34, 20}, {174, 44, 26}},
};

static void tables() {
  if (tablesBuilt) return;
  constexpr size_t A = N * sizeof(Cell), Z = W * H;
  if (!mem) mem = (uint8_t*)PFMem::alloc(A + Z + (8 + 5 + 7) * 256 * 4 + 4 * REACH * 4 + MB * 256 * 2);
  if (!mem) return;
  uint8_t* p = mem;
  CE = (Cell*)p, p += A;
  ROCK = (uint32_t*)p, p += 8 * 256 * 4;
  EARTH = (uint32_t*)p, p += 5 * 256 * 4;
  PAINT = (uint32_t*)p, p += 7 * 256 * 4;
  NEAR = (int32_t*)p, p += REACH * 4;
  SLOPE = (int32_t*)p, p += REACH * 4;
  E1 = (int32_t*)p, p += REACH * 4;
  E2 = (int32_t*)p, p += REACH * 4;
  LEGS = (uint16_t*)p, p += MB * 256 * 2;
  GLOW = p;
  memset(CE, 0, A);
  memset(GLOW, 0, Z);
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
  // close to the flame there is more light than a LED can give: it is pressed in on top, not cut off
  for (int32_t l = 0; l < 1024; l++) TONE[l] = (uint8_t)(l < 150 ? l : 150 + (l - 150) * 105 / (l - 10));
  tablesBuilt = true;
}

// ---- the rock ----

static inline void bare(Cell& c) { c.own = c.wash = c.ink = c.leg = c.rim = c.when = 0; }
// how high it stands along row y of the way down, its bumps and apart from them its folds
static void lie(int32_t y, int32_t j) {
  const int32_t v = (y & 0x7ffff) * 256;
  for (int32_t x = 0; x < W; x++) {
    const int32_t u = x * 256;
    RH3[j][x] = noise(u / 21 + seed, v / 27) * 9 + noise(u / 10 + seed, v / 15 + 4000) * 2 + ((noise(u / 3, v / 5 + seed) * 5) >> 3);
    // folds hang down and wander: broad round ribs with a soft hollow between, some deep and some shallow
    const int32_t z = x * 74 + (noise(u / 26 + 9000, v / 38 + seed) - 128) * 4 + noise(u / 12, v / 56 + seed);
    const int32_t c = 16384 - ((sn(z) + 16384) >> 1), e = 16384 - ((c * c) >> 14);  // 0 at the bottom of the hollow
    RG3[j][x] = (e * (26 + (noise(u / 19 + 700, v / 60 + seed) >> 2))) >> 10;
  }
}
// as deep in folds as Knob 3 has it
static inline void slant(Cell& c) {
  const int32_t a = k3 < 0 ? 256 + ((k3 * 230) >> 8) : 256, b = k3 > 0 ? k3 : 0;
  c.nx = (int8_t)clip((c.ax * a + c.fx * b) >> 8, -127, 127);
  c.ny = (int8_t)clip((c.ay * a + c.fy * b) >> 8, -127, 127);
}
// The next row of wall, bare, in the place on the ring of the one that has gone by: how it slopes across and
// down, Q6, how it takes the light, and what kind of rock it is
static void vein() {
  const int32_t y = row++, v = (y & 0x7ffff) * 256;
  const int32_t broad = noise(seed + 77, v / 70) * 12;  // red rock for a stretch, then pale
  lie(y + 1, 2);
  Cell* c = CE + (y % RH) * W;
  for (int32_t x = 0; x < W; x++, c++) {
    const int32_t l = x ? x - 1 : x, r = x < W - 1 ? x + 1 : x, u = x * 256;
    c->ax = (int8_t)clip((RH3[1][l] - RH3[1][r]) >> 3, -127, 127);
    c->ay = (int8_t)clip((RH3[0][x] - RH3[2][x]) >> 3, -127, 127);
    c->fx = (int8_t)clip((RG3[1][l] - RG3[1][r]) >> 3, -127, 127);
    c->fy = (int8_t)clip((RG3[0][x] - RG3[2][x]) >> 3, -127, 127);
    const int32_t n1 = noise(u / 2 + 300, v * 10 / 17), n2 = hash(x + 40, y + 90);
    c->grain = (uint8_t)clip(212 + ((n1 * 46) >> 8) + ((n2 * 16) >> 8), 0, 255);
    c->stain = (uint8_t)clip((noise(u / 17 + seed, v / 24 + 2000) * 7 + broad + (n1 >> 1) - 1000) >> 8, 0, 7);
    bare(*c);
    slant(*c);
  }
  memmove(RH3[0], RH3[1], 2 * sizeof(RH3[0]));
  memmove(RG3[0], RG3[1], 2 * sizeof(RG3[0]));
}
static void bend() {
  for (int32_t p = 0; p < N; p++) slant(CE[p]);
  bent = k3;
}

// ---- painting ----

// row y of the wall, from the panel's top row down
static inline Cell* wall(int32_t y) { return CE + (y < RH ? y : y - RH) * W; }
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
  const int32_t y0 = clip((imin(ay, by) - r) >> 8, off, off + RH), y1 = clip(((imax(ay, by) + r) >> 8) + 1, off, off + RH);
  for (int32_t y = y0; y < y1; y++) {
    Cell* const at = wall(y);
    for (int32_t x = x0; x < x1; x++) {
      const int32_t ex = x * 256 + 128 - ax, ey = y * 256 + 128 - ay, k = clip((ex * dx + ey * dy) / l, 0, 256);
      const int32_t qx = ex - ((dx * k) >> 8), qy = ey - ((dy * k) >> 8), in = ra + (((rb - ra) * k) >> 8) + 88;
      const uint32_t q2 = (uint32_t)(qx * qx) + (uint32_t)(qy * qy);
      if (q2 >= (uint32_t)(in * in)) continue;  // too far out to be drawn, and most are
      const int32_t c = in + 40 - isqrt(q2);
      Cell& o = at[x];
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
  const int32_t yb = clip((hi >> 8) + 1, off, off + RH);
  for (int32_t y = clip(lo >> 8, off, off + RH); y < yb; y++) {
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
    Cell* const at = wall(y);
    for (int32_t x = 0; x < W; x++) {
      Cell& o = at[x];
      if (ACC[x] < 64 || !mine(o, id)) continue;
      const int32_t g = o.grain - 212;
      o.wash = (uint8_t)((((imin(ACC[x] >> 2, 255) * (186 + g)) >> 8) * pale) >> 8);
    }
  }
}
// half of the line round it, from the tail over the back, or from the head under the belly and the rest of its lines
static void draught(int32_t i, bool half) {
  const Beast& b = B[i];
  const Kind& S = BEAST[b.k];
  const int32_t id = i + 1;
  int32_t m = curve(b, PT + S.at, S.n, true);
  const int32_t wide = imax((b.s * 435) >> 8, 150), mid = m >> 1, end = half ? m : mid;
  for (int32_t j = half ? mid : 0; j < end; j++) {
    const int32_t q = j + 1 < m ? j + 1 : 0;
    stroke(id, PX[j], PY[j], PX[q], PY[q], wide, wide, 1 + j * 110 / m, 0);
  }
  if (!half) return;
  // horns, manes, eyes
  for (int32_t h = 0; h < S.lines; h++) {
    const Line& l = LINE[S.line + h];
    m = curve(b, PT + l.at, l.n, false);
    const int32_t r = imax(l.r * b.s / 10, 128);
    for (int32_t j = 0; j + 1 < m; j++) stroke(id, PX[j], PY[j], PX[j + 1], PY[j + 1], r, h < 2 && j + 6 > m ? (r * (m - j)) >> 3 : r, 112 + h * 6 + (j >> 1), 0);
  }
}
// its legs and its tail at moment k of the gallop
static void run(int32_t i, int32_t k) {
  const Beast& b = B[i];
  const Kind& S = BEAST[b.k];
  const int32_t id = i + 1;
  const int32_t th = S.th * b.s / 10, up = (S.len * b.s) >> 1, down = (S.len * b.s * 9) >> 4, side = b.f ? -1 : 1;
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
  const int32_t X = b.cx >> 8, Y = b.cy >> 8, yb = imin(Y + 14, off + RH), xb = imin(X + 17, W);
  for (int32_t y = imax(Y - 17, off); y < yb; y++) {
    Cell* const at = wall(y);
    for (int32_t x = imax(X - 16, 0); x < xb; x++) {
      Cell& o = at[x];
      if (o.own) continue;
      const int32_t px = x * 256 + 128, py = y * 256 + 128;
      uint32_t d2 = 1u << 30;
      for (int32_t j = 0; j < 5; j++) {
        const int32_t* f = F[j];
        const int32_t qx = px - f[0], qy = py - f[1], k = clip((qx * f[2] + qy * f[3]) / f[4], 0, 256);
        const int32_t rx = qx - ((f[2] * k) >> 8), ry = qy - ((f[3] * k) >> 8);
        const uint32_t r2 = (uint32_t)(rx * rx) + (uint32_t)(ry * ry);
        if (r2 < d2) d2 = r2;
      }
      const int32_t d = imin(isqrt(d2) - 215, hyp(px - b.cx, py - b.cy) - 700);
      const int32_t e = clip(256 - (d + iabs(d >> 3)) / 7 - ((o.grain - 212) << 1) + 40, 0, 256), v = (((e * e) >> 8) * clip(d + 110, 0, 256)) >> 8;
      if (v < 12) continue;
      o.own = (uint8_t)id;
      o.wash = (uint8_t)imin(v, 255);
      o.when = (uint8_t)clip(d >> 4, 1, 200);
    }
  }
}

// Which beast goes in a place next, and how big: as big as fits, and not one that is on the wall already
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
  const int32_t foot = imax(S.l[3], S.l[7]) + S.len + 2, deep = foot - top + 2;
  b.k = k;
  b.s = imin(P[2] * 256 / (right - 2), P[3] * 256 / deep);
  b.f = rnd(2);
  const int32_t half = ((right + 2) * b.s) >> 1;
  b.x = P[0] * 256 + rnd(512) - 256 + (b.f ? half : -half);
  b.y = b.end * 256 + rnd(384) - 192 - foot * b.s;
  b.cx = P[0] * 256;
  b.cy = b.y + 36 * b.s;
  static const uint8_t WHICH[5] = {0, 1, 0, 2, 1};
  b.earth = WHICH[rnd(5)];
  b.line = rnd(5) ? 3 : 4;
  b.ph = rnd(65536);
}
// A hand goes where its bit of the wall is barest
static void lay(int32_t i) {
  Beast& b = B[i];
  int32_t best = 1 << 20;
  for (int32_t j = 0; j < 7; j++) {
    const int32_t x = 4 + rnd(56), y = b.end - rnd(16);
    int32_t c = 0;
    for (int32_t v = -10; v <= 8; v += 3) {
      const Cell* const at = wall(clip(y + v, off, off + RH - 1));
      for (int32_t u = -9; u <= 9; u += 3) c += x + u < 0 || x + u >= W ? 1 : at[x + u].own ? 2 : 0;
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
}

// A tick's worth of painting: a beast's earth, or half its lines, or one moment of its legs, or a hand. What has
// gone by over the top is painted anew below, before it comes up
static bool work() {
  if (job < 0) {
    for (int32_t i = 0; i < MS; i++) {
      Beast& b = B[i];
      const bool beast = i < MB;
      if (beast ? i >= n : fresh > 0) continue;
      if (b.st != EMPTY && b.end + (beast ? 3 : 28) > off) continue;
      if (b.st != EMPTY) b.end += RH;
      b.st = fresh > 0 ? DRAWING : WHOLE;
      b.prog = fresh > 0 ? 0 : FULL;
      if (!beast) {
        lay(i);
        hand(i);
        b.prog = 0;
        return true;
      }
      place(i);
      paint(i);
      if (fresh > 0) fresh--;
      job = i;
      step = 0;
      return true;
    }
    return false;
  }
  if (step < 2) draught(job, step);
  else run(job, step - 2);
  if (++step == 10) job = -1;
  return true;
}
// Wash the wall and begin again
static void start() {
  n = COUNT[want];
  job = -1;
  for (int32_t p = 0; p < N; p++) bare(CE[p]);
  for (int32_t i = 0; i < MS; i++) {
    Beast& b = B[i];
    b.st = EMPTY;
    b.end = i >= MB ? (i - MB) * 16 + 15 : i < n ? PLACE[FROM[want] + i][1] : 0;
    if (b.end + 3 <= off) b.end += RH;
  }
}

// how many hands there is soot for, or for want of it earth
static int32_t hands() { return 1 + (k4 > 0 ? (k4 * 11) >> 8 : (-k4 * 3) >> 8); }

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

// It goes on to a beast further down, and the wall goes by until that one is before it, and it stays a while
static void go() {
  int32_t i = -1, best = 999;
  for (int32_t j = 0; j < 5; j++) {
    const int32_t k = rnd((uint32_t)n), c = (B[k].cy >> 8) - off;
    if (k != at && c > 50 && c < 164) {
      i = k;
      break;
    }
  }
  for (int32_t k = 0; k < n && i < 0; k++) {
    const int32_t c = (B[k].cy >> 8) - off;
    if (k != at && c > 50 && c < best) {
      best = c;
      ahead = k;
    }
  }
  if (i < 0) i = ahead;
  const Beast& b = B[i];
  const int32_t c = (b.cy >> 8) - off, stop = 38 + rnd(46);
  at = i;
  far = clip(c - stop, 0, 120);
  steps = 60 + far * 2;
  pace = 0;
  went = 0;
  done = 0;
  gx = clip(b.cx + rnd(7000) - 3500, 1600, 14700) * 256;
  gy = clip((c - far) * 256 + rnd(5000) - 1700, 1800, 31000) * 256;
  dwell = steps + 110 + rnd(220);
}
// one step of the walk, slow at either end; how fast the wall goes by, LEDs Q16
static int32_t walk() {
  if (pace >= steps) return 0;
  pace++;
  const int32_t to = far * (16384 - cs(pace * 512 / steps)) * 2, v = to - went;
  went = to;
  while ((to >> 16) > done) {
    done++;
    off++;
    vein();
  }
  if (off >= RH) {
    off -= RH;
    for (int32_t i = 0; i < MS; i++) {
      B[i].end -= RH;
      B[i].y -= RH * 256;
      B[i].cy -= RH * 256;
    }
  }
  return v;
}

// a spark: where it is and how it goes, LEDs Q8, and how long it has yet
static void strike(int32_t i) {
  int32_t* S = SPARK[i];
  S[0] = (fx >> 8) + rnd(2400) - 1200;
  S[1] = (fy >> 8) + rnd(1600) - 800;
  S[2] = rnd(60) - 30;
  S[3] = -50 - rnd(70);
  S[4] = 50 + rnd(90);
}

static void tick() {
  t++;
  work();
  const int32_t w = walk();
  // the flame moves off, and slows as it comes near
  vx += (gx - fx) / 1300 - vx / 18;
  vy += (gy - fy) / 1300 - vy / 18;
  fx += vx;
  fy += vy;
  if (--dwell <= 0) go();
  // it gutters now and then, and flares as it catches again
  if (--nextDip <= 0) {
    nextDip = 2600 + rnd(2600);
    dip = 90;
  }
  if (dip > 0 && --dip == 0) {
    flare = 256;
    for (int32_t i = 0; i < NS; i++) strike(i);
  } else if (flare > 0) flare -= 4;
  // sparks go up from it for as long as they are hot
  for (int32_t i = 0; i < NS; i++) {
    int32_t* S = SPARK[i];
    if (S[4] <= 0) continue;
    S[4]--;
    S[2] += ((noise((int32_t)(t * 9u) + i * 5 * 300, i * 5 * 700) - 128) >> 4) - (S[2] >> 5);
    S[0] += S[2];
    S[1] += S[3] - (w >> 8);
  }
  // the beasts run as fast as the light on them moves
  const int32_t v = clip(hyp(vx >> 4, (vy + w) >> 4), 0, 1500);
  for (int32_t i = 0; i < MS; i++) {
    Beast& b = B[i];
    if (b.st == EMPTY) continue;
    if (i >= MB) {
      // hands: as many as there is earth for
      b.prog = clip(b.prog + (((i - MB) * 5) % MH < hands() ? 5 : -8), 0, FULL);
      continue;
    }
    const int32_t d = hyp((b.cx - (fx >> 8)) >> 4, (b.cy - off * 256 - (fy >> 8)) >> 4), near = clip(384 - ((d * 256) >> 10), 90, 256);
    b.ph = (b.ph + 560 + ((v * near) >> 8)) & 65535;
    if (b.st == DRAWING) {
      b.prog += 5;
      if (b.prog >= FULL) {
        b.prog = FULL;
        b.st = WHOLE;
      }
    }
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
    seed = rnd(8192);
    bent = k3;
    lie(0, 0);
    lie(0, 1);
    while (row < RH) vein();
    want = w;
    start();
    while (work()) {}
    for (int32_t i = MB; i < MS; i++) B[i].prog = ((i - MB) * 5) % MH < hands() ? FULL : 0;
    at = n >> 2;
    fx = gx = B[at].cx * 256;
    fy = gy = B[at].cy * 256;
    dwell = 150 + rnd(120);
    nextDip = 1500 + rnd(1200);
    init = true;
  } else if (w != want) {
    want = w;
    start();
    fresh = n;
    at = -1;
    pace = steps;
    dwell = 260;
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
  int32_t fl = 3424 + ((waver(11, 40) * 38 + waver(27, 9000) * 24) >> 4);  // Q12
  if (dip > 0) fl = (fl * (112 + ((waver(37, 3000) * 64) >> 8) + (dip > 70 ? (dip - 70) * 4 : 0))) >> 8;
  fl += flare * 4;
  const int32_t tx = ((fx >> 8) + (waver(19, 1800) - 128) * 2) >> 4, ty = ((fy >> 8) + (waver(17, 5200) - 128) * 2) >> 4;  // LEDs Q4
  for (int32_t i = 0; i < REACH; i++) {
    E1[i] = (NEAR[i] * fl) >> 12;
    E2[i] = (SLOPE[i] * fl) >> 12;
  }
  // which of the eight sets of legs each beast shows, and how dark every mix of them is
  const int32_t every = imax(imax(k1, flare >> 1), 0), ghost = 24 + ((every * 76) >> 8);
  const int32_t more = 256 + (k4 > 0 ? (k4 * 90) >> 8 : 0);
  const uint32_t* fill[MS];
  const uint32_t* line[MS];
  for (int32_t i = 0; i < MS; i++) {
    const Beast& b = B[i];
    if (b.st == EMPTY) continue;
    fill[i] = PAINT + b.earth * 256;
    line[i] = PAINT + b.line * 256;
    const int32_t c = (b.cy >> 8) - off;
    if (i >= MB || c < -50 || c > H + 50) continue;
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
      if (!GLOW[p]) some[sparks++] = (int16_t)p;
      GLOW[p] = (uint8_t)imin(GLOW[p] + g, 255);
    }
  }
  const int32_t top = high << 10;
  const uint8_t* glow = GLOW;
  for (int32_t y = 0; y < H; y++) {
    const Cell* o = wall(off + y);
    const int32_t dy = ty - y * 16 - 8, dy2 = dy * dy;
    int32_t dx = tx - 8;
    for (int32_t x = 0; x < W; x++, o++, glow++, dx -= 16) {
      const int32_t e = (dx * dx + dy2) >> 12, q = top + o->nx * dx + o->ny * dy;
      int32_t l = E1[e];
      if (q > 0) l += (E2[e] * (q >> 6)) >> 6;
      l = (l * o->grain) >> 16;
      l = TONE[l < 1024 ? l : 1023];
      uint32_t c = ROCK[(o->stain << 8) + l];
      if (o->own) {
        const int32_t i = o->own - 1;
        int32_t w = o->wash, k = 0;
        if (i < MB) {
          w = (w * more) >> 8;
          k = o->ink;
          if (o->rim) k = imax(k, (LEGS[(i << 8) + o->leg] + LEGS[(i << 8) + o->rim]) >> 1);
        }
        const int32_t g = B[i].prog;
        if (g < FULL) {
          k = (k * clip((g - o->when) * 16, 0, 256)) >> 8;
          w = (w * clip((g - (i < MB ? 200 + o->grain : o->when)) * 4, 0, 256)) >> 8;
        }
        if (w > 0) c = mix(c, fill[i][l], (uint32_t)imin(w, 256));
        if (k > 0) c = mix(c, line[i][l], (uint32_t)k);
      }
      if (*glow) c = mix(c, 0xfff0b0u, *glow);
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  for (int32_t i = 0; i < sparks; i++) GLOW[some[i]] = 0;
  PFCanvas::present();
}
}  // namespace TooManyLegs
