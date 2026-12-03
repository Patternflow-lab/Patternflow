// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Mesh Gradient
// Author:  patternflow-lab
// Lineage: Coons patch (Steven Coons, 1967) and Gouraud shading (Henri Gouraud, 1971) as in gradient meshes, years from memory; the drawing original, pattern round 332
// Twin:    incoming/pattern-study/patterns/mesh-gradient.js (the JavaScript is the source of truth)
//
// The device's copy of Mesh Gradient, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic on tables setup()
// builds: a 1024-step sine, the colour ring (1024 steps, and 256 for its shade),
// the distance tables of a patch, the reciprocals the slopes use, and three
// tables update() rebuilds, about 1900 writes, only in a frame where Patches,
// Crease or Pinch moved (the blend across a patch, the ring with its bands,
// the crease and pinch profiles). A frame moves at most 77 nodes, about 520
// hashes and 600 sine reads, divides the per-column and per-row terms once
// each, then rasterises up to 120 triangles into a 16 KB index buffer. A
// triangle takes nine slopes, each a table read where the step is 2 to 15 LEDs
// tall and a division elsewhere; a row of it takes one reciprocal the same way.
// The shading is worked out once for each pair of LEDs: two multiplies for the
// patch coordinates, six for the blend of phase and tone, two table reads and
// two 16-bit stores. Where Crease is above 2 or Pinch above 0.06 a pair also
// reads the seam and pinch profiles, five reads more. Where patches fold over
// each other an LED is shaded again and written again: at most 1.01 times a
// frame with no Fold, and with Fold at 1 on average 1.3 times at Patches 2,
// 1.5 at 3 and 1.15 at 6, the reach of Fold narrowing as the mesh gets finer.
// A last pass turns an LED's index into a colour only where it differs from
// the LED before it, three multiplies, and calls setPixel for every LED.
// No libm call runs after setup(), nothing is allocated, the statics come to
// about 31 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MeshGradient {
const char* NAME = "Mesh Gradient";
const char* const KNOB_LABELS[4] = {"Patches", "Crease", "Fold", "Pinch"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NMAX = 6;
constexpr int NODES = (NMAX + 1) * (2 * NMAX + 1);
constexpr int NCLK = 25;

// knobs, opening where the Lab opens them
float patches = 2.0f;
float crease = 2.0f;
float fold = 0.0f;
float pinch = 0.06f;

// turns of 2^32 per 10^6 us, over 4294.967 (213 is a period of 20.2 s)
const int32_t RATE[NCLK] = {213, 167, 331, 277, 229, 191, 41, 311, 293, 283, 271, 263, 251, 211, 199, 181, 163, 149, 131, 113, 107, 101, 89, 83, 73};

// the colour scheme as a ring: stop position (of 1024), then r g b
const int STOPS[8][4] = {
  {0, 20, 28, 140},       // ultramarine
  {140, 104, 32, 172},     // violet
  {290, 240, 24, 136},     // hot magenta
  {420, 255, 100, 64},     // coral
  {540, 255, 238, 212},     // pale cream
  {660, 196, 184, 250},     // lavender
  {800, 0, 92, 116},     // deep teal
  {1024, 20, 28, 140},
};
// the same ring in shade: each colour turned toward a deeper neighbour
const int DSTOPS[8][4] = {
  {0, 6, 8, 70},
  {140, 48, 8, 86},
  {290, 96, 4, 58},
  {420, 120, 10, 36},
  {540, 140, 60, 96},
  {660, 60, 50, 128},
  {800, 0, 28, 54},
  {1024, 6, 8, 70},
};
const uint8_t CREAM[3] = {255, 240, 214};

int16_t SIN[1024];      // Q14, 1024 steps a turn
uint8_t RAMP[1024 * 3];
uint8_t DEEP[256 * 3];
int32_t RCP[256];       // 2^22 over a length of 1..255 steps, for the divisions that run per triangle and per row
uint8_t DA[257];        // distance to the nearest edge of a patch, 0..128, for 257 steps across it
uint16_t DQ[257];
uint8_t ROOT[257];

uint8_t lut[1024 * 3];  // the ring with its bands cut in
int16_t ss[257];        // the blend across a patch, 0..256
int8_t seam[129];
int8_t sd[257];         // the seam seen from a step across a patch
int8_t pin[257];
uint16_t buf[FRAME_W * FRAME_H];  // colour index in bits 0..9, light and shade in bits 10..15

bool ready = false, extra = false;
int n = 0, cq = -1, pq = -1;
int ampw = 0, ampi = 0, tk = 0, fqq = 0, facetAmp = 0;
uint32_t clk[NCLK];
uint32_t seed = 0;
int32_t nx[NODES], ny[NODES], np[NODES], nt[NODES], nc[NODES];
int32_t colX[NMAX + 1], colWx[NMAX + 1], colWy[NMAX + 1], colU[NMAX + 1];
int32_t rowY[2 * NMAX + 1], rowWx[2 * NMAX + 1], rowWy[2 * NMAX + 1], rowV[2 * NMAX + 1];
int32_t v[12];

// a ring from its stops, size steps round
static void ring(const int (*stops)[4], int size, uint8_t* out) {
  const int scale = 1024 / size;
  int k = 0;
  for (int i = 0; i < size; i++) {
    const int at = i * scale;
    while (at >= stops[k + 1][0]) k++;
    const int* a = stops[k];
    const int* b = stops[k + 1];
    const int t = ((at - a[0]) * 256) / (b[0] - a[0]);
    const int e = (t * t * (768 - 2 * t)) >> 16;
    for (int c = 0; c < 3; c++) out[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * e) >> 8));
  }
}

