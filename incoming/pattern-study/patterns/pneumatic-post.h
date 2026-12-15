// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pneumatic Post
// Author:  patternflow-lab
// Lineage: pneumatic tube post (Josiah Latimer Clark's London tubes, 1853; the Paris poste pneumatique, 1866 to 1984; dates from memory); next-hop tables from a breadth-first search; the queues, diverters and drawing original, pattern round 342
// Twin:    incoming/pattern-study/patterns/pneumatic-post.js (the JavaScript is the source of truth)
//
// The device's copy of Pneumatic Post, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The sim is up to 20 capsules in integers, 60 steps a second whatever
// the frame rate: a step looks at each capsule against the others on its tube
// (at most 400 compares), asks the table for a next hop at a junction and
// moves its head. The tubes and stations are painted once into a byte layer
// when the mesh is laid (setup(), and when Mesh changes), together with a
// shortest-path table from a breadth-first search from every station. The
// frame is one pass over the 8192 LEDs: a palette read for the base, an edge
// byte for how warm the tube is and a dynamic layer for what moves, where the
// capsules, orbs, diverters and rings are stamped from small tables first.
// No libm call is made at all (the square root table is integer), nothing is
// allocated after setup() (four 8 KB layers come from PFMem) and the statics
// come to about 12 KB. Every random number is one esp_random() draw, in the
// order the JavaScript draws Math.random(). The first update() runs 20 s of
// steps before the first frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PneumaticPost {
const char* NAME = "Pneumatic Post";
const char* const KNOB_LABELS[4] = {"Mesh", "Load", "Routing", "Dwell"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t STEP_US = 16666;
constexpr int MAXN = 32;
constexpr int MAXE = 48;
constexpr int MAXC = 20;
constexpr int MAXCELL = 1024;
constexpr int HN = 16;
constexpr int CH = 2;
constexpr int SPC = 7 << 8;
constexpr int GATE = 4 << 8;
constexpr int CHECK = 12 << 8;
constexpr int VMAX = 120;
constexpr int ACC = 8;
constexpr int BODY = 5;
constexpr int TAILN = 24;
constexpr int PULSE_LEN = 72;
constexpr int DOORR = 20 << 8;
constexpr int REROUTE = 180;
constexpr int VENT = 2700;
constexpr int PRIME = 1200;
constexpr int OFF = 0, HOLD = 1, RUN = 2;
static const int HOT[3] = {120, 70, 26};

// knobs, opening where the Lab opens them
float mesh = 1.0f;
float load = 8.0f;
float routing = 0.0f;
float dwell = 0.8f;

// The meshes: nodes as x, y pairs; tubes as a, b, bend (0 straight, 1 leaves a along x first, 2 along y first).
static const uint8_t M0N[] = {
    11, 6, 21, 6, 43, 6, 53, 6, 5, 34, 21, 28, 43, 28, 59, 34,
    5, 57, 21, 57, 43, 57, 59, 51, 11, 74, 27, 80, 37, 80, 53, 74,
    11, 97, 21, 97, 43, 103, 59, 103, 11, 122, 21, 116, 43, 122, 53, 116,
    53, 92,
};
static const uint8_t M0E[] = {
    1, 5, 0, 5, 9, 0, 9, 10, 0, 8, 12, 2, 1, 2, 0, 0, 1, 0,
    19, 23, 2, 20, 21, 2, 11, 15, 2, 17, 18, 2, 14, 18, 1, 2, 6, 0,
    8, 9, 0, 4, 8, 0, 4, 5, 2, 2, 3, 0, 5, 6, 0, 3, 7, 2,
    14, 15, 2, 22, 23, 1, 13, 14, 0, 9, 13, 2, 13, 17, 2, 16, 17, 0,
    7, 11, 0, 21, 22, 2, 18, 22, 0, 6, 10, 0, 15, 24, 0, 24, 19, 1,
    24, 18, 2, 12, 16, 0,
};
static const uint8_t M1N[] = {
    8, 8, 32, 8, 56, 8, 56, 36, 56, 64, 56, 92, 56, 120, 32, 120,
    8, 120, 8, 92, 8, 64, 8, 36, 20, 30, 32, 30, 44, 30, 44, 64,
    44, 98, 32, 98, 20, 98, 20, 64, 32, 64,
};
static const uint8_t M1E[] = {
    0, 1, 0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0,
    6, 7, 0, 7, 8, 0, 8, 9, 0, 9, 10, 0, 10, 11, 0, 11, 0, 0,
    12, 13, 0, 13, 14, 0, 14, 15, 0, 15, 16, 0, 16, 17, 0, 17, 18, 0,
    18, 19, 0, 19, 12, 0, 20, 15, 0, 20, 19, 0, 20, 13, 0, 20, 17, 0,
    13, 1, 0, 17, 7, 0, 15, 4, 0, 19, 10, 0,
};
static const uint8_t M2N[] = {
    8, 7, 24, 7, 40, 7, 56, 7, 8, 26, 24, 26, 40, 26, 56, 26,
    8, 45, 24, 45, 40, 45, 56, 45, 8, 64, 24, 64, 40, 64, 56, 64,
    8, 83, 24, 83, 40, 83, 56, 83, 8, 102, 24, 102, 40, 102, 56, 102,
    8, 121, 24, 121, 40, 121, 56, 121,
};
static const uint8_t M2E[] = {
    0, 1, 0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 6, 0, 6, 7, 0,
    8, 9, 0, 9, 10, 0, 10, 11, 0, 12, 13, 0, 13, 14, 0, 14, 15, 0,
    16, 17, 0, 17, 18, 0, 18, 19, 0, 20, 21, 0, 21, 22, 0, 22, 23, 0,
    24, 25, 0, 25, 26, 0, 26, 27, 0, 0, 4, 0, 2, 6, 0, 5, 9, 0,
    7, 11, 0, 8, 12, 0, 10, 14, 0, 13, 17, 0, 15, 19, 0, 16, 20, 0,
    18, 22, 0, 21, 25, 0, 23, 27, 0,
};
static const uint8_t M3N[] = {
    32, 64, 32, 36, 32, 92, 12, 36, 52, 36, 12, 92, 52, 92, 12, 14,
    12, 58, 52, 14, 52, 58, 12, 70, 12, 114, 52, 70, 52, 114, 26, 14,
    38, 14, 26, 114, 38, 114, 32, 48, 32, 80, 20, 48, 44, 48, 20, 80,
    44, 80, 26, 26, 38, 26, 26, 102, 38, 102,
};
static const uint8_t M3E[] = {
    1, 3, 0, 1, 4, 0, 2, 5, 0, 2, 6, 0, 3, 7, 0, 3, 8, 0,
    4, 9, 0, 4, 10, 0, 5, 11, 0, 5, 12, 0, 6, 13, 0, 6, 14, 0,
    7, 15, 0, 9, 16, 0, 12, 17, 0, 14, 18, 0, 1, 19, 0, 19, 0, 0,
    0, 20, 0, 20, 2, 0, 19, 21, 0, 19, 22, 0, 20, 23, 0, 20, 24, 0,
    15, 25, 0, 16, 26, 0, 17, 27, 0, 18, 28, 0,
};
static const uint8_t M4N[] = {
    11, 12, 27, 12, 43, 12, 53, 12, 11, 28, 21, 34, 37, 34, 59, 28,
    5, 51, 21, 51, 43, 51, 59, 57, 5, 80, 27, 80, 37, 80, 53, 74,
    11, 103, 21, 97, 43, 97, 59, 103, 11, 116, 27, 122, 37, 116, 53, 122,
    53, 90,
};
static const uint8_t M4E[] = {
    12, 13, 0, 0, 1, 0, 14, 18, 2, 2, 6, 1, 4, 5, 2, 17, 21, 1,
    16, 17, 1, 19, 23, 1, 14, 15, 2, 1, 5, 2, 2, 3, 0, 12, 16, 2,
    16, 20, 0, 18, 22, 2, 13, 14, 0, 18, 19, 1, 8, 9, 0, 21, 22, 1,
    5, 9, 0, 3, 7, 2, 8, 12, 0, 20, 21, 2, 9, 10, 0, 4, 8, 1,
    6, 10, 1, 7, 11, 0, 11, 15, 2, 10, 11, 2, 15, 24, 0,
};
static const uint8_t M5N[] = {
    9, 7, 32, 7, 55, 7, 9, 26, 32, 26, 55, 26, 9, 46, 32, 46,
    55, 46, 9, 65, 32, 65, 55, 65, 9, 84, 32, 84, 55, 84, 9, 104,
    32, 104, 55, 104, 9, 122, 32, 122, 55, 122,
};
static const uint8_t M5E[] = {
    0, 1, 0, 1, 2, 0, 4, 5, 0, 6, 7, 0, 7, 8, 0, 9, 10, 0,
    10, 11, 0, 12, 13, 0, 13, 14, 0, 15, 16, 0, 18, 19, 0, 19, 20, 0,
    0, 3, 0, 1, 4, 0, 2, 5, 0, 3, 6, 0, 4, 7, 0, 5, 8, 0,
    6, 9, 0, 8, 11, 0, 10, 13, 0, 12, 15, 0, 13, 16, 0, 14, 17, 0,
    15, 18, 0, 16, 19, 0, 17, 20, 0,
};
static const uint8_t* const MESH_N[6] = {M0N, M1N, M2N, M3N, M4N, M5N};
static const uint8_t* const MESH_E[6] = {M0E, M1E, M2E, M3E, M4E, M5E};
static const int MESH_NN[6] = {(int)sizeof(M0N), (int)sizeof(M1N), (int)sizeof(M2N), (int)sizeof(M3N), (int)sizeof(M4N), (int)sizeof(M5N)};
static const int MESH_NE[6] = {(int)sizeof(M0E), (int)sizeof(M1E), (int)sizeof(M2E), (int)sizeof(M3E), (int)sizeof(M4E), (int)sizeof(M5E)};
constexpr int NMESH = 6;

uint8_t DYN[242 * 3];
uint8_t PAL[256 * 3];
static const uint8_t STAMP[9] = {3, 3, 2, 3, 4, 2, 2, 2, 1};
uint8_t TAILT[TAILN];
uint16_t SQT[640];
uint8_t ORB[29];
uint8_t HALO[26];
uint8_t HEATT[256];
static const int CW[5] = {0, 90, 120, 190, 256};
static const int DX8[8] = {1, 1, 0, -1, -1, -1, 0, 1};
static const int DY8[8] = {0, 1, 1, 1, 0, -1, -1, -1};

uint8_t* P = nullptr;   // the tubes and stations, a palette index, from PFMem
uint8_t* EL = nullptr;  // which tube a LED belongs to, plus one, from PFMem
uint8_t* A = nullptr;   // what moves: how much of its colour, from PFMem
uint8_t* HQ = nullptr;  // and which colour, from PFMem

int curMesh = -1, N = 0, E = 0;
uint8_t nx[MAXN], ny[MAXN], deg[MAXN], adj[MAXN * 8];
uint16_t ecnt[MAXE], eoff[MAXE], cell[MAXCELL];
uint8_t edst[MAXE * 2], edir[MAXE * 2];
int32_t lenq[MAXE * 2];
uint8_t dist[MAXN * MAXN], nh[MAXN * MAXN];
uint16_t heat[MAXE];
uint8_t hv[MAXE + 1];
int8_t hold[MAXN];
uint8_t glow[MAXN], pulse[MAXN];
uint8_t door[MAXN], doorSub[MAXN];
int8_t doorTgt[MAXN];
int32_t doorBest[MAXN];

uint8_t cst[MAXC], cnode[MAXC], cedge[MAXC], cdest[MAXC];
int16_t cnxt[MAXC];
int32_t cpos[MAXC], cvel[MAXC], clast[MAXC];
uint8_t ccommit[MAXC];
int8_t cresv[MAXC];
uint8_t cretire[MAXC], cdestset[MAXC];
int32_t cwait[MAXC], ctimer[MAXC];
uint16_t hpix[MAXC * HN], hbirth[MAXC * HN];
uint8_t hhead[MAXC], hcnt[MAXC];

int tick = 0, loadN = 8, smart16 = 32768, dwellSteps0 = 48;
int32_t acc = 0;
bool primed = false;

inline int hueOf(int n) { return (n * 73 + 11) % 120; }

inline uint32_t isqrtU(uint32_t n) {
  uint32_t res = 0, bit = 1u << 30;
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

void setup() {
  // 120 hues at full colour, 120 lightened for the capsule's spine, a cream and a white
  for (int h = 0; h < 120; h++) {
    const int sector = h / 20;
    const int f = ((h % 20) * 255) / 20;
    const int S = 224;
    const int p = (255 * (255 - S)) / 255;
    const int q = 255 - ((S * f) / 255);
    const int t = 255 - ((S * (255 - f)) / 255);
    int r, g, b;
    switch (sector) {
      case 0: r = 255; g = t; b = p; break;
      case 1: r = q; g = 255; b = p; break;
      case 2: r = p; g = 255; b = t; break;
      case 3: r = p; g = q; b = 255; break;
      case 4: r = t; g = p; b = 255; break;
      default: r = 255; g = p; b = q; break;
    }
    DYN[h * 3] = (uint8_t)r;
    DYN[h * 3 + 1] = (uint8_t)g;
    DYN[h * 3 + 2] = (uint8_t)b;
    DYN[(h + 120) * 3] = (uint8_t)(r + (((255 - r) * 100) >> 8));
    DYN[(h + 120) * 3 + 1] = (uint8_t)(g + (((255 - g) * 100) >> 8));
    DYN[(h + 120) * 3 + 2] = (uint8_t)(b + (((255 - b) * 100) >> 8));
  }
  DYN[240 * 3] = 255; DYN[240 * 3 + 1] = 232; DYN[240 * 3 + 2] = 178;
  DYN[241 * 3] = 255; DYN[241 * 3 + 1] = 255; DYN[241 * 3 + 2] = 255;

  // the base layer's palette: ground, the tube's four shades, ring, fill, plate, plate edge, and from 32 a dot in each hue
  static const uint8_t base[9][3] = {{4, 5, 9}, {14, 12, 11}, {30, 25, 19}, {58, 48, 35}, {96, 80, 56}, {150, 126, 84}, {16, 14, 13}, {74, 62, 44}, {132, 110, 74}};
  for (int i = 0; i < 9; i++) {
    PAL[i * 3] = base[i][0];
    PAL[i * 3 + 1] = base[i][1];
    PAL[i * 3 + 2] = base[i][2];
  }
  for (int h = 0; h < 120; h++) {
    PAL[(32 + h) * 3] = (uint8_t)((DYN[h * 3] * 150) >> 8);
    PAL[(32 + h) * 3 + 1] = (uint8_t)((DYN[h * 3 + 1] * 150) >> 8);
    PAL[(32 + h) * 3 + 2] = (uint8_t)((DYN[h * 3 + 2] * 150) >> 8);
  }
  for (int a = 0; a < TAILN; a++) TAILT[a] = (uint8_t)((190 * (TAILN - a) * (TAILN - a)) / (TAILN * TAILN));
  for (int d2 = 0; d2 < 640; d2++) SQT[d2] = (uint16_t)isqrtU((uint32_t)d2 << 8);
  for (int d2 = 0; d2 < 29; d2++) ORB[d2] = (uint8_t)((255 * (29 - d2) * (29 + 29 - d2)) / 1682);
  for (int d2 = 0; d2 < 26; d2++) HALO[d2] = (uint8_t)((130 * (26 - d2) * (26 - d2)) / 676);
  for (int i = 0; i < 256; i++) HEATT[i] = (uint8_t)(i * 2 > 255 ? 255 : i * 2);
  P = (uint8_t*)PFMem::alloc(W * H);
  EL = (uint8_t*)PFMem::alloc(W * H);
  A = (uint8_t*)PFMem::alloc(W * H);
  HQ = (uint8_t*)PFMem::alloc(W * H);
  if (P) memset(P, 0, W * H);
  if (EL) memset(EL, 0, W * H);
  if (A) memset(A, 0, W * H);
  if (HQ) memset(HQ, 0, W * H);
}

// ---- laying a mesh ----
inline int chain(int off, int ax, int ay, int bx, int by, int bend) {
  int n = 0;
  if (bend == 0) {
    const int dx = (bx > ax) - (bx < ax), dy = (by > ay) - (by < ay);
    const int len = abs(bx - ax) + abs(by - ay);
    for (int i = 0; i <= len; i++) cell[off + n++] = (uint16_t)((ay + dy * i) * W + ax + dx * i);
    return n;
  }
  const int cx = bend == 1 ? bx : ax, cy = bend == 1 ? ay : by;
  const int d1x = (cx > ax) - (cx < ax), d1y = (cy > ay) - (cy < ay);
  const int d2x = (bx > cx) - (bx < cx), d2y = (by > cy) - (by < cy);
  const int l1 = abs(cx - ax) + abs(cy - ay), l2 = abs(bx - cx) + abs(by - cy);
  for (int i = 0; i <= l1 - CH; i++) cell[off + n++] = (uint16_t)((ay + d1y * i) * W + ax + d1x * i);
  const int sx = cx - d1x * CH, sy = cy - d1y * CH;
  for (int j = 1; j <= CH; j++) cell[off + n++] = (uint16_t)((sy + j * (d1y + d2y)) * W + sx + j * (d1x + d2x));
  for (int i = CH + 1; i <= l2; i++) cell[off + n++] = (uint16_t)((cy + d2y * i) * W + cx + d2x * i);
  return n;
}

inline int cellAt(int d, int k) {
  const int e = d >> 1;
  return (d & 1) ? cell[eoff[e] + ecnt[e] - 1 - k] : cell[eoff[e] + k];
}

inline int dirOf(int delta) { return delta == 1 ? 0 : delta == 64 ? 2 : delta == -1 ? 4 : 6; }

void loadMesh(int k) {
  const uint8_t* mn = MESH_N[k];
  const uint8_t* me = MESH_E[k];
  N = MESH_NN[k] >> 1;
  E = MESH_NE[k] / 3;
  curMesh = k;
  memset(deg, 0, sizeof(deg));
  for (int i = 0; i < N; i++) {
    nx[i] = mn[i * 2];
    ny[i] = mn[i * 2 + 1];
  }
  int off = 0;
  for (int e = 0; e < E; e++) {
    const int a = me[e * 3], b = me[e * 3 + 1], bend = me[e * 3 + 2];
    const int n = chain(off, nx[a], ny[a], nx[b], ny[b], bend);
    eoff[e] = (uint16_t)off;
    ecnt[e] = (uint16_t)n;
    edst[e * 2] = (uint8_t)b;
    edst[e * 2 + 1] = (uint8_t)a;
    lenq[e * 2] = lenq[e * 2 + 1] = (n - 1) << 8;
    edir[e * 2] = (uint8_t)dirOf((int)cell[off + 1] - (int)cell[off]);
    edir[e * 2 + 1] = (uint8_t)dirOf((int)cell[off + n - 2] - (int)cell[off + n - 1]);
    adj[a * 8 + deg[a]++] = (uint8_t)(e * 2);
    adj[b * 8 + deg[b]++] = (uint8_t)(e * 2 + 1);
    off += n;
  }

  // next hop and hops to every station, by breadth-first search from it
  uint8_t q[MAXN];
  memset(dist, 255, sizeof(dist));
  memset(nh, 255, sizeof(nh));
  for (int dest = 0; dest < N; dest++) {
    const int base = dest * MAXN;
    int head = 0, tail = 0;
    dist[base + dest] = 0;
    q[tail++] = (uint8_t)dest;
    while (head < tail) {
      const int u = q[head++];
      for (int j = 0; j < deg[u]; j++) {
        const int d = adj[u * 8 + j];
        const int w = edst[d];
        if (dist[base + w] == 255) {
          dist[base + w] = (uint8_t)(dist[base + u] + 1);
          nh[base + w] = (uint8_t)(d ^ 1);
          q[tail++] = (uint8_t)w;
        }
      }
    }
  }

  // paint the tubes, then the stations over them
  memset(P, 0, W * H);
  memset(EL, 0, W * H);
  memset(heat, 0, sizeof(heat));
  for (int e = 0; e < E; e++) {
    for (int c = 0; c < ecnt[e]; c++) {
      const int pix = cell[eoff[e] + c];
      const int x = pix & 63, y = pix >> 6;
      for (int dy = -1; dy <= 1; dy++)
        for (int dx = -1; dx <= 1; dx++) {
          const int X = x + dx, Y = y + dy;
          if (X < 0 || X >= W || Y < 0 || Y >= H) continue;
          const int v = STAMP[(dy + 1) * 3 + dx + 1];
          if (v > P[Y * W + X]) {
            P[Y * W + X] = (uint8_t)v;
            EL[Y * W + X] = (uint8_t)(e + 1);
          }
        }
    }
  }
  for (int n = 0; n < N; n++) {
    const int cx = nx[n], cy = ny[n], dot = 32 + hueOf(n), dg = deg[n];
    for (int dy = -3; dy <= 3; dy++)
      for (int dx = -3; dx <= 3; dx++) {
        const int d2 = dx * dx + dy * dy, ax = abs(dx), ay = abs(dy);
        int v;
        if (dg >= 3) v = d2 <= 1 ? dot : d2 <= 5 ? 6 : (d2 >= 8 && d2 <= 10) ? 5 : -1;
        else if (dg == 2) v = (ax > 2 || ay > 2) ? -1 : d2 <= 1 ? dot : d2 <= 2 ? 6 : (d2 == 4 || d2 == 5) ? 5 : -1;
        else v = (ax > 2 || ay > 2) ? -1 : d2 <= 1 ? dot : (ax == 2 || ay == 2) ? 8 : 7;
        if (v >= 0) {
          P[(cy + dy) * W + cx + dx] = (uint8_t)v;
          EL[(cy + dy) * W + cx + dx] = 0;
        }
      }
    door[n] = deg[n] ? edir[adj[n * 8]] : 0;
    doorSub[n] = 0;
  }

  // every capsule off the old mesh
  memset(cst, OFF, sizeof(cst));
  memset(hold, -1, sizeof(hold));
  memset(glow, 0, sizeof(glow));
  memset(pulse, 0, sizeof(pulse));
  memset(ccommit, 0, sizeof(ccommit));
  memset(cresv, -1, sizeof(cresv));
}

// ---- the sim ----
inline bool entranceClear(int i, int d) {
  for (int j = 0; j < MAXC; j++) {
    if (j == i || cst[j] != RUN) continue;
    if (cedge[j] == d && cpos[j] < SPC) return false;
    if (ccommit[j] && cnxt[j] == d) return false;
  }
  return true;
}

// the tube a capsule takes out of station v: the table's, with the odds the knob gives, or a random one that is not the way it came
inline int routeFrom(int v, int dest, int back) {
  bool smart;
  if (smart16 >= 65536) smart = true;
  else if (smart16 <= 0) smart = false;
  else smart = (int)(esp_random() >> 16) < smart16;
  if (smart) return nh[dest * MAXN + v];
  const int dg = deg[v];
  const int cnt = (back >= 0 && dg > 1) ? dg - 1 : dg;
  int k = (int)((esp_random() >> 16) % (uint32_t)cnt);
  for (int j = 0; j < dg; j++) {
    const int d = adj[v * 8 + j];
    if (back >= 0 && dg > 1 && d == back) continue;
    if (k == 0) return d;
    k--;
  }
  return adj[v * 8];
}

inline void histPush(int i, int pix) {
  const int h = (hhead[i] + 1) & (HN - 1);
  hhead[i] = (uint8_t)h;
  hpix[i * HN + h] = (uint16_t)pix;
  hbirth[i * HN + h] = (uint16_t)tick;
  if (hcnt[i] < HN) hcnt[i]++;
}

// a capsule has entered tube d: where it will go at the far end, or -1 if that is its own station
inline void decideNext(int i, int d) {
  const int v = edst[d];
  cnxt[i] = cdest[i] == v ? -1 : (int16_t)routeFrom(v, cdest[i], d ^ 1);
  ccommit[i] = 0;
}

inline void release(int i) {
  if (cresv[i] >= 0) {
    hold[cresv[i]] = -1;
    cresv[i] = -1;
  }
  if (cst[i] == HOLD) hold[cnode[i]] = -1;
  cst[i] = OFF;
  ccommit[i] = 0;
}

inline void launch(int i) {
  const int n = cnode[i];
  if (cretire[i]) {
    release(i);
    return;
  }
  if (!cdestset[i]) {
    int far = 0, any = 0;
    for (int m = 0; m < N; m++) {
      if (m == n) continue;
      any++;
      if (dist[m * MAXN + n] >= 2) far++;
    }
    const int need = far > 0 ? 2 : 0;
    const int cnt = far > 0 ? far : any;
    int k = (int)((esp_random() >> 16) % (uint32_t)cnt);
    for (int m = 0; m < N; m++) {
      if (m == n || dist[m * MAXN + n] < need) continue;
      if (k == 0) {
        cdest[i] = (uint8_t)m;
        break;
      }
      k--;
    }
    cdestset[i] = 1;
    cnxt[i] = (int16_t)routeFrom(n, cdest[i], -1);
  }
  if (entranceClear(i, cnxt[i])) {
    const int d = cnxt[i];
    cst[i] = RUN;
    cedge[i] = (uint8_t)d;
    cpos[i] = 0;
    cvel[i] = 0;
    clast[i] = 0;
    hold[n] = -1;
    hcnt[i] = 0;
    histPush(i, cellAt(d, 0));
    cdestset[i] = 0;
    cwait[i] = 0;
    decideNext(i, d);
    return;
  }
  cwait[i]++;
  if (cwait[i] == REROUTE) {
    // the tube it wanted stays full: any other with room
    int freeN = 0;
    for (int j = 0; j < deg[n]; j++)
      if (adj[n * 8 + j] != cnxt[i] && entranceClear(i, adj[n * 8 + j])) freeN++;
    if (freeN > 0) {
      int k = (int)((esp_random() >> 16) % (uint32_t)freeN);
      for (int j = 0; j < deg[n]; j++) {
        const int d = adj[n * 8 + j];
        if (d == cnxt[i] || !entranceClear(i, d)) continue;
        if (k == 0) {
          cnxt[i] = (int16_t)d;
          break;
        }
        k--;
      }
    }
  } else if (cwait[i] > VENT) {
    release(i);
  }
}

inline int dwellSteps() {
  const uint32_t base = (uint32_t)dwellSteps0;
  const uint32_t r = esp_random() >> 16;
  return (int)(((base * 3) >> 2) + ((r * (base >> 1)) >> 16));
}

inline void arrive(int i, int n) {
  cst[i] = HOLD;
  cnode[i] = (uint8_t)n;
  hold[n] = (int8_t)i;
  cresv[i] = -1;
  ccommit[i] = 0;
  cdestset[i] = 0;
  cwait[i] = 0;
  pulse[n] = 1;
  glow[n] = 255;
  ctimer[i] = dwellSteps();
}

inline bool tryCommit(int i) {
  const int d = cedge[i], v = edst[d];
  if (cnxt[i] < 0) {
    if (hold[v] >= 0) return false;
    hold[v] = (int8_t)i;
    cresv[i] = (int8_t)v;
  } else if (!entranceClear(i, cnxt[i])) {
    return false;
  }
  ccommit[i] = 1;
  return true;
}

inline void runStep(int i) {
  const int d = cedge[i], L = lenq[d];
  int pos = cpos[i], vel = cvel[i];
  int limit = L;
  bool lead = false;
  for (int j = 0; j < MAXC; j++) {
    if (j == i || cst[j] != RUN || cedge[j] != d) continue;
    const int pj = cpos[j];
    if (pj > pos || (pj == pos && j < i)) {
      lead = true;
      if (pj - SPC < limit) limit = pj - SPC;
    }
  }
  if (!ccommit[i]) {
    if (!lead && L - pos <= CHECK) tryCommit(i);
    if (!ccommit[i] && L - GATE < limit) limit = L - GATE;
  }
  if (limit >= L) {
    // clear all the way: run on
    vel += ACC;
    if (vel > VMAX) vel = VMAX;
    pos += vel;
    cwait[i] = 0;
  } else {
    const int dst = limit - pos;
    if (dst < 48) {
      if (dst > 0) pos = limit;
      vel = 0;
      cwait[i]++;
      if (!lead && !ccommit[i] && cwait[i] == REROUTE && cnxt[i] >= 0) {
        const int v = edst[d];
        int freeN = 0;
        for (int j = 0; j < deg[v]; j++)
          if (adj[v * 8 + j] != cnxt[i] && entranceClear(i, adj[v * 8 + j])) freeN++;
        if (freeN > 0) {
          int k = (int)((esp_random() >> 16) % (uint32_t)freeN);
          for (int j = 0; j < deg[v]; j++) {
            const int e2 = adj[v * 8 + j];
            if (e2 == cnxt[i] || !entranceClear(i, e2)) continue;
            if (k == 0) {
              cnxt[i] = (int16_t)e2;
              break;
            }
            k--;
          }
        }
      }
      if (cwait[i] > VENT) {
        release(i);
        return;
      }
    } else {
      int vm = dst >> 3;
      if (vm > VMAX) vm = VMAX;
      vel += ACC;
      if (vel > vm) vel = vm;
      pos += vel;
      if (pos > limit) pos = limit;
      cwait[i] = 0;
    }
  }
  if (pos >= L) {
    const int v = edst[d];
    // the head has reached the station's centre
    const int c = L >> 8;
    while (clast[i] < c) {
      clast[i]++;
      histPush(i, cellAt(d, clast[i]));
    }
    if (cnxt[i] < 0) {
      arrive(i, v);
      return;
    }
    const int e2 = cnxt[i];
    pos -= L;
    cedge[i] = (uint8_t)e2;
    clast[i] = 0;
    cpos[i] = pos;
    cvel[i] = vel;
    decideNext(i, e2);
    return;
  }
  cpos[i] = pos;
  cvel[i] = vel;
  const int c = pos >> 8;
  while (clast[i] < c) {
    clast[i]++;
    histPush(i, cellAt(d, clast[i]));
  }
}

void step() {
  // new capsules, for any short of the load
  for (int i = 0; i < MAXC; i++) {
    if (cst[i] != OFF || i >= loadN) continue;
    int freeN = 0;
    for (int n = 0; n < N; n++)
      if (hold[n] < 0) freeN++;
    if (freeN == 0) continue;
    int k = (int)((esp_random() >> 16) % (uint32_t)freeN), n = 0;
    for (; n < N; n++) {
      if (hold[n] >= 0) continue;
      if (k == 0) break;
      k--;
    }
    cst[i] = HOLD;
    cnode[i] = (uint8_t)n;
    hold[n] = (int8_t)i;
    cdestset[i] = 0;
    cwait[i] = 0;
    ccommit[i] = 0;
    hcnt[i] = 0;
    const uint32_t r = esp_random() >> 16;
    ctimer[i] = 1 + (int)(r % 90u);
  }
  for (int i = 0; i < MAXC; i++) {
    const int s = cst[i];
    if (s == HOLD) {
      if (--ctimer[i] <= 0) launch(i);
    } else if (s == RUN) {
      runStep(i);
      if (cst[i] == RUN) {
        const int e = cedge[i] >> 1, h = heat[e] + 160;
        heat[e] = (uint16_t)(h > 65535 ? 65535 : h);
      }
    }
  }
  for (int e = 0; e < E; e++) {
    const int h = heat[e];
    if (h > 0) heat[e] = (uint16_t)(h - (h >> 8) - 1);
  }
  for (int n = 0; n < N; n++) {
    const int h = hold[n];
    if (h >= 0 && cst[h] == HOLD) glow[n] = 255;
    else if (glow[n] > 0) glow[n] = (uint8_t)(glow[n] - (glow[n] >> 3) - 1);
    if (pulse[n] > 0 && ++pulse[n] > PULSE_LEN) pulse[n] = 0;
    doorBest[n] = 0x7fffffff;
    doorTgt[n] = -1;
  }
  // each junction's diverter turns to the tube of the nearest capsule that has chosen one
  for (int i = 0; i < MAXC; i++) {
    if (cst[i] != RUN || cnxt[i] < 0) continue;
    const int v = edst[cedge[i]];
    if (deg[v] < 3) continue;
    const int rem = lenq[cedge[i]] - cpos[i];
    if (rem < DOORR && rem < doorBest[v]) {
      doorBest[v] = rem;
      doorTgt[v] = (int8_t)edir[cnxt[i]];
    }
  }
  for (int n = 0; n < N; n++) {
    if (deg[n] < 3) continue;
    const int tg = doorTgt[n];
    if (tg < 0 || tg == door[n]) {
      doorSub[n] = 0;
      continue;
    }
    if (++doorSub[n] >= 3) {
      doorSub[n] = 0;
      const int diff = (tg - door[n] + 8) & 7;
      door[n] = (uint8_t)((door[n] + (diff <= 4 ? 1 : 7)) & 7);
    }
  }
  tick = (tick + 1) & 0xffff;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mesh, 1.0f, 6.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &load, 8.0f, 20.0f, 12.0f / 48.0f);
  PFParams::apply(input, 2, &routing, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dwell, 0.8f, 8.0f, 7.2f / 48.0f);
  if (!P || !EL || !A || !HQ) return;
  int m = PFMath::ifloor(mesh + 0.5f);
  m = m < 1 ? 1 : m > NMESH ? NMESH : m;
  int ld = PFMath::ifloor(load + 0.5f);
  ld = ld < 8 ? 8 : ld > MAXC ? MAXC : ld;
  int rt = PFMath::ifloor((routing + 1.0f) * 16.0f + 0.5f);
  rt = rt < 0 ? 0 : rt > 32 ? 32 : rt;
  int d10 = PFMath::ifloor(dwell * 10.0f + 0.5f);
  d10 = d10 < 8 ? 8 : d10 > 80 ? 80 : d10;
  loadN = ld;
  smart16 = rt * 2048;
  dwellSteps0 = d10 * 6;
  for (int i = 0; i < MAXC; i++) cretire[i] = i >= ld ? 1 : 0;
  if (m - 1 != curMesh) loadMesh(m - 1);
  if (!primed) {
    primed = true;
    for (int s = 0; s < PRIME; s++) step();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us > 100000 ? 100000 : us < 0 ? 0 : us;
  acc += us;
  while (acc >= STEP_US) {
    acc -= STEP_US;
    step();
  }
}

// ---- the picture ----
inline void put(int pix, int a, int hq) {
  if (a > A[pix]) {
    A[pix] = (uint8_t)a;
    HQ[pix] = (uint8_t)hq;
  }
}

inline void putXY(int x, int y, int a, int hq) {
  if (x >= 0 && x < W && y >= 0 && y < H) put(y * W + x, a, hq);
}

inline void stamp(int pix, int aC, int aF, int hq) {
  put(pix, aC, hq + 120);
  put(pix - 1, aF, hq);
  put(pix + 1, aF, hq);
  put(pix - W, aF, hq);
  put(pix + W, aF, hq);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (curMesh < 0 || !P || !EL || !A || !HQ) {
    PFCanvas::present();
    return;
  }

  // stations: the orb of a landed capsule, the diverter, the ring of light a landing sends out
  for (int n = 0; n < N; n++) {
    const int cx = nx[n], cy = ny[n], h = hueOf(n), dg = deg[n], g = glow[n];
    if (g > 0) {
      for (int dy = -5; dy <= 5; dy++)
        for (int dx = -5; dx <= 5; dx++) {
          const int d2 = dx * dx + dy * dy;
          if (d2 > 28) continue;
          putXY(cx + dx, cy + dy, (g * ORB[d2]) >> 8, d2 <= 2 ? h + 120 : h);
        }
    }
    if (dg >= 3) {
      const int a = door[n];
      put((cy + DY8[a]) * W + cx + DX8[a], 255, 240);
      put((cy + DY8[a] * 2) * W + cx + DX8[a] * 2, 255, 240);
      put((cy + DY8[a] * 3) * W + cx + DX8[a] * 3, 190, 240);
    }
    const int t = pulse[n];
    if (t > 0) {
      const int rq = 48 + ((t * 176) / PULSE_LEN);
      const int rem = PULSE_LEN - t;
      const int lvl = (255 * rem) / PULSE_LEN;
      const int R = (rq >> 4) + 3;
      for (int dy = -R; dy <= R; dy++) {
        const int Y = cy + dy;
        if (Y < 0 || Y >= H) continue;
        for (int dx = -R; dx <= R; dx++) {
          const int X = cx + dx;
          if (X < 0 || X >= W) continue;
          const int dq = SQT[dx * dx + dy * dy];
          int w = 32 - (dq > rq ? dq - rq : rq - dq);
          w = w > 16 ? 16 : w;
          if (w > 0) put(Y * W + X, (lvl * w) >> 4, h);
          else if (dq < rq) put(Y * W + X, lvl >> 3, h);
        }
      }
    }
  }

  // capsules: a body of five LED with a bright spine, a soft glow round it, and a trail that fades with age
  for (int i = 0; i < MAXC; i++) {
    const int s = cst[i];
    if (s == OFF) continue;
    const int h = hueOf(cdest[i]);
    const int cnt = hcnt[i];
    for (int k = 0; k < cnt; k++) {
      const int idx = i * HN + ((hhead[i] - k) & (HN - 1));
      const int age = (tick - hbirth[idx]) & 0xffff;
      const int pix = hpix[idx];
      if (s == RUN && k < BODY) {
        stamp(pix, k == 0 ? 255 : 235, k == 0 ? 190 : 150, h);
        if (k == 2) {
          const int cx = pix & 63, cy = pix >> 6;
          for (int dy = -5; dy <= 5; dy++)
            for (int dx = -5; dx <= 5; dx++) {
              const int d2 = dx * dx + dy * dy;
              if (d2 > 25) continue;
              putXY(cx + dx, cy + dy, HALO[d2], h);
            }
        }
      } else if (age < TAILN) {
        const int a = TAILT[age];
        stamp(pix, a, a > 60 ? (a * 5) >> 3 : 0, h);
      }
    }
  }

  for (int e = 0; e < E; e++) hv[e + 1] = HEATT[heat[e] >> 8];
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int i = y * W + x, p = P[i] * 3;
      int r = PAL[p], g = PAL[p + 1], b = PAL[p + 2];
      const int eid = EL[i];
      if (eid) {
        const int m = (hv[eid] * CW[P[i]]) >> 8;
        r += (HOT[0] * m) >> 8;
        g += (HOT[1] * m) >> 8;
        b += (HOT[2] * m) >> 8;
      }
      const int a = A[i];
      if (a) {
        A[i] = 0;
        const int q = HQ[i] * 3;
        r += ((DYN[q] - r) * a) >> 8;
        g += ((DYN[q + 1] - g) * a) >> 8;
        b += ((DYN[q + 2] - b) * a) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  PFCanvas::present();
}
}  // namespace PneumaticPost
