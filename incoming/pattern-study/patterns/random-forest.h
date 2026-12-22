// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Random Forest
// Author:  patternflow-lab
// Lineage: Random forests, Leo Breiman, 2001, and the CART tree they are made of, Breiman, Friedman, Olshen and Stone, 1984, both from memory; the integer training, the wipes between trees and the drawing are original, pattern round 331
// Twin:    incoming/pattern-study/patterns/random-forest.js (the JavaScript is the source of truth)
//
// The device's copy of Random Forest, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing after setup() is a float or a libm call. Positions are whole
// numbers of 1/256 LED, angles are 16 bit turns, and the sines come from one
// 1024 step table with a linear step between entries. A tree is trained on
// positions rounded to 1/4 LED and the Gini of a cut is compared as a fraction
// of whole numbers in 64 bits, so it is the tree the JavaScript grows from the
// same draws. The votes are three planes of 32 bit sums that a tree adds to by
// leaf rectangle, so a frame is 8192 reads of three planes, at most one
// division a LED, and the dots by table, squared distance in and coverage out.
// The statics come to about 20 KB, and setup() takes 208 KB from PFMem: forty
// slots of two trees, the vote planes and the frame. The clocks are 32-bit
// integers that wrap by themselves. A frame costs most the moment Depth or
// Trees moves, which lays every tree down again, and while many trees are
// being renewed at once.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RandomForest {
const char* NAME = "Random Forest";
const char* const KNOB_LABELS[4] = {"Dataset", "Depth", "Trees", "Flips"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W, H = FRAME_H, N = FRAME_W * FRAME_H;
constexpr int NPC = 40, NP = 120, NT = 40, MAXD = 10, NN = 128, NW = 33;
constexpr int MINLEAF = 2;
constexpr int32_t FADE_US = 300000;
constexpr int32_t AGE_MAX = 60000000;
constexpr int SEAM = 77;

// knobs, opening where the Lab opens them
float dataset = 1.0f;
float depth = 2.0f;
float trees = 1.0f;
float flips = 0.06f;

int16_t SN[1025];       // Q14 sine, 1024 steps a turn
uint8_t RING[2048];     // pale rim of a dot by squared distance in 1/256 LED2, 0..128
uint16_t CORE[1024];    // body of a dot, 0..256
uint16_t VL[257];       // brightness by vote margin, 0..256

const int CHQ[3] = {6736, 35499, 60257};
const int CDQ[3] = {4024, 5571, 3403};
const int CSI[3] = {225, 225, 205};
const int CVI[3] = {255, 179, 219};
const int CELLS[12] = {0, 0, 1, 2, 0, 1, 1, 0, 0, 2, 1, 1};
const uint32_t WK1[33] = {141u, 92u, 117u, 161u, 101u, 131u, 88u, 110u, 148u, 95u, 122u, 84u, 104u, 137u, 91u, 115u, 156u, 99u, 128u, 86u, 108u, 144u, 94u, 119u, 165u, 102u, 133u, 89u, 112u, 151u, 97u, 124u, 85u};
const uint32_t WK2[33] = {145u, 180u, 239u, 119u, 142u, 177u, 233u, 118u, 140u, 173u, 227u, 116u, 138u, 170u, 222u, 115u, 136u, 167u, 217u, 113u, 134u, 164u, 212u, 112u, 132u, 161u, 207u, 110u, 130u, 158u, 202u, 109u, 128u};
const uint32_t WF1[33] = {0xcce2c64bu, 0xe2eda809u, 0x55787465u, 0xdf7244ddu, 0xe69603bcu, 0x5fe12197u, 0x7d03fdadu, 0xec3f50e0u, 0x6ebf2ea4u, 0x7fabbdd5u, 0xf48fd2e7u, 0x179c89c5u, 0x840814b7u, 0x007e5caau, 0x19677f5bu, 0x8a9daa46u, 0x1189d4efu, 0x1ca92347u, 0x942cf31au, 0xb3b1ccf4u, 0x21cc9926u, 0xa1d82a31u, 0xb6015ea9u, 0x296a2b77u, 0xb56a711cu, 0xb9ec6022u, 0x3461e1d1u, 0x4ff617a9u, 0xbfece98bu, 0x440b624au, 0x52d6eb7cu, 0xc8b2afc2u, 0xea719081u};
const uint32_t WF2[33] = {0x6aa5f661u, 0x292b9534u, 0x04f2ae8fu, 0x006f9a13u, 0xaf5be477u, 0x6c577abbu, 0x44da8553u, 0x460adeb9u, 0xf427c3d5u, 0xafad6cbcu, 0x8522f385u, 0x8bb282e8u, 0x390896f4u, 0xf32b1426u, 0xc5c4f6d1u, 0xd1660fe3u, 0x7dfd6f56u, 0x36ce458cu, 0x06ba3662u, 0x172514ccu, 0xc3056c69u, 0x7a94fd3fu, 0x47fcef58u, 0x5cef2644u, 0x081fba8cu, 0xbe7d5bceu, 0x8987e3e0u, 0xa2c3de19u, 0x4d4b9220u, 0x0285a2e8u, 0xcb564c84u, 0xe8a2daf6u, 0x928836b1u};

// the points
uint8_t cls[NP], lab[NP], fo[NP], rnk[NP], odd[NP];
int32_t va[NP], vr[NP], th[NP], rx[NP], ry[NP];
uint32_t jk1[NP], jk2[NP], jp1[NP], jp2[NP];
uint32_t wa1[NW], wa2[NW], spA = 0;
int32_t wq[NW];
int32_t ox[NP], oy[NP], tx[NP], ty[NP], x8[NP], y8[NP], xq[NP], yq[NP], x4[NP], y4[NP];
int32_t ccx[3], ccy[3], col[9];

// the forest: two trees a slot, the one in force and the one it replaces while a wipe runs
int8_t* tf = nullptr;
int16_t* tt = nullptr;
int16_t* trr = nullptr;
uint8_t* ts = nullptr;
int32_t* v0 = nullptr;
int32_t* v1 = nullptr;
int32_t* v2 = nullptr;
uint8_t* win = nullptr;
uint8_t* rgb = nullptr;
uint8_t curT[NT], dirT[NT], staleT[NT];
int32_t ageT[NT], fpT[NT], wtT[NT];
uint8_t wgt[NP];
int32_t ord[NP], keys[NP];
int nc = 0;
int frames = 0, D = 2, A = 1, Tq = 256, nf = 7, dsq = 1024;
int32_t wsum = 256, gK = 16448, lastDsq = -9999, lastNf = -1, acc = 0;

inline int clampI(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
inline float clampF(float v, float a, float b) { return v < a ? a : v > b ? b : v; }

inline int sinA(int a) {
  a &= 65535;
  const int i = a >> 6;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 63)) >> 6);
}
inline int cosA(int a) { return sinA(a + 16384); }
inline int sinP(uint32_t ph) {
  const int i = (int)(ph >> 22);
  return SN[i] + (((SN[i + 1] - SN[i]) * (int)((ph >> 6) & 65535u)) >> 16);
}

