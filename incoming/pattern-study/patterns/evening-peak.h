// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Evening Peak
// Author:  patternflow-lab
// Lineage: the Earth at night in the Black Marble composites of the Suomi NPP day-night band (NASA, 2012), where cities string along coasts, rivers and roads; the satellite pictures of the north-east before and after the blackout of 14 August 2003, when a few lines sagging into trees in Ohio set off a cascade that put out 50 million people in nine seconds; the warm-up of a sodium street lamp, which strikes in the pink of its neon starter gas and turns to the orange of the sodium D lines over several minutes, and cannot strike again until it has cooled (all from memory, not checked); the world, its continents, its grid and its day are made up, the grid is a relative neighbourhood graph of substations, a tripped substation's load is shared among its live neighbours and any part cut off from every plant goes dark with it; original, pattern round 428
// Twin:    incoming/pattern-study/patterns/evening-peak.js (the JavaScript is the source of truth)
//
// The device's copy of Evening Peak, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once, then the
// world: the land from value noise, the distance to the sea by two chamfer
// sweeps, the substations and the lines between them, and the lights laid as
// soft discs on a 256 by 128 texture round the world, the towns gated by rank
// into the cities' texture and the whole softened by a [1 2 1] pass each way,
// with the feeders, two cloud fields and the glow (the lights blurred by four
// box passes) on a 128 by 64 one. A frame moves the day, the year, the probe
// and the clouds, and walks the 144 substations once for their hour, their
// load, their heat and their state; a trip walks the grid breadth first. Then
// it shades one LED in three of the disc, a different third each frame, into a
// held frame: a LED takes its depth and latitude from two tables, one arc
// tangent by a table and a multiply, two bilinear cloud reads, the ground and
// the cloud tops lit from two tables and the Sun's glint from a third, and on
// the night side a bilinear read of that light, the lamp's colour by its age
// from a table, and the glow under the clouds. The flashes of tripping
// substations and the lightning go onto a copy of the held frame. The shading
// costs 6.5 ms to 6.8 ms a frame on the board. No libm call runs after setup() and
// nothing is allocated. PFMem gives the 224 KB of the textures, the two big
// tables, the held frame and the shown one.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace EveningPeak {
const char* NAME = "Evening Peak";
const char* const KNOB_LABELS[4] = {"Storms", "Phase", "Season", "View"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int TW = 256;          // light and ground texture columns round the world
constexpr int TH = 128;          // their rows, pole to pole in equal steps of latitude
constexpr int CW = 128;          // cloud, region and glow columns
constexpr int CH = 64;           // their rows
constexpr int NMAX = 144;        // substations
constexpr int EMAX = 6;          // lines out of one substation
constexpr int NBOLT = 4;         // bolts at once
constexpr int R16 = 488;         // the planet's radius, 1/16 LED
constexpr int CX16 = 504;        // its centre across, 1/16 LED
constexpr int CY16 = 1032;       // its centre down, before the probe's drift
constexpr int DAY = 150000;      // the world's day, ms
constexpr int YEAR = 397000;     // its year, ms
constexpr int32_t CP = 46000;    // life of each of the two cloud layers, ms
constexpr int NZN = 4097;
constexpr int NLAT = 4097;
static const int WP[3] = {233000, 181000, 311000};
static const int WQ0[3] = {9000, 41000, 22000};

// knobs, opening where the Lab opens them
float stormsK = 0.0f;
float phaseK = 2.0f;
float seasonK = 0.0f;
float viewK = 0.06f;

static int16_t SIN[1024];
static int16_t ATQ[257];
static int32_t RC22[513];
static int32_t EXPT[512];
static uint8_t TONE[4097];
static int16_t LS[1025];
// and on a cloud deck, which scatters the low sun through its depth: mu (Q14 in steps of 32) to the 1/2, Q12
static int16_t LC[513];
static int16_t RIM[129];
static int16_t TWL[52];
static uint8_t WR[256], WG[256], WB[256];
static int16_t PK[256];
static int16_t DIM[256];
static int16_t GPR[256], GPG[256], GPB[256];
static uint8_t CC[256];
static int16_t LP[CH];
static int16_t GLT[64];
static int16_t FLT[32];
static int16_t FLG[64];
static int16_t BLT[40];
static int16_t COSL[TW], SINL[TW];
static int16_t ROWS[TH], ROWC[TH];
static int16_t* NZ = nullptr;    // from PFMem
static int16_t* LATT = nullptr;  // from PFMem
static uint8_t* CITY = nullptr;  // from PFMem: the cities' own light
static uint8_t* TOWN = nullptr;  // towns, suburbs and highway strings
static uint8_t* TRK = nullptr;   // the largest town's rank at a texel
static uint8_t* TER = nullptr;   // the ground's palette index
static uint8_t* REG = nullptr;   // the substation that feeds a texel, 255 for none
static uint8_t* GLW = nullptr;   // the lights blurred
static uint8_t* CLD = nullptr;   // two cloud fields
static uint8_t* HOLD = nullptr;  // the last colour of each LED: a third of them are shaded each frame
static uint8_t* FB = nullptr;    // the frame with the flashes on it
// substations: position (Q14), longitude, base load, whether a plant, whether lit white, lines
static int32_t NX[NMAX], NY[NMAX], NZV[NMAX], NLO[NMAX];
static int16_t NPOP[NMAX];
static uint8_t NPL[NMAX], NWH[NMAX], DEG[NMAX];
static uint8_t NMG[NMAX];  // how far above its base load a substation can carry before it trips, Q8 beyond the grid's mark
static uint8_t ADJ[NMAX * EMAX];
static uint8_t QQ[NMAX];
static uint8_t MK[NMAX];
static int nN = 0;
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
  const uint32_t z0 = (uint32_t)zi * 4099u;
  const uint32_t z1 = (uint32_t)(zi + 1) * 4099u;
  const int c000 = (int)(hashv((uint32_t)xi + z0, (uint32_t)yi, seed) & 255u);
  const int c100 = (int)(hashv((uint32_t)(xi + 1) + z0, (uint32_t)yi, seed) & 255u);
  const int c010 = (int)(hashv((uint32_t)xi + z0, (uint32_t)(yi + 1), seed) & 255u);
  const int c110 = (int)(hashv((uint32_t)(xi + 1) + z0, (uint32_t)(yi + 1), seed) & 255u);
  const int c001 = (int)(hashv((uint32_t)xi + z1, (uint32_t)yi, seed) & 255u);
  const int c101 = (int)(hashv((uint32_t)(xi + 1) + z1, (uint32_t)yi, seed) & 255u);
  const int c011 = (int)(hashv((uint32_t)xi + z1, (uint32_t)(yi + 1), seed) & 255u);
  const int c111 = (int)(hashv((uint32_t)(xi + 1) + z1, (uint32_t)(yi + 1), seed) & 255u);
  const int x00 = c000 + (((c100 - c000) * fx) >> 14);
  const int x10 = c010 + (((c110 - c010) * fx) >> 14);
  const int x01 = c001 + (((c101 - c001) * fx) >> 14);
  const int x11 = c011 + (((c111 - c011) * fx) >> 14);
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
    const int q = (((lo + 16384) * TH) >> 7) - 128;
    LATT[i] = (int16_t)(q < 0 ? 0 : q > (TH - 1) * 256 ? (TH - 1) * 256 : q);
  }
  EXPT[0] = 65536;
  for (int i = 1; i < 512; i++) EXPT[i] = (int32_t)(((uint32_t)EXPT[i - 1] * 64519u) >> 16);
  for (int i = 0; i <= 4096; i++) TONE[i] = (uint8_t)((190 * isqrt((int64_t)i * 4096)) >> 12);
  for (int i = 0; i <= 1024; i++) {
    const int x = i * 16;
    const int s = isqrt((int64_t)x * 16384);
    LS[i] = (int16_t)(isqrt((int64_t)x * s) >> 2);
  }
  for (int i = 0; i <= 512; i++) LC[i] = (int16_t)(isqrt((int64_t)i * 524288) >> 2);
  for (int i = 0; i < 129; i++) RIM[i] = (int16_t)((i * i * i * i) >> 20);
  for (int i = 0; i < 52; i++) {
    const int m = i * 64 - 1600;
    const int d = m < -260 ? -260 - m : m + 260;
    const int w = 256 - (d * 256) / 1100;
    TWL[i] = (int16_t)(w < 0 ? 0 : w);
  }
  {
    static const int WK[20] = {0, 90, 20, 70, 40, 160, 30, 64, 90, 205, 40, 22, 160, 240, 112, 20, 255, 255, 186, 96};
    for (int i = 0; i < 256; i++) {
      int k = 0;
      while (k + 4 < 20 - 4 && i > WK[k + 4]) k += 4;
      const int i0 = WK[k];
      const int i1 = WK[k + 4];
      const int f = i1 > i0 ? ((i - i0) * 256) / (i1 - i0) : 0;
      WR[i] = (uint8_t)(WK[k + 1] + (((WK[k + 5] - WK[k + 1]) * f) >> 8));
      WG[i] = (uint8_t)(WK[k + 2] + (((WK[k + 6] - WK[k + 2]) * f) >> 8));
      WB[i] = (uint8_t)(WK[k + 3] + (((WK[k + 7] - WK[k + 3]) * f) >> 8));
    }
  }
  {
    static const int PKK[22] = {0, 158, 50, 168, 62, 205, 71, 256, 89, 256, 107, 180, 128, 115, 171, 98, 199, 123, 213, 154, 256, 158};
    for (int i = 0; i < 256; i++) {
      int k = 0;
      while (k + 2 < 22 - 2 && i > PKK[k + 2]) k += 2;
      const int d0 = PKK[k];
      const int d1 = PKK[k + 2];
      PK[i] = (int16_t)(PKK[k + 1] + ((PKK[k + 3] - PKK[k + 1]) * (i - d0)) / (d1 - d0));
    }
  }
  for (int i = 0; i < 256; i++) {
    int v = 256;
    if (i >= 132 && i < 150) v = 256 - ((i - 132) * 100) / 18;
    else if (i >= 150 && i < 200) v = 156;
    else if (i >= 200 && i < 212) v = 156 + ((i - 200) * 100) / 12;
    DIM[i] = (int16_t)v;
  }
  {
    static const int GK[32] = {0, 260, 560, 700, 47, 30, 90, 240, 64, 1500, 1080, 620, 127, 300, 520, 200, 128, 1250, 1050, 830, 191, 460, 470, 330, 192, 2500, 2700, 2950, 255, 3100, 3200, 3300};
    for (int i = 0; i < 256; i++) {
      int k = 0;
      while (k + 4 < 32 - 4 && i > GK[k + 4]) k += 4;
      const int i0 = GK[k];
      const int i1 = GK[k + 4];
      const int f = i1 > i0 && i >= i0 ? ((i - i0) * 256) / (i1 - i0) : 0;
      const int ff = f > 256 ? 256 : f;
      GPR[i] = (int16_t)(GK[k + 1] + (((GK[k + 5] - GK[k + 1]) * ff) >> 8));
      GPG[i] = (int16_t)(GK[k + 2] + (((GK[k + 6] - GK[k + 2]) * ff) >> 8));
      GPB[i] = (int16_t)(GK[k + 3] + (((GK[k + 7] - GK[k + 3]) * ff) >> 8));
    }
  }
  for (int i = 0; i < 256; i++) {
    const int v = ((i - 132) * 256) / 70;
    CC[i] = (uint8_t)(v < 0 ? 0 : v > 248 ? 248 : v);
  }
  {
    static const int LPK[16] = {0, 30, 10, 22, 20, -50, 30, -40, 44, 30, 56, 34, 70, 6, 90, -10};
    for (int r = 0; r < CH; r++) {
      const int la = ((r * 2 + 1) * 32768) / (CH * 2) - 16384;
      const int dg = ((la < 0 ? -la : la) * 360) >> 16;
      int k = 0;
      while (k + 2 < 16 - 2 && dg > LPK[k + 2]) k += 2;
      const int d0 = LPK[k];
      const int d1 = LPK[k + 2];
      LP[r] = (int16_t)(LPK[k + 1] + ((LPK[k + 3] - LPK[k + 1]) * (dg - d0)) / (d1 - d0));
    }
  }
  for (int i = 0; i < 64; i++) {
    const int q = i >= 61 ? 256 : (i * 256) / 61;
    GLT[i] = (int16_t)((((q * q) >> 8) * q) >> 8);
  }
  for (int i = 0; i < 32; i++) {
    const int up = i < 3 ? (i + 1) * 85 : 256;
    const int dn = i < 3 ? 256 : ((31 - i) * (31 - i) * 256) / 841;
    FLT[i] = (int16_t)((up * dn) >> 8);
  }
  for (int i = 0; i < 64; i++) FLG[i] = (int16_t)(EXPT[i * 4 < 511 ? i * 4 : 511] >> 8);
  {
    // lightning in its cloud by its age in steps of 16 ms: three strokes, each sharp to start and fading, Q8
    static const int BLP[9] = {0, 255, 7, 13, 210, 6, 27, 130, 9};
    for (int i = 0; i < 40; i++) {
      int v = 0;
      for (int k = 0; k < 9; k += 3) {
        const int s0 = BLP[k];
        const int n = BLP[k + 2];
        if (i >= s0 && i < s0 + n) {
          const int w = (BLP[k + 1] * (s0 + n - i)) / n;
          if (w > v) v = w;
        }
      }
      BLT[i] = (int16_t)v;
    }
  }
}

