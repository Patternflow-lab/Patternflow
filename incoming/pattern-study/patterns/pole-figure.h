// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pole Figure
// Author:  patternflow-lab
// Lineage: pole figure of crystallographic texture, equal-area projection of lattice plane normals (Schmidt net); a lattice-rotation toy model of rolling, drawing, simple shear and recrystallisation, and the drawing original, pattern round 351
// Twin:    incoming/pattern-study/patterns/pole-figure.js (the JavaScript is the source of truth)
//
// The device's copy of Pole Figure, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A model step (1/61 s) updates 64 of the 2048 grains, each about three
// thousand integer operations: the nearest ideal orientation by 12 or 6 sets of
// nine dot products and six sums of absolute values (drawing skips the search
// and lifts one pole), a Cayley turn of two axes, one Newton step to square
// them again, then seven poles folded, projected through a 1025 entry table
// and dabbed bilinearly onto two 33 by 33 node grids, which forget 1/64 of
// their density each step. A frame blurs each grid by up to three [1 2 1]
// passes (only as many as the Scatter knob needs), blends two levels per node,
// and draws the 6192 LEDs of the two discs from one vertical blend per node
// column, one horizontal blend per LED, a 4096 entry colour table and a table
// of the graticule. The 2000 LEDs outside the discs are not written: setFrame
// clears a frame that is not the panel's own shape. The first update runs 700
// steps (11.5 s of the picture), about 10 ms on a PC and a pause of about a
// second on the board, once, when the pattern loads. No libm call runs after
// setup(): the sine is a quarter table written out as numbers, the projection
// and the Euler sine are tables from an integer square root, and the ideal
// orientations are written out as numbers. setup() takes about 87 KB from
// PFMem, the statics come to about 16 KB, and the clocks are 32-bit integers
// that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PoleFigure {
const char* NAME = "Pole Figure";
const char* const KNOB_LABELS[4] = {"Deform", "Anneal", "Slip", "Scatter"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = 32;  // grid cells across a disc, N + 1 nodes
constexpr int OFF = 4;  // padding nodes round the grid for the blur
constexpr int NS = N + 1 + 2 * OFF;
constexpr int NN = NS * NS;
constexpr int NG = 2048;       // grains
constexpr int PER_TICK = 64;   // grains updated in one model step
constexpr int STEP_US = 16384;  // one model step, 1/61 s
constexpr int MAXSTEP = 4;  // steps one frame may catch up after a stall
constexpr int PRE_TICKS = 700;  // 11.5 s
constexpr int NROLL = 12;
constexpr int NSHEAR = 6;
constexpr int NCLK = 13;
constexpr int JITTER = 700;  // Q14 half range of the shake's Cayley vector, about 4 degrees
constexpr int CUBE_SCATTER = 400;
const int CY[2] = {33, 95};  // disc centres, LED rows; the columns centre on 32

// knobs, opening where the Lab opens them
float deform = 0.0f;
float anneal = 2.0f;
float slip = 0.15f;
float scatter = 0.06f;

// a quarter of the sine, Q14, written out
const int16_t QS[257] = {
    0, 101, 201, 302, 402, 503, 603, 704, 804, 904, 1005, 1105, 1205, 1306, 1406, 1506,
    1606, 1706, 1806, 1906, 2006, 2105, 2205, 2305, 2404, 2503, 2603, 2702, 2801, 2900, 2999, 3098,
    3196, 3295, 3393, 3492, 3590, 3688, 3786, 3883, 3981, 4078, 4176, 4273, 4370, 4467, 4563, 4660,
    4756, 4852, 4948, 5044, 5139, 5235, 5330, 5425, 5520, 5614, 5708, 5803, 5897, 5990, 6084, 6177,
    6270, 6363, 6455, 6547, 6639, 6731, 6823, 6914, 7005, 7096, 7186, 7276, 7366, 7456, 7545, 7635,
    7723, 7812, 7900, 7988, 8076, 8163, 8250, 8337, 8423, 8509, 8595, 8680, 8765, 8850, 8935, 9019,
    9102, 9186, 9269, 9352, 9434, 9516, 9598, 9679, 9760, 9841, 9921, 10001, 10080, 10159, 10238, 10316,
    10394, 10471, 10549, 10625, 10702, 10778, 10853, 10928, 11003, 11077, 11151, 11224, 11297, 11370, 11442, 11514,
    11585, 11656, 11727, 11797, 11866, 11935, 12004, 12072, 12140, 12207, 12274, 12340, 12406, 12472, 12537, 12601,
    12665, 12729, 12792, 12854, 12916, 12978, 13039, 13100, 13160, 13219, 13279, 13337, 13395, 13453, 13510, 13567,
    13623, 13678, 13733, 13788, 13842, 13896, 13949, 14001, 14053, 14104, 14155, 14206, 14256, 14305, 14354, 14402,
    14449, 14497, 14543, 14589, 14635, 14680, 14724, 14768, 14811, 14854, 14896, 14937, 14978, 15019, 15059, 15098,
    15137, 15175, 15213, 15250, 15286, 15322, 15357, 15392, 15426, 15460, 15493, 15525, 15557, 15588, 15619, 15649,
    15679, 15707, 15736, 15763, 15791, 15817, 15843, 15868, 15893, 15917, 15941, 15964, 15986, 16008, 16029, 16049,
    16069, 16088, 16107, 16125, 16143, 16160, 16176, 16192, 16207, 16221, 16235, 16248, 16261, 16273, 16284, 16295,
    16305, 16315, 16324, 16332, 16340, 16347, 16353, 16359, 16364, 16369, 16373, 16376, 16379, 16381, 16383, 16384,
    16384
};
int16_t SIN[1024];
int16_t INVS[1025];  // 1 / sqrt(1 + z) for z = i / 1024, Q14
int16_t SQ[2048];    // sqrt(1 - c * c) for c = (2 i - 2047) / 2048, Q14

// ideal orientations as rows (rolling direction, transverse direction, sheet normal) in crystal axes, Q14:
// copper {112}<111>, S {123}<634>, brass {110}<112>; shear components C {001}<110>, B {112}<110>, A {111}<112>
const int IDEAL_ROLL[3][9] = {
    {9459, 9459, -9459, -11585, 11585, 0, 6689, 6689, 13377},
    {12587, 6293, -8391, -9531, 12334, -5046, 4379, 8758, 13136},
    {-6689, 6689, 13377, 9459, -9459, 9459, 11585, 11585, 0}};
const int IDEAL_SHEAR[3][9] = {
    {11585, 11585, 0, -11585, 11585, 0, 0, 0, 16384},
    {11585, -11585, 0, 9459, 9459, -9459, 6689, 6689, 13377},
    {6689, 6689, -13377, -11585, 11585, 0, 9459, 9459, 9459}};
constexpr int TILT_COS = 14466;  // the shear figure stands tilted 28 degrees about the sheet normal
constexpr int TILT_SIN = 7692;
const int SYM_ROLL[4][3] = {{1, 1, 1}, {1, -1, -1}, {-1, 1, -1}, {-1, -1, 1}};
const int SYM_SHEAR[2][3] = {{1, 1, 1}, {-1, 1, -1}};
int ST[(NROLL + NSHEAR) * 9];   // every variant under the sheet symmetry
int ST2[(NROLL + NSHEAR) * 9];  // the same, turned by the wandering of the deformation
int QM[9];                      // that wandering as a matrix, Q14
// the six assignments of crystal axes to target columns
const int PERM[18] = {0, 1, 2, 1, 2, 0, 2, 0, 1, 0, 2, 1, 2, 1, 0, 1, 0, 2};
const int RATE[NCLK] = {52, 37, 71, 43, 29, 380, 240, 31, 23, 17, 59, 47, 67};
const int MULT[2] = {1609, 2146};  // density to 1/128 of the random density, for 4 poles a grain and for 3

uint8_t OVM[66 * W];  // the graticule of a disc by local row and column; disc 1 is disc 0 shifted 62 rows
uint8_t XL[H];        // the first column of a row inside the disc, the last being 63 minus it; 32 when none
uint8_t FL[H];        // the same for the colour
int GX[W];            // the node coordinate of each column and row, Q8
int GY[H];

uint8_t* COL = nullptr;     // 4096 colours, from PFMem
int16_t* gr = nullptr;      // 2048 grains, two axes each, from PFMem
uint8_t* gu = nullptr;      // each grain's draw for its deformation mode
int32_t* dn[2] = {nullptr, nullptr};  // density grids
uint16_t* gg[2] = {nullptr, nullptr};  // what the LEDs read
int32_t* bp = nullptr;      // blur scratch
int32_t* bq = nullptr;
int32_t* bt = nullptr;
uint16_t* QN[4] = {nullptr, nullptr, nullptr, nullptr};  // gain that undoes each blur level on a disc of ones, Q8

bool ready = false;
int acc = 0;
uint32_t seed = 1;
int cur = 0;
int wr = 256, wd = 0, f14c = 2457, prep = 262, pcube = 0, blurPos = 140;
uint32_t cw[NCLK] = {0x1d872b41u, 0x7a3c90e5u, 0x35c1f2a8u, 0x6b09d41cu, 0x2f8a64d3u, 0x91e0b37au, 0x4c5d7e19u, 0x58b3a01fu, 0xc2476d95u, 0x0e9b3f68u, 0x63d1a8e4u, 0xb7425c0du, 0x1a96e3f2u};
int bias[7];

// registers of the grain being updated: its two stored crystal axes and the third, as sample directions
int a1x = 0, a1y = 0, a1z = 0, a2x = 0, a2y = 0, a2z = 0, a3x = 0, a3y = 0, a3z = 0;
// the pull toward the ideal orientation
int pcx = 0, pcy = 0, pcz = 0;

static inline int COSI(int i) { return SIN[(i + 256) & 1023]; }
static inline int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

static int isqrtU(uint32_t n) {
  uint32_t res = 0, bit = 1u << 30;
  while (bit > n) bit >>= 2;
  while (bit) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int)res;
}

