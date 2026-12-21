// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Carry-On
// Author:  patternflow-lab
// Lineage: original, pattern round 644; dual-energy X-ray imaging (Robert Alvarez and Albert Macovski, 1976)
// Twin:    incoming/pattern-study/patterns/carry-on.js (the JavaScript is the source of truth)
// Round:   644
//
// The device's copy of Carry-On, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and nothing calls libm. A frame reads each LED's four belt cells in
// each of three depths, light and dense stuff side by side in one word, so a depth costs an LED four
// multiplies; two more and three table lookups make the colour. The belt is 120 KB of heap taken
// once in setup(); the tables of sines, thicknesses, stuffs, colours and things are 17 KB of
// statics. Working a bag out costs more than drawing it, so a tick adds two parts at most, and when
// Packing is turned down one bag is emptied and packed again every other tick. That is the heaviest
// frame there is, about five of the others.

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

namespace CarryOn {
const char* NAME = "Carry-On";
const char* const KNOB_LABELS[4] = {"Volts", "Packing", "Slice", "Angle"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t BW = 80, BH = 256, LN = BW * BH;  // one depth of the belt: 80 columns, 256 rows round a ring
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t SPD = 10923;   // the belt's speed, LEDs a tick, Q16: ten LEDs a second
constexpr int32_t PAR = 15;      // how much faster the depth under the lid runs, of 256
constexpr int32_t RAMP = 273;    // how much a tick the belt gains or loses starting and stopping
constexpr int32_t NBAG = 6;
static const int32_t NPK[5] = {1, 2, 4, 7, 11};  // things in a bag at Packing 0..4

// the knobs' anchors at -1, 0 and 1
static const int32_t KOA[3] = {760, 256, 22};   // how much light stuff stops, Q8
static const int32_t KMA[3] = {700, 256, 440};  // how much dense stuff stops
// the exposure at Packing 0..4: the fuller the bags, the shorter
static const int32_t EXP[5] = {256, 256, 256, 196, 144};

// the parts
constexpr int32_t BALL = 0;  // a ball, or a rod with round ends from (x1,y1) to (x2,y2)
constexpr int32_t TUBE = 1;  // the same, hollow
constexpr int32_t RING = 2;  // a ring of radius R and thickness w; only the side toward (x2,y2) if that is given
constexpr int32_t SLAB = 3;  // a flat board of half sizes x2, y2 with corners of radius R
constexpr int32_t EDGE = 4;  // the same board's rim, w thick
constexpr int32_t ZIP = 5;   // the rim as a dashed line

// the things a bag may hold, a row a part: kind, x1, y1, x2, y2, R, w, light, dense; Q4 LEDs
// TABLE>
static const int16_t TH[] = {
    // 0 an orange
    BALL, 0, 0, 0, 0, 104, 0, 190, 0,
    BALL, 0, 0, 0, 0, 26, 0, 60, 0,
    // 1 a bottle, half full
    TUBE, 0, -82, 0, 158, 88, 0, 150, 0,
    BALL, 0, 28, 0, 158, 72, 0, 90, 0,
    BALL, 0, -192, 0, -152, 34, 0, 90, 20,
    SLAB, 0, -224, 42, 22, 8, 0, 20, 170,
    // 2 a coil of cable
    RING, -33, -30, 0, 0, 128, 22, 40, 150,
    RING, -25, -24, 0, 0, 82, 22, 40, 150,
    BALL, 77, 30, 127, 120, 20, 0, 40, 130,
    SLAB, 143, 150, 40, 30, 8, 0, 50, 230,
    // 3 a laptop
    SLAB, 0, 2, 272, 192, 32, 0, 54, 38,
    SLAB, -152, 86, 64, 70, 12, 0, 30, 90,
    SLAB, 0, 86, 64, 70, 12, 0, 30, 90,
    SLAB, 152, 86, 64, 70, 12, 0, 30, 90,
    BALL, -220, -174, 220, -174, 20, 0, 0, 130,
    RING, 140, -82, 0, 0, 40, 18, 0, 120,
    // 4 headphones
    RING, 0, 12, 0, -16, 150, 24, 80, 90,
    TUBE, -150, 28, -150, 96, 66, 0, 170, 0,
    TUBE, 150, 28, 150, 96, 66, 0, 170, 0,
    BALL, -150, 62, -150, 62, 34, 0, 0, 250,
    BALL, 150, 62, 150, 62, 34, 0, 0, 250,
    // 5 a camera
    SLAB, 0, 23, 168, 112, 32, 0, 64, 36,
    RING, 16, 31, 0, 0, 82, 20, 0, 200,
    RING, 16, 31, 0, 0, 42, 18, 40, 120,
    SLAB, -120, -113, 34, 22, 8, 0, 20, 130,
    BALL, -122, -17, -122, 87, 28, 0, 0, 180,
    // 6 scissors
    BALL, -50, -194, 44, 90, 23, 0, 0, 200,
    BALL, 50, -194, -44, 90, 23, 0, 0, 200,
    RING, 66, 144, 0, 0, 52, 22, 190, 20,
    RING, -66, 144, 0, 0, 52, 22, 190, 20,
    // 7 three batteries
    BALL, -90, -64, -90, 64, 40, 0, 20, 230,
    BALL, 0, -64, 0, 64, 40, 0, 20, 230,
    BALL, 90, -64, 90, 64, 40, 0, 20, 230,
    // 8 a book
    SLAB, 0, 0, 136, 184, 12, 0, 118, 0,
    BALL, -108, -168, -108, 168, 22, 0, 90, 0,
    // 9 a shoe
    TUBE, -111, -28, 33, 12, 84, 0, 150, 0,
    TUBE, 89, 20, 133, 24, 62, 0, 130, 0,
    BALL, -157, 88, 169, 84, 24, 0, 150, 0,
    BALL, -97, 58, 43, 66, 18, 0, 0, 130,
    // 10 an umbrella
    BALL, 29, -289, 29, 241, 20, 0, 0, 220,
    TUBE, 29, -209, 29, 121, 56, 0, 90, 20,
    RING, -17, 241, 0, 16, 46, 22, 170, 10,
    // 11 a rolled shirt
    BALL, -150, 0, 150, 0, 104, 0, 60, 0,
    BALL, -110, 20, 130, 14, 56, 0, 36, 0,
    // 12 a watch
    RING, 0, 0, 0, 0, 72, 24, 0, 230,
    BALL, 0, 0, 0, 0, 34, 0, 0, 130,
    BALL, 0, -100, 0, -216, 30, 0, 110, 0,
    BALL, 0, 100, 0, 216, 30, 0, 110, 0,
    // 13 a frying pan
    SLAB, 0, -104, 144, 144, 144, 0, 0, 44,
    RING, 0, -104, 0, 0, 146, 24, 0, 190,
    BALL, 0, 56, 0, 246, 28, 0, 100, 60,
    // 14 a hand fan, left on; its blades are drawn a frame at a time
    RING, 0, -76, 0, 0, 150, 20, 120, 0,
    BALL, 0, -76, 0, -76, 32, 0, 0, 220,
    BALL, 0, -76, 0, 120, 12, 0, 0, 90,
    TUBE, 0, 120, 0, 210, 36, 0, 150, 0,
    BALL, 0, 136, 0, 200, 20, 0, 0, 230,
    // 15 a rubber duck
    TUBE, -43, 45, 51, 45, 92, 0, 180, 0,
    TUBE, 67, -75, 67, -75, 62, 0, 180, 0,
    BALL, 127, -67, 157, -63, 22, 0, 160, 0,
    BALL, -123, 5, -153, -25, 26, 0, 110, 0,
    // 16 a bulb
    TUBE, 0, -37, 0, -37, 104, 0, 150, 0,
    SLAB, 0, 97, 46, 44, 10, 0, 20, 170,
    BALL, -24, -27, 24, -27, 16, 0, 0, 160,
    BALL, -26, -27, -16, 57, 15, 0, 0, 110,
    BALL, 26, -27, 16, 57, 15, 0, 0, 110,
    // 17 a mug
    RING, -32, 0, 0, 0, 100, 26, 150, 40,
    SLAB, -32, 0, 92, 92, 92, 0, 60, 14,
    RING, 84, 0, 16, 0, 52, 22, 140, 40,
    // 18 a spoon and a fork
    BALL, -72, -161, -72, -121, 52, 0, 0, 120,
    BALL, -72, -81, -72, 199, 20, 0, 0, 200,
    BALL, 68, -61, 68, 199, 20, 0, 0, 200,
    BALL, 28, -201, 36, -81, 17, 0, 0, 190,
    BALL, 68, -201, 68, -81, 17, 0, 0, 190,
    BALL, 108, -201, 100, -81, 17, 0, 0, 190,
    // 19 a ukulele, only ever in its own case
    TUBE, 0, 229, 0, 249, 190, 0, 150, 0,
    TUBE, 0, 49, 0, 59, 144, 0, 120, 0,
    RING, 0, 139, 0, 0, 66, 20, 170, 0,
    SLAB, 0, -191, 34, 180, 8, 0, 120, 0,
    SLAB, 0, -391, 52, 48, 12, 0, 120, 0,
    SLAB, 0, 289, 60, 12, 4, 0, 90, 40,
    BALL, -14, -371, -14, 279, 15, 0, 0, 120,
    BALL, 16, -371, 16, 279, 15, 0, 0, 120,
    BALL, -60, -411, -60, -411, 24, 0, 0, 230,
    BALL, 60, -411, 60, -411, 24, 0, 0, 230,
    BALL, -60, -367, -60, -367, 24, 0, 0, 230,
    BALL, 60, -367, 60, -367, 24, 0, 0, 230,
};
static const uint8_t TO[21] = {0, 2, 6, 10, 16, 21, 26, 30, 33, 35, 39, 42, 44, 48, 51, 56, 60, 65, 68, 74, 86};  // where each thing's parts start
static const uint8_t HW[20] = {7, 6, 12, 17, 14, 11, 9, 9, 9, 13, 6, 16, 6, 11, 11, 12, 7, 10, 8, 12};  // half as wide and half as high as each is, LEDs
static const uint8_t HL[20] = {7, 16, 12, 13, 11, 9, 14, 7, 12, 7, 20, 7, 16, 18, 16, 9, 9, 8, 14, 28};
// <TABLE
constexpr int32_t FAN = 14, HUB = 76, REACH = 140, BLADE = 130, SPIN = 9;  // the fan's row, its hub up from its middle, and its blades
constexpr int32_t NT = 19;  // a prime, so any step through them meets every one
static const int32_t HYB[5] = {29, 20, 29, 17, 33};
static const int32_t SWAY[5] = {5, 4, 9, 5, 13};  // how far off the middle of the belt each may lie, LEDs

float voltsK = 0.0f, packingK = 2.0f, sliceK = 0.0f, angleK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];
// the way of a ray through a round body by how far from its middle it goes; and by the square of
// that, solid and hollow
static uint8_t PS[256], PQ[256], PH[256];
static uint8_t SAT[256];          // how bright a stop is, 0 to 127, by the stop over four
static uint8_t RT[4096];          // which of 16 stuffs two stops over four make
static int32_t CT[16 * 128];      // the colours of the 16 stuffs by how bright, 0xRRGGBB
static uint32_t A[W + 1];         // a row of the panel: light stuff low, dense high
static bool tablesBuilt = false;
static uint16_t* L[3] = {nullptr, nullptr, nullptr};  // the three depths: light stuff low, dense high

struct Bag {
  int32_t y, hy;
  uint32_t seed;
  int32_t done, full, over, seen;  // parts worked out; that is all of them; it holds too much
  int32_t on, fx, fy, fz;  // a fan in it: where its hub is, Q4, and in which depth
};
static Bag bag[NBAG];
static int32_t nb = 0, top = 0, B = 0, V = 0;
static int32_t mode = 0, tm = 0, waitN = 3, sortK = 0, again = 0, from = 0, dv = 0, ds = 0;
static int32_t acc = 0, init = 0, things = 4, pc = 0, pa = 0, pb = 0;
static uint32_t rs = 1, br = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t ph = 0;  // which way the fans' blades point

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t COS(int32_t a) { return SIN[(a + 256) & 1023]; }

// the square root of a non-negative integer, rounded down
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(((rs >> 16) * (uint32_t)n) >> 16);
}
// the bag's own dice, thrown again from its seed whenever it is worked out
static int32_t brn(int32_t n) {
  br ^= br << 13;
  br ^= br >> 17;
  br ^= br << 5;
  return (int32_t)(((br >> 16) * (uint32_t)n) >> 16);
}

