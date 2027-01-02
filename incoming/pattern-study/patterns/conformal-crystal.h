// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Conformal Crystal
// Author:  patternflow-lab
// Lineage: original, pattern round 826, sheet 828. Points that keep away from
//          one another settle in a tilted tray, and their rows bend into
//          arches. From memory
// Twin:    incoming/pattern-study/patterns/conformal-crystal.js (the JavaScript is the source of truth)
//
// The device's copy of Conformal Crystal, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Where an LED lies among the points is one list along the panel times one
// list down it, four products of whole numbers. With K3 up it would be eight, but
// an LED and the one across from it are done at once. How close the points stand
// there goes along a row by one addition, and lists of 1280 steps turn that into
// their size, their colour and how far they have run together. Those lists are
// made anew while a knob moves or the rows change their speed. There are no floats
// in the drawing. 31 KB of statics, no PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ConformalCrystal {
const char* NAME = "Conformal Crystal";
const char* const KNOB_LABELS[4] = {"Tilt", "Size", "Split", "Link"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
// Where the four knobs start, and what takes each from there to 65536.
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}; constexpr float SPAN[4] = {32768.0f, 16384.0f, 65536.0f, 69719.0f};
// The picture goes from one click of a knob to the next at one speed and gets there in this long, 1024 to a second. It sets off in the frame the knob moves.
constexpr int32_t GLIDE = 136;
// How much closer the points stand from one LED to the next, 2^24 to all of it, and what K1 makes of it, 16384 to one. It starts at so much. K1 adds so much to that and its square takes so much back.
constexpr int32_t PULL = 452985, STEEP[3] = {3277, 42598, 32768};
// It pulls that much harder across the panel, which is half as broad as it is high, that much harder and softer as the tray breathes, and that much harder at the end of K3, 16384 to one. And never more than this.
constexpr int32_t ASIDE = 11469, BREATH = 1966, HEAVY = 2458, ACROSS = 2013000, MOST = 1510000;
// How much closer they all stand for K1 and for K3, 2048 to twice as close.
constexpr int32_t CROWD[2] = {63, 16};
// How fast the tray turns to where it is to be tipped, 2^32 to a round in a 1024th of a second, and how soon it has that speed, 2^20 to at once. And how high up the tray the ridge comes to stand each time, from so low to 65536 times so much higher, and how fast it goes there, 2^24 to twice as close.
constexpr int32_t CRUISE = 136000, GRIP = 3072, LEVEL[2] = {-9437184, 320}, CLIMB = 2000;
// While it waits the tray goes on the same way at a round in 60 seconds, and it breathes once in 12, 2^32 to a round in a 1024th of a second.
constexpr int32_t DRIFT = 70000, HEAVE = 353793;
// How long until it tips again, at least and up to so much more, and how far round, 65536 to a turn.
constexpr int32_t STAY[2] = {5000, 1700}, HOP[2] = {10923, 5461};
// How fast the rows run along themselves and across, 2^22 to a point in a 1024th of a second, and how far K1 rolls them, and K3 and K4.
constexpr int32_t ALONG[2] = {1600, 560}, ROLL[4] = {96, 33, 64, 240};
// A tap: how long before the next counts in full, how far round the tray tips, how fast it sets off, how much hotter the wave is, 512 to the whole scale, how fast it runs, 256 to an LED in a 1024th of a second, how far ahead it starts, and how soon another may follow.
constexpr int32_t CALM = 1434, SHOVE = 5215, FLING = 330000, WARM = 102, FRONT = 58, AHEAD = 1536, AGAIN = 1024;
// From one point to the next where the tray pulls nothing, and from the middle of a point to its edge, 256 to an LED, with K2 down. And how often K2 doubles them by itself and by its square, 65536 to once. And the edge as it opens.
constexpr int32_t ROOM[3] = {1340, 104858, 29491}, GRAIN[3] = {172, 100000, 93000}, GROWN = 374;
// How close the points stand is counted in steps, 128 to twice as close, from so few and so many of them. With two heaps each is counted up to so many.
constexpr int32_t LEAST = -448, MANY = 1280, LAST = 832;
// Points that pass an LED more often than three times a second run together into a sheet of light: from so much to so much of what the rows go in a second, 256 to all of it, the holes from so much to so much of what they go in the bank, and all of them from so close to so close where they hardly move, 256 to an LED. And how soon they do, and how soon they are points again, twice over: in a 6000th of this, or sooner the faster they were.
constexpr int32_t BLUR[2] = {22, 86}, SINK[2] = {28, 120}, STILL[2] = {640, 1178}, SOON = 600000;
// Where on the panel it is measured how fast they go.
constexpr int32_t PROBE_X[4] = {3, 22, 41, 60}, PROBE_Y[5] = {6, 35, 64, 92, 121};
// The holes in the sheet are of full size where the points stand so close and gone where they stand so far apart, and by how much they are hotter than the light around them, 512 to the whole scale.
constexpr int32_t HOLE[3] = {500, 760, 4033}, DEEP = 113;
// From a loner to the bottom of the heap.
constexpr int32_t INK[8][3] = {{70, 40, 210}, {140, 70, 245}, {215, 150, 255}, {255, 238, 245}, {255, 232, 170}, {255, 165, 20}, {210, 118, 24}, {84, 30, 116}}; constexpr int32_t DARK[3] = {4, 4, 10};

