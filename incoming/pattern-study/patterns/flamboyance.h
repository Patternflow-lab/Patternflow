// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Flamboyance
// Author:  patternflow-lab
// Lineage: original, pattern round 651
// Twin:    incoming/pattern-study/patterns/flamboyance.js (the JavaScript is the source of truth)
// Round:   651
//
// The device's copy of Flamboyance, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() works out a sine, 22 cloths in 64 shades
// and the shading across a neck, bakes the body, the wings and the head as small
// pictures, and takes 140 KB from the heap: 80 KB for the two colour buffers and
// the light still to come at each LED, the rest for tables and pictures. A frame
// is painted from the nearest bird to the farthest, and 64 bits a row say which
// LEDs are taken, so one that is covered costs nothing. A neck is sixteen
// straight pieces. Each is cut along rows while it is steep and along columns
// while it is level, so an LED of it costs a few additions and two
// multiplications. The dark line round a bird is the same 64 bits, spread by
// one LED. The water is worked out one row in eight a frame and kept, since it
// moves slowly. A figure that spreads is timed once, when it starts, by how far
// off each bird stands. No libm call runs after setup().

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

namespace Flamboyance {
const char* NAME = "Flamboyance";
const char* const KNOB_LABELS[4] = {"Stretch", "Flock", "Salute", "Pair"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t NJ = 9;        // joints of a neck, the head last
constexpr int32_t NB = 48;       // most birds
constexpr int32_t WADE = 17;     // how far under its middle a bird meets the water
// by how many: rows, birds a row, LEDs between two of them Q8, how big a bird is Q8, the first row and the way to the next
static const uint8_t ROWS[5] = {2, 3, 4, 5, 6};
static const uint8_t LINE[5] = {4, 4, 6, 6, 8};
static const int32_t GAP[5] = {10240, 9728, 7168, 5632, 4480};
static const int32_t SIZE[5] = {404, 320, 244, 202, 156};
static const int32_t TOPY[5] = {70, 50, 40, 32, 25};
static const int32_t STEP[5] = {50, 39, 32, 25, 20};

// the figures: which way each length of neck goes, from the shoulders up, and then the head, in
// degrees from straight ahead, up is more
static const int16_t FIG[8][NJ] = {
    {70, 62, 38, 6, -30, -62, -84, -98, -140},      // bowed to the water
    {62, 104, 138, 172, 216, 252, 262, 226, 196},   // curled up on the back
    {44, 66, 74, 58, 24, -6, -20, -26, -30},        // held out in front
    {24, 74, 116, 128, 104, 66, 16, -26, -52},      // at rest, an S
    {60, 86, 98, 98, 84, 46, -12, -66, -100},       // hooked over at the top
    {72, 88, 94, 92, 90, 88, 87, 86, -6},           // straight up
    {116, 134, 131, 112, 80, 38, -12, -60, -76},    // half a heart
    {140, 158, 146, 104, 52, 4, -44, -82, -104},    // the same, bent low
};
constexpr int32_t UP = 5, HEART = 6, LOW_ = 7;
// how hard each joint is pulled, 16384ths
static const int32_t PULL[NJ] = {34, 36, 40, 44, 50, 56, 64, 74, 120};

// colours in shade, in plain light and in full light: eight birds, their wings, and the rest
constexpr int32_t NC = 22;
static const uint8_t LV[NC][9] = {
    {164, 58, 76, 255, 150, 144, 255, 232, 220},   // salmon
    {156, 48, 98, 255, 138, 176, 255, 226, 232},   // rose
    {172, 60, 40, 255, 132, 96, 255, 218, 190},    // coral
    {172, 100, 118, 255, 196, 196, 255, 248, 242}, // blush
    {156, 26, 82, 255, 96, 142, 255, 200, 212},    // hot pink
    {174, 78, 56, 255, 168, 128, 255, 236, 208},   // apricot
    {118, 104, 130, 238, 222, 226, 255, 255, 250}, // white
    {20, 8, 40, 66, 44, 96, 178, 150, 214},        // the black one
    {130, 0, 30, 246, 62, 70, 255, 160, 146},      // and the wings of each
    {118, 0, 60, 240, 44, 120, 255, 156, 190},
    {130, 6, 0, 244, 60, 26, 255, 156, 110},
    {140, 30, 56, 250, 122, 136, 255, 206, 200},
    {108, 0, 40, 226, 20, 74, 255, 128, 150},
    {130, 14, 10, 246, 92, 60, 255, 184, 140},
    {120, 70, 100, 250, 168, 180, 255, 226, 226},
    {12, 4, 26, 44, 26, 70, 130, 100, 170},
    {8, 4, 16, 56, 40, 100, 150, 130, 206},        // 16 black
    {150, 90, 84, 255, 214, 188, 255, 248, 230},   // 17 the bill
    {180, 130, 0, 255, 236, 120, 255, 255, 220},   // 18 the eye
    {110, 0, 16, 238, 14, 44, 255, 96, 100},       // 19 crimson
    {92, 10, 34, 206, 62, 84, 255, 140, 140},      // 20 the legs
    {30, 110, 140, 150, 220, 240, 255, 255, 255},  // 21 a ring in the water
};
static const uint8_t HUES[16] = {0, 1, 2, 3, 4, 5, 0, 1, 3, 4, 1, 0, 3, 4, 1, 0};

// the water by turns: its own colour and what glints on it
static const uint8_t SEA[5][6] = {
    {10, 112, 146, 40, 190, 236},  // noon
    {14, 82, 170, 70, 170, 255},
    {62, 52, 150, 236, 140, 190},  // dusk
    {22, 60, 132, 150, 160, 250},
    {6, 112, 112, 60, 226, 196},
};
static const uint8_t PINK[3] = {236, 70, 110};  // a bird in the water
constexpr int32_t WS = 2300;           // ticks from one to the next
constexpr int32_t LAP = WS * 5 * 256;  // every turn of every sine and every water comes out even here

// a picture the birds are made of, four cells to the unit: a shade and one of four colours, and how far
// a cell lies inside the outline, 16ths of a cell, 128 on it
struct Picture {
  int32_t w, h, x0, y0;
  uint16_t* P;                // how far in, 256ths, and the shade
  uint8_t A[104], Z[104];       // by row, the first cell that can show and the one after the last
  int32_t u0, u1, v0, v1;     // and the box all of them lie in
};
static Picture bodyPic = {112, 64, -16, -8, nullptr, {}, {}, 0, 0, 0, 0};
static Picture headPic = {104, 104, -10, -11, nullptr, {}, {}, 0, 0, 0, 0};
static Picture wingPic = {96, 96, 0, -18, nullptr, {}, {}, 0, 0, 0, 0};

struct Bird {
  int32_t x, y, hy, sz;   // where, LEDs Q8, how high its row is, and how big it is
  int32_t A[NJ], V[NJ];   // its neck, 1024 to the turn Q6, and how fast it bends
  int32_t ff, hf;         // how far it and its head have turned, -256..256
  int32_t roll, nr, wait, fig;  // which figure it dances, the one it has seen, and when it takes it up
  int32_t f, nf, fw;      // which way it faces, which way it will, and when
  int32_t wo, wt, ww, wr; // how far its wings are open, for how long yet, when they open, how willing it is
  int32_t ph, st, pl;     // its own beat, its step, its plumage
  bool pr;                // whether it has a partner
};

static int16_t SIN[1024];
static uint32_t RAMP[NC * 64];  // 0xRRGGBB by colour and by shade
static uint8_t* NK = nullptr;    // a neck's shade, by how the light falls across it, 32 ways, and by where across it, 32nds of its half from the middle
static uint8_t SHD[2][64];      // what a shade comes to in the row being painted, and in the dark there
static uint16_t* AC = nullptr;  // how much a cell so far in covers, 256 all, by row
static const uint16_t* AL = nullptr;
static int32_t FA[8][NJ], DRAG[NJ];
static Bird B[NB];
static uint64_t CV[H], SB[H], TM[H];  // by row, an LED a bit: what is full, what lies in the dark round something nearer, and what was laid last
static int32_t tm0 = H, tm1 = -1;     // the rows that was in
static bool rec = true;
static uint8_t* mem = nullptr;
static uint32_t* PX = nullptr;  // what is painted, 0xRRGGBB
static uint16_t* LF = nullptr;  // and how much still shows through, 256 all
static uint32_t* WC = nullptr;  // the water as it was worked out last, a row in eight a frame
static int32_t fr = 0, wt = 0;
static bool tablesBuilt = false;

static float stretchK = 0.0f, flockK = 2.0f, saluteK = 0.0f, pairK = 0.06f;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static uint32_t rs = 1;
static int32_t init = 0, t = 0, acc = 0, nf = -1, nb = 0;
static int32_t dir = 1, turn = 500, nextFig = 60, flash = 700;  // the march, and when it turns, when somebody starts a figure and when a salute
static int32_t RV[6], PA[6], PT[6], TH[24];  // by row: how fast, who pairs with whom, how long yet, how willing

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sn(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 256) & 1023]; }
static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  int32_t r = 0, b = 1 << ((31 - __builtin_clz((uint32_t)v)) & ~1);
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}
static inline uint64_t run(int32_t s, int32_t e) {  // LEDs s to e - 1 of a row
  return e <= s ? 0 : (~(uint64_t)0 >> (64 - (e - s))) << s;
}
static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