// blur by [1 2 1] / 4 at spacing sp along each axis, whatever is outside the padded grid counting as nothing;
// the ends of each line are done apart so that the middle has no test in it
static void blur(const int32_t* src, int32_t* dst, int32_t* tmp, int sp) {
  for (int r = 0; r < NS; r++) {
    const int32_t* s = src + r * NS;
    int32_t* t = tmp + r * NS;
    for (int c = 0; c < sp; c++) t[c] = (2 * s[c] + s[c + sp]) >> 2;
    for (int c = sp; c < NS - sp; c++) t[c] = (s[c - sp] + 2 * s[c] + s[c + sp]) >> 2;
    for (int c = NS - sp; c < NS; c++) t[c] = (s[c - sp] + 2 * s[c]) >> 2;
  }
  for (int r = 0; r < NS; r++) {
    const int32_t* t = tmp + r * NS;
    int32_t* d = dst + r * NS;
    if (r < sp) {
      for (int c = 0; c < NS; c++) d[c] = (2 * t[c] + t[c + sp * NS]) >> 2;
    } else if (r < NS - sp) {
      for (int c = 0; c < NS; c++) d[c] = (t[c - sp * NS] + 2 * t[c] + t[c + sp * NS]) >> 2;
    } else {
      for (int c = 0; c < NS; c++) d[c] = (t[c - sp * NS] + 2 * t[c]) >> 2;
    }
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8, j = i & 255;
    SIN[i] = q == 0 ? QS[j] : q == 1 ? QS[256 - j] : q == 2 ? -QS[j] : -QS[256 - j];
  }
  for (int i = 0; i <= 1024; i++) INVS[i] = (int16_t)isqrtU((uint32_t)(((1 << 30) / (1024 + i)) * 256));
  for (int i = 0; i < 2048; i++) {
    const int c = i * 16 - 16376;
    SQ[i] = (int16_t)isqrtU((uint32_t)(268435456 - c * c));
  }

  // every variant of the ideal orientations: rolling 3 x 4, then shear 3 x 2 turned by the tilt about the normal
  int m = 0;
  for (int k = 0; k < 3; k++)
    for (int s = 0; s < 4; s++) {
      for (int i = 0; i < 3; i++)
        for (int c = 0; c < 3; c++) ST[m * 9 + i * 3 + c] = IDEAL_ROLL[k][i * 3 + c] * SYM_ROLL[s][i];
      m++;
    }
  for (int k = 0; k < 3; k++)
    for (int s = 0; s < 2; s++) {
      int R[9];
      for (int i = 0; i < 3; i++)
        for (int c = 0; c < 3; c++) R[i * 3 + c] = IDEAL_SHEAR[k][i * 3 + c] * SYM_SHEAR[s][i];
      for (int c = 0; c < 3; c++) {
        ST[m * 9 + c] = (TILT_COS * R[c] - TILT_SIN * R[3 + c]) >> 14;
        ST[m * 9 + 3 + c] = (TILT_SIN * R[c] + TILT_COS * R[3 + c]) >> 14;
        ST[m * 9 + 6 + c] = R[6 + c];
      }
      m++;
    }

  // the colour of a density, 1/128 of the random density: a ramp from dark indigo through violet, magenta and orange to pale yellow
  if (!COL) COL = (uint8_t*)PFMem::alloc(4096 * 3);
  static const int PT[7] = {0, 500, 1230, 2050, 2790, 3440, 4095};
  static const int PC[7][3] = {{8, 4, 28}, {30, 10, 84}, {96, 18, 122}, {192, 34, 108}, {240, 92, 40}, {252, 170, 42}, {255, 246, 172}};
  for (int g = 0; g < 4096; g++) {
    int t = (g * 5939) / (g + 300);
    if (t > 4095) t = 4095;
    int s = 0;
    while (s < 5 && t > PT[s + 1]) s++;
    for (int c = 0; c < 3; c++) COL[g * 3 + c] = (uint8_t)(PC[s][c] + (((PC[s + 1][c] - PC[s][c]) * (t - PT[s])) / (PT[s + 1] - PT[s])));
  }

  // the graticule of one disc: the rim, two faint rings and the two axes, by local row and column
  {
    int ex[W];
    uint8_t axx[W];
    for (int x = 0; x < W; x++) {
      const int e = 2 * x - 63;
      ex[x] = e * e;
      const int a = e < 0 ? -e : e;
      axx[x] = a <= 1 ? 66 : a <= 3 ? 18 : 0;
    }
    for (int ly = 0; ly < 66; ly++) {
      const int e = 2 * ly - 65;
      const int a = e < 0 ? -e : e;
      const int axy = a <= 1 ? 66 : a <= 3 ? 18 : 0;
      for (int x = 0; x < W; x++) {
        const int d2 = ex[x] + e * e;
        OVM[ly * W + x] = 0;
        if (d2 > 3969) continue;
        const int d32 = isqrtU((uint32_t)(d2 * 256));
        int ov = 0;
        for (int ring = 0; ring < 3; ring++) {
          const int c = ring == 0 ? 928 : ring == 1 ? 340 : 656;
          const int amp = ring == 0 ? 255 : 70;
          int d = d32 - c;
          if (d < 0) d = -d;
          const int v = d >= 32 ? 0 : ((32 - d) * amp) >> 5;
          if (v > ov) ov = v;
        }
        if (d2 <= 3249) {
          const int ax = axx[x] > axy ? axx[x] : axy;
          if (ax > ov) ov = ax;
        }
        OVM[ly * W + x] = (uint8_t)ov;
      }
    }
    for (int y = 0; y < H; y++) {
      const int cy = y < 64 ? CY[0] : CY[1];
      const int e = 2 * y + 1 - 2 * cy;
      int xl = 32, fl = 32;
      for (int x = 31; x >= 0; x--) {
        const int d2 = ex[x] + e * e;
        if (d2 <= 3969) xl = x;
        if (d2 <= 3481) fl = x;
      }
      XL[y] = (uint8_t)xl;
      FL[y] = (uint8_t)fl;
      const int n = 2 * (y - cy) + 59;
      const int g = n < 0 ? 0 : (n * N * 256) / 116;
      GY[y] = g > N * 256 ? N * 256 : g;
    }
    for (int x = 0; x < W; x++) {
      const int n = 2 * x - 5;
      const int g = n < 0 ? 0 : (n * N * 256) / 116;
      GX[x] = g > N * 256 ? N * 256 : g;
    }
  }

  if (!gr) {
    gr = (int16_t*)PFMem::alloc(NG * 6 * sizeof(int16_t));
    gu = (uint8_t*)PFMem::alloc(NG);
    for (int d = 0; d < 2; d++) {
      dn[d] = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
      gg[d] = (uint16_t*)PFMem::alloc(NN * sizeof(uint16_t));
    }
    bp = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    bq = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    bt = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    for (int l = 1; l <= 3; l++) QN[l] = (uint16_t*)PFMem::alloc(NN * sizeof(uint16_t));
  }
  for (int d = 0; d < 2; d++)
    for (int n = 0; n < NN; n++) {
      dn[d][n] = 0;
      gg[d][n] = 0;
    }

  // what each blur level does to a disc of ones, as a gain to put back: 256 is none
  for (int n = 0; n < NN; n++) {
    bp[n] = 0;
    bq[n] = 0;
  }
  for (int j = 0; j <= N; j++)
    for (int i = 0; i <= N; i++)
      if ((i - N / 2) * (i - N / 2) + (j - N / 2) * (j - N / 2) <= (N / 2) * (N / 2)) bp[(j + OFF) * NS + i + OFF] = 4096;
  {
    int32_t* src = bp;
    int32_t* dst = bq;
    static const int SP[4] = {0, 1, 2, 4};
    for (int l = 1; l <= 3; l++) {
      blur(src, dst, bt, SP[l]);
      for (int n = 0; n < NN; n++) {
        const int v = dst[n];
        const int q = v > 0 ? 1048576 / v : 1024;
        QN[l][n] = (uint16_t)(q < 1024 ? q : 1024);
      }
      int32_t* s = src;
      src = dst;
      dst = s;
    }
  }
  ready = false;
  acc = 0;
  cur = 0;
  seed = esp_random() | 1u;
}

