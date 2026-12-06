// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Blacklight Seam
// Author:  patternflow-lab
// Lineage: original, pattern round 358; the shortwave and longwave response and the phosphorescent afterglow of fluorescent mineral specimens, over a hashed wall of bands and nodules
// Twin:    incoming/pattern-study/patterns/blacklight-seam.js (the JavaScript is the source of truth)
//
// The device's copy of Blacklight Seam, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The wall is two 8 KB buffers: a byte a cell for its mineral and
// grade, and a byte for the phosphor's glow. Rows are made when the wall
// slides, a crystal at a time from the nearest of nine hashed points. Each
// frame builds four 256-entry tables from the knobs, one entry for each
// mineral and grade, so an LED does one beam test (two squares and two
// multiplies, only inside the beam's box, with the beam's coordinates
// stepped along the row by adds), a few table reads and three multiplies for
// its colour. An LED outside the beam with no glow left does one table read
// for its room light. No libm call runs after setup() and nothing is
// allocated after it. The statics come to about 28 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BlacklightSeam {
const char* NAME = "Blacklight Seam";
const char* const KNOB_LABELS[4] = {"Lamp", "Beam", "Afterglow", "Daylight"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int ZH = 150;  // rows in a zone of one mineral assemblage
constexpr int NS = 26;   // lattice cells for nodules

// knobs, opening where the Lab opens them
float lamp = 0.0f;
float beam = 2.0f;
float afterglow = 0.0f;
float daylight = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int imin(int a, int b) { return a < b ? a : b; }

static uint32_t hs(int a, int b, int s) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)s * 1442695041u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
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

// ---------------------------------------------------------------- tables
int16_t SIN[4096];  // Q14, 4096 steps a turn
uint8_t BM[1024];   // the beam and the glow round it, by the squared distance in beam radii
uint8_t FEN[32];    // the flash's ultraviolet after, in steps of 32 ms
uint8_t SH[16];

// sixteen minerals: fluorescence colour, response to shortwave and longwave, phosphorescence, how long,
// the colour of the rock in room light, and how well it takes the lamp's violet haze
static const uint8_t FCOL[48] = {0,   0,   0,   0,   0,   0,   45,  255, 70,  255, 50,  30,  90,  80,  255, 150,
                                 190, 255, 255, 125, 55,  190, 255, 45,  255, 210, 55,  110, 255, 210, 255, 160,
                                 25,  255, 190, 80,  150, 100, 255, 235, 255, 130, 255, 90,  200, 0,   0,   0};
static const uint8_t SWR[16] = {0, 0, 255, 250, 20, 255, 255, 40, 20, 180, 255, 230, 40, 255, 230, 0};
static const uint8_t LWR[16] = {0, 0, 10, 40, 255, 0, 60, 255, 255, 180, 10, 120, 230, 0, 20, 0};
static const uint8_t PGN[16] = {0, 0, 230, 220, 0, 120, 200, 0, 140, 210, 0, 220, 0, 250, 200, 0};
static const uint8_t TCL[16] = {0, 0, 3, 2, 0, 1, 2, 0, 1, 3, 0, 2, 0, 3, 2, 0};
static const uint8_t DCOL[48] = {74,  70,  66,  22,  20,  24,  186, 170, 128, 214, 206, 192, 96,  64,  138, 150,
                                 136, 104, 130, 126, 138, 150, 150, 100, 160, 158, 148, 206, 200, 186, 126, 92,
                                 60,  222, 218, 206, 210, 206, 198, 196, 196, 176, 206, 180, 190, 90,  90,  90};
static const uint8_t RLT[16] = {110, 25, 150, 210, 90, 120, 140, 150, 150, 200, 100, 200, 190, 180, 200, 100};

