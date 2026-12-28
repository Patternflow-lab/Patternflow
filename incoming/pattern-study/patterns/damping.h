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
// Cost. No LED is averaged over a moving plate. The grain is kept sharp, half
// as sharp and as silk, and an LED reads the two of those three it falls
// between. The grain turns so slowly that a quarter of that work a frame is
// enough. Where the reeds lie, how hard they shake and how bright the laser is
// are worked out every 4 LEDs, 561 points, and drawn straight between them.
//
// Only the knobs are floats, and libm is never called. The tile of grain and
// the room setup() makes it in are 28 KB of PFMem, taken once. What is read
// for every LED stays in fast memory, 25 KB with the tables.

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
const char* const KNOB_LABELS[4] = {"Shake", "Pitch", "Bend", "Tint"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, T_ = 64, R_ = 15, S_ = 2 * R_ + 1, GX = 17, GY = 33;  // the grain's tile, the pupil's radius, and the points the reeds are worked out at, one every 4 LEDs
constexpr uint8_t INK[5][18] = {  // the light of a grain from nothing to full, at the stops below
  {0, 2, 30, 6, 20, 120, 24, 84, 220, 150, 140, 230, 255, 130, 110, 255, 240, 220},
  {26, 2, 10, 110, 14, 40, 200, 60, 60, 220, 130, 130, 160, 216, 250, 250, 255, 255},
  {0, 14, 20, 0, 58, 62, 130, 90, 220, 200, 150, 250, 255, 214, 190, 255, 250, 240},
  {4, 6, 30, 24, 30, 96, 200, 96, 44, 240, 170, 90, 190, 226, 250, 250, 255, 255},
  {2, 4, 10, 22, 28, 46, 92, 108, 142, 158, 174, 204, 222, 230, 244, 255, 255, 255},
};
constexpr int32_t STOP[6] = {0, 60, 104, 146, 190, 256};
constexpr int32_t RING[8] = {333, 205, 256, 384, 282, 205, 170, 333}, TONE[8] = {110, 470, 330, 90, 160, 560, 400, 130};  // how loud a reed rings and how much of the light it gets, eight of them in turn. Two and two share a clamp, a dim one and a bright one
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};

float shakeK = 0.0f, pitchK = 2.0f, bendK = 0.0f, tintK = 0.06f;  // where the Lab opens them

static uint8_t* tile = nullptr;  // a tile of grain and how it turns into another, 4 KB each, then the room it is made in
static uint8_t sharp[H_ * T_];  // tonight's grain
static uint16_t soft[2048], silk[128];  // the same half as sharp, and with hardly a grain left
static uint8_t tint[768][3];
static int16_t sin_[1024], lod[256], ring[256], tone[256], beam[GY * GX], sway[GY * GX], dealt[GY * GX];
static int32_t reed[GY * GX];
static int32_t k_[4], now_[3], was_[3], way[4], since = 0, old = 0, step = 0;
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

static void strike() {  // the reeds go on as they were until the blow gets there. It deals the light and the loudness out anew, and a dim reed comes up bright
  for (int32_t i = 0; i < 3; i++) was_[i] = now_[i];
  old = since, since = 0;
  now_[0] = 6 + next(53), now_[1] = 12 + next(105), now_[2] = (was_[2] + 64 + 128 * next(2)) & 255;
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
    uint16_t *const room = (uint16_t*)(tile + 3 * T_ * T_), *const last = room + 512;
    halve(soft, room, 16, 32, 0), halve(room, last, 8, 16, 0);
    for (int32_t y = 0; y < 16; y++) {  // smoothed once more, into silk
      const uint16_t *a = last + ((y - 1) & 15) * 8, *b = last + y * 8, *c = last + ((y + 1) & 15) * 8;
      int32_t v[8];
      for (int32_t x = 0; x < 8; x++) v[x] = a[x] + 2 * b[x] + c[x];
      for (int32_t x = 0; x < 8; x++) silk[y * 8 + x] = (uint16_t)((v[(x - 1) & 7] + 2 * v[x] + v[(x + 1) & 7]) >> 4);
    }
  }
}

