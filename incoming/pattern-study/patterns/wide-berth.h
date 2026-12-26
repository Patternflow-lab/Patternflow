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
// row, two or three of them, a division, and for each of 6 lines, 10 when they
// are close, a division, a look-up and a multiply. Then each line on the panel
// is drawn row by row: a look-up for the lamp, a division, and three to twenty
// LEDs at four multiplies and a look-up each. The band adds two divisions a
// row and three multiplies an LED. An LED ends as one look-up in each of two
// tables of 256 colours, added. The tables are mixed again only while the
// fourth knob turns. Nothing here is a float but the knobs, and nothing is
// allocated after setup().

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
constexpr int32_t N = 4, MOST = 10;  // the openings, and how many lines at most, some of them off the panel
constexpr int32_t PITCH[7] = {9000, 9000, 8000, 4500, 3650, 3150, 2850};  // from one line to the next outside the band, 256ths of an LED, by the second knob
constexpr int32_t TIGHT[7] = {256, 256, 256, 220, 190, 165, 146};  // and how much of its room the band keeps beside them, 256ths
constexpr uint32_t GO[5] = {2500000, 2200000, 1310000, 1810000, 2390000};  // how far each slow angle turns in a tick, 2^32 to a turn: the two sways, the lamp across and down, and across again
// A line, and the band of light, from unlit to lit, at five places of the fourth knob. The panel makes them stronger than they are here.
constexpr uint32_t INK[5][5] = {
  {0x000000, 0x52000c, 0x971d1d, 0xba3530, 0xca5140},
  {0x000000, 0x651900, 0xb34629, 0xd47943, 0xdc955a},
  {0x000000, 0x701d1c, 0xa24728, 0xc26f35, 0xe1a955},
  {0x000000, 0x622200, 0xb77436, 0xdba453, 0xe6bb6c},
  {0x000000, 0x5f2b00, 0xbf8641, 0xe5b763, 0xeccc7b},
};
constexpr uint32_t FOLD[5][5] = {
  {0x000000, 0x5a2d00, 0xb87737, 0xe1a955, 0xe5b763},
  {0x000000, 0x471100, 0x8d2d21, 0xbd4b30, 0xce6244},
  {0x000000, 0x3e122b, 0x781d39, 0xa7293d, 0xbc3948},
  {0x000000, 0x31113e, 0x65256a, 0x8b3990, 0x9c4da1},
  {0x000000, 0x150b3d, 0x2e1b6e, 0x472da0, 0x593db4},
};
constexpr int32_t ROOM[5] = {2000, 3200, 4500, 5200, 5800}, OPEN_[5] = {50, 150, 248, 360, 540};  // how wide the band is where nothing opens it, 256ths of an LED, and how large the openings are, 256ths of what they mean to be, at five places of the first knob
constexpr int32_t NEAR_[8] = {256, 222, 236, 206, 226, 200, 226, 196}, SIZE_[8] = {366, 620, 680, 620, 680, 620, 680, 232};  // how bright and how thick each line is, 256ths: the gold one first, then those to its right, and from the end back those to its left
constexpr int32_t WEIGHT[5] = {40, 182, 300, 550, 1060};  // how thick they all are, 256ths of the thickness they open at, at five places of the third knob

