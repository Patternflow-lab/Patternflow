// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wind Chime
// Author:  patternflow-lab
// Lineage: original, pattern round 345
// Twin:    incoming/pattern-study/patterns/wind-chime.js (the JavaScript is the source of truth)
//
// The device's copy of Wind Chime, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The physics is integer arithmetic at 120 steps a second, Q8
// positions and velocities with rounded integration, and the sine is a
// 257-entry literal, so the collisions come out the same on the panel as in
// the JavaScript. setup() builds the display tables (tube shading, ball, sky,
// plate sprite) with libm and takes a 24 KB frame from PFMem. After that no
// libm call runs, nothing is allocated, and the statics come to about 16 KB.
// A frame is about four physics steps, each a few dozen multiplies and an
// integer square root for every tube the clapper or a neighbour touches, and
// then the drawing: the sky at 8192 LEDs, then the tubes, each a soft-edged
// column drawn a row at a time with a halo pass for the ones ringing. The
// first 24 s of wind run ahead 360 steps an update on a dark panel, so the
// start does not stall a frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WindChime {
const char* NAME = "Wind Chime";
const char* const KNOB_LABELS[4] = {"Tubes", "Breeze", "Clapper", "Damper"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;

// knobs, opening where the Lab opens them
float tubes = 0.0f;
float breeze = 2.0f;
float clapperK = 0.0f;
float damper = 0.06f;

constexpr int NMAX = 8;
constexpr int32_t STEP_US = 8333;
constexpr int32_t HQ = 273;
constexpr int RING = 15;
constexpr int R256 = RING * 256;
constexpr int R16 = RING * 16;
constexpr int CXQ = 32 * 16;
constexpr int YP = 20;
constexpr int HANG = 48;
constexpr int YS = 112;
constexpr int LMAX = 62;
constexpr int GRAV = 400;
constexpr int M2 = 282;
constexpr int ACC0 = 240;
constexpr int PRIME = 2880;
constexpr int BOOT_CHUNK = 360;
constexpr int RING_CHUNK = 180;
constexpr int GB = (GRAV * 256) / 18;
constexpr int G2Q = (GRAV * 256) / 14;
constexpr int RT256 = 720;

static const int16_t QS[257] = {0,101,201,302,402,503,603,704,804,904,1005,1105,1205,1306,1406,1506,1606,1706,1806,1906,2006,2105,2205,2305,2404,2503,2603,2702,2801,2900,2999,3098,3196,3295,3393,3492,3590,3688,3786,3883,3981,4078,4176,4273,4370,4467,4563,4660,4756,4852,4948,5044,5139,5235,5330,5425,5520,5614,5708,5803,5897,5990,6084,6177,6270,6363,6455,6547,6639,6731,6823,6914,7005,7096,7186,7276,7366,7456,7545,7635,7723,7812,7900,7988,8076,8163,8250,8337,8423,8509,8595,8680,8765,8850,8935,9019,9102,9186,9269,9352,9434,9516,9598,9679,9760,9841,9921,10001,10080,10159,10238,10316,10394,10471,10549,10625,10702,10778,10853,10928,11003,11077,11151,11224,11297,11370,11442,11514,11585,11656,11727,11797,11866,11935,12004,12072,12140,12207,12274,12340,12406,12472,12537,12601,12665,12729,12792,12854,12916,12978,13039,13100,13160,13219,13279,13337,13395,13453,13510,13567,13623,13678,13733,13788,13842,13896,13949,14001,14053,14104,14155,14206,14256,14305,14354,14402,14449,14497,14543,14589,14635,14680,14724,14768,14811,14854,14896,14937,14978,15019,15059,15098,15137,15175,15213,15250,15286,15322,15357,15392,15426,15460,15493,15525,15557,15588,15619,15649,15679,15707,15736,15763,15791,15817,15843,15868,15893,15917,15941,15964,15986,16008,16029,16049,16069,16088,16107,16125,16143,16160,16176,16192,16207,16221,16235,16248,16261,16273,16284,16295,16305,16315,16324,16332,16340,16347,16353,16359,16364,16369,16373,16376,16379,16381,16383,16384,16384};
int16_t SIN[1024];
int16_t PHI[3 * 256];
static const int MW[3] = {256, 190, 130};
static const int PENT[8] = {0, 2, 4, 7, 9, 12, 14, 16};
int32_t LF[17];
int32_t M1T[66], RCT[66], YCT[66];
int32_t RATE[66];
int32_t INC1[17];
static const int FL[12] = {255, 236, 200, 156, 112, 76, 46, 26, 12, 4, 0, 0};
static const int WRATE[8] = {588, 361, 313, 225, 164, 105, 64, 0};
static const int HAZE[3] = {86, 108, 132};
uint8_t TUBEF[4 * 256 * 3];
uint8_t SPH[17 * 17];
int32_t ELS[33];
uint8_t HALO[64];
uint8_t RB[H * 3], LW[H], CK[H], TR[H * 3], DRF[H], CL[128], CXM[W];
int16_t RIDGE[W];
constexpr int PX0 = 6, PY0 = 9, PW = 52, PH = 15;
uint8_t PLATE[PW * PH * 4];
uint8_t* fb = nullptr;  // 64 by 128 by 3, from PFMem

struct State {
  bool ready, boot;
  int prime, tries, fade;
  int n, zone;
  int32_t acc;
  int32_t tAng[NMAX], rU[NMAX], rV[NMAX], tTop[NMAX], tLen[NMAX], tS[NMAX], tIm[NMAX], tW2[NMAX];
  int32_t tInc[NMAX * 3], tDk0[NMAX * 3], dk[NMAX * 3];
  int32_t b[2], bv[2], x1[2], v1[2], x2[2], v2[2];
  int32_t q[NMAX * 2], w[NMAX * 2];
  int32_t amp[NMAX * 3];
  uint32_t ph[NMAX * 3];
  int32_t hitE[NMAX], hitS[NMAX];
  uint32_t wp[8], vp[3], cd;
  int32_t gu, gv, gwait, ou, ov, wm, cflash;
  int32_t breezeQ, cloudQ, m1, rc16, yc16, yc, G1Q, R1, R2, RC, rateQ;
  int32_t tilt[H];
};
State S;

static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
static inline int fl2(float x) { return PFMath::ifloor(x); }
static inline float posf(float v) { return v > 0.0f ? v : 0.0f; }

static int isqrt(int n) {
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

void setup() {
  for (int i = 0; i <= 256; i++) {
    SIN[i] = QS[i];
    SIN[512 - i] = QS[i];
    if (i) {
      SIN[512 + i] = (int16_t)-QS[i];
      SIN[1024 - i] = (int16_t)-QS[i];
    }
  }
  for (int s = 0; s < 256; s++) {
    const int t = s * 4 - 512;
    PHI[s] = SIN[(t + 256) & 1023] >> 6;
    PHI[256 + s] = SIN[((t * 3) >> 1) & 1023] >> 6;
    PHI[512 + s] = SIN[(2 * t + 256) & 1023] >> 6;
  }
  LF[0] = 4096;
  for (int s = 1; s < 17; s++) LF[s] = (LF[s - 1] * 62037) >> 16;
  M1T[0] = 90;
  for (int i = 1; i < 66; i++) M1T[i] = (M1T[i - 1] * 67700) >> 16;
  for (int i = 0; i < 66; i++) {
    const int j = i > 64 ? 64 : i;
    RCT[i] = 34 + ((33 * j) >> 6);
    YCT[i] = 864 + ((160 * j) >> 6);
    RATE[i] = fl2(256.0f * powf(4.0f, 1.0f - (float)j / 32.0f) + 0.5f);
  }
  for (int s = 0; s < 17; s++) INC1[s] = fl2(0.62f * powf(2.0f, (float)s / 12.0f) * 4294.967296f + 0.5f);

  static const int TCOL[3][3] = {{36, 48, 72}, {110, 132, 160}, {180, 200, 222}};
  for (int f = 0; f < 4; f++)
    for (int i = 0; i < 256; i++) {
      const float x = ((float)i + 0.5f) / 128.0f - 1.0f;
      const float nz = sqrtf(posf(1.0f - x * x));
      const float d = posf(-0.55f * x + 0.83f * nz);
      const float edge = 0.3f + 0.7f * sqrtf(nz);
      const float b = (0.2f + 0.8f * d) * edge;
      const float sp = powf(d, 28.0f) * 0.85f;
      const float rim = x > 0.55f ? ((x - 0.55f) / 0.45f) * 0.4f : 0.0f;
      const float mix = (float)f * 0.14f;
      for (int c = 0; c < 3; c++) {
        float v = b < 0.5f ? TCOL[0][c] + (TCOL[1][c] - TCOL[0][c]) * (b / 0.5f) : TCOL[1][c] + (TCOL[2][c] - TCOL[1][c]) * ((b - 0.5f) / 0.5f);
        v += (246.0f - v) * sp + (110.0f - v * 0.4f) * rim * (c == 0 ? 0.6f : c == 1 ? 0.85f : 1.0f);
        v += ((float)HAZE[c] - v) * mix;
        TUBEF[(f * 256 + i) * 3 + c] = (uint8_t)clampi(fl2(v + 0.5f), 0, 255);
      }
    }
  for (int j = 0; j < 17; j++)
    for (int i = 0; i < 17; i++) {
      const float x = (float)(i - 8) / 8.0f;
      const float y = (float)(j - 8) / 8.0f;
      const float z = sqrtf(posf(1.0f - x * x - y * y));
      const float l = posf(-0.5f * x - 0.55f * y + 0.67f * z);
      SPH[j * 17 + i] = (uint8_t)clampi(fl2(255.0f * (0.16f + 0.84f * powf(l, 1.2f)) * (0.6f + 0.4f * z) + 0.5f), 0, 255);
    }
  for (int i = 0; i <= 32; i++) ELS[i] = fl2(256.0f * sqrtf(1.0f - ((float)i / 32.0f) * ((float)i / 32.0f)) + 0.5f);
  for (int i = 0; i < 64; i++) HALO[i] = (uint8_t)fl2(255.0f * expf(-(((float)i / 30.0f) * ((float)i / 30.0f))) + 0.5f);

  static const int keys[4][4] = {{0, 20, 28, 46}, {40, 32, 44, 66}, {80, 52, 70, 94}, {127, 88, 108, 128}};
  static const float trf[3] = {0.34f, 0.34f, 0.3f};
  for (int y = 0; y < H; y++) {
    int k = 0;
    while (k < 2 && y > keys[k + 1][0]) k++;
    const float t = (float)(y - keys[k][0]) / (float)(keys[k + 1][0] - keys[k][0]);
    for (int c = 0; c < 3; c++) RB[y * 3 + c] = (uint8_t)fl2((float)keys[k][c + 1] + (float)(keys[k + 1][c + 1] - keys[k][c + 1]) * t + 0.5f);
    float g = ((float)y - 84.0f) / 40.0f;
    g = g < 0.0f ? 0.0f : g > 1.0f ? 1.0f : g;
    LW[y] = (uint8_t)fl2(255.0f * 0.92f * g * g * (3.0f - 2.0f * g) + 0.5f);
    const float band = posf(sinf((float)y * 0.19f + 1.0f) * sinf((float)y * 0.071f + 0.4f)) + 0.6f * posf(sinf((float)y * 0.43f + 2.0f) * sinf((float)y * 0.11f + 2.2f));
    CK[y] = (uint8_t)clampi(fl2(band * 190.0f * (y < 110 ? 1.0f : (float)(127 - y) / 17.0f) + 0.5f), 0, 255);
    for (int c = 0; c < 3; c++) TR[y * 3 + c] = (uint8_t)fl2(trf[c] * 255.0f * (0.65f + 0.35f * ((float)y / (float)H)) + 0.5f);
    DRF[y] = (uint8_t)fl2(110.0f + 145.0f * (0.5f + 0.5f * sinf((float)y * 0.37f + 0.6f)) + 0.5f);
  }
  for (int i = 0; i < 128; i++) {
    const float a = ((float)i / 128.0f) * TWO_PI;
    const float v = sinf(a) + 0.8f * sinf(a * 2.0f + 1.3f) + 0.35f * sinf(a * 4.0f + 0.4f) + 0.15f * sinf(a * 6.0f + 2.1f);
    CL[i] = (uint8_t)clampi(fl2(((posf(v - 0.25f) / 1.6f) * 255.0f) + 0.5f), 0, 255);
  }
  for (int x = 0; x < W; x++) {
    CXM[x] = (uint8_t)fl2(255.0f * (1.0f - 0.45f * ((float)x / 63.0f)) * 0.9f + 0.5f);
    RIDGE[x] = (int16_t)fl2(16.0f * (123.3f + 1.1f * sinf((float)x * 0.23f + 0.5f) + 0.8f * sinf((float)x * 0.51f + 2.0f) + 0.5f * sinf((float)x * 0.09f)) + 0.5f);
  }
  for (int j = 0; j < PH; j++)
    for (int i = 0; i < PW; i++) {
      int n = 0;
      float r = 0.0f, g = 0.0f, b = 0.0f;
      for (int sj = 0; sj < 4; sj++)
        for (int si = 0; si < 4; si++) {
          const float x = (float)(PX0 + i) + ((float)si + 0.5f) / 4.0f - 32.0f;
          const float y = (float)(PY0 + j) + ((float)sj + 0.5f) / 4.0f;
          const bool top = (x / 23.0f) * (x / 23.0f) + ((y - 15.0f) / 3.4f) * ((y - 15.0f) / 3.4f) < 1.0f;
          const bool bot = (x / 23.0f) * (x / 23.0f) + ((y - 18.2f) / 3.4f) * ((y - 18.2f) / 3.4f) < 1.0f;
          const bool mid = (x < 0.0f ? -x : x) < 23.0f && y >= 15.0f && y < 18.2f;
          if (!(top || bot || mid)) continue;
          n++;
          const float lt = 1.0f - 0.32f * ((x + 23.0f) / 46.0f);
          if (top) {
            const float front = y > 16.4f ? 0.9f : 1.0f;
            r += 124.0f * lt * front;
            g += 138.0f * lt * front;
            b += 156.0f * lt * front;
          } else {
            r += 52.0f * lt;
            g += 64.0f * lt;
            b += 84.0f * lt;
          }
        }
      const int p = (j * PW + i) * 4;
      if (n) {
        PLATE[p] = (uint8_t)fl2(r / (float)n + 0.5f);
        PLATE[p + 1] = (uint8_t)fl2(g / (float)n + 0.5f);
        PLATE[p + 2] = (uint8_t)fl2(b / (float)n + 0.5f);
      } else {
        PLATE[p] = PLATE[p + 1] = PLATE[p + 2] = 0;
      }
      PLATE[p + 3] = (uint8_t)(n * 16 - (n == 16 ? 1 : 0));
    }
  memset(&S, 0, sizeof(S));
  fb = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
}

// ---------- the physics ----------
// the tubes: how many, their lengths from the ladder, where they hang and how they swing
static void strikeRows() {
  for (int j = 0; j < S.n; j++) S.tS[j] = clampi((S.yc16 - S.tTop[j] * 16) * 16 / S.tLen[j], 0, 255);
  const int l1 = S.yc - YP;
  for (int y = 0; y < H; y++) S.tilt[y] = ((y - YP) * 256) / l1;
}

static void layout(int n) {
  S.n = n;
  int prev = -1;
  for (int j = 0; j < n; j++) {
    const int tg = (((j * 32) / (n - 1)) + 1) >> 1;
    int best = 16;
    int bd = 99;
    for (int k = 0; k < 8; k++) {
      if (PENT[k] <= prev) continue;
      const int d = PENT[k] > tg ? PENT[k] - tg : tg - PENT[k];
      if (d <= bd) {
        bd = d;
        best = PENT[k];
      }
    }
    prev = best;
    const int L = (LMAX * LF[best]) >> 12;
    S.tLen[j] = L;
    S.tTop[j] = HANG - ((L * 57) >> 8);
    S.tIm[j] = 65536 / (200 + ((L * 200) / LMAX));
    S.tW2[j] = (GRAV * 256) / (HANG - YP + ((L * 71) >> 8));
    const int a = ((j * 1024) / n) + 70;
    S.tAng[j] = a;
    S.rU[j] = (R256 * SIN[(a + 256) & 1023]) >> 14;
    S.rV[j] = (R256 * SIN[a & 1023]) >> 14;
    const int lrel = (L * 256) / LMAX;
    const int tau = (435 * (141 + ((230 * lrel) >> 8))) >> 8;
    for (int m = 0; m < 3; m++) {
      S.tInc[j * 3 + m] = m == 0 ? INC1[best] : m == 1 ? (INC1[best] * 276) / 100 : (INC1[best] * 540) / 100;
      S.tDk0[j * 3 + m] = 139776 / ((tau * 256) / (256 + 230 * m));
    }
  }
  for (int j = 0; j < NMAX; j++) {
    S.q[j * 2] = S.q[j * 2 + 1] = S.w[j * 2] = S.w[j * 2 + 1] = 0;
    S.hitE[j] = 0;
    for (int m = 0; m < 3; m++) S.amp[j * 3 + m] = 0;
  }
  strikeRows();
}

// the Clapper knob in the physics: mass, ball, how low it hangs, the two pendulum lengths
static bool clapper(float k) {
  const int kq = clampi(fl2((k + 1.0f) * 1024.0f + 0.5f), 0, 2048);
  const int i = kq >> 5;
  const int fr = kq & 31;
  S.m1 = M1T[i] + (((M1T[i + 1] - M1T[i]) * fr) >> 5);
  S.rc16 = RCT[i] + (((RCT[i + 1] - RCT[i]) * fr) >> 5);
  const int yc = YCT[i] + (((YCT[i + 1] - YCT[i]) * fr) >> 5);
  const bool rows = (yc >> 4) != S.yc;
  S.yc16 = yc;
  S.yc = yc >> 4;
  S.G1Q = (GRAV * 256) / (S.yc - YP);
  S.R1 = ((S.m1 + M2) * 256) / S.m1;
  S.R2 = (M2 * 256) / S.m1;
  S.RC = 22938 / S.m1;
  return rows;
}

static void nextGust() {
  const int gf = 6 + ((S.breezeQ * 10) >> 8);
  S.gwait = ((2000000 + (int)(esp_random() >> 16) * 146) * 16) / gf;
}

// a blow of strength a (0..255) on tube i, at the height the clapper hangs
static void strike(int i, int a) {
  if (a > 255) a = 255;
  if (a < 12) return;
  const int s = S.tS[i];
  for (int m = 0; m < 3; m++) {
    const int p = PHI[m * 256 + s];
    const int v = S.amp[i * 3 + m] + ((a * (p < 0 ? -p : p) * MW[m]) >> 8);
    S.amp[i * 3 + m] = v > 65535 ? 65535 : v;
  }
  if (a > S.hitE[i]) S.hitE[i] = a;
  S.hitS[i] = s;
}

// one physics step, 1/120 s
static void step() {
  const int n = S.n;
  for (int k = 0; k < 8; k++) S.wp[k] += (uint32_t)STEP_US * (uint32_t)WRATE[k];
  const int env = 150 + ((SIN[S.wp[5] >> 22] * 60) >> 14) + ((SIN[S.wp[6] >> 22] * 45) >> 14);
  const int sp = ((180 + ((SIN[S.wp[0] >> 22] * 50) >> 14) + ((SIN[S.wp[1] >> 22] * 26) >> 14)) * env) >> 8;
  const int psi = ((int)(S.wp[4] >> 22) + ((250 * SIN[S.wp[2] >> 22]) >> 14) + ((120 * SIN[S.wp[3] >> 22]) >> 14)) & 1023;
  const int wu = (sp * SIN[(psi + 256) & 1023]) >> 14;
  const int wv = (sp * SIN[psi]) >> 14;
  S.gwait -= STEP_US;
  if (S.gwait <= 0) {
    const int a = (int)(esp_random() >> 22);
    const int g = 230 + (int)((((esp_random() >> 16) * 150u) >> 16));
    S.gu += (g * SIN[(a + 256) & 1023]) >> 14;
    S.gv += (g * SIN[a]) >> 14;
    nextGust();
  }
  S.gu -= S.gu < 0 ? -((-S.gu * 70 + 8191) >> 13) : (S.gu * 70 + 8191) >> 13;
  S.gv -= S.gv < 0 ? -((-S.gv * 70 + 8191) >> 13) : (S.gv * 70 + 8191) >> 13;
  const int fu = ((wu * S.breezeQ) >> 8) + S.gu;
  const int fv = ((wv * S.breezeQ) >> 8) + S.gv;
  S.ou += (fu - S.ou + 64) >> 7;
  S.ov += (fv - S.ov + 64) >> 7;
  S.wm += ((fu < 0 ? -fu : fu) + (fv < 0 ? -fv : fv) - S.wm + 64) >> 7;
  const int F0 = fu * ACC0;
  const int F1 = fv * ACC0;
  // the clapper and the sail
  for (int a = 0; a < 2; a++) {
    const int x1 = S.x1[a];
    const int x2 = S.x2[a];
    const int d = x2 - x1;
    const int q1 = x1 >> 4;
    const int q2 = d >> 4;
    const int g1 = (((S.G1Q * x1) >> 8) * (256 + ((((q1 * q1) >> 8) * 1137) >> 10))) >> 8;
    const int g2 = (((G2Q * d) >> 8) * (256 + ((((q2 * q2) >> 8) * 2)))) >> 8;
    const int a1 = -((S.R1 * g1) >> 8) + ((S.R2 * g2) >> 8) - ((S.v1[a] * 56) >> 8) + (((a ? F1 : F0) * S.RC) >> 8);
    const int a2 = -g2 + (a ? F1 : F0) - ((S.v2[a] * 115) >> 8);
    // the clapper's string pulls the plate, so the whole chime sways with it
    const int ab = (((((S.m1 + M2) * g1) >> 8) * 171) >> 10) - ((GB * S.b[a]) >> 8) - ((S.bv[a] * 180) >> 8);
    S.bv[a] += (ab * HQ + 16384) >> 15;
    S.b[a] += (S.bv[a] * HQ + 16384) >> 15;
    S.v1[a] += (a1 * HQ + 16384) >> 15;
    S.v2[a] += (a2 * HQ + 16384) >> 15;
    S.x1[a] += (S.v1[a] * HQ + 16384) >> 15;
    S.x2[a] += (S.v2[a] * HQ + 16384) >> 15;
  }
  // the tubes rock
  const int tw0 = (F0 * 10) >> 7;
  const int tw1 = (F1 * 10) >> 7;
  for (int i = 0; i < n; i++)
    for (int a = 0; a < 2; a++) {
      const int k = i * 2 + a;
      const int acc = -((S.tW2[i] * S.q[k]) >> 8) - ((S.w[k] * 77) >> 8) + (a ? tw1 : tw0);
      S.w[k] += (acc * HQ + 16384) >> 15;
      S.q[k] += (S.w[k] * HQ + 16384) >> 15;
    }
  // the clapper against each tube
  const int rc256 = S.rc16 * 16;
  const int lim = RT256 + rc256;
  const int im1 = 65536 / S.m1;
  for (int i = 0; i < n; i++) {
    const int dx = S.x1[0] - (S.rU[i] + S.q[i * 2]);
    const int dz = S.x1[1] - (S.rV[i] + S.q[i * 2 + 1]);
    const int d2 = dx * dx + dz * dz;
    if (d2 >= lim * lim) continue;
    int dist = isqrt(d2);
    if (dist < 1) dist = 1;
    const int nx = (dx * 256) / dist;
    const int nz = (dz * 256) / dist;
    const int pen = lim - dist;
    S.x1[0] += (nx * pen) >> 8;
    S.x1[1] += (nz * pen) >> 8;
    const int vn = ((S.v1[0] - S.w[i * 2]) * nx + (S.v1[1] - S.w[i * 2 + 1]) * nz) >> 8;
    if (vn >= 0) continue;
    const int j = ((256 + 150) * -vn) / (im1 + S.tIm[i]);
    const int dvc = (j * im1) >> 8;
    const int dvt = (j * S.tIm[i] * 160) >> 16;
    S.v1[0] += (dvc * nx) >> 8;
    S.v1[1] += (dvc * nz) >> 8;
    S.w[i * 2] -= (dvt * nx) >> 8;
    S.w[i * 2 + 1] -= (dvt * nz) >> 8;
    const int loud = (j * 9) >> 8;
    strike(i, loud);
    if (loud > S.cflash) S.cflash = loud;
  }
  // neighbours against each other
  if (n > 2)
    for (int i = 0; i < n; i++) {
      const int o = i + 1 == n ? 0 : i + 1;
      const int dx = S.rU[i] + S.q[i * 2] - (S.rU[o] + S.q[o * 2]);
      const int dz = S.rV[i] + S.q[i * 2 + 1] - (S.rV[o] + S.q[o * 2 + 1]);
      const int d2 = dx * dx + dz * dz;
      if (d2 >= 4 * RT256 * RT256) continue;
      int dist = isqrt(d2);
      if (dist < 1) dist = 1;
      const int nx = (dx * 256) / dist;
      const int nz = (dz * 256) / dist;
      const int pen = (2 * RT256 - dist) >> 1;
      S.q[i * 2] += (nx * pen) >> 8;
      S.q[i * 2 + 1] += (nz * pen) >> 8;
      S.q[o * 2] -= (nx * pen) >> 8;
      S.q[o * 2 + 1] -= (nz * pen) >> 8;
      const int vn = ((S.w[i * 2] - S.w[o * 2]) * nx + (S.w[i * 2 + 1] - S.w[o * 2 + 1]) * nz) >> 8;
      if (vn >= 0) continue;
      const int j = ((256 + 140) * -vn) / (S.tIm[i] + S.tIm[o]);
      const int di = (j * S.tIm[i] * 160) >> 16;
      const int doo = (j * S.tIm[o] * 160) >> 16;
      S.w[i * 2] += (di * nx) >> 8;
      S.w[i * 2 + 1] += (di * nz) >> 8;
      S.w[o * 2] -= (doo * nx) >> 8;
      S.w[o * 2 + 1] -= (doo * nz) >> 8;
      const int loud = (j * 7) >> 8;
      strike(i, loud);
      strike(o, loud);
    }
  // the rings fade and their phases run
  for (int i = 0; i < n; i++) {
    for (int m = 0; m < 3; m++) {
      const int k = i * 3 + m;
      const int am = S.amp[k];
      if (am > 0) {
        const int nv = am - ((am * S.dk[k]) >> 16) - 1;
        S.amp[k] = nv < 0 ? 0 : nv;
      }
      S.ph[k] += (uint32_t)STEP_US * (uint32_t)S.tInc[k];
    }
    S.hitE[i] -= (S.hitE[i] * 2482) >> 16;
  }
  S.cflash -= (S.cflash * 2482) >> 16;
}

// how fast each mode's ring dies, from the Damper knob
static void decay() {
  for (int i = 0; i < S.n * 3; i++) S.dk[i] = (S.tDk0[i] * S.rateQ) >> 8;
}

static void steps(int count) {
  for (int i = 0; i < count; i++) step();
}

// how loud the loudest tube rings, 0..765
static int loudest() {
  int best = 0;
  for (int i = 0; i < S.n; i++) {
    const int e = (S.amp[i * 3] >> 8) + (S.amp[i * 3 + 1] >> 8) + (S.amp[i * 3 + 2] >> 8);
    if (e > best) best = e;
  }
  return best;
}

static void tick(int32_t us) {
  const float tb = PFMath::clamp(tubes, -1.0f, 1.0f);
  const int zone = tb < -0.7f ? 3 : tb < -0.35f ? 4 : tb < -0.12f ? 5 : tb < 0.25f ? 6 : tb < 0.6f ? 7 : 8;
  S.breezeQ = fl2(31.22f + 112.64f * PFMath::clamp(breeze, 0.0f, 4.0f));
  const int cq = 40 + ((S.breezeQ * 150) >> 8);
  S.cloudQ = cq < 330 ? cq : 330;
  const bool rows = clapper(PFMath::clamp(clapperK, -1.0f, 1.0f));
  const int kq = clampi(fl2((PFMath::clamp(damper, -1.0f, 1.0f) + 1.0f) * 1024.0f + 0.5f), 0, 2048);
  const int ri = kq >> 5;
  S.rateQ = RATE[ri] + (((RATE[ri + 1] - RATE[ri]) * (kq & 31)) >> 5);
  if (!S.ready) {
    S.ready = true;
    for (int k = 0; k < 8; k++) S.wp[k] = esp_random();
    for (int k = 0; k < 3; k++) S.vp[k] = esp_random();
    S.cd = esp_random();
    nextGust();
    layout(zone);
    S.zone = zone;
    S.boot = true;
    S.prime = PRIME;
    S.tries = 8;
  } else if (zone != S.zone) {
    layout(zone);
    S.zone = zone;
    S.prime = 180;
  } else if (rows) {
    strikeRows();
  }
  decay();
  // the first 24 s of wind run ahead a chunk an update, on a dark panel, until a tube rings
  if (S.prime > 0) {
    const int chunk = S.boot ? BOOT_CHUNK : RING_CHUNK;
    const int c = S.prime < chunk ? S.prime : chunk;
    steps(c);
    S.prime -= c;
  } else if (S.boot) {
    if (S.tries > 0 && loudest() <= 90) {
      steps(RING_CHUNK);
      S.tries--;
    } else {
      S.boot = false;
    }
  }
  if (S.boot) {
    S.acc = 0;
  } else {
    S.acc += us;
    int c = 0;
    while (S.acc >= STEP_US && c < 40) {
      step();
      S.acc -= STEP_US;
      c++;
    }
    if (S.acc >= STEP_US) S.acc = 0;
    if (S.fade < 256) S.fade = S.fade + 32 < 256 ? S.fade + 32 : 256;
  }
  S.vp[0] += (uint32_t)us * 116u;
  S.vp[1] += (uint32_t)us * 185u;
  S.vp[2] += (uint32_t)us * 22u;
  S.cd += ((uint32_t)us * (uint32_t)(12 + ((S.wm * S.breezeQ) >> 12))) >> 6;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tubes, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &breeze, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &clapperK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &damper, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!fb) return;
  tick(fl2(dt * 1000000.0f + 0.5f));
}

// ---------- drawing ----------
static inline void blend(int p, int r, int g, int b, int a) {
  fb[p] = (uint8_t)(fb[p] + (((r - fb[p]) * a) >> 8));
  fb[p + 1] = (uint8_t)(fb[p + 1] + (((g - fb[p + 1]) * a) >> 8));
  fb[p + 2] = (uint8_t)(fb[p + 2] + (((b - fb[p + 2]) * a) >> 8));
}

// a soft line a little over a LED wide from (xa, y0) to (xb, y1), x in sixteenths, nearly vertical
static void vline(int xa, int y0, int xb, int y1, int hw, int r, int g, int b, int al) {
  const int n = y1 - y0;
  if (n <= 0) return;
  for (int y = y0; y <= y1 && y < H; y++) {
    if (y < 0) continue;
    const int xc = xa + (((xb - xa) * (y - y0)) / n);
    const int xs = clampi((xc - hw - 8) >> 4, 0, W - 1);
    const int xe = clampi((xc + hw + 8) >> 4, 0, W - 1);
    for (int x = xs; x <= xe; x++) {
      const int u = x * 16 + 8 - xc;
      const int cov = clampi(hw - (u < 0 ? -u : u) + 8, 0, 16);
      if (cov) blend((y * W + x) * 3, r, g, b, (cov * al) >> 4);
    }
  }
}

static void drawSky() {
  const int cdp = (int)(S.cd >> 17);
  int p = 0;
  for (int y = 0; y < H; y++) {
    const int r0 = RB[y * 3], g0 = RB[y * 3 + 1], b0 = RB[y * 3 + 2];
    const int lw = LW[y];
    const int ck = (CK[y] * S.cloudQ) >> 8;
    const int tr = TR[y * 3], tg = TR[y * 3 + 1], tb = TR[y * 3 + 2];
    const int offq = cdp * DRF[y];
    const int off = offq >> 8;
    const int ff = offq & 255;
    for (int x = 0; x < W; x++) {
      int r = r0, g = g0, b = b0;
      if (lw) {
        const int m = (lw * CXM[x]) >> 8;
        r += ((184 - r) * m) >> 8;
        g += ((170 - g) * m) >> 8;
        b += ((114 - b) * m) >> 8;
      }
      if (ck) {
        const int i0 = (x + off) & 127;
        const int c = ((CL[i0] + (((CL[(i0 + 1) & 127] - CL[i0]) * ff) >> 8)) * ck) >> 8;
        r += (c * tr) >> 8;
        g += (c * tg) >> 8;
        b += (c * tb) >> 8;
      }
      fb[p++] = (uint8_t)(r > 255 ? 255 : r);
      fb[p++] = (uint8_t)(g > 255 ? 255 : g);
      fb[p++] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the far ridge along the bottom
  for (int x = 0; x < W; x++)
    for (int y = 121; y < H; y++) {
      const int a = clampi(y * 16 + 16 - RIDGE[x], 0, 16);
      if (a) blend((y * W + x) * 3, 30, 40, 58, a >= 16 ? 256 : a * 16);
    }
}

static void drawPlate(int ox) {
  for (int j = 0; j < PH; j++)
    for (int i = 0; i < PW; i++) {
      const int q = (j * PW + i) * 4;
      const int a = PLATE[q + 3];
      const int x = PX0 + i + ox;
      if (a && x >= 0 && x < W) blend(((PY0 + j) * W + x) * 3, PLATE[q], PLATE[q + 1], PLATE[q + 2], a >= 240 ? 256 : a);
    }
}

static void drawTube(int i, int xs0, int qs, int z) {
  const int L = S.tLen[i];
  const int topQ = S.tTop[i] * 16 + ((z * 11) >> 10);
  const int botQ = topQ + L * 16;
  const int y0 = topQ >> 4 > 0 ? topQ >> 4 : 0;
  const int y1 = (botQ - 1) >> 4 < H - 1 ? (botQ - 1) >> 4 : H - 1;
  const int fi = clampi(3 - (((z + R256) * 4) >> 13), 0, 3);
  const int hw = 33 + ((z * 15) >> 16);
  const int kW = (255 * 4096) / (2 * hw);
  const int invL = (16 * 65536) / L;
  const int a1 = S.amp[i * 3] >> 8, a2 = S.amp[i * 3 + 1] >> 8, a3 = S.amp[i * 3 + 2] >> 8;
  const int c1 = SIN[((S.ph[i * 3] >> 22) + 256) & 1023], c2 = SIN[((S.ph[i * 3 + 1] >> 22) + 256) & 1023], c3 = SIN[((S.ph[i * 3 + 2] >> 22) + 256) & 1023];
  const int es = a1 + a2 + a3 < 255 ? a1 + a2 + a3 : 255;
  const int hE = S.hitE[i];
  const int hy = topQ + ((S.hitS[i] * L * 16) >> 8);
  const bool lit = es + hE > 6;
  for (int pass = lit ? 0 : 1; pass < 2; pass++)
    for (int y = y0; y <= y1; y++) {
      const int lo = y * 16 > topQ ? y * 16 : topQ;
      const int hi = y * 16 + 16 < botQ ? y * 16 + 16 : botQ;
      const int cv = hi - lo;
      if (cv <= 0) continue;
      const int rel = y * 16 + 8 - topQ;
      const int s = clampi((rel * invL) >> 16, 0, 255);
      const int b1 = (((a1 * PHI[s]) >> 8) * c1) >> 14;
      const int b2 = (((a2 * PHI[256 + s]) >> 8) * c2) >> 14;
      const int b3 = (((a3 * PHI[512 + s]) >> 8) * c3) >> 14;
      const int sum = b1 + b2 + b3;
      const int dx = clampi((sum * 3) >> 5, -40, 40);
      const int xc = xs0 + ((qs * S.tilt[y]) >> 8) + dx;
      const int dyr = ((y * 16 + 8 - hy) < 0 ? hy - y * 16 - 8 : y * 16 + 8 - hy) >> 4;
      const int fl8 = (hE * FL[dyr > 11 ? 11 : dyr]) >> 8;
      const int pos = sum > 0 ? sum : 0;
      const int neg = sum < 0 ? -sum : 0;
      int ew = fl8 + ((pos * 3) >> 2) + (es >> 2);
      int et = (es >> 1) + ((a2 + a3) >> 2);
      ew = ew > 255 ? 255 : ew;
      et = et > 255 ? 255 : et;
      if (pass == 0) {
        // the light a ringing tube throws on the sky around it
        const int ha = (ew * 3 + et * 2) >> 3;
        if (ha < 3) continue;
        const int xs = clampi((xc - hw - 150) >> 4, 0, W - 1);
        const int xe = clampi((xc + hw + 150) >> 4, 0, W - 1);
        for (int x = xs; x <= xe; x++) {
          const int u = x * 16 + 8 - xc;
          const int e = (u < 0 ? -u : u) - hw;
          const int h = (HALO[e < 0 ? 0 : (e >> 1) > 63 ? 63 : e >> 1] * ha) >> 7;
          if (!h) continue;
          const int p = (y * W + x) * 3;
          const int v0 = fb[p] + ((h * 140) >> 8), v1 = fb[p + 1] + ((h * 200) >> 8), v2 = fb[p + 2] + ((h * 210) >> 8);
          fb[p] = (uint8_t)(v0 > 255 ? 255 : v0);
          fb[p + 1] = (uint8_t)(v1 > 255 ? 255 : v1);
          fb[p + 2] = (uint8_t)(v2 > 255 ? 255 : v2);
        }
        continue;
      }
      const int ar = (ew * 214 + et * 70) >> 8;
      const int ag = (ew * 236 + et * 200) >> 8;
      const int ab = (ew * 255 + et * 190) >> 8;
      int mrow = 256 - (110 < (neg >> 1) ? 110 : (neg >> 1));
      if (s < 9) mrow = (mrow * 150) >> 8;
      const int wr = (s * s) >> 8;
      const int xs = clampi((xc - hw - 8) >> 4, 0, W - 1);
      const int xe = clampi((xc + hw + 8) >> 4, 0, W - 1);
      for (int x = xs; x <= xe; x++) {
        const int u = x * 16 + 8 - xc;
        const int cov = clampi(hw - (u < 0 ? -u : u) + 8, 0, 16);
        if (!cov) continue;
        const int idx = clampi(((u + hw) * kW) >> 12, 0, 255);
        const int t = (fi * 256 + idx) * 3;
        const int r = ((TUBEF[t] * mrow) >> 8) + ar + ((wr * 24) >> 8);
        const int g = ((TUBEF[t + 1] * mrow) >> 8) + ag + ((wr * 18) >> 8);
        const int b = ((TUBEF[t + 2] * mrow) >> 8) + ab;
        blend((y * W + x) * 3, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b, cov * cv);
      }
    }
  // the string, from the plate to the knot, pale against the tube
  const int kx = xs0 + ((qs * S.tilt[HANG]) >> 8);
  const int zy = (z * 11) >> 14;
  vline(xs0 + ((qs * S.tilt[YP]) >> 8), YP - 1, kx, HANG + zy, 8 + fi, 176, 192, 210, 150 - fi * 18);
}

static void drawClapper(int cx16, int z, int rise, int sx16, int sw16, int sail, int px16) {
  const int cy16 = S.yc16 + ((z * 11) >> 10) - rise;
  const int rc = S.rc16;
  // the string up to the plate, then the ball
  vline(px16, YP - 1, cx16, (cy16 >> 4), 8, 150, 168, 190, 200);
  const int x0 = (cx16 - rc - 8) >> 4 > 0 ? (cx16 - rc - 8) >> 4 : 0;
  const int x1 = (cx16 + rc + 8) >> 4 < W - 1 ? (cx16 + rc + 8) >> 4 : W - 1;
  const int y0 = (cy16 - rc - 8) >> 4 > 0 ? (cy16 - rc - 8) >> 4 : 0;
  const int y1 = (cy16 + rc + 8) >> 4 < H - 1 ? (cy16 + rc + 8) >> 4 : H - 1;
  const int fb2 = S.cflash;
  for (int y = y0; y <= y1; y++)
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 16 + 8 - cx16, dy = y * 16 + 8 - cy16;
      const int d2 = dx * dx + dy * dy;
      if (d2 > (rc + 8) * (rc + 8)) continue;
      const int cov = clampi(rc - isqrt(d2) + 8, 0, 16);
      if (!cov) continue;
      const int nx = clampi((dx * 256) / rc, -255, 255);
      const int ny = clampi((dy * 256) / rc, -255, 255);
      const int lt = SPH[((ny + 256) >> 5) * 17 + ((nx + 256) >> 5)];
      const int r = 30 + ((lt * 190) >> 8) + ((fb2 * 120) >> 8);
      const int g = 38 + ((lt * 166) >> 8) + ((fb2 * 140) >> 8);
      const int b = 54 + ((lt * 108) >> 8) + ((fb2 * 140) >> 8);
      blend((y * W + x) * 3, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b, cov << 4);
    }
  // the rod down to the sail, then the sail, a disc dark against the horizon
  const int sy = YS * 16 - rise - sail;
  vline(cx16, (cy16 + rc) >> 4, sx16, ((sy - 7 * 16) >> 4), 10, 44, 56, 74, 235);
  const int hh = 7 * 16;
  for (int y = (sy - hh) >> 4; y <= (sy + hh) >> 4; y++) {
    if (y < 0 || y >= H) continue;
    const int t = ((y * 16 + 8 - sy) * 32) / hh;
    const int e = ELS[t < 0 ? (-t > 32 ? 32 : -t) : (t > 32 ? 32 : t)];
    const int hwr = (sw16 * e) >> 8;
    const int xs = clampi((sx16 - hwr - 8) >> 4, 0, W - 1), xe = clampi((sx16 + hwr + 8) >> 4, 0, W - 1);
    const int tone = clampi(((y * 16 + 8 - (sy - hh)) * 255) / (2 * hh), 0, 255);
    const int r = 66 - ((tone * 36) >> 8), g = 86 - ((tone * 42) >> 8), b = 104 - ((tone * 46) >> 8);
    for (int x = xs; x <= xe; x++) {
      const int u = x * 16 + 8 - sx16;
      const int cov = clampi(hwr - (u < 0 ? -u : u) + 8, 0, 16);
      if (cov) blend((y * W + x) * 3, r, g, b, cov << 4);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!fb) {
    PFCanvas::present();
    return;
  }
  if (!S.ready) tick(0);
  if (S.boot) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  drawSky();
  const int al = (int)(((S.vp[2] >> 22) + (uint32_t)((150 * SIN[S.vp[0] >> 22]) >> 14) + (uint32_t)((70 * SIN[S.vp[1] >> 22]) >> 14)) & 1023u);
  const int ca = SIN[(al + 256) & 1023], sa = SIN[al];
  const int bo = (S.b[0] * ca - S.b[1] * sa) >> 18;
  drawPlate((bo + 8) >> 4);
  vline(CXQ, 0, CXQ + bo, 12, 10, 150, 166, 186, 220);
  const int n = S.n;
  int xs0[NMAX + 1], qs[NMAX + 1], zz[NMAX + 1], ord[NMAX + 1];
  for (int i = 0; i < n; i++) {
    const int ang = (S.tAng[i] + al) & 1023;
    xs0[i] = CXQ + bo + ((R16 * SIN[(ang + 256) & 1023]) >> 14);
    zz[i] = (R256 * SIN[ang]) >> 14;
    qs[i] = (S.q[i * 2] * ca - S.q[i * 2 + 1] * sa) >> 18;
  }
  const int cx16 = clampi(CXQ + bo + ((S.x1[0] * ca - S.x1[1] * sa) >> 18), 64, 960);
  zz[n] = (S.x1[0] * sa + S.x1[1] * ca) >> 14;
  // far to near
  for (int i = 0; i <= n; i++) {
    int j = i;
    while (j > 0 && zz[ord[j - 1]] > zz[i]) {
      ord[j] = ord[j - 1];
      j--;
    }
    ord[j] = i;
  }
  const int rise = ((S.x1[0] * S.x1[0]) + (S.x1[1] * S.x1[1])) / ((S.yc - YP) * 8192);
  const int dxs = S.x2[0] - S.x1[0], dzs = S.x2[1] - S.x1[1];
  const int sx16 = clampi(CXQ + bo + ((S.x2[0] * ca - S.x2[1] * sa) >> 18), 72, 952);
  // the sail turns its face to the wind
  const int oz = (S.ou * sa + S.ov * ca) >> 14, ox = (S.ou * ca - S.ov * sa) >> 14;
  const int aoz = oz < 0 ? -oz : oz, aox = ox < 0 ? -ox : ox;
  const int sw16 = 34 + ((44 * aoz) / (aox + aoz + 64));
  const int rise2 = ((dxs * dxs) + (dzs * dzs)) / ((YS - S.yc) * 8192);
  for (int k = 0; k <= n; k++) {
    const int i = ord[k];
    if (i < n) drawTube(i, xs0[i], qs[i], zz[i]);
    else drawClapper(cx16, zz[n], rise, sx16, sw16, rise2, CXQ + bo);
  }
  // the dawn comes up over a third of a second once the chime is ringing
  const int f = S.fade;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* p = fb + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, (p[0] * f) >> 8, (p[1] * f) >> 8, (p[2] * f) >> 8);
    }
  PFCanvas::present();
}
}  // namespace WindChime
