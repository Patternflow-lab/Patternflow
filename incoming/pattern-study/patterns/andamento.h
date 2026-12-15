// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Andamento
// Author:  patternflow-lab
// Lineage: the andamento of Roman and Byzantine floor mosaic, the flow of rows of tesserae round a figure in opus vermiculatum against the straight rows of opus tessellatum, and the sinopia drawn on the setting bed before the tesserae go down; original, pattern round 523
// Twin:    incoming/pattern-study/patterns/andamento.js (the JavaScript is the source of truth)
//
// The device's copy of Andamento, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it
// with firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. The plan (each LED's row, the order its
// row is set in, the red line on the bed, the distance to what is being
// prised) is worked out sixteen rows a step after a figure comes or goes,
// with a square root a figure an LED. A tessera claims the empty LEDs of
// its row inside a box round it with two dot products each. A frame reads
// each LED's tessera id, its own and its four neighbours', and one colour
// from a 256-entry table; joints are black and not written.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Andamento {
const char* NAME = "Andamento";
const char* const KNOB_LABELS[4] = {"Echo", "Emblems", "Course", "Meander"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int STEP = 20;
constexpr int MAXE = 6;
constexpr int NPATH = 9;
constexpr int32_t BGID = 30000;
constexpr int PLANROWS = 16;
constexpr int32_t LAYQ = 120;
constexpr int32_t PRISEQ = 24;

// knobs, opening where the Lab opens them
float echoK = 0.0f;
float emblemsK = 2.0f;
float courseK = 0.0f;
float meanderK = 0.06f;

// the stones of the figures, then the marble of the rows and the dark of the outline
static const int32_t PR[8] = {255, 40, 235, 20, 170, 30, 250, 200};
static const int32_t PG[8] = {178, 96, 52, 176, 44, 196, 150, 196};
static const int32_t PB[8] = {40, 236, 30, 104, 128, 206, 140, 170};
constexpr int32_t MR = 232, MG = 214, MB = 178;
constexpr int32_t KR = 34, KG = 32, KB = 40;
static const int32_t MIXS[8] = {256, 180, 40, 64, 140, 24, 90, 0};
static const int32_t MIXK[8] = {0, 0, 216, 0, 0, 0, 0, 0};
static const int32_t SHADE[8] = {256, 180, 256, 256, 256, 248, 256, 214};
static const int32_t OUTK[10] = {2, 4, 3, 6, 5, 6, 5, 7, 5, 7};

static int16_t SIN[1024];
static uint8_t LR[256], LG[256], LB[256];

// figures, and in slot MAXE the one being prised away
static uint8_t eon[MAXE + 1], ekind[MAXE + 1], epal[MAXE + 1];
static int32_t eborn[MAXE + 1], er[MAXE + 1], ew[MAXE + 1], ecx[MAXE + 1], ecy[MAXE + 1];
static int32_t epx[(MAXE + 1) * NPATH], epy[(MAXE + 1) * NPATH];
static int32_t kpx[NPATH], kpy[NPATH], kr = 0, kw = 0, kx = 0, ky = 0;

int16_t* RID = nullptr;   // the row of each LED
uint16_t* ORD = nullptr;  // the order its row is set in
int16_t* PD = nullptr;    // how far it lies from what is being prised, Q4
uint8_t* SL = nullptr;    // the red line of the plan on the bed
uint16_t* TID = nullptr;  // the tessera on it, 0 the bare bed
uint8_t* COL = nullptr;   // the tessera's colour
uint32_t* MARK = nullptr; // tesserae coming up

static uint32_t rs = 1;
static bool built = false, first = true, filled = false, tabled = false;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t now = 0;
static int32_t k1s = 0, k2s = 2048, k3s = 0, k4s = 245;
static int32_t nborn = 0, k4at = 0;
static int32_t rw = 72, decho = 0, planRow = -1, newe = -1, ghost = 0, big = 0;
static int32_t nid = 1, chain = 0, crid = 0, cex = 0, cey = 0, ctx = 0, cty = 0, layAcc = 0, full = 0;
static int32_t pry = 0, pending = 0, pr = 0, prmax = 0, pid = 0, nextEv = 0, evCount = 0;

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

static inline int32_t fdiv(int32_t a, int32_t b) {
  if (a >= 0) return a / b;
  return -(((-a) + b - 1) / b);
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int p = 0; p < 8; p++)
    for (int k = 0; k < 8; k++)
      for (int j = 0; j < 4; j++) {
        const int i = p * 32 + k * 4 + j;
        const int32_t a = MIXS[k];
        const int32_t kk = MIXK[k];
        const int32_t m = 256 - a - kk;
        const int32_t b = (SHADE[k] * (220 + j * 12)) >> 8;
        LR[i] = (uint8_t)((((PR[p] * a + KR * kk + MR * m) >> 8) * b) >> 8);
        LG[i] = (uint8_t)((((PG[p] * a + KG * kk + MG * m) >> 8) * b) >> 8);
        LB[i] = (uint8_t)((((PB[p] * a + KB * kk + MB * m) >> 8) * b) >> 8);
      }
  tabled = true;
}

