// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lenticular Print
// Author:  patternflow-lab
// Lineage: lenticular printing, the flip and animation cards and the 3D prints made by interlacing pictures under a sheet of cylindrical lenses (year from memory); the view model, the pictures and the drawing original, pattern round 348
// Twin:    incoming/pattern-study/patterns/lenticular-print.js (the JavaScript is the source of truth)
//
// The device's copy of Lenticular Print, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. After setup() everything is integer arithmetic on tables setup()
// builds: a 1024-step sine, two square-root ramps (exact below 1024, steps of
// 32 above), a 257-entry arctangent, eight 256-colour ramps and one ghost
// curve, about 15 KB, and the statics come to about 19 KB. A picture is looked
// up once for each lens and row, not for each LED, so at the widest pitch it
// runs 1024 times a frame and at the finest 4096, plus as many again for the
// neighbouring picture where the ghost reaches. A LED then costs a ghost
// weight, three blends and one seam gain with a tint. The libm runs in
// setup() only: 1024 sines and 257 arctangents. Nothing is allocated, and the
// clocks are 32-bit microsecond integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LenticularPrint {
const char* NAME = "Lenticular Print";
const char* const KNOB_LABELS[4] = {"Frames", "Pitch", "Sway", "Ghost"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPIC = 7;
constexpr int NCLK = 6;

// knobs, opening where the Lab opens them
float frames = 2.0f;
float pitchK = 2.0f;
float sway = 0.2f;
float ghost = 0.06f;

int16_t SIN[1024];     // Q14, 1024 steps a turn
uint16_t SQF[1024];    // sqrt(d2) in 1/32 LED, exact
uint16_t SQC[2048];    // the same in steps of 32 in d2
uint16_t ATAN[257];    // first octant arctangent of t/256, in 1/65536 of a turn
uint16_t RECIP[256];   // 65536 / n, so the ratio of two small numbers needs no division
uint8_t CL[384];       // clamp to 0..255, index value + 64
uint8_t COLT[8 * 256 * 3];
uint8_t GW[256];

const uint8_t SETS[6][5] = {{0, 0, 0, 0, 0}, {0, 0, 0, 0, 0}, {0, 1, 0, 0, 0}, {5, 1, 2, 0, 0}, {0, 6, 2, 3, 0}, {5, 6, 4, 3, 1}};
const uint16_t THK[4] = {588, 361, 218, 139};  // the sway: 7.3, 11.9, 19.7, 31 s
const uint16_t DRK[2] = {52, 34};              // the resting picture's drift: 83, 126 s
const uint16_t GRK[4] = {81, 61, 105, 137};    // the card's slopes, bow and skew breathing: 53, 70, 41, 31 s
const uint16_t PICK[NPIC * NCLK] = {
  113, 157, 83, 613, 47, 191,
  97, 71, 131, 307, 53, 173,
  127, 89, 61, 401, 43, 197,
  107, 73, 149, 347, 59, 167,
  101, 67, 139, 389, 37, 181,
  109, 79, 163, 233, 31, 199,
  103, 57, 151, 277, 29, 193,
};

constexpr int DOTGR = 6, DOTGG = 8, DOTGB = 40;
constexpr int DOTGROUND = (DOTGR << 16) | (DOTGG << 8) | DOTGB;

int F = 2, pitch = 0, nL = 0, S16 = 0, ghost16 = 0;
uint32_t thc[4] = {0x38f5c28fu, 0x451eb852u, 0x33333333u, 0x4ccccccdu};
uint32_t drc[2] = {0x13198a2eu, 0x03707344u};
uint32_t grc[4] = {0xa4093822u, 0x299f31d0u, 0x6a09e667u, 0xbb67ae85u};
uint32_t pc[NPIC * NCLK];
int P[NPIC * 16];
int PXL[64], GS[64], TR[64], TG[64], TB[64], RC[64];
uint8_t NE[64];
int AX[64], AY[128];

static int isqrt(uint32_t n) {
  uint32_t r = 0, bit = 1u << 30;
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
  return (int)r;
}

static inline int SQ(int d2) { return d2 < 1024 ? SQF[d2] : SQC[(d2 > 65535 ? 65535 : d2) >> 5]; }

static int angleOf(int dx, int dy) {
  const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  int a;
  if (ax == 0 && ay == 0) return 0;
  if (ay <= ax) a = ATAN[(ay * RECIP[ax]) >> 8];
  else a = 16384 - ATAN[(ax * RECIP[ay]) >> 8];
  if (dx < 0) a = 32768 - a;
  if (dy < 0) a = 65536 - a;
  return a & 0xffff;
}

// colour ramps, 256 entries each, integer lerps between stops {position, r, g, b}
static void grad(int tbl, const int (*stops)[4], int n) {
  for (int s = 0; s < n - 1; s++) {
    const int* a = stops[s];
    const int* b = stops[s + 1];
    for (int i = a[0]; i <= b[0]; i++)
      for (int c = 0; c < 3; c++) COLT[(tbl * 256 + i) * 3 + c] = (uint8_t)(a[1 + c] + ((b[1 + c] - a[1 + c]) * (i - a[0])) / (b[0] - a[0]));
  }
}

static inline int pack(int tbl, int i) {
  const int o = (tbl * 256 + i) * 3;
  return (COLT[o] << 16) | (COLT[o + 1] << 8) | COLT[o + 2];
}

static void setPitch(int p) {
  pitch = p;
  nL = (64 + p - 1) / p;
  for (int L = 0; L < nL; L++) PXL[L] = 2 * L * p + p - 1 - 63;
  for (int x = 0; x < 64; x++) {
    const int j = x % p;
    // the seam: a darkening gain (Q8) at a lens's left edge, and a fringe of tint that grows with the LED's own brightness,
    // cool on the left edge, warm on the right
    int gs = 256, tr = 0, tg = 0, tb = 0;
    if (p == 2) {
      if (j == 0) { tr = -16; tg = 4; tb = 44; } else { tr = 44; tg = 8; tb = -24; }
    } else if (j == 0) { gs = 205; tr = -12; tg = 8; tb = 54; } else if (j == p - 1) { tr = 50; tg = 14; tb = -26; }
    GS[x] = gs; TR[x] = tr; TG[x] = tg; TB[x] = tb;
    NE[x] = (gs == 256 && tr == 0 && tg == 0 && tb == 0) ? 1 : 0;
    // the lens edge ghosts wider: width factor 1 + |u|, as its reciprocal in Q8
    int u2 = 2 * j + 1 - p;
    u2 = u2 < 0 ? -u2 : u2;
    RC[x] = (256 * 2 * p) / (2 * p + u2);
  }
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 1024; i++) SQF[i] = (uint16_t)isqrt((uint32_t)i * 256u);
  for (int i = 0; i < 2048; i++) SQC[i] = (uint16_t)isqrt((uint32_t)i * 8192u + 4096u);
  for (int i = 0; i <= 256; i++)
    ATAN[i] = (uint16_t)PFMath::ifloor(atanf((float)i / 256.0f) * (65536.0f / TWO_PI) + 0.5f);
  {
    static const int g0[][4] = {{0, 9, 10, 69}, {26, 9, 10, 69}, {64, 233, 30, 140}, {96, 233, 30, 140}, {114, 255, 216, 20}, {142, 255, 216, 20}, {160, 233, 30, 140}, {192, 233, 30, 140}, {230, 9, 10, 69}, {255, 9, 10, 69}};
    grad(0, g0, 10);
    static const int g1[][4] = {{0, 6, 16, 31}, {28, 6, 16, 31}, {46, 0, 180, 166}, {98, 0, 180, 166}, {112, 255, 240, 200}, {124, 255, 240, 200}, {140, 255, 122, 20}, {206, 255, 122, 20}, {228, 6, 16, 31}, {255, 6, 16, 31}};
    grad(1, g1, 10);
    static const int g2[][4] = {{0, 36, 8, 96}, {120, 255, 78, 60}, {255, 255, 232, 190}};
    grad(2, g2, 3);
    static const int g3[][4] = {{0, 12, 52, 150}, {70, 14, 150, 235}, {170, 40, 215, 250}, {255, 235, 255, 255}};
    grad(3, g3, 4);
    static const int g4[][4] = {{0, 198, 244, 58}, {10, 198, 244, 58}, {26, 15, 168, 106}, {30, 15, 168, 106}, {34, 255, 61, 143}, {40, 255, 61, 143}, {48, 25, 6, 42}, {255, 25, 6, 42}};
    grad(4, g4, 8);
    static const int g5[][4] = {{0, 255, 155, 61}, {80, 220, 60, 110}, {170, 70, 20, 120}, {255, 7, 7, 58}};
    grad(5, g5, 4);
    static const int g6[][4] = {{0, 3, 30, 40}, {70, 12, 120, 130}, {170, 255, 196, 40}, {255, 255, 246, 200}};
    grad(6, g6, 4);
    static const int g7[][4] = {{0, 150, 16, 96}, {110, 240, 48, 128}, {220, 255, 150, 170}, {255, 255, 240, 230}};
    grad(7, g7, 4);
  }
  for (int i = 1; i < 256; i++) RECIP[i] = (uint16_t)(65536 / i > 65535 ? 65535 : 65536 / i);
  for (int i = 0; i < 384; i++) CL[i] = (uint8_t)(i < 64 ? 0 : i > 319 ? 255 : i - 64);
  for (int t = 0; t < 256; t++) GW[t] = (uint8_t)((255 - ((t * t * (765 - 2 * t)) / 65025)) >> 1);
  for (int i = 0; i < NPIC * NCLK; i++) pc[i] = (uint32_t)(i + 1) * 0x9e3779b1u;
}