static void tables() {
  if (tablesBuilt) return;
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p);
    const int32_t v = 16 * q * 256 / (1310720 - 4 * q);
    SIN[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t i = 0; i < 256; i++) {
    PS[i] = (uint8_t)(i == 0 ? 255 : isqrt(65536 - i * i));
    const int32_t a = isqrt(65536 - i * 256), c = i < 176 ? isqrt(44944 - i * 256) : 0;
    PQ[i] = (uint8_t)(a > 255 ? 255 : a);
    const int32_t h = ((a - c) * 440) >> 8;
    PH[i] = (uint8_t)(h > 255 ? 255 : h);
    const int32_t x = i * 1024 / 150;
    SAT[i] = (uint8_t)(127 - 127 * 256 / (256 + x + ((x * x) >> 9)));
  }
  for (int32_t o = 0; o < 64; o++)
    for (int32_t m = 0; m < 64; m++) RT[o * 64 + m] = (uint8_t)(o + m > 0 ? (m * 15 + ((o + m) >> 1)) / (o + m) : 0);
  // five stops each for light things, middling and dense
  static const int16_t RA[15] = {0, 0, 0, 78, 8, 34, 222, 70, 16, 255, 160, 48, 255, 226, 150};
  static const int16_t RG[15] = {0, 0, 0, 0, 46, 40, 10, 144, 78, 84, 226, 124, 206, 255, 204};
  static const int16_t RB[15] = {0, 0, 0, 14, 38, 128, 28, 78, 232, 84, 186, 255, 226, 246, 255};
  for (int32_t k = 0; k < 16; k++) {
    // from light to middling between 4 and 7 of 15, from middling to dense between 7 and 10
    const int32_t u = k <= 4 ? 0 : k >= 7 ? 256 : (k - 4) * 256 / 3, v = k <= 7 ? 0 : k >= 10 ? 256 : (k - 7) * 256 / 3;
    for (int32_t t = 0; t < 128; t++) {
      const int32_t i = t >> 5, f = t & 31;
      int32_t rgb = 0;
      for (int32_t c = 0; c < 3; c++) {
        const int32_t p = i * 3 + c, n = p + 3;
        const int32_t a = RA[p] + (RA[n] - RA[p]) * f / 32;
        const int32_t g = RG[p] + (RG[n] - RG[p]) * f / 32;
        const int32_t b = RB[p] + (RB[n] - RB[p]) * f / 32;
        const int32_t x = a + (((g - a) * u) >> 8);
        rgb = (rgb << 8) | (x + (((b - x) * v) >> 8));
      }
      CT[k * 128 + t] = rgb;
    }
  }
  L[0] = (uint16_t*)PFMem::alloc(3 * LN * sizeof(uint16_t));
  if (L[0]) {
    L[1] = L[0] + LN;
    L[2] = L[1] + LN;
  }
  tablesBuilt = true;
}

