// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Draw Weight
// Author:  patternflow-lab
// Lineage: the curl of a curling stone, which turns a few times on its way down the ice and drifts toward the side it turns, most of all as it slows, and the frost a damp rink lays on the sheet, through which the stones and the brooms leave dark paths; original, pattern round 615
// Twin:    incoming/pattern-study/patterns/draw-weight.js (the JavaScript is the source of truth)
// Round:   615
//
// The device's copy of Draw Weight, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, paints the
// ice once (rings, lines, boards and pebble) and draws the order in which each
// LED frosts over, and takes 80 KB from the heap in one piece: the painted
// ice, the frost on it and the frame in 16-bit channels. The statics come to
// about 12 KB, 8 of them that order. The ice runs at 30 ticks a second; a tick
// slides at most 16 stones, wipes each moving stone's track and its brooms'
// lane out of the frost, and tests the stones' 120 pairs for a knock, and
// every fifth tick a quarter of the sheet's LEDs frost a step further.
// Between two stones the rink plans the next shot by sliding a trial stone up
// to fourteen times, at most 1500 ticks each, to find the weight. A frame
// lights each LED once from the painted ice and its frost, then lays shadows,
// stones and brooms in 9 by 9 boxes. The first update() plays about two and a
// half minutes of ice before the panel opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DrawWeight {
const char* NAME = "Draw Weight";
const char* const KNOB_LABELS[4] = {"Weight", "Stones", "Curl", "Sweep"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t PRE = 4500;    // ticks played before the panel opens: two and a half minutes
constexpr int32_t Q = 65536;     // one LED
constexpr int32_t NS = 16;       // stones in an end at most
constexpr int32_t D = NS;        // the slot the planner slides its trial stones in
constexpr int32_t RS = 3;        // a stone's radius, LEDs
constexpr int32_t RQ = RS * Q;
constexpr int32_t HX = 32, HY = 40;  // the button
constexpr int32_t RH = 23;           // the 12 foot ring's radius, LEDs
constexpr int32_t BACK = 17;         // the back line's row
constexpr int32_t HOG = 120;         // the hog line's first row
constexpr int32_t SL = 2, SR = 62;   // the ice between the side boards
constexpr int32_t Y0 = 132 * Q;      // where a stone comes onto the panel
constexpr int32_t S1 = 2000;         // the speed (Q12 LEDs a tick) below which a stone curls hardest
constexpr int32_t AF = 385;          // the ice's friction, Q16 LEDs a tick a tick
constexpr int32_t LAYB = 3 * N + N + 6 * N;  // bytes from the heap: the painted ice, the frost and the frame

// stone states
constexpr int32_t FREE = -1, REST = 0, MOVE = 1, OUT = 2, FADE = 3, LIFT = 4;
// phases of an end
constexpr int32_t GAP = 0, RUN = 1, SCORE = 2, CLEAR = 3;

// Weight
constexpr int32_t A_PH[3] = {12, 90, 218};  // the chance of a hit when there is something to hit, of 256
constexpr int32_t A_PG[3] = {170, 90, 30};  // the chance of a guard among an end's first four stones, of 256
constexpr int32_t A_BY[3] = {60, 160, 420};  // how far past its target a hit would run, LEDs
// Curl
constexpr int32_t A_CB[3] = {30, 200, 330};  // how hard a slow stone curls, Q16 LEDs a tick a tick
// Sweep
constexpr int32_t A_SW[3] = {0, 72, 124};  // how much a brushed stone's friction drops, of 256
constexpr int32_t A_LB[3] = {0, 14, 34};       // how much short the thrower plays, counting on the brooms, of 512
constexpr int32_t A_LR[3] = {800, 1400, 1800};  // how wide the brooms scrub, Q8 LEDs from the lane's middle
// Curl: frost makes the ice straight, so the straight ice is the frosty one
constexpr int32_t A_FT[3] = {255, 190, 40};  // the frost the air lays on the sheet, of 256

constexpr int32_t ICE[3] = {30, 38, 56};  // keen ice
constexpr int32_t FROST[3] = {222, 230, 242};
constexpr int32_t BLUE[3] = {38, 86, 184};
constexpr int32_t RED[3] = {190, 36, 44};
constexpr int32_t LINE[3] = {96, 102, 112};
constexpr int32_t HOGC[3] = {150, 34, 40};
constexpr int32_t BOARD[3] = {44, 38, 36};
constexpr int32_t TEAM[2][3] = {{214, 40, 36}, {236, 186, 24}};
constexpr int32_t CAP[2][3] = {{255, 120, 104}, {255, 236, 128}};
constexpr int32_t BRM[2][3] = {{176, 30, 28}, {206, 150, 14}};  // the heads of each rink's brooms

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static uint8_t NZ[N];  // where frost forms first, and when each LED's frost grows
static uint8_t* LAY = nullptr;  // the painted ice, the frost and the frame
static uint8_t* BASE = nullptr;
static uint8_t* FR = nullptr;
static int16_t* FB = nullptr;
static bool tablesBuilt = false;

float weightK = 0.0f, stonesK = 2.0f, curlK = 0.0f, sweepK = 0.06f;  // where the Lab opens them

static int32_t init = 0, accu = 0, tc = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t ph = GAP, pt = 30, thrown = 0, npt = 5, first = 0, scored = -1;
static int32_t af = AF, cb = 200, sw = 72, lr = 1400;
// the next shot: kind, line, weight, turn, target, side
static int32_t nk = 0, nx = 0, nv = 0, nt = 1, ntx = 0, nty = 0, mk = 0, nteam = 0;
static int32_t trx = 0, trY = 0, txat = 0;  // where the last trial stone stopped, and its x on the row asked
static int32_t ST[NS + 1], X[NS + 1], Y[NS + 1], VX[NS + 1], VY[NS + 1], TN[NS + 1], CU[NS + 1];
static int32_t AN[NS + 1], TM[NS + 1];
static int32_t TY[NS + 1];  // the row a thrown stone is meant to stop at, Q16, or -1
static int32_t BR[NS + 1];  // ticks the brooms stay down
static int32_t EB[NS + 1];  // how far the sweepers overrate a stone's weight as it sets off, of 256
static int32_t FD[NS + 1];  // a fading or lifted stone's count
static int32_t CT[NS + 1];  // 1 for a stone that counts this end

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t c8(int32_t v) { return v > 255 ? 255 : v < 0 ? 0 : v; }
static inline int32_t COS(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }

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

// a fixed generator for the ice's texture, the same as the JavaScript's
static uint32_t trs = 0x2545f491u;
static uint32_t trnd() {
  uint32_t x = trs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  trs = x;
  return trs;
}

// how much of an LED a disc covers, from the LED centre's squared distance (Q8 squared) to its edge
static inline int32_t cover(int32_t d2, int32_t r8) {
  const int32_t lo = (r8 - 128) * (r8 - 128), hi = (r8 + 128) * (r8 + 128);
  if (d2 <= lo) return 256;
  if (d2 >= hi) return 0;
  return (hi - d2) * 256 / (hi - lo);
}

static void tables() {
  if (tablesBuilt) return;
  if (!LAY) LAY = (uint8_t*)PFMem::alloc(LAYB);
  if (!LAY) return;
  BASE = LAY;
  FR = LAY + 3 * N;
  FB = (int16_t*)(LAY + 4 * N);
  for (int32_t i = 0; i < 512; i++) {
    const int32_t p = i * (512 - i);
    const int32_t v = (int32_t)((65536LL * p) / (327680 - p));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)-v;
  }
  // the ice as painted: rings, lines, boards, a faint pebble and the light along the sheet
  trs = 0x2545f491u;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      if (x < SL || x >= SR) {
        const int32_t e = x == SL - 1 || x == SR ? 18 : 0;
        for (int32_t c = 0; c < 3; c++) BASE[o + c] = (uint8_t)(BOARD[c] + e);
        trnd();
        continue;
      }
      const int32_t dx = x * 256 + 128 - HX * 256, dy = y * 256 + 128 - HY * 256;
      const int32_t d2 = dx * dx + dy * dy;
      const int32_t c12 = cover(d2, RH * 256), c8r = cover(d2, 3929), c4 = cover(d2, 1971), cbt = cover(d2, 486);
      // the light: brightest over the house, falling off toward the boards and the hog line
      const int32_t ex = x < 32 ? x - SL : SR - 1 - x;
      const int32_t lt = 256 - (ex < 8 ? (8 - ex) * 3 : 0) - (y > 60 ? (y - 60) >> 2 : 0);
      const int32_t pb = (int32_t)(trnd() & 7) - 3;
      for (int32_t c = 0; c < 3; c++) {
        int32_t v = ICE[c];
        v += ((BLUE[c] - v) * (c12 - c8r)) >> 8;
        v += ((RED[c] - v) * (c4 - cbt)) >> 8;
        v = ((v * lt) >> 8) + pb;
        BASE[o + c] = (uint8_t)c8(v);
      }
      // lines a little darker: tee and centre (two rows each, they sit between LEDs), back, hog
      int32_t ln = 0;
      if (y == HY - 1 || y == HY) ln = 110;
      if (x == HX - 1 || x == HX) ln = y >= BACK && y < HOG + 2 ? 110 : ln;
      if (y == BACK) ln = 180;
      if (ln)
        for (int32_t c = 0; c < 3; c++) BASE[o + c] = (uint8_t)(BASE[o + c] + (((LINE[c] - BASE[o + c]) * ln) >> 8));
      if (y == HOG || y == HOG + 1)
        for (int32_t c = 0; c < 3; c++) BASE[o + c] = (uint8_t)HOGC[c];
    }
  for (int32_t i = 0; i < N; i++) NZ[i] = (uint8_t)(trnd() & 255);
  for (int32_t i = 0; i < N; i++) FR[i] = 0;
  for (int32_t i = 0; i <= NS; i++) ST[i] = FREE;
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

