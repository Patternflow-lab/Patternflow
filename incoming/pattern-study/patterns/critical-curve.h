// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Critical Curve
// Author:  patternflow-lab
// Lineage: original, pattern round 799, sheet 801. Gravitational lensing by
//          three point masses, turned about by a knob it does not have in
//          nature. From memory
// Twin:    incoming/pattern-study/patterns/critical-curve.js (the JavaScript is the source of truth)
//
// The device's copy of Critical Curve, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No light is sent out and no lamp is kept. Every second corner between
// the LEDs, across and down, asks where its light set out from, which is three
// divisions, one for each heavy thing. The corners between them are read off a
// curve through four that asked. The four corners of an LED then tell which
// lamp it sees, how far that lamp is drawn out there, and whether it is seen
// mirrored. So a frame costs much the same wherever the knobs stand, and five
// rows of corners are all it keeps.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CriticalCurve {
const char* NAME = "Critical Curve";
const char* const KNOB_LABELS[4] = {"Twist", "Weight", "Stretch", "Open"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t N = 3, STEP = 8;  // the heavy things, and how long a step of their way is, 1024 to a second
constexpr int32_t PULL[3] = {1300, 820, 480};  // how hard each pulls on the others, LEDs cubed to a second squared
constexpr int32_t MASS[3] = {820, 520, 300}, CORE = 8;  // how much each bends the light, and how wide it is itself, LEDs squared
constexpr int32_t NEAR = 160, HOLD[2] = {9000, 3200};  // how close two get before the pull gives way, LEDs squared, and what draws them back to the middle, 65536 to an LED a second squared for each LED away
constexpr int32_t KEEP = 250;  // how fast they go all told, the squares of their speeds added up
constexpr int32_t START[3][4] = {{-13, -26, 5, 8}, {15, 24, -5, -7}, {-3, 46, 7, -5}};  // where they set out, in LEDs from the middle, and how fast they go then, LEDs a second
constexpr int32_t KICK = 54, PUSH = 20;  // LEDs a second a tap gives them on the way they are going, and how many steps it takes to
constexpr int32_t PITCH = 18, CELL = 16384;  // LEDs from one lamp to the next, and the same in parts
constexpr int32_t TURN[2] = {3664, 1832}, ALONG[2] = {2546, 3208};  // how the rows of lamps lie, and which way K3 draws them out: cosine and sine, 4096 to one
constexpr int32_t WIDE[2] = {600, 1400};  // how much closer the lamps hang with K2 down, and how much further apart with it up, 4096 to one
constexpr int32_t DRIFT[2] = {4600, 1500};  // how fast the lamps go by as they hang when it opens, CELL to the next one, a second. Further apart they go by fewer, so that it is as many LEDs
constexpr int32_t ROUND[3] = {1800, 1560, 260}, HEAVY[3] = {1300, 3500, 7000};  // how far round from straight in the light is bent with K1 half way, how much further a full turn of K1 takes it, and how much bigger its steps get on the way up, half a turn being 4096. How heavy the three are with K2 down, half way and up, 4096 to one
constexpr int32_t LIT[2] = {400, 1300}, DIM = 160, SOFT = 300, RIM = 800, HOLE = 0;  // how bright a lamp is where it looks smallest and where it looks largest, 1024 to all it has, and what K2 adds. How soft its side is at the least, and the side of its hole twice that, how much darker its rim is than its middle, and where its hole starts from
constexpr int32_t FINE[4] = {5500, 5, 260, 1};  // from where on lamps are too small to tell apart, parts of a cell to an LED over all, and how fast they go out from there. The same for the sparks between two of the three, which would be gone in a few frames
constexpr int32_t INK[2][5][4] = {  // how a lamp heats up, 255 to all it has: seen the right way round, and mirrored
  {{0, 0, 0, 0}, {52, 0, 18, 140}, {120, 10, 62, 240}, {190, 90, 190, 255}, {255, 255, 240, 205}},
  {{0, 0, 0, 0}, {52, 70, 48, 0}, {120, 160, 110, 10}, {190, 250, 172, 76}, {255, 255, 246, 220}},
};

float twistK = 0.0f, weightK = 2.0f, stretchK = 0.0f, openK = 0.06f;  // where the Lab opens them

static uint32_t tone_[2050], seed_, gu_, gv_;
static int32_t k_[4], on_, part_, left_, rest_, push_, px_[N], py_[N];
static int32_t x_[N], y_[N], vx_[N], vy_[N], mass_[N];  // 65536 to an LED
static int32_t m_[8], sn_, cs_, inv_, area_, less_, dim_, hole_, rim_, wide_, cut_;
static int16_t glow_[257];
static uint16_t over_[1024];
static int32_t far_[2][W + 1], ask_[W + 8], mid_[2 * W + 4], row_[4][2 * W + 4];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t sine(int32_t t) {  // of half a turn, 4096 to one
  const int32_t p = (t * (4096 - t)) >> 12;
  return 65536 * p / (20480 - 4 * p);
}
static int32_t soon(int32_t x) { return (x * (5734 - ((1638 * x) >> 12))) >> 12; }  // from 0 to 4096, quicker at first
static inline int32_t cell(int32_t h, int32_t one) { return ((h >> 12) * one) >> 12; }

static void tune() {
  const int32_t a = k_[0] >> 4, b = k_[1] >> 5, c = k_[2] >> 4, o = most(0, ((k_[3] >> 4) * 4096 - 246 * 4096) / 3850), d = soon(o);  // 4096 to one, and b 8192
  const int32_t w = ROUND[0] + ((a * (ROUND[1] + ((ROUND[2] * a) >> 12))) >> 12), weight = b < 4096 ? HEAVY[0] + (((HEAVY[1] - HEAVY[0]) * b) >> 12) : HEAVY[1] + (((HEAVY[2] - HEAVY[1]) * (b - 4096)) >> 12);
  for (int32_t i = 0; i < N; i++) mass_[i] = (MASS[i] * weight) >> 12;
  sn_ = sine(w), cs_ = w < 2048 ? sine(w + 2048) : -sine(w - 2048);  // which way the light is bent
  const int32_t wide = (16777216 / (4096 + ((2200 * o) >> 12)) * (4096 + (((4096 - b) * WIDE[b < 4096 ? 0 : 1]) >> 12))) >> 12, thin = 4096 - ((3890 * ((c * (5939 - ((1843 * c) >> 12))) >> 12)) >> 12), one = CELL * 4 * wide / (PITCH * 4096);  // how close the lamps are, and how close along the line K3 draws, 4096 to one
  const int32_t cs = TURN[0], sn = TURN[1], p = ALONG[0], q = ALONG[1], lx = (p * thin) >> 12, ly = (q * thin) >> 12;  // from LEDs to along and across, and from there to the rows of lamps
  m_[0] = cell(lx * cs + q * sn, one), m_[1] = cell(ly * cs - p * sn, one), m_[2] = cell(lx * sn - q * cs, one), m_[3] = cell(ly * sn + p * cs, one);
  for (int32_t i = 0; i < 4; i += 2) m_[4 + i] = (cs_ * m_[i] + sn_ * m_[i + 1]) >> 12, m_[5 + i] = (cs_ * m_[i + 1] - sn_ * m_[i]) >> 12;  // and the same for the bending, turned the way K1 has it
  const int32_t drawn = (900 * c) >> 12, r = 4424 + drawn + (((3768 - drawn) * o) >> 12);  // how large a lamp is, CELL to the next one
  inv_ = 1073741824 / ((r * r) >> 6), hole_ = HOLE + (((740 - HOLE) * d) >> 12), cut_ = least(256, d), wide_ = wide, rim_ = RIM - ((620 * d) >> 12);
  area_ = most(1, (((808 * thin) >> 12) * ((wide * wide) >> 12)) >> 12), less_ = 1048576 / area_, dim_ = (DIM * ((most(0, b - 4096) * (4096 - ((2458 * d) >> 12))) >> 12)) >> 12;  // how much of a cell an LED has where nothing is bent, 64 to it
}

static void step() {
  int32_t all = 0;
  for (int32_t i = 0; i < N; i++) {
    if (push_) vx_[i] += px_[i], vy_[i] += py_[i];
    int32_t ax = (((32 << 4) - (x_[i] >> 12)) * HOLD[0]) >> 4, ay = (((64 << 4) - (y_[i] >> 12)) * HOLD[1]) >> 4;
    for (int32_t j = 0; j < N; j++) if (j != i) {
      const int32_t dx = (x_[j] - x_[i]) >> 12, dy = (y_[j] - y_[i]) >> 12, r2 = ((dx * dx + dy * dy) >> 8) + NEAR, f = PULL[j] * 65536 / r2, r = root((uint32_t)r2 << 8);
      ax += f * dx / r, ay += f * dy / r;
    }
    vx_[i] += ax >> 7, vy_[i] += ay >> 7;
    const int32_t vx = vx_[i] >> 12, vy = vy_[i] >> 12;
    all += (vx * vx + vy * vy) >> 8;
  }
  const int32_t slow = clip(KEEP - all - (push_ ? 0 : 30) * most(0, all - (rest_ < 700 ? 200 : 600)), -24576, 256);  // they lose and gain a little so they never stop and never fly off, and what a tap gave them is soon gone
  for (int32_t i = 0; i < N; i++) vx_[i] += ((vx_[i] >> 10) * slow) >> 9, vy_[i] += ((vy_[i] >> 10) * slow) >> 9, x_[i] += vx_[i] >> 7, y_[i] += vy_[i] >> 7;
  if (push_) push_--;
}

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = push_ = 0, rest_ = 999;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t o = 0; o < 2; o++) for (int32_t i = 0, a = 0; i <= 1024; i++) {
    const int32_t v = least(255, i >> 2);
    while (v > INK[o][a + 1][0]) a++;
    const int32_t* const c = INK[o][a];
    const int32_t* const e = INK[o][a + 1];
    tone_[1025 * o + i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[1025 * o + i] |= (uint32_t)(c[z] + (e[z] - c[z]) * (v - c[0]) / (e[0] - c[0])) << (8 * z - 8);
  }
  for (int32_t i = 0; i <= 256; i++) glow_[i] = (int16_t)(LIT[0] + (LIT[1] - LIT[0]) * 2304 / (2304 + i * i));  // how bright a lamp is by how much smaller it looks, 64 to as large as it is
  for (int32_t i = 0; i < 1024; i++) over_[i] = (uint16_t)least(65535, 4194304 / (8 * i + 4));  // one over how soft a side is
  const int32_t flip = deal(2) ? 1 : -1;
  for (int32_t i = 0; i < N; i++) {
    x_[i] = (32 + flip * (START[i][0] + deal(8) - 4)) * 65536;
    y_[i] = (64 + START[i][1] + deal(9) - 4) * 65536;
    vx_[i] = flip * START[i][2] * 65536, vy_[i] = START[i][3] * 65536;
  }
  gu_ = (uint32_t)deal(16384), gv_ = (uint32_t)deal(16384);
  tune();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&twistK, &weightK, &stretchK, &openK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second, however long the frames are
  part_ -= t * 15625, rest_ = least(999, rest_ + t);
  bool moved = !on_;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE), moved = true;  // as the knobs stand when it starts
  }
  on_ = 1;
  if (moved) tune();
  gu_ += (uint32_t)(((DRIFT[0] * wide_) >> 12) * t), gv_ += (uint32_t)(((DRIFT[1] * wide_) >> 12) * t);
  if (input.btnPressed[0] && rest_ > 700) {
    rest_ = 0;
    for (int32_t i = 0; i < N; i++) {
      const int32_t dx = vx_[i] >> 12, dy = vy_[i] >> 12, r = (root((uint32_t)(dx * dx + dy * dy)) + 8) * PUSH;
      px_[i] = dx * 4096 * KICK / r * 16, py_[i] = dy * 4096 * KICK / r * 16;
    }
    push_ = PUSH;
  }
  for (left_ += t; left_ >= STEP; left_ -= STEP) step();
}

