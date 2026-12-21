// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wax Resist
// Author:  patternflow-lab
// Lineage: original, pattern round 443; wax-resist dyeing (batik), with its crackle and discharge baths
// Twin:    incoming/pattern-study/patterns/wax-resist.js (the JavaScript is the source of truth)
//
// The device's copy of Wax Resist, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. The cloth is three bytes an LED (24 KB), the wax a byte (8 KB) and
// its cracks a byte (8 KB), and the frame is 24 KB more, all four allocated
// once in setup(). A step ages the fresh wax and cracks in one pass over the
// 8192 LEDs, stamps at most one motif (a box of 51 by 51 LEDs at the largest,
// each LED tested against the stamp's shape with a few multiplies and one
// division), and a rising bath dyes at most three rows. The bleach reads the
// field's test once an LED for three rows a step; deciding which side of the
// field is darker reads every other LED of every other row once a set. A
// frame is one pass over the LEDs with a dozen multiplies each. Before the
// first frame the cloth goes through three sets of baths, about 4100 steps at
// the opening and 6700 with five baths, so the panel opens on a dyed cloth.
// setup() builds the sine and smoothstep tables; no libm call runs after it,
// and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WaxResist {
const char* NAME = "Wax Resist";
const char* const KNOB_LABELS[4] = {"Motif", "Baths", "Crackle", "Spread"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int MAXP = 160;        // lattice points
constexpr int MAXC = 64;         // crack tips
constexpr int32_t STAMP = 3;     // steps between stamps
constexpr int32_t CRACK = 40;    // steps the cracks run
constexpr int32_t UP = 70;       // steps the bath rises
constexpr int32_t TOP = 16;
constexpr int32_t DOWN = 56;
constexpr int32_t DRY = 24;
constexpr int32_t DEPTH = H + 4;  // how high the bath's surface rises
constexpr int32_t HOLD = 420;     // steps the boiled cloth hangs

// the cloth before any dye
static const int32_t BASE[3] = {246, 236, 212};
// what a bleach bath leaves: a colour discharge, the bleach carrying a pale dye of its own
static const int32_t PALE[21] = {246, 236, 212, 250, 230, 146, 246, 198, 196, 196, 220, 248, 200, 238, 206, 222, 204, 242, 252, 212, 166};
constexpr int NPALE = 7;
// dyes as what they let through, out of 256: turmeric, madder, indigo, soga brown, leaf, rose, teal, logwood
static const int32_t DYE[24] = {250, 190, 60, 214, 82, 70, 60, 92, 176, 164, 106, 60, 112, 182, 100, 236, 128, 158, 70, 162, 172, 132, 70, 152};
constexpr int NDYE = 8;
// four dyes that sit well on each dye
static const int32_t FOLLOW[32] = {1, 2, 6, 3, 2, 3, 7, 3, 3, 1, 2, 3, 2, 3, 7, 2, 2, 3, 1, 2, 6, 7, 2, 6, 2, 1, 7, 2, 2, 3, 2, 3};
static const int32_t WAX[3] = {255, 222, 150};

constexpr int32_t PH_WAX = 0;
constexpr int32_t PH_CRACK = 1;
constexpr int32_t PH_BATH = 2;
constexpr int32_t PH_HOLD = 3;
constexpr int32_t PH_BLEACH = 4;

static int16_t SIN[4097];   // Q15, 4096 steps a turn and one more
static int16_t EASE[4097];  // smoothstep in Q12

static uint8_t* C = nullptr;    // the cloth's colour
static uint8_t* WX = nullptr;   // wax: 0 none, 170 settled, up to 255 just stamped
static uint8_t* CK = nullptr;   // a crack in the wax: 0 none, 60 old, up to 255 just opened
static uint8_t* OUT = nullptr;  // the finished frame

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t tick = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 0;
static int32_t wet[H];
static int32_t yl[W];
static int32_t LC[W];
// the lattice of this set
static int32_t np = 0;
static int32_t px[MAXP], py[MAXP], pj[MAXP];  // pj: size, out of 256
static int32_t cell = 22, petals = 4, turn = 1;
// the set's field, which the bleach divides: a diagonal half, a band, a medallion or a frame
static int32_t ft = 1, flip = 0, ox = 0, oy = 0, fa = 0, fy = 64, fh = 16, fw = 24;
static int32_t sweep = 0, baths = 2;
// crack tips
static int32_t nc = 0;
static int32_t cx[MAXC], cy[MAXC], ca[MAXC], cl[MAXC];
// the process
static int32_t phase = 0, pt = 0;
static int32_t level = 0;  // which wax of the set
static int32_t stamped = 0;
static int32_t kind = 0;  // 0 a dye bath, 1 the bleach brush, 2 boiling water
static int32_t dye = 0, lastDye = -1, firstDye = 0;
static int32_t tr[3] = {256, 256, 256};  // what this bath lets through, out of 256
static int32_t wl = 0;       // the bath's surface, rows from the bottom
static int32_t pale = 0;     // the colour of the last bleach
static int32_t applied = 0;  // rows the bath has reached
static int32_t lp1 = 0, lp2 = 0, sheen = 0, sets = 0;

float motifK = 0.0f, bathsK = 2.0f, crackleK = 0.0f, spreadK = 0.06f;  // where the Lab opens them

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
static inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t sin12(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cos12(int32_t a) { return SIN[(a + 1024) & 4095]; }

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  for (int32_t i = 0; i <= 4096; i++) EASE[i] = (int16_t)((((i * i) >> 12) * (12288 - 2 * i)) >> 12);
  if (!C) {
    C = (uint8_t*)PFMem::alloc(N * 3);
    WX = (uint8_t*)PFMem::alloc(N);
    CK = (uint8_t*)PFMem::alloc(N);
    OUT = (uint8_t*)PFMem::alloc(N * 3);
  }
  for (int p = 0; p < N * 3; p++) {
    C[p] = 0;
    OUT[p] = 0;
  }
  for (int p = 0; p < N; p++) {
    WX[p] = 0;
    CK[p] = 0;
  }
  for (int y = 0; y < H; y++) wet[y] = 0;
  inited = false;
  tacc = 0;
  tick = 0;
  np = 0;
  nc = 0;
  phase = 0;
  pt = 0;
  level = 0;
  stamped = 0;
  kind = 0;
  dye = 0;
  for (int i = 0; i < 3; i++) tr[i] = 256;
  lastDye = -1;
  firstDye = 0;
  wl = 0;
  pale = 0;
  applied = 0;
  lp1 = 0;
  lp2 = 0;
  sheen = 0;
  sets = 0;
  sweep = 0;
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(motifK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(bathsK * 4096.0f), 8192, 20480);
  k3V = clampI(PFMath::ifloor(crackleK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(spreadK * 4096.0f), -4096, 4096);
}

// a new lattice of motifs, half-drop, for the next set of baths
static void newSet() {
  baths = (k2V + 2048) >> 12;
  // the spread knob sets the cell, and each set strays up to a fifth from it
  const int32_t c0 = 22 + ((k4V * 12) >> 12);
  const int32_t c = c0 + (c0 * (rndInt(81) - 40)) / 200;
  cell = c;
  petals = rndInt(2) ? 8 : 4;
  turn = rndInt(2) ? 1 : -1;
  ox = rndInt(c);
  oy = rndInt(c);
  const int32_t half = c >> 1;
  int32_t n = 0;
  for (int32_t j = -1; j * c - half <= H + c; j++) {
    for (int32_t i = -1; i * c <= W + c; i++) {
      if (n >= MAXP) break;
      const int32_t x = ox + i * c;
      const int32_t y = oy + j * c + ((i & 1) ? half : 0);
      if (x < -half || x > W + half || y < -half || y > H + half) continue;
      if (rndInt(16) == 0) continue;  // a gap in the lattice now and then
      px[n] = x;
      py[n] = y;
      pj[n] = 228 + rndInt(56);
      n++;
    }
  }
  np = n;
  ft = 1 + rndInt(4);
  fa = rndInt(4096);
  fy = 24 + rndInt(80);
  fh = 14 + rndInt(20);
  fw = 20 + rndInt(11);
  level = 1;
  stamped = 0;
  sweep = 0;
  phase = PH_WAX;
  pt = 0;
  sets++;
}

static bool inField(int32_t x, int32_t y) {
  const int32_t t = ft;
  if (t == 1) {
    const int32_t dx = x - 32;
    const int32_t dy = y - 64;
    const int32_t along = (dy * cos12(fa) - dx * sin12(fa)) >> 15;
    return dx * cos12(fa) + dy * sin12(fa) + sin12(along * 160 + fy * 32) * 2 > 0;
  }
  if (t == 2) {
    const int32_t d = y - fy + ((sin12(x * 128 + fa) * 3) >> 15);
    return d < fh && d > -fh;
  }
  if (t == 3) {
    const int32_t dx = x - 32;
    const int32_t dy = y - fy;
    const int32_t ry = fw + fh;
    return (dx * dx * 256) / (fw * fw) + (dy * dy * 256) / (ry * ry) <= 256;
  }
  if (t == 4) {
    int32_t d = x < W - 1 - x ? x : W - 1 - x;
    if (y < d) d = y;
    if (H - 1 - y < d) d = H - 1 - y;
    return d < (fh >> 1) + 2;
  }
  return false;
}

// is (dx, dy) inside a motif of radius r (in 16ths of an LED)
static bool inside(int32_t dx, int32_t dy, int32_t r16) {
  const int32_t q2 = dx * dx + dy * dy;
  const int32_t r2 = (r16 * r16) >> 8;
  const int32_t m = k1V;
  const int32_t t = m > 0 ? m : 0;  // toward a diamond
  const int32_t a = ((4096 - (m < 0 ? -m : m)) * 900) >> 12;  // petal depth, Q12
  const int32_t ax = dx < 0 ? -dx : dx;
  const int32_t ay = dy < 0 ? -dy : dy;
  const int32_t l1 = ax + ay;
  const int32_t d2 = (q2 * (4096 - t) + ((l1 * l1 * 168) >> 8) * t) >> 12;
  int32_t lim = r2 << 12;
  if (a > 0 && q2 > 0) {
    const int32_t dx2 = dx * dx;
    const int32_t dy2 = dy * dy;
    const int32_t u = dx2 - dy2;
    const int64_t num = (int64_t)u * u - (int64_t)4 * dx2 * dy2;
    int32_t c = (int32_t)((num * 256) / ((int64_t)q2 * q2));  // cos 4 theta, Q8
    if (petals == 8) c = ((2 * c * c) >> 8) - 256;
    c *= turn;
    lim = r2 * (4096 + ((2 * a * c) >> 8));
  }
  return (d2 << 12) <= lim;
}

static int32_t radius16(int32_t k, int32_t lv) {
  // level L of B + 1 reaches (2L + 1) / (4B + 6) of the cell, in 16ths of an LED
  return (cell * (2 * lv + 1) * pj[k]) / ((4 * baths + 6) * 16);
}

static inline void waxAt(int32_t p) {
  if (WX[p]) return;
  WX[p] = 255;
  CK[p] = 0;
}

static void stamp(int32_t k) {
  const int32_t x0 = px[k];
  const int32_t y0 = py[k];
  const int32_t r16 = radius16(k, level);
  int32_t solid = r16;
  if (k1V < 0 && level >= 2) {
    // toward -1 the new ring is a ring of dots instead of a whole disc
    const int32_t rp = radius16(k, level - 1);
    solid = rp + (((r16 - rp) * (4096 + k1V)) >> 12);
    const int32_t rd = ((((r16 - rp) * -k1V) >> 12) * 9) >> 4;
    if (rd >= 10) {
      const int32_t rc = r16 - rd;
      int32_t nd = (rc * 5) / (rd * 2);
      if (nd < 5) nd = 5;
      if (nd > 24) nd = 24;
      const int32_t ph = (k * 1187 + level * 640) & 4095;
      const int32_t rd2 = rd * rd;
      const int32_t rp1 = (rd >> 4) + 1;
      for (int32_t i = 0; i < nd; i++) {
        const int32_t a = (i * 4096) / nd + ph;
        const int32_t ccx = x0 * 16 + ((rc * cos12(a)) >> 15);
        const int32_t ccy = y0 * 16 + ((rc * sin12(a)) >> 15);
        const int32_t bx = ccx >> 4;
        const int32_t by = ccy >> 4;
        for (int32_t y = by - rp1; y <= by + rp1; y++) {
          if (y < 0 || y >= H) continue;
          const int32_t dy = y * 16 - ccy;
          for (int32_t x = bx - rp1; x <= bx + rp1; x++) {
            if (x < 0 || x >= W) continue;
            const int32_t dx = x * 16 - ccx;
            if (dx * dx + dy * dy <= rd2) waxAt(y * W + x);
          }
        }
      }
    }
  }
  const int32_t rr = (solid >> 4) + 3;
  for (int32_t y = y0 - rr; y <= y0 + rr; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = x0 - rr; x <= x0 + rr; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t p = y * W + x;
      if (WX[p]) continue;
      if (inside(x - x0, y - y0, solid)) waxAt(p);
    }
  }
}

// toward 1 the last wax of a set also draws bands along the lattice's diagonals, joining the motifs
static void bands(int32_t y) {
  const int32_t w = 1 + ((k1V * 8) >> 12);
  const int32_t c2 = cell * 2;
  const int32_t row = y * W;
  const int32_t yy = 2 * (y - oy);
  for (int32_t x = 0; x < W; x++) {
    const int32_t xx = x - ox + c2 * 8;
    int32_t a = (xx - yy + c2 * 64) % c2;
    int32_t b = (xx + yy + c2 * 64) % c2;
    if (a > c2 - a) a = c2 - a;
    if (b > c2 - b) b = c2 - b;
    if (a < w || b < w) waxAt(row + x);
  }
}

static void startCracks() {
  const int32_t s = (k3V + 4096) >> 1;  // 0 to 4096
  const int32_t n = (s * 36) >> 12;
  nc = 0;
  for (int32_t i = 0; i < n && nc < MAXC; i++) {
    const int32_t k = nc++;
    cx[k] = (rndInt(W) << 8) + 128;
    cy[k] = (rndInt(H) << 8) + 128;
    ca[k] = rndInt(4096);
    cl[k] = 18 + rndInt(24) + ((s * 40) >> 12);
  }
}

static void runCracks() {
  const int32_t n = nc;
  for (int32_t k = 0; k < n; k++) {
    for (int32_t s = 0; s < 2; s++) {
      if (cl[k] <= 0) break;
      ca[k] = (ca[k] + rndInt(321) - 160) & 4095;
      cx[k] += cos12(ca[k]) >> 7;
      cy[k] += sin12(ca[k]) >> 7;
      cl[k]--;
      const int32_t x = cx[k] >> 8;
      const int32_t y = cy[k] >> 8;
      if (x < 0 || x >= W || y < 0 || y >= H) {
        cl[k] = 0;
        break;
      }
      const int32_t p = y * W + x;
      if (WX[p]) CK[p] = 255;
      if (nc < MAXC && rndInt(28) == 0) {
        const int32_t b = nc++;
        cx[b] = cx[k];
        cy[b] = cy[k];
        ca[b] = (ca[k] + (rndInt(2) ? 900 : -900)) & 4095;
        cl[b] = cl[k] >> 1;
      }
    }
  }
}

static void startBath() {
  phase = PH_BATH;
  pt = 0;
  wl = 0;
  applied = 0;
  if (level > baths + 1) {
    kind = 2;
    return;
  }
  // the first bath of a set is bleach, brushed over the darker side of the set's field
  if (level == 1) {
    phase = PH_BLEACH;
    kind = 1;
    lastDye = -1;
    int32_t t = rndInt(NPALE - 1);
    if (t >= pale) t++;
    pale = t;
    sweep = 0;
    int64_t si = 0, so = 0;
    int64_t ni = 0, no = 0;
    for (int32_t y = 0; y < H; y += 2) {
      for (int32_t x = 0; x < W; x += 2) {
        const int32_t q = (y * W + x) * 3;
        const int32_t v = C[q] + C[q + 1] + C[q + 2];
        if (inField(x, y)) {
          si += v;
          ni++;
        } else {
          so += v;
          no++;
        }
      }
    }
    // inside lighter than outside, on the mean: bleach outside
    flip = ni > 0 && no > 0 && si * no > so * ni ? 1 : 0;
    if (ni == 0) flip = 1;
    return;
  }
  kind = 0;
  int32_t d;
  if (lastDye < 0) {
    // the first dye after bleach is never the one the last set began with
    d = rndInt(NDYE - 1);
    if (d >= firstDye) d++;
    firstDye = d;
  } else {
    d = FOLLOW[lastDye * 4 + rndInt(4)];
  }
  dye = d;
  lastDye = d;
  // the more baths a set takes, the weaker each, so the last ring is not black
  const int32_t s = 512 / baths;
  for (int i = 0; i < 3; i++) tr[i] = 256 - (((256 - DYE[d * 3 + i]) * s) >> 8);
}

// the bath reaches row y
static void soak(int32_t y) {
  const int32_t row = y * W;
  if (kind == 2) {
    for (int32_t x = 0; x < W; x++) {
      WX[row + x] = 0;
      CK[row + x] = 0;
    }
    return;
  }
  const int32_t t0 = tr[0];
  const int32_t t1 = tr[1];
  const int32_t t2 = tr[2];
  for (int32_t x = 0; x < W; x++) {
    const int32_t p = row + x;
    if (WX[p] && !CK[p]) continue;
    const int32_t q = p * 3;
    C[q] = (uint8_t)((C[q] * t0 + 128) >> 8);
    C[q + 1] = (uint8_t)((C[q + 1] * t1 + 128) >> 8);
    C[q + 2] = (uint8_t)((C[q + 2] * t2 + 128) >> 8);
  }
}

static void step() {
  tick++;
  pt++;
  lp1 = (lp1 + 3) & 4095;
  lp2 = (lp2 + 4093) & 4095;
  sheen = (sheen + 1) & 511;
  // fresh wax and fresh cracks settle
  for (int p = 0; p < N; p++) {
    if (WX[p] > 170) WX[p] -= 3;
    if (CK[p] > 60) CK[p] -= 5;
  }
  for (int y = 0; y < H; y++)
    if (wet[y] > 0) wet[y] -= 4;

  if (phase == PH_WAX) {
    if (stamped < np) {
      if (pt >= STAMP) {
        pt = 0;
        stamp(stamped++);
        sweep = 0;
      }
    } else if (k1V > 0 && level == baths + 1 && sweep < H) {
      for (int r = 0; r < 4 && sweep < H; r++) bands(sweep++);
      pt = 0;
    } else if (pt >= 14) {
      pt = 0;
      startCracks();
      phase = nc > 0 ? PH_CRACK : PH_BATH;
      if (phase == PH_BATH) startBath();
    }
  } else if (phase == PH_CRACK) {
    if (pt <= CRACK) runCracks();
    if (pt >= CRACK + 12) startBath();
  } else if (phase == PH_BATH) {
    const int32_t t = pt;
    int32_t w;
    if (t <= UP) w = (EASE[(t * 4096) / UP] * DEPTH) >> 12;
    else if (t <= UP + TOP) w = DEPTH;
    else if (t <= UP + TOP + DOWN) w = ((4096 - EASE[((t - UP - TOP) * 4096) / DOWN]) * DEPTH) >> 12;
    else w = 0;
    // rows the falling bath leaves are wet
    if (w < wl)
      for (int32_t r = w; r < wl; r++)
        if (r < H) wet[H - 1 - r] = 255;
    wl = w;
    while (applied < w && applied < H) {
      soak(H - 1 - applied);
      applied++;
    }
    if (t >= UP + TOP + DOWN + DRY) {
      if (kind == 2) {
        phase = PH_HOLD;
        pt = 0;
      } else {
        level++;
        if (level > baths + 1) startBath();
        else {
          phase = PH_WAX;
          pt = 0;
          stamped = 0;
        }
      }
    }
  } else if (phase == PH_BLEACH) {
    // a brush of bleach goes down the cloth, three rows a step, over one side of the field
    for (int r = 0; r < 3 && sweep < H; r++, sweep++) {
      const int32_t y = sweep;
      const int32_t row = y * W;
      const int32_t t = pale * 3;
      int any = 0;
      for (int32_t x = 0; x < W; x++) {
        const int32_t p = row + x;
        if (WX[p] && !CK[p]) continue;
        // the darker side takes the bleach full, the other side a thin wash of it
        const int32_t k = (inField(x, y) ? 1 : 0) == flip ? 96 : 210;
        const int32_t q = p * 3;
        C[q] = (uint8_t)(C[q] + (((PALE[t] - C[q]) * k + 128) >> 8));
        C[q + 1] = (uint8_t)(C[q + 1] + (((PALE[t + 1] - C[q + 1]) * k + 128) >> 8));
        C[q + 2] = (uint8_t)(C[q + 2] + (((PALE[t + 2] - C[q + 2]) * k + 128) >> 8));
        any = 1;
      }
      if (any) wet[y] = 255;
    }
    if (sweep >= H && pt >= 64) {
      level++;
      phase = PH_WAX;
      pt = 0;
      stamped = 0;
    }
  } else if (phase == PH_HOLD) {
    if (pt >= HOLD) newSet();
  }
}

static void initWorld() {
  seed = rnd32() | 1u;
  for (int p = 0; p < N; p++) {
    C[p * 3] = (uint8_t)BASE[0];
    C[p * 3 + 1] = (uint8_t)BASE[1];
    C[p * 3 + 2] = (uint8_t)BASE[2];
  }
  newSet();
  // two sets of baths before the first frame, so the panel opens on a finished cloth
  int32_t guard = 0;
  while (!(sets >= 3 && phase == PH_HOLD && pt >= HOLD - 100) && guard < 20000) {
    step();
    guard++;
  }
}

static void render() {
  const bool bathing = phase == PH_BATH && wl > 0;
  int32_t br = 0, bg = 0, bb = 0;
  if (bathing) {
    if (kind == 0) {
      br = (BASE[0] * tr[0]) >> 8;
      bg = (BASE[1] * tr[1]) >> 8;
      bb = (BASE[2] * tr[2]) >> 8;
    } else {
      br = 196;
      bg = 184;
      bb = 160;
    }
    for (int32_t x = 0; x < W; x++) yl[x] = H - wl + ((sin12((int32_t)((uint32_t)x * 96u + (uint32_t)tick * 37u)) * 3) >> 15);
  }
  for (int32_t x = 0; x < W; x++) LC[x] = 226 + ((sin12(x * 70 + lp2) * 26) >> 15);
  for (int32_t y = 0; y < H; y++) {
    const int32_t lr = 214 + ((sin12(y * 41 + lp1) * 30) >> 15);
    const int32_t wt = wet[y];
    const int32_t row = y * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = row + x;
      const int32_t q = p * 3;
      int32_t r = C[q];
      int32_t g = C[q + 1];
      int32_t b = C[q + 2];
      if (wt > 0) {
        const int32_t k = 256 - ((wt * 70) >> 8);
        r = (r * k) >> 8;
        g = (g * k) >> 8;
        b = (b * k) >> 8;
      }
      const int32_t w = WX[p];
      if (w) {
        r = (r * 212 + WAX[0] * 44) >> 8;
        g = (g * 212 + WAX[1] * 44) >> 8;
        b = (b * 212 + WAX[2] * 44) >> 8;
        int32_t add = (w - 170) >> 1;
        const int32_t ck = CK[p];
        if (ck) add += 34 + ((ck - 60) >> 1);
        const int32_t s = (x * 2 + y + 512 - sheen) & 255;
        if (s < 24) add += 30 - (s > 12 ? s - 12 : 12 - s) * 2;
        r += add;
        g += add;
        b += add;
      }
      if (bathing && y >= yl[x]) {
        const int32_t d = y - yl[x];
        r = (r * 176 + br * 40) >> 8;
        g = (g * 176 + bg * 40) >> 8;
        b = (b * 176 + bb * 40) >> 8;
        if (d < 2) {
          r += 40;
          g += 40;
          b += 40;
        }
      }
      const int32_t l = (lr * LC[x]) >> 8;
      r = (r * l) >> 8;
      g = (g * l) >> 8;
      b = (b * l) >> 8;
      r = (r * 236) >> 8;
      g = (g * 236) >> 8;
      b = (b * 236) >> 8;
      OUT[q] = (uint8_t)(r > 255 ? 255 : r);
      OUT[q + 1] = (uint8_t)(g > 255 ? 255 : g);
      OUT[q + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &motifK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bathsK, 2.0f, 5.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &crackleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &spreadK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
  render();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = (row + x) * 3;
      PFCanvas::setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace WaxResist
