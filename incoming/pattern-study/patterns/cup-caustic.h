// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cup Caustic
// Author:  patternflow-lab
// Lineage: the catacaustic of a circle, the nephroid for parallel light and the cardioid for a point on the circle (Huygens, about 1678; Tschirnhaus, about 1682, years from memory); the ray accumulation and the drawing original, pattern round 340
// Twin:    incoming/pattern-study/patterns/cup-caustic.js (the JavaScript is the source of truth)
//
// The device's copy of Cup Caustic, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Each frame is two passes and no libm. The first casts up to 319 rays:
// per ray one reflection (three multiplies and one 64-bit divide for the
// direction, one more divide for where the chord ends, one for the slope) and
// then a line walk of about 60 steps, each step five adds into a 16-bit buffer
// from a stripe table, so about 19,600 steps and 98,000 adds in the heaviest
// place. The second pass is one buffer read and one table read for the colour
// of each of the 8192 LEDs, and a read of the wall's profile besides for the
// ones near the rim, with the wall's radius squared read as the sum of a column
// table and a row table. setup() builds a 4096-step sine, an arc-cosine, a
// stripe table (4 widths, 4 slopes, 64 places, 5 LEDs), a 256-step colour
// table, a tone curve and the wall's profile, about 22 KB of statics, and
// allocates the one 17,952-byte buffer. The clocks are 32-bit integers that
// wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CupCaustic {
const char* NAME = "Cup Caustic";
const char* const KNOB_LABELS[4] = {"Mirror", "Source", "Rays", "Sway"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int SW = 68;       // the buffer has two LED of margin on every side
constexpr int SH = 132;
constexpr int CX = 8192;     // the cup's centre in Q8 LED
constexpr int CY = 16384;
constexpr int RQ = 14848;    // the circle's radius, 58 LED in Q8
constexpr int GK = 7000;
constexpr int NB = 192;
constexpr int FMIN = 14336;
constexpr int NCLK = 14;
const int32_t RATE[NCLK] = {33, 25, 20, 158, 97, 27, 21, 15, 143, 84, 113, 195, 46, 31};
const uint32_t PHASE0[NCLK] = {0x54520428u, 0x2801772au, 0x64f15193u, 0x617cb61fu, 0xe3f373c1u, 0xbd7b7fc8u, 0xc0cd5c58u, 0x8d79938bu, 0x5542b57cu, 0x603e4b22u, 0x8de3b238u, 0x7444e19fu, 0x085e08cau, 0xc85ecba2u};

// knobs, opening where the Lab opens them
float mirror = 0.0f;
float source = 2.0f;
float rays = 0.0f;
float sway = 0.06f;

int16_t SIN[4096];
int16_t ACOS[257];
int32_t UT[130];
uint8_t T5[4 * 4 * 64 * 5];
uint8_t LUT[256 * 3];
uint8_t TONE[1024];
uint8_t PRW[NB];
uint8_t PRA[NB];
uint8_t PRC[NB * 3];
uint8_t TL0[1024 * 3];
int32_t XT[FRAME_W];
int32_t YT[FRAME_H];
int32_t XH[FRAME_W];
int32_t YH[FRAME_H];
uint16_t* acc = nullptr;   // from PFMem, SW x SH

int mm = 0, srcQ = 512, nRays = 224, swQ = 61;
uint32_t clk[NCLK];

inline float smooth(float a, float b, float x) {
  const float t = x <= a ? 0.0f : (x >= b ? 1.0f : (x - a) / (b - a));
  return t * t * (3.0f - 2.0f * t);
}

void setup() {
  for (int i = 0; i < 4096; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 4096.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i <= 256; i++)
    ACOS[i] = (int16_t)PFMath::ifloor(acosf((float)i / 256.0f) * (4096.0f / TWO_PI) + 0.5f);
  for (int i = 0; i < 130; i++) {
    const float x = 4.0f - (float)i / 32.0f;
    UT[i] = PFMath::ifloor(4096.0f * powf((x < 0.0f ? 0.0f : x) / 4.0f, 1.5f) + 0.5f);
  }
  // a ray's soft cross-section, by how far the ray has gone, its slope and where it falls in a LED
  static const float SIGMA[4] = {0.75f, 0.85f, 1.0f, 1.15f};
  for (int cw = 0; cw < 4; cw++)
    for (int sb = 0; sb < 4; sb++) {
      const float slope = (float)sb * 0.25f + 0.125f;
      const float total = 96.0f * sqrtf(1.0f + slope * slope);
      for (int f = 0; f < 64; f++) {
        const float m = ((float)f + 0.5f) / 64.0f;
        float g[5];
        float sum = 0.0f;
        for (int j = 0; j < 5; j++) {
          const float d = (float)(j - 1) - 0.5f - m + 0.0f;
          g[j] = expf(-(d * d) / (2.0f * SIGMA[cw] * SIGMA[cw]));
          sum += g[j];
        }
        for (int j = 0; j < 5; j++) T5[((cw * 4 + sb) * 64 + f) * 5 + j] = (uint8_t)PFMath::ifloor(total * g[j] / sum + 0.5f);
      }
    }
  // coffee, copper, gold, white
  static const int S[6][4] = {{0, 30, 16, 9}, {40, 64, 30, 13}, {90, 150, 72, 26}, {150, 232, 138, 44}, {200, 255, 196, 92}, {255, 255, 246, 214}};
  for (int i = 0; i < 256; i++) {
    int s = 0;
    while (s < 4 && i > S[s + 1][0]) s++;
    for (int c = 0; c < 3; c++) LUT[i * 3 + c] = (uint8_t)(S[s][c + 1] + ((S[s + 1][c + 1] - S[s][c + 1]) * (i - S[s][0])) / (S[s + 1][0] - S[s][0]));
  }
  for (int i = 0; i < 1024; i++) TONE[i] = (uint8_t)PFMath::ifloor(255.0f * powf((float)i / 1023.0f, 1.0f) + 0.5f);
  // across the wall
  for (int i = 0; i < NB; i++) {
    const float rho = sqrtf((float)(FMIN + i * 64 + 32) / 16384.0f);
    const float d = (rho - 1.0f) * 58.0f;
    PRW[i] = (uint8_t)PFMath::ifloor(255.0f * smooth(-0.6f, 0.6f, d) + 0.5f);
    PRA[i] = (uint8_t)PFMath::ifloor(26.0f * expf((d < 0.0f ? d : 0.0f) / 2.5f) + 0.5f);
    static const float lip[3] = {238.0f, 222.0f, 194.0f};
    static const float lipOut[3] = {200.0f, 182.0f, 156.0f};
    static const float sau[3] = {118.0f, 96.0f, 78.0f};
    static const float sauFar[3] = {74.0f, 60.0f, 50.0f};
    for (int c = 0; c < 3; c++) {
      float v = lip[c] + (lipOut[c] - lip[c]) * smooth(0.5f, 3.4f, d);
      v += (sau[c] - v) * smooth(3.4f, 4.6f, d);
      v += (sauFar[c] - v) * smooth(5.0f, 22.0f, d);
      PRC[i * 3 + c] = (uint8_t)PFMath::ifloor(v + 0.5f);
    }
  }
  // inside the cup the wall's profile is its first bin: the colour of every stacked brightness there, in one read
  for (int i = 0; i < 1024; i++) {
    const int v = TONE[i] + PRA[0] > 255 ? 255 : TONE[i] + PRA[0];
    for (int c = 0; c < 3; c++) TL0[i * 3 + c] = LUT[v * 3 + c];
  }
  acc = (uint16_t*)PFMem::alloc((size_t)SW * SH * sizeof(uint16_t));
  for (int i = 0; i < NCLK; i++) clk[i] = PHASE0[i];
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mirror, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &source, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rays, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sway, -1.0f, 1.0f, 2.0f / 48.0f);
  mm = PFMath::ifloor(mirror * 1024.0f);
  srcQ = PFMath::ifloor(source * 256.0f);
  nRays = 224 + PFMath::ifloor(rays * (rays < 0.0f ? 160.0f : 95.0f));
  swQ = PFMath::ifloor(sway * 1024.0f);
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < NCLK; i++) clk[i] += us * (uint32_t)RATE[i];
}