float tiltK = 0.0f, sizeK = 2.0f, splitK = 0.0f, linkK = 0.06f;  // where the Lab opens them

struct Two { int32_t r, i; };  // a complex number
struct Row { Two a, c, A, C; int32_t u, q; };

static int32_t k_[4], to_[4], left_[4], on_, part_;
static uint32_t seed_, want_, air_, at_, lie_;  // which way the tray is tipped and how the rows lie, 2^32 to a round
static int32_t go_, high_, level_, rise_, next_, way_, along_, across_, calm_, since_;
static int32_t two_[257], lg_[129], sum_[LAST * 2 + 1];
static uint8_t wave_[512], ink_[512][3];
static int16_t wheel_[256];
static uint16_t room_[MANY], soft_[MANY], lim_[MANY];
static int16_t hot_[MANY], tone_[MANY];
static uint8_t sheet_[MANY], glow_[MANY], hole_[MANY];
static int32_t tr_[W], ti_[W], er_[H], ei_[H], vr_[H], vi_[H], was_[40];
static Two p_[4];
static int32_t seen1_, seen2_, seen3_, seen4_, seenv_, fast_[2], brisk_[2], split_, link_, room0_, du_, dq_, hx_, hy_, sr_, si_, wr_, wi_;
static bool fresh_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline uint32_t by(int32_t a, int32_t b) { return (uint32_t)a * (uint32_t)b; }  // what does not fit is dropped: whole points have no say

