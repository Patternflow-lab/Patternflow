// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Coccosphere
// Author:  patternflow-lab
// Lineage: coccoliths and coccospheres, the chalk plates and the shell they make (Thomas Huxley named the plates in 1857 and George Wallich the sphere about 1860, years from memory); the Fibonacci lattice on a sphere (Alvaro Gonzalez, 2010, year from memory); the drawing, the painter's order of the tiles and the wear that is a function of the knob original, pattern round 335
// Twin:    incoming/pattern-study/patterns/coccosphere.js (the JavaScript is the source of truth)
//
// The device's copy of Coccosphere, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. After setup() nothing calls libm and nothing allocates. setup() builds
// a 1024-step sine, an arctangent, a square root, a reciprocal, the pearl
// palette (64 hues of 32 levels), the radial and sheen profiles and the cell's
// shading, and takes one 24 KB frame from PFMem. A frame is the water (8192
// LEDs, one sine read each), twelve soft specks, the cell, and the visible
// plates far to near. A plate costs a 2 by 2 matrix from the screen back into
// the plate plane, a 64-step sheen table, and a walk down its rows that finds
// where each row enters and leaves the halo from the row above. A LED inside
// the rim takes a square-root read, a multiply and an arctangent read for the
// angle, one tooth coordinate, a profile read, a sheen read and a palette read:
// about 3500 LEDs at the opening, 6600 at Overlap 1. The branches are
// arithmetic where a LED can go either way, because the teeth make that
// unpredictable. The statics come to about 31.6 KB. The clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Coccosphere {
const char* NAME = "Coccosphere";
const char* const KNOB_LABELS[4] = {"Plates", "Teeth", "Overlap", "Acid"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int RP16 = 440;               // radius of the plate seats, 27.5 LED, in sixteenths
constexpr int RB16 = 416;               // radius of the cell, 26 LED
constexpr int RB2Q = (RB16 * RB16) >> 6;
constexpr int SPAN = 307;               // how far the knob runs from a plate's first wear to its letting go
constexpr int R1 = 410;                 // the inner ring ends here, 0.40 of the plate radius, in 1/1024
constexpr int MAXP = 40;
constexpr int LX = -7373, LY = -9011, LZ = 11469;  // the lamp, up left and in front (Q14)
constexpr int HX = -4001, HY = -4890, HZ = 15116;  // half way between lamp and viewer (Q14)
// the clocks tick this many steps of a 2^32 turn a microsecond
constexpr uint32_t RSN = 24, RS = 34, RT1 = 70, RT2 = 44, RA = 18, RA2 = 60, RX1 = 116, RX2 = 81, RY1 = 100, RY2 = 148, RSH = 53;

// knobs, opening where the Lab opens them
float plates = 0.0f;
float teeth = 2.0f;
float overlap = 0.0f;
float acid = 0.06f;

int16_t SIN[1024];      // Q14, 1024 steps a turn
int16_t ATAN[1025];     // atan(i / 1024) in 4096 steps a turn, 0..512
uint16_t SQ[1664];      // rho in 1/1024 from rho squared in 1/1024
uint32_t RC[1280];      // 2^26 over d, rounded up: a ratio of two plane coordinates is a multiply and a shift
uint8_t TTAB[41];       // tooth counts
int32_t DEL[MAXP + 1];  // neighbour spacing of the lattice
uint8_t SPECP[129];
uint8_t BR[300];  // the rim of a plate reads past 255, where both tables are 0
uint8_t GAPR[300];
uint8_t PAL[64 * 32 * 3];
uint8_t BZ[RB2Q + 1];
uint8_t SPB[256];
uint8_t SEATP[300];
uint8_t WROW[FRAME_H * 3];

uint32_t seed = 0;
int N = 0, T = 0, ovq = 0, aq = 0, r16 = 0;
uint32_t oS, oT1, oT2, oA, oA2, dX1, dX2, dY1, dY2, shc, snow;
uint32_t fp[MAXP];
int rate[MAXP];
int hOn[MAXP], hAng[MAXP], hHue[MAXP], hSway[MAXP], hTum[MAXP];
int16_t P[MAXP * 9];
int M[9], Mk[9];
int32_t IT[MAXP * 12];
int ITw[MAXP], ITa[MAXP], ITd[MAXP], ITr[MAXP], ITi[MAXP];
int KEY[MAXP], ORD[MAXP];
int32_t SIT[MAXP * 12];
int sn = 0;
int TIP[32], SPEC[65], HUE[65], SLOPE[65];
uint8_t* fb = nullptr;
int cxc = 512, cyc = 880, expo = 72;

inline uint32_t hash32(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  return x ^ (x >> 16);
}

inline uint32_t isqrt(uint32_t n) {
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
  return r;
}

// the lattice for n plates: seat and the two directions that lie in the plate (Q14)
inline void lattice(int n) {
  N = n;
  for (int i = 0; i < n; i++) {
    const int z = ((n - 2 * i - 1) << 14) / n;
    const int s = (int)isqrt((uint32_t)(268435456 - z * z));
    const int idx = (((i * 25032) & 65535) >> 6) & 1023;
    const int cs = SIN[(idx + 256) & 1023], sy = SIN[idx];
    const int px = (s * cs) >> 14, py = (s * sy) >> 14;
    const int t1x = -sy, t1y = cs, t1z = 0;
    const int t2x = (-z * cs) >> 14, t2y = (-z * sy) >> 14, t2z = s;
    const int a = hAng[i];
    const int ca = SIN[(a + 256) & 1023], sa = SIN[a];
    const int o = i * 9;
    P[o] = (int16_t)px; P[o + 1] = (int16_t)py; P[o + 2] = (int16_t)z;
    P[o + 3] = (int16_t)((t1x * ca + t2x * sa) >> 14); P[o + 4] = (int16_t)((t1y * ca + t2y * sa) >> 14); P[o + 5] = (int16_t)((t1z * ca + t2z * sa) >> 14);
    P[o + 6] = (int16_t)((-t1x * sa + t2x * ca) >> 14); P[o + 7] = (int16_t)((-t1y * sa + t2y * ca) >> 14); P[o + 8] = (int16_t)((-t1z * sa + t2z * ca) >> 14);
  }
}

// the ball's turn from five clocks: spin about its own axis, the axis tilted from the view and swung round
inline void orient(int* Mo, uint32_t cA, uint32_t cA2, uint32_t cT1, uint32_t cT2, uint32_t cS) {
  const int a = (int)((cA >> 22) + (uint32_t)((SIN[cA2 >> 22] * 40) >> 14)) & 1023;
  const int b = (170 + ((SIN[cT1 >> 22] * 80) >> 14) + ((SIN[cT2 >> 22] * 40) >> 14)) & 1023;
  const int c = (int)(cS >> 22);
  const int ca = SIN[(a + 256) & 1023], sa = SIN[a], cb = SIN[(b + 256) & 1023], sb = SIN[b], cc = SIN[(c + 256) & 1023], sc = SIN[c];
  const int r10 = (cb * sc) >> 14, r11 = (cb * cc) >> 14, r12 = -sb;
  const int r20 = (sb * sc) >> 14, r21 = (sb * cc) >> 14;
  Mo[0] = (ca * cc - sa * r10) >> 14; Mo[1] = (-ca * sc - sa * r11) >> 14; Mo[2] = (-sa * r12) >> 14;
  Mo[3] = (sa * cc + ca * r10) >> 14; Mo[4] = (-sa * sc + ca * r11) >> 14; Mo[5] = (ca * r12) >> 14;
  Mo[6] = r20; Mo[7] = r21; Mo[8] = cb;
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i <= 1024; i++)
    ATAN[i] = (int16_t)PFMath::ifloor(atanf((float)i / 1024.0f) * (4096.0f / TWO_PI) + 0.5f);
  for (int i = 0; i < 1664; i++) SQ[i] = (uint16_t)PFMath::ifloor(sqrtf((float)i / 1024.0f) * 1024.0f + 0.5f);
  for (uint32_t d = 1; d < 1280; d++) RC[d] = (67108864u + d - 1u) / d;
  for (int j = 0; j <= 40; j++) TTAB[j] = (uint8_t)PFMath::ifloor(6.0f * powf(2.0f, (float)j / 20.0f) + 0.5f);
  for (int n = 8; n <= MAXP; n++) DEL[n] = PFMath::ifloor((3.809f / sqrtf((float)n)) * 1024.0f * 64.0f / TWO_PI + 0.5f);
  for (int i = 0; i <= 128; i++) SPECP[i] = (uint8_t)PFMath::ifloor(255.0f * powf((float)i / 128.0f, 16.0f) + 0.5f);
  for (int i = 0; i < 256; i++) {
    const float r = (float)i / 256.0f;
    float v;
    if (r < 0.4f) {
      float t = (r - 0.12f) / 0.28f;
      t = t < 0.0f ? 0.0f : t > 1.0f ? 1.0f : t;
      v = 130.0f + 125.0f * powf(sinf(PI * t), 0.7f);
    } else if (r < 0.45f) {
      v = 110.0f + 40.0f * ((r - 0.4f) / 0.05f);
    } else {
      v = 150.0f + 90.0f * ((r - 0.45f) / 0.55f) + (r > 0.93f ? 25.0f * ((r - 0.93f) / 0.07f) : 0.0f);
    }
    BR[i] = (uint8_t)PFMath::ifloor((v > 255.0f ? 255.0f : v) + 0.5f);
  }
  for (int i = 0; i < 256; i++) {
    float t = ((float)i / 256.0f - 0.4f) / 0.35f;
    t = t < 0.0f ? 0.0f : t > 1.0f ? 1.0f : t;
    GAPR[i] = (uint8_t)PFMath::ifloor(255.0f * t * t * (3.0f - 2.0f * t) + 0.5f);
  }
  {
    static const int KEY_COL[6][3] = {{255, 244, 222}, {255, 214, 208}, {214, 184, 250}, {168, 190, 255}, {130, 236, 232}, {200, 250, 220}};
    static const int DEEP[3] = {6, 26, 38};
    for (int h = 0; h < 64; h++) {
      const int f = h * 6, seg = f >> 6, t = f & 63;
      const int* A = KEY_COL[seg];
      const int* B = KEY_COL[(seg + 1) % 6];
      for (int v = 0; v < 32; v++) {
        const int tq = v * 8 + 4;
        for (int c = 0; c < 3; c++) {
          const int hi = A[c] + (((B[c] - A[c]) * t) >> 6);
          const int dk = ((hi * 30) >> 8) + ((DEEP[c] * 226) >> 8);
          int col = dk + (((hi - dk) * tq) >> 8);
          if (tq > 216) col += ((255 - col) * (tq - 216)) >> 7;
          PAL[((h << 5) + v) * 3 + c] = (uint8_t)col;
        }
      }
    }
  }
  for (int i = 0; i <= RB2Q; i++) BZ[i] = (uint8_t)PFMath::ifloor(255.0f * sqrtf(1.0f - (float)i / (float)RB2Q) + 0.5f);
  for (int i = 0; i < 256; i++) SPB[i] = (uint8_t)PFMath::ifloor(255.0f * powf((float)i / 255.0f, 24.0f) + 0.5f);
  for (int i = 0; i < 300; i++) {
    const float r = (float)i / 256.0f;
    float g = 1.0f - (r > 0.93f ? r - 0.93f : 0.93f - r) / 0.16f;
    g = g < 0.0f ? 0.0f : g;
    float dot = 1.0f - r / 0.12f;
    dot = dot < 0.0f ? 0.0f : dot;
    const float sg = g * g * (3.0f - 2.0f * g);
    const float m = sg > 0.8f * dot ? sg : 0.8f * dot;
    SEATP[i] = (uint8_t)PFMath::ifloor(255.0f * m + 0.5f);
  }
  for (int y = 0; y < FRAME_H; y++) {
    const float g = (float)(y * 256) / (float)FRAME_H;
    WROW[y * 3] = (uint8_t)PFMath::ifloor(6.0f - (4.0f * g) / 256.0f + 0.5f);
    WROW[y * 3 + 1] = (uint8_t)PFMath::ifloor(34.0f - (24.0f * g) / 256.0f + 0.5f);
    WROW[y * 3 + 2] = (uint8_t)PFMath::ifloor(44.0f - (28.0f * g) / 256.0f + 0.5f);
  }
  fb = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);

  // this boot's one random draw: the order in which plates give way, where the clocks start
  seed = esp_random();
  oS = hash32(seed ^ 0x1001u); oT1 = hash32(seed ^ 0x1002u); oT2 = hash32(seed ^ 0x1003u);
  oA = hash32(seed ^ 0x1004u); oA2 = hash32(seed ^ 0x1005u);
  snow = hash32(seed ^ 0x100bu);
  dX1 = hash32(seed ^ 0x1006u); dX2 = hash32(seed ^ 0x1007u); dY1 = hash32(seed ^ 0x1008u); dY2 = hash32(seed ^ 0x1009u);
  shc = hash32(seed ^ 0x100au);
  for (int i = 0; i < MAXP; i++) {
    const uint32_t h = hash32(seed + (uint32_t)(i + 1) * 0x9e3779b1u);
    hOn[i] = (int)(h >> 24);
    hAng[i] = (int)((h >> 8) & 1023);
    hHue[i] = (int)((h >> 2) & 63);
    hSway[i] = (int)((h >> 12) & 1023);
    hTum[i] = (int)((h >> 18) & 1023);
    rate[i] = 96 + (int)((h >> 5) & 63);
    fp[i] = hash32(h ^ 0x5bd1e995u);
  }
  N = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &plates, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &teeth, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &overlap, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &acid, 0.0f, 1.0f, 1.0f / 48.0f);
  const int q1 = PFMath::ifloor(PFMath::clamp(plates, -1.0f, 1.0f) * 1024.0f + 0.5f);
  const int q2 = PFMath::ifloor(PFMath::clamp(teeth, 0.0f, 4.0f) * 1024.0f + 0.5f);
  const int q3 = PFMath::ifloor(PFMath::clamp(overlap, -1.0f, 1.0f) * 1024.0f + 0.5f);
  const int q4 = PFMath::ifloor(PFMath::clamp(acid, 0.0f, 1.0f) * 1024.0f + 0.5f);
  const int n = 28 + (((q1 < 0 ? 20 * q1 : 12 * q1) + 512) >> 10);
  if (n != N) lattice(n);
  T = TTAB[(q2 * 10 + 512) >> 10];
  ovq = 560 + (q3 < 0 ? (q3 * 180) >> 10 : (q3 * 240) >> 10);
  aq = q4;
  int al = (DEL[n] * ovq) >> 16;
  if (al > 155) al = 155;
  r16 = (RP16 * SIN[al]) >> 14;

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  oS += us * RS;
  oT1 += us * RT1;
  oT2 += us * RT2;
  oA += us * RA;
  oA2 += us * RA2;
  dX1 += us * RX1;
  dX2 += us * RX2;
  dY1 += us * RY1;
  dY2 += us * RY2;
  shc += us * RSH;
  snow += us * RSN;
  for (int i = 0; i < MAXP; i++) fp[i] += us * (uint32_t)rate[i];
}

