// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Instant Print
// Author:  patternflow-lab
// Lineage: original, pattern round 626
// Twin:    incoming/pattern-study/patterns/instant-print.js (the JavaScript is the source of truth)
// Round:   626
//
// The device's copy of Instant Print, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine and a table of
// how far each LED of a picture is toward its corners, and takes 153 KB from
// the heap in one piece: six pictures of 50 by 50 LEDs with their faults, the
// cloth, the frame, what still shows under the pile at each LED, and the
// prints that lie still. A picture and its caption are made only when the
// shutter fires. The prints at the bottom that have come up and lie still are
// laid once over the cloth and kept; a frame lays only the prints above them,
// from the top down, so a print's covered LEDs are never worked out. Each
// print keeps its own levels, 768 bytes, worked out again only when it has
// developed another eight standard ticks or a knob that colours it moves. No
// libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace InstantPrint {
const char* NAME = "Instant Print";
const char* const KNOB_LABELS[4] = {"Expiry", "Pile", "Chill", "Shutter"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t NP = 6;        // prints in play at once, at most
constexpr int32_t PW = 56, PH = 68;  // a print, in LEDs: a square picture with a deep border under it
constexpr int32_t IX = 3, IY = 4, IS = 50;  // the picture inside it
constexpr int32_t IA = IS * IS;
constexpr int32_t CB = PH - IY - IS, CA = PW * CB;  // the deep border under the picture, where a caption goes
constexpr int32_t EJ = 72;  // ticks the camera takes to push a print out
constexpr int32_t LD = 54;  // ticks it takes to drop on the pile
constexpr int32_t LV = 64;  // ticks to take one away
constexpr int32_t BK = 78;  // ticks to put one back
constexpr int32_t FIN = 1500;  // standard ticks to develop fully
constexpr int32_t T0 = EJ + LD + 180;  // ticks after the shot before someone starts to write on it
static const int32_t INK[3] = {40, 50, 118};  // ballpoint
static const int32_t OPA[3] = {34, 62, 66};    // the opacifier's teal
static const int32_t RAW[3] = {40, 34, 46};    // film the reagent never reached: no white pigment, so the negative shows
static const int32_t FRONT[3] = {156, 90, 44}; // the reagent's edge where it stopped

// the knobs' anchors at -1, 0 and 1
static const int32_t SHA[3] = {5400, 1200, 300};  // ticks between shots
static const int32_t RTA[3] = {110, 256, 560};    // how fast a print develops, Q8 of the standard
static const int32_t CNA[3] = {292, 246, 150};    // contrast, Q8
static const int32_t FLA[3] = {0, 12, 70};        // the blacks lifted
static const int32_t CRA[3] = {-2, 8, 40};        // the cast in red, green and blue
static const int32_t CGA[3] = {0, 1, 10};
static const int32_t CBA[3] = {2, -8, -34};
static const int32_t USA[3] = {0, 26, 250};   // how far the reagent can stop short
static const int32_t BLA[3] = {256, 236, 40}; // how easily it pools
static const int32_t RBA[3] = {0, 18, 70};    // how hard the rollers mark
static const int32_t VGA[3] = {0, 24, 190};   // how dark the corners go
static const int32_t FWA[3][3] = {{218, 216, 208}, {216, 210, 194}, {218, 204, 164}};  // the border

static const int32_t SUNSET[3][2][3] = {
    {{44, 46, 118}, {250, 150, 70}},
    {{30, 40, 96}, {236, 110, 120}},
    {{60, 70, 150}, {255, 196, 96}},
};
static const int32_t DAY[2][2][3] = {
    {{56, 120, 214}, {176, 210, 236}},
    {{90, 150, 220}, {210, 226, 236}},
};
static const int32_t PETAL[6][3] = {
    {226, 40, 54}, {244, 128, 176}, {250, 204, 44}, {244, 240, 226}, {158, 84, 208}, {250, 120, 40},
};

float expiryK = 0.0f, pileK = 2.0f, chillK = 0.0f, shutterK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint8_t VG[IS * IS];  // how far each LED of a picture is toward its corners, 0..255
static bool tablesBuilt = false;

static uint8_t* BG = nullptr;  // the cloth
static uint8_t* FB = nullptr;  // the frame, as the pile is laid over it
static uint8_t* RM = nullptr;  // how much of what lies under still shows, of 255
static uint8_t* UB = nullptr;  // the cloth and the prints that lie still on it
static uint8_t* IM = nullptr;  // the pictures as the light left them
static uint8_t* US = nullptr;  // where the reagent stops short: low first
static uint8_t* BL = nullptr;  // where it pools: high first
static int8_t RB[NP * IS];     // the rollers' marks, by row
static uint8_t CP[NP * CA];    // the caption: the pen's step at each LED of the border, 0 for none
static int32_t CH[NP];         // whether it has one
static int32_t WP[NP];         // how far the pen has got

static int32_t ST[NP];  // 0 free, 1 coming out of the camera, 2 lying, 3 going, 4 put back
static int32_t AG[NP];  // ticks in this state
static int32_t DV[NP];  // how far it has developed, Q8 standard ticks
static int32_t X0[NP], Y0[NP], A0[NP];  // where it moves from, Q8 LEDs, and its angle, 4096 to the turn
static int32_t X1[NP], Y1[NP], A1[NP];  // where it lies
static int32_t LK[NP];  // its luck with the faults, Q8
static int32_t SK[NP];  // what it shows
static int32_t PK[NP];  // the pile, bottom first
static int32_t pn = 0;
static uint8_t LT[NP * 768];  // each print's levels, by channel
static int32_t LKY[NP] = {-1, -1, -1, -1, -1, -1};  // what they were last worked out for

static int32_t init = 0, acc = 0, tk = 0, salt = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t nt = 0, fl = 0, lt = 0;
static int32_t gen = 0;  // counts every change to the pile
static int32_t cm = -1, cgen = -1, ck1 = 0, ck3 = 0;  // what UB was laid for

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t c255(int32_t v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a hash of two lattice points and a salt, -127..127
static int32_t hsh(int32_t i, int32_t j, int32_t s) {
  uint32_t h = ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)j * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b9u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  h = h ^ (h >> 15);
  return (int32_t)(h % 255u) - 127;
}
// value noise over the plane, cells of 1 << sh, -127..127
static int32_t vn2(int32_t x, int32_t y, int32_t sh, int32_t sl) {
  const int32_t i = x >> sh, j = y >> sh, m = (1 << sh) - 1, fx = x & m, fy = y & m;
  const int32_t a = hsh(i, j, sl), b = hsh(i + 1, j, sl), c = hsh(i, j + 1, sl), d = hsh(i + 1, j + 1, sl);
  const int32_t u = a + (((b - a) * fx) >> sh), v = c + (((d - c) * fx) >> sh);
  return u + (((v - u) * fy) >> sh);
}
// value noise along a line, cells of 1 << sh, -127..127
static int32_t vn(int32_t x, int32_t sh, int32_t sl) {
  const int32_t i = x >> sh, f = x & ((1 << sh) - 1);
  const int32_t a = hsh(i, 0, sl), b = hsh(i + 1, 0, sl);
  return a + (((b - a) * f) >> sh);
}
// a smooth step from a to b, 0..256
static int32_t ss(int32_t d, int32_t a, int32_t b) {
  if (d <= a) return 0;
  if (d >= b) return 256;
  const int32_t t = (d - a) * 256 / (b - a);
  return (t * t * (768 - 2 * t)) >> 16;
}

static void tables() {
  if (tablesBuilt) return;
  if (!BG) {
    const size_t sz = (size_t)N * 10 + (size_t)NP * IA * 5;
    uint8_t* m = (uint8_t*)PFMem::alloc(sz);
    if (!m) return;
    BG = m;
    FB = BG + N * 3;
    RM = FB + N * 3;
    UB = RM + N;
    IM = UB + N * 3;
    US = IM + NP * IA * 3;
    BL = US + NP * IA;
  }
  for (int32_t j = 0; j < IS; j++)
    for (int32_t i = 0; i < IS; i++) {
      const int32_t dx = 2 * i - IS + 1, dy = 2 * j - IS + 1, t = (dx * dx + dy * dy) * 255 / (2 * (IS - 1) * (IS - 1));
      VG[j * IS + i] = (uint8_t)((t * t) >> 8);
    }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

// the navy cloth, with its weave
static void cloth() {
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      const int32_t n = (vn2(x * 3, y * 3, 5, salt) + (vn2(x * 8, y * 8, 5, salt + 1) >> 1)) >> 3;
      const int32_t wv = ((x + (y >> 1)) & 1) == 0 ? 3 : -2;
      const int32_t ey = y < 20 ? 20 - y : y > 108 ? y - 108 : 0;
      const int32_t k = 256 - ey * 3;
      BG[o] = (uint8_t)c255(((30 + n + wv) * k) >> 8);
      BG[o + 1] = (uint8_t)c255(((38 + n + wv) * k) >> 8);
      BG[o + 2] = (uint8_t)c255(((76 + n * 2 + wv * 2) * k) >> 8);
    }
}

// one LED of a picture
static inline void px(int32_t k, int32_t i, int32_t j, int32_t r, int32_t g, int32_t b) {
  const int32_t q = (k * IA + j * IS + i) * 3;
  IM[q] = (uint8_t)c255(r);
  IM[q + 1] = (uint8_t)c255(g);
  IM[q + 2] = (uint8_t)c255(b);
}
static void mixpx(int32_t k, int32_t i, int32_t j, int32_t r, int32_t g, int32_t b, int32_t a) {
  if (i < 0 || i >= IS || j < 0 || j >= IS || a <= 0) return;
  if (a > 256) a = 256;
  const int32_t q = (k * IA + j * IS + i) * 3;
  IM[q] = (uint8_t)c255(IM[q] + (((r - IM[q]) * a) >> 8));
  IM[q + 1] = (uint8_t)c255(IM[q + 1] + (((g - IM[q + 1]) * a) >> 8));
  IM[q + 2] = (uint8_t)c255(IM[q + 2] + (((b - IM[q + 2]) * a) >> 8));
}
// a sky from its top colour to its horizon colour
static void sky(int32_t k, int32_t hz, const int32_t* t, const int32_t* h) {
  for (int32_t j = 0; j < IS; j++) {
    const int32_t f = j >= hz ? 256 : j * 256 / hz;
    for (int32_t i = 0; i < IS; i++)
      px(k, i, j, t[0] + (((h[0] - t[0]) * f) >> 8), t[1] + (((h[1] - t[1]) * f) >> 8), t[2] + (((h[2] - t[2]) * f) >> 8));
  }
}
// a round blot of colour, soft at the edge
static void disc(int32_t k, int32_t cx, int32_t cy, int32_t r, int32_t c0, int32_t c1, int32_t c2, int32_t soft) {
  const int32_t rr = r * r;
  for (int32_t j = cy - r - soft; j <= cy + r + soft; j++)
    for (int32_t i = cx - r - soft; i <= cx + r + soft; i++) {
      const int32_t d2 = (i - cx) * (i - cx) + (j - cy) * (j - cy);
      if (d2 <= rr) mixpx(k, i, j, c0, c1, c2, 256);
      else if (soft > 0) {
        const int32_t d = isqrt(d2 * 256) - r * 16;
        mixpx(k, i, j, c0, c1, c2, 256 - d * 256 / (soft * 16));
      }
    }
}

// the sea at sunset, the sun on the horizon and its road on the water
static void seaside(int32_t k) {
  const int32_t (*pal)[3] = SUNSET[rndi(3)];
  const int32_t hz = 24 + rndi(7);
  const int32_t sx = 9 + rndi(32);
  const int32_t sr = 4 + rndi(3);
  const int32_t sy = hz + 1 - rndi(sr + 3);
  sky(k, hz, pal[0], pal[1]);
  for (int32_t j = 0; j < hz; j++)
    for (int32_t i = 0; i < IS; i++) {
      const int32_t d2 = (i - sx) * (i - sx) + (j - sy) * (j - sy);
      if (d2 < sr * sr * 9) mixpx(k, i, j, 255, 200, 130, (sr * sr * 9 - d2) * 120 / (sr * sr * 9));
    }
  disc(k, sx, sy, sr, 255, 230, 170, 1);
  const int32_t bc = 44 + rndi(4);
  const int32_t sl = rndi(4096);
  for (int32_t j = hz; j < IS; j++) {
    const int32_t f = (j - hz) * 256 / (IS - hz);
    const int32_t s0 = 16 + ((pal[0][0] * f) >> 9), s1 = 30 + ((pal[0][1] * f) >> 9), s2 = 64 + ((pal[0][2] * f) >> 9);
    const int32_t wd = 1 + ((sr * 3) >> 2) + ((j - hz) >> 2);
    for (int32_t i = 0; i < IS; i++) {
      if (j >= bc + (vn(i * 16, 6, sl) >> 6)) {
        const int32_t sh = j - bc < 2 ? 40 : 0;
        px(k, i, j, 196 - sh, 160 - sh, 120 - sh);
        continue;
      }
      px(k, i, j, s0, s1, s2);
      const int32_t di = i - sx < 0 ? sx - i : i - sx;
      if (di <= wd && hsh(i >> 1, j, sl) > -30 + di * 10) mixpx(k, i, j, 255, 206, 140, 200 - di * 14);
      else if ((hsh(i >> 2, j, sl + 1) & 15) == 0) mixpx(k, i, j, 120, 120, 170, 90);
    }
  }
}

// a tree on a hill under clouds
static void hill(int32_t k) {
  const int32_t (*pal)[3] = DAY[rndi(2)];
  const int32_t hz = 24 + rndi(8);
  const int32_t sl = rndi(4096);
  sky(k, hz + 6, pal[0], pal[1]);
  for (int32_t j = 0; j < hz + 4; j++)
    for (int32_t i = 0; i < IS; i++) {
      const int32_t c = vn2(i * 14, j * 22, 7, sl) + (vn2(i * 30, j * 40, 7, sl + 1) >> 1) - 30;
      if (c > 0) mixpx(k, i, j, 250, 250, 248, c * 4);
    }
  const int32_t tx = 8 + rndi(34);
  const int32_t tr = 6 + rndi(4);
  for (int32_t i = 0; i < IS; i++) {
    const int32_t fy = hz + (vn(i * 8, 6, sl + 2) >> 5);
    const int32_t ny = hz + 8 + (vn(i * 6, 6, sl + 3) >> 4);
    for (int32_t j = fy; j < IS; j++) {
      if (j < ny) px(k, i, j, 92, 136 + ((j - fy) << 1), 120);
      else {
        const int32_t f = (j - ny) * 256 / (IS - ny + 1);
        px(k, i, j, 74 - ((f * 30) >> 8), 150 - ((f * 50) >> 8), 58 - ((f * 20) >> 8));
      }
    }
  }
  const int32_t gy = hz + 9 + (vn(tx * 6, 6, sl + 3) >> 4);
  const int32_t th = 9 + rndi(6);
  for (int32_t j = gy - th; j <= gy; j++)
    for (int32_t i = tx - 1; i <= tx; i++) px(k, i, j, 82, 56, 40);
  const int32_t cy = gy - th - (tr >> 1);
  disc(k, tx, cy, tr, 36, 92, 38, 0);
  disc(k, tx - (tr >> 2), cy - (tr >> 2), (tr * 2) / 3, 70, 136, 52, 1);
  for (int32_t j = cy - tr; j <= cy + tr; j++)
    for (int32_t i = tx - tr; i <= tx + tr; i++) {
      const int32_t d2 = (i - tx) * (i - tx) + (j - cy) * (j - cy);
      if (d2 <= tr * tr && hsh(i, j, sl + 4) > 70) mixpx(k, i, j, 24, 60, 26, 200);
    }
}

// a street at dusk, windows lit
static void street(int32_t k) {
  const int32_t (*pal)[3] = SUNSET[1 + rndi(2)];
  const int32_t top0[3] = {pal[0][0] >> 1, pal[0][1] >> 1, pal[0][2]};
  sky(k, 38, top0, pal[1]);
  if (rndi(2)) {
    const int32_t mx = 6 + rndi(38);
    const int32_t my = 5 + rndi(8);
    disc(k, mx, my, 2, 250, 244, 220, 1);
  }
  const int32_t sl = rndi(4096);
  int32_t x = -rndi(4);
  while (x < IS) {
    const int32_t bw = 5 + rndi(7);
    const int32_t bh = 14 + rndi(24);
    const int32_t top = IS - bh;
    const int32_t sh = rndi(24);
    for (int32_t i = x; i < x + bw; i++) {
      if (i < 0 || i >= IS) continue;
      for (int32_t j = top; j < IS; j++) {
        const bool lit = (i - x) % 3 == 1 && (j - top) % 3 == 1 && i < x + bw - 1 && j < IS - 3 && hsh(i, j, sl) > 0;
        if (lit) px(k, i, j, 255, 206, 110);
        else px(k, i, j, 36 + sh, 40 + sh, 66 + sh);
      }
    }
    x += bw + (rndi(3) == 0 ? 1 : 0);
  }
  for (int32_t i = 0; i < IS; i++) {
    px(k, i, IS - 2, 70, 60, 64);
    px(k, i, IS - 1, 54, 48, 54);
    if ((hsh(i >> 1, 0, sl + 1) & 7) == 0) mixpx(k, i, IS - 2, 255, 120, 80, 160);
  }
}

// a flower close up, the garden out of focus behind it
static void flower(int32_t k) {
  const int32_t sl = rndi(4096);
  for (int32_t j = 0; j < IS; j++)
    for (int32_t i = 0; i < IS; i++) {
      const int32_t n = vn2(i * 10, j * 10, 7, sl) >> 1;
      px(k, i, j, 46 + (n >> 1), 96 + n, 44 + (n >> 1));
    }
  for (int32_t b = 0; b < 4; b++) {
    const int32_t bx = rndi(IS);
    const int32_t by = rndi(IS);
    const int32_t br = 3 + rndi(3);
    disc(k, bx, by, br, 120, 170, 90, 3);
  }
  const int32_t* c = PETAL[rndi(6)];
  const int32_t kp = 4 + rndi(3);
  const int32_t cx = 18 + rndi(14);
  const int32_t cy = 18 + rndi(14);
  const int32_t R = 15 + rndi(6);
  for (int32_t j = cy - R - 1; j <= cy + R + 1; j++)
    for (int32_t i = cx - R - 1; i <= cx + R + 1; i++) {
      if (i < 0 || i >= IS || j < 0 || j >= IS) continue;
      const int32_t dx = i - cx, dy = j - cy, d2 = dx * dx + dy * dy;
      if (d2 == 0 || d2 > (R + 1) * (R + 1)) continue;
      const int32_t r = isqrt(d2 * 256);  // Q4
      const int32_t ct = dx * 4096 / r, st = dy * 4096 / r;  // Q8
      int32_t re = ct, im = st;
      for (int32_t n = 1; n < kp; n++) {
        const int32_t r2 = (re * ct - im * st) >> 8;
        im = (re * st + im * ct) >> 8;
        re = r2;
      }
      const int32_t cs = re;
      const int32_t lim = (R * (150 + ((106 * (256 + cs)) >> 9))) >> 4;  // Q4
      if (r < lim) {
        const int32_t t = r * 256 / (lim + 1);
        const int32_t sh = 150 + ((t * 106) >> 8) - (cs < -100 ? 30 : 0);
        px(k, i, j, (c[0] * sh) >> 8, (c[1] * sh) >> 8, (c[2] * sh) >> 8);
      }
    }
  const int32_t cr = 2 + (R >> 3);
  disc(k, cx, cy, cr, 120, 82, 30, 0);
  for (int32_t j = cy - cr; j <= cy + cr; j++)
    for (int32_t i = cx - cr; i <= cx + cr; i++)
      if (hsh(i, j, sl + 2) > 60) mixpx(k, i, j, 230, 180, 40, 220);
}

static void caption(int32_t k);

// a picture and its faults, when the shutter fires
static void expose(int32_t k) {
  const int32_t sk = rndi(4);
  SK[k] = sk;
  if (sk == 0) seaside(k);
  else if (sk == 1) hill(k);
  else if (sk == 2) street(k);
  else flower(k);
  LK[k] = 100 + rndi(241);
  const int32_t sl = rndi(65536);
  for (int32_t j = 0; j < IS; j++)
    for (int32_t i = 0; i < IS; i++) {
      const int32_t ed = i < IS - 1 - i ? i : IS - 1 - i;
      const int32_t u = j * 5 + ed * 2 + 24 + (vn2(i * 12, j * 12, 7, sl) >> 1) + (vn2(i * 40, j * 40, 7, sl + 1) >> 3);
      US[k * IA + j * IS + i] = (uint8_t)c255(u);
    }
  const int32_t nb = 1 + rndi(4);
  int32_t bx[4] = {0, 0, 0, 0}, by[4] = {0, 0, 0, 0}, br[4] = {0, 0, 0, 0};
  for (int32_t b = 0; b < nb; b++) {
    bx[b] = 4 + rndi(IS - 8);
    by[b] = 4 + rndi(IS - 8);
    br[b] = 4 + rndi(6);
  }
  for (int32_t j = 0; j < IS; j++)
    for (int32_t i = 0; i < IS; i++) {
      int32_t v = 0;
      for (int32_t b = 0; b < nb; b++) {
        const int32_t d = isqrt(((i - bx[b]) * (i - bx[b]) + (j - by[b]) * (j - by[b])) * 256);
        const int32_t w = 255 - d * 255 / (br[b] * 16) + (hsh(i, j, sl + 2 + b) >> 3);
        if (w > v) v = w;
      }
      BL[k * IA + j * IS + i] = (uint8_t)c255(v);
    }
  for (int32_t j = 0; j < IS; j++) {
    const int32_t ph = (j + (sl & 7)) % 9;
    RB[k * IS + j] = (int8_t)((ph == 0 ? 60 : ph == 1 ? -40 : 0) + (vn(j * 32, 6, sl + 3) >> 2));
  }
  caption(k);
}

// a caption in ballpoint on the deep border, a few words of joined loops; each LED keeps the step
// of the pen that reaches it, so the words write themselves out
static void caption(int32_t k) {
  const int32_t b0 = k * CA;
  for (int32_t n = 0; n < CA; n++) CP[b0 + n] = 0;
  WP[k] = 0;
  CH[k] = 0;
  if (rndi(5) >= 3) return;
  CH[k] = 1;
  const int32_t nw = 1 + rndi(3);
  const int32_t base = 9 + rndi(2);
  int32_t x = (5 + rndi(8)) << 8, step = 1, py = base;
  for (int32_t w = 0; w < nw; w++) {
    const int32_t nl = 2 + rndi(4);
    for (int32_t l = 0; l < nl; l++) {
      int32_t h = 2 + rndi(3);
      h += rndi(4) == 0 ? 2 : 0;
      const int32_t wd = 3 + rndi(2);
      const int32_t lp = rndi(2);
      if ((x >> 8) + wd + 4 >= PW) break;
      for (int32_t t = 0; t < 16; t++) {
        const int32_t xq = x + wd * t * 16 - lp * ((SIN[(t * 256) & 4095] * 384) >> 14);
        const int32_t y = base - ((h * SIN[t * 128]) >> 14), px = xq >> 8;
        if (px >= 0 && px < PW) {
          if (y >= 0 && y < CB && CP[b0 + y * PW + px] == 0) CP[b0 + y * PW + px] = (uint8_t)step;
          const int32_t my = (y + py) >> 1;
          if ((y - py > 1 || py - y > 1) && my >= 0 && my < CB && CP[b0 + my * PW + px] == 0) CP[b0 + my * PW + px] = (uint8_t)step;
        }
        py = y;
        if (step < 255) step++;
      }
      x += wd << 8;
    }
    x += (3 + rndi(3)) << 8;
  }
}

static void dropPrint(int32_t k) {
  gen++;
  ST[k] = 0;
  int32_t w = 0;
  for (int32_t n = 0; n < pn; n++)
    if (PK[n] != k) PK[w++] = PK[n];
  pn = w;
}
static int32_t freeSlot() {
  for (int32_t k = 0; k < NP; k++)
    if (ST[k] == 0) return k;
  // none free: the one on its way out goes now, or else the one at the bottom
  for (int32_t k = 0; k < NP; k++)
    if (ST[k] == 3) {
      dropPrint(k);
      return k;
    }
  const int32_t k = PK[0];
  dropPrint(k);
  return k;
}
static int32_t keptCount() {
  int32_t c = 0;
  for (int32_t n = 0; n < pn; n++)
    if (ST[PK[n]] != 3) c++;
  return c;
}
// where a new print lies: somewhere along the pile, away from the one on top
static void place(int32_t k) {
  const int32_t t1 = pn > 0 ? Y1[PK[pn - 1]] >> 8 : -100, t2 = pn > 1 ? Y1[PK[pn - 2]] >> 8 : -100;
  int32_t y = 64, best = -1;
  for (int32_t t = 0; t < 6; t++) {
    const int32_t c = 32 + rndi(65), d1 = c - t1 < 0 ? t1 - c : c - t1, d2 = c - t2 < 0 ? t2 - c : c - t2;
    const int32_t d = d1 < d2 ? d1 : d2;
    if (d > best) {
      best = d;
      y = c;
    }
  }
  X1[k] = (24 + rndi(17)) << 8;
  Y1[k] = y << 8;
  A1[k] = rndi(301) - 150;
}

static void shoot() {
  const int32_t k = freeSlot();
  expose(k);
  place(k);
  ST[k] = 1;
  AG[k] = 0;
  DV[k] = 0;
  X0[k] = 32 << 8;
  Y0[k] = -(PH >> 1) * 256;
  A0[k] = 0;
  PK[pn++] = k;
  fl = 255;
  gen++;
}
static void putBack() {
  const int32_t k = freeSlot();
  expose(k);
  place(k);
  ST[k] = 4;
  AG[k] = 0;
  DV[k] = (FIN + 600) << 8;
  WP[k] = 255;
  X0[k] = X1[k] + ((rndi(33) - 16) << 8);
  Y0[k] = (H + 46) << 8;
  A0[k] = A1[k] + rndi(161) - 80;
  for (int32_t n = pn; n > 0; n--) PK[n] = PK[n - 1];
  PK[0] = k;
  pn++;
  gen++;
}
static void takeAway() {
  for (int32_t n = 0; n < pn; n++) {
    const int32_t k = PK[n];
    if (ST[k] == 2 || ST[k] == 4) {
      X0[k] = X1[k];
      Y0[k] = Y1[k];
      A0[k] = A1[k];
      X1[k] = X0[k] + ((rndi(41) - 20) << 8);
      Y1[k] = (H + 48) << 8;
      A1[k] = A0[k] + rndi(121) - 60;
      ST[k] = 3;
      AG[k] = 0;
      gen++;
      return;
    }
  }
}

static int32_t interval() {
  const int32_t b = at3(SHA, k4);
  return b - (b >> 3) + rndi((b >> 2) + 1);
}

static void tick() {
  tk++;
  fl = (fl * 216) >> 8;
  const int32_t maxP = 1 + ((k2 + 128) >> 8);
  const int32_t rate = at3(RTA, k3);
  if (--nt <= 0) {
    shoot();
    nt = interval();
  }
  int32_t moving = 0;
  for (int32_t k = 0; k < NP; k++)
    if (ST[k] == 1 || ST[k] == 4) moving = 1;
  const int32_t kp = keptCount();
  if (kp > maxP && tk - lt > 14) {
    takeAway();
    lt = tk;
  } else if (kp < maxP && !moving && tk - lt > 30) {
    putBack();
    lt = tk;
  }
  for (int32_t k = 0; k < NP; k++) {
    const int32_t st = ST[k];
    if (st == 0) continue;
    AG[k]++;
    if (DV[k] < (FIN + 600) << 8) DV[k] += rate;
    if (CH[k] && WP[k] < 255 && st <= 2 && AG[k] >= T0) WP[k]++;
    if ((st == 1 && AG[k] >= EJ + LD) || (st == 4 && AG[k] >= BK)) {
      ST[k] = 2;
      gen++;
    }
    else if (st == 3 && AG[k] >= LV) dropPrint(k);
  }
}

// where a print is and how it is turned, this tick
static void pose(int32_t k, int32_t* P) {
  const int32_t st = ST[k], ag = AG[k];
  if (st == 2) {
    P[0] = X1[k];
    P[1] = Y1[k];
    P[2] = A1[k];
    return;
  }
  int32_t f, x0 = X0[k], y0 = Y0[k], a0 = A0[k];
  if (st == 1) {
    if (ag < EJ) {
      P[0] = x0;
      P[1] = y0 + PH * 256 * ag / EJ;
      P[2] = 0;
      return;
    }
    y0 += PH * 256;
    f = ss(ag - EJ, 0, LD);
  } else if (st == 4) {
    const int32_t t = 256 - ag * 256 / BK;
    f = 256 - ((t * t) >> 8);
  } else {
    const int32_t t = ag * 256 / LV;
    f = (t * t) >> 8;
  }
  P[0] = x0 + (((X1[k] - x0) * f) >> 8);
  P[1] = y0 + (((Y1[k] - y0) * f) >> 8);
  P[2] = a0 + (((A1[k] - a0) * f) >> 8);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &expiryK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pileK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &chillK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &shutterK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !BG) return;
  k1 = knob256(expiryK, -256, 256);
  k2 = knob256(pileK, 0, 1024);
  k3 = knob256(chillK, -256, 256);
  k4 = knob256(shutterK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    salt = rndi(65536);
    cloth();
    // the pile as it lies when the panel opens, and the newest still coming up
    pn = 0;
    for (int32_t k = 0; k < NP; k++) ST[k] = 0;
    const int32_t maxP = 1 + ((k2 + 128) >> 8);
    const int32_t iv = interval();
    const int32_t age = (iv * 2) / 5, rate = at3(RTA, k3);
    for (int32_t n = 0; n < maxP; n++) {
      const int32_t k = n, dv = (age + (maxP - 1 - n) * iv) * rate;
      expose(k);
      place(k);
      ST[k] = 2;
      AG[k] = 0;
      DV[k] = dv < (FIN + 600) << 8 ? dv : (FIN + 600) << 8;
      WP[k] = 255;
      PK[pn++] = k;
    }
    const int32_t top = maxP - 1, wp = age - T0;
    AG[top] = age;
    WP[top] = wp < 0 ? 0 : wp > 255 ? 255 : wp;
    if (age < EJ + LD) {
      // still on its way down from the camera
      ST[top] = 1;
      X0[top] = 32 << 8;
      Y0[top] = -(PH >> 1) * 256;
      A0[top] = 0;
    }
    nt = iv - age;
    tk = 100;
    cm = -1;
    init = 1;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// a print's levels this frame: the picture's dyes as far as they have come, through what is
// left of the opacifier
static void levels(int32_t k) {
  int32_t d = DV[k] >> 8;
  if (d > FIN) d = FIN;
  d &= ~7;
  const int32_t e = k1, c = k3, key = (d * 1024 + e + 256) * 1024 + c + 256;
  if (key == LKY[k]) return;
  LKY[k] = key;
  const int32_t clr = ss(d, 30, 760), p0 = ss(d, 40, 560), p1 = ss(d, 100, 800), p2 = ss(d, 220, FIN);
  int32_t con = at3(CNA, e);
  con = (con * (256 + (c >> 3))) >> 8;
  const int32_t fl0 = at3(FLA, e);
  const int32_t cr = at3(CRA, e) + (c < 0 ? (c * 14) >> 8 : (c * 22) >> 8);
  const int32_t cg = at3(CGA, e) + (c < 0 ? 0 : (c * 8) >> 8);
  const int32_t cb = at3(CBA, e) + (c < 0 ? -((c * 34) >> 8) : -((c * 30) >> 8));
  const int32_t cs[3] = {cr, cg, cb}, pp[3] = {p0, p1, p2};
  for (int32_t ch = 0; ch < 3; ch++) {
    const int32_t o = OPA[ch], p = pp[ch], ct = cs[ch], tb = k * 768 + ch * 256;
    for (int32_t v = 0; v < 256; v++) {
      int32_t g = 128 + (((v - 128) * con) >> 8) + ct;
      g = c255(g);
      g = fl0 + ((g * (256 - fl0)) >> 8);
      const int32_t dv = 255 - (((255 - g) * p) >> 8);
      LT[tb + v] = (uint8_t)(o + (((dv - o) * clr) >> 8));
    }
  }
}

// lays prints lo to hi - 1 of the pile from the top down into the frame: each LED keeps how much of
// what lies under it still shows, so the parts of a print that others cover are never worked out
static void lay(int32_t lo, int32_t hi) {
  memset(FB, 0, (size_t)N * 3);
  memset(RM, 255, (size_t)N);
  int32_t P[3] = {0, 0, 0};
  const int32_t e = k1;
  int32_t fw[3];
  for (int32_t i = 0; i < 3; i++)
    fw[i] = e < 0 ? FWA[0][i] + (FWA[1][i] - FWA[0][i]) * (e + 256) / 256 : FWA[1][i] + (FWA[2][i] - FWA[1][i]) * e / 256;
  const int32_t thU0 = at3(USA, e), thB0 = at3(BLA, e), rba = at3(RBA, e), vga0 = at3(VGA, e);
  for (int32_t n = hi - 1; n >= lo; n--) {
    const int32_t k = PK[n];
    pose(k, P);
    levels(k);
    const int32_t cxq = P[0], cyq = P[1], a = P[2] & 4095;
    const int32_t si = SIN[a] >> 2, co = SIN[(a + 1024) & 4095] >> 2;
    const int32_t asi = si < 0 ? -si : si, aco = co < 0 ? -co : co;
    const int32_t hx = ((28 * aco + 34 * asi) >> 12) + 3, hy = ((28 * asi + 34 * aco) >> 12) + 4;
    const int32_t cx = cxq >> 8, cy = cyq >> 8;
    const int32_t x0 = cx - hx < 0 ? 0 : cx - hx, x1 = cx + hx > W - 1 ? W - 1 : cx + hx;
    const int32_t y0 = cy - hy < 0 ? 0 : cy - hy, y1 = cy + hy > H - 1 ? H - 1 : cy + hy;
    if (y0 > y1 || x0 > x1) continue;
    const int32_t sdu = (256 * co + 512 * si) >> 12, sdv = (512 * co - 256 * si) >> 12;
    const int32_t lk = LK[k];
    const int32_t tu = (thU0 * lk) >> 8, thU = tu > 200 ? 200 : tu, thB = 256 - (((256 - thB0) * lk) >> 8);
    const int32_t rim = ss(DV[k] >> 8, 0, 400), vga = (vga0 * rim) >> 8, rbk = (rba * rim) >> 8, sat = 40 + ((ss(DV[k] >> 8, 100, 1100) * 216) >> 8);
    const int32_t lb = k * 768, ib = k * IA, sx = 256 * co, sy = -256 * si;
    const int32_t ch = CH[k], wp = WP[k], cb = k * CA;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dyq = y * 256 + 128 - cyq, dx0 = x0 * 256 + 128 - cxq;
      int32_t U = dx0 * co + dyq * si, V = dyq * co - dx0 * si;
      for (int32_t x = x0; x <= x1; x++, U += sx, V += sy) {
        const int32_t p = y * W + x;
        int32_t rm = RM[p];
        if (rm == 0) continue;
        const int32_t uq = (U >> 12) + PW * 128, vq = (V >> 12) + PH * 128;
        int32_t du = uq < PW * 256 - uq ? uq : PW * 256 - uq;
        const int32_t dvv = vq < PH * 256 - vq ? vq : PH * 256 - vq;
        if (dvv < du) du = dvv;
        const int32_t o = p * 3;
        if (du > -128) {
          const int32_t cov = du >= 128 ? 256 : du + 128;
          int32_t lu = uq >> 8, lv = vq >> 8;
          lu = lu < 0 ? 0 : lu >= PW ? PW - 1 : lu;
          lv = lv < 0 ? 0 : lv >= PH ? PH - 1 : lv;
          const int32_t i = lu - IX, j = lv - IY;
          int32_t r, g, b;
          if (i >= 0 && i < IS && j >= 0 && j < IS) {
            const int32_t q = ib + j * IS + i, u = US[q];
            if (u < thU) {
              if (u + 5 >= thU) {
                r = FRONT[0];
                g = FRONT[1];
                b = FRONT[2];
              } else {
                r = RAW[0];
                g = RAW[1];
                b = RAW[2];
              }
            } else {
              const int32_t q3 = q * 3;
              r = LT[lb + IM[q3]];
              g = LT[lb + 256 + IM[q3 + 1]];
              b = LT[lb + 512 + IM[q3 + 2]];
              if (sat < 256) {
                // the dyes come in as a grey ghost first and take their colour as they finish
                const int32_t Y = (r * 77 + g * 150 + b * 29) >> 8;
                r = Y + (((r - Y) * sat) >> 8);
                g = Y + (((g - Y) * sat) >> 8);
                b = Y + (((b - Y) * sat) >> 8);
              }
              if (rbk > 0) {
                const int32_t rb = (RB[k * IS + j] * rbk) >> 8;
                r += rb;
                g += rb;
                b += rb;
              }
              const int32_t bl = BL[q];
              if (bl > thB) {
                const int32_t t = (bl - thB) * 6;
                const int32_t m = ((t > 256 ? 256 : t) * rim) >> 8;
                r += ((250 - r) * m) >> 8;
                g += ((206 - g) * m) >> 8;
                b += ((150 - b) * m) >> 8;
                if (t < 90) {
                  const int32_t dk = ((90 - t) * rim) >> 8;
                  r -= (r * dk) >> 8;
                  g -= (g * dk * 2) >> 9;
                  b -= (b * dk * 3) >> 9;
                }
              }
              if (u < thU + 6 && thU > 0) {
                r = (r * 150) >> 8;
                g = (g * 110) >> 8;
                b = (b * 96) >> 8;
              }
              if (vga > 0 && VG[j * IS + i] > 0) {
                const int32_t v = (VG[j * IS + i] * vga) >> 8;
                r -= (r * v) >> 8;
                g -= (g * v) >> 8;
                b -= (b * v) >> 8;
              }
              r = c255(r);
              g = c255(g);
              b = c255(b);
            }
          } else {
            r = fw[0];
            g = fw[1];
            b = fw[2];
            if (j >= IS && ch) {
              const int32_t c = CP[cb + (j - IS) * PW + lu];
              if (c != 0 && c <= wp) {
                r = INK[0];
                g = INK[1];
                b = INK[2];
              }
            }
          }
          const int32_t w = cov == 256 ? rm : (cov * rm) >> 8;
          FB[o] = (uint8_t)(FB[o] + ((r * w) >> 8));
          FB[o + 1] = (uint8_t)(FB[o + 1] + ((g * w) >> 8));
          FB[o + 2] = (uint8_t)(FB[o + 2] + ((b * w) >> 8));
          rm = cov == 256 ? 0 : (rm * (256 - cov)) >> 8;
        }
        if (du < 128 && rm > 0) {
          // the shadow it throws to the lower right, on whatever lies under it
          const int32_t su = uq - sdu, sv = vq - sdv;
          int32_t ds = su < PW * 256 - su ? su : PW * 256 - su;
          const int32_t dsv = sv < PH * 256 - sv ? sv : PH * 256 - sv;
          if (dsv < ds) ds = dsv;
          if (ds > -300) rm -= (rm * ((ds > 300 ? 600 : ds + 300) * 120 / 600)) >> 8;
        }
        RM[p] = (uint8_t)rm;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !BG) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the prints at the bottom that have come up and lie still are laid once over the cloth, and
  // again only when the pile or the knobs that colour them change
  int32_t m = 0;
  while (m < pn && ST[PK[m]] == 2 && DV[PK[m]] >> 8 >= FIN) m++;
  if (m != cm || gen != cgen || k1 != ck1 || k3 != ck3) {
    lay(0, m);
    for (int32_t p = 0; p < N; p++) {
      const int32_t o = p * 3, rm = RM[p];
      if (rm == 255) {
        UB[o] = BG[o];
        UB[o + 1] = BG[o + 1];
        UB[o + 2] = BG[o + 2];
      } else {
        UB[o] = (uint8_t)(FB[o] + ((BG[o] * rm) >> 8));
        UB[o + 1] = (uint8_t)(FB[o + 1] + ((BG[o + 1] * rm) >> 8));
        UB[o + 2] = (uint8_t)(FB[o + 2] + ((BG[o + 2] * rm) >> 8));
      }
    }
    cm = m;
    cgen = gen;
    ck1 = k1;
    ck3 = k3;
  }
  lay(m, pn);
  const int32_t fq = fl >> 2;
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3, rm = RM[p];
    int32_t r = FB[o], g = FB[o + 1], b = FB[o + 2];
    if (rm == 255) {
      r = UB[o];
      g = UB[o + 1];
      b = UB[o + 2];
    } else if (rm > 0) {
      r += (UB[o] * rm) >> 8;
      g += (UB[o + 1] * rm) >> 8;
      b += (UB[o + 2] * rm) >> 8;
    }
    if (fq > 0) {
      r += ((255 - r) * fq) >> 8;
      g += ((255 - g) * fq) >> 8;
      b += ((250 - b) * fq) >> 8;
    }
    PFCanvas::setPixel(p & 63, p >> 6, (uint8_t)r, (uint8_t)g, (uint8_t)b);
  }
  PFCanvas::present();
}
}  // namespace InstantPrint
