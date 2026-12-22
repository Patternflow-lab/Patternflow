// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tropism
// Author:  patternflow-lab
// Lineage: tropisms of seedlings as plant physiologists describe them: gravitropism and phototropism, and the nutation Charles and Francis Darwin recorded in "The Power of Movement in Plants" (1880, year from memory); hydrotropism of roots toward moisture, shown in pea roots by Darwin's circle and by Eapen and others in the 2000s (from memory); the steering of each tip, the moisture field and the drawing are original, pattern round 344
// Twin:    incoming/pattern-study/patterns/tropism.js (the JavaScript is the source of truth)
//
// The device's copy of Tropism, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The world is integer arithmetic stepped 32 times a second: at most 18
// plants, each with up to four root tips (a gravity term from a 1024-step sine,
// a moisture gradient from sixteen reads of an 8 by 11 grid, eight stone tests)
// and a shoot of at most 30 segments, flexed and laid out again every tick. A
// 32 by 44 field of water cells is relaxed, spread and blurred down to 8 by 11
// four times a second. A frame is the 64 by 128 picture built in a 24 KB buffer:
// the sky by a glow table, the soil by a level plane and a bilinear read of the
// water (skipped where all four cells are dry), then every root, shoot and leaf
// as thick strokes and tapered leaves by distance, a few multiplies a LED. Each
// stroke costs two divisions and no square root, and no LED costs a division.
// setup() builds the sine, the sky, glow, soil, water and shoot colour tables
// and the soil plane, all by integer arithmetic, so no libm call runs in it or
// after it. Nothing is allocated after setup(): PFMem holds about 40 KB (the
// frame, the soil plane and the root nodes) and the statics come to about 19 KB.
// The first update runs the world 150 s ahead, once, so plants of every age
// already stand. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Tropism {
const char* NAME = "Tropism";
const char* const KNOB_LABELS[4] = {"Lamp", "Thirst", "Gravity", "Seeds"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int SURF = 40;
constexpr int GW = 32, GH = 44, GN = GW * GH;
constexpr int CW = 8, CH = 11, CN = CW * CH;
constexpr int MAXP = 18, NPK = 5, NST = 8, SN = 30, NR = 110;
constexpr int DSQ = 1536;
constexpr int32_t TICK_US = 31250;
constexpr int PRE_TICKS = 4800, PRE_SPAN = 4160;

// knobs, opening where the Lab opens them
float lamp = 0.0f;
float thirst = 2.0f;
float gravity = 0.0f;
float seeds = 0.06f;

static const int BOFF[4] = {0, 44, 66, 88};
static const int BCAP[4] = {44, 22, 22, 22};
static const int LLEN[4] = {600, 760, 860, 700};
static const int LWID[4] = {330, 430, 480, 400};

struct RGB {
  int r, g, b;
};
static inline RGB mixc(RGB a, RGB b, int t) {
  RGB o = {a.r + (((b.r - a.r) * t) >> 8), a.g + (((b.g - a.g) * t) >> 8), a.b + (((b.b - a.b) * t) >> 8)};
  return o;
}
static const RGB STRAW = {168, 132, 62}, STRAWR = {120, 92, 52};

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t SKY[46 * 3];
uint8_t GLOW[256 * 3];
uint8_t SOILC[256 * 3];
uint8_t WA[256];
uint8_t WCOL[256 * 3];
uint8_t SHC[256 * 3];
int16_t FLEX[SN + 2];
int16_t SURFROW[W];
uint8_t* SOIL = nullptr;  // from PFMem, W * H
uint8_t* fb = nullptr;    // the frame being built, W * H * 3, from PFMem
uint16_t* rnx = nullptr;  // root nodes, MAXP * NR, from PFMem
uint16_t* rny = nullptr;

bool ready = false, pre = false;
int32_t acc = 0;
int tickN = 0;
int lq = 0, th = 512, gq = 410, uq = 543;
int lampX = 512, lampY = 96, sinv = 0, kGR = 0, kGS = 0, kHT = 0, drinkQ = 0, nTarget = 8, sowWait = 0;

int16_t M[GN], S[CN], A[CN];
int scx[NST], scy[NST], srad[NST];
int pcx[NPK], pcy[NPK], prx[NPK], pry[NPK], pstr[NPK], pt[NPK], pdur[NPK];
uint8_t pph[NPK];

uint8_t act[MAXP];
int bx[MAXP], by[MAXP], age[MAXP], phs[MAXP], tg[MAXP], ts[MAXP], tw[MAXP];
uint32_t nrr[MAXP], nphr[MAXP], nrs[MAXP], nphs[MAXP];
int8_t side[MAXP];
int16_t shade[MAXP];
uint8_t sn[MAXP], stgt[MAXP], c0[MAXP], sgrow[MAXP];
int sh[MAXP], sfrac[MAXP];
int shd[MAXP * SN];
uint16_t sai[MAXP * (SN + 1)];
int16_t sxq[MAXP * (SN + 2)], syq[MAXP * (SN + 2)];
int stx[MAXP], sty[MAXP];
int16_t plx[MAXP], ply[MAXP];
uint8_t lcnt[MAXP], lnode[MAXP * 4];
int lborn[MAXP * 4];
uint8_t bact[MAXP * 4], bn[MAXP * 4], bmax[MAXP * 4];
int btx[MAXP * 4], bty[MAXP * 4], bang[MAXP * 4], bacc[MAXP * 4];
uint8_t latN[MAXP], latAt[MAXP * 3];

// ---- helpers -------------------------------------------------------------------

static inline int rmod(int n) { return (int)(esp_random() % (uint32_t)n); }
static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }

static int isqrt(int n) {
  uint32_t v = (uint32_t)n, r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return (int)r;
}

static int ss(int e0, int e1, int x) {
  const int t = clampi((x - e0) * 256 / (e1 - e0), 0, 256);
  return (t * t * (768 - 2 * t)) >> 16;
}

static uint32_t hash2(int a, int b) {
  uint32_t h = (((uint32_t)a ^ 0x9e3779b1u) * 0x85ebca6bu) ^ (((uint32_t)b + 0x7f4a7c15u) * 0xc2b2ae35u);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return h;
}

