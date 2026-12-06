// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Night Pass
// Author:  patternflow-lab
// Lineage: original, pattern round 357; the pinhole ground-plane mapping of a pitched camera for the perspective, a hashed value-noise world for the lights, and a mip-mapped scrolling cloud tile
// Twin:    incoming/pattern-study/patterns/night-pass.js (the JavaScript is the source of truth)
//
// The device's copy of Night Pass, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The ground is a table of cells hashed from the camera's place, so
// nothing about it is stored. A frame walks the rows of cells the window can
// see, one value-noise lookup pair for each, and adds the towns as discs and
// the roads as one-LED lines into two 8-bit sums. The clouds are two scrolling
// tiles read a row at a time through four mip levels, and each LED does one
// blend of them. No libm call runs after setup(), nothing is allocated after
// it, and the statics come to about 21 KB beside 32 KB from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace NightPass {
const char* NAME = "Night Pass";
const char* const KNOB_LABELS[4] = {"Cloud", "Storm", "Gaze", "Dawn"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int HC = 2048;  // the camera's height above the ground, Q8 cells
constexpr int NS = 3;     // storms
constexpr int NODE = 128;

// knobs, opening where the Lab opens them
float cloud = 0.0f;
float storm = 2.0f;
float gaze = 0.0f;
float dawn = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int d64(int64_t a, int64_t b) { return (int)(a / b); }

// ---------------------------------------------------------------- tables
int16_t SIN[4096];  // Q14, 4096 steps a turn
uint8_t PAL[256 * 3];
uint8_t NIGHT[64 * 3];
uint8_t DAWN[64 * 3];
uint8_t SUNC[64 * 3];
uint16_t GLO[256];
uint16_t COR[256];
uint8_t CLT[256];
uint8_t PN[256];
uint8_t PM[256];
uint8_t RAD[256];
uint8_t BRT[256];
uint8_t FLE[4 * 72];
uint8_t CT0[64 * 64];
uint8_t CT1[32 * 32];
uint8_t CT2[16 * 16];
uint8_t CT3[8 * 8];
const uint8_t* CTS[4] = {CT0, CT1, CT2, CT3};
uint8_t CURV[W];
uint8_t STB[(W * H) >> 3];  // the stars, one bit a LED
uint8_t CLC[256];           // cloud density by the noise at this frame's cover

// ---------------------------------------------------------------- state
bool inited = false;
int cq = 128, sq = 128, gq = 128, dq = 15;
int cqe = 128, dqe = 15;
uint32_t camV = 0;
int camU = 0;
uint32_t pk = 0, pj = 0, pd = 0, pe = 0, pu = 0, pu2 = 0, pv = 0, pg = 0, ph = 0, pf = 0, pw3 = 0, pw4 = 0;
int wuA = 0, wvA = 0, wuB = 0, wvB = 0;
int sdA = 0, sdB = 0;
int yhQ8 = 0, tp = 0, cp = 0, sqp = 0, hctp = 0;
int sact[NS], su[NS], sd[NS], sr[NS], sw[NS], sage[NS], spat[NS];
int sfu[NS], sfd[NS], sfr[NS], sbur[NS];
uint8_t* Ia = nullptr;  // town cores and roads, W * H
uint8_t* Ib = nullptr;  // halos and the far glow
uint8_t* Fa = nullptr;  // lightning
uint8_t* Ca = nullptr;  // the storms' own cloud
uint8_t stripA[65], stripB[65], VV[W + 1];
uint8_t nOk[2][NODE];
int nX[2][NODE], nY[2][NODE], nW[2][NODE];

static uint32_t hs(int a, int b, int s) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)s * 1442695041u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

// the integer square root, exact
static uint32_t isqrt64(uint64_t n) {
  uint64_t r = 0, b = 1ull << 62;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return (uint32_t)r;
}

// value noise on a lattice of sp cells, 0..255
static int vn(int iu, int iv, int sp, int seed) {
  const int i0 = iu / sp;
  const int j0 = iv / sp;
  const int fu = iu - i0 * sp;
  const int fv = iv - j0 * sp;
  int tu = ((fu * 2 + 1) * 256) / (2 * sp);
  int tv = ((fv * 2 + 1) * 256) / (2 * sp);
  tu = (tu * tu * (768 - 2 * tu)) >> 16;
  tv = (tv * tv * (768 - 2 * tv)) >> 16;
  const int a = (int)(hs(i0, j0, seed) >> 24);
  const int b = (int)(hs(i0 + 1, j0, seed) >> 24);
  const int c = (int)(hs(i0, j0 + 1, seed) >> 24);
  const int d = (int)(hs(i0 + 1, j0 + 1, seed) >> 24);
  const int top = a * 256 + (b - a) * tu;
  const int bot = c * 256 + (d - c) * tu;
  return (top * 256 + (bot - top) * tv) >> 16;
}

