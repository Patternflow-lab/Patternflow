// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sheer
// Author:  patternflow-lab
// Lineage: original, pattern round 680; the cloth is a damped wave equation with a pull back to rest (Klein-Gordon) on 48 threads by 65 rows, and its brightness is the caustic of a projected sheet, the light each strip carries over the width it covers
// Twin:    incoming/pattern-study/patterns/sheer.js (the JavaScript is the source of truth)
//
// The device's copy of Sheer, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves the 48 x 65 nodes of
// the cloth once: five reads, four multiplies and a shift each, and a multiply
// more on the rows a breath of air is pushing. A row of the picture places 48
// threads, three multiplies each, and lays the 47 strips of light between them.
// Each thread writes down one jump, the light of the strip it begins less that
// of the strip it ends, and one running sum along the row fills every strip at
// once, so the cost does not grow as the sheet opens. The sum is exact, so an
// edge moves by 256ths of an LED. An LED under the sheet takes a three-tap blur
// of the sums and two table reads. The dark is left as setFrame() cleared it.
// setup() builds the sine, the fade, the reciprocals and the two colour tables,
// and runs the first eight seconds of the cloth. PFMem gives the 24.4 KB the
// cloth stands in. No libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Sheer {
const char* NAME = "Sheer";
const char* const KNOB_LABELS[4] = {"Folds", "Stir", "Twist", "Gather"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t T = 48, R = 65;  // threads across the sheet, rows down it, a row every two LEDs
constexpr int32_t TICK = 16667;    // microseconds, 60 ticks a second
constexpr int32_t NG = 8;          // breaths of air at once
constexpr int32_t NL = 640;        // thicknesses of light told apart: to ten layers, in 64ths
constexpr int32_t FAR_ = 180 * 65536;
static const uint32_t WARM[6] = {0x000000, 0x2c100a, 0x7c341a, 0xd2743a, 0xfab876, 0xffe2ba};
static const uint32_t COOL[6] = {0x000000, 0x081228, 0x163868, 0x3870a8, 0x76aad2, 0xbad6e8};
// e to the minus z squared, z in sixteenths, Q14
static const int16_t BELL[66] = {16384, 16320, 16130, 15818, 15391, 14860, 14235, 13530, 12760, 11940, 11086, 10213, 9335, 8467, 7619, 6803, 6027, 5298, 4621, 3999, 3434, 2926, 2474, 2075, 1727, 1426, 1168, 950, 766, 613, 487, 384, 300, 233, 179, 137, 104, 78, 58, 43, 32, 23, 17, 12, 9, 6, 4, 3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};

struct Breath {
  int32_t n, d, rate, amp;
  int16_t gy[R], m[T];
};

float foldsK = 0.0f, stirK = 2.0f, twistK = 0.0f, gatherK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
static int16_t EDGE[H], WAIST[H], SPIN[H];
static int32_t RCP[1024];
static uint32_t HOT[NL], COLD[NL];
static int16_t WW[T], WC[T];
static Breath G[NG];
static int32_t *x = nullptr, *o = nullptr;  // the cloth now and a tick ago, Q16 LEDs from rest
static int32_t S[T], A[W + 2], B[W + 2];
static uint32_t ph[8], rs = 1;
static int32_t acc = 0, next_ = 0, folds = -999, k1 = 0, k2 = 512, k3 = 0, k4 = 0;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
// the bell at z in Q12
static inline int32_t bell(int32_t z) { return z >= 16384 ? 0 : BELL[z >> 8] + (((BELL[(z >> 8) + 1] - BELL[z >> 8]) * (z & 255)) >> 8); }
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}
static uint32_t pot(const uint32_t* P, int32_t l) {
  const int32_t k = imin(4, l / 204), f = l - 204 * k;
  uint32_t c = 0;
  for (int32_t s = 16; s >= 0; s -= 8) {
    const int32_t a = (P[k] >> s) & 255, b = (P[k + 1] >> s) & 255;
    c |= (uint32_t)(a + (b - a) * f / 204) << s;
  }
  return c;
}

