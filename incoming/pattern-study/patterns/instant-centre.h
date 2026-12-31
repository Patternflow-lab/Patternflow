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
// Cost. How far each LED lies inside each plate is an addition along the row,
// for at most six plates. An LED is then worked out once, for the topmost
// plate there and the one beneath it, and twice or a little more on the LED
// or two along an edge. The plates themselves are seven bodies on springs, a
// hundred and twenty-eight steps to a second. What it keeps is static, 18 KB,
// most of it two tables of light and one of how hard an edge presses.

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
constexpr int32_t N = 7;  // the plates, the first of them under all the others and as large as the panel
constexpr int32_t TILT = 834000;  // which way an edge faces with K1 down, 4194304 to a turn
constexpr int32_t ANG[7] = {0, -1250000, 480000, 1400000, -300000, 860000, -800000};  // how far round from there each plate hangs
constexpr int32_t ASIDE[7] = {0, 4, -6, 6, -4, 8, -8};  // how far to the side, LEDs
constexpr int32_t PULL[7] = {230, 333, 179, 282, 205, 358, 256}, TURN[7] = {104, 80, 118, 92, 130, 98, 86};  // how hard the springs pull each back across the panel, 256 to one, and how hard they turn it back
constexpr int32_t ARM = 352, TIE = 90, TWIST = 199;  // how far from its middle each is tied to the next, 16 to an LED, how hard, 256 to one, and how far that turns it
constexpr int32_t HEAT = 158900;  // how much each moves at a time, all together. The springs hand it from one to another
constexpr int32_t PUSH = 9500, LAST = 32, LAG = 9;  // how hard a knock is, how many steps it lasts and how many go by before the next plate down has it
constexpr int32_t DRAG[2] = {26, 70};  // how much slower they go for every plate past the fourth and with the slots open, 256 to not at all
constexpr int32_t GAP = 768;  // from one slot to the next, 16 to an LED
constexpr int32_t ALONG = 39;  // how much of a slide along the edge counts, 256 to all of one across it
constexpr int32_t INK[2][4][3] = {{{0, 0, 0}, {40, 8, 96}, {130, 60, 230}, {236, 220, 255}}, {{0, 0, 0}, {96, 16, 0}, {250, 120, 16}, {255, 242, 200}}};

float fanK = 0.0f, platesK = 2.0f, roundK = 0.0f, slotsK = 0.06f;  // where the Lab opens them

struct Plate {
  int32_t c, s, da, x, y, vx, vy, w, u, far;  // which way its edge faces, 4096 to one, where its middle is, 256 to an LED, and how fast it goes
};
static Plate plate_[N + 1];
static uint32_t tone_[2][1024];
static int16_t rim_[2048], row_[N][W];
static int32_t x_[N], y_[N], q_[N], vx_[N], vy_[N], w_[N], fx_[N], fy_[N], fq_[N];
static uint32_t seed_;
static int32_t k_[4], on_, part_, left_, hit_, way_, many_, pace_;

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
    if (all < (heat >> 14) * pace_ * pace_) for (int32_t i = 0; i < N; i++) {
      const int32_t at = t - most(0, many_ - 1 - i) * LAG;
      if (at <= 0 || at > LAST) continue;
      w_[i] += ((i + way_) & 1 ? 4 : -4) * ((PUSH * sine(at * 32768 / (LAST + 1))) >> 14);
    }
  }
  const int32_t some = (((most(-3 * heat, heat - all) >> 4) * 77) >> 4) / (heat >> 8);  // they lose what is over and gain what is missing
  for (int32_t i = 0; i < N; i++) {
    vx_[i] += ((vx_[i] >> 3) * some) >> 11, vy_[i] += ((vy_[i] >> 3) * some) >> 11, w_[i] += ((w_[i] >> 5) * some) >> 9;
    x_[i] += vx_[i] >> 7, y_[i] += vy_[i] >> 7, q_[i] += w_[i] >> 7;
  }
}

static inline int32_t plates(int32_t k) { return k < 131072 ? 8192 + (k >> 4) : 16384 + (((k - 131072) * 3) >> 5); }  // how many there are, 4096 to one

void setup() {
  seed_ = esp_random();
  on_ = part_ = left_ = way_ = 0, hit_ = 999, many_ = 4, pace_ = 256;
  k_[0] = k_[1] = k_[2] = k_[3] = 0;
  memset(plate_, 0, sizeof(plate_)), memset(x_, 0, sizeof(x_)), memset(y_, 0, sizeof(y_)), memset(q_, 0, sizeof(q_));
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t m = least(3071, i * i * 860 / (i * i / 4 + 14 * i + 4000)), j = m >> 10, f = m & 1023;  // slow slides are nearly dark and the light runs up to the palest only slowly
    for (int32_t z = 0; z < 2; z++) {
      tone_[z][i] = 0;
      for (int32_t t = 0; t < 3; t++) tone_[z][i] |= (uint32_t)(INK[z][j][t] + (((INK[z][j + 1][t] - INK[z][j][t]) * f) >> 10)) << (10 * t);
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
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    if (d) k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * t / (t + GLIDE);
  }
  on_ = 1;
  if (input.btnPressed[0]) hit_ = 0, way_ ^= 1;
  const int32_t n = plates(k_[1]);
  pace_ = 256 - ((most(0, n - 16384) * DRAG[0]) >> 12) - ((least(16384, k_[3] - 3932) * DRAG[1]) >> 14);  // the more of them there are and the more is cut away, the harder they rub
  for (left_ += t * pace_; left_ >= STEP * 256; left_ -= STEP * 256) step();
}

