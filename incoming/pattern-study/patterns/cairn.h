// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cairn
// Author:  patternflow-lab
// Lineage: rock balancing and the cairn, read as the rocking block on its edge (Housner, 1963) and the block-stacking overhang problem; original code, pattern round 473.
// Twin:    incoming/pattern-study/patterns/cairn.js (the JavaScript is the source of truth)
//
// The device's copy of Cairn, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves the wind and the two cloud layers, then for
// each joint of the stack sums the mass, the centre and the wind's lever of the
// stones above it (64-bit sums), rocks the joint if that centre has left its
// support, and moves the falling stones, bouncing each once on the ledge. A
// frame paints the sky from two layers of smoothed 32 by 32 noise read every
// fourth LED and drawn on a line between, then each stone in its own box: the LED
// is turned into the stone's frame with four multiplies, the superellipse and
// its slope are read from tables, the normal is scaled by a table of inverse
// square roots, two lights are dotted with it, the grain reads the noise once
// or twice and a sine for banded stone. setup() builds the sine, the shape
// tables and the inverse square roots, and allocates the frame (24 KB) and the
// two larger tables (20 KB) once; the first update() sets the first cairn and
// runs 5 s of wind and cloud. No libm call runs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Cairn {
const char* NAME = "Cairn";
const char* const KNOB_LABELS[4] = {"Slab", "Dare", "Gust", "Courses"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 300;     // steps of wind and cloud run after the first cairn is set, 5 s
constexpr int32_t GY = 118;      // the top row of the ledge
constexpr int32_t GY8 = GY << 8;
constexpr int32_t TOP8 = 5 << 8;  // a stack stops growing above this
constexpr int NS = 22;            // stones a stack can hold
constexpr int NPOOL = 48;         // every stone there is, on the stack, in the hand or falling
constexpr int32_t RAD = 2670177;  // a radian in 2^24ths of a turn
constexpr int32_t PHREL = 1121474;  // 0.42 rad, past which a tipping stack is let go
constexpr int64_t KA = 118672;      // gravity as spin a step per LED of lever over LEDs squared
constexpr int32_t GF = 11;          // the same gravity in 256ths of an LED a step a step
constexpr int32_t NOPE = -(1 << 30);  // no place on the stack will bear another stone

float slabK = 0.0f, dareK = 2.0f, gustK = 0.0f, coursesK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t* RSQ = nullptr;   // 2^24/sqrt(n) for n in 1024..4095
static uint16_t PW[4 * 257];     // |u|^p
static uint16_t PD[4 * 257];     // |u|^(p-1)
static uint16_t GP[4 * 257];     // (1 - |u|^p)^(1/p)
static uint16_t* WZ = nullptr;   // (1 - f)^((p-1)/p)
static uint8_t* FB = nullptr;    // the frame, three bytes an LED

static const int32_t PEXP[4] = {2, 3, 4, 8};
static const int32_t FLAT[4] = {420, 1600, 2600, 3500};
static const int32_t CDA[4] = {2048, 2900, 3100, 3100};
static const int32_t CDB[4] = {2048, 800, 400, 0};
// the kinds of stone: colour, then the grain, 0 mottled, 1 banded, 2 veined
static const int32_t KIND[32] = {
    158, 154, 146, 0,  // granite
    70,  74,  82,  2,  // basalt
    182, 102, 68,  1,  // red sandstone
    204, 186, 146, 1,  // limestone
    226, 222, 212, 0,  // quartz
    82,  120, 96,  2,  // serpentine
    96,  108, 128, 1,  // slate
    196, 142, 74,  1,  // ochre
};
// the kinds each shape is drawn from
static const int32_t KINDS[4][5] = {{0, 1, 4, 5, 7}, {0, 2, 3, 1, 0}, {3, 2, 6, 0, 0}, {6, 2, 3, 6, 0}};
static const int32_t KN[4] = {5, 4, 4, 4};
static const int32_t TILT[4] = {4096, 3300, 2200, 700};  // how far each shape may rest askew, 4096ths of four degrees
static const int32_t ASP[8] = {2500, 3500, 2300, 3200, 1600, 2400, 600, 1050};

// every stone
static int32_t SA[NPOOL], SB[NPOOL], SC[NPOOL], SP[NPOOL], SK[NPOOL];
static int32_t SOX[NPOOL], SOY[NPOOL], SGA[NPOOL], SGF[NPOOL], SM[NPOOL], SE[NPOOL];
static int32_t PX[NPOOL], PY[NPOOL], PA[NPOOL];
static int32_t VX[NPOOL], VY[NPOOL], VA[NPOOL];
static uint8_t USED[NPOOL];
// the stack, bottom up
static int32_t KS[NS], RX[NS], RY[NS], RT[NS], JL[NS], JR[NS], JY[NS], JP[NS], JW[NS];
static int32_t FALL[NPOOL];
static uint8_t BOUNCED[NPOOL];  // a falling stone has hit the ledge once
// how far a turned stone reaches down, from the ellipse's reach toward the box's, in 4096ths, by shape
static const int32_t EXW[4] = {0, 1208, 1872, 2937};
static uint8_t NZ[1024];
static uint8_t LEDGE[W * (H - GY)];
static int32_t OUT[3];
static int32_t L[6];
static int32_t LIT[W];
static int32_t FOOT[W];  // the shade of the stack's foot on the ledge's lip, 256ths
static int32_t SMO[256];  // smoothstep over a cell, 256ths
static int32_t C1[8], C2[13];
static int32_t CD[17];  // the cloud read every fourth LED along a row
static int32_t SKR[17], SKG[17], SKB[17];  // and its colour there, 256ths

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0, t = 0, n = 0, nf = 0, mode = 0, timer = 0;
static int32_t hand = -1, hx = 0, hc = 0, ht = 0, h0 = 0, h1 = 0, ha = 0, hr = 0, lift = 0;
static int32_t bx = 32 << 8, lean = 1, wind = 0;
static int32_t cu1 = 0, cv1 = 0, cu2 = 0, cv2 = 0;
static int32_t gust = 0, gt = 0, ghold = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;

static bool ready() { return RSQ && WZ && FB; }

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
static inline int32_t sinA(int32_t a) { return SIN[(a >> 4) & 4095]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 4) + 1024) & 4095]; }

