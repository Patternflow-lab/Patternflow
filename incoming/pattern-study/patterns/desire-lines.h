// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Desire Lines
// Author:  patternflow-lab
// Lineage: Dirk Helbing, Joachim Keltsch and Péter Molnár, Modelling the evolution of human trail systems, Nature 388 (1997); original, pattern round 611
// Twin:    incoming/pattern-study/patterns/desire-lines.js (the JavaScript is the source of truth)
//
// The device's copy of Desire Lines, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() lays the carpet of leaves and the
// light's 16 by 16 field once and takes 88 KB from the heap there: the
// carpet's three colours, the wear, its smoothed copy, the new leaves, the
// frame's three colours and the light on each LED. Every fourth tick the
// leaves fall on the 32 by 64 cells of the wear's grid; every eighth the wear
// is smoothed, seven cells each way. A tick steers up to 28 walkers, each with
// two integer square roots, and each step treads three places of four cells.
// The first update() walks the lawn for 6000 ticks before the panel opens, a
// fraction of a second once. A frame reads the bareness and the yellow once
// per grid column per row and spreads them over the LEDs between, copies the
// lit carpet where nobody has walked, relights every LED each eighth tick,
// then paints the hedge and the walkers. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DesireLines {
const char* NAME = "Desire Lines";
const char* const KNOB_LABELS[4] = {"Habit", "Gates", "Leaffall", "Rush"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t GW = 32, GH = 64, NG = GW * GH;  // the wear's grid: one cell for every 2 by 2 LEDs
constexpr int32_t TICK = 16667;                    // 60 ticks a second
constexpr int32_t ND = 7;                          // gate slots
constexpr int32_t NW = 28;                         // walker slots
constexpr int32_t PER = 320;   // the hedge's length that can hold a gate, px: each side less 8 px at each corner
constexpr int32_t MOVE = 4800;  // ticks between one gate locked and another opened
// sixteen ways a gust can blow, Q14
constexpr int32_t GC[16] = {16384, 15137, 11585, 6270, 0, -6270, -11585, -15137, -16384, -15137, -11585, -6270, 0, 6270, 11585, 15137};
constexpr int32_t GS[16] = {0, 6270, 11585, 15137, 16384, 15137, 11585, 6270, 0, -6270, -11585, -15137, -16384, -15137, -11585, -6270};
constexpr int32_t A_GUST[3] = {2400, 1200, 600};  // ticks between gusts, about

constexpr int32_t A_HABIT[3] = {0, 7680, 30720};  // Q8 of the pull of trodden ground: 0, 30, 120
constexpr int32_t A_FALL[3] = {48, 184, 736};         // Q16 of the wear the leaves cover in four ticks
constexpr int32_t A_RUSH[3] = {0, 51, 141};           // Q8 of the trips that go through the busy gate

constexpr int32_t PATCH[4][3] = {{125, 68, 35}, {108, 65, 38}, {152, 105, 42}, {135, 52, 32}};
constexpr int32_t PAL[6][3] = {{152, 75, 32}, {172, 68, 35}, {185, 115, 42}, {125, 62, 30}, {175, 58, 38}, {195, 145, 52}};
constexpr int32_t COAT[5][3] = {{236, 226, 200}, {70, 150, 235}, {30, 190, 170}, {150, 96, 224}, {235, 96, 156}};
constexpr int32_t GOLD[3] = {236, 172, 36};
constexpr int32_t EARTH[3] = {54, 40, 30};
constexpr int32_t HEDGE[3] = {18, 46, 24};
constexpr int32_t HEAD[3] = {70, 46, 34};
// a walker's three by three: corners, coat and head, and its shadow's darkening
constexpr int32_t PART[9] = {0, 1, 0, 1, 2, 1, 0, 1, 0};
constexpr int32_t SHADE[9] = {184, 120, 184, 120, 120, 120, 184, 120, 184};

static int32_t IX[W], WX[W], IY[H], WY[H];
// the light: sun and cloud shadow drifting over the lawn, a field of 16 by 16 values one every 16 LEDs,
// wrapping round, that the wind carries slowly down and across
static int32_t LT[256];
static uint8_t* LR = nullptr;  // W * H, the carpet
static uint8_t* LG = nullptr;
static uint8_t* LB = nullptr;
static int32_t* G = nullptr;   // NG, wear, Q16: 0 a full carpet of leaves, 65535 bare earth
static int32_t* V = nullptr;   // NG, the wear smoothed, as a walker feels it
static int32_t* F = nullptr;   // NG, how much of the cover is new leaves, Q16
static int32_t* TB = nullptr;  // NG
static uint8_t* FR = nullptr;  // W * H, the frame
static uint8_t* FG = nullptr;
static uint8_t* FB = nullptr;
static uint8_t* ML = nullptr;  // W * H, the light on each LED less 232, Q8, relit every eighth tick
static bool tablesBuilt = false;

// the lawn
static int32_t init = 0, accu = 0, t = 0, mv = MOVE;
static int32_t lit = 0, lt = 0;  // the light laid on every LED yet, and the tick it was last laid on
// the gust: ticks to the next, ticks left of this one, where its drift lies and which way it blows
static int32_t gn = 300, gt = 0, gx = 0, gy = 0, gd = 0, ga = 1, gb = 1;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t nd = 5;
static int32_t U[ND], DX[ND], DY[ND];
static int32_t X[NW], Y[NW], D[NW], S[NW], C[NW], ON[NW];

float habitK = 0.0f, gatesK = 2.0f, leaffallK = 0.0f, rushK = 0.06f;  // where the Lab opens them

// floor(sqrt(n)) for n under 2^31, bit by bit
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

static inline uint8_t c8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v); }