void setup() { tables(); }

// one tick of a sliding stone: friction along its path, curl across it, sweeping easing both
static int32_t step(int32_t i, int32_t swp) {
  int32_t vx = VX[i], vy = VY[i];
  const int32_t ux = vx >> 4, uy = vy >> 4;
  const int32_t sp = isqrt(ux * ux + uy * uy);
  const int32_t a = (af * (256 - swp)) >> 8;
  if (sp == 0 || sp * 16 <= a) {
    VX[i] = 0;
    VY[i] = 0;
    return 0;
  }
  const int32_t fx = a * ux / sp, fy = a * uy / sp;
  int32_t c = cb * S1 / (sp + S1);
  c = (c * CU[i]) >> 8;
  c = (c * (256 - ((swp * 3) >> 2))) >> 8;
  const int32_t t = TN[i];
  vx = vx - fx + t * (-uy * c / sp);
  vy = vy - fy + t * (ux * c / sp);
  VX[i] = vx;
  VY[i] = vy;
  X[i] += vx;
  Y[i] += vy;
  AN[i] = (AN[i] + t * ((sp * 3) >> 6)) & 0xffff;
  return 1;
}

// slide a trial stone straight up at v0 with this turn; where it stops, and its x when it passes row ty
static void trial(int32_t v0, int32_t turn, int32_t ty) {
  X[D] = 0;
  Y[D] = Y0;
  VX[D] = 0;
  VY[D] = -v0;
  TN[D] = turn;
  CU[D] = 256;
  int32_t xat = 0, crossed = 0;
  for (int32_t n = 0; n < 1500; n++) {
    if (!step(D, 0)) break;
    if (!crossed && Y[D] <= ty) {
      crossed = 1;
      xat = X[D];
    }
  }
  trx = X[D];
  trY = Y[D];
  txat = crossed ? xat : X[D];
}