static int vnoise(int x, int y, int cw, int ch, int sd) {
  const int ix = x / cw, iy = y / ch;
  int fx = ((x % cw) * 256) / cw, fy = ((y % ch) * 256) / ch;
  fx = (fx * fx * (768 - 2 * fx)) >> 16;
  fy = (fy * fy * (768 - 2 * fy)) >> 16;
  const int a = (int)(hash2(ix + sd, iy) & 255), b = (int)(hash2(ix + 1 + sd, iy) & 255);
  const int c = (int)(hash2(ix + sd, iy + 1) & 255), d = (int)(hash2(ix + 1 + sd, iy + 1) & 255);
  const int top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

// piecewise-linear colour stops: {position, r, g, b}
static void ramp(uint8_t* out, int n, const int (*stops)[4], int ns) {
  for (int i = 0; i < n; i++) {
    int s = 0;
    while (s < ns - 2 && i > stops[s + 1][0]) s++;
    const int* a = stops[s];
    const int* b = stops[s + 1];
    const int span = b[0] - a[0];
    const int d = clampi(i - a[0], 0, span);
    for (int c = 0; c < 3; c++) out[i * 3 + c] = (uint8_t)(a[c + 1] + ((b[c + 1] - a[c + 1]) * d / span));
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int h = i & 511, t = (h * (512 - h)) >> 2;
    const int y = t + ((((t * (t - 16384)) >> 14) * 3686) >> 14);
    SIN[i] = (int16_t)(i < 512 ? y : -y);
  }
  {
    static const int S0[4][4] = {{0, 20, 12, 46}, {20, 44, 24, 78}, {36, 92, 46, 90}, {45, 112, 58, 90}};
    ramp(SKY, 46, S0, 4);
    static const int S1[6][4] = {{0, 14, 9, 8}, {60, 34, 22, 17}, {90, 52, 34, 24}, {130, 84, 57, 34}, {190, 130, 95, 50}, {255, 178, 140, 72}};
    ramp(SOILC, 256, S1, 6);
    static const int S2[5][4] = {{0, 176, 212, 150}, {40, 64, 152, 72}, {100, 36, 128, 52}, {200, 96, 190, 60}, {255, 168, 232, 84}};
    ramp(SHC, 256, S2, 5);
  }
  for (int i = 0; i < 256; i++) {
    const int e = ((256 - i) * (256 - i)) >> 8, e2 = (e * e) >> 8, c = (e2 * e) >> 8;
    int v = ((e2 * 230) >> 8) + ((e * 50) >> 8) + ((c * 80) >> 8);
    GLOW[i * 3] = (uint8_t)(v > 255 ? 255 : v);
    v = ((e2 * 120) >> 8) + ((e * 16) >> 8) + ((c * 110) >> 8);
    GLOW[i * 3 + 1] = (uint8_t)(v > 255 ? 255 : v);
    v = ((e2 * 28) >> 8) + ((e * 10) >> 8) + ((c * 90) >> 8);
    GLOW[i * 3 + 2] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int m = 0; m < 256; m++) {
    WA[m] = (uint8_t)((ss(8, 170, m) * 210) >> 8);
    WCOL[m * 3] = (uint8_t)(8 + ((m * 70) >> 8));
    WCOL[m * 3 + 1] = (uint8_t)(64 + ((m * 140) >> 8));
    WCOL[m * 3 + 2] = (uint8_t)(84 + ((m * 120) >> 8));
  }
  for (int d = 0; d < SN + 2; d++) FLEX[d] = (int16_t)(d <= 1 ? 256 : (d >= 16 ? 38 : 38 + (218 * (16 - d) / 15)));
  for (int x = 0; x < W; x++) SURFROW[x] = (int16_t)(SURF + (((SIN[(x * 13 + 100) & 1023] * 2 + SIN[(x * 5 + 300) & 1023]) * 3) >> 16));
  if (!SOIL) SOIL = (uint8_t*)PFMem::alloc(W * H);
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!rnx) rnx = (uint16_t*)PFMem::alloc(MAXP * NR * 2);
  if (!rny) rny = (uint16_t*)PFMem::alloc(MAXP * NR * 2);
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int dep = y - SURFROW[x];
      SOIL[y * W + x] = 0;
      if (dep < 0) continue;
      int v = 100 + (((vnoise(x + 40, y + 40, 7, 5, 11) - 128) * 40) >> 8) + (((vnoise(x + 40, y + 40, 3, 3, 23) - 128) * 24) >> 8) - ((dep * 22) >> 8);
      const int warp = SIN[(x * 11 + 70) & 1023] >> 11;
      const int band = SIN[(((y + warp) * 61) + 30) & 1023];
      if (band > 12000) v += ((band - 12000) * 22) >> 12;
      if (dep < 2) v += 26 - dep * 10;
      if (((hash2(x * 7 + 3, y * 13 + 5) >> 8) & 255) > 250) v += 38;
      SOIL[y * W + x] = (uint8_t)clampi(v, 0, 255);
    }
  // the world starts empty; the first update fills it
  ready = false;
  pre = false;
  acc = 0;
  tickN = 0;
  sowWait = 0;
  for (int i = 0; i < GN; i++) M[i] = 0;
  for (int i = 0; i < CN; i++) {
    S[i] = 0;
    A[i] = 0;
  }
  for (int i = 0; i < MAXP; i++) {
    act[i] = 0;
    shade[i] = 0;
    sn[i] = 0;
    sgrow[i] = 0;
    lcnt[i] = 0;
  }
  for (int i = 0; i < MAXP * 4; i++) {
    bact[i] = 0;
    bn[i] = 0;
  }
}

// ---- the world -----------------------------------------------------------------

static void placePocket(int k) {
  int bestD = -1, qx = 0, qy = 0;
  for (int t = 0; t < 6; t++) {
    const int cx = 8 + rmod(48);
    const int cy = SURF + 16 + rmod(60);
    int d = 1 << 20;
    for (int j = 0; j < NPK; j++) {
      if (j == k) continue;
      const int dx = cx - pcx[j], dy = (cy - pcy[j]) * 2;
      const int e = dx * dx + dy * dy;
      if (e < d) d = e;
    }
    if (d > bestD) {
      bestD = d;
      qx = cx;
      qy = cy;
    }
  }
  pcx[k] = qx;
  pcy[k] = qy;
  prx[k] = 6 + rmod(6);
  pry[k] = 3 + rmod(3);
}

