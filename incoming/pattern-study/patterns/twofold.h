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
// Cost. The sheet goes on by one step thirty times a second. A step lays 4096
// grains of light on it, 64 rows of 64. The first fold is worked out once for
// each row and each column, so a grain pays two adds for it. The second fold
// is four look-ups and six multiplies a grain, and a third one, which is there
// only when K1 is past the middle, is as much again and two multiplies more.
// Two multiplies put the grain on the panel and three share it among the four
// LEDs it lies between. Then the light on all 8192 LEDs fades, seeps and is
// followed by what is seen of it, both dyes at once in one number, with shifts
// and adds. A frame takes two multiplies and two look-ups for each lit LED, out
// of ramps made again when the last knob turns. The first frame runs 48 steps.
// No divide in the loop, nothing is a float but the knobs, and nothing is
// allocated after setup(). PFMem gives 65 KB for the light, and the sines and
// the ramps are 21 KB of statics.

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
const char* const KNOB_LABELS[4] = {"Folds", "Width", "Pleats", "Hue"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 33333;  // microseconds, 30 ticks a second
constexpr uint32_t MANY = 96, FEW = 80;  // rows and columns of light laid on the sheet in a tick: a second fold costs more, so it gets fewer; about fifteen ticks of them are seen at once
constexpr uint32_t FRONT[5][5] = {  // what light on one end of the sheet looks like going up, for five places of the last knob
  {0x000000, 0x4a3008, 0xa87018, 0xe8b048, 0xffecb8}, // gold
  {0x000000, 0x24400c, 0x588c28, 0x98cc5c, 0xecfcc0}, // leaf
  {0x000000, 0x0c5440, 0x189c78, 0x58d8a8, 0xe4fce0}, // jade
  {0x000000, 0x184850, 0x3490a0, 0x7cd0d8, 0xe0fcff}, // ice
  {0x000000, 0x4c2c0c, 0xb06c20, 0xecac58, 0xffe8c0}, // amber
};
constexpr uint32_t BACK[5][5] = {  // and on the other end
  {0x000000, 0x0a4c44, 0x128c7c, 0x44c8b0, 0xccf8e8}, // sea
  {0x000000, 0x0a3c54, 0x1c749c, 0x54b4d4, 0xd0f4fc}, // teal
  {0x000000, 0x182870, 0x3858c8, 0x7898f4, 0xe4e4ff}, // periwinkle
  {0x000000, 0x281c58, 0x5840a4, 0x9478d8, 0xe0d4ff}, // violet
  {0x000000, 0x102860, 0x2454b0, 0x5490e4, 0xc4e0ff}, // azure
};
constexpr int32_t FLOW[8] = {9940, -7280, 6060, -8520, 7060, 5320, 4560, 5960};  // how fast the sheet slides through each of its four sines, and how fast their pitch and their depth come and go, 16777216ths of a turn in a tick

float foldsK = 0.0f, widthK = 2.0f, pleatsK = 0.0f, hueK = 0.06f;  // where the Lab opens them

static int16_t SIN[5121], LEVEL[1024];
static uint32_t one[1024], two[1024];
static uint32_t *light = nullptr, *soft = nullptr;  // the light on each LED and what is seen of it, with a dark row above and below
static uint32_t way[8], u_ = 0, v_ = 0, n_ = 0;
static int32_t k_[4], want[4], acc = 0, viewX = 0, viewY = 0, room = 0, zoom = 0, gain = 0, push = 0, swing = 0, hue = -1000;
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

// The sheet's shape for one tick: pitch and depth of the sines, where it is in them, how far the first and second fold have gone, and half its width.
struct Shape { int32_t p, q, c, d, a, b, e, f, first, second, wide; };
static inline int32_t at(int32_t i) { return SIN[way[i] >> 20]; }
static void shape(Shape& g) {
  g.p = 700 + ((at(4) * 60) >> 12), g.q = 640 + ((at(5) * 60) >> 12);  // 4096ths of a turn to one across the sheet
  g.c = 2662 + ((at(6) * 490) >> 12), g.d = 2662 + ((at(7) * 490) >> 12);
  g.a = (int32_t)(way[0] >> 8), g.b = (int32_t)(way[1] >> 8), g.e = (int32_t)(way[2] >> 8), g.f = (int32_t)(way[3] >> 8);
  g.first = k_[0] < 0 ? 256 + (k_[0] >> 1) : 256, g.second = (imax(0, k_[0]) * 5) >> 3;
  g.wide = k_[1] < 512 ? mix(2200, 8200, k_[1] - 256) : mix(8200, 10600, k_[1] - 512);  // half its width, 4096ths
}

// The flat sheet and its first fold. Every sine in that fold runs along the sheet or across it, so the grains lie in rows and columns and share them: two adds are left for each.
struct Line { int32_t x, y; };
static void across(const Shape& g, uint32_t at, Line& l) {
  const int32_t x = (((int32_t)at >> 16) * 9200) >> 15, m = g.first;
  l.x = (((g.c * SIN[(((x * g.p + g.b) >> 12) & 4095) + 1024]) >> 12) * m + x * (256 - m)) >> 8, l.y = (SIN[((x * g.q + g.e) >> 12) & 4095] * m) >> 8;
}
static void down(const Shape& g, uint32_t at, Line& l) {
  const int32_t y = (((int32_t)at >> 16) * g.wide) >> 15, m = g.first;
  l.x = (SIN[((y * g.p + g.a) >> 12) & 4095] * m) >> 8, l.y = (((g.d * SIN[(((y * g.q + g.f) >> 12) & 4095) + 1024]) >> 12) * m + y * (256 - m)) >> 8;
}
// Folds the sheet over once more, m 256ths of the way. A grain at x, y goes to where the two sines of each way take it.
static inline void fold(const Shape& g, int32_t m, int32_t& x, int32_t& y) {
  const int32_t X = SIN[((y * g.p + g.a) >> 12) & 4095] + ((g.c * SIN[(((x * g.p + g.b) >> 12) & 4095) + 1024]) >> 12), Y = SIN[((x * g.q + g.e) >> 12) & 4095] + ((g.d * SIN[(((y * g.q + g.f) >> 12) & 4095) + 1024]) >> 12);
  x += ((X - x) * m) >> 8, y += ((Y - y) * m) >> 8;
}

// Puts one grain on the panel, shared among the four LEDs it lies between.
static inline void lay(int32_t x, int32_t y, uint32_t dye) {
  const int32_t a = 256 + (x >> 12), b = 256 + (y >> 12);  // 8ths of an LED across, quarters down
  if ((uint32_t)a >= 504u || (uint32_t)b >= 508u) return;
  const uint32_t f = a & 7, m = (b & 3) * dye, k = f * m, l = f * 4 * dye - k;
  uint32_t* to = light + W_ + (b >> 2) * W_ + (a >> 3);
  to[0] += 8 * (4 * dye - m) - l, to[1] += l, to[W_] += 8 * m - k, to[W_ + 1] += k;
}

static void step(int32_t hurry) {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 2; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  push -= push >> 4, swing += (push - swing) >> 2;  // a tap
  const int32_t fast = 150 + swing;
  for (int32_t i = 0; i < 8; i++) way[i] += (uint32_t)(FLOW[i] * fast);
  int32_t lit = 0;
  const uint32_t seen = 6000u / (uint32_t)gain + 130u;
  for (int32_t i = W_; i < W_ * (H_ + 1); i++) {  // what is left of the light fades, and seeps a little into the LEDs beside it
    uint32_t v = light[i];
    v = v - ((v >> 3) & 0x1fff1fffu) - ((v >> 4) & 0x0fff0fffu) + (((light[i - W_] + light[i + W_]) >> 5) & 0x07ff07ffu) + (((light[i - 1] + light[i + 1]) >> 6) & 0x03ff03ffu);
    if (v & 0xc000c000u) v = (v & 0xc0000000u ? 0x3fff0000u : v & 0x3fff0000u) | (v & 0xc000u ? 0x3fffu : v & 0x3fffu);
    light[i] = v;
    const uint32_t w = soft[i];  // what is seen comes after it slowly, or the sheet shimmers with every tick's new rows
    if (((v | w) & 0xfffcfffcu) == 0) continue;
    v = w - ((w >> 2) & 0x3fff3fffu) + ((v >> 2) & 0x3fff3fffu);
    soft[i] = v;
    if ((v >> 16) + (v & 65535u) > seen) lit++;
  }
  room += (lit - room) >> 3;
  Shape g;
  shape(g);
  const int32_t ox = viewX >> 6, oy = viewY >> 6, second = g.second;
  const uint32_t n = second ? FEW : MANY, gap = second ? 53687091u : 44739242u;
  const int32_t thick = ((((g.wide + 1600) * 27) >> 10) * (second ? 368 - ((second * 5) >> 2) : 256)) >> 8;  // what a grain weighs: less on a narrow sheet, where they lie closer, more when there are few, and less as the second fold heaps them up
  zoom = clip(zoom + (((k_[1] < 512 ? mix(3000, 5400, k_[1] - 256) : mix(5400, 5800, k_[1] - 512)) - room) >> hurry), 12000, 20000 + g.second * 20);  // the eye goes nearer or further back, slowly, so that about a third of the panel is dark
  const int32_t z = zoom >> 6, sx = (184 * z) >> 8, sy = (176 * z) >> 8;
  gain = (z * z * 12) >> 13;  // and the sheet is as bright from near as from far
  n_ = (n_ + 3) & 7, u_ = (u_ + (second ? 40528385u : 33772655u)) % gap, v_ = (v_ + (second ? 30590904u : 25494223u)) % gap;  // the rows and columns move on by a part of the way to the next, so the ticks fill in between each other
  int32_t mx = 0, my = 0;
  Line C[MANY], R;
  for (uint32_t i = 0; i < n; i++) {
    across(g, u_ + i * gap, C[i]);
    mx += C[i].x, my += C[i].y;
    if (!second) C[i].x *= sx, C[i].y *= sy;
  }
  for (uint32_t j = 0; j < n; j++) {
    const uint32_t at = v_ + j * gap, t = (uint32_t)(((int32_t)at >> 24) + 128), u = 255 - t, d = ((j * 5 + n_) & 7) << 17;
    const int32_t w = abs((int32_t)((uint32_t)(((int32_t)at >> 16) * g.wide) << 6) >> 24), dip = 24 + ((imax(0, 80 - w) * 7) >> 2), pleat = k_[2] < 0 ? mix(dip, 72, -k_[2]) : mix(dip, 6 + imax(0, 36 - w) * 11, k_[2]);  // pleats run along the sheet, eight of them at its middle width
    const uint32_t full = (pleat * thick) >> 8;
    const uint32_t dye = ((t * t * full + d) >> 20) | ((u * u * full + d) >> 20) << 16;  // the dye of one end in the low half of a number, of the other in the high half, each thinning out toward the other end
    down(g, at, R);
    mx += R.x, my += R.y;
    const int32_t bx = (R.x - ox) * sx, by = (R.y - oy) * sy;
    if (second) {
      for (uint32_t i = 0; i < n; i++) {
        int32_t x = C[i].x + R.x, y = C[i].y + R.y;
        fold(g, second, x, y);
        lay((x - ox) * sx, (y - oy) * sy, dye);
      }
    } else {
      for (uint32_t i = 0; i < n; i++) lay(C[i].x + bx, C[i].y + by, dye);
    }
  }
  mx /= (int32_t)n, my /= (int32_t)n;
  viewX += (((mx * 230) >> 2) - viewX) >> 5, viewY += (((my * 230) >> 2) - viewY) >> 5;  // the panel follows most of the way, slowly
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
    const int32_t r = (i * 1024) / (i + 100);
    LEVEL[i] = (int16_t)imin(1023, (root(r * 1023) * 115 + r * 144) >> 8);
  }
  memset(light, 0, 2 * W_ * (H_ + 2) * sizeof(uint32_t));
  first = true, acc = 0, viewX = viewY = 0, room = 0, zoom = 0, gain = 0, push = 0, swing = 0, hue = -1000, u_ = v_ = n_ = 0;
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
      seen[((y + 8192) >> 9) & 31] |= 1u << (((x + 8192) >> 9) & 31), mx += x, my += y;
    }
    for (int32_t i = 0; i < 32; i++) for (uint32_t b = seen[i]; b; b &= b - 1) sum++;
    if (sum > best) best = sum, pick = n, viewX = ((mx >> 9) * 230) >> 2, viewY = ((my >> 9) * 230) >> 2;
    if (sum > 215) break;
  }
  for (uint32_t i = 0; i < 8; i++) way[i] = hash(seed + pick * 8 + i);
  room = 5000, zoom = 16000, gain = 100;
  for (int32_t i = 0; i < 48; i++) {  // the light has to come up before it is judged
    step(i < 40 ? 2 : 5);
    if (i < 20) room = 5000;
  }
}

void update(float dt, const InputFrame& input) {
  if (!light) return;
  static float* const knob[4] = {&foldsK, &widthK, &pleatsK, &hueK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {1.0f, 3.0f}, {-1.0f, 1.0f}, {-1.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), i == 1 ? 256 : -256, i == 1 ? 768 : 256);
  }
  if (first) first = false, begin();
  if (input.btnPressed[0]) push = 6000;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step(5);
}

void draw() {
  if (!light) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (hue != k_[3]) {
    hue = k_[3];
    const int32_t t = imin(1023, (k_[3] + 256) * 2), c = t >> 8;
    ramp(one, FRONT[c], FRONT[c + 1], t & 255), ramp(two, BACK[c], BACK[c + 1], t & 255);
  }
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
