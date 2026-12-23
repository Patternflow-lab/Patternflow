// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: No Elbows
// Author:  patternflow-lab
// Lineage: original, pattern round 676
// Twin:    incoming/pattern-study/patterns/no-elbows.js (the JavaScript is the source of truth)
// Round:   676
//
// The device's copy of No Elbows, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 150 KB from the heap: the picture, the ground with the starfish on it, the
// shades every octopus wears, and five tiles the grounds and the grain of the skin come from. What is on top is drawn
// first, so an LED that is full is passed over. An arm is walked from the head to its tip a line of LEDs at a time, and
// goes straight on until it has turned enough to show, so no LED outside it is looked at. Small ones have neither grain nor single suckers and get a copy of the loop
// without them. Unless there is one octopus and it swims, a picture is made in two frames, half the rows in each, and
// shows when both are there: sitting still, half the arm moves less than a tenth of an LED from one frame to the next.
// The shades are worked out again only when a colour changes. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace NoElbows {
const char* NAME = "No Elbows";
const char* const KNOB_LABELS[4] = {"Reach", "Company", "Mood", "Swim"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t MOST = 5, ARMS = 8, NODES = 64, STARS = 4, TILES = 5, LANDS_N = 8;
constexpr int32_t LED = 256;         // everything is in 256ths of an LED
constexpr int32_t LEN = 80 * LED;    // an arm
constexpr int32_t FAR = 140;         // further than any part of it is from its eyes, LEDs
constexpr int32_t FAN = 50800;       // the arms leave the head over this much of a turn
constexpr int32_t ROWS = 81, HEAD = 20, GN = 384, SP = 64 * 64;
constexpr int32_t PAD = 32, KIND = 104, SUIT = KIND * 5;  // 64 shades of a colour with room on either side, and the five colours of a suit
constexpr int32_t STEEP = 512;       // less than this and the row runs along it
constexpr int32_t RUN = 72, TOPS = 12 * RUN + 8, BED = RUN * (H + 12);  // the rows of px[], with room above and beside them to look for a shadow, and how far behind them the bed is
constexpr int32_t ROUND = 1 << 24;   // so far out the ground is the same again
constexpr uint32_t FREE = 0x80000000u;  // an LED with nothing on it: how much of it is free, of 128, in the top byte over its colour
constexpr uint32_t HOLD = 0x1000000;
constexpr int32_t TEX = 28;          // the rays of a starfish in its own little picture

struct Arm {
  int32_t px, py;            // where it holds, in the world
  int32_t th, b, t0, b0;     // which way it goes and how far out its bend is, now and when it let go
  int32_t t, run, hold;      // ticks into a reach, how many it takes, and how long it holds on
  int32_t q, q0, q1, far;    // how tight the rest is curled
  int32_t sth, sb, w, side;  // the same two while it swims; its wave; which way it curls
  int32_t loose;
};
struct Octo {
  int32_t x, y, vx, vy, be, bv, bend;  // the head, and which way the mantle leans
  int32_t ph, per, shut;               // the stroke
  int32_t now, old, front, wait, hid, veil, tap, prey, src, at;  // the skin
  Arm arm[ARMS];
};
struct Star {
  int32_t x, y, c, big, grow, rot, wan, wait;
};

static int16_t SINE[1025];                          // 1024 to the turn, Q14
static int16_t ROOT[1024];                          // how far off the middle, 256 at the rim, by the square of it, 384 at the rim
static uint8_t FACE[512];                           // how light a round thing is there, of 64, and a rim of half an LED round the thinnest
static int16_t REST[ROWS];                          // one over what is left of the arm there, Q14
static int8_t TONE[37][64];                         // and how light an arm is there: by how much one side of it faces the light, then across it
static uint16_t PER[1024];                          // one over a radius, Q16, by every eighth one
static int16_t THICK[ROWS], KISS[ROWS];             // half an arm's width by LEDs along it, and how many suckers there are up to there, 256 to one
static uint16_t SUCKER[512];                        // a sucker in 16 by 16, over what is under the arm: its rim, and its cup too for the thickest
// the head and the mantle from the chin up: how far from the last, and half the width, 256ths of an LED
static const int16_t BULB[HEAD][2] = {{0, 300}, {256, 900}, {512, 1440}, {832, 1700}, {768, 1960}, {768, 2010}, {768, 1860}, {768, 1760}, {768, 1990}, {768, 2480}, {768, 2900}, {768, 3130}, {768, 3200}, {768, 3150}, {768, 2960}, {768, 2620}, {768, 2080}, {512, 1560}, {384, 900}, {192, 300}};
// tile, and its colours from the hollows up
static const uint8_t LANDS[LANDS_N][13] = {
    {0, 0, 44, 68, 0, 78, 100, 0, 108, 122, 40, 150, 146},
    {1, 120, 58, 14, 186, 106, 30, 232, 158, 58, 255, 214, 120},
    {3, 38, 0, 70, 92, 10, 124, 150, 26, 150, 226, 84, 176},
    {4, 0, 30, 26, 0, 76, 48, 16, 130, 60, 140, 196, 70},
    {2, 4, 6, 44, 16, 30, 112, 40, 70, 176, 100, 140, 226},
    {0, 96, 4, 34, 140, 12, 42, 176, 30, 48, 226, 84, 66},
    {2, 96, 50, 66, 176, 96, 96, 226, 150, 130, 255, 214, 180},
    {3, 44, 50, 0, 116, 116, 0, 186, 170, 16, 240, 226, 90},
};
// skin, under the arms, suckers and bands
static const uint8_t SKINS[9][12] = {
    {255, 84, 36, 255, 160, 110, 255, 238, 210, 120, 8, 40},
    {240, 24, 116, 255, 140, 180, 255, 232, 238, 70, 0, 96},
    {255, 190, 16, 255, 224, 130, 255, 255, 236, 16, 50, 220},
    {255, 236, 206, 255, 112, 120, 255, 246, 232, 214, 20, 40},
    {134, 44, 255, 214, 150, 255, 250, 234, 255, 20, 214, 200},
    {10, 206, 214, 160, 242, 224, 255, 255, 240, 226, 30, 96},
    {236, 20, 28, 255, 130, 100, 255, 230, 200, 255, 210, 50},
    {140, 226, 30, 220, 250, 140, 255, 255, 230, 0, 96, 84},
    {34, 84, 255, 140, 180, 255, 240, 246, 255, 255, 160, 10},
};
static const uint8_t SUITS[LANDS_N * 5] = {0, 1, 2, 6, 3, 4, 8, 5, 1, 6, 2, 5, 7, 3, 0, 1, 0, 6, 3, 2, 0, 2, 7, 6, 1, 3, 5, 2, 7, 8, 8, 4, 6, 1, 5, 6, 8, 1, 5, 4};  // five of them stand out on each ground
// where they sit, by how many there are
static const uint8_t SEATS[50] = {32, 54, 0, 0, 0, 0, 0, 0, 0, 0, 20, 34, 42, 92, 0, 0, 0, 0, 0, 0, 17, 30, 46, 66, 18, 104, 0, 0, 0, 0, 16, 26, 47, 50, 17, 78, 46, 108, 0, 0, 15, 22, 47, 40, 21, 66, 48, 90, 16, 114};

// The picture so far, and in its top byte how much of the LED is still bed; and behind it the bed, the ground with the
// starfish on it, and in its top byte which part of whom is on top there.
static uint32_t* px = nullptr;
static uint32_t *dye, *G0, *G1;  // the shades of what each of them wears, and of the two grounds
static uint8_t *LAND, *FLAT, *RIDGE;  // the grounds; a starfish: how far inside its rim, 128 on it, and how light it is
static int16_t worn[MOST * 2];

static Octo oct[MOST];
static Star star[STARS];
static int32_t NX[NODES], NY[NODES], NR[NODES], NC[NODES], NS[NODES], ND[NODES], NA[NODES];
static float reachK = 0.0f, companyK = 2.0f, moodK = 0.0f, swimK = 0.06f;
static int32_t k1, k2 = 512, k3, k4;
static uint32_t rs = 1, t, seed;
static bool ready = false;
static int32_t acc, cnt, sc = 256, sy = 54 * LED, cx, cy, fx, fy, vx, vy, bx, by, hd, mode, left, sw;
static int32_t ground_, bag, T0, T1, edge, turn, ax, ay, far_ = 256, zoom = 256;
static bool half, drawn;   // the upper half of a picture is there and the lower is not
static int32_t ya, yb;     // the rows being painted
static uint32_t lit[H][2];  // a bit for every LED with one of them on it

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t i16(int32_t v) { return (int16_t)(uint16_t)(uint32_t)v; }
static int32_t isqrt(int32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 1u << 15; b; b >>= 1)
    if ((r + b) * (r + b) <= (uint32_t)v) r += b;
  return (int32_t)r;
}
static inline int32_t sine(int32_t a) {  // 65536 to the turn
  const int32_t i = (a >> 6) & 1023, v = SINE[i];
  return v + (((SINE[i + 1] - v) * (a & 63)) >> 6);
}
static inline int32_t cosine(int32_t a) { return sine((int32_t)((uint32_t)a + 16384u)); }
static int32_t angle(int32_t x, int32_t y) {  // of a vector, 65536 to the turn
  const int32_t px_ = iabs(x), py_ = iabs(y);
  if (!px_ && !py_) return 0;
  const bool flat = px_ >= py_;
  const int32_t r = imin(px_, py_) * 4096 / imax(px_, py_);
  int32_t a = (r * (8192 + ((2847 * (4096 - r)) >> 12))) >> 12;
  if (!flat) a = 16384 - a;
  if (x < 0) a = 32768 - a;
  return (y < 0 ? -a : a) & 65535;
}
static inline int32_t ease(int32_t v) { return (((v * v) >> 8) * (768 - 2 * v)) >> 8; }  // 0 to 256

