// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Light on Its Feet
// Author:  patternflow-lab
// Lineage: original, pattern round 738. One rule came first, as in a playground game: what you land on goes down and something else comes up. The blocks are walked column by column from the near edge to the far one, and each face asks the lamp whether anything stands between them, LED by LED only where a shadow's edge crosses it
// Twin:    incoming/pattern-study/patterns/light-on-its-feet.js (the JavaScript is the source of truth)
//
// The device's copy of Light on Its Feet, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 11 ms a frame where it opens, and 15 at worst, with View all the
// way down and Relief a little up from flat. Which block an LED is on costs next
// to nothing, since a column of the panel is one walk over the field. The dear
// part is the walk from there to the lamp. A shadow is never narrower than the
// block that throws it, so four corners settle most faces whole, once a frame,
// and only a face with an edge across it is walked.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated, in setup() or after it. Only the tables need 64 bits.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LightOnItsFeet {
const char* NAME = "Light on Its Feet";
const char* const KNOB_LABELS[4] = {"View", "Leap", "Relief", "Night"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = 16, CELLS = N_ * N_, TICK = 8333, S_ = 21, MID = 8192, Y0_ = 72 * 256;  // a tick is in microseconds, 120 a second; LEDs to a block; the middle of the field in 1024ths of a block; and where that is on the panel, 256ths of an LED
constexpr int32_t CA = 13522, SA = 9251, IX = 116068, IY = 79407, REST = 348;  // which way the field is turned, Q14; how far the eye goes between two sides, Q16; and how high the lamp sits on a block
constexpr int32_t EACH = 10;
constexpr uint32_t SETS[EACH * 4] = {  // the dark on the top and on the two sides of a block, five steps of lamplight from the faintest, the lamp and its halo
  0x123c78, 0x081c48, 0x030a1e, 0x4c1060, 0xa01c40, 0xf05020, 0xff9c3c, 0xfff0c4, 0xfffff0, 0xff6a30,
  0x0a4a48, 0x042a2c, 0x011012, 0x3c1458, 0x98186c, 0xf03078, 0xff80a0, 0xffe8e8, 0xfff8f8, 0xff5090,
  0x60143a, 0x360624, 0x14020e, 0x501068, 0x283cb0, 0x1c98f0, 0x78dcf8, 0xf0ffff, 0xffffff, 0x40a8ff,
  0x3a1a74, 0x1c0a48, 0x0c0420, 0x143060, 0x087858, 0x48b830, 0xc0e850, 0xf8ffd0, 0xfcfff0, 0x88e040,
};
constexpr int32_t PART[9] = {0, 256, 128, 85, 64, 51, 42, 36, 32};
constexpr int32_t STOPS[6] = {0, 16, 48, 100, 164, 255};  // where those steps are on the way from dark to light

float viewK = 0.0f, leapK = 2.0f, reliefK = 0.0f, nightK = 0.06f;  // where the Lab opens them

static uint32_t seed = 0, count_ = 0, ramp[3][256], hue[EACH];  // what the light does to a top and to the two sides
static uint16_t NEAR_[1024], FAR_[2048], CORE_[1296], away[CELLS];  // the light by the square of how far off the lamp is, near it and further away; the lamp itself by the square of how far across the panel; and how far a block is from the one in the middle, 256ths
static uint8_t HALO_[1296];
static int32_t k_[4], want[4], h_[CELLS], v_[CELLS], t_[CELLS], g_[CELLS];
static int32_t high[CELLS], glow[CELLS], dull[CELLS];  // the blocks as they stand in this frame, what is left of the glow, and how well each takes the light
static int32_t acc = 0, tone = -1, x0_ = 8, y0_ = 8, x1_ = 8, y1_ = 8, z0_ = 0, top_ = 0, up_ = 0, down_ = 0, at_ = 0, wait_ = 20, hops = 0, left_ = 3, rest = 0, ring = -1, rx_ = 0, ry_ = 0, lx = 0, ly = 0, lz = 0;
static int32_t peak = 0, hx = 0, hy = 0;  // the highest of them, and the one that was in the way
static int32_t tops[CELLS], wests[CELLS], souths[CELLS];  // whether the whole of a face sees the lamp or none of it does, and which block that was asked for
static int32_t lit[H_];  // how much of the lamp each LED of a face gets, in 256ths of a step, and nothing in the shade
static bool first = true, air = false, big_ = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  const uint32_t u = (uint32_t)t, w = 256 - u;  // red and blue at once, then green
  return ((((a & 0xff00ff) * w + (b & 0xff00ff) * u) >> 8) & 0xff00ff) | ((((a & 0xff00) * w + (b & 0xff00) * u) >> 8) & 0xff00);
}
static inline uint32_t hash(uint32_t n) {
  uint32_t h = (n * 374761393u) ^ 0x5bd1e995u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return h ^ (h >> 16);
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t sine(int32_t i) { const int32_t v = i * (2048 - i); return (int32_t)(((int64_t)v * 65536) / (5242880 - v)); }  // Bhaskara's, Q14, half a turn in 2048
static inline int32_t cell(int32_t x, int32_t y) { return ((y & (N_ - 1)) * N_) | (x & (N_ - 1)); }
static inline uint32_t rnd() { return hash(seed + count_++); }
static inline int32_t relief() { return 256 + ((k_[2] * (k_[2] < 0 ? 256 : 270)) >> 8); }
static inline int32_t tall(int32_t x, int32_t y) { return ((h_[cell(x, y)] >> 6) * relief()) >> 8; }  // 1024ths of a block
static inline int32_t glide(int32_t d) { const int32_t e = d >> 4; return e ? e : (d > 0 ? 1 : 0); }
static inline int32_t pitch() { return 569 + ((k_[0] * (k_[0] < 0 ? 262 : 274)) >> 8); }  // how far down the eye looks

static void go(bool big, int32_t more) {  // choose the next block and set off for it
  const int32_t el = pitch(), se = sine(el), ce = sine(el + 1024), k = k_[1];
  const uint32_t a = rnd(), base = rnd();
  const int32_t reach = big ? 768 : k < 256 ? 256 : 256 + (int32_t)(a & 1u) * 256;
  int32_t bx = 1, by = 0, best = -1000000000;
  for (int32_t y = -3; y <= 3; y++) for (int32_t x = -3; x <= 3; x++) if (x || y) {
    const int32_t X = x1_ + x, Y = y1_ + y, h = tall(X, Y), rx = X * 2 - 15, ry = Y * 2 - 15;
    const int32_t sx = iabs(((rx * CA + ry * SA) * S_) >> 15), d = (ry * CA - rx * SA) >> 5, sy = iabs(((((d * se + h * ce) >> 14) * S_) >> 10) - 4);
    int32_t q = (((int32_t)(hash(base + (uint32_t)(x * 7 + y * 131)) & 255u) * 3) >> 1) - (g_[cell(X, Y)] >> 5) - iabs((int32_t)away[cell(x + 8, y + 8)] - reach);
    q -= most(0, sx - 21) * 50 + most(0, sy - 42) * 50;  // stay on the panel
    q += (clip(tall(X - 1, Y) - h, -512, 1024) + clip(tall(X, Y + 1) - h, -512, 1024)) >> 3;  // it likes a wall behind it to shine on
    for (int32_t m = 1; m < 4; m++) {  // and nothing in front of it
      const int32_t fx = (X * 1024 + 512 + m * 405) >> 10, fy = (Y * 1024 + 512 - m * 592) >> 10;
      if ((fx != X || fy != Y) && (tall(fx, fy) - h - 160) * ce > m * 717 * se) q -= 384;
    }
    if (q > best) best = q, bx = x, by = y;
  }
  x0_ = x1_, y0_ = y1_, x1_ += bx, y1_ += by, z0_ = lz;
  const int32_t z1 = tall(x1_, y1_) + REST, far = away[cell(bx + 8, by + 8)];
  int32_t top = most(z0_, z1) + (big ? 1700 + ((k * 340) >> 8) + more : 154 + ((k * 215) >> 8) + ((far * least(k, 256)) >> 8));
  for (int32_t m = 1; m < 8; m++) top = most(top, tall((x0_ * 1024 + 512 + bx * m * 128) >> 10, (y0_ * 1024 + 512 + by * m * 128) >> 10) + 512);
  const int32_t fall = 96 - ((k * 56) >> 10);  // the further it leaps, the longer it hangs
  top_ = top, up_ = root((uint32_t)(((top - z0_) * 64) / fall)) + 1, down_ = root((uint32_t)(((top - z1) * 64) / fall)) + 1, at_ = 0, air = true, big_ = big;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += glide(want[i] - k_[i]);
  rest -= rest > 0 ? 1 : 0;
  for (int32_t i = 0; i < CELLS; i++) {  // every block is on a spring
    v_[i] += (((t_[i] - h_[i]) * 125) >> 14) - ((v_[i] * 1092) >> 14), h_[i] = clip(h_[i] + v_[i], 0, 220000);
    if (g_[i]) g_[i] = most(0, g_[i] - ((g_[i] * 70) >> 14) - 1);
  }
  if (ring >= 0) {  // and a heavy landing runs out through them
    for (int32_t i = 0; i < CELLS; i++) if (away[i] >= ring && away[i] < ring + 24 && away[i]) v_[cell(rx_ + (i & 15) - 8, ry_ + (i >> 4) - 8)] += (3400 * 256) / (256 + ((away[i] * 90) >> 8));
    ring = ring > 2600 ? -1 : ring + 24;
  }
  const int32_t j = cell(x1_, y1_), floor_ = tall(x1_, y1_) + REST;
  if (air) {
    const int32_t n = up_ + down_, w = ++at_ - up_;
    lx = x0_ * 1024 + 512 + ((x1_ - x0_) * 1024 * at_) / n, ly = y0_ * 1024 + 512 + ((y1_ - y0_) * 1024 * at_) / n;
    lz = w < 0 ? top_ - ((top_ - z0_) * w * w) / (up_ * up_) : top_ - ((top_ - floor_) * w * w) / (down_ * down_);
    if (w >= down_) {  // down it goes, and another comes up
      air = false, v_[j] -= big_ ? 4900 : 2450, g_[j] = 16384, t_[j] = most(0, t_[j] - 58000);
      if (big_) ring = 0, rx_ = x1_, ry_ = y1_;
      const uint32_t h = rnd();
      for (uint32_t q = 0; q < 8; q++) {
        const uint32_t r = hash(h + q);
        const int32_t i = cell(x1_ + (int32_t)(r & 7u) - 3, y1_ + (int32_t)((r >> 4) & 7u) - 3);
        if (i != j && t_[i] < 52000) { t_[i] = 68000 + (int32_t)((r >> 8) & 255u) * 270; break; }
      }
      hops++, wait_ = --left_ > 0 ? (big_ ? 44 - ((k_[1] * 28) >> 10) : 7) : 66;  // three or four hops and then a rest
    }
  } else {
    lz = floor_;
    if (--wait_ <= 0) {
      const bool rested = left_ <= 0;
      const int32_t k = k_[1];
      if (rested) left_ = 3 + (int32_t)(rnd() & 1u);
      go(k > 640 ? ((hops & 1) || k > 900) : k > 128 && rested, 0);
    }
  }
  lz = most(lz, tall(lx >> 10, ly >> 10) + 200);
}
static void put(int32_t x, int32_t y, int32_t v) { const int32_t i = cell(x, y); h_[i] = t_[i] = v; }
static void start() {
  for (int32_t i = 0; i < CELLS; i++) { const int32_t v = (int32_t)(hash(seed + (uint32_t)i) & 255u); h_[i] = t_[i] = (v * v * 138) >> 6, dull[i] = 256 - (int32_t)(hash(seed ^ (uint32_t)i) & 3u) * 30; }
  count_ = 1000;
  const uint32_t h = rnd();
  const int32_t x = 7 + (int32_t)(h & 1u), y = 7 + (int32_t)((h >> 1) & 1u);  // it opens down in a corner, with a wall on two sides
  put(x, y, 9000), put(x - 1, y, 92000), put(x, y + 1, 112000), put(x - 1, y + 1, 70000), put(x + 1, y, 20000), put(x, y - 1, 5000), put(x + 1, y - 1, 12000), put(x + 1, y + 1, 60000);
  x0_ = x1_ = x, y0_ = y1_ = y, lx = x * 1024 + 512, ly = y * 1024 + 512, lz = tall(x, y) + REST, g_[cell(x, y)] = 16384;
}

void setup() {
  for (int32_t i = 0; i < 2048; i++) {
    if (i < 1024) { const uint32_t r = (uint32_t)i * 4096u + 2048u; const uint64_t e = (6144ull * 2147483648ull) / ((uint64_t)root(r) * (r + 1258291u)); NEAR_[i] = e > 65535 ? 65535 : (uint16_t)e; }
    const uint32_t r = (uint32_t)i * 65536u + 32768u;
    const uint64_t e = (6144ull * 17179869184ull) / ((uint64_t)root(r) * (r + 1258291u));
    FAR_[i] = e > 65535 ? 65535 : (uint16_t)e;
  }
  for (int32_t i = 0; i < 1296; i++) { const int32_t r = root((uint32_t)(i * 16384 + 8192)); CORE_[i] = (uint16_t)clip((((3 * 256 + 128 - r) * 3) >> 2) + 64, 0, 256), HALO_[i] = (uint8_t)clip(((4608 - r) * 150) / (700 + r), 0, 255); }
  for (int32_t i = 0; i < CELLS; i++) { const int32_t x = (i & 15) - 8, y = (i >> 4) - 8; away[i] = (uint16_t)root((uint32_t)((x * x + y * y) * 65536)); }
  for (int32_t i = 0; i < CELLS; i++) h_[i] = v_[i] = t_[i] = g_[i] = 0;
  first = true, air = big_ = false, seed = 0, count_ = 0;
  acc = 0, tone = -1, x0_ = y0_ = x1_ = y1_ = 8, z0_ = 0, top_ = 0, up_ = 0, down_ = 0, at_ = 0, wait_ = 20, hops = 0, left_ = 3, rest = 0, ring = -1, rx_ = ry_ = 0, lx = ly = lz = 0;
}

void update(float dt, const InputFrame& input) {
  static float* const knob[4] = {&viewK, &leapK, &reliefK, &nightK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 4.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    start();
  }
  if (input.btnPressed[0] && !rest) rest = 240, left_ = 3, x1_ = lx >> 10, y1_ = ly >> 10, go(true, 1900);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline void fill(int32_t p, int32_t r) {  // evenly from one LED to the other
  int32_t v = lit[p];
  const int32_t w = lit[r], d = v && w ? ((w - v) * PART[p - r]) >> 8 : 0;
  for (int32_t q = p - 1; q > r; q--) lit[q] = v += d;
}
static bool seen(int32_t cx, int32_t cy, int32_t x, int32_t y, int32_t z, int32_t vx, int32_t vy, int32_t vz) {  // walk from here to the lamp over the blocks between. No division: both sides of each test are multiplied out
  const int32_t ux = iabs(vx), uy = iabs(vy), sx = vx < 0 ? -1 : 1, sy = vy < 0 ? -1 : 1;
  int32_t ax = most(0, vx < 0 ? x - cx * 1024 : cx * 1024 + 1024 - x), ay = most(0, vy < 0 ? y - cy * 1024 : cy * 1024 + 1024 - y), a = high[cell(cx, cy)];
  int32_t e = ax * uy - ay * ux;
  const int32_t roof = peak - z;
  z += 4;
  const int32_t ex = uy * 1024, ey = ux * 1024;
  for (int32_t i = 0; i < 24; i++) {
    const int32_t m = e >> 31, far = (ax & m) | (ay & ~m), all = (ux & m) | (uy & ~m);  // which side it leaves by is anybody's guess, so nothing branches on it
    if (far >= all) return true;
    cx += sx & m, cy += sy & ~m, ax += 1024 & m, ay += 1024 & ~m, e += (ex & m) - (ey & ~m);
    const int32_t b = high[cell(cx, cy)], rise = vz * far;
    if (rise < ((a > b ? a : b) - z) * all) { hx = cx, hy = cy; return false; }
    if (rise > roof * all && vz > 0) return true;  // over everything there is
    a = b;
  }
  return true;
}
static int32_t whole(int32_t x, int32_t y, int32_t z, int32_t ex, int32_t ey, int32_t ez, int32_t cx, int32_t cy) {  // 1 if all the corners of a face see the lamp, 2 if one block, or two side by side, hide it from all of them, and 0 if it has to be asked LED by LED
  bool on = false;
  int32_t x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  for (int32_t c = 0; c < 4; c++) {
    const int32_t X = c & 1 ? x + ex : x, Y = c & 1 ? y + ey : y, a = c & 2 ? ez : 0, u = !ez && (c & 2) ? 1008 : 0;  // a wall's second pair is higher up, a top's is further along
    const bool v = seen(cx, cy, X, Y + u, z + a, lx - X, ly - Y - u, lz - z - a);
    if (c && v != on) return 0;
    if (v) { on = true; if (ez && c) return 1; }  // what hides a wall hides the foot of it first
    else if (!c) x0 = x1 = hx, y0 = y1 = hy;
    else x0 = least(x0, hx), x1 = most(x1, hx), y0 = least(y0, hy), y1 = most(y1, hy);
  }
  return on ? 1 : x1 - x0 + y1 - y0 < 2 ? 2 : 0;
}
static inline int32_t light(int32_t vx, int32_t vy, int32_t vz, int32_t n, int32_t d) {
  const int32_t r = vx * vx + vy * vy + vz * vz, v = r < 4194304 ? (n * NEAR_[r >> 12]) >> 13 : (n * FAR_[least(2047, r >> 16)]) >> 16;
  return (v < 256 ? v >> 1 : least(255, 128 + ((v - 256) >> 4))) * d + 1;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t el = pitch(), se = sine(el), ce = sine(el + 1024), R = relief();
  if (tone != k_[3]) {
    tone = k_[3];
    const int32_t t = (most(0, k_[3] - 20) * 13) >> 2, a = (t >> 8) * EACH;
    for (int32_t i = 0; i < EACH; i++) hue[i] = blend(SETS[a + i], SETS[a + EACH + i], i < 3 ? ((t & 255) * (t & 255)) >> 8 : t & 255);  // the dark turns later than the light, or the two would meet in grey
    for (int32_t f = 0; f < 3; f++) for (int32_t i = 0, k = 0; i < 256; i++) {  // a side takes the light less well than a top, so the edge between them shows
      const int32_t v = (i * (256 - f * 52)) >> 8;
      if (v > STOPS[k + 1]) k++;
      ramp[f][i] = blend(k ? hue[2 + k] : hue[f], hue[3 + k], ((v - STOPS[k]) * 256) / (STOPS[k + 1] - STOPS[k]));
    }
  }
  peak = 0;
  for (int32_t i = 0; i < CELLS; i++) high[i] = ((h_[i] >> 6) * R) >> 8, glow[i] = most((g_[i] * 120) >> 14, least(8, high[i] >> 8)), peak = most(peak, high[i]);
  memset(tops, 0, sizeof(tops)), memset(wests, 0, sizeof(wests)), memset(souths, 0, sizeof(souths));
  const auto up = [&](int32_t d, int32_t z) { return Y0_ - ((((d * se + z * ce) >> 14) * S_) >> 2); };  // where on the panel, 256ths of an LED
  const int32_t LD = ((ly - MID) * CA - (lx - MID) * SA) >> 14, px = 32 * 256 + (((((lx - MID) * CA + (ly - MID) * SA) >> 14) * S_) >> 2), py = up(LD, lz), deep = LD * ce - lz * se - 3000000;
  const int32_t kz = (12483 * 16384) / ce, kd = (12483 * 16384) / se, D0 = (-2731 * 16384 - peak * ce) / se - 8;
  const int32_t oR = (int32_t)(hue[9] >> 16), oG = (int32_t)((hue[9] >> 8) & 255u), oB = (int32_t)(hue[9] & 255u);
  for (int32_t X = 0; X < W_; X++) {
    const int32_t u = ((X * 2 - 63) * 512) / S_, x0 = MID + ((u * CA - D0 * SA) >> 14), y0 = MID + ((u * SA + D0 * CA) >> 14), dx = X * 256 + 128 - px, dx2 = dx * dx;
    const bool near_ = dx2 < 21233664;
    int32_t cx = x0 >> 10, cy = y0 >> 10, tx = ((x0 - cx * 1024) * IX) >> 10, ty = ((cy * 1024 + 1024 - y0) * IY) >> 10, t = 0, yb = H_ * 256;
    uint32_t rb = 0, ga = 0;
    bool side = true;
    const auto part = [&](int32_t y, uint32_t c, int32_t lo, int32_t cov) {  // the part of an LED this face covers
      rb += (c & 0xff00ff) * (uint32_t)cov, ga += (c & 0xff00) * (uint32_t)cov;
      if (lo == y * 256) PFCanvas::setPixel(X, y, (uint8_t)(rb >> 24), (uint8_t)(ga >> 16), (uint8_t)(rb >> 8)), rb = ga = 0;
    };
    const auto lay = [&](int32_t y, uint32_t c, int32_t lo, int32_t cov, int32_t m, int32_t far) {  // the same with the lamp in front of it
      const int32_t dy = m - py, r = (dx2 + dy * dy) >> 14;
      if (r < 1296 && far > deep) {
        const int32_t a = HALO_[r];
        c = ((uint32_t)least(255, (int32_t)(c >> 16) + ((oR * a) >> 8)) << 16) | ((uint32_t)least(255, (int32_t)((c >> 8) & 255u) + ((oG * a) >> 8)) << 8) | (uint32_t)least(255, (int32_t)(c & 255u) + ((oB * a) >> 8));
        if (CORE_[r]) c = blend(c, hue[8], CORE_[r]);
      }
      if (cov == 256) PFCanvas::setPixel(X, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
      else part(y, c, lo, cov);
    };
    const auto look = [&](int32_t a, int32_t b, int32_t by, const auto& at) {  // only every fourth LED walks to the lamp, or every eighth further off, and those between go evenly, but where one of two is in the shade the edge is found by halving
      int32_t v = at(b);
      lit[b] = v;
      while (b > a) {
        const int32_t n = most(a, (b - 1) & by), w = at(n);
        lit[n] = w;
        if (!v == !w) fill(b, n);
        else {  // halve down to the edge of the shadow
          int32_t p = b, r = n;
          while (p - r > 1) {
            const int32_t m = (p + r) >> 1, u = at(m);
            lit[m] = u;
            if (!u == !v) fill(p, m), p = m;
            else fill(m, r), r = m;
          }
        }
        b = n, v = w;
      }
    };
    const auto paint = [&](int32_t from, const uint32_t* shade, bool dark, int32_t g, bool close, const auto& where) {  // a face, from the bottom up. Only its two ends can be parts of an LED
      const int32_t a = from >> 8, b = (yb - 1) >> 8;
      if (close) {
        for (int32_t q = b; q >= a; q--) { const int32_t lo = most(from, q * 256), hi = least(yb, q * 256 + 256), m = (lo + hi) >> 1; lay(q, shade[dark ? g : most(g, lit[q] >> 8)], lo, hi - lo, m, where(m)); }
        return;
      }
      int32_t q = b;
      const int32_t end = from & 255 ? a + 1 : a;
      if (yb & 255) { const int32_t lo = most(from, q * 256); part(q, shade[dark ? g : most(g, lit[q] >> 8)], lo, yb - lo), q--; }
      if (dark) for (const uint32_t c = shade[g]; q >= end; q--) PFCanvas::setPixel(X, q, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
      else for (; q >= end; q--) { const uint32_t c = shade[most(g, lit[q] >> 8)]; PFCanvas::setPixel(X, q, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
      if (q == a) part(q, shade[dark ? g : most(g, lit[q] >> 8)], from, a * 256 + 256 - from);
    };
    for (int32_t i = 0; i < 80 && yb > 0; i++) {
      const int32_t j = cell(cx, cy), h = high[j], t0 = t >> 6, tag = (((cx & 63) << 6) | (cy & 63)) * 4 + 4;
      const bool xstep = tx < ty;
      const int32_t t1 = xstep ? tx : ty, e1 = t1 >> 6, rf = up(D0 + t0, h), yf = most(0, rf);
      if (yf < yb) {  // the side that faces us
        const int32_t x = side ? cx * 1024 + 1024 : x0 - ((t0 * SA) >> 14), y = side ? y0 + ((t0 * CA) >> 14) : cy * 1024, vx = lx - x, vy = ly - y, n = side ? vx : -vy, a = yf >> 8, b = (yb - 1) >> 8;
        const int32_t ox = side ? cx + 1 : cx, oy = side ? cy : cy - 1;
        const uint32_t* const shade = ramp[side ? 1 : 2];
        const auto drop = [&](int32_t m) { return h - (((m - rf) * kz) >> 16); };
        const bool close = near_ && yf < py + 4608 && yb > py - 4608;
        int32_t all = 2;
        if (n > 0) {
          int32_t& kept = (side ? wests : souths)[j];
          if (kept >> 2 != tag >> 2) { const int32_t z = high[cell(ox, oy)]; kept = tag + whole(side ? x : cx * 1024 + 8, side ? cy * 1024 + 8 : y, z, side ? 0 : 1008, side ? 1008 : 0, most(8, h - 8 - z), ox, oy); }
          all = kept & 3;
          if (all < 2) look(a, b, close ? ~3 : ~7, [&](int32_t q) { const int32_t z = drop((most(yf, q * 256) + least(yb, q * 256 + 256)) >> 1); return all || seen(ox, oy, x, y, z, vx, vy, lz - z) ? light(vx, vy, lz - z, n, dull[j]) : 0; });
        }
        paint(yf, shade, all > 1, 0, close, [&](int32_t m) { return (D0 + t0) * ce - drop(m) * se; });
        yb = yf;
      }
      const int32_t rk = up(D0 + e1, h), yk = most(0, rk);
      if (yk < yb) {  // and the top
        const int32_t vz = lz - h, g = glow[j], a = yk >> 8, b = (yb - 1) >> 8;
        const auto back = [&](int32_t m) { return e1 - (((m - rk) * kd) >> 16); };
        const bool close = near_ && yk < py + 4608 && yb > py - 4608;
        int32_t all = 2;
        if (vz > 0) {
          if (tops[j] >> 2 != tag >> 2) tops[j] = tag + whole(cx * 1024 + 8, cy * 1024 + 8, h, 1008, 0, 0, cx, cy);
          all = tops[j] & 3;
          if (all < 2) look(a, b, close ? ~3 : ~7, [&](int32_t q) { const int32_t tt = back((most(yk, q * 256) + least(yb, q * 256 + 256)) >> 1), x = x0 - ((tt * SA) >> 14), y = y0 + ((tt * CA) >> 14); return all || seen(cx, cy, x, y, h, lx - x, ly - y, vz) ? light(lx - x, ly - y, vz, vz, dull[j]) : 0; });
        }
        paint(yk, ramp[0], all > 1, g, close, [&](int32_t m) { return (D0 + back(m)) * ce - h * se; });
        yb = yk;
      }
      t = t1, side = xstep;
      if (xstep) tx += IX, cx--;
      else ty += IY, cy++;
    }
  }
  PFCanvas::present();
}
}  // namespace LightOnItsFeet