inline int isqrt(uint32_t n) {
  uint32_t r = 0, b = 1u << 30;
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
  return (int)r;
}

inline uint32_t hh(int i, int s) {
  uint32_t x = ((uint32_t)(i + 1) * 0x9e3779b1u) ^ ((uint32_t)(s + 7) * 0x85ebca6bu);
  x = (x ^ (x >> 15)) * 0x2c1b3c6du;
  x = (x ^ (x >> 12)) * 0x297a2d39u;
  return x ^ (x >> 15);
}

inline void hsvI(int h16, int s, int v, int32_t* out) {
  h16 &= 65535;
  const int h6 = h16 * 6, k = h6 >> 16, f = h6 & 65535;
  const int sf = (s * f) >> 8;
  const int p = (v * (256 - s)) >> 8, q = (v * (65536 - sf)) >> 16, t = (v * (65536 - (s << 8) + sf)) >> 16;
  int r, g, b;
  switch (k) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    default: r = v; g = p; b = q; break;
  }
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

void setup() {
  for (int i = 0; i < 1024; i++) SN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  SN[1024] = SN[0];
  for (int i = 0; i < 2048; i++) RING[i] = (uint8_t)PFMath::ifloor(clampF(2.8f - sqrtf((float)i / 256.0f), 0.0f, 1.0f) * 128.0f + 0.5f);
  for (int i = 0; i < 1024; i++) CORE[i] = (uint16_t)PFMath::ifloor(clampF(1.95f - sqrtf((float)i / 256.0f), 0.0f, 1.0f) * 256.0f + 0.5f);
  for (int i = 0; i <= 256; i++) VL[i] = (uint16_t)(56 + ((200 * ((i * i * (768 - 2 * i)) >> 16)) >> 8));

  for (int i = 0; i < NP; i++) {
    const int c = i / NPC, j = i % NPC;
    cls[i] = (uint8_t)c;
    odd[i] = (uint8_t)(j & 1);
    va[i] = (j * 25033 + c * 13559) & 65535;
    vr[i] = isqrt((uint32_t)(((2 * j + 1) * 4096) / 5));
    th[i] = ((2 * j + 1) * 2048) / 5;
    const uint32_t m = (uint32_t)((j >> 1) + 1);
    rx[i] = (int)((0x80000000u + m * 3242174889u) >> 24) - 128;
    ry[i] = (int)((0x80000000u + m * 2447445413u) >> 24) - 128;
    rnk[i] = (uint8_t)((i * 37) % NP);
    fo[i] = (uint8_t)(1 + (hh(i, 5) & 1u));
    jk1[i] = 140u + hh(i, 1) % 340u;
    jk2[i] = 140u + hh(i, 2) % 340u;
    jp1[i] = hh(i, 3);
    jp2[i] = hh(i, 4);
    lab[i] = cls[i];
  }
  for (int k = 0; k < NW; k++) {
    wa1[k] = WF1[k];
    wa2[k] = WF2[k];
    wq[k] = 0;
  }
  spA = 0;

  if (!tf) {
    tf = (int8_t*)PFMem::alloc(2 * NT * NN);
    tt = (int16_t*)PFMem::alloc(2 * NT * NN * sizeof(int16_t));
    trr = (int16_t*)PFMem::alloc(2 * NT * NN * sizeof(int16_t));
    ts = (uint8_t*)PFMem::alloc(2 * NT * NN * 3);
    v0 = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    v1 = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    v2 = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    win = (uint8_t*)PFMem::alloc(N);
    rgb = (uint8_t*)PFMem::alloc(3 * N);
  }
  frames = 0;
  nc = 0;
  D = 2;
  A = 1;
  Tq = 256;
  wsum = 256;
  gK = 16448;
  lastDsq = -9999;
  lastNf = -1;
  acc = 0;
  dsq = 1024;
  nf = 7;
}