// sine of an angle given in 1/4096 turns times 65536, interpolated, Q14
inline int sinI(int a) {
  const int i = (a >> 16) & 4095, f = (a >> 8) & 255;
  const int p = SIN[i], q = SIN[(i + 1) & 4095];
  return p + (((q - p) * f) >> 8);
}

// One run of a ray's steps along its major axis: the width class is fixed
// for the run, so the table row is too.
template <int IMAJ, int IMIN>
inline void run(int cnt, int& A, int dir, int& m, int ms, const uint8_t* tb, int bmax) {
  for (; cnt > 0; cnt--, A += dir, m += ms) {
    const int k = m >> 15;
    if ((unsigned)k < (unsigned)bmax) {
      const uint8_t* t = tb + ((m >> 9) & 63) * 5;
      uint16_t* p = acc + (k * IMIN + A * IMAJ + (2 * SW + 2));
      p[-2 * IMIN] += t[0];
      p[-IMIN] += t[1];
      p[0] += t[2];
      p[IMIN] += t[3];
      p[2 * IMIN] += t[4];
    }
  }
}

template <int IMAJ, int IMIN>
inline void walk(int A, int last, int dir, int m, int ms, int d, int sb, int bmax) {
  const int steps = (dir > 0 ? last - A : A - last) + 1;
  int s1 = (6144 - d + 255) >> 8, s2 = (12288 - d + 255) >> 8, s3 = (21504 - d + 255) >> 8;
  s1 = s1 < 0 ? 0 : s1 > steps ? steps : s1;
  s2 = s2 < s1 ? s1 : s2 > steps ? steps : s2;
  s3 = s3 < s2 ? s2 : s3 > steps ? steps : s3;
  run<IMAJ, IMIN>(s1, A, dir, m, ms, T5 + sb * 5, bmax);
  run<IMAJ, IMIN>(s2 - s1, A, dir, m, ms, T5 + (256 + sb) * 5, bmax);
  run<IMAJ, IMIN>(s3 - s2, A, dir, m, ms, T5 + (512 + sb) * 5, bmax);
  run<IMAJ, IMIN>(steps - s3, A, dir, m, ms, T5 + (768 + sb) * 5, bmax);
}

