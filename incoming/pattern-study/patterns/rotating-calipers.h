// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rotating Calipers
// Author:  patternflow-lab
// Lineage: rotating calipers (Michael Shamos, 1978, the name from Godfried Toussaint, 1983, years from memory), the monotone chain hull (A. M. Andrew, 1979, from memory), the minimum-area enclosing rectangle has a side along a hull edge (Herbert Freeman and Ruth Shapira, 1975, from memory); the cloud that morphs from disc to crescent, the width strip and the drawing original, pattern round 335
// Twin:    incoming/pattern-study/patterns/rotating-calipers.js (the JavaScript is the source of truth)
//
// The device's copy of Rotating Calipers, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic, and setup() builds the
// tables without libm: a parabola-and-one-step sine, a square root of a rank,
// four stroke profiles, a dot profile and two fades. A frame places up to 48
// points (two shape lookups, a lerp, a shear and a rotation each), sorts them
// by insertion from last frame's order, which is nearly sorted, finds the hull
// with Andrew's chain on integer cross products, sweeps two calipers once round
// over 64 angles (each caliper steps on only while the next corner is farther,
// so the sweep is a few dot products an angle, not one per corner), and scans
// the hull once for each of up to 4 pairs. Drawing walks a line along its long
// axis and touches only the 5 to 7 LED it covers there, so the 8 lines are a few
// thousand LED writes, and no pixel measures its distance to every line. The
// 64 by 128 by 3 frame it composes in is 24 KB taken once from PFMem in setup(),
// the statics are about 9 KB, and one pass over all LED at the end reads it
// back. Clocks are 32-bit microsecond integers that wrap by themselves, and the
// only 64-bit products are the four corners of the rectangle while it flashes.
// The study measures the frame at about 4.5 ms on the board.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RotatingCalipers {
const char* NAME = "Rotating Calipers";
const char* const KNOB_LABELS[4] = {"Cloud", "Pairs", "Points", "Wobble"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int MAXP = 48;
constexpr int STAGE_BOTTOM = 92;
constexpr int GP_TOP = 95;
constexpr int BASE_ROW = 122;
constexpr int BAR_MAX = 25;
constexpr int CX = 512;
constexpr int CY = 720;
constexpr int FLASH_US = 450000;
constexpr int PASS_US = 720000;

// knobs, opening where the Lab opens them
float cloud = 0.0f;
float pairs = 2.0f;
float points = 0.0f;
float wobble = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
uint16_t SQ8[256];   // square root of a 0..255 rank, 0..256
uint8_t PROF[4][32];
uint8_t ND[256];
uint16_t FALL[64];
uint16_t VF[128];
uint8_t* acc = nullptr;   // the frame being composed, 64 x 128 x 3

static const int PRIN[4] = {8, 6, 5, 8};
static const int PREACH[4] = {18, 17, 15, 19};

static const int BG_STAGE[3] = {5, 7, 18};
static const int BG_GRAPH[3] = {9, 12, 30};
static const int FILL[3] = {18, 27, 58};
static const int EDGE[3] = {112, 138, 212};
static const int PTC[3] = {140, 160, 215};
static const int PTH[3] = {205, 218, 250};
static const int BAR[3] = {20, 30, 70};
static const int CURVE[3] = {116, 150, 220};
static const int HAIR[3] = {42, 56, 108};
static const int PC[4][3] = {{70, 206, 222}, {240, 118, 100}, {130, 220, 120}, {176, 140, 240}};
static const int MINC[3] = {208, 255, 240};
static const int MAXC[3] = {255, 228, 150};
static const int AREAC[3] = {255, 206, 236};

bool ready = false;
int n = 0, ordN = 0, hn = 0;
int ang[MAXP], rad[MAXP];
uint32_t wp1[MAXP], wp2[MAXP], wr1[MAXP], wr2[MAXP], dp1[MAXP], dp2[MAXP], dr1[MAXP], dr2[MAXP];
int px[MAXP], py[MAXP], ord[MAXP], hv[2 * MAXP + 2];
uint8_t onHull[MAXP];
int vlit[MAXP];
int w[64];
int cmin = 0, cmax = 0, cA = 0;
int cloudS = 0;
int pa[4];
uint32_t off[4];
uint32_t theta = 0x1a000000u;
uint32_t cR1 = 0x11111111u, cR2 = 0x6a09e667u, cS1 = 0x3c6ef372u, cS2 = 0x510e527fu, cW1 = 0x1f83d9abu, cW2 = 0x9b05688cu;
uint32_t cV1 = 0x5be0cd19u, cV2 = 0x428a2f98u, cH1 = 0x71374491u, cT1 = 0x00000000u, cT2 = 0x80000000u;
int uid[4], lid[4], wpair[4], colPrev[4];
int prevId[8];
int flT[8], flA[8], flB[8];
int fMinT = 0, fMinU = 0, fMinL = 0, fMaxT = 0, fMaxU = 0, fMaxL = 0, fRectT = 0, fRectA = 0;
int xl[128], xr[128];

inline int iabs(int a) { return a < 0 ? -a : a; }
inline int imin(int a, int b) { return a < b ? a : b; }

int isqrt(int v) {
  int r = 0, bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

// 255 inside v0, 0 beyond v1, a smoothstep between
inline int soft(int v0, int v1, int v) {
  int t = ((v1 - v) * 255) / (v1 - v0);
  t = t < 0 ? 0 : t > 255 ? 255 : t;
  return (t * t * (765 - 2 * t)) / 65025;
}

// one 32-bit random draw, in the order the JavaScript draws Math.random()
inline uint32_t rnd32() { return esp_random(); }

inline uint32_t offOf(int np, int p) {
  const int q = p % np;
  return (uint32_t)((uint64_t)q * (4294967296ull / (uint32_t)np));
}

void init(int cloudT, int np) {
  for (int i = 0; i < MAXP; i++) {
    const uint32_t r1 = rnd32();
    ang[i] = (i * 40503 + (int)((r1 >> 16) & 0x0fffu) - 0x0800) & 0xffff;
    rad[i] = (int)(rnd32() >> 24);
    wp1[i] = rnd32();
    wp2[i] = rnd32();
    wr1[i] = 540u + ((rnd32() >> 16) % 900u);
    wr2[i] = 540u + ((rnd32() >> 16) % 900u);
    dp1[i] = rnd32();
    dp2[i] = rnd32();
    dr1[i] = 66u + ((rnd32() >> 16) % 100u);
    dr2[i] = 66u + ((rnd32() >> 16) % 100u);
  }
  cloudS = cloudT << 4;
  for (int p = 0; p < 4; p++) {
    off[p] = offOf(np, p);
    pa[p] = p < np ? 4096 : 0;
    colPrev[p] = (int)((theta + off[p]) >> 26);
    prevId[2 * p] = -1;
    prevId[2 * p + 1] = -1;
  }
  ready = true;
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int y = (i * (512 - i)) >> 2;
    const int v = y + (((((y * y) >> 14) - y) * 230) >> 10);
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  for (int i = 0; i < 256; i++) SQ8[i] = (uint16_t)isqrt((i * 65536) / 255);
  for (int k = 0; k < 4; k++)
    for (int i = 0; i < 32; i++) PROF[k][i] = (uint8_t)soft(PRIN[k], PREACH[k], i);
  for (int i = 0; i < 256; i++) ND[i] = (uint8_t)soft(420, 1000, isqrt((i * 1000000) >> 8));
  for (int i = 0; i < 64; i++) {
    int t = ((i - 10) * 255) / 30;
    t = t < 0 ? 0 : t > 255 ? 255 : t;
    FALL[i] = (uint16_t)(256 - ((((t * t * (765 - 2 * t)) / 65025) * 200) >> 8));
  }
  for (int y = 0; y < 128; y++) {
    const int v = 256 - (y - 76) * 12;
    VF[y] = (uint16_t)(y <= 76 ? 256 : (v < 64 ? 64 : v));
  }
  acc = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  for (int k = 0; k < 8; k++) prevId[k] = -1;
}

// ---- the five shapes, each point's place in it in sixteenths of a LED about the middle
int TX = 0, TY = 0;
void shape(int k, int i, int ca, int sa, int r8, int ai) {
  if (k == 0) {
    const int rr = (372 * (int)SQ8[r8]) >> 8;
    TX = (rr * ca) >> 14;
    TY = (rr * sa) >> 14;
  } else if (k == 1) {
    const int rr = (380 * (int)SQ8[r8]) >> 8;
    TX = (rr * ca) >> 14;
    TY = (((rr * sa) >> 14) * 100) >> 8;
  } else if (k == 2) {
    const int rr = (372 * (214 + ((r8 * 42) >> 8))) >> 8;
    TX = (rr * ca) >> 14;
    TY = (rr * sa) >> 14;
  } else if (k == 3) {
    const int rb = (108 * (int)SQ8[r8]) >> 8;
    const int side = i & 1;
    TX = (side ? 240 : -240) + ((rb * ca) >> 14);
    TY = (side ? -30 : 30) + ((rb * sa) >> 14);
  } else {
    const int al = ((ai - 512) * 370) >> 9;
    const int aa = al < 0 ? -al : al;
    const int taper = SIN[(((aa * 177) >> 8) + 256) & 1023];
    const int rr = 380 - ((((215 * taper) >> 14) * r8) >> 8);
    const int dir = (al + 512) & 1023;
    TX = ((rr * SIN[(dir + 256) & 1023]) >> 14) + 68;
    TY = (rr * SIN[dir]) >> 14;
  }
}

void place(int np_, int amp) {
  // the shape wanders about where the knob puts it, folded back at the ends
  int cw = cloudS + ((SIN[cT1 >> 22] * 900) >> 14) + ((SIN[cT2 >> 22] * 700) >> 14);
  cw = cw < 0 ? -cw : cw > 16384 ? 32768 - cw : cw;
  const int pos8 = cw >> 4;
  int s = pos8 >> 8;
  if (s > 3) s = 3;
  const int f = pos8 - (s << 8);
  const int shq = (SIN[cH1 >> 22] * 80) >> 14;
  const int sxq = 256 + ((SIN[cS1 >> 22] * 48) >> 14);
  const int syq = 256 + ((SIN[cS2 >> 22] * 48) >> 14);
  const int psi = (int)(((cR1 >> 22) + (uint32_t)((SIN[cR2 >> 22] * 90) >> 14)) & 1023u);
  const int cs = SIN[(psi + 256) & 1023];
  const int sn = SIN[psi];
  const int ox = CX + ((SIN[cW1 >> 22] * 96) >> 14);
  const int oy = CY + ((SIN[cW2 >> 22] * 224) >> 14);
  for (int i = 0; i < np_; i++) {
    const int ai = ang[i] >> 6;
    const int ca = SIN[(ai + 256) & 1023];
    const int sa = SIN[ai];
    const int r8 = rad[i];
    shape(s, i, ca, sa, r8, ai);
    const int x0 = TX, y0 = TY;
    shape(s + 1, i, ca, sa, r8, ai);
    int x = x0 + (((TX - x0) * f) >> 8);
    int y = y0 + (((TY - y0) * f) >> 8);
    x = ((x + ((y * shq) >> 8)) * sxq) >> 8;
    y = (y * syq) >> 8;
    const int xr_ = (x * cs - y * sn) >> 14;
    const int yr_ = (x * sn + y * cs) >> 14;
    int X = ox + xr_ + ((amp * SIN[wp1[i] >> 22]) >> 14) + ((56 * SIN[dp1[i] >> 22]) >> 14);
    int Y = oy + yr_ + ((amp * SIN[wp2[i] >> 22]) >> 14) + ((56 * SIN[dp2[i] >> 22]) >> 14);
    X = X < 48 ? 48 : X > 976 ? 976 : X;
    Y = Y < 64 ? 64 : Y > 1376 ? 1376 : Y;
    px[i] = X;
    py[i] = Y;
  }
}

// ---- the hull: points sorted by x then y then number, Andrew's monotone chain on integer cross products
inline bool less(int i, int j) {
  if (px[i] != px[j]) return px[i] < px[j];
  if (py[i] != py[j]) return py[i] < py[j];
  return i < j;
}
inline int cross(int a, int b, int c) {
  return (px[b] - px[a]) * (py[c] - py[a]) - (py[b] - py[a]) * (px[c] - px[a]);
}
void buildHull(int np_) {
  if (ordN != np_) {
    for (int i = 0; i < np_; i++) ord[i] = i;
    ordN = np_;
  }
  for (int a = 1; a < np_; a++) {
    const int v = ord[a];
    int b = a - 1;
    while (b >= 0 && less(v, ord[b])) {
      ord[b + 1] = ord[b];
      b--;
    }
    ord[b + 1] = v;
  }
  int k = 0;
  for (int j = 0; j < np_; j++) {
    const int p = ord[j];
    while (k >= 2 && cross(hv[k - 2], hv[k - 1], p) <= 0) k--;
    hv[k++] = p;
  }
  const int t = k + 1;
  for (int j = np_ - 2; j >= 0; j--) {
    const int p = ord[j];
    while (k >= t && cross(hv[k - 2], hv[k - 1], p) <= 0) k--;
    hv[k++] = p;
  }
  hn = k > 1 ? k - 1 : k;
}

inline int dotv(int j, int nx, int ny) { return px[hv[j]] * nx + py[hv[j]] * ny; }

// the width of the hull at 64 angles, 0 to 180 degrees, by sweeping two calipers once round
void sweep() {
  if (hn < 3) {
    for (int c = 0; c < 64; c++) w[c] = 0;
    return;
  }
  int a = 4;
  int nx = SIN[(a + 256) & 1023];
  int ny = SIN[a];
  int jh = 0, jl = 0;
  int hi = dotv(0, nx, ny);
  int lo = hi;
  for (int j = 1; j < hn; j++) {
    const int d = dotv(j, nx, ny);
    if (d > hi) {
      hi = d;
      jh = j;
    }
    if (d < lo) {
      lo = d;
      jl = j;
    }
  }
  w[0] = (hi - lo) >> 14;
  for (int c = 1; c < 64; c++) {
    a = c * 8 + 4;
    nx = SIN[(a + 256) & 1023];
    ny = SIN[a];
    int cur = dotv(jh, nx, ny);
    for (int g = 0; g < hn; g++) {
      const int nj = jh + 1 == hn ? 0 : jh + 1;
      const int d = dotv(nj, nx, ny);
      if (d > cur) {
        jh = nj;
        cur = d;
      } else {
        break;
      }
    }
    hi = cur;
    cur = dotv(jl, nx, ny);
    for (int g = 0; g < hn; g++) {
      const int nj = jl + 1 == hn ? 0 : jl + 1;
      const int d = dotv(nj, nx, ny);
      if (d < cur) {
        jl = nj;
        cur = d;
      } else {
        break;
      }
    }
    lo = cur;
    w[c] = (hi - lo) >> 14;
  }
}

// the corners a pair of lines at angle a (0..1023) touches: the points with the most and the least of the normal
int SU = 0, SL = 0, SHI = 0, SLO = 0;
void support(int a) {
  const int nx = SIN[(a + 256) & 1023];
  const int ny = SIN[a];
  int jh = 0, jl = 0;
  int hi = dotv(0, nx, ny);
  int lo = hi;
  for (int j = 1; j < hn; j++) {
    const int d = dotv(j, nx, ny);
    if (d > hi) {
      hi = d;
      jh = j;
    }
    if (d < lo) {
      lo = d;
      jl = j;
    }
  }
  SU = hv[jh];
  SL = hv[jl];
  SHI = hi;
  SLO = lo;
}

inline bool inRange(int c, int prev, int moved) { return ((c - prev - 1) & 63) < moved; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cloud, -1.0f, 3.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &pairs, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &points, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &wobble, 0.0f, 1.0f, 1.0f / 48.0f);
  int np = PFMath::ifloor(pairs + 0.5f);
  np = np < 1 ? 1 : np > 4 ? 4 : np;
  const int cloudT = PFMath::ifloor((cloud + 1.0f) * 256.0f + 0.5f);
  const int cnt = PFMath::ifloor(28.0f + 20.0f * points + 0.5f);
  const int amp = PFMath::ifloor(wobble * 120.0f);
  if (!ready) init(cloudT, np);
  n = cnt;

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  cR1 += us * 27u;
  cR2 += us * 40u;
  cS1 += us * 81u;
  cS2 += us * 56u;
  cW1 += us * 91u;
  cW2 += us * 71u;
  cV1 += us * 187u;
  cV2 += us * 116u;
  cH1 += us * 64u;
  cT1 += us * 52u;
  cT2 += us * 33u;
  for (int i = 0; i < MAXP; i++) {
    wp1[i] += us * wr1[i];
    wp2[i] += us * wr2[i];
    dp1[i] += us * dr1[i];
    dp2[i] += us * dr2[i];
  }
  // the lines turn, their speed on two rhythms
  const int rate = 160 + ((55 * SIN[cV1 >> 22]) >> 14) + ((22 * SIN[cV2 >> 22]) >> 14);
  theta += us * (uint32_t)rate;

  // what the knobs ask for glides in
  const int fS = imin(200, (int)((us * 48u) >> 16));
  cloudS += (((cloudT << 4) - cloudS) * fS) >> 8;
  const int fP = imin(200, (int)((us * 56u) >> 16));
  for (int p = 0; p < 4; p++) {
    pa[p] += (((p < np ? 4096 : 0) - pa[p]) * fP) >> 8;
    const int d = (int)(offOf(np, p) - off[p]);
    off[p] += (uint32_t)(((d >> 8) * fP) >> 8);
  }

  place(cnt, amp);
  buildHull(cnt);
  // which points are corners, and how lit they are
  for (int i = 0; i < MAXP; i++) onHull[i] = 0;
  if (hn >= 3)
    for (int j = 0; j < hn; j++) onHull[hv[j]] = 1;
  const int fv = imin(200, (int)((us * 140u) >> 16));
  for (int i = 0; i < MAXP; i++) {
    if (i >= cnt) vlit[i] = 0;
    else vlit[i] += (((onHull[i] ? 255 : 0) - vlit[i]) * fv) >> 8;
  }
  sweep();

  // what the curve holds: the narrowest width, the widest (the diameter), the rectangle of least area
  int mn = 0, mx = 0;
  for (int c = 1; c < 64; c++) {
    if (w[c] < w[mn]) mn = c;
    if (w[c] > w[mx]) mx = c;
  }
  int ca = 0;
  int best = w[0] * w[32];
  for (int c = 1; c < 32; c++) {
    const int ar = w[c] * w[c + 32];
    if (ar < best) {
      best = ar;
      ca = c;
    }
  }
  cmin = mn;
  cmax = mx;
  cA = ca;

  // the pairs: corners touched, the width, a jump of corner, a pass over what the curve holds
  for (int p = 0; p < 4; p++) {
    const int pal = pa[p] >> 4;
    const uint32_t ph = theta + off[p];
    const int colNew = (int)(ph >> 26);
    const int moved = (colNew - colPrev[p]) & 63;
    uid[p] = -1;
    lid[p] = -1;
    if (pal > 0 && hn >= 3) {
      support((int)(ph >> 23));
      uid[p] = SU;
      lid[p] = SL;
      wpair[p] = (SHI - SLO) >> 14;
      if (pal >= 128) {
        for (int s = 0; s < 2; s++) {
          const int k = 2 * p + s;
          const int id = s ? SL : SU;
          const int pv = prevId[k];
          if (pv >= 0 && pv != id && flT[k] <= 270000) {
            flA[k] = pv;
            flB[k] = id;
            flT[k] = FLASH_US;
          }
        }
        if (moved > 0 && moved <= 16) {
          if (inRange(mn, colPrev[p], moved)) {
            fMinT = PASS_US;
            fMinU = SU;
            fMinL = SL;
          }
          if (inRange(mx, colPrev[p], moved)) {
            fMaxT = PASS_US;
            fMaxU = SU;
            fMaxL = SL;
          }
          if (inRange(ca, colPrev[p], moved) || inRange(ca + 32, colPrev[p], moved)) {
            fRectT = PASS_US;
            fRectA = ca * 8 + 4;
          }
        }
      }
      prevId[2 * p] = SU;
      prevId[2 * p + 1] = SL;
    } else {
      prevId[2 * p] = -1;
      prevId[2 * p + 1] = -1;
    }
    colPrev[p] = colNew;
  }
  const int usi = (int)us;
  for (int k = 0; k < 8; k++) flT[k] = flT[k] > usi ? flT[k] - usi : 0;
  fMinT = fMinT > usi ? fMinT - usi : 0;
  fMaxT = fMaxT > usi ? fMaxT - usi : 0;
  fRectT = fRectT > usi ? fRectT - usi : 0;
}

// ---- drawing
inline void put(int x, int y, int r, int g, int b, int al) {
  uint8_t* o = acc + (y * 64 + x) * 3;
  o[0] = (uint8_t)(o[0] + (((r - o[0]) * al) >> 8));
  o[1] = (uint8_t)(o[1] + (((g - o[1]) * al) >> 8));
  o[2] = (uint8_t)(o[2] + (((b - o[2]) * al) >> 8));
}

void fillRect(int x0, int y0, int x1, int y1, const int* col, int al) {
  if (x0 < 0) x0 = 0;
  if (x1 > 63) x1 = 63;
  if (y0 < 0) y0 = 0;
  if (y1 > 127) y1 = 127;
  for (int y = y0; y <= y1; y++)
    for (int x = x0; x <= x1; x++) put(x, y, col[0], col[1], col[2], al);
}

// a soft stroke from (ax, ay) to (bx, by) in sixteenths of a LED, walked along its long axis; with fall the
// stroke fades with distance from (tx, ty) and down the last rows of the stage
void stroke(int ax, int ay, int bx, int by, int kind, const int* col, int a, bool fall, int tx, int ty, int y0c, int y1c) {
  const int dx = bx - ax;
  const int dy = by - ay;
  const int adx = dx < 0 ? -dx : dx;
  const int ady = dy < 0 ? -dy : dy;
  if (adx == 0 && ady == 0) return;
  const int L = isqrt(dx * dx + dy * dy);
  const uint8_t* prof = PROF[kind];
  const int reach8 = PREACH[kind];
  const int rq = reach8 * 2;
  const int r = col[0], g = col[1], b = col[2];
  if (adx >= ady) {
    const int cosf = (adx << 8) / L;
    const int sl = (dy * 4096) / dx;
    const int vq = ((rq << 8) / cosf) + 8;
    int xs0 = (ax < bx ? ax : bx) >> 4;
    int xs1 = (ax < bx ? bx : ax) >> 4;
    if (xs0 < 0) xs0 = 0;
    if (xs1 > 63) xs1 = 63;
    for (int x = xs0; x <= xs1; x++) {
      const int xc = x * 16 + 8;
      const int yc = ay + (((xc - ax) * sl) >> 12);
      int ys0 = (yc - vq) >> 4;
      int ys1 = (yc + vq) >> 4;
      if (ys0 < y0c) ys0 = y0c;
      if (ys1 > y1c) ys1 = y1c;
      int f = 256;
      if (fall) {
        const int al = (xc > tx ? xc - tx : tx - xc) >> 4;
        f = FALL[al > 63 ? 63 : al];
      }
      for (int y = ys0; y <= ys1; y++) {
        const int dyq = y * 16 + 8 - yc;
        const int d = (((dyq < 0 ? -dyq : dyq) * cosf) >> 8) >> 1;
        if (d >= reach8) continue;
        int al = (prof[d] * a) >> 8;
        if (fall) al = (al * ((f * VF[y]) >> 8)) >> 8;
        if (al > 0) put(x, y, r, g, b, al);
      }
    }
  } else {
    const int cosf = (ady << 8) / L;
    const int sl = (dx * 4096) / dy;
    const int vq = ((rq << 8) / cosf) + 8;
    int ys0 = (ay < by ? ay : by) >> 4;
    int ys1 = (ay < by ? by : ay) >> 4;
    if (ys0 < y0c) ys0 = y0c;
    if (ys1 > y1c) ys1 = y1c;
    for (int y = ys0; y <= ys1; y++) {
      const int yc = y * 16 + 8;
      const int xc = ax + (((yc - ay) * sl) >> 12);
      int xs0 = (xc - vq) >> 4;
      int xs1 = (xc + vq) >> 4;
      if (xs0 < 0) xs0 = 0;
      if (xs1 > 63) xs1 = 63;
      int f = 256;
      if (fall) {
        const int al = (yc > ty ? yc - ty : ty - yc) >> 4;
        f = (FALL[al > 63 ? 63 : al] * VF[y]) >> 8;
      }
      for (int x = xs0; x <= xs1; x++) {
        const int dxq = x * 16 + 8 - xc;
        const int d = (((dxq < 0 ? -dxq : dxq) * cosf) >> 8) >> 1;
        if (d >= reach8) continue;
        int al = (prof[d] * a) >> 8;
        if (fall) al = (al * f) >> 8;
        if (al > 0) put(x, y, r, g, b, al);
      }
    }
  }
}

// a round dot of radius rq (sixteenths of a LED) at (cx, cy)
void dot(int cx, int cy, int rq, const int* col, int a, int y0c, int y1c) {
  int x0 = (cx - rq) >> 4;
  int x1 = (cx + rq) >> 4;
  int y0 = (cy - rq) >> 4;
  int y1 = (cy + rq) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > 63) x1 = 63;
  if (y0 < y0c) y0 = y0c;
  if (y1 > y1c) y1 = y1c;
  const int rr = rq * rq;
  const int inv = (1 << 24) / rr;
  for (int y = y0; y <= y1; y++) {
    const int dyq = y * 16 + 8 - cy;
    const int dy2 = dyq * dyq;
    for (int x = x0; x <= x1; x++) {
      const int dxq = x * 16 + 8 - cx;
      const int d2 = dxq * dxq + dy2;
      if (d2 >= rr) continue;
      const int al = (ND[(d2 * inv) >> 16] * a) >> 8;
      if (al > 0) put(x, y, col[0], col[1], col[2], al);
    }
  }
}

