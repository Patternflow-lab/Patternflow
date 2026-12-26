// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wide Berth
// Author:  patternflow-lab
// Lineage: original, pattern round 714; lines moved aside row by row by the long side of a right angle, so that they part round an opening and never cross or break; new colours and knobs, 26 December
// Twin:    incoming/pattern-study/patterns/wide-berth.js (the JavaScript is the source of truth)
//
// The device's copy of Wide Berth, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, five slow angles and four
// openings, a few sums each. A frame first works out where every line is on
// each of 130 rows: two sines a row, and for each opening that reaches the
// row, two of them or so, a division, and for each of 8 lines, 12 when they
// are close, a division, a look-up and a multiply. Then each line on the panel
// is drawn row by row: a look-up for the lamp, a division, and two to fourteen
// LEDs at four multiplies and a look-up each. An opening adds a division and
// three multiplies an LED. An LED ends as one look-up in each of two tables of
// 256 colours, added. The tables are mixed again only while the fourth knob
// turns. Nothing here is a float but the knobs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace WideBerth {
const char* NAME = "Wide Berth";
const char* const KNOB_LABELS[4] = {"Part", "Lines", "Weight", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t N = 4, MOST = 12;  // the openings, and how many lines at most, some of them off the panel
constexpr int32_t MANY[7] = {640, 896, 1152, 1400, 1640, 1860, 2048};  // 256ths of a line across the panel, by the second knob
constexpr uint32_t GO[5] = {3380000, 3850000, 1310000, 1810000, 2390000};  // how far each slow angle turns in a tick, 2^32 to a turn: the two sways, the lamp across and down, and across again
// A line, and the light in an opening, from unlit to lit, at five places of the fourth knob. The panel makes them stronger than they are here.
constexpr uint32_t INK[5][5] = {
  {0x000000, 0x2a1250, 0x6628a6, 0x9856cc, 0xc28ae0},
  {0x000000, 0x560a2a, 0xb41c48, 0xdc5a68, 0xeca090},
  {0x000000, 0x711a00, 0xc04c00, 0xdaa000, 0xeed678},
  {0x000000, 0x7f3c00, 0xd48900, 0xe3c100, 0xf2e486},
  {0x000000, 0x8c5b00, 0xe3c100, 0xebe200, 0xf7f39f},
};
constexpr uint32_t FOLD[5][5] = {
  {0x000000, 0x11225f, 0x274faa, 0x4f91d2, 0x94c8e4},
  {0x000000, 0x0a2850, 0x1f5ca0, 0x3c8cc8, 0x70b4e0},
  {0x000000, 0x140040, 0x3500ab, 0x593ebe, 0x6d55c6},
  {0x000000, 0x0e094a, 0x282db4, 0x485cc3, 0x6076cc},
  {0x000000, 0x00174b, 0x004ab6, 0x346fc5, 0x588fd1},
};
constexpr int32_t OPEN_[5] = {20, 215, 297, 385, 485}, SHUT_[5] = {20, 168, 228, 138, 0};  // how large the openings are, 256ths of what they mean to be, at five places of the first knob: every other one, and those between them
constexpr int32_t NEAR_[8] = {256, 165, 222, 182, 246, 170, 210, 192};  // some lines stand nearer than others: how bright each of eight side by side is, 256ths, and the brighter the thicker
constexpr int32_t WEIGHT[5] = {46, 165, 256, 440, 1000};  // how thick they all are, 256ths of the thickness they open at, at five places of the third knob

float partK = 0.0f, linesK = 2.0f, weightK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static int32_t* X = nullptr;  // where each line is on each row, from the one above the panel to the one below, 256ths of an LED
static uint32_t *col = nullptr, *deep = nullptr;  // the colours of a line and of an opening, by how much light there is
static int16_t SIN[1025], LONG_[1025], LEAF[258], SOFT[258], row[W_], fold[W_], cov[W_];
static uint16_t POOL[1024];
static uint32_t ph[5], seed = 1;
static int32_t at[N], lane[N], py[N], speed[N], big[N], rad[N];  // each opening: where across it means to be, between which lines it is, how far down, how fast it goes, how large it means to be and how large it is
static int32_t k_[4], want[4], acc, breath_, push_, dyed;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t sin14(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
// the long side of a right angle
static inline int32_t hyp(int32_t a, int32_t b) { return a > b ? (a * LONG_[(b * 1024) / a]) >> 14 : b ? (b * LONG_[(a * 1024) / b]) >> 14 : 0; }
static int32_t rnd(uint32_t n) {
  seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5;
  return (int32_t)((seed >> 8) % n);
}
// from one line to the next, 256ths of an LED
static int32_t gap() {
  const int32_t i = imin(5, k_[1] >> 8);
  return 4194304 / mix(MANY[i], MANY[i + 1], k_[1] - i * 256);
}
// the 256 steps of a line or of an opening, unlit to lit, for where the fourth knob is
static void dye(const uint32_t (*S)[5], int32_t k, uint32_t* out) {
  const int32_t n = imin(3, (k + 256) >> 7), u = (k + 256 - n * 128) * 2;
  for (int32_t j = 0; j < 4; j++) {
    int32_t p[3], d[3];
    for (int32_t b = 0; b < 3; b++) {
      p[b] = mix((S[n][j] >> (b * 8)) & 255, (S[n + 1][j] >> (b * 8)) & 255, u);
      d[b] = mix((S[n][j + 1] >> (b * 8)) & 255, (S[n + 1][j + 1] >> (b * 8)) & 255, u) - p[b];
    }
    for (int32_t f = 0; f < 64; f++)
      out[j * 64 + f] = ((uint32_t)(p[2] + ((d[2] * f) >> 6)) << 16) | ((uint32_t)(p[1] + ((d[1] * f) >> 6)) << 8) | (uint32_t)(p[0] + ((d[0] * f) >> 6));
  }
}

void setup() {
  if (!X) X = (int32_t*)PFMem::alloc((H_ + 2) * MOST * sizeof(int32_t)), col = (uint32_t*)PFMem::alloc(256 * sizeof(uint32_t)), deep = (uint32_t*)PFMem::alloc(256 * sizeof(uint32_t));
  for (int32_t i = 0; i <= 512; i++) {  // Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0, r = 16384; i <= 1024; i++) {  // the root of one and a square, Q14
    while ((r + 1) * (r + 1) <= 268435456 + i * i * 256) r++;
    LONG_[i] = (int16_t)r;
  }
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t q = 65536 - i * i, p = 256 - i;
    LEAF[i] = (int16_t)(((int64_t)q * (q >> 8)) >> 10);  // Q14, how wide an opening is along its length, from its widest to its end
    SOFT[i] = (int16_t)((p * p * (256 + 2 * i)) >> 16);   // the light across a line, from its middle out
  }
  LEAF[257] = 0, SOFT[257] = 0;
  for (int32_t i = 0, g = 16777216; i < 1024; i++) POOL[i] = (uint16_t)imin(65535, g >> 8), g -= g / 450 + 1;  // the light by how far the lamp is, squared
  first = true, dyed = 999, acc = breath_ = push_ = 0;
}

// one of them starts again below the panel, a little behind the last and, of six places, where there is the most room
static void born(int32_t i) {
  lane[i] = 0, rad[i] = 0;
  big[i] = 2700 + rnd(1500);
  speed[i] = 7050 + rnd(800);
  int32_t last = 136, best = -1;
  for (int32_t j = 0; j < N; j++)
    if (j != i) last = imax(last, py[j] >> 16);
  for (int32_t n = 0; n < 6; n++) {
    const int32_t x = 2560 + rnd(11264), y = last + 54 + rnd(16);
    int32_t near_ = 1 << 30;
    for (int32_t j = 0; j < N; j++)
      if (j != i) {
        const int32_t dx = (x - at[j]) >> 8, dy = (y - (py[j] >> 16)) >> 1;
        near_ = imin(near_, dx * dx + dy * dy);
      }
    if (near_ > best) best = near_, at[i] = x, py[i] = y * 65536;
  }
}

static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t d = want[i] - k_[i], e = d >> 3;
    k_[i] += e ? e : d > 0 ? 1 : 0;
  }
  for (int32_t i = 0; i < 5; i++) ph[i] += GO[i];
  const int32_t g = gap(), near_ = 256 - imax((imax(0, k_[0]) * 3) >> 2, 96);
  for (int32_t i = 0; i < N; i++) {
    py[i] -= speed[i];
    // it keeps to the space between two lines, the one nearest where it means to be, and the larger it is the nearer the middle; to change over it closes first
    const int32_t a = (((at[i] - 8192) * near_) >> 8) + (g >> 1), to = a < 0 ? -((g - 1 - a) / g) : a / g;
    const bool gone = py[i] < -100 * 65536;
    if (gone || to != lane[i]) rad[i] -= (rad[i] >> 4) + 4;
    else rad[i] += (big[i] - rad[i]) >> 5;
    if (rad[i] <= 0) {
      rad[i] = 0, lane[i] = to;
      if (gone) born(i);
    }
  }
  // a tap makes them all spring wide, and they swing back
  push_ -= ((breath_ * 149) >> 16) + ((push_ * 13) >> 9);
  breath_ = clip(breath_ + push_, -46000, 76800);
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&partK, &linesK, &weightK, &tintK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 6.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1536 : 256);
  }
  if (first) {
    first = false, seed = esp_random();
    if (!seed) seed = 1;
    for (int32_t i = 0; i < 5; i++) ph[i] = (uint32_t)rnd(65536) << 16;
    ph[2] = ph[3] = 0;  // the lamp opens near the middle, and so does the first of them
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < N; i++) py[i] = -100 * 65536, at[i] = 8192;
    for (int32_t i = 0; i < N; i++) born(i);
    for (int32_t i = 0; i < N; i++) py[i] -= 100 * 65536;
    at[0] = 5632 + rnd(5120);
    for (int32_t i = 0; i < 300; i++) step();
  }
  if (input.btnPressed[0]) push_ = 3900;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// what was v away from the middle of an opening, once it is h wide there
