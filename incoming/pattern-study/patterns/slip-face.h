// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slip Face
// Author:  patternflow-lab
// Lineage: original, pattern round 716; two families of crest lines at their own spacing and speed, sorted again in every column so that whichever is ahead there keeps the light, and each crest lit by how squarely it faces the moon
// Twin:    incoming/pattern-study/patterns/slip-face.js (the JavaScript is the source of truth)
//
// The device's copy of Slip Face, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, five slow angles and the two
// families. A frame goes column by column. In each, every crest, 10 as it
// opens and 34 at most, takes three interpolated sines for its place, a fourth
// for the half moons, a look-up for its slope and eight multiplies for its two
// lights, and is sorted among the others, which are nearly in order from the
// column before. A crest that shows then costs two divisions and, for each LED
// its light reaches, four multiplies and a look-up. Last, each lit LED adds two
// colours out of two tables. Nothing here is a float but the knobs, and nothing
// is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SlipFace {
const char* NAME = "Slip Face";
const char* const KNOB_LABELS[4] = {"Crest", "Dunes", "Moon", "Reach"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr int32_t TICK = 16667, MOST = 48;  // microseconds, 60 ticks a second; the most crests at once
constexpr uint32_t MOONLIT[6] = {0x000000, 0x101420, 0x30405c, 0x7490ac, 0xc0d0d8, 0xfff8e8}, PLUM[6] = {0x000000, 0x180c18, 0x502848, 0x985878, 0xd49cac, 0xf4d8dc};
constexpr uint32_t GO[5] = {1300000, 830000, 610000, 1510000, 470000};  // the slow angles: three bends, the gust's edge, the moon
constexpr int32_t RUN[2] = {31, 66};  // how fast each family goes, 65536ths a tick of the way from one crest to the next
constexpr int32_t NEAR_ = 2048;       // where two crests are closer than this they share their light, 256ths of an LED

float crestK = 0.0f, dunesK = 2.0f, moonK = 0.0f, reachK = 0.06f;  // where the Lab opens them

static uint32_t *COL = nullptr, *DIM = nullptr;  // the moon's light and the sky's, ten bits a channel, so that two add without a carry
static uint16_t *A = nullptr, *B = nullptr;      // how much of each falls on an LED, of 1024
static int16_t SIN[1025], HORN[1025], ROOT[1025], REACH[3][257], LIT[257];
static int32_t ys[3][MOST], base_[MOST], pa[MOST], pb[MOST], order_[MOST], root_[MOST], l1[MOST], l2[MOST];
static int32_t k_[4], want[4], at[2], turns_[2], gust, reach_, acc;
static uint32_t ph[5], seed = 1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }  // t in 256ths
static inline int32_t wave(const int16_t* t, int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6);
}
static inline int32_t sin14(int32_t a) { return wave(SIN, a); }
static int32_t root(int64_t n) {
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= n) r += b;
  return r;
}
static uint32_t ramp(const uint32_t* s, int32_t i) {
  const int32_t n = imin(4, (i * 5) >> 10), f = i * 5 - n * 1024;
  uint32_t c = 0;
  for (int32_t b = 16; b >= 0; b -= 8) {
    const int32_t p = (s[n] >> b) & 255, q = (s[n + 1] >> b) & 255;
    c = (c << 10) + (uint32_t)(p + (((q - p) * f) >> 10));
  }
  return c;
}
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}