// A breath of air: so many ticks long, centred on a row, so wide, so strong, pushing the threads in one of three shapes.
static void breath(int32_t d, int32_t row, int32_t wide, int32_t push, int32_t n, int32_t side, int32_t skew) {
  Breath* b = &G[0];
  for (int32_t g = 0; g < NG; g++)
    if (G[g].d - G[g].n < b->d - b->n) b = &G[g];  // the one that has least left to blow
  b->n = 0;
  b->d = d;
  b->rate = 8388608 / d;
  b->amp = (push * 34953) / (16 * d);
  for (int32_t y = 0; y < R; y++) {
    const int32_t dy = y * 256 - row;
    b->gy[y] = bell(imin(16384, ((dy < 0 ? -dy : dy) * 4096) / wide));
  }
  for (int32_t i = 0; i < T; i++) {
    const int32_t u = 2 * i - 47, v = sin16(u * 349 * (1 + n)) + ((skew * sin16(u * (523 * n + 418) + 16384)) >> 8);
    b->m[i] = side ? v : -v;
  }
}
// which way the sheet faces on a row of the panel, in 65536ths of a turn
static int32_t facing(int32_t y) {
  return (int32_t)(ph[0] >> 16) + ((sin16(ph[1] >> 16) * 5215) >> 14) + ((k3 * 313 * (y - 64)) >> 8) + ((sin16((int32_t)(ph[2] >> 16) + y * 384) * 15000) >> 14) + ((sin16((int32_t)(ph[3] >> 16) + y * 640) * 3000) >> 14);
}
static void step() {
  ph[0] += 569646u, ph[1] += 945612u, ph[2] += 1481079u, ph[3] -= 2164654u, ph[4] += 1936796u, ph[5] += 1253221u, ph[6] += 797504u, ph[7] += 603834u;
  if (--next_ <= 0) {
    const int32_t d = 132 + rnd(97), row = 1536 + rnd(13312), wide = 1536 + rnd(1792), push = 144 + rnd(113);
    const int32_t n = 1 + rnd(3), side = rnd(2), skew = rnd(230);
    breath(d, row, wide, push, n, side, skew);
    next_ = 66 + rnd(78);
  }
  // the wave down the sheet, the pull of one thread on the next, the pull back to rest and the drag of the air
  for (int32_t y = 0; y < R; y++) {
    const int32_t* c = x + y * T;
    const int32_t* up = y ? c - T : c;
    const int32_t* dn = y < R - 1 ? c + T : c;
    int32_t* to = o + y * T;
    int32_t left = c[0], v = c[0];
    for (int32_t i = 0; i < T; i++) {
      const int32_t right = i < T - 1 ? c[i + 1] : v, w = v - to[i];
      to[i] = clip(v + w + ((769 * (up[i] + dn[i] - 2 * v) + 164 * (left + right - 2 * v) - 14 * v - 459 * w) >> 16), -FAR_, FAR_);
      left = v;
      v = right;
    }
  }
  for (int32_t k = 0; k < NG; k++) {
    Breath& g = G[k];
    if (g.n >= g.d) continue;
    g.n++;
    const int32_t e = sin16((g.n * g.rate) >> 8), a = (g.amp * ((e * e) >> 14)) >> 14;
    for (int32_t y = 0; y < R; y++) {
      const int32_t f = (a * g.gy[y]) >> 14;
      if (!f) continue;
      int32_t* to = o + y * T;
      for (int32_t i = 0; i < T; i++) to[i] += (f * g.m[i]) >> 18;
    }
  }
  int32_t* was = x;
  x = o;
  o = was;
}