// the weight that stops a stone at row ty
static int32_t weightFor(int32_t turn, int32_t ty) {
  int32_t lo = 16000, hi = 240000;
  for (int32_t k = 0; k < 13; k++) {
    const int32_t m = (lo + hi) >> 1;
    trial(m, turn, ty);
    if (trY > ty)
      lo = m;
    else
      hi = m;
  }
  return (lo + hi) >> 1;
}

static inline int32_t dist2(int32_t i) {
  const int32_t dx = (X[i] >> 8) - HX * 256, dy = (Y[i] >> 8) - HY * 256;
  return dx * dx + dy * dy;
}
constexpr int32_t HOUSE2 = (RH + RS) * 256 * ((RH + RS) * 256);

// the rink whose turn it is picks a shot, and the skip's broom goes down on its line
static void plan() {
  const int32_t team = (thrown & 1) == 0 ? first : 1 - first;
  nteam = team;
  int32_t ob = -1, obd = 0, og = -1;
  for (int32_t i = 0; i < NS; i++) {
    if (ST[i] != REST || TM[i] == team) continue;
    const int32_t d2 = dist2(i);
    if (d2 < HOUSE2) {
      if (ob < 0 || d2 < obd) {
        ob = i;
        obd = d2;
      }
    } else if (Y[i] > (HY + RH) * Q && iabs(X[i] - HX * Q) < 14 * Q)
      og = i;
  }
  int32_t gd = -1;  // any guard, either colour, for a come-around
  for (int32_t i = 0; i < NS; i++)
    if (ST[i] == REST && Y[i] > (HY + RH) * Q && iabs(X[i] - HX * Q) < 12 * Q) gd = i;
  const int32_t phit = at3(A_PH, k1), pg = at3(A_PG, k1);
  const int32_t turn = (rnd() & 1) ? 1 : -1;
  int32_t kind = 0, tx = 0, ty = 0;
  if (ob >= 0 && rndi(256) < phit) {
    kind = 2;
    tx = X[ob] + (rndi(9) - 4) * (RQ >> 2);
    ty = Y[ob];
  } else if (og >= 0 && rndi(256) < phit >> 1) {
    kind = 2;
    tx = X[og] + (rndi(9) - 4) * (RQ >> 2);
    ty = Y[og];
  } else if (thrown < 4 && rndi(256) < pg) {
    // a guard: in the middle, or off to a corner
    kind = 1;
    const int32_t cn = rndi(3);
    tx = (cn == 0 ? HX - 6 + rndi(13) : cn == 1 ? HX - 22 + rndi(10) : HX + 12 + rndi(10)) * Q;
    ty = (HY + RH + 9 + rndi(30)) * Q;
  } else if (ob >= 0 && rndi(256) < 70) {
    kind = 3;
    tx = X[ob] + (rndi(3) - 1) * (Q >> 1);
    ty = Y[ob] + 2 * RQ + (Q >> 2);
  } else if (gd >= 0 && rndi(256) < 120) {
    kind = 0;
    tx = X[gd] + (rndi(5) - 2) * Q;
    ty = (HY - 4 + rndi(9)) * Q;
  } else {
    kind = 0;
    tx = (HX - 20 + rndi(21) + rndi(21)) * Q;
    ty = (HY - 14 + rndi(15) + rndi(15)) * Q;
  }
  int32_t v0;
  if (kind == 2) {
    v0 = weightFor(turn, ty - at3(A_BY, k1) * Q);
    trial(v0, turn, ty);
    nx = tx - txat;
  } else {
    v0 = weightFor(turn, ty);
    trial(v0, turn, ty);
    nx = tx - trx;
    v0 -= (v0 * at3(A_LB, k4)) >> 9;
  }
  // the thrower's error, in weight and in line
  v0 += (v0 * (rndi(13) - 6)) >> 9;
  nx += (rndi(5) - 2) * (Q >> 2);
  const int32_t lo = (SL + RS) * Q + (Q >> 1), hi = (SR - RS) * Q - (Q >> 1);
  nx = nx < lo ? lo : nx > hi ? hi : nx;
  nk = kind;
  nv = v0;
  nt = turn;
  ntx = tx;
  nty = ty;
  mk = 1;  // the skip's broom is down
}