static inline int sn(int k, int j) { return SIN[pc[k * NCLK + j] >> 22]; }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &frames, 2.0f, 5.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &pitchK, 2.0f, 8.0f, 6.0f / 48.0f);
  PFParams::apply(input, 2, &sway, 0.2f, 1.0f, 0.8f / 48.0f);
  PFParams::apply(input, 3, &ghost, 0.0f, 1.0f, 1.0f / 48.0f);
  int f = PFMath::ifloor(frames + 0.5f);
  F = f < 2 ? 2 : f > 5 ? 5 : f;
  int p = PFMath::ifloor(pitchK + 0.5f);
  p = p < 2 ? 2 : p > 8 ? 8 : p;
  S16 = (int)((0.07f + 0.25f * sway) * 65536.0f);
  ghost16 = (int)(ghost * 32768.0f);
  if (p != pitch) setPitch(p);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < 4; i++) thc[i] += us * THK[i];
  for (int i = 0; i < 2; i++) drc[i] += us * DRK[i];
  for (int i = 0; i < 4; i++) grc[i] += us * GRK[i];
  for (int i = 0; i < NPIC * NCLK; i++) pc[i] += us * PICK[i];

  {
    // 0 rings: centre, spacing, outward flow, squash
    const int b = 0;
    P[b] = (sn(0, 0) * 48) >> 14;
    P[b + 1] = (sn(0, 1) * 84) >> 14;
    P[b + 2] = 524288 / (4608 + ((sn(0, 2) * 1150) >> 14));
    P[b + 3] = (int)(pc[3] >> 16);
    P[b + 4] = 256 + ((sn(0, 4) * 90) >> 14);
  }
  {
    // 1 stripes: direction, spacing, slide, bend
    const int b = 16;
    const int a = (110 + ((sn(1, 0) * 90) >> 14)) & 1023;
    P[b] = SIN[(a + 256) & 1023];
    P[b + 1] = SIN[a];
    P[b + 2] = 8388608 / (9216 + ((sn(1, 1) * 2400) >> 14));
    P[b + 3] = (int)(pc[1 * NCLK + 3] >> 16) + ((sn(1, 2) * 8000) >> 14);
    P[b + 4] = (sn(1, 4) * 48) >> 14;
  }
  {
    // 2 starburst: centre, ray width, spin
    const int b = 32;
    P[b] = (sn(2, 0) * 26) >> 14;
    P[b + 1] = (sn(2, 1) * 46) >> 14;
    P[b + 2] = 100 + ((sn(2, 2) * 40) >> 14);
    P[b + 3] = (int)(pc[2 * NCLK + 3] >> 16);
  }
  {
    // 3 dots: grid offset, size wave phase, breathing
    const int b = 48;
    P[b] = (sn(3, 0) * 32) >> 14;
    P[b + 1] = (sn(3, 1) * 64) >> 14;
    P[b + 2] = (int)(pc[3 * NCLK + 3] >> 22);
    P[b + 3] = 16384 + sn(3, 2);
  }
  {
    // 4 wave band: flow phases, drift of the centre line
    const int b = 64;
    P[b] = (int)(pc[4 * NCLK + 3] >> 22);
    P[b + 1] = (int)(pc[4 * NCLK + 0] >> 22);
    P[b + 2] = (sn(4, 2) * 40) >> 14;
    P[b + 3] = (sn(4, 1) * 20) >> 14;
  }
  {
    // 5 depth: far glow centre, mid ring centre and flow, three discs
    static const int dx0[3] = {-30, 26, -18}, dy0[3] = {-70, 8, 82}, dr[3] = {22, 17, 13};
    const int b = 80;
    P[b] = (sn(5, 0) * 24) >> 14;
    P[b + 1] = ((sn(5, 1) * 40) >> 14) - 20;
    P[b + 2] = (sn(5, 2) * 20) >> 14;
    P[b + 3] = (sn(5, 4) * 30) >> 14;
    P[b + 4] = (int)(pc[5 * NCLK + 3] >> 16);
    for (int i = 0; i < 3; i++) {
      const int o = (int)(pc[5 * NCLK + (i == 0 ? 0 : i == 1 ? 1 : 5)] >> 22) + i * 341;
      P[b + 5 + i * 3] = dx0[i] + ((SIN[o & 1023] * 16) >> 14);
      P[b + 6 + i * 3] = dy0[i] + ((SIN[(o + 256) & 1023] * 20) >> 14);
      P[b + 7 + i * 3] = dr[i] * 16;
    }
  }
  {
    // 6 pulsing rings: centre, phase drift
    const int b = 96;
    P[b] = (sn(6, 0) * 16) >> 14;
    P[b + 1] = (sn(6, 1) * 30) >> 14;
    P[b + 2] = (int)(pc[6 * NCLK + 3] >> 16);
  }
}