void setup() {
  if (!x) x = (int32_t*)PFMem::alloc(T * R * sizeof(int32_t));
  if (!o) o = (int32_t*)PFMem::alloc(T * R * sizeof(int32_t));
  if (!x || !o) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t a = imin(256, ((y + 4) * 256) / 34), b = imin(256, ((132 - y) * 256) / 36);
    EDGE[y] = (((a * a * (768 - 2 * a)) >> 16) * ((b * b * (768 - 2 * b)) >> 16)) >> 8;
    const int32_t d = y < 64 ? 64 - y : y - 64;
    WAIST[y] = bell(d * 143);
    SPIN[y] = d * d * 4;
  }
  for (int32_t i = 0; i < 1024; i++) RCP[i] = 1048576 / (i < 77 ? 77 : i);  // no strip is thinner than 0.3 of an LED
  int32_t p = 1048576, l = 0;
  for (int32_t i = 0; i < NL; i++) {
    while (l < 1020 && p - 1048576 <= i * 24576) p = (int32_t)(((int64_t)p * 65708) >> 16), l++;
    HOT[i] = pot(WARM, i ? l : 0);
    COLD[i] = pot(COOL, i ? l : 0);
  }
  for (int32_t i = 0; i < T - 1; i++) {
    const int32_t c = clip(i * 256 * 2 / 46 - 128, 0, 256), q = (c * c * (768 - 2 * c)) >> 16, e = imin(4, imin(i + 1, T - 1 - i)) * 64;
    WW[i] = ((256 - q) * e) >> 8;
    WC[i] = (q * e) >> 8;
  }
  rs = esp_random();
  if (!rs) rs = 1;
  for (int32_t i = 0; i < 8; i++) ph[i] = (uint32_t)rnd(65536) << 16;
  for (int32_t i = 0; i < 480; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &foldsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stirK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gatherK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!x || !o) return;
  k1 = clip(PFMath::ifloor(foldsK * 256.0f), -256, 256);
  k2 = clip(PFMath::ifloor(stirK * 256.0f), 0, 1024);
  k3 = clip(PFMath::ifloor(twistK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(gatherK * 256.0f), -256, 256);
  if (input.btnPressed[0]) {
    const int32_t row = 7168 + rnd(2048);
    breath(33, row, 2304, 608, 1, sin16(facing(row >> 7) + 16384) >= 0 ? 1 : 0, 90);  // pushed the way it already lies, so it always opens
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!x || !o) {
    PFCanvas::present();
    return;
  }
  if (k1 != folds) {
    folds = k1;
    const int32_t f = 384 + ((k1 * 330) >> 8), deep = 2304 + ((k1 * 512) >> 8);  // how many half waves of pleat, Q8, and how deep they are
    for (int32_t i = 0; i < T; i++) S[i] = (sin16(((2 * i - 47) * f * 697) >> 8) * deep) >> 14;
  }
  const int32_t air = 12 + ((k2 * 118) >> 8);
  const int32_t hold = k4 > 24 ? k4 - 24 : k4 < -24 ? k4 + 24 : 0;
  // three slow things besides the turning: how wide the whole sheet stands, where it hangs, and a light gliding along it
  const int32_t wide = 15400 + ((sin16(ph[6] >> 16) * 2600) >> 14), hang = (sin16(ph[7] >> 16) * 1150) >> 14, lamp = 16384 + ((sin16(ph[5] >> 16) * 13824) >> 14);
  for (int32_t y = 0; y < H; y++) {
    // the way the sheet faces on this row, how far it is let out, and where its middle is
    const int32_t a = facing(y);
    const int32_t open = (wide * (256 - ((((hold < 0 ? -hold * WAIST[y] : hold * SPIN[y]) >> 8) * 226) >> 14))) >> 8;
    const int32_t cs = (sin16(a + 16384) * open) >> 14, sn = (sin16(a) * open) >> 14, am = (air * open) >> 14;
    const int32_t mid = 8192 + hang + ((sin16((int32_t)(ph[4] >> 16) + y * 167) * 768) >> 14);
    const int32_t* p0 = x + (y >> 1) * T;
    const int32_t* p1 = y & 1 ? p0 + T : p0;
    // Each strip between two threads lays its light evenly over the width it covers. Only the jump in light at each thread is
    // written down, the strip it begins less the strip it ends; the running sum along the row fills in the rest, so a wide
    // strip costs what a narrow one does, and the sum is exact.
    int32_t lo = W << 8, hi = 0, last = 0, h0 = 0, c0 = 0, side = -47 * 93 * cs;
    for (int32_t i = 0; i <= T; i++, side += 186 * cs) {
      int32_t v = 0, h = 0, c = 0;
      if (i < T) {
        v = mid + ((side + S[i] * sn) >> 14) + ((((p0[i] + p1[i]) >> 7) * am) >> 10);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        if (i) {
          const int32_t w = v - last, n = w < 0 ? -w : w, d = n < 1024 ? RCP[n] : n < 65536 ? RCP[n >> 6] >> 6 : 0;
          h = (d * WW[i - 1]) >> 8, c = (d * WC[i - 1]) >> 8;
          if (w < 0) h = -h, c = -c;
        }
      }
      if (i && last < W << 8) {
        const int32_t at = last < 0 ? 0 : last, k = at >> 8, f = at & 255, jh = h - h0, jc = c - c0;
        if (jh) A[k] += jh * (256 - f), A[k + 1] += jh * f;
        if (jc) B[k] += jc * (256 - f), B[k + 1] += jc * f;
      }
      last = v, h0 = h, c0 = c;
    }
    const int32_t from = clip((lo >> 8) - 2, 0, W), upto = clip((hi >> 8) + 2, -1, W - 1), far = y * 256 - lamp;
    const int32_t e = (EDGE[y] * (168 + ((bell(imin(16384, ((far < 0 ? -far : far) * 100) >> 8)) * 150) >> 14))) >> 8;
    int32_t a0 = 0, a1 = 0, a2 = A[from], b0 = 0, b1 = 0, b2 = B[from];
    A[from] = B[from] = 0;
    for (int32_t i = from; i <= upto; i++) {
      a0 = a1, a1 = a2, a2 += A[i + 1], b0 = b1, b1 = b2, b2 += B[i + 1];
      A[i + 1] = B[i + 1] = 0;
      const uint32_t h = HOT[imin(NL - 1, (((a0 + 2 * a1 + a2) >> 10) * e) >> 14)], c = COLD[imin(NL - 1, (((b0 + 2 * b1 + b2) >> 10) * e) >> 14)];
      if (h | c) PFCanvas::setPixel(i, y, imin(255, (int32_t)((h >> 16) + (c >> 16))), imin(255, (int32_t)(((h >> 8) & 255) + ((c >> 8) & 255))), imin(255, (int32_t)((h & 255) + (c & 255))));
    }
  }
  PFCanvas::present();
}
}  // namespace Sheer