inline uint32_t hash32(uint32_t sd, int a, int b, int k) {
  uint32_t h = sd ^ ((uint32_t)(a + 1) * 0x9e3779b1u) ^ ((uint32_t)(b + 1) * 0x85ebca6bu) ^ ((uint32_t)k * 0xc2b2ae35u);
  h = (h ^ (h >> 16)) * 0x7feb352du;
  h = (h ^ (h >> 15)) * 0x846ca68bu;
  return h ^ (h >> 16);
}

// the tables that depend on the knobs: the blend across a patch, the ring with its bands, the crease and the pinch
void tables() {
  const int q = cq >= 512 ? 0 : 1024 - cq * 2;
  for (int k = 0; k <= 256; k++) {
    const int sm = (k * k * (768 - 2 * k)) >> 16;
    int b = k + (((sm - k) * q) >> 10);
    const int s2 = (b * b * (768 - 2 * b)) >> 16;
    const int s3 = (s2 * s2 * (768 - 2 * s2)) >> 16;
    b += (((s3 - b) * pq) >> 8);
    ss[k] = (int16_t)b;
  }
  const int w = cq <= 512 ? 0 : ((cq - 512) * 256) >> 9;
  for (int i = 0; i < 1024; i++) {
    const int post = ((i + 25) / 51) * 51;
    const int j = (i + (((post - i) * w) >> 8)) & 1023;
    lut[i * 3] = RAMP[j * 3];
    lut[i * 3 + 1] = RAMP[j * 3 + 1];
    lut[i * 3 + 2] = RAMP[j * 3 + 2];
  }
  facetAmp = (31 * cq * cq) >> 20;
  int ew = n * 12;
  ew = ew < 10 ? 10 : ew > 64 ? 64 : ew;
  const int sa = cq <= 512 ? 0 : ((cq - 512) * 31) >> 9;
  for (int e = 0; e <= 128; e++) {
    const int f = e >= ew ? 0 : ((ew - e) * 256) / ew;
    seam[e] = (int8_t)(-((((f * f) >> 8) * sa) >> 8));
  }
  // the nearer of the two sides to an edge is the lower of the two
  for (int k = 0; k <= 256; k++) sd[k] = seam[DA[k]];
  const int ba = pq > 16 ? (30 * pq) >> 8 : 0, da = pq > 16 ? (32 * pq) >> 8 : 0;
  for (int i = 0; i <= 256; i++) {
    const int d = ROOT[i];
    const int f = d >= 110 ? 0 : ((110 - d) * 256) / 110;
    int u = ((d - 40) * 256) / 130;
    u = u < 0 ? 0 : u > 256 ? 256 : u;
    const int sm = (u * u * (768 - 2 * u)) >> 16;
    pin[i] = (int8_t)(((((f * f) >> 8) * ba) >> 8) - ((sm * da) >> 8));
  }
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  ring(STOPS, 1024, RAMP);
  ring(DSTOPS, 256, DEEP);
  for (int k = 1; k < 256; k++) RCP[k] = (1 << 22) / k;
  for (int k = 0; k <= 256; k++) {
    DA[k] = (uint8_t)(k < 128 ? k : 256 - k);
    DQ[k] = (uint16_t)(DA[k] * DA[k]);
    int r = 0;
    while ((r + 1) * (r + 1) <= k * 128) r++;
    ROOT[k] = (uint8_t)r;
  }
}

