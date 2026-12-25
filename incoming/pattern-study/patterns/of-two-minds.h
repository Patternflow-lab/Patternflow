// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Of Two Minds
// Author:  patternflow-lab
// Lineage: original, pattern round 711; a stream with whirls riding up it, where every other LED knows how far its water has come, and the print is looked up where the water came from
// Twin:    incoming/pattern-study/patterns/of-two-minds.js (the JavaScript is the source of truth)
//
// The device's copy of Of Two Minds, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 30 a second, moves up to ten whirls,
// each pulled by the others. The water is worked out at every other LED, 33 by
// 65, and takes a step every other tick: rows 0 to 36 in one tick and 37 to 64
// in the next, where the whirls' pull is added up again too, on a grid of 17 by
// 33 with one division for each whirl and grid point. A place looks a step down
// the stream and draws a curve through nine neighbours, for two numbers. A
// frame works the print out at the same places and spreads it over four LEDs at
// a time with additions alone. Four LEDs far from any seam are ink straight
// from a table, and the others take the same sums whether the seam is on them
// or not, because a guess gone wrong costs more than the sums. No libm, no
// division for an LED, and nothing is allocated after setup(), which runs 330
// ticks so that the panel opens full.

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
constexpr int32_t PULL = 40000;                    // how hard a whirl turns the water round it
constexpr int32_t CORE = 14592;                    // a whirl turns as one piece out to the root of this, 256ths of an LED squared
constexpr int32_t START = -779651905;               // the opening's chances, always the same
static const int16_t BEND[4] = {262, 560, 1640, 410};  // the four swings of the seam, 65536 to a turn for each LED of the stream
static const int16_t NEAR_[2][3] = {{214, 104, 30}, {78, 156, 126}}, DEEP[2][3] = {{7, 2, 0}, {6, 54, 54}}, SEAM[3] = {255, 230, 184};  // the two inks beside the seam and far from it, and the seam
static const int32_t FADE[2] = {61200, 63700};  // how each ink sinks in half an LED, 65536ths

float printK = 0.0f, swayK = 2.0f, seamsK = 0.0f, foldK = 0.06f;  // where the Lab opens them

