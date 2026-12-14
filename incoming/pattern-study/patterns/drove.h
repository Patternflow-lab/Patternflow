// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Drove
// Author:  patternflow-lab
// Lineage: the shepherding model of Strombom, Mann, Wilson, Hailes, Morton, Sumpter and King (2014), in which a dog collects the furthest sheep while the flock is loose and drives it from behind once it is tight; original code, pattern round 484.
// Twin:    incoming/pattern-study/patterns/drove.js (the JavaScript is the source of truth)
//
// The device's copy of Drove, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, files the sheep into a grid of cells as wide as
// their neighbourhood and tests each pair in a cell and the cells round it
// once, handing what each sees of the other to both. A frame repaints only the
// grass cells that grew or were eaten since the last one, and the rows a
// swinging gate sweeps, into a kept field; copies it; and draws a shadow, a
// body and a head for each sheep and the dog, along its heading brought back
// to full length, over the box its ellipse can reach. setup() builds the tables and allocates the frame, the kept field,
// the grass's nap, the wall maps and the grass, 106 KB, once. No libm call
// runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Drove {
const char* NAME = "Drove";
const char* const KNOB_LABELS[4] = {"Flock", "Flight", "Cling", "Gate"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;       // microseconds a step, 60 a second
constexpr int32_t MAXS = 112;         // sheep at most
constexpr int32_t PRE = 240;          // steps run before the first frame
constexpr int32_t WORK = 0;
constexpr int32_t REST = 1;
// the body of a sheep and of the dog: half length and half width, 16ths of an LED
constexpr int32_t SA = 29;
constexpr int32_t SB = 21;
constexpr int32_t DA = 34;
constexpr int32_t DB = 16;

float flockK = 0.0f, flightK = 2.0f, clingK = 0.0f, gateK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t ATN[257];
static int16_t BODY[256];  // zero from 200 on
static int16_t HEAD[128];  // zero from 120 on
static uint8_t GR[256], GG[256], GB[256];
static int16_t WB[2][64];

static uint8_t* FB = nullptr;   // this frame
static int8_t* NAP = nullptr;   // the grass's nap
static uint8_t* WM0 = nullptr;  // 1 where a stone stands
static uint8_t* WO0 = nullptr;  // the stone's shade (over 64), a gateway's dust (1 to 64), or 0
static uint8_t* SH0 = nullptr;  // what is left of the light below a wall
static uint8_t* WM = nullptr;   // the same with the gates
static uint8_t* WO = nullptr;   // and 240 and up for the gates' wood
static uint8_t* SH = nullptr;
static uint8_t* G = nullptr;    // the grass's length in each 2 by 2 cell
static uint8_t* BG = nullptr;   // the field without the animals, kept between frames
static bool ready() { return FB && NAP && WM0 && WO0 && SH0 && WM && WO && SH && G && BG; }
// which grass cells changed since the last frame, a bit for each in each row, or the whole field
static uint32_t DM[64];
static bool fullBG = true;
static inline void touch(int32_t c) { DM[c >> 5] |= 1u << (c & 31); }
// every cell in the grass rows under LED rows y0 to y1
static void touchRows(int32_t y0, int32_t y1) {
  int32_t r0 = (y0 >> 1) - 1;
  int32_t r1 = (y1 >> 1) + 1;
  if (r0 < 0) r0 = 0;
  if (r1 > 63) r1 = 63;
  for (int32_t r = r0; r <= r1; r++) DM[r] = 0xFFFFFFFFu;
}

// the flock
static int32_t sx[MAXS], sy[MAXS], vx[MAXS], vy[MAXS], nvx[MAXS], nvy[MAXS];
static int32_t hx[MAXS], hy[MAXS], wt[MAXS], wx[MAXS], wy[MAXS], bolt[MAXS], tone[MAXS], pk[MAXS], nxs[MAXS];
static int32_t hd[256];

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t tick = 0;
static int32_t nS = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t gw = 0;
static int32_t gx[2], ga[2], gt[2], gs[2], gh[2];
static int32_t black = 0, mode = WORK, dest = 1, wi = 0, timer = 0, job = 0, pwS = -1, npS = -1;
static int32_t press = 0, last = 0, nearD = 1 << 30;
static int32_t dx = 0, dy = 0, dhx = 0, dhy = 4096, sw = 0, tx = 0, ty = 0;
static int32_t pm[3];
static int32_t PCN[3], PSX[3], PSY[3];
static int32_t NX = 0, NY = 0;
static int32_t MX = 0, MY = 0;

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
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }

// the integer square root, bit by bit: only for the table below
static int32_t isqrtBits(int32_t n0) {
  if (n0 <= 0) return 0;
  uint32_t n = (uint32_t)n0;
  uint32_t r = 0;
  uint32_t b = 1u << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}

// the same floor square root faster: sixteen times the root of the top ten
// bits from a table, one Newton step, then a step either way until it is exact
static uint16_t SQ[1024];
static int32_t isqrt(int32_t n0) {
  if (n0 <= 0) return 0;
  const uint32_t n = (uint32_t)n0;
  uint32_t r;
  if (n < 1024) r = SQ[n] >> 4;
  else {
    const int32_t sh = (31 - __builtin_clz(n) - 8) & ~1;
    r = ((uint32_t)SQ[n >> sh] << (sh >> 1)) >> 4;
    r = (r + n / r) >> 1;
  }
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return (int32_t)r;
}

// the angle of (x, y) in 65536ths of a turn
static int32_t iatan2(int32_t y, int32_t x) {
  const int32_t ax = iabs(x);
  const int32_t ay = iabs(y);
  if (ax == 0 && ay == 0) return 0;
  int32_t a;
  if (ax >= ay) a = ATN[(ay * 256) / ax] << 4;
  else a = 16384 - (ATN[(ax * 256) / ay] << 4);
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  return a & 65535;
}

// a vector made a unit in Q12; the answer is left in NX, NY
static int32_t unit(int32_t x, int32_t y) {
  int32_t ax = iabs(x);
  int32_t ay = iabs(y);
  while (ax > 16383 || ay > 16383) {
    x >>= 1;
    y >>= 1;
    ax >>= 1;
    ay >>= 1;
  }
  const int32_t m = isqrt(x * x + y * y);
  if (m == 0) {
    NX = 0;
    NY = 0;
    return 0;
  }
  NX = (x * 4096) / m;
  NY = (y * 4096) / m;
  return m;
}

// sixteen to seventy-eight below the middle, then up to a hundred and twelve
static inline int32_t countOf() { return k1V <= 0 ? 16 + (((k1V + 4096) * 62) >> 12) : 78 + ((k1V * 34) >> 12); }
static inline int32_t gapOf() { return k4V <= 0 ? 4 + (((k4V + 4096) * 10) >> 12) : 14 + ((k4V * 16) >> 12); }
static inline int32_t flightOf() { return 128 + ((k2V * 272) >> 13); }  // 16ths of an LED
static inline int32_t spaceOf() { return 56 - ((k3V * 20) >> 12); }

static inline uint8_t wallAt(int32_t x, int32_t y) { return WM[(y >> 8) * W + (x >> 8)]; }
// the dog jumps the gates; only the stones stop it
static inline uint8_t stoneAt(int32_t x, int32_t y) { return WM0[(y >> 8) * W + (x >> 8)]; }
static int32_t paddock(int32_t x, int32_t y) {
  int32_t xi = x >> 8;
  if (xi < 0) xi = 0;
  if (xi > W - 1) xi = W - 1;
  const int32_t yi = y >> 8;
  return yi <= WB[0][xi] ? 0 : yi <= WB[1][xi] ? 1 : 2;
}

