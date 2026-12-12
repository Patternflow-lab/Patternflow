// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Planetshine
// Author:  patternflow-lab
// Lineage: the ashen glow of the young Moon that Leonardo da Vinci put down in the Codex Leicester (about 1510) to sunlight thrown back by the Earth's seas, turned round so that each of two worlds lights the other's night; the mutual events of Pluto and Charon that astronomers watched from 1985 to 1990 while the pair's orbit was edge on to us, when each passed across and behind the other and through its shadow; the thin green airglow along the Earth's night limb in photographs taken from orbit (all from memory, not checked); the worlds, their colours and their weather are made up; the partner's light is its albedo times the Lambert sphere's phase function times its radius over the distance squared, the shadows are the two cylinders cut by each surface, the ocean world's shadow is copper where its air bends sunlight in; original, pattern round 427
// Twin:    incoming/pattern-study/patterns/planetshine.js (the JavaScript is the source of truth)
//
// The device's copy of Planetshine, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// arc tangent, the sphere's depth by r squared, the latitude by its sine, the
// Lambert sphere's phase function, the panel's tone, the desert world's light,
// the limb, the sunset line and the two glints, then three textures round the
// worlds from value noise: two cloud fields and the desert's albedo and dust.
// A frame moves the orbit, the year, the probe and the clouds by a few
// multiplies and one square root, and works out the two shadows and how much
// light each world throws on the other. Then it shades only the box round
// each world, and in a frame only one LED in three of it, a pattern that
// steps along by one each frame while the other two keep their colour. A LED
// on the ocean world takes its depth and latitude from two tables, one arc
// tangent by a table and a multiply, and two bilinear cloud reads, then the
// Sun, its glint, the sunset line, the partner's light and its reflection,
// and the air at the limb. A LED on the desert world takes one bilinear read
// of albedo and a plain read of dust instead of the clouds. Where the two
// overlap the nearer covers the farther. No libm call runs after setup() and nothing is
// allocated. PFMem gives the 72 KB of the textures, the two big tables and
// the colours held between frames.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Planetshine {
const char* NAME = "Planetshine";
const char* const KNOB_LABELS[4] = {"Gap", "Phase", "Tilt", "Weather"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int TW = 128;         // texture columns round each world
constexpr int TH = 64;          // texture rows, pole to pole in equal steps of latitude
constexpr int NZN = 4097;
constexpr int NLAT = 4097;
constexpr int32_t CP = 40000;   // life of each of the two cloud layers, ms
constexpr int YMS = 83000;      // the year, ms
constexpr int MA = 2700;        // the ocean world's share of the mass, Q12
constexpr int MB = 1396;        // the desert world's share
constexpr int RBQ = 192;        // the desert world's radius, Q8 of the ocean world's
constexpr int FIT = 56;         // LEDs from the middle of the pair to either far edge
constexpr int LC16 = 6400;      // the probe's distance, 1/16 LED
constexpr int PEN = 22;         // width of a shadow's edge, 1/16 LED
constexpr int SPIN = 71000;     // the ocean world's day, ms
static const int WP[5] = {137000, 37000, 89000, 61000, 113000};
static const int WQ0[5] = {25546, 16340, 25130, 37230, 16080};

// knobs, opening where the Lab opens them
float gapK = 0.0f;
float phaseK = 2.0f;
float tiltK = 0.0f;
float weatherK = 0.06f;

static int16_t SIN[1024];
static int16_t ATQ[257];
static int32_t RC22[513];
static int16_t PHF[257];
static uint8_t TONE[4097];
static int16_t LS[1025];
static int16_t RIM[129];
static int16_t TWL[52];
static int16_t GLT[147];
static int16_t GLB[124];
static int16_t HALO[33];
static int16_t BPR[256], BPG[256], BPB[256], BPL[256];
static int16_t UW[TH];
static int16_t LP[TH];
static int16_t* NZ = nullptr;    // from PFMem
static int16_t* LATT = nullptr;  // from PFMem
static uint8_t* CLD = nullptr;   // from PFMem, two layers
static uint8_t* BTX = nullptr;   // from PFMem
static uint8_t* DST = nullptr;   // from PFMem
static uint8_t* HOLD = nullptr;  // from PFMem, the last colour of each LED
static bool tables = false;
static bool built = false;

static inline int sin16(int a) {
  const int i = (a >> 6) & 1023;
  const int f = a & 63;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
static inline int cos16(int a) { return sin16(a + 16384); }

static uint32_t rs = 1u;
static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static inline uint32_t hashv(uint32_t x, uint32_t y, uint32_t s) {
  uint32_t h = (x * 0x27d4eb2du) ^ (y * 0x165667b1u) ^ (s * 0x9e3779b1u);
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static int isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x <<= 1;
  int64_t lo = x >> 1;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return (int)lo;
}

// the angle of (u, v), u and v in Q14, in 1/65536 of a turn
static inline int atan16(int v, int u) {
  int ax = (u < 0 ? -u : u) >> 5;
  int ay = (v < 0 ? -v : v) >> 5;
  if (ax > 512) ax = 512;
  if (ay > 512) ay = 512;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) {
    const int q = (ay * RC22[ax]) >> 6;
    const int i = q >> 8;
    a = i >= 256 ? ATQ[256] : ATQ[i] + (((ATQ[i + 1] - ATQ[i]) * (q & 255)) >> 8);
  } else {
    const int q = (ax * RC22[ay]) >> 6;
    const int i = q >> 8;
    a = 16384 - (i >= 256 ? ATQ[256] : ATQ[i] + (((ATQ[i + 1] - ATQ[i]) * (q & 255)) >> 8));
  }
  if (u < 0) a = 32768 - a;
  if (v < 0) a = 65536 - a;
  return a & 65535;
}

static inline int smooth14(int f) { return (((f * f) >> 14) * (49152 - 2 * f)) >> 14; }

// value noise on a cube lattice at a point of the unit sphere (Q14) times a frequency
static int vnoise(int px, int py, int pz, int fq, uint32_t seed) {
  const int X = px * fq + 1048576;
  const int Y = py * fq + 1048576;
  const int Z = pz * fq + 1048576;
  const int xi = X >> 14;
  const int yi = Y >> 14;
  const int zi = Z >> 14;
  const int fx = smooth14(X & 16383);
  const int fy = smooth14(Y & 16383);
  const int fz = smooth14(Z & 16383);
  int c[8];
  for (int k = 0; k < 2; k++)
    for (int j = 0; j < 2; j++)
      for (int i = 0; i < 2; i++)
        c[(k << 2) | (j << 1) | i] = (int)(hashv((uint32_t)(xi + i) + (uint32_t)(zi + k) * 4099u, (uint32_t)(yi + j), seed) & 255u);
  const int x00 = c[0] + (((c[1] - c[0]) * fx) >> 14);
  const int x10 = c[2] + (((c[3] - c[2]) * fx) >> 14);
  const int x01 = c[4] + (((c[5] - c[4]) * fx) >> 14);
  const int x11 = c[6] + (((c[7] - c[6]) * fx) >> 14);
  const int y0 = x00 + (((x10 - x00) * fy) >> 14);
  const int y1 = x01 + (((x11 - x01) * fy) >> 14);
  return y0 + (((y1 - y0) * fz) >> 14);
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int q = 0; q <= 256; q++) {
    int lo = 0;
    int hi = 8192;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sin16(m) * 256 <= q * cos16(m)) lo = m;
      else hi = m;
    }
    ATQ[q] = (int16_t)lo;
  }
  RC22[0] = 0;
  for (int i = 1; i < 513; i++) RC22[i] = 4194304 / i;
  for (int i = 0; i < NZN; i++) NZ[i] = (int16_t)isqrt((int64_t)(4096 - i) * 65536);
  for (int i = 0; i < NLAT; i++) {
    const int s = i * 8 - 16384;
    int lo = -16384;
    int hi = 16384;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sin16(m) <= s) lo = m;
      else hi = m;
    }
    const int q = ((lo + 16384) >> 1) - 128;
    LATT[i] = (int16_t)(q < 0 ? 0 : q > (TH - 1) * 256 ? (TH - 1) * 256 : q);
  }
  for (int i = 0; i <= 256; i++) {
    const int c = i * 128 - 16384;
    int lo = 0;
    int hi = 32768;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (cos16(m) >= c) lo = m;
      else hi = m;
    }
    const int ar = (lo * 6434) >> 12;
    const int64_t num = (int64_t)sin16(lo) * 16384 + (int64_t)(51472 - ar) * c;
    int64_t f = num / 51472;
    if (num % 51472 != 0 && num < 0) f -= 1; // the floor, as Math.floor gives
    PHF[i] = (int16_t)(f < 0 ? 0 : (int)(f >> 2));
  }
  for (int i = 0; i <= 4096; i++) TONE[i] = (uint8_t)((190 * isqrt((int64_t)i * 4096)) >> 12);
  for (int i = 0; i <= 1024; i++) {
    const int x = i * 16;
    const int s = isqrt((int64_t)x * 16384);
    LS[i] = (int16_t)isqrt((int64_t)x * s);
  }
  for (int i = 0; i < 129; i++) {
    const int q = 128 - i;
    RIM[i] = (int16_t)((q * q * q * q) >> 20);
  }
  for (int i = 0; i < 52; i++) {
    const int m = i * 64 - 1600;
    const int d = m < -300 ? -300 - m : m + 300;
    const int w = 256 - (d * 256) / 1300;
    TWL[i] = (int16_t)(w < 0 ? 0 : w);
  }
  for (int i = 0; i < 147; i++) {
    const int q = (i * 256) / 146;
    const int q2 = (q * q) >> 8;
    GLT[i] = (int16_t)((q2 * q2) >> 4);
  }
  for (int i = 0; i < 124; i++) {
    const int q = (i * 256) / 123;
    GLB[i] = (int16_t)((q * q) >> 4);
  }
  for (int i = 0; i < 33; i++) {
    const int q = 32 - i;
    HALO[i] = (int16_t)((q * q) >> 2);
  }
  {
    static const int BK[24] = {0, 300, 190, 120, 70, 700, 430, 230, 150, 2000, 1280, 600, 205, 2700, 2050, 1250, 235, 3200, 2950, 2450, 255, 3500, 3450, 3400};
    for (int i = 0; i < 256; i++) {
      int k = 0;
      while (k + 4 < 24 - 4 && i > BK[k + 4]) k += 4;
      const int i0 = BK[k];
      const int i1 = BK[k + 4];
      const int f = i1 > i0 ? ((i - i0) * 256) / (i1 - i0) : 0;
      BPR[i] = (int16_t)(BK[k + 1] + (((BK[k + 5] - BK[k + 1]) * f) >> 8));
      BPG[i] = (int16_t)(BK[k + 2] + (((BK[k + 6] - BK[k + 2]) * f) >> 8));
      BPB[i] = (int16_t)(BK[k + 3] + (((BK[k + 7] - BK[k + 3]) * f) >> 8));
      BPL[i] = (int16_t)((BPR[i] * 77 + BPG[i] * 150 + BPB[i] * 29) >> 8);
    }
  }
  for (int r = 0; r < TH; r++) {
    const int la = ((r * 2 + 1) * 32768) / (TH * 2) - 16384;
    UW[r] = (int16_t)(6 - ((cos16(la * 6) * 34) >> 14));
  }
  {
    static const int LPK[16] = {0, 34, 8, 28, 18, -60, 30, -44, 42, 26, 54, 40, 68, 8, 90, 0};
    for (int r = 0; r < TH; r++) {
      const int la = ((r * 2 + 1) * 32768) / (TH * 2) - 16384;
      const int dg = ((la < 0 ? -la : la) * 360) >> 16;
      int k = 0;
      while (k + 2 < 16 - 2 && dg > LPK[k + 2]) k += 2;
      const int d0 = LPK[k];
      const int d1 = LPK[k + 2];
      LP[r] = (int16_t)(LPK[k + 1] + ((LPK[k + 3] - LPK[k + 1]) * (dg - d0)) / (d1 - d0));
    }
  }
}

