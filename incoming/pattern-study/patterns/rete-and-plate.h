// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rete and Plate
// Author:  patternflow-lab
// Lineage: the planispheric astrolabe with plate and rete (Hellenistic origin, brought to its classical form by Islamic makers, years from memory); the stereographic projection from the south celestial pole, which keeps every circle of the sphere a circle (Hipparchus, from memory); the glass panes and the drawing original, pattern round 340
// Twin:    incoming/pattern-study/patterns/rete-and-plate.js (the JavaScript is the source of truth)
//
// The device's copy of Rete and Plate, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No call into libm runs anywhere, setup() included: the sine is a
// table of 4096 Q14 steps from an odd polynomial, the square root of a row's
// span is a table of 256 steps (RSQ, built in setup() with integers) and a
// line between them, and every circle, disc and bar is drawn in 1/8 LED fixed
// point. A circle takes that root once a row and, per LED, one table read of
// its alpha by the distance from the ring, with no root and no divide. The
// layers are one 32-bit word a LED, which setup() takes from PFMem once:
// plate line, shadow, rete alpha and rete class. The composing pass takes two
// LEDs a step, x and 63 - x, which share a band (found by walking in from the
// edge past each altitude circle's chord) and a sector (five compares against
// the bearing circles), reads a pane colour for each as two words, red with
// blue and green alone, and brasses it from a table of the brass times each
// alpha, with no branch. It opens the rest of the layer word only where the
// rete or its shadow is. The statics come to about 18 KB and the layer to
// 32 KB. The clocks are 32-bit integers that wrap by themselves, 120 panes
// with three each.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ReteAndPlate {
const char* NAME = "Rete and Plate";
const char* const KNOB_LABELS[4] = {"Latitude", "Pointers", "Obliquity", "Altitudes"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = FRAME_W * FRAME_H;
constexpr int PX = 256;   // the pole, Q3 LED (32.0)
constexpr int PY = 640;   // 80.0
constexpr int SCQ = 352;  // LED a plate unit (44), times 8
constexpr int NS = 16;    // star pointers
constexpr int PAMP = 200; // how far a pane's level swings
constexpr int NB = 9, NSEC = 12, NCELL = NB * NSEC + NSEC;

// knobs, opening where the Lab opens them
float lat = 26.0f;
float stars = 4.0f;
float eps = 23.0f;
float alt = 12.0f;

int16_t SIN[4097];  // Q14, 4096 steps a turn
uint8_t EDG[17];    // the soft edge of a line, 255 at 1 LED inside, 0 at 1 LED outside
uint8_t AT[17];     // EDG times the amplitude of the shape being drawn, over 256
int atAmp = -1;
uint8_t RAMP[3 * 256 * 3];
uint8_t PR1[NCELL], PR2[NCELL], PR3[NCELL], PTA[NCELL], PTB[NCELL];
uint32_t pa[NCELL], pb[NCELL], pc[NCELL];
uint32_t PRB[NCELL + 1], PG[NCELL + 1];  // a pane colour, red and blue in one word and green alone; the last is the limb
uint32_t TRB[256], TG[256];                 // the brass times an alpha, the same two ways
int32_t SX[NS], SY[NS], BOW[NS], BUL[NS], HUBF[NS];
int32_t ACY[16], ACR[16], QB[16];
int32_t HX2[32];
int32_t TH[5][32];   // for each LED of the left half, where the row constant must fall for each sector line

uint32_t* OV = nullptr;  // the layers, a word a LED
uint8_t* OVB = nullptr;  // the same, by the byte

uint32_t pL1 = 0x2f6b1c4du, pL2 = 0x91c3e07bu, pE = 0x5a1d93f2u;
uint32_t rt = 0x13579bdfu, m1 = 0x6a09e667u, m2 = 0x3c6ef372u;
uint32_t sn = 0x510e527fu, m3 = 0x1f83d9abu;
int phiQ = 0, epsQ = 0, altQ = 0, nfQ = 0;

constexpr uint8_t LIMB[3] = {40, 28, 13};
// rete classes: 0 arm, 1 ring, 2 pointer, 3 sun, 4 hub
constexpr uint32_t RCOLP[5] = {(214u << 16) | (122u << 8) | 48u, (244u << 16) | (182u << 8) | 70u, (255u << 16) | (232u << 8) | 168u, (255u << 16) | (246u << 8) | 214u, (246u << 16) | (184u << 8) | 72u};

inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }

