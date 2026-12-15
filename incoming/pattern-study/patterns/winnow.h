// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Winnow
// Author:  patternflow-lab
// Lineage: winnowing, the old threshing-floor way of separating grain from chaff in a wind; the fixed-point drag model, the heaps and the drawing original, pattern round 343
// Twin:    incoming/pattern-study/patterns/winnow.js (the JavaScript is the source of truth)
//
// The device's copy of Winnow, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The world is integer arithmetic stepped 64 times a second: at most
// 380 particles, each a wind lookup (three reads of a 1024-step sine), a drag
// and a gravity step and a landing test against 64 column heights, and a
// toppling pass over the 64 columns. A frame is the 64 by 128 picture built
// in a 24 KB buffer from PFMem: sky rows from a table, the glow as the product
// of a column curve and a row curve, the heaps column by column, and every
// particle as one to five soft boxes of up to 4 by 4 LED. No libm call runs
// after setup() (nor in it), nothing is
// allocated after it, and the statics come to about 11 KB. The first update
// runs the world 125 s ahead in steps of an eighth of a second, once, so the
// heaps are already standing. The clocks are 32-bit integers that wrap by
// themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Winnow {
const char* NAME = "Winnow";
const char* const KNOB_LABELS[4] = {"Mix", "Gust", "Fan", "Repose"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int GY = 113;  // first row of earth; the heaps stand on it
constexpr int NP = 380;
constexpr int32_t STEP_US = 15625;  // the world runs at 64 steps a second
constexpr int PRE_TICKS = 1000;
constexpr int PRE_SUB = 8;
constexpr int SCOOP_EVERY = 10;
constexpr int QMAX = 12;
constexpr int CAP = 2240;  // 35 LED

// kinds: 0 chaff, 1 grain, 2 husk, 3 grit, 4 clods; the heaps stack bottom to top as 4, 3, 1, 2, 0
static const int DRAG[5] = {288, 58, 154, 13, 5};  // a step, Q12
static const int GRAV[5] = {300, 360, 340, 360, 360};  // Q8 LED/s a step
static const int VOL[5] = {14, 48, 44, 50, 62};  // 1/64 LED of one column a particle
static const int WEIGHT[5] = {40, 26, 16, 12, 8};
static const int WIDTH[5] = {512, 512, 640, 512, 768};  // Q8 LED
static const int TRAIL[5] = {80, 10, 24, 6, 4};  // Q8 seconds of streak
static const int TRAILMAX[5] = {4, 2, 2, 1, 1};
static const int LCOL[15] = {236, 196, 104, 226, 124, 22, 184, 118, 76, 132, 142, 170, 150, 82, 50};
static const int PCOL[15] = {255, 180, 36, 255, 134, 16, 214, 120, 70, 146, 154, 182, 206, 116, 70};
static const int TOPS[5] = {0, 2, 1, 3, 4};  // the top kind of a column, lightest first

// knobs, opening where the Lab opens them
float mix = 0.0f;
float gust = 2.0f;
float fan = 0.0f;
float repose = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
int16_t PROF[128];  // wind by row, Q8
uint8_t SKY[GY * 3];
uint8_t GLX[W];
uint8_t GLY[GY];

int32_t px[NP], py[NP], vx[NP], vy[NP];  // Q10 LED, Q8 LED/s
uint8_t kind[NP], seed[NP];
int n = 0;
uint16_t hk[5 * W];  // height of each kind in each column, 1/64 LED
uint16_t tot[W];
int32_t vol[5];
uint8_t* fb = nullptr;  // the frame being built, 64 by 128 by 3, from PFMem

bool ready = false;
int32_t acc = 0, wait = 300000;
int pend = 0, spd = 256, flip = 0, sc = 0, sk = 0;
int nk = 4, wsum = 96, uq = 1900, gq = 2048, T = 11;
uint32_t p1 = 0x2f1d3a55u, p2 = 0x91c0be07u, p3 = 0x5b7e2c91u, pA = 0x13579bdfu, pB = 0xa0c8e4f1u;
uint32_t tS1 = 0x6a09e667u, tS2 = 0xbb67ae85u, tg = 0x3c6ef372u;

static inline uint32_t hash2(int a, int b) {
  return ((uint32_t)(a + 0x3a1f) * 0x9e3779b1u) ^ ((uint32_t)b + 0x7f4a7c15u) * 0x85ebca6bu;
}

inline void emit() {
  const uint32_t r1 = esp_random(), r2 = esp_random();
  int r = (int)((((r1 >> 16) * (uint32_t)wsum) >> 16));
  int k = 0;
  while (r >= WEIGHT[k]) r -= WEIGHT[k++];
  const int i = n++;
  px[i] = 6144 + (((int)(r2 & 255) - 128) * 16);
  py[i] = 38912 + ((((int)(r2 >> 8) & 255) - 128) * 12);
  vx[i] = ((((int)(r1 & 255) * 7) * spd) >> 8);
  vy[i] = -((9800 + ((int)(r1 >> 8) & 255) * 80) * spd >> 8);
  kind[i] = (uint8_t)k;
  seed[i] = (uint8_t)((r2 >> 16) & 255);
}

// a particle's volume lands on its column and a quarter of it on each neighbour
inline void deposit(int k, int x) {
  const int v = VOL[k], side = v >> 2;
  int c = v;
  if (x > 0) {
    hk[k * W + x - 1] += side;
    tot[x - 1] += side;
    c -= side;
  }
  if (x < W - 1) {
    hk[k * W + x + 1] += side;
    tot[x + 1] += side;
    c -= side;
  }
  hk[k * W + x] += c;
  tot[x] += c;
  vol[k] += v;
}

// every particle for sub steps of the world: wind, drag, gravity, landing
void flight(int sub) {
  const int um0 = uq + (((uq * ((gq * ((SIN[pA >> 22] + SIN[pB >> 22]) >> 1)) >> 14)) * 3) >> 14);
  const int au = ((uq + 512) * gq) >> 12;
  const int av = (au * 3) >> 2;
  const int i1 = (int)(p1 >> 22), i2 = (int)(p2 >> 22), i3 = (int)(p3 >> 22);
  for (int i = 0; i < n; i++) {
    const int k = kind[i];
    const int x6 = px[i] >> 4, y6 = py[i] >> 4;
    int row = y6 >> 6;
    row = row < 0 ? 0 : row > 127 ? 127 : row;
    const int s1 = SIN[(((x6 * 22 + y6 * 7) >> 6) - i1) & 1023];
    const int s2 = SIN[(((x6 * 35 - y6 * 19) >> 6) - i2) & 1023];
    const int s3 = SIN[(((x6 * 14 + y6 * 31) >> 6) - i3) & 1023];
    const int wx = ((um0 * PROF[row]) >> 8) + ((au * (s1 * 5 + s2 * 3)) >> 17);
    const int wy = (av * (s3 * 5 - s2 * 3)) >> 17;
    const int D = ((DRAG[k] * (180 + ((seed[i] * 154) >> 8))) >> 8) * sub;
    int vxi = vx[i], vyi = vy[i];
    vxi += ((wx - vxi) * D + 2048) >> 12;
    vyi += ((wy - vyi) * D + 2048) >> 12;
    vyi += GRAV[k] * sub;
    vx[i] = vxi;
    vy[i] = vyi;
    const int nx = px[i] + ((vxi * sub) >> 4);
    const int ny = py[i] + ((vyi * sub) >> 4);
    px[i] = nx;
    py[i] = ny;
    const int cx = nx >> 10;
    bool gone = false;
    if (cx >= 0 && cx < W && ny >= GY * 1024 - (int)tot[cx] * 16) {
      deposit(k, cx);
      gone = true;
    } else if (nx < -4096 || nx > 72 * 1024 || ny > (GY + 1) * 1024) {
      gone = true;
    }
    if (gone) {
      const int l = --n;
      px[i] = px[l];
      py[i] = py[l];
      vx[i] = vx[l];
      vy[i] = vy[l];
      kind[i] = kind[l];
      seed[i] = seed[l];
      i--;
    }
  }
}

// take up to q from the top of a column
inline void shave(int x, int q) {
  for (int t = 0; t < 5; t++) {
    const int k = TOPS[t];
    const int have = hk[k * W + x];
    if (have == 0) continue;
    const int m = have < q ? have : q;
    hk[k * W + x] -= m;
    tot[x] -= m;
    vol[k] -= m;
    return;
  }
}

void topple() {
  flip ^= 1;
  for (int j = 0; j < W; j++) {
    const int x = flip ? j : W - 1 - j;
    if (tot[x] > CAP) shave(x, ((int)tot[x] - CAP + 1) >> 1);
    for (int s = 0; s < 2; s++) {
      const int d = (s ^ flip) ? 1 : -1;
      const int nb = x + d;
      const bool inside = nb >= 0 && nb < W;
      const int diff = (int)tot[x] - (inside ? (int)tot[nb] : 0);
      if (diff <= T) continue;
      int q = (diff - T + 1) >> 1;
      if (q > QMAX) q = QMAX;
      for (int t = 0; t < 5; t++) {
        const int k = TOPS[t];
        const int have = hk[k * W + x];
        if (have == 0) continue;
        const int m = have < q ? have : q;
        hk[k * W + x] -= m;
        tot[x] -= m;
        if (inside) {
          hk[k * W + nb] += m;
          tot[nb] += m;
        } else {
          vol[k] -= m;
        }
        break;
      }
    }
  }
}

// a bite from the peak of one kind
void scoop(int k) {
  const int V = vol[k];
  if (V < 64) return;
  int xm = 0, best = 0;
  for (int x = 0; x < W; x++) {
    const int h = hk[k * W + x];
    if (h > best) {
      best = h;
      xm = x;
    }
  }
  const int bite = ((V * (260 - T)) >> 13) + 1;
  for (int s = -1; s <= 1; s++) {
    const int x = xm + s;
    if (x < 0 || x >= W) continue;
    int take = s == 0 ? bite >> 1 : bite >> 2;
    const int have = hk[k * W + x];
    if (take > have) take = have;
    hk[k * W + x] -= take;
    tot[x] -= take;
    vol[k] -= take;
  }
}

// the world for sub steps of 1/64 s
void tick(int sub) {
  const uint32_t us = (uint32_t)sub * (uint32_t)STEP_US;
  const uint32_t s32 = (uint32_t)sub;
  p1 += (uint32_t)(uq + 256) * 22u * 256u * s32;
  p2 += (uint32_t)(uq + 256) * 35u * 256u * s32;
  p3 += (uint32_t)(uq + 256) * 14u * 256u * s32;
  pA += us * 340u;
  pB += us * 193u;
  tS1 += us * 271u;
  tS2 += us * 587u;
  tg += us * 5640u;

  // a throw
  wait -= (int32_t)us;
  if (pend == 0 && wait <= 0) {
    const int s = (SIN[tS1 >> 22] * 5 + SIN[tS2 >> 22] * 3) >> 3;
    const int sq = 160 + (s >> 7);
    pend = ((20 + ((sq * 70) >> 8)) * wsum) >> 6;
    spd = 200 + (sq >> 2);
    wait = 800000 + (int32_t)(esp_random() >> 16) * 22;
  }
  if (pend > 0) {
    int e = 3 * sub;
    if (e > pend) e = pend;
    pend -= e;
    for (int j = 0; j < e && n < NP; j++) emit();
  }

  flight(sub);
  for (int s = 0; s < sub; s++) {
    topple();
    if (++sc >= SCOOP_EVERY) {
      sc = 0;
      sk = sk == 4 ? 0 : sk + 1;
      scoop(sk);
    }
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int hh = i & 511, t = (hh * (512 - hh)) >> 2;
    const int y = t + ((((t * (t - 16384)) >> 14) * 3686) >> 14);
    SIN[i] = (int16_t)(i < 512 ? y : -y);
  }
  for (int y = 0; y < 128; y++) PROF[y] = (int16_t)(y >= GY ? 192 : 192 + (((GY - y) * 115) / GY));
  {
    static const int S[6][4] = {{0, 10, 8, 44}, {40, 22, 14, 66}, {74, 44, 24, 92}, {96, 84, 40, 110}, {106, 128, 58, 112}, {112, 176, 84, 104}};
    for (int y = 0; y < GY; y++) {
      int s = 0;
      while (s < 4 && y > S[s + 1][0]) s++;
      const int span = S[s + 1][0] - S[s][0], d = y - S[s][0];
      for (int c = 0; c < 3; c++) SKY[y * 3 + c] = (uint8_t)(S[s][c + 1] + (((S[s + 1][c + 1] - S[s][c + 1]) * d) / span));
    }
  }
  for (int x = 0; x < W; x++) {
    const int d = x > 50 ? x - 50 : 50 - x;
    int q = 255 - ((d * d * 255) / 676);
    q = q < 0 ? 0 : q;
    GLX[x] = (uint8_t)((q * q) >> 8);
  }
  for (int y = 0; y < GY; y++) {
    const int d = y > 109 ? y - 109 : 109 - y;
    int q = 255 - ((d * 255) / 44);
    q = q < 0 ? 0 : q;
    GLY[y] = (uint8_t)((q * q) >> 8);
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  n = 0;
  for (int i = 0; i < 5 * W; i++) hk[i] = 0;
  for (int i = 0; i < W; i++) tot[i] = 0;
  for (int i = 0; i < 5; i++) vol[i] = 0;
  ready = false;
  acc = 0;
  wait = 300000;
  pend = 0;
  spd = 256;
  flip = 0;
  sc = 0;
  sk = 0;
  p1 = 0x2f1d3a55u; p2 = 0x91c0be07u; p3 = 0x5b7e2c91u; pA = 0x13579bdfu; pB = 0xa0c8e4f1u;
  tS1 = 0x6a09e667u; tS2 = 0xbb67ae85u; tg = 0x3c6ef372u;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mix, -2.0f, 1.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &gust, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fan, -1.0f, 2.0f, 3.0f / 48.0f);
  PFParams::apply(input, 3, &repose, -1.0f, 1.0f, 2.0f / 48.0f);
  nk = 4 + PFMath::ifloor(mix + 0.5f);
  nk = nk < 2 ? 2 : nk > 5 ? 5 : nk;
  int g = PFMath::ifloor(gust * 1024.0f + 0.5f);
  g = g < 0 ? 0 : g > 4096 ? 4096 : g;
  int fq = PFMath::ifloor((fan + 1.0f) * 1365.3333f + 0.5f);
  fq = fq < 0 ? 0 : fq > 4096 ? 4096 : fq;
  int rq = PFMath::ifloor((repose + 1.0f) * 2048.0f + 0.5f);
  rq = rq < 0 ? 0 : rq > 4096 ? 4096 : rq;
  int ws = 0;
  for (int k = 0; k < nk; k++) ws += WEIGHT[k];
  wsum = ws;
  gq = g;
  uq = 307 + ((fq * 7000) >> 12);
  T = 12 + (((((rq * rq) >> 12) * rq >> 12) * 190) >> 12);

  if (!ready) {
    ready = true;
    for (int i = 0; i < PRE_TICKS; i++) tick(PRE_SUB);
  }

  acc += (int32_t)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= STEP_US && steps < 6) {
    tick(1);
    acc -= STEP_US;
    steps++;
  }
  if (acc > STEP_US) acc = STEP_US;
}

