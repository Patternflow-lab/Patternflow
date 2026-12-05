// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cloud Inversion
// Author:  patternflow-lab
// Lineage: original, pattern round 350 (a temperature-inversion valley fog; no named technique)
// Twin:    incoming/pattern-study/patterns/cloud-inversion.js (the JavaScript is the source of truth)
//
// The device's copy of Cloud Inversion, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing here calls libm and nothing is random. setup() builds every
// table with integer arithmetic (a sine from Bhaskara's rational formula,
// hashed value noise, integer colour ramps), so the JavaScript and this file
// build the same tables and draw the same frames. A frame is one pass over
// the ridges per column for the fog lines, then one pass over the LEDs, front
// to back, that stops at the first ridge covering the LED. The statics come
// to about 26 KB. The clocks are 32-bit microsecond counts that wrap by
// themselves, so no state builds up and a knob acts on the next frame.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CloudInversion {
const char* NAME = "Cloud Inversion";
const char* const KNOB_LABELS[4] = {"Inversion", "Billow", "Ridges", "Spill"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NMAX = 6;

// knobs, opening where the Lab opens them
float inversion = 0.0f;
float billow = 2.0f;
float ridges = 2.0f;
float spill = 0.06f;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int smooth(int t) { return (t * t * (768 - 2 * t)) >> 16; }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int lerpi(int a, int b, int t) { return a + (((b - a) * t) >> 8); }

static uint32_t isqrt64(uint64_t n) {
  uint64_t r = 0, bit = (uint64_t)1 << 62;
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
  return (uint32_t)r;
}

static int hsh(int a, int b, int c) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u + (uint32_t)c * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return (int)(h & 255u);
}

static void ramp(uint8_t* out, int off, int n, const int (*keys)[4], int nk) {
  for (int i = 0; i < n; i++) {
    int k = 0;
    while (k < nk - 2 && i >= keys[k + 1][0]) k++;
    const int* a = keys[k];
    const int* b = keys[k + 1];
    const int t = ((i - a[0]) * 256) / (b[0] - a[0]);
    for (int c = 0; c < 3; c++) out[(off + i) * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8));
  }
}

// ---------------------------------------------------------------- tables
int16_t SIN[1024];   // Q14, 1024 steps a turn
int16_t NOIA[256];   // looping noises, -128..127, lattice cells of 16 and 32 steps
int16_t NOIB[256];
uint8_t TEXF[64 * 32];  // fog streaks: long across, thin down
int16_t BILL[1024];     // a billow by phase: fog top height -256..256
uint8_t LIPW[1024];     // the bright lip along the crest
uint8_t CAVD[1024];     // the dark pocket under the face
int16_t DEPB[64];
uint8_t LIPR[32];
uint8_t CAVR[32];
uint8_t ROLR[64];
uint8_t SUNP[256];
int8_t PRM[96];         // PROL repeated every nine rows
uint8_t CIR[48];
uint8_t MISTW[16];
uint8_t GLOW[256];
uint8_t SKYC[H * 3];

static const int PROL[9] = {16, 6, -14, -36, -48, -42, -32, -12, 4};
static const int ROLA[8] = {3, 3, 3, 3, 2, 2, 2, 1};
static const int RIMW[3] = {118, 64, 26};
static const int LAM[6][5] = {{61, 37, 23, 13, 7}, {53, 41, 19, 11, 6}, {67, 31, 25, 14, 8}, {47, 35, 21, 12, 7}, {59, 29, 17, 10, 6}, {71, 43, 27, 15, 8}};
static const int PHS[6][5] = {{120, 700, 330, 910, 300}, {480, 90, 640, 250, 610}, {800, 400, 150, 560, 40}, {300, 950, 770, 20, 770}, {610, 210, 880, 440, 150}, {70, 520, 960, 690, 880}};
static const int AMP[5] = {100, 62, 40, 26, 16};
static const int BKS[6] = {1170, 1030, 920, 820, 740, 680};
static const int BAMP[6] = {448, 560, 700, 840, 1000, 1160};
static const int BRATE[6] = {520, 603, 686, 769, 852, 935};

