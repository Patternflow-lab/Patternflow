// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ant Mill
// Author:  patternflow-lab
// Lineage: the ant mill or death spiral of army ants, Eciton (Theodore Schneirla, 1940s; Iain Couzin and Nigel Franks on lanes in army ants, 2003; years from memory); stigmergy with agents that sense a scent field at a left and a right sensor (Jeff Jones's slime-mould agents, 2010, from memory); the mill, raid and scout bookkeeping and the drawing original, pattern round 341
// Twin:    incoming/pattern-study/patterns/ant-mill.js (the JavaScript is the source of truth)
//
// The device's copy of Ant Mill, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The sim is 480 ants in integers, 60 steps a second whatever the frame
// rate (one step a frame at 60, two at 30). An ant costs three table reads for
// its heading, two scent reads, one isqrt by a single Newton step (one divide),
// one more divide for the unit vector and four byte adds for the splat on every
// eighth step. Fading the scent is a handful of rows of 64 bytes a step. The
// frame is one pass over the 8192 LEDs: a litter byte, two sine reads for the
// dapple, two colour tables and an add for an ant. No libm call runs after
// setup() (the sine is a series in integers, so it matches the JavaScript to the
// bit), nothing is allocated after setup() (the scent, the ant layer and the
// litter come from PFMem, 8 KB each) and the statics come to about 17 KB. The
// one random generator is a xorshift32 seeded by one esp_random() draw, and the
// first update() runs 15 s of steps before the first frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace AntMill {
const char* NAME = "Ant Mill";
const char* const KNOB_LABELS[4] = {"Mills", "Squint", "Linger", "Breakout"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NA = 480;
constexpr int NS = 6;
constexpr int XM = 65535;
constexpr int YM = 131071;
constexpr int32_t STEP_US = 16666;
constexpr int PRIME = 900;
constexpr int SPD0 = 260;
constexpr int SENSE = 4096;
constexpr int TMAX = 200;
constexpr int SCOUT_MAX = 900;
constexpr int MILL = 0, SCOUT = 1, RAID = 2;

// knobs, opening where the Lab opens them
float mills = 0.0f;
float squint = 2.0f;
float linger = 0.0f;
float breakout = 0.06f;

int16_t SIN[2048];  // Q14, 2048 steps a turn

static const int32_t X0[NS] = {32768, 30720, 12288, 52224, 14336, 50176};
static const int32_t Y0[NS] = {32768, 98304, 65536, 65536, 8192, 122880};
static const int32_t VX[NS] = {12, -10, 8, -14, 6, -8};
static const int32_t VY[NS] = {18, 14, -16, 12, -20, 10};
static const int32_t WA[NS] = {6144, 5120, 7168, 4096, 6144, 5120};
static const int32_t WB[NS] = {3072, 4096, 2048, 5120, 3072, 4096};
static const uint32_t PA[NS] = {1745921u, 1523038u, 1350618u, 1213267u, 1068399u, 1008208u};
static const uint32_t PB[NS] = {1934669u, 1664716u, 1173488u, 980586u, 804300u, 708740u};
static const uint32_t PQ[NS] = {862443u, 737966u, 633476u, 546433u, 474058u, 413773u};
static const uint32_t PR[NS] = {1068399u, 1213267u, 980586u, 804300u, 1745921u, 1523038u};
static const int32_t OFF[NS] = {170, 96, 108, 92, 100, 90};
static const int32_t FAMP[NS] = {14, 38, 40, 42, 38, 40};
static const int32_t FLO[NS] = {80, 0, 0, 0, 0, 0};
static const int32_t SPIN[NS] = {1, -1, 1, -1, 1, -1};

int32_t DECT[33];
int32_t DEPT[33];
int16_t RT[NA + 1];
uint8_t NLT[NA + 1];
uint8_t FC[256 * 3];
uint8_t SCC[256 * 3];

uint8_t* F = nullptr;    // the scent, 64 by 128 bytes, from PFMem
uint8_t* A = nullptr;    // the ants' layer, from PFMem
uint8_t* LIT = nullptr;  // the leaf litter, from PFMem

int32_t ax[NA], ay[NA];
int16_t ah[NA], asp[NA], alane[NA];
uint8_t am[NA], aslot[NA], alock[NA];
int8_t adir[NA];
uint16_t aage[NA];
int32_t cnt[NS], quota[NS];
int32_t dx[NS], dy[NS], cx[NS], cy[NS], ox[NS], oy[NS];
uint32_t pa[NS], pb[NS], pq[NS], pr[NS];
int32_t R10[NS], NL[NS], ff[NS];
int32_t colA[W], colB[W];

uint32_t rng = 1;
int bp = 0, tick = 0, dpos = 0;
int32_t acc = 0, dacc = 0;
int mill256 = 512, phi = 284, dec = 0, depq = 272, share256 = 45, churn = 52;
bool primed = false;
uint32_t oA = 0x1c3a5f21u, oB = 0x6a09e667u, oC = 0x3c6ef372u;

inline uint32_t rnd() {
  uint32_t x = rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng = x;
  return x;
}

inline int isqrt(int n) {
  int res = 0;
  int bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

inline uint32_t hash2(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)s * 1442695041u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

inline int vnoise(int x, int y, int cell, int seed) {
  const int gx = x / cell, gy = y / cell;
  const int fx = ((x - gx * cell) * 256) / cell, fy = ((y - gy * cell) * 256) / cell;
  const int nx = W / cell, ny = H / cell;
  const int a = (int)(hash2(gx, gy, seed) & 255), b = (int)(hash2((gx + 1) % nx, gy, seed) & 255);
  const int c = (int)(hash2(gx, (gy + 1) % ny, seed) & 255), d = (int)(hash2((gx + 1) % nx, (gy + 1) % ny, seed) & 255);
  const int top = a * (256 - fx) + b * fx, bot = c * (256 - fx) + d * fx;
  return ((top * (256 - fy) + bot * fy) >> 16) & 255;
}

void setup() {
  // sine, a fifth-order series in integers
  for (int i = 0; i <= 512; i++) {
    const int x = (i * 51472) >> 9;
    const int x2 = (x * (x >> 4)) >> 11;
    int t = 32768;
    t = 32768 - (x2 * (t >> 3)) / (72 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (42 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (20 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (6 * 4096);
    int v = (x * t) >> 16;
    if (i == 512) v = 16384;
    SIN[i] = (int16_t)v;
    SIN[1024 - i] = (int16_t)v;
    SIN[1024 + i] = (int16_t)-v;
    if (i > 0) SIN[2048 - i] = (int16_t)-v;
  }
  int v = 5400;
  for (int i = 0; i < 33; i++) {
    DECT[i] = v;
    v = (v * 230) >> 8;
  }
  v = 1000;
  for (int i = 0; i < 33; i++) {
    DEPT[i] = v;
    v = (v * 236) >> 8;
  }
  for (int c = 0; c <= NA; c++) {
    int r = 4608 + ((isqrt(c << 20) * 1178) >> 10);
    if (r > 26624) r = 26624;
    RT[c] = (int16_t)r;
    const int lanes = 1 + (2 * ((c * 459000) / r)) / 2560;
    NLT[c] = (uint8_t)(lanes > 6 ? 6 : lanes);
  }
  for (int u = 0; u < 256; u++) {
    FC[u * 3] = (uint8_t)(7 + ((u * 40) >> 8));
    FC[u * 3 + 1] = (uint8_t)(4 + ((u * 23) >> 8));
    FC[u * 3 + 2] = (uint8_t)(3 + ((u * 13) >> 8));
    const int s = isqrt(u * 4145152) >> 8;
    SCC[u * 3] = (uint8_t)((s * 104) >> 7);
    SCC[u * 3 + 1] = (uint8_t)((s * 38) >> 7);
    SCC[u * 3 + 2] = (uint8_t)((s * 72) >> 7);
  }
  F = (uint8_t*)PFMem::alloc(W * H);
  A = (uint8_t*)PFMem::alloc(W * H);
  LIT = (uint8_t*)PFMem::alloc(W * H);
  if (F) memset(F, 0, W * H);
  if (A) memset(A, 0, W * H);
  if (LIT)
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++)
        LIT[y * W + x] = (uint8_t)((vnoise(x, y, 8, 11) * 3 + vnoise(x, y, 4, 29) * 3 + (int)(hash2(x, y, 7) & 255) * 2) >> 3);
}

// each mill's pull on the colony: its quota of ants this step
inline void quotas() {
  int f[NS];
  int sum = 0;
  for (int k = 0; k < NS; k++) {
    const int raw = (SIN[pq[k] >> 21] * 5 + SIN[pr[k] >> 21] * 3) >> 14;
    int v = OFF[k] + raw * FAMP[k];
    v = v < FLO[k] ? FLO[k] : v > 256 ? 256 : v;
    int g = mill256 - k * 256;
    g = g < 0 ? 0 : g > 256 ? 256 : g;
    v = (v * g) >> 8;
    f[k] = v;
    sum += v;
  }
  const int nm = (NA * (256 - share256)) >> 8;
  const int den = sum < 160 ? 160 : sum;
  for (int k = 0; k < NS; k++) quota[k] = (nm * f[k]) / den;
}

// centres, rings and the turn each ring needs, for this step
inline void slots() {
  for (int k = 0; k < NS; k++) {
    dx[k] = (dx[k] + VX[k]) & XM;
    dy[k] = (dy[k] + VY[k]) & YM;
    pa[k] += PA[k];
    pb[k] += PB[k];
    pq[k] += PQ[k];
    pr[k] += PR[k];
    const int c = cnt[k];
    R10[k] = RT[c];
    NL[k] = NLT[c];
    ff[k] = (SPD0 * 2608) / RT[c];
  }
  // two rings that overlap push their centres apart, and the push fades over about eight seconds
  for (int i = 0; i < NS; i++) {
    for (int j = i + 1; j < NS; j++) {
      if (cnt[i] < 8 || cnt[j] < 8) continue;
      const int ddx = ((cx[i] - cx[j] + 32768) & XM) - 32768;
      const int ddy = ((cy[i] - cy[j] + 65536) & YM) - 65536;
      const int aq = ddx < 0 ? -ddx : ddx, bq = ddy < 0 ? -ddy : ddy;
      int d = aq > bq ? aq + ((bq * 3) >> 3) : bq + ((aq * 3) >> 3);
      const int lim = ((R10[i] + R10[j]) * 3) >> 2;
      if (d < lim) {
        if (d < 1) d = 1;
        const int push = (lim - d) >> 8;
        const int nx = (ddx * push) / d, ny = (ddy * push) / d;
        ox[i] += nx;
        oy[i] += ny;
        ox[j] -= nx;
        oy[j] -= ny;
      }
    }
  }
  for (int k = 0; k < NS; k++) {
    ox[k] -= ox[k] >> 9;
    oy[k] -= oy[k] >> 9;
    cx[k] = (dx[k] + ((SIN[pa[k] >> 21] * WA[k]) >> 14) + ox[k]) & XM;
    cy[k] = (dy[k] + ((SIN[pb[k] >> 21] * WB[k]) >> 14) + oy[k]) & YM;
  }
  quotas();
}

// the radius an ant keeps in its mill: the ring's radius plus its lane
inline int laneRadius(int i, int k) {
  const int nl = NL[k];
  const int idx = ((alane[i] + 128) * nl) >> 8;
  return R10[k] + (2 * idx - nl + 1) * 1280;
}

inline void place(int i, int mode, int k, uint32_t rn) {
  am[i] = (uint8_t)mode;
  aslot[i] = (uint8_t)k;
  const int ang = (int)(rn & 2047);
  if (mode == MILL) {
    const int sg = (int)SPIN[k] * (int)adir[i];
    const int r = laneRadius(i, k);
    ax[i] = (cx[k] + ((SIN[(ang + 512) & 2047] * r) >> 14)) & XM;
    ay[i] = (cy[k] + ((SIN[ang] * r) >> 14)) & YM;
    ah[i] = (int16_t)(((ang + (sg > 0 ? 512 : 1536)) & 2047) << 3);
  } else {
    ax[i] = (int)((rn >> 11) & XM);
    ay[i] = (int)((rn >> 5) & YM);
    ah[i] = (int16_t)((ang << 3) & 16383);
  }
}

// the mill with the biggest shortfall other than k, or -1
inline int neediest(int k) {
  int bj = -1, bd = 2;
  for (int j = 0; j < NS; j++) {
    const int d = quota[j] - cnt[j];
    if (d > bd && j != k) {
      bd = d;
      bj = j;
    }
  }
  return bj;
}

// a mill other than k that has ants, starting the search at a drawn one, or -1
inline int anyMill(int k, int r) {
  for (int n = 0; n < NS; n++) {
    const int j = (r + n) % NS;
    if (j != k && quota[j] > 2) return j;
  }
  return -1;
}

// one ant looked at
inline void balance() {
  const int i = bp;
  bp = i + 1 == NA ? 0 : i + 1;
  const int m = am[i];
  if (m == MILL) {
    const int k = aslot[i];
    const uint32_t rn = rnd();
    int j = -2;
    if (cnt[k] > quota[k] + 2) j = neediest(k);
    else if ((int)((rn >> 8) & 1023) < churn) j = anyMill(k, (int)((rn >> 20) % NS));
    if (j != -2) {
      cnt[k]--;
      alock[i] = 120;
      if (j >= 0) {
        am[i] = RAID;
        aslot[i] = (uint8_t)j;
        cnt[j]++;
      } else {
        am[i] = SCOUT;
        aage[i] = 0;
      }
    }
  } else if (m == SCOUT) {
    int j = neediest(aslot[i]);
    if (j < 0 && aage[i] >= SCOUT_MAX) j = anyMill(255, (int)(rnd() >> 20));
    if (j >= 0) {
      am[i] = RAID;
      aslot[i] = (uint8_t)j;
      cnt[j]++;
    }
  }
}

void step() {
  slots();
  balance();
  balance();

  // the scent fades a few rows a step
  dacc += dec;
  while (dacc >= 256) {
    dacc -= 256;
    uint8_t* row = F + ((dpos & 127) << 6);
    dpos = (dpos + 1) & 127;
    for (int x = 0; x < 64; x++) {
      const int v = row[x];
      row[x] = (uint8_t)(v - ((v + 7) >> 3));
    }
  }

  for (int i = 0; i < NA; i++) {
    int X = ax[i], Y = ay[i], h = ah[i];
    const int mode = am[i];
    if (mode == SCOUT && aage[i] < 65535) aage[i]++;
    int hi = h >> 3;
    int turn = 0;
    const int lock = alock[i];
    if (lock > 0) alock[i] = (uint8_t)(lock - 1);

    // the two scent sensors
    if (lock == 0 && phi > 0) {
      const int hl = (hi - phi) & 2047, hr = (hi + phi) & 2047;
      const int l = F[((((Y + ((SIN[hl] * SENSE) >> 14)) & YM) >> 10) << 6) + (((X + ((SIN[(hl + 512) & 2047] * SENSE) >> 14)) & XM) >> 10)];
      const int r = F[((((Y + ((SIN[hr] * SENSE) >> 14)) & YM) >> 10) << 6) + (((X + ((SIN[(hr + 512) & 2047] * SENSE) >> 14)) & XM) >> 10)];
      int p = ((r - l) * 6) >> 4;
      p = p < -48 ? -48 : p > 48 ? 48 : p;
      turn += mode == MILL ? p : mode == SCOUT ? p : p >> 1;
    }

    const uint32_t rn = rnd();
    const int k = aslot[i];
    if (mode == SCOUT) {
      turn += (int)((rn >> 8) & 7) - 4;
    } else {
      const int ddx0 = ((X - cx[k] + 32768) & XM) - 32768;
      const int ddy0 = ((Y - cy[k] + 65536) & YM) - 65536;
      const int dq = ddx0 >> 4, eq = ddy0 >> 4;
      const int aq = dq < 0 ? -dq : dq, bq = eq < 0 ? -eq : eq;
      int r0 = aq > bq ? aq + ((bq * 3) >> 3) : bq + ((aq * 3) >> 3);
      if (r0 < 1) r0 = 1;
      int r = (r0 + (dq * dq + eq * eq) / r0) >> 1;
      if (r < 1) r = 1;
      const int inv = 65536 / r;
      const int ux = (dq * inv) >> 8, uy = (eq * inv) >> 8;
      const int hx = SIN[(hi + 512) & 2047], hy = SIN[hi];
      if (mode == MILL) {
        const int sg = (int)SPIN[k] * (int)adir[i];
        const int pref = laneRadius(i, k) >> 4;
        int c = (r - pref) * 4;
        c = c < -200 ? -200 : c > 200 ? 200 : c;
        const int tx = -uy * sg, ty = ux * sg;
        const int ddx = tx - ((ux * c) >> 8), ddy = ty - ((uy * c) >> 8);
        const int cross = hx * ddy - hy * ddx;
        turn += sg * ff[k] + ((cross * 50) >> 22) + ((int)((rn >> 8) & 31) - 16);
      } else {
        const int cross = hx * -uy - hy * -ux;
        turn += ((cross * 120) >> 22) + ((int)((rn >> 8) & 15) - 8);
        if (r <= ((R10[k] + NL[k] * 1280) >> 4) + 128) am[i] = MILL;
      }
    }
    turn = turn < -TMAX ? -TMAX : turn > TMAX ? TMAX : turn;
    h = (h + turn) & 16383;
    hi = h >> 3;
    const int sp = asp[i];
    X = (X + ((SIN[(hi + 512) & 2047] * sp + 8192) >> 14)) & XM;
    Y = (Y + ((SIN[hi] * sp + 8192) >> 14)) & YM;
    ax[i] = X;
    ay[i] = Y;
    ah[i] = (int16_t)h;

    // the scent: a 2 by 2 splat, every eighth step
    if (((tick + i) & 7) == 0) {
      const int dep = (depq * (mode == MILL ? 4 : mode == SCOUT ? 7 : 10) + (int)((rn >> 14) & 255)) >> 8;
      const int x0 = ((X - 512) & XM) >> 10, y0 = ((Y - 512) & YM) >> 10;
      const int x1 = (x0 + 1) & 63, y1 = (y0 + 1) & 127;
      const int r0i = y0 << 6, r1i = y1 << 6;
      int v;
      v = F[r0i + x0] + dep; F[r0i + x0] = (uint8_t)(v > 255 ? 255 : v);
      v = F[r0i + x1] + dep; F[r0i + x1] = (uint8_t)(v > 255 ? 255 : v);
      v = F[r1i + x0] + dep; F[r1i + x0] = (uint8_t)(v > 255 ? 255 : v);
      v = F[r1i + x1] + dep; F[r1i + x1] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
  tick = (tick + 1) & 0xffff;
}

void prime() {
  rng = esp_random() | 1u;
  for (int k = 0; k < NS; k++) {
    dx[k] = (X0[k] + (int)(rnd() & 8191) - 4096) & XM;
    dy[k] = (Y0[k] + (int)(rnd() & 16383) - 8192) & YM;
    pa[k] = (uint32_t)(k + 1) * 0x2545f491u;
    pb[k] = (uint32_t)(k + 3) * 0x9e3779b1u;
    pq[k] = (uint32_t)(k + 5) * 0x7f4a7c15u;
    pr[k] = (uint32_t)(k + 7) * 0x85ebca6bu;
    cnt[k] = 0;
  }
  for (int i = 0; i < NA; i++) {
    const uint32_t r = rnd();
    asp[i] = (int16_t)(SPD0 - 28 + (int)(r & 63));
    alane[i] = (int16_t)((int)((r >> 6) & 255) - 128);
    adir[i] = (int8_t)(((r >> 14) & 15) < 2 ? -1 : 1);
    alock[i] = 0;
    aage[i] = 0;
  }
  for (int k = 0; k < NS; k++) cnt[k] = 0;
  slots();
  for (int k = 0; k < NS; k++) cnt[k] = quota[k];
  slots();
  for (int k = 0; k < NS; k++) cnt[k] = 0;
  int a = 0;
  for (int k = 0; k < NS; k++)
    for (int q = 0; q < quota[k] && a < NA; q++, a++) {
      place(a, MILL, k, rnd());
      cnt[k]++;
    }
  for (; a < NA; a++) place(a, SCOUT, 255, rnd());
  primed = true;
  for (int s = 0; s < PRIME; s++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mills, -1.0f, 4.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &squint, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &linger, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &breakout, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!F || !A || !LIT) return;
  const float ml = mills < -1.0f ? -1.0f : mills > 4.0f ? 4.0f : mills;
  const float sq = squint < 0.0f ? 0.0f : squint > 3.0f ? 3.0f : squint;
  const float lg = linger < -1.0f ? -1.0f : linger > 1.0f ? 1.0f : linger;
  const float bo = breakout < 0.0f ? 0.0f : breakout > 1.0f ? 1.0f : breakout;
  mill256 = PFMath::ifloor((ml + 2.0f) * 256.0f);
  phi = PFMath::ifloor(sq * 142.0f);
  int li = PFMath::ifloor((lg + 1.0f) * 16.0f);
  li = li < 0 ? 0 : li > 32 ? 32 : li;
  dec = DECT[li];
  depq = DEPT[li];
  share256 = 40 + PFMath::ifloor(bo * 70.0f);
  churn = 40 + PFMath::ifloor(bo * 200.0f);
  if (!primed) prime();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  oA += us * 113u;
  oB += us * 71u;
  oC += us * 97u;
  acc += (int32_t)us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed) {
    PFCanvas::present();
    return;
  }

  // the ants: two bright LEDs and a dimmer one at each end along the heading
  for (int i = 0; i < NA; i++) {
    const int X = ax[i], Y = ay[i], hi = ah[i] >> 3;
    const int dxl = SIN[(hi + 512) & 2047] >> 4, dyl = SIN[hi] >> 4;
    for (int o = -2; o <= 1; o++) {
      const int p = ((((Y + o * dyl) & YM) >> 10) << 6) + (((X + o * dxl) & XM) >> 10);
      const int a = (o == -2 || o == 1) ? 90 : 255;
      if (A[p] < a) A[p] = (uint8_t)a;
    }
  }

  // the dapple: two slow waves across the floor
  const int s0 = (int)(oA >> 21), s1 = (int)(oB >> 21), s2 = (int)(oC >> 21);
  for (int x = 0; x < W; x++) {
    colA[x] = x * 37 + s0;
    colB[x] = -x * 23 + s1;
  }
  for (int y = 0; y < H; y++) {
    const int ra = y * 19, rb = y * 41 + s2;
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) + x;
      int d = 128 + ((SIN[(colA[x] + ra) & 2047] + SIN[(colB[x] + rb) & 2047]) >> 8);
      d = d > 255 ? 255 : d < 0 ? 0 : d;
      const int fv = (LIT[i] * 5 + d * 3) >> 3;
      int r = FC[fv * 3], g = FC[fv * 3 + 1], b = FC[fv * 3 + 2];
      const int f = F[i];
      if (f) {
        r += SCC[f * 3];
        g += SCC[f * 3 + 1];
        b += SCC[f * 3 + 2];
      }
      const int a = A[i];
      if (a) {
        A[i] = 0;
        r += ((255 - r) * a) >> 8;
        g += ((150 - g) * a) >> 8;
        b += ((28 - b) * a) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace AntMill