inline void lighten(const int* c, int k, int* out) {
  out[0] = c[0] + (((255 - c[0]) * k) >> 8);
  out[1] = c[1] + (((255 - c[1]) * k) >> 8);
  out[2] = c[2] + (((255 - c[2]) * k) >> 8);
}
inline int ease(int t, int T) {
  const int e = (t * 255) / T;
  return (e * e) >> 8;
}
inline int curveY(int wd) {
  const int h = (wd * 23) >> 6;
  return BASE_ROW * 16 - (h > 400 ? 400 : h);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !acc) {
    PFCanvas::present();
    return;
  }

  // the ground
  for (int y = 0; y < FRAME_H; y++) {
    const int* c = y < GP_TOP ? BG_STAGE : BG_GRAPH;
    for (int x = 0; x < FRAME_W; x++) {
      uint8_t* o = acc + (y * FRAME_W + x) * 3;
      o[0] = (uint8_t)c[0];
      o[1] = (uint8_t)c[1];
      o[2] = (uint8_t)c[2];
    }
  }

  // ---- the graph: the width of the hull at each angle
  for (int c = 0; c < 64; c++) {
    int h = (w[c] * 23) >> 10;
    int fr = ((w[c] * 23) & 1023) >> 2;
    if (h >= BAR_MAX) {
      h = BAR_MAX;
      fr = 0;
    }
    for (int y = BASE_ROW - h; y < BASE_ROW; y++) {
      const int k = 150 + (((BASE_ROW - y) * 106) >> 5);
      put(c, y, (BAR[0] * k) >> 8, (BAR[1] * k) >> 8, (BAR[2] * k) >> 8, 256);
    }
    if (h > 1) fillRect(c, BASE_ROW - h, c, BASE_ROW - h + 1, CURVE, 256);
    else if (h > 0) put(c, BASE_ROW - h, CURVE[0], CURVE[1], CURVE[2], 256);
    if (fr > 0) put(c, BASE_ROW - h - 1, CURVE[0], CURVE[1], CURVE[2], fr);
  }
  fillRect(0, BASE_ROW, 63, BASE_ROW, HAIR, 256);
  // what the curve holds, as ticks under it, and their flare
  const int eMin = fMinT > 0 ? ease(fMinT, PASS_US) : 0;
  const int eMax = fMaxT > 0 ? ease(fMaxT, PASS_US) : 0;
  const int eRect = fRectT > 0 ? ease(fRectT, PASS_US) : 0;
  if (hn >= 3) {
    const int tickAt[4] = {cmin, cmax, cA, (cA + 32) & 63};
    const int* tickCol[4] = {MINC, MAXC, AREAC, AREAC};
    const int tickE[4] = {eMin, eMax, eRect, eRect};
    for (int t = 0; t < 4; t++) {
      const int c = tickAt[t];
      const int e = tickE[t];
      fillRect(c, BASE_ROW + 1, c + 1, BASE_ROW + 3, tickCol[t], 200 + ((e * 55) >> 8));
      if (e > 0) {
        fillRect(c, BASE_ROW + 4, c + 1, BASE_ROW + 5, tickCol[t], e);
        dot(c * 16 + 16, curveY(w[c]), 88, tickCol[t], e, GP_TOP, 127);
      }
    }
  }
  // each pair is a marker running along the curve
  for (int p = 0; p < 4; p++) {
    const int pal = pa[p] >> 4;
    if (pal == 0 || hn < 3) continue;
    const uint32_t a32 = theta + off[p];
    const int mx = (int)((a32 >> 22) & 1023u);
    const int mxp = mx < 8 ? 8 : mx > 1016 ? 1016 : mx;
    stroke(mxp, 98 * 16, mxp, BASE_ROW * 16, 2, PC[p], (120 * pal) >> 8, false, 0, 0, 96, BASE_ROW);
  }
  for (int p = 0; p < 4; p++) {
    const int pal = pa[p] >> 4;
    if (pal == 0 || hn < 3) continue;
    const uint32_t a32 = theta + off[p];
    const int mx = (int)((a32 >> 22) & 1023u);
    int lc[3];
    lighten(PC[p], 150, lc);
    dot(mx, curveY(wpair[p]), 56, PC[p], pal, GP_TOP, 127);
    dot(mx, curveY(wpair[p]), 26, lc, pal, GP_TOP, 127);
  }

  // ---- the cloud's hull: a faint fill and a 2 LED outline
  if (hn >= 3) {
    for (int y = 0; y <= STAGE_BOTTOM; y++) {
      xl[y] = 100000;
      xr[y] = -100000;
    }
    for (int j = 0; j < hn; j++) {
      const int a = hv[j];
      const int b = hv[j + 1 == hn ? 0 : j + 1];
      const int ax = px[a], ay = py[a], bx = px[b], by = py[b];
      if (ay == by) continue;
      const int y0 = ay < by ? ay : by;
      const int y1 = ay < by ? by : ay;
      const int sl = ((bx - ax) * 4096) / (by - ay);
      const int r0 = (y0 + 7) >> 4;
      const int r1 = ((y1 + 7) >> 4) - 1;
      for (int y = r0; y <= r1; y++) {
        const int x = ax + ((((y * 16 + 8) - ay) * sl) >> 12);
        if (x < xl[y]) xl[y] = x;
        if (x > xr[y]) xr[y] = x;
      }
    }
    for (int y = 0; y <= STAGE_BOTTOM; y++) {
      if (xl[y] > xr[y]) continue;
      int x0 = (xl[y] + 7) >> 4;
      int x1 = (xr[y] - 8) >> 4;
      if (x0 < 0) x0 = 0;
      if (x1 > 63) x1 = 63;
      for (int x = x0; x <= x1; x++) put(x, y, FILL[0], FILL[1], FILL[2], 256);
    }
    for (int j = 0; j < hn; j++) {
      const int a = hv[j];
      const int b = hv[j + 1 == hn ? 0 : j + 1];
      stroke(px[a], py[a], px[b], py[b], 1, EDGE, 235, false, 0, 0, 0, STAGE_BOTTOM);
    }
  }
  // ---- the points: corners of the hull brighter and larger, and larger the fewer there are
  const int rp = 28 + (((48 - n) * 20) >> 5);
  for (int i = 0; i < n; i++) {
    const int v = vlit[i];
    int col[3];
    col[0] = PTC[0] + (((PTH[0] - PTC[0]) * v) >> 8);
    col[1] = PTC[1] + (((PTH[1] - PTC[1]) * v) >> 8);
    col[2] = PTC[2] + (((PTH[2] - PTC[2]) * v) >> 8);
    dot(px[i], py[i], rp + ((14 * v) >> 8), col, 165 + ((80 * v) >> 8), 0, STAGE_BOTTOM);
  }

  // ---- the calipers
  if (hn >= 3) {
    // the more pairs are shown, the fainter each line
    const int sumPa = pa[0] + pa[1] + pa[2] + pa[3];
    const int lineA = 256 - (((sumPa - 4096) * 22) >> 12);
    for (int p = 0; p < 4; p++) {
      const int pal = pa[p] >> 4;
      if (pal == 0 || uid[p] < 0) continue;
      const int u = uid[p];
      const int l = lid[p];
      // the width between the two corners the pair touches
      stroke(px[u], py[u], px[l], py[l], 2, PC[p], (110 * pal) >> 8, false, 0, 0, 0, STAGE_BOTTOM);
      const int a = (int)(((theta + off[p]) >> 23) & 1023u);
      const int tdx = (-SIN[a] * 3200) >> 14;
      const int tdy = (SIN[(a + 256) & 1023] * 3200) >> 14;
      for (int s = 0; s < 2; s++) {
        const int q = s ? l : u;
        const int k = 2 * p + s;
        const int boost = flT[k] > 0 ? ease(flT[k], FLASH_US) : 0;
        int lc[3];
        lighten(PC[p], (boost * 140) >> 8, lc);
        const int* col = boost > 0 ? lc : PC[p];
        stroke(px[q] - tdx, py[q] - tdy, px[q] + tdx, py[q] + tdy, 0, col, ((((175 * lineA) >> 8) + ((80 * boost) >> 8)) * pal) >> 8, true, px[q], py[q], 0, STAGE_BOTTOM);
      }
    }
    // the edge a line has just left, glowing
    for (int k = 0; k < 8; k++) {
      if (flT[k] == 0) continue;
      const int a = flA[k];
      const int b = flB[k];
      if (a >= n || b >= n) continue;
      const int e = ease(flT[k], FLASH_US);
      int col[3];
      lighten(PC[k >> 1], 120, col);
      stroke(px[a], py[a], px[b], py[b], 3, col, (e * 230) >> 8, false, 0, 0, 0, STAGE_BOTTOM);
      dot(px[a], py[a], 56, col, e >> 1, 0, STAGE_BOTTOM);
      dot(px[b], py[b], 56, col, e >> 1, 0, STAGE_BOTTOM);
    }
    // the finds
    if (eMin > 0 && fMinU < n && fMinL < n) {
      stroke(px[fMinU], py[fMinU], px[fMinL], py[fMinL], 3, MINC, eMin, false, 0, 0, 0, STAGE_BOTTOM);
      dot(px[fMinU], py[fMinU], 92, MINC, eMin, 0, STAGE_BOTTOM);
      dot(px[fMinL], py[fMinL], 92, MINC, eMin, 0, STAGE_BOTTOM);
    }
    if (eMax > 0 && fMaxU < n && fMaxL < n) {
      stroke(px[fMaxU], py[fMaxU], px[fMaxL], py[fMaxL], 3, MAXC, eMax, false, 0, 0, 0, STAGE_BOTTOM);
      dot(px[fMaxU], py[fMaxU], 92, MAXC, eMax, 0, STAGE_BOTTOM);
      dot(px[fMaxL], py[fMaxL], 92, MAXC, eMax, 0, STAGE_BOTTOM);
    }
    if (eRect > 0) {
      // the rectangle of least area: four support lines, two at the angle and two at right angles to it
      const int a1 = fRectA & 1023;
      const int n1x = SIN[(a1 + 256) & 1023];
      const int n1y = SIN[a1];
      const int n2x = -n1y;
      const int n2y = n1x;
      support(a1);
      const int h1 = SHI, l1 = SLO;
      support((a1 + 256) & 1023);
      const int h2 = SHI, l2 = SLO;
      const int uu[4] = {l1, h1, h1, l1};
      const int vv[4] = {l2, l2, h2, h2};
      int cx[4], cy[4];
      for (int q = 0; q < 4; q++) {
        cx[q] = (int)((((int64_t)uu[q] * n1x) + ((int64_t)vv[q] * n2x)) >> 28);
        cy[q] = (int)((((int64_t)uu[q] * n1y) + ((int64_t)vv[q] * n2y)) >> 28);
      }
      for (int q = 0; q < 4; q++) {
        const int r = (q + 1) & 3;
        stroke(cx[q], cy[q], cx[r], cy[r], 3, AREAC, eRect, false, 0, 0, 0, STAGE_BOTTOM);
      }
      for (int q = 0; q < 4; q++) dot(cx[q], cy[q], 64, AREAC, eRect, 0, STAGE_BOTTOM);
    }
    // the corners each pair touches, the first pair's the largest, so that a corner shared by pairs shows each colour
    for (int p = 0; p < 4; p++) {
      const int pal = pa[p] >> 4;
      if (pal == 0 || uid[p] < 0) continue;
      const int rq = 66 - 9 * p;
      int lc[3];
      lighten(PC[p], 150, lc);
      for (int s = 0; s < 2; s++) {
        const int q = s ? lid[p] : uid[p];
        dot(px[q], py[q], rq, PC[p], pal, 0, STAGE_BOTTOM);
        dot(px[q], py[q], (rq * 5) >> 3, lc, pal, 0, STAGE_BOTTOM);
      }
    }
  }

  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const uint8_t* o = acc + (y * FRAME_W + x) * 3;
      PFCanvas::setPixel(x, y, o[0], o[1], o[2]);
    }
  PFCanvas::present();
}
}  // namespace RotatingCalipers