// ---------------------------------------------------------------- state
int nr = 0;
int lvl = 52, bq = 128, spq = 15;
int foot[NMAX], range_[NMAX];
int cq[NMAX * W];
int16_t pot[NMAX * W];
uint8_t terr[NMAX * 8 * 32 * 3];
uint8_t fogp[NMAX * 64 * 3];
uint8_t mist[NMAX * 3];
uint32_t c41, c67, c97, cSX, cSX2, cSY, cWm, cSL, cDw, cS1, cS2, cT1, cT2, sA, sB, sT;
uint32_t cb[NMAX];

// per frame
int TOP[NMAX * W];
int FOGQ[NMAX * W];
int16_t PHI[NMAX * W];
int16_t BS[NMAX * W];
int16_t LT[NMAX * W];
int TL[NMAX * W];
int LITF[W];
int TMP[W];

static void lattice(int16_t* out, int cell, int seed) {
  const int nc = 256 / cell;
  for (int i = 0; i < 256; i++) {
    const int c = i / cell;
    const int f = ((i % cell) * 256) / cell;
    const int a = hsh(c, seed, 1);
    const int b = hsh((c + 1) % nc, seed, 1);
    out[i] = (int16_t)(a + (((b - a) * smooth(f)) >> 8) - 128);
  }
}

