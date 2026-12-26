// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Twofold
// Author:  patternflow-lab
// Lineage: Clifford Pickover's map of sines, the one that draws the Clifford attractor, gone through only once to three times so that it folds a sheet instead of breaking it into dust. Pattern round 725
// Twin:    incoming/pattern-study/patterns/twofold.js (the JavaScript is the source of truth)
//
// The device's copy of Twofold, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. COST_NOTE

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Twofold {
const char* NAME = "Twofold";
const char* const KNOB_LABELS[4] = {"Folds", "Width", "Curl", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 33333;  // microseconds, 30 ticks a second
constexpr uint32_t COLS = 64, ROWS = 64, STEP = 67108864;  // points of light laid on the sheet in a tick, and how far apart its rows are, in a sheet of 4294967296; about fifteen ticks of them are seen at once
constexpr uint32_t DYE[5] = {4, 0x10003, 0x20002, 0x30001, 0x40000};  // a row's share of the two dyes, in quarters: one goes in the low half of a number and the other in the high half
constexpr uint32_t FRONT[5][5] = {  // what light on one end of the sheet looks like going up, for five places of the last knob
  {0x000000, 0x4a2c04, 0xb06c10, 0xf0ac38, 0xffe8a8}, // gold
  {0x000000, 0x1c4410, 0x489828, 0x90dc58, 0xe0ffb0}, // leaf
  {0x000000, 0x0c5a44, 0x14a878, 0x50e4a8, 0xd4ffe4}, // sea
  {0x000000, 0x0c2c64, 0x1c60c8, 0x54a4fc, 0xc8e8ff}, // azure
  {0x000000, 0x5c1418, 0xc83c34, 0xfc7c60, 0xffd4bc}, // coral
};
constexpr uint32_t BACK[5][5] = {  // and on the other end
  {0x000000, 0x58102c, 0xbc2858, 0xf86488, 0xffc8cc}, // rose
  {0x000000, 0x10205c, 0x2450c0, 0x4c94f8, 0xc0e4ff}, // blue
  {0x000000, 0x2a1060, 0x6028c0, 0x9c68f4, 0xe0ccff}, // violet
  {0x000000, 0x480c54, 0x9c24a4, 0xe060dc, 0xffc8f8}, // magenta
  {0x000000, 0x24146c, 0x5034d0, 0x8878fc, 0xd8d0ff}, // indigo
};
constexpr int32_t FLOW[8] = {9940, -7280, 6060, -8520, 7060, 5320, 4560, 5960};  // how fast the sheet slides through each of its four sines, and how fast their pitch and their depth come and go, 16777216ths of a turn in a tick

float foldsK = 0.0f, widthK = 2.0f, curlK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[5121], LEVEL[1024];
static uint32_t one[1024], two[1024];
static uint32_t *light = nullptr, *soft = nullptr;  // the light on each LED and what is seen of it, with a dark row above and below
static uint32_t way[8], u_ = 0, v_ = 0;
static int32_t k_[4], want[4], acc = 0, viewX = 0, viewY = 0, room = 0, push = 0, swing = 0, hue = -1000;
static bool first = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 512; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}

// The colours of 1024 amounts of light, t 256ths of the way from A to B.
static void ramp(uint32_t* C, const uint32_t* A, const uint32_t* B, int32_t t) {
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t l = LEVEL[i], n = l >> 8, f = l & 255;
    uint32_t c = 0;
    int32_t top = 0;
    for (int32_t b = 16; b >= 0; b -= 8) {
      const int32_t v = mix(mix((A[n] >> b) & 255, (A[n + 1] >> b) & 255, f), mix((B[n] >> b) & 255, (B[n + 1] >> b) & 255, f), t);
      c = (c << 8) | (uint32_t)v, top = imax(top, v);
    }
    C[i] = top > 14 ? c : 0;  // under what the panel shows
  }
}

// The sheet's shape for one tick: pitch and depth of the sines, where it is in them, how far the second and third fold have gone, and half its width.
struct Shape { int32_t p, q, c, d, a, b, e, f, second, third, wide; };
static inline int32_t at(int32_t i) { return SIN[way[i] >> 20]; }
static void shape(Shape& g) {
  const int32_t curl = k_[2] < 0 ? 120 : 250;
  g.p = 1170 + ((k_[2] * curl + ((at(4) * 78) >> 4)) >> 8), g.q = 1100 + ((k_[2] * curl + ((at(5) * 78) >> 4)) >> 8);  // 4096ths of a turn to one across the sheet
  g.c = 2662 + ((at(6) * 490) >> 12), g.d = 2662 + ((at(7) * 490) >> 12);
  g.a = (int32_t)(way[0] >> 8), g.b = (int32_t)(way[1] >> 8), g.e = (int32_t)(way[2] >> 8), g.f = (int32_t)(way[3] >> 8);
  g.second = clip(k_[0] + 256, 0, 256), g.third = clip(k_[0], 0, 256);
  g.wide = k_[1] < 512 ? mix(1800, 5200, k_[1] - 256) : mix(5200, 8200, k_[1] - 512);  // half its width, 4096ths
}

