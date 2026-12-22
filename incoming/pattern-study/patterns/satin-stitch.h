// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Satin Stitch
// Author:  patternflow-lab
// Lineage: original, pattern round 652
// Twin:    incoming/pattern-study/patterns/satin-stitch.js (the JavaScript is the source of truth)
// Round:   652
//
// The device's copy of Satin Stitch, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 116 KB in one piece from the heap: four bytes an LED for whose
// petal it is on, how far along and how far in, two for the rounds of thread behind, one for finding the widest
// gap, and the flowers. PFMem takes PSRAM first. A frame first works out how the threads of each half petal lie
// to the lamp, some 280 of them at the opening and 900 with eleven flowers. Then a row is walked half petal by
// half petal, and an LED costs an addition and five looks into tables. A flower is drawn on the cloth five rows
// a step, sixty steps a second. A leaf takes a step of its own, with two passes over the panel to find where
// there is room, so a frame at 30 a second carries two leaves at most. The needle and its thread are a list of
// short lines laid over each row they cross, and there is no frame buffer. No libm call runs after setup().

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

namespace SatinStitch {
const char* NAME = "Satin Stitch";
const char* const KNOB_LABELS[4] = {"Lay", "Blooms", "Fill", "Floss"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t MG = 11;       // most flowers
constexpr int32_t IDS = 128;     // places in a flower and its leaves, two to a petal

float layK = 0.0f, bloomsK = 2.0f, fillK = 0.0f, flossK = 0.06f;  // where the Lab opens them

// Threads: in the dark, as they are, in the light
constexpr int32_t ND = 10;
static const uint8_t DYE[ND][3][3] = {
    {{78, 0, 14}, {232, 24, 36}, {255, 160, 116}},     // red
    {{84, 16, 0}, {250, 92, 12}, {255, 210, 120}},     // orange
    {{92, 46, 0}, {250, 176, 20}, {255, 246, 170}},    // yellow
    {{0, 44, 30}, {12, 146, 84}, {150, 246, 150}},     // green
    {{0, 34, 66}, {0, 134, 196}, {130, 234, 255}},     // blue
    {{66, 0, 50}, {228, 36, 140}, {255, 170, 222}},    // pink
    {{74, 60, 58}, {214, 198, 186}, {255, 255, 246}},  // cream
    {{34, 8, 78}, {112, 58, 222}, {204, 176, 255}},    // violet
    {{26, 50, 0}, {112, 168, 16}, {226, 252, 130}},    // lime
    {{0, 50, 54}, {0, 160, 150}, {170, 255, 226}},     // teal
};
// what goes together: the outer petals, their tips, the ring inside, the eye
constexpr int32_t NSET = 14;
static const uint8_t SET[NSET][4] = {
    {0, 5, 2, 6}, {1, 2, 7, 2}, {4, 6, 1, 2}, {5, 6, 0, 2}, {7, 5, 1, 2}, {6, 2, 1, 0}, {2, 1, 0, 7}, {9, 6, 5, 2},
    {0, 1, 6, 4}, {4, 9, 5, 2}, {6, 5, 4, 1}, {5, 1, 7, 2}, {1, 0, 6, 9}, {7, 4, 2, 6},
};
static const uint8_t EVERY[8] = {0, 1, 2, 9, 4, 7, 5, 6};
static const uint8_t LEAF[6] = {3, 3, 8, 9, 3, 8};
// The cloth
constexpr int32_t NCL = 4;
static const uint8_t CLOTH[NCL][3] = {{18, 28, 104}, {92, 14, 36}, {66, 20, 88}, {34, 40, 60}};

// Flowers, ring by ring from the middle: from, to, petals, form, colour, tips' colour, where the tips
// begin, how far round it leans on the way out. Never more than 48 petals: the leaves count down from 63
struct Kind {
  int8_t rings;
  int16_t K[4][8];
};
static const Kind KIND[8] = {
    {4, {{0, 52, 6, 4, 3, 3, 0, 0}, {30, 120, 6, 0, 2, 2, 0, 0}, {78, 192, 10, 0, 1, 0, 90, 0}, {130, 256, 12, 0, 0, 1, 170, 0}}},
    {2, {{0, 62, 6, 4, 3, 3, 0, 0}, {46, 256, 10, 1, 0, 1, 150, 0}}},
    {3, {{0, 50, 6, 4, 3, 3, 0, 0}, {36, 128, 8, 2, 2, 2, 0, 0}, {76, 256, 8, 3, 0, 1, 140, 0}}},
    {4, {{0, 40, 6, 4, 3, 3, 0, 0}, {42, 92, 10, 4, 2, 2, 0, 0}, {96, 136, 14, 4, 1, 1, 0, 0}, {130, 256, 16, 2, 0, 1, 180, 0}}},
    {2, {{0, 48, 6, 4, 3, 3, 0, 0}, {36, 256, 8, 1, 0, 1, 130, 420}}},
    {4, {{0, 40, 6, 4, 3, 3, 0, 0}, {28, 116, 8, 2, 1, 1, 0, 0}, {70, 184, 12, 2, 2, 1, 150, 0}, {120, 256, 16, 2, 0, 1, 170, 0}}},
    {3, {{0, 56, 6, 4, 3, 3, 0, 0}, {40, 150, 6, 0, 2, 1, 140, -300}, {90, 256, 10, 1, 0, 1, 150, 300}}},
    {4, {{0, 40, 6, 4, 3, 3, 0, 0}, {42, 104, 10, 4, 0, 0, 0, 0}, {108, 172, 12, 4, 2, 1, 128, 0}, {172, 256, 18, 0, 0, 0, 0, 0}}},
};
static const uint8_t BIG[5] = {0, 5, 3, 7, 6}, MID[8] = {0, 1, 2, 3, 4, 5, 6, 7}, SMALL[4] = {1, 2, 4, 3};
static const int32_t COUNT[5] = {1, 2, 4, 7, 11}, SPAN[5] = {46, 31, 22, 16, 12};
static const int32_t PACE[5] = {15, 13, 10, 7, 5};  // seconds a flower takes, by how many there are

static int16_t SIN[2048];     // Bhaskara's sine, 2048 to the turn, Q14
static int16_t ATN[257];      // the angle whose tangent is i / 256, an eighth of a turn 256
static uint8_t SHEEN[1024];   // how bright a thread is by how it lies to the light, half a turn 1024
static int8_t LEAN[256];      // what sets a thread apart from the next: how it leans
static uint16_t SHINE[256];   // and how bright it is
constexpr int32_t RL = 148;     // a ramp's 128 steps, and its last again for what is brighter
static uint32_t RAMP[ND * RL];
static uint32_t GR[RL];       // the cloth's own thread
static int16_t LIM[5][66];    // how far across its share of the round a petal reaches, by how far out, 256 the whole of it
static int16_t LF[66];        // a leaf's half width along it
static uint32_t warp[2], chalk[2];

struct Cell {
  uint16_t own;       // whose an LED is, 0 nobody's
  uint8_t ord, edge;  // how far along the petal, how far in
};
struct Round {
  uint8_t gd, gr;  // the rounds of thread behind: which way, which round
};
struct Half {  // half a petal
  int32_t fo;
  int16_t fx, fy, fa, fl;  // as it is drawn this frame: across its threads, how it lies to the light, how far it is sewn
  int16_t f1, f2;          // its colours, places in RAMP
  int16_t ia;              // the petal's lie
  int8_t is;               // which half
  int16_t ix, iy;          // its middle, LEDs
  uint8_t c1, c2, tip;
};
// EMPTY waits to be drawn, PETALS and LEAVES are being drawn on the cloth in chalk
enum { EMPTY, PETALS, LEAVES, SEWING, DONE, UNPICKING };
struct Flower {
  int32_t st, x, y, R, nx, ny, nR, kind, ph, set, base, row, nq, leaves, keep, at, all, pace, age, ver;
  int32_t X0[64], Y0[64], A[64], L[64], B[64];  // each petal: its root, its lie, how long and how wide
  int32_t cut[64];                              // and how much of it is left when it has to make way
};
struct Seg {  // a line on the cloth
  int32_t x0, y0, ux, uy, l, h, m;
  uint32_t c;
  int16_t a, b, t, u;  // the LEDs it is looked for in
};
constexpr int32_t MSEG = MG * 10;
static uint8_t* mem = nullptr;
static Cell* CE;
static Round* RO;
static uint8_t* DT;
static Half* HA;
static Flower* G;
static Seg* SG;
static int32_t ns = 0;
static bool tablesBuilt = false;

static int32_t init = 0, acc = 0, n = 0, want = 0, k1 = 0, k3 = 0, k4 = 0;
static int32_t ph = 0;                         // where the lamp is, 1 / 16 of 1 / 2048 of a turn
static int32_t waits = 0, one = 0, cl = 0, bg = 0;
static bool rush = false;                      // the whole cloth is being worked anew, by a needle to every flower
static int32_t rx = 0, ry = 0, rr = 0, rw = 0;  // a flick at the cloth: where, how far it has run, how long until the next
static uint32_t t = 0, rs = 1;

static inline int32_t tdiv(int32_t a, int32_t b) { return a / b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }

// Newton from above, down to the whole number under the root
static int32_t isqrt(uint32_t v) {
  if (!v) return 0;
  uint32_t r = 1u << ((33 - __builtin_clz(v)) >> 1);
  for (;;) {
    const uint32_t q = (r + v / r) >> 1;
    if (q >= r) return (int32_t)r;
    r = q;
  }
}
static inline int32_t hyp(int32_t a, int32_t b) { return isqrt((uint32_t)(a * a) + (uint32_t)(b * b)); }

static inline int32_t hash(int32_t a, int32_t b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1103515245u;
  return (int32_t)((h ^ (h >> 16)) & 255);
}

static int32_t rnd(uint32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 16) % m);
}

