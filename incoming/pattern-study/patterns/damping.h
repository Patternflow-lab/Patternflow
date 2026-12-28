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
// Cost. No LED is averaged over a moving plate. Tonight's grain is worked out
// once a frame and halved in sharpness three times, and an LED reads the two
// of those four it falls between. How far a place shakes is worked out every
// 4 LEDs, 561 points of seven waves, and drawn straight between them.
//
// Only the knobs are floats, and libm is never called. The tile of grain and
// the room setup() makes it in are 28 KB of PFMem, taken once. What is read
// for every LED stays in fast memory.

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
const char* const KNOB_LABELS[4] = {"Shake", "Pitch", "Grain", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, T_ = 64, R_ = 15, S_ = 2 * R_ + 1, N_ = 7, GX = 17, GY = 33;  // the grain's tile, the pupil's radius, waves in the plate, and points it is worked out at, one every 4 LEDs
constexpr uint8_t INK[5][18] = {  // the light of a grain from nothing to full, at the stops below
  {4, 4, 26, 24, 26, 110, 150, 80, 110, 255, 170, 100, 255, 224, 160, 255, 255, 245},
  {0, 4, 18, 0, 42, 112, 44, 126, 204, 168, 194, 222, 255, 212, 166, 255, 255, 248},
  {0, 6, 20, 0, 50, 80, 20, 150, 140, 140, 220, 180, 250, 236, 180, 255, 255, 248},
  {0, 0, 14, 8, 10, 96, 40, 60, 236, 150, 130, 250, 255, 200, 190, 255, 252, 244},
  {2, 4, 10, 22, 28, 46, 92, 108, 142, 158, 174, 204, 222, 230, 244, 255, 255, 255},
};
constexpr int32_t STOP[6] = {0, 60, 104, 138, 180, 256};
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float shakeK = 0.0f, pitchK = 2.0f, grainK = 0.0f, tintK = 0.06f;  // where the Lab opens them

struct Wave { int32_t kx, ky, at, loud, drift; };
struct Blow { int32_t x, y; Wave k[N_]; };

static uint8_t* tile = nullptr;  // a tile of grain and how it turns into another, 4 KB each, then the room it is made in
static uint8_t sharp[H_ * T_];  // tonight's grain
static uint16_t soft[2048], silk[512];  // half as sharp, and hardly any grain at all
static uint8_t tint[768][3];
static int16_t sin_[1024], lod[512], node[GY * GX], beam[GY * GX];
static int32_t sway[GY * GX];
static Blow now_, was_;
static int32_t k_[4], since = 0, old = 0, step = 0;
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

static void strike() {  // the plate goes on as it was until the blow gets there, then sounds from the new place
  was_ = now_, old = since;
  now_.x = 10 + next(45), now_.y = 16 + next(97);
  const int32_t a = next(65536);
  for (int32_t i = 0; i < N_; i++) {  // waves of about one length run every way through the place it was struck
    const int32_t d = a + i * 32768 / N_ + next(5000), l = 230 + next(70);
    Wave& k = now_.k[i];
    k.kx = (sine(d + 16384) * l) >> 14, k.ky = (sine(d) * l) >> 14;
    k.at = next(65536), k.loud = 130 + next(126), k.drift = 60 + next(90);
  }
  since = 0;
}

template <typename A>
static void halve(const A* from, uint16_t* to, int32_t n, int32_t m, int32_t up) {  // n by m, from twice that
  const int32_t p = n * 2 - 1, q = m * 2 - 1;
  for (int32_t y = 0; y < m; y++) {
    const A* const r[4] = {from + ((y * 2 - 1) & q) * (p + 1), from + y * 2 * (p + 1), from + (y * 2 + 1) * (p + 1), from + ((y * 2 + 2) & q) * (p + 1)};
    int32_t c[T_];
    for (int32_t x = 0; x <= p; x++) c[x] = r[0][x] + 3 * (r[1][x] + r[2][x]) + r[3][x];
    for (int32_t x = 0; x < n; x++) to[y * n + x] = (uint16_t)(((c[(x * 2 - 1) & p] + 3 * (c[x * 2] + c[x * 2 + 1]) + c[(x * 2 + 2) & p]) << up) >> 6);
  }
}

static void boil() {  // the grain turns into another and back, once round in 13 seconds. A quarter of the work a frame
  const int32_t w = (int32_t)((ms * 5u) & 65535u), k = step & 3;
  if (k < 2) {
    for (int32_t y = k * T_; y < k * T_ + T_; y++) {
      const int32_t c = sine(w + y * 512 + 16384), d = sine(w + y * 512);
      const uint8_t* const m = tile + (y & 63) * T_;
      const int8_t *p = (const int8_t*)m + T_ * T_, *q = p + T_ * T_;
      uint8_t* const to = sharp + y * T_;
      for (int32_t x = 0; x < T_; x++) to[x] = (uint8_t)clip(m[x] + ((p[x] * c + q[x] * d) >> 14), 0, 255);
    }
  } else if (k < 3) {
    halve(sharp, soft, 32, 64, 6);
  } else {
    uint16_t half[512];
    halve(soft, half, 16, 32, 0);
    for (int32_t y = 0; y < 32; y++) {
      const uint16_t *a = half + ((y - 1) & 31) * 16, *b = half + y * 16, *c = half + ((y + 1) & 31) * 16;
      int32_t v[16];
      for (int32_t x = 0; x < 16; x++) v[x] = a[x] + 2 * b[x] + c[x];
      for (int32_t x = 0; x < 16; x++) silk[y * 16 + x] = (uint16_t)((v[(x - 1) & 15] + 2 * v[x] + v[(x + 1) & 15]) >> 4);
    }
  }
}

void setup() {
  if (!tile) tile = (uint8_t*)PFMem::alloc(3 * T_ * T_ + 4 * S_ * T_ * sizeof(int16_t));
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[(512 + i) & 1023] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  seed = esp_random();
  if (!seed) seed = 1;
  if (tile) grain();
  for (int32_t i = 0; i < 512; i++) {  // from how far a place shakes to how blurred it is, 256 is half as sharp. On one side of a still line the plate shakes hard, on the other only a little
    const int32_t w = (i - 256) * 8, m = w < 0 ? (-w * 66) >> 8 : w, h = least(100, (m * m) >> 9);
    lod[i] = (int16_t)(h < 28 ? h * 256 / 28 : 256 + (h - 28) * 256 / 72);
  }
  memset(&now_, 0, sizeof now_), memset(&was_, 0, sizeof was_);
  acc = 0, lit = -1, first = true, since = 0, old = 0;
  ms = (uint32_t)next(1000000);
  strike(), strike(), since = 600;
  if (tile) for (step = 0; step < 4; step++) boil();
  step = 0;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&shakeK, &pitchK, &grainK, &tintK};
  for (int i = 0; i < 4; i++) {
    const float low = i == 0 || i == 2 ? -1.0f : 0.0f, high = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], low, high, (high - low) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], e = d / 6;
    k_[i] = first ? w : k_[i] + (e ? e : d > 0 ? 1 : d < 0 ? -1 : 0);
  }
  first = false;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t d = acc / 1000;
  acc -= d * 1000, ms += (uint32_t)d, since += d;
  if (since > 5200 || (since > 920 && input.btnPressed[0])) strike();
}

