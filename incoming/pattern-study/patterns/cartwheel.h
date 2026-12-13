// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cartwheel
// Author:  patternflow-lab
// Lineage: original, pattern round 454; the collisional ring galaxies of Richard Lynds and Alar Toomre (1976), whose kinematic model has each star's radius go as R0 - A sin(kappa t) after a central impulse so that the crowding of neighbouring orbits makes an expanding ring, and the Cartwheel galaxy (ESO 350-40) with its blue outer ring of new stars and redder inner ring, all from memory
// Twin:    incoming/pattern-study/patterns/cartwheel.js (the JavaScript is the source of truth)
//
// The device's copy of Cartwheel, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. Nothing is integrated: each star keeps its guiding radius, its turn and
// radial swing a step, and how the kick's reach and the swing change outward,
// all worked out once when a visitor comes through, and its place at any step
// follows from the clock. A step reads two sines for the swing, two for the
// angle and does some fifteen multiplies a star, and for a star still holding
// gas a few more for how squeezed its neighbours are, in the same pass that
// draws it. An old star's light goes to the one cell it is in on a half-size
// grid; a burst's cool light goes to the four cells round it there, and while
// it is hot, its hot light to those cells and to the four LEDs round it. A
// frame widens the half grids along their rows, adds the core and the visitors
// from two glow tables, and then runs down the columns row by row, only across
// the LEDs a row's light reaches, putting each lit LED through one 4096-step
// tone table. The stars (82 KB) and the light (56 KB) are allocated once in
// setup(), which also builds every table. No libm call runs, and nothing is
// allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Cartwheel {
const char* NAME = "Cartwheel";
const char* const KNOB_LABELS[4] = {"Offset", "Mass", "Tilt", "Gas"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int HW = W >> 1;
constexpr int HH = H >> 1;
constexpr int N = 2100;           // stars
constexpr int32_t TICK = 33333;   // microseconds a step
constexpr int32_t PH = 1048576;   // a phase turn
constexpr int32_t CX8 = 32 << 8;  // the galaxy's centre on the panel, in 256ths of an LED
constexpr int32_t CY8 = 64 << 8;
constexpr int32_t RC8 = 7 << 8;     // the core radius of the rotation curve
constexpr int32_t RS8 = 6 << 8;     // the radius inside which the kick fades
constexpr int32_t RMAX8 = 66 << 8;  // the disc's edge
constexpr int32_t TAU0 = 2000;      // steps since the first collision at the first frame
constexpr int32_t WSTEP = 4;        // the warm-up runs the stars' ages in strides of four steps
constexpr int32_t AGEMAX = 2047;    // a burst's light is gone after this many steps
constexpr int32_t CTH = 1434;       // squeezed to 0.35 of their spacing or tighter is the crest
constexpr int32_t OW = 25;          // one old star's light
constexpr int32_t KP = 2048;        // how far an edge-on hit pushes the core, 256ths of an LED
constexpr int32_t FLOOR = 48;       // the faintest light, taken off before the old and young light mix
constexpr int NB = 264;
constexpr int NQ = 784;
constexpr int GQ = 256;

float offsetK = 0.0f, massK = 2.0f, tiltK = 0.0f, gasK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t EXPT[256];
static int32_t CDF[NB];
static int16_t AYL[256];
static int16_t AYH[256];
static int16_t SNL[48];
static int16_t NUC[NQ];
static int16_t GAL[GQ];
static uint8_t TONE[4096];

static int32_t* r0 = nullptr;   // guiding radius, 256ths of an LED
static int32_t* a0 = nullptr;   // angle at step 0 of the clock, phase
static int32_t* omA = nullptr;  // turn a step, phase
static int32_t* kpA = nullptr;  // radial swing a step, sixteenths of a phase unit
static int32_t* kdA = nullptr;  // and how that changes outward
static int16_t* gqA = nullptr;  // how much of the kick reaches this radius, Q12
static int16_t* gdA = nullptr;  // and how that changes outward, Q16 per LED
static int16_t* tqA = nullptr;  // the swing's push along the orbit
static int16_t* cdA = nullptr;  // cosine of the angle from the impact point, Q14
static int32_t* hrA = nullptr;  // the radius it was born at, which a kick along the radius does not change
static int16_t* hcA = nullptr;  // how far its circle has still to go back there since the last visitor
static int16_t* wqA = nullptr;  // how much of the core's drift it shares, Q12: all of it near the core, a tenth by 36 LEDs
static uint16_t* ageA = nullptr;  // steps since its burst
static uint8_t* gasA = nullptr;   // 1 while it still has gas to burst
static uint8_t* fpA = nullptr;    // flicker phase
static uint16_t* hl = nullptr;  // the old stars' light and the bursts' cool light on the half grid
static uint16_t* hh = nullptr;  // the bursts' hot light on the half grid
static uint16_t* yh = nullptr;  // and its knots at full size
static uint16_t* LO = nullptr;  // one frame's glows: the core and the visitors
static uint16_t* XO = nullptr;  // the half grids widened along their rows
static uint16_t* XH = nullptr;

static uint32_t seed = 1, es = 1;
static int32_t T = 0, tau = 0, nxt = 6000, ia = 0, na = 0, ov = 0, nv = 0;
static int32_t mf = 4096, nm = 4096, ex = 0, ne = 0;  // the visitors' masses against the knob's and added offsets
static int32_t dx0 = 0, dy0 = 0;  // the core's drift left from the visitors before, in the disc's plane, 256ths of an LED
static int32_t gr = 4096;  // the gas the disc holds, Q12: each burst uses some and it gathers again a step at a time
static int32_t sn = -1, snt = 0, snw = 90;
static int32_t wob[3] = {0, 0, 0};
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
static int32_t P[2];
static int32_t V[4];
static int32_t S[2];

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
// the sky's own stream for the collisions, the visitors and the supernovae, so a knob does not reshuffle them
static inline uint32_t nextE() {
  uint32_t s = es;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  es = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextE() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t sinP(int32_t p) { return SIN[(p >> 8) & 4095]; }
static inline int32_t cosP(int32_t p) { return SIN[((p >> 8) + 1024) & 4095]; }

static int32_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x <<= 1;
  int64_t lo = x >> 1;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return (int32_t)lo;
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
  {
    int32_t e = 4096;
    for (int i = 0; i < 256; i++) {
      EXPT[i] = (int16_t)e;
      e = (e * 3970) >> 12;
    }
  }
  {
    // the disc: stars by radius as R e^(-R / 9 LEDs), cumulative over quarter LEDs, normalised to 65536
    static int32_t w[NB];
    int32_t e = 65536;
    int64_t sum = 0;
    for (int k = 0; k < NB; k++) {
      w[k] = ((2 * k + 1) * e) >> 8;
      sum += w[k];
      e = (e * 63741) >> 16;
    }
    int64_t acc = 0;
    for (int k = 0; k < NB; k++) {
      acc += w[k];
      CDF[k] = (int32_t)((acc * 65536) / sum);
    }
  }
  {
    int32_t a = 4608 << 4;
    int32_t b = 768 << 4;
    for (int j = 0; j < 256; j++) {
      AYL[j] = (int16_t)((a + b) >> 4);
      a = (a * 3943) >> 12;
      b = (b * 4053) >> 12;
      const int32_t t = imin(4096, (j * 4096) / 82);
      AYH[j] = (int16_t)(4096 - t);
    }
  }
  for (int i = 0; i < 48; i++) SNL[i] = (int16_t)(i < 3 ? 2400 * (i + 1) : (7200 * EXPT[imin(255, (i - 2) * 6)]) >> 12);
  for (int q = 0; q < NQ; q++) {
    const int64_t b = 40 + q;
    NUC[q] = (int16_t)(((int64_t)1126 * 40 * isqrt(40 << 12)) / (b * isqrt(b << 12)));
  }
  for (int q = 0; q < GQ; q++) {
    const int64_t b = 24 + q;
    GAL[q] = (int16_t)(((int64_t)700 * 24 * isqrt(24 << 12)) / (b * isqrt(b << 12)));
  }
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)((i * 250) / (i + 200));
  if (!r0) {
    r0 = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    a0 = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    omA = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    kpA = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    kdA = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    gqA = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    gdA = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    tqA = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    cdA = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    hrA = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    hcA = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    wqA = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    ageA = (uint16_t*)PFMem::alloc(N * sizeof(uint16_t));
    gasA = (uint8_t*)PFMem::alloc(N);
    fpA = (uint8_t*)PFMem::alloc(N);
    hl = (uint16_t*)PFMem::alloc(HW * HH * sizeof(uint16_t));
    hh = (uint16_t*)PFMem::alloc(HW * HH * sizeof(uint16_t));
    yh = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    LO = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    XO = (uint16_t*)PFMem::alloc(HH * W * sizeof(uint16_t));
    XH = (uint16_t*)PFMem::alloc(HH * W * sizeof(uint16_t));
  }
}