void setup() {
  if (!A) A = (uint16_t*)PFMem::alloc(W_ * H_ * sizeof(uint16_t)), B = (uint16_t*)PFMem::alloc(W_ * H_ * sizeof(uint16_t)), COL = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t)), DIM = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t v = SIN[i >> 1] >> 2;
    HORN[i] = (int16_t)(18000 - ((root(v * v + 500000) * 33600) >> 12));  // as long and as high as the sine, a row of arches, points down
    ROOT[i] = (int16_t)(134217728 / root((int64_t)(16384 + i * i) * 4096));        // Q14: one over the length of a slope of 1 in 128ths
  }
  for (int32_t i = 0; i <= 256; i++) {  // the light from the foot of a slope to its crest, of 1024: a thread, as it opens, a full slope
    const int32_t u = i * 16, v = (u * u) >> 12, w = (v * v) >> 12, z = (w * w) >> 12;
    REACH[0][i] = (int16_t)((z * w) >> 14), REACH[1][i] = (int16_t)((v * 3 + w * 5) >> 5), REACH[2][i] = (int16_t)((u * 3 + v * 5) >> 5);
  }
  for (int32_t i = 0; i < 1024; i++) COL[i] = ramp(MOONLIT, i), DIM[i] = ramp(PLUM, i);
  first = true, gust = acc = 0, turns_[0] = turns_[1] = 0, reach_ = 9999, ph[4] = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 5; i++) ph[i] += GO[i];
  for (int32_t f = 0; f < 2; f++) {
    at[f] += RUN[f] + ((RUN[f] * gust) >> 10);
    if (at[f] >= 65536) at[f] -= 65536, turns_[f]++;
  }
  gust -= (gust >> 6) + (gust > 0 ? 1 : 0);
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&crestK, &dunesK, &moonK, &reachK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false, seed = esp_random();
    for (uint32_t i = 0; i < 4; i++) ph[i] = hash(seed + i);
    at[0] = (int32_t)(hash(seed + 9) & 65535), at[1] = (int32_t)(hash(seed + 10) & 65535);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) gust = 4096;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  if (reach_ != k_[3]) {
    reach_ = k_[3];
    const int16_t* const q = REACH[reach_ < 0 ? 0 : 2];
    for (int32_t i = 0; i <= 256; i++) LIT[i] = (int16_t)mix(REACH[1][i], q[i], iabs(reach_));
  }
  memset(A, 0, W_ * H_ * sizeof(uint16_t)), memset(B, 0, W_ * H_ * sizeof(uint16_t));
  const int32_t line = imax(0, -k_[0]), arch = imax(0, k_[0]), full = imax(0, k_[3]);
  const int32_t gap = k_[1] < 512 ? mix(25000, 16600, k_[1] >> 1) : mix(16600, 7400, (k_[1] - 512) >> 1);  // from one large dune to the next, 256ths of an LED; the small ones are closer
  const int32_t tall = mix(256, 130, k_[1] >> 2), tilt = (line * 300) >> 8, half = 23400 + tilt * 32, longest = mix(9000, 14000, full), foot = mix(140, 256, full);
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = 65536 - (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 16), p3 = (int32_t)(ph[3] >> 14), p4 = (int32_t)(ph[3] >> 15);
  int32_t m = 0;
  for (int32_t f = 0; f < 2; f++) {
    const int32_t G = f ? (gap * 190) >> 8 : gap, far = half / G + 1;
    for (int32_t j = -far; j <= far && m < MOST; j++, m++) {
      const uint32_t h = hash((uint32_t)((j - turns_[f]) * 2 + f) + seed);
      const int32_t y = 16384 + j * G + ((at[f] * (G >> 4)) >> 12) + ((((int32_t)(h & 255) - 128) * G) >> 11);
      pa[m] = (int32_t)((h >> 8) & 65535), pb[m] = (int32_t)((h >> 3) & 65535), order_[m] = m, base_[m] = y;
    }
  }
  const int32_t bend = (mix(mix(3300, 700, line), 700, arch) * tall) >> 8, own = (mix(mix(1300, 700, line), 900, arch) * tall) >> 8, horns = (arch * 8 * tall) >> 8;
  const auto crest = [&](int32_t i, int32_t x) {  // where a crest is in this column, 256ths of an LED
    const int32_t y = base_[i];
    int32_t v = y + ((sin14(x * 620 + ((y * 3) >> 1) + p0) * bend) >> 14) + ((sin14(x * 980 + pa[i] + p1) * own) >> 14) + ((sin14(x * 1500 + pb[i] + p2) * (own >> 2)) >> 14) + (x - 32) * tilt;
    if (horns) v += (wave(HORN, x * 1500 + pa[i]) * horns) >> 14;
    return v;
  };
  const int32_t az = (k_[2] < 0 ? mix(5000, -9400, -k_[2]) : mix(5000, 9800, k_[2])) + ((sin14((int32_t)(ph[4] >> 16)) * 2600) >> 14), over = (az * 5) >> 2;
  const int32_t sx = sin14(az) >> 4, cx = sin14(az + 16384) >> 4, dx = -sin14(over) >> 4, ex = sin14(over + 16384) >> 4;
  const int32_t moon = 1024 + imax(0, iabs(sx) - 440), sky = (imin(1024, iabs(sx) * 2) * 3) >> 2;
  int32_t *was = ys[0], *y = ys[1], *next = ys[2];
  for (int32_t i = 0; i < m; i++) was[i] = crest(i, -1), y[i] = crest(i, 0);
  for (int32_t x = 0; x < W_; x++) {
    for (int32_t i = 0; i < m; i++) {
      next[i] = crest(i, x + 1);
      const int32_t slope = clip((next[i] - was[i]) >> 1, -2040, 2040), q = root_[i] = ROOT[iabs(slope) >> 1];
      const int32_t f1 = imax(0, ((((slope * sx) >> 8) + cx) * q) >> 14), f2 = imax(0, ((((slope * dx) >> 8) + ex) * q) >> 14);  // how squarely it faces the moon here, and the sky across from it, of 1024
      l1[i] = imin(1023, (((f1 * f1) >> 10) * moon) >> 10), l2[i] = (((f2 * f2) >> 10) * sky) >> 10;
    }
    for (int32_t i = 1; i < m; i++) {
      const int32_t o = order_[i];
      int32_t j = i - 1;
      while (j >= 0 && y[order_[j]] > y[o]) order_[j + 1] = order_[j], j--;
      order_[j + 1] = o;
    }
    for (int32_t i = 1; i < m; i++) {
      const int32_t o = order_[i], b = order_[i - 1], n = i + 1 < m ? order_[i + 1] : o, yc = y[o], len = yc - y[b];
      if (yc < -4096 || yc - len > 34000 || len < 64) continue;
      const int32_t below = n == o ? 0 : imax(0, NEAR_ - (y[n] - yc)) >> 4, above = imax(0, NEAR_ - len) >> 4, size = imin(1024, (len * 5) >> 4);  // a small dune is a low one, and gets less
      const int32_t a = ((l1[o] + (((l1[n] - l1[o]) * below + (l1[b] - l1[o]) * above) >> 8)) * size) >> 10, c = ((l2[o] + (((l2[n] - l2[o]) * below + (l2[b] - l2[o]) * above) >> 8)) * size) >> 10;
      const int32_t reach = imin(imin(len, longest), 1500 + ((len * foot) >> 8)), inv = 16777216 / reach, soft = imin(1600, 5900000 / root_[o]), edge = soft >> 1, sinv = 16777216 / soft;
      const int32_t v0 = imax(0, (yc - reach + 255) >> 8), v1 = imin(H_ - 1, (yc + edge) >> 8);
      uint16_t *pA = A + v0 * W_ + x, *pB = B + v0 * W_ + x;
      for (int32_t v = v0; v <= v1; v++, pA += W_, pB += W_) {
        const int32_t d = yc - v * 256, e = (LIT[d <= 0 ? 256 : 256 - ((d * inv) >> 16)] * (d >= edge ? 256 : ((d + edge) * sinv) >> 16)) >> 8, la = (e * a) >> 10, lb = (e * c) >> 10;
        if (la > *pA) *pA = (uint16_t)la;
        if (lb > *pB) *pB = (uint16_t)lb;
      }
      if (gust > 64) {  // light that has left the crest, thinner the further it goes
        const int32_t far = 1024 + ((gust * (900 + ((sin14(x * 2300 + pa[o] + p3) + sin14(x * 3700 + pb[o] - p4)) >> 6))) >> 9), g = imin(256, gust >> 3), finv = 16777216 / far;
        for (int32_t v = imax(0, (yc + 255) >> 8), last = imin(H_ - 1, (yc + far) >> 8); v <= last; v++) {
          const int32_t u = 256 - (((v * 256 - yc) * finv) >> 16), e = (((u * u) >> 8) * g) >> 8, p = v * W_ + x;
          A[p] = (uint16_t)imax(A[p], (e * a) >> 9), B[p] = (uint16_t)imax(B[p], (e * c) >> 9);
        }
      }
    }
    int32_t* const spare = was;
    was = y, y = next, next = spare;
  }

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint16_t *a = A, *b = B;
  for (int32_t v = 0; v < H_; v++)
    for (int32_t x = 0; x < W_; x++, a++, b++) {
      if (*a + *b < 40) continue;  // under what the panel shows
      const uint32_t c = COL[*a] + DIM[*b], r = c >> 20, e = (c >> 10) & 1023, f = c & 1023;
      PFCanvas::setPixel(x, v, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(e > 255 ? 255 : e), (uint8_t)(f > 255 ? 255 : f));
    }
  PFCanvas::present();
}
}  // namespace SlipFace
