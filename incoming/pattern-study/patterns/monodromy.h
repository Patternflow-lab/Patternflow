// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Monodromy
// Author:  patternflow-lab
// Lineage: original, pattern round 796, sheet 798. Monodromy is the word for a
//          value that comes back changed when you carry it once round a point.
//          From memory
// Twin:    incoming/pattern-study/patterns/monodromy.js (the JavaScript is the source of truth)
//
// The device's copy of Monodromy, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. An LED needs its angle round every point and how far off it is. Three
// points are always there and K3 brings six more. Along a row neither jumps, but
// by a whole turn, so one LED in four is worked out and the rest lie between.
// Then those are counted by how far round they came out, and every LED is painted
// by its place in that count. There is no division in the loop over the points
// and nothing is kept from one frame to the next. How far round and which line
// take two bytes each at one LED in four, and with the tables the statics come
// to 23 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Monodromy {
const char* NAME = "Monodromy";
const char* const KNOB_LABELS[4] = {"Coil", "Lines", "Tear", "Comb"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, ROW = W / 2 + 1;  // every other LED will do, in every other row
constexpr float TOP[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t FAR = 1248, OVER = 1152;  // the furthest an LED is from a point, 8 to an LED, and how far a slope can come out over 1024 right by a point
constexpr int32_t HOME[3][5] = {{22, 36, 18, 28, 1}, {42, 92, 18, 28, 1}, {78, 62, 14, 50, -1}};  // the three points: where each has its middle, how far it goes to the side and up and down, and which way the lines thicken round it
constexpr int32_t PACE[3][2] = {{83, 67}, {59, 73}, {61, 47}};  // how fast, 65536 to a round for each 1024th of a second
constexpr int32_t DRIFT = 210, KICK = 1700, MORE = 1100, EASE = 400, STOP = 1050;  // how fast the lines thicken and break off, 4096 to a turn, what a swing adds, how long it takes to gather and how long to die away
constexpr int32_t SLIP = 90;  // how fast the lines go sideways, 1024 to the next one, in a second
constexpr int32_t SLIT = 4, BORN = 14563;  // a tear begins this many LEDs wide and only grows stronger, or a whole turn inside fewer would come out as loose dots. From BORN on, 65536 to all the way up K3, it counts in full and opens. The lines feel the one times the other, so every step of the knob does as much as the last
constexpr int32_t HELD[3][4] = {{17, 20, 17, 1}, {47, 66, 20, -1}, {18, 106, 18, 1}};  // the tears K3 pulls open: where, how far, and how fast each turns
constexpr int32_t THROW = 8000, OWN = 4000, GATHER = 60, FADE = 300, REST = 350;  // how far a tap throws a point along its way, 65536 to a round, and how far one goes by itself, how long the throw takes to gather, how long to die away, and how soon after a tap the next one counts
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t COUNT[5] = {72, 150, 256, 280, 300};  // how many lines leave a point, at each whole turn of K2, 32 to one
constexpr int32_t MIDDLE = 6800;  // what the sum of the distances comes to in the middle of the panel, more or less. More lines or fewer open out from there
constexpr int32_t COIL = 12, LEAN = 800;  // how far the edge winds round a point, with K1 all the way up. At 16 there would be an edge to every line. And how far off that middle it winds from, or the middle of the panel would stand still
constexpr int32_t EDGE = 48, GLOW = 150;  // how soft the side of a line is, 256 to a line, and how bright the thinnest is, of 255
constexpr int32_t ROWS[2][3] = {{46, 28, 18}, {0, 34, 60}}, LINES[2][3] = {{0, 30, 56}, {80, 25, 17}};  // the comb, to the side and up and down, with K4 at its low end, in the middle and at its high end: how much of a turn from one LED to the next, 4096 to one, and how much of a line, 1024 to one. It turns the long way round and never gets so loose that the edge has a flat place to leap over
constexpr int32_t MOST = 9;  // and how many points there can be
constexpr int32_t INK[6][4] = {{0, 31, 10, 14}, {50, 69, 25, 31}, {110, 111, 71, 66}, {170, 132, 149, 154}, {220, 183, 218, 223}, {255, 247, 254, 254}};  // where each colour stands from dark to light, and the colour

float coilK = 0.0f, linesK = 2.0f, tearK = 0.0f, combK = 0.06f;  // where the Lab opens them

static int16_t turns_[H / 2 + 1][ROW], lines_[H / 2 + 1][ROW];
static uint32_t tone_[256], seed_;
static int32_t share_[FAR + 1], k_[4], on_, way_[6], toss_[3], fly_[3], px_[MOST], py_[MOST], sign_[MOST], many_, part_, turn_, slide_, speed_, push_, wait_, n_, rest_, last_, spin_, count_, coil_, odd_, open_, rx_, ry_, lx_, ly_;
static int16_t angle_[OVER + 1], near_[OVER + 1], far_[FAR + 1], wave_[256];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t arc(int32_t i) { return (i * (524288 + 178 * (1024 - i)) + 524288) >> 20; }  // the angle whose tangent is i / 1024, 4096 to a turn
static int32_t swing(int32_t a) {
  const int32_t i = (a >> 8) & 255;
  return wave_[i] + (((wave_[(i + 1) & 255] - wave_[i]) * (a & 255)) >> 8);
}

static int32_t log2_(uint32_t v) {  // how many times two goes into it, 4096 to one
  const int32_t n = 31 - __builtin_clz(v);
  uint32_t m = n > 15 ? v >> (n - 15) : v << (15 - n);
  int32_t r = n << 12;
  for (int32_t b = 2048; b; b >>= 1) {
    m = (m * m) >> 15;
    if (m >= 65536) m >>= 1, r += b;
  }
  return r;
}

static int32_t comb(const int32_t* z, int32_t low, int32_t high) { return 16 * z[1] + ((z[0] - z[1]) * low + (z[2] - z[1]) * high) / 128; }

static void tune() {  // what the knobs stand for, each read as finely as it moves
  const int32_t at = least(3, k_[1] >> 16), low = most(0, 2048 - (k_[3] >> 4)), high = most(0, (k_[3] >> 4) - 2048);
  coil_ = (COIL * k_[0]) >> 4, odd_ = most(0, k_[1] - 131072) >> 6, open_ = least(1024, (k_[2] << 10) / BORN), count_ = 16 * COUNT[at] + (((COUNT[at + 1] - COUNT[at]) * (k_[1] - 65536 * at)) >> 12);
  rx_ = comb(ROWS[0], low, high), ry_ = comb(ROWS[1], low, high), lx_ = comb(LINES[0], low, high), ly_ = -comb(LINES[1], low, high);  // which way it is combed
}

static void pair(int32_t x, int32_t y, int32_t r, int32_t a) {  // two points as far from x, y as r, 64 to an LED, one turning each way
  const int32_t c = (r * swing(a + 16384)) >> 10, d = (r * swing(a)) >> 10;
  for (int32_t i = 1; i > -2; i -= 2) px_[many_] = x + i * c, py_[many_] = y + i * d, sign_[many_++] = i;
}

static void place(int32_t t) {  // where the points are, 64 to an LED, or what moves slowly would go in steps
  for (int32_t i = 0; i < 3; i++) {
    const int32_t* const h = HOME[i];
    const int32_t go = toss_[i] * t / GATHER;
    toss_[i] -= go, fly_[i] += go - fly_[i] * t / FADE;  // a throw goes along the way the point is on, so it never leaves the panel
    for (int32_t z = 0; z < 2; z++) way_[2 * i + z] = (way_[2 * i + z] + t * (PACE[i][z] + fly_[i])) & 0xffffff;
    px_[i] = 64 * h[0] + ((h[2] * swing(way_[2 * i] >> 8)) >> 4), py_[i] = 64 * h[1] + ((h[3] * swing(way_[2 * i + 1] >> 8)) >> 4), sign_[i] = h[4];
  }
  many_ = 3, spin_ = (spin_ + t) & 65535;
  if (k_[2] > 0) for (const auto& h : HELD) pair(64 * h[0], 64 * h[1], most(64 * SLIT, (h[2] * k_[2]) >> 10), spin_ * h[3]);
}

static int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static void toss(int32_t far) {  // throws the point that has the most way before it, and not the one thrown last
  int32_t best = 0, top = -1;
  for (int32_t i = 0; i < 3; i++) if (i != last_) {
    const int32_t m = mag(swing((way_[2 * i] >> 8) + 16384) * HOME[i][2]) + mag(swing((way_[2 * i + 1] >> 8) + 16384) * HOME[i][3]);
    if (m > top) top = m, best = i;
  }
  last_ = best, toss_[best] = most(toss_[best], 256 * far / FADE - fly_[best]);  // one still on its way is only brought up to speed
}

void setup() {
  for (int32_t i = 0, a = 0; i < 256; i++) {
    while (i > INK[a + 1][0]) a++;
    tone_[i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[i] |= (uint32_t)(INK[a][z] + (INK[a + 1][z] - INK[a][z]) * (i - INK[a][0]) / (INK[a + 1][0] - INK[a][0])) << (8 * z - 8);
  }
  for (int32_t i = 0; i < 256; i++) {  // round once in 256, from -1024 to 1024
    const int32_t b = i & 127, w = (b * (128 - b)) >> 2;
    wave_[i] = (int16_t)(i < 128 ? w : -w);
  }
  for (int32_t i = 0; i <= OVER; i++) {
    const int32_t n = least(i, 1024);
    angle_[i] = (int16_t)arc(n), near_[i] = (int16_t)(((log2_(1048576 + n * n) - 81920) * 904) >> 13);
  }
  share_[0] = 0;
  for (int32_t i = 1; i <= FAR; i++) share_[i] = (1 << 22) / i;
  for (int32_t i = 0; i <= FAR; i++) far_[i] = (int16_t)((log2_(most(i, 24)) * 904) >> 12);  // eight lines leave a point, so 904 for each time it is twice as far, 1024 to a line. Within three LEDs of it they would be finer than an LED, and stop
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t i = 0; i < 3; i++) toss_[i] = fly_[i] = 0;
  on_ = 0;
  seed_ = esp_random(), part_ = 0, speed_ = 0, push_ = 0, wait_ = 1500, n_ = 0, rest_ = 999, last_ = 9, slide_ = 0, spin_ = 0;
  for (int32_t i = 0; i < 6; i++) way_[i] = deal(65536) << 8;
  turn_ = deal(4096) << 10;
  place(0);
  tune();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&coilK, &linesK, &tearK, &combK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(999, rest_ + t), wait_ -= t;
  bool moved = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], 0.0f, TOP[i], TOP[i] / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < 0.0f ? 0.0f : *knob[i] > TOP[i] ? TOP[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || (d > -128 && d < 128) ? to : k_[i] + d * t / (t + GLIDE), moved = true;  // as the knobs stand when it starts
  }
  on_ = 1;
  if (moved) tune();
  if (wait_ <= 0) {
    wait_ = 1400 + deal(2300);
    if (++n_ % 3) {
      const int32_t way = deal(2) ? 1 : -1;
      push_ += way * (KICK + deal(MORE));
    } else toss(OWN);
  }
  if (input.btnPressed[2] && rest_ > REST) rest_ = 0, toss(THROW);
  const int32_t push = push_ * t / EASE;
  push_ -= push, speed_ += push - speed_ * t / STOP;
  turn_ = (turn_ + (DRIFT + speed_) * t) & 4194303, slide_ = (slide_ + SLIP * t) & 2097151;
  place(t);
}

static void wind(int32_t* sum, int32_t* out, int32_t px, int32_t v, int32_t sign) {  // adds to a row of LEDs how far round a point each is, 4096 to a turn, and how far out, 1024 to a line
  const int32_t q = v < 0 ? -v : v, way = (v < 0) == (sign > 0) ? -1 : 1;
  const int32_t a = clip((px - q + 127) >> 7, 0, ROW), b = clip((px + 127) >> 7, a, ROW), c = clip(((px + q) >> 7) + 1, b, ROW);  // to the left more than up or down, and to the right again
  int32_t x = 0;
  for (int32_t z = px >> 3, f = px & 7; x < a; x++, z -= 16) {
    const int32_t n = (q * (share_[z] + (((share_[z + 1] - share_[z]) * f) >> 3))) >> 15;
    sum[x] += way * (2048 - angle_[n]);
    out[x] += sign * (far_[z] + (((far_[z + 1] - far_[z]) * f) >> 3) + near_[n]);
  }
  if (a < c) {
    const int32_t z = q >> 3, f = q & 7, s = share_[z] + (((share_[z + 1] - share_[z]) * f) >> 3), step = 128 * s, full = q ? 1024 : 0, l = far_[z] + (((far_[z + 1] - far_[z]) * f) >> 3);
    int32_t t = (px - 128 * x) * s;
    for (; x < b; x++, t -= step) {
      sum[x] += way * (full + angle_[t >> 15]);
      out[x] += sign * (l + near_[t >> 15]);
    }
    for (t = -t; x < c; x++, t += step) {
      sum[x] += way * (full - angle_[t >> 15]);
      out[x] += sign * (l + near_[t >> 15]);
    }
  }
  for (int32_t p = 128 * x - px, z = p >> 3, f = p & 7; x < ROW; x++, z += 16) {
    const int32_t n = (q * (share_[z] + (((share_[z + 1] - share_[z]) * f) >> 3))) >> 15;
    sum[x] += way * angle_[n];
    out[x] += sign * (far_[z] + (((far_[z + 1] - far_[z]) * f) >> 3) + near_[n]);
  }
}

static void measure(int32_t r) {  // every row of those we need
  const int32_t y = 2 * r, h = y - 64;
  int32_t sum[ROW], out[ROW];
  for (int32_t j = 0; j < ROW; j++) sum[j] = 0, out[j] = -MIDDLE;
  for (int32_t i = 0; i < 3; i++) wind(sum, out, px_[i], 64 * y - py_[i], sign_[i]);
  for (int32_t j = 0, w = -32; j < ROW; j++, w += 2) sum[j] += (turn_ >> 10) + ((w * rx_ + h * ry_) >> 4) + (((out[j] + LEAN) * coil_) >> 14);  // the edge winds round the three points and not round what K3 opens
  for (int32_t i = 3; i < many_; i += 2) {
    int32_t one[ROW] = {0}, off[ROW];
    const bool all = open_ == 1024;  // a tear that counts in full needs no weighing
    if (!all) for (int32_t j = 0; j < ROW; j++) off[j] = 0;
    for (int32_t z = i; z < i + 2; z++) wind(one, all ? out : off, px_[z], 64 * y - py_[z], sign_[z]);
    for (int32_t j = 0; j < ROW; j++) {  // how wide a tear looks from here, half a turn right on it. Squared, so a tear is felt close by and does not shove the edges across the panel
      const int32_t d = ((one[j] + 2048) & 4095) - 2048;
      sum[j] += (((d * mag(d)) >> 11) * open_) >> 10;
    }
    if (!all) for (int32_t j = 0; j < ROW; j++) out[j] += (off[j] * open_) >> 10;
  }
  for (int32_t j = 0, w = -32; j < ROW; j++, w += 2) turns_[r][j] = (int16_t)(sum[j] & 4095), lines_[r][j] = (int16_t)((slide_ >> 10) + (((out[j] + ((w * lx_ + h * ly_) >> 4)) * count_) >> 12));
}

static inline int32_t halfway(int32_t a, int32_t b) { return a + ((((b - a + 2048) & 4095) - 2048) >> 1); }  // a whole turn more or less is the same

void draw() {
  int32_t size[256] = {0}, low[256];
  for (int32_t r = 0; r <= H / 2; r++) measure(r);
  for (int32_t r = 0; r < H / 2; r++) for (int32_t j = 0; j < W / 2; j++) size[((turns_[r][j] + ((lines_[r][j] >> 10) & 1) * odd_) & 4095) >> 4]++;
  for (int32_t i = 0, n = 0; i < 256; i++) low[i] = 16 * n, n += size[i];
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < H; y++) {
    const int32_t r = y >> 1, s = r + (y & 1);
    int32_t turn[ROW], line[ROW], soft[W / 2], t[W], l[W];
    for (int32_t j = 0; j < ROW; j++) turn[j] = halfway(turns_[r][j], turns_[s][j]), line[j] = (lines_[r][j] + lines_[s][j]) >> 1;
    for (int32_t j = 0; j < W / 2; j++) soft[j] = clip((3 * most(mag(line[j + 1] - line[j]), mag(lines_[r + 1][j] - lines_[r][j]))) >> 2, 2 * EDGE, FAR);  // where the lines crowd together their sides are an LED soft, or a gap finer than one would come out as dots
    for (int32_t j = 0; j < W / 2; j++) t[2 * j] = turn[j], l[2 * j] = line[j];  // the ones between lie between
    for (int32_t j = 0; j < W / 2; j++) t[2 * j + 1] = halfway(turn[j], turn[j + 1]), l[2 * j + 1] = (line[j] + line[j + 1]) >> 1;
    for (int32_t x = 0; x < W; x++) t[x] = (t[x] + ((l[x] >> 10) & 1) * odd_) & 4095, l[x] = 4 * mag(2 * (l[x] & 1023) - 1023);
    for (int32_t x = 0; x < W; x++) t[x] = low[t[x] >> 4] + size[t[x] >> 4] * (t[x] & 15);  // a line is as thick as its place among them all, so however the points lie half is lit. Read between two counts, or a wide place would change in steps
    for (int32_t x = 0; x < W; x++) l[x] = ((t[x] * (256 + EDGE)) >> 11) - l[x] - 8 * EDGE;
    for (int32_t x = 0; x < W; x++) {
      const int32_t side = soft[x >> 1], w = least(most(l[x] + 4 * side, 0), 8 * side), glow = GLOW + (((255 - GLOW) * t[x]) >> 15);
      const uint32_t e = tone_[(((w * glow) >> 8) * share_[side]) >> 17];
      PFCanvas::setPixel(x, y, (uint8_t)e, (uint8_t)(e >> 8), (uint8_t)(e >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace Monodromy
