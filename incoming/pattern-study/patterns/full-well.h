// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Full Well
// Author:  patternflow-lab
// Lineage: original, pattern round 436; blooming and the charge transfer of a charge-coupled device (Willard Boyle and George Smith, 1969), read out in time delay and integration
// Twin:    incoming/pattern-study/patterns/full-well.js (the JavaScript is the source of truth)
//
// The device's copy of Full Well, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. The charge is three planes of 64 by 128 wells, 16 bits each (48 KB,
// allocated once in setup()). A step stamps forty lamps through a 6 by 6
// table, takes a leak off every well, and sweeps each plane forward and back
// for wells over the cap; a well under the cap costs one compare. When the
// sheet has drifted a row it is moved, a multiply and a shift a well. A frame
// mixes two rows of charge a LED and reads a 1025-entry tone table. setup()
// builds the sine and the tone tables; no libm call runs after it, and nothing
// is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FullWell {
const char* NAME = "Full Well";
const char* const KNOB_LABELS[4] = {"Well", "Drift", "Spill", "Rays"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int32_t CAP = 4096;    // a full well, the same in each colour
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 450;        // steps run before the first frame: 15 s
constexpr int NL = 40;           // lamps
constexpr int32_t SKY = 51;      // the lamps drift down 51/256 of a row a step, 6 rows a second
constexpr int32_t LEAK = 900;    // each step a well loses 900/65536 of its charge
constexpr int32_t CTE = 6;       // each shift leaves 6/256 of a packet behind
constexpr int32_t RAYQ = 2 * CAP;

// a lamp's light over 6 by 6 wells at 4 by 4 places within its well, out of 256: small and large
static const uint8_t PSF_S[576] = {1, 6, 7, 2, 0, 0, 6, 35, 42, 11, 1, 0, 7, 42, 51, 13, 1, 0, 2, 11, 13, 3, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 8, 3, 0, 0, 3, 26, 46, 18, 1, 0, 4, 31, 59, 21, 2, 0, 1, 8, 14, 5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 8, 4, 1, 0, 1, 17, 46, 26, 3, 0, 2, 21, 60, 31, 4, 0, 0, 5, 14, 8, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 7, 6, 1, 0, 1, 11, 42, 35, 6, 0, 1, 13, 51, 42, 7, 0, 0, 3, 13, 11, 2, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 4, 1, 0, 0, 4, 26, 31, 8, 0, 0, 8, 46, 59, 14, 1, 0, 3, 18, 21, 5, 0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 2, 0, 0, 2, 19, 35, 13, 1, 0, 4, 35, 62, 23, 2, 0, 2, 13, 23, 9, 1, 0, 0, 1, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 2, 0, 0, 1, 13, 35, 19, 2, 0, 2, 23, 62, 35, 4, 0, 1, 9, 23, 13, 2, 0, 0, 1, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 3, 1, 0, 0, 8, 31, 26, 4, 0, 1, 14, 60, 46, 8, 0, 0, 5, 21, 17, 3, 0, 0, 0, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 0, 3, 17, 21, 5, 0, 0, 8, 46, 60, 14, 1, 0, 4, 26, 31, 8, 0, 0, 1, 3, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 0, 0, 2, 13, 23, 9, 1, 0, 4, 35, 62, 23, 2, 0, 2, 19, 35, 13, 1, 0, 0, 2, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 0, 0, 1, 9, 23, 13, 2, 0, 2, 23, 62, 35, 4, 0, 1, 13, 35, 19, 2, 0, 0, 2, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0, 0, 0, 5, 21, 17, 3, 0, 1, 14, 60, 46, 8, 0, 0, 8, 31, 26, 4, 0, 0, 1, 4, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 2, 11, 13, 3, 0, 0, 7, 42, 51, 13, 1, 0, 6, 35, 42, 11, 1, 0, 1, 6, 7, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 8, 14, 5, 0, 0, 4, 31, 60, 21, 2, 0, 3, 26, 46, 17, 1, 0, 1, 4, 8, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 5, 14, 8, 1, 0, 2, 21, 60, 31, 4, 0, 1, 17, 46, 26, 3, 0, 0, 3, 8, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 3, 13, 11, 2, 0, 1, 13, 51, 42, 7, 0, 1, 11, 42, 35, 6, 0, 0, 2, 7, 6, 1, 0, 0, 0, 0, 0, 0, 0};
static const uint8_t PSF_L[576] = {6, 11, 12, 7, 2, 0, 11, 21, 23, 14, 4, 1, 12, 23, 21, 15, 5, 1, 7, 14, 15, 9, 3, 1, 2, 4, 5, 3, 1, 0, 0, 1, 1, 1, 0, 0, 4, 10, 12, 8, 3, 1, 8, 19, 23, 16, 6, 1, 9, 20, 26, 17, 7, 1, 5, 12, 15, 10, 4, 1, 2, 4, 5, 3, 1, 0, 0, 1, 1, 1, 0, 0, 3, 8, 12, 9, 4, 1, 6, 16, 23, 18, 8, 2, 7, 17, 26, 20, 9, 2, 4, 10, 15, 12, 5, 1, 1, 3, 5, 4, 2, 0, 0, 1, 1, 1, 0, 0, 2, 7, 11, 11, 5, 2, 4, 13, 22, 20, 11, 3, 5, 14, 24, 22, 11, 3, 3, 8, 14, 13, 7, 2, 1, 3, 5, 4, 2, 1, 0, 1, 1, 1, 0, 0, 4, 8, 9, 5, 2, 0, 10, 19, 20, 12, 4, 1, 12, 23, 26, 15, 5, 1, 8, 16, 17, 10, 3, 1, 3, 6, 7, 4, 1, 0, 1, 1, 1, 1, 0, 0, 3, 7, 9, 6, 2, 1, 7, 16, 20, 14, 5, 1, 9, 20, 29, 18, 7, 1, 6, 14, 18, 12, 5, 1, 2, 5, 7, 5, 2, 0, 1, 1, 1, 1, 0, 0, 2, 6, 9, 7, 3, 1, 5, 14, 20, 16, 7, 2, 7, 17, 27, 20, 9, 2, 5, 12, 17, 14, 6, 2, 2, 5, 7, 5, 2, 1, 0, 1, 1, 1, 1, 0, 2, 5, 9, 8, 4, 1, 4, 12, 19, 18, 9, 3, 5, 14, 24, 23, 12, 3, 3, 10, 17, 16, 8, 2, 1, 4, 6, 6, 3, 1, 0, 1, 1, 1, 1, 0, 3, 6, 7, 4, 1, 0, 8, 16, 17, 10, 3, 1, 12, 23, 26, 15, 5, 1, 9, 18, 20, 12, 4, 1, 4, 8, 9, 5, 2, 0, 1, 2, 2, 1, 0, 0, 2, 5, 7, 5, 2, 0, 6, 14, 17, 12, 5, 1, 9, 20, 27, 17, 7, 1, 7, 16, 20, 14, 5, 1, 3, 7, 9, 6, 2, 1, 1, 2, 2, 2, 1, 0, 2, 5, 7, 5, 2, 1, 5, 12, 17, 14, 6, 2, 7, 17, 23, 20, 9, 2, 5, 14, 20, 16, 7, 2, 2, 6, 9, 7, 3, 1, 1, 2, 2, 2, 1, 0, 1, 4, 6, 6, 3, 1, 3, 10, 17, 15, 8, 2, 5, 14, 26, 22, 11, 3, 4, 11, 19, 18, 9, 3, 2, 5, 9, 8, 4, 1, 0, 1, 2, 2, 1, 0, 2, 4, 5, 3, 1, 0, 7, 13, 14, 8, 3, 1, 11, 22, 24, 14, 5, 1, 11, 20, 22, 13, 4, 1, 5, 11, 11, 7, 2, 0, 2, 3, 3, 2, 1, 0, 2, 4, 5, 3, 1, 0, 5, 12, 14, 10, 4, 1, 9, 19, 24, 17, 6, 1, 8, 18, 23, 16, 6, 1, 4, 9, 12, 8, 3, 1, 1, 3, 3, 2, 1, 0, 1, 3, 5, 4, 2, 0, 4, 10, 14, 11, 5, 1, 6, 17, 26, 19, 9, 2, 6, 15, 22, 18, 8, 2, 3, 8, 11, 9, 4, 1, 1, 2, 3, 3, 1, 0, 1, 3, 5, 4, 2, 1, 3, 8, 14, 13, 7, 2, 5, 14, 22, 21, 11, 3, 4, 13, 21, 20, 10, 3, 2, 7, 11, 10, 5, 1, 1, 2, 3, 3, 1, 0};

// lamp colours, red, green and blue out of 255: sodium, mercury, neon, ice, warm white, violet, green, amber
static const int32_t PAL[24] = {255, 150, 40, 110, 255, 190, 255, 50, 90, 130, 180, 255, 255, 236, 210, 190, 100, 255, 90, 255, 110, 255, 196, 70};
constexpr int NPAL = 8;
static const int32_t LEVELS[16] = {3, 4, 5, 6, 8, 10, 12, 15, 19, 24, 30, 40, 52, 70, 100, 150};
static const int32_t GAIN[9] = {2400, 1700, 1200, 850, 600, 424, 300, 212, 150};
static const int32_t VERT[9] = {256, 255, 253, 250, 245, 200, 128, 60, 0};
static const int32_t RAYP[9] = {0, 600, 1300, 2200, 3400, 5200, 8000, 12000, 17500};
static const int32_t BREATH[3] = {0, 64, 128};
// a lamp's speed down the panel against the sky's, out of 256: most near it, a few well off it
static const int32_t SPEED[8] = {150, 200, 236, 250, 256, 262, 285, 340};

static int32_t SIN[1024];  // Q14, 1024 steps a turn
static uint8_t TONE[1025];

static uint16_t* QR = nullptr;
static uint16_t* QG = nullptr;
static uint16_t* QB = nullptr;
static const int MW = N >> 5;  // a bit a well: which ones this step's light filled past CAP
static uint32_t MR[MW], MG[MW], MB[MW];
static const int EMAX = 4096;  // the most overfull wells a step keeps track of
static uint16_t* EP = nullptr;  // where each one is, its excess along the column, and along the row
static uint16_t* EV = nullptr;
static uint16_t* EH = nullptr;

static int32_t lx[NL], ly[NL], lvx[NL], lvy[NL], lc[NL], lv[NL], lsz[NL], lph[NL], lpf[NL], lbr[NL];
static uint32_t seed = 1;
static int32_t acc = 0;
static int32_t tacc = 0;
static bool inited = false;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;

float wellK = 0.0f, driftK = 2.0f, spillK = 0.0f, raysK = 0.06f;  // where the Lab opens them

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

static int32_t isqrt(int32_t n) {
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int32_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = -SIN[j];
  }
  for (int i = 0; i <= 1024; i++) TONE[i] = (uint8_t)(((i * 255) / 1024 + ((isqrt(i * 1024) * 255) >> 10) * 2) / 3);
  if (!QR) {
    QR = (uint16_t*)PFMem::alloc(N * 2);
    QG = (uint16_t*)PFMem::alloc(N * 2);
    QB = (uint16_t*)PFMem::alloc(N * 2);
    EP = (uint16_t*)PFMem::alloc(EMAX * 2);
    EV = (uint16_t*)PFMem::alloc(EMAX * 2);
    EH = (uint16_t*)PFMem::alloc(EMAX * 2);
  }
  inited = false;
  tacc = 0;
  acc = 0;
}

