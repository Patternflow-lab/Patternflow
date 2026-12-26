// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wide Berth
// Author:  patternflow-lab
// Lineage: original, pattern round 714; lines moved aside row by row by the long side of a right angle, so that they part round an opening and never cross or break
// Twin:    incoming/pattern-study/patterns/wide-berth.js (the JavaScript is the source of truth)
//
// The device's copy of Wide Berth, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A tick, 60 a second, moves four knobs, five slow angles and nine
// openings, a few sums each. A frame first works out where every line is on
// each of 130 rows: two sines a row, or four with the first knob turned right,
// and for each opening that reaches the row, two or three of them, a division,
// and for each of the 14 lines a division, a look-up and a multiply. Then each
// of the eight lines or so on the panel is drawn row by row: a look-up for the
// lamp, two divisions, four LEDs of the line at two multiplies and a look-up
// each, and what runs off it into the space beside it, three multiplies an LED.
// Nothing here is a float but the knobs, and nothing is allocated after setup().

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
const char* const KNOB_LABELS[4] = {"Part", "Lines", "Run", "Spill"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t N = 9, FEW = 4, MOST = 18;  // the openings, how many of them are the large ones, and how many lines at most
constexpr int32_t GAP[5] = {3400, 2750, 2160, 1860, 1660};  // from one line to the next, 256ths of an LED, by the second knob
constexpr uint32_t GO[5] = {3300000, 2150000, 1190000, 1730000, 2610000};  // how far each slow angle turns in a tick, 2^32 to a turn: the two sways, the lamp across and down, and across again
constexpr uint32_t INK[6] = {0x000000, 0x201516, 0x5c3e38, 0xb89284, 0xf8e4cc, 0xfffaf0}, FOLD[6] = {0x000000, 0x06181c, 0x0e3840, 0x2a6c70, 0x70a89c, 0xc0dcc8};  // a line and the space beside it, from unlit to lit

float partK = 0.0f, linesK = 2.0f, runK = 0.0f, spillK = 0.06f;  // where the Lab opens them

static uint32_t *COL = nullptr, *DEEP = nullptr;  // both, by how much light there is
static int32_t* X = nullptr;                      // where each line is on each row, from the one above the panel to the one below, 256ths of an LED
static int16_t SIN[1025], LONG_[1025], LEAF[258], SOFT[258], row[W_], fold[W_];
static uint16_t POOL[1024];
static uint32_t ph[5], seed = 1;
static int32_t at[N], lane[N], py[N], speed[N], big[N], rad[N];  // each opening: where across it means to be, between which lines it is, how far down, how fast it goes, how large it means to be and how large it is
static int32_t k_[4], want[4], acc, breath_, push_, flow;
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
static int32_t lampX() { return 8192 + ((sin14((int32_t)(ph[2] >> 16)) * 4300 + sin14((int32_t)(ph[4] >> 16)) * 1700) >> 14); }
static int32_t lampY() { return 16384 + ((sin14((int32_t)(ph[3] >> 16)) * 11000) >> 14); }
// from one line to the next, and wider when they are to be drawn together
static int32_t gap() {
  const int32_t i = imin(3, k_[1] >> 8);
  const int32_t g = mix(GAP[i], GAP[i + 1], k_[1] - i * 256);
  return g + ((g * imax(0, -k_[2])) >> 9);
}

void setup() {
  if (!COL) COL = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t)), DEEP = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t)), X = (int32_t*)PFMem::alloc((H_ + 2) * MOST * sizeof(int32_t));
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
  for (int32_t i = 0, g = 16777216; i < 1024; i++) POOL[i] = (uint16_t)imin(65535, g >> 8), g -= g / 600 + 1;  // the light by how far the lamp is, squared
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t u = i * 5, n = u >> 10, f = u & 1023;
    uint32_t c = 0, d = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t p = (INK[n] >> b) & 255, q = (INK[n + 1] >> b) & 255, s = (FOLD[n] >> b) & 255, t = (FOLD[n + 1] >> b) & 255;
      c = (c << 8) + (uint32_t)(p + (((q - p) * f) >> 10)), d = (d << 8) + (uint32_t)(s + (((t - s) * f) >> 10));
    }
    COL[i] = c, DEEP[i] = d;
  }
  first = true, acc = breath_ = push_ = flow = 0;
}

