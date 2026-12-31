// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Axial Channel
// Author:  patternflow-lab
// Lineage: original, pattern round 788, sheet 790. A fast ion shot into a crystal
//          goes many times deeper when it happens to fly along a row of atoms,
//          and Jens Lindhard worked out why (1965). Kept here are the rows and
//          what can be seen down them. From memory
// Twin:    incoming/pattern-study/patterns/axial-channel.js (the JavaScript is the source of truth)
//
// The device's copy of Axial Channel, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Sixteen walls are walked twice in a frame, along two lines of a few
// hundred quarter LEDs each. After that a look is an AND of two sixteen bit
// words and the lowest bit of it, four looks to an LED, with the bend carried
// along by adding. How bright it is by how far off the way leads is read from
// a table made once a frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace AxialChannel {
const char* NAME = "Axial Channel";
const char* const KNOB_LABELS[4] = {"Posts", "Light", "Join", "Bend"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, DEEP = 16, SPAN = 1536, MID = 768;  // the panel, the walls, and room for a line across it at any slant, bent or not
constexpr int32_t LOW_[4] = {-256, 0, 0, 15}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t GLOW[6][3] = {{0, 0, 0}, {0, 16, 60}, {0, 58, 150}, {255, 96, 110}, {255, 176, 136}, {255, 240, 212}};  // from no light to all of it
constexpr int16_t FACE[8][4] = {{14849, 6924, -12911, 10087}, {15396, -5604, 10963, 12176}, {8192, 14189, -10087, 12911}, {16026, 3406, 5063, 15582}, {-6138, 15191, -15826, 4240}, {12911, 10087, -2845, 16135}, {13421, -9397, 15191, 6138}, {3406, 16026, -13583, 9162}};  // the two ways the posts stand in, 16384 to one, never level and never square to each other
constexpr int8_t LEGS[8][3] = {{5, 2, 1}, {4, 1, 2}, {5, 1, 3}, {6, 2, 3}, {4, 2, 3}, {5, 3, 1}, {4, 2, 1}, {6, 1, 3}};  // from one post to another: how many walls deep, how many posts over each way. None of them runs into a post before the last
constexpr int16_t LEAN[4][2] = {{66, 247}, {-66, 247}, {128, 222}, {-128, 222}};  // which way the point lies that the lines bend round, 256 to one

float postsK = 0.0f, lightK = 2.0f, joinK = 0.0f, bendK = 0.06f;  // where the Lab opens them

static uint8_t ink_[1025][3];
static uint16_t fall_[1024], mu_[SPAN], mv_[SPAN];
static int32_t k_[4], n_, dx_, dy_, ax_, ay_, p_, part_, rest_, still_, gone_;
static uint32_t dice_, leg_, face_, lean_;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}

static void turn() {  // another way through: how the rows lie, where it leads and past how many posts
  const uint32_t h = mix(dice_, ++leg_);
  const int8_t* const leg = LEGS[h & 7];
  n_ = leg[0], dx_ = h & 256 ? leg[1] : -leg[1], dy_ = h & 512 ? leg[2] : -leg[2];
  face_ = (face_ + 1 + ((h >> 12) % 7)) & 7;
  gone_ = 0, lean_ = h >> 30, ax_ = 56 + (int32_t)((((h >> 16) & 31) * 144) >> 5), ay_ = 112 + (int32_t)((((h >> 21) & 31) * 288) >> 5);  // quarters of an LED
}

void setup() {
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  dice_ = esp_random(), leg_ = 0, face_ = 0, lean_ = 0, p_ = 58982, part_ = 0, rest_ = 0, still_ = 0, gone_ = 0;
  uint32_t e = 65535;
  for (int32_t i = 0; i < 1024; i++) fall_[i] = (uint16_t)(65535 - e), e = (e * 64520u) >> 16;  // the light there is, 64 steps to where two thirds of it are
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t u = i * 5, j = least(4, u >> 10), g = u - (j << 10);
    for (int32_t z = 0; z < 3; z++) ink_[i][z] = (uint8_t)(GLOW[j][z] + (((GLOW[j + 1][z] - GLOW[j][z]) * g) >> 10));
  }
  turn();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&postsK, &lightK, &joinK, &bendK};
  for (int i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    const int32_t v = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (v != k_[i]) k_[i] = v, still_ = 0;
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000, p_ += ms * 60, rest_ = most(0, rest_ - ms), still_ = least(1000, still_ + ms);  // a little under a wall a second, 65536 to a wall. And how long the knobs have been left alone
  const bool tap = input.btnPressed[3] && !rest_;
  if (tap) rest_ = 170;  // pressed again sooner it does nothing, so it can not be made to flash
  const int32_t leg = n_ << 16, left = leg - p_ % leg;  // as far as the post ahead, which is 56 LEDs wide at 27360 where the first knob opens
  if (tap || (left < 27360 && (still_ > 400 || p_ > 2 * leg))) p_ = 6554, turn();  // while a hand is on a knob it goes on straight through, three times as far at most, so that nothing but the hand changes the picture
}

