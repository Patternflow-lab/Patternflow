// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dichotomy
// Author:  patternflow-lab
// Lineage: the false-colour composites the VIRTIS instrument on Venus Express made of the south pole from the top of its orbit in April 2006, the day side in reflected sunlight and the night side in the 1.7 micron heat that leaks through the clouds, and the polar dipole inside its cold collar that Pioneer Venus found in 1979 and VIRTIS followed (from memory, not checked); the wind is the cloud-top profile, near 100 m/s out to 50 degrees and falling to the pole, so the air goes round in about four days at the equator and nearer three at high latitude, and the spiral is that wind summed over the time the cloud takes to drift to the pole, sped up so one turn at the equator is 64 seconds and the drift to the pole 112; the collar, the eye and the clear lane at mid latitude are scaled by the same wind, which is this pattern's guess and not a measurement; day brightness rises with optical depth and saturates, night brightness is exp(-tau/mu), the thin oxygen airglow brightens the night limb as 1/mu; the two layers the real pictures show (ultraviolet markings near 70 km, infrared holes near 50 km) are folded into one sheet; the cloud front after the discontinuity Akatsuki saw at the equator (Peralta and others, 2020, from memory), drawn here out to 63 degrees and wound by the wind so it can be seen from over the pole; original, pattern round 410
// Twin:    incoming/pattern-study/patterns/dichotomy.js (the JavaScript is the source of truth)
//
// The device's copy of Dichotomy, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// arc tangent, the globe's height by radius, latitude by its sine and by the
// distance to the axis, the winding the wind has summed by each latitude, the
// two lights by the Sun's height, the eye and its collar. The cloud is a belt
// of 64 rows, each row one latitude's worth: one sheet of 256 columns with
// the broad cloud and the small cloud summed, and the broad cloud alone at 64
// columns. Every 1.8 seconds one new row is written at the equator from a few
// waves and plumes, and that is all the cloud costs: about 3000 small steps
// once in 54 frames. setup() fills the belt with its first 104 rows, so the
// first frame costs what any other does. A frame turns the Sun, the pole and
// the camera by a few multiplies, then makes one pass over the panel. A LED
// on the globe takes one table read for its height, three dot products, one
// arc tangent by a table and a multiply, four taps of the sheet, and one word
// of colour for each of the two lights. Where the winding would draw the
// small cloud thinner than the LEDs, four more taps pull the sheet toward the
// broad cloud. A LED inside the collar takes a second arc tangent. A LED off
// the globe is one compare and is not written, since setFrame() cleared it,
// and past the haze a row is skipped whole. Two sheets sampled separately
// with every LED written measured 9.3 ms at the opening and 20.5 ms at the
// closest approach on work.ts's estimate; this form measured 6.6 and 11.2.
// No libm call runs after setup() and nothing is allocated. PFMem gives the
// 20 KB the belt takes and the 12 KB of the two largest tables.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Dichotomy {
const char* NAME = "Dichotomy";
const char* const KNOB_LABELS[4] = {"Phase", "Shear", "Opacity", "Approach"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NROW = 64;  // rows of cloud kept on the belt, one of them still under the equator
constexpr int NV = 62;    // rows from the equator to the pole
constexpr int TRING = 1800;  // ms between rows, so 112 s from equator to pole
constexpr int ONE = 16777216;  // 1 in Q24
constexpr int CSW = 3548;  // the sine of 60 degrees in Q12: past it the latitude comes from the distance to the axis
constexpr int NSP = 12;   // small plumes
constexpr int NBP = 5;    // broad plumes
constexpr int NPL = NSP + NBP;
constexpr int HALO = 2097152;  // how far past the limb the haze is drawn, in Q24 of radius squared
constexpr int NEY = 900;

// knobs, opening where the Lab opens them
float phaseK = 0.0f;
float shearK = 2.0f;
float opacK = 0.0f;
float apprK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ATN[513];
static int32_t RCP[1024];
static int16_t ASN[1025];
static int16_t GS[1024];
static int16_t LANE[1024];
static uint8_t SUNF[513], SUNH[513];
static int16_t NMK[513];
static uint8_t EXPT[1024];
static int16_t IMU[257];
static uint8_t AGL[257], RIM[257];
static uint8_t REF[256];
static uint8_t HZ[128];
static uint8_t EYE[NEY];
static int16_t COL[NEY], TWT[NEY];
static int16_t FRT[256];
static uint8_t FLT[64];
static int16_t BUMP[65];
static uint32_t DCOL[256], NCOL[256];  // sunlit cloud and the ground's heat: each ramp's three channels in one word
static int16_t ZM[65];
static int16_t* ZT = nullptr;   // the globe's height by radius squared, 2048 steps, from PFMem
static int16_t* ACS = nullptr;  // latitude by the squared distance from the axis, 4097 steps
static uint8_t* TL = nullptr;   // the belt's broad cloud alone, 64 rows of 64
static uint8_t* TS = nullptr;   // the belt's whole sheet, broad and small cloud summed, 64 rows of 256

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

// the sine of an angle in 1/262144 of a turn, interpolated
static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }

// the angle of (u, v) in steps of a 4096 turn; u and v are Q12
static int atan2q(int v, int u) {
  int ax = u < 0 ? -u : u;
  int ay = v < 0 ? -v : v;
  const int m = ax > ay ? ax : ay;
  if (m == 0) return 0;
  if (m > 1023) {
    ax >>= 3;
    ay >>= 3;
  } else if (m < 128) {
    ax <<= 3;
    ay <<= 3;
  }
  int a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 11];
  else a = 1024 - ATN[(ax * RCP[ay]) >> 11];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}

// the wind's excess over the equator by the share of the way to the pole (Q10): full by 50 degrees
static int gOf(int s) {
  int u = (s * 1024) / 573;
  if (u > 1024) u = 1024;
  return (((u * u) >> 10) * (3072 - 2 * u)) >> 10;
}

static void ramp(uint8_t* orr, uint8_t* og, uint8_t* ob, const int* st, const int* cr, const int* cg, const int* cb, int n) {
  for (int s = 0; s + 1 < n; s++) {
    const int w = st[s + 1] - st[s];
    for (int i = 0; i < w; i++) {
      orr[st[s] + i] = (uint8_t)(cr[s] + ((cr[s + 1] - cr[s]) * i) / w);
      og[st[s] + i] = (uint8_t)(cg[s] + ((cg[s + 1] - cg[s]) * i) / w);
      ob[st[s] + i] = (uint8_t)(cb[s] + ((cb[s + 1] - cb[s]) * i) / w);
    }
  }
  orr[255] = (uint8_t)cr[n - 1];
  og[255] = (uint8_t)cg[n - 1];
  ob[255] = (uint8_t)cb[n - 1];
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
  {
    // the angle of a ratio q/512, found by walking the sine
    int j = 0;
    for (int q = 0; q <= 512; q++) {
      while (j < 512 && sinA((j + 1) * 64) * 512 <= q * cosA((j + 1) * 64)) j++;
      int k = j;
      if (j < 512) {
        const int e0 = q * cosA(j * 64) - sinA(j * 64) * 512;
        const int e1 = sinA((j + 1) * 64) * 512 - q * cosA((j + 1) * 64);
        if (e1 < e0) k = j + 1;
      }
      ATN[q] = (int16_t)k;
    }
  }
  RCP[0] = 0;
  for (int i = 1; i < 1024; i++) RCP[i] = 1048576 / i;
  for (int i = 0; i < 2048; i++) ZT[i] = (int16_t)isqrt((2048 - i) * 8192 - 4096);
  {
    int s = 0;
    for (int i = 0; i <= 1024; i++) {
      while (s < 1023 && sinA((s + 1) * 64) <= i * 16) s++;
      ASN[i] = (int16_t)s;
    }
  }
  {
    int s = 1023;
    for (int i = 0; i <= 4096; i++) {
      const int target = (i * 1024 + 512) * 16;
      while (s > 0) {
        const int c = cosA(s * 64);
        if (c * c >= target) break;
        s--;
      }
      ACS[i] = (int16_t)s;
    }
  }
  {
    int acc = 0;
    for (int i = 0; i < 1024; i++) {
      acc += gOf(i);
      GS[i] = (int16_t)(acc >> 8);
    }
  }
  // the lane the wind clears between the bands it draws the cloud into: thinnest at 49 degrees
  for (int i = 0; i < 1024; i++) {
    const int d = i < 560 ? 560 - i : i - 560;
    LANE[i] = (int16_t)(d < 150 ? (16384 + SIN[(((d * 512) / 150) + 256) & 1023]) >> 7 : 0);
  }
  // lighting by the cosine of the Sun's zenith angle (Q8, index + 256)
  for (int i = 0; i <= 512; i++) {
    const int m = i - 256;
    int u = m + 24 <= 0 ? 0 : ((m + 24) * 4096) / 280;
    u = u > 4096 ? 4096 : u;
    const int r1 = isqrt(u * 4096);
    const int r2 = isqrt(u * r1);
    const int f = ((r1 + r2) * 255) >> 13;  // between the root and the three-quarter power: a deep deck darkens slowly toward the terminator
    SUNF[i] = (uint8_t)(f > 255 ? 255 : f);
    int n = 13 - m <= 0 ? 0 : ((13 - m) * 256) / 31;
    n = n > 256 ? 256 : n;
    NMK[i] = (int16_t)((((n * n) >> 8) * (768 - 2 * n)) >> 8);
    int h = m + 77 <= 0 ? 0 : ((m + 77) * 256) / 166;
    h = h > 256 ? 256 : h;
    SUNH[i] = (uint8_t)((((h * h) >> 8) * h * 255) >> 16);
  }
  {
    int e = 32768;
    for (int i = 0; i < 1024; i++) {
      EXPT[i] = (uint8_t)((e * 255) >> 15);
      e = (e * 32260) >> 15;
    }
  }
  for (int i = 0; i <= 256; i++) {
    const int z = i < 4 ? 4 : i;
    IMU[i] = (int16_t)(65536 / z);
    AGL[i] = (uint8_t)(i < 48 ? 150 : i < 112 ? ((112 - i) * (112 - i) * 150) / 4096 : 0);
    const int d = i < 72 ? 72 - i : 0;
    RIM[i] = (uint8_t)((d * d * 200) / 5184);
  }
  for (int i = 0; i < 256; i++) {
    REF[i] = (uint8_t)(30 + (228 * i * i) / (i * i + 8100));
  }
  for (int i = 0; i < 128; i++) HZ[i] = (uint8_t)(229500 / (900 + ((i * i * 90) >> 8)));
  for (int i = 0; i < NEY; i++) {
    const int r = isqrt(i * 4096);
    const int e = r < 860 ? 860 - r : 0;
    EYE[i] = (uint8_t)((e * e * 255) / 739600);
    int c = 0;
    if (r > 780 && r < 1900) {
      const int ph = ((r - 780) * 1024) / 1120;
      c = (16384 - SIN[(ph + 256) & 1023]) >> 7;
    }
    COL[i] = (int16_t)c;
    TWT[i] = (int16_t)((r * 3) >> 2);
  }
  // the front: a wall of cloud that rises over 6 degrees and the thinning tail behind it; full under 45 degrees, gone by 63
  for (int j = 0; j < 256; j++) FRT[j] = (int16_t)(j < 4 ? 64 * j : j < 50 ? ((50 - j) * (50 - j) * 255) / 2304 : 0);
  for (int k = 0; k < 64; k++) FLT[k] = (uint8_t)(k < 32 ? 255 : k < 45 ? ((45 - k) * 255) / 13 : 0);
  for (int i = 0; i < 64; i++) BUMP[i] = (int16_t)((16384 + SIN[(i * 8 + 256) & 1023]) >> 7);
  BUMP[64] = 0;
  {
    uint8_t DR[256], DG[256], DB[256], NR[256], NG[256], NB[256];
    const int st[6] = {0, 30, 80, 130, 185, 255};
    const int dr[6] = {0, 10, 30, 86, 160, 215};
    const int dg[6] = {0, 18, 56, 124, 190, 232};
    const int db[6] = {0, 66, 126, 186, 232, 252};
    ramp(DR, DG, DB, st, dr, dg, db, 6);
    const int nst[6] = {0, 26, 76, 140, 205, 255};
    const int nr[6] = {0, 52, 150, 222, 248, 255};
    const int ng[6] = {0, 2, 18, 58, 118, 196};
    const int nb[6] = {0, 0, 0, 4, 22, 96};
    ramp(NR, NG, NB, nst, nr, ng, nb, 6);
    for (int i = 0; i < 256; i++) {
      DCOL[i] = (uint32_t)DR[i] | ((uint32_t)DG[i] << 8) | ((uint32_t)DB[i] << 16);
      NCOL[i] = (uint32_t)NR[i] | ((uint32_t)NG[i] << 8) | ((uint32_t)NB[i] << 16);
    }
  }
  {
    // the size of the globe by the Approach knob: 29 LEDs of radius to 42
    int v = 3712;
    for (int i = 0; i <= 64; i++) {
      ZM[i] = (int16_t)v;
      v = (v * 65916) >> 16;
    }
  }
  tabled = true;
}

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
// the belt of cloud
static int head = 0, belt = 0, bc = 0;
static int wp[3], wd[3], wa[3], wt[3];
static int pc[NPL], pd[NPL], ph[NPL], pa[NPL], pg[NPL], pl[NPL];
static int rowv[256], rowc[256];
// the camera's wander
static uint32_t nextEp = 0u;
static int ep = 0;
static int d1 = 0, d2 = 0, dps = 0, dz = 0, dcx = 0, dcy = 0;
static int td1 = 0, td2 = 0, tdps = 0, tdz = 0, tdcx = 0, tdcy = 0;
// the eye and the front
static int ma = 2, mb = 2;
static uint32_t mT = 0u, nextMode = 0u, modeIn = 0u;
static uint32_t fT = 0u, nextFr = 0u, frontIn = 0u;
static int fOn = 0, fPh = 0;
// per frame, from update
static int sx = 0, sy = 0, sz = 0, px = 0, py = 0, pz = 0, ex = 0, ey = 0, ez = 0;
static int r8v = 240, ir = 4369, cx8 = 256, cy8 = 512;
static int rot = 0, sw = 563, opac = 256, fr = 0;
static int16_t fw[NROW + 1];
static int a0 = 0, b0 = 0, psiE = 0, wA = 256, wB = 0, fAmp = 0, fAng = 0, agP = 0;
static int colK = 150, eyeK = 256, lanK = 60;

