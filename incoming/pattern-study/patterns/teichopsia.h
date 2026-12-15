// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Teichopsia
// Author:  patternflow-lab
// Lineage: original, pattern round 505; the visual field is mapped to the cortex by Schwartz's complex logarithm w = log(z + a) (1977), each hemifield to its own hemisphere, and the wave is Leao's spreading depression (1944) that Lashley timed across his own migraine aura (1941)
// Twin:    incoming/pattern-study/patterns/teichopsia.js (the JavaScript is the source of truth)
//
// The device's copy of Teichopsia, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() works out the cortex under the middle of each cell of a 32 by
// 64 half grid, by an integer log and a CORDIC, and the LEDs per cortex unit
// under each LED of the lower half (the upper half is its mirror). The colour
// washes and the small lights drift a quarter to a third of a cell a second, so
// each frame stamps them again on one row of cells in four. When a wave starts
// it works out once, for each cell of its half of the field, how far the cell
// lies from the start on the cortex and in what direction, by a square root and
// a quick arctangent kept in 16 bits; the start never moves, so the table holds
// for the wave's life. Each frame the wave walks those cells and takes its
// radius from each distance, which gives the blind patch, the spent tissue and
// how far past the front the cell is. A cell is marked only when its middle
// lies near the toothed line, and only the LEDs of marked cells read their four
// cells by steps of a quarter and draw the teeth. The background is read back
// two LEDs at a time from cells packed ten bits a colour. No libm call runs
// after setup(). The tables from PFMem come to about 116 KB and the statics to
// about 28 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Teichopsia {
const char* NAME = "Teichopsia";
const char* const KNOB_LABELS[4] = {"Onset", "Fronts", "Scotoma", "Teeth"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NFM = 4;
constexpr int NB = 9;
constexpr int NL = 30;
constexpr int UMIN = 1159;
constexpr int UMAX = 3670;
constexpr int NEVER = 30000;
constexpr int LEVEL = 84;  // the level the eye holds the washes at, brightest colour of 255
constexpr int TQM = 24;  // how far an LED can sit from its cell's middle, LED/16, with room to spare
static const int NFT[5] = {1, 2, 2, 3, 4};
static const int CAT[16] = {8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0};
static const int L2T[65] = {0, 1466, 2909, 4331, 5732, 7112, 8473, 9814, 11136, 12440, 13727, 14996, 16248, 17484, 18704, 19909, 21098, 22272, 23433, 24579, 25711, 26830, 27936, 29029, 30109, 31178, 32234, 33279, 34312, 35334, 36346, 37346, 38336, 39316, 40286, 41246, 42196, 43137, 44068, 44990, 45904, 46809, 47705, 48593, 49472, 50344, 51207, 52063, 52911, 53751, 54584, 55410, 56229, 57040, 57845, 58643, 59434, 60219, 60997, 61769, 62534, 63294, 64047, 64794, 65536};
static const int WASH[NB * 3] = {144, 48, 204, 24, 144, 156, 228, 108, 24, 48, 72, 216, 192, 36, 96, 36, 156, 72, 108, 96, 180, 60, 180, 204, 204, 72, 156};
static const int LITE[18] = {255, 214, 160, 255, 170, 90, 150, 220, 255, 255, 140, 170, 200, 255, 190, 255, 240, 220};
static const int OPEN[NFM] = {60, 24, 76, 40};

// knobs, opening where the Lab opens them
float onset = 0.0f;
float fronts = 2.0f;
float scotoma = 0.0f;
float teeth = 0.06f;

int16_t SIN[1024];
int CF[64], CFC[32];
int16_t CU[32 * 32], CV[32 * 32];
uint16_t CI[32 * 32], CMT[32 * 32];
int STW[257], STL[257];
int PRO[256 * 3];
uint32_t RB0[34], RB1[34], RCP[64];
int YA[128], YB[128], YW[128];
int RQ[32 * 32];
int16_t TA[32 * 32], TQ[32 * 32];
int pg4 = -1, pec = 0, rpe = -1, rlam = -1, ra0 = -1;

uint16_t* TM = nullptr; // LEDs per cortex unit under each LED of the lower right quarter, Q4
uint8_t* TT = nullptr;  // the height of the teeth under each LED, LED/16
int32_t* VA = nullptr;  // the washes on the half grid
int32_t* VL = nullptr;  // the small lights on the half grid
uint32_t* BG = nullptr; // the background with the blind patch over it, ten bits a colour
uint32_t* BB = nullptr; // the washes and lights together, ten bits a colour
bool vfull = true;
int dc = 0;
uint8_t* CM = nullptr;  // per cell, the fronts that pass near
uint8_t* SM = nullptr;  // per cell, the waves that have spent the tissue there
int16_t* DK = nullptr;  // per wave and cell of its half, how far from its start, Q10
int16_t* AK = nullptr;  // and in what direction, 32768 to a turn
uint16_t* BL = nullptr; // per cell, the deepest blind patch over it

uint32_t rs = 1u;
int seedv = 0;
bool built = false, first = true;
uint32_t tr = 0u, tms = 0u;
int nf = 3;
int k1s = 0, k3s = 0, k4s = 0;
int act[NFM], fs[NFM], fu[NFM], fv[NFM], fR[NFM], fc[NFM], fend[NFM], fab[NFM], fsm[NFM], fw[NFM];
int bx[NB], by[NB], bvx[NB], bvy[NB], br[NB];
int lx[NL], ly[NL], lvx[NL], lvy[NL], lf[NL];
uint32_t lp[NL];
int shv = 0;
int qt = 0, qw = 1500;
int gw = 256, gq = 65536, gs = 0, gn = 0;
uint32_t b1 = 0u, b2 = 0u;
int T10 = 0, H10 = 0, lam = 0, amp = 0;

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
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

// log2 of a positive integer below 2^16, in Q10
static int log2q(int n) {
  int m = 0;
  while (n >> (m + 1)) m++;
  const int f = (n << (16 - m)) - 65536;
  const int i = f >> 10;
  const int l = L2T[i] + (((L2T[i + 1] - L2T[i]) * (f & 1023)) >> 10);
  return (m << 10) + (l >> 6);
}

// the angle of (X, Y) in 1/65536 of a turn, -32768 to 32768, by a vectoring CORDIC
static int atan16(int X, int Y) {
  int z = 0;
  if (X < 0) {
    X = -X;
    Y = -Y;
    z = 32768;
  }
  for (int i = 0; i < 13; i++) {
    const int xs = X >> i;
    const int ys = Y >> i;
    if (Y > 0) {
      X += ys;
      Y -= xs;
      z += CAT[i];
    } else {
      X -= ys;
      Y += xs;
      z -= CAT[i];
    }
  }
  return z > 32768 ? z - 65536 : z;
}

// the same angle by one division and a cubic for atan on 0..1, within about
// 16 of 65536 of a turn, for the LEDs on a front
static int fatan(int X, int Y) {
  const int ax = X < 0 ? -X : X;
  const int ay = Y < 0 ? -Y : Y;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) {
    const int t = (ay << 12) / ax;
    a = 2 * t + ((((t * (4096 - t)) >> 12) * (2552 + ((692 * t) >> 12))) >> 12);
  } else {
    const int t = (ax << 12) / ay;
    a = 16384 - 2 * t - ((((t * (4096 - t)) >> 12) * (2552 + ((692 * t) >> 12))) >> 12);
  }
  if (X < 0) a = 32768 - a;
  return Y < 0 ? -a : a;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int yy = 0; yy < 64; yy++) {
    for (int x = 0; x < 64; x++) {
      const int P = 2 * x - 63 + 5;
      const int Q = 2 * yy + 1;
      TM[yy * 64 + x] = (uint16_t)isqrt((P * P + Q * Q) << 6);
    }
  }
  // the cortex under the middle of each cell of the half grid; the cells left
  // of the meridian carry the map on across it, so the steps between cells
  // have something to step to
  for (int jj = 0; jj < 32; jj++) {
    for (int i = 0; i < 32; i++) {
      const int c = jj * 32 + i;
      const int P = 4 * i - 57;
      const int Q = 4 * jj + 2;
      const int N = P * P + Q * Q;
      const int ln = (log2q(N) * 45426) >> 16;
      CU[c] = (int16_t)((ln >> 1) - 710);
      CV[c] = (int16_t)((atan16(P << 8, Q << 8) * 6434) >> 16);
      const int m4 = isqrt(N << 6);
      CMT[c] = (uint16_t)m4;
      CI[c] = (uint16_t)(262144 / m4);
    }
  }
  for (int x = 0; x < 64; x++) {
    const int P = 2 * x - 63 + 5;
    CF[x] = P <= 0 ? 0 : P >= 9 ? 256 : (P * 256) / 9;
  }
  for (int i = 0; i < 32; i++) {
    const int P = 4 * i - 57;
    CFC[i] = P <= 0 ? 0 : P >= 9 ? 256 : (P * 256) / 9;
  }
  // the quarter steps between cells: for each LED row, the two rows of
  // cells it lies between and the weight of the first, three to the nearer
  for (int y = 0; y < 128; y++) {
    const int odd = y & 1;
    int a = odd ? y >> 1 : (y >> 1) - 1;
    int b = a + 1;
    if (a < 0) a = 0;
    if (b > 63) b = 63;
    YA[y] = a;
    YB[y] = b;
    YW[y] = odd ? 3 : 1;
  }
  for (int q = 0; q <= 256; q++) {
    const int u = 256 - q;
    STW[q] = (u * u) >> 8;
    STL[q] = (((u * u) >> 8) * u) >> 8;
  }
}