// add one part to a depth of the belt; (fx,fy) is where the thing is, Q4, and (fc,fs) how it is
// turned; a thing's own y runs down the panel, the belt's rows run up it
static void part(int32_t z, int32_t fx, int32_t fy, int32_t fc, int32_t fs, int32_t kd, int32_t x1, int32_t y1,
                 int32_t x2, int32_t y2, int32_t R, int32_t w, int32_t o, int32_t m) {
  const int32_t at = pc++;
  if (at < pa || at >= pb) return;
  uint16_t* const Lz = L[z];
  const int32_t ax = fx + ((x1 * fc - y1 * fs) >> 8), ay = fy - ((x1 * fs + y1 * fc) >> 8);
  int32_t ux = fc, uy = -fs, len = 0, x0, xa, y0, ya;
  if (kd <= TUBE) {
    const int32_t bx = fx + ((x2 * fc - y2 * fs) >> 8) - ax, by = fy - ((x2 * fs + y2 * fc) >> 8) - ay;
    len = isqrt(bx * bx + by * by);
    if (len > 0) {
      ux = bx * 256 / len;
      uy = by * 256 / len;
    }
    x0 = ax + (bx < 0 ? bx : 0) - R;
    xa = ax + (bx > 0 ? bx : 0) + R;
    y0 = ay + (by < 0 ? by : 0) - R;
    ya = ay + (by > 0 ? by : 0) + R;
  } else {
    const int32_t ex = kd == RING ? R + w : ((x2 * iabs(ux) + y2 * iabs(uy)) >> 8) + w + 10;
    const int32_t ey = kd == RING ? R + w : ((x2 * iabs(uy) + y2 * iabs(ux)) >> 8) + w + 10;
    x0 = ax - ex;
    xa = ax + ex;
    y0 = ay - ey;
    ya = ay + ey;
  }
  x0 = x0 < 0 ? 0 : x0 >> 4;
  xa = (xa >> 4) > BW - 1 ? BW - 1 : xa >> 4;
  y0 >>= 4;
  ya >>= 4;
  // which side of a ring is kept
  const int32_t hx = kd == RING ? (x2 * fc - y2 * fs) >> 8 : 0, hy = kd == RING ? -((x2 * fs + y2 * fc) >> 8) : 0;
  const int32_t R2 = R * R, ri = (R - w) * (R - w), ro = (R + w) * (R + w);
  for (int32_t y = y0; y <= ya; y++)
    for (int32_t x = x0; x <= xa; x++) {
      const int32_t dx = x * 16 + 8 - ax, dy = y * 16 + 8 - ay;
      int32_t t;
      if (kd <= TUBE) {
        int32_t q = (dx * ux + dy * uy) >> 8;
        q = q < 0 ? 0 : q > len ? len : q;
        const int32_t ex = dx - ((q * ux) >> 8), ey = dy - ((q * uy) >> 8), d2 = ex * ex + ey * ey;
        if (d2 >= R2) continue;
        const int32_t d = d2 * 256 / R2;
        t = kd == BALL ? PQ[d] : PH[d];
      } else if (kd == RING) {
        if (dx * hx + dy * hy < 0) continue;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 < ri || d2 >= ro) continue;
        const int32_t d = iabs(isqrt(d2) - R);
        if (d >= w) continue;
        t = PS[d * 256 / w];
      } else {
        const int32_t lx = (dx * ux + dy * uy) >> 8, ly = (dy * ux - dx * uy) >> 8;
        const int32_t qx = iabs(lx) - x2 + R, qy = iabs(ly) - y2 + R;
        const int32_t mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0;
        const int32_t sd = (mx == 0 ? my : my == 0 ? mx : isqrt(mx * mx + my * my)) + (qx < 0 && qy < 0 ? (qx > qy ? qx : qy) : 0) - R;
        if (kd == SLAB) {
          if (sd >= 8) continue;
          t = sd <= -8 ? 255 : (8 - sd) << 4;
        } else {
          const int32_t d = iabs(sd);
          if (d >= w) continue;
          if (kd == ZIP && ((((qx > qy ? ly : lx) + 4096) >> 5) & 1)) continue;
          t = PS[d * 256 / w];
        }
      }
      const int32_t p = (y & 255) * BW + x, v = Lz[p];
      const int32_t a = (v & 255) + ((o * t) >> 8), b = (v >> 8) + ((m * t) >> 8);
      Lz[p] = (uint16_t)((a > 255 ? 255 : a) | ((b > 255 ? 255 : b) << 8));
    }
}