// a plume is a place on the equator where cloud comes up thicker or thinner for a while
static void respawn(int i) {
  const uint32_t h = rnd();
  const uint32_t h2 = rnd();
  pc[i] = (int)(h & 16383u);
  pg[i] = 0;
  if (i < NSP) {
    pd[i] = (int)((h >> 14) & 255u) - 128;
    ph[i] = 760 + (int)((h >> 22) % 1100u);
    pl[i] = 5 + (int)(h2 % 14u);
    pa[i] = (56 + (int)((h2 >> 8) % 72u)) * (((h2 >> 16) & 1u) ? 1 : -1);
    if (((h2 >> 20) & 15u) == 0u) {
      // now and then a wide clearing
      ph[i] = 1900;
      pl[i] = 12;
      pa[i] = -118;
    }
  } else {
    pd[i] = ((int)((h >> 14) & 255u) - 128) >> 1;
    ph[i] = 1700 + (int)((h >> 22) % 1600u);
    pl[i] = 10 + (int)(h2 % 11u);
    pa[i] = (54 + (int)((h2 >> 8) % 56u)) * (((h2 >> 16) & 1u) ? 1 : -1);
  }
}

static void plumeInto(int i, int* row, int cols, int shift) {
  const int age = pg[i];
  const int life = pl[i];
  int env = age < 3 ? (age + 1) * 64 : life - age <= 3 ? (life - age) * 64 : 256;
  env = env > 256 ? 256 : env;
  const int amp = (pa[i] * env) >> 8;
  const int hw = ph[i];
  const int c0 = pc[i];
  const int step = 16384 >> shift;
  const int n = hw / step + 1;
  const int cc = c0 >> (14 - shift);
  for (int k = -n; k <= n; k++) {
    const int c = (cc + k) & (cols - 1);
    int d = ((c * step + (step >> 1) - c0 + 8192) & 16383) - 8192;
    if (d < 0) d = -d;
    if (d >= hw) continue;
    row[c] += (amp * BUMP[(d * 64) / hw]) >> 8;
  }
}