static void look(uint16_t* m, uint32_t step, int32_t width, int32_t lo, int32_t hi) {  // which walls have a post there, for every quarter of an LED from lo to hi
  const uint32_t base = (uint32_t)p_ >> 16, into = (uint32_t)(p_ & 65535) >> 4, open = width > 1023 ? 4294967295u : (uint32_t)width << 22;
  for (int32_t i = lo; i <= hi; i++) m[i] = 0;
  for (uint32_t k = 0; k < (uint32_t)DEEP; k++) {
    const uint32_t grow = (((k + 1) << 12) - into) * 4369u;  // the farther the wall, the more of it goes by in a quarter of an LED
    const uint16_t bit = (uint16_t)(1u << k);
    uint32_t p = step * (base + k + 1) + (uint32_t)width * 2097152u + (uint32_t)(lo - MID) * grow;  // where in its row, all 32 bits from one post to the next. Straight ahead that never changes
    for (int32_t i = lo; i <= hi; i++, p += grow) if (p < open) m[i] |= bit;
  }
}
static inline int32_t along(int32_t a, int32_t b, int32_t c, int32_t d, int32_t p, int32_t q) {
  return (int32_t)((uint32_t)((a * c + b * d) * 64) - (uint32_t)(a * a - b * b) * (uint32_t)p - (uint32_t)(2 * a * b) * (uint32_t)q);
}

