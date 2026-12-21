// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Camphor Boats
// Author:  patternflow-lab
// Lineage: original, pattern round 641; the camphor boat, a Marangoni swimmer (Charles Tomlinson, 1860s; Nakata and Suematsu, 2000s)
// Twin:    incoming/pattern-study/patterns/camphor-boats.js (the JavaScript is the source of truth)
// Round:   641
//
// The device's copy of Camphor Boats, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the talc's
// grain and colours, and takes 44 KB from the heap in one piece: the camphor,
// soap, talc and brightness of the 2048 cells of the water, the wall's
// distance from each and which neighbours are water, and what each LED
// shows. A field step, every other tick, spreads
// the camphor (and the soap, only while there is any) to four neighbours,
// moves each cell's talc down the slope to at most two neighbours and passes
// talc across each cell's right and lower edge. A boat reads six cells a
// tick. A frame weighs four cells for each LED with weights of a quarter and
// three quarters, then draws each boat over a box of nine by nine LEDs. The
// vessel's distances are rebuilt, an integer square root a cell, only when
// the Dish knob moves. The first update() runs 1200 ticks before the panel
// opens. No libm call runs after setup().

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

namespace CamphorBoats {
const char* NAME = "Camphor Boats";
const char* const KNOB_LABELS[4] = {"Camphor", "Boats", "Talc", "Dish"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t GW = 32, GH = 64, GN = GW * GH;
constexpr int32_t TICK = 16667;  // 60 ticks a second, the field steps every other tick
constexpr int32_t PRE = 1200;    // ticks run before the panel opens: twenty seconds
constexpr int32_t NB = 15;       // most boats
static const int32_t NBT[5] = {1, 3, 6, 10, 15};  // boats on the water at Boats 0..4
constexpr int32_t CMAX = 4096;   // a surface saturated with camphor
constexpr int32_t SMAX = 8192;   // the most soap a cell holds

// the knobs' anchors at -1, 0 and 1
static const int32_t QA[3] = {140, 360, 900};   // camphor a boat sheds a tick at full load
static const int32_t EVA[3] = {64, 64, 64};     // camphor that evaporates a step, of 4096
static const int32_t P0A[3] = {80, 256, 560};   // the talc on clean water, 256 an even dusting
static const int32_t MOA[3] = {480, 360, 150};  // how freely the talc runs down the slope
static const int32_t HLA[3] = {600, 480, 200};  // how fast the talc fills in a wake from its banks, of 4096 a step
static const int32_t GCA[3] = {250, 70, 40};    // how much the grain shows, of 128
static const int32_t OFA[3] = {150, 40, 24};    // how much talc a LED needs before it shows

// the boats' paint
static const int32_t BC[24] = {232, 64, 40, 250, 196, 36, 56, 186, 92, 52, 108, 236,
                               226, 72, 150, 250, 128, 30, 124, 84, 224, 40, 196, 200};

float camphorK = 0.0f, boatsK = 2.0f, talcK = 0.0f, dishK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t XA[W], XB[W], YA[H], YB[H];  // an LED's cells, the nearer weighed three and the other one
static uint8_t GR[N];        // the talc's grain
static int32_t TP[256];      // the talc's colour over the dark water, 0xRRGGBB
static int32_t GF[256];      // the talc a LED shows for each grain value, this frame
static int32_t R[GW];        // a row of cells' talc, two rows weighed three and one
static bool tablesBuilt = false;
static int16_t* C = nullptr;   // camphor on the surface
static int16_t* S = nullptr;   // soap
static int16_t* SD = nullptr;  // how far inside the vessel a cell is, Q4 LEDs, negative inside
static int16_t* B = nullptr;   // how bright the talc of a cell shows; in a step, the camphor and soap together
static int16_t* NM = nullptr;  // which of a cell's four neighbours are water: left, right, up, down
static uint8_t* M = nullptr;   // what a LED shows: 0 water, 1 the vessel's rim, 2 the table
static int32_t* P = nullptr;   // talc
static int32_t* T = nullptr;

static int32_t X[NB], Y[NB];  // where the boat is, LEDs Q8
static int32_t HD[NB], HW[NB];  // which way it points, Q8 of 4096 to the turn, and how fast that turns
static int32_t V[NB];   // how fast it goes, LEDs Q8 a tick
static int32_t LD[NB];  // the camphor left in it, Q8

static int32_t init = 0, acc = 0, nb = 0, sdk = 9999, off = 0;
static int32_t soap = 0, sx = 0, sy = 0, sdrip = 0, smax = 0;
static int32_t sc = 0;  // how much of its talc each cell gains or loses this step, of 65536
static uint32_t tk = 0, rs = 1;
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
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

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

static inline uint32_t hash2(int32_t a, int32_t b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static void tables() {
  if (tablesBuilt) return;
  if (!C) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)GN * 2 * 5 + (size_t)GN * 4 * 2 + (size_t)N);
    if (!m) return;
    C = (int16_t*)m;
    S = C + GN;
    SD = S + GN;
    B = SD + GN;
    NM = B + GN;
    P = (int32_t*)(NM + GN);
    T = P + GN;
    M = (uint8_t*)(T + GN);
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // an LED's cells: of the two columns round its middle, the nearer weighs three and the other one,
  // and the same for rows, so four cells give an LED its value in sixteenths
  for (int32_t x = 0; x < W; x++) {
    const int32_t i = x >> 1;
    XA[x] = (int16_t)i;
    XB[x] = (int16_t)(x & 1 ? (i < GW - 1 ? i + 1 : i) : i > 0 ? i - 1 : 0);
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t j = y >> 1;
    YA[y] = (int16_t)(j * GW);
    YB[y] = (int16_t)((y & 1 ? (j < GH - 1 ? j + 1 : j) : j > 0 ? j - 1 : 0) * GW);
  }
  // the talc's grain: a value a LED, 0 to 255, from two hashed lattices of two LEDs offset by one
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t a = (int32_t)(hash2(x >> 1, y >> 1) & 255), b = (int32_t)(hash2(((x + 1) >> 1) + 97, ((y + 1) >> 1) + 31) & 255);
      GR[y * W + x] = (uint8_t)((a + b) >> 1);
    }
  // the talc's colour over the dark water by how much a LED shows, 0 bare water to 255 a heaped bank,
  // as 0xRRGGBB
  static const int32_t K[16] = {0, 30, 30, 26, 70, 120, 112, 92, 190, 196, 184, 152, 255, 250, 244, 226};
  static const int32_t WC[3] = {6, 24, 40};
  for (int32_t k = 0; k < 3; k++) {
    const int32_t a = K[k * 4], b = K[k * 4 + 4];
    for (int32_t v = a; v <= b; v++) {
      const int32_t al = v > 80 ? 256 : v * 3 + 16;
      int32_t rgb = 0;
      for (int32_t c = 0; c < 3; c++) {
        const int32_t p = K[k * 4 + 1 + c], q = K[k * 4 + 5 + c];
        const int32_t t = p + (q - p) * (v - a) / (b - a);
        rgb = (rgb << 8) | (WC[c] + (((t - WC[c]) * al) >> 8));
      }
      TP[v] = rgb;
    }
  }
  memset(C, 0, (size_t)GN * 2 * 5 + (size_t)GN * 4 * 2);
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

// the signed distance from a point (Q4 LEDs) to a rounded box round the middle of the panel
static int32_t sdBox(int32_t px, int32_t py, int32_t hx, int32_t hy, int32_t r) {
  const int32_t qx = iabs(px - 512) - (hx - r), qy = iabs(py - 1024) - (hy - r);
  const int32_t ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
  const int32_t m = qx > qy ? qx : qy;
  return isqrt(ox * ox + oy * oy) + (m < 0 ? m : 0) - r;
}

// how far inside the vessel a point is, from its nearest cell, Q4 LEDs
static inline int32_t sdAt(int32_t x, int32_t y) {
  int32_t i = x >> 9, j = y >> 9;
  i = i < 0 ? 0 : i > GW - 1 ? GW - 1 : i;
  j = j < 0 ? 0 : j > GH - 1 ? GH - 1 : j;
  return SD[j * GW + i];
}
// the camphor a boat feels at a point; past the wall the water pulls no harder than spent water
static inline int32_t cAt(int32_t x, int32_t y) {
  int32_t i = x >> 9, j = y >> 9;
  i = i < 0 ? 0 : i > GW - 1 ? GW - 1 : i;
  j = j < 0 ? 0 : j > GH - 1 ? GH - 1 : j;
  const int32_t p = j * GW + i;
  return SD[p] < 0 ? C[p] : CMAX;
}

// a boat put on the water somewhere inside the vessel
static void launch(int32_t b) {
  for (int32_t t = 0; t < 40; t++) {
    const int32_t x = (4 + rndi(57)) << 8, y = (4 + rndi(121)) << 8;
    X[b] = x;
    Y[b] = y;
    if (sdAt(x, y) < -64) break;
  }
  HD[b] = rndi(4096) << 8;
  HW[b] = 0;
  V[b] = 0;
  LD[b] = 160 + rndi(97);
}

// the vessel for the Dish knob: a round dish, a tray that fills the panel, or a ring channel
static void vessel() {
  const int32_t v = k4;
  int32_t hy, ro;
  if (v < 0) {
    hy = 1008 - 512 * -v / 256;
    ro = 160 + 336 * -v / 256;
  } else {
    hy = 1008;
    ro = 160;
  }
  const int32_t ti = v > 40 ? (v - 40) * 256 / 216 : 0;
  const int32_t ix = 272 * ti / 256, iy = 784 * ti / 256;
  if (ti > 0) ro = 160 + 336 * ti / 256;
  for (int32_t j = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++) {
      const int32_t px = (2 * i + 1) * 16, py = (2 * j + 1) * 16;
      int32_t d = sdBox(px, py, 496, hy, ro);
      if (ti > 0) {
        const int32_t e = -sdBox(px, py, ix, iy, ix);
        if (e > d) d = e;
      }
      SD[j * GW + i] = (int16_t)d;
    }
  for (int32_t j = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++) {
      const int32_t p = j * GW + i;
      NM[p] = (int16_t)(SD[p] >= 0 ? 0 : (i > 0 && SD[p - 1] < 0 ? 1 : 0) | (i < GW - 1 && SD[p + 1] < 0 ? 2 : 0) |
                                          (j > 0 && SD[p - GW] < 0 ? 4 : 0) | (j < GH - 1 && SD[p + GW] < 0 ? 8 : 0));
    }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t sd = (3 * (3 * SD[YA[y] + XA[x]] + SD[YA[y] + XB[x]]) + 3 * SD[YB[y] + XA[x]] + SD[YB[y] + XB[x]]) >> 4;
      M[y * W + x] = (uint8_t)(sd >= 16 ? 2 : sd > -16 ? 1 : 0);
    }
  for (int32_t p = 0; p < GN; p++)
    if (SD[p] >= 0) {
      C[p] = 0;
      S[p] = 0;
      P[p] = 0;
    }
  sdk = v;
  // a boat the new wall has left outside is put back on the water
  if (init)
    for (int32_t b = 0; b < NB; b++)
      if (sdAt(X[b], Y[b]) > -48) launch(b);
}