// ---------- the four layouts of the points, in 1/256 LED ----------

void separate(int dmin) {
  for (int it = 0; it < 4; it++) {
    for (int a = 0; a < 3; a++) {
      for (int b = a + 1; b < 3; b++) {
        int dx = ccx[b] - ccx[a], dy = ccy[b] - ccy[a];
        int d = isqrt((uint32_t)(dx * dx + dy * dy));
        if (d < dmin) {
          if (d < 1) {
            dx = 256;
            dy = 0;
            d = 256;
          }
          const int m = dmin - d;
          const int sx = (dx * m) / (2 * d), sy = (dy * m) / (2 * d);
          ccx[a] -= sx;
          ccy[a] -= sy;
          ccx[b] += sx;
          ccy[b] += sy;
        }
      }
    }
    for (int a = 0; a < 3; a++) {
      ccx[a] = clampI(ccx[a], 4096, 12288);
      ccy[a] = clampI(ccy[a], 4096, 28672);
    }
  }
}

void layBlobs(int32_t* px, int32_t* py) {
  for (int c = 0; c < 3; c++) {
    ccx[c] = 8192 + ((6144 * wq[c * 2]) >> 14);
    ccy[c] = 16384 + ((12800 * wq[c * 2 + 1]) >> 14);
  }
  separate(7936);
  for (int i = 0; i < NP; i++) {
    const int c = cls[i];
    const int R = 4096 + ((384 * wq[6 + c]) >> 14);
    const int rr = (R * vr[i]) >> 8;
    px[i] = ccx[c] + ((rr * cosA(va[i])) >> 14);
    py[i] = ccy[c] + ((rr * sinA(va[i])) >> 14);
  }
}