// a fixed generator for the leaves on the ground, the same as the JavaScript's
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
  if (!LR) LR = (uint8_t*)PFMem::alloc(W * H);
  if (!LG) LG = (uint8_t*)PFMem::alloc(W * H);
  if (!LB) LB = (uint8_t*)PFMem::alloc(W * H);
  if (!G) G = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
  if (!V) V = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
  if (!F) F = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
  if (!TB) TB = (int32_t*)PFMem::alloc(NG * sizeof(int32_t));
  if (!FR) FR = (uint8_t*)PFMem::alloc(W * H);
  if (!FG) FG = (uint8_t*)PFMem::alloc(W * H);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H);
  if (!ML) ML = (uint8_t*)PFMem::alloc(W * H);
  if (!LR || !LG || !LB || !G || !V || !F || !TB || !FR || !FG || !FB) return;
  tablesBuilt = true;
  for (int32_t o = 0; o < NG; o++) {
    G[o] = 0;
    V[o] = 0;
    F[o] = 0;
    TB[o] = 0;
  }
  // the carpet: drifts of old leaves in broad patches of colour, and over them single leaves, each a
  // small ellipse halfway between its own colour and the patch's, laid one over another
  trs = 0x9e3779b9u;
  {
    // the patches: a colour every 8 LEDs, blended between
    int32_t PC[9 * 17];
    for (int32_t k = 0; k < 9 * 17; k++) PC[k] = (int32_t)(trnd() % 4);
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int32_t i = (y >> 3) * 9 + (x >> 3), wx = (x & 7) * 32, wy = (y & 7) * 32;
        const int32_t* a = PATCH[PC[i]];
        const int32_t* b = PATCH[PC[i + 1]];
        const int32_t* c = PATCH[PC[i + 9]];
        const int32_t* d = PATCH[PC[i + 10]];
        const int32_t o = y * W + x;
        for (int32_t ch = 0; ch < 3; ch++) {
          const int32_t tt = a[ch] + (((b[ch] - a[ch]) * wx) >> 8);
          const int32_t u = c[ch] + (((d[ch] - c[ch]) * wx) >> 8);
          const int32_t v = tt + (((u - tt) * wy) >> 8) - 4 + (int32_t)(trnd() % 9);
          if (ch == 0)
            LR[o] = (uint8_t)v;
          else if (ch == 1)
            LG[o] = (uint8_t)v;
          else
            LB[o] = (uint8_t)v;
        }
      }
  }
  for (int32_t k = 0; k < 900; k++) {
    const int32_t cx = (int32_t)(trnd() % W), cy = (int32_t)(trnd() % H);
    const int32_t* c = PAL[trnd() % 6];
    const int32_t rx = 1 + (int32_t)(trnd() % 2), ry = 1 + (int32_t)(trnd() % 3);
    const int32_t sh = 216 + (int32_t)(trnd() % 40);
    const int32_t rr = rx * rx * ry * ry + ((rx * ry) >> 1);
    const int32_t o0 = cy * W + cx;
    const int32_t br = (c[0] + LR[o0]) >> 1, bg = (c[1] + LG[o0]) >> 1, bb = (c[2] + LB[o0]) >> 1;
    for (int32_t dy = -ry; dy <= ry; dy++)
      for (int32_t dx = -rx; dx <= rx; dx++) {
        const int32_t q = dx * dx * ry * ry + dy * dy * rx * rx;
        if (q > rr) continue;
        const int32_t x = cx + dx, y = cy + dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        // the leaf's rim a little darker than its middle
        const int32_t s = q * 4 > rr * 3 ? (sh * 224) >> 8 : sh;
        const int32_t o = y * W + x;
        LR[o] = (uint8_t)((br * s) >> 8);
        LG[o] = (uint8_t)((bg * s) >> 8);
        LB[o] = (uint8_t)((bb * s) >> 8);
      }
  }
  for (int32_t k = 0; k < 256; k++) LT[k] = (int32_t)(trnd() % 256);
  // where an LED sits between the grid's cells, per axis: the lower cell and the upper one's weight, Q8
  for (int32_t x = 0; x < W; x++) {
    int32_t c = x * 128 - 64;  // the LED's middle in cells, Q8
    if (c < 0) c = 0;
    int32_t i = c >> 8;
    if (i > GW - 2) i = GW - 2;
    IX[x] = i;
    WX[x] = c - (i << 8) > 256 ? 256 : c - (i << 8);
  }
  for (int32_t y = 0; y < H; y++) {
    int32_t c = y * 128 - 64;
    if (c < 0) c = 0;
    int32_t i = c >> 8;
    if (i > GH - 2) i = GH - 2;
    IY[y] = i;
    WY[y] = c - (i << 8) > 256 ? 256 : c - (i << 8);
  }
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

