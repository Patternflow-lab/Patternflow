// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Umbra
// Author:  patternflow-lab
// Lineage: original, pattern round 691; a height field folded along a warped phase, with the dark over each place carried away from the lamp LED by LED for the lamp's lower and upper rim, and a damped wave where it is pushed
// Twin:    incoming/pattern-study/patterns/umbra.js (the JavaScript is the source of truth)
//
// The device's copy of Umbra, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. The ground is worked out at every fourth LED,
// 665 places with seven sines each, and an LED takes it off a cubic curve:
// twelve multiplies and one look into the shape of a fold. The shadows are one
// walk over the panel away from the lamp, eight additions and two multiplies an
// LED, however long they are. Lighting an LED is some fifteen multiplies and
// five table reads. There is no division in the loops. After a push the wave
// runs for twelve seconds on 2,048 cells, a dozen additions each a tick. The
// ground, the two darks and the wave are 66 KB from PFMem, taken once in
// setup(), and the tables are 21 KB of statics.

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

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;             // microseconds, 60 ticks a second
constexpr int32_t GW = 19, GH = 35;         // the ground is worked out at every fourth LED, and a cubic curve goes through those
constexpr int32_t PW = 34, PH = 66;         // the wave runs on every other LED, with one more all round
// what the lamp gives, from the edge of a shadow to a face square to it, and the little light there is in the shadow
static const uint32_t LIGHT_[6] = {0x000000, 0x2c0e08, 0x9a4418, 0xf0983c, 0xffdc98, 0xfffaec};
static const uint32_t DARK_[4] = {0x000000, 0x042630, 0x0e5460, 0x2c8c90};
constexpr int32_t GAIN = 225, FILL = 120, BACK = 150;
constexpr int32_t RIM = 46;                 // half of how tall the lamp is, 512ths of an LED for every LED away
// how far the clocks go in a tick, 2^32 to a turn
constexpr int32_t CLOCKS = 11;
static const int32_t PACE[CLOCKS] = {560000, -459000, 480000, 344000, -570000, 390000, 640000, 355000, 310000, -470000, 505000};
// the four places round an LED, by how far it is from the second: 384ths
static const int32_t CUBE[4][4] = {{64, 256, 64, 0}, {27, 235, 121, 1}, {8, 184, 184, 8}, {1, 121, 235, 27}};

