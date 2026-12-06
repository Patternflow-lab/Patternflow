// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Physarum Net
// Author:  patternflow-lab
// Lineage: original, pattern round 372; Physarum polycephalum's adaptive network after Tero, Kobayashi and Nakagaki (2007), a conductivity per tube that grows with the flux through it and decays without it, on a hexagonal lattice of 576 nodes with the pressures relaxed in integers
// Twin:    incoming/pattern-study/patterns/physarum-net.js (the JavaScript is the source of truth)
//
// The device's copy of Physarum Net, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds the tables once from PFMem: the lattice and its
// adjacency, three flux tables, the stroke footprints (six tube directions
// by eight widths, each a list of LED offsets and coverages), a soft blob and
// the colour ramp. The net steps in 33 ms integer steps: three Gauss-Seidel
// sweeps over 576 nodes of six neighbours, then one pass over half of the
// 1,728 tubes that reads a log table, and every fourth step a smoothing of the
// body over the nodes, about 60,000 operations a step. A frame clears a 48 KB buffer and a 16 KB one, adds
// a blob per node that has body, then each live tube as one footprint, a few
// dozen adds, then a blob per bead and per flake, and copies the LEDs that
// are lit to the panel. No libm call runs, nothing is allocated after
// setup(), and the statics are 5 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PhysarumNet {
const char* NAME = "Physarum Net";
const char* const KNOB_LABELS[4] = {"Flakes", "Mesh", "Beat", "Hue"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int STEP_US = 33333;
constexpr int NX = 16;
constexpr int NY = 36;
constexpr int NN = NX * NY;
constexpr int NE = NN * 3;
constexpr int SX2 = 8;
constexpr int SY2 = 7;
constexpr int X20 = 3;
constexpr int Y20 = 6;
constexpr int NFOOD = 13;
constexpr int SWEEPS = 3;
constexpr int NW = 24;
constexpr int NCLS = 8;
constexpr int DMIN = 6;
constexpr int DVIS = 100;
constexpr int FSH = 1;
constexpr int FPCAP = 14000;

// knobs, opening where the Lab opens them
float flakesK = 0.0f;
float meshK = 2.0f;
float beatK = 0.0f;
float hueK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn

static const int RQ[NCLS] = {7, 10, 13, 17, 22, 28, 35, 43};
static const int HA[NCLS] = {0, 14, 26, 36, 42, 45, 45, 45};

// the lattice and the net, from PFMem
static int16_t* ADJN = nullptr;
static int16_t* ADJE = nullptr;
static uint8_t* DEG = nullptr;
static int16_t* EA = nullptr;
static int16_t* EB = nullptr;
static uint8_t* ET = nullptr;
static uint8_t* EAX = nullptr;
static uint8_t* EAY = nullptr;
static uint8_t* EMX = nullptr;
static uint8_t* EMY = nullptr;
static int16_t* NXQ = nullptr;
static int16_t* NYQ = nullptr;
static int16_t* D = nullptr;
static int16_t* FL = nullptr;
static int16_t* LQ = nullptr;
static int16_t* G = nullptr;
static int32_t* P = nullptr;
static int32_t* INJ = nullptr;
static uint8_t* BS = nullptr;
static uint8_t* BV = nullptr;
static int16_t* TAB = nullptr;  // 3 x 192
static uint8_t* RADC = nullptr;
static uint8_t* BR0 = nullptr;
static uint8_t* PAL = nullptr;  // 256 x 3
static uint8_t* BLOB = nullptr;
static int8_t* FPX = nullptr;
static int8_t* FPY = nullptr;
static uint8_t* FPC = nullptr;
static int16_t* FPO = nullptr;
static int32_t* FPS = nullptr;  // 6 * NCLS + 1
static int8_t BFX[160], BFY[160];
static uint8_t BFV[160];
static int BFS[3];
static uint16_t* FB = nullptr;
static uint16_t* BB = nullptr;
static int RSC[256];
static int FBX0[NCLS], FBX1[NCLS], FBY0[NCLS], FBY1[NCLS];

int FNODE[NFOOD], FST[NFOOD], FS[NFOOD], FAGE[NFOOD];
int PH[NFOOD], PHV[NFOOD];
int WNODE[NW], WPH[NW], WPHV[NW];

bool built = false;
bool prew = false;
int hueSet = -1;
int acc = 0, age = 0, tgt = 5, mi = 1, bl = 0, beat = 128, hk = 15;
int phi = 0, wph = 0, theta = 0, mph = 0, nextSwap = 0, nextCut = 0, cutAge = 9999;
int cax = 0, cay = 0, cbx = 0, cby = 0;

uint32_t rs = 1;
inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
inline int rr(int n) { return (int)((rnd() >> 8) % (uint32_t)n); }

int isqrt(int n) {
  int r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

void setKnobs(float k1, float k2, float k3, float k4) {
  k1 = k1 < -1.0f ? -1.0f : k1 > 1.0f ? 1.0f : k1;
  k2 = k2 < 0.0f ? 0.0f : k2 > 4.0f ? 4.0f : k2;
  k3 = k3 < -1.0f ? -1.0f : k3 > 1.0f ? 1.0f : k3;
  k4 = k4 < 0.0f ? 0.0f : k4 > 1.0f ? 1.0f : k4;
  tgt = 3 + (int)((k1 + 1.0f) * 4.0f);
  const int t = (int)(k2 * 64.0f);
  if (t < 128) {
    mi = 0;
    bl = t * 2;
  } else {
    mi = 1;
    bl = (t - 128) * 2;
  }
  beat = (int)((k3 + 1.0f) * 128.0f);
  hk = ((int)(k4 * 256.0f)) & 255;
}

void buildPalette(int h) {
  if (hueSet == h) return;
  hueSet = h;
  static const int stops[6][4] = {{0, 0, 0, 0}, {40, 60, 20, 0}, {90, 150, 70, 5}, {150, 235, 150, 10}, {210, 255, 195, 24}, {255, 255, 225, 80}};
  const int ang = ((h - 15) & 255) * 4;
  const int c = SIN[(ang + 256) & 1023] >> 6;
  const int s = SIN[ang & 1023] >> 6;
  const int m[9] = {
    (77 + ((180 * c) >> 8) + ((43 * s) >> 8)), (150 - ((150 * c) >> 8) + ((84 * s) >> 8)), (29 - ((29 * c) >> 8) - ((127 * s) >> 8)),
    (77 - ((77 * c) >> 8) - ((66 * s) >> 8)), (150 + ((106 * c) >> 8) + ((26 * s) >> 8)), (29 - ((29 * c) >> 8) + ((40 * s) >> 8)),
    (77 - ((77 * c) >> 8) + ((255 * s) >> 8)), (150 - ((150 * c) >> 8) - ((255 * s) >> 8)), (29 + ((226 * c) >> 8) + ((0 * s) >> 8)),
  };
  for (int i = 0; i < 256; i++) {
    int k = 0;
    while (k < 4 && i > stops[k + 1][0]) k++;
    const int* a = stops[k];
    const int* b = stops[k + 1];
    const int f = ((i - a[0]) * 256) / (b[0] - a[0]);
    const int r = a[1] + (((b[1] - a[1]) * f) >> 8);
    const int g = a[2] + (((b[2] - a[2]) * f) >> 8);
    const int bb = a[3] + (((b[3] - a[3]) * f) >> 8);
    const int r2 = (m[0] * r + m[1] * g + m[2] * bb) >> 8;
    const int g2 = (m[3] * r + m[4] * g + m[5] * bb) >> 8;
    const int b2 = (m[6] * r + m[7] * g + m[8] * bb) >> 8;
    PAL[i * 3] = (uint8_t)(r2 < 0 ? 0 : r2 > 255 ? 255 : r2);
    PAL[i * 3 + 1] = (uint8_t)(g2 < 0 ? 0 : g2 > 255 ? 255 : g2);
    PAL[i * 3 + 2] = (uint8_t)(b2 < 0 ? 0 : b2 > 255 ? 255 : b2);
  }
}

bool allocAll() {
  ADJN = (int16_t*)PFMem::alloc(NN * 6 * sizeof(int16_t));
  ADJE = (int16_t*)PFMem::alloc(NN * 6 * sizeof(int16_t));
  DEG = (uint8_t*)PFMem::alloc(NN);
  EA = (int16_t*)PFMem::alloc(NE * sizeof(int16_t));
  EB = (int16_t*)PFMem::alloc(NE * sizeof(int16_t));
  ET = (uint8_t*)PFMem::alloc(NE);
  EAX = (uint8_t*)PFMem::alloc(NE);
  EAY = (uint8_t*)PFMem::alloc(NE);
  EMX = (uint8_t*)PFMem::alloc(NE);
  EMY = (uint8_t*)PFMem::alloc(NE);
  NXQ = (int16_t*)PFMem::alloc(NN * sizeof(int16_t));
  NYQ = (int16_t*)PFMem::alloc(NN * sizeof(int16_t));
  D = (int16_t*)PFMem::alloc(NE * sizeof(int16_t));
  FL = (int16_t*)PFMem::alloc(NE * sizeof(int16_t));
  LQ = (int16_t*)PFMem::alloc(NE * sizeof(int16_t));
  G = (int16_t*)PFMem::alloc(NE * sizeof(int16_t));
  P = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
  INJ = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
  BS = (uint8_t*)PFMem::alloc(NN);
  BV = (uint8_t*)PFMem::alloc(NN);
  TAB = (int16_t*)PFMem::alloc(3 * 192 * sizeof(int16_t));
  RADC = (uint8_t*)PFMem::alloc(256);
  BR0 = (uint8_t*)PFMem::alloc(256);
  PAL = (uint8_t*)PFMem::alloc(768);
  BLOB = (uint8_t*)PFMem::alloc(256);
  FPX = (int8_t*)PFMem::alloc(FPCAP);
  FPY = (int8_t*)PFMem::alloc(FPCAP);
  FPC = (uint8_t*)PFMem::alloc(FPCAP);
  FPO = (int16_t*)PFMem::alloc(FPCAP * 2);
  FPS = (int32_t*)PFMem::alloc((6 * NCLS + 1) * sizeof(int32_t));
  FB = (uint16_t*)PFMem::alloc(FRAME_W * FRAME_H * 3 * 2);
  BB = (uint16_t*)PFMem::alloc(FRAME_W * FRAME_H * 2);
  return ADJN && ADJE && DEG && EA && EB && ET && EAX && EAY && EMX && EMY && NXQ && NYQ && D && FL && LQ && G && P && INJ && BS && BV &&
         TAB && RADC && BR0 && PAL && BLOB && FPX && FPY && FPC && FPO && FPS && FB && BB;
}

void build() {
  for (int j = 0; j < NY; j++) {
    for (int i = 0; i < NX; i++) {
      const int n = j * NX + i;
      const int par = j & 1;
      const int x2 = X20 + SX2 * i + (SX2 >> 1) * par;
      const int y2 = Y20 + SY2 * j;
      NXQ[n] = (int16_t)(x2 * 8);
      NYQ[n] = (int16_t)(y2 * 8);
      DEG[n] = 0;
    }
  }
  for (int j = 0; j < NY; j++) {
    for (int i = 0; i < NX; i++) {
      const int n = j * NX + i;
      const int par = j & 1;
      const int x2 = X20 + SX2 * i + (SX2 >> 1) * par;
      const int y2 = Y20 + SY2 * j;
      for (int d = 0; d < 3; d++) {
        const int e = n * 3 + d;
        int ni, nj = j;
        if (d == 0) {
          ni = i + 1;
        } else {
          nj = j + 1;
          ni = d == 1 ? i + (par ? 0 : -1) : i + (par ? 1 : 0);
        }
        EA[e] = (int16_t)n;
        ET[e] = (uint8_t)(d * 2 + par);
        EAX[e] = (uint8_t)(x2 >> 1);
        EAY[e] = (uint8_t)(y2 >> 1);
        if (ni < 0 || ni >= NX || nj >= NY) {
          EB[e] = -1;
          EMX[e] = 0;
          EMY[e] = 0;
          continue;
        }
        const int m = nj * NX + ni;
        EB[e] = (int16_t)m;
        const int mx2 = X20 + SX2 * ni + (SX2 >> 1) * (nj & 1);
        const int my2 = Y20 + SY2 * nj;
        EMX[e] = (uint8_t)((x2 + mx2) >> 2);
        EMY[e] = (uint8_t)((y2 + my2) >> 2);
        ADJN[n * 6 + DEG[n]] = (int16_t)m;
        ADJE[n * 6 + DEG[n]] = (int16_t)e;
        DEG[n]++;
        ADJN[m * 6 + DEG[m]] = (int16_t)n;
        ADJE[m * 6 + DEG[m]] = (int16_t)e;
        DEG[m]++;
      }
    }
  }
  for (int k = 0; k < 192; k++) {
    int m = k;
    if (k >= 8) {
      const int e = (k >> 3) + 2;
      m = ((8 + (k & 7)) << (e - 3)) + (e > 3 ? 1 << (e - 4) : 0);
    }
    int xq = m >> 4;
    if (xq > 16380) xq = 16380;
    const int sq = isqrt(xq << 12);
    const int s4 = isqrt(sq << 12);
    const int a = (xq * xq) >> 12;
    const int b = (xq * s4) >> 12;
    const int c = (sq * s4) >> 12;
    TAB[k] = (int16_t)((4095 * a) / (4096 + a));
    TAB[192 + k] = (int16_t)((4095 * b) / (4096 + b));
    TAB[384 + k] = (int16_t)((4095 * c) / (4096 + c));
  }
  for (int k = 0; k < 256; k++) {
    const int r4 = isqrt(isqrt((k * 16 + 8) << 12));
    const int c = (r4 - 16) >> 3;
    RADC[k] = (uint8_t)(c < 0 ? 0 : c > NCLS - 1 ? NCLS - 1 : c);
    const int b = 40 + ((isqrt((k * 16 + 8) << 8) * 130) >> 10);
    BR0[k] = (uint8_t)(b > 255 ? 255 : b);
    const int u = 256 - k;
    BLOB[k] = (uint8_t)(u == 256 ? 255 : (u * u) >> 8);
  }
  RSC[0] = 0;
  for (int k = 1; k < 256; k++) RSC[k] = 65536 / (k * k);
  int cnt = 0;
  for (int w = 0; w < NCLS; w++) FBX0[w] = FBX1[w] = FBY0[w] = FBY1[w] = 0;
  for (int t = 0; t < 6; t++) {
    const int d = t >> 1, par = t & 1;
    const int ax = 8, ay = par * 8;
    const int vx = d == 0 ? 64 : d == 1 ? -32 : 32;
    const int vy = d == 0 ? 0 : 56;
    const int bx = ax + vx, by = ay + vy;
    const int vv = vx * vx + vy * vy;
    for (int w = 0; w < NCLS; w++) {
      FPS[t * NCLS + w] = cnt;
      const int R = RQ[w];
      const int HX = 40;
      const int ext = ((R + HX + 15) >> 4) + 1;
      const int x0 = ax < bx ? ax : bx, x1 = ax > bx ? ax : bx, y0 = ay < by ? ay : by, y1 = ay > by ? ay : by;
      const int pxa = (x0 >> 4) - ext, pxb = (x1 >> 4) + ext, pya = (y0 >> 4) - ext, pyb = (y1 >> 4) + ext;
      for (int py = pya; py <= pyb; py++) {
        for (int px = pxa; px <= pxb; px++) {
          const int cx = px * 16 + 8, cy = py * 16 + 8;
          int u = ((cx - ax) * vx + (cy - ay) * vy) * 256;
          u = u < 0 ? 0 : u / vv;
          if (u > 256) u = 256;
          const int qx = ax + ((vx * u) >> 8), qy = ay + ((vy * u) >> 8);
          const int dx = cx - qx, dy = cy - qy;
          const int dist = isqrt(dx * dx + dy * dy);
          int core = 0;
          if (dist < R + 8) {
            const int edge = dist <= R - 8 ? 256 : ((R + 8 - dist) * 256) >> 4;
            const int q = dist < R ? 256 - ((dist * 256) / R) : 0;
            const int shade = 140 + ((((q * q) >> 8) * 115) >> 8);
            core = (shade * edge) >> 8;
          }
          int halo = 0;
          if (dist >= R - 8 && dist < R + HX) {
            const int f = dist <= R ? 256 : (((R + HX - dist) * 256) / HX);
            halo = (((f * f) >> 8) * HA[w]) >> 8;
          }
          const int v = core > halo ? core : halo;
          if (v >= 26 && cnt < FPCAP) {
            if (px < FBX0[w]) FBX0[w] = px;
            if (px > FBX1[w]) FBX1[w] = px;
            if (py < FBY0[w]) FBY0[w] = py;
            if (py > FBY1[w]) FBY1[w] = py;
            FPO[cnt] = (int16_t)((py * FRAME_W + px) * 3);
            FPX[cnt] = (int8_t)px;
            FPY[cnt] = (int8_t)py;
            FPC[cnt] = (uint8_t)v;
            cnt++;
          }
        }
      }
    }
  }
  FPS[6 * NCLS] = cnt;
  int bc = 0;
  for (int par = 0; par < 2; par++) {
    BFS[par] = bc;
    const int sc = 65536 / (48 * 48);
    for (int py = -4; py <= 5; py++) {
      for (int px = -4; px <= 5; px++) {
        const int dx = px * 16 + 8 - 8, dy = py * 16 + 8 - par * 8;
        const int k = ((dx * dx + dy * dy) * sc) >> 8;
        if (k >= 256) continue;
        const int v = BLOB[k];
        if (v < 6) continue;
        BFX[bc] = (int8_t)px;
        BFY[bc] = (int8_t)py;
        BFV[bc] = (uint8_t)v;
        bc++;
      }
    }
  }
  BFS[2] = bc;
}

int pickNode() {
  int best = -1, bd = -1;
  for (int c = 0; c < 10; c++) {
    const int i = 1 + rr(NX - 2), j = 2 + rr(NY - 4);
    const int n = j * NX + i;
    int md = 1 << 30;
    for (int k = 0; k < NFOOD; k++) {
      if (FST[k] == 0) continue;
      const int dx = (NXQ[n] - NXQ[FNODE[k]]) >> 3, dy = (NYQ[n] - NYQ[FNODE[k]]) >> 3;
      const int d2 = dx * dx + dy * dy;
      if (d2 < md) md = d2;
    }
    if (md > bd) {
      bd = md;
      best = n;
    }
  }
  return best;
}

void spawnFood(bool initial) {
  int k = 0;
  while (k < NFOOD && FST[k] != 0) k++;
  if (k >= NFOOD) return;
  FNODE[k] = pickNode();
  FST[k] = 1;
  FS[k] = initial ? 256 : 0;
  FAGE[k] = initial ? rr(1800) : 0;
  PH[k] = rr(1 << 20);
  PHV[k] = (1 << 20) / ((17 + rr(45)) * 30);
}

int oldestAlive() {
  int b = -1, ba = -1;
  for (int k = 0; k < NFOOD; k++)
    if (FST[k] == 1 && FAGE[k] > ba) {
      ba = FAGE[k];
      b = k;
    }
  return b;
}

inline int iabs(int v) { return v < 0 ? -v : v; }

void cutNet() {
  int be = -1, bd = -1;
  for (int c = 0; c < 6; c++) {
    const int e = rr(NE);
    if (EB[e] < 0) continue;
    if (D[e] > bd) {
      bd = D[e];
      be = e;
    }
  }
  if (be < 0) return;
  const int t = ET[be];
  const int d = t >> 1;
  const int vx = d == 0 ? 8 : d == 1 ? -4 : 4;
  const int vy = d == 0 ? 0 : 7;
  const int mx = EMX[be] * 2, my = EMY[be] * 2;
  const int px = -vy * 3, py = vx * 3;
  const int ax = mx - px, ay = my - py, bx = mx + px, by = my + py;
  cax = ax;
  cay = ay;
  cbx = bx;
  cby = by;
  cutAge = 0;
  for (int e = 0; e < NE; e++) {
    if (EB[e] < 0) continue;
    const int cx = EMX[e] * 2, cy = EMY[e] * 2;
    if (iabs(cx - mx) > 22 || iabs(cy - my) > 22) continue;
    const int a = EA[e], b = EB[e];
    const int x1 = NXQ[a] >> 3, y1 = NYQ[a] >> 3, x2 = NXQ[b] >> 3, y2 = NYQ[b] >> 3;
    const int o1 = (bx - ax) * (y1 - ay) - (by - ay) * (x1 - ax);
    const int o2 = (bx - ax) * (y2 - ay) - (by - ay) * (x2 - ax);
    const int o3 = (x2 - x1) * (ay - y1) - (y2 - y1) * (ax - x1);
    const int o4 = (x2 - x1) * (by - y1) - (y2 - y1) * (bx - x1);
    if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
      D[e] = (int16_t)DMIN;
      G[e] = (int16_t)((DMIN * LQ[e]) >> 8);
    }
  }
}

void tick(bool live) {
  age++;
  int wsum = 0, ssum = 0;
  for (int k = 0; k < NFOOD; k++) {
    if (FST[k] == 0) continue;
    PH[k] = (PH[k] + PHV[k]) & 0xfffff;
    FAGE[k]++;
    if (FST[k] == 1) {
      if (FS[k] < 256) FS[k] = FS[k] + 6 < 256 ? FS[k] + 6 : 256;
    } else {
      FS[k] -= 5;
      if (FS[k] <= 0) {
        FS[k] = 0;
        FST[k] = 0;
        continue;
      }
    }
    wsum += FS[k];
    ssum += SIN[PH[k] >> 10] * FS[k];
  }
  for (int k = 0; k < NW; k++) {
    WPH[k] = (WPH[k] + WPHV[k]) & 0xfffff;
    wsum += 34;
    ssum += SIN[WPH[k] >> 10] * 34;
  }
  const int mean = wsum > 0 ? ssum / wsum : 0;
  for (int k = 0; k < NFOOD; k++) INJ[FNODE[k]] = 0;
  for (int k = 0; k < NW; k++) INJ[WNODE[k]] = 0;
  for (int k = 0; k < NFOOD; k++) {
    if (FST[k] == 0) continue;
    const int s = SIN[PH[k] >> 10] - mean;
    INJ[FNODE[k]] += ((s * FS[k]) >> 8) * 150;
  }
  for (int k = 0; k < NW; k++) INJ[WNODE[k]] += (((SIN[WPH[k] >> 10] - mean) * 34) >> 8) * 150;
  for (int sw = 0; sw < SWEEPS; sw++) {
    for (int n = 0; n < NN; n++) {
      int sum = 3;
      int64_t num = INJ[n];
      const int b = n * 6, dg = DEG[n];
      for (int q = 0; q < dg; q++) {
        const int dd = G[ADJE[b + q]];
        sum += dd;
        num += (int64_t)dd * P[ADJN[b + q]];
      }
      int p = (int)(num / sum);
      p = p < -65535 ? -65535 : p > 65535 ? 65535 : p;
      P[n] = p;
    }
  }
  const int16_t* t0 = TAB + mi * 192;
  const int16_t* t1 = TAB + (mi + 1) * 192;
  const int rsh = live ? 7 : 4;
  for (int e = age & 1; e < NE; e += 2) {
    if (EB[e] < 0) continue;
    const int f20 = (int)G[e] * (P[EA[e]] - P[EB[e]]);
    int fq = f20 >> 12;
    FL[e] = (int16_t)(fq < -1023 ? -1023 : fq > 1023 ? 1023 : fq);
    const int m = (f20 < 0 ? -f20 : f20) >> 4;
    int key = m;
    if (m >= 8) {
      const int e = 31 - __builtin_clz((unsigned)m);
      key = ((e - 2) << 3) | ((m >> (e - 3)) & 7);
    }
    const int target = (t0[key] * (256 - bl) + t1[key] * bl) >> 8;
    int dv = D[e] + ((target - D[e]) >> rsh);
    if (dv < DMIN) dv = DMIN;
    D[e] = (int16_t)dv;
    G[e] = (int16_t)((dv * LQ[e]) >> 8);
  }
  if ((age & 3) == 0) {
    for (int n = 0; n < NN; n++) {
      int m = 0;
      const int b = n * 6, dg = DEG[n];
      for (int q = 0; q < dg; q++) {
        const int dd = D[ADJE[b + q]];
        if (dd > m) m = dd;
      }
      m >>= 3;
      BS[n] = (uint8_t)(m > 255 ? 255 : m);
    }
    for (int n = 0; n < NN; n++) {
      int sum = BS[n] * 3;
      const int b = n * 6, dg = DEG[n];
      for (int q = 0; q < dg; q++) sum += BS[ADJN[b + q]];
      BV[n] = (uint8_t)(sum / (3 + dg));
    }
  }
  phi = (phi + 2730) & 0xffff;
  mph = (mph + 499) & 0xfffff;
  wph = (wph + 2913 + ((SIN[mph >> 10] * 900) >> 14)) & 0xfffff;
  theta = (theta + 233) & 0xfffff;
  if (cutAge < 9999) cutAge++;
  if (!live) return;
  if (age % 600 == 300) {
    const int k = (age / 600) % NW;
    WNODE[k] = (2 + rr(NY - 4)) * NX + 1 + rr(NX - 2);
  }
  if (age % 15 == 0) {
    int alive = 0;
    for (int k = 0; k < NFOOD; k++)
      if (FST[k] == 1) alive++;
    if (alive < tgt) spawnFood(false);
    else if (alive > tgt) {
      const int o = oldestAlive();
      if (o >= 0) FST[o] = 2;
    }
  }
  if (age >= nextSwap) {
    nextSwap = age + (45 + rr(36)) * 30;
    const int o = oldestAlive();
    if (o >= 0) {
      FST[o] = 2;
      spawnFood(false);
    }
  }
  if (age >= nextCut) {
    nextCut = age + (70 + rr(51)) * 30;
    cutNet();
  }
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  built = false;
  prew = false;
  if (!FB && !allocAll()) return;
  acc = 0;
  age = 0;
  tgt = 5;
  mi = 1;
  bl = 0;
  beat = 128;
  hk = 15;
  phi = 0;
  wph = 0;
  mph = 0;
  theta = 0;
  nextSwap = 0;
  nextCut = 0;
  cutAge = 9999;
  cax = cay = cbx = cby = 0;
  hueSet = -1;
  const uint32_t seed = esp_random();
  rs = seed | 1u;
  build();
  for (int e = 0; e < NE; e++) {
    LQ[e] = (int16_t)(190 + rr(140));
    D[e] = (int16_t)(EB[e] < 0 ? 0 : 250 + rr(650));
    G[e] = (int16_t)((D[e] * LQ[e]) >> 8);
    FL[e] = 0;
  }
  for (int n = 0; n < NN; n++) {
    P[n] = 0;
    INJ[n] = 0;
    BS[n] = 0;
    BV[n] = 0;
  }
  for (int k = 0; k < NFOOD; k++) {
    FST[k] = 0;
    FS[k] = 0;
    FNODE[k] = 0;
    FAGE[k] = 0;
    PH[k] = 0;
    PHV[k] = 0;
  }
  setKnobs(0.0f, 2.0f, 0.0f, 0.06f);
  for (int k = 0; k < NW; k++) {
    WNODE[k] = (2 + rr(NY - 4)) * NX + 1 + rr(NX - 2);
    WPH[k] = rr(1 << 20);
    WPHV[k] = (1 << 20) / ((9 + rr(23)) * 30);
  }
  for (int i = 0; i < tgt; i++) spawnFood(true);
  nextSwap = 14 * 30 + rr(150);
  nextCut = 22 * 30 + rr(240);
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &flakesK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &meshK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &beatK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hueK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !FB) return;
  setKnobs(flakesK, meshK, beatK, hueK);
  if (!prew) {
    prew = true;
    const int keep = tgt;
    for (int k = 0; k < NFOOD; k++) FST[k] = 0;
    for (int i = 0; i < keep; i++) spawnFood(true);
    for (int i = 0; i < 360; i++) tick(false);
    age = 0;
    acc = 0;
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    tick(true);
    acc -= STEP_US;
  }
}