void draw() {
  const int32_t cu = FACE[face_][0], su = FACE[face_][1], cv = FACE[face_][2], sv = FACE[face_][3], slim = most(0, -k_[0]);
  const int32_t thick = 380 + ((k_[0] * (k_[0] < 0 ? 200 : 270)) >> 8), high = thick + (((1024 - thick) * k_[2]) >> 8), wide = most(150 + ((k_[2] * 60) >> 8), thick - ((thick * k_[2] * 90) >> 16));  // of a post, 1024 to the next one. Drawn out one way it gets thinner the other, but never so thin that there is nothing left but flicker
  // The way the panel is bent is z less z squared, with z from where the way leads. The more of the one is taken away and the more of the other put in, the nearer the point comes where it stands still, 11 LEDs away at the most. It keeps every angle. Thin posts are bent less, or they would flicker as they are swept along
  const int32_t lean = ((k_[3] - 15) * 256 / 241 * (256 - ((slim * 60) >> 8))) >> 8, bend = (lean * 160) >> 8, flat = 256 - ((lean * 200) >> 8), qx = (bend * LEAN[lean_][0]) >> 8, qy = ((ay_ < 256 ? -bend : bend) * LEAN[lean_][1]) >> 8;
  const int32_t ca = (cu * flat) >> 8, sa = (su * flat) >> 8, cb = (cv * flat) >> 8, sb = (sv * flat) >> 8;
  const int32_t pu = (qx * cu + qy * su) >> 10, qu = (qx * su - qy * cu) >> 10, pv = (qx * cv + qy * sv) >> 10, qv = (qx * sv - qy * cv) >> 10;  // how far along the two ways the posts stand in that is, 2 to the 20 to a quarter of an LED
  int32_t u0 = SPAN, u1 = -SPAN, v0 = SPAN, v1 = -SPAN;  // it goes farthest somewhere on the rim of the panel
  const auto rim = [&](int32_t X, int32_t Y) {
    const int32_t u = along(X - ax_, Y - ay_, ca, sa, pu, qu) >> 20, v = along(X - ax_, Y - ay_, cb, sb, pv, qv) >> 20;
    u0 = least(u0, u), u1 = most(u1, u), v0 = least(v0, v), v1 = most(v1, v);
  };
  for (int32_t i = 0; i <= 256; i += 4) rim(i, 0), rim(i, 512);
  for (int32_t i = 0; i <= 512; i += 4) rim(0, i), rim(256, i);
  look(mu_, (uint32_t)(dx_ * 65536 / n_) * 65536u, wide, most(0, u0 + MID - 4), least(SPAN - 1, u1 + MID + 4));
  look(mv_, (uint32_t)(dy_ * 65536 / n_) * 65536u, high, most(0, v0 + MID - 4), least(SPAN - 1, v1 + MID + 4));
  const int32_t base = (p_ >> 16) + 1, ahead = (base << 16) - p_;  // the wall at the eye, and how far it is
  int32_t over = 0;
  for (int32_t y = 16; y < 512; y += 32) for (int32_t x = 16; x < 256; x += 32) over += mu_[(along(x - ax_, y - ay_, ca, sa, pu, qu) >> 20) + MID] & mv_[(along(x - ax_, y - ay_, cb, sb, pv, qv) >> 20) + MID] & 1;
  if (over > 60 || (base % n_ == 0 && ahead < 27360)) gone_ = base;  // it is already behind the eye when it would cover half of the panel, or when it is the one right ahead and nobody let the way turn. Once behind, it stays there
  const uint32_t past = gone_ == base ? 65534u : 65535u;
  const int32_t gap = 1024 - ((wide * high) >> 10), open = (((gap * gap) >> 10) * gap) >> 10;  // how much of three walls in a row is open. The less, the nearer the light comes
  const int32_t lets = least(open, (((open * open) >> 10) * 1599) >> 10), reach = 300 + ((((k_[1] * k_[1] * 1654) >> 18) * lets) >> 10);  // how far to two thirds of the light
  const int32_t lit = 660 + ((k_[1] * k_[1]) >> 9) * k_[1] / 51;  // how far to where it stands, 256 to a wall
  const int32_t thin = (most(0, k_[1] - 512) * least(1024, (open * 1599) >> 10)) >> 9, near = most(0, 512 - k_[1]), spread = 3200 + ((near * near) >> 9) * 18;  // and the nearer it stands, the wider it lights
  const int32_t into = (p_ & 65535) >> 8, all = fall_[least(1023, least(lit, (DEEP + 1) << 8) * 64 / reach)] >> 2;
  int32_t far[DEEP + 1];
  for (int32_t i = 0; i <= DEEP; i++) {  // the light on each wall, 1024 to all of it
    const int32_t z = ((i + 1) << 8) - into, q = z > lit ? lit * 1024 / z : 1024;
    far[i] = least(1024, (fall_[least(1023, z * 64 / reach)] >> 2) * ((q * q) >> 10) / all);
  }
  for (int32_t i = 3; i < DEEP; i++) far[i] += ((far[DEEP] - far[i]) * least(1024, (slim * (i - 2)) >> 1)) >> 10;  // thin posts far off are smaller than an LED, and what is smaller than an LED goes over into the light behind it
  static uint16_t glow[1024];
  for (int32_t i = 0; i < 1024; i++) glow[i] = (uint16_t)(spread * 1024 / (spread + i * 16));  // brightest where the way leads
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0; y < H_; y++) {
    const int32_t a = 2 - ax_, b = 4 * y + 2 - ay_;
    int32_t u = along(a, b, ca, sa, pu, qu) + (MID << 20), v = along(a, b, cb, sb, pv, qv) + (MID << 20);
    int32_t ux = ca * 64 - 2 * (a * pu + b * qu), uy = sa * 64 + 2 * (b * pu - a * qu), vx = cb * 64 - 2 * (a * pv + b * qv), vy = sb * 64 + 2 * (b * pv - a * qv);  // how fast both grow to the right and down
    for (int32_t x = 0; x < W_; x++) {
      const int32_t us = ux + uy, ud = ux - uy, vs = vx + vy, vd = vx - vy;
      const uint32_t m0 = mu_[(u - us) >> 20] & mv_[(v - vs) >> 20] & past, m1 = mu_[(u + ud) >> 20] & mv_[(v + vd) >> 20] & past;  // four looks for every LED
      const uint32_t m2 = mu_[(u - ud) >> 20] & mv_[(v - vd) >> 20] & past, m3 = mu_[(u + us) >> 20] & mv_[(v + vs) >> 20] & past;
      int32_t c = (far[__builtin_ctz(m0 | 65536u)] + far[__builtin_ctz(m1 | 65536u)] + far[__builtin_ctz(m2 | 65536u)] + far[__builtin_ctz(m3 | 65536u)]) >> 2;
      c = (c * (1024 - thin) + ((c * c) >> 10) * thin) >> 10;
      const int32_t r = 4 * x + a;
      const uint8_t* const o = ink_[least(1024, (c * glow[(r * r + b * b) >> 8]) >> 10)];
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
      u += 4 * ux - 16 * pu, v += 4 * vx - 16 * pv;
      ux -= 8 * pu, uy -= 8 * qu, vx -= 8 * pv, vy -= 8 * qv;
    }
  }
  PFCanvas::present();
}
}  // namespace AxialChannel