// ---- drawing ---------------------------------------------------------------
// a box wid (Q8 LED) wide centred on cx, cy (Q8 LED), r g b screened (mode 0) or laid over (mode 1) by weight a (Q8)
void stamp(int cx, int cy, int wid, int r, int g, int b, int a, int mode) {
  int ox[4], oy[4];
  const int ax = cx - (wid >> 1), ay = cy - (wid >> 1);
  const int ix = ax >> 8, iy = ay >> 8;
  for (int i = 0; i < 4; i++) {
    int lo = (ix + i) * 256, hi = lo + 256;
    int l = ax > lo ? ax : lo, h = ax + wid < hi ? ax + wid : hi;
    ox[i] = h > l ? h - l : 0;
    lo = (iy + i) * 256;
    hi = lo + 256;
    l = ay > lo ? ay : lo;
    h = ay + wid < hi ? ay + wid : hi;
    oy[i] = h > l ? h - l : 0;
  }
  for (int j = 0; j < 4; j++) {
    const int y = iy + j;
    if (y < 0 || y >= H || oy[j] == 0) continue;
    for (int i = 0; i < 4; i++) {
      const int x = ix + i;
      if (x < 0 || x >= W || ox[i] == 0) continue;
      const int w = (((ox[i] * oy[j]) >> 8) * a) >> 8;
      uint8_t* p = fb + (y * W + x) * 3;
      if (mode == 0) {
        const int cr = (r * w) >> 8, cg = (g * w) >> 8, cb = (b * w) >> 8;
        p[0] = (uint8_t)(p[0] + (((255 - p[0]) * cr) >> 8));
        p[1] = (uint8_t)(p[1] + (((255 - p[1]) * cg) >> 8));
        p[2] = (uint8_t)(p[2] + (((255 - p[2]) * cb) >> 8));
      } else {
        p[0] = (uint8_t)(p[0] + (((r - p[0]) * w) >> 8));
        p[1] = (uint8_t)(p[1] + (((g - p[1]) * w) >> 8));
        p[2] = (uint8_t)(p[2] + (((b - p[2]) * w) >> 8));
      }
    }
  }
}

