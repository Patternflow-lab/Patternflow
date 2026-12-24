// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Umbra
// Author:  patternflow-lab
// Lineage: original, pattern round 691; a height field folded along a warped phase, with the dark over each place carried away from the lamp step by step for the lamp's lower and upper rim, and a damped wave where it is pushed
// Twin:    incoming/pattern-study/patterns/umbra.js (the JavaScript is the source of truth)
//
// The device's copy of Umbra, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The lie of the folds is worked out at every
// fourth LED, 720 places with seven sines each. The ground, the shadows and the
// light are worked out at every other one, 2,145 places in the corners between
// four LEDs: a dozen multiplies and one look into the shape of a fold for the
// height, one walk over the panel away from the lamp for the shadows, however
// long they are, and some fifteen multiplies for the light. An LED is then
// shifts and adds off the four round it. Only where the edge of a fold runs
// between those four, some 130 places of 2,048, is there one division, and each
// LED there is weighed by how much of it lies on which side. After a push the
// wave runs for twelve seconds on 2,345 cells, a dozen additions each a tick.
// The ground, its light and the wave are 45 KB from PFMem, taken once in
// setup(), and the tables are 22 KB of statics.

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Umbra {
const char* NAME = "Umbra";
const char* const KNOB_LABELS[4] = {"Bend", "Folds", "Low", "Lamp"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t TICK = 16667;                    // microseconds, 60 ticks a second
constexpr int32_t GW = 20, GH = 36;                // the lie of the folds is worked out at every fourth LED, and a cubic curve goes through those
constexpr int32_t CW = 33, CH = 65, N = CW * CH;   // the ground and its light at every other one, in the corner between four LEDs
constexpr int32_t PW = CW + 2, PH = CH + 2;        // and the wave, with one more all round
// what the lamp gives, from the edge of a shadow to a crest square to it, and the little light there is in the shadow
static const uint32_t LIGHT_[6] = {0x000000, 0x2c0e08, 0x9a4418, 0xee983c, 0xfadc98, 0xfffaec};
static const uint32_t DARK_[4] = {0x000000, 0x022630, 0x0c5460, 0x2c8c90};
constexpr int32_t RIM = 46;                        // half of how tall the lamp is, 512ths of an LED for every LED away
// how far the clocks go in a tick, 2^32 to a turn
constexpr int32_t CLOCKS = 11;
static const int32_t PACE[CLOCKS] = {560000, -459000, 480000, 344000, -570000, 390000, 640000, 355000, 310000, -470000, 505000};
static const int32_t CUBE[2][4] = {{8, 32, 8, 0}, {1, 23, 23, 1}};  // what the four places round one of those between count for, 48ths
static const int32_t SHARE[5] = {0, 256, 128, 85, 64};              // one over how many, 256ths

float bendK = 0.0f, foldsK = 2.0f, lowK = 0.0f, lampK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];                   // Q14, Bhaskara's rational sine
static uint16_t EXP_[1024];                 // e to the minus v, v in 64ths, Q14
static uint16_t FLAT_[2048], EDGE_[512];    // how square a slope lies to one straight above it, by its square in 128ths, Q14; and one over the depth of a shadow's soft edge
static uint32_t KEY_[256], DIM_[256];
static int32_t U[GW * GH], K[GW * GH], G[GW * GH], F[514], cu[GW], ck[GW], cg[GW];
static int16_t *P = nullptr, *h = nullptr, *T = nullptr, *A = nullptr, *B = nullptr;  // how far through a fold, the ground, what of it throws a shadow, and how high the dark stands over it, 512 to an LED
static uint8_t *L = nullptr, *M = nullptr;  // the lamp's light on each place, and the little in the shadow
static int32_t *wz = nullptr, *wv = nullptr;
static uint32_t ph[CLOCKS];
static int32_t want[4], is_[4];             // where the knobs are and where the picture has them, Q8
static int32_t acc = 0, ring = 0, lx = 0, ly = 0, low = 0;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
// whether a fold's edge runs between two places
static inline bool apart(int32_t a, int32_t b) { return (a ^ b) < 0 && mag(a) + mag(b) < 32768; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16(a + 16384); }
static int32_t root(uint32_t v) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return (int32_t)r;
}
static int32_t fade(int32_t v) {
  const int32_t i = imin(1022, v >> 6);
  return EXP_[i] + (((EXP_[i + 1] - EXP_[i]) * (v & 63)) >> 6);
}
// a colour between two, 256 to the whole way, and one from a row of them
static uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  uint32_t c = 0;
  for (int32_t s = 16; s >= 0; s -= 8) c = c << 8 | (((a >> s) & 255) * (uint32_t)(256 - t) + ((b >> s) & 255) * (uint32_t)t) >> 8;
  return c;
}
static uint32_t pot(const uint32_t* P, int32_t n, int32_t v) {
  const int32_t k = imin(n - 2, (v * (n - 1)) >> 8);
  return blend(P[k], P[k + 1], clip(v * (n - 1) - k * 256, 0, 256));
}
static int32_t wander(int32_t i, int32_t by) { return (sin16((int32_t)(ph[i] >> 16)) * by) >> 14; }

