// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Of Two Minds
// Author:  patternflow-lab
// Lineage: original, pattern round 711; a stream with whirls riding up it, where every LED carries how far its water has come, and the print is looked up where the water came from
// Twin:    incoming/pattern-study/patterns/of-two-minds.js (the JavaScript is the source of truth)
//
// The device's copy of Of Two Minds, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 30 a second, moves up to ten whirls,
// each pulled by the others, and adds their pull up on a grid of 17 by 33 with
// one division for each whirl and grid point. The water itself is worked out
// at every other LED, 33 by 65: each of those places looks a tick down the
// stream and draws a curve through sixteen neighbours, for two numbers. That
// is a quarter of the places and winds deeper than a straight line did at
// every LED. A frame turns those places into how far each lies from the seam
// and spreads them out to the LEDs with additions alone. Then each LED takes
// four differences to know how steep the print is there, and one multiply for
// how many LEDs away the seam lies. No libm, no division for an LED, and
// nothing is allocated after setup(), which runs 330 ticks so that the panel
// opens full.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OfTwoMinds {
const char* NAME = "Of Two Minds";
const char* const KNOB_LABELS[4] = {"Print", "Sway", "Seams", "Fold"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H;
constexpr int32_t GW = 35, GH = 67, GN = GW * GH;  // the water is worked out at every other LED, with one more place all round
constexpr int32_t UW = 17, UH = 33, UN = UW * UH;  // and how fast it goes at every fourth
constexpr int32_t TICK = 33333;                    // microseconds, 30 ticks a second
constexpr int32_t RISE = 64;                       // how far the stream goes up in a tick, 128ths of an LED
constexpr int32_t MOST = 10;                       // whirls at a time
constexpr int32_t PULL = 37000;                    // how hard a whirl turns the water round it
constexpr int32_t CORE = 14592;                    // a whirl turns as one piece out to the root of this, 256ths of an LED squared
constexpr int32_t START = 317434499;               // the opening's chances, always the same
static const int16_t BEND[4] = {262, 560, 1640, 410};  // the four swings of the seam, 65536 to a turn for each LED of the stream
static const int16_t NEAR_[2][3] = {{214, 104, 30}, {78, 156, 126}}, DEEP[2][3] = {{7, 2, 0}, {6, 54, 54}}, SEAM[3] = {255, 230, 184};  // the two inks beside the seam and far from it, and the seam
static const int32_t FADE[2] = {61200, 63700};  // how each ink sinks in half an LED, 65536ths

float printK = 0.0f, swayK = 2.0f, seamsK = 0.0f, foldK = 0.06f;  // where the Lab opens them

struct Whirl {
  int32_t x, y, g, f, u, v;
};
static int16_t *A = nullptr, *B, *A0, *B0, *A2, *B2, *D, *WIND;  // how far its water has come, across and down, now, a step ago and next; for the picture how far from the seam; and how much of the winding reaches a place, Q14
static int16_t SIN[1025], SOFT[257], THREAD[128], STEEP[257], OUT_[1200], CURVE[768], LIM[257];
static int32_t* E;  // and for the picture how far along the print
static uint32_t INK[128], ph[6], rng_;
static int32_t U[UN], V[UN], sway[162], k_[4], want[4], bar_, row_, left_, side_ = 1, tap_, way_ = 1, half_, acc;
static Whirl w_[MOST];
static int32_t many_;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static int32_t root(int32_t v) {  // the whole square root
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= v) r += b;
  return r;
}
// the sine of an angle in 65536ths of a turn, Q14
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static int32_t rnd() {  // xorshift, 0 to 255
  rng_ ^= rng_ << 13;
  rng_ ^= rng_ >> 17;
  rng_ ^= rng_ << 5;
  return (rng_ >> 8) & 255;
}
static inline int32_t swing(int32_t i, int32_t e) { return sin16((int32_t)(ph[i] >> 16) + ((e * BEND[i]) >> 7)); }  // e is how far down the stream, 128ths of an LED
static inline int32_t seam(int32_t e) { return (swing(0, e) * 1152 + swing(1, e) * 512) >> 14; }                     // where it lies before any whirl

static void edges(int16_t* G) {  // one more place all round, on the slope the water has there
  for (int32_t j = 1, p = GW; j < GH - 1; j++, p += GW) G[p] = 2 * G[p + 1] - G[p + 2], G[p + GW - 1] = 2 * G[p + GW - 2] - G[p + GW - 3];
  for (int32_t i = 0, q = GN - GW; i < GW; i++, q++) G[i] = 2 * G[i + GW] - G[i + 2 * GW], G[q] = 2 * G[q - GW] - G[q - 2 * GW];
}
static inline int32_t along(const int16_t* g, const int16_t* k) { return (g[-1] * k[0] + g[0] * k[1] + g[1] * k[2]) >> 4; }
static inline int32_t curve(const int16_t* g, const int16_t* k, const int16_t* m) { return along(g - GW, k) * m[0] + along(g, k) * m[1] + along(g + GW, k) * m[2]; }