// every 8 ticks: the pockets live, the moisture follows them, spreads, and the coarse field the roots sense is rebuilt
static void fieldStep(bool fill) {
  for (int k = 0; k < NPK; k++) {
    const int ph = pph[k];
    if (ph == 0) {
      pstr[k] += 1166;
      if (pstr[k] >= 65280) {
        pstr[k] = 65280;
        pph[k] = 1;
        pt[k] = 0;
        pdur[k] = (50 + rmod(130)) * 32;
      }
    } else if (ph == 1) {
      pt[k] += 8;
      if (pt[k] >= pdur[k]) pph[k] = 2;
    } else {
      pstr[k] -= 1166;
      if (pstr[k] <= 0) {
        pstr[k] = 0;
        placePocket(k);
        pph[k] = 0;
      }
    }
  }
  for (int cy = 0; cy < GH; cy++)
    for (int cx = 0; cx < GW; cx++) {
      const int px = cx * 2 + 1, py = SURF + cy * 2 + 1;
      int T = 0;
      for (int k = 0; k < NPK; k++) {
        const int dx = px - pcx[k], dy = py - pcy[k];
        const int rx = prx[k], ry = pry[k];
        if (dx > rx || dx < -rx || dy > ry || dy < -ry) continue;
        const int q = 256 - (dx * dx * 256 / (rx * rx)) - (dy * dy * 256 / (ry * ry));
        if (q <= 0) continue;
        const int v = (q * pstr[k]) >> 16;
        if (v > T) T = v;
      }
      const int i = cy * GW + cx, T16 = T << 4, d = T16 - M[i];
      if (fill) M[i] = (int16_t)T16;
      else if (d > 0) M[i] = (int16_t)(M[i] + (d + 63) / 64);
      else if (d < 0) M[i] = (int16_t)(M[i] - (-d + 31) / 32);
    }
  if (!fill) {
    for (int cy = 0; cy < GH; cy++)
      for (int cx = 0; cx < GW; cx++) {
        const int i = cy * GW + cx, m = M[i];
        const int a = cx > 0 ? M[i - 1] : m, b = cx < GW - 1 ? M[i + 1] : m, c = cy > 0 ? M[i - GW] : m, e = cy < GH - 1 ? M[i + GW] : m;
        const int v = m + ((a + b + c + e - 4 * m + 64) >> 7);
        M[i] = (int16_t)(v < 0 ? 0 : v);
      }
  }
  for (int cy = 0; cy < CH; cy++)
    for (int cx = 0; cx < CW; cx++) {
      int s = 0;
      for (int j = 0; j < 4; j++)
        for (int i = 0; i < 4; i++) s += M[(cy * 4 + j) * GW + cx * 4 + i];
      S[cy * CW + cx] = (int16_t)(s >> 4);
    }
  for (int pass = 0; pass < 8; pass++) {
    for (int cy = 0; cy < CH; cy++)
      for (int cx = 0; cx < CW; cx++) {
        const int i = cy * CW + cx, m = S[i];
        const int a = cx > 0 ? S[i - 1] : m, b = cx < CW - 1 ? S[i + 1] : m, c = cy > 0 ? S[i - CW] : m, e = cy < CH - 1 ? S[i + CW] : m;
        A[i] = (int16_t)((m * 4 + a + b + c + e) >> 3);
      }
    for (int i = 0; i < CN; i++) S[i] = A[i];
  }
}

static void initWorld() {
  for (int i = 0; i < NST; i++) {
    int x = 0, y = 0;
    for (int t = 0; t < 8; t++) {
      x = 6 + rmod(52);
      y = SURF + 10 + rmod(74);
      bool ok = true;
      for (int j = 0; j < i; j++) {
        const int dx = x - (scx[j] >> 8), dy = y - (scy[j] >> 8);
        if (dx * dx + dy * dy < 400) ok = false;
      }
      if (ok) break;
    }
    scx[i] = x * 256 + 128;
    scy[i] = y * 256 + 128;
    srad[i] = 480 + rmod(400);
  }
  for (int k = 0; k < NPK; k++) {
    pcx[k] = -100;
    pcy[k] = -100;
  }
  for (int k = 0; k < NPK; k++) {
    placePocket(k);
    pph[k] = 1;
    pstr[k] = 65280;
    pdur[k] = (50 + rmod(130)) * 32;
    pt[k] = rmod(pdur[k]);
  }
  fieldStep(true);
}