float bendK = 0.0f, foldsK = 2.0f, lowK = 0.0f, lampK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];                   // Q14, Bhaskara's rational sine
static uint16_t EXP_[1024];                 // e to the minus v, v in 64ths, Q14
static uint16_t FLAT_[2048], EDGE_[512];    // how square a slope lies to one straight above it, by its square in 128ths, Q14; and one over the depth of a shadow's soft edge
static uint32_t KEY_[256], DIM_[256];
static int32_t U[GW * GH], K[GW * GH], G[GW * GH], F[514], cu[GW], ck[GW], cg[GW];
static int16_t *h = nullptr, *A = nullptr, *B = nullptr;  // the ground, 512 to an LED, and how high the dark stands over it
static int32_t *wz = nullptr, *wv = nullptr;
static uint32_t ph[CLOCKS];
static int32_t want[4], is_[4];             // where the knobs are and where the picture has them, Q8
static int32_t acc = 0, ring = 0, lx = 0, ly = 0, low = 0;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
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
static void follow(int32_t by) {
  for (int32_t i = 0; i < 4; i++) {
    const int32_t r = i == 1 ? 2 * by : by;
    is_[i] += clip(want[i] - is_[i], -r, r);
  }
}
// the push: a soft hollow somewhere in the middle of the panel
static void push() {
  const int32_t cx = 9 + (int32_t)(((esp_random() >> 16) * 16) >> 16);
  const int32_t cy = 17 + (int32_t)(((esp_random() >> 16) * 32) >> 16);
  ring = 720;
  for (int32_t y = 1; y < PH - 1; y++)
    for (int32_t x = 1; x < PW - 1; x++) {
      const int32_t d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < 100) wz[y * PW + x] = imax(-5000000, wz[y * PW + x] - fade(d * 450) * 230);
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
  follow(6);
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] += (uint32_t)PACE[k];
  if (ring) ripple();
}
// the height of every LED
static void land() {
  const int32_t k1 = is_[0], k2 = is_[1], k3 = is_[2], k4 = is_[3];
  const int32_t gap = 150 - ((k2 * 100) >> 9) + (k2 > 512 ? ((k2 - 512) * 72) >> 9 : 0);  // LEDs from one fold to the next: 150, 50, 22
  const int32_t side = imin(16, (gap * 80) >> 8), wind = 256 + ((k1 * 230) >> 8), up = side * 850;
  // a fold from its edge to the bottom between two of them: it falls away steeply from the edge and is round at the bottom
  const int32_t most = 16384 + fade((gap * 4096) / side);
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t e = (i * gap) >> 1, d = root((uint32_t)(e * e + 262144));
    F[i] = ((fade((d * 8) / side) + fade((imax(0, gap * 512 - d) * 8) / side)) * 16384) / most;
  }
  F[513] = F[512];
  const int32_t lean = 3600 + wander(0, 5200) + wander(1, 2600), ca = cos16(lean), sa = sin16(lean), often = 233017 / gap, along = ((int32_t)(ph[8] >> 16) * 8) / 9;
  const int32_t p2 = ph[2] >> 16, p3 = ph[3] >> 16, p4 = ph[4] >> 16, p5 = ph[5] >> 16, p6 = ph[6] >> 16, p7 = ph[7] >> 16;
  for (int32_t j = 0, o = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++, o++) {
      // across the folds and along them, 64 to an LED
      const int32_t X = i * 4 - 36, Y = j * 4 - 68, a = (X * ca + Y * sa) >> 8, b = (Y * ca - X * sa) >> 8;
      const int32_t m = ((((17 * sin16(b * 5 + p2) + 8 * sin16(b * 10 + p3)) >> 8) * wind) >> 8) + ((5 * sin16(a * 8 + p7)) >> 8);
      U[o] = (((a - m) * often) >> 8) + along;
      K[o] = (up * (22000 + ((9000 * sin16(b * 6 + a * 3 + p4)) >> 14))) >> 15;
      G[o] = (3200 * sin16((X * 10 + Y * 7) * 64 + p5) + 2700 * sin16((Y * 11 - X * 5) * 64 + p6) + 600 * sin16(b * 27 + a * 11 + 2 * p7 - p6)) >> 14;
    }
  int16_t* out = h;
  for (int32_t y = 0; y < H; y++) {
    const int32_t* w = CUBE[y & 3];
    const int32_t w0 = w[0], w1 = w[1], w2 = w[2], w3 = w[3];
    const int32_t *u = U + (y >> 2) * GW, *k = K + (y >> 2) * GW, *g = G + (y >> 2) * GW;
    for (int32_t i = 0; i < GW; i++) {
      cu[i] = (w0 * u[i] + w1 * u[i + GW] + w2 * u[i + 2 * GW] + w3 * u[i + 3 * GW]) >> 8;
      ck[i] = (w0 * k[i] + w1 * k[i + GW] + w2 * k[i + 2 * GW] + w3 * k[i + 3 * GW]) >> 8;
      cg[i] = (w0 * g[i] + w1 * g[i + GW] + w2 * g[i + 2 * GW] + w3 * g[i + 3 * GW]) >> 8;
    }
    for (int32_t i = 0; i < W / 4; i++) {
      const int32_t u0 = cu[i], u1 = cu[i + 1], u2 = cu[i + 2], u3 = cu[i + 3], a0 = ck[i], a1 = ck[i + 1], a2 = ck[i + 2], a3 = ck[i + 3], g0 = cg[i], g1 = cg[i + 1], g2 = cg[i + 2], g3 = cg[i + 3];
      const auto led = [&](int32_t v0, int32_t v1, int32_t v2, int32_t v3) __attribute__((always_inline)) {
        int32_t p = ((v0 * u0 + v1 * u1 + v2 * u2 + v3 * u3) >> 9) & 65535;
        if (p > 32768) p = 65536 - p;
        const int32_t n = p >> 6, f = F[n] + (((F[n + 1] - F[n]) * (p & 63)) >> 6);
        *out++ = ((f * ((v0 * a0 + v1 * a1 + v2 * a2 + v3 * a3) >> 10)) >> 13) + ((v0 * g0 + v1 * g1 + v2 * g2 + v3 * g3) >> 9);
      };
      led(64, 256, 64, 0), led(27, 235, 121, 1), led(8, 184, 184, 8), led(1, 121, 235, 27);
    }
  }
  if (ring) {
    out = h;
    for (int32_t y = 0; y < H; y++) {
      const int32_t *q = wz + (1 + (y >> 1)) * PW + 1, *r = q + (y & 1) * PW;
      for (int32_t x = 0; x < W; x += 2, q++, r++, out += 2) {
        const int32_t l = q[0] + r[0], m = q[1] + r[1];
        out[0] = clip(out[0] + ((l + l) >> 10), -30000, 30000), out[1] = clip(out[1] + ((l + m) >> 10), -30000, 30000);
      }
    }
  }
  const int32_t from = lean + 23768 + wander(9, 9000) + wander(10, 5000) + ((k4 * 30000) >> 8);
  lx = cos16(from), ly = sin16(from), low = 215 - ((k3 * (k3 < 0 ? 190 : 110)) >> 8);
}
// how high the dark stands over every LED: over B the top of the lamp shows, and over A all of it. Each LED takes it from the two before it on the lamp's side, whichever is higher of the ground there and the dark
static void cast() {
  const bool sideways = mag(lx) > mag(ly);
  const int32_t d = mag(sideways ? lx : ly), da = ((low - RIM) * 16384) / d, db = ((low + RIM) * 16384) / d, slip = ((sideways ? ly : lx) * 256) / d, f = slip & 255, k = slip >> 8;
  const int32_t n = sideways ? W : H, m = sideways ? H : W, sp = sideways ? 1 : W, sj = sideways ? W : 1, dir = (sideways ? lx : ly) > 0 ? 1 : -1;
  int32_t p = dir > 0 ? n - 1 : 0;
  for (int32_t j = 0; j < m; j++) A[p * sp + j * sj] = B[p * sp + j * sj] = -16384;
  for (int32_t i = 1; i < n; i++) {
    const int32_t back = p * sp;
    p -= dir;
    int32_t q = back + clip(k, 0, m - 1) * sj, a0 = imax(A[q], h[q]), b0 = imax(B[q], h[q]), o = p * sp;
    const auto led = [&](int32_t q) __attribute__((always_inline)) {
      const int32_t g = h[q], a1 = imax(A[q], g), b1 = imax(B[q], g);
      A[o] = a0 + (((a1 - a0) * f) >> 8) - da, B[o] = b0 + (((b1 - b0) * f) >> 8) - db;
      a0 = a1, b0 = b1, o += sj;
    };
    // the last one or two would look past the end of the row
    q = back + (k + 1) * sj;
    const int32_t whole = imin(m, m - 1 - k);
    for (int32_t j = 0; j < whole; j++, q += sj) led(q);
    for (int32_t j = whole; j < m; j++) led(back + (m - 1) * sj);
  }
}

