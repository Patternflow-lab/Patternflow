// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Aeolian Harp
// Author:  patternflow-lab
// Lineage: original, pattern round 639; vortex-induced vibration and lock-in (Strouhal, 1878)
// Twin:    incoming/pattern-study/patterns/aeolian-harp.js (the JavaScript is the source of truth)
// Round:   639
//
// The device's copy of Aeolian Harp, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, each harmonic's
// shape along the string, the arcsine law of where a swinging wire spends its
// time (by bisection on the sine), and takes the 24 KB frame from the heap.
// A tick moves the weather's three phases and at most six gusts, and for each
// of at most eight strings adds up the gusts on it, picks its harmonic and
// eases its swing. A frame lays the night, then each string row by row: two
// envelopes, one colour, and the LEDs inside the swing, each read from the
// arcsine table. The first update() runs 360 ticks of wind before the panel
// opens. No libm call runs after setup().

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

namespace AeolianHarp {
const char* NAME = "Aeolian Harp";
const char* const KNOB_LABELS[4] = {"Gauge", "Strings", "Strobe", "Tension"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 360;     // ticks of wind before the panel opens
constexpr int32_t Y0 = 6, Y1 = 121, L = Y1 - Y0;  // where the strings are held
constexpr int32_t NS = 8;        // string slots
constexpr int32_t NG = 6;        // gust slots
constexpr int32_t NL = 16;       // leaf slots
constexpr int32_t MM = 9;        // highest harmonic
constexpr int32_t HOLD = 24;     // ticks a new harmonic has to be wanted before the string takes it
constexpr int32_t MASK = 0x0fffffff;
static const int32_t COUNT[5] = {3, 4, 5, 6, 8};

// dry leaves the gusts carry
static const int32_t LEAF[4][3] = {{0, 0, 0}, {230, 140, 50}, {190, 90, 36}, {240, 190, 90}};
// a colour for each harmonic, low and warm to high and cool; 0 is the still wire
static const int32_t PAL[10][3] = {
    {92, 96, 112}, {255, 92, 36},  {255, 160, 28}, {236, 224, 52}, {120, 232, 72},
    {40, 224, 176}, {40, 176, 255}, {88, 104, 255}, {184, 84, 255}, {255, 96, 212},
};

static int16_t SIN[4096];
static int32_t SMOOTH[256];
static int16_t SHAPE[(MM + 1) * (L + 1)];
static int16_t ACDF[2049];
static bool tablesBuilt = false;
static uint8_t* FB = nullptr;

static uint32_t rs = 1;
static int32_t init = 0, acc = 0;
static int32_t tk = 0;
static int32_t w1 = 0, w2 = 0, w3 = 0;  // the weather's three slow phases
static int32_t sq = 0;                  // ticks to the next squall
static int32_t U = 0;                   // the wind, Q8
static int32_t cx = 0, cx2 = 0;         // how far the two cloud layers have blown, Q8 LEDs
static int32_t M[NS], A[NS];            // harmonic and swing, Q8 LEDs
static int32_t M2[NS], A2[NS];          // the harmonic dying away
static int32_t P[NS], P2[NS];           // strobe phases, Q16 of a turn
static int32_t R[NS];                   // shedding rate in harmonics, Q8
static int32_t Q[NS], QT[NS];           // the harmonic the wind is pulling towards, and for how long
static int32_t GX[NG], GV[NG], GA[NG], GW[NG];
static int32_t LX[NL], LY[NL], LV[NL], LP[NL], LC[NL];
static int32_t LAT[64 + 180];           // the clouds' lattice
static int32_t C0[6], C1[10];           // one row of it, each layer
static uint8_t LR[256], LG[256], LB[256];  // cloud colour by density
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

float gaugeK = 0.0f, stringsK = 2.0f, strobeK = 0.0f, tensionK = 0.06f;  // where the Lab opens them

static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline uint32_t ihash(uint32_t x) {
  x = (x ^ (x >> 16)) * 0x45d9f3bu;
  x = (x ^ (x >> 16)) * 0x45d9f3bu;
  return x ^ (x >> 16);
}
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}
// 2 to the power e/256, Q8
static inline int32_t expq(int32_t e) {
  const int32_t ip = e >> 8, f = e & 255;
  const int32_t m = 256 + ((f * (172 + ((84 * f) >> 8))) >> 8);
  return ip >= 0 ? m << ip : m >> -ip;
}
static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

static void tables() {
  if (tablesBuilt) return;
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)(((int64_t)16 * q * 16384) / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // a smooth step from 0 to 256 over 256 steps, for the clouds
  for (int32_t t = 0; t < 256; t++) SMOOTH[t] = (t * t * (768 - 2 * t)) >> 16;
  for (int32_t m = 1; m <= MM; m++)
    for (int32_t s = 0; s <= L; s++) SHAPE[m * (L + 1) + s] = (int16_t)sn(m * s * 2048 / L);
  // where a wire turning at the edges of its swing spends its time: the arcsine law, Q12
  for (int32_t i = 0; i <= 2048; i++) {
    const int32_t z = ((i - 1024) * 16384) >> 10;
    int32_t lo = -1024, hi = 1024;
    while (hi - lo > 1) {
      const int32_t mid = (lo + hi) >> 1;
      if (sn(mid) < z)
        lo = mid;
      else
        hi = mid;
    }
    int32_t v = 2048 + hi * 4096 / 2048;
    ACDF[i] = (int16_t)(v < 0 ? 0 : v > 4096 ? 4096 : v);
  }
  FB = (uint8_t*)PFMem::alloc(N * 3);
  if (!FB) return;
  memset(FB, 0, N * 3);
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

static inline int32_t count() { return COUNT[(k2 + 128) >> 8]; }
// string i of n: centre, Q8
static inline int32_t xat(int32_t i, int32_t n) { return ((2 * i + 1) * W << 8) / (2 * n); }
// thickness, Q8
static int32_t gauge(int32_t i, int32_t n) {
  const int32_t sp = (k1 + 256) >> 1;
  const int32_t p = ((2 * i - (n - 1)) * 256) / (n - 1);
  const int32_t d = expq((((sp * p) >> 8) * 230) >> 8);
  const int32_t jit = (int32_t)((ihash((uint32_t)(i * 977 + 3)) >> 24) & 31) - 16;
  return (d * (256 + jit)) >> 8;
}

// k leaves just ahead of gust g, at its speed give or take an eighth
static void leaves(int32_t g, int32_t k) {
  for (int32_t l = 0; l < NL && k > 0; l++) {
    if (LC[l] != 0) continue;
    LX[l] = -((2 + rndi(16)) << 8);
    LY[l] = (Y0 + 4 + rndi(L - 8)) << 8;
    LV[l] = (GV[g] * (224 + rndi(64))) >> 8;
    LP[l] = rndi(4096);
    LC[l] = 1 + rndi(3);
    k--;
  }
}

static void weather() {
  w1 = (w1 + 25861) & MASK;
  w2 = (w2 + 63013) & MASK;
  w3 = (w3 + 152694) & MASK;
  const int32_t u = 330 + ((200 * sn(w1 >> 16) + 130 * sn(w2 >> 16) + 70 * sn(w3 >> 16)) >> 14);
  U = u < 0 ? 0 : u;
  // the clouds go with the wind, the high ones faster
  cx = (cx + 8 + ((U * 8) >> 8)) & 0x3fffffff;
  cx2 = (cx2 + 14 + ((U * 12) >> 8)) & 0x3fffffff;
  // gusts start at the left edge, more often in a strong wind
  if (rndi(60000) < U + 64) {
    for (int32_t g = 0; g < NG; g++)
      if (GA[g] == 0) {
        GX[g] = -24 * 256;
        GV[g] = ((12 + rndi(10) + (U >> 4)) << 8) / 60;
        GA[g] = ((40 + rndi(140)) * (128 + U)) >> 8;
        GW[g] = 8 + rndi(14);
        leaves(g, GA[g] >> 7);
        break;
      }
  }
  // now and then a squall: wide, strong and slow
  if (--sq <= 0) {
    sq = 9000 + rndi(9000);
    for (int32_t g = 0; g < NG; g++)
      if (GA[g] == 0) {
        GX[g] = -48 * 256;
        GV[g] = ((8 + rndi(5)) << 8) / 60;
        GA[g] = 300 + rndi(200);
        GW[g] = 30 + rndi(14);
        leaves(g, 6 + rndi(5));
        break;
      }
  }
  for (int32_t g = 0; g < NG; g++) {
    if (GA[g] == 0) continue;
    GX[g] += GV[g];
    if (GX[g] > (W + 48) << 8) GA[g] = 0;
  }
  // the leaves ride their gust across, fluttering and sinking a little
  for (int32_t l = 0; l < NL; l++) {
    if (LC[l] == 0) continue;
    LX[l] += LV[l];
    LP[l] = (LP[l] + 70) & 4095;
    LY[l] += 3 + ((sn(LP[l]) * 44) >> 14);
    if (LY[l] < Y0 << 8) LY[l] = Y0 << 8;
    if (LY[l] > Y1 << 8) LY[l] = Y1 << 8;
    if (LX[l] > (W + 2) << 8) LC[l] = 0;
  }
}

static void strings() {
  const int32_t n = count();
  const int32_t f = expq((k4 * 230) >> 8);     // the fundamental, Q8
  const int32_t ta = expq(-((k4 * 115) >> 8));  // slack strings swing wider
  const int32_t amax = ((W << 8) * 102) / (n << 8);
  for (int32_t i = 0; i < n; i++) {
    const int32_t x = xat(i, n);
    int32_t u = U;
    for (int32_t g = 0; g < NG; g++) {
      if (GA[g] == 0) continue;
      const int32_t dx = x - GX[g], w = GW[g];
      const int32_t b = 256 - (dx * dx) / (w * w * 256);
      if (b > 0) u += (GA[g] * b) >> 8;
    }
    const int32_t df = (gauge(i, n) * f) >> 8;
    int32_t r = (u * 563) / (df < 32 ? 32 : df);
    if (r > 4095) r = 4095;
    R[i] = r;
    int32_t m = M[i];
    if (r < 141)
      m = 0;
    else if (m == 0 || r < m * 256 - 192 || r > m * 256 + 192) {
      m = (r + 128) >> 8;
      m = m < 1 ? 1 : m > MM ? MM : m;
    }
    // a gust that only brushes past does not move it
    if (m != M[i]) {
      if (m == Q[i])
        QT[i]++;
      else {
        Q[i] = m;
        QT[i] = 0;
      }
      if (QT[i] < HOLD) m = M[i];
    } else
      QT[i] = 0;
    if (m != M[i]) {
      if (A[i] > A2[i]) {
        M2[i] = M[i];
        A2[i] = A[i];
        P2[i] = P[i];
      }
      M[i] = m;
      A[i] = 0;
    }
    int32_t tgt = 0;
    if (m > 0) {
      // past the top harmonic the wire stays on it
      const int32_t d = m == MM && r > MM * 256 ? 0 : r - m * 256;
      int32_t lock = 256 - (d * d) / 164;
      if (lock < 0) lock = 0;
      const int32_t wf = u > 256 ? 256 : u;
      tgt = (((((amax * lock) >> 8) * wf) >> 8) * ((6 * 256) / (5 + m))) >> 8;
      tgt = (tgt * ta) >> 8;
    }
    A[i] += (tgt - A[i]) >> 6;
    A2[i] = (A2[i] * 240) >> 8;
    // under the strobe each harmonic seems to turn at its own slow rate
    const int32_t v1 = (((M[i] * f * 97) >> 8) & 255) - 128;
    const int32_t v2 = (((M2[i] * f * 97) >> 8) & 255) - 128;
    P[i] = (P[i] + v1 * 5) & 0xffff;
    P2[i] = (P2[i] + v2 * 5) & 0xffff;
  }
}

static void tick() {
  weather();
  strings();
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gaugeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stringsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &strobeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tensionK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(gaugeK, -256, 256);
  k2 = knob256(stringsK, 0, 1024);
  k3 = knob256(strobeK, -256, 256);
  k4 = knob256(tensionK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    w1 = rndi(4096) << 16;
    w2 = rndi(4096) << 16;
    w3 = rndi(4096) << 16;
    sq = 3000 + rndi(9000);
    for (int32_t i = 0; i < NS; i++) {
      P[i] = rndi(65536);
      P2[i] = rndi(65536);
    }
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// value noise on a lattice of 2^b LEDs blown off by `off` (Q8): the frame's lattice into LAT
// from `base`, then the lattice columns of row y into COL
static void cloudLattice(int32_t base, int32_t off, int32_t b, int32_t seed) {
  const int32_t ix0 = off >> (b + 8), nc = (W >> b) + 2, nr = (H >> b) + 2;
  for (int32_t r = 0; r < nr; r++)
    for (int32_t c = 0; c < nc; c++)
      LAT[base + r * nc + c] = (int32_t)(ihash((uint32_t)(((ix0 + c) & 0xfffff) * 73 + r * 7919 + seed)) >> 24);
}
static void cloudCols(int32_t base, int32_t* COL, int32_t y, int32_t b) {
  const int32_t nc = (W >> b) + 2, iy = y >> b, fy = SMOOTH[((y & ((1 << b) - 1)) << 8) >> b];
  const int32_t r0 = base + iy * nc, r1 = r0 + nc;
  for (int32_t c = 0; c < nc; c++) COL[c] = LAT[r0 + c] + (((LAT[r1 + c] - LAT[r0 + c]) * fy) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  uint8_t* F = FB;
  // the night behind the harp: two layers of moonlit cloud blowing past, the high one faster
  const int32_t cover = 112 + ((16 * sn((w1 >> 16) + 1300)) >> 14);
  for (int32_t d = 0; d < 256; d++) {
    int32_t c = (d - cover) * 2;
    c = c < 0 ? 0 : c > 256 ? 256 : c;
    LR[d] = (uint8_t)((52 * c) >> 8);
    LG[d] = (uint8_t)((60 * c) >> 8);
    LB[d] = (uint8_t)((80 * c) >> 8);
  }
  cloudLattice(0, cx, 4, 101);
  cloudLattice(64, cx2, 3, 202);
  for (int32_t y = 0; y < H; y++) {
    const int32_t r0 = 4 + (y >> 5), g0 = 6 + (y >> 5), b0 = 16 + (y >> 4);
    cloudCols(0, C0, y, 4);
    cloudCols(64, C1, y, 3);
    // along the row each layer steps linearly from one lattice column to the next
    int32_t j0 = 0, f0 = (cx >> 4) & 255, a0 = C0[0], e0 = C0[1] - a0, v0 = (a0 << 8) + e0 * f0;
    int32_t j1 = 0, f1 = (cx2 >> 3) & 255, a1 = C1[0], e1 = C1[1] - a1, v1 = (a1 << 8) + e1 * f1;
    uint8_t* row = F + y * W * 3;
    for (int32_t x = 0; x < W; x++) {
      const int32_t d = (3 * v0 + v1) >> 10;
      row[0] = (uint8_t)(r0 + LR[d]);
      row[1] = (uint8_t)(g0 + LG[d]);
      row[2] = (uint8_t)(b0 + LB[d]);
      row += 3;
      f0 += 16;
      if (f0 >= 256) {
        f0 -= 256;
        j0++;
        a0 = C0[j0];
        e0 = C0[j0 + 1] - a0;
        v0 = (a0 << 8) + e0 * f0;
      } else
        v0 += e0 * 16;
      f1 += 32;
      if (f1 >= 256) {
        f1 -= 256;
        j1++;
        a1 = C1[j1];
        e1 = C1[j1 + 1] - a1;
        v1 = (a1 << 8) + e1 * f1;
      } else
        v1 += e1 * 32;
    }
  }
  const int32_t n = count();
  const int32_t sig = (k3 + 256) >> 1;  // 0 steady lamp .. 256 strobe
  for (int32_t i = 0; i < n; i++) {
    const int32_t xc = xat(i, n);
    const int32_t d = gauge(i, n);
    const int32_t core = 60 + (d >> 2);  // half the wire's width, Q8 LEDs
    const int32_t m = M[i], m2 = M2[i], a = A[i], a2 = A2[i];
    const int32_t* c1 = PAL[m];
    const int32_t* c2 = PAL[m2];
    const int32_t s1 = sn(P[i] >> 4), s2 = sn(P2[i] >> 4);
    for (int32_t y = Y0; y <= Y1; y++) {
      const int32_t t = y - Y0;
      const int32_t e1 = m > 0 ? (a * SHAPE[m * (L + 1) + t]) >> 14 : 0;
      const int32_t e2 = m2 > 0 ? (a2 * SHAPE[m2 * (L + 1) + t]) >> 14 : 0;
      const int32_t q1 = e1 >> 2, q2 = e2 >> 2;
      const int32_t sw = e2 == 0 ? (e1 < 0 ? -e1 : e1) : isqrt(e1 * e1 + e2 * e2);
      const int32_t Aw = sw + core;
      const int32_t wt = ((q1 * q1 + 1) * 256) / (q1 * q1 + q2 * q2 + 2);
      // the wire is silver where it barely moves and takes its harmonic's colour as it swings
      int32_t sat = (sw * 171) >> 8;
      if (sat > 256) sat = 256;
      const int32_t cr = 150 + (((((c1[0] * wt + c2[0] * (256 - wt)) >> 8) - 150) * sat) >> 8);
      const int32_t cg = 156 + (((((c1[1] * wt + c2[1] * (256 - wt)) >> 8) - 156) * sat) >> 8);
      const int32_t cb = 170 + (((((c1[2] * wt + c2[2] * (256 - wt)) >> 8) - 170) * sat) >> 8);
      const int32_t inv = (1 << 20) / Aw;
      const int32_t u = ((e1 * s1) >> 14) + ((e2 * s2) >> 14);
      const int32_t x0 = (xc - Aw - 448) >> 8, x1 = (xc + Aw + 448) >> 8;
      for (int32_t x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const int32_t dx = (x << 8) + 128 - xc;
        int32_t zp = ((dx + 128) * inv) >> 10, zm = ((dx - 128) * inv) >> 10;
        zp = zp < -1024 ? -1024 : zp > 1024 ? 1024 : zp;
        zm = zm < -1024 ? -1024 : zm > 1024 ? 1024 : zm;
        int32_t blur = ((ACDF[zp + 1024] - ACDF[zm + 1024]) * 123) >> 8;
        if (blur > 256) blur = 256;
        int32_t dl = dx - u;
        if (dl < 0) dl = -dl;
        int32_t line = 256 - ((dl * 7) >> 3);
        if (line < 0) line = 0;
        const int32_t I = ((256 - sig) * blur + sig * line) >> 8;
        if (I <= 0) continue;
        const int32_t o = (y * W + x) * 3;
        const int32_t Rr = F[o] + ((cr * I) >> 8), G = F[o + 1] + ((cg * I) >> 8), B = F[o + 2] + ((cb * I) >> 8);
        F[o] = (uint8_t)(Rr > 255 ? 255 : Rr);
        F[o + 1] = (uint8_t)(G > 255 ? 255 : G);
        F[o + 2] = (uint8_t)(B > 255 ? 255 : B);
      }
    }
  }
  // the leaves, turning over as they go: flat, edge on, end on
  for (int32_t l = 0; l < NL; l++) {
    if (LC[l] == 0) continue;
    const int32_t x = LX[l] >> 8, y = LY[l] >> 8;
    if (x < 0 || x >= W) continue;
    const int32_t* c = LEAF[LC[l]];
    const int32_t t = sn(LP[l] * 3);
    int32_t o = (y * W + x) * 3;
    F[o] = (uint8_t)c[0];
    F[o + 1] = (uint8_t)c[1];
    F[o + 2] = (uint8_t)c[2];
    if (t > 8192 && x + 1 < W)
      o += 3;
    else if (t < -8192)
      o += W * 3;
    else
      continue;
    F[o] = (uint8_t)((c[0] * 200) >> 8);
    F[o + 1] = (uint8_t)((c[1] * 200) >> 8);
    F[o + 2] = (uint8_t)((c[2] * 200) >> 8);
  }
  // the frame that holds them, with a brass pin at each end of each string
  for (int32_t x = 0; x < W; x++)
    for (int32_t k = 0; k < 3; k++) {
      const int32_t shade = k == 0 ? 70 : k == 1 ? 104 : 58;
      const int32_t ys[2] = {Y0 - 3 + k, Y1 + 1 + k};
      for (int32_t j = 0; j < 2; j++) {
        const int32_t o = (ys[j] * W + x) * 3;
        F[o] = (uint8_t)shade;
        F[o + 1] = (uint8_t)((shade * 168) >> 8);
        F[o + 2] = (uint8_t)((shade * 112) >> 8);
      }
    }
  for (int32_t i = 0; i < n; i++) {
    const int32_t x = xat(i, n) >> 8;
    const int32_t ys[2] = {Y0 - 2, Y1 + 2};
    for (int32_t j = 0; j < 2; j++) {
      const int32_t o = (ys[j] * W + x) * 3;
      F[o] = 232;
      F[o + 1] = 196;
      F[o + 2] = 120;
    }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
  PFCanvas::present();
}

void setup() { tables(); }
}  // namespace AeolianHarp
