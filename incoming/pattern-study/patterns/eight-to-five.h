// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Eight to Five
// Author:  patternflow-lab
// Lineage: original, pattern round 627
// Twin:    incoming/pattern-study/patterns/eight-to-five.js (the JavaScript is the source of truth)
// Round:   627
//
// The device's copy of Eight to Five, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the step's ease
// and the grass, and takes 48 KB from the heap in one piece: the grass and the
// frame. A tick walks 96 players along their paths. A new set lays each
// section's shape, turns it, fits it and pairs the players with the spots, a
// few thousand operations once every ten seconds or so. A frame copies the
// grass and stamps a shadow, a jacket, a plume and, in a hold, a bell for each
// player. The first update() marches 720 ticks before the panel opens. No libm
// call runs after setup().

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

namespace EightToFive {
const char* NAME = "Eight to Five";
const char* const KNOB_LABELS[4] = {"Drill", "Sections", "Dress", "Interval"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 720;     // ticks marched before the panel opens: twelve seconds
constexpr int32_t NM = 96;       // players
constexpr int32_t BEAT = 30;     // ticks a count: 120 a minute
constexpr int32_t STEP = 640;    // the longest step a move asks for, Q8 LEDs
constexpr int32_t ML = 6, MH = 32;  // counts a move takes, at least and at most
constexpr int32_t BELL = 544;    // how far in front of the player the bell is held, Q8 LEDs

// the knobs' anchors at -1, 0 and 1
static const int32_t DSA[3] = {900, 1280, 1900};  // interval, Q8 LEDs
static const int32_t ERA[3] = {700, 100, 0};      // how far a player misses the spot, Q8 LEDs
static const int32_t LGA[3] = {768, 192, 0};      // how late a player starts, at most, Q8 counts
static const int32_t WBA[3] = {360, 40, 0};       // how far a set sways while it holds, Q8 LEDs
static const int32_t RTA[3] = {0, 0, 1700};       // how far a section wheels on its way, 4096 to the turn
static const int32_t FLA[3] = {230, 40, 0};       // the chance a section flanks, of 256

// jackets: red, white, gold, blue, violet; and their plumes
static const int32_t JK[15] = {214, 34, 40, 226, 222, 204, 236, 168, 36, 44, 86, 226, 140, 58, 200};
static const int32_t PL[15] = {255, 250, 240, 224, 30, 40, 255, 250, 240, 255, 250, 240, 255, 250, 240};

float drillK = 0.0f, sectionsK = 2.0f, dressK = 0.0f, intervalK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t EZ[BEAT + 1];
static bool tablesBuilt = false;
static uint8_t* BG = nullptr;  // the grass
static uint8_t* FB = nullptr;  // the frame

static int32_t X[NM], Y[NM];    // where each player is, Q8 LEDs
static int32_t X0[NM], Y0[NM];  // where the move began
static int32_t TX[NM], TY[NM];  // the spot
static int32_t RX[NM], RY[NM];  // in a wheel, the spot from the section's middle, turned back
static int32_t EX[NM], EY[NM];  // how far the player misses
static int32_t DL[NM];          // ticks late
static uint8_t SC[NM];          // which section the player marches in
static uint32_t SE[5];          // each section's generator seed for this set
static int32_t PM[5];           // which band of the field each section takes
static int32_t MD[5];           // how each section moves: 0 straight, 1 wheel, 2 across first, 3 up first
static int32_t BD[5];           // how far it wheels, signed, 4096 to the turn
static int32_t C0X[5], C0Y[5];  // the section's middle where the move begins
static int32_t C1X[5], C1Y[5];  // and where it ends
static int32_t LX[NM], LY[NM];  // a shape's spots, before turning
static int32_t GX[NM], GY[NM];  // the spots on the field
static int32_t Q[NM];           // which spot each player of the section walks to
static int32_t PX[NM], PY[NM];  // the players and the spots as the pairing sees them
static int32_t SX[NM], SY[NM];

static int32_t init = 0, acc = 0, ph = 0, pc = 0, mc = 8, hc = 8, lg = 0, ss = 0, sd = 0;
static int32_t ly = 0;  // how the sections share the field: 0 in bands, 1 in rows of two columns
static uint32_t tk = 0, rs = 1, gs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a hash of two lattice points and a salt, -127..127
static int32_t hsh(int32_t i, int32_t j, int32_t s) {
  uint32_t h = ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)j * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b9u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  h = h ^ (h >> 15);
  return (int32_t)(h % 255u) - 127;
}
static int32_t vn2(int32_t x, int32_t y, int32_t sh, int32_t sl) {
  const int32_t i = x >> sh, j = y >> sh, m = (1 << sh) - 1, fx = x & m, fy = y & m;
  const int32_t a = hsh(i, j, sl), b = hsh(i + 1, j, sl), c = hsh(i, j + 1, sl), d = hsh(i + 1, j + 1, sl);
  const int32_t u = a + (((b - a) * fx) >> sh), v = c + (((d - c) * fx) >> sh);
  return u + (((v - u) * fy) >> sh);
}

static void tables() {
  if (tablesBuilt) return;
  if (!BG) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)N * 3 * 2);
    if (!m) return;
    BG = m;
    FB = m + N * 3;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // a step within its count, Q8 ticks: quick off the heel, slow onto the toe
  for (int32_t f = 0; f <= BEAT; f++) EZ[f] = f * 256 - ((SIN[(f * 4096 / BEAT) & 4095] * 860) >> 14);
  // the grass: two mowing stripes a yard line apart, the lines, the sidelines
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      const int32_t st = (y >> 4) & 1;
      const int32_t n = vn2(x * 64, y * 64, 8, 7) + (vn2(x * 64, y * 64, 6, 11) >> 1);
      int32_t r = (st ? 34 : 30) + (n >> 4), g = (st ? 76 : 68) + (n >> 3), b = (st ? 34 : 30) + (n >> 4);
      if ((y & 15) == 0 || x == 0 || x == W - 1) {
        r = 124 + (n >> 4);
        g = 134 + (n >> 4);
        b = 120 + (n >> 4);
      }
      BG[o] = (uint8_t)r;
      BG[o + 1] = (uint8_t)g;
      BG[o + 2] = (uint8_t)b;
    }
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }
// a section's own generator, so a set can be drawn again at another interval
static inline uint32_t gnext() {
  uint32_t x = gs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  gs = x;
  return gs;
}
static inline int32_t gi(int32_t k) { return (int32_t)(((gnext() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

// the half length a region of half size rx by ry allows along the direction (c, s), Q14
static int32_t halfAlong(int32_t rx, int32_t ry, int32_t c, int32_t s) {
  int32_t h = 1 << 30;
  if (c != 0) h = imin(h, rx * 16384 / iabs(c));
  if (s != 0) h = imin(h, ry * 16384 / iabs(s));
  return h;
}

// lay m spots in a row of length (m - 1) * d centred on (u0, v0) along u, from index i
static void row(int32_t i, int32_t m, int32_t d, int32_t u0, int32_t v0) {
  for (int32_t j = 0; j < m; j++) {
    LX[i + j] = u0 + (((2 * j - (m - 1)) * d) >> 1);
    LY[i + j] = v0;
  }
}

// one section's shape, n spots in LX, LY around the origin
static void shape(int32_t ty, int32_t n, int32_t d, int32_t hu, int32_t hv) {
  if (ty <= 2) {
    // lines, blocks and staircases: ranks along u
    int32_t cap;
    if (ty == 0) cap = (2 * hu * (190 + gi(67)) / 256) / d + 1;
    else if (ty == 1) cap = isqrt(n * hu / (hv > 0 ? hv : 1)) + gi(3) - 1;
    else cap = 4 + gi(4);
    const int32_t lim = 2 * hu / d + 1;
    if (cap > lim) cap = lim;
    if (cap < 2) cap = 2;
    if (cap > n) cap = n;
    const int32_t R = (n + cap - 1) / cap;
    const int32_t stag = ty == 2 ? (gi(2) ? d : -d) : 0;
    int32_t i = 0;
    for (int32_t k = 0; k < R; k++) {
      const int32_t m = imin(cap, n - i);
      const int32_t off = 2 * k - (R - 1);
      row(i, m, d, (off * stag) >> 1, (off * d) >> 1);
      i += m;
    }
    return;
  }
  if (ty == 3) {
    // a wedge: nested chevrons, the point to the front
    const int32_t al = 300 + gi(260);
    const int32_t sa = SIN[al], ca = COS(al);
    int32_t i = 0, k = 0;
    while (i < n) {
      const int32_t ay = -(hv * 2 / 3) + ((k * d * 5) >> 2);
      LX[i] = 0;
      LY[i] = ay;
      i++;
      for (int32_t j = 1; i < n; j++) {
        const int32_t lx = (j * d * sa) >> 14, ly = (j * d * ca) >> 14;
        if (lx > hu || ay + ly > hv) break;
        LX[i] = -lx;
        LY[i] = ay + ly;
        i++;
        if (i >= n) break;
        LX[i] = lx;
        LY[i] = ay + ly;
        i++;
      }
      k++;
      if (k > 12) {
        while (i < n) {
          LX[i] = 0;
          LY[i] = 0;
          i++;
        }
      }
    }
    return;
  }
  if (ty == 4) {
    // a box, and boxes inside it
    const int32_t f = 160 + gi(80);
    int32_t a = (2 * hu * f) >> 8, b = (2 * hv * f) >> 8;
    int32_t i = 0;
    while (i < n) {
      if (a < d || b < d) {
        row(i, n - i, d, 0, 0);
        return;
      }
      const int32_t P = 2 * (a + b);
      const int32_t cap = imax(1, P / d);
      const int32_t m = imin(cap, n - i);
      for (int32_t j = 0; j < m; j++) {
        int32_t q = j * P / m;
        int32_t lx, ly;
        if (q < a) {
          lx = -(a >> 1) + q;
          ly = -(b >> 1);
        } else if ((q -= a) < b) {
          lx = a >> 1;
          ly = -(b >> 1) + q;
        } else if ((q -= b) < a) {
          lx = (a >> 1) - q;
          ly = b >> 1;
        } else {
          q -= a;
          lx = -(a >> 1);
          ly = (b >> 1) - q;
        }
        LX[i + j] = lx;
        LY[i + j] = ly;
      }
      i += m;
      a -= 2 * d;
      b -= 2 * d;
    }
    return;
  }
  if (ty == 5 || ty == 6) {
    // an arc or a ring, with more inside it. The rings close up, to six tenths of an
    // interval, until everyone has a place on one; one may stand in the middle
    const int32_t r0 = imin(hu, hv);
    int32_t R0 = (r0 * (200 + gi(56))) >> 8;
    const int32_t span = ty == 5 ? 1500 + gi(1700) : 4096;
    const int32_t a0 = gi(4096);
    int32_t dd = d;
    for (int32_t it = 0; it < 16; it++) {
      int32_t tot = 1;
      for (int32_t R = R0; R >= dd; R -= dd) {
        const int32_t arc = R * span / 652;
        tot += ty == 5 ? arc / dd + 1 : imax(1, arc / dd);
      }
      if (tot >= n) break;
      // and if they are still too many the outer ring grows, and the set spills out of its part of the field
      if (it < 4) dd -= d / 10;
      else R0 += dd;
    }
    int32_t i = 0, k = 0;
    for (int32_t R = R0; i < n && R >= dd; R -= dd, k++) {
      const int32_t arc = R * span / 652;
      const int32_t cap = ty == 5 ? arc / dd + 1 : imax(1, arc / dd);
      const int32_t m = imin(cap, n - i);
      for (int32_t j = 0; j < m; j++) {
        int32_t a;
        if (ty == 6) a = (a0 + k * 300 + j * 4096 / m) & 4095;
        else a = (a0 + (2 * j - (m - 1)) * (dd * 652 / R) / 2) & 4095;
        LX[i + j] = (R * COS(a)) >> 14;
        LY[i + j] = (R * SIN[a]) >> 14;
      }
      i += m;
    }
    // whoever is still without a place stands at the middle, half an interval apart
    const int32_t m = n - i;
    if (m > 0) {
      const int32_t c = isqrt(m - 1) + 1;
      for (int32_t j = 0; j < m; j++) {
        LX[i + j] = ((2 * (j % c) - (c - 1)) * dd) >> 2;
        LY[i + j] = ((2 * (j / c) - (c - 1)) * dd) >> 2;
      }
    }
    return;
  }
  if (ty == 7) {
    // a spiral from the middle out, its arms a little more than an interval apart
    const int32_t dir = gi(2) ? 1 : -1;
    const int32_t b = (d * 340) >> 8;
    int32_t th = gi(4096) << 4, r = (d * 3) >> 2;
    const int32_t t0 = th;
    for (int32_t i = 0; i < n; i++) {
      const int32_t a = (th >> 4) & 4095;
      LX[i] = (r * COS(a)) >> 14;
      LY[i] = (dir * r * SIN[a]) >> 14;
      th += d * 652 * 16 / r;
      r = ((d * 3) >> 2) + (th - t0) * b / 65536;
    }
    return;
  }
  // waves: ranks of the same sine
  int32_t cap = (2 * hu * (200 + gi(56)) / 256) / d + 1;
  if (cap > n) cap = n;
  if (cap < 2) cap = 2;
  const int32_t R = (n + cap - 1) / cap;
  int32_t A = hv - (((R + 1) * d) >> 1);
  const int32_t amax = (hu * 3) >> 2;
  if (A > amax) A = amax;
  if (A < d) A = d;
  const int32_t lam = 2 * hu * 256 / (256 + gi(256));
  const int32_t ph0 = gi(4096);
  int32_t i = 0;
  for (int32_t k = 0; k < R; k++) {
    const int32_t m = imin(cap, n - i);
    for (int32_t j = 0; j < m; j++) {
      const int32_t u = ((2 * j - (m - 1)) * d) >> 1;
      const int32_t a = (ph0 + u * 4096 / lam) & 4095;
      LX[i + j] = u;
      LY[i + j] = (((2 * k - (R - 1)) * d) >> 1) + ((A * SIN[a]) >> 14);
    }
    i += m;
  }
}

static inline int32_t dist(int32_t dx, int32_t dy) { return isqrt((dx >> 2) * (dx >> 2) + (dy >> 2) * (dy >> 2)) << 2; }

// draw the next set: fresh, or the same set again at a new interval
static void newSet(bool fresh) {
  const int32_t S = 1 + ((k2 + 128) >> 8);
  const int32_t d = at3(DSA, k4);
  const int32_t pcur = (k1 + 256) >> 1;
  if (fresh || S != ss) {
    for (int32_t j = 0; j < S; j++) SE[j] = rnd() | 1u;
    // one set in three the sections change places on the field, and they cross to get there
    if (S != ss || rndi(3) == 0) {
      for (int32_t j = 0; j < S; j++) PM[j] = j;
      for (int32_t j = S - 1; j > 0; j--) {
        const int32_t t = rndi(j + 1), v = PM[j];
        PM[j] = PM[t];
        PM[t] = v;
      }
      ly = S > 1 ? rndi(2) : 0;
    }
    const int32_t fl = at3(FLA, k1), rt = at3(RTA, k1);
    for (int32_t j = 0; j < S; j++) {
      if (rndi(256) < fl) {
        MD[j] = 2 + rndi(2);
        BD[j] = 0;
      } else {
        MD[j] = rt > 0 ? 1 : 0;
        const int32_t a = (rt * (192 + rndi(65))) >> 8;
        BD[j] = rndi(2) ? a : -a;
      }
    }
  }
  ss = S;
  sd = d;
  const int32_t E = at3(ERA, k3), L = at3(LGA, k3);
  const int32_t bandH = H * 256 / S;
  for (int32_t j = 0; j < S; j++) {
    const int32_t a0 = j * NM / S, a1 = (j + 1) * NM / S, n = a1 - a0;
    gs = SE[j];
    const bool curvy = gi(256) < pcur;
    const int32_t ty = curvy ? 5 + gi(4) : gi(5);
    const int32_t rot = curvy ? gi(4096) : gi(8) << 9;
    const int32_t c = COS(rot), sn = SIN[rot];
    // the part of the field the section takes: a band across it, or a column of a row
    const int32_t b = PM[j];
    int32_t x0r = 0, x1r = W * 256, y0 = b * bandH, y1 = y0 + bandH;
    if (ly == 1) {
      const int32_t odd = S & 1, rh = H * 256 / ((S + 1) >> 1);
      if (odd && b == 0) {
        y0 = 0;
        y1 = rh;
      } else {
        const int32_t b2 = b - odd, rw = (b2 >> 1) + odd;
        x0r = (b2 & 1) * (W * 128);
        x1r = x0r + W * 128;
        y0 = rw * rh;
        y1 = y0 + rh;
      }
    }
    const int32_t rh2 = y1 - y0;
    const int32_t rx = ((x1r - x0r) >> 1) - 4 * 256, ry = (rh2 >> 1) - 384;
    const int32_t cx = ((x0r + x1r) >> 1) + gi(1025) - 512;
    const int32_t cy = y0 + (rh2 >> 1) + gi((rh2 >> 3) + 1) - (rh2 >> 4);
    const int32_t hu = halfAlong(rx, ry, c, sn), hv = halfAlong(rx, ry, -sn, c);
    shape(ty, n, d, hu, hv);
    // turn it, then fit it to its band and the field
    int32_t x0 = 1 << 30, x1 = -(1 << 30), yy0 = 1 << 30, yy1 = -(1 << 30);
    for (int32_t i = 0; i < n; i++) {
      const int32_t lx = LX[i], ly = LY[i];
      const int32_t gx = (lx * c - ly * sn) >> 14, gy = (lx * sn + ly * c) >> 14;
      GX[i] = gx;
      GY[i] = gy;
      if (gx < x0) x0 = gx;
      if (gx > x1) x1 = gx;
      if (gy < yy0) yy0 = gy;
      if (gy > yy1) yy1 = gy;
    }
    const int32_t slack = S > 1 ? d >> 1 : 0;
    int32_t ax0 = x0r + 384 - slack, ax1 = x1r - 384 + slack;
    if (ax0 < 3 * 256) ax0 = 3 * 256;
    if (ax1 > (W - 4) * 256) ax1 = (W - 4) * 256;
    int32_t ay0 = y0 + 384 - slack, ay1 = y1 - 384 + slack;
    if (ay0 < 3 * 256) ay0 = 3 * 256;
    if (ay1 > (H - 4) * 256) ay1 = (H - 4) * 256;
    int32_t sc = 256;
    if (x1 - x0 > ax1 - ax0) sc = imin(sc, (ax1 - ax0) * 256 / (x1 - x0));
    if (yy1 - yy0 > ay1 - ay0) sc = imin(sc, (ay1 - ay0) * 256 / (yy1 - yy0));
    if (sc < 168) sc = 168;  // squeezed any closer the players would stand on each other; let it spill instead
    const int32_t mx = (x0 + x1) >> 1, my = (yy0 + yy1) >> 1;
    int32_t ox = cx, oy = cy;
    const int32_t hw = ((x1 - x0) * sc) >> 9, hh = ((yy1 - yy0) * sc) >> 9;
    if (ox - hw < ax0) ox = ax0 + hw;
    if (ox + hw > ax1) ox = ax1 - hw;
    if (oy - hh < ay0) oy = ay0 + hh;
    if (oy + hh > ay1) oy = ay1 - hh;
    if (ox - hw < 3 * 256) ox = 3 * 256 + hw;
    if (ox + hw > (W - 4) * 256) ox = (W - 4) * 256 - hw;
    if (oy - hh < 3 * 256) oy = 3 * 256 + hh;
    if (oy + hh > (H - 4) * 256) oy = (H - 4) * 256 - hh;
    for (int32_t i = 0; i < n; i++) {
      GX[i] = ox + (((GX[i] - mx) * sc) >> 8);
      GY[i] = oy + (((GY[i] - my) * sc) >> 8);
    }
    // pair players with spots in the order the shape was laid, forwards or backwards,
    // whichever walks less, so neighbours stay neighbours through the move; then swap
    // any two whose walks cross, so no two walk through each other. A wheeling section
    // is paired as it will see itself, around its middle and turned back by the wheel
    const bool wh = MD[j] == 1;
    int32_t c0x = 0, c0y = 0, c1x = 0, c1y = 0;
    for (int32_t i = 0; i < n; i++) {
      c0x += X[a0 + i];
      c0y += Y[a0 + i];
      c1x += GX[i];
      c1y += GY[i];
    }
    c0x /= n;
    c0y /= n;
    c1x /= n;
    c1y /= n;
    C0X[j] = c0x;
    C0Y[j] = c0y;
    C1X[j] = c1x;
    C1Y[j] = c1y;
    const int32_t wc = COS(BD[j]), ws = SIN[BD[j] & 4095];
    for (int32_t i = 0; i < n; i++) {
      const int32_t p = a0 + i;
      if (wh) {
        const int32_t vx = GX[i] - c1x, vy = GY[i] - c1y;
        PX[i] = X[p] - c0x;
        PY[i] = Y[p] - c0y;
        SX[i] = (vx * wc + vy * ws) >> 14;
        SY[i] = (vy * wc - vx * ws) >> 14;
      } else {
        PX[i] = X[p];
        PY[i] = Y[p];
        SX[i] = GX[i];
        SY[i] = GY[i];
      }
    }
    int32_t fw = 0, bw = 0;
    for (int32_t i = 0; i < n; i++) {
      SC[a0 + i] = (uint8_t)j;
      fw += iabs(SX[i] - PX[i]) + iabs(SY[i] - PY[i]);
      bw += iabs(SX[n - 1 - i] - PX[i]) + iabs(SY[n - 1 - i] - PY[i]);
    }
    for (int32_t i = 0; i < n; i++) Q[i] = bw < fw ? n - 1 - i : i;
    for (int32_t pass = 0; pass < 3; pass++) {
      int32_t swaps = 0;
      for (int32_t a = 0; a < n; a++) {
        const int32_t xa = PX[a] >> 4, ya = PY[a] >> 4;
        for (int32_t bb = a + 1; bb < n; bb++) {
          const int32_t xb = PX[bb] >> 4, yb = PY[bb] >> 4;
          const int32_t qa = Q[a], qb = Q[bb];
          const int32_t ax = SX[qa] >> 4, ay = SY[qa] >> 4, bx = SX[qb] >> 4, by = SY[qb] >> 4;
          const int32_t now = (ax - xa) * (ax - xa) + (ay - ya) * (ay - ya) + (bx - xb) * (bx - xb) + (by - yb) * (by - yb);
          const int32_t sw = (bx - xa) * (bx - xa) + (by - ya) * (by - ya) + (ax - xb) * (ax - xb) + (ay - yb) * (ay - yb);
          if (sw < now) {
            Q[a] = qb;
            Q[bb] = qa;
            swaps++;
          }
        }
      }
      if (swaps == 0) break;
    }
    for (int32_t i = 0; i < n; i++) {
      const int32_t p = a0 + i, q = Q[i];
      EX[p] = E > 0 ? rndi(2 * E + 1) - E : 0;
      EY[p] = E > 0 ? rndi(2 * E + 1) - E : 0;
      int32_t tx = GX[q] + EX[p], ty2 = GY[q] + EY[p];
      if (tx < 2 * 256) tx = 2 * 256;
      if (tx > (W - 3) * 256) tx = (W - 3) * 256;
      if (ty2 < 2 * 256) ty2 = 2 * 256;
      if (ty2 > (H - 3) * 256) ty2 = (H - 3) * 256;
      TX[p] = tx;
      TY[p] = ty2;
      const int32_t vx = tx - c1x, vy = ty2 - c1y;
      RX[p] = (vx * wc + vy * ws) >> 14;
      RY[p] = (vy * wc - vx * ws) >> 14;
      DL[p] = L > 0 ? (rndi(L + 1) * BEAT) >> 8 : 0;
    }
  }
  // the move: as many counts as the longest walk needs at a full step
  int32_t far = 0, lgm = 0;
  for (int32_t p = 0; p < NM; p++) {
    X0[p] = X[p];
    Y0[p] = Y[p];
    const int32_t j = SC[p];
    const int32_t dx = TX[p] - X[p], dy = TY[p] - Y[p];
    const int32_t md = MD[j];
    int32_t len;
    if (md >= 2) len = iabs(dx) + iabs(dy);
    else if (md == 1) {
      // a wheel: the middle's walk, the change of shape, and the arc the player swings through
      const int32_t ox = X[p] - C0X[j], oy = Y[p] - C0Y[j];
      const int32_t r0 = dist(ox, oy), r1 = dist(RX[p], RY[p]);
      len = dist(C1X[j] - C0X[j], C1Y[j] - C0Y[j]) + dist(RX[p] - ox, RY[p] - oy);
      len += ((r0 + r1) >> 1) * iabs(BD[j]) / 652;
    } else len = dist(dx, dy);
    if (len > far) far = len;
    if (DL[p] > lgm) lgm = DL[p];
  }
  int32_t m = (far + STEP - 1) / STEP;
  m = (m + 1) & ~1;
  mc = m < ML ? ML : m > MH ? MH : m;
  lg = lgm;
  hc = 6 + rndi(3) * 2;
  ph = 0;
  pc = 0;
}

static void tick() {
  tk++;
  pc++;
  if (ph == 0) {
    const int32_t T = mc * BEAT;
    for (int32_t p = 0; p < NM; p++) {
      const int32_t tm = pc - DL[p];
      int32_t t;
      if (tm <= 0) t = 0;
      else if (tm >= T) t = 4096;
      else {
        const int32_t c = tm / BEAT, f = tm - c * BEAT;
        t = (c * BEAT * 256 + EZ[f]) * 16 / T;
      }
      const int32_t j = SC[p], md = MD[j];
      const int32_t x0 = X0[p], y0 = Y0[p], tx = TX[p], ty = TY[p];
      int32_t nx, ny;
      if (md == 1) {
        // the section turns about its walking middle while its shape changes
        const int32_t a = ((BD[j] * t) >> 12) & 4095, ca = COS(a), sa = SIN[a];
        const int32_t o0x = x0 - C0X[j], o0y = y0 - C0Y[j];
        const int32_t ox = o0x + (((RX[p] - o0x) * t) >> 12), oy = o0y + (((RY[p] - o0y) * t) >> 12);
        const int32_t cx = C0X[j] + (((C1X[j] - C0X[j]) * t) >> 12), cy = C0Y[j] + (((C1Y[j] - C0Y[j]) * t) >> 12);
        nx = cx + ((ox * ca - oy * sa) >> 14);
        ny = cy + ((ox * sa + oy * ca) >> 14);
      } else if (md >= 2) {
        const int32_t dx = tx - x0, dy = ty - y0, adx = iabs(dx), ady = iabs(dy);
        const int32_t tr = ((adx + ady) * t) >> 12;
        if (md == 2) {
          if (tr <= adx) {
            nx = x0 + (dx < 0 ? -tr : tr);
            ny = y0;
          } else {
            nx = tx;
            ny = y0 + (dy < 0 ? adx - tr : tr - adx);
          }
        } else if (tr <= ady) {
          ny = y0 + (dy < 0 ? -tr : tr);
          nx = x0;
        } else {
          ny = ty;
          nx = x0 + (dx < 0 ? ady - tr : tr - ady);
        }
      } else {
        nx = x0 + (((tx - x0) * t) >> 12);
        ny = y0 + (((ty - y0) * t) >> 12);
      }
      X[p] = nx;
      Y[p] = ny;
    }
    if (pc >= T + lg) {
      ph = 1;
      pc = 0;
    }
  } else {
    const int32_t wb = at3(WBA, k3);
    for (int32_t p = 0; p < NM; p++) {
      int32_t x = TX[p], y = TY[p];
      if (wb > 0) {
        const int32_t a = (int32_t)((tk * 5u + (uint32_t)p * 977u) & 4095u);
        x += (wb * SIN[a]) >> 14;
        y += (wb * SIN[(a * 2 + 700) & 4095]) >> 15;
      }
      X[p] = x;
      Y[p] = y;
    }
    if (pc >= hc * BEAT) newSet(true);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &drillK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sectionsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dressK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &intervalK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !BG) return;
  k1 = knob256(drillK, -256, 256);
  k2 = knob256(sectionsK, 0, 1024);
  k3 = knob256(dressK, -256, 256);
  k4 = knob256(intervalK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t p = 0; p < NM; p++) {
      X[p] = (8 + rndi(48)) << 8;
      Y[p] = (8 + rndi(112)) << 8;
    }
    newSet(true);
    for (int32_t p = 0; p < NM; p++) {
      X[p] = TX[p];
      Y[p] = TY[p];
    }
    ph = 1;
    pc = rndi(hc * BEAT);
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
    // and on to a second before the band lands, so the panel opens on a set coming together
    while (ph != 0 || pc < mc * BEAT + lg - 60) tick();
  }
  const int32_t S = 1 + ((k2 + 128) >> 8), d = at3(DSA, k4);
  if (S != ss) newSet(true);
  else if (iabs(d - sd) * 16 > sd) newSet(false);
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// lay a patch hw LEDs wide and two deep, centred on (x, y), Q8, over the frame:
// k 0 darkens it by a, else paints it
static void splat(int32_t x, int32_t y, int32_t hw, int32_t r, int32_t g, int32_t b, int32_t a, int32_t k) {
  const int32_t xl = x - hw * 128, yt = y - 256;
  const int32_t ix = xl >> 8, iy = yt >> 8, fx = xl & 255, fy = yt & 255;
  for (int32_t j = 0; j < 3; j++) {
    const int32_t yy = iy + j;
    if (yy < 0 || yy >= H) continue;
    const int32_t cy = j == 0 ? 256 - fy : j == 1 ? 256 : fy;
    if (cy == 0) continue;
    for (int32_t i = 0; i <= hw; i++) {
      const int32_t xx = ix + i;
      if (xx < 0 || xx >= W) continue;
      const int32_t cx = i == 0 ? 256 - fx : i < hw ? 256 : fx;
      const int32_t w = (((cx * cy) >> 8) * a) >> 8;
      if (w == 0) continue;
      uint8_t* F = FB + (yy * W + xx) * 3;
      if (k == 0) {
        F[0] = (uint8_t)(F[0] - ((F[0] * w) >> 8));
        F[1] = (uint8_t)(F[1] - ((F[1] * w) >> 8));
        F[2] = (uint8_t)(F[2] - ((F[2] * w) >> 8));
      } else {
        F[0] = (uint8_t)(F[0] + (((r - F[0]) * w) >> 8));
        F[1] = (uint8_t)(F[1] + (((g - F[1]) * w) >> 8));
        F[2] = (uint8_t)(F[2] + (((b - F[2]) * w) >> 8));
      }
    }
  }
}

static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* F = FB + (y * W + x) * 3;
  F[0] = (uint8_t)r;
  F[1] = (uint8_t)g;
  F[2] = (uint8_t)b;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !BG) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memcpy(FB, BG, (size_t)N * 3);
  // shadows to the lower right
  for (int32_t p = 0; p < NM; p++) splat(X[p] + 256, Y[p] + 320, 3, 0, 0, 0, 210, 0);
  // jackets
  for (int32_t p = 0; p < NM; p++) {
    const int32_t j = SC[p];
    splat(X[p], Y[p], 3, JK[j * 3], JK[j * 3 + 1], JK[j * 3 + 2], 256, 1);
  }
  // count, and how far into it: the plume bobs from one foot to the other
  const int32_t cnt = pc / BEAT;
  const bool hold = ph == 1;
  const int32_t glint = (int32_t)((tk * 3u) & 511u);
  for (int32_t p = 0; p < NM; p++) {
    const int32_t j = SC[p];
    const bool late = !hold && pc < DL[p];
    const int32_t ft = ((pc - (hold ? 0 : DL[p])) / BEAT) & 1;
    const int32_t px = (X[p] - 128) >> 8, py = (Y[p] - 128) >> 8;
    put(px + (late ? 0 : ft), py, PL[j * 3], PL[j * 3 + 1], PL[j * 3 + 2]);
    const int32_t hx = (X[p] - BELL) >> 8, hy = Y[p] >> 8;
    if (hold) {
      int32_t r = 255, g = 206, b = 78;
      const int32_t gd = iabs(((hx + hy) * 2) - glint + 64);
      if (cnt == 0) {
        r = 255;
        g = 250;
        b = 214;
        put(hx - 1, hy, 255, 236, 150);
      } else if (gd < 10) {
        g += (250 - g) * (10 - gd) / 10;
        b += (220 - b) * (10 - gd) / 10;
      }
      put(hx, hy, r, g, b);
    }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, FB[o], FB[o + 1], FB[o + 2]);
  }
  PFCanvas::present();
}
}  // namespace EightToFive