static void spawn(int i, bool top) {
  lx[i] = rndInt(W * 256);
  ly[i] = top ? -(4 * 256) - rndInt(24 * 256) : rndInt(H * 256);
  lvy[i] = (SKY * SPEED[rndInt(8)]) >> 8;
  lvx[i] = rndInt(9) - 4;
  lc[i] = rndInt(NPAL);
  lv[i] = LEVELS[rndInt(16)];
  lsz[i] = rndInt(4) == 0 ? 1 : 0;
  lph[i] = rndInt(1024);
  lpf[i] = 1 + rndInt(4);
  lbr[i] = BREATH[rndInt(3)];
}

static void initWorld() {
  uint32_t s = rnd32();
  if (s == 0) s = 0x9e3779b9u;
  seed = s;
  for (int i = 0; i < NL; i++) spawn(i, false);
  for (int p = 0; p < N; p++) {
    QR[p] = 0;
    QG[p] = 0;
    QB[p] = 0;
  }
  acc = 0;
}

static inline void addc(uint16_t* Q, uint32_t* M, int p, int32_t v) {
  int32_t q = (int32_t)Q[p] + v;
  if (q > CAP) {
    if (q > 65535) q = 65535;
    M[p >> 5] |= (uint32_t)1 << (p & 31);
  }
  Q[p] = (uint16_t)q;
}

