// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pinwheel Field
// Author:  patternflow-lab
// Lineage: original, pattern round 563; the eye's blending of a fast-turning wheel of colours into one colour (Maxwell's colour top), and the gusts and lulls of a surface wind seen as patches travelling with the mean wind
// Twin:    incoming/pattern-study/patterns/pinwheel-field.js (the JavaScript is the source of truth)
//
// The device's copy of Pinwheel Field, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The wind runs 30 ticks a second on at most
// 72 pinwheels, ten gusts and two cloud shadows, and on a 9 x 17 grid of
// nodes for the grass. A petal, and every blur a turning one can show, are
// four tables of 14 x 16 x 32 bytes for each of the four petal shapes, built
// once, the last two keeping how much
// of a smear came from the petal before and the petal after: a frame gives
// each LED inside a pinwheel one angle read, one radius read and four table
// reads, and mixes the three petals' colours.
// No libm call runs after setup(), nothing is allocated after it, and the
// tables and the frame come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PinwheelField {
const char* NAME = "Pinwheel Field";
const char* const KNOB_LABELS[4] = {"Gust", "Rows", "Bearing", "Petals"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 240;
constexpr int32_t HZ = 20;
constexpr int32_t NEARY = 108;
constexpr int32_t YFAR = 34;
constexpr int NB = 32;
constexpr int NRB = 16;
constexpr int NL = 14;
static const int32_t BW[NL] = {0, 1, 2, 3, 4, 6, 8, 11, 16, 22, 30, 40, 52, 64};
constexpr int NPW = 72;
constexpr int NG = 10;
constexpr int NCL = 2;
static const int32_t ROWS[5] = {3, 4, 5, 6, 8};
static const int32_t ROWR[40] = {256, 196, 150, 0, 0, 0, 0, 0, 256, 193, 146, 110, 0, 0, 0, 0, 256, 191, 143, 107, 80, 0, 0, 0, 256, 191, 143, 107, 80, 60, 0, 0, 256, 193, 146, 110, 83, 63, 48, 36};
constexpr int32_t RNEAR = 256;
constexpr int32_t SPACE = 680;
static const int32_t PET[4] = {2, 4, 6, 8};
static const int32_t NCOL[4] = {2, 2, 3, 4};
constexpr int GW = 9;
constexpr int GH = 17;
constexpr int NPAL = 7;
static const int32_t PR[NPAL] = {255, 255, 150, 20, 50, 235, 255};
static const int32_t PG[NPAL] = {64, 170, 225, 200, 100, 46, 238};
static const int32_t PB[NPAL] = {36, 20, 40, 170, 255, 165, 180};
constexpr int NT = NL * NRB * NB;
constexpr int NS = 4;

float gustK = 0.0f;
float rowsK = 2.0f;
float bearingK = 0.0f;
float petalsK = 0.06f;

static int32_t SIN[1024];
static int32_t AT[257];
static int32_t EXT[256];
static int16_t ANG[65 * 65];
static uint8_t SQB[256];
static uint8_t LVB[65];
static bool tabled = false;

static uint8_t* TC = nullptr;
static uint8_t* TS = nullptr;
static uint8_t* TP = nullptr;
static uint8_t* TN = nullptr;
static uint8_t* FB = nullptr;
static uint8_t* GND = nullptr;

static int32_t init = 0, dfar = 1000, rfar = 80, acc = 0, now = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, lrows = -1;
static int32_t n = 0, P = 4, nc = 2, si = 1;
static int32_t ER[10], EG[10], EB[10], CR[4], CG[4], CB[4];
static int32_t px[NPW], py[NPW], pr[NPW], pk[NPW], pd[NPW], pX[NPW], cs[NPW * 4];
static int32_t ph[NPW], om[NPW], fr[NPW], hz[NPW], stk[NPW];
static int32_t gon[NG], gd[NG], gX[NG], gvx[NG], gv[NG], ga[NG], gix[NG], gid[NG], gxw[NG], gdw[NG], gage[NG];
static int32_t cd[NCL], cX[NCL], cix[NCL], cid[NCL], cxw[NCL], cdw[NCL], cdk[NCL];
static int32_t nX[GW * GH], nD[GW * GH], nU[GW * GH], nL[GW * GH];
static int32_t ridge[W];
static int32_t UR[GW], LR[GW];
static int32_t gustT = 0, lullT = 0, lull = 0, squallT = 0, base = 0;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t ang(int32_t dx, int32_t dy) {
  const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ax >= ay ? AT[(ay * 256) / ax] : 1024 - AT[(ax * 256) / ay];
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}
static inline int32_t isqrt(int32_t v) {
  int32_t r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}
static inline uint32_t hsh(uint32_t a, uint32_t b) {
  uint32_t h = ((a ^ 0x2545f491u) * 0x9e3779b1u) ^ b;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int r = 0; r <= 256; r++) AT[r] = (512 * r + ((178 * r * (256 - r)) >> 8)) >> 8;
  for (int q = 0; q < 256; q++) {
    int64_t v = 16777216 - q * 16384 + 8 * q * q - (q * q * q) / 384;
    for (int k = 0; k < 5; k++) v = (v * v) / 16777216;
    EXT[q] = (int32_t)(v >> 16);
  }
  for (int dy = -32; dy <= 32; dy++)
    for (int dx = -32; dx <= 32; dx++) ANG[(dy + 32) * 65 + dx + 32] = (int16_t)ang(dx, dy);
  for (int q = 0; q < 256; q++) SQB[q] = (uint8_t)(isqrt(q * 256) >> 4);
  for (int m = 0; m <= 64; m++) {
    int l = 0;
    while (l < NL - 1 && BW[l + 1] <= m) l++;
    LVB[m] = (uint8_t)l;
  }
  tabled = true;
}

