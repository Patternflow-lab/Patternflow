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

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16666;  // microseconds, 60 ticks a second
constexpr int32_t GRAINS = 4096;  // points of light laid on the sheet in a tick; about twenty ticks of them are seen at once
constexpr uint32_t FRONT[5][5] = {  // what light on one face looks like going up, for five places of the last knob
  {0x000000, 0x3a2408, 0x8c5c18, 0xdca43c, 0xffe6a0}, // gold
  {0x000000, 0x122c10, 0x34702c, 0x78bc58, 0xdaf2a8}, // leaf
  {0x000000, 0x0a3c30, 0x188468, 0x48d0a0, 0xccfadc}, // sea
  {0x000000, 0x141c4c, 0x3448a4, 0x6c88ec, 0xc4d4ff}, // ultramarine
  {0x000000, 0x3a1024, 0x94284c, 0xe06478, 0xffc0b0}, // rose
};
constexpr uint32_t BACK[5][5] = {
  {0x000000, 0x381414, 0x883830, 0xd4785c, 0xfcc8a4}, // copper
  {0x000000, 0x08302c, 0x146c64, 0x3cb49c, 0xb8f0d4}, // sea
  {0x000000, 0x0e1a48, 0x244298, 0x4c80d8, 0xb8dcfc}, // azure
  {0x000000, 0x221248, 0x54309c, 0x9468dc, 0xd8c0ff}, // violet
  {0x000000, 0x20124c, 0x5030a0, 0x8c68e0, 0xd4c0ff}, // violet
};
constexpr int32_t FLOW[8] = {4970, -3640, 3030, -4260, 3530, 2660, 2280, 2980};  // how fast the sheet slides through each of its four sines, and how fast their pitch and their depth come and go, 16777216ths of a turn in a tick

float foldsK = 0.0f, widthK = 2.0f, curlK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[5121], LEVEL[1024];
static uint32_t one[1024], two[1024];
static uint32_t* light = nullptr;  // the light on each LED, one face in the low half of a number and the other in the high half
static uint32_t way[8], u_ = 0, v_ = 0, r_ = 1;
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
struct Shape { int32_t p, q, c, d, cd, a, b, e, f, m[3], wide; };
static inline int32_t at(int32_t i) { return SIN[way[i] >> 20]; }
static void shape(Shape& g) {
  const int32_t curl = k_[2] < 0 ? 170 : 250;
  g.p = 1010 + ((k_[2] * curl + ((at(4) * 78) >> 4)) >> 8), g.q = 940 + ((k_[2] * curl + ((at(5) * 78) >> 4)) >> 8);  // 4096ths of a turn to one across the sheet
  g.c = 2662 + ((at(6) * 490) >> 12), g.d = 2662 + ((at(7) * 490) >> 12), g.cd = (g.c * g.d) >> 12;
  g.a = (int32_t)(way[0] >> 8), g.b = (int32_t)(way[1] >> 8), g.e = (int32_t)(way[2] >> 8), g.f = (int32_t)(way[3] >> 8);
  g.m[0] = 256, g.m[1] = clip(k_[0] + 256, 0, 256), g.m[2] = clip(k_[0], 0, 256);
  g.wide = k_[1] < 512 ? mix(1150, 4900, k_[1] - 256) : mix(4900, 8200, k_[1] - 512);  // half its width, 4096ths
}

// Takes one grain from its place on the flat sheet to where it has come to; says which face it lies on.
static inline uint32_t fold(const Shape& g, int32_t& x, int32_t& y) {
  uint32_t face = 0;
  for (int32_t j = 0; j < 3; j++) {
    const int32_t m = g.m[j];
    if (!m) break;
    const int32_t a = ((y * g.p + g.a) >> 12) & 4095, b = ((x * g.p + g.b) >> 12) & 4095, e = ((x * g.q + g.e) >> 12) & 4095, f = ((y * g.q + g.f) >> 12) & 4095;
    const int32_t X = SIN[a] + ((g.c * SIN[b + 1024]) >> 12), Y = SIN[e] + ((g.d * SIN[f + 1024]) >> 12);
    if (m == 256) face ^= (uint32_t)(((SIN[b] * SIN[f]) >> 12) * g.cd - SIN[a + 1024] * SIN[e + 1024]) >> 31, x = X, y = Y;
    else {  // part of a fold: the sheet is on its way from where it was
      const int32_t p = (g.p * m) >> 8, q = (g.q * m) >> 8, flat = (256 - m) * 16;
      const int32_t xx = flat - ((g.c * SIN[b]) >> 12) * p / 652, yy = flat - ((g.d * SIN[f]) >> 12) * q / 652, xy = SIN[a + 1024] * p / 652, yx = SIN[e + 1024] * q / 652;
      face ^= (uint32_t)(xx * yy - xy * yx) >> 31, x += ((X - x) * m) >> 8, y += ((Y - y) * m) >> 8;
    }
  }
  return face;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  push -= push >> 5, swing += (push - swing) >> 3;  // a tap
  const int32_t fast = 256 + swing + (imax(0, 1900 - room) >> 3);  // drawn in to a line it hurries on, so it is a sheet nearly always
  for (int32_t i = 0; i < 8; i++) way[i] += (uint32_t)(FLOW[i] * fast);
  int32_t lit = 0;
  for (int32_t i = 0; i < W_ * H_; i++) {
    uint32_t v = light[i];
    if (!v) continue;
    v = v - ((v >> 5) & 0x07ff07ffu) - ((v >> 6) & 0x03ff03ffu);
    if (v & 0x80008000u) v = (v >> 31 ? 0x7fff0000u : v & 0x7fff0000u) | (v & 0x8000u ? 0x7fffu : v & 0x7fffu);
    light[i] = v;
    if ((v >> 16) + (v & 65535u) > 200u) lit++;
  }
  room += (lit - room) >> 4;
  Shape g;
  shape(g);
  const int32_t ox = viewX >> 6, oy = viewY >> 6;
  uint32_t u = u_, v = v_, r = r_;
  int32_t mx = 0, my = 0;
  for (int32_t i = 0; i < GRAINS; i++) {
    u += 3242174889u, v += 2447445414u;  // evenly over the sheet, each a little out of its place
    r ^= r << 13, r ^= r >> 17, r ^= r << 5;
    int32_t x = (((int32_t)(u + (r & 0xffffffu)) >> 16) * g.wide) >> 15, y = (((int32_t)(v + (r >> 8)) >> 16) * 6144) >> 15;
    const uint32_t z = fold(g, x, y) << 4;
    mx += x, my += y;
    const int32_t a = 256 + (((x - ox) * 184) >> 12), b = 256 + (((y - oy) * 176) >> 12);  // 8ths of an LED across, quarters down
    if (a < 0 || b < 0 || a >= 504 || b >= 508) continue;
    const uint32_t f = a & 7, h = b & 3;
    uint32_t* to = light + (b >> 2) * W_ + (a >> 3);
    to[0] += ((8 - f) * (4 - h)) << z, to[1] += (f * (4 - h)) << z, to[W_] += ((8 - f) * h) << z, to[W_ + 1] += (f * h) << z;
  }
  u_ = u, v_ = v, r_ = r;
  viewX += ((((mx >> 12) * 179) >> 2) - viewX) >> 6, viewY += ((((my >> 12) * 179) >> 2) - viewY) >> 6;  // the panel follows most of the way, slowly
}

