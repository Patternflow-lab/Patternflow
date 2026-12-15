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
// Cost. setup() works out the cortex under every LED of one quarter of the
// panel once, by an integer log and a CORDIC (the other quarters are
// mirrors), into four tables of 8 KB from PFMem. Each frame the colour washes
// and the small lights are stamped on a half-size grid, 48 KB from PFMem, and
// read back by bilinear steps of a quarter. A LED then pays, for each running
// wave, one squared distance on the cortex and a compare against the wave's
// rings; only the LEDs within a dozen LEDs of a front go on to the teeth, an
// eight-step division pair (a square root far from a small wave) and one
// CORDIC for the angle. No libm call runs after setup(), and the statics
// come to about 9 KB. The clocks are 32-bit integers that wrap by themselves.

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
uint32_t RB0[32], RB1[32], RCP[64];
int XA[64], XB[64], XW[64], YA[128], YB[128], YW[128];
int RCQ[32 * 32], RCV[32 * 32];
int pg4 = -1, pec = 0, rpe = -1, rlam = -1, ra0 = -1;

uint16_t* TM = nullptr; // LEDs per cortex unit under each LED of the lower right quarter, Q4
int32_t* VA = nullptr;  // the washes on the half grid
int32_t* VL = nullptr;  // the small lights on the half grid
uint32_t* BG = nullptr; // the background with the blind patch over it, ten bits a colour
uint8_t* CM = nullptr;  // per cell, the fronts that pass near
uint8_t* SM = nullptr;  // per cell, the waves that have spent the tissue there
int16_t* EV = nullptr;  // per cell and wave near a front, how far past it, Q10
int16_t* PV = nullptr;  // and where along it, 256 to a tooth
uint16_t* BL = nullptr; // per cell, the deepest blind patch over it
uint8_t* VM = nullptr;  // per cell, the waves whose EV and PV it holds this frame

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
  // the quarter steps between cells: for each LED column and row, the two
  // cells it lies between and their weights, three to the nearer
  for (int x = 0; x < 64; x++) {
    const int odd = x & 1;
    int a = odd ? x >> 1 : (x >> 1) - 1;
    int b = a + 1;
    if (a < 0) a = 0;
    if (b > 31) b = 31;
    XA[x] = a;
    XB[x] = b;
    XW[x] = odd ? 3 : 1;
  }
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
  if (!VA) VA = (int32_t*)PFMem::alloc((size_t)32 * 64 * 3 * sizeof(int32_t));
  if (!VL) VL = (int32_t*)PFMem::alloc((size_t)32 * 64 * 3 * sizeof(int32_t));
  if (!BG) BG = (uint32_t*)PFMem::alloc((size_t)32 * 64 * sizeof(uint32_t));
  if (!CM) CM = (uint8_t*)PFMem::alloc((size_t)32 * 64);
  if (!SM) SM = (uint8_t*)PFMem::alloc((size_t)32 * 64);
  if (!EV) EV = (int16_t*)PFMem::alloc((size_t)32 * 64 * NFM * sizeof(int16_t));
  if (!PV) PV = (int16_t*)PFMem::alloc((size_t)32 * 64 * NFM * sizeof(int16_t));
  if (!BL) BL = (uint16_t*)PFMem::alloc((size_t)32 * 64 * sizeof(uint16_t));
  if (!VM) VM = (uint8_t*)PFMem::alloc((size_t)32 * 64);
  if (!TM || !VA || !VL || !BG || !CM || !SM || !EV || !PV || !BL || !VM) return;
  buildTables();
  for (int k = 0; k < NFM; k++) {
    act[k] = fs[k] = fu[k] = fv[k] = fR[k] = fc[k] = fend[k] = fab[k] = fsm[k] = fw[k] = 0;
  }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  for (int b = 0; b < NB; b++) {
    // one wash to each ninth of the panel to begin with
    bx[b] = ((b % 3) * 11 + (int)(hashv(b, 1, seedv) % 11u)) << 20;
    by[b] = ((b / 3) * 21 + (int)(hashv(b, 2, seedv) % 21u)) << 20;
    bvx[b] = (int)(hashv(b, 3, seedv) % 260u) - 130;
    bvy[b] = (int)(hashv(b, 4, seedv) % 360u) - 180;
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
  nf = 3;
  pg4 = rpe = rlam = ra0 = -1;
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
        fw[k] = 3000 + (int)(rnd() % 11000u) + (k >= 3 ? 6000 : 0);
      }
    } else if (k < nf) {
      fw[k] -= ms;
      if (fw[k] <= 0) newWave(k, 0);
    }
  }

  // the colour washes and the small lights drift
  for (int b = 0; b < NB; b++) {
    bx[b] += bvx[b] * ms;
    by[b] += bvy[b] * ms;
    if ((bx[b] < -(4 << 20) && bvx[b] < 0) || (bx[b] > (36 << 20) && bvx[b] > 0)) bvx[b] = -bvx[b];
    if ((by[b] < -(4 << 20) && bvy[b] < 0) || (by[b] > (68 << 20) && bvy[b] > 0)) bvy[b] = -bvy[b];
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
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &onset, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fronts, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &scotoma, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &teeth, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// the view: washes and lights on a half-size grid
static void view() {
  for (int i = 0; i < 32 * 64 * 3; i++) {
    VA[i] = 0;
    VL[i] = 0;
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
    for (int j = j0; j <= j1; j++) {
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
    for (int j = j0; j <= j1; j++) {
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
}

// the arc across its width, LED/16 from -8 to 8, with the fringes and the
// echo lines the Teeth knob brings
static int bump(int e, int c, int w) {
  const int d = e - c;
  if (d >= w || d <= -w) return 0;
  const int v = ((w * w - d * d) * 255) / (w * w);
  return (v * v) >> 8;
}
static int profile() {
  const int g4 = k4s + 4096;
  // worked out again only when the knob has moved
  if (g4 == pg4) return pec;
  pg4 = g4;
  const int cw = 9 + ((g4 * 5) >> 12);
  const int fw4 = (g4 * 22) >> 12;
  const int hw = 4 + ((fw4 * 3) >> 2);
  for (int i = 0; i < 256; i++) {
    const int e = i - 128;
    const int core = bump(e, 0, cw);
    const int out = bump(e, 16, hw);
    const int inn = bump(e, -16, hw);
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
  view();
  const int pe = profile();
  const int g3 = k3s;
  const int D = (41722 * lam) >> 10;
  const int A0 = (amp * lam) >> 8;
  // the arc's weight: a faint thread with no teeth, a heavy line with tall ones
  const int wt = 80 + (((k4s + 4096) * 200) >> 12);

  // How far from a front, on the cortex, a cell can still be lit by its
  // teeth; and three LEDs further, how far it has to know where the front is
  // for the LEDs round a lit cell to step to it.
  if (pe != rpe || lam != rlam || A0 != ra0) {
    rpe = pe;
    rlam = lam;
    ra0 = A0;
    for (int c = 0; c < 32 * 32; c++) {
      RCQ[c] = ((pe + teethh(A0, CMT[c]) + 24) * CI[c] * 5) >> 10;
      RCV[c] = RCQ[c] + ((CI[c] * 3) >> 4);
    }
  }

  // Each wave lays over the half grid, in its own half of the field: its
  // blind patch, the tissue it has spent (where another wave's arc stops),
  // the band its front passes through, and near that, how far past the front
  // each cell is and where along it, so an LED only steps between cells.
  for (int c = 0; c < 32 * 64; c++) {
    BL[c] = 0;
    CM[c] = 0;
    SM[c] = 0;
    VM[c] = 0;
  }
  int fk[NFM];
  int nk = 0;
  int fade[NFM], RD[NFM], IR2[NFM], JT[NFM], SAME[NFM];
  for (int k = 0; k < NFM; k++) {
    fade[k] = RD[k] = IR2[k] = JT[k] = SAME[k] = 0;
    if (!act[k]) continue;
    fk[nk++] = k;
    const int R = fR[k] >> 14;
    const int r2 = R * R;
    const int rr = R - 40 > 0 ? R - 40 : 0;
    const int rt = R - T10 > 0 ? R - T10 : 0;
    const int rh = R - T10 - H10 > 0 ? R - T10 - H10 : 0;
    const int rf = R - T10 - H10 - 300 > 0 ? R - T10 - H10 - 300 : 0;
    const int rr2 = rr * rr;
    const int rt2 = rt * rt;
    const int rh2 = rh * rh;
    const int rf2 = rf * rf;
    const int iR = r2 > rr2 ? (1 << 24) / (r2 - rr2) : 0;
    const int iH = rt2 > rh2 ? (1 << 24) / (rt2 - rh2) : 0;
    const int ab = fab[k];
    const int ae = ab + 200;
    const int ab2 = ab * ab;
    const int ae2 = ae * ae;
    const int iA = (1 << 24) / (ae2 - ab2);
    int f = R < 120 ? (R * 256) / 120 : 256;
    if (R > ab) f = R > ae ? 0 : (f * (ae - R)) / 200;
    fade[k] = f;
    RD[k] = (R << 12) / D;
    IR2[k] = (1 << 20) / (2 * R + 1);
    JT[k] = RD[k] << 4;
    const int bit = 1 << k;
    const bool pos = fs[k] > 0;
    const int u0 = fu[k];
    const int v0 = fv[k];
    for (int j = 0; j < 64; j++) {
      const int row = (j >= 32 ? j - 32 : 31 - j) * 32;
      const int sv = j >= 32 ? 1 : -1;
      // m counts cells out from the meridian on the wave's side; the column
      // just past it only knows the front, for the LEDs that step to it
      for (int m = 14; m < 32; m++) {
        const int c = j * 32 + (pos ? m : 31 - m);
        const int ci = row + m;
        const int du = CU[ci] - u0;
        const int dv = sv * CV[ci] - v0;
        const int d2 = du * du + dv * dv;
        if (f) {
          const int rv = RCV[ci];
          const int hv = R + rv;
          const int lv = R - rv;
          if (d2 < hv * hv && (lv <= 0 || d2 > lv * lv)) {
            VM[c] |= (uint8_t)bit;
            // the distance past the front, by two divisions near it and a square root far off
            int e;
            if (d2 > 4 * r2) {
              e = isqrt(d2) - R;
            } else {
              const int X = d2 - r2;
              const int e1 = ((X >> 4) * IR2[k]) >> 16;
              e = X / (2 * R + 1 + e1);
            }
            EV[c * NFM + k] = (int16_t)(e > 32767 ? 32767 : e);
            const int ph = fsm[k] ? fatan(-du, -dv) : fatan(du, dv);
            PV[c * NFM + k] = (int16_t)((ph * RD[k]) >> 12);
            const int rc = RCQ[ci];
            const int hi = R + rc;
            const int lo = R - rc;
            if (m > 14 && d2 < hi * hi && (lo <= 0 || d2 > lo * lo)) CM[c] |= (uint8_t)bit;
          }
        }
        if (m > 14 && d2 < r2) {
          if (d2 >= rh2) {
            int b;
            if (d2 >= rr2) b = ((r2 - d2) * iR) >> 16;
            else if (d2 >= rt2) b = 256;
            else b = ((d2 - rh2) * iH) >> 16;
            if (d2 > ab2) b = d2 >= ae2 ? 0 : (b * (((ae2 - d2) * iA) >> 16)) >> 8;
            b = (b * CFC[m]) >> 8;
            if (b > BL[c]) BL[c] = (uint16_t)b;
          }
          if (d2 > rf2 && d2 < ae2) SM[c] |= (uint8_t)bit;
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
    const int byo = 24 + ((SIN[((j * 56) + bb2) & 1023] * 8) >> 14);
    for (int i = 0; i < 32; i++) {
      const int c = j * 32 + i;
      const int o = c * 3;
      const int a0 = VA[o] >> 8;
      const int a1 = VA[o + 1] >> 8;
      const int a2 = VA[o + 2] >> 8;
      int c0 = a0 + (VL[o] >> 8);
      int c1 = a1 + (VL[o + 1] >> 8);
      int c2 = a2 + (VL[o + 2] >> 8);
      const int blind = BL[c];
      if (blind > 0) {
        // what the blind patch shows
        const int lum = (a0 * 77 + a1 * 150 + a2 * 29) >> 8;
        const int fg = ((lum * 100) >> 8) + byo + ((SIN[((i * 80) + bb1) & 1023] * 8) >> 14);
        int f0, f1, f2;
        if (g3 < 0) {
          const int m = -g3;
          f0 = (a0 * m + fg * (4096 - m)) >> 12;
          f1 = (a1 * m + fg * (4096 - m)) >> 12;
          f2 = (a2 * m + (fg + 3) * (4096 - m)) >> 12;
        } else {
          f0 = (fg * (4096 - g3) + 2 * g3) >> 12;
          f1 = (fg * (4096 - g3) + 2 * g3) >> 12;
          f2 = ((fg + 3) * (4096 - g3) + 3 * g3) >> 12;
        }
        c0 = (c0 * (256 - blind) + f0 * blind) >> 8;
        c1 = (c1 * (256 - blind) + f1 * blind) >> 8;
        c2 = (c2 * (256 - blind) + f2 * blind) >> 8;
      }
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
      RB0[i] = ((BG[r0 + i] + m3) >> 2) & 0x0ff3fcffu;
      RB1[i] = ((m3 + BG[r2 + i]) >> 2) & 0x0ff3fcffu;
    }
    for (int h2 = 0; h2 < 2; h2++) {
      const int y = 2 * j + h2;
      const uint32_t* RB = h2 ? RB1 : RB0;
      const int ja = YA[y];
      const int jb = YB[y];
      const int wa = YW[y];
      const int wb = 4 - wa;
      const int yy = y >= 64 ? y - 64 : 63 - y;
      for (int i = 0; i < 32; i++) {
        const uint32_t rm = RB[i] * 3u;
        RCP[2 * i] = RB[i > 0 ? i - 1 : 0] + rm;
        RCP[2 * i + 1] = rm + RB[i < 31 ? i + 1 : 31];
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
          // the waves the four cells round this LED all know
          const int ok = cm & VM[ja * 32 + ia] & VM[ja * 32 + ib] & VM[jb * 32 + ia] & VM[jb * 32 + ib];
          if (!ok) continue;
          const int caa = (ja * 32 + ia) * NFM;
          const int cab = (ja * 32 + ib) * NFM;
          const int cba = (jb * 32 + ia) * NFM;
          const int cbb = (jb * 32 + ib) * NFM;
          const int waa = wa * xa;
          const int wab = wa * xb;
          const int wba = wb * xa;
          const int wbb = wb * xb;
          const uint32_t P = RCP[x];
          int c0 = (int)((P & 1023u) >> 2);
          int c1 = (int)((P >> 12) & 255u);
          int c2 = (int)((P >> 22) & 255u);
          for (int q = ok; q; q &= q - 1) {
          const int k = __builtin_ctz((unsigned)q);
          if (cs & SAME[k]) continue;
          const bool pos = fs[k] > 0;
          // the teeth: their height on the cortex, faded where they would be finer than the LEDs
          const int M4 = TM[tr + (pos ? x : 63 - x)];
          const int a = teethh(A0, M4);
          const int e = (EV[caa + k] * waa + EV[cab + k] * wab + EV[cba + k] * wba + EV[cbb + k] * wbb) >> 4;
          int el = (e * M4) >> 10;
          const int lim = pe + a;
          if (el >= lim || el <= -lim) continue;
          // where along the front, stepped across the seam behind the wave's start
          const int jt = JT[k];
          const int jh = jt >> 1;
          const int p0 = PV[caa + k];
          int p1 = PV[cab + k];
          int p2 = PV[cba + k];
          int p3 = PV[cbb + k];
          if (p1 - p0 > jh) p1 -= jt;
          else if (p0 - p1 > jh) p1 += jt;
          if (p2 - p0 > jh) p2 -= jt;
          else if (p0 - p2 > jh) p2 += jt;
          if (p3 - p0 > jh) p3 -= jt;
          else if (p0 - p3 > jh) p3 += jt;
          const int p8 = (p0 * waa + p1 * wab + p2 * wba + p3 * wbb) >> 4;
          const int tri = (p8 & 255) - 128;
          const int tz = tri < 0 ? -tri : tri;
          el -= (a * (2 * tz - 128)) >> 7;
          if (el <= -128 || el >= 128) continue;
          const int pi = (el + 128) * 3;
          const int sh = 150 + ((SIN[(p8 * 4 + shv) & 1023] * 106) >> 14);
          const int v = (((fade[k] * sh * CF[pos ? x : 63 - x]) >> 16) * wt) >> 8;
          const int pc = (PRO[pi] * v) >> 8;
          const int po = (PRO[pi + 1] * v) >> 8;
          const int pn = (PRO[pi + 2] * v) >> 8;
          // gold and red outside, cyan and violet inside, shifting along each tooth
          const int s2 = tz * 2;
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
