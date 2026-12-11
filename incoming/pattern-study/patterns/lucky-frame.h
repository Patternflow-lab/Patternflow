// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lucky Frame
// Author:  patternflow-lab
// Lineage: stellar speckle interferometry (Antoine Labeyrie, 1970) and the chance of a lucky short exposure (David L. Fried, 1978); the image as the squared Fourier transform of the pupil under a frozen-flow Kolmogorov phase screen (A. N. Kolmogorov, 1941; the Fried parameter r0, D. L. Fried, 1966); all from memory, not checked; original, pattern round 409
// Twin:    incoming/pattern-study/patterns/lucky-frame.js (the JavaScript is the source of truth)
//
// The device's copy of Lucky Frame, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds every table from integers (the sine and 2^x by Taylor
// series in Q24, log2 by search in the 2^x table, the tone, the reciprocals
// and the image's soft circle) and makes the phase screen: 128 x 128 random
// Fourier coefficients through an unscaled radix-2 FFT, the real part one
// layer and the imaginary part the other. It takes 192 KB from PFMem for the
// two screens, the FFT's two planes, the star's image, the pupil and the
// circle, and keeps 9.0 KB of statics. A frame reads two bilinear screen
// samples for each of the 128 to 652 pupil samples and turns their phase into
// a field by the sine table, already in base-4 digit-reversed order, then
// runs a radix-4 64-point FFT over the pupil's 13 to 31 rows and over the 47
// or fewer columns of the image that the circle keeps and some LED reads (3,744
// butterflies at most). It squares that into the image, and then each LED
// the images reach adds up to six bilinear reads of it (two stars, three
// wavelengths); a lit one takes one log2 for the tone and one reciprocal for
// the channels' shares. No libm call runs after setup() and nothing is
// allocated after it. work.ts puts a frame at 11.1 ms on the board at the
// opening and 12.0 ms at the heaviest setting, every knob at its top.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LuckyFrame {
const char* NAME = "Lucky Frame";
const char* const KNOB_LABELS[4] = {"Seeing", "Pair", "Aperture", "Zenith"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = 64;
constexpr int M = 128;
constexpr int MM = M * M;
constexpr int64_t Q24 = 16777216;

// knobs, opening where the Lab opens them
float seeingK = 0.0f;
float pairK = 2.0f;
float apertureK = 0.0f;
float zenithK = 0.06f;

int16_t SIN[1024];
int32_t EXP2[257];
uint8_t TONE[1024];
int32_t RCP[256];
uint8_t REV128[128];
uint8_t DREV[64];

const int GOLD[3] = {255, 214, 120};
const int BLUE[3] = {92, 150, 255};
const int INV[3] = {183, 192, 201};

// from PFMem
int32_t* SA = nullptr;
int32_t* SB = nullptr;
int32_t* RE = nullptr;
int32_t* IM = nullptr;
int32_t* IMG = nullptr;
int16_t* AM = nullptr;
int16_t* WIN = nullptr;

int rowLo = 0, rowHi = -1, apq = -1;
int32_t kn = 0;
int32_t acc[W * 3];
int32_t rb[6 * N];
int32_t flux[6];
int spanLo[N], spanHi[N];
int WLO[N], WHI[N];
int WU0 = 0, WU1 = -1;
int32_t MZ = 0;
int k1 = 0, k2 = 8192, k3 = 0, k4 = 246;
uint32_t cS1 = 0x2b3c4d5eu, cS2 = 0x71a2b3c4u, cR = 0x0e400000u, cA = 0x13579bdfu, cB = 0x2468ace0u;
uint32_t ax = 0, ay = 0x40000000u, bx = 0x9e3779b9u, by = 0x7f4a7c15u;
int lk = 0, gu = 0;
int32_t lkT = 6000000, guT = 40000000, guLen = 0;

inline int sinQuarter(int j) {
  const int64_t x = (int64_t)j * 102944;
  const int64_t x2 = (x * x) / Q24;
  int64_t term = x, sum = x;
  for (int n = 1; n <= 6; n++) {
    term = ((term * x2) / Q24) / (2 * n * (2 * n + 1));
    sum += (n & 1) ? -term : term;
  }
  return (int)((sum + 512) / 1024);
}

inline int pow2q12(int e) {
  const int k = e >> 8;
  const int v = EXP2[e & 255];
  return k >= 2 ? v << (k - 2) : v >> (2 - k);
}

inline int pow2neg(int e) {
  const int k = e >> 8, f = e & 255;
  const int v = f ? EXP2[256 - f] >> 1 : 16384;
  return k > 14 ? 0 : v >> k;
}

inline int log2q8(uint32_t v) {
  const int lg = 31 - __builtin_clz(v);
  const int m = (int)(lg >= 14 ? v >> (lg - 14) : v << (14 - lg));
  int lo = 0, hi = 255;
  while (lo < hi) {
    const int mid = (lo + hi + 1) >> 1;
    if (EXP2[mid] <= m) lo = mid;
    else hi = mid - 1;
  }
  return (lg << 8) + lo;
}

inline int log32(uint32_t v) {
  const int lg = 31 - __builtin_clz(v);
  const int mant = (int)(lg >= 5 ? (v >> (lg - 5)) & 31u : (v << (5 - lg)) & 31u);
  return (lg << 5) + mant;
}

inline int isqrt(uint32_t v) {
  uint32_t r = 0, bit = 1u << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return (int)r;
}

inline int divFloor(int a, int b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }

inline void bitrev(uint8_t* r, int n, int logn) {
  for (int i = 0; i < n; i++) {
    int v = 0;
    for (int b = 0; b < logn; b++) v |= ((i >> b) & 1) << (logn - 1 - b);
    r[i] = (uint8_t)v;
  }
}

// The screen's transform, run once: an unscaled in-place radix-2 FFT on 128
// values at off, off+step, ...
void fft128(int32_t* re, int32_t* im, int off, int step) {
  for (int i = 0; i < 128; i++) {
    const int j = REV128[i];
    if (j > i) {
      const int a = off + i * step, b = off + j * step;
      int32_t t = re[a];
      re[a] = re[b];
      re[b] = t;
      t = im[a];
      im[a] = im[b];
      im[b] = t;
    }
  }
  const int end = off + 128 * step;
  for (int h = 1, sh = 9; h < 128; h <<= 1, sh--) {
    const int span = h * step, jump = span << 1;
    for (int k = 0; k < h; k++) {
      const int ti = k << sh;
      const int32_t wr = SIN[(ti + 256) & 1023], wi = -SIN[ti];
      for (int a = off + k * step; a < end; a += jump) {
        const int b = a + span;
        const int32_t br = re[b], bi = im[b];
        const int32_t tr = (br * wr - bi * wi) >> 14;
        const int32_t tq = (br * wi + bi * wr) >> 14;
        const int32_t ar = re[a], ai = im[a];
        re[a] = ar + tr;
        im[a] = ai + tq;
        re[b] = ar - tr;
        im[b] = ai - tq;
      }
    }
  }
}

// The frame's transform: a radix-4 FFT on 64 values at off, off+step, ...,
// which stand in base-4 digit-reversed order. Each stage divides by 4, so the
// result is the DFT over 64. The first stage turns by 1, -i, -1 and i only.
void fft64(int32_t* re, int32_t* im, int off, int step) {
  const int end = off + 64 * step, s4 = step << 2;
  for (int a = off; a < end; a += s4) {
    const int b = a + step, c = b + step, d = c + step;
    const int32_t sr = re[a] + re[c], si = im[a] + im[c], dr = re[a] - re[c], di = im[a] - im[c];
    const int32_t tr = re[b] + re[d], ti = im[b] + im[d], ur = re[b] - re[d], ui = im[b] - im[d];
    re[a] = (sr + tr) >> 2;
    im[a] = (si + ti) >> 2;
    re[b] = (dr + ui) >> 2;
    im[b] = (di - ur) >> 2;
    re[c] = (sr - tr) >> 2;
    im[c] = (si - ti) >> 2;
    re[d] = (dr - ui) >> 2;
    im[d] = (di + ur) >> 2;
  }
  for (int L = 4, sh = 6; L < 64; L <<= 2, sh -= 2) {
    const int s1 = L * step, blk = s1 << 2;
    for (int k = 0; k < L; k++) {
      const int t1 = k << sh, t2 = t1 << 1, t3 = t1 + t2;
      const int32_t w1r = SIN[(t1 + 256) & 1023], w1i = -SIN[t1];
      const int32_t w2r = SIN[(t2 + 256) & 1023], w2i = -SIN[t2];
      const int32_t w3r = SIN[(t3 + 256) & 1023], w3i = -SIN[t3];
      for (int a = off + k * step; a < end; a += blk) {
        const int b = a + s1, c = b + s1, d = c + s1;
        const int32_t r1 = (re[b] * w1r - im[b] * w1i) >> 14, i1 = (re[b] * w1i + im[b] * w1r) >> 14;
        const int32_t r2 = (re[c] * w2r - im[c] * w2i) >> 14, i2 = (re[c] * w2i + im[c] * w2r) >> 14;
        const int32_t r3 = (re[d] * w3r - im[d] * w3i) >> 14, i3 = (re[d] * w3i + im[d] * w3r) >> 14;
        const int32_t sr = re[a] + r2, si = im[a] + i2, dr = re[a] - r2, di = im[a] - i2;
        const int32_t tr = r1 + r3, ti = i1 + i3, ur = r1 - r3, ui = i1 - i3;
        re[a] = (sr + tr) >> 2;
        im[a] = (si + ti) >> 2;
        re[b] = (dr + ui) >> 2;
        im[b] = (di - ur) >> 2;
        re[c] = (sr - tr) >> 2;
        im[c] = (si - ti) >> 2;
        re[d] = (dr - ui) >> 2;
        im[d] = (di + ur) >> 2;
      }
    }
  }
}

uint32_t rs = 1;
inline uint32_t nextRs() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}
inline int gauss() {
  const uint32_t v = nextRs();
  return (int)(v & 255u) + (int)((v >> 8) & 255u) + (int)((v >> 16) & 255u) + (int)(v >> 24) - 510;
}
inline int32_t randMs(uint32_t span) { return (int32_t)(((uint64_t)esp_random() * span) >> 32) * 1000; }

