// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Far Bank
// Author:  patternflow-lab
// Lineage: reflection in a rippled surface seen at a low angle (the glitter path, Charles Cox and Walter Munk, 1954); the skyline, the water and the drawing original, pattern round 353
// Twin:    incoming/pattern-study/patterns/far-bank.js (the JavaScript is the source of truth)
//
// The device's copy of Far Bank, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The sky is one colour a row and the bank a height a column, so the 56
// rows above the water are a table read and one add of the lights. The lights
// (windows, lamps, stars, the moon, up to 160 more from the vessels) go into
// a 10 KB buffer; the water below is 72 rows, each the row of lights it mirrors
// run through a one-pole decay that drags it down the panel, held in a 27 KB
// buffer of 16-bit light. Then each water LED reads three sines for the glint
// gate and two for the sideways shake, a two tap blend of the smear and the
// tone table, and the rows a wake crosses add one more read. No libm call runs
// after setup(), nothing is allocated after it, and the two buffers come from
// PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FarBank {
const char* NAME = "Far Bank";
const char* const KNOB_LABELS[4] = {"Chop", "Skyline", "Traffic", "Moon"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int Y0 = 56;
constexpr int NWR = H - Y0;
constexpr int NB = 20;
constexpr int NBT = 6;
constexpr int NJ = 160;
constexpr int MX = 40;  // the moon's column
constexpr int NWD = (W + 31) >> 5;

// knobs, opening where the Lab opens them
float chop = 0.0f;
float skyline = 2.0f;
float traffic = 0.0f;
float moon = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imin(int a, int b) { return a < b ? a : b; }

// ---------------------------------------------------------------- tables
int16_t SIN[4096];  // Q14, 4096 steps a turn
int32_t ZP[5][NWR + 1];
static const int ZL0[5] = {40, 56, 72, 48, 64};
static const int ZLS[5] = {3, 4, 2, 5, 3};
int32_t XA[W + 1], XB[W + 1], XC[W + 1], XQ[W + 1], XR[W + 1];
uint16_t BWT[256];
uint8_t TONE[4096];
uint8_t MOONT[160];
int32_t GLP[Y0];
int32_t MWP[Y0];

static const int PALIDX[16] = {0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 0, 5, 5, 6};
int16_t BX[NB];
uint8_t BWD[NB], BHT[NB], BTH[NB], BPAL[NB];
int NBUILT = 0;
int BEA[3] = {0, 0, 0};
static const uint8_t WPAL[8][3] = {
    {255, 214, 140}, {255, 196, 96}, {255, 220, 170}, {255, 180, 80},
    {255, 224, 190}, {170, 205, 255}, {120, 230, 200}, {255, 130, 170}};
int QX[24];
int NQ = 0;

// ---------------------------------------------------------------- state
bool inited = false;
int cq = 128, sq = 128, tq = 128, mq = 136;
uint32_t tA = 0x1c000000u, tB = 0x77000000u, tC = 0xb2000000u, tD = 0x3a000000u, tE = 0xe1000000u, tS = 0x5a000000u;
uint32_t cb1 = 0x10000000u, cb2 = 0x7c000000u, cb3 = 0xd0000000u;
int ts = 0, tu = 0, winKey = -1;
uint8_t* Lb = nullptr;   // the lights of the bank, from PFMem
uint16_t* Sb = nullptr;  // those lights as the water takes them, from PFMem
uint8_t top[W];
int32_t skr[Y0], skg[Y0], skb[Y0];
uint8_t wxs[1024], wys[1024], wcs[1024 * 3];
int nw = 0;
int32_t pa[NWR], pb[NWR], pc[NWR], pq[NWR], pr[NWR];
int32_t fd[NWR], ad[NWR], ar[NWR], gf[NWR];
uint8_t hgt[NB];
uint32_t rs = 0x2545f491u;
int wait = 3000000;
int32_t bx[NBT], bv[NBT], by[NBT], bd[NBT], bl[NBT], bt[NBT];
uint8_t ba[NBT];
uint8_t wk[W];
int32_t dk[64];
int nd = 0;
int32_t jm[NJ], jx[NJ], jy[NJ];
uint8_t lrow[Y0];   // 1 where a row of the lights holds anything
uint32_t lbits[Y0][NWD];  // and which columns of it
uint8_t act[NWR];   // 1 where a row of the smear holds anything
int8_t jcnt[NWR];   // vessel lights that land in a row of the smear
uint16_t zrow[W * 3 + 3];
uint8_t jc[NJ * 3];
int nj = 0;

static int hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

static int isq(int n) {
  int r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int k = 0; k < 5; k++) {
    ZP[k][0] = 0;
    for (int d = 0; d < NWR; d++) ZP[k][d + 1] = ZP[k][d] + 65536 / (ZL0[k] + d * ZLS[k]);
  }
  for (int x = 0; x <= W; x++) {
    XA[x] = x * 110;
    XB[x] = x * -170;
    XC[x] = x * 60;
    XQ[x] = x * 400;
    XR[x] = x * -260;
  }
  for (int a = 0; a < 256; a++) {
    const int n = (256 - a) * 4;
    const int r2 = isq(n * 4);
    BWT[a] = (uint16_t)imin(256, 8 * ((r2 + 1) >> 1) + 4);
  }
  {
    int e = 65536;
    for (int i = 0; i < 4096; i++) {
      TONE[i] = (uint8_t)((255 * (65536 - e)) >> 16);
      e -= (e * 22) >> 12;
    }
  }
  for (int r2 = 0; r2 < 160; r2++) {
    if (r2 <= 14) {
      MOONT[r2] = 255;
    } else if (r2 <= 26) {
      MOONT[r2] = (uint8_t)(255 - (r2 - 14) * 17);
    } else {
      const int t = r2 - 20;
      MOONT[r2] = (uint8_t)(12000 / (80 + t * t));
    }
  }
  for (int y = 0; y < Y0; y++) {
    const int dist = Y0 - 1 - y;
    const int g = clampi(256 - dist * 8, 0, 256);
    GLP[y] = (g * g) >> 8;
    MWP[y] = 120 + ((y * 136) / Y0);
  }
  {
    int x = 0;
    NBUILT = 0;
    for (int i = 0; i < NB && x < W; i++) {
      const int w = 3 + (hsh(i, 1) % 4);
      BX[i] = (int16_t)x;
      BWD[i] = (uint8_t)imin(w, W - x);
      const int r = hsh(i, 3);
      BHT[i] = (uint8_t)(10 + ((r * 20) >> 8) + ((hsh(i, 8) * hsh(i, 8)) >> 12));
      BTH[i] = (uint8_t)((hsh(i, 4) * 120) >> 8);
      BPAL[i] = (uint8_t)PALIDX[hsh(i, 5) & 15];
      x += BWD[i] + (hsh(i, 2) % 3 == 0 ? 1 : 0);
      NBUILT = i + 1;
    }
  }
  for (int q = 0; q < 3; q++) {
    int best = -1, bh = -1;
    for (int i = 0; i < NBUILT; i++) {
      bool skip = false;
      for (int u = 0; u < q; u++)
        if (BEA[u] == i) skip = true;
      if (!skip && BHT[i] > bh) {
        bh = BHT[i];
        best = i;
      }
    }
    BEA[q] = best;
  }
  NQ = 0;
  for (int x = 2, k = 0; x < W - 1; k++) {
    QX[NQ++] = x;
    x += 4 + (hsh(k, 41) % 3);
  }
  if (!Lb) Lb = (uint8_t*)PFMem::alloc(W * Y0 * 3);
  if (!Sb) Sb = (uint16_t*)PFMem::alloc(W * NWR * 3 * 2);
}