static bool inside(const int16_t* P, int32_t n, int32_t x, int32_t y) {
  bool c = false;
  for (int32_t i = 0, j = n - 2; i < n; j = i, i += 2) {
    const int32_t xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
    if ((yi > y) != (yj > y)) {
      const int32_t q = (xj - xi) * (y - yi) - (x - xi) * (yj - yi);
      if (yj > yi ? q > 0 : q < 0) c = !c;
    }
  }
  return c;
}
// the angle of a way, 0..1023, by halving
static int32_t angle(int32_t x, int32_t y) {
  const int32_t a = y < 0 ? 512 : 0;
  if (y < 0) {
    x = -x;
    y = -y;
  }
  int32_t lo = 0;
  for (int32_t b = 256; b; b >>= 1)
    if (cs(lo + b) * y - sn(lo + b) * x >= 0) lo += b;
  return (a + lo) & 1023;
}
constexpr int32_t M0 = 0, M1 = 64, M2 = 128, M3 = 192;
// whether a place lies in a limb from x0, y0 to x1, y1, so thick at either end
static bool seg(int32_t u, int32_t v, int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t r0, int32_t r1) {
  const int32_t dx = x1 - x0, dy = y1 - y0, q = dx * dx + dy * dy;
  const int32_t s = clip((u - x0) * dx + (v - y0) * dy, 0, q);
  const int32_t ex = u - x0 - dx * s / q, ey = v - y0 - dy * s / q, r = r0 + (r1 - r0) * s / q;
  return ex * ex + ey * ey < r * r;
}
// a body with its wing folded, facing right
static const int16_t BODY[36] = {90, 6, 82, -18, 66, -38, 46, -50, 22, -56, -4, -54, -34, -46, -62, -30, -90, -8, -122, 12, -118, 18, -90, 24, -56, 34, -24, 46, 8, 52, 40, 50, 66, 38, 82, 22};
static int32_t bodyAt(int32_t u, int32_t v) {
  if (!inside(BODY, 36, u, v)) return -1;
  int32_t l = 36 - v * 7 / 16;
  const int32_t top = -56 + (u - 16) * (u - 16) / 260;
  if (u < 44 && v > top + 12) {
    // the wing: rows of feathers, the long black ones showing at the back
    const int32_t low = 30 + (u + 20) * 10 / 64;
    if (seg(u, v, -100, 15, -10, 36, 4, 9)) return M2 | ((u + v + 256) % 22 < 5 ? 44 : 16);
    if (v < low) {
      const int32_t r = v + u / 3 + 256, row = r >> 4, f = (u + (row & 1) * 11 + 440) % 22;
      l += (r & 15) > 11 ? -9 : 3;
      if (f < 4) l -= 7;
      return M1 | clip(l, 6, 63);
    }
  }
  if (u < -100) return M1 | clip(l - 4, 6, 63);
  return M0 | clip(l + (u > 60 ? (u - 60) / 5 : 0), 6, 63);
}
// a head, facing right, the neck coming in from the left
static int32_t headAt(int32_t u, int32_t v) {
  const int32_t eu = u - 10, ev = v + 5;
  if (eu * eu + ev * ev < 44) return M3 | 44;
  if (seg(u, v, 54, 12, 66, 40, 13, 6)) return M2 | (u + v < 66 ? 40 : 22);
  if (seg(u, v, 26, 1, 52, 10, 16, 13)) return M1 | clip(44 - v, 6, 63);
  if (seg(u, v, 2, 0, 14, 0, 19, 20)) return M0 | clip(42 - v, 6, 63);
  return -1;
}
// an open wing, its shoulder at 0, 0, reaching out to the right
static const int16_t WING[24] = {0, -16, 34, -70, 78, -116, 124, -138, 162, -134, 176, -112, 172, -76, 152, -36, 122, -4, 84, 20, 42, 32, 0, 30};
static int32_t wingAt(int32_t u, int32_t v) {
  if (!inside(WING, 24, u, v)) return -1;
  const int32_t x = u - 26, y = v + 104, a = (angle(x, y) + 128) & 1023, r = isqrt(x * x + y * y);
  const int32_t f = a % 34, e = f < 17 ? f : 34 - f, cov = 88 + e;
  if (r > 124 + e + iabs(a - 230) / 6) return -1;
  if (r > cov) return M2 | (f > 28 ? 34 : 12 + (f >> 2));
  if (r > cov - 18) return M1 | (f < 5 ? 20 : 38);
  const int32_t g = (a + ((r >> 4) & 1) * 16) & 31;
  return ((r >> 4) & 1 ? M1 : M0) | clip(44 - (g < 5 ? 12 : 0) - r / 12, 6, 63);
}
static void picture(Picture& T, int32_t (*look)(int32_t, int32_t)) {
  const int32_t w = T.w, h = T.h;
  uint8_t *I = (uint8_t*)LF, *C = (uint8_t*)WC;  // whether a cell lies inside, and its shade: nothing is painted yet
  for (int32_t j = 0; j < h; j++)
    for (int32_t i = 0; i < w; i++) {
      const int32_t v = look(i * 2 + 1 + T.x0 * 8, j * 2 + 1 + T.y0 * 8);  // 8ths of a unit
      I[j * w + i] = v >= 0;
      C[j * w + i] = v >= 0 ? (uint8_t)v : 0;
    }
  // outside, the colour of the nearest cell inside, for the edge
  for (int32_t j = 0; j < h; j++)
    for (int32_t i = 0; i < w; i++) {
      const uint8_t me = I[j * w + i];
      int32_t best = 25, bc = C[j * w + i];
      for (int32_t q = -4; q <= 4; q++)
        for (int32_t p = -4; p <= 4; p++) {
          const int32_t y = j + q, x = i + p, d = p * p + q * q;
          if (d >= best || (x >= 0 && y >= 0 && x < w && y < h ? I[y * w + x] : 0) == me) continue;
          best = d;
          if (!me) bc = C[y * w + x];
        }
      const int32_t d = isqrt(best * 256) - 8;
      T.P[j * w + i] = (uint16_t)((me ? 128 + d : 128 - d) << 8 | bc);
    }
}
// which cells of a picture show at all, on birds of size S or more
static void fit(Picture& T, int32_t S) {
  const int32_t w = T.w, h = T.h, lim = 127 - 8192 / S;
  T.u0 = w;
  T.v0 = h;
  T.u1 = T.v1 = 0;
  for (int32_t j = 0; j < h; j++) {
    int32_t a = 0, z = w;
    const uint16_t* p = T.P + j * w;
    while (a < w && p[a] >> 8 < lim) a++;
    while (z > a && p[z - 1] >> 8 < lim) z--;
    T.A[j] = (uint8_t)a;
    T.Z[j] = (uint8_t)z;
    if (a >= z) continue;
    T.u0 = least(T.u0, a);
    T.u1 = most(T.u1, z);
    T.v0 = least(T.v0, j);
    T.v1 = j + 1;
  }
}