// the coarse moisture at a point (Q10 LED), Q4
static int sampS(int x, int y) {
  const int gx = ((x >> 2) - 1024) >> 3, gy = ((y >> 2) - SURF * 256 - 1024) >> 3;
  const int cx = gx >> 8, fx = gx & 255, cy = gy >> 8, fy = gy & 255;
  const int x0 = clampi(cx, 0, CW - 1), x1 = clampi(cx + 1, 0, CW - 1), y0 = clampi(cy, 0, CH - 1), y1 = clampi(cy + 1, 0, CH - 1);
  const int a = S[y0 * CW + x0], b = S[y0 * CW + x1], c = S[y1 * CW + x0], d = S[y1 * CW + x1];
  const int top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

static void drinkAt(int x, int y, int dr) {
  const int cx = x >> 11, cy = ((y >> 10) - SURF) >> 1;
  if (cx < 0 || cx >= GW || cy < 0 || cy >= GH) return;
  const int i = cy * GW + cx, h = dr >> 1;
  M[i] = (int16_t)(M[i] > dr ? M[i] - dr : 0);
  if (cx > 0) M[i - 1] = (int16_t)(M[i - 1] > h ? M[i - 1] - h : 0);
  if (cx < GW - 1) M[i + 1] = (int16_t)(M[i + 1] > h ? M[i + 1] - h : 0);
  if (cy > 0) M[i - GW] = (int16_t)(M[i - GW] > h ? M[i - GW] - h : 0);
  if (cy < GH - 1) M[i + GW] = (int16_t)(M[i + GW] > h ? M[i + GW] - h : 0);
}

// ---- plants --------------------------------------------------------------------

static void sow() {
  int p = -1;
  for (int i = 0; i < MAXP; i++)
    if (!act[i]) {
      p = i;
      break;
    }
  if (p < 0) return;
  int bestD = -1, x0 = 0;
  for (int t = 0; t < 5; t++) {
    const int x = 3 * 256 + rmod(58 * 256);
    int d = 1 << 20;
    for (int j = 0; j < MAXP; j++) {
      if (!act[j]) continue;
      int e = bx[j] - x;
      if (e < 0) e = -e;
      if (e < d) d = e;
    }
    if (d > bestD) {
      bestD = d;
      x0 = x;
    }
  }
  const int row = SURFROW[x0 >> 8];
  bx[p] = x0;
  by[p] = row * 256;
  act[p] = 1;
  age[p] = 0;
  phs[p] = 0;
  tg[p] = (60 + rmod(40)) * 32;
  ts[p] = (25 + rmod(90)) * 32;
  tw[p] = (22 + rmod(20)) * 32;
  nrr[p] = (uint32_t)(22 + rmod(25)) << 18;
  nphr[p] = esp_random();
  nrs[p] = (uint32_t)(22 + rmod(25)) << 18;
  nphs[p] = esp_random();
  side[p] = (esp_random() & 1) ? 1 : -1;
  shade[p] = 0;
  const int sg = 14 + rmod(7);
  stgt[p] = (uint8_t)sg;
  c0[p] = (uint8_t)((sg * 5) >> 4);
  sn[p] = 0;
  sgrow[p] = 1;
  sh[p] = (512 + (rmod(64) - 32)) * 256;
  sfrac[p] = 0;
  lcnt[p] = 0;
  stx[p] = x0 * 4;
  sty[p] = row * 1024;
  sxq[p * (SN + 2)] = (int16_t)x0;
  syq[p * (SN + 2)] = (int16_t)(row * 256);
  plx[p] = 0;
  ply[p] = -16384;
  for (int b = 0; b < 4; b++) {
    bact[p * 4 + b] = 0;
    bn[p * 4 + b] = 0;
  }
  const int bi = p * 4;
  bact[bi] = 1;
  bn[bi] = 1;
  bmax[bi] = (uint8_t)(36 + rmod(9));
  btx[bi] = x0 * 4;
  bty[bi] = (row + 1) * 1024;
  bang[bi] = (rmod(100) - 50) * 256;
  bacc[bi] = 0;
  rnx[p * NR] = (uint16_t)x0;
  rny[p * NR] = (uint16_t)((row + 1) * 256);
  latN[p] = 0;
  latAt[p * 3] = (uint8_t)(7 + rmod(3));
  latAt[p * 3 + 1] = (uint8_t)(13 + rmod(3));
  latAt[p * 3 + 2] = (uint8_t)(19 + rmod(3));
}

static void spawnLat(int p) {
  const int k = latN[p], b = k + 1, bi = p * 4 + b, mi = p * 4;
  const int tx = btx[mi], ty = bty[mi];
  const int diff = sampS(tx + 10240, ty) - sampS(tx - 10240, ty);
  int dir;
  if (diff > 64) dir = 1;
  else if (diff < -64) dir = -1;
  else dir = (esp_random() & 1) ? 1 : -1;
  latN[p] = (uint8_t)(k + 1);
  bact[bi] = 1;
  bn[bi] = 1;
  bmax[bi] = (uint8_t)(7 + rmod(10) + (th >> 7));
  btx[bi] = tx;
  bty[bi] = ty;
  bang[bi] = (bang[mi] + dir * (150 + rmod(60)) * 256) & 0x3ffff;
  bacc[bi] = 0;
  rnx[p * NR + BOFF[b]] = (uint16_t)(tx >> 2);
  rny[p * NR + BOFF[b]] = (uint16_t)(ty >> 2);
}

static void rootTip(int p, int b) {
  const int bi = p * 4 + b;
  int tx = btx[bi], ty = bty[bi], a = bang[bi];
  const int n0 = bn[bi], bm = bmax[bi];
  int ai = (a >> 8) & 1023;
  const int hx = SIN[ai], hy = SIN[(ai + 256) & 1023];
  const int gr = b == 0 ? kGR : (kGR * 140) >> 8;
  int da = -((gr * hx) >> 14);
  if (th > 0) {
    const int gx = sampS(tx + 3072, ty) - sampS(tx - 3072, ty);
    const int gy = sampS(tx, ty + 3072) - sampS(tx, ty - 3072);
    int cr = (gx * hy - gy * hx) >> 14;
    cr = clampi(cr, -512, 512);
    da += (kHT * cr) >> 9;
  }
  da += (112 * SIN[((nphr[p] + (uint32_t)b * 0x55555555u) >> 22) & 1023]) >> 14;
  for (int i = 0; i < NST; i++) {
    const int ri = srad[i] + 1024;
    const int dx = (tx >> 2) - scx[i], dy = (ty >> 2) - scy[i];
    if (dx > ri || dx < -ri || dy > ri || dy < -ri) continue;
    const int d2 = dx * dx + dy * dy;
    if (d2 >= ri * ri) continue;
    int dist = isqrt(d2);
    if (dist < 1) dist = 1;
    if (((dx * hx + dy * hy) >> 14) < 0) {
      const int w = (ri - dist) >> 2;
      da += ((dx * hy - dy * hx) >> 14) >= 0 ? (1760 * w) >> 8 : -((1760 * w) >> 8);
    }
    const int rr = srad[i] + 96;
    if (dist < rr) {
      tx = (scx[i] + (dx * rr / dist)) * 4;
      ty = (scy[i] + (dy * rr / dist)) * 4;
    }
  }
  a = (a + da) & 0x3ffff;
  ai = (a >> 8) & 1023;
  int sp = b == 0 ? 52 : 40;
  sp = (sp * (256 - (n0 * 80 / bm))) >> 8;
  const int wet = sampS(tx, ty) >> 4;
  sp = (sp * (256 - ((wet * 140) >> 8))) >> 8;
  tx += (SIN[ai] * sp) >> 14;
  ty += (SIN[(ai + 256) & 1023] * sp) >> 14;
  const int top = (SURFROW[clampi(tx >> 10, 0, W - 1)] + 2) * 1024;
  if (ty < top) {
    ty = top;
    if (SIN[(ai + 256) & 1023] < 0) a = (131072 - a) & 0x3ffff;
  }
  if (tx < 1536) {
    tx = 1536;
    if (SIN[ai] < 0) a = (262144 - a) & 0x3ffff;
  } else if (tx > 62464) {
    tx = 62464;
    if (SIN[ai] > 0) a = (262144 - a) & 0x3ffff;
  }
  btx[bi] = tx;
  bty[bi] = ty;
  bang[bi] = a;
  int ac = bacc[bi] + sp;
  if (ac >= DSQ) {
    ac -= DSQ;
    const int n = n0;
    rnx[p * NR + BOFF[b] + n] = (uint16_t)(tx >> 2);
    rny[p * NR + BOFF[b] + n] = (uint16_t)(ty >> 2);
    bn[bi] = (uint8_t)(n + 1);
    if (n + 1 >= bm || n + 1 >= BCAP[b] || ty > 126 * 1024) bact[bi] = 2;
    if (b == 0 && latN[p] < 1 + (th >= 256 ? 1 : 0) + (th >= 640 ? 1 : 0) && n + 1 == latAt[p * 3 + latN[p]]) spawnLat(p);
  }
  bacc[bi] = ac;
}

static inline int witherQ(int p) {
  if (act[p] != 3) return 0;
  const int w = (phs[p] * 256) / tw[p];
  return w > 256 ? 256 : w;
}

// the shoot: flex every segment, grow the tip, then lay the segments out from the base
static void shootStep(int p, bool grow) {
  const int base = p * SN;
  int n = sn[p];
  const int lx = plx[p], ly = ply[p];
  const int lf = 256 - shade[p];
  for (int i = 0; i < n; i++) {
    const int a = shd[base + i], ai = (a >> 8) & 1023;
    const int hx = SIN[ai], hy = SIN[(ai + 256) & 1023];
    const int ca = (lx * hy - ly * hx) >> 14;
    const int d = n - i;
    const int f = FLEX[d];
    const int da = ((-((kGS * SIN[(ai - 512) & 1023]) >> 14) + ((((380 * ca) >> 14) * lf) >> 8)) * f) >> 8;
    shd[base + i] = (a + da) & 0x3ffff;
  }
  nphs[p] = nphs[p] + nrs[p];
  if (grow && sgrow[p]) {
    const int a = sh[p], ai = (a >> 8) & 1023;
    const int hx = SIN[ai], hy = SIN[(ai + 256) & 1023];
    const int ca = (lx * hy - ly * hx) >> 14;
    const int da = -((kGS * SIN[(ai - 512) & 1023]) >> 14) + ((((380 * ca) >> 14) * lf) >> 8) + ((64 * SIN[nphs[p] >> 22]) >> 14);
    sh[p] = (a + da) & 0x3ffff;
    if (phs[p] > 96) {
      int sp = 26;
      sp = (sp * (256 - (n * 100 / stgt[p]))) >> 8;
      sp = (sp * (256 + (shade[p] >> 1))) >> 8;
      int f = sfrac[p] + sp;
      if (f >= DSQ) {
        f -= DSQ;
        shd[base + n] = sh[p];
        n++;
        sn[p] = (uint8_t)n;
        if (n == c0[p] || (n > c0[p] && (n - c0[p]) % 4 == 0 && lcnt[p] < 3 && n <= stgt[p] - 2)) {
          const int j = lcnt[p];
          lnode[p * 4 + j] = (uint8_t)n;
          lborn[p * 4 + j] = tickN;
          lcnt[p] = (uint8_t)(j + 1);
        }
        if (n >= stgt[p]) {
          sgrow[p] = 0;
          f = 0;
        }
      }
      sfrac[p] = f;
    }
  }
  int x = bx[p] * 4, y = by[p] * 4;
  const int o = p * (SN + 2);
  const int wq = witherQ(p);
  const int stg = stgt[p], sd = side[p];
  sxq[o] = (int16_t)(x >> 2);
  syq[o] = (int16_t)(y >> 2);
  for (int i = 0; i < n; i++) {
    int a = shd[base + i];
    if (wq > 0) {
      const int t = ((i + 1) * 256) / stg, t2 = (t * t) >> 8;
      a += sd * (((t2 * wq) >> 8) * 330);
    }
    const int ai = (a >> 8) & 1023;
    sai[p * (SN + 1) + i] = (uint16_t)ai;
    x += (SIN[ai] * DSQ) >> 14;
    y += (SIN[(ai + 256) & 1023] * DSQ) >> 14;
    sxq[o + i + 1] = (int16_t)(x >> 2);
    syq[o + i + 1] = (int16_t)(y >> 2);
  }
  int a = sh[p];
  if (wq > 0) {
    const int t = ((n + 1) * 256) / stg, t2 = (t * t) >> 8;
    a += sd * (((t2 * wq) >> 8) * 330);
  }
  const int ai = (a >> 8) & 1023;
  sai[p * (SN + 1) + n] = (uint16_t)ai;
  if (sgrow[p]) {
    x += (SIN[ai] * sfrac[p]) >> 14;
    y += (SIN[(ai + 256) & 1023] * sfrac[p]) >> 14;
  }
  stx[p] = x;
  sty[p] = y;
  const int dx = lampX - (bx[p] >> 4), dy = lampY - (by[p] >> 4);
  int len = isqrt(dx * dx + dy * dy);
  if (len < 1) len = 1;
  plx[p] = (int16_t)((dx * 16384) / len);
  ply[p] = (int16_t)((dy * 16384) / len);
}

static void stepPlant(int p) {
  const int a = act[p];
  age[p]++;
  phs[p]++;
  if (a == 1) {
    nphr[p] += nrr[p];
    int live = 0;
    for (int b = 0; b < 4; b++) {
      const int bi = p * 4 + b;
      if (bact[bi] == 1) {
        rootTip(p, b);
        live++;
      }
      if (bact[bi] && th > 0) drinkAt(btx[bi], bty[bi], drinkQ);
    }
    shootStep(p, true);
    if ((live == 0 && !sgrow[p]) || phs[p] >= tg[p]) {
      act[p] = 2;
      phs[p] = 0;
      for (int b = 0; b < 4; b++)
        if (bact[p * 4 + b] == 1) bact[p * 4 + b] = 2;
      sgrow[p] = 0;
    }
  } else if (a == 2) {
    for (int b = 0; b < 4; b++) {
      const int bi = p * 4 + b;
      if (bact[bi] && th > 0) drinkAt(btx[bi], bty[bi], drinkQ);
    }
    shootStep(p, false);
    if (phs[p] >= ts[p]) {
      act[p] = 3;
      phs[p] = 0;
    }
  } else {
    shootStep(p, false);
    if (phs[p] >= tw[p]) act[p] = 0;
  }
}

static void tickWorld() {
  tickN++;
  for (int p = 0; p < MAXP; p++)
    if (act[p]) stepPlant(p);
  if ((tickN & 7) == 0) fieldStep(false);
  if ((tickN & 7) == 4) {
    for (int p = 0; p < MAXP; p++) {
      if (!act[p]) continue;
      int s = 0;
      for (int q = 0; q < MAXP; q++) {
        if (q == p || !act[q] || sty[p] - sty[q] < 4096) continue;
        int dx = stx[p] - stx[q];
        if (dx < 0) dx = -dx;
        if (dx < 10240) s += ((10240 - dx) * 26) >> 10;
      }
      shade[p] = (int16_t)(s > 150 ? 150 : s);
    }
  }
  int alive = 0;
  for (int p = 0; p < MAXP; p++)
    if (act[p]) alive++;
  if (sowWait > 0) {
    sowWait--;
  } else if (alive < nTarget && !pre) {
    sow();
    sowWait = (1 + rmod(4)) * 32;
  }
  if ((tickN & 31) == 0 && alive > nTarget) {
    int o = -1, oa = -1;
    for (int p = 0; p < MAXP; p++)
      if (act[p] == 2 && age[p] > oa) {
        oa = age[p];
        o = p;
      }
    if (o >= 0) {
      act[o] = 3;
      phs[o] = 0;
    }
  }
}

static void setKnobs() {
  lq = clampi(PFMath::ifloor(lamp * 1024.0f + 0.5f), -1024, 1024);
  th = clampi(PFMath::ifloor(thirst * 256.0f + 0.5f), 0, 1024);
  const int gv = clampi(PFMath::ifloor(gravity * 256.0f + 0.5f), -256, 256);
  gq = gv < 0 ? (410 * (256 + gv)) >> 8 : 410 + ((358 * gv) >> 8);
  uq = clampi(PFMath::ifloor((seeds + 1.0f) * 512.0f + 0.5f), 0, 1024);
  const int ti = (lq * 199) >> 10;
  const int sw = SIN[ti & 1023], cs = SIN[(ti + 256) & 1023];
  lampX = 512 + ((496 * sw) >> 14);
  lampY = 640 - ((544 * cs) >> 14);
  const int al = lq < 0 ? -lq : lq;
  const int R = 26 + ((8 * al) >> 10);
  sinv = (65536 * 256) / (R * R);
  kGR = (288 * gq) >> 8;
  kGS = (288 * gq) >> 8;
  kHT = (640 * th) >> 8;
  drinkQ = (th * th * 3) >> 16;
  const int u2 = (uq * uq) >> 10, u3 = (u2 * uq) >> 10;
  nTarget = 4 + ((14 * ((u2 + u3) >> 1) + 512) >> 10);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lamp, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &thirst, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gravity, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &seeds, -1.0f, 1.0f, 2.0f / 48.0f);
  setKnobs();
  if (!ready) {
    ready = true;
    initWorld();
    for (int i = 0; i < PRE_TICKS; i++) {
      pre = i < PRE_SPAN;
      if (pre) {
        int alive = 0;
        for (int p = 0; p < MAXP; p++)
          if (act[p]) alive++;
        if (alive < nTarget && (int)(esp_random() % (uint32_t)PRE_SPAN) < nTarget) sow();
      }
      tickWorld();
    }
    pre = false;
  }
  acc += (int32_t)(dt * 1000000.0f + 0.5f);
  int n = 0;
  while (acc >= TICK_US && n < 6) {
    tickWorld();
    acc -= TICK_US;
    n++;
  }
  if (acc > TICK_US) acc = TICK_US;
}

