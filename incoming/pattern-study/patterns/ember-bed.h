// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ember Bed
// Author:  patternflow-lab
// Lineage: original, pattern round 370; one temperature per lump with its own slow clocks, Voronoi cracks baked in the tilted plane of the bed, a black-body ramp built in integers
// Twin:    incoming/pattern-study/patterns/ember-bed.js (the JavaScript is the source of truth)
//
// The device's copy of Ember Bed, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() cuts the lumps from one 32-bit random draw. For each of the
// 6,272 LEDs of the bed it finds the nearest site of a jittered net in the
// tilted plane and how far the nearest crack is, does the same for a finer
// net, adds a smooth noise, turns the distances into two glow bytes, and packs
// the lump number, the two glows and the noise into one 32-bit word of a 32 KB
// map from PFMem. It also builds the black-body, spark, gust and smoke tables
// and runs four hundred 20 ms steps. A frame then reads one word per LED,
// scales one glow by the lump's craze, adds the other, multiplies by the
// lump's heat, reads one palette entry and, on an ashy lump, blends. The
// lumps, the gusts and the sparks are a few hundred steps of integer
// arithmetic, nothing a frame can feel. No libm call runs, nothing is
// allocated after setup(), and the statics come to about 23 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace EmberBed {
const char* NAME = "Ember Bed";
const char* const KNOB_LABELS[4] = {"Craze", "Draft", "Crust", "Core"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int YB = 30;
constexpr int HZ = -24;
constexpr int STEP_US = 20000;
constexpr int NU = 12;
constexpr int NV = 14;
constexpr int NID = NU * NV;
constexpr int NU2 = 22;
constexpr int NV2 = 27;
constexpr int NSP = 24;
constexpr int GN = 1024;

// knobs, opening where the Lab opens them
float crazeK = 0.0f;
float draftK = 2.0f;
float crustK = 0.0f;
float coreK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn

int16_t ISX[FRAME_H];
uint8_t QR[FRAME_H];
int32_t VR[FRAME_H];
uint32_t SEED = 0;
static uint32_t* MAP = nullptr;  // per LED: lump id, distance to a lump crack, to a check crack, noise; from PFMem
int16_t CNT[NID];
int16_t CX[NID], CY[NID];  // lump centre, LEDs
uint8_t BASE[NID], RA[NID], FAC[NID], CZC[NID], FALLC[NID];
uint16_t RB[NID], FQ[NID];
uint32_t PA[NID], PB[NID], FPH[NID];
int32_t TC[NID];  // temperature, Q8 of 0..255
int32_t AC[NID];  // ash, Q8 of 0..255
uint8_t WID[NID];  // how far a collapse has opened the cracks, 0..255
uint16_t HF[NID];  // the heap's share of this lump this frame, Q8
uint8_t TF[NID], CZE[NID], CWB[NID], FT[NID], LUMC[NID];  // this frame, per lump
uint16_t TG[NID], AB[NID];
int16_t NBA[NID];
uint8_t NBN[NID];
uint8_t NBL[NID * 10];  // the lumps each lump touches
uint8_t CAND[NID];
uint8_t SEAM1[256], SEAM2[256];
uint8_t CMT[256], SPT[256];  // by the LED's noise: how far the cracks show, how hard the skin glows
uint8_t PRR[256], PRG[256], PRB[256];
uint8_t SPR[256], SPG[256], SPB[256];
uint16_t CWR[FRAME_H], CWR2[FRAME_H], FF[FRAME_H];
uint8_t HFALL[FRAME_H], HZR[FRAME_H];  // the mist the far rows sit in
uint8_t GPROF[GN];
uint8_t NZ[1024];
static const int DIRX[8] = {256, 181, 0, -181, -256, -181, 0, 181};
static const int DIRY[8] = {0, 181, 256, 181, 0, -181, -256, -181};
int GA[2], GD[2], GP0[2], GV[2], GAMP[2];
int32_t GCX[2][FRAME_W];
int32_t GRY[2][FRAME_H];
int32_t CH[FRAME_W], CACC[FRAME_W], CT[FRAME_W];

int32_t SPX[NSP], SPY[NSP], SVX[NSP], SVY[NSP];
int32_t SPL[NSP], SPL0[NSP], SPB0[NSP];

bool built = false;
uint32_t mc = 0u;
int acc = 0;
int fr = 0;
int dq = 128, crz = 128, crustI = 128, coreI = 15;
int gt = 120, et = 900, pt = 60;

uint32_t rs = 1;
inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

inline uint32_t hash2(int32_t a, int32_t b) {
  uint32_t h = ((uint32_t)a * 0x27d4eb2du) ^ ((uint32_t)b * 0x165667b1u) ^ 0x9e3779b9u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// the site of a cell of the lump net and of the finer net, in Q12 bed units
inline int s1u(int iu, int iv) { return (iu - 6) * 4096 + 200 + (int)(hash2((int32_t)(SEED ^ 0x1234u), iu * NV + iv) % 3700u); }
inline int s1v(int iu, int iv) { return (iv - 1) * 4096 + 200 + (int)(hash2((int32_t)(SEED ^ 0x5678u), iu * NV + iv) % 3700u); }
inline int s2u(int iu, int iv) { return (iu - 11) * 2048 + 110 + (int)(hash2((int32_t)(SEED ^ 0x2345u), iu * NV2 + iv) % 1830u); }
inline int s2v(int iu, int iv) { return (iv - 1) * 2048 + 110 + (int)(hash2((int32_t)(SEED ^ 0x6789u), iu * NV2 + iv) % 1830u); }

uint32_t isqrt(uint32_t n) {
  uint32_t r = 0, b = 1u << 30;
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

// smooth value noise on a lattice of 2^sh in Q12 bed units, 0..255
int vnoise(int pu, int pv, int sh, int salt) {
  const int ix = pu >> sh, iy = pv >> sh;
  const int m = (1 << sh) - 1;
  int fx = ((pu & m) << 8) >> sh, fy = ((pv & m) << 8) >> sh;
  fx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  fy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const int a = (int)(hash2(ix + salt, iy) & 255u), b = (int)(hash2(ix + 1 + salt, iy) & 255u);
  const int c = (int)(hash2(ix + salt, iy + 1) & 255u), d = (int)(hash2(ix + 1 + salt, iy + 1) & 255u);
  const int t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

// the same on the smoke tile, wrapping, lattice 2^s of 32
int tnoise(int px, int py, int s) {
  const int ix = px >> s, iy = py >> s;
  const int m = (1 << s) - 1;
  int fx = ((px & m) << 8) >> s, fy = ((py & m) << 8) >> s;
  fx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  fy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const int w = 32 >> s;
  const int v00 = (int)(hash2((int32_t)(SEED ^ 0xa5a5u), (ix % w) * 64 + (iy % w)) & 255u);
  const int v10 = (int)(hash2((int32_t)(SEED ^ 0xa5a5u), ((ix + 1) % w) * 64 + (iy % w)) & 255u);
  const int v01 = (int)(hash2((int32_t)(SEED ^ 0xa5a5u), (ix % w) * 64 + ((iy + 1) % w)) & 255u);
  const int v11 = (int)(hash2((int32_t)(SEED ^ 0xa5a5u), ((ix + 1) % w) * 64 + ((iy + 1) % w)) & 255u);
  const int t0 = v00 + (((v10 - v00) * fx) >> 8);
  const int t1 = v01 + (((v11 - v01) * fx) >> 8);
  return t0 + (((t1 - t0) * fy) >> 8);
}

int tr = 0, tg = 0, tbl = 0;
void stopAt(const int (*stops)[4], int n, int i) {
  int s = 0;
  while (s < n - 2 && i > stops[s + 1][0]) s++;
  const int* a = stops[s];
  const int* b = stops[s + 1];
  const int span = b[0] - a[0];
  const int t = span > 0 ? ((i - a[0]) * 256) / span : 0;
  tr = a[1] + (((b[1] - a[1]) * t) >> 8);
  tg = a[2] + (((b[2] - a[2]) * t) >> 8);
  tbl = a[3] + (((b[3] - a[3]) * t) >> 8);
}

static const int HEAT[10][4] = {
    {0, 0, 0, 0}, {22, 26, 2, 0}, {52, 84, 6, 0}, {88, 170, 18, 0}, {124, 232, 52, 2},
    {160, 255, 104, 6}, {194, 255, 156, 26}, {224, 255, 206, 84}, {244, 255, 234, 172}, {255, 255, 250, 228}};
static const int SPARK[6][4] = {
    {0, 0, 0, 0}, {40, 100, 10, 0}, {96, 214, 44, 2}, {156, 255, 106, 8}, {214, 255, 176, 52}, {255, 255, 238, 176}};

void build(uint32_t seed) {
  SEED = seed;
  for (int y = 0; y < 32; y++)
    for (int x = 0; x < 32; x++) NZ[y * 32 + x] = (uint8_t)((tnoise(x, y, 3) * 3 + tnoise(x, y, 2)) >> 2);
  int vacc = 0;
  for (int y = 0; y < FRAME_H; y++) {
    const int d = y - HZ;
    ISX[y] = 30720 / d;
    if (y >= YB) {
      const int q = 140 + ((d - 54) * 105) / 97;
      QR[y] = q > 255 ? 255 : q;
      const int dv = (ISX[y] * 256) / QR[y];
      VR[y] = vacc + (dv >> 1);
      vacc += dv;
    }
    const int t = y < YB ? 0 : y - YB;
    CWR[y] = (uint16_t)(256 - (t * 100) / 97);
    CWR2[y] = (uint16_t)(256 - (t * 60) / 97);
  }
  int a1 = 158, b1 = 97, a2 = 150, b2 = 105;
  for (int i = 0; i < 256; i++) {
    if (i < 6) {
      SEAM1[i] = 255;
      SEAM2[i] = 255;
    } else {
      SEAM1[i] = (uint8_t)(a1 + b1 > 255 ? 255 : a1 + b1);
      a1 = (a1 * 200) >> 8;
      b1 = (b1 * 235) >> 8;
      SEAM2[i] = (uint8_t)(a2 + b2 > 255 ? 255 : a2 + b2);
      a2 = (a2 * 185) >> 8;
      b2 = (b2 * 218) >> 8;
    }
  }
  for (int i = 0; i < 256; i++) {
    const int cm = (i - 90) * 4;
    CMT[i] = (uint8_t)(cm < 40 ? 40 : cm > 255 ? 255 : cm);
    SPT[i] = (uint8_t)((i * 3 + 255) >> 2);
  }
  int32_t* const CSX = TC;  // the sums of x and y, in arrays that setup() fills afterwards
  int32_t* const CSY = AC;
  for (int c = 0; c < NID; c++) {
    CNT[c] = 0;
    CSX[c] = 0;
    CSY[c] = 0;
  }
  int dd[9];
  for (int y = YB; y < FRAME_H; y++) {
    const int q = QR[y], isx = ISX[y], pv = VR[y];
    for (int x = 0; x < FRAME_W; x++) {
      const int pu = ((2 * x - 63) * isx) >> 1;
      int cu = (pu >> 12) + 6, cv = (pv >> 12) + 1;
      int best = 0, bd = 0x7fffffff, n = 0;
      for (int di = -1; di <= 1; di++)
        for (int dj = -1; dj <= 1; dj++, n++) {
          const int du = pu - s1u(cu + di, cv + dj), dv = ((pv - s1v(cu + di, cv + dj)) * q) >> 8;
          const int d2 = du * du + dv * dv;
          dd[n] = d2;
          if (d2 < bd) {
            bd = d2;
            best = n;
          }
        }
      const int ia = cu + best / 3 - 1, ja = cv + (best % 3) - 1;
      const int a = ia * NV + ja;
      const int au0 = s1u(ia, ja), av0 = s1v(ia, ja);
      int dm = 255 * 16;
      n = 0;
      for (int di = -1; di <= 1; di++)
        for (int dj = -1; dj <= 1; dj++, n++) {
          if (n == best) continue;
          const int au = au0 - s1u(cu + di, cv + dj), av = ((av0 - s1v(cu + di, cv + dj)) * q) >> 8;
          const int dab = (int)isqrt((uint32_t)(au * au + av * av));
          if (dab <= 0) continue;
          const int ds = (dd[n] - bd) / (2 * dab);
          const int e = (ds * 16) / isx;
          if (e < dm) dm = e;
        }
      cu = (pu >> 11) + 11;
      cv = (pv >> 11) + 1;
      best = 0;
      bd = 0x7fffffff;
      n = 0;
      for (int di = -1; di <= 1; di++)
        for (int dj = -1; dj <= 1; dj++, n++) {
          const int du = pu - s2u(cu + di, cv + dj), dv = ((pv - s2v(cu + di, cv + dj)) * q) >> 8;
          const int d2 = du * du + dv * dv;
          dd[n] = d2;
          if (d2 < bd) {
            bd = d2;
            best = n;
          }
        }
      const int ib = cu + best / 3 - 1, jb = cv + (best % 3) - 1;
      const int au1 = s2u(ib, jb), av1 = s2v(ib, jb);
      int dk = 255 * 16;
      n = 0;
      for (int di = -1; di <= 1; di++)
        for (int dj = -1; dj <= 1; dj++, n++) {
          if (n == best) continue;
          const int au = au1 - s2u(cu + di, cv + dj), av = ((av1 - s2v(cu + di, cv + dj)) * q) >> 8;
          const int dab = (int)isqrt((uint32_t)(au * au + av * av));
          if (dab <= 0) continue;
          const int ds = (dd[n] - bd) / (2 * dab);
          const int e = (ds * 16) / isx;
          if (e < dk) dk = e;
        }
      const int n1 = vnoise(pu, pv, 10, 1000), n2 = vnoise(pu, pv, 9, 5000);
      int d1 = dm + (((n1 - 128) * 14) >> 7);
      d1 = d1 < 0 ? 0 : d1 > 255 ? 255 : d1;
      int d2 = dk + (((n2 - 128) * 8) >> 7);
      d2 = d2 < 0 ? 0 : d2 > 255 ? 255 : d2;
      int tx = ((n1 * 3 + n2) >> 2) + ((NZ[((x * 5 + 7) & 31) | (((y * 5) & 31) << 5)] - 128) >> 3);
      tx = tx < 0 ? 0 : tx > 255 ? 255 : tx;
      const int s1 = (SEAM1[(d1 * CWR[y]) >> 8] * CMT[tx]) >> 8, s2 = SEAM2[(d2 * CWR2[y]) >> 8];
      MAP[y * FRAME_W + x] = (uint32_t)a | ((uint32_t)s1 << 8) | ((uint32_t)s2 << 16) | ((uint32_t)tx << 24);
      CNT[a]++;
      CSX[a] += x;
      CSY[a] += y;
    }
  }
  for (int c = 0; c < NID; c++) NBN[c] = 0;
  for (int y = YB; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int a = (int)(MAP[y * FRAME_W + x] & 255u);
      for (int k = 0; k < 2; k++) {
        const int nx = x + (k ? 0 : 1), ny = y + (k ? 1 : 0);
        if (nx >= FRAME_W || ny >= FRAME_H) continue;
        const int b = (int)(MAP[ny * FRAME_W + nx] & 255u);
        if (a == b) continue;
        for (int w = 0; w < 2; w++) {
          const int u = w ? b : a, v = w ? a : b;
          int f = 0;
          for (int j = 0; j < NBN[u]; j++)
            if (NBL[u * 10 + j] == v) f = 1;
          if (!f && NBN[u] < 10) NBL[u * 10 + NBN[u]++] = (uint8_t)v;
        }
      }
    }
  for (int c = 0; c < NID; c++) {
    CX[c] = (int16_t)(CNT[c] ? CSX[c] / CNT[c] : 32);
    CY[c] = (int16_t)(CNT[c] ? CSY[c] / CNT[c] : 80);
    CAND[c] = (CNT[c] >= 60 && CY[c] >= 56) ? 1 : 0;
    const uint32_t h = hash2((int32_t)(seed ^ 0x9abcu), c);
    BASE[c] = (h & 7u) < 2u ? 165 + (int)((h >> 4) % 75u) : 60 + (int)((h >> 4) % 95u);
    FAC[c] = 150 + (int)((h >> 12) % 106u);
    RA[c] = 47 + (int)(hash2((int32_t)(seed ^ 0x1111u), c) % 165u);
    RB[c] = 97 + (int)(hash2((int32_t)(seed ^ 0x2222u), c) % 234u);
    PA[c] = hash2((int32_t)(seed ^ 0x3333u), c);
    PB[c] = hash2((int32_t)(seed ^ 0x4444u), c);
    FQ[c] = 2400 + (int)(hash2((int32_t)(seed ^ 0x5555u), c) % 7000u);
    FPH[c] = hash2((int32_t)(seed ^ 0x6666u), c);
    CZC[c] = 120 + (int)(hash2((int32_t)(seed ^ 0x7777u), c) % 136u);
    FALLC[c] = 3 + (int)(hash2((int32_t)(seed ^ 0x8888u), c) % 5u);
  }
  for (int i = 0; i < 256; i++) {
    stopAt(HEAT, 10, i);
    // under 14 of 255 the panel is dark, so the ramp starts at black and the frame skips the write
    if (tr < 14 && tg < 14 && tbl < 14) tr = tg = tbl = 0;
    PRR[i] = (uint8_t)tr;
    PRG[i] = (uint8_t)tg;
    PRB[i] = (uint8_t)tbl;
    stopAt(SPARK, 6, i);
    SPR[i] = (uint8_t)tr;
    SPG[i] = (uint8_t)tg;
    SPB[i] = (uint8_t)tbl;
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int f = y < YB ? 90 : y < 70 ? 90 + ((y - YB) * 150) / 40 : 240 + ((y - 70) * 16) / 57;
    FF[y] = f > 256 ? 256 : f;
    int hf = 255;
    for (int k = 0; k < YB - 1 - y; k++) hf = (hf * 228) >> 8;
    HFALL[y] = (uint8_t)(y < YB && hf >= 24 ? hf : 0);
    HZR[y] = (uint8_t)(y >= YB && y < 50 ? (36 * (50 - y)) / 20 : 0);
  }
  int g = 255;
  for (int i = 0; i < GN; i++) {
    if (i < 128) {
      GPROF[i] = (uint8_t)((i * 255) >> 7);
    } else {
      GPROF[i] = (uint8_t)g;
      g = (g * 4075) >> 12;
      if (g < 1) g = 0;
    }
  }
}

void step();

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!MAP) MAP = (uint32_t*)PFMem::alloc(FRAME_W * FRAME_H * 4);
  if (!MAP) return;
  mc = 0u;
  acc = 0;
  fr = 0;
  dq = 128;
  crz = 128;
  crustI = 128;
  coreI = 15;
  gt = 120;
  et = 900;
  pt = 60;
  for (int s = 0; s < 2; s++) GA[s] = 0;
  for (int s = 0; s < NSP; s++) SPL[s] = 0;
  const uint32_t seed = esp_random();
  rs = seed | 1u;
  build(seed);
  for (int c = 0; c < NID; c++) {
    TC[c] = BASE[c] * 256;
    AC[c] = ((255 - BASE[c]) >> 1) * 256;
    WID[c] = 0;
    HF[c] = 256;
  }
  built = true;
  for (int i = 0; i < 400; i++) step();
}

int gustAt(int cx, int cy) {
  int g = 0;
  for (int s = 0; s < 2; s++) {
    if (!GA[s]) continue;
    const int sc = (DIRX[GD[s]] * (cx - 32) + DIRY[GD[s]] * (cy - 80)) >> 4;
    const int dl = GP0[s] - sc;
    if (dl >= 0 && dl < GN) g += (GPROF[dl] * GAMP[s]) >> 8;
  }
  return g > 255 ? 255 : g;
}

void spawn(int c, int n, int hot) {
  for (int k = 0; k < n; k++) {
    int s = 0;
    while (s < NSP && SPL[s] > 0) s++;
    if (s >= NSP) return;
    const uint32_t r = rnd();
    SPX[s] = CX[c] * 256 + ((int)(r & 15u) - 8) * 256;
    SPY[s] = CY[c] * 256 + (int)((r >> 4) & 7u) * 256;
    SVX[s] = (int)((r >> 8) & 127u) - 64;
    SVY[s] = -(130 + (int)((r >> 15) & 127u) + (hot ? 90 : 0));
    SPL0[s] = 70 + (int)((r >> 22) % 90u);
    SPL[s] = SPL0[s];
    SPB0[s] = 200 + (int)((r >> 26) & 55u);
  }
}

// one physics step of 20 ms
void step() {
  if (dq >= 4) {
    gt--;
    if (gt <= 0) {
      const uint32_t r = rnd();
      const int s = GA[0] ? (GA[1] ? -1 : 1) : 0;
      if (s >= 0) {
        GA[s] = 1;
        GD[s] = (int)(r & 7u);
        GV[s] = 7 + (int)((r >> 3) % 7u);
        GAMP[s] = 70 + ((dq * 110) >> 8);
        GP0[s] = -150 * 16;
      }
      const int iv = 80000 / (dq + 1);
      gt = ((iv * (160 + (int)((r >> 8) & 127u))) >> 8) + 40;
    }
  }
  for (int s = 0; s < 2; s++)
    if (GA[s]) {
      GP0[s] += GV[s];
      if (GP0[s] > 150 * 16) GA[s] = 0;
    }
  et--;
  if (et <= 0) {
    const uint32_t r = rnd();
    int c = (int)((r >> 4) % (uint32_t)NID), tries = 0;
    while (!CAND[c] && tries < NID) {
      c = c + 1 >= NID ? 0 : c + 1;
      tries++;
    }
    TC[c] = 255 * 256;
    AC[c] = 0;
    WID[c] = 255;
    for (int k = 0; k < NID; k++) {
      if (!CNT[k] || k == c) continue;
      const int dx = abs(CX[k] - CX[c]), dy = abs(CY[k] - CY[c]) * 2;
      const int d = dx > dy ? dx + (dy >> 1) : dy + (dx >> 1);
      const int boost = 150 - d * 6;
      if (boost > 0 && boost * 256 > TC[k]) TC[k] = boost * 256;
    }
    spawn(c, 10, 1);
    et = 1000 + (int)(r % 1200u);
  }
  pt--;
  if (pt <= 0) {
    const uint32_t r = rnd();
    int c = (int)((r >> 4) % (uint32_t)NID), tries = 0;
    while ((!CNT[c] || TC[c] < 150 * 256) && tries < 24) {
      c = c + 1 >= NID ? 0 : c + 1;
      tries++;
    }
    if (tries < 24) spawn(c, 2 + (int)((r >> 12) & 1u), 0);
    pt = 10 + (int)((r >> 14) % 70u) + ((256 - dq) >> 1);
  }
  const uint32_t mcv = mc;
  for (int c = 0; c < NID; c++) {
    if (!CNT[c]) continue;
    const int w = (SIN[(uint32_t)(mcv * (uint32_t)RA[c] + PA[c]) >> 22] + SIN[(uint32_t)(mcv * (uint32_t)RB[c] + PB[c]) >> 22]) >> 1;
    int tb = BASE[c] + ((w * 60) >> 14);
    tb = (tb * HF[c]) >> 8;
    if (tb > 255) tb = 255;
    // a steady draught feeds the bed, no draught lets it sink
    const int dd = dq - 128;
    tb += dd >= 0 ? ((255 - tb) * dd) >> 9 : -((tb * -dd) >> 9);
    const int g = gustAt(CX[c], CY[c]);
    // the draught: a long swell crossing the bed, brighter where it crests
    const int dw = SIN[((uint32_t)(mcv * 1200u) + (uint32_t)(CX[c] * 3 + CY[c] * 2) * 11534336u) >> 22];
    const int pk = dw > 0 ? (dw * dw) >> 14 : 0;
    int tt = tb + (((255 - tb) * (g >> 1)) >> 8);
    tt += ((255 - tt) * ((pk * dq) >> 14)) >> 9;
    const int T = TC[c];
    const int dT = tt * 256 - T;
    TC[c] = dT > 0 ? T + ((dT * 28) >> 8) : T + ((dT * FALLC[c]) >> 8);
    const int tn = TC[c] >> 8;
    const int at = (255 - tn) >> 1;
    const int A = AC[c];
    const int dA = at * 256 - A;
    AC[c] = dA > 0 ? A + (dA >> 9) : A + ((dA * 6) >> 8);
    if (g > 40) AC[c] -= g * 4;
    if (AC[c] < 0) AC[c] = 0;
    int wd = WID[c];
    if (wd > 0) wd -= wd > 128 ? 1 : 2;
    WID[c] = (uint8_t)(wd < 0 ? 0 : wd);
    if (g > 150 && (rnd() & 15u) == 0u && tn > 120) spawn(c, 1, 0);
  }
  for (int s = 0; s < NSP; s++) {
    if (SPL[s] <= 0) continue;
    SPL[s]--;
    SPX[s] += SVX[s];
    SPY[s] += SVY[s];
    SVY[s] += 1;
    SVX[s] += (int)(rnd() & 3u) - 1;
    if (SVY[s] > 40) SVY[s] = 40;
    if (SPY[s] < -2560 || SPY[s] > 129 * 256 || SPX[s] < -256 || SPX[s] > 65 * 256) SPL[s] = 0;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &crazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &draftK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &crustK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &coreK, -1.0f, 1.0f, 2.0f / 48.0f);
  crz = PFMath::ifloor((crazeK + 1.0f) * 128.0f);
  dq = PFMath::ifloor(draftK * 64.0f);
  crustI = PFMath::ifloor((crustK + 1.0f) * 128.0f);
  coreI = PFMath::ifloor(coreK * 256.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  mc += us;
  fr++;
  const int hx = 32 + ((SIN[(uint32_t)(mc * 61u) >> 22] * 10) >> 14);
  const int hy = 92 + ((SIN[(uint32_t)(mc * 39u + 0x40000000u) >> 22] * 14) >> 14);
  for (int c = 0; c < NID; c++) {
    if (!CNT[c]) continue;
    const int dx = CX[c] - hx, dy = ((CY[c] - hy) * 3) >> 2;
    int m = 256 - ((dx * dx + dy * dy) * 256) / 2025;
    m = m < 0 ? 0 : m;
    const int hf = 256 + ((coreI * (m * 3 - 384)) >> 9);
    HF[c] = hf < 24 ? 24 : hf;
  }
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

// the colour of one LED of the bed, into r, g and b, and its heat
inline __attribute__((always_inline)) int bedPixel(int x, int y, int& pr, int& pg, int& pb) {
  const uint32_t m = MAP[y * FRAME_W + x];
  const int c = (int)(m & 255u), tx = (int)(m >> 24);
  int s = (int)((m >> 8) & 255u) + ((((int)((m >> 16) & 255u)) * CZE[c]) >> 8) + CWB[c];
  if (s > 255) s = 255;
  int gl = 0;
  if (GA[0]) {
    const int dl = GP0[0] - ((GCX[0][x] + GRY[0][y]) >> 4);
    if (dl >= 0 && dl < GN) gl += (GPROF[dl] * GAMP[0]) >> 8;
  }
  if (GA[1]) {
    const int dl = GP0[1] - ((GCX[1][x] + GRY[1][y]) >> 4);
    if (dl >= 0 && dl < GN) gl += (GPROF[dl] * GAMP[1]) >> 8;
  }
  int h = (s * (TG[c] + gl)) >> 8;
  const int hs = ((SPT[tx] * FT[c]) >> 8) - 135;
  if (hs > 0) h += hs;
  const int f = FF[y];
  h = ((h * f) >> 8) + HZR[y];
  if (h > 255) h = 255;
  int r = PRR[h], g = PRG[h], b = PRB[h];
  const int t = (int)AB[c] - tx;
  if (t > 0 && h < 255) {
    const int al = (((t >= 64 ? 255 : t * 4) * (255 - h)) >> 8);
    if (al > 0) {
      int lum = ((LUMC[c] + (h >> 1)) * f) >> 8;
      lum += (128 - tx) >> 1;
      lum = lum < 0 ? 0 : lum > 255 ? 255 : lum;
      r += ((lum - r) * al) >> 8;
      g += ((((lum * 244) >> 8) - g) * al) >> 8;
      b += ((((lum * 226) >> 8) - b) * al) >> 8;
    }
  }
  pr = r;
  pg = g;
  pb = b;
  return h;
}

inline __attribute__((always_inline)) void smokePixel(int x, int y, int ox1, int oy1, int ox2, int oy2, int& pr, int& pg, int& pb) {
  const int base = (CH[x] * HFALL[y]) >> 7;
  const int n = (NZ[(((x * 4 + ox1) & 31) | (((y * 2 + oy1) & 31) << 5))] + NZ[(((x * 7 + ox2) & 31) | (((y * 3 + oy2) & 31) << 5))]) >> 1;
  int h = (base * (70 + ((n * 186) >> 8))) >> 8;
  if (h > 255) h = 255;
  pr = PRR[h];
  pg = PRG[h];
  pb = PRB[h];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !MAP) {
    PFCanvas::present();
    return;
  }
  const uint32_t mcv = mc;
  for (int c = 0; c < NID; c++) {
    int t = TC[c] >> 8;
    const int fl = (SIN[(uint32_t)(mcv * (uint32_t)FQ[c] + FPH[c]) >> 22] * 22) >> 14;
    t += (t * fl) >> 8;
    TF[c] = t < 0 ? 0 : t > 255 ? 255 : t;
    int af = ((((AC[c] >> 8) * crustI) >> 7) * (384 - dq)) >> 8;
    af = af > 255 ? 255 : af;
    AB[c] = (uint16_t)(af <= 0 ? 0 : af < 32 ? (af * 23) >> 3 : af + 60);
    CWB[c] = (uint8_t)((WID[c] * 100) >> 8);
    CZE[c] = (uint8_t)((crz * CZC[c]) >> 8);
    TG[c] = (uint16_t)(TF[c] + 12);
    FT[c] = (uint8_t)((FAC[c] * TF[c]) >> 8);
    NBA[c] = (int16_t)(TF[c] * 2);
  }
  for (int c = 0; c < NID; c++)
    for (int j = 0; j < NBN[c]; j++) NBA[c] = (int16_t)(NBA[c] + TF[NBL[c * 10 + j]]);
  for (int c = 0; c < NID; c++) LUMC[c] = (uint8_t)(24 + (((NBA[c] / (2 + NBN[c])) * 3) >> 3) + ((crustI * crustI) >> 10));
  for (int s = 0; s < 2; s++) {
    if (!GA[s]) continue;
    for (int x = 0; x < FRAME_W; x++) GCX[s][x] = DIRX[GD[s]] * (x - 32);
    for (int y = YB; y < FRAME_H; y++) GRY[s][y] = DIRY[GD[s]] * (y - 80);
  }
  for (int x = 0; x < FRAME_W; x++) CACC[x] = 0;
  for (int y = YB; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      int pr, pg, pb;
      const int h = bedPixel(x, y, pr, pg, pb);
      if (y < YB + 8) CACC[x] += h > HZR[y] ? h - HZR[y] : 0;
      if (pr | pg | pb) PFCanvas::setPixel(x, y, pr, pg, pb);
    }
  for (int x = 0; x < FRAME_W; x++) CT[x] = (CACC[x > 0 ? x - 1 : 0] + 2 * CACC[x] + CACC[x < FRAME_W - 1 ? x + 1 : FRAME_W - 1]) >> 2;
  for (int x = 0; x < FRAME_W; x++) CH[x] = (CT[x > 0 ? x - 1 : 0] + 2 * CT[x] + CT[x < FRAME_W - 1 ? x + 1 : FRAME_W - 1]) >> 4;
  const int t8 = (int)(mcv >> 12);
  const int oy1 = (t8 * 3) >> 5, ox1 = (t8 >> 7) & 31, oy2 = (t8 * 5) >> 6, ox2 = 31 - ((t8 >> 7) & 31);
  for (int y = 0; y < YB; y++) {
    if (!HFALL[y]) continue;
    for (int x = 0; x < FRAME_W; x++) {
      int pr, pg, pb;
      smokePixel(x, y, ox1, oy1, ox2, oy2, pr, pg, pb);
      if (pr | pg | pb) PFCanvas::setPixel(x, y, pr, pg, pb);
    }
  }
  for (int s = 0; s < NSP; s++) {
    if (SPL[s] <= 0) continue;
    const int life = (SPL[s] * 255) / SPL0[s];
    const int bri = (SPB0[s] * life) >> 8;
    const int idx = life > 255 ? 255 : life;
    for (int tdot = 0; tdot < 3; tdot++) {
      const int qx = SPX[s] - SVX[s] * tdot * 4, qy = SPY[s] - SVY[s] * tdot * 4;
      const int px = qx >> 8, py = qy >> 8;
      const int fx = qx & 255, fy = qy & 255;
      const int tb2 = tdot == 0 ? bri : tdot == 1 ? bri >> 1 : bri >> 2;
      for (int k = 0; k < 4; k++) {
        const int ox = px + (k & 1), oy = py + (k >> 1);
        if (ox < 0 || ox >= FRAME_W || oy < 0 || oy >= FRAME_H) continue;
        const int wgt = (((k & 1) ? fx : 256 - fx) * ((k >> 1) ? fy : 256 - fy)) >> 8;
        const int a = (tb2 * wgt) >> 8;
        if (a <= 0) continue;
        int pr, pg, pb;
        if (oy >= YB) bedPixel(ox, oy, pr, pg, pb);
        else smokePixel(ox, oy, ox1, oy1, ox2, oy2, pr, pg, pb);
        const int r = pr + ((SPR[idx] * a) >> 8), g = pg + ((SPG[idx] * a) >> 8), b = pb + ((SPB[idx] * a) >> 8);
        PFCanvas::setPixel(ox, oy, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace EmberBed
