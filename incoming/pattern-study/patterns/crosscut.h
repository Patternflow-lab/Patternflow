// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Crosscut
// Author:  patternflow-lab
// Lineage: original, pattern round 650
// Twin:    incoming/pattern-study/patterns/crosscut.js (the JavaScript is the source of truth)
// Round:   650
//
// The device's copy of Crosscut, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() cuts fifteen solids into places by how far along the axis, how far
// from it and how far round, 16 K places each and two solids to a byte, 128 KB. With where each place starts,
// the frame before and up to 80 slices that is 211 KB in one piece from the heap. PFMem takes PSRAM first, and
// a board without it has no room for this one and stays dark. A step, sixty a second, moves twenty fruit at
// most and pushes apart every pair that touches. A slice is looked for only inside the ellipse its fruit's egg
// shows at that cut, worked out once a frame, and the uppermost slice keeps the LED: 64 bits a row say which
// LEDs are taken, so nothing under another slice is looked up. An LED on a slice costs three additions and
// five looks into tables. An LED is looked up in one place a frame, half an LED aside in the next, and shown
// as the mean of the two. What moves more than a sixth of an LED in a frame is shown as it is, or an onion's
// rings run together. The cloth and its shadows come from six rows made once a frame. No libm call runs after
// setup().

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