inline void addPx(int x, int y, int r, int g, int b) {
  uint16_t* p = FB + (y * FRAME_W + x) * 3;
  p[0] = (uint16_t)(p[0] + r);
  p[1] = (uint16_t)(p[1] + g);
  p[2] = (uint16_t)(p[2] + b);
}

void blob(int xq, int yq, int rq, int cr, int cg, int cb) {
  const int sc = RSC[rq];
  const int x0 = (xq - rq) >> 4, x1 = (xq + rq) >> 4, y0 = (yq - rq) >> 4, y1 = (yq + rq) >> 4;
  for (int y = y0; y <= y1; y++) {
    if (y < 0 || y >= FRAME_H) continue;
    const int dy = y * 16 + 8 - yq;
    for (int x = x0; x <= x1; x++) {
      if (x < 0 || x >= FRAME_W) continue;
      const int dx = x * 16 + 8 - xq;
      const int k = ((dx * dx + dy * dy) * sc) >> 8;
      if (k >= 256) continue;
      const int v = BLOB[k];
      addPx(x, y, (cr * v) >> 8, (cg * v) >> 8, (cb * v) >> 8);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !FB) {
    PFCanvas::present();
    return;
  }
  buildPalette(hk);
  for (int i = 0; i < FRAME_W * FRAME_H * 3; i++) FB[i] = 0;
  const int ca = SIN[((theta >> 10) + 256) & 1023] >> 6, sa = SIN[(theta >> 10) & 1023] >> 6;
  const int wp = wph >> 10;
  const int bphi = phi;
  for (int i = 0; i < FRAME_W * FRAME_H; i++) BB[i] = 0;
  for (int n = 0; n < NN; n++) {
    const int v = BV[n];
    if (v < 48) continue;
    const int a = (v * 230) >> 8;
    const int par = (n >> 4) & 1;
    const int ax = NXQ[n] >> 4, ay = NYQ[n] >> 4;
    for (int q = BFS[par]; q < BFS[par + 1]; q++) {
      const int x = ax + BFX[q], y = ay + BFY[q];
      if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H) continue;
      BB[y * FRAME_W + x] = (uint16_t)(BB[y * FRAME_W + x] + ((a * BFV[q]) >> 8));
    }
  }
  for (int e = 0; e < NE; e++) {
    if (EB[e] < 0) continue;
    const int dq = D[e];
    if (dq < DVIS) continue;
    const int dk = dq >> 4;
    int wc = RADC[dk];
    const int fq = FL[e];
    const int fa = fq < 0 ? -fq : fq;
    int lv = fa >> FSH;
    if (lv > 255) lv = 255;
    const int ph = ((((EMX[e] * ca + EMY[e] * sa) * 22) >> 8) - wp) & 1023;
    const int sw = (SIN[ph] * beat) >> 8;
    wc += (sw * 4) >> 14;
    if (wc < 0) wc = 0;
    if (wc > NCLS - 1) wc = NCLS - 1;
    int bri = BR0[dk] + ((lv * 130) >> 8) + ((sw * 150) >> 14);
    bri = bri < 0 ? 0 : bri > 255 ? 255 : bri;
    const int cr = PAL[bri * 3], cg = PAL[bri * 3 + 1], cb = PAL[bri * 3 + 2];
    const int t = ET[e];
    const int fs = FPS[t * NCLS + wc], fe = FPS[t * NCLS + wc + 1];
    const int ax = EAX[e], ay = EAY[e];
    if (ax + FBX0[wc] >= 0 && ax + FBX1[wc] < FRAME_W && ay + FBY0[wc] >= 0 && ay + FBY1[wc] < FRAME_H) {
      uint16_t* base = FB + (ay * FRAME_W + ax) * 3;
      for (int q = fs; q < fe; q++) {
        uint16_t* o = base + FPO[q];
        const int v = FPC[q];
        o[0] = (uint16_t)(o[0] + ((cr * v) >> 8));
        o[1] = (uint16_t)(o[1] + ((cg * v) >> 8));
        o[2] = (uint16_t)(o[2] + ((cb * v) >> 8));
      }
    } else {
      for (int q = fs; q < fe; q++) {
        const int x = ax + FPX[q], y = ay + FPY[q];
        if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H) continue;
        const int v = FPC[q];
        addPx(x, y, (cr * v) >> 8, (cg * v) >> 8, (cb * v) >> 8);
      }
    }
  }
  if (beat > 24) {
    const int br = PAL[255 * 3], bg = PAL[255 * 3 + 1], bb = PAL[255 * 3 + 2];
    for (int e = 0; e < NE; e++) {
      if (EB[e] < 0) continue;
      const int fq = FL[e];
      const int fa = fq < 0 ? -fq : fq;
      int lv = fa >> FSH;
      if (lv < 60 || D[e] < 500) continue;
      if (lv > 255) lv = 255;
      int a = lv * 3 + 40;
      a = ((a > 255 ? 255 : a) * (beat + 64)) >> 8;
      if (a > 255) a = 255;
      const int t = ET[e];
      const int d = t >> 1, par = t & 1;
      const int sx = EAX[e] * 16 + 8, sy = EAY[e] * 16 + par * 8;
      const int vx = d == 0 ? 64 : d == 1 ? -32 : 32;
      const int vy = d == 0 ? 0 : 56;
      const int rq = 26 + (RADC[D[e] >> 4] << 1);
      for (int b = 0; b < 2; b++) {
        int f = ((bphi + b * 32768) & 0xffff) >> 8;
        if (fq < 0) f = 255 - f;
        const int xq = sx + ((vx * f) >> 8), yq = sy + ((vy * f) >> 8);
        blob(xq, yq, rq, (br * a) >> 8, (bg * a) >> 8, (bb * a) >> 8);
      }
    }
  }
  const int fr = PAL[255 * 3], fg = PAL[255 * 3 + 1], fb2 = PAL[255 * 3 + 2];
  for (int k = 0; k < NFOOD; k++) {
    if (FST[k] == 0) continue;
    const int n = FNODE[k];
    const int s = FS[k];
    blob(NXQ[n], NYQ[n], 52, (fr * s) >> 9, (fg * s) >> 9, (fb2 * s) >> 9);
    blob(NXQ[n], NYQ[n], 26, (235 * s) >> 8, (205 * s) >> 8, (140 * s) >> 8);
    if (FST[k] == 1 && FAGE[k] < 60) {
      const int rad = 28 + FAGE[k] * 3;
      const int al = 255 - FAGE[k] * 4;
      blob(NXQ[n], NYQ[n], rad, (al * 140) >> 8, (al * 130) >> 8, (al * 100) >> 8);
    }
  }
  if (cutAge < 90) {
    const int al = 255 - cutAge * 2;
    const int len = 28;
    for (int s = 0; s <= len; s++) {
      const int x = (cax * 8 + (((cbx - cax) * 8 * s) / len)) >> 4;
      const int y = (cay * 8 + (((cby - cay) * 8 * s) / len)) >> 4;
      if (x >= 0 && x < FRAME_W - 1 && y >= 0 && y < FRAME_H) {
        addPx(x, y, al, al, (al * 200) >> 8);
        addPx(x + 1, y, (al * 150) >> 8, (al * 150) >> 8, (al * 100) >> 8);
      }
    }
  }
  const int hr = PAL[100 * 3], hg = PAL[100 * 3 + 1], hb = PAL[100 * 3 + 2];
  for (int y = 0; y < FRAME_H; y++) {
    const uint16_t* row = FB + y * FRAME_W * 3;
    for (int x = 0; x < FRAME_W; x++) {
      const uint16_t* p = row + x * 3;
      int bd = BB[y * FRAME_W + x];
      int r = p[0], g = p[1], b = p[2];
      if (bd > 0) {
        if (bd > 255) bd = 255;
        r += (hr * bd) >> 8;
        g += (hg * bd) >> 8;
        b += (hb * bd) >> 8;
      }
      if (r > 19 || g > 19 || b > 19) PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  PFCanvas::present();
}
}  // namespace PhysarumNet
