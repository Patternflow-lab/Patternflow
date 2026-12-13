// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Periastron
// Author:  patternflow-lab
// Lineage: original, pattern round 456; colliding-wind dust in Wolf-Rayet binaries, the pinwheel of WR 104 (Peter Tuthill, John Monnier and William Danchi, 1999) and the triple Apep (Joseph Callingham and others, 2019), with the chaotic three-body problem of Henri Poincare (1890) worked in integers, all from memory
// Twin:    incoming/pattern-study/patterns/periastron.js (the JavaScript is the source of truth)
//
// The device's copy of Periastron, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs, and the three stars, whose dance is chaotic, stay in step with the
// JavaScript for as long as it runs. A step is eight substeps of the three
// pairs' softened pull, each pair one integer square root and four 64-bit
// divisions, then the dust: each Wolf-Rayet pair throws two to ten parcels a
// step, each from six sine reads and a dozen multiplies. Nothing about a grain
// is integrated: it keeps where it formed, its velocity and the step it formed,
// and a frame works out its place from the clock, two multiplies an axis, reads
// its light and warmth from one table by its squared distance from the stars,
// and adds it to the four LEDs round it in a light plane and a light-times-
// warmth plane. Each lit LED then divides the two for its warmth and goes
// through one tone table and the warmth ramp. The first update runs a minute of
// the dance before the first frame. The grains (83 KB) and the two planes
// (64 KB) are allocated once in setup(), which also builds every table. No libm
// call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Periastron {
const char* NAME = "Periastron";
const char* const KNOB_LABELS[4] = {"Hierarchy", "Wind", "Momentum", "Tilt"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int NG = 5000;          // dust grains, a ring
constexpr int32_t TICK = 33333;   // microseconds a step
constexpr int NS = 8;             // substeps a step, so a substep is 1/240 s
constexpr int32_t AGEMAX = 1800;  // a grain is gone after a minute
constexpr int32_t CX8 = 32 << 8;  // the system's centre on the panel, 256ths of an LED
constexpr int32_t CY8 = 64 << 8;
constexpr int64_t EPS2 = 6 << 16;         // the softening, 6 LED^2 in Q16
constexpr int64_t GQ1 = 763539089LL;      // G = 40 LED^3/s^2 a unit mass: 40 * 2^40 / 240^2
constexpr int64_t KXN = 59652;            // the cluster's pull back to the middle, across
constexpr int64_t KYN = 23861;            // and up and down
constexpr int32_t M0 = 8192;              // the Wolf-Rayet star, Q12
constexpr int32_t M1 = 4096;              // its O-star partner
constexpr int32_t RMAX = 160 << 20;       // a star past this from the middle is brought back
constexpr int64_t SEP0 = 12 << 8;         // the separation at which a pair throws three parcels a step, each with light 240, Q8
constexpr int NQ = 2048;
constexpr int32_t FLOOR = 64;
constexpr int SQ = 144;

float hierarchyK = 0.0f, windK = 2.0f, momentumK = 0.0f, tiltK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint16_t BR[NQ];
static uint8_t TT[NQ];
static uint8_t PR[256];
static uint8_t PG[256];
static uint8_t PB[256];
static uint8_t TONE[4096];
static int16_t STAR[SQ];

static int16_t* gx = nullptr;  // where each grain formed, Q8 LEDs
static int16_t* gy = nullptr;
static int16_t* gz = nullptr;
static int16_t* gvx = nullptr;  // its velocity, Q12 LEDs a step
static int16_t* gvy = nullptr;
static int16_t* gvz = nullptr;
static int32_t* gt = nullptr;  // the step it formed
static uint8_t* gw = nullptr;  // its light
static uint32_t* L = nullptr;  // light
static uint32_t* TM = nullptr;  // light times warmth

// the stars: places in Q20 LEDs, velocities in Q24 LEDs a substep, masses in Q12
static int32_t sx_[3] = {0, 0, 0};
static int32_t sy_[3] = {0, 0, 0};
static int32_t svx[3] = {0, 0, 0};
static int32_t svy[3] = {0, 0, 0};
static int32_t sm[3] = {M0, M1, 4096};
static int32_t gi = 0;
static int32_t T = 0;
static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
static int32_t AX[3];
static int32_t AY[3];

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
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x *= 2;
  int64_t lo = x / 2;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int q = 0; q < NQ; q++) {
    BR[q] = (uint16_t)((256 * 12) / (12 + (int32_t)isqrt(4 * q)));
    TT[q] = (uint8_t)((215 * 400) / (400 + 4 * q));
  }
  {
    static const int16_t st[6][4] = {
        {0, 255, 26, 6}, {50, 255, 48, 10}, {110, 255, 100, 22}, {170, 255, 165, 60}, {215, 255, 228, 170}, {255, 190, 210, 255},
    };
    for (int k = 0; k < 5; k++) {
      const int16_t* a = st[k];
      const int16_t* b = st[k + 1];
      for (int t = a[0]; t <= b[0]; t++) {
        const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
        PR[t] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
        PG[t] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
        PB[t] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
      }
    }
  }
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)(i ? 22 + (i * 228) / (i + 300) : 0);
  for (int q = 0; q < SQ; q++) STAR[q] = (int16_t)((9600 * 4) / (4 + q) - 200);
  if (!gx) {
    gx = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gy = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gz = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gvx = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gvy = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gvz = (int16_t*)PFMem::alloc(NG * sizeof(int16_t));
    gt = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
    gw = (uint8_t*)PFMem::alloc(NG);
    L = (uint32_t*)PFMem::alloc(NPIX * sizeof(uint32_t));
    TM = (uint32_t*)PFMem::alloc(NPIX * sizeof(uint32_t));
  }
  if (gt)
    for (int k = 0; k < NG; k++) gt[k] = -100000;
}