static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  uint32_t h = (seed_ ^ 5u) * 2654435761u;
  h ^= h >> 15, h *= 1274126177u, h ^= h >> 13, seed_ = h;
  return (int32_t)((((h >> 8) & 65535u) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
static inline int32_t cosine(int32_t t) { return sine(t + 16384); }
static int32_t two(int32_t x) {  // 2 to the x 65536ths, 16384 to one
  const int32_t i = x >> 16, f = (x >> 8) & 255, m = two_[f] + (((two_[f + 1] - two_[f]) * (x & 255)) >> 8);
  return i > 0 ? m << (i - 1) : i < -30 ? 0 : m >> (1 - i);
}
static int32_t lg(int32_t n) {  // how often one has to be doubled to make n, 65536 to once
  const int32_t b = 31 - __builtin_clz((uint32_t)n), m = b > 15 ? n >> (b - 15) : n << (15 - b), f = (m >> 8) & 127;
  return b * 65536 + lg_[f] + (((lg_[f + 1] - lg_[f]) * (m & 255)) >> 8);
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i < 4; i++) k_[i] = to_[i] = left_[i] = 0;
  on_ = part_ = high_ = level_ = rise_ = fast_[0] = fast_[1] = brisk_[0] = brisk_[1] = split_ = link_ = room0_ = 0, calm_ = CALM, since_ = 8192, fresh_ = true;
  seen1_ = seen2_ = seen3_ = seen4_ = seenv_ = -1;
  for (int32_t i = 0; i < 40; i++) was_[i] = 0;
  for (int32_t i = 0, e = 16777216; i <= 256; i++) two_[i] = e >> 9, e = (int32_t)(((int64_t)e * 16822703) >> 24);  // 2 to the i 256ths
  for (int32_t i = 0; i <= 128; i++) {  // and how often a number has to be doubled
    int64_t x = 16777216 + i * 131072;
    int32_t r = 0;
    for (int32_t b = 32768; b; b >>= 1) {
      x = (x * x) >> 24;
      if (x >= 33554432) x >>= 1, r += b;
    }
    lg_[i] = i < 128 ? r : 65536;
  }
  for (int32_t i = 0; i < 512; i++) wave_[i] = (uint8_t)(i < 60 ? i * 255 / 60 : (two(-(i - 60) * 1525) * 255) >> 14);
  for (int32_t i = 0; i < 256; i++) wheel_[i] = (int16_t)cosine(i * 256);
  for (int32_t i = 0; i < 512; i++) for (int32_t c = 0, j = (i * 7) >> 9, f = (i * 7) & 511; c < 3; c++) ink_[i][c] = (uint8_t)(INK[j][c] + (INK[j + 1][c] - INK[j][c]) * f / 512);
  way_ = deal(2) ? 1 : -1, air_ = (uint32_t)deal(65536) << 16, along_ = (int32_t)((uint32_t)deal(65536) << 16), across_ = (int32_t)((uint32_t)deal(65536) << 16);
  const int32_t a = 49890 + deal(7000) - 3500;  // it opens with the heap at the bottom, and already on its way
  at_ = (uint32_t)a << 16, go_ = CRUISE * way_, lie_ = (2716u << 16) - (uint32_t)((a - 49152) * 32768);
  want_ = (uint32_t)((a + 9400 * way_) & 65535) << 16, next_ = STAY[0] + deal(STAY[1]);
}

// Points at even distances all over the plane are laid out anew: where a point z of the panel looks them up is the integral of e^-kz, and k is the pull of the tray, as one number that has a direction.
// Turned and stretched but never sheared, so three that were neighbours at equal angles still are. e^-kz is one list along the panel times one list down it, and so is its integral but for a sum.
static Two turn(Two a, Two b, int32_t n) { return {(int32_t)(((int64_t)a.r * b.r - (int64_t)a.i * b.i) >> n), (int32_t)(((int64_t)a.r * b.i + (int64_t)a.i * b.r) >> n)}; }
static Two series(Two k, int32_t from) {  // 1 - k / from (1 - k / (from + 1) (1 - ...)), four deep and 2^24 to one
  Two a = {16777216, 0};
  for (int32_t n = from + 3; n >= from; n--) {
    const Two b = turn({k.r / n, k.i / n}, a, 24);
    a = {16777216 - b.r, -b.i};
  }
  return a;
}
// from the middle out: e^-kz and (1 - e^-kz) / k at z = 0.5, 1.5, 2.5 and so on. Across the panel the second is enough. Down it z is turned by a quarter
static void run(Two k, int32_t many, int32_t at, int32_t go, bool down) {
  const Two h = {k.r >> 1, k.i >> 1}, f = series(k, 1), o = series(k, 2), e0 = series(h, 1), t0 = series(h, 2), step = {f.r >> 2, f.i >> 2}, on = {o.r >> 4, o.i >> 4};
  Two e = {e0.r >> 4, e0.i >> 4}, t = {t0.r >> 9, t0.i >> 9};  // 2^20 and 2^16 to one
  for (int32_t i = 0;; at += go) {
    if (down) er_[at] = e.r, ei_[at] = e.i, vr_[at] = go < 0 ? -t.i : t.i, vi_[at] = go < 0 ? t.r : -t.r;
    else tr_[at] = (go < 0 ? -t.r : t.r) >> 8, ti_[at] = (go < 0 ? -t.i : t.i) >> 8;
    if (++i == many) return;
    const Two d = turn(e, on, 24);
    t.r += d.r, t.i += d.i, e = turn(e, step, 22);
  }
}
static int32_t part(int32_t i, int32_t w) {  // w times 2 to the i 64ths, 65536 to one
  const int32_t m = (two_[(i & 63) * 4] * w) >> 13, h = i >> 6;
  return h < 0 ? m >> -h : m << h;
}
static inline int32_t apart(int32_t room, int32_t lo, int32_t hi, int32_t per) {  // from 0 where they run together to 256 where each stands by itself
  const int32_t g = clip(((least(room, hi) - lo) * per) >> 12, 0, 256);
  return (g * g * (768 - 2 * g)) >> 16;
}
static int32_t grow(const int32_t* by, int32_t up, int32_t twice) { return (by[0] * two(((by[1] * up) >> 12) + ((by[2] * twice) >> 12))) >> 14; }
static void grade(int32_t tight, int32_t k2, int32_t link) {  // what a point is like at each distance from the next
  const int32_t up = k2 >> 4, twice = (up * up) >> 12, room = grow(ROOM, up, twice), grain = grow(GRAIN, up, twice);
  const int32_t full = (room * tight) >> 14, from = lg(full), small = lg(GROWN) - lg(grain), fat = (grain * two((lg(room) - lg(1536)) / 5)) >> 14;  // a point far from the rest is a little bigger
  const int32_t cold = ((from + lg(room)) >> 1) - 532955 + (small > 0 ? (small * 282) >> 8 : (small * 154) >> 8);  // where a big point is white a small one is still violet
  const int32_t even = (512 * (16384 + tight)) >> 15, top = (grain * 410) >> 8;
  room0_ = full;
  for (int32_t i = MANY - 2; i >= 0; i -= 2) {
    const int32_t far = -(i + LEAST) * 512, sp = clip((full * two(far)) >> 14, 1, 65535), r = least((fat * two(far / 5)) >> 14, top), q = least(8192, r * 4096 / sp);
    const int32_t over = least(16384, ((((q * q) >> 10) * 929) >> 8) + ((((q * link) >> 14) * 2365) >> 8));  // how much of the panel the points cover there
    const int32_t lim = least(2900, (r + 128) * 4096 / sp), led = least(8192, 1048576 / sp);  // how far from its middle a point ends and how broad an LED is, 4096 to the way to the next point
    room_[i] = (uint16_t)sp, lim_[i] = (uint16_t)lim, soft_[i] = (uint16_t)least(65535, 536870912 / most(1, most((lim * lim * 3) >> 2, (2 * lim - led) * led)));  // and its edge takes one LED
    hot_[i] = (int16_t)clip(512 - ((((cold - (i + LEAST) * even) >> 6) * 8855) >> 16), 0, 511);
    const int32_t dim = lg(most(1, over)) - 917504;  // and how bright they are where they run together: near the ridge nearly as bright as a point, farther out as bright as they are on the whole
    glow_[i] = (uint8_t)least(255, two(dim * (31 + ((apart(sp, STILL[0], STILL[1], 1949) * 84) >> 8)) / 256) >> 6);
    const int32_t n = i < MANY - 2 ? i + 2 : i;  // the step between lies halfway
    room_[i + 1] = (uint16_t)((room_[i] + room_[n]) >> 1), lim_[i + 1] = (uint16_t)((lim_[i] + lim_[n]) >> 1), soft_[i + 1] = (uint16_t)((soft_[i] + soft_[n]) >> 1);
    hot_[i + 1] = (int16_t)((hot_[i] + hot_[n]) >> 1), glow_[i + 1] = (uint8_t)((glow_[i] + glow_[n]) >> 1);
  }
}
static Row row(int32_t y) {  // what is the same for a whole row of LEDs
  const int32_t n = 127 - y;
  const Two e = {er_[y], ei_[y]}, v = {vr_[y], vi_[y]}, E = {er_[n], ei_[n]}, V = {vr_[n], vi_[n]};
  return {turn(p_[0], e, 26), turn(p_[1], e, 26), turn(p_[2], E, 26), turn(p_[3], E, 26),
          (int32_t)((uint32_t)turn(p_[0], v, 14).r - (uint32_t)turn(p_[2], V, 14).r + (uint32_t)du_), (int32_t)((uint32_t)turn(p_[1], v, 14).i - (uint32_t)turn(p_[3], V, 14).i + (uint32_t)dq_)};
}
static inline int32_t near(int32_t x, int32_t y) { return (((127 - 2 * y) * si_ + 63 * sr_) >> 1) - x * sr_ + (split_ ? 0 : level_ >> 1); }
static inline uint32_t bend(int32_t x, int32_t y) { return by(2 * y - 127, wr_ >> 1) + by(63, wi_ >> 1) - by(x, wi_); }
static inline int32_t both(int32_t i, uint32_t angle, int32_t mix) {  // how close they stand with two heaps is the length of what e^-kz and e^kz come to together
  const int32_t m = most(1, sum_[clip(i, -LAST, LAST) + LAST] + ((wheel_[angle >> 24] * mix) >> 12)), h = 31 - __builtin_clz((uint32_t)m), f = (h > 7 ? m >> (h - 7) : m << (7 - h)) & 127;
  return clip((h - 16) * 64 + (lg_[f] >> 10) + (level_ >> 17) - LEAST, 0, MANY - 1);
}
static Two follow(int32_t t) {  // how fast the rows go over the panel, 256 to an LED a second, where they go fastest: by themselves, and in the bank
  int32_t best = 0, deep = 0, j = 0;
  for (int32_t y : PROBE_Y) {
    const Row r = row(y);
    for (int32_t x : PROBE_X) {
      const int32_t i = split_ ? both(near(x, y) >> 16, bend(x, y), (split_ * (16384 - split_)) >> 13) : clip((near(x, y) >> 16) - LEAST, 0, MANY - 1);
      uint32_t u = (uint32_t)r.u + by(r.a.r, tr_[x]) - by(r.a.i, ti_[x]), q = (uint32_t)r.q + by(r.c.i, tr_[x]) + by(r.c.r, ti_[x]);
      if (split_) u = u - by(r.A.r, tr_[63 - x]) + by(r.A.i, ti_[63 - x]), q = q - by(r.C.i, tr_[63 - x]) - by(r.C.r, ti_[63 - x]);
      const int32_t go = most(mag((int32_t)(u - (uint32_t)was_[j])) >> 8, mag((int32_t)(q - (uint32_t)was_[j + 1])) >> 8);  // 2^14 to a point
      const int32_t room = room_[i], far = (least(go, 65536) * least(room, 8192)) >> 14;
      best = most(best, (far * clip(7424 - room, 0, 4096)) >> 12);  // where the points stand far apart it does not matter how fast they are
      if (room < HOLE[1]) deep = most(deep, far);
      was_[j++] = (int32_t)u, was_[j++] = (int32_t)q;
    }
  }
  if (fresh_ || !t) return {0, 0};
  return {least(best, 8192) * 1024 / t, least(deep, 8192) * 1024 / t};
}
static void melt() {
  const int32_t f = most(fast_[0], 1706), h = most(fast_[1], 1706), e = (h * SINK[0]) >> 8, g = most(e + 64, (h * SINK[1]) >> 8), last = 1048576 / (g - e), a = most(STILL[0], (f * 7) >> 8), b = most(STILL[1], (f * 17) >> 8), c = (f * BLUR[0]) >> 8, d = most(c + 64, (f * BLUR[1]) >> 8), all = 1048576 / (b - a), per = 1048576 / (d - c);
  for (int32_t i = MANY - 2; i >= 0; i -= 2) {
    const int32_t room = room_[i], hot = hot_[i], still = 256 - apart(room, a, b, all), quick = 256 - apart(room, c, d, per);  // a dim point is no flash, and it stays. The paler it is the less of it is left
    const int32_t sheet = least(255, most(still, (quick * least(256, hot * 2)) >> 8));
    sheet_[i] = (uint8_t)sheet, tone_[i] = (int16_t)most(0, hot - (((255 - glow_[i]) * sheet) >> 8));  // thin light is no dull white, it is the violet before
    const int32_t open = (((still * clip(((hot - 190) * 3) >> 1, 0, 256)) >> 8) * (256 - apart(room, HOLE[0], HOLE[1], HOLE[2]))) >> 8;  // the holes come out of the white little by little
    hole_[i] = (uint8_t)((((DEEP * open) >> 8) * (16 + ((apart(room * 8, e, g, last) * 240) >> 8))) >> 8);  // and while they are fast they are faint
    const int32_t n = i < MANY - 2 ? i + 2 : i;
    sheet_[i + 1] = (uint8_t)((sheet_[i] + sheet_[n]) >> 1), tone_[i + 1] = (int16_t)((tone_[i] + tone_[n]) >> 1), hole_[i + 1] = (uint8_t)((hole_[i] + hole_[n]) >> 1);
  }
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&tiltK, &sizeK, &splitK, &linkK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  for (int32_t i = 0; i < 4; i++) {
    const float top = LOW_[i] + 65536.0f / SPAN[i];
    PFParams::apply(input, i, knob[i], LOW_[i], top, 65536.0f / SPAN[i] / 48.0f);
    const int32_t to = clip(PFMath::ifloor((*knob[i] - LOW_[i]) * SPAN[i] + 0.5f), 0, 65536);
    if (to != to_[i]) to_[i] = to, left_[i] = GLIDE;
    if (to == k_[i]) continue;
    k_[i] += !on_ || t >= left_[i] ? to - k_[i] : (to - k_[i]) * t / left_[i], left_[i] -= t;
  }
  on_ = 1;
  const int32_t k1 = k_[0], k2 = k_[1], k3 = k_[2], k4 = k_[3];
  calm_ = least(CALM, calm_ + t), since_ = least(8192, since_ + t), air_ += HEAVE * (uint32_t)t, next_ -= t;
  along_ = (int32_t)((uint32_t)along_ + by(ALONG[0], t)), across_ = (int32_t)((uint32_t)across_ + by(ALONG[1], t));
  if (next_ <= 0) {  // the tray tips to another side, three times in four back towards where it came from
    if (deal(4)) way_ = -way_;
    want_ += (uint32_t)((HOP[0] + deal(HOP[1])) * way_) << 16, next_ += STAY[0] + deal(STAY[1]), high_ = LEVEL[0] + deal(65536) * LEVEL[1];
  }
  if (input.btnPressed[2]) {
    const int32_t c = calm_ * 16384 / CALM;
    const int32_t ahead = clip((int32_t)(want_ - at_) >> 16, -16384, 16384) * way_;  // no farther than a quarter turn ahead, and no faster than that, however often it is tapped
    want_ += (uint32_t)(((SHOVE * ((c * least(16384, 16384 - ahead)) >> 14)) >> 14) * way_) << 16, go_ += (((most(0, FLING - go_ * way_) >> 6) * c) >> 8) * way_, calm_ = 0;
    if (since_ >= AGAIN) since_ = 0;
  }
  want_ += (uint32_t)(DRIFT * way_) * (uint32_t)t;
  const int32_t steps = (t >> 4) + 1;
  for (int32_t n = 0, gone = 0; n < steps; n++) {
    const int32_t h = t * (n + 1) / steps - gone;
    gone += h, go_ += ((clip((int32_t)(want_ - at_) >> 10, -CRUISE, CRUISE) - go_) >> 10) * ((GRIP * h) >> 10), at_ += (uint32_t)(go_ * h), lie_ -= (uint32_t)((go_ * h) >> 1);  // the rows turn half as far
  }
  rise_ += (clip((high_ - level_) >> 10, -CLIMB, CLIMB) - rise_) * t / (t + 300), level_ += rise_ * t;
  const int32_t gx = cosine((int32_t)(at_ >> 16)), gy = sine((int32_t)(at_ >> 16));
  hx_ = gx >> 6, hy_ = gy >> 6;  // the wave runs up the tray
  const int32_t across = least(16384, (gx * gx) >> 14), up = k1 >> 1, twice = (up * up) >> 15, steep = STEEP[0] + ((STEEP[1] * (up >> 1)) >> 14) - ((STEEP[2] * (twice >> 1)) >> 14);  // no knob has a corner on its way, or the rows would run off all at once there
  const int32_t more = (((((16384 + ((((across * across) >> 14) * ASIDE) >> 14)) * (16384 + ((sine((int32_t)(air_ >> 16)) * BREATH) >> 14))) >> 14) * (16384 + (((k3 >> 2) * HEAVY) >> 14))) >> 14);
  const int32_t pull = ((((PULL >> 4) * steep) >> 14) * more) >> 10;
  const int32_t kr = clip(-(((pull >> 6) * gx) >> 8), -ACROSS, ACROSS), ki = clip(((pull >> 6) * gy) >> 8, -MOST, MOST);
  run({kr, ki}, W / 2, 32, 1, false), run({-kr, -ki}, W / 2, 31, -1, false);
  for (int32_t i = 0; i < 32; i++) {  // an LED and the one across from it are a sum and a difference, so draw() can do two at once
    const int32_t a = (tr_[i] + tr_[63 - i]) >> 1, b = (tr_[i] - tr_[63 - i]) >> 1, c = (ti_[i] + ti_[63 - i]) >> 1, d = (ti_[i] - ti_[63 - i]) >> 1;
    tr_[i] = a + b, tr_[63 - i] = a - b, ti_[i] = c + d, ti_[63 - i] = c - d;
  }
  run({-ki, kr}, H / 2, 63, -1, true), run({ki, -kr}, H / 2, 64, 1, true);
  du_ = (int32_t)((uint32_t)along_ + by(k1, ROLL[0]) + by(k4, ROLL[2])), dq_ = (int32_t)((uint32_t)across_ + by(k1, ROLL[1]) + by(k4 + k3, ROLL[3]));
  split_ = (2560 * k3 - (((k3 * (k3 >> 2)) >> 16) * 2048)) >> 14;  // K3 sends the second heap in at once and ever a little slower
  link_ = k4 < 2621 ? k4 * 3 : 7864 + (((k4 - 2621) * 3221) >> 12);  // and K4 does most in its first clicks
  const int32_t crowd = (k1 * CROWD[0] + k3 * CROWD[1]) >> 5;
  const bool anew = crowd != seen1_ || k2 != seen2_ || k4 != seen4_;
  if (anew) seen1_ = crowd, seen2_ = k2, seen4_ = k4, grade(two(-crowd), k2, link_ >> 2);
  const int32_t wide = most(64, (room0_ * two(-level_ >> 8)) >> 14);
  // which way the rows go, and how many fit in an LED, 2^20 to one. The points of one row stand half a point on from those of the next
  const int32_t ar = cosine((int32_t)(lie_ >> 16)) * 16384 / wide, ai = sine((int32_t)(lie_ >> 16)) * 16384 / wide;
  const int32_t lie[4] = {ar, ai, ((ar >> 2) * 1182) >> 8, ((ai >> 2) * 1182) >> 8}, one = 16384 - split_;
  for (int32_t i = 0; i < 2; i++) {
    const int32_t r = lie[i * 2], m = lie[i * 2 + 1];
    p_[i] = {(int32_t)(((int64_t)r * one) >> 14), (int32_t)(((int64_t)m * one) >> 14)}, p_[i + 2] = {(int32_t)(((int64_t)r * split_) >> 14), (int32_t)(((int64_t)m * split_) >> 14)};
  }
  sr_ = ((kr >> 6) * 2955) >> 6, si_ = ((ki >> 6) * 2955) >> 6, wr_ = kr * 81 + (kr >> 1), wi_ = ki * 81 + (ki >> 1);  // how the closeness, 65536 to a step, and the angle, 2^32 to a turn, go from one LED to the next
  if (split_ != seen3_) {
    seen3_ = split_;
    const int32_t a = (one * one) >> 14, b = (split_ * split_) >> 14;
    if (split_) for (int32_t i = -LAST; i <= LAST; i++) sum_[i + LAST] = part(i, a) + part(-i, b);
  }
  const Two now = follow(t);
  for (int32_t i = 0; i < 2; i++) brisk_[i] += (((i ? now.i : now.r) - brisk_[i]) * t) / (t + SOON / most(6000, brisk_[i])), fast_[i] += ((brisk_[i] - fast_[i]) * t) / (t + SOON / most(6000, fast_[i]));  // twice through the same delay, so that it neither starts nor ends at once
  fresh_ = false;
  const int32_t v = (most(fast_[0], 1706) >> 6) * 4096 + (most(fast_[1], 1706) >> 6);  // slower than that nothing runs together that does not anyway
  if (anew || v != seenv_) seenv_ = v, melt();
}

void draw() {
  static int16_t step[W + 1];
  static uint32_t along[W], across[W];
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t reach = link_ >> 5, stretch = (link_ * 5) >> 8, thin = (1475 - (link_ >> 7)) * (1475 - (link_ >> 7)), split = split_, mix = (split * (16384 - split)) >> 13, sr = sr_, hx = hx_;
  const uint32_t wi = (uint32_t)wi_;
  const bool warm = since_ < 2600;
  for (int32_t y = 0; y < H; y++) {
    const Row r = row(y);
    int32_t at = near(0, y), la = since_ * FRONT + AHEAD + (((127 - 2 * y) * hy_ - 63 * hx) >> 1);
    if (split) {  // for every other LED, and the one between lies halfway
      uint32_t angle = bend(0, y);
      for (int32_t x = 0; x <= W; x += 2, at -= 2 * sr, angle -= 2 * wi) step[x] = (int16_t)both(at >> 16, angle, mix);
      for (int32_t x = 1; x < W; x += 2) step[x] = (int16_t)((step[x - 1] + step[x + 1]) >> 1);
      const Two a = {r.a.r - r.A.r, r.a.r + r.A.r}, b = {r.a.i - r.A.i, r.a.i + r.A.i}, c = {r.c.r - r.C.r, r.c.r + r.C.r}, d = {r.c.i - r.C.i, r.c.i + r.C.i};
      for (int32_t x = 0, z = W - 1; x < z; x++, z--) {
        const int32_t rs = (tr_[x] + tr_[z]) >> 1, rd = (tr_[x] - tr_[z]) >> 1, is = (ti_[x] + ti_[z]) >> 1, id = (ti_[x] - ti_[z]) >> 1;
        const uint32_t us = (uint32_t)r.u + by(a.r, rs) - by(b.r, is), ud = by(a.i, rd) - by(b.i, id), qs = (uint32_t)r.q + by(d.r, rs) + by(c.r, is), qd = by(d.i, rd) + by(c.i, id);
        along[x] = us + ud, along[z] = us - ud, across[x] = qs + qd, across[z] = qs - qd;
      }
    } else {
      for (int32_t x = 0; x < W; x++, at -= sr) {
        step[x] = (int16_t)clip((at >> 16) - LEAST, 0, MANY - 1);
        along[x] = (uint32_t)r.u + by(r.a.r, tr_[x]) - by(r.a.i, ti_[x]), across[x] = (uint32_t)r.q + by(r.c.i, tr_[x]) + by(r.c.r, ti_[x]);
      }
    }
    for (int32_t x = 0; x < W; x++, la += hx) {
      const int32_t i = step[x], flat = sheet_[i];
      const uint32_t u = along[x], q = across[x];
      int32_t v = 0;
      if (flat < 255) {
        const int32_t g = (int32_t)(q >> 10) + 2048, l = lim_[i], e = (mag((g & 4095) - 2048) * 3547) >> 12, o = mag((int32_t)(((u >> 10) - ((uint32_t)(g >> 12) << 11) + 2048u) & 4095u) - 2048);  // from the nearest row, and along it from the nearest point
        const int32_t m = most(0, o - reach);
        int32_t far = m * m + e * e;
        if (l > 1773) {  // big ones reach over from the next row
          const int32_t n = most(0, 2048 - o - reach);
          far = least(far, n * n + (3547 - e) * (3547 - e));
        }
        v = least(256, ((most(0, l * l - far) >> 4) * soft_[i]) >> 17);
      }
      if (flat) v += ((glow_[i] - v) * flat) >> 8;
      int32_t h = tone_[i];
      if (hole_[i]) {  // every eighth of them, as a hole
        const int32_t g = (int32_t)(q >> 13) + 2048, e = (mag((g & 4095) - 2048) * 3547) >> 12, o = most(0, mag((int32_t)(((u >> 13) - ((uint32_t)(g >> 12) << 11) + 2048u) & 4095u) - 2048) - stretch);
        h += (hole_[i] * clip(((((thin - o * o - e * e) >> 8) * room_[i] * 11) >> 16) + 128, 0, 256)) >> 8;
      }
      if (warm && la > 0) h += (wave_[least(511, la >> 8)] * clip(WARM + 150 - hot_[i], 0, WARM)) >> 8;
      const uint8_t* const c = ink_[least(511, h)];
      PFCanvas::setPixel(x, y, (uint8_t)(DARK[0] + (((c[0] - DARK[0]) * v) >> 8)), (uint8_t)(DARK[1] + (((c[1] - DARK[1]) * v) >> 8)), (uint8_t)(DARK[2] + (((c[2] - DARK[2]) * v) >> 8)));
    }
  }
  PFCanvas::present();
}
}  // namespace ConformalCrystal
