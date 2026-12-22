// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Salt Mirror
// Author:  patternflow-lab
// Lineage: original, pattern round 350 (the polygon crust of a salar; no named technique)
// Twin:    incoming/pattern-study/patterns/salt-mirror.js (the JavaScript is the source of truth)
//
// The device's copy of Salt Mirror, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call runs at all: the sine is a rational formula in integers,
// and every other curve is a table setup() fills with integer sums. The frame
// is kept in a 24 KB store, the sky in its top 56 rows and the crust below, and
// a frame redraws only every eighth row of each, a different eighth each frame,
// then copies the whole store to the panel. A row is redrawn at once when a
// knob that reaches it has moved (Dusk: all, Depth and Relief: the ground) or
// when Cells has just rebuilt it. The LEDs a gust covers are worked out afresh
// every frame, because the ripples are what moves fast. A sky LED is a
// gradient, a glow, two reads of the cloud lattice and a few blends; a ground
// LED is five table reads (cell height, tint, edge distance, edge direction,
// ridge profile), two lattice reads for the level the water stands at there,
// one more where the cells have melted into haze, and one mirror lookup into
// the sky rows of the store. No division runs per LED in draw().
//
// The ground tables are the dear part: for each LED of the ground rows a
// search over nine jittered sites for the nearest, and the same nine again for
// the nearest cell edge in screen distance, about 4300 LEDs at Cells 1. They
// are built whole when the pattern opens, with nothing on the panel yet. When
// Cells changes they are rebuilt BUILD_ROWS rows per update, from the horizon
// down, so the hitch is five rows, 4 to 5 ms by the study's scale (0.035 ms on
// a PC against Origin's 0.077 ms and 9.8 ms on the board), where the whole
// table in one frame would be about 65. The new cells grow down the panel in
// 15 updates, a quarter of a second at 60 frames a second.
//
// Memory: 50 KB from PFMem in setup(), none after (cell height, tint, edge
// distance and edge direction for 72 by 64 LEDs, 23 KB, the frame store, 24 KB,
// and the cloud density of each sky LED, 3.5 KB), and 10 KB of statics for the
// tables and the state.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SaltMirror {
const char* NAME = "Salt Mirror";
const char* const KNOB_LABELS[4] = {"Depth", "Cells", "Relief", "Dusk"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int HZ = 56;  // the horizon: sky rows 0..55, ground rows 56..127
constexpr int NG = H - HZ;
constexpr int FOC = 48;
constexpr int MAXG = 3;
constexpr int BUILD_ROWS = 5;
constexpr int EBK = 60;   // how far a cell's height moves its water level
constexpr int WAMP = 76;  // how far the water's level moves across the flat, +-30 level steps
constexpr int MIRG = 228; // how much of the water's own colour the mirror keeps

// knobs, opening where the Lab opens them
float depthK = 0.0f;
float cellsK = 2.0f;
float reliefK = 0.0f;
float duskK = 0.06f;

// palette slots
constexpr int P_Z = 0, P_M = 3, P_H = 6, P_GL = 9, P_SUN = 12, P_CL = 15, P_CS = 18, P_LC = 21, P_SC = 24, P_WB = 27;
constexpr int P_SX = 30, P_SY = 31, P_LX = 32, P_LZ = 33, P_SLK = 34, P_LUM = 35, P_GK = 36, P_SD = 37, P_CC = 38, P_RG = 39, P_NP = 42;
constexpr int KD[4] = {-4096, 246, 1843, 4096};
static const int16_t KF[4][P_NP] = {
    // blue hour
    {8, 14, 48, 32, 46, 112, 196, 110, 150, 226, 110, 120, 0, 0, 0, 176, 96, 150, 22, 30, 84, 188, 140, 176, 40, 56, 118, 10, 16, 46,
     10, -8, -88, 241, 0, 140, 150, 0, 104, 22, 26, 70},
    // sunset
    {58, 34, 120, 164, 62, 146, 255, 150, 66, 255, 168, 78, 255, 238, 196, 255, 112, 96, 62, 34, 104, 255, 176, 138, 64, 52, 128, 48, 28, 84,
     18, 3, -71, 246, 225, 180, 255, 255, 100, 104, 58, 122},
    // golden hour
    {56, 86, 186, 150, 140, 214, 255, 206, 132, 255, 204, 116, 255, 246, 214, 255, 196, 150, 118, 108, 172, 255, 226, 176, 120, 138, 200, 44, 66, 118,
     34, 21, 44, 252, 80, 185, 200, 255, 108, 118, 112, 168},
    // afternoon
    {54, 118, 226, 126, 176, 240, 214, 234, 250, 255, 244, 214, 255, 252, 238, 255, 255, 255, 170, 190, 224, 255, 246, 226, 146, 170, 214, 40, 84, 128,
     56, 46, 158, 202, 40, 215, 130, 255, 115, 122, 158, 204},
};

// tables, filled in setup()
int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t SM[256];
uint8_t GL[256], DS[256], GB[256];
uint8_t RH[64], RS[64], SEAM[64];
uint8_t WT[32];
uint8_t NZ[4096];
uint8_t FRES[NG], AER[NG];

// from PFMem in setup()
uint8_t* ge = nullptr;  // cell height, NG * W
uint8_t* gd = nullptr;  // distance to the nearest cell edge, Q3 LED
uint8_t* gt = nullptr;  // cell tint
int8_t* gn = nullptr;   // that edge's direction on the screen, two a LED
uint8_t* fb = nullptr;  // the frame as last drawn without gusts, H * W * 3: the sky in rows 0..55, the crust below
uint8_t* cdBuf = nullptr;  // the cloud density of each sky LED, HZ * W

// state
bool inited = false;
uint32_t seed = 0;
int cq = 0, cc = 59, bj = 0;
int d12 = 0, rq = 0, D12 = 246;
uint16_t haze[NG], hazeF[NG], iwRow[NG];
int hillH[W];
int pal[P_NP];
uint32_t cW1, cW2, cW3, cW4, cA, cB, cC, cD, cT1, cT2, cG, cR1, cR2, cR3;
int wait = 3000000;
int gOn[MAXG], gX[MAXG], gY[MAXG], gVX[MAXG], gVY[MAXG], gIX[MAXG], gIY[MAXG], gAge[MAXG], gDur[MAXG], gStr[MAXG], gEnv[MAXG];
int sxs[9], szs[9], sd2[9];
uint8_t rd[NG], rcq[NG], rc[NG];  // a row to redraw at once; the Cells step and cell size its tables were built at
int fc = 0, lD = -99999, ld = -99999, lr = -1;

static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
static inline int iabs(int v) { return v < 0 ? -v : v; }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }

static inline uint32_t cellHash(int ix, int iz, uint32_t s) {
  uint32_t h = ((uint32_t)ix * 0x27d4eb2du) ^ ((uint32_t)iz * 0x165667b1u) ^ s;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static inline int rampUp(int v, int lo, int hi) { return clampi(((v - lo) * 256) / (hi - lo), 0, 256); }

// value noise at Q16 lattice coordinates
static inline int vnoise(int uq, int vq) {
  const int iu = (uq >> 16) & 63, iv = (vq >> 16) & 63;
  const int fu = SM[(uq >> 8) & 255], fv = SM[(vq >> 8) & 255];
  const int iu1 = (iu + 1) & 63, iv1 = (iv + 1) & 63;
  const int a = NZ[iv * 64 + iu], b = NZ[iv * 64 + iu1], c = NZ[iv1 * 64 + iu], d = NZ[iv1 * 64 + iu1];
  const int top = a + (((b - a) * fu) >> 8), bot = c + (((d - c) * fu) >> 8);
  return top + (((bot - top) * fv) >> 8);
}

// Ground rows j0..j1-1: for each LED the cell's height and tint, the distance to
// the nearest cell edge and that edge's direction on the screen.
void buildRows(int j0, int j1) {
  const int c = cc;
  for (int j = j0; j < j1; j++) {
    const int R2 = 2 * j + 1;
    const int cp8 = (c * R2) >> 6;
    const int v8 = (cp8 * R2) / (2 * FOC);
    const int detail = imin(rampUp(cp8, 22, 44), rampUp(v8, 11, 28));
    const int detailF = imin(rampUp(cp8, 14, 30), rampUp(v8, 7, 18));
    rd[j] = 1;
    rcq[j] = (uint8_t)cq;
    rc[j] = (uint8_t)c;
    haze[j] = (uint16_t)(256 - detail);
    hazeF[j] = (uint16_t)(256 - detailF);
    const int wr8 = clampi((cp8 * 7) / 100, 8, 18);
    iwRow[j] = (uint16_t)(2048 / wr8);
    if (detailF == 0) {
      memset(ge + j * W, 0, W);
      memset(gd + j * W, 255, W);
      memset(gt + j * W, 0, W);
      memset(gn + 2 * j * W, 0, 2 * W);
      continue;
    }
    const int zq = (512 * FOC) / R2;
    const int cz = zq / c;
    for (int x = 0; x < W; x++) {
      const int wx = ((2 * x - 63) * 256) / R2;
      const int cx = (wx + 128 * c) / c - 128;
      int best = 1 << 30, bk = 4;
      for (int k = 0; k < 9; k++) {
        const int ix = cx + (k % 3) - 1, iz = cz + (k / 3) - 1;
        const uint32_t h = cellHash(ix, iz, seed);
        const int sx = ix * c + (((26 + (int)(((h & 255u) * 205u) >> 8)) * c) >> 8);
        const int sz = iz * c + (((26 + (int)((((h >> 8) & 255u) * 205u) >> 8)) * c) >> 8);
        const int dx = wx - sx, dz = zq - sz;
        const int d2 = dx * dx + dz * dz;
        sxs[k] = sx;
        szs[k] = sz;
        sd2[k] = d2;
        if (d2 < best) {
          best = d2;
          bk = k;
        }
      }
      // the nearest edge in screen distance: the bisector with each other site, distance num / |G|
      int bn = -1, bl = 1, bvx = 0, bvz = 0;
      for (int k = 0; k < 9; k++) {
        if (k == bk) continue;
        const int vx = sxs[bk] - sxs[k], vz = szs[bk] - szs[k];
        const int num = sd2[k] - best;
        const int ax = iabs(2 * R2 * vx), ay = iabs(4 * FOC * vz);
        const int mx = ax > ay ? ax : ay, mn = ax > ay ? ay : ax;
        const int len = imax(1, (246 * mx + 102 * mn) >> 8);
        if (bn < 0 || (int64_t)num * bl < (int64_t)bn * len) {
          bn = num;
          bl = len;
          bvx = vx;
          bvz = vz;
        }
      }
      const int i = j * W + x;
      int t4 = (bn * 4 * R2) / bl;
      if (t4 > 4095) t4 = 4095;
      gd[i] = (uint8_t)imin(255, (t4 * R2) >> 8);
      gn[2 * i] = (int8_t)clampi((2 * R2 * bvx * 64) / bl, -127, 127);
      gn[2 * i + 1] = (int8_t)clampi((-4 * FOC * bvz * 64) / bl, -127, 127);
      const uint32_t h = cellHash(cx + (bk % 3) - 1, cz + (bk / 3) - 1, seed);
      ge[i] = (uint8_t)((h >> 16) & 255u);
      gt[i] = (uint8_t)(h >> 24);
    }
  }
}

// the far shore: a low range of hills on the horizon, heights in Q8 rows
void buildHills() {
  int n[10], m[18];
  for (int k = 0; k < 10; k++) {
    const int r = (int)((cellHash(k, 7, seed) >> 8) % 101u);
    n[k] = 200 + (r * r * 9) / 100;
  }
  for (int k = 0; k < 18; k++) m[k] = (int)((cellHash(k, 11, seed) >> 8) % 121u);
  for (int x = 0; x < W; x++) {
    const int k = x >> 3, s = SM[(x & 7) * 32];
    const int k2 = x >> 2, s2 = SM[(x & 3) * 64];
    hillH[x] = n[k] + (((n[k + 1] - n[k]) * s) >> 8) + m[k2] + (((m[k2 + 1] - m[k2]) * s2) >> 8);
  }
}

void spawnGust(int g) {
  const uint32_t a = esp_random();
  const uint32_t b = esp_random();
  const uint32_t d = esp_random();
  const int rx = 12 + (int)(((b >> 24) * 20u) >> 8);
  const int ry = imax(6, (rx * (7 + (int)((b >> 20) & 7u))) >> 4);
  gOn[g] = 1;
  gX[g] = (int)((((a >> 16) * 64u) >> 16)) << 10;
  gY[g] = (HZ + 2 + (int)(((a & 0xffffu) * 32u) >> 16)) << 10;
  gIX[g] = 65280 / (rx * rx);
  gIY[g] = 65280 / (ry * ry);
  gStr[g] = 150 + (int)((((b >> 16) & 255u) * 105u) >> 8);
  gDur[g] = 7000000 + (int)(b & 0xffffu) * 137;
  gAge[g] = 0;
  gVX[g] = (((int)((d >> 20) & 4095u)) - 2048) >> 1;
  gVY[g] = (((int)((d >> 8) & 1023u)) - 512) >> 2;
}

void setup() {
  // sine in Q14, 1024 steps a turn (Bhaskara's rational formula, integers only)
  for (int i = 0; i < 512; i++) {
    const int64_t q = (int64_t)i * (512 - i);
    const int v = (int)((262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  for (int i = 0; i < 256; i++) SM[i] = (uint8_t)imin(255, (i * i * (765 - 2 * i)) / 65025);
  for (int u = 0; u < 256; u++) {
    const int a = 256 - u;
    GL[u] = (uint8_t)imin(255, (a * a) >> 8);
    DS[u] = (uint8_t)(u <= 96 ? 255 : u >= 160 ? 0 : ((160 - u) * 255) / 64);
    GB[u] = (uint8_t)imin(255, (a * a * (768 - 2 * a)) >> 16);
  }
  for (int qi = 0; qi < 64; qi++) {
    RH[qi] = 0;
    RS[qi] = 0;
    SEAM[qi] = 0;
    if (qi < 26) {
      const int t = (qi * 256) / 26;
      const int a = 256 - ((t * t) >> 8);
      RH[qi] = (uint8_t)imin(255, (a * a) >> 8);
      RS[qi] = (uint8_t)imin(255, (t * a) >> 7);
    }
    if (qi < 12) {
      const int v = 256 - (qi * 256) / 12;
      SEAM[qi] = (uint8_t)imin(255, (v * v) >> 8);
    }
  }
  for (int d = 0; d < 32; d++) {
    const int t = d >= 16 ? 256 : (d * 256) / 16;
    WT[d] = (uint8_t)imin(255, (t * t * (768 - 2 * t)) >> 16);
  }
  {
    uint32_t s = 0x2545f491u;
    for (int i = 0; i < 4096; i++) {
      s = (s ^ (s >> 15)) * 0x2c1b3c6du;
      s = (s ^ (s >> 12)) * 0x297a2d39u;
      NZ[i] = (uint8_t)((s ^ (s >> 15)) >> 24);
    }
  }
  for (int j = 0; j < NG; j++) {
    FRES[j] = (uint8_t)(80 + (175 * (NG - 1 - j) * (NG - 1 - j)) / ((NG - 1) * (NG - 1)));
    AER[j] = (uint8_t)clampi((34 - j) * 3, 0, 70);
  }
  if (!ge) {
    ge = (uint8_t*)PFMem::alloc(NG * W);
    gd = (uint8_t*)PFMem::alloc(NG * W);
    gt = (uint8_t*)PFMem::alloc(NG * W);
    gn = (int8_t*)PFMem::alloc(NG * W * 2);
    fb = (uint8_t*)PFMem::alloc(W * H * 3);
    cdBuf = (uint8_t*)PFMem::alloc(W * HZ);
  }
  inited = false;
  fc = 0;
  lD = -99999;
  ld = -99999;
  lr = -1;
  memset(rd, 0, NG);
  memset(rcq, 0, NG);
  memset(rc, 0, NG);
  cq = 0;
  cc = 59;
  bj = 0;
  d12 = 0;
  rq = 0;
  D12 = 246;
  cW1 = 0x13579bdfu; cW2 = 0x7a3c91e5u; cW3 = 0x2f6b9a1du; cW4 = 0xd1e4b7c3u; cA = 0x2468ace0u; cB = 0x9d2c5680u; cC = 0x4f1bbd17u; cD = 0xc3a5e3a1u;
  cT1 = 0x5bd1e995u; cT2 = 0xa1b2c3d4u; cG = 0x6a09e667u; cR1 = 0; cR2 = 0x8000000u; cR3 = 0x30000000u;
  wait = 3000000;
  for (int g = 0; g < MAXG; g++) {
    gOn[g] = gX[g] = gY[g] = gVX[g] = gVY[g] = gIX[g] = gIY[g] = gAge[g] = gDur[g] = gStr[g] = gEnv[g] = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &cellsK, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &reliefK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &duskK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!inited) {
    inited = true;
    seed = esp_random();
    buildHills();
    wait = 2500000 + (int)(esp_random() >> 16) * 100;
  }
  d12 = PFMath::ifloor(depthK * 4096.0f + 0.5f);
  rq = 51 + PFMath::ifloor(reliefK * 205.0f + 0.5f);
  D12 = PFMath::ifloor(duskK * 4096.0f + 0.5f);
  const int cqNew = PFMath::ifloor(cellsK * 8.0f + 0.5f);
  if (cqNew != cq) {
    const bool first = cq == 0;
    cq = cqNew;
    cc = 944 / cq;
    bj = 0;
    if (first) {
      buildRows(0, NG);
      bj = NG;
    }
  }
  if (bj < NG) {
    const int to = imin(NG, bj + BUILD_ROWS);
    buildRows(bj, to);
    bj = to;
  }

  fc = (fc + 1) & 7;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  cW1 += us * 81u;
  cW2 += us * 48u;
  cW3 += us * 6u;
  cW4 -= us * 5u;
  cA += us * 3u;
  cB += us * 2u;
  cC += us * 5u;
  cD -= us * 4u;
  cT1 += us * 60u;
  cT2 += us * 38u;
  cG += us * 44u;
  cR1 += us * 1720u;
  cR2 -= us * 1130u;
  cR3 += us * 480u;

  const int usi = (int)us;
  for (int g = 0; g < MAXG; g++) {
    if (!gOn[g]) continue;
    gAge[g] += usi;
    if (gAge[g] >= gDur[g]) {
      gOn[g] = 0;
      continue;
    }
    gX[g] += ((int)((uint32_t)gVX[g] * us)) >> 20;
    gY[g] += ((int)((uint32_t)gVY[g] * us)) >> 20;
    const int idx = (((gAge[g] >> 10) * 512) / (gDur[g] >> 10)) & 1023;
    gEnv[g] = (SIN[idx] * gStr[g]) >> 14;
  }
  wait -= usi;
  if (wait <= 0) {
    int slot = -1;
    for (int g = 0; g < MAXG; g++)
      if (!gOn[g]) {
        slot = g;
        break;
      }
    if (slot >= 0) {
      spawnGust(slot);
      gEnv[slot] = 0;
      wait = 5000000 + (int)(esp_random() >> 16) * 230;
    } else {
      wait = 1000000;
    }
  }
}

// sky constants for the frame
int kSunX, kSunY, kGk, kSdk, kThr, kUA, kVA, kUB, kVB;

static void skyRow(int y) {
  const int rho = 2 * (HZ - 1 - y) + 1;
  const int tt = ((HZ - 1 - y) * 256) / (HZ - 1);
  int gr, gg, gb;
  if (tt < 100) {
    const int t = (tt * 256) / 100;
    gr = pal[P_H] + (((pal[P_M] - pal[P_H]) * t) >> 8);
    gg = pal[P_H + 1] + (((pal[P_M + 1] - pal[P_H + 1]) * t) >> 8);
    gb = pal[P_H + 2] + (((pal[P_M + 2] - pal[P_H + 2]) * t) >> 8);
  } else {
    const int t = ((tt - 100) * 256) / 156;
    gr = pal[P_M] + (((pal[P_Z] - pal[P_M]) * t) >> 8);
    gg = pal[P_M + 1] + (((pal[P_Z + 1] - pal[P_M + 1]) * t) >> 8);
    gb = pal[P_M + 2] + (((pal[P_Z + 2] - pal[P_M + 2]) * t) >> 8);
  }
  const int ddy = y - kSunY;
  const int dyw = ddy * ddy;
  const int ukRow = 150000 / (rho + 22);
  const int vRow = 66400000 / (rho + 40);
  const int amp = 120 + (136 * imin(rho, 40)) / 40;
  const int low = 255 - tt;
  for (int x = 0; x < W; x++) {
    const int dx = x - kSunX;
    const int dd = dx * dx;
    // glow, halo and disc
    const int uw = (dd * 3 + dyw * 6) >> 6;
    const int gw = uw > 255 ? 0 : GL[uw];
    const int uh = (dd * 14 + dyw * 20) >> 5;
    const int gh = uh > 255 ? 0 : GL[uh];
    int r = gr, g = gg, b = gb;
    int a = (gw * kGk) >> 9;
    r += ((pal[P_GL] - r) * a) >> 8; g += ((pal[P_GL + 1] - g) * a) >> 8; b += ((pal[P_GL + 2] - b) * a) >> 8;
    a = (gh * kGk) >> 10;
    r += ((pal[P_SUN] - r) * a) >> 8; g += ((pal[P_SUN + 1] - g) * a) >> 8; b += ((pal[P_SUN + 2] - b) * a) >> 8;
    const int ud = ((dd + dyw) * 21) >> 1;
    // clouds: two octaves of value noise, banks that run across the sky
    const int xu = (2 * x - 63) * ukRow;
    const int n1 = vnoise(xu + kUA, vRow + kVA);
    const int n2 = vnoise(((xu * 9) >> 2) + kUB, ((vRow * 5) >> 2) + kVB);
    const int n = (n1 * 180 + n2 * 76) >> 8;
    int cd = clampi((n - kThr) * 4, 0, 255);
    cd = (SM[cd] * amp) >> 8;
    const int below = y == HZ - 1 ? 0 : cdBuf[(y + 1) * W + x];
    const int edge = clampi((below - cd) * 2, 0, 255);
    cdBuf[y * W + x] = (uint8_t)cd;
    if (cd > 0) {
      const int lf = clampi(((gw * 170) >> 8) + ((edge * 110) >> 8) + ((low * 50) >> 8), 0, 255);
      const int cr = pal[P_CS] + (((pal[P_CL] - pal[P_CS]) * lf) >> 8);
      const int cg = pal[P_CS + 1] + (((pal[P_CL + 1] - pal[P_CS + 1]) * lf) >> 8);
      const int cb = pal[P_CS + 2] + (((pal[P_CL + 2] - pal[P_CS + 2]) * lf) >> 8);
      const int o = (cd * 230) >> 8;
      r += ((cr - r) * o) >> 8; g += ((cg - g) * o) >> 8; b += ((cb - b) * o) >> 8;
    }
    if (ud < 160) {
      a = (((DS[ud] * kSdk) >> 8) * (300 - cd)) >> 8;
      a = a > 256 ? 256 : a;
      r += ((pal[P_SUN] - r) * a) >> 8; g += ((pal[P_SUN + 1] - g) * a) >> 8; b += ((pal[P_SUN + 2] - b) * a) >> 8;
    }
    const int hc = clampi(hillH[x] - (HZ - 1 - y) * 256, 0, 256);
    if (hc > 0) {
      const int o = (hc * 205) >> 8;
      r += ((pal[P_RG] - r) * o) >> 8; g += ((pal[P_RG + 1] - g) * o) >> 8; b += ((pal[P_RG + 2] - b) * o) >> 8;
    }
    const int k = (y * W + x) * 3;
    fb[k] = (uint8_t)clampi(r, 0, 255); fb[k + 1] = (uint8_t)clampi(g, 0, 255); fb[k + 2] = (uint8_t)clampi(b, 0, 255);
  }
}

// ground constants for the frame
int gUW, gVW, gWlev, gHr, gIwk, gSlg, gCrg, gSeamK, gShK, gSlk, gRq, gTripA, gTripB, gTripC;
// and for the row being drawn
int rJ, rLux, rLuy, rSRow, rUkF, rVF, rUkW, rVW, rLumRow, rHz, rHzf, rIw, rAer, rFr, rEbase, rCovFar;

static void groundRow(int j) {
  const int R2 = 2 * j + 1;
  const int cqr = rcq[j], cr = rc[j];
  rJ = j;
  rEbase = ((cqr - 16) * 7) >> 1;
  rCovFar = clampi((((gWlev - ((gHr * cqr * 2) >> 8) + 4) * 255) / 40), 0, 255);
  const int ellQ8 = (((cr * gSlk) >> 8) * gRq) >> 8;
  const int lsx = (pal[P_LX] * R2) >> 1, lsy = -((pal[P_LZ] * R2 * R2) / (4 * FOC));
  const int ax = iabs(lsx), ay = iabs(lsy);
  const int lm = imax(1, (246 * (ax > ay ? ax : ay) + 102 * (ax > ay ? ay : ax)) >> 8);
  rLux = (lsx * 64) / lm;
  rLuy = (lsy * 64) / lm;
  rSRow = imin(255, (ellQ8 * lm) >> 13);
  rUkW = 210000 / (R2 + 6);
  rVW = 24000000 / (R2 + 14);
  rUkF = 100000 / (R2 + 10);
  rVF = 48000000 / (R2 + 24);
  rLumRow = (pal[P_LUM] * (214 + ((42 * j) / (NG - 1)))) >> 8;
  rHz = haze[j];
  rHzf = hazeF[j];
  rIw = ((int)iwRow[j] * 256) / gIwk;
  rAer = AER[j];
  rFr = FRES[j];
}

// one LED of the ground, packed 0xRRGGBB; w is the gust's ruffle there, 0 for a calm LED
static inline uint32_t groundLed(int x, int w) {
  const int j = rJ, i = j * W + x;
  const int hz = rHz, hzf = rHzf;
  const int dq = gd[i], nx = gn[2 * i], ny = gn[2 * i + 1];
  const int qi0 = (dq * rIw) >> 8;
  const int qi = qi0 > 63 ? 63 : qi0;
  // the ground's height and where the water stands on it
  const int eb = ge[i];
  const int E = rEbase + (((eb + (((128 - eb) * hzf) >> 8)) * EBK) >> 8) + ((((RH[qi] * gHr) >> 8) * (256 - hz)) >> 8);
  const int xw = (2 * x - 63) * rUkW;
  const int nw = (vnoise(xw + 0x350000 + gUW, rVW + 0x90000 + gVW) * 160 + vnoise(((xw * 3) >> 1) + 0x1c0000 - gVW, ((rVW * 3) >> 1) + 0x4d0000 - gUW) * 96) >> 8;
  const int dl = gWlev + (((nw - 128) * WAMP) >> 8) - E;
  int wet = dl <= 0 ? 0 : dl >= 31 ? 255 : WT[dl];
  // the light on the crust
  const int ndl = (nx * rLux + ny * rLuy) >> 6;
  int lum = ((((RS[qi] * ndl * gSlg) >> 14) + ((RH[qi] * gCrg) >> 8) - ((SEAM[qi] * gSeamK) >> 8)) * (256 - hz)) >> 8;
  if (ndl < 0) {
    const int sl = (rSRow * -ndl) >> 6;
    if (dq < sl) {
      const int t = sl - dq;
      lum -= (((t > 8 ? gShK : (t * gShK) >> 3)) * (256 - hz)) >> 8;
    }
  }
  lum = clampi(rLumRow + lum, 0, 255);
  lum += lum >> 7;
  const int scr = pal[P_SC], scg = pal[P_SC + 1], scb = pal[P_SC + 2];
  int r = scr + (((pal[P_LC] - scr) * lum) >> 8), g = scg + (((pal[P_LC + 1] - scg) * lum) >> 8), b = scb + (((pal[P_LC + 2] - scb) * lum) >> 8);
  const int alb = 210 + ((((gt[i] >> 2) * (256 - hzf)) + 32 * hzf) >> 8);
  r = (r * alb) >> 8; g = (g * alb) >> 8; b = (b * alb) >> 8;
  // cells melt into haze with distance
  int cov = rCovFar;
  if (hzf > 0) {
    const int nf = vnoise(((2 * x - 63) * rUkF) + 0x7a0000 + gUW, rVF + 0x170000 + gVW);
    cov = clampi(rCovFar + (((nf - 128) * 56) >> 6), 0, 255);
  }
  wet += ((cov - wet) * hzf) >> 8;
  r += ((pal[P_H] - r) * rAer) >> 9; g += ((pal[P_H + 1] - g) * rAer) >> 9; b += ((pal[P_H + 2] - b) * rAer) >> 9;
  // under the water: the crust darkens, deep water takes over its colour
  const int wbr = pal[P_WB], wbg = pal[P_WB + 1], wbb = pal[P_WB + 2];
  const int dd = dl <= 6 ? 0 : dl >= 56 ? 160 : (dl - 6) * 3;
  int ur = (r * 160) >> 8, ug = (g * 160) >> 8, ub = (b * 160) >> 8;
  const int dm = (dd * wet) >> 8;
  ur += ((wbr - ur) * dm) >> 8; ug += ((wbg - ug) * dm) >> 8; ub += ((wbb - ub) * dm) >> 8;
  r += ((ur - r) * wet) >> 8; g += ((ug - g) * wet) >> 8; b += ((ub - b) * wet) >> 8;
  // the mirror: the sky read upside down, shifted and brightened where a gust ruffles it
  int wy = 0, ripY = (SIN[(j * 41 + x * 3 + gTripC) & 1023] * 70) >> 14, ripX = 0;
  if (w > 0) {
    wy = (SIN[(x * 13 + j * 71 + gTripA) & 1023] + SIN[(x * 29 - j * 149 + gTripB) & 1023]) >> 1;
    ripY += ((((w * wy) >> 14) * 2000) >> 8) + ((w * 640) >> 8);
    ripX = (((w * SIN[(x * 37 + j * 53 + gTripC * 2) & 1023]) >> 14) * 3) >> 8;
  }
  const int yq = (((HZ - 1) << 8) - (j * 166)) + ripY;
  int ym = yq >> 8, fy = yq & 255;
  if (ym < 0) { ym = 0; fy = 0; } else if (ym >= HZ - 1) { ym = HZ - 1; fy = 0; }
  int xm = x + ripX;
  xm = xm < 0 ? 0 : xm > 63 ? 63 : xm;
  const uint8_t* s0 = fb + (ym * W + xm) * 3;
  const uint8_t* s1 = s0 + W * 3;
  int mr = s0[0] + (((s1[0] - s0[0]) * fy) >> 8);
  int mg = s0[1] + (((s1[1] - s0[1]) * fy) >> 8);
  int mb = s0[2] + (((s1[2] - s0[2]) * fy) >> 8);
  const int mt = 256 - MIRG + ((w * 60) >> 8);
  mr = (mr * (256 - mt) + wbr * mt) >> 8; mg = (mg * (256 - mt) + wbg * mt) >> 8; mb = (mb * (256 - mt) + wbb * mt) >> 8;
  const int bo = dl <= 8 ? 0 : dl >= 58 ? 255 : ((dl - 8) * 255) / 50;
  const int sh = (((w * (wy > 0 ? wy : 0)) >> 14) * 100) >> 8;
  mr += ((pal[P_GL] - mr) * sh) >> 8; mg += ((pal[P_GL + 1] - mg) * sh) >> 8; mb += ((pal[P_GL + 2] - mb) * sh) >> 8;
  int rho = (((rFr + (((255 - rFr) * bo) >> 8)) * wet) >> 8);
  if (rho > 222) rho = 222;
  rho -= (rho * w * 60) >> 16;
  r += ((mr - r) * rho) >> 8; g += ((mg - g) * rho) >> 8; b += ((mb - b) * rho) >> 8;
  return ((uint32_t)clampi(r, 0, 255) << 16) | ((uint32_t)clampi(g, 0, 255) << 8) | (uint32_t)clampi(b, 0, 255);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (cq == 0) {
    PFCanvas::present();
    return;
  }

  // the dusk: blend the two keyframes either side of the knob
  {
    const int D = clampi(D12, -4096, 4096);
    const int s = D <= KD[1] ? 0 : D <= KD[2] ? 1 : 2;
    const int t = clampi(((D - KD[s]) * 256) / (KD[s + 1] - KD[s]), 0, 256);
    const int16_t* A = KF[s];
    const int16_t* B = KF[s + 1];
    for (int k = 0; k < P_NP; k++) pal[k] = A[k] + (((B[k] - A[k]) * t) >> 8);
  }
  // what has moved since the rows were last drawn: the dusk redraws everything, depth and relief the ground
  const bool fullS = D12 != lD;
  const bool fullG = fullS || d12 != ld || rq != lr;
  lD = D12;
  ld = d12;
  lr = rq;

  // ---------------------------------------------------------------- sky
  kSunX = pal[P_SX];
  kSunY = HZ - pal[P_SY];
  kGk = pal[P_GK] + ((SIN[cG >> 22] * 14) >> 14);
  kSdk = pal[P_SD];
  kThr = pal[P_CC] + ((SIN[cT1 >> 22] * 14) >> 14) + ((SIN[cT2 >> 22] * 10) >> 14);
  kUA = (int)(cA >> 10);
  kVA = (int)(cB >> 10);
  kUB = (int)(cC >> 10);
  kVB = (int)(cD >> 10);
  for (int y = HZ - 1; y >= 0; y--)
    if (fullS || ((y * 3 + fc) & 7) == 0) skyRow(y);
  for (int y = 0; y < HZ; y++) {
    const uint8_t* p = fb + y * W * 3;
    for (int x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
  }

  // ---------------------------------------------------------------- ground
  const int WK = d12 < 0 ? 6 + ((38 * (d12 + 4096)) >> 12) : 44 + ((156 * d12) >> 12);
  gWlev = WK + ((SIN[cW1 >> 22] * 14) >> 14) + ((SIN[cW2 >> 22] * 10) >> 14);
  gUW = (int)(cW3 >> 10);
  gVW = (int)(cW4 >> 10);
  gHr = 18 + ((rq * 130) >> 8);
  gIwk = 120 + ((rq * 320) >> 8);
  gSlg = 40 + ((rq * 340) >> 8);
  gCrg = (rq * 30) >> 8;
  gSeamK = (70 * (256 - rq)) >> 8;
  gShK = 30 + ((rq * 150) >> 8);
  gSlk = pal[P_SLK];
  gRq = rq;
  gTripA = (int)(cR1 >> 22);
  gTripB = (int)(cR2 >> 22);
  gTripC = (int)(cR3 >> 22);

  for (int j = 0; j < NG; j++) {
    const int y = HZ + j;
    const bool refresh = fullG || rd[j] == 1 || ((j * 5 + fc) & 7) == 0;
    // which gusts reach this row
    int ngu = 0;
    int gi[MAXG] = {0, 0, 0}, gdy[MAXG] = {0, 0, 0};
    for (int g = 0; g < MAXG; g++) {
      if (!gOn[g]) continue;
      const int dy = y - (gY[g] >> 10);
      if (((dy * dy * gIY[g]) >> 8) >= 256) continue;
      gi[ngu] = g;
      gdy[ngu] = dy * dy * gIY[g];
      ngu++;
    }
    if (refresh || ngu > 0) groundRow(j);
    uint8_t* row = fb + y * W * 3;
    if (refresh) {
      rd[j] = 0;
      for (int x = 0; x < W; x++) {
        const uint32_t c = groundLed(x, 0);
        row[x * 3] = (uint8_t)(c >> 16);
        row[x * 3 + 1] = (uint8_t)((c >> 8) & 255);
        row[x * 3 + 2] = (uint8_t)(c & 255);
      }
    }
    for (int x = 0; x < W; x++) {
      int w = 0;
      for (int q = 0; q < ngu; q++) {
        const int gq = gi[q];
        const int dxg = x - (gX[gq] >> 10);
        const int u = (dxg * dxg * gIX[gq] + gdy[q]) >> 8;
        if (u < 256) w += (GB[u] * gEnv[gq]) >> 8;
      }
      if (w > 255) w = 255;
      if (w > 0) {
        const uint32_t c = groundLed(x, w);
        PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)((c >> 8) & 255), (uint8_t)(c & 255));
      } else {
        PFCanvas::setPixel(x, y, row[x * 3], row[x * 3 + 1], row[x * 3 + 2]);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace SaltMirror