void update(float dt, const InputFrame& input) {
  if (!ready) {
    seed = esp_random();
    for (int i = 0; i < NCLK; i++) clk[i] = esp_random();
    ready = true;
  }
  PFParams::apply(input, 0, &patches, 2.0f, 6.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &crease, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fold, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &pinch, 0.0f, 1.0f, 1.0f / 48.0f);
  int nn = PFMath::ifloor(patches + 0.5f);
  nn = nn < 2 ? 2 : nn > NMAX ? NMAX : nn;
  const float c = crease < 0.0f ? 0.0f : crease > 4.0f ? 4.0f : crease;
  const float f = fold < 0.0f ? 0.0f : fold > 1.0f ? 1.0f : fold;
  const float p = pinch < 0.0f ? 0.0f : pinch > 1.0f ? 1.0f : pinch;
  const int cn = (int)(c * 256.0f);
  const int pn = (int)(p * 256.0f);
  const int fq = (int)(f * 256.0f);
  fqq = fq;
  // Fold reaches less as the mesh gets finer, so the overlap stays bounded: the full reach at 2 patches, 0.56 of it at 6
  const int ft = 256 - 28 * (nn - 2);
  ampw = 80 + ((fq * 124 * ft) >> 16);
  ampi = 44 + ((fq * 280 * ft) >> 16);
  tk = 40 + ((fq * 330) >> 8) + ((cn * 40) >> 10);
  if (nn != n || cn != cq || pn != pq) {
    n = nn;
    cq = cn;
    pq = pn;
    extra = cq > 512 || pq > 16;
    tables();
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < NCLK; i++) clk[i] += us * (uint32_t)RATE[i];
}

// a slope per 1/16 LED of y in Q16: the table where the step is 2 to 15 LEDs tall, a division elsewhere
static inline int slope(int dv, int d) { return (d >= 32 && d < 256) ? ((dv * RCP[d]) >> 6) : (dv * 65536) / d; }

