// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Gel Shadows
// Author:  patternflow-lab
// Lineage: coloured shadows, the demonstration of additive colour that Goethe described in his Theory of Colours (1810, years from memory); the shadow of a finite column from a point lamp and the drawing original, pattern round 355
// Twin:    incoming/pattern-study/patterns/gel-shadows.js (the JavaScript is the source of truth)
//
// The device's copy of Gel Shadows, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. What is left of each lamp's light is kept in a grid of every second
// LED across and down, 33 by 65 cells a lamp, so a shadow is painted a quarter
// as often as the LEDs it covers. A shadow is cut into pieces 16 LEDs long, and
// each piece is walked only along the band it fills, row by row. A frame is 21
// shadows at the opening (seven columns, three lamps) and 36 with every column
// up. Then one pass over the
// 8192 LEDs reads the pools every fourth LED and straight between, takes the
// grid at every second LED and the middle of two cells for the LEDs between,
// and multiplies by the floor. The columns' tops are masks painted before it
// and blended in on the rows they are on, and the bulbs only on the rows a
// lamp is on. No libm call runs after setup(), nothing is allocated after it,
// and the statics come to 23 KB beside 38 KB from PFMem. On this PC the
// estimate is 7.9 ms at the opening and 10.2 ms with the column knob at its top.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GelShadows {
const char* NAME = "Gel Shadows";
const char* const KNOB_LABELS[4] = {"Columns", "Spread", "Hang", "Gels"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NCOL = 12;

// knobs, opening where the Lab opens them
float columns = 0.0f;
float spread = 2.0f;
float hang = 0.0f;
float gels = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imin(int a, int b) { return a < b ? a : b; }

// ---------------------------------------------------------------- tables
int16_t SIN[4096];    // Q14, 4096 steps a turn
uint16_t ET[256];     // the light of one lamp on the floor by 32 times the squared distance in pool radii
int32_t RW[96];       // how wide a shadow's soft edge is by its half width in 1/8 LED
uint8_t TONE[2048];   // light that piled up in a LED to the 8-bit step it is shown at
uint8_t BG[96];       // the bulb of a lamp by 1/32 of the squared distance
uint8_t FL[W * H];    // the floor, Q8
int32_t IR[NCOL];     // 65536 over a column's radius
uint16_t etg[3][256]; // this frame's pools, one a lamp
int MX0[H], MX1[H];   // the first and last LED of a row that a column's top covers

// ---------------------------------------------------------------- the room
static const int OCX[NCOL] = {44, 16, 36, 14, 48, 26, 52, 30, 10, 50, 22, 40};
static const int OCY[NCOL] = {58, 40, 92, 82, 22, 112, 100, 20, 14, 78, 62, 120};
static const int ORX[NCOL] = {6, 5, 7, 4, 5, 6, 3, 4, 3, 4, 5, 5};
static const int ORY[NCOL] = {9, 8, 10, 7, 6, 8, 5, 6, 4, 7, 8, 5};
static const int CR[NCOL] = {112, 88, 100, 76, 94, 82, 112, 70, 62, 88, 76, 100};
static const int CH[NCOL] = {304, 256, 288, 224, 272, 320, 272, 208, 224, 288, 256, 240};
static const int CV[NCOL] = {14, 19, 11, 23, 17, 13, 15, 21, 25, 12, 18, 16};
static const int CO[NCOL] = {300, 1900, 3100, 800, 2400, 3700, 2700, 1200, 600, 3400, 1500, 2200};
static const int GRK[NCOL] = {3, 0, 7, 5, 10, 2, 1, 8, 11, 4, 9, 6};
static const int GCOL[NCOL] = {0, 3, 1, 4, 2, 5, 1, 3, 5, 0, 4, 2};
static const int GT[6][3] = {
  {230, 26, 22}, {24, 228, 34}, {26, 40, 236}, {22, 226, 232}, {232, 26, 226}, {234, 226, 26},
};
static const int LG[3] = {560, 430, 650};
static const uint32_t LXV[3] = {97, 61, 131};
static const uint32_t LYV[3] = {73, 113, 53};
static const uint32_t LBV[3] = {41, 57, 29};
static const int SURGE[13] = {0, 63, 127, 191, 255, 255, 255, 255, 255, 255, 170, 85, 0};
static const int FLK[16] = {0, 256, 0, 0, 256, 0, 256, 256, 0, 256, 256, 256, 256, 256, 256, 256};

// what is left of each lamp's light is kept for every second LED across and down, so a shadow is painted a quarter as often
constexpr int VS = 33;  // cells in a row: 32 and one past the edge, so the last LED has two to lie between
constexpr int VR = 65;  // and rows of them: 64 and one past the edge
constexpr int SEGL = 256;
constexpr int AMAX = 720;
constexpr int W0 = 10;
constexpr int WK = 28;

// ---------------------------------------------------------------- state
bool inited = false;
int nc = 7, ng = 4, sq = 128, hq = 128;
uint32_t px[3] = {0x10000000u, 0x6a000000u, 0xb8000000u};
uint32_t py[3] = {0x35000000u, 0x81000000u, 0xd0000000u};
uint32_t pb[3] = {0x20000000u, 0x77000000u, 0xc1000000u};
uint32_t pcx = 0x2a000000u, pcy = 0x91000000u;
uint32_t pc[NCOL];
int sw = 30000000, sage = -1, swho = 0;
int kw = 60000000, kage = -1, kwho = 0;
int lx[3], ly[3], lh[3], lg[3];
int cx[NCOL], cy[NCOL];
int ux[NCOL * 3], uy[NCOL * 3];
uint8_t* V = nullptr;   // what is left of each lamp's light, 0..255, three planes
uint8_t* MK = nullptr;  // which column's top a LED is in, plus one
uint16_t* MC = nullptr; // how much of the LED it covers, 0..256
uint8_t* MD = nullptr;  // how far from the top's centre, 0..255

static int hsh(int a, int b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

static int isqrt(int n) {
  int r = 0, b = 1 << 28;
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
  return r;
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int j = 0; j < 256; j++) ET[j] = (uint16_t)(261120 / ((32 + j) * (32 + j)));
  for (int i = 0; i < 96; i++) RW[i] = 32768 / (i * 2 < 4 ? 4 : i * 2);
  {
    int e = 65536;
    for (int i = 0; i < 2048; i++) {
      TONE[i] = (uint8_t)((255 * (65536 - e)) >> 16);
      e -= (e * 26) >> 12;
    }
  }
  for (int j = 0; j < 96; j++) {
    const int o = 96 - j;
    BG[j] = (uint8_t)((o * o * o * 255) >> 20);
  }
  {
    uint8_t CN[9 * 17];
    for (int j = 0; j < 17; j++)
      for (int i = 0; i < 9; i++) CN[j * 9 + i] = (uint8_t)(hsh(i, j + 100) & 31);
    for (int y = 0; y < H; y++) {
      for (int x = 0; x < W; x++) {
        const int i = x >> 3, j = y >> 3, fx = (x & 7) * 32, fy = (y & 7) * 32;
        const int a = CN[j * 9 + i], b = CN[j * 9 + i + 1], c = CN[(j + 1) * 9 + i], d = CN[(j + 1) * 9 + i + 1];
        const int top = a * 256 + (b - a) * fx, bot = c * 256 + (d - c) * fx;
        const int coarse = (top * 256 + (bot - top) * fy) >> 16;
        FL[y * W + x] = (uint8_t)(120 + (coarse >> 1) + (hsh(x, y) & 15));
      }
    }
  }
  for (int k = 0; k < NCOL; k++) IR[k] = 65536 / CR[k];
  if (!V) V = (uint8_t*)PFMem::alloc(VS * VR * 3);
  if (!MK) MK = (uint8_t*)PFMem::alloc(W * H);
  if (!MC) MC = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!MD) MD = (uint8_t*)PFMem::alloc(W * H);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &columns, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &spread, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hang, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gels, -1.0f, 1.0f, 2.0f / 48.0f);

  const int cq = PFMath::ifloor((columns + 1.0f) * 128.0f + 0.5f);
  nc = 3 + ((cq * 9 + 64) >> 8);
  sq = PFMath::ifloor(spread * 64.0f + 0.5f);
  hq = PFMath::ifloor((hang + 1.0f) * 128.0f + 0.5f);
  ng = (PFMath::ifloor((gels + 1.0f) * 128.0f + 0.5f) * 11) >> 8;

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < 3; i++) {
    px[i] += us * LXV[i];
    py[i] += us * LYV[i];
    pb[i] += us * LBV[i];
  }
  pcx += us * 23u;
  pcy += us * 17u;
  for (int k = 0; k < NCOL; k++) pc[k] += us * (uint32_t)CV[k];

  // a lamp swings low now and then, and another winks
  if (sage >= 0) {
    sage += (int)us;
    if (sage >= 12000000) sage = -1;
  }
  sw -= (int)us;
  if (sw <= 0) {
    if (sage < 0) {
      sage = 0;
      swho = (int)((esp_random() >> 8) % 3u);
    }
    sw = 45000000 + (int)(((uint64_t)(esp_random() >> 8) * 50000000ull) >> 24);
  }
  if (kage >= 0) {
    kage += (int)us;
    if (kage >= 2400000) kage = -1;
  }
  kw -= (int)us;
  if (kw <= 0) {
    if (kage < 0) {
      kage = 0;
      kwho = (int)((esp_random() >> 8) % 3u);
    }
    kw = 60000000 + (int)(((uint64_t)(esp_random() >> 8) * 80000000ull) >> 24);
  }

  // where everything is now, Q4
  const int rx = 24 + ((sq * sq) >> 7);
  const int ry = (rx * 486) >> 8;
  const int cxc = 512 + ((SIN[(pcx >> 20) & 4095u] * 96) >> 14);
  const int cyc = 1024 + ((SIN[(pcy >> 20) & 4095u] * 192) >> 14);
  const int hbase = 736 + (((hq - 128) * 288) >> 7);
  for (int i = 0; i < 3; i++) {
    lx[i] = cxc + ((rx * SIN[(int)(((px[i] >> 20) + (uint32_t)(i * 1365)) & 4095u)]) >> 14);
    ly[i] = cyc + ((ry * SIN[(py[i] >> 20) & 4095u]) >> 14);
    int h = (hbase * (256 + ((SIN[(pb[i] >> 20) & 4095u] * 20) >> 14))) >> 8;
    int g = 256;
    if (sage >= 0 && swho == i) {
      const int s = SURGE[imin(12, sage / 1000000)];
      h = (h * (256 - ((s * 110) >> 8))) >> 8;
    }
    if (kage >= 0 && kwho == i) g = FLK[imin(15, kage / 150000)];
    lh[i] = h;
    lg[i] = g;
  }
  for (int k = 0; k < NCOL; k++) {
    const int a = (int)(((pc[k] >> 20) + (uint32_t)CO[k]) & 4095u);
    cx[k] = OCX[k] * 16 + ((ORX[k] * 16 * SIN[a]) >> 14);
    cy[k] = OCY[k] * 16 + ((ORY[k] * 16 * SIN[(a + 1024) & 4095]) >> 14);
  }
  inited = true;
}

