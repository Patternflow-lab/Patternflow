// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slip Face
// Author:  patternflow-lab
// Lineage: original, pattern round 716; wide crests and half moons, each at their own spacing and speed, lit by how squarely the crest faces the moon there; a half moon shows only while its middle is on the lit slope it climbs, and takes light from it
// Twin:    incoming/pattern-study/patterns/slip-face.js (the JavaScript is the source of truth)
//
// The device's copy of Slip Face, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, five slow angles and the two
// families. A frame first finds where every crest, 14 as it opens and 24 at
// most, is in each of 82 columns, two interpolated sines apiece. Then it goes
// column by column. A crest takes two look-ups for its slope and some twenty
// multiplies for its two lights. One that shows then costs two divisions and,
// for each LED its light reaches, four multiplies and a look-up; a half moon
// first takes light from the dozen LEDs in front of it. Last, each lit LED adds
// two colours out of two tables. Nothing here is a float but the knobs, and
// nothing is allocated after setup().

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
constexpr int32_t TICK = 16667, MOST = 32, SIDE = 9;  // microseconds, 60 ticks a second; the most crests at once; how far to each side a slope is read, LEDs
constexpr uint32_t SAND[6] = {0x000000, 0x181412, 0x4e443c, 0xa29486, 0xdecfba, 0xfff2dc}, DUSK[6] = {0x000000, 0x15121c, 0x383050, 0x6a5f84, 0xaaa0ba, 0xe4dcea};
constexpr uint32_t GO[5] = {1300000, 830000, 1510000, 470000, 610000};  // the slow angles: two bends, the gust's edge, the moon twice
constexpr int32_t RUN[2] = {40, 130};  // how fast the wide ones and the half moons go, 65536ths a tick of the way from one crest to the next

float crestK = 0.0f, dunesK = 2.0f, moonK = 0.0f, reachK = 0.06f;  // where the Lab opens them