float partK = 0.0f, linesK = 2.0f, weightK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static int32_t* X = nullptr;  // where each line is on each row, from the one above the panel to the one below, 256ths of an LED
static uint32_t *col = nullptr, *deep = nullptr;  // the colours of a line and of the band, by how much light there is
static int16_t SIN[1025], LONG_[1025], LEAF[258], SOFT[258], row[W_], amp[W_], fold[W_], cov[W_];
static uint16_t POOL[1024];
static uint32_t ph[5], seed = 1;
static int32_t at[N], py[N], speed[N], big[N];  // each opening: where across the band it is, how far down, how fast it goes and how large it is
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
// what a table of n says at place k, 256ths of a step
static int32_t pick(const int32_t* T, int32_t n, int32_t k) {
  const int32_t i = imin(n - 2, k >> 8);
  return mix(T[i], T[i + 1], k - i * 256);
}
// the 256 steps of a line or of the band, unlit to lit, for where the fourth knob is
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
  big[i] = 1100 + rnd(2400);
  speed[i] = 5400 + rnd(700);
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
  for (int32_t i = 0; i < N; i++) {
    py[i] -= speed[i];
    if (py[i] < -100 * 65536) born(i);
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
  if (dyed != k_[3]) dyed = k_[3], dye(INK, dyed, col), dye(FOLD, dyed, deep);
  const int32_t wide = (k_[0] + 256) * 2, g = pick(PITCH, 7, k_[1]), tight = pick(TIGHT, 7, k_[1]);
  const int32_t band = (pick(ROOM, 5, wide) * tight) >> 8, open_ = (pick(OPEN_, 5, wide) * tight) >> 8;  // it gives the others a little room when there are many
  int32_t part[N], c[N];
  for (int32_t i = 0; i < N; i++) part[i] = clip((((big[i] * (256 + (breath_ >> 8))) >> 8) * open_) >> 8, 0, 9000), c[i] = ((at[i] - 8192) * band) >> 14;
  // Where every line is on every row. Two of them stand either side of the band and the rest outside, one after another. Each
  // opening in turn moves them all away from its own middle: what was d away is as far as the long side of a right angle on d and
  // on how wide it is there. So a line never crosses another one, none is ever cut, and turning the first knob up only ever moves
  // them outwards. The openings overlap, so the band swells and narrows and never ends. Then the whole row swings to one side.
  // The more lines there are, the further left the band is, and they gather to the right of it.
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), mid = 7900 - ((k_[1] * 450) >> 8), half = imin(MOST >> 1, 2 + 10240 / g), many = half * 2;
  for (int32_t y = -1; y <= H_; y++) {
    int32_t* const L = X + (y + 1) * MOST;
    const int32_t sway = mid + ((sin14(p0 + y * 490) * 1350 + sin14(y * 900 - p1) * 250) >> 14);
    for (int32_t n = 0; n < half; n++) L[half + n] = (band >> 1) + n * g, L[half - 1 - n] = -(band >> 1) - n * g;
    for (int32_t i = 0; i < N; i++) {
      const int32_t dy = y * 256 - (py[i] >> 8), z = dy < 0 ? (-dy * 16) / 60 : (dy * 16) / 96;
      if (z >= 4096) continue;
      const int32_t h = (part[i] * (LEAF[z >> 4] + (((LEAF[(z >> 4) + 1] - LEAF[z >> 4]) * (z & 15)) >> 4))) >> 14, C = c[i];
      if (h < 2) continue;
      for (int32_t n = 0; n < many; n++) L[n] = C + aside(L[n] - C, h);
    }
    for (int32_t n = 0; n < many; n++) L[n] += sway;
  }

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t lx = 8192 + ((sin14((int32_t)(ph[2] >> 16)) * 4300 + sin14((int32_t)(ph[4] >> 16)) * 1700) >> 14), ly = 16384 + ((sin14((int32_t)(ph[3] >> 16)) * 11000) >> 14);
  const int32_t thick = (620 * pick(WEIGHT, 5, (k_[2] + 256) * 2)) >> 8;
  for (int32_t y = 0; y < H_; y++) {
    const int32_t* const L = X + (y + 1) * MOST;
    const int32_t fy = (y * 256 - ly) >> 4, fy2 = (fy * fy) >> 1;
    int32_t left = L[half - 1], right = L[half];
    memset(row, 0, sizeof(row)), memset(amp, 0, sizeof(amp)), memset(fold, 0, sizeof(fold)), memset(cov, 0, sizeof(cov));
    for (int32_t n = 0; n < many; n++) {
      const int32_t v = L[n], who = (n - half) & 7;
      if (who && who != 7 && (v > 17408 || v < -1024)) continue;  // the two beside the band are read even off the panel, for where the band ends
      const int32_t m = iabs(L[n + MOST] - L[n - MOST]) >> 1, fx = (v - lx) >> 4, pool = POOL[imin(1023, (fx * fx + fy2) >> 10)];
      // the gold line keeps its light whatever is turned; the others come up out of the dark as the second knob brings them in
      int32_t by = NEAR_[who];
      if (who) by = (by * clip(k_[1] - (who == 7 ? 64 : 512), 0, 256)) >> 8;
      const int32_t lamp = 400 + ((pool * 623) >> 16), light = (((lamp * by) >> 8) * clip((imin(v, 16128 - v) + 384) >> 2, 0, 256)) >> 8;
      const int32_t before = n ? v - L[n - 1] : 65536, after = n + 1 < many ? L[n + 1] - v : 65536;
      // as thick on a slant as upright, thicker where the lamp is near, never under an LED and a half, and never so thick that the dark before the next one is gone, or the band between
      int32_t t = (((hyp(256, m) * ((thick * SIZE_[who]) >> 8)) >> 8) * (110 + ((pool * 290) >> 16))) >> 8;
      t = imax(345, imin(t, imin(n == half ? (before - 1300) >> 1 : (before * 160) >> 8, n == half - 1 ? (after - 1300) >> 1 : (after * 160) >> 8)));
      if (n == half - 1) left = v + t;
      else if (n == half) right = v - t;
      const int32_t inv = 4194304 / t, x1 = imin(W_ - 1, (v + t) >> 8);
      for (int32_t x = imax(0, (v - t + 255) >> 8); x <= x1; x++) {
        const int32_t q = SOFT[imin(256, (iabs(x * 256 - v) * inv) >> 14)], tone = (light * (110 + ((q * 146) >> 8))) >> 8;
        cov[x] = (int16_t)imax(cov[x], q);
        if (tone * q > row[x] * amp[x]) row[x] = (int16_t)tone, amp[x] = (int16_t)q;
      }
    }
    // the band of light: dark where it meets the line on either side, brightest between them, and the wider it is the more light it has
    const int32_t span = right - left;
    if (span > 256) {
      const int32_t fx = (left + (span >> 1) - lx) >> 4, pool = POOL[imin(1023, (fx * fx + fy2) >> 10)], ib = 8388608 / span;
      const int32_t full = ((690 + ((pool * 333) >> 16)) * imin(256, 140 + (span * 116) / 3600)) >> 8, x1 = imin(W_ - 1, right >> 8);
      for (int32_t x = imax(0, (left + 255) >> 8); x <= x1; x++) {
        const int32_t e = x * 256 - left;
        fold[x] = (int16_t)((full * SOFT[256 - imin(256, (imin(e, span - e) * ib) >> 14)]) >> 8);
      }
    }
    // a line hides the light behind it, all but at its very edge, and there the two add up
    for (int32_t x = 0; x < W_; x++) {
      const int32_t a = row[x], f = imin(256, (amp[x] * 5) >> 2), b = (fold[x] * imax(0, 256 - cov[x] * 6)) >> 8;
      if (a <= 30 && b <= 30) continue;
      const uint32_t p = col[imin(255, a >> 2)], q = deep[imin(255, b >> 2)];
      const uint32_t r = (((p >> 16) * f) >> 8) + (q >> 16), e = ((((p >> 8) & 255) * f) >> 8) + ((q >> 8) & 255), u = (((p & 255) * f) >> 8) + (q & 255);
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(e > 255 ? 255 : e), (uint8_t)(u > 255 ? 255 : u));
    }
  }
  PFCanvas::present();
}
}  // namespace WideBerth
