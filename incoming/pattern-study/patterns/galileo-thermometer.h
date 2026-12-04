// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Galileo Thermometer
// Author:  patternflow-lab
// Lineage: the Galileo thermometer, bulbs of coloured liquid with tagged weights in a sealed column (Florence, Accademia del Cimento era, 17th century, year from memory); the density model with a stratified column, the contacts and the drawing original, pattern round 348
// Twin:    incoming/pattern-study/patterns/galileo-thermometer.js (the JavaScript is the source of truth)
//
// The device's copy of Galileo Thermometer, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is eleven bulbs of integers (positions in 4096ths of a LED),
// ticked 122 times a second from a microsecond clock: a spring and a drag a
// bulb, and pair contacts between the bulbs and their tags, a few hundred
// integer tests a frame. The room is eight phase clocks read from an integer
// sine table, a lag a bulb, and a door that steps the liquid now and then. The
// scene (backdrop, glass, brass, bokeh) is painted once in setup() into a
// 24 KB buffer from PFMem, and a frame copies it, tints
// the 24 by 102 LED of liquid with six multiplies each, draws the bulbs (at
// most about 14 by 14 LED each, one table read and a blend a LED) and their
// tags, lays four columns of reflection over the glass and sends the 24 KB
// frame buffer to the panel. The sphere's shading is three 33 by 33 tables read
// by a bulb's offset from its centre. No libm call runs at all: setup() builds
// the sine and the sphere tables from integers, nothing is allocated after it,
// and the statics come to about 8 KB. The first four updates each run 16
// passes of contacts to part the bulbs of the opening.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GalileoThermometer {
const char* NAME = "Galileo Thermometer";
const char* const KNOB_LABELS[4] = {"Bulbs", "Swing", "Spread", "Syrup"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int U = 4096;  // one LED in the model
constexpr int TICK_US = 8192;
constexpr int NB = 11;
constexpr int XL = 20 * U;  // free width of the liquid, x 20 to 43
constexpr int XR = 44 * U;
constexpr int YT = 11 * U;  // free height, y 11 to 112
constexpr int YB = 113 * U;
constexpr int TAGL = 6 * U;  // a tag hangs this far under the bulb
constexpr int TAGC = 4 * U;  // its disc centre
constexpr int TAGR = 2 * U;
constexpr int KB = 922;  // spring of the column, Q16 per density unit
constexpr int KQ = 18;
constexpr int SWEEP = 4400;  // the largest set whose temperature clocks run at full pace
constexpr int PUSH = 96;     // the most a contact moves a bulb in one pass, in 256ths of a LED

// knobs, opening where the Lab opens them
float bulbs = 0.0f;
float swing = 2.0f;
float spread = 0.2f;
float syrup = 0.06f;

static const int DIA2[12] = {0, 0, 0, 0, 28, 26, 25, 23, 22, 21, 20, 20};  // bulb width by count, in half LED
static const uint32_t RATE[8] = {183, 296, 486, 760, 28, 55, 39, 17};
static const uint32_t PH0[8] = {3961178265u, 2091456804u, 1703776819u, 333099510u, 0u, 1000000000u, 3000000000u, 1700000000u};
static const int WGT[4] = {97, 73, 53, 33};
static const uint32_t BR[NB] = {31, 41, 29, 47, 53, 37, 61, 43, 49, 33, 57};  // each bulb's own slow clock, 70 to 148 s, that nudges its density
static const uint32_t BP0[NB] = {305419896u, 2596069104u, 878082192u, 1737075661u, 3203331953u, 1111967543u, 4023233417u, 2240116133u, 558161692u, 3149642683u, 1894217265u};
static const int SHL[NB] = {6, 4, 7, 5, 8, 4, 7, 5, 6, 8, 5};  // each bulb follows the room's temperature with a lag of 2 to the power of this many ticks
static const int JEWEL[6][3] = {{208, 22, 58}, {255, 156, 18}, {150, 232, 34}, {0, 196, 176}, {138, 58, 240}, {255, 96, 168}};
static const int GX[4] = {21, 22, 42, 43};
// x, y, radius, colour, alpha of the lamp and the out-of-focus discs
static const int BOKEH[13][7] = {
    {-7, 57, 23, 255, 176, 88, 108}, {8, 14, 7, 255, 160, 60, 68},   {13, 31, 4, 255, 120, 70, 56},  {4, 98, 8, 255, 170, 80, 64},
    {14, 112, 6, 255, 110, 90, 48},  {6, 121, 4, 255, 200, 120, 44}, {54, 16, 6, 255, 150, 70, 44},  {58, 40, 9, 255, 175, 95, 40},
    {52, 70, 5, 255, 110, 110, 36},  {59, 92, 8, 255, 160, 80, 38},  {50, 112, 5, 255, 140, 90, 33}, {60, 8, 4, 220, 150, 110, 32},
    {56, 58, 6, 80, 170, 190, 24}};
static const int CAPROWS[9][4] = {{1, 25, 38, 120}, {2, 22, 41, 200}, {3, 20, 43, 256}, {4, 20, 43, 256}, {5, 20, 43, 232},
                                  {6, 20, 43, 190}, {7, 19, 44, 256}, {8, 18, 45, 256}, {9, 18, 45, 120}};
static const int FOOT[8][4] = {{117, 15, 48, 256}, {118, 15, 48, 236}, {119, 15, 48, 200}, {120, 13, 50, 190},
                               {121, 13, 50, 170}, {122, 13, 50, 150}, {123, 13, 50, 120}, {124, 14, 49, 230}};

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint8_t SPH_B[33 * 33], SPH_H[33 * 33], SPH_R[33 * 33];
uint8_t GLOSS[4 * H];
uint8_t* SCENE = nullptr;  // the backdrop, glass and brass, from PFMem
uint8_t* fb = nullptr;     // the frame being built, from PFMem

// the state
bool ready = false, first = true;
int cap = PUSH;
int n = 0, settle = 0;
int32_t acc = 0;
uint32_t rs = 0x2545f491u;
uint32_t ph[8];
int f256 = 128, sp = 1228, sy = 61, e256 = 0;
int temp = 128, rho = 0, scale = 256, gr = 256, reachNow = 4096;
int nd = 0, ev = 0, pend = 0, evk = 40, evT = 60;  // the door: the step in the liquid's density in 256ths, what is still to arrive, its decay, ticks to the next
int32_t px[NB], py[NB], vx[NB], vy[NB], rad[NB], radT[NB], dens[NB], densT[NB], alpha[NB], tl[NB];
uint32_t bp[NB];
uint8_t act[NB];

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }

static inline int isqrt(int v) {
  int r = 0;
  int b = 1 << 30;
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
  return r;
}

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}

static inline void put(int x, int y, int r, int g, int b) {
  const int p = (y * W + x) * 3;
  SCENE[p] = (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r);
  SCENE[p + 1] = (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g);
  SCENE[p + 2] = (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b);
}

// blend a colour onto the frame buffer at p by a coverage 0..256
static inline void blend(int p, int a, int r, int g, int b) {
  fb[p] = (uint8_t)(fb[p] + (((r - fb[p]) * a) >> 8));
  fb[p + 1] = (uint8_t)(fb[p + 1] + (((g - fb[p + 1]) * a) >> 8));
  fb[p + 2] = (uint8_t)(fb[p + 2] + (((b - fb[p + 2]) * a) >> 8));
}

// ---- the scene: backdrop, glass, brass, built once ---------------------------------

static const int ROWA[3][3] = {{4, 8, 26}, {7, 12, 38}, {3, 6, 20}};

void buildScene() {
  uint8_t* bd = fb;  // the backdrop alone, until the scene is made from it
  for (int y = 0; y < H; y++) {
    int row[3];
    for (int c = 0; c < 3; c++) {
      if (y < 64) row[c] = ROWA[0][c] + ((ROWA[1][c] - ROWA[0][c]) * y) / 64;
      else row[c] = ROWA[1][c] + ((ROWA[2][c] - ROWA[1][c]) * (y - 64)) / 63;
    }
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      int r = row[0], g = row[1], b = row[2];
      {
        const int dx = x + 3, dy = y - 58;
        int f = 256 - (((dx * dx + dy * dy) * 256) / 4096);
        f = f < 0 ? 0 : (f * f) >> 8;
        r += (76 * f) >> 8;
        g += (42 * f) >> 8;
        b += (16 * f) >> 8;
      }
      for (int i = 0; i < 13; i++) {
        const int cx = BOKEH[i][0], cy = BOKEH[i][1], rad8 = BOKEH[i][2];
        if (x < cx - rad8 - 3 || x > cx + rad8 + 3 || y < cy - rad8 - 3 || y > cy + rad8 + 3) continue;
        const int dxq = x * 256 + 128 - cx * 256, dyq = y * 256 + 128 - cy * 256;
        const int d2 = dxq * dxq + dyq * dyq;
        const int r8 = rad8 * 256;
        const int sd = (r8 * r8 - d2) / (2 * r8);
        int cov = ((sd + 512) * 64) >> 8;
        cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
        if (!cov) continue;
        int q = ((d2 >> 8) * 256) / ((r8 * r8) >> 8);
        q = q > 256 ? 256 : q;
        const int fi = 200 + ((q * 56) >> 8);
        const int k = (((cov * fi) >> 8) * BOKEH[i][6]) >> 8;
        r += (BOKEH[i][3] * k) >> 8;
        g += (BOKEH[i][4] * k) >> 8;
        b += (BOKEH[i][5] * k) >> 8;
      }
      bd[p] = (uint8_t)(r > 255 ? 255 : r);
      bd[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      bd[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  memcpy(SCENE, bd, (size_t)W * H * 3);
  // brass across a width, lit from the left
  int MET[28];
  for (int i = 0; i < 28; i++) {
    const int t = i - 7;
    int b1 = 100 - t * t;
    b1 = b1 < 0 ? 0 : b1;
    const int t2 = i - 25;
    int b2 = 9 - t2 * t2;
    b2 = b2 < 0 ? 0 : b2;
    int m = 58 + b1 * 2 + b2 * 5 + (i == 0 ? -30 : 0);
    MET[i] = m > 255 ? 255 : m;
  }
  // glass walls and the liquid
  for (int y = 10; y <= 114; y++) {
    for (int x = 18; x <= 45; x++) {
      const int p = (y * W + x) * 3;
      const int br = bd[p], bg = bd[p + 1], bb = bd[p + 2];
      if (x == 18 || x == 45) {
        put(x, y, ((br * 115) >> 8) + 4, ((bg * 115) >> 8) + 8, ((bb * 115) >> 8) + 16);
      } else if (x == 19) {
        put(x, y, ((br * 150) >> 8) + 30, ((bg * 150) >> 8) + 52, ((bb * 150) >> 8) + 80);
      } else if (x == 44) {
        put(x, y, ((br * 150) >> 8) + 24, ((bg * 150) >> 8) + 42, ((bb * 150) >> 8) + 66);
      } else {
        int xs = 32 + (((63 - 2 * x) * 205) >> 8);
        xs = xs < 0 ? 0 : xs > 63 ? 63 : xs;
        const int q = (y * W + xs) * 3;
        const int e = x - 20;
        const int ed = e < 2 ? 190 + e * 28 : e > 21 ? 190 + (23 - e) * 28 : 256;
        const int dep = 256 - (((y - 11) * 64) / 102);
        const int k = (((ed * dep) >> 8) * 120) >> 8;
        put(x, y, (bd[q] * k) >> 8, (bd[q + 1] * k) >> 8, (bd[q + 2] * k) >> 8);
        SCENE[p] = (uint8_t)(SCENE[p] + 3 > 255 ? 255 : SCENE[p] + 3);
        SCENE[p + 1] = (uint8_t)(SCENE[p + 1] + 10 > 255 ? 255 : SCENE[p + 1] + 10);
        SCENE[p + 2] = (uint8_t)(SCENE[p + 2] + 16 > 255 ? 255 : SCENE[p + 2] + 16);
      }
    }
  }
  // the thick glass at the bottom
  for (int y = 113; y <= 114; y++)
    for (int x = 19; x <= 44; x++) {
      const bool m = y == 113;
      put(x, y, m ? 96 : 40, m ? 126 : 60, m ? 150 : 84);
    }
  // cap
  for (int i = 0; i < 9; i++)
    for (int x = CAPROWS[i][1]; x <= CAPROWS[i][2]; x++) {
      const int m = (MET[x - 18] * CAPROWS[i][3]) >> 8;
      put(x, CAPROWS[i][0], (214 * m) >> 8, (160 * m) >> 8, (74 * m) >> 8);
    }
  // foot
  for (int y = 115; y <= 116; y++)
    for (int x = 18; x <= 45; x++) {
      const int m = (MET[x - 18] * (y == 115 ? 256 : 150)) >> 8;
      put(x, y, (214 * m) >> 8, (160 * m) >> 8, (74 * m) >> 8);
    }
  for (int i = 0; i < 8; i++) {
    const int x0 = FOOT[i][1], x1 = FOOT[i][2];
    for (int x = x0; x <= x1; x++) {
      const int m = MET[((x - x0) * 27 * 2 + (x1 - x0)) / (2 * (x1 - x0))];
      const int mm = (m * FOOT[i][3]) >> 8;
      put(x, FOOT[i][0], (214 * mm) >> 8, (160 * mm) >> 8, (74 * mm) >> 8);
    }
  }
  // the floor in front, darker, with a shadow under the foot
  for (int y = 125; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      const int sh = x >= 8 && x <= 55 ? 150 : 210;
      SCENE[p] = (uint8_t)((bd[p] * sh) >> 8);
      SCENE[p + 1] = (uint8_t)((bd[p + 1] * sh) >> 8);
      SCENE[p + 2] = (uint8_t)((bd[p + 2] * sh) >> 8);
    }
  // reflection strips, alpha by row
  for (int y = 0; y < H; y++) {
    int a = 0;
    if (y >= 13 && y < 24) a = ((y - 13) * 256) / 11;
    else if (y >= 24 && y < 78) a = 256;
    else if (y >= 78 && y < 92) a = ((92 - y) * 256) / 14;
    int b = 0;
    if (y >= 97 && y <= 108) b = y < 99 ? (y - 96) * 110 : y > 106 ? (109 - y) * 110 : 256;
    const int s = a > b ? a : b;
    GLOSS[0 * H + y] = (uint8_t)((s * 150) >> 8);
    GLOSS[1 * H + y] = (uint8_t)((s * 84) >> 8);
    GLOSS[2 * H + y] = (uint8_t)(y >= 16 && y <= 106 ? 22 : 0);
    GLOSS[3 * H + y] = (uint8_t)(y >= 16 && y <= 106 ? 50 : 0);
  }
}

void setup() {
  // an odd polynomial on the first quarter turn, mirrored: integers only, the same table as the JavaScript's
  for (int i = 0; i < 1024; i++) {
    const int q = i & 511;
    const int z = (q <= 256 ? q : 512 - q) * 64;
    const int z2 = (z * z) >> 14;
    const int z3 = (z2 * z) >> 14;
    const int z5 = (z3 * z2) >> 14;
    const int z7 = (z5 * z2) >> 14;
    int s = ((25738 * z) >> 14) - ((10583 * z3) >> 14) + ((1306 * z5) >> 14) - ((77 * z7) >> 14);
    s = s > 16384 ? 16384 : s;
    SIN[i] = (int16_t)(i < 512 ? s : -s);
  }
  {
    const int LX = -115, LY = -141, LZ = 179;
    for (int v = 0; v < 33; v++)
      for (int u = 0; u < 33; u++) {
        const int nx = (u - 16) * 16, ny = (v - 16) * 16;
        const int rr = nx * nx + ny * ny;
        const int nz = rr < 65536 ? isqrt(65536 - rr) : 0;
        int lam = (nx * LX + ny * LY + nz * LZ) >> 8;
        lam = lam < 0 ? 0 : lam;
        const int rim = ((256 - nz) * (256 - nz)) >> 8;
        int b = 124 + ((lam * 110) >> 8) - ((rim * 92) >> 8);
        const int cx = nx - 108, cy = ny - 102;
        int cw = 16384 - (cx * cx + cy * cy);
        cw = cw < 0 ? 0 : cw >> 6;
        b += (((cw * cw) >> 8) * 84) >> 8;
        SPH_B[v * 33 + u] = (uint8_t)clampi(b, 0, 255);
        const int hx = nx + 92, hy = ny + 108;
        int t = 7000 - (hx * hx + hy * hy);
        t = t < 0 ? 0 : t;
        const int h = (t * 9) >> 8;
        SPH_H[v * 33 + u] = (uint8_t)((h * h) >> 8);
        const int rx = ((nx - 72) * 3) >> 1, ry = (ny - 87) * 2;
        int m = 5200 - (rx * rx + ry * ry);
        m = m < 0 ? 0 : m;
        SPH_R[v * 33 + u] = (uint8_t)clampi(m >> 5, 0, 150);
      }
  }
  SCENE = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  fb = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (SCENE && fb) buildScene();
  for (int i = 0; i < 8; i++) ph[i] = PH0[i];
  for (int k = 0; k < NB; k++) {
    bp[k] = BP0[k];
    tl[k] = 0;
  }
}

// ---- the model ---------------------------------------------------------------------

// density of slot k when c bulbs hang, in 4096ths of the column's gradient, about the middle
static inline int densOf(int k, int c) { return (((2 * k - c + 1) * sp) >> 1) + (((SIN[bp[k] >> 22] >> 4) * ((sp * 14) >> 4)) >> 10); }

// how hard the room swings: 14 at the bottom of the knob, 80 at its opening, 224 at the top
static inline int swingGain(int f) { return (f * (f + 192)) >> 9; }

// the temperature: the liquid's density about the middle, and the tint
void climate() {
  const int half = ((n - 1) * sp) >> 1;
  const int reach = half + 2048;
  reachNow = reach;
  scale = reach <= SWEEP ? 256 : (256 * SWEEP) / reach;
  int w = 0;
  for (int i = 0; i < 4; i++) w += WGT[i] * SIN[ph[i] >> 22];
  w >>= 8;
  const int wd = (SIN[ph[4] >> 22] * 5 + SIN[ph[7] >> 22] * 3) >> 3;
  const int amp = (reach * swingGain(f256) * 6) >> 10;
  const int need = reach - 2600 - (amp >> 1);
  // a wide set needs the swell to carry the end bulbs off their walls now and then
  const int extra = reach > 6000 ? reach - 6000 : 0;
  const int ampD = (need > 0 ? need : 0) + (reach >> 4) + extra;
  rho = (((amp >> 4) * w) >> 10) + (((ampD >> 4) * wd) >> 10) + (ev >> 8);
  gr = 256 + ((SIN[ph[5] >> 22] * 5) >> 11) + ((SIN[ph[6] >> 22] * 4) >> 11);
  temp = clampi(40 - (rho * 300) / reach, 0, 256);
}

// the rest height of a density in 4096ths of the free run, 2048 mid, before the walls clip it
static inline int ynOf(int d) { return 2048 + (((d - rho) * 256) / gr); }

// where bulb k hangs at rest for a density of the liquid, centre y
static inline int restY(int k) {
  const int r = rad[k];
  const int ymin = YT + r, ymax = YB - r - TAGL;
  const int yn = clampi(ynOf(dens[k]), 0, 4096);
  return ymin + ((((ymax - ymin) >> 4) * yn) >> 8);
}

void place(int k) {
  rad[k] = radT[k];
  dens[k] = densT[k];
  vx[k] = 0;
  vy[k] = 0;
  tl[k] = rho * 256;
  const int r = rad[k];
  const int j = (int)((rnd() >> 20) % 1024u);
  const int jit = (j - 512) * 2;  // up to a quarter LED either way
  const int xmin = XL + r, xmax = XR - r;
  const int pitch = 2 * r + TAGL + U;
  const int yn = ynOf(dens[k]);
  if (yn < 0 || yn > 4096) {
    // in a pile: floaters from the cap down, sinkers from the base up, two across
    int idx = 0;
    for (int i = 0; i < n; i++) {
      const int dd = ynOf(densOf(i, n));
      if (yn < 0 ? (i < k && dd < 0) : (i > k && dd > 4096)) idx++;
    }
    const bool left = yn < 0 ? !(idx & 1) : (idx & 1) != 0;
    px[k] = (left ? xmin : xmax) + (left ? jit : -jit);
    py[k] = yn < 0 ? YT + r + (idx >> 1) * pitch : YB - r - TAGL - (idx >> 1) * pitch;
  } else {
    px[k] = ((XL + XR) >> 1) + (k & 1 ? 1 : -1) * (((xmax - xmin) * 3) >> 3) + jit;
    py[k] = restY(k);
  }
}

void setN(int c) {
  const bool wasFirst = first;
  first = false;
  const int d = DIA2[c] * (U >> 2);
  for (int k = 0; k < NB; k++) {
    const bool on = k < c;
    radT[k] = d;
    densT[k] = densOf(k, c);
    if (on && !act[k] && alpha[k] == 0) {
      n = c;
      climate();
      place(k);
      alpha[k] = wasFirst ? 256 : 0;
    }
    act[k] = on ? 1 : 0;
  }
  n = c;
  settle = 4;
}

// two circles, A on body i (offset below its centre by oa) and B on body j; push both out.
// Bulbs that overlap nearly level are judged as if the lighter one (i) stood a little higher,
// so a bulb squeezed between two others and the glass always has a way out, down.
static inline void contact(int i, int j, int oa, int ra, int ob, int rb, bool bias) {
  const int ax = px[i], ay = py[i] + oa, bx = px[j], by = py[j] + ob;
  const int dx = (bx - ax) >> 4;
  int dy = (by - ay) >> 4;
  const int D = (ra + rb) >> 4;
  if (dx >= D || dx <= -D || dy >= D || dy <= -D) return;
  if (bias) {
    const int beta = D >> 2;
    if (dy > -beta && dy < beta) dy = beta;
  }
  const int d2 = dx * dx + dy * dy;
  if (d2 >= D * D) return;
  const int dist = isqrt(d2);
  const int nx = (dx * 256) / dist;
  const int ny = (dy * 256) / dist;
  const int ov = D - dist;
  const int qx = clampi((ov * nx) >> 9, -cap, cap);
  const int qy = clampi((ov * ny) >> 9, -cap, cap);
  px[i] -= qx * 16;
  py[i] -= qy * 16;
  px[j] += qx * 16;
  py[j] += qy * 16;
  const int vn = ((vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny) >> 8;
  if (vn < 0) {
    const int ux = (nx * vn) >> 9, uy = (ny * vn) >> 9;
    vx[i] += ux;
    vy[i] += uy;
    vx[j] -= ux;
    vy[j] -= uy;
  }
}

void contacts() {
  for (int i = 0; i < NB - 1; i++) {
    if (!act[i]) continue;
    const int ri = rad[i];
    for (int j = i + 1; j < NB; j++) {
      if (!act[j]) continue;
      const int rj = rad[j];
      contact(i, j, 0, ri, 0, rj, true);
      contact(i, j, ri + TAGC, TAGR, 0, rj, false);
      contact(i, j, 0, ri, rj + TAGC, TAGR, false);
    }
  }
}

void walls(int k, bool bounce) {
  const int r = rad[k];
  const int xmin = XL + r, xmax = XR - r, ymin = YT + r, ymax = YB - r - TAGL;
  if (px[k] < xmin) {
    px[k] = xmin;
    if (vx[k] < 0) vx[k] = 0;
  } else if (px[k] > xmax) {
    px[k] = xmax;
    if (vx[k] > 0) vx[k] = 0;
  }
  if (py[k] < ymin) {
    py[k] = ymin;
    if (vy[k] < 0) vy[k] = bounce && vy[k] < -60 ? (-vy[k] * e256) >> 8 : 0;
  } else if (py[k] > ymax) {
    py[k] = ymax;
    if (vy[k] > 0) vy[k] = bounce && vy[k] > 60 ? (-vy[k] * e256) >> 8 : 0;
  }
}

void relax(int passes) {
  for (int p = 0; p < passes; p++) {
    contacts();
    for (int k = 0; k < NB; k++)
      if (act[k]) walls(k, false);
  }
}

void door() {
  const uint32_t r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
  const int m = (((reachNow * swingGain(f256) * 13) >> 12) * (150 + (int)((r1 >> 20) % 106u))) >> 8;
  pend += (nd == 0 ? -m : (((r2 >> 20) & 1u) ? m : -m)) * 256;  // the first one is warm
  nd++;
  evk = 27 + (int)((r3 >> 20) % 27u);
  evT = 1800 + (int)((r4 >> 20) % 2500u);
}

void tick() {
  climate();
  for (int i = 0; i < 4; i++) ph[i] += (uint32_t)(((int)(RATE[i] * TICK_US) * scale) >> 8);
  // the swell slows when the room hardly swings
  ph[4] += (uint32_t)(((int)(RATE[4] * TICK_US) * (112 + ((f256 * 144) >> 8))) >> 8);
  for (int i = 5; i < 8; i++) ph[i] += RATE[i] * TICK_US;
  // the door: a step of cold or warm that arrives in a fraction of a second and fades over 10 to 20 s
  if (evT > 0)
    evT--;
  else
    door();
  const int tr = pend / 24;
  ev += tr;
  pend -= tr;
  ev -= (ev * evk) / 65536;
  const int zs = (sy * sy) >> 10;
  const int zeta = 100 + ((3400 * zs) >> 10);  // damping ratio, 1000ths
  const int CL = (zeta * 3246) / 1000;          // linear drag a tick, Q16
  const int jost = 256 - ((sy * 230) >> 10);
  for (int k = 0; k < NB; k++) {
    const uint32_t rx = rnd(), ry = rnd();
    bp[k] += BR[k] * (uint32_t)TICK_US;
    const bool live = act[k] || alpha[k] > 0;
    if (!live) continue;
    // radius and density glide to the new count
    int d = radT[k] - rad[k];
    rad[k] += d > 64 ? d >> 3 : d < -64 ? d >> 3 : d;
    d = densT[k] - dens[k];
    dens[k] += d > 32 ? d >> 5 : d < -32 ? d >> 5 : d;
    const int r = rad[k];
    const int ymin = YT + r, ymax = YB - r - TAGL, hc = ymax - ymin;
    const int yn = ((py[k] - ymin) * 4096) / hc;
    tl[k] += (rho * 256 - tl[k]) >> SHL[k];
    const int F = clampi(dens[k] - (tl[k] >> 8) - (((yn - 2048) * gr) >> 8), -12288, 12288);
    int ay = (F * KB) >> 16;
    ay += ((int)((ry >> 20) % 5u) - 2) * ((7 * jost) >> 8);
    // a nudge now and then, which thin liquid keeps bobbing from and thick liquid swallows
    if ((int)(ry & 0xffffu) < ((180 * jost) >> 8)) {
      const int kick = ((140 + ((((int)(rx >> 8) & 127) * 3) >> 1)) * (128 + (jost >> 1))) >> 8;
      vy[k] += ((rx >> 16) & 1u) ? kick : -kick;
    }
    int ax = -(((px[k] - ((XL + XR) >> 1)) * 18) >> 16);
    ax += ((int)((rx >> 20) % 13u) - 6) * ((18 * jost) >> 8);
    int v = vy[k] + ay;
    int av = v < 0 ? -v : v;
    int drag = ((av * CL) >> 16) + ((((av * av) >> 8) * KQ) >> 12);
    drag = drag > av ? av : drag;
    vy[k] = clampi(v < 0 ? v + drag : v - drag, -3000, 3000);
    v = vx[k] + ax;
    av = v < 0 ? -v : v;
    drag = (av * (CL + 4096)) >> 16;
    drag = drag > av ? av : drag;
    vx[k] = clampi(v < 0 ? v + drag : v - drag, -1200, 1200);
    px[k] += vx[k];
    py[k] += vy[k];
    walls(k, true);
    // fades
    const int a = alpha[k] + (act[k] ? 12 : -12);
    alpha[k] = a < 0 ? 0 : a > 256 ? 256 : a;
  }
  relax(2);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bulbs, -3.0f, 4.0f, 7.0f / 48.0f);
  PFParams::apply(input, 1, &swing, 0.5f, 4.0f, 3.5f / 48.0f);
  PFParams::apply(input, 2, &spread, 0.2f, 1.2f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &syrup, 0.0f, 1.0f, 1.0f / 48.0f);
  const int c = clampi(7 + PFMath::ifloor(bulbs + 0.5f), 4, 11);
  f256 = PFMath::ifloor(PFMath::clamp(swing * 64.0f, 32.0f, 256.0f) + 0.5f);
  sp = PFMath::ifloor(PFMath::clamp(spread, 0.2f, 1.2f) * 4096.0f + 0.5f);
  sy = PFMath::ifloor(PFMath::clamp(syrup, 0.0f, 1.0f) * 1024.0f + 0.5f);
  e256 = ((1024 - sy) * 90) >> 10;
  if (!SCENE || !fb) return;
  if (!ready) {
    ready = true;
    rs = esp_random();
    if (rs == 0) rs = 0x2545f491u;
    n = c;
    climate();
    evT = 40 + (int)((rnd() >> 20) % 60u);
  }
  if (c != n || first) {
    n = c;
    setN(c);
  }
  for (int k = 0; k < NB; k++) densT[k] = densOf(k, n);
  if (settle > 0) {
    cap = PUSH * 4;
    relax(16);
    cap = PUSH;
    settle--;
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  acc += (int32_t)us;
  int steps = 0;
  while (acc >= TICK_US) {
    acc -= TICK_US;
    if (steps < 8) tick();
    steps++;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !SCENE || !fb) {
    PFCanvas::present();
    return;
  }
  memcpy(fb, SCENE, (size_t)W * H * 3);
  // the liquid, tinted by the room
  {
    const int t = temp;
    int mR = (120 * (256 - t) + 360 * t) >> 8, mG = (340 * (256 - t) + 230 * t) >> 8, mB = (400 * (256 - t) + 100 * t) >> 8;
    int aR = (0 * (256 - t) + 64 * t) >> 8, aG = (24 * (256 - t) + 24 * t) >> 8, aB = (44 * (256 - t) + 0 * t) >> 8;
    // thick syrup is golden whatever the room does
    const int h = (sy * 250) >> 10;
    mR += ((500 - mR) * h) >> 8;
    mG += ((290 - mG) * h) >> 8;
    mB += ((60 - mB) * h) >> 8;
    aR += ((140 - aR) * h) >> 8;
    aG += ((70 - aG) * h) >> 8;
    aB += ((0 - aB) * h) >> 8;
    for (int y = 11; y < 113; y++) {
      int p = (y * W + 20) * 3;
      for (int x = 20; x < 44; x++, p += 3) {
        const int r = ((SCENE[p] * mR) >> 8) + aR, g = ((SCENE[p + 1] * mG) >> 8) + aG, b = ((SCENE[p + 2] * mB) >> 8) + aB;
        fb[p] = (uint8_t)(r > 255 ? 255 : r);
        fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
        fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  // tags and bulbs
  for (int k = 0; k < NB; k++) {
    const int al = alpha[k];
    if (!al) continue;
    const int cx = px[k] >> 4, cy = py[k] >> 4, r8 = rad[k] >> 4;
    // the tag
    {
      const int lx = cx >> 8;
      const int yb = (cy + r8) >> 8;
      for (int y = yb - 1; y < yb + 3; y++) blend((y * W + lx) * 3, (al * 220) >> 8, 150, 162, 186);
      const int tcy = cy + r8 + (TAGC >> 4);
      const int tr = TAGR >> 4;
      const int inv = (8 << 16) / tr;
      for (int y = (tcy >> 8) - 3; y <= (tcy >> 8) + 3; y++)
        for (int x = (cx >> 8) - 3; x <= (cx >> 8) + 3; x++) {
          const int dx = x * 256 + 128 - cx, dy = y * 256 + 128 - tcy;
          const int d2 = dx * dx + dy * dy;
          const int sd = (((tr * tr - d2) >> 4) * inv) >> 16;
          int cov = sd + 128;
          cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
          if (!cov) continue;
          cov = (cov * al) >> 8;
          int s = 205 + ((-dx - dy) >> 3);
          if (sd < 60) s = (s * (190 + sd)) >> 8;
          s = clampi(s, 40, 255);
          const int hx = dx + 150, hy = dy + 150;
          int hh = 80000 - (hx * hx + hy * hy);
          hh = hh < 0 ? 0 : hh >> 8;
          hh = hh > 255 ? 255 : hh;
          const int rr = (s * 190) >> 8, gg = (s * 200) >> 8, bb = (s * 220) >> 8;
          blend((y * W + x) * 3, cov, rr + (((255 - rr) * hh) >> 8), gg + (((255 - gg) * hh) >> 8), bb + (((255 - bb) * hh) >> 8));
        }
    }
    // the bulb
    const int* col = JEWEL[(k * 5) % 6];
    const int inv = (8 << 16) / r8;
    const int kq = 1048576 / r8;
    const int xa = ((cx - r8) >> 8) - 1, xb = ((cx + r8) >> 8) + 1;
    const int ya = ((cy - r8) >> 8) - 1, yb2 = ((cy + r8) >> 8) + 1;
    for (int y = ya; y <= yb2; y++)
      for (int x = xa; x <= xb; x++) {
        const int dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
        const int d2 = dx * dx + dy * dy;
        const int sd = (((r8 * r8 - d2) >> 4) * inv) >> 16;
        int cov = sd + 128;
        cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
        if (!cov) continue;
        cov = (cov * al) >> 8;
        const int ui = clampi(16 + ((dx * kq) >> 16), 0, 32), vi = clampi(16 + ((dy * kq) >> 16), 0, 32);
        const int ix = vi * 33 + ui;
        const int B = SPH_B[ix], Hh = SPH_H[ix], Rm = SPH_R[ix];
        int rr = (col[0] * B) >> 8, gg = (col[1] * B) >> 8, bb = (col[2] * B) >> 8;
        // the inverted lamp, warm
        if (Rm) {
          rr += (((220 + (col[0] >> 2)) - rr) * Rm) >> 8;
          gg += (((190 + (col[1] >> 2)) - gg) * Rm) >> 8;
          bb += (((120 + (col[2] >> 2)) - bb) * Rm) >> 8;
          rr = rr > 255 ? 255 : rr;
          gg = gg > 255 ? 255 : gg;
          bb = bb > 255 ? 255 : bb;
        }
        rr += ((255 - rr) * Hh) >> 8;
        gg += ((255 - gg) * Hh) >> 8;
        bb += ((255 - bb) * Hh) >> 8;
        blend((y * W + x) * 3, cov, rr, gg, bb);
      }
  }
  // the reflections on the glass, over everything
  for (int i = 0; i < 4; i++) {
    const int x = GX[i];
    for (int y = 10; y < 115; y++) {
      const int a = GLOSS[i * H + y];
      if (!a) continue;
      const int p = (y * W + x) * 3;
      fb[p] = (uint8_t)(fb[p] + (((255 - fb[p]) * a) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] + (((255 - fb[p + 1]) * a) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] + (((255 - fb[p + 2]) * a) >> 8));
    }
  }
  for (int y = 0; y < FRAME_H; y++) {
    int p = y * FRAME_W * 3;
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
  PFCanvas::present();
}
}  // namespace GalileoThermometer