static inline uint32_t rng() {
  uint32_t x = seed;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  seed = x;
  return x;
}

// turn the grain by the rotation whose Cayley vector is c (Q14, tan of half the angle times the axis)
static void rot(int cx, int cy, int cz) {
  const int n2 = (cx * cx + cy * cy + cz * cz) >> 14;
  const int s = 536870912 / (16384 + n2);
  int wx = (cy * a1z - cz * a1y) >> 14, wy = (cz * a1x - cx * a1z) >> 14, wz = (cx * a1y - cy * a1x) >> 14;
  int ux = (cy * wz - cz * wy) >> 14, uy = (cz * wx - cx * wz) >> 14, uz = (cx * wy - cy * wx) >> 14;
  a1x += (s * (wx + ux)) >> 14;
  a1y += (s * (wy + uy)) >> 14;
  a1z += (s * (wz + uz)) >> 14;
  wx = (cy * a2z - cz * a2y) >> 14;
  wy = (cz * a2x - cx * a2z) >> 14;
  wz = (cx * a2y - cy * a2x) >> 14;
  ux = (cy * wz - cz * wy) >> 14;
  uy = (cz * wx - cx * wz) >> 14;
  uz = (cx * wy - cy * wx) >> 14;
  a2x += (s * (wx + ux)) >> 14;
  a2y += (s * (wy + uy)) >> 14;
  a2z += (s * (wz + uz)) >> 14;
}