// sine of an angle in 65536ths of a turn, Q14, interpolated
inline int sinq(int a) {
  a &= 65535;
  const int i = a >> 4, f = a & 15;
  const int s0 = SIN[i];
  return s0 + (((SIN[i + 1] - s0) * f) >> 4);
}
inline int cosq(int a) { return sinq(a + 16384); }
inline int q3(int v12) { return (v12 * SCQ) >> 12; }

// integer square root: a power-of-two guess above it and three Newton steps
inline int isq(int n) {
  if (n < 2) return n;
  int x = 1 << ((33 - __builtin_clz((uint32_t)n)) >> 1);
  x = (x + n / x) >> 1;
  x = (x + n / x) >> 1;
  x = (x + n / x) >> 1;
  return x;
}

// the edge table for one amplitude: AT[u] is the alpha at e = u - 8, and everything inside is AT[0]
inline void setAmp(int amp) {
  if (amp == atAmp) return;
  atAmp = amp;
  for (int u = 0; u <= 16; u++) AT[u] = (uint8_t)((EDG[u] * amp) >> 8);
}

// square root for the spans of a row: a table of 256 steps over the top byte of the number and a
// straight line between two steps. It is the floor of the true root or one less, for every number
// to 6e8. The callers add a unit of margin, so a span never loses the LED at its edge.
uint32_t RSQ[258];
inline int rsq(int n) {
  if (n < 2) return n;
  const int s = __builtin_clz((uint32_t)n) & ~1;
  const uint32_t m = (uint32_t)n << s;
  const uint32_t i = m >> 24, f = (m >> 16) & 255u;
  const uint32_t r = RSQ[i] + (((RSQ[i + 1] - RSQ[i]) * f) >> 8);
  return (int)(r >> (s >> 1));
}

// One LED of a drawn shape. The layer is one 32-bit word a LED: byte 0 the plate
// line, 1 the shadow, 2 the rete's alpha, 3 the rete's class. MODE 0 is a plate
// line, 1 an arc of the grid (a quarter as bright outside the horizon), 2 the
// rete, which keeps its own alpha and class and throws a shadow one LED down
// and to the right.
int gHy = 0, gHr2 = 0;
int HXP[FRAME_W];       // (x * 8 + 4 - PX) squared
int HYR[FRAME_H];       // the horizon radius squared less (y * 8 + 4 - gHy) squared

template <int MODE>
inline void put(int x, int y, int v, int cls) {
  uint8_t* o = OVB + ((y * FRAME_W + x) << 2);
  if (MODE == 2) {
    if (v > o[2]) {
      o[2] = (uint8_t)v;
      o[3] = (uint8_t)cls;
      if (x < FRAME_W - 1 && y < FRAME_H - 1 && v > o[(FRAME_W + 1) * 4 + 1]) o[(FRAME_W + 1) * 4 + 1] = (uint8_t)v;
    }
    return;
  }
  if (MODE == 1) {
    if (HXP[x] >= HYR[y]) v >>= 2;
  }
  o[0] = (uint8_t)(v > o[0] ? v : o[0]);
}

// one circle line: xc, yc, R, half-width in Q3, the edge softened by 2^soft
template <int MODE>
void circ(int cls, int xc, int yc, int R, int hw, int soft, int amp) {
  if (R < 16 || R > 24000) return;
  const int reach = hw + (8 << soft);
  const int ro = R + reach, ri = R - reach;
  const int ro2 = ro * ro, ri2 = ri > 0 ? ri * ri : 0;
  const int R2 = R * R;
  // the frame wholly inside the ring's hole, or wholly clear of it: nothing to draw
  {
    const int fx = imax(xc, FRAME_W * 8 - xc), fy = imax(yc, FRAME_H * 8 - yc);
    if (ri > 0 && fx * fx + fy * fy < ri2) return;
    const int nx = xc < 0 ? -xc : xc > FRAME_W * 8 ? xc - FRAME_W * 8 : 0;
    const int ny = yc < 0 ? -yc : yc > FRAME_H * 8 ? yc - FRAME_H * 8 : 0;
    if (nx * nx + ny * ny > ro2) return;
  }
  const int inv = 16777216 / (2 * R);
  const uint32_t DD = (uint32_t)(128 * inv);
  setAmp(amp);
  // the alpha for |e| = 0 .. lim - 1, the distance from the ring's middle; at lim and beyond there is none
  const int lim = hw + (8 << soft);
  uint8_t AE[48];
  for (int a = 0; a < lim; a++) {
    const int u = (a - hw) >> soft;
    AE[a] = AT[u < -8 ? 0 : u + 8];
  }
  const int ya = imax(0, ((yc - ro) >> 3) - 1), yb = imin(FRAME_H - 1, ((yc + ro) >> 3) + 1);
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 8 + 4 - yc;
    const int dy2 = dy * dy;
    if (dy2 > ro2) continue;
    const int ho = rsq(ro2 - dy2) + 1;
    int s0 = xc - ho, s1 = xc + ho, t0 = 1, t1 = 0;
    if (dy2 < ri2) {
      const int hi = imax(0, rsq(ri2 - dy2) - 1);
      s1 = xc - hi;
      t0 = xc + hi;
      t1 = xc + ho;
    }
    for (int pass = 0; pass < 2; pass++) {
      const int a = pass ? t0 : s0, b = pass ? t1 : s1;
      if (pass && t0 > t1) break;
      const int x0 = imax(0, (a + 3) >> 3), x1 = imin(FRAME_W - 1, (b - 4) >> 3);
      if (x0 > x1) continue;
      // (dx*dx + dy2 - R2) * inv, stepped a LED at a time: the value, its first difference, the second
      const int dx0 = x0 * 8 + 4 - xc;
      uint32_t E = (uint32_t)((dx0 * dx0 + dy2 - R2) * inv);
      uint32_t D = (uint32_t)((16 * dx0 + 64) * inv);
      for (int x = x0; x <= x1; x++) {
        int e = (int32_t)E >> 24;
        E += D;
        D += DD;
        if (e < 0) e = -e;
        if (e < lim) put<MODE>(x, y, AE[e], cls);
      }
    }
  }
}

