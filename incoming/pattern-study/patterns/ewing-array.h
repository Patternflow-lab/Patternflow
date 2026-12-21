// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ewing Array
// Author:  patternflow-lab
// Lineage: James Alfred Ewing's model of magnetic hysteresis (1890), in which a board of pivoted compass needles that act only on each other holds its arrangement against a rising field and then gives way in sudden collapses. Original code, pattern round 474.
// Twin:    incoming/pattern-study/patterns/ewing-array.js (the JavaScript is the source of truth)
//
// The device's copy of Ewing Array, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Two steps a frame at 30 frames a second: each needle sums the pull of
// up to 24 neighbours, two table sines each, and the magnet's, with one square
// root and one 64-bit division. Each needle's pixels are tested only in the box
// it can reach, and the lamp's pool is worked out once for each two by two
// LEDs, so the twin's estimate is about 6.7 ms a frame on the board.
// Everything is integers, so this copy and the JavaScript draw the same LEDs.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace EwingArray {
const char* NAME = "Ewing Array";
const char* const KNOB_LABELS[4] = {"Grip", "Lattice", "Oil", "Magnet"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int NC = 8;   // needles across
constexpr int NR = 16;  // needles down
constexpr int N = NC * NR;
constexpr int NB = 24;            // neighbours each needle feels at most
constexpr int32_t TICK = 16667;   // microseconds a step, 60 steps a second
constexpr int32_t PRE = 1200;     // steps run before the first frame, 20 s
constexpr int32_t HALF = 60;      // a needle's half length, 16ths of an LED

float gripK = 0.0f, latticeK = 2.0f, oilK = 0.0f, magnetK = 0.06f;  // where the Lab opens them

static int16_t QS[1025];
static int16_t AT[1025];
static int16_t GL[256];
static int16_t LF[256];
static int16_t BF[256];
static int32_t PX[N], PY[N], JX[N], JY[N], A[N], WV[N], TQ[N];
static uint8_t NBN[N];
static uint8_t NBQ[N * NB];
static int16_t NBC[N * NB];
static uint16_t NB2[N * NB];
static uint8_t* FR = nullptr;
static uint8_t* FG = nullptr;
static uint8_t* FB = nullptr;

static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 2048, k3V = 0, k4V = 245;
static int32_t lat = -1;
static int32_t p1 = 0, p2 = 0, p3 = 0, pl = 0, pm = 0;
static int32_t tap = 0;
static int32_t tacc = 0;
static bool inited = false;

static bool ready() { return FR && FG && FB; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
// floor of a / b for b > 0
static inline int32_t fdiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }
static inline int64_t fdiv64(int64_t a, int64_t b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }

static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t lo = 0;
  int64_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

static inline int32_t sn(int32_t a) {
  a &= 65535;
  const int32_t q = a >> 14;
  const int32_t i = (a & 16383) >> 4;
  if (q == 0) return QS[i];
  if (q == 1) return QS[1024 - i];
  if (q == 2) return -QS[i];
  return -QS[1024 - i];
}
static inline int32_t cs(int32_t a) { return sn(a + 16384); }

static int32_t atan2i(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x;
  const int32_t ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int32_t b;
  if (ax >= ay) b = AT[(ay * 1024) / ax];
  else b = 16384 - AT[(ax * 1024) / ay];
  if (x < 0) b = 32768 - b;
  if (y < 0) b = 65536 - b;
  return b & 65535;
}

// 2 to the power y/4096 times b
static int32_t pow2(int32_t b, int32_t y) {
  const int32_t e = y >> 12;
  const int32_t f = y - (e << 12);
  const int32_t fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const int32_t v = b * fr;
  return e >= 0 ? (v >> 12) << e : v >> (12 - e);
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(gripK * 4096.0f)));
  k2V = imax(0, imin(4096, PFMath::ifloor(latticeK * 1024.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(oilK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(magnetK * 4096.0f)));
}

// lay the pivots out for Lattice and find each needle's neighbours
static void lay() {
  const int32_t k2 = k2V;
  lat = k2;
  const int32_t off = imax(0, 2048 - k2);
  const int32_t jit = imax(0, k2 - 2048);
  for (int j = 0; j < NR; j++) {
    for (int i = 0; i < NC; i++) {
      const int k = j * NC + i;
      const int32_t sh = (j & 1) == 0 ? -1 : 1;
      PX[k] = i * 128 + 64 + fdiv(sh * 32 * off, 2048) + fdiv(JX[k] * jit, 2048);
      PY[k] = j * 128 + 64 + fdiv(JY[k] * jit, 2048);
    }
  }
  for (int k = 0; k < N; k++) {
    int n = 0;
    for (int q = 0; q < N && n < NB; q++) {
      if (q == k) continue;
      const int32_t dx = PX[k] - PX[q];
      const int32_t dy = PY[k] - PY[q];
      const int32_t r2 = dx * dx + dy * dy;
      if (r2 > 85000) continue;
      const int32_t r = (int32_t)isqrt(r2);
      NBQ[k * NB + n] = (uint8_t)q;
      NBC[k * NB + n] = (int16_t)imin(16384, (int32_t)(((int64_t)4096 * 2097152) / ((int64_t)r2 * r)));
      NB2[k * NB + n] = (uint16_t)((atan2i(dy, dx) * 2) & 65535);
      n++;
    }
    NBN[k] = (uint8_t)n;
  }
}

static void step() {
  if (k2V != lat) lay();
  p1 = (p1 + 7) & 65535;
  p2 = (p2 + 11) & 65535;
  p3 = (p3 + 5) & 65535;
  pl = (pl + 4) & 65535;
  pm = (pm + 3) & 65535;
  const int32_t mx = 512 + fdiv(900 * sn(p1), 16384);
  const int32_t my = 1024 + fdiv(1500 * sn(p2 + 9000), 16384);
  const int32_t mg = (p3 * 3 + fdiv(12000 * sn(p1 + p2), 16384)) & 65535;
  const int64_t ms = pow2(16384, k4V * 3);  // 2048 at -1, 16384 at 0, 131072 at 1
  const int32_t grip = pow2(4096, k1V * 2);
  const int32_t keep = 4096 - pow2(300, k3V * 2);
  for (int k = 0; k < N; k++) {
    const int32_t a = A[k];
    int32_t t = 0;
    const int base = k * NB;
    for (int n = 0; n < NBN[k]; n++) {
      const int32_t b = A[NBQ[base + n]];
      const int32_t s1 = sn(b - a);
      const int32_t s2 = sn((int32_t)NB2[base + n] - a - b);
      t += ((int32_t)NBC[base + n] * (s1 + 3 * s2)) >> 15;
    }
    t = (int32_t)(((int64_t)t * grip) >> 12);
    const int32_t dx = PX[k] - mx;
    const int32_t dy = PY[k] - my;
    const int64_t r2 = (int64_t)dx * dx + (int64_t)dy * dy + 9216;
    const int64_t r = isqrt(r2);
    int64_t cc = (ms * 2097152) / ((r2 * r) / 64);
    if (cc > 32767) cc = 32767;
    const int32_t c = (int32_t)cc;
    const int32_t ph = (atan2i(dy, dx) * 2) & 65535;
    t += (c * (sn(mg - a) + 3 * sn(ph - a - mg))) >> 15;
    TQ[k] = t;
  }
  for (int k = 0; k < N; k++) {
    int32_t w = WV[k];
    const int32_t t = TQ[k];
    if (w > -24 && w < 24 && t > -160 && t < 160) {
      WV[k] = 0;
      continue;
    }
    w += t >> 2;
    w = (int32_t)fdiv64((int64_t)w * keep, 4096);
    if (w > 40000) w = 40000;
    if (w < -40000) w = -40000;
    WV[k] = w;
    A[k] = (A[k] + (w >> 4)) & 65535;
  }
  if (--tap <= 0) {
    tap = 1500 + rndInt(2400);
    for (int k = 0; k < N; k++) WV[k] += rndInt(2400) - 1200;
  }
}

static void begin() {
  seed = rnd32() | 1;
  for (int k = 0; k < N; k++) {
    JX[k] = rndInt(96) - 48;
    JY[k] = rndInt(96) - 48;
    A[k] = rndInt(65536);
    WV[k] = 0;
  }
  p1 = rndInt(65536);
  p2 = rndInt(65536);
  p3 = rndInt(65536);
  pl = rndInt(65536);
  pm = rndInt(65536);
  tap = 600 + rndInt(1200);
  lay();
  for (int32_t k = 0; k < PRE; k++) step();
}

void setup() {
  // a quarter of a sine wave in 1024 steps, 16384ths, from a series in whole numbers
  for (int32_t t = 0; t <= 1024; t++) {
    const int64_t z = (int64_t)t * 64;
    const int64_t z2 = (z * z) / 65536;
    int64_t p = 11;
    p = 307 - (p * z2) / 65536;
    p = 5223 - (p * z2) / 65536;
    p = 42334 - (p * z2) / 65536;
    p = 102944 - (p * z2) / 65536;
    const int64_t v = ((((p * z) / 65536) * 16384) + 32768) / 65536;
    QS[t] = (int16_t)(v < 16384 ? v : 16384);
  }
  {
    int32_t i = 0;
    for (int32_t t = 0; t <= 1024; t++) {
      while (i < 512 && (int32_t)QS[i] * 1024 < t * (int32_t)QS[1024 - i]) i++;
      AT[t] = (int16_t)(i * 16);
    }
  }
  for (int32_t k = 0; k < 256; k++) {
    int32_t c = cs(k * 256);
    if (c < 0) c = 0;
    int32_t v = c;
    v = (v * v) / 16384;
    GL[k] = (int16_t)(v >> 6);
  }
  // the lamp 44 LEDs over the board: light on a needle (never below 150) and on the board, 256ths
  for (int32_t i = 0; i < 256; i++) {
    LF[i] = (int16_t)(150 + (106 * 1936) / (1936 + 64 * i));
    BF[i] = (int16_t)((256 * 1936) / (1936 + 64 * i));
  }
  if (!FR) {
    FR = (uint8_t*)PFMem::alloc(NPIX);
    FG = (uint8_t*)PFMem::alloc(NPIX);
    FB = (uint8_t*)PFMem::alloc(NPIX);
  }
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gripK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &latticeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &oilK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &magnetK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // the lamp wanders over the board, and the board shows the pool it throws
  const int32_t lx = 512 + fdiv(560 * sn(pl), 16384);
  const int32_t ly = 1024 + fdiv(1000 * sn(pm + 20000), 16384);
  // the pool changes by less than a level an LED, so it is worked out once for each two by two LEDs
  for (int32_t y = 0; y < H; y += 2) {
    const int32_t dy = y * 16 + 16 - ly;
    const int32_t dy2 = dy * dy;
    for (int32_t x = 0; x < W; x += 2) {
      const int32_t dx = x * 16 + 16 - lx;
      const int32_t i = (dx * dx + dy2) >> 14;
      const int32_t f = BF[i > 255 ? 255 : i];
      const uint8_t r = (uint8_t)(7 + ((16 * f) >> 8));
      const uint8_t g = (uint8_t)(8 + ((13 * f) >> 8));
      const uint8_t b = (uint8_t)(13 + ((9 * f) >> 8));
      const int p = y * W + x;
      FR[p] = r;
      FR[p + 1] = r;
      FR[p + W] = r;
      FR[p + W + 1] = r;
      FG[p] = g;
      FG[p + 1] = g;
      FG[p + W] = g;
      FG[p + W + 1] = g;
      FB[p] = b;
      FB[p + 1] = b;
      FB[p + W] = b;
      FB[p + W + 1] = b;
    }
  }
  for (int k = 0; k < N; k++) {
    const int32_t a = A[k];
    const int32_t ca = cs(a);
    const int32_t sa = sn(a);
    const int32_t cx = PX[k];
    const int32_t cy = PY[k];
    // light on this needle, and its shine: across the line to the lamp, or swinging through that angle
    const int32_t ex = cx - lx;
    const int32_t ey = cy - ly;
    const int32_t li = (ex * ex + ey * ey) >> 14;
    const int32_t L = LF[li > 255 ? 255 : li];
    const int32_t wv = WV[k] < 0 ? -WV[k] : WV[k];
    int32_t gl = GL[((a - atan2i(ey, ex) - 16384) & 32767) >> 7] + (wv >> 4);
    if (gl > 256) gl = 256;
    const int32_t g = (gl * L) >> 8;
    const int32_t nr = ((180 * L) >> 8) + ((75 * g) >> 8);
    const int32_t ng = ((28 * L) >> 8) + ((170 * g) >> 8);
    const int32_t nb = ((24 * L) >> 8) + ((150 * g) >> 8);
    const int32_t sr = ((100 * L) >> 8) + ((155 * g) >> 8);
    const int32_t sg = ((112 * L) >> 8) + ((143 * g) >> 8);
    const int32_t sb = ((136 * L) >> 8) + ((119 * g) >> 8);
    const int32_t pr = (190 * L) >> 8;
    const int32_t pg = (150 * L) >> 8;
    const int32_t pb = (80 * L) >> 8;
    // the box the lozenge can reach: half its length along the needle, 30 sixteenths across
    const int32_t aca = ca < 0 ? -ca : ca;
    const int32_t asa = sa < 0 ? -sa : sa;
    const int32_t bx = ((HALF * aca + 28 * asa) >> 14) + 2;
    const int32_t by = ((HALF * asa + 28 * aca) >> 14) + 2;
    const int32_t x0 = imax(0, (cx - bx - 8) >> 4);
    const int32_t x1 = imin(W - 1, (cx + bx - 8) >> 4);
    const int32_t y0 = imax(0, (cy - by - 8) >> 4);
    const int32_t y1 = imin(H - 1, (cy + by - 8) >> 4);
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t py = y * 16 + 8 - cy;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t px = x * 16 + 8 - cx;
        const int32_t u = (px * ca + py * sa) >> 14;
        const int32_t au = u < 0 ? -u : u;
        if (au > HALF) continue;
        int32_t v = (py * ca - px * sa) >> 14;
        if (v < 0) v = -v;
        const int32_t wd = 20 - (20 * au) / HALF + 8;
        const int32_t cov = wd - v;
        if (cov <= 0) continue;
        const int32_t cv = cov > 16 ? 16 : cov;
        const int p = y * W + x;
        const int32_t r = u > 0 ? nr : sr;
        const int32_t gg = u > 0 ? ng : sg;
        const int32_t bb = u > 0 ? nb : sb;
        FR[p] = (uint8_t)(FR[p] + (((r - FR[p]) * cv) >> 4));
        FG[p] = (uint8_t)(FG[p] + (((gg - FG[p]) * cv) >> 4));
        FB[p] = (uint8_t)(FB[p] + (((bb - FB[p]) * cv) >> 4));
        // the brass cap over the pivot
        const int32_t d2 = u * u + v * v;
        if (d2 < 169) {
          const int32_t cb = (169 - d2) >> 3;
          FR[p] = (uint8_t)(FR[p] + (((pr - FR[p]) * cb) >> 4));
          FG[p] = (uint8_t)(FG[p] + (((pg - FG[p]) * cb) >> 4));
          FB[p] = (uint8_t)(FB[p] + (((pb - FB[p]) * cb) >> 4));
        }
      }
    }
  }
  for (int p = 0; p < NPIX; p++) PFCanvas::setPixel(p & 63, p >> 6, FR[p], FG[p], FB[p]);
  PFCanvas::present();
}
}  // namespace EwingArray