// bring the two axes back to unit length and square, one Newton step
static void ortho() {
  int n = (a1x * a1x + a1y * a1y + a1z * a1z) >> 14;
  int k = (49152 - n) >> 1;
  a1x = (a1x * k) >> 14;
  a1y = (a1y * k) >> 14;
  a1z = (a1z * k) >> 14;
  const int d = (a1x * a2x + a1y * a2y + a1z * a2z) >> 14;
  a2x -= (d * a1x) >> 14;
  a2y -= (d * a1y) >> 14;
  a2z -= (d * a1z) >> 14;
  n = (a2x * a2x + a2y * a2y + a2z * a2z) >> 14;
  k = (49152 - n) >> 1;
  a2x = (a2x * k) >> 14;
  a2y = (a2y * k) >> 14;
  a2z = (a2z * k) >> 14;
  a3x = (a1y * a2z - a1z * a2y) >> 14;
  a3y = (a1z * a2x - a1x * a2z) >> 14;
  a3z = (a1x * a2y - a1y * a2x) >> 14;
}

// a uniformly random orientation from one 32-bit draw: Euler angles with the cosine of the middle one uniform
static void randomOrientation(uint32_t k) {
  const int i1 = (int)(k & 1023u), i2 = (int)((k >> 10) & 1023u), ci = (int)((k >> 20) & 2047u);
  const int c1 = COSI(i1), s1 = SIN[i1], c2 = COSI(i2), s2 = SIN[i2];
  const int cp = ci * 16 - 16376, sp = SQ[ci];
  const int cs2 = (cp * s2) >> 14, cc2 = (cp * c2) >> 14;
  a1x = (c1 * c2 - s1 * cs2) >> 14;
  a1y = (s1 * c2 + c1 * cs2) >> 14;
  a1z = (sp * s2) >> 14;
  a2x = (-c1 * s2 - s1 * cc2) >> 14;
  a2y = (-s1 * s2 + c1 * cc2) >> 14;
  a2z = (sp * c2) >> 14;
}