// One tick of the stream.
static void flow() {
  for (int32_t i = 0; i < 4; i++) ph[i] += (uint32_t)(BEND[i] * RISE * 512);
  bar_ = (bar_ + 1900) & 131071, row_ = (row_ + 1130) & 131071;
  left_ -= RISE * 32;
  if (left_ <= 0) {
    if (rnd() < 205) side_ = -side_;
    const int32_t g = side_ * (2048 + rnd() * 20), x = 131072 + seam(19200) * 32 + (rnd() - 128) * 320;
    if (many_ < MOST) w_[many_++] = {x, 614400, g, 0, 0, 0};
    left_ += 69632 + rnd() * 400;
  }
  for (int32_t i = 0; i < many_; i++) {
    Whirl& p = w_[i];
    p.u = p.v = 0;
    for (int32_t j = 0; j < many_; j++) {
      if (i == j) continue;
      const Whirl& q = w_[j];
      const int32_t dx = (p.x - q.x) >> 8, dy = (p.y - q.y) >> 8, t = q.f / (dx * dx + dy * dy + CORE + (CORE >> 1));
      p.u -= (t * dy) >> 8, p.v += (t * dx) >> 8;
    }
  }
  for (int32_t i = 0; i < many_; i++) {
    Whirl& p = w_[i];
    p.x += ((p.u * 179) >> 8) + (((131072 + seam(p.y >> 5) * 32 - p.x) * 546) >> 16);
    p.y += (p.v >> 1) - RISE * 32;
    p.f = ((p.g * SOFT[clip((548864 - p.y) / 640, 0, 256)]) >> 8) * PULL;
  }
  if (many_ && w_[0].y < -122880) {
    many_--;
    for (int32_t i = 0; i < many_; i++) w_[i] = w_[i + 1];
  }
  // The water takes a step every other tick, most of the panel in one and the rest in the next.
  for (int32_t j = half_ ? 37 : 0, end = half_ ? 65 : 37; j < end; j++) {
    const int32_t up = j & 1 ? UW : 0, rel = 14 + imax(0, j - 52) * 100;  // new water comes in at the foot
    int16_t *a2 = A2 + (j + 1) * GW + 1, *b2 = B2 + (j + 1) * GW + 1;
    const int32_t *u = U + (j >> 1) * UW, *v = V + (j >> 1) * UW;
    for (int32_t i = 0; i < 33; i++) {
      const int32_t q = i >> 1, on = i & 1;
      int32_t X = clip(i * 256 - ((u[q] + u[q + on] + u[q + up] + u[q + up + on] + 64) >> 7), 0, 8191), Y = clip(j * 256 - ((v[q] + v[q + on] + v[q + up] + v[q + up + on] + 64) >> 7) + RISE, 0, 16383);
      const int32_t n = (Y >> 9) * UW + (X >> 9), fx = (X & 511) >> 3, fy = (Y & 511) >> 3;  // how fast it goes half a step back
      const int32_t *un = U + n, *vn = V + n;
      const int32_t u0 = un[0] * 64 + (un[1] - un[0]) * fx, u1 = un[UW] * 64 + (un[UW + 1] - un[UW]) * fx, v0 = vn[0] * 64 + (vn[1] - vn[0]) * fx, v1 = vn[UW] * 64 + (vn[UW + 1] - vn[UW]) * fx;
      const int32_t du = (u0 + ((u1 - u0) >> 6) * fy + 512) >> 10, dv = (v0 + ((v1 - v0) >> 6) * fy + 512) >> 10;
      X = clip(i * 256 - du, 0, 8191) + 128, Y = clip(j * 256 - dv + RISE * 2, 0, 16383) + 128;
      const int32_t a = ((Y >> 8) + 1) * GW + (X >> 8) + 1;
      const int16_t *k = CURVE + (X & 255) * 3, *m = CURVE + (Y & 255) * 3;
      int32_t t = curve(A + a, k, m);
      a2[i] = (int16_t)(((t - (t >> 12) * rel + 32768) >> 16) - du);
      t = curve(B + a, k, m);
      b2[i] = (int16_t)(((t - (t >> 12) * rel + 32768) >> 16) - dv);
    }
  }
  if (half_) {
    edges(A2), edges(B2);
    int16_t* t = A0;
    A0 = A, A = A2, A2 = t, t = B0, B0 = B, B = B2, B2 = t;
    for (int32_t i = 0; i < UN; i++) U[i] = V[i] = 0;  // and how fast it goes in the next step
    for (int32_t i = 0; i < many_; i++) {
      const Whirl& p = w_[i];
      if (!p.f) continue;
      const int32_t px = p.x >> 8, py = p.y >> 8;
      int32_t *u = U, *v = V;
      for (int32_t j = 0; j < UH; j++) {
        const int32_t dy = j * 64 - py, dd = dy * dy + CORE;
        for (int32_t dx = -px, n = 0; n < UW; n++, dx += 64) {
          const int32_t t2 = p.f / (dx * dx + dd);
          *u++ -= (t2 * dy) >> 8, *v++ += (t2 * dx) >> 8;
        }
      }
    }
  }
  half_ ^= 1;
}