// distance from (qx, qy) to figure e, Q4 (16 a LED), negative inside
static int32_t dist(int e, int32_t qx, int32_t qy) {
  const int k = ekind[e];
  if (k == 2) {
    int32_t best = 1 << 30;
    const int b0 = e * NPATH;
    for (int j = 0; j + 1 < NPATH; j++) {
      const int32_t ax = epx[b0 + j];
      const int32_t ay = epy[b0 + j];
      const int32_t bx = epx[b0 + j + 1] - ax;
      const int32_t by = epy[b0 + j + 1] - ay;
      const int32_t vx = qx - ax;
      const int32_t vy = qy - ay;
      const int32_t l2 = bx * bx + by * by;
      int32_t t = vx * bx + vy * by;
      int32_t dx, dy;
      if (t <= 0 || l2 < 256) {
        dx = vx;
        dy = vy;
      } else if (t >= l2) {
        dx = vx - bx;
        dy = vy - by;
      } else {
        t = ((t >> 4) * 256) / (l2 >> 4);
        dx = vx - ((bx * t) >> 8);
        dy = vy - ((by * t) >> 8);
      }
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    return isqrt(best) - ew[e];
  }
  const int32_t dx = qx - ecx[e];
  const int32_t dy = qy - ecy[e];
  const int32_t r = isqrt(dx * dx + dy * dy);
  if (k == 1) {
    const int32_t a = r - er[e];
    return (a < 0 ? -a : a) - ew[e];
  }
  return r - er[e];
}

// a few rows of the plan
static void planSome(int rows) {
  const int32_t de = decho;
  int y = planRow;
  const int end = y + rows > H ? H : y + rows;
  for (; y < end; y++) {
    const int32_t qy = y * 16 + 8;
    for (int x = 0; x < W; x++) {
      const int32_t qx = x * 16 + 8;
      const int i = y * W + x;
      int32_t best = 1 << 30;
      int be = -1;
      int32_t pd = 1 << 30;
      for (int e = 0; e < MAXE; e++) {
        if (!eon[e]) continue;
        const int32_t d = dist(e, qx, qy);
        if (d < best) {
          best = d;
          be = e;
        }
        if (e == newe) pd = d;
      }
      if (ghost) {
        // round the one prised away the hole stops two rows sooner, so its old echoes stay as a trace
        const int32_t d = dist(MAXE, qx, qy) + 2 * rw;
        if (d < pd) pd = d;
      }
      PD[i] = (int16_t)(pd > 32767 ? 32767 : pd);
      if (be < 0 || best >= de) {
        const int32_t sr = fdiv(qy, rw);
        RID[i] = (int16_t)(BGID + sr);
        ORD[i] = (uint16_t)(3000 + sr);
        SL[i] = qy - sr * rw < 16 ? 1 : 0;
      } else {
        const int32_t r = fdiv(best, rw);
        RID[i] = (int16_t)(be * 1024 + 512 + r);
        ORD[i] = (uint16_t)(r < 0 ? -r - 1 : 200 + r);
        SL[i] = best - r * rw < 16 ? 1 : 0;
      }
    }
  }
  planRow = end >= H ? -1 : end;
  full = 0;
}

// one tile from origin (ox, oy) Q8 along (tx, ty) Q8, in row rid
static int lay(int32_t ox, int32_t oy, int32_t tx, int32_t ty, int32_t rid, int32_t col) {
  uint16_t* const tid = TID;
  const int16_t* const rowid = RID;
  uint8_t* const cl = COL;
  const int32_t len = (rw * 16 * (288 + (int32_t)(rnd() & 63u))) >> 8;
  const int32_t half = rw * 16 + 128;
  const int32_t ex = ox + ((tx * len) >> 8);
  const int32_t ey = oy + ((ty * len) >> 8);
  int32_t x0 = ((ox < ex ? ox : ex) - half) >> 8;
  int32_t x1 = ((ox > ex ? ox : ex) + half) >> 8;
  int32_t y0 = ((oy < ey ? oy : ey) - half) >> 8;
  int32_t y1 = ((oy > ey ? oy : ey) + half) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const uint16_t id = (uint16_t)nid;
  int n = 0;
  int32_t mx0 = W, mx1 = -1, my0 = H, my1 = -1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t vy = y * 256 + 128 - oy;
    for (int32_t x = x0; x <= x1; x++) {
      const int i = y * W + x;
      if (tid[i] != 0 || rowid[i] != rid) continue;
      const int32_t vx = x * 256 + 128 - ox;
      const int32_t s = (vx * tx + vy * ty) >> 8;
      if (s < -160 || s >= len) continue;
      const int32_t p = (vy * tx - vx * ty) >> 8;
      if (p > half || p < -half) continue;
      tid[i] = id;
      cl[i] = (uint8_t)col;
      n++;
      if (x < mx0) mx0 = x;
      if (x > mx1) mx1 = x;
      if (y < my0) my0 = y;
      if (y > my1) my1 = y;
    }
  }
  if (n == 0) return 0;
  if (n < 3 || mx1 - mx0 < 2 || my1 - my0 < 2) {
    // a sliver, or a piece two LEDs thin that the joint would leave one LED wide, joins the tile beside it
    uint16_t nb = 0;
    uint8_t nc = 0;
    for (int32_t y = y0; y <= y1 && nb == 0; y++)
      for (int32_t x = x0; x <= x1; x++) {
        const int i = y * W + x;
        if (tid[i] != id) continue;
        if (x > 0 && tid[i - 1] != 0 && tid[i - 1] != id) {
          nb = tid[i - 1];
          nc = cl[i - 1];
          break;
        }
        if (x < W - 1 && tid[i + 1] != 0 && tid[i + 1] != id) {
          nb = tid[i + 1];
          nc = cl[i + 1];
          break;
        }
        if (y > 0 && tid[i - W] != 0 && tid[i - W] != id) {
          nb = tid[i - W];
          nc = cl[i - W];
          break;
        }
        if (y < H - 1 && tid[i + W] != 0 && tid[i + W] != id) {
          nb = tid[i + W];
          nc = cl[i + W];
          break;
        }
      }
    if (nb != 0) {
      for (int32_t y = y0; y <= y1; y++)
        for (int32_t x = x0; x <= x1; x++) {
          const int i = y * W + x;
          if (tid[i] == id) {
            tid[i] = nb;
            cl[i] = nc;
          }
        }
    }
  }
  nid = nid >= 65535 ? 1 : nid + 1;
  cex = ex;
  cey = ey;
  return n;
}

