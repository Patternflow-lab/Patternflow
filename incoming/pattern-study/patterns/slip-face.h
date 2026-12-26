// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slip Face
// Author:  patternflow-lab
// Lineage: original, pattern round 716; wide crests and small ridges, each at their own spacing and speed, amber where a crest leans to the right and magenta where it leans to the left; a ridge shows only while its middle is on the lit slope it climbs; new colours and knobs, 26 December
// Twin:    incoming/pattern-study/patterns/slip-face.js (the JavaScript is the source of truth)
//
// The device's copy of Slip Face, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, five slow angles and the two
// families. A frame first finds where every crest is in each of 82 columns,
// three interpolated sines apiece. Then it goes column by column. A crest that
// shows takes a look-up and some fifteen multiplies for its slope and its two
// lights, two divisions, and for each LED its light reaches four multiplies and
// a look-up; a ridge first takes light from the dozen LEDs in front of it.
// Last, each lit LED adds two colours out of two tables, which are painted
// again only while Colour turns. Nothing here is a float but the knobs, and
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
const char* const KNOB_LABELS[4] = {"Bend", "Dunes", "Colour", "Reach"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr int32_t TICK = 16667, MOST = 32, SIDE = 9;  // microseconds, 60 ticks a second; the most crests at once; how far to each side a slope is read, LEDs
// Six colours from dark to the brightest, for Colour at -1, 0 and 1. The panel shows them 1.62 times as saturated as they are written.
constexpr uint32_t SUN[3][6] = {{0x000000, 0x191045, 0x3c2384, 0x764fbc, 0xb386d9, 0xe4c8ef}, {0x000000, 0x3a1031, 0x982c5a, 0xd16b54, 0xe3af58, 0xf2df9a}, {0x000000, 0x461b0f, 0xa55127, 0xdc9943, 0xecd167, 0xf7efb0}};  // on what leans to the right
constexpr uint32_t DUSK[3][6] = {{0x000000, 0x130e41, 0x2b247e, 0x5047b0, 0x9187d6, 0xccc7ec}, {0x000000, 0x250f35, 0x6f225e, 0xaa376f, 0xd46d86, 0xe7b1a2}, {0x000000, 0x441312, 0x9d3c26, 0xd37742, 0xe2ad63, 0xf1dba5}};  // and to the left
constexpr uint32_t GO[5] = {2000000, 830000, 1510000, 470000, 610000};  // the slow angles: two bends, the gust's edge, where the light is brightest twice
constexpr int32_t RUN[2] = {50, 130};  // how fast the wide ones and the ridges go, 65536ths a tick of the way from one crest to the next

float bendK = 0.0f, dunesK = 2.0f, colourK = 0.0f, reachK = 0.06f;  // where the Lab opens them

static uint32_t *COL = nullptr, *DIM = nullptr;  // the two lights, ten bits a channel, so that two add without a carry
static int16_t SIN[1025], ROOT[1025], REACH[3][257], LIT[257];
static int32_t A[H_], B[H_];  // how much of each falls on an LED of the column being drawn, of 1024
static int32_t ys[W_ + 2 * SIDE][MOST], base_[MOST], pa[MOST], pb[MOST], pc[MOST];
static int32_t k_[4], want[4], at[2], turns_[2], gust, reach_, colour_, acc;
static uint32_t ph[5], seed = 1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }  // t in 256ths
static inline int32_t smooth(int32_t t) { return (t * t * (768 - 2 * t)) >> 16; }                // 0 to 256
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static int32_t root(int64_t n) {
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= n) r += b;
  return r;
}
static void paint(uint32_t* t, const uint32_t (*p)[6], int32_t k) {
  memset(t, 0, 1024 * sizeof(uint32_t));
  for (int32_t b = 0; b < 24; b += 8) {
    int32_t s[6];
    for (int32_t n = 0; n < 6; n++) s[n] = mix((p[1][n] >> b) & 255, (p[k < 0 ? 0 : 2][n] >> b) & 255, iabs(k));
    for (int32_t i = 0; i < 1024; i++) {
      const int32_t n = (i * 5) >> 10;
      t[i] += (uint32_t)(s[n] + (((s[n + 1] - s[n]) * (i * 5 - n * 1024)) >> 10)) << ((b * 5) >> 2);
    }
  }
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
  for (int32_t i = 0; i <= 1024; i++) ROOT[i] = (int16_t)(134217728 / root((int64_t)(16384 + i * i) * 4096));  // Q14: one over the length of a slope of 1 in 128ths
  for (int32_t i = 0; i <= 256; i++) {  // the light from the foot of a slope to its crest, of 1024: a thin line, as it opens, a full slope
    const int32_t u = i * 16, v = (u * u) >> 12, w = (v * v) >> 12;
    REACH[0][i] = (int16_t)((v + w) >> 3), REACH[1][i] = (int16_t)((v * 3 + w) >> 4), REACH[2][i] = (int16_t)((u + v * 3) >> 4);
  }
  first = true, gust = acc = 0, turns_[0] = turns_[1] = 0, reach_ = colour_ = 9999, ph[3] = ph[4] = 0;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 5; i++) ph[i] += GO[i];
  const int32_t pace = k_[1] < 512 ? mix(140, 256, k_[1] >> 1) : mix(256, 480, (k_[1] - 512) >> 1);  // so that a few wide dunes and many close ones cross the panel alike
  for (int32_t f = 0; f < 2; f++) {
    at[f] += (RUN[f] * pace * (2048 + gust)) >> 19;
    if (at[f] >= 65536) at[f] -= 65536, turns_[f]++;
  }
  gust -= (gust >> 7) + (gust > 0 ? 1 : 0);
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&bendK, &dunesK, &colourK, &reachK};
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
  if (colour_ != k_[2]) colour_ = k_[2], paint(COL, SUN, colour_), paint(DIM, DUSK, colour_);
  const int32_t flex = k_[0] + 256, full = imax(0, k_[3]), less = imax(0, -k_[3]), thin = (less * (768 - less)) >> 9;
  const int32_t gap = k_[1] < 512 ? mix(27000, 13000, k_[1] >> 1) : mix(13000, 5400, (k_[1] - 512) >> 1);  // from one wide crest to the next, 256ths of an LED
  const int32_t longest = imin(thin ? mix(12000, 2600, thin) : mix(12000, 24000, full), (gap * mix(178, 204, full)) >> 8), brief = mix(mix(4600, 6400, full), 1800, thin);  // how far the light reaches on a wide slope and on a ridge
  const int32_t bend = (flex * 2300) >> 8, wave = (((flex * flex) >> 9) * 4200) >> 9, own = (imin(1500, gap >> 3) * flex) >> 8, arch = mix(300, 1000, imin(256, flex)), room = 18384 + bend + wave + own;  // how far a crest swings, and how far from the middle of the panel one can stand and still be seen
  const int32_t few = clip((gap - 6500) >> 4, 0, 256), blow = 256 - ((imax(0, k_[1] - 512) * 5) >> 4);  // there is no room for ridges when the dunes are many
  int32_t m = 0, wide = 0;
  for (int32_t f = 0; f < (few ? 2 : 1); f++) {
    const int32_t G = f ? (gap * 170) >> 8 : gap, up = room / G + 1, down = (room + longest) / G + 1;
    for (int32_t j = -up; j <= down && m < MOST; j++, m++) {
      const uint32_t h = hash((uint32_t)((j - turns_[f]) * 2 + f) + seed);
      base_[m] = 16384 + j * G + ((at[f] * (G >> 4)) >> 12) + ((((int32_t)(h & 255) - 128) * G) >> 11), pb[m] = 340 + (int32_t)((h >> 24) & 127), pc[m] = 16 + (int32_t)((h >> 8) & 31), pa[m] = f ? 16384 - pc[m] * pb[m] : (int32_t)((h >> 8) & 65535);
    }
    if (!f) wide = m;
  }
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = 65536 - (int32_t)(ph[1] >> 16), p2 = (int32_t)(ph[2] >> 14), p3 = (int32_t)(ph[2] >> 15);
  const auto crest = [&](int32_t i, int32_t x) {  // where a crest is in this column, 256ths of an LED
    const int32_t y = base_[i] + ((sin14(x * 560 + ((base_[i] * 3) >> 1) + p0) * bend) >> 14) + ((sin14(x * 1350 + base_[i] + p0 + 9000) * wave) >> 14) + (x - 32) * 60;
    return i < wide ? y + ((sin14(x * 980 + pa[i] + p1) * own) >> 14) : y - ((sin14(x * pb[i] + pa[i]) * arch) >> 14);  // a ridge is a low arch
  };
  const int32_t lean = 86 + ((sin14((int32_t)(ph[3] >> 16)) * 75) >> 14), mx = 32 + ((sin14((int32_t)(ph[4] >> 16)) * 16) >> 14), my = 64 + ((sin14((int32_t)(ph[3] >> 15)) * 34) >> 14);  // which light has more, and where both are brightest

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t x = 0; x < W_ + 2 * SIDE; x++)
    for (int32_t i = 0; i < m; i++) ys[x][i] = crest(i, x - SIDE);
  for (int32_t i = wide; i < m; i++) {  // how much of a ridge there is, from where its middle stands between two wide crests
    const int32_t* const y = ys[pc[i] + SIDE];
    int32_t w = 0;
    while (w < wide && y[w] <= y[i]) w++;
    const int32_t behind = w ? y[i] - y[w - 1] : 65536, ahead = w < wide ? y[w] - y[i] : 65536;
    pc[i] = (((smooth(clip((behind - 2400) >> 4, 0, 256)) * smooth(clip(((longest - 300 - ahead) * 5) >> 6, 0, 256))) >> 8) * ((smooth(clip((ahead - 2000) >> 4, 0, 256)) * few) >> 8)) >> 8;
  }
  for (int32_t x = 0; x < W_; x++) {
    const int32_t* const y = ys[x + SIDE];
    memset(A, 0, sizeof A), memset(B, 0, sizeof B);
    for (int32_t i = 0, w = 0; i < m; i++) {
      const int32_t yc = y[i];
      int32_t reach = longest, shade = 0, much = 256;
      if (i < wide) {
        if (i) reach = imin(reach, yc - y[i - 1]);
        if (reach < 256) continue;
      } else {
        if (pc[i] < 8) continue;
        while (w < wide && y[w] <= yc) w++;
        while (w > 0 && y[w - 1] > yc) w--;
        const int32_t behind = w ? yc - y[w - 1] : 65536, ahead = w < wide ? y[w] - yc : 65536;  // from the wide crest it left, and to the one it climbs to
        const int32_t ends = smooth(clip(((sin14(x * pb[i] + pa[i]) + 7000) * 45) >> 12, 0, 256));
        much = (((pc[i] * ends) >> 8) * smooth(clip((ahead - 1100) >> 3, 0, 256)) * smooth(clip((behind - 1200) >> 4, 0, 256))) >> 16;
        if (much < 8) continue;
        reach = mix(1300, brief, ends), shade = (much * smooth(clip((ahead - 1700) >> 4, 0, 256))) >> 8;
      }
      if (yc < -13000 || yc - reach > 32768) continue;
      const int32_t steep = clip((ys[x + SIDE + 1][i] - ys[x + SIDE - 1][i]) >> 1, -2040, 2040), slope = clip(((ys[x + 2 * SIDE][i] - ys[x][i]) * 57) >> 10, -2040, 2040), dy = (yc >> 8) - my;
      const int32_t share = smooth(clip(lean + ((slope * 90) >> 8) + x * 2, 0, 256)), glow = ((1024 - imin(420, ((x - mx) * (x - mx) * 2 + dy * dy) >> 4)) * much) >> 8;  // of the light that is the sun's, and how much light there is
      int32_t a = (glow * share) >> 8, c = (glow * (256 - share)) >> 8;
      const int32_t both = imin(a, c) >> 2;
      a = imin(1023, a + both), c = imin(1023, c + both);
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
