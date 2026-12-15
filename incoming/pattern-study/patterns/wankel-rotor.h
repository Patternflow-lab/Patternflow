// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wankel Rotor
// Author:  patternflow-lab
// Lineage: the Wankel rotary engine (Felix Wankel, first running engine 1957, year from memory), its housing the epitrochoid and its rotor the inner envelope of it; the geometry, the gas model and the drawing original, pattern round 349
// Twin:    incoming/pattern-study/patterns/wankel-rotor.js (the JavaScript is the source of truth)
//
// The device's copy of Wankel Rotor, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The black LEDs outside each housing cost nothing: a table of the first
// lit LED of every row, built with the housing, starts each row where the wall
// does, and setFrame() has already cleared the rest. A LED in the wall reads
// the wall's distance from a quadrant table (static for a Ratio and a Rotors
// count) and takes a few multiplies for its colour. A LED in the bore adds the
// rotation into the rotor's frame (two additions, because the rotation is
// linear along a row), one reciprocal-table multiply and one read for the
// angle, two reads for the rotor's radius and slope at that angle, and then
// either the rotor body (one read by depth under its edge, a test for the gear
// ring and one for the pinion) or the gas: one read of the noise bitmap, one
// palette read and about twenty multiplies. The middle of the rotor skips the
// angle. No libm call runs at all: the sine is an integer series, the
// arctangent and the arccosine are found by searching it, the square root is
// done by bits, and the clocks are 32-bit integers that wrap by themselves.
// setup() builds the sine (1537 entries), the arctangent (1025), the
// reciprocals (1024), the rotor body (105), the palettes and the noise bitmap
// (4096). A change of the Rotors or Ratio knob, and the first update, rebuild
// the wall table (385), the rotor's radius table (513), the quadrant distance
// table (1700) and the row starts (128) with integer operations, once.
// Nothing is allocated after setup() and the statics come to about 27 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WankelRotor {
const char* NAME = "Wankel Rotor";
const char* const KNOB_LABELS[4] = {"Rotors", "Ratio", "Spark", "Charge"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int LW = 50;  // table reach along the long axis, pixels from the centre
constexpr int LH = 34;  // and across it
constexpr int32_t ONE = 16777216;
constexpr int RBASE = 472;  // rotor turns a microsecond (2^32 to the turn): the shaft at 0.33 a second
constexpr int WALL = 40;    // Q4

// knobs, opening where the Lab opens them
float rotors = 1.0f;
float ratio = 5.0f;
float spark = 0.0f;
float charge = 0.06f;

static const uint32_t OFFC[3] = {1789569707u, 3221225472u, 357913941u};
static const uint32_t OFFN[4] = {0u, 0u, 715827882u, 477218588u};
static const int CYS[3][3] = {{64, 0, 0}, {32, 96, 0}, {22, 64, 106}};

static const int UKEY[13][4] = {
  {0, 12, 40, 128}, {56, 16, 56, 160}, {72, 20, 80, 172}, {88, 30, 128, 176}, {102, 90, 178, 150}, {114, 236, 210, 60}, {122, 255, 236, 140},
  {128, 255, 250, 226}, {136, 244, 222, 170}, {146, 168, 140, 110}, {158, 100, 86, 100}, {176, 70, 70, 112}, {255, 12, 40, 128}};
static const int FKEY[10][4] = {
  {0, 40, 8, 6}, {24, 58, 10, 6}, {48, 96, 16, 8}, {72, 170, 36, 10}, {96, 225, 70, 14},
  {120, 255, 112, 18}, {150, 255, 160, 36}, {190, 255, 210, 90}, {226, 255, 238, 170}, {255, 255, 252, 236}};

// tables
static int16_t QS[1537];   // sine in Q14, a quadrant at 6144 steps a turn
static uint16_t ATAN[1025];  // arctangent of j/1024 in 1/6144 turns
static uint8_t EXPT[256];    // 255 e^(-i/32)
static uint8_t UPAL[768];    // unburnt gas by phase
static uint8_t FPAL[768];    // burnt gas and bloom by heat
static uint8_t BODY[315];    // the rotor body by depth under its edge, Q4, 0..104
static uint8_t NB[4096];     // value noise, 64 by 64 LEDs, a tile of 8 by 8 cells
static int16_t DHQ[LW * LH];  // the wall's distance for each LED of a quadrant, Q4, positive in the bore
static uint16_t RCP[1024];    // 65535 / i
// the housing and rotor for the ratio and the count
static int RH2[385];
static int16_t RHK[385];
static int RR2[513];
static int16_t RRK[513];
static int16_t TH[513], TR[513], SCR[513];
static uint8_t rowH[H], rowX[H];
static int N = 0, K64 = 0, eQ8 = 0, eQ4 = 0, plugY = 0, apexR = 0, MA = 0;
static int Rg2 = 0, invRg = 0, Rs2 = 0, invRs = 0, Hub2 = 0, rIn2 = 0;
static bool vert = false;
// state
static uint32_t a32 = 0xce000000u, p1 = 0u, p2 = 0x5a827999u, p3 = 0x2545f491u, p4 = 0x7f4a7c15u, p5 = 0x1b873593u;
static uint32_t nxc = 0x2a000000u, nyc = 0x71000000u;
static int wob16 = 0, wobT = 0, retarget = 4000000, mQ8 = 256;
static int spark16 = 0, ch8 = 15;
static uint32_t slotA[9];
// per frame
static int cpsA[3], spsA[3], pcxA[3], pcyA[3], wallAmp[3], sparkAmp[3];
static int uidxA[9], FxA[9], FyA[9], f2A[9], invFA[9], b2A[9], invBA[9], HbA[9], ampBA[9], blAmtA[9], fadeA[9];
static uint8_t modeA[9];
static int gR = 0, gG = 0, gB = 0;

// ---- helpers -------------------------------------------------------------------

static inline int32_t mulq(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * b) >> 24); }
static inline int isqrt(int32_t n) {
  uint32_t x = (uint32_t)n, r = 0, b = 1u << 30;
  while (b > x) b >>= 2;
  while (b) {
    if (x >= r + b) {
      x -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return (int)r;
}
static inline int sinU(int a) {
  a %= 6144;
  if (a < 0) a += 6144;
  const bool neg = a >= 3072;
  int q = neg ? a - 3072 : a;
  if (q > 1536) q = 3072 - q;
  return neg ? -QS[q] : QS[q];
}
static inline int cosU(int a) { return sinU(a + 1536); }
// angle of (x, y) in 1/6144 turns, 0..6143, anticlockwise from +x
static inline int atan2u(int y, int x) {
  const int ax = x < 0 ? -x : x;
  const int ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = ATAN[(ay << 10) / ax];
  else a = 1536 - ATAN[(ax << 10) / ay];
  if (x < 0) a = 3072 - a;
  if (y < 0) a = 6144 - a;
  return a >= 6144 ? a - 6144 : a;
}
// the same angle for a LED, the ratio by the reciprocal table; both |x| and |y| are under 1024
static inline int atan2q(int y, int x) {
  const int ax = x < 0 ? -x : x;
  const int ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = ATAN[(ay * RCP[ax]) >> 6];
  else a = 1536 - ATAN[(ax * RCP[ay]) >> 6];
  if (x < 0) a = 3072 - a;
  if (y < 0) a = 6144 - a;
  return a >= 6144 ? a - 6144 : a;
}
// arccosine of v (Q14) in 1/6144 turns, 0..3072
static int acosU(int v) {
  int lo = 0, hi = 3072;
  while (lo < hi) {
    const int mid = (lo + hi) >> 1;
    if (cosU(mid) > v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
static void buildPal(uint8_t* out, const int (*keys)[4], int nk) {
  for (int k = 0; k + 1 < nk; k++) {
    const int* a = keys[k];
    const int* b = keys[k + 1];
    for (int i = a[0]; i <= b[0]; i++)
      for (int c = 0; c < 3; c++) out[i * 3 + c] = (uint8_t)(a[1 + c] + ((b[1 + c] - a[1 + c]) * (i - a[0])) / (b[0] - a[0]));
  }
}

// housing and rotor tables for a ratio and a count
static void rebuild() {
  const int n = N;
  const int K16 = K64 * 16;  // R in Q10 units of e
  // the housing, one quadrant: its radius at each of 385 angles
  int ymax = 0;
  for (int k = 0; k <= 384; k++) {
    const int f = 4 * k;
    const int x = (cosU(3 * f) >> 4) + ((K16 * cosU(f)) >> 14);
    const int y = (sinU(3 * f) >> 4) + ((K16 * sinU(f)) >> 14);
    TH[k] = (int16_t)atan2u(y, x);
    TR[k] = (int16_t)isqrt(x * x + y * y);
    if (y > ymax) ymax = y;
  }
  {
    int k = 0;
    for (int g = 0; g <= 384; g++) {
      const int target = 4 * g;
      while (k < 383 && TH[k + 1] < target) k++;
      const int d = TH[k + 1] - TH[k];
      SCR[g] = (int16_t)(d == 0 ? TR[k] : TR[k] + ((TR[k + 1] - TR[k]) * (target - TH[k])) / d);
    }
  }
  // scale: the housing fits the room the count leaves it
  const int wl = n == 1 ? 118 : 58;
  const int hl = n == 1 ? 58 : (n == 2 ? 60 : 35);
  const int eW = (wl * 262144) / (2 * (K16 + 1024));
  const int eH = (hl * 262144) / (2 * ymax);
  eQ8 = eW < eH ? eW : eH;
  eQ4 = eQ8 >> 4;
  vert = n == 1;
  for (int g = 0; g <= 384; g++) {
    const int rq = (SCR[g] * eQ8) >> 14;
    RH2[g] = rq * rq;
    const int p = SCR[g > 0 ? g - 1 : 1];
    const int nx = SCR[g < 384 ? g + 1 : 383];
    const int rp = ((nx - p) * 977) >> 3;
    const int r = SCR[g];
    const int kq = (r * 65536) / isqrt(r * r + rp * rp);
    RHK[g] = (int16_t)(kq / (2 * rq));
  }
  plugY = (SCR[384] * eQ8) >> 14;
  // the wall's distance for every LED of a quadrant, Q4, positive in the bore: static for a ratio and a count
  for (int j = 0; j < LH; j++)
    for (int i = 0; i < LW; i++) {
      const int g = (atan2u(2 * j + 1, 2 * i + 1) + 2) >> 2;
      const int r2o = ((2 * i + 1) * (2 * i + 1) + (2 * j + 1) * (2 * j + 1)) << 6;
      int d = ((RH2[g] - r2o) * RHK[g]) >> 16;
      d = d < -64 ? -64 : (d > 1023 ? 1023 : d);
      DHQ[j * LW + i] = (int16_t)d;
    }
  // the rotor, half a flank: its radius at each of 513 angles from the apex to the flank middle
  for (int k = 0; k <= 512; k++) {
    const int b = 2 * k;
    const int gm = -k + acosU((-(cosU(3 * k) * 192)) / K64);
    const int A = 6 * k + gm;
    const int x = (cosU(A) >> 4) + ((K16 * cosU(b)) >> 14) - (cosU(gm) >> 4);
    const int y = (sinU(A) >> 4) + ((K16 * sinU(b)) >> 14) - (sinU(gm) >> 4);
    int ang = atan2u(y, x);
    if (ang > 3072) ang -= 6144;
    TH[k] = (int16_t)ang;
    TR[k] = (int16_t)isqrt(x * x + y * y);
  }
  const int PD = (K64 * 13) >> 3;
  {
    int k = 0;
    for (int m2 = 0; m2 <= 512; m2++) {
      const int target = 2 * m2;
      while (k < 511 && TH[k + 1] < target) k++;
      const int d = TH[k + 1] - TH[k];
      int r = d == 0 ? TR[k] : TR[k] + ((TR[k + 1] - TR[k]) * (target - TH[k])) / d;
      const int t = 1024 - target;
      if (t < 560) {
        const int q = (t << 10) / 560;
        const int bb = 1024 - ((q * q) >> 10);
        r -= (PD * ((bb * bb) >> 10)) >> 10;
      }
      SCR[m2] = (int16_t)r;
    }
  }
  for (int m2 = 0; m2 <= 512; m2++) {
    const int rq = (SCR[m2] * eQ8) >> 14;
    RR2[m2] = rq * rq;
    int dR, sc;
    if (m2 == 0) {
      dR = SCR[1] - SCR[0];
      sc = 489;
    } else if (m2 == 512) {
      dR = 0;
      sc = 245;
    } else {
      dR = SCR[m2 + 1] - SCR[m2 - 1];
      sc = 245;
    }
    const int rp = dR * sc;
    const int r = SCR[m2];
    const int kq = (r * 65536) / isqrt(r * r + rp * rp);
    RRK[m2] = (int16_t)(kq / (2 * rq));
  }
  int rmin = SCR[0];
  for (int m2 = 1; m2 <= 512; m2++)
    if (SCR[m2] < rmin) rmin = SCR[m2];
  const int rin = ((rmin * eQ8) >> 14) - 112;
  rIn2 = rin > 0 ? rin * rin : 0;
  apexR = (SCR[0] * eQ8) >> 14;
  MA = 25000 / apexR;
  const int Rg = (21 * eQ4) / 10;
  Rg2 = Rg * Rg;
  invRg = 65536 / (2 * Rg);
  const int Rs = (11 * eQ4) / 10;
  Rs2 = Rs * Rs;
  invRs = 65536 / (2 * Rs);
  const int hub = (5 * eQ4) / 10;
  Hub2 = hub * hub;
  // which housing a row belongs to
  for (int y = 0; y < H; y++) rowH[y] = (uint8_t)(n == 1 ? 0 : (n == 2 ? (y < 64 ? 0 : 1) : (y < 43 ? 0 : (y < 85 ? 1 : 2))));
  // the first LED of each row that is not black, from the left; the row is symmetric, so the last is 63 minus it
  const bool vt = n == 1;
  for (int y = 0; y < H; y++) {
    const int oy2 = 2 * y + 1 - 2 * CYS[n - 1][rowH[y]];
    int x0 = 32;
    for (int x = 0; x < 32; x++) {
      const int ox2 = 2 * x + 1 - 64;
      const int fx2 = vt ? -oy2 : ox2;
      const int fy2 = vt ? -ox2 : -oy2;
      const int ai = (fx2 < 0 ? -fx2 : fx2) >> 1;
      const int aj = (fy2 < 0 ? -fy2 : fy2) >> 1;
      if (ai < LW && aj < LH && DHQ[aj * LW + ai] >= -(WALL + 8)) {
        x0 = x;
        break;
      }
    }
    rowX[y] = (uint8_t)x0;
  }
}

void setup() {
  // sine in Q14 from an integer series: x - x^3/6 + ..., x in Q24 over a quadrant
  for (int i = 0; i <= 1536; i++) {
    const int32_t x = (int32_t)(((int64_t)i * 26353589) / 1536);
    const int32_t x2 = mulq(x, x);
    int32_t t = ONE;
    t = ONE - mulq(x2, t) / 110;
    t = ONE - mulq(x2, t) / 72;
    t = ONE - mulq(x2, t) / 42;
    t = ONE - mulq(x2, t) / 20;
    t = ONE - mulq(x2, t) / 6;
    QS[i] = (int16_t)((mulq(x, t) + 512) >> 10);
  }
  {
    int a = 0;
    for (int j = 0; j <= 1024; j++) {
      while (a < 768 && QS[a + 1] * 1024 <= j * QS[1536 - (a + 1)]) a++;
      ATAN[j] = (uint16_t)a;
    }
  }
  {
    int64_t v = 255 * 65536;
    for (int i = 0; i < 256; i++) {
      EXPT[i] = (uint8_t)(v >> 16);
      v = (v * 63522) / 65536;
    }
  }
  buildPal(UPAL, UKEY, 13);
  buildPal(FPAL, FKEY, 10);
  {
    uint8_t cell[64];
    for (int j = 0; j < 8; j++)
      for (int i = 0; i < 8; i++) {
        uint32_t h = (uint32_t)i * 374761393u + (uint32_t)j * 668265263u;
        h = (h ^ (h >> 13)) * 1274126177u;
        h ^= h >> 16;
        cell[j * 8 + i] = (uint8_t)(h >> 24);
      }
    for (int j = 0; j < 64; j++)
      for (int i = 0; i < 64; i++) {
        const int i0 = i >> 3, j0 = j >> 3, i1 = (i0 + 1) & 7, j1 = (j0 + 1) & 7;
        int fx = (i & 7) * 32 + 16;
        int fy = (j & 7) * 32 + 16;
        fx = (fx * fx * (768 - 2 * fx)) >> 16;
        fy = (fy * fy * (768 - 2 * fy)) >> 16;
        const int n00 = cell[j0 * 8 + i0], n01 = cell[j1 * 8 + i0];
        const int na = n00 + (((cell[j0 * 8 + i1] - n00) * fx) >> 8);
        const int nb = n01 + (((cell[j1 * 8 + i1] - n01) * fx) >> 8);
        NB[j * 64 + i] = (uint8_t)(na + (((nb - na) * fy) >> 8));
      }
  }
  for (int i = 1; i < 1024; i++) RCP[i] = (uint16_t)(65535 / i);
  for (int d = 0; d <= 104; d++) {
    int rr = 62, rg = 70, rb = 100;
    if (d > 64 && d < 104) {
      const int t = d < 84 ? (d - 64) * 12 : (104 - d) * 12;
      rr -= (26 * t) >> 8;
      rg -= (28 * t) >> 8;
      rb -= (36 * t) >> 8;
    }
    if (d < 40) {
      const int t = ((40 - d) * 410) >> 6;
      rr += ((176 - rr) * t) >> 8;
      rg += ((190 - rg) * t) >> 8;
      rb += ((215 - rb) * t) >> 8;
    }
    BODY[d * 3] = (uint8_t)rr;
    BODY[d * 3 + 1] = (uint8_t)rg;
    BODY[d * 3 + 2] = (uint8_t)rb;
  }
  // the first strengths and shifts
  for (int i = 0; i < 9; i++) slotA[i] = esp_random();
  p1 = esp_random();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &rotors, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &ratio, 5.0f, 10.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &spark, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &charge, 0.0f, 1.0f, 1.0f / 48.0f);
  int nn = PFMath::ifloor(rotors + 0.5f);
  nn = nn < 1 ? 1 : (nn > 3 ? 3 : nn);
  int k64 = PFMath::ifloor(ratio * 64.0f + 0.5f);
  k64 = k64 < 320 ? 320 : (k64 > 640 ? 640 : k64);
  const float sp = spark < -1.0f ? -1.0f : (spark > 1.0f ? 1.0f : spark);
  const float ch = charge < 0.0f ? 0.0f : (charge > 1.0f ? 1.0f : charge);
  spark16 = PFMath::ifloor(sp * 65536.0f);
  ch8 = PFMath::ifloor(ch * 256.0f);
  if (nn != N || k64 != K64) {
    N = nn;
    K64 = k64;
    rebuild();
  }

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  // the clocks of the speed and the load
  p1 += us * 181u;
  p2 += us * 463u;
  p3 += us * 1047u;
  p4 += us * 139u;
  p5 += us * 313u;
  nxc += us * 10u;
  nyc -= us * 7u;
  retarget -= (int)us;
  if (retarget <= 0) {
    wobT = (int)((esp_random() >> 16) & 0xffffu) - 32768;
    retarget = 5000000 + (int)(esp_random() % 7000000u);
  }
  const int usc = (us >> 8) > 4095u ? 4095 : (int)(us >> 8);
  wob16 += ((wobT - wob16) * usc) >> 13;
  const int sinSum = (sinU((int)(((p1 >> 16) * 6144u) >> 16)) * 40 + sinU((int)(((p2 >> 16) * 6144u) >> 16)) * 22 + sinU((int)(((p3 >> 16) * 6144u) >> 16)) * 10) >> 14;
  mQ8 = 256 + sinSum + ((wob16 * 70) >> 16);
  const int rate = (RBASE * mQ8) >> 8;
  const uint32_t a0 = a32;
  a32 = a0 + us * (uint32_t)rate;
  // a chamber that wraps to the start of intake draws its next firing
  for (int i = 0; i < N; i++)
    for (int c = 0; c < 3; c++) {
      const uint32_t off = OFFN[N] * (uint32_t)i + OFFC[c];
      if ((uint32_t)(a32 + off) < (uint32_t)(a0 + off)) slotA[i * 3 + c] = esp_random();
    }
}

// the colour of the gas at a point of a chamber, in the rotor's frame
static inline void gas(int j, int qx, int qy, int th, int dmin, int kProx, int nox, int noy) {
  const int delta = (th & 2047) - 1024;  // along the chamber, trailing apex to leading
  const int nv = NB[(((qy + noy) >> 4) & 63) * 64 + (((qx + nox) >> 4) & 63)];
  const int idx = (uidxA[j] + ((delta * 14) >> 10) + (((nv - 128) * 24) >> 8)) & 255;
  int r = UPAL[idx * 3], g = UPAL[idx * 3 + 1], b = UPAL[idx * 3 + 2];
  if (modeA[j]) {
    const int ex = qx - FxA[j];
    const int ey = qy - FyA[j];
    const int rho2 = ex * ex + ey * ey;
    int cov = 256;
    if (modeA[j] == 1) {
      cov = 0;
      if (rho2 < f2A[j]) {
        const int fr = (((f2A[j] - rho2) * invFA[j]) >> 20) * 3;
        cov = fr > 256 ? 256 : fr;
      }
    }
    if (cov > 0) {
      int heat = HbA[j] + ((delta * 20) >> 10) + (((nv - 128) * 60) >> 8);
      heat = heat < 0 ? 0 : (heat > 255 ? 255 : heat);
      const int amp = ampBA[j];
      if (amp > 4 && rho2 < b2A[j]) {
        const int fb = ((b2A[j] - rho2) * invBA[j]) >> 20;
        const int hb = (((fb * fb) >> 8) * amp) >> 8;
        heat += (hb * (255 - heat)) >> 8;
        if (heat > 255) heat = 255;
      }
      cov = (cov * fadeA[j]) >> 8;
      r += ((FPAL[heat * 3] - r) * cov) >> 8;
      g += ((FPAL[heat * 3 + 1] - g) * cov) >> 8;
      b += ((FPAL[heat * 3 + 2] - b) * cov) >> 8;
    }
  }
  const int bl = blAmtA[j];
  if (bl > 0) {
    const int wp = 255 - ((dmin * kProx) >> 8);
    if (wp > 0) {
      const int w = (bl * wp) >> 8;
      const int hi = 130 + (bl >> 2);
      r += ((FPAL[hi * 3] - r) * w) >> 9;
      g += ((FPAL[hi * 3 + 1] - g) * w) >> 9;
      b += ((FPAL[hi * 3 + 2] - b) * w) >> 9;
    }
  }
  const int sc = 230 + ((nv * 52) >> 8);
  r = (r * sc) >> 8;
  g = (g * sc) >> 8;
  b = (b * sc) >> 8;
  gR = r > 255 ? 255 : r;
  gG = g > 255 ? 255 : g;
  gB = b > 255 ? 255 : b;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (N == 0) {
    PFCanvas::present();
    return;
  }
  const int n = N;
  const int s16 = spark16;
  const int early = s16 < 0 ? -s16 : 0;
  const int late = s16 > 0 ? s16 : 0;
  const int nox = (int)(nxc >> 20);
  const int noy = (int)(nyc >> 20);
  const int load8 = 256 + ((sinU((int)(((p4 >> 16) * 6144u) >> 16)) * 22 + sinU((int)(((p5 >> 16) * 6144u) >> 16)) * 14) >> 14);

  const uint32_t us32 = 2147483648u + (uint32_t)(s16 * 11141);
  const uint32_t tauInt = 2147483648u - (uint32_t)(s16 * 11141);
  const int RQ = apexR;

  // where the flame starts in each chamber's frame: the plug, as the rotor stood when it fired, pulled 1.2 LEDs into the gas
  int fx0[3], fy0[3];
  for (int c = 0; c < 3; c++) {
    const int ps = (512 + ((s16 * 737) >> 16) - 2048 * c + 12288) % 6144;
    const int as = (ps * 3) % 6144;
    const int dx = -((eQ4 * cosU(as)) >> 14);
    const int dy = plugY - ((eQ4 * sinU(as)) >> 14);
    const int cp = cosU(ps);
    const int sp = sinU(ps);
    int fx = (dx * cp + dy * sp) >> 14;
    int fy = (-dx * sp + dy * cp) >> 14;
    const int len = isqrt(fx * fx + fy * fy);
    if (len > 19) {
      fx = (fx * (len - 19)) / len;
      fy = (fy * (len - 19)) / len;
    }
    fx0[c] = fx;
    fy0[c] = fy;
  }

  const int spreadQ4 = 40 + ((112 * ch8) >> 8);
  const int kProx = 65280 / spreadQ4;
  const int wallSpreadQ4 = (3 + ((12 * ch8) >> 8)) * 16;
  const int kWall = 65280 / wallSpreadQ4;

  // per rotor and chamber
  for (int i = 0; i < n; i++) {
    const uint32_t a = a32 + OFFN[n] * (uint32_t)i;
    const int psi = (int)(((a >> 16) * 6144u) >> 16);
    cpsA[i] = cosU(psi);
    spsA[i] = sinU(psi);
    const int al = (psi * 3) % 6144;
    pcxA[i] = (eQ4 * cosU(al)) >> 14;
    pcyA[i] = (eQ4 * sinU(al)) >> 14;
    int wallMax = 0;
    int spk = 0;
    for (int c = 0; c < 3; c++) {
      const int j = i * 3 + c;
      const uint32_t u32 = a + OFFC[c];
      const int uidx = (int)(u32 >> 24);
      const uint32_t tau32 = u32 - us32;
      uidxA[j] = uidx;
      ampBA[j] = 0;
      blAmtA[j] = 0;
      if (tau32 >= tauInt) {
        modeA[j] = 0;
        continue;
      }
      const int tau16 = (int)(tau32 >> 16);
      const uint32_t slot = slotA[j];
      int strength = 192 + (int)(slot & 63u);
      if (((slot >> 8) & 15u) == 0) strength = 118;
      const int jx = ((int)((slot >> 12) & 255u) - 128) >> 2;
      const int jy = ((int)((slot >> 20) & 255u) - 128) >> 2;
      FxA[j] = fx0[c] + jx;
      FyA[j] = fy0[c] + jy;
      // the front: fast, covers the chamber
      const int Tf = 1500 + (((s16 + 65536) * 5000) >> 17);
      int x = (tau16 * 256) / Tf;
      x = x > 256 ? 256 : x;
      modeA[j] = x >= 256 ? 2 : 1;
      const int ease = 256 - (((256 - x) * (256 - x)) >> 8);
      const int fFull = (RQ * 17) >> 3;
      const int fq = 24 + (((fFull - 24) * ease) >> 8);
      f2A[j] = fq * fq;
      invFA[j] = 268435456 / (fq * fq);
      // the bloom
      int xb = (tau16 * 256) / 1600;
      xb = xb > 256 ? 256 : xb;
      const int easeb = 256 - (((256 - xb) * (256 - xb)) >> 8);
      const int bmax = ((((RQ * (87 + ((230 * ch8) >> 8))) >> 8) * load8) >> 8);
      const int bq = 28 + (((bmax - 28) * easeb) >> 8);
      b2A[j] = bq * bq;
      invBA[j] = 268435456 / (bq * bq);
      const int L = ((((3400 * (256 + 2 * ch8)) >> 8) * (256 + ((late * 154) >> 16))) >> 8);
      int ei = (tau16 * 32) / L;
      ei = ei > 255 ? 255 : ei;
      const int A0 = 255 + ((early * 90) >> 16);
      const int amp = (((A0 * EXPT[ei]) >> 8) * strength) >> 8;
      ampBA[j] = amp;
      // the burnt gas cools
      int eb = (tau16 * 6) / L;
      eb = eb > 255 ? 255 : eb;
      const int Hb0 = 150 + ((90 * ch8) >> 8);
      int cb = 0;
      if (u32 < 3221225472u) cb = (16384 + cosU(((int)(u32 >> 20) * 3) % 6144)) >> 7;
      int hb = 30 + (((Hb0 - 30) * EXPT[eb]) >> 8) + ((cb * 70) >> 8);
      hb = hb > 255 ? 255 : hb;
      HbA[j] = hb;
      // fade back to intake as the chamber closes toward the bottom of the waist
      int fd = (int)((tauInt - tau32) / 671088u);
      fd = fd > 256 ? 256 : fd;
      fadeA[j] = fd;
      if (amp > wallMax) wallMax = amp;
      if (tau16 < 1500) {
        int se = (tau16 * 32) / 260;
        se = se > 255 ? 255 : se;
        const int sa = (EXPT[se] * strength) >> 8;
        if (sa > spk) spk = sa;
      }
    }
    wallAmp[i] = wallMax;
    sparkAmp[i] = spk;
    // the heat that reaches the neighbours
    for (int c = 0; c < 3; c++) {
      const int a1 = ampBA[i * 3 + ((c + 1) % 3)];
      const int a2 = ampBA[i * 3 + ((c + 2) % 3)];
      const int m = a1 > a2 ? a1 : a2;
      blAmtA[i * 3 + c] = (m * (60 + ((195 * ch8) >> 8))) >> 8;
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    const int h = rowH[y];
    const int oy2 = 2 * y + 1 - 2 * CYS[n - 1][h];
    const int cx = pcxA[h], cy = pcyA[h], cps = cpsA[h], sps = spsA[h];
    // the rotation of a LED into the rotor's frame is linear in x, so each step adds a constant
    const int xs = rowX[y];
    const int ox0 = 2 * xs + 1 - 64;
    int fx2 = vert ? -oy2 : ox0;
    int fy2 = vert ? -ox0 : -oy2;
    const int sx2 = vert ? 0 : 2;
    const int sy2 = vert ? -2 : 0;
    int Sx = (fx2 * 8 - cx) * cps + (fy2 * 8 - cy) * sps;
    int Sy = (fy2 * 8 - cy) * cps - (fx2 * 8 - cx) * sps;
    const int dSx = sx2 * 8 * cps + sy2 * 8 * sps;
    const int dSy = sy2 * 8 * cps - sx2 * 8 * sps;
    for (int x = xs; x < FRAME_W - xs; x++, fx2 += sx2, fy2 += sy2, Sx += dSx, Sy += dSy) {
      const int ai = (fx2 < 0 ? -fx2 : fx2) >> 1;
      const int aj = (fy2 < 0 ? -fy2 : fy2) >> 1;
      if (ai >= LW || aj >= LH) continue;
      const int dh = DHQ[aj * LW + ai];  // Q4, positive in the bore
      if (dh < -(WALL + 8)) continue;
      int R, G, B;
      int wr = 0, wg = 0, wb = 0;
      if (dh < 8) {
        // the wall: bright inside, darker toward the outside
        int wt = dh >= 0 ? 0 : ((-dh) * 205) >> 5;
        wt = wt > 256 ? 256 : wt;
        wr = 150 + (((74 - 150) * wt) >> 8);
        wg = 164 + (((86 - 164) * wt) >> 8);
        wb = 194 + (((112 - 194) * wt) >> 8);
        if (fy2 > 0) {
          if (ai < 2) {
            wr = 236;
            wg = 240;
            wb = 252;
          }
          const int wa = wallAmp[h];
          if (wa > 0 && ai * 16 < wallSpreadQ4) {
            const int wwt = ((255 - ((ai * 16 * kWall) >> 8)) * wa) >> 8;
            if (wwt > 0) {
              const int hi = (120 + (wwt >> 1)) > 255 ? 255 : 120 + (wwt >> 1);
              const int mw = wwt > 255 ? 256 : wwt;
              wr += ((FPAL[hi * 3] - wr) * mw) >> 8;
              wg += ((FPAL[hi * 3 + 1] - wg) * mw) >> 8;
              wb += ((FPAL[hi * 3 + 2] - wb) * mw) >> 8;
            }
          }
        }
        if (dh < -WALL + 8) {
          const int t0 = (dh + WALL + 8) * 16;
          const int t = t0 < 0 ? 0 : (t0 > 255 ? 256 : t0);
          wr = (wr * t) >> 8;
          wg = (wg * t) >> 8;
          wb = (wb * t) >> 8;
        }
      }
      if (dh < -8) {
        PFCanvas::setPixel(x, y, (uint8_t)wr, (uint8_t)wg, (uint8_t)wb);
        continue;
      }
      // the gas side: round the rotor centre
      const int qx = Sx >> 14;
      const int qy = Sy >> 14;
      const int r2 = qx * qx + qy * qy;
      int th = 0, c = 0, m = 1024, dr = -1000;
      if (r2 >= rIn2) {
        th = atan2q(qy, qx);
        c = th >> 11;
        const int fold = th & 2047;
        m = fold <= 1024 ? fold : 2048 - fold;
        const int m2 = m >> 1;
        dr = ((r2 - RR2[m2]) * RRK[m2]) >> 16;  // Q4, positive in the gas
      }
      if (dr > 8) {
        const int j = h * 3 + c;
        const int dmin = dh < dr ? dh : dr;
        gas(j, qx, qy, th, dmin, kProx, nox, noy);
        R = gR;
        G = gG;
        B = gB;
      } else {
        // rotor, with its rim, ring, pinion
        const int depth = dr < 0 ? -dr : 0;
        const int bi = (depth < 104 ? depth : 104) * 3;
        int rr = BODY[bi], rg = BODY[bi + 1], rb = BODY[bi + 2];
        const int dg = ((r2 - Rg2) * invRg) >> 16;
        const int adg = dg < 0 ? -dg : dg;
        if (adg < 20) {
          const int t = (20 - adg) * 13;
          rr += ((214 - rr) * t) >> 8;
          rg += ((170 - rg) * t) >> 8;
          rb += ((86 - rb) * t) >> 8;
        }
        const int r2o = ((2 * ai + 1) * (2 * ai + 1) + (2 * aj + 1) * (2 * aj + 1)) << 6;
        const int ds = ((Rs2 - r2o) * invRs) >> 16;
        if (ds > -8) {
          int t = (ds + 8) * 16;
          t = t > 256 ? 256 : t;
          int pr = 120, pg = 134, pb = 162;
          if (r2o < Hub2) {
            pr = 200;
            pg = 208;
            pb = 222;
          }
          rr += ((pr - rr) * t) >> 8;
          rg += ((pg - rg) * t) >> 8;
          rb += ((pb - rb) * t) >> 8;
        }
        // apex seals
        if (m < MA && dr > -40) {
          const int arc = (m * apexR * 67) >> 16;
          const int d2 = arc * arc + dr * dr;
          if (d2 < 676) {
            const int t = ((676 - d2) * 256) / 676;
            rr += ((255 - rr) * t) >> 8;
            rg += ((252 - rg) * t) >> 8;
            rb += ((238 - rb) * t) >> 8;
          }
        }
        R = rr;
        G = rg;
        B = rb;
        if (dr > -8) {
          const int j = h * 3 + c;
          gas(j, qx, qy, th, dh < 0 ? 0 : dh, kProx, nox, noy);
          const int t = (8 - dr) * 16;
          R = gR + (((rr - gR) * t) >> 8);
          G = gG + (((rg - gG) * t) >> 8);
          B = gB + (((rb - gB) * t) >> 8);
        }
      }
      if (dh < 8) {
        const int t = (dh + 8) * 16;
        R = wr + (((R - wr) * t) >> 8);
        G = wg + (((G - wg) * t) >> 8);
        B = wb + (((B - wb) * t) >> 8);
      }
      if (fy2 > 0 && ai < 8) {
        const int sa = sparkAmp[h];
        if (sa > 6) {
          const int sx = fx2 * 8;
          const int sy = fy2 * 8 - plugY;
          const int d2 = sx * sx + sy * sy;
          if (d2 < 16384) {
            const int w = (((16384 - d2) >> 6) * sa) >> 8;
            const int w2 = (w * w) >> 8;
            R += ((226 - R) * w2) >> 8;
            G += ((238 - G) * w2) >> 8;
            B += ((255 - B) * w2) >> 8;
          }
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)R, (uint8_t)G, (uint8_t)B);
    }
  }
  PFCanvas::present();
}
}  // namespace WankelRotor
