// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Glass Block
// Author:  patternflow-lab
// Lineage: original, pattern round 338
// Twin:    incoming/pattern-study/patterns/glass-block.js (the JavaScript is the source of truth)
//
// The device's copy of Glass Block, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call runs anywhere: the sine comes from an integer
// polynomial, the soft fall, the tone curve and the 512 tint classes (glass
// pass-through times the tint of the centre, the rim, the highlight or the
// joint) are counted out in integers in setup(). Two buffers come from PFMem
// once: a 32 KB table that holds, for every LED, where its line of sight
// lands in the light field (sixteenths of a cell) and its tint class, and the
// light field itself, 64 x 96 cells of four 16-bit slots (red, green, blue
// and one unused, so a lookup reads two neighbouring runs; 48 KB). The table
// is rebuilt only when Mould, Courses or Depth changes (about the work of one
// frame), and it also records which cells it reads, so a frame builds only
// those: a gradient and at most 30 separable soft boxes (one multiply per
// weight, three per cell). Then a glass LED costs one table read, a bilinear
// lookup of three channels (nine multiplies, twelve reads), three tint
// multiplies and three tone reads; a joint LED reads its nearest cell only.
// Statics come to about 14 KB. The clocks are 32-bit microsecond integers.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GlassBlock {
const char* NAME = "Glass Block";
const char* const KNOB_LABELS[4] = {"Mould", "Courses", "Depth", "Traffic"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int FW = 64;  // light field cells across, 2 LED a cell, LED -32..95
constexpr int FH = 96;  // cells down, LED -32..159
constexpr int FN = FW * FH;
constexpr int MAXW = 8;
constexpr int MAXD = 12;
constexpr int MAXS = 4;
constexpr int FADE = 107;  // window fade: 4096 in 2.5 s, (us * FADE) >> 16
static const int MIXED[7] = {16, 32, 8, 8, 16, 32, 16};

// knobs, opening where the Lab opens them
float mould = 0.0f;
float courses = 2.0f;
float depth = 0.0f;
float traffic = 0.06f;

int32_t SIN[1024];   // Q14, 1024 steps a turn
int32_t FALL[257];   // (1 - t^2)^2, 255..0
uint8_t TONE[1024];  // light to LED level
int16_t MUL[512 * 3];
int16_t ADD[512 * 3];

// tints: centre, rim depths 1..3, highlight strong..soft (4..6), joint (7)
static const int16_t RM[8][3] = {
    {240, 256, 236}, {205, 238, 206}, {168, 214, 172}, {124, 182, 136},
    {150, 205, 160}, {158, 210, 166}, {164, 212, 170}, {0, 0, 0},
};
static const int16_t RA[8][3] = {
    {0, 4, 3}, {2, 9, 6}, {3, 13, 9}, {4, 18, 12},
    {170, 182, 196}, {100, 108, 118}, {52, 56, 62}, {58, 50, 42},
};
static const int16_t WIN_COL[5][3] = {
    {1500, 760, 180}, {1500, 560, 110}, {1450, 1020, 560}, {1500, 860, 210}, {850, 1200, 1200},
};
static const int16_t LAMP_COL[5][3] = {
    {1500, 1250, 900}, {1450, 200, 120}, {1500, 900, 260}, {300, 1150, 1150}, {760, 900, 1500},
};
static const int16_t HAZE_COL[4][3] = {
    {300, 110, 420}, {70, 300, 320}, {380, 100, 220}, {110, 160, 430},
};
static const uint32_t HAZE_K[8] = {557, 449, 419, 353, 317, 305, 245, 221};

int32_t* LUT = nullptr;  // from PFMem
uint16_t* F = nullptr;   // the light field from PFMem, four slots a cell: red, green, blue, unused
int32_t WX[FW];
int32_t WY[FH];

int curMould = -1, curLay = -1, curDi = -1, t256 = 15;
// the cells the table reads, so a frame builds only those
int bi0 = 0, bi1 = FW - 1, bj0 = 0, bj1 = FH - 1;
int32_t salt = 0;
// windows: centre and half size in LED Q4, colour, level 0..4096, on, timer in us
int32_t wx[MAXW], wy[MAXW], whx[MAXW], why[MAXW], wc[MAXW], wl[MAXW], won[MAXW], wt[MAXW];
// signs: base centre in LED Q4
int32_t sx0 = 0, sy0 = 0, sx1 = 0, sy1 = 0;
// lamps: place in LED Q16, velocity in LED Q16 per 2^20 us at Traffic 0, colour, soft size LED Q4
int32_t dx[MAXD], dy[MAXD], dvx[MAXD], dvy[MAXD], dc[MAXD], ds[MAXD];
// sweeps: on, x in LED Q16, y in LED Q4, velocity, and the wait for the next one
int32_t son[MAXS], sx[MAXS], sy[MAXS], sv[MAXS];
int32_t swait = 0;
// 32-bit clocks
uint32_t cMx = 0x243f6a88u, cMy = 0x85a308d3u, cCx = 0x13198a2eu, cCy = 0x03707344u;
uint32_t cP0 = 0xa4093822u, cP1 = 0x299f31d0u, cWarm = 0x082efa98u, cCool = 0xec4e6c89u;
uint32_t cH[8] = {0x452821e6u, 0x38d01377u, 0xbe5466cfu, 0x34e90c6cu, 0xc0ac29b7u, 0xc97c50ddu, 0x3f84d5b5u, 0xb5470917u};

// The JavaScript's Math.random() draws, in the same order, as 32-bit draws.
inline uint32_t rnd32() { return esp_random(); }
inline int32_t rndN(int32_t n) { return (int32_t)(((uint64_t)rnd32() * (uint32_t)n) >> 32); }

inline uint32_t hash3(int a, int b, int s) {
  uint32_t h = ((uint32_t)a * 0x27d4eb2du) ^ ((uint32_t)b * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b1u);
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

inline int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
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

// a lamp from the edge it enters by, heading across
inline void spawnLamp(int k, bool inside) {
  const int a = rndN(1024);
  const int ang = (rnd32() >> 30) == 0 ? (256 + ((a * 170) >> 10) - 85) & 1023 : (((a * 170) >> 10) - 85) & 1023;
  const int back = (int)(rnd32() >> 31);
  const int mag = 196608 + rndN(262144);
  int vx = ((mag >> 6) * SIN[(ang + 256) & 1023]) >> 8;
  int vy = ((mag >> 6) * SIN[ang]) >> 8;
  if (back) {
    vx = -vx;
    vy = -vy;
  }
  dvx[k] = vx;
  dvy[k] = vy;
  dc[k] = rndN(5);
  ds[k] = 80 + rndN(64);
  const int px = rndN(112) - 24;
  const int py = rndN(176) - 24;
  if (inside) {
    dx[k] = px * 65536;
    dy[k] = py * 65536;
  } else if ((vx < 0 ? -vx : vx) >= (vy < 0 ? -vy : vy)) {
    dx[k] = (vx > 0 ? -24 : 88) * 65536;
    dy[k] = py * 65536;
  } else {
    dx[k] = px * 65536;
    dy[k] = (vy > 0 ? -24 : 152) * 65536;
  }
}

// a window somewhere in its band of the wall behind
inline void placeWindow(int k) {
  wx[k] = (rndN(80) - 8) * 16;
  wy[k] = ((k * 144 + rndN(144)) / MAXW) * 16 - 8 * 16;
  whx[k] = 56 + rndN(64);
  why[k] = 72 + rndN(88);
  const int c = rndN(16);
  wc[k] = c < 15 ? (c & 3) : 4;
}

// where each LED looks into the light field, and the tint it carries
inline void rebuild() {
  const int md = curMould, lay = curLay, di = curDi;
  const int D8 = 26 + ((di * di * 410) >> 10);
  const int dk = di > 16 ? (di - 16) * 12 : 0;
  int course = 0, c0 = 0;
  int xlo = 1023, xhi = 0, ylo = 2047, yhi = 0;
  for (int y = 0; y < FRAME_H; y++) {
    int P, bj, ly;
    if (lay == 4) {
      if (y - c0 >= MIXED[course]) {
        c0 += MIXED[course];
        course++;
      }
      P = MIXED[course];
      bj = course;
      ly = y - c0;
    } else {
      P = lay == 1 ? 32 : 16;
      bj = y / P;
      ly = y - bj * P;
    }
    const int S = P - 2;
    const int Deff = (D8 * (P + 16) * 8) >> 8;
    const int rimW = 1 + (S >> 3);
    for (int x = 0; x < FRAME_W; x++) {
      const int bi = x / P;
      const int lx = x - bi * P;
      int offx = 0, offy = 0, cls;
      if (lx == 0 || lx == P - 1 || ly == 0 || ly == P - 1) {
        cls = 7;
      } else {
        const int ex = lx - 1, ey = ly - 1;
        // the mould's own frame: turned a quarter in every other block of the basket weave
        const bool turn = lay == 3 && ((bi + bj) & 1) == 1;
        const int ma = turn ? ey : ex;
        const int mb = turn ? S - 1 - ex : ey;
        const int u = ((ma * 2 + 1 - S) * 256) / S;
        const int v = ((mb * 2 + 1 - S) * 256) / S;
        int su = 0, sv = 0, ridge = 0, tl = 0;
        if (md == 0) {
          // wave: two ripples down the block whose crests meander across it
          const int wig = SIN[((u + 256) * 2) & 1023];
          const int ph = ((v + 256) * 4 + ((wig * 300) >> 14)) & 1023;
          const int cs = SIN[(ph + 256) & 1023];
          sv = (cs * 72) >> 14;
          su = (sv * ((SIN[(((u + 256) * 2) + 256) & 1023] * 15073) >> 14)) >> 14;
          const int sn = SIN[ph];
          if (sn > 10000) ridge = ((sn - 10000) * 255) / 6384;
        } else if (md == 1) {
          // reeded: cylinder flutes across the block
          const int nf = S <= 8 ? 2 : S <= 16 ? 3 : 5;
          const int q = (ma * 2 + 1) * nf;
          const int f = q / (2 * S);
          const int t = (((q - f * 2 * S) * 2 - 2 * S) * 256) / (2 * S);
          su = -((t * 80) >> 8);
          const int at = t < 0 ? -t : t;
          if (at > 176) ridge = (at - 176) * 3;
          tl = at > 208 ? (at - 208) >> 3 : 0;
        } else if (md == 2) {
          // prism: a pyramid of four triangular faces meeting at the middle
          const int au = u < 0 ? -u : u, av = v < 0 ? -v : v;
          if (au >= av) su = u < 0 ? 80 : -80;
          else sv = v < 0 ? 80 : -80;
          const int dd = au > av ? au - av : av - au;
          if (dd < 24) ridge = 150 - dd * 6;
        } else if (md == 3) {
          // ice: six flat facets, each tilted its own way, bright cracks between them
          int da = 1 << 30, db = 1 << 30, ka = 0, kb = 0;
          for (int k = 0; k < 6; k++) {
            const uint32_t hh = hash3(bi, bj, k + salt);
            const int pu = (((int)(hh & 511) - 256) * 7) >> 3;
            const int pv = (((int)((hh >> 9) & 511) - 256) * 7) >> 3;
            const int d2 = (u - pu) * (u - pu) + (v - pv) * (v - pv);
            if (d2 < da) {
              db = da;
              kb = ka;
              da = d2;
              ka = k;
            } else if (d2 < db) {
              db = d2;
              kb = k;
            }
          }
          const uint32_t h2 = hash3(bi, bj, ka + 8 + salt);
          su = (((int)(h2 & 255) - 128) * 96) >> 7;
          sv = (((int)((h2 >> 8) & 255) - 128) * 96) >> 7;
          tl = (int)((h2 >> 16) & 3);
          const uint32_t ha = hash3(bi, bj, ka + salt), hb = hash3(bi, bj, kb + salt);
          const int ddu = ((((int)(ha & 511) - 256) * 7) >> 3) - ((((int)(hb & 511) - 256) * 7) >> 3);
          const int ddv = ((((int)((ha >> 9) & 511) - 256) * 7) >> 3) - ((((int)((hb >> 9) & 511) - 256) * 7) >> 3);
          const int span = 2 * isqrt(ddu * ddu + ddv * ddv) * 640;
          const int gap = (db - da) * S;
          if (span > 0 && gap < span) ridge = 255 - (gap * 255) / span;
        } else {
          // clear with bubbles: a faint long wave and two round lenses
          const uint32_t h0 = hash3(bi, bj, 40 + salt);
          su = (SIN[(v + 256 + (int)(h0 & 1023)) & 1023] * 10) >> 14;
          sv = (SIN[(u + 256 + (int)((h0 >> 10) & 1023)) & 1023] * 10) >> 14;
          for (int k = 0; k < 2; k++) {
            const uint32_t hh = hash3(bi, bj, 32 + k + salt);
            const int bu = (((int)(hh & 511) - 256) * 9) >> 4;
            const int bv = (((int)((hh >> 9) & 511) - 256) * 9) >> 4;
            int R = 48 + (int)((hh >> 18) & 31);
            if (R * 5 > S * 32) R = (S * 32) / 5;
            const int qx = ((u - bu) * S) >> 5, qy = ((v - bv) * S) >> 5;
            const int d2 = qx * qx + qy * qy;
            if (d2 < R * R) {
              // a smooth lens: bends most at the middle and not at all at the edge
              const int w = ((R * R - d2) * 256) / (R * R);
              const int w2 = (w * w) >> 8;
              su = -((qx * 3 * w2) >> 10);
              sv = -((qy * 3 * w2) >> 10);
              ridge = w2 >> 1;
            }
          }
        }
        // back to the screen's frame
        int sxx = turn ? -sv : su;
        int syy = turn ? su : sv;
        // the thick rim throws the line of sight outwards
        const int rx = ex < S - 1 - ex ? ex : S - 1 - ex;
        const int ry = ey < S - 1 - ey ? ey : S - 1 - ey;
        int rim = 0;
        if (rx < rimW) {
          sxx += ex * 2 < S ? -64 : 64;
          rim = rimW - rx;
        }
        if (ry < rimW) {
          syy += ey * 2 < S ? -64 : 64;
          if (rimW - ry > rim) rim = rimW - ry;
        }
        int code = rim == 0 ? 0 : (rim * 3 + rimW - 1) / rimW;
        if (ey == 0) code = ex * 2 < S ? 4 : 5;
        else if (ey == 1 && S > 8) code = ex * 2 < S ? 5 : 6;
        const int fr = (sxx * sxx + syy * syy) >> 11;
        int g = 30 - (fr > 14 ? 14 : fr) - tl + ((ridge * dk) >> 12) + (ridge >> 6);
        g = g < 0 ? 0 : g > 63 ? 63 : g;
        cls = g * 8 + code;
        offx = (sxx * Deff) >> 8;
        offy = (syy * Deff) >> 8;
      }
      int fx = (x * 16 + 8 + offx + 496) >> 1;
      int fy = (y * 16 + 8 + offy + 496) >> 1;
      fx = fx < 0 ? 0 : fx > 1007 ? 1007 : fx;
      fy = fy < 0 ? 0 : fy > 1519 ? 1519 : fy;
      if (fx < xlo) xlo = fx;
      if (fx > xhi) xhi = fx;
      if (fy < ylo) ylo = fy;
      if (fy > yhi) yhi = fy;
      LUT[y * FRAME_W + x] = fx | (fy << 10) | (cls << 21);
    }
  }
  bi0 = xlo >> 4;
  bi1 = (xhi >> 4) + 1;
  bj0 = ylo >> 4;
  bj1 = (yhi >> 4) + 1;
}

// a soft box: centre, core half size and soft edge in LED Q4, colour in light units
inline void splat(int cx, int cy, int kx, int sxs, int ky, int sys, int r, int g, int b) {
  const int ex = kx + sxs, ey = ky + sys;
  int i0 = (cx - ex + 496) >> 5, i1 = ((cx + ex + 496) >> 5) + 1;
  int j0 = (cy - ey + 496) >> 5, j1 = ((cy + ey + 496) >> 5) + 1;
  i0 = i0 < bi0 ? bi0 : i0;
  j0 = j0 < bj0 ? bj0 : j0;
  i1 = i1 > bi1 ? bi1 : i1;
  j1 = j1 > bj1 ? bj1 : j1;
  if (i0 > i1 || j0 > j1) return;
  const int ivx = (256 << 8) / sxs, ivy = (256 << 8) / sys;
  for (int i = i0; i <= i1; i++) {
    int d = (2 * i - 31) * 16 - cx;
    d = d < 0 ? -d : d;
    if (d <= kx) {
      WX[i] = 255;
    } else {
      const int t = ((d - kx) * ivx) >> 8;
      WX[i] = t > 255 ? 0 : FALL[t];
    }
  }
  for (int j = j0; j <= j1; j++) {
    int d = (2 * j - 31) * 16 - cy;
    d = d < 0 ? -d : d;
    if (d <= ky) {
      WY[j] = 255;
    } else {
      const int t = ((d - ky) * ivy) >> 8;
      WY[j] = t > 255 ? 0 : FALL[t];
    }
  }
  for (int j = j0; j <= j1; j++) {
    const int wyv = WY[j];
    if (!wyv) continue;
    const int row = j * FW;
    for (int i = i0; i <= i1; i++) {
      const int w = (WX[i] * wyv) >> 8;
      if (!w) continue;
      uint16_t* q = F + ((row + i) << 2);
      q[0] = (uint16_t)(q[0] + ((r * w) >> 8));
      q[1] = (uint16_t)(q[1] + ((g * w) >> 8));
      q[2] = (uint16_t)(q[2] + ((b * w) >> 8));
    }
  }
}

inline void buildField() {
  const int blur = curDi * 2;
  // night gradient and two wandering glow bands
  const int warmY = 640 + ((SIN[cWarm >> 22] * 900) >> 14);
  const int coolX = 512 + ((SIN[cCool >> 22] * 700) >> 14);
  for (int j = bj0; j <= bj1; j++) {
    int d = (2 * j - 31) * 16 - warmY;
    d = d < 0 ? -d : d;
    const int t = (d * 256) / 560;
    WY[j] = t > 255 ? 0 : FALL[t];
  }
  for (int i = bi0; i <= bi1; i++) {
    int d = (2 * i - 31) * 16 - coolX;
    d = d < 0 ? -d : d;
    const int t = (d * 256) / 480;
    WX[i] = t > 255 ? 0 : FALL[t];
  }
  for (int j = bj0; j <= bj1; j++) {
    const int a = j < 16 ? 0 : j >= 80 ? 255 : (j - 16) * 4;
    const int wyv = WY[j];
    const int r0 = 50 + ((60 * a) >> 8) + ((90 * wyv) >> 8);
    const int g0 = 60 - ((20 * a) >> 8) + ((30 * wyv) >> 8);
    const int b0 = 130 - ((30 * a) >> 8) + ((50 * wyv) >> 8);
    const int row = j * FW;
    for (int i = bi0; i <= bi1; i++) {
      const int wxv = WX[i];
      uint16_t* q = F + ((row + i) << 2);
      q[0] = (uint16_t)(r0 + ((10 * wxv) >> 8));
      q[1] = (uint16_t)(g0 + ((70 * wxv) >> 8));
      q[2] = (uint16_t)(b0 + ((60 * wxv) >> 8));
    }
  }
  // four wide hazes of coloured light
  for (int k = 0; k < 4; k++) {
    splat(512 + ((SIN[cH[k * 2] >> 22] * 640) >> 14), (16 + 32 * k) * 16 + ((SIN[cH[k * 2 + 1] >> 22] * 480) >> 14),
          0, 400 + blur, 0, 400 + blur, HAZE_COL[k][0], HAZE_COL[k][1], HAZE_COL[k][2]);
  }
  // windows
  for (int k = 0; k < MAXW; k++) {
    const int l = wl[k];
    if (!l) continue;
    const int16_t* c = WIN_COL[wc[k]];
    splat(wx[k], wy[k], whx[k] - (blur >> 1), 32 + blur, why[k] - (blur >> 1), 32 + blur,
          (c[0] * l) >> 12, (c[1] * l) >> 12, (c[2] * l) >> 12);
  }
  // signs
  const int p0 = 208 + ((SIN[cP0 >> 22] * 48) >> 14);
  const int p1 = 208 + ((SIN[cP1 >> 22] * 48) >> 14);
  splat(sx0 + ((SIN[cMx >> 22] * 160) >> 14), sy0 + ((SIN[cMy >> 22] * 96) >> 14),
        128 - (blur >> 1), 48 + blur, 24, 40 + blur, (1350 * p0) >> 8, (160 * p0) >> 8, (820 * p0) >> 8);
  splat(sx1 + ((SIN[cCx >> 22] * 128) >> 14), sy1 + ((SIN[cCy >> 22] * 160) >> 14),
        24, 40 + blur, 144 - (blur >> 1), 48 + blur, (150 * p1) >> 8, (1000 * p1) >> 8, (1300 * p1) >> 8);
  // lamps
  const int nd = t256 == 0 ? 0 : 5 + ((t256 * 7) >> 8);
  for (int k = 0; k < nd; k++) {
    const int16_t* c = LAMP_COL[dc[k]];
    splat(dx[k] >> 12, dy[k] >> 12, 0, ds[k] + blur, 0, ds[k] + blur, c[0], c[1], c[2]);
  }
  // headlight sweeps
  for (int k = 0; k < MAXS; k++) {
    if (!son[k]) continue;
    splat(sx[k] >> 12, sy[k], 64, 192 + blur, 192, 256 + blur, 1400, 1250, 950);
  }
}

// the knobs as whole steps, and the table when one of the first three moved
inline void readKnobs() {
  int m = PFMath::ifloor(mould + 0.5f);
  m = m < 0 ? 0 : m > 4 ? 4 : m;
  int lay = PFMath::ifloor(courses + 0.5f);
  lay = lay < 1 ? 1 : lay > 4 ? 4 : lay;
  int di = PFMath::ifloor((depth + 1.0f) * 24.0f + 0.5f);
  di = di < 0 ? 0 : di > 48 ? 48 : di;
  int t = PFMath::ifloor(traffic * 256.0f);
  t256 = t < 0 ? 0 : t > 256 ? 256 : t;
  if (m != curMould || lay != curLay || di != curDi) {
    curMould = m;
    curLay = lay;
    curDi = di;
    rebuild();
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8;
    const int f = i & 255;
    const int t = ((q & 1) ? 256 - f : f) << 6;
    const int t2 = (t * t) >> 14;
    int s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
    if (s > 16384) s = 16384;
    SIN[i] = q >= 2 ? -s : s;
  }
  for (int i = 0; i < 256; i++) {
    const int a = (65536 - i * i) >> 8;
    FALL[i] = (a * a * 255) >> 16;
  }
  FALL[256] = 0;
  for (int i = 0; i < 1024; i++) TONE[i] = (uint8_t)((255 * i * 1223) / (1023 * (i + 200)));
  for (int g = 0; g < 64; g++)
    for (int code = 0; code < 8; code++)
      for (int c = 0; c < 3; c++) {
        const int k = (g * 8 + code) * 3 + c;
        MUL[k] = (int16_t)(code == 7 ? 13 - c : (g * 8 * RM[code][c]) >> 8);
        ADD[k] = RA[code][c];
      }
  LUT = (int32_t*)PFMem::alloc(sizeof(int32_t) * FRAME_W * FRAME_H);
  F = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * 4 * FN);

  salt = (int32_t)(rnd32() & 0xffff);
  for (int k = 0; k < MAXW; k++) {
    placeWindow(k);
    won[k] = (rnd32() >> 16) < 42598u ? 1 : 0;
    wl[k] = won[k] * 4096;
    wt[k] = 1000000 + rndN(12000000);
  }
  sx0 = (8 + rndN(48)) * 16;
  sy0 = (14 + rndN(40)) * 16;
  sx1 = (8 + rndN(48)) * 16;
  sy1 = (74 + rndN(40)) * 16;
  for (int k = 0; k < MAXD; k++) spawnLamp(k, true);
  for (int k = 0; k < MAXS; k++) son[k] = 0;
  swait = 2000000 + rndN(6000000);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mould, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &courses, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &depth, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &traffic, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!LUT) return;
  readKnobs();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  const int ius = (int)us;
  const uint32_t sf = 256u + (uint32_t)t256 * 3u;
  const uint32_t step = (us * sf) >> 8;
  cMx += step * 91u;
  cMy += step * 71u;
  cCx += step * 59u;
  cCy += step * 111u;
  cP0 += us * 331u;
  cP1 += us * 249u;
  cWarm += us * 105u;
  cCool += us * 81u;
  for (int k = 0; k < 8; k++) cH[k] += step * HAZE_K[k];

  // windows go on and off at random times and fade over 2.5 s
  const int fade = (ius * FADE) >> 16;
  for (int k = 0; k < MAXW; k++) {
    wt[k] -= ius;
    if (wt[k] <= 0) {
      const uint32_t r = rnd32() >> 16;
      if (won[k]) {
        won[k] = r < 26214u ? 0 : 1;
      } else if (r < 45875u) {
        won[k] = 1;
        // a dark window lights up somewhere else
        if (wl[k] == 0) placeWindow(k);
      }
      wt[k] = 4000000 - t256 * 12000 + rndN(18000000 - t256 * 60000);
    }
    const int goal = won[k] * 4096;
    if (wl[k] < goal) wl[k] = wl[k] + fade > goal ? goal : wl[k] + fade;
    else if (wl[k] > goal) wl[k] = wl[k] - fade < goal ? goal : wl[k] - fade;
  }
  // lamps on straight paths, a new one when one leaves
  const int ls = 384 + t256 * 7;
  const int lus = ls * ius;
  for (int k = 0; k < MAXD; k++) {
    dx[k] += (int32_t)(((int64_t)dvx[k] * lus) >> 28);
    dy[k] += (int32_t)(((int64_t)dvy[k] * lus) >> 28);
    const int px = dx[k] >> 16, py = dy[k] >> 16;
    if (px < -28 || px > 92 || py < -28 || py > 156) spawnLamp(k, false);
  }
  // headlight sweeps
  const int ss = 256 + t256 * 6;
  for (int k = 0; k < MAXS; k++) {
    if (!son[k]) continue;
    sx[k] += (int32_t)(((int64_t)sv[k] * (ss * ius)) >> 28);
    const int px = sx[k] >> 16;
    if (px < -48 || px > 112) son[k] = 0;
  }
  swait -= ius;
  if (swait <= 0) {
    for (int k = 0; k < MAXS; k++) {
      if (son[k]) continue;
      const int dir = (int)(rnd32() >> 31);
      son[k] = 1;
      sy[k] = (rndN(148) - 10) * 16;
      const int v = 1048576 + rndN(1310720);
      sv[k] = dir ? -v : v;
      sx[k] = (dir ? 110 : -46) * 65536;
      break;
    }
    const int base = 106000000 / (t256 * 4 + 11);
    swait = base + rndN(base);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!LUT || !F) {
    PFCanvas::present();
    return;
  }
  if (curMould < 0) readKnobs();
  buildField();
  int p = 0;
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++, p++) {
      const int e = LUT[p];
      const int fx = e & 1023, fy = (e >> 10) & 2047, m = (e >> 21) * 3;
      const int wxs = fx & 15, wys = fy & 15;
      const uint16_t* q0 = F + ((((fy >> 4) << 6) + (fx >> 4)) << 2);
      if ((e & 0xe00000) == 0xe00000) {
        // a joint: a trace of the light at its own cell over the warm grey
        const int vr = (((q0[0] * MUL[m]) >> 8) + ADD[m]) >> 2;
        const int vg = (((q0[1] * MUL[m + 1]) >> 8) + ADD[m + 1]) >> 2;
        const int vb = (((q0[2] * MUL[m + 2]) >> 8) + ADD[m + 2]) >> 2;
        PFCanvas::setPixel(x, y, TONE[vr > 1023 ? 1023 : vr], TONE[vg > 1023 ? 1023 : vg], TONE[vb > 1023 ? 1023 : vb]);
        continue;
      }
      const uint16_t* q1 = q0 + FW * 4;
      int a = q0[0], b = q0[4], c = q1[0], d = q1[4];
      int t = a + (((b - a) * wxs) >> 4), s = c + (((d - c) * wxs) >> 4);
      int v = ((((t + (((s - t) * wys) >> 4)) * MUL[m]) >> 8) + ADD[m]) >> 2;
      const uint8_t R = TONE[v > 1023 ? 1023 : v];
      a = q0[1]; b = q0[5]; c = q1[1]; d = q1[5];
      t = a + (((b - a) * wxs) >> 4); s = c + (((d - c) * wxs) >> 4);
      v = ((((t + (((s - t) * wys) >> 4)) * MUL[m + 1]) >> 8) + ADD[m + 1]) >> 2;
      const uint8_t G = TONE[v > 1023 ? 1023 : v];
      a = q0[2]; b = q0[6]; c = q1[2]; d = q1[6];
      t = a + (((b - a) * wxs) >> 4); s = c + (((d - c) * wxs) >> 4);
      v = ((((t + (((s - t) * wys) >> 4)) * MUL[m + 2]) >> 8) + ADD[m + 2]) >> 2;
      const uint8_t B = TONE[v > 1023 ? 1023 : v];
      PFCanvas::setPixel(x, y, R, G, B);
    }
  }
  PFCanvas::present();
}
}  // namespace GlassBlock
