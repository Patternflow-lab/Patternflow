// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Flail
// Author:  patternflow-lab
// Lineage: original, pattern round 581
// Twin:    incoming/pattern-study/patterns/flail.js (the JavaScript is the source of truth)
//
// The device's copy of Flail, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// cloth's shading across a tube for 17 pressures, where each place across a
// tube sits round it and the floods' fall-off, all from integers so the
// JavaScript builds the same ones. A tick moves at most 7 tubes of 23 joints:
// each joint is a spring, a gravity term from the sine table, one random draw
// and one division for how much its bend pinches the air, and each node is
// placed from the sine table in Q8. A frame copies the lot behind the tubes
// and draws every segment as a band, with a round end only where the next
// segment turns more than 20 degrees, and up to a right angle only its outer
// half. The LEDs a row of the band can reach lie between two lines found with
// a few divisions a segment and stepped down the rows. Along them the place
// along and across the band are running sums, then one compare against the
// stamp and distance already drawn there and two table reads for the shading
// and the panel. While the floods are out or coming back up, each LED is
// scaled once more on its way to the panel. The frame, the lot and the
// stamped distances are 64 KB from PFMem in setup(). No libm call runs after
// setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Flail {
const char* NAME = "Flail";
const char* const KNOB_LABELS[4] = {"Choke", "Tubes", "Slack", "Taper"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int N = 24;
constexpr int NT = 7;
constexpr int32_t COUNTS[5] = {1, 2, 4, 5, 7};
constexpr int32_t SCL[5] = {256, 256, 238, 218, 172};
constexpr int WARM = 300;
constexpr int32_t HALF = 32768;
constexpr int32_t QUART = 16384;
constexpr int32_t AMAX = 31858;
constexpr int32_t KMAX = 180;
constexpr int32_t DAMP = 26;
constexpr int32_t KCLOTH = 3;
constexpr int32_t GT = 270;
constexpr int32_t NZG = 600;
constexpr int32_t FAN0 = 2800;
constexpr int32_t HEAP = 9 << 8;
constexpr int32_t LEAN = 1300;
constexpr int32_t GLOW = 40;
constexpr int32_t PINCH = 160;
constexpr int32_t TCA[5] = {31858, 18660, 5461, 3276, 1456};
constexpr int32_t GRADE = 32;
constexpr int32_t CAPA = 3640;
constexpr int32_t LAYC[5] = {1, 2, 4, 5, 7};
constexpr int32_t LAYX[5][7] = {
    {32, 0, 0, 0, 0, 0, 0},
    {42, 22, 0, 0, 0, 0, 0},
    {22, 42, 12, 52, 0, 0, 0},
    {21, 43, 10, 32, 54, 0, 0},
    {16, 32, 48, 8, 24, 40, 56},
};
constexpr int32_t LAYR[5][7] = {
    {0, 0, 0, 0, 0, 0, 0},
    {1, 0, 0, 0, 0, 0, 0},
    {1, 1, 0, 0, 0, 0, 0},
    {1, 1, 0, 0, 0, 0, 0},
    {1, 1, 1, 0, 0, 0, 0},
};
constexpr int32_t GY[2] = {123 << 8, 116 << 8};
constexpr int32_t RAD[2] = {1250, 1010};
constexpr int32_t COL[7][3] = {
    {255, 52, 40},
    {255, 206, 20},
    {40, 120, 255},
    {52, 226, 84},
    {246, 60, 206},
    {255, 128, 24},
    {20, 214, 236},
};

// knobs, opening where the Lab opens them
float chokeK = 0.0f;
float tubesK = 2.0f;
float slackK = 0.0f;
float taperK = 0.06f;

static int16_t SN[4096];
static int32_t SH[17 * 33];
static int32_t HL[H];
static int32_t AS[33];

static uint8_t* BG = nullptr;  // the lot behind the tubes, from PFMem
static uint8_t* FB = nullptr;  // the frame
static uint16_t* DB = nullptr;  // the stamp of the tube that drew each LED, and how near its middle line
static int32_t ds = 0;

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t n = 3, thc = 5461, tp = 0, sc = 256;
static int32_t segL[2] = {0, 0};
static int32_t row[NT], bx[NT], col[NT], c2[NT];
static int32_t TW[NT], TV[NT], TT[NT], TG[NT], TGT[NT];
static int32_t A[NT * N], V[NT * N], P[NT * N], TH[NT * N], X[NT * N], Y[NT * N];
static uint8_t K[NT * N];
static int32_t PF[NT * N];
static int32_t FL[NT], DTm[NT], DD[NT], FX[NT], FT[NT], PH[NT], LN[NT], LT[NT], RT[NT], HP[NT];
static uint8_t RO[NT];
static int32_t bo = 0, nbo = 0, gl = 256;
static int32_t RS[N], LOAD[N], RF[N];

static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t sinF(int32_t a) { return SN[(a >> 4) & 4095]; }
static inline int32_t cosF(int32_t a) { return SN[((a >> 4) + 1024) & 4095]; }

static int32_t isqrt(int32_t v) {
  int32_t r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static void consts() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  const int32_t lx = -2048, lz = 3547;
  const int32_t hx = -1060, hz = 3956;
  for (int32_t si = 0; si <= 32; si++) {
    const int32_t u = (si - 16) * 256;
    const int32_t nz = isqrt(16777216 - u * u);
    int32_t d = (u * lx + nz * lz) >> 12;
    if (d < 0) d = 0;
    int32_t h = (u * hx + nz * hz) >> 12;
    if (h < 0) h = 0;
    const int32_t h2 = (h * h) >> 12, h4 = (h2 * h2) >> 12, h8 = (h4 * h4) >> 12, h16 = (h8 * h8) >> 12;
    const int32_t h24 = (h16 * h8) >> 12;
    const int32_t full = 72 + ((d * 184) >> 12);
    const int32_t gloss = (h24 * 220) >> 12;
    const int32_t au = u < 0 ? -u : u;
    const int32_t flat = 108 - ((((au * au) >> 12) * 40) >> 12);
    for (int32_t pq = 0; pq <= 16; pq++) {
      const int32_t l = (flat * (16 - pq) + full * pq) >> 4;
      const int32_t g = (gloss * pq * pq) >> 8;
      SH[pq * 33 + si] = l | (g << 8);
    }
  }
  for (int32_t si = 0; si <= 32; si++) {
    const int32_t u = si < 16 ? 16 - si : si - 16;
    int32_t a = 0;
    while (a < 1024 && SN[a] * 16 < u * 16384) a++;
    AS[si] = si < 16 ? -a * 16 : a * 16;
  }
  for (int32_t y = 0; y < H; y++) HL[y] = 196 + ((y * 60) >> 7);
}

static int countIndex(int32_t c) {
  for (int i = 0; i < 5; i++)
    if (LAYC[i] == c) return i;
  return 0;
}

static void cut() {
  int32_t sum = 0;
  for (int32_t i = 1; i < N; i++) {
    const int32_t f = ((2 * i - 1) * 128) / (N - 1);
    int32_t m = 256 + ((tp * (f - 128) * 4) >> 10);
    if (m < 80) m = 80;
    RS[i] = m;
    sum += m;
  }
  int32_t above = sum;
  for (int32_t i = 1; i < N; i++) {
    LOAD[i] = (above * 256) / sum;
    above -= RS[i];
    int32_t r = (RS[i] * RS[i]) >> 8;
    if (r < 40) r = 40;
    if (r > 600) r = 600;
    RF[i] = r;
  }
}

static inline uint8_t sat8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v); }