// a filled disc, edge softened by 2^soft
template <int MODE>
void disc(int cls, int xc, int yc, int r, int soft, int amp) {
  const int reach = r + (8 << soft);
  const int R2 = r * r;
  const int inv = 16777216 / (2 * r);
  const int reach2 = reach * reach;
  const uint32_t DD = (uint32_t)(128 * inv);
  setAmp(amp);
  const int ya = imax(0, ((yc - reach) >> 3) - 1), yb = imin(FRAME_H - 1, ((yc + reach) >> 3) + 1);
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 8 + 4 - yc;
    const int dy2 = dy * dy;
    if (dy2 > reach2) continue;
    const int ho = rsq(reach2 - dy2) + 1;
    const int x0 = imax(0, (xc - ho + 3) >> 3), x1 = imin(FRAME_W - 1, (xc + ho - 4) >> 3);
    if (x0 > x1) continue;
    const int dx0 = x0 * 8 + 4 - xc;
    uint32_t E = (uint32_t)((dx0 * dx0 + dy2 - R2) * inv);
    uint32_t D = (uint32_t)((16 * dx0 + 64) * inv);
    for (int x = x0; x <= x1; x++) {
      const int e = ((int32_t)E >> 24) >> soft;
      E += D;
      D += DD;
      if (e < 8) put<MODE>(x, y, AT[e < -8 ? 0 : e + 8], cls);
    }
  }
}