static void boats() {
  const int32_t q0 = at3(QA, k1);
  for (int32_t b = 0; b < nb; b++) {
    const int32_t h = HD[b] >> 8, dx = COS(h), dy = SIN[h];
    const int32_t x = X[b], y = Y[b];
    // the camphor at the stern, at the bow and either side of it
    const int32_t cs = cAt(x - ((dx * 640) >> 14), y - ((dy * 640) >> 14));
    const int32_t cb = cAt(x + ((dx * 896) >> 14), y + ((dy * 896) >> 14));
    const int32_t ax = x + ((dx * 640) >> 14), ay = y + ((dy * 640) >> 14);
    const int32_t cl = cAt(ax + ((dy * 640) >> 14), ay - ((dx * 640) >> 14));
    const int32_t cr = cAt(ax - ((dy * 640) >> 14), ay + ((dx * 640) >> 14));
    // the push: the surface pulls harder on the bow than on the stern, and
    // camphor lowers the pull less the more of it there is already, so a boat
    // in a lane that is spent gets little out of its own piece
    int32_t f = (cs << 10) / (cs + 1024) - (cb << 10) / (cb + 1024);
    if (f < 0) f = 0;
    const int32_t yj = y >> 9 < 0 ? 0 : y >> 9 > GH - 1 ? GH - 1 : y >> 9;
    const int32_t xi = x >> 9 < 0 ? 0 : x >> 9 > GW - 1 ? GW - 1 : x >> 9;
    const int32_t sp = S[yj * GW + xi];
    const int32_t so = sp > 2048 ? 0 : 2048 - sp;
    f = (f * so) >> 11;
    int32_t v = V[b] - ((V[b] + 15) >> 4) + (f >> 6);
    if (v > 90) v = 90;
    V[b] = v;
    // turn away from the side with more camphor, wander a little
    int32_t hw = HW[b] + (((cl - cr) * 3) >> 2) + rndi(801) - 400;
    hw -= hw >> 3;
    // and away from the wall ahead
    const int32_t lx = x + ((dx * 1792) >> 14), ly = y + ((dy * 1792) >> 14);
    const int32_t sa = sdAt(lx, ly);
    if (sa > -80) {
      int32_t i = lx >> 9, j = ly >> 9;
      i = i < 1 ? 1 : i > GW - 2 ? GW - 2 : i;
      j = j < 1 ? 1 : j > GH - 2 ? GH - 2 : j;
      const int32_t nx = SD[j * GW + i + 1] - SD[j * GW + i - 1], ny = SD[(j + 1) * GW + i] - SD[(j - 1) * GW + i];
      const int32_t cr2 = dy * nx - dx * ny;
      const int32_t k = (sa + 80) * 40;
      hw += cr2 > 0 ? k : -k;
    }
    if (hw > 9000) hw = 9000;
    if (hw < -9000) hw = -9000;
    HW[b] = hw;
    HD[b] = (HD[b] + hw) & 1048575;
    int32_t nx = x + ((dx * v) >> 14), ny = y + ((dy * v) >> 14);
    // a boat that touches the wall is pushed back in and loses its way
    const int32_t s0 = sdAt(nx, ny);
    if (s0 > -24) {
      int32_t i = nx >> 9, j = ny >> 9;
      i = i < 1 ? 1 : i > GW - 2 ? GW - 2 : i;
      j = j < 1 ? 1 : j > GH - 2 ? GH - 2 : j;
      const int32_t gx = SD[j * GW + i + 1] - SD[j * GW + i - 1], gy = SD[(j + 1) * GW + i] - SD[(j - 1) * GW + i];
      const int32_t gl = isqrt(gx * gx + gy * gy) + 1;
      nx -= gx * 96 / gl;
      ny -= gy * 96 / gl;
      V[b] = (v * 3) >> 2;
    }
    X[b] = nx < 256 ? 256 : nx > (W - 1) << 8 ? (W - 1) << 8 : nx;
    Y[b] = ny < 256 ? 256 : ny > (H - 1) << 8 ? (H - 1) << 8 : ny;
    // camphor off the stern
    const int32_t ex = X[b] - ((dx * 640) >> 14), ey = Y[b] - ((dy * 640) >> 14);
    int32_t i = ex >> 9, j = ey >> 9;
    i = i < 0 ? 0 : i > GW - 1 ? GW - 1 : i;
    j = j < 0 ? 0 : j > GH - 1 ? GH - 1 : j;
    const int32_t p = j * GW + i;
    if (SD[p] < 0) {
      const int32_t c = C[p] + ((q0 * (64 + LD[b])) >> 8);
      C[p] = (int16_t)(c > CMAX ? CMAX : c);
    }
    // the camphor wears down; a spent boat gets a fresh piece now and then
    if ((int32_t)(tk & 31) == b) {
      if (LD[b] > 24) LD[b]--;
      if (LD[b] < 70 && rndi(64) == 0) LD[b] = 256;
    }
  }
  // boats that meet push each other apart
  for (int32_t a = 0; a < nb; a++)
    for (int32_t b = a + 1; b < nb; b++) {
      const int32_t ddx = X[b] - X[a], ddy = Y[b] - Y[a];
      if (ddx > 1536 || ddx < -1536 || ddy > 1536 || ddy < -1536) continue;
      const int32_t d2 = ddx * ddx + ddy * ddy;
      if (d2 >= 1536 * 1536) continue;
      const int32_t d = isqrt(d2) + 1, o = (1536 - d) >> 1;
      const int32_t px = ddx * o / d, py = ddy * o / d;
      X[a] -= px;
      Y[a] -= py;
      X[b] += px;
      Y[b] += py;
      V[a] = (V[a] * 3) >> 2;
      V[b] = (V[b] * 3) >> 2;
    }
}