void layMoons(int32_t* px, int32_t* py) {
  const int cx = 8192 + ((1536 * wq[8]) >> 14), cy = 16384 + ((7680 * wq[9]) >> 14);
  const int al = 14081 + ((11473 * wq[10]) >> 14);
  const int R = 4096 + ((384 * wq[24]) >> 14);
  const int ca = cosA(al), sa = sinA(al);
  int bx = 8192 + ((5632 * wq[11]) >> 14), by = 16384 + ((11776 * wq[12]) >> 14);
  const int dx = bx - cx, dy = by - cy, d = isqrt((uint32_t)(dx * dx + dy * dy)) + 1;
  if (d < 8448) {
    bx = cx + (dx * 8448) / d;
    by = cy + (dy * 8448) / d;
  }
  bx = clampI(bx, 3840, 12544);
  by = clampI(by, 3840, 28928);
  for (int i = 0; i < NP; i++) {
    const int c = cls[i];
    if (c == 2) {
      const int rr = (3584 * vr[i]) >> 8;
      px[i] = bx + ((rr * cosA(va[i])) >> 14);
      py[i] = by + ((rr * sinA(va[i])) >> 14);
      continue;
    }
    const int RR = R + ((rx[i] * 205) >> 5);
    const int ct = cosA(th[i]), st = sinA(th[i]);
    int lx, ly;
    if (c == 0) {
      lx = ((RR * ct) >> 14) - (R >> 1);
      ly = ((RR * st) >> 14) - (R >> 2);
    } else {
      lx = (R >> 1) - ((RR * ct) >> 14);
      ly = (R >> 2) - ((RR * st) >> 14);
    }
    px[i] = cx + ((lx * ca - ly * sa) >> 14);
    py[i] = cy + ((lx * sa + ly * ca) >> 14);
  }
}

void laySpiral(int32_t* px, int32_t* py) {
  const int cx = 8192 + ((768 * wq[13]) >> 14), cy = 16384 + ((7168 * wq[14]) >> 14);
  const int R1 = 6656 + ((512 * wq[15]) >> 14), R0 = 896;
  const int tw = 21904 + ((5737 * wq[16]) >> 14);
  const int al = (int)(spA >> 16) + ((5215 * wq[17]) >> 14);
  for (int i = 0; i < NP; i++) {
    const int c = cls[i];
    const int r0 = R0 + (((R1 - R0) * vr[i]) >> 8);
    const int a = al + c * 21845 + ((tw * vr[i]) >> 8);
    const int r = r0 + ((rx[i] * 115) >> 5);
    px[i] = cx + ((r * cosA(a)) >> 14);
    py[i] = cy + ((r * sinA(a)) >> 14);
  }
}

void layChecker(int32_t* px, int32_t* py) {
  const int cx = 8192 + ((1280 * wq[18]) >> 14), cy = 16384 + ((2560 * wq[19]) >> 14);
  const int cw = 6912 + ((512 * wq[20]) >> 14), ch = 8960 + ((768 * wq[21]) >> 14);
  const int rot = (1669 * wq[22]) >> 14, sh = (31 * wq[23]) >> 14;
  const int cr = cosA(rot), sr = sinA(rot);
  for (int i = 0; i < NP; i++) {
    const int k = cls[i] * 4 + odd[i] * 2;
    const int cc = CELLS[k], row = CELLS[k + 1];
    int lx = (((2 * cc - 1) * cw) >> 1) + ((rx[i] * 47 * cw) >> 14);
    const int ly = (row - 1) * ch + ((ry[i] * 47 * ch) >> 14);
    lx += (sh * ly) >> 8;
    px[i] = cx + ((lx * cr - ly * sr) >> 14);
    py[i] = cy + ((lx * sr + ly * cr) >> 14);
  }
}

void placePoints(uint32_t us) {
  for (int k = 0; k < NW; k++) {
    wa1[k] += us * WK1[k];
    wa2[k] += us * WK2[k];
    wq[k] = (10158 * sinP(wa1[k]) + 6226 * sinP(wa2[k])) >> 14;
  }
  spA += us * 38u;
  int a = (dsq >> 10) - 1;
  if (a > 3) a = 3;
  const int f = dsq - ((a + 1) << 10);
  const int s = (((f * f) >> 10) * (3072 - 2 * f)) >> 10;
  switch (a) {
    case 0: layBlobs(x8, y8); break;
    case 1: layMoons(x8, y8); break;
    case 2: laySpiral(x8, y8); break;
    default: layChecker(x8, y8); break;
  }
  if (s > 0 && a < 3) {
    if (a == 0) layMoons(tx, ty);
    else if (a == 1) laySpiral(tx, ty);
    else layChecker(tx, ty);
    for (int i = 0; i < NP; i++) {
      x8[i] += ((tx[i] - x8[i]) * s) >> 10;
      y8[i] += ((ty[i] - y8[i]) * s) >> 10;
    }
  }
  for (int i = 0; i < NP; i++) {
    jp1[i] += us * jk1[i];
    jp2[i] += us * jk2[i];
    int x = x8[i] + ((614 * sinP(jp1[i])) >> 14), y = y8[i] + ((614 * sinP(jp2[i])) >> 14);
    if (x < 640) x = 1280 - x;
    else if (x > 15744) x = 31488 - x;
    if (y < 640) y = 1280 - y;
    else if (y > 32128) y = 64256 - y;
    x = clampI(x, 640, 15744);
    y = clampI(y, 640, 32128);
    x8[i] = x;
    y8[i] = y;
    xq[i] = x >> 6;
    yq[i] = y >> 6;
    x4[i] = x >> 4;
    y4[i] = y >> 4;
    lab[i] = rnk[i] < nf ? (uint8_t)((cls[i] + fo[i]) % 3) : cls[i];
  }
  for (int c = 0; c < 3; c++) hsvI(CHQ[c] + ((CDQ[c] * wq[30 + c]) >> 14), CSI[c], CVI[c], col + c * 3);
}