void setup() {
  if (!A) {
    A = (int16_t*)PFMem::alloc(GN * (8 * sizeof(int16_t) + sizeof(int32_t)));
    if (!A) return;
    B = A + GN, A0 = B + GN, B0 = A0 + GN, A2 = B0 + GN, B2 = A2 + GN, D = B2 + GN, WIND = D + GN, E = (int32_t*)(WIND + GN);
  }
  int16_t* const lots[6] = {A, B, A0, B0, A2, B2};
  for (int16_t* g : lots)
    for (int32_t i = 0; i < GN; i++) g[i] = 0;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int32_t k = 0; k < 2; k++)
    for (int64_t i = 0, t = 65536; i < 64; i++, t = (t * FADE[k]) >> 16) {
      uint32_t& q = INK[k ? 64 + i : 63 - i];
      q = 0;
      for (int32_t c = 0; c < 3; c++) q |= (uint32_t)mix(DEEP[k][c], NEAR_[k][c], (int32_t)(t >> 8)) << (16 - c * 8);
    }
  for (int64_t i = 0, t = 65536; i < 128; i++, t = (t * 63171) >> 16) THREAD[i] = (int16_t)(t >> 8);
  for (int32_t i = 0; i <= 256; i++) STEEP[i] = 1048576 / imax(256, i * 16), LIM[i] = (173 * 4096 + STEEP[i] - 1) / STEEP[i];
  for (int32_t i = 0; i < 1200; i++) OUT_[i] = root(i * 4096);
  for (int32_t i = 0; i < 256; i++) {  // a curve through three neighbours, Q10, by how far off the middle one in 256ths, and a quarter of the way to a straight line, so the water does not ring
    const int32_t f = i - 128;
    int16_t* k = CURVE + i * 3;
    k[0] = ((f * f - 256 * f) * 6 + imax(0, -f) * 1024) >> 10, k[2] = ((f * f + 256 * f) * 6 + imax(0, f) * 1024) >> 10;
    k[1] = 1024 - k[0] - k[2];
  }
  for (int32_t j = 0, p = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++, p++) {
      const int32_t X = i * 256 - 256 - 4032, Y = j * 256 - 256 - 8128, q = imax(0, 16384 - (root(X * X + Y * Y) * 128) / 74);
      WIND[p] = (q * q) >> 14;
    }
  bar_ = row_ = left_ = tap_ = acc = many_ = half_ = 0, side_ = way_ = 1, rng_ = START;
  for (int32_t i = 0; i < 6; i++) ph[i] = (uint32_t)rnd() << 24;
  for (int32_t i = 0; i < UN; i++) U[i] = V[i] = 0;
  for (int32_t i = 0; i < 330; i++) flow();  // the panel opens full
  fresh = true;
}

static void step() {
  for (int32_t i = 0; i < 4; i++) k_[i] += ((want[i] - k_[i]) * 90) >> 8;
  ph[4] += 4785000u, ph[5] += 1253000u;
  if (tap_ && ++tap_ > 126) tap_ = 0;
  flow();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &printK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &swayK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &seamsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &foldK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!A) return;
  const float kv[4] = {printK, swayK, seamsK, foldK};
  for (int32_t i = 0; i < 4; i++) want[i] = clip(PFMath::ifloor(kv[i] * 256.0f + 0.5f), i == 1 ? 0 : -256, i == 1 ? 1024 : 256) * 256;
  if (fresh) {
    fresh = false;
    rng_ = (rng_ ^ esp_random()) | 1u;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  }
  if (input.btnPressed[0]) tap_ = 1, way_ = -way_;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// The water at a place between four, halfway between two steps of it.