// the assemblages: what a zone of wall is made of, as cumulative shares of 255
static const uint8_t ZM[4][5] = {{3, 2, 1, 4, 0}, {4, 8, 5, 3, 0}, {7, 9, 13, 11, 0}, {6, 14, 12, 10, 0}};
static const uint8_t ZW[4][5] = {{77, 133, 169, 230, 255}, {77, 118, 164, 205, 255}, {71, 117, 158, 199, 255}, {71, 112, 168, 204, 255}};
static const int BNX[4] = {252, 222, 147, 44};
static const int BNY[4] = {44, 128, 210, 252};
static const uint8_t GR[16] = {0, 48, 72, 96, 118, 138, 156, 172, 188, 202, 214, 225, 234, 242, 249, 255};
static const int FVN[6] = {255, 215, 150, 90, 45, 15};
static const int TAU[4] = {0, 400000, 1000000, 2500000};

// per frame tables, indexed by a wall cell's byte (mineral << 4 | grade)
uint8_t FLT[256];
uint8_t PGT[256];
uint8_t DECT[256];
uint8_t LKT[256];
uint8_t AMB[256 * 3];

// ---------------------------------------------------------------- state
bool inited = false;
int lq = 128, bq = 128, aq = 128, dq = 15;
uint32_t p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0, p6 = 0, p7 = 0, p8 = 0, p9 = 0, pa = 0, pb = 0;
int px = 128, py = 256, cq = 0, sq = 0, ia = 1, ib = 1, i0 = 255, rb = 40;
int top = 0, pan = -1, panLen = 0, panDir = 1, panDone = 0, pw = 0;
int fa = -1, fw = 0, fe = 0, fv = 0;
bool fresh = false;
int lkr = 0, lkg = 0, lkb = 0;
uint8_t WM[N];
uint8_t PHO[N];

static int pick(int z, int v) {
  const uint8_t* w = ZW[z];
  const int k = v < w[0] ? 0 : v < w[1] ? 1 : v < w[2] ? 2 : v < w[3] ? 3 : 4;
  return ZM[z][k];
}

// one cell of the wall at an absolute row: mineral << 4 | grade
static int cell(int x, int r) {
  const int zrow = r + (((vn(x, r, 28, 11) - 128) * 40) >> 7);
  const int zi = zrow / ZH;
  int z = (int)(hs(zi, 0, 41) >> 30);
  if (z == (int)(hs(zi - 1, 0, 41) >> 30)) z = (z + 1) & 3;
  const uint32_t hz = hs(zi, 1, 42);
  const int ai = (int)((hz >> 4) & 3u);
  const int nx = BNX[ai];
  const int ny = BNY[ai];
  const int bw = (5 + (int)((hz >> 8) & 7u)) << 8;
  const int wq = (vn(x, r, 14, 13) - 128) * 12;
  const int s = ((hz & 1u) != 0 ? 63 - x : x) * nx + r * ny + 2048 + wq;
  const int bi = s / bw;
  const uint32_t b = hs(bi, zi, 17);
  const int bm = pick(z, (int)((b >> 8) & 255u));
  const int bg = 7 + (int)((b >> 20) & 7u);
  const int pu = 80 + (int)((b >> 4) & 63u);
  // the crystals: the nearest of a jittered lattice of points, one mineral to a crystal
  const int cs = 4 + (int)((hz >> 12) & 3u);
  const int gx = x / cs;
  const int gy = r / cs;
  int best = 1 << 30;
  uint32_t hk = 0;
  int ox = 0;
  int oy = 0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      const uint32_t h = hs(gx + i, gy + j, 61);
      const int fx = (gx + i) * cs + ((((int)((h >> 8) & 255u)) * cs) >> 8);
      const int fy = (gy + j) * cs + ((((int)((h >> 16) & 255u)) * cs) >> 8);
      const int d = (x - fx) * (x - fx) + (r - fy) * (r - fy);
      if (d < best) {
        best = d;
        hk = h;
        ox = x - fx;
        oy = r - fy;
      }
    }
  }
  const uint32_t hq = hs((int)hk, 0, 62);
  int m = (int)(hq >> 24) < pu ? bm : pick(z, (int)((hq >> 8) & 255u));
  // each crystal face leans a little, so it is lighter on one side
  const int fac = (ox * ((int)((hq >> 12) & 7u) - 3) + oy * ((int)((hq >> 16) & 7u) - 3)) >> 2;
  int g = bg + (int)(hq & 7u) - 3 + fac + ((vn(x, r, 9, 23) - 128) >> 5) + ((int)(hs(x, r, 71) >> 30) - 1);
  // a rounded nodule, with a rim of another mineral
  const int cx = x / NS;
  const int cy = r / NS;
  const uint32_t nh = hs(cx, cy, 29);
  if ((int)(nh >> 28) < 6) {
    const int rn = 6 + (int)((nh >> 8) & 3u);
    const int span = NS - 2 * rn - 1;
    const int npx = cx * NS + rn + 1 + (int)(((nh >> 12) & 255u) % (uint32_t)span);
    const int npy = cy * NS + rn + 1 + (int)(((nh >> 20) & 255u) % (uint32_t)span);
    const int dx = x - npx;
    const int dy = r - npy;
    const int d2 = dx * dx + dy * dy;
    const int rr = rn + ((vn(x, r, 7, 31) - 128) >> 6);
    if (d2 < rr * rr) {
      const uint32_t n2 = hs(cx, cy, 30);
      if (d2 > (rr - 2) * (rr - 2)) {
        m = pick(z, (int)((n2 >> 20) & 255u));
        g = 8 + (int)((n2 >> 4) & 3u);
      } else {
        m = pick(z, (int)((n2 >> 8) & 255u));
        g = 9 + ((rr * rr - d2) * 6) / (rr * rr);
      }
    }
  }
  return (m << 4) | clampi(g, 1, 15);
}

