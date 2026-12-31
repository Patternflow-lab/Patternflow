// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Minimum Deviation
// Author:  patternflow-lab
// Lineage: original, pattern round 792, sheet 794. Descartes added up rays
//          through a drop of water by hand and found where they crowd (Les
//          Meteores, 1637). Mariotte saw that ice with sides 60 degrees apart
//          does the same (1681). From memory
// Twin:    incoming/pattern-study/patterns/minimum-deviation.js (the JavaScript is the source of truth)
//
// The device's copy of Minimum Deviation, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Eight rods share one way of lying and one colour, so most of the turning
// is worked out 192 times a frame. A ray is then only ever thrown at a side that
// faces the lamp, which spares the board a guess it would get wrong half of the
// time. It finds the side it meets next in a table, and there is no division on
// its way. The light of the last 28 frames is kept in 16 KB, four LEDs to a word.
// With the tables that comes to 31 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MinimumDeviation {
const char* NAME = "Minimum Deviation";
const char* const KNOB_LABELS[4] = {"Lean", "Glass", "Fold", "Prism"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, SHEAVES = 192, LONG = 28, SHORT = 4;  // the panel, how many rods are asked in a frame, and how many frames make one picture while nothing is touched and right after a jump
constexpr int32_t LIGHT = 255, SCALE = 54, ASIDE = 18, L = 90;  // light of one rod, how large it is all drawn, and how long a rod is, 64 to a side
constexpr int32_t LOW_[4] = {-256, 0, 0, 0}, HIGH_[4] = {256, 512, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {-1.0f, 0.0f, 0.0f, 0.0f}, TO_[4] = {1.0f, 2.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr int32_t COS[6] = {4096, 2048, -2048, -4096, -2048, 2048}, SIN[6] = {0, 3547, 3547, 0, -3547, -3547};  // the six sides of a rod, 4096 to one
constexpr uint8_t INK[2][3] = {{150, 215, 0}, {105, 40, 255}};  // the light glass bends least and the light it bends most. The two together are white

float leanK = 0.0f, glassK = 2.0f, foldK = 0.0f, prismK = 0.06f;  // where the Lab opens them

static int16_t wave_[2048], arcs_[257];
static uint16_t sq_[2049], hop_[1024], near_[257];
static uint32_t tone_[2][256], seed_, dust_;
static int32_t glass_[8], k_[4], part_, since_, next_, set_, kept_, hold_, turn_, round_, way_, sway_, high_, tilt_;
static uint8_t aim_[1664];
static uint32_t bins_[W * H / 2];  // a byte an LED for the light bent least, and after those a byte an LED for the light bent most

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t size(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sin_(int32_t a) { return wave_[(a >> 5) & 2047]; }
static inline int32_t cos_(int32_t a) { return wave_[((a >> 5) + 512) & 2047]; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static inline int32_t root(int32_t v) {  // v is never more than 1073741824
  int32_t r = 0;
  for (int32_t b = 32768; b; b >>= 1) if ((uint32_t)(r + b) * (uint32_t)(r + b) <= (uint32_t)v) r += b;
  return r;
}
static inline int32_t fall(int32_t t, int32_t half) {  // half as much after every half, 16384 to one
  const int32_t i = t / half;
  return i > 14 ? 0 : (16384 - 8192 * (t - i * half) / half) >> i;
}

static inline int32_t arc(int32_t v) {  // the angle that has this sine
  const int32_t i = (v + 16384) >> 7;
  return i > 255 ? 16384 : arcs_[i] + (((arcs_[i + 1] - arcs_[i]) * (v & 127)) >> 7);
}

static void gust() {  // the rods all swing over to one side and lie another way when they come to rest
  const uint32_t a = seed_ = mix(seed_, 77);
  high_ = ((int32_t)((a >> 16) & 4095) * 5 >> 2) - 2560, tilt_ = (int32_t)((a >> 19) & 4095) - 2048, way_ = a & 1 ? 1 : -1;
  turn_ = 21270 + tilt_ + (int32_t)(a & 32768) + way_ * (6200 + (int32_t)((a >> 4) & 1023));  // so that the light lies above and below the lamp, a little askew
  sway_ = a & 2 ? 1 : -1, since_ = 0, next_ = 4300 + (int32_t)(a >> 21), kept_ = least(kept_, SHORT), hold_ = 7;
}

void setup() {
  for (int32_t i = 0; i < 2048; i++) {
    const int32_t z = 32 * (i & 512 ? 512 - (i & 511) : i & 511), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    wave_[i] = (int16_t)(i & 1024 ? -h : h);  // a sine, 16384 to one
  }
  for (int32_t i = 0, a = -512; i <= 256; i++) {
    while (a < 512 && wave_[a & 2047] < i * 128 - 16384) a++;
    arcs_[i] = (int16_t)(32 * a);
  }
  for (int32_t i = 0; i <= 2048; i++) sq_[i] = (uint16_t)root(i * 524288);  // a square root, 512 to one going in and 16384 to one coming out
  for (int32_t i = 0; i <= 256; i++) near_[i] = (uint16_t)(524288 / most(32, i));  // how much larger it is drawn the farther it is from the lamp
  for (int32_t a = 0; a < 64; a++) for (int32_t b = 0; b < 26; b++) aim_[a * 26 + b] = (uint8_t)(16 + (2 * a - 63) * 16 / (size(2 * a - 63) + 2 * b + 1));  // how steeply light goes across a rod, out of how far it goes along the side and away from it
  for (int32_t a = 0; a < 32; a++) for (int32_t b = 0; b < 32; b++) {  // light comes in at a side this steeply and at this place: which side it meets next, and where on it at what distance, 64 to a side
    const int32_t kt = 2 * a - 31, kn = 32 - size(kt), at = (2 * b - 31) * 64;
    int32_t best = 1 << 20, side = 3;
    for (int32_t j = 1; j < 6; j++) {
      const int32_t v = kt * SIN[j] - kn * COS[j];
      if (v <= 0) continue;
      const int32_t d = (3547 * 4096 - 3547 * COS[j] - at * SIN[j]) / v;
      if (d < best) best = d, side = j;
    }
    best = most(0, best);
    const int32_t on = ((at + best * kt) * COS[side] - (3547 - best * kn) * SIN[side]) >> 12;
    hop_[a * 32 + b] = (uint16_t)(side | (clip((on + 2048) >> 7, 0, 31) << 3) | (least(255, (best * root((kt * kt + kn * kn) * 256)) >> 10) << 8));
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t v = 16384 - fall(i * 256, 3600), u[2] = {(v * v) >> 14, root(v * root(v << 14))};
    for (int32_t q = 0; q < 2; q++) {
      tone_[q][i] = 0;
      for (int32_t z = 0; z < 3; z++) tone_[q][i] |= (uint32_t)least(INK[q][z], (INK[q][z] * u[q] + 8192) >> 14) << (8 * z);
    }
  }
  for (uint32_t& b : bins_) b = 0;
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  seed_ = esp_random(), dust_ = 1, part_ = 0, set_ = 0, kept_ = 1;
  round_ = (int32_t)(seed_ >> 16);
  gust();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&leanK, &glassK, &foldK, &prismK};
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    const int32_t v = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    if (v == k_[i]) continue;
    // A slow hand keeps enough light to see by, a quick one lets go of all of it.
    const int32_t dv = v - k_[i], far = (dv < 0 ? -dv : dv) * 64 / (HIGH_[i] - LOW_[i]), some = 12 - 2 * far;
    k_[i] = v, kept_ = least(kept_, some > SHORT ? some : SHORT);
    if (far > 3) hold_ = 7;
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625, since_ += t, turn_ -= way_ * (t >> 1), round_ = (round_ + t) & 262143;
  if ((input.btnPressed[0] && since_ > 410) || since_ > next_) gust();
}

void draw() {
  const int32_t jolt = (220 * fall(since_, 300)) >> 14, swing = (((5200 * fall(since_, 920)) >> 14) * cos_(since_ * 45)) >> 14;
  const int32_t push = -((k_[0] * (k_[0] > 0 ? 6600 : 7400)) >> 8), lean = 7400 + push + tilt_ + sway_ * swing, loose = 150 + jolt, turn = turn_ + ((push * 5) >> 3);
  const int32_t lock = least(256, 256 - (((k_[2] + root(k_[2] << 8)) * 118) >> 8) + jolt), bend = 30 + ((k_[1] * 50) >> 9), wide = 56 + ((k_[3] * 340) >> 8);
  for (int32_t q = 0; q < 8; q++) {
    const int32_t n = 16384 + ((bend * 64 * (4096 + (2 * q - 7) * wide)) >> 12);
    glass_[q] = ((n * n) >> 14) - 16384;
  }
  const int32_t high = 5200 + high_ + ((1500 * sin_(round_ >> 2)) >> 14), hc = cos_(high), hs = sin_(high), c0 = cos_(turn), s0 = sin_(turn);
  const int32_t aim1 = 4886 + tilt_ - turn_, qx = (32 << 8) - ((cos_(aim1) * ASIDE) >> 6) + ((cos_(round_) * 5) >> 6), qy = (64 << 8) + ((sin_(aim1) * ASIDE) >> 6) + ((sin_(round_) * 14) >> 6);
  const uint32_t keep = (uint32_t)(256 / kept_);
  const int32_t unit = LIGHT / kept_;
  uint8_t lost = 0;
  uint8_t* const red = (uint8_t*)bins_;
  uint8_t* const blue = red + W * H;
  uint32_t d = dust_;
  for (uint32_t& b : bins_) {  // the older light fades, four LEDs in one go, and chance rounds it
    const uint32_t v = b, r = d ^ (d >> 15), lo = (v & 0xff00ff) * keep + (r & 0xff00ff), hi = ((v >> 8) & 0xff00ff) * keep + ((r >> 8) & 0xff00ff);
    d = d * 1664525u + 1013904223u, b = v - (((lo >> 8) & 0xff00ff) | (hi & 0xff00ff00));
  }
  dust_ = d;
  set_ = set_ + 1 >= kept_ ? 0 : set_ + 1;
  if (hold_) hold_--;  // until the light from before is gone
  else if (kept_ < least(LONG, 4 + (since_ >> 7))) kept_++;  // and while they swing it does not gather long enough to smear
  for (int32_t i = 0; i < SHEAVES; i++) {  // eight rods that lie the same way
    const uint32_t a = mix((uint32_t)(i + set_ * SHEAVES), 1);
    const int32_t hue = i & 7, m = glass_[hue], face = 8192 + (((i * 40503 + set_ * 5461 + (int32_t)(a & 255)) & 65535) * 3 >> 3), sp = sin_(face), cp = cos_(face);
    const bool glint = (i & 15) == 9;
    uint8_t* const bin = (glint ? (i & 16) != 0 : ((i >> 3) + set_) % 7 >= hue) ? red : blue;
    const int32_t tau = lean + ((((int32_t)(a >> 24) + (int32_t)((a >> 16) & 255) - 255) * loose) >> 5), st = sin_(tau), ct = cos_(tau);
    const int32_t x0 = (-hc * cp) >> 14, y = (hc * sp) >> 14, x = (x0 * ct + hs * st) >> 14, z = (x0 * st - hs * ct) >> 14, far = size(z);  // the light as the rods have it
    const int32_t flat = most(256, sq_[(16384 - ((z * z) >> 14)) >> 5]), xh = clip(x * 16384 / flat, -16384, 16384), yh = clip(y * 16384 / flat, -16384, 16384);  // the part of it that goes across them, and which way
    const int32_t u0 = (cp * hs) >> 14, u1 = (ct * u0 + st * hc) >> 14, u2 = (-sp * hs) >> 14, u3 = (st * u0 - ct * hc) >> 14, v1 = (ct * sp) >> 14, v3 = (st * sp) >> 14;
    const int32_t ax = (u1 * s0 + v1 * c0) >> 14, ay = (u2 * s0 + cp * c0) >> 14, az = (u3 * s0 + v3 * c0) >> 14, bx = (u1 * c0 - v1 * s0) >> 14, by = (u2 * c0 - cp * s0) >> 14, bz = (u3 * c0 - v3 * s0) >> 14;
    const int32_t a1 = -(ax * xh + ay * yh) >> 14, a2 = (ax * yh - ay * xh) >> 14, b1 = -(bx * xh + by * yh) >> 14, b2 = (bx * yh - by * xh) >> 14;  // the panel as that has it
    const int32_t first = (i >> 3) % 6 == 2 ? 1 : 0;
    const bool end = !glint && (int32_t)((a >> 8) & 255) * (far + flat) < far * 200;  // some light only glances off, some goes in at the end of the rods, and some is thrown back once before it may leave
    const int32_t kz = end ? (z < 0 ? -1 : 1) * (int32_t)sq_[(((z * z) >> 14) + m) >> 5] : z, tz = clip(kz * 64 / most(512, sq_[clip((16384 + m - ((kz * kz) >> 14)) >> 5, 1, 2048)]), -4096, 4096);  // how far along the rod it goes for one across
    const int32_t q0 = ((z * z) >> 14) - m, ends = end ? far : q0 > 0 ? (int32_t)sq_[q0 >> 5] : 0;  // and what of that is left if it leaves at an end
    const int32_t roll = lock < 256 ? (size(yh) < 11585 ? (xh < 0 ? 32768 - arc(yh) : arc(yh)) : yh < 0 ? arc(xh) - 16384 : 16384 - arc(xh)) + 95304 : 0;
    for (int32_t o = 0; o < 8; o++) {
      const uint32_t r = mix(a, (uint32_t)(o + 2));
      int32_t d = arc(o & 3 ? -(int32_t)(r & 16383) : (int32_t)(r & 32767) - 16384), at = (int32_t)(r >> 27), zz = 0, frac = 64, kz1 = kz, tz1 = tz;
      bool out = glint;
      if (lock < 256) {
        const int32_t off = (roll + d) % 10923;
        d -= off - ((off * lock) >> 8);
        if (d < -16300) d += 10923;
      }
      int32_t kt = (flat * sin_(d)) >> 14, kn = most(1, (flat * cos_(d)) >> 14);
      if (end) {
        frac = (int32_t)((r >> 21) & 63);
        if (z < 0) zz = L;
      } else if (!glint) kn = sq_[(((kn * kn) >> 14) + m) >> 5], zz = ((int32_t)((r >> 19) & 255) * L) >> 8;
      for (int32_t n = 0; n < 5 && !out; n++) {
        const int32_t h = hop_[aim_[((kt >> 10) + 32) * 26 + (kn >> 10)] * 32 + at], j = h & 7;
        at = (h >> 3) & 31, zz += (tz1 * (((h >> 8) * frac) >> 6)) >> 6, frac = 64;
        if (zz < 0 || zz > L) {
          if (ends && n >= first) {
            kn = -kn, kz1 = kz1 < 0 ? -ends : ends, out = true;
            break;
          }
          tz1 = -tz1, kz1 = -kz1, zz = clip(zz < 0 ? -zz : 2 * L - zz, 0, L);
        }
        const int32_t en = most(1, (kt * SIN[j] - kn * COS[j]) >> 12), q = ((en * en) >> 14) - m;
        kt = (kn * SIN[j] + kt * COS[j]) >> 12, kn = en, d += j * 10923;
        if (q > 0 && n >= first) {
          if (!n && j == 3 && kz1 == z) break;  // straight on through two sides that face each other
          kn = sq_[q >> 5], out = true;
        }
      }
      if (!out) continue;
      const int32_t cd = cos_(d), sd = sin_(d), X = (kn * cd - kt * sd) >> 14, Y = (kn * sd + kt * cd) >> 14;
      const int32_t f = (z * kz1 - flat * X) >> 14, u = (a1 * X + a2 * Y + az * kz1) >> 14, v = (b1 * X + b2 * Y + bz * kz1) >> 14;
      if (f < -9000 || size(u) + size(v) < 300) continue;
      const int32_t w = (near_[least(256, (16384 + f) >> 7)] * SCALE) >> 8, px = (qx + ((u * w) >> 8)) >> 8, py = (qy - ((v * w) >> 8)) >> 8;
      uint8_t& b = ((uint32_t)px < (uint32_t)W) & ((uint32_t)py < (uint32_t)H) ? bin[py * W + px] : lost;  // most of it falls outside the panel, and a branch the board can not foresee costs more than a byte nobody reads
      b = (uint8_t)least(255, b + unit);
    }
  }
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0, p = 0; y < H; y++) for (int32_t x = 0; x < W; x++, p++) {
    const uint32_t c = tone_[0][red[p]] + tone_[1][blue[p]];
    PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
  }
  PFCanvas::present();
}
}  // namespace MinimumDeviation