void setup() {
  if (!light) light = (uint32_t*)PFMem::alloc(W_ * H_ * sizeof(uint32_t));
  if (!light) return;
  for (int32_t i = 0; i <= 2048; i++) {  // Q12, Bhaskara's rational sine, a turn and a quarter so that the cosine reads from the same table
    const int32_t v = i * (2048 - i), q = (int32_t)(((int64_t)v * 65536) / (20971520 - 4 * v));
    SIN[i] = (int16_t)q, SIN[i + 2048] = (int16_t)-q;
    if (i <= 1024) SIN[i + 4096] = (int16_t)q;
  }
  for (int32_t i = 0; i < 1024; i++) {  // how bright so much light on an LED looks, 1023rds: quick at first, so one layer of the sheet is seen, and slow to reach the top
    const int32_t r = (i * 1024) / (i + 150);
    LEVEL[i] = (int16_t)imin(1023, (root(r * 1023) * 205 + r * 66) >> 8);
  }
  memset(light, 0, W_ * H_ * sizeof(uint32_t));
  first = true, acc = 0, viewX = viewY = 0, room = 0, push = 0, swing = 0, hue = -1000, u_ = v_ = 0;
}

static void begin() {
  const uint32_t seed = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  r_ = seed | 1u;
  int32_t best = -1;
  uint32_t pick = 0;
  for (uint32_t n = 0; n < 12; n++) {  // it starts lying open: the first of twelve ways that covers enough of the panel, or the one that covers most
    for (uint32_t i = 0; i < 8; i++) way[i] = hash(seed + n * 8 + i);
    Shape g;
    shape(g);
    uint32_t seen[32] = {0};
    int32_t mx = 0, my = 0, sum = 0;
    for (uint32_t i = 0; i < 512; i++) {
      int32_t x = (((int32_t)(i * 3242174889u) >> 16) * g.wide) >> 15, y = (((int32_t)(i * 2447445414u) >> 16) * 6144) >> 15;
      fold(g, x, y);
      seen[((y + 8192) >> 9) & 31] |= 1u << (((x + 8192) >> 9) & 31), mx += x, my += y;
    }
    for (int32_t i = 0; i < 32; i++) for (uint32_t b = seen[i]; b; b &= b - 1) sum++;
    if (sum > best) best = sum, pick = n, viewX = ((mx >> 9) * 179) >> 2, viewY = ((my >> 9) * 179) >> 2;
    if (sum > 215) break;
  }
  for (uint32_t i = 0; i < 8; i++) way[i] = hash(seed + pick * 8 + i);
  room = 2600;
  for (int32_t i = 0; i < 96; i++) step();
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

static inline uint32_t over(uint32_t a, uint32_t b) { return a + b - ((a * b + 128) >> 8); }  // two lights on one LED, which never pass white

void draw() {
  if (!light) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t t = imin(1023, (k_[3] + 256) * 2), c = t >> 8;
    ramp(one, FRONT[c], FRONT[c + 1], t & 255), ramp(two, BACK[c], BACK[c + 1], t & 255);
  }
  const int32_t gain = clip((room * 46) >> 10, 60, 190);  // the same light spread over more LEDs is let through brighter
  const uint32_t* from = light;
  for (int32_t v = 0; v < H_; v++) for (int32_t u = 0; u < W_; u++) {
    const uint32_t l = *from++;
    if (!l) continue;
    const uint32_t p = one[imin(1023, (imax(0, (int32_t)(l & 65535u) - 40) * gain) >> 12)], q = two[imin(1023, (imax(0, (int32_t)(l >> 16) - 40) * gain) >> 12)];
    const uint32_t c = !q ? p : !p ? q : (over(p >> 16, q >> 16) << 16) | (over((p >> 8) & 255, (q >> 8) & 255) << 8) | over(p & 255, q & 255);
    if (c) PFCanvas::setPixel(u, v, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
  }
  PFCanvas::present();
}
}  // namespace Twofold