static void genRow(int r, int y) {
  const int row = y * W;
  for (int x = 0; x < W; x++) WM[row + x] = (uint8_t)cell(x, r);
  memset(PHO + row, 0, W);
}

// slide the wall k rows: dir 1 brings new rock in at the bottom, -1 at the top
static void shiftWall(int k, int dir) {
  if (dir > 0) {
    memmove(WM, WM + k * W, (size_t)(N - k * W));
    memmove(PHO, PHO + k * W, (size_t)(N - k * W));
    for (int j = 0; j < k; j++) genRow(top + H + j, H - k + j);
    top += k;
  } else {
    memmove(WM + k * W, WM, (size_t)(N - k * W));
    memmove(PHO + k * W, PHO, (size_t)(N - k * W));
    for (int j = 0; j < k; j++) genRow(top - k + j, j);
    top -= k;
  }
}

static int frac(uint32_t r, int span) { return (int)(((uint64_t)(r >> 8) * (uint64_t)span) >> 24); }

static void tables(int us) {
  const int sw = imin(256, (256 - lq) * 2);
  const int lw = imin(256, lq * 2);
  const int ag = imin(255, (aq * 288) >> 8);
  const int mult = 12 + ((aq * 244) >> 8);
  int dc[4] = {0, 0, 0, 0};
  for (int c = 1; c < 4; c++) {
    const int tau = (TAU[c] * mult) >> 6;
    const int d = (us << 8) / tau;
    dc[c] = clampi(256 - d, 0, 255);
  }
  const int day = imax(dq, fv);
  const int lkw = (50 * sw + 140 * lw) >> 8;
  lkr = (130 * lkw) >> 8;
  lkg = (50 * lkw) >> 8;
  lkb = (255 * lkw) >> 8;
  for (int w = 0; w < 256; w++) {
    const int m = w >> 4;
    const int g = w & 15;
    int rf = (SWR[m] * sw + LWR[m] * lw) >> 8;
    if (rf > 255) rf = 255;
    FLT[w] = (uint8_t)((rf * GR[g]) >> 8);
    const int pg = (((rf * PGN[m]) >> 8) * GR[g]) >> 8;
    PGT[w] = (uint8_t)imin(255, (pg * ag) >> 6);
    DECT[w] = (uint8_t)dc[TCL[m]];
    LKT[w] = (uint8_t)((RLT[m] * SH[g]) >> 8);
    for (int c = 0; c < 3; c++) AMB[w * 3 + c] = (uint8_t)((((DCOL[m * 3 + c] * day) >> 8) * SH[g]) >> 8);
  }
}