static void ask(int32_t k, const int32_t* bx, const int32_t* by) {  // every second corner between the LEDs of row 2k, where its light set out from, CELL to a lamp
  const int32_t b0 = m_[4], b1 = m_[5], b2 = m_[6], b3 = m_[7], along = 1024 * m_[0], across = 1024 * m_[2];
  int32_t* const o = row_[k & 3];
  int32_t* const a = ask_;
  int32_t heavy[N], dy[N], far[N];
  for (int32_t i = 0; i < N; i++) heavy[i] = mass_[i] << 19, dy[i] = 256 * k - by[i], far[i] = dy[i] * dy[i] + CORE * 16384;
  int32_t p = (k - 32) * 1024 * m_[1] - 17 * along, q = (k - 32) * 1024 * m_[3] - 17 * across;  // where the corner is, and past what bends it below, where its light set out from
  for (int32_t j = 0; j < W / 2 + 3; j++) {
    int32_t u = 0, v = 0;
    for (int32_t i = 0; i < N; i++) {
      const int32_t dx = 256 * (j - 1) - bx[i], w = heavy[i] / ((dx * dx + far[i]) >> 8);  // 8192 to one
      u += dx * w, v += dy[i] * w;
    }
    u >>= 11, v >>= 11;
    a[2 * j] = (p - u * b0 - v * b1) >> 11, a[2 * j + 1] = (q - u * b2 - v * b3) >> 11;
    p += along, q += across;
  }
  for (int32_t j = 0; j < W + 2; j += 2) {  // and those between
    const int32_t* const c = a + j;
    o[2 * j] = c[2], o[2 * j + 1] = c[3];
    o[2 * j + 2] = (9 * (c[2] + c[4]) - c[0] - c[6]) >> 4, o[2 * j + 3] = (9 * (c[3] + c[5]) - c[1] - c[7]) >> 4;
  }
}