// ---------- one tree: CART on a bootstrap of the points ----------

int build(int base, int lo, int hi, int depthN, int x0, int x1, int y0, int y1) {
  const int id = nc++;
  const int o = base + id;
  int c0 = 0, c1 = 0, c2 = 0;
  for (int k = lo; k < hi; k++) {
    const int i = ord[k], w = wgt[i], c = lab[i];
    if (c == 0) c0 += w;
    else if (c == 1) c1 += w;
    else c2 += w;
  }
  const int n = c0 + c1 + c2;
  const uint32_t r = esp_random();
  {
    const int a0 = c0 * 4 + (int)(r & 3u), a1 = c1 * 4 + (int)((r >> 2) & 3u), a2 = c2 * 4 + (int)((r >> 4) & 3u);
    const int s0 = a0 * a0, s1 = a1 * a1, s2 = a2 * a2, st = s0 + s1 + s2;
    ts[o * 3] = (uint8_t)((s0 * 255) / st);
    ts[o * 3 + 1] = (uint8_t)((s1 * 255) / st);
    ts[o * 3 + 2] = (uint8_t)((s2 * 255) / st);
  }
  tf[o] = -1;
  if (c0 == n || c1 == n || c2 == n || depthN >= MAXD || n < 2 * MINLEAF || nc > NN - 3) return id;

  int bestNum = c0 * c0 + c1 * c1 + c2 * c2, bestDen = n, bf = -1, bLo = 0, bHi = 0;
  const int f0 = (int)(r >> 31);
  const bool both = (int)((r >> 16) & 255u) < 179;
  const int m = hi - lo;
  for (int pass = 0; pass < 2; pass++) {
    if (pass == 1 && !both && bf >= 0) break;
    const int f = pass == 0 ? f0 : 1 - f0;
    const int32_t* co = f == 0 ? xq : yq;
    const int rlo = (f == 0 ? x0 : y0) + 12, rhi = (f == 0 ? x1 : y1) - 12;
    if (rhi <= rlo) continue;
    for (int k = 0; k < m; k++) {
      const int i = ord[lo + k];
      keys[k] = (co[i] << 8) | i;
    }
    for (int k = 1; k < m; k++) {
      const int32_t key = keys[k];
      int q = k - 1;
      while (q >= 0 && keys[q] > key) {
        keys[q + 1] = keys[q];
        q--;
      }
      keys[q + 1] = key;
    }
    int l0 = 0, l1 = 0, l2 = 0, nl = 0;
    for (int k = 0; k < m - 1; k++) {
      const int i = keys[k] & 255, w = wgt[i], c = lab[i];
      if (c == 0) l0 += w;
      else if (c == 1) l1 += w;
      else l2 += w;
      nl += w;
      const int ca = co[i], cb = co[keys[k + 1] & 255];
      if (cb - ca < 2 || nl < MINLEAF || n - nl < MINLEAF) continue;
      const int tlo = ca > rlo ? ca : rlo, thi = cb < rhi ? cb : rhi;
      if (thi <= tlo) continue;
      const int nr = n - nl, r0 = c0 - l0, r1 = c1 - l1, r2 = c2 - l2;
      const int num = (l0 * l0 + l1 * l1 + l2 * l2) * nr + (r0 * r0 + r1 * r1 + r2 * r2) * nl, den = nl * nr;
      if ((int64_t)num * bestDen > (int64_t)bestNum * den) {
        bestNum = num;
        bestDen = den;
        bf = f;
        bLo = tlo;
        bHi = thi;
      }
    }
  }
  if (bf < 0) return id;

  const int thr = bLo + (((bHi - bLo) * (102 + (int)((esp_random() >> 24) % 52u))) >> 8);
  const int32_t* co = bf == 0 ? xq : yq;
  int i = lo, j = hi - 1;
  while (i <= j) {
    if (co[ord[i]] <= thr) {
      i++;
    } else {
      const int32_t tmp = ord[i];
      ord[i] = ord[j];
      ord[j] = tmp;
      j--;
    }
  }
  const int mid = i;
  if (mid == lo || mid == hi) return id;
  tf[o] = (int8_t)bf;
  tt[o] = (int16_t)thr;
  if (bf == 0) build(base, lo, mid, depthN + 1, x0, thr, y0, y1);
  else build(base, lo, mid, depthN + 1, x0, x1, y0, thr);
  trr[o] = (int16_t)nc;
  if (bf == 0) build(base, mid, hi, depthN + 1, thr, x1, y0, y1);
  else build(base, mid, hi, depthN + 1, x0, x1, thr, y1);
  return id;
}