// marine snow: soft specks of drifting chalk, each on a track of its own, near ones brighter, bigger and faster
void snowfall() {
  const int s16 = (int)(snow >> 16);
  for (int i = 0; i < 12; i++) {
    const uint32_t h = hash32(seed + (uint32_t)(i + 201) * 0x27d4eb2fu);
    const int kk = 1 + (i % 3), rr = 28 + kk * 10;
    const int yq = ((((s16 * kk) & 65535) * 2304) >> 16) + (int)((h >> 8) % 2304u);
    const int cy16 = (yq % 2304) - 128;
    const int cx16 = ((((int)((h >> 20) & 1023)) * 1000) >> 10) + ((SIN[((s16 >> 5) * kk + (int)(h & 1023)) & 1023] * 40) >> 14);
    const int rad = rr;
    int x0 = (cx16 - rad) >> 4, x1 = (cx16 + rad) >> 4;
    int y0 = (cy16 - rad) >> 4, y1 = (cy16 + rad) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
    const int pk = 22 + kk * 14;
    const int m = (rad * rad) >> 4;
    for (int y = y0; y <= y1; y++) {
      const int dy = y * 16 + 8 - cy16;
      for (int x = x0; x <= x1; x++) {
        const int dx = x * 16 + 8 - cx16;
        const int d2 = (dx * dx + dy * dy) >> 4;
        if (d2 >= m) continue;
        const int f = ((m - d2) * 256) / m;
        const int a = (((f * f) >> 8) * pk) >> 8;
        const int o = (y * FRAME_W + x) * 3;
        fb[o] = (uint8_t)(fb[o] + ((a * 150) >> 8));
        fb[o + 1] = (uint8_t)(fb[o + 1] + ((a * 230) >> 8));
        fb[o + 2] = (uint8_t)(fb[o + 2] + ((a * 220) >> 8));
      }
    }
  }
}