static void release() {
  int32_t i = 0;
  while (i < NS && ST[i] != FREE) i++;
  if (i >= NS) return;
  ST[i] = MOVE;
  X[i] = nx;
  Y[i] = Y0;
  VX[i] = 0;
  VY[i] = -nv;
  TN[i] = nt;
  CU[i] = 256;
  AN[i] = (int32_t)(rnd() & 0xffff);
  TM[i] = nteam;
  TY[i] = nk == 2 ? -1 : nty;
  BR[i] = 0;
  EB[i] = 40 + rndi(160);
  FD[i] = 0;
  CT[i] = 0;
  thrown++;
}

// the stones of the side holding the stone nearest the button that lie nearer than any of the other side's
static int32_t score() {
  int32_t best = -1, bd = 0;
  for (int32_t i = 0; i < NS; i++) {
    CT[i] = 0;
    if (ST[i] != REST) continue;
    const int32_t d2 = dist2(i);
    if (d2 < HOUSE2 && (best < 0 || d2 < bd)) {
      best = i;
      bd = d2;
    }
  }
  if (best < 0) return -1;
  const int32_t team = TM[best];
  int32_t od = HOUSE2;
  for (int32_t i = 0; i < NS; i++)
    if (ST[i] == REST && TM[i] != team) {
      const int32_t d2 = dist2(i);
      if (d2 < od) od = d2;
    }
  for (int32_t i = 0; i < NS; i++)
    if (ST[i] == REST && TM[i] == team && dist2(i) < od) CT[i] = 1;
  return team;
}