static int64_t isqrt(int64_t v) {
  if (v <= 0) return 0;
  int64_t lo = 0;
  int64_t hi = 1;
  while (hi * hi <= v) hi *= 2;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= v) lo = m;
    else hi = m;
  }
  return lo;
}
static int32_t powq(int32_t x, int32_t p) {
  int32_t r = 4096;
  for (int32_t i = 0; i < p; i++) r = (r * x) >> 12;
  return r;
}
static int32_t rootq(int32_t v, int32_t p) {
  int32_t lo = 0;
  int32_t hi = 4097;
  while (hi - lo > 1) {
    const int32_t m = (lo + hi) >> 1;
    if (powq(m, p) <= v) lo = m;
    else hi = m;
  }
  return lo;
}

void setup() {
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
  for (int i = 0; i < 256; i++) SMO[i] = (i * i * (768 - 2 * i)) >> 16;
  if (!RSQ) {
    RSQ = (int32_t*)PFMem::alloc(3072 * sizeof(int32_t));
    WZ = (uint16_t*)PFMem::alloc(4 * 1025 * sizeof(uint16_t));
    FB = (uint8_t*)PFMem::alloc(W * H * 3);
  }
  if (!ready()) return;
  for (int i = 0; i < 3072; i++) RSQ[i] = (int32_t)isqrt((int64_t)281474976710656LL / (1024 + i));
  for (int c = 0; c < 4; c++) {
    const int32_t p = PEXP[c];
    for (int i = 0; i <= 256; i++) {
      PW[c * 257 + i] = (uint16_t)powq(i << 4, p);
      PD[c * 257 + i] = (uint16_t)powq(i << 4, p - 1);
      GP[c * 257 + i] = (uint16_t)rootq(4096 - PW[c * 257 + i], p);
    }
    for (int j = 0; j <= 1024; j++) WZ[c * 1025 + j] = (uint16_t)rootq(powq(4096 - (j << 2), p - 1), p);
  }
  inited = false;
  tacc = 0;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(slabK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(dareK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(gustK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(coursesK * 4096.0f)));
}

static inline int32_t courses() { return 4 + (((k4V + 4096) * 14 + 4096) >> 13); }

static int32_t allocStone() {
  for (int i = 0; i < NPOOL; i++) {
    if (!USED[i]) {
      USED[i] = 1;
      return i;
    }
  }
  return -1;
}

// a new stone for course k of a stack meant to be nT high, with room of height left
static void makeStone(int32_t id, int32_t k, int32_t nT, int32_t room) {
  const int32_t nr = nT - k > 1 ? nT - k : 1;
  int32_t tt = ((k1V + 4096) * 3) >> 1;
  tt += rndInt(7373) - 3686;
  const int32_t pos = (k * 8192) / (nT > 1 ? nT - 1 : 1) - 4096;
  tt += (((k2V - 4096) * 3) >> 2) * pos >> 12;
  int32_t c = (tt + 2048) >> 12;
  c = c < 0 ? 0 : c > 3 ? 3 : c;
  const int32_t r = k2V;
  const int32_t slope = r <= 4096 ? -4200 + ((r * 1600) >> 12) : -2600 + (((r - 4096) * 5600) >> 12);
  const int32_t taper = 4096 - (slope >> 1) + (k * slope) / (nT > 1 ? nT - 1 : 1);
  int32_t b = (((room / nr) >> 1) * taper) >> 12;
  b = (b * (3500 + rndInt(1200))) >> 12;
  if (b < 400) b = 400;
  if (b > 3700) b = 3700;
  const int32_t asp = ASP[c * 2] + rndInt(ASP[c * 2 + 1] - ASP[c * 2]);
  int32_t a = (b * 4096) / asp;
  if (a > 4800) a = 4800;
  if (a < 800) a = 800;
  if (b > a) b = a;
  SA[id] = a;
  SB[id] = b;
  SP[id] = c;
  SC[id] = (a * CDA[c] + b * CDB[c]) >> 12;
  SK[id] = KINDS[c][rndInt(KN[c])];
  SOX[id] = rndInt(32768);
  SOY[id] = rndInt(32768);
  SGA[id] = rndInt(2048) - 1024;
  SGF[id] = 37 + rndInt(48);
  SM[id] = (a >> 5) * (b >> 5) * (SC[id] >> 5) + 1;
  SE[id] = (b >> 5) * (SC[id] >> 5) + 1;
}

// where stone id's centre rests if set dx off stone k-1 at tilt tr, and where the two touch
static void rest(int32_t k, int32_t id, int32_t dx, int32_t tr) {
  if (k == 0) {
    OUT[0] = bx + dx;
    OUT[1] = GY8 - SB[id];
    OUT[2] = bx + dx;
    return;
  }
  const int32_t lo = KS[k - 1];
  const int32_t xl = RX[k - 1];
  const int32_t yl = RY[k - 1];
  const int32_t x = xl + dx;
  const int32_t al = SA[lo];
  const int32_t ah = SA[id];
  const int32_t sl = sinA(RT[k - 1]);
  const int32_t sh = sinA(tr);
  int32_t best = 1 << 30;
  int32_t bxx = x;
  for (int32_t s = -32; s <= 32; s++) {
    const int32_t px = xl + ((al * s) >> 5);
    const int32_t uh = px - x;
    if (uh <= -ah || uh >= ah) continue;
    const int32_t ul = ((s < 0 ? -s : s) * 256) >> 5;
    const int32_t ui = ((uh < 0 ? -uh : uh) * 256) / ah;
    const int32_t top = yl - ((SB[lo] * GP[SP[lo] * 257 + ul]) >> 12) + (((px - xl) * sl) >> 14);
    const int32_t y = top - ((SB[id] * GP[SP[id] * 257 + ui]) >> 12) - ((uh * sh) >> 14);
    if (y < best) {
      best = y;
      bxx = px;
    }
  }
  if (best == (1 << 30)) {
    best = yl - SB[lo] - SB[id];
    bxx = x;
  }
  OUT[0] = x;
  OUT[1] = best;
  OUT[2] = bxx;
}

// the support of joint k once stone k sits at RX[k], touching the stone below at cx
static void support(int32_t k, int32_t cx) {
  const int32_t id = KS[k];
  const int32_t fh = (SA[id] * FLAT[SP[id]]) >> 12;
  int32_t lo;
  int32_t hi;
  if (k == 0) {
    lo = RX[0] - fh;
    hi = RX[0] + fh;
  } else {
    const int32_t dn = KS[k - 1];
    const int32_t fl = (SA[dn] * FLAT[SP[dn]]) >> 12;
    lo = imax(RX[k - 1] - fl, RX[k] - fh);
    hi = imin(RX[k - 1] + fl, RX[k] + fh);
  }
  if (hi - lo < 256) {
    lo = cx - 128;
    hi = cx + 128;
  }
  JL[k] = lo;
  JR[k] = hi;
}

// where the builder sets the next stone: within what every joint below will bear, by Dare
static int32_t placeOffset(int32_t k, int32_t id) {
  if (k == 0) return 0;
  int64_t lo = -(1 << 20);
  int64_t hi = 1 << 20;
  const int64_t mk = SM[id];
  const int32_t r = k2V;
  int64_t S = 0;
  int64_t M = 0;
  for (int32_t j = k - 1; j >= 0; j--) {
    S += (int64_t)SM[KS[j]] * RX[j];
    M += SM[KS[j]];
    const int32_t mg = ((JR[j] - JL[j]) * (8192 - r)) >> 16;
    const int64_t a = (((int64_t)(JL[j] + mg)) * (M + mk) - S) / mk - RX[k - 1];
    const int64_t b = (((int64_t)(JR[j] - mg)) * (M + mk) - S) / mk - RX[k - 1];
    if (a > lo) lo = a;
    if (b < hi) hi = b;
  }
  const int32_t dn = KS[k - 1];
  const int32_t fl = (SA[dn] * FLAT[SP[dn]]) >> 12;
  const int32_t own = fl > 160 ? fl - ((fl * (8192 - r)) >> 15) : 120;
  if (-own > lo) lo = -own;
  if (own < hi) hi = own;
  if (lo > hi) return NOPE;
  const int32_t mid = (int32_t)((lo + hi) >> 1);
  const int32_t half = (int32_t)((hi - lo) >> 1);
  int32_t f;
  if (r <= 4096) {
    f = ((rndInt(8193) - 4096) * ((r * 4096) >> 12)) >> 12;
  } else {
    int64_t d = lean * ((own * (r - 4096)) >> 12) + (((rndInt(8193) - 4096) * own) >> 15);
    if (d < lo) d = lo;
    if (d > hi) d = hi;
    return (int32_t)d;
  }
  return mid + ((half * f) >> 12);
}

static void beginCairn() {
  bx = (20 << 8) + rndInt(24 << 8);
  lean = rndInt(2) ? 1 : -1;
}

static void startLower() {
  const int32_t k = n;
  const int32_t id = allocStone();
  if (id < 0) return;
  if (k == 0) beginCairn();
  const int32_t nT = courses();
  const int32_t top = k == 0 ? GY8 : RY[k - 1] - SB[KS[k - 1]];
  makeStone(id, k, nT, top - TOP8);
  if (top - 2 * SB[id] < TOP8 - 512) {
    USED[id] = 0;
    mode = 2;
    timer = 300 + rndInt(420);
    return;
  }
  const int32_t d = placeOffset(k, id);
  if (d == NOPE) {
    USED[id] = 0;
    mode = 2;
    timer = 360 + rndInt(600);
    return;
  }
  hr = (((((rndInt(1457) - 728) * TILT[SP[id]]) >> 12) * k2V) >> 12);
  rest(k, id, d, hr);
  hand = id;
  hx = OUT[0];
  h1 = OUT[1];
  h0 = -SB[id] - 512;
  hc = OUT[2];
  ha = rndInt(2400) - 1200;
  ht = 0;
  mode = 1;
}

static void settle() {
  const int32_t k = n;
  const int32_t id = hand;
  KS[k] = id;
  RX[k] = hx;
  RY[k] = h1;
  RT[k] = hr;
  int32_t ui = ((hc > hx ? hc - hx : hx - hc) * 256) / SA[id];
  if (ui > 256) ui = 256;
  JY[k] = k == 0 ? GY8 : h1 + ((SB[id] * GP[SP[id] * 257 + ui]) >> 12) + (((hc - hx) * sinA(hr)) >> 14);
  JP[k] = 0;
  JW[k] = 0;
  n = k + 1;
  support(k, hc);
  hand = -1;
  if (n >= courses() || n >= NS) {
    mode = 2;
    timer = 360 + rndInt(600);
  } else {
    mode = 0;
    timer = 60 + rndInt(70);
  }
}

// where every stone on the stack is now, each joint's tilt turning everything above it about its edge
static void pose() {
  for (int32_t k = 0; k < n; k++) {
    int32_t x = RX[k];
    int32_t y = RY[k];
    int32_t a = RT[k];
    for (int32_t j = k; j >= 0; j--) {
      if (JP[j] == 0) continue;
      const int32_t ph = JP[j] >> 8;
      const int32_t pxv = JP[j] > 0 ? JR[j] : JL[j];
      const int32_t pyv = JY[j];
      const int32_t c = cosA(ph);
      const int32_t s = sinA(ph);
      const int32_t dx = x - pxv;
      const int32_t dy = y - pyv;
      x = pxv + ((dx * c - dy * s) >> 14);
      y = pyv + ((dx * s + dy * c) >> 14);
      a += ph;
    }
    PX[KS[k]] = x;
    PY[KS[k]] = y;
    PA[KS[k]] = a;
  }
}

// let everything from joint j up go, with the speed it has turning about the joint's edge
// where the stone in the builder's hand is, on its way down (mode 1) or up (mode 3)
static void handPose() {
  const int32_t id = hand;
  int32_t s = (ht * 4096) / (mode == 1 ? 80 : 70);
  if (s > 4096) s = 4096;
  const int32_t e = (((s * s) >> 12) * (12288 - 2 * s)) >> 12;
  PX[id] = hx;
  if (mode == 1) {
    PY[id] = h0 + (((h1 - h0) * e) >> 12);
    PA[id] = hr + (((ha - hr) * (4096 - e)) >> 12);
  } else {
    PY[id] = h1 + (((h0 - h1) * e) >> 12);
    PA[id] = ha;
  }
}

static void release(int32_t j) {
  pose();
  const int32_t w = JW[j];
  const int32_t pxv = JP[j] > 0 ? JR[j] : JL[j];
  const int32_t pyv = JY[j];
  for (int32_t k = j; k < n; k++) {
    const int32_t id = KS[k];
    const int32_t dx = PX[id] - pxv;
    const int32_t dy = PY[id] - pyv;
    VX[id] = (int32_t)(((int64_t)-dy * w) / RAD);
    VY[id] = (int32_t)(((int64_t)dx * w) / RAD);
    VA[id] = w >> 8;
    BOUNCED[id] = 0;
    FALL[nf++] = id;
  }
  n = j;
  if (mode == 1) {
    // the builder was setting a stone: it takes it back up from where it is
    handPose();
    h1 = PY[hand];
    ha = PA[hand];
    ht = 0;
    mode = 3;
  }
  if (mode == 3) lift = 1;  // finish taking the stone in hand away, then wait
  else {
    mode = 0;
    timer = 100 + rndInt(80);
  }
}

static void physics(bool rocks) {
  const int32_t S = (k3V + 4096) >> 1;
  t = (t + 1) & 65535;
  if (gt > 0) gt--;
  else {
    gt = 140 + rndInt(420);
    const int32_t r = rndInt(4096);
    const int32_t amp = (((((r * r) >> 12) * r) >> 12) * 1000) >> 12;
    gust = (rndInt(4) ? 1 : -1) * (120 + amp);
    ghold = 30 + rndInt(110);
  }
  if (ghold > 0) ghold--;
  else gust = 0;
  const int32_t breeze = (sinA(t * 151) + (sinA(t * 97 + 9000) >> 1)) >> 8;
  const int32_t target = (((gust + breeze) * S) >> 12) + ((S * 40) >> 12);
  wind += (target - wind) >> 4;
  const int32_t cs = 5 + (wind >> 3);
  cu1 = (cu1 + cs * 12) & 2097151;
  cu2 = (cu2 + cs * 44) & 2097151;
  cv1 = (cv1 + 23) & 2097151;
  cv2 = (cv2 - 41) & 2097151;

  if (!rocks) return;
  int32_t nn = n;
  for (int32_t j = 0; j < nn; j++) {
    int64_t M = 0;
    int64_t S1 = 0;
    int64_t SY = 0;
    int64_t SEH = 0;
    int32_t AA = 0;
    for (int32_t k = j; k < nn; k++) {
      const int32_t id = KS[k];
      M += SM[id];
      S1 += (int64_t)SM[id] * RX[k];
      SY += (int64_t)SM[id] * RY[k];
      AA += SA[id];
    }
    const int32_t X = (int32_t)(S1 / M);
    const int32_t Y = (int32_t)(SY / M);
    int32_t h = JY[j] - Y;
    if (h < 64) h = 64;
    for (int32_t k = j; k < nn; k++) {
      const int32_t id = KS[k];
      int32_t hk = JY[j] - RY[k];
      if (hk < 0) hk = 0;
      SEH += (int64_t)SE[id] * hk;
    }
    const int32_t Xe = X + (int32_t)(((int64_t)wind * SEH) / (M * 64));
    const int32_t ab = AA / (nn - j);
    const int64_t R2 = (((int64_t)h * h + ((ab * ab) >> 2)) >> 8) + 1;
    const int32_t ph = JP[j];
    int32_t w = JW[j];
    const int32_t tilt = (int32_t)(((int64_t)(ph < 0 ? -ph : ph) * h) / RAD);
    if (ph == 0 && w == 0) {
      const int32_t lr = JR[j] - Xe;
      const int32_t ll = Xe - JL[j];
      if (lr < 0) w = (int32_t)((KA * -lr) / R2) + 1;
      else if (ll < 0) w = -(int32_t)((KA * -ll) / R2) - 1;
      else continue;
    } else {
      const int32_t d = ph > 0 || (ph == 0 && w > 0) ? 1 : -1;
      const int32_t lever = d > 0 ? JR[j] - Xe - tilt : Xe - JL[j] - tilt;
      w += -d * (int32_t)((KA * lever) / R2);
      w -= w >> 7;
    }
    const int32_t np = ph + w;
    if ((ph > 0 && np <= 0) || (ph < 0 && np >= 0)) {
      JP[j] = 0;
      w = -((w * 3) >> 3);
      if (w < 2500 && w > -2500) w = 0;
      JW[j] = w;
      continue;
    }
    JP[j] = np;
    JW[j] = w;
    if (np > PHREL || np < -PHREL) {
      release(j);
      nn = n;
      break;
    }
  }

  int32_t m = 0;
  for (int32_t i = 0; i < nf; i++) {
    const int32_t id = FALL[i];
    VY[id] += GF;
    PX[id] += VX[id];
    PY[id] += VY[id];
    PA[id] += VA[id];
    // the first time it comes down on the ledge it bounces, slows and rolls, then goes over the lip
    if (BOUNCED[id] == 0 && VY[id] > 0 && PX[id] > 0 && PX[id] < W << 8) {
      const int32_t sa = sinA(PA[id]);
      const int32_t ca = cosA(PA[id]);
      const int32_t ys = (SA[id] * (sa < 0 ? -sa : sa)) >> 14;
      const int32_t yc = (SB[id] * (ca < 0 ? -ca : ca)) >> 14;
      const int32_t ell = (int32_t)isqrt((int64_t)ys * ys + (int64_t)yc * yc);
      const int32_t ext = ell + (((ys + yc - ell) * EXW[SP[id]]) >> 12);
      if (PY[id] + ext > GY8) {
        PY[id] = GY8 - ext;
        VY[id] = -(VY[id] >> 1);
        VX[id] = (VX[id] * 5) >> 3;
        VA[id] = (VA[id] + (VX[id] * 10430) / ext) >> 1;
        BOUNCED[id] = 1;
      }
    }
    const int32_t r = SA[id] > SB[id] ? SA[id] : SB[id];
    if (PY[id] - r > (H << 8) || PX[id] + r < 0 || PX[id] - r > W << 8) USED[id] = 0;
    else FALL[m++] = id;
  }
  nf = m;
}

static void startLift() {
  for (int32_t j = 0; j < n; j++) {
    JP[j] = 0;
    JW[j] = 0;
  }
  const int32_t k = n - 1;
  hand = KS[k];
  hx = RX[k];
  h1 = RY[k];
  h0 = -SB[hand] - 512;
  ha = RT[k];
  ht = 0;
  n = k;
  mode = 3;
}

static void builder() {
  const int32_t nT = courses();
  if (mode == 1) {
    ht++;
    if (ht >= 80) settle();
    return;
  }
  if (mode == 3) {
    ht++;
    if (ht >= 70) {
      USED[hand] = 0;
      hand = -1;
      lift--;
      if (lift > 0 && n > 0) startLift();
      else {
        mode = 0;
        timer = 60 + rndInt(60);
      }
    }
    return;
  }
  if (timer > 0) {
    timer--;
    if (mode == 2 && n < nT && n < NS) timer = 0;
    if (mode == 0 && n > nT) {
      lift = n - nT;
      startLift();
    }
    return;
  }
  if (mode == 2) {
    if (n > 0 && rndInt(5) == 0) lift = n;
    else lift = n > 1 ? 1 + rndInt(n - 1) : 1;
    if (n > 0) startLift();
    else mode = 0;
    return;
  }
  if (n > nT) {
    lift = n - nT;
    startLift();
    return;
  }
  if (n >= nT) {
    mode = 2;
    timer = 360 + rndInt(600);
    return;
  }
  startLower();
}

static void step() {
  physics(true);
  builder();
}

static void begin() {
  seed = rnd32() | 1u;
  for (int i = 0; i < 1024; i++) NZ[i] = (uint8_t)(nextR() >> 24);
  for (int i = 0; i < W * (H - GY); i++) LEDGE[i] = (uint8_t)(nextR() >> 24);
  for (int i = 0; i < NPOOL; i++) USED[i] = 0;
  n = 0;
  nf = 0;
  mode = 0;
  timer = 0;
  hand = -1;
  hx = 0;
  hc = 0;
  ht = 0;
  h0 = 0;
  h1 = 0;
  ha = 0;
  hr = 0;
  lift = 0;
  bx = 32 << 8;
  lean = 1;
  wind = 0;
  cu1 = 0;
  cv1 = 0;
  cu2 = 0;
  cv2 = 0;
  gust = 0;
  gt = 0;
  ghold = 0;
  t = rndInt(30000);
  const int32_t nT = courses();
  for (int32_t k = 0; k < nT; k++) {
    startLower();
    if (mode != 1) break;
    settle();
  }
  if (mode != 2) {
    mode = 2;
    timer = 360 + rndInt(600);
  }
  for (int32_t k = 0; k < PRE; k++) physics(false);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &slabK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dareK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gustK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &coursesK, -1.0f, 1.0f, 2.0f / 48.0f);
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

// a noise read at 4 LEDs a cell, 0..255
static inline int32_t noise(int32_t u, int32_t v) {
  const int32_t ix = (u >> 10) & 31;
  const int32_t iy = (v >> 10) & 31;
  const int32_t fx = (u >> 2) & 255;
  const int32_t fy = (v >> 2) & 255;
  const int32_t a = NZ[iy * 32 + ix];
  const int32_t b = NZ[iy * 32 + ((ix + 1) & 31)];
  const int32_t c = NZ[((iy + 1) & 31) * 32 + ix];
  const int32_t d = NZ[((iy + 1) & 31) * 32 + ((ix + 1) & 31)];
  const int32_t top = a * 256 + (b - a) * fx;
  const int32_t bot = c * 256 + (d - c) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}

// a smoother noise for the clouds, read in 65536ths of a cell
static inline int32_t cnoise(int32_t u, int32_t v) {
  const int32_t ix = (u >> 16) & 31;
  const int32_t iy = (v >> 16) & 31;
  const int32_t fx = SMO[(u >> 8) & 255];
  const int32_t fy = SMO[(v >> 8) & 255];
  const int32_t a = NZ[iy * 32 + ix];
  const int32_t b = NZ[iy * 32 + ((ix + 1) & 31)];
  const int32_t c = NZ[((iy + 1) & 31) * 32 + ix];
  const int32_t d = NZ[((iy + 1) & 31) * 32 + ((ix + 1) & 31)];
  const int32_t top = a * 256 + (b - a) * fx;
  const int32_t bot = c * 256 + (d - c) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}

// one row of the cloud noise, the columns of cells a row crosses read down to the row first
static void rowNoise(int32_t* C, int32_t v, int32_t base, int32_t cnt) {
  const int32_t iy = (v >> 16) & 31;
  const int32_t fy = SMO[(v >> 8) & 255];
  const uint8_t* r0 = NZ + iy * 32;
  const uint8_t* r1 = NZ + ((iy + 1) & 31) * 32;
  for (int32_t i = 0; i < cnt; i++) {
    const int32_t c = (base + i) & 31;
    C[i] = r0[c] * 256 + (r1[c] - r0[c]) * fy;
  }
}

// how much of the low sun gets through the clouds at a point, 4096ths
static int32_t sunAt(int32_t x8, int32_t y8) {
  const int32_t nz = cnoise(x8 * 13 + cu1 + 524288, y8 * 13 + cv1);
  int32_t s = 1600 + (nz - 96) * 52;
  if (s < 1600) s = 1600;
  if (s > 4096) s = 4096;
  return s;
}

// ux, ua: the middle and half width of the stone sitting on this one, whose foot shades its top; ua 0 for none
static void drawStone(int32_t id, int32_t sun, int32_t ux, int32_t ua) {
  const int32_t a = SA[id];
  const int32_t b = SB[id];
  const int32_t c = SP[id];
  const int32_t cx = PX[id];
  const int32_t cy = PY[id];
  const int32_t an = PA[id];
  const int32_t ca = cosA(an);
  const int32_t sa = sinA(an);
  // the box round the turned stone
  const int32_t aca = ca < 0 ? -ca : ca;
  const int32_t asa = sa < 0 ? -sa : sa;
  const int32_t rx = ((a * aca + b * asa) >> 14) + 256;
  const int32_t ry = ((a * asa + b * aca) >> 14) + 256;
  const int32_t x0 = imax(0, (cx - rx) >> 8);
  const int32_t x1 = imin(W - 1, (cx + rx) >> 8);
  const int32_t y0 = imax(0, (cy - ry) >> 8);
  const int32_t y1 = imin(H - 1, (cy + ry) >> 8);
  if (x0 > x1 || y0 > y1) return;
  const int32_t ia = 16777216 / a;
  const int32_t ib = 16777216 / b;
  int32_t nkx = (b >> 4) * (SC[id] >> 4);
  int32_t nky = (a >> 4) * (SC[id] >> 4);
  int32_t nkz = (a >> 4) * (b >> 4);
  const int32_t nk = imax(nkx, imax(nky, nkz));
  nkx = (nkx * 4096) / nk;
  nky = (nky * 4096) / nk;
  nkz = (nkz * 4096) / nk;
  const int32_t l1x = (L[0] * ca + L[1] * sa) >> 14;
  const int32_t l1y = (-L[0] * sa + L[1] * ca) >> 14;
  const int32_t l2x = (L[3] * ca + L[4] * sa) >> 14;
  const int32_t l2y = (-L[3] * sa + L[4] * ca) >> 14;
  const int32_t l1z = L[2];
  const int32_t l2z = L[5];
  const int32_t gka = (PEXP[c] * 1048576) / a;
  const int32_t gkb = (PEXP[c] * 1048576) / b;
  const int32_t gmax = gka > gkb ? gka + (gkb >> 1) : gkb + (gka >> 1);
  const int32_t kd = SK[id] * 4;
  const int32_t ar = KIND[kd];
  const int32_t ag = KIND[kd + 1];
  const int32_t abl = KIND[kd + 2];
  const int32_t grain = KIND[kd + 3];
  const int32_t r1 = (ar * 330) >> 8;
  const int32_t r2 = (ar * 84) >> 8;
  const int32_t r0 = (ar * 26) >> 8;
  const int32_t g1 = (ag * 275) >> 8;
  const int32_t g2 = (ag * 106) >> 8;
  const int32_t g0 = (ag * 28) >> 8;
  const int32_t b1 = (abl * 210) >> 8;
  const int32_t b2 = (abl * 144) >> 8;
  const int32_t b0 = (abl * 38) >> 8;
  const int32_t ox = SOX[id];
  const int32_t oy = SOY[id];
  const int32_t gsl = SGA[id];
  const int32_t gfq = SGF[id];
  const int32_t vc = cosA(gsl * 8);
  const int32_t vs = sinA(gsl * 8);
  const uint16_t* pw = PW + c * 257;
  const uint16_t* pd = PD + c * 257;
  const uint16_t* wz = WZ + c * 1025;
  const int32_t dx0 = (x0 << 8) + 128 - cx;
  const int32_t sca = ca * 256;
  const int32_t ssa = sa * 256;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << 8) + 128 - cy;
    int32_t luq = dx0 * ca + dy * sa;
    int32_t lvq = -dx0 * sa + dy * ca;
    uint8_t* px = FB + (y * W + x0) * 3;
    for (int32_t x = x0; x <= x1; x++, luq += sca, lvq -= ssa, px += 3) {
      const int32_t lu = luq >> 14;
      const int32_t lv = lvq >> 14;
      const int32_t au = lu < 0 ? -lu : lu;
      const int32_t av = lv < 0 ? -lv : lv;
      if (au >= a || av >= b) continue;
      const int32_t ui = (au * ia) >> 16;
      const int32_t vi = (av * ib) >> 16;
      const int32_t f = pw[ui] + pw[vi];
      if (f >= 4096) continue;
      const int32_t pu = pd[ui];
      const int32_t pv = pd[vi];
      int32_t cov = 256;
      const int32_t room = (4096 - f) * 2;
      if (room < gmax) {
        const int32_t gu = (pu * gka) >> 12;
        const int32_t gv = (pv * gkb) >> 12;
        const int32_t gm = gu > gv ? gu + (gv >> 1) : gv + (gu >> 1);
        if (room < gm) cov = 128 + ((4096 - f) * 256) / gm;
      }
      int32_t nx = (pu * nkx) >> 12;
      int32_t ny = (pv * nky) >> 12;
      const int32_t nz = (wz[f >> 2] * nkz) >> 12;
      if (lu < 0) nx = -nx;
      if (lv < 0) ny = -ny;
      int32_t q = nx * nx + ny * ny + nz * nz;
      if (q < 1024) q = 1024;
      int32_t e = 20 - __builtin_clz((uint32_t)q);
      if (e < 0) e = 0;
      if (e & 1) e++;
      const int32_t R = RSQ[(q >> e) - 1024] >> 4;
      const int32_t sh = 8 + (e >> 1);
      int32_t d1 = (((((nx * l1x + ny * l1y + nz * l1z) >> 12) * R) >> sh) * sun) >> 12;
      int32_t d2 = (((nx * l2x + ny * l2y + nz * l2z) >> 12) * R) >> sh;
      if (d1 < 0) d1 = 0;
      if (d2 < 0) d2 = 0;
      const int32_t gu2 = lu + ox;
      const int32_t gv2 = lv + oy;
      int32_t tex = 0;
      const int32_t n1 = noise(gu2, gv2);
      if (grain == 0) {
        tex = ((n1 - 128) * 3) >> 3;
        tex += (noise(gu2 * 3, gv2 * 3) - 128) >> 2;
      } else if (grain == 1) {
        const int32_t ph = (lv + ((lu * gsl) >> 12)) * gfq + (n1 - 128) * 96;
        tex = ((sinA(ph) * 30) >> 14) + ((n1 - 128) >> 3);
      } else {
        tex = ((n1 - 128) * 3) >> 3;
        const int32_t vd = ((lu * vc + lv * vs) >> 14) - ((n1 - 128) << 1);
        const int32_t vm = vd < 0 ? -vd : vd;
        if (vm < 110) tex += 70 - (vm * 70) / 110;
      }
      const int32_t alb = 256 + tex;
      int32_t rr = ((((d1 * r1 + d2 * r2) >> 12) + r0) * alb) >> 8;
      int32_t gg = ((((d1 * g1 + d2 * g2) >> 12) + g0) * alb) >> 8;
      int32_t bb = ((((d1 * b1 + d2 * b2) >> 12) + b0) * alb) >> 8;
      if (rr > 255) rr = 255;
      if (gg > 255) gg = 255;
      if (bb > 255) bb = 255;
      if (rr < 0) rr = 0;
      if (gg < 0) gg = 0;
      if (bb < 0) bb = 0;
      if (ua > 0 && lv < 0 && f > 2000) {
        const int32_t du = (x << 8) + 128 - ux;
        if (du > -ua && du < ua) {
          const int32_t k = 256 - (((f - 2000) * 110) >> 11);
          rr = (rr * k) >> 8;
          gg = (gg * k) >> 8;
          bb = (bb * k) >> 8;
        }
      }
      if (cov < 256) {
        rr = (rr * cov + px[0] * (256 - cov)) >> 8;
        gg = (gg * cov + px[1] * (256 - cov)) >> 8;
        bb = (bb * cov + px[2] * (256 - cov)) >> 8;
      }
      px[0] = (uint8_t)rr;
      px[1] = (uint8_t)gg;
      px[2] = (uint8_t)bb;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  const int32_t sw = sinA(t * 6) >> 4;
  const int32_t az = -9100 + ((sw * 3) >> 1);
  const int32_t el = 4600;
  L[0] = (sinA(az) * cosA(el)) >> 16;
  L[1] = -(cosA(az) * cosA(el)) >> 16;
  L[2] = sinA(el) >> 2;
  const int32_t az2 = 13000;
  const int32_t el2 = 5400;
  L[3] = (sinA(az2) * cosA(el2)) >> 16;
  L[4] = -(cosA(az2) * cosA(el2)) >> 16;
  L[5] = sinA(el2) >> 2;
  const int32_t warm = 2048 + (sinA(t * 4 + 20000) >> 3);
  const int32_t cover = 104 + (((2048 - ((k3V + 4096) >> 1)) * 28) >> 11);
  // the sky with two layers of cloud going by on the wind
  for (int32_t y = 0; y < GY; y++) {
    const int32_t tt = (y * 4096) / GY;
    const int32_t r = 8 + ((tt * (16 + ((warm * 24) >> 12))) >> 12);
    const int32_t g = 10 + ((tt * (10 + ((warm * 6) >> 12))) >> 12);
    const int32_t b = 28 + ((tt * (14 - ((warm * 8) >> 12))) >> 12);
    const int32_t cr = 18 + ((tt * (44 + ((warm * 30) >> 12))) >> 12);
    const int32_t cg = 19 + ((tt * 22) >> 12);
    const int32_t cb = 34 + ((tt * 8) >> 12);
    const int32_t b1 = cu1 >> 16;
    const int32_t b2 = cu2 >> 16;
    rowNoise(C1, y * 10923 + cv1, b1, 6);
    rowNoise(C2, y * 16384 + cv2 + 1048576, b2, 8);
    // the two layers read every fourth LED, and the LEDs between read off a line
    int32_t u1 = cu1;
    int32_t u2 = cu2;
    for (int k = 0; k <= 16; k++, u1 += 11916, u2 += 23832) {
      const int32_t i1 = (u1 >> 16) - b1;
      const int32_t i2 = (u2 >> 16) - b2;
      const int32_t f1 = SMO[(u1 >> 8) & 255];
      const int32_t f2 = SMO[(u2 >> 8) & 255];
      const int32_t n1 = (C1[i1] * 256 + (C1[i1 + 1] - C1[i1]) * f1) >> 16;
      const int32_t n2 = (C2[i2] * 256 + (C2[i2 + 1] - C2[i2]) * f2) >> 16;
      CD[k] = ((n1 * 5) >> 3) + ((n2 * 3) >> 3);
    }
    for (int k = 0; k <= 16; k++) {
      int32_t dn = (CD[k] - cover) * 4;
      if (dn < 0) dn = 0;
      if (dn > 256) dn = 256;
      SKR[k] = (r << 8) + cr * dn;
      SKG[k] = (g << 8) + cg * dn;
      SKB[k] = (b << 8) + cb * dn;
    }
    uint8_t* px = FB + y * W * 3;
    for (int k = 0; k < 16; k++) {
      int32_t vr = SKR[k];
      int32_t vg = SKG[k];
      int32_t vb = SKB[k];
      const int32_t er = (SKR[k + 1] - vr) >> 2;
      const int32_t eg = (SKG[k + 1] - vg) >> 2;
      const int32_t eb = (SKB[k + 1] - vb) >> 2;
      for (int j = 0; j < 4; j++, px += 3, vr += er, vg += eg, vb += eb) {
        px[0] = (uint8_t)(vr >> 8);
        px[1] = (uint8_t)(vg >> 8);
        px[2] = (uint8_t)(vb >> 8);
      }
    }
  }
  // the ledge, in and out of the sun
  for (int32_t x = 0; x < W; x++) {
    LIT[x] = sunAt((x << 8) + 128, GY8);
    FOOT[x] = 256;
  }
  if (n > 0) {
    const int32_t id = KS[0];
    const int32_t fx0 = (PX[id] - SA[id] + 384) >> 8;
    const int32_t fx1 = (PX[id] + SA[id] - 384) >> 8;
    for (int32_t x = fx0 - 1; x <= fx1 + 1; x++)
      if (x >= 0 && x < W) FOOT[x] = x < fx0 || x > fx1 ? 200 : 140;
  }
  for (int32_t y = GY; y < H; y++) {
    uint8_t* px = FB + y * W * 3;
    for (int32_t x = 0; x < W; x++) {
      const int32_t nz = LEDGE[(y - GY) * W + x];
      const int32_t lip = y == GY ? 34 : y == GY + 1 ? 14 : 0;
      int32_t v = 14 + ((((nz >> 4) + lip + 12 - (y - GY)) * LIT[x]) >> 12);
      if (y < GY + 2) v = (v * FOOT[x]) >> 8;
      px[0] = (uint8_t)v;
      px[1] = (uint8_t)((v * 15) >> 4);
      px[2] = (uint8_t)((v * 14) >> 4);
      px += 3;
    }
  }
  pose();
  for (int32_t k = 0; k < n; k++) {
    const int32_t id = KS[k];
    const int32_t up = k + 1 < n ? KS[k + 1] : -1;
    drawStone(id, sunAt(PX[id], PY[id]), up >= 0 ? PX[up] : 0, up >= 0 ? SA[up] - 128 : 0);
  }
  if (hand >= 0) {
    const int32_t id = hand;
    handPose();
    drawStone(id, sunAt(PX[id], PY[id]), 0, 0);
  }
  for (int32_t i = 0; i < nf; i++) drawStone(FALL[i], sunAt(PX[FALL[i]], PY[FALL[i]]), 0, 0);
  for (int32_t y = 0; y < FRAME_H; y++) {
    const uint8_t* px = FB + y * W * 3;
    for (int32_t x = 0; x < FRAME_W; x++) {
      PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
      px += 3;
    }
  }
  PFCanvas::present();
}
}  // namespace Cairn