// two cloud fields for the ocean world, the albedo and the dust of the desert world, 128 by 64 each
static void buildTex(uint32_t seed) {
  constexpr int NCR = 20;
  int crx[NCR], cry[NCR], crz[NCR], crr[NCR];
  for (int k = 0; k < NCR; k++) {
    const uint32_t h = hashv((uint32_t)k, 31u, seed);
    const int z = (int)(h & 32767u) - 16384;
    const int lo = (int)((h >> 15) & 65535u);
    const int cz = isqrt((int64_t)268435456 - (int64_t)z * z);
    crx[k] = (cz * cos16(lo)) >> 14;
    cry[k] = (cz * sin16(lo)) >> 14;
    crz[k] = z;
    const int rad = 800 + (int)(hashv((uint32_t)k, 32u, seed) % 1500u);
    crr[k] = 16384 - cos16(rad);
  }
  const int bsx = cos16(1000);
  const int bsz = sin16(1000);
  const int bsr = 16384 - cos16(4200);
  for (int r = 0; r < TH; r++) {
    const int la = ((r * 2 + 1) * 32768) / (TH * 2) - 16384;
    const int sl = sin16(la);
    const int cl = cos16(la);
    const int dg = ((la < 0 ? -la : la) * 360) >> 16;
    for (int c = 0; c < TW; c++) {
      const int lo = ((c * 2 + 1) * 65536) / (TW * 2);
      const int px = (cl * cos16(lo)) >> 14;
      const int py = (cl * sin16(lo)) >> 14;
      const int pz = sl;
      for (int l = 0; l < 2; l++) {
        const uint32_t s = seed + 40u + (uint32_t)l * 16u;
        int n = vnoise(px, py, pz * 2, 3, s) * 118 + vnoise(px, py, pz * 2, 6, s + 1u) * 72 + vnoise(px, py, pz * 2, 12, s + 2u) * 42 + vnoise(px, py, pz * 2, 24, s + 3u) * 22;
        n >>= 8;
        n = 128 + (((n - 128) * 330) >> 8) + (LP[r] >> 1);
        CLD[(l * TH + r) * TW + c] = (uint8_t)(n < 0 ? 0 : n > 255 ? 255 : n);
      }
      const int m = (vnoise(px, py, pz, 2, seed + 7u) * 150 + vnoise(px, py, pz, 4, seed + 8u) * 80 + vnoise(px, py, pz, 9, seed + 9u) * 26) >> 8;
      int v;
      if (m < 100) v = 46;
      else if (m > 124) v = 168;
      else v = 46 + ((m - 100) * 122) / 24;
      v += ((vnoise(px, py, pz, 19, seed + 10u) - 128) * 40) >> 8;
      for (int k = 0; k < NCR; k++) {
        const int cd = (px * crx[k] + py * cry[k] + pz * crz[k]) >> 14;
        const int u = 16384 - cd;
        if (u > crr[k] * 4) continue;
        const int q = (u * 256) / crr[k];
        if (q < 200) v -= 22;
        else if (q < 330) v += 44;
        else v += ((1024 - q) * 14) >> 8;
      }
      {
        const int cd = (px * bsx + pz * bsz) >> 14;
        const int u = 16384 - cd;
        if (u < bsr * 2) {
          const int q = (u * 256) / bsr;
          if (q < 170) v = (v * 80 + 206 * 176) >> 8;
          else if (q < 250) v += 34;
          else if (q < 300) v -= 18;
          else if (q < 380) v += 16;
        }
      }
      if (dg > 64) {
        const int e = (dg - 64) * 30 + ((vnoise(px, py, pz, 11, seed + 12u) - 128) >> 1);
        if (e > 0) v += e > 240 ? 240 : e;
      }
      BTX[r * TW + c] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
      DST[r * TW + c] = (uint8_t)((vnoise(px, py, pz, 2, seed + 13u) * 170 + vnoise(px, py, pz, 5, seed + 14u) * 86) >> 8);
    }
  }
}