// a gate's place along the hedge, px, to the point inside the gap where walkers come and go, Q8
static void gatePoint(int32_t d) {
  const int32_t u = U[d];
  int32_t x, y;
  if (u < 48) {
    x = 8 + u;
    y = 1;
  } else if (u < 160) {
    x = 62;
    y = 8 + u - 48;
  } else if (u < 208) {
    x = 55 - (u - 160);
    y = 126;
  } else {
    x = 1;
    y = 119 - (u - 208);
  }
  DX[d] = (x << 8) + 128;
  DY[d] = (y << 8) + 128;
}

// the distance between two places along the hedge, the short way round
static inline int32_t hedgeGap(int32_t a, int32_t b) {
  int32_t d = a - b;
  if (d < 0) d = -d;
  return d > PER - d ? PER - d : d;
}

// a new place for gate d, the best of a few tries at keeping clear of the gates already there
static void placeGate(int32_t d, int32_t upto) {
  int32_t best = 0, bu = 0;
  for (int32_t tr = 0; tr < 12; tr++) {
    const int32_t u = rndi(PER);
    int32_t m = PER;
    for (int32_t e = 0; e < upto; e++) {
      if (e == d) continue;
      const int32_t g = hedgeGap(u, U[e]);
      if (g < m) m = g;
    }
    if (m > best) {
      best = m;
      bu = u;
    }
  }
  U[d] = bu;
  gatePoint(d);
}