// a straight line of half-width hw0 at a and hw1 at b (Q3), seen along its longer axis
template <int MODE>
void seg(int cls, int ax, int ay, int bx, int by, int hw0, int hw1, int amp) {
  int dx = bx - ax, dy = by - ay;
  const int adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
  if (adx == 0 && ady == 0) return;
  constexpr int EXT = 4;
  // wholly outside the frame, with the reach of the line: nothing to draw
  const int rch = (((hw0 > hw1 ? hw0 : hw1) + 8) * 3 >> 1) + 8;
  if (imax(ax, bx) < -rch || imin(ax, bx) > FRAME_W * 8 + rch || imax(ay, by) < -rch || imin(ay, by) > FRAME_H * 8 + rch) return;
  setAmp(amp);
  if (adx >= ady) {
    if (dx < 0) {
      int t = ax; ax = bx; bx = t;
      t = ay; ay = by; by = t;
      t = hw0; hw0 = hw1; hw1 = t;
      dx = -dx; dy = -dy;
    }
    const int len = (dx * 3937 + ady * 1629) >> 12;
    const int cf = (dx << 12) / len;
    const int inv = 65536 / dx;
    const int slope = dy * inv;
    const int x0 = imax(0, (ax - EXT) >> 3), x1 = imin(FRAME_W - 1, (bx + EXT) >> 3);
    for (int px = x0; px <= x1; px++) {
      const int xq = px * 8 + 4;
      if (xq < ax - EXT || xq > bx + EXT) continue;
      const int yl = ay + (((xq - ax) * slope) >> 16);
      int t = (xq - ax) * inv;
      t = t < 0 ? 0 : t > 65536 ? 65536 : t;
      const int hw = hw0 + (((hw1 - hw0) * t) >> 16);
      const int vr = ((hw + 8) * 3) >> 1;
      const int ya = imax(0, (yl - vr) >> 3), yb = imin(FRAME_H - 1, (yl + vr) >> 3);
      for (int py = ya; py <= yb; py++) {
        int v = py * 8 + 4 - yl;
        if (v < 0) v = -v;
        const int e = ((v * cf) >> 12) - hw;
        if (e < 8) put<MODE>(px, py, AT[e < -8 ? 0 : e + 8], cls);
      }
    }
  } else {
    if (dy < 0) {
      int t = ax; ax = bx; bx = t;
      t = ay; ay = by; by = t;
      t = hw0; hw0 = hw1; hw1 = t;
      dx = -dx; dy = -dy;
    }
    const int len = (dy * 3937 + adx * 1629) >> 12;
    const int cf = (dy << 12) / len;
    const int inv = 65536 / dy;
    const int slope = dx * inv;
    const int y0 = imax(0, (ay - EXT) >> 3), y1 = imin(FRAME_H - 1, (by + EXT) >> 3);
    for (int py = y0; py <= y1; py++) {
      const int yq = py * 8 + 4;
      if (yq < ay - EXT || yq > by + EXT) continue;
      const int xl = ax + (((yq - ay) * slope) >> 16);
      int t = (yq - ay) * inv;
      t = t < 0 ? 0 : t > 65536 ? 65536 : t;
      const int hw = hw0 + (((hw1 - hw0) * t) >> 16);
      const int vr = ((hw + 8) * 3) >> 1;
      const int xa = imax(0, (xl - vr) >> 3), xb = imin(FRAME_W - 1, (xl + vr) >> 3);
      for (int px = xa; px <= xb; px++) {
        int v = px * 8 + 4 - xl;
        if (v < 0) v = -v;
        const int e = ((v * cf) >> 12) - hw;
        if (e < 8) put<MODE>(px, py, AT[e < -8 ? 0 : e + 8], cls);
      }
    }
  }
}

// one LED of the picture: the pane colour, then the brass over it, the rete's shadow, the rete.
// The colour travels as two words, red and blue together and green alone, and ends as bytes.
__attribute__((always_inline)) inline void emit(int x, int y, uint32_t rb, uint32_t g, const uint32_t* ov) {
  const uint32_t w = ov[y * FRAME_W + x];
  const uint32_t a0 = w & 255u;
  rb = ((rb * (256u - a0) + TRB[a0]) >> 8) & 0xff00ffu;
  g = ((g * (256u - a0) + TG[a0]) >> 8) & 255u;
  if (w >> 8) {
    const uint32_t k = 256u - ((((w >> 8) & 255u) * 3u) >> 3);
    rb = ((rb * k) >> 8) & 0xff00ffu;
    g = ((g * k) >> 8) & 255u;
    const uint32_t a2 = (w >> 16) & 255u, c = RCOLP[w >> 24];
    rb = ((rb * (256u - a2) + (c & 0xff00ffu) * a2) >> 8) & 0xff00ffu;
    g = ((g * (256u - a2) + ((c >> 8) & 255u) * a2) >> 8) & 255u;
  }
  PFCanvas::setPixel(x, y, (uint8_t)(rb >> 16), (uint8_t)g, (uint8_t)rb);
}