static inline int32_t aside(int32_t v, int32_t h) { return v < 0 ? -hyp(-v, h) : hyp(v, h); }

void draw() {
  const int32_t g = gap();
  const int32_t wide = imax(0, k_[0]), heavy = imax(0, k_[2]), few = imax(0, 512 - k_[1]), crowd = imax(0, k_[1] - 512);
  if (dyed != k_[3]) dyed = k_[3], dye(INK, dyed, col), dye(FOLD, dyed, deep);
  // how large each opening is now, and how far it reaches ahead of its middle and behind; turned right, every other one grows and those between them close
  const int32_t open_ = imin(3, (k_[0] + 256) >> 7), on = (k_[0] + 256 - open_ * 128) * 2;
  int32_t part[N], up[N], down[N], c[N];
  for (int32_t i = 0; i < N; i++) {
    const int32_t* const S = i & 1 ? SHUT_ : OPEN_;
    const int32_t r = (rad[i] * (256 + (breath_ >> 8))) >> 8, size = clip((r * mix(S[open_], S[open_ + 1], on)) >> 8, 0, 7600);
    const int32_t len = (size * (840 - ((wide * 60) >> 8))) >> 8;
    part[i] = size, up[i] = (len * 236) >> 8, down[i] = (len * 330) >> 8;
    if (size < 8) up[i] = down[i] = 0;
  }
  // Where every line is on every row. They start out even, and each opening in turn moves all of them, and the openings after it,
  // away from its own middle: what was d away is as far as the long side of a right angle on d and on how wide it is there. So a
  // line never crosses another one, and none is ever cut. Then the whole row swings to one side.
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16);
  const int32_t half = imin(MOST >> 1, (8992 + 1750 + (g >> 1)) / g + 1), many = half * 2;  // as many as still reach both edges when they swing
  for (int32_t y = -1; y <= H_; y++) {
    int32_t* const L = X + (y + 1) * MOST;
    const int32_t sway = 8192 + ((sin14(p0 + y * 490) * 1500 + sin14(y * 900 - p1) * 250) >> 14);
    for (int32_t n = 0; n < many; n++) L[n] = (n - half) * g + (g >> 1);
    for (int32_t i = 0; i < N; i++) c[i] = lane[i] * g;
    for (int32_t i = 0; i < N; i++) {
      const int32_t dy = y * 256 - (py[i] >> 8), far = dy < 0 ? up[i] : down[i], d = iabs(dy);
      if (d >= far) continue;
      const int32_t z = (d * 4096) / far, h = (part[i] * (LEAF[z >> 4] + (((LEAF[(z >> 4) + 1] - LEAF[z >> 4]) * (z & 15)) >> 4))) >> 14, C = c[i];
      if (h < 2) continue;
      for (int32_t n = 0; n < many; n++) L[n] = C + aside(L[n] - C, h);
      for (int32_t j = i + 1; j < N; j++) c[j] = C + aside(c[j] - C, h);
    }
    for (int32_t n = 0; n < many; n++) L[n] += sway;
  }

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t lx = 8192 + ((sin14((int32_t)(ph[2] >> 16)) * 4300 + sin14((int32_t)(ph[4] >> 16)) * 1700) >> 14), ly = 16384 + ((sin14((int32_t)(ph[3] >> 16)) * 11000) >> 14);
  // the more lines there are, and the thicker, the less light each has far from the lamp and near it
  const int32_t low = 475 + ((few * 60) >> 8) - (imax(crowd * 44, heavy * 50) >> 8), strong = 540 - (imax(crowd * 76, heavy * 250) >> 8);
  const int32_t place = imin(3, (k_[2] + 256) >> 7), thick = (620 * mix(WEIGHT[place], WEIGHT[place + 1], (k_[2] + 256 - place * 128) * 2)) >> 8, per = 1048576 / imin(g, 5400);
  const int32_t flat = (heavy * 180) >> 8;  // a broad band is lit more evenly across
  for (int32_t y = 0; y < H_; y++) {
    const int32_t* const L = X + (y + 1) * MOST;
    const int32_t fy = (y * 256 - ly) >> 4, fy2 = (fy * fy) >> 1;
    memset(row, 0, sizeof(row)), memset(fold, 0, sizeof(fold)), memset(cov, 0, sizeof(cov));
    for (int32_t n = 0; n < many; n++) {
      const int32_t v = L[n], next = n + 1 < many ? L[n + 1] : v;
      if (v > 17152 || (v < -768 && next <= 0)) continue;
      const int32_t m = iabs(L[n + MOST] - L[n - MOST]) >> 1, fx = (v - lx) >> 4, pool = POOL[imin(1023, (fx * fx + fy2) >> 10)];
      const int32_t by = NEAR_[(n - half) & 7], lamp = low + ((pool * strong) >> 16), light = (lamp * by) >> 8, room = next - v;
      // where the next line is further off than it was, light runs into the opening, brightest at this line and gone by the next
      const int32_t full = room > g ? clip((lamp * imin(512, (((room - g) * per) >> 12) - 24)) >> 8, 0, 800) : 0;
      if (full > 30) {
        const int32_t inv = 4194304 / room, x1 = imin(W_ - 1, next >> 8);
        for (int32_t x = imax(0, (v + 255) >> 8); x <= x1; x++) {
          const int32_t q = 256 - (((x * 256 - v) * inv) >> 14);
          fold[x] = (int16_t)((full * q * q) >> 16);
        }
      }
      // as thick on a slant as upright, thicker where the lamp is near, and never so thick that the dark between it and the next one is gone
      int32_t t = (hyp(256, m) * imax(260, (thick * (by * 3 - 370)) >> 8)) >> 8;
      t += ((t >> 2) * pool) >> 15;
      t = clip((imin(room > 0 ? room : 65536, n ? v - L[n - 1] : 65536) * 126) >> 8, 200, t);
      const int32_t inv = 4194304 / t, x1 = imin(W_ - 1, (v + t) >> 8);
      for (int32_t x = imax(0, (v - t + 255) >> 8); x <= x1; x++) {
        const int32_t e = imin(256, (iabs(x * 256 - v) * inv) >> 14), q = SOFT[e - ((((e * (256 - e)) >> 8) * flat) >> 8)];
        cov[x] = (int16_t)imax(cov[x], q), row[x] = (int16_t)imax(row[x], (light * q) >> 8);
      }
    }
    // a line hides the light behind it, all but at its very edge, and there the two add up
    for (int32_t x = 0; x < W_; x++) {
      const int32_t a = row[x], b = (fold[x] * imax(0, 256 - cov[x] * 6)) >> 8;
      if (a <= 30 && b <= 30) continue;
      const uint32_t p = col[imin(255, a >> 2)], q = deep[b >> 2];
      const uint32_t r = (p >> 16) + (q >> 16), e = ((p >> 8) & 255) + ((q >> 8) & 255), f = (p & 255) + (q & 255);
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(e > 255 ? 255 : e), (uint8_t)(f > 255 ? 255 : f));
    }
  }
  PFCanvas::present();
}
}  // namespace WideBerth