// ---- the pictures: each takes a lens's middle (half LED from the card centre), the row and the unwrapped angle

static inline int pic0(int PX, int PY) {
  const int dx = PX - P[0], dy = PY - P[1];
  const int u = (SQ(dx * dx + ((dy * dy * P[4]) >> 8)) * P[2] - P[3]) & 0xffff;
  return pack(0, u >> 8);
}

static inline int pic1(int PX, int PY) {
  const int u = ((((((PX * P[16] + PY * P[17]) >> 6) * P[18]) >> 8) + P[19] + ((PX * PY) >> 4) * P[20]) & 0xffff);
  return pack(1, u >> 8);
}

static inline int pic2(int PX, int PY) {
  const int dx = PX - P[32], dy = PY - P[33];
  const int rq = SQ(dx * dx + dy * dy);
  const int a = angleOf(dx, dy);
  const int u = (a * 12 + P[35]) & 0xffff;
  const int tri = u < 32768 ? u >> 7 : (65535 - u) >> 7;
  int ray = (tri - P[34]) * 5;
  ray = ray < 0 ? 0 : ray > 255 ? 255 : ray;
  int rw = (rq - 448) >> 1;
  rw = rw < 0 ? 0 : rw > 255 ? 255 : rw;
  int fall = 255 - (rq >> 3);
  fall = fall < 0 ? 0 : fall;
  int v = (((ray * rw) >> 8) * (150 + ((105 * fall) >> 8))) >> 8;
  int core = (352 - rq) * 4;
  core = core < 0 ? 0 : core > 255 ? 255 : core;
  if (core > v) v = core;
  return pack(2, v);
}