// ---- grounds: five tiles of 64 by 128 --------------------------------------
static int32_t dice(int32_t m) {
  seed ^= seed << 13;
  seed ^= seed >> 17;
  seed ^= seed << 5;
  return (int32_t)((seed >> 16) % (uint32_t)m);
}
static inline int32_t at(int32_t x, int32_t y) { return (y & 127) * W + (x & 63); }
// smooth noise, 0 to 255, cell LEDs to a cell, added to T
static void noise(int32_t* T, int32_t cell, int32_t amp) {
  static uint8_t grid[32 * 16];
  const int32_t gw = W / cell, gh = H / cell;
  for (int32_t i = 0; i < gw * gh; i++) grid[i] = (uint8_t)dice(256);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t gx = x / cell, gy = y / cell, u = ease((x % cell) * 256 / cell), v = ease((y % cell) * 256 / cell);
      const uint8_t *p = grid + gy * gw, *q = grid + (gy + 1) % gh * gw;
      const int32_t r = (gx + 1) % gw, a = p[gx] * (256 - u) + p[r] * u, b = q[gx] * (256 - u) + q[r] * u;
      T[y * W + x] += ((((a >> 4) * (256 - v) + (b >> 4) * v) >> 12) * amp) >> 8;
    }
}
// a mean over 2r + 1 LEDs each way
template <typename D>
static void blur(const int32_t* S, D* to, int32_t* C, int32_t r) {
  const int32_t w = 2 * r + 1;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0, sum = 0; x < W; x++) {
      if (!x)
        for (int32_t i = -r; i <= r; i++) sum += S[at(i, y)];
      else sum += S[at(x + r, y)] - S[at(x - r - 1, y)];
      C[y * W + x] = sum;
    }
  for (int32_t x = 0; x < W; x++)
    for (int32_t y = 0, sum = 0; y < H; y++) {
      if (!y)
        for (int32_t i = -r; i <= r; i++) sum += C[at(x, i)];
      else sum += C[at(x, y + r)] - C[at(x, y - r - 1)];
      to[y * W + x] = (D)(sum / (w * w));
    }
}
// lit from the upper left, and put away
static void keep(const int32_t* T, int32_t* B, int32_t k, int32_t lamp) {
  int32_t lo = 1 << 30, hi = -(1 << 30);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t v = B[y * W + x] = T[y * W + x] * 4 + (T[at(x + 1, y + 1)] - T[at(x - 1, y - 1)]) * lamp;
      lo = imin(lo, v);
      hi = imax(hi, v);
    }
  for (int32_t p = 0; p < N; p++) LAND[k * N + p] = (uint8_t)((B[p] - lo) * 255 / (hi - lo));
}
static void none(int32_t* T) { memset(T, 0, N * 4); }
// A, B and C are the picture's own buffers, which nothing needs yet
static void tiles(int32_t* A, int32_t* B, int32_t* C) {
  seed = 676676;
  // 0: brain coral, ridges that keep their distance
  int16_t* D = (int16_t*)(LAND + N);  // where the next two tiles will go
  none(A);
  noise(A, 4, 256);
  for (int32_t k = 0; k < 14; k++) {
    blur(A, B, C, 1);
    blur(A, D, C, 3);
    for (int32_t p = 0; p < N; p++) A[p] = clip(128 + (B[p] - D[p]) * 5, 0, 255);
  }
  blur(A, B, C, 1);
  memcpy(A, B, N * 4);
  keep(A, B, 0, 2);
  // 1: sand, ripples that wander, fork and run out
  none(A);
  noise(A, 16, 256);
  noise(A, 32, 256);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, ph = y * 8192 + sine(x * 1024) + A[p] * 330;
      A[p] = 128 + (sine(ph) >> 8) + ((sine(ph * 2 + 9000) * 5) >> 12) + (A[p] >> 2);
    }
  keep(A, B, 1, 1);
  // 2: cobbles
  int32_t *qx = B, *qy = B + 90, many = 0;
  for (int32_t k = 0; k < 4000 && many < 90; k++) {
    const int32_t x = dice(W * 4), y = dice(H * 4);
    bool ok = true;
    for (int32_t i = 0; i < many && ok; i++) {
      const int32_t dx = ((x - qx[i] + 384) & 255) - 128, dy = ((y - qy[i] + 768) & 511) - 256;
      ok = dx * dx + dy * dy > 28 * 28;
    }
    if (ok) qx[many] = x, qy[many++] = y;
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      int32_t a = 1 << 30, b = 1 << 30, who = 0;
      for (int32_t i = 0; i < many; i++) {
        const int32_t dx = ((x * 4 - qx[i] + 384) & 255) - 128, dy = ((y * 4 - qy[i] + 768) & 511) - 256, d = dx * dx + dy * dy;
        if (d < a) b = a, a = d, who = i;
        else if (d < b) b = d;
      }
      A[y * W + x] = imin((isqrt(b * 16) - isqrt(a * 16)) * 4, 200) + ((who * 37) & 63);
    }
  keep(A, B, 2, 1);
  // 3: soft lumps, and the mottle of the skin
  none(A);
  noise(A, 8, 200);
  noise(A, 4, 90);
  noise(A, 16, 100);
  keep(A, B, 3, 2);
  // 4: weed, blades that all lean the way the water went
  none(A);
  noise(A, 16, 256);
  int32_t root[64];
  for (int32_t i = 0; i < 64; i++) root[i] = dice(128);
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, bend = x * 256 + (sine(y * 1024 + A[p] * 160) >> 5), c = (bend >> 9) & 31, u = (bend & 511) - 256, up = (y + root[c]) & 63;
      C[p] = imax(200 - ((u * u) >> 9) - up * 2, 0) + (up < 6 ? 50 - up * 8 : 0);
    }
  keep(C, B, 4, 1);
}