// one Gouraud triangle: three vertices (x, y in 1/16 LED; s, t the patch coordinates in Q12) filled into the index buffer.
// Each edge is walked from its upper end with one slope, so two triangles that share an edge agree on every row where it runs
static void fillTri(int pA, int pB, int pC, int pD, int tA, int tB, int tC, int tD, int hb) {
  int t;
  if (v[1] > v[5]) { for (int k = 0; k < 4; k++) { t = v[k]; v[k] = v[4 + k]; v[4 + k] = t; } }
  if (v[5] > v[9]) { for (int k = 0; k < 4; k++) { t = v[4 + k]; v[4 + k] = v[8 + k]; v[8 + k] = t; } }
  if (v[1] > v[5]) { for (int k = 0; k < 4; k++) { t = v[k]; v[k] = v[4 + k]; v[4 + k] = t; } }
  const int x0 = v[0], y0 = v[1], s0 = v[2], t0 = v[3];
  const int x1 = v[4], y1 = v[5], s1 = v[6], t1 = v[7];
  const int x2 = v[8], y2 = v[9], s2 = v[10], t2 = v[11];
  const int dy02 = y2 - y0;
  if (dy02 <= 0) return;
  int r0 = (y0 + 7) >> 4, r1 = (y2 + 7) >> 4;
  if (r0 < 0) r0 = 0;
  if (r1 > FRAME_H) r1 = FRAME_H;
  if (r0 >= r1) return;
  int lo = x0 < x1 ? x0 : x1, hi = x0 > x1 ? x0 : x1;
  lo = lo < x2 ? lo : x2;
  hi = hi > x2 ? hi : x2;
  if (((hi + 7) >> 4) <= 0 || ((lo + 7) >> 4) >= FRAME_W) return;
  int rm = (y1 + 7) >> 4;
  rm = rm < r0 ? r0 : rm > r1 ? r1 : rm;
  const bool ex = extra;
  const int dpAB = pB - pA, dpDC = pC - pD, dtAB = tB - tA, dtDC = tC - tD;
  // slopes per 1/16 LED of y, Q16: the long edge, then the upper and the lower short edge.
  // The offsets along them are carried from row to row as sums, each equal to the product that row would take
  const int fx02 = slope(x2 - x0, dy02), fs02 = slope(s2 - s0, dy02), ft02 = slope(t2 - t0, dy02);
  const int kk = r0 * 16 + 8 - y0;
  int lx = fx02 * kk, ls = fs02 * kk, lt = ft02 * kk;
  const int lxs = fx02 * 16, lss = fs02 * 16, lts = ft02 * 16;
  for (int seg = 0; seg < 2; seg++) {
    const int rs = seg ? rm : r0, re = seg ? r1 : rm;
    if (rs >= re) continue;
    const int ya = seg ? y1 : y0, xa = seg ? x1 : x0, sa = seg ? s1 : s0, ta = seg ? t1 : t0;
    const int d = (seg ? y2 : y1) - ya;
    const int fx = slope((seg ? x2 : x1) - xa, d), fs = slope((seg ? s2 : s1) - sa, d), ft = slope((seg ? t2 : t1) - ta, d);
    const int k1 = rs * 16 + 8 - ya;
    int mx = fx * k1, ms = fs * k1, mt = ft * k1;
    const int mxs = fx * 16, mss = fs * 16, mts = ft * 16;
    for (int r = rs; r < re; r++, lx += lxs, ls += lss, lt += lts, mx += mxs, ms += mss, mt += mts) {
      int xl = x0 + (lx >> 16), sl = s0 + (ls >> 16), tl = t0 + (lt >> 16);
      int xr = xa + (mx >> 16), sr = sa + (ms >> 16), tr = ta + (mt >> 16);
      if (xl > xr) { t = xl; xl = xr; xr = t; t = sl; sl = sr; sr = t; t = tl; tl = tr; tr = t; }
      int xs = (xl + 7) >> 4, xe = (xr + 7) >> 4;
      if (xs < 0) xs = 0;
      if (xe > FRAME_W) xe = FRAME_W;
      if (xs >= xe) continue;
      // one reciprocal of the span, then the fraction along it at the middle of the first pair of LEDs and its step
      const int len = xr - xl;
      const int rl = len < 256 ? RCP[len] << 4 : (1 << 26) / len;
      int gp = (((((xs & ~1) << 4) + 16 - xl) * rl) >> 10);
      const int gs2 = (32 * rl) >> 10;
      const int ds = sr - sl, dt = tr - tl;
      uint16_t* row = buf + r * FRAME_W;
      // the shading is worked out once for each pair of LEDs, at its middle, and written to both; the span's own ends stay exact
      if (ex) {
        for (int x = xs & ~1; x < xe; x += 2, gp += gs2) {
          const int gg = gp < 0 ? 0 : gp > 65536 ? 65536 : gp;
          const int si = (sl + ((ds * gg) >> 16)) >> 4, ti = (tl + ((dt * gg) >> 16)) >> 4;
          const int sp = ss[si], tp = ss[ti];
          const int top = pA + ((dpAB * sp) >> 8);
          const int bot = pD + ((dpDC * sp) >> 8);
          const int p = top + (((bot - top) * tp) >> 8);
          const int e0 = sd[si], e1 = sd[ti];
          const int tt = tA + ((dtAB * sp) >> 8), tb = tD + ((dtDC * sp) >> 8);
          int h = hb + (tt + (((tb - tt) * tp) >> 8)) + (e0 < e1 ? e0 : e1) + pin[(DQ[si] + DQ[ti]) >> 7];
          h = h < -32 ? -32 : h > 31 ? 31 : h;
          const uint16_t e = (uint16_t)(((p >> 6) & 1023) | ((h + 32) << 10));
          if (x >= xs) row[x] = e;
          if (x + 1 < xe) row[x + 1] = e;
        }
      } else {
        for (int x = xs & ~1; x < xe; x += 2, gp += gs2) {
          const int gg = gp < 0 ? 0 : gp > 65536 ? 65536 : gp;
          const int si = (sl + ((ds * gg) >> 16)) >> 4, ti = (tl + ((dt * gg) >> 16)) >> 4;
          const int sp = ss[si], tp = ss[ti];
          const int top = pA + ((dpAB * sp) >> 8);
          const int bot = pD + ((dpDC * sp) >> 8);
          const int p = top + (((bot - top) * tp) >> 8);
          const int tt = tA + ((dtAB * sp) >> 8), tb = tD + ((dtDC * sp) >> 8);
          int h = hb + (tt + (((tb - tt) * tp) >> 8));
          h = h < -32 ? -32 : h > 31 ? 31 : h;
          const uint16_t e = (uint16_t)(((p >> 6) & 1023) | ((h + 32) << 10));
          if (x >= xs) row[x] = e;
          if (x + 1 < xe) row[x + 1] = e;
        }
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (n == 0) {
    PFCanvas::present();
    return;
  }
  const int rows = 2 * n - (n > 4 ? n - 4 : 0), stride = n + 1;
  const int sp = 1024 / n;
  const int aw = (sp * ampw) >> 8, ai = (sp * ampi) >> 8;

  // the nodes: position (1/16 LED) and colour phase (Q16 turns of the ring)
  const int FA = 11000 + ((4500 * SIN[clk[6] >> 22]) >> 14);
  const int FB = 20000 + ((7500 * SIN[(uint32_t)(clk[6] * 3u + 0x40000000u) >> 22]) >> 14);
  const int gd = 256 + fqq;
  const int a1 = ((10000 - 1000 * n) * gd) >> 8, a2 = ((11500 - 1100 * n) * gd) >> 8, a3 = ((13000 - 1300 * n) * gd) >> 8;
  // what depends on the column alone, or the row alone, is divided once
  for (int i = 0; i <= n; i++) {
    colX[i] = -16 + i * 1056 / n;
    colWx[i] = i * 1500 / n;
    colWy[i] = i * 500 / n;
    colU[i] = (((i << 14) / n) * FA) >> 14;
  }
  for (int j = 0; j <= rows; j++) {
    rowY[j] = -16 + j * 2080 / rows;
    rowWx[j] = j * 700 / rows;
    rowWy[j] = j * 1700 / rows;
    rowV[j] = (((j << 14) / rows) * FB) >> 14;
  }
  const uint32_t c0 = clk[0] >> 22, c1 = clk[1] >> 22;
  for (int j = 0; j <= rows; j++) {
    for (int i = 0; i <= n; i++) {
      const int k = j * stride + i;
      const uint32_t hx = hash32(seed, i, j, 1), hy = hash32(seed, i, j, 2);
      const uint32_t h1 = hash32(seed, i, j, 3), h2 = hash32(seed, i, j, 4), h3 = hash32(seed, i, j, 6);
      int dx = 0, dy = 0;
      if (i > 0 && i < n) {
        const int wx = SIN[(c0 + (uint32_t)colWx[i] + (uint32_t)rowWx[j]) & 1023u];
        const int ix = SIN[(uint32_t)(clk[2 + (hx & 3u)] + hx) >> 22];
        dx = ((wx * aw) >> 14) + ((ix * ai) >> 14);
      }
      if (j > 0 && j < rows) {
        const int wy = SIN[(c1 + (uint32_t)colWy[i] + (uint32_t)rowWy[j]) & 1023u];
        const int iy = SIN[(uint32_t)(clk[2 + (hy & 3u)] + (hy >> 8)) >> 22];
        dy = ((wy * aw) >> 14) + ((iy * ai) >> 14);
      }
      nx[k] = colX[i] + dx;
      ny[k] = rowY[j] + dy;
      np[k] = colU[i] + rowV[j] + ((a1 * SIN[(uint32_t)(clk[7 + (h1 % 6u)] + h1) >> 22]) >> 14) + ((a2 * SIN[(uint32_t)(clk[13 + (h2 % 6u)] + h2) >> 22]) >> 14) + ((a3 * SIN[(uint32_t)(clk[19 + (h3 % 6u)] + h3) >> 22]) >> 14);
    }
  }

  // the shading: a patch squeezed below its rest area falls into shade, one stretched catches the light, and each node takes the mean of its patches
  const int nodes = stride * (rows + 1);
  for (int k = 0; k < nodes; k++) { nt[k] = 0; nc[k] = 0; }
  const int unit = (2 * (1056 / n) * (2080 / rows)) >> 8;
  for (int j = 0; j < rows; j++) {
    for (int i = 0; i < n; i++) {
      const int a = j * stride + i, b = a + 1, d = a + stride, c = d + 1;
      const int area2 = (nx[c] - nx[a]) * (ny[d] - ny[b]) - (nx[d] - nx[b]) * (ny[c] - ny[a]);
      int tn = (((area2 / unit) - 256) * tk) >> 8;
      tn = tn < -31 ? -31 : tn > 31 ? 31 : tn;
      if (tn > 0) tn = (tn * 5) >> 3;
      nt[a] += tn; nt[b] += tn; nt[c] += tn; nt[d] += tn;
      nc[a]++; nc[b]++; nc[c]++; nc[d]++;
    }
  }
  // each node also swings between light and shade on a clock of its own, which drapes the sheet like silk
  for (int j = 0; j <= rows; j++) {
    for (int i = 0; i <= n; i++) {
      const int k = j * stride + i;
      const uint32_t h4 = hash32(seed, i, j, 8);
      int sw = (20 * SIN[(uint32_t)(clk[7 + (h4 % 6u)] + h4) >> 22]) >> 14;
      if (sw > 0) sw = (sw * 5) >> 3;
      nt[k] = nt[k] / nc[k] + sw;
    }
  }

  memset(buf, 0, sizeof(buf));
  for (int j = 0; j < rows; j++) {
    for (int i = 0; i < n; i++) {
      const int a = j * stride + i, b = a + 1, d = a + stride, c = d + 1;
      const int pa = np[a], pb = np[b], pc = np[c], pd = np[d];
      const int ta = nt[a], tb = nt[b], tc = nt[c], td = nt[d];
      int facet = ((((int)(hash32(seed, i, j, 5) & 63u) - 38) * facetAmp) >> 5);
      if (facet > 0) facet = (facet * 5) >> 3;
      // two triangles, the diagonal alternating from patch to patch
      for (int half = 0; half < 2; half++) {
        int q0, q1, q2, s0, t0, s1, t1, s2, t2;
        if (((i + j) & 1) == 0) {
          if (half == 0) { q0 = a; q1 = b; q2 = c; s0 = 0; t0 = 0; s1 = 4096; t1 = 0; s2 = 4096; t2 = 4096; }
          else { q0 = a; q1 = c; q2 = d; s0 = 0; t0 = 0; s1 = 4096; t1 = 4096; s2 = 0; t2 = 4096; }
        } else if (half == 0) { q0 = b; q1 = c; q2 = d; s0 = 4096; t0 = 0; s1 = 4096; t1 = 4096; s2 = 0; t2 = 4096; }
        else { q0 = b; q1 = d; q2 = a; s0 = 4096; t0 = 0; s1 = 0; t1 = 4096; s2 = 0; t2 = 0; }
        v[0] = nx[q0]; v[1] = ny[q0]; v[2] = s0; v[3] = t0;
        v[4] = nx[q1]; v[5] = ny[q1]; v[6] = s1; v[7] = t1;
        v[8] = nx[q2]; v[9] = ny[q2]; v[10] = s2; v[11] = t2;
        const int area = (v[4] - v[0]) * (v[9] - v[1]) - (v[8] - v[0]) * (v[5] - v[1]);
        fillTri(pa, pb, pc, pd, ta, tb, tc, td, (area < 0 ? -31 : 0) + facet);
      }
    }
  }

  // a colour is worked out again only where an LED's index differs from the one before it; LEDs shaded as a pair share it
  const uint16_t* e = buf;
  int last = -1, r = 0, g = 0, b = 0;
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++, e++) {
      if (*e != last) {
        last = *e;
        const int idx = last & 1023, i3 = idx * 3, h = (last >> 10) - 32;
        r = lut[i3]; g = lut[i3 + 1]; b = lut[i3 + 2];
        // toward cream above zero, toward the shade below it; at zero k is 0 and the colour stays
        const uint8_t* tg = h > 0 ? CREAM : DEEP + (idx >> 2) * 3;
        const int k = (h < 0 ? -h : h) << 3;
        r += ((tg[0] - r) * k) >> 8;
        g += ((tg[1] - g) * k) >> 8;
        b += ((tg[2] - b) * k) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace MeshGradient
