// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Damping
// Author:  patternflow-lab
// Lineage: original, pattern round 759; laser speckle, and the time-average pictures of shaking plates Powell and Stetson took in 1965 (from memory)
// Twin:    incoming/pattern-study/patterns/damping.js (the JavaScript is the source of truth)
//
// The device's copy of Damping, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every LED adds up twelve readings of the grain along its own thread.
// Four LEDs share the way of a thread, so the twelve places are worked out once
// for the four. The way itself is worked out every 4 LEDs, 561 points, and is
// straight between them. The grain turns so slowly that a quarter of it a frame
// is enough.
//
// Only the knobs are floats, and libm is never called. The tile of grain and
// the room setup() makes it in are 28 KB of PFMem, taken once. What is read
// for every LED stays in fast memory, 28 KB with the tables.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Damping {
const char* NAME = "Damping";
const char* const KNOB_LABELS[4] = {"Shake", "Pitch", "Lean", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, T_ = 64, R_ = 15, S_ = 2 * R_ + 1, GX = 17, GY = 33;  // the grain's tile, the pupil's radius, and the points the swing is worked out at, one every 4 LEDs
constexpr uint8_t INK[5][75] = {  // five lights in five steps each: far out on one side, near it, on the still line, near the other side, far out there
  {60, 14, 0, 170, 60, 16, 255, 112, 44, 255, 190, 110, 255, 240, 200, 40, 6, 20, 130, 34, 50, 240, 120, 100, 255, 205, 160, 255, 248, 225, 4, 0, 12, 26, 14, 50, 160, 136, 170, 246, 232, 230, 255, 252, 245, 12, 0, 44, 44, 22, 120, 110, 90, 220, 200, 185, 250, 248, 245, 255, 10, 0, 46, 30, 10, 124, 62, 34, 222, 140, 120, 255, 230, 225, 255},
  {0, 30, 44, 0, 100, 126, 60, 200, 220, 170, 240, 245, 240, 255, 255, 0, 20, 40, 10, 70, 110, 90, 175, 215, 200, 235, 250, 250, 255, 255, 4, 0, 10, 24, 14, 50, 150, 140, 170, 240, 235, 245, 255, 255, 255, 20, 0, 30, 76, 14, 80, 170, 80, 160, 235, 185, 225, 255, 248, 253, 20, 0, 34, 52, 4, 66, 104, 14, 110, 190, 90, 180, 245, 215, 240},
  {50, 10, 34, 150, 60, 96, 246, 140, 170, 255, 205, 215, 255, 245, 248, 30, 6, 30, 110, 44, 80, 220, 140, 170, 255, 215, 220, 255, 250, 250, 0, 4, 6, 14, 30, 40, 140, 160, 165, 236, 244, 240, 255, 255, 255, 0, 16, 18, 4, 60, 56, 60, 150, 130, 180, 235, 215, 248, 255, 252, 0, 20, 20, 0, 48, 46, 0, 96, 84, 70, 180, 150, 215, 250, 235},
  {10, 24, 50, 60, 110, 170, 150, 205, 245, 215, 238, 255, 250, 254, 255, 6, 12, 36, 40, 70, 120, 140, 175, 215, 225, 238, 250, 255, 255, 255, 6, 0, 6, 36, 16, 34, 160, 140, 155, 242, 236, 238, 255, 255, 255, 36, 0, 14, 100, 16, 36, 190, 80, 90, 245, 190, 185, 255, 248, 245, 34, 0, 12, 90, 4, 26, 156, 14, 40, 230, 90, 90, 255, 220, 210},
  {16, 18, 24, 90, 96, 110, 214, 222, 236, 240, 244, 250, 255, 255, 255, 10, 12, 18, 60, 66, 80, 170, 180, 200, 230, 236, 246, 255, 255, 255, 0, 0, 4, 20, 22, 32, 130, 138, 158, 235, 238, 245, 255, 255, 255, 0, 0, 6, 14, 16, 28, 70, 78, 110, 190, 198, 220, 250, 252, 255, 0, 0, 8, 6, 8, 18, 14, 18, 40, 80, 90, 130, 215, 222, 240},
};
constexpr int32_t STOP[5] = {0, 77, 154, 205, 256};
constexpr int32_t LEAVE[6] = {238, 195, 152, 108, 65, 22};  // the places along half a thread where it is read
constexpr int32_t LOW_[4] = {-256, 0, 0, 0}, HIGH_[4] = {256, 1024, 256, 256};

float shakeK = 0.0f, pitchK = 2.0f, leanK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint8_t* tile = nullptr;  // a tile of grain and how it turns into another, 4 KB each, then the room it is made in
static uint8_t now_[(H_ + 1) * (T_ + 1)];  // tonight's grain, its first row and column once more at the end
static uint8_t tint[33][128][3];
static int16_t sin_[1024], vx[GY * GX], vy[GY * GX], far_[GY * GX], beam[GY * GX];
static int32_t to_[3], from_[3], way[2], k_[4], since = 0, old = 0, step = 0, want = 0;
static uint32_t ms = 0, seed = 1;
static int32_t acc = 0, lit = -1;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sine(int32_t a) { return sin_[(a >> 6) & 1023]; }  // 65536 is a turn
static int32_t next(uint32_t n) { seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5; return (int32_t)((seed >> 8) % n); }

static void grain() {  // every point of a round pupil sends light at a phase of its own, and the panel adds it all up. Twice over
  int16_t* const g = (int16_t*)(tile + 3 * T_ * T_);  // real and imaginary, for the two
  memset(g, 0, 4 * S_ * T_ * sizeof(int16_t));
  for (int32_t f = 0; f < 2; f++) {
    int16_t *gr = g + f * 2 * S_ * T_, *gi = gr + S_ * T_;
    for (int32_t v = 0; v < S_; v++) for (int32_t u = 0; u < S_; u++) {
      const int32_t a = next(65536);
      if ((v - R_) * (v - R_) + (u - R_) * (u - R_) > R_ * R_ + R_) continue;
      for (int32_t x = 0; x < T_; x++) { const int32_t p = a + (u - R_) * x * 1024; gr[v * T_ + x] += sine(p + 16384) >> 6, gi[v * T_ + x] += sine(p) >> 6; }
    }
  }
  for (int32_t y = 0; y < T_; y++) {
    int32_t s[4][T_] = {};
    for (int32_t v = 0; v < S_; v++) {
      const int32_t c = sine((v - R_) * y * 1024 + 16384), d = sine((v - R_) * y * 1024);
      for (int32_t f = 0; f < 2; f++) {
        const int16_t *gr = g + (f * 2 * S_ + v) * T_, *gi = gr + S_ * T_;
        for (int32_t x = 0; x < T_; x++) { const int32_t a = gr[x], b = gi[x]; s[f * 2][x] += (a * c - b * d) >> 14, s[f * 2 + 1][x] += (a * d + b * c) >> 14; }
      }
    }
    for (int32_t x = 0; x < T_; x++) {  // 32 is the mean
      const int32_t a = s[0][x], b = s[1][x], c = s[2][x], d = s[3][x], i = y * T_ + x;
      tile[i] = (uint8_t)least(255, (((a * a) >> 6) + ((b * b) >> 6) + ((c * c) >> 6) + ((d * d) >> 6)) / 48300);
      tile[T_ * T_ + i] = (uint8_t)(int8_t)clip((((a * c) >> 6) + ((b * d) >> 6)) / 24150, -127, 127);
      tile[2 * T_ * T_ + i] = (uint8_t)(int8_t)clip((((a * d) >> 6) - ((b * c) >> 6)) / 24150, -127, 127);
    }
  }
}

static void strike() {  // the plate goes on as it was until the blow gets there
  for (int32_t i = 0; i < 3; i++) from_[i] = to_[i];
  old = since, since = 0;
  do to_[0] = 8 + next(49), to_[1] = 14 + next(101); while (abs(to_[1] - from_[1]) < 30);
  to_[2] = 5000 + ((from_[2] & 32767) + next(12768)) % 22768;  // the line is never level
  to_[2] += next(2) << 15;
}

static void boil() {  // the grain turns into another and back, once round in 13 seconds. A quarter of it a frame
  const int32_t w = (int32_t)((ms * 5u) & 65535u), k = step & 3;
  for (int32_t y = k * 32; y < k * 32 + 32; y++) {
    const int32_t c = sine(w + y * 512 + 16384), d = sine(w + y * 512);
    const uint8_t* const m = tile + (y & 63) * T_;
    const int8_t *p = (const int8_t*)m + T_ * T_, *q = p + T_ * T_;
    uint8_t* const at = now_ + y * (T_ + 1);
    for (int32_t x = 0; x < T_; x++) at[x] = (uint8_t)clip(m[x] + ((p[x] * c + q[x] * d) >> 14), 0, 255);
    at[T_] = at[0];
  }
  if (!k) memcpy(now_ + H_ * (T_ + 1), now_, T_ + 1);
}

void setup() {
  if (!tile) tile = (uint8_t*)PFMem::alloc(3 * T_ * T_ + 4 * S_ * T_ * sizeof(int16_t));
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[(512 + i) & 1023] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  seed = esp_random();
  if (!seed) seed = 1;
  if (tile) grain();
  for (int32_t i = 0; i < 2; i++) way[i] = next(65536);
  to_[0] = to_[1] = to_[2] = 0;
  acc = 0, lit = -1, first = true, since = 0, old = 0, want = 0;
  ms = (uint32_t)next(1000000);
  strike(), strike(), since = 600;
  if (tile) for (step = 0; step < 4; step++) boil();
  step = 0;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&shakeK, &pitchK, &leanK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000;
  acc -= d * 1000, ms += (uint32_t)d, since += d;
  if (input.btnPressed[0]) want = 1;  // a tap that comes too soon waits for its turn, so no LED changes its light twice in a second
  if (since > 6400 || (want && since > 1280)) want = 0, strike();
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 112) * 8, 0, 256);
  int32_t ink[75], full[128];
  for (int32_t i = 0; i < 75; i++) ink[i] = (INK[l][i] * (256 - f) + INK[l + 1][i] * f) >> 8;
  for (int32_t i = 0, e = 65536 << 8; i < 128; i++, e -= e / 53) full[i] = 256 - (e >> 16);
  for (int32_t m = 0; m < 33; m++) {  // 16 stands still
    const int32_t w = m * 32, n = least(3, w >> 8), a = n * 15, b = w - n * 256, plain = clip(abs(w - 512) * 3 - 640, 0, 470);  // how far it swings, and how nearly the threads have run into one colour
    for (int32_t i = 0; i < 128; i++) {  // 48 is the mean
      const int32_t q = full[48 + (i - 48) * (768 - plain) / 768];
      int32_t j = 0;
      while (j < 3 && q >= STOP[j + 1]) j++;
      const int32_t g = (q - STOP[j]) * 256 / (STOP[j + 1] - STOP[j]);
      for (int32_t z = 0; z < 3; z++) {
        const int32_t *const o = ink + a + j * 3 + z;
        const int32_t one = (o[0] * (256 - b) + o[15] * b) >> 8, two = (o[3] * (256 - b) + o[18] * b) >> 8;
        tint[m][i][z] = (uint8_t)((one * (256 - g) + two * g) >> 8);
      }
    }
  }
}