// one more row of cloud comes up at the equator and the oldest goes into the pole
static void birth() {
  bc++;
  head = (head + 1) & (NROW - 1);
  const int ri = (head + 1) & (NROW - 1);
  // the planet-wide waves: one, two and three crests round the equator, each drifting at its own rate
  if ((bc & 7) == 0) {
    const uint32_t h = rnd();
    wd[0] += ((int)(h & 31u) - 16) >> 1;
    wd[1] += ((int)((h >> 5) & 31u) - 16) >> 1;
    wd[2] += ((int)((h >> 10) & 31u) - 16) >> 1;
    wt[0] = 6 + (int)((h >> 15) & 15u);
    wt[1] = 5 + (int)((h >> 20) & 15u);
    wt[2] = 4 + (int)((h >> 25) & 7u);
    wd[0] = wd[0] < 220 ? 220 : wd[0] > 380 ? 380 : wd[0];
    wd[1] = wd[1] < -430 ? -430 : wd[1] > -250 ? -250 : wd[1];
    wd[2] = wd[2] < 470 ? 470 : wd[2] > 650 ? 650 : wd[2];
  }
  for (int i = 0; i < 3; i++) {
    wp[i] = (wp[i] + wd[i]) & 16383;
    wa[i] += (wt[i] - wa[i]) >> 2;
  }
  for (int c = 0; c < 256; c++) {
    int v = 128;
    for (int i = 0; i < 3; i++) v += (wa[i] * SIN[((i + 1) * c * 4 - (wp[i] >> 4) + 256) & 1023]) >> 14;
    rowc[c] = v;
  }
  for (int i = NSP; i < NPL; i++) plumeInto(i, rowc, 256, 8);
  for (int c = 0; c < 64; c++) {
    const int v = rowc[c * 4];
    TL[ri * 64 + c] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
  }
  // the small cloud: plumes, and a mottle of cells eight columns wide that lasts three rows
  const int gy = bc / 3;
  const int gf = ((bc - gy * 3) * 256) / 3;
  for (int c = 0; c < 256; c++) {
    const int ix = c >> 3;
    const int fx = (c & 7) << 5;
    const int sxx = (((fx * fx) >> 8) * (768 - 2 * fx)) >> 8;
    const int jx = (ix + 1) & 31;
    const int a = (int)(hashv(ix, gy, seedv) & 255u);
    const int b = (int)(hashv(jx, gy, seedv) & 255u);
    const int cc = (int)(hashv(ix, gy + 1, seedv) & 255u);
    const int d = (int)(hashv(jx, gy + 1, seedv) & 255u);
    const int p = a + (((b - a) * sxx) >> 8);
    const int q = cc + (((d - cc) * sxx) >> 8);
    const int g = p + (((q - p) * gf) >> 8);
    rowv[c] = 128 + (((g - 128) * 52) >> 7);
  }
  for (int i = 0; i < NSP; i++) plumeInto(i, rowv, 256, 8);
  for (int c = 0; c < 256; c++) {
    const int v = rowc[c] + rowv[c] - 128;
    TS[ri * 256 + c] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
  }
  for (int i = 0; i < NPL; i++) {
    pc[i] = (pc[i] + pd[i]) & 16383;
    pg[i]++;
    if (pg[i] >= pl[i]) respawn(i);
  }
}

