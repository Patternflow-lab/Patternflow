// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Saturn Eclipse
// Author:  patternflow-lab
// Lineage: the view Cassini took of Saturn in eclipse on 15 September 2006, with the Sun behind the planet and the rings lit by forward scattering (from memory, not checked); ring radii, the Cassini Division, the Encke gap, the F ring and the optical depths are from memory and rounded; brightness of a backlit ring is optical depth over the sine of the tilt times its own exponential, the shadow is the planet's cylinder cut by the ring plane, the clock turns each radius at the Kepler rate; original, pattern round 393
// Twin:    incoming/pattern-study/patterns/saturn-eclipse.js (the JavaScript is the source of truth)
//
// The device's copy of Saturn Eclipse, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// arc tangent, the brightness of a backlit ring by its optical depth, the
// optical depth and the tint of each ring radius over 960 steps of r squared,
// the planet's shadow edge, the Kepler rate of 64 radial rows, the planet's
// depth and its glow, and two textures round the rings, one of fine streaks
// and one of broad blotches. A frame moves the camera, the Sun and the clouds
// by a few multiplies, then makes one pass over the panel. A LED the ring
// plane covers is turned back into ring-plane coordinates, reads its optical
// depth and its shadow from the tables, takes one arc tangent by a table and a
// divide, and reads four taps of texture at the angle its radius has sheared
// to. The planet and its glow are read from two small tables, and the moons
// are three small dots. No libm call runs after setup() and nothing is
// allocated. PFMem gives the 20 KB the two textures take.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SaturnEclipse {
const char* NAME = "Saturn Eclipse";
const char* const KNOB_LABELS[4] = {"Tilt", "Phase", "Density", "Roll"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int R8 = 176;  // the planet's radius in eighths of an LED
constexpr int R2 = R8 * R8;
constexpr int IMIN = 140;
constexpr int IMAX = 1010;
constexpr int NI = IMAX - IMIN;
constexpr int NTX = 64;   // radial rows of the ring texture
constexpr int NCL = 8;    // clouds kept: spokes and impacts
constexpr int LAYT = 24000;  // life of one texture layer, ms
constexpr int HZ = 660;   // from here out only the thin E and G ring haze is left, drawn without texture
constexpr int NCM = 128;  // buckets of eight in the radial map of where the clouds are
constexpr int RSEED = 4417;

// knobs, opening where the Lab opens them
float tiltK = 0.0f;
float phaseK = 2.0f;
float densK = 0.0f;
float rollK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ATN[257];
static int32_t RCP[520];
static uint8_t GTB[1024];
static int16_t TAUT[NI];
static int16_t SQS[NI];
static int32_t OMQ[NTX];
static int16_t TNR[NI], TNG[NI], TNB[NI];
static uint8_t RNR[256], RNG[256], RNB[256], PLR[256], PLG[256], PLB[256];
constexpr int NZT = R2 / 64 + 2;
static int16_t ZDT[NZT];
constexpr int GLN = 700;
static uint8_t GLW[GLN];
static int16_t MGD[80];
static int16_t BUMP[64];
static int MQ3[3], MOM[3], MIX[3];
static uint8_t* STK = nullptr;  // streaks, 64 rows of 256, from PFMem
static uint8_t* BLT = nullptr;  // blotches, 64 rows of 64

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static int isqrt(int n) {
  if (n <= 0) return 0;
  int x = 1;
  while (x * x <= n) x <<= 1;
  int lo = x >> 1;
  int hi = x;
  while (hi - lo > 1) {
    const int m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }

// the angle of (u, v) in steps of a 1024 turn; a ratio is a multiply by the reciprocal
static int atan2q(int v, int u) {
  const int ax = u < 0 ? -u : u;
  const int ay = v < 0 ? -v : v;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 16];
  else a = 256 - ATN[(ax * RCP[ay]) >> 16];
  if (u < 0) a = 512 - a;
  if (v < 0) a = 1024 - a;
  return a & 1023;
}

// ring structure: knots of ratio to the planet's radius (thousandths) and optical depth (Q10)
static const int KN[] = {
  1100, 0, 1140, 12, 1236, 26,
  1238, 40, 1288, 80, 1296, 260, 1304, 90, 1400, 100, 1447, 110, 1452, 12, 1458, 115, 1527, 150,
  1528, 420, 1600, 650, 1640, 1000, 1700, 1700, 1760, 2300, 1830, 2800, 1951, 3300,
  1953, 300, 1960, 120, 2000, 100, 2020, 160,
  2027, 480, 2100, 520, 2150, 600, 2212, 700, 2214, 20, 2220, 20, 2222, 700, 2262, 820, 2268, 780,
  2270, 4, 2300, 6, 2310, 150, 2326, 380, 2342, 150, 2352, 30, 2480, 16, 2700, 8, 2740, 8, 2760, 34, 2860, 34, 2890, 8, 3000, 4, 3080, 0,
};
constexpr int NKN = (int)(sizeof(KN) / sizeof(KN[0])) / 2;
static int tauBase(int rm) {
  if (rm <= KN[0]) return 0;
  for (int i = 0; i + 1 < NKN; i++) {
    const int x0 = KN[2 * i];
    const int x1 = KN[2 * i + 2];
    if (rm < x1) {
      const int y0 = KN[2 * i + 1];
      const int y1 = KN[2 * i + 3];
      return y0 + (((y1 - y0) * (rm - x0)) / (x1 - x0));
    }
  }
  return 0;
}
// a 1-D value noise, 0 to 255, with lattice spacing sp (thousandths)
static int vn1(int x, int sp, int seed) {
  const int i = x / sp;
  const int f = ((x - i * sp) * 256) / sp;
  const int s = (((f * f) >> 8) * (768 - 2 * f)) >> 8;
  const int a = (int)(hashv(i, 5, seed) & 255u);
  const int b = (int)(hashv(i + 1, 5, seed) & 255u);
  return a + (((b - a) * s) >> 8);
}
static int tauAt(int rm) {
  int t = tauBase(rm);
  if (t == 0) return 0;
  const int m = 256 + (((vn1(rm, 61, RSEED) - 128) * 70) >> 7) + (((vn1(rm, 23, RSEED + 1) - 128) * 40) >> 7);
  t = (t * m) >> 8;
  return t < 0 ? 0 : t > 8191 ? 8191 : t;
}

// the tint of each radius, Q8 factors on red, green and blue
static const int TNK[] = {1100, 270, 250, 330, 1500, 250, 250, 300, 1530, 256, 215, 150, 1900, 256, 200, 120, 1950, 256, 235, 190, 2030, 256, 235, 200, 2100, 256, 246, 210, 2270, 256, 250, 220, 2330, 256, 256, 256, 2400, 256, 256, 256};
constexpr int NTN = (int)(sizeof(TNK) / sizeof(TNK[0])) / 4;

static void ramp(uint8_t* o_r, uint8_t* o_g, uint8_t* o_b, const int* st, const int* cr, const int* cg, const int* cb, int n) {
  for (int s = 0; s + 1 < n; s++) {
    const int w = st[s + 1] - st[s];
    for (int i = 0; i < w; i++) {
      o_r[st[s] + i] = (uint8_t)(cr[s] + (((cr[s + 1] - cr[s]) * i) / w));
      o_g[st[s] + i] = (uint8_t)(cg[s] + (((cg[s + 1] - cg[s]) * i) / w));
      o_b[st[s] + i] = (uint8_t)(cb[s] + (((cb[s + 1] - cb[s]) * i) / w));
    }
  }
  o_r[255] = (uint8_t)cr[n - 1];
  o_g[255] = (uint8_t)cg[n - 1];
  o_b[255] = (uint8_t)cb[n - 1];
}

// a tiling value noise over nxt by nyt cells, lattice spacing 1 << lgx by 1 << lgy, 0 to 255
static int octg(int nxt, int nyt, int lgx, int lgy, int seed, int x, int y) {
  const int nx = nxt >> lgx;
  const int ny = nyt >> lgy;
  const int ix = x >> lgx;
  const int iy = y >> lgy;
  const int fx = (x & ((1 << lgx) - 1)) << (8 - lgx);
  const int fy = (y & ((1 << lgy) - 1)) << (8 - lgy);
  const int sx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
  const int sy = (((fy * fy) >> 8) * (768 - 2 * fy)) >> 8;
  const int jx = (ix + 1) & (nx - 1);
  const int jy = (iy + 1) & (ny - 1);
  const int a = (int)(hashv(ix, iy, seed) & 255u);
  const int b = (int)(hashv(jx, iy, seed) & 255u);
  const int c = (int)(hashv(ix, jy, seed) & 255u);
  const int d = (int)(hashv(jx, jy, seed) & 255u);
  const int p = a + (((b - a) * sx) >> 8);
  const int q = c + (((d - c) * sx) >> 8);
  return p + (((q - p) * sy) >> 8);
}

static bool tabled = false;
static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 1; i < 520; i++) RCP[i] = 16777216 / i;
  {
    // the angle of a ratio q/256, found by walking the sine table
    int j = 0;
    for (int q = 0; q <= 256; q++) {
      while (j < 128 && (int)SIN[j + 1] * 256 <= q * (int)SIN[(j + 1 + 256) & 1023]) j++;
      int k = j;
      if (j < 128) {
        const int e0 = q * (int)SIN[(j + 256) & 1023] - (int)SIN[j] * 256;
        const int e1 = (int)SIN[j + 1] * 256 - q * (int)SIN[(j + 1 + 256) & 1023];
        if (e1 < e0) k = j + 1;
      }
      ATN[q] = (int16_t)k;
    }
  }
  {
    // brightness of a backlit ring by its slant optical depth x (Q6): x e^-x
    static int32_t E[1024];
    E[0] = 32768;
    for (int i = 0; i < 1023; i++) E[i + 1] = (E[i] * 32260) >> 15;
    int peak = 0;
    for (int i = 0; i < 1024; i++)
      if (i * E[i] > peak) peak = i * E[i];
    const int unit = peak / 190;
    for (int i = 0; i < 1024; i++) {
      const int g = (i * E[i]) / unit;
      GTB[i] = (uint8_t)(g > 190 ? 190 : g);
    }
  }
  for (int n = 0; n < NI; n++) {
    const int i = IMIN + n;
    const int rq3 = isqrt(i * 256 + 128);
    const int rm = (rq3 * 1000) / 176;
    SQS[n] = (int16_t)isqrt(i * 256 + 128 - R2 > 0 ? i * 256 + 128 - R2 : 0);
    int s = 0;
    for (int j = -4; j <= 4; j++) s += tauAt(rm + j * 5);
    TAUT[n] = (int16_t)(s / 9);
    int k2 = 0;
    while (k2 + 2 < NTN && rm >= TNK[4 * (k2 + 1)]) k2++;
    const int x0 = TNK[4 * k2];
    const int x1 = TNK[4 * k2 + 4];
    int f = ((rm - x0) * 256) / (x1 - x0);
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    TNR[n] = (int16_t)(TNK[4 * k2 + 1] + (((TNK[4 * k2 + 5] - TNK[4 * k2 + 1]) * f) >> 8));
    TNG[n] = (int16_t)(TNK[4 * k2 + 2] + (((TNK[4 * k2 + 6] - TNK[4 * k2 + 2]) * f) >> 8));
    TNB[n] = (int16_t)(TNK[4 * k2 + 3] + (((TNK[4 * k2 + 7] - TNK[4 * k2 + 3]) * f) >> 8));
  }
  for (int k = 0; k < NTX; k++) {
    const int rq3 = isqrt((IMIN + 8 * k + 4) * 256 + 128);
    const int x = (rq3 * 1000) / 176;
    const int denom = x * isqrt(x * 1000);
    OMQ[k] = (int32_t)(50000000000LL / denom);
  }
  {
    const int rst[7] = {0, 28, 70, 120, 170, 215, 255};
    const int rr[7] = {0, 46, 135, 205, 244, 255, 255};
    const int rg[7] = {0, 10, 64, 140, 196, 226, 244};
    const int rb[7] = {0, 0, 12, 58, 118, 170, 214};
    ramp(RNR, RNG, RNB, rst, rr, rg, rb, 7);
    const int pst[5] = {0, 40, 110, 190, 255};
    const int pr[5] = {0, 70, 200, 255, 255};
    const int pg[5] = {0, 40, 150, 230, 250};
    const int pb[5] = {0, 8, 50, 150, 215};
    ramp(PLR, PLG, PLB, pst, pr, pg, pb, 5);
  }
  for (int i = 0; i < NZT; i++) {
    const int v = R2 - i * 64 - 32;
    ZDT[i] = (int16_t)isqrt(v > 0 ? v : 0);
  }
  for (int i = 0; i < GLN; i++) {
    const int d = isqrt(i * 64 + 32) - R8;  // eighths of an LED past the limb
    GLW[i] = (uint8_t)(d < 0 ? 0 : (255 * 80) / (80 + d * d));
  }
  static const int MRM[3] = {2318, 2352, 2510};
  for (int m = 0; m < 3; m++) {
    MQ3[m] = (MRM[m] * 176) / 1000;
    MOM[m] = (int)(50000000000LL / (MRM[m] * isqrt(MRM[m] * 1000)));
    MIX[m] = (MQ3[m] * MQ3[m]) >> 8;
  }
  for (int i = 0; i < 80; i++) MGD[i] = (int16_t)((255 * 9) / (9 + i * i));
  for (int i = 0; i < 64; i++) BUMP[i] = (int16_t)((16384 + SIN[(i * 8 + 256) & 1023]) >> 7);
  tabled = true;
}

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static uint32_t nextEp = 0u;
static int ep = 0;
static int dT = 0, dR = 0, dA = 0, psi = 0, dcx = 0, dcy = 0, dz = 0, dx = 0;
static int tdT = 0, tdR = 0, tdA = 0, tpsi = 0, tdcx = 0, tdcy = 0, tdz = 0, tdx = 0;
static uint32_t nextCl = 0u;
static int ci = 0;
static int clOn[NCL], clT[NCL], clIc[NCL], clWi[NCL], clTh[NCL], clWt[NCL], clAmp[NCL], clLife[NCL];
// per frame, from update
static int zmv = 256, sT = 0, cT = 0, cR = 0, sR = 0, inv = 0, ob = 256, rmaxb = 0;
static int sA = 0, cA = 0, cP = 0, sP = 0, aS = 0, bS = 0, sc = 0, gain = 256;
static int cx8 = 256, cy8 = 512;
static int16_t SH0[NTX], SH1[NTX], SB0[NTX], SB1[NTX];
static int w0 = 256, w1 = 0, to0 = 0, to1 = 0, ro0 = 0, ro1 = 0;
static int ph1 = 0, ph2 = 0, ph3 = 0;
static int mth[3], mx[3], my[3], mvis[3];
static uint8_t cmap[NCM];