static void advance(int us) {
  p1 += (uint32_t)us * 300u;
  p2 += (uint32_t)us * 720u;
  p3 += (uint32_t)us * 1500u;
  p4 += (uint32_t)us * 190u;
  p5 += (uint32_t)us * 470u;
  p6 += (uint32_t)us * 1050u;
  p7 += (uint32_t)us * 13000u;
  p8 += (uint32_t)us * 180u;
  p9 += (uint32_t)us * 227u;
  pa += (uint32_t)us * 89u;
  pb += (uint32_t)us * 263u;
  fresh = true;
  // where the beam is, in quarter LEDs, and how it leans
  px = 128 + ((SIN[p1 >> 20] * 52 + SIN[p2 >> 20] * 24 + SIN[p3 >> 20] * 12) >> 14) + ((SIN[p7 >> 20] * 2) >> 14);
  py = 256 + ((SIN[p4 >> 20] * 112 + SIN[p5 >> 20] * 50 + SIN[p6 >> 20] * 22) >> 14) + ((SIN[((p7 >> 20) + 700u) & 4095u] * 2) >> 14);
  const int a = 512 + ((SIN[p8 >> 20] * 700) >> 14);
  cq = SIN[(a + 1024) & 4095] >> 6;
  sq = SIN[a & 4095] >> 6;
  // the lamp drifts nearer and farther from the wall
  const int wob = 256 + ((SIN[pa >> 20] * 56 + SIN[pb >> 20] * 30) >> 14);
  const int r4 = ((36 + ((bq * 80) >> 8) + ((bq * bq * 64) >> 16)) * wob) >> 8;
  const int r1 = (r4 * 333) >> 8;
  const int r2 = (r4 * 218) >> 8;
  ia = (255 * 65536) / (r1 * r1);
  ib = (255 * 65536) / (r2 * r2);
  rb = 2 * r1 + 2;
  const int breath = 244 + ((SIN[p9 >> 20] * 10) >> 14);
  i0 = ((255 - ((bq * 140) >> 8)) * breath) >> 8;
  tables(us);
}

// one pass over the wall: light the beam and the flash on it, let the phosphor remember and forget, and paint
static void pass(bool emit) {
  const bool adv = fresh;
  fresh = false;
  const int e0 = fe;
  const int y0 = imax(0, (py - rb) >> 2);
  const int y1 = imin(H - 1, (py + rb) >> 2);
  const int cq4 = cq * 4;
  const int sq4 = sq * 4;
  const int x0 = imax(0, (px - rb) >> 2);
  const int x1 = imin(W - 1, (px + rb) >> 2);
  for (int y = 0; y < H; y++) {
    const int dy4 = y * 4 + 2 - py;
    int ux = (2 - px) * cq + dy4 * sq;
    int vx = dy4 * cq - (2 - px) * sq;
    // the beam's box: a row in it, and the xn LEDs of the row from xa
    const int xa = (y >= y0 && y <= y1) ? x0 : 0;
    const unsigned xn = (y >= y0 && y <= y1) ? (unsigned)(x1 + 1 - x0) : 0u;
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int w = WM[i];
      int e = e0;
      if ((unsigned)(x - xa) < xn) {
        const int u = ux >> 8;
        const int v = vx >> 8;
        const int q = ((u * u * ia) >> 16) + ((v * v * ib) >> 16);
        if (q < 1024) {
          const int b = (BM[q] * i0) >> 8;
          if (b > e) e = b;
        }
      }
      ux += cq4;
      vx -= sq4;
      int p = PHO[i];
      const int m = w >> 4;
      if (adv && (e > 0 || p > 0)) {
        int np = (p * DECT[w]) >> 8;
        const int pg = (e * PGT[w]) >> 8;
        if (pg > np) np = pg;
        PHO[i] = (uint8_t)np;
        p = np;
      }
      if (emit) {
        int r = AMB[w * 3];
        int g = AMB[w * 3 + 1];
        int b = AMB[w * 3 + 2];
        if (e > 0 || p > 0) {
          int tot = ((e * FLT[w]) >> 8) + p;
          if (tot > 255) tot = 255;
          const int lk = (((e * LKT[w]) >> 8) * (255 - tot)) >> 8;
          r += ((FCOL[m * 3] * tot) >> 8) + ((lk * lkr) >> 8);
          g += ((FCOL[m * 3 + 1] * tot) >> 8) + ((lk * lkg) >> 8);
          b += ((FCOL[m * 3 + 2] * tot) >> 8) + ((lk * lkb) >> 8);
        }
        PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
    }
  }
}