// the colour of a tile in row rid
static int32_t colourOf(int32_t rid) {
  const int32_t j = (int32_t)(rnd() & 3u);
  if (rid >= BGID) return 7 * 32 + ((rid & 1) ? 5 : 7) * 4 + j;
  const int e = rid / 1024;
  const int32_t r = (rid & 1023) - 512;
  const int32_t p = epal[e];
  if (r < 0) return p * 32 + ((-r - 1) & 1) * 4 + j;
  const int32_t k = r < 10 ? OUTK[r] : (r & 1) ? 5 : 7;
  return p * 32 + k * 4 + j;
}

// the row's direction at LED i, Q8, into ctx and cty
static void tangent(int i, int32_t rid) {
  if (rid >= BGID) {
    ctx = 256;
    cty = 0;
    return;
  }
  const int e = rid / 1024;
  const int32_t qx = (i & 63) * 16 + 8;
  const int32_t qy = (i >> 6) * 16 + 8;
  const int32_t gx = dist(e, qx + 16, qy) - dist(e, qx - 16, qy);
  const int32_t gy = dist(e, qx, qy + 16) - dist(e, qx, qy - 16);
  int32_t tx = -gy;
  int32_t ty = gx;
  const int32_t l = isqrt(tx * tx + ty * ty);
  if (l == 0) {
    tx = 256;
    ty = 0;
  } else {
    tx = (tx * 256) / l;
    ty = (ty * 256) / l;
  }
  ctx = tx;
  cty = ty;
}