// the same noise with the four corner hashes of the last lattice cell kept in C, for a row of cells that shares them
static int vnc(int* C, int iu, int iv, int sp, int seed) {
  const int i0 = iu / sp;
  const int j0 = iv / sp;
  if (C[0] != i0 || C[1] != j0) {
    C[0] = i0;
    C[1] = j0;
    C[2] = (int)(hs(i0, j0, seed) >> 24);
    C[3] = (int)(hs(i0 + 1, j0, seed) >> 24);
    C[4] = (int)(hs(i0, j0 + 1, seed) >> 24);
    C[5] = (int)(hs(i0 + 1, j0 + 1, seed) >> 24);
  }
  const int fu = iu - i0 * sp;
  const int fv = iv - j0 * sp;
  int tu = ((fu * 2 + 1) * 256) / (2 * sp);
  int tv = ((fv * 2 + 1) * 256) / (2 * sp);
  tu = (tu * tu * (768 - 2 * tu)) >> 16;
  tv = (tv * tv * (768 - 2 * tv)) >> 16;
  const int a = C[2], b = C[3], c = C[4], d = C[5];
  const int top = a * 256 + (b - a) * tu;
  const int bot = c * 256 + (d - c) * tu;
  return (top * 256 + (bot - top) * tv) >> 16;
}
static int NC[4][6];

struct Pt {
  int16_t x, r, g, b;
};

// piecewise-linear colour ramps from control points
static void ramp(uint8_t* out, int n, const Pt* pts, int np) {
  for (int i = 0; i < n; i++) {
    int k = 0;
    while (k < np - 2 && i >= pts[k + 1].x) k++;
    const Pt& p0 = pts[k];
    const Pt& p1 = pts[k + 1];
    const int t = p1.x == p0.x ? 0 : clampi(((i - p0.x) * 256) / (p1.x - p0.x), 0, 256);
    out[i * 3] = (uint8_t)(p0.r + (((p1.r - p0.r) * t) >> 8));
    out[i * 3 + 1] = (uint8_t)(p0.g + (((p1.g - p0.g) * t) >> 8));
    out[i * 3 + 2] = (uint8_t)(p0.b + (((p1.b - p0.b) * t) >> 8));
  }
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  {
    static const Pt pal[] = {{0, 0, 0, 0},       {12, 26, 7, 0},      {40, 110, 34, 4},   {90, 225, 92, 14},
                             {150, 255, 150, 44}, {210, 255, 205, 110}, {255, 255, 245, 205}};
    ramp(PAL, 256, pal, 7);
    static const Pt night[] = {{0, 104, 56, 26}, {1, 62, 76, 112}, {2, 22, 74, 60}, {3, 16, 86, 46}, {5, 12, 62, 34},
                               {7, 30, 32, 20},  {10, 26, 10, 10}, {14, 10, 6, 12}, {24, 3, 3, 9},    {63, 0, 0, 4}};
    ramp(NIGHT, 64, night, 10);
    static const Pt dawnp[] = {{0, 255, 232, 176}, {1, 255, 170, 76}, {3, 245, 104, 52}, {6, 196, 72, 84}, {10, 120, 62, 136},
                               {16, 54, 64, 176},  {26, 26, 46, 138}, {40, 12, 26, 84},  {63, 3, 8, 30}};
    ramp(DAWN, 64, dawnp, 9);
    static const Pt sunc[] = {{0, 190, 70, 36}, {6, 250, 130, 64}, {16, 255, 196, 128}, {40, 255, 232, 196}, {63, 255, 246, 226}};
    ramp(SUNC, 64, sunc, 5);
  }
  for (int i = 0; i < 256; i++) {
    const int u = ((256 - i) * (256 - i)) >> 8;
    GLO[i] = (uint16_t)((u * u) >> 8);
    COR[i] = (uint16_t)u;
    const int t = clampi((i - 70) * 2, 0, 255);
    CLT[i] = (uint8_t)((t * t * (768 - 2 * t)) >> 16);
    int v;
    if (i < 104) v = 2;
    else if (i < 124) v = 2 + ((i - 104) * 190) / 20;
    else if (i < 150) v = 192 - ((i - 124) * 40) / 26;
    else if (i < 200) v = 152 - ((i - 150) * 112) / 50;
    else v = 40 - ((i - 200) * 16) / 55;
    PN[i] = (uint8_t)v;
    const int q = (i * i) >> 8;
    PM[i] = (uint8_t)(150 + ((q * 105) >> 8));
    const int u2 = (i * i) >> 8;
    const int u3 = (u2 * i) >> 8;
    RAD[i] = (uint8_t)(58 + ((u3 * 110) >> 8));
    BRT[i] = (uint8_t)(120 + ((u2 * 130) >> 8));
  }
  {
    static const int starts[4][5] = {{0, 5, 9, -1, -1}, {0, 3, 7, 14, -1}, {0, 8, -1, -1, -1}, {0, 4, 6, 11, 18}};
    static const int amps[4][5] = {{255, 200, 160, 0, 0}, {255, 140, 220, 120, 0}, {255, 190, 0, 0, 0}, {220, 255, 120, 200, 100}};
    for (int p = 0; p < 4; p++) {
      for (int t = 0; t < 72; t++) {
        int v = 0;
        for (int k = 0; k < 5 && starts[p][k] >= 0; k++) {
          const int dt = t - starts[p][k];
          if (dt < 0) continue;
          int e = amps[p][k];
          for (int j = 0; j < dt && e > 0; j++) e = (e * 205) >> 8;
          v += e;
        }
        FLE[p * 72 + t] = (uint8_t)(v > 255 ? 255 : v);
      }
    }
  }
  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 64; x++) {
      int sum = 0;
      for (int k = 0; k < 4; k++) {
        const int n = 4 << k;
        const int sp = 64 / n;
        const int i0 = x / sp;
        const int j0 = y / sp;
        int tu = (((x - i0 * sp) * 2 + 1) * 256) / (2 * sp);
        int tv = (((y - j0 * sp) * 2 + 1) * 256) / (2 * sp);
        tu = (tu * tu * (768 - 2 * tu)) >> 16;
        tv = (tv * tv * (768 - 2 * tv)) >> 16;
        const int a = (int)(hs(i0 % n, j0 % n, 4000 + k) >> 24);
        const int b = (int)(hs((i0 + 1) % n, j0 % n, 4000 + k) >> 24);
        const int c = (int)(hs(i0 % n, (j0 + 1) % n, 4000 + k) >> 24);
        const int d = (int)(hs((i0 + 1) % n, (j0 + 1) % n, 4000 + k) >> 24);
        const int top = a * 256 + (b - a) * tu;
        const int bot = c * 256 + (d - c) * tu;
        const int v = (top * 256 + (bot - top) * tv) >> 16;
        sum += v * (8 >> k);
      }
      CT0[y * 64 + x] = (uint8_t)(sum / 15);
    }
  }
  for (int y = 0; y < 32; y++)
    for (int x = 0; x < 32; x++)
      CT1[y * 32 + x] = (uint8_t)((CT0[(2 * y) * 64 + 2 * x] + CT0[(2 * y) * 64 + 2 * x + 1] + CT0[(2 * y + 1) * 64 + 2 * x] + CT0[(2 * y + 1) * 64 + 2 * x + 1] + 2) >> 2);
  for (int y = 0; y < 16; y++)
    for (int x = 0; x < 16; x++)
      CT2[y * 16 + x] = (uint8_t)((CT1[(2 * y) * 32 + 2 * x] + CT1[(2 * y) * 32 + 2 * x + 1] + CT1[(2 * y + 1) * 32 + 2 * x] + CT1[(2 * y + 1) * 32 + 2 * x + 1] + 2) >> 2);
  for (int y = 0; y < 8; y++)
    for (int x = 0; x < 8; x++)
      CT3[y * 8 + x] = (uint8_t)((CT2[(2 * y) * 16 + 2 * x] + CT2[(2 * y) * 16 + 2 * x + 1] + CT2[(2 * y + 1) * 16 + 2 * x] + CT2[(2 * y + 1) * 16 + 2 * x + 1] + 2) >> 2);
  for (int x = 0; x < W; x++) {
    const int dx = 2 * x - 63;
    CURV[x] = (uint8_t)((dx * dx * 5) >> 12);
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++)
      if ((hs(x, y, 777) >> 24) < 2) STB[(y * W + x) >> 3] |= (uint8_t)(1 << ((y * W + x) & 7));
  if (!Ia) {
    Ia = (uint8_t*)PFMem::alloc(W * H);
    Ib = (uint8_t*)PFMem::alloc(W * H);
    Fa = (uint8_t*)PFMem::alloc(W * H);
    Ca = (uint8_t*)PFMem::alloc(W * H);
  }
}