static void tables() {
  if (tablesBuilt) return;
  const int32_t nb0 = bodyPic.w * bodyPic.h, nh = headPic.w * headPic.h, nw = wingPic.w * wingPic.h;
  if (!mem) mem = (uint8_t*)PFMem::alloc((size_t)(N * 10 + 6 * 512 + 32 * 128 + (nb0 + nh + nw) * 2));
  if (!mem) return;
  uint8_t* p = mem;
  PX = (uint32_t*)p;
  p += N * 4;
  WC = (uint32_t*)p;
  p += N * 4;
  LF = (uint16_t*)p;
  p += N * 2;
  AC = (uint16_t*)p;
  p += 6 * 512;
  NK = p;
  p += 32 * 128;
  bodyPic.P = (uint16_t*)p;
  headPic.P = bodyPic.P + nb0;
  wingPic.P = headPic.P + nh;
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t h = a & 511, q = h * (512 - h), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SIN[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t g = 0; g < 8; g++)
    for (int32_t j = 0; j < NJ; j++) FA[g][j] = FIG[g][j] * 1024 / 360;
  for (int32_t j = 0; j < NJ; j++) DRAG[j] = isqrt(PULL[j] << 14) * 27 / 16;
  for (int32_t m = 0; m < NC; m++)
    for (int32_t v = 0; v < 64; v++) {
      uint32_t rgb = 0;
      for (int32_t c = 0; c < 3; c++) {
        const int32_t a = LV[m][c], b = LV[m][3 + c], d = LV[m][6 + c];
        const int32_t q = v < 14 ? a * (v + 6) / 20 : v < 40 ? a + (b - a) * (v - 14) / 26 : b + (d - b) * (v - 40) / 23;
        rgb = (rgb << 8) | (uint32_t)q;
      }
      RAMP[m * 64 + v] = rgb;
    }
  for (int32_t a = 0; a < 32; a++)
    for (int32_t i = 0; i < 128; i++) {
      const int32_t u = clip(i * 2 - 127, -64, 64);
      NK[a * 128 + i] = (uint8_t)clip(8 + ((isqrt(65536 - u * u * 16) * 34) >> 8) + ((u * (a * 16 - 248)) >> 9), 0, 63);
    }
  picture(bodyPic, bodyAt);
  picture(headPic, headAt);
  picture(wingPic, wingAt);
  tablesBuilt = true;
}

static int32_t rnd(int32_t n) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * (uint32_t)n) >> 16);
}
static int32_t dress() {
  if (rnd(26) == 0) return 6;
  if (rnd(90) == 0) return 7;
  return HUES[rnd(16)];
}
// how big the birds of a row are: the far ones smaller
static int32_t sizeOf(int32_t r) { return SIZE[nf] * (236 + r * 40 / (ROWS[nf] - 1)) / 256; }
// how far two birds stand apart, LEDs
static int32_t apart(const Bird& a, const Bird& b) {
  const int32_t x = iabs(a.x - b.x) >> 8, y = iabs(a.y - b.y) >> 8;
  return x > y ? x + (y >> 1) : y + (x >> 1);
}