void setup() {
  if (!tile) tile = (uint8_t*)PFMem::alloc(3 * T_ * T_ + 4 * S_ * T_ * sizeof(int16_t));
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[(512 + i) & 1023] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  seed = esp_random();
  if (!seed) seed = 1;
  if (tile) grain();
  for (int32_t i = 0; i < 256; i++) lod[i] = (int16_t)(i < 60 ? i * 256 / 60 : least(512, 256 + (i - 60) * 256 / 110));  // from how far a place shakes to its blur. 256 is half as sharp, 512 is silk
  for (int32_t i = 0; i < 256; i++) {  // 32 is a reed. Where two free ends meet, one runs into the other
    const int32_t a = i >> 5, b = (a + (a & 1 ? 1 : 7)) & 7, d = (i & 31) * 2 + 1, u = a & 1 ? 64 - d : d, k = 128 + ((u * u * (192 - 2 * u)) >> 11);
    ring[i] = (int16_t)((RING[a] * k + RING[b] * (256 - k)) >> 8), tone[i] = (int16_t)((TONE[a] * k + TONE[b] * (256 - k)) >> 8);
  }
  way[0] = next(2) ? 5200 : 21800, way[0] += next(5800);
  for (int32_t i = 1; i < 4; i++) way[i] = next(65536);
  now_[0] = now_[1] = now_[2] = 0;
  acc = 0, lit = -1, first = true, since = 0, old = 0;
  ms = (uint32_t)next(1000000);
  strike(), strike(), since = 600;
  if (tile) for (step = 0; step < 4; step++) boil();
  step = 0;
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&shakeK, &pitchK, &bendK, &tintK};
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

static int32_t fall(int32_t t) {  // how hard the plate still shakes so long after a blow. A hum stays, or the reeds would drown in grain
  int32_t e = 65536, n = (t * 5) >> 5;
  while (n >= 64) e -= e >> 2, n -= 64;  // about a quarter goes every so often
  return 72 + (((e - (((e >> 2) * n) >> 6)) * 184) >> 16);
}