void setup() {
  if (!h) h = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!A) A = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!B) B = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!wz) wz = (int32_t*)PFMem::alloc(PW * PH * sizeof(int32_t));
  if (!wv) wv = (int32_t*)PFMem::alloc(PW * PH * sizeof(int32_t));
  if (!h || !A || !B || !wz || !wv) return;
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
  readKnobs();
  is_[0] = 0, is_[1] = 512, is_[2] = 0, is_[3] = 15;
  follow(2048);
  for (int32_t k = 0; k < CLOCKS; k++) ph[k] = esp_random();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bendK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &foldsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lowK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!h || !A || !B || !wz || !wv) return;
  readKnobs();
  if (input.btnPressed[0]) push();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
  land(), cast();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (h && A && B && wz && wv) {
    const int32_t tall = 2 * low;
    for (int32_t y = 0, o = 0; y < H; y++) {
      const int32_t up = y ? -W : 0, down = y < H - 1 ? W : 0, twice = y && y < H - 1 ? 0 : 1;
      for (int32_t x = 0; x < W; x++, o++) {
        // how steep it is, 1024 to straight up at one in one, and how much of that is away from the lamp
        const int32_t gx = clip(x == 0 ? 2 * (h[o + 1] - h[o]) : x == W - 1 ? 2 * (h[o] - h[o - 1]) : h[o + 1] - h[o - 1], -8191, 8191);
        const int32_t gy = clip((h[o + down] - h[o + up]) << twice, -8191, 8191);
        const int32_t g = (gx * lx + gy * ly) >> 14, flat = FLAT_[imin(2047, (gx * gx + gy * gy) >> 13)], over = h[o] - B[o] + 130;
        const int32_t seen = over <= 0 ? 0 : imin(256, (over * EDGE_[imin(511, (A[o] - B[o]) >> 5)]) >> 14);  // how much of the lamp shows
        const uint32_t a = seen && g < tall ? KEY_[imin(255, ((((tall - g) * flat) >> 14) * seen * GAIN) >> 18)] : 0;
        const uint32_t b = g > -FILL ? DIM_[imin(255, ((((g + FILL) * flat) >> 14) * (320 - seen) * BACK) >> 18)] : 0;
        const int32_t r = imin(255, (a >> 16) + (b >> 16)), e = imin(255, ((a >> 8) & 255) + ((b >> 8) & 255)), u = imin(255, (a & 255) + (b & 255));
        if (r > 15 || e > 15 || u > 15) PFCanvas::setPixel(x, y, r, e, u);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Umbra