// the state
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static uint32_t seedv = 0u;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int32_t phq = 0, yaq = 0, spq = 0;
static int32_t wq[5];
static int al = 0, ro = 0, cx = 0, cy = 0;
static int32_t lyB[2], lyO[2], lyN[2];
static int phi = 0, spin = 0, w0 = 128;
static int S[3], U1[3], U2[3], NN[3], DD[3], HV[3], HB[3], AX[3], B1[3], B2[3];
static int A3[3], B3[3];
static int axs = 0, ays = 0, ars = 1, ainv = 0, ai2 = 0, ar16 = 1;
static int bxs = 0, bys = 0, brs = 1, binv = 0, bi2 = 0, br16 = 1;
static int epsA = 0, epsB = 0, gAq = 0;
static int shA = 0, shB = 0;
static int thr = 150, dust = 0;
static int32_t O0[TH], O1[TH];
static int par = 0;
static bool full = true;

void setup() {
  if (!NZ) NZ = (int16_t*)PFMem::alloc((size_t)(NZN + NLAT) * sizeof(int16_t));
  if (!CLD) CLD = (uint8_t*)PFMem::alloc((size_t)TW * TH * 4);
  if (!HOLD) HOLD = (uint8_t*)PFMem::alloc((size_t)W * H * 3);
  if (!NZ || !CLD || !HOLD) return;
  LATT = NZ + NZN;
  BTX = CLD + TW * TH * 2;
  DST = CLD + TW * TH * 3;
  if (!tables) {
    buildTables();
    tables = true;
  }
  first = true;
  tr = 0u;
  tms = 0u;
  k1s = k2s = k3s = k4s = 0;
  phq = yaq = spq = 0;
  for (int i = 0; i < 5; i++) wq[i] = 0;
  al = ro = cx = cy = 0;
  lyB[0] = lyB[1] = lyO[0] = lyO[1] = lyN[0] = lyN[1] = 0;
  phi = spin = 0;
  w0 = 128;
  thr = 150;
  dust = 0;
  for (int r = 0; r < TH; r++) O0[r] = O1[r] = 0;
  par = 0;
  full = true;
  for (int i = 0; i < W * H * 3; i++) HOLD[i] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = rnd() & 0xffffu;
  buildTex(seedv);
  built = true;
}