namespace Crosscut {
const char* NAME = "Crosscut";
const char* const KNOB_LABELS[4] = {"Cut", "Crate", "Fan", "Depth"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t MF = 20;       // most fruit
constexpr int32_t MS = 4;        // most slices of one
constexpr int32_t ONE = 64000;   // a fruit's own size in its table, which is 65536

static const int32_t CNT[5] = {5, 7, 9, 15, 20};             // how many there are
static const int32_t RL[5] = {8300, 6300, 4950, 3850, 3150};  // and how big, half across, LEDs Q8

constexpr int32_t NV = 15;   // solids
constexpr int32_t NK = 23;   // kinds of fruit
constexpr int32_t NC = 9;    // most colours of one
// what each solid's index is made of: segments round the axis, bits of z, of rho, of f, whether the two
// ends differ
static const uint8_t SHAPE[NV][5] = {
    {10, 5, 5, 4, 0}, {17, 5, 5, 4, 0}, {13, 5, 5, 4, 0}, {8, 5, 5, 4, 0}, {1, 7, 6, 1, 1}, {5, 5, 5, 4, 0}, {9, 5, 5, 4, 0}, {1, 7, 6, 1, 1}, {6, 5, 5, 4, 0}, {5, 5, 5, 4, 0}, {6, 5, 5, 4, 0}, {14, 5, 5, 4, 0}, {12, 6, 5, 3, 1}, {4, 5, 5, 4, 0}, {9, 6, 5, 3, 1},
};
static const int16_t EGG[NV][2] = {
    {885, 1000}, {870, 1000}, {760, 1000}, {825, 1000}, {1000, 885}, {900, 1000}, {880, 1000}, {1000, 1000}, {1000, 1000}, {665, 1000}, {1000, 1000}, {745, 1000}, {820, 1000}, {1000, 1000}, {1000, 1000},
};  // the narrowest egg each fits, half across and half along
struct Kind {
  uint8_t k, c[NC][3];  // its solid and its colours
};
static const Kind PAL[NK] = {
    {0, {{255, 116, 0}, {255, 226, 168}, {255, 214, 130}, {255, 240, 200}, {255, 120, 0}, {255, 136, 8}, {250, 104, 0}, {255, 156, 30}, {255, 116, 0}}},  // orange
    {0, {{80, 170, 0}, {232, 246, 190}, {214, 240, 150}, {240, 246, 210}, {140, 214, 20}, {160, 226, 50}, {118, 200, 10}, {186, 236, 80}, {80, 170, 0}}},  // lime
    {0, {{240, 80, 20}, {255, 220, 170}, {255, 170, 130}, {255, 236, 200}, {190, 0, 24}, {216, 10, 20}, {160, 0, 34}, {232, 50, 10}, {240, 80, 20}}},  // blood orange
    {1, {{120, 74, 24}, {250, 248, 196}, {206, 232, 110}, {10, 12, 8}, {170, 226, 70}, {120, 210, 30}, {84, 190, 16}, {54, 160, 14}, {120, 74, 24}}},  // kiwi
    {1, {{140, 90, 30}, {255, 250, 206}, {255, 236, 130}, {16, 12, 4}, {255, 226, 90}, {252, 206, 30}, {240, 184, 10}, {214, 156, 0}, {140, 90, 30}}},  // gold kiwi
    {2, {{0, 76, 26}, {84, 180, 50}, {150, 222, 100}, {236, 250, 214}, {20, 6, 6}, {255, 20, 44}, {255, 36, 54}, {255, 76, 84}, {0, 76, 26}}},  // watermelon
    {2, {{0, 76, 26}, {84, 180, 50}, {150, 222, 100}, {240, 250, 214}, {40, 14, 0}, {255, 204, 0}, {255, 214, 24}, {255, 226, 80}, {0, 76, 26}}},  // yellow watermelon
    {3, {{240, 0, 110}, {100, 214, 60}, {250, 246, 250}, {14, 10, 20}, {255, 200, 226}, {240, 0, 110}, {240, 0, 110}, {240, 0, 110}, {240, 0, 110}}},  // dragon fruit
    {3, {{230, 0, 96}, {120, 220, 50}, {206, 0, 120}, {24, 0, 20}, {236, 40, 150}, {230, 0, 96}, {230, 0, 96}, {230, 0, 96}, {230, 0, 96}}},  // red dragon fruit
    {4, {{140, 0, 60}, {255, 222, 230}, {255, 150, 184}, {240, 40, 116}, {222, 0, 84}, {140, 0, 60}, {140, 0, 60}, {140, 0, 60}, {140, 0, 60}}},  // candy beet
    {4, {{120, 10, 90}, {150, 10, 120}, {200, 90, 180}, {246, 214, 244}, {255, 244, 252}, {120, 10, 90}, {120, 10, 90}, {120, 10, 90}, {120, 10, 90}}},  // red onion
    {5, {{206, 176, 0}, {255, 220, 40}, {255, 246, 170}, {110, 56, 8}, {255, 236, 90}, {206, 176, 0}, {206, 176, 0}, {206, 176, 0}, {206, 176, 0}}},  // star fruit
    {6, {{176, 110, 60}, {255, 232, 204}, {226, 180, 140}, {246, 212, 178}, {176, 110, 60}, {176, 110, 60}, {176, 110, 60}, {176, 110, 60}, {176, 110, 60}}},  // lotus root
    {7, {{14, 50, 20}, {60, 130, 30}, {70, 30, 8}, {150, 76, 22}, {214, 140, 70}, {255, 236, 110}, {236, 234, 90}, {200, 224, 70}, {146, 200, 50}}},  // avocado
    {8, {{84, 0, 110}, {250, 236, 255}, {214, 150, 236}, {160, 30, 190}, {110, 0, 150}, {84, 0, 110}, {84, 0, 110}, {84, 0, 110}, {84, 0, 110}}},  // red cabbage
    {8, {{60, 150, 30}, {250, 255, 214}, {220, 244, 150}, {160, 220, 70}, {104, 190, 40}, {60, 150, 30}, {60, 150, 30}, {60, 150, 30}, {60, 150, 30}}},  // green cabbage
    {9, {{120, 160, 0}, {244, 190, 20}, {14, 10, 10}, {120, 110, 110}, {150, 40, 0}, {255, 170, 60}, {255, 108, 10}, {255, 130, 20}, {120, 160, 0}}},  // papaya
    {10, {{60, 0, 40}, {150, 0, 60}, {100, 0, 50}, {255, 250, 246}, {240, 214, 224}, {170, 110, 60}, {60, 0, 40}, {60, 0, 40}, {60, 0, 40}}},  // mangosteen
    {11, {{180, 100, 0}, {255, 196, 0}, {255, 220, 60}, {255, 240, 150}, {255, 240, 206}, {220, 150, 110}, {230, 190, 140}, {180, 100, 0}, {180, 100, 0}}},  // corn
    {12, {{236, 0, 20}, {255, 214, 60}, {250, 24, 30}, {255, 90, 80}, {255, 214, 200}, {255, 160, 150}, {236, 0, 20}, {236, 0, 20}, {236, 0, 20}}},  // strawberry
    {13, {{220, 0, 10}, {255, 40, 20}, {255, 120, 90}, {255, 226, 190}, {255, 244, 170}, {220, 0, 10}, {220, 0, 10}, {220, 0, 10}, {220, 0, 10}}},  // red pepper
    {13, {{240, 160, 0}, {255, 200, 20}, {255, 224, 110}, {255, 244, 200}, {255, 250, 190}, {240, 160, 0}, {240, 160, 0}, {240, 160, 0}, {240, 160, 0}}},  // yellow pepper
    {14, {{80, 10, 90}, {236, 236, 190}, {190, 10, 60}, {226, 50, 80}, {255, 200, 130}, {90, 0, 30}, {80, 10, 90}, {80, 10, 90}, {80, 10, 90}}},  // fig
};
// the checked cloth under them, by turns
constexpr int32_t NL = 6;
static const uint8_t CLOTH[NL][3] = {{18, 74, 92}, {70, 26, 96}, {16, 50, 120}, {110, 22, 60}, {20, 84, 60}, {50, 56, 84}};
static const int16_t CHK[3] = {150, 214, 290};  // its checks by how many threads of the colour cross there, two to none, 256 to the colour

// where in an LED it is looked up, by turns, LEDs Q8: a frame is half its own and half the one before
static const int32_t AT[2] = {64, 192};

float cutK = 0.0f, crateK = 2.0f, fanK = 0.0f, depthK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Bhaskara's sine, 1024 to the turn, Q14
static int32_t CH[258];    // half a circle's width at a height, both 256 to its radius
static uint8_t* mem = nullptr;
static uint8_t* SOLID;  // the solids, 16 K places each, two to a byte: the even ones in its low half
static uint8_t* FOLD;   // which sixteenth of its segment a place round the axis is in, 1024 to the turn, by solid
static uint16_t *ZT, *RT;  // where a height and a distance from the axis start in a solid, 128 and 64 a solid
static uint16_t* POL;   // from a place on the cut to how far from the axis it is, 64 to the size, and how far round
static bool tablesBuilt = false;

struct Fruit {
  int32_t k, x, y, r, q;               // its kind, its middle and half its width, LEDs Q8, and how big for its kind
  int32_t th, to, pr, sp, go, sg;      // 0 cut across to 65536 cut along, where it rolls to, how far on it is
  int32_t lx, ly;                      // where it was the frame before
  int32_t op;                          // how far its slices have slid apart
  int32_t be, ga, fa, wb, wg, wf, ph;  // which way its axis lies, how far it has spun, where its fan points
};
static Fruit F[MF];
struct Slice {
  const uint8_t *S, *D;
  const uint16_t *Z, *R;
  int32_t s, g, at;
  int32_t ex, ey, hx, hy, m, iv;  // the ellipse it is looked for in, LEDs Q8, how it leans, Q14
  int32_t x, y, ax, ay, bx, by, b0, cx, cy, c0;
  uint32_t P[32];  // its colours at half their light, lit and in shade, the top bit set, and none
  uint64_t M[4];  // where what lies above it is, the last four rows
  int32_t y1, next;
};
static Slice* SL;
static uint32_t* WAS;  // the frame before, as it was looked up
static int32_t init = 0, t = 0, acc = 0, n = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, jolt = 1500, cl = 0, cn = 0, ct = 0, fl = 0, fr = 0;
static uint32_t rs = 1;

static inline int32_t tdiv(int32_t a, int32_t b) { return a / b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }

// Newton from above, down to the whole number under the root
static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  uint32_t r = 1u << ((33 - __builtin_clz((uint32_t)v)) >> 1);
  for (;;) {
    const uint32_t q = (r + (uint32_t)v / r) >> 1;
    if (q >= r) return (int32_t)r;
    r = q;
  }
}
static inline int32_t hyp(int32_t a, int32_t b) { return isqrt(a * a + b * b); }

static int32_t hash(int32_t a, int32_t b, int32_t c) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)c * 1274126177u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return (int32_t)((h ^ (h >> 16)) & 255);
}