static inline int32_t slow(int32_t k, int32_t n) { return ((int32_t)(ms * (uint32_t)k) >> 6) + way[n]; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tile) { PFCanvas::present(); return; }
  if (k_[3] != lit) lit = k_[3], light();
  boil(), step = (step + 1) & 3;
  const int32_t hard = 2800 + (k_[0] < 0 ? (k_[0] * 1250) >> 8 : ((k_[0] * k_[0]) >> 8) * 24), many = 560 + (k_[1] >> 1) + ((k_[1] * k_[1] * 3) >> 11), bend = (116 + ((k_[2] * (k_[2] < 0 ? 116 : 244)) >> 8)) * many / 1200;  // 256 is one reed over the panel's height
  const int32_t lean = way[0] + ((sine(slow(33, 1)) * 36) >> 8), cx = sine(lean + 16384), cy = sine(lean), on = (int32_t)((ms * 283u) >> 9) & 32767;
  const int32_t left = fall(since), had = fall(old + since), wide = slow(73, 2), close = slow(-113, 3);
  const int32_t bx = 32 + ((sine((int32_t)(ms * 3u)) * 3) >> 11), by = 64 + ((sine((int32_t)(ms * 2u + 9000u)) * 5) >> 11);
  const auto across = [&](int32_t X, int32_t Y) -> int32_t { return ((X - 32) * cx + (Y - 64) * cy) >> 7; };
  const auto along = [&](int32_t X, int32_t Y) -> int32_t { return ((Y - 64) * cx - (X - 32) * cy) >> 7; };
  const auto comb = [&](int32_t u, int32_t v) -> int32_t { return ((u * many) >> 10) + (((sine(wide + ((v * 53 + u * 20) >> 4)) * 7 + sine(close + ((v * 93 - u * 51) >> 4)) * 3) * bend) >> 13) + on; };  // 4096 is a reed
  const int32_t per = 1048576 / many, nowV = along(now_[0], now_[1]), wasV = along(was_[0], was_[1]), nowT = comb(across(now_[0], now_[1]), nowV), wasT = comb(across(was_[0], was_[1]), wasV);
  const auto away = [&](int32_t t, int32_t v) -> int32_t { return least(132, ((abs(t) * per) >> 17) + (abs(v) >> 9)); };  // from reed to reed it is a long way, and along one it is not
  for (int32_t j = 0; j < GY; j++) for (int32_t i = 0; i < GX; i++) {
    const int32_t X = i * 4, Y = j * 4, o = j * GX + i, v = along(X, Y), t = reed[o] = comb(across(X, Y), v);
    const int32_t far = away(t - nowT, v - nowV), here = clip(since - far * 5, 0, 256);  // the blow goes through the comb at 200 LEDs a second
    int32_t e = 0;
    if (here) e += 3072000 / (12000 + far * far) * left * here;
    if (here < 256) { const int32_t ere = away(t - wasT, v - wasV); e += 3072000 / (12000 + ere * ere) * had * (256 - here); }
    sway[o] = (int16_t)(((e >> 16) * hard) >> 8), dealt[o] = (int16_t)here;
    const int32_t p = X - bx, q = Y - by, m = most(0, 16384 - p * p * 2 - q * q) >> 6;  // the laser is brightest along its middle
    beam[o] = (int16_t)(40 + ((m * m * 330) >> 16));
  }
  const bool still = since >= 920;  // the blow has been everywhere

  int32_t row[2][W_], down[W_ + 8];  // a row of LEDs sharp, half as sharp, and in silk
  const int32_t* const is[4] = {row[0], row[1], down + 4, down + 4};
  for (int32_t y = 0; y < H_; y++) {
    const uint8_t* const at = sharp + y * T_;
    for (int32_t x = 0; x < W_; x++) row[0][x] = at[x] << 6;
    const uint16_t *top = soft + (y >> 1) * 32, *low = soft + (((y >> 1) + (y & 1 ? 1 : -1)) & 63) * 32;
    int32_t p = 3 * top[31] + low[31], v = 3 * top[0] + low[0];
    for (int32_t x = 0; x < 32; x++) {
      const int32_t n = 3 * top[(x + 1) & 31] + low[(x + 1) & 31];
      row[1][x * 2] = (3 * v + p) >> 4, row[1][x * 2 + 1] = (3 * v + n) >> 4, p = v, v = n;
    }
    const int32_t c = y * 32 - 112;
    const uint16_t *over = silk + ((c >> 8) & 15) * 8, *under = silk + (((c >> 8) + 1) & 15) * 8;
    int32_t s = over[7] + (((under[7] - over[7]) * (c & 255)) >> 8);
    for (int32_t i = 0, x = 0; i < 9; i++) {
      const int32_t u = i & 7, n = over[u] + (((under[u] - over[u]) * (c & 255)) >> 8);
      for (int32_t f = 16; f < 256; f += 32) down[x++] = s + (((n - s) * f) >> 8);
      s = n;
    }

    const int32_t j = (y >> 2) * GX, g = y & 3;
    const auto mix = [&](const auto* of) -> int32_t { return of[0] * (4 - g) + of[GX] * g; };
    int32_t t2 = mix(reed + j), s2 = mix(sway + j), b2 = mix(beam + j), d2 = mix(dealt + j);
    for (int32_t i = j + 1, x = 0; x < W_; i++) {
      const int32_t t0 = t2, s0 = s2, b0 = b2, d0 = d2;
      t2 = mix(reed + i), s2 = mix(sway + i), b2 = mix(beam + i);
      if (!still) d2 = mix(dealt + i);
      const int32_t t1 = t2 - t0, s1 = s2 - s0, b1 = b2 - b0, d1 = d2 - d0;
      for (int32_t end = x + 4, t = t0 * 4, w = s0 * 4, z = b0 * 4, d = d0 * 4; x < end; x++, t += t1, w += s1, z += b1, d += d1) {
        const int32_t n = ((t >> 11) + now_[2]) & 255;
        int32_t loud = ring[n], share = tone[n];
        if (d < 4096) {  // the blow is not all the way here yet
          const int32_t o = ((t >> 11) + was_[2]) & 255;
          loud += ((ring[o] - loud) * (4096 - d)) >> 12, share += ((tone[o] - share) * (4096 - d)) >> 12;
        }
        const int32_t r = lod[least(255, ((abs((t & 131071) - 65536) >> 8) * ((w * loud) >> 12)) >> 9)];  // a reed is held along one edge, and shakes more the farther from it
        const int32_t* const* const l = is + (r >> 8);
        const int32_t a = l[0][x], e = a + (((l[1][x] - a) * (r & 255)) >> 8);
        const uint8_t* const p = tint[least(767, (((e * z) >> 12) * share) >> 13)];
        PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Damping
