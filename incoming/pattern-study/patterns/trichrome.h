// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Trichrome
// Author:  patternflow-lab
// Lineage: Harris shutter (Robert S. Harris, Kodak), three exposures through red, green and blue filters on one frame
// Twin:    incoming/pattern-study/patterns/trichrome.js (the JavaScript is the source of truth)
//
// The device's copy of Trichrome, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, and every table is built from integer
// arithmetic or rounded to Q14, so this copy and the JavaScript build the same
// ones. Each piece remembers its last four moves, so its pose at any moment
// in the last second is an eased step through them. A frame takes every
// piece's pose at three moments and stamps the arc once for each pose that
// differs, into every channel that shares it, so a resting piece costs one
// stamp. A stamp walks only the band of the circle the arc lies on, one or
// two runs a row whose ends come from a 1024-entry square-root table; an LED
// in a run costs two adds for its rotation, one wedge test and one squared
// distance, and the one-LED soft edge is read straight off that squared
// distance. The three channel buffers come from PFMem. No libm call runs
// after setup(), and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Trichrome {
const char* NAME = "Trichrome";
const char* const KNOB_LABELS[4] = {"Restless", "Lag", "Turn", "Curl"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = 9;     // pieces
constexpr int HIST = 4;  // moves each piece remembers

// sizes in 1/16 LED: half the arc's length and half its thickness
static const int32_t LEN[N] = {368, 304, 240, 208, 176, 144, 128, 96, 80};
static const int32_t RAD[N] = {29, 35, 42, 26, 48, 32, 54, 38, 26};

// knobs, opening where the Lab opens them
float restlessK = 0.0f;
float lagK = 2.0f;
float turnK = 0.0f;
float curlK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int32_t EXP[257];   // 256 * 4^(-(i - 128) / 64)

static uint32_t clk = 0;
static int32_t pX[N], pY[N], pA[N];
static uint32_t m0[N * HIST];
static int32_t mD[N * HIST], mA[N * HIST], mDA[N * HIST], mX[N * HIST], mY[N * HIST], mDX[N * HIST], mDY[N * HIST];
static uint8_t mOrb[N * HIST];
static uint8_t mN[N];
static uint32_t nextT[N];
static uint32_t gustT = 0;
static uint32_t calm0 = 0, calm1 = 0;
static uint32_t w1 = 0, w2 = 0;
static bool warm = false;
static bool ready = false;
static int32_t k1V = 0, lagV = 140000, k3V = 0, k4V = 246;

static uint8_t* RB = nullptr;  // from PFMem: the three channels
static uint8_t* GB = nullptr;
static uint8_t* BB = nullptr;

static int32_t isqrt(uint32_t v) {
  if (v == 0) return 0;
  uint32_t r = 0;
  uint32_t b = 1u << ((31 - __builtin_clz(v)) & ~1);
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}

// a rough square root for the run ends: floor(16 sqrt(i)) for i < 1024, and v cut to its top
// eight to ten bits above that; the runs carry half an LED of slack so the error never shows
static uint16_t TSQ[1024];
static inline int32_t rsqrt(uint32_t v) {
  if (v < 1024) return TSQ[v] >> 4;
  const int sh = ((31 - __builtin_clz(v) - 8) >> 1) << 1;
  return ((int32_t)TSQ[v >> sh] << (sh >> 1)) >> 4;
}

static inline uint32_t rnd32() { return esp_random(); }
// a draw in lo..hi: rndSmall for spans up to 65536, rndBig for spans of microseconds (to 4096 us)
static inline int32_t rndSmall(int32_t lo, int32_t hi) {
  return lo + (int32_t)(((rnd32() >> 16) * (uint32_t)(hi - lo)) >> 16);
}
static inline int32_t rndBig(int32_t lo, int32_t hi) {
  return lo + (int32_t)(((rnd32() >> 16) * ((uint32_t)(hi - lo) >> 12)) >> 4);
}

static int32_t PX = 0, PY = 0, PA = 0;  // the pose stateAt() leaves

// piece i's centre (1/16 LED) and angle (1/65536 turn) at time t (us, wrapping)
static void stateAt(int i, uint32_t t) {
  int32_t x = pX[i];
  int32_t y = pY[i];
  int32_t a = pA[i];
  const int n = mN[i];
  for (int h = 0; h < n; h++) {
    const int k = i * HIST + h;
    const int32_t dt = (int32_t)(t - m0[k]);
    if (dt < 0) break;
    const int32_t dur = mD[k];
    int32_t e = 4096;
    if (dt < dur) {
      const int32_t u = (dt << 8) / (dur >> 4);  // Q12
      e = (((u * u) >> 12) * (12288 - 2 * u)) >> 12;
    }
    a = mA[k] + ((mDA[k] * e) >> 12);
    if (mOrb[k]) {
      // the whole set turns half a turn about the panel's centre
      const int32_t ph = (mDA[k] * e) >> 18;  // the same half turn, in 1/1024 turn
      const int32_t c = SIN[(ph + 256) & 1023];
      const int32_t s = SIN[ph & 1023];
      const int32_t rx = mX[k] - W * 8;
      const int32_t ry = mY[k] - H * 8;
      x = W * 8 + ((rx * c - ry * s) >> 14);
      y = H * 8 + ((rx * s + ry * c) >> 14);
    } else {
      x = mX[k] + ((mDX[k] * e) >> 12);
      y = mY[k] + ((mDY[k] * e) >> 12);
    }
  }
  PX = x;
  PY = y;
  PA = a;
}

// where piece j will stand once its moves are done
static void endOf(int j, int32_t& ox, int32_t& oy) {
  const int n = mN[j];
  if (n == 0) {
    ox = pX[j];
    oy = pY[j];
    return;
  }
  const int k = j * HIST + n - 1;
  if (mOrb[k]) {
    ox = W * 16 - mX[k];
    oy = H * 16 - mY[k];
  } else {
    ox = mX[k] + mDX[k];
    oy = mY[k] + mDY[k];
  }
}

// a spot for piece i, the farthest of five from the pieces before `upto`
static void place(int i, int upto, int32_t& ox, int32_t& oy) {
  int32_t bx = 0, by = 0, bd = -1;
  for (int c = 0; c < 5; c++) {
    const int32_t x = rndSmall(160, 864);
    const int32_t y = rndSmall(192, 1856);
    int32_t d = 1 << 30;
    for (int j = 0; j < upto; j++) {
      if (j == i) continue;
      int32_t jx, jy;
      endOf(j, jx, jy);
      const int32_t dx = (x - jx) >> 2;
      const int32_t dy = (y - jy) >> 2;
      const int32_t q = dx * dx + dy * dy;
      if (q < d) d = q;
    }
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  ox = bx;
  oy = by;
}

static void pushMove(int i, uint32_t t0, int32_t dur, int32_t da, int32_t dx, int32_t dy, uint8_t orb) {
  stateAt(i, t0);
  const int32_t sx = PX, sy = PY, sa = PA;
  int n = mN[i];
  if (n == HIST) {
    // the oldest move is long over: fold it into the base pose
    const int k = i * HIST;
    if (mOrb[k]) {
      pX[i] = W * 16 - mX[k];
      pY[i] = H * 16 - mY[k];
    } else {
      pX[i] = mX[k] + mDX[k];
      pY[i] = mY[k] + mDY[k];
    }
    pA[i] = mA[k] + mDA[k];
    for (int h = 0; h < HIST - 1; h++) {
      const int a = k + h;
      const int b = a + 1;
      m0[a] = m0[b];
      mD[a] = mD[b];
      mA[a] = mA[b];
      mDA[a] = mDA[b];
      mX[a] = mX[b];
      mY[a] = mY[b];
      mDX[a] = mDX[b];
      mDY[a] = mDY[b];
      mOrb[a] = mOrb[b];
    }
    n = HIST - 1;
  }
  const int k = i * HIST + n;
  m0[k] = t0;
  mD[k] = dur;
  mA[k] = sa;
  mDA[k] = da;
  mX[k] = sx;
  mY[k] = sy;
  mDX[k] = dx;
  mDY[k] = dy;
  mOrb[k] = orb;
  mN[i] = (uint8_t)(n + 1);
}

static uint32_t busyUntil(int i) {
  const int n = mN[i];
  if (n == 0) return clk;
  const int k = i * HIST + n - 1;
  return m0[k] + (uint32_t)mD[k];
}

static void newState() {
  clk = 0;
  for (int i = 0; i < N; i++) mN[i] = 0;
  for (int i = 0; i < N; i++) {
    int32_t x, y;
    place(i, i, x, y);
    pX[i] = x;
    pY[i] = y;
    pA[i] = (int32_t)(rnd32() >> 16);
    nextT[i] = (uint32_t)rndBig(0, 2000000);
  }
  gustT = 30000000u + (uint32_t)rndBig(0, 30000000);
  calm0 = (uint32_t)rndBig(24000000, 30000000);  // the first calm comes 4 s to 10 s after the opening
  calm1 = calm0 + (uint32_t)rndBig(2500000, 6000000);
  w1 = 0;
  w2 = 0;
}

static void step(int32_t us) {
  clk += (uint32_t)us;
  const uint32_t t = clk;
  w1 += (uint32_t)us * 91u;  // a 47 s wave
  w2 += (uint32_t)us * 52u;  // an 83 s wave
  const int32_t weather = ((SIN[w1 >> 22] * 18) >> 14) + ((SIN[w2 >> 22] * 12) >> 14);
  // the chance that a move is a turn rather than a slide, of 4096: one in eight at Turn -1, seven in eight at 1,
  // so even at the ends the set keeps finding new places
  const int32_t wT = 2048 + ((k3V * 3) >> 3);
  // a gust: the whole set swings half a turn about the centre together
  if ((int32_t)(t - gustT) >= 0) {
    const int32_t dir = (rnd32() & 1) ? 32768 : -32768;
    for (int i = 0; i < N; i++) {
      pushMove(i, t, 2600000, dir, 0, 0, 1);
      nextT[i] = t + 2600000u + 2500000u + (uint32_t)rndBig(0, 2500000);
    }
    gustT = t + 40000000u + (uint32_t)rndBig(0, 50000000);
    return;
  }
  // the set holds still together for a while, then wakes: a calm of 2.5 s to 6 s after 6 s to 16 s
  // of moving at the opening, the calm twice as long and the moving half as long at Restless -1
  const int32_t ri0 = 128 + (k1V >> 7);
  if ((int32_t)(t - calm1) >= 0) {
    calm0 = t + (uint32_t)((rndBig(6000000, 16000000) >> 8) * EXP[256 - ri0]);
    calm1 = calm0 + (uint32_t)((rndBig(2500000, 6000000) >> 8) * EXP[ri0]);
  }
  if ((int32_t)(t - calm0) >= 0) return;
  for (int i = 0; i < N; i++) {
    if ((int32_t)(t - nextT[i]) < 0) continue;
    if ((int32_t)(t - busyUntil(i)) < 0) continue;
    const int32_t dur = rndBig(700000, 2200000);
    const uint32_t r = rnd32();
    const int32_t turn = (8000 + (int32_t)(((r >> 16) * 40000u) >> 16)) * ((r & 1) ? 1 : -1);
    const int32_t pick = (int32_t)(rnd32() >> 20);
    int32_t tx, ty;
    place(i, N, tx, ty);
    stateAt(i, t);
    if (pick < wT)
      pushMove(i, t, dur, turn, 0, 0, 0);  // a turn about its own centre
    else
      pushMove(i, t, dur, turn >> 3, tx - PX, ty - PY, 0);  // a slide all the way to a free spot
    int32_t ri = 128 + (k1V >> 6) + weather;  // 128 is "as long as drawn"
    if (ri < 0) ri = 0;
    if (ri > 256) ri = 256;
    const int32_t rest = (rndBig(300000, 2600000) >> 8) * EXP[ri];
    nextT[i] = t + (uint32_t)dur + (uint32_t)rest;
  }
}

static int32_t AX[9], AY[9];

// stamp one piece at pose (x, y, a) into the channels in mask (1 red, 2 green, 4 blue)
static void stamp(int mask, int32_t x, int32_t y, int32_t a, int32_t len, int32_t rad, int32_t curl) {
  // alpha: half the arc's angle in Q12 radians, 0.35 to 2.8
  const int32_t alpha = 1434 + ((curl * 10035) >> 12);
  const int32_t rho = (len << 12) / alpha;  // circle radius, 1/16 LED
  const int32_t ai = (alpha * 163) >> 12;   // in 1/1024 turn
  const int32_t S = SIN[ai & 1023];
  const int32_t C = SIN[(ai + 256) & 1023];
  const int32_t cy = (((rho * S) >> 14) << 12) / alpha;  // centroid to circle centre
  // the right end of the arc, relative to the circle centre
  const int32_t ex = (rho * S) >> 14;
  const int32_t ey = -((rho * C) >> 14);
  const int32_t at = (a >> 6) & 1023;
  const int32_t ca = SIN[(at + 256) & 1023];
  const int32_t sa = SIN[at];
  // the circle centre in panel coordinates (rotate (0, cy) by a)
  const int32_t ccx = x - ((cy * sa) >> 14);
  const int32_t ccy = y + ((cy * ca) >> 14);
  // nine points along the arc, for the box round it
  for (int j = 0; j <= 8; j++) {
    const int32_t ph = (-ai + ((ai * j) >> 2)) & 1023;
    const int32_t lx = (rho * SIN[ph]) >> 14;
    const int32_t ly = -((rho * SIN[(ph + 256) & 1023]) >> 14);
    AX[j] = ccx + ((lx * ca - ly * sa) >> 14);
    AY[j] = ccy + ((lx * sa + ly * ca) >> 14);
  }
  const int32_t rin = rho - rad - 8;
  const int32_t rin2 = rin > 0 ? rin * rin : 0;
  const int32_t rout2 = (rho + rad + 8) * (rho + rad + 8);
  const int32_t fin = rho - rad + 8;
  const int32_t fin2 = fin > 0 ? fin * fin : 0;
  const int32_t fout2 = (rho + rad - 8) * (rho + rad - 8);
  const int32_t cap2 = (rad + 8) * (rad + 8);
  const int32_t capf2 = rad > 8 ? (rad - 8) * (rad - 8) : 0;
  // the one-LED soft edges, read straight off the squared distance: one division each a stamp
  const int32_t invO = (255 << 16) / (rout2 - fout2);
  const int32_t invI = fin2 > rin2 ? (255 << 16) / (fin2 - rin2) : 0;
  const int32_t invC = (255 << 16) / (cap2 - capf2);
  // the box round the nine points
  int32_t bx0 = AX[0], bx1 = AX[0], by0 = AY[0], by1 = AY[0];
  for (int j = 1; j <= 8; j++) {
    if (AX[j] < bx0) bx0 = AX[j];
    if (AX[j] > bx1) bx1 = AX[j];
    if (AY[j] < by0) by0 = AY[j];
    if (AY[j] > by1) by1 = AY[j];
  }
  const int32_t pad = rad + 24;
  int32_t x0 = (bx0 - pad) >> 4;
  int32_t x1 = (bx1 + pad) >> 4;
  int32_t y0 = (by0 - pad) >> 4;
  int32_t y1 = (by1 + pad) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  int32_t run[4];
  for (int32_t py = y0; py <= y1; py++) {
    const int32_t dy = py * 16 + 8 - ccy;
    const int32_t dy2 = dy * dy;
    if (dy2 >= rout2) continue;
    // on this row the ring the arc lies in is one run, or two either side of its hole
    const int32_t ho = rsqrt((uint32_t)(rout2 - dy2)) + 8;
    const int32_t hi = dy2 < rin2 ? rsqrt((uint32_t)(rin2 - dy2)) - 8 : -1;
    run[0] = (ccx - ho - 8) >> 4;
    if (hi < 0) {
      run[1] = ((ccx + ho - 8) >> 4) + 1;
      run[2] = 1;
      run[3] = 0;
    } else {
      run[1] = ((ccx - hi - 8) >> 4) + 1;
      run[2] = (ccx + hi - 8) >> 4;
      if (run[2] <= run[1]) run[2] = run[1] + 1;
      run[3] = ((ccx + ho - 8) >> 4) + 1;
    }
    const int32_t row = py * W;
    for (int k = 0; k < 4; k += 2) {
      int32_t xa = run[k];
      int32_t xb = run[k + 1];
      if (xa < x0) xa = x0;
      if (xb > x1) xb = x1;
      // into the piece's frame (circle centre at the origin, the arc's middle straight down),
      // a step along the row adding the same amount each time
      const int32_t dx0 = xa * 16 + 8 - ccx;
      int32_t QX = dx0 * ca + dy * sa;
      int32_t QY = dy * ca - dx0 * sa;
      const int32_t sx = 16 * ca;
      const int32_t sy = -16 * sa;
      for (int32_t px = xa; px <= xb; px++, QX += sx, QY += sy) {
        const int32_t qx = QX >> 14;
        const int32_t qy = QY >> 14;
        const int32_t ax = qx < 0 ? -qx : qx;
        int32_t cov;
        if (S * qy + C * ax <= 0) {
          // within the arc's angle: the distance to the circle
          const int32_t r2 = ax * ax + qy * qy;
          if (r2 >= rout2 || r2 <= rin2) continue;
          if (r2 > fout2)
            cov = ((rout2 - r2) * invO) >> 16;
          else if (r2 < fin2)
            cov = ((r2 - rin2) * invI) >> 16;
          else
            cov = 255;
        } else {
          // past an end: the distance to the end
          const int32_t ux = ax - ex;
          const int32_t uy = qy - ey;
          const int32_t d2 = ux * ux + uy * uy;
          if (d2 >= cap2) continue;
          cov = d2 <= capf2 ? 255 : ((cap2 - d2) * invC) >> 16;
        }
        if (cov <= 0) continue;
        const int32_t p = row + px;
        if ((mask & 1) && RB[p] < cov) RB[p] = (uint8_t)cov;
        if ((mask & 2) && GB[p] < cov) GB[p] = (uint8_t)cov;
        if ((mask & 4) && BB[p] < cov) BB[p] = (uint8_t)cov;
      }
    }
  }
}

void setup() {
  if (!RB) RB = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (RB) {
    GB = RB + W * H;
    BB = GB + W * H;
  }
  for (int i = 0; i < 1024; i++) TSQ[i] = (uint16_t)isqrt((uint32_t)i << 8);
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;  // pi/2 in Q24 is 26353590
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int16_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = (int16_t)(-SIN[j]);
  }
  {
    uint64_t up = 1ull << 24, dn = 1ull << 24;
    EXP[128] = 256;
    for (int i = 1; i <= 128; i++) {
      up = (up * 67001ull) / 65536ull;  // times 4^(1/64) = 1.02190
      dn = (dn * 65536ull) / 67001ull;
      EXP[128 - i] = (int32_t)(up >> 16);
      EXP[128 + i] = (int32_t)(dn >> 16);
    }
  }
  restlessK = 0.0f;
  lagK = 2.0f;
  turnK = 0.0f;
  curlK = 0.06f;
  warm = false;
  newState();
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &restlessK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &lagK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &turnK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &curlK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready) return;
  int32_t k1 = PFMath::ifloor(restlessK * 4096.0f);
  int32_t k2 = PFMath::ifloor(lagK * 4096.0f);
  int32_t k3 = PFMath::ifloor(turnK * 4096.0f);
  int32_t k4 = PFMath::ifloor(curlK * 4096.0f);
  k1V = k1 < -4096 ? -4096 : k1 > 4096 ? 4096 : k1;
  k2 = k2 < 0 ? 0 : k2 > 16384 ? 16384 : k2;
  const int32_t a2 = (k2 * 15000) >> 12;
  lagV = ((k2 >> 4) * (40000 + a2)) >> 8;
  k3V = k3 < -4096 ? -4096 : k3 > 4096 ? 4096 : k3;
  k4V = k4 < 0 ? 0 : k4 > 4096 ? 4096 : k4;
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 50000) us = 50000;
  if (!warm) {
    warm = true;
    for (int k = 0; k < 600; k++) step(33333);
  }
  step(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!RB || !warm) {
    PFCanvas::present();
    return;
  }
  memset(RB, 0, (size_t)W * H * 3);
  const uint32_t t = clk;
  const uint32_t t1 = t - (uint32_t)lagV;
  const uint32_t t2 = t - 2u * (uint32_t)lagV;
  for (int i = 0; i < N; i++) {
    stateAt(i, t);
    const int32_t x0 = PX, y0 = PY, a0 = PA;
    stateAt(i, t1);
    const int32_t x1 = PX, y1 = PY, a1 = PA;
    stateAt(i, t2);
    const int32_t x2 = PX, y2 = PY, a2 = PA;
    // a pose two moments share is stamped once into both channels
    const bool s01 = x0 == x1 && y0 == y1 && a0 == a1;
    const bool s02 = x0 == x2 && y0 == y2 && a0 == a2;
    const bool s12 = x1 == x2 && y1 == y2 && a1 == a2;
    const int32_t L = LEN[i], r = RAD[i];
    if (s01 && s02)
      stamp(7, x0, y0, a0, L, r, k4V);
    else if (s01) {
      stamp(3, x0, y0, a0, L, r, k4V);
      stamp(4, x2, y2, a2, L, r, k4V);
    } else if (s12) {
      stamp(1, x0, y0, a0, L, r, k4V);
      stamp(6, x1, y1, a1, L, r, k4V);
    } else if (s02) {
      stamp(5, x0, y0, a0, L, r, k4V);
      stamp(2, x1, y1, a1, L, r, k4V);
    } else {
      stamp(1, x0, y0, a0, L, r, k4V);
      stamp(2, x1, y1, a1, L, r, k4V);
      stamp(4, x2, y2, a2, L, r, k4V);
    }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      PFCanvas::setPixel(x, y, RB[p], GB[p], BB[p]);
    }
  PFCanvas::present();
}
}  // namespace Trichrome