// the petal tables, built into the PFMem tables once they exist; the frame is borrowed as scratch for the unsmeared petal
static int32_t pc[3 * NB + 1], ps[3 * NB + 1];
static void petals(int si) {
  int16_t* c0 = (int16_t*)FB;
  int16_t* s0 = c0 + NRB * NB;
  for (int rb = 0; rb < NRB; rb++) {
    for (int b = 0; b < NB; b++) {
      int32_t cov = 0, shd = 0;
      for (int i = 0; i < 4; i++) {
        for (int j = 0; j < 4; j++) {
          const int32_t r = rb * 64 + i * 16 + 8;
          const int32_t u = b * 32 + j * 8 + 4;
          const int32_t v = 1024 - u;
          const int32_t pf = si == 0 ? (u * u) >> 10 : si == 3 ? 1024 - ((v * v) >> 10) : (u * (1434 - ((410 * u) >> 10))) >> 10;
          const int32_t e = 246 + ((778 * pf) >> 10);
          if (r < e || r < 150) {
            cov++;
            int32_t sh = u < 380 ? 120 + ((u * 60) >> 9) : u < 430 ? 250 : 214;
            if (e - r < 70 && r >= 150) sh += 34;
            if (r < 150) sh = 150;
            shd += sh > 255 ? 255 : sh;
          }
        }
      }
      c0[rb * NB + b] = (int16_t)((cov * 255 + 8) >> 4);
      s0[rb * NB + b] = (int16_t)((shd * 16 + 8) >> 8);
    }
  }
  pc[0] = 0; ps[0] = 0;
  for (int rb = 0; rb < NRB; rb++) {
    for (int i = 0; i < 3 * NB; i++) {
      pc[i + 1] = pc[i] + c0[rb * NB + (i & (NB - 1))];
      ps[i + 1] = ps[i] + s0[rb * NB + (i & (NB - 1))];
    }
    for (int l = 0; l < NL; l++) {
      const int32_t w = BW[l] + 1;
      for (int b = 0; b < NB; b++) {
        const int32_t lo = b - (BW[l] >> 1) + NB, hi = lo + w;
        const int t = si * NT + (l * NRB + rb) * NB + b;
        TC[t] = (uint8_t)((pc[hi] - pc[lo]) / w);
        TS[t] = (uint8_t)((ps[hi] - ps[lo]) / w);
        TP[t] = (uint8_t)(lo < NB ? (ps[hi < NB ? hi : NB] - ps[lo]) / w : 0);
        TN[t] = (uint8_t)(hi > 2 * NB ? (ps[hi] - ps[lo > 2 * NB ? lo : 2 * NB]) / w : 0);
      }
    }
  }
  for (int i = 0; i < 2 * NRB * NB; i++) c0[i] = 0;
}

