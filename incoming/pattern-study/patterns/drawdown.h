// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Drawdown
// Author:  patternflow-lab
// Lineage: original, pattern round 433; the drain is the kinematic model of granular flow (Nedderman and Tüzün, 1979)
// Twin:    incoming/pattern-study/patterns/drawdown.js (the JavaScript is the source of truth)
//
// The device's copy of Drawdown, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, and every table is built from integer
// arithmetic, so this copy and the JavaScript build the same ones and draw
// the same LEDs. The sand is up to 40 bands, each kept as the height of its
// top at the 64 columns in 1/256 LED. Pouring adds to one or two columns of
// the top band, and a slide is two sweeps along the surface. The drain moves
// every band's top by the flow at its height, read from a table of 34 rows
// that is rebuilt only when the hole moves a quarter of an LED or the Outlet
// knob turns; a point costs two table reads, three multiplies and an upwind
// difference, and where the flow shears the top is then spread to its
// neighbours. Drawing walks each column from the floor up with a pointer
// into its bands, so an LED inside a band costs a grain read and three
// multiplies, and only the LED a band's top passes through mixes two. A
// band top that climbs more than four LEDs a column is read a quarter LED
// to either side, and only the LEDs between those two reads are lit twice.
// setup() builds a 1024-step sine, a 1024-step exp(-j/64) and the grain;
// the grain and the drain table come from PFMem. No libm call runs after
// setup(), and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Drawdown {
const char* NAME = "Drawdown";
const char* const KNOB_LABELS[4] = {"Repose", "Spouts", "Outlet", "Sway"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int MAXL = 40;              // bands kept
constexpr int32_t TOPQ = 127 * 256;   // the highest a band's top may stand, 1/256 LED
constexpr int ROWS = 34;              // drain table rows, 4 LEDs apart
constexpr int NC = 10;                // colours
constexpr int HUES = 9;               // rose round to violet
constexpr int CREAM = 9;              // off the wheel
constexpr int32_t RATE = 18432;       // sand poured a second, all spouts together, 1/256 LED^2
constexpr int32_t DMAX = 38400;       // the drain when fully open, 1/256 LED^2 a second
constexpr int32_t FALL = 30720;       // how fast a stream falls, 1/256 LED a second
constexpr int WARM = 1500;            // steps of 1/30 s run before the first frame

// the sand, brightest channel about 250
static const uint8_t PAL[NC * 3] = {
    250, 46,  118,  // rose
    255, 84,  56,   // coral
    255, 142, 24,   // tangerine
    250, 222, 50,   // lemon
    138, 232, 44,   // lime
    40,  226, 150,  // mint
    24,  196, 228,  // turquoise
    52,  96,  255,  // cobalt
    150, 66,  250,  // violet
    236, 226, 206,  // cream
};

// knobs, opening where the Lab opens them
float reposeK = 0.0f;
float spoutsK = 2.0f;
float outletK = 0.0f;
float swayK = 0.06f;

static int16_t SIN[1024];    // Q14, 1024 steps a turn
static uint16_t EXPN[1024];  // exp(-j/64) in Q15
static uint8_t NOISE[64];    // the streams' grain
static uint8_t* GRAIN = nullptr;  // from PFMem: W * H, 196..255
static int32_t* PT = nullptr;     // from PFMem: ROWS * W, the drain's share left of each column's right edge, Q16

static uint16_t T[MAXL * W];  // the top of band k at column i is T[k * W + i]
static uint8_t colr[MAXL];
static int32_t tmp[W];
static int32_t mixc[W];
static int32_t E0[MAXL];    // the band tops a quarter LED left of the column
static int32_t E1[MAXL];    // and a quarter LED right
static int32_t G[W];
static int n = 1;
static int32_t tabX = -1, tabB = -1;
static int32_t sx[4], tx[4], front[4], tail[4];
static uint32_t retarget[4], toggleT[4];
static uint8_t on[4];
static int color = 0, hue = 0, dir = 1, pending = -1;
static int32_t pfront = 0;
static uint32_t nextT = 0;
static int phase = 0;
static int32_t drain = 0;
static int sliding = 0;
static uint32_t clk = 0, w1 = 0, w2 = 0;
static int32_t flow = 0;
static uint32_t frame = 0;
static int32_t boost = 1;
static bool warm = false;
static bool ready = false;
static int32_t k1V = 0, nspV = 2, k3V = 0, k4V = 245;

static inline uint32_t rnd32() { return esp_random(); }
// 0..n-1, n up to 65536
static inline int32_t rndInt(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

static void newState() {
  memset(T, 0, sizeof(T));
  memset(colr, 0, sizeof(colr));
  n = 1;
  tabX = -1;
  tabB = -1;
  pending = -1;
  pfront = 0;
  phase = 0;
  drain = 0;
  sliding = 0;
  clk = 0;
  flow = 0;
  frame = 0;
  boost = 1;
  color = rndInt(HUES);
  hue = color;
  dir = 1;
  colr[0] = (uint8_t)color;
  for (int s = 0; s < 4; s++) {
    sx[s] = (8 + rndInt(48)) << 8;
    tx[s] = sx[s];
    retarget[s] = 0;
    on[s] = 1;
    toggleT[s] = (uint32_t)(6000 + rndInt(16000)) * 1000u;
    front[s] = 0;
    tail[s] = 0;
  }
  nextT = (uint32_t)(1200 + rndInt(3300)) * 1000u;
  w1 = rnd32();
  w2 = rnd32();
}

// the drain's flow at every height for the hole at xc (1/256 LED) and spread B (1/256 LED)
static void buildTable(int32_t xc, int32_t B) {
  for (int zb = 0; zb < ROWS; zb++) {
    const int32_t s2 = B * (zb * 4 + 2);  // the spread squared, 1/256 LED^2
    const int32_t inv = 33554432 / s2;
    const int32_t lim = s2 * 32;
    int32_t S = 0;
    for (int i = 0; i < W; i++) {
      const int32_t dx = (i * 256 + 128 - xc) >> 4;
      const int32_t dsq = dx * dx;
      const int32_t g = dsq >= lim ? 0 : (int32_t)EXPN[((uint32_t)dsq * (uint32_t)inv) >> 20];
      G[i] = g;
      S += g;
    }
    const uint32_t invS = 2147483648u / (uint32_t)S;
    int32_t cum = 0;
    for (int i = 0; i < W; i++) {
      cum += (int32_t)(((uint32_t)G[i] * invS) >> 15);
      PT[zb * W + i] = cum;
    }
  }
}

static int32_t surfaceDepth(int32_t x) {
  int i = x >> 8;
  if (i < 0) i = 0;
  if (i > W - 1) i = W - 1;
  return H * 256 - (int32_t)T[(n - 1) * W + i];
}

// the surface slides wherever it is steeper than m, moving (excess >> sh) a pair a sweep; the slide
// takes sand from whatever band lies at the crest and lays it down the slope as the top band
static int32_t relax(int32_t m, int sh) {
  const int top = (n - 1) * W;
  int32_t most = 0;
  for (int pass = 0; pass < 2; pass++) {
    for (int q = 0; q < W - 1; q++) {
      const int i = pass == 0 ? q : W - 2 - q;
      const int32_t a = T[top + i];
      const int32_t b = T[top + i + 1];
      const int32_t d = a - b;
      int from = -1;
      int32_t mv = 0;
      if (d > m) {
        mv = (d - m) >> sh;
        from = i;
      } else if (-d > m) {
        mv = (-d - m) >> sh;
        from = i + 1;
      }
      if (mv <= 0) continue;
      const int to = from == i ? i + 1 : i;
      const int32_t h = (int32_t)T[top + from] - mv;
      T[top + from] = (uint16_t)h;
      T[top + to] = (uint16_t)(T[top + to] + mv);
      for (int k = top - W; k >= 0; k -= W) {
        if ((int32_t)T[k + from] <= h) break;
        T[k + from] = (uint16_t)h;
      }
      if (mv > most) most = mv;
    }
  }
  return most;
}

// is any slope of the surface past m?
static bool steep(int32_t m) {
  const int top = (n - 1) * W;
  for (int i = 0; i < W - 1; i++) {
    const int32_t d = (int32_t)T[top + i] - (int32_t)T[top + i + 1];
    if (d > m || -d > m) return true;
  }
  return false;
}

// drop the band whose greatest thickness is least, its sand going to the band above
static void mergeThinnest() {
  int best = 0;
  int32_t bestThick = 1 << 30;
  for (int k = 0; k < n - 1; k++) {
    int32_t th = 0;
    for (int i = 0; i < W; i++) {
      const int32_t d = (int32_t)T[k * W + i] - (k > 0 ? (int32_t)T[(k - 1) * W + i] : 0);
      if (d > th) th = d;
    }
    if (th < bestThick) {
      bestThick = th;
      best = k;
    }
  }
  for (int k = best; k < n - 1; k++) {
    for (int i = 0; i < W; i++) T[k * W + i] = T[(k + 1) * W + i];
    colr[k] = colr[k + 1];
  }
  n--;
}

// bands with no sand left anywhere go
static void dropEmpty() {
  int k = 0;
  while (k < n - 1) {
    bool empty = true;
    for (int i = 0; i < W; i++) {
      if (T[k * W + i] != (k > 0 ? T[(k - 1) * W + i] : 0)) {
        empty = false;
        break;
      }
    }
    if (empty) {
      for (int j = k; j < n - 1; j++) {
        for (int i = 0; i < W; i++) T[j * W + i] = T[(j + 1) * W + i];
        colr[j] = colr[j + 1];
      }
      n--;
    } else {
      k++;
    }
  }
}

static void step(int32_t us) {
  clk += (uint32_t)us;
  const uint32_t t = clk;
  frame++;
  const int nsp = (int)nspV;
  const int32_t k1 = k1V;
  const int32_t md = k1 <= 0 ? 64 + (((k1 + 4096) * 166) >> 12) : 230 + ((k1 * 333) >> 12);
  const int32_t ms = md + (md >> 2) + 24;
  const int32_t fall = (FALL * (us >> 4)) / 62500;
  flow = (flow + fall) & 131071;  // the stream grain repeats every 512 LEDs

  // the spouts
  const int32_t lane = (W * 256) / nsp;
  const int32_t speed = 384 + ((k4V * 4608) >> 12);  // 1.5 to 19.5 LEDs a second
  const int32_t stepX = (speed * (us >> 4)) / 62500;
  const int32_t rate = (RATE / nsp) * boost;
  const int32_t amt = (rate * (us >> 4)) / 62500;
  for (int s = 0; s < 4; s++) {
    const bool live = s < nsp;
    if (live) {
      int32_t gap = tx[s] - sx[s];
      if (gap < 0) gap = -gap;
      if ((int32_t)(t - retarget[s]) >= 0 || gap < 64) {
        const int32_t lo = s * lane + 1024;
        const int32_t span = lane - 2048;
        tx[s] = lo + rndInt(span > 256 ? span : 256);
        const int32_t hold = 24000 - ((k4V * 21000) >> 12);
        retarget[s] = t + (uint32_t)(hold + rndInt(hold >> 1)) * 1000u;
      }
      const int32_t dx = tx[s] - sx[s];
      if (dx > stepX)
        sx[s] += stepX;
      else if (dx < -stepX)
        sx[s] -= stepX;
      else
        sx[s] = tx[s];
      if ((int32_t)(t - toggleT[s]) >= 0) {
        if (on[s]) {
          on[s] = 0;
          toggleT[s] = t + (uint32_t)(1500 + rndInt(3500)) * 1000u;
        } else {
          on[s] = 1;
          toggleT[s] = t + (uint32_t)(7000 + rndInt(17000)) * 1000u;
        }
      }
    }
    const bool pouring = live && on[s];
    if (pouring) {
      if (tail[s] > 0) {
        tail[s] = 0;
        front[s] = 0;
      }
      front[s] += fall;
      if (front[s] > H * 256) front[s] = H * 256;
      const int32_t depth = surfaceDepth(sx[s]);
      if (front[s] >= depth) {
        const int xi = sx[s] >> 8;
        const int32_t f = sx[s] & 255;
        const int top = (n - 1) * W;
        const int32_t a0 = (amt * (256 - f)) >> 8;
        int32_t v = (int32_t)T[top + xi] + a0;
        T[top + xi] = (uint16_t)(v > TOPQ ? TOPQ : v);
        if (xi + 1 < W) {
          v = (int32_t)T[top + xi + 1] + (amt - a0);
          T[top + xi + 1] = (uint16_t)(v > TOPQ ? TOPQ : v);
        }
      }
    } else if (front[s] > 0) {
      tail[s] += fall;
      if (tail[s] >= front[s] || tail[s] >= surfaceDepth(sx[s])) {
        front[s] = 0;
        tail[s] = 0;
      }
    }
  }

  // the sand slides in fits: it steepens until the static slope is passed, then runs down to the moving one
  if (sliding) {
    if (relax(md, 1) <= 2) sliding = 0;
  } else if (steep(ms)) {
    sliding = 1;
  }

  // a new colour starts at the spouts and falls; the band begins where it lands
  if (pending < 0 && (int32_t)(t - nextT) >= 0) {
    // the colour walks round the wheel a step or two at a time, so the beds run in gradients,
    // and now and then a cream bed falls in as a marker
    const int r = rndInt(16);
    int c;
    if (r < 2 && color != CREAM) {
      c = CREAM;
    } else {
      if (r < 6) dir = -dir;
      hue = (hue + dir * (1 + (r & 1)) + HUES) % HUES;
      c = hue;
    }
    pending = c;
    pfront = 0;
  }
  if (pending >= 0) {
    pfront += fall;
    int32_t deep = 0;
    for (int s = 0; s < nsp; s++) {
      const int32_t d = surfaceDepth(sx[s]);
      if (d > deep) deep = d;
    }
    if (pfront >= deep) {
      if (n == MAXL) mergeThinnest();
      const int top = (n - 1) * W;
      for (int i = 0; i < W; i++) T[top + W + i] = T[top + i];
      colr[n] = (uint8_t)pending;
      n++;
      color = pending;
      pending = -1;
      nextT = t + (uint32_t)((1200 + rndInt(3300)) * 1000) / (uint32_t)boost;  // as thick while the bed is laid fast
    }
  }

  // the drain opens when the sand stands high and shuts when it is low
  {
    const int top = (n - 1) * W;
    int32_t sum = 0;
    for (int i = 0; i < W; i++) sum += T[top + i];
    const int32_t level = sum >> 6;
    if (phase == 0 && level > 100 * 256)
      phase = 1;
    else if (phase == 1 && level < 54 * 256)
      phase = 0;
  }
  const int32_t ramp = (4096 * (us >> 4)) / 187500;  // three seconds end to end
  drain += phase ? ramp : -ramp;
  if (drain < 0) drain = 0;
  if (drain > 4096) drain = 4096;

  // the hole wanders along the floor on two slow clocks
  w1 += (uint32_t)us * 25u;  // 172 s
  w2 += (uint32_t)us * 70u;  // 61 s
  const int32_t xh = 32 * 256 + (((int32_t)SIN[w1 >> 22] * 3584) >> 14) + (((int32_t)SIN[w2 >> 22] * 1280) >> 14);
  const int32_t xq = xh >> 6;
  const int32_t k3 = k3V;
  const int32_t B = k3 <= 0 ? 77 + (((k3 + 4096) * 230) >> 12) : 307 + ((k3 * 1229) >> 12);
  // a wider outlet lets the sand out faster (Beverloo), from 0.7 to 1.6 of the full drain
  const int32_t out = k3 <= 0 ? 2867 + (((k3 + 4096) * 1229) >> 12) : 4096 + ((k3 * 2458) >> 12);
  const int32_t qf = (((((DMAX * drain) >> 12) * out) >> 12) * (us >> 4)) / 62500;
  if (qf > 0 && PT) {
    if (xq != tabX || B != tabB) {
      buildTable(xq << 6, B);
      tabX = xq;
      tabB = B;
    }
    for (int k = 0; k < n; k++) {
      const int row = k * W;
      for (int i = 0; i < W; i++) tmp[i] = T[row + i];
      for (int i = 0; i < W; i++) {
        const int32_t z = tmp[i];
        if (z == 0) {
          mixc[i] = 0;
          continue;
        }
        int32_t zb = z >> 10;
        int32_t f = z & 1023;
        if (zb > ROWS - 2) {
          zb = ROWS - 2;
          f = 1023;
        }
        const int r0 = zb * W + i;
        const int r1 = r0 + W;
        const int32_t P0 = PT[r0];
        const int32_t P1 = PT[r1];
        const int32_t q0 = i > 0 ? P0 - PT[r0 - 1] : P0;
        const int32_t q1 = i > 0 ? P1 - PT[r1 - 1] : P1;
        const int32_t p = q0 + (((q1 - q0) * f) >> 10);
        const int32_t wd = (qf * p) >> 16;
        const int32_t u = (qf * (P1 - P0)) >> 18;
        int32_t sl = 0;
        if (u > 0)
          sl = i > 0 ? z - tmp[i - 1] : 0;
        else if (u < 0)
          sl = i < W - 1 ? tmp[i + 1] - z : 0;
        int32_t nz = z - wd - ((u * sl) >> 8);
        if (nz < 0) nz = 0;
        if (nz > TOPQ) nz = TOPQ;
        T[row + i] = (uint16_t)nz;
        const int32_t au = u < 0 ? -u : u;
        mixc[i] = au > 32 ? 64 : au * 2;
      }
      // where the sand shears past itself it mixes, so the band's top spreads sideways by the shear
      for (int i = 0; i < W; i++) tmp[i] = T[row + i];
      for (int i = 0; i < W; i++) {
        const int32_t c = mixc[i];
        if (c == 0) continue;
        const int32_t a = i > 0 ? tmp[i - 1] : tmp[i];
        const int32_t b = i < W - 1 ? tmp[i + 1] : tmp[i];
        int32_t nz = tmp[i] + ((c * (a + b - 2 * tmp[i])) >> 8);
        if (nz < 0) nz = 0;
        if (nz > TOPQ) nz = TOPQ;
        T[row + i] = (uint16_t)nz;
      }
    }
    for (int k = 1; k < n; k++) {
      const int a = (k - 1) * W;
      const int b = k * W;
      for (int i = 0; i < W; i++)
        if (T[b + i] < T[a + i]) T[b + i] = T[a + i];
    }
  }
  if ((frame & 15) == 0) dropEmpty();
}

void setup() {
  if (!GRAIN) GRAIN = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!PT) PT = (int32_t*)PFMem::alloc((size_t)ROWS * W * sizeof(int32_t));
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;  // pi/2 in Q24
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
    uint64_t v = 1ull << 24;
    for (int j = 0; j < 1024; j++) {
      EXPN[j] = (uint16_t)(v >> 9);
      v = (v * 64520ull) / 65536ull;  // times exp(-1/64)
    }
  }
  if (GRAIN) {
    for (uint32_t i = 0; i < (uint32_t)(W * H); i++) {
      uint32_t h = (i + 1u) * 0x9e3779b1u;
      h = (h ^ (h >> 15)) * 0x85ebca6bu;
      h = h ^ (h >> 13);
      GRAIN[i] = (uint8_t)(196 + ((((h >> 8) & 255u) * 60u) >> 8));
    }
  }
  for (uint32_t i = 0; i < 64; i++) {
    uint32_t h = (i + 77u) * 0x2c1b3c6du;
    h = (h ^ (h >> 12)) * 0x297a2d39u;
    NOISE[i] = (uint8_t)((h >> 24) & 255u);
  }
  reposeK = 0.0f;
  spoutsK = 2.0f;
  outletK = 0.0f;
  swayK = 0.06f;
  warm = false;
  newState();
  ready = GRAIN && PT;
}