static inline int32_t sn(int32_t a) { return SIN[a & 2047]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 512) & 2047]; }

static int32_t atan2i(int32_t y, int32_t x) {
  const int32_t ax = iabs(x), ay = iabs(y);
  if (!ax && !ay) return 0;
  int32_t a = ax >= ay ? ATN[ay * 256 / ax] : 512 - ATN[ax * 256 / ay];
  if (x < 0) a = 1024 - a;
  return (y < 0 ? -a : a) & 2047;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

static int32_t cap(int32_t u, int32_t b) { return u < b ? 256 : isqrt((uint32_t)(65536 - (u - b) * (u - b) * 65536 / ((64 - b) * (64 - b)))); }

static void ramp(const int32_t T[3][3], uint32_t* c) {
  for (int32_t i = 0; i < 128; i++) {
    uint32_t p = 0;
    for (int32_t h = 0; h < 3; h++) {
      const int32_t v = i < 64 ? T[0][h] + (((T[1][h] - T[0][h]) * i) >> 6) : T[1][h] + (((T[2][h] - T[1][h]) * (i - 64)) >> 6);
      p = (p << 8) | (uint32_t)v;
    }
    c[i] = p;
  }
  for (int32_t i = 128; i < RL; i++) c[i] = c[127];
}

static void tables() {
  if (tablesBuilt) return;
  if (!mem) mem = (uint8_t*)PFMem::alloc(sizeof(Flower) * MG + sizeof(Half) * MG * IDS + sizeof(Seg) * MSEG + sizeof(Cell) * N + sizeof(Round) * N + N);
  if (!mem) return;
  uint8_t* m = mem;
  G = (Flower*)m;
  m += sizeof(Flower) * MG;
  HA = (Half*)m;
  m += sizeof(Half) * MG * IDS;
  SG = (Seg*)m;
  m += sizeof(Seg) * MSEG;
  CE = (Cell*)m;
  m += sizeof(Cell) * N;
  RO = (Round*)m;
  m += sizeof(Round) * N;
  DT = m;
  for (int32_t a = 0; a < 2048; a++) {
    const int32_t p = a & 1023, q = p * (1024 - p), v = (int32_t)(65536LL * (q >> 2) / (327680 - (q >> 2)));
    SIN[a] = (int16_t)(a < 1024 ? v : -v);
  }
  for (int32_t i = 0, a = 0; i < 257; i++) {
    while (a < 256 && SIN[a + 1] * 256 <= SIN[a + 513] * i) a++;
    ATN[i] = (int16_t)a;
  }
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t x = SIN[a] >> 6;
    SHEEN[a] = (uint8_t)clip((x * x * x) >> 16, 0, 255);
  }
  for (int32_t i = 0; i < 256; i++) {
    LEAN[i] = (int8_t)(((hash(i, 11) - 128) * 60) >> 7);
    SHINE[i] = (uint16_t)(214 + ((hash(i, 29) * 84) >> 8));
  }
  for (int32_t k = 0; k < ND; k++) {
    int32_t T[3][3];
    for (int32_t i = 0; i < 9; i++) T[i / 3][i % 3] = DYE[k][i / 3][i % 3];
    ramp(T, RAMP + k * RL);
  }
  for (int32_t i = 0; i < 66; i++) {
    const int32_t u = i > 64 ? 64 : i, e = u - 22;
    LIM[0][i] = (int16_t)clip(cap(u, 34), 0, 256);                                                              // round
    LIM[1][i] = (int16_t)clip(u < 38 ? 150 + u * 106 / 38 : cap(u, 38), 0, 256);                                // long
    LIM[2][i] = (int16_t)clip(u < 22 ? 230 + u * 26 / 22 : 256 - e * e * 90 / 1764 - e * 166 / 42, 0, 256);     // pointed
    LIM[3][i] = (int16_t)clip(u < 30 ? 140 + u * 116 / 30 : cap(u, 30), 0, 256);                                // notched
    LIM[4][i] = 250;                                                                                            // a band
    const int32_t v = u < 26 ? u * 32 / 26 : 32 + (u - 26) * 32 / 38;
    LF[i] = (int16_t)isqrt((uint32_t)(SIN[v * 16] * 4));
  }
  tablesBuilt = true;
}