// ---- colour ----------------------------------------------------------------
static inline uint32_t rgb(int32_t r, int32_t g, int32_t b) { return ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b; }
static inline uint32_t part(uint32_t v, uint32_t k) { return ((((v & 0xff00ffu) * k) >> 7) & 0xff00ffu) | ((((v & 0xff00u) * k) >> 7) & 0xff00u); }
static inline uint32_t dim(uint32_t v, uint32_t k) { return ((((v & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((v & 0xff00u) * k) >> 8) & 0xff00u); }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256 - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
// 64 shades of one colour, from its shade to its shine; what the light misses goes violet
static void shades(uint32_t* D, int32_t r, int32_t g, int32_t b) {
  for (int32_t e = 0; e < KIND; e++) {
    const int32_t i = clip(e - PAD, 0, 63), k = imin(36 + i * 9 / 2, 256), z = 256 - k, hi = imax(i - 42, 0) * 9;
    D[e] = rgb(((r * k + 34 * z) >> 8) + (((255 - r) * hi) >> 8), ((g * k) >> 8) + (((255 - g) * hi) >> 8), ((b * k + 70 * z) >> 8) + (((255 - b) * hi) >> 8));
  }
}
static void ramp(uint32_t* D, const uint8_t* L, int32_t r, int32_t g, int32_t b) {
  for (int32_t e = 0; e < GN; e++) {
    const int32_t i = clip(e - 64, 0, 255), j = imin(i * 3 / 256, 2), f = i * 3 - j * 256;
    const uint8_t* K = L + 1 + j * 3;
    D[e] = rgb((((K[0] * (256 - f) + K[3] * f) >> 8) * r) >> 8, (((K[1] * (256 - f) + K[4] * f) >> 8) * g) >> 8, (((K[2] * (256 - f) + K[5] * f) >> 8) * b) >> 8);
  }
}

void setup() {
  if (px) return;
  uint8_t* m = (uint8_t*)PFMem::alloc((BED * 2 + MOST * 2 * SUIT + GN * 2) * 4 + N * TILES + SP * 2);
  if (!m) return;
  dye = (uint32_t*)m + BED * 2;
  G0 = dye + MOST * 2 * SUIT;
  G1 = G0 + GN;
  LAND = (uint8_t*)(G1 + GN);
  FLAT = LAND + N * TILES;
  RIDGE = FLAT + SP;
  // Bhaskara's sine
  for (int32_t a = 0; a < 1025; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)((a & 1023) < 512 ? v : -v);
  }
  for (int32_t i = 0; i < 1024; i++) {
    ROOT[i] = (int16_t)isqrt(i * 65536 / 384);
    PER[i] = (uint16_t)(65536 / (i * 8 + 4));
  }
  for (int32_t i = 0; i < 512; i++) FACE[i] = (uint8_t)(8 + (i < 256 ? isqrt(65536 - i * i) * 32 / 256 : 0));
  for (int32_t i = 0; i < 37; i++)
    for (int32_t j = 0; j < 64; j++) TONE[i][j] = (int8_t)(FACE[imin(iabs(j * 16 - 504), 511)] - (((j * 16 - 504) * (i - 18)) >> 8));
  for (int32_t i = 0, k = 0; i < ROWS; i++) {
    REST[i] = (int16_t)(16384 / (ROWS + 2 - i));
    const int32_t h = isqrt((80 - i) * 65536 / 80), f = imax(9 - i, 0), g = imax(6 - i, 0), wide = ((1090 * ((h * isqrt(h << 8)) >> 8)) >> 8) + 190 + ((f * f * 540) >> 7);
    THICK[i] = (int16_t)(wide - wide * g * g * g / 360);  // round where it starts
    KISS[i] = (int16_t)k;
    k += 65536 / imax((wide * 3) >> 2, 400);
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t x = (i & 15) * 2 - 15, y = (i >> 4) * 2 - 15, d = x * x + y * y;
    SUCKER[i] = d < 190 ? KIND * 2 : KIND;
    SUCKER[256 + i] = d < 40 ? KIND * 3 : d < 190 ? KIND * 2 : KIND;
  }
  for (int32_t i = 0; i < SP; i++) {
    const int32_t x = ((i & 63) - 32) * 64, y = ((i >> 6) - 32) * 64, d = isqrt(x * x + y * y), R = TEX * 64, w = iabs(angle(x, y) % 13107 - 6553), q = 256 - w * 256 / 6554, rim = (R * (106 + ((150 * q * q) >> 16))) >> 8;
    FLAT[i] = (uint8_t)clip(128 + (rim - d) * 256 / R, 0, 255);
    RIDGE[i] = (uint8_t)clip(128 - d * 55 / R + (q > 200 && (((d * 7) >> 8) & 1) ? 30 : 0), 40, 160);
  }
  tiles((int32_t*)m, (int32_t*)m + N, (int32_t*)m + N * 2);
  memset(m, 0, BED * 8);
  for (int32_t k = 0; k < MOST * 2; k++) worn[k] = -1;
  for (int32_t k = 0; k < MOST; k++) {
    Octo& o = oct[k];
    o.be = 49152;
    o.ph = 34;
    o.per = 70;
    o.front = FAR * 2;
    o.wait = 240 + k * 70;
    o.veil = FAR;
    o.tap = o.src = -1;
    for (int32_t i = 0; i < ARMS; i++) {
      Arm& A = o.arm[i];
      A.run = A.side = 1;
      A.q = A.q0 = A.q1 = 1500;
      A.w = (i * 9000 + k * 3000) & 65535;
    }
  }
  px = (uint32_t*)m + TOPS;
}

static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 16) % (uint32_t)m);
}