static void readKnobs() {
  want[0] = clip(PFMath::ifloor(bendK * 256.0f), -256, 256);
  want[1] = clip(PFMath::ifloor(foldsK * 256.0f), 0, 1024);
  want[2] = clip(PFMath::ifloor(lowK * 256.0f), -256, 256);
  want[3] = clip(PFMath::ifloor(lampK * 256.0f), -256, 256);
}
// the push: a soft hollow somewhere in the middle of the panel
static void push() {
  const int32_t cx = 9 + (int32_t)(((esp_random() >> 16) * 16) >> 16);
  const int32_t cy = 17 + (int32_t)(((esp_random() >> 16) * 32) >> 16);
  ring = 720;
  for (int32_t y = 1; y < PH - 1; y++)
    for (int32_t x = 1; x < PW - 1; x++) {
      const int32_t d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < 100) wz[y * PW + x] = imax(-7000000, wz[y * PW + x] - fade(d * 450) * 330);
    }
}
static void ripple() {
  const bool late = ring <= 240;
  const int32_t drag = late ? 5 : 7;
  ring--;
  for (int32_t y = 1; y < PH - 1; y++) wz[y * PW] = wz[y * PW + 1], wz[y * PW + PW - 1] = wz[y * PW + PW - 2];
  for (int32_t x = 1; x < PW - 1; x++) wz[x] = wz[PW + x], wz[(PH - 1) * PW + x] = wz[(PH - 2) * PW + x];
  for (int32_t y = 1; y < PH - 1; y++) {
    const int32_t* z = wz + y * PW;
    int32_t* v = wv + y * PW;
    for (int32_t x = 1; x < PW - 1; x++) v[x] += ((z[x - 1] + z[x + 1] + z[x - PW] + z[x + PW] - 4 * z[x]) >> 6) - (v[x] >> drag);
  }
  for (int32_t y = 1; y < PH - 1; y++) {
    int32_t* z = wz + y * PW;
    const int32_t* v = wv + y * PW;
    for (int32_t x = 1; x < PW - 1; x++) z[x] += v[x] - (late ? z[x] >> 6 : 0);
  }
  if (!ring) memset(wz, 0, PW * PH * sizeof(int32_t)), memset(wv, 0, PW * PH * sizeof(int32_t));
}
static void step() {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t r = i == 1 ? 12 : 6;
    is_[i] += clip(want[i] - is_[i], -r, r);
  }
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] += (uint32_t)PACE[k];
  if (ring) ripple();
}
// the height of the ground, 512 to an LED
static void land() {
  const int32_t k1 = is_[0], k2 = is_[1], k3 = is_[2], k4 = is_[3];
  const int32_t gap = 92 - ((k2 * 42) >> 9) + (k2 > 512 ? ((k2 - 512) * 14) >> 9 : 0);  // LEDs from one fold to the next: 92, 50, 22
  const int32_t side = imin(16, (gap * 80) >> 8), wind = 256 + ((k1 * 230) >> 8), tall = side * 1050;
  // a fold from its edge to the bottom between two of them: it falls away steeply from the edge and is round at the bottom
  static int32_t shape = 0;
  if (shape != gap) {
    shape = gap;
    const int32_t most = 16384 + fade((gap * 4096) / side);
    for (int32_t i = 0; i <= 512; i++) {
      const int32_t e = (i * gap) >> 1, d = root((uint32_t)(e * e + 262144));
      F[i] = ((fade((d * 8) / side) + fade((imax(0, gap * 512 - d) * 8) / side)) * 16384) / most;
    }
    F[513] = F[512];
  }
  const int32_t lean = 1200 + wander(0, 4200) + wander(1, 2000), ca = cos16(lean), sa = sin16(lean), often = 233017 / gap, along = ((int32_t)(ph[8] >> 16) * 8) / 9;
  const int32_t p2 = ph[2] >> 16, p3 = ph[3] >> 16, p4 = ph[4] >> 16, p5 = ph[5] >> 16, p6 = ph[6] >> 16, p7 = ph[7] >> 16;
  for (int32_t j = 0, o = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++, o++) {
      // across the folds and along them, 64 to an LED
      const int32_t X = i * 4 - 36, Y = j * 4 - 68, a = (X * ca + Y * sa) >> 8, b = (Y * ca - X * sa) >> 8;
      const int32_t m = ((((17 * sin16(b * 5 + p2) + 8 * sin16(b * 10 + p3)) >> 8) * wind) >> 8) + ((5 * sin16(a * 8 + p7)) >> 8);
      U[o] = (((a - m) * often) >> 8) + along;
      K[o] = (tall * (22000 + ((9000 * sin16(b * 6 + a * 3 + p4)) >> 14))) >> 15;
      G[o] = (1700 * sin16((X * 10 + Y * 7) * 64 + p5) + 1400 * sin16((Y * 11 - X * 5) * 64 + p6)) >> 14;
    }
  const int32_t top = 1152 / gap, brow = F[top];  // how far from its edge a fold still counts as at its full height for the shadow it throws
  int16_t *pp = P, *hh = h, *tt = T;
  for (int32_t y = 0; y < CH; y++) {
    const int32_t* w = CUBE[y & 1];
    const int32_t w0 = w[0], w1 = w[1], w2 = w[2], w3 = w[3];
    const int32_t *u = U + (y >> 1) * GW, *k = K + (y >> 1) * GW, *g = G + (y >> 1) * GW;
    for (int32_t i = 0; i < GW; i++) {
      cu[i] = (w0 * u[i] + w1 * u[i + GW] + w2 * u[i + 2 * GW] + w3 * u[i + 3 * GW]) >> 4;
      ck[i] = (w0 * k[i] + w1 * k[i + GW] + w2 * k[i + 2 * GW] + w3 * k[i + 3 * GW]) >> 4;
      cg[i] = (w0 * g[i] + w1 * g[i + GW] + w2 * g[i + 2 * GW] + w3 * g[i + 3 * GW]) >> 4;
    }
    const auto put = [&](int32_t across, int32_t k, int32_t g) __attribute__((always_inline)) {
      const int32_t p = (int32_t)((uint32_t)across << 9) >> 16, q = mag(p), n = q >> 6, f = F[n] + (((F[n + 1] - F[n]) * (q & 63)) >> 6);  // how far through a fold, 65536 to the next, from -32768; its edge is at 0
      const int32_t c = ((f * k) >> 13) + g;
      *pp++ = p, *hh++ = c, *tt++ = n < top ? ((brow * k) >> 13) + g : c;
    };
    for (int32_t i = 0; i <= CW / 2; i++) {
      put(8 * (cu[i] + 4 * cu[i + 1] + cu[i + 2]), (ck[i] + 4 * ck[i + 1] + ck[i + 2]) >> 5, (cg[i] + 4 * cg[i + 1] + cg[i + 2]) >> 4);
      if (i < CW / 2) put(cu[i] + 23 * (cu[i + 1] + cu[i + 2]) + cu[i + 3], (ck[i] + 23 * (ck[i + 1] + ck[i + 2]) + ck[i + 3]) >> 8, (cg[i] + 23 * (cg[i + 1] + cg[i + 2]) + cg[i + 3]) >> 7);
    }
  }
  if (ring) {
    hh = h, tt = T;
    for (int32_t y = 0; y < CH; y++) {
      const int32_t* z = wz + (y + 1) * PW + 1;
      for (int32_t x = 0; x < CW; x++, hh++, tt++) {
        const int32_t w = z[x] >> 8;
        *hh = clip(*hh + w, -30000, 30000), *tt = clip(*tt + w, -30000, 30000);
      }
    }
  }
  // the lamp keeps to one side of the folds, so that each has a bright face and a dark one
  const int32_t from = lean + 27500 + wander(9, 5000) + wander(10, 2600) + ((k4 * 30000) >> 8);
  lx = cos16(from), ly = sin16(from), low = 215 - ((k3 * 110) >> 8);
}
// how high the dark stands over the ground: over B the top of the lamp shows, and over A all of it. Each place takes it from the two before it on the lamp's side, whichever is higher of the ground there and the dark
static void cast() {
  const bool sideways = mag(lx) > mag(ly);
  const int32_t d = mag(sideways ? lx : ly), da = ((low - RIM) * 32768) / d, db = ((low + RIM) * 32768) / d, slip = ((sideways ? ly : lx) * 256) / d, f = slip & 255, k = slip >> 8;
  const int32_t n = sideways ? CW : CH, m = sideways ? CH : CW, sp = sideways ? 1 : CW, sj = sideways ? CW : 1, dir = (sideways ? lx : ly) > 0 ? 1 : -1;
  const int16_t* const t = T;
  int16_t *const da_ = A, *const db_ = B;
  int32_t p = dir > 0 ? n - 1 : 0;
  for (int32_t j = 0; j < m; j++) da_[p * sp + j * sj] = db_[p * sp + j * sj] = -16384;
  for (int32_t i = 1; i < n; i++) {
    const int32_t back = p * sp;
    p -= dir;
    int32_t q = back + clip(k, 0, m - 1) * sj, a0 = imax(da_[q], t[q]), b0 = imax(db_[q], t[q]), o = p * sp;
    const auto put = [&](int32_t q) __attribute__((always_inline)) {
      const int32_t g = t[q], a1 = imax(da_[q], g), b1 = imax(db_[q], g);
      da_[o] = a0 + (((a1 - a0) * f) >> 8) - da, db_[o] = b0 + (((b1 - b0) * f) >> 8) - db;
      a0 = a1, b0 = b1, o += sj;
    };
    // the last one or two would look past the end of the row
    q = back + (k + 1) * sj;
    const int32_t whole = imin(m, m - 1 - k);
    for (int32_t j = 0; j < whole; j++, q += sj) put(q);
    for (int32_t j = whole; j < m; j++) put(back + (m - 1) * sj);
  }
}
// how much light there is on each place, the lamp's and the little in the shadow. The slope is read on its own side of an edge
static void light() {
  const int16_t *p = P, *c = h, *a = A, *b = B;
  uint8_t *l = L, *m = M;
  const int32_t vx = lx, vy = ly, tall = 2 * low;
  for (int32_t y = 0; y < CH; y++)
    for (int32_t x = 0; x < CW; x++, p++, c++, a++, b++) {
      const int32_t at = *p, west = x > 0 && !apart(at, p[-1]), east = x < CW - 1 && !apart(at, p[1]), north = y > 0 && !apart(at, p[-CW]), south = y < CH - 1 && !apart(at, p[CW]);
      const int32_t gx = clip((c[east] - c[-west]) >> (west & east), -8191, 8191), gy = clip((c[south ? CW : 0] - c[north ? -CW : 0]) >> (north & south), -8191, 8191);  // 1024 to one in one
      const int32_t g = (gx * vx + gy * vy) >> 14, flat = FLAT_[imin(2047, (gx * gx + gy * gy) >> 13)], over = *c - *b + 130;
      const int32_t seen = over <= 0 ? 0 : imin(256, (over * EDGE_[imin(511, (*a - *b) >> 5)]) >> 14);  // how much of the lamp shows
      int32_t v = 0;
      if (seen && g < tall) {
        const int32_t near = 90 + ((F[mag(at) >> 6] * 166) >> 14);  // and the crests are worn pale
        v = (imin(255, ((((tall - g) * flat) >> 14) * seen * 250) >> 18) * near) >> 8;
      }
      *l++ = v, *m++ = g > 0 ? imin(255 - v, (((g * flat) >> 14) * (320 - seen) * 190) >> 18) : 0;
    }
}

