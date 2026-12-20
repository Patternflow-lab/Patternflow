// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Grand Opening
// Author:  patternflow-lab
// Lineage: original, pattern round 630
// Twin:    incoming/pattern-study/patterns/grand-opening.js (the JavaScript is the source of truth)
// Round:   630
//
// The device's copy of Grand Opening, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds the round of a tube by an
// integer square root, the sky row by row, the tree line, and a 128 x 64
// tile of cloud streaks, and takes 64 KB from the heap in one piece for the
// tile, the frame and a copy of the sky. A tick moves each dancer's 35 nodes
// by a Verlet step and three passes of joints and lengths; a length is held
// without a square root, by one division. A frame copies the sky, draws
// again only the rows of cloud that have drifted a whole LED, adds the two
// searchlights row by row across their width and the lamps' light on the
// lot, and draws each segment over the box of its band and round end only.
// Each segment's colour across the tube is worked out once into a table of
// seventeen steps, so an LED inside costs a table read, or three multiplies
// where the tube is slack and creased. The first update() runs 480 ticks
// before the panel opens. No libm call runs after setup().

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

namespace GrandOpening {
const char* NAME = "Grand Opening";
const char* const KNOB_LABELS[4] = {"Blower", "Dancers", "Gust", "Slender"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 480;     // ticks run before the panel opens: eight seconds
constexpr int32_t ND = 5;        // most dancers
constexpr int32_t NB = 21;       // nodes up a body, twenty segments
constexpr int32_t NA = 7;        // nodes along an arm, six segments
constexpr int32_t NN = NB + 2 * NA;  // nodes a dancer
constexpr int32_t SH = 14;       // the body node the arms are sewn to
constexpr int32_t GY = 106;      // the first row of the lot
constexpr int32_t SBY = 100;  // the row the searchlights shine up from, behind the trees
static const int32_t SBX[2] = {18, 46};  // and where across
constexpr int32_t CW = 128, CR = 64, CY0 = 36;  // the cloud tile, and the row of sky its first row is

// where each dancer stands: across, and how far back, 0 near to 255 far; drawn far to near
static const int32_t SLX[ND] = {32, 13, 51, 23, 43};
static const int32_t SLZ[ND] = {40, 150, 110, 225, 250};
static const int32_t ORD[ND] = {4, 3, 1, 2, 0};
// the knobs' anchors at -1, 0 and 1
static const int32_t BLA[3] = {560, 820, 1024};    // the fan, of 1024
static const int32_t WNA[3] = {-11, 0, 11};        // the wind at the top of a tube, Q8 LED a tick
static const int32_t HTA[3] = {62, 92, 116};       // a near tube's height, LEDs
static const int32_t RAA[3] = {1850, 1300, 880};   // and its radius, Q8
// the cloth: how air moves and how the tube holds
constexpr int32_t GRAV = 24;   // Q8 LED a tick
constexpr int32_t LIFT = 23;   // the air's lift at full pressure, Q8 LED a tick
constexpr int32_t STF = 50;    // how hard a full joint holds straight, of 256 a pass at full pressure
constexpr int32_t UNK = 30;    // how hard a folded one does, of 256 at full pressure
constexpr int32_t FLW = 160;   // how much of the difference an open joint passes, of 256
constexpr int32_t LKS = 8;     // the cloth's leak a tick, of 1024
constexpr int32_t LKT = 200;   // the open end's
constexpr int32_t KCA = 230, KCB = 130;  // a joint folds below cosine KCA - KCB x pressure, Q8
constexpr int32_t KU = 240;    // and opens again above this cosine
constexpr int32_t NOI = 40;    // the fan's buffeting across the tube, Q8 LED at the top
constexpr int32_t SUPN = 120;  // and in the air it gives, of 1024
// fabric: the body, then the bands at the head and the cuffs
static const uint8_t COL[ND * 6] = {
    230, 28, 24, 255, 196, 0,
    250, 186, 8, 24, 96, 236,
    22, 92, 236, 240, 40, 30,
    36, 196, 64, 250, 230, 40,
    226, 40, 170, 40, 210, 220,
};

float blowerK = 0.0f, dancersK = 2.0f, gustK = 0.0f, slenderK = 0.06f;  // where the Lab opens them

static int16_t NZT[257];
static uint8_t SKY[H * 3];
static uint8_t TRE[W];
static bool tablesBuilt = false;
static uint16_t* CLD = nullptr;  // the cloud tile: the low byte how thick, the high how lit
static uint8_t* FB = nullptr;    // the frame
static uint8_t* SB = nullptr;    // the sky as last drawn

static int32_t X[ND * NN], Y[ND * NN];    // nodes, Q8 LEDs
static int32_t PX[ND * NN], PY[ND * NN];  // where they were a tick ago
static int32_t P[ND * NN];                // the air in the segment from that node up, of 1024
static uint8_t KN[ND * NN];               // whether the joint at that node has folded shut
static int32_t BX[ND], BY[ND];            // the fan, Q8
static int32_t SC[ND];                    // how large, Q8
static int32_t LS[ND];                    // a segment, Q8
static int32_t RA[ND];                    // the tube's radius, Q8
static int32_t OFF[ND];                   // ticks the fan stays off
static int32_t NXT[ND];                   // ticks to the next time it cuts out

static int32_t init = 0, acc = 0, nd = 0, sbx = -1;
static int32_t CSP[CR];  // a row of clouds' pace, Q12 LED a tick
static int32_t CA[CR];   // how far each row has drifted, Q12 LEDs
static int32_t ROF[CR];  // and where it was last drawn
static int32_t LOT[W];   // where a painted line crosses the lot row last drawn
static uint32_t tk = 0, rs = 1;
static int32_t gw = 0, gt = 0, gn = 0;  // the wandering wind, where it is heading, and ticks until it turns
static int32_t SA[2], SV[2], ST[2], SN[2];  // each searchlight's lean (Q16 LEDs across a row up), swing, aim, ticks to the next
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
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }

// the square root of a non-negative integer, rounded down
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

// a fixed xorshift for the scenery, the same on every panel
static inline uint32_t xs(uint32_t h) {
  h ^= h << 13;
  h ^= h >> 17;
  h ^= h << 5;
  return h;
}

static void tables() {
  if (tablesBuilt) return;
  if (!CLD) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)CW * CR * 2 + (size_t)N * 6);
    if (!m) return;
    CLD = (uint16_t*)m;
    FB = m + (size_t)CW * CR * 2;
    SB = FB + (size_t)N * 3;
  }
  // how far a point across a tube faces the eye, Q8
  for (int32_t a = 0; a <= 256; a++) NZT[a] = (int16_t)isqrt(65536 - a * a);
  // the sky, the trees and the lot, row by row
  for (int32_t y = 0; y < H; y++) {
    int32_t r, g, b;
    if (y < GY) {
      const int32_t t = y * 256 / GY, u = (t * t) >> 8, v = (u * u) >> 8;
      r = 12 + ((u * 40) >> 8) + ((v * 170) >> 8);
      g = 16 + ((u * 40) >> 8) + ((v * 60) >> 8);
      b = 50 + ((t * 50) >> 8) - ((v * 20) >> 8);
    } else {
      const int32_t t = y - GY;
      r = 40 - (t >> 1);
      g = 38 - (t >> 1);
      b = 44 - (t >> 1);
    }
    SKY[y * 3] = (uint8_t)r;
    SKY[y * 3 + 1] = (uint8_t)g;
    SKY[y * 3 + 2] = (uint8_t)b;
  }
  // the clouds at dusk: thin streaks low in the sky, lit from below, each row at its own pace
  for (int32_t r = 0; r < CR; r++) CSP[r] = 22 + (CR - 1 - r) * 44 / (CR - 1);
  memset(CLD, 0, (size_t)CW * CR * 2);
  {
    uint32_t h = 0x2545f491u;
    for (int32_t c = 0; c < 18; c++) {
      h = xs(h);
      const int32_t cx = (int32_t)(h >> 25);
      h = xs(h);
      const int32_t hb = (int32_t)(h >> 24);
      const int32_t cy = 56 - ((((hb * hb) >> 8) * 48) >> 8);  // most hang low
      h = xs(h);
      const int32_t hl = 8 + (int32_t)(((h >> 24) * 28) >> 8);  // half its length, texels
      h = xs(h);
      const int32_t th = 180 + (int32_t)(((h >> 24) * 300) >> 8);  // half its depth, Q8 rows
      for (int32_t dy = -4; dy <= 4; dy++) {
        const int32_t y = cy + dy;
        if (y < 0 || y >= CR) continue;
        const int32_t e = dy * 65536 / th;
        const int32_t v = 256 - ((e * e) >> 8);
        if (v <= 0) continue;
        const int32_t lit = dy < -1 ? 40 : dy > 1 ? 255 : 150 + dy * 60;
        for (int32_t dx = -hl; dx <= hl; dx++) {
          const int32_t ax = iabs(dx) * 256 / hl;
          int32_t val = ax < 140 ? v : (v * ((256 - ax) * 256 / 116)) >> 8;
          if (val > 255) val = 255;
          const int32_t o = y * CW + ((cx + dx) & (CW - 1));
          if (val > (int32_t)(CLD[o] & 255)) CLD[o] = (uint16_t)(val | (lit << 8));
        }
      }
    }
  }
  // the tree line on the horizon, its top row in each column
  {
    uint32_t h = 0x1b873593u;
    for (int32_t x = 0; x < W; x++) {
      h = xs(h);
      TRE[x] = (uint8_t)(98 + (int32_t)((h >> 28) & 3) + (x % 7 == 3 ? -2 : 0));
    }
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

// a dancer's segment and radius from its size and the Slender knob
static void sizes(int32_t i) {
  const int32_t sc = SC[i];
  const int32_t ht = (at3(HTA, k4) * sc) >> 8;
  LS[i] = (ht << 8) / (NB - 1);
  RA[i] = (at3(RAA, k4) * sc) >> 8;
}

// a dancer stands up straight on its fan in slot i
static void spawn(int32_t i) {
  const int32_t z = SLZ[i];
  SC[i] = 256 - ((z * 100) >> 8);
  BX[i] = SLX[i] << 8;
  BY[i] = (123 - ((z * 14) >> 8)) << 8;
  sizes(i);
  const int32_t b = i * NN, ls = LS[i];
  for (int32_t k = 0; k < NB; k++) {
    X[b + k] = PX[b + k] = BX[i];
    Y[b + k] = PY[b + k] = BY[i] - k * ls;
    P[b + k] = 900;
    KN[b + k] = 0;
  }
  for (int32_t a = 0; a < 2; a++) {
    const int32_t o = b + NB + a * NA, sd = a ? 1 : -1;
    for (int32_t k = 0; k < NA; k++) {
      X[o + k] = PX[o + k] = BX[i] + sd * k * ls;
      Y[o + k] = PY[o + k] = BY[i] - SH * ls;
      P[o + k] = 900;
      KN[o + k] = 0;
    }
  }
  OFF[i] = 0;
  NXT[i] = 900 + rndi(2400);
}

// the cosine of the bend at node k, Q8
static inline int32_t cosAt(int32_t o, int32_t k, int32_t ls2) {
  const int32_t ax = X[o + k] - X[o + k - 1], ay = Y[o + k] - Y[o + k - 1];
  const int32_t bx = X[o + k + 1] - X[o + k], by = Y[o + k + 1] - Y[o + k];
  return (ax * bx + ay * by) / ls2;
}

// one tube, body or arm: n nodes from o, its root held in place and pointing (dx0, dy0)
static void chain(int32_t o, int32_t n, int32_t ls, int32_t dx0, int32_t dy0, int32_t wind) {
  const int32_t ls2 = (ls * ls) >> 8;
  const int32_t bend = (wind * ls) >> 10;
  // the air moves up through every joint that is open, and leaks out of the cloth and the end;
  // a joint bent further than its pressure holds folds shut until it is nearly straight again
  for (int32_t k = 1; k < n - 1; k++) {
    const int32_t c = cosAt(o, k, ls2), pb = P[o + k - 1];
    if (KN[o + k]) {
      if (c > KU) KN[o + k] = 0;
    } else if (c < KCA - ((pb * KCB) >> 10))
      KN[o + k] = 1;
    if (!KN[o + k]) P[o + k] += ((pb - P[o + k]) * FLW) >> 8;
    P[o + k] -= (P[o + k] * (k == n - 2 ? LKT : LKS)) >> 10;
  }
  // gravity less the air's lift, the wind higher up, and the fan's buffeting
  for (int32_t k = 1; k < n; k++) {
    const int32_t p = P[o + k - 1];
    const int32_t vx = (X[o + k] - PX[o + k]) * 250 / 256, vy = (Y[o + k] - PY[o + k]) * 250 / 256;
    PX[o + k] = X[o + k];
    PY[o + k] = Y[o + k];
    X[o + k] += vx + wind * k / n;
    Y[o + k] += vy + GRAV - ((p * LIFT) >> 10);
    const int32_t j = rndi(2 * NOI + 1);
    X[o + k] += (j - NOI) * k / n;
  }
  for (int32_t it = 0; it < 3; it++) {
    // the root points the way it is sewn on
    X[o + 1] += (X[o] + dx0 - X[o + 1]) * 200 / 256;
    Y[o + 1] += (Y[o] + dy0 - Y[o + 1]) * 200 / 256;
    // each joint holds the next segment in line with the one below it, bent a little by the wind
    for (int32_t k = 1; k < n - 1; k++) {
      const int32_t p = P[o + k - 1];
      const int32_t st = KN[o + k] ? (p * UNK) >> 10 : (((p * p) >> 10) * STF) >> 10;
      const int32_t tx = 2 * X[o + k] - X[o + k - 1] + bend, ty = 2 * Y[o + k] - Y[o + k - 1];
      X[o + k + 1] += (tx - X[o + k + 1]) * st / 256;
      Y[o + k + 1] += (ty - Y[o + k + 1]) * st / 256;
    }
    // the cloth does not stretch
    for (int32_t k = 0; k < n - 1; k++) {
      // how far it is stretched, without a square root: (d2 - ls2) / (d2 + ls2) of its length
      const int32_t dx = X[o + k + 1] - X[o + k], dy = Y[o + k + 1] - Y[o + k];
      const int32_t d2 = (dx * dx + dy * dy) >> 8;
      const int32_t q = (d2 - ls2) * 256 / (d2 + ls2);
      const int32_t cx = dx * q / 256, cy = dy * q / 256;
      if (k == 0) {
        X[o + 1] -= cx;
        Y[o + 1] -= cy;
      } else {
        const int32_t hx = cx / 2, hy = cy / 2;
        X[o + k] += hx;
        Y[o + k] += hy;
        X[o + k + 1] -= cx - hx;
        Y[o + k + 1] -= cy - hy;
      }
    }
  }
}

static void tick() {
  // the wind wanders between calm and gusts
  if (--gn <= 0) {
    gt = rndi(41) - 20;
    gn = 60 + rndi(200);
  }
  gw += (gt - gw) * 4 / 256;
  // each searchlight swings toward an aim of its own and picks another now and then
  for (int32_t b = 0; b < 2; b++) {
    if (--SN[b] <= 0) {
      ST[b] = (rndi(221) - 110) << 8;
      SN[b] = 120 + rndi(300);
    }
    SV[b] += (ST[b] - SA[b]) / 1200 - SV[b] / 20;
    SA[b] += SV[b];
  }
  const int32_t wb = at3(WNA, k3);
  const int32_t blow = at3(BLA, k1);
  for (int32_t i = 0; i < nd; i++) {
    const int32_t b = i * NN, sc = SC[i], ls = LS[i];
    // now and then a fan cuts out
    if (OFF[i] > 0)
      OFF[i]--;
    else if (--NXT[i] <= 0) {
      OFF[i] = 120 + rndi(121);
      NXT[i] = 1500 + rndi(3000);
    }
    int32_t sup = 0;
    if (OFF[i] == 0) sup = blow - SUPN + rndi(2 * SUPN + 1);
    P[b] += (sup - P[b]) >> 2;
    const int32_t wind = ((wb + gw) * sc) >> 8;
    chain(b, NB, ls, 0, -ls, wind);
    // the arms are sewn on at the shoulder, out to the side and a little up
    const int32_t ux = X[b + SH] - X[b + SH - 1], uy = Y[b + SH] - Y[b + SH - 1];
    for (int32_t a = 0; a < 2; a++) {
      const int32_t o = b + NB + a * NA, sd = a ? 1 : -1;
      X[o] = PX[o] = X[b + SH];
      Y[o] = PY[o] = Y[b + SH];
      P[o] = (P[b + SH] * 230) >> 8;
      const int32_t dx = (-uy * sd * 230 + ux * 90) / 256, dy = (ux * sd * 230 + uy * 90) / 256;
      chain(o, NA, ls, dx, dy, (wind * 3) >> 1);
    }
    // nothing goes through the lot, and what lies on it does not slide
    for (int32_t k = 1; k < NN; k++) {
      if (Y[b + k] > BY[i]) {
        Y[b + k] = BY[i];
        PX[b + k] = X[b + k];
      }
    }
  }
  for (int32_t r = 0; r < CR; r++) CA[r] = (CA[r] + CSP[r]) & 0x7ffff;
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &blowerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dancersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gustK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slenderK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(blowerK, -256, 256);
  k2 = knob256(dancersK, 0, 1024);
  k3 = knob256(gustK, -256, 256);
  const int32_t k4n = knob256(slenderK, -256, 256);
  const int32_t n = 1 + ((k2 + 128) >> 8);
  if (!init) {
    k4 = k4n;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t i = 0; i < n; i++) spawn(i);
    nd = n;
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  if (k4n != k4) {
    k4 = k4n;
    for (int32_t i = 0; i < nd; i++) sizes(i);
  }
  if (n != nd) {
    for (int32_t i = nd; i < n; i++) spawn(i);
    nd = n;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// the blower's lamp lights the asphalt around it, warm and tinted by the cloth above it
static void pool(int32_t cx, int32_t cy, int32_t rx, int32_t fr, int32_t fg, int32_t fb) {
  const int32_t ry = rx >> 2;
  int32_t x0 = (cx - rx) >> 8, x1 = (cx + rx) >> 8, y0 = (cy - ry) >> 8, y1 = (cy + ry) >> 8;
  if (y0 < GY) y0 = GY;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  const int32_t ir = (1 << 24) / ((rx * rx) >> 8);
  const int32_t pr = (255 + fr) >> 1, pg = (214 + fg) >> 1, pb = (160 + fb) >> 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t qy = ((y << 8) + 128 - cy) * 4, qy2 = (qy * qy) >> 8;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t qx = (x << 8) + 128 - cx;
      const int32_t f = 256 - (((((qx * qx) >> 8) + qy2) * ir) >> 16);
      if (f <= 0) continue;
      const int32_t v = (f * f) >> 9;
      uint8_t* q = FB + (y * W + x) * 3;
      const int32_t v0 = q[0] + ((pr * v) >> 8), v1 = q[1] + ((pg * v) >> 8), v2 = q[2] + ((pb * v) >> 8);
      q[0] = (uint8_t)(v0 > 255 ? 255 : v0);
      q[1] = (uint8_t)(v1 > 255 ? 255 : v1);
      q[2] = (uint8_t)(v2 > 255 ? 255 : v2);
    }
  }
}

// a tube's segments: their length and their direction, Q8
static int32_t TL[NB], TUX[NB], TUY[NB];
static uint8_t LUT[17 * 3];  // a segment's colour across it

// one tube, n nodes from o, drawn segment by segment as a band across its radius, with a round end
// where the next joint bends more than about 25 degrees and at the top; the last two segments in
// the second colour when band is set
static void tube(int32_t o, int32_t n, int32_t ra, int32_t ci, bool band) {
  for (int32_t k = 0; k < n - 1; k++) {
    const int32_t dx = X[o + k + 1] - X[o + k], dy = Y[o + k + 1] - Y[o + k];
    const int32_t l = isqrt(dx * dx + dy * dy);
    TL[k] = l;
    TUX[k] = TUY[k] = 0;
    if (l < 16) continue;
    const int32_t inv = (1 << 24) / l;
    TUX[k] = (dx * inv) >> 16;
    TUY[k] = (dy * inv) >> 16;
  }
  for (int32_t k = 0; k < n - 1; k++) {
    const int32_t l = TL[k];
    if (l < 16) continue;
    const int32_t ax = X[o + k], ay = Y[o + k], dx = X[o + k + 1] - ax, dy = Y[o + k + 1] - ay;
    const int32_t ux = TUX[k], uy = TUY[k];
    const int32_t p = P[o + k] > 1024 ? 1024 : P[o + k] < 0 ? 0 : P[o + k];
    const int32_t r = (ra * (150 + ((p * 106) >> 10))) >> 8;
    const int32_t il = (1 << 20) / l, ir = (1 << 24) / r;
    const bool cap = k == n - 2 || ((TUX[k + 1] * ux + TUY[k + 1] * uy) >> 8) < 230;
    const int32_t le = cap ? l : l + (r >> 2);  // a straighter joint is covered by running on a quarter radius
    const int32_t pl = (uy * 115 - ux * 90) >> 8;  // how much the light falls across the tube, Q8
    const int32_t cb = ci * 6 + (band && k >= n - 3 ? 3 : 0);
    const int32_t fr = COL[cb], fg = COL[cb + 1], fb = COL[cb + 2];
    const int32_t sl = p < 760 ? 760 - p : 0;  // how slack, for the creases
    // the box around the band and its round end, from the start of the segment
    const int32_t rx = (r * iabs(uy)) >> 8, ry = (r * iabs(ux)) >> 8;
    const int32_t ex = (le * ux) >> 8, ey = (le * uy) >> 8;
    int32_t bx0 = (ex < 0 ? ex : 0) - rx, bx1 = (ex > 0 ? ex : 0) + rx;
    int32_t by0 = (ey < 0 ? ey : 0) - ry, by1 = (ey > 0 ? ey : 0) + ry;
    if (cap) {
      if (dx - r < bx0) bx0 = dx - r;
      if (dx + r > bx1) bx1 = dx + r;
      if (dy - r < by0) by0 = dy - r;
      if (dy + r > by1) by1 = dy + r;
    }
    int32_t x0 = (ax + bx0) >> 8, x1 = (ax + bx1) >> 8, y0 = (ay + by0) >> 8, y1 = (ay + by1) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t r2 = (r * r) >> 8;
    // the colour across the tube in seventeen steps from edge to edge; a slack tube is flatter
    for (int32_t j = 0; j <= 16; j++) {
      const int32_t a = (j << 5) - 256;
      int32_t ndl = ((a * pl) >> 8) + ((NZT[iabs(a)] * 210) >> 8);
      if (ndl < 0) ndl = 0;
      const int32_t lum = 140 + (((60 + ((ndl * 200) >> 8) - 140) * p) >> 10);
      const int32_t sh = ndl > 200 ? (ndl - 200) * 3 : 0;
      const int32_t v0 = ((fr * lum) >> 8) + sh, v1 = ((fg * lum) >> 8) + sh, v2 = ((fb * lum) >> 8) + sh;
      LUT[j * 3] = (uint8_t)(v0 > 255 ? 255 : v0);
      LUT[j * 3 + 1] = (uint8_t)(v1 > 255 ? 255 : v1);
      LUT[j * 3 + 2] = (uint8_t)(v2 > 255 ? 255 : v2);
    }
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t qy = (y << 8) + 128 - ay, qx0 = (x0 << 8) + 128 - ax;
      int32_t t = (qx0 * ux + qy * uy) >> 8;  // along, Q8 LEDs
      int32_t c = (qy * ux - qx0 * uy) >> 8;  // across
      for (int32_t x = x0; x <= x1; x++, t += ux, c -= uy) {
        if (t < 0 || t > le) continue;
        int32_t d2;
        if (t > l) {
          const int32_t qx = (x << 8) + 128 - ax - dx, qe = qy - dy;
          d2 = (qx * qx + qe * qe) >> 8;
        } else
          d2 = (c * c) >> 8;
        if (d2 >= r2) continue;
        int32_t j = (((c * ir) >> 16) + 272) >> 5;
        if (j > 16) j = 16;
        if (j < 0) j = 0;
        uint8_t* q = FB + (y * W + x) * 3;
        const uint8_t* lc = LUT + j * 3;
        if (sl > 0) {
          // a slack tube is creased across
          const int32_t cre = iabs((((k << 8) + ((t * il) >> 12)) & 127) - 64);
          const int32_t m = 1024 - ((sl * (64 - cre)) >> 7);
          q[0] = (uint8_t)((lc[0] * m) >> 10);
          q[1] = (uint8_t)((lc[1] * m) >> 10);
          q[2] = (uint8_t)((lc[2] * m) >> 10);
        } else {
          q[0] = lc[0];
          q[1] = lc[1];
          q[2] = lc[2];
        }
      }
    }
  }
}