// one candidate of the search that has beaten the best by its plain sum: the signs of the three products chosen to add up,
// the smallest one flipped when the parity of the assignment asks
static inline void cand(int t0, int t1, int t2, int sum, int odd, int bs, int m, int p, int& best, int& bm, int& bpm, int& bf, int& btr) {
  const int neg = (t0 < 0 ? 1 : 0) ^ (t1 < 0 ? 1 : 0) ^ (t2 < 0 ? 1 : 0);
  int sc = sum;
  int flip = -1;
  if (neg != odd) {
    const int b0 = t0 < 0 ? -t0 : t0, b1 = t1 < 0 ? -t1 : t1, b2 = t2 < 0 ? -t2 : t2;
    int mn = b0, fi = 0;
    if (b1 < mn) { mn = b1; fi = 1; }
    if (b2 < mn) { mn = b2; fi = 2; }
    sc -= 2 * mn;
    flip = fi;
  }
  if (sc + bs > best) {
    best = sc + bs;
    bm = m;
    bpm = p;
    bf = flip;
    btr = sc;
  }
}

// the nearest ideal orientation of a mode in the table, by trace of the misorientation matrix with the strength of each ideal added;
// leaves the pull toward it in pcx, pcy, pcz, a share f14 of the way (Q14)
static void pullTable(int first, int count, int group, int f14) {
  const int per = count / 3;
  int best = -2147483647, bm = 0, bpm = 0, bf = -1, btr = 0;
  int m = first;
  for (int gi = 0; gi < 3; gi++) {
    const int bs = bias[group + gi];
    for (int k = 0; k < per; k++, m++) {
      const int* S = ST2 + m * 9;
      const int s00 = S[0], s01 = S[1], s02 = S[2], s10 = S[3], s11 = S[4], s12 = S[5], s20 = S[6], s21 = S[7], s22 = S[8];
      const int m00 = a1x * s00 + a1y * s10 + a1z * s20;
      const int m01 = a1x * s01 + a1y * s11 + a1z * s21;
      const int m02 = a1x * s02 + a1y * s12 + a1z * s22;
      const int m10 = a2x * s00 + a2y * s10 + a2z * s20;
      const int m11 = a2x * s01 + a2y * s11 + a2z * s21;
      const int m12 = a2x * s02 + a2y * s12 + a2z * s22;
      const int m20 = a3x * s00 + a3y * s10 + a3z * s20;
      const int m21 = a3x * s01 + a3y * s11 + a3z * s21;
      const int m22 = a3x * s02 + a3y * s12 + a3z * s22;
      const int x00 = m00 < 0 ? -m00 : m00, x01 = m01 < 0 ? -m01 : m01, x02 = m02 < 0 ? -m02 : m02;
      const int x10 = m10 < 0 ? -m10 : m10, x11 = m11 < 0 ? -m11 : m11, x12 = m12 < 0 ? -m12 : m12;
      const int x20 = m20 < 0 ? -m20 : m20, x21 = m21 < 0 ? -m21 : m21, x22 = m22 < 0 ? -m22 : m22;
      int u;
      u = x00 + x11 + x22;
      if (u + bs > best) cand(m00, m11, m22, u, 0, bs, m, 0, best, bm, bpm, bf, btr);
      u = x01 + x12 + x20;
      if (u + bs > best) cand(m01, m12, m20, u, 0, bs, m, 1, best, bm, bpm, bf, btr);
      u = x02 + x10 + x21;
      if (u + bs > best) cand(m02, m10, m21, u, 0, bs, m, 2, best, bm, bpm, bf, btr);
      u = x00 + x12 + x21;
      if (u + bs > best) cand(m00, m12, m21, u, 1, bs, m, 3, best, bm, bpm, bf, btr);
      u = x02 + x11 + x20;
      if (u + bs > best) cand(m02, m11, m20, u, 1, bs, m, 4, best, bm, bpm, bf, btr);
      u = x01 + x10 + x22;
      if (u + bs > best) cand(m01, m10, m22, u, 1, bs, m, 5, best, bm, bpm, bf, btr);
    }
  }
  // the target's axis a is s_a times column PERM[a] of the variant, s_a the sign of the grain's axis against it, the smallest flipped when the parity asks
  const int so = bm * 9;
  int d21 = 0, d12 = 0, d02 = 0, d20 = 0, d10 = 0, d01 = 0;
  for (int a = 0; a < 3; a++) {
    const int c = PERM[bpm * 3 + a];
    int vx = ST2[so + c], vy = ST2[so + 3 + c], vz = ST2[so + 6 + c];
    const int gx = a == 0 ? a1x : a == 1 ? a2x : a3x, gy = a == 0 ? a1y : a == 1 ? a2y : a3y, gz = a == 0 ? a1z : a == 1 ? a2z : a3z;
    const int dot = vx * gx + vy * gy + vz * gz;
    if ((dot < 0 ? 1 : 0) != (a == bf ? 1 : 0)) {
      vx = -vx;
      vy = -vy;
      vz = -vz;
    }
    d21 += vz * gy;
    d12 += vy * gz;
    d02 += vx * gz;
    d20 += vz * gx;
    d10 += vy * gx;
    d01 += vx * gy;
  }
  // the rotation taking the grain to the target, its Cayley vector scaled by the share
  const int den = 16384 + (btr >> 14);
  pcx = (((d21 - d12) >> 14) * f14) / den;
  pcy = (((d02 - d20) >> 14) * f14) / den;
  pcz = (((d10 - d01) >> 14) * f14) / den;
}