// water: a colour for every row, a halo round the ball and slow bands of light
void water() {
  const int shv = (int)(shc >> 22);
  for (int y = 0; y < FRAME_H; y++) {
    const int r0 = WROW[y * 3], g0 = WROW[y * 3 + 1], b0 = WROW[y * 3 + 2];
    const int dy = y * 16 + 8 - cyc;
    for (int x = 0; x < FRAME_W; x++) {
      const int dx = x * 16 + 8 - cxc;
      const int d2 = (dx * dx + dy * dy) >> 8;
      int glow = 0;
      if (d2 < 1600) glow = ((1600 - d2) * (1600 - d2)) >> 14;
      const int band = (SIN[(((x * 11 + y * 5) & 1023) + shv) & 1023] + 16384) >> 11;
      const int o = (y * FRAME_W + x) * 3;
      fb[o] = (uint8_t)(r0 + (glow >> 5));
      fb[o + 1] = (uint8_t)(g0 + (glow >> 2) + (band >> 1));
      fb[o + 2] = (uint8_t)(b0 + (glow >> 2) + (band >> 1));
    }
  }
}

// is this column of the row inside the plate's halo: the plane coordinates, in range and not past the rim
inline bool insideAt(int dx, int ub, int vb, int sux, int svx, int rmax2) {
  const int u = (ub + dx * sux) >> 12, v = (vb + dx * svx) >> 12;
  if ((unsigned)(u + 1536) > 3072u || (unsigned)(v + 1536) > 3072u) return false;
  return ((u * u + v * v) >> 10) <= rmax2;
}

