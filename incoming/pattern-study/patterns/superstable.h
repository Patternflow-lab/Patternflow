// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Superstable
// Author:  patternflow-lab
// Lineage: original, pattern round 767; the population rule of R. May (1976) with its growth switched in turn between settings and drawn by its Lyapunov exponent (M. Markus and B. Hess, 1989), from memory, here kept running instead of drawn once, with LEDs that lean on their neighbours a little
// Twin:    incoming/pattern-study/patterns/superstable.js (the JavaScript is the source of truth)
//
// The device's copy of Superstable, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Sixty times a second every LED moves its number four times and looks up
// four logarithms, all in whole numbers with no divide. The rows are worked on in
// three rows of fast memory, so each LED's numbers are read and written back once.
// The first frame runs 60 beats.
//
// Only the knobs are floats, and libm is never called. PFMem gives 64 KB for the
// LEDs' numbers. The light takes 9 KB, the logarithms and the sines 2 KB each.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_mem.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Superstable {
const char* NAME = "Superstable";
const char* const KNOB_LABELS[4] = {"Unrest", "Order", "Tilt", "Bend"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, N_ = W_ * H_;
constexpr int32_t MID[3] = {13824, 13652, 12906}, ACROSS[3] = {6014, -3832, -797}, DOWN[3] = {-1313, -588, -7033}, DEEP[3] = {3690, 6039, -1194};  // the three settings in the middle of the panel, a quarter of the growth in 16384ths, and how much each changes from one LED to the next across, down and into the cut, in 256ths of that
constexpr int32_t SWING[3] = {199, 352, 608}, RATE[3] = {6224590, 7535030, 4936744};  // how far the cut drifts in, across and down, in sixteenths of an LED, and how much of a turn it makes in a beat
constexpr int32_t CURVE = 130, LEAN = 163, HEAR = 104;  // what the knobs come to at their ends, and how much an LED leans on the four round it
constexpr uint8_t ORDER[20] = {0, 2, 1, 1, 0, 2, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 1, 1, 2, 2};  // which setting each of the four moves of a beat takes, for each whole number of knob 2
constexpr int32_t BEAT = 33333, FULL = 1 << 30, HALF = 32768, OTHER = 13107, LOST = 5500, QUICK = 12, REST = 15;  // thirty beats a second, the two numbers a tap starts them from, how unsettled it leaves them, how long the light keeps up after a knob has turned, and how long a tap has to be waited for
constexpr uint8_t INK[42] = {  // six steps of light and the grain in the dark, for the LEDs that settled the one way and for the other
  0, 0, 0, 44, 0, 20, 140, 0, 50, 240, 40, 90, 255, 170, 170, 255, 246, 240, 80, 5, 38,
  0, 0, 0, 0, 24, 34, 0, 80, 100, 20, 160, 176, 160, 232, 230, 244, 255, 254, 5, 48, 68,
};
constexpr int32_t LOW_[4] = {-256, 0, -256, -256}, HIGH_[4] = {256, 1024, 256, 256};

float unrestK = 0.0f, orderK = 2.0f, tiltK = 0.0f, bendK = 0.06f;  // where the Lab opens them

static uint16_t *x_ = nullptr, *m_ = nullptr;  // each LED's number, and where it stands when a beat begins
static int16_t *e_ = nullptr, *was_ = nullptr;  // how settled it is, below nothing when it is, and what the last beat said of it
static uint32_t tint[1152][2];
static int16_t ln_[4002], grow_[1024], sin_[1024];
static int32_t rows[3][W_ + 2], k_[4], ph[3], us = 0, quick = 0, rest = 0;
static bool first = true, from = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }

static int32_t log512(uint32_t m) {  // 512 times the natural logarithm
  int32_t l = 15, f = 0;
  while (m < 32768) m *= 2, l--;
  if (m >= 65536) m >>= 1, l++;
  for (int32_t b = 0; b < 10; b++) {
    m = (m * m) >> 15, f *= 2;
    if (m >= 65536) m >>= 1, f++;
  }
  return ((l * 1024 + f) * 355) >> 10;
}