// a texel of the 256 by 128 grid holding a point of the sphere (Q14)
static inline int texelOf(int x, int y, int z) {
  const int r = LATT[(z + 16384) >> 3];
  const int row = (r + 128) >> 8;
  const int col = (atan16(y, x) >> 8) & (TW - 1);
  return (row > TH - 1 ? TH - 1 : row) * TW + col;
}

// a soft disc of light on the texture: centre column and row in Q8, the cosine of its latitude (Q14), sigma (Q8 texels), amplitude
static void splat(uint8_t* dst, uint8_t* rk, int uc, int vc, int cl, int sg, int amp, int rank) {
  const int s2 = sg * sg;
  const int reach = (sg * 3) >> 8;
  const int r0 = ((vc + 128) >> 8) - reach - 1;
  const int r1 = ((vc + 128) >> 8) + reach + 1;
  const int clc = cl < 2048 ? 2048 : cl;
  const int cr = ((reach + 1) * 16384) / clc;
  const int c0 = (uc >> 8) - cr - 1;
  const int c1 = (uc >> 8) + cr + 1;
  const int rEnd = r1 > TH - 1 ? TH - 1 : r1;
  for (int r = r0 < 0 ? 0 : r0; r <= rEnd; r++) {
    const int dy = r * 256 - vc;
    for (int cc = c0; cc <= c1; cc++) {
      const int c = cc & (TW - 1);
      const int dx = ((cc * 256 + 128 - uc) * clc) >> 14;
      const int d2 = dx * dx + dy * dy;
      const int q = (int)(((int64_t)(d2 >> 4) * 4096) / (s2 >> 4));
      const int qi = q >> 7;
      if (qi >= 511) continue;
      const int g = EXPT[qi] >> 8;
      const int v = (amp * g) >> 8;
      if (v <= 0) continue;
      const int k = r * TW + c;
      const int s = dst[k] + v;
      dst[k] = (uint8_t)(s > 255 ? 255 : s);
      if (rk && v > 5 && rank > rk[k]) rk[k] = (uint8_t)rank;
    }
  }
}

// a light at a point of the sphere (Q14)
static void lightAt(uint8_t* dst, uint8_t* rk, int x, int y, int z, int sg, int amp, int rank) {
  const int v8 = LATT[(z + 16384) >> 3];
  const int u8 = atan16(y, x);
  const int ri = (v8 + 128) >> 8;
  splat(dst, rk, u8, v8, ROWC[ri > TH - 1 ? TH - 1 : ri], sg, amp, rank);
}