static inline int pic3(int PX, int PY) {
  const int u = PX - P[48], v = PY - P[49];
  const int j = (v + 16) >> 5;
  const int xs = u + 16 * (j & 1);
  const int i = (xs + 16) >> 5;
  const int cu = xs - i * 32, cv = v - j * 32;
  const int w = (i * 170 + j * 110 + P[50]) & 1023;
  const int R = (8 + ((7 * (16384 + SIN[w])) >> 15)) * 16 + ((P[51] - 16384) >> 8);
  int a = (R - SQF[cu * cu + cv * cv]) * 8;
  if (a <= 0) return DOTGROUND;
  a = a > 255 ? 255 : a;
  const int hx = cu + (R >> 6) + 1, hy = cv + (R >> 6) + 1;
  int sh = 255 - ((SQF[hx * hx + hy * hy] * 200) / R);
  sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
  const int k = (3 * 256 + sh) * 3;
  const int r = DOTGR + (((COLT[k] - DOTGR) * a) >> 8), g = DOTGG + (((COLT[k + 1] - DOTGG) * a) >> 8), b = DOTGB + (((COLT[k + 2] - DOTGB) * a) >> 8);
  return (r << 16) | (g << 8) | b;
}

static inline int pic4(int PX, int PY) {
  const int y0 = P[66] + ((SIN[(PX * 7 + P[64]) & 1023] * 36) >> 14) + ((SIN[(PX * 11 + P[65] * 3 + 200) & 1023] * 14) >> 14);
  int d = ((PY - y0 + 252) % 168) - 84;
  d = d < 0 ? -d : d;
  d = d > 255 ? 255 : d;
  return pack(4, d);
}