// a row of the sky with its clouds, the trees and the lot, the clouds drifted off across
static void skyRow(int32_t y, int32_t off) {
  // the lot's painted lines run toward a point above the horizon; LOT marks this row's
  if (y >= GY)
    for (int32_t i = 0; i < 6; i++) {
      const int32_t x = 32 + (i * 20 - 56) * (y - 70) / 57;
      if (x >= 0 && x < W) LOT[x] = y;
    }
  const int32_t r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
  const int32_t cr = y - CY0;
  const bool cl = cr >= 0 && cr < CR;
  // the streaks' undersides are warmer the lower they hang
  const int32_t k = cl ? cr : 0;
  const int32_t lr = 190 + ((k * 50) >> 6), lg = 80 + ((k * 60) >> 6), lv = 150 - ((k * 70) >> 6);
  uint8_t* q = SB + y * W * 3;
  for (int32_t x = 0; x < W; x++, q += 3) {
    if (y < GY && y >= TRE[x]) {
      q[0] = 8;
      q[1] = 10;
      q[2] = 12;
    } else if (!cl) {
      const bool st = y >= GY && LOT[x] == y;
      q[0] = (uint8_t)(st ? 64 : r);
      q[1] = (uint8_t)(st ? 64 : g);
      q[2] = (uint8_t)(st ? 70 : b);
    } else {
      const int32_t t = CLD[cr * CW + ((x + off) & (CW - 1))], c = t & 255, l = t >> 8;
      const int32_t wr = 50 + (((lr - 50) * l) >> 8), wg = 40 + (((lg - 40) * l) >> 8), wb = 80 + (((lv - 80) * l) >> 8);
      q[0] = (uint8_t)(r + (((wr - r) * c) >> 8));
      q[1] = (uint8_t)(g + (((wg - g) * c) >> 8));
      q[2] = (uint8_t)(b + (((wb - b) * c) >> 8));
    }
  }
}