static int32_t tier() {
  for (int32_t i = 0; i < 5; i++)
    if (COUNT[i] == n) return i;
  return 0;
}

// Where the next flower goes: the widest place between the others, and better not half off the panel
static void place(int32_t g) {
  Flower& o = G[g];
  const bool one1 = n == 1;
  const int32_t wide = SPAN[tier()] * (210 + rnd(80));
  int32_t best = -(1 << 20);
  for (int32_t i = 0; i < 48; i++) {
    const int32_t x = one1 ? (24 + rnd(16)) * 256 : rnd(W * 256);
    const int32_t y = one1 ? (44 + rnd(40)) * 256 : rnd(H * 256);
    int32_t r = wide, e = x < W * 128 ? x : W * 256 - x;
    if (y < e) e = y;
    if (H * 256 - y < e) e = H * 256 - y;
    for (int32_t k = 0; k < n; k++) {
      const Flower& v = G[k];
      if (k == g || !v.R) continue;
      const int32_t d = hyp(x - v.x, y - v.y) - v.R;
      if (d < r) r = d;
    }
    const int32_t w = r - (e * 2 < wide ? (wide - e * 2) >> 2 : 0);
    if (w > best) {
      best = w;
      o.nx = x;
      o.ny = y;
      o.nR = clip(r, 1100, wide);
    }
  }
}

static void plan(int32_t g) {
  Flower& o = G[g];
  if (!o.R) {
    if (!o.nR) place(g);
    o.x = o.nx;
    o.y = o.ny;
    o.R = o.nR;
    o.nR = 0;
  }
  const bool big = o.R > 28 * 256, mid = o.R > 14 * 256;
  const uint8_t* list = big ? BIG : mid ? MID : SMALL;
  const int32_t was = o.kind;
  for (int32_t i = 0; i < 4; i++) {
    o.kind = list[rnd(big ? 5 : mid ? 8 : 4)];
    if (o.kind != was) break;
  }
  for (int32_t i = 0; i < 8; i++) {
    o.set = rnd(NSET);
    bool ok = true;
    for (int32_t j = 0; j < n; j++)
      if (j != g && G[j].st != EMPTY && SET[G[j].set][0] == SET[o.set][0]) ok = false;
    if (ok) break;
  }
  o.ph = rnd(2048);
  o.base = rnd(1024);
  o.ver = rnd(256);
  o.row = clip((o.y - o.R) >> 8, 0, H);
  int32_t q = 0, all = 0;
  const Kind& kd = KIND[o.kind];
  const uint8_t* C = SET[o.set];
  for (int32_t r = 0; r < kd.rings; r++) {
    const int16_t* K = kd.K[r];
    const int32_t ri = K[0], ro = K[1], num = K[2], form = K[3], lean = K[7];
    for (int32_t k = 0; k < num; k++, q++) {
      const int32_t w = ((ri + ro) * lean) >> 9, a0 = o.ph + r * 60 + k * 2048 / num, A = (a0 + w) & 2047, m = (((ri + ro) >> 1) * o.R) >> 8;
      const int32_t S = (a0 + ((ri * lean) >> 8)) & 2047, i0 = (ri * o.R) >> 8;
      o.A[q] = (A + tdiv(lean, 2)) & 2047;
      o.L[q] = ((ro - ri) * o.R) >> 8;
      o.B[q] = clip(m * 3217 / (1024 * num), 200, 3000);
      o.X0[q] = o.x + ((i0 * cs(S)) >> 14);
      o.Y0[q] = o.y + ((i0 * sn(S)) >> 14);
      for (int32_t h = 0; h < 2; h++) {
        Half& d = HA[g * IDS + q * 2 + h];
        d.ia = (int16_t)(form == 4 && (r & 1) ? (o.A[q] + 512) & 2047 : o.A[q]);
        d.is = (int8_t)(form == 4 ? 0 : h ? 1 : -1);
        d.ix = (int16_t)((o.x + ((m * cs(A)) >> 14)) >> 8);
        d.iy = (int16_t)((o.y + ((m * sn(A)) >> 14)) >> 8);
        d.c1 = C[K[4]];
        d.c2 = C[K[5]];
        d.tip = (uint8_t)(K[6] ? K[6] : 255);
      }
      all += o.L[q];
    }
  }
  o.at = o.leaves << 8;
  o.nq = q;
  o.all = all;
  o.st = PETALS;
}