static int pic5(int PX, int PY, int ang) {
  const int b = 80;
  int dx = PX - P[b] + ((ang * 8) >> 16), dy = PY - P[b + 1];
  int o = SQ(dx * dx + dy * dy) >> 3;
  o = o > 255 ? 255 : o;
  int r = COLT[(5 * 256 + o) * 3], g = COLT[(5 * 256 + o) * 3 + 1], bl = COLT[(5 * 256 + o) * 3 + 2];
  dx = PX - P[b + 2] - ((ang * 6) >> 16);
  dy = PY - P[b + 3];
  const int u = ((SQ(dx * dx + dy * dy) * 85 - P[b + 4]) & 0xffff) >> 8;
  const int tri = u < 128 ? u * 2 : 510 - u * 2;
  int al = (tri - 180) * 7;
  al = al < 0 ? 0 : al > 255 ? 255 : al;
  al = (al * 230) >> 8;
  r += ((20 - r) * al) >> 8;
  g += ((205 - g) * al) >> 8;
  bl += ((180 - bl) * al) >> 8;
  for (int i = 0; i < 3; i++) {
    const int cx = P[b + 5 + i * 3] + ((ang * 30) >> 16), cy = P[b + 6 + i * 3], Rq = P[b + 7 + i * 3];
    dx = PX - cx;
    dy = PY - cy;
    if (dx < -22 || dx > 29 || dy < -22 || dy > 31) continue;  // outside the disc and its shadow
    const int sx = dx - 7, sy = dy - 9;
    const int sd = sx * sx + sy * sy;
    if (sd < 900) {
      int sa = (Rq - SQ(sd)) * 4;
      sa = sa < 0 ? 0 : sa > 150 ? 150 : sa;
      r -= (r * sa) >> 8;
      g -= (g * sa) >> 8;
      bl -= (bl * sa) >> 8;
    }
    const int d2 = dx * dx + dy * dy;
    if (d2 > 600) continue;
    const int rq = SQ(d2);
    int a = (Rq - rq) * 8;
    if (a <= 0) continue;
    a = a > 255 ? 255 : a;
    const int hx = dx + (Rq >> 6), hy = dy + (Rq >> 6);
    const int hq = SQ(hx * hx + hy * hy);
    int sh = 255 - ((hq * 150) / Rq);
    sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
    const int k = (7 * 256 + sh) * 3;
    r += ((COLT[k] - r) * a) >> 8;
    g += ((COLT[k + 1] - g) * a) >> 8;
    bl += ((COLT[k + 2] - bl) * a) >> 8;
  }
  return (r << 16) | (g << 8) | bl;
}

static int pic6(int PX, int PY, int ang) {
  const int dx = PX - P[96], dy = PY - P[97];
  const int rq = SQ(dx * dx + dy * dy);
  int v = 0;
  for (int j = 0; j < 3; j++) {
    const int u = (ang * 2 + P[98] + j * 21845) & 0xffff;
    const int R = 320 + ((u * 1900) >> 16);
    int d = rq - R;
    d = d < 0 ? -d : d;
    int r = (175 - d) * 2;
    r = r < 0 ? 0 : r > 255 ? 255 : r;
    r = (r * SIN[u >> 7]) >> 14;
    if (r > v) v = r;
  }
  return pack(6, v);
}