static void deposit(int i, int32_t amt) {
  const int32_t xq = lx[i];
  const int32_t yq = ly[i] - acc;
  const int32_t ix = xq >> 8;
  const int32_t iy = yq >> 8;
  const int32_t ph = ((((yq & 255) >> 6) << 2) + ((xq & 255) >> 6)) * 36;
  const uint8_t* tab = lsz[i] ? PSF_L : PSF_S;
  const int c = lc[i] * 3;
  const int32_t ar = (amt * PAL[c]) >> 8;
  const int32_t ag = (amt * PAL[c + 1]) >> 8;
  const int32_t ab = (amt * PAL[c + 2]) >> 8;
  for (int j = 0; j < 6; j++) {
    const int32_t y = iy - 2 + j;
    if (y < 0 || y >= H) continue;
    for (int k = 0; k < 6; k++) {
      const int32_t w = tab[ph + j * 6 + k];
      if (w == 0) continue;
      int32_t x = ix - 2 + k;
      if (x < 0) x += W;
      else if (x >= W) x -= W;
      const int p = y * W + x;
      addc(QR, MR, p, (ar * w) >> 8);
      addc(QG, MG, p, (ag * w) >> 8);
      addc(QB, MB, p, (ab * w) >> 8);
    }
  }
}

static void ray() {
  int32_t x = rndInt(W * 256);
  int32_t y = rndInt(H * 256);
  const int32_t a = rndInt(1024);
  const int32_t len = 6 + rndInt(16);
  const int32_t dx = SIN[(a + 256) & 1023] >> 7;
  const int32_t dy = SIN[a] >> 7;
  for (int32_t k = 0; k < len; k++) {
    const int32_t ix = x >> 8;
    const int32_t iy = y >> 8;
    if (ix >= 0 && ix < W && iy >= 0 && iy < H) {
      const int p = iy * W + ix;
      addc(QR, MR, p, (RAYQ * 218) >> 8);
      addc(QG, MG, p, (RAYQ * 235) >> 8);
      addc(QB, MB, p, RAYQ);
    }
    x += dx;
    y += dy;
  }
}

