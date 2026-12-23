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
// @COST@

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
constexpr int32_t MOST = 5, ARMS = 8, NODES = 63, STARS = 4, TILES = 5, LANDS_N = 8;
constexpr int32_t LED = 256;         // everything is in 256ths of an LED
constexpr int32_t LEN = 80 * LED;    // an arm
constexpr int32_t FAR = 140;         // further than any part of it is from its eyes, LEDs
constexpr int32_t FAN = 50800;       // the arms leave the head over this much of a turn
constexpr int32_t ROWS = 81, HEAD = 14, SUIT = 5 * 64, GN = 384, LIST = 4096;
constexpr int32_t ROUND = 1 << 24;   // so far out the ground is the same again
constexpr uint32_t FULL = 128;       // all of an LED free, in the top byte over its colour
constexpr uint32_t HOLD = 0x1000000;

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
static uint8_t FACE[257];                           // how light a round thing is there, of 64
static uint16_t PER[1024];                          // one over a radius, Q16, by every eighth one
static int16_t THICK[ROWS], KISS[ROWS];             // half an arm's width by LEDs along it, and how many suckers there are up to there, 256 to one
static uint8_t SUCKER[256];                         // a sucker in 16 by 16: 1 its rim, 2 its cup
// half the head and the mantle, every three LEDs up from the mouth
static const int16_t BULB[HEAD] = {1700, 1960, 2010, 1860, 1760, 1990, 2480, 2900, 3130, 3200, 3150, 2960, 2600, 2100};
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

static uint32_t* px = nullptr;  // what lies over the ground so far, and how much of the LED is still free
static uint32_t *bg, *dye, *G0, *G1;
static uint16_t *best, *list;
static uint8_t *LAND, *lay;