struct Whirl {
  int32_t x, y, g, f, u, v;
};
static int16_t *A = nullptr, *B, *A0, *B0, *A2, *B2, *PU, *PV, *F, *WIND;  // how far its water has come, across and down, now, a step ago and next; how far it went in the last step; the print, over nought in the one ink and under it in the other; and how much of the winding reaches a place, Q14
static int16_t SIN[1025], SOFT[257], THREAD[64], STEEP[257], OUT_[1600], CURVE[768], LIM[257], FINE[5121];
static uint32_t INK[128], dye[128], ph[6], rng_;
static int32_t U[UN], V[UN], sway[162], O[66], k_[4], want[4], bar_, row_, left_, side_ = 1, tap_, way_ = 1, half_, acc;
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
    const int32_t rel = 14 + imax(0, j - 52) * 100;  // new water comes in at the foot
    int16_t *a2 = A2 + (j + 1) * GW + 1, *b2 = B2 + (j + 1) * GW + 1, *pu = PU + (j + 1) * GW + 1, *pv = PV + (j + 1) * GW + 1;
    for (int32_t i = 0; i < 33; i++) {
      int32_t X = clip(i * 256 - (pu[i] >> 1), 0, 8191), Y = clip(j * 256 - (pv[i] >> 1) + RISE, 0, 16383);
      const int32_t n = (Y >> 9) * UW + (X >> 9), fx = (X & 511) >> 3, fy = (Y & 511) >> 3;  // how fast it goes half a step back
      const int32_t *un = U + n, *vn = V + n;
      const int32_t u0 = un[0] * 64 + (un[1] - un[0]) * fx, u1 = un[UW] * 64 + (un[UW + 1] - un[UW]) * fx, v0 = vn[0] * 64 + (vn[1] - vn[0]) * fx, v1 = vn[UW] * 64 + (vn[UW + 1] - vn[UW]) * fx;
      const int32_t du = (u0 + ((u1 - u0) >> 6) * fy + 512) >> 10, dv = (v0 + ((v1 - v0) >> 6) * fy + 512) >> 10;
      pu[i] = du, pv[i] = dv;
      X = clip(i * 256 - du, 0, 8191) + 128, Y = clip(j * 256 - dv + RISE * 2, 0, 16383) + 128;
      const int32_t a = ((Y >> 8) + 1) * GW + (X >> 8) + 1;
      const int16_t *k = CURVE + (X & 255) * 3, *m = CURVE + (Y & 255) * 3;
      const int32_t kw = k[0], ke = k[1], kn = m[0], ks = m[1], own = 1024 - kw - ke - kn - ks, slant = (k[2] * m[2]) >> 8;
      const int16_t* g = A + a;
      int32_t t = g[0] * own + g[-1] * kw + g[1] * ke + g[-GW] * kn + g[GW] * ks + (g[-GW - 1] + g[GW + 1] - g[-GW + 1] - g[GW - 1]) * slant;
      a2[i] = (int16_t)(((t - (t >> 12) * rel + 512) >> 10) - du);
      g = B + a;
      t = g[0] * own + g[-1] * kw + g[1] * ke + g[-GW] * kn + g[GW] * ks + (g[-GW - 1] + g[GW + 1] - g[-GW + 1] - g[GW - 1]) * slant;
      b2[i] = (int16_t)(((t - (t >> 12) * rel + 512) >> 10) - dv);
    }
  }
  if (half_) {
    edges(A2), edges(B2);
    int16_t* t = A0;
    A0 = A, A = A2, A2 = t, t = B0, B0 = B, B = B2, B2 = t;
    for (int32_t i = 0; i < GN; i++) A2[i] = (A0[i] + A[i]) >> 1, B2[i] = (B0[i] + B[i]) >> 1;  // the picture is halfway between two steps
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
    A = (int16_t*)PFMem::alloc(GN * 10 * sizeof(int16_t));
    if (!A) return;
    B = A + GN, A0 = B + GN, B0 = A0 + GN, A2 = B0 + GN, B2 = A2 + GN, PU = B2 + GN, PV = PU + GN, F = PV + GN, WIND = F + GN;
  }
  int16_t* const lots[8] = {A, B, A0, B0, A2, B2, PU, PV};
  for (int16_t* g : lots)
    for (int32_t i = 0; i < GN; i++) g[i] = 0;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i < 5121; i++) FINE[i] = sin16(i * 16);  // four times as fine, to turn every place by
  for (int32_t i = 0; i <= 256; i++) SOFT[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int32_t k = 0; k < 2; k++)
    for (int64_t i = 0, t = 65536; i < 64; i++, t = (t * FADE[k]) >> 16) {
      uint32_t& q = INK[k ? 64 + i : 63 - i];
      q = 0;
      for (int32_t c = 0; c < 3; c++) q |= (uint32_t)mix(DEEP[k][c], NEAR_[k][c], (int32_t)(t >> 8)) << (16 - c * 8);
    }
  for (int64_t i = 0, t = 65536; i < 24; i++, t = (t * 48900) >> 16) THREAD[i] = (int16_t)(t >> 8);
  for (int32_t i = 0; i <= 256; i++) STEEP[i] = 1048576 / imax(256, i * 16), LIM[i] = (173 * 4096 + STEEP[i] - 1) / STEEP[i];
  for (int32_t i = 0; i < 1600; i++) OUT_[i] = root(i * 4096);
  for (int32_t i = 0; i < 256; i++) {  // what the neighbours on either side count for in a curve through three places, Q10, by how far off the middle one in 256ths, and half the way to a straight line, so the water does not ring
    const int32_t f = i - 128;
    int16_t* k = CURVE + i * 3;
    k[0] = ((f * f - 256 * f) * 4 + imax(0, -f) * 2048) >> 10, k[1] = ((f * f + 256 * f) * 4 + imax(0, f) * 2048) >> 10, k[2] = f;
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

// The water at a place between four.
static inline int32_t at(const int16_t* g, int32_t fx, int32_t fy) {
  const int32_t m = g[0] * 256 + (g[GW] - g[0]) * fy, l = g[1] * 256 + (g[GW + 1] - g[1]) * fy;
  return (m + ((l - m) >> 8) * fx) >> 8;
}
static inline int32_t zig(int32_t t) { return (t &= 131071) < 65536 ? t - 32768 : 98304 - t; }  // up and down again

// One LED of ink alone, and one the seam may be on. Four in a row and no turnings, since those cost more than the sums.
static inline void plain(int32_t x, int32_t y, int32_t v) {
  const uint32_t ink = dye[clip(v >> 6, -64, 63) + 64];
  PFCanvas::setPixel(x, y, ink >> 16, (ink >> 8) & 255, ink & 255);
}
struct Cell {
  int32_t st, dim, line;
};
static inline void seamed(int32_t x, int32_t y, int32_t v, const Cell& c) {
  const uint32_t ink = dye[clip(v >> 6, -64, 63) + 64];
  const int32_t t = (clip(173 - ((iabs(v) * c.st) >> 12), 0, 128) * c.line) >> 7;  // how many LEDs from the seam, 128ths
  const int32_t r = ((int32_t)(ink >> 16) * c.dim) >> 8, g = ((int32_t)((ink >> 8) & 255) * c.dim) >> 8, b = ((int32_t)(ink & 255) * c.dim) >> 8;
  PFCanvas::setPixel(x, y, mix(r, SEAM[0], t), mix(g, SEAM[1], t), mix(b, SEAM[2], t));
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
  const int32_t lost = ((imax(join, waves) * (256 - drops)) >> 8) - drops;  // and which ink closes over what is too fine
  const int32_t fine = 176 + ((drops * 130) >> 8);                                                         // how narrow the print may get, 128ths of an LED
  const int32_t tap = tap_ ? (way_ * ((SOFT[imin(256, (tap_ * 256) / 30)] * SOFT[clip(((126 - tap_) * 256) / 90, 0, 256)]) >> 8) * 100000) >> 8 : 0;
  const int32_t wound = tap + ((((round * (256 - ((soon * 130) >> 8))) >> 8) * (110100 + ((sin16((int32_t)(ph[4] >> 16)) * 41943) >> 14))) >> 8), turned = (round * (sin16((int32_t)(ph[5] >> 16)) * 2)) >> 8;
  const bool spun = wound != 0 || turned != 0, moved = spun || fold > 0;
  const int32_t less = (((curl * (256 - ((round * 192) >> 8))) >> 8) * (256 - ((waves * 110) >> 8))) >> 8;
  const int32_t bend = (int32_t)(ph[2] >> 16);
  const int16_t *Aa = half_ ? A : A2, *Ba = half_ ? B : B2;
  static int32_t across[33], ra[GW], rb[GW];
  if (moved && !spun)  // only folded, so a row of the panel is still a row of the water
    for (int32_t i = 0; i < 33; i++) across[i] = iabs(i * 256 - 4032 + shift) - shift - fold * 6;
  for (int32_t j = 0; j < 65; j++) {
    int32_t down = 0;
    if (moved && !spun) {
      down = shift * 2 - iabs(j * 256 - 8128 - shift * 2) - fold * 4 + 8128;
      const int32_t gy = clip(down, -256, 16639), fy = gy & 255;
      const int16_t *ga = Aa + ((gy >> 8) + 1) * GW, *gb = Ba + ((gy >> 8) + 1) * GW;
      for (int32_t i = 0; i < GW; i++) ra[i] = ga[i] * 256 + (ga[i + GW] - ga[i]) * fy, rb[i] = gb[i] * 256 + (gb[i + GW] - gb[i]) * fy;
    }
    for (int32_t i = 0, p = (j + 1) * GW + 1; i < 33; i++, p++) {
      int32_t d = i * 256 - 4032, e = j * 256;  // where the water here came from, across and down
      if (!moved) {
        d += (Aa[p] * less) >> 8, e += (Ba[p] * less) >> 8;
      } else if (!spun) {
        const int32_t gx = clip(across[i] + 4032, -256, 8447), q = (gx >> 8) + 1, fx = gx & 255;
        d = across[i] + ((((ra[q] + ((ra[q + 1] - ra[q]) >> 8) * fx) >> 8) * less) >> 8), e = down + ((((rb[q] + ((rb[q + 1] - rb[q]) >> 8) * fx) >> 8) * less) >> 8);
      } else {
        int32_t X = d, Y = e - 8128;
        if (fold) X = iabs(X + shift) - shift - fold * 6, Y = shift * 2 - iabs(Y - shift * 2) - fold * 4;
        const int32_t a = (((((wound >> 4) * WIND[p]) >> 10) + turned) >> 4) & 4095, c = FINE[a + 1024], n = FINE[a], t = (X * c - Y * n) >> 14;
        Y = (X * n + Y * c) >> 14, X = t;
        d = X, e = Y + 8128;
        if (less) {
          const int32_t gx = clip(X + 4032, -256, 8447), gy = clip(Y + 8128, -256, 16639), q = ((gy >> 8) + 1) * GW + (gx >> 8) + 1, fx = gx & 255, fy = gy & 255;
          d += (at(Aa + q, fx, fy) * less) >> 8, e += (at(Ba + q, fx, fy) * less) >> 8;
        }
      }
      const int32_t s = clip((e >> 9) + 48, 0, 160), v = d - sway[s] - (((sway[s + 1] - sway[s]) * (e & 511)) >> 9);
      const int32_t o = wide ? (v * narrow) >> 8 : v;  // how far from the seam, before the whirls
      int32_t f = o, thin = 0;
      if (many || print) {  // drawn out too fine a print goes away, instead of breaking up
        int32_t *lo = O + i, *le = O + 33 + i;
        if (!j) *lo = o, *le = e;
        const int32_t l = i ? -1 : 0, a = imax(imax(iabs(o - lo[l]), iabs(e - le[l])), imax(iabs(o - *lo), iabs(e - *le))) - 480;
        thin = (clip(a, 0, 2048) * lost) >> 8;
        *lo = o, *le = e;
      }
      if (soon < 256) {
        if (many) f = mix(o, (zig(((o * per) >> 8) + 32768) * gap) >> 16, join);
        if (print) f = clip(f, -near_, near_);
      }
      if (waves) f = mix(f, zig((e + (sin16(((o * 1252) >> 7) + bend) >> 5)) * 32 + bar_) >> 5, waves);
      if (drops) {
        const int32_t t = ((e * 3641) >> 8) + row_, n = (((t & 65535) - 32768) * 4608) >> 18, m = (((o * 16 + ((t >> 16) & 1) * 32768) & 65535) - 32768) >> 6;
        f = mix(f, 1184 - OUT_[imin(1599, (n * n + m * m) >> 8)], drops);
      }
      F[p] = (int16_t)clip(f + thin, -32000, 32000);
    }
  }
  for (int32_t i = 0; i < 128; i++) {  // the inks for this frame, only a glow by the seam when they go out, and what the panel would not show is black
    const int32_t n = i < 64 ? 63 - i : i - 64, t = mix(256, THREAD[n], thread);
    const uint32_t c = i < 64 ? INK[63 - imin(63, n + ((n * drops) >> 7))] : INK[i];
    const int32_t r = ((int32_t)(c >> 16) * t) >> 8, g = ((int32_t)((c >> 8) & 255) * t) >> 8, b = ((int32_t)(c & 255) * t) >> 8;
    dye[i] = imax(r, imax(g, b)) < 14 ? 0 : ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
  }
  int32_t dark = 64;  // and from where on there is nothing on the ember's side
  while (dark && !dye[64 - dark]) dark--;
  dark = dark < 64 ? -(dark << 6) - 1 : -40000;
  for (int32_t y = 0; y < H_; y += 2) {
    const int16_t* p = F + ((y >> 1) + 1) * GW + 1;
    for (int32_t x = 0; x < W_; x += 2, p++) {  // four LEDs at a time
      const int32_t v0 = p[0], v1 = p[1], v2 = p[GW], v3 = p[GW + 1], f0 = v0, f1 = (v0 + v1) >> 1, f2 = (v0 + v2) >> 1, f3 = (v0 + v1 + v2 + v3) >> 2;
      const int32_t gx = iabs(f1 - f0 + f3 - f2), gy = iabs(f2 - f0 + f3 - f1), rise = imin(256, (imax(gx, gy) + ((imin(gx, gy) * 3) >> 3)) >> 4), lim = LIM[rise];  // how steep the print is
      const int32_t least = imin(imin(v0, v1), imin(v2, v3)), most = imax(imax(v0, v1), imax(v2, v3));
      if (least >= lim || most <= -lim) {  // nothing here but ink
        if (most <= dark) continue;
        plain(x, y, f0), plain(x + 1, y, f1), plain(x, y + 1, f2), plain(x + 1, y + 1, f3);
        continue;
      }
      const int32_t st = STEEP[rise], w = (half * st) >> 12, dim = least > 0 || most < 0 ? 256 : clip((w - fine + 128) * 2, 0, 256), line = (clip(w - fine + 48, 0, 256) * clip((rise - 2) * 64, 0, 256)) >> 8;  // too fine a print goes dark, and where it has blurred away there is no seam
      const Cell c = {st, dim, line};
      seamed(x, y, f0, c), seamed(x + 1, y, f1, c), seamed(x, y + 1, f2, c), seamed(x + 1, y + 1, f3, c);
    }
  }
  PFCanvas::present();
}
}  // namespace OfTwoMinds