// A row of a flower, drawn on the cloth
static void petals(int32_t g, int32_t y) {
  const Flower& o = G[g];
  const Kind& kd = KIND[o.kind];
  const int32_t inv = ((1 << 24) / o.R) >> 6, dy = y * 256 + 128 - o.y;
  const int32_t x0 = clip((o.x - o.R) >> 8, 0, W), x1 = clip(((o.x + o.R) >> 8) + 2, 0, W);
  for (int32_t x = x0; x < x1; x++) {
    const int32_t dx = x * 256 + 128 - o.x, r = hyp(dx, dy), rn = (r * inv) >> 10;
    if (rn > 262) continue;
    const int32_t th = atan2i(dy, dx);
    int32_t q0 = 0;
    for (int32_t i = 0; i < kd.rings; i++) {
      const int16_t* K = kd.K[i];
      const int32_t ri = K[0], ro = K[1], num = K[2], form = K[3], lean = K[7];
      if (rn < ri - 6 || rn > ro + 8) {
        q0 += num;
        continue;
      }
      const int32_t len = ((ro - ri) * o.R) >> 8, u = clip(tdiv((rn - ri) * 256, ro - ri), 0, 255);
      const int32_t w = ((th - o.ph - i * 60 - ((rn * lean) >> 8)) & 2047) * num, a = ((w + 1024) & 2047) - 1024;
      const int32_t k = ((w + 1024) >> 11) % num, half = a > 0 ? 1 : 0;
      const int32_t arc = r * 3217 / (1024 * num), v = u >> 2;
      const int16_t* L = LIM[form];
      const int32_t cut = form == 3 ? clip(60 - (iabs(a) >> 2), 0, 60) >> 1 : 0;  // the notch
      const int32_t f = L[v] - (iabs(a) >> 2), dl = iabs(L[v + 1] - L[v > 0 ? v - 1 : 0]);
      const int32_t sl = clip(((dl * arc) >> 8) * 8192 / len, 0, 4000);  // how the side leans, Q8
      int32_t e = tdiv(((f * arc) >> 8) * 256, isqrt((uint32_t)(65536 + sl * sl)));
      const int32_t e2 = ((ro - cut - rn) * o.R) >> 8, e3 = ((rn - ri) * o.R) >> 8;
      if (e2 < e) e = e2;
      if (form == 4 && e3 < e) e = e3;
      if (e > -110) {
        Cell& c = CE[y * W + x];
        if (c.own) break;  // it goes under what is there
        c.own = (uint16_t)(g * IDS + (q0 + k) * 2 + half + 1);
        c.ord = (uint8_t)u;
        c.edge = (uint8_t)clip((e >> 4) + 8, 0, 255);
        break;
      }
      q0 += num;
    }
  }
}

// How far every LED is from the nearest thing on the cloth, thirds of an LED
static int32_t spread() {
  for (int32_t y = 0, p = 0; y < H; y++) {
    int32_t left = 200;
    for (int32_t x = 0; x < W; x++, p++) {
      if (CE[p].own) {
        DT[p] = 0;
        left = 0;
        continue;
      }
      int32_t d = 120;
      if (left + 3 < d) d = left + 3;
      if (y > 0) {
        if (DT[p - W] + 3 < d) d = DT[p - W] + 3;
        if (x > 0 && DT[p - W - 1] + 4 < d) d = DT[p - W - 1] + 4;
        if (x < W - 1 && DT[p - W + 1] + 4 < d) d = DT[p - W + 1] + 4;
      }
      DT[p] = (uint8_t)d;
      left = d;
    }
  }
  int32_t best = 0, at = 0;
  for (int32_t y = H - 1, p = N - 1; y >= 0; y--) {
    int32_t right = 200;
    for (int32_t x = W - 1; x >= 0; x--, p--) {
      int32_t d = DT[p];
      if (!d) {
        right = 0;
        continue;
      }
      if (right + 3 < d) d = right + 3;
      if (y < H - 1) {
        if (DT[p + W] + 3 < d) d = DT[p + W] + 3;
        if (x < W - 1 && DT[p + W + 1] + 4 < d) d = DT[p + W + 1] + 4;
        if (x > 0 && DT[p + W - 1] + 4 < d) d = DT[p + W - 1] + 4;
      }
      DT[p] = (uint8_t)d;
      right = d;
      if (d > best) {
        best = d;
        at = p;
      }
    }
  }
  return best * N + at;
}

static int32_t reach(int32_t x, int32_t y, int32_t a) {
  int32_t l = 0;
  for (; l < 15; l++) {
    const int32_t X = (x * 256 + 128 + (((l + 1) * cs(a)) >> 6)) >> 8, Y = (y * 256 + 128 + (((l + 1) * sn(a)) >> 6)) >> 8;
    if (X < -3 || Y < -3 || X > W + 2 || Y > H + 2) break;
    if (X >= 0 && Y >= 0 && X < W && Y < H && DT[Y * W + X] < 5) break;
  }
  return l;
}