// ---- how it lives ----------------------------------------------------------
static int32_t mouth(const Octo& o, int32_t i) {  // where arm i leaves the head, in the world, and which way
  const int32_t a = (o.be + 32768 + (i * 2 - 7) * (FAN - ((k4 * (k4 < 0 ? 7000 : 24000)) >> 8)) / 14) & 65535, c = cosine(o.be), n = sine(o.be);
  bx = o.x - ((c * 4 * sc) >> 14) + ((cosine(a) * 5 * sc) >> 14);
  by = o.y - ((n * 4 * sc) >> 14) + ((sine(a) * 5 * sc) >> 14);
  return a;
}
// an arm lets go and picks somewhere else to hold
static void reach(Octo& o, int32_t i, bool quick) {
  Arm& A = o.arm[i];
  const int32_t a = (mouth(o, i) + rnd(8192) - 4096) & 65535, up = imax(k1, 0), in = imax(-k1, 0);
  int32_t far = LEN * (70 + rnd(90)) / 256;
  far = far * (256 - in * 190 / 256) / 256;
  far += (LEN - far) * up / 256;
  // most of the time it stays in the picture
  if (cnt == 1 && rnd(256) > up + 40) {
    const int32_t c = cosine(a), n = sine(a), x = bx - cx, y = by - cy;
    int32_t e = 200 * LED;
    if (c > 800) e = imin(e, (W * LED - x) * 64 / (c >> 8));
    if (c < -800) e = imin(e, x * 64 / (-c >> 8));
    if (n > 800) e = imin(e, (H * LED - y) * 64 / (n >> 8));
    if (n < -800) e = imin(e, y * 64 / (-n >> 8));
    far = imin(far, imax(e * 256 / sc - 6 * LED - rnd(8 * LED), 9 * LED));
  }
  const int32_t d = (far * sc) >> 8;
  A.px = bx + ((cosine(a) * (d >> 4)) >> 10) + o.vx * 24;
  A.py = by + ((sine(a) * (d >> 4)) >> 10) + o.vy * 24;
  A.t0 = A.th;
  A.b0 = A.b;
  A.t = 0;
  A.run = quick ? 22 + rnd(12) : 30 + rnd(34);
  A.hold = 40 + rnd(200);
  A.q0 = A.q;
  A.q1 = 1200 + rnd(1300) + in * 2;
  A.far = far;
}
static void taste(Octo& o, int32_t c, int32_t i, int32_t where) {
  o.old = o.now;
  o.now = c;
  o.src = i;
  o.at = where;
  o.front = 0;
  o.wait = 150 + rnd(200);
}
// a colour that stands out here and that nobody wears
static int32_t suit() {
  int32_t j = rnd(5);
  for (int32_t i = 0; i < 5; i++, j = (j + 1) % 5) {
    const int32_t c = SUITS[ground_ * 5 + j];
    bool ok = true;
    for (int32_t m = 0; m < cnt; m++)
      if (oct[m].now == c) ok = false;
    for (int32_t m = 0; m < STARS; m++)
      if (star[m].big && !star[m].wan && star[m].c == c) ok = false;
    if (ok) break;
  }
  return SUITS[ground_ * 5 + j];
}
// the nearest starfish an arm can get to
static bool hunt(Octo& o) {
  int32_t who = -1, near = 1 << 30;
  for (int32_t k = 0; k < STARS; k++) {
    const Star& S = star[k];
    if (S.big < 256 || S.wan || S.c == o.now) continue;
    const int32_t dx = (S.x - o.x) >> 4, dy = (S.y - o.y) >> 4, d = isqrt(dx * dx + dy * dy) * 4096 / sc;
    if (d > 20 * LED && d < 66 * LED && d < near) near = d, who = k;
  }
  if (who < 0) return false;
  const Star& S = star[who];
  int32_t arm = 0, off = 1 << 30;
  for (int32_t i = 0; i < ARMS; i++) {
    const int32_t a = mouth(o, i), w = iabs(i16(angle(S.x - bx, S.y - by) - a));
    if (w < off) off = w, arm = i;
  }
  if (off > 9000) return false;
  Arm& A = o.arm[arm];
  A.px = S.x;
  A.py = S.y;
  A.t0 = A.th;
  A.b0 = A.b;
  A.t = 0;
  A.run = 34;
  A.hold = 110 + rnd(80);
  A.q0 = A.q;
  A.q1 = 2400;
  A.far = near;
  o.tap = arm;
  o.prey = who;
  return true;
}
static void life(Octo& o, int32_t k) {
  // it goes where the picture goes, and overshoots
  const int32_t seat = (cnt - 1) * 10 + k * 2;
  const bool one = cnt == 1;
  const int32_t tx = cx + SEATS[seat] * LED + (one ? ax - ((cosine(o.be) * 11 * sc) >> 14) : 0) + ((sine((int32_t)(t * (uint32_t)(71 + k * 17) + (uint32_t)(k * 9000))) * sc) >> 11);
  const int32_t ty = cy + (one ? sy + ay : SEATS[seat + 1] * LED) + ((sine((int32_t)(t * (uint32_t)(53 + k * 13) + (uint32_t)(k * 21000))) * sc) >> 11);
  const int32_t ox = o.vx;
  o.vx += (((tx - o.x) * 5) >> 9) - (((o.vx - vx) * 26) >> 8);
  o.vy += (((ty - o.y) * 5) >> 9) - (((o.vy - vy) * 26) >> 8);
  // the stroke: shut quickly, glide, and open
  const bool stroke = sw > 100;
  if (stroke) {
    o.ph++;
    if (o.ph >= o.per) o.ph = 0, o.per = 62 + rnd(26);
    if (o.ph < 14) o.vy -= 30, o.vx += ((vx - o.vx) * 20) >> 8;
  }
  const int32_t shut = o.ph < 14 ? ease(o.ph * 256 / 14) : o.ph < 34 ? 256 : 256 - ease(imin((o.ph - 34) * 256 / 28, 256));
  o.shut += (((stroke ? shut : 0) - o.shut) * 60) >> 8;
  o.x += o.vx;
  o.y += o.vy;
  // the mantle leans back from where it is going and wobbles
  const int32_t lean = clip((o.vx * 34 * (256 - sw)) >> 8, -5200, 5200) + ((sine((int32_t)(t * 47u + (uint32_t)(k * 14000))) * 5) >> 4) + ((o.vx * 40 * sw) >> 8);
  const int32_t sit = ((k & 1 ? -turn : turn) >> (one ? 0 : 1)) * (256 - sw) / 256;
  o.bv += (((49152 + sit + clip(lean, -7000, 7000) - o.be) * 5) >> 8) - ((o.bv * 40) >> 8);
  o.be += o.bv;
  o.bend += ((clip((ox - o.vx) * 90 + o.bv * 3, -2600, 2600) - o.bend) * 24) >> 8;
  for (int32_t i = 0; i < ARMS; i++) {
    Arm& A = o.arm[i];
    const int32_t a = mouth(o, i);
    // away from the ground they trail behind it
    if (sw > 0) {
      const int32_t open = 256 - o.shut;
      A.sth = (o.be + 32768 + (i * 2 - 7) * (4200 + open * 74) / 14) & 65535;
      A.sb = LEN - LEN * open * (150 - ((imax(k1, 0) * 110) >> 8)) / 65536 - LEN * imax(-k1, 0) * 110 / 65536;
    }
    if (sw > 128 && mode == 1) A.loose = 1;
    else if (A.loose) A.loose = 0, A.th = i16(A.sth), A.b = A.sb, reach(o, i, true);
    if (!A.loose) {
      const int32_t dx = A.px - bx, dy = A.py - by, d = isqrt((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4)) * 4096 / sc, w = angle(dx, dy);
      if (A.t < A.run) {
        A.t++;
        const int32_t e = ease(A.t * 256 / A.run);
        A.th = A.t0 + ((i16(w - A.t0) * e) >> 8);
        A.b = A.b0 + (((d - A.b0) * e) >> 8) - ((((imin(A.b0, d) >> 1) * ((e * (256 - e)) >> 8)) >> 8) * 3);
        A.q = A.q0 + (((A.q1 - A.q0) * e) >> 8);
      } else {
        A.th = i16(w);
        A.b = d;
        if (--A.hold < 0 || iabs(i16(w - a)) > 9000 || d > LEN || d > A.far + 9 * LED || d < (A.far >> 1)) reach(o, i, false);
      }
    }
    A.w = (A.w + 190 + i * 13 + ((sw * 260) >> 8)) & 65535;
    A.side = i < 4 ? 1 : -1;
  }
  // the skin: what an arm touches it tastes, and the colour of it runs in along that arm and all over
  if (o.tap >= 0) {
    const Arm& A = o.arm[o.tap];
    if (A.loose) o.tap = -1;
    else if (A.t >= A.run) {
      Star& S = star[o.prey];
      if (S.big > 200 && !S.wan) taste(o, S.c, o.tap, A.b >> 8), S.wan = 1;
      o.tap = -1;
    }
  }
  if (o.front < FAR * 2) o.front += o.front < o.at ? 1 : 2;
  else if (o.tap < 0 && --o.wait < 0) {
    if (o.hid) o.hid = 0, o.wait = 60;
    else if (o.wait == -1 && !sw && k3 > -200 && rnd(6) == 0) o.hid = 1, o.wait = 170 + rnd(130);
    else if (sw || !hunt(o)) {
      if (o.wait < -300) taste(o, suit(), -1, 0);
    }
  }
  if (o.hid && sw) o.hid = 0, o.wait = 60;
  o.veil += clip((o.hid ? -8 : FAR) - o.veil, -3, 3);
}
// starfish open where nobody sits, and when they have been tasted they go
static void sea() {
  for (int32_t k = 0; k < STARS; k++) {
    Star& S = star[k];
    if (S.big) {
      const int32_t y = (S.y - cy) >> 8, x = (S.x - cx) >> 8;
      if (S.wan && S.wan < 256) S.wan = imin(S.wan + 6, 256);
      if (S.wan == 256 && --S.wait < 0) S.grow = -5;
      if (y > H + 10 || y < -10 || x < -10 || x > W + 10) S.big = S.grow = 0, S.wait = 40 + rnd(60);
      S.big = clip(S.big + S.grow, 0, 256);
      if (!S.big) S.wait = 40 + rnd(90);
      S.rot = (S.rot + 20) & 65535;
    } else if (--S.wait < 0) {
      const int32_t x = 6 + rnd(W - 12), y = 8 + rnd(H - 16);
      bool ok = true;
      for (int32_t m = 0; m < cnt; m++) {
        const int32_t dx = x - ((oct[m].x - cx) >> 8), dy = y - ((oct[m].y - cy) >> 8), lim = (22 * sc) >> 8;
        if (dx * dx + dy * dy < lim * lim || (iabs(dx) < lim && dy < 0 && dy > -2 * lim)) ok = false;
      }
      for (int32_t m = 0; m < STARS; m++)
        if (m != k && star[m].big) {
          const int32_t dx = x - ((star[m].x - cx) >> 8), dy = y - ((star[m].y - cy) >> 8);
          if (dx * dx + dy * dy < 400) ok = false;
        }
      if (ok) {
        S.c = suit();
        S.x = cx + x * LED;
        S.y = cy + y * LED;
        S.big = 1;
        S.grow = 7;
        S.wan = 0;
        S.wait = 60 + rnd(60);
        S.rot = rnd(65536);
      }
    }
  }
}
static void land() {  // somewhere else, coming in from the top; all of them before any comes back
  uint32_t* G = G0;
  G0 = G1;
  G1 = G;
  T0 = T1;
  if (bag == 255) bag = 1 << ground_;
  do ground_ = rnd(LANDS_N);
  while ((bag >> ground_) & 1);
  bag |= 1 << ground_;
  const uint8_t* L = LANDS[ground_];
  const int32_t tile = rnd(3) ? L[0] : rnd(TILES), y = rnd(H), x = rnd(W), sun = rnd(3);
  const int32_t r = 140 + rnd(116), g = 140 + rnd(116), b = 140 + rnd(116);
  T1 = tile * N + y * W + x;
  ramp(G, L, sun == 0 ? 256 : r, sun == 1 ? 256 : g, sun == 2 ? 256 : b);
  edge = cy - 10 * LED;
  // how it will sit there, and how near
  turn = rnd(26000) - 13000;
  ax = rnd(12 * LED) - 6 * LED;
  ay = rnd(26 * LED) - 8 * LED;
  far_ = 214 + rnd(80);
}
static void cue() {
  // the knob makes the walks shorter and the swims longer
  if (--left < 0) {
    if (mode == 0) mode = 1, left = 130 + rnd(60), land();
    else mode = 0, left = 620 + rnd(420), hd = rnd(65536);
  }
  if (k4 > 170 && mode == 0) left = imin(left, 0);
  if (k4 > 170 && mode == 1 && left < 40) left = 420 + rnd(200), land();
  if (k4 < -60 && mode == 0) left = imax(left, 60);
  sw = clip(sw + (mode ? 10 : -7), 0, 256);
  // the picture walks with them, and stops and looks
  hd = (hd + (sine((int32_t)(t * 37u)) >> 8)) & 65535;
  const int32_t go = imax(sine((int32_t)(t * 83u)) * 26 / 16384 + 14, 0), slow = 256 - imin(imax(-k4, 0) * 2, 256);
  const int32_t wx = mode ? sine((int32_t)(t * 60u)) >> 9 : (((cosine(hd) * go) >> 14) * slow) >> 8, wy = mode ? -170 : (((sine(hd) * go) >> 14) * slow) >> 8;
  fx += ((wx * 16 - fx) * 10) >> 8;
  fy += ((wy * 16 - fy) * 10) >> 8;
  vx = fx >> 4;
  vy = fy >> 4;
  cx += vx;
  cy += vy;
}
// how many and how near
static void crowd(bool jump) {
  const int32_t k = k2, n = k < 640 ? 1 : k < 800 ? 2 : k < 896 ? 3 : k < 976 ? 4 : 5;  // 256 to a step of the knob
  const int32_t want = k < 512 ? 246 + (512 - k) * 210 / 512 : k < 640 ? 246 - (k - 512) * 22 / 128 : 190 - (k - 640) * 80 / 384, seat = k < 512 ? 54 * LED + (512 - k) * 12 * LED / 512 : 54 * LED;
  if (jump) zoom = far_, sc = (want * zoom) >> 8, sy = seat;
  else {
    if (t & 1) zoom += clip(far_ - zoom, -1, 1);
    sc += clip(((want * zoom) >> 8) - sc, -3, 3);
    sy += clip(seat - sy, -60, 60);
  }
  for (int32_t i = cnt; i < n; i++) {  // newcomers swim in from the side
    Octo& o = oct[i];
    const int32_t at_ = (n - 1) * 10 + i * 2;
    o.x = cx + (jump ? SEATS[at_] * LED : SEATS[at_] > 32 ? 110 * LED : -46 * LED);
    o.y = cy + (n > 1 ? SEATS[at_ + 1] * LED : sy);
    o.vx = o.vy = 0;
    cnt = imax(cnt, i + 1);
    o.old = o.now = suit();
    o.front = FAR * 2;
    for (int32_t a = 0; a < ARMS; a++) {
      o.arm[a].th = i16(mouth(o, a));
      o.arm[a].b = 20 * LED;
      reach(o, a, true);
    }
  }
  cnt = n;
}
static void home(int32_t dx, int32_t dy) {
  cx += dx;
  cy += dy;
  edge += dy;
  for (Star& S : star) S.x += dx, S.y += dy;
  for (Octo& o : oct) {
    o.x += dx;
    o.y += dy;
    for (Arm& A : o.arm) A.px += dx, A.py += dy;
  }
}
static void tick() {
  if (iabs(cx) > ROUND || iabs(cy) > ROUND) home(cx > ROUND ? -ROUND : cx < -ROUND ? ROUND : 0, cy > ROUND ? -ROUND : cy < -ROUND ? ROUND : 0);
  crowd(false);
  cue();
  sea();
  for (int32_t k = 0; k < cnt; k++) life(oct[k], k);
  t++;
}