static void ground() {
  for (int32_t y = 0; y < H; y++) {
    int32_t r = 0, g = 0, b = 0;
    if (y >= 112) {
      const int32_t v = 14 + (((y - 112) * 22) >> 4);
      r = v;
      g = v;
      b = v + 4;
    } else if (y >= 96) {
      const int32_t v = ((y - 96) * 6) >> 4;
      r = v;
      g = v;
      b = v + 2;
    }
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      BG[o] = (uint8_t)r;
      BG[o + 1] = (uint8_t)g;
      BG[o + 2] = (uint8_t)b;
    }
  }
  for (int32_t t = 0; t < n; t++) {
    const int32_t cx = bx[t] >> 8, gy = GY[row[t]] >> 8;
    const int32_t back = row[t];
    for (int32_t y = gy - 2; y < H; y++) {
      for (int32_t x = cx - 16; x <= cx + 16; x++) {
        if (x < 0 || x >= W || y < 0) continue;
        const int32_t dx = x - cx, dy = (y - gy - 2) * 3;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= 256) continue;
        const int32_t a = ((256 - d2) * (back ? 22 : 34)) >> 8;
        const int32_t o = (y * W + x) * 3;
        BG[o] = sat8(BG[o] + a);
        BG[o + 1] = sat8(BG[o + 1] + ((a * 15) >> 4));
        BG[o + 2] = sat8(BG[o + 2] + ((a * 12) >> 4));
      }
    }
    const int32_t bw = back ? 3 : 4;
    for (int32_t y = gy; y <= gy + (back ? 2 : 3); y++) {
      for (int32_t x = cx - bw; x <= cx + bw; x++) {
        if (x < 0 || x >= W || y >= H) continue;
        const int32_t o = (y * W + x) * 3;
        const int32_t v = y == gy ? (back ? 70 : 96) : back ? 40 : 54;
        BG[o] = (uint8_t)v;
        BG[o + 1] = (uint8_t)v;
        BG[o + 2] = (uint8_t)(v + 6);
      }
    }
  }
}