// One leaf, or a berry, in the widest place left. False when there is no more room.
static bool leaf(int32_t g) {
  Flower& o = G[g];
  const int32_t b = spread(), d = b / N, at = b % N, q = 63 - o.leaves;
  if (d < 10 || o.leaves > 15) return false;
  const int32_t x = at & 63, y = at >> 6, out = atan2i(y * 256 - o.y, x * 256 - o.x);
  int32_t A = 0, l1 = 0, l2 = 0, most = -1;
  for (int32_t i = 0; i < 16; i++) {
    const int32_t a = i * 64 + 13, f = reach(x, y, a), k = reach(x, y, a + 1024);
    const int32_t v = (f + k) * (160 + (iabs(cs(a - out)) >> 8));
    if (v > most) {
      most = v;
      A = a;
      l1 = f;
      l2 = k;
    }
  }
  if (cs(A - out) < 0) {
    A += 1024;
    const int32_t f = l1;
    l1 = l2;
    l2 = f;
  }
  const int32_t L = (l1 + l2) * 256 + 128;
  int32_t w = clip(d * 76, 300, 1500);
  if (w * 3 > L) w = L / 3;
  const bool berry = l1 + l2 < 7;
  o.leaves++;
  o.A[q] = berry ? 0 : A & 2047;
  o.L[q] = berry ? clip(d * 150 - 60, 500, 1700) : L;
  o.B[q] = berry ? o.L[q] >> 1 : w;
  o.cut[q] = 256;
  o.X0[q] = x * 256 + 128 - (berry ? o.L[q] >> 1 : (l2 * cs(A)) >> 6);
  o.Y0[q] = y * 256 + 128 - (berry ? 0 : (l2 * sn(A)) >> 6);
  o.all += o.L[q];
  const int32_t c = berry ? SET[o.set][rnd(4)] : LEAF[rnd(6)];
  const int32_t c2 = berry ? c : LEAF[rnd(6)];
  for (int32_t h = 0; h < 2; h++) {
    Half& e = HA[g * IDS + q * 2 + h];
    e.ia = (int16_t)(berry ? rnd(2048) : A & 2047);
    e.is = (int8_t)(berry ? 0 : h ? 1 : -1);
    e.ix = (int16_t)x;
    e.iy = (int16_t)y;
    e.c1 = (uint8_t)c;
    e.c2 = (uint8_t)c2;
    e.tip = berry ? 255 : 170;
  }
  const int32_t ca = cs(A), sa = sn(A), R = berry ? o.B[q] : (L >> 1) + 256;
  const int32_t cx = berry ? x * 256 + 128 : o.X0[q] + ((L * ca) >> 15), cy = berry ? y * 256 + 128 : o.Y0[q] + ((L * sa) >> 15);
  const int32_t y1 = clip(((cy + R) >> 8) + 2, 0, H), x1 = clip(((cx + R) >> 8) + 2, 0, W);
  for (int32_t Y = clip((cy - R) >> 8, 0, H); Y < y1; Y++)
    for (int32_t X = clip((cx - R) >> 8, 0, W); X < x1; X++) {
      int32_t e, u, half = 0;
      if (berry) {
        const int32_t dx = X * 256 + 128 - cx;
        e = R - hyp(dx, Y * 256 + 128 - cy);
        u = clip(tdiv((dx + R) * 128, R), 0, 255);
      } else {
        const int32_t dx = X * 256 + 128 - o.X0[q], dy = Y * 256 + 128 - o.Y0[q];
        const int32_t l = (dx * ca + dy * sa) >> 14, v = (dy * ca - dx * sa) >> 14;
        if (l < -60 || l > L + 60) continue;
        u = clip(tdiv(l * 256, L), 0, 255);
        e = ((w * LF[u >> 2]) >> 8) - iabs(v);
        half = v > 0 ? 1 : 0;
        if (w > 520 && iabs(v) - 40 < e) e = iabs(v) - 40;  // the crease
      }
      Cell& p = CE[Y * W + X];
      if (e <= -110 || (p.own && p.edge >= (e >> 4) + 8)) continue;
      p.own = (uint16_t)(g * IDS + q * 2 + half + 1);
      p.ord = (uint8_t)u;
      p.edge = (uint8_t)clip((e >> 4) + 8, 0, 255);
    }
  return true;
}

// The rounds of thread behind, a row at a time: about the nearest flower
static void behind(int32_t y) {
  for (int32_t x = 0; x < W; x++) {
    int32_t d = 1 << 20, bx = 0, by = 0;
    for (int32_t i = 0; i < n; i++) {
      const Flower& o = G[i];
      if (o.st == EMPTY) continue;
      const int32_t dx = x * 256 + 128 - o.x, dy = y * 256 + 128 - o.y, ax = iabs(dx), ay = iabs(dy);
      if ((ax > ay ? ax : ay) - o.R >= d) continue;  // the root would only be larger
      const int32_t v = hyp(dx, dy) - o.R;
      if (v < d) {
        d = v;
        bx = dx;
        by = dy;
      }
    }
    Round& r = RO[y * W + x];
    r.gd = (uint8_t)(((atan2i(by, bx) + 512) & 1023) >> 2);
    r.gr = (uint8_t)(d < 0 ? 0 : clip(d / 330 + 1, 1, 255));
  }
}

// The leaves of the others that stand where a flower is going to come up
static void makeWay(int32_t g) {
  const Flower& o = G[g];
  for (int32_t k = 0; k < n; k++) {
    Flower& v = G[k];
    if (k == g || v.st < SEWING) continue;
    for (int32_t q = 64 - v.leaves; q < 64; q++) {
      const Half& d = HA[k * IDS + q * 2];
      if (v.cut[q] == 256 && hyp(d.ix * 256 - o.nx, d.iy * 256 - o.ny) < o.nR + (v.L[q] >> 3)) v.cut[q] = 255;
    }
  }
}

// Off the cloth: a flower, and its leaves unless they are to stay
static void clear(int32_t g, bool keep) {
  for (int32_t p = 0; p < N; p++) {
    const int32_t id = CE[p].own - 1;
    if (id >= 0 && id >> 7 == g && (!keep || (id & 127) < 96)) CE[p].own = 0;
  }
}

// A leaf that makes way, and when it is gone
static void shrink(int32_t g) {
  Flower& o = G[g];
  for (int32_t q = 64 - o.leaves; q < 64; q++) {
    if (o.cut[q] > 255 || !o.cut[q]) continue;
    o.cut[q] -= 5;
    if (o.cut[q] > 0) continue;
    o.cut[q] = 0;
    const int32_t id = g * IDS + q * 2 + 1;
    for (int32_t p = 0; p < N; p++)
      if (CE[p].own == id || CE[p].own == id + 1) CE[p].own = 0;
  }
}

// How many rounds of thread there are about a flower, and whether they lie over a leaf
static inline int32_t reachOf() { return k3 > 0 ? (k3 * k3 * 26) >> 16 : 0; }
static bool under(int32_t g, int32_t q) {
  const Half& h = HA[g * IDS + q * 2];
  return q > 47 && reachOf() > 0 && RO[h.iy * W + h.ix].gr <= reachOf();
}

static void ready(int32_t g) {
  Flower& o = G[g];
  o.st = SEWING;
  waits = PACE[tier()] * 75 / 2;  // where there are several the next is pulled out while this one is finished
  o.pace = o.all / (rush ? 130 : PACE[tier()] * 60) + 1;
}