// below and to the right of anything standing, the light is cut
static void shade(const uint8_t* wm, uint8_t* sh) {
  for (int32_t y = 0; y < H - 2; y++) {
    for (int32_t x = 0; x < W - 1; x++) {
      if (wm[y * W + x] == 0) continue;
      const int32_t ka = (y + 1) * W + x + 1;
      const int32_t kb = (y + 2) * W + x + 1;
      if (wm[ka] == 0 && sh[ka] > 120) sh[ka] = 120;
      if (wm[kb] == 0 && sh[kb] > 200) sh[kb] = 200;
    }
  }
}

// hang the two gates at their angles on the stones
static void gates() {
  memcpy(WM, WM0, W * H);
  memcpy(WO, WO0, W * H);
  memcpy(SH, SH0, W * H);
  for (int32_t i = 0; i < 2; i++) {
    const int32_t g0 = gx[i];
    const int32_t lx = g0 << 8;
    const int32_t ly = (WB[i][g0 - 1] + 1) << 8;
    const int32_t rx = (g0 + gw) << 8;
    const int32_t ry = (WB[i][g0 + gw] + 1) << 8;
    int32_t ghx = lx, ghy = ly, fx = rx, fy = ry;
    if (gh[i] < 0) {
      ghx = rx;
      ghy = ry;
      fx = lx;
      fy = ly;
    }
    const int32_t len = unit((fx - ghx) >> 4, (fy - ghy) >> 4);
    const int32_t cx = NX;
    const int32_t cy = NY;
    int32_t nx = -cy;
    int32_t ny = cx;
    if ((ny > 0 ? 1 : -1) != gs[i]) {
      nx = -nx;
      ny = -ny;
    }
    const int32_t a = ga[i] * 4;
    const int32_t c = SIN[(a + 1024) & 4095];
    const int32_t s = SIN[a & 4095];
    const int32_t ddx = (cx * c + nx * s) >> 14;
    const int32_t ddy = (cy * c + ny * s) >> 14;
    const int32_t steps = len >> 3;
    for (int32_t t = 0; t <= steps; t++) {
      const int32_t px = ghx + ((ddx * t) >> 5);
      const int32_t py = ghy + ((ddy * t) >> 5);
      const int32_t x0 = (px - 128) >> 8;
      const int32_t y0 = (py - 128) >> 8;
      for (int32_t yy = y0; yy <= y0 + 1; yy++) {
        if (yy < 0 || yy >= H) continue;
        for (int32_t xx = x0; xx <= x0 + 1; xx++) {
          if (xx < 0 || xx >= W) continue;
          const int32_t k = yy * W + xx;
          if (WO0[k] > 64) continue;
          WM[k] = 1;
          WO[k] = (uint8_t)(240 + (yy == y0 ? 8 : 0) + ((xx * 7 + yy * 3) & 3));
        }
      }
    }
  }
  shade(WM, SH);
}

// lay the stones for this gap width, their shade and the shadow they throw down and to the right
static void build() {
  memset(WM0, 0, W * H);
  memset(WO0, 0, W * H);
  memset(SH0, 255, W * H);
  for (int32_t i = 0; i < 2; i++) {
    const int32_t g0 = gx[i];
    for (int32_t x = 0; x < W; x++) {
      if (x >= g0 && x < g0 + gw) continue;
      // where the wall steps a row it is three deep, so no stone leaves a pocket
      const int32_t a = WB[i][x > 0 ? x - 1 : 0];
      const int32_t b = WB[i][x];
      const int32_t c = WB[i][x < W - 1 ? x + 1 : W - 1];
      const int32_t y0 = a < b ? (a < c ? a : c) : b < c ? b : c;
      const int32_t y1 = (a > b ? (a > c ? a : c) : b > c ? b : c) + 1;
      for (int32_t y = y0; y <= y1; y++) {
        const int32_t k = y * W + x;
        WM0[k] = 1;
        const uint32_t h = (uint32_t)(x * 31 + y * 17 + 5) * 2246822519u;
        int32_t s = 130 + (int32_t)((h >> 26) & 3u) * 14 + (y == y0 ? 22 : y == y1 ? -28 : 0);
        if (x == g0 - 1 || x == g0 + gw) s += 24;  // the gate posts stand proud
        WO0[k] = (uint8_t)s;
      }
    }
    // the gateway trodden to dust on both sides, as wide as the gap and a few LEDs more:
    // 1 to 64 in WO0 is how much of the dust shows through the grass
    const int32_t c2 = 2 * g0 + gw;  // the gap's middle, in half LEDs
    const int32_t ex = gw + 12;
    const int32_t ex2 = ex * ex;
    int32_t xa = ((c2 - ex) >> 1) - 1;
    int32_t xb = ((c2 + ex) >> 1) + 1;
    if (xa < 0) xa = 0;
    if (xb > W - 1) xb = W - 1;
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t ddx = 2 * x + 1 - c2;
      const int32_t ux = (ddx * ddx * 96) / ex2;
      const int32_t wy = WB[i][x];
      for (int32_t y = wy - 10; y <= wy + 11; y++) {
        const int32_t k = y * W + x;
        if (WO0[k] != 0) continue;
        const int32_t ddy = 2 * y - 1 - 2 * wy;
        const uint32_t h = (uint32_t)(x * 29 + y * 13 + 3) * 2246822519u;
        int32_t m = 96 - ux - ((ddy * ddy * 3) >> 4) + ((int32_t)(h >> 28) - 8);
        if (m > 64) m = 64;
        if (m > 0) WO0[k] = (uint8_t)m;
      }
    }
  }
  shade(WM0, SH0);
  gates();
  fullBG = true;
}

// the gates swing a 64th of the way each step
static void swing() {
  bool moved = false;
  for (int32_t i = 0; i < 2; i++) {
    if (ga[i] == gt[i]) continue;
    ga[i] += ga[i] < gt[i] ? 4 : -4;
    moved = true;
    const int32_t a = WB[i][gx[i] - 1];
    const int32_t b = WB[i][gx[i] + gw];
    touchRows((a < b ? a : b) - gw - 5, (a > b ? a : b) + gw + 6);
  }
  if (moved) gates();
}

static void setGap() {
  const int32_t w = gapOf();
  if (w == gw) return;
  const int32_t c0 = gx[0] + (gw >> 1);
  const int32_t c1 = gx[1] + (gw >> 1);
  gw = w;
  gx[0] = c0 - (w >> 1);
  gx[1] = c1 - (w >> 1);
  for (int32_t i = 0; i < 2; i++) {
    if (gx[i] < 2) gx[i] = 2;
    if (gx[i] + w > W - 2) gx[i] = W - 2 - w;
  }
  build();
}

// a sheep somewhere near (cx, cy) in LEDs, within spread, off the stones
static void drop(int32_t i, int32_t cx, int32_t cy, int32_t spread) {
  // beside the middle if no free place turns up
  sx[i] = (cx << 8) + rndInt(256);
  sy[i] = (cy << 8) + rndInt(256);
  for (int32_t tries = 0; tries < 12; tries++) {
    const int32_t x = ((cx - spread + rndInt(spread * 2 + 1)) << 8) + rndInt(256);
    const int32_t y = ((cy - spread + rndInt(spread * 2 + 1)) << 8) + rndInt(256);
    if (x < 768 || x >= (W - 3) << 8 || y < 768 || y >= (H - 3) << 8) continue;
    if (WM[(y >> 8) * W + (x >> 8)]) continue;
    sx[i] = x;
    sy[i] = y;
    break;
  }
  vx[i] = 0;
  vy[i] = 0;
  const int32_t a = rndInt(4096);
  hx[i] = SIN[(a + 1024) & 4095] >> 2;
  hy[i] = SIN[a] >> 2;
  wt[i] = 0;
  bolt[i] = 0;
  tone[i] = rndInt(25) - 12;
}