static void init() {
  const uint32_t seed = esp_random();
  sdA = (int)(seed & 0x3fffffffu);
  sdB = (int)((seed >> 8) ^ 0x2545f491u);
  camV = 8192u << 16;
  camU = 0;
  for (int i = 0; i < NS; i++) {
    sact[i] = 0;
    sage[i] = -1;
    sw[i] = 1500000;
    su[i] = sd[i] = sr[i] = spat[i] = sfu[i] = sfd[i] = sfr[i] = sbur[i] = 0;
  }
  inited = true;
}

// where a point on the ground lands on the panel: lateral u and forward d from the camera, Q8 cells
static int PXq = 0, PYq = 0, PSq = 0, PGq = 0;
static bool proj(int u, int d) {
  const int g = d + hctp;
  if (g < 192) return false;
  const int num = HC - d64((int64_t)tp * d, 65536);
  const int s = d64((int64_t)cp * g, 65536);
  PYq = 1024 + d64((int64_t)1024 * num, g);
  PXq = 512 + d64((int64_t)1024 * u, s);
  PSq = s;
  PGq = g;
  return true;
}

// the vertical radius that goes with a horizontal one, both Q4, at most 250 LEDs
static inline int ryOf(int rx, int rat) {
  const int v = d64((int64_t)rx * rat, 65536);
  return v > 4000 ? 4000 : v;
}

// add one light into a buffer: centre and radii Q4. A broad soft light is worked out once for each block of
// 2 or 4 LEDs a side (sh 1 or 2) at the block's centre, so a halo as wide as the panel costs a fraction of its area.
static int CX[W];
static void disc(uint8_t* A, int cx, int cy, int rx, int ry, const uint16_t* lut, int wt, int sh) {
  if (wt <= 0) return;
  if (cx + rx < 0 || cx - rx >= W * 16 || cy + ry < 0 || cy - ry >= H * 16) return;
  const int bs = 1 << sh, bh = 8 << sh;
  const int x0 = (clampi((cx - rx) >> 4, 0, W - 1) >> sh) << sh, x1 = clampi((cx + rx) >> 4, 0, W - 1);
  const int y0 = (clampi((cy - ry) >> 4, 0, H - 1) >> sh) << sh, y1 = clampi((cy + ry) >> 4, 0, H - 1);
  const int ix = 268435456 / (rx * rx);
  const int iy = 268435456 / (ry * ry);
  int n = 0;
  for (int x = x0; x <= x1; x += bs) {
    const int dx = (x << 4) + bh - cx;
    CX[n++] = (dx * dx * ix) >> 4;
  }
  for (int y = y0; y <= y1; y += bs) {
    const int dy = (y << 4) + bh - cy;
    const int ty = (dy * dy * iy) >> 4;
    int i = 0;
    for (int x = x0; x <= x1; x += bs, i++) {
      const int idx = (CX[i] + ty) >> 16;
      if (idx > 255) continue;
      const int add = (lut[idx] * wt) >> 8;
      if (add == 0) continue;
      for (int yy = y; yy < y + bs; yy++) {
        for (int xx = x; xx < x + bs; xx++) {
          const int p = yy * W + xx;
          const int v = A[p] + add;
          A[p] = (uint8_t)(v > 255 ? 255 : v);
        }
      }
    }
  }
}