static uint32_t lcg() {
  rs = rs * 1664525u + 1013904223u;
  return rs >> 8;
}

static void spawn(int k, bool mid) {
  const uint32_t r = lcg();
  int nf = 0;  // two ferries at most on the river at a time
  for (int j = 0; j < NBT; j++)
    if (ba[j] && bt[j]) nf++;
  const bool ferry = nf < 2 && tq > 100 && (int)(lcg() & 255u) < (tq - 100) * 2;
  const int dir = (r & 1u) ? 1 : -1;
  const int yb = ferry ? Y0 + 34 + (int)(lcg() % 26u) : Y0 + 8 + (int)(lcg() % 44u);
  const int len = ferry ? 18 + ((yb - Y0) >> 3) : 5 + ((yb - Y0) >> 3);
  bt[k] = ferry ? 1 : 0;
  by[k] = yb;
  bl[k] = len;
  bd[k] = dir;
  bv[k] = ferry ? 640 + (int)(lcg() & 255u) : 960 + (int)(lcg() & 511u);
  bx[k] = mid ? (12 + (int)(lcg() % 40u)) * 256 : (dir > 0 ? -len * 256 : (W + len) * 256);
  ba[k] = 1;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &chop, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &skyline, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &traffic, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &moon, -1.0f, 1.0f, 2.0f / 48.0f);

  cq = PFMath::ifloor((chop + 1.0f) * 128.0f + 0.5f);
  sq = PFMath::ifloor(skyline * 64.0f + 0.5f);
  tq = PFMath::ifloor((traffic + 1.0f) * 128.0f + 0.5f);
  mq = PFMath::ifloor((moon + 1.0f) * 128.0f + 0.5f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  const uint32_t uq = (us * (uint32_t)(190 + ((cq * 110) >> 8))) / 256u;
  tA += uq * 988u;
  tB += uq * 731u;
  tC += uq * 1330u;
  tD += uq * 559u;
  tE += uq * 817u;
  tS += us * 3000u;
  cb1 += us * 6008u;
  cb2 += us * 4249u;
  cb3 += us * 3149u;
  tu += (int)us;
  while (tu >= 1000000) {
    tu -= 1000000;
    ts++;
  }
  if (!inited) {
    const int n = tq < 20 ? 0 : 1 + ((tq * 3) >> 8);
    for (int k = 0; k < n; k++) spawn(k, true);
  }
  for (int k = 0; k < NBT; k++) {
    if (!ba[k]) continue;
    bx[k] += (bd[k] * bv[k] * (int)us) / 1000000;
    if (bx[k] < -(bl[k] + 4) * 256 || bx[k] > (W + bl[k] + 4) * 256) ba[k] = 0;
  }
  wait -= (int)us;
  if (wait <= 0) {
    wait = 12000000 - tq * 40000 + (int)(lcg() % 4000000u);
    int n = 0, slot = -1;
    for (int k = 0; k < NBT; k++) {
      if (ba[k]) n++;
      else if (slot < 0) slot = k;
    }
    if (slot >= 0 && tq >= 20 && n < 1 + ((tq * 5) >> 8)) spawn(slot, false);
  }
  inited = true;
}