static void flock(int32_t n) {
  nf = n;
  const int32_t R = ROWS[n], P = LINE[n];
  nb = R * P;
  for (int32_t r = 0; r < R; r++)
    for (int32_t i = 0; i < 256; i++) AC[r * 256 + i] = (uint16_t)clip(128 + (((i - 128) * sizeOf(r)) >> 6), 0, 256);
  fit(bodyPic, sizeOf(0));
  fit(headPic, sizeOf(0));
  fit(wingPic, sizeOf(0));
  for (int32_t r = 0; r < R; r++) {
    PA[r] = r & 1;
    PT[r] = 700 + rnd(900);
    RV[r] = 0;
    const int32_t off = 8192 - PA[r] * GAP[n] - (GAP[n] >> 1) + rnd(5120) - 2560;  // a couple in the middle
    for (int32_t q = 0; q < P >> 1; q++) TH[r * 4 + q] = (q * 2 + 1) * 256 / P;
    for (int32_t i = 0; i < P; i++) {
      Bird& b = B[r * P + i];
      b.sz = sizeOf(r);
      b.x = (i - PA[r] > P >> 1 ? i - P : i) * GAP[n] + off;
      b.y = b.hy = (TOPY[n] + r * STEP[n]) * 256 + (((rnd(2400) - 1200) * SIZE[n]) >> 8);
      b.f = b.nf = dir;
      b.ff = b.hf = dir * 256;
      if (i >> 1 == 0 || rnd(3)) b.roll = 124 + rnd(80);
      else b.roll = rnd(256);
      b.wait = b.fw = b.wt = b.ww = b.wo = 0;
      b.wr = rnd(256);
      b.ph = rnd(1024);
      b.pl = dress();
      b.fig = 3;
      for (int32_t j = 0; j < NJ; j++) {
        b.A[j] = FA[3][j] * 64;
        b.V[j] = 0;
      }
    }
  }
}

