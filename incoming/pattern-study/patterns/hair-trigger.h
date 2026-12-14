// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hair Trigger
// Author:  patternflow-lab
// Lineage: the mousetrap and ping-pong ball demonstration of a nuclear chain reaction, a branching process (Galton and Watson, 1874) that dies out below one new firing per firing and runs away above it; original code, pattern round 486.
// Twin:    incoming/pattern-study/patterns/hair-trigger.js (the JavaScript is the source of truth)
//
// The device's copy of Hair Trigger, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves at most 256 balls, walks 72 traps and counts
// the loaded ones for the hair trigger; a ball that lands looks through the
// traps for one it hits, a trap that hops checks its new place against the
// others, and a trap being loaded looks through the balls for the nearest
// fallen one, each only when it happens. A frame copies the floor, lays 72 cups
// of 9 by 9 LEDs, then for each lit ball adds a pool of light at most 15 LEDs
// across, and draws each ball, its shadow first when it is in the air, at most
// 13 by 13 LEDs. setup() builds the sine table and allocates the floor and the
// frame, 48 KB, once. No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace HairTrigger {
const char* NAME = "Hair Trigger";
const char* const KNOB_LABELS[4] = {"Load", "Bounces", "Throw", "Rearm"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;   // microseconds a step, 60 a second
constexpr int32_t PREMAX = 900;   // steps run at most before the first frame
constexpr int32_t PREFIRED = 10;  // and the traps the first run has set off by then
constexpr int32_t PREQUIET = 30;  // steps of quiet before another goes off while it warms up
constexpr int32_t NT = 72;        // traps: 13 rows of 6 and 5 alternately
constexpr int32_t NB = 256;       // balls at most
constexpr int32_t G = 24;         // gravity, 256ths of an LED a step a step
constexpr int32_t ZR = 384;       // a resting ball's centre height, its radius
constexpr int32_t ZDROP = 4608;   // a new ball starts 18 LEDs up
constexpr int32_t TRIP = 3;       // steps from a hit to the snap
constexpr int32_t SNAPN = 4;      // steps the rim flashes as it snaps
constexpr int32_t RECOCK = 12;    // steps the hand takes to set it again
constexpr int32_t DROPGAP = 8;    // steps between the balls it tosses on
constexpr int32_t RHIT = 1152;    // a landing this near a loaded trap's middle trips it
constexpr int32_t RPAD = 56;      // a trap's cup, 3.5 LEDs in 16ths
constexpr int32_t HOP = 512;      // a trap that snaps hops up to 2 LEDs aside
constexpr int32_t MIND = 2048;    // and never lands nearer than 8 LEDs to another
constexpr int32_t EDGE = 1152;    // nor nearer than 4.5 LEDs to the panel's edge
constexpr int32_t NPAL = 6;

float loadK = 0.0f, bouncesK = 2.0f, throwK = 0.0f, rearmK = 0.06f;  // where the Lab opens them

static const int32_t RATES[9] = {104, 76, 54, 38, 27, 19, 13, 9, 7};
static const int32_t BOUNCES[5] = {0, 1, 2, 4, 7};
static const int32_t KEEPV[5] = {192, 192, 192, 212, 228};
static const int32_t KEEPH[5] = {224, 224, 224, 232, 240};
static const int32_t PAL[NPAL][3] = {
    {255, 226, 176}, {255, 70, 120}, {50, 210, 255}, {255, 150, 24}, {130, 255, 70}, {170, 96, 255},
};
static const int32_t PLASTIC[3] = {100, 98, 93};

static int16_t SIN[4096];
static uint8_t* BG = nullptr;  // the floor under the lamp
static uint8_t* FB = nullptr;  // this frame

// traps
static int32_t tx[NT], ty[NT], ang[NT];
static int8_t ts[NT];  // 0 loaded, 1 tripped, 2 snapping, 3 spent, 4 recocking, 5 loading
static int32_t tm[NT], tg[NT];
static int8_t got[NT], sent[NT];
static int8_t tc[NT * 3];
static int32_t jx[NT], jy[NT];  // its hop a step while it snaps
// balls
static int8_t bs[NB];  // -1 none, 0 flying, 1 on the floor, 2 on its way to a trap
static int32_t bx[NB], by[NB], bz[NB], vx[NB], vy[NB], vz[NB];
static int32_t left_[NB];  // bounces left; for a ball on its way, the steps left, or -1 when it falls
static int8_t bc[NB];
static int32_t bg[NB];  // glow, 4096ths
static int8_t own[NB], slot[NB];

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t hx = 0, hy = 0, hand = 0, quiet = 0, pre = 0, fired = 0;

static bool ready() { return BG && FB; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n;
  int32_t y = (x + 1) / 2;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2;
  }
  return x;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(loadK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(bouncesK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(throwK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(rearmK * 4096.0f)));
}

static inline int32_t loadOf() { return imin(3, 1 + (((k1V + 4096) * 3) >> 13)); }
static inline int32_t bouncesOf() { return BOUNCES[(k2V + 1024) >> 11]; }
static inline int32_t reachOf() { return k3V < 0 ? 5120 - ((-k3V * 2816) >> 12) : 5120 + ((k3V * 6144) >> 12); }
static inline int32_t flightOf() { return k3V < 0 ? 28 - ((-k3V * 14) >> 12) : 28 + ((k3V * 22) >> 12); }
static int32_t rearmOf() {
  const int32_t u = k4V + 4096;
  const int32_t j = u >> 10;
  if (j >= 8) return RATES[8];
  return RATES[j] + ((RATES[j + 1] - RATES[j]) * (u & 1023)) / 1024;
}

static inline int32_t slotA(int32_t k, int32_t n, int32_t j) {
  if (n == 2) return (ang[k] + j * 2048) & 4095;
  return (ang[k] + j * 1365) & 4095;
}
static inline int32_t slotX(int32_t k, int32_t n, int32_t j) {
  if (n == 1) return tx[k];
  const int32_t r = n == 2 ? 410 : 474;
  return tx[k] + ((r * SIN[(slotA(k, n, j) + 1024) & 4095]) >> 14);
}
static inline int32_t slotY(int32_t k, int32_t n, int32_t j) {
  if (n == 1) return ty[k];
  const int32_t r = n == 2 ? 410 : 474;
  return ty[k] + ((r * SIN[slotA(k, n, j)]) >> 14);
}

static int32_t freeBall() {
  for (int32_t i = 0; i < NB; i++)
    if (bs[i] < 0) return i;
  return -1;
}

static bool crowded(int32_t k, int32_t x, int32_t y) {
  if (x < EDGE || x > W * 256 - EDGE || y < EDGE || y > H * 256 - EDGE) return true;
  const int32_t md = (MIND >> 4) * (MIND >> 4);
  for (int32_t j = 0; j < NT; j++) {
    if (j == k) continue;
    const int32_t dx = (x - tx[j]) >> 4;
    const int32_t dy = (y - ty[j]) >> 4;
    if (dx * dx + dy * dy < md) return true;
  }
  return false;
}

// a trap goes off: its rim flashes, its balls fly and it hops aside
static void fire(int32_t k) {
  const int32_t n = loadOf();
  const int32_t reach = reachOf();
  const int32_t T0 = flightOf();
  for (int32_t j = 0; j < n; j++) {
    const int32_t i = freeBall();
    if (i < 0) break;
    bs[i] = 0;
    bx[i] = slotX(k, n, j);
    by[i] = slotY(k, n, j);
    bz[i] = ZR;
    const int32_t a = rndInt(4096);
    const int32_t d = (reach * (64 + rndInt(192))) >> 8;
    const int32_t T = T0 + rndInt(1 + (T0 >> 2));
    const int32_t vh = d / T;
    vx[i] = (vh * SIN[(a + 1024) & 4095]) >> 14;
    vy[i] = (vh * SIN[a]) >> 14;
    vz[i] = (G * T) >> 1;
    left_[i] = bouncesOf();
    bc[i] = tc[k * 3 + j];
    bg[i] = 4096;
  }
  int32_t ox = rndInt(2 * HOP + 1) - HOP;
  int32_t oy = rndInt(2 * HOP + 1) - HOP;
  if (crowded(k, tx[k] + ox, ty[k] + oy)) {
    ox = 0;
    oy = 0;
  }
  jx[k] = ox / SNAPN;
  jy[k] = oy / SNAPN;
  ts[k] = 2;
  tm[k] = SNAPN;
  tg[k] = 0;
  fired++;
}

static int32_t trapAt(int32_t x, int32_t y) {
  const int32_t rh = (RHIT >> 4) * (RHIT >> 4);
  for (int32_t k = 0; k < NT; k++) {
    if (ts[k] != 0) continue;
    const int32_t dx = (x - tx[k]) >> 4;
    const int32_t dy = (y - ty[k]) >> 4;
    if (dx * dx + dy * dy < rh) return k;
  }
  return -1;
}

static void arrive(int32_t i) {
  const int32_t k = own[i];
  if (ts[k] == 5) {
    tc[k * 3 + slot[i]] = bc[i];
    got[k]++;
    tg[k] = 176;
  }
  bs[i] = -1;
}

static int32_t stepBalls() {
  const int32_t kv = KEEPV[(k2V + 1024) >> 11];
  const int32_t kh = KEEPH[(k2V + 1024) >> 11];
  int32_t flying = 0;
  for (int32_t i = 0; i < NB; i++) {
    const int32_t s = bs[i];
    if (s < 0) continue;
    if (s == 0) {
      flying++;
      bx[i] += vx[i];
      by[i] += vy[i];
      vz[i] -= G;
      bz[i] += vz[i];
      if (bz[i] <= ZR) {
        bz[i] = ZR;
        const int32_t k = trapAt(bx[i], by[i]);
        if (k >= 0) {
          ts[k] = 1;
          tm[k] = TRIP;
          bs[i] = 1;
          vx[i] = vx[i] >> 3;
          vy[i] = vy[i] >> 3;
          vz[i] = 0;
        } else if (left_[i] > 0) {
          left_[i]--;
          vz[i] = (-vz[i] * kv) >> 8;
          vx[i] = (vx[i] * kh) >> 8;
          vy[i] = (vy[i] * kh) >> 8;
        } else {
          bs[i] = 1;
          vz[i] = 0;
        }
      }
      if (bx[i] < -768 || bx[i] > W * 256 + 768 || by[i] < -768 || by[i] > H * 256 + 768) bs[i] = -1;
    } else if (s == 1) {
      bx[i] += vx[i];
      by[i] += vy[i];
      vx[i] = (vx[i] * 216) >> 8;
      vy[i] = (vy[i] * 216) >> 8;
      if (bg[i] > 0) {
        bg[i] -= (bg[i] >> 4) + 8;
        if (bg[i] < 0) bg[i] = 0;
      }
    } else {
      vz[i] -= G;
      bz[i] += vz[i];
      if (left_[i] >= 0) {
        bx[i] += vx[i];
        by[i] += vy[i];
        if (--left_[i] <= 0) arrive(i);
      } else if (bz[i] <= ZR) {
        arrive(i);
      }
    }
  }
  return flying;
}

static bool send(int32_t k, int32_t n, int32_t j) {
  const int32_t sx = slotX(k, n, j);
  const int32_t sy = slotY(k, n, j);
  int32_t best = -1;
  int32_t bd = 0x7fffffff;
  for (int32_t i = 0; i < NB; i++) {
    if (bs[i] != 1) continue;
    const int32_t dx = (bx[i] - sx) >> 4;
    const int32_t dy = (by[i] - sy) >> 4;
    const int32_t d = dx * dx + dy * dy;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  int32_t i = best;
  if (i >= 0) {
    const int32_t T = imin(60, 16 + (isqrt(bd) >> 5));
    vx[i] = (sx - bx[i]) / T;
    vy[i] = (sy - by[i]) / T;
    vz[i] = (G * (T + 1)) >> 1;
    left_[i] = T;
  } else {
    i = freeBall();
    if (i < 0) return false;
    bx[i] = sx;
    by[i] = sy;
    bz[i] = ZDROP;
    vx[i] = 0;
    vy[i] = 0;
    vz[i] = 0;
    left_[i] = -1;
    bc[i] = (int8_t)rndInt(NPAL);
  }
  bs[i] = 2;
  bg[i] = 2560;
  own[i] = (int8_t)k;
  slot[i] = (int8_t)j;
  if (left_[i] > 0) {
    bx[i] = sx - vx[i] * left_[i];
    by[i] = sy - vy[i] * left_[i];
  }
  return true;
}

static int32_t stepTraps() {
  const int32_t n = loadOf();
  int32_t busy = 0;
  for (int32_t k = 0; k < NT; k++) {
    switch (ts[k]) {
      case 0:
        if (tg[k] > 0) tg[k] -= (tg[k] >> 5) + 1;
        if (tg[k] < 0) tg[k] = 0;
        break;
      case 1:
        busy++;
        if (--tm[k] <= 0) fire(k);
        break;
      case 2:
        busy++;
        tx[k] += jx[k];
        ty[k] += jy[k];
        if (--tm[k] <= 0) ts[k] = 3;
        break;
      case 4:
        if (--tm[k] <= 0) {
          ts[k] = 5;
          got[k] = 0;
          sent[k] = 0;
          tm[k] = 0;
        }
        break;
      case 5:
        if (got[k] >= n) {
          ts[k] = 0;
        } else if (sent[k] < n && --tm[k] <= 0) {
          if (send(k, n, sent[k])) sent[k]++;
          tm[k] = DROPGAP;
        }
        if (tg[k] > 0) tg[k] -= (tg[k] >> 5) + 1;
        if (tg[k] < 0) tg[k] = 0;
        break;
      default:
        break;
    }
  }
  return busy;
}

static void stepHand() {
  if (++hand < rearmOf()) return;
  int32_t best = -1;
  int32_t bd = 0x7fffffff;
  for (int32_t k = 0; k < NT; k++) {
    if (ts[k] != 3) continue;
    const int32_t dx = (tx[k] - hx) >> 4;
    const int32_t dy = (ty[k] - hy) >> 4;
    const int32_t d = dx * dx + dy * dy + rndInt(40000);
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  if (best < 0) return;
  hand = 0;
  hx = tx[best];
  hy = ty[best];
  ts[best] = 4;
  tm[best] = RECOCK;
  ang[best] = rndInt(4096);
}

static void step() {
  const int32_t flying = stepBalls();
  const int32_t busy = stepTraps();
  stepHand();
  int32_t c = 0;
  for (int32_t k = 0; k < NT; k++)
    if (ts[k] == 0) c++;
  if (pre) {
    if (flying + busy > 0) {
      quiet = 0;
      return;
    }
    if (++quiet < PREQUIET) return;
    quiet = 0;
  } else if (rndInt(65536) >= c * (405 / (rearmOf() + 27))) {
    return;
  }
  if (c == 0) return;
  int32_t pick = rndInt(c);
  for (int32_t k = 0; k < NT; k++) {
    if (ts[k] != 0) continue;
    if (pick-- == 0) {
      ts[k] = 1;
      tm[k] = 1;
      break;
    }
  }
}

static void begin() {
  seed = rnd32() | 1;
  int32_t k = 0;
  for (int32_t r = 0; r < 13; r++) {
    const int32_t odd = r & 1;
    const int32_t cols = odd ? 5 : 6;
    for (int32_t c = 0; c < cols; c++) {
      const int32_t px = (odd ? 12 : 7) + c * 10 + rndInt(3) - 1;
      const int32_t py = 6 + ((r * 154) >> 4) + rndInt(3) - 1;
      tx[k] = (px << 8) + 128;
      ty[k] = (py << 8) + 128;
      ang[k] = rndInt(4096);
      ts[k] = 0;
      tm[k] = 0;
      tg[k] = 0;
      got[k] = 0;
      sent[k] = 0;
      jx[k] = 0;
      jy[k] = 0;
      for (int32_t j = 0; j < 3; j++) tc[k * 3 + j] = (int8_t)rndInt(NPAL);
      k++;
    }
  }
  for (int32_t i = 0; i < NB; i++) bs[i] = -1;
  hx = 32 << 8;
  hy = 64 << 8;
  hand = 0;
  quiet = 0;
  fired = 0;
  int32_t best = 0;
  int32_t bd = 0x7fffffff;
  for (int32_t k = 0; k < NT; k++) {
    const int32_t dx = (tx[k] >> 8) - 32;
    const int32_t dy = (ty[k] >> 8) - 44;
    if (dx * dx + dy * dy < bd) {
      bd = dx * dx + dy * dy;
      best = k;
    }
  }
  ts[best] = 1;
  tm[best] = 1;
  pre = 1;
  for (int32_t s = 0; s < PREMAX && fired < PREFIRED; s++) step();
  pre = 0;
  quiet = 0;
}

// -------- drawing --------

static void makeFloor() {
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = x - 14;
      const int32_t dy = y - 30;
      int32_t g = 256 - ((dx * dx + dy * dy) * 256) / 11000;
      if (g < 0) g = 0;
      const int32_t k = (y * W + x) * 3;
      BG[k] = (uint8_t)(9 + ((g * 12) >> 8));
      BG[k + 1] = (uint8_t)(9 + ((g * 11) >> 8));
      BG[k + 2] = (uint8_t)(12 + ((g * 12) >> 8));
    }
  }
}

static void cup(int32_t k) {
  const int32_t s = ts[k];
  const int32_t cx = tx[k] >> 8;
  const int32_t cy = ty[k] >> 8;
  const int32_t rr = RPAD * RPAD;
  const int32_t inv = (8 << 16) / RPAD;
  const int32_t snap = s == 2 ? (tm[k] * 256) / SNAPN : 0;
  const int32_t tyk = ty[k], txk = tx[k];
  for (int32_t py = cy - 4; py <= cy + 4; py++) {
    if (py < 0 || py >= H) continue;
    const int32_t dy = ((py << 8) + 128 - tyk) >> 4;
    for (int32_t px = cx - 4; px <= cx + 4; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t dx = ((px << 8) + 128 - txk) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      int32_t a = (((rr - d2) * inv) >> 16) + 128;
      if (a <= 0) continue;
      if (a > 256) a = 256;
      const bool rim = d2 * 100 > rr * 49;
      int32_t r = rim ? 30 : 40;
      int32_t g = rim ? 23 : 30;
      int32_t b = rim ? 18 : 22;
      if (rim && snap > 0) {
        r += ((255 - r) * snap) >> 8;
        g += ((246 - g) * snap) >> 8;
        b += ((220 - b) * snap) >> 8;
      }
      uint8_t* p = FB + (py * W + px) * 3;
      p[0] = (uint8_t)(p[0] + (((r - p[0]) * a) >> 8));
      p[1] = (uint8_t)(p[1] + (((g - p[1]) * a) >> 8));
      p[2] = (uint8_t)(p[2] + (((b - p[2]) * a) >> 8));
    }
  }
}

static void pool(int32_t x, int32_t y, int32_t rq, int32_t cr, int32_t cg, int32_t cb, int32_t str) {
  const int32_t r = rq >> 8;
  const int32_t cx = x >> 8;
  const int32_t cy = y >> 8;
  const int32_t r2 = (rq >> 4) * (rq >> 4);
  const int32_t inv = (1 << 24) / r2;
  for (int32_t py = cy - r; py <= cy + r; py++) {
    if (py < 0 || py >= H) continue;
    const int32_t dy = ((py << 8) + 128 - y) >> 4;
    for (int32_t px = cx - r; px <= cx + r; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t dx = ((px << 8) + 128 - x) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      int32_t u = 256 - ((d2 * inv) >> 16);
      u = (u * u) >> 8;
      const int32_t w = (u * str) >> 8;
      uint8_t* p = FB + (py * W + px) * 3;
      int32_t v = p[0] + ((cr * w) >> 8);
      p[0] = (uint8_t)(v > 255 ? 255 : v);
      v = p[1] + ((cg * w) >> 8);
      p[1] = (uint8_t)(v > 255 ? 255 : v);
      v = p[2] + ((cb * w) >> 8);
      p[2] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

static void shadow(int32_t x, int32_t y, int32_t z) {
  const int32_t h = z - ZR;
  if (h < 128) return;
  const int32_t sx = x + ((h * 77) >> 8);
  const int32_t sy = y + ((h * 102) >> 8);
  const int32_t rq = ZR + (h >> 4);
  const int32_t a = (150 * 2048) / (2048 + h);
  const int32_t r = (rq >> 8) + 1;
  const int32_t cx = sx >> 8;
  const int32_t cy = sy >> 8;
  const int32_t r16 = rq >> 4;
  const int32_t inv = (8 << 16) / r16;
  for (int32_t py = cy - r; py <= cy + r; py++) {
    if (py < 0 || py >= H) continue;
    const int32_t dy = ((py << 8) + 128 - sy) >> 4;
    for (int32_t px = cx - r; px <= cx + r; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t dx = ((px << 8) + 128 - sx) >> 4;
      int32_t c = (((r16 * r16 - dx * dx - dy * dy) * inv) >> 16) + 128;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      const int32_t m = 256 - ((c * a) >> 8);
      uint8_t* p = FB + (py * W + px) * 3;
      p[0] = (uint8_t)((p[0] * m) >> 8);
      p[1] = (uint8_t)((p[1] * m) >> 8);
      p[2] = (uint8_t)((p[2] * m) >> 8);
    }
  }
}

static void ball(int32_t x, int32_t y, int32_t z, int32_t ci, int32_t glow) {
  const int32_t rq = ZR + (((z - ZR) * 20) >> 8);
  const int32_t r = (rq >> 8) + 1;
  const int32_t cx = x >> 8;
  const int32_t cy = y >> 8;
  const int32_t r16 = rq >> 4;
  const int32_t rr = r16 * r16;
  const int32_t inv = (8 << 16) / r16;
  const int32_t invr = (1 << 24) / rr;
  const int32_t* c = PAL[ci];
  const int32_t dk = 256 - glow;
  const int32_t cr = (PLASTIC[0] * dk + c[0] * glow) >> 8;
  const int32_t cg = (PLASTIC[1] * dk + c[1] * glow) >> 8;
  const int32_t cb = (PLASTIC[2] * dk + c[2] * glow) >> 8;
  const int32_t core = (glow * glow) >> 9;
  const int32_t gx = (r16 * 2) / 5;
  for (int32_t py = cy - r; py <= cy + r; py++) {
    if (py < 0 || py >= H) continue;
    const int32_t dy = ((py << 8) + 128 - y) >> 4;
    for (int32_t px = cx - r; px <= cx + r; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t dx = ((px << 8) + 128 - x) >> 4;
      const int32_t d2 = dx * dx + dy * dy;
      int32_t a = (((rr - d2) * inv) >> 16) + 128;
      if (a <= 0) continue;
      if (a > 256) a = 256;
      int32_t u = 256 - ((d2 * invr) >> 16);
      if (u < 0) u = 0;
      const int32_t wc = (core * u) >> 8;
      int32_t sr = cr + (((255 - cr) * wc) >> 8);
      int32_t sg = cg + (((255 - cg) * wc) >> 8);
      int32_t sb = cb + (((255 - cb) * wc) >> 8);
      const int32_t hx2 = dx + gx;
      const int32_t hy2 = dy + gx;
      const int32_t h2 = hx2 * hx2 + hy2 * hy2;
      if (h2 * 6 < rr) {
        const int32_t wh = 160 - (h2 * 6 * 160) / rr;
        sr += ((255 - sr) * wh) >> 8;
        sg += ((255 - sg) * wh) >> 8;
        sb += ((255 - sb) * wh) >> 8;
      }
      uint8_t* p = FB + (py * W + px) * 3;
      p[0] = (uint8_t)(p[0] + (((sr - p[0]) * a) >> 8));
      p[1] = (uint8_t)(p[1] + (((sg - p[1]) * a) >> 8));
      p[2] = (uint8_t)(p[2] + (((sb - p[2]) * a) >> 8));
    }
  }
}

static inline int32_t held(int32_t k, int32_t n) {
  const int32_t s = ts[k];
  if (s == 0 || s == 1) return n;
  if (s == 5) return imin(got[k], n);
  return 0;
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t tt = Q24 - x2 / 72;
      tt = Q24 - ((x2 * tt) / Q24) / 42;
      tt = Q24 - ((x2 * tt) / Q24) / 20;
      tt = Q24 - ((x2 * tt) / Q24) / 6;
      SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  if (!BG) BG = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!ready()) return;
  makeFloor();
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &loadK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bouncesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &throwK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rearmK, -1.0f, 1.0f, 2.0f / 48.0f);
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
  const int32_t n = loadOf();
  memcpy(FB, BG, W * H * 3);
  for (int32_t k = 0; k < NT; k++) cup(k);
  for (int32_t k = 0; k < NT; k++) {
    const int32_t m = held(k, n);
    if (m == 0 || tg[k] < 24) continue;
    int32_t r = 0, g = 0, b = 0;
    for (int32_t j = 0; j < m; j++) {
      const int32_t* c = PAL[tc[k * 3 + j]];
      r += c[0];
      g += c[1];
      b += c[2];
    }
    pool(tx[k], ty[k], 1408, r >> 2, g >> 2, b >> 2, tg[k]);
  }
  for (int32_t i = 0; i < NB; i++) {
    if (bs[i] < 0) continue;
    const int32_t gl = bg[i] >> 4;
    if (gl < 24) continue;
    const int32_t h = bz[i] - ZR;
    const int32_t* c = PAL[bc[i]];
    const int32_t str = (gl * 1024) / (1024 + (h >> 2));
    pool(bx[i], by[i], 1280 + imin(h >> 3, 512), c[0] >> 1, c[1] >> 1, c[2] >> 1, str);
  }
  for (int32_t i = 0; i < NB; i++)
    if (bs[i] == 0 || bs[i] == 2) shadow(bx[i], by[i], bz[i]);
  for (int32_t i = 0; i < NB; i++)
    if (bs[i] == 1) ball(bx[i], by[i], ZR, bc[i], bg[i] >> 4);
  for (int32_t k = 0; k < NT; k++) {
    const int32_t m = held(k, n);
    for (int32_t j = 0; j < m; j++) ball(slotX(k, n, j), slotY(k, n, j), ZR, tc[k * 3 + j], tg[k]);
  }
  for (int32_t i = 0; i < NB; i++)
    if (bs[i] == 0 || bs[i] == 2) ball(bx[i], by[i], bz[i], bc[i], bg[i] >> 4);
  const uint8_t* px = FB;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, px += 3) PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
  PFCanvas::present();
}

}  // namespace HairTrigger
