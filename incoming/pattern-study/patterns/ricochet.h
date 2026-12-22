// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ricochet
// Author:  patternflow-lab
// Lineage: interreflection, the light surfaces throw on to each other as radiosity counts it (Goral, Torrance, Greenberg and Battaile, 1984), drawn here as ray optics with mirror images of the lamp
// Twin:    incoming/pattern-study/patterns/ricochet.js (the JavaScript is the source of truth)
//
// The device's copy of Ricochet, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, and every table is built from integer
// arithmetic, so this copy and the JavaScript build the same ones and draw
// esp_random() in the order the JavaScript draws Math.random(). A shadow or a
// beam is a handful of half-planes; each row finds the span its half-planes
// leave with one division per half-plane, and each LED in the span takes a
// multiply and a shift per half-plane for its edge coverage. A beam's light
// is the lamp's falloff from the lamp's mirror image, one table read. The four
// LED-sized buffers and the falloff table come from PFMem. No libm call runs
// after setup(), and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Ricochet {
const char* NAME = "Ricochet";
const char* const KNOB_LABELS[4] = {"Silver", "Mirrors", "Height", "Hues"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int MAXM = 8;   // mirrors simulated; the first n stand in the room
constexpr int MAXB = 8;   // first beams, the brightest
constexpr int MAX2 = 4;   // second beams, the brightest
constexpr int MAXO = 4;   // occluders a beam checks
constexpr int HP = 7;     // half-planes a region holds
constexpr int32_t SEC = 1000000;

// knobs, opening where the Lab opens them
float silverK = 0.0f;
float mirrorsK = 2.0f;
float heightK = 0.0f;
float huesK = 0.06f;

static int16_t SIN[1025];   // Q14, 1024 steps a turn
static uint8_t TONE[4096];  // 255 (1 - e^(-i/1024))
static int16_t SS[257];     // smoothstep, Q12
static uint8_t SQ[1156];    // whole square roots up to 34, for the lamp's disc
static int32_t EXP4[129];   // 256 * 4^((i - 64)/64)
static uint8_t HR[256], HG[256], HB[256];

static const uint8_t STOPS[8][3] = {
    {255, 36, 36},    // red
    {255, 140, 16},   // amber
    {210, 236, 24},   // lime
    {36, 232, 72},    // green
    {16, 214, 206},   // teal
    {36, 104, 255},   // blue
    {150, 48, 255},   // violet
    {255, 36, 176},   // magenta
};

// from PFMem: the beams' light in Q12 per channel, then the frame's 0..255; what reaches the floor
// of the lamp's own light, 255 for all of it; the falloff table
static uint16_t* LR = nullptr;
static uint16_t* LG = nullptr;
static uint16_t* LB = nullptr;
static uint8_t* TR = nullptr;
static uint8_t* TG = nullptr;
static uint8_t* TB = nullptr;
static uint16_t* FALL = nullptr;  // 4096 (1 + d^2/h^2)^-0.75, by 64 d^2/h^2
static uint16_t* DR = nullptr;    // the lamp's warm white at the tone curve's exposure, by channel
static uint16_t* DG = nullptr;
static uint16_t* DB = nullptr;

static uint32_t isqrt(uint32_t n) {
  uint32_t r = 0;
  uint32_t b = 1u << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndIn(int32_t a, int32_t b) {
  const uint64_t r = rnd32();
  return a + (int32_t)((r * (uint64_t)(uint32_t)(b - a)) >> 32);
}
static inline int32_t m16(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 16); }
static inline int32_t clampV(int32_t v) { return v < -24576 ? -24576 : v > 24576 ? 24576 : v; }
static inline bool due(int32_t t, int32_t at) { return (int32_t)((uint32_t)t - (uint32_t)at) >= 0; }
static inline int32_t wadd(int32_t a, int32_t b) { return (int32_t)((uint32_t)a + (uint32_t)b); }
// Math.ceil and Math.floor of n / d for d > 0
static inline int32_t cdiv(int32_t n, int32_t d) { return n >= 0 ? (n + d - 1) / d : -((-n) / d); }
static inline int32_t fdiv(int32_t n, int32_t d) { return n >= 0 ? n / d : -((-n + d - 1) / d); }

// the room
static int32_t st_t;
static int32_t lx, ly, lvx, lvy, ltx, lty, lnext;
static int32_t cx[MAXM], cy[MAXM], vx_[MAXM], vy_[MAXM], tx[MAXM], ty[MAXM], nextT[MAXM];
static int32_t ang[MAXM], w_[MAXM], wt[MAXM], wnext[MAXM], len_[MAXM], off[MAXM];
static int32_t sw, s0, sd_, sdir, snext;
static int32_t hue;
static int nV;
static int32_t silverV, rhoV, hqV, spreadV, turnV;
static bool warm = false;
static bool ready = false;

static void newState() {
  st_t = 0;
  lx = rndIn(16, 48) << 16;
  ly = rndIn(30, 98) << 16;
  lvx = 0;
  lvy = 0;
  ltx = lx;
  lty = ly;
  lnext = rndIn(4 * SEC, 9 * SEC);
  for (int i = 0; i < MAXM; i++) {
    const int32_t gx = (i & 1) == 0 ? 18 : 46;
    const int32_t gy = 16 + (i >> 1) * 24;
    cx[i] = (gx + rndIn(0, 9) - 4) << 16;
    cy[i] = (gy + rndIn(0, 9) - 4) << 16;
    vx_[i] = 0;
    vy_[i] = 0;
    tx[i] = cx[i];
    ty[i] = cy[i];
    nextT[i] = rndIn(2 * SEC, 20 * SEC);
    ang[i] = (int32_t)(rnd32() & 16777215u);
    wt[i] = rndIn(0, 2 * 400000) - 400000;
    w_[i] = wt[i];
    wnext[i] = rndIn(3 * SEC, 12 * SEC);
    len_[i] = rndIn(7 * 16, 13 * 16);
    off[i] = (i * 101 + rndIn(0, 24)) & 255;
  }
  sw = -1;
  s0 = 0;
  sd_ = 1;
  sdir = 1;
  snext = rndIn(10 * SEC, 22 * SEC);
  hue = 0;
  nV = 6;
  silverV = 2048;
  rhoV = 256;
  hqV = 224;
  spreadV = 2048;
  turnV = 0;
}

static void step(int32_t us) {
  st_t = wadd(st_t, us);
  const int32_t t = st_t;
  const int32_t dts = (int32_t)(((int64_t)us * 65536) / SEC);
  const int n = nV;
  if (due(t, lnext)) {
    ltx = rndIn(8 << 4, 56 << 4) << 12;
    lty = rndIn(12 << 4, 116 << 4) << 12;
    lnext = wadd(t, rndIn(7 * SEC, 16 * SEC));
  }
  int32_t ax = m16(ltx - lx, 5243) - m16(lvx, 32768);
  int32_t ay = m16(lty - ly, 5243) - m16(lvy, 32768);
  const int32_t LXq = lx >> 12;
  const int32_t LYq = ly >> 12;
  for (int i = 0; i < n; i++) {
    const int ai = (ang[i] >> 14) & 1023;
    const int32_t ux = SIN[(ai + 256) & 1023];
    const int32_t uy = SIN[ai];
    const int32_t px = LXq - (cx[i] >> 12);
    const int32_t py = LYq - (cy[i] >> 12);
    const int32_t along = (px * ux + py * uy) >> 14;
    const int32_t d = (px * -uy + py * ux) >> 14;
    if (along > len_[i] + 32 || along < -len_[i] - 32) continue;
    const int32_t ad = d < 0 ? -d : d;
    if (ad >= 96) continue;
    const int32_t push = 96 - ad;
    const int32_t sg = d < 0 ? -1 : 1;
    ax += (sg * push * -uy * 3) >> 3;
    ay += (sg * push * ux * 3) >> 3;
  }
  lvx += m16(ax, dts);
  lvy += m16(ay, dts);
  lx += m16(lvx, dts);
  ly += m16(lvy, dts);
  for (int i = 0; i < MAXM; i++) {
    if (due(t, nextT[i])) {
      tx[i] = rndIn(10 << 4, 54 << 4) << 12;
      ty[i] = rndIn(14 << 4, 114 << 4) << 12;
      nextT[i] = wadd(t, rndIn(12 * SEC, 30 * SEC));
    }
    if (due(t, wnext[i])) {
      const int32_t r = rndIn(0, 4);
      wt[i] = r == 0 ? 0 : rndIn(0, 2 * 520000) - 520000;
      wnext[i] = wadd(t, rndIn(5 * SEC, 14 * SEC));
    }
    int32_t mx = m16(tx[i] - cx[i], 1311) - m16(vx_[i], 22938);
    int32_t my = m16(ty[i] - cy[i], 1311) - m16(vy_[i], 22938);
    if (i < n) {
      for (int j = 0; j < n; j++) {
        if (j == i) continue;
        const int32_t dx = (cx[i] - cx[j]) >> 8;
        const int32_t dy = (cy[i] - cy[j]) >> 8;
        const int32_t want = (len_[i] + len_[j]) * 12 + 48 * 16;
        if (dx > want || dx < -want || dy > want || dy < -want) continue;
        const int32_t d = (int32_t)isqrt((uint32_t)(dx * dx + dy * dy));
        if (d >= want) continue;
        const int32_t o = want - d;
        const int32_t dd = d < 16 ? 16 : d;
        mx += (int32_t)(((int64_t)o * 512 * ((dx * 4096) / dd)) >> 12);
        my += (int32_t)(((int64_t)o * 512 * ((dy * 4096) / dd)) >> 12);
      }
    }
    vx_[i] += m16(mx, dts);
    vy_[i] += m16(my, dts);
    cx[i] += m16(vx_[i], dts);
    cy[i] += m16(vy_[i], dts);
    w_[i] += m16(m16(wt[i] - w_[i], 39322), dts);
    ang[i] = (ang[i] + m16(w_[i], dts)) & 16777215;
  }
  if (sw >= 0) {
    if (due(t, wadd(s0, sd_))) {
      ang[sw] = (ang[sw] + sdir * 8388608) & 16777215;
      sw = -1;
    }
  } else if (due(t, snext)) {
    sw = rndIn(0, n);
    s0 = t;
    sd_ = rndIn(1600000, 2600000);
    sdir = rndIn(0, 2) == 0 ? -1 : 1;
    snext = wadd(t, rndIn(14 * SEC, 34 * SEC));
  }
  hue = (hue + m16(26214, dts)) & 16777215;
}

static int32_t swingOff(int i) {
  if (sw != i) return 0;
  int32_t s = (int32_t)(((int64_t)(int32_t)((uint32_t)st_t - (uint32_t)s0) * 256) / sd_);
  if (s < 0) s = 0;
  if (s > 256) s = 256;
  return sdir * SS[s] * 2048;
}

// ---- the frame ----

static int32_t MCX[MAXM], MCY[MAXM], MUX[MAXM], MUY[MAXM];
static int32_t MAX_[MAXM], MAY[MAXM], MBX[MAXM], MBY[MAXM];
static int32_t MD[MAXM], ME[MAXM], MLIT[MAXM], MHUE[MAXM];
static int32_t OPR[MAXM], OPG[MAXM], OPB[MAXM];  // how much of each channel a pane stops, 0..256

// half-planes: a x + b y + c >= 0, (a, b) a Q14 unit normal, x and y in 1/16 LED, and the shift
// that turns the value into coverage (10 for a one-LED edge, 12 for four)
struct Region {
  int n;
  int32_t a[HP], b[HP], c[HP];
  uint8_t s[HP];
  int32_t hw[HP], tp[HP];   // where the coverage is whole, and where it starts
  int y0, y1;
};

static inline void hpAdd(Region& r, int32_t a, int32_t b, int32_t c, int s) {
  const int k = r.n++;
  r.a[k] = a;
  r.b[k] = b;
  r.c[k] = c;
  r.s[k] = (uint8_t)s;
}
static bool hpThrough(Region& r, int32_t px, int32_t py, int32_t qx, int32_t qy, int32_t ix, int32_t iy, int s) {
  const int32_t dx = qx - px;
  const int32_t dy = qy - py;
  const int32_t len = (int32_t)isqrt((uint32_t)(dx * dx + dy * dy));
  if (len == 0) return false;
  int32_t a = (-dy * 16384) / len;
  int32_t b = (dx * 16384) / len;
  int64_t c = -((int64_t)a * px + (int64_t)b * py);
  if ((int64_t)a * ix + (int64_t)b * iy + c < 0) {
    a = -a;
    b = -b;
    c = -c;
  }
  hpAdd(r, a, b, (int32_t)c, s);
  return true;
}
static inline void hpSide(Region& r, int i, int32_t sg, int32_t offv, int s) {
  const int32_t nx = -MUY[i];
  const int32_t ny = MUX[i];
  hpAdd(r, sg * nx, sg * ny, -sg * (nx * MCX[i] + ny * MCY[i]) - offv * 16384, s);
}

static int32_t CLIP0, CLIP1;
static void clip(const Region& r, int32_t p0x, int32_t p0y, int32_t p1x, int32_t p1y) {
  int32_t lo = 0;
  int32_t hi = 4096;
  for (int k = 0; k < r.n; k++) {
    const int64_t e0 = (int64_t)r.a[k] * p0x + (int64_t)r.b[k] * p0y + r.c[k];
    const int64_t e1 = (int64_t)r.a[k] * p1x + (int64_t)r.b[k] * p1y + r.c[k];
    if (e0 >= 0 && e1 >= 0) continue;
    if (e0 < 0 && e1 < 0) {
      lo = 1;
      hi = 0;
      break;
    }
    const int32_t tc = (int32_t)((e0 * 4096) / (e0 - e1));
    if (e0 < 0) {
      if (tc > lo) lo = tc;
    } else if (tc < hi)
      hi = tc;
  }
  CLIP0 = lo;
  CLIP1 = hi;
}

static bool shadowOf(Region& r, int k, int32_t sx, int32_t sy, int32_t sd, int32_t rho) {
  r.n = 0;
  const int32_t sg = sd < 0 ? -1 : 1;
  const int32_t ad = sd < 0 ? -sd : sd;
  hpSide(r, k, -sg, 0, 10);
  const int32_t reach = (ad * rho) >> 8;
  if (reach < 4096) hpSide(r, k, sg, -reach, 12);
  if (!hpThrough(r, sx, sy, MAX_[k], MAY[k], MBX[k], MBY[k], 10)) return false;
  if (!hpThrough(r, sx, sy, MBX[k], MBY[k], MAX_[k], MAY[k], 10)) return false;
  return true;
}

static inline int32_t sideOf(int i, int32_t x, int32_t y) { return (-MUY[i] * (x - MCX[i]) + MUX[i] * (y - MCY[i])) >> 14; }

struct Beam {
  Region r;
  int32_t vx, vy;
  int m;
  int32_t sg, cr, cg, cb, wt;
  int no;
  Region oc[MAXO];
  int ok[MAXO];
  int32_t q0x, q0y, q1x, q1y;
};
static Beam* B1 = nullptr;  // MAXB of them, then MAX2 + 1 in B2, from PFMem
static Beam* B2 = nullptr;
static int32_t FCAND[MAXM * 4][3];    // energy, mirror, piece
static int32_t CAND[MAXB * MAXM][5];  // energy, first beam, mirror, lo, hi
static Region TMP;
static int32_t LIT[8];
static int32_t KEEP[8];
static int PC[MAXM];
static int32_t PIECE[MAXM * 8];
static int32_t RHO = 384;
static int32_t DX2[W];

static int subtract(int cnt, int32_t b0, int32_t b1) {
  int out = 0;
  for (int p = 0; p < cnt; p++) {
    const int32_t a0 = LIT[2 * p];
    const int32_t a1 = LIT[2 * p + 1];
    if (b1 <= a0 || b0 >= a1) {
      if (out < 4) {
        KEEP[2 * out] = a0;
        KEEP[2 * out + 1] = a1;
        out++;
      }
      continue;
    }
    if (b0 > a0 && out < 4) {
      KEEP[2 * out] = a0;
      KEEP[2 * out + 1] = b0;
      out++;
    }
    if (b1 < a1 && out < 4) {
      KEEP[2 * out] = b1;
      KEEP[2 * out + 1] = a1;
      out++;
    }
  }
  for (int p = 0; p < 2 * out; p++) LIT[p] = KEEP[p];
  return out;
}

static inline int fallIdx(int32_t d2, int32_t q2, int32_t lim) { return d2 >= lim ? 4095 : (d2 * q2) >> 16; }

static void occluders(Beam& bm, int skip, int32_t sgs, int ms) {
  bm.no = 0;
  for (int k = 0; k < ms; k++) {
    if (k == skip || bm.no >= MAXO) continue;
    if (sgs * sideOf(bm.m, MAX_[k], MAY[k]) < 0 || sgs * sideOf(bm.m, MBX[k], MBY[k]) < 0) continue;
    clip(bm.r, MAX_[k], MAY[k], MBX[k], MBY[k]);
    if (CLIP0 >= CLIP1) continue;
    const int32_t sd = sideOf(k, bm.vx, bm.vy);
    if (sd == 0) continue;
    if (shadowOf(bm.oc[bm.no], k, bm.vx, bm.vy, sd, RHO)) {
      bm.ok[bm.no] = k;
      bm.no++;
    }
  }
}

static inline void add16(uint16_t* buf, int p, int32_t v) {
  const int32_t s = buf[p] + v;
  buf[p] = (uint16_t)(s > 65535 ? 65535 : s);
}

// Where to look. A region's rows, and each row's span, are found in floating point and widened by
// an LED or two; the LEDs inside are then measured in integers, and an LED a span leaves out has no
// light from that region, so this float32 finds the same picture as the JavaScript's doubles. A
// span also has an inside, where every edge is a full LED away, and an LED there is covered without
// measuring.
static float PX[24], PY[24], QX[24], QY[24];
static void bounds(Region& r) {
  for (int k = 0; k < r.n; k++) {
    const int32_t hw = 1 << (r.s[k] + 7);
    r.hw[k] = hw;
    r.tp[k] = (1 << r.s[k]) - hw;
  }
  int m = 4;
  PX[0] = -32.0f;
  PY[0] = -32.0f;
  PX[1] = (float)(W * 16 + 32);
  PY[1] = -32.0f;
  PX[2] = (float)(W * 16 + 32);
  PY[2] = (float)(H * 16 + 32);
  PX[3] = -32.0f;
  PY[3] = (float)(H * 16 + 32);
  for (int k = 0; k < r.n && m > 0; k++) {
    const float a = (float)r.a[k];
    const float b = (float)r.b[k];
    const float c = (float)(r.c[k] + (1 << (r.s[k] + 7)) + 262144);
    int q = 0;
    for (int i = 0; i < m; i++) {
      const int j = i + 1 == m ? 0 : i + 1;
      const float fi = a * PX[i] + b * PY[i] + c;
      const float fj = a * PX[j] + b * PY[j] + c;
      if (fi >= 0.0f) {
        QX[q] = PX[i];
        QY[q] = PY[i];
        q++;
      }
      if ((fi >= 0.0f) != (fj >= 0.0f)) {
        const float t = fi / (fi - fj);
        QX[q] = PX[i] + (PX[j] - PX[i]) * t;
        QY[q] = PY[i] + (PY[j] - PY[i]) * t;
        q++;
      }
    }
    for (int i = 0; i < q; i++) {
      PX[i] = QX[i];
      PY[i] = QY[i];
    }
    m = q;
  }
  if (m == 0) {
    r.y0 = 1;
    r.y1 = 0;
    return;
  }
  float lo = PY[0];
  float hi = PY[0];
  for (int i = 1; i < m; i++) {
    if (PY[i] < lo) lo = PY[i];
    if (PY[i] > hi) hi = PY[i];
  }
  int y0 = PFMath::ifloor((lo - 8.0f) / 16.0f) - 1;
  int y1 = PFMath::ifloor((hi - 8.0f) / 16.0f) + 2;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  r.y0 = y0;
  r.y1 = y1;
}

// A region walked down its rows. On the row at Y an edge's coverage starts where e >= tp and is
// whole where e >= hw, that is 16 a x >= t - 8 a - b Y - c: for x >= ceil(G / D) where the edge
// faces right and x <= floor(G / D) where it faces left, with D = 16 |a| and G stepping by the same
// amount each row (a ceiling is the floor of G + D - 1). G / D is kept as a quotient and a
// remainder, so a row costs a few adds, no branch, and the spans are exact.
static int SP0, SP1, SP2, SP3;
struct Walker {
  int nr, nl, nz;  // edges facing right, then left, then level
  int K[HP];
  int32_t D[HP], qs[HP], rs[HP], qp[HP], rp[HP], qi[HP], ri[HP];
};
static Walker WB;
static Walker WO[MAXO];
static void walkFrom(Walker& w, const Region& r, int y) {
  const int32_t Y = y * 16 + 8;
  int nr = 0;
  int nl = 0;
  int nz = 0;
  for (int k = 0; k < r.n; k++) {
    const int32_t a = r.a[k];
    if (a > 0)
      nr++;
    else if (a < 0)
      nl++;
    else
      nz++;
  }
  w.nr = nr;
  w.nl = nl;
  w.nz = nz;
  int jr = 0;
  int jl = nr;
  int jz = nr + nl;
  for (int k = 0; k < r.n; k++) {
    const int32_t a = r.a[k];
    const int32_t b = r.b[k];
    int j;
    if (a == 0) {
      j = jz++;
      w.K[j] = k;
      w.qp[j] = b * Y + r.c[k];
      w.qs[j] = b * 16;
      continue;
    }
    const int32_t sg = a > 0 ? 1 : -1;
    const int32_t D = 16 * a * sg;
    const int32_t base = -8 * a - b * Y - r.c[k];
    int32_t gp = sg * (r.tp[k] + base);
    int32_t gi = sg * (r.hw[k] + base);
    if (a > 0) {
      j = jr++;
      gp += D - 1;
      gi += D - 1;
    } else {
      j = jl++;
    }
    const int32_t st = -16 * b * sg;
    w.K[j] = k;
    w.D[j] = D;
    int32_t q = fdiv(gp, D);
    w.qp[j] = q;
    w.rp[j] = gp - q * D;
    q = fdiv(gi, D);
    w.qi[j] = q;
    w.ri[j] = gi - q * D;
    q = fdiv(st, D);
    w.qs[j] = q;
    w.rs[j] = st - q * D;
  }
}
// one quotient and remainder on by a row: the remainder carries into the quotient at D
static inline void stepQ(Walker& w, int j) {
  const int32_t D = w.D[j];
  int32_t rn = w.rp[j] + w.rs[j];
  int32_t c = (int32_t)(rn >= D);
  w.rp[j] = rn - (D & -c);
  w.qp[j] += w.qs[j] + c;
  rn = w.ri[j] + w.rs[j];
  c = (int32_t)(rn >= D);
  w.ri[j] = rn - (D & -c);
  w.qi[j] += w.qs[j] + c;
}
// this row's span, and the walk on to the next row
static void walkRow(Walker& w, const Region& r) {
  int32_t x0 = 0;
  int32_t x1 = W - 1;
  int32_t i0 = 0;
  int32_t i1 = W - 1;
  const int nr = w.nr;
  const int nrl = nr + w.nl;
  for (int j = 0; j < nr; j++) {
    const int32_t f = w.qp[j];
    const int32_t g = w.qi[j];
    x0 = f > x0 ? f : x0;
    i0 = g > i0 ? g : i0;
    stepQ(w, j);
  }
  for (int j = nr; j < nrl; j++) {
    const int32_t f = w.qp[j];
    const int32_t g = w.qi[j];
    x1 = f < x1 ? f : x1;
    i1 = g < i1 ? g : i1;
    stepQ(w, j);
  }
  for (int j = nrl; j < nrl + w.nz; j++) {
    const int k = w.K[j];
    const int32_t er = w.qp[j];
    w.qp[j] = er + w.qs[j];
    if (er < r.tp[k]) {
      x0 = 1;
      x1 = 0;
    } else if (er < r.hw[k]) {
      i0 = 1;
      i1 = 0;
    }
  }
  SP0 = x0 < -1 ? -1 : x0 > W ? W : (int)x0;
  SP1 = x1 < -1 ? -1 : x1 > W ? W : (int)x1;
  SP2 = i0 < -1 ? -1 : i0 > W ? W : (int)i0;
  SP3 = i1 < -1 ? -1 : i1 > W ? W : (int)i1;
}

// a region's coverage of the LEDs xa..xb on the row at Y into cv[x], each edge stepped along the
// row by adding
static int32_t EK[HP], DK[HP];
static void edges(const Region& r, int32_t Y, int xa, int xb, int32_t* cv) {
  if (xa > xb) return;
  const int n = r.n;
  const int32_t X = xa * 16 + 8;
  for (int k = 0; k < n; k++) {
    EK[k] = r.a[k] * X + r.b[k] * Y + r.c[k] + r.hw[k];
    DK[k] = r.a[k] * 16;
  }
  for (int x = xa; x <= xb; x++) {
    int32_t cov = 256;
    for (int k = 0; k < n; k++) {
      const int32_t c = EK[k] >> r.s[k];
      EK[k] += DK[k];
      if (c < cov) cov = c < 0 ? 0 : c;
    }
    cv[x] = cov;
  }
}
// the coverage of a row's span: the whole-covered inside set to 256 and the edges measured
static int32_t CV[W];
static int32_t OCV[W * MAXO];
static void rowCover(const Region& r, int32_t Y, int x0, int x1, int i0, int i1, int32_t* cv) {
  if (i0 > i1 || i0 > x1 || i1 < x0) {
    edges(r, Y, x0, x1, cv);
    return;
  }
  const int a = i0 > x0 ? i0 : x0;
  const int b = i1 < x1 ? i1 : x1;
  edges(r, Y, x0, a - 1, cv);
  for (int x = a; x <= b; x++) cv[x] = 256;
  edges(r, Y, b + 1, x1, cv);
}

// the lamp's shadow behind pane k: what gets through is multiplied into TR, TG and TB
static void shade(const Region& r, int k) {
  const int32_t fr = 256 - OPR[k];
  const int32_t fg = 256 - OPG[k];
  const int32_t fb = 256 - OPB[k];
  walkFrom(WB, r, r.y0);
  for (int y = r.y0; y <= r.y1; y++) {
    const int32_t Y = y * 16 + 8;
    walkRow(WB, r);
    const int x0 = SP0;
    const int x1 = SP1;
    if (x0 > x1) continue;
    const int i0 = SP2;
    const int i1 = SP3;
    const int row = y * W;
    rowCover(r, Y, x0, x1, i0, i1, CV);
    for (int x = x0; x <= x1; x++) {
      const int p = row + x;
      const int32_t cov = CV[x];
      if (cov >= 256) {
        TR[p] = (uint8_t)((TR[p] * fr) >> 8);
        TG[p] = (uint8_t)((TG[p] * fg) >> 8);
        TB[p] = (uint8_t)((TB[p] * fb) >> 8);
        continue;
      }
      if (cov <= 0) continue;
      TR[p] = (uint8_t)((TR[p] * (256 - ((cov * OPR[k]) >> 8))) >> 8);
      TG[p] = (uint8_t)((TG[p] * (256 - ((cov * OPG[k]) >> 8))) >> 8);
      TB[p] = (uint8_t)((TB[p] * (256 - ((cov * OPB[k]) >> 8))) >> 8);
    }
  }
}

// a beam's light into LR, LG and LB, through the panes in its way
static int OA[MAXO * 2];
static int OI[MAXO];
static int ON[MAXO];  // the row each occluder's walk is on
static void paint(const Beam& bm, int32_t q2, int32_t lim) {
  const Region& r = bm.r;
  const int32_t kr = (bm.wt * bm.cr) >> 8;
  const int32_t kg = (bm.wt * bm.cg) >> 8;
  const int32_t kb = (bm.wt * bm.cb) >> 8;
  walkFrom(WB, r, r.y0);
  for (int o = 0; o < bm.no; o++) ON[o] = -1;
  for (int y = r.y0; y <= r.y1; y++) {
    const int32_t Y = y * 16 + 8;
    walkRow(WB, r);
    const int x0 = SP0;
    const int x1 = SP1;
    if (x0 > x1) continue;
    const int i0 = SP2;
    const int i1 = SP3;
    const int row = y * W;
    int no = 0;
    for (int o = 0; o < bm.no; o++) {
      const Region& q = bm.oc[o];
      if (y < q.y0 || y > q.y1) continue;
      // an occluder's walk picks up again where a row of the beam's was skipped
      if (ON[o] != y) walkFrom(WO[o], q, y);
      walkRow(WO[o], q);
      ON[o] = y + 1;
      if (SP0 > SP1 || SP1 < x0 || SP0 > x1) continue;
      // only where it meets the beam's own span
      const int ox0 = SP0 > x0 ? SP0 : x0;
      const int ox1 = SP1 < x1 ? SP1 : x1;
      OA[no * 2] = ox0;
      OA[no * 2 + 1] = ox1;
      rowCover(q, Y, ox0, ox1, SP2, SP3, OCV + no * W);
      OI[no] = o;
      no++;
    }
    const int32_t dy = Y - bm.vy;
    const int32_t dy2 = dy * dy;
    rowCover(r, Y, x0, x1, i0, i1, CV);
    for (int x = x0; x <= x1; x++) {
      const int32_t X = x * 16 + 8;
      const int32_t cov = CV[x];
      if (cov <= 0) continue;
      int32_t tr = 256;
      int32_t tg = 256;
      int32_t tb = 256;
      bool hit = false;
      for (int o = 0; o < no; o++) {
        if (x < OA[o * 2] || x > OA[o * 2 + 1]) continue;
        const int32_t oc = OCV[o * W + x];
        if (oc <= 0) continue;
        const int k = bm.ok[OI[o]];
        tr = (tr * (256 - ((oc * OPR[k]) >> 8))) >> 8;
        tg = (tg * (256 - ((oc * OPG[k]) >> 8))) >> 8;
        tb = (tb * (256 - ((oc * OPB[k]) >> 8))) >> 8;
        hit = true;
      }
      if (hit && tr + tg + tb == 0) continue;
      const int p = row + x;
      const int32_t dx = X - bm.vx;
      const int32_t f = FALL[fallIdx(dx * dx + dy2, q2, lim)];
      const int32_t fc = (f * cov) >> 8;
      int32_t lr = (fc * kr) >> 12;
      int32_t lg = (fc * kg) >> 12;
      int32_t lb = (fc * kb) >> 12;
      if (hit) {
        lr = (lr * tr) >> 8;
        lg = (lg * tg) >> 8;
        lb = (lb * tb) >> 8;
      }
      add16(LR, p, lr);
      add16(LG, p, lg);
      add16(LB, p, lb);
    }
  }
}

static void beamPaint(Beam& bm, int32_t q2, int32_t lim) {
  bounds(bm.r);
  for (int o = 0; o < bm.no; o++) bounds(bm.oc[o]);
  paint(bm, q2, lim);
}

void setup() {
  if (!LR) LR = (uint16_t*)PFMem::alloc((size_t)NPX * 2 * 3 + 4096 * 2 * 4 + (size_t)NPX * 3 + sizeof(Beam) * (MAXB + MAX2 + 1));
  if (LR) {
    LG = LR + NPX;
    LB = LG + NPX;
    FALL = LB + NPX;
    DR = FALL + 4096;
    DG = DR + 4096;
    DB = DG + 4096;
    TR = (uint8_t*)(DB + 4096);
    TG = TR + NPX;
    TB = TG + NPX;
    B1 = (Beam*)(TB + NPX);
    B2 = B1 + MAXB;
  }
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int16_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = (int16_t)(-SIN[j]);
    SIN[1024] = SIN[0];
  }
  if (FALL)
    for (int i = 0; i < 4096; i++) {
      const uint32_t r = 64 + i;
      const uint32_t s1 = isqrt(r << 16);
      const uint32_t s4 = isqrt(s1 << 16);
      FALL[i] = (uint16_t)((23170u * s4) / (1024u * r));
      const int32_t d = ((int32_t)FALL[i] * 33) >> 7;
      DR[i] = (uint16_t)d;
      DG[i] = (uint16_t)((d * 236) >> 8);
      DB[i] = (uint16_t)((d * 206) >> 8);
    }
  {
    int64_t v = 16777216;
    for (int i = 0; i < 4096; i++) {
      TONE[i] = (uint8_t)((255 * (16777216 - v) + 8388608) / 16777216);
      v = (v * 16760841) / 16777216;
    }
  }
  for (int i = 0; i < 1156; i++) SQ[i] = (uint8_t)isqrt((uint32_t)i);
  for (int i = 0; i <= 256; i++) SS[i] = (int16_t)((((int64_t)3 * i * i * 256 - (int64_t)2 * i * i * i) * 4096) / 16777216);
  {
    int64_t up = 1 << 24;
    int64_t dn = 1 << 24;
    EXP4[64] = 256;
    for (int i = 1; i <= 64; i++) {
      up = (up * 67001) / 65536;
      dn = (dn * 65536) / 67001;
      EXP4[64 + i] = (int32_t)((up + 32768) >> 16);
      EXP4[64 - i] = (int32_t)((dn + 32768) >> 16);
    }
  }
  for (int i = 0; i < 256; i++) {
    const int s = i >> 5;
    const int32_t f = i & 31;
    const uint8_t* a = STOPS[s];
    const uint8_t* b = STOPS[(s + 1) & 7];
    HR[i] = (uint8_t)(a[0] + ((((int32_t)b[0] - a[0]) * f) >> 5));
    HG[i] = (uint8_t)(a[1] + ((((int32_t)b[1] - a[1]) * f) >> 5));
    HB[i] = (uint8_t)(a[2] + ((((int32_t)b[2] - a[2]) * f) >> 5));
  }
  silverK = 0.0f;
  mirrorsK = 2.0f;
  heightK = 0.0f;
  huesK = 0.06f;
  warm = false;
  newState();
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &silverK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &mirrorsK, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &heightK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &huesK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready) return;
  int32_t k1 = PFMath::ifloor(silverK * 4096.0f);
  int32_t k2 = PFMath::ifloor(mirrorsK * 4096.0f);
  int32_t k3 = PFMath::ifloor(heightK * 4096.0f);
  int32_t k4 = PFMath::ifloor(huesK * 4096.0f);
  k1 = k1 < -4096 ? -4096 : k1 > 4096 ? 4096 : k1;
  k2 = k2 < 0 ? 0 : k2 > 12288 ? 12288 : k2;
  k3 = k3 < -4096 ? -4096 : k3 > 4096 ? 4096 : k3;
  k4 = k4 < -4096 ? -4096 : k4 > 4096 ? 4096 : k4;
  silverV = (k1 + 4096) >> 1;
  nV = 2 + ((k2 + 1024) >> 11);
  rhoV = (256 * EXP4[64 - (k3 >> 7)]) >> 8;
  hqV = (320 * EXP4[64 + (k3 >> 7)]) >> 8;
  spreadV = (k4 + 4096) >> 1;
  turnV = k4 >> 6;
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 50000) us = 50000;
  if (!warm) {
    warm = true;
    for (int k = 0; k < 600; k++) step(33333);
  }
  step(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!LR || !warm) {
    PFCanvas::present();
    return;
  }
  const int n = nV;
  RHO = rhoV;
  const int32_t LX = lx >> 12;
  const int32_t LY = ly >> 12;
  const int32_t hq = hqV;
  const int32_t h2 = hq * hq;
  const int32_t q2 = 4194304 / h2;
  const int32_t lim = 64 * h2;
  const int32_t base = (hue >> 16) & 255;
  // the mirrors as they stand this frame
  for (int i = 0; i < n; i++) {
    const int32_t a = (ang[i] + swingOff(i)) & 16777215;
    const int32_t ai = a >> 14;
    const int32_t fr = (a >> 4) & 1023;
    const int32_t sa = SIN[ai & 1023];
    const int32_t sb = SIN[(ai + 1) & 1023];
    const int32_t ca = SIN[(ai + 256) & 1023];
    const int32_t cb = SIN[(ai + 257) & 1023];
    const int32_t uy = sa + (((sb - sa) * fr) >> 10);
    const int32_t ux = ca + (((cb - ca) * fr) >> 10);
    MUX[i] = ux;
    MUY[i] = uy;
    MCX[i] = cx[i] >> 12;
    MCY[i] = cy[i] >> 12;
    const int32_t L = len_[i];
    MAX_[i] = MCX[i] - ((ux * L) >> 14);
    MAY[i] = MCY[i] - ((uy * L) >> 14);
    MBX[i] = MCX[i] + ((ux * L) >> 14);
    MBY[i] = MCY[i] + ((uy * L) >> 14);
    MD[i] = sideOf(i, LX, LY);
    MHUE[i] = (base + turnV + ((off[i] * spreadV) >> 12)) & 255;
  }
  // how much of each struck face the lamp sees, past the other mirrors
  for (int i = 0; i < n; i++) {
    int cnt = 1;
    LIT[0] = 0;
    LIT[1] = 4096;
    const int32_t ad = MD[i] < 0 ? -MD[i] : MD[i];
    PC[i] = 0;
    if (ad < 16) {
      MLIT[i] = 0;
      ME[i] = 0;
      continue;
    }
    for (int j = 0; j < n && cnt > 0; j++) {
      if (j == i) continue;
      const int32_t sd = MD[j];
      if (sd == 0) continue;
      if (!shadowOf(TMP, j, LX, LY, sd, rhoV)) continue;
      clip(TMP, MAX_[i], MAY[i], MBX[i], MBY[i]);
      if (CLIP0 < CLIP1) cnt = subtract(cnt, CLIP0, CLIP1);
    }
    int32_t lit = 0;
    for (int p = 0; p < cnt; p++) lit += LIT[2 * p + 1] - LIT[2 * p];
    MLIT[i] = lit;
    const int32_t dx = LX - MCX[i];
    const int32_t dy = LY - MCY[i];
    const int32_t d2 = dx * dx + dy * dy;
    const int32_t d = (int32_t)isqrt((uint32_t)d2);
    const int32_t cs = (ad * 4096) / (d < 1 ? 1 : d);
    ME[i] = (FALL[fallIdx(d2, q2, lim)] * cs) >> 12;
    PC[i] = cnt;
    for (int p = 0; p < 2 * cnt; p++) PIECE[i * 8 + p] = LIT[p];
  }
  // first beams, from the brightest lit pieces
  int nb = 0;
  const int32_t gl = silverV;
  int nf = 0;
  for (int i = 0; i < n && gl > 0; i++) {
    if (MLIT[i] <= 0) continue;
    for (int p = 0; p < PC[i]; p++) {
      int32_t* c = FCAND[nf++];
      c[0] = (ME[i] * (PIECE[i * 8 + 2 * p + 1] - PIECE[i * 8 + 2 * p])) >> 12;
      c[1] = i;
      c[2] = p;
    }
  }
  for (int k = 0; k < MAXB && k < nf; k++) {
    int bi = -1;
    int32_t be = 0;
    for (int c = 0; c < nf; c++) {
      if (FCAND[c][0] > be) {
        be = FCAND[c][0];
        bi = c;
      }
    }
    if (bi < 0) break;
    FCAND[bi][0] = -1;
    const int i = FCAND[bi][1];
    const int p = FCAND[bi][2];
    const int32_t sd = MD[i];
    const int32_t sg = sd < 0 ? -1 : 1;
    const int32_t ad = sd * sg;
    const int32_t nx = -MUY[i];
    const int32_t ny = MUX[i];
    const int32_t vx = clampV(LX - ((2 * sd * nx) >> 14));
    const int32_t vy = clampV(LY - ((2 * sd * ny) >> 14));
    const int32_t hu = MHUE[i];
    const int32_t t0 = PIECE[i * 8 + 2 * p];
    const int32_t t1 = PIECE[i * 8 + 2 * p + 1];
    const int32_t ex = MBX[i] - MAX_[i];
    const int32_t ey = MBY[i] - MAY[i];
    const int32_t q0x = MAX_[i] + ((ex * t0) >> 12);
    const int32_t q0y = MAY[i] + ((ey * t0) >> 12);
    const int32_t q1x = MAX_[i] + ((ex * t1) >> 12);
    const int32_t q1y = MAY[i] + ((ey * t1) >> 12);
    Beam& bm = B1[nb];
    Region& r = bm.r;
    r.n = 0;
    hpSide(r, i, sg, 0, 10);
    const int32_t reach = (ad * rhoV) >> 8;
    if (reach < 4096) hpSide(r, i, -sg, -reach, 12);
    if (!hpThrough(r, vx, vy, q0x, q0y, q1x, q1y, 10)) continue;
    if (!hpThrough(r, vx, vy, q1x, q1y, q0x, q0y, 10)) continue;
    bm.vx = vx;
    bm.vy = vy;
    bm.m = i;
    bm.sg = sg;
    bm.cr = HR[hu];
    bm.cg = HG[hu];
    bm.cb = HB[hu];
    bm.wt = (gl * 63) >> 7;
    bm.q0x = q0x;
    bm.q0y = q0y;
    bm.q1x = q1x;
    bm.q1y = q1y;
    occluders(bm, i, sg, n);
    nb++;
  }
  // second beams: where a first beam lands on another mirror, the brightest MAX2
  int nc = 0;
  for (int b = 0; b < nb; b++) {
    const Beam& bm = B1[b];
    for (int j = 0; j < n; j++) {
      if (j == bm.m) continue;
      if (bm.sg * sideOf(bm.m, MAX_[j], MAY[j]) < 0 || bm.sg * sideOf(bm.m, MBX[j], MBY[j]) < 0) continue;
      clip(bm.r, MAX_[j], MAY[j], MBX[j], MBY[j]);
      if (CLIP0 >= CLIP1) continue;
      int cnt = 1;
      LIT[0] = CLIP0;
      LIT[1] = CLIP1;
      for (int o = 0; o < bm.no && cnt > 0; o++) {
        clip(bm.oc[o], MAX_[j], MAY[j], MBX[j], MBY[j]);
        if (CLIP0 < CLIP1) cnt = subtract(cnt, CLIP0, CLIP1);
      }
      int best = -1;
      int32_t bl = 0;
      for (int p = 0; p < cnt; p++) {
        const int32_t l = LIT[2 * p + 1] - LIT[2 * p];
        if (l > bl) {
          bl = l;
          best = p;
        }
      }
      if (best < 0) continue;
      const int32_t lenq = (bl * len_[j]) >> 11;
      if (lenq < 16) continue;
      const int32_t dx = MCX[j] - bm.vx;
      const int32_t dy = MCY[j] - bm.vy;
      const int32_t e = (FALL[fallIdx(dx * dx + dy * dy, q2, lim)] * lenq) >> 4;
      int32_t* c = CAND[nc++];
      c[0] = (e * ((bm.cr + bm.cg + bm.cb) >> 2)) >> 8;
      c[1] = b;
      c[2] = j;
      c[3] = LIT[2 * best];
      c[4] = LIT[2 * best + 1];
    }
  }
  int n2 = 0;
  const int32_t g2 = (gl * gl) >> 12;
  if (g2 > 0) {
    for (int k = 0; k < MAX2 && k < nc; k++) {
      int bi = -1;
      int32_t be = -1;
      for (int c = 0; c < nc; c++) {
        if (CAND[c][0] > be) {
          be = CAND[c][0];
          bi = c;
        }
      }
      if (bi < 0 || be <= 0) break;
      int32_t* c = CAND[bi];
      c[0] = -1;
      const Beam& src = B1[c[1]];
      const int j = c[2];
      const int32_t ex = MBX[j] - MAX_[j];
      const int32_t ey = MBY[j] - MAY[j];
      const int32_t r0x = MAX_[j] + ((ex * c[3]) >> 12);
      const int32_t r0y = MAY[j] + ((ey * c[3]) >> 12);
      const int32_t r1x = MAX_[j] + ((ex * c[4]) >> 12);
      const int32_t r1y = MAY[j] + ((ey * c[4]) >> 12);
      const int32_t mxq = (src.q0x + src.q1x) >> 1;
      const int32_t myq = (src.q0y + src.q1y) >> 1;
      const int32_t ss = sideOf(j, mxq, myq);
      if (ss == 0) continue;
      const int32_t sg = ss < 0 ? -1 : 1;
      const int32_t dv = sideOf(j, src.vx, src.vy);
      const int32_t nx = -MUY[j];
      const int32_t ny = MUX[j];
      const int32_t vx = clampV(src.vx - ((2 * dv * nx) >> 14));
      const int32_t vy = clampV(src.vy - ((2 * dv * ny) >> 14));
      const int32_t ad = dv < 0 ? -dv : dv;
      Beam& bm = B2[n2];
      Region& r = bm.r;
      r.n = 0;
      hpSide(r, j, sg, 0, 10);
      const int32_t reach = (ad * rhoV) >> 8;
      if (reach < 4096) hpSide(r, j, -sg, -reach, 12);
      if (!hpThrough(r, vx, vy, r0x, r0y, r1x, r1y, 10)) continue;
      if (!hpThrough(r, vx, vy, r1x, r1y, r0x, r0y, 10)) continue;
      const int32_t hu = MHUE[j];
      bm.vx = vx;
      bm.vy = vy;
      bm.m = j;
      bm.sg = sg;
      bm.cr = (src.cr * HR[hu]) >> 8;
      bm.cg = (src.cg * HG[hu]) >> 8;
      bm.cb = (src.cb * HB[hu]) >> 8;
      bm.wt = (g2 * 63) >> 7;
      bm.q0x = r0x;
      bm.q0y = r0y;
      bm.q1x = r1x;
      bm.q1y = r1y;
      occluders(bm, j, sg, n);
      n2++;
    }
  }

  // ---- light ----
  // the share of each channel a pane stops: all of it where it is silvered, and where it is bare
  // glass, all but its own colour
  const int32_t bare = 4096 - gl;
  for (int i = 0; i < n; i++) {
    const int h = MHUE[i];
    OPR[i] = 256 - ((bare * HR[h]) >> 12);
    OPG[i] = 256 - ((bare * HG[h]) >> 12);
    OPB[i] = 256 - ((bare * HB[h]) >> 12);
  }
  for (int p = 0; p < NPX; p++) {
    LR[p] = 0;
    LG[p] = 0;
    LB[p] = 0;
    TR[p] = 255;
    TG[p] = 255;
    TB[p] = 255;
  }
  for (int i = 0; i < n; i++) {
    if (MD[i] == 0) continue;
    if (!shadowOf(TMP, i, LX, LY, MD[i], rhoV)) continue;
    bounds(TMP);
    shade(TMP, i);
  }
  for (int b = 0; b < nb; b++) beamPaint(B1[b], q2, lim);
  for (int b = 0; b < n2; b++) beamPaint(B2[b], q2, lim);
  // ---- the frame: the lamp's warm white through the panes, the beams, the panel's response ----
  for (int x = 0; x < W; x++) {
    const int32_t dx = x * 16 + 8 - LX;
    DX2[x] = dx * dx;
  }
  for (int y = 0; y < H; y++) {
    const int32_t dy = y * 16 + 8 - LY;
    const int32_t dy2 = dy * dy;
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = row + x;
      const int q = fallIdx(DX2[x] + dy2, q2, lim);
      int32_t r = LR[p];
      int32_t g = LG[p];
      int32_t b = LB[p];
      // 255 is all of it, so what gets through is t + t/128 of 256
      const int32_t tr = TR[p];
      const int32_t tg = TG[p];
      const int32_t tb = TB[p];
      r += (DR[q] * (tr + (tr >> 7))) >> 8;
      g += (DG[q] * (tg + (tg >> 7))) >> 8;
      b += (DB[q] * (tb + (tb >> 7))) >> 8;
      r = TONE[r > 4095 ? 4095 : r];
      g = TONE[g > 4095 ? 4095 : g];
      b = TONE[b > 4095 ? 4095 : b];
      LR[p] = (uint16_t)r;
      LG[p] = (uint16_t)g;
      LB[p] = (uint16_t)b;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  // the panes, a thin slab of glass in their colour: the lit face bright, the other dim
  for (int i = 0; i < n; i++) {
    const int32_t L = len_[i];
    const int32_t sg = MD[i] < 0 ? -1 : 1;
    const int h = MHUE[i];
    const int32_t lit = MLIT[i] > 0 ? 80 + ((ME[i] * 175) >> 12) : 60;
    const int32_t ux = MUX[i];
    const int32_t uy = MUY[i];
    Region& r = TMP;
    r.n = 0;
    hpSide(r, i, 1, -24, 10);
    hpSide(r, i, -1, -24, 10);
    hpAdd(r, ux, uy, -(ux * MCX[i] + uy * MCY[i]) + (L + 24) * 16384, 10);
    hpAdd(r, -ux, -uy, ux * MCX[i] + uy * MCY[i] + (L + 24) * 16384, 10);
    bounds(r);
    const int32_t fr = (HR[h] * lit) >> 8;
    const int32_t fg = (HG[h] * lit) >> 8;
    const int32_t fb = (HB[h] * lit) >> 8;
    const int32_t br = (fr * 3) >> 2;
    const int32_t bg = (fg * 3) >> 2;
    const int32_t bb = (fb * 3) >> 2;
    walkFrom(WB, r, r.y0);
    for (int y = r.y0; y <= r.y1; y++) {
      const int32_t Y = y * 16 + 8;
      walkRow(WB, r);
      if (SP0 > SP1) continue;
      const int32_t py = Y - MCY[i];
      for (int x = SP0; x <= SP1; x++) {
        const int32_t px = x * 16 + 8 - MCX[i];
        const int32_t dl = (px * -uy + py * ux) >> 14;
        const int32_t al = (px * ux + py * uy) >> 14;
        int32_t ex = (al < 0 ? -al : al) - L;
        if (ex < 0) ex = 0;
        const int32_t ad = dl < 0 ? -dl : dl;
        const int32_t d = ad > ex ? ad : ex;
        int32_t cov = (24 - d) * 16;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        const bool front = sg * dl >= 0;
        const int p = y * W + x;
        const int32_t cr = front ? fr : br;
        const int32_t cg = front ? fg : bg;
        const int32_t cb = front ? fb : bb;
        LR[p] = (uint16_t)((LR[p] * (256 - cov) + cr * cov) >> 8);
        LG[p] = (uint16_t)((LG[p] * (256 - cov) + cg * cov) >> 8);
        LB[p] = (uint16_t)((LB[p] * (256 - cov) + cb * cov) >> 8);
        PFCanvas::setPixel(x, y, (uint8_t)LR[p], (uint8_t)LG[p], (uint8_t)LB[p]);
      }
    }
  }
  // the lamp itself
  for (int32_t y = (LY >> 4) - 3; y <= (LY >> 4) + 3; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = (LX >> 4) - 3; x <= (LX >> 4) + 3; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t dx = x * 16 + 8 - LX;
      const int32_t dy = y * 16 + 8 - LY;
      const int32_t d2 = dx * dx + dy * dy;
      if (d2 >= 1156) continue;
      int32_t cov = (34 - SQ[d2]) * 16;
      if (cov <= 0) continue;
      if (cov > 256) cov = 256;
      const int p = y * W + x;
      LR[p] = (uint16_t)((LR[p] * (256 - cov) + 255 * cov) >> 8);
      LG[p] = (uint16_t)((LG[p] * (256 - cov) + 250 * cov) >> 8);
      LB[p] = (uint16_t)((LB[p] * (256 - cov) + 236 * cov) >> 8);
      PFCanvas::setPixel((int)x, (int)y, (uint8_t)LR[p], (uint8_t)LG[p], (uint8_t)LB[p]);
    }
  }
  PFCanvas::present();
}
}  // namespace Ricochet
