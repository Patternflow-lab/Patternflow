// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Crossed Wires
// Author:  patternflow-lab
// Lineage: Valentino Braitenberg, Vehicles: Experiments in Synthetic Psychology (1984), vehicles 2a, 2b, 3a and 3b; original, pattern round 610
// Twin:    incoming/pattern-study/patterns/crossed-wires.js (the JavaScript is the source of truth)
//
// The device's copy of Crossed Wires, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// tiled floor, the beacons' light by distance and one over the distance, and
// takes 128 KB from the heap there: the frame's three colour sums, the floor
// and four tables. Turning Drop rebuilds the hanging bulbs' table, 4096
// entries. A tick reads two eyes on each of up to 24 carts against four bulbs
// and every beacon, steers and moves the carts and presses every pair that
// touches. A frame reckons the bulbs' light on a grid of every other LED, 33
// by 65 points, lights every LED once from it and the floor's own tone, then
// adds each beacon's pool, paints each cart and its shadow over the box that
// holds it and each bulb's glare. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CrossedWires {
const char* NAME = "Crossed Wires";
const char* const KNOB_LABELS[4] = {"Temper", "Carts", "Beacons", "Drop"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;
constexpr int32_t NC = 24;
constexpr int32_t NL = 4;
constexpr int32_t COUNTS[5] = {3, 6, 10, 16, 24};
constexpr int32_t TN = 4096;
constexpr int32_t BR = 15;
constexpr int32_t CEIL = 64;

constexpr int32_t CROSS[4] = {0, 0, 256, 256};
constexpr int32_t SIGN[4] = {256, -256, -256, 256};
constexpr int32_t BASE[4] = {14, 84, 84, 26};
constexpr int32_t FLOOR[4] = {0, 0, 22, 0};
constexpr int32_t SHR[4] = {70, 255, 96, 255};
constexpr int32_t SHG[4] = {150, 86, 232, 140};
constexpr int32_t SHB[4] = {255, 150, 120, 40};
constexpr int32_t A_H[3] = {34, 18, 8};
constexpr int32_t A_PK[3] = {150, 190, 300};
constexpr int32_t A_RK[3] = {0, 88, 257};
constexpr int32_t AMB[3] = {34, 40, 58};
constexpr int32_t WARM[3] = {255, 194, 126};

static int16_t SN[4097];
static int32_t HALO[577];
constexpr int32_t GW = 33, GH = 65;  // the light's grid: every other LED, and one past the last
static int32_t EG[GW * GH];
static int32_t DXG[NL * GW];
static int32_t YQ[NL], DYL[NL], LBP[NL], LBS[NL];
static int32_t TC[NC], CR[NC], CG[NC], CB[NC];
static int32_t AR[256], AG[256], AB[256];
static int32_t* FR = nullptr;   // W * H
static int32_t* FG = nullptr;   // W * H
static int32_t* FB = nullptr;   // W * H
static uint8_t* ALB = nullptr;  // W * H
static int16_t* BT = nullptr;   // TN
static int16_t* BW = nullptr;   // TN
static int16_t* LTB = nullptr;  // TN
static uint16_t* RS = nullptr;  // TN
static bool tablesBuilt = false;

// the room
static int32_t init = 0, accu = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t n = 0;
static int32_t X[NC], Y[NC], A[NC], NU[NC], RK[NC], BK[NC], BTN[NC], SA[NC], SB[NC];
static int32_t LX[NL], LY[NL], LP[NL], LS[NL], LC[NL], SX[NL], SY[NL], VX[NL], VY[NL];
static int32_t TX[NL], TY[NL], UX[NL], UY[NL], SS[NL], ST[NL], LE[NL];
static int32_t gust = 0, bo = 0, bon = 0;
static int32_t ltFor = -9999;

float temperK = 0.0f, cartsK = 2.0f, beaconsK = 0.0f, dropK = 0.06f;  // where the Lab opens them

static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

// floor(sqrt(n)) for n under 2^32, bit by bit
static inline int32_t isqrt(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}

// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + ((T[1] - T[0]) * (v + 256)) / 256 : T[1] + ((T[2] - T[1]) * v) / 256;
}
// a cart's nature between four anchors at -256, -85, 85 and 256
static inline int32_t pw4(const int32_t* T, int32_t t) {
  if (t < -85) return T[0] + ((T[1] - T[0]) * (t + 256)) / 171;
  if (t < 85) return T[1] + ((T[2] - T[1]) * (t + 85)) / 170;
  return T[2] + ((T[3] - T[2]) * (t - 85)) / 171;
}