void setup() {
  if (!x_) x_ = (uint16_t*)PFMem::alloc(N_ * 4 * sizeof(uint16_t));
  if (!x_) return;
  m_ = x_ + N_, e_ = (int16_t*)(m_ + N_), was_ = e_ + N_;
  for (int32_t i = 0; i < 4002; i++) ln_[i] = (int16_t)(i ? log512(i < 1024 ? i : i < 1984 ? (i - 960) * 16 : (i - 1952) * 512) - 7100 : -7460);  // of a number out of 1048576: the first 1024 are the numbers themselves, then they are 16 apart, then 512
  for (int32_t i = 0; i < 1024; i++) grow_[i] = (int16_t)(i ? 8 * log512(i) - 22720 : -22720);  // and what the four settings add to it
  for (int32_t i = 0; i <= 256; i++) { const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; sin_[i] = sin_[512 - i] = (int16_t)v, sin_[512 + i] = sin_[(1024 - i) & 1023] = (int16_t)-v; }
  for (int32_t i = 0; i < 3; i++) ph[i] = (int32_t)esp_random();
  for (int32_t i = 0; i < 1152; i++) {  // the light of an LED by how settled it is, and past 768 the grain of the ones that are not
    const int32_t v = (768 - i) * 64, t = v > 0 ? clip(v * 1434 / (9000 + v), 0, 1279) : clip(-v >> 5, 0, 256), j = v > 0 ? (t >> 8) * 3 : 18, f = t & 255;
    for (int32_t n = 0; n < 2; n++) {
      uint32_t c = 0;
      for (int32_t z = 2; z >= 0; z--) { const int32_t p = n * 21 + j + z; c = (c << 8) | (uint32_t)(v > 0 ? (INK[p] * (256 - f) + INK[p + 3] * f) >> 8 : (INK[p] * t) >> 8); }
      tint[i][n] = c;
    }
  }
  for (int32_t i = 0; i < N_; i++) x_[i] = HALF, m_[i] = 0, e_[i] = was_[i] = 0;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  us = quick = rest = 0, first = true, from = false;
}

struct Move { int32_t a, by, more; };  // a setting along a row, how much the next LED adds to it and how much that grows
template <bool CLIP> static inline int32_t most(int32_t a) { const int32_t r = a >> 12; return CLIP && r > 16380 ? 16380 : r; }
static inline int32_t firm(uint32_t a, uint32_t b) { const uint32_t p = (uint32_t)(((uint64_t)(a >> 4) * (b >> 4)) >> 32), q = (p >> 4) + 960, t = (p >> 9) + 1952, m = p < q ? p : q; return ln_[m < t ? m : t]; }

template <bool CLIP> static void row(const Move* at, const uint16_t* x, uint16_t* m, int16_t* e, int16_t* was, int32_t* now, int32_t keep) {
  int32_t a = at[0].a, b = at[1].a, g = at[2].a, w = at[3].a, da = at[0].by, db = at[1].by, dg = at[2].by, dw = at[3].by;
  const int32_t aa = at[0].more, ba = at[1].more, ga = at[2].more, wa = at[3].more;
  for (int32_t q = 0; q < W_; q++) {
    const uint32_t old = x[q], r0 = most<CLIP>(a), r1 = most<CLIP>(b), r2 = most<CLIP>(g), r3 = most<CLIP>(w);
    const uint32_t w0 = old * (65536 - old), z1 = ((w0 >> 14) * r0) >> 14, w1 = z1 * (65536 - z1), z2 = ((w1 >> 14) * r1) >> 14, w2 = z2 * (65536 - z2), z3 = ((w2 >> 14) * r2) >> 14, w3 = z3 * (65536 - z3);
    const int32_t sum = firm(FULL - w0, FULL - w1) + firm(FULL - w2, FULL - w3) + grow_[(r0 + r1 + r2 + r3) >> 6], f = e[q];  // how much a push grows or dies in the four moves
    now[q] = ((w3 >> 14) * r3) >> 14, m[q] = (uint16_t)(m[q] + (((int32_t)old - m[q]) >> 4));
    e[q] = (int16_t)(f + ((sum + was[q] - f) >> (keep + (f > 0)))), was[q] = (int16_t)sum;  // with the beat before, for the ones that take two to come round. The ones that settle nowhere take longer to change, so the dark stays quiet
    a += da, b += db, g += dg, w += dw, da += aa, db += ba, dg += ga, dw += wa;
  }
}