void trainTree(int base) {
  for (int i = 0; i < NP; i++) wgt[i] = 0;
  for (int k = 0; k < NP / 2; k++) {
    const uint32_t r = esp_random();
    wgt[((r & 65535u) * (uint32_t)NP) >> 16]++;
    wgt[((r >> 16) * (uint32_t)NP) >> 16]++;
  }
  int m = 0;
  for (int i = 0; i < NP; i++)
    if (wgt[i] > 0) ord[m++] = i;
  nc = 0;
  build(base, 0, m, 0, 0, 256, 0, 512);
}

// ---------- the forest: votes added up from the leaves ----------

void raster(int base, int id, int depthN, int k, int x0, int x1, int y0, int y1, int bx0, int bx1, int by0, int by1) {
  if (x1 <= bx0 || x0 >= bx1 || y1 <= by0 || y0 >= by1) return;
  const int o = base + id, f = tf[o];
  if (f < 0 || depthN >= D) {
    const int xa = x0 > bx0 ? x0 : bx0, xb = x1 < bx1 ? x1 : bx1, ya = y0 > by0 ? y0 : by0, yb = y1 < by1 ? y1 : by1;
    const int s0 = ts[o * 3] * k, s1 = ts[o * 3 + 1] * k, s2 = ts[o * 3 + 2] * k;
    for (int y = ya; y < yb; y++) {
      for (int i = y * W + xa, e = y * W + xb; i < e; i++) {
        v0[i] += s0;
        v1[i] += s1;
        v2[i] += s2;
      }
    }
    return;
  }
  const int l = id + 1, r = trr[o], t = tt[o];
  if (f == 0) {
    const int e = clampI((t + 2) >> 2, x0, x1);
    raster(base, l, depthN + 1, k, x0, e, y0, y1, bx0, bx1, by0, by1);
    raster(base, r, depthN + 1, k, e, x1, y0, y1, bx0, bx1, by0, by1);
  } else {
    const int e = clampI((t + 2) >> 2, y0, y1);
    raster(base, l, depthN + 1, k, x0, x1, y0, e, bx0, bx1, by0, by1);
    raster(base, r, depthN + 1, k, x0, x1, e, y1, bx0, bx1, by0, by1);
  }
}

inline int slotBase(int s, int which) { return (2 * s + which) * NN; }

// move the wipe front of a slot from fp0 to fp1 (microseconds into the wipe): the LEDs it passes go from the old tree to the new
void wipe(int s, int fp0, int fp1) {
  const int w = wtT[s];
  if (w <= 0) return;
  const int d = dirT[s], n = d < 2 ? H : W;
  const int a = (fp0 * n) / FADE_US, b = fp1 >= FADE_US ? n : (fp1 * n) / FADE_US;
  if (b <= a) return;
  int bx0 = 0, bx1 = W, by0 = 0, by1 = H;
  if (d == 0) {
    by0 = a;
    by1 = b;
  } else if (d == 1) {
    by0 = H - b;
    by1 = H - a;
  } else if (d == 2) {
    bx0 = a;
    bx1 = b;
  } else {
    bx0 = W - b;
    bx1 = W - a;
  }
  const int nw = slotBase(s, curT[s]), od = slotBase(s, 1 - curT[s]);
  raster(od, 0, 0, -w, 0, W, 0, H, bx0, bx1, by0, by1);
  raster(nw, 0, 0, w, 0, W, 0, H, bx0, bx1, by0, by1);
}