void plate(int k, bool far) {
  const int o = k * 12;
  const int cx16 = IT[o], cy16 = IT[o + 1];
  const int Nx = IT[o + 2], Ny = IT[o + 3], Nz = IT[o + 4];
  const int E1x = IT[o + 5], E1y = IT[o + 6], E1z = IT[o + 7], E2x = IT[o + 8], E2y = IT[o + 9], E2z = IT[o + 10];
  const int wear = ITw[k], alpha = ITa[k], dim = ITd[k], rp = ITr[k], pid = ITi[k];
  const int nzAbs = Nz < 0 ? -Nz : Nz;
  if (nzAbs < 900 || alpha == 0) return;

  const int den = Nz * rp;
  const int Cux = (int)(((int64_t)E2y * 4194304LL) / (int64_t)den), Cuy = (int)(((int64_t)(-E2x) * 4194304LL) / (int64_t)den);
  const int Cvx = (int)(((int64_t)(-E1y) * 4194304LL) / (int64_t)den), Cvy = (int)(((int64_t)E1x * 4194304LL) / (int64_t)den);

  // bounding box of the ellipse and its halo
  const int hx = (int)isqrt((uint32_t)(E1x * E1x + E2x * E2x)), hy = (int)isqrt((uint32_t)(E1y * E1y + E2y * E2y));
  const int exx = ((((rp * hx) >> 14) * 330) >> 8) + 16, eyy = ((((rp * hy) >> 14) * 330) >> 8) + 16;
  int x0 = (cx16 - exx) >> 4, x1 = (cx16 + exx) >> 4, y0 = (cy16 - eyy) >> 4, y1 = (cy16 + eyy) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
  if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
  if (x0 > x1 || y0 > y1) return;

  // softness of the edges in 1/1024 of the radius: about a LED, more where the plate lies edge on
  int m = nzAbs >> 6;
  if (m < 77) m = 77;
  const int fac = 256 + (65536 / m);
  int softR = (1024 * 18 * fac) / (rp * 512);
  if (softR > 300) softR = 300;
  const int rimK = (255 * 256) / softR;
  const int RIMLIM = 1024 + (softR >> 1), SHLIM = RIMLIM + 128;
  const int RMAX2 = (SHLIM * SHLIM) >> 10;
  const int shK = (255 * 256) / 128;

  // the teeth
  const int HPc = ((rp * 3217) >> 6) / T;
  const int periodQ8 = ((rp * 6434) >> 6) / T;
  int gh0 = (periodQ8 * 56) >> 8;
  if (gh0 > 180) gh0 = 180;
  const int GH = (gh0 * (256 + wear * 2)) >> 8;
  const int KT = (255 * 256 * 256) / (100 * fac);
  const int H0 = 140 + ((wear * 150) >> 8);
  int ringMask = -1;
  if (wear == 0) {
    for (int j = 0; j < T; j++) TIP[j] = 1024;
  } else {
    ringMask = 0;
    for (int j = 0; j < T; j++) {
      const uint32_t hh = hash32(seed + (uint32_t)(pid * 64 + j + 1) * 0x85ebca6bu);
      const int hk = (int)(hh >> 24), hr = (int)((hh >> 16) & 255);
      int loss = (wear - ((hk * 180) >> 8)) * 2;
      loss = loss < 0 ? 0 : loss > 256 ? 256 : loss;
      TIP[j] = 1024 - (((1024 - R1) * loss) >> 8);
      if (wear < 90 + ((hr * 160) >> 8)) ringMask |= 1 << j;
    }
  }

  // light on the plate as a whole
  int diff = (Nz * LZ + Nx * LX + Ny * LY) >> 14;
  if (nzAbs != Nz) diff = -diff;
  diff = diff < 0 ? 0 : diff >> 6;
  const int fr = 255 - (nzAbs >> 6), fr2 = (fr * fr) >> 8;
  const int Bp = 40 + ((diff * 190) >> 8) + ((fr2 * 40) >> 8);
  const int hb = (hHue[pid] - 10 + (fr >> 3)) & 63;
  const int shGate = (alpha * 200) >> 8;
  const int dkAlpha = (alpha * 160) >> 8;
  // what the sheen does round this plate, in 64 steps of the angle, the gate and the plate's hue folded in
  const int A1 = (E1x * HX + E1y * HY + E1z * HZ) >> 14, A2 = (E2x * HX + E2y * HY + E2z * HZ) >> 14;
  const int S1 = (E1x * LX + E1y * LY + E1z * LZ) >> 14, S2 = (E2x * LX + E2y * LY + E2z * LZ) >> 14;
  for (int j = 0; j < 64; j++) {
    const int idx = j << 4, cs = SIN[(idx + 256) & 1023], sy = SIN[idx];
    const int c = (A1 * cs + A2 * sy) >> 14;
    const int s2 = 16384 - ((c * c) >> 14);
    SPEC[j] = (SPECP[s2 >> 7] * shGate) >> 8;
    SLOPE[j] = (-S1 * sy + S2 * cs) >> 14;
    HUE[j] = hb + (c >> 9);
  }
  SPEC[64] = SPEC[0]; SLOPE[64] = SLOPE[0]; HUE[64] = HUE[0];

  const int SUX = Cux * 16, SVX = Cvx * 16;
  int hl = x0, hr = x0;
  bool seen = false;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 16 + 8 - cy16;
    const int ub = (x0 * 16 + 8 - cx16) * Cux + dy * Cuy;
    const int vb = (x0 * 16 + 8 - cx16) * Cvx + dy * Cvy;
#define PF_INS(X) insideAt((X) - x0, ub, vb, SUX, SVX, RMAX2)
    int xl;
    if (!seen) {
      xl = x0;
      while (xl <= x1 && !PF_INS(xl)) xl++;
    } else if (PF_INS(hl)) {
      xl = hl;
      while (xl > x0 && PF_INS(xl - 1)) xl--;
    } else {
      xl = hl + 1;
      while (xl <= x1 && !PF_INS(xl)) xl++;
      if (xl > x1) {
        xl = hl - 1;
        while (xl >= x0 && !PF_INS(xl)) xl--;
        if (xl >= x0) {
          while (xl > x0 && PF_INS(xl - 1)) xl--;
        } else {
          xl = x1 + 1;
        }
      }
    }
    if (xl > x1) {
      if (seen) break;
      continue;
    }
    seen = true;
    int xr = hr < xl ? xl : (hr > x1 ? x1 : hr);
    if (PF_INS(xr)) {
      while (xr < x1 && PF_INS(xr + 1)) xr++;
    } else {
      while (xr > xl && !PF_INS(xr)) xr--;
    }
#undef PF_INS
    hl = xl;
    hr = xr;
    int ua = ub + (xl - x0) * SUX;
    int va = vb + (xl - x0) * SVX;
    for (int x = xl; x <= xr; x++, ua += SUX, va += SVX) {
      const int u = ua >> 12, v = va >> 12;
      const int r2 = (u * u + v * v) >> 10;
      if (r2 > RMAX2) continue;
      const int rho = SQ[r2];
      const int p = (y * FRAME_W + x) * 3;
      if (far) {
        const int sx = x * 16 + 8 - cxc, sy = y * 16 + 8 - cyc;
        if (((sx * sx + sy * sy) >> 6) < RB2Q - 40) continue;
      }
      if (rho >= RIMLIM) {
        if (rho < SHLIM) {
          const int sd = ((((SHLIM - rho) * shK) >> 8) * shGate) >> 8;
          const int kk = 255 - ((sd * 140) >> 8);
          fb[p] = (uint8_t)((fb[p] * kk) >> 8); fb[p + 1] = (uint8_t)((fb[p + 1] * kk) >> 8); fb[p + 2] = (uint8_t)((fb[p + 2] * kk) >> 8);
        }
        continue;
      }
      // angle round the plate in 4096 steps a turn, the octant and the quadrant picked without a branch
      const int au = u < 0 ? -u : u, av = v < 0 ? -v : v;
      const bool swp = au < av;
      const int nu = swp ? au : av, de = swp ? av : au;
      const int a0 = de ? ATAN[(int)(((uint32_t)nu * RC[de]) >> 16)] : 0;
      const int a = swp ? 1024 - a0 : a0;
      const int sg = (u ^ v) >> 31;
      const int th = (u < 0 ? 2048 : (v < 0 ? 4096 : 0)) + ((a ^ sg) - sg);
      const int tt = th * T;
      const int tc = tt & 4095;
      int jt = (tt + 2048) >> 12;
      if (jt >= T) jt -= T;
      const int dist = tc < 2048 ? tc : 4096 - tc;
      const int tip = TIP[jt];

      // coverage of the edge or of the worn tip
      int cE = 128 + (((tip - rho) * rimK) >> 8);
      cE = cE < 0 ? 0 : cE > 255 ? 255 : cE;
      // coverage of the tooth
      const int hp = (rho * HPc) >> 10;
      const int gh = (GAPR[rho >> 2] * GH) >> 8;
      const int e = ((hp * (2048 - dist)) >> 11) - gh;
      int cTt = 128 + ((e * KT) >> 8);
      cTt = cTt < 0 ? 0 : cTt > 255 ? 255 : cTt;
      int cT = rho < R1 ? (((ringMask >> jt) & 1) * 255) : cTt;
      // the hole
      if (rho < H0 + 40) {
        int cH = 128 + (((rho - H0) * rimK) >> 8);
        cH = cH < 0 ? 0 : cH > 255 ? 255 : cH;
        cT = (cT * cH) >> 8;
      }
      const int c = (cT * cE) >> 8;
      // the dark slit darkens what lies under
      const int dk = (((((255 - cT) * cE) >> 8)) * dkAlpha) >> 8;
      const int kk = 256 - dk;
      const int r = ((fb[p] * kk) >> 8) + ((dk * 3) >> 8);
      const int g = ((fb[p + 1] * kk) >> 8) + ((dk * 14) >> 8);
      const int b = ((fb[p + 2] * kk) >> 8) + ((dk * 20) >> 8);
      // the plate's own colour over it: relief by radius and by the distance to the tooth's axis, light from the side,
      // the sheen for this angle, and a pearl hue that moves with the sheen
      const int jb = th >> 6;
      const int rad = BR[rho >> 2];
      const int ridge = 255 - ((dist * dist) >> 14);
      int V = ((((Bp * rad) >> 8) * (110 + ((ridge * 145) >> 8))) >> 8);
      const int side = tc < 2048 ? 1 : -1;
      V += side * ((SLOPE[jb] * dist) >> 19);
      V += (u * S1 + v * S2) >> 18;
      V += SPEC[jb];
      V = (V * dim) >> 8;
      V = V < 0 ? 0 : V > 255 ? 255 : V;
      const int hq = (HUE[jb] + (ridge >> 6)) & 63;
      const int q = ((hq << 5) + (V >> 3)) * 3;
      const int ca = (c * alpha) >> 8;
      fb[p] = (uint8_t)(r + (((PAL[q] - r) * ca) >> 8));
      fb[p + 1] = (uint8_t)(g + (((PAL[q + 1] - g) * ca) >> 8));
      fb[p + 2] = (uint8_t)(b + (((PAL[q + 2] - b) * ca) >> 8));
    }
  }
}