static bool ready() { return gx && gy && gz && gvx && gvy && gvz && gt && gw && L && TM; }

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(hierarchyK * 4096.0f), 0, 4096);
  k2V = clampI(PFMath::ifloor(windK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(momentumK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(tiltK * 4096.0f), 0, 4096);
  sm[2] = 4915 - ((k1V * 4096) >> 12);  // 1.2 down to 0.2
}

// keep the centre of mass in the middle and at rest
static void recentre() {
  const int64_t M = (int64_t)sm[0] + sm[1] + sm[2];
  const int32_t cx = (int32_t)(((int64_t)sm[0] * sx_[0] + (int64_t)sm[1] * sx_[1] + (int64_t)sm[2] * sx_[2]) / M);
  const int32_t cy = (int32_t)(((int64_t)sm[0] * sy_[0] + (int64_t)sm[1] * sy_[1] + (int64_t)sm[2] * sy_[2]) / M);
  const int32_t px = (int32_t)(((int64_t)sm[0] * svx[0] + (int64_t)sm[1] * svx[1] + (int64_t)sm[2] * svx[2]) / M);
  const int32_t py = (int32_t)(((int64_t)sm[0] * svy[0] + (int64_t)sm[1] * svy[1] + (int64_t)sm[2] * svy[2]) / M);
  for (int i = 0; i < 3; i++) {
    sx_[i] -= cx;
    sy_[i] -= cy;
    svx[i] -= px;
    svy[i] -= py;
  }
}

// the circular speed at separation d8 (Q8) round mass M (Q12), in Q24 LEDs a substep
static int64_t vcirc(int64_t M, int64_t d8) { return isqrt((((GQ1 * M) / 4096) * 65536) / d8); }

static void initWorld() {
  seed = (rnd32() | 1u);
  // the binary: 8 to 11 LEDs apart, a little short of circular speed
  const int64_t d8 = (8 << 8) + rndInt(768);
  const int32_t a = (int32_t)(nextR() & 4095);
  const int64_t c = SIN[(a + 1024) & 4095];
  const int64_t s = SIN[a];
  const int64_t M01 = (int64_t)sm[0] + sm[1];
  const int64_t v = (vcirc(M01, d8) * (3500 + rndInt(500))) / 4096;
  const int64_t r0 = ((d8 * sm[1]) / M01) * 4096;  // Q20
  const int64_t r1 = ((d8 * sm[0]) / M01) * 4096;
  sx_[0] = (int32_t)(-((r0 * c) / 16384));
  sy_[0] = (int32_t)(-((r0 * s) / 16384));
  sx_[1] = (int32_t)((r1 * c) / 16384);
  sy_[1] = (int32_t)((r1 * s) / 16384);
  const int64_t v0 = (v * sm[1]) / M01;
  const int64_t v1 = (v * sm[0]) / M01;
  svx[0] = (int32_t)((v0 * s) / 16384);
  svy[0] = (int32_t)(-((v0 * c) / 16384));
  svx[1] = (int32_t)(-((v1 * s) / 16384));
  svy[1] = (int32_t)((v1 * c) / 16384);
  // the third: 16 to 22 LEDs out, falling in at well under circular speed
  const int64_t D8 = (16 << 8) + rndInt(1536);
  const int32_t b = (int32_t)(nextR() & 4095);
  const int64_t cb = SIN[(b + 1024) & 4095];
  const int64_t sb = SIN[b];
  const int64_t v3 = (vcirc(M01 + sm[2], D8) * (2400 + rndInt(1000))) / 4096;
  sx_[2] = (int32_t)((D8 * 4096 * cb) / 16384);
  sy_[2] = (int32_t)((D8 * 4096 * sb) / 16384);
  svx[2] = (int32_t)(-((v3 * sb) / 16384));
  svy[2] = (int32_t)((v3 * cb) / 16384);
  recentre();
}

// one substep: every pair's softened pull and the cluster's pull to the middle, a kick and then a drift
static void substep() {
  for (int i = 0; i < 3; i++) {
    AX[i] = (int32_t)(-(((int64_t)sx_[i] * KXN) / 4294967296LL));
    AY[i] = (int32_t)(-(((int64_t)sy_[i] * KYN) / 4294967296LL));
  }
  for (int i = 0; i < 2; i++) {
    for (int j = i + 1; j < 3; j++) {
      const int64_t dx = (sx_[j] - sx_[i]) >> 12;
      const int64_t dy = (sy_[j] - sy_[i]) >> 12;
      const int64_t r2 = dx * dx + dy * dy + EPS2;
      const int64_t r3 = r2 * isqrt(r2);
      const int64_t gI = (GQ1 * sm[i]) / 4096;
      const int64_t gJ = (GQ1 * sm[j]) / 4096;
      AX[i] += (int32_t)((gJ * dx) / r3);
      AY[i] += (int32_t)((gJ * dy) / r3);
      AX[j] -= (int32_t)((gI * dx) / r3);
      AY[j] -= (int32_t)((gI * dy) / r3);
    }
  }
  for (int i = 0; i < 3; i++) {
    svx[i] += AX[i];
    svy[i] += AY[i];
    sx_[i] += svx[i] >> 4;
    sy_[i] += svy[i] >> 4;
  }
}

// dust where the Wolf-Rayet star's wind meets companion p's, at a rate that falls as the cube of their separation:
// two to ten parcels a step, each carrying dust in proportion to the rate, leaving the meeting point on the shock
// cone at the wind's speed
static void dust(int p) {
  const int64_t dx = (sx_[p] - sx_[0]) >> 12;
  const int64_t dy = (sy_[p] - sy_[0]) >> 12;
  const int64_t d2 = dx * dx + dy * dy + 1;
  // (SEP0 / d)^2 in Q12, then to the power 3/2
  int64_t q = (SEP0 * SEP0 * 4096) / d2;
  if (q > 16384) q = 16384;
  const int32_t g = (int32_t)((q * isqrt(q * 4096)) / 4096);
  // a parcel's light, 240 at SEP0 and all a parcel holds from 12 LEDs in; past 31 LEDs the dust is too thin to see
  const int32_t wq = imin(255, (g * 240) >> 12);
  if (wq < 8) return;
  const int64_t d8 = isqrt(d2);
  const int32_t ux = (int32_t)((dx * 16384) / d8);
  const int32_t uy = (int32_t)((dy * 16384) / d8);
  // the shock cone's half-angle and the meeting point, by the momentum ratio: 20 degrees and 0.93 of the way from the
  // Wolf-Rayet star at 0.005, 50 degrees and 0.75 at 0.055, 80 degrees and 0.56 at 0.6
  const int32_t th0 = 569 + ((k3V * 341) >> 12);
  const int64_t f0 = 3068 - ((k3V * 758) >> 12);
  const int32_t sx = clampI((int32_t)(sx_[0] + (((int64_t)(sx_[p] - sx_[0]) * f0) / 4096)) >> 12, -32000, 32000);
  const int32_t sy = clampI((int32_t)(sy_[0] + (((int64_t)(sy_[p] - sy_[0]) * f0) / 4096)) >> 12, -32000, 32000);
  // the meeting point's own velocity, Q24 LEDs a substep to Q12 LEDs a step
  const int32_t vsx = (int32_t)(((int64_t)svx[0] * (4096 - f0) + (int64_t)svx[p] * f0) / 4096) >> 9;
  const int32_t vsy = (int32_t)(((int64_t)svy[0] * (4096 - f0) + (int64_t)svy[p] * f0) / 4096) >> 9;
  const int32_t vw = 102 + ((k2V * 120) >> 12);  // 0.75 + 0.875 Wind LEDs a second, as Q12 LEDs a step
  // how fast the line through the pair turns, in sine steps a step, from their relative velocity in Q8 LEDs a step
  const int64_t rvx = (svx[p] - svx[0]) >> 13;
  const int64_t rvy = (svy[p] - svy[0]) >> 13;
  int64_t omr = ((dx * rvy - dy * rvx) * 652) / d2;
  if (omr > 512) omr = 512;
  if (omr < -512) omr = -512;
  const int32_t om = (int32_t)omr;
  // two parcels a step, more as the rate climbs and more again as the cone sweeps faster
  const int32_t np = 2 + imin(4, g >> 12) + ((om < 0 ? -om : om) >> 7);
  for (int32_t n = 0; n < np; n++) {
    const uint32_t u = nextR();
    const int32_t th = th0 - 96 + (int32_t)((u & 255) >> 1) + (int32_t)((u >> 8) & 63);
    const int32_t ps = ((((u >> 16) & 1) ? 2048 : 0) + (int32_t)((u >> 17) & 127) - 64) & 4095;
    const int32_t ct = SIN[(th + 1024) & 4095];
    const int32_t sn = SIN[th];
    const int32_t cp = SIN[(ps + 1024) & 4095];
    const int32_t sp = SIN[ps];
    const int32_t sc = (sn * cp) >> 14;
    // formed a fraction f of a step ago, where the meeting point was then, and coasting since
    const int32_t f = (int32_t)(u >> 25) << 5;
    const int32_t ph = (-((om * f) / 4096)) & 4095;
    const int32_t cr = SIN[(ph + 1024) & 4095];
    const int32_t sr = SIN[ph];
    const int32_t ax = ((ct * ux) >> 14) - ((sc * uy) >> 14);
    const int32_t ay = ((ct * uy) >> 14) + ((sc * ux) >> 14);
    const int32_t dxq = ((ax * cr) >> 14) - ((ay * sr) >> 14);
    const int32_t dyq = ((ax * sr) >> 14) + ((ay * cr) >> 14);
    const int32_t dzq = (sn * sp) >> 14;
    const int32_t k = gi;
    gi = k + 1 >= NG ? 0 : k + 1;
    const int32_t vx = (vw * dxq) >> 14;
    const int32_t vy = (vw * dyq) >> 14;
    const int32_t vz = (vw * dzq) >> 14;
    gx[k] = (int16_t)(sx + (((vx - vsx) * f) >> 12));
    gy[k] = (int16_t)(sy + (((vy - vsy) * f) >> 12));
    gz[k] = (int16_t)((vz * f) >> 12);
    gvx[k] = (int16_t)vx;
    gvy[k] = (int16_t)vy;
    gvz[k] = (int16_t)vz;
    gt[k] = T;
    gw[k] = (uint8_t)((wq * (150 + (int32_t)(((nextR() >> 24) * 105) >> 8))) >> 8);
  }
}

static void step() {
  for (int k = 0; k < NS; k++) substep();
  recentre();
  for (int i = 0; i < 3; i++) {
    if (sx_[i] > RMAX || sx_[i] < -RMAX) svx[i] = -svx[i];
    if (sy_[i] > RMAX || sy_[i] < -RMAX) svy[i] = -svy[i];
  }
  T++;
  dust(1);
  dust(2);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hierarchyK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &windK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &momentumK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tiltK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    // a minute of the dance before the first frame, so the panel opens on a full tangle
    for (int32_t k = 0; k < AGEMAX; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// add light v of warmth t at (x, y) in 256ths of an LED to the four LEDs round it
static void splat(int32_t x, int32_t y, int32_t v, int32_t t) {
  const int32_t u = x - 128;
  const int32_t w = y - 128;
  const int32_t ix = u >> 8;
  const int32_t iy = w >> 8;
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  const int32_t fx = u & 255;
  const int32_t fy = w & 255;
  const int32_t a = (v * (256 - fy)) >> 8;
  const int32_t c = (v * fy) >> 8;
  if (iy >= 0) {
    const int32_t o = iy * W + ix;
    if (ix >= 0) {
      const int32_t e = (a * (256 - fx)) >> 8;
      L[o] += (uint32_t)e;
      TM[o] += (uint32_t)(e * t);
    }
    if (ix + 1 < W) {
      const int32_t e = (a * fx) >> 8;
      L[o + 1] += (uint32_t)e;
      TM[o + 1] += (uint32_t)(e * t);
    }
  }
  if (iy + 1 < H) {
    const int32_t o = (iy + 1) * W + ix;
    if (ix >= 0) {
      const int32_t e = (c * (256 - fx)) >> 8;
      L[o] += (uint32_t)e;
      TM[o] += (uint32_t)(e * t);
    }
    if (ix + 1 < W) {
      const int32_t e = (c * fx) >> 8;
      L[o + 1] += (uint32_t)e;
      TM[o + 1] += (uint32_t)(e * t);
    }
  }
}

static void star(int32_t x, int32_t y, int32_t k) {
  const int32_t cx = x >> 8;
  const int32_t cy = y >> 8;
  for (int32_t j = cy - 3; j <= cy + 3; j++) {
    if (j < 0 || j >= H) continue;
    const int32_t dy = ((j << 8) + 128 - y) >> 6;
    for (int32_t i = cx - 3; i <= cx + 3; i++) {
      if (i < 0 || i >= W) continue;
      const int32_t dx = ((i << 8) + 128 - x) >> 6;
      const int32_t q = dx * dx + dy * dy;
      if (q >= SQ) continue;
      const int32_t v = (STAR[q] * k) >> 8;
      if (v <= 0) continue;
      const int32_t o = j * W + i;
      L[o] += (uint32_t)v;
      TM[o] += (uint32_t)(v * 255);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  memset(L, 0, NPIX * sizeof(uint32_t));
  memset(TM, 0, NPIX * sizeof(uint32_t));
  // the view: the stars' plane turned round the upright axis by Tilt, up to 82 degrees
  const int32_t ti = (k4V * 933) >> 12;
  const int32_t ci = SIN[(ti + 1024) & 4095];
  const int32_t si = SIN[ti];
  // the stars' light centre, which warms the dust: the three weighted by mass
  const int64_t M = (int64_t)sm[0] + sm[1] + sm[2];
  const int32_t lx = (int32_t)(((int64_t)sm[0] * sx_[0] + (int64_t)sm[1] * sx_[1] + (int64_t)sm[2] * sx_[2]) / M) >> 12;
  const int32_t ly = (int32_t)(((int64_t)sm[0] * sy_[0] + (int64_t)sm[1] * sy_[1] + (int64_t)sm[2] * sy_[2]) / M) >> 12;
  for (int k = 0; k < NG; k++) {
    const int32_t age = T - gt[k];
    if (age >= AGEMAX) continue;
    const int32_t y8 = gy[k] + ((gvy[k] * age) >> 4);
    const int32_t Y = CY8 + y8;
    if (Y < -256 || Y >= (H + 1) << 8) continue;
    const int32_t x8 = gx[k] + ((gvx[k] * age) >> 4);
    const int32_t z8 = gz[k] + ((gvz[k] * age) >> 4);
    const int32_t X = CX8 + (int32_t)(((int64_t)x8 * ci - (int64_t)z8 * si) >> 14);
    if (X < -256 || X >= (W + 1) << 8) continue;
    const int32_t ax = clampI((x8 - lx) >> 4, -2048, 2048);
    const int32_t ay = clampI((y8 - ly) >> 4, -2048, 2048);
    const int32_t az = clampI(z8 >> 4, -2048, 2048);
    int32_t q = (ax * ax + ay * ay + az * az) >> 10;
    if (q >= NQ) q = NQ - 1;
    splat(X, Y, (gw[k] * BR[q] * 5) >> 8, TT[q]);
  }
  for (int i = 0; i < 3; i++) {
    const int32_t X = CX8 + (int32_t)(((int64_t)(sx_[i] >> 12) * ci) >> 14);
    const int32_t Y = CY8 + (sy_[i] >> 12);
    star(X, Y, i == 0 ? 256 : 200);
  }
  for (int32_t o = 0; o < NPIX; o++) {
    const int32_t l = (int32_t)L[o];
    if (l <= FLOOR) continue;
    const int32_t t = imin(255, (int32_t)(TM[o] / (uint32_t)l));
    const int32_t lum = TONE[imin(4095, l - FLOOR)];
    PFCanvas::setPixel(o & 63, o >> 6, (uint8_t)((PR[t] * lum) >> 8), (uint8_t)((PG[t] * lum) >> 8),
                       (uint8_t)((PB[t] * lum) >> 8));
  }
  PFCanvas::present();
}
}  // namespace Periastron