// One ray's line, its ends in Q8 LED, added into the buffer five LEDs wide,
// wider the farther the ray has gone from the wall.
inline void plot(int x0, int y0, int x1, int y1) {
  const bool xMajor = (x1 > x0 ? x1 - x0 : x0 - x1) >= (y1 > y0 ? y1 - y0 : y0 - y1);
  const int a0 = xMajor ? x0 : y0, a1 = xMajor ? x1 : y1;
  const int b0 = xMajor ? y0 : x0, b1 = xMajor ? y1 : x1;
  const int amax = xMajor ? FRAME_W : FRAME_H, bmax = xMajor ? FRAME_H : FRAME_W;
  const int span = a1 - a0;
  if ((span < 0 ? -span : span) < 16) return;
  int A = a0 >> 8, last = a1 >> 8, dir = 1;
  if (span < 0) {
    dir = -1;
    if (A > amax - 1) A = amax - 1;
    if (last < 0) last = 0;
    if (A < last) return;
  } else {
    if (A < 0) A = 0;
    if (last > amax - 1) last = amax - 1;
    if (A > last) return;
  }
  const int slope = (int)(((int64_t)(b1 - b0) * 32768) / span);
  const int ac = (A << 8) + 128;
  const int m = (b0 + (((ac - a0) * slope) >> 15)) * 128;
  const int aslope = slope < 0 ? -slope : slope;
  const int sb = (aslope >> 13) > 3 ? 3 * 64 : (aslope >> 13) * 64;
  const int d = ac > a0 ? ac - a0 : a0 - ac;
  if (xMajor) walk<1, SW>(A, last, dir, m, slope * dir, d, sb, bmax);
  else walk<SW, 1>(A, last, dir, m, slope * dir, d, sb, bmax);
}