void body() {
  int x0 = (cxc - RB16 - 16) >> 4, x1 = (cxc + RB16 + 16) >> 4;
  int y0 = (cyc - RB16 - 16) >> 4, y1 = (cyc + RB16 + 16) >> 4;
  if (x0 < 0) x0 = 0;
  if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 16 + 8 - cyc;
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 16 + 8 - cxc;
      const int d2 = (dx * dx + dy * dy) >> 6;
      if (d2 >= RB2Q) continue;
      const int nzb = BZ[d2];
      const int nx = (dx * 315) >> 3, ny = (dy * 315) >> 3, nz = nzb << 6;
      int diff = (nx * LX + ny * LY + nz * LZ) >> 14;
      diff = diff < 0 ? 0 : diff >> 6;
      int hd = (nx * HX + ny * HY + nz * HZ) >> 14;
      hd = hd < 0 ? 0 : hd >> 6;
      const int fres = 255 - nzb, fres2 = (fres * fres) >> 8;
      const int V = (expo * (40 + ((diff * 180) >> 8))) >> 8;
      const int sp = (SPB[hd > 255 ? 255 : hd] * expo) >> 8;
      int cov = ((RB2Q - d2) * 5) >> 2;
      if (cov > 255) cov = 255;
      const int o = (y * FRAME_W + x) * 3;
      int r = 10 + ((V * 230) >> 8) + ((fres2 * 30) >> 8) + ((sp * 150) >> 8);
      int g = 34 + ((V * 144) >> 8) + ((fres2 * 150) >> 8) + ((sp * 150) >> 8);
      int b = 46 + ((V * 114) >> 8) + ((fres2 * 150) >> 8) + ((sp * 150) >> 8);
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      fb[o] = (uint8_t)(fb[o] + ((((r - (int)fb[o]) * cov)) >> 8));
      fb[o + 1] = (uint8_t)(fb[o + 1] + ((((g - (int)fb[o + 1]) * cov)) >> 8));
      fb[o + 2] = (uint8_t)(fb[o + 2] + ((((b - (int)fb[o + 2]) * cov)) >> 8));
    }
  }
}