// drawing: the grain's <100> or <111> pole nearest the wire axis, at the disc's centre, is lifted onto it
static void pullFibre(int f14) {
  const int z1 = a1z, z2 = a2z, z3 = a3z;
  int i100 = 0, m100 = z1 < 0 ? -z1 : z1;
  const int e2 = z2 < 0 ? -z2 : z2, e3 = z3 < 0 ? -z3 : z3;
  if (e2 > m100) { i100 = 1; m100 = e2; }
  if (e3 > m100) { i100 = 2; m100 = e3; }
  const int s0 = z1 + z2 + z3, s1 = z1 + z2 - z3, s2 = z1 - z2 + z3, s3 = -z1 + z2 + z3;
  int k111 = 0, m111 = s0 < 0 ? -s0 : s0;
  const int u1 = s1 < 0 ? -s1 : s1, u2 = s2 < 0 ? -s2 : s2, u3 = s3 < 0 ? -s3 : s3;
  if (u1 > m111) { k111 = 1; m111 = u1; }
  if (u2 > m111) { k111 = 2; m111 = u2; }
  if (u3 > m111) { k111 = 3; m111 = u3; }
  int px, py, pz;
  if (m100 + bias[6] > ((m111 * 9459) >> 14)) {
    const int sg = (i100 == 0 ? z1 : i100 == 1 ? z2 : z3) < 0 ? -1 : 1;
    px = sg * (i100 == 0 ? a1x : i100 == 1 ? a2x : a3x);
    py = sg * (i100 == 0 ? a1y : i100 == 1 ? a2y : a3y);
    pz = sg * (i100 == 0 ? a1z : i100 == 1 ? a2z : a3z);
  } else {
    const int sk = k111 == 0 ? s0 : k111 == 1 ? s1 : k111 == 2 ? s2 : s3;
    const int sg = sk < 0 ? -1 : 1;
    const int x2 = k111 == 2 ? -1 : 1, x1 = k111 == 3 ? -1 : 1, x3 = k111 == 1 ? -1 : 1;
    px = (sg * 9459 * (x1 * a1x + x2 * a2x + x3 * a3x)) >> 14;
    py = (sg * 9459 * (x1 * a1y + x2 * a2y + x3 * a3y)) >> 14;
    pz = (sg * 9459 * (x1 * a1z + x2 * a2z + x3 * a3z)) >> 14;
  }
  // the minimal rotation taking the pole p to the wire axis t has the Cayley vector (p x t) / (1 + p . t)
  const int tx = QM[2], ty = QM[5], tz = QM[8];
  const int den = 16384 + ((px * tx + py * ty + pz * tz) >> 14);
  pcx = ((((((py * tz - pz * ty) >> 14) * 16384) / den)) * f14) >> 14;
  pcy = ((((((pz * tx - px * tz) >> 14) * 16384) / den)) * f14) >> 14;
  pcz = ((((((px * ty - py * tx) >> 14) * 16384) / den)) * f14) >> 14;
}

// a pole (unit, Q14) onto a disc's grid: folded to the upper hemisphere, equal-area, bilinear dab of 4096
static inline void dep(int32_t* D, int px, int py, int pz) {
  if (pz < 0) {
    px = -px;
    py = -py;
    pz = -pz;
  }
  const int k = INVS[pz >> 4];
  const int u = (py * k) >> 14;  // transverse direction, to the right
  const int v = (px * k) >> 14;  // rolling direction, up
  const int gx = ((u + 16384) * N) >> 7;
  const int gy = ((16384 - v) * N) >> 7;
  const int fx = gx & 255, fy = gy & 255;
  const int b = ((gy >> 8) + OFF) * NS + (gx >> 8) + OFF;
  D[b] += ((256 - fx) * (256 - fy)) >> 4;
  D[b + 1] += (fx * (256 - fy)) >> 4;
  D[b + NS] += ((256 - fx) * fy) >> 4;
  D[b + NS + 1] += (fx * fy) >> 4;
}

static void deposit() {
  int32_t* D1 = dn[0];
  int32_t* D2 = dn[1];
  const int q = 9459;
  dep(D1, ((a1x + a2x + a3x) * q) >> 14, ((a1y + a2y + a3y) * q) >> 14, ((a1z + a2z + a3z) * q) >> 14);
  dep(D1, ((a1x + a2x - a3x) * q) >> 14, ((a1y + a2y - a3y) * q) >> 14, ((a1z + a2z - a3z) * q) >> 14);
  dep(D1, ((a1x - a2x + a3x) * q) >> 14, ((a1y - a2y + a3y) * q) >> 14, ((a1z - a2z + a3z) * q) >> 14);
  dep(D1, ((a2x + a3x - a1x) * q) >> 14, ((a2y + a3y - a1y) * q) >> 14, ((a2z + a3z - a1z) * q) >> 14);
  dep(D2, a1x, a1y, a1z);
  dep(D2, a2x, a2y, a2z);
  dep(D2, a3x, a3y, a3z);
}