// One lamp: n rays from the lit part of the wall. phi is the lamp's direction
// from the cup's centre in 1/4096 turns, u its R/d in Q12, a and b the wall's
// half-axes and ia and ib their reciprocals.
inline int lamp(int n, int phi, int u, int a, int b, int ia, int ib) {
  const int rho8 = (1 << 20) / u;
  const int cph = SIN[(phi + 1024) & 4095], sph = SIN[phi];
  const int Sx = CX + ((a * ((rho8 * cph) >> 14)) >> 8);
  const int Sy = CY + ((b * ((rho8 * sph) >> 14)) >> 8);
  const int acosU = ACOS[u >> 4];
  const int arc = 4096 - 2 * acosU;
  const int dth = (arc * 65536) / n;
  int th = ((phi + acosU) & 4095) * 65536 + (dth >> 1);
  for (int k = 0; k < n; k++, th += dth) {
    const int ca = sinI(th + (1024 << 16)), sa = sinI(th);
    const int px = CX + ((a * ca) >> 14), py = CY + ((b * sa) >> 14);
    const int nx = (b * ca) >> 14, ny = (a * sa) >> 14;
    int dx = px - Sx, dy = py - Sy;
    const int m = (dx < 0 ? -dx : dx) > (dy < 0 ? -dy : dy) ? (dx < 0 ? -dx : dx) : (dy < 0 ? -dy : dy);
    if (m < 512) continue;
    const int sh = 31 - __builtin_clz((unsigned)m) - 16;
    if (sh >= 0) { dx >>= sh; dy >>= sh; } else { dx *= 1 << -sh; dy *= 1 << -sh; }
    const int64_t dn = (int64_t)dx * nx + (int64_t)dy * ny;
    if (dn <= 0) continue;
    const int nn = nx * nx + ny * ny;
    const int64_t coef = (2 * dn * 16384) / nn;
    int rx = dx - (int)((coef * nx) >> 14), ry = dy - (int)((coef * ny) >> 14);
    const int m2 = (rx < 0 ? -rx : rx) > (ry < 0 ? -ry : ry) ? (rx < 0 ? -rx : rx) : (ry < 0 ? -ry : ry);
    if (m2 == 0) continue;
    const int s2 = 31 - __builtin_clz((unsigned)m2) - 13;
    if (s2 > 0) { rx >>= s2; ry >>= s2; }
    const int rnx = (rx * ia) >> 16, rny = (ry * ib) >> 16;
    const int numc = ca * rnx + sa * rny;
    if (numc >= 0) continue;
    const int den = rnx * rnx + rny * rny;
    const int t = (int)(((int64_t)(-numc) * 8192) / den);
    plot(px, py, px + ((rx * t) >> 12), py + ((ry * t) >> 12));
  }
  return arc;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!acc) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < SW * SH; i++) acc[i] = 0;

  // the wall: an ellipse of half-axes a and b, breathing
  const int z = mm;
  int fa = z >= 0 ? 4096 - ((z * 1147) >> 10) : 4096 + (((-z) * 615) >> 10);
  int fb = z >= 0 ? 4096 : 4096 + (((-z) * 246) >> 10);
  fa = (fa * (4096 + ((SIN[clk[10] >> 20] * 168) >> 14))) >> 12;
  fb = (fb * (4096 + ((SIN[clk[11] >> 20] * 168) >> 14))) >> 12;
  const int a = (RQ * fa) >> 12, b = (RQ * fb) >> 12;
  const int ia = (1 << 30) / a, ib = (1 << 30) / b;

  // two lamps, one each side of the cup: where each stands round it and its R/d
  int s[NCLK];
  for (int i = 0; i < 10; i++) s[i] = SIN[clk[i] >> 20];
  const int angQ = 400 + ((300 * (swQ + 1024)) >> 11);
  const int uAmp = 400 + ((800 * (1024 - swQ)) >> 11);
  const int phi1 = (1024 + (int)(clk[12] >> 20) + ((angQ * ((s[0] * 16 + s[1] * 10 + s[2] * 6) >> 5)) >> 14)) & 4095;
  const int phi2 = (3072 - (int)(clk[13] >> 20) + ((angQ * ((s[5] * 16 + s[6] * 10 + s[7] * 6) >> 5)) >> 14)) & 4095;
  const int ui = srcQ >> 3, uf = srcQ & 7;
  int u1 = UT[ui] + (((UT[ui + 1] - UT[ui]) * uf) >> 3);
  u1 += (uAmp * ((s[3] * 10 + s[4] * 6) >> 4)) >> 14;
  int j = 70 - (ui >> 1);
  j = j < 0 ? 0 : j;
  int u2 = UT[j] + ((uAmp * ((s[8] * 10 + s[9] * 6) >> 4)) >> 14);
  if (u1 < 0) u1 = -u1;
  if (u1 > 4096) u1 = 8192 - u1;
  if (u1 < 205) u1 = 205;
  if (u2 < 0) u2 = -u2;
  if (u2 > 4096) u2 = 8192 - u2;
  if (u2 < 205) u2 = 205;

  const int n1 = (nRays * 5) >> 3;
  const int arc1 = lamp(n1, phi1, u1, a, b, ia, ib);
  const int arc2 = lamp(nRays - n1, phi2, u2, a, b, ia, ib);

  // the wall's radius squared along each column and row, and the first lamp's side of it
  const int ccx = SIN[(phi1 + 1024) & 4095], ssx = SIN[phi1];
  for (int x = 0; x < FRAME_W; x++) {
    const int xn = ((((x << 8) + 128 - CX) * ia) >> 16);
    XT[x] = (xn * xn) >> 14;
    XH[x] = (xn * ccx) >> 14;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int yn = ((((y << 8) + 128 - CY) * ib) >> 16);
    YT[y] = (yn * yn) >> 14;
    YH[y] = (yn * ssx) >> 14;
  }

  const int G = (GK * (arc1 + arc2)) / (32 * nRays);
  for (int y = 0; y < FRAME_H; y++) {
    const int yt = YT[y] - FMIN, yh = YH[y];
    const uint16_t* row = acc + (y + 2) * SW + 2;
    for (int x = 0; x < FRAME_W; x++) {
      const int f = XT[x] + yt;
      int v = row[x];
      v = ((v > 8191 ? 8191 : v) * G) >> 12;
      if (v > 1023) v = 1023;
      if (f < 64) {
        const uint8_t* c = TL0 + v * 3;
        PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
        continue;
      }
      const int fbin = (f >> 6) > NB - 1 ? NB - 1 : (f >> 6);
      v = TONE[v] + PRA[fbin];
      if (v > 255) v = 255;
      int r = LUT[v * 3], g = LUT[v * 3 + 1], bl = LUT[v * 3 + 2];
      const int w = PRW[fbin];
      if (w) {
        int hl = XH[x] + yh;
        hl = hl < 0 ? 0 : hl > 16384 ? 16384 : hl;
        const int lm = 140 + ((hl * 116) >> 14);
        const int q = fbin * 3;
        r += ((((PRC[q] * lm) >> 8) - r) * w) >> 8;
        g += ((((PRC[q + 1] * lm) >> 8) - g) * w) >> 8;
        bl += ((((PRC[q + 2] * lm) >> 8) - bl) * w) >> 8;
      }
      PFCanvas::setPixel(x, y, r, g, bl);
    }
  }
  PFCanvas::present();
}
}  // namespace CupCaustic