// the footprint a plate that fell off leaves on the cell
void seat(int k) {
  const int o = k * 12;
  const int cx16 = SIT[o], cy16 = SIT[o + 1];
  const int E1x = SIT[o + 5], E1y = SIT[o + 6], E2x = SIT[o + 8], E2y = SIT[o + 9], Nz = SIT[o + 4];
  const int den = Nz * r16;
  const int Cux = (int)(((int64_t)E2y * 4194304LL) / (int64_t)den), Cuy = (int)(((int64_t)(-E2x) * 4194304LL) / (int64_t)den);
  const int Cvx = (int)(((int64_t)(-E1y) * 4194304LL) / (int64_t)den), Cvy = (int)(((int64_t)E1x * 4194304LL) / (int64_t)den);
  const int hx = (int)isqrt((uint32_t)(E1x * E1x + E2x * E2x)), hy = (int)isqrt((uint32_t)(E1y * E1y + E2y * E2y));
  const int exx = ((((r16 * hx) >> 14) * 300) >> 8) + 16, eyy = ((((r16 * hy) >> 14) * 300) >> 8) + 16;
  int x0 = (cx16 - exx) >> 4, x1 = (cx16 + exx) >> 4, y0 = (cy16 - eyy) >> 4, y1 = (cy16 + eyy) >> 4;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
  if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
  const int SUX = Cux * 16, SVX = Cvx * 16;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 16 + 8 - cy16;
    const int sy = y * 16 + 8 - cyc;
    int ua = (x0 * 16 + 8 - cx16) * Cux + dy * Cuy;
    int va = (x0 * 16 + 8 - cx16) * Cvx + dy * Cvy;
    for (int x = x0; x <= x1; x++, ua += SUX, va += SVX) {
      const int u = ua >> 12, v = va >> 12;
      if ((unsigned)(u + 1536) > 3072u || (unsigned)(v + 1536) > 3072u) continue;
      const int r2 = (u * u + v * v) >> 10;
      if (r2 >= 1190) continue;
      const int sx = x * 16 + 8 - cxc;
      if (((sx * sx + sy * sy) >> 6) >= RB2Q - 40) continue;
      const int s = SEATP[SQ[r2] >> 2];
      if (s == 0) continue;
      const int kk = 256 - ((s * 110) >> 8);
      const int p = (y * FRAME_W + x) * 3;
      fb[p] = (uint8_t)((fb[p] * kk) >> 8); fb[p + 1] = (uint8_t)((fb[p + 1] * kk) >> 8); fb[p + 2] = (uint8_t)((fb[p + 2] * kk) >> 8);
    }
  }
}