// wipe the frost along a stone's step, in a disc of radius r8 (Q8) set off by (dx, dy) (Q16), keeping keep of 256
static void wipe(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t dx0, int32_t dy0, int32_t r8, int32_t keep) {
  const int32_t ax = x1 - x0 < 0 ? x0 - x1 : x1 - x0, ay = y1 - y0 < 0 ? y0 - y1 : y1 - y0;
  const int32_t n = 1 + ((ax > ay ? ax : ay) >> 16);
  const int32_t rr = r8 * r8, e = (r8 >> 8) + 1;
  for (int32_t k = 1; k <= n; k++) {
    const int32_t cx = (x0 + dx0 + (x1 - x0) * k / n) >> 8, cy = (y0 + dy0 + (y1 - y0) * k / n) >> 8;
    const int32_t bx = cx >> 8, by = cy >> 8;
    for (int32_t y = by - e; y <= by + e; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = bx - e; x <= bx + e; x++) {
        if (x < SL || x >= SR) continue;
        const int32_t dx = x * 256 + 128 - cx, dd = y * 256 + 128 - cy;
        if (dx * dx + dd * dd >= rr) continue;
        const int32_t p = y * W + x;
        FR[p] = (uint8_t)((FR[p] * keep) >> 8);
      }
    }
  }
}

static void collide() {
  const int32_t L2 = 2 * RS * 256;
  for (int32_t i = 0; i < NS; i++) {
    const int32_t si = ST[i];
    if (si != REST && si != MOVE && si != OUT) continue;
    for (int32_t j = i + 1; j < NS; j++) {
      const int32_t sj = ST[j];
      if (sj != REST && sj != MOVE && sj != OUT) continue;
      if (si == REST && sj == REST) continue;
      const int32_t dx = X[j] - X[i], dy = Y[j] - Y[i];
      if (dx >= 2 * RQ || dx <= -2 * RQ || dy >= 2 * RQ || dy <= -2 * RQ) continue;
      const int32_t ex = dx >> 8, ey = dy >> 8;
      const int32_t e2 = ex * ex + ey * ey;
      if (e2 >= L2 * L2) continue;
      int32_t d = isqrt(e2);
      if (d == 0) d = 1;
      const int32_t nxx = ex * 256 / d, nyy = ey * 256 / d;
      const int32_t rv = ((VX[j] - VX[i]) * nxx + (VY[j] - VY[i]) * nyy) >> 8;
      if (rv < 0) {
        const int32_t imp = (rv * 474) >> 9;  // granite gives back 0.85 of the knock
        VX[i] += (imp * nxx) >> 8;
        VY[i] += (imp * nyy) >> 8;
        VX[j] -= (imp * nxx) >> 8;
        VY[j] -= (imp * nyy) >> 8;
        // after a knock the brooms come off both, and a struck stone barely turns, so it hardly curls
        TY[i] = -1;
        TY[j] = -1;
        BR[i] = 0;
        BR[j] = 0;
        if (si == REST) {
          ST[i] = MOVE;
          CU[i] = 40;
          TY[i] = -1;
        }
        if (sj == REST) {
          ST[j] = MOVE;
          CU[j] = 40;
          TY[j] = -1;
        }
      }
      const int32_t o = (L2 - d) * 128;  // half the overlap, Q16
      X[i] -= (o >> 8) * nxx;
      Y[i] -= (o >> 8) * nyy;
      X[j] += (o >> 8) * nxx;
      Y[j] += (o >> 8) * nyy;
    }
  }
}

static void newEnd(int32_t sc) {
  for (int32_t i = 0; i < NS; i++) ST[i] = FREE;
  thrown = 0;
  if (sc >= 0) first = sc;
  npt = 2 + ((k2 * 6) >> 10);
}