// ---- drawing -------------------------------------------------------------------

// a thick segment, a b in Q8 LED, rad Q8, al 0..256; the far end is rounded when cap is set
static void seg(int ax, int ay, int bx_, int by_, int rad, int cr, int cg, int cb, int al, bool cap) {
  const int ux = bx_ - ax, uy = by_ - ay;
  const int au = ux < 0 ? -ux : ux, av = uy < 0 ? -uy : uy;
  int len = au > av ? au + ((av * 3) >> 3) : av + ((au * 3) >> 3);
  int nx = 0, ny = 4096;
  if (len > 0) {
    len = (len + (ux * ux + uy * uy) / len) >> 1;
    const int inv = 16777216 / len;
    nx = (ux * inv) >> 12;
    ny = (uy * inv) >> 12;
  }
  const int ext = rad + 128;
  const int cx = bx_ + (cap ? (nx * ext) >> 12 : 0), cy = by_ + (cap ? (ny * ext) >> 12 : 0);
  const int ex = (ny < 0 ? -ny : ny) * ext, ey = (nx < 0 ? -nx : nx) * ext;
  int x0 = ((ax < cx ? ax : cx) - (ex >> 12) - 3) >> 8, x1 = ((ax > cx ? ax : cx) + (ex >> 12) + 3) >> 8;
  int y0 = ((ay < cy ? ay : cy) - (ey >> 12) - 3) >> 8, y1 = ((ay > cy ? ay : cy) + (ey >> 12) + 3) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (int py = y0; py <= y1; py++) {
    const int wy = py * 256 + 128 - ay;
    for (int px = x0; px <= x1; px++) {
      const int wx = px * 256 + 128 - ax;
      const int along = (wx * nx + wy * ny) >> 12;
      if (along < 0) continue;
      int lat = (wx * ny - wy * nx) >> 12;
      if (lat < 0) lat = -lat;
      int d = lat;
      if (along > len) {
        if (!cap) continue;
        const int e = along - len;
        d = e > lat ? e + ((lat * 3) >> 3) : lat + ((e * 3) >> 3);
      }
      int c = rad + 128 - d;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      c = (c * al) >> 8;
      uint8_t* o = fb + (py * W + px) * 3;
      o[0] = (uint8_t)(o[0] + (((cr - o[0]) * c) >> 8));
      o[1] = (uint8_t)(o[1] + (((cg - o[1]) * c) >> 8));
      o[2] = (uint8_t)(o[2] + (((cb - o[2]) * c) >> 8));
    }
  }
}