// set one tile: carry on along the row, or start a row where the bed comes first in the plan
static int setOne() {
  uint16_t* const tid = TID;
  const int16_t* const rowid = RID;
  if (chain) {
    const int32_t cx = cex >> 8;
    const int32_t cy = cey >> 8;
    int bi = -1;
    int32_t bd = 1 << 30;
    for (int32_t y = cy - 2; y <= cy + 2; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = cx - 2; x <= cx + 2; x++) {
        if (x < 0 || x >= W) continue;
        const int i = y * W + x;
        if (tid[i] != 0 || rowid[i] != crid) continue;
        const int32_t dx = x * 256 + 128 - cex;
        const int32_t dy = y * 256 + 128 - cey;
        const int32_t d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
    }
    if (bi >= 0) {
      const int32_t ptx = ctx;
      const int32_t pty = cty;
      tangent(bi, crid);
      if (ctx * ptx + cty * pty < 0) {
        ctx = -ctx;
        cty = -cty;
      }
      if (lay(cex, cey, ctx, cty, crid, colourOf(crid)) > 0) return 1;
    }
    chain = 0;
  }
  const uint16_t* const ord = ORD;
  int bi = -1;
  int32_t bk = 65536;
  for (int i = 0; i < N; i++) {
    if (tid[i] != 0) continue;
    if (ord[i] < bk) {
      bk = ord[i];
      bi = i;
    }
  }
  if (bi < 0) return 0;
  const int32_t rid = rowid[bi];
  tangent(bi, rid);
  if (cty < 0 || (cty == 0 && ctx < 0)) {
    ctx = -ctx;
    cty = -cty;
  }
  crid = rid;
  chain = 1;
  const int32_t ox = (bi & 63) * 256 + 128 - ((ctx * 100) >> 8);
  const int32_t oy = (bi >> 6) * 256 + 128 - ((cty * 100) >> 8);
  lay(ox, oy, ctx, cty, rid, colourOf(rid));
  return 1;
}