static bool ready() {
  return r0 && a0 && omA && kpA && kdA && gqA && gdA && tqA && cdA && hrA && hcA && wqA && ageA && gasA && fpA && hl && hh && yh && LO && XO && XH;
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(offsetK * 4096.0f), 0, 4096);
  k2V = clampI(PFMath::ifloor(massK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(tiltK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(gasK * 4096.0f), -4096, 4096);
}

// the orbit at guiding radius r (256ths): turn, radial swing (sixteenths) and the kick's reach (Q12)
static int32_t orbOm(int32_t r) { return (17805 * 256) / isqrt((int64_t)r * r + (int64_t)RC8 * RC8); }
static int32_t orbKp(int32_t r) {
  const int32_t om = orbOm(r);
  const int32_t q = (r * r) / ((r * r + RC8 * RC8) >> 12);
  const int32_t s = isqrt((int64_t)(16384 - 2 * q) << 12);
  return (om * s) >> 8;
}
static int32_t reach(int32_t r) { return (r * r) / ((r * r + RS8 * RS8) >> 12); }

// set star i on a circle of radius r at angle p now, and work out its orbit
static void place(int32_t i, int32_t r, int32_t p) {
  r = imax(256, imin(RMAX8, r));
  const int32_t om = orbOm(r);
  const int32_t kp = orbKp(r);
  r0[i] = r;
  omA[i] = om;
  kpA[i] = kp;
  kdA[i] = (orbKp(r + 64) - kp) * 4;
  const int32_t g = reach(r);
  gqA[i] = (int16_t)g;
  gdA[i] = (int16_t)((reach(r + 64) - g) * 64);
  const int32_t ratio = (2 * om * 65536) / kp;  // 2 Omega / kappa in Q12, kp being in sixteenths
  tqA[i] = (int16_t)((ratio * 10430) / (r * 16));
  a0[i] = (int32_t)(((uint32_t)p - (uint32_t)om * (uint32_t)T) & (uint32_t)(PH - 1));
  cdA[i] = (int16_t)cosP(p - ia);
}

// the next visitor: where it will hit and how fast it moves through the disc
static void plan() {
  na = rndInt(1024) << 10;
  nv = 40 + rndInt(40);
  nm = 2253 + rndInt(3891);
  ne = rndInt(1434);
  nxt = 3300 + rndInt(1500);
}

static void initWorld() {
  seed = rnd32() | 1u;
  es = rnd32() | 1u;
  mf = 4096;
  ex = 0;
  dx0 = 0;
  dy0 = 0;
  gr = 4096;
  plan();
  ia = na;
  ov = nv;
  plan();
  T = 0;
  tau = 0;
  sn = -1;
  snt = 0;
  snw = 90;
  wob[0] = wob[1] = wob[2] = 0;
  for (int32_t i = 0; i < N; i++) {
    const uint32_t u = nextR();
    const int32_t v = (int32_t)(u & 65535);
    int32_t lo = 0;
    int32_t hi = NB - 1;
    while (lo < hi) {
      const int32_t m = (lo + hi) >> 1;
      if (CDF[m] < v) lo = m + 1;
      else hi = m;
    }
    const int32_t r = (lo << 6) + (int32_t)((u >> 16) & 63) + 128;
    place(i, r, (int32_t)(nextR() & (PH - 1)));
    hrA[i] = r0[i];
    hcA[i] = 0;
    const int32_t rs = r0[i] >> 4;
    wqA[i] = (int16_t)((36864 * 4096) / (rs * rs + 36864));
    ageA[i] = AGEMAX + 1;
    gasA[i] = (nextR() & 255) < 200 ? 1 : 0;
    fpA[i] = (uint8_t)(nextR() & 255);
  }
}

// the kick's size and lopsidedness for these knobs and this visitor: the swing in 256ths of an LED and the offset's
// share, Q12
static inline int32_t amp() { return ((384 + ((k2V * 512) >> 12)) * mf) >> 12; }
static inline int32_t lop() { return imin(3891, ((k1V * 3891) >> 12) + ex); }

// one star's place now: returns the radius; the angle goes in P[0] and the squeeze in P[1]
static int32_t where(int32_t i, int32_t am, int32_t e12, bool squeeze) {
  const int32_t ph = ((int32_t)((uint32_t)kpA[i] * (uint32_t)tau) >> 4) & (PH - 1);
  const int32_t s = sinP(ph);
  const int32_t co = cosP(ph);
  const int32_t ef = 4096 + ((e12 * cdA[i]) >> 14);
  const int32_t a = (((am * gqA[i]) >> 12) * ef) >> 12;
  // its circle goes back to the radius it was born at, with a time constant of thirty-four seconds
  const int32_t R = r0[i] + ((hcA[i] * (4096 - EXPT[imin(255, tau >> 5)])) >> 12) - ((a * s) >> 14);
  const int32_t dphi = (((a * tqA[i]) >> 8) * ((16384 - co) >> 4)) >> 6;
  P[0] = (int32_t)(((uint32_t)a0[i] + (uint32_t)omA[i] * (uint32_t)T + (uint32_t)dphi) & (uint32_t)(PH - 1));
  if (squeeze) {
    // dR / dR0 = 1 - A' sin(kappa tau) - A kappa' tau cos(kappa tau), in Q12
    const int32_t t1 = (((((am * gdA[i]) >> 12) * ef) >> 12) * s) >> 14;
    int32_t pr = (((kdA[i] * tau) >> 4) * 201) >> 13;
    pr = clampI(pr, -131072, 131072);
    int32_t t2 = clampI((a * pr) >> 8, -65536, 65536);
    t2 = (t2 * co) >> 14;
    P[1] = 4096 - t1 - t2;
  }
  return R;
}

// the view this step: V holds cos and sin of the tilt and of the turn on the sky
static void view() {
  const int32_t tilt = 168930 + ((k3V * 75731) >> 12) + ((sinP(wob[0]) * 26000) >> 14);
  const int32_t pa = ((sinP(wob[1]) * 43000) >> 14) + ((sinP(wob[2]) * 23000) >> 14);
  V[0] = cosP(tilt);
  V[1] = sinP(tilt);
  V[2] = cosP(pa);
  V[3] = sinP(pa);
}

// an off-centre hit pulls the core and the stars round it off the middle of the ring, away from where it hit, with a
// time constant of seventeen seconds, while the drift the visitors before left settles back with one of thirty-four:
// D, in the disc's plane
static int32_t D[2];
static void shift() {
  const int32_t back = 4096 - EXPT[imin(255, tau >> 4)];
  const int32_t push = (((lop() * KP) >> 12) * back) >> 12;
  const int32_t keep = EXPT[imin(255, tau >> 5)];
  D[0] = ((dx0 * keep) >> 12) - ((push * cosP(ia)) >> 14);
  D[1] = ((dy0 * keep) >> 12) - ((push * sinP(ia)) >> 14);
}

// a point in the disc's plane (256ths of an LED), lifted h along its axis, to the panel: S[0], S[1]
static void project(int32_t xd, int32_t yd, int32_t h) {
  h = clampI(h, -25600, 25600);
  const int32_t X1 = ((xd * V[0]) >> 14) + ((h * V[1]) >> 14);
  S[0] = CX8 + ((X1 * V[2] - yd * V[3]) >> 14);
  S[1] = CY8 - ((X1 * V[3] + yd * V[2]) >> 14);
}

// add light v at (x, y) in 256ths of a cell to the four cells round it on a grid w by h
static void splat(uint16_t* L, int32_t w, int32_t h, int32_t x, int32_t y, int32_t v) {
  const int32_t u = x - 128;
  const int32_t t = y - 128;
  const int32_t ix = u >> 8;
  const int32_t iy = t >> 8;
  if (ix < -1 || ix >= w || iy < -1 || iy >= h) return;
  const int32_t fx = u & 255;
  const int32_t fy = t & 255;
  const int32_t a = (v * (256 - fy)) >> 8;
  const int32_t c = (v * fy) >> 8;
  if (iy >= 0) {
    const int32_t o = iy * w + ix;
    if (ix >= 0) L[o] = (uint16_t)imin(65535, L[o] + ((a * (256 - fx)) >> 8));
    if (ix + 1 < w) L[o + 1] = (uint16_t)imin(65535, L[o + 1] + ((a * fx) >> 8));
  }
  if (iy + 1 < h) {
    const int32_t o = (iy + 1) * w + ix;
    if (ix >= 0) L[o] = (uint16_t)imin(65535, L[o] + ((c * (256 - fx)) >> 8));
    if (ix + 1 < w) L[o + 1] = (uint16_t)imin(65535, L[o + 1] + ((c * fx) >> 8));
  }
}

// the same on both half grids at once: v to the gold light, w to the hot
static void splat2(int32_t x, int32_t y, int32_t v, int32_t w) {
  const int32_t u = x - 128;
  const int32_t t = y - 128;
  const int32_t ix = u >> 8;
  const int32_t iy = t >> 8;
  if (ix < -1 || ix >= HW || iy < -1 || iy >= HH) return;
  const int32_t fx = u & 255;
  const int32_t fy = t & 255;
  uint16_t* L = hl;
  uint16_t* G = hh;
  const int32_t a = (v * (256 - fy)) >> 8;
  const int32_t c = (v * fy) >> 8;
  const int32_t e = (w * (256 - fy)) >> 8;
  const int32_t f = (w * fy) >> 8;
  if (iy >= 0) {
    const int32_t o = iy * HW + ix;
    if (ix >= 0) {
      L[o] = (uint16_t)imin(65535, L[o] + ((a * (256 - fx)) >> 8));
      G[o] = (uint16_t)imin(65535, G[o] + ((e * (256 - fx)) >> 8));
    }
    if (ix + 1 < HW) {
      L[o + 1] = (uint16_t)imin(65535, L[o + 1] + ((a * fx) >> 8));
      G[o + 1] = (uint16_t)imin(65535, G[o + 1] + ((e * fx) >> 8));
    }
  }
  if (iy + 1 < HH) {
    const int32_t o = (iy + 1) * HW + ix;
    if (ix >= 0) {
      L[o] = (uint16_t)imin(65535, L[o] + ((c * (256 - fx)) >> 8));
      G[o] = (uint16_t)imin(65535, G[o] + ((f * (256 - fx)) >> 8));
    }
    if (ix + 1 < HW) {
      L[o + 1] = (uint16_t)imin(65535, L[o + 1] + ((c * fx) >> 8));
      G[o + 1] = (uint16_t)imin(65535, G[o + 1] + ((f * fx) >> 8));
    }
  }
}

// a new visitor has come through: every star keeps the place it has now as its new circle, its gas returns, and the
// kick starts a new swing
static void collide() {
  shift();
  dx0 = D[0];
  dy0 = D[1];
  const int32_t am = amp();
  const int32_t e12 = lop();
  ia = na;
  ov = nv;
  mf = nm;
  ex = ne;
  for (int32_t i = 0; i < N; i++) {
    const int32_t R = where(i, am, e12, false);
    const int32_t p = P[0];
    const uint32_t u = nextR();
    place(i, R + (int32_t)(u & 255) - 128, p);
    hcA[i] = (int16_t)(hrA[i] - r0[i]);
    if (((u >> 8) & 255) < 200) gasA[i] = 1;
  }
  tau = 0;
  plan();
}

// the bursts, in strides while the first visitor's swing is run up: a star still holding gas whose neighbours are
// squeezed bursts at a rate set by Gas
static void burn(int32_t stride) {
  const int32_t am = amp();
  const int32_t e12 = lop();
  const int32_t pb = (((((k4V + 4096) * 3) >> 5) * gr) >> 12) * stride;
  for (int32_t i = 0; i < N; i++) {
    ageA[i] = (uint16_t)imin(65535, ageA[i] + stride);
    if (gasA[i] == 0) continue;
    where(i, am, e12, true);
    if (P[1] < CTH && (int32_t)(nextR() & 65535) < pb) {
      ageA[i] = 0;
      gasA[i] = 0;
      gr = imax(0, gr - 3);
    }
  }
  gr = imin(4096, gr + stride);
}

// the step's light: every star's old light on the half grid, and each burst's cool light and half its hot light
// there, a quarter of it a cell since a cell spreads over four LEDs, and the other half of its hot light at full size.
// With b the step's bursts come first, from the same places
static void paint(bool b) {
  view();
  const int32_t am = amp();
  const int32_t e12 = lop();
  const int32_t yk = 1404 + (((k4V + 4096) * 7) >> 3);  // the bursts' brightness, Q12
  const int32_t pb = b ? ((((k4V + 4096) * 3) >> 5) * gr) >> 12 : 0;
  shift();
  const int32_t sx = D[0];
  const int32_t sy = D[1];
  const int32_t v0 = V[0];
  const int32_t v2 = V[2];
  const int32_t v3 = V[3];
  memset(hl, 0, HW * HH * sizeof(uint16_t));
  memset(hh, 0, HW * HH * sizeof(uint16_t));
  memset(yh, 0, NPIX * sizeof(uint16_t));
  for (int32_t i = 0; i < N; i++) {
    int32_t g = ageA[i];
    bool sq = false;
    if (b) {
      if (g < 65535) g++;
      sq = gasA[i] != 0;
    }
    const int32_t R = where(i, am, e12, sq);
    if (sq && P[1] < CTH && (int32_t)(nextR() & 65535) < pb) {
      g = 0;
      gasA[i] = 0;
      gr = imax(0, gr - 3);
    }
    ageA[i] = (uint16_t)g;
    // project() with no lift
    const int32_t p = P[0];
    const int32_t xd = ((R * cosP(p)) >> 14) + ((sx * wqA[i]) >> 12);
    const int32_t yd = ((R * sinP(p)) >> 14) + ((sy * wqA[i]) >> 12);
    const int32_t X1 = (xd * v0) >> 14;
    const int32_t x = CX8 + ((X1 * v2 - yd * v3) >> 14);
    const int32_t y = CY8 - ((X1 * v3 + yd * v2) >> 14);
    if (g < AGEMAX) {
      const int32_t j = g >> 3;
      const int32_t f =
          3072 + (SIN[(((uint32_t)fpA[i] << 4) + (uint32_t)T * (uint32_t)(23 + (fpA[i] & 15))) & 4095] >> 4);
      int32_t v = (((AYL[j] * f) >> 12) * yk) >> 12;
      if (i == sn) v += SNL[snt];
      const int32_t hot = (v * AYH[j]) >> 12;
      if (hot >= 2) {
        splat(yh, W, H, x, y, hot >> 1);
        splat2(x >> 1, y >> 1, OW + ((v - hot) >> 2), hot >> 3);
      } else {
        splat(hl, HW, HH, x >> 1, y >> 1, OW + ((v - hot) >> 2));  // after 22 s a burst has no hot light left
      }
    } else if (x >= 0 && x < W << 8 && y >= 0 && y < H << 8) {
      // an old star alone is far below what an LED shows, so its light goes to the one cell it is in
      const int32_t o = (y >> 9) * HW + (x >> 9);
      hl[o] = (uint16_t)imin(65535, hl[o] + OW);
    }
  }
  if (b) gr = imin(4096, gr + 1);
}

static void step() {
  T++;
  tau++;
  wob[0] = (wob[0] + 112) & (PH - 1);
  wob[1] = (wob[1] + 88) & (PH - 1);
  wob[2] = (wob[2] + 150) & (PH - 1);
  if (tau >= nxt) collide();
  // a supernova now and then in a young cluster
  if (sn >= 0) {
    snt++;
    if (snt >= 48) sn = -1;
  } else if (--snw <= 0) {
    snw = 60 + rndInt(150);
    const int32_t i = rndInt(N);
    if (ageA[i] < 600) {
      sn = i;
      snt = 0;
    }
  }
  paint(true);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &offsetK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &massK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gasK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    // the first visitor came through TAU0 steps ago: the stars' places follow from the clock, and their bursts are
    // run in strides
    for (int32_t k = 0; k < TAU0; k += WSTEP) {
      T += WSTEP;
      tau += WSTEP;
      burn(WSTEP);
    }
    paint(false);
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// a soft glow from table G (by squared distance in sixteenths) of n entries at (x, y) in 256ths, scaled by k in Q12
static void glow(const int16_t* G, int32_t n, int32_t x, int32_t y, int32_t k) {
  const int32_t rr = isqrt(n) >> 2;
  const int32_t cx = x >> 8;
  const int32_t cy = y >> 8;
  for (int32_t j = cy - rr; j <= cy + rr; j++) {
    if (j < 0 || j >= H) continue;
    const int32_t dy = ((j << 8) + 128 - y) >> 6;
    for (int32_t i = cx - rr; i <= cx + rr; i++) {
      if (i < 0 || i >= W) continue;
      const int32_t dx = ((i << 8) + 128 - x) >> 6;
      const int32_t q = dx * dx + dy * dy;
      if (q >= n) continue;
      const int32_t o = j * W + i;
      LO[o] = (uint16_t)imin(65535, LO[o] + ((G[q] * k) >> 12));
    }
  }
}

// the half grids to the LEDs, along the rows first: each LED takes its own cell's light 3 times and the cell beside
// it once, then the same down the columns as the frame is drawn, so 9, 3, 3 and 1 sixteenths of the four cells round
// it. Each row of cells keeps the LEDs its light reaches, XA to XB, and one with no light is marked and not read
static uint8_t XR[HH + 2];
static uint8_t XA[HH + 2];
static uint8_t XB[HH + 2];
static const uint16_t ZR[W] = {};
static void widen() {
  for (int32_t cy = 0; cy < HH; cy++) {
    const uint16_t* G = hl + cy * HW;
    const uint16_t* K = hh + cy * HW;
    int32_t lo = HW;
    int32_t hi = -1;
    for (int32_t cx = 0; cx < HW; cx++) {
      if ((G[cx] | K[cx]) != 0) {
        if (lo == HW) lo = cx;
        hi = cx;
      }
    }
    XR[cy + 1] = hi < 0 ? 0 : 1;
    if (hi < 0) continue;
    XA[cy + 1] = (uint8_t)(lo > 0 ? 2 * lo - 1 : 0);
    XB[cy + 1] = (uint8_t)(hi < HW - 1 ? 2 * hi + 2 : W - 1);
    uint16_t* PO = XO + cy * W;
    uint16_t* PH = XH + cy * W;
    const int32_t c1 = hi < HW - 1 ? hi + 1 : HW - 1;
    for (int32_t cx = lo > 0 ? lo - 1 : 0; cx <= c1; cx++) {
      const int32_t a = G[cx] * 3;
      const int32_t b = K[cx] * 3;
      PO[2 * cx] = (uint16_t)((a + (cx > 0 ? G[cx - 1] : 0)) >> 2);
      PO[2 * cx + 1] = (uint16_t)((a + (cx < HW - 1 ? G[cx + 1] : 0)) >> 2);
      PH[2 * cx] = (uint16_t)((b + (cx > 0 ? K[cx - 1] : 0)) >> 2);
      PH[2 * cx + 1] = (uint16_t)((b + (cx < HW - 1 ? K[cx + 1] : 0)) >> 2);
    }
  }
}

// one LED's gold light d and hot light h to the panel: the faintest light, below FLOOR, comes off each first
// (one of them is over it)
static inline void shine(int32_t x, int32_t y, int32_t d, int32_t h) {
  d = d > 65535 ? 65535 - FLOOR : d > FLOOR ? d - FLOOR : 0;
  h = h > 65535 ? 65535 - FLOOR : h > FLOOR ? h - FLOOR : 0;
  const int32_t r = imin(4095, (d * 256 + h * 97) >> 8);
  const int32_t g = imin(4095, (d * 184 + h * 148) >> 8);
  const int32_t b = imin(4095, (d * 108 + h * 256) >> 8);
  PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  view();
  widen();
  memset(LO, 0, NPIX * sizeof(uint16_t));
  // the core, pushed away from where the visitor hit, and brighter for a while after each hit
  const int32_t e12 = lop();
  shift();
  project(D[0], D[1], 0);
  const int32_t boost = 4096 + ((EXPT[imin(255, tau >> 3)] * 3) >> 1);
  glow(NUC, NQ, S[0], S[1], boost);
  // the visitors: the one that came through, moving off along the disc's axis, and the next one falling in
  const int32_t ob = (e12 * 5) >> 2;
  project((ob * cosP(ia)) >> 14, (ob * sinP(ia)) >> 14, (ov * imin(tau, 8000)) >> 4);
  glow(GAL, GQ, S[0], S[1], 4096);
  const int32_t left = nxt - tau;
  if (left < 2400) {
    project((ob * cosP(na)) >> 14, (ob * sinP(na)) >> 14, -((nv * left) >> 4));
    glow(GAL, GQ, S[0], S[1], 4096);
  }
  // the half grids down the columns, over the glows and the knots; most of the panel is black sky, already clear, so
  // only lit LEDs are written
  for (int32_t y = 0; y < H; y++) {
    const int32_t ky = y >> 1;
    const int32_t ny = (y & 1) ? ky + 1 : ky - 1;
    const uint8_t kr = XR[ky + 1];
    const uint8_t nr = XR[ny + 1];
    const uint16_t* O = LO + y * W;
    const uint16_t* Y = yh + y * W;
    int32_t x0 = W;
    int32_t x1 = -1;
    if (kr) {
      x0 = XA[ky + 1];
      x1 = XB[ky + 1];
    }
    if (nr) {
      x0 = imin(x0, XA[ny + 1]);
      x1 = imax(x1, XB[ny + 1]);
    }
    const uint16_t* AO = kr ? XO + ky * W : ZR;
    const uint16_t* AH = kr ? XH + ky * W : ZR;
    const uint16_t* BO = nr ? XO + ny * W : ZR;
    const uint16_t* BH = nr ? XH + ny * W : ZR;
    for (int32_t x = 0; x < W; x++) {
      int32_t d = O[x];
      int32_t h = Y[x];
      if (x >= x0 && x <= x1) {
        d += (AO[x] * 3 + BO[x]) >> 2;
        h += (AH[x] * 3 + BH[x]) >> 2;
      }
      if (d > FLOOR || h > FLOOR) shine(x, y, d, h);
    }
  }
  PFCanvas::present();
}
}  // namespace Cartwheel