// a leaf: centre Q8, unit direction Q14, half length and half width Q8, two tones for its two sides
static void leaf(int cx, int cy, int dx, int dy, int La, int Wb, RGB c1, RGB c2, int al) {
  if (La < 64) La = 64;
  const int ext = (La > Wb ? La : Wb) + 128;
  const int invL = (256 << 16) / La;
  const int adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
  int hx = ((adx * La + ady * (Wb + 128)) >> 14) + 3, hy = ((ady * La + adx * (Wb + 128)) >> 14) + 3;
  if (hx > ext) hx = ext;
  if (hy > ext) hy = ext;
  int x0 = (cx - hx) >> 8, x1 = (cx + hx) >> 8, y0 = (cy - hy) >> 8, y1 = (cy + hy) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  for (int py = y0; py <= y1; py++) {
    const int wy = py * 256 + 128 - cy;
    for (int px = x0; px <= x1; px++) {
      const int wx = px * 256 + 128 - cx;
      int along = (wx * dx + wy * dy) >> 14;
      const int lat = (wx * dy - wy * dx) >> 14;
      if (along < 0) along = -along;
      const int u = (along * invL) >> 16;
      if (u > 256) continue;
      const int hw = (Wb * (65536 - u * u)) >> 16;
      int c = hw + 128 - (lat < 0 ? -lat : lat);
      if (c <= 0) continue;
      if (c > 256) c = 256;
      c = (c * al) >> 8;
      uint8_t* o = fb + (py * W + px) * 3;
      const RGB k = lat < 0 ? c1 : c2;
      o[0] = (uint8_t)(o[0] + (((k.r - o[0]) * c) >> 8));
      o[1] = (uint8_t)(o[1] + (((k.g - o[1]) * c) >> 8));
      o[2] = (uint8_t)(o[2] + (((k.b - o[2]) * c) >> 8));
    }
  }
}