// the shape of figure e of this kind with its middle at (bx, by), LEDs
static void shape(int e, int kind, int32_t bx, int32_t by) {
  ecx[e] = bx * 16;
  ecy[e] = by * 16;
  if (kind == 0) {
    er[e] = (4 + (int32_t)(rnd() % 6u)) * 16;
    ew[e] = 0;
  } else if (kind == 1) {
    er[e] = (6 + (int32_t)(rnd() % 7u)) * 16;
    ew[e] = 24 + (int32_t)(rnd() % 24u);
  } else {
    // a ribbon: a walk of segments that turns as it goes, some of them steadily into a hook
    const int32_t len = 7 + ((k4at + 4096) >> 10);
    const int32_t bias = (int32_t)(rnd() % 161u) - 80;
    int32_t a = (int32_t)(rnd() & 1023u);
    int32_t px = 0;
    int32_t py = 0;
    const int b0 = e * NPATH;
    for (int j = 0; j < NPATH; j++) {
      epx[b0 + j] = px;
      epy[b0 + j] = py;
      a = (a + bias + (int32_t)(rnd() % 161u) - 80) & 1023;
      px += (SIN[(a + 256) & 1023] * len) >> 10;
      py += (SIN[a] * len) >> 10;
    }
    // the walk is laid with its middle on the figure's place
    const int32_t ox = bx * 16 - epx[b0 + 4];
    const int32_t oy = by * 16 - epy[b0 + 4];
    for (int j = 0; j < NPATH; j++) {
      int32_t x = epx[b0 + j] + ox;
      int32_t y = epy[b0 + j] + oy;
      if (x < 64) x = 64;
      if (x > 59 * 16) x = 59 * 16;
      if (y < 64) y = 64;
      if (y > 123 * 16) y = 123 * 16;
      epx[b0 + j] = x;
      epy[b0 + j] = y;
    }
    ew[e] = 40 + (int32_t)(rnd() % 24u);
  }
}

// how far the body of figure e keeps from the outlines of the others, Q4
static int32_t clearance(int e) {
  const int kind = ekind[e];
  const int32_t ext = kind == 0 ? er[e] : kind == 1 ? er[e] + ew[e] : ew[e];
  const int np = kind == 2 ? NPATH : 1;
  const int b0 = e * NPATH;
  int32_t c = 1 << 30;
  for (int j = 0; j < np; j++) {
    const int32_t px = kind == 2 ? epx[b0 + j] : ecx[e];
    const int32_t py = kind == 2 ? epy[b0 + j] : ecy[e];
    // the one being prised away counts too, so the new figure does not take its place
    for (int f = 0; f <= MAXE; f++) {
      if (f == e || (f < MAXE ? !eon[f] : !ghost)) continue;
      const int32_t d = dist(f, px, py) - ext;
      if (d < c) c = d;
    }
  }
  // two rows of room is enough: past that every place is as good as the first
  const int32_t cap = rw * 2;
  return c > cap ? cap : c;
}

// a new figure in slot e: a roundel, a ring or a winding ribbon, by Meander
static void figure(int e) {
  const int32_t k4 = k4s;
  k4at = k4;
  const int32_t u = (int32_t)(rnd() & 4095u);
  const int32_t pRib = 1024 + (k4 >> 1);
  const int32_t pRing = 1300 - (k4 >> 2);
  int kind = 0;
  if (u < pRib) kind = 2;
  else if (u < pRib + pRing) kind = 1;
  ekind[e] = (uint8_t)kind;
  epal[e] = (uint8_t)(rnd() % 7u);
  eborn[e] = nborn++;
  // where: the first of eight tries whose body keeps two rows from the others, or the one that keeps farthest
  const int b0 = e * NPATH;
  int32_t best = -(1 << 30);
  for (int t = 0; t < 8; t++) {
    const int32_t x = 8 + (int32_t)(rnd() % 48u);
    const int32_t y = 10 + (int32_t)(rnd() % 108u);
    shape(e, kind, x, y);
    const int32_t c = clearance(e);
    if (c > best) {
      best = c;
      kr = er[e];
      kw = ew[e];
      kx = ecx[e];
      ky = ecy[e];
      for (int j = 0; j < NPATH; j++) {
        kpx[j] = epx[b0 + j];
        kpy[j] = epy[b0 + j];
      }
    }
  }
  er[e] = kr;
  ew[e] = kw;
  ecx[e] = kx;
  ecy[e] = ky;
  for (int j = 0; j < NPATH; j++) {
    epx[b0 + j] = kpx[j];
    epy[b0 + j] = kpy[j];
  }
  eon[e] = 1;
}

static void toGhost(int e) {
  ekind[MAXE] = ekind[e];
  er[MAXE] = er[e];
  ew[MAXE] = ew[e];
  ecx[MAXE] = ecx[e];
  ecy[MAXE] = ecy[e];
  for (int j = 0; j < NPATH; j++) {
    epx[MAXE * NPATH + j] = epx[e * NPATH + j];
    epy[MAXE * NPATH + j] = epy[e * NPATH + j];
  }
  ghost = 1;
}

