// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sheer
// Author:  patternflow-lab
// Lineage: original, pattern round 680; the cloth is a damped wave equation with a pull back to rest (Klein-Gordon) on 40 threads by 32 rows closed into a ring, and its brightness is the caustic of a projected sheet, the light each strip carries over the width it covers
// Twin:    incoming/pattern-study/patterns/sheer.js (the JavaScript is the source of truth)
//
// The device's copy of Sheer, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves the 40 x 32 nodes of
// the cloth once: five reads, four multiplies and a shift each, and a multiply
// more on the rows a breath of air is pushing. The ring is drawn unrolled first,
// 80 rays of 64 steps. A ray places 40 threads, five multiplies each, and lays
// the 39 strips of light between them. Each thread writes down one jump, the
// light of the strip it begins less that of the strip it ends, and one running
// sum along the ray fills every strip at once, so the cost does not grow as the
// sheet opens. The sum is exact, so an edge moves by 256ths of an LED. The middle
// line of the ring takes a root and a division a ray, the slant another. Then the
// panel: past each ray only the LEDs the sheet can reach are visited, some three
// thousand of the 8192, and each reads the four places round it, both colours
// packed in one word, six multiplies in all, and looks two colours up. setup()
// builds the sine, the reciprocals, the colour tables and one quarter of the map
// from LED to ray, sorted by ray, and runs the first eight seconds of the cloth.
// PFMem gives 34 KB, 10 for the cloth and 24 for the unrolled ring. No libm, and
// nothing allocated after setup().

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
const char* const KNOB_LABELS[4] = {"Folds", "Stir", "Braid", "Gather"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t T = 40, R = 32;  // threads across the sheet, rows round the ring
constexpr int32_t RAYS = 80;       // rays drawn round the ring
constexpr int32_t TICK = 16667;    // microseconds, 60 ticks a second
constexpr int32_t NG = 8;          // breaths of air at once
constexpr int32_t NL = 512;        // thicknesses of light told apart: to eight layers, in 64ths
constexpr int32_t FAR_ = 180 * 65536;
static const uint32_t WARM[6] = {0x000000, 0x2e1807, 0x7a4a12, 0xcc8f34, 0xf4c97a, 0xffeec4};
static const uint32_t COOL[6] = {0x000000, 0x1a1238, 0x46347e, 0x7a64bc, 0xaa9cdc, 0xd6cdf2};
// e to the minus z squared, z in sixteenths, Q14
static const int16_t BELL[66] = {16384, 16320, 16130, 15818, 15391, 14860, 14235, 13530, 12760, 11940, 11086, 10213, 9335, 8467, 7619, 6803, 6027, 5298, 4621, 3999, 3434, 2926, 2474, 2075, 1727, 1426, 1168, 950, 766, 613, 487, 384, 300, 233, 179, 137, 104, 78, 58, 43, 32, 23, 17, 12, 9, 6, 4, 3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};

struct Breath {
  int32_t n, d, rate, amp;
  int16_t gy[R], m[T];
};

float foldsK = 0.0f, stirK = 2.0f, braidK = 0.0f, gatherK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
static int32_t AT[RAYS + 1], PER[RAYS];  // where a ray points, in 65536ths of a turn, and what a step from the ray before it to the ray after it is worth
static int16_t TIE[RAYS];
// Where each LED looks on the unrolled ring, for a quarter of the panel; the other three are its mirrors. In one word: the ray
// it lies past, how far it is from the middle in eighths of a step, how far past the ray in eighths, its row and its column.
// Sorted, so that the LEDs past one ray stand together, the nearest to the middle first. A step is two thirds of an LED.
static uint32_t MAP[2048];
static int16_t FIRST[21];                                     // where the LEDs past each ray begin
static uint8_t SKIP[20][32];                                  // and how many of them are nearer than each 32nd of the way out
static int32_t RHO[RAYS + 1], LO_[RAYS + 1], HI_[RAYS + 1];  // the ring's middle line and the sheet's two sides on each ray
static int32_t RCP[1024];
static uint32_t HOT[NL], COLD[NL];
static int16_t WW[T], WC[T];
static Breath G[NG];
static int32_t *x = nullptr, *o = nullptr;  // the cloth now and a tick ago, Q16 LEDs from rest
static uint32_t* P = nullptr;               // the ring unrolled, warm light in the low half and cool in the high
static int32_t S[T], A[W + 2], B[W + 2];
static uint32_t ph[11], rs = 1;
static int32_t acc = 0, next_ = 0, folds = -999, k1 = 0, k2 = 512, k3 = 0, k4 = 0, lean_ = 15000, braid_ = 1500;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
// the bell at z in Q12
static inline int32_t bell(int32_t z) { return z >= 16384 ? 0 : BELL[z >> 8] + (((BELL[(z >> 8) + 1] - BELL[z >> 8]) * (z & 255)) >> 8); }
// the root of n, bit by bit
static int32_t root(int32_t n) {
  int32_t r = 0;
  for (int32_t b = 16384; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return r;
}
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}
static uint32_t pot(const uint32_t* P, int32_t l) {
  const int32_t k = imin(4, l / 204), f = l - 204 * k;
  uint32_t c = 0;  // ten bits a channel, so that two colours add without a carry
  for (int32_t s = 16; s >= 0; s -= 8) {
    const int32_t a = (P[k] >> s) & 255, b = (P[k + 1] >> s) & 255;
    c = c << 10 | (uint32_t)(a + (b - a) * f / 204);
  }
  return c;
}

// which way the sheet faces at a place on the ring, both in 65536ths of a turn: it turns as a whole, and leans over once and three times on the way round
static int32_t facing(int32_t at) {
  return (int32_t)(ph[0] >> 16) + ((sin16(ph[1] >> 16) * 5215) >> 14) + ((sin16((int32_t)(ph[2] >> 16) + at) * lean_) >> 14) + ((sin16((int32_t)(ph[3] >> 16) + 3 * at) * braid_) >> 14);
}
// A breath of air: so many ticks long, centred on a row, so wide, so strong, pushing the threads in one of three shapes.
// One of no width is all the way round, and pushes each row the way it already lies, so it always opens.
static void breath(int32_t d, int32_t row, int32_t wide, int32_t push, int32_t n, int32_t side, int32_t skew) {
  Breath* b = &G[0];
  for (int32_t g = 0; g < NG; g++)
    if (G[g].d - G[g].n < b->d - b->n) b = &G[g];  // the one that has least left to blow
  b->n = 0;
  b->d = d;
  b->rate = 8388608 / d;
  b->amp = (push * 34953) / (16 * d);
  for (int32_t y = 0; y < R; y++) {
    const int32_t dy = ((y * 256 - row + 12288) & 8191) - 4096;  // the short way round
    b->gy[y] = wide ? bell(imin(16384, ((dy < 0 ? -dy : dy) * 4096) / wide)) : sin16(facing(y * 2048) + 16384);
  }
  for (int32_t i = 0; i < T; i++) {
    const int32_t u = 2 * i - 39, v = sin16(u * 420 * (1 + n)) + ((skew * sin16(u * (630 * n + 504) + 16384)) >> 8);
    b->m[i] = side ? v : -v;
  }
}
static void step() {
  ph[0] += 370269u, ph[1] += 614647u, ph[2] += 962701u, ph[3] -= 1407025u, ph[4] += 1258917u, ph[5] += 814593u, ph[6] += 518377u, ph[7] += 392492u, ph[8] += 1301505u, ph[9] += 1108378u, ph[10] -= 1342177u;
  if (--next_ <= 0) {
    const int32_t d = 180 + rnd(121), row = rnd(8192), wide = 768 + rnd(896), push = 168 + rnd(137);
    const int32_t n = 1 + rnd(3), side = rnd(2), skew = rnd(230);
    breath(d, row, wide, push, n, side, skew);
    next_ = 90 + rnd(106);
  }
  // the wave down the sheet, the pull of one thread on the next, the pull back to rest and the drag of the air
  for (int32_t y = 0; y < R; y++) {
    const int32_t* c = x + y * T;
    const int32_t* up = y ? c - T : c + (R - 1) * T;
    const int32_t* dn = y < R - 1 ? c + T : x;
    int32_t* to = o + y * T;
    int32_t left = c[0], v = c[0];
    for (int32_t i = 0; i < T; i++) {
      const int32_t right = i < T - 1 ? c[i + 1] : v, w = v - to[i];
      to[i] = clip(v + w + ((192 * (up[i] + dn[i] - 2 * v) + 113 * (left + right - 2 * v) - 14 * v - 459 * w) >> 16), -FAR_, FAR_);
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

// the angle q eighths of a ray round
static int32_t past(int32_t q) { return AT[q >> 3] + (((AT[(q >> 3) + 1] - AT[q >> 3]) * (q & 7)) >> 3); }

void setup() {
  if (!x) x = (int32_t*)PFMem::alloc(T * R * sizeof(int32_t));
  if (!o) o = (int32_t*)PFMem::alloc(T * R * sizeof(int32_t));
  if (!P) P = (uint32_t*)PFMem::alloc(RAYS * 64 * sizeof(uint32_t));
  if (!x || !o || !P) return;
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  // the rays stand closer above and below, where a tall ring bends
  for (int32_t y = 0; y <= RAYS; y++) AT[y] = y * 4096 / 5 + ((sin16(y * 8192 / 5) * 1669) >> 14);
  for (int32_t y = 0; y < RAYS; y++) TIE[y] = (16384 + sin16(AT[y])) >> 1, PER[y] = 667520 / (AT[y + 1] - (y ? AT[y - 1] : AT[RAYS - 1] - 65536));  // TIE: how near a ray is to the bottom of the ring
  int32_t n = 0;
  for (int32_t y = 0; y < 64; y++)
    for (int32_t i = 0; i < 32; i++) {
      const int32_t dx = 2 * i + 1, dy = 2 * y + 1;
      int32_t q = 0;
      for (int32_t b = 128; b; b >>= 1)
        if (q + b < 160 && dx * sin16(past(q + b)) <= dy * sin16(16384 - past(q + b))) q += b;
      MAP[n++] = (uint32_t)(((q >> 3) << 24) | (root(36 * (dx * dx + dy * dy)) << 14) | ((q & 7) << 11) | (y << 5) | i);
    }
  for (int32_t gap = 701; gap; gap = gap == 701 ? 301 : gap == 301 ? 132 : gap == 132 ? 57 : gap == 57 ? 23 : gap == 23 ? 10 : gap == 10 ? 4 : gap == 4 ? 1 : 0)
    for (int32_t i = gap; i < 2048; i++) {
      const uint32_t m = MAP[i];
      int32_t j = i;
      for (; j >= gap && MAP[j - gap] > m; j -= gap) MAP[j] = MAP[j - gap];
      MAP[j] = m;
    }
  for (int32_t i = 0; i < 2048; i++) FIRST[(MAP[i] >> 24) + 1] = i + 1;
  for (int32_t j = 0; j < 20; j++)
    for (int32_t i = FIRST[j]; i < FIRST[j + 1]; i++)
      for (int32_t b = ((MAP[i] >> 19) & 31) + 1; b < 32; b++) SKIP[j][b]++;
  for (int32_t i = 0; i < 1024; i++) RCP[i] = 1048576 / (i < 77 ? 77 : i);  // no strip is thinner than 0.3 of an LED
  int32_t p = 1048576, l = 0;
  for (int32_t i = 0; i < NL; i++) {
    while (l < 1020 && p - 1048576 <= i * 24576) p = (int32_t)(((int64_t)p * 65708) >> 16), l++;
    HOT[i] = pot(WARM, i ? l : 0);
    COLD[i] = pot(COOL, i ? l : 0);
  }
  for (int32_t i = 0; i < T - 1; i++) {
    const int32_t c = clip(i * 512 / 38 - 128, 0, 256), q = (c * c * (768 - 2 * c)) >> 16, e = imin(4, imin(i + 1, T - 1 - i)) * 77;
    WW[i] = ((256 - q) * e) >> 8;
    WC[i] = (q * e) >> 8;
  }
  rs = esp_random();
  if (!rs) rs = 1;
  for (int32_t i = 0; i < 11; i++) ph[i] = (uint32_t)rnd(65536) << 16;
  for (int32_t i = 0; i < 480; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &foldsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stirK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &braidK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gatherK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!x || !o || !P) return;
  k1 = clip(PFMath::ifloor(foldsK * 256.0f), -256, 256);
  k2 = clip(PFMath::ifloor(stirK * 256.0f), 0, 1024);
  k3 = clip(PFMath::ifloor(braidK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(gatherK * 256.0f), -256, 256);
  lean_ = k3 < 0 ? 15000 + ((k3 * 15000) >> 8) : 15000;
  braid_ = 1500 + ((k3 * (k3 < 0 ? 1500 : 9500)) >> 8);
  if (input.btnPressed[0]) breath(33, 0, 0, 480, 1, 1, 90);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// the light changes by so much from this place on
static inline void jump(int32_t v, int32_t h, int32_t c) {
  if (v >= W << 8) return;
  const int32_t at = v < 0 ? 0 : v, k = at >> 8, f = at & 255;
  A[k] += h * (256 - f), A[k + 1] += h * f;
  B[k] += c * (256 - f), B[k + 1] += c * f;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!x || !o || !P) {
    PFCanvas::present();
    return;
  }
  if (k1 != folds) {
    folds = k1;
    const int32_t f = 384 + ((k1 * 330) >> 8), deep = 2304 + ((k1 * 512) >> 8);  // how many half waves of pleat, Q8, and how deep they are
    for (int32_t i = 0; i < T; i++) S[i] = (sin16(((2 * i - 39) * f * 840) >> 8) * deep) >> 14;
  }
  const int32_t air = 12 + ((k2 * k2 * 40) >> 16);
  const int32_t hold = k4 > 24 ? k4 - 24 : k4 < -24 ? k4 + 24 : 0;
  // slow things besides the turning: how wide the sheet stands, which way the ring leans, and a light gliding round it
  const int32_t wide = 12200 + ((sin16(ph[6] >> 16) * 1800) >> 14), lean = ((500 + ((sin16(ph[7] >> 16) * 400) >> 14)) * ((k2 * k2) >> 10)) >> 8, lamp = ph[5] >> 16;
  // and the ring itself, drawn out from nearly a circle to a tall loop and back, tipping a little to either side: how far its middle line
  // is from the middle of the panel on each ray, in 256ths of a step
  const int32_t wd = 5220 + ((sin16(ph[9] >> 16) * 380) >> 14), ht = 9100 + ((sin16(ph[8] >> 16) * 2300) >> 14), tip = (sin16(ph[10] >> 16) * 2000) >> 14;
  // A tall ring is long at its ends and short at its waist, so the cloth is laid along it by length, not by angle, or the waist
  // would crowd: the angle on the circle the ring was drawn out from, to two terms.
  const int32_t skew = (ht - wd) * 10430 / (ht + wd), skew2 = skew * skew / 20860;
  for (int32_t y = 0; y < RAYS; y++) {
    const int32_t c = (sin16(AT[y] - tip + 16384) * ht) >> 14, d = (sin16(AT[y] - tip) * wd) >> 14;
    RHO[y] = ((wd * ht / root(c * c + d * d) * 3) >> 1) + ((sin16((int32_t)(ph[4] >> 16) + AT[y]) * lean) >> 14);
  }
  RHO[RAYS] = RHO[0];
  for (int32_t y = 0; y < RAYS; y++) {
    // the way the sheet faces on this ray and how far it is let out, farther where the ray crosses the ring at a slant
    const int32_t t2 = 2 * (AT[y] - tip), at = (AT[y] + 65536 - ((sin16(t2) * skew) >> 14) + ((sin16(2 * t2) * skew2) >> 14)) & 65535;
    const int32_t a = facing(at), rho = RHO[y], slant = ((RHO[y + 1] - RHO[y ? y - 1 : RAYS - 1]) * PER[y]) >> 6;
    const int32_t full = wide * root(rho * rho + slant * slant) / rho;
    const int32_t open = (full * (256 - ((((hold < 0 ? -hold * 16384 : hold * TIE[y]) >> 8) * 226) >> 14))) >> 8;
    const int32_t cs = (sin16(a + 16384) * open) >> 14, sn = (sin16(a) * open) >> 14, am = (air * open) >> 14;
    const int32_t row = at >> 11, f = (at >> 7) & 15;
    const int32_t* p0 = x + row * T;
    const int32_t* p1 = row < R - 1 ? p0 + T : x;
    // Each strip between two threads lays its light evenly over the width it covers. Only the jump in light at each thread is
    // written down, the strip it begins less the strip it ends; the running sum along the row fills in the rest, so a wide
    // strip costs what a narrow one does, and the sum is exact.
    int32_t lo = W << 8, hi = 0, last = 0, h0 = 0, c0 = 0, side = -39 * 112 * cs;
    for (int32_t i = 0; i < T; i++, side += 224 * cs) {
      const int32_t v = 8192 + ((side + S[i] * sn) >> 14) + ((((p0[i] * (16 - f) + p1[i] * f) >> 10) * am) >> 10);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      if (i) {
        const int32_t w = v - last, n = w < 0 ? -w : w, d0 = n < 1024 ? RCP[n] : n < 65536 ? RCP[n >> 6] >> 6 : 0, d = w < 0 ? -d0 : d0;
        const int32_t h = (d * WW[i - 1]) / 256, c = (d * WC[i - 1]) / 256;
        jump(last, h - h0, c - c0);
        h0 = h, c0 = c;
      }
      last = v;
    }
    jump(last, -h0, -c0);
    const int32_t from = clip((lo >> 8) - 2, 0, W), upto = clip((hi >> 8) + 2, -1, W - 1), far = ((AT[y] - lamp + 98304) & 65535) - 32768;
    const int32_t e = 184 + ((bell(imin(16384, (far < 0 ? -far : far) >> 1)) * 164) >> 14);
    uint32_t* to = P + y * 64;
    LO_[y] = from, HI_[y] = upto;
    const int32_t thin = e * 65536 / rho;  // the same light is spread thinner the farther out it lies
    for (int32_t i = 0; i < from; i++) to[i] = 0;
    for (int32_t i = upto + 1; i < W; i++) to[i] = 0;
    int32_t a0 = 0, a1 = 0, a2 = A[from], b0 = 0, b1 = 0, b2 = B[from];
    A[from] = B[from] = 0;
    int32_t g0 = (from - 32) * thin;
    const int32_t g1 = e >> 1, g2 = (e * 3) >> 1;
    for (int32_t i = from; i <= upto; i++, g0 += thin) {
      a0 = a1, a1 = a2, a2 += A[i + 1], b0 = b1, b1 = b2, b2 += B[i + 1];
      A[i + 1] = B[i + 1] = 0;
      const int32_t g = clip(e - (g0 >> 8), g1, g2);
      to[i] = (uint32_t)imin(NL - 1, (((a0 + 2 * a1 + a2) >> 10) * g) >> 14) | (uint32_t)imin(NL - 1, (((b0 + 2 * b1 + b2) >> 10) * g) >> 14) << 16;
    }
  }
  LO_[RAYS] = LO_[0], HI_[RAYS] = HI_[0];
  // and the ring laid on the panel: past each ray, only the LEDs the sheet can reach, both colours in one sum
  for (int32_t k = 0; k < RAYS; k++) {
    const int32_t f = k / 20, back = f & 1, j = back ? 20 * f + 19 - k : k - 20 * f;
    const uint32_t *p = P + k * 64, *n = k < RAYS - 1 ? p + 64 : P;
    const int32_t r0 = RHO[k], r1 = RHO[k + 1], dr = r1 - r0;
    const int32_t near_ = ((imin(r0, r1) - 8192) >> 5) + imin(LO_[k], LO_[k + 1]) * 8 - 8;
    const int32_t most = (((r0 > r1 ? r0 : r1) - 8192) >> 5) + (HI_[k] > HI_[k + 1] ? HI_[k] : HI_[k + 1]) * 8 + 16;
    const int32_t base = 8192 - r0, last = FIRST[j + 1];
    const uint32_t turn = back ? 15 : 1, fx = f == 0 || f == 3 ? 32 : 31, fy = f < 2 ? 64 : 63;  // the mirrors, as bits to flip
    for (int32_t i = FIRST[j] + SKIP[j][near_ < 0 ? 0 : near_ >> 5]; i < last; i++) {
      const uint32_t m = MAP[i];
      const int32_t r = (m >> 14) & 1023;
      if (r > most) break;
      const uint32_t v = ((m >> 10) & 14) ^ turn, at = r * 32 + base - ((dr * (int32_t)v) >> 4);
      if (at >= 16128u) continue;
      const uint32_t u = (at >> 5) & 7, *a = p + (at >> 8), *b = n + (at >> 8);
      const uint32_t t = (a[0] * (8 - u) + a[1] * u) * (16 - v) + (b[0] * (8 - u) + b[1] * u) * v;
      if (!t) continue;
      const uint32_t c = HOT[(t & 65535) >> 7] + COLD[t >> 23];
      PFCanvas::setPixel((m & 31) ^ fx, ((m >> 5) & 63) ^ fy, imin(255, c >> 20), imin(255, (c >> 10) & 1023), imin(255, c & 1023));
    }
  }
  PFCanvas::present();
}
}  // namespace Sheer