static void scene() {
  const int lx = lampX, ly = lampY;
  for (int y = 0; y < H; y++) {
    const int gy = (2 * (y - SURF) - 1) * 64;
    const int cy0 = gy >> 8, fy = gy & 255;
    const int r0 = clampi(cy0, 0, GH - 1) * GW, r1 = clampi(cy0 + 1, 0, GH - 1) * GW;
    for (int x = 0; x < W; x++) {
      uint8_t* o = fb + (y * W + x) * 3;
      const int dxq = x * 16 + 8 - lx, dyq = y * 16 + 8 - ly;
      const int d2 = dxq * dxq + dyq * dyq;
      const int gi = ((d2 >> 8) * sinv) >> 16;
      if (y < SURFROW[x]) {
        int r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
        if (gi < 255) {
          r += GLOW[gi * 3];
          g += GLOW[gi * 3 + 1];
          b += GLOW[gi * 3 + 2];
        }
        if (d2 < 1024) {
          r = 255;
          g = 244;
          b = 214;
        } else if (d2 < 1936) {
          r = (r + 255) >> 1;
          g = (g + 244) >> 1;
          b = (b + 214) >> 1;
        }
        o[0] = (uint8_t)(r > 255 ? 255 : r);
        o[1] = (uint8_t)(g > 255 ? 255 : g);
        o[2] = (uint8_t)(b > 255 ? 255 : b);
      } else {
        const int lv = SOIL[y * W + x] * 3;
        int r = SOILC[lv], g = SOILC[lv + 1], b = SOILC[lv + 2];
        const int gx = (2 * x - 1) * 64;
        const int cx0 = gx >> 8, fx = gx & 255;
        const int cc0 = clampi(cx0, 0, GW - 1), cc1 = clampi(cx0 + 1, 0, GW - 1);
        const int a = M[r0 + cc0], bq = M[r0 + cc1], c = M[r1 + cc0], d = M[r1 + cc1];
        if ((a | bq | c | d) >= 128) {
          const int top = a + (((bq - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
          const int m = (top + (((bot - top) * fy) >> 8)) >> 4;
          const int wa = WA[m];
          r += ((WCOL[m * 3] - r) * wa) >> 8;
          g += ((WCOL[m * 3 + 1] - g) * wa) >> 8;
          b += ((WCOL[m * 3 + 2] - b) * wa) >> 8;
        }
        const int dep = y - SURFROW[x];
        if (dep < 4 && gi < 255) {
          const int k = (4 - dep) * 44;
          r += (GLOW[gi * 3] * k) >> 10;
          g += (GLOW[gi * 3 + 1] * k) >> 10;
          b += (GLOW[gi * 3 + 2] * k) >> 10;
        }
        o[0] = (uint8_t)(r > 255 ? 255 : r);
        o[1] = (uint8_t)(g > 255 ? 255 : g);
        o[2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  for (int i = 0; i < NST; i++) {
    const int cx = scx[i], cy = scy[i], R = srad[i];
    const int ext = R + 128;
    const int x0 = (cx - ext) >> 8 > 0 ? (cx - ext) >> 8 : 0, x1 = (cx + ext) >> 8 < W - 1 ? (cx + ext) >> 8 : W - 1;
    const int y0 = (cy - ext) >> 8 > 0 ? (cy - ext) >> 8 : 0, y1 = (cy + ext) >> 8 < H - 1 ? (cy + ext) >> 8 : H - 1;
    for (int py = y0; py <= y1; py++)
      for (int px = x0; px <= x1; px++) {
        const int dx = px * 256 + 128 - cx, dy = py * 256 + 128 - cy;
        const int d2 = dx * dx + dy * dy;
        int c = (((R * R - d2) >> 8) * 256 / R) >> 1;
        c += 128;
        if (c <= 0) continue;
        if (c > 256) c = 256;
        const int shn = 150 - (((dx + dy) * 90) / (R * 2));
        uint8_t* o = fb + (py * W + px) * 3;
        const int sr0 = (118 * shn) >> 8, sg0 = (116 * shn) >> 8, sb0 = (124 * shn) >> 8;
        const int sr = sr0 > 255 ? 255 : sr0, sg = sg0 > 255 ? 255 : sg0, sb = sb0 > 255 ? 255 : sb0;
        o[0] = (uint8_t)(o[0] + (((sr - o[0]) * c) >> 8));
        o[1] = (uint8_t)(o[1] + (((sg - o[1]) * c) >> 8));
        o[2] = (uint8_t)(o[2] + (((sb - o[2]) * c) >> 8));
      }
  }
}

static void drawPlants() {
  static const RGB ROOTC = {236, 222, 188}, TIPC = {255, 140, 168};
  // roots
  for (int p = 0; p < MAXP; p++) {
    if (!act[p]) continue;
    const int wq = witherQ(p);
    const int al = clampi((256 - wq) * 3, 0, 256), sm = clampi(wq * 3, 0, 256);
    for (int b = 0; b < 4; b++) {
      const int bi = p * 4 + b;
      if (!bact[bi]) continue;
      const int n = bn[bi], off = p * NR + BOFF[b];
      const int tipx = btx[bi] >> 2, tipy = bty[bi] >> 2;
      for (int i = 0; i < n; i++) {
        const int dtip = n - 1 - i;
        if (dtip >= 6) {
          // two settled nodes of one colour and width go in one stroke
          RGB col = ROOTC;
          if (sm > 0) col = mixc(col, STRAWR, sm);
          seg(rnx[off + i], rny[off + i], rnx[off + i + 2], rny[off + i + 2], b == 0 ? 176 : 150, col.r, col.g, col.b, al, false);
          i++;
          continue;
        }
        const bool last = i == n - 1;
        const int ax = rnx[off + i], ay = rny[off + i];
        const int ex = last ? tipx : rnx[off + i + 1], ey = last ? tipy : rny[off + i + 1];
        const int rcap = b == 0 ? 176 : 150, rt = 110 + dtip * 14;
        const int rad = rcap < rt ? rcap : rt;
        RGB col = ROOTC;
        if (dtip < 3) col = mixc(ROOTC, TIPC, bact[bi] == 1 ? (3 - dtip) * 85 : (3 - dtip) * 30);
        if (sm > 0) col = mixc(col, STRAWR, sm);
        seg(ax, ay, ex, ey, rad, col.r, col.g, col.b, al, last);
      }
    }
  }
  // the seed coat, then the shoots
  for (int p = 0; p < MAXP; p++) {
    if (!act[p]) continue;
    const int wq = witherQ(p);
    const int al = clampi((256 - wq) * 3, 0, 256), sm = clampi(wq * 3, 0, 256);
    const int n = sn[p], o = p * (SN + 2), stg = stgt[p];
    if (age[p] < 320) {
      const int a2 = ((320 - age[p]) * 256) / 320;
      seg(bx[p], by[p] + 90, bx[p], by[p] + 90, 330, 206, 150, 64, a2, true);
    }
    for (int i = 0; i < n || (i == n && sgrow[p] && sfrac[p] > 0); i++) {
      const int ax = sxq[o + i], ay = syq[o + i];
      const int ex = i < n ? sxq[o + i + 1] : stx[p] >> 2, ey = i < n ? syq[o + i + 1] : sty[p] >> 2;
      const int u = clampi(((i + 1) * 255) / stg, 0, 255);
      RGB col = {SHC[u * 3], SHC[u * 3 + 1], SHC[u * 3 + 2]};
      const bool tip = i >= n - 1;
      if (tip && act[p] == 1) {
        const RGB tc = {226, 246, 120};
        col = mixc(col, tc, 190);
      }
      if (sm > 0) col = mixc(col, STRAW, sm);
      const int rad = 190 - ((i * 30) / stg);
      seg(ax, ay, ex, ey, rad, col.r, col.g, col.b, al, i == n || (i == n - 1 && !sgrow[p]));
    }
  }
  // leaves on top
  for (int p = 0; p < MAXP; p++) {
    if (!act[p]) continue;
    const int wq = witherQ(p);
    const int al = clampi((256 - wq) * 3, 0, 256), sm = clampi(wq * 3, 0, 256);
    const int o = p * (SN + 2);
    for (int j = 0; j < lcnt[p]; j++) {
      const int node = lnode[p * 4 + j];
      const int lage = tickN - lborn[p * 4 + j];
      const int f = clampi((lage * 256) / 320, 24, 256);
      const int shr = (f * (256 - (wq >> 2))) >> 8;
      const int La = (LLEN[j] * shr) >> 8, Wb = (LWID[j] * shr) >> 8;
      const int ai = sai[p * (SN + 1) + node - 1];
      const int open = 64 + ((f * (j == 0 ? 100 : 90)) >> 8) + ((wq * 140) >> 8);
      const int lit = plx[p], lity = ply[p];
      const int ya = clampi((lage * 256) / 640, 0, 256);
      const RGB fresh = j == 0 ? RGB{150, 214, 78} : RGB{168, 226, 88};
      const RGB deep = j == 0 ? RGB{92, 176, 66} : RGB{40, 138, 56};
      for (int s = -1; s <= 1; s += 2) {
        const int li = (ai + s * open) & 1023;
        const int dx = SIN[li], dy = SIN[(li + 256) & 1023];
        const int ex = sxq[o + node], ey = syq[o + node];
        const int cx = ex + ((dx * La) >> 14), cy = ey + ((dy * La) >> 14);
        int shine = 210 + (((dx * lit + dy * lity) >> 14) >> 6);
        shine = clampi(shine, 92, 300);
        RGB c = mixc(fresh, deep, ya);
        c.r = (c.r * shine) >> 8;
        c.g = (c.g * shine) >> 8;
        c.b = (c.b * shine) >> 8;
        if (c.r > 255) c.r = 255;
        if (c.g > 255) c.g = 255;
        if (c.b > 255) c.b = 255;
        if (sm > 0) c = mixc(c, STRAW, sm);
        RGB k1 = {(c.r * 300) >> 8, (c.g * 300) >> 8, (c.b * 300) >> 8};
        if (k1.r > 255) k1.r = 255;
        if (k1.g > 255) k1.g = 255;
        if (k1.b > 255) k1.b = 255;
        const RGB k2 = {(c.r * 214) >> 8, (c.g * 214) >> 8, (c.b * 214) >> 8};
        leaf(cx, cy, dx, dy, La, Wb, k1, k2, al);
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  scene();
  drawPlants();
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* o = fb + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  PFCanvas::present();
}
}  // namespace Tropism