static void buildWorld(uint32_t seed) {
  for (int c = 0; c < TW; c++) {
    const int lo = ((c * 2 + 1) * 65536) / (TW * 2);
    COSL[c] = (int16_t)cos16(lo);
    SINL[c] = (int16_t)sin16(lo);
  }
  for (int r = 0; r < TH; r++) {
    const int la = ((r * 2 + 1) * 32768) / (TH * 2) - 16384;
    ROWS[r] = (int16_t)sin16(la);
    ROWC[r] = (int16_t)cos16(la);
  }
  // the land: four octaves of noise, the sea level set so that about a third of the surface is dry
  uint8_t* ELV = CITY;  // borrowed until the lights are laid
  int32_t hist[256];
  for (int i = 0; i < 256; i++) hist[i] = 0;
  for (int r = 0; r < TH; r++) {
    const int sl = ROWS[r];
    const int cl = ROWC[r];
    for (int c = 0; c < TW; c++) {
      const int px = (cl * COSL[c]) >> 14;
      const int py = (cl * SINL[c]) >> 14;
      int m = (vnoise(px, py, sl, 2, seed + 1) * 150 + vnoise(px, py, sl, 4, seed + 2) * 72 + vnoise(px, py, sl, 9, seed + 3) * 34) >> 8;
      m += ((vnoise(px, py, sl, 19, seed + 4) - 128) * 24) >> 8;
      m = m < 0 ? 0 : m > 255 ? 255 : m;
      ELV[r * TW + c] = (uint8_t)m;
      hist[m] += cl >> 6;
    }
  }
  int32_t tot = 0;
  for (int i = 0; i < 256; i++) tot += hist[i];
  int sea = 255;
  int32_t acc = 0;
  while (sea > 0 && acc + hist[sea] < (tot * 34) / 100) {
    acc += hist[sea];
    sea--;
  }
  // distance to the sea in texels, up to 15, by two chamfer sweeps that wrap round the world
  uint8_t* DIS = TRK;  // borrowed
  for (int k = 0; k < TW * TH; k++) DIS[k] = ELV[k] > sea ? 15 : 0;
  for (int it = 0; it < 2; it++) {
    for (int r = 0; r < TH; r++) {
      for (int c = 0; c < TW; c++) {
        const int k = r * TW + c;
        int d = DIS[k];
        if (d == 0) continue;
        const int l = DIS[r * TW + ((c - 1) & (TW - 1))] + 1;
        if (l < d) d = l;
        if (r > 0) {
          const int u = DIS[k - TW] + 1;
          if (u < d) d = u;
        }
        DIS[k] = (uint8_t)d;
      }
    }
    for (int r = TH - 1; r >= 0; r--) {
      for (int c = TW - 1; c >= 0; c--) {
        const int k = r * TW + c;
        int d = DIS[k];
        if (d == 0) continue;
        const int l = DIS[r * TW + ((c + 1) & (TW - 1))] + 1;
        if (l < d) d = l;
        if (r < TH - 1) {
          const int u = DIS[k + TW] + 1;
          if (u < d) d = u;
        }
        DIS[k] = (uint8_t)d;
      }
    }
  }
  // the ground: sea by depth, land by wetness and height, ice at the poles and on the high ranges
  for (int r = 0; r < TH; r++) {
    const int sl = ROWS[r];
    const int cl = ROWC[r];
    const int dg = ((sl < 0 ? -sl : sl) * 90) >> 14;
    for (int c = 0; c < TW; c++) {
      const int k = r * TW + c;
      const int m = ELV[k];
      int v;
      if (m <= sea) {
        const int d = (sea - m) * 3;
        v = d > 47 ? 47 : d;
        if (dg > 78) v = 200 + ((dg - 78) * 4 > 55 ? 55 : (dg - 78) * 4);
      } else {
        const int px = (cl * COSL[c]) >> 14;
        const int py = (cl * SINL[c]) >> 14;
        const int wet = (vnoise(px, py, sl, 3, seed + 5) * 170 + vnoise(px, py, sl, 7, seed + 6) * 86) >> 8;
        const int coast = DIS[k] < 6 ? (6 - DIS[k]) * 10 : 0;
        int wv = wet + coast - (dg > 18 && dg < 34 ? 30 : 0);
        wv = wv < 0 ? 0 : wv > 255 ? 255 : wv;
        if (m > sea + 52) v = 128 + (wv >> 2);
        else v = 64 + (wv >> 2);
        if (dg > 72 || m > sea + 84) v = 200 + ((dg - 66) > 0 ? (dg - 66) * 2 : 0);
        if (v > 255) v = 255;
      }
      TER[k] = (uint8_t)v;
    }
  }
  // substations at the cities, mostly on the coasts, none on the ice
  nN = 0;
  for (int k = 0; k < 6000 && nN < NMAX; k++) {
    const uint32_t h1 = hashv((uint32_t)k, 101u, seed);
    const uint32_t h2 = hashv((uint32_t)k, 102u, seed);
    const int z = (int)(h1 & 32767u) - 16384;
    if (z > 15000 || z < -15000) continue;
    const int lo = (int)((h1 >> 15) & 65535u);
    const int cz = isqrt((int64_t)268435456 - (int64_t)z * z);
    const int x = (cz * cos16(lo)) >> 14;
    const int y = (cz * sin16(lo)) >> 14;
    const int t = texelOf(x, y, z);
    if (TER[t] < 64 || TER[t] >= 200) continue;
    const int d = DIS[t];
    // people gather where the land is kind: a slow field leaves whole interiors empty and crowds some coasts
    int fe = (vnoise(x, y, z, 3, seed + 7) - 100) * 5;
    fe = fe < 0 ? 0 : fe > 256 ? 256 : fe;
    const uint32_t acp = (uint32_t)(((d <= 2 ? 255 : d <= 5 ? 120 : 50) * fe) >> 8);
    if ((h2 & 255u) >= acp) continue;
    bool ok = true;
    for (int j = 0; j < nN; j++) {
      if (((x * NX[j] + y * NY[j] + z * NZV[j]) >> 14) > 16334) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    NX[nN] = x;
    NY[nN] = y;
    NZV[nN] = z;
    NLO[nN] = lo;
    NPOP[nN] = (int16_t)(30 + (225 * 14) / (14 + nN));
    NPL[nN] = (nN % 6 == 0 || (h2 >> 8) % 11u == 0u) ? 1 : 0;
    NWH[nN] = (h2 >> 16) % 7u == 0u ? 1 : 0;
    NMG[nN] = (uint8_t)(hashv((uint32_t)k, 103u, seed) % 56u);
    DEG[nN] = 0;
    nN++;
  }
  // the lines: a relative neighbourhood graph, short sea crossings allowed, the rest over land
  for (int i = 0; i < nN; i++) {
    for (int j = i + 1; j < nN; j++) {
      const int dij = (NX[i] * NX[j] + NY[i] * NY[j] + NZV[i] * NZV[j]) >> 14;
      if (dij < 15700) continue;  // farther than 17 degrees
      if (DEG[i] >= EMAX || DEG[j] >= EMAX) continue;
      bool rng = true;
      for (int k = 0; k < nN; k++) {
        if (k == i || k == j) continue;
        const int dik = (NX[i] * NX[k] + NY[i] * NY[k] + NZV[i] * NZV[k]) >> 14;
        if (dik <= dij) continue;
        const int djk = (NX[j] * NX[k] + NY[j] * NY[k] + NZV[j] * NZV[k]) >> 14;
        if (djk > dij) {
          rng = false;
          break;
        }
      }
      if (!rng) continue;
      if (dij < 16330) {
        int wet = 0;
        for (int s = 1; s < 4; s++) {
          const int mx = NX[i] * (4 - s) + NX[j] * s;
          const int my = NY[i] * (4 - s) + NY[j] * s;
          const int mz = NZV[i] * (4 - s) + NZV[j] * s;
          int ln = isqrt((int64_t)(mx >> 4) * (mx >> 4) + (int64_t)(my >> 4) * (my >> 4) + (int64_t)(mz >> 4) * (mz >> 4));
          if (!ln) ln = 1;
          const int t = texelOf(((mx >> 4) * 16384) / ln, ((my >> 4) * 16384) / ln, ((mz >> 4) * 16384) / ln);
          if (TER[t] < 64) wet++;
        }
        if (wet > 0) continue;
      }
      ADJ[i * EMAX + DEG[i]] = (uint8_t)j;
      DEG[i]++;
      ADJ[j * EMAX + DEG[j]] = (uint8_t)i;
      DEG[j]++;
    }
  }
  // every island of the grid holds a plant: the largest city of one that has none
  for (int i = 0; i < NMAX; i++) MK[i] = 0;
  for (int i = 0; i < nN; i++) {
    if (MK[i]) continue;
    int qh = 0;
    int qt = 0;
    QQ[qt++] = (uint8_t)i;
    MK[i] = 1;
    int plant = 0;
    int big = i;
    while (qh < qt) {
      const int a = QQ[qh++];
      if (NPL[a]) plant = 1;
      if (NPOP[a] > NPOP[big]) big = a;
      for (int e = 0; e < DEG[a]; e++) {
        const int b = ADJ[a * EMAX + e];
        if (!MK[b]) {
          MK[b] = 1;
          QQ[qt++] = (uint8_t)b;
        }
      }
    }
    if (!plant) NPL[big] = 1;
  }
  // the lights: each city a bright core, its suburbs, the towns strung along its lines, and towns scattered near the coasts
  for (int k = 0; k < TW * TH; k++) {
    CITY[k] = 0;
    TOWN[k] = 0;
    TRK[k] = 0;
  }
  for (int i = 0; i < nN; i++) {
    const int p = NPOP[i];
    lightAt(CITY, nullptr, NX[i], NY[i], NZV[i], 190 + p, 80 + ((p * 175) >> 8), 0);
    lightAt(TOWN, TRK, NX[i], NY[i], NZV[i], 420 + p * 2, 44 + (p >> 3), 20 + (p >> 2));
    const int nsub = p >> 3;
    for (int s = 0; s < nsub; s++) {
      const uint32_t h = hashv((uint32_t)i, (uint32_t)(200 + s), seed);
      const int a = (int)(h & 65535u);
      const int rr = 150 + (int)((h >> 16) & 255u) * (60 + p) / 256;
      const int ex0 = -NY[i];
      const int ey0 = NX[i];
      int el = isqrt((int64_t)ex0 * ex0 + (int64_t)ey0 * ey0);
      if (!el) el = 1;
      const int tx = (ex0 * 16384) / el;
      const int ty = (ey0 * 16384) / el;
      const int bx = (NY[i] * 0 - NZV[i] * ty) >> 14;
      const int by = (NZV[i] * tx) >> 14;
      const int bz = (NX[i] * ty - NY[i] * tx) >> 14;
      const int ca = cos16(a);
      const int sa = sin16(a);
      const int ox = (((tx * ca + bx * sa) >> 14) * rr) >> 14;
      const int oy = (((ty * ca + by * sa) >> 14) * rr) >> 14;
      const int oz = (((bz * sa) >> 14) * rr) >> 14;
      const int qx = NX[i] + ox;
      const int qy = NY[i] + oy;
      const int qz = NZV[i] + oz;
      const int t = texelOf(qx, qy, qz);
      if (TER[t] < 64 || TER[t] >= 200) continue;
      lightAt(TOWN, TRK, qx, qy, qz, 150 + (int)((h >> 24) & 63u), 50 + (int)((h >> 8) & 63u), (int)((h >> 20) & 191u));
    }
  }
  for (int i = 0; i < nN; i++) {
    for (int e = 0; e < DEG[i]; e++) {
      const int j = ADJ[i * EMAX + e];
      if (j < i) continue;
      const int dij = (NX[i] * NX[j] + NY[i] * NY[j] + NZV[i] * NZV[j]) >> 14;
      const int n = 1 + isqrt((int64_t)(16384 - dij) * 32768) / 460;  // a town every 1.6 degrees or so
      for (int s = 1; s < n; s++) {
        const uint32_t h = hashv((uint32_t)(i * 64 + j), (uint32_t)(300 + s), seed);
        if ((h & 3u) == 0u) continue;
        const int mx = (NX[i] * (n - s) + NX[j] * s) / n;
        const int my = (NY[i] * (n - s) + NY[j] * s) / n;
        const int mz = (NZV[i] * (n - s) + NZV[j] * s) / n;
        int ln = isqrt((int64_t)mx * mx + (int64_t)my * my + (int64_t)mz * mz);
        if (!ln) ln = 1;
        const int qx = (mx * 16384) / ln;
        const int qy = (my * 16384) / ln;
        const int qz = (mz * 16384) / ln;
        lightAt(TOWN, TRK, qx, qy, qz, 170 + (int)((h >> 8) & 63u), 34 + (int)((h >> 16) & 63u), 120 + (int)((h >> 24) % 136u));
      }
    }
  }
  for (int k = 0; k < 7000; k++) {
    const uint32_t h1 = hashv((uint32_t)k, 401u, seed);
    const uint32_t h2 = hashv((uint32_t)k, 402u, seed);
    const int z = (int)(h1 & 32767u) - 16384;
    if (z > 15000 || z < -15000) continue;
    const int lo = (int)((h1 >> 15) & 65535u);
    const int cz = isqrt((int64_t)268435456 - (int64_t)z * z);
    const int x = (cz * cos16(lo)) >> 14;
    const int y = (cz * sin16(lo)) >> 14;
    const int t = texelOf(x, y, z);
    if (TER[t] < 64 || TER[t] >= 200) continue;
    const int d = DIS[t];
    int fe = (vnoise(x, y, z, 3, seed + 7) - 90) * 4;
    fe = fe < 0 ? 0 : fe > 256 ? 256 : fe;
    if ((h2 & 255u) >= (uint32_t)(((d <= 3 ? 200 : d <= 7 ? 90 : 30) * fe) >> 8)) continue;
    lightAt(TOWN, TRK, x, y, z, 170 + (int)((h2 >> 8) & 63u), 44 + (int)((h2 >> 16) & 63u), (int)((h2 >> 24) % 150u));
  }
  // the built-up land itself: a dim gold over most of the plains, thickest near the coasts, thin in the uplands and gone on the ice
  for (int r = 0; r < TH; r++) {
    const int sl = ROWS[r];
    const int cl = ROWC[r];
    for (int c = 0; c < TW; c++) {
      const int k = r * TW + c;
      const int tk = TER[k];
      if (tk < 64 || tk >= 200) continue;
      const int px = (cl * COSL[c]) >> 14;
      const int py = (cl * SINL[c]) >> 14;
      int u = (vnoise(px, py, sl, 6, seed + 21) * 160 + vnoise(px, py, sl, 13, seed + 22) * 96) >> 8;
      u += DIS[k] < 8 ? (8 - DIS[k]) * 9 : 0;
      if (tk >= 128) u -= 40;
      u = (u - 120) >> 1;
      if (u <= 0) continue;
      const int v = TOWN[k] + (u > 40 ? 40 : u);
      TOWN[k] = (uint8_t)(v > 255 ? 255 : v);
      TRK[k] = 255;
    }
  }
  // which substation feeds each texel of the coarse grid, and the lights blurred onto it
  for (int r = 0; r < CH; r++) {
    const int la = ((r * 2 + 1) * 32768) / (CH * 2) - 16384;
    const int sl = sin16(la);
    const int cl = cos16(la);
    for (int c = 0; c < CW; c++) {
      const int px = (cl * COSL[c * 2]) >> 14;
      const int py = (cl * SINL[c * 2]) >> 14;
      int best = 255;
      int bd = 16180;  // within 9 degrees
      for (int i = 0; i < nN; i++) {
        const int d = (px * NX[i] + py * NY[i] + sl * NZV[i]) >> 14;
        if (d > bd) {
          bd = d;
          best = i;
        }
      }
      REG[r * CW + c] = (uint8_t)best;
      const int k = r * 2 * TW + c * 2;
      const int s = CITY[k] + CITY[k + 1] + CITY[k + TW] + CITY[k + TW + 1] + TOWN[k] + TOWN[k + 1] + TOWN[k + TW] + TOWN[k + TW + 1];
      CLD[r * CW + c] = (uint8_t)(s >> 3);
    }
  }
  // four passes of a three by three box, back and forth between the second cloud field and the glow
  for (int it = 0; it < 4; it++) {
    const uint8_t* src = it == 0 ? CLD : it == 2 ? GLW : CLD + CW * CH;
    for (int r = 0; r < CH; r++) {
      for (int c = 0; c < CW; c++) {
        int s = 0;
        for (int dr = -1; dr <= 1; dr++) {
          const int rr = r + dr < 0 ? 0 : r + dr > CH - 1 ? CH - 1 : r + dr;
          for (int dc = -1; dc <= 1; dc++) s += src[rr * CW + ((c + dc) & (CW - 1))];
        }
        const int v = (s * 57) >> 9;
        if (it == 0 || it == 2) CLD[CW * CH + r * CW + c] = (uint8_t)v;
        else GLW[r * CW + c] = (uint8_t)v;
      }
    }
  }
  // the night light as the panel reads it: the cities and the towns their rank lets through, in one texture, softened by a
  // [1 2 1] pass each way so that no lit place is narrower than two texels and a town is a smudge, never a lone LED
  for (int k = 0; k < TW * TH; k++) {
    int gt = (TRK[k] - 70) * 6;
    gt = gt < 0 ? 0 : gt > 256 ? 256 : gt;
    const int v = CITY[k] + ((TOWN[k] * gt) >> 8);
    TOWN[k] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int r = 0; r < TH; r++) {
    for (int c = 0; c < TW; c++) {
      const int k = r * TW + c;
      CITY[k] = (uint8_t)((TOWN[r * TW + ((c - 1) & (TW - 1))] + TOWN[k] * 2 + TOWN[r * TW + ((c + 1) & (TW - 1))] + 2) >> 2);
    }
  }
  for (int r = 0; r < TH; r++) {
    const int ru = r > 0 ? r - 1 : 0;
    const int rd = r < TH - 1 ? r + 1 : TH - 1;
    for (int c = 0; c < TW; c++) TOWN[r * TW + c] = (uint8_t)((CITY[ru * TW + c] + CITY[r * TW + c] * 2 + CITY[rd * TW + c] + 2) >> 2);
  }
  memcpy(CITY, TOWN, (size_t)TW * TH);
  // two cloud fields, stretched along the parallels, on the row's climate
  for (int r = 0; r < CH; r++) {
    const int la = ((r * 2 + 1) * 32768) / (CH * 2) - 16384;
    const int sl = sin16(la);
    const int cl = cos16(la);
    for (int c = 0; c < CW; c++) {
      const int px = (cl * COSL[c * 2]) >> 14;
      const int py = (cl * SINL[c * 2]) >> 14;
      for (int l = 0; l < 2; l++) {
        const uint32_t s = seed + 40 + l * 16;
        int n = vnoise(px, py, sl * 2, 3, s) * 112 + vnoise(px, py, sl * 2, 6, s + 1) * 74 + vnoise(px, py, sl * 2, 13, s + 2) * 44 + vnoise(px, py, sl * 2, 26, s + 3) * 26;
        n >>= 8;
        n = 128 + (((n - 128) * 320) >> 8) + LP[r];
        CLD[(l * CH + r) * CW + c] = (uint8_t)(n < 0 ? 0 : n > 255 ? 255 : n);
      }
    }
  }
}

// state
static bool first = true;
static uint32_t tr = 0u;
static uint32_t tms = 0u;
static uint32_t seedv = 0u;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static int32_t spq = 0, yq = 0;
static int32_t wq[3];
static int32_t lyB[2], lyO[2], lyN[2], lyV[2];
static uint8_t ns[NMAX];      // 0 live, 1 tripping, 2 dark, 3 striking
static int32_t tm[NMAX];      // time left in a state, ms
static int32_t ag[NMAX];      // time since the lamps struck, ms
static int32_t nb[NMAX];      // how much of a substation's light is on, Q8
static int32_t fl[NMAX];      // time since its flash, ms, or -1
static int32_t exl[NMAX];     // load shoved onto it by fallen neighbours, Q8, easing off as the operators reroute
static int32_t sgv[NMAX];     // how far its voltage sags under the load, Q8
static int32_t ht[NMAX];      // the heat in its lines from running over the limit
static int32_t nh[NMAX];      // its hour, 1/65536 of a turn from noon
static int32_t nv[NMAX * 3];  // its position this frame
static uint32_t nextF = 0u;
// lightning: the substation it strikes near, its age, its strength, how far off the substation, 1/16 LED
static int32_t bn[NBOLT], bt[NBOLT], ba[NBOLT], bxo[NBOLT], byo[NBOLT];
static uint32_t nextL = 0u;
static int so = 0;
static int spin = 0, cy16 = CY16, sbv = 0, cbv = 0, hav = 0;
static int S[3];
static int HV[3];  // halfway between the Sun and the probe, for the glint
static int lw[2], lo[2];
static int par = 0;
static bool full = true;

void setup() {
  if (!NZ) NZ = (int16_t*)PFMem::alloc((size_t)(NZN + NLAT) * sizeof(int16_t));
  if (!CITY) CITY = (uint8_t*)PFMem::alloc((size_t)TW * TH * 4 + (size_t)CW * CH * 4 + (size_t)W * H * 6);
  if (!NZ || !CITY) return;
  LATT = NZ + NZN;
  TOWN = CITY + TW * TH;
  TRK = CITY + TW * TH * 2;
  TER = CITY + TW * TH * 3;
  REG = CITY + TW * TH * 4;
  GLW = REG + CW * CH;
  CLD = REG + CW * CH * 2;
  HOLD = REG + CW * CH * 4;
  FB = HOLD + W * H * 3;
  if (!tables) {
    buildTables();
    tables = true;
  }
  first = true;
  tr = 0u;
  tms = 0u;
  k1s = k2s = k3s = k4s = 0;
  spq = yq = 0;
  for (int i = 0; i < 3; i++) wq[i] = 0;
  for (int l = 0; l < 2; l++) lyB[l] = lyO[l] = lyN[l] = lyV[l] = lw[l] = lo[l] = 0;
  for (int i = 0; i < NMAX; i++) {
    ns[i] = 0;
    tm[i] = ag[i] = nb[i] = exl[i] = sgv[i] = ht[i] = nh[i] = 0;
    fl[i] = -1;
    nv[i * 3] = nv[i * 3 + 1] = nv[i * 3 + 2] = 0;
  }
  nextF = 0u;
  for (int k = 0; k < NBOLT; k++) bn[k] = -1, bt[k] = ba[k] = bxo[k] = byo[k] = 0;
  nextL = 0u;
  so = 0;
  spin = 0;
  cy16 = CY16;
  sbv = cbv = hav = 0;
  S[0] = S[1] = S[2] = 0;
  HV[0] = HV[1] = HV[2] = 0;
  par = 0;
  full = true;
  for (int i = 0; i < W * H * 3; i++) HOLD[i] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = rnd() & 0xffffu;
  buildWorld(seedv);
  built = true;
}

static inline void cloudLayer(int l) {
  const uint32_t n = (uint32_t)lyN[l];
  lyO[l] = (int32_t)(hashv(n, (uint32_t)(50 + l), seedv) & 65535u);
  lyV[l] = ((int32_t)(hashv(n, (uint32_t)(60 + l), seedv) & 255u) - 128) * 16;
}

// the substations cut off from every live plant start to fall
static void island(uint32_t t) {
  for (int i = 0; i < NMAX; i++) MK[i] = 0;
  int qh = 0;
  int qt = 0;
  for (int i = 0; i < nN; i++) {
    if (NPL[i] && (ns[i] == 0 || ns[i] == 3)) {
      MK[i] = 1;
      QQ[qt++] = (uint8_t)i;
    }
  }
  while (qh < qt) {
    const int a = QQ[qh++];
    for (int e = 0; e < DEG[a]; e++) {
      const int b = ADJ[a * EMAX + e];
      if (!MK[b] && (ns[b] == 0 || ns[b] == 3)) {
        MK[b] = 1;
        QQ[qt++] = (uint8_t)b;
      }
    }
  }
  for (int i = 0; i < nN; i++) {
    if (!MK[i] && (ns[i] == 0 || ns[i] == 3)) {
      ns[i] = 1;
      tm[i] = 150 + (int32_t)(hashv((uint32_t)i, t, seedv) % 450u);
    }
  }
}

// a bolt near substation i, in a free slot or the oldest
static void bolt(int i, int a, int ox, int oy) {
  int k = 0;
  for (int j = 1; j < NBOLT; j++) {
    if (bn[k] < 0) break;
    if (bn[j] < 0 || bt[j] > bt[k]) k = j;
  }
  bn[k] = i;
  bt[k] = 0;
  ba[k] = a;
  bxo[k] = ox;
  byo[k] = oy;
}

// the cloud cover over a point of the ground, Q8, from the nearest texels of the two layers
static int cloudAt(int L, int nz) {
  int cvr = (LATT[(nz + 16384) >> 3] >> 1) - 64;
  if (cvr < 0) cvr = 0;
  const int cj = cvr >> 8;
  const int a0 = ((((L + lo[0]) >> 1) - 128) & 32767) >> 8;
  const int b0 = ((((L + lo[1]) >> 1) - 128) & 32767) >> 8;
  const int cn = (CLD[cj * CW + a0] * lw[0] + CLD[CW * CH + cj * CW + b0] * lw[1]) >> 8;
  const int ci = cn + so;
  return CC[ci < 0 ? 0 : ci > 255 ? 255 : ci];
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &stormsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &phaseK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &seasonK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &viewK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !NZ || !CITY) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(stormsK * 4096.0f);
  const int t2 = PFMath::ifloor(phaseK * 1024.0f);
  const int t3 = PFMath::ifloor(seasonK * 4096.0f);
  const int t4 = PFMath::ifloor(viewK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    spq = (int32_t)((hashv(1u, 7u, seedv) & 65535u) << 10);
    yq = 16384 << 10;
    for (int i = 0; i < 3; i++) wq[i] = WQ0[i] << 10;
    lyB[0] = (int32_t)(t - 12000u);
    lyB[1] = (int32_t)(t - 35000u);
    lyN[0] = 0;
    lyN[1] = 1;
    cloudLayer(0);
    cloudLayer(1);
    for (int i = 0; i < nN; i++) {
      ns[i] = 0;
      ag[i] = 60000;
      nb[i] = 256;
      fl[i] = -1;
      exl[i] = 0;
    }
    nextF = t + 4000u + (hashv(2u, 7u, seedv) % 4000u);
    for (int k = 0; k < NBOLT; k++) bn[k] = -1;
    nextL = t + 1500u;
  } else {
    par = par == 2 ? 0 : par + 1;
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  spq = (spq + ms * (67108864 / DAY)) & 67108863;
  yq = (yq + ms * (67108864 / YEAR)) & 67108863;
  for (int i = 0; i < 3; i++) wq[i] = (wq[i] + ms * (67108864 / WP[i])) & 67108863;
  spin = spq >> 10;
  // the probe: View sets its latitude, and it sways; the planet's centre sways 2 LEDs up and down
  const int beta = 3641 + ((k4s * 10012) >> 12) + ((sin16(wq[0] >> 10) * 1274) >> 14);
  sbv = sin16(beta);
  cbv = cos16(beta);
  cy16 = CY16 + ((sin16(wq[1] >> 10) * 32) >> 14);
  // the Sun: Phase sets its angle round from the probe; Season and the year set its latitude
  const int ha = 12743 + ((k2s * 4096) >> 10) + ((sin16(wq[2] >> 10) * 1092) >> 14);
  hav = ha;
  const int dl = ((k3s * 6918) >> 12) + ((sin16(yq >> 10) * 1820) >> 14);
  const int sd = sin16(dl);
  const int cd = cos16(dl);
  S[0] = (cd * cos16(ha)) >> 14;
  S[1] = -((cd * sin16(ha)) >> 14);
  S[2] = sd;
  {
    const int hx = S[0] + cbv;
    const int hy = S[1];
    const int hz = S[2] + sbv;
    int hl = isqrt((int64_t)hx * hx + (int64_t)hy * hy + (int64_t)hz * hz);
    if (!hl) hl = 1;
    HV[0] = (hx * 16384) / hl;
    HV[1] = (hy * 16384) / hl;
    HV[2] = (hz * 16384) / hl;
  }
  // clouds: two layers a half life apart, each drifting its own way over the ground
  for (int l = 0; l < 2; l++) {
    if ((int32_t)(t - (uint32_t)lyB[l]) >= CP) {
      lyB[l] = (int32_t)((uint32_t)lyB[l] + (uint32_t)CP);
      lyN[l] += 2;
      cloudLayer(l);
    }
    const int age = (int32_t)(t - (uint32_t)lyB[l]);
    lw[l] = age < CP / 2 ? (age * 512) / CP : ((CP - age) * 512) / CP;
    lo[l] = (lyO[l] + (((age >> 6) * lyV[l]) >> 8)) & 65535;
  }

  // the grid: where each substation is, its hour and its load against its limit
  const int cs = cos16(spin);
  const int ss = sin16(spin);
  const int g = 256;  // the demand at the peak, Q8 of a substation's base load
  const int mg = 280; // the limit before a substation's own margin
  so = (k1s * 140) >> 12;  // the storms thicken the cloud
  bool changed = false;
  for (int i = 0; i < nN; i++) {
    const int x = (NX[i] * cs - NY[i] * ss) >> 14;
    const int y = (NX[i] * ss + NY[i] * cs) >> 14;
    nv[i * 3] = x;
    nv[i * 3 + 1] = y;
    nv[i * 3 + 2] = NZV[i];
    nh[i] = (NLO[i] + spin + ha) & 65535;
    if (fl[i] >= 0) {
      fl[i] += ms;
      if (fl[i] >= 512) fl[i] = -1;
    }
    const int s = ns[i];
    if (s == 0) {
      ag[i] = ag[i] + ms > 60000 ? 60000 : ag[i] + ms;
      nb[i] = 256;
      exl[i] -= (exl[i] * ms) >> 15;
      const int ld = ((NPOP[i] * PK[nh[i] >> 8] * g) >> 16) + (exl[i] >> 8);
      const int cap = (NPOP[i] * (mg + NMG[i])) >> 8;
      const int u = (ld * 256) / cap;
      sgv[i] = u > 170 ? ((u - 170) * 2 > 200 ? 200 : (u - 170) * 2) : 0;
      if (u > 256) ht[i] += (u - 256) * ms;
      else ht[i] -= (ht[i] * ms) >> 12;
      if (ht[i] > 120000) {
        ns[i] = 1;
        tm[i] = 120 + (int32_t)(hashv((uint32_t)i, t, seedv + 1u) % 300u);
        ht[i] = 0;
      }
    } else if (s == 1) {
      tm[i] -= ms;
      if (tm[i] <= 0) {
        ns[i] = 2;
        fl[i] = 0;
        // the operators need a while to isolate the fault before they try it again
        tm[i] = 6000 + (int32_t)(hashv((uint32_t)i, t, seedv + 2u) % 5000u);
        changed = true;
        // its load goes to its live neighbours, three quarters of it shared among them
        int live = 0;
        for (int e = 0; e < DEG[i]; e++)
          if (ns[ADJ[i * EMAX + e]] == 0) live++;
        if (live > 0) {
          const int ld = ((NPOP[i] * PK[nh[i] >> 8] * g) >> 16) + (exl[i] >> 8);
          const int sh = ((ld * 3) >> 2) / live;
          for (int e = 0; e < DEG[i]; e++) {
            const int b = ADJ[i * EMAX + e];
            if (ns[b] == 0) exl[b] += sh << 8;
          }
        }
        exl[i] = 0;
      }
    } else if (s == 2) {
      // a dark substation is closed again from a live neighbour, or from its own plant; the lamps strike a second and a half later
      tm[i] -= ms;
      if (tm[i] <= 0) {
        bool ok = NPL[i] == 1;
        for (int e = 0; e < DEG[i] && !ok; e++) {
          const int b = ns[ADJ[i * EMAX + e]];
          if (b == 0 || b == 3) ok = true;
        }
        if (ok) {
          ns[i] = 3;
          tm[i] = 1500;
        } else tm[i] = 400;
      }
    } else if (s == 3) {
      tm[i] -= ms;
      if (tm[i] <= 0) {
        ns[i] = 0;
        ag[i] = 0;
      }
    }
    if (ns[i] != 0) {
      nb[i] -= (ms * 256) / 140;
      if (nb[i] < 0) nb[i] = 0;
    }
  }
  if (changed) island(t);
  // a fault: now and then a line goes down under a substation in the evening, more often the stormier the weather
  if ((int32_t)(t - nextF) >= 0) {
    const int M = k1s >= 0 ? 20000 - ((k1s * 5) >> 1) : 20000 - k1s * 7;  // storms bring the lines down
    int hit = -1;
    for (int k = 0; k < 16 && hit < 0; k++) {
      const int i = (int)(rnd() % (uint32_t)nN);
      if (ns[i] != 0) continue;
      const int z = (nv[i * 3] * cbv + NZV[i] * sbv) >> 14;
      if (z < 2000) continue;
      if (PK[nh[i] >> 8] < 200) continue;
      hit = i;
    }
    if (hit >= 0) {
      // the bolt comes down on the line, and the substation trips a stroke later
      bolt(hit, 256, 0, 0);
      ns[hit] = 1;
      tm[hit] = 300;
      nextF = t + (uint32_t)(M >> 1) + (rnd() % (uint32_t)M);
    } else nextF = t + 2500u;
  }
  // lightning: the bolts age, and now and then a storm cell flashes over a town on the night side
  for (int k = 0; k < NBOLT; k++) {
    if (bn[k] < 0) continue;
    bt[k] += ms;
    if (bt[k] >= 640) bn[k] = -1;
  }
  if ((int32_t)(t - nextL) >= 0) {
    const int ML = 2600 - ((k1s * 1400) >> 12);
    nextL = t + (uint32_t)(ML >> 1) + (rnd() % (uint32_t)ML);
    for (int k = 0; k < 6; k++) {
      const int i = (int)(rnd() % (uint32_t)nN);
      const int vx = nv[i * 3];
      const int vy = nv[i * 3 + 1];
      if (((vx * cbv + NZV[i] * sbv) >> 14) < 1000) continue;
      if (((vx * S[0] + vy * S[1] + NZV[i] * S[2]) >> 14) > -600) continue;
      if (cloudAt(NLO[i], NZV[i]) < 160) continue;
      const int a = 150 + (int)(rnd() & 105u);
      const int ox = (int)(rnd() & 127u) - 64;
      const int oy = (int)(rnd() & 127u) - 64;
      bolt(i, a, ox, oy);
      break;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !NZ || !CITY) {
    PFCanvas::present();
    return;
  }
  const int S0 = S[0];
  const int S1 = S[1];
  const int S2 = S[2];
  const int sb = sbv;
  const int cb = cbv;
  const int ha = hav;
  const int lw0 = lw[0];
  const int lw1 = lw[1];
  const int lo0 = lo[0];
  const int lo1 = lo[1];
  const int H0 = HV[0];
  const int H1 = HV[1];
  const int H2 = HV[2];
  const int R2 = R16 * R16;
  const int top = ((cy16 - R16 - 48) >> 4) < 0 ? 0 : (cy16 - R16 - 48) >> 4;
  const int bot = ((cy16 + R16 + 48) >> 4) > H - 1 ? H - 1 : (cy16 + R16 + 48) >> 4;
  for (int y = top; y <= bot; y++) {
    const int dy16 = y * 16 + 8 - cy16;
    const int Y = -((dy16 * 16384) / R16);
    const int yy = dy16 * dy16;
    for (int x = 0; x < W; x++) {
      const int dx16 = x * 16 + 8 - CX16;
      const int d2 = dx16 * dx16 + yy;
      const int fi = (y * W + x) * 3;
      // how much of the LED the disc covers, Q8
      int cov = d2 >= R2 + R16 * 16 ? 0 : 256;
      if (cov > 0 && d2 > R2 - R16 * 16) {
        const int c16 = (R2 - d2) / (2 * R16) + 8;
        cov = c16 <= 0 ? 0 : c16 >= 16 ? 256 : c16 * 16;
      }
      if (cov == 0) {
        HOLD[fi] = 0;
        HOLD[fi + 1] = 0;
        HOLD[fi + 2] = 0;
        continue;
      }
      if (!full && (x + 2 * y + par) % 3 != 0) continue;
      const int X = (dx16 * 16384) / R16;
      int r2 = (X * X + Y * Y) >> 16;
      if (r2 > 4096) r2 = 4096;
      const int Z = NZ[r2];
      // the normal in the world's frame that does not turn: x toward the probe's meridian, z north
      const int nx = (Z * cb - Y * sb) >> 14;
      const int ny = X;
      int nz = (Y * cb + Z * sb) >> 14;
      if (nz > 16384) nz = 16384;
      else if (nz < -16384) nz = -16384;
      const int e = (nx * S0 + ny * S1 + nz * S2) >> 14;  // the Sun's height
      const int lb = atan16(ny, nx);
      const int L = (lb - spin) & 65535;  // the longitude on the ground
      const int vr = LATT[(nz + 16384) >> 3];
      // the fine texel
      const int uu = (L - 128) & 65535;
      const int i0 = uu >> 8;
      const int fu = uu & 255;
      const int i1 = (i0 + 1) & (TW - 1);
      const int j0 = vr >> 8;
      const int fv = vr & 255;
      const int j1 = j0 + 1 > TH - 1 ? TH - 1 : j0 + 1;
      // the coarse texel, for clouds, feeders and glow
      const int cu = ((L >> 1) - 128) & 32767;
      const int ci0 = cu >> 8;
      const int cfu = cu & 255;
      const int ci1 = (ci0 + 1) & (CW - 1);
      int cvr = (vr >> 1) - 64;
      if (cvr < 0) cvr = 0;
      const int cj0 = cvr >> 8;
      const int cfv = cvr & 255;
      const int cj1 = cj0 + 1 > CH - 1 ? CH - 1 : cj0 + 1;
      // cloud: the two layers, each moved by its own drift
      int cl;
      int cn;
      {
        const int a = ((L + lo0) >> 1) - 128;
        const int au = a & 32767;
        const int a0 = au >> 8;
        const int af = au & 255;
        const int a1 = (a0 + 1) & (CW - 1);
        const int p0 = CLD[cj0 * CW + a0] + (((CLD[cj0 * CW + a1] - CLD[cj0 * CW + a0]) * af) >> 8);
        const int p1 = CLD[cj1 * CW + a0] + (((CLD[cj1 * CW + a1] - CLD[cj1 * CW + a0]) * af) >> 8);
        const int c0 = p0 + (((p1 - p0) * cfv) >> 8);
        const int bq = ((L + lo1) >> 1) - 128;
        const int bu = bq & 32767;
        const int b0 = bu >> 8;
        const int bf = bu & 255;
        const int b1 = (b0 + 1) & (CW - 1);
        const int o = CW * CH;
        const int q0 = CLD[o + cj0 * CW + b0] + (((CLD[o + cj0 * CW + b1] - CLD[o + cj0 * CW + b0]) * bf) >> 8);
        const int q1 = CLD[o + cj1 * CW + b0] + (((CLD[o + cj1 * CW + b1] - CLD[o + cj1 * CW + b0]) * bf) >> 8);
        const int c1 = q0 + (((q1 - q0) * cfv) >> 8);
        cn = (c0 * lw0 + c1 * lw1) >> 8;
        const int ci = cn + so;
        cl = CC[ci < 0 ? 0 : ci > 255 ? 255 : ci];
      }
      int r = 0;
      int g = 0;
      int b = 0;
      // day: the ground and the cloud in sunlight, softened over a degree at the terminator
      if (e > -400) {
        const int mu = e + 300 > 16383 ? 16383 : e + 300 < 0 ? 0 : e + 300;
        const int dl = LS[mu >> 4];
        const int dc = LC[mu >> 5];
        const int tk = TER[j0 * TW + i0];
        const int lr = GPR[tk];
        const int lg = GPG[tk];
        const int lbb = GPB[tk];
        // the cloud tops by the depth of the cloud: towers brightest, thin decks grey, lit flatter than the ground
        const int cw = 3100 + cn * 7;
        const int ic = 256 - cl;
        int vr2 = (((lr * dl) >> 12) * ic + ((cw * dc) >> 12) * cl) >> 8;
        int vg2 = (((lg * dl) >> 12) * ic + (((cw + 50) * dc) >> 12) * cl) >> 8;
        int vb2 = (((lbb * dl) >> 12) * ic + (((cw + 110) * dc) >> 12) * cl) >> 8;
        // the Sun's glint on open water, gone under cloud
        if (tk < 48 && cl < 200) {
          const int nh = (nx * H0 + ny * H1 + nz * H2) >> 14;
          if (nh > 15400) {
            const int gi = (nh - 15400) >> 4;
            const int gg = (GLT[gi > 63 ? 63 : gi] * (256 - cl)) >> 8;
            vr2 += (gg * 2900) >> 8;
            vg2 += (gg * 2700) >> 8;
            vb2 += (gg * 2300) >> 8;
          }
        }
        // the air over the day side, a blue veil thickening toward the limb
        const int rim = RIM[(16384 - Z) >> 7];
        vr2 += (dl * (10 + rim)) >> 11;
        vg2 += (dl * (24 + rim * 2)) >> 11;
        vb2 += (dl * (56 + rim * 4)) >> 11;
        r = TONE[vr2 > 4096 ? 4096 : vr2];
        g = TONE[vg2 > 4096 ? 4096 : vg2];
        b = TONE[vb2 > 4096 ? 4096 : vb2];
      }
      // the line of sunsets, on the cloud tops most of all
      if (e > -1600 && e < 1600) {
        const int tw = TWL[(e + 1600) >> 6];
        const int k = (tw * (14 + (cl >> 2) + (RIM[(16384 - Z) >> 7] >> 1))) >> 8;
        r += (k * 230) >> 8;
        g += (k * 80) >> 8;
        b += (k * 60) >> 8;
      }
      // night: the lamps, struck when the Sun is a degree or two down
      const int eon = -250 - (int)(hashv((uint32_t)i0, (uint32_t)j0, 77u) & 511u);
      if (e < eon) {
        // the limb thins the light, and the last few LEDs lose it: the towns and the cloud there crowd into a line
        int32_t lf = Z >> 5;
        if (lf > 256) lf = 256;
        lf = (lf * lf) >> 8;
        lf += lf >> 3;
        const int rg = REG[cj0 * CW + ci0];
        if (rg != 255 && nb[rg] > 0) {
          const int k00 = j0 * TW + i0;
          const int k01 = j0 * TW + i1;
          const int k10 = j1 * TW + i0;
          const int k11 = j1 * TW + i1;
          const int c0 = CITY[k00] + (((CITY[k01] - CITY[k00]) * fu) >> 8);
          const int c1 = CITY[k10] + (((CITY[k11] - CITY[k10]) * fu) >> 8);
          const int lt = c0 + (((c1 - c0) * fv) >> 8);
          if (lt > 0) {
            int ae = ((eon - e) * 3) >> 6;
            const int an = ag[rg] >> 5;
            if (an < ae) ae = an;
            // a sagging voltage keeps the lamps dim and red
            const int sg = sgv[rg];
            const int capv = sg > 0 ? 255 - sg : 255;
            if (ae > capv) ae = capv;
            const int hr = (lb + ha) & 65535;
            int v = (lt * (nb[rg] - ((nb[rg] * sg * 3) >> 10))) >> 8;
            v = (v * DIM[hr >> 8]) >> 8;
            v = (v * (256 - ((cl * 3) >> 2))) >> 8;
            v = (v * lf) >> 8;
            if (NWH[rg]) {
              r += (v * 230) >> 8;
              g += (v * 214) >> 8;
              b += (v * 168) >> 8;
            } else {
              r += (v * WR[ae]) >> 8;
              g += (v * WG[ae]) >> 8;
              b += (v * WB[ae]) >> 8;
            }
          }
        }
        // cloud lit from below by the towns under it
        if (cl > 0 && rg != 255) {
          const int g0 = GLW[cj0 * CW + ci0] + (((GLW[cj0 * CW + ci1] - GLW[cj0 * CW + ci0]) * cfu) >> 8);
          const int g1 = GLW[cj1 * CW + ci0] + (((GLW[cj1 * CW + ci1] - GLW[cj1 * CW + ci0]) * cfu) >> 8);
          const int gl = ((((g0 + (((g1 - g0) * cfv) >> 8)) * cl * nb[rg]) >> 14) * lf) >> 8;
          r += (gl * 170) >> 8;
          g += (gl * 74) >> 8;
          b += (gl * 26) >> 8;
        }
      }
      // the night side's air at the limb, faintly lit by the towns beneath it
      if (e < 400) {
        const int rim = RIM[(16384 - Z) >> 7];
        if (rim > 0) {
          const int g0 = GLW[cj0 * CW + ci0] + (((GLW[cj0 * CW + ci1] - GLW[cj0 * CW + ci0]) * cfu) >> 8);
          const int g1 = GLW[cj1 * CW + ci0] + (((GLW[cj1 * CW + ci1] - GLW[cj1 * CW + ci0]) * cfu) >> 8);
          const int gl = g0 + (((g1 - g0) * cfv) >> 8);
          const int k = (((((rim * rim) >> 8) * rim) >> 8) * 76) >> 8;
          const int kg = (rim * gl) >> 9;
          r += ((k * 90) >> 8) + ((kg * 200) >> 8);
          g += ((k * 96) >> 8) + ((kg * 110) >> 8);
          b += ((k * 150) >> 8) + ((kg * 40) >> 8);
        }
      }
      if (cov < 256) {
        r = (r * cov) >> 8;
        g = (g * cov) >> 8;
        b = (b * cov) >> 8;
      }
      HOLD[fi] = (uint8_t)(r > 255 ? 255 : r);
      HOLD[fi + 1] = (uint8_t)(g > 255 ? 255 : g);
      HOLD[fi + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  full = false;
  for (int i = 0; i < W * H * 3; i++) FB[i] = HOLD[i];
  // the flashes of substations as they trip
  for (int i = 0; i < nN; i++) {
    const int f = fl[i];
    if (f < 0) continue;
    const int vx = nv[i * 3];
    const int vy = nv[i * 3 + 1];
    const int vz = nv[i * 3 + 2];
    const int zz = (vx * cb + vz * sb) >> 14;
    if (zz < 0) continue;
    const int sx = CX16 + ((vy * R16) >> 14);
    const int sy = cy16 - ((((vz * cb - vx * sb) >> 14) * R16) >> 14);
    const int amp = FLT[f >> 4];
    const int x0 = (sx >> 4) - 3;
    const int y0 = (sy >> 4) - 3;
    for (int yy = y0; yy <= y0 + 6; yy++) {
      if (yy < 0 || yy >= H) continue;
      const int dy = yy * 16 + 8 - sy;
      for (int xx = x0; xx <= x0 + 6; xx++) {
        if (xx < 0 || xx >= W) continue;
        const int dx = xx * 16 + 8 - sx;
        const int q = (dx * dx + dy * dy) >> 6;
        if (q >= 64) continue;
        const int v = (FLG[q] * amp) >> 8;
        const int fi = (yy * W + xx) * 3;
        const int r = FB[fi] + ((v * 170) >> 8);
        const int g = FB[fi + 1] + ((v * 235) >> 8);
        const int b = FB[fi + 2] + ((v * 255) >> 8);
        FB[fi] = (uint8_t)(r > 255 ? 255 : r);
        FB[fi + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[fi + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  // lightning, lighting its cloud from inside
  for (int k = 0; k < NBOLT; k++) {
    const int i = bn[k];
    if (i < 0) continue;
    const int vx = nv[i * 3];
    const int vy = nv[i * 3 + 1];
    const int vz = nv[i * 3 + 2];
    const int zz = (vx * cb + vz * sb) >> 14;
    if (zz < 0) continue;
    const int sx = CX16 + ((vy * R16) >> 14) + bxo[k];
    const int sy = cy16 - ((((vz * cb - vx * sb) >> 14) * R16) >> 14) + byo[k];
    const int amp = (BLT[bt[k] >> 4] * ba[k]) >> 8;
    if (amp == 0) continue;
    const int x0 = (sx >> 4) - 3;
    const int y0 = (sy >> 4) - 3;
    for (int yy = y0; yy <= y0 + 6; yy++) {
      if (yy < 0 || yy >= H) continue;
      const int dy = yy * 16 + 8 - sy;
      for (int xx = x0; xx <= x0 + 6; xx++) {
        if (xx < 0 || xx >= W) continue;
        const int dx = xx * 16 + 8 - sx;
        const int q = (dx * dx + dy * dy) >> 6;
        if (q >= 64) continue;
        const int v = (FLG[q] * amp) >> 8;
        const int fi = (yy * W + xx) * 3;
        const int r = FB[fi] + ((v * 190) >> 8);
        const int g = FB[fi + 1] + ((v * 200) >> 8);
        const int b = FB[fi + 2] + ((v * 360) >> 8);
        FB[fi] = (uint8_t)(r > 255 ? 255 : r);
        FB[fi + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[fi + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int fi = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[fi], FB[fi + 1], FB[fi + 2]);
    }
  }
  PFCanvas::present();
}

}  // namespace EveningPeak