static Octo oct[MOST];
static Star star[STARS];
static int32_t NX[64], NY[64], NR[64], NC[64], NS[64], NL[64], NA[64];
static float reachK = 0.0f, companyK = 2.0f, moodK = 0.0f, swimK = 0.06f;
static int32_t k1, k2 = 512, k3, k4;
static uint32_t rs = 1, t, seed;
static bool ready = false;
static int32_t acc, cnt, sc = 256, sy = 54 * LED, cx, cy, fx, fy, vx, vy, bx, by, hd, mode, left, sw;
static int32_t ground_, bag, T0, T1, edge, turn, ax, ay, far_ = 256, zoom = 256, nl;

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
  for (int32_t i = 0; i < 64; i++) {
    const int32_t k = imin(36 + i * 9 / 2, 256), z = 256 - k, hi = imax(i - 42, 0) * 9;
    D[i] = rgb(((r * k + 34 * z) >> 8) + (((255 - r) * hi) >> 8), ((g * k) >> 8) + (((255 - g) * hi) >> 8), ((b * k + 70 * z) >> 8) + (((255 - b) * hi) >> 8));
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
  uint8_t* m = (uint8_t*)PFMem::alloc(N * 4 * 2 + (MOST * 2 * SUIT + GN * 2) * 4 + N * 2 + LIST * 2 + N + N * TILES);
  if (!m) return;
  bg = (uint32_t*)m + N;
  dye = bg + N;
  G0 = dye + MOST * 2 * SUIT;
  G1 = G0 + GN;
  best = (uint16_t*)(G1 + GN);
  list = best + N;
  lay = (uint8_t*)(list + LIST);
  LAND = lay + N;
  // Bhaskara's sine
  for (int32_t a = 0; a < 1025; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)((a & 1023) < 512 ? v : -v);
  }
  for (int32_t i = 0; i < 1024; i++) {
    ROOT[i] = (int16_t)isqrt(i * 65536 / 384);
    PER[i] = (uint16_t)(65536 / (i * 8 + 4));
  }
  for (int32_t i = 0; i <= 256; i++) FACE[i] = (uint8_t)(8 + isqrt(65536 - i * i) * 32 / 256);
  for (int32_t i = 0, k = 0; i < ROWS; i++) {
    const int32_t h = isqrt((80 - i) * 65536 / 80), f = imax(9 - i, 0);
    THICK[i] = (int16_t)(((1090 * ((h * isqrt(h << 8)) >> 8)) >> 8) + 190 + ((f * f * 540) >> 7));
    KISS[i] = (int16_t)k;
    k += 65536 / imax((THICK[i] * 3) >> 2, 400);
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t x = (i & 15) * 2 - 15, y = (i >> 4) * 2 - 15, d = x * x + y * y;
    SUCKER[i] = d < 40 ? 2 : d < 190 ? 1 : 0;
  }
  tiles((int32_t*)m, (int32_t*)bg, (int32_t*)best);  // best, list and lay lie end to end
  for (int32_t p = 0; p < N; p++) best[p] = 65535;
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
  px = (uint32_t*)m;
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
  o.veil += clip((o.hid ? 0 : FAR) - o.veil, -3, 3);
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
  const int32_t want = k < 512 ? 256 + (512 - k) * 200 / 512 : k < 640 ? 256 - (k - 512) * 30 / 128 : 190 - (k - 640) * 68 / 384, seat = k < 512 ? 54 * LED + (512 - k) * 12 * LED / 512 : 54 * LED;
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
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// ---- how it looks ----------------------------------------------------------
// the sun through the waves: big soft patches that drift, worked out every 8 LEDs
static inline int32_t sunny(int32_t x, int32_t y) {
  const uint32_t a = (uint32_t)(x * 700 + y * 390) + t * 61u, b = (uint32_t)(x * -910 + y * 520 + (sine((int32_t)((uint32_t)(y * 330) - t * 29u)) >> 1)) + t * 43u;
  return ((sine((int32_t)a) + sine((int32_t)b)) * 17) >> 9;
}
static void ground() {
  const int32_t gx = cx >> 8, gy = cy >> 8, u = (cx & 255) >> 4, v = (cy & 255) >> 4, rim = (edge - cy) >> 8;
  const int32_t c00 = (16 - u) * (16 - v), c10 = u * (16 - v), c01 = (16 - u) * v, c11 = u * v;
  int32_t U[9], V[9], E[W];
  for (int32_t x = 0; x < W; x++) E[x] = rim + ((LAND[3 * N + ((x + gx) & 63)] - 128) >> 4);  // where the new ground ends
  uint32_t* F = bg;
  for (int32_t y = 0; y < H; y++) {
    for (int32_t i = 0; i < 9; i++) {
      if (y & 7) U[i] += V[i];
      else U[i] = sunny(gx + i * 8, gy + y), V[i] = (sunny(gx + i * 8, gy + y + 8) - U[i]) >> 3;
    }
    int32_t lit = 0, more = 0;
    for (int32_t x = 0; x < W; x++) {
      if (!(x & 7)) lit = U[x >> 3], more = (U[(x >> 3) + 1] - lit) >> 3;
      else lit += more;
      const bool up = y < E[x];
      const int32_t O = up ? T1 : T0, T = O - (O & (N - 1)), x0 = (x + gx + O) & 63, x1 = (x0 + 1) & 63;
      const uint8_t *r0 = LAND + T + ((((y + gy) << 6) + O) & 8128), *r1 = LAND + T + ((((y + gy + 1) << 6) + O) & 8128);
      const int32_t l = (r0[x0] * c00 + r0[x1] * c10 + r1[x0] * c01 + r1[x1] * c11) >> 8;
      *F++ = (up ? G1 : G0)[l + (lit >> 4) + 64];
    }
  }
}
// a round thing at node j: which LEDs are nearest to it of all of its own kind
static void stamp(int32_t j) {
  const int32_t X = NX[j], Y = NY[j], r = NR[j], R = r + 128;
  const int32_t xa = imax((X - R + 255) >> 8, 0), xb = imin((X + R) >> 8, W - 1), ya = imax((Y - R + 255) >> 8, 0), yb = imin((Y + R) >> 8, H - 1);
  if (xa > xb || ya > yb) return;
  const int32_t r16 = r >> 4, inv = (384 << 16) / (r16 * r16), lim = (r16 + 8) * (r16 + 8);
  for (int32_t y = ya; y <= yb; y++) {
    const int32_t dy = (y * 256 - Y) >> 4, d0 = dy * dy;
    uint16_t* B = best + y * W;
    const uint32_t* F = px + y * W;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t dx = (x * 256 - X) >> 4, d = dx * dx + d0;
      if (d >= lim || F[x] < HOLD) continue;
      const int32_t key = (imin((d * inv) >> 16, 1022) << 6) | j, b = B[x];
      if (key < b) {
        if (b == 65535) {
          if (nl >= LIST) continue;
          list[nl++] = (uint16_t)(y * W + x);
        }
        B[x] = (uint16_t)key;
      }
    }
  }
}
static inline void put(int32_t p, uint32_t v, int32_t a, int32_t id) {
  const uint32_t q = px[p], k = ((q >> 24) * (uint32_t)a) >> 8;
  px[p] = q - k * HOLD + part(v, k);
  if (a >= 128 && !lay[p]) lay[p] = (uint8_t)id;
}
// everything the nodes of one part cover
static void paint(const Octo& o, int32_t k, int32_t id, int32_t nn, int32_t side, int32_t from, bool tip) {
  const int32_t inv = 65536 / sc, bare = imin(o.veil, k3 < 0 ? (256 + k3) * 104 / 256 - 8 : FAR), loud = k3 > 0 ? (256 - k3) * 104 / 256 - 8 : FAR * 2;
  const uint32_t* D = dye + k * 2 * SUIT;
  const uint8_t* M = LAND + 3 * N;
  for (int32_t i = 0; i < nl; i++) {
    const int32_t p = list[i], key = best[p], j = key & 63, r = NR[j], far = ROOT[key >> 6];
    best[p] = 65535;
    const int32_t a = imin(((r * (256 - far)) >> 8) + 128, 256);
    if (a <= 0) continue;
    const int32_t dx = (p & 63) * 256 - NX[j], dy = (p >> 6) * 256 - NY[j], per = PER[imin(r >> 3, 1023)];
    const int32_t across = (dy * NC[j] - dx * NS[j]) >> 14, along = (dx * NC[j] + dy * NS[j]) >> 14, u = clip((across * per) >> 8, -256, 256);
    const int32_t sl = NA[j] + ((along * inv) >> 8), sp = imax(sl >> 8, 0);
    int32_t l = FACE[iabs(u)] - ((u * NL[j]) >> 8);
    if (!side && j == nn - 1 && along > 0) l = FACE[imin(far, 256)] - (((dx * 9 + dy * 15) * per) >> 16);
    const int32_t grain = M[((sp * 2 + id * 5) & 127) * W + ((((across * inv) >> 15) + 32 + id * 11) & 63)];
    const int32_t out = from + sp + (grain >> 5), set = (tip ? iabs(o.at - sp) + (grain >> 5) : o.at + out) < o.front ? 0 : SUIT;
    int32_t kind = 0;
    if (side) {
      const int32_t w = u * side;
      if (w > 40 + imax(15 - sp, 0) * 18) {
        kind = 1;
        if (w > 64 && r > 330) {
          const int32_t m = imin(sp, ROWS - 2), ph = KISS[m] + (((KISS[m + 1] - KISS[m]) * (sl & 255)) >> 8), q = SUCKER[(((w - 64) * 21) >> 8) * 16 + ((ph & 255) >> 4)];
          if (q) kind = q == 2 && r > 1450 ? 3 : 2;
        }
      } else l += (grain - 128) >> 4;
    } else l += (grain - 110) >> 4;
    if (kind < 1 && out > loud && (((sl + o.front * 40) >> 11) & 1)) kind = 4;
    // what is over it keeps the light off
    const int32_t up = p - W * 2 - 1, q = up >= 0 && (p & 63) > 0 ? lay[up] : 0;
    if (kind && kind < 4) l = 24 + ((l * 5) >> 3);
    l = clip(q && q != id ? (l >> 1) - 1 : l, 0, 63);
    put(p, out > bare ? dim(bg[p], (uint32_t)imin(110 + l * 4, 256)) : D[set + kind * 64 + l], a, id);
  }
  nl = 0;
}
static void node(int32_t j, int32_t x, int32_t y, int32_t r, int32_t h, int32_t at_) {
  const int32_t c = cosine(h), n = sine(h);
  NX[j] = x;
  NY[j] = y;
  NR[j] = r;
  NC[j] = c;
  NS[j] = n;
  NA[j] = at_;
  NL[j] = (c * 15 - n * 9) >> 14;  // how much one side of it faces the light
}
static void arm(const Octo& o, int32_t k, int32_t i) {
  const Arm& A = o.arm[i];
  const int32_t a = mouth(o, i);
  const int32_t th = A.loose ? A.sth : A.th + ((i16(A.sth - A.th) * sw) >> 8), b = imax(A.loose ? A.sb : A.b + ((((A.sb - A.b) >> 4) * sw) >> 4), 4 * LED), side = A.side;
  const int32_t bow = clip(i16(a - th) >> 1, -8000, 8000), wave = 1500 + ((sw * 1500) >> 8), over = b >> 4;
  int32_t x = bx - cx, y = by - cy, hc = th - bow, nn = 0;
  for (int32_t s = 0; s < LEN && nn < NODES; nn++) {
    const int32_t m = s >> 8, r = THICK[m] + (((THICK[m + 1] - THICK[m]) * (s & 255)) >> 8), step = imax((r * 115) >> 8, 65536 / sc);
    int32_t h = s < b ? th + bow - bow * 2 * (s >> 4) / over : hc;
    h += ((((((sine((s * 5 - A.w) & 65535) * wave) >> 14) * imin(s, 20 * LED)) >> 8) * 13) >> 8);
    node(nn, x, y, imax((r * sc) >> 8, 150), h, s);
    const int32_t d = (step * sc) >> 8;
    x += (NC[nn] * d) >> 14;
    y += (NS[nn] * d) >> 14;
    s += step;
    if (s > b) hc += (side * ((((A.q * 256 / (((LEN - s) >> 8) + 3)) >> 8) * 11 * imin((s - b) >> 3, 256)) >> 8) * step) >> 8;
  }
  nl = 0;
  for (int32_t j = 0; j < nn; j++) stamp(j);
  paint(o, k, k * 16 + i + 2, nn, side, 8, i == o.src);
}
static void eye(const Octo& o, int32_t k, int32_t x, int32_t y) {  // the pupil stays level whichever way the head leans
  const int32_t R = (860 * sc) >> 8, r = (640 * sc) >> 8, my = (y + 128) & -256, thin = imax((R * 40) >> 8, 130);
  const uint32_t *D = dye + k * 2 * SUIT + 64 + (o.front > o.at + 8 ? 0 : SUIT), gold = o.now == 2 ? 0x9cf0ff : 0xffc828;
  for (int32_t qy = imax((my - R - 128) >> 8, 0); qy <= imin((my + R + 255) >> 8, H - 1); qy++)
    for (int32_t qx = imax((x - R - 128) >> 8, 0); qx <= imin((x + R + 255) >> 8, W - 1); qx++) {
      const int32_t dx = qx * 256 - x, dy = qy * 256 - my, d = isqrt(dx * dx + dy * dy), a = clip(R + 128 - d, 0, 256);
      if (!a) continue;
      const int32_t slit = (clip(thin + 128 - iabs(dy), 0, 256) * clip(((r * 210) >> 8) + 128 - iabs(dx), 0, 256)) >> 8, iris = clip(r + 128 - d, 0, 256);
      const uint32_t v = D[clip(38 - (dx * 9 + dy * 15) / R, 0, 63)];
      put(qy * W + qx, mix(v, mix(d > r - 60 ? 0x140a28u : gold, 0x08041cu, (uint32_t)slit), (uint32_t)iris), a, k * 16 + 1);
    }
}
static void octopus(const Octo& o, int32_t k) {
  for (int32_t e = 0; e < 2; e++) {
    const uint8_t* S = SKINS[e ? o.old : o.now];
    uint32_t* D = dye + (k * 2 + e) * SUIT;
    shades(D, S[0], S[1], S[2]);
    shades(D + 64, S[3], S[4], S[5]);
    shades(D + 128, S[6], S[7], S[8]);
    shades(D + 192, S[3] >> 1, S[4] >> 1, S[5] >> 1);
    shades(D + 256, S[9], S[10], S[11]);
  }
  const int32_t x0 = o.x - cx, y0 = o.y - cy, c = cosine(o.be), n = sine(o.be);
  // eyes, then the head and the mantle, then the arms from the outside in
  for (int32_t e = -1; e < 2; e += 2) eye(o, k, x0 + ((c * 5 * sc) >> 14) - ((n * e * 7 * sc) >> 14), y0 + ((n * 5 * sc) >> 14) + ((c * e * 7 * sc) >> 14));
  nl = 0;
  int32_t x = x0 - ((c * 2 * sc) >> 14), y = y0 - ((n * 2 * sc) >> 14), h = o.be;
  const int32_t puff = (sine((int32_t)(t * 420u + (uint32_t)(k * 9000))) >> 9) - ((o.shut * 34) >> 8);
  for (int32_t j = 0; j < HEAD; j++) {
    const int32_t r = BULB[j] + (j > 4 ? (BULB[j] * puff) >> 8 : 0);
    node(j, x, y, (r * sc) >> 8, h, j * 3 * LED);
    x += (NC[j] * 3 * sc) >> 14;
    y += (NS[j] * 3 * sc) >> 14;
    if (j > 3) h += o.bend >> 2;
  }
  for (int32_t j = 0; j < HEAD; j++) stamp(j);
  paint(o, k, k * 16 + 1, HEAD, 0, 0, false);
  static const uint8_t ORDER[ARMS] = {7, 0, 6, 1, 5, 2, 4, 3};
  for (int32_t i = 0; i < ARMS; i++) arm(o, k, ORDER[i]);
  // the web they all grow out of
  node(0, x0 - ((c * 6 * sc) >> 14), y0 - ((n * 6 * sc) >> 14), ((3300 - o.shut * 5) * sc) >> 8, o.be, 0);
  nl = 0;
  stamp(0);
  paint(o, k, k * 16 + 10, 1, 0, 8, false);
}
// a starfish, lying on the ground
static void starfish(const Star& S) {
  const int32_t R = (((1700 * imax(sc, 170)) >> 8) * ease(S.big)) >> 8, x = S.x - cx, y = S.y - cy;
  if (R < 200) return;
  const uint8_t* K = SKINS[S.c];
  const int32_t wan = imin(S.wan, 256), g[3] = {(K[0] * (256 - wan) + 226 * wan) >> 8, (K[1] * (256 - wan) + 220 * wan) >> 8, (K[2] * (256 - wan) + 214 * wan) >> 8};
  for (int32_t qy = imax((y - R - 128) >> 8, 0); qy <= imin((y + R + 640) >> 8, H - 1); qy++)
    for (int32_t qx = imax((x - R - 128) >> 8, 0); qx <= imin((x + R + 640) >> 8, W - 1); qx++)
      for (int32_t low = 1; low >= 0; low--) {  // its shadow, and then it
        const int32_t dx = qx * 256 - x - low * 300, dy = qy * 256 - y - low * 400, d = isqrt(dx * dx + dy * dy);
        if (d > R + 128) continue;
        const int32_t w = iabs(((angle(dx, dy) + S.rot) & 65535) % 13107 - 6553), q = 256 - w * 256 / 6554, rim = (R * (106 + ((150 * q * q) >> 16))) >> 8, a = clip(rim - d + 128, 0, 256);
        if (!a) continue;
        uint32_t& v = bg[qy * W + qx];
        if (low) v = dim(v, (uint32_t)(256 - ((a * 90) >> 8)));
        else {
          const int32_t l = clip(256 - d * 110 / R - (dx * 9 + dy * 15) * 4 / R + (q > 200 && ((d >> 8) & 1) ? 60 : 0), 90, 330);
          v = mix(v, rgb(imin((g[0] * l) >> 8, 255), imin((g[1] * l) >> 8, 255), imin((g[2] * l) >> 8, 255)), (uint32_t)a);
        }
      }
}

void draw() {
  if (!px) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  ground();
  for (const Star& S : star)
    if (S.big) starfish(S);
  memset(lay, 0, N);
  for (int32_t p = 0; p < N; p++) px[p] = FULL * HOLD;
  for (int32_t k = 0; k < cnt; k++) octopus(oct[k], k);
  // their shadow on the ground, further off the further up they are
  const int32_t ox = 1 + ((sw * 5) >> 8), oy = 2 + ((sw * 9) >> 8), o2 = (oy + 1) * W + ox + 1, o1 = oy * W + ox;
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) {
      uint32_t v = px[p];
      const uint32_t free_ = v >> 24;
      if (free_) {
        const uint32_t k = 256 - (x >= ox && y >= oy && lay[p - o1] ? 70 : 0) - (x > ox && y > oy && lay[p - o2] ? 60 : 0);
        v = (v & 0xffffffu) + dim(bg[p], (free_ * k) >> 7);
      }
      PFCanvas::setPixel(x, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
    }
  PFCanvas::present();
}
}  // namespace NoElbows
