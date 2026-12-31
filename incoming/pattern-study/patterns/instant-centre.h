// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Instant Centre
// Author:  patternflow-lab
// Lineage: original, pattern round 809, sheet 811. Flat plates that rub on one
//          another, lit by how fast they slide. From memory
// Twin:    incoming/pattern-study/patterns/instant-centre.js (the JavaScript is the source of truth)
//
// The device's copy of Instant Centre, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A row is laid plate by plate, from where a plate begins to where it
// ends, and a slot is stepped over in one go. How far in an LED lies is an
// addition along the row. Then the row is lit in runs in which the same plate
// lies on the same one, and there the speed of the slide is an addition too.
// Only an LED that an edge goes through is worked out from the start, two or
// three times over. The plates themselves are six bodies on springs, a hundred
// and twenty-eight steps to a second. What it keeps is static, 14 KB, most of
// it two tables of light and one of how hard an edge presses.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace InstantCentre {
const char* NAME = "Instant Centre";
const char* const KNOB_LABELS[4] = {"Fan", "Plates", "Round", "Slots"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t GLIDE = 41;  // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
constexpr int32_t STEP = 8;  // 1024 to a second
constexpr int32_t N = 6;  // the plates, the first of them under all the others and as large as the panel
constexpr int32_t TILT = 834000;  // which way an edge faces with K1 down, 4194304 to a turn
constexpr int32_t ANG[6] = {0, -1250000, 480000, 1400000, -300000, 860000};  // how far round from there each plate hangs
constexpr int32_t ASIDE[6] = {0, 4, -6, 6, -4, 8}, MEET = 200;  // how far to the side, LEDs, and how much of the way they come together with K1 up, 256 to all
constexpr int32_t PULL[6] = {230, 333, 179, 282, 205, 358}, TURN[6] = {104, 80, 118, 92, 130, 98};  // how hard the springs pull each back across the panel, 256 to one, and how hard they turn it back
constexpr int32_t ARM = 352, TIE = 90, TWIST = 199;  // how far from its middle each is tied to the next, 16 to an LED, how hard, 256 to one, and how far that turns it
constexpr int32_t HEAT = 158900;  // how much each moves at a time, all together. The springs hand it from one to another
constexpr int32_t PUSH = 8000, LAST = 38, LAG = 9;  // how hard a knock is, how many steps it lasts and how many go by before the next plate down has it
constexpr int32_t DRAG[2] = {44, 86};  // how much slower they go for every plate past the fourth and with the slots open, 256 to not at all
constexpr int32_t WEIGHT = 25;  // the plates are heavy. A hand on the first two knobs gets them going over this long, 1024 to a second, and not in one jerk
constexpr int32_t DIP = 52;  // how fast an edge draws back when it begins to bend, LEDs. It gets a seventh of that far and comes back as it closes
constexpr int32_t GAP = 896;  // from one slot to the next, 16 to an LED
constexpr int32_t TORN = 2400, RIP = 85;  // how far from the middle of a plate a slot goes when it is through from end to end, 16 to an LED, and how fast it sets out. A tear runs by itself and the farther it is the faster
constexpr int32_t ALONG = 28;  // how much of a slide along the edge counts, 256 to all of one across it
constexpr int32_t INK[2][4][3] = {{{0, 0, 0}, {40, 8, 96}, {130, 60, 230}, {236, 220, 255}}, {{0, 0, 0}, {96, 16, 0}, {250, 120, 16}, {255, 242, 200}}};

float fanK = 0.0f, platesK = 2.0f, roundK = 0.0f, slotsK = 0.06f;  // where the Lab opens them

struct Plate {
  int32_t c, s, x, y, vx, vy, w, u, far;  // which way its edge faces, 4096 to one, where its middle is, 256 to an LED, and how fast it goes
};
static Plate plate_[N + 1];
static uint32_t tone_[2][1024];
static int16_t rim_[2048], row_[N][W];  // how hard a plate presses, and how far in from the edge of each every LED of a row is
static uint16_t key_[W];  // which of them there are at every LED of a row, and above that which have an edge there
static int32_t x_[N], y_[N], q_[N], vx_[N], vy_[N], w_[N], fx_[N], fy_[N], fq_[N];
static uint32_t seed_;
static int32_t k_[4], at_[2], rip_, on_, part_, left_, hit_, way_, hard_, many_, pace_;

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t wide(int32_t a, int32_t b, int32_t k) { return (int32_t)(((int64_t)a * b) >> k); }  // a product too large for 32 bits, and down again
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}
static int32_t sine(int32_t t) {  // 65536 to a turn, 16384 to one
  int32_t x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const int32_t q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}