static int octave(int x, int y, int cw, int ch, int o) {
  const int nx = 64 / cw, ny = 32 / ch;
  const int ix = x / cw, iy = y / ch;
  const int fx = ((x % cw) * 256) / cw, fy = ((y % ch) * 256) / ch;
  const int sx = smooth(fx), sy = smooth(fy);
  const int v00 = hsh(ix, iy, o), v10 = hsh((ix + 1) % nx, iy, o), v01 = hsh(ix, (iy + 1) % ny, o), v11 = hsh((ix + 1) % nx, (iy + 1) % ny, o);
  const int top = v00 + (((v10 - v00) * sx) >> 8), bot = v01 + (((v11 - v01) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}

static void resetState() {
  nr = 0;
  lvl = 52;
  bq = 128;
  spq = 15;
  c41 = 0x1d000000u; c67 = 0x62000000u; c97 = 0x8b000000u;
  cSX = 0x2c000000u; cSX2 = 0xb3000000u; cSY = 0x70000000u; cWm = 0x41000000u; cSL = 0x55000000u; cDw = 0x0c000000u;
  cS1 = 0x20000000u; cS2 = 0x91000000u; cT1 = 0x3a000000u; cT2 = 0xc4000000u;
  sA = 0x12000000u; sB = 0x68000000u; sT = 0x7e000000u;
  for (int i = 0; i < NMAX; i++) cb[i] = 0x1f3a5b79u * (uint32_t)(i + 1);
}

// the ridges, their colours and their saddles, for n ridges
static void rebuild(int n) {
  nr = n;
  int hn[W];
  for (int i = 0; i < n; i++) {
    const int t = n > 1 ? (i * 256) / (n - 1) : 0;
    foot[i] = 70 + (((134 - 70) * t) >> 8);
    range_[i] = ((34 + ((52 * t) >> 8)) * (256 - 22 * (n - 2))) >> 8;
    int lo = 1 << 30, hi = -(1 << 30);
    for (int x = 0; x < W; x++) {
      int s = 0;
      for (int k = 0; k < 5; k++) {
        const int step = (1024 * 256) / LAM[i][k];
        s += AMP[k] * SIN[(((x * step) >> 8) + PHS[i][k]) & 1023];
      }
      hn[x] = s;
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
    const int span = (hi - lo) ? (hi - lo) : 1;
    for (int x = 0; x < W; x++) {
      const int h0 = ((hn[x] - lo) * 255) / span;
      const int hs = h0 + ((h0 * (255 - h0)) >> 10);
      cq[i * W + x] = foot[i] * 256 - hs * range_[i];
    }
    const int o = i * W;
    int cmin = 1 << 30, cmax = -(1 << 30);
    for (int x = 0; x < W; x++) {
      if (cq[o + x] < cmin) cmin = cq[o + x];
      if (cq[o + x] > cmax) cmax = cq[o + x];
    }
    const int cspan = (cmax - cmin) ? (cmax - cmin) : 1;
    for (int x = 0; x < W; x++) pot[o + x] = (int16_t)(150 + ((106 * smooth(((cq[o + x] - cmin) * 256) / cspan)) >> 8));

    // ground colours: pale blue haze far away, dark navy near, a warm tint and a rim where a slope faces the sun
    static const int HAZE[3] = {150, 172, 212}, NAVY[3] = {20, 28, 68}, WARM[3] = {255, 176, 120}, RIMW0[3] = {255, 210, 146}, RIMC[3] = {110, 134, 190};
    const int kw = 70 - ((30 * t) >> 8);
    const int tt = (t * (96 + (t >> 1))) >> 8;
    for (int L = 0; L < 8; L++)
      for (int d = 0; d < 32; d++) {
        const int idx = ((i * 8 + L) * 32 + d) * 3;
        for (int c = 0; c < 3; c++) {
          int v = lerpi(HAZE[c], NAVY[c], tt);
          v += (((WARM[c] - v) * L * kw) >> 11);
          if (d < 3) {
            const int rim = lerpi(RIMC[c], RIMW0[c], (L * 256) / 7);
            v += ((rim - v) * ((RIMW[d] * (96 + L * 20)) >> 8)) >> 8;
          }
          terr[idx + c] = (uint8_t)clampi(v, 0, 255);
        }
      }
    // fog colour by light 0..63, hazier for the far ridges
    static const int FK[8][4] = {{0, 12, 16, 52}, {8, 34, 42, 92}, {16, 76, 82, 142}, {26, 150, 148, 190}, {40, 232, 190, 206}, {50, 255, 224, 216}, {58, 255, 238, 224}, {63, 255, 246, 208}};
    const int off = i * 64;
    ramp(fogp, off, 64, FK, 8);
    const int hz = 72 - ((72 * t) >> 8);
    static const int HZC[3] = {208, 204, 228};
    for (int k = 0; k < 64; k++)
      for (int c = 0; c < 3; c++) fogp[(off + k) * 3 + c] = (uint8_t)lerpi(fogp[(off + k) * 3 + c], HZC[c], hz);
    for (int c = 0; c < 3; c++) mist[i * 3 + c] = fogp[(off + 26) * 3 + c];
  }
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t q = (int64_t)i * (512 - i);
    const int v = (int)((262144 * q) / (1310720 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)(-v);
  }
  lattice(NOIA, 16, 11);
  lattice(NOIB, 32, 23);
  for (int y = 0; y < 32; y++)
    for (int x = 0; x < 64; x++)
      TEXF[y * 64 + x] = (uint8_t)clampi((octave(x, y, 32, 4, 5) * 120 + octave(x, y, 16, 2, 6) * 70 + octave(x, y, 64, 8, 7) * 66) >> 8, 0, 255);

  for (int p = 0; p < 1024; p++) {
    int v;
    if (p < 660) v = -256 + ((512 * smooth((p * 256) / 660)) >> 8);
    else if (p < 720) v = 256;
    else if (p < 830) v = 256 - ((512 * smooth(((p - 720) * 256) / 110)) >> 8);
    else v = -256;
    BILL[p] = (int16_t)v;
    const int dl = p > 680 ? p - 680 : 680 - p;
    LIPW[p] = (uint8_t)(dl < 140 ? (255 * smooth(((140 - dl) * 256) / 140)) >> 8 : 0);
    int c = 0;
    if (p >= 650 && p < 740) c = smooth(((p - 650) * 256) / 90);
    else if (p >= 740 && p < 960) c = smooth(((960 - p) * 256) / 220);
    CAVD[p] = (uint8_t)(c > 255 ? 255 : c);
  }
  for (int d = 0; d < 64; d++) ROLR[d] = (uint8_t)(d < 60 ? (255 * smooth(((60 - d) * 256) / 60)) >> 8 : 0);
  for (int d = 0; d < 64; d++) DEPB[d] = (int16_t)((d < 9 ? (22 * smooth(((9 - d) * 256) / 9)) >> 8 : 0) - ((imin(d, 40) * 12) / 40));
  for (int d = 0; d < 32; d++) {
    LIPR[d] = (uint8_t)(d < 2 ? (d == 0 ? 255 : 150) : d == 2 ? 50 : 0);
    CAVR[d] = (uint8_t)(d < 2 ? 0 : d < 7 ? (255 * smooth(((7 - d) * 256) / 5)) >> 8 : 0);
  }
  for (int k = 0; k < 96; k++) PRM[k] = (int8_t)PROL[k % 9];
  for (int i = 0; i < 256; i++) SUNP[i] = (uint8_t)((255 * smooth(256 - i)) >> 8);
  for (int y = 0; y < 48; y++) {
    int v = 255;
    if (y < 3) v = 0;
    else if (y < 12) v = smooth(((y - 2) * 256) / 10);
    else if (y > 34) v = y < 46 ? smooth(((46 - y) * 256) / 12) : 0;
    CIR[y] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int k = 0; k < 16; k++) MISTW[k] = (uint8_t)((140 * smooth(((16 - k) * 256) / 16)) >> 8);
  for (int i = 0; i < 256; i++) {
    const int r = (int)isqrt64((uint64_t)i * 2 * 256);
    int g;
    const int core = 68, edge = 92;
    if (r < core) g = 255;
    else if (r < edge) g = 255 - (((255 - 150) * (((r - core) * 256) / (edge - core))) >> 8);
    else {
      const int s = clampi(256 - (((r - edge) * 256) / (360 - edge)), 0, 256);
      g = (150 * ((s * s) >> 8)) >> 8;
    }
    GLOW[i] = (uint8_t)clampi(g, 0, 255);
  }
  static const int SK[7][4] = {{0, 14, 16, 64}, {9, 28, 40, 112}, {19, 80, 122, 192}, {29, 168, 192, 228}, {36, 250, 194, 170}, {46, 255, 170, 134}, {127, 255, 150, 120}};
  ramp(SKYC, 0, H, SK, 7);
  resetState();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &inversion, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &billow, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &ridges, 2.0f, 6.0f, 4.0f / 48.0f);
  PFParams::apply(input, 3, &spill, 0.0f, 1.0f, 1.0f / 48.0f);
  lvl = PFMath::ifloor(52.0f + inversion * 148.0f + 0.5f);
  bq = PFMath::ifloor((billow * 256.0f) / 4.0f + 0.5f);
  spq = PFMath::ifloor(spill * 256.0f + 0.5f);
  const int n = PFMath::ifloor(ridges + 0.5f);
  if (n != nr) rebuild(n);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  c41 += us * 105u;
  c67 += us * 64u;
  c97 += us * 44u;
  cSX += us * 33u;
  cSX2 += us * 19u;
  cSY += us * 23u;
  cWm += us * 34u;
  cSL += us * 15u;
  cDw += us * 27u;
  cS1 += us * 11u;
  cS2 += us * 17u;
  cT1 += us * 77u;
  cT2 += us * 129u;
  sA += us * 40u;
  sB += us * 60u;
  sT += us * 52u;
  for (int i = 0; i < NMAX; i++) cb[i] += us * (uint32_t)BRATE[i];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (nr == 0) {
    PFCanvas::present();
    return;
  }
  const int n = nr;
  const int sps = (int)isqrt64((uint64_t)spq * 256);

  // ---- the light
  const int sunX = 32 + ((13 * SIN[cSX >> 22]) >> 14) + ((5 * SIN[cSX2 >> 22]) >> 14);
  const int sunY = 38 + ((3 * SIN[cSY >> 22]) >> 14);
  const int warm = 170 + ((60 * SIN[cWm >> 22]) >> 14);
  const int slI = (int)(cSL >> 22);
  const int dsh = (7 * SIN[cDw >> 22]) >> 14;
  for (int x = 0; x < W; x++) {
    const int dx = x > sunX ? x - sunX : sunX - x;
    const int a = dx * 5 > 255 ? 255 : dx * 5;
    LITF[x] = clampi(((SUNP[a] * warm) >> 8) + ((SIN[(x * 13 + slI) & 1023] * 36) >> 14), 0, 255);
  }

  // ---- stratus: two thin streaks in the sky
  const int s1x = 32 + ((30 * SIN[cS1 >> 22]) >> 14), s2x = 32 - ((26 * SIN[((cS2 >> 22) + 200) & 1023]) >> 14);
  const int s1y = 10 + ((2 * SIN[cS2 >> 22]) >> 14), s2y = 20 + ((2 * SIN[((cS1 >> 22) + 500) & 1023]) >> 14);

  // ---- per ridge, per column: the fog line, billow, light and spill
  const int sAq = (int)(sA >> 24), sBq = (int)(sB >> 24), sTq = (int)(sT >> 24);
  const int c1 = (int)(cT1 >> 22), c2 = (int)(cT2 >> 22);
  for (int i = 0; i < n; i++) {
    const int o = i * W;
    const int ft = foot[i], rg = range_[i];
    const int b1 = SIN[((int)(c41 >> 22) + 90 * i) & 1023];
    const int b2 = SIN[((int)(c67 >> 22) + 210 * i + 300) & 1023];
    const int b3 = SIN[((int)(c97 >> 22) + 130 * i + 600) & 1023];
    const int lvB = lvl + ((b1 * 14) >> 14) + ((b2 * 11) >> 14) + ((b3 * 9) >> 14);
    const int ampQ = (BAMP[i] * bq) >> 8;
    const int cbi = (int)(cb[i] >> 22);
    const int ks = BKS[i];
    for (int x = 0; x < W; x++) {
      const int nz = NOIA[(x + sAq + i * 53) & 255];
      const int lv = clampi(lvB + ((nz * 18) >> 7), 8, 244);
      const int phi = ((((x * ks) >> 4) - cbi + ((NOIB[(x * 2 + sBq + i * 40) & 255] * 96) >> 7)) & 1023);
      const int env = 200 + ((NOIB[(x * 2 + 100 - sBq + i * 17) & 255] * 56) >> 7);
      const int bs = (bq * env) >> 8;
      const int bo = (((BILL[phi] * ampQ) >> 8) * env) >> 8;
      const int fq = ft * 256 - lv * rg - bo;
      FOGQ[o + x] = fq;
      PHI[o + x] = (int16_t)phi;
      BS[o + x] = (int16_t)bs;
      const int cqv = cq[o + x];
      TOP[o + x] = fq < cqv ? fq : cqv;
    }
    // ground facing the sun
    for (int x = 0; x < W; x++) {
      const int xa = x > 0 ? x - 1 : 0, xb = x < W - 1 ? x + 1 : W - 1;
      int s = (cq[o + xb] - cq[o + xa]) >> 8;
      if (x >= sunX) s = -s;
      LT[o + x] = (int16_t)(3 + ((s * 3) >> 2));
    }
    for (int x = 0; x < W; x++) {
      const int xa = x > 0 ? x - 1 : 0, xb = x < W - 1 ? x + 1 : W - 1;
      TMP[x] = clampi((LT[o + xa] + 2 * LT[o + x] + LT[o + xb] + 2) >> 2, 0, 7);
    }
    for (int x = 0; x < W; x++) LT[o + x] = (int16_t)TMP[x];
    // spill: streamers hang from the crest down toward the fog
    if (spq > 0) {
      const int gl = 200 + ((SIN[(c1 + 170 * i) & 1023] * 40) >> 14) + ((SIN[(c2 + 90 * i + 200) & 1023] * 24) >> 14);
      for (int x = 0; x < W; x++) {
        const int avail = FOGQ[o + x] - cq[o + x];
        if (avail <= 0) {
          TL[o + x] = 0;
          continue;
        }
        const int fv = NOIB[(x * 9 + sTq + i * 29) & 255] + 128;
        const int fing = clampi(((fv * 3) >> 1) - 10, 0, 256);
        const int act = 160 + (NOIA[(x * 3 + sTq + i * 61) & 255] >> 1);
        const int len = ((avail * 6) * sps) >> 8;
        TL[o + x] = (((((((len * pot[o + x]) >> 8) * fing) >> 8) * act) >> 8) * gl) >> 8;
      }
    } else {
      for (int x = 0; x < W; x++) TL[o + x] = 0;
    }
  }

  // ---- the LEDs
  const int sBh = (int)(sB >> 22);
  const int cirX = (sBh * 3) >> 5;
  int sxo[NMAX];
  for (int i = 0; i < n; i++) sxo[i] = ((sBh * (2 + i)) >> 5) + i * 19;
  for (int y = 0; y < H; y++) {
    const int yq = y * 256;
    const int yc = yq + 128;
    for (int x = 0; x < W; x++) {
      int ar = 0, ag = 0, ab = 0, wleft = 256;
      for (int i = n - 1; i >= 0; i--) {
        const int o = i * W + x;
        const int tq = TOP[o];
        int cov = yq + 256 - tq;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        const int fq = FOGQ[o], cqv = cq[o];
        int r, g, b;
        const bool inFog = fq <= cqv || yq >= fq;
        if (inFog) {
          const int d = yc - fq;
          const int dd = d >> 8;
          const int dr = d < 0 ? 0 : dd > 31 ? 31 : dd;
          int sh = 21 + ((LITF[x] * 22) >> 8) + DEPB[d < 0 ? 0 : dd > 63 ? 63 : dd];
          const int d6 = d < 0 ? 0 : dd > 63 ? 63 : dd;
          int ty = d6 + i * 7, ts = 4;
          if (bq > 0) {
            const int ph = PHI[o], bs = BS[o];
            const int rr = ROLR[d6];
            const int w = (BILL[ph] * rr) >> 8;
            ty += (w * ((bs * 6) >> 8)) >> 8;
            ts = 4 + ((bs * 26) >> 8);
            // the slanted rolls end sixty rows down, the lip after three rows and the pocket after seven
            if (rr) {
              const int kb = (d6 * 57) >> 9;
              const int disp = (BILL[(ph + kb * 150) & 1023] * ((bs * ROLA[kb]) >> 8)) >> 8;
              sh += (PRM[d6 + disp + 27] * ((bs * rr) >> 8)) >> 8;
            }
            if (dr < 3) sh += ((LIPW[ph] * LIPR[dr] >> 8) * bs) >> 10;
            if (dr < 7) sh -= ((CAVD[ph] * CAVR[dr] >> 8) * bs) >> 10;
          }
          const int tex = TEXF[((x + sxo[i]) & 63) + ((ty & 31) << 6)];
          sh += ((tex - 128) * ts) >> 7;
          sh = sh < 0 ? 0 : sh > 63 ? 63 : sh;
          const int k = (i * 64 + sh) * 3;
          r = fogp[k]; g = fogp[k + 1]; b = fogp[k + 2];
        } else {
          // ground above the fog line
          int dq = (yc - cqv) >> 8;
          dq = dq < 0 ? 0 : dq > 31 ? 31 : dq;
          const int k = ((i * 8 + LT[o]) * 32 + dq) * 3;
          r = terr[k]; g = terr[k + 1]; b = terr[k + 2];
          const int above = (fq - yc) >> 8;
          if (above < 16) {
            const int w = MISTW[above < 0 ? 0 : above];
            r += ((mist[i * 3] - r) * w) >> 8;
            g += ((mist[i * 3 + 1] - g) * w) >> 8;
            b += ((mist[i * 3 + 2] - b) * w) >> 8;
          }
          // a spill tongue hanging from the crest
          const int tl = TL[o];
          if (tl > 0) {
            const int e = yc - cqv;
            const int a = e < 0 ? 0 : (((tl - e) * 21) >> 8);
            if (a > 0) {
              const int aa = a > 255 ? 255 : a;
              const int fo = i > 0 ? i - 1 : 0;
              int sh = 44 + ((LITF[x] * 10) >> 8) - (e >> 9);
              sh += (NOIB[(x * 9 + sTq + i * 29 + (e >> 11)) & 255] * 22) >> 7;
              sh = sh < 0 ? 0 : sh > 63 ? 63 : sh;
              const int kk = (fo * 64 + sh) * 3;
              const int aw = (aa * 236) >> 8;
              r += ((fogp[kk] - r) * aw) >> 8;
              g += ((fogp[kk + 1] - g) * aw) >> 8;
              b += ((fogp[kk + 2] - b) * aw) >> 8;
            }
          }
          // the row that holds the fog line is part ground, part fog
          if (yq + 256 > fq) {
            const int fcov = yq + 256 - fq;
            int sh = 21 + ((LITF[x] * 22) >> 8) + DEPB[0];
            sh = sh > 63 ? 63 : sh;
            const int kk = (i * 64 + sh) * 3;
            r += ((fogp[kk] - r) * fcov) >> 8;
            g += ((fogp[kk + 1] - g) * fcov) >> 8;
            b += ((fogp[kk + 2] - b) * fcov) >> 8;
          }
        }
        const int w = (cov * wleft) >> 8;
        ar += r * w; ag += g * w; ab += b * w;
        wleft -= w;
        if (wleft <= 0) break;
      }
      if (wleft > 0) {
        // sky: the row's colour, the sun's glow and the stratus
        const int ys = clampi(y + dsh, 0, H - 1) * 3;
        int r = SKYC[ys], g = SKYC[ys + 1], b = SKYC[ys + 2];
        const int dx = x - sunX, dy = y - sunY;
        const int d2 = dx * dx + dy * dy;
        if (d2 < 512) {
          const int gl = GLOW[d2 >> 1];
          const int gw = (gl * (150 + (warm >> 2))) >> 8;
          r += ((255 - r) * gw) >> 8;
          g += ((226 - g) * gw) >> 8;
          b += ((160 - b) * gw) >> 8;
          if (gl > 200) {
            const int cw = ((gl - 200) * 4) & 255;
            r += ((255 - r) * cw) >> 8;
            g += ((250 - g) * cw) >> 8;
            b += ((220 - b) * cw) >> 8;
          }
        }
        if (y < 48 && CIR[y] > 0) {
          const int tex = TEXF[((x + cirX) & 63) + ((y & 31) << 6)];
          int ca = (tex - 118) * 3;
          ca = ca < 0 ? 0 : ca > 255 ? 255 : ca;
          ca = (ca * CIR[y] * 90) >> 16;
          r += ((255 - r) * ca) >> 8;
          g += ((222 - g) * ca) >> 8;
          b += ((216 - b) * ca) >> 8;
        }
        const int ry1 = y > s1y ? y - s1y : s1y - y, ry2 = y > s2y ? y - s2y : s2y - y;
        if (ry1 <= 3 || ry2 <= 3) {
          const int sdx = x > s1x ? x - s1x : s1x - x, sdx2 = x > s2x ? x - s2x : s2x - x;
          const int px1 = sdx < 24 ? SUNP[(sdx * 256) / 24] : 0;
          const int px2 = sdx2 < 20 ? SUNP[(sdx2 * 256) / 20] : 0;
          int sa = 0;
          if (ry1 <= 3) sa = (px1 * (255 - ry1 * 64)) >> 8;
          if (ry2 <= 3) {
            const int v = (px2 * (204 - ry2 * 51)) >> 8;
            if (v > sa) sa = v;
          }
          sa = (sa * 90) >> 8;
          r += ((255 - r) * sa) >> 8;
          g += ((214 - g) * sa) >> 8;
          b += ((208 - b) * sa) >> 8;
        }
        ar += r * wleft; ag += g * wleft; ab += b * wleft;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(ar >> 8), (uint8_t)(ag >> 8), (uint8_t)(ab >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace CloudInversion