static inline void cloudLayer(int l) { lyO[l] = (int32_t)(hashv((uint32_t)lyN[l], (uint32_t)(50 + l), seedv) & 2047u); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gapK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &phaseK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &weatherK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !NZ || !CLD || !HOLD) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(gapK * 4096.0f);
  const int t2 = PFMath::ifloor(phaseK * 1024.0f);
  const int t3 = PFMath::ifloor(tiltK * 4096.0f);
  const int t4 = PFMath::ifloor(weatherK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    phq = 23665 << 10;
    yaq = 16384 << 10;
    for (int i = 0; i < 5; i++) wq[i] = WQ0[i] << 10;
    lyB[0] = (int32_t)(t - 14000u);
    lyB[1] = (int32_t)(t - 34000u);
    lyN[0] = 0;
    lyN[1] = 1;
    cloudLayer(0);
    cloudLayer(1);
  } else {
    par = par == 2 ? 0 : par + 1;
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  for (int i = 0; i < 5; i++) wq[i] = (wq[i] + ms * (67108864 / WP[i])) & 67108863;
  ro = (sin16(wq[0] >> 10) * 4000 + sin16(wq[1] >> 10) * 1640) >> 14;
  al = 2500 + ((sin16(wq[4] >> 10) * 1800) >> 14);
  for (int l = 0; l < 2; l++) {
    if ((int32_t)(t - (uint32_t)lyB[l]) >= CP) {
      lyB[l] = (int32_t)((uint32_t)lyB[l] + (uint32_t)CP);
      lyN[l] += 2;
      cloudLayer(l);
    }
  }

  // the gap, in Q8 of the ocean world's radius, and Kepler's period for it
  const int dq = 691 + (k1s < 0 ? (k1s * 128) >> 12 : (k1s * 435) >> 12);
  const int pms = (((50000 * dq) / 691) * isqrt((int64_t)dq * 4096)) / 1682;
  phq = (phq + ms * (67108864 / pms)) & 67108863;
  yaq = (yaq + ms * (67108864 / YMS)) & 67108863;
  phi = phq >> 10;
  const int ya = yaq >> 10;

  // the probe's frame
  const int sr = sin16(ro);
  const int cr = cos16(ro);
  const int sa = sin16(al);
  const int ca = cos16(al);
  U1[0] = sr;
  U1[1] = cr;
  U1[2] = 0;
  U2[0] = (sa * cr) >> 14;
  U2[1] = (-sa * sr) >> 14;
  U2[2] = ca;
  NN[0] = (ca * cr) >> 14;
  NN[1] = (-ca * sr) >> 14;
  NN[2] = -sa;
  const int sp = sin16(phi);
  const int cp = cos16(phi);
  for (int i = 0; i < 3; i++) DD[i] = (cp * U1[i] + sp * U2[i]) >> 14;
  {
    const int hx = DD[0];
    const int hy = DD[1];
    const int hz = DD[2] + 16384;
    const int len = isqrt((int64_t)hx * hx + (int64_t)hy * hy + (int64_t)hz * hz);
    HB[0] = len > 0 ? (hx * 16384) / len : 0;
    HB[1] = len > 0 ? (hy * 16384) / len : 0;
    HB[2] = len > 0 ? (hz * 16384) / len : 16384;
  }
  spq = (spq + ms * (67108864 / SPIN)) & 67108863;
  spin = spq >> 10;
  {
    for (int i = 0; i < 3; i++) AX[i] = (U1[i] * 14360 + U2[i] * 5580 + NN[i] * 5580) >> 14;
    const int qx = (AX[1] * NN[2] - AX[2] * NN[1]) >> 14;
    const int qy = (AX[2] * NN[0] - AX[0] * NN[2]) >> 14;
    const int qz = (AX[0] * NN[1] - AX[1] * NN[0]) >> 14;
    const int len = isqrt((int64_t)qx * qx + (int64_t)qy * qy + (int64_t)qz * qz);
    B1[0] = (qx * 16384) / len;
    B1[1] = (qy * 16384) / len;
    B1[2] = (qz * 16384) / len;
    B2[0] = (AX[1] * B1[2] - AX[2] * B1[1]) >> 14;
    B2[1] = (AX[2] * B1[0] - AX[0] * B1[2]) >> 14;
    B2[2] = (AX[0] * B1[1] - AX[1] * B1[0]) >> 14;
  }

  // the Sun
  const int eps = 9102 + (k3s < 0 ? (k3s * 9102) >> 12 : (k3s * 7282) >> 12);
  const int th = (eps * sin16(ya)) >> 14;
  const int ph = 5461 + ((k2s * 5461) >> 10);
  const int sP = sin16(ph);
  const int cP = cos16(ph);
  const int sa2 = (sP * cos16(th)) >> 14;
  const int sb2 = (sP * sin16(th)) >> 14;
  S[0] = (sa2 * U1[0] + sb2 * cr) >> 14;
  S[1] = (sa2 * U1[1] - sb2 * sr) >> 14;
  S[2] = cP;
  {
    const int hx = S[0];
    const int hy = S[1];
    const int hz = S[2] + 16384;
    const int len = isqrt((int64_t)hx * hx + (int64_t)hy * hy + (int64_t)hz * hz);
    if (len > 0) {
      HV[0] = (hx * 16384) / len;
      HV[1] = (hy * 16384) / len;
      HV[2] = (hz * 16384) / len;
    } else {
      HV[0] = 0;
      HV[1] = 0;
      HV[2] = 16384;
    }
  }

  // the two worlds in 3-D about their barycentre
  const int s16 = (FIT * 16 * 512) / (dq + RBQ + 256);
  const int b16 = (s16 * RBQ) >> 8;
  const int offA = (((MB * dq) >> 12) * s16) >> 8;
  const int offB = (((MA * dq) >> 12) * s16) >> 8;
  const int mid = (offB + b16 - offA - s16) >> 1;
  for (int i = 0; i < 3; i++) {
    A3[i] = -(((offA + mid) * DD[i]) >> 14);
    B3[i] = ((offB - mid) * DD[i]) >> 14;
  }
  ar16 = s16;
  br16 = b16;
  {
    const int pa = (LC16 << 8) / (LC16 - A3[2]);
    const int pb = (LC16 << 8) / (LC16 - B3[2]);
    const int ax = (A3[0] * pa) >> 8;
    const int ay = -((A3[1] * pa) >> 8);
    const int bx = (B3[0] * pb) >> 8;
    const int by = -((B3[1] * pb) >> 8);
    ars = (ar16 * pa) >> 8;
    brs = (br16 * pb) >> 8;
    // farther when lined up; a LED short of the top and bottom edges, free to run off the sides
    const int room = (sp * sp) >> 14;
    cx = (sin16(wq[3] >> 10) * (80 + ((room * 96) >> 14))) >> 14;
    const int cyw = (sin16(wq[2] >> 10) * (112 + ((room * 448) >> 14))) >> 14;
    const int yl = 16 - 1024 - (ay - ars < by - brs ? ay - ars : by - brs);
    const int yh = 1024 - 16 - (ay + ars > by + brs ? ay + ars : by + brs);
    cy = cyw < yl ? yl : cyw > yh ? yh : cyw;
    axs = 512 + cx + ax;
    ays = 1024 + cy + ay;
    ainv = 1048576 / ars;
    ai2 = 65536 / (2 * ars);
    bxs = 512 + cx + bx;
    bys = 1024 + cy + by;
    binv = 1048576 / brs;
    bi2 = 65536 / (2 * brs);
  }

  // shadows
  int litA = 256;
  int litB = 256;
  shA = 0;
  shB = 0;
  {
    const int vx = A3[0] - B3[0];
    const int vy = A3[1] - B3[1];
    const int vz = A3[2] - B3[2];
    const int tt = (vx * S[0] + vy * S[1] + vz * S[2]) >> 14;
    if (tt < 0) {
      const int p2 = vx * vx + vy * vy + vz * vz - tt * tt;
      const int pp = isqrt(p2);
      if (pp < br16 + ar16 + PEN) shA = 1;
      int f = ((br16 + ar16 - pp) * 256) / (2 * ar16);
      f = f < 0 ? 0 : f > 256 ? 256 : f;
      litA = 256 - ((f * 250) >> 8);
    }
  }
  {
    const int vx = B3[0] - A3[0];
    const int vy = B3[1] - A3[1];
    const int vz = B3[2] - A3[2];
    const int tt = (vx * S[0] + vy * S[1] + vz * S[2]) >> 14;
    if (tt < 0) {
      const int p2 = vx * vx + vy * vy + vz * vz - tt * tt;
      const int pp = isqrt(p2);
      if (pp < ar16 + br16 + PEN) shB = 1;
      int f = ((ar16 + br16 - pp) * 256) / (2 * br16);
      f = f < 0 ? 0 : f > 256 ? 256 : f;
      litB = 256 - ((f * 236) >> 8);
    }
  }

  // each world's light on the other's night
  int sd = (S[0] * DD[0] + S[1] * DD[1] + S[2] * DD[2]) >> 14;
  sd = sd < -16384 ? -16384 : sd > 16384 ? 16384 : sd;
  const int gB = (RBQ << 12) / dq;
  const int gA = (256 << 12) / dq;
  const int g2B = (gB * gB) >> 12;
  const int g2A = (gA * gA) >> 12;
  const int KB = 9000;
  const int KA = 26000 + (k4s < 0 ? (k4s * 20000) >> 12 : (k4s * 22000) >> 12);
  epsA = (((((KB * PHF[(16384 - sd) >> 7]) >> 12) * g2B) >> 12) * litB) >> 8;
  gAq = (((2600 * PHF[(16384 - sd) >> 7]) >> 12) * litB) >> 8;
  {
    const int e = (((((KA * PHF[(16384 + sd) >> 7]) >> 12) * g2A) >> 12) * litA) >> 8;
    epsB = (e + isqrt((int64_t)e * 3000)) >> 1;
  }

  // the clouds and the dust
  thr = 80 - (k4s < 0 ? (k4s * 85) >> 12 : (k4s * 96) >> 12);
  {
    const int dA = ((k4s - 1000) * 256) / 3100;
    dust = dA < 0 ? 0 : dA > 256 ? 256 : dA;
  }
  {
    const int32_t a0 = (int32_t)(t - (uint32_t)lyB[0]);
    const int s = sin16((a0 * 32768) / CP);
    w0 = (s * s) >> 20;
    const int32_t a1 = (int32_t)(t - (uint32_t)lyB[1]);
    for (int r = 0; r < TH; r++) {
      O0[r] = (lyO[0] + ((UW[r] * a0) >> 12)) & 2047;
      O1[r] = (lyO[1] + ((UW[r] * a1) >> 12)) & 2047;
    }
  }
}

