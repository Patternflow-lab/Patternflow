// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Topological Charge
// Author:  patternflow-lab
// Lineage: original, pattern round 784, sheet 786; J. F. Nye and M. V. Berry, Dislocations in wave trains (1974), found that a wave has points of no height with a count of plus or minus one, that they come and go only in pairs and that the count never changes. From memory. Round 82, Fork Hologram, drew such points as forks in a grating
// Twin:    incoming/pattern-study/patterns/topological-charge.js (the JavaScript is the source of truth)
//
// The device's copy of Topological Charge, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The seven waves are added up at one LED in sixteen, two looks in a
// table for each. For every other LED of every other line one division says
// which moment of its swing the wave is at, and the LEDs between lie halfway.
// How wide a line is, how dark it gets near a point and which count is nearer
// are worked out once for four LEDs. That leaves products and looks in a table
// for an LED that is lit, and one that no light reaches is done before that.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TopologicalCharge {
const char* NAME = "Topological Charge";
const char* const KNOB_LABELS[4] = {"Field", "Lines", "Wind", "Flood"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, SIX = 6, ONE = 1024, FULL = 9 * ONE, LONG_ = 47721859, CROSS = 67108864, WOUND = 24000, THIN = 420, PULL = 2300, LEAN = 700, FAT = 5200;  // a wave of height one is 1024, how much of a turn the six make in an LED and how much the seventh, 2^32 to a turn, how far a line can be wound and how many go missing for it, how much of a turn the field makes in an LED across and in one down, 65536 to one, and how much wider the bands are
constexpr int32_t PACE[5] = {3436, 1907, 1058, 587, 326};  // how fast the lines go round with 1, 2, 4 ... of them to a point, 2^22 to a turn, a millisecond
constexpr int32_t PLUS[3] = {40, 255, 176}, MINUS[3] = {128, 0, 255};
constexpr int32_t LOW_[4] = {0, 0, 0, 15}, HIGH_[4] = {256, 512, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM[4] = {0.0f, 0.0f, 0.0f, 0.06f}, TO[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // and as the knobs have them

float fieldK = 0.0f, linesK = 2.0f, windK = 0.0f, floodK = 0.06f;  // where the Lab opens them

static int16_t sin_[1280], arc_[2049], log_[1024], dip_[256], bell_[256], fade_[512], cube_[257];  // the sine runs on a quarter turn, for the cosine
static uint8_t on_[64], tint_[257][4];
static int32_t k_[4], kx_[7], ky_[7], pace_[7], tall_[7], sum_[40], rare_[4][68], re_[3][34], im_[3][34], way_[3][67], tide_[3][67], mid_[66], low_[34], high_[34], slope_[64], off_[64], wet_[64], dark_[64], wide_[64], ground_[256], hit_[64], side_[64], n_, fat_, near_, faint_, far_, age_, wait_, part_, turned_, cover_, many_;
static uint32_t at_[7], turn_, dice;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t height(uint32_t v) {  // 4096 to a doubling
  const int32_t e = 31 - __builtin_clz(v);
  return e * 4096 + log_[((v << (31 - e)) >> 21) & 1023];
}
static int32_t roll(uint32_t n) {
  dice ^= dice << 13, dice ^= dice >> 17, dice ^= dice << 5;
  return (int32_t)((dice >> 8) % n);
}

static void seventh(bool tap) {  // it comes from anywhere
  const int32_t a = roll(1024);
  kx_[SIX] = (CROSS >> 14) * sin_[a + 256], ky_[SIX] = (CROSS >> 14) * sin_[a], at_[SIX] = (uint32_t)roll(1024) << 22, age_ = tap ? 1500 : 0, wait_ = 6000 + roll(2500);
}

void setup() {
  dice = esp_random() | 1u;
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15, part_ = 0, many_ = 870;
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14;
    sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v;
  }
  for (int32_t i = 0; i < 256; i++) sin_[1024 + i] = sin_[i];
  for (int32_t i = 0, a = 2048; i <= 2048; i++) arc_[i] = (int16_t)(a >> 12), a += (int32_t)(87496356000LL / (4194304 + i * i + i));  // which way a slope of i in 2048 points, 65536 to a turn
  for (int32_t i = 0, a = 2048; i < 1024; i++) log_[i] = (int16_t)(a >> 12), a += 48408805 / (2049 + 2 * i);
  for (int32_t i = 0, a = 1 << 20; i < 512; i++) fade_[i] = (int16_t)(a >> 10), a = (a >> 10) * 1010;  // a wave that dies away, a step every eight milliseconds
  for (int32_t i = 0, a = 1 << 20; i < 256; i++) dip_[i] = (int16_t)(256 - (a >> 12)), a -= (a >> 10) * 22;  // how the light goes out toward a point
  for (int32_t i = 0; i < 256; i++) {
    const int32_t q = i * i;
    bell_[i] = (int16_t)(13369344 / (65536 + q * 20 + ((q * (q >> 4)) >> 3)));
  }
  for (int32_t i = 0; i <= 256; i++) {  // the color from one count to the other, and how white the middle of a line is there
    cube_[i] = (int16_t)((((i * i) >> 8) * i) >> 8), tint_[i][3] = (uint8_t)(30 + (((128 - size(i - 128)) * 3) >> 1));
    for (int32_t z = 0; z < 3; z++) tint_[i][z] = (uint8_t)((MINUS[z] * (256 - i) + PLUS[z] * i) >> 8);
  }
  const int32_t a0 = roll(1024);
  for (int32_t j = 0; j < SIX; j++) {  // six ways round the compass and none of them quite
    const int32_t a = (a0 + (j * 1000 + 100 + roll(800)) * 1024 / 6000) & 1023, k = ((LONG_ >> 10) * (768 + roll(512))) >> 10;
    kx_[j] = (k * sin_[a + 256]) >> 4, ky_[j] = (k * sin_[a]) >> 4, at_[j] = (uint32_t)roll(1024) << 22, pace_[j] = (roll(2048) - 1024) * 267, tall_[j] = 700 + roll(600);
  }
  pace_[SIX] = 0, turn_ = (uint32_t)roll(1024) << 22, seventh(true);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&fieldK, &linesK, &windK, &floodK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM[i], TO[i], (TO[i] - FROM[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000, age_ += ms;
  many_ = most(200, 384 + ((k_[1] * 243) >> 8) - ((k_[0] * (128 + ((k_[1] * 115) >> 8))) >> 8) - ((k_[2] * THIN) >> 8));  // how often one line has become two, 256 to a doubling. Lines that are pulled or wound lie closer, so there are fewer
  const int32_t n = many_ >> 8, f = many_ & 255;
  turn_ += (uint32_t)((((PACE[n] * (256 - f) + PACE[n + 1] * f) >> 8) << 8) * ms);
  for (int32_t j = 0; j < SIX; j++) at_[j] += (uint32_t)(pace_[j] * ms);
  if (input.btnPressed[2]) seventh(true);
  else if (age_ > wait_) seventh(false);
}

static void waves(int32_t y) {  // the waves are smooth, so they are added up at every fourth LED of every fourth line
  int32_t* const row = rare_[(y >> 2) & 3];
  memset(sum_, 0, sizeof(sum_));
  for (int32_t j = 0; j < 7; j++) {
    const int32_t t = tall_[j];
    if (t <= 2) continue;
    const uint32_t s = (uint32_t)kx_[j];
    uint32_t p = at_[j] - s * 37u + (uint32_t)ky_[j] * (uint32_t)(y - 64);
    for (int32_t i = 0; i < 20; i++, p += s * 4u) {
      const int16_t* const a = sin_ + (p >> 22);
      sum_[i] += (a[256] * t) >> 14, sum_[i + 20] += (a[0] * t) >> 14;
    }
  }
  for (int32_t q = 0; q < 2; q++) {  // and at every other LED it comes from the four round it
    int32_t* const o = row + q * 34;
    for (int32_t i = 0; i < 17; i++) {
      const int32_t *const c = sum_ + q * 20 + i, a = c[0], b = c[1], d = c[2], e = c[3];
      o[i * 2] = b, o[i * 2 + 1] = (9 * (b + d) - a - e + 8) >> 4;
    }
  }
}

static inline void between(int32_t* v) {  // what lies between two of them comes from both
  for (int32_t u = 1; u < 63; u += 2) v[u] = (v[u - 1] + v[u + 1]) >> 1;
  v[63] = v[62];
}

static inline void light(int32_t u, int32_t v, int32_t lit, int32_t white) {
  const uint8_t* const t = tint_[side_[u]];
  PFCanvas::setPixel(u, v, (uint8_t)least(255, ((t[0] * lit) >> 8) + white), (uint8_t)least(255, ((t[1] * lit) >> 8) + white), (uint8_t)least(255, ((t[2] * lit) >> 8) + white));
}

static inline void flat(int32_t u, int32_t v, int32_t lit) {
  const uint8_t* const t = tint_[side_[u]];
  PFCanvas::setPixel(u, v, (uint8_t)((t[0] * lit) >> 8), (uint8_t)((t[1] * lit) >> 8), (uint8_t)((t[2] * lit) >> 8));
}

static void rule(int32_t v, const int32_t* w) {  // one line of the panel
  const int32_t n = n_, m = 8 - n, half = many_ & 255, turn = (int32_t)(turn_ >> 16), fat = fat_, gain = 81920 / fat, a0 = 140, a1 = faint_, b0 = far_, b1 = near_;
  for (int32_t u = 0; u < W_; u++) off_[u] = (int16_t)((w[u + 1] - turn) << n);  // how far off the nearest line is
  for (int32_t u = 0; u < W_; u++) {  // the LEDs a line reaches, 2 from ahead and 1 from behind
    const int32_t o = off_[u], g = slope_[u], past = (-o) >> 31, a = (32768 & past) - o, ahead = a < ((g * (a0 + ((a1 - a0) & past))) >> m), behind = 32768 - a < ((g * (b0 + ((b1 - b0) & past))) >> m);
    hit_[u] = ahead * 2 + behind;
  }
  if (cover_)
    for (int32_t u = 0; u < W_; u++) wet_[u] = ground_[(off_[u] >> 8) & 255];
  int32_t many = 0;
  for (int32_t u = 0; u < W_; u++) on_[many] = (uint8_t)u, many += ((hit_[u] | wet_[u]) != 0) & (dark_[u] != 0);  // setFrame() has put out the rest
  const int32_t still = 256 - turned_;
  for (int32_t i = 0; i < many; i++) {
    const int32_t u = on_[i], g = slope_[u], dark = dark_[u];
    if (!hit_[u]) {
      flat(u, v, (wet_[u] * dark) >> 8);
      continue;
    }
    const int32_t f = size(off_[u]), ahead = hit_[u] >> 1, past = off_[u] > 0, one = past == ahead ? half : 256, d = ((past == ahead ? 32768 - f : f) * wide_[u]) >> 14, dim = dark * one;  // how far the middle of the line is, 256 to 1.15 LEDs
    const int32_t ink = (clip(((256 - d) * 320) >> 8, 0, 256) * one) >> 8, fold = (((wet_[u] * (256 - ink)) >> 8) * dark) >> 8;
    if (!still) {
      flat(u, v, fold);
      continue;
    }
    int32_t lit = (clip(ahead ? ((256 - d) * 320) >> 8 : ((fat - d) * gain) >> 8, 0, 256) * dim) >> 16, white = 0;
    if (d < 256) {
      const int32_t core = ((256 - d) * dim) >> 16;
      white = (cube_[core] * tint_[side_[u]][3] + core * bell_[least(255, g >> 3)]) >> 8;
    }
    lit = most((lit * still) >> 8, fold), white = (white * still) >> 8;
    light(u, v, lit, white);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t up = age_ < 1500 ? fade_[(1500 - age_) / 6] : age_ < 1850 ? ONE : fade_[least(511, (age_ - 1850) >> 3)];  // how high the seventh wave stands, 1024 to its full height. It comes up a little faster than it dies away
  tall_[SIX] = (FULL * up) >> 10;
  int32_t all = 0;
  for (int32_t j = 0; j < 7; j++) all += tall_[j] * tall_[j];
  const int32_t base = all >> 1, mean = height((uint32_t)(all + base));  // lines are wound from where the wave stands at its usual height, so that a turn of the knob does not drag all of them along, and hardly at all round a point, where they would be too close to draw
  const int32_t part = 8388607 / (all >> 10);  // one part of the light there would be if the waves were strangers to each other
  const int32_t wind = (k_[2] * WOUND) >> 8, q0 = 512 - k_[1], along = (k_[0] * PULL) >> 8, down = (k_[0] * LEAN) >> 8;  // the field from outside is a slope of its own, laid on that of the wave
  const int32_t half = many_ & 255, fill = k_[3] - 15;
  n_ = many_ >> 8;
  fat_ = 256 + ((q0 * q0) >> 9) * FAT / (1024 + k_[0] * 4);  // how far a line reaches to the side it leaves behind, where it fades slowly, 256 to 1.15 LEDs. Ahead it is always 256
  near_ = ((fat_ - fat_ / 20) * 147) >> 8, faint_ = half ? (most(0, 256 - 3328 / half) * 147) >> 8 : 0, far_ = half ? (most(0, fat_ - fat_ * 13 / half) * 147) >> 8 : 0;  // how far out it can still be seen. One of the fainter ones less far, ahead and behind
  turned_ = clip(fill * 2 - 226, 0, 256);  // knob 4 spreads the light behind every line until it reaches the next one, 256 to that, and from halfway up it turns the lines themselves from light to black
  cover_ = fill ? fill + 40 : 0;
  if (!cover_) memset(wet_, 0, sizeof(wet_));
  int32_t glow[256];
  for (int32_t i = 0; i < 256; i++) glow[i] = cover_ ? most(0, 224 - i * 224 / cover_) : 0;  // lit ground is brightest just behind a line
  for (int32_t i = 0; i < 256; i++) ground_[i] = (glow[i] * (256 - half) + glow[(i * 2) & 255] * half) >> 8;
  for (int32_t y = -2, done = -12; y <= H_; y += 2) {
    while (done < y + (y & 2 ? 6 : 0)) done += 4, waves(done);
    const int32_t h = ((y >> 1) + 3) % 3;
    int32_t* const r = re_[h];
    int32_t* const q = im_[h];
    int32_t* const w = way_[h];
    const int32_t* const b = rare_[(y >> 2) & 3];
    if (y & 2) {
      const int32_t *a = rare_[((y >> 2) + 3) & 3], *c = rare_[((y >> 2) + 1) & 3], *d = rare_[((y >> 2) + 2) & 3];
      for (int32_t i = 0; i < 34; i++) r[i] = (9 * (b[i] + c[i]) - a[i] - d[i] + 8) >> 4;
      for (int32_t i = 0; i < 34; i++) q[i] = (9 * (b[i + 34] + c[i + 34]) - a[i + 34] - d[i + 34] + 8) >> 4;
    } else {
      memcpy(r, b, sizeof(re_[0])), memcpy(q, b + 34, sizeof(im_[0]));
    }
    int32_t *const lo = low_, *const hi = high_;
    for (int32_t i = 0; i < 34; i++) lo[i] = least(size(r[i]), size(q[i])), hi[i] = most(most(size(r[i]), size(q[i])), 1);
    for (int32_t i = 0; i < 34; i++) lo[i] = arc_[lo[i] * 2048 / hi[i]];
    for (int32_t i = 0; i < 34; i++) {  // which moment of its swing the wave is at, 65536 to the whole of it
      int32_t o = size(r[i]) >= size(q[i]) ? lo[i] : 16384 - lo[i];
      o = r[i] < 0 ? 32768 - o : o;
      w[i * 2] = (q[i] < 0 ? -o : o) + along * (i * 2 - 33) + down * (y - 64);
    }
    if (wind) for (int32_t i = 0; i < 34; i++) w[i * 2] += ((height((uint32_t)(r[i] * r[i] + q[i] * q[i] + base)) - mean) * wind) >> 12;
    int32_t* const t = tide_[h];
    for (int32_t i = 0; i < 34; i++) t[i * 2] = (((r[i] * r[i] + q[i] * q[i]) >> 9) * part) >> 14;  // how high the wave stands, 1024 to its usual height
    for (int32_t i = 1; i < 66; i += 2) w[i] = w[i - 1] + ((int16_t)(w[i + 1] - w[i - 1]) >> 1), t[i] = (t[i - 1] + t[i + 1]) >> 1;  // the LED between lies halfway
    if (y < 2) continue;
    const int32_t a = (h + 1) % 3, c = (h + 2) % 3;
    const int32_t *const w1 = way_[c], *const r0 = re_[a], *const q0 = im_[a], *const r1 = re_[c], *const q1 = im_[c];  // two lines up and the line itself. Two lines down is w, r and q
    for (int32_t i = 0; i < 32; i++) {  // which count is nearer, once for four LEDs
      const int32_t Rx = r1[i + 1] - r1[i], Ix = q1[i + 1] - q1[i], Ry = (r[i] + r[i + 1] - r0[i] - r0[i + 1]) >> 2, Iy = (q[i] + q[i + 1] - q0[i] - q0[i + 1]) >> 2;
      side_[i * 2] = clip(128 + (((Rx * Iy - Ry * Ix) / (((Rx * Rx + Ry * Ry + Ix * Ix + Iy * Iy) >> 9) + 1) * 281) >> 8), 0, 256);
    }
    const int32_t* const t1 = tide_[c];
    for (int32_t i = 0; i < 32; i++) {  // how much further on the wave is two LEDs away, once for four LEDs
      const int32_t u = i * 2, gx = size((int16_t)(w1[u + 2] - w1[u])), gy = size((int16_t)(w[u + 1] - w1[u + 1])), gm = most(gx, gy), gl = least(gx, gy), g = gm - (gm >> 5) + (gl >> 2) + (gl >> 3) + 158;
      slope_[u] = g, wide_[u] = 7307264 / (g << n_), dark_[u] = g < 16384 ? dip_[clip(((t1[u + 1] + t[u + 1]) >> 1) - (g >> 8), 0, 255)] : 0;  // where the wave goes through a quarter of its swing within two LEDs there is no line left to draw
    }
    between(side_), between(slope_), between(wide_), between(dark_);
    rule(y - 2, w1);
    for (int32_t i = 0; i < 66; i++) mid_[i] = w1[i] + ((int16_t)(w[i] - w1[i]) >> 1);  // and the line between too
    rule(y - 1, mid_);
  }
  PFCanvas::present();
}
}  // namespace TopologicalCharge