static void init() {
  top = 1048576 + (int)(esp_random() >> 12);
  pw = 14000000 + frac(esp_random(), 20000000);
  fw = 40000000 + frac(esp_random(), 60000000);
  p1 = 0x8a2257d0u;
  p2 = 0x422b0bd0u;
  p3 = 0xd75da530u;
  p4 = 0xa2e16ef0u;
  p5 = 0x993261c0u;
  p6 = 0xc80dac80u;
  p7 = 0;
  p8 = 0x6000000u;
  p9 = 0x3100000u;
  pa = 0x5c00000u;
  pb = 0xa100000u;
  pan = -1;
  fa = -1;
  fe = 0;
  fv = 0;
  for (int y = 0; y < H; y++) genRow(top + y, y);
  inited = true;
  // the beam has been moving a while: let the phosphor remember where
  for (int i = 0; i < 48; i++) {
    advance(125000);
    pass(false);
  }
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int g = 0; g < 16; g++) SH[g] = (uint8_t)(80 + g * 11);
  for (int q = 0; q < 1024; q++) {
    const int halo = ((1023 - q) * 9) >> 7;
    const int core = q < 255 ? (255 - q + 255 - ((q * q * q) >> 16)) >> 1 : 0;
    BM[q] = (uint8_t)imin(255, halo + core);
  }
  {
    int v = 255;
    for (int i = 0; i < 32; i++) {
      FEN[i] = (uint8_t)v;
      if (i >= 1) v = (v * 214) >> 8;
    }
  }
  inited = false;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lamp, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &beam, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &afterglow, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &daylight, 0.0f, 1.0f, 1.0f / 48.0f);
  lq = PFMath::ifloor((lamp + 1.0f) * 128.0f + 0.5f);
  bq = PFMath::ifloor(beam * 64.0f + 0.5f);
  aq = PFMath::ifloor((afterglow + 1.0f) * 128.0f + 0.5f);
  dq = PFMath::ifloor(daylight * 256.0f + 0.5f);
  if (!inited) init();
  const uint32_t usu = (uint32_t)(dt * 1000000.0f + 0.5f);
  const int us = usu > 200000u ? 200000 : (int)usu;

  // the wall slides now and then
  if (pan >= 0) {
    pan += us;
    const int D = 2400000;
    const int u = pan >= D ? 4096 : (int)(((int64_t)pan * 4096) / D);
    const int t = (u * u) >> 12;
    const int s = (t * (12288 - 2 * u)) >> 12;
    const int pos = (panLen * s) >> 12;
    int k = pos - panDone;
    if (k > 12) k = 12;
    if (k > 0) {
      shiftWall(k, panDir);
      panDone += k;
    }
    if (pan >= D && panDone >= panLen) {
      pan = -1;
      pw = 5000000 + frac(esp_random(), 11000000);
    }
  } else {
    pw -= us;
    if (pw <= 0) {
      const uint32_t a = esp_random();
      panLen = 80 + frac(a, 160);
      panDir = 1;
      panDone = 0;
      pan = 0;
    }
  }

  // and a camera flash
  if (fa >= 0) {
    fa += us;
    const int i = fa >> 15;
    if (i >= 32) {
      fa = -1;
      fe = 0;
      fv = 0;
      fw = 40000000 + frac(esp_random(), 60000000);
    } else {
      fe = FEN[i];
      fv = i < 6 ? FVN[i] : 0;
    }
  } else {
    fw -= us;
    if (fw <= 0) {
      fa = 0;
      fe = 255;
      fv = 255;
    }
  }
  advance(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited) {
    PFCanvas::present();
    return;
  }
  pass(true);
  PFCanvas::present();
}
}  // namespace BlacklightSeam