static int32_t pickGate(int32_t no) {
  const int32_t rush = at3(A_RUSH, k4);
  for (int32_t tr = 0; tr < 16; tr++) {
    const int32_t d = rndi(256) < rush ? 0 : rndi(nd);
    if (d != no) return d;
  }
  return no == 0 ? 1 : 0;
}

static void spawn(int32_t i) {
  const int32_t a = pickGate(-1);
  D[i] = pickGate(a);
  X[i] = DX[a];
  Y[i] = DY[a];
  S[i] = 108 + rndi(32);
  C[i] = rndi(5);
  ON[i] = 1;
}

// the wear smoothed over a few cells, (1 2 3 4 3 2 1) / 16 each way, as a walker feels it ahead
static void smooth() {
  for (int32_t y = 0; y < GH; y++) {
    const int32_t r = y * GW;
    for (int32_t x = 0; x < GW; x++) {
      int32_t a = 0;
      for (int32_t d = -3; d <= 3; d++) {
        int32_t xx = x + d;
        xx = xx < 0 ? 0 : xx > GW - 1 ? GW - 1 : xx;
        a += G[r + xx] * (4 - (d < 0 ? -d : d));
      }
      TB[r + x] = a >> 4;
    }
  }
  for (int32_t y = 0; y < GH; y++)
    for (int32_t x = 0; x < GW; x++) {
      int32_t a = 0;
      for (int32_t d = -3; d <= 3; d++) {
        int32_t yy = y + d;
        yy = yy < 0 ? 0 : yy > GH - 1 ? GH - 1 : yy;
        a += TB[yy * GW + x] * (4 - (d < 0 ? -d : d));
      }
      V[y * GW + x] = a > 65535 ? a >> 4 : 0;
    }
}

// one foot's worth of leaves kicked off the ground at Q8 (x, y), shared over the four cells round it
static void tread(int32_t x, int32_t y, int32_t amt) {
  const int32_t cx = (x >> 1) - 128, cy = (y >> 1) - 128;
  const int32_t x0 = cx >> 8, y0 = cy >> 8, fx = cx & 255, fy = cy & 255;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t gx = x0 + (k & 1), gy = y0 + (k >> 1);
    if (gx < 0 || gx >= GW || gy < 0 || gy >= GH) continue;
    const int32_t wx = (k & 1) ? fx : 256 - fx, wy = (k >> 1) ? fy : 256 - fy;
    const int32_t w = (wx * wy) >> 8;  // Q8 share
    const int32_t o = gy * GW + gx;
    const int32_t g = G[o];
    G[o] = g + (((((65535 - g) * amt) >> 8) * w) >> 8);
  }
}