static int oR = 0, oG = 0, oB = 0, oC = 0;

static inline int cloudAt(int base, const int32_t* O, int u, int v) {
  const int r0 = v >> 8;
  const int r1 = r0 + 1 < TH ? r0 + 1 : r0;
  const int fv = (v & 255) >> 4;
  const int ua = (u + O[r0]) & 2047;
  const int ub = (u + O[r1]) & 2047;
  const int ca = ua >> 4;
  const int cb = ub >> 4;
  const int fa = ua & 15;
  const int fb = ub & 15;
  const int ra = base + r0 * TW;
  const int rb = base + r1 * TW;
  const int a0 = CLD[ra + ca];
  const int a1 = CLD[ra + ((ca + 1) & 127)];
  const int b0 = CLD[rb + cb];
  const int b1 = CLD[rb + ((cb + 1) & 127)];
  const int ia = a0 * 16 + (a1 - a0) * fa;
  const int ib = b0 * 16 + (b1 - b0) * fb;
  return (ia * 16 + (ib - ia) * fv) >> 8;
}

// how much of the night there is at a sun height mu, Q14 (the green airglow's weight)
static inline int nightOf(int mu) {
  if (mu >= 2000) return 0;
  if (mu <= -2000) return 16384;
  return (2000 - mu) * 4096 / 1000;
}