static void setCount() {
  const int32_t n = countOf();
  if (n == nS) return;
  // new ones join beside one of the flock
  for (int32_t i = nS; i < n; i++) {
    const int32_t j = rndInt(nS);
    drop(i, sx[j] >> 8, sy[j] >> 8, 4);
  }
  nS = n;
  if (black >= n) black = rndInt(n);
}

// the grass's mean in each paddock
static void means() {
  int32_t s0 = 0, s1 = 0, s2 = 0, c0 = 0, c1 = 0, c2 = 0;
  for (int32_t cy = 0; cy < 64; cy++) {
    for (int32_t cx = 0; cx < 32; cx++) {
      const int32_t p = paddock((cx << 9) + 256, (cy << 9) + 256);
      const int32_t v = G[cy * 32 + cx];
      if (p == 0) {
        s0 += v;
        c0++;
      } else if (p == 1) {
        s1 += v;
        c1++;
      } else {
        s2 += v;
        c2++;
      }
    }
  }
  pm[0] = s0 / c0;
  pm[1] = s1 / c1;
  pm[2] = s2 / c2;
}

static void step();

static void begin() {
  seed = rnd32() | 1u;
  const int32_t a = 10 + rndInt(40);
  int32_t b = 10 + rndInt(40);
  if (b - a < 22 && a - b < 22) b = a < 32 ? a + 26 : a - 26;
  gh[0] = rndInt(2) == 0 ? 1 : -1;
  gh[1] = rndInt(2) == 0 ? 1 : -1;
  gs[0] = 1;
  gs[1] = 1;
  ga[0] = 256;  // the top gate stands open for the first job
  gt[0] = 256;
  ga[1] = 0;
  gt[1] = 0;
  // the gaps' middles; setGap lays them out from there
  gx[0] = a;
  gx[1] = b;
  gw = 0;
  setGap();
  // the top paddock is grazed down, the middle has half grown back, the bottom is long
  for (int32_t cy = 0; cy < 64; cy++) {
    for (int32_t cx = 0; cx < 32; cx++) {
      const int32_t p = paddock((cx << 9) + 256, (cy << 9) + 256);
      const int32_t base = p == 0 ? 70 : p == 1 ? 170 : 120;
      const int32_t v = base + rndInt(40) - 20;
      G[cy * 32 + cx] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  }
  // the flock in the top paddock above the open gap, as close as they stand, and the dog behind it
  const int32_t n = countOf();
  int32_t spread = 1 + ((isqrt(n << 8) * spaceOf()) >> 9);
  if (spread > 16) spread = 16;
  const int32_t fy = WB[0][a] - 4 - spread;
  for (int32_t i = 0; i < n; i++) drop(i, a, fy, spread);
  nS = n;
  black = rndInt(n);
  dx = (a << 8) + 128;
  dy = (fy - spread - 5) << 8;
  mode = WORK;
  dest = 1;
  wi = 0;
  timer = 0;
  job = 0;
  means();
  fullBG = true;
  for (int32_t s = 0; s < PRE; s++) step();
}

// -------- the dog's mind --------

// keep a mark (16ths of an LED) inside paddock p, clear of the walls and the field's edge
static void inside(int32_t p, int32_t x, int32_t y) {
  if (x < 16) x = 16;
  if (x > 1008) x = 1008;
  const int32_t xi = x >> 4;
  const int32_t top = p == 0 ? 16 : ((WB[p - 1][xi] + 2) << 4) + 8;
  const int32_t bot = p == 2 ? 2032 : (WB[p][xi] << 4) - 8;
  if (y < top) y = top;
  if (y > bot) y = bot;
  MX = x;
  MY = y;
}

static int32_t dogThink() {
  const int32_t n = nS;
  PCN[0] = PCN[1] = PCN[2] = 0;
  PSX[0] = PSX[1] = PSX[2] = 0;
  PSY[0] = PSY[1] = PSY[2] = 0;
  for (int32_t i = 0; i < n; i++) {
    const int32_t p = paddock(sx[i], sy[i]);
    pk[i] = p;
    PCN[p]++;
    PSX[p] += sx[i] >> 4;
    PSY[p] += sy[i] >> 4;
  }
  const int32_t rs = flightOf();
  const int32_t ra = spaceOf();
  if (mode == REST) {
    const int32_t w = wi;
    const int32_t gc = gx[w] + (gw >> 1);
    // lie by the gate on the paddock's side
    tx = (gc << 8) + 128;
    ty = dest > w ? (WB[w][gc] + 8) << 8 : (WB[w][gc] - 6) << 8;
    if (timer > 0) timer--;
    if ((tick & 63) == 0) means();
    if (timer == 0 || pm[dest] < 56) {
      means();
      int32_t best = -1;
      int32_t bv = -1;
      for (int32_t p = 0; p < 3; p++) {
        if (p == dest || p - dest > 1 || dest - p > 1) continue;
        if (pm[p] > bv) {
          bv = pm[p];
          best = p;
        }
      }
      const int32_t from = dest;
      dest = best;
      wi = best < from ? best : from;
      gs[wi] = from < best ? 1 : -1;  // the gate opens away from the flock, into the new paddock
      gt[wi] = 256;
      mode = WORK;
      press = 0;
      last = 0;
      job = 0;
    }
    return 0;
  }
  // the paddock to clear: the furthest from the one they are going to
  int32_t pw = -1;
  int32_t pf = 0;
  for (int32_t p = 0; p < 3; p++) {
    const int32_t f = p > dest ? p - dest : dest - p;
    if (f > pf && PCN[p] > 0) {
      pf = f;
      pw = p;
    }
  }
  // all through, or a hundred seconds gone: the dog lets them be where most of them are
  job++;
  if (pw < 0 || job > 6000) {
    if (pw >= 0) {
      int32_t m = 0;
      for (int32_t p = 1; p < 3; p++)
        if (PCN[p] > PCN[m]) m = p;
      dest = m;
      if (wi != m && wi != m - 1) wi = m == 0 ? 0 : m - 1;
    }
    // the gates swing shut behind them
    gt[0] = 0;
    gt[1] = 0;
    mode = REST;
    pwS = -1;
    // and the ones by the gap keep walking off it, into the new grass
    npS = dest;
    timer = 600 + rndInt(600);
    means();
    return 0;
  }
  const int32_t np = pw < dest ? pw + 1 : pw - 1;
  pwS = pw;
  npS = np;
  if ((pw < np ? pw : np) != wi) {
    // on to the next gate: shut the last one behind them
    gt[wi] = 0;
    wi = pw < np ? pw : np;
    gs[wi] = pw < np ? 1 : -1;
    gt[wi] = 256;
    press = 0;
    last = 0;
  }
  const int32_t w = wi;
  const int32_t gc = gx[w] + (gw >> 1);
  // the mark the flock is driven at: through the gap and on into the next paddock (16ths of an LED)
  const int32_t cnt = PCN[pw];
  const int32_t cx = PSX[pw] / cnt;
  const int32_t cy = PSY[pw] / cnt;
  const int32_t mx = (gc << 4) + 8;
  int32_t my = np > pw ? (WB[w][gc] + 12) << 4 : (WB[w][gc] - 10) << 4;
  int32_t far = -1;
  int32_t fd = -1;
  int32_t sum = 0;
  for (int32_t i = 0; i < n; i++) {
    if (pk[i] != pw) continue;
    const int32_t ex = (sx[i] >> 4) - cx;
    const int32_t ey = (sy[i] >> 4) - cy;
    const int32_t d2 = ex * ex + ey * ey;
    sum += d2 >> 4;
    if (d2 > fd) {
      fd = d2;
      far = i;
    }
  }
  const int32_t rms = isqrt((sum / cnt) << 4);
  // a flock off to one side of the gap is first brought along the wall to its mouth
  const int32_t side = iabs(cx - mx);
  if (side > (gw << 2)) {
    const int32_t mouth = np > pw ? (WB[w][gc] - 4) << 4 : (WB[w][gc] + 6) << 4;
    my = np > pw ? (cy < mouth ? cy : mouth) : cy > mouth ? cy : mouth;
  }
  const int32_t fN = ((ra * isqrt(cnt << 8) * 3) >> 5) + 48;
  // is the flock getting any nearer the gap? if not, the dog comes in closer
  if ((tick & 63) == 0) {
    const int32_t dm = isqrt((cx - mx) * (cx - mx) + (cy - my) * (cy - my));
    if (last != 0 && dm > last - 12) {
      if (press < 6) press++;
    } else if (press > 0) press--;
    last = dm;
  }
  // now and then one sheep breaks away
  if (rndInt(4096) < 1 + (k2V >> 11) && cnt > 3) {
    const int32_t j = rndInt(n);
    if (pk[j] == pw && bolt[j] == 0) {
      unit((sx[j] >> 4) - (dx >> 4), (sy[j] >> 4) - (dy >> 4));
      const int32_t sd = rndInt(2) == 0 ? 1 : -1;
      // off at sixty degrees from straight away from the dog
      wx[j] = (NX * 2048 - sd * NY * 3547) >> 12;
      wy[j] = (NY * 2048 + sd * NX * 3547) >> 12;
      bolt[j] = 60 + rndInt(90);
    }
  }
  int32_t px;
  int32_t py;
  if (fd > fN * fN) {
    // collect: behind the stray, on the side away from the flock
    const int32_t fx = sx[far] >> 4;
    const int32_t fy = sy[far] >> 4;
    unit(fx - cx, fy - cy);
    const int32_t ux = NX;
    const int32_t uy = NY;
    // three sheep-spaces behind it, but never outside its flight distance
    int32_t cd = ra * 3;
    const int32_t cm = (rs * 2) / 3;
    if (cd > cm) cd = cm;
    px = fx + ((ux * cd) >> 12);
    py = fy + ((uy * cd) >> 12);
    inside(pw, px, py);
    int32_t bx = MX - fx;
    int32_t by = MY - fy;
    // pinned against a wall or the edge, it may push better from a little to one side
    int32_t bs = bx * ux + by * uy;
    for (int32_t k = 0; k < 4; k++) {
      const int32_t a = ((k & 1) ? -1 : 1) * (k < 2 ? 4096 : 8192);
      const int32_t c = SIN[((a + 16384) & 65535) >> 4];
      const int32_t sn = SIN[(a & 65535) >> 4];
      const int32_t rx = (ux * c - uy * sn) >> 14;
      const int32_t ry = (ux * sn + uy * c) >> 14;
      inside(pw, fx + ((rx * cd) >> 12), fy + ((ry * cd) >> 12));
      const int32_t qx = MX - fx;
      const int32_t qy = MY - fy;
      const int32_t qs = qx * ux + qy * uy;
      if (qs > bs + (bs >> 2) + 4096) {
        bx = qx;
        by = qy;
        bs = qs;
      }
    }
    px = fx + bx;
    py = fy + by;
  } else {
    // drive: behind the flock on the far side from the mark, sweeping from side to side
    unit(cx - mx, cy - my);
    int32_t off = rms + (rs >> 1) - ((press * rs) >> 4);
    if (off < (rms >> 1) + 32) off = (rms >> 1) + 32;
    sw = (sw + 22) & 65535;
    const int32_t swg = (SIN[sw >> 4] * ((rms * 3) >> 2)) >> 14;
    px = cx + ((NX * off) >> 12) - ((NY * swg) >> 12);
    py = cy + ((NY * off) >> 12) + ((NX * swg) >> 12);
  }
  inside(pw, px, py);
  px = MX;
  py = MY;
  tx = px << 4;
  ty = py << 4;
  // go round the flock rather than through it
  if (paddock(dx, dy) == pw) {
    const int32_t rx = (dx >> 4) - cx;
    const int32_t ry = (dy >> 4) - cy;
    const int32_t dr = isqrt(rx * rx + ry * ry);
    const int32_t rk = ((rms * 5) >> 2) + ((rs * 5) >> 3);
    if (dr < (rk * 3) >> 1) {
      const int32_t ad = iatan2(ry, rx);
      const int32_t ap = iatan2(py - cy, px - cx);
      const int32_t diff = ((ap - ad + 32768) & 65535) - 32768;
      if (diff > 6000 || diff < -6000) {
        unit(rx, ry);
        const int32_t ux = NX;
        const int32_t uy = NY;
        int32_t ttx = diff > 0 ? -uy : uy;
        int32_t tty = diff > 0 ? ux : -ux;
        int32_t pull = ((rk - dr) * 8192) / (rk + 1);
        if (pull > 4096) pull = 4096;
        if (pull < -2048) pull = -2048;
        ttx += (ux * pull) >> 12;
        tty += (uy * pull) >> 12;
        unit(ttx, tty);
        inside(pw, (dx >> 4) + (NX >> 7), (dy >> 4) + (NY >> 7));
        tx = MX << 4;
        ty = MY << 4;
        return 1;
      }
    }
  }
  return 0;
}

static void dogMove(int32_t arc) {
  int32_t ttx = tx;
  int32_t tty = ty;
  // through the gate when the mark is in another paddock: first along the near side of the wall
  const int32_t dp = paddock(dx, dy);
  const int32_t tp = paddock(ttx, tty);
  if (dp != tp) {
    const int32_t np = tp > dp ? dp + 1 : dp - 1;
    const int32_t w = dp < np ? dp : np;
    const int32_t gc = gx[w] + (gw >> 1);
    ttx = (gc << 8) + 128;
    const int32_t xi = dx >> 8;
    if (xi >= gx[w] && xi < gx[w] + gw) tty = np > dp ? (WB[w][gc] + 5) << 8 : (WB[w][gc] - 4) << 8;
    else tty = np > dp ? (WB[w][gc] - 5) << 8 : (WB[w][gc] + 7) << 8;
  }
  const int32_t ex = (ttx - dx) >> 4;
  const int32_t ey = (tty - dy) >> 4;
  const int32_t d = unit(ex, ey);
  const int32_t rs = flightOf();
  int32_t sp = mode == REST ? 22 : nearD > (rs + 96) * (rs + 96) ? 92 : 46;
  if (arc) sp = 80;
  int32_t mv = d << 4;
  if (mv > sp) mv = sp;
  if (d > 0) {
    const int32_t ox = dx;
    const int32_t oy = dy;
    int32_t nx = ox + ((NX * mv) >> 12);
    int32_t ny = oy + ((NY * mv) >> 12);
    if (nx < 256) nx = 256;
    if (nx > (W << 8) - 257) nx = (W << 8) - 257;
    if (ny < 256) ny = 256;
    if (ny > (H << 8) - 257) ny = (H << 8) - 257;
    if (stoneAt(nx, oy) && !stoneAt(ox, oy)) {
      const int32_t p = paddock(ox, oy);
      const int32_t stp = iabs(nx - ox);
      ny += p < 2 && (oy >> 8) >= WB[p][ox >> 8] - 4 ? -stp : stp;
      nx = ox;
    }
    if (stoneAt(nx, ny) && !stoneAt(nx, oy)) ny = oy;
    dx = nx;
    dy = ny;
    if (mv > 6) {
      dhx += (NX - dhx) >> 2;
      dhy += (NY - dhy) >> 2;
    }
  }
}

// -------- a step --------

// each pair of sheep in the same or neighbouring cells, once: what each sees
// of the other goes to both, so the sums are the ones a look from each side
// would give, at half the tests. Two sums share an int32, the second times
// 65536: each stays under 32768 for 112 sheep, so neither spills into the other.
static int32_t LP[MAXS], AP[MAXS], NP[MAXS], RX[MAXS], RY[MAXS];
static int32_t X4[MAXS], Y4[MAXS], PV[MAXS], NI[MAXS];

static inline int32_t lo16(int32_t v) { return ((v & 0xFFFF) ^ 0x8000) - 0x8000; }

static inline void pairs(int32_t i, int32_t j, int32_t ra2, int32_t rc2) {
  if (j < 0) return;
  const int32_t xi = X4[i];
  const int32_t yi = Y4[i];
  const int32_t pi = pk[i];
  const int32_t pvi = PV[i];
  const int32_t nii = NI[i];
  int32_t li = 0, ai = 0, ni = 0, rxi = 0, ryi = 0;
  for (; j >= 0; j = nxs[j]) {
    const int32_t qx = xi - X4[j];
    const int32_t qy = yi - Y4[j];
    const int32_t d2 = qx * qx + qy * qy;
    if (d2 >= rc2) continue;
    // a wall between them: they only keep out of each other's way
    if (pk[j] == pi) {
      const int32_t pq = qy * 65536 + qx;
      li -= pq;
      LP[j] += pq;
      ai += PV[j];
      AP[j] += pvi;
      ni += NI[j];
      NP[j] += nii;
    }
    if (d2 < ra2) {
      const int32_t wgt = ra2 - d2;
      // two on the very same spot part by their numbers
      const int32_t px = (d2 == 0 ? (i < j ? 1 : -1) : qx) * wgt;
      const int32_t py = qy * wgt;
      rxi += px;
      RX[j] -= px;
      ryi += py;
      RY[j] -= py;
    }
  }
  LP[i] += li;
  AP[i] += ai;
  NP[i] += ni;
  RX[i] += rxi;
  RY[i] += ryi;
}

static void neighbours(int32_t n, int32_t ra2, int32_t rc2) {
  for (int32_t i = 0; i < n; i++) {
    LP[i] = 0;
    AP[i] = 0;
    NP[i] = 0;
    RX[i] = 0;
    RY[i] = 0;
    X4[i] = sx[i] >> 4;
    Y4[i] = sy[i] >> 4;
    // only a sheep on the move is followed
    const bool mv = iabs(vx[i]) + iabs(vy[i]) >= 16;
    PV[i] = mv ? vy[i] * 65536 + vx[i] : 0;
    NI[i] = mv ? 65537 : 1;
  }
  // a grid of cells as wide as the neighbourhood, whole LEDs, so all of it
  // lies in a sheep's own cell and the eight round it
  const int32_t cs = (isqrt(rc2) + 15) >> 4;
  const int32_t gnx = (W + cs - 1) / cs;
  const int32_t gny = (H + cs - 1) / cs;
  for (int32_t c = 0; c < gnx * gny; c++) hd[c] = -1;
  for (int32_t i = 0; i < n; i++) {
    const int32_t c = ((sy[i] >> 8) / cs) * gnx + (sx[i] >> 8) / cs;
    nxs[i] = hd[c];
    hd[c] = i;
  }
  for (int32_t cy = 0; cy < gny; cy++) {
    for (int32_t cx = 0; cx < gnx; cx++) {
      for (int32_t i = hd[cy * gnx + cx]; i >= 0; i = nxs[i]) {
        // the rest of this cell, the one to the right and the three below
        pairs(i, nxs[i], ra2, rc2);
        if (cx < gnx - 1) pairs(i, hd[cy * gnx + cx + 1], ra2, rc2);
        if (cy < gny - 1) {
          const int32_t b = (cy + 1) * gnx + cx;
          if (cx > 0) pairs(i, hd[b - 1], ra2, rc2);
          pairs(i, hd[b], ra2, rc2);
          if (cx < gnx - 1) pairs(i, hd[b + 1], ra2, rc2);
        }
      }
    }
  }
}

static void step() {
  tick++;
  swing();
  const int32_t n = nS;
  const int32_t arc = dogThink();
  const int32_t rs = flightOf();
  // a dog lying by the gate is let come nearer: they run only inside half the distance, and bunch only inside it
  const int32_t rs2 = mode == REST ? (rs * rs) >> 2 : rs * rs;
  const int32_t al2 = mode == REST ? rs * rs : rs * rs * 4;
  const int32_t vmax = 28 + ((k2V * 44) >> 13);
  const int32_t ra = spaceOf();
  const int32_t ra2 = ra * ra;
  // they heed the others within eight LEDs, or nearer when they stand closer
  const int32_t rc = imin(128, (ra * 37) >> 4);
  neighbours(n, ra2, rc * rc);
  const int32_t cl = 2048 + ((k3V * 1024) >> 12);
  const int32_t calm = ra * 4;
  const int32_t dgx = dx >> 4;
  const int32_t dgy = dy >> 4;
  const int32_t dp = paddock(dx, dy);
  const int32_t w = wi;
  const int32_t gl = gx[w] << 4;
  const int32_t gr = (gx[w] + gw) << 4;
  const int32_t pw = pwS;
  const int32_t np = npS;
  int32_t nr = 1 << 30;
  for (int32_t i = 0; i < n; i++) {
    const int32_t x4 = sx[i] >> 4;
    const int32_t y4 = sy[i] >> 4;
    const int32_t ex = x4 - dgx;
    const int32_t ey = y4 - dgy;
    const int32_t dd2 = ex * ex + ey * ey;
    if (dd2 < nr) nr = dd2;
    const int32_t lx = lo16(LP[i]);
    const int32_t ly = (LP[i] - lx) >> 16;
    const int32_t ax = lo16(AP[i]);
    const int32_t ay = (AP[i] - ax) >> 16;
    const int32_t nc = NP[i] & 0xFFFF;
    const int32_t na = NP[i] >> 16;
    const int32_t rx = RX[i];
    const int32_t ry = RY[i];
    const int32_t pi = pk[i];
    // the field's edge and the walls push back from three LEDs off
    int32_t ox = 0;
    int32_t oy = 0;
    if (x4 < 48) ox = 48 - x4;
    else if (x4 > 976) ox = 976 - x4;
    if (y4 < 48) oy = 48 - y4;
    else if (y4 > 1999) oy = 1999 - y4;
    else {
      const int32_t xi = sx[i] >> 8;
      const int32_t yi = sy[i] >> 8;
      if (yi > 2 && WM[(yi - 3) * W + xi]) oy += 24;
      if (yi < H - 3 && WM[(yi + 3) * W + xi]) oy -= 24;
    }
    const int32_t gmx = x4 - ((gx[w] << 4) + (gw << 3));
    const int32_t gmy = y4 - (WB[w][gx[w]] << 4);
    const int32_t gd2 = gmx * gmx + gmy * gmy;
    int32_t ux = 0;
    int32_t uy = 0;
    bool calmNow = false;
    if (bolt[i] > 0) {
      bolt[i]--;
      ux = ((wx[i] * vmax) >> 12) + (ox >> 2);
      uy = ((wy[i] * vmax) >> 12) + (oy >> 2);
    } else if (dd2 < rs2 && pi == dp) {
      // inside the flight distance, and no wall between: away from the dog, toward the others, out of their way
      const int32_t de = isqrt(dd2) + 1;
      int32_t qx = (hx[i] >> 1) + ox * 48;
      int32_t qy = (hy[i] >> 1) + oy * 48;
      qx += (ex * 4096) / de;
      qy += (ey * 4096) / de;
      if (nc > 0) {
        unit(lx, ly);
        qx += (NX * cl) >> 12;
        qy += (NY * cl) >> 12;
      }
      if (rx != 0 || ry != 0) {
        unit(rx, ry);
        qx += NX;
        qy += NY;
      }
      // at the field's edge or a wall it runs along it, not into it; a step in a wall it goes round
      const int32_t xi = sx[i] >> 8;
      const int32_t yi = sy[i] >> 8;
      if ((qx < 0 && x4 < 24) || (qx > 0 && x4 > 1000)) qx = 0;
      if (qy < 0 && (y4 < 24 || WM[(yi - 1) * W + xi])) qy = 0;
      if (qy > 0 && (y4 > 2024 || WM[(yi + 1) * W + xi])) qy = 0;
      if (qx == 0 && qy == 0) {
        // cornered: along whichever way is open, away from the dog first
        const int32_t fx = ex >= 0 ? 1 : -1;
        const int32_t fy = ey >= 0 ? 1 : -1;
        if (x4 + fx * 24 > 0 && x4 + fx * 24 < 1024) qx = fx * 4096;
        else if (!WM[(yi + fy) * W + xi] && y4 + fy * 24 > 0 && y4 + fy * 24 < 2048) qy = fy * 4096;
        else qx = -fx * 4096;
      }
      unit(qx, qy);
      hx[i] = NX;
      hy[i] = NY;
      const int32_t sp = 14 + ((vmax - 14) * (rs - de)) / rs;
      ux = (NX * sp) >> 12;
      uy = (NY * sp) >> 12;
    } else {
      // out of it: go with the others, keep near them, graze
      calmNow = pi != pw;
      if (na > 0) {
        ux = ((ax / na) * 7) >> 3;
        uy = ((ay / na) * 7) >> 3;
      }
      // with the dog about, or working them, they bunch and stop wandering
      const bool alert = dd2 < al2 || pi == pw;
      if (nc > 0) {
        const int32_t dl = unit(lx / nc, ly / nc);
        if (alert && dl > ra) {
          ux += (NX * 10) >> 12;
          uy += (NY * 10) >> 12;
        } else if (dl > calm) {
          ux += (NX * 5) >> 12;
          uy += (NY * 5) >> 12;
        }
      } else {
        // alone, it hurries back to the others
        const int32_t p = pk[i];
        if (PCN[p] > 1) {
          unit(PSX[p] / PCN[p] - x4, PSY[p] / PCN[p] - y4);
          ux = (NX * 12) >> 12;
          uy = (NY * 12) >> 12;
        }
      }
      // pressed to the wall beside the gap, they edge along it to the opening
      if (pi == pw) {
        const int32_t wy0 = (pi > w ? WB[w][sx[i] >> 8] + 2 : WB[w][sx[i] >> 8]) << 4;
        const int32_t off = iabs(wy0 - y4);
        if (off < 112) {
          const int32_t pull = 12 - ((off * 12) >> 7);
          if (x4 < gl + 16) ux += pull;
          else if (x4 > gr - 16) ux -= pull;
          else uy += pi == w ? pull : -pull;
        }
      }
      // through the gap, they move off it into the new grass
      if (pi == np && gd2 < 4096 * 4) {
        unit(gmx, gmy);
        ux += (NX * 6) >> 12;
        uy += pi > w ? 6 : -6;
      }
      if (alert) wt[i] = 0;
      else if (wt[i] > 0) {
        wt[i]--;
        ux += (wx[i] * 7) >> 12;
        uy += (wy[i] * 7) >> 12;
      } else if (rndInt(32) == 0) {
        // toward the longest grass in sight on its side of the walls, eight LEDs off
        int32_t best = -1;
        int32_t bd = 0;
        const int32_t d0 = rndInt(8);
        for (int32_t k = 0; k < 8; k++) {
          const int32_t dd = (d0 + k) & 7;
          const int32_t qx = sx[i] + ((SIN[(dd * 512 + 1024) & 4095] * 8) >> 6);
          const int32_t qy = sy[i] + ((SIN[dd * 512] * 8) >> 6);
          const int32_t cgx = qx >> 9;
          const int32_t cgy = qy >> 9;
          if (cgx < 0 || cgx > 31 || cgy < 0 || cgy > 63 || paddock(qx, qy) != pi) continue;
          const int32_t v = G[cgy * 32 + cgx];
          if (v > best) {
            best = v;
            bd = dd;
          }
        }
        wx[i] = SIN[(bd * 512 + 1024) & 4095] >> 2;
        wy[i] = SIN[bd * 512] >> 2;
        wt[i] = 30 + rndInt(60);
      }
      ux += ox >> 3;
      uy += oy >> 3;
    }
    if (rx != 0 || ry != 0) {
      ux += (rx >> 6) / ra;
      uy += (ry >> 6) / ra;
    }
    if (ux > 72) ux = 72;
    if (ux < -72) ux = -72;
    if (uy > 72) uy = 72;
    if (uy < -72) uy = -72;
    // grazing, it ambles: no sudden starts
    if (calmNow) {
      ux = vx[i] + ((ux - vx[i]) >> 2);
      uy = vy[i] + ((uy - vy[i]) >> 2);
    }
    nvx[i] = ux;
    nvy[i] = uy;
    const int32_t av = iabs(ux) + iabs(uy);
    // it turns its head only when it walks, and slowly
    if (av > 12 && (dd2 >= rs2 || pi != dp)) {
      unit(ux, uy);
      hx[i] += (NX - hx[i]) >> 4;
      hy[i] += (NY - hy[i]) >> 4;
    }
  }
  nearD = nr;
  // move, sliding along the walls, and eat
  const int32_t t = tick;
  for (int32_t i = 0; i < n; i++) {
    const int32_t ux = nvx[i];
    const int32_t uy = nvy[i];
    vx[i] = ux;
    vy[i] = uy;
    const int32_t ox = sx[i];
    const int32_t oy = sy[i];
    int32_t nx = ox + ux;
    int32_t ny = oy + uy;
    // at the field's edge it stops, and so does what its neighbours copy from it
    if (nx < 256 || nx > (W << 8) - 257) {
      nx = nx < 256 ? 256 : (W << 8) - 257;
      vx[i] = 0;
    }
    if (ny < 256 || ny > (H << 8) - 257) {
      ny = ny < 256 ? 256 : (H << 8) - 257;
      vy[i] = 0;
    }
    if (wallAt(nx, oy) && !wallAt(ox, oy)) {
      // a step in the wall: round it, away from the wall
      nx = ox;
      vx[i] = 0;
      const int32_t xi = ox >> 8;
      const int32_t p = pk[i];
      const bool below = p < 2 && (oy >> 8) >= WB[p][xi] - 4;
      ny = oy + (below ? -iabs(ux) : iabs(ux));
    }
    if (wallAt(nx, ny) && !wallAt(nx, oy)) {
      ny = oy;
      vy[i] = 0;
    }
    sx[i] = nx;
    sy[i] = ny;
    const int32_t c = (ny >> 9) * 32 + (nx >> 9);
    const int32_t av = iabs(ux) + iabs(uy);
    if (av < 12) {
      if (((t + i) & 7) == 0 && G[c] >= 4) {
        G[c] -= 4;
        touch(c);
      }
    } else if (av > 24 && ((t + i) & 3) == 0 && G[c] > 0) {
      G[c]--;
      touch(c);
    }
  }
  // the grass grows back, a row of cells every fourth step by four
  if ((t & 3) == 0) {
    const int32_t c0 = ((t >> 2) & 63) << 5;
    for (int32_t j = 0; j < 32; j++) {
      const int32_t c = c0 + j;
      if (G[c] < 255) {
        G[c] = (uint8_t)imin(255, G[c] + 4);
        touch(c);
      }
    }
  }
  dogMove(arc);
}

void setup() {
  for (int32_t t = 0; t < 1024; t++) SQ[t] = (uint16_t)isqrtBits(t * 256);
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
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
  {
    int32_t k = 0;
    for (int32_t t = 0; t <= 256; t++) {
      while (k < 512 && SIN[k] * 256 < t * SIN[1024 - k]) k++;
      ATN[t] = (int16_t)k;
    }
  }
  // the soft edge of a body: alpha by squared radius in 512ths of the rim's, the rim at 128
  for (int32_t k = 0; k < 200; k++) {
    const int32_t r = isqrt(k * 512);
    const int32_t a = ((307 - r) * 256) / 102;
    BODY[k] = (int16_t)(a > 256 ? 256 : a < 0 ? 0 : a);
  }
  // and of a head, by squared distance in 16ths of an LED, over 4
  for (int32_t k = 0; k < 120; k++) {
    const int32_t r = isqrt(k * 4);
    const int32_t a = ((18 - r) * 256) / 8;
    HEAD[k] = (int16_t)(a > 256 ? 256 : a < 0 ? 0 : a);
  }
  {
    // the grass by its length: bare earth, worn, grazed and long
    static const int32_t KEYS[4][4] = {{0, 70, 54, 32}, {50, 86, 82, 40}, {130, 66, 86, 34}, {255, 24, 62, 22}};
    for (int32_t L = 0; L < 256; L++) {
      int32_t s = 0;
      while (L > KEYS[s + 1][0]) s++;
      const int32_t* a = KEYS[s];
      const int32_t* b = KEYS[s + 1];
      const int32_t f = ((L - a[0]) * 256) / (b[0] - a[0]);
      GR[L] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
      GG[L] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
      GB[L] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
    }
  }
  // the walls' line: each bends a little and is two LEDs deep
  for (int32_t x = 0; x < W; x++) {
    WB[0][x] = (int16_t)(42 + ((SIN[(x * 37 + 300) & 4095] * 3 + SIN[(x * 91 + 1700) & 4095]) >> 15));
    WB[1][x] = (int16_t)(85 + ((SIN[(x * 41 + 2900) & 4095] * 3 + SIN[(x * 83 + 600) & 4095]) >> 15));
  }
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!NAP) NAP = (int8_t*)PFMem::alloc(W * H);
  if (!WM0) WM0 = (uint8_t*)PFMem::alloc(W * H);
  if (!WO0) WO0 = (uint8_t*)PFMem::alloc(W * H);
  if (!SH0) SH0 = (uint8_t*)PFMem::alloc(W * H);
  if (!WM) WM = (uint8_t*)PFMem::alloc(W * H);
  if (!WO) WO = (uint8_t*)PFMem::alloc(W * H);
  if (!SH) SH = (uint8_t*)PFMem::alloc(W * H);
  if (!G) G = (uint8_t*)PFMem::alloc(32 * 64);
  if (!BG) BG = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!ready()) return;
  // the nap of the grass, a fixed few steps up or down for each LED
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const uint32_t h = (uint32_t)(x * 73 + y * 151 + 7) * 2654435761u;
      int32_t v = (int32_t)((h >> 24) & 15u) - 7;
      if (((h >> 8) & 31u) == 0) v -= 10;  // a tussock
      NAP[y * W + x] = (int8_t)v;
    }
  }
  inited = false;
  fullBG = true;
  tacc = 0;
  tick = 0;
  nS = 0;
  gw = 0;
  black = 0;
  mode = WORK;
  dest = 1;
  wi = 0;
  timer = 0;
  job = 0;
  pwS = -1;
  npS = -1;
  press = 0;
  last = 0;
  nearD = 1 << 30;
  dx = 0;
  dy = 0;
  dhx = 0;
  dhy = 4096;
  sw = 0;
  tx = 0;
  ty = 0;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(flockK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(flightK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(clingK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(gateK * 4096.0f)));
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &flockK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flightK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &clingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gateK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  setCount();
  setGap();
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

// The LEDs a body can reach. It is drawn out to 1.25 times its half axes over
// the heading's length (a heading part way through a turn is short, and the
// body it draws is larger), and the box round that ellipse, with a quarter
// LED to spare, is all that is tested, inside the 7 by 7 LEDs it is cut to.
static int32_t bx0, bx1, by0, by1;
static void reach(int32_t cx, int32_t cy, int32_t ux, int32_t uy, int32_t a, int32_t b) {
  bx0 = imax(0, (cx >> 8) - 3);
  bx1 = imin(W - 1, (cx >> 8) + 3);
  by0 = imax(0, (cy >> 8) - 3);
  by1 = imin(H - 1, (cy >> 8) + 3);
  const int32_t hl = isqrt(ux * ux + uy * uy);
  if (hl < 1024) return;
  const int32_t ax = (a * ux) >> 6, bx = (b * ux) >> 6;
  const int32_t ay = (a * uy) >> 6, by = (b * uy) >> 6;
  // the half extents in 16ths, 1.25 * 64 * 4096 = 327680
  const int32_t ex = ((isqrt(ax * ax + by * by) * 327680) / hl) / hl;
  const int32_t ey = ((isqrt(ay * ay + bx * bx) * 327680) / hl) / hl;
  const int32_t rx = (ex + 3) * 16 + 16;
  const int32_t ry = (ey + 3) * 16 + 16;
  bx0 = imax(bx0, (cx - 128 - rx) >> 8);
  bx1 = imin(bx1, (cx - 128 + rx) >> 8);
  by0 = imax(by0, (cy - 128 - ry) >> 8);
  by1 = imin(by1, (cy - 128 + ry) >> 8);
}

// a body's shadow, cast down and to the right
static void shadow(int32_t cx, int32_t cy, int32_t ux, int32_t uy, int32_t a, int32_t b) {
  const int32_t ia = 65536 / a;
  const int32_t ib = 65536 / b;
  cx += 205;
  cy += 256;
  reach(cx, cy, ux, uy, a, b);
  const int32_t qx0 = ((bx0 << 8) + 128 - cx) >> 4;
  for (int32_t y = by0; y <= by1; y++) {
    const int32_t qy = ((y << 8) + 128 - cy) >> 4;
    // along and across the body, a step of 16 in qx at a time
    int32_t al = qx0 * ux + qy * uy;
    int32_t ac = qy * ux - qx0 * uy;
    uint8_t* px = FB + (y * W + bx0) * 3;
    for (int32_t x = bx0; x <= bx1; x++, px += 3, al += ux << 4, ac -= uy << 4) {
      const int32_t u = ((al >> 12) * ia) >> 8;
      const int32_t v = ((ac >> 12) * ib) >> 8;
      // outside the rim alpha is 0 and the LED keeps its colour: no branch to guess
      const int32_t alpha = BODY[imin((u * u + v * v) >> 9, 255)];
      const int32_t f = 256 - ((alpha * 120) >> 8);
      px[0] = (uint8_t)((px[0] * f) >> 8);
      px[1] = (uint8_t)((px[1] * f) >> 8);
      px[2] = (uint8_t)((px[2] * f) >> 8);
    }
  }
}

// a body lit from the upper left, white on its front part when front is set
// inlined where it is called, so a sheep's copy loses the dog's white front
static inline __attribute__((always_inline)) void body(int32_t cx, int32_t cy, int32_t ux, int32_t uy, int32_t a, int32_t b, int32_t cr, int32_t cg, int32_t cb, bool front) {
  const int32_t ia = 65536 / a;
  const int32_t ib = 65536 / b;
  reach(cx, cy, ux, uy, a, b);
  const int32_t qx0 = ((bx0 << 8) + 128 - cx) >> 4;
  for (int32_t y = by0; y <= by1; y++) {
    const int32_t qy = ((y << 8) + 128 - cy) >> 4;
    int32_t al = qx0 * ux + qy * uy;
    int32_t ac = qy * ux - qx0 * uy;
    int32_t qx = qx0;
    uint8_t* px = FB + (y * W + bx0) * 3;
    for (int32_t x = bx0; x <= bx1; x++, px += 3, qx += 16, al += ux << 4, ac -= uy << 4) {
      const int32_t u = ((al >> 12) * ia) >> 8;
      const int32_t v = ((ac >> 12) * ib) >> 8;
      const int32_t alpha = BODY[imin((u * u + v * v) >> 9, 255)];
      const int32_t lt = 236 - (((qx + qy) * 3) >> 1);
      int32_t r = cr;
      int32_t g = cg;
      int32_t bb = cb;
      if (front && u > 70) {
        r = 226;
        g = 224;
        bb = 214;
      }
      r = (r * lt) >> 8;
      g = (g * lt) >> 8;
      bb = (bb * lt) >> 8;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bb > 255) bb = 255;
      px[0] = (uint8_t)(px[0] + (((r - px[0]) * alpha) >> 8));
      px[1] = (uint8_t)(px[1] + (((g - px[1]) * alpha) >> 8));
      px[2] = (uint8_t)(px[2] + (((bb - px[2]) * alpha) >> 8));
    }
  }
}

