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
// 32 above), a 257-entry arctangent, eight 256-colour ramps, the starburst's
// profile by radius, the wave band's distance to its edge, the depth rings'
// opacity and one ghost curve. The statics come to 28.6 KB. A picture is
// looked up once for each lens and row, not for each LED, so at the widest
// pitch it runs 1024 times a frame and at the finest 4096, plus the
// neighbouring picture's where the ghost reaches, one row in two. What a lens
// alone or a row alone decides, a distance squared or the rows a disc covers,
// is worked out once a frame, and the card is drawn a lens at a time, down its
// rows, so a column of the panel is written in order. Pitch 2, the opening,
// has a path of its own with its fringe in place as constants. The libm runs
// in setup() only: 1024 sines and 257 arctangents. Nothing is allocated, and
// the clocks are 32-bit microsecond integers that wrap by themselves.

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
uint16_t SQC[2560];    // the same in steps of 32 in d2, up to 81919
uint16_t ATAN[257];    // first octant arctangent of t/256, in 1/65536 of a turn
uint16_t RECIP[256];   // 65536 / n, so the ratio of two small numbers needs no division
uint8_t CL[384];       // clamp to 0..255, index value + 64
uint32_t COLP[8 * 256];  // the eight colour ramps, packed 0xRRGGBB
uint16_t STAR[1024];     // the starburst's profile by radius: core in the high byte, ray strength in the low
uint8_t DT[512];         // the wave band's distance to its edge, by row against the band's centre line
uint8_t ALP[256];        // the depth scene's ring opacity by phase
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

constexpr int SEAM2_L[3] = {-16, 4, 44}, SEAM2_R[3] = {44, 8, -24};  // pitch 2: the fringe on the left and on the right LED
constexpr int SEAM_GL = 205, SEAM_TL[3] = {-12, 8, 54}, SEAM_TR[3] = {50, 14, -26};  // wider: the left LED's darkening and fringe, the right LED's fringe

int F = 2, pitch = 0, nL = 0, S16 = 0, ghost16 = 0;
uint32_t thc[4] = {0x38f5c28fu, 0x451eb852u, 0x33333333u, 0x4ccccccdu};
uint32_t drc[2] = {0x13198a2eu, 0x03707344u};
uint32_t grc[4] = {0xa4093822u, 0x299f31d0u, 0x6a09e667u, 0xbb67ae85u};
uint32_t pc[NPIC * NCLK];
int P[NPIC * 16];
int PXL[64], GS[8], TR[8], TG[8], TB[8], RC[8];
int LT[NPIC][8];  // each picture's terms for the lens being drawn
uint16_t R0[128], R5a[128], R5b[128], R6[128];  // each picture's terms for a row
int R1[128];
uint16_t R2[128 * 4];
int16_t R3[128 * 4];
uint8_t R5m[128];
uint8_t NE[8];
int AY[128];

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

static inline int SQ(int d2) { return d2 < 1024 ? SQF[d2] : SQC[d2 >> 5]; }  // the pictures keep d2 under 81920

// colour ramps, 256 entries each, integer lerps between stops {position, r, g, b}
static void grad(int tbl, const int (*stops)[4], int n) {
  for (int s = 0; s < n - 1; s++) {
    const int* a = stops[s];
    const int* b = stops[s + 1];
    for (int i = a[0]; i <= b[0]; i++) {
      int c[3];
      for (int k = 0; k < 3; k++) c[k] = a[1 + k] + ((b[1 + k] - a[1 + k]) * (i - a[0])) / (b[0] - a[0]);
      COLP[tbl * 256 + i] = ((uint32_t)c[0] << 16) | ((uint32_t)c[1] << 8) | (uint32_t)c[2];
    }
  }
}