// a step's leak, then each overfull well keeps CAP and its excess splits once: sv/256 along its column, half
// up and half down, the rest along its row, half each way; each part runs on until a well has room. Only
// light coming in can overfill a well, so the deposits mark the wells they fill past CAP, and the runs walk
// from one marked well to the next instead of over the whole sheet.
static int32_t DC[W];
static int32_t CY[W];
static inline int32_t fill(uint16_t* Q, int pp, int32_t c) {
  const int32_t q = Q[pp];
  if (q >= CAP) return c;
  const int32_t room = CAP - q;
  const int32_t t = c < room ? c : room;
  Q[pp] = (uint16_t)(q + t);
  return c - t;
}
static void settle(uint16_t* Q, uint32_t* M, int32_t sv) {
  for (int p = 0; p < N; p++) {
    const int32_t q = Q[p];
    // rounded up, so the last of a tail runs out to black
    Q[p] = (uint16_t)(q - ((q * LEAK + 65535) >> 16));
  }
  int n = 0;
  for (int w = 0; w < MW; w++) {
    uint32_t m = M[w];
    if (m == 0) continue;
    M[w] = 0;
    for (int p = w << 5; m != 0; p++, m >>= 1) {
      if ((m & 1) == 0) continue;
      const int32_t q = Q[p];
      if (q <= CAP) continue;
      Q[p] = (uint16_t)CAP;
      if (n == EMAX) continue;
      const int32_t e = q - CAP;
      const int32_t ev = (e * sv) >> 8;
      EP[n] = (uint16_t)p;
      EV[n] = (uint16_t)ev;
      EH[n] = (uint16_t)(e - ev);
      n++;
    }
  }
  if (n == 0) return;
  // down: each column's carry falls from one overfull well to the next one below it
  for (int x = 0; x < W; x++) {
    DC[x] = 0;
    CY[x] = -1;
  }
  for (int i = 0; i < n; i++) {
    const int p = EP[i];
    const int x = p & (W - 1);
    const int y = p >> 6;
    int32_t c = DC[x];
    for (int r = CY[x] + 1; c > 0 && r < y; r++) c = fill(Q, r * W + x, c);
    const int32_t ev = EV[i];
    DC[x] = c + ev - (ev >> 1);
    CY[x] = y;
  }
  for (int x = 0; x < W; x++) {
    int32_t c = DC[x];
    for (int r = CY[x] + 1; c > 0 && r < H; r++) c = fill(Q, r * W + x, c);
  }
  // up: the same, climbing
  for (int x = 0; x < W; x++) {
    DC[x] = 0;
    CY[x] = H;
  }
  for (int i = n - 1; i >= 0; i--) {
    const int p = EP[i];
    const int x = p & (W - 1);
    const int y = p >> 6;
    int32_t c = DC[x];
    for (int r = CY[x] - 1; c > 0 && r > y; r--) c = fill(Q, r * W + x, c);
    DC[x] = c + (EV[i] >> 1);
    CY[x] = y;
  }
  for (int x = 0; x < W; x++) {
    int32_t c = DC[x];
    for (int r = CY[x] - 1; c > 0 && r >= 0; r--) c = fill(Q, r * W + x, c);
  }
  // sides: along each row, right from one overfull well to the next, then left the same way
  int i = 0;
  while (i < n) {
    const int row = EP[i] & ~(W - 1);
    int j = i;
    while (j < n && (EP[j] & ~(W - 1)) == row) j++;
    int32_t c = 0;
    int cx = -1;
    for (int k = i; k < j; k++) {
      const int x = EP[k] & (W - 1);
      for (int xx = cx + 1; c > 0 && xx < x; xx++) c = fill(Q, row + xx, c);
      const int32_t eh = EH[k];
      c += eh - (eh >> 1);
      cx = x;
    }
    for (int xx = cx + 1; c > 0 && xx < W; xx++) c = fill(Q, row + xx, c);
    c = 0;
    cx = W;
    for (int k = j - 1; k >= i; k--) {
      const int x = EP[k] & (W - 1);
      for (int xx = cx - 1; c > 0 && xx > x; xx--) c = fill(Q, row + xx, c);
      c += EH[k] >> 1;
      cx = x;
    }
    for (int xx = cx - 1; c > 0 && xx >= 0; xx--) c = fill(Q, row + xx, c);
    i = j;
  }
}