static void tick() {
  tc++;
  af = AF;
  cb = at3(A_CB, k3);
  sw = at3(A_SW, k4);
  lr = at3(A_LR, k4);
  // the frost creeps back, each LED in its turn
  if (tc % 5 == 0) {
    const int32_t ft = at3(A_FT, k3), tn = (tc / 5) & 3;
    for (int32_t i = 0; i < N; i++) {
      if ((NZ[i] & 3) != tn) continue;
      const int32_t f = FR[i];
      if (f < ft)
        FR[i] = (uint8_t)(f + ((ft - f + 63) >> 6));
      else if (f > ft)
        FR[i] = (uint8_t)(f - ((f - ft + 63) >> 6));
    }
  }
  if (ph == GAP) {
    if (--pt <= 0) {
      release();
      ph = RUN;
    }
  } else if (ph == RUN) {
    int32_t moving = 0;
    for (int32_t i = 0; i < NS; i++) {
      const int32_t st = ST[i];
      if (st != MOVE && st != OUT) continue;
      int32_t swp = 0;
      if (st == MOVE && TY[i] >= 0) {
        const int32_t ux = VX[i] >> 4, uy = VY[i] >> 4;
        const int32_t sp = isqrt(ux * ux + uy * uy);
        const int32_t reach = sp * sp / (2 * af);  // Q8 LEDs it would still run unswept
        // the sweepers judge the weight badly far out and well near the house, and sweep in bursts
        const int32_t left = (Y[i] - TY[i]) >> 8, span = (Y0 - TY[i]) >> 8;
        const int32_t fr = left <= 0 ? 0 : left * 256 / span;
        const int32_t est = reach + ((reach * ((EB[i] * fr) >> 8)) >> 8);
        if (sw > 0 && est + 128 < left) BR[i] = 10;
        if (sw > 0 && BR[i] > 0) swp = sw;
      }
      const int32_t ox = X[i], oy = Y[i];
      if (step(i, swp)) {
        moving = 1;
        // the running band wipes a track through the frost, and the brooms a lane ahead of it
        wipe(ox, oy, X[i], Y[i], 0, 0, 360, 64);
        if (swp) {
          // the brooms work just ahead of the stone, along its way
          const int32_t ux = VX[i] >> 4, uy = VY[i] >> 4;
          const int32_t sp = isqrt(ux * ux + uy * uy);
          if (sp > 0) {
            const int32_t ex = ux * 256 / sp, ey = uy * 256 / sp;
            wipe(ox, oy, X[i], Y[i], (ex * (RS + 2)) << 8, (ey * (RS + 2)) << 8, lr, 140);
          }
        }
      } else if (st == MOVE) {
        ST[i] = REST;
        // a thrown stone that never crossed the hog line comes off
        if (TY[i] >= 0 && Y[i] + RQ > HOG * Q) ST[i] = FADE;
      } else
        ST[i] = FADE;
      if (BR[i] > 0) BR[i]--;
      // out of play: on a side board, or wholly past the back line
      if (ST[i] == MOVE || ST[i] == REST) {
        if (X[i] - RQ < SL * Q || X[i] + RQ > SR * Q) {
          ST[i] = FADE;
          VX[i] = 0;
          VY[i] = 0;
        } else if (Y[i] + RQ < BACK * Q)
          ST[i] = ST[i] == MOVE ? OUT : FADE;
      }
      if (Y[i] < -RQ - Q || Y[i] > (H + 8) * Q) ST[i] = FREE;
    }
    collide();
    for (int32_t i = 0; i < NS; i++)
      if (ST[i] == MOVE || ST[i] == OUT) moving = 1;
    if (!moving) {
      mk = 0;
      if (thrown >= 2 * npt) {
        ph = SCORE;
        pt = 110;
        scored = score();
      } else {
        ph = GAP;
        pt = 12 + rndi(20);
        plan();
      }
    }
  } else if (ph == SCORE) {
    if (--pt <= 0) {
      ph = CLEAR;
      pt = 0;
      // pushed back toward the hack, the top of the house first
      for (int32_t i = 0; i < NS; i++) {
        CT[i] = 0;
        if (ST[i] == REST) {
          ST[i] = LIFT;
          FD[i] = -((Y[i] >> 16) >> 2) - rndi(6);
        }
      }
    }
  } else if (ph == CLEAR) {
    int32_t left = 0;
    for (int32_t i = 0; i < NS; i++) {
      if (ST[i] != LIFT) continue;
      left = 1;
      if (++FD[i] > 0) {
        Y[i] -= 2 * Q;
        wipe(X[i], Y[i] + 2 * Q, X[i], Y[i], 0, 0, 420, 48);
      }
      if (Y[i] < -RQ - Q) ST[i] = FREE;
    }
    if (!left) {
      newEnd(scored);
      ph = GAP;
      pt = 40;
      plan();
    }
  }
  for (int32_t i = 0; i < NS; i++)
    if (ST[i] == FADE && ++FD[i] > 24) ST[i] = FREE;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &weightK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stonesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &curlK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sweepK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !LAY) return;
  k1 = knob256(weightK, -256, 256);
  k2 = knob256(stonesK, 0, 1024);
  k3 = knob256(curlK, -256, 256);
  k4 = knob256(sweepK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    first = (int32_t)(rnd() & 1);
    cb = at3(A_CB, k3);
    newEnd(-1);
    plan();
    const int32_t ft = at3(A_FT, k3);
    for (int32_t i = 0; i < N; i++) FR[i] = (uint8_t)ft;
    for (int32_t t = 0; t < PRE; t++) tick();
    // open in the middle of an end, with stones in the house
    for (int32_t t = 0; t < 4000 && !(ph == GAP && thrown >= npt); t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// a stone: granite, its dark striking band, the handle across it in its colour
static void stone(int32_t i, int32_t al) {
  const int32_t cx = X[i] >> 8, cy = Y[i] >> 8;  // Q8
  const int32_t x0 = (cx >> 8) - RS - 1, y0 = (cy >> 8) - RS - 1;
  const int32_t a = AN[i] >> 6;
  const int32_t ca = COS(a), sa = SIN[a];
  const int32_t tm = TM[i];
  const int32_t r8 = RS * 256;
  for (int32_t y = y0; y < y0 + 2 * RS + 3; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = x0; x < x0 + 2 * RS + 3; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
      const int32_t d2 = dx * dx + dy * dy;
      const int32_t cov = (cover(d2, r8) * al) >> 8;
      if (cov <= 0) continue;
      // granite, lit from the upper left, with its band darker
      int32_t g = 104 - ((dx + dy) >> 6);
      const int32_t band = cover(d2, r8 - 230);
      g = g + (((62 - g) * (256 - band)) >> 8);
      int32_t r = g, gg = g, b = g + 6;
      // the handle: a bar across the stone, turning with it
      const int32_t u = (dx * ca + dy * sa) >> 14, v = (-dx * sa + dy * ca) >> 14;
      const int32_t au = u < 0 ? -u : u, av = v < 0 ? -v : v;
      if (au < 560 && av < 200) {
        const int32_t* T = d2 < 280 * 280 ? CAP[tm] : TEAM[tm];
        const int32_t e = av > 120 ? 150 : 256;
        r += ((T[0] - r) * e) >> 8;
        gg += ((T[1] - gg) * e) >> 8;
        b += ((T[2] - b) * e) >> 8;
      }
      const int32_t o = (y * W + x) * 3;
      FB[o] = (int16_t)(FB[o] + (((r - FB[o]) * cov) >> 8));
      FB[o + 1] = (int16_t)(FB[o + 1] + (((gg - FB[o + 1]) * cov) >> 8));
      FB[o + 2] = (int16_t)(FB[o + 2] + (((b - FB[o + 2]) * cov) >> 8));
    }
  }
}

static void shadow(int32_t i, int32_t al) {
  const int32_t cx = (X[i] >> 8) + 180, cy = (Y[i] >> 8) + 260;
  const int32_t x0 = (cx >> 8) - RS - 1, y0 = (cy >> 8) - RS - 1;
  for (int32_t y = y0; y < y0 + 2 * RS + 3; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = x0; x < x0 + 2 * RS + 3; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
      const int32_t cov = (cover(dx * dx + dy * dy, RS * 256 + 60) * al) >> 8;
      if (cov <= 0) continue;
      const int32_t o = (y * W + x) * 3;
      const int32_t k = 256 - ((cov * 96) >> 8);
      FB[o] = (int16_t)((FB[o] * k) >> 8);
      FB[o + 1] = (int16_t)((FB[o + 1] * k) >> 8);
      FB[o + 2] = (int16_t)((FB[o + 2] * k) >> 8);
    }
  }
}