static int32_t fall(int32_t t) {  // how hard the plate still shakes so long after a blow. A hum stays
  int32_t e = 65536, n = (t * 5) >> 6;
  while (n >= 64) e -= e >> 2, n -= 64;  // about a quarter goes every so often
  return 136 + (((e - (((e >> 2) * n) >> 6)) * 120) >> 16);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tile) { PFCanvas::present(); return; }
  if (k_[3] != lit) lit = k_[3], light();
  boil(), step = (step + 1) & 3;
  const int32_t many = 800 + ((k_[1] * 3) >> 1) + ((k_[1] * k_[1]) >> 9), reach = 30 * 256 * 2400 / (960 + many);  // how fast the swing changes over the plate, and how far it goes at most
  const int32_t hard = 256 + (k_[0] < 0 ? (k_[0] * 170) >> 8 : k_[0]), up = sine(16384 - k_[2] * 64), along = sine(k_[2] * 64);
  const int32_t sway = (sine(((int32_t)((ms * 33u) >> 6)) + way[0]) * 40) >> 8;
  int32_t cx[2], cy[2], e[2] = {(fall(since) * hard) >> 8, (fall(old + since) * hard) >> 8};
  for (int32_t i = 0; i < 2; i++) { const int32_t a = (i ? from_ : to_)[2] + sway; cx[i] = sine(a + 16384), cy[i] = sine(a); }
  const int32_t midX = 32 + ((sine((int32_t)(ms * 3u)) * 3) >> 11), midY = 64 + ((sine((int32_t)(ms * 2u) + 9000) * 5) >> 11);
  for (int32_t j = 0; j < GY; j++) for (int32_t i = 0; i < GX; i++) {
    const int32_t dx = abs(i * 4 - to_[0]), dy = abs(j * 4 - to_[1]), here = clip(since - (most(dx, dy) + ((least(dx, dy) * 3) >> 3)) * 2, 0, 256);  // the blow runs out at 500 LEDs a second
    int32_t x = 0, y = 0, l = 0;
    for (int32_t p = 0; p < 2; p++) {  // the way and the length of the thread here, 256 is an LED
      const int32_t part = p ? 256 - here : here;
      if (!part) continue;
      const int32_t *const of = p ? from_ : to_, X = i * 4 - of[0], Y = j * 4 - of[1];
      const int32_t u = sine((((X * cx[p] + Y * cy[p]) >> 7) * many) >> 9), v = sine(((((Y * cx[p] - X * cy[p]) >> 7) * many) >> 9) + ((u * 5) >> 5));  // 0 on the still line, and the line is a little bent
      const int32_t n = (((v * reach) >> 14) * e[p]) >> 8, a = (n * along) >> 14, b = (n * up) >> 14;
      x += ((a * cx[p] - b * cy[p]) >> 14) * part, y += ((a * cy[p] + b * cx[p]) >> 14) * part, l += n * part;
    }
    x >>= 8, y >>= 8;
    const int32_t o = j * GX + i, lx = i * 4 - midX, ly = j * 4 - midY, near = most(0, 16384 - lx * lx * 2 - ly * ly) >> 6;  // the laser is brightest along its middle
    vx[o] = (int16_t)x, vy[o] = (int16_t)y, far_[o] = (int16_t)(l >> 8);  // one light on this side of the line, the other on that
    beam[o] = (int16_t)(116 + ((near * near * 140) >> 16));
  }
  for (int32_t y = 0; y < H_; y += 2) {
    const int32_t g = y & 2 ? 5 : 1, j = (y >> 2) * GX;
    const auto down = [&](const int16_t* of) -> int32_t { return of[0] * (8 - g) + of[GX] * g; };
    int32_t a1 = down(vx + j), b1 = down(vy + j), m1 = down(far_ + j), l1 = down(beam + j);
    for (int32_t i = j + 1, x = 0; x < W_; i++) {
      const int32_t a0 = a1, b0 = b1, m0 = m1, l0 = l1;
      a1 = down(vx + i), b1 = down(vy + i), m1 = down(far_ + i), l1 = down(beam + i);
      for (int32_t h = 1; h < 9; h += 4, x += 2) {  // four LEDs share a thread's way
        const int32_t a = (a0 * (8 - h) + a1 * h) >> 6, b = (b0 * (8 - h) + b1 * h) >> 6, m = (m0 * (8 - h) + m1 * h) >> 6, lit = (l0 * (8 - h) + l1 * h) >> 6;
        int32_t s0 = 0, s1 = 0, s2 = 0, s3 = 0;
        for (int32_t n = 0; n < 6; n++) {
          const int32_t p = (a * LEAVE[n] + 32768) >> 16, q = (b * LEAVE[n] + 32768) >> 16;
          const uint8_t *const c = now_ + ((y + q) & 127) * 65 + ((x + p) & 63), *const d = now_ + ((y - q) & 127) * 65 + ((x - p) & 63);
          s0 += c[0] + d[0], s1 += c[1] + d[1], s2 += c[65] + d[65], s3 += c[66] + d[66];
        }
        const uint8_t (*const of)[3] = tint[16 + clip((m * 23) >> 13, -16, 16)];
        const auto put = [&](int32_t px, int32_t py, int32_t sum) { const uint8_t* const t = of[least(127, sum >> 3)]; PFCanvas::setPixel(px, py, (t[0] * lit) >> 8, (t[1] * lit) >> 8, (t[2] * lit) >> 8); };
        put(x, y, s0), put(x + 1, y, s1), put(x, y + 1, s2), put(x + 1, y + 1, s3);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Damping