static void tick() {
  t++;
  // a gate locked and another opened
  mv--;
  if (mv <= 0) {
    mv = MOVE - 300 + rndi(600);
    const int32_t d = rndi(nd);
    placeGate(d, nd);
  }
  // a gust: for half a second it blows a drift of new leaves over part of the lawn, half covering the paths
  gn--;
  if (gn <= 0) {
    const int32_t iv = at3(A_GUST, k3);
    gn = (iv >> 1) + rndi(iv);
    gt = 30;
    gx = 3 + rndi(GW - 6);
    gy = 4 + rndi(GH - 8);
    gd = rndi(16);
    ga = 9 + rndi(8);
    gb = 3 + rndi(4);
  }
  if (gt > 0) {
    gt--;
    const int32_t c = GC[gd], sn = GS[gd];
    const int32_t ia = 65536 / (ga * ga), ib = 65536 / (gb * gb);
    for (int32_t y = gy - ga; y <= gy + ga; y++) {
      if (y < 0 || y >= GH) continue;
      for (int32_t x = gx - ga; x <= gx + ga; x++) {
        if (x < 0 || x >= GW) continue;
        const int32_t dx = x - gx, dy = y - gy;
        const int32_t al = (dx * c + dy * sn) >> 8, ac = (dy * c - dx * sn) >> 8;  // Q6 cells
        const int32_t q = (((al * al) >> 4) * ia + ((ac * ac) >> 4) * ib) >> 16;  // Q8, 256 at the drift's edge
        if (q >= 256) continue;
        const int32_t w = ((256 - q) * (256 - q)) >> 8;
        const int32_t o = y * GW + x;
        const int32_t f = F[o] + w * 5;
        F[o] = f > 65535 ? 65535 : f;
        G[o] -= (G[o] * w) >> 14;
      }
    }
  }
  // leaves fall: the wear is covered at a steady rate, the new cover is new leaves, and new leaves brown
  if ((t & 3) == 0) {
    const int32_t fall = at3(A_FALL, k3);
    for (int32_t o = 0; o < NG; o++) {
      const int32_t g = G[o];
      if (g > 0) {
        const int32_t c = (g * fall + 65535) >> 16;
        const int32_t ng = g - c > 1535 ? g - c : 0;
        G[o] = ng;
        const int32_t f = F[o] + (g - ng);
        F[o] = f > 65535 ? 65535 : f;
      }
      const int32_t f = F[o];
      if (f > 0) {
        const int32_t nf = f - ((f * 160 + 65535) >> 16);
        F[o] = nf > 6143 ? nf : 0;
      }
    }
  }
  if ((t & 7) == 0) smooth();
  const int32_t habit = at3(A_HABIT, k1);
  const int32_t nw = 4 * nd;
  for (int32_t i = 0; i < NW; i++) {
    if (i >= nw) {
      ON[i] = 0;
      continue;
    }
    if (!ON[i] || D[i] >= nd) spawn(i);
    const int32_t d = D[i];
    int32_t dx = DX[d] - X[i], dy = DY[d] - Y[i];
    const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
    if (ax < 384 && ay < 384) {
      spawn(i);
      continue;
    }
    // the straight way to its gate, Q14
    const int32_t sh = (ax > 16383 || ay > 16383) ? 4 : 0;
    dx >>= sh;
    dy >>= sh;
    int32_t dl = isqrt((uint32_t)(dx * dx + dy * dy));
    if (dl == 0) dl = 1;
    const int32_t ex = (dx * 16384) / dl, ey = (dy * 16384) / dl;
    // the slope of the trodden ground six LEDs ahead, across that way
    int32_t gx = (X[i] + (ex * 6) / 64) >> 9, gy = (Y[i] + (ey * 6) / 64) >> 9;
    gx = gx < 1 ? 1 : gx > GW - 2 ? GW - 2 : gx;
    gy = gy < 1 ? 1 : gy > GH - 2 ? GH - 2 : gy;
    const int32_t o = gy * GW + gx;
    int32_t vx = (V[o + 1] - V[o - 1]) >> 1, vy = (V[o + GW] - V[o - GW]) >> 1;
    const int32_t al = (vx * ex + vy * ey) >> 14;
    vx -= (al * ex) >> 14;
    vy -= (al * ey) >> 14;
    int32_t ux = ex + ((habit * (vx >> 2)) >> 8), uy = ey + ((habit * (vy >> 2)) >> 8);
    // keep the sum small enough to square
    int32_t m = ux < 0 ? -ux : ux;
    const int32_t my = uy < 0 ? -uy : uy;
    if (my > m) m = my;
    while (m > 32767) {
      ux >>= 1;
      uy >>= 1;
      m >>= 1;
    }
    int32_t ul = isqrt((uint32_t)(ux * ux + uy * uy));
    if (ul == 0) ul = 1;
    X[i] += (ux * S[i]) / ul;
    Y[i] += (uy * S[i]) / ul;
    // a foot either side of the line it walks
    const int32_t px = (-uy * 384) / ul, py = (ux * 384) / ul;
    tread(X[i], Y[i], 3);
    tread(X[i] + px, Y[i] + py, 2);
    tread(X[i] - px, Y[i] - py, 2);
  }
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &habitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &gatesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &leaffallK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rushK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(habitK, -256, 256);
  k2 = knob256(gatesK, 0, 1024);
  k3 = knob256(leaffallK, -256, 256);
  k4 = knob256(rushK, -256, 256);
  int32_t ci = (k2 + 128) >> 8;
  ci = ci < 0 ? 0 : ci > 4 ? 4 : ci;
  nd = 3 + ci;
  if (!init) {
    init = 1;
    lit = 0;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t d = 0; d < ND; d++) placeGate(d, d);
    // people have been crossing the lawn a while when the panel opens
    for (int32_t i = 0; i < 6000; i++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// the ground's bareness and yellow between two rows of the grid, for one row of LEDs
static int32_t RE[GW], RQ[GW], RZ[GW];
// the light's field down one row of LEDs, and where each column sits across it
static int32_t RL[16], KL[W], WL[W];

// one row of LEDs relit
static void light(int32_t y, int32_t oy) {
  const int32_t p = ((y << 8) + oy) & 65535, f = (p >> 4) & 255;
  const int32_t wy = (f * f * (768 - 2 * f)) >> 16;
  const int32_t r0 = (p >> 12) << 4, r1 = (((p >> 12) + 1) & 15) << 4;
  for (int32_t j = 0; j < 16; j++) RL[j] = LT[r0 + j] + (((LT[r1 + j] - LT[r0 + j]) * wy) >> 8);
  for (int32_t x = 0; x < W; x++) {
    const int32_t la = RL[KL[x]], lb = RL[(KL[x] + 1) & 15];
    ML[y * W + x] = (uint8_t)(((la + (((lb - la) * WL[x]) >> 8)) * 72) >> 8);
  }
}

// one LED of the hedge, unless a gate's gap is there
static void hedge(int32_t x, int32_t y) {
  int32_t u = -1;
  if (y <= 1 && x >= 8 && x < 56)
    u = x - 8;
  else if (x >= W - 2 && y >= 8 && y < 120)
    u = 48 + y - 8;
  else if (y >= H - 2 && x >= 8 && x < 56)
    u = 160 + 55 - x;
  else if (x <= 1 && y >= 8 && y < 120)
    u = 208 + 119 - y;
  if (u >= 0)
    for (int32_t d = 0; d < nd; d++)
      if (hedgeGap(u, U[d]) <= 3) return;
  const int32_t o = y * W + x;
  const int32_t tt = (LR[o] * 3) >> 5;
  FR[o] = c8(HEDGE[0] + (tt >> 1));
  FG[o] = c8(HEDGE[1] + tt);
  FB[o] = c8(HEDGE[2] + (tt >> 1));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the light has moved half an LED a second across and a quarter down
  const int32_t ox = (t & 32767) << 1, oy = t & 65535;
  for (int32_t x = 0; x < W; x++) {
    const int32_t p = ((x << 8) + ox) & 65535, f = (p >> 4) & 255;
    KL[x] = p >> 12;
    WL[x] = (f * f * (768 - 2 * f)) >> 16;
  }
  if (!lit || t - lt >= 8) {
    lit = 1;
    lt = t;
    for (int32_t y = 0; y < H; y++) light(y, oy);
  }
  for (int32_t y = 0; y < H; y++) {
    // down the row's two lines of cells first: how bare the ground is, and how much yellow is on it, new
    // leaves and the leaves kicked aside that heap up along a path's edges
    const int32_t i0 = IY[y] * GW, wy = WY[y];
    for (int32_t c = 0; c < GW; c++) {
      const int32_t a = i0 + c, b = a + GW;
      const int32_t g = G[a] + (((G[b] - G[a]) * wy) >> 8);
      const int32_t v = V[a] + (((V[b] - V[a]) * wy) >> 8);
      const int32_t f = F[a] + (((F[b] - F[a]) * wy) >> 8);
      int32_t e = (g * 9) >> 10;
      e = e > 255 ? 255 : e;
      int32_t q = f >> 9;
      const int32_t h = v * 2 - g;
      if (h > 8191) q += (h > 65535 ? 65535 : h) >> 10;
      q = q > 3 ? q : 0;
      RE[c] = e;
      RQ[c] = q;
      RZ[c] = e | q;
    }
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      const int32_t i = IX[x], wx = WX[x];
      // the light on this LED, from cloud shadow at 232 to full sun at 303, Q8
      const int32_t m = 232 + ML[o];
      if ((RZ[i] | RZ[i + 1]) == 0) {
        // leaves no one has walked on lately: never brighter than 195, so never past 255 in the sun
        FR[o] = (uint8_t)((LR[o] * m) >> 8);
        FG[o] = (uint8_t)((LG[o] * m) >> 8);
        FB[o] = (uint8_t)((LB[o] * m) >> 8);
        continue;
      }
      const int32_t e = RE[i] + (((RE[i + 1] - RE[i]) * wx) >> 8);
      const int32_t q = RQ[i] + (((RQ[i + 1] - RQ[i]) * wx) >> 8);
      int32_t r = LR[o], gg = LG[o], b = LB[o];
      if (q > 0) {
        r += ((GOLD[0] - r) * q) >> 8;
        gg += ((GOLD[1] - gg) * q) >> 8;
        b += ((GOLD[2] - b) * q) >> 8;
      }
      // bare earth where the leaves are gone
      if (e > 0) {
        r += ((EARTH[0] - r) * e) >> 8;
        gg += ((EARTH[1] - gg) * e) >> 8;
        b += ((EARTH[2] - b) * e) >> 8;
      }
      r = (r * m) >> 8;
      gg = (gg * m) >> 8;
      b = (b * m) >> 8;
      FR[o] = (uint8_t)(r > 255 ? 255 : r);
      FG[o] = (uint8_t)(gg > 255 ? 255 : gg);
      FB[o] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the hedge, with a gap at each gate
  for (int32_t x = 0; x < W; x++) {
    hedge(x, 0);
    hedge(x, 1);
    hedge(x, H - 2);
    hedge(x, H - 1);
  }
  for (int32_t y = 2; y < H - 2; y++) {
    hedge(0, y);
    hedge(1, y);
    hedge(W - 2, y);
    hedge(W - 1, y);
  }
  // the walkers seen from above, a head in a round of coat, each with its shadow down and to the right
  const int32_t nw = 4 * nd;
  for (int32_t i = 0; i < nw; i++) {
    if (!ON[i]) continue;
    const int32_t cx = X[i] >> 8, cy = Y[i] >> 8;
    for (int32_t k = 0; k < 9; k++) {
      const int32_t x = cx + (k % 3), y = cy + k / 3;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int32_t o = y * W + x, m = SHADE[k];
      FR[o] = (uint8_t)((FR[o] * m) >> 8);
      FG[o] = (uint8_t)((FG[o] * m) >> 8);
      FB[o] = (uint8_t)((FB[o] * m) >> 8);
    }
    const int32_t* c = COAT[C[i]];
    for (int32_t k = 0; k < 9; k++) {
      const int32_t x = cx - 1 + (k % 3), y = cy - 1 + k / 3;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int32_t o = y * W + x, part = PART[k];
      if (part == 0) {
        // the round's corners, half ground
        FR[o] = (uint8_t)((FR[o] + c[0]) >> 1);
        FG[o] = (uint8_t)((FG[o] + c[1]) >> 1);
        FB[o] = (uint8_t)((FB[o] + c[2]) >> 1);
      } else if (part == 1) {
        FR[o] = (uint8_t)c[0];
        FG[o] = (uint8_t)c[1];
        FB[o] = (uint8_t)c[2];
      } else {
        FR[o] = (uint8_t)HEAD[0];
        FG[o] = (uint8_t)HEAD[1];
        FB[o] = (uint8_t)HEAD[2];
      }
    }
  }
  for (int32_t o = 0; o < W * H; o++) PFCanvas::setPixel(o & 63, o >> 6, FR[o], FG[o], FB[o]);
  PFCanvas::present();
}

}  // namespace DesireLines