static void readKnobs() {
  int32_t k1 = PFMath::ifloor(reposeK * 4096.0f);
  int32_t k2 = PFMath::ifloor(spoutsK * 4096.0f);
  int32_t k3 = PFMath::ifloor(outletK * 4096.0f);
  int32_t k4 = PFMath::ifloor(swayK * 4096.0f);
  k1V = k1 < -4096 ? -4096 : k1 > 4096 ? 4096 : k1;
  k2 = k2 < 4096 ? 4096 : k2 > 16384 ? 16384 : k2;
  nspV = (k2 + 2048) >> 12;
  k3V = k3 < -4096 ? -4096 : k3 > 4096 ? 4096 : k3;
  k4V = k4 < 0 ? 0 : k4 > 4096 ? 4096 : k4;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reposeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &spoutsK, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &outletK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &swayK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 50000) us = 50000;
  if (!warm) {
    warm = true;
    boost = 4;
    for (int k = 0; k < WARM; k++) {
      if (boost > 1) {
        int32_t sum = 0;
        for (int i = 0; i < W; i++) sum += T[(n - 1) * W + i];
        if ((sum >> 6) >= 84 * 256) boost = 1;
      }
      step(33333);
    }
    boost = 1;
  }
  step(us);
}

// one half of an LED: the bands that cover it, by how much of it each covers, shaded by depth
static int32_t hr = 0, hg = 0, hb = 0;
static void lightHalf(const int32_t* E, int k, int x, int32_t lo, int32_t S) {
  const int32_t hi = lo + 256;
  int32_t depth = (S - lo) >> 8;
  if (depth > 112) depth = 112;
  const int32_t shade = 256 - ((depth * 80) >> 7);
  int32_t r = 0, g = 0, b = 0;
  int32_t a = lo;
  int j = k;
  while (a < hi && j < n) {
    const int32_t tj = E[j];
    const int32_t e = tj < hi ? tj : hi;
    const int32_t w = e - a;
    if (w > 0) {
      const int32_t bottom = j > 0 ? E[j - 1] : 0;
      const int32_t gr = GRAIN[x + ((((lo - bottom) >> 8) + 37 * j) & 127) * W];
      const int c = colr[j] * 3;
      r += (((PAL[c] * gr) >> 8) * w) >> 8;
      g += (((PAL[c + 1] * gr) >> 8) * w) >> 8;
      b += (((PAL[c + 2] * gr) >> 8) * w) >> 8;
    }
    a = e;
    j++;
  }
  hr = (r * shade) >> 8;
  hg = (g * shade) >> 8;
  hb = (b * shade) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !warm) {
    PFCanvas::present();
    return;
  }
  // a band top that climbs more than four LEDs a column is read a quarter LED to either side,
  // leaned toward the neighbour, so a thin band on a steep wall reads as a line and not as a run
  // of dashes; the gentler tops stay where they are and the LEDs among them are read once
  for (int x = 0; x < W; x++) {
    const int xl = x > 0 ? x - 1 : x;
    const int xr = x < W - 1 ? x + 1 : x;
    int steepCol = 0;
    for (int j = 0; j < n; j++) {
      const int32_t d = (int32_t)T[j * W + xr] - (int32_t)T[j * W + xl];
      if (d > 2048 || d < -2048) {
        steepCol = 1;
        break;
      }
    }
    int row = H - 1;
    if (!steepCol) {
      for (int j = 0; j < n; j++) E0[j] = T[j * W + x];
      const int32_t S = E0[n - 1];
      int k = 0;
      for (; row >= 0; row--) {
        const int32_t lo = (int32_t)(H - 1 - row) << 8;
        if (lo >= S) break;
        while (E0[k] <= lo) k++;
        if (E0[k] >= lo + 256) {
          int32_t depth = (S - lo) >> 8;
          if (depth > 112) depth = 112;
          const int32_t shade = 256 - ((depth * 80) >> 7);
          const int32_t bottom = k > 0 ? E0[k - 1] : 0;
          const int32_t gr = (GRAIN[x + ((((lo - bottom) >> 8) + 37 * k) & 127) * W] * shade) >> 8;
          const int c = colr[k] * 3;
          PFCanvas::setPixel(x, row, (uint8_t)((PAL[c] * gr) >> 8), (uint8_t)((PAL[c + 1] * gr) >> 8), (uint8_t)((PAL[c + 2] * gr) >> 8));
        } else {
          lightHalf(E0, k, x, lo, S);
          PFCanvas::setPixel(x, row, (uint8_t)hr, (uint8_t)hg, (uint8_t)hb);
        }
      }
    } else {
      for (int j = 0; j < n; j++) {
        const int32_t tc = T[j * W + x];
        const int32_t tl = T[j * W + xl];
        const int32_t tr = T[j * W + xr];
        int32_t e0 = tc;
        int32_t e1 = tc;
        if (tr - tl > 2048 || tl - tr > 2048) {
          e0 = (3 * tc + tl) >> 2;
          e1 = (3 * tc + tr) >> 2;
        }
        if (j > 0) {
          if (e0 < E0[j - 1]) e0 = E0[j - 1];
          if (e1 < E1[j - 1]) e1 = E1[j - 1];
        }
        E0[j] = e0;
        E1[j] = e1;
      }
      const int32_t S0 = E0[n - 1];
      const int32_t S1 = E1[n - 1];
      const int32_t Sm = S0 > S1 ? S0 : S1;
      int k0 = 0, k1 = 0;
      for (; row >= 0; row--) {
        const int32_t lo = (int32_t)(H - 1 - row) << 8;
        if (lo >= Sm) break;
        const int32_t hi = lo + 256;
        if (lo < S0)
          while (E0[k0] <= lo) k0++;
        if (lo < S1)
          while (E1[k1] <= lo) k1++;
        int32_t r = 0, g = 0, b = 0;
        if (k0 == k1 && lo < S0 && lo < S1 && E0[k0] >= hi && E1[k0] >= hi) {
          // wholly inside one band
          const int k = k0;
          int32_t depth = (((S0 + S1) >> 1) - lo) >> 8;
          if (depth > 112) depth = 112;
          const int32_t shade = 256 - ((depth * 80) >> 7);
          const int32_t bottom = k > 0 ? (E0[k - 1] + E1[k - 1]) >> 1 : 0;
          const int32_t gr = (GRAIN[x + ((((lo - bottom) >> 8) + 37 * k) & 127) * W] * shade) >> 8;
          const int c = colr[k] * 3;
          r = (PAL[c] * gr) >> 8;
          g = (PAL[c + 1] * gr) >> 8;
          b = (PAL[c + 2] * gr) >> 8;
        } else if (k0 == k1 && lo < S0 && E0[k0] == E1[k0]) {
          lightHalf(E0, k0, x, lo, S0);
          r = hr;
          g = hg;
          b = hb;
        } else {
          if (lo < S0) {
            lightHalf(E0, k0, x, lo, S0);
            r = hr;
            g = hg;
            b = hb;
          }
          if (lo < S1) {
            lightHalf(E1, k1, x, lo, S1);
            r += hr;
            g += hg;
            b += hb;
          }
          r >>= 1;
          g >>= 1;
          b >>= 1;
        }
        PFCanvas::setPixel(x, row, (uint8_t)r, (uint8_t)g, (uint8_t)b);
      }
    }
    for (; row >= 0; row--) PFCanvas::setPixel(x, row, 0, 0, 0);
  }
  // the streams, two LEDs wide, the new colour falling down them ahead of the old
  for (int s = 0; s < 4; s++) {
    if (front[s] <= 0) continue;
    const int32_t depth = surfaceDepth(sx[s]);
    const int32_t y0 = tail[s];
    int32_t y1 = front[s];
    if (y1 > depth) y1 = depth;
    if (y1 <= y0) continue;
    const int r0 = y0 >> 8;
    const int r1 = (y1 + 255) >> 8;
    const int32_t xa = sx[s] - 256;
    const int32_t xb = sx[s] + 256;
    for (int cx = xa >> 8; cx <= (xb - 1) >> 8; cx++) {
      if (cx < 0 || cx >= W) continue;
      const int32_t ca = cx * 256 > xa ? cx * 256 : xa;
      const int32_t cb = cx * 256 + 256 < xb ? cx * 256 + 256 : xb;
      const int32_t cov = cb - ca;
      if (cov <= 0) continue;
      for (int ry = r0; ry < r1 && ry < H; ry++) {
        const int32_t p = ry * 256 - flow + s * 4096;
        const int ni = (p >> 11) & 63;
        const int32_t nf = (p >> 3) & 255;
        const int32_t nv = NOISE[ni] + ((((int32_t)NOISE[(ni + 1) & 63] - (int32_t)NOISE[ni]) * nf) >> 8);
        const int32_t v = 150 + ((nv * 105) >> 8);
        const int c = (pending >= 0 && ry * 256 < pfront ? pending : color) * 3;
        const int32_t a = (v * cov) >> 8;
        PFCanvas::setPixel(cx, ry, (uint8_t)((PAL[c] * a) >> 8), (uint8_t)((PAL[c + 1] * a) >> 8), (uint8_t)((PAL[c + 2] * a) >> 8));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Drawdown