static void pad(int32_t px, int32_t py, int32_t w, int32_t h, const int32_t* C) {
  for (int32_t y = py; y < py + h; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = px; x < px + w; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t o = (y * W + x) * 3;
      FB[o] = (int16_t)C[0];
      FB[o + 1] = (int16_t)C[1];
      FB[o + 2] = (int16_t)C[2];
    }
  }
}

static inline int32_t alpha(int32_t i) { return ST[i] == FADE ? 256 - FD[i] * 10 : 256; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !LAY) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  for (int32_t i = 0; i < N; i++) {
    const int32_t o = i * 3, x = i & 63;
    if (x < SL || x >= SR) {
      FB[o] = BASE[o];
      FB[o + 1] = BASE[o + 1];
      FB[o + 2] = BASE[o + 2];
      continue;
    }
    // frost: crystals where it has formed, a thin bloom where it is forming
    const int32_t f = FR[i];
    int32_t a = f + (f >> 2);
    a = a > 216 ? 216 : a;
    if (f <= NZ[i]) a = (a * 7) >> 3;
    FB[o] = (int16_t)(BASE[o] + (((FROST[0] - BASE[o]) * a) >> 8));
    FB[o + 1] = (int16_t)(BASE[o + 1] + (((FROST[1] - BASE[o + 1]) * a) >> 8));
    FB[o + 2] = (int16_t)(BASE[o + 2] + (((FROST[2] - BASE[o + 2]) * a) >> 8));
  }
  for (int32_t i = 0; i < NS; i++)
    if (ST[i] != FREE) shadow(i, alpha(i));
  // the skip's broom on the line the next stone is aimed along
  if (mk && ph == GAP) pad((nx >> 16) - 1, HY - 10, 3, 2, BRM[nteam]);
  for (int32_t i = 0; i < NS; i++)
    if (ST[i] != FREE) stone(i, alpha(i));
  // the brooms scrubbing in front of a stone
  for (int32_t i = 0; i < NS; i++) {
    if (ST[i] != MOVE || BR[i] <= 0) continue;
    const int32_t ux = VX[i] >> 4, uy = VY[i] >> 4;
    const int32_t sp = isqrt(ux * ux + uy * uy);
    if (sp == 0) continue;
    const int32_t ex = ux * 256 / sp, ey = uy * 256 / sp;
    // two heads ahead of the stone along its way, each swinging across it
    const int32_t w1 = (SIN[(tc * 83 + i * 300) & 1023] * 3) >> 14, w2 = (SIN[(tc * 71 + i * 500 + 400) & 1023] * 3) >> 14;
    const int32_t cx = X[i] >> 8, cy = Y[i] >> 8;
    const int32_t* C = BRM[TM[i]];
    pad(((cx + ex * (RS + 2) - ey * w1) >> 8) - 1, ((cy + ey * (RS + 2) + ex * w1) >> 8) - 1, 3, 2, C);
    pad(((cx + ex * (RS + 6) - ey * w2) >> 8) - 1, ((cy + ey * (RS + 6) + ex * w2) >> 8) - 1, 3, 2, C);
  }
  // the counting stones glow in their colour
  if (ph == SCORE) {
    const int32_t pu = 140 + ((SIN[(tc * 24) & 1023] * 100) >> 14);
    for (int32_t i = 0; i < NS; i++) {
      if (!CT[i] || ST[i] != REST) continue;
      const int32_t* T = TEAM[TM[i]];
      const int32_t cx = X[i] >> 8, cy = Y[i] >> 8;
      const int32_t x0 = (cx >> 8) - RS - 3, y0 = (cy >> 8) - RS - 3;
      for (int32_t y = y0; y < y0 + 2 * RS + 7; y++) {
        if (y < 0 || y >= H) continue;
        for (int32_t x = x0; x < x0 + 2 * RS + 7; x++) {
          if (x < 0 || x >= W) continue;
          const int32_t dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
          const int32_t d2 = dx * dx + dy * dy;
          const int32_t ring = cover(d2, RS * 256 + 420) - cover(d2, RS * 256 + 90);
          if (ring <= 0) continue;
          const int32_t k = (ring * pu) >> 8;
          const int32_t o = (y * W + x) * 3;
          FB[o] = (int16_t)(FB[o] + (((T[0] - FB[o]) * k) >> 8));
          FB[o + 1] = (int16_t)(FB[o + 1] + (((T[1] - FB[o + 1]) * k) >> 8));
          FB[o + 2] = (int16_t)(FB[o + 2] + (((T[2] - FB[o + 2]) * k) >> 8));
        }
      }
    }
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, (uint8_t)c8(FB[o]), (uint8_t)c8(FB[o + 1]), (uint8_t)c8(FB[o + 2]));
    }
  PFCanvas::present();
}

}  // namespace DrawWeight