void makeScreen() {
  rs = esp_random() | 1u;
  for (int ky = 0; ky < M; ky++) {
    const int fy = ky < 64 ? ky : ky - M;
    for (int kx = 0; kx < M; kx++) {
      const int fx = kx < 64 ? kx : kx - M;
      const int k2s = fx * fx + fy * fy;
      const int a = k2s ? (2600 * pow2neg((log2q8((uint32_t)(k2s + 1)) * 11) / 12) + 8192) >> 14 : 0;
      const int gr = gauss(), gi = gauss();
      SA[ky * M + kx] = (gr * a) >> 7;
      SB[ky * M + kx] = (gi * a) >> 7;
    }
  }
  for (int r = 0; r < M; r++) fft128(SA, SB, r * M, 1);
  for (int c = 0; c < M; c++) fft128(SA, SB, c, M);
}

void makePupil(int dq) {
  const int R = dq >> 1, Ri = (R * 85) >> 8, vw = (dq * 20) >> 8;
  int lo = N, hi = -1;
  for (int y = 0; y < N; y++)
    for (int x = 0; x < N; x++) {
      const int u = x - 32, v = y - 32;
      const int r = isqrt((uint32_t)((u * u + v * v) << 16));
      int a = R - r + 128;
      a = a < 0 ? 0 : a > 256 ? 256 : a;
      int b = r - Ri + 128;
      b = b < 0 ? 0 : b > 256 ? 256 : b;
      a = (a * b) >> 8;
      int c1 = (u - v < 0 ? v - u : u - v) * 181 - (vw >> 1) + 128;
      c1 = c1 < 0 ? 0 : c1 > 256 ? 256 : c1;
      int c2 = (u + v < 0 ? -(u + v) : u + v) * 181 - (vw >> 1) + 128;
      c2 = c2 < 0 ? 0 : c2 > 256 ? 256 : c2;
      a = (((a * c1) >> 8) * c2) >> 8;
      AM[y * N + x] = (int16_t)a;
      if (a) {
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
    }
  rowLo = lo;
  rowHi = hi;
  kn = 5009;
}

inline int gustQ8() {
  if (!gu) return 0;
  int32_t e = guT < guLen - guT ? guT : guLen - guT;
  e = e > 1000000 ? 256 : (e * 256) / 1000000;
  return (int)((e * e * (768 - 2 * e)) >> 16);
}

inline int luckQ8() {
  int32_t e;
  if (lk == 0) return 0;
  if (lk == 2) return 256;
  if (lk == 1) e = 256 - (lkT * 256) / 600000;
  else e = (lkT * 256) / 900000;
  e = e < 0 ? 0 : e > 256 ? 256 : e;
  return (int)((e * e * (768 - 2 * e)) >> 16);
}

inline int clampq(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

inline int sample(const int32_t* S, int xq, int yq) {
  const int x0 = (xq >> 8) & 127, y0 = (yq >> 8) & 127, fx = xq & 255, fy = yq & 255;
  const int x1 = (x0 + 1) & 127, y1 = (y0 + 1) & 127;
  const int32_t top = (S[y0 * M + x0] * (256 - fx) + S[y0 * M + x1] * fx) >> 8;
  const int32_t bot = (S[y1 * M + x0] * (256 - fx) + S[y1 * M + x1] * fx) >> 8;
  return (int)((top * (256 - fy) + bot * fy) >> 8);
}

void setup() {
  cS1 = 0x2b3c4d5eu;
  cS2 = 0x71a2b3c4u;
  cR = 0x0e400000u;
  cA = 0x13579bdfu;
  cB = 0x2468ace0u;
  ax = 0;
  ay = 0x40000000u;
  bx = 0x9e3779b9u;
  by = 0x7f4a7c15u;
  lk = 0;
  lkT = 6000000;
  gu = 0;
  guT = 40000000;
  guLen = 0;
  for (int i = 0; i < 1024; i++) {
    const int j = i & 255, q = i >> 8;
    const int v = (q & 1) ? sinQuarter(256 - j) : sinQuarter(j);
    SIN[i] = (int16_t)((q & 2) ? -v : v);
  }
  for (int i = 0; i <= 256; i++) {
    const int64_t y = (int64_t)i * 45426;
    int64_t term = Q24, sum = Q24;
    for (int n = 1; n <= 12; n++) {
      term = ((term * y) / Q24) / n;
      sum += term;
    }
    EXP2[i] = (int32_t)((sum + 512) / 1024);
  }
  bitrev(REV128, 128, 7);
  for (int i = 0; i < 64; i++) DREV[i] = (uint8_t)(((i & 3) << 4) | (i & 12) | (i >> 4));
  {
    const int LO = 424, HI = 712;
    for (int q = 0; q < 1024; q++) {
      int t = divFloor((q - LO) * 4096, HI - LO);
      t = t < 0 ? 0 : t > 4096 ? 4096 : t;
      const int t15 = (t * isqrt((uint32_t)(t << 12))) >> 12;
      TONE[q] = (uint8_t)((236 * t15 + 2048) >> 12);
    }
    for (int j = 0; j < 256; j++) RCP[j] = (16777216 + 255 + j) / (256 + j);
    int q = 0;
    while (!TONE[q]) q++;
    MZ = (32 + (q & 31)) << ((q >> 5) - 5);
  }
  if (!SA) SA = (int32_t*)PFMem::alloc(MM * sizeof(int32_t));
  if (!SB) SB = (int32_t*)PFMem::alloc(MM * sizeof(int32_t));
  if (!RE) RE = (int32_t*)PFMem::alloc(N * N * sizeof(int32_t));
  if (!IM) IM = (int32_t*)PFMem::alloc(N * N * sizeof(int32_t));
  if (!IMG) IMG = (int32_t*)PFMem::alloc(N * N * sizeof(int32_t));
  if (!AM) AM = (int16_t*)PFMem::alloc(N * N * sizeof(int16_t));
  if (!WIN) WIN = (int16_t*)PFMem::alloc(N * N * sizeof(int16_t));
  memset(IMG, 0, N * N * sizeof(int32_t));
  for (int y = 0; y < N; y++) {
    WLO[y] = N;
    WHI[y] = -1;
    for (int x = 0; x < N; x++) {
      const int r = isqrt((uint32_t)(((x - 32) * (x - 32) + (y - 32) * (y - 32)) << 16));
      int t = divFloor((r - 4352) * 256, 1792);
      t = t < 0 ? 0 : t > 256 ? 256 : t;
      const int w = 256 - ((t * t * (768 - 2 * t)) >> 16);
      WIN[y * N + x] = (int16_t)w;
      if (w) {
        if (x < WLO[y]) WLO[y] = x;
        if (x > WHI[y]) WHI[y] = x;
      }
    }
  }
  WU0 = N;
  WU1 = -1;
  for (int y = 0; y < N; y++) {
    if (WHI[y] >= 0 && WLO[y] < WU0) WU0 = WLO[y];
    if (WHI[y] > WU1) WU1 = WHI[y];
  }
  makeScreen();
  apq = 21 * 256;
  makePupil(apq);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &seeingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &pairK, 0.0f, 2.5f, 2.5f / 48.0f);
  PFParams::apply(input, 2, &apertureK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &zenithK, 0.0f, 1.0f, 1.0f / 48.0f);
  k1 = clampq(PFMath::ifloor(seeingK * 4096.0f + 0.5f), -4096, 4096);
  k2 = clampq(PFMath::ifloor(pairK * 4096.0f + 0.5f), 0, 10240);
  k3 = clampq(PFMath::ifloor(apertureK * 4096.0f + 0.5f), -4096, 4096);
  k4 = clampq(PFMath::ifloor(zenithK * 4096.0f + 0.5f), 0, 4096);
  const int dq = 21 * 256 + ((k3 * 9) >> 4);
  if (dq != apq) {
    apq = dq;
    makePupil(dq);
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 200000 ? 200000 : us;
  cS1 += (uint32_t)(us * 81);
  cS2 += (uint32_t)(us * 31);
  cR += (uint32_t)(us * 12);
  cA += (uint32_t)(us * 43);
  cB += (uint32_t)(us * 23);

  lkT -= us;
  if (lkT <= 0) {
    if (lk == 0) {
      lk = 1;
      lkT = 600000;
    } else if (lk == 1) {
      lk = 2;
      lkT = 1200000 + randMs(1400);
    } else if (lk == 2) {
      lk = 3;
      lkT = 900000;
    } else {
      lk = 0;
      lkT = 12000000 + randMs(26000);
    }
  }
  guT -= us;
  if (guT <= 0) {
    if (gu == 0) {
      gu = 1;
      guLen = 5000000 + randMs(4000);
      guT = guLen;
    } else {
      gu = 0;
      guT = 50000000 + randMs(60000);
    }
  }
  const int gust = gustQ8();

  const int thA = (160 + ((90 * SIN[cA >> 22]) >> 14)) & 1023;
  const int thB = (int)(cB >> 22);
  const int vA = 60, vB = (252 * (256 + (gust >> 1))) >> 8;
  ax += (uint32_t)(us * ((vA * SIN[(thA + 256) & 1023]) >> 14));
  ay += (uint32_t)(us * ((vA * SIN[thA]) >> 14));
  bx += (uint32_t)(us * ((vB * SIN[(thB + 256) & 1023]) >> 14));
  by += (uint32_t)(us * ((vB * SIN[thB]) >> 14));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);

  int e = k1 < 0 ? (k1 * 359) >> 12 : (k1 * 282) >> 12;
  const int z = (k4 * 228) >> 12;
  const int cz = SIN[(z + 256) & 1023];
  const int sec = divFloor(4194304, cz);
  e += (log2q8((uint32_t)sec) - 2048) >> 1;
  e += (40 * SIN[cS1 >> 22]) >> 14;
  e += (28 * SIN[cS2 >> 22]) >> 14;
  e -= (luckQ8() * 660) >> 8;
  const int g = pow2q12(e - 687);
  const int gust = gustQ8();
  const int gA = (g * 181) >> 8;
  const int gB = (g * (181 + ((gust * 120) >> 8))) >> 8;

  const int sep = (k2 * 22) >> 4;
  const int pa = (int)(cR >> 22);
  const int dx = (sep * SIN[pa]) >> 15, dy = (sep * SIN[(pa + 256) & 1023]) >> 15;
  const int sx0 = 32 * 256 - dx, sx1 = 32 * 256 + dx, sy0 = 64 * 256 - dy, sy1 = 64 * 256 + dy;
  int ul = 63, ur = 0;
  for (int k = 0; k < 6; k++) {
    const int inv = INV[k % 3], u0 = ((-(k >= 3 ? sx1 : sx0) * inv) >> 8) + (32 << 8);
    const int ua = u0 >> 8, ub = ((u0 + 63 * inv) >> 8) + 1;
    if (ua < ul) ul = ua;
    if (ub > ur) ur = ub;
  }
  ul = ul < WU0 ? WU0 : ul;
  ur = ur > WU1 ? WU1 : ur;

  memset(RE, 0, N * N * sizeof(int32_t));
  memset(IM, 0, N * N * sizeof(int32_t));
  const int axq = (int)(ax >> 17), ayq = (int)(ay >> 17), bxq = (int)(bx >> 17), byq = (int)(by >> 17);
  for (int y = rowLo; y <= rowHi; y++) {
    const int row = DREV[y] * N;
    for (int x = 0; x < N; x++) {
      const int a = AM[y * N + x];
      if (!a) continue;
      const int sa = sample(SA, (x << 8) + axq, (y << 8) + ayq);
      const int sb = sample(SB, (x << 8) + bxq, (y << 8) + byq);
      const int ph = (((sa * gA) >> 12) + ((sb * gB) >> 12)) & 1023;
      RE[row + DREV[x]] = (a * SIN[(ph + 256) & 1023]) >> 8;
      IM[row + DREV[x]] = (a * SIN[ph]) >> 8;
    }
  }
  for (int y = rowLo; y <= rowHi; y++) fft64(RE, IM, DREV[y] * N, 1);
  for (int u = ul; u <= ur; u++) fft64(RE, IM, (u + 32) & 63, N);
  for (int v = 0; v < N; v++) {
    spanLo[v] = N;
    spanHi[v] = -1;
  }
  memset(IMG, 0, N * N * sizeof(int32_t));
  for (int v = 0; v < N; v++) {
    const int yr = ((v + 32) & 63) * N;
    const int ua = WLO[v] > ul ? WLO[v] : ul, ub = WHI[v] < ur ? WHI[v] : ur;
    for (int u = ua; u <= ub; u++) {
      const int p = yr + ((u + 32) & 63);
      const int32_t r = RE[p], i = IM[p];
      const int32_t pw = ((r * r + i * i) >> 4) * kn;
      const int q = (v << 6) + u;
      int32_t val = ((pw >> 12) * WIN[q]) >> 8;
      if (val < 16) {
        val = 0;
      } else {
        if (u < spanLo[v]) spanLo[v] = u;
        if (u > spanHi[v]) spanHi[v] = u;
      }
      IMG[q] = val;
    }
  }

  const int tz = divFloor(SIN[z] * 256, cz);
  const int dR = (tz * 150) >> 8, dB = -((tz * 180) >> 8);
  const int s1 = sec - 256;
  for (int c = 0; c < 3; c++) {
    int ext = 256 - ((s1 * (c == 0 ? 23 : c == 1 ? 38 : 62)) >> 8);
    ext = ext < 40 ? 40 : ext;
    const int spread = INV[c] * INV[c];
    flux[c] = divFloor(((GOLD[c] * ext) >> 8) * spread, 36864);
    flux[3 + c] = (divFloor(((BLUE[c] * ext) >> 8) * spread, 36864) * 150) >> 8;
  }

  for (int y = 0; y < H; y++) {
    int xl = W, xh = -1;
    for (int k = 0; k < 6; k++) {
      const int s = k >= 3 ? 1 : 0, c = k - 3 * s, inv = INV[c];
      const int vq = ((((y << 8) - (s ? sy1 : sy0) - (c == 0 ? dR : c == 2 ? dB : 0)) * inv) >> 8) + (32 << 8);
      if (vq < 0 || vq >= 63 << 8) continue;
      const int v0 = vq >> 8, fy = vq & 255, o = k * N, r0 = v0 * N, r1 = r0 + N;
      int ua = spanLo[v0] < spanLo[v0 + 1] ? spanLo[v0] : spanLo[v0 + 1];
      int ub = spanHi[v0] > spanHi[v0 + 1] ? spanHi[v0] : spanHi[v0 + 1];
      if (ub < 0) continue;
      ua = ua > 0 ? ua - 1 : 0;
      ub = ub < 63 ? ub + 1 : 63;
      const int u0 = ((-(s ? sx1 : sx0) * inv) >> 8) + (32 << 8);
      int xa = -divFloor(u0 - (ua << 8), inv), xb = divFloor((ub << 8) - 1 - u0, inv);
      xa = xa < 0 ? 0 : xa;
      xb = xb > W - 1 ? W - 1 : xb;
      if (xa > xb) continue;
      if (xa < xl) xl = xa;
      if (xb > xh) xh = xb;
      const int ra = (u0 + xa * inv) >> 8, rz = ((u0 + xb * inv) >> 8) + 1;
      for (int u = ra; u <= rz; u++) rb[o + u] = ((IMG[r0 + u] << 8) + (IMG[r1 + u] - IMG[r0 + u]) * fy) >> 8;
      const int32_t f = flux[k];
      for (int x = xa; x <= xb; x++) {
        const int uq = u0 + x * inv;
        const int ui = o + (uq >> 8), fx = uq & 255;
        acc[c * W + x] += (((rb[ui] << 8) + (rb[ui + 1] - rb[ui]) * fx) >> 8) * f;
      }
    }
    for (int x = 0; x < xl; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    for (int x = xh + 1; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    for (int x = xl; x <= xh; x++) {
      const int32_t r = acc[x], gg = acc[W + x], b = acc[2 * W + x];
      const int32_t m = r > gg ? (r > b ? r : b) : gg > b ? gg : b;
      if (m < MZ) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      const int t = TONE[log32((uint32_t)m)];
      const int sh = 23 - __builtin_clz((uint32_t)m);
      const int32_t rc = RCP[(m >> sh) - 256];
      PFCanvas::setPixel(x, y, (uint8_t)((t * (((r >> sh) * rc) >> 16)) >> 8), (uint8_t)((t * (((gg >> sh) * rc) >> 16)) >> 8), (uint8_t)((t * (((b >> sh) * rc) >> 16)) >> 8));
    }
    if (xh >= 0)
      for (int c = 0; c < 3; c++) memset(acc + c * W + xl, 0, (xh - xl + 1) * sizeof(int32_t));
  }
  PFCanvas::present();
}
}  // namespace LuckyFrame