// a vector turned about an axis in the plane of the screen
inline void tumble(int ax, int ay, int cp, int sp, int vx, int vy, int vz, int* out) {
  const int dot = (ax * vx + ay * vy) >> 14;
  const int mm = ((16384 - cp) * dot) >> 14;
  out[0] = (cp * vx + mm * ax + sp * ((ay * vz) >> 14)) >> 14;
  out[1] = (cp * vy + mm * ay - sp * ((ax * vz) >> 14)) >> 14;
  out[2] = (cp * vz + sp * ((ax * vy - ay * vx) >> 14)) >> 14;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (N == 0 || fb == nullptr) {
    PFCanvas::present();
    return;
  }
  orient(M, oA, oA2, oT1, oT2, oS);
  cxc = 512 + ((SIN[dX1 >> 22] * 44) >> 14) + ((SIN[dX2 >> 22] * 20) >> 14);
  cyc = 880 + ((SIN[dY1 >> 22] * 70) >> 14) + ((SIN[dY2 >> 22] * 32) >> 14);
  const int cx = cxc, cy = cyc;

  int n = 0, bare = 0;
  sn = 0;
  for (int i = 0; i < N; i++) {
    const int on = 31 + ((hOn[i] * 635) >> 8);
    const int d = aq - on;
    const int o = i * 9;
    if (d < SPAN) {
      int w = 0;
      if (d > 0) w = (d * 213) >> 8;
      bare += w;
      const int nz = (M[6] * P[o] + M[7] * P[o + 1] + M[8] * P[o + 2]) >> 14;
      if (nz < -11500) continue;
      const int nx = (M[0] * P[o] + M[1] * P[o + 1] + M[2] * P[o + 2]) >> 14;
      const int ny = (M[3] * P[o] + M[4] * P[o + 1] + M[5] * P[o + 2]) >> 14;
      const int q = n * 12;
      IT[q] = cx + ((RP16 * nx) >> 14); IT[q + 1] = cy + ((RP16 * ny) >> 14);
      IT[q + 2] = nx; IT[q + 3] = ny; IT[q + 4] = nz;
      IT[q + 5] = (M[0] * P[o + 3] + M[1] * P[o + 4] + M[2] * P[o + 5]) >> 14;
      IT[q + 6] = (M[3] * P[o + 3] + M[4] * P[o + 4] + M[5] * P[o + 5]) >> 14;
      IT[q + 7] = (M[6] * P[o + 3] + M[7] * P[o + 4] + M[8] * P[o + 5]) >> 14;
      IT[q + 8] = (M[0] * P[o + 6] + M[1] * P[o + 7] + M[2] * P[o + 8]) >> 14;
      IT[q + 9] = (M[3] * P[o + 6] + M[4] * P[o + 7] + M[5] * P[o + 8]) >> 14;
      IT[q + 10] = (M[6] * P[o + 6] + M[7] * P[o + 7] + M[8] * P[o + 8]) >> 14;
      ITw[n] = w; ITa[n] = 255; ITd[n] = 256; ITr[n] = r16; ITi[n] = i;
      KEY[n] = (RP16 * nz) >> 14;
      n++;
    } else {
      bare += 255;
      {
        const int nz = (M[6] * P[o] + M[7] * P[o + 1] + M[8] * P[o + 2]) >> 14;
        if (nz > 1500) {
          const int nx = (M[0] * P[o] + M[1] * P[o + 1] + M[2] * P[o + 2]) >> 14;
          const int ny = (M[3] * P[o] + M[4] * P[o + 1] + M[5] * P[o + 2]) >> 14;
          const int q = sn * 12;
          SIT[q] = cx + ((RP16 * nx) >> 14); SIT[q + 1] = cy + ((RP16 * ny) >> 14);
          SIT[q + 2] = nx; SIT[q + 3] = ny; SIT[q + 4] = nz;
          SIT[q + 5] = (M[0] * P[o + 3] + M[1] * P[o + 4] + M[2] * P[o + 5]) >> 14;
          SIT[q + 6] = (M[3] * P[o + 3] + M[4] * P[o + 4] + M[5] * P[o + 5]) >> 14;
          SIT[q + 8] = (M[0] * P[o + 6] + M[1] * P[o + 7] + M[2] * P[o + 8]) >> 14;
          SIT[q + 9] = (M[3] * P[o + 6] + M[4] * P[o + 7] + M[5] * P[o + 8]) >> 14;
          sn++;
        }
      }
      // a loose plate: where it left the ball, and how far it has sunk since. Half of them dissolve where they stood.
      if (hTum[i] & 1) continue;
      const uint32_t eus = fp[i] / (uint32_t)rate[i];
      orient(Mk, oA - eus * RA, oA2 - eus * RA2, oT1 - eus * RT1, oT2 - eus * RT2, oS - eus * RS);
      const int tau = (int)(fp[i] >> 16);
      int Nx = (Mk[0] * P[o] + Mk[1] * P[o + 1] + Mk[2] * P[o + 2]) >> 14;
      int Ny = (Mk[3] * P[o] + Mk[4] * P[o + 1] + Mk[5] * P[o + 2]) >> 14;
      int Nz = (Mk[6] * P[o] + Mk[7] * P[o + 1] + Mk[8] * P[o + 2]) >> 14;
      int e1x = (Mk[0] * P[o + 3] + Mk[1] * P[o + 4] + Mk[2] * P[o + 5]) >> 14;
      int e1y = (Mk[3] * P[o + 3] + Mk[4] * P[o + 4] + Mk[5] * P[o + 5]) >> 14;
      int e1z = (Mk[6] * P[o + 3] + Mk[7] * P[o + 4] + Mk[8] * P[o + 5]) >> 14;
      int e2x = (Mk[0] * P[o + 6] + Mk[1] * P[o + 7] + Mk[2] * P[o + 8]) >> 14;
      int e2y = (Mk[3] * P[o + 6] + Mk[4] * P[o + 7] + Mk[5] * P[o + 8]) >> 14;
      int e2z = (Mk[6] * P[o + 6] + Mk[7] * P[o + 7] + Mk[8] * P[o + 8]) >> 14;
      int lift = tau * 8;
      lift = lift > 65535 ? 65535 : lift;
      lift = (224 * lift) >> 16;
      const int rr = RP16 + lift;
      const int ccx0 = cx + ((rr * Nx) >> 14);
      int ccy = cy + ((rr * Ny) >> 14);
      const int z = (rr * Nz) >> 14;
      ccy += (1900 * tau) >> 16;
      const int ccx = ccx0 + ((SIN[(((tau * 3) >> 6) + hSway[i]) & 1023] * 80) >> 14);
      // a slow tumble about an axis in the plane of the screen
      const int ps = ((tau * 1229) >> 16) & 1023;
      const int cp = SIN[(ps + 256) & 1023], sp = SIN[ps];
      const int ax = SIN[(hTum[i] + 256) & 1023], ay = SIN[hTum[i]];
      int t[3];
      tumble(ax, ay, cp, sp, Nx, Ny, Nz, t); Nx = t[0]; Ny = t[1]; Nz = t[2];
      tumble(ax, ay, cp, sp, e1x, e1y, e1z, t); e1x = t[0]; e1y = t[1]; e1z = t[2];
      tumble(ax, ay, cp, sp, e2x, e2y, e2z, t); e2x = t[0]; e2y = t[1]; e2z = t[2];
      int ain = (tau * 255) >> 11;
      ain = ain > 255 ? 255 : ain;
      int aout = ((56000 - tau) * 1020) >> 16;
      aout = aout < 0 ? 0 : aout > 255 ? 255 : aout;
      int aac = ((d - SPAN) * 255) / 40;
      aac = aac > 255 ? 255 : aac;
      const int al = (((ain * aout) >> 8) * aac) >> 8;
      if (al == 0 || ccy > FRAME_H * 16 + 400) continue;
      const int q = n * 12;
      IT[q] = ccx; IT[q + 1] = ccy; IT[q + 2] = Nx; IT[q + 3] = Ny; IT[q + 4] = Nz;
      IT[q + 5] = e1x; IT[q + 6] = e1y; IT[q + 7] = e1z; IT[q + 8] = e2x; IT[q + 9] = e2y; IT[q + 10] = e2z;
      const int tt2 = (int)(((uint32_t)tau * (uint32_t)tau) >> 16);
      ITw[n] = 12 + ((tt2 * 140) >> 16); ITa[n] = al; ITd[n] = 256 - ((tau * 90) >> 16);
      ITr[n] = r16 - ((r16 * ((tt2 * 115) >> 16)) >> 8); ITi[n] = i;
      KEY[n] = z;
      n++;
    }
  }
  expo = 72 + (((bare / N) * 183) >> 8);
  // far to near
  for (int i = 0; i < n; i++) {
    int j = i;
    const int k = KEY[i];
    while (j > 0 && KEY[ORD[j - 1]] > k) {
      ORD[j] = ORD[j - 1];
      j--;
    }
    ORD[j] = i;
  }

  water();
  snowfall();
  bool drawn = false;
  for (int i = 0; i < n; i++) {
    const int k = ORD[i];
    if (!drawn && KEY[k] >= 0) {
      body();
      for (int j = 0; j < sn; j++) seat(j);
      drawn = true;
    }
    plate(k, !drawn);
  }
  if (!drawn) {
    body();
    for (int j = 0; j < sn; j++) seat(j);
  }

  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int p = (y * FRAME_W + x) * 3;
      PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
  PFCanvas::present();
}
}  // namespace Coccosphere