static void shadeA(int x, int y) {
  const int dx = x * 16 + 8 - axs;
  const int dy = ays - (y * 16 + 8);
  const int R = ars;
  const int r2 = dx * dx + dy * dy;
  const int Rh = R + 32;
  if (r2 >= Rh * Rh) {
    oC = oR = oG = oB = 0;
    return;
  }
  const int nx = (dx * ainv) >> 6;
  const int ny = (dy * ainv) >> 6;
  if (r2 >= R * R) {
    const int out = ((r2 - R * R) * ai2) >> 16;
    const int o = out > 32 ? 32 : out;
    int lit = ((nx * S[0] + ny * S[1]) >> 14) + 5000;
    lit = lit < 0 ? 0 : lit > 16384 ? 16384 : lit;
    const int fw = 256 + (S[2] < 0 ? (-S[2] * 3) >> 6 : 0);
    const int h = (((HALO[o] * lit) >> 14) * fw) >> 8;
    const int a = (HALO[o] * nightOf((nx * S[0] + ny * S[1]) >> 14)) >> 14;
    oC = 0;
    oR = ((h * 22) >> 8) + ((a * 11) >> 8);
    oG = ((h * 52) >> 8) + ((a * 46) >> 8);
    oB = ((h * 120) >> 8) + ((a * 26) >> 8);
    return;
  }
  int rr = (nx * nx + ny * ny) >> 16;
  if (rr > 4096) rr = 4096;
  const int nz = NZ[rr];
  const int mu0 = (nx * S[0] + ny * S[1] + nz * S[2]) >> 14;
  const int mp = ((nx * DD[0] + ny * DD[1] + nz * DD[2]) >> 14) + 2400;
  int r = 0;
  int g = 0;
  int b = 0;
  int sh = 256;
  if (mu0 > -1600 || (mp > 0 && epsA > 0)) {
  int sl = (nx * AX[0] + ny * AX[1] + nz * AX[2]) >> 14;
  sl = sl < -16384 ? -16384 : sl > 16384 ? 16384 : sl;
  const int lv = LATT[(sl + 16384) >> 3];
  const int ea = (nx * B1[0] + ny * B1[1] + nz * B1[2]) >> 14;
  const int eb = (nx * B2[0] + ny * B2[1] + nz * B2[2]) >> 14;
  const int lon = (atan16(eb, ea) - spin) & 65535;
  const int u = lon >> 5;
  const int c0 = cloudAt(0, O0, u, lv);
  const int c1 = cloudAt(TW * TH, O1, u, lv);
  const int cv = (c0 * w0 + c1 * (256 - w0)) >> 8;
  int op = ((cv - thr) * 9) >> 2;
  op = op < 0 ? 0 : op > 256 ? 256 : op;
  const int aR = (24 * (256 - op) + 3600 * op) >> 8;
  const int aG = (160 * (256 - op) + 3660 * op) >> 8;
  const int aB = (780 * (256 - op) + 3760 * op) >> 8;
  const int lum = (160 * (256 - op) + 3650 * op) >> 8;
  if (shA && mu0 > -1600) {
    const int vx = A3[0] + ((ar16 * nx) >> 14) - B3[0];
    const int vy = A3[1] + ((ar16 * ny) >> 14) - B3[1];
    const int vz = A3[2] + ((ar16 * nz) >> 14) - B3[2];
    const int tt = (vx * S[0] + vy * S[1] + vz * S[2]) >> 14;
    if (tt < 0) {
      const int p2 = vx * vx + vy * vy + vz * vz - tt * tt;
      const int rb = br16;
      const int d = ((p2 - rb * rb) * (65536 / (2 * rb))) >> 16;
      const int s = ((d + (PEN >> 1)) * 256) / PEN;
      sh = s < 0 ? 0 : s > 256 ? 256 : s;
    }
  }
  if (mu0 > 0) {
    const int L = (mu0 * sh) >> 8;
    r += (aR * L) >> 14;
    if (mu0 < 2400) {
      const int f = (mu0 * 256) / 2400;
      g += (((aG * L) >> 14) * (176 + ((f * 80) >> 8))) >> 8;
      b += (((aB * L) >> 14) * (96 + ((f * 160) >> 8))) >> 8;
    } else {
      g += (aG * L) >> 14;
      b += (aB * L) >> 14;
    }
    const int nh = (nx * HV[0] + ny * HV[1] + nz * HV[2]) >> 14;
    if (nh > 15800 && op < 256) {
      const int gi = (nh - 15800) >> 2;
      const int gl = (((GLT[gi > 146 ? 146 : gi] * (256 - op)) >> 8) * sh) >> 8;
      r += (gl * 3100) >> 12;
      g += (gl * 2900) >> 12;
      b += (gl * 2500) >> 12;
    }
  }
  if (mu0 > -1600 && mu0 < 1664) {
    const int tw = (((TWL[(mu0 + 1600) >> 6] * lum) >> 8) * sh) >> 8;
    r += (tw * 24) >> 9;
    g += (tw * 9) >> 9;
    b += (tw * 4) >> 9;
  }
  if (mp > 0 && epsA > 0) {
    const int e = (((epsA * (mp > 16384 ? 16384 : mp)) >> 14) * lum) >> 12;
    r += e;
    g += (e * 214) >> 8;
    b += (e * 160) >> 8;
    const int nb = (nx * HB[0] + ny * HB[1] + nz * HB[2]) >> 14;
    if (nb > 15400 && op < 256) {
      const int gi = (nb - 15400) >> 3;
      const int e2 = (((GLB[gi > 123 ? 123 : gi] * gAq) >> 12) * (256 - op)) >> 8;
      r += e2;
      g += (e2 * 168) >> 8;
      b += (e2 * 72) >> 8;
    }
  }
  }
  const int rim = RIM[nz >> 7];
  if (rim > 0) {
    int lit = mu0 + 5000;
    lit = lit < 0 ? 0 : lit > 16384 ? 16384 : lit;
    const int fw = 256 + (S[2] < 0 ? (-S[2] * 3) >> 6 : 0);
    const int h = (((((rim * lit) >> 14) * fw) >> 8) * sh) >> 8;
    r += (h * 110) >> 8;
    g += (h * 260) >> 8;
    b += (h * 600) >> 8;
    const int a = (rim * nightOf(mu0)) >> 14;
    r += (a * 50) >> 8;
    g += (a * 200) >> 8;
    b += (a * 110) >> 8;
  }
  int cov = 256;
  const int inR = R - 16;
  if (r2 > inR * inR) {
    const int d = ((R * R - r2) * ai2) >> 16;
    cov = (d + 8) * 16;
    cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
  }
  oC = cov;
  oR = (TONE[r > 4096 ? 4096 : r] * cov) >> 8;
  oG = (TONE[g > 4096 ? 4096 : g] * cov) >> 8;
  oB = (TONE[b > 4096 ? 4096 : b] * cov) >> 8;
}