static void level(const int32_t* row, int32_t* far, int32_t inv, int32_t gu, int32_t gv) {  // how far each corner of a row lies from the middle of the nearest lamp, 1024 at its rim
  for (int32_t x = 0; x <= W; x++) {
    const int32_t du = ((row[2 * x] + gu) & 16383) - 8192, dv = ((row[2 * x + 1] + gv) & 16383) - 8192;
    far[x] = (((du * du + dv * dv) >> 8) * inv) >> 18;
  }
}

void draw() {
  const int32_t inv = inv_, all = 256 * area_, less = less_, dim = dim_, hole = hole_, rim = rim_, cut = cut_, gu = ((int32_t)gu_ >> 10) + 8192, gv = ((int32_t)gv_ >> 10) + 8192;
  const bool hollow = cut >= 256;
  int32_t bx[N], by[N];
  for (int32_t i = 0; i < N; i++) bx[i] = (x_[i] + (vx_[i] >> 10) * left_) >> 9, by[i] = (y_[i] + (vy_[i] >> 10) * left_) >> 9;  // 128 to an LED
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  for (int32_t k = -1; k < 2; k++) ask(k, bx, by);
  for (int32_t y = 0; y < H; y++) {
    const int32_t half = y >> 1;
    if (!(y & 1)) {  // the row of corners between two that asked. Where the light set out bends so little from one to the next that a curve through four of them has it
      ask(half + 2, bx, by);
      const int32_t *p = row_[(half + 3) & 3], *q = row_[half & 3], *o = row_[(half + 1) & 3], *n = row_[(half + 2) & 3];
      for (int32_t i = 0; i < 2 * W + 2; i++) mid_[i] = (9 * (q[i] + o[i]) - p[i] - n[i]) >> 4;
    }
    const int32_t* up = y & 1 ? mid_ : row_[half & 3];
    const int32_t* now = y & 1 ? row_[(half + 1) & 3] : mid_;
    if (!y) level(up, far_[0], inv, gu, gv);
    const int32_t* f = far_[y & 1];
    int32_t* const n = far_[~y & 1];
    level(now, n, inv, gu, gv);
    for (int32_t x = 0; x < W; x++) {
      const int32_t at = f[x], gx = mag(f[x + 1] - at), gy = mag(n[x] - at), g = most(SOFT, most(gx, gy) + ((3 * least(gx, gy)) >> 3));  // how much it changes in one LED
      if (2 * (at - 1024) >= g || (hollow && 3 * (hole - at) >= 2 * g)) continue;  // not in a lamp nor on its side
      const int32_t o = over_[least(1023, g >> 3)], e = least((((1024 - at) * o) >> 14) + 128, 256) - (cut ? (clip((((hole - at) * o * 3) >> 16) + 128, 0, 256) * cut) >> 8 : 0);
      if (e <= 12) continue;  // any darker and the panel would not show it
      const int32_t *p = up + 2 * x, *q = now + 2 * x, u = p[0], v = p[1], a = p[2] - u, b = p[3] - v, c = q[0] - u, d = q[1] - v;  // how far apart two LEDs side by side see, and two one above the other
      const int32_t turn = mag(q[2] - q[0] - a) + mag(q[3] - q[1] - b), many = mag(a) + mag(b) + mag(c) + mag(d);  // how much that itself changes in one LED
      const int32_t small = clip(most((many - FINE[0]) >> FINE[1], (turn - FINE[2]) >> FINE[3]), 0, 256);
      if (small == 256) continue;
      const int32_t det = (a * d - b * c) >> 4, z = (((e * most(1024 - ((rim * at) >> 10), 1024 - rim)) >> 8) * (glow_[(least(all, mag(det)) * less) >> 20] + dim)) >> 10;  // below nothing it is seen mirrored
      const uint32_t t = tone_[least(1024, (z * (256 - small)) >> 8) + (det < 0 ? 1025 : 0)];
      PFCanvas::setPixel(x, y, (uint8_t)t, (uint8_t)(t >> 8), (uint8_t)(t >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace CriticalCurve