static void shiftDown(uint16_t* Q) {
  for (int p = N - 1; p >= W; p--) Q[p] = (uint16_t)(((int32_t)Q[p - W] * (256 - CTE) + (int32_t)Q[p] * CTE) >> 8);
  for (int p = 0; p < W; p++) Q[p] = (uint16_t)(((int32_t)Q[p] * CTE) >> 8);
}
static void shiftUp(uint16_t* Q) {
  for (int p = 0; p < N - W; p++) Q[p] = (uint16_t)(((int32_t)Q[p + W] * (256 - CTE) + (int32_t)Q[p] * CTE) >> 8);
  for (int p = N - W; p < N; p++) Q[p] = (uint16_t)(((int32_t)Q[p] * CTE) >> 8);
}

static int32_t lerp9(const int32_t* tab, int32_t v, int32_t span) {
  const int32_t s = v * 8;
  const int32_t i = s / span;
  if (i >= 8) return tab[8];
  const int32_t f = s - i * span;
  const int32_t d = (tab[i + 1] - tab[i]) * f;
  // floor, as the JavaScript's Math.floor, for a falling table too
  const int32_t q = d >= 0 ? d / span : -((-d + span - 1) / span);
  return tab[i] + q;
}

static void step() {
  const int32_t gain = lerp9(GAIN, k1V + 4096, 8192);
  const int32_t sv = lerp9(VERT, k3V + 4096, 8192);
  const int32_t rayp = lerp9(RAYP, k4V, 4096);
  const int32_t shift = (SKY * k2V) >> 13;
  for (int i = 0; i < NL; i++) {
    lph[i] = (lph[i] + lpf[i]) & 1023;
    const int32_t tw = 256 + ((SIN[lph[i]] * lbr[i]) >> 14);
    deposit(i, (lv[i] * gain * tw) >> 10);
    int32_t x = lx[i] + lvx[i];
    if (x < 0) x += W * 256;
    else if (x >= W * 256) x -= W * 256;
    lx[i] = x;
    ly[i] += lvy[i];
    if (ly[i] >= (H + 4) * 256) spawn(i, true);
  }
  if (rayp > 0 && rndInt(65536) < rayp) ray();
  settle(QR, MR, sv);
  settle(QG, MG, sv);
  settle(QB, MB, sv);
  uint16_t* const Qs[3] = {QR, QG, QB};
  acc += shift;
  while (acc >= 256) {
    acc -= 256;
    for (int c = 0; c < 3; c++) shiftDown(Qs[c]);
  }
  while (acc <= -256) {
    acc += 256;
    for (int c = 0; c < 3; c++) shiftUp(Qs[c]);
  }
}