static void beat() {
  const int32_t keep = quick ? 3 : 4;
  if (quick) quick--;
  if (rest) rest--;
  int32_t go[3], c[3], u[3], v[3], cc[4], uu[4], vv[4], bb[4];
  for (int32_t i = 0; i < 3; i++) go[i] = (sin_[(uint32_t)ph[i] >> 22] * SWING[i]) >> 14, ph[i] = (int32_t)((uint32_t)ph[i] + (uint32_t)RATE[i]);
  const int32_t more = k_[0] < 0 ? k_[0] * 4 : k_[0] * 2, lean = (k_[2] * LEAN) >> 8, si = sin_[lean & 1023], co = sin_[(lean + 256) & 1023], bend = (k_[3] - 15) * CURVE;
  for (int32_t i = 0; i < 3; i++) {
    u[i] = (ACROSS[i] * co + DEEP[i] * si) >> 14, v[i] = (DOWN[i] * co + DEEP[i] * si) >> 14;
    c[i] = (MID[i] + more) * 256 + ((DEEP[i] * go[0] + ACROSS[i] * go[1] + DOWN[i] * go[2]) >> 4) ;
  }
  const int32_t at = (k_[1] >> 8 > 3 ? 3 : k_[1] >> 8) * 4, f = k_[1] - at * 64;
  for (int32_t n = 0; n < 4; n++) {  // the setting of each of the four moves, part of the way from one order to the next
    const int32_t i = ORDER[at + n], j = ORDER[at + n + 4], g = 256 - f;
    cc[n] = (c[i] * g + c[j] * f) >> 8, uu[n] = (u[i] * g + u[j] * f) >> 8, vv[n] = (v[i] * g + v[j] * f) >> 8, bb[n] = (((DEEP[i] * g + DEEP[j] * f) >> 8) * bend) >> 15;
  }
  int32_t *up = rows[0] + 1, *mid = rows[1] + 1, *now = rows[2] + 1;
  uint16_t *x = x_, *m = m_, *out = x_;
  int16_t *e = e_, *was = was_;
  for (int32_t y = 0; y <= H_; y++) {
    if (y < H_) {
      const int32_t d = y - 64, dy = d * d * 11;
      Move at[4];
      int32_t high = 0;
      for (int32_t n = 0; n < 4; n++) {
        const int32_t b = bb[n], u = uu[n] * 16, a = (cc[n] + vv[n] * d) * 16 - 32 * u - ((b * dy) >> 5) + b * 1024, z = a + 63 * u, top = (a > z ? a : z) + (b < 0 ? -b * 1024 : 0);
        at[n] = {a, u - b * 63, b * 2};
        if (top > high) high = top;
      }
      if (high >> 12 > 16380) row<true>(at, x, m, e, was, now, keep);
      else row<false>(at, x, m, e, was, now, keep);
      x += W_, m += W_, e += W_, was += W_;
      now[-1] = now[0], now[64] = now[63];
    }
    if (y) {  // and each leans a little on the ones round it, a row behind
      const int32_t *below = y < H_ ? now : mid, *above = y > 1 ? up : mid;
      for (int32_t q = 0; q < W_; q++) out[q] = (uint16_t)((mid[q] * 4 + above[q] + mid[q - 1] + mid[q + 1] + below[q]) >> 3);
      out += 64;
    }
    int32_t* const t = up;
    up = mid, mid = now, now = t;
  }
}

void update(float dt, const InputFrame& input) {
  if (!x_) return;
  float* const knob[4] = {&unrestK, &orderK, &tiltK, &bendK};
  for (int i = 0; i < 4; i++) {
    const float lo = i == 1 ? 0.0f : -1.0f, hi = i == 1 ? 4.0f : 1.0f;
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    const int32_t w = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]), d = w - k_[i], s = d / 6;
    k_[i] = first ? w : k_[i] + (s ? s : d > 0 ? 1 : d < 0 ? -1 : 0);
    if (d) quick = QUICK;
  }
  if (first) {
    first = false;
    for (int32_t i = 0; i < 60; i++) beat();
  }
  if (input.btnPressed[0] && !rest) {
    from = !from, quick = 0, rest = REST;
    for (int32_t i = 0; i < N_; i++) x_[i] = (uint16_t)(from ? OTHER : HALF), e_[i] = (int16_t)LOST;
  }
  us += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (us >= BEAT) us -= BEAT, beat();
}

void draw() {
  if (!x_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const uint16_t* m = m_;
  const int16_t* e = e_;
  for (int32_t y = 0; y < H_; y++) {
    for (int32_t x = 0; x < W_; x++, m++, e++) {
      const uint32_t* const t = tint[clip((*e + 24576) >> 5, 0, 1151)];
      const uint32_t h = (uint32_t)clip(((*m - 20000) * 9) >> 10, 0, 256), a = t[0], b = t[1], c = a & 0xff00ff, f = a >> 8 & 255;  // which of the two ways it settled is where it stands when the beat begins
      const uint32_t rb = (c + ((((b & 0xff00ff) - c) * h) >> 8)) & 0xff00ff, g = f + ((((b >> 8 & 255) - f) * h) >> 8);
      PFCanvas::setPixel(x, y, (uint8_t)rb, (uint8_t)g, (uint8_t)(rb >> 16));
    }
  }
  PFCanvas::present();
}
}  // namespace Superstable