// Folds the sheet over once more, m 256ths of the way. A grain at x, y goes to where the two sines of each way take it.
static inline void fold(const Shape& g, int32_t m, int32_t& x, int32_t& y) {
  const int32_t X = SIN[((y * g.p + g.a) >> 12) & 4095] + ((g.c * SIN[(((x * g.p + g.b) >> 12) & 4095) + 1024]) >> 12), Y = SIN[((x * g.q + g.e) >> 12) & 4095] + ((g.d * SIN[(((y * g.q + g.f) >> 12) & 4095) + 1024]) >> 12);
  if (m == 256) x = X, y = Y;
  else x += ((X - x) * m) >> 8, y += ((Y - y) * m) >> 8;
}

// The flat sheet and its first fold. Every sine in that fold runs along the sheet or across it, so the grains lie in rows and columns and share them: two adds are left for each.
struct Line { int32_t x, y; };
static void across(const Shape& g, uint32_t at, Line& l) {
  const int32_t x = (((int32_t)at >> 16) * g.wide) >> 15;
  l.x = (g.c * SIN[(((x * g.p + g.b) >> 12) & 4095) + 1024]) >> 12, l.y = SIN[((x * g.q + g.e) >> 12) & 4095];
}
static void down(const Shape& g, uint32_t at, Line& l) {
  const int32_t y = (((int32_t)at >> 16) * 6144) >> 15;
  l.x = SIN[((y * g.p + g.a) >> 12) & 4095], l.y = (g.d * SIN[(((y * g.q + g.f) >> 12) & 4095) + 1024]) >> 12;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 2; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  push -= push >> 4, swing += (push - swing) >> 2;  // a tap
  const int32_t fast = 250 + swing + (imax(0, 2200 - room) >> 2);  // drawn in to a line it hurries on, so it is a sheet nearly always
  for (int32_t i = 0; i < 8; i++) way[i] += (uint32_t)(FLOW[i] * fast);
  int32_t lit = 0;
  for (int32_t i = W_; i < W_ * (H_ + 1); i++) {  // what is left of the light fades, and seeps a little into the LEDs beside it
    uint32_t v = light[i];
    v = v - ((v >> 3) & 0x1fff1fffu) - ((v >> 4) & 0x0fff0fffu) + (((light[i - W_] + light[i + W_]) >> 5) & 0x07ff07ffu) + (((light[i - 1] + light[i + 1]) >> 6) & 0x03ff03ffu);
    if (v & 0xc000c000u) v = (v & 0xc0000000u ? 0x3fff0000u : v & 0x3fff0000u) | (v & 0xc000u ? 0x3fffu : v & 0x3fffu);
    light[i] = v;
    const uint32_t w = soft[i];  // what is seen comes after it slowly, or the sheet shimmers with every tick's new rows
    if (((v | w) & 0xfffcfffcu) == 0) continue;
    v = w - ((w >> 2) & 0x3fff3fffu) + ((v >> 2) & 0x3fff3fffu);
    soft[i] = v;
    if ((v >> 16) + (v & 65535u) > 600u) lit++;
  }
  room += (lit - room) >> 3;
  Shape g;
  shape(g);
  const int32_t ox = viewX >> 6, oy = viewY >> 6, second = g.second, third = g.third;
  int32_t mx = 0, my = 0;
  u_ = (u_ + 50658983u) & (STEP - 1), v_ = (v_ + 38241335u) & (STEP - 1);  // the rows and columns move on by a part of the way to the next, so the ticks fill in between each other
  Line C[COLS], R;
  for (uint32_t i = 0; i < COLS; i++) across(g, u_ + i * STEP, C[i]);
  for (uint32_t j = 0; j < ROWS; j++) {
    const uint32_t at = v_ + j * STEP, n = DYE[clip((((int32_t)at >> 1) + (int32_t)((j * 5 & 7) << 25) + 402653184) >> 28, 0, 4)];  // the dyes run into each other over the middle half of the sheet
    down(g, at, R);
    for (uint32_t i = 0; i < COLS; i++) {
      int32_t x = C[i].x + R.x, y = C[i].y + R.y;
      if (second) fold(g, second, x, y);
      if (third) fold(g, third, x, y);
      mx += x, my += y;
      const int32_t a = 256 + (((x - ox) * 184) >> 12), b = 256 + (((y - oy) * 176) >> 12);  // 8ths of an LED across, quarters down
      if ((uint32_t)a >= 504u || (uint32_t)b >= 508u) continue;
      const uint32_t f = a & 7, m = (b & 3) * n, k = f * m, l = f * 4 * n - k;
      uint32_t* to = light + W_ + (b >> 2) * W_ + (a >> 3);
      to[0] += 8 * (4 * n - m) - l, to[1] += l, to[W_] += 8 * m - k, to[W_ + 1] += k;
    }
  }
  viewX += ((((mx >> 12) * 179) >> 2) - viewX) >> 5, viewY += ((((my >> 12) * 179) >> 2) - viewY) >> 5;  // the panel follows most of the way, slowly
}