// ---------------------------------------------------------------- draw
static inline int alen(int a, int b) {
  a = a < 0 ? -a : a;
  b = b < 0 ? -b : b;
  return a > b ? a + ((b * 3) >> 3) : b + ((a * 3) >> 3);
}

// one column's shadow from one lamp, painted into that lamp's light: v is what is left of it, 0..255
static void shadow(uint8_t* v, int tm, int ccx, int ccy, int r, int ph, int llx, int lly, int hl) {
  const int dxl = ccx - llx, dyl = ccy - lly;
  const int D = isqrt(dxl * dxl + dyl * dyl);
  int hd = hl - ph;
  if (hd < 48) hd = 48;
  const int m8 = (ph << 8) / hd;
  int A = (m8 * D) >> 8;
  int R2 = r + ((r * m8) >> 8);
  if (A > AMAX) {
    R2 = r + ((R2 - r) * AMAX) / A;
    A = AMAX;
  }
  int ax, ay;
  if (D < 8) {
    ax = 0;
    ay = 16384;
  } else {
    ax = (dxl * 16384) / D;
    ay = (dyl * 16384) / D;
  }
  const int tx = (A * ax) >> 14, ty = (A * ay) >> 14;
  const bool single = A <= R2 - r;
  const int kk = single ? 0 : ((R2 - r) << 14) / A;
  int nseg = single ? 1 : (A + SEGL - 1) / SEGL;
  if (nseg < 1) nseg = 1;
  for (int j = 0; j < nseg; j++) {
    const bool first = j == 0, last = j == nseg - 1;
    const int ulo = first ? -1000000 : j * SEGL;
    const int uhi = last ? 1000000 : (j + 1) * SEGL;
    int e0, e1;
    if (single) {
      e0 = -R2;
      e1 = R2;
    } else {
      e0 = first ? -r : ulo;
      e1 = last ? A + R2 : uhi;
    }
    const int wm = W0 + ((WK * (e1 > 0 ? e1 : 0)) >> 8);
    // how wide this piece is at its widest: the column's radius where it ends, the top disc's at the far end
    const int rm = (single || last ? R2 : r + ((kk * (e1 > 0 ? e1 : 0)) >> 14)) + wm;
    int xmin = 1000000, xmax = -1000000, ymin = 1000000, ymax = -1000000;
    for (int c = 0; c < 4; c++) {
      const int u = (c & 1) ? e1 : e0, vv = (c & 2) ? rm : -rm;
      const int qx = ccx + ((u * ax - vv * ay) >> 14), qy = ccy + ((u * ay + vv * ax) >> 14);
      if (qx < xmin) xmin = qx;
      if (qx > xmax) xmax = qx;
      if (qy < ymin) ymin = qy;
      if (qy > ymax) ymax = qy;
    }
    if (single) {
      xmin = ccx + tx - rm;
      xmax = ccx + tx + rm;
      ymin = ccy + ty - rm;
      ymax = ccy + ty + rm;
    }
    const int x0 = clampi(xmin >> 4, 0, W), x1 = clampi((xmax >> 4) + 1, 0, W);
    const int y0 = clampi(ymin >> 4, 0, H), y1 = clampi((ymax >> 4) + 1, 0, H);
    if (xmax < 0 || xmin > W * 16 || ymax < 0 || ymin > H * 16) continue;
    // a shadow that runs mostly down the panel is painted along the band it fills, not the box round it
    const int aay = ay < 0 ? -ay : ay;
    const bool band = aay >= 4096;
    const int hx = band ? (rm * 16384) / aay + 1 : 0;
    const int kx = band ? (ax * 65536) / ay : 0;
    // and one that runs mostly across is painted between the two ends of its piece
    const int aax = ax < 0 ? -ax : ax;
    const bool slab = aax >= 4096;
    int sl0 = 0, sl1 = 0, ky = 0;
    if (slab) {
      // the first piece starts as far behind the column as its disc reaches, the last ends as far past the top's
      const int lo = single ? A - R2 - W0 - 8 : first ? -(r + W0 + 8) : ulo;
      const int hi = last ? A + R2 + W0 + ((WK * A) >> 8) + 8 : uhi;
      const int n0 = (lo * 16384) / ax;
      const int n1 = (hi * 16384) / ax;
      sl0 = (n0 < n1 ? n0 : n1) - 16;
      sl1 = (n0 < n1 ? n1 : n0) + 16;
      ky = (ay * 65536) / ax;
    }
    for (int y = y0 + (y0 & 1); y <= y1; y += 2) {
      const int dy = (y << 4) + 8 - ccy;
      int xa = x0, xb = x1;
      if (band) {
        const int dxc = (dy * kx) >> 16;
        const int bl = (ccx + dxc - hx - 8) >> 4, br = ((ccx + dxc + hx - 8) >> 4) + 1;
        if (bl > xa) xa = bl;
        if (br < xb) xb = br;
        if (xa > xb) continue;
      }
      if (slab) {
        const int sk = (dy * ky) >> 16;
        const int sa = (ccx + sl0 - sk - 8) >> 4, sb = ((ccx + sl1 - sk - 8) >> 4) + 1;
        if (sa > xa) xa = sa;
        if (sb < xb) xb = sb;
        if (xa > xb) continue;
      }
      xa += xa & 1;
      int dx = (xa << 4) + 8 - ccx;
      int ua = dx * ax + dy * ay;
      int va = dy * ax - dx * ay;
      int p = (y >> 1) * VS + (xa >> 1);
      for (int x = xa; x <= xb; x += 2, p++, dx += 32, ua += 32 * ax, va -= 32 * ay) {
        const int u = ua >> 14;
        if (u < ulo || u >= uhi) continue;
        int d, w;
        if (single) {
          d = alen(dx - tx, dy - ty) - R2;
          w = W0;
        } else if (u < 0) {
          d = alen(dx, dy) - r;
          w = W0;
        } else if (u > A) {
          d = alen(dx - tx, dy - ty) - R2;
          w = W0 + ((WK * A) >> 8);
        } else {
          const int q = va >> 14;
          d = (q < 0 ? -q : q) - (r + ((kk * u) >> 14));
          w = W0 + ((WK * u) >> 8);
        }
        if (d >= w) continue;
        const int wi = w >> 1;
        int cov = 128 + ((-d * RW[wi < 95 ? wi : 95]) >> 8);
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        v[p] = (uint8_t)((v[p] * (256 - ((cov * tm) >> 8))) >> 8);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !V || !MK || !MC || !MD) {
    PFCanvas::present();
    return;
  }
  memset(V, 255, VS * VR * 3);
  memset(MK, 0, W * H);
  for (int y = 0; y < H; y++) {
    MX0[y] = W;
    MX1[y] = -1;
  }
  const int n = nc;

  // each lamp's pool, by height: Q8 light by 32 times the squared distance in pool radii
  int inv[3];
  for (int i = 0; i < 3; i++) {
    const int hl = lh[i];
    const int q = (736 << 8) / hl;
    const int gain = (q * LG[i] * lg[i]) >> 16;
    for (int j = 0; j < 256; j++) {
      const int e = (ET[j] * gain) >> 8;
      etg[i][j] = (uint16_t)(e > 1023 ? 1023 : e);
    }
    const int rp = (hl * 9) >> 3;
    inv[i] = 33554432 / (rp * rp);
  }

  // the shadows
  for (int i = 0; i < 3; i++) {
    for (int k = 0; k < n; k++) {
      const bool glass = GRK[k] < ng;
      const int tm = glass ? 256 - GT[GCOL[k]][i] : 256;
      shadow(V + i * VS * VR, tm, cx[k], cy[k], CR[k], CH[k], lx[i], ly[i], lh[i]);
    }
  }
  // the columns' own tops
  for (int k = 0; k < n; k++) {
    const int r = CR[k] + 16, ccx = cx[k], ccy = cy[k];
    const int ir = IR[k];
    for (int i = 0; i < 3; i++) {
      const int dxl = lx[i] - ccx, dyl = ly[i] - ccy;
      int D = isqrt(dxl * dxl + dyl * dyl);
      if (!D) D = 1;
      ux[k * 3 + i] = (dxl * 16384) / D;
      uy[k * 3 + i] = (dyl * 16384) / D;
    }
    const int x0 = clampi((ccx - r) >> 4, 0, W - 1), x1 = clampi((ccx + r) >> 4, 0, W - 1);
    const int y0 = clampi((ccy - r) >> 4, 0, H - 1), y1 = clampi((ccy + r) >> 4, 0, H - 1);
    for (int y = y0; y <= y1; y++) {
      for (int x = x0; x <= x1; x++) {
        const int len = alen((x << 4) + 8 - ccx, (y << 4) + 8 - ccy);
        const int d = len - CR[k];
        int cov = 128 - (d << 3);
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        const int p = y * W + x;
        MK[p] = (uint8_t)(k + 1);
        if (x < MX0[y]) MX0[y] = x;
        if (x > MX1[y]) MX1[y] = x;
        MC[p] = (uint16_t)cov;
        const int rr = (len * ir) >> 8;
        MD[p] = (uint8_t)(rr > 255 ? 255 : rr);
      }
    }
  }

  const int lx0 = lx[0], ly0 = ly[0], lx1 = lx[1], ly1 = ly[1], lx2 = lx[2], ly2 = ly[2];
  const uint16_t* e0 = etg[0];
  const uint16_t* e1 = etg[1];
  const uint16_t* e2 = etg[2];
  const int i0 = inv[0], i1 = inv[1], i2 = inv[2];
  const int wf0 = lg[0], wf1 = lg[1], wf2 = lg[2];
  const int W2 = VS * VR;
  int P0[17], P1[17], P2[17];
  int L0[33], L1[33], L2[33];
  for (int y = 0; y < H; y++) {
    const int Y = (y << 4) + 8;
    const int dy0 = (Y - ly0) * (Y - ly0), dy1 = (Y - ly1) * (Y - ly1), dy2 = (Y - ly2) * (Y - ly2);
    // each pool is read every fourth LED and drawn straight between
    for (int q = 0; q <= 16; q++) {
      const int X = (q << 6) + 8;
      int j0 = ((((X - lx0) * (X - lx0) + dy0) >> 6) * i0) >> 14;
      int j1 = ((((X - lx1) * (X - lx1) + dy1) >> 6) * i1) >> 14;
      int j2 = ((((X - lx2) * (X - lx2) + dy2) >> 6) * i2) >> 14;
      P0[q] = e0[j0 > 255 ? 255 : j0];
      P1[q] = e1[j1 > 255 ? 255 : j1];
      P2[q] = e2[j2 > 255 ? 255 : j2];
    }
    const bool bulbRow = dy0 < 2560 || dy1 < 2560 || dy2 < 2560;
    // the light on the floor, read at every second LED across: a pool and what is left of it
    for (int c = 0; c <= 32; c++) {
      const int q = c >> 1, h = c & 1;
      const int a0 = h ? P0[q] + ((P0[q + 1] - P0[q]) >> 1) : P0[q];
      const int a1 = h ? P1[q] + ((P1[q + 1] - P1[q]) >> 1) : P1[q];
      const int a2 = h ? P2[q] + ((P2[q + 1] - P2[q]) >> 1) : P2[q];
      // a row between two rows of cells takes the middle of them
      const int vc = (y >> 1) * VS + c, vd = (y & 1) * VS;
      const int w0 = vd ? (V[vc] + V[vc + vd] + 1) >> 1 : V[vc];
      const int w1 = vd ? (V[vc + W2] + V[vc + W2 + vd] + 1) >> 1 : V[vc + W2];
      const int w2 = vd ? (V[vc + 2 * W2] + V[vc + 2 * W2 + vd] + 1) >> 1 : V[vc + 2 * W2];
      L0[c] = (a0 * w0) >> 8;
      L1[c] = (a1 * w1) >> 8;
      L2[c] = (a2 * w2) >> 8;
    }
    int RB0[W], RB1[W], RB2[W];
    const uint8_t* flr = FL + y * W;
    for (int c = 0; c < 32; c++) {
      const int x = c * 2;
      RB0[x] = (L0[c] * flr[x]) >> 8;
      RB1[x] = (L1[c] * flr[x]) >> 8;
      RB2[x] = (L2[c] * flr[x]) >> 8;
      RB0[x + 1] = (((L0[c] + L0[c + 1] + 1) >> 1) * flr[x + 1]) >> 8;
      RB1[x + 1] = (((L1[c] + L1[c + 1] + 1) >> 1) * flr[x + 1]) >> 8;
      RB2[x + 1] = (((L2[c] + L2[c + 1] + 1) >> 1) * flr[x + 1]) >> 8;
    }
    // the columns' tops, on the rows they are on
    for (int x = MX0[y]; x <= MX1[y]; x++) {
      const int mk = MK[y * W + x];
      if (!mk) continue;
      const int p = y * W + x;
      const int X = (x << 4) + 8;
      const int q4 = x >> 2, sx = x & 3;
      const int a0 = P0[q4] + (((P0[q4 + 1] - P0[q4]) * sx) >> 2);
      const int a1 = P1[q4] + (((P1[q4 + 1] - P1[q4]) * sx) >> 2);
      const int a2 = P2[q4] + (((P2[q4 + 1] - P2[q4]) * sx) >> 2);
      const int k = mk - 1, cov = MC[p], rr = MD[p];
      int tr, tg, tb;
      if (GRK[k] < ng) {
        // glass: the pool seen through it, brighter toward its thick rim
        const int* T = GT[GCOL[k]];
        const int rim = 256 + ((rr * rr * rr) >> 17);
        tr = (((a0 * T[0]) >> 8) * rim) >> 8;
        tg = (((a1 * T[1]) >> 8) * rim) >> 8;
        tb = (((a2 * T[2]) >> 8) * rim) >> 8;
      } else {
        // stone: dark, with a crescent of each lamp's colour on the side that faces it
        const int dx = X - cx[k], dy = Y - cy[k];
        const int ir = IR[k];
        const int u3 = k * 3;
        int f0 = (((dx * ux[u3] + dy * uy[u3]) >> 14) * ir) >> 8;
        int f1 = (((dx * ux[u3 + 1] + dy * uy[u3 + 1]) >> 14) * ir) >> 8;
        int f2 = (((dx * ux[u3 + 2] + dy * uy[u3 + 2]) >> 14) * ir) >> 8;
        const int ro = (rr * rr) >> 8;
        f0 = f0 > 0 ? (((f0 * f0) >> 8) * ro) >> 8 : 0;
        f1 = f1 > 0 ? (((f1 * f1) >> 8) * ro) >> 8 : 0;
        f2 = f2 > 0 ? (((f2 * f2) >> 8) * ro) >> 8 : 0;
        tr = (a0 * (24 + f0)) >> 8;
        tg = (a1 * (24 + f1)) >> 8;
        tb = (a2 * (24 + f2)) >> 8;
      }
      RB0[x] = (RB0[x] * (256 - cov) + tr * cov) >> 8;
      RB1[x] = (RB1[x] * (256 - cov) + tg * cov) >> 8;
      RB2[x] = (RB2[x] * (256 - cov) + tb * cov) >> 8;
    }
    // the bulbs, on the few rows a lamp's bulb is on
    if (bulbRow) {
      for (int x = 0; x < W; x++) {
        const int X = (x << 4) + 8;
        const int d20 = (X - lx0) * (X - lx0) + dy0, d21 = (X - lx1) * (X - lx1) + dy1, d22 = (X - lx2) * (X - lx2) + dy2;
        if (d20 < 2560) {
          const int q2 = (BG[d20 >> 5] * wf0) >> 8;
          RB0[x] += q2;
          RB1[x] += (q2 * 150) >> 8;
          RB2[x] += (q2 * 150) >> 8;
        }
        if (d21 < 2560) {
          const int q2 = (BG[d21 >> 5] * wf1) >> 8;
          RB1[x] += q2;
          RB0[x] += (q2 * 150) >> 8;
          RB2[x] += (q2 * 150) >> 8;
        }
        if (d22 < 2560) {
          const int q2 = (BG[d22 >> 5] * wf2) >> 8;
          RB2[x] += q2;
          RB0[x] += (q2 * 150) >> 8;
          RB1[x] += (q2 * 150) >> 8;
        }
      }
    }
    for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, TONE[RB0[x]], TONE[RB1[x]], TONE[RB2[x]]);
  }
  PFCanvas::present();
}
}  // namespace GelShadows