// one of them starts again below the panel, a little behind the last of its kind and, of six places, where there is the most room
static void born(int32_t i) {
  const bool few = i < FEW;
  const int32_t from = few ? 0 : FEW, to = few ? FEW : N, wait = few ? 54 : 30;
  lane[i] = 0, rad[i] = 0;
  big[i] = few ? 2500 + rnd(1700) : 1500 + rnd(900);
  speed[i] = 6000 + rnd(1100);
  int32_t last = 172 - wait, best = -1;
  for (int32_t j = from; j < to; j++)
    if (j != i) last = imax(last, py[j] >> 16);
  for (int32_t n = 0; n < 6; n++) {
    const int32_t x = 2560 + rnd(11264), y = last + wait + rnd(16);
    int32_t near_ = 1 << 30;
    for (int32_t j = 0; j < to; j++)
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
  flow = (flow + 12288) & 0xffffff;  // the river goes by as fast as the openings do
  const int32_t g = gap();
  for (int32_t i = 0; i < N; i++) {
    py[i] -= speed[i];
    // it keeps to the space between two lines, the one nearest where it means to be; to change over it closes first
    const int32_t a = at[i] - 8192 + (g >> 1), to = a < 0 ? -((g - 1 - a) / g) : a / g;
    const bool gone = py[i] < -24 * 65536;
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
  static float* const knob[4] = {&partK, &linesK, &runK, &spillK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 4.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256);
  }
  if (first) {
    first = false, seed = esp_random();
    if (!seed) seed = 1;
    for (int32_t i = 0; i < 5; i++) ph[i] = (uint32_t)rnd(65536) << 16;
    ph[2] = ph[3] = 0;  // the lamp opens near the middle, and so does the first of them
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    for (int32_t i = 0; i < N; i++) py[i] = -100 * 65536, at[i] = 8192;
    for (int32_t i = 0; i < N; i++) born(i);
    for (int32_t i = 0; i < N; i++) py[i] -= 78 * 65536;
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
  const int32_t g = gap(), half = imin(MOST >> 1, 12288 / g + 2), many = half * 2;
  const int32_t wide = imax(0, k_[0]), small_ = imax(0, -k_[0]), bend = imax(0, k_[2]), tied = imax(0, -k_[2]);
  // how large each opening is now, and how far it reaches ahead of its middle and behind
  int32_t part[N], up[N], down[N], c[N];
  for (int32_t i = 0; i < N; i++) {
    const int32_t r = (rad[i] * (256 + (breath_ >> 8))) >> 8;
    const bool few = i < FEW;
    const int32_t size = imin(7400, (r * (few ? 256 - ((small_ * 100 + tied * 110) >> 8) : small_)) >> 8), len = (size * (few ? 820 - (small_ >> 1) : 860)) >> 8;
    part[i] = (size * (256 - wide)) >> 8;
    up[i] = (len * 236) >> 8, down[i] = (len * 330) >> 8;
    if (part[i] < 8) up[i] = down[i] = 0;
  }
  // Where every line is on every row. They start out even, and each opening in turn moves all of them, and the openings after it,
  // away from its own middle: what was d away is as far as the long side of a right angle on d and on how wide it is there. So a
  // line never crosses another one, and none is ever cut.
  const int32_t p0 = (int32_t)(ph[0] >> 16), p1 = (int32_t)(ph[1] >> 16), a0 = mix(1700, 4200, bend), a1 = mix(500, 1400, bend), p2 = flow >> 8;
  const int32_t lx = lampX(), ly = lampY(), river = (wide * (256 + (breath_ >> 8))) >> 8;
  for (int32_t y = -1; y <= H_; y++) {
    int32_t* const L = X + (y + 1) * MOST;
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
    // turned right, one dark river the whole way down in place of the openings, and its banks widen and narrow as they go by
    const int32_t t = p2 + y * 512, bank = (river * (2000 + ((sin14(t) * 800) >> 14) + ((sin14(t * 2 + 9000) * 450) >> 14))) >> 8;
    const int32_t sway = 8192 + ((sin14(p0 + y * 360) * a0) >> 14) + ((sin14(y * 620 - p1) * a1) >> 14) + ((((sin14(t + 20000) * 2600) >> 14) * wide) >> 8);
    // turned left, all of them drawn together where the lamp is
    const int32_t e = imin(256, iabs(y * 256 - ly) >> 6), tie = 4096 - ((tied * (((LEAF[e] * 3800) >> 14) - 1000)) >> 8);
    for (int32_t n = 0; n < many; n++) {
      const int32_t u = L[n], v = u - ((u * bank) >> 15) + (n < half ? -bank : bank) + sway;
      L[n] = tied ? lx + (((v - lx) * tie) >> 12) : v;
    }
  }

  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t strong = 572 - (imax(0, k_[1] - 512) >> 3) - (tied >> 1);  // many lines or close ones, each a little less
  const int32_t bare = imax(0, -k_[3]), spill = mix(240 + ((wide * 130) >> 8), 0, bare) + ((imax(0, k_[3]) * 190) >> 8);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t* const L = X + (y + 1) * MOST;
    const int32_t fy = (y * 256 - ly) >> 4, fy2 = (fy * fy * 3) >> 3, side = clip(fy, -128, 128);
    memset(row, 0, sizeof(row)), memset(fold, 0, sizeof(fold));
    for (int32_t n = 0; n < many; n++) {
      const int32_t v = L[n], next = n + 1 < many ? L[n + 1] : v;
      if (v > 16896 || (v < -512 && next <= 0)) continue;
      const int32_t m = (L[n + MOST] - L[n - MOST]) >> 1, fx = (v - lx) >> 4, pool = POOL[imin(1023, (fx * fx + fy2) >> 10)];
      const int32_t face = clip((((m * clip(fx, -128, 128)) >> 7) * side) >> 7, -180, 180);  // the side of a bend that looks to the lamp takes more of it
      int32_t light = 154 + ((((pool * strong) >> 16) * (256 + face)) >> 8);
      if (tied) light = (light * clip(256 - (((iabs(n * 2 + 1 - many) - 7) * tied) >> 2), 0, 256)) >> 8;  // the ones far out go dark, so that what is tied stands alone
      if (bare) light = (light * mix(256, 128 + imin(200, iabs(m) * 2), bare)) >> 8;  // or only the bends shine
      const int32_t full = (light * spill * 210) >> 16, room = next - v;
      if (full > 30 && room > 128) {  // what runs off it, bright at the line and gone by the next
        const int32_t inv = 4194304 / room, x0 = imax(0, (v + 255) >> 8), x1 = imin(W_ - 1, next >> 8);
        for (int32_t x = x0; x <= x1; x++) {
          const int32_t q = 256 - (((x * 256 - v) * inv) >> 14);
          fold[x] = (int16_t)imax(fold[x], (full * q * q) >> 16);
        }
      }
      int32_t w = (hyp(256, iabs(m)) * 410) >> 8;  // as thick on a slant as upright, and thicker where the lamp is near
      w += (w * pool) >> 17;
      const int32_t inv = 4194304 / w, x0 = imax(0, (v - w + 255) >> 8), x1 = imin(W_ - 1, (v + w) >> 8);
      for (int32_t x = x0; x <= x1; x++) row[x] = (int16_t)imax(row[x], (light * SOFT[imin(256, (iabs(x * 256 - v) * inv) >> 14)]) >> 8);
    }
    for (int32_t x = 0; x < W_; x++) {
      if (row[x] <= 30 && fold[x] <= 30) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      const uint32_t p = COL[imin(1023, row[x])], q = DEEP[imin(1023, fold[x])];
      const uint32_t r = p >> 16 > q >> 16 ? p >> 16 : q >> 16, e = (p >> 8) & 255, f = (q >> 8) & 255, a = p & 255, b = q & 255;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)(e > f ? e : f), (uint8_t)(a > b ? a : b));
    }
  }
  PFCanvas::present();
}
}  // namespace WideBerth