// a head, a small dark disc: nothing of it lies 22 16ths out
static void head(int32_t cx, int32_t cy, int32_t cr, int32_t cg, int32_t cb) {
  const int32_t x0 = imax(imax(0, (cx >> 8) - 2), (cx - 128 - 368) >> 8);
  const int32_t x1 = imin(imin(W - 1, (cx >> 8) + 2), (cx - 128 + 368) >> 8);
  const int32_t y0 = imax(imax(0, (cy >> 8) - 2), (cy - 128 - 368) >> 8);
  const int32_t y1 = imin(imin(H - 1, (cy >> 8) + 2), (cy - 128 + 368) >> 8);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t qy = ((y << 8) + 128 - cy) >> 4;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t qx = ((x << 8) + 128 - cx) >> 4;
      const int32_t alpha = HEAD[imin((qx * qx + qy * qy) >> 2, 127)];
      uint8_t* px = FB + (y * W + x) * 3;
      px[0] = (uint8_t)(px[0] + (((cr - px[0]) * alpha) >> 8));
      px[1] = (uint8_t)(px[1] + (((cg - px[1]) * alpha) >> 8));
      px[2] = (uint8_t)(px[2] + (((cb - px[2]) * alpha) >> 8));
    }
  }
}

// the grass, bilinear between the 2 by 2 cells, with its nap, the stones and
// their shadow, into the kept field: the LEDs of row y whose bits are set
// a heading at full length in NX, NY, or straight across if there is none
static int32_t QX[MAXS], QY[MAXS];
static void whole(int32_t x, int32_t y) {
  if (unit(x, y) == 0) {
    NX = 4096;
    NY = 0;
  }
}