static void light() {
  const int32_t l = least(3, k_[3] >> 6), f = clip((k_[3] * 4 - l * 256 - 64) * 2, 0, 256);
  int32_t ink[18];
  for (int32_t i = 0; i < 18; i++) ink[i] = (INK[l][i] * (256 - f) + INK[l + 1][i] * f) >> 8;
  for (int32_t i = 0, e = 65536 << 8; i < 768; i++, e -= e / 112) {  // 64 is the mean
    const int32_t q = 256 - (e >> 16);
    int32_t j = 0;
    while (j < 4 && q >= STOP[j + 1]) j++;
    const int32_t g = (q - STOP[j]) * 256 / (STOP[j + 1] - STOP[j]);
    for (int32_t z = 0; z < 3; z++) tint[i][z] = (uint8_t)((ink[j * 3 + z] * (256 - g) + ink[j * 3 + 3 + z] * g) >> 8);
  }
}

static int32_t fall(int32_t t, int32_t k) {  // what is left of a wave so long after the blow. The higher it is the sooner it dies
  int32_t e = 65536, n = t * k / 9000;
  while (n >= 64) e -= e >> 2, n -= 64;  // about a quarter goes every so often
  return (e - (((e >> 2) * n) >> 6)) >> 8;
}

static void wave(const Blow& of, const int32_t* loud, int32_t j, int32_t pitch, int32_t* to) {  // the plate along one row of points
  for (int32_t x = 0; x < GX; x++) to[x] = 0;
  for (int32_t i = 0; i < N_; i++) {
    const Wave& k = of.k[i];
    const uint32_t dx = (uint32_t)(k.kx * pitch * 4);
    uint32_t p = ((uint32_t)(16384 + k.at + ((int32_t)(ms * (uint32_t)k.drift) >> 4)) << 6) + (uint32_t)((k.ky * (j * 4 - of.y) - k.kx * of.x) * pitch);  // 4194304 is a turn
    const int32_t l = loud[i];
    for (int32_t x = 0; x < GX; x++, p += dx) to[x] += (sin_[(p >> 12) & 1023] * l) >> 10;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tile) { PFCanvas::present(); return; }
  if (k_[3] != lit) lit = k_[3], light();
  boil(), step = (step + 1) & 3;
  const int32_t hard = 680 + ((k_[0] * (k_[0] < 0 ? 480 : 1300)) >> 8), pitch = 110 + ((k_[1] * k_[1]) >> 12) + (k_[1] >> 3);  // turns of the plate over the panel
  const int32_t ago = old + since, left = fall(since, 170), was = fall(ago, 170);
  int32_t loud[2][N_], sum[2][GX] = {};
  for (int32_t i = 0; i < N_; i++) loud[0][i] = (now_.k[i].loud * fall(since, now_.k[i].loud)) >> 8, loud[1][i] = (was_.k[i].loud * fall(ago, was_.k[i].loud)) >> 8;
  const int32_t bx = 32 + ((sine((int32_t)(ms * 3u)) * 3) >> 11), by = 64 + ((sine((int32_t)(ms * 2u + 9000u)) * 5) >> 11);
  for (int32_t j = 0; j < GY; j++) {
    wave(now_, loud[0], j, pitch, sum[0]);
    if (since < 920) wave(was_, loud[1], j, pitch, sum[1]);
    for (int32_t i = 0; i < GX; i++) {
      const int32_t X = i * 4, Y = j * 4, dx = abs(X - now_.x), dy = abs(Y - now_.y), far = most(dx, dy) + ((least(dx, dy) * 3) >> 3);
      const int32_t here = clip(since - far * 5, 0, 256);  // the blow runs out at 200 LEDs a second
      sway[j * GX + i] = (sum[0][i] * here + sum[1][i] * (256 - here)) >> 10, node[j * GX + i] = (int16_t)((left * here + was * (256 - here)) >> 8);
      const int32_t p = X - bx, q = Y - by, m = most(0, 16384 - p * p * 2 - q * q) >> 6;  // the laser is brightest along its middle
      beam[j * GX + i] = (int16_t)(40 + ((m * m * 330) >> 16));
    }
  }
  const int32_t flat = most(1, 20152 / pitch);  // a wave's height against its slope from one point to the next
  for (int32_t j = 0; j < GY; j++) for (int32_t i = 0; i < GX; i++) {  // how far off the nearest still line is, in turns of the wave there and not in height, so the lines come out one width
    const int32_t* const o = sway + j * GX + i;
    const int32_t v = *o, a = (o[i < GX - 1 ? 1 : 0] - o[i ? -1 : 0]) * (i && i < GX - 1 ? 1 : 2), b = (o[j < GY - 1 ? GX : 0] - o[j ? -GX : 0]) * (j && j < GY - 1 ? 1 : 2);
    const int32_t c = abs((a * flat) >> 6), d = abs((b * flat) >> 6), h = abs(v), t = most(h, most(c, d));
    int16_t& n = node[j * GX + i];
    n = (int16_t)(v * ((hard * n) >> 8) / (t + (((c + d + h - t) * 3) >> 3) + 16));
  }

  struct Col { uint8_t a, b, f; };
  Col col[W_][3];
  const int32_t zoom = 286 - ((k_[2] * (k_[2] < 0 ? 70 : 150)) >> 8), ox = (int32_t)(ms >> 5) & 16383, oy = (int32_t)(ms >> 4) & 32767;
  for (int32_t x = 0; x < W_; x++) for (int32_t l = 0; l < 3; l++) {
    const int32_t u = (((x - 32) * zoom + ox + 128) >> l) - 128, n = (T_ >> l) - 1;
    col[x][l] = {(uint8_t)(l * T_ + ((u >> 8) & n)), (uint8_t)(l * T_ + (((u >> 8) + 1) & n)), (uint8_t)(u & 255)};
  }
  int32_t row[3 * T_];  // the three of them along this row of LEDs
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t l = 0; l < 3; l++) {
      const int32_t v = (((y - 64) * zoom + oy + 128) >> l) - 128, n = T_ >> l, a = ((v >> 8) & (2 * n - 1)) * n, b = (((v >> 8) + 1) & (2 * n - 1)) * n, f = v & 255;
      int32_t* const to = row + l * T_;
      if (l) {
        const uint16_t* const from = l > 1 ? silk : soft;
        for (int32_t x = 0; x < n; x++) to[x] = from[a + x] + (((from[b + x] - from[a + x]) * f) >> 8);
      } else {
        for (int32_t x = 0; x < n; x++) to[x] = (sharp[a + x] << 6) + (((sharp[b + x] - sharp[a + x]) * f) >> 2);
      }
    }
    const int32_t j = (y >> 2) * GX, g = y & 3;
    const Col* c = col[0];
    for (int32_t i = 0, x = 0; i < GX - 1; i++) {
      const int16_t *n = node + j + i, *k = beam + j + i;
      const int32_t a = n[0] * (4 - g) + n[GX] * g, b = n[1] * (4 - g) + n[1 + GX] * g, d = k[0] * (4 - g) + k[GX] * g, e = k[1] * (4 - g) + k[1 + GX] * g;
      for (int32_t end = x + 4, w = a * 4, z = d * 4; x < end; x++, c += 3, w += b - a, z += e - d) {
        const int32_t r = lod[(w >> 7) + 256], f = r & 255;
        const Col* q = c + (r >> 8);
        int32_t v = row[q->a];
        v += ((row[q->b] - v) * q->f) >> 8;
        if (f) {
          q++;
          const int32_t o = row[q->a];
          v += ((o + (((row[q->b] - o) * q->f) >> 8) - v) * f) >> 8;
        }
        const uint8_t* const t = tint[(v * z) >> 17];
        PFCanvas::setPixel(x, y, t[0], t[1], t[2]);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Damping