static int32_t rnd(uint32_t m) {
  rs = rs * 1664525u + 1013904223u;
  return (int32_t)(((rs >> 16) * m) >> 16);
}

// sine and cosine of an angle, 65536 to the turn, Q14
static inline int32_t sn(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cs(int32_t a) { return sn(a + 16384); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

// The fruit. Each is a solid that fits a ball 1000 across the middle: z along its own axis, p out from
// it, f sixteenths of the way from the middle of a segment (0) to the wall between two (15). What is at a
// place is a colour of its own fifteen, or 0 for nothing. lat is how far it is from the middle of the
// segment, e how far from the wall.
static int32_t vox(int32_t k, int32_t z, int32_t p, int32_t f, int32_t lat, int32_t e) {
  switch (k) {
    case 0: {  // citrus, drawn out at its ends
      const int32_t r = hyp(z, (p * (284 + (z >> 4))) >> 8);
      if (r > 1000) return 0;
      if (r > 935) return 1;
      if (r > 862 || p < 62) return 2;
      if (e < 24) return 3;
      if (lat < 42 && iabs(p - 200) < 72 && z % 420 < 150) return 4;
      if (r > 800) return 8;
      return 5 + (hash(f >> 2, (p + f * 23) >> 7, z >> 7) & 3);
    }
    case 1: {  // kiwi
      const int32_t q = (p * 294) >> 8, r = hyp(z, q);
      if (r > 1000) return 0;
      if (r > 940) return 1;
      const int32_t c = hyp((z * 150) >> 8, q);
      if (c < 215) return 2;
      if (c < 262) return 3;
      const int32_t zc = iabs((z % 190) - 95), dp = iabs(p - 395);
      if (z < 660 && tdiv(dp * dp, 7) + tdiv(lat * lat, 2) + tdiv(zc * zc, 5) < 1000) return 4;
      if (p < 600 && f > 10) return 5;
      return r < 520 ? 6 : r < 760 ? 7 : 8;
    }
    case 2: {  // watermelon
      const int32_t r = hyp(z, (p * 338) >> 8);
      if (r > 1000) return 0;
      if (r > 940) return f + (hash(z >> 6, 3, 1) & 3) < 9 ? 1 : 2;
      if (r > 885) return 3;
      if (r > 840) return 4;
      for (int32_t i = 0; i < 2; i++) {
        const int32_t zc = iabs(((z + i * 150) % 300) - 150), dp = iabs(p - (i ? 270 : 450));
        const int32_t l = i ? iabs(lat - 80) : lat;
        if (r < 760 && tdiv(dp * dp, 8) + tdiv(l * l, 3) + tdiv(zc * zc, 5) < 1000) return 5;
      }
      return r < 470 ? 6 : r < 730 ? 7 : 8;
    }
    case 3: {  // dragon fruit
      const int32_t q = (p * 330) >> 8, r = hyp(z, q);
      const int32_t zc = iabs((z % 380) - 190);
      const int32_t tip = 160 - f * 17 - (zc >> 1);
      if (r > 850) return r < 850 + tip ? (r > 905 ? 2 : 1) : 0;
      if (r > 775) return 1;
      const int32_t h = hash(tdiv(lat, 62), tdiv(p, 62), tdiv(z, 62) + 7);
      return h < 44 ? 4 : r > 735 ? 5 : 3;
    }
    case 4: {  // beet, onion
      if (z > 640 && z < 880 && p < 30 + tdiv(900 - z, 5)) return 1;
      const int32_t r = hyp(z > 0 ? (z * 340) >> 8 : (z * 330) >> 8, p);
      if (r > 1000) return 0;
      if (r > 945) return 1;
      const int32_t t = (r + 20) % 172, v = iabs(t - 86);
      return v < 22 ? 2 : v < 36 ? 3 : v < 50 ? 4 : 5;
    }
    case 5: {  // star fruit
      const int32_t e = isqrt(1000000 - z * z), x = isqrt(clip(p * p - lat * lat, 0, 2000000));
      const int32_t d = ((960 * e) >> 10) - x - ((lat * 600) >> 8);
      if (d < 0) return 0;
      if (d < 105) return 1;
      const int32_t zc = iabs((z % 360) - 180), dx = iabs(x - 330);
      if (z < 720 && tdiv(dx * dx, 8) + tdiv(lat * lat, 2) + tdiv(zc * zc, 8) < 900) return 4;
      if (lat < 20 || p < 60) return 3;
      return d < 330 ? 2 : 5;
    }
    case 6: {  // lotus root
      const int32_t R = z > 620 ? 640 - (((z - 620) * 300) >> 8) : 640;
      if (z > 770 || p > R) return 0;
      if (p > R - 52 || z > 735) return 1;
      if (z < 690) {
        const int32_t dp = p - 390, h = tdiv(dp * dp, 16) + tdiv(lat * lat, 9);
        if (h < 900 || p < 70) return 0;
        if (h < 1500 || p < 104) return 3;
      }
      return hash(p >> 6, f >> 2, z >> 6) < 60 ? 4 : 2;
    }
    case 7: {  // avocado
      const int32_t r = hyp(z, (p * (330 + ((z * 130) >> 10))) >> 8);
      if (r > 1000) return 0;
      if (r > 945) return 1;
      if (r > 890) return 2;
      const int32_t s = hyp(z + 215, p);
      if (s < 350) return s > 312 ? 3 : hyp(z + 320, p - 110) < 130 ? 5 : 4;
      return r < 560 ? 6 : r < 690 ? 7 : r < 800 ? 8 : 9;
    }
    case 8: {  // cabbage
      const int32_t r = hyp(z, p);
      if (r > 1000) return 0;
      if (r > 950) return 1;
      if (p < 100 - (z >> 4) && z < 820) return 2;
      const int32_t v = r * 6 + ((SIN[(f * 34 + r) & 1023] * 560) >> 14) + ((SIN[(f * 44 + p * 2 + (z >> 1)) & 1023] * 380) >> 14);
      const int32_t t = iabs((v & 1023) - 512);
      return t < 110 ? 2 : t < 170 ? 3 : t < 370 ? 4 : 5;
    }
    case 9: {  // papaya
      const int32_t q = (p * 390) >> 8, r = hyp(z, q);
      if (r > 1000) return 0;
      if (r > 940) return 1;
      if (r > 885) return 2;
      const int32_t c = hyp((z * 300) >> 8, (p * (610 + f * 26)) >> 8);
      if (c < 880) {
        if (c < 420) return 5;
        const int32_t h = hash(tdiv(lat, 74), tdiv(p, 74), tdiv(z, 74));
        return h < 170 ? 3 : h < 200 ? 4 : 5;
      }
      return c < 960 ? 6 : r < 760 ? 7 : 8;
    }
    case 10: {  // mangosteen
      const int32_t r = hyp(z, p);
      if (r > 1000) return 0;
      if (r > 905) return 1;
      if (r > 705) return 2;
      if (r > 655 || e < 28 || p < 40) return 3;
      if (tdiv((p - 400) * (p - 400), 9) + tdiv(lat * lat, 3) + tdiv(z * z, 9) < 1500) return 6;
      return e < 66 || r > 600 ? 5 : 4;
    }
    case 11: {  // corn
      if (z > 800) return 0;
      const int32_t R = z > 420 ? 640 - tdiv((z - 420) * (z - 420), 700) : 640;
      if (p > R) return 0;
      if (p > R - 235) {
        const int32_t ze = 62 - iabs((z % 124) - 62);
        if (p > R - 60 && (e < 40 || ze < 26)) return 0;
        if (e < 17 || ze < 14) return 1;
        return p > R - 90 ? 3 : p > R - 170 ? 2 : 4;
      }
      return p < 130 ? 7 : p > R - 280 ? 6 : 5;
    }
    case 12: {  // strawberry
      const int32_t t = z > -350 ? tdiv((z + 350) * 1000, 1350) : tdiv((z + 350) * 1000, 480);
      if (iabs(t) >= 1000) return 0;
      const int32_t R = (770 * isqrt(1000000 - t * t)) >> 10, d = R - p;
      if (d < 0) return 0;
      const int32_t zc = iabs(((z + 1050) % 210) - 105);
      if (d < 62) return zc < 44 && f < 7 ? 2 : 1;
      if (p < 70 && z < 150) return 6;
      if (p < (R * 80) >> 8) return 5;
      if (f > 11 && d > 130) return 5;
      return d < 210 ? 3 : 4;
    }
    case 13: {  // sweet pepper
      const int32_t a = f * 2 + 1, k = z > 400 ? tdiv((z - 400) * (z - 400), 560) : 0;
      const int32_t R = 930 - tdiv(a * a, 5) - k;
      if (z > 940 || p > R || z * z + p * p > 1000000) return 0;
      if (p > R - 58 || z > 880) return 1;
      if (p > R - 178 || z > 790) return 2;
      if (p > R - 215) return 3;
      if (p < 270 - ((900 - z) >> 3) && z > 90) return hash(lat >> 6, p >> 6, z >> 6) < 120 ? 5 : 4;
      return e < 40 ? 4 : 0;
    }
    case 14: {  // fig
      const int32_t r = hyp(z, (p * (300 + ((z * 120) >> 10))) >> 8);
      if (r > 1000) return 0;
      if (r > 940) return 1;
      if (r > 850) return 2;
      if (hyp(z + 150, p) < 110) return 6;
      const int32_t h = hash(p >> 6, (z + 1024) >> 5, tdiv(lat, 50));
      return r > 780 ? 3 : h < 70 ? 5 : h < 160 ? 3 : 4;
    }
  }
  return 0;
}

static void tables() {
  if (tablesBuilt) return;
  if (!mem) mem = (uint8_t*)PFMem::alloc(sizeof(Slice) * MF * MS + W * H * 4 + 64 * 64 * 2 + (size_t)NV * (1024 + 384) + (size_t)((NV + 1) / 2) * 16384);
  if (!mem) return;
  uint8_t* m = mem;
  SL = (Slice*)m;
  m += sizeof(Slice) * MF * MS;
  WAS = (uint32_t*)m;
  m += W * H * 4;
  POL = (uint16_t*)m;
  m += 64 * 64 * 2;
  ZT = (uint16_t*)m;
  m += NV * 256;
  RT = (uint16_t*)m;
  m += NV * 128;
  FOLD = m;
  m += NV * 1024;
  SOLID = m;
  for (int32_t a = 0; a < 1025; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SIN[a] = (int16_t)((a & 1023) < 512 ? v : -v);
  }
  for (int32_t i = 0; i < 258; i++) CH[i] = isqrt(clip(65536 - i * i, 0, 65536));
  for (int32_t k = 0; k < NV; k++) {
    const int32_t sg = SHAPE[k][0], zb = SHAPE[k][1], rb = SHAPE[k][2], fb = SHAPE[k][3];
    uint8_t *S = SOLID + (k >> 1) * 16384, *D = FOLD + k * 1024;
    for (int32_t i = 0; i < 16384; i++) {
      const int32_t zi = i >> (rb + fb), ri = (i >> fb) & ((1 << rb) - 1), fi = i & ((1 << fb) - 1);
      const int32_t z = SHAPE[k][4] ? ((zi * 2 + 1) * 1024 >> zb) - 1024 : (zi * 2 + 1) * 512 >> zb;
      const int32_t p = (ri * 2 + 1) * 512 >> rb, f = fb > 3 ? fi : (fi * 2 + 1) << (3 - fb);
      const int32_t v = vox(k, z, p, f, p * (2 * f + 1) * 101 / (1029 * sg), p * (31 - 2 * f) * 101 / (1029 * sg));
      S[i] |= (uint8_t)(v << ((k & 1) * 4));
    }
    for (int32_t i = 0; i < 128; i++) {
      const int32_t z = i - 64;
      ZT[k * 128 + i] = (uint16_t)((SHAPE[k][4] ? i >> (7 - zb) : (z < 0 ? ~z : z) >> (6 - zb)) << (rb + fb));
    }
    for (int32_t i = 0; i < 64; i++) RT[k * 64 + i] = (uint16_t)(i >> (6 - rb) << fb);
    // segments are not all one width
    const auto at = [&](int32_t i) -> int32_t {
      return i * 1024 / sg + (i % sg && sg > 5 ? (hash(i, k, 5) - 128) * 4 / (5 * sg) : 0);
    };
    for (int32_t i = 0; i < sg; i++) {
      const int32_t a = at(i), b = at(i + 1);
      for (int32_t q = a; q < b; q++)
        D[q & 1023] = (uint8_t)(clip(iabs(((q - a) * 64 + 32) / (b - a) - 32) >> 1, 0, 15) >> (4 - fb));
    }
  }
  for (int32_t y = 0; y < 64; y++)
    for (int32_t x = 0; x < 64; x++) {
      const int32_t u = x * 16 + 8, v = y * 16 + 8;
      int32_t a = 0;
      for (int32_t b = 128; b; b >>= 1)
        if (v * SIN[256 + a + b] > u * SIN[a + b]) a += b;
      POL[y * 64 + x] = (uint16_t)((a << 6) | clip(hyp(u, v) >> 4, 0, 63));
    }
  tablesBuilt = true;
}

// a new fruit of a kind the crate has fewest of
static void pick(Fruit& b, int32_t y) {
  int32_t best = 1000;
  for (int32_t i = 0; i < NK; i++) {
    int32_t u = rnd(8);
    for (int32_t j = 0; j < MF; j++) {
      const Fruit& c = F[j];
      if (&c != &b && c.r) u += c.k == i ? 24 : PAL[c.k].k == PAL[i].k ? 12 : 0;
    }
    if (u < best) {
      best = u;
      b.k = i;
    }
  }
  b.q = 224 + rnd(64);
  b.y = y;
  // where there is most room of four places
  int32_t far = -1;
  for (int32_t i = 0; i < 4; i++) {
    const int32_t x = rnd(W * 256);
    int32_t d = 1 << 29;
    for (const Fruit& c : F) {
      const int32_t u = (x - c.x) >> 3, v = (y - c.y) >> 3;
      if (&c != &b && c.r && u * u + v * v < d) d = u * u + v * v;
    }
    if (d > far) {
      far = d;
      b.x = x;
    }
  }
  b.th = b.to = rnd(2) << 16;
  b.pr = b.op = 256;
  b.go = 60 + rnd(500);
  b.be = rnd(1024) << 6;
  b.ga = rnd(1024) << 6;
  b.fa = rnd(1024) << 6;
  b.ph = rnd(1024);
  const auto either = [](int32_t v) -> int32_t { return rnd(2) ? v : -v; };
  b.wb = either(8 + rnd(14));
  b.wg = either(10 + rnd(20));
  b.wf = either(4 + rnd(10));
}

static void roll(Fruit& b) {
  b.to = b.to ? 0 : 65536;
  b.pr = 0;
  b.sp = 3 + rnd(2);
  // inward three times in four
  b.sg = (rnd(4) > 0) == (-sn(b.be) * ((8192 - b.x) >> 4) + cs(b.be) * ((16384 - b.y) >> 4) > 0) ? 1 : -1;
  b.go = 200 + rnd(420);
}

static void tick() {
  const int32_t c = (k2 + 128) >> 8, fan = (k3 + 256) >> 1;
  t++;
  if (--jolt <= 0) {
    // the crate is knocked
    jolt = 1800 + rnd(1800);
    for (int32_t i = 0; i < MF; i++) F[i].go = rnd(50);
  }
  // another cloth, dyed over five seconds
  if (++ct == 2700) cn = (cl + 1 + rnd(NL - 1)) % NL;
  if (ct == 3000) {
    ct = 0;
    cl = cn;
  }
  fl = (fl + 9) & 4095;
  for (int32_t i = 0; i < MF; i++) {
    Fruit& b = F[i];
    const int32_t want = i < n ? (((RL[c] * b.q) >> 8) * (1024 - fan)) >> 10 : 0;
    if (!want && b.r < 200) {
      b.r = 0;
      continue;
    }
    b.r += clip(want - b.r, -90, 90);
    b.be = (b.be + b.wb) & 65535;
    b.ga = (b.ga + b.wg) & 65535;
    b.fa = (b.fa + b.wf) & 65535;
    b.y += b.y < 0 ? 26 : 9;  // it comes in quicker than it goes, where there is room
    if (--b.go <= 0) roll(b);
    // the slices close up before it goes over and slide out another way after
    b.op = clip(b.op + (b.pr < 190 ? -11 : 6), 0, 256);
    if (b.pr < 256) {
      if (b.pr < 128 && b.pr + b.sp >= 128) b.fa = rnd(1024) << 6;
      b.pr += b.sp;
      const int32_t e = 8192 - (SIN[(clip(b.pr, 0, 256) * 2 + 256) & 1023] >> 1);  // 0..16384
      b.th = b.to ? e << 2 : 65536 - (e << 2);
      // it rolls over the way it leans
      const int32_t v = (((b.r * b.sp * 2) >> 8) * SIN[clip(b.pr, 0, 256) * 2]) >> 14;
      b.x += (-sn(b.be) * v * b.sg) >> 14;
      b.y += (cs(b.be) * v * b.sg) >> 14;
      if (b.pr >= 60 && b.pr - b.sp < 60)
        // and may set off what it touches
        for (int32_t j = 0; j < MF; j++) {
          Fruit& o = F[j];
          if (j == i || !o.r || o.pr < 256 || o.go < 40) continue;
          const int32_t dx = (o.x - b.x) >> 2, dy = (o.y - b.y) >> 2, m = (b.r + o.r + 500) >> 2;
          if (dx * dx + dy * dy < m * m && rnd(8) < 3) o.go = 6 + rnd(30);
        }
    }
    if (b.y > H * 256 + b.r + 400) pick(b, -b.r - 400);
  }
  // they push apart
  for (int32_t i = 1; i < MF; i++) {
    Fruit& a = F[i];
    if (!a.r) continue;
    for (int32_t j = 0; j < i; j++) {
      Fruit& b = F[j];
      if (!b.r) continue;
      const int32_t dx = (b.x - a.x) >> 2, dy = (b.y - a.y) >> 2, m = ((a.r + b.r) * (216 + (fan >> 2))) >> 10;
      if (iabs(dx) >= m || iabs(dy) >= m) continue;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= m * m) continue;
      const int32_t d = isqrt(d2) + 1, p = (m - d) >> 2, px = dx * p / d, py = dy * p / d;
      a.x -= px;
      a.y -= py;
      b.x += px;
      b.y += py;
    }
  }
  for (int32_t i = 0; i < MF; i++) {
    Fruit& b = F[i];
    if (!b.r) continue;
    b.x = clip(b.x, (b.r * 5) >> 4, W * 256 - ((b.r * 5) >> 4));
    if (b.y < -b.r - 400) b.y = -b.r - 400;
  }
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cutK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crateK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &depthK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(cutK, -256, 256);
  k2 = knob256(crateK, 0, 1024);
  k3 = knob256(fanK, -256, 256);
  k4 = knob256(depthK, 0, 256);
  const int32_t c = CNT[(k2 + 128) >> 8];
  if (!init) {
    rs = (uint32_t)esp_random();
    cl = cn = rnd(NL);
    n = c;
    for (int32_t i = 0; i < n; i++) {
      F[i].r = 256;
      pick(F[i], (i * 2 + 1) * H * 128 / n);
    }
    for (int32_t i = 0; i < 420; i++) tick();  // seven seconds in when the panel opens
    init = 1;
  }
  for (; n < c; n++)
    if (!F[n].r) {
      pick(F[n], rnd(H * 256));
      F[n].r = 256;
    }
  n = c;
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline uint64_t run(int32_t s, int32_t e) {  // LEDs s to e - 1 of a row
  return e <= s ? 0 : (~(uint64_t)0 >> (64 - (e - s))) << s;
}

// The ellipse a slice of a fruit's egg shows: v along the cut from the axis' own shadow on it, thousandths,
// Ia and Ic one over the egg's half widths squared, Q14.
static bool frame(Slice& o, int32_t r, int32_t w, int32_t ca, int32_t sa, int32_t cb, int32_t sb, int32_t ea, int32_t ec) {
  const int32_t Ia = 16384000 / ea * 1000 / ea, Ic = 16384000 / ec * 1000 / ec;
  const int32_t Y = -((w * sa) >> 14), Z = (w * ca) >> 14;
  const int32_t P = (((ca * ca) >> 14) * Ia + ((sa * sa) >> 14) * Ic) >> 14;
  const int32_t Q = (((ca * Y) >> 14) * Ia + ((sa * Z) >> 14) * Ic) >> 14;
  const int32_t v = -(Q * 16384 / P);
  const int32_t T = 1000000 - ((Y * Y) >> 8) * (Ia >> 6) - ((Z * Z) >> 8) * (Ic >> 6) - Q * v;
  if (T < 400) return false;
  const int32_t q = isqrt(T), A = ea * q / 1000 * (r >> 2) / 1000, B = q * 128 / isqrt(P) * (r >> 2) / 1000;
  const int32_t y2 = (((A * A) >> 6) * ((sb * sb) >> 14) + ((B * B) >> 6) * ((cb * cb) >> 14)) >> 8, y = isqrt(y2);
  if (y < 24) return false;
  const int32_t c = v * r / 1000;
  o.ex = o.x - ((c * sb) >> 14);
  o.ey = o.y + ((c * cb) >> 14);
  o.hy = y * 4;
  o.hx = A * B / y * 4;
  o.m = ((A * A - B * B) >> 6) * ((sb * cb) >> 14) / (y2 >> 6);
  o.iv = (1 << 24) / o.hy;
  return true;
}

// the slices there are to draw, the uppermost first, and how each one lies in its fruit
static int32_t slices(int32_t half) {
  const int32_t fan = (k3 + 256) >> 1;  // 0..256
  int32_t no = 0;
  for (int32_t j = 0; j < MF; j++) {
    Fruit& b = F[j];
    const int32_t at = iabs(b.x - b.lx) + iabs(b.y - b.ly) < 45 ? half : 128;
    b.lx = b.x;
    b.ly = b.y;
    if (b.r < 128) continue;
    const Kind& K = PAL[b.k];
    // how it is cut, a quarter turn 16384
    int32_t al = b.th >> 2;
    al = k1 < 0 ? (al * (256 + k1)) >> 8 : 16384 - (((16384 - al) * (256 - k1)) >> 8);
    al += (sn(t * 60 + b.ph * 64) * 900) >> 14;
    const int32_t ca = cs(al), sa = sn(al), cb = cs(b.be), sb = sn(b.be);
    const int32_t ea = EGG[K.k][0], ec = EGG[K.k][1];
    // how deep into it, by how thick it is that way
    const int32_t w0 = ((k4 * hyp((ea * sa) >> 14, (ec * ca) >> 14) * 170) >> 16) + ((sn(t * 41 + b.ph * 192) * 50) >> 14);
    // it comes up toward the eye as it goes over, 0..64, and catches a little light
    const int32_t up = b.pr < 256 ? SIN[clip(b.pr, 0, 256) * 2] >> 8 : 0, r = b.r + ((b.r * up) >> 9) + ((b.r * k4 * 5) >> 12), turn = up >> 2;
    const int32_t open = (b.op * b.op * (768 - 2 * b.op)) >> 16;  // 0..256
    const int32_t gap = ((((r * fan) >> 8) * open) >> 8) * (440 + ((sn(t * 53 + b.ph * 128) * 130) >> 14)) >> 10;  // between slices
    const int32_t m = gap < 100 ? 1 : fan < 160 ? 3 : 4;
    const int32_t cf = cs(b.fa), sf = sn(b.fa), A = ONE * 256 / r;
    for (int32_t i = 0; i < m; i++) {
      const int32_t w = w0 + i * fan * 220 / 256;
      if (w > 940) break;
      Slice& o = SL[no];
      const int32_t off = (i * 2 - m + 1) * gap / 2;
      o.x = b.x + ((off * cf) >> 14);
      o.y = b.y + ((off * sf) >> 14);
      if (!frame(o, r, w, ca, sa, cb, sb, ea, ec) || o.ey + o.hy < -512 || o.ey - o.hy > H * 256 + 512) continue;
      const int32_t W0 = w * 64;
      o.ax = (A * cb) >> 14;
      o.ay = (A * sb) >> 14;
      o.bx = (-o.ay * ca) >> 14;
      o.by = (o.ax * ca) >> 14;
      o.b0 = -((W0 * sa) >> 14);
      o.cx = (-o.ay * sa) >> 14;
      o.cy = (o.ax * sa) >> 14;
      o.c0 = (W0 * ca) >> 14;
      o.S = SOLID + (K.k >> 1) * 16384;
      o.D = FOLD + K.k * 1024;
      o.Z = ZT + K.k * 128 + 64;
      o.R = RT + K.k * 64;
      o.s = (K.k & 1) * 4;
      o.at = at;
      o.g = b.ga >> 6;
      const int32_t lv = 256 - i * 34;
      o.P[0] = o.P[16] = 0;
      for (int32_t q = 0; q < NC; q++) {
        int32_t p = 0, d = 0;
        for (int32_t h = 0; h < 3; h++) {
          const int32_t e = K.c[q][h], v = ((e + (((255 - e) * turn) >> 8)) * lv) >> 8;
          p = (p << 8) | (v >> 1);
          d = (d << 8) | ((v * 130) >> 9);
        }
        o.P[q + 1] = (uint32_t)p | 1u << 31;
        o.P[q + 17] = (uint32_t)d | 1u << 31;
      }
      for (int32_t q = 0; q < 4; q++) o.M[q] = 0;
      no++;
    }
  }
  return no;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < W * H; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t half = AT[fr & 1], no = slices(half);
  const bool first = fr == 0;
  fr = fr == 2 ? 1 : fr + 1;
  // two rows of the cloth, where a thread of the colour runs along it and where none does, each as it is and
  // in one shadow and two
  uint32_t cloth[6][W];
  const int32_t dye = clip(ct - 2700, 0, 300);
  for (int32_t k = 0; k < 6; k++)
    for (int32_t i = 0; i < 2; i++) {
      const int32_t l = (CHK[(k & 1) + i] * (256 - (k >> 1) * 72)) >> 8;
      uint32_t p = 0;
      for (int32_t h = 0; h < 3; h++) {
        const int32_t c = CLOTH[cl][h];
        p = p << 8 | (uint32_t)(((c + (CLOTH[cn][h] - c) * dye / 300) * l) >> 9);
      }
      for (int32_t x = 0; x < W; x++)
        if ((((x + 4) >> 3) & 1) == i) cloth[k][x] = p;
    }
  // the slices by the row they begin in, two early for what lies above them there
  int8_t from[H], row[MF * MS];
  int32_t nr = 0;
  memset(from, -1, sizeof from);
  for (int32_t i = 0; i < no; i++) {
    Slice& o = SL[i];
    const int32_t y = clip(((o.ey - o.hy) >> 8) - 3, 0, H - 1);
    o.y1 = (o.ey + o.hy + 256) >> 8;
    o.next = from[y];
    from[y] = (int8_t)i;
  }
  uint32_t out[W];                // a row
  uint64_t cov[4] = {0, 0, 0, 0};  // what of the last four rows is covered
  for (int32_t y = 0; y < H; y++) {
    const int32_t th = ((y * 256 + half - fl) >> 11) & 1;
    memcpy(out, cloth[th], sizeof out);
    // the slices this row crosses, the uppermost first
    for (int32_t i = from[y]; i >= 0; i = SL[i].next) {
      int32_t j = nr++;
      for (; j > 0 && row[j - 1] > i; j--) row[j] = row[j - 1];
      row[j] = (int8_t)i;
    }
    uint64_t V = 0;  // what is covered
    uint64_t fast = 0;  // and by what goes too fast to be blurred with where it was
    int32_t left = 0;
    for (int32_t j = 0; j < nr; j++) {
      Slice& o = SL[row[j]];
      if (o.y1 < y) continue;
      row[left++] = row[j];
      const uint64_t dark = o.M[(y - 2) & 3] << 1;
      o.M[y & 3] = V;
      const int32_t at = o.at, yc = y * 256 + at, e = yc - o.ey, t = (iabs(e) * (o.iv >> 4)) >> 12;
      if (t >= 256) continue;
      const int32_t h = (o.hx * CH[t]) >> 8, c = o.ex + ((e * o.m) >> 14) - at;
      const uint64_t todo = run(clip((c - h + 255) >> 8, 0, W), clip(((c + h) >> 8) + 1, 0, W)) & ~V;
      if (!todo) continue;
      const uint64_t V0 = V;
      const int32_t dy = yc - o.y, dx = at - o.x, ax = o.ax, bx = o.bx, cx = o.cx, sg = o.g, hi = o.s;
      const int32_t X0 = (ax * dx + o.ay * dy) >> 8, Y0 = ((bx * dx + o.by * dy) >> 8) + o.b0, Z0 = ((cx * dx + o.cy * dy) >> 8) + o.c0;
      const uint8_t *S = o.S, *D = o.D;
      const uint16_t *ZI = o.Z, *RI = o.R, *Q = POL;
      const uint32_t* C = o.P;
      for (uint64_t m = todo; m;) {
        const int32_t x = __builtin_ctzll(m);
        const int32_t n = __builtin_ctz((uint32_t)~(m >> x) | 1u << 28);
        m &= ~run(x, x + n);
        int32_t X = X0 + x * ax, Y = Y0 + x * bx, Z = Z0 + x * cx;
        uint32_t hit = 0, *to = out + x, dk = (uint32_t)(dark >> x) << 4;
        for (int32_t i = 0; i < n; i++, X += ax, Y += bx, Z += cx, dk >>= 1) {
          const int32_t f = X >> 31, g = Y >> 31;
          const int32_t q = Q[(((Y ^ g) >> 10) << 6) | ((X ^ f) >> 10)] ^ (f & 0x7FC0) ^ (g & 0xFFC0);
          const uint32_t c = C[((S[ZI[Z >> 10] + RI[q & 63] + D[((q >> 6) + sg) & 1023]] >> hi) & 15) | (dk & 16)];
          to[i] = c | (to[i] & (uint32_t)((int32_t)~c >> 31));  // or what was there
          hit = hit >> 1 | (c & 0x80000000u);
        }
        V |= (uint64_t)(hit >> (32 - n)) << x;
      }
      if (at == 128) fast |= V & ~V0;
    }
    nr = left;
    cov[y & 3] = V;
    // the shadows on the cloth
    const uint64_t s1 = cov[(y - 2) & 3] << 1, s2 = cov[(y - 3) & 3] << 2;
    for (uint64_t m = (s1 | s2) & ~V; m; m &= m - 1) {
      const int32_t x = __builtin_ctzll(m);
      out[x] = cloth[((s1 & s2) >> x & 1 ? 4 : 2) + th][x];
    }
    uint32_t* was = WAS + y * W;
    if (first) memcpy(was, out, sizeof out);
    for (; fast; fast &= fast - 1) {
      const int32_t x = __builtin_ctzll(fast);
      was[x] = out[x];
    }
    for (int32_t x = 0; x < W; x++) {
      const uint32_t a = out[x], v = a + was[x];
      was[x] = a;
      PFCanvas::setPixel(x, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
    }
  }
  PFCanvas::present();
}
}  // namespace Crosscut