static void paintRow(int32_t y, uint32_t lo, uint32_t hi) {
  const uint8_t* const wo = WO + y * W;
  const uint8_t* const sh = SH + y * W;
  const int8_t* const nap = NAP + y * W;
  uint8_t* const row = BG + y * W * 3;
  int32_t r0 = (y - 1) >> 1;
  int32_t r1 = r0 + 1;
  if (r0 < 0) r0 = 0;
  if (r1 > 63) r1 = 63;
  const int32_t fy = (y & 1) ? 64 : 192;
  const uint8_t* const g0 = G + r0 * 32;
  const uint8_t* const g1 = G + r1 * 32;
  for (int32_t half = 0; half < 2; half++) {
    uint32_t m = half ? hi : lo;
    while (m != 0) {
      const int32_t x = (half << 5) + __builtin_ctz(m);
      m &= m - 1;
      uint8_t* const px = row + x * 3;
      const int32_t s = wo[x];
      if (s >= 240) {
        // the gate's weathered wood, its top rail lit
        const int32_t wd = (s - 240) * 6;
        px[0] = (uint8_t)(118 + wd);
        px[1] = (uint8_t)(84 + wd);
        px[2] = (uint8_t)(52 + (wd >> 1));
        continue;
      }
      if (s > 64) {
        px[0] = (uint8_t)s;
        px[1] = (uint8_t)(s - 6);
        px[2] = (uint8_t)(s - 22);
        continue;
      }
      int32_t c0 = (x - 1) >> 1;
      int32_t c1 = c0 + 1;
      if (c0 < 0) c0 = 0;
      if (c1 > 31) c1 = 31;
      const int32_t fx = (x & 1) ? 64 : 192;
      const int32_t a = g0[c0] * (256 - fx) + g0[c1] * fx;
      const int32_t b = g1[c0] * (256 - fx) + g1[c1] * fx;
      const int32_t L = (a * (256 - fy) + b * fy) >> 16;
      const int32_t nv = nap[x];
      const int32_t shv = sh[x] + 1;
      int32_t r = GR[L] + nv;
      int32_t gg = GG[L] + nv;
      int32_t bb = GB[L] + (nv >> 1);
      if (r < 0) r = 0;
      if (gg < 0) gg = 0;
      if (bb < 0) bb = 0;
      if (s != 0) {
        // the trodden dust of a gateway
        r += ((122 - r) * s) >> 6;
        gg += ((104 - gg) * s) >> 6;
        bb += ((72 - bb) * s) >> 6;
      }
      px[0] = (uint8_t)((r * shv) >> 8);
      px[1] = (uint8_t)((gg * shv) >> 8);
      px[2] = (uint8_t)((bb * shv) >> 8);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // the field, only where it changed, then the animals over a copy of it
  if (fullBG) {
    fullBG = false;
    for (int32_t r = 0; r < 64; r++) DM[r] = 0;
    for (int32_t y = 0; y < H; y++) paintRow(y, 0xFFFFFFFFu, 0xFFFFFFFFu);
  } else {
    for (int32_t r = 0; r < 64; r++) {
      uint32_t m = DM[r];
      if (m == 0) continue;
      DM[r] = 0;
      // cell c colours LEDs 2c-1 to 2c+2 across and the same rows down
      uint32_t lo = 0, hi = 0;
      if (m == 0xFFFFFFFFu) {
        lo = 0xFFFFFFFFu;
        hi = 0xFFFFFFFFu;
      } else {
        while (m != 0) {
          const int32_t c = __builtin_ctz(m);
          m &= m - 1;
          const int32_t x0 = c == 0 ? 0 : 2 * c - 1;
          const int32_t x1 = c == 31 ? 63 : 2 * c + 2;
          for (int32_t x = x0; x <= x1; x++) {
            if (x < 32) lo |= 1u << x;
            else hi |= 1u << (x - 32);
          }
        }
      }
      const int32_t y0 = r == 0 ? 0 : 2 * r - 1;
      const int32_t y1 = r == 63 ? H - 1 : 2 * r + 2;
      for (int32_t y = y0; y <= y1; y++) paintRow(y, lo, hi);
    }
  }
  memcpy(FB, BG, W * H * 3);
  // each heading made whole again: one that turns right round shrinks through nothing on
  // the way, and a body drawn along it swells into a square with a white corner
  const int32_t n = nS;
  for (int32_t i = 0; i < n; i++) {
    whole(hx[i], hy[i]);
    QX[i] = NX;
    QY[i] = NY;
  }
  whole(dhx, dhy);
  const int32_t qdx = NX;
  const int32_t qdy = NY;
  for (int32_t i = 0; i < n; i++) shadow(sx[i], sy[i], QX[i], QY[i], SA, SB);
  shadow(dx, dy, qdx, qdy, DA, DB);
  for (int32_t i = 0; i < n; i++) {
    const int32_t qx = QX[i];
    const int32_t qy = QY[i];
    if (i == black) body(sx[i], sy[i], qx, qy, SA, SB, 70, 62, 58, false);
    else {
      const int32_t tn = tone[i];
      body(sx[i], sy[i], qx, qy, SA, SB, 228 + tn, 220 + tn, 194 + tn, false);
    }
    head(sx[i] + ((qx * 486) >> 12), sy[i] + ((qy * 486) >> 12), 30, 26, 24);
  }
  body(dx, dy, qdx, qdy, DA, DB, 34, 30, 30, true);
  head(dx + ((qdx * 590) >> 12), dy + ((qdy * 590) >> 12), 26, 22, 22);
  const uint8_t* px = FB;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, px += 3) PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
  PFCanvas::present();
}

}  // namespace Drove