// a thing from the table
static void thing(int32_t z, int32_t k, int32_t fx, int32_t fy, int32_t fc, int32_t fs) {
  for (int32_t i = TO[k]; i < TO[k + 1]; i++) {
    const int16_t* const T = TH + i * 9;
    part(z, fx, fy, fc, fs, T[0], T[1], T[2], T[3], T[4], T[5], T[6], T[7], T[8]);
  }
}

// what kind of bag a seed is
static int32_t kindOf(uint32_t seed) {
  const uint32_t k = seed % 20;
  return k < 8 ? 0 : k < 12 ? 1 : k < 16 ? 2 : k < 18 ? 3 : 4;
}

// work out parts p0 to p1 of a bag
static void pack(Bag& b, int32_t p0, int32_t p1) {
  int32_t PX[12], PY[12], PW[12], PT[12];
  br = b.seed;
  pc = 0;
  pa = p0;
  pb = p1;
  b.on = 0;
  const int32_t kd = kindOf(b.seed);
  // laid down askew, and some of them the other way up
  const int32_t up = brn(kd == 4 ? 2 : 3) == 0 ? 512 : 0;
  const int32_t a = (brn(kd == 4 ? 12 : 36) - (kd == 4 ? 6 : 18) + up + 1024) & 1023, c = COS(a), n = SIN[a];
  const int32_t X = (40 - SWAY[kd]) * 16 + brn(SWAY[kd] * 32 + 1), Y = b.y * 16;
  auto P = [&](int32_t z, int32_t k, int32_t x1, int32_t y1, int32_t x2, int32_t y2, int32_t R, int32_t w, int32_t o,
               int32_t m) { part(z, X, Y, c, n, k, x1, y1, x2, y2, R, w, o, m); };
  int32_t hx, hy;  // the room inside, LEDs
  if (kd == 0) {
    // a wheeled case: two shells, a zip, the pull-out handle's rails, four wheels; some are aluminium
    hx = 22 + brn(3);
    const bool al = brn(3) == 0;
    hy = 25;
    for (int32_t z = 0; z <= 2; z += 2) {
      P(z, SLAB, 0, 0, hx * 16, hy * 16, 72, 0, al ? 4 : 16, al ? 10 : 0);
      P(z, EDGE, 0, 0, hx * 16, hy * 16, 72, 18, al ? 16 : 84, al ? 90 : 0);
      P(z, BALL, -hx * 16 + 50, hy * 16 + 26, -hx * 16 + 80, hy * 16 + 26, 36, 0, 130, 60);
      P(z, BALL, hx * 16 - 80, hy * 16 + 26, hx * 16 - 50, hy * 16 + 26, 36, 0, 130, 60);
    }
    P(1, ZIP, 0, 0, hx * 16 - 22, hy * 16 - 22, 56, 18, 0, 150);
    P(0, BALL, -128, -hy * 16 + 20, -128, hy * 16 - 60, 19, 0, 0, 84);
    P(0, BALL, 128, -hy * 16 + 20, 128, hy * 16 - 60, 19, 0, 0, 84);
    P(1, RING, 0, -hy * 16, 0, -16, 60, 20, 130, 30);
  } else if (kd == 1) {
    // a sports bag: soft ends, a zip along the top, two handles
    hx = 26;
    hy = 15;
    for (int32_t z = 0; z <= 2; z += 2) {
      P(z, SLAB, 0, 0, hx * 16, hy * 16, 176, 0, 18, 0);
      P(z, EDGE, 0, 0, hx * 16, hy * 16, 176, 18, 84, 0);
    }
    P(2, ZIP, 0, 0, 340, 0, 0, 18, 0, 170);
    P(2, RING, 0, -230, 0, -16, 96, 20, 110, 0);
    P(0, RING, 0, 230, 0, 16, 96, 20, 110, 0);
    P(2, BALL, -96, -226, -96, -226, 24, 0, 0, 200);
    P(2, BALL, 96, -226, 96, -226, 24, 0, 0, 200);
  } else if (kd == 2) {
    // a backpack: a round top, a loop, a pocket, two buckles
    hx = 20;
    hy = 25;
    for (int32_t z = 0; z <= 2; z += 2) {
      P(z, SLAB, 0, 0, hx * 16, hy * 16, 208, 0, 18, 0);
      P(z, EDGE, 0, 0, hx * 16, hy * 16, 208, 18, 84, 0);
    }
    P(2, EDGE, 0, 208, 224, 144, 80, 22, 70, 0);
    P(2, ZIP, 0, 64, 180, 0, 0, 18, 0, 170);
    P(0, RING, 0, -hy * 16 + 4, 0, -16, 64, 22, 130, 0);
    P(0, SLAB, -176, 90, 40, 24, 8, 0, 0, 180);
    P(0, SLAB, 176, 90, 40, 24, 8, 0, 0, 180);
  } else if (kd == 3) {
    // a tray
    hx = 23;
    hy = 14;
    P(0, SLAB, 0, 0, hx * 16, hy * 16, 64, 0, 12, 0);
    P(0, EDGE, 0, 0, hx * 16, hy * 16, 64, 24, 90, 0);
    P(2, EDGE, 0, 0, hx * 16 + 40, hy * 16 + 40, 96, 30, 120, 0);
  } else {
    // a ukulele in its case
    hx = 14;
    hy = 30;
    P(0, SLAB, 0, 0, 256, 500, 208, 0, 18, 0);
    P(0, EDGE, 0, 0, 256, 500, 208, 18, 84, 0);
    P(2, EDGE, 0, 0, 256, 500, 208, 18, 84, 0);
    thing(1, 19, X, Y, c, n);
  }
  // the things in it, each where there is most room left
  int32_t nt = things;
  if (kd == 1)
    nt = (nt * 3 + 3) >> 2;
  else if (kd == 3)
    nt = (nt + 3) >> 2;
  else if (kd == 4)
    nt = nt >> 2;
  int32_t k = brn(NT);
  const int32_t st = 1 + brn(NT - 1), z0 = brn(3);
  int32_t spare = NT - NPK[4];
  for (int32_t i = 0; i < nt; i++) {
    const int32_t z = (z0 + i * 2) % 3;
    int32_t ta = 0, ex = 0, ey = 0, bx = 0, by = 0;
    for (int32_t g = 0; g < 4; g++) {
      k = (k + st) % NT;
      // long things lie along the bag, the rest any way round
      ta = brn(1024);
      if (HL[k] > 13)
        ta = ((ta >> 3) - 64 + (hx > hy ? 256 : 0) + (ta & 1) * 512 + 1024) & 1023;
      else if (k == 3)
        ta = ((ta >> 4) - 32 + 1024) & 1023;
      const int32_t tc = iabs(COS(ta)), tn = iabs(SIN[ta]);
      ex = (HW[k] * tc + HL[k] * tn + 128) >> 8;
      ey = (HL[k] * tc + HW[k] * tn + 128) >> 8;
      int32_t lx = hx - ex - 1, ly = hy - ey - 1;
      lx = lx < 0 ? 0 : lx;
      ly = ly < 0 ? 0 : ly;
      int32_t bs = 1000000;
      for (int32_t t = 0; t < 10; t++) {
        const int32_t x = brn(2 * lx + 1) - lx, y = brn(2 * ly + 1) - ly;
        // how much of the others it would lie on
        int32_t sc = 0;
        for (int32_t j = 0; j < i; j++) {
          const int32_t dx = ex + PW[j] - iabs(x - PX[j]), dy = ey + PT[j] - iabs(y - PY[j]);
          if (dx > 0 && dy > 0) sc += dx * dy;
        }
        if (sc < bs) {
          bs = sc;
          bx = x;
          by = y;
        }
      }
      // when a quarter of it would lie on others, the next thing is tried instead
      if (bs <= ex * ey || spare <= 0) break;
      spare--;
    }
    PX[i] = bx;
    PY[i] = by;
    PW[i] = ex;
    PT[i] = ey;
    ta = (ta + a) & 1023;
    const int32_t fx = X + ((bx * c - by * n) >> 4), fy = Y - ((bx * n + by * c) >> 4);
    thing(z, k, fx, fy, COS(ta), SIN[ta]);
    if (k == FAN && pc <= p1) {
      b.on = 1;
      b.fz = z;
      b.fx = fx + ((HUB * SIN[ta]) >> 8);
      b.fy = fy - Y + ((HUB * COS(ta)) >> 8);
    }
  }
  b.full = p1 >= pc ? 1 : 0;
  b.done = b.full ? pc : p1;
}