static void step() {  // each is held by springs of its own and by one to the next plate, off its middle, so that a slide turns it and a turn slides it
  for (int32_t i = 0; i < N; i++) fx_[i] = -(((x_[i] >> 4) * PULL[i]) >> 4), fy_[i] = (-(((y_[i] >> 4) * PULL[(i + 3) % N]) >> 4) * 3) >> 2, fq_[i] = -TURN[i] * sine((q_[i] >> 6) & 65535);
  for (int32_t i = 0; i < N; i++) {
    const int32_t j = (i + 1) % N, p = (q_[i] >> 6) & 65535, r = (q_[j] >> 6) & 65535;
    const int32_t ax = (ARM * sine((p + 16384) & 65535)) >> 14, ay = (ARM * sine(p)) >> 14, bx = -((ARM * sine((r + 16384) & 65535)) >> 14), by = -((ARM * sine(r)) >> 14);
    const int32_t dx = ((x_[j] - x_[i]) >> 8) + bx - ax + 2 * ARM, dy = ((y_[j] - y_[i]) >> 8) + by - ay;
    fx_[i] += dx * TIE, fy_[i] += dy * TIE, fq_[i] += ((ax * dy - ay * dx) * TWIST) >> 6;
    fx_[j] -= dx * TIE, fy_[j] -= dy * TIE, fq_[j] -= ((bx * dy - by * dx) * TWIST) >> 6;
  }
  const int32_t heat = HEAT * many_;
  int32_t all = 0;
  for (int32_t i = 0; i < N; i++) {
    vx_[i] += fx_[i] >> 7, vy_[i] += fy_[i] >> 7, w_[i] += fq_[i] >> 7;
    const int32_t a = vx_[i] >> 8, b = vy_[i] >> 8, c = w_[i] / 2300;
    if (i < many_) all += a * a + b * b + c * c;
  }
  if (hit_ < 999) {  // a knock turns each plate against the ones over and under it, and the next knock turns them back
    const int32_t t = ++hit_;
    if (all < ((heat * 3) >> 16) * pace_ * pace_) for (int32_t i = 0; i < N; i++) {
      const int32_t at = t - most(0, many_ - 1 - i) * LAG;
      if (at <= 0 || at > LAST) continue;
      w_[i] += ((i + way_) & 1 ? pace_ : -pace_) * ((hard_ * sine(at * 32768 / (LAST + 1))) >> 20);
    }
  }
  const int32_t some = (((most(-3 * heat, heat - all) >> 4) * 77) >> 4) / (heat >> 8);  // they lose what is over and gain what is missing
  for (int32_t i = 0; i < N; i++) {
    vx_[i] += ((vx_[i] >> 3) * some) >> 11, vy_[i] += ((vy_[i] >> 3) * some) >> 11, w_[i] += ((w_[i] >> 5) * some) >> 9;
    x_[i] += vx_[i] >> 7, y_[i] += vy_[i] >> 7, q_[i] += w_[i] >> 7;
  }
}