static void grain(int g, int f14, int pr) {
  const int o = g * 6;
  a1x = gr[o];
  a1y = gr[o + 1];
  a1z = gr[o + 2];
  a2x = gr[o + 3];
  a2y = gr[o + 4];
  a2z = gr[o + 5];
  const uint32_t r = rng();
  const uint32_t j = rng();
  if ((int)(r & 0xffffu) < pr) {
    const uint32_t k = rng();
    if ((int)((r >> 16) & 255u) < pcube) {
      a1x = 16384;
      a1y = 0;
      a1z = 0;
      a2x = 0;
      a2y = 16384;
      a2z = 0;
      // the recrystallised cube sways a little too, about the sheet normal and the two sheet axes
      rot(((SIN[cw[10] >> 22] * 1200) >> 14) + ((((int)(k & 255u) - 128) * CUBE_SCATTER) >> 7),
          ((SIN[cw[11] >> 22] * 900) >> 14) + ((((int)((k >> 8) & 255u) - 128) * CUBE_SCATTER) >> 7),
          ((SIN[cw[12] >> 22] * 900) >> 14) + ((((int)((k >> 16) & 255u) - 128) * CUBE_SCATTER) >> 7));
    } else {
      randomOrientation(k);
    }
  }
  a3x = (a1y * a2z - a1z * a2y) >> 14;
  a3y = (a1z * a2x - a1x * a2z) >> 14;
  a3z = (a1x * a2y - a1y * a2x) >> 14;
  const int u = gu[g];
  if (u < wr) pullTable(0, NROLL, 0, f14);
  else if (u < wr + wd) pullFibre(f14);
  else pullTable(NROLL, NSHEAR, 3, f14);
  rot(pcx + ((((int)(j & 255u) - 128) * JITTER) >> 7), pcy + ((((int)((j >> 8) & 255u) - 128) * JITTER) >> 7), pcz + ((((int)((j >> 16) & 255u) - 128) * JITTER) >> 7));
  ortho();
  gr[o] = (int16_t)a1x;
  gr[o + 1] = (int16_t)a1y;
  gr[o + 2] = (int16_t)a1z;
  gr[o + 3] = (int16_t)a2x;
  gr[o + 4] = (int16_t)a2y;
  gr[o + 5] = (int16_t)a2z;
  deposit();
}

// QM = Rz(a) Ry(b) Rx(c) for angles in 1024ths of a turn
static void turn(int a, int b, int c) {
  const int ca = COSI(a), sa = SIN[a & 1023], cb = COSI(b), sb = SIN[b & 1023], cc = COSI(c), sc = SIN[c & 1023];
  // Ry(b) Rx(c)
  const int t0 = cb, t1 = (sb * sc) >> 14, t2 = (sb * cc) >> 14;
  const int t4 = cc, t5 = -sc;
  const int t6 = -sb, t7 = (cb * sc) >> 14, t8 = (cb * cc) >> 14;
  QM[0] = (ca * t0) >> 14;
  QM[1] = (ca * t1 - sa * t4) >> 14;
  QM[2] = (ca * t2 - sa * t5) >> 14;
  QM[3] = (sa * t0) >> 14;
  QM[4] = (sa * t1 + ca * t4) >> 14;
  QM[5] = (sa * t2 + ca * t5) >> 14;
  QM[6] = t6;
  QM[7] = t7;
  QM[8] = t8;
}

static void tick() {
  for (int i = 0; i < NCLK; i++) cw[i] += (uint32_t)STEP_US * (uint32_t)RATE[i];
  // the strength of each ideal orientation wanders, 0.3 of a trace
  bias[0] = SIN[cw[0] >> 22] * 4915;
  bias[1] = SIN[cw[1] >> 22] * 4915;
  bias[2] = SIN[cw[2] >> 22] * 4915;
  bias[3] = SIN[cw[3] >> 22] * 4915;
  bias[4] = SIN[cw[4] >> 22] * 4915;
  bias[5] = SIN[((cw[1] >> 22) + 341) & 1023] * 4915;
  bias[6] = (SIN[cw[4] >> 22] * 1638) >> 14;
  // the whole deformation sways: about the sheet normal by up to 9 degrees, about the transverse and rolling directions by up to 6
  turn((SIN[cw[7] >> 22] * 26) >> 14, (SIN[cw[8] >> 22] * 17) >> 14, (SIN[cw[9] >> 22] * 17) >> 14);
  for (int m = 0; m < NROLL + NSHEAR; m++) {
    const int o = m * 9;
    for (int c = 0; c < 3; c++) {
      const int x = ST[o + c], y = ST[o + 3 + c], z = ST[o + 6 + c];
      ST2[o + c] = (QM[0] * x + QM[1] * y + QM[2] * z) >> 14;
      ST2[o + 3 + c] = (QM[3] * x + QM[4] * y + QM[5] * z) >> 14;
      ST2[o + 6 + c] = (QM[6] * x + QM[7] * y + QM[8] * z) >> 14;
    }
  }
  // rolling passes: the share turned and the replacement rate swell and ebb
  const int pul = ((16384 + SIN[cw[5] >> 22]) + (16384 + SIN[cw[6] >> 22])) >> 8;
  const int f14 = (f14c * (96 + ((160 * pul) >> 8))) >> 8;
  const int pr = (prep * (160 + ((192 * (256 - pul)) >> 8))) >> 8;
  for (int n = 0; n < PER_TICK; n++) {
    grain(cur, f14, pr > 65535 ? 65535 : pr);
    if (++cur == NG) cur = 0;
  }
  for (int s = 0; s < 2; s++) {
    int32_t* D = dn[s];
    for (int n = 0; n < NN; n++) D[n] -= D[n] >> 6;
  }
}

static void retune() {
  const int k1 = clampi(PFMath::ifloor(deform * 10000.0f + 0.5f), 0, 20000);
  const int k2 = clampi(PFMath::ifloor(anneal * 10000.0f + 0.5f), 0, 80000);
  const int k3 = clampi(PFMath::ifloor(slip * 10000.0f + 0.5f), 1500, 9000);
  const int k4 = clampi(PFMath::ifloor(scatter * 10000.0f + 0.5f), 0, 10000);
  const int t = (k1 * 256) / 10000;
  wr = t <= 256 ? 256 - t : 0;
  wd = t <= 256 ? t : 512 - t;
  const int r = ((k2 < 40000 ? k2 : 40000) * 256) / 40000;
  prep = 262 + (((26214 - 262) * ((((r * r) >> 8) * r) >> 8)) >> 8);
  int s = ((k2 - 44000) * 256) / 28000;
  s = s < 0 ? 0 : s > 256 ? 256 : s;
  pcube = (s * s * (768 - 2 * s)) >> 16;
  f14c = (k3 * 16384) / 10000;
  blurPos = 100 + ((k4 * 668) / 10000);
}