static int target() {
  const int n = 1 + ((k2s + 512) >> 10);
  return n > 4 ? 6 : n;
}

static bool knobsToPlan() {
  const int32_t k1 = k1s;
  const int32_t k3 = k3s;
  const int32_t w = 72 + (k3 >= 0 ? (k3 * 40) >> 12 : (k3 * 24) >> 12);
  const int32_t u = (k1 + 4096) >> 4;
  const int32_t rows = 21 + ((u * u * 107) >> 16);
  const int32_t de = k1 > 3600 ? 1 << 30 : ((rows + 8) >> 4) * w;
  const bool changed = w != rw || de != decho;
  rw = w;
  decho = de;
  return changed;
}

static void event() {
  const int want = target();
  int alive = 0;
  int oldest = -1;
  int free_ = -1;
  for (int e = 0; e < MAXE; e++) {
    if (eon[e]) {
      alive++;
      if (oldest < 0 || eborn[e] < eborn[oldest]) oldest = e;
    } else if (free_ < 0) free_ = e;
  }
  ghost = 0;
  newe = -1;
  if (alive >= want && oldest >= 0) {
    toGhost(oldest);
    eon[oldest] = 0;
    if (alive == want) free_ = oldest;
    else free_ = -1;
  }
  if (alive <= want && free_ >= 0) {
    figure(free_);
    newe = free_;
  }
  evCount++;
  big = evCount % 5 == 4 ? 1 : 0;
  planRow = 0;
  pending = 1;
}

static void priseStart() {
  pending = 0;
  pry = 1;
  pr = -512;
  prmax = big ? rw * 8 : rw * 3;
  pid = nid;
}

static void priseStep() {
  pr += PRISEQ;
  uint16_t* const tid = TID;
  const int16_t* const pd = PD;
  uint32_t* const mark = MARK;
  const int32_t lim = pr;
  bool any = false;
  for (int i = 0; i < N; i++) {
    const uint32_t t = tid[i];
    if (t == 0 || pd[i] > lim) continue;
    if ((((uint32_t)pid - t) & 65535u) > 32767u) continue;
    mark[t >> 5] |= 1u << (t & 31u);
    any = true;
  }
  if (any) {
    full = 0;
    for (int i = 0; i < N; i++) {
      const uint32_t t = tid[i];
      if (t != 0 && ((mark[t >> 5] >> (t & 31u)) & 1u)) tid[i] = 0;
    }
    for (int i = 0; i < 2048; i++) mark[i] = 0;
  }
  if (pr >= prmax) pry = 0;
}

static void step() {
  now++;
  if (knobsToPlan()) {
    planRow = 0;
    if (nextEv - now > 150) nextEv = now + 150;
  }
  if (planRow >= 0) {
    planSome(PLANROWS);
    if (planRow >= 0) return;
  }
  if (pending) priseStart();
  if (pry) priseStep();
  const int32_t was = full;
  layAcc += LAYQ;
  while (layAcc >= 256 && !full) {
    layAcc -= 256;
    if (!setOne()) {
      full = 1;
      break;
    }
  }
  if (full) {
    layAcc = 0;
    // the setter rests only a moment on a finished floor
    if (!was && !pry && nextEv - now > 300) nextEv = now + 100 + (int32_t)(rnd() % 200u);
  }
  if (now >= nextEv) {
    event();
    nextEv = now + 700 + (int32_t)(rnd() % 500u);
  } else {
    int alive = 0;
    for (int e = 0; e < MAXE; e++) alive += eon[e];
    const int32_t dk = k4s - k4at;
    if ((alive != target() || dk > 1200 || dk < -1200) && nextEv - now > 100) nextEv = now + 100;
  }
}

static bool ready() { return RID && ORD && PD && SL && TID && COL && MARK && built; }