// a searchlight from behind the trees at bx, leaning sa, added to the frame; brighter where it meets a cloud
static void beam(int32_t bx, int32_t sa) {
  const int32_t sl = sa >> 8;
  for (int32_t y = SBY - 1; y >= 0; y--) {
    const int32_t h = SBY - y;
    const int32_t cx = (bx << 8) + h * sl, hw = 130 + h * 13;  // its middle and half its width, Q8
    const int32_t lv = 120 - ((h * 70) >> 7);  // how bright down its middle
    int32_t x0 = (cx - hw) >> 8, x1 = (cx + hw) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (x0 > x1) continue;
    const int32_t ih = (1 << 16) / hw;
    const int32_t cr = y - CY0;
    const bool cl = cr >= 0 && cr < CR;
    const int32_t off = cl ? ROF[cr] : 0;
    for (int32_t x = x0; x <= x1; x++) {
      if (y >= TRE[x]) continue;
      const int32_t e = ((((x << 8) + 128 - cx) * ih) >> 8);
      const int32_t f = 256 - ((e * e) >> 8);
      if (f <= 0) continue;
      int32_t v = (lv * f) >> 8;
      if (cl) v = (v * (256 + 2 * (int32_t)(CLD[cr * CW + ((x + off) & (CW - 1))] & 255))) >> 8;
      uint8_t* q = FB + (y * W + x) * 3;
      const int32_t v0 = q[0] + v, v1 = q[1] + ((v * 240) >> 8), v2 = q[2] + ((v * 200) >> 8);
      q[0] = (uint8_t)(v0 > 255 ? 255 : v0);
      q[1] = (uint8_t)(v1 > 255 ? 255 : v1);
      q[2] = (uint8_t)(v2 > 255 ? 255 : v2);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the sky, the trees and the lot, each row of clouds drawn again only when it has drifted
  if (sbx < 0) {
    sbx = 0;
    for (int32_t r = 0; r < CR; r++) ROF[r] = -1;
    for (int32_t y = 0; y < H; y++)
      if (y < CY0 || y >= CY0 + CR) skyRow(y, 0);
  }
  for (int32_t r = 0; r < CR; r++) {
    const int32_t off = CA[r] >> 12;
    if (off != ROF[r]) {
      ROF[r] = off;
      skyRow(CY0 + r, off);
    }
  }
  memcpy(FB, SB, (size_t)N * 3);
  for (int32_t b = 0; b < 2; b++) beam(SBX[b], SA[b]);
  // the lamps in the blowers light the lot
  for (int32_t i = 0; i < nd; i++) pool(BX[i], BY[i], RA[i] * 4, COL[i * 6], COL[i * 6 + 1], COL[i * 6 + 2]);
  // the dancers, far ones first, each on its fan, arms behind the body
  for (int32_t j = 0; j < ND; j++) {
    const int32_t i = ORD[j];
    if (i >= nd) continue;
    const int32_t b = i * NN, ra = RA[i];
    const int32_t bw = (ra * 3) >> 9, bh = (ra * 2) >> 8;
    const int32_t bx = BX[i] >> 8, by = BY[i] >> 8;
    for (int32_t y = by - bh; y <= by + 1; y++)
      for (int32_t x = bx - bw; x <= bx + bw; x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        uint8_t* q = FB + (y * W + x) * 3;
        const uint8_t v = y == by - bh ? 58 : 22;
        q[0] = v;
        q[1] = v;
        q[2] = (uint8_t)(v + 6);
      }
    tube(b + NB, NA, (ra * 180) >> 8, i, true);
    tube(b + NB + NA, NA, (ra * 180) >> 8, i, true);
    tube(b, NB, ra, i, true);
  }
  for (int32_t p = 0; p < N; p++) {
    const uint8_t* q = FB + p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, q[0], q[1], q[2]);
  }
  PFCanvas::present();
}

void setup() { tables(); }
}  // namespace GrandOpening