// blur the density to the Scatter knob and turn it into the multiples of the random density the LEDs read
static void compose() {
  const int lv = blurPos >> 8, fr = blurPos & 255;
  static const int SP[4] = {0, 1, 2, 4};
  for (int d = 0; d < 2; d++) {
    const int32_t* D = dn[d];
    const int32_t* lo = D;
    const int32_t* hi = D;
    int32_t* a = bp;
    int32_t* b = bq;
    for (int l = 1; l <= lv + 1 && l <= 3; l++) {
      blur(hi, a, bt, SP[l]);
      lo = hi;
      hi = a;
      int32_t* x = a;
      a = b;
      b = x;
    }
    if (lv == 3) lo = hi;
    uint16_t* G = gg[d];
    const int mult = MULT[d];
    const uint16_t* qlo = lv >= 1 ? QN[lv] : nullptr;
    const uint16_t* qhi = QN[lv + 1 <= 3 ? lv + 1 : 3];
    for (int j = 0; j <= N + 1; j++) {
      const int row = (j + OFF) * NS + OFF;
      for (int i = 0; i <= N + 1; i++) {
        const int n = row + i;
        const int flo = qlo ? ((lo[n] >> 4) * qlo[n]) >> 8 : D[n] >> 4;
        const int fhi = ((hi[n] >> 4) * qhi[n]) >> 8;
        int w = ((256 - fr) * flo + fr * fhi) >> 8;
        if (w > 900000) w = 900000;
        const int v = (w * mult) >> 16;
        G[n] = (uint16_t)(v > 4095 ? 4095 : v);
      }
    }
  }
}

static void prerun() {
  for (int g = 0; g < NG; g++) {
    randomOrientation(rng());
    const int o = g * 6;
    gr[o] = (int16_t)a1x;
    gr[o + 1] = (int16_t)a1y;
    gr[o + 2] = (int16_t)a1z;
    gr[o + 3] = (int16_t)a2x;
    gr[o + 4] = (int16_t)a2y;
    gr[o + 5] = (int16_t)a2z;
    gu[g] = (uint8_t)(rng() & 255u);
  }
  retune();
  for (int i = 0; i < PRE_TICKS; i++) tick();
  ready = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &deform, 0.0f, 2.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &anneal, 0.0f, 8.0f, 8.0f / 48.0f);
  PFParams::apply(input, 2, &slip, 0.15f, 0.9f, 0.75f / 48.0f);
  PFParams::apply(input, 3, &scatter, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready) prerun();
  retune();
  acc += (int)(dt * 1000000.0f + 0.5f);
  int n = 0;
  while (acc >= STEP_US && n < MAXSTEP) {
    acc -= STEP_US;
    tick();
    n++;
  }
  if (acc >= STEP_US) acc = 0;
  compose();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  // setFrame clears a frame that is not the panel's own shape, so the LEDs outside the disc are left alone
  int V[N + 2];
  for (int y = 0; y < H; y++) {
    const int xl = XL[y], fl = FL[y];
    if (xl > 31) continue;
    const int disc = y < 64 ? 0 : 1;
    const uint16_t* G = gg[disc];
    const uint8_t* om = OVM + (disc ? y - 62 : y) * W;
    const int gy = GY[y];
    const int fy = gy & 255;
    const int row = ((gy >> 8) + OFF) * NS + OFF;
    const int xr = 63 - xl, fr = 63 - fl;
    // the rim and the rings outside the colour, left and right
    for (int x = xl; x < fl && x <= xr; x++) {
      const int ov = om[x];
      if (ov) PFCanvas::setPixel(x, y, (90 * ov) >> 8, (78 * ov) >> 8, (160 * ov) >> 8);
    }
    for (int x = fr + 1 > xl ? fr + 1 : xl; x <= xr; x++) {
      const int ov = om[x];
      if (ov) PFCanvas::setPixel(x, y, (90 * ov) >> 8, (78 * ov) >> 8, (160 * ov) >> 8);
    }
    if (fl > 31) continue;
    // down the node columns this row's colour reads, the share fy of the way to the next row
    const int j1 = (GX[fr] >> 8) + 1;
    for (int j = GX[fl] >> 8; j <= j1; j++) {
      const int t = G[row + j];
      V[j] = t + (((G[row + NS + j] - t) * fy) >> 8);
    }
    for (int x = fl; x <= fr; x++) {
      const int gx = GX[x];
      const int fx = gx & 255;
      const int n = gx >> 8;
      const int t = V[n];
      const int c = (t + (((V[n + 1] - t) * fx) >> 8)) * 3;
      int r = COL[c], g = COL[c + 1], b = COL[c + 2];
      const int ov = om[x];
      if (ov) {
        r += (90 * ov) >> 8;
        g += (78 * ov) >> 8;
        b += (160 * ov) >> 8;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
      }
      PFCanvas::setPixel(x, y, r, g, b);
    }
  }
  PFCanvas::present();
}
}  // namespace PoleFigure