static bool ready() { return P && h && T && A && B && L && M && wz && wv; }
void setup() {
  if (!P) P = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!h) h = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!T) T = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!A) A = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!B) B = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!L) L = (uint8_t*)PFMem::alloc(N);
  if (!M) M = (uint8_t*)PFMem::alloc(N);
  if (!wz) wz = (int32_t*)PFMem::alloc(PW * PH * sizeof(int32_t));
  if (!wv) wv = (int32_t*)PFMem::alloc(PW * PH * sizeof(int32_t));
  if (!ready()) return;
  memset(L, 0, N), memset(M, 0, N), memset(P, 0, N * sizeof(int16_t));
  memset(wz, 0, PW * PH * sizeof(int32_t)), memset(wv, 0, PW * PH * sizeof(int32_t));
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), s = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = s, SIN[i + 512] = -s;
  }
  for (int32_t i = 0, e = 4194304; i < 1024; i++) EXP_[i] = e >> 8, e -= ((e >> 8) * 1016) >> 8;
  for (int32_t i = 0; i < 2048; i++) FLAT_[i] = 4194304 / root(65536 + i * 512 + 256);
  for (int32_t i = 0; i < 512; i++) EDGE_[i] = 4194304 / (i * 32 + 420);
  for (int32_t i = 0; i < 256; i++) KEY_[i] = pot(LIGHT_, 6, i), DIM_[i] = pot(DARK_, 4, i);
  acc = ring = 0;
  is_[0] = 0, is_[1] = 512, is_[2] = 0, is_[3] = 15;
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] = esp_random();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bendK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &foldsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lowK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  if (input.btnPressed[0]) push();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
  land(), cast(), light();
}