static inline int32_t plates(int32_t k) { return k < 131072 ? 8192 + (k >> 4) : 16384 + ((k - 131072) >> 4); }  // how many there are, 4096 to one

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = way_ = hard_ = 0, hit_ = 999, many_ = 4, pace_ = 256;
  k_[0] = k_[1] = k_[2] = k_[3] = at_[0] = at_[1] = rip_ = 0;
  for (int32_t x = 0; x < W; x++) row_[0][x] = 2047;
  memset(plate_, 0, sizeof(plate_)), memset(x_, 0, sizeof(x_)), memset(y_, 0, sizeof(y_)), memset(q_, 0, sizeof(q_));
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t m = least(3071, i * i * 800 / (i * i / 4 + 20 * i + 4000)), j = m >> 10, f = m & 1023;  // slow slides are nearly dark and the light runs up to the palest only slowly
    for (int32_t z = 0; z < 2; z++) {
      tone_[z][i] = 0;
      for (int32_t t = 0; t < 3; t++) tone_[z][i] |= (uint32_t)(INK[z][j][t] + (((INK[z][j + 1][t] - INK[z][j][t]) * f) >> 10)) << (8 * t);
    }
  }
  for (int32_t i = 0; i < 2048; i++) {  // how hard a plate presses, so far in from its edge, 16 to an LED, and 256 to as hard as in the middle of a large one
    int32_t r = 0;
    for (int32_t b = 1024; b; b >>= 1) if ((r + b) * (r + b) <= (i + 16) * 64) r += b;
    rim_[i] = (int16_t)(256 + 768 * 32 / r);
  }
  for (int32_t i = 0; i < N; i++) vx_[i] = (deal(49) - 24) * 4096, vy_[i] = (deal(49) - 24) * 4096, w_[i] = (deal(141) - 70) * 6675;
  for (int32_t i = 0; i < 2000; i++) step();  // they swing as they always will before anyone looks
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&fanK, &platesK, &roundK, &slotsK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625;
  bool open = false;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
    open = to > 3932;  // the last of them is the slots
  }
  for (int i = 0; i < 2; i++) {
    const int32_t d = k_[i] - at_[i];
    if (d) at_[i] = !on_ || mag(d) < 128 ? k_[i] : at_[i] + d * t / (t + WEIGHT);
  }
  const int32_t run = ((RIP + (rip_ >> 3) + ((k_[3] - 3932) >> 7)) * t) >> 5;
  rip_ = !on_ ? (open ? TORN : 0) : open ? least(TORN, rip_ + run) : most(0, rip_ - run);
  on_ = 1;
  if (input.btnPressed[0]) hard_ = (PUSH * least(256, hit_ * 2)) >> 8, hit_ = 0, way_ ^= 1;  // one that comes within a second of the last is softer
  const int32_t n = plates(at_[1]);
  pace_ = 256 - ((most(0, n - 16384) * DRAG[0]) >> 12) - ((least(16384, k_[3] - 3932) * DRAG[1]) >> 14);  // the more of them there are and the more is cut away, the harder they rub
  for (left_ += t * pace_; left_ >= STEP * 256; left_ -= STEP * 256) step();
}

static void lie(int32_t n) {  // where each plate is and how fast it goes
  const int32_t fan = 65536 + at_[0] - (most(0, at_[0]) >> 2), swing = wide(fan, 196608 - fan, 16) / 2, apart = 256 - ((most(0, at_[0]) * MEET) >> 16);
  for (int32_t i = 0; i < many_; i++) {
    Plate& z = plate_[i];
    const int32_t turn = (TILT + wide(ANG[i], fan, 16) + wide(q_[i], swing, 16)) >> 6;
    z.c = sine((turn + 16384) & 65535) >> 2, z.s = sine(turn & 65535) >> 2, z.w = (wide(w_[i], swing, 16) * 201) >> 15;
    z.x = (32 + ASIDE[i]) * 256 + (x_[i] >> 4), z.y = (i * 4096 - 492) * 32768 / n + (y_[i] >> 4), z.vx = vx_[i] >> 4, z.vy = vy_[i] >> 4;
  }
  const int32_t x = plate_[1].x, y = plate_[1].y, vx = plate_[1].vx, vy = plate_[1].vy;  // where they all come to with K1 up
  const int32_t dip = (wide(wide(k_[2], 65536 - k_[2], 16), 65536 - k_[2], 16) * DIP) >> 8;
  for (int32_t i = 0; i < many_; i++) {
    Plate& z = plate_[i];
    const int32_t late = most(0, i * 4096 - n + 4096);
    z.x = x + (((z.x - x) * apart) >> 8), z.y = y + (((z.y - y) * apart) >> 8);
    z.vx = vx + (((z.vx - vx) * apart) >> 8) + ((z.w * z.y) >> 12), z.vy = vy + (((z.vy - vy) * apart) >> 8) - ((z.w * z.x) >> 12);
    const int32_t far = late ? (((most(-z.x * z.c, (W * 256 - z.x) * z.c) >> 12) + (most(-z.y * z.s, (H * 256 - z.y) * z.s) >> 12)) * late) >> 12 : 0;  // the last one comes in over the corner it faces
    z.x += ((far + dip) * z.c) >> 12, z.y += ((far + dip) * z.s) >> 12, z.far = (far >> 4) + GAP * 8 + 96;
  }
}