static void lay() {
  const int ci = countIndex(n);
  for (int32_t t = 0; t < n; t++) {
    bx[t] = LAYX[ci][t] << 8;
    row[t] = LAYR[ci][t];
    FL[t] = FAN0;
    DTm[t] = 0;
    FX[t] = 0;
    FT[t] = 0;
    RO[t] = 0;
    RT[t] = 1800 + rndi(5400);
    HP[t] = HEAP;
    for (int32_t i = 0; i < N; i++) {
      const int32_t j = t * N + i;
      A[j] = i == 0 ? 0 : rndi(801) - 400;
      V[j] = 0;
      P[j] = FAN0;
      K[j] = 0;
      PF[j] = 256;
    }
  }
  ground();
}

static void tube(int32_t t) {
  const int32_t b = t * N;
  if (--RT[t] <= 0) {
    RO[t] ^= 1;
    RT[t] = RO[t] ? 360 + rndi(480) : 3600 + rndi(6000);
  }
  if (rndi(480) == 0) LT[t] = rndi(2 * LEAN + 1) - LEAN;
  LN[t] += (LT[t] - LN[t]) >> 8;
  const int32_t lean = LN[t];
  int32_t f;
  if (bo > 0 || RO[t]) {
    f = 0;
  } else {
    const int32_t w1 = SN[((uint32_t)T * (uint32_t)(17 + t * 3) + (uint32_t)PH[t]) & 4095];
    const int32_t w2 = SN[((uint32_t)T * (uint32_t)(7 + t) + (uint32_t)(PH[t] >> 1)) & 4095];
    f = FAN0 + ((((w1 * w2) >> 14) * 1067) >> 14) + rndi(1229) - 614;
    if (DTm[t] > 0) {
      DTm[t]--;
      f = (f * DD[t]) >> 8;
    } else if (rndi(200) == 0) {
      DTm[t] = 20 + rndi(40);
      DD[t] = 40 + rndi(160);
    }
  }
  FL[t] += ((f - FL[t]) * 38) >> 8;
  P[b] = FL[t] < 0 ? 0 : FL[t];
  for (int32_t i = 1; i < N; i++) {
    const int32_t tgt = K[b + i] ? 0 : (((P[b + i - 1] * 254) >> 8) * PF[b + i]) >> 8;
    const int32_t p = P[b + i] + (((tgt - P[b + i]) * 77) >> 8) - 8;
    P[b + i] = p < 0 ? 0 : p;
  }
  if (rndi(10) == 0) FT[t] = rndi(1201) - 600;
  FX[t] += ((FT[t] - FX[t]) * 24) >> 8;
  const int32_t top = P[b + N - 1];
  if (rndi(180) == 0) TT[t] = rndi(545) - 272;
  TV[t] += ((TT[t] - TV[t]) * 6) >> 8;
  TW[t] = (TW[t] + ((TV[t] * top) >> 12)) & 65535;
  if (rndi(240) == 0) TGT[t] = rndi(3601) - 1800;
  TG[t] += ((TGT[t] - TG[t]) * 3) >> 8;
  int32_t th = 0;
  for (int32_t i = 1; i < N; i++) {
    const int32_t j = b + i;
    th += A[j];
    const int32_t pq = P[j - 1];
    int32_t k = KCLOTH + ((((KMAX * ((pq * pq) >> 12)) >> 12) * RF[i]) >> 8);
    if (i == 1) k += 40;
    const int32_t grav = (((GT * LOAD[i]) >> 8) * sinF(th)) >> 14;
    const int32_t nz = (int32_t)(rnd() >> 22) - 512;
    int32_t push = (((((nz * pq) >> 12) * i) / (N - 1)) * NZG) >> 8;
    if (i > N - 5) push += (((FX[t] * top) >> 12) * (i - N + 5)) >> 2;
    const int32_t rest = i == 1 ? lean : 0;
    int32_t v = V[j] - ((k * (A[j] - rest)) >> 8) - ((DAMP * V[j]) >> 8) + grav + push;
    if (v > 3000) v = 3000;
    if (v < -3000) v = -3000;
    V[j] = v;
    int32_t a = A[j] + v;
    if (a > AMAX) {
      a = AMAX;
      V[j] = 0;
    } else if (a < -AMAX) {
      a = -AMAX;
      V[j] = 0;
    }
    A[j] = a;
  }
  const int32_t seg = segL[row[t]];
  const int32_t gy = GY[row[t]];
  int32_t x = bx[t], y = gy;
  th = 0;
  X[b] = x;
  Y[b] = y;
  for (int32_t i = 1; i < N; i++) {
    const int32_t j = b + i;
    th += A[j];
    int32_t nx = x + ((sinF(th) * seg) >> 14);
    int32_t ny = y - ((cosF(th) * seg) >> 14);
    if (ny > gy) {
      int32_t to = sinF(th) >= 0 ? QUART : -QUART;
      if (to > 0 && x - bx[t] > HP[t]) to = -QUART;
      else if (to < 0 && bx[t] - x > HP[t]) to = QUART;
      int32_t d = (to - th) & 65535;
      if (d >= HALF) d -= 65536;
      int32_t a = A[j] + d;
      if (a > AMAX) a = AMAX;
      if (a < -AMAX) a = -AMAX;
      th += a - A[j];
      A[j] = a;
      V[j] >>= 2;
      nx = x + ((sinF(th) * seg) >> 14);
      ny = gy;
    }
    if (nx < -8192) nx = -8192;
    if (nx > 24576) nx = 24576;
    TH[j] = th;
    X[j] = nx;
    Y[j] = ny;
    x = nx;
    y = ny;
    const int32_t bend = i == 1 ? A[j] - LN[t] : A[j];
    const int32_t ab = bend < 0 ? -bend : bend;
    const int32_t tc = (thc * (256 + (N - 1 - i) * GRADE)) >> 8;
    if (ab < tc) {
      const int32_t r = (ab << 8) / tc;
      PF[j] = 256 - ((((r * r) >> 8) * PINCH) >> 8);
    } else {
      PF[j] = 256 - PINCH;
    }
    if (K[j]) {
      if (ab < (tc * 3) >> 2) K[j] = 0;
    } else if (ab > tc) {
      K[j] = 1;
      if (i < 6) HP[t] = (3 + rndi(16)) << 8;
    }
  }
}