static void setPitch(int p) {
  pitch = p;
  nL = (64 + p - 1) / p;
  for (int L = 0; L < nL; L++) PXL[L] = 2 * L * p + p - 1 - 63;
  for (int j = 0; j < p; j++) {
    // the seam: a darkening gain (Q8) at a lens's left edge, and a fringe of tint that grows with the LED's own brightness,
    // cool on the left edge, warm on the right
    int gs = 256, tr = 0, tg = 0, tb = 0;
    if (p == 2) {
      if (j == 0) { tr = SEAM2_L[0]; tg = SEAM2_L[1]; tb = SEAM2_L[2]; } else { tr = SEAM2_R[0]; tg = SEAM2_R[1]; tb = SEAM2_R[2]; }
    } else if (j == 0) { gs = SEAM_GL; tr = SEAM_TL[0]; tg = SEAM_TL[1]; tb = SEAM_TL[2]; } else if (j == p - 1) { tr = SEAM_TR[0]; tg = SEAM_TR[1]; tb = SEAM_TR[2]; }
    GS[j] = gs; TR[j] = tr; TG[j] = tg; TB[j] = tb;
    NE[j] = (gs == 256 && tr == 0 && tg == 0 && tb == 0) ? 1 : 0;
    // the lens edge ghosts wider: width factor 1 + |u|, as its reciprocal in Q8; LED j and LED p-1-j share it
    int u2 = 2 * j + 1 - p;
    u2 = u2 < 0 ? -u2 : u2;
    RC[j] = (256 * 2 * p) / (2 * p + u2);
  }
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  // sinf rounds seven of the 1024 entries the other way from the JavaScript's Math.sin: set them to its values
  static const int16_t FIXI[7] = {407, 505, 519, 654, 882, 919, 1017};
  static const int16_t FIXV[7] = {9841, 704, -704, -12537, -12537, -9841, -704};
  for (int k = 0; k < 7; k++) SIN[FIXI[k]] = FIXV[k];
  for (int i = 0; i < 1024; i++) SQF[i] = (uint16_t)isqrt((uint32_t)i * 256u);
  for (int i = 0; i < 2560; i++) SQC[i] = (uint16_t)isqrt((uint32_t)i * 8192u + 4096u);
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
  for (int i = 0; i < 1024; i++) {
    // the starburst by radius q (1/16 half LED, two to an entry): the rays grow from 448 to 958 and weaken slowly, a cream core inside 352
    const int q = i * 2;
    int rw = (q - 448) >> 1;
    rw = rw < 0 ? 0 : rw > 255 ? 255 : rw;
    int fall = 255 - (q >> 3);
    fall = fall < 0 ? 0 : fall;
    const int rf = (rw * (150 + ((105 * fall) >> 8))) >> 8;
    int core = (352 - q) * 4;
    core = core < 0 ? 0 : core > 255 ? 255 : core;
    STAR[i] = (uint16_t)((core << 8) | rf);
  }
  for (int i = 0; i < 512; i++) {
    const int d = (i % 168) - 84;
    DT[i] = (uint8_t)(d < 0 ? -d : d);
  }
  for (int u = 0; u < 256; u++) {
    const int tri = u < 128 ? u * 2 : 510 - u * 2;
    int al = (tri - 180) * 7;
    al = al < 0 ? 0 : al > 255 ? 255 : al;
    ALP[u] = (uint8_t)((al * 230) >> 8);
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
  ghost16 = (int)(ghost * 24576.0f);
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
    P[b + 5] = (P[b] * P[b + 2]) >> 4;      // the phase a half LED across, in 1/1024 of 1/65536 turn
    P[b + 6] = (P[b + 1] * P[b + 2]) >> 4;  // and a half LED down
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
    P[b + 4] = 128 + ((sn(3, 2)) >> 8);  // a dot's radius before its wave, in 1/16 half LED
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

// ---- the pictures. Each takes the row, and some the unwrapped angle. What depends on the lens alone (LT) or the row alone (R*)
// is worked out once a frame, not once a LED.

static void lensTerms(int k, int PX) {
  int* t = LT[k];
  switch (k) {
    case 0: {
      const int dx = PX - P[0];
      t[0] = dx * dx;
      break;
    }
    case 1:
      t[0] = PX * P[21];
      t[1] = PX * P[20];
      break;
    case 2: {
      const int dx = PX - P[32], ax = dx < 0 ? -dx : dx;
      t[0] = dx * dx;
      t[1] = ax;
      t[2] = RECIP[ax];
      t[3] = dx < 0;
      break;
    }
    case 3: {
      const int u = PX - P[48];
      for (int par = 0; par < 2; par++) {
        const int xs = u + 16 * par, i = (xs + 16) >> 5, cu = xs - i * 32;
        t[par * 4] = i * 170;
        t[par * 4 + 1] = cu;
        t[par * 4 + 2] = cu * cu;
      }
      break;
    }
    case 4: {
      const int y0 = P[66] + ((SIN[(PX * 7 + P[64]) & 1023] * 36) >> 14) + ((SIN[(PX * 11 + P[65] * 3 + 200) & 1023] * 14) >> 14);
      t[0] = 252 - y0;
      break;
    }
    case 5:
      t[0] = PX - P[80];
      t[1] = PX - P[82];
      for (int i = 0; i < 3; i++) t[2 + i] = PX - P[85 + i * 3];
      break;
    default: {
      const int dx = PX - P[96];
      t[0] = dx * dx;
      break;
    }
  }
}

static void rowTerms(int k) {
  for (int y = 0; y < FRAME_H; y++) {
    const int PY = 2 * y - 127;
    switch (k) {
      case 0: {
        const int dy = PY - P[1];
        R0[y] = (uint16_t)((dy * dy * P[4]) >> 8);
        break;
      }
      case 1:
        R1[y] = PY * P[22];
        break;
      case 2: {
        const int dy = PY - P[33], ay = dy < 0 ? -dy : dy;
        uint16_t* r = R2 + y * 4;
        r[0] = (uint16_t)(dy * dy);
        r[1] = (uint16_t)ay;
        r[2] = RECIP[ay];
        r[3] = dy < 0;
        break;
      }
      case 3: {
        const int v = PY - P[49], j = (v + 16) >> 5, cv = v - j * 32;
        int16_t* r = R3 + y * 4;
        r[0] = (int16_t)cv;
        r[1] = (int16_t)(cv * cv);
        r[2] = (int16_t)(j * 110 + P[50]);
        r[3] = (int16_t)(j & 1);
        break;
      }
      case 5: {
        int dy = PY - P[81];
        R5a[y] = (uint16_t)(dy * dy);
        dy = PY - P[83];
        R5b[y] = (uint16_t)(dy * dy);
        int m = 0;
        for (int i = 0; i < 3; i++) {
          dy = PY - P[86 + i * 3];
          if (dy >= -22 && dy <= 31) m |= 1 << i;  // the disc and its shadow reach this row
        }
        R5m[y] = (uint8_t)m;
        break;
      }
      case 6: {
        const int dy = PY - P[97];
        R6[y] = (uint16_t)(dy * dy);
        break;
      }
      default:
        break;
    }
  }
}

static inline int pic0(int y) {
  const int u = (SQ(LT[0][0] + R0[y]) * P[2] - P[3]) & 0xffff;
  return (int)COLP[u >> 8];
}

static inline int pic1(int y, int PY) {
  const int u = ((((LT[1][0] + R1[y]) >> 10) + P[19] + ((LT[1][1] * PY) >> 4)) & 0xffff);
  return (int)COLP[256 + (u >> 8)];
}

static inline int pic2(int y) {
  const int* l = LT[2];
  const uint16_t* r = R2 + y * 4;
  const int rq = SQ(l[0] + r[0]);
  // the angle, times 12: a quadrant sign and an octant fold take 12 of it out mod a turn
  const int ax = l[1], ay = r[1];
  const int t = ay <= ax ? ATAN[(ay * l[2]) >> 8] : -ATAN[(ax * r[2]) >> 8];
  const int u = (((l[3] ^ r[3]) ? -12 : 12) * t + P[35]) & 0xffff;
  const int h = u >> 7;
  const int tri = h < 256 ? h : 511 - h;
  int ray = (tri - P[34]) * 5;
  ray = ray < 0 ? 0 : ray > 255 ? 255 : ray;
  const int e = STAR[rq > 2046 ? 1023 : rq >> 1];
  int v = (ray * (e & 255)) >> 8;
  if ((e >> 8) > v) v = e >> 8;
  return (int)COLP[512 + v];
}

static inline int pic3(int y) {
  const int* q = LT[3] + (R3[y * 4 + 3] << 2);
  const int16_t* r = R3 + y * 4;
  const int w = (q[0] + r[2]) & 1023;
  const int R = ((7 * (16384 + SIN[w])) >> 15) * 16 + P[52];
  int a = (R - SQF[q[2] + r[1]]) * 8;
  if (a <= 0) return DOTGROUND;
  // a highlight a third of the radius up and to the left; the division by R is a reciprocal of half of it
  const int s = (R >> 6) + 1;
  const int hx = q[1] + s, hy = r[0] + s;
  int sh = 255 - ((SQF[hx * hx + hy * hy] * 200 * RECIP[R >> 1]) >> 17);
  sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
  const uint32_t c = COLP[768 + sh];
  if (a >= 256) return (int)c;  // inside the dot's rim, the shade as it is
  const int rr = DOTGR + ((((int)(c >> 16) - DOTGR) * a) >> 8), gg = DOTGG + ((((int)((c >> 8) & 255) - DOTGG) * a) >> 8), bb = DOTGB + ((((int)(c & 255) - DOTGB) * a) >> 8);
  return (rr << 16) | (gg << 8) | bb;
}

static inline int pic4(int y, int PY) {
  (void)y;
  return (int)COLP[1024 + DT[PY + LT[4][0]]];
}

// one front disc and its shadow on what is behind: dx, dy from its centre
static inline void disc(int i, int dx, int dy, int& r, int& g, int& bl) {
  static const int RQ[3] = {352, 272, 208};
  static const int RR[3] = {27927, 36141, 47261};  // 150 * 65536 / RQ
  const int Rq = RQ[i];
  const int sx = dx - 7, sy = dy - 9;
  const int sd = sx * sx + sy * sy;
  if (sd < 900) {
    int sa = (Rq - SQF[sd]) * 4;
    sa = sa < 0 ? 0 : sa > 150 ? 150 : sa;
    r -= (r * sa) >> 8;
    g -= (g * sa) >> 8;
    bl -= (bl * sa) >> 8;
  }
  const int d2 = dx * dx + dy * dy;
  if (d2 > 600) return;
  const int a = (Rq - SQF[d2]) * 8;
  if (a <= 0) return;
  const int hx = dx + (Rq >> 6), hy = dy + (Rq >> 6);
  int sh = 255 - ((SQ(hx * hx + hy * hy) * RR[i]) >> 16);
  sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
  const uint32_t c = COLP[1792 + sh];
  if (a >= 256) {  // inside the disc's rim, the shade as it is
    r = (int)(c >> 16);
    g = (int)((c >> 8) & 255);
    bl = (int)(c & 255);
    return;
  }
  r += (((int)(c >> 16) - r) * a) >> 8;
  g += (((int)((c >> 8) & 255) - g) * a) >> 8;
  bl += (((int)(c & 255) - bl) * a) >> 8;
}

static inline int pic5(int y, int PY, int ang) {
  const int* l = LT[5];
  // far glow
  int dx = l[0] + ((ang * 8) >> 16);
  const int gd = dx * dx + R5a[y];
  const int o = gd >= 16256 ? 255 : SQ(gd) >> 3;  // 255 from a radius of 127 half LEDs out
  const uint32_t c = COLP[1280 + o];
  int r = (int)(c >> 16), g = (int)((c >> 8) & 255), bl = (int)(c & 255);
  // mid rings, 24 LEDs apart
  dx = l[1] - ((ang * 6) >> 16);
  const int al = ALP[((SQ(dx * dx + R5b[y]) * 85 - P[84]) & 0xffff) >> 8];
  r += ((20 - r) * al) >> 8;
  g += ((205 - g) * al) >> 8;
  bl += ((180 - bl) * al) >> 8;
  // discs in front, on the rows they reach
  const int m = R5m[y];
  if (m) {
    const int ps = (ang * 30) >> 16;
    if (m & 1) {
      dx = l[2] - ps;
      if (dx >= -22 && dx <= 29) disc(0, dx, PY - P[86], r, g, bl);  // else outside the disc and its shadow
    }
    if (m & 2) {
      dx = l[3] - ps;
      if (dx >= -22 && dx <= 29) disc(1, dx, PY - P[89], r, g, bl);
    }
    if (m & 4) {
      dx = l[4] - ps;
      if (dx >= -22 && dx <= 29) disc(2, dx, PY - P[92], r, g, bl);
    }
  }
  return (r << 16) | (g << 8) | bl;
}

static inline int pic6(int y, int ang) {
  const int rq = SQ(LT[6][0] + R6[y]);
  const int A = ang * 2 + P[98];
  int v = 0;
  for (int j = 0; j < 3; j++) {
    const int u = (A + j * 21845) & 0xffff;
    int d = rq - (320 + ((u * 1900) >> 16));
    d = d < 0 ? -d : d;
    if (d < 175) {
      int r = (175 - d) * 2;
      r = r > 255 ? 255 : r;
      r = (r * SIN[u >> 7]) >> 14;
      if (r > v) v = r;
    }
  }
  return (int)COLP[1536 + v];
}

static inline __attribute__((always_inline)) int evalPic(int k, int y, int PY, int ang) {
  switch (k) {
    case 0: return pic0(y);
    case 1: return pic1(y, PY);
    case 2: return pic2(y);
    case 3: return pic3(y);
    case 4: return pic4(y, PY);
    case 5: return pic5(y, PY, ang);
    default: return pic6(y, ang);
  }
}

static inline int max3(int a, int b, int c) {
  const int m = a > b ? a : b;
  return m > c ? m : c;
}

// pitch 2: no darkening, only the fringe, cool on the left LED and warm on the right; the constants are setPitch's
static inline void put2(int x0, int y, int r, int g, int b, int m) {
  PFCanvas::setPixel(x0, y, CL[r + ((SEAM2_L[0] * m) >> 8) + 64], CL[g + ((SEAM2_L[1] * m) >> 8) + 64], CL[b + ((SEAM2_L[2] * m) >> 8) + 64]);
  PFCanvas::setPixel(x0 + 1, y, CL[r + ((SEAM2_R[0] * m) >> 8) + 64], CL[g + ((SEAM2_R[1] * m) >> 8) + 64], CL[b + ((SEAM2_R[2] * m) >> 8) + 64]);
}

// pitch 3 to 8: the left LED darkens and takes the cool fringe, the right LED takes the warm one, the ones between are as drawn
static inline void putL(int x, int y, int r, int g, int b, int m) {
  PFCanvas::setPixel(x, y, CL[((r * SEAM_GL) >> 8) + ((SEAM_TL[0] * m) >> 8) + 64], CL[((g * SEAM_GL) >> 8) + ((SEAM_TL[1] * m) >> 8) + 64], CL[((b * SEAM_GL) >> 8) + ((SEAM_TL[2] * m) >> 8) + 64]);
}
static inline void putR(int x, int y, int r, int g, int b, int m) {
  PFCanvas::setPixel(x, y, CL[r + ((SEAM_TR[0] * m) >> 8) + 64], CL[g + ((SEAM_TR[1] * m) >> 8) + 64], CL[b + ((SEAM_TR[2] * m) >> 8) + 64]);
}

// one LED: its colour through the seam of its place in the lens (j), the fringe tinted by the brightest channel m
static inline void put(int x, int y, int r, int g, int b, int m, int j) {
  if (NE[j]) {
    PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
  } else {
    const int gs = GS[j];
    PFCanvas::setPixel(x, y, CL[((r * gs) >> 8) + ((TR[j] * m) >> 8) + 64], CL[((g * gs) >> 8) + ((TG[j] * m) >> 8) + 64], CL[((b * gs) >> 8) + ((TB[j] * m) >> 8) + 64]);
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
  for (int y = 0; y < FRAME_H; y++) {
    const int PY = 2 * y - 127;
    AY[y] = PY * gy + ((PY * PY) >> 3);
  }
  // ghost width in Q16 of a slot's phase: 0 to 0.375 of a slot. The mix is dropped where its weight is under 2%
  // (t = 226 of 256 across the width), and a LED's distance over the width is scaled by its lens position.
  const int w16 = ghost16;
  const int winv = w16 > 0 ? 16777216 / w16 : 0;
  const int wlim = (w16 * ((226 * (3 * p - 1)) / (2 * p))) >> 8;  // beyond this from a seam not even the widest-ghosting LED takes any

  for (int q = 0; q < F; q++) rowTerms(set[q]);

  // one lens at a time, down its rows
  for (int L = 0; L < nL; L++) {
    const int PX = PXL[L];
    const int axl = th + PX * gx + ((PX * PX * bow) >> 2);
    const int pxs = PX * skew;
    const int x0 = L * p, cols = x0 + p > FRAME_W ? FRAME_W - x0 : p;
    for (int q = 0; q < F; q++) lensTerms(set[q], PX);
    int nbY = -2, nbK = -1, nbC = 0;  // the neighbouring picture of the row above
    for (int y = 0; y < FRAME_H; y++) {
      const int PY = 2 * y - 127;
      const int ang = axl + AY[y] + ((pxs * PY) >> 2);
      const int ph = (ang & 0xffff) * F;
      const int idx = ph >> 16;
      const int s = ph & 0xffff;
      const int c0 = evalPic(set[idx], y, PY, ang);
      const int r0 = c0 >> 16, g0 = (c0 >> 8) & 255, b0 = c0 & 255;
      const bool lo = s < 32768;
      const int dist = lo ? s : 65536 - s;
      if (w16 > 0 && dist < wlim) {
        const int tc = (dist * winv) >> 16;  // distance over the ghost width, Q8
        const int n = lo ? (idx == 0 ? F - 1 : idx - 1) : (idx == F - 1 ? 0 : idx + 1);
        // the neighbouring picture is a blur under this one: a row takes the row above's if that was the same picture
        int c1;
        if (nbY == y - 1 && nbK == n) {
          c1 = nbC;
          nbY = -2;
        } else {
          c1 = evalPic(set[n], y, PY, ang);
          nbK = n;
          nbC = c1;
          nbY = y;
        }
        const int r1 = c1 >> 16, g1 = (c1 >> 8) & 255, b1 = c1 & 255;
        if (p == 2) {
          // both LEDs of the lens share the weight: one mix, one fringe each
          int r = r0, g = g0, b = b0;
          const int t = (tc * RC[0]) >> 8;
          if (t < 226) {
            const int wn = GW[t];
            r += ((r1 - r) * wn) >> 8;
            g += ((g1 - g) * wn) >> 8;
            b += ((b1 - b) * wn) >> 8;
          }
          put2(x0, y, r, g, b, max3(r, g, b));
        } else {
          // LED j and LED p-1-j share a weight, so one mix serves both
          for (int j = 0; j <= (p - 1) >> 1; j++) {
            int r = r0, g = g0, b = b0;
            const int t = (tc * RC[j]) >> 8;
            if (t < 226) {
              const int wn = GW[t];
              r += ((r1 - r) * wn) >> 8;
              g += ((g1 - g) * wn) >> 8;
              b += ((b1 - b) * wn) >> 8;
            }
            const int m = max3(r, g, b);
            const int j2 = p - 1 - j;
            if (cols < p) {
              // the last lens, cut off by the panel's edge
              if (j < cols) put(x0 + j, y, r, g, b, m, j);
              if (j2 != j && j2 < cols) put(x0 + j2, y, r, g, b, m, j2);
            } else if (j == 0) {
              putL(x0, y, r, g, b, m);
              putR(x0 + j2, y, r, g, b, m);
            } else {
              PFCanvas::setPixel(x0 + j, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
              if (j2 != j) PFCanvas::setPixel(x0 + j2, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
            }
          }
        }
      } else {
        // no ghost here: the same colour under every LED of the lens, the seam and its fringe on top
        const int m0 = max3(r0, g0, b0);
        if (p == 2) {
          put2(x0, y, r0, g0, b0, m0);
        } else if (cols < p) {
          for (int j = 0; j < cols; j++) put(x0 + j, y, r0, g0, b0, m0, j);
        } else {
          putL(x0, y, r0, g0, b0, m0);
          for (int j = 1; j < p - 1; j++) PFCanvas::setPixel(x0 + j, y, (uint8_t)r0, (uint8_t)g0, (uint8_t)b0);
          putR(x0 + p - 1, y, r0, g0, b0, m0);
        }
      }
    }
  }
  PFCanvas::present();
}
}  // namespace LenticularPrint