void update(float dt, const InputFrame& input) {
  if (!px) return;
  PFParams::apply(input, 0, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &companyK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &moodK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &swimK, -1.0f, 1.0f, 2.0f / 48.0f);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  if (half) return;  // nothing moves until the other half of the picture is there
  k1 = clip(PFMath::ifloor(reachK * 256.0f), -256, 256);
  k2 = clip(PFMath::ifloor(companyK * 256.0f), 0, 1024);
  k3 = clip(PFMath::ifloor(moodK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(swimK * 256.0f), -256, 256);
  if (!ready) {
    ready = true;
    rs = esp_random();
    if (!rs) rs = 1;
    t = (uint32_t)rnd(65536);
    land();
    edge = cy + 2 * H * LED;
    hd = rnd(65536);
    left = 500 + rnd(300);
    crowd(true);
    for (int32_t i = 0; i < 90; i++) tick();
  }
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// ---- how it looks ----------------------------------------------------------
// from the front to the back: eyes, heads, arms, webs, over a bed with the starfish on it
#define ELBOWS_INLINE static inline __attribute__((always_inline))
// what one part of one of them is painted with
struct Skin {
  const uint32_t* D;
  uint32_t id;
  int32_t lane, from, at, front, crawl, bare, loud, inv, spin;
  bool tip, sweep, odd;
};
static Skin skin(const Octo& o, int32_t k, int32_t id, int32_t from, bool tip) {
  Skin K;
  K.D = dye + k * 2 * SUIT + PAD;
  K.id = (uint32_t)(128 + k * 16 + id);
  K.from = from;
  K.at = o.at;
  K.front = o.front;
  K.crawl = o.front * 40;
  K.bare = imin(o.veil, k3 < 0 ? (256 + k3) * 104 / 256 - 8 : FAR);
  K.loud = k3 > 0 ? (256 - k3) * 104 / 256 - 8 : FAR * 2;
  K.inv = 65536 / sc;
  K.spin = 32 + (k * 16 + id) * 11;
  K.lane = (k * 16 + id) * 5;
  K.tip = tip;
  K.sweep = o.front < FAR * 2;
  K.odd = K.sweep || K.bare < FAR || K.loud < FAR;
  return K;
}
// a share a, of 256, of the LED at F goes to v: from what is left of the bed there
template <bool SMALL = false>
ELBOWS_INLINE void put(uint32_t* F, uint32_t id, uint32_t v, int32_t a) {
  const uint32_t q = *F, b = F[BED];
  if (!SMALL && a == 256 && q >= FREE) {
    *F = v;
    F[BED] = b + (id << 24);
    return;
  }
  const uint32_t k = ((q >> 24) * (uint32_t)a) >> 8;
  *F = q - (k << 24) - part(b, k) + part(v, k);
  F[BED] = b + ((id << 24) & -(uint32_t)((a >= 128) & (b < HOLD)));  // the further to the front the smaller
}
// the skin of the LED at F: how light l, which of the five colours, and where on the part it is
template <bool SMALL = false, bool PLAIN = false>
ELBOWS_INLINE void cover(uint32_t* F, const Skin& K, int32_t a, int32_t l, int32_t kind, int32_t sl, int32_t grain) {
  const uint32_t up = F[BED - 2 * RUN - 1];
  // what is over it keeps the light off
  if (SMALL) l -= ((l >> 1) + (l & 1) + 1) & -(int32_t)((up >> 24) - 1 < K.id - 1);
  else if (up >= HOLD && (up >> 24) < K.id) l = (l >> 1) - 1;
  if (!PLAIN && K.odd) {
    const int32_t sp = sl >> 8, out = K.from + sp + (grain >> 5);
    if (!kind && out > K.loud && (((sl + K.crawl) >> 11) & 1)) kind = KIND * 4;
    if (out > K.bare) return put<SMALL>(F, K.id, dim(F[BED], (uint32_t)clip(110 + l * 4, 110, 256)), a);  // the bed, as dark as it is round
    if (K.sweep && (K.tip ? iabs(K.at - sp) + (grain >> 5) : K.at + out) >= K.front) kind += SUIT;
  }
  put<SMALL>(F, K.id, K.D[kind + l], a);
}
// Where an arm crosses line q, upright if it goes sideways there and level if it does not: the LEDs of that line, round mid.
// SMALL: too small for a grain and for one sucker from the next. PLAIN: and one skin all over.
template <bool SMALL, bool PLAIN>
ELBOWS_INLINE void rung(const Skin& K, int32_t q, int32_t mid, int32_t r, bool flat, int32_t sec, int32_t C, int32_t S, int32_t way, int32_t at_) {
  const int32_t wide = ((r + 128) * sec) >> 12, a0 = imax((mid - wide + 255) >> 8, flat ? ya : 0), a1 = imin((mid + wide) >> 8, flat ? yb : W - 1);
  if (q < (flat ? 0 : ya) || q > (flat ? W - 1 : yb) || a0 > a1) return;
  const int32_t per = PER[r >> 3], dU = (flat ? C : -S) * way * per, dL = (flat ? S : C) * K.inv, whole = 255 - ((per * 9) >> 4);  // no further across than this it takes all of an LED
  const int32_t under = 40 + imax(15 - (at_ >> 8), 0) * 18, go = flat ? RUN : 1;
  const int8_t* tone = TONE[((C * 15 - S * 9) >> 14) * way + 18] + 32;  // how light it is across
  const uint16_t* cup = SMALL ? nullptr : r > 1450 ? SUCKER + 256 : r > 330 ? SUCKER : nullptr;
  const uint8_t* row = LAND + 3 * N + (((at_ >> 7) + K.lane) & 127) * W + 32;
  const uint32_t id = K.id;
  int32_t U = ((a0 * 256 - mid) * dU) >> 8, L = PLAIN ? 0 : (a0 * 256 - mid) * (dL >> 8);
  uint32_t* F = px + (flat ? a0 * RUN + q : q * RUN + a0);
  for (const uint32_t* end = F + (a1 - a0) * go; F <= end; F += go, U += dU, L += PLAIN ? 0 : dL) {
    if (*F < HOLD) continue;
    const int32_t u = U >> 14, a = !SMALL && iabs(u) <= whole ? 256 : imin((((256 - iabs(u)) * r) >> 8) + 128, 256);
    if (a <= 0) continue;
    int32_t l = tone[u >> 4], kind = 0, grain = 128;
    if (SMALL) {
      const int32_t below = -(int32_t)(u > under);
      l += (24 + ((l * 5) >> 3) - l) & below;
      kind = (KIND * 2) & below;
    } else if (u > under) {
      kind = KIND;
      l = 24 + ((l * 5) >> 3);
      if (cup) {
        const int32_t sl = at_ + (L >> 14), m = clip(sl >> 8, 0, ROWS - 2), ph = KISS[m] + (((KISS[m + 1] - KISS[m]) * (sl & 255)) >> 8);
        kind = cup[(imax((imin(u, 256) - 64) * 21, 0) >> 8) * 16 + ((ph & 255) >> 4)];
      }
    } else grain = row[u >> 4], l += (grain - 120) >> 4;
    cover<SMALL, PLAIN>(F, K, a, l, kind, at_ + (L >> 14), grain);
  }
}
// The head and the mantle, through its nodes, whose width changes quickly. Every LED belongs to the piece between the two
// cuts it lies between, and a row of a piece goes from one of its four sides to another: an edge is where it crosses the
// row, 2^18 to an LED, and how far it moves in a row.
struct Side {
  int32_t e, m;
};
static inline Side side(int32_t X, int32_t Y, int32_t nx, int32_t ny, int32_t y) {
  if (iabs(nx) < STEEP) return {0, 0};
  const int32_t m = -ny * 1024 / nx;
  return {X * 1024 + (y * 256 - Y) * m, m * 256};
}
static void bulb(const Skin& K_, int32_t nn) {
  const Skin K = K_;
  for (int32_t j = 0; j < nn - 1; j++) {
    const int32_t X = NX[j], Y = NY[j], X1 = NX[j + 1], Y1 = NY[j + 1], C = NC[j], S = NS[j], b = j ? j - 1 : 0, e = j < nn - 2 ? j + 1 : j, r0 = NR[j], r1 = NR[j + 1], at_ = NA[j], thick = imax(r0, r1) + 128;
    const int32_t kink = imax(iabs((NC[b] * S - NS[b] * C) >> 14), iabs((NC[e] * S - NS[e] * C) >> 14)), wy = (iabs(C) * thick + iabs(S) * ((thick * kink) >> 14)) >> 14;
    const int32_t y0 = imax((imin(Y, Y1) - wy + 255) >> 8, ya), y1 = imin((imax(Y, Y1) + wy) >> 8, yb);
    if (y0 > y1 || imin(X, X1) - thick * 2 >= W * LED || imax(X, X1) + thick * 2 < 0) continue;
    // the cut it starts at, the cut it ends at, and its two long sides
    const int32_t nx0 = (NC[b] + C) >> 1, ny0 = (NS[b] + S) >> 1, nx1 = (NC[e] + C) >> 1, ny1 = (NS[e] + S) >> 1;
    Side s0 = side(X, Y, nx0, ny0, y0), s1 = side(X1, Y1, nx1, ny1, y0), s2 = side(X, Y, S, -C, y0);
    const int32_t wide = iabs(S) >= STEEP ? (thick << 14) / iabs(S) * 1024 : 0;
    const int32_t slope = (r1 - r0) * 256 / ND[j], norm = 65536 / isqrt(65536 + slope * slope), light = (C * 15 - S * 9) >> 14;
    for (int32_t y = y0; y <= y1; y++, s0.e += s0.m, s1.e += s1.m, s2.e += s2.m) {
      const int32_t dy = y * 256 - Y;
      int32_t lo = 0, hi = W - 1;
      if (nx0 >= STEEP) lo = imax(lo, (s0.e + 262143) >> 18);
      else if (nx0 <= -STEEP) hi = imin(hi, s0.e >> 18);
      else if (dy * ny0 < 0) continue;
      if (nx1 >= STEEP) hi = imin(hi, (s1.e - 1) >> 18);
      else if (nx1 <= -STEEP) lo = imax(lo, (s1.e >> 18) + 1);
      else if ((y * 256 - Y1) * ny1 >= 0) continue;
      if (wide) lo = imax(lo, (s2.e - wide + 262143) >> 18), hi = imin(hi, (s2.e + wide) >> 18);
      if (lo > hi) continue;
      int32_t al = (lo * 256 - X) * C + dy * S, ac = dy * C - (lo * 256 - X) * S;
      uint32_t* F = px + y * RUN + lo;
      for (const uint32_t* end = F + hi - lo; F <= end; F++, al += C * 256, ac -= S * 256) {
        if (*F < HOLD) continue;
        const int32_t along = al >> 14, across = ac >> 14, r = r0 + ((along * slope) >> 8), a = imin((((r - iabs(across)) * norm) >> 8) + 128, 256);
        if (a <= 0) continue;
        const int32_t u = clip((across * PER[clip(r >> 3, 0, 1023)]) >> 8, -256, 256), sl = at_ + ((along * K.inv) >> 8), grain = LAND[3 * N + (((sl >> 7) + K.lane) & 127) * W + (((across >> 7) + K.spin) & 63)];
        cover(F, K, a, FACE[iabs(u)] - ((u * light) >> 8) + ((grain - 120) >> 4), 0, sl, grain);
      }
    }
  }
}
static void node(int32_t j, int32_t x, int32_t y, int32_t r, int32_t h, int32_t at_) {
  NX[j] = x;
  NY[j] = y;
  NR[j] = r;
  NC[j] = cosine(h);
  NS[j] = sine(h);
  NA[j] = at_;
}
// An arm, walked from the head to its tip a line of LEDs at a time, and straight on until it has turned by this much, a big one less and a small one more.
constexpr int32_t KINK = 1100;
template <bool SMALL, bool PLAIN>
static void walk(const Arm& A, const Skin& K_, int32_t a) {
  const Skin K = K_;
  const int32_t th = A.loose ? A.sth : A.th + ((i16(A.sth - A.th) * sw) >> 8), b = imax(A.loose ? A.sb : A.b + ((((A.sb - A.b) >> 4) * sw) >> 4), 4 * LED), way = A.side;
  const int32_t most = imin((b * 3) >> 1, 8000), bow = clip(i16(a - th) >> 1, -most, most), bend = bow * 512 / b, wave = 1500 + ((sw * 1500) >> 8), tight = A.q * 11, kink = (KINK << 16) / sc;  // no tighter a bend than it is thick
  int32_t x = bx - cx, y = by - cy, hc = th - bow, q = 0, mid = 0, dir = 0, slope = 0, sec = 0, r = 0, C = 0, S = 0;
  bool flat = false, filled = false;
  for (int32_t s = 0;;) {
    const int32_t m = imin(s >> 8, ROWS - 2), taper = THICK[m + 1] - THICK[m];
    const int32_t h = (s < b ? th + bow - ((bend * s) >> 8) : hc) + ((((((sine((s * 5 - A.w) & 65535) * wave) >> 14) * imin(s, 20 * LED)) >> 8) * 13) >> 8);
    const int32_t c1 = cosine(h), s1 = sine(h);
    const bool want = iabs(c1) * (flat ? 9 : 8) > iabs(s1) * (flat ? 8 : 9);
    int32_t n = (r * 3) >> 10, z = s, step = 0, dr = 0;
    if (dir && want != flat && !filled && n) {
      // the corner where it goes over from lines of one kind to lines of the other
      filled = true;
      q += dir;
      mid += slope;
    } else {
      r = imax(((THICK[m] + ((taper * (s & 255)) >> 8)) * sc) >> 8, 150);
      // the end of it, or what is left of it cannot get back to where it shows
      if (s >= LEN || imax(imax(x - W * LED, y - (yb + 1) * LED), imax(-x, ya * LED - y)) > r + 2 * LED + (((LEN - s) * sc) >> 8)) return;
      C = c1;
      S = s1;
      const int32_t c = want ? C : S, to = c < 0 ? -1 : 1, X = want ? x : y;
      q = want != flat || dir != to ? (to > 0 ? (X + 255) >> 8 : X >> 8) : q + to;
      dir = to;
      flat = want;
      filled = false;
      sec = (1 << 26) / iabs(c);
      slope = ((want ? S : C) * sec) >> 18;  // from one line to the next
      step = ((sec >> 4) * K.inv) >> 8;
      const int32_t d = q * LED - X, turn = s < b ? iabs(bend) : (((tight * REST[m]) >> 14) * imin((s - b) >> 3, 256)) >> 8;  // the further out the tighter
      n = clip(kink / ((turn + (wave >> 3)) * step), 1, s < 5 * LED ? 1 : 6);
      z += (iabs(d) * step) >> 8;
      const int32_t end = z + (n - 1) * step;
      mid = (want ? y : x) + ((d * dir * slope) >> 8);
      dr = r > 150 ? (((taper * sc) >> 8) * step) >> 8 : 0;
      x = want ? (q + (n - 1) * dir) * LED : mid + (n - 1) * slope;
      y = want ? mid + (n - 1) * slope : (q + (n - 1) * dir) * LED;
      if (s >= b) hc += way * ((turn * (end - s)) >> 8);
      s = imin(end, LEN);
    }
    for (;;) {
      rung<SMALL, PLAIN>(K, q, mid, r, flat, sec, C, S, way, imin(z, LEN - 1));
      if (!--n) break;
      q += dir;
      mid += slope;
      z += step;
      r = imax(r + dr, 150);
    }
  }
}
static void arm(const Octo& o, int32_t k, int32_t i, int32_t id) {
  const Skin K = skin(o, k, id, 8, i == o.src);
  const int32_t a = mouth(o, i);
  if (sc >= 170) walk<false, false>(o.arm[i], K, a);
  else if (K.odd) walk<true, false>(o.arm[i], K, a);
  else walk<true, true>(o.arm[i], K, a);
}
static inline int32_t near(int32_t d2, int32_t inv, int32_t R) { return (ROOT[imin((d2 * inv) >> 16, 1023)] * R) >> 8; }  // the root of it, 256ths of an LED
static void eye(const Octo& o, const Skin& K, int32_t x, int32_t y) {  // the pupil stays level whichever way the head leans
  const int32_t R = ((860 * sc) >> 8) + 128, r = (640 * sc) >> 8, my = (y + 128) & -256, thin = imax((R * 38) >> 8, 130), inv = (384 << 16) / ((R >> 4) * (R >> 4)), li = 65536 / R;
  const uint32_t *D = K.D + KIND + (o.front > o.at + 8 ? 0 : SUIT), gold = o.now == 2 ? 0x9cf0ff : 0xffc828;
  for (int32_t qy = imax((my - R + 255) >> 8, ya); qy <= imin((my + R) >> 8, yb); qy++)
    for (int32_t qx = imax((x - R + 255) >> 8, 0); qx <= imin((x + R) >> 8, W - 1); qx++) {
      const int32_t dx = qx * 256 - x, dy = qy * 256 - my, d = near((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4), inv, R), a = imin(R - d, 256);
      if (a <= 0) continue;
      const int32_t slit = (clip(thin + 128 - iabs(dy), 0, 256) * clip(((r * 210) >> 8) + 128 - iabs(dx), 0, 256)) >> 8, iris = clip(r + 128 - d, 0, 256);
      const uint32_t v = D[clip(38 - (((dx * 9 + dy * 15) * li) >> 16), 0, 63)];
      put(px + qy * RUN + qx, K.id, mix(v, mix(d > r - 60 ? 0x140a28u : gold, 0x08041cu, (uint32_t)slit), (uint32_t)iris), a);
    }
}
// the web they all grow out of
static void web(const Skin K, int32_t x, int32_t y, int32_t r) {
  const int32_t R = r + 128, inv = (384 << 16) / ((R >> 4) * (R >> 4)), li = 65536 / R;
  for (int32_t qy = imax((y - R + 255) >> 8, ya); qy <= imin((y + R) >> 8, yb); qy++)
    for (int32_t qx = imax((x - R + 255) >> 8, 0); qx <= imin((x + R) >> 8, W - 1); qx++) {
      uint32_t* F = px + qy * RUN + qx;
      if (*F < HOLD) continue;
      const int32_t dx = qx * 256 - x, dy = qy * 256 - y, d = near((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4), inv, R), a = imin(R - d, 256);
      if (a > 0) cover(F, K, a, 26 - (((dx * 9 + dy * 15) * li) >> 16), 0, d, 128);
    }
}
static void octopus(const Octo& o, int32_t k) {
  for (int32_t e = 0; e < 2; e++) {  // mixed again only when it wears something else
    const int32_t c = e ? o.old : o.now;
    if (worn[k * 2 + e] == c) continue;
    worn[k * 2 + e] = (int16_t)c;
    const uint8_t* S = SKINS[c];
    uint32_t* D = dye + (k * 2 + e) * SUIT;
    shades(D, S[0], S[1], S[2]);
    shades(D + KIND, S[3], S[4], S[5]);
    shades(D + KIND * 2, S[6], S[7], S[8]);
    shades(D + KIND * 3, S[3] >> 1, S[4] >> 1, S[5] >> 1);
    shades(D + KIND * 4, S[9], S[10], S[11]);
  }
  const int32_t x0 = o.x - cx, y0 = o.y - cy, c = cosine(o.be), n = sine(o.be);
  const Skin K = skin(o, k, 1, 0, false);
  // eyes, then the head and the mantle, then the arms from the outside in
  for (int32_t e = -1; e < 2; e += 2) eye(o, K, x0 + ((c * 5 * sc) >> 14) - ((n * e * 7 * sc) >> 14), y0 + ((n * 5 * sc) >> 14) + ((c * e * 7 * sc) >> 14));
  int32_t x = x0 - ((((c * 2112) >> 8) * sc) >> 14), y = y0 - ((((n * 2112) >> 8) * sc) >> 14), h = o.be, s = -1600;
  const int32_t puff = (sine((int32_t)(t * 420u + (uint32_t)(k * 9000))) >> 9) - ((o.shut * 34) >> 8), skip = sc < 170 ? 2 : 1;  // small ones by every other node
  int32_t nn = 0;
  for (int32_t j = 0; j < HEAD; j += skip, nn++) {
    int32_t step = 0;
    for (int32_t i = 1; i <= skip && j + i < HEAD; i++) step += BULB[j + i][0];
    const int32_t r = BULB[j][1] + (j > 7 ? (BULB[j][1] * puff) >> 8 : 0), d = (step * sc) >> 8;
    node(nn, x, y, (r * sc) >> 8, h, s);
    ND[nn] = d;
    x += (NC[nn] * d) >> 14;
    y += (NS[nn] * d) >> 14;
    s += step;
    if (j > 6) h += (o.bend * skip) >> 2;
  }
  bulb(K, nn);
  static const uint8_t ORDER[ARMS] = {7, 0, 6, 1, 5, 2, 4, 3};
  for (int32_t i = 0; i < ARMS; i++) arm(o, k, ORDER[i], i + 2);
  web(skin(o, k, 10, 8, false), x0 - ((c * 6 * sc) >> 14), y0 - ((n * 6 * sc) >> 14), ((3300 - o.shut * 5) * sc) >> 8);
}
// a starfish and its shadow, lying on the bed, from row ya to row yb
static inline int32_t inside(int32_t u, int32_t v, int32_t R) {
  return (uint32_t)(u | v) < 1048576u ? clip((((FLAT[(v >> 14) * 64 + (u >> 14)] - 128) * R) >> 8) + 128, 0, 256) : 0;
}
static void starfish(const Star& S) {
  const int32_t R = (((1700 * imax(sc, 170)) >> 8) * ease(S.big)) >> 8, x = S.x - cx, y = S.y - cy;
  if (R < 200) return;
  const uint8_t* T = SKINS[S.c];
  const int32_t wan = imin(S.wan, 256), r = (T[0] * (256 - wan) + 226 * wan) >> 8, g = (T[1] * (256 - wan) + 220 * wan) >> 8, b = (T[2] * (256 - wan) + 214 * wan) >> 8;
  const int32_t c = cosine(S.rot), n = sine(S.rot), li = 65536 / R, du = TEX * 256 * c / R, dv = TEX * 256 * n / R;
  const int32_t su = ((300 * c - 400 * n) >> 8) * TEX / R * 256, sv = ((300 * n + 400 * c) >> 8) * TEX / R * 256;
  const int32_t xa = imax((x - R - 128 + 255) >> 8, 0), xb = imin((x + R + 428) >> 8, W - 1);
  const int32_t y1 = imin((y + R + 528) >> 8, yb);
  for (int32_t qy = imax((y - R - 128 + 255) >> 8, ya); qy <= y1; qy++) {
    const int32_t dy = qy * 256 - y;
    int32_t dx = xa * 256 - x, u = ((dx * c - dy * n) >> 8) * TEX / R * 256 + 524288, v = ((dx * n + dy * c) >> 8) * TEX / R * 256 + 524288;
    uint32_t* B = px + BED + qy * RUN;
    for (int32_t qx = xa; qx <= xb; qx++, dx += 256, u += du, v += dv) {
      const int32_t a = inside(u, v, R), low = a < 256 ? inside(u - su, v - sv, R) : 0;
      uint32_t q = B[qx];
      if (low) q = dim(q, 256 - ((low * 90) >> 8));
      if (a) {
        const int32_t l = clip(RIDGE[(v >> 14) * 64 + (u >> 14)] * 2 - (((dx * 9 + dy * 15) * li) >> 14), 90, 330);
        q = mix(q, rgb(imin((r * l) >> 8, 255), imin((g * l) >> 8, 255), imin((b * l) >> 8, 255)), (uint32_t)a);
      }
      B[qx] = q;
    }
  }
}
// one row of a ground, between its LEDs as the picture is, 256 to a step
static void line(int32_t T, int32_t y, int32_t* D) {
  const int32_t O = T & (N - 1), u = (cx & 255) >> 4, v = (cy & 255) >> 4, z = 16 - v, x0 = (cx >> 8) + O;
  const uint8_t *r0 = LAND + T - O + ((y * W + O) & 8128), *r1 = LAND + T - O + (((y + 1) * W + O) & 8128);
  int32_t c = r0[x0 & 63] * z + r1[x0 & 63] * v;
  for (int32_t x = 0; x < W; x++) {
    const int32_t x1 = (x0 + x + 1) & 63, d = r0[x1] * z + r1[x1] * v;
    D[x] = c * 16 + (d - c) * u;
    c = d;
  }
}
// the sun through the waves: big soft patches that drift, worked out every 8 LEDs
static int32_t sun(int32_t x, int32_t y) {
  const uint32_t a = (uint32_t)(x * 700 + y * 390) + t * 61u, b = (uint32_t)(x * -910 + y * 520 + (sine((int32_t)((uint32_t)(y * 330) - t * 29u)) >> 1)) + t * 43u;
  return ((sine((int32_t)a) + sine((int32_t)b)) * 15) >> 5;
}
// the bed, from row ya to row yb
static void ground() {
  const int32_t gx = cx >> 8, gy = cy >> 8, rim = (edge - cy) >> 8;
  int32_t U[9], V[9], D[W], E[W];
  const uint8_t* M = LAND + 3 * N;
  uint32_t* B = px + BED + ya * RUN;
  for (int32_t y = ya; y <= yb; y++, B += RUN - W) {
    for (int32_t i = 0; i < 9; i++) {
      if (y & 7) U[i] += V[i];
      else U[i] = sun(gx + i * 8, gy + y), V[i] = (sun(gx + i * 8, gy + y + 8) - U[i]) >> 3;
    }
    // the new ground above its edge, the old one below, and both where the edge is
    const bool old = y >= rim - 8, fresh = y < rim + 8;
    if (old) line(T0, y + gy, D);
    if (fresh) line(T1, y + gy, E);
    if (old && fresh)
      for (int32_t x = 0; x < W; x++)
        if (y < rim + ((M[(x + gx) & 63] - 128) >> 4)) D[x] = E[x] + (int32_t)(G1 - G0) * 256;
    const int32_t* R = old ? D : E;
    const uint32_t* G = (old ? G0 : G1) + 64;
    for (int32_t i = 0; i < 8; i++) {
      const int32_t more = (U[i + 1] - U[i]) >> 3;
      int32_t lit = U[i];
      for (int32_t x = 0; x < 8; x++, lit += more) *B++ = G[(*R++ + lit) >> 8];
    }
  }
}

// the picture from row a to row b
static void paint(int32_t a, int32_t b) {
  ya = a;
  yb = b;
  ground();
  for (const Star& S : star)
    if (S.big) starfish(S);
  for (int32_t y = a; y <= b; y++) {
    uint32_t* F = px + y * RUN;
    for (int32_t x = 0; x < W; x++) F[x] = F[BED + x] | FREE;
  }
  for (int32_t k = 0; k < cnt; k++) octopus(oct[k], k);
  // Their shadows, where the bed is what shows: further off the further up they are. A row of them is two rows of lit[]
  // from further up, moved along.
  const int32_t s1 = 1 + ((sw * 5) >> 8), s2 = s1 + 1, up = 2 + ((sw * 9) >> 8);
  for (int32_t y = a; y <= b; y++) {
    uint32_t *F = px + y * RUN, p[2] = {0, 0}, q[2] = {0, 0};
    for (int32_t j = 0; j < 2; j++) {
      uint32_t m = 0;
      for (const uint32_t *B = F + BED + j * 32, *end = B + 32; B < end; B++) m = (m >> 1) | (*B & FREE);
      lit[y][j] = m;
    }
    if (y >= up) p[0] = lit[y - up][0] << s1, p[1] = (lit[y - up][1] << s1) | (lit[y - up][0] >> (32 - s1));
    if (y > up) q[0] = lit[y - up - 1][0] << s2, q[1] = (lit[y - up - 1][1] << s2) | (lit[y - up - 1][0] >> (32 - s2));
    for (int32_t j = 0; j < 2; j++)
      for (uint32_t m = (p[j] | q[j]) & ~lit[y][j]; m; m &= m - 1) {
        const int32_t i = __builtin_ctz(m);
        uint32_t* P = F + j * 32 + i;
        *P -= dim(P[BED], ((*P >> 24) * (((p[j] >> i) & 1) * 70 + ((q[j] >> i) & 1) * 60)) >> 7);
      }
  }
}
// One that swims is all new in every frame. Otherwise little of it moves far, or there are many of them: then a picture
// takes two frames, its upper half in the one and its lower half in the other, and shows when both are there.
void draw() {
  if (!px) return;
  const bool whole = !drawn || (cnt == 1 && sw > 0);
  if (half) paint(H / 2, H - 1);
  else if (whole) paint(0, H - 1);
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint32_t* F = px;
  for (int32_t y = 0; y < H; y++, F += RUN - W)
    for (int32_t x = 0; x < W; x++, F++) PFCanvas::setPixel(x, y, (uint8_t)(*F >> 16), (uint8_t)(*F >> 8), (uint8_t)*F);
  if (half || whole) half = false;
  else paint(0, H / 2 - 1), half = true;
  drawn = true;
  PFCanvas::present();
}
}  // namespace NoElbows