// clear a bag's rows of the belt, and the gap above it
static void wipe(const Bag& b) {
  for (int32_t y = b.y - b.hy - 2; y < b.y + b.hy + 7; y++)
    for (int32_t z = 0; z < 3; z++) memset(L[z] + (y & 255) * BW, 0, BW * sizeof(uint16_t));
}

// put the next bag on the belt, above the others
static void load() {
  Bag& b = bag[nb++];
  b.seed = esp_random() | 1u;
  b.hy = HYB[kindOf(b.seed)];
  b.y = top + b.hy + 2;
  top = b.y + b.hy + 7;
  b.done = 0;
  b.full = 0;
  b.over = 0;
  b.seen = 0;
  wipe(b);
}

// a rise from 0 to 256 and back: ticks spent still, rising, up, and falling
static int32_t swell(int32_t t, int32_t a, int32_t b, int32_t c, int32_t d) {
  t -= a;
  if (t <= 0) return 0;
  if (t < b) return t * 256 / b;
  t -= b + c;
  if (t <= 0) return 256;
  return t < d ? 256 - t * 256 / d : 0;
}

// the belt runs, and every second or third bag it stops under the source for a look: the voltage
// climbs until only metal is left, or the slice goes down to the bottom of the bag and up to the
// lid; now and then the belt backs up a little and the bag gets the other look as well
static void belt() {
  if (mode == 0) {
    const int32_t c = B >> 16;
    for (int32_t i = 0; i < nb; i++) {
      Bag& b = bag[i];
      if (b.seen || b.y - c > 4) continue;
      b.seen = 1;
      if (--waitN <= 0) {
        mode = 1;
        sortK = rnd(2);
        again = rnd(3) == 0 ? 1 : 0;
      }
    }
  } else if (mode == 1) {
    V -= RAMP;
    if (V <= 0) {
      V = 0;
      mode = 2;
      tm = 0;
    }
  } else if (mode == 2) {
    const int32_t t = ++tm;
    if (sortK == 0) {
      // where the knob already has the voltage high, it falls instead
      const int32_t v = swell(t, 40, 110, 70, 110);
      dv = k1 > 64 ? -v : v;
    } else
      ds = swell(t, 40, 80, 40, 60) - swell(t, 220, 60, 40, 80);
    if (t >= (sortK == 0 ? 360 : 430)) {
      dv = 0;
      ds = 0;
      mode = again ? 3 : 4;
      from = B;
    }
  } else if (mode == 3) {
    if (from - B < 10 * 65536)
      V = V - RAMP < -SPD ? -SPD : V - RAMP;
    else {
      V += RAMP;
      if (V >= 0) {
        V = 0;
        again = 0;
        sortK = 1 - sortK;
        mode = 2;
        tm = 0;
      }
    }
  } else {
    V += RAMP;
    if (V >= SPD) {
      V = SPD;
      mode = 0;
      waitN = 2 + rnd(2);
    }
  }
}