void setup() {
  // sine in Q14 from an odd polynomial, the table the JavaScript builds
  for (int i = 0; i <= 4096; i++) {
    const int j = i & 4095;
    const int q = j >> 10;
    const int f = j & 1023;
    const int t = ((q & 1) ? 1024 - f : f) << 4;
    const int t2 = (t * t) >> 14;
    int s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
    if (s > 16384) s = 16384;
    SIN[i] = (int16_t)(q >= 2 ? -s : s);
  }
  for (int i = 0; i <= 255; i++) {
    uint32_t n = (uint32_t)i << 24, r = 0, bit = 1u << 30;
    while (bit > n) bit >>= 2;
    while (bit) {
      if (n >= r + bit) {
        n -= r + bit;
        r = (r >> 1) + bit;
      } else {
        r >>= 1;
      }
      bit >>= 2;
    }
    RSQ[i] = r;
  }
  RSQ[256] = 65536u;
  RSQ[257] = 65536u;
  for (int x = 0; x < FRAME_W; x++) {
    const int d = x * 8 + 4 - PX;
    HXP[x] = d * d;
  }
  for (int a = 0; a < 256; a++) {
    TRB[a] = ((184u * (uint32_t)a) << 16) | (80u * (uint32_t)a);
    TG[a] = 152u * (uint32_t)a;
  }
  PRB[NCELL] = ((uint32_t)LIMB[0] << 16) | LIMB[2];
  PG[NCELL] = LIMB[1];
  for (int u = 0; u <= 16; u++) EDG[u] = (uint8_t)(255 - ((255 * u * u * (48 - 2 * u)) >> 12));

  // three ramps from level to colour: blue to teal, indigo to violet, teal to green
  static const int K[3][5][4] = {
      {{0, 2, 5, 18}, {70, 6, 14, 48}, {140, 12, 36, 98}, {200, 18, 70, 132}, {255, 40, 120, 160}},
      {{0, 3, 4, 18}, {70, 10, 8, 46}, {140, 34, 16, 92}, {200, 64, 28, 124}, {255, 100, 48, 150}},
      {{0, 2, 6, 16}, {70, 5, 18, 42}, {140, 8, 46, 80}, {200, 14, 84, 108}, {255, 36, 130, 134}},
  };
  for (int v = 0; v < 3; v++)
    for (int i = 0; i < 256; i++) {
      int k = 0;
      while (k < 3 && i > K[v][k + 1][0]) k++;
      const int* a = K[v][k];
      const int* b = K[v][k + 1];
      const int f = ((i - a[0]) << 8) / (b[0] - a[0]);
      for (int c = 0; c < 3; c++) RAMP[(v * 256 + i) * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8));
    }

  // the panes: a level on two clocks, a tint on a third, and where each clock starts
  {
    uint32_t sd = 0x7f4a7c15u;
    for (int c = 0; c < NCELL; c++) {
      sd = sd * 1664525u + 1013904223u;
      PR1[c] = (uint8_t)(36 + ((sd >> 8) % 150u));
      sd = sd * 1664525u + 1013904223u;
      PR2[c] = (uint8_t)(45 + ((sd >> 8) % 190u));
      sd = sd * 1664525u + 1013904223u;
      PR3[c] = (uint8_t)(12 + ((sd >> 8) % 60u));
      sd = sd * 1664525u + 1013904223u;
      PTA[c] = (uint8_t)((sd >> 8) % 3u);
      sd = sd * 1664525u + 1013904223u;
      PTB[c] = (uint8_t)((PTA[c] + 1 + ((sd >> 8) & 1u)) % 3u);
      sd = sd * 1664525u + 1013904223u;
      pa[c] = (uint32_t)(((sd >> 8) & 4095u) << 20);
      sd = sd * 1664525u + 1013904223u;
      pb[c] = (uint32_t)(((sd >> 8) & 4095u) << 20);
      sd = sd * 1664525u + 1013904223u;
      pc[c] = (uint32_t)(((sd >> 8) & 4095u) << 20);
    }
  }

  // the stars of the rete, fixed: place in the rete's frame (Q12 plate units), how the arm bows, the pointer's size
  {
    uint32_t sd = 0x9e3779b9u;
    for (int j = 0; j < NS; j++) {
      sd = sd * 1664525u + 1013904223u;
      const int a = (j * 49472 + (int)((sd >> 8) & 1023u) - 512) & 65535;
      sd = sd * 1664525u + 1013904223u;
      const int u = (j * 37345 + (int)((sd >> 8) & 2047u)) & 65535;
      const int r = 1400 + ((u * 3900) >> 16);
      SX[j] = (r * cosq(a)) >> 14;
      SY[j] = (r * sinq(a)) >> 14;
      sd = sd * 1664525u + 1013904223u;
      int b = ((int)((sd >> 8) & 255u) - 128) * 9;
      if (b > -300 && b < 300) b = b < 0 ? -300 : 300;
      BOW[j] = b;
      sd = sd * 1664525u + 1013904223u;
      BUL[j] = 24 + (int)((sd >> 8) % 3u) * 4;
      HUBF[j] = (485 << 12) / isq(SX[j] * SX[j] + SY[j] * SY[j]);
    }
  }

  if (!OV) {
    OV = (uint32_t*)PFMem::alloc(NPX * 4);
    OVB = (uint8_t*)OV;
  }
  pL1 = 0x2f6b1c4du; pL2 = 0x91c3e07bu; pE = 0x5a1d93f2u;
  rt = 0x13579bdfu; m1 = 0x6a09e667u; m2 = 0x3c6ef372u;
  sn = 0x510e527fu; m3 = 0x1f83d9abu;
  phiQ = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lat, 26.0f, 80.0f, 54.0f / 48.0f);
  PFParams::apply(input, 1, &stars, 4.0f, 16.0f, 12.0f / 48.0f);
  PFParams::apply(input, 2, &eps, 23.0f, 66.0f, 43.0f / 48.0f);
  PFParams::apply(input, 3, &alt, 12.0f, 24.0f, 12.0f / 48.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  pL1 += us * 44u;
  pL2 += us * 28u;
  pE += us * 61u;
  m1 += us * 139u;
  m2 += us * 91u;
  m3 += us * 187u;
  for (int c = 0; c < NCELL; c++) {
    pa[c] += us * PR1[c];
    pb[c] += us * PR2[c];
    pc[c] += us * PR3[c];
  }
  rt += us * (uint32_t)(36 + ((14 * sinq((int)(m1 >> 16))) >> 14) + ((9 * sinq((int)(m2 >> 16))) >> 14));
  sn += us * (uint32_t)(112 + ((40 * sinq((int)(m3 >> 16))) >> 14));

  int phi = PFMath::ifloor(lat * 182.0444f + 0.5f) + ((655 * sinq((int)(pL1 >> 16))) >> 14) + ((728 * sinq((int)(pL2 >> 16))) >> 14);
  phi = phi < 2548 ? 2548 : phi > 15838 ? 15838 : phi;
  int eq = PFMath::ifloor(eps * 182.0444f + 0.5f) + ((400 * sinq((int)(pE >> 16))) >> 14);
  eq = eq < 3640 ? 3640 : eq > 12743 ? 12743 : eq;
  phiQ = phi;
  epsQ = eq;
  altQ = PFMath::ifloor(alt * 182.0444f + 0.5f);
  nfQ = PFMath::ifloor(stars * 256.0f);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (phiQ == 0) {
    PFCanvas::present();
    return;
  }
  memset(OV, 0, NPX * 4);

  const int phi = phiQ, eq = epsQ;
  const int Sp = sinq(phi), Cp = cosq(phi);
  const int Se = sinq(eq), Ce = cosq(eq);

  // ---- the plate -------------------------------------------------------
  // horizon: centre (0, cot phi), radius csc phi
  const int yh12 = (Cp << 12) / Sp;
  const int rh12 = (1 << 26) / Sp;
  const int yhc = PY - q3(yh12);
  const int rh = q3(rh12);
  gHy = yhc;
  gHr2 = rh * rh;
  for (int y = 0; y < FRAME_H; y++) {
    const int dy = y * 8 + 4 - gHy;
    HYR[y] = gHr2 - dy * dy;
  }
  circ<0>(0, PX, yhc, rh, 10, 0, 235);
  ACY[0] = yhc;
  ACR[0] = rh;
  int nal = 0, zyq = 0, nyq = 0, dzn = 0;

  // tropics and the equator, about the pole; the Capricorn circle is the plate's edge
  const int rcan = q3(((16384 - Se) << 12) / Ce);
  const int rcap = q3(((16384 + Se) << 12) / Ce);
  const int req = q3(4096);
  circ<0>(0, PX, PY, rcan, 10, 0, 215);
  circ<0>(0, PX, PY, req, 7, 0, 150);
  circ<0>(0, PX, PY, rcap, 10, 0, 215);
  circ<0>(0, PX, PY, rcap + 96, 6, 0, 150);

  // circles of equal altitude: through the meridian at tan((h - phi)/2) and cot((h + phi)/2)
  for (int j = 1, h = altQ; h < 16200; j++, h = j * altQ) {
    const int a1 = h - phi, a2 = h + phi;
    const int y1 = (sinq(a1) * 4096) / (16384 + cosq(a1));
    const int y2 = ((16384 + cosq(a2)) << 12) / sinq(a2);
    const int cyj = PY - q3((y1 + y2) >> 1), crj = q3((y2 - y1) >> 1);
    circ<1>(0, PX, cyj, crj, 6, 0, j % 3 == 0 ? 190 : 130);
    ACY[j] = cyj;
    ACR[j] = crj;
    nal = j;
  }
  // circles of equal bearing: all through the zenith and the nadir
  {
    const int yz12 = (Cp << 12) / (16384 + Sp);
    const int yn12 = -(((16384 + Sp) << 12) / Cp);
    const int d12 = (yz12 - yn12) >> 1, ym12 = (yz12 + yn12) >> 1;
    const int ymq = PY - q3(ym12);
    zyq = PY - q3(yz12);
    nyq = PY - q3(yn12);
    dzn = (nyq - zyq) >> 1;
    for (int m = 2; m < 12; m += 2) {
      const int A = m * 2731;
      const int SA = sinq(A), CA = cosq(A);
      circ<1>(0, PX + q3((d12 * CA) / SA), ymq, q3((d12 * 16384) / SA), 6, 0, m == 6 ? 130 : 100);
    }
    disc<1>(0, PX, PY - q3(yz12), 18, 0, 110);
  }
  // meridian and the east-west line
  for (int x = (PX >> 3) - 2; x <= (PX >> 3) + 2; x++) {
    int e = x * 8 + 4 - PX;
    e = (e < 0 ? -e : e) - 7;
    if (e < 8 && x >= 0 && x < FRAME_W) {
      const int v = ((e <= -8 ? 255 : EDG[e + 8]) * 90) >> 8;
      for (int y = 0; y < FRAME_H; y++) {
        uint8_t* o = OVB + ((y * FRAME_W + x) << 2);
        if (v > o[0]) o[0] = (uint8_t)v;
      }
    }
  }
  for (int y = (PY >> 3) - 2; y <= (PY >> 3) + 2; y++) {
    int e = y * 8 + 4 - PY;
    e = (e < 0 ? -e : e) - 7;
    if (e < 8 && y >= 0 && y < FRAME_H) {
      const int v = ((e <= -8 ? 255 : EDG[e + 8]) * 90) >> 8;
      for (int x = 0; x < FRAME_W; x++) {
        uint8_t* o = OVB + ((y * FRAME_W + x) << 2);
        if (v > o[0]) o[0] = (uint8_t)v;
      }
    }
  }
  // the limb's scale: short bars every 5 degrees, longer every 30
  for (int k = 0; k < 72; k++) {
    const int a = k * 910;
    const int c = cosq(a), s = sinq(a);
    const int r0 = rcap + 28, r1 = r0 + (k % 6 == 0 ? 52 : 28);
    seg<0>(0, PX + ((r0 * c) >> 14), PY - ((r0 * s) >> 14), PX + ((r1 * c) >> 14), PY - ((r1 * s) >> 14), 5, 5, 175);
  }

  // ---- the rete --------------------------------------------------------
  const int th = (int)(rt >> 16);
  const int ct = cosq(th), sT = sinq(th);
  const int tanE12 = (Se << 12) / Ce;
  const int secE12 = (1 << 26) / Ce;
  // ring centre in the rete frame (0, -tan eps), turned with the rete
  const int ccx = PX + ((((tanE12 * sT) >> 14) * SCQ) >> 12);
  const int ccy = PY - ((((-tanE12 * ct) >> 14) * SCQ) >> 12);
  const int rre = q3(secE12);
  circ<2>(1, ccx, ccy, rre, 8, 0, 190);
  // ecliptic scale: a bar every 10 degrees, longer every 30
  for (int k = 0; k < 36; k++) {
    const int a = k * 1820 + th;
    const int c = cosq(a), s = sinq(a);
    const int px = ccx + ((rre * c) >> 14), py = ccy - ((rre * s) >> 14);
    const int l = k % 3 == 0 ? 40 : 22;
    seg<2>(1, px - ((l * c) >> 14), py + ((l * s) >> 14), px + ((l * c) >> 14), py - ((l * s) >> 14), 6, 6, 240);
  }
  // the arms and the pointers
  for (int j = 0; j < NS; j++) {
    int g = nfQ - j * 256;
    if (g <= 0) break;
    if (g > 256) g = 256;
    const int sx = PX + ((((SX[j] * ct - SY[j] * sT) >> 14) * SCQ) >> 12);
    const int sy = PY - ((((SX[j] * sT + SY[j] * ct) >> 14) * SCQ) >> 12);
    const int ux = (SX[j] * HUBF[j]) >> 12, uy = (SY[j] * HUBF[j]) >> 12;
    const int p0x = PX + ((((ux * ct - uy * sT) >> 14) * SCQ) >> 12);
    const int p0y = PY - ((((ux * sT + uy * ct) >> 14) * SCQ) >> 12);
    const int dxs = sx - p0x, dys = sy - p0y;
    const int cx = ((p0x + sx) >> 1) - ((dys * BOW[j]) >> 12);
    const int cy = ((p0y + sy) >> 1) + ((dxs * BOW[j]) >> 12);
    const int ampA = (200 * g) >> 8, ampB = (215 * g) >> 8;
    int lx = p0x, ly = p0y;
    for (int k = 1; k <= 2; k++) {
      const int w0 = (2 - k) * (2 - k), w1 = 2 * k * (2 - k), w2 = k * k;
      const int nx = (w0 * p0x + w1 * cx + w2 * sx) >> 2;
      const int ny = (w0 * p0y + w1 * cy + w2 * sy) >> 2;
      seg<2>(0, lx, ly, nx, ny, 6, 4, ampA);
      lx = nx;
      ly = ny;
    }
    const int tx = sx - cx, ty = sy - cy;
    int tl = isq(tx * tx + ty * ty);
    if (tl < 1) tl = 1;
    const int bx = sx - ((tx * 64) / tl), by = sy - ((ty * 64) / tl);
    const int rb = BUL[j];
    disc<2>(2, bx, by, rb, 0, ampB);
    seg<2>(2, bx, by, sx, sy, (rb * 3) >> 2, 3, ampB);
  }
  // the hub
  circ<2>(4, PX, PY, 36, 8, 0, 255);
  disc<2>(4, PX, PY, 12, 0, 255);
  // the Sun, on the ecliptic
  {
    const int a = (int)(sn >> 16) + th;
    const int sxp = ccx + ((rre * cosq(a)) >> 14), syp = ccy - ((rre * sinq(a)) >> 14);
    disc<2>(3, sxp, syp, 44, 2, 90);
    disc<2>(3, sxp, syp, 30, 0, 255);
  }

  // ---- the panes' colours: one packed word a cell ----------------------------
  for (int c = 0; c < NCELL; c++) {
    int v = 128 + (((SIN[pa[c] >> 20] + SIN[pb[c] >> 20]) * PAMP) >> 15);
    v = v < 0 ? 0 : v > 255 ? 255 : v;
    if (c >= NB * NSEC) v = (v * 150) >> 8;
    const int tn = (SIN[pc[c] >> 20] + 16384) >> 1;
    const int ia = (PTA[c] * 256 + v) * 3, ib = (PTB[c] * 256 + v) * 3;
    const int r = RAMP[ia] + (((RAMP[ib] - RAMP[ia]) * tn) >> 14);
    const int g = RAMP[ia + 1] + (((RAMP[ib + 1] - RAMP[ia + 1]) * tn) >> 14);
    const int b = RAMP[ia + 2] + (((RAMP[ib + 2] - RAMP[ia + 2]) * tn) >> 14);
    PRB[c] = (uint32_t)((r << 16) | b);
    PG[c] = (uint32_t)g;
  }
  // bearing sectors: the pencil of circles through zenith and nadir cuts the sky where k = d cot(A)
  const int t1 = (dzn * 7094) >> 12, t2 = (dzn * 2365) >> 12;

  // ---- compose: two LEDs a step, x and 63 - x, which share a band and a sector ----
  const int rl2 = (rcap + 12) * (rcap + 12);
  for (int x = 0; x < 32; x++) {
    const int d = x * 8 + 4 - PX;
    HX2[x] = d * d;
    const int ad = d < 0 ? -d : d;
    const int c1 = 2 * ad * t1, c2 = 2 * ad * t2;
    TH[0][x] = c1 - d * d;
    TH[1][x] = c2 - d * d;
    TH[2][x] = -d * d;
    TH[3][x] = -c2 - d * d;
    TH[4][x] = -c1 - d * d;
  }
  const uint32_t* const ov = OV;
  for (int y = 0; y < FRAME_H; y++) {
    const int dp = y * 8 + 4 - PY;
    const int lq = rl2 - dp * dp;
    const int bz = y * 8 + 4 - zyq, bn = y * 8 + 4 - nyq;
    const int rzn = bz * bn;
    for (int j = 0; j <= nal; j++) {
      const int dyj = y * 8 + 4 - ACY[j];
      QB[j] = ACR[j] * ACR[j] - dyj * dyj;
    }
    int bj = -1;
    for (int x = 0; x < 32; x++) {
      const int h2 = HX2[x];
      int cl, cr;
      if (h2 > lq) {
        cl = cr = NCELL;
      } else {
        while (bj < nal && h2 < QB[bj + 1]) bj++;
        const int k = (rzn < TH[0][x] ? 1 : 0) + (rzn < TH[1][x] ? 1 : 0) + (rzn < TH[2][x] ? 1 : 0) + (rzn < TH[3][x] ? 1 : 0) + (rzn < TH[4][x] ? 1 : 0);
        const int base = (bj >= 0 ? bj : NB) * NSEC;
        cr = base + k;
        cl = base + 11 - k;
      }
      emit(x, y, PRB[cl], PG[cl], ov);
      emit(63 - x, y, PRB[cr], PG[cr], ov);
    }
  }
  PFCanvas::present();
}
}  // namespace ReteAndPlate