static uint32_t cross(uint32_t p, uint32_t q, uint32_t m) {  // of two colours, 256 to all of the first
  const uint32_t o = 256 - m;
  return ((((p & 0xff00ff) * m + (q & 0xff00ff) * o) >> 8) & 0xff00ff) | ((((p & 0xff00) * m + (q & 0xff00) * o) >> 8) & 0xff00);
}
static inline uint32_t shade(int32_t a, int32_t b, int32_t near) {  // the light of a slide that goes so fast across the edge and so fast along it, so far in from it
  const int32_t over = a >> 12, fast = mag(over), along = mag(b) >> 12;
  const int32_t l = least(1023, ((fast + along) * rim_[near]) >> 14);
  return fast >= 1024 ? tone_[over > 0 ? 1 : 0][l] : cross(tone_[1][l], tone_[0][l], (uint32_t)(128 + (over >> 3)));
}
static inline int32_t top(uint32_t of) { return of ? 31 - __builtin_clz(of) : N; }  // the topmost of these plates, or the panel, which lies still
static uint32_t edge(int32_t x) {  // an LED that an edge goes through. It has a share of what is on either side
  const uint32_t half = key_[x] >> 8;
  uint32_t on = key_[x] & 255, rb = 0, g = 0;
  const auto rub = [x](int32_t i, int32_t j) {
    const Plate &z = plate_[i], &o = plate_[j];
    const int32_t dx = z.u - o.u, dy = z.vy - o.vy, dw = z.w - o.w;
    return shade(dx * z.c + dy * z.s + ((dw * z.s) >> 4) * x, ((dy * z.c - dx * z.s) >> 8) * ALONG + ((dw * z.c) >> 12) * ALONG * x, most(0, row_[i][x]));
  };
  for (int32_t rest = 256; rest > 0;) {
    const int32_t i = top(on);
    int32_t part = (half >> i) & 1 ? (rest * (row_[i][x] + 8)) >> 4 : rest;
    rest -= part, on ^= 1u << i;
    for (uint32_t under = on; part > 0;) {
      const int32_t j = top(under);
      const int32_t f = (half >> j) & 1 ? (part * (row_[j][x] + 8)) >> 4 : part;
      part -= f, under &= ~(1u << j);
      if (!f) continue;
      const uint32_t v = rub(i, j);
      rb += (v & 0xff00ff) * (uint32_t)f, g += (v & 0xff00) * (uint32_t)f;
    }
  }
  return ((rb >> 8) & 0xff00ff) | ((g >> 8) & 0xff00);
}
static inline void lay(int32_t i, int32_t x, int32_t near) {
  if (near > -8) row_[i][x] = (int16_t)least(near, 2047), key_[x] = (uint16_t)(key_[x] | (near < 8 ? 257 : 1) << i);
}
static inline void put(int32_t x, int32_t y, uint32_t v) { PFCanvas::setPixel(x, y, (uint8_t)v, (uint8_t)(v >> 8), (uint8_t)(v >> 16)); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t n = plates(at_[1]);
  const int32_t flat = 65536 - k_[2], bend = ((65536 - wide(flat, flat, 16)) * 3300) >> 16, cut = k_[3] - 3932;  // half of how sharply the edges are bent
  const int32_t slot = ((cut * 262) >> 16) + least(9, cut >> 7), tip = rip_ - 64;  // half of how wide the slots are, and how far from the middle of a plate they have torn, 16 to an LED
  const int32_t bar = GAP / 2 - slot, from = -least(bar + 7, GAP / 2 - 1) * 16384, till = least(bar + 8, GAP / 2 + 1) << 14;  // half of how wide what is left between them is, and from where to where it goes
  constexpr int32_t OUT = -7 * 16384, ROUND = GAP << 14;
  many_ = least(N, (n + 4095) >> 12);
  lie(n);
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) key_[x] = 1;
    plate_[0].u = plate_[0].vx - ((plate_[0].w * y) >> 4);
    for (int32_t i = 1; i < many_; i++) {  // how far in from the edge of each plate every LED of the row is, 16 to an LED
      Plate& z = plate_[i];
      const int32_t u = -z.x, v = y * 256 - z.y, da = z.c * 64;
      z.u = z.vx - ((z.w * y) >> 4);
      int32_t a = (u * z.c + v * z.s) >> 2, x = 0, to = W;
      if (da <= 0 && a < OUT) continue;
      if (a < OUT) x = (OUT - a + da - 1) / da;  // from where to where it can be there at all
      else if (da < 0) to = least(W, (a - OUT) / -da + 1);
      if (x >= to) continue;
      int32_t e = a, d = da;
      if (bend) e -= wide((u >> 4) * (u >> 4) + (v >> 4) * (v >> 4), bend, 8), d -= bend + ((u * bend) >> 7);
      a += da * x, e += d * x - bend * x * (x - 1), d -= 2 * bend * x;
      if (bend) {  // a round one ends before that
        for (; x < to && e < OUT; x++) a += da, e += d, d -= 2 * bend;
        const int32_t n = to - 1 - x;
        for (int32_t f = e + d * n - bend * n * (n - 1), back = d - 2 * bend * (n - 1); to > x && f < OUT; to--) f -= back, back += 2 * bend;
        if (x >= to) continue;
      }
      if (!rip_) {
        for (; x < to; x++, e += d, d -= 2 * bend) lay(i, x, e >> 14);
        continue;
      }
      int32_t t = ((((a >> 14) + z.far) % GAP) << 14) | (a & 16383);  // how far it is from the middle of a bar
      if (t >= (da < 0 ? till : from + ROUND)) t -= ROUND;
      if (rip_ < TORN) {  // a slot starts as a glow in the middle of its plate, tears open there and runs out both ways
        int32_t b = ((v * z.c - u * z.s) >> 2) - z.s * 64 * x;  // how far along the edge
        if (t >= ROUND / 2) t -= ROUND;
        else if (t < -ROUND / 2) t += ROUND;
        const int32_t back = da > 0 ? -ROUND : ROUND, db = z.s * 64;
        for (; x < to; x++, b -= db, e += d, d -= 2 * bend) {
          const int32_t past = mag(b >> 14) - tip;
          lay(i, x, least(e >> 14, GAP / 2 - mag(t >> 14) + most(most(past, past >> 2), -slot)));
          t += da;
          if (mag(t) >= ROUND / 2) t += back;
        }
        continue;
      }
      while (x < to) {
        const int32_t in = t < from || t >= till ? 0 : da > 0 ? (till - t + da - 1) / da : da < 0 ? (t - from) / -da + 1 : W;
        const int32_t end = least(to, x + in), n = end - x;
        if (least(e, e + d * (n - 1) - bend * (n - 1) * (n - 2)) >= bar << 14) {  // so far in from the edge that only the slots count
          e += d * n - bend * n * (n - 1), d -= 2 * bend * n;
          for (; x < end; x++, t += da) {
            const int32_t near = bar - mag(t >> 14);
            row_[i][x] = (int16_t)near, key_[x] = (uint16_t)(key_[x] | (near < 8 ? 257 : 1) << i);
          }
        }
        for (; x < end; x++, t += da, e += d, d -= 2 * bend) lay(i, x, least(e >> 14, bar - mag(t >> 14)));
        if (x >= to || !da) break;
        t += da > 0 ? -ROUND : ROUND;
        const int32_t on = da > 0 ? (t < from ? (from - t + da - 1) / da : 0) : t >= till ? (t - till) / -da + 1 : 0;  // and over the slot in one go
        if (on >= to - x) break;
        x += on, t += da * on, e += d * on - bend * on * (on - 1), d -= 2 * bend * on;
      }
    }
    for (int32_t x = 0; x < W;) {  // the topmost plate there is and the one beneath it, or the panel, which lies still
      const uint32_t on = key_[x];
      const int32_t i = top(on & 255), j = top((on & 255) ^ (1u << i));
      if ((on >> 8) & ((1u << i) | (1u << j))) {
        put(x, y, edge(x)), x++;
        continue;
      }
      const Plate &z = plate_[i], &o = plate_[j];
      const int16_t* const line = row_[i];
      const int32_t dx = z.u - o.u, dy = z.vy - o.vy, dw = z.w - o.w;  // how fast it slides over that, 256 to an LED a second
      const int32_t da = (dw * z.s) >> 4, db = ((dw * z.c) >> 12) * ALONG;
      int32_t a = dx * z.c + dy * z.s + da * x, b = ((dy * z.c - dx * z.s) >> 8) * ALONG + db * x;
      do put(x, y, shade(a, b, line[x])), a += da, b += db;
      while (++x < W && key_[x] == on);
    }
  }
  PFCanvas::present();
}
}  // namespace InstantCentre