static void tick() {
  const int32_t n = nf, R = ROWS[n], P = LINE[n], ring = P * GAP[n];
  if (++t == LAP) t = 0;
  // somebody starts a figure, and those who see it take it up, the near ones first
  if (--nextFig <= 0) {
    const Bird& o = B[rnd(nb)];
    const bool big = rnd(5) == 0;
    const int32_t far = big ? 400 : 30 + rnd(50), roll = rnd(256);
    for (int32_t k = 0; k < nb; k++) {
      Bird& b = B[k];
      const int32_t d = apart(b, o);
      if (d > far || (&b != &o && rnd(8) == 0)) continue;
      b.nr = clip(roll + rnd(25) - 12, 0, 255);
      b.wait = 1 + ((d * 3) >> 1) + (&b == &o ? 0 : rnd(12));
    }
    nextFig = big ? 260 + rnd(240) : 70 + rnd(170);
  }
  if (--flash <= 0) {
    const Bird& o = B[rnd(nb)];
    for (int32_t k = 0; k < nb; k++) B[k].ww = 1 + apart(B[k], o) + rnd(8);
    flash = 640 + rnd(800);
  }
  if (--turn <= 0) {
    dir = -dir;
    const Bird& o = B[rnd(nb)];
    for (int32_t k = 0; k < nb; k++) {
      B[k].nf = dir;
      B[k].fw = 1 + (apart(B[k], o) >> 1) + rnd(10);
    }
    turn = 500 + rnd(900);
  }
  const int32_t want = k4 < 0 ? (256 + k4) * 140 / 256 : 140 + k4 * 130 / 256;  // how many of 256 have a partner
  const int32_t lo = k1 > 0 ? k1 * 214 / 256 : 0, hi = k1 < 0 ? 256 + k1 * 178 / 256 : 256;
  for (int32_t r = 0; r < R; r++) {
    if (--PT[r] <= 0) {
      PA[r] ^= 1;
      PT[r] = 800 + rnd(1100);
      for (int32_t q = 0; q < P >> 1; q++) TH[r * 4 + q] = rnd(256);
    }
    int32_t nc = 0;
    for (int32_t q = 0; q < P >> 1; q++)
      if (TH[r * 4 + q] < want) nc++;
    const int32_t S = B[r * P].sz, near = S * 23;  // from one of a couple to the other, LEDs Q8
    const int32_t free = P > nc ? (ring - nc * near) / (P - nc) : 0;
    const int32_t al = P - nc * 2;
    int32_t go = S * 26 * al * al / (P * P * 256) + 4;  // LEDs Q8 a tick, the more dance alone the faster
    if (n == 0 && nc) {
      // two big couples a row: they hurry while none of them is in the middle
      int32_t off = 1 << 20;
      for (int32_t q = 0; q < 2; q++) {
        const Bird& b = B[r * P + ((q * 2 + PA[r]) % P)];
        if (TH[r * 4 + q] < want) off = least(off, iabs(b.x + (near >> 1) - 8192));
      }
      go = (go * (256 + clip(off >> 3, 0, 1024))) >> 8;
    }
    go *= dir;
    RV[r] += clip(go * 16 - RV[r], -12, 12);
    for (int32_t i = 0; i < P; i++) {
      Bird& b = B[r * P + i];
      const int32_t h = (i + P - PA[r]) % P, q = h >> 1;
      const bool pair = TH[r * 4 + q] < want;
      const Bird &a = B[r * P + (i ? i - 1 : P - 1)], &c = B[r * P + (i + 1 < P ? i + 1 : 0)];
      const int32_t dl = (b.x - a.x + ring * 4) % ring, dr = (c.x - b.x + ring * 4) % ring;
      const int32_t wl = pair && (h & 1) ? near : free, wr = pair && !(h & 1) ? near : free;
      b.x += (RV[r] >> 4) + clip((dr - wr - dl + wl) >> 6, -60, 60);
      if (b.x < 8192 - (ring >> 1) || b.x >= 8192 + (ring >> 1)) {
        b.x += b.x < 8192 ? ring : -ring;
        b.pl = dress();
      }
      const int32_t ho = pair ? (b.hy + (h & 1 ? a : c).hy) >> 1 : b.hy;
      b.y += clip((ho - b.y) >> 5, -24, 24);
      // which way it faces
      if (b.fw > 0 && --b.fw == 0) b.f = b.nf;
      const int32_t f = pair ? (h & 1 ? -1 : 1) : b.f;
      b.ff += clip(((f * 256 - b.ff) * 3) >> 5, -14, 14) + (f * 256 > b.ff ? 1 : f * 256 < b.ff ? -1 : 0);
      // which figure
      if (b.wait > 0 && --b.wait == 0) b.roll = b.nr;
      const int32_t v = lo + ((b.roll * (hi - lo)) >> 8);
      const int32_t g = pair ? (v < 74 ? LOW_ : v < 214 ? HEART : UP) : v < 50 ? 0 : v < 90 ? 1 : v < 120 ? 2 : v < 168 ? 3 : v < 200 ? 4 : UP;
      b.fig = g;
      b.pr = pair;
      // the wings
      if (b.ww > 0 && --b.ww == 0 && k3 > -200) b.wt = 60 + (k3 + 256) * 60 / 256;
      if (b.wt > 0) b.wt--;
      const int32_t open = b.wt > 0 || b.wr < k3 ? 256 - (sn(t * 9 + b.ph) >> 11) : 0;
      b.wo += clip((open - b.wo) >> 3, -10, 14);
      if (b.wo < 8 && open == 0) b.wo = 0;
      // the neck follows, the head first
      const int32_t* F = FA[b.wt > 0 && g < 3 ? 3 : g];
      const int32_t s0 = t * 3 + b.ph;
      for (int32_t j = 0; j < NJ; j++) {
        const int32_t sw = (sn(s0 + j * 90) * 640) >> 14;
        const int32_t e = F[j] * 64 + sw - b.A[j];
        b.V[j] += (e * PULL[j] - b.V[j] * DRAG[j]) >> 14;
        b.A[j] += b.V[j];
      }
      // a straight neck flicks its head from side to side
      const int32_t hf = g == UP && sn(t * 7 + b.ph) < -3000 ? -f : f;
      b.hf += clip((hf * 256 - b.hf) >> 2, -40, 40);
      b.st = (b.st + (iabs(RV[r]) >> 5) + 1) & 1023;
    }
  }
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &stretchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flockK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &saluteK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pairK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(stretchK, -256, 256);
  k2 = knob256(flockK, 0, 1024);
  k3 = knob256(saluteK, -256, 256);
  k4 = knob256(pairK, -256, 256);
  const int32_t c = (k2 + 128) >> 8;
  if (!init) rs = (uint32_t)esp_random();
  if (nf != c) {
    flock(c);
    if (!init) nextFig = 270, flash = 460;  // it opens on hearts, and the first wings open some four seconds in
    for (int32_t i = 0; i < 240; i++) tick();
    init = 1;
  }
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline uint32_t part(uint32_t c, uint32_t a) {  // so many 256ths of a colour
  return ((((c & 0xff00ff) * a) >> 8) & 0xff00ff) | ((((c & 0xff00) * a) >> 8) & 0xff00);
}
// lays a colour on an LED l of which shows, as much of it as shows; whether nothing shows through it any more
static inline bool plot(int32_t p, int32_t l, int32_t al, uint32_t c) {
  if (al >= 256) {
    PX[p] = l == 256 ? c : PX[p] + part(c, (uint32_t)l);
    LF[p] = 0;
    return true;
  }
  const int32_t a = (l * al) >> 8;
  PX[p] += part(c, (uint32_t)a);
  LF[p] = (uint16_t)(l - a < 8 ? 0 : l - a);
  return l - a < 8;
}
static inline uint32_t bit(uint64_t m, int32_t x) { return ((x < 32 ? (uint32_t)m : (uint32_t)(m >> 32)) >> (x & 31)) & 1; }
static inline void laid(int32_t y, uint64_t got) {
  if (!rec || !got) return;
  TM[y] |= got;
  if (y < tm0) tm0 = y;
  if (y > tm1) tm1 = y;
}
// what was laid since the last time throws the LEDs round it into the dark
static void edge() {
  for (int32_t y = tm0; y <= tm1; y++) {
    const uint64_t m = TM[y];
    if (!m) continue;
    TM[y] = 0;
    SB[y] |= m | m << 1 | m >> 1;
    if (y > 0) SB[y - 1] |= m;
    if (y < H - 1) SB[y + 1] |= m | m << 1;
  }
  tm0 = H;
  tm1 = -1;
}

// Lays a picture: its 0, 0 at x, y (LEDs Q8), and how far across it and down it one LED right and one
// LED down go, cells Q12. M the four colours. LEDs x0 to x1 and y0 to y1
// are the box it can show in; level whether its rows lie level.
template <bool level>
static void stamp(const Picture& T, int32_t x, int32_t y, int32_t ux, int32_t uy, int32_t vx, int32_t vy, int32_t x0, int32_t x1, int32_t y0, int32_t y1, const uint8_t* M) {
  x0 = clip(x0, 0, W);
  x1 = clip(x1, 0, W);
  y0 = clip(y0, 0, H);
  y1 = clip(y1, 0, H);
  if (x0 >= x1) return;
  const uint32_t* RM[4] = {RAMP + M[0] * 64, RAMP + M[1] * 64, RAMP + M[2] * 64, RAMP + M[3] * 64};
  const int32_t dx = x0 * 256 + 128 - x, au = iabs(ux), av = iabs(vx), n = x1 - x0;
  const int32_t ru = au > 63 ? (1 << 28) / au : 0, rv = av > 63 ? (1 << 28) / av : 0;  // LEDs a cell, Q16
  for (int32_t j = y0; j < y1; j++) {
    const int32_t dy = j * 256 + 128 - y;
    const int32_t u = ((dx * ux + dy * uy) >> 8) - T.x0 * 16384, v = ((dx * vx + dy * vy) >> 8) - T.y0 * 16384;
    // from which LED to which something of it can show
    int32_t a, e;
    if (level) {
      if ((uint32_t)(v >> 12) >= (uint32_t)T.h) continue;
      const int32_t lo = T.A[v >> 12] << 12, hi = T.Z[v >> 12] << 12;
      if (ux > 0) {
        a = (((lo - u) >> 6) * (ru >> 6) + (1 << 14)) >> 16;
        e = (((hi - u) >> 6) * (ru >> 6) + (1 << 14)) >> 16;
        a += u + a * ux < lo;
        e += u + e * ux < hi;
      } else {
        a = ((((u - hi) >> 6) * (ru >> 6) - (1 << 14)) >> 16) + 1;
        e = ((((u - lo) >> 6) * (ru >> 6) - (1 << 14)) >> 16) + 1;
        a += u + a * ux >= hi;
        e += u + e * ux >= lo;
      }
    } else {
      a = 0;
      e = n;
      if (ru) {
        const int32_t k0 = ((((ux > 0 ? T.u0 << 12 : T.u1 << 12) - u) >> 6) * (ux > 0 ? ru >> 6 : -(ru >> 6))) >> 16;
        const int32_t k1 = ((((ux > 0 ? T.u1 << 12 : T.u0 << 12) - u) >> 6) * (ux > 0 ? ru >> 6 : -(ru >> 6))) >> 16;
        a = most(a, k0);
        e = least(e, k1 + 2);
      }
      if (rv) {
        const int32_t k0 = ((((vx > 0 ? T.v0 << 12 : T.v1 << 12) - v) >> 6) * (vx > 0 ? rv >> 6 : -(rv >> 6))) >> 16;
        const int32_t k1 = ((((vx > 0 ? T.v1 << 12 : T.v0 << 12) - v) >> 6) * (vx > 0 ? rv >> 6 : -(rv >> 6))) >> 16;
        a = most(a, k0);
        e = least(e, k1 + 2);
      }
    }
    uint64_t todo = run(x0 + most(a, 0), x0 + least(e, n)) & ~CV[j];
    if (!todo) continue;
    const uint64_t sb = SB[j];
    uint64_t got = 0, full = 0;
    uint16_t* lf = LF + j * W;
    uint32_t* px = PX + j * W;
    const uint16_t* row = level ? T.P + (v >> 12) * T.w : T.P;
    for (; todo; todo &= todo - 1) {
      const int32_t i = __builtin_ctzll(todo), k = i - x0;
      const int32_t c = row[(level ? 0 : ((v + k * vx) >> 12) * T.w) + ((u + k * ux) >> 12)], al = AL[c >> 8];
      const uint32_t rgb = RM[(c >> 6) & 3][SHD[bit(sb, i)][c & 63]];
      const int32_t l = lf[i], q = (l * al) >> 8, z = (l - q) & ((7 - l + q) >> 31);
      px[i] += part(rgb, (uint32_t)q);
      lf[i] = (uint16_t)z;
      full |= (uint64_t)!z << i;
      got |= (uint64_t)(al > 100) << i;
    }
    CV[j] |= full;
    laid(j, got);
  }
}

// a neck: where its sixteenths begin, LEDs Q8, and which way each goes, Q8
static int32_t X[17], Y[17], DX[16], DY[16];

static inline bool steep(int32_t x, int32_t y) { return iabs(y) >= iabs(x); }
// A sixteenth of a neck. It is painted a row at a time while the neck climbs and a column at a time while
// it runs level, so that a run is as short as the neck is wide. HI which of the two, CUT whether it meets
// what comes before or after it at a slant.
template <bool HI, bool CUT>
static void strip(int32_t j, int32_t w, int32_t iw, const uint32_t* rm, int32_t ap, int32_t aq, int32_t bp, int32_t bq) {
  const int32_t p0 = HI ? X[j] : Y[j], q0 = HI ? Y[j] : X[j], p1 = HI ? X[j + 1] : Y[j + 1], q1 = HI ? Y[j + 1] : X[j + 1];
  const int32_t dp = HI ? DX[j] : DY[j], dq = HI ? DY[j] : DX[j];
  constexpr int32_t PN = HI ? W : H, QN = HI ? H : W, PS = HI ? 1 : W, QS = HI ? W : 1;
  int32_t lo = dq > 0 ? (q0 + 127) >> 8 : (q1 + 128) >> 8, hi = dq > 0 ? (q1 + 127) >> 8 : (q0 + 128) >> 8;
  if (CUT) {
    const int32_t r = (w + 128) * 2;
    if (ap) (dq > 0 ? lo : hi) += (dq > 0 ? -1 : 1) * ((r * iabs(ap) / ((ap * ap + aq * aq) >> 8) >> 8) + 1);
    if (bp) (dq > 0 ? hi : lo) += (dq > 0 ? 1 : -1) * ((r * iabs(bp) / ((bp * bp + bq * bq) >> 8) >> 8) + 1);
  }
  lo = most(lo, 0);
  hi = least(hi, QN);
  if (lo >= hi) return;
  const int32_t inv = 65536 / dq, slope = dp * inv, half = (w + 128) * iabs(inv) + 4000;
  int32_t mid = (p0 - 128) * 256 + (((lo * 256 + 128 - q0) * slope) >> 8);
  const uint8_t* nk = NK + ((DY[j] * 118 - DX[j] * 190 + 65536) >> 12) * 128 + 64;  // the light comes from up and to the left
  const int32_t sc = HI ? -dq * 256 : dq * 256;
  for (int32_t q = lo; q < hi; q++, mid += slope) {
    const int32_t a = most((mid - half + 65535) >> 16, 0), e = least(((mid + half) >> 16) + 1, PN);
    if (a >= e) continue;
    const int32_t P = a * 256 + 128 - p0, Q = q * 256 + 128 - q0;
    int32_t nc = HI ? Q * dp - P * dq : P * dq - Q * dp;
    int32_t A = P * ap + Q * aq, Z = -(P + p0 - p1) * bp - (Q + q0 - q1) * bq - 1;
    uint64_t got = 0, full = 0, sb = HI ? SB[q] >> a : 0, m = 1ull << (HI ? a : q);
    uint16_t* lf = LF + q * QS + a * PS;
    uint32_t* pp = PX + q * QS + a * PS;
    for (int32_t i = a; i < e; i++, nc += sc, lf += PS, pp += PS) {
      const int32_t l = *lf, c = nc >> 8;
      int32_t al = clip(w - iabs(c) + 128, 0, 256);
      if (CUT) {
        al = (A | Z) < 0 ? 0 : al;
        A += ap * 256;
        Z -= bp * 256;
      }
      const int32_t v = (l * al) >> 8, k = (l - v) & ((7 - l + v) >> 31);  // the last eighth of a thirty-second counts as none
      *pp += part(rm[SHD[HI ? sb & 1 : bit(SB[i], q)][nk[(c * iw) >> 9]]], (uint32_t)v);
      *lf = (uint16_t)k;
      const uint64_t f = k ? 0 : m, g = al > 100 ? m : 0;
      if (HI) {
        full |= f;
        got |= g;
        sb >>= 1;
        m <<= 1;
      } else {
        if (rec) TM[i] |= g & ~CV[i];
        CV[i] |= f;
      }
    }
    if (HI) {
      if (rec) TM[q] |= got & ~CV[q];
      CV[q] |= full;
    } else if (rec) {
      tm0 = least(tm0, a);
      tm1 = most(tm1, e - 1);
    }
  }
  if (HI && rec) {
    tm0 = least(tm0, lo);
    tm1 = most(tm1, hi - 1);
  }
}
// where a sixteenth ends towards its neighbour e: along a row while the neck climbs, along a column while it
// runs level, and where the one turns into the other across the way halfway between the two
static inline bool slant(int32_t dx, int32_t dy, int32_t e, int32_t& kx, int32_t& ky) {
  const int32_t ex = e < 0 || e > 15 ? 0 : DX[e], ey = e < 0 || e > 15 ? 0 : DY[e];
  const bool up = steep(dx, dy);
  if (dx * ex + dy * ey > 0 && (steep(ex, ey) != up || (up ? dy * ey : dx * ex) < 0)) {
    kx = dx + ex;
    ky = dy + ey;
    return true;
  }
  kx = up ? 0 : dx < 0 ? -1 : 1;
  ky = !up ? 0 : dy < 0 ? -1 : 1;
  return false;
}
static void neck(int32_t j, int32_t S, const uint32_t* rm) {
  const int32_t dx = DX[j], dy = DY[j];
  if (!dx && !dy) return;
  const int32_t w = (S * (500 - j * 14 + (j < 3 ? (3 - j) * 40 : 0))) >> 8, r = w * 2 + 256;  // half its width, LEDs Q8
  if (most(X[j], X[j + 1]) < -r || least(X[j], X[j + 1]) > W * 256 + r || least(Y[j], Y[j + 1]) > H * 256 + r) return;
  const int32_t iw = (1 << 14) / w;
  int32_t ax, ay, bx, by;
  const bool s0 = slant(dx, dy, j - 1, ax, ay), s1 = slant(dx, dy, j + 1, bx, by);
  if (steep(dx, dy)) {
    if (s0 || s1) strip<true, true>(j, w, iw, rm, ax, ay, bx, by);
    else strip<true, false>(j, w, iw, rm, ax, ay, bx, by);
  } else {
    if (s0 || s1) strip<false, true>(j, w, iw, rm, ay, ax, by, bx);
    else strip<false, false>(j, w, iw, rm, ay, ax, by, bx);
  }
}

static void bird(const Bird& b, int32_t dk) {
  const int32_t S = b.sz, f = b.ff;
  const int32_t cx = b.x, cy = b.y + ((sn(b.st * 2) * S) >> 16);
  if (cx < -36 * S || cx > W * 256 + 36 * S) return;
  const uint8_t pl = (uint8_t)b.pl;
  const int32_t inv = 4 * 4096 * 256 / S;  // cells an LED, Q12
  // where its neck runs
  const int32_t sl = (S * 717) >> 8;  // a sixteenth of it, LEDs Q8
  X[0] = cx + ((f * S * 8) >> 8);
  Y[0] = cy - S * 2;
  int32_t west = least(X[0], cx - (b.wo ? 26 : 16) * S), east = most(X[0], cx + (b.wo ? 26 : 16) * S);
  for (int32_t j = 0; j < 16; j++) {
    const int32_t i = j >> 1, k = clip(j & 1 ? i + 1 : i - 1, 0, 7);
    const int32_t a = (b.A[i] * 3 + b.A[k]) >> 8, c = cs(a), n = sn(a);
    const int32_t dx = (((c * sl) >> 14) * f) >> 8, dy = -((n * sl) >> 14);
    X[j + 1] = X[j] + dx;
    Y[j + 1] = Y[j] + dy;
    west = least(west, X[j + 1] - 12 * S);
    east = most(east, X[j + 1] + 12 * S);
    // which way that is, Q8
    if (f == 256 || f == -256) {
      DX[j] = (c * f) >> 14;
      DY[j] = -(n >> 6);
      continue;
    }
    const int32_t m = isqrt(dx * dx + dy * dy);
    DX[j] = m < 8 ? 0 : dx * 256 / m;
    DY[j] = m < 8 ? 0 : dy * 256 / m;
  }
  if (east < 0 || west > W * 256) return;
  // the head
  {
    const int32_t a = b.A[8] >> 6, hf = b.fig == UP ? b.hf : f;
    const int32_t w = iabs(hf) < 90 ? 90 : iabs(hf), sg = hf < 0 ? -1 : 1;
    const int32_t c = cs(a) >> 4, n = sn(a) >> 4, iw = inv * 256 / w * sg;
    const uint8_t M[4] = {pl, 17, 16, 18};
    // where the corners of its box go, LEDs Q8; a cell is S / 4
    const int32_t u0 = headPic.u0 + headPic.x0 * 4, u1 = headPic.u1 + headPic.x0 * 4, v0 = headPic.v0 + headPic.y0 * 4, v1 = headPic.v1 + headPic.y0 * 4;
    const int32_t p0 = least(c * u0, c * u1) + least(n * v0, n * v1), p1 = most(c * u0, c * u1) + most(n * v0, n * v1);
    const int32_t q0 = -most(n * u0, n * u1) + least(c * v0, c * v1), q1 = -least(n * u0, n * u1) + most(c * v0, c * v1);
    const int32_t sx = (S * w * sg) >> 8, a0 = ((p0 >> 6) * sx) >> 6, a1 = ((p1 >> 6) * sx) >> 6;
    stamp<false>(headPic, X[16], Y[16], (iw * c) >> 10, (-inv * n) >> 10, (iw * n) >> 10, (inv * c) >> 10, (X[16] + least(a0, a1) + 95) >> 8, (X[16] + most(a0, a1) + 160) >> 8,
          (Y[16] + (((q0 >> 6) * S) >> 6) + 95) >> 8, (Y[16] + (((q1 >> 6) * S) >> 6) + 160) >> 8, M);
  }
  // the neck, from the head down
  for (int32_t j = 15; j >= 0; j--) {
    if (j == 2) rec = false;  // it grows out of the body without a seam
    neck(j, S, RAMP + pl * 64);
  }
  rec = true;
  edge();
  // the wings
  if (b.wo > 0) {
    const uint8_t M[4] = {pl, 19, 16, 19};
    const int32_t sx = cx + ((f * S * 3) >> 8), sy = cy - S * 3;
    for (int32_t sd = -1; sd < 2; sd += 2) {
      if (b.pr && sd * f > 0) continue;  // a couple keeps the space between it clear
      const int32_t w = 40 + ((b.wo * 216) >> 8);
      stamp<true>(wingPic, sx, sy, sd * (inv * 256 / w), 0, 0, inv, (sd > 0 ? sx : sx - 24 * S) >> 8, ((sd > 0 ? sx + 24 * S : sx) >> 8) + 1, (sy - 18 * S) >> 8, ((sy + 6 * S) >> 8) + 1, M);
    }
    edge();
  }
  // the body
  {
    const int32_t w = iabs(f) < 150 ? 150 : iabs(f);
    const uint8_t M[4] = {pl, (uint8_t)(pl + 8), 16, 17};
    stamp<true>(bodyPic, cx, cy, inv * 256 / w * (f < 0 ? -1 : 1), 0, 0, inv, (cx - 16 * S) >> 8, ((cx + 16 * S) >> 8) + 1, (cy - 8 * S) >> 8, ((cy + 8 * S) >> 8) + 1, M);
  }
  edge();
  // the legs
  const int32_t lw = S < 200 ? 200 : S, foot = cy + S * WADE;
  for (int32_t k = 0; k < 2; k++) {
    const int32_t g = sn(b.st * 2 + k * 512), hx = cx + (k ? 1 : -1) * S * 2 + ((f * S) >> 8);
    const int32_t sh = 36 - (k ? 0 : 10), y1 = clip(foot >> 8, 0, H);
    for (int32_t y = clip((cy + S * 5) >> 8, 0, H); y < y1; y++) {
      const int32_t d = y * 256 + 128 - cy - S * 5, x = hx + ((((g * 3) >> 6) * d) >> 14);
      const int32_t a = x - (lw >> 1), z = x + (lw >> 1), i1 = clip((z >> 8) + 1, 0, W);
      const int32_t i0 = clip(a >> 8, 0, W);
      if (!(run(i0, i1) & ~CV[y])) continue;
      for (int32_t i = i0; i < i1; i++) {
        const int32_t al = least(z, i * 256 + 256) - most(a, i * 256);
        const int32_t l = LF[y * W + i];
        if (al <= 20 || !l) continue;
        if (plot(y * W + i, l, al, RAMP[20 * 64 + SHD[bit(SB[y], i)][sh]])) CV[y] |= 1ull << i;
        if (al > 100) laid(y, 1ull << i);
      }
    }
    // and the ring each makes in the water
    const int32_t y = foot >> 8, x = hx + ((((g * 3) >> 6) * S * (WADE - 5)) >> 14), e = S + ((sn(t * 11 + b.ph + k * 400) * S) >> 15);
    if (y >= 0 && y < H) {
      const int32_t i1 = clip(((x + e) >> 8) + 1, 0, W);
      for (int32_t i = clip((x - e) >> 8, 0, W); i < i1; i++) {
        const int32_t l = LF[y * W + i];
        if (!l) continue;
        if (plot(y * W + i, l, 120, RAMP[21 * 64 + (bit(SB[y], i) ? ((30 - (dk >> 1)) * 26) >> 6 : 30 - (dk >> 1))])) CV[y] |= 1ull << i;
        laid(y, 1ull << i);
      }
    }
  }
  edge();
}

// the water shows where nothing stands, and the birds in it
static void water() {
  static uint32_t WT[22 * 64];  // by how much of a bird's pink it gives back and how much light
  static int32_t was = -1;
  const int32_t i = t / WS, m = (t - i * WS) * 256 / WS;
  if (was != i * 256 + m) {
    was = i * 256 + m;
    const uint8_t *a = SEA[i % 5], *b = SEA[(i + 1) % 5];
    memset(WT, 0, sizeof WT);
    for (int32_t c = 0; c < 3; c++) {
      const int32_t lo = a[c] * 256 + (b[c] - a[c]) * m, hi = a[c + 3] * 256 + (b[c + 3] - a[c + 3]) * m, up = 16 - c * 8;
      for (int32_t q = 0; q < 64; q++) {
        const int32_t v = q < 40 ? (lo * (q + 14)) >> 13 : (lo + ((hi - lo) >> 5) * (q - 40)) >> 8, d = (PINK[c] - v) * 8;
        uint32_t* w = WT + q;
        *w |= (uint32_t)v << up;
        for (int32_t e = 1, s = d >> 1; e < 22; e++) {
          s += d;
          w += 64;
          *w |= (uint32_t)(v + (s >> 8)) << up;
        }
      }
    }
  }
  // the water moves slowly: a row in eight is worked out anew each frame
  static const uint8_t TURN[8] = {0, 4, 2, 6, 1, 5, 3, 7};
  const bool every = !fr || iabs(t - wt) > 12;
  const int32_t step = every ? 1 : 8, first = every ? 0 : TURN[fr & 7];
  fr = ((fr + 1) & 7) | 8;
  wt = t;
  int32_t RX[NB], IV[NB], PK[W], WX[W];
  for (int32_t k = 0; k < nb; k++) {
    RX[k] = B[k].sz * 13 + ((B[k].sz * B[k].wo * 10) >> 8);
    IV[k] = (1 << 20) / RX[k];
  }
  for (int32_t x = 0; x < W; x++) WX[x] = sn(x * 21 + t * 3) >> 6;
  for (int32_t y = first; y < H; y += step) {
    const int32_t wag = sn(y * 190 + t * 9) >> 6;
    memset(PK, 0, sizeof PK);
    for (int32_t k = 0; k < nb; k++) {
      const Bird& b = B[k];
      const int32_t S = b.sz, n16 = (y * 256 + 128 - b.y) * 16;
      if (n16 < (WADE * 16 + 24) * S || n16 >= (WADE * 16 + 321) * S) continue;
      const int32_t v = n16 / S - WADE * 16, e = v - 192, h = 256 - e * e / (v < 192 ? 144 : 100);  // v 16ths of a unit under the water line
      if (h <= 0) continue;
      const int32_t cx = b.x + wag, rx = RX[k], iv = IV[k];
      const int32_t x0 = clip((cx - rx) >> 8, 0, W), x1 = clip((cx + rx) >> 8, 0, W);
      for (int32_t x = x0; x < x1; x++) {
        const int32_t d = ((x * 256 + 128 - cx) * iv) >> 12, z = h - ((d * d) >> 8);
        if (z > PK[x]) PK[x] = z;
      }
    }
    const int32_t a = y * 172 + t * 5, f = 34 - (y >> 3), dim = 13 + (y >> 4);
    int32_t g0 = y * 113 - t * 2;
    uint32_t* w = WC + y * W;
    for (int32_t x = 0; x < W; x++, g0 += f) {
      const int32_t k = (sn(a + WX[x]) * (sn(g0) >> 7)) >> 14;  // -128..127
      w[x] = WT[least(dim + (k > 58 ? k - 26 : k >> 4), 63) + ((PK[x] * (k > 10 ? 90 : 170)) >> 11) * 64];
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(PX, 0, N * 4);
  for (int32_t p = 0; p < N; p++) LF[p] = 256;
  memset(CV, 0, sizeof CV);
  memset(SB, 0, sizeof SB);
  const int32_t P = LINE[nf];
  for (int32_t r = ROWS[nf] - 1; r >= 0; r--) {
    // from the nearest to the farthest
    const Bird* Q[8];
    for (int32_t i = 0; i < P; i++) {
      const Bird* b = B + r * P + i;
      int32_t j = i;
      while (j > 0 && Q[j - 1]->y < b->y) {
        Q[j] = Q[j - 1];
        j--;
      }
      Q[j] = b;
    }
    const int32_t dk = (ROWS[nf] - 1 - r) * 12 / ROWS[nf];  // the far ones darker
    for (int32_t i = 0; i < 64; i++) {
      SHD[0][i] = (uint8_t)most(i - dk, 0);
      SHD[1][i] = (uint8_t)((SHD[0][i] * 26) >> 6);
    }
    AL = AC + r * 256;
    for (int32_t i = 0; i < P; i++) bird(*Q[i], dk);
  }
  water();
  for (int32_t y = 0; y < H; y++) {
    uint32_t* px = PX + y * W;
    const uint32_t* w = WC + y * W;
    const uint16_t* lf = LF + y * W;
    // the water shows where nothing stands, less of it in the dark round a bird
    for (uint64_t m = ~CV[y] & ~SB[y]; m; m &= m - 1) {
      const int32_t x = __builtin_ctzll(m);
      px[x] += part(w[x], lf[x]);
    }
    for (uint64_t m = ~CV[y] & SB[y]; m; m &= m - 1) {
      const int32_t x = __builtin_ctzll(m);
      px[x] += part(w[x], (uint32_t)(lf[x] * 184) >> 8);
    }
    for (int32_t x = 0; x < W; x++) {
      const uint32_t c = px[x];
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
}  // namespace Flamboyance