// a fixed generator for the floor, the same as the JavaScript's
static uint32_t trs = 0x9e3779b9u;
static inline uint32_t trnd() {
  uint32_t x = trs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  trs = x;
  return trs;
}

static void tables() {
  if (tablesBuilt) return;
  if (!FR) FR = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!FG) FG = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!FB) FB = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
  if (!ALB) ALB = (uint8_t*)PFMem::alloc(W * H);
  if (!BT) BT = (int16_t*)PFMem::alloc(TN * sizeof(int16_t));
  if (!BW) BW = (int16_t*)PFMem::alloc(TN * sizeof(int16_t));
  if (!LTB) LTB = (int16_t*)PFMem::alloc(TN * sizeof(int16_t));
  if (!RS) RS = (uint16_t*)PFMem::alloc(TN * sizeof(uint16_t));
  if (!FR || !FG || !FB || !ALB || !BT || !BW || !LTB || !RS) return;
  tablesBuilt = true;
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  SN[4096] = SN[0];
  // the floor's albedo, Q8: tiles of 16 px with darker joints and a little tone of their own
  {
    trs = 0x9e3779b9u;
    int32_t TT[32];
    for (int32_t k = 0; k < 32; k++) TT[k] = 196 + (int32_t)(trnd() % 25) - 12;
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        int32_t a = TT[(y >> 4) * 4 + (x >> 4)] + (int32_t)(trnd() % 9) - 4;
        if ((x & 15) == 0 || (y & 15) == 0) a = 132;
        ALB[y * W + x] = (uint8_t)a;
      }
  }
  // a beacon's light by squared distance: a bulb 5 px over the floor, as an eye sees it (BT) and
  // as its pool is drawn, faded to nothing at BR (BW)
  {
    const int32_t hb = 5;
    for (int32_t i = 0; i < TN; i++) {
      const int32_t d2 = i * 4 + 2;
      const int32_t r = (hb * hb * 4096) / (d2 + hb * hb);
      const int32_t q = (r * isqrt((uint32_t)(r << 12))) >> 12;
      BT[i] = (int16_t)((q * 230) >> 12);
      const int32_t u = 256 - (d2 * 256) / (BR * BR);
      BW[i] = (int16_t)(u <= 0 ? 0 : (((q * 260) >> 12) * ((u * u) >> 8)) >> 8);
    }
    for (int32_t i = 0; i <= 576; i++) HALO[i] = (255 * 24) / (24 + i);
  }
  // the room's own light on the floor, by the floor's albedo
  for (int32_t a = 0; a < 256; a++) {
    AR[a] = (AMB[0] * a) >> 8;
    AG[a] = (AMB[1] * a) >> 8;
    AB[a] = (AMB[2] * a) >> 8;
  }
  // one over the distance, Q16 of 1/px, by the same squared distance as the light tables
  for (int32_t i = 0; i < TN; i++) RS[i] = (uint16_t)(16777216 / isqrt((uint32_t)((i * 4 + 2) << 16)));
}