static inline int32_t at(const int16_t* g, const int16_t* h, int32_t fx, int32_t fy) {
  const int32_t a = g[0] + h[0], b = g[GW] + h[GW], m = a * 256 + (g[1] + h[1] - a) * fx, l = b * 256 + (g[GW + 1] + h[GW + 1] - b) * fx;
  return (m + ((l - m) >> 8) * fy) >> 9;
}

struct Look {
  int32_t near_, soon, waves, drops, many, thread, gap, per, join, half, fine;
};
static inline int32_t fold2(int32_t t) { return (t &= 131071) < 65536 ? t - 32768 : 98304 - t; }  // up and down again
// What is printed there, over nought in the one ink and under it in the other.
static inline int32_t shape(const Look& k, int32_t v, int32_t e) {
  int32_t o = v;
  if (k.soon < 256) {
    if (k.many) o = mix(v, (fold2(((v * k.per) >> 8) + 32768) * k.gap) >> 16, k.join);
    if (!k.soon) return o;
    o = clip(o, -k.near_, k.near_);
  }
  if (k.waves) return mix(o, fold2(e) >> 5, k.waves);
  const int32_t n = ((((e & 65535) - 32768) * 3840) >> 16) >> 2, h = ((((((v * 5041) >> 8) + ((e >> 16) & 1) * 32768) & 65535) - 32768) * 3328) >> 18;
  return mix(o, 1100 - OUT_[imin(1199, (n * n + h * h) >> 8)], k.drops);
}