// the farthest the wave from (u0, v0) has to run to clear its half of the panel, Q10
static int reach(int u0, int v0) {
  int m = 0;
  for (int k = 0; k < 32; k++) {
    for (int e = 0; e < 3; e++) {
      if (e == 0 && k < 15) continue;
      const int c = e == 0 ? 31 * 32 + k : e == 1 ? k * 32 + 31 : k * 32 + 15;
      const int du = CU[c] - u0;
      for (int sg = -1; sg <= 1; sg += 2) {
        const int dv = sg * CV[c] - v0;
        const int d2 = du * du + dv * dv;
        if (d2 > m) m = d2;
      }
    }
  }
  return isqrt(m) + 40;
}

static void spawn(int k, int u0, int v0, int s) {
  act[k] = 1;
  fs[k] = s;
  fu[k] = u0;
  fv[k] = v0;
  fR[k] = 0;
  fc[k] = 1132 + (int)(rnd() % 252u);
  fend[k] = reach(u0, v0);
  // one wave in eight dies on the way
  if ((rnd() & 7u) == 0u) {
    fab[k] = (fend[k] * (300 + (int)(rnd() % 400u))) / 1000;
  } else {
    fab[k] = NEVER;
  }
  // the seam of the teeth goes where the wave leaves the panel first
  fsm[k] = u0 > 2400 ? 1 : 0;
  // The wave never moves its start, so how far each cell of its half lies
  // from the start on the cortex, and in what direction, holds for its life.
  const int o = k * 2048;
  const bool pos = s > 0;
  for (int j = 0; j < 64; j++) {
    const int row = (j >= 32 ? j - 32 : 31 - j) * 32;
    const int sv = j >= 32 ? 1 : -1;
    for (int m = 14; m < 32; m++) {
      const int ci = row + m;
      const int du = CU[ci] - u0;
      const int dv = sv * CV[ci] - v0;
      const int c = o + j * 32 + (pos ? m : 31 - m);
      DK[c] = (int16_t)isqrt(du * du + dv * dv);
      AK[c] = (int16_t)((fsm[k] ? fatan(-du, -dv) : fatan(du, dv)) >> 1);
    }
  }
}