static void grid() {
  const int32_t rf = rfar;
  for (int j = 0; j < GH; j++) {
    for (int i = 0; i < GW; i++) {
      const int k = j * GW + i;
      int32_t R = rf + ((j * 8 - YFAR) * (RNEAR - rf)) / (NEARY - YFAR);
      if (R < 12) R = 12;
      const int32_t d = 65536 / R;
      nD[k] = d;
      nX[k] = ((i * 8 - 32) * d) / 16;
    }
  }
}
static void ground() {
  for (int x = 0; x < W; x++) ridge[x] = HZ + ((sinq(x * 9 + 100) * 2) >> 14) + ((sinq(x * 23 + 400) * 1) >> 14);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int32_t dep = y - ridge[x];
      if (dep < 0) continue;
      const int i = (y * W + x) * 3;
      const int32_t f = dep >= 90 ? 256 : (dep * 2913) >> 10;
      const int32_t tex = (int32_t)(hsh((uint32_t)(y * W + x), 77) >> 28) - 7;
      GND[i] = (uint8_t)(56 - ((f * 40) >> 8) + tex);
      GND[i + 1] = (uint8_t)(50 - ((f * 20) >> 8) + tex);
      GND[i + 2] = (uint8_t)(38 - ((f * 26) >> 8) + (tex >> 1));
    }
  }
  uint8_t* fb = FB;
  const int32_t sx = 20, sy = HZ - 3;
  for (int x = 0; x < W; x++) {
    for (int y = 0; y < ridge[x]; y++) {
      const int i = (y * W + x) * 3;
      const int32_t f = (y * 256) / (HZ + 2);
      int32_t r = 40 + ((170 * f) >> 8), g = 26 + ((96 * f) >> 8), b = 66 + ((10 * f) >> 8);
      const int32_t dx = x - sx, dy = y - sy;
      const int32_t q = (dx * dx + 3 * dy * dy) >> 2;
      const int32_t gl = q < 255 ? EXT[q] : 0;
      r += (gl * 70) >> 8; g += (gl * 60) >> 8; b += (gl * 30) >> 8;
      fb[i] = (uint8_t)(r > 255 ? 255 : r); fb[i + 1] = (uint8_t)(g > 255 ? 255 : g); fb[i + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

static void plant() {
  const int32_t ri = k2 >> 8 > 4 ? 4 : k2 >> 8;
  const int32_t nr = ROWS[ri];
  const int32_t rf = ROWR[ri * 8 + nr - 1];
  const int32_t df = (RNEAR * 256) / rf;
  int32_t m = 0;
  for (int r = 0; r < nr && m < NPW; r++) {
    const int32_t R = ROWR[ri * 8 + r];
    const int32_t d = (RNEAR * 256) / R;
    const int32_t sp = (SPACE * R) / (RNEAR * 16);
    const int32_t off = rndi(sp > 0 ? sp : 1);
    const int32_t yr = YFAR + ((NEARY - YFAR) * (R - rf)) / (RNEAR - rf);
    for (int32_t x = -off - (R >> 4); x < W + (R >> 4) && m < NPW; x += sp) {
      const int32_t jx = rndi(sp >> 1) - (sp >> 2);
      const int32_t jy = rndi(((R >> 4) >> 2) + 1) - ((R >> 4) >> 3);
      px[m] = x + jx;
      py[m] = yr + jy;
      pr[m] = R;
      pk[m] = 16777216 / (R * R);
      pd[m] = d;
      pX[m] = ((px[m] - 32) * d) / 16;
      int32_t used = 0;
      for (int c = 0; c < 4; c++) {
        int32_t mm = rndi(NPAL - c), col = 0;
        for (;;) {
          if (!(used & (1 << col))) {
            if (mm == 0) break;
            mm--;
          }
          col++;
        }
        used |= 1 << col;
        cs[m * 4 + c] = col;
      }
      ph[m] = (int32_t)(rnd32() >> 16);
      om[m] = 0;
      fr[m] = 200 + rndi(112);
      hz[m] = ((d - 256) * 140) / (df - 256);
      stk[m] = (R * 30) >> 8;
      const int32_t edge = ((R >> 4) * 2) / 5;
      if (px[m] >= -edge && px[m] <= W - 1 + edge) m++;
    }
  }
  n = m;
  dfar = df;
  rfar = rf;
  grid();
}

static void gust(int squall) {
  int g = 0;
  while (g < NG && gon[g]) g++;
  if (g == NG) return;
  gon[g] = 1;
  gd[g] = dfar + 300 + rndi(500);
  const int32_t wide = squall ? 2400 + rndi(800) : 320 + rndi(360) + (((k1 > 0 ? k1 : 0) * 500) >> 8);
  gX[g] = rndi(2400) - 1200;
  gvx[g] = rndi(9) - 4;
  gv[g] = 10 + rndi(8) + (k1 > 0 ? (k1 * 8) >> 8 : 0);
  ga[g] = (squall ? 900 : 420 + rndi(380)) + ((k1 * 160) >> 8);
  gix[g] = (1 << 25) / (wide * wide);
  gxw[g] = wide * 3;
  const int32_t deep = squall ? 220 : 160 + rndi(200);
  gid[g] = (1 << 25) / (deep * deep);
  gdw[g] = deep * 3;
  gage[g] = 0;
}

static void cloud(int c, int far) {
  cd[c] = far ? dfar + 900 + rndi(800) : 200 + rndi(dfar + 800);
  cX[c] = rndi(1600) - 800;
  const int32_t wide = 500 + rndi(500);
  const int32_t deep = 500 + rndi(500);
  cix[c] = (1 << 25) / (wide * wide);
  cid[c] = (1 << 25) / (deep * deep);
  cxw[c] = wide * 3;
  cdw[c] = deep * 3;
  cdk[c] = 50 + rndi(50);
}

static inline int32_t patch(int32_t dx, int32_t dd, int32_t ix, int32_t id, int32_t xw, int32_t dw) {
  const int32_t ax = dx < 0 ? -dx : dx, ad = dd < 0 ? -dd : dd;
  if (ax >= xw || ad >= dw) return 0;
  const int32_t q = ((((ax * ax) >> 6) * ix) >> 14) + ((((ad * ad) >> 6) * id) >> 14);
  return q >= 255 ? 0 : EXT[q];
}

static void tick() {
  now++;
  const int32_t sw = (sinq(((now % 2797) * 1024) / 2797) * 20 + sinq(((now % 1291) * 1024) / 1291) * 12) >> 14;
  base = (k1 < 0 ? 90 + ((-k1 * 210) >> 8) : 90 - ((k1 * 50) >> 8)) + sw;
  if (lull > 0) { lull--; base = (base * 90) >> 8; }
  if (--gustT <= 0) {
    if (lull == 0) gust(0);
    const int32_t mean = k1 < 0 ? 90 + ((-k1 * 200) >> 8) : 90 - ((k1 * 30) >> 8);
    gustT = (mean >> 1) + rndi(mean);
  }
  if (--lullT <= 0) {
    lull = 240 + rndi(360);
    lullT = 1800 + rndi(2700);
  }
  if (--squallT <= 0) {
    gust(1);
    squallT = (k1 > 0 ? 1500 - ((k1 * 900) >> 8) : 2400) + rndi(2400);
  }
  for (int g = 0; g < NG; g++) {
    if (!gon[g]) continue;
    gage[g]++;
    gd[g] -= gv[g] + (gd[g] < 800 ? 2 : 0);
    gX[g] += gvx[g];
    if (gd[g] < -200) gon[g] = 0;
  }
  for (int c = 0; c < NCL; c++) {
    cd[c] -= 3;
    if (cd[c] < -900) cloud(c, 1);
  }
  for (int k = 0; k < GW * GH; k++) {
    int32_t u = 0;
    for (int g = 0; g < NG; g++) {
      if (!gon[g]) continue;
      const int32_t e = patch(nX[k] - gX[g], nD[k] - gd[g], gix[g], gid[g], gxw[g], gdw[g]);
      if (e) u += (ga[g] * e) >> 8;
    }
    const int32_t rp = (base * (sinq((nD[k] * 2 + (now & 1023) * 9) & 1023) + sinq((nX[k] + nD[k] + (now & 1023) * 5) & 1023))) >> 13;
    nU[k] = u + (rp > 0 ? rp : 0);
    int32_t lt = 256;
    for (int c = 0; c < NCL; c++) {
      const int32_t e = patch(nX[k] - cX[c], nD[k] - cd[c], cix[c], cid[c], cxw[c], cdw[c]);
      if (e) lt -= (cdk[c] * e) >> 8;
    }
    nL[k] = lt < 150 ? 150 : lt;
  }
  const int32_t thr = 150 - ((k3 * 130) >> 8);
  const int32_t gain = 22 + ((k3 * 10) >> 8);
  const int32_t grip = 40 + ((k3 * 20) >> 8);
  const int32_t keep = k3 < 0 ? 238 + ((k3 * 38) >> 8) : 238 + ((k3 * 16) >> 8);
  const int32_t drag = k3 < 0 ? 60 - ((k3 * 190) >> 8) : 60 - ((k3 * 56) >> 8);
  for (int p = 0; p < n; p++) {
    int32_t u = base;
    for (int g = 0; g < NG; g++) {
      if (!gon[g]) continue;
      const int32_t e = patch(pX[p] - gX[g], pd[p] - gd[g], gix[g], gid[g], gxw[g], gdw[g]);
      if (e) u += (ga[g] * e) >> 8;
    }
    const int32_t t = ((u - thr) * fr[p]) >> 8;
    const int32_t target = t > 0 ? t * gain : 0;
    int32_t o = om[p];
    if (target > o) o += ((target - o) * grip) >> 8;
    else {
      o = (o * keep) >> 8;
      o = o > drag ? o - drag : 0;
      if (o < target) o = target;
    }
    om[p] = o;
    ph[p] = (ph[p] + o) & 65535;
  }
}

static bool ready() { return TC && TS && TP && TN && FB && GND; }

static void reset() {
  for (int p = 0; p < NPW; p++) {
    px[p] = 0; py[p] = 0; pr[p] = 0; pk[p] = 0; pd[p] = 0; pX[p] = 0;
    cs[p * 4] = 0; cs[p * 4 + 1] = 0; cs[p * 4 + 2] = 0; cs[p * 4 + 3] = 0;
    ph[p] = 0; om[p] = 0; fr[p] = 0; hz[p] = 0; stk[p] = 0;
  }
  for (int g = 0; g < NG; g++) { gon[g] = 0; gd[g] = 0; gX[g] = 0; gvx[g] = 0; gv[g] = 0; ga[g] = 0; gix[g] = 0; gid[g] = 0; gxw[g] = 0; gdw[g] = 0; gage[g] = 0; }
  for (int c = 0; c < NCL; c++) { cd[c] = 0; cX[c] = 0; cix[c] = 0; cid[c] = 0; cxw[c] = 0; cdw[c] = 0; cdk[c] = 0; }
  for (int k = 0; k < GW * GH; k++) { nX[k] = 0; nD[k] = 0; nU[k] = 0; nL[k] = 0; }
  init = 0; dfar = 1000; rfar = 80; acc = 0; now = 0; lrows = -1; n = 0; P = 4; nc = 2; si = 1;
  gustT = 0; lullT = 0; lull = 0; squallT = 0; base = 0;
}

void setup() {
  if (!TC) TC = (uint8_t*)PFMem::alloc(NS * NT);
  if (!TS) TS = (uint8_t*)PFMem::alloc(NS * NT);
  if (!TP) TP = (uint8_t*)PFMem::alloc(NS * NT);
  if (!TN) TN = (uint8_t*)PFMem::alloc(NS * NT);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!GND) GND = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!ready()) return;
  if (!tabled) {
    tables();
    for (int si = 0; si < NS; si++) petals(si);
  }
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gustK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rowsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bearingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &petalsK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(gustK, -256, 256);
  k2 = knob256(rowsK, 0, 1024);
  k3 = knob256(bearingK, -256, 256);
  k4 = knob256(petalsK, -256, 256);
  const int pi = k4 < -154 ? 0 : k4 < 102 ? 1 : k4 < 205 ? 2 : 3;
  P = PET[pi];
  nc = NCOL[pi];
  si = pi;
  if (!init) {
    init = 1;
    ground();
    lrows = k2 >> 8;
    plant();
    for (int c = 0; c < NCL; c++) cloud(c, 0);
    gustT = 10;
    lullT = 2400 + rndi(1800);
    squallT = 1200 + rndi(1800);
    for (int t = 0; t < WARM; t++) tick();
    gust(0);
    for (int g = NG - 1; g >= 0; g--) {
      if (gon[g] && gage[g] == 0) {
        gd[g] = 1420; gv[g] = 12; gX[g] = 0; ga[g] = 720; gix[g] = (1 << 25) / (700 * 700); gxw[g] = 2100;
        break;
      }
    }
    for (int t = 0; t < 20; t++) tick();
  }
  if (k2 >> 8 != lrows) {
    lrows = k2 >> 8;
    plant();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  uint8_t* fb = FB;
  for (int y = HZ - 3; y < H; y++) {
    const int gy = y >> 3, fy = y & 7;
    for (int j = 0; j < GW; j++) {
      const int k = gy * GW + j;
      UR[j] = nU[k] + (((nU[k + GW] - nU[k]) * fy) >> 3);
      LR[j] = nL[k] + (((nL[k + GW] - nL[k]) * fy) >> 3);
    }
    for (int x = 0; x < W; x++) {
      const int32_t ry = ridge[x];
      if (y < ry) continue;
      const int i = (y * W + x) * 3;
      const int gx = x >> 3, fx = x & 7;
      const int32_t u = UR[gx] + (((UR[gx + 1] - UR[gx]) * fx) >> 3), lt = LR[gx] + (((LR[gx + 1] - LR[gx]) * fx) >> 3);
      const int32_t sheen = u > 600 ? 60 : (u * 205) >> 11;
      fb[i] = (uint8_t)(((GND[i] + sheen) * lt) >> 8);
      fb[i + 1] = (uint8_t)(((GND[i + 1] + ((sheen * 7) >> 3)) * lt) >> 8);
      fb[i + 2] = (uint8_t)(((GND[i + 2] + ((sheen * 3) >> 3)) * lt) >> 8);
    }
  }
  for (int p = n - 1; p >= 0; p--) {
    const int32_t cx = px[p], cy = py[p], R = pr[p] >> 4;
    const int gx = cx < 0 ? 0 : cx > 63 ? 7 : cx >> 3, gy = cy >> 3;
    const int32_t lt = nL[gy * GW + gx];
    const int32_t h = hz[p];
    const int32_t blur = (om[p] * P) >> 11;
    const int32_t cyc = nc * NB;
    const int32_t mf = nc == 2 || blur <= 2 * NB ? 0 : blur >= cyc ? 256 : ((blur - 2 * NB) * 256) / (cyc - 2 * NB);
    int32_t mr = 0, mg = 0, mb = 0;
    for (int c = 0; c < nc; c++) {
      const int32_t col = cs[p * 4 + c];
      const int32_t r = (((PR[col] * (256 - h) + 150 * h) >> 8) * lt) >> 8;
      const int32_t g = (((PG[col] * (256 - h) + 110 * h) >> 8) * lt) >> 8;
      const int32_t b = (((PB[col] * (256 - h) + 90 * h) >> 8) * lt) >> 8;
      CR[c] = r; CG[c] = g; CB[c] = b;
      mr += r; mg += g; mb += b;
    }
    mr /= nc; mg /= nc; mb /= nc;
    for (int j = 0; j <= P + 1; j++) {
      const int c = (j + P - 1) % nc;
      ER[j] = (CR[c] * (256 - mf) + mr * mf) >> 8;
      EG[j] = (CG[c] * (256 - mf) + mg * mf) >> 8;
      EB[j] = (CB[c] * (256 - mf) + mb * mf) >> 8;
    }
    const int32_t sl = stk[p];
    const int32_t sw = R >= 12 ? 2 : 1;
    for (int32_t y = cy + 1; y <= cy + sl && y < H; y++) {
      for (int32_t w = 0; w < sw; w++) {
        const int32_t x = cx + w;
        if (x < 0 || x >= W) continue;
        const int i = (y * W + x) * 3;
        fb[i] = (uint8_t)((130 * lt) >> 8); fb[i + 1] = (uint8_t)((100 * lt) >> 8); fb[i + 2] = (uint8_t)((64 * lt) >> 8);
      }
    }
    const int bs = si * NT + LVB[blur > 64 ? 64 : blur] * NRB * NB;
    const int32_t phs = ph[p] >> 4;
    const int32_t kq = pk[p];
    const int32_t lim = 65536 / kq;
    const int32_t y0 = cy - R - 1 < 0 ? 0 : cy - R - 1, y1 = cy + R + 1 > H - 1 ? H - 1 : cy + R + 1;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = y - cy;
      const int32_t m = lim - dy * dy;
      if (m < 0) continue;
      const int32_t hw = isqrt(m) + 1;
      const int32_t x0 = cx - hw < 0 ? 0 : cx - hw, x1 = cx + hw > W - 1 ? W - 1 : cx + hw;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t dx = x - cx;
        const int32_t q = ((dx * dx + dy * dy) * kq) >> 8;
        if (q >= 256) continue;
        const int32_t a = ANG[(dy + 32) * 65 + dx + 32];
        const int32_t v = ((a - phs) & 4095) * P;
        const int t = bs + SQB[q] * NB + ((v >> 7) & 31);
        const int32_t c = TC[t];
        if (c == 0) continue;
        const int32_t j = v >> 12, tp = TP[t], tn = TN[t], tc = TS[t] - tp - tn, ic = 256 - c;
        const int i = (y * W + x) * 3;
        const int32_t r = (ER[j] * tp + ER[j + 1] * tc + ER[j + 2] * tn + fb[i] * ic) >> 8;
        const int32_t g = (EG[j] * tp + EG[j + 1] * tc + EG[j + 2] * tn + fb[i + 1] * ic) >> 8;
        const int32_t b = (EB[j] * tp + EB[j + 1] * tc + EB[j + 2] * tn + fb[i + 2] * ic) >> 8;
        fb[i] = (uint8_t)(r > 255 ? 255 : r); fb[i + 1] = (uint8_t)(g > 255 ? 255 : g); fb[i + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
    if (R >= 5 && cx >= 0 && cx < W) {
      const int i = (cy * W + cx) * 3;
      fb[i] = 230; fb[i + 1] = 222; fb[i + 2] = 200;
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
    }
  }
  PFCanvas::present();
}

}  // namespace PinwheelField