static inline void put(int32_t x, int32_t y, int32_t l, int32_t m) {
  if (l <= 5 && m <= 5) return;
  const uint32_t c = KEY_[l] + DIM_[m];  // the two never come to more than 255 in any colour
  PFCanvas::setPixel(x, y, c >> 16, c >> 8, c);
}
void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (ready()) {
    const int16_t* p = P;
    const uint8_t *l = L, *m = M;
    for (int32_t Y = 0; Y < FRAME_H; Y += 2, p++, l++, m++)
      for (int32_t X = 0; X < FRAME_W; X += 2, p++, l++, m++) {
        const int32_t la = l[0], lb = l[1], lc = l[CW], ld = l[CW + 1], ma = m[0], mb = m[1], mc = m[CW], md = m[CW + 1], pa = p[0], pb = p[1], pc = p[CW], pd = p[CW + 1];
        if (!apart(pa, pb) && !apart(pa, pc) && !apart(pa, pd)) {
          // nine, three, three and one sixteenths, with both lights side by side in one word
          const uint32_t a = la << 16 | ma, b = lb << 16 | mb, c = lc << 16 | mc, d = ld << 16 | md, bc = 3 * (b + c), ad = 3 * (a + d);
          const uint32_t e = 9 * a + bc + d, f = 9 * b + ad + c, g = 9 * c + ad + b, i = 9 * d + bc + a;
          put(X, Y, e >> 20, (e >> 4) & 255), put(X + 1, Y, f >> 20, (f >> 4) & 255), put(X, Y + 1, g >> 20, (g >> 4) & 255), put(X + 1, Y + 1, i >> 20, (i >> 4) & 255);
          continue;
        }
        // the edge of a fold runs between these four: the light of either side, and each LED by how much of it lies on which
        const int32_t a = pa >= 0, b = pb >= 0, c = pc >= 0, d = pd >= 0, n = a + b + c + d, lit = a * la + b * lb + c * lc + d * ld, dim = a * ma + b * mb + c * mc + d * md;
        const int32_t l1 = (lit * SHARE[n]) >> 8, m1 = (dim * SHARE[n]) >> 8, l0 = ((la + lb + lc + ld - lit) * SHARE[4 - n]) >> 8, m0 = ((ma + mb + mc + md - dim) * SHARE[4 - n]) >> 8;
        const int32_t gx = mag(pb + pd - pa - pc), gy = mag(pc + pd - pa - pb), per = 4194304 / imax(64, gx > gy ? gx + ((gy * 3) >> 3) : gy + ((gx * 3) >> 3));  // LEDs to the phase
        const auto side = [&](int32_t x, int32_t y, int32_t p) {
          const int32_t t = clip(128 + ((clip(p >> 4, -8191, 8191) * per) >> 14) * 3, 0, 256);
          put(x, y, l0 + (((l1 - l0) * t) >> 8), m0 + (((m1 - m0) * t) >> 8));
        };
        side(X, Y, 9 * pa + 3 * (pb + pc) + pd), side(X + 1, Y, 9 * pb + 3 * (pa + pd) + pc), side(X, Y + 1, 9 * pc + 3 * (pa + pd) + pb), side(X + 1, Y + 1, 9 * pd + 3 * (pb + pc) + pa);
      }
  }
  PFCanvas::present();
}
}  // namespace Umbra