static int onsetU() {
  const int t = (k1s + 4096) >> 1;
  const int shp = ((((t * t) >> 12) * 2458) + t * 1638) >> 12;
  int u = UMIN + ((shp * (UMAX - UMIN)) >> 12) + ((((int)(rnd() & 511u) - 256) * 90) >> 8);
  if (u < UMIN) u = UMIN;
  if (u > UMAX) u = UMAX;
  return u;
}

static void newWave(int k, int side) {
  const int u0 = onsetU();
  const int v0 = (((int)(rnd() & 2047u) - 1024) * 1130) >> 10;
  int s = (rnd() & 1u) ? 1 : -1;
  if (side) s = side;
  spawn(k, u0, v0, s);
  // now and then the same wave starts in both hemispheres at once
  if ((rnd() % 9u) == 0u) {
    for (int j = 0; j < nf; j++) {
      if (j != k && !act[j]) {
        spawn(j, u0, v0, -s);
        fab[j] = fab[k];
        fc[j] = fc[k];
        break;
      }
    }
  }
}

// The opening, laid out from the knobs the first update brings: as many waves
// as Fronts allows, each already some way across, so the first seconds show
// what the knobs make; the slots Fronts leaves empty wait to be let in.
static void opening() {
  int s0 = 0;
  for (int k = 0; k < NFM; k++) {
    if (k >= nf) {
      fw[k] = 1500 + 700 * k;
      continue;
    }
    if (act[k]) continue;
    // the first wave picks its side, the rest take turns
    newWave(k, k == 0 ? 0 : (k & 1) ? -s0 : s0);
    if (k == 0) s0 = fs[0];
    const int r = ((fend[k] * OPEN[k]) / 100) << 14;
    for (int j = 0; j < NFM; j++)
      if (act[j] && fR[j] == 0) fR[j] = r;
  }
}