static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(wellK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(driftK * 4096.0f), -8192, 16384);
  k3V = clampI(PFMath::ifloor(spillK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(raysK * 4096.0f), 0, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wellK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &driftK, -2.0f, 4.0f, 6.0f / 48.0f);
  PFParams::apply(input, 2, &spillK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &raysK, 0.0f, 1.0f, 1.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t f = acc;
  const int32_t wa = f >= 0 ? 256 - f : 256 + f;
  const int32_t wb = f >= 0 ? f : -f;
  // every well is at most CAP once a step has settled, so each value below stays within TONE
  for (int y = 0; y < H; y++) {
    // the sheet between its wells: a part of the row above it when it moves down, below it when it moves up;
    // past the edge there is nothing, so the edge row is only part lit
    const int o = f >= 0 ? -W : W;
    const bool edge = f >= 0 ? y == 0 : y == H - 1;
    const int row = y * W;
    if (edge) {
      for (int x = 0; x < W; x++) {
        const int p = row + x;
        PFCanvas::setPixel(x, y, TONE[((int32_t)QR[p] * wa) >> 10], TONE[((int32_t)QG[p] * wa) >> 10], TONE[((int32_t)QB[p] * wa) >> 10]);
      }
      continue;
    }
    for (int x = 0; x < W; x++) {
      const int p = row + x;
      const int32_t r0 = QR[p];
      const int32_t g0 = QG[p];
      const int32_t b0 = QB[p];
      const int32_t r = ((r0 << 8) + ((int32_t)QR[p + o] - r0) * wb) >> 10;
      const int32_t g = ((g0 << 8) + ((int32_t)QG[p + o] - g0) * wb) >> 10;
      const int32_t b = ((b0 << 8) + ((int32_t)QB[p + o] - b0) * wb) >> 10;
      PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace FullWell