// ---------------------------------------------------------------- draw
static void windows() {
  const int sk = sq;
  int n = 0;
  const int dens = 90 + ((sk * 150) >> 8);
  for (int i = 0; i < NBUILT; i++) {
    const int f = clampi((sk - BTH[i]) * 2, 0, 256);
    const int h = 2 + ((BHT[i] * f) >> 8);
    hgt[i] = (uint8_t)h;
    const uint8_t* p = WPAL[BPAL[i]];
    for (int k = 1; k <= BWD[i] - 2; k += 2) {
      for (int r = 1; r < h - 1; r += 2) {
        const int id = i * 128 + k * 16 + (r >> 1);
        const int per = 30 + (id % 7) * 11;
        const int e = (ts + (id % 29)) / per;
        const bool on = hsh(id, 7 + (e & 63)) < dens;
        if (!on) continue;
        const int br = 150 + ((hsh(id, 9) * 105) >> 8);
        wxs[n] = (uint8_t)(BX[i] + k);
        wys[n] = (uint8_t)(Y0 - 1 - r);
        wcs[n * 3] = (uint8_t)((p[0] * br) >> 8);
        wcs[n * 3 + 1] = (uint8_t)((p[1] * br) >> 8);
        wcs[n * 3 + 2] = (uint8_t)((p[2] * br) >> 8);
        n++;
      }
    }
  }
  nw = n;
}

static void put(uint8_t* U, int x, int y, int r, int g, int b) {
  if (x < 0 || x >= W || y < 0 || y >= Y0) return;
  lrow[y] = 1;
  lbits[y][x >> 5] |= 1u << (x & 31);
  const int p = (y * W + x) * 3;
  U[p] = (uint8_t)imin(255, U[p] + r);
  U[p + 1] = (uint8_t)imin(255, U[p + 1] + g);
  U[p + 2] = (uint8_t)imin(255, U[p + 2] + b);
}