// The panel, four LEDs at a time.
template <bool PRINT>
static void paint(const Look k) {
  for (int32_t y = 0; y < H_; y += 2) {
    const int16_t* d = D + ((y >> 1) + 1) * GW + 1;
    const int32_t* e = E + ((y >> 1) + 1) * GW + 1;
    for (int32_t x = 0; x < W_; x += 2, d++, e++) {
      const int32_t v0 = d[0], v1 = d[1], v2 = d[GW], v3 = d[GW + 1];
      int32_t f[4] = {v0, (v0 + v1) >> 1, (v0 + v2) >> 1, (v0 + v1 + v2 + v3) >> 2};
      if (PRINT) {
        const int32_t e0 = e[0], e1 = e[1], e2 = e[GW], e3 = e[GW + 1];
        f[0] = shape(k, f[0], e0), f[1] = shape(k, f[1], (e0 + e1) >> 1), f[2] = shape(k, f[2], (e0 + e2) >> 1), f[3] = shape(k, f[3], (e0 + e1 + e2 + e3) >> 2);
      }
      const int32_t gx = iabs(f[1] - f[0] + f[3] - f[2]), gy = iabs(f[2] - f[0] + f[3] - f[1]), rise = imin(256, (gx > gy ? gx + ((gy * 3) >> 3) : gy + ((gx * 3) >> 3)) >> 4), st = STEEP[rise], lim = LIM[rise];  // how steep the print is
      const int32_t w = (k.half * st) >> 12, dim = (w - k.fine + 112) * 3;                                                                                                                                  // too fine a print goes dark
      for (int32_t i = 0; i < 4; i++) {
        const int32_t v = f[i], n = iabs(v);
        const uint32_t ink = INK[clip((v < 0 ? v + ((v * k.drops) >> 7) : v) >> 6, -64, 63) + 64];
        int32_t r = ink >> 16, g = (ink >> 8) & 255, b = ink & 255;
        if (dim < 256) {
          const int32_t t = imax(0, dim);
          r = mix(24, r, t), g = mix(14, g, t), b = mix(6, b, t);
        }
        if (n < lim) {  // how many LEDs from the seam, 128ths, and where the print has blurred away there is none
          const int32_t t = (imin(128, 173 - ((n * st) >> 12)) * ((clip(w - 128, 0, 256) * clip((rise - 3) * 32, 0, 256)) >> 8)) >> 7;
          r = mix(r, SEAM[0], t), g = mix(g, SEAM[1], t), b = mix(b, SEAM[2], t);
        }
        if (k.thread) {
          const int32_t away = (n * st) >> 12, t = mix(256, away < 1024 ? THREAD[away >> 3] : 0, k.thread);
          if (!t) continue;
          r = (r * t) >> 8, g = (g * t) >> 8, b = (b * t) >> 8;
        }
        PFCanvas::setPixel(x + (i & 1), y + (i >> 1), r, g, b);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!A) return PFCanvas::present();
  const int32_t k1 = k_[0] >> 8, k2 = k_[1] >> 8, k3 = k_[2] >> 8, k4 = k_[3] >> 8;
  const int32_t print = iabs(k1), soon = imin(256, (print * (520 - print)) >> 8), waves = k1 < 0 ? soon : 0, drops = k1 > 0 ? soon : 0, near_ = mix(16384, 1664, imin(256, print * 3));  // the seam lets go of the far inks first
  const int32_t thread = imax(0, -k3), many = imax(0, k3), round = imax(0, -k4), fold = SOFT[clip(((k4 - 15) * 272) >> 8, 0, 256)];
  const int32_t curl = SOFT[imin(256, (k2 * 160) >> 8)], calm = 256 - curl, shift = 4352 - fold * 17, wide = imax(0, (k2 >> 1) - 256), narrow = 65536 / (256 + ((wide * 420) >> 8));
  for (int32_t i = 0; i < 162; i++) {
    const int32_t e = (i - 48) * 512;
    sway[i] = seam(e);
    if (calm) sway[i] += (((swing(1, e) * 1700) >> 14) * calm) >> 8;
    if (wide) sway[i] += (((swing(2, e) * 4096 + swing(3, e) * 896) >> 14) * wide) >> 8;
  }
  const int32_t gap = mix(8960, 2432, root(many * 256)), per = 16777216 / gap, join = imin(256, many * 4);  // from seam to seam
  const int32_t half = mix(mix(mix(4000, gap >> 1, join), 1024, waves), 1100, drops);                       // half of the narrowest thing in the print
  const int32_t fine = 176 + ((drops * 130) >> 8);                                                         // how narrow the print may get, 128ths of an LED
  const int32_t tap = tap_ ? (way_ * ((SOFT[imin(256, (tap_ * 256) / 30)] * SOFT[clip(((126 - tap_) * 256) / 90, 0, 256)]) >> 8) * 100000) >> 8 : 0;
  const int32_t wound = tap + ((round * (110100 + ((sin16((int32_t)(ph[4] >> 16)) * 41943) >> 14))) >> 8), turned = (round * (sin16((int32_t)(ph[5] >> 16)) * 2)) >> 8;
  const bool spun = wound != 0 || turned != 0, moved = spun || fold > 0;
  const int32_t less = (((curl * (256 - ((round * 192) >> 8))) >> 8) * (256 - ((waves * 110) >> 8))) >> 8;
  const int32_t bend = (int32_t)(ph[2] >> 16);
  const int16_t *Aa = half_ ? A : A0, *Ba = half_ ? B : B0;  // between two steps the picture is halfway
  for (int32_t j = 0; j < 65; j++)
    for (int32_t i = 0, p = (j + 1) * GW + 1; i < 33; i++, p++) {
      int32_t d = i * 256 - 4032, e = j * 256;  // where the water here came from, across and down
      if (!moved) {
        d += ((Aa[p] + A[p]) * less) >> 9, e += ((Ba[p] + B[p]) * less) >> 9;
      } else {
        int32_t X = d, Y = e - 8128;
        if (fold) X = iabs(X + shift) - shift - fold * 6, Y = shift * 2 - iabs(Y - shift * 2) - fold * 4;
        if (spun) {
          const int32_t a = (((wound >> 4) * WIND[p]) >> 10) + turned, c = sin16(a + 16384), n = sin16(a), t = (X * c - Y * n) >> 14;
          Y = (X * n + Y * c) >> 14, X = t;
        }
        d = X, e = Y + 8128;
        if (less) {
          const int32_t gx = clip(X + 4032, -256, 8447), gy = clip(Y + 8128, -256, 16639), q = ((gy >> 8) + 1) * GW + (gx >> 8) + 1, fx = gx & 255, fy = gy & 255;
          d += (at(Aa + q, A + q, fx, fy) * less) >> 8, e += (at(Ba + q, B + q, fx, fy) * less) >> 8;
        }
      }
      const int32_t s = clip((e >> 9) + 48, 0, 160), v = d - sway[s] - (((sway[s + 1] - sway[s]) * (e & 511)) >> 9);
      const int32_t o = wide ? (v * narrow) >> 8 : v;  // how far from the seam, before the whirls
      D[p] = o;
      if (print) E[p] = waves ? (e + (sin16(((o * 1252) >> 7) + bend) >> 5)) * 32 + bar_ : ((e * 4369) >> 8) + row_;
    }
  const Look look = {near_, soon, waves, drops, many, thread, gap, per, join, half, fine};
  if (many || print)
    paint<true>(look);
  else
    paint<false>(look);
  PFCanvas::present();
}
}  // namespace OfTwoMinds