void setup() {
  if (!light) light = (uint32_t*)PFMem::alloc(2 * W_ * (H_ + 2) * sizeof(uint32_t));
  if (!light) return;
  soft = light + W_ * (H_ + 2);
  for (int32_t i = 0; i <= 2048; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (2048 - i), q = (int32_t)(((int64_t)v * 65536) / (20971520 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 2048] = (int16_t)-q;
    if (i <= 1024) SIN[i + 4096] = (int16_t)q;
  }
  for (int32_t i = 0; i < 1024; i++) {  // how bright so much light on an LED looks, 1023rds: quick at first, so one layer of the sheet is seen, and slow to reach the top
    const int32_t r = (i * 1024) / (i + 72);
    LEVEL[i] = (int16_t)imin(1023, (root(r * 1023) * 115 + r * 144) >> 8);
  }
  memset(light, 0, 2 * W_ * (H_ + 2) * sizeof(uint32_t));
  first = true, acc = 0, viewX = viewY = 0, room = 0, push = 0, swing = 0, hue = -1000, u_ = v_ = 0;
}

static void begin() {
  const uint32_t seed = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  int32_t best = -1;
  uint32_t pick = 0;
  for (uint32_t n = 0; n < 12; n++) {  // it starts lying open: the first of twelve ways that covers enough of the panel, or the one that covers most
    for (uint32_t i = 0; i < 8; i++) way[i] = hash(seed + n * 8 + i);
    Shape g;
    shape(g);
    uint32_t seen[32] = {0};
    int32_t mx = 0, my = 0, sum = 0;
    for (uint32_t i = 0; i < 512; i++) {
      Line c, r;
      across(g, i * 3242174889u, c), down(g, i * 2447445414u, r);
      int32_t x = c.x + r.x, y = c.y + r.y;
      if (g.second) fold(g, g.second, x, y);
      if (g.third) fold(g, g.third, x, y);
      seen[((y + 8192) >> 9) & 31] |= 1u << (((x + 8192) >> 9) & 31), mx += x, my += y;
    }
    for (int32_t i = 0; i < 32; i++) for (uint32_t b = seen[i]; b; b &= b - 1) sum++;
    if (sum > best) best = sum, pick = n, viewX = ((mx >> 9) * 179) >> 2, viewY = ((my >> 9) * 179) >> 2;
    if (sum > 215) break;
  }
  for (uint32_t i = 0; i < 8; i++) way[i] = hash(seed + pick * 8 + i);
  room = 2600;
  for (int32_t i = 0; i < 48; i++) step();
}

void update(float dt, const InputFrame& input) {
  if (!light) return;
  static float* const knob[4] = {&foldsK, &widthK, &curlK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 768 : 256);
  }
  if (first) first = false, begin();
  if (input.btnPressed[0]) push = 6000;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  if (!light) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t t = imin(1023, (k_[3] + 256) * 2), c = t >> 8;
    ramp(one, FRONT[c], FRONT[c + 1], t & 255), ramp(two, BACK[c], BACK[c + 1], t & 255);
  }
  const int32_t gain = clip(((room * 32) >> 10) + 36, 66, 136);  // the same light spread over more LEDs is let through brighter
  const uint32_t* from = soft + W_;
  for (int32_t v = 0; v < H_; v++) for (int32_t u = 0; u < W_; u++) {
    const uint32_t l = *from++;
    if (!(l & 0xff80ff80u)) continue;  // too little on either end to see
    const uint32_t p = one[imin(1023, (imax(0, (int32_t)(l & 65535u) - 130) * gain) >> 12)], q = two[imin(1023, (imax(0, (int32_t)(l >> 16) - 130) * gain) >> 12)];
    uint32_t c = p + q;
    const uint32_t up = (c ^ p ^ q) & 0x01010100u;  // a colour that has run over stays full
    if (up) c = (c - up) | (up - (up >> 8));
    if (c) PFCanvas::setPixel(u, v, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
  }
  PFCanvas::present();
}
}  // namespace Twofold