static void lie(int32_t n) {  // where each plate is and how fast it goes
  const int32_t fan = k_[0] + 65536, swing = wide(fan, 262144 - fan, 16) / 3;
  for (int32_t i = 0; i < many_; i++) {
    Plate& z = plate_[i];
    const int32_t turn = TILT + wide(ANG[i], fan, 16) + wide(q_[i], swing, 16), late = most(0, i * 4096 - n + 4096) >> 4, far = (late * late * 5) >> 3;  // the last one comes in from beyond the panel
    z.c = sine(((turn >> 6) + 16384) & 65535) >> 2, z.s = sine((turn >> 6) & 65535) >> 2;
    z.x = (32 + ASIDE[i]) * 256 + (x_[i] >> 4), z.y = (i * 4096 - 492) * 32768 / n + (y_[i] >> 4);
    z.w = (wide(w_[i], swing, 16) * 201) >> 15, z.vx = (vx_[i] >> 4) + ((z.w * z.y) >> 12), z.vy = (vy_[i] >> 4) - ((z.w * z.x) >> 12), z.da = z.c * 64;
    z.x += (far * z.c) >> 12, z.y += (far * z.s) >> 12, z.far = (far >> 4) + GAP * 8 + 96;
  }
}

static uint32_t light(int32_t x) {  // one LED of the row
  int32_t r = 0, g = 0, b = 0, rest = 256;
  for (int32_t i = many_ - 1; rest > 0; i--) {  // the topmost plate there is, and at its edge what shows beside it
    const int32_t near = i ? row_[i][x] : 2047;
    if (near <= -8) continue;
    const Plate& z = plate_[i];
    const int32_t vx = z.u, vy = z.vy + ((z.w * x) >> 4), press = rim_[most(0, near)];
    int32_t part = near >= 8 ? rest : (rest * (near + 8)) >> 4;
    rest -= part;
    for (int32_t j = i - 1; part > 0; j--) {  // and what is under it. Under the last there is the panel, which lies still
      const int32_t o = j > 0 ? row_[j][x] : 2047;
      if (o <= -8) continue;
      const Plate& low = plate_[j < 0 ? N : j];
      const int32_t f = o >= 8 ? part : (part * (o + 8)) >> 4;
      part -= f;
      const int32_t dx = vx - low.u, dy = vy - low.vy - ((low.w * x) >> 4);  // how fast it slides over that, 256 to an LED a second
      const int32_t over = (dx * z.c + dy * z.s) >> 12, along = mag((((dy * z.c - dx * z.s) >> 12) * ALONG) >> 8), fast = mag(over);
      const int32_t slide = least(65535, most(most(fast, along), ((fast * 7) >> 3) + (along >> 1))), l = least(1023, (slide * press) >> 14), m = clip(128 + (over >> 3), 0, 256) * f, n = 256 * f - m;
      const int32_t p = (int32_t)tone_[1][l], q = (int32_t)tone_[0][l];
      r += (p & 1023) * m + (q & 1023) * n, g += ((p >> 10) & 1023) * m + ((q >> 10) & 1023) * n, b += (p >> 20) * m + (q >> 20) * n;
    }
  }
  return (uint32_t)((r >> 16) | (g >> 16) << 8 | (b >> 16) << 16);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t n = plates(k_[1]);
  const int32_t flat = 65536 - k_[2], bend = ((65536 - wide(wide(flat, flat, 16), flat, 16)) * 2700) >> 16, cut = k_[3] - 3932;  // half of how sharply the edges are bent
  const int32_t slot = (cut * 225) >> 16, shut = most(0, 1024 - ((cut * 26) >> 6));  // half of how wide the slots are, 16 to an LED, and in the first click how far from opening
  many_ = least(N, (n + 4095) >> 12);
  lie(n);
  for (int32_t y = 0; y < H; y++) {
    plate_[0].u = plate_[0].vx - ((plate_[0].w * y) >> 4);
    for (int32_t i = 1; i < many_; i++) {  // how far in from the edge of each plate every LED of the row is, 16 to an LED
      Plate& z = plate_[i];
      int16_t* const line = row_[i];
      const int32_t u = -z.x, v = y * 256 - z.y, to = (u >> 4) * (u >> 4) + (v >> 4) * (v >> 4);
      z.u = z.vx - ((z.w * y) >> 4);
      int32_t a = (u * z.c + v * z.s) >> 2, d = z.da, e = a;
      if (bend) e -= wide(to, bend, 8), d -= bend + ((u * bend) >> 7);
      for (int32_t x = 0; x < W; x++, a += z.da, e += d, d -= 2 * bend) {
        int32_t near = e >> 14;
        if (cut) near = least(near, mag(((a >> 14) + z.far) % GAP - GAP / 2) - slot + shut);
        line[x] = (int16_t)clip(near, -8, 2047);
      }
    }
    for (int32_t x = 0; x < W; x++) {
      const uint32_t v = light(x);
      PFCanvas::setPixel(x, y, (uint8_t)v, (uint8_t)(v >> 8), (uint8_t)(v >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace InstantCentre
