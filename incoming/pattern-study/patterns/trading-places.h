// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Trading Places
// Author:  patternflow-lab
// Lineage: original, pattern round 710; counterchange, every blade the lens two circles share, and wherever one lies the sign of the light is turned over
// Twin:    incoming/pattern-study/patterns/trading-places.js (the JavaScript is the source of truth)
//
// The device's copy of Trading Places, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything a pixel sees is integers. A tick, 60 a second, moves four
// knobs and ten slow angles. A frame lays out five rows of blades or so at the
// opening. A blade takes a dozen sines from a table and up to four divisions,
// and for each row of the panel it crosses, a few float multiplies to find
// where on that row its box begins and ends. An LED inside a blade costs two
// multiplies, and two more on its soft edge. Then the line between the sky and
// the dark: one sine for each column, and for every LED one multiply for how
// far down the light has gone and one to look its colour up, with two more on
// the line itself. No libm, no division for an LED, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace TradingPlaces {
const char* NAME = "Trading Places";
const char* const KNOB_LABELS[4] = {"Blade", "Rows", "Lay", "Day"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t M = 13;        // blades in a row
constexpr int32_t GAP = 31, LONG_ = 4700, THIN = 74, STEP_ = 4600;  // from row to row in LEDs, and in 256ths of an LED half a blade's length, its width out of 256, and from blade to blade
static const int16_t SIZE[5] = {570, 420, 312, 226, 160};           // how big it all is for the second knob, 256ths
static const uint32_t GO[10] = {3131000, 1924000, 5055000, 2506000, 1822700, 205000, 114000, 478500, 296200, 387300};  // how far each slow angle turns in a tick, 2^32 to a turn
static const uint8_t OPEN_[10] = {18, 40, 30, 90, 30, 0, 60, 150, 128, 60};  // where each one opens, 256 to a turn
static const uint32_t DYE[6] = {0x04060f, 0x0a1c50, 0x204ca0, 0x5c94dc, 0xb4d8f4, 0xfff6dc};

float bladeK = 0.0f, rowsK = 2.0f, layK = 0.0f, dayK = 0.06f;  // where the Lab opens them

static int16_t* P = nullptr;  // light or dark at each LED, 128 to -128
static int16_t SIN[1025], SOFT[257];
static uint32_t LUT[129], ph[10];
static int32_t k_[4], want[4], ring[2], at_, row_, acc, flip_ = 128;
static uint32_t seed_;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
// the sine and cosine of an angle in 65536ths of a turn, Q14
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static inline int32_t ang(int32_t i) { return (int32_t)(ph[i] >> 16); }
static inline int32_t sw(int32_t i) { return sin16(ang(i)); }
static uint32_t hash(int32_t k, int32_t j) {
  uint32_t h = ((uint32_t)k * 7919u + (uint32_t)j * 104729u + seed_) * 0x9e3779b1u;
  h ^= h >> 15;
  h *= 0x85ebca77u;
  return h ^ (h >> 13);
}
static int32_t size_(int32_t v) {
  const int32_t n = imin(3, v >> 8);
  return mix(SIZE[n], SIZE[n + 1], v - n * 256);
}
static inline int32_t turn(int32_t a, int32_t b, int32_t t) { return a + (((((b - a + 32768) & 65535) - 32768) * t) >> 8); }  // the short way round

void setup() {
  if (!P) P = (int16_t*)PFMem::alloc(W_ * H_ * sizeof(int16_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int32_t i = 0; i <= 128; i++) {
    const int32_t v = i * 10, n = imin(4, v >> 8), f = v - n * 256;
    LUT[i] = 0;
    for (int32_t s = 16; s >= 0; s -= 8) LUT[i] |= (uint32_t)mix((DYE[n] >> s) & 255, (DYE[n + 1] >> s) & 255, f) << s;
  }
  at_ = row_ = acc = 0, flip_ = 128, ring[0] = ring[1] = 0;
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 2;
  for (int32_t i = 0; i < 10; i++) ph[i] += GO[i];
  at_ += 1700000 / (GAP * size_(k_[1] >> 8));
  if (at_ >= 65536) at_ -= 65536, row_++;
  for (int32_t i = 0; i < 2; i++)
    if (ring[i] && ++ring[i] > 72) ring[i] = 0, flip_ = -flip_;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bladeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rowsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &layK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dayK, -1.0f, 1.0f, 2.0f / 48.0f);
  const float kv[4] = {bladeK, rowsK, layK, dayK};
  for (int32_t i = 0; i < 4; i++) want[i] = clip(PFMath::ifloor(kv[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256) * 256;
  if (fresh) {
    fresh = false;
    seed_ = esp_random();
    for (int32_t i = 0; i < 10; i++) ph[i] = ((uint32_t)OPEN_[i] << 24) + (esp_random() >> 6);
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) ring[ring[0] ? 1 : 0] = 1;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// How hard it blows at a place, 0 to 256.
static int32_t gust(int32_t o) {
  return SOFT[clip(((sin16(ang(0) + ((o * 179) >> 8)) + sin16(ang(1) + ((o * 110) >> 8)) + sin16(ang(2) + ((o * 289) >> 8))) * 420) >> 16, 0, 256)];
}

// What two circles share, len and half its half length and half width. Where it lies the light and the dark change places.
static void blade(int32_t X, int32_t Y, int32_t a, int32_t len, int32_t half, int32_t blur) {
  const int32_t soft = imin(blur, half + 128);
  const int32_t R = ((len * len) / half + half) >> 3, D = R - (half >> 2);  // the circles, 64ths of an LED
  const int32_t c = cos16(a), n = sin16(a), ac = c < 0 ? -c : c, an = n < 0 ? -n : n;
  // half the box it lies in, along it and across it, and that box on the panel
  const int32_t U = len + (R * soft * 4) / len + 64, V = half + soft + 64, bx = ((U * ac + 8192) >> 14) + ((V * an) >> 14), by = ((U * an + 8192) >> 14) + ((V * ac) >> 14);
  const int32_t y0 = imax(0, (Y - by) >> 8), y1 = imin(H_ - 1, (Y + by) >> 8), x0 = imax(0, (X - bx) >> 8), x1 = imin(W_ - 1, (X + bx) >> 8);
  if (x0 > x1 || y0 > y1) return;
  const int32_t lim = (R * soft) >> 1, K = (1 << 29) / (lim + 64), RR = R * R, c8 = c * 256, n8 = n * 256;
  // where a row of the panel goes into the box and out of it, unless the box lies square to it
  const bool ends = ac > 200, sides = an > 200;
  const float ue = ends ? U * 64.0f / ac : 0.0f, us = ends ? -(float)n / c : 0.0f, ve = sides ? V * 64.0f / an : 0.0f, vs = sides ? (float)c / n : 0.0f, mid = (X - 128) / 256.0f;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - Y;
    const float t = dy / 256.0f;
    int32_t lo = x0, hi = x1;
    if (ends) lo = imax(lo, (int32_t)(mid + t * us - ue)), hi = imin(hi, (int32_t)(mid + t * us + ue) + 1);
    if (sides) lo = imax(lo, (int32_t)(mid + t * vs - ve)), hi = imin(hi, (int32_t)(mid + t * vs + ve) + 1);
    int32_t u = (lo * 256 + 128 - X) * c + dy * n, v = dy * c - (lo * 256 + 128 - X) * n;
    int16_t* p = P + y * W_ + lo;
    bool in = false;
    for (int32_t x = lo; x <= hi; x++, p++, u += c8, v -= n8) {
      const int32_t g = u >> 16, m = v >> 16, z = (m < 0 ? -m : m) + D, f = RR - g * g - z * z;
      if (f <= -lim) {
        if (in) break;  // a blade has no hollows
        continue;
      }
      in = true;
      *p = f >= lim ? -*p : (*p * (128 - SOFT[128 + (((f >> 6) * K) >> 16)])) >> 7;
    }
  }
}

// One row of blades, cy down the panel.
static void row(int32_t id, int32_t cy, int32_t big) {
  const uint32_t h = hash(id, 1), g = hash(id, 2);
  const int32_t odd = id & 1, dir = odd ? -1 : 1, own = h & 0xff00;
  const int32_t k1 = k_[0] >> 8, k3 = k_[2] >> 8, k4 = k_[3] >> 8, up = imax(0, -k3), over = imax(0, k3), round = imax(0, -k1), sharp = imax(0, k1), gone = imin(256, round * 2);
  const int32_t soft = k4 < 0 ? 330 - ((k4 * 800) >> 8) : mix(330, 180, k4), slope = ((int32_t)((h >> 16) & 255) - 128) * 10;
  const int32_t whole = (((LONG_ * big) >> 8) * (196 + (((int32_t)(g & 255) * 150) >> 8))) >> 8, thin = (whole * mix(THIN, 22, sharp)) >> 8;
  const int32_t l = whole + ((whole * sharp * 115) >> 16), w = mix(thin, l, round), st = (((STEP_ * big) >> 8) * (256 - ((sharp * 100) >> 8))) >> 8, apart = odd ? st : (st * 430) >> 8;  // a row that lies down needs more room
  int32_t out = (5460 * big) >> 8;  // how far out this row is when the rows are rings
  for (int32_t e = ((cy - 16384) * 256) / (GAP * big), i = 0; i < 6; i++) {
    const int32_t d = clip(e, -256, 256);
    out += (out * d * (d > 0 ? 141 : 91)) >> 16, e -= d;
  }
  for (int32_t j = 0; j < M; j++) {
    const uint32_t r = hash(id, 3 + j);
    const int32_t b0 = (j - 2) * apart + ((apart * (int32_t)((g >> 8) & 255)) >> 8) + ((int32_t)(r & 255) - 128) * 5;
    const int32_t b = gust(((b0 * 25 - cy * 20) >> 8) * 4);
    int32_t X = b0, Y = cy + (((X - 8192) * (slope - 1043)) >> 16) + ((int32_t)((r >> 8) & 255) - 128) * 4, len = l, half = w;
    int32_t a = (odd ? -16384 : 0) + dir * 3700 + (slope >> 1) + (((b * 16000) >> 8) * dir) + ((sin16(ang(3) + ((X * 300) >> 8) + own) * 900) >> 14);
    if (round && ((j + 1) & 2)) len = mix(l, 0, gone), half = mix(w, 0, gone);
    if (up) {
      const int32_t X2 = (((j * 2 - 3) * 1230 * imax(205, big)) >> 8) + odd * 1024, b2 = gust(((X2 * 208) >> 8) - ((cy * 104) >> 8));
      X = mix(X, X2, up), Y = mix(Y, cy, up);
      a = turn(a, -16384 + ((sin16(ang(4) + ((X2 * 626 + cy * 313) >> 8)) * 3650) >> 14) + ((b2 * 6258) >> 8), up);
    }
    if (over) {  // one at a time they grow small in the row and large again in the ring
      const int32_t e = clip(over * 6 - (int32_t)((r >> 16) & 255) * 5, 0, 256) * 2 - 256, grown = e < 0 ? -e : e;
      if (e >= 0) {
        const int32_t t = j * 8192 + odd * 4096, l2 = j < 8 ? imin((out * 116) >> 8, clip(27000 - out, 0, 7000)) : 0;
        X = 8192 + ((cos16(t) * out) >> 14), Y = 16384 + ((sin16(t) * out) >> 14), a = t + 16384 - dir * 3000;
        half = (half * l2) / imax(1, len), len = l2;
      }
      len = (len * grown) >> 8, half = (half * grown) >> 8;
    }
    if (len > 800 && half > 60) blade(X, Y, a, len, imin(half, len), soft);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t i = 0; i < W_ * H_; i++) P[i] = flip_;
  const int32_t big = size_(k_[1] >> 8), gap = GAP * big, k4 = k_[3] >> 8;
  const int32_t down = 16384 - ((at_ * gap) >> 16), far = 16384 + 54 * big;
  for (int32_t n = -(far / gap) - 1; n * gap <= far + gap; n++) row(row_ + n, down + n * gap, big);
  for (int32_t i = 0; i < 2; i++)
    if (ring[i]) blade(8064, 16256, 0, ring[i] * 270, ring[i] * 270, 512);
  // the line between the sky and the dark, never quite straight and never quite still
  const int32_t an = -6200 + ((sw(5) * 2300 + sw(6) * 1300) >> 14), nx = sin16(an), ny = -cos16(an), of = ((sw(7) * 7600 + sw(8) * 4600) >> 14) + ((k4 * 28160) >> 8) + 1000, shine = k4 * 88;  // the light stays behind when the line goes
  int32_t wave[W_];
  for (int32_t x = 0; x < W_; x++) wave[x] = of + ((sin16(ang(9) - (x * 256 - 8064) * 2) * 1280) >> 14);
  const int16_t* p = P;
  for (int32_t y = 0; y < H_; y++) {
    int32_t e = -8064 * nx + (y * 256 - 16256) * ny;
    for (int32_t x = 0; x < W_; x++, e += nx * 256) {
      const int32_t d = (e >> 14) + wave[x];
      int32_t v = *p++;
      v = d >= 600 ? v : d <= -600 ? -v : (v * (SOFT[(d * 54 + 32768) >> 8] - 128)) >> 7;
      const int32_t glow = d - shine, dim = glow < 0 ? (imin(18000, -glow) * 137) >> 14 : (imin(10000, glow) * 220) >> 14;  // the light goes down sooner in the sky
      const uint32_t q = LUT[((64 + (v >> 1)) * (236 - dim)) >> 8];
      PFCanvas::setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
    }
  }
  PFCanvas::present();
}
}  // namespace TradingPlaces