static void prefill() {
  knobsToPlan();
  const int want = target();
  for (int e = 0; e < want; e++) figure(e);
  planRow = 0;
  while (planRow >= 0) planSome(H);
  while (setOne()) {
  }
  nextEv = now + 1;
  for (int i = 0; i < 200; i++) step();
  filled = true;
}

void setup() {
  if (!RID) RID = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!ORD) ORD = (uint16_t*)PFMem::alloc(N * sizeof(uint16_t));
  if (!PD) PD = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  if (!SL) SL = (uint8_t*)PFMem::alloc(N);
  if (!TID) TID = (uint16_t*)PFMem::alloc(N * sizeof(uint16_t));
  if (!COL) COL = (uint8_t*)PFMem::alloc(N);
  if (!MARK) MARK = (uint32_t*)PFMem::alloc(2048 * sizeof(uint32_t));
  if (!RID || !ORD || !PD || !SL || !TID || !COL || !MARK) return;
  if (!tabled) tables();
  first = true;
  filled = false;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = 0;
  k2s = 2048;
  k3s = 0;
  k4s = 245;
  for (int i = 0; i < N; i++) {
    RID[i] = 0;
    ORD[i] = 0;
    PD[i] = 0;
    SL[i] = 0;
    TID[i] = 0;
    COL[i] = 0;
  }
  for (int i = 0; i < 2048; i++) MARK[i] = 0;
  for (int e = 0; e <= MAXE; e++) {
    eon[e] = ekind[e] = epal[e] = 0;
    eborn[e] = er[e] = ew[e] = ecx[e] = ecy[e] = 0;
  }
  for (int i = 0; i < (MAXE + 1) * NPATH; i++) epx[i] = epy[i] = 0;
  nborn = 0;
  k4at = 0;
  rw = 72;
  decho = 0;
  planRow = -1;
  newe = -1;
  ghost = 0;
  big = 0;
  nid = 1;
  chain = 0;
  crid = 0;
  cex = cey = ctx = cty = 0;
  layAcc = 0;
  full = 0;
  pry = pending = pr = prmax = pid = 0;
  nextEv = 0;
  evCount = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  built = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = echoK < -1.0f ? -1.0f : echoK > 1.0f ? 1.0f : echoK;
  const float k2 = emblemsK < 0.0f ? 0.0f : emblemsK > 4.0f ? 4.0f : emblemsK;
  const float k3 = courseK < -1.0f ? -1.0f : courseK > 1.0f ? 1.0f : courseK;
  const float k4 = meanderK < -1.0f ? -1.0f : meanderK > 1.0f ? 1.0f : meanderK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &echoK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &emblemsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &courseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &meanderK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it: black needs no write
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const uint16_t* const tid = TID;
  const uint8_t* const cl = COL;
  const uint8_t* const sl = SL;
  const uint32_t nw = (uint32_t)nid;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const uint16_t t = tid[i];
      int32_t r, g, b;
      if (t == 0) {
        if (sl[i]) {
          r = 120;
          g = 44;
          b = 28;
        } else {
          r = 54;
          g = 44;
          b = 34;
        }
      } else {
        const uint16_t lt = x > 0 ? tid[i - 1] : t;
        const uint16_t ut = y > 0 ? tid[i - W] : t;
        if ((lt != t && lt != 0) || (ut != t && ut != 0)) continue;  // a joint: black
        const uint8_t c = cl[i];
        r = LR[c];
        g = LG[c];
        b = LB[c];
        const uint16_t rt = x < W - 1 ? tid[i + 1] : t;
        const uint16_t dn = y < H - 1 ? tid[i + W] : t;
        if (rt != t || dn != t) {
          r = (r * 200) >> 8;
          g = (g * 200) >> 8;
          b = (b * 200) >> 8;
        }
        const uint32_t age = (nw - t) & 65535u;
        if (age < 14u) {
          const int32_t k = (14 - (int32_t)age) * 7;
          r += k;
          g += k;
          b += k;
          if (r > 255) r = 255;
          if (g > 255) g = 255;
          if (b > 255) b = 255;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace Andamento