static void shadeB(int x, int y) {
  const int dx = x * 16 + 8 - bxs;
  const int dy = bys - (y * 16 + 8);
  const int R = brs;
  const int r2 = dx * dx + dy * dy;
  const int Ro = R + 8;
  if (r2 >= Ro * Ro) {
    oC = oR = oG = oB = 0;
    return;
  }
  const int nx = (dx * binv) >> 6;
  const int ny = (dy * binv) >> 6;
  int rr = (nx * nx + ny * ny) >> 16;
  if (rr > 4096) rr = 4096;
  const int nz = NZ[rr];
  const int mu0 = (nx * S[0] + ny * S[1] + nz * S[2]) >> 14;
  const int mp = 2400 - ((nx * DD[0] + ny * DD[1] + nz * DD[2]) >> 14);
  int r = 0;
  int g = 0;
  int b = 0;
  if (mu0 > 0 || (mp > 0 && epsB > 0)) {
  int sl = (nx * NN[0] + ny * NN[1] + nz * NN[2]) >> 14;
  sl = sl < -16384 ? -16384 : sl > 16384 ? 16384 : sl;
  const int lv = LATT[(sl + 16384) >> 3];
  const int ea = (nx * U1[0] + ny * U1[1]) >> 14;
  const int eb = (nx * U2[0] + ny * U2[1] + nz * U2[2]) >> 14;
  const int lon = (atan16(eb, ea) - phi + 32768) & 65535;
  const int u = lon >> 5;
  const int c0 = u >> 4;
  const int fu = u & 15;
  const int r0 = lv >> 8;
  const int r1 = r0 + 1 < TH ? r0 + 1 : r0;
  const int fv = (lv & 255) >> 4;
  const int a0 = BTX[r0 * TW + c0];
  const int a1 = BTX[r0 * TW + ((c0 + 1) & 127)];
  const int b0 = BTX[r1 * TW + c0];
  const int b1 = BTX[r1 * TW + ((c0 + 1) & 127)];
  const int ia = a0 * 16 + (a1 - a0) * fu;
  const int ib = b0 * 16 + (b1 - b0) * fu;
  int idx = (ia * 16 + (ib - ia) * fv) >> 8;
  if (dust > 0) {
    int d = (DST[r0 * TW + c0] + dust * 2 - 300) * 2;
    d = d < 0 ? 0 : d > 250 ? 250 : d;
    idx += ((214 - idx) * d) >> 8;
  }
  const int aR = BPR[idx];
  const int aG = BPG[idx];
  const int aB = BPB[idx];
  const int lum = BPL[idx];
  int sh = 256;
  if (shB && mu0 > 0) {
    const int vx = B3[0] + ((br16 * nx) >> 14) - A3[0];
    const int vy = B3[1] + ((br16 * ny) >> 14) - A3[1];
    const int vz = B3[2] + ((br16 * nz) >> 14) - A3[2];
    const int tt = (vx * S[0] + vy * S[1] + vz * S[2]) >> 14;
    if (tt < 0) {
      const int p2 = vx * vx + vy * vy + vz * vz - tt * tt;
      const int ra = ar16;
      const int d = ((p2 - ra * ra) * (65536 / (2 * ra))) >> 16;
      const int s = ((d + (PEN >> 1)) * 256) / PEN;
      sh = s < 0 ? 0 : s > 256 ? 256 : s;
    }
  }
  if (mu0 > 0) {
    const int ls = LS[mu0 > 16384 ? 1024 : mu0 >> 4];
    const int L = (ls * sh) >> 8;
    r += (aR * L) >> 14;
    g += (aG * L) >> 14;
    b += (aB * L) >> 14;
    if (sh < 256) {
      const int cu = (((ls * (256 - sh)) >> 8) * lum) >> 14;
      r += (cu * 300) >> 10;
      g += (cu * 70) >> 10;
      b += (cu * 22) >> 10;
    }
  }
  if (mp > 0 && epsB > 0) {
    const int e = (((epsB * (mp > 16384 ? 16384 : mp)) >> 14) * lum) >> 12;
    r += (e * 150) >> 8;
    g += (e * 200) >> 8;
    b += e;
  }
  }
  // faint red airglow along the night limb
  {
    const int a = (RIM[nz >> 7] * nightOf(mu0)) >> 14;
    r += (a * 210) >> 8;
    g += (a * 50) >> 8;
    b += (a * 34) >> 8;
  }
  int cov = 256;
  const int inR = R - 16;
  if (r2 > inR * inR) {
    const int d = ((R * R - r2) * bi2) >> 16;
    cov = (d + 8) * 16;
    cov = cov < 0 ? 0 : cov > 256 ? 256 : cov;
  }
  oC = cov;
  oR = (TONE[r > 4096 ? 4096 : r] * cov) >> 8;
  oG = (TONE[g > 4096 ? 4096 : g] * cov) >> 8;
  oB = (TONE[b > 4096 ? 4096 : b] * cov) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !NZ || !CLD || !HOLD) {
    PFCanvas::present();
    return;
  }
  const bool aNear = A3[2] >= B3[2];
  // each world's box on the panel, the ocean world's with its air
  const int ae = ars + 32;
  const int ax0 = (axs - ae) >> 4;
  const int ax1 = (axs + ae) >> 4;
  const int ay0 = (ays - ae) >> 4;
  const int ay1 = (ays + ae) >> 4;
  const int be = brs + 8;
  const int bx0 = (bxs - be) >> 4;
  const int bx1 = (bxs + be) >> 4;
  const int by0 = (bys - be) >> 4;
  const int by1 = (bys + be) >> 4;
  for (int y = 0; y < H; y++) {
    const bool inA = y >= ay0 && y <= ay1;
    const bool inB = y >= by0 && y <= by1;
    int x0 = 64;
    int x1 = -1;
    if (inA) {
      x0 = ax0;
      x1 = ax1;
    }
    if (inB) {
      if (bx0 < x0) x0 = bx0;
      if (bx1 > x1) x1 = bx1;
    }
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (int x = 0; x < W; x++) {
      uint8_t* hp = HOLD + (y * W + x) * 3;
      if (x < x0 || x > x1) {
        hp[0] = hp[1] = hp[2] = 0;
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      if (!full && (x + 2 * y + par) % 3 != 0) {
        PFCanvas::setPixel(x, y, hp[0], hp[1], hp[2]);
        continue;
      }
      int ar = 0, ag = 0, ab = 0, ac = 0;
      int br = 0, bg = 0, bb = 0, bc = 0;
      if (inA && x >= ax0 && x <= ax1) {
        shadeA(x, y);
        ar = oR;
        ag = oG;
        ab = oB;
        ac = oC;
      }
      if (inB && x >= bx0 && x <= bx1) {
        shadeB(x, y);
        br = oR;
        bg = oG;
        bb = oB;
        bc = oC;
      }
      int r, g, b;
      if (aNear) {
        r = ar + ((br * (256 - ac)) >> 8);
        g = ag + ((bg * (256 - ac)) >> 8);
        b = ab + ((bb * (256 - ac)) >> 8);
      } else {
        r = br + ((ar * (256 - bc)) >> 8);
        g = bg + ((ag * (256 - bc)) >> 8);
        b = bb + ((ab * (256 - bc)) >> 8);
      }
      hp[0] = (uint8_t)(r > 255 ? 255 : r);
      hp[1] = (uint8_t)(g > 255 ? 255 : g);
      hp[2] = (uint8_t)(b > 255 ? 255 : b);
      PFCanvas::setPixel(x, y, hp[0], hp[1], hp[2]);
    }
  }
  full = false;
  PFCanvas::present();
}

}  // namespace Planetshine