// one step of the surface: camphor and soap spread and go, talc runs and fills in
static void field() {
  const int32_t ev = at3(EVA, k3), mo = at3(MOA, k3), hl = at3(HLA, k3), p0 = at3(P0A, k3);
  // camphor
  for (int32_t j = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++) {
      const int32_t p = j * GW + i;
      if (SD[p] >= 0) {
        T[p] = 0;
        continue;
      }
      const int32_t c = C[p], m = NM[p];
      const int32_t l = (m & 1 ? C[p - 1] : c) + (m & 2 ? C[p + 1] : c) + (m & 4 ? C[p - GW] : c) + (m & 8 ? C[p + GW] : c) - 4 * c;
      const int32_t n = c + ((l * 14) >> 8) - ((c * ev) >> 12) - (c > 0 ? 1 : 0);
      T[p] = n < 0 ? 0 : n;
    }
  for (int32_t p = 0; p < GN; p++) C[p] = (int16_t)T[p];
  // soap, while there is any
  if (smax > 0 || sdrip > 0) {
    if (sdrip > 0) {
      for (int32_t dj = -1; dj <= 1; dj++)
        for (int32_t di = -1; di <= 1; di++) {
          const int32_t p = (sy + dj) * GW + sx + di;
          if (SD[p] < 0) S[p] = SMAX;
        }
      sdrip--;
    }
    int32_t mx = 0;
    for (int32_t j = 0; j < GH; j++)
      for (int32_t i = 0; i < GW; i++) {
        const int32_t p = j * GW + i;
        if (SD[p] >= 0) {
          T[p] = 0;
          continue;
        }
        const int32_t c = S[p], m = NM[p];
        const int32_t l = (m & 1 ? S[p - 1] : c) + (m & 2 ? S[p + 1] : c) + (m & 4 ? S[p - GW] : c) + (m & 8 ? S[p + GW] : c) - 4 * c;
        int32_t n = c + ((l * 60) >> 8) - (c >> 9) - (c > 0 ? 1 : 0);
        n = n < 0 ? 0 : n;
        T[p] = n;
        if (n > mx) mx = n;
      }
    for (int32_t p = 0; p < GN; p++) S[p] = (int16_t)T[p];
    smax = mx;
  }
  // the camphor and soap together, for the talc
  int16_t* G = B;
  if (smax > 0)
    for (int32_t p = 0; p < GN; p++) G[p] = (int16_t)(C[p] + S[p]);
  else
    memcpy(G, C, (size_t)GN * 2);
  // the talc runs down the slope of camphor and soap
  memset(T, 0, (size_t)GN * 4);
  for (int32_t j = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++) {
      const int32_t p = j * GW + i;
      const int32_t pv = P[p];
      if (pv == 0 || SD[p] >= 0) {
        T[p] += pv;
        continue;
      }
      const int32_t g = G[p], m = NM[p];
      const int32_t gl = m & 1 ? G[p - 1] : g;
      const int32_t gr = m & 2 ? G[p + 1] : g;
      const int32_t gu = m & 4 ? G[p - GW] : g;
      const int32_t gd = m & 8 ? G[p + GW] : g;
      const int32_t fx = ((gl - gr) * mo) >> 12, fy = ((gu - gd) * mo) >> 12;
      // what leaves, of 256, toward the cells with less camphor and soap; at most two fifths each way
      int32_t ax = iabs(fx), ay = iabs(fy);
      if (ax > 100) ax = 100;
      if (ay > 100) ay = 100;
      if (ax > 0 && !(m & (fx > 0 ? 2 : 1))) ax = 0;
      if (ay > 0 && !(m & (fy > 0 ? 8 : 4))) ay = 0;
      const int32_t ox = (pv * ax) >> 8, oy = (pv * ay) >> 8;
      T[p] += pv - ox - oy;
      if (ox) T[fx > 0 ? p + 1 : p - 1] += ox;
      if (oy) T[fy > 0 ? p + GW : p - GW] += oy;
    }
  // the cells pass talc between them where the surface is clean, the more the more talc there is
  // on either side, so a wake fills in from its banks with an edge instead of greying all over;
  // a cell's talc is settled once it has traded with the cells right and below, and the dusting
  // keeps its amount: what the steps gain or lose to rounding, or the Talc knob asks for, is made up
  // by a share of each cell's own talc, so a bare wake stays bare
  const int32_t ip = 65536 / p0;
  int32_t tot = 0, wn = 0;
  for (int32_t p = 0; p < GN; p++) {
    if (SD[p] >= 0) {
      P[p] = 0;
      continue;
    }
    const int32_t g = G[p], mm = NM[p];
    if (mm & 2) {
      const int32_t m = g > G[p + 1] ? g : G[p + 1];
      if (m < 1024) {
        int32_t fc = ((T[p] + T[p + 1]) * ip) >> 9;
        if (fc > 768) fc = 768;
        const int32_t f = ((((T[p] - T[p + 1]) * ((hl * (1024 - m)) >> 10)) >> 6) * fc + 8192) >> 14;
        T[p] -= f;
        T[p + 1] += f;
      }
    }
    if (mm & 8) {
      const int32_t m = g > G[p + GW] ? g : G[p + GW];
      if (m < 1024) {
        int32_t fc = ((T[p] + T[p + GW]) * ip) >> 9;
        if (fc > 768) fc = 768;
        const int32_t f = ((((T[p] - T[p + GW]) * ((hl * (1024 - m)) >> 10)) >> 6) * fc + 8192) >> 14;
        T[p] -= f;
        T[p + GW] += f;
      }
    }
    const int32_t v = T[p] + ((T[p] * sc + 32768) >> 16);
    P[p] = v;
    tot += v;
    wn++;
  }
  const int32_t want = p0 * wn, e = want - tot;
  const int32_t d = e * 64 / ((want >> 10) + 1);
  sc = d > 128 ? 128 : d < -128 ? -128 : d;
  // how bright each cell's talc shows, lit from the upper left
  for (int32_t j = 0; j < GH; j++)
    for (int32_t i = 0; i < GW; i++) {
      const int32_t p = j * GW + i;
      const int32_t a = i > 0 && j > 0 ? P[p - GW - 1] : P[p];
      const int32_t c = i < GW - 1 && j < GH - 1 ? P[p + GW + 1] : P[p];
      int32_t e = ((a - c) * 3) >> 3;
      if (e > 90) e = 90;
      if (e < -90) e = -90;
      const int32_t v = P[p] + e;
      B[p] = (int16_t)(v < 0 ? 0 : v > 4095 ? 4095 : v);
    }
}