static uint32_t *COL = nullptr, *DIM = nullptr;  // the moon's light and the sky's, ten bits a channel, so that two add without a carry
static int16_t SIN[1025], HORN[1025], ROOT[1025], REACH[3][257], LIT[257];
static int32_t A[H_], B[H_];  // how much of each falls on an LED of the column being drawn, of 1024
static int32_t ys[W_ + 2 * SIDE][MOST], base_[MOST], pa[MOST], pb[MOST], pc[MOST];
static int32_t k_[4], want[4], at[2], turns_[2], gust, reach_, acc;
static uint32_t ph[5], seed = 1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }  // t in 256ths
static inline int32_t smooth(int32_t t) { return (t * t * (768 - 2 * t)) >> 16; }                // 0 to 256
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
  if (!COL) COL = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t)), DIM = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t v = SIN[i >> 1] >> 2;
    HORN[i] = (int16_t)(31000 - ((root(v * v + 8000000) * 46000) >> 12));      // as long as the sine, a row of arches, points down
    ROOT[i] = (int16_t)(134217728 / root((int64_t)(16384 + i * i) * 4096));  // Q14: one over the length of a slope of 1 in 128ths
  }
  for (int32_t i = 0; i <= 256; i++) {  // the light from the foot of a slope to its crest, of 1024: a narrow band, as it opens, a full slope
    const int32_t u = i * 16, v = (u * u) >> 12, w = (v * v) >> 12, z = (w * w) >> 12;
    REACH[0][i] = (int16_t)((w * 3 + z) >> 4), REACH[1][i] = (int16_t)((v * 3 + w * 5) >> 5), REACH[2][i] = (int16_t)((u * 3 + v * 5) >> 5);
  }
  for (int32_t i = 0; i < 1024; i++) COL[i] = ramp(SAND, i), DIM[i] = ramp(DUSK, i);
  first = true, gust = acc = 0, turns_[0] = turns_[1] = 0, reach_ = 9999, ph[3] = ph[4] = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 5; i++) ph[i] += GO[i];
  for (int32_t f = 0; f < 2; f++) {
    at[f] += RUN[f] + ((RUN[f] * gust) >> 11);
    if (at[f] >= 65536) at[f] -= 65536, turns_[f]++;
  }
  gust -= (gust >> 7) + (gust > 0 ? 1 : 0);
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
    for (uint32_t i = 0; i < 3; i++) ph[i] = hash(seed + i);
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
  const int32_t line = imax(0, -k_[0]), arch = imax(0, k_[0]), full = imax(0, k_[3]), thin = imax(0, -k_[3]);
  const int32_t gap = k_[1] < 512 ? mix(20500, 14800, k_[1] >> 1) : mix(14800, 9000, (k_[1] - 512) >> 1);  // from one wide crest to the next, 256ths of an LED
  const int32_t tall = mix(256, 130, k_[1] >> 2), tilt = (line * 150) >> 8, half = 28000 + tilt * 32, blow = 256 - ((imax(0, k_[1] - 512) * 5) >> 4);
  const int32_t longest = mix(mix(13000, 16000, full), 8200, thin), brief = mix(mix(4600, 6400, full), 2600, thin), cap = mix(mix(1024, 840, full), 1300, thin);  // how far the light reaches on a wide slope and on a half moon, and how bright it is
  int32_t m = 0, wide = 0;
  for (int32_t f = 0; f < 2; f++) {
    const int32_t G = f ? (gap * 170) >> 8 : gap, far = half / G + 1;
    for (int32_t j = -far; j <= far && m < MOST; j++, m++) {
      const uint32_t h = hash((uint32_t)((j - turns_[f]) * 2 + f) + seed);
      base_[m] = 16384 + j * G + ((at[f] * (G >> 4)) >> 12) + ((((int32_t)(h & 255) - 128) * G) >> 11), pb[m] = 470 + (int32_t)((h >> 23) & 255), pc[m] = 16 + (int32_t)((h >> 8) & 31), pa[m] = f ? 16384 - pc[m] * pb[m] : (int32_t)((h >> 8) & 65535);
    }
    if (!f) wide = m;
  }
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = 65536 - (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 14), p3 = (int32_t)(ph[2] >> 15);
  const int32_t bend = (mix(mix(3400, 2300, line), 900, arch) * tall) >> 8, own = (mix(mix(1500, 900, line), 800, arch) * tall) >> 8, horns = (arch * 8 * tall) >> 8, moon = (mix(2300, 900, line) * tall) >> 8;
  const auto crest = [&](int32_t i, int32_t x) {  // where a crest is in this column, 256ths of an LED
    const int32_t y = base_[i] + ((sin14(x * 560 + ((base_[i] * 3) >> 1) + p0) * bend) >> 14) + (x - 32) * tilt;
    if (i >= wide) return y - ((sin14(x * pb[i] + pa[i]) * moon) >> 14);  // a half moon, horns down
    return y + ((sin14(x * 980 + pa[i] + p1) * own) >> 14) + (horns ? (wave(HORN, x * 1500 + pa[i]) * horns) >> 14 : 0);
  };
  const int32_t az = (k_[2] < 0 ? mix(5000, -7800, -k_[2]) : mix(5000, 8000, k_[2])) + ((sin14((int32_t)(ph[3] >> 16)) * 2600) >> 14), over = (az * 5) >> 2;
  const int32_t sx = sin14(az) >> 4, cx = sin14(az + 16384) >> 4, dx = -sin14(over) >> 4, ex = sin14(over + 16384) >> 4;
  const int32_t low = 1160 + imax(0, iabs(sx) - 440) * 5, sky = (imin(1024, iabs(sx) * 2) * 7) >> 3;

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t mx = 26 - ((k_[2] * 34) >> 8) + ((sin14((int32_t)(ph[4] >> 16)) * 9) >> 14), my = 64 + ((sin14((int32_t)(ph[3] >> 15)) * 34) >> 14);
  for (int32_t x = 0; x < W_ + 2 * SIDE; x++)
    for (int32_t i = 0; i < m; i++) ys[x][i] = crest(i, x - SIDE);
  for (int32_t i = wide; i < m; i++) {  // how much of a half moon there is, from where its middle stands between two wide crests
    const int32_t* const y = ys[pc[i] + SIDE];
    int32_t w = 0;
    while (w < wide && y[w] <= y[i]) w++;
    pc[i] = (smooth(clip(((w ? y[i] - y[w - 1] : 65536) - 2400) >> 4, 0, 256)) * smooth(clip(((longest - 300 - (w < wide ? y[w] - y[i] : 65536)) * 5) >> 6, 0, 256))) >> 8;
  }
  for (int32_t x = 0; x < W_; x++) {
    const int32_t* const y = ys[x + SIDE];
    memset(A, 0, sizeof A), memset(B, 0, sizeof B);
    for (int32_t i = 0, w = 0; i < m; i++) {
      const int32_t yc = y[i], steep = clip((ys[x + SIDE + 1][i] - ys[x + SIDE - 1][i]) >> 1, -2040, 2040), slope = clip(((ys[x + 2 * SIDE][i] - ys[x][i]) * 57) >> 10, -2040, 2040), q = ROOT[iabs(slope) >> 1];
      const int32_t f1 = imax(0, ((((slope * sx) >> 8) + cx) * q) >> 14), f2 = imax(0, ((((slope * dx) >> 8) + ex) * q) >> 14), g = (f1 * f1) >> 10, g2 = (g * g) >> 10, g4 = (g2 * g2) >> 10;  // how squarely it faces the moon here, and the sky across from it, of 1024
      const int32_t dy = (yc >> 8) - my, pool = 1024 - imin(520, (((x - mx) * (x - mx) * 3 + dy * dy) * 700) >> 13), pond = 1024 - imin(740, (((x + mx - 63) * (x + mx - 63) * 3 + dy * dy) * 600) >> 13);  // the moon is brightest in one place, the sky across from it, and both wander
      int32_t a = (((((g * 640 + ((g4 * g4) >> 10) * 384) >> 10) * low) >> 10) * pool) >> 10, c = (((((f2 * f2) >> 10) * sky) >> 10) * pond) >> 10, reach = longest, shade = 0;
      if (i < wide) {
        if (i) reach = imin(reach, yc - y[i - 1]);
        if (reach < 256) continue;
      } else {
        while (w < wide && y[w] <= yc) w++;
        while (w > 0 && y[w - 1] > yc) w--;
        const int32_t behind = w ? yc - y[w - 1] : 65536, ahead = w < wide ? y[w] - yc : 65536;  // from the wide crest it left, and to the one it climbs to
        const int32_t ends = smooth(clip(((sin14(x * pb[i] + pa[i]) + mix(7000, 16000, line)) * 45) >> 12, 0, 256));
        const int32_t e = (((pc[i] * ends) >> 8) * smooth(clip((ahead - 1100) >> 3, 0, 256)) * smooth(clip((behind - 1200) >> 4, 0, 256))) >> 16;
        if (e < 8) continue;
        a = (a * e * 17) >> 12, c = (c * e * 17) >> 12, reach = mix(1300, brief, ends), shade = (e * smooth(clip((ahead - 1700) >> 4, 0, 256))) >> 8;
      }
      c = (c * imin(1024, 1300 - a)) >> 10;
      if (yc < -13000 || yc - reach > 32768) continue;
      a = imin(1023, (a * cap) >> 10), c = imin(1023, (c * cap) >> 10);
      if (shade)
        for (int32_t v = imax(0, (yc + 128) >> 8), last = imin(H_ - 1, (yc + 2900) >> 8); v <= last; v++) {  // its shadow on the slope in front of it
          const int32_t u = clip(256 - (((v * 256 - yc) * 22) >> 8), 0, 256), left = 1024 - ((((u * u) >> 8) * shade * 15) >> 10);
          A[v] = (A[v] * left) >> 10, B[v] = (B[v] * left) >> 10;
        }
      const int32_t inv = 16777216 / reach, soft = imin(1700, 6400000 / ROOT[iabs(steep) >> 1]), edge = soft >> 1, sinv = 16777216 / soft;
      for (int32_t v = imax(0, (yc - reach + 255) >> 8), last = imin(H_ - 1, (yc + edge) >> 8); v <= last; v++) {
        const int32_t d = yc - v * 256, e = (LIT[d <= 0 ? 256 : 256 - ((d * inv) >> 16)] * (d >= edge ? 256 : ((d + edge) * sinv) >> 16)) >> 8;
        A[v] = imax(A[v], (e * a) >> 10), B[v] = imax(B[v], (e * c) >> 10);
      }
      if (gust > 64) {  // light that has left the crest, thinner the further it goes
        const int32_t far = 1024 + ((((gust * (900 + ((sin14(x * 2300 + pa[i] + p2) + sin14(x * 3700 + pa[i] - p3)) >> 6))) >> 9) * blow) >> 8), t = imin(256, gust >> 2), finv = 16777216 / far;
        for (int32_t v = imax(0, (yc + 255) >> 8), last = imin(H_ - 1, (yc + far) >> 8); v <= last; v++) {
          const int32_t u = 256 - (((v * 256 - yc) * finv) >> 16), e = (((u * u) >> 8) * t) >> 8;
          A[v] = imax(A[v], (e * a) >> 9), B[v] = imax(B[v], (e * c) >> 9);
        }
      }
    }
    for (int32_t v = 0; v < H_; v++) {
      if (A[v] + B[v] < 40) continue;  // under what the panel shows
      const uint32_t c = COL[A[v]] + DIM[B[v]], r = c >> 20, e = (c >> 10) & 1023, f = c & 1023;
      PFCanvas::setPixel(x, v, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(e > 255 ? 255 : e), (uint8_t)(f > 255 ? 255 : f));
    }
  }
  PFCanvas::present();
}
}  // namespace SlipFace