// a block size for a light of these radii
static inline int shFor(int rx, int ry) { return (rx >= 800 && ry >= 400) ? 2 : (rx >= 96 && ry >= 64) ? 1 : 0; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cloud, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &storm, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gaze, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dawn, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!inited) init();

  cq = PFMath::ifloor((cloud + 1.0f) * 128.0f + 0.5f);
  sq = PFMath::ifloor(storm * 64.0f + 0.5f);
  gq = PFMath::ifloor((gaze + 1.0f) * 128.0f + 0.5f);
  dq = PFMath::ifloor(dawn * 256.0f + 0.5f);

  uint32_t usu = (uint32_t)(dt * 1000000.0f + 0.5f);
  if (usu > 200000u) usu = 200000u;
  const int us = (int)usu;
  const int tk = (int)(usu >> 8);
  pk += usu * 31u;
  pj += usu * 53u;
  pd += usu * 34u;
  pe += usu * 61u;
  pu += usu * 11u;
  pu2 += usu * 7u;
  pv += usu * 19u;
  pg += usu * 48u;
  ph += usu * 31u;
  pf += usu * 2900u;
  pw3 += usu * 17u;
  pw4 += usu * 41u;

  // the weather and the light wander by a sixth of the range either way over minutes
  cqe = clampi(cq + ((SIN[(pk >> 20) & 4095u] * 44 + SIN[(pj >> 20) & 4095u] * 32 + SIN[(pw3 >> 20) & 4095u] * 24) >> 14), 0, 256);
  dqe = clampi(dq + ((SIN[(pd >> 20) & 4095u] * 40 + SIN[(pe >> 20) & 4095u] * 26 + SIN[(pw4 >> 20) & 4095u] * 20) >> 14), 0, 256);

  // the track: forward at a pace that breathes, sideways in a slow S
  const int vc = 3600 + ((SIN[(pv >> 20) & 4095u] * 500) >> 14);
  const int dv16 = (vc * tk * 67) >> 14;
  camV += (uint32_t)dv16;
  const int cuNew = (SIN[(pu >> 20) & 4095u] * 3 + SIN[(pu2 >> 20) & 4095u] * 2) >> 6;
  const int du8 = cuNew - camU;
  camU = cuNew;
  const int dv8 = dv16 >> 8;

  // the cloud layers drift on their own winds
  wuA = (wuA + ((2400 * tk * 67) >> 14)) & 4194303;
  wvA = (wvA + ((1500 * tk * 67) >> 14)) & 4194303;
  wuB = (wuB + ((900 * tk * 67) >> 14)) & 4194303;
  wvB = (wvB + ((3100 * tk * 67) >> 14)) & 4194303;

  // the camera: the gaze sets the pitch, tan(pitch) from where the horizon falls
  yhQ8 = -6144 + gq * 124;
  tp = (16256 - yhQ8) * 4;
  const int one = 65536 + d64((int64_t)tp * tp, 65536);
  sqp = (int)isqrt64((uint64_t)one * 65536ull);
  cp = d64(4294967296ll, sqp);
  hctp = d64((int64_t)HC * tp, 65536);

  // the storms
  const int nst = sq == 0 ? 0 : sq <= 160 ? 1 : sq <= 224 ? 2 : 3;
  const int rate = 7000000 - sq * 20000;
  for (int i = 0; i < NS; i++) {
    if (sact[i]) {
      sd[i] -= dv8;
      su[i] -= du8;
      if (sd[i] < 1536 || (i >= nst && sage[i] < 0)) sact[i] = 0;
    }
    if (!sact[i] && i < nst) {
      const uint32_t a = esp_random();
      const uint32_t b = esp_random();
      sact[i] = 1;
      sd[i] = (7 + (int)((a >> 8) % 17u)) * 256;
      su[i] = ((((int)((a >> 20) & 4095u)) - 2048) * sd[i]) >> 12;
      sr[i] = 480 + (int)((b >> 8) % 400u);
      sage[i] = -1;
      sw[i] = 400000 + (int)((b >> 4) & 1023u) * 1000 + (i == 0 ? 0 : 1500000);
      sbur[i] = 0;
    }
    if (sact[i]) {
      if (sage[i] >= 0) {
        sage[i] += us;
        if ((sage[i] >> 14) >= 72) sage[i] = -1;
      }
      sw[i] -= us;
      if (sw[i] <= 0 && sage[i] < 0) {
        const uint32_t a = esp_random();
        const uint32_t b = esp_random();
        sage[i] = 0;
        spat[i] = (int)((a >> 4) & 3u);
        sfu[i] = ((((int)((a >> 8) & 4095u)) - 2048) * sr[i]) >> 12;
        sfd[i] = ((((int)((a >> 20) & 4095u)) - 2048) * sr[i]) >> 12;
        sfr[i] = 400 + (int)((b >> 8) & 255u);
        if (sbur[i] > 0) {
          sbur[i]--;
          sw[i] = 250000 + (int)((b >> 20) & 1023u) * 500;
        } else {
          sw[i] = rate + (int)((b >> 4) & 4095u) * 1200;
          if (((b >> 16) & 7u) == 0) sbur[i] = 3;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- draw
// a road: one soft LED-wide line between two points, Q4, weight 0..255, added into A
static void line(uint8_t* A, int x0, int y0, int x1, int y1, int w) {
  const int dx = x1 - x0, dy = y1 - y0;
  const int adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
  const int n = (adx > ady ? adx : ady) >> 4;
  if (n < 1 || n > 90) return;
  if ((x0 < -512 && x1 < -512) || (x0 > 1536 && x1 > 1536) || (y0 < -512 && y1 < -512) || (y0 > 2560 && y1 > 2560)) return;
  const int sx = (dx * 256) / n, sy = (dy * 256) / n;
  int px = x0 * 256 - 2048, py = y0 * 256 - 2048;
  for (int k = 0; k <= n; k++) {
    const int ix = px >> 12, iy = py >> 12;
    const int fx = (px >> 8) & 15, fy = (py >> 8) & 15;
    const int w00 = ((16 - fx) * (16 - fy) * w) >> 8, w10 = (fx * (16 - fy) * w) >> 8;
    const int w01 = ((16 - fx) * fy * w) >> 8, w11 = (fx * fy * w) >> 8;
    for (int q = 0; q < 4; q++) {
      const int xx = ix + (q & 1), yy = iy + (q >> 1);
      if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
      const int v = A[yy * W + xx] + (q == 0 ? w00 : q == 1 ? w10 : q == 2 ? w01 : w11);
      A[yy * W + xx] = (uint8_t)(v > 255 ? 255 : v);
    }
    px += sx;
    py += sy;
  }
}

static void cityPass() {
  const int ivc = (int)(camV >> 16);
  const int fracV8 = (int)((camV >> 8) & 255u);
  // the nearest the ground gets: the bottom row's distance, less a margin
  const int trb = 127 * 512;
  const int dnb = tp + trb;
  int dmin;
  if (dnb > 0) {
    const int nb = 65536 - d64((int64_t)tp * trb, 65536);
    dmin = imax(256, d64((int64_t)HC * nb, dnb) - 768);
  } else {
    dmin = 99999;
  }
  const int dmax = 24 * 256;
  const int sd0 = sdA, sd1 = sdA + 1, sd2 = sdB, sd3 = sdB + 1, sd4 = sdA + 2, sd5 = sdA + 3;
  const int kNear = imax(0, (dmin - 128 + fracV8) / 256);
  const int ubase = (camU >> 8) - 64 + 4096;
  int cur = 0;
  int prevK = -9;
  for (int k = kNear; k < 32; k++) {
    const int dqq = k * 256 + 128 - fracV8;
    if (dqq < dmin) continue;
    if (dqq > dmax) break;
    const int iv = ivc + k;
    const int g = dqq + hctp;
    if (g < 192) continue;
    const int s = d64((int64_t)cp * g, 65536);
    const int wl = (s * 34) >> 6;
    const int u0 = (camU - wl) >> 8;
    const int u1 = ((camU + wl) >> 8) + 1;
    const int pv_ = cur ^ 1;
    const bool havePrev = prevK == k - 1;
    for (int q = 0; q < 4; q++) NC[q][0] = -1;
    memset(nOk[cur], 0, NODE);
    bool leftOk = false;
    int leftX = 0, leftY = 0, leftW = 0;
    for (int iu = u0; iu <= u1; iu++) {
      const int ua = iu + 4096;
      const int ni = ua - ubase;
      const int n = (vnc(NC[0], ua, iv, 9, sd0) * 3 + vnc(NC[1], ua, iv, 4, sd1)) >> 2;
      const int pn = PN[n];
      if (pn == 0) {
        leftOk = false;
        continue;
      }
      const uint32_t h = hs(ua, iv, sd4);
      const int b0 = (int)(h >> 24);
      if (b0 >= (pn > 127 ? 255 : pn * 2)) {
        leftOk = false;
        continue;
      }
      const int m = (vnc(NC[2], ua, iv, 5, sd2) * 3 + vnc(NC[3], ua, iv, 2, sd3)) >> 2;
      const int p = (pn * PM[m]) >> 8;
      if (b0 >= p * 2) {
        leftOk = false;
        continue;
      }
      const int b1 = (int)((h >> 16) & 255u);
      const int cu = iu * 256 + 8 + (((int)((h >> 8) & 255u) * 240) >> 8) - camU;
      const int cd = dqq - 128 + 8 + (((int)(h & 255u) * 240) >> 8);
      if (!proj(cu, cd)) {
        leftOk = false;
        continue;
      }
      const bool town = b0 < p;
      const int brt = town ? BRT[b1] : 70;
      const int nw = brt >> 1;
      if (ni >= 0 && ni < NODE) {
        nOk[cur][ni] = 1;
        nX[cur][ni] = PXq;
        nY[cur][ni] = PYq;
        nW[cur][ni] = nw;
      }
      // roads to the node on the left and the node nearer the camera
      if (leftOk && (int)(hs(ua, iv, sd5) >> 24) < 100) line(Ia, leftX, leftY, PXq, PYq, ((leftW + nw) * 3) >> 3);
      if (havePrev && ni >= 0 && ni < NODE && nOk[pv_][ni] && (int)(hs(ua, iv, sd5 + 1) >> 24) < 100) {
        line(Ia, nX[pv_][ni], nY[pv_][ni], PXq, PYq, ((nW[pv_][ni] + nw) * 3) >> 3);
      }
      leftOk = true;
      leftX = PXq;
      leftY = PYq;
      leftW = nw;
      if (!town) continue;
      // the core and the halo, each at least about a LED wide, dimmed by the area they lose
      const int rad = RAD[b1];
      int rxc = imin(1300, d64((int64_t)rad * 1024, PSq));
      int rxg = rxc * 3;
      const int rat = d64((int64_t)HC * sqp, PGq);
      int ryc = ryOf(rxc, rat);
      int ryg = ryOf(rxg, rat);
      int wc = brt;
      int wg = brt >> 2;
      if (rxc < 20) {
        wc = (wc * rxc) / 20;
        rxc = 20;
      }
      if (ryc < 14) {
        wc = (wc * ryc) / 14;
        ryc = 14;
      }
      if (rxg < 36) {
        wg = (wg * rxg) / 36;
        rxg = 36;
      }
      if (ryg < 24) {
        wg = (wg * ryg) / 24;
        ryg = 24;
      }
      disc(Ib, PXq, PYq, rxg, ryg, GLO, wg, shFor(rxg, ryg));
      disc(Ia, PXq, PYq, rxc, ryc, COR, wc, shFor(rxc >> 1, ryc >> 1));
    }
    prevK = k;
    cur = pv_;
  }
}

static void flashPass() {
  for (int i = 0; i < NS; i++) {
    if (!sact[i]) continue;
    // the storm's own cloud: a tall anvil that stands over the deck whatever the cover
    if (proj(su[i], sd[i])) {
      const int ks = 128 + sq;  // the cells grow with the knob
      const int rx = imin(4000, d64((int64_t)sr[i] * 9 * 512 * ks, (int64_t)PSq * 256));
      const int rat = d64((int64_t)HC * sqp, PGq);
      const int rxa = imax(rx, 48), rya = imax(ryOf(rx, rat), 32);
      disc(Ca, PXq, PYq, rxa, rya, GLO, 220, shFor(rxa, rya));
      // the cell glows from inside between the flashes, a slow breathing and a quick flutter
      const int amb = ((28 + (((SIN[((pf >> 20) + (uint32_t)(i * 1365)) & 4095u] + 16384) * 40) >> 15) + (((SIN[((pf >> 18) + (uint32_t)(i * 700)) & 4095u] + 16384) * 28) >> 15)) * ks) >> 8;
      disc(Fa, PXq, PYq, rxa, rya, GLO, amb, shFor(rxa, rya));
    }
    if (sage[i] < 0) continue;
    const int amp = FLE[spat[i] * 72 + (sage[i] >> 14)];
    if (amp == 0) continue;
    if (!proj(su[i] + sfu[i], sd[i] + sfd[i])) continue;
    const int rx = imin(1300, d64((int64_t)sfr[i] * 1024, PSq));
    const int rat = d64((int64_t)HC * sqp, PGq);
    const int ry = ryOf(rx, rat);
    const int rxh = imax(rx * 3, 40), ryh = imax(ry * 3, 28);
    disc(Fa, PXq, PYq, rxh, ryh, GLO, amp, shFor(rxh, ryh));
    disc(Fa, PXq, PYq, imax(rx >> 1, 24), imax(ry >> 1, 16), COR, (amp * 3) >> 2, 0);
  }
}

// the lights too far to tell apart, as a glow along the horizon: the town density sampled every 8 LEDs for one row
// into FW, and drawn on that row and the one below it
static uint8_t FW[W];
static void farRow(int d, int s) {
  const int iv = (int)(((camV >> 8) + (uint32_t)d) >> 8);
  const int sd0 = sdA, sd1 = sdA + 1, sd2 = sdB;
  // fades in over the last eighth of the nearer lights
  const int rmp = d > 20 * 256 ? ((d - 20 * 256) >> 5) : 0;
  int amp = rmp > 64 ? 64 : rmp;
  if (d > 70 * 256) amp = (amp * (256 - (d > 130 * 256 ? 160 : ((d - 70 * 256) * 160) / (60 * 256)))) >> 8;
  int prev = 0;
  for (int k = 0; k <= 8; k++) {
    const int x = k == 8 ? 63 : k * 8;
    const int u = camU + (((2 * x - 63) * s) >> 7);
    const int iu = (u >> 8) + 4096;
    int sum = 0;
    for (int j = -1; j <= 1; j++) {
      const int n = (vn(iu, iv + j * 3, 9, sd0) * 3 + vn(iu, iv + j * 3, 4, sd1)) >> 2;
      const int m = vn(iu, iv + j * 3, 5, sd2);
      sum += PN[n] * PM[m];
    }
    const int v = (sum * amp) >> 17;
    if (k > 0) {
      const int x0 = (k - 1) * 8;
      const int span = x - x0;
      for (int j = 1; j <= span; j++) FW[x0 + j] = (uint8_t)(prev + (((v - prev) * j) / span));
    } else {
      FW[0] = (uint8_t)v;
    }
    prev = v;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !Ia) {
    PFCanvas::present();
    return;
  }
  memset(Ia, 0, W * H);
  memset(Ib, 0, W * H);
  memset(Fa, 0, W * H);
  memset(Ca, 0, W * H);
  cityPass();
  flashPass();

  const int dqv = dqe;
  const int cqv = cqe;
  const int yhRow = ((yhQ8 - 128) >> 8) + 1;
  const int cover = (cqv - 128) >> 1;

  // the sky above the limb, by rows above it: night and dawn blended
  uint8_t SKY[64 * 3];
  for (int i = 0; i < 64 * 3; i++) SKY[i] = (uint8_t)(NIGHT[i] + (((DAWN[i] - NIGHT[i]) * dqv) >> 8));
  const int starK = 256 - dqv;

  // where the sun's day begins on the ground: beyond this forward distance, Q8 cells
  const int dterm = (60 - ((dqv * 46) >> 8)) * 256;

  const uint8_t* A = Ia;
  const uint8_t* B = Ib;
  const uint8_t* F = Fa;
  const uint8_t* CA = Ca;
  for (int i = 0; i < 256; i++) CLC[i] = CLT[clampi(i + cover, 0, 255)];
  const int TRB = 512;
  const int ph1 = (int)(pg >> 20), ph2 = (int)(ph >> 20);
  int farY = -9;
  for (int y = 0; y < H; y++) {
    const int tr = (2 * y - 127) * TRB;
    const int dn = tp + tr;
    // the ground's row geometry
    int d = 60000;
    if (dn > 0) {
      const int nn = 65536 - d64((int64_t)tp * tr, 65536);
      d = imin(60000, d64((int64_t)HC * nn, dn));
    }
    const int g = d + hctp;
    const int s = d64((int64_t)cp * g, 65536);
    const bool isGround = y >= yhRow;
    uint32_t tuA0 = 0, tuB0 = 0;
    int stepA = 0, lvlA = 0, stepB = 0, lvlB = 0, con = 256;
    if (isGround) {
      const int su16 = s * 4;
      const int tr2 = (2 * (y + 1) - 127) * TRB;
      const int dn2 = tp + tr2;
      const int dnext = dn2 <= 0 ? d : imin(60000, d64((int64_t)HC * (65536 - d64((int64_t)tp * tr2, 65536)), dn2));
      const int vstep = (dnext > d ? dnext - d : d - dnext) << 8;
      const uint32_t vabs = camV + ((uint32_t)d << 8);
      // the cloud's contrast fades with the texels' size on the panel and with distance; far rows are flat
      const int mA = su16 * 2 > vstep * 2 ? su16 * 2 : vstep * 2;
      const int cm = mA < 393216 ? 256 : mA > 1572864 ? 0 : 256 - ((mA - 393216) * 256) / 1179648;
      const int cdd = d < 14000 ? 256 : d > 36000 ? 0 : 256 - ((d - 14000) * 256) / 22000;
      con = cm < cdd ? cm : cdd;
      if (con > 0) {
        // layer A: 2 texels a cell; layer B: 3
        for (int L = 0; L < 2; L++) {
          const int sc = L == 0 ? 2 : 3;
          uint8_t* strip = L == 0 ? stripA : stripB;
          const int wu = L == 0 ? wuA : wuB;
          const int wv = L == 0 ? wvA : wvB;
          const int step = su16 * sc;
          const int vs = vstep * sc;
          const int m = step > vs ? step : vs;
          const int lv = m < 98304 ? 0 : m < 196608 ? 1 : m < 393216 ? 2 : 3;
          const uint32_t tv = (vabs * (uint32_t)sc + (uint32_t)wv) & 4194303u;
          const uint8_t* tex = CTS[lv];
          const int sz = 64 >> lv;
          const int r0 = (int)((tv >> (16 + lv)) & (uint32_t)(sz - 1));
          const int r1 = (r0 + 1) & (sz - 1);
          const int fr = (int)((tv >> (8 + lv)) & 255u);
          for (int i = 0; i < sz; i++) {
            const int a = tex[r0 * sz + i], b = tex[r1 * sz + i];
            strip[i] = (uint8_t)(a + (((b - a) * fr) >> 8));
          }
          strip[sz] = strip[0];
          const uint32_t tu0 = ((uint32_t)(camU * 256) * (uint32_t)sc + (uint32_t)wu - (uint32_t)((step * 63) >> 1)) & 4194303u;
          if (L == 0) {
            tuA0 = tu0;
            stepA = step;
            lvlA = lv;
          } else {
            tuB0 = tu0;
            stepB = step;
            lvlB = lv;
          }
        }
        // the noise the clouds take, every other LED and the last, the ones between averaged
        const int szA = 64 >> lvlA, szB = 64 >> lvlB;
        for (int x = 0; x < W; x = x == 62 ? 63 : x + 2) {
          const uint32_t iA = (tuA0 + (uint32_t)(x * stepA)) & 4194303u;
          const int ia = (int)((iA >> (16 + lvlA)) & (uint32_t)(szA - 1));
          const int a0 = stripA[ia], a1 = stripA[ia + 1];
          const int va = a0 + (((a1 - a0) * (int)((iA >> (8 + lvlA)) & 255u)) >> 8);
          const uint32_t iB = (tuB0 + (uint32_t)(x * stepB)) & 4194303u;
          const int ib = (int)((iB >> (16 + lvlB)) & (uint32_t)(szB - 1));
          const int b0 = stripB[ib], b1 = stripB[ib + 1];
          const int vb = b0 + (((b1 - b0) * (int)((iB >> (8 + lvlB)) & 255u)) >> 8);
          VV[x] = (uint8_t)clampi(128 + (((((va * 5 + vb * 3) >> 3) - 128) * con * 3) >> 9), 0, 255);
        }
        for (int x = 1; x < 63; x += 2) VV[x] = (uint8_t)((VV[x - 1] + VV[x + 1] + 1) >> 1);
        VV[W] = VV[W - 1];
      } else {
        memset(VV, 128, W + 1);
      }
      if (d > 20 * 256) {
        if (y - farY >= 2) {
          farRow(d, s);
          farY = y;
        }
        uint8_t* fb = Ib + y * W;
        for (int x = 0; x < W; x++) {
          const int t = fb[x] + FW[x];
          fb[x] = (uint8_t)(t > 255 ? 255 : t);
        }
      }
    }
    // the day side: how far this row is into it, and its colour
    int sunw = 0;
    int sr_ = 0, sg_ = 0, sb_ = 0;
    if (isGround && d > dterm) {
      sunw = ((d - dterm) * 256) / 2048;
      if (sunw > 256) sunw = 256;
      sunw = (sunw * dqv) >> 8;
      int ci = (d - dterm) >> 8;
      if (ci > 63) ci = 63;
      sr_ = SUNC[ci * 3];
      sg_ = SUNC[ci * 3 + 1];
      sb_ = SUNC[ci * 3 + 2];
    }
    // moonlight on the cloud and the haze of the air toward the horizon
    const int far_ = d > 9000 ? ((d - 9000) >> 6) : 0;
    const int ml = 256 - (far_ > 120 ? 120 : far_);
    const int mr = (ml * 52) >> 8, mg = (ml * 58) >> 8, mb = (ml * 72) >> 8;
    const int hzf = d > 5000 ? (d > 14000 ? 160 : ((d - 5000) * 160) / 9000) : 0;
    const int hwarm = (dqv * hzf) >> 8;
    const int hr = ((hzf * 14) >> 8) + ((hwarm * 90) >> 8);
    const int hg = ((hzf * 18) >> 8) + ((hwarm * 46) >> 8);
    const int hb = ((hzf * 30) >> 8) + ((hwarm * 26) >> 8);
    const int row = y * W;
    const bool allSky = y < yhRow, allGround = y >= yhRow + 4;
    for (int x = 0; x < W; x++) {
      const int yh = yhRow + CURV[x];
      if (allSky || (!allGround && y < yh)) {
        // sky: the airglow ripples a little in height as gravity waves cross it
        int ys = yh - 1 - y;
        if (ys < 66) {
          ys += (((int)SIN[(x * 96 + ph1) & 4095] + (int)SIN[(x * 37 + ph2) & 4095]) * 3) >> 16;
          if (ys < 0) ys = 0;
        }
        int r = 0, gg = 0, b = 0;
        if (ys < 64) {
          r = SKY[ys * 3];
          gg = SKY[ys * 3 + 1];
          b = SKY[ys * 3 + 2];
        }
        // stars
        if (starK > 0 && ys > 5) {
          const int bi = row + x;
          if ((STB[bi >> 3] >> (bi & 7)) & 1) {
            const int sv = (((int)(hs(x, y, 778) >> 24) * 130) >> 8) + 60;
            const int sk = (sv * starK) >> 8;
            r += (sk * 220) >> 8;
            gg += (sk * 230) >> 8;
            b += sk;
          }
        }
        PFCanvas::setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
        continue;
      }
      // ground
      const int p = row + x;
      const int vv = VV[x];
      int c = CLC[vv];
      c += CA[p];
      if (c > 255) c = 255;
      const int sh = (vv - VV[x + 1]) * 2;
      const int bright = clampi(60 + vv + sh, 60, 255);
      const int cb = (c * bright) >> 8;
      int r, gg, b;
      const int ap = A[p], bp = B[p];
      if ((ap | bp) != 0) {
        const int kc = 256 - ((c * 170) >> 8);
        const int kg = 96 + ((c * 160) >> 8);
        int lum = (ap * kc + bp * kg) >> 8;
        if (lum > 255) lum = 255;
        if (sunw > 0) lum = (lum * (256 - sunw)) >> 8;
        r = PAL[lum * 3] + ((cb * mr) >> 8) + hr;
        gg = PAL[lum * 3 + 1] + ((cb * mg) >> 8) + hg;
        b = PAL[lum * 3 + 2] + ((cb * mb) >> 8) + hb;
      } else {
        r = ((cb * mr) >> 8) + hr;
        gg = ((cb * mg) >> 8) + hg;
        b = ((cb * mb) >> 8) + hb;
      }
      const int f = F[p];
      if (f > 0) {
        const int lit = (cb * f * 3) >> 10;
        const int hot = (f * f) >> 9;
        r += ((lit * 200) >> 8) + ((hot * 220) >> 8);
        gg += ((lit * 190) >> 8) + ((hot * 210) >> 8);
        b += lit + hot;
      }
      if (sunw > 0) {
        const int cs = (cb * sunw) >> 8;
        r += (cs * sr_) >> 8;
        gg += (cs * sg_) >> 8;
        b += (cs * sb_) >> 8;
        r += (sunw * 10) >> 8;
        gg += (sunw * 20) >> 8;
        b += (sunw * 44) >> 8;
      }
      PFCanvas::setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, b > 255 ? 255 : b);
    }
  }
  PFCanvas::present();
}
}  // namespace NightPass