void drawScene() {
  // sky, glow and earth
  for (int y = 0; y < GY; y++) {
    const int sr = SKY[y * 3], sg = SKY[y * 3 + 1], sb = SKY[y * 3 + 2], gy = GLY[y];
    uint8_t* p = fb + y * W * 3;
    for (int x = 0; x < W; x++) {
      const int gl = (GLX[x] * gy) >> 8;
      const int r = sr + ((100 * gl) >> 8), g = sg + ((52 * gl) >> 8), b = sb + ((10 * gl) >> 8);
      *p++ = (uint8_t)(r > 255 ? 255 : r);
      *p++ = (uint8_t)(g > 255 ? 255 : g);
      *p++ = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the low sun: a half disc on the horizon at the right
  for (int y = 103; y < GY; y++)
    for (int x = 46; x < W; x++) {
      const int d2 = (x - 56) * (x - 56) + (y - GY) * (y - GY);
      if (d2 >= 100) continue;
      int a = (100 - d2) * 6;
      a = a > 150 ? 150 : a;
      uint8_t* p = fb + (y * W + x) * 3;
      p[0] = (uint8_t)(p[0] + (((255 - p[0]) * a) >> 8));
      p[1] = (uint8_t)(p[1] + (((206 - p[1]) * a) >> 8));
      p[2] = (uint8_t)(p[2] + (((120 - p[2]) * a) >> 8));
    }
  for (int y = GY; y < H; y++) {
    const int d = y - GY;
    const int fade = 256 - d * 9;
    uint8_t* p = fb + y * W * 3;
    for (int x = 0; x < W; x++) {
      const uint32_t hh = hash2(x, y);
      int lum = 200 + (int)((hh >> 24) >> 2);
      if (((hh >> 8) & 255) < 7) lum += 70;
      if (d == 0) lum += 90;
      lum = (lum * fade) >> 8;
      *p++ = (uint8_t)((66 * lum) >> 8);
      *p++ = (uint8_t)((44 * lum) >> 8);
      *p++ = (uint8_t)((38 * lum) >> 8);
    }
  }

  // heaps
  for (int x = 0; x < W; x++) {
    const int t = tot[x];
    if (t < 24) continue;
    const int tl = (x > 1 ? tot[x - 2] : 0) + (x > 0 ? tot[x - 1] : 0), tr = (x < W - 1 ? tot[x + 1] : 0) + (x < W - 2 ? tot[x + 2] : 0);
    int sh = 200 + (((tl - tr) * 3) >> 2);
    sh = sh < 90 ? 90 : sh > 330 ? 330 : sh;
    const int rows = (t + 63) >> 6;
    const int b0 = hk[4 * W + x], b1 = b0 + hk[3 * W + x], b2 = b1 + hk[W + x], b3 = b2 + hk[2 * W + x];
    for (int r = 0; r < rows; r++) {
      const uint32_t hh = hash2(x, r);
      int c = r * 64 + 32 + ((int)(hh >> 24) - 128) * 3;
      if (c >= t) c = t - 1;
      const int k = c < b0 ? 4 : c < b1 ? 3 : c < b2 ? 1 : c < b3 ? 2 : 0;
      const int depth = rows - 1 - r;
      int lum = (sh * (200 + (int)((hh >> 16) & 63))) >> 8;
      lum = (lum * (256 - (depth > 12 ? 12 : depth) * 7)) >> 8;
      if (depth < 2) lum += 70 - depth * 30;
      int a = 256;
      if (depth == 0) {
        a = (t - r * 64) * 4;
        a = a > 256 ? 256 : a;
      }
      int cr = (LCOL[k * 3] * lum) >> 8, cg = (LCOL[k * 3 + 1] * lum) >> 8, cb = (LCOL[k * 3 + 2] * lum) >> 8;
      cr = cr > 255 ? 255 : cr;
      cg = cg > 255 ? 255 : cg;
      cb = cb > 255 ? 255 : cb;
      uint8_t* p = fb + ((GY - 1 - r) * W + x) * 3;
      p[0] = (uint8_t)(p[0] + (((cr - p[0]) * a) >> 8));
      p[1] = (uint8_t)(p[1] + (((cg - p[1]) * a) >> 8));
      p[2] = (uint8_t)(p[2] + (((cb - p[2]) * a) >> 8));
    }
  }

  // particles
  const int fr = (acc << 8) / STEP_US;
  const int tgi = (int)(tg >> 22);
  for (int i = 0; i < n; i++) {
    const int k = kind[i];
    const int pvx = vx[i], pvy = vy[i];
    const int ex = (px[i] + ((pvx * fr) >> 12)) >> 2;
    const int ey = (py[i] + ((pvy * fr) >> 12)) >> 2;
    const int ax = pvx < 0 ? -pvx : pvx, ay = pvy < 0 ? -pvy : pvy;
    const int m = (ax > ay ? ax : ay) + 1;
    int tn = (m * TRAIL[k]) >> 16;
    tn = tn > TRAILMAX[k] ? TRAILMAX[k] : tn;
    tn += 1;
    const int sx = -((pvx * 256) / m), sy = -((pvy * 256) / m);
    const int lx = ex >> 8, ly = ey >> 8;
    const int gl = lx >= 0 && lx < W && ly >= 0 && ly < GY ? (GLX[lx] * GLY[ly]) >> 8 : 0;
    const int glint = k >= 3 ? 224 : 80 + ((SIN[(tgi + seed[i] * 5) & 1023] + 16384) >> 8);
    const int lum = (glint * (256 + (gl >> 2))) >> 8;
    int r = (PCOL[k * 3] * lum) >> 8, g = (PCOL[k * 3 + 1] * lum) >> 8, b = (PCOL[k * 3 + 2] * lum) >> 8;
    r = r > 255 ? 255 : r;
    g = g > 255 ? 255 : g;
    b = b > 255 ? 255 : b;
    const int mode = k >= 3 ? 1 : 0;
    for (int j = 0; j < tn; j++) {
      const int a = 200 - ((j * 150) / tn);
      stamp(ex + sx * j, ey + sy * j, WIDTH[k], r, g, b, a, mode);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }
  drawScene();
  const uint8_t* p = fb;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  PFCanvas::present();
}
}  // namespace Winnow