// What is worked when: the leaves first, then the flower from its eye out
static inline int32_t nth(const Flower& o, int32_t i) { return i < o.leaves ? 63 - i : i - o.leaves; }
static inline int32_t whole(const Flower& o) { return (o.nq + o.leaves) << 8; }

// Along the petals by so much thread, a petal 256 whatever its length. Leaves go more quickly, and what nobody will see at once
static bool sew(int32_t g, int32_t by) {
  Flower& o = G[g];
  if (by > 0) {
    if (o.at >= whole(o)) return false;
    const int32_t q = nth(o, o.at >> 8);
    o.at += clip(by * (under(g, q) ? 2048 : q > 47 ? 640 : 256) / o.L[q], 1, 256);
    if (o.at < whole(o)) return true;
    o.at = whole(o);
    return false;
  }
  const int32_t end = o.keep ? o.leaves << 8 : 0;
  if (o.at <= end) return false;
  o.at -= clip(-by * 256 / o.L[nth(o, (o.at - 1) >> 8)], 1, 256);
  if (o.at < end) o.at = end;
  return o.at > end;
}

static void tick() {
  t++;
  ph = (ph + 40 + ((sn((int32_t)(t * 13u / 7u)) * 17 + sn((int32_t)(t * 13u / 11u)) * 14) >> 14)) & 32767;
  // now and then something flicks the cloth, and a ripple runs out across it
  if (--rw < 0) {
    rx = rnd(W);
    ry = rnd(H);
    rr = 1;
    rw = 1500 + rnd(1500);
  } else if (rr) {
    rr = rr > 1500 ? 0 : rr + 9;
  }
  bool busy = false;  // one is drawn on the cloth at a time
  const bool hurry = want != n;
  int32_t low = DONE;  // how far the one furthest behind is
  for (int32_t g = 0; g < n; g++)
    if (G[g].st < low) low = G[g].st;
  if (rush && low == DONE) {
    rush = false;
    waits = 200 + 1200 / n;
    for (int32_t g = 0; g < n; g++) G[g].age = 880 - g * 60;
  }
  for (int32_t g = 0; g < n; g++) {
    Flower& o = G[g];
    shrink(g);
    if (o.st == EMPTY) {
      if (busy || hurry) continue;
      plan(g);
      busy = true;
    } else if (o.st == PETALS) {
      busy = true;
      const int32_t end = clip(((o.y + o.R) >> 8) + 2, 0, H);
      for (int32_t i = 0; i < (rush ? 12 : 5) && o.row < end; i++) petals(g, o.row++);
      if (o.row >= end) o.st = LEAVES;
    } else if (o.st == LEAVES) {
      if (rush && (low < LEAVES || (int32_t)(t % (uint32_t)n) != g)) continue;  // no leaf before every flower has its place
      busy = true;
      if (!leaf(g)) ready(g);
    } else if (o.st == SEWING) {
      if (!sew(g, o.pace)) {
        o.st = DONE;
        o.age = 0;
        if (n < 3) waits = 70 + rnd(60);
      }
    } else if (o.st == UNPICKING) {
      if (!sew(g, -o.pace * 4)) {
        clear(g, o.keep);
        o.st = EMPTY;
        if (!o.keep) o.R = o.leaves = 0;
      }
    } else {
      o.age++;
    }
  }
  if (k3 > 0) {
    behind((bg & 1) * 64 + (bg >> 1));
    bg = (bg + 1) & 127;
  }
  if (hurry) {
    int32_t left = 0;
    for (int32_t g = 0; g < n; g++) {
      Flower& o = G[g];
      if (o.st == EMPTY) {
        if (!o.leaves) continue;
        o.nq = 0;  // only its leaves were left
        o.at = o.leaves << 8;
      }
      left++;
      o.keep = 0;
      const int32_t fast = o.all / 140 + 1;
      if (o.st != UNPICKING || o.pace < fast) o.pace = fast;
      o.st = UNPICKING;
    }
    if (!left) {
      n = want;
      rush = true;
      for (int32_t g = 0; g < MG; g++) G[g].R = G[g].nR = 0;
    }
    return;
  }
  int32_t out = 0;  // what is on the way
  for (int32_t g = 0; g < n; g++)
    if (G[g].st != DONE) out += G[g].st == SEWING ? 1 : 2;
  if (!rush && out <= (n > 2 ? 1 : 0) && --waits < 0) {
    int32_t old = -1;
    for (int32_t g = 0; g < n; g++)
      if (G[g].st == DONE && (old < 0 || G[g].age > G[old].age)) old = g;
    if (old >= 0 && G[old].age > 900) {
      G[old].st = UNPICKING;
      G[old].keep = rnd(4) < (n < 3 ? 3 : 2) ? 1 : 0;  // its leaves stay, and the next flower comes up in the same place
      if (!G[old].keep) {
        place(old);
        makeWay(old);
      }
    }
  }
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &layK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bloomsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fillK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &flossK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(layK, -256, 256);
  k3 = knob256(fillK, -256, 256);
  k4 = knob256(flossK, -256, 256);
  want = COUNT[(knob256(bloomsK, 0, 1024) + 128) >> 8];
  if (!init) {
    rs = (uint32_t)esp_random();
    if (!rs) rs = 1;
    n = want;
    ph = rnd(32768);
    cl = rnd(NCL);
    static const uint8_t ONE[5] = {6, 2, 0, 4, 5};
    one = ONE[rnd(5)];
    int32_t T[3][3];
    for (int32_t h = 0; h < 3; h++) {
      const int32_t v = CLOTH[cl][h];
      T[0][h] = v >> 1;
      T[1][h] = (v * 460) >> 8;
      T[2][h] = clip(v * 2 + 80, 0, 255);
      warp[0] = warp[0] << 8 | (uint32_t)v;
      warp[1] = warp[1] << 8 | (uint32_t)((v * 180) >> 8);
      chalk[0] = chalk[0] << 8 | (uint32_t)(v + (v >> 2) + 26);
      chalk[1] = chalk[1] << 8 | (uint32_t)(v + (v >> 2) + 14);
    }
    ramp(T, GR);
    for (int32_t g = 0; g < n; g++) {
      plan(g);
      while (G[g].row < H) petals(g, G[g].row++);
    }
    for (int32_t g = 0; g < n; g++)
      for (int32_t i = 0; i < 3 && leaf(g); i++) {
      }
    for (int32_t g = 0; g < n; g++) {
      Flower& o = G[g];
      while (leaf(g)) {
      }
      ready(g);
      o.at = whole(o);
      o.st = DONE;
      o.age = 1200 - g * 100;
    }
    // the panel opens with one flower on the way
    if (n > 1) {
      int32_t g = 0;
      for (int32_t i = 1; i < n; i++)
        if (iabs(G[i].y - 15000) + iabs(G[i].x - 8192) < iabs(G[g].y - 15000) + iabs(G[g].x - 8192)) g = i;
      Flower& o = G[g];
      o.st = SEWING;
      o.at = (o.leaves << 8) + o.nq * 170;
    }
    waits = 400;
    rw = 700 + rnd(600);
    for (int32_t y = 0; y < H; y++) behind(y);
    init = 1;
  }
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// A line on the cloth from here to there, LEDs Q8, h either side of it
static void line(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t h, uint32_t c, int32_t m) {
  if (ns >= MSEG) return;
  Seg& s = SG[ns++];
  const int32_t dx = x1 - x0, dy = y1 - y0, l0 = hyp(dx, dy), l = l0 ? l0 : 1, r = h + 256;
  s.x0 = x0;
  s.y0 = y0;
  s.ux = tdiv(dx * 256, l);
  s.uy = tdiv(dy * 256, l);
  s.l = l;
  s.h = h;
  s.c = c;
  s.m = m;
  s.a = (int16_t)clip(((x0 < x1 ? x0 : x1) - r) >> 8, 0, W);
  s.b = (int16_t)clip((((x0 > x1 ? x0 : x1) + r) >> 8) + 1, 0, W);
  s.t = (int16_t)clip(((y0 < y1 ? y0 : y1) - r) >> 8, 0, H);
  s.u = (int16_t)clip((((y0 > y1 ? y0 : y1) + r) >> 8) + 1, 0, H);
}

// what of it crosses a row
static void across(const Seg& s, int32_t y, uint32_t* out) {
  const int32_t Y = y * 256 + 128 - s.y0;
  for (int32_t x = s.a; x < s.b; x++) {
    const int32_t X = x * 256 + 128 - s.x0, w = (X * s.ux + Y * s.uy) >> 8;
    const int32_t e = w < 0 ? -w : w > s.l ? w - s.l : 0, d = iabs(Y * s.ux - X * s.uy) >> 8;
    const int32_t k = (clip(s.h + 128 - (d > e ? d + (e >> 2) : e + (d >> 2)), 0, 256) * s.m) >> 8;
    if (k > 0) {
      const uint32_t o = out[x], K = (uint32_t)k, z = 256u - K;
      out[x] = ((((s.c & 0xff00ffu) * K + (o & 0xff00ffu) * z) >> 8) & 0xff00ffu) | ((((s.c & 0xff00u) * K + (o & 0xff00u) * z) >> 8) & 0xff00u);
    }
  }
}

// The needle at the stitch it is on, and the thread behind it; or, when a flower is pulled out, the thread
// that comes away
static void needle(int32_t g) {
  const Flower& o = G[g];
  const int32_t q = nth(o, o.at >> 8), u = o.at & 255, A = o.A[q], T = (int32_t)(t & 0xffffffu);
  if (under(g, q)) return;
  const uint32_t c = RAMP[HA[g * IDS + q * 2].f1 + 84];
  const int32_t l = (o.L[q] * u) >> 8, wide = (o.B[q] * 200) >> 8;
  const int32_t f = (int32_t)((uint32_t)T * 60u & 2047u);  // two stitches a second and a bit
  const int32_t side = (sn(f) * wide) >> 14;               // across the petal and back
  const int32_t x = o.X0[q] + ((l * cs(A) - side * sn(A)) >> 14), y = o.Y0[q] + ((l * sn(A) + side * cs(A)) >> 14);
  if (o.st == UNPICKING) {
    int32_t px = x, py = y;
    for (int32_t i = 1; i < 9; i++) {
      const int32_t w = (sn(T * 90 - i * 300) * (120 + i * 60)) >> 14;
      const int32_t X = x + i * 900 + w, Y = y - i * 1100 + (w >> 1);
      line(px, py, X, Y, 90, c, 256 - i * 14);
      px = X;
      py = Y;
    }
    return;
  }
  // it leans over the way it goes, dips under and comes up again
  const int32_t up = 128 + (cs(f * 2) >> 7), B = 1700 + ((sn(f + 300) * 90) >> 14), len = 900 + ((2300 * up) >> 8);
  const int32_t ex = x + ((len * cs(B)) >> 14), ey = y + ((len * sn(B)) >> 14);
  line(x + 200, y + 330, ex + 420, ey + 640, 150, 0, 170);
  // the thread hangs from its eye back to the stitch before
  const int32_t bx = x + ((side * sn(A)) >> 13), by = y - ((side * cs(A)) >> 13), sag = 900 + ((sn(f + 900) * 500) >> 14);
  int32_t px = bx, py = by;
  for (int32_t i = 1; i < 7; i++) {
    const int32_t w = (i * (6 - i) * sag) >> 3;
    const int32_t X = bx + tdiv((ex - bx) * i, 6) + (w >> 1), Y = by + tdiv((ey - by) * i, 6) + w;
    line(px, py, X, Y, 110, c, 256);
    px = X;
    py = Y;
  }
  line(x, y, ex, ey, 150, 0xe8f0ffu, 256);
  line(ex - ((cs(B) * 260) >> 14), ey - ((sn(B) * 260) >> 14), ex, ey, 170, 0xffc040u, 256);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the lamp: which way its light runs, and how that turns across the panel
  const int32_t T = (int32_t)(t & 0xffffffu);
  const int32_t lamp = ph >> 4, gx = (sn(T * 9 / 8) * 10) >> 6, gy = (sn(T * 17 / 7 + 700) * 7) >> 6;  // Q8 a LED
  const int32_t flat = k1 < 0 ? -k1 : 0, cross = k1 > 0 ? k1 : 0;
  // the thread: how wide, how far its strands lean, and how round it stands
  const int32_t cord = k4 < -16 ? -k4 : 0, fine = k4 > 24 ? k4 : 0, thin = 223 - ((cord * 128) >> 8);
  int32_t strand[256];  // how each leans, and how bright it is above that
  int32_t round[16];
  for (int32_t i = 0; i < 256; i++) strand[i] = SHINE[i] << 16 | (((LEAN[i] * (256 + (cord >> 1) - ((fine * 220) >> 8))) >> 8) & 1023);
  for (int32_t i = 0; i < 16; i++) round[i] = 256 - (((i * 2 - 15) * (i * 2 - 15) * cord * 230) >> 16);
  for (int32_t g = 0; g < n; g++) {
    const Flower& o = G[g];
    if (o.st == EMPTY) continue;
    const int32_t q0 = o.at >> 8, all = o.nq + o.leaves;
    for (int32_t i = 0; i < all; i++) {
      const bool L = i < o.leaves;
      const int32_t q = nth(o, i);
      int32_t lim = i < q0 ? 256 : i == q0 ? o.at & 255 : 0;
      if (L && o.cut[q] < lim) lim = o.cut[q];
      const int32_t v = hash(q + 77, o.ver), split = 235 - ((235 * flat) >> 8) - (L ? 0 : (235 * cross) >> 8);
      for (int32_t h = 0; h < 2; h++) {
        const int32_t id = g * IDS + q * 2 + h;
        Half& e = HA[id];
        int32_t a = e.ia;
        if (!L) a += ((((o.base + (cross ? (q & 1) * 512 : 0) - a + 512) & 1023) - 512) * (flat + cross)) >> 8;
        a += e.is * split;
        const int32_t x = e.ix, y = e.iy;
        e.fx = (int16_t)((-sn(a) * thin) >> 14);
        e.fy = (int16_t)((cs(a) * thin) >> 14);
        e.fo = (hash(id, o.ver) << 8) - x * e.fx - y * e.fy;
        int32_t A = a - lamp - (((x - 32) * gx + (y - 64) * gy) >> 8) + ((sn(T * 5 + x * 24 + y * 15) * 40) >> 14) + 4096;
        if (rr) {
          const int32_t w = iabs((hyp(x - rx, y - ry) << 3) - rr);
          if (w < 112) A += (112 - w) * 3;
        }
        e.fa = (int16_t)(A & 1023);
        e.fl = (int16_t)lim;
        int32_t c = e.c1, d = e.c2;
        if (k4 < -16 && v <= -k4) {
          c = d = one;
        } else if (k4 > 24 && v <= k4) {
          c = EVERY[(q + o.ver) & 7];
          d = EVERY[(q + o.ver + 1) & 7];
        }
        e.f1 = (int16_t)(c * RL);
        e.f2 = (int16_t)(d * RL);
      }
    }
  }
  ns = 0;
  for (int32_t g = 0; g < n; g++) {
    const Flower& o = G[g];
    if ((o.st == SEWING || o.st == UNPICKING) && o.at < whole(o)) needle(g);
  }
  const int32_t some = 256 + k3, inside = k3 < 0 ? 26 + ((((some * some) >> 8) * some * 110) >> 16) : 256, rounds = reachOf();
  uint32_t out[W];  // a row
  for (int32_t y = 0; y < H; y++) {
    const Cell* C = CE + y * W;
    const uint32_t w0 = warp[y & 1], w1 = warp[~y & 1];
    for (int32_t x = 0; x < W; x += 2) {
      out[x] = w0;
      out[x + 1] = w1;
    }
    if (rounds) {
      const Round* R = RO + y * W;
      int32_t s = (y - 64) * gy - 32 * gx;
      for (int32_t x = 0; x < W; x++, s += gx) {
        const int32_t gr = R[x].gr;
        if (!gr || gr > rounds) continue;
        const int32_t j = (gr * 37) & 255;
        out[x] = GR[(SHEEN[(R[x].gd * 4 + LEAN[j] - lamp - (s >> 8)) & 1023] * SHINE[j]) >> 9];
      }
    }
    // half petal by half petal along the row
    for (int32_t x = 0; x < W;) {
      const int32_t own = C[x].own;
      if (!own) {
        x++;
        continue;
      }
      if (rounds && ((own - 1) & 127) >= 96) {  // a leaf, where the rounds don't lie over it
        if (RO[y * W + x].gr <= rounds) {
          x++;
          continue;
        }
      }
      const Half& h = HA[own - 1];
      const int32_t fx = h.fx, fa = h.fa, fl = h.fl, tip = h.tip;
      const uint32_t *r1 = RAMP + h.f1, *r2 = RAMP + h.f2;
      int32_t b = x * fx + y * h.fy + h.fo;
      do {
        const int32_t e = C[x].edge, u = C[x].ord;
        if (u < fl) {
          if (e > 2 && e <= inside) {
            const int32_t j = (b >> 8) & 255, s = strand[j];
            int32_t v = (SHEEN[(fa + s) & 1023] * (s >> 16)) >> 9;
            if (cord) v = (v * round[(b >> 4) & 15]) >> 8;
            const uint32_t w = (u + LEAN[j] > tip ? r2 : r1)[v];
            if (e >= 18) {
              out[x] = w;
            } else {
              const uint32_t c = out[x], K = (uint32_t)(e - 2) * 16, z = 128u - (K >> 1);
              out[x] = ((((w & 0xff00ffu) * K + (c & 0xff00ffu) * z) >> 8) & 0xff00ffu) | ((((w & 0xff00u) * K + (c & 0xff00u) * z) >> 8) & 0xff00u);
            }
          } else if (e <= inside) {
            out[x] = ((out[x] >> 1) & 0x7f7f7fu);
          }
        } else if (fl < 256 && e > 11) {
          out[x] = chalk[(x ^ y) & 1];
        }
        x++;
        b += fx;
      } while (x < W && C[x].own == own && !(rounds && ((own - 1) & 127) >= 96));
    }
    for (int32_t i = 0; i < ns; i++)
      if (y >= SG[i].t && y < SG[i].u) across(SG[i], y, out);
    for (int32_t x = 0; x < W; x++) {
      const uint32_t v = out[x];
      PFCanvas::setPixel(x, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
    }
  }
  PFCanvas::present();
}
}  // namespace SatinStitch