static inline int evalPic(int k, int PX, int PY, int ang) {
  switch (k) {
    case 0: return pic0(PX, PY);
    case 1: return pic1(PX, PY);
    case 2: return pic2(PX, PY);
    case 3: return pic3(PX, PY);
    case 4: return pic4(PX, PY);
    case 5: return pic5(PX, PY, ang);
    default: return pic6(PX, PY, ang);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (pitch == 0) {
    PFCanvas::present();
    return;
  }
  const int p = pitch;
  const uint8_t* set = SETS[F];

  // the viewing angle (Q16 turns, signed), swaying about a slowly drifting rest
  static const int amp[4] = {256, 205, 154, 115};
  int th = ((SIN[drc[0] >> 22] * 29491) >> 14) + ((SIN[drc[1] >> 22] * 19661) >> 14);
  for (int i = 0; i < 4; i++) th += (SIN[thc[i] >> 22] * ((S16 * amp[i]) >> 8)) >> 14;
  // the angle's slope across the card, breathing
  const int gx = 215 + ((SIN[grc[0] >> 22] * 70) >> 14);
  const int gy = 22 + ((SIN[grc[1] >> 22] * 50) >> 14);
  const int bow = 3 + ((SIN[grc[2] >> 22] * 2) >> 14);
  const int skew = 2 + ((SIN[grc[3] >> 22] * 2) >> 14);
  for (int L = 0; L < nL; L++) {
    const int PX = PXL[L];
    AX[L] = PX * gx + ((PX * PX * bow) >> 2);
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int PY = 2 * y - 127;
    AY[y] = PY * gy + ((PY * PY) >> 3);
  }
  // ghost width in Q16 of a slot's phase: 0 to half a slot
  const int w16 = ghost16;
  const int winv = w16 > 0 ? 16777216 / w16 : 0;
  // beyond this distance from a seam not even the widest-ghosting LED of a lens (|u| up to (p-1)/2p) takes any of the neighbour
  const int wlim = w16 + (w16 * (p - 1)) / (2 * p);

  for (int y = 0; y < FRAME_H; y++) {
    const int PY = 2 * y - 127;
    const int ay = th + AY[y];
    for (int L = 0; L < nL; L++) {
      const int PX = PXL[L];
      const int ang = ay + AX[L] + ((PX * PY * skew) >> 2);
      const int ph = (ang & 0xffff) * F;
      const int idx = ph >> 16;
      const int s = ph & 0xffff;
      const int c0 = evalPic(set[idx], PX, PY, ang);
      const int r0 = c0 >> 16, g0 = (c0 >> 8) & 255, b0 = c0 & 255;
      const bool lo = s < 32768;
      const int dist = lo ? s : 65536 - s;
      int c1 = 0, tc = 9999;
      if (w16 > 0 && dist < wlim) {
        tc = (dist * winv) >> 16;  // distance over the ghost width, Q8
        const int n = lo ? (idx == 0 ? F - 1 : idx - 1) : (idx == F - 1 ? 0 : idx + 1);
        c1 = evalPic(set[n], PX, PY, ang);
      }
      const int x0 = L * p, x1 = x0 + p > FRAME_W ? FRAME_W : x0 + p;
      if (tc >= 384) {
        // no ghost here: the same colour under every LED of the lens, the seam and its fringe on top
        const int m0 = r0 > g0 ? (r0 > b0 ? r0 : b0) : (g0 > b0 ? g0 : b0);
        for (int x = x0; x < x1; x++) {
          if (NE[x]) {
            PFCanvas::setPixel(x, y, (uint8_t)r0, (uint8_t)g0, (uint8_t)b0);
          } else {
            const int gs = GS[x];
            PFCanvas::setPixel(x, y, CL[((r0 * gs) >> 8) + ((TR[x] * m0) >> 8) + 64], CL[((g0 * gs) >> 8) + ((TG[x] * m0) >> 8) + 64], CL[((b0 * gs) >> 8) + ((TB[x] * m0) >> 8) + 64]);
          }
        }
      } else {
        for (int x = x0; x < x1; x++) {
          int r = r0, g = g0, b = b0;
          const int t = (tc * RC[x]) >> 8;
          if (t < 256) {
            const int wn = GW[t];
            r += (((c1 >> 16) - r) * wn) >> 8;
            g += ((((c1 >> 8) & 255) - g) * wn) >> 8;
            b += (((c1 & 255) - b) * wn) >> 8;
          }
          if (NE[x]) {
            PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
          } else {
            const int gs = GS[x];
            const int m = r > g ? (r > b ? r : b) : (g > b ? g : b);
            PFCanvas::setPixel(x, y, CL[((r * gs) >> 8) + ((TR[x] * m) >> 8) + 64], CL[((g * gs) >> 8) + ((TG[x] * m) >> 8) + 64], CL[((b * gs) >> 8) + ((TB[x] * m) >> 8) + 64]);
          }
        }
      }
    }
  }
  PFCanvas::present();
}
}  // namespace LenticularPrint