void setup() {
  buildTables();
  if (!STK) STK = (uint8_t*)PFMem::alloc((size_t)NTX * 256 + (size_t)NTX * 64);
  if (!STK) return;
  BLT = STK + NTX * 256;
  for (int y = 0; y < NTX; y++) {
    for (int x = 0; x < 256; x++) {
      int v = (octg(256, NTX, 6, 0, RSEED + 10, x, y) * 110 + octg(256, NTX, 5, 1, RSEED + 11, x, y) * 90 + octg(256, NTX, 3, 0, RSEED + 12, x, y) * 56) >> 8;
      v = 128 + (((v - 128) * 380) >> 8);
      STK[y * 256 + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
    for (int x = 0; x < 64; x++) {
      int v = (octg(64, NTX, 4, 3, RSEED + 20, x, y) * 170 + octg(64, NTX, 3, 2, RSEED + 21, x, y) * 86) >> 8;
      v = 128 + (((v - 128) * 420) >> 8);
      BLT[y * 64 + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  for (int m = 0; m < 3; m++) mth[m] = (int)(hashv(m, 9, seedv) & 1023u);
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  nextEp = 0u;
  ep = 0;
  dT = dR = dA = psi = dcx = dcy = dz = dx = 0;
  tdT = tdR = tdA = tpsi = tdcx = tdcy = tdz = tdx = 0;
  nextCl = 0u;
  ci = 0;
  for (int c = 0; c < NCL; c++) clOn[c] = clT[c] = clIc[c] = clWi[c] = clTh[c] = clWt[c] = clAmp[c] = clLife[c] = 0;
  for (int m = 0; m < 3; m++) mx[m] = my[m] = mvis[m] = 0;
  built = true;
}

static void spawn(uint32_t t, int kind) {
  const int e = ci;
  ci = e + 1 == NCL ? 0 : e + 1;
  const uint32_t h = hashv(ep + e * 7, (int)(t & 0xffffu), seedv);
  clOn[e] = 1;
  clT[e] = (int)t;
  if (kind == 0) {
    clIc[e] = 310 + (int)(h % 120u);
    clWi[e] = 18 + (int)((h >> 8) % 26u);
    clTh[e] = (int)((h >> 14) & 1023u);
    clWt[e] = 3 + (int)((h >> 24) % 4u);
    clAmp[e] = 110 + (int)((h >> 5) & 63u);
    clLife[e] = 14000 + (int)((h >> 12) % 12000u);
  } else {
    clIc[e] = 500 + (int)(h % 110u);
    clWi[e] = 3 + (int)((h >> 8) % 4u);
    clTh[e] = (int)((h >> 14) & 1023u);
    clWt[e] = 2 + (int)((h >> 24) % 3u);
    clAmp[e] = 255;
    clLife[e] = 16000 + (int)((h >> 12) % 9000u);
  }
}

static void pickEpoch() {
  const uint32_t h = hashv(ep, 77, seedv);
  tdT = ((int)(h & 255u) - 128) * 48;
  tdR = ((int)((h >> 8) & 255u) - 128) * 110;
  tdA = ((int)((h >> 16) & 255u) - 128) * 60;
  tpsi = tpsi + ((int)((h >> 24) & 255u) - 128) * 1100;
  if (tpsi >= 524288 && psi >= 524288) {
    tpsi -= 524288;
    psi -= 524288;
  } else if (tpsi < -524288 && psi < -524288) {
    tpsi += 524288;
    psi += 524288;
  }
  const uint32_t h2 = hashv(ep, 78, seedv);
  tdcx = ((int)(h2 & 255u) - 128) * 12;
  tdcy = ((int)((h2 >> 8) & 255u) - 128) * 12;
  tdz = (((int)((h2 >> 16) & 255u) - 128) * 56) >> 7;
  tdx = (((int)((h2 >> 24) & 255u) - 128) * 90) >> 7;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &phaseK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &densK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rollK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !STK) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(tiltK * 4096.0f);
  const int t2 = PFMath::ifloor(phaseK * 1024.0f);
  const int t3 = PFMath::ifloor(densK * 4096.0f);
  const int t4 = PFMath::ifloor(rollK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    nextEp = t + 8000u;
    tpsi = (int)(hashv(1, 2, seedv) & 1023u) * 256;
    pickEpoch();
    dT = tdT;
    dR = tdR;
    dA = tdA;
    psi = tpsi;
    dcx = tdcx;
    dcy = tdcy;
    dz = tdz;
    dx = tdx;
    nextCl = t + 2500u;
    spawn(t - 3000u, 0);
    spawn(t - 1500u, 0);
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    dT += ((tdT - dT) * ms) / 3500;
    dR += ((tdR - dR) * ms) / 3500;
    dA += ((tdA - dA) * ms) / 3500;
    psi += ((tpsi - psi) * ms) / 4000;
    dcx += ((tdcx - dcx) * ms) / 3500;
    dcy += ((tdcy - dcy) * ms) / 3500;
    dz += ((tdz - dz) * ms) / 3500;
    dx += ((tdx - dx) * ms) / 3500;
  }
  if ((int32_t)(t - nextEp) >= 0) {
    ep++;
    pickEpoch();
    nextEp = t + 7000u + (hashv(ep, 79, seedv) % 8000u);
  }
  if ((int32_t)(t - nextCl) >= 0) {
    const uint32_t h = hashv(ep, ci + 5, (int)((uint32_t)seedv + t));
    if ((h & 7u) == 0u) spawn(t, 1);
    else spawn(t, 0);
    nextCl = t + 2500u + (h % 6000u);
  }
  // the camera: tilt, roll and the Sun's phase and bearing
  int tA = 2200 + (((k1s + 4096) * 17500) >> 13) + dT;
  if (tA < 1500) tA = 1500;
  const int rA = 65536 + ((k4s * 40000) >> 12) + dR;
  int aA = 1500 + k2s * 8 + dA;
  if (aA < 600) aA = 600;
  sT = sinA(tA);
  cT = cosA(tA);
  cR = cosA(rA);
  sR = sinA(rA);
  sA = sinA(aA);
  cA = cosA(aA);
  cP = cosA(psi);
  sP = sinA(psi);
  inv = 67108864 / sT;
  rmaxb = (540 * sT) >> 14;
  const int hq = 231 + ((((sT * sT) >> 14) * 27) >> 14);
  ob = 65536 / hq;
  aS = (sA * cP) >> 14;
  bS = ((((sA * sP) >> 14) * sT) >> 14) - ((cT * cA) >> 14);
  // density over the sine of the tilt, Q8
  int dn;
  const int k3q = k3s;
  if (k3q < -2048) dn = 64 + (((k3q + 4096) * 64) >> 11);
  else if (k3q < 0) dn = 128 + (((k3q + 2048) * 128) >> 11);
  else if (k3q < 2048) dn = 256 + ((k3q * 256) >> 11);
  else dn = 512 + (((k3q - 2048) * 512) >> 11);
  sc = (dn * 16384) / sT;
  gain = ((340 - (aA >> 7)) * (256 + dx)) >> 8;
  zmv = 256 + dz;
  cx8 = 256 + (dcx >> 4);
  cy8 = 512 + (dcy >> 4);
  // the two texture layers
  const int a0 = (int)(t % (uint32_t)LAYT);
  const int a1 = (int)((t + (uint32_t)(LAYT / 2)) % (uint32_t)LAYT);
  const int n0 = (int)(t / (uint32_t)LAYT);
  const int n1 = (int)((t + (uint32_t)(LAYT / 2)) / (uint32_t)LAYT);
  w0 = (16384 - SIN[(((a0 * 699) >> 14) + 256) & 1023]) >> 7;
  w1 = 256 - w0;
  const uint32_t h0 = hashv(n0, 3, seedv);
  const uint32_t h1 = hashv(n1, 4, seedv);
  to0 = (int)(h0 & 1023u);
  ro0 = (int)((h0 >> 10) & 63u);
  to1 = (int)(h1 & 1023u);
  ro1 = (int)((h1 >> 10) & 63u);
  // how far each radial row of texture has sheared, with the layer's own offset, for the streaks (SH) and the blotches (SB)
  for (int k = 0; k < NTX; k++) {
    SH0[k] = (int16_t)(((OMQ[k] * a0) >> 20) + to0);
    SH1[k] = (int16_t)(((OMQ[k] * a1) >> 20) + to1);
    SB0[k] = (int16_t)(((OMQ[k] * a0) >> 23) + to0);
    SB1[k] = (int16_t)(((OMQ[k] * a1) >> 23) + to1);
  }
  // three slow brightness waves that turn round the rings
  ph1 = (int)((20260u * t) >> 20);
  ph2 = (int)((12960u * t) >> 20);
  ph3 = (int)((8200u * t) >> 20);
  // the moons: where each is on its orbit, whether the planet hides it or its shadow darkens it
  for (int m = 0; m < 3; m++) {
    const int th = (mth[m] + (int)(((uint32_t)MOM[m] * t) >> 20)) & 1023;
    const int u = (MQ3[m] * SIN[(th + 256) & 1023]) >> 14;
    const int v = (MQ3[m] * SIN[th]) >> 14;
    const int b = (v * sT) >> 14;
    const int bp = (b * ob) >> 8;
    int vis = 255;
    if (b < 0 && u * u + bp * bp < R2) vis = 0;
    const int pp = (aS * u + bS * v) >> 14;
    if (-pp - SQS[MIX[m] - IMIN] > 4) vis = 0;
    mx[m] = cx8 + ((((u * cR - b * sR) >> 14) * zmv) >> 8);
    my[m] = cy8 + ((((u * sR + b * cR) >> 14) * zmv) >> 8);
    mvis[m] = vis;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !STK) {
    PFCanvas::present();
    return;
  }
  const int zi = 65536 / zmv;
  const int Xl0 = ((4 - cx8) * zi) >> 3;
  const int dA = zi * cR;
  const int dB = -zi * sR;
  const uint32_t t = tms;
  // active clouds
  int ncn = 0;
  int ncc[NCL], nca[NCL], ncm[NCL];
  for (int c = 0; c < NCL; c++) {
    if (!clOn[c]) continue;
    const int age = (int)(t - (uint32_t)clT[c]);
    if (age < 0 || age >= clLife[c]) {
      clOn[c] = 0;
      continue;
    }
    int e = age < 400 ? (age * 256) / 400 : ((clLife[c] - age) * 256) / (clLife[c] - 400);
    e = (e * e) >> 8;
    ncc[ncn] = c;
    nca[ncn] = age;
    ncm[ncn] = (clAmp[c] * e) >> 8;
    ncn++;
  }
  // which radial buckets of eight each live cloud reaches
  for (int q = 0; q < NCM; q++) cmap[q] = 0;
  for (int j = 0; j < ncn; j++) {
    const int cid = ncc[j];
    int b0 = (clIc[cid] - clWi[cid] + 1 - IMIN) >> 3;
    int b1 = (clIc[cid] + clWi[cid] - 1 - IMIN) >> 3;
    b0 = b0 < 0 ? 0 : b0;
    b1 = b1 > NCM - 1 ? NCM - 1 : b1;
    for (int q = b0; q <= b1; q++) cmap[q] |= (uint8_t)(1 << j);
  }
  for (int y = 0; y < H; y++) {
    // the ring-plane frame, turned and zoomed, found for the row's first LED and then stepped
    const int Yl = ((y * 8 + 4 - cy8) * zi) >> 3;
    int A = Xl0 * cR + Yl * sR;
    int B = Yl * cR - Xl0 * sR;
    bool mrow[3] = {false, false, false};
    bool anyMoon = false;
    for (int m = 0; m < 3; m++) {
      const int dy = y * 8 + 4 - my[m];
      if (mvis[m] > 0 && dy > -40 && dy < 40) {
        mrow[m] = true;
        anyMoon = true;
      }
    }
    for (int x = 0; x < W; x++) {
      const int a = A >> 19;
      const int b = B >> 19;
      A += dA;
      B += dB;
      const int bp = (b * ob) >> 8;
      const int pr2 = a * a + bp * bp;
      const bool inDisk = pr2 < R2;
      int r = 0, g = 0, bl = 0;
      int ringL = 0;
      int tr_ = 256, tg_ = 256, tb_ = 256;
      const int ab = b < 0 ? -b : b;
      if (ab <= rmaxb && !(inDisk && b < 0)) {
        const int v = (b * inv) >> 12;
        const int r2 = a * a + v * v;
        const int idx = r2 >> 8;
        if (idx >= IMIN && idx < IMAX) {
          const int n = idx - IMIN;
          const int tau = TAUT[n];
          if (tau > 0) {
            int xq = (tau * sc) >> 12;
            if (xq > 1023) xq = 1023;
            const int gv = GTB[xq];
            // the planet's shadow on the ring plane, not worked out for the haze
            int sh = 256;
            if (idx < HZ) {
              const int p = (aS * a + bS * v) >> 14;
              const int m = -p - SQS[n];
              sh = 128 - m * 32;
              sh = sh > 256 ? 256 : sh < 14 ? 14 : sh;
            }
            int L = gv;
            if (idx < HZ && gv >= 48 && sh > 40) {
              // the streaks, two layers shearing at the Kepler rate of their radius
              const int th = atan2q(v, a);
              const int k = n >= NTX * 8 ? NTX - 1 : n >> 3;
              const int om = OMQ[k];
              int tt = (th - SH0[k]) & 1023;
              int col = tt >> 2;
              int f = (tt & 3) << 6;
              int row = ((k + ro0) & 63) * 256;
              int s0 = STK[row + col];
              s0 += ((STK[row + ((col + 1) & 255)] - s0) * f) >> 8;
              tt = (th - SH1[k]) & 1023;
              col = tt >> 2;
              f = (tt & 3) << 6;
              row = ((k + ro1) & 63) * 256;
              int s1 = STK[row + col];
              s1 += ((STK[row + ((col + 1) & 255)] - s1) * f) >> 8;
              const int tv = (s0 * w0 + s1 * w1) >> 8;
              // the broad blotches, two layers like the streaks but shearing at a tenth of the rate
              tt = (th - SB0[k]) & 1023;
              row = ((k + ro0) & 63) * 64;
              col = tt >> 4;
              f = (tt & 15) << 4;
              int l0 = BLT[row + col];
              l0 += ((BLT[row + ((col + 1) & 63)] - l0) * f) >> 8;
              tt = (th - SB1[k]) & 1023;
              row = ((k + ro1) & 63) * 64;
              col = tt >> 4;
              f = (tt & 15) << 4;
              int l1 = BLT[row + col];
              l1 += ((BLT[row + ((col + 1) & 63)] - l1) * f) >> 8;
              const int lv = (l0 * w0 + l1 * w1) >> 8;
              const int mt = 256 + (((tv - 128) * 130) >> 7);
              L = (((gv * mt) >> 8) * (256 + (((lv - 128) * 170) >> 7))) >> 8;
              // spokes and impacts
              const int mk = cmap[(idx - IMIN) >> 3];
              for (int c = 0; mk != 0 && c < ncn; c++) {
                if ((mk & (1 << c)) == 0) continue;
                const int cid = ncc[c];
                const int d = idx - clIc[cid];
                const int wi = clWi[cid];
                if (d >= wi || -d >= wi) continue;
                const int ph = th - ((om * nca[c]) >> 20) - clTh[cid];
                int dth = ((ph + 512) & 1023) - 512;
                if (dth < 0) dth = -dth;
                const int wt = clWt[cid];
                if (dth >= wt) continue;
                const int br = BUMP[((d < 0 ? -d : d) * 64) / wi];
                const int bt = BUMP[(dth * 64) / wt];
                L += (((ncm[c] * br) >> 8) * bt) >> 8;
              }
              const int az = 256 + ((SIN[((th << 1) - (idx >> 1) - ph1) & 1023] * 56 + SIN[(th * 3 + (idx >> 2) - ph2) & 1023] * 40 + SIN[(th - ph3) & 1023] * 30) >> 14);
              L = (L * az) >> 8;
            }
            L = (((L * gain) >> 8) * sh) >> 8;
            ringL = L > 255 ? 255 : L;
            if (idx < HZ) {
              tr_ = TNR[n];
              tg_ = TNG[n];
              tb_ = TNB[n];
            }
          }
        }
      }
      if (inDisk) {
        const int z = ZDT[pr2 >> 6];
        // deep in the disk and away from the Sun's side nothing is lit, so the sums are skipped
        if (z < 20 || cA * z < sA * (R8 + 4)) {
          const int tp = (a * cP + bp * sP) >> 14;
          const int li = (sA * tp - cA * z) >> 14;
          int lb = li > 0 ? (li * 1400) >> 8 : 0;
          if (z < 20) {
            int dw = (tp * 93) >> 6;
            dw = dw > 256 ? 256 : dw < -256 ? -256 : dw;
            const int e = (((20 - z) * 12) * (96 + ((dw + 256) >> 2))) >> 8;
            if (e > lb) lb = e;
          }
          if (lb > 0) {
            lb = lb > 255 ? 255 : lb;
            r += PLR[lb];
            g += PLG[lb];
            bl += PLB[lb];
          }
        }
      } else {
        const int di = pr2 >> 6;
        if (di < GLN) {
          const int tp = (a * cP + bp * sP) >> 14;
          int dw = (tp * 93) >> 6;
          dw = dw > 256 ? 256 : dw < -256 ? -256 : dw;
          const int gw = (GLW[di] * (96 + ((dw + 256) >> 2))) >> 8;
          const int q = gw > 255 ? 255 : gw;
          r += PLR[q];
          g += PLG[q];
          bl += PLB[q];
        }
      }
      if (ringL > 0) {
        r += (RNR[ringL] * tr_) >> 8;
        g += (RNG[ringL] * tg_) >> 8;
        bl += (RNB[ringL] * tb_) >> 8;
      }
      for (int m = 0; anyMoon && m < 3; m++) {
        if (!mrow[m]) continue;
        const int ddx = x * 8 + 4 - mx[m];
        if (ddx <= -40 || ddx >= 40) continue;
        const int ddy = y * 8 + 4 - my[m];
        const int q = (ddx * ddx + ddy * ddy) >> 4;
        if (q >= 80) continue;
        const int lv = MGD[q];
        r += RNR[lv];
        g += RNG[lv];
        bl += RNB[lv];
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
    }
  }
  PFCanvas::present();
}
}  // namespace SaturnEclipse