static void tick() {
  belt();
  B += V;
  ph = (ph + SPIN) & 1023;
  if (B >= 67108864) {
    // the belt's rows come round every 256, so the count can start again
    B -= 67108864;
    from -= 67108864;
    top -= 1024;
    for (int32_t i = 0; i < nb; i++) bag[i].y -= 1024;
  }
  const int32_t c = B >> 16;
  if (bag[0].y + bag[0].hy < c - 88) {
    for (int32_t i = 1; i < nb; i++) bag[i - 1] = bag[i];
    nb--;
  }
  if (top < c + 94 && nb < NBAG) load();
  // one bag at a time: two more parts into it, or, where it holds too much, all of it again
  for (int32_t i = 0; i < nb; i++) {
    Bag& b = bag[i];
    if (b.over == 1) {
      if ((ph & 1) == 1) {
        wipe(b);
        pack(b, 0, 1000);
        b.over = 0;
      }
      break;
    }
    if (b.full == 0) {
      pack(b, b.done, b.done + 2);
      break;
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &voltsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &packingK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &sliceK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &angleK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !L[0]) return;
  k1 = knob256(voltsK, -256, 256);
  k2 = knob256(packingK, 0, 1024);
  k3 = knob256(sliceK, -256, 256);
  k4 = knob256(angleK, -256, 256);
  const int32_t n = NPK[(k2 + 128) >> 8];
  if (!init) {
    init = 1;
    rs = esp_random() | 1u;
    things = n;
    V = SPD;
    top = -90;
    B = -20 * 65536;
    while (top < 90) load();
    for (int32_t i = 0; i < nb; i++) pack(bag[i], 0, 1000);
  }
  if (n != things) {
    // the first things of a bag are the same however many there are, so more only go in on top
    for (int32_t i = 0; i < nb; i++) {
      if (n < things)
        bag[i].over = 1;
      else
        bag[i].full = 0;
    }
    things = n;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// how much of a fan's blade a ray meets, 0 to 256: an egg lying along (c,n) from the hub
static inline int32_t blade(int32_t dx, int32_t dy, int32_t c, int32_t n) {
  const int32_t u = ((dx * c + dy * n) >> 8) - 80, v = (dy * c - dx * n) >> 8;
  const int32_t q = ((u * u * 18) >> 8) + ((v * v * 60) >> 8);
  return q >= 256 ? 0 : q < 128 ? 256 : (256 - q) * 2;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int32_t p = 0; p < W * H; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  int32_t e = k1 + dv;
  e = e < -256 ? -256 : e > 256 ? 256 : e;
  // how much of each depth is drawn, and the brighter the fewer there are
  int32_t v = k3 + ds;
  v = v < -256 ? -256 : v > 256 ? 256 : v;
  v = (v * (512 - iabs(v))) >> 8;  // most of the change is near the middle
  const int32_t kn = k2 > 1023 ? 3 : k2 >> 8;
  const int32_t ex = EXP[kn] + (((EXP[kn + 1] - EXP[kn]) * (k2 - kn * 256)) >> 8);
  const int32_t q = iabs(v), up = ((256 + (q >> 1)) * ex) >> 8;
  const int32_t ko = (at3(KOA, e) * up) >> 8, km = (at3(KMA, e) * up) >> 8;
  const int32_t far = 256 - ((q * 236) >> 8), mid = 256 - ((q * 200) >> 8);
  const int32_t WZ[3] = {v > 0 ? far : 256, mid, v < 0 ? far : 256};
  // the fans on the panel: where their hubs are, and which way their three blades point
  int32_t nf = 0, FX[NBAG], FY[NBAG], FO[NBAG];
  for (int32_t i = 0; i < nb; i++) {
    const Bag& b = bag[i];
    if (b.on == 0) continue;
    const int32_t fy = 1024 + ((B - (b.y * 16 + b.fy - 8) * 4096) >> 4) / (256 + (b.fz - 1) * PAR);
    if (fy < -REACH || fy > H * 16 + REACH) continue;
    FX[nf] = b.fx - 136 - (((b.fz - 1) * k4 * 7) >> 4);
    FY[nf] = fy;
    FO[nf++] = (BLADE * WZ[b.fz]) >> 8;
  }
  const int32_t ca = COS(ph), sa = SIN[ph], cb = COS((ph + 341) & 1023), sb = SIN[(ph + 341) & 1023],
                cc = COS((ph + 683) & 1023), sc = SIN[(ph + 683) & 1023];
  for (int32_t y = 0; y < H; y++) {
    memset(A, 0, sizeof(A));
    for (int32_t z = 0; z < 3; z++) {
      const int32_t u = (B >> 8) - (y - 64) * (256 + (z - 1) * PAR), r0 = u >> 8, f = u & 255;
      const uint32_t wb = (uint32_t)((f * WZ[z]) >> 8), wa = (uint32_t)WZ[z] - wb;
      const int32_t sh = (z - 1) * k4 * 7, sx = sh >> 8;
      const uint32_t g = (uint32_t)(sh & 255), g1 = 256 - g;
      const uint16_t* a = L[z] + (r0 & 255) * BW + 8 + sx;
      const uint16_t* b = L[z] + ((r0 + 1) & 255) * BW + 8 + sx;
      // two rows and two columns of the belt round this LED, light and dense side by side in one word
      uint32_t c0 = a[0], c1 = b[0];
      uint32_t p = ((((c0 | (c0 << 8)) & 0xff00ff) * wa + ((c1 | (c1 << 8)) & 0xff00ff) * wb) >> 8) & 0xff00ff;
      for (int32_t x = 0; x < W; x++) {
        c0 = a[x + 1];
        c1 = b[x + 1];
        const uint32_t n = ((((c0 | (c0 << 8)) & 0xff00ff) * wa + ((c1 | (c1 << 8)) & 0xff00ff) * wb) >> 8) & 0xff00ff;
        A[x] += ((p * g1 + n * g) >> 8) & 0xff00ff;
        p = n;
      }
    }
    for (int32_t i = 0; i < nf; i++) {
      const int32_t dy = y * 16 - FY[i];
      if (dy < -REACH || dy > REACH) continue;
      int32_t xa = (FX[i] - REACH) >> 4, xb = (FX[i] + REACH) >> 4;
      xa = xa < 0 ? 0 : xa;
      xb = xb > W - 1 ? W - 1 : xb;
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t dx = x * 16 - FX[i], t = blade(dx, dy, ca, sa) + blade(dx, dy, cb, sb) + blade(dx, dy, cc, sc);
        A[x] += (uint32_t)((t * FO[i]) >> 8) << 16;
      }
    }
    for (int32_t x = 0; x < W; x++) {
      const uint32_t t = A[x];
      if (t == 0) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      int32_t o = ((int32_t)(t & 65535) * ko) >> 10, m = ((int32_t)(t >> 16) * km) >> 10;
      int32_t l = o + m;
      l = l > 255 ? 255 : l;
      o = o > 63 ? 63 : o;
      m = m > 63 ? 63 : m;
      const int32_t c = CT[RT[o * 64 + m] * 128 + SAT[l]];
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace CarryOn