static void tick() {
  boats();
  if ((tk & 1) == 0) {
    // now and then a drop of soap touches the water
    if (--soap <= 0) {
      soap = 2100 + rndi(2700);
      for (int32_t t = 0; t < 20; t++) {
        const int32_t i = 3 + rndi(GW - 6), j = 4 + rndi(GH - 8);
        if (SD[j * GW + i] < -96) {
          sx = i;
          sy = j;
          sdrip = 45;
          break;
        }
      }
    }
    field();
  }
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &camphorK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &boatsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &talcK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dishK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !C) return;
  k1 = knob256(camphorK, -256, 256);
  k2 = knob256(boatsK, 0, 1024);
  k3 = knob256(talcK, -256, 256);
  k4 = knob256(dishK, -256, 256);
  const int32_t n = NBT[(k2 + 128) >> 8];
  if (k4 != sdk) vessel();
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    const int32_t p0 = at3(P0A, k3);
    for (int32_t p = 0; p < GN; p++) P[p] = SD[p] < 0 ? p0 : 0;
    sc = 0;
    for (int32_t b = 0; b < NB; b++) launch(b);
    nb = n;
    soap = 1200 + rndi(1200);
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  if (n != nb) {
    for (int32_t b = nb; b < n; b++) launch(b);
    nb = n;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// what a LED shows under the boats: talc on the water, the vessel's rim or the table, as 0xRRGGBB
static inline int32_t ground(int32_t x, int32_t y) {
  const int32_t p = y * W + x, m = M[p];
  if (m == 0) {
    const int32_t ra = YA[y], rb = YB[y], a = XA[x], b = XB[x];
    const int32_t v = (3 * (3 * B[ra + a] + B[ra + b]) + 3 * B[rb + a] + B[rb + b]) >> 4;
    int32_t d = ((v * GF[GR[p]]) >> 8) - off;
    d = d < 0 ? 0 : d > 255 ? 255 : d;
    return TP[d];
  }
  // the vessel's rim catches the lamp; the table is darker away from it
  if (m == 1) {
    const int32_t t = 130 - ((x + y) >> 1);
    return (t << 16) | ((t + 4) << 8) | (t + 10);
  }
  const int32_t t = 14 - ((x + y) >> 4);
  return ((t + 4) << 16) | ((t + 2) << 8) | t;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !C || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the talc a LED shows for each grain value: the cell's talc over an even dusting, more or less
  // by the grain, less what it takes to show at all
  const int32_t inv = 65536 / at3(P0A, k3), gc = at3(GCA, k3);
  off = at3(OFA, k3);
  for (int32_t g = 0; g < 256; g++) GF[g] = (inv * (256 + (((g - 128) * gc) >> 7))) >> 8;
  // the same sums ground() makes, a row of cells at a time: each cell's two rows weighed first
  for (int32_t y = 0; y < H; y++) {
    const int32_t ra = YA[y], rb = YB[y];
    for (int32_t i = 0; i < GW; i++) R[i] = 3 * B[ra + i] + B[rb + i];
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      int32_t c;
      if (M[p] == 0) {
        int32_t d = ((((3 * R[XA[x]] + R[XB[x]]) >> 4) * GF[GR[p]]) >> 8) - off;
        d = d < 0 ? 0 : d > 255 ? 255 : d;
        c = TP[d];
      } else
        c = ground(x, y);
      PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
    }
  }
  // the boats, an egg-shaped hull with a white piece of camphor at the stern, its edge blended
  for (int32_t b = 0; b < nb; b++) {
    const int32_t h = HD[b] >> 8, dx = COS(h) >> 6, dy = SIN[h] >> 6;
    const int32_t cx = X[b], cy = Y[b];
    const int32_t c0 = (b % 8) * 3;
    int32_t x0 = (cx >> 8) - 4, x1 = (cx >> 8) + 4, y0 = (cy >> 8) - 4, y1 = (cy >> 8) + 4;
    x0 = x0 < 0 ? 0 : x0;
    y0 = y0 < 0 ? 0 : y0;
    x1 = x1 > W - 1 ? W - 1 : x1;
    y1 = y1 > H - 1 ? H - 1 : y1;
    for (int32_t y = y0; y <= y1; y++)
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t rx = (x << 8) + 128 - cx, ry = (y << 8) + 128 - cy;
        const int32_t u = (rx * dx + ry * dy) >> 8, w = (ry * dx - rx * dy) >> 8;
        // (u/a)^2 + (w/b)^2, Q16: a is 3.3 LEDs to the bow and 2.7 to the stern, b is 1.65
        const int32_t ua = u > 0 ? (u * 78) >> 8 : (u * 95) >> 8, wb = (w * 155) >> 8;
        const int32_t e = ua * ua + wb * wb;
        if (e >= 81920) continue;
        const int32_t al = e <= 49152 ? 256 : (81920 - e) >> 7;
        int32_t r = BC[c0], g = BC[c0 + 1], bl = BC[c0 + 2];
        const int32_t du = u + 400;
        if (du * du + w * w < 300 * 300) {
          r = 250;
          g = 248;
          bl = 240;
        } else {
          // lit from the upper left: the side away from it in shade
          const int32_t lw = (w * (dx + dy) + u * (dy - dx)) >> 8;
          const int32_t sh = 232 - (lw >> 3);
          const int32_t k = sh < 150 ? 150 : sh > 300 ? 300 : sh;
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          bl = (bl * k) >> 8;
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          bl = bl > 255 ? 255 : bl;
        }
        const int32_t c = ground(x, y), c1 = c >> 16, c2 = (c >> 8) & 255, c3 = c & 255;
        PFCanvas::setPixel(x, y, (uint8_t)(c1 + (((r - c1) * al) >> 8)), (uint8_t)(c2 + (((g - c2) * al) >> 8)),
                           (uint8_t)(c3 + (((bl - c3) * al) >> 8)));
      }
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace CamphorBoats
