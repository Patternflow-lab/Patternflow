// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Have a Ball
// Author:  patternflow-lab
// Lineage: Cundall and Strack's discs that push each other away the more they overlap, 1979, cut where two of them meet by the line on which both are as deep, so that they look pressed together. Pattern round 732
// Twin:    incoming/pattern-study/patterns/have-a-ball.js (the JavaScript is the source of truth)
//
// The device's copy of Have a Ball, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 10 ms a frame where it opens and 11.4 ms with fourteen balls, by
// the ratio work.ts measures on a PC against Origin; 12 ms is the ceiling. The
// shadow is worked out only between the first and the last LED of a row where
// the ground can be seen, and that is what brought fourteen balls under it.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace HaveABall {
const char* NAME = "Have a Ball";
const char* const KNOB_LABELS[4] = {"Lean", "Balls", "Squash", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 8333, MOST = 14, HUES = 5, TURN = 420;  // a tick is in microseconds, 120 a second; balls at most; colours of ball; ticks between one turning over and the next
constexpr int32_t COUNT[8] = {4, 8, 9, 10, 11, 12, 13, 14}, ROUND[8] = {1180, 860, 815, 780, 745, 710, 670, 635}, FIT[8] = {300, 230, 330, 256, 310, 220, 280, 200};  // how many balls, how wide they are from the middle, 64ths of an LED, and how much of that each one is, 256ths
constexpr uint32_t DARK = 0x100030;
struct Set { uint32_t ground[2], ball[HUES][3]; };
constexpr Set SETS[3] = {  // the ground at the top and at the foot, and five balls, each from its bright side to its far side
  {{0x2a10a8, 0x7a1098}, {{0xfff080, 0xff9020, 0xd01058}, {0xb8ffe8, 0x18c0e8, 0x2038c8}, {0xffd0e0, 0xff4898, 0x8818c0}, {0xf0ff80, 0x38d070, 0x007888}, {0xffffff, 0xc0a8ff, 0x5838d8}}},
  {{0xc01078, 0xf03068}, {{0xffffa0, 0xffc820, 0xe86018}, {0xc8fff8, 0x20c0f0, 0x2830c0}, {0xffe0ff, 0xb868ff, 0x5820c8}, {0xf0ffa0, 0x40d880, 0x007890}, {0xffffff, 0xe0e0ff, 0x8068e0}}},
  {{0xffa010, 0xff7820}, {{0xffffd0, 0xffe040, 0xe08000}, {0xc0f8ff, 0x18a8f0, 0x2828b0}, {0xffd8f0, 0xf03898, 0x8010a0}, {0xe0ffb0, 0x20c088, 0x006888}, {0xffffff, 0xa088ff, 0x4820b8}}},
};

float leanK = 0.0f, ballsK = 2.0f, squashK = 0.0f, colourK = 0.06f;  // where the Lab opens them

static int16_t SIN[1024];
static uint32_t ramp[HUES * 64], ground[H_], seed = 0, count_ = 0;
static int32_t k_[4], want[4], x_[MOST], y_[MOST], vx[MOST], vy[MOST], r_[MOST], in_[MOST], press[MOST];
static int32_t acc = 0, turn = 0, over = 0, side = 1, left = 0, rest = 0, tone = -1;
static int32_t deep[W_], next_[W_], who[W_], edge[W_], shade[W_];  // one row of LEDs: how deep each is in the ball it is deepest in, and in the one after that, which ball, how far inside its rim, 64ths of an LED, and the shadow there
static int32_t wr[MOST], inv[MOST], rim[MOST], seam[MOST], high[MOST];
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  const uint32_t u = (uint32_t)t, w = 256 - u;  // red and blue at once, then green
  return ((((a & 0xff00ff) * w + (b & 0xff00ff) * u) >> 8) & 0xff00ff) | ((((a & 0xff00) * w + (b & 0xff00) * u) >> 8) & 0xff00);
}
static inline uint32_t hash() {
  uint32_t h = ((seed + count_++) * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static inline int32_t root(int32_t v, int32_t from) {
  int32_t r = 0;
  for (int32_t b = from; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}

static int32_t wideOf() {
  const int32_t k = clip(k_[1] - 256, 0, 1792), i = k >> 8;
  return i < 7 ? mix(ROUND[i], ROUND[i + 1], k & 255) : ROUND[7];
}
static inline int32_t push(int32_t o, int32_t v, int32_t K, int32_t D) { return imax(0, ((o * K) >> 8) - ((v * D) >> 8)); }  // how hard a ball that is o deep in something is thrown back, when it is coming away at v already

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 4; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  rest -= rest > 0 ? 1 : 0;
  if (--left <= 0) over = 512 - over, side = hash() & 1u ? 1 : -1, left = TURN, rest = imax(rest, 210);
  turn += clip(over - turn, -5, 5);
  const int32_t n = COUNT[(k_[1] - 128) >> 8], wide = wideOf(), g = imin(330, (wide * wide) / 2568), a = (k_[0] * 220) >> 8, drag = 12 + ((imax(0, 860 - wide) * 3) >> 5);  // small balls are light and the air holds them up, or a pile of them going by would flash
  const int32_t way = SIN[turn + 256], gx = (SIN[a & 1023] * g + SIN[turn & 511] * side * g) >> 14, gy = (((SIN[(a + 256) & 1023] * g) >> 14) * way) >> 14, spin = SIN[turn & 511] * side * (k_[2] > 0 ? 8 - (k_[2] >> 6) : 8), odd = left & 15;  // 16ths of a 1024th of an LED, a tick, a tick. The way down swings round past one side, and they are stirred as it does
  const int32_t k = k_[2], K = k < 0 ? mix(110, 560, -k) : mix(110, 34, (k * (512 - k)) >> 8), D = k < 0 ? mix(20, 48, -k) : mix(20, 52, k), wall = K + (K >> 1);
  for (int32_t i = 0; i < MOST; i++) {
    const int32_t to = i < n ? (wide * FIT[i & 7]) >> 8 : 0;
    if (!r_[i] && to) {  // one more swells up out of nothing
      const uint32_t h = hash();
      x_[i] = (8 + (int32_t)(h % 48u)) << 10, y_[i] = (16 + (int32_t)((h >> 8) % 96u)) << 10, vx[i] = vy[i] = 0, in_[i] = 1;
    }
    r_[i] += clip(to - r_[i], -14, 14), press[i] -= press[i] >> 3;
  }
  for (int32_t i = 0; i < MOST; i++) if (r_[i]) for (int32_t j = i + 1; j < MOST; j++) if (r_[j]) {
    const int32_t dx = (x_[j] - x_[i]) >> 4, dy = (y_[j] - y_[i]) >> 4, R = r_[i] + r_[j];  // 64ths of an LED
    if (dx >= R || dx <= -R || dy >= R || dy <= -R) continue;
    const int32_t dd = dx * dx + dy * dy;
    if (dd >= R * R) continue;
    const int32_t d = imax(1, root(dd, 2048)), nx = (dx * 256) / d, ny = (dy * 256) / d, o = R - d;
    const int32_t f = push(o, ((vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny) >> 8, K, D), mi = (r_[i] * r_[i]) >> 6, mj = (r_[j] * r_[j]) >> 6;
    const int32_t w = (mj * 512) / (mi + mj + 1), fi = (f * w) >> 8, fj = (f * (512 - w)) >> 8;  // the lighter one goes farther
    vx[i] -= (fi * nx) >> 8, vy[i] -= (fi * ny) >> 8, vx[j] += (fj * nx) >> 8, vy[j] += (fj * ny) >> 8, press[i] += o >> 1, press[j] += o >> 1;
  }
  for (int32_t i = 0; i < MOST; i++) if (r_[i]) {
    const int32_t air = drag + (imax(0, wide - r_[i]) >> 4), px = x_[i] >> 4, py = y_[i] >> 4, L = r_[i] - px, E = r_[i] + px - W_ * 64, T = r_[i] - py, F = r_[i] + py - H_ * 64;
    if (L > 0) vx[i] += push(L, vx[i] * 2, wall, D), press[i] += L >> 1;
    if (E > 0) vx[i] -= push(E, -vx[i] * 2, wall, D), press[i] += E >> 1;
    if (T <= 0) in_[i] = 1;  // the ceiling lets a ball in once
    else if (in_[i]) vy[i] += push(T, vy[i] * 2, wall, D), press[i] += T >> 1;
    if (F > 0) vy[i] -= push(F, -vy[i] * 2, wall, D), press[i] += F >> 1;
    vx[i] += (gx + ((((y_[i] - 65536) >> 10) * spin) >> 14) + odd) >> 4, vy[i] += (gy - ((((x_[i] - 32768) >> 10) * spin) >> 13) + odd) >> 4;
    vx[i] = clip(vx[i] - ((vx[i] * air + 512) >> 10), -4000, 4000), vy[i] = clip(vy[i] - ((vy[i] * air + 512) >> 10), -4000, 4000), x_[i] += vx[i], y_[i] += vy[i];
  }
}
static void kick() {
  const int32_t lift = ((wideOf() * 300) >> 8) - 100, side = (k_[0] * 1100) >> 8;
  for (int32_t i = 0; i < MOST; i++) {
    const uint32_t h = hash();
    vy[i] -= ((lift + (int32_t)(h & 255u)) * SIN[turn + 256]) >> 14, vx[i] += (int32_t)((h >> 12) & 1023u) - 512 - side;
  }
}
static void paint() {
  const int32_t t = imin(511, k_[3] * 2), f = t & 255;
  const Set &A = SETS[t >> 8], &B = SETS[(t >> 8) + 1];
  for (int32_t c = 0; c < HUES; c++) {
    uint32_t p[3];
    for (int32_t i = 0; i < 3; i++) p[i] = blend(A.ball[c][i], B.ball[c][i], f);
    for (int32_t i = 0; i < 64; i++) ramp[c * 64 + i] = i < 28 ? blend(p[0], p[1], (i * 256) / 28) : blend(p[1], p[2], ((i - 28) * 256) / 36);
  }
  const uint32_t a = blend(A.ground[0], B.ground[0], f), b = blend(A.ground[1], B.ground[1], f);
  for (int32_t y = 0; y < H_; y++) ground[y] = blend(a, b, y * 2);
}

void setup() {
  for (int32_t i = 0; i < 512; i++) {  // Q14, Bhaskara's rational sine
    const int32_t v = i * (512 - i), q = imin(16384, (int32_t)(((int64_t)v * 65536) / (327680 - v)));
    SIN[i] = (int16_t)q, SIN[i + 512] = (int16_t)-q;
  }
  for (int32_t i = 0; i < MOST; i++) x_[i] = y_[i] = vx[i] = vy[i] = r_[i] = in_[i] = press[i] = 0;
  first = true, acc = 0, turn = 0, over = 0, side = 1, left = 0, rest = 0, tone = -1, seed = 0, count_ = 0;
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&leanK, &ballsK, &squashK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 8.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // they hang all the way up the panel and beyond, and drop
    first = false, seed = esp_random(), left = TURN, rest = 100;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    const int32_t n = COUNT[(k_[1] - 128) >> 8], wide = wideOf();
    for (int32_t i = 0; i < n; i++) r_[i] = (wide * FIT[i & 7]) >> 8, x_[i] = (12 + (int32_t)(hash() % 40u)) << 10, y_[i] = (114 - (i * (200 - n * 4)) / n) * 1024;
  }
  if (input.btnPressed[0] && !rest) kick(), rest = 144, left = imax(left, 180);  // they have to come down before they can jump again, or before the panel turns over
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (tone != k_[3]) tone = k_[3], paint();
  for (int32_t i = 0; i < MOST; i++) if (r_[i]) wr[i] = r_[i] + imin(150, press[i] >> 2), inv[i] = 1048576 / wr[i], rim[i] = 524288 / wr[i], seam[i] = 136533 / wr[i];  // a ball that is squeezed swells
  for (int32_t y = 0; y < H_; y++) {
    const int32_t cy = y * 64 + 32;
    for (int32_t q = 0; q < W_; q++) deep[q] = 0, next_[q] = 0, who[q] = -1, shade[q] = 0;
    for (int32_t i = 0; i < MOST; i++) if (r_[i]) {
      const int32_t r = wr[i] + 32, cx = x_[i] >> 4, dy = cy - (y_[i] >> 4);
      if (dy < r && dy > -r) {
        const int32_t b = ((dy * inv[i]) >> 14) + 28;
        high[i] = b * b;  // how far below its bright spot this row is, squared
        const int32_t e = r * r - dy * dy, h = root(e, 1024), z = imin(W_ - 1, (cx + h) >> 6);
        for (int32_t q = imax(0, (cx - h) >> 6); q <= z; q++) {
          const int32_t dx = q * 64 + 32 - cx, p = (e - dx * dx) >> 6;
          if (p > deep[q]) next_[q] = deep[q], deep[q] = p, who[q] = i;
          else if (p > next_[q]) next_[q] = p;
        }
      }
    }
    int32_t from = W_, to = -1;  // the LEDs the ground can be seen at
    for (int32_t q = 0; q < W_; q++) { edge[q] = who[q] < 0 ? 0 : (deep[q] * rim[who[q]]) >> 14; if (edge[q] < 64) from = imin(from, q), to = q; }
    if (to >= 0) for (int32_t i = 0; i < MOST; i++) if (r_[i]) {
      const int32_t g = wr[i] + 232, sx = (x_[i] >> 4) + 210, sy = cy - (y_[i] >> 4) - 330;
      if (sy >= g || sy <= -g) continue;
      const int32_t e = g * g - sy * sy, z = imin(to, (sx + g) >> 6);
      for (int32_t q = imax(from, (sx - g) >> 6); q <= z; q++) { const int32_t dx = q * 64 + 32 - sx, p = (e - dx * dx) >> 11; if (p > shade[q]) shade[q] = p; }
    }
    for (int32_t q = 0; q < W_; q++) {
      const int32_t i = who[q], n = edge[q];
      uint32_t v = 0;
      if (n < 64) v = shade[q] ? blend(ground[y], DARK, (imin(256, shade[q]) * 150) >> 8) : ground[y];
      if (i >= 0) {
        const int32_t a = (((q * 64 + 32 - (x_[i] >> 4)) * inv[i]) >> 14) + 22, d = a * a + high[i];  // from the bright spot up and to the left, 64ths of the ball
        int32_t t = (d * 7) >> 8;
        if (n < 200 && t > 120) t -= ((200 - n) * (t - 120)) >> 8;  // some light comes round the far side
        uint32_t c = ramp[(i % HUES) * 64 + (clip(t, 0, 255) >> 2)];
        if (d < 104) c = blend(c, 0xffffff, (26 - (d >> 2)) * 7);
        const int32_t gap = deep[q] - next_[q];
        if (next_[q] && gap < wr[i] * 3) c = blend(c, DARK, 100 - ((gap * seam[i]) >> 12));  // and it is dark where two are pressed together
        v = n < 64 ? blend(v, c, n * 4) : c;
      }
      PFCanvas::setPixel(q, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
    }
  }
  PFCanvas::present();
}
}  // namespace HaveABall