static void lit(int x, int y, int r, int g, int b, int yb) {
  if (nj >= NJ) return;
  const int j = nj++;
  jx[j] = x;
  jy[j] = y;
  jc[j * 3] = (uint8_t)r;
  jc[j * 3 + 1] = (uint8_t)g;
  jc[j * 3 + 2] = (uint8_t)b;
  jm[j] = 2 * yb - y - Y0;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  uint8_t* L = Lb;
  uint16_t* S = Sb;
  const int key = ts * 512 + (sq >> 1);
  if (key != winKey) {
    windows();
    winKey = key;
  }

  // ---- the sky, one colour a row, and the dark bank in front of it
  const int glow = 70 + ((sq * 150) >> 8);
  const int wash = (mq * mq) >> 9;
  for (int y = 0; y < Y0; y++) {
    const int gp = (GLP[y] * glow) >> 8, mw = (MWP[y] * wash) >> 8;
    skr[y] = ((gp * 120) >> 8) + ((mw * 9) >> 8) + 1;
    skg[y] = ((gp * 54) >> 8) + ((mw * 20) >> 8) + 2;
    skb[y] = ((gp * 34) >> 8) + ((mw * 50) >> 8) + 6;
  }
  for (int x = 0; x < W; x++) top[x] = Y0;
  for (int i = 0; i < NBUILT; i++) {
    const int t = Y0 - hgt[i];
    for (int x = BX[i]; x < BX[i] + BWD[i]; x++)
      if (t < top[x]) top[x] = (uint8_t)t;
  }

  // ---- the moon: where it stands, its colour, and how much of a glitter path it lays on the water
  const int mrise = (mq * (512 - mq)) >> 9;  // it climbs fast at first, then slows toward the top of the sky
  const int mmy = Y0 + 8 - ((mrise * (Y0 - 4)) >> 7);
  const int pcol[3] = {255 - ((mq * 20) >> 8), 190 + ((mq * 50) >> 8), 120 + ((mq * 135) >> 8)};
  const int pdr = Y0 - 1 - mmy;  // the row of water its mirror image falls on
  const int pam = clampi((mq - 24) * 4, 0, 256);

  // ---- the lights
  for (int q = 0; q < W * Y0 * 3; q++) L[q] = 0;
  for (int y = 0; y < Y0; y++) {
    lrow[y] = 0;
    for (int w = 0; w < NWD; w++) lbits[y][w] = 0;
  }
  const int starVis = clampi(256 - ((wash * 3) >> 1) - ((glow * 110) >> 8), 0, 256);
  if (starVis > 8) {
    const int ph = (int)(tS >> 20);
    for (int k = 0; k < 30; k++) {
      const int sx = (hsh(k, 31) * W) >> 8, sy = (hsh(k, 32) * 36) >> 8;
      const int tw = 200 + ((SIN[(ph * (1 + (k % 3)) + k * 371) & 4095] * 55) >> 14);
      const int br = ((((70 + (hsh(k, 33) >> 1)) * tw) >> 8) * starVis) >> 8;
      put(L, sx, sy, br, br, br + (br >> 2));
    }
  }
  {
    const int my = mmy, mx = MX;
    const int cr = pcol[0], cg = pcol[1], cb = pcol[2];
    for (int y = my - 11; y <= my + 11; y++) {
      if (y < 0 || y >= Y0) continue;
      for (int x = mx - 11; x <= mx + 11; x++) {
        if (x < 0 || x >= W || y >= top[x]) continue;
        const int r2 = (x - mx) * (x - mx) + (y - my) * (y - my);
        if (r2 >= 160) continue;
        const int t = MOONT[r2];
        if (t == 0) continue;
        put(L, x, y, (cr * t) >> 8, (cg * t) >> 8, (cb * t) >> 8);
      }
    }
  }
  for (int n = 0; n < nw; n++) {
    lrow[wys[n]] = 1;
    lbits[wys[n]][wxs[n] >> 5] |= 1u << (wxs[n] & 31);
    const int p = (wys[n] * W + wxs[n]) * 3;
    L[p] = wcs[n * 3];
    L[p + 1] = wcs[n * 3 + 1];
    L[p + 2] = wcs[n * 3 + 2];
  }
  for (int k = 0; k < NQ; k++) {
    const int x = QX[k];
    put(L, x, Y0 - 1, 255, 140, 50);
    put(L, x - 1, Y0 - 1, 70, 36, 14);
    put(L, x + 1, Y0 - 1, 70, 36, 14);
    put(L, x, Y0 - 2, 60, 30, 10);
  }
  const int cbs[3] = {(int)(cb1 >> 24), (int)(cb2 >> 24), (int)(cb3 >> 24)};
  for (int q = 0; q < 3; q++) {
    const int i = BEA[q];
    if (hgt[i] < 20 || cbs[q] >= 40) continue;
    put(L, BX[i] + (BWD[i] >> 1), Y0 - hgt[i] - 1, 255, 30, 16);
    put(L, BX[i] + (BWD[i] >> 1), Y0 - hgt[i] - 2, 50, 8, 4);
  }

  // ---- the vessels: the dark of each, and its lights, kept to draw after the water
  nd = 0;
  nj = 0;
  for (int k = 0; k < NBT; k++) {
    if (!ba[k]) continue;
    const int cx = bx[k] >> 8, yb = by[k], len = bl[k], dir = bd[k];
    const int x0 = cx - (len >> 1), x1 = x0 + len;
    if (x1 < 0 || x0 >= W) continue;
    if (bt[k] == 0) {
      const int ch = len >= 9 ? 2 : 1;
      dk[nd++] = x0; dk[nd++] = x1 - 1; dk[nd++] = yb - 1; dk[nd++] = yb - 1;
      const int c0 = cx - (len >> 2), c1 = cx + (len >> 2);
      dk[nd++] = c0; dk[nd++] = c1; dk[nd++] = yb - 1 - ch; dk[nd++] = yb - 2;
      for (int x = c0 + 1; x < c1; x += 2) lit(x, yb - 2, 255, 190, 90, yb);
      lit(cx - dir * (len >> 3), yb - 2 - ch, 255, 244, 220, yb);
      if (dir > 0) {
        lit(x1 - 1, yb - 1, 24, 255, 70, yb);
        lit(x0, yb - 1, 150, 150, 130, yb);
      } else {
        lit(x0, yb - 1, 255, 30, 16, yb);
        lit(x1 - 1, yb - 1, 150, 150, 130, yb);
      }
    } else {
      dk[nd++] = x0; dk[nd++] = x1 - 1; dk[nd++] = yb - 2; dk[nd++] = yb - 1;
      dk[nd++] = x0 + 2; dk[nd++] = x1 - 3; dk[nd++] = yb - 6; dk[nd++] = yb - 3;
      for (int x = x0 + 3; x < x1 - 3; x += 2) {
        lit(x, yb - 3, 255, 200, 110, yb);
        lit(x + 1, yb - 5, 255, 232, 190, yb);
      }
      lit(cx, yb - 7, 255, 244, 220, yb);
      if (dir > 0) {
        lit(x1 - 1, yb - 1, 24, 255, 70, yb);
        lit(x0, yb - 1, 150, 150, 130, yb);
      } else {
        lit(x0, yb - 1, 255, 30, 16, yb);
        lit(x1 - 1, yb - 1, 150, 150, 130, yb);
      }
    }
  }

  // ---- per row of water: the waves, the smear
  const int pA = (int)(tA >> 20), pB = (int)(tB >> 20), pC = (int)(tC >> 20), pD = (int)(tD >> 20), pE = (int)(tE >> 20);
  const int fon = clampi(285 - ((cq * 255) >> 8), 24, 256);
  const int thr = -800 + ((cq * 1200) >> 8);
  const int amp = 30 + ((cq * 760) >> 8);
  for (int d = 0; d < NWR; d++) {
    pa[d] = (ZP[0][d] - pA) & 4095;
    pb[d] = (ZP[1][d] - pB) & 4095;
    pc[d] = (ZP[2][d] - pC) & 4095;
    pq[d] = (ZP[3][d] - pD) & 4095;
    pr[d] = (ZP[4][d] - pE) & 4095;
    const int f = clampi(40 + d * 16, 40, 256);
    fd[d] = f;
    ad[d] = (amp * f) >> 8;
    ar[d] = clampi(130 + ((cq * 110) >> 8) + ((d * 30) >> 6), 0, 248);
    gf[d] = (255 * fon * (256 - f)) >> 16;
  }

  for (int d = 0; d < NWR; d++) jcnt[d] = 0;
  for (int j = 0; j < nj; j++)
    if (jm[j] >= 0 && jm[j] < NWR) jcnt[jm[j]]++;
  for (int d = 0; d < NWR; d++) {
    const int a = ar[d], bw = BWT[a];
    const int m = Y0 - 1 - d;
    const int o = d * W * 3, po = (d - 1) * W * 3;
    const bool hasIn = m >= 0 && lrow[m];
    const bool hasPrev = d > 0 && act[d - 1];
    const bool pathd = pam > 0 && d <= pdr;
    if (!hasIn && !hasPrev && !jcnt[d] && !pathd) {
      act[d] = 0;
      continue;
    }
    int any = 0;
    uint16_t* ds = S + o;
    const uint16_t* ps = hasPrev ? S + po : zrow;
    if (!hasIn) {
      // nothing is fed in on this row, so the smear only decays
      for (int q = 0; q < W * 3; q++) {
        const int v = (ps[q] * a) >> 8;
        ds[q] = (uint16_t)v;
        any |= v;
      }
    } else {
      const uint8_t* lr = L + m * W * 3;
      // the columns whose blur holds light, and how many
      uint32_t lm[NWD];
      int ncol = 0;
      for (int w = 0; w < NWD; w++) {
        const uint32_t u = lbits[m][w];
        lm[w] = u | (u << 1) | (u >> 1) | (w > 0 ? lbits[m][w - 1] >> 31 : 0u) | (w < NWD - 1 ? lbits[m][w + 1] << 31 : 0u);
        ncol += __builtin_popcount(lm[w]);
      }
      if (ncol < 24) {
        // a few lights: decay the whole row, then take the blur only where it is not nothing
        for (int q = 0; q < W * 3; q++) {
          const int v = (ps[q] * a) >> 8;
          ds[q] = (uint16_t)v;
          any |= v;
        }
        for (int w = 0; w < NWD; w++) {
          uint32_t u = lm[w];
          while (u) {
            const int x = (w << 5) + __builtin_ctz(u);
            u &= u - 1;
            if (x >= W) continue;
            const int xl = x > 0 ? x - 1 : 0, xr = x < W - 1 ? x + 1 : x;
            for (int c = 0; c < 3; c++) {
              const int f = (lr[xl * 3 + c] + 6 * lr[x * 3 + c] + lr[xr * 3 + c]) >> 3;
              int v = ((ps[x * 3 + c] * a) >> 8) + ((f * bw) >> 7);
              if (v > 4095) v = 4095;
              ds[x * 3 + c] = (uint16_t)v;
              any |= v;
            }
          }
        }
      } else {
        int l0 = lr[0], l1 = lr[1], l2 = lr[2];
        int c0 = l0, c1 = l1, c2 = l2;
        for (int x = 0; x < W; x++) {
          const int xr = x < W - 1 ? (x + 1) * 3 : x * 3;
          const int r0 = lr[xr], r1 = lr[xr + 1], r2 = lr[xr + 2];
          int v0 = ((ps[x * 3] * a) >> 8) + ((((l0 + 6 * c0 + r0) >> 3) * bw) >> 7);
          int v1 = ((ps[x * 3 + 1] * a) >> 8) + ((((l1 + 6 * c1 + r1) >> 3) * bw) >> 7);
          int v2 = ((ps[x * 3 + 2] * a) >> 8) + ((((l2 + 6 * c2 + r2) >> 3) * bw) >> 7);
          if (v0 > 4095) v0 = 4095;
          if (v1 > 4095) v1 = 4095;
          if (v2 > 4095) v2 = 4095;
          ds[x * 3] = (uint16_t)v0;
          ds[x * 3 + 1] = (uint16_t)v1;
          ds[x * 3 + 2] = (uint16_t)v2;
          any |= v0 | v1 | v2;
          l0 = c0; l1 = c1; l2 = c2;
          c0 = r0; c1 = r1; c2 = r2;
        }
      }
    }
    if (jcnt[d]) {
      for (int j = 0; j < nj; j++) {
        if (jm[j] != d) continue;
        const int x = jx[j];
        for (int c = 0; c < 3; c++) {
          const int v = (jc[j * 3 + c] * bw) >> 7;
          for (int u = -1; u <= 1; u++) {
            const int xx = x + u;
            if (xx < 0 || xx >= W) continue;
            const int q = o + xx * 3 + c;
            const int nv = S[q] + ((v * (u == 0 ? 6 : 1)) >> 3);
            S[q] = (uint16_t)(nv > 4095 ? 4095 : nv);
            any |= nv;
          }
        }
      }
    }
    // the moon's glitter path, from the horizon down to the moon's own mirror image, wider toward the eye
    if (pathd) {
      const int hw = 1 + (d >> 4);
      const int amt = (pam * (d + 6)) / (pdr + 6);
      for (int c = 0; c < 3; c++) {
        const int v = (((amt * pcol[c]) >> 8) * bw) >> 7;
        for (int u = -hw; u <= hw; u++) {
          const int xx = MX + u;
          if (xx < 0 || xx >= W) continue;
          const int q = o + xx * 3 + c;
          const int nv = S[q] + (v * (hw + 1 - (u < 0 ? -u : u))) / (hw + 1);
          S[q] = (uint16_t)(nv > 4095 ? 4095 : nv);
          any |= nv;
        }
      }
    }
    act[d] = any != 0;
  }

  // ---- show: the bank, then the water with the waves laid over the smear
  for (int y = 0; y < Y0; y++) {
    if (skr[y] < 20 && skg[y] < 20 && skb[y] < 20 && !lrow[y]) continue;
    for (int x = 0, p = y * W * 3; x < W; x++, p += 3) {
      const bool dark = y >= top[x];
      const int r = (dark ? 2 : skr[y]) + L[p], g = (dark ? 2 : skg[y]) + L[p + 1], b = (dark ? 4 : skb[y]) + L[p + 2];
      if (r < 20 && g < 20 && b < 20) continue;
      PFCanvas::setPixel(x, y, (uint8_t)imin(255, r), (uint8_t)imin(255, g), (uint8_t)imin(255, b));
    }
  }
  for (int d = 0; d < NWR; d++) {
    const int y = Y0 + d;
    const int m = Y0 - 1 - d;
    const int qa = pa[d], qb = pb[d], qc = pc[d], qq = pq[d], qr = pr[d];
    const int f_d = fd[d], a_d = ad[d], g_f = gf[d];
    const int o = d * W * 3;
    const int sr = m >= 0 ? skr[m] : 1, sg = m >= 0 ? skg[m] : 2, sbb = m >= 0 ? skb[m] : 6;
    bool wany = false;
    int wlo = W, whi = -1;
    for (int k = 0; k < NBT; k++) {
      if (!ba[k]) continue;
      const int cx = bx[k] >> 8, len = bl[k], dir = bd[k];
      const int dyw = y - by[k];
      const int adw = dyw < 0 ? -dyw : dyw;
      const int smax = bt[k] ? 46 : 30;
      const int wmax = bt[k] ? 255 : 200;
      const int sx0 = cx - dir * (len >> 1);
      if (adw <= 1) {
        for (int s = 0; s < smax; s++) {
          const int x = sx0 - dir * s;
          if (x < 0 || x >= W) continue;
          const int v = (wmax * (smax - s)) / smax;
          if (!wany) {
            for (int q = 0; q < W; q++) wk[q] = 0;
            wany = true;
          }
          if (v > wk[x]) {
            wk[x] = (uint8_t)v;
            if (x < wlo) wlo = x;
            if (x > whi) whi = x;
          }
        }
      } else {
        const int s = (adw * 213) >> 6;
        if (s < smax) {
          const int xa = sx0 - dir * s, hw = 2 + (s >> 3);
          const int amp2 = (wmax * (smax - s)) / smax;
          for (int x = xa - hw; x <= xa + hw; x++) {
            if (x < 0 || x >= W) continue;
            const int v = (amp2 * (hw + 1 - (x > xa ? x - xa : xa - x))) / (hw + 1);
            if (!wany) {
              for (int q = 0; q < W; q++) wk[q] = 0;
              wany = true;
            }
            if (v > wk[x]) {
              wk[x] = (uint8_t)v;
              if (x < wlo) wlo = x;
              if (x > whi) whi = x;
            }
          }
        }
      }
    }
    const bool actd = act[d] != 0;
    const bool baseLo = ((sr * 150) >> 8) < 20 && ((sg * 150) >> 8) < 20 && ((sbb * 150) >> 8) < 20;
    if (!actd && baseLo && !wany) continue;
    const uint16_t* Sr = actd ? S + o : zrow;
    // the LEDs of this row worth working out, a bit each: all of them where the mirrored sky is lit,
    // and otherwise only where the smear or a wake can reach 20
    uint32_t Dw[NWD];
    for (int w = 0; w < NWD; w++) Dw[w] = 0xffffffffu;
    const int bm[3] = {(sr * 150) >> 8, (sg * 150) >> 8, (sbb * 150) >> 8};
    // the sideways shake moves a tap by at most a_d/256 of a LED, so only that far round a bright tap is lit
    const int rl = (a_d + 255) >> 8, rr = (a_d >> 8) + 1;
    if (baseLo) {
      uint32_t sw[NWD];
      for (int w = 0; w < NWD; w++) sw[w] = 0;
      if (actd) {
        // a LED can only light where the smear is bright enough to reach 20 through the tone curve at the
        // strongest glint this row can have, so the dark tail of a long smear is passed over too
        const int gmax = g_f + f_d;
        int tc[3];
        for (int c = 0; c < 3; c++) {
          int lo = 0, hi = 4096;
          while (lo < hi) {
            const int mid = (lo + hi) >> 1;
            const int e = (mid * gmax) >> 8;
            if (TONE[e > 4095 ? 4095 : e] + bm[c] >= 20) hi = mid;
            else lo = mid + 1;
          }
          tc[c] = lo;
        }
        for (int w = 0; w < NWD; w++) {
          uint32_t acc = 0;
          const uint16_t* sp = Sr + w * 96;
          for (int i = 0; i < 32 && w * 32 + i < W; i++, sp += 3) acc |= (uint32_t)((sp[0] >= tc[0]) | (sp[1] >= tc[1]) | (sp[2] >= tc[2])) << i;
          sw[w] = acc;
        }
        for (int w = 0; w < NWD; w++) Dw[w] = sw[w];
        for (int j = 1; j <= rr; j++)
          for (int w = 0; w < NWD; w++) Dw[w] |= (sw[w] >> j) | (w < NWD - 1 ? sw[w + 1] << (32 - j) : 0u);
        for (int j = 1; j <= rl; j++)
          for (int w = 0; w < NWD; w++) Dw[w] |= (sw[w] << j) | (w > 0 ? sw[w - 1] >> (32 - j) : 0u);
      } else {
        for (int w = 0; w < NWD; w++) Dw[w] = 0;
      }
      // under a wake the LEDs the wake touches are worked out whatever the smear is
      for (int x = wlo; x <= whi; x++) Dw[x >> 5] |= 1u << (x & 31);
      uint32_t anyd = 0;
      for (int w = 0; w < NWD; w++) anyd |= Dw[w];
      if (!anyd) continue;
    }
    // the glint gate is sampled every 4 LEDs and the sideways shake every 2, and laid between linearly
    const int SENT = 0x7fffffff;
    int gvs[(W >> 2) + 1], exs[(W >> 1) + 1];
    for (int h = 0; h <= (W >> 2); h++) gvs[h] = SENT;
    for (int h = 0; h <= (W >> 1); h++) exs[h] = SENT;
    for (int b = 0; b < (W >> 2); b++) {
      const int xb = b << 2;
      if (!((Dw[b >> 3] >> ((b & 7) << 2)) & 15u)) continue;
      if (gvs[b] == SENT) gvs[b] = (SIN[(qa + XA[xb]) & 4095] + SIN[(qb + XB[xb]) & 4095] + SIN[(qc + XC[xb]) & 4095]) >> 6;
      gvs[b + 1] = (SIN[(qa + XA[xb + 4]) & 4095] + SIN[(qb + XB[xb + 4]) & 4095] + SIN[(qc + XC[xb + 4]) & 4095]) >> 6;
      const int g0 = gvs[b], g1 = gvs[b + 1];
      if (baseLo && actd && !(wany && (wk[xb] | wk[xb + 1] | wk[xb + 2] | wk[xb + 3]))) {
        // the brightest this block can be: the strongest smear its taps reach, at the strongest gate it has
        const int ga = g0 > g1 ? g0 : g1;
        const int gbm = g_f + ((clampi(((ga - thr) * 3) >> 1, 0, 255) * f_d) >> 8);
        const int t0 = xb - rl < 0 ? 0 : xb - rl, t1 = xb + 3 + rr > W - 1 ? W - 1 : xb + 3 + rr;
        int m0 = 0, m1 = 0, m2 = 0;
        for (int t = t0; t <= t1; t++) {
          if (Sr[t * 3] > m0) m0 = Sr[t * 3];
          if (Sr[t * 3 + 1] > m1) m1 = Sr[t * 3 + 1];
          if (Sr[t * 3 + 2] > m2) m2 = Sr[t * 3 + 2];
        }
        const int e0 = (m0 * gbm) >> 8, e1 = (m1 * gbm) >> 8, e2 = (m2 * gbm) >> 8;
        if (TONE[e0 > 4095 ? 4095 : e0] + bm[0] < 20 && TONE[e1 > 4095 ? 4095 : e1] + bm[1] < 20 && TONE[e2 > 4095 ? 4095 : e2] + bm[2] < 20) continue;
      }
      if (exs[2 * b] == SENT) exs[2 * b] = ((SIN[(qq + XQ[xb]) & 4095] + SIN[(qr + XR[xb]) & 4095]) * a_d) >> 15;
      exs[2 * b + 1] = ((SIN[(qq + XQ[xb + 2]) & 4095] + SIN[(qr + XR[xb + 2]) & 4095]) * a_d) >> 15;
      exs[2 * b + 2] = ((SIN[(qq + XQ[xb + 4]) & 4095] + SIN[(qr + XR[xb + 4]) & 4095]) * a_d) >> 15;
      const int nb = (Dw[b >> 3] >> ((b & 7) << 2)) & 15;
      const int e0 = exs[2 * b], e1 = exs[2 * b + 1], e2 = exs[2 * b + 2];
      auto px = [&](int k, int dx) __attribute__((always_inline)) {
        const int x = xb + k;
        const int v = g0 + (((g1 - g0) * k) >> 2);
        const int gs = clampi(((v - thr) * 3) >> 1, 0, 255);
        const int wv = wany ? wk[x] : 0;
        int g = g_f + ((gs * f_d) >> 8);
        if (wv) {
          g = g + ((wv * 3) >> 2);
          if (g > 300) g = 300;
          dx += (SIN[(qq * 3 + XQ[x] * 2) & 4095] * wv) >> 12;
        }
        int xs = (x << 8) + dx;
        if (xs < 0) xs = 0;
        if (xs > (W - 1) * 256 - 1) xs = (W - 1) * 256 - 1;
        const int i0 = xs >> 8, f = xs & 255;
        const int q0 = i0 * 3, q1 = q0 + 3;
        const int k0 = (m >= 0 && m >= top[i0]) ? 1 : 0, k1 = (m >= 0 && m >= top[i0 + 1]) ? 1 : 0;
        const int sk = k0 * (256 - f) + k1 * f;
        const int bk = ((256 - sk) * 150) >> 8;
        const int s0r = Sr[q0], s0g = Sr[q0 + 1], s0b = Sr[q0 + 2];
        int r = (((s0r + ((((int)Sr[q1] - s0r) * f) >> 8)) * g) >> 8);
        int gg = (((s0g + ((((int)Sr[q1 + 1] - s0g) * f) >> 8)) * g) >> 8);
        int bz = (((s0b + ((((int)Sr[q1 + 2] - s0b) * f) >> 8)) * g) >> 8);
        r = TONE[r > 4095 ? 4095 : r] + ((sr * bk) >> 8) + ((wv * 84) >> 8);
        gg = TONE[gg > 4095 ? 4095 : gg] + ((sg * bk) >> 8) + ((wv * 92) >> 8);
        bz = TONE[bz > 4095 ? 4095 : bz] + ((sbb * bk) >> 8) + ((wv * 112) >> 8);
        if (r < 20 && gg < 20 && bz < 20) return;
        PFCanvas::setPixel(x, y, (uint8_t)imin(255, r), (uint8_t)imin(255, gg), (uint8_t)imin(255, bz));
      };
      if (nb & 1) px(0, e0);
      if (nb & 2) px(1, (e0 + e1) >> 1);
      if (nb & 4) px(2, e1);
      if (nb & 8) px(3, (e1 + e2) >> 1);
    }
  }

  // ---- the vessels themselves
  for (int q = 0; q < nd; q += 4) {
    for (int y = dk[q + 2]; y <= dk[q + 3]; y++) {
      if (y < 0 || y >= H) continue;
      for (int x = dk[q]; x <= dk[q + 1]; x++) {
        if (x < 0 || x >= W) continue;
        PFCanvas::setPixel(x, y, 0, 0, 0);
      }
    }
  }
  for (int j = 0; j < nj; j++) {
    const int x = jx[j], y = jy[j];
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    PFCanvas::setPixel(x, y, jc[j * 3], jc[j * 3 + 1], jc[j * 3 + 2]);
  }
  PFCanvas::present();
}
}  // namespace FarBank