void trainSlot(int s) {
  if (s < A) {
    if (fpT[s] < FADE_US) {
      wipe(s, fpT[s], FADE_US);
      fpT[s] = FADE_US;
    }
    const int nb = 1 - curT[s];
    trainTree(slotBase(s, nb));
    curT[s] = (uint8_t)nb;
    fpT[s] = 0;
    dirT[s] = (uint8_t)(esp_random() >> 30);
  } else {
    trainTree(slotBase(s, curT[s]));
  }
  ageT[s] = 0;
  staleT[s] = 0;
}

void rebuild() {
  for (int i = 0; i < N; i++) {
    v0[i] = 0;
    v1[i] = 0;
    v2[i] = 0;
  }
  int ws = 0;
  for (int s = 0; s < NT; s++) {
    if (s >= A) {
      wtT[s] = 0;
      continue;
    }
    const int w = clampI(Tq - s * 256, 0, 256);
    wtT[s] = w;
    ws += w;
    fpT[s] = FADE_US;
    if (w > 0) raster(slotBase(s, curT[s]), 0, 0, w, 0, W, 0, H, 0, W, 0, H);
  }
  wsum = ws > 0 ? ws : 256;
  gK = (int32_t)(1073741824 / (255 * wsum));
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &dataset, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &depth, 1.0f, 10.0f, 9.0f / 48.0f);
  PFParams::apply(input, 2, &trees, 1.0f, 40.0f, 39.0f / 48.0f);
  PFParams::apply(input, 3, &flips, 0.0f, 0.3f, 0.3f / 48.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  dsq = PFMath::ifloor(clampF(dataset, 1.0f, 4.0f) * 1024.0f + 0.5f);
  const int Dn = clampI(PFMath::ifloor(depth + 0.5f), 1, MAXD);
  const int Tn = PFMath::ifloor(clampF(trees, 1.0f, 40.0f) * 256.0f + 0.5f);
  nf = PFMath::ifloor(clampF(flips, 0.0f, 0.3f) * (float)NP + 0.5f);
  placePoints(us);
  const int An = (Tn + 255) >> 8;

  if (frames == 0) {
    // the forest has been learning a while when the panel opens: every tree is trained once, at a different age
    D = Dn;
    A = An;
    Tq = Tn;
    for (int s = 0; s < NT; s++) {
      trainTree(slotBase(s, 0));
      curT[s] = 0;
      ageT[s] = (int32_t)((esp_random() >> 8) % 3000000u);
      staleT[s] = 0;
      fpT[s] = FADE_US;
    }
    lastDsq = dsq;
    lastNf = nf;
    rebuild();
    frames++;
    return;
  }

  int d = dsq - lastDsq;
  if (d < 0) d = -d;
  if (d > 31 || nf != lastNf) {
    for (int s = 0; s < NT; s++) staleT[s] = 1;
    lastDsq = dsq;
    lastNf = nf;
  }
  bool need = false;
  if (Dn != D) {
    D = Dn;
    need = true;
  }
  if (Tn != Tq) {
    Tq = Tn;
    need = true;
  }
  A = An;
  if (need) rebuild();

  // tree life: a lone tree is renewed about every 3 s, a full forest renews one tree every 0.125 s
  const int tau = 3000000 + (2000000 * (A - 1)) / 39;
  const int old = (tau * 11) / 5;
  for (int s = 0; s < NT; s++) {
    if (ageT[s] < AGE_MAX) ageT[s] += (int32_t)us;
    if (s < A && ageT[s] > old) staleT[s] = 1;
  }
  int budget = 6;
  for (int s = 0; s < A && budget > 0; s++) {
    if (staleT[s]) {
      trainSlot(s);
      budget--;
    }
  }
  acc += (int32_t)us * A;
  int routine = 0;
  while (acc >= tau && routine < 2 && budget > 0) {
    int o = 0, oa = -1;
    for (int s = 0; s < A; s++)
      if (ageT[s] > oa) {
        oa = ageT[s];
        o = s;
      }
    trainSlot(o);
    acc -= tau;
    routine++;
    budget--;
  }
  if (acc > 3 * tau) acc = 3 * tau;
  for (int s = A; s < NT && budget > 2; s++) {
    if (staleT[s]) {
      trainSlot(s);
      budget--;
      break;
    }
  }

  // advance the wipes
  for (int s = 0; s < A; s++) {
    const int f0 = fpT[s];
    if (f0 >= FADE_US) continue;
    const int f1 = f0 + (int)us < FADE_US ? f0 + (int)us : FADE_US;
    wipe(s, f0, f1);
    fpT[s] = f1;
  }
  frames++;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!rgb) {
    PFCanvas::present();
    return;
  }
  const int K = gK;
  const int c0r = col[0], c0g = col[1], c0b = col[2], c1r = col[3], c1g = col[4], c1b = col[5], c2r = col[6], c2g = col[7], c2b = col[8];
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int a0 = (v0[i] * K) >> 20, a1 = (v1[i] * K) >> 20, a2 = (v2[i] * K) >> 20;
      int c = 0, s1 = a0, s2 = a1;
      if (a1 > a0) {
        c = 1;
        s1 = a1;
        s2 = a0;
      }
      if (a2 > s1) {
        c = 2;
        s2 = s1;
        s1 = a2;
      } else if (a2 > s2) {
        s2 = a2;
      }
      win[i] = (uint8_t)c;
      int q0 = (a0 * a0) >> 10, q1 = (a1 * a1) >> 10, q2 = (a2 * a2) >> 10;
      q0 = (q0 * q0) >> 10;
      q1 = (q1 * q1) >> 10;
      q2 = (q2 * q2) >> 10;
      int m0 = 0, m1 = 0, m2 = 0;
      if (s2 == 0) {
        if (c == 0) m0 = 256;
        else if (c == 1) m1 = 256;
        else m2 = 256;
      } else {
        const int inv = 1048576 / (q0 + q1 + q2);
        m0 = (q0 * inv) >> 12;
        m1 = (q1 * inv) >> 12;
        m2 = (q2 * inv) >> 12;
      }
      int e = (((s1 - s2) - 82) * 1741) >> 10;
      e = e < 0 ? 0 : e > 1024 ? 1024 : e;
      int V = VL[e >> 2];
      if (x > 0 && y > 0 && (c != win[i - 1] || c != win[i - W])) V = (V * SEAM) >> 8;
      const int j = i * 3;
      rgb[j] = (uint8_t)((((m0 * c0r + m1 * c1r + m2 * c2r) >> 8) * V) >> 8);
      rgb[j + 1] = (uint8_t)((((m0 * c0g + m1 * c1g + m2 * c2g) >> 8) * V) >> 8);
      rgb[j + 2] = (uint8_t)((((m0 * c0b + m1 * c1b + m2 * c2b) >> 8) * V) >> 8);
    }
  }

  // the points, last: a 3 LED disc in the class colour with a pale rim, the rims first
  for (int pass = 0; pass < 2; pass++) {
    for (int p = 0; p < NP; p++) {
      const int px = x4[p], py = y4[p], c = lab[p] * 3;
      const int cr = col[c], cg = col[c + 1], cb = col[c + 2];
      // only the LEDs a rim (2.8 LED out) or a body (1.95 LED out) can reach
      const int lo = pass == 0 ? 54 : 40, hi = pass == 0 ? 38 : 40;
      const int xa = (px - lo) >> 4 > 0 ? (px - lo) >> 4 : 0, xb = (px + hi) >> 4 < W - 1 ? (px + hi) >> 4 : W - 1;
      const int ya = (py - lo) >> 4 > 0 ? (py - lo) >> 4 : 0, yb = (py + hi) >> 4 < H - 1 ? (py + hi) >> 4 : H - 1;
      for (int y = ya; y <= yb; y++) {
        const int dy = y * 16 + 8 - py, dy2 = dy * dy;
        for (int x = xa; x <= xb; x++) {
          const int dx = x * 16 + 8 - px, d2 = dx * dx + dy2;
          const int j = (y * W + x) * 3;
          if (pass == 0) {
            if (d2 >= 2048) continue;
            const int g = RING[d2];
            if (g == 0) continue;
            rgb[j] = (uint8_t)(rgb[j] + (((250 - rgb[j]) * g) >> 8));
            rgb[j + 1] = (uint8_t)(rgb[j + 1] + (((244 - rgb[j + 1]) * g) >> 8));
            rgb[j + 2] = (uint8_t)(rgb[j + 2] + (((232 - rgb[j + 2]) * g) >> 8));
          } else {
            if (d2 >= 1024) continue;
            const int g = CORE[d2];
            if (g == 0) continue;
            rgb[j] = (uint8_t)(rgb[j] + (((cr - rgb[j]) * g) >> 8));
            rgb[j + 1] = (uint8_t)(rgb[j + 1] + (((cg - rgb[j + 1]) * g) >> 8));
            rgb[j + 2] = (uint8_t)(rgb[j + 2] + (((cb - rgb[j + 2]) * g) >> 8));
          }
        }
      }
    }
  }

  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int j = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, rgb[j], rgb[j + 1], rgb[j + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace RandomForest