static void pickEpoch() {
  const uint32_t h = hashv(ep, 77, seedv);
  td1 = ((int)(h & 255u) - 128) * 22;             // along the Sun's line, about +-4 degrees
  td2 = ((int)((h >> 8) & 255u) - 128) * 80;      // across it, about +-14
  tdps = ((int)((h >> 16) & 255u) - 128) * 46;    // the Sun's bearing, about +-8
  tdz = (((int)((h >> 24) & 255u) * 14) >> 8) - 10;  // the size, from 4% smaller to 1% larger
  const uint32_t h2 = hashv(ep, 78, seedv);
  tdcx = (int)(h2 & 255u) - 128;  // where the globe sits in the frame, as a share of the room it has
  tdcy = (int)((h2 >> 8) & 255u) - 128;
}

void setup() {
  if (!TL) {
    uint8_t* mem = (uint8_t*)PFMem::alloc((size_t)NROW * 64 + (size_t)NROW * 256 + (size_t)2048 * sizeof(int16_t) + (size_t)4098 * sizeof(int16_t));
    if (!mem) return;
    ZT = (int16_t*)mem;
    ACS = ZT + 2048;
    TL = mem + (size_t)(2048 + 4098) * sizeof(int16_t);
    TS = TL + NROW * 64;
  }
  buildTables();
  for (int i = 0; i < NROW * 64; i++) TL[i] = 0;
  for (int i = 0; i < NROW * 256; i++) TS[i] = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  first = true;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  head = belt = bc = 0;
  for (int i = 0; i < 3; i++) wp[i] = wd[i] = wa[i] = wt[i] = 0;
  for (int i = 0; i < NPL; i++) pc[i] = pd[i] = ph[i] = pa[i] = pg[i] = pl[i] = 0;
  nextEp = 0u;
  ep = 0;
  d1 = d2 = dps = dz = dcx = dcy = 0;
  td1 = td2 = tdps = tdz = tdcx = tdcy = 0;
  ma = mb = 2;
  mT = nextMode = 0u;
  fT = nextFr = 0u;
  fOn = fPh = 0;
  // the belt is filled here, where the JavaScript fills it in its first update: 104 rows are born before the first frame
  for (int i = 0; i < 3; i++) {
    wp[i] = (int)(rnd() & 16383u);
    wa[i] = i == 0 ? 14 : i == 1 ? 12 : 8;
    wt[i] = wa[i];
  }
  wd[0] = 300;
  wd[1] = -340;
  wd[2] = 560;
  for (int i = 0; i < NPL; i++) {
    respawn(i);
    pg[i] = (int)(rnd() % (uint32_t)pl[i]);
  }
  for (int i = 0; i < NROW + 40; i++) birth();
  belt = (int)(rnd() % (uint32_t)TRING);
  modeIn = 30000u + (rnd() % 30000u);
  frontIn = 14000u + (rnd() % 20000u);
  built = true;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &phaseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &shearK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &opacK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &apprK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !TL) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(phaseK * 4096.0f);
  const int t2 = PFMath::ifloor(shearK * 1024.0f);
  const int t3 = PFMath::ifloor(opacK * 4096.0f);
  const int t4 = PFMath::ifloor(apprK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    nextEp = t + 4000u;
    pickEpoch();
    d1 = td1;
    d2 = td2;
    dps = tdps;
    dz = tdz * 16;
    dcx = tdcx * 16;
    dcy = tdcy * 16;
    ma = 2;
    mb = 2;
    mT = t;
    nextMode = t + modeIn;
    nextFr = t + frontIn;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    d1 += ((td1 - d1) * ms) / 4000;
    d2 += ((td2 - d2) * ms) / 4000;
    dps += ((tdps - dps) * ms) / 4000;
    dz += ((tdz * 16 - dz) * ms) / 4000;
    dcx += ((tdcx * 16 - dcx) * ms) / 4000;
    dcy += ((tdcy * 16 - dcy) * ms) / 4000;
    belt += ms;
    while (belt >= TRING) {
      belt -= TRING;
      birth();
    }
  }
  if ((int32_t)(t - nextEp) >= 0) {
    ep++;
    pickEpoch();
    nextEp = t + 5000u + (hashv(ep, 79, seedv) % 5000u);
  }
  // the eye changes the number of its lobes now and then
  if ((int32_t)(t - nextMode) >= 0) {
    const uint32_t h = hashv(ep, 81, seedv + (int)(t & 0xffffu));
    ma = mb;
    mb = ma == 2 ? ((h & 1u) == 0u ? 1 : 3) : 2;
    mT = t;
    nextMode = t + 34000u + (h % 50000u);
  }
  // and a front of cloud sets off round the planet, faster than the wind
  if ((int32_t)(t - nextFr) >= 0) {
    const uint32_t h = hashv(ep, 83, seedv + (int)(t & 0xffffu));
    fOn = 1;
    fT = t;
    fPh = (int)(h & 4095u);
    nextFr = t + 52000u + (h % 60000u);
  }

  // where the spacecraft is: a1 toward the Sun from over the pole, a2 across, and the Sun's bearing on the panel
  const int a1 = ((k1s * 29127) >> 12) - 9466 + d1;  // 40 degrees a unit of the knob, from 13 degrees down the night side
  const int a2 = d2;
  const int ps = 87381 + dps;  // the Sun stands to the upper left
  const int s1 = sinA(a1);
  const int c1 = cosA(a1);
  const int s2 = sinA(a2);
  const int c2 = cosA(a2);
  const int sp = sinA(ps);
  const int cp = cosA(ps);
  sx = (c1 * cp) >> 14;
  sy = (c1 * sp) >> 14;
  sz = s1;
  const int c2s1 = (c2 * s1) >> 14;
  const int s2s1 = (s2 * s1) >> 14;
  px = (-c2s1 * cp + s2 * sp) >> 14;
  py = (-c2s1 * sp - s2 * cp) >> 14;
  pz = (c2 * c1) >> 14;
  ex = (-c2 * sp - s2s1 * cp) >> 14;
  ey = (c2 * cp - s2s1 * sp) >> 14;
  ez = (s2 * c1) >> 14;
  // how near
  const int zi = k4s >> 6;
  const int zf = k4s & 63;
  const int z0 = ZM[zi > 64 ? 64 : zi];
  const int z1 = ZM[zi >= 64 ? 64 : zi + 1];
  int r8 = (z0 + (((z1 - z0) * zf) >> 6)) >> 4;
  r8 = (r8 * (4096 + dz)) >> 12;
  r8v = r8;
  ir = 1048576 / r8;
  // close in, the camera looks at the pole and not at the middle of the disc
  int look = ((r8 - 244) * 256) / 92;
  look = look < 0 ? 0 : look > 256 ? 256 : look;
  int roomx = 250 - r8;
  roomx = roomx < 24 ? 24 : roomx;
  const int roomy = 40;
  cx8 = 256 + ((dcx * roomx) >> 11) - ((((px * r8) >> 14) * look) >> 8);
  cy8 = 512 + ((dcy * roomy) >> 11) + ((((py * r8) >> 14) * look) >> 8);
  // the cloud's turn, the winding and the depth
  rot = (int)((67109u * t) >> 18);
  sw = (k2s * 400) >> 11;
  // the vortex is made by that same wind: with none there is no collar and no eye, with twice Venus's the collar is twice as deep
  colK = (k2s * 150) >> 11;
  eyeK = k2s >= 2048 ? 256 : k2s >> 3;
  lanK = (k2s * 60) >> 11;
  const int k3q = k3s;
  opac = k3q < 0 ? 220 + ((k3q * 125) >> 12) : 220 + ((k3q * 360) >> 12);
  fr = (belt * 1024) / TRING;
  // fine cloud is mixed away where the winding would draw it thinner than a couple of LEDs
  for (int k = 0; k <= NROW; k++) {
    const int num = (k - 1) * 1024 + fr;
    int s = num <= 0 ? 0 : num / NV;
    s = s > 1023 ? 1023 : s;
    const int wr = (sw * gOf(s)) >> 10;
    const int sl = SIN[(s >> 2) & 255] >> 6;
    const int room = (r8 * (sl + 40)) >> 8;
    const int f = 400 - (wr * 46) / (room + 1);
    fw[k] = (int16_t)(f < 30 ? 30 : f > 256 ? 256 : f);
  }
  // the eye: its centre goes round the pole in 83 s, its lobes turn once in 31 s
  const int pe = (int)((51747u * t) >> 22);
  a0 = (150 * SIN[(pe + 256) & 1023]) >> 14;
  b0 = (150 * SIN[pe & 1023]) >> 14;
  psiE = (int)((138547u * t) >> 22);
  const int mage = (int)(t - mT);
  wB = mage >= 7000 ? 256 : (mage * 256) / 7000;
  wA = 256 - wB;
  // the front runs round in 44 s and lasts 30
  fAmp = 0;
  if (fOn) {
    const int fa = (int)(t - fT);
    if (fa >= 30000) fOn = 0;
    else {
      fAmp = fa < 3000 ? (fa * 256) / 3000 : fa > 24000 ? ((30000 - fa) * 256) / 6000 : 256;
      fAng = (fPh + (fa * 4096) / 44000) & 4095;
    }
  }
  agP = (int)((23873u * t) >> 22);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !TL) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < H; y++) {
    const int Yq = ((cy8 - (y * 8 + 4)) * ir) >> 8;
    const int Y2 = Yq * Yq;
    if (Y2 >= ONE + HALO) continue;  // setFrame() cleared the panel, so a LED nothing is written to stays dark
    const int ys = Yq * sy;
    const int ye = Yq * ey;
    const int yp = Yq * py;
    for (int x = 0; x < W; x++) {
      const int Xq = ((x * 8 + 4 - cx8) * ir) >> 8;
      const int rho2 = Xq * Xq + Y2;
      if (rho2 >= ONE) {
        // past the limb: the lit haze, which reaches a little round the night side
        if (rho2 >= ONE + HALO) continue;
        int m = (Xq * sx + ys) >> 18;
        m = m < -256 ? -256 : m > 256 ? 256 : m;
        const int hv = (HZ[(rho2 - ONE) >> 14] * SUNH[m + 256]) >> 8;
        const uint32_t d = DCOL[hv];
        PFCanvas::setPixel(x, y, (uint8_t)(d & 255u), (uint8_t)((d >> 8) & 255u), (uint8_t)(d >> 16));
        continue;
      }
      const int Z = ZT[rho2 >> 13];
      const int a = (Xq * sx + ys + Z * sz) >> 14;
      const int b = (Xq * ex + ye + Z * ez) >> 14;
      const int c = (Xq * px + yp + Z * pz) >> 14;
      const int ac = c < 0 ? -c : c;
      int s;
      int rp2 = 0;
      if (ac < CSW) s = ASN[ac >> 2];
      else {
        rp2 = a * a + b * b;
        const int j = rp2 >> 10;
        s = ACS[j > 4096 ? 4096 : j];
      }
      const int phi = atan2q(b, a);
      // the cloud: two rows of the belt at the longitude the wind has carried this latitude to
      const int wl = (phi << 2) - ((GS[s] * sw) >> 6);
      const int lon = (wl - rot) & 16383;
      const int q = s * NV - fr + 1024;
      const int k0 = q >> 10;
      const int wq = (q & 1023) >> 2;
      const int rA = ((head + 1 - k0) & 63) << 6;
      const int rB = ((head - k0) & 63) << 6;
      const int cs = lon >> 6;
      const int fs = (lon & 63) << 2;
      const int cs1 = (cs + 1) & 255;
      int u0 = TS[(rA << 2) + cs];
      u0 += ((TS[(rA << 2) + cs1] - u0) * fs) >> 8;
      int u1 = TS[(rB << 2) + cs];
      u1 += ((TS[(rB << 2) + cs1] - u1) * fs) >> 8;
      int tau = u0 + (((u1 - u0) * wq) >> 8);
      const int fwk = fw[k0];
      if (fwk < 256) {
        // where the small cloud is mixed away, the sheet is pulled toward the broad cloud alone
        const int cl = lon >> 8;
        const int fl = lon & 255;
        const int cl1 = (cl + 1) & 63;
        int v0 = TL[rA + cl];
        v0 += ((TL[rA + cl1] - v0) * fl) >> 8;
        int v1 = TL[rB + cl];
        v1 += ((TL[rB + cl1] - v1) * fl) >> 8;
        const int co = v0 + (((v1 - v0) * wq) >> 8);
        tau = co + (((tau - co) * fwk) >> 8);
      }
      tau -= (LANE[s] * lanK) >> 8;
      // the collar and the eye, measured from the vortex centre
      if (rp2 != 0 && c > 0) {
        const int da = a - a0;
        const int db = b - b0;
        const int i = (da * da + db * db) >> 12;
        if (i < NEY) {
          tau += (COL[i] * colK) >> 8;
          const int e = EYE[i];
          if (e > 0) {
            const int pe = atan2q(db, da) >> 2;
            const int tw = TWT[i] - psiE;
            int lobe = (16384 + SIN[(pe * ma + tw) & 1023]) * wA;
            lobe += (16384 + SIN[(pe * mb + tw) & 1023]) * wB;
            lobe >>= 15;  // 0 to 256
            lobe = (lobe * lobe) >> 8;
            tau -= (((e * (30 + ((lobe * 236) >> 8))) >> 8) * eyeK) >> 8;
          }
        }
      }
      if (fAmp > 0 && s < 720) {
        // the front is wound by the same wind as the cloud it overtakes
        const int dl = (((fAng << 2) - wl) & 16383) >> 6;
        const int f = FRT[dl];
        if (f > 0) tau += (((f * FLT[s >> 4]) >> 8) * fAmp * 150) >> 16;
      }
      // toward the limb the slant path through the haze washes the markings out
      const int zi = Z >> 4;
      if (zi < 96) tau = 128 + (((tau - 128) * (64 + 2 * zi)) >> 8);
      int tq = (tau * opac) >> 8;
      tq = tq < 14 ? 14 : tq > 255 ? 255 : tq;
      // the two lights
      int mi = a >> 4;
      mi = mi < -256 ? -256 : mi > 256 ? 256 : mi;
      mi += 256;
      if (mi >= 269) {
        // full day: the Sun drowns the ground's glow
        int dv = (REF[tq] * SUNF[mi]) >> 8;
        if (zi < 72) dv += (RIM[zi] * SUNH[mi]) >> 8;
        dv = dv > 255 ? 255 : dv;
        const uint32_t d = DCOL[dv];
        PFCanvas::setPixel(x, y, (uint8_t)(d & 255u), (uint8_t)((d >> 8) & 255u), (uint8_t)(d >> 16));
        continue;
      }
      int r = 0;
      int g = 0;
      int bl = 0;
      if (mi > 179) {
        // twilight: what sunlight is left
        int dv = (REF[tq] * SUNF[mi]) >> 8;
        if (zi < 72) dv += (RIM[zi] * SUNH[mi]) >> 8;
        dv = dv > 255 ? 255 : dv;
        const uint32_t d = DCOL[dv];
        r = (int)(d & 255u);
        g = (int)((d >> 8) & 255u);
        bl = (int)(d >> 16);
      }
      const int nm = NMK[mi];
      const int xq = (tq * IMU[zi]) >> 8;
      if (xq < 1023) {
        const uint32_t n = NCOL[(EXPT[xq] * nm) >> 8];
        r += (int)(n & 255u);
        g += (int)((n >> 8) & 255u);
        bl += (int)(n >> 16);
      }
      if (zi < 112) {
        // the oxygen airglow, thin, so brightest edge on
        const int ag = (((AGL[zi] * nm) >> 8) * (190 + (SIN[((phi >> 1) + agP) & 1023] >> 8))) >> 8;
        r += ag >> 3;
        g += (ag * 96) >> 8;
        bl += (ag * 190) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
    }
  }
  PFCanvas::present();
}
}  // namespace Dichotomy