void setup() {
  if (!TM) TM = (uint16_t*)PFMem::alloc((size_t)64 * 64 * sizeof(uint16_t));
  if (!TT) TT = (uint8_t*)PFMem::alloc((size_t)64 * 64);
  if (!VA) VA = (int32_t*)PFMem::alloc((size_t)32 * 64 * 3 * sizeof(int32_t));
  if (!VL) VL = (int32_t*)PFMem::alloc((size_t)32 * 64 * 3 * sizeof(int32_t));
  if (!BG) BG = (uint32_t*)PFMem::alloc((size_t)32 * 64 * sizeof(uint32_t));
  if (!BB) BB = (uint32_t*)PFMem::alloc((size_t)32 * 64 * sizeof(uint32_t));
  if (!CM) CM = (uint8_t*)PFMem::alloc((size_t)32 * 64);
  if (!SM) SM = (uint8_t*)PFMem::alloc((size_t)32 * 64);
  if (!DK) DK = (int16_t*)PFMem::alloc((size_t)2048 * NFM * sizeof(int16_t));
  if (!AK) AK = (int16_t*)PFMem::alloc((size_t)2048 * NFM * sizeof(int16_t));
  if (!BL) BL = (uint16_t*)PFMem::alloc((size_t)32 * 64 * sizeof(uint16_t));
  if (!TM || !VA || !VL || !BG || !CM || !SM || !DK || !AK || !BL) return;
  buildTables();
  for (int k = 0; k < NFM; k++) {
    act[k] = fs[k] = fu[k] = fv[k] = fR[k] = fc[k] = fend[k] = fab[k] = fsm[k] = fw[k] = 0;
  }
  qt = 0;
  qw = 1500;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  for (int b = 0; b < NB; b++) {
    // one wash to each ninth of the panel to begin with
    bx[b] = ((b % 3) * 11 + (int)(hashv(b, 1, seedv) % 11u)) << 20;
    by[b] = ((b / 3) * 21 + (int)(hashv(b, 2, seedv) % 21u)) << 20;
    bvx[b] = (int)(hashv(b, 3, seedv) % 520u) - 260;
    bvy[b] = (int)(hashv(b, 4, seedv) % 720u) - 360;
    br[b] = 2200 + (int)(hashv(b, 5, seedv) % 1300u);
  }
  for (int l = 0; l < NL; l++) {
    lx[l] = (int)(hashv(l, 11, seedv) % 32u) << 20;
    ly[l] = (int)(hashv(l, 12, seedv) % 64u) << 20;
    lvx[l] = (int)(hashv(l, 13, seedv) % 90u) - 45;
    lvy[l] = (int)(hashv(l, 14, seedv) % 90u) - 45;
    lp[l] = hashv(l, 15, seedv);
    lf[l] = 200000 + (int)(hashv(l, 16, seedv) % 500000u);
  }
  b1 = hashv(1, 21, seedv);
  b2 = hashv(2, 21, seedv);
  shv = 0;
  gw = 256;
  gq = 65536;
  gs = gn = 0;
  nf = 3;
  pg4 = rpe = rlam = ra0 = -1;
  vfull = true;
  dc = 0;
  pec = 0;
  first = true;
  tr = 0u;
  k1s = k3s = k4s = 0;
  built = true;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = onset < -1.0f ? -1.0f : onset > 1.0f ? 1.0f : onset;
  const float k2 = fronts < 0.0f ? 0.0f : fronts > 4.0f ? 4.0f : fronts;
  const float k3 = scotoma < -1.0f ? -1.0f : scotoma > 1.0f ? 1.0f : scotoma;
  const float k4 = teeth < -1.0f ? -1.0f : teeth > 1.0f ? 1.0f : teeth;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  nf = NFT[PFMath::ifloor(k2 + 0.5f)];
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
    opening();
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }

  // how long the blind patch lasts behind the arc, and how slowly it heals
  const int g3 = k3s + 4096;
  T10 = 60 + ((g3 * 300) >> 12);
  H10 = 120 + ((g3 * 760) >> 12);
  // the teeth: wavelength on the cortex and height against it
  const int g4 = k4s + 4096;
  lam = 230 + ((g4 * 60) >> 12);
  amp = g4 < 4096 ? (g4 * 115) >> 12 : 115 + (((g4 - 4096) * 110) >> 12);

  // the waves
  for (int k = 0; k < NFM; k++) {
    if (act[k]) {
      fR[k] += fc[k] * ms;
      const int R10 = fR[k] >> 14;
      if (R10 > fend[k] + T10 + H10 || R10 > fab[k] + T10 + H10 + 200) {
        act[k] = 0;
        fw[k] = 1500 + (int)(rnd() % 5000u) + (k >= 3 ? 3000 : 0);
      }
    } else if (k < nf) {
      fw[k] -= ms;
      if (fw[k] <= 0) newWave(k, 0);
    }
  }
  // Sight is never long without an arc: when none has been on the panel for a
  // second or two, a wave starts in any free slot, on the side with fewer
  // waves going, while the others still heal.
  int front = 0;
  int sd = 0;
  for (int k = 0; k < NFM; k++) {
    if (!act[k]) continue;
    const int R10 = fR[k] >> 14;
    if (R10 < fend[k] - 40 && R10 < fab[k] + 200) front = 1;
    sd += fs[k];
  }
  if (front) qt = 0;
  else {
    qt += ms;
    if (qt > qw) {
      for (int k = 0; k < NFM; k++) {
        if (!act[k]) {
          newWave(k, sd > 0 ? -1 : sd < 0 ? 1 : 0);
          qt = 0;
          qw = 1000 + (int)(rnd() % 1500u);
          break;
        }
      }
    }
  }

  // the colour washes and the small lights drift, each wash about its own
  // ninth of the panel so that together they keep it covered
  for (int b = 0; b < NB; b++) {
    bx[b] += bvx[b] * ms;
    by[b] += bvy[b] * ms;
    const int hx = (b % 3) * 11 + 5;
    const int hy = (b / 3) * 21 + 10;
    if ((bx[b] < ((hx - 9) << 20) && bvx[b] < 0) || (bx[b] > ((hx + 9) << 20) && bvx[b] > 0)) bvx[b] = -bvx[b];
    if ((by[b] < ((hy - 16) << 20) && bvy[b] < 0) || (by[b] > ((hy + 16) << 20) && bvy[b] > 0)) bvy[b] = -bvy[b];
  }
  for (int l = 0; l < NL; l++) {
    lx[l] += lvx[l] * ms;
    ly[l] += lvy[l] * ms;
    if ((lx[l] < 0 && lvx[l] < 0) || (lx[l] > (32 << 20) && lvx[l] > 0)) lvx[l] = -lvx[l];
    if ((ly[l] < 0 && lvy[l] < 0) || (ly[l] > (64 << 20) && lvy[l] > 0)) lvy[l] = -lvy[l];
    lp[l] += (uint32_t)lf[l] * (uint32_t)ms;
  }
  shv = (shv + ms * 3) & 1023;
  b1 += (uint32_t)ms * 2311347u;
  b2 += (uint32_t)ms * 1650731u;
  // the eye adapts, so the washes brighten or dim toward one level in a few
  // seconds however they lie
  if (gn > 0) {
    const int m = gs / gn;
    gq += ((LEVEL - m) * gw * ms) / ((LEVEL * 3000) >> 8);
    if (gq < (128 << 8)) gq = 128 << 8;
    if (gq > (640 << 8)) gq = 640 << 8;
    gw = gq >> 8;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &onset, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fronts, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &scotoma, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &teeth, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// The view: washes and lights on a half-size grid, and the two together,
// packed ten bits a colour. They drift a third of a cell a second, so each
// frame works out one row in four, ph to 3 apart, or every row when ph is -1.
static void view(int ph) {
  const int sj = ph < 0 ? 1 : 4;
  const int j00 = ph < 0 ? 0 : ph;
  for (int j = j00; j < 64; j += sj) {
    for (int o = j * 96; o < j * 96 + 96; o++) {
      VA[o] = 0;
      VL[o] = 0;
    }
  }
  for (int b = 0; b < NB; b++) {
    const int R8 = br[b];
    const int inv = (256 << 20) / (R8 * R8);
    const int cx = bx[b] >> 12;
    const int cy = by[b] >> 12;
    int i0 = (cx - R8) >> 8;
    int i1 = (cx + R8) >> 8;
    int j0 = (cy - R8) >> 8;
    int j1 = (cy + R8) >> 8;
    if (i0 < 0) i0 = 0;
    if (j0 < 0) j0 = 0;
    if (i1 > 31) i1 = 31;
    if (j1 > 63) j1 = 63;
    const int c0 = WASH[b * 3];
    const int c1 = WASH[b * 3 + 1];
    const int c2 = WASH[b * 3 + 2];
    for (int j = ph < 0 ? j0 : j0 + ((ph - j0) & 3); j <= j1; j += sj) {
      const int dy = (j << 8) + 128 - cy;
      for (int i = i0; i <= i1; i++) {
        const int dx = (i << 8) + 128 - cx;
        const int q = (((dx * dx + dy * dy) >> 4) * inv) >> 16;
        if (q >= 256) continue;
        const int p = STW[q];
        const int o = (j * 32 + i) * 3;
        VA[o] += c0 * p;
        VA[o + 1] += c1 * p;
        VA[o + 2] += c2 * p;
      }
    }
  }
  for (int l = 0; l < NL; l++) {
    const int R8 = 400;
    const int inv = (256 << 20) / (R8 * R8);
    const int cx = lx[l] >> 12;
    const int cy = ly[l] >> 12;
    int i0 = (cx - R8) >> 8;
    int i1 = (cx + R8) >> 8;
    int j0 = (cy - R8) >> 8;
    int j1 = (cy + R8) >> 8;
    if (i0 < 0) i0 = 0;
    if (j0 < 0) j0 = 0;
    if (i1 > 31) i1 = 31;
    if (j1 > 63) j1 = 63;
    const int lc = (l % 6) * 3;
    const int tw = 190 + ((SIN[lp[l] >> 22] * 66) >> 14);
    const int c0 = (LITE[lc] * tw) >> 8;
    const int c1 = (LITE[lc + 1] * tw) >> 8;
    const int c2 = (LITE[lc + 2] * tw) >> 8;
    for (int j = ph < 0 ? j0 : j0 + ((ph - j0) & 3); j <= j1; j += sj) {
      const int dy = (j << 8) + 128 - cy;
      for (int i = i0; i <= i1; i++) {
        const int dx = (i << 8) + 128 - cx;
        const int q = (((dx * dx + dy * dy) >> 4) * inv) >> 16;
        if (q >= 256) continue;
        const int p = STL[q];
        const int o = (j * 32 + i) * 3;
        VL[o] += c0 * p;
        VL[o + 1] += c1 * p;
        VL[o + 2] += c2 * p;
      }
    }
  }
  // the washes through the eye's gain, and how bright the rows came out
  int sum = 0;
  for (int j = j00; j < 64; j += sj) {
    for (int c = j * 32; c < j * 32 + 32; c++) {
      const int o = c * 3;
      int c0 = (((VA[o] >> 8) * gw) >> 8) + (VL[o] >> 8);
      int c1 = (((VA[o + 1] >> 8) * gw) >> 8) + (VL[o + 1] >> 8);
      int c2 = (((VA[o + 2] >> 8) * gw) >> 8) + (VL[o + 2] >> 8);
      if (c0 > 255) c0 = 255;
      if (c1 > 255) c1 = 255;
      if (c2 > 255) c2 = 255;
      BB[c] = (uint32_t)c0 | ((uint32_t)c1 << 10) | ((uint32_t)c2 << 20);
      sum += c0 > c1 ? (c0 > c2 ? c0 : c2) : c1 > c2 ? c1 : c2;
    }
  }
  gs = sum;
  gn = ph < 0 ? 2048 : 512;
}

// the arc across its width, in LED/16 from -128 to 128, with the colour rims
// the Teeth knob brings: a soft bump, and a fuller one for the core
static int bump(int e, int c, int w) {
  const int d = e - c;
  if (d >= w || d <= -w) return 0;
  const int v = ((w * w - d * d) * 255) / (w * w);
  return (v * v) >> 8;
}
static int full(int e, int w) {
  if (e >= w || e <= -w) return 0;
  return ((w * w - e * e) * 255) / (w * w);
}
static int profile() {
  const int g4 = k4s + 4096;
  // worked out again only when the knob has moved
  if (g4 == pg4) return pec;
  pg4 = g4;
  const int cw = 12 + ((g4 * 12) >> 12);
  const int fw4 = (g4 * 22) >> 12;
  const int hw = 4 + ((fw4 * 3) >> 2);
  for (int i = 0; i < 256; i++) {
    const int e = i - 128;
    const int core = full(e, cw);
    const int out = bump(e, cw - 2, hw);
    const int inn = bump(e, 2 - cw, hw);
    PRO[i * 3] = core;
    PRO[i * 3 + 1] = (out * fw4) / 22;
    PRO[i * 3 + 2] = (inn * fw4) / 22;
  }
  // how far from the middle the profile reaches
  int pe = 0;
  for (int i = 0; i < 256; i++) {
    if (PRO[i * 3] | PRO[i * 3 + 1] | PRO[i * 3 + 2]) {
      const int d = i < 128 ? 128 - i : i - 128;
      if (d > pe) pe = d;
    }
  }
  pec = pe + 1;
  return pec;
}

// the height of the teeth in LED/16 where the cortex has M4 LEDs to the unit (Q4)
static inline int teethh(int A0, int M4) {
  const int lm = (lam * M4) >> 10;
  if (lm <= 40) return 0;
  int a = (A0 * M4) >> 10;
  if (a > 96) a = 96;
  return lm >= 72 ? a : (a * (((lm - 40) * 256) / 32)) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  view(vfull ? -1 : dc);
  vfull = false;
  dc = (dc + 1) & 3;
  const int pe = profile();
  const int g3 = k3s;
  const int D = (41722 * lam) >> 10;
  const int A0 = (amp * lam) >> 8;
  // the arc's weight: a faint thread with no teeth, a heavy line with tall ones
  const int wt = 80 + (((k4s + 4096) * 200) >> 12);

  // The height of the teeth at each cell and each LED, how close to the
  // toothed line a cell's middle has to be for one of its four LEDs to be
  // lit, and so how far from the front, on the cortex, a cell can be lit.
  if (pe != rpe || lam != rlam || A0 != ra0) {
    rpe = pe;
    rlam = lam;
    ra0 = A0;
    for (int c = 0; c < 32 * 32; c++) {
      const int a = teethh(A0, CMT[c]);
      TA[c] = (int16_t)a;
      TQ[c] = (int16_t)(pe + TQM + (a > 0 ? (48 * a) / ((lam * CMT[c]) >> 10) : 0));
      RQ[c] = (((TQ[c] + a + 1) * CI[c]) >> 8) + 2;
    }
    for (int i = 0; i < 64 * 64; i++) TT[i] = (uint8_t)teethh(A0, TM[i]);
  }

  // Each wave lays over the cells of its own half of the field its blind
  // patch, the tissue it has spent (where another wave's arc stops), and the
  // cells whose middle lies near its toothed line.
  for (int c = 0; c < 32 * 64; c++) {
    BL[c] = 0;
    CM[c] = 0;
    SM[c] = 0;
  }
  int fk[NFM];
  int nk = 0;
  int fade[NFM], RW[NFM], RD[NFM], SAME[NFM];
  for (int k = 0; k < NFM; k++) {
    fade[k] = RW[k] = RD[k] = SAME[k] = 0;
    if (!act[k]) continue;
    fk[nk++] = k;
    const int R = fR[k] >> 14;
    const int rr = R - 40 > 0 ? R - 40 : 0;
    const int rt = R - T10 > 0 ? R - T10 : 0;
    const int rh = R - T10 - H10 > 0 ? R - T10 - H10 : 0;
    const int rf = R - T10 - H10 - 300 > 0 ? R - T10 - H10 - 300 : 0;
    const int iR = R > rr ? (1 << 16) / (R - rr) : 0;
    const int iH = rt > rh ? (1 << 16) / (rt - rh) : 0;
    const int ab = fab[k];
    const int ae = ab + 200;
    int f = R < 120 ? (R * 256) / 120 : 256;
    if (R > ab) f = R > ae ? 0 : (f * (ae - R)) / 200;
    fade[k] = f;
    RW[k] = R;
    const int rd = (R << 12) / D;
    RD[k] = rd;
    const int bit = 1 << k;
    const bool pos = fs[k] > 0;
    const int16_t* dk = DK + k * 2048;
    const int16_t* ak = AK + k * 2048;
    for (int j = 0; j < 64; j++) {
      const int row = (j >= 32 ? j - 32 : 31 - j) * 32;
      // m counts cells out from the meridian on the wave's side
      for (int m = 15; m < 32; m++) {
        const int c = j * 32 + (pos ? m : 31 - m);
        const int d = dk[c];
        if (d < R) {
          if (d >= rh) {
            int b;
            if (d >= rr) b = ((R - d) * iR) >> 8;
            else if (d >= rt) b = 256;
            else b = ((d - rh) * iH) >> 8;
            if (d > ab) b = d >= ae ? 0 : (b * (((ae - d) * 327) >> 8)) >> 8;
            b = (b * CFC[m]) >> 8;
            if (b > BL[c]) BL[c] = (uint16_t)b;
          }
          if (d > rf && d < ae) SM[c] |= (uint8_t)bit;
        }
        if (f) {
          const int e = d - R;
          const int ci = row + m;
          const int rq = RQ[ci];
          if (e < rq && e > -rq) {
            // the toothed line through the middle of the cell
            const int tri = (((ak[c] * rd) >> 11) & 255) - 128;
            int el = ((e * CMT[ci]) >> 10) - ((TA[ci] * (2 * (tri < 0 ? -tri : tri) - 128)) >> 7);
            if (el < 0) el = -el;
            if (el < TQ[ci]) CM[c] |= (uint8_t)bit;
          }
        }
      }
    }
  }
  for (int n = 0; n < nk; n++) {
    const int k = fk[n];
    for (int m = 0; m < nk; m++) {
      const int j = fk[m];
      if (j != k && fs[j] == fs[k]) SAME[k] |= 1 << j;
    }
  }

  // The background of each cell with the blind patch laid over it, packed
  // ten bits a colour.
  const int bb1 = (int)(b1 >> 22);
  const int bb2 = (int)(b2 >> 22);
  for (int j = 0; j < 64; j++) {
    const int byo = 14 + ((SIN[((j * 56) + bb2) & 1023] * 8) >> 14);
    for (int i = 0; i < 32; i++) {
      const int c = j * 32 + i;
      const int blind = BL[c];
      if (blind <= 0) {
        BG[c] = BB[c];
        continue;
      }
      const int o = c * 3;
      const int a0 = ((VA[o] >> 8) * gw) >> 8;
      const int a1 = ((VA[o + 1] >> 8) * gw) >> 8;
      const int a2 = ((VA[o + 2] >> 8) * gw) >> 8;
      int c0 = a0 + (VL[o] >> 8);
      int c1 = a1 + (VL[o + 1] >> 8);
      int c2 = a2 + (VL[o + 2] >> 8);
      // what the blind patch shows: a dim fog that keeps a third of the
      // colour beneath, so it reads as the scene draining, not as grey LEDs
      const int lum = (a0 * 77 + a1 * 150 + a2 * 29) >> 8;
      const int fg = ((lum * 100) >> 8) + byo + ((SIN[((i * 80) + bb1) & 1023] * 8) >> 14);
      int t0 = fg + (((a0 - lum) * 90) >> 8);
      int t1 = fg + (((a1 - lum) * 90) >> 8);
      int t2 = fg + 3 + (((a2 - lum) * 90) >> 8);
      if (t0 < 0) t0 = 0;
      if (t1 < 0) t1 = 0;
      if (t2 < 0) t2 = 0;
      int f0, f1, f2;
      if (g3 < 0) {
        const int m = -g3;
        f0 = (a0 * m + t0 * (4096 - m)) >> 12;
        f1 = (a1 * m + t1 * (4096 - m)) >> 12;
        f2 = (a2 * m + t2 * (4096 - m)) >> 12;
      } else {
        f0 = (t0 * (4096 - g3) + 2 * g3) >> 12;
        f1 = (t1 * (4096 - g3) + 2 * g3) >> 12;
        f2 = (t2 * (4096 - g3) + 3 * g3) >> 12;
      }
      c0 = (c0 * (256 - blind) + f0 * blind) >> 8;
      c1 = (c1 * (256 - blind) + f1 * blind) >> 8;
      c2 = (c2 * (256 - blind) + f2 * blind) >> 8;
      if (c0 > 255) c0 = 255;
      if (c1 > 255) c1 = 255;
      if (c2 > 255) c2 = 255;
      BG[c] = (uint32_t)c0 | ((uint32_t)c1 << 10) | ((uint32_t)c2 << 20);
    }
  }

  // every LED, two rows to a row of cells: the half grid a quarter step at a
  // time, then the arcs where a front passes
  for (int j = 0; j < 64; j++) {
    const int r0 = (j > 0 ? j - 1 : 0) * 32;
    const int r1 = j * 32;
    const int r2 = (j < 63 ? j + 1 : 63) * 32;
    for (int i = 0; i < 32; i++) {
      const uint32_t m3 = BG[r1 + i] * 3u;
      RB0[i + 1] = ((BG[r0 + i] + m3) >> 2) & 0x0ff3fcffu;
      RB1[i + 1] = ((m3 + BG[r2 + i]) >> 2) & 0x0ff3fcffu;
    }
    RB0[0] = RB0[1];
    RB1[0] = RB1[1];
    RB0[33] = RB0[32];
    RB1[33] = RB1[32];
    for (int h2 = 0; h2 < 2; h2++) {
      const int y = 2 * j + h2;
      const uint32_t* RB = h2 ? RB1 : RB0;
      const int ja = YA[y];
      const int jb = YB[y];
      const int wa = YW[y];
      const int wb = 4 - wa;
      const int yy = y >= 64 ? y - 64 : 63 - y;
      for (int i = 0; i < 32; i++) {
        const uint32_t rm = RB[i + 1] * 3u;
        RCP[2 * i] = RB[i] + rm;
        RCP[2 * i + 1] = rm + RB[i + 2];
      }
      const int crow = j * 32;
      const int tr = yy * 64;
      for (int i = 0; i < 32; i++) {
        const int cm = CM[crow + i];
        if (!cm) continue;
        const int cs = SM[crow + i];
        for (int h = 0; h < 2; h++) {
          const int x = 2 * i + h;
          const int ia = h ? i : i > 0 ? i - 1 : 0;
          const int ib = h ? (i < 31 ? i + 1 : 31) : i;
          const int xa = h ? 3 : 1;
          const int xb = 4 - xa;
          const int caa = ja * 32 + ia;
          const int cab = ja * 32 + ib;
          const int cba = jb * 32 + ia;
          const int cbb = jb * 32 + ib;
          const int waa = wa * xa;
          const int wab = wa * xb;
          const int wba = wb * xa;
          const int wbb = wb * xb;
          const uint32_t P = RCP[x];
          int c0 = (int)((P & 1023u) >> 2);
          int c1 = (int)((P >> 12) & 255u);
          int c2 = (int)((P >> 22) & 255u);
          for (int q = cm; q; q &= q - 1) {
          const int k = __builtin_ctz((unsigned)q);
          if (cs & SAME[k]) continue;
          const bool pos = fs[k] > 0;
          // the teeth: their height on the cortex, faded where they would be finer than the LEDs
          const int xm = tr + (pos ? x : 63 - x);
          const int M4 = TM[xm];
          const int a = TT[xm];
          const int16_t* dk = DK + k * 2048;
          const int16_t* ak = AK + k * 2048;
          const int e = ((dk[caa] * waa + dk[cab] * wab + dk[cba] * wba + dk[cbb] * wbb) >> 4) - RW[k];
          int el = (e * M4) >> 10;
          const int lim = pe + a;
          if (el >= lim || el <= -lim) continue;
          // where along the front, stepped across the seam behind the wave's start
          const int a0 = ak[caa];
          int a1 = ak[cab];
          int a2 = ak[cba];
          int a3 = ak[cbb];
          if (a1 - a0 > 16384) a1 -= 32768;
          else if (a0 - a1 > 16384) a1 += 32768;
          if (a2 - a0 > 16384) a2 -= 32768;
          else if (a0 - a2 > 16384) a2 += 32768;
          if (a3 - a0 > 16384) a3 -= 32768;
          else if (a0 - a3 > 16384) a3 += 32768;
          const int p8 = (((a0 * waa + a1 * wab + a2 * wba + a3 * wbb) >> 4) * RD[k]) >> 11;
          const int tri = (p8 & 255) - 128;
          const int tz = tri < 0 ? -tri : tri;
          el -= (a * (2 * tz - 128)) >> 7;
          if (el <= -pe || el >= pe) continue;
          const int pi = (el + 128) * 3;
          // where the teeth are finer than the LEDs the colour stops running
          // along them, and the small ring flickers as a whole instead
          const int lm = (lam * M4) >> 10;
          const int fine = lm <= 40 ? 0 : lm >= 72 ? 256 : (lm - 40) * 8;
          const int sh = 150 + ((SIN[(((p8 * fine) >> 6) + shv) & 1023] * 106) >> 14);
          const int v = (((fade[k] * sh * CF[pos ? x : 63 - x]) >> 16) * wt) >> 8;
          const int pc = (PRO[pi] * v) >> 8;
          const int po = (PRO[pi + 1] * v) >> 8;
          const int pn = (PRO[pi + 2] * v) >> 8;
          // gold and red outside, cyan and violet inside, shifting along each tooth
          const int s2 = 128 + (((tz * 2 - 128) * fine) >> 8);
          c0 += pc + ((po * 255 + pn * (60 + ((s2 * 80) >> 8))) >> 8);
          c1 += ((pc * 236) >> 8) + ((po * (170 - ((s2 * 100) >> 8)) + pn * (200 - ((s2 * 110) >> 8))) >> 8);
          c2 += ((pc * 205) >> 8) + ((po * (40 + ((s2 * 30) >> 8)) + pn * 255) >> 8);
        }
          if (c0 > 255) c0 = 255;
          if (c1 > 255) c1 = 255;
          if (c2 > 255) c2 = 255;
          RCP[x] = ((uint32_t)c0 << 2) | ((uint32_t)c1 << 12) | ((uint32_t)c2 << 22);
        }
      }
      for (int x = 0; x < FRAME_W; x++) {
        const uint32_t P = RCP[x];
        PFCanvas::setPixel(x, y, (uint8_t)((P & 1023u) >> 2), (uint8_t)((P >> 12) & 255u), (uint8_t)((P >> 22) & 255u));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Teichopsia