// a hanging bulb's light by squared distance, for the drop the knob gives: Lambert's falloff, squared
// so that the pools keep dark floor between them
static void lampTable(int32_t kk) {
  const int32_t h = at3(A_H, kk);
  const int32_t pk = at3(A_PK, kk);
  for (int32_t i = 0; i < TN; i++) {
    const int32_t d2 = i * 4 + 2;
    const int32_t r = (h * h * 4096) / (d2 + h * h);
    const int32_t q = (r * r) >> 12;
    LTB[i] = (int16_t)((q * pk) >> 12);
  }
  ltFor = kk;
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

void setup() { tables(); }

// a place for bulb l to go on the floor, away from where the other bulbs are going
static void placeLamp(int32_t l) {
  int32_t bx = 0, by = 0;
  for (int32_t t = 0; t < 8; t++) {
    bx = (6 << 8) + rndi(52 << 8);
    by = (8 << 8) + rndi(112 << 8);
    int32_t ok = 1;
    for (int32_t m = 0; m < NL; m++) {
      if (m == l) continue;
      const int32_t dx = (bx - TX[m]) >> 4, dy = (by - TY[m]) >> 4;
      if (dx * dx + dy * dy < 28 * 28 * 256) ok = 0;
    }
    if (ok) break;
  }
  TX[l] = bx;
  TY[l] = by;
}

static void seed() {
  for (int32_t l = 0; l < NL; l++) {
    TX[l] = -(200 << 8);
    TY[l] = -(200 << 8);
  }
  for (int32_t l = 0; l < NL; l++) {
    placeLamp(l);
    LX[l] = TX[l];
    LY[l] = TY[l];
    ST[l] = 176 + rndi(177);
    SS[l] = ST[l];
    LP[l] = 256;
    LS[l] = 0;
    LC[l] = 120 + rndi(900);
  }
  for (int32_t i = 0; i < NC; i++) {
    X[i] = (5 << 8) + rndi(54 << 8);
    Y[i] = (5 << 8) + rndi(118 << 8);
    A[i] = rndi(65536);
    NU[i] = rndi(256);
    RK[i] = (i * 167 + 40) & 255;
  }
  gust = 300 + rndi(600);
  bo = 9000 + rndi(9000);
}

// what a cart's nature is: its place on the line from shy (-256) to fierce (256)
static inline int32_t temperOf(int32_t i) {
  const int32_t ak = k1 < 0 ? -k1 : k1;
  const int32_t sp = 512 - ((ak * 352) >> 8);
  int32_t t = k1 + ((NU[i] - 128) * sp) / 256;
  t = t < -256 ? -256 : t > 256 ? 256 : t;
  // pulled toward the nearest of the four natures, so the crowd falls into kinds
  const int32_t a = t < -170 ? -256 : t < 0 ? -85 : t < 170 ? 85 : 256;
  return a + (t - a) / 4;
}
static int32_t bth = 88;
static inline bool beaconOn(int32_t i) { return RK[i] < bth; }
static inline int32_t master() { return k3 <= 0 ? 256 : 256 - k3; }

// the light an eye at (ex, ey) Q8 facing (fx, fy) Q14 sees, before it saturates: an eye sees
// a light ahead of it fully and one behind it not at all
static int32_t sense(int32_t ex, int32_t ey, int32_t fx, int32_t fy, int32_t me) {
  int32_t e = 0;
  for (int32_t l = 0; l < NL; l++) {
    const int32_t p = LE[l];
    if (p == 0) continue;
    const int32_t dx = (LX[l] + SX[l] - ex) >> 4, dy = (LY[l] + SY[l] - ey) >> 4;
    int32_t i = (dx * dx + dy * dy) >> 10;
    if (i >= TN) i = TN - 1;
    int32_t c = (((dx * fx + dy * fy) / 1024) * (int32_t)RS[i]) >> 16;
    c = c < -256 ? -256 : c > 256 ? 256 : c;
    const int32_t ux = (dx * SS[l]) >> 8, uy = (dy * SS[l]) >> 8;
    int32_t k = (ux * ux + uy * uy) >> 10;
    if (k >= TN) k = TN - 1;
    e += (((LTB[k] * p) >> 8) * (256 + c)) >> 9;
  }
  for (int32_t j = 0; j < n; j++) {
    if (j == me || !beaconOn(j)) continue;
    const int32_t dx = (X[j] - ex) >> 4, dy = (Y[j] - ey) >> 4;
    int32_t i = (dx * dx + dy * dy) >> 10;
    if (i >= TN) i = TN - 1;
    int32_t c = (((dx * fx + dy * fy) / 1024) * (int32_t)RS[i]) >> 16;
    c = c < -256 ? -256 : c > 256 ? 256 : c;
    e += (BT[i] * (256 + c)) >> 9;
  }
  return e;
}

// a wheel's pace for what its eye sends it: excited, faster with more light; inhibited, slower
static inline int32_t wheel(int32_t i, int32_t g, int32_t b, int32_t f) {
  int32_t me = b + ((i * 140) >> 8);
  if (me > 120) me = 120;
  const int32_t mi = f + ((b - f) * (256 - i)) / 256;
  return (me * (256 + g) + mi * (256 - g)) / 512;
}

// a bump: back off for a while, turning one way or the other
static inline void backOff(int32_t i, int32_t t0, int32_t tr, int32_t w0, int32_t wr) {
  BK[i] = t0 + rndi(tr);
  const int32_t sg = rndi(2) ? 1 : -1;
  BTN[i] = sg * (w0 + rndi(wr));
}

static void tick() {
  const int32_t mst = master();
  // the fuse: every few minutes the hanging bulbs go out for some seconds
  bo--;
  if (bo <= 0) {
    if (bon == 0) {
      bon = 1;
      bo = 300 + rndi(240);
    } else {
      bon = 0;
      bo = 9000 + rndi(9000);
    }
  }
  const int32_t fl = (bo < 40 && rndi(3) == 0) ? 1 : 0;
  // a draught now and then sets the bulbs swinging
  gust--;
  int32_t gx = 0, gy = 0;
  if (gust <= 0) {
    const int32_t a = rndi(65536);
    const int32_t m = 40 + rndi(90);
    gx = (cosQ(a) * m) / 16384;
    gy = (sinQ(a) * m) / 16384;
    gust = 240 + rndi(900);
  }
  const int32_t h = at3(A_H, k4);
  for (int32_t l = 0; l < NL; l++) {
    // 0 resting, 2 blowing, 3 dark while it is moved, 4 coming back on, 5 rolling
    LC[l]--;
    const int32_t st0 = LS[l];
    if (st0 == 5) {
      const int32_t dx = TX[l] - LX[l], dy = TY[l] - LY[l];
      int32_t wx = dx / 40, wy = dy / 40;
      const int32_t awx = wx < 0 ? -wx : wx, awy = wy < 0 ? -wy : wy;
      const int32_t aw = awx > awy ? awx : awy;
      if (aw > 28) {
        wx = (wx * 28) / aw;
        wy = (wy * 28) / aw;
      }
      int32_t ax = wx - UX[l], ay = wy - UY[l];
      ax = ax < -2 ? -2 : ax > 2 ? 2 : ax;
      ay = ay < -2 ? -2 : ay > 2 ? 2 : ay;
      UX[l] += ax;
      UY[l] += ay;
      LX[l] += UX[l];
      LY[l] += UY[l];
      // the bulb lags its trolley as it starts and stops, and swings
      VX[l] -= ax * 3;
      VY[l] -= ay * 3;
      const int32_t ux = UX[l] < 0 ? -UX[l] : UX[l], uy = UY[l] < 0 ? -UY[l] : UY[l];
      if (dx < 128 && dx > -128 && dy < 128 && dy > -128 && ux <= 2 && uy <= 2) {
        LS[l] = 0;
        UX[l] = 0;
        UY[l] = 0;
        LC[l] = 240 + rndi(900);
      }
    } else if (LC[l] <= 0) {
      if (st0 == 0) {
        placeLamp(l);
        ST[l] = 176 + rndi(177);
        if (rndi(5) == 0) {
          LS[l] = 2;
          LC[l] = 120;
        } else
          LS[l] = 5;
      } else if (st0 == 2) {
        LS[l] = 3;
        LX[l] = TX[l];
        LY[l] = TY[l];
        SS[l] = ST[l];
        SX[l] = 0;
        SY[l] = 0;
        VX[l] = 0;
        VY[l] = 0;
        LC[l] = 90 + rndi(120);
      } else if (st0 == 3) {
        LS[l] = 4;
        LC[l] = 60;
      } else {
        LS[l] = 0;
        LC[l] = 240 + rndi(900);
      }
    }
    const int32_t st = LS[l];
    int32_t p = 256;
    if (st == 2)
      p = rndi(3) == 0 ? 0 : (LC[l] * 256) / 120;
    else if (st == 3)
      p = 0;
    else if (st == 4)
      p = 256 - (LC[l] * 256) / 60;
    if (bon && bo > 40)
      p = 0;
    else if (fl)
      p = 0;
    LP[l] = (p * mst) >> 8;
    // the cord winds up or down as the trolley rolls: the bulb's own height is the knob's over
    // SS/256, and a bulb hanging lower lights a smaller, brighter pool
    SS[l] += (ST[l] - SS[l]) / 32;
    LE[l] = (LP[l] * SS[l]) >> 8;
    // the swing: a pendulum on a cord as long as the ceiling is over the bulb
    const int32_t cord = CEIL - (h * 256) / SS[l] + l * 6;
    const int32_t ks = (480 * 40) / cord;
    VX[l] += gx - (SX[l] * ks) / 65536 - VX[l] / 400;
    VY[l] += gy - (SY[l] * ks) / 65536 - VY[l] / 400;
    SX[l] += VX[l] / 16;
    SY[l] += VY[l] / 16;
  }
  // the carts
  for (int32_t i = 0; i < n; i++) {
    const int32_t a = A[i];
    const int32_t ca = cosQ(a), sa = sinQ(a);
    // the eyes: 3 px ahead, 2 px to either side, each looking half a right angle out
    const int32_t fx = (ca * 768) / 16384, fy = (sa * 768) / 16384;
    const int32_t lx = (-sa * 512) / 16384, ly = (ca * 512) / 16384;
    int32_t ea = sense(X[i] + fx + lx, Y[i] + fy + ly, cosQ(a + 8192), sinQ(a + 8192), i);
    int32_t eb = sense(X[i] + fx - lx, Y[i] + fy - ly, cosQ(a - 8192), sinQ(a - 8192), i);
    ea = (ea * 256) / (ea + 36);
    eb = (eb * 256) / (eb + 36);
    SA[i] = ea;
    SB[i] = eb;
    int32_t v, w;
    if (BK[i] > 0) {
      BK[i]--;
      v = -40;
      w = BTN[i];
    } else {
      const int32_t t = temperOf(i);
      const int32_t c = pw4(CROSS, t), g = pw4(SIGN, t), b = pw4(BASE, t), f = pw4(FLOOR, t);
      const int32_t ia = ((256 - c) * ea + c * eb) >> 8, ib = ((256 - c) * eb + c * ea) >> 8;
      const int32_t ma = wheel(ia, g, b, f), mb = wheel(ib, g, b, f);
      v = (ma + mb) >> 1;
      w = (mb - ma) * 10 + rndi(97) - 48;
    }
    A[i] = (a + w) & 65535;
    int32_t x = X[i] + (cosQ(A[i]) * v) / 16384;
    int32_t y = Y[i] + (sinQ(A[i]) * v) / 16384;
    int32_t hit = 0;
    if (x < (3 << 8)) {
      x = 3 << 8;
      hit = 1;
    }
    if (x > (61 << 8)) {
      x = 61 << 8;
      hit = 1;
    }
    if (y < (3 << 8)) {
      y = 3 << 8;
      hit = 1;
    }
    if (y > (125 << 8)) {
      y = 125 << 8;
      hit = 1;
    }
    X[i] = x;
    Y[i] = y;
    if (hit && BK[i] == 0) {
      // a wall: back off, turning toward the middle of the room
      BK[i] = 14 + rndi(16);
      const int32_t tx = (32 << 8) - x, ty = (64 << 8) - y;
      const int32_t side = (-sinQ(A[i]) * tx + cosQ(A[i]) * ty) / 16384;
      BTN[i] = (side >= 0 ? 1 : -1) * (500 + rndi(700));
    }
  }
  // carts press each other apart, and a cart pushed from the front backs off
  for (int32_t i = 0; i < n; i++)
    for (int32_t j = i + 1; j < n; j++) {
      const int32_t dx = X[j] - X[i], dy = Y[j] - Y[i];
      const int32_t qx = dx >> 4, qy = dy >> 4;
      const int32_t d2 = qx * qx + qy * qy;
      if (d2 >= 9216) continue;
      const int32_t f = ((9216 - d2) * 64) / 9216;
      const int32_t px = (dx * f) / 256, py = (dy * f) / 256;
      X[i] -= px;
      Y[i] -= py;
      X[j] += px;
      Y[j] += py;
      if (d2 < 4096) {
        if (BK[i] == 0 && (dx * cosQ(A[i]) + dy * sinQ(A[i])) / 16384 > 0) backOff(i, 10, 12, 400, 600);
        if (BK[j] == 0 && (-dx * cosQ(A[j]) - dy * sinQ(A[j])) / 16384 > 0) backOff(j, 10, 12, 400, 600);
      }
    }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &temperK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cartsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &beaconsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dropK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(temperK, -256, 256);
  k2 = knob256(cartsK, 0, 1024);
  k3 = knob256(beaconsK, -256, 256);
  k4 = knob256(dropK, -256, 256);
  bth = at3(A_RK, k3);
  if (ltFor != k4) lampTable(k4);
  int32_t ci = (k2 + 128) >> 8;
  ci = ci < 0 ? 0 : ci > 4 ? 4 : ci;
  n = COUNTS[ci];
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    seed();
    // the carts have been about the floor a while when the panel opens
    for (int32_t t = 0; t < 1200; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// an emissive point at Q8 (x, y), split over the four LEDs round it
static void splat(int32_t x, int32_t y, int32_t c, int32_t cr, int32_t cg, int32_t cb) {
  const int32_t px = x - 128, py = y - 128;
  const int32_t x0 = px >> 8, y0 = py >> 8, fx = px & 255, fy = py & 255;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const int32_t o = yy * W + xx;
    const int32_t wx = (k & 1) ? fx : 256 - fx, wy = (k >> 1) ? fy : 256 - fy;
    const int32_t wgt = (((wx * wy) >> 8) * c) >> 8;
    FR[o] += (cr * wgt) >> 8;
    FG[o] += (cg * wgt) >> 8;
    FB[o] += (cb * wgt) >> 8;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the hanging bulbs' warm light, on a grid of every other LED
  int32_t nl = 0;
  for (int32_t l = 0; l < NL; l++) {
    const int32_t p = LE[l];
    if (p == 0) continue;
    const int32_t bx = LX[l] + SX[l], sc = SS[l];
    for (int32_t g = 0; g < GW; g++) {
      const int32_t q = ((((g << 9) + 128 - bx) >> 4) * sc) >> 8;
      DXG[nl * GW + g] = q * q;
    }
    LBP[nl] = p;
    LBS[nl] = sc;
    DYL[nl] = LY[l] + SY[l];
    nl++;
  }
  for (int32_t gy = 0; gy < GH; gy++) {
    for (int32_t k = 0; k < nl; k++) {
      const int32_t q = ((((gy << 9) + 128 - DYL[k]) >> 4) * LBS[k]) >> 8;
      YQ[k] = q * q;
    }
    for (int32_t gx = 0; gx < GW; gx++) {
      int32_t e = 0;
      for (int32_t k = 0; k < nl; k++) {
        int32_t i = (DXG[k * GW + gx] + YQ[k]) >> 10;
        if (i >= TN) i = TN - 1;
        e += LTB[i] * LBP[k];
      }
      EG[gy * GW + gx] = e >> 8;
    }
  }
  // the floor under the room's own dim light and that light, between the grid's points
  for (int32_t y = 0; y < H; y++) {
    const int32_t r0 = (y >> 1) * GW, r1 = (y & 1) ? r0 + GW : r0;
    const int32_t o0 = y * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t g0 = r0 + (x >> 1), g1 = r1 + (x >> 1);
      const int32_t e = (x & 1) ? (EG[g0] + EG[g0 + 1] + EG[g1] + EG[g1 + 1]) >> 2 : (EG[g0] + EG[g1]) >> 1;
      const int32_t o = o0 + x;
      const int32_t a = ALB[o], ea = (e * a) >> 8;
      FR[o] = AR[a] + ((ea * WARM[0]) >> 8);
      FG[o] = AG[a] + ((ea * WARM[1]) >> 8);
      FB[o] = AB[a] + ((ea * WARM[2]) >> 8);
    }
  }
  // the beacons' pools, each in its own colour
  for (int32_t i = 0; i < n; i++) TC[i] = temperOf(i);
  for (int32_t i = 0; i < n; i++) {
    if (!beaconOn(i)) continue;
    const int32_t t = TC[i];
    const int32_t cr = pw4(SHR, t), cg = pw4(SHG, t), cb = pw4(SHB, t);
    const int32_t cx = X[i] >> 8, cy = Y[i] >> 8;
    for (int32_t y = cy - BR; y <= cy + BR; y++) {
      if (y < 0 || y >= H) continue;
      const int32_t q = ((y << 8) + 128 - Y[i]) >> 4;
      const int32_t dy2 = q * q;
      for (int32_t x = cx - BR; x <= cx + BR; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t r = ((x << 8) + 128 - X[i]) >> 4;
        const int32_t k = (r * r + dy2) >> 10;
        if (k >= TN) continue;
        const int32_t e = BW[k];
        if (e == 0) continue;
        const int32_t o = y * W + x;
        const int32_t ea = (e * ALB[o]) >> 8;
        FR[o] += (ea * cr) >> 8;
        FG[o] += (ea * cg) >> 8;
        FB[o] += (ea * cb) >> 8;
      }
    }
  }
  // the light where each cart stands, which lights its shell
  for (int32_t i = 0; i < n; i++) {
    const int32_t xq = ((X[i] >> 8) << 8) + 128, yq = ((Y[i] >> 8) << 8) + 128;
    int32_t e = 0;
    for (int32_t l = 0; l < NL; l++) {
      if (LE[l] == 0) continue;
      const int32_t dx = (((xq - LX[l] - SX[l]) >> 4) * SS[l]) >> 8, dy = (((yq - LY[l] - SY[l]) >> 4) * SS[l]) >> 8;
      int32_t k = (dx * dx + dy * dy) >> 10;
      if (k >= TN) k = TN - 1;
      e += LTB[k] * LE[l];
    }
    e >>= 8;
    int32_t r = AMB[0] + ((e * WARM[0]) >> 8), g = AMB[1] + ((e * WARM[1]) >> 8), b = AMB[2] + ((e * WARM[2]) >> 8);
    for (int32_t j = 0; j < n; j++) {
      if (!beaconOn(j)) continue;
      const int32_t dx = (xq - X[j]) >> 4, dy = (yq - Y[j]) >> 4;
      const int32_t k = (dx * dx + dy * dy) >> 10;
      if (k >= TN) continue;
      const int32_t w = BW[k];
      const int32_t t = TC[j];
      r += (w * pw4(SHR, t)) >> 8;
      g += (w * pw4(SHG, t)) >> 8;
      b += (w * pw4(SHB, t)) >> 8;
    }
    CR[i] = r + 40;
    CG[i] = g + 40;
    CB[i] = b + 40;
  }
  // the carts
  for (int32_t i = 0; i < n; i++) {
    const int32_t t = TC[i];
    const int32_t ca = cosQ(A[i]), sa = sinQ(A[i]);
    const int32_t cx = X[i], cy = Y[i];
    const int32_t lr = CR[i], lg = CG[i], lb = CB[i];
    const int32_t shr = pw4(SHR, t), shg = pw4(SHG, t), shb = pw4(SHB, t);
    // its shadow on the floor, thrown away from the brightest bulb over it
    int32_t best = 0, sx = 0, sy = 0;
    const int32_t hh = at3(A_H, k4);
    for (int32_t l = 0; l < NL; l++) {
      if (LE[l] == 0) continue;
      const int32_t dx = cx - LX[l] - SX[l], dy = cy - LY[l] - SY[l];
      const int32_t qx = ((dx >> 4) * SS[l]) >> 8, qy = ((dy >> 4) * SS[l]) >> 8;
      int32_t k = (qx * qx + qy * qy) >> 10;
      if (k >= TN) k = TN - 1;
      const int32_t e = (LTB[k] * LE[l]) >> 8;
      if (e > best) {
        best = e;
        // the shadow's length is the cart's height over the bulb's, times how far off it is
        sx = (dx * 2 * SS[l]) / (hh * 256);
        sy = (dy * 2 * SS[l]) / (hh * 256);
      }
    }
    const int32_t sl = sx * sx + sy * sy;
    if (sl > 1024 * 1024) {
      const int32_t m = isqrt((uint32_t)sl);
      sx = (sx * 1024) / m;
      sy = (sy * 1024) / m;
    }
    const int32_t sk = best > 200 ? 200 : best;
    // the footprint turned into the cart's own frame, a step of one LED at a time, over the box
    // that holds it turned
    const int32_t stc = ca * 256, sts = sa * 256;
    const int32_t aca = ca < 0 ? -ca : ca, asa = sa < 0 ? -sa : sa;
    const int32_t hx = ((896 * aca + 640 * asa) >> 14) + 1, hy = ((896 * asa + 640 * aca) >> 14) + 1;
    // the shadow: the same footprint, shifted
    {
      const int32_t f = 256 - ((sk * 150) >> 8);
      const int32_t ox = cx + sx, oy = cy + sy;
      const int32_t x0 = (ox - hx) >> 8, x1 = (ox + hx) >> 8, y0 = (oy - hy) >> 8, y1 = (oy + hy) >> 8;
      for (int32_t y = y0; y <= y1; y++) {
        if (y < 0 || y >= H) continue;
        const int32_t dy = (y << 8) + 128 - oy, dx0 = (x0 << 8) + 128 - ox;
        int32_t p = dx0 * ca + dy * sa, q = dy * ca - dx0 * sa;
        for (int32_t x = x0; x <= x1; x++, p += stc, q -= sts) {
          if (x < 0 || x >= W) continue;
          const int32_t ax = p / 16384, ay = q / 16384;
          const int32_t ex = (ax < 0 ? -ax : ax) - 640, ey = (ay < 0 ? -ay : ay) - 384;
          if (ex >= 256 || ey >= 256) continue;
          if (ex >= 0 && ey >= 0 && ex * ex + ey * ey >= 65536) continue;
          const int32_t o = y * W + x;
          FR[o] = (FR[o] * f) >> 8;
          FG[o] = (FG[o] * f) >> 8;
          FB[o] = (FB[o] * f) >> 8;
        }
      }
    }
    // the body
    {
      const int32_t x0 = (cx - hx) >> 8, x1 = (cx + hx) >> 8, y0 = (cy - hy) >> 8, y1 = (cy + hy) >> 8;
      for (int32_t y = y0; y <= y1; y++) {
        if (y < 0 || y >= H) continue;
        const int32_t dy = (y << 8) + 128 - cy, dx0 = (x0 << 8) + 128 - cx;
        int32_t p = dx0 * ca + dy * sa, q = dy * ca - dx0 * sa;
        for (int32_t x = x0; x <= x1; x++, p += stc, q -= sts) {
          if (x < 0 || x >= W) continue;
          const int32_t ax = p / 16384, ay = q / 16384;
          const int32_t bx = ax < 0 ? -ax : ax, by = ay < 0 ? -ay : ay;
          const int32_t ex = bx - 640, ey = by - 384;
          if (ex >= 256 || ey >= 256) continue;
          if (ex >= 0 && ey >= 0 && ex * ex + ey * ey >= 65536) continue;
          int32_t r, g, b;
          if (by > 320 && bx < 420) {
            // a wheel
            r = 26;
            g = 26;
            b = 30;
          } else {
            // the shell, lit by the floor's light where it stands, a little brighter toward the middle
            const int32_t lift = 220 + ((by < 256 && bx < 420) ? 50 : 0);
            r = (((shr * lr) >> 8) * lift) >> 8;
            g = (((shg * lg) >> 8) * lift) >> 8;
            b = (((shb * lb) >> 8) * lift) >> 8;
          }
          const int32_t o = y * W + x;
          FR[o] = r;
          FG[o] = g;
          FB[o] = b;
        }
      }
    }
    // the eyes glow with what they see
    for (int32_t e = 0; e < 2; e++) {
      const int32_t lat = e == 0 ? 384 : -384;
      const int32_t ex = cx + (ca * 640 - sa * lat) / 16384, ey = cy + (sa * 640 + ca * lat) / 16384;
      const int32_t sv = e == 0 ? SA[i] : SB[i];
      splat(ex, ey, 70 + ((sv * 185) >> 8), 255, 236, 190);
    }
    // a beacon: a coloured bulb on its back
    if (beaconOn(i)) {
      const int32_t bx = cx - (ca * 128) / 16384, by = cy - (sa * 128) / 16384;
      splat(bx, by, 255, 255, 255, 255);
      splat(bx - 160, by, 160, shr, shg, shb);
      splat(bx + 160, by, 160, shr, shg, shb);
      splat(bx, by - 160, 160, shr, shg, shb);
      splat(bx, by + 160, 160, shr, shg, shb);
    }
  }
  // the hanging bulbs, between the eye and the floor
  for (int32_t l = 0; l < NL; l++) {
    const int32_t p = LP[l];
    const int32_t bx = LX[l] + SX[l], by = LY[l] + SY[l];
    const int32_t cx = bx >> 8, cy = by >> 8;
    for (int32_t y = cy - 6; y <= cy + 6; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = cx - 6; x <= cx + 6; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t qx = ((x << 8) + 128 - bx) >> 6, qy = ((y << 8) + 128 - by) >> 6;
        const int32_t k = qx * qx + qy * qy;
        if (k > 576) continue;
        const int32_t o = y * W + x;
        // a dark bulb is a pale glass ball; a lit one a white-hot glare
        const int32_t v = (HALO[k] * p) >> 8;
        const int32_t dark = k < 24 ? 60 : 0;
        FR[o] += ((v * 255) >> 8) + dark;
        FG[o] += ((v * 236) >> 8) + dark;
        FB[o] += ((v * 200) >> 8) + dark;
      }
    }
  }
  for (int32_t o = 0; o < W * H; o++) {
    const int32_t r = FR[o], g = FG[o], b = FB[o];
    PFCanvas::setPixel(o & 63, o >> 6, (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r), (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g),
                       (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b));
  }
  PFCanvas::present();
}

}  // namespace CrossedWires