static void tick() {
  T++;
  if (bo > 0) {
    bo--;
    gl = GLOW;
  } else if (--nbo <= 0) {
    bo = 150 + rndi(150);
    nbo = 10800 + rndi(10800);
  } else if (gl < 256) {
    gl++;
  }
  for (int32_t t = 0; t < n; t++) tube(t);
}

void setup() {
  consts();
  if (!BG) BG = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!DB) DB = (uint16_t*)PFMem::alloc((size_t)W * H * 2);
  if (DB)
    for (int32_t i = 0; i < W * H; i++) DB[i] = 0;
  ds = 0;
  init = 0;
  accu = 0;
  T = 0;
  bo = 0;
  gl = 256;
  for (int32_t t = 0; t < NT; t++) {
    LN[t] = 0;
    LT[t] = 0;
    TW[t] = 0;
    TV[t] = 0;
    TT[t] = 0;
    TG[t] = 0;
    TGT[t] = 0;
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &chokeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tubesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &slackK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &taperK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!BG || !FB || !DB) return;
  const int32_t cv = knob256(chokeK, -256, 256);
  const int32_t ci = (cv + 256) >> 7, cf = (cv + 256) & 127;
  thc = ci >= 4 ? TCA[4] : TCA[ci] + (((TCA[ci + 1] - TCA[ci]) * cf) >> 7);
  int32_t ni = (knob256(tubesK, 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const int32_t nn = COUNTS[ni];
  sc = SCL[ni];
  const int32_t lv = knob256(slackK, -256, 256) + 256;
  const int32_t L = 60 + ((lv * 84) >> 9);
  const int32_t Ls = (L * sc) >> 8;
  segL[0] = (Ls << 8) / (N - 1);
  segL[1] = (((Ls * 220) >> 8) << 8) / (N - 1);
  const int32_t tq = knob256(taperK, -256, 256);
  if (tq != tp || !init) {
    tp = tq;
    cut();
  }
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t t = 0; t < NT; t++) {
      PH[t] = rndi(4096);
      LN[t] = LT[t] = rndi(2 * LEAN + 1) - LEAN;
      col[t] = t;
    }
    for (int32_t t = NT - 1; t > 0; t--) {
      const int32_t u = rndi(t + 1);
      const int32_t c = col[t];
      col[t] = col[u];
      col[u] = c;
    }
    for (int32_t t = 0; t < NT; t++) c2[t] = col[(t + 3) % NT];
    nbo = 4800 + rndi(6000);
    n = nn;
    lay();
    for (int i = 0; i < WARM; i++) tick();
  }
  if (nn != n) {
    n = nn;
    lay();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

static void segment(int32_t t, int32_t i, int32_t R) {
  const int32_t j = t * N + i;
  const int32_t x0 = X[j - 1], y0 = Y[j - 1], x1 = X[j], y1 = Y[j];
  const int32_t th = TH[j];
  const int32_t ux = sinF(th) >> 2, uy = -cosF(th) >> 2;
  const int32_t seg = segL[row[t]];
  const int32_t p = P[j];
  const int32_t r = (R * (180 + ((p * 76) >> 12))) >> 8;
  if (r < 160) return;
  const int32_t inv = (1 << 16) / r;
  const int32_t r2 = r * r;
  int32_t ext = 0, cap = 0, half = 0;
  if (i < N - 1) {
    const int32_t a = A[j + 1] < 0 ? -A[j + 1] : A[j + 1];
    if (a > CAPA) {
      cap = 1;
      if (a <= QUART) half = A[j + 1] > 0 ? 1 : -1;
    } else {
      ext = (r * a) >> 13;
    }
  }
  const int32_t ex = (r * (uy < 0 ? -uy : uy)) >> 12, ey = (r * (ux < 0 ? -ux : ux)) >> 12;
  const int32_t xe = x1 + ((ext * ux) >> 12), ye = y1 + ((ext * uy) >> 12);
  const int32_t fx = cap ? r : ex, fy = cap ? r : ey;
  int32_t bx0 = ((x0 - ex < xe - fx ? x0 - ex : xe - fx) - 256) >> 8, bx1 = ((x0 + ex > xe + fx ? x0 + ex : xe + fx) + 256) >> 8;
  int32_t by0 = ((y0 - ey < ye - fy ? y0 - ey : ye - fy) - 256) >> 8, by1 = ((y0 + ey > ye + fy ? y0 + ey : ye + fy) + 256) >> 8;
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by1 > H - 1) by1 = H - 1;
  if (bx0 > bx1 || by0 > by1) return;
  const int32_t pq = p >> 8;
  const int32_t* ca = COL[col[t]];
  const int32_t* cb = COL[c2[t]];
  const int32_t tw = (TW[t] + i * TG[t]) & 65535;
  const int32_t back = row[t];
  const int32_t hr = back ? 6 : 0, hg = back ? 8 : 0, hb = back ? 14 : 0;
  const bool seam = i % 3 == 0;
  const int32_t sb = ds << 8;
  const int32_t sega = (seg + ext + 1) << 12, rs = r << 12;
  const int32_t dxe = x1 - x0, dye = y1 - y0;
  const int32_t ax = ux << 8, sx = -uy << 8;
  const int32_t kn = bx1 - bx0, slo = 4096 - rs;
  const int32_t cx0 = cap ? ((x1 - r) >> 8) - bx0 - 1 : 1, cx1 = cap ? ((x1 + r) >> 8) - bx0 + 1 : 0;
  const int32_t qa = (bx0 << 8) + 128 - x0, qb = (by0 << 8) + 128 - y0;
  int32_t aL = 0, aS = 0, aW = 0, bL = 0, bS = 0, bW = 0;
  if (ax != 0) {
    const int32_t nn = (ax > 0 ? 0 : sega) - (qa * ux + qb * uy);
    aL = (nn / ax) * 256 + ((nn % ax) * 256) / ax;
    aS = (-65536 * uy) / ax;
    aW = sega / (ax < 0 ? -ax : ax) + 2;
  }
  if (sx != 0) {
    const int32_t nn = (sx > 0 ? slo : rs) - (qb * ux - qa * uy);
    bL = (nn / sx) * 256 + ((nn % sx) * 256) / sx;
    bS = (-65536 * ux) / sx;
    bW = (rs - slo) / (sx < 0 ? -sx : sx) + 2;
  }
  for (int32_t y = by0; y <= by1; y++, aL += aS, bL += bS) {
    const int32_t qy = (y << 8) + 128 - y0;
    const int32_t hl = back ? (HL[y] * 176) >> 8 : HL[y];
    const int32_t sa0 = qa * ux + qy * uy, ss0 = qy * ux - qa * uy;
    int32_t k0 = 0, k1 = kn;
    if (ax != 0) {
      const int32_t lo = aL >> 8;
      if (lo > k0) k0 = lo;
      if (lo + aW < k1) k1 = lo + aW;
    } else if (sa0 < 0 || sa0 >= sega) {
      k1 = -1;
    }
    if (sx != 0) {
      const int32_t lo = bL >> 8;
      if (lo > k0) k0 = lo;
      if (lo + bW < k1) k1 = lo + bW;
    } else if (ss0 < slo || ss0 >= rs) {
      k1 = -1;
    }
    const int32_t ey1 = qy - dye;
    if (cap && ey1 * ey1 < r2) {
      if (k1 < k0) {
        k0 = cx0;
        k1 = cx1;
      } else {
        if (cx0 < k0) k0 = cx0;
        if (cx1 > k1) k1 = cx1;
      }
    }
    if (k0 < 0) k0 = 0;
    if (k1 > kn) k1 = kn;
    if (k1 < k0) continue;
    int32_t qx = qa + (k0 << 8);
    int32_t sa = sa0 + ax * k0, ss = ss0 + sx * k0;
    for (int32_t x = bx0 + k0; x <= bx0 + k1; x++, qx += 256, sa += ax, ss += sx) {
      if (sa < 0) continue;
      if (sa >= sega) {
        if (!cap || (half > 0 && ss > 0) || (half < 0 && ss < 0)) continue;
        const int32_t ex2 = qx - dxe, ey2 = qy - dye;
        if (ex2 * ex2 + ey2 * ey2 >= r2) continue;
      } else if (ss >= rs || ss < 4096 - rs) {
        continue;
      }
      const int32_t along = sa >> 12, side = ss >> 12;
      const int32_t as = side < 0 ? -side : side;
      int32_t dn = (as * inv) >> 8;
      if (dn > 255) dn = 255;
      const int32_t pix = y * W + x;
      if ((uint32_t)((int32_t)DB[pix] - sb) <= (uint32_t)dn) continue;
      DB[pix] = (uint16_t)(sb | dn);
      const int32_t si = side < 0 ? 16 - (dn >> 4) : 16 + (dn >> 4);
      const int32_t sh = SH[pq * 33 + si];
      int32_t l = sh & 255;
      int32_t g = sh >> 8;
      const int32_t ph = (AS[si] + tw) & 65535;
      const int32_t* c = ph < HALF ? ca : cb;
      if (((ph + 1200) & 32767) < 2400 || (seam && along < 180)) {
        l = (l * 150) >> 8;
        g = 0;
      }
      l = (l * hl) >> 8;
      g = (g * hl) >> 8;
      const int32_t o = pix * 3;
      const int32_t rr = ((c[0] * l) >> 8) + g + hr, gg = ((c[1] * l) >> 8) + g + hg, bb = ((c[2] * l) >> 8) + g + hb;
      FB[o] = sat8(rr);
      FB[o + 1] = sat8(gg);
      FB[o + 2] = sat8(bb);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !FB) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memcpy(FB, BG, (size_t)W * H * 3);
  for (int32_t t = 0; t < n; t++) {
    if (++ds > 255) {
      for (int32_t i = 0; i < W * H; i++) DB[i] = 0;
      ds = 1;
    }
    const int32_t R0 = (RAD[row[t]] * sc) >> 8;
    for (int32_t i = 1; i < N; i++) segment(t, i, (R0 * RS[i]) >> 8);
  }
  if (gl >= 256) {
    for (int32_t y = 0; y < FRAME_H; y++)
      for (int32_t x = 0; x < FRAME_W; x++) {
        const int32_t o = (y * W + x) * 3;
        PFCanvas::setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
      }
  } else {
    // the floods out or coming back up
    for (int32_t y = 0; y < FRAME_H; y++)
      for (int32_t x = 0; x < FRAME_W; x++) {
        const int32_t o = (y * W + x) * 3;
        PFCanvas::setPixel(x, y, (FB[o] * gl) >> 8, (FB[o + 1] * gl) >> 8, (FB[o + 2] * gl) >> 8);
      }
  }
  PFCanvas::present();
}
}  // namespace Flail
