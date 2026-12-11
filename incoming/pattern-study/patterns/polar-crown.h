// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Polar Crown
// Author:  patternflow-lab
// Lineage: the clusters of cyclones Juno found round Jupiter's poles in 2017, eight round one in the north and five round one in the south, and the sixth cyclone that joined the southern ring in late 2019 (from memory, not checked); the planet, its colours and its tilt are invented; each cyclone moves as a shielded point vortex, carried round the others by their swirl, drawn poleward by the beta drift and held off by the shields, integrated in fixed point; each is drawn as a logarithmic spiral with an eyewall, its height field lit by the low Sun with a shadow swept along the Sun's azimuth; original, pattern round 422
// Twin:    incoming/pattern-study/patterns/polar-crown.js (the JavaScript is the source of truth)
//
// The device's copy of Polar Crown, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once. update()
// moves at most fourteen storms as point vortices in 20 ms steps, each
// against the thirteen others by two table reads. draw() keeps a 64 by 64
// height map over the polar cap and rebuilds it over two frames: on even
// frames it clears it and adds each storm's spiral over the cells it covers
// (one arc tangent by a table and a divide, one log by a table), the eddies
// and the towers; on odd frames it lights it in one sweep a row from the
// Sun's side, carrying the horizon for the shadows. Where each LED falls on
// the sphere is cached a LED at a time and rebuilt eight rows a frame, or
// whole when the view or the Sun's azimuth moves far. The panel pass reads
// the lit map with four packed taps inside the cap, shares the zone and
// belt colours over 2 by 2 blocks outside it, and adds the lightning from a
// flash table. No libm call runs after setup() and nothing is allocated.
// PFMem gives the 200 KB the map, the lit map, the geometry cache and the
// tables take, in one block.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PolarCrown {
const char* NAME = "Polar Crown";
const char* const KNOB_LABELS[4] = {"Cyclones", "Sun", "View", "Swirl"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int CX8 = 256;  // the planet's centre, in eighths of an LED
constexpr int CY8 = 576;
constexpr int SXM = 9709;  // eighths of an LED to Q12 of the radius (54 LEDs), times 1024
constexpr int MAPC = 88;   // one map cell, Q12 of the radius
constexpr int MAPR = 32 * MAPC;
constexpr int IN2 = 6039798;
constexpr int OUT2 = 7644119;
constexpr int NC = 14;  // storm slots
constexpr int NE = 18;  // eddy slots
constexpr int NT = 8;   // tower slots
constexpr int NF = 4;   // lightning slots
constexpr int QMAX = 466;
constexpr int STEP = 20;
constexpr int NQ = 4097;

// knobs, opening where the Lab opens them
float cycK = 5.0f;
float sunK = 2.0f;
float viewK = 0.0f;
float swirlK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int16_t ATN[257];
static int32_t RCP[520];
static int16_t ASN[1025];
static int16_t BUMP[65];
static int16_t LG[QMAX + 1];
static int16_t ENV[QMAX + 1], EYE[QMAX + 1], EYD[QMAX + 1], OWN[QMAX + 1];
static int16_t SPW[1024];
static int16_t TOW[257];
static int32_t EX[512];
static int16_t LT[290];
static uint8_t LCR[65], LCG[65], LCB[65];
static uint8_t PAL[3 * 64 * 3];
static uint8_t BR[513], BG[513], BB[513];
static int8_t BWV[513];
static int16_t BWD[513];
static int16_t LD[65], HZ[65];
static int16_t GLW[160];
static uint16_t TANT[513];
// from PFMem
static int16_t* SQ = nullptr;   // the sphere's depth by 1 - r^2, 4097
static int16_t* WT = nullptr;   // the cap's depth at each map cell, 4096
static int16_t* REP = nullptr;  // the shields' push by squared distance, 4097
static int16_t* SWT = nullptr;  // the shielded swirl by squared distance, 4097
static int32_t* MH = nullptr;   // the height map, 64 by 64
static int16_t* MW = nullptr;   // how much the strongest storm owns each cell
static uint8_t* MI = nullptr;   // whose palette each cell takes
static uint32_t* MRG = nullptr; // the lit map: red and green in one word
static uint8_t* MB = nullptr;   // and blue
// the panel's geometry, LED by LED: map cell, its weights, how much of the map, depth, and the latitude and longitude of the zones
static int16_t* GC = nullptr;
static uint16_t* GF = nullptr;
static uint16_t* GW = nullptr;
static uint8_t* GM = nullptr;
static int16_t* GU = nullptr;
static int16_t* GZ = nullptr;
static int16_t* GB = nullptr;
static int16_t* GLL = nullptr;
static uint8_t ROWA[64], ROWB[64];

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// whether the clock t has reached x, across the wrap
static inline bool due(uint32_t t, uint32_t x) { return (int32_t)(t - x) >= 0; }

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

static int floorDiv(int a, int b) {
  int q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }

// the angle of (u, v) in steps of a 1024 turn; |u| and |v| under 520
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

static int bell(int x, int c, int w) {
  const int d = x < c ? c - x : x - c;
  if (d >= w) return 0;
  return BUMP[(d * 64) / w];
}

static int lit(int L) {
  int i = (L + 256) >> 4;
  if (i < 0) i = 0;
  else if (i > 289) i = 289;
  return LT[i];
}

static const int PALK[3][20] = {
  {0, 6, 9, 18, 16, 18, 25, 42, 30, 54, 62, 78, 44, 130, 128, 124, 63, 220, 216, 206},
  {0, 20, 14, 20, 14, 60, 46, 44, 28, 150, 124, 98, 40, 226, 198, 156, 63, 255, 244, 220},
  {0, 10, 16, 36, 14, 30, 50, 84, 28, 96, 126, 162, 40, 186, 210, 228, 63, 245, 250, 255},
};
static const int LCK[20] = {0, 255, 168, 120, 4, 255, 200, 150, 10, 255, 226, 190, 22, 255, 242, 222, 64, 255, 248, 236};
static const int BLAT[48] = {
  -1024, 50, 60, 80, -600, 50, 60, 80, -470, 92, 90, 90, -330, 72, 62, 60, -170, 116, 110, 100, -60, 84, 70, 60, 60, 120, 114, 104,
  180, 82, 68, 58, 320, 104, 100, 96, 450, 64, 68, 78, 560, 50, 60, 80, 1024, 50, 60, 80,
};
static const int RING[5] = {27330, 28574, 29753, 30802, 31653};
// a lightning flash over its life in 32 steps: a stroke, a dark gap, a second stroke, the afterglow
static const uint8_t FLP[33] = {255, 255, 200, 90, 40, 30, 60, 220, 240, 180, 120, 80, 60, 45, 35, 28, 22, 17, 13, 10, 8, 6, 5, 4, 3, 2, 2, 1, 1, 0, 0, 0, 0};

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
    int j = 0;
    for (int q = 0; q <= 256; q++) {
      while (j < 128 && SIN[j + 1] * 256 <= q * SIN[(j + 1 + 256) & 1023]) j++;
      int k = j;
      if (j < 128) {
        const int e0 = q * SIN[(j + 256) & 1023] - SIN[j] * 256;
        const int e1 = SIN[j + 1] * 256 - q * SIN[(j + 1 + 256) & 1023];
        if (e1 < e0) k = j + 1;
      }
      ATN[q] = (int16_t)k;
    }
  }
  RCP[0] = 0;
  for (int i = 1; i < 520; i++) RCP[i] = 16777216 / i;
  for (int i = 0; i <= 4096; i++) SQ[i] = (int16_t)isqrt(i * 4096);
  for (int k = 0; k <= 1024; k++) {
    const int z = (k - 512) * 32;
    const int az = z < 0 ? -z : z;
    int lo = 0;
    int hi = 65536;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sinA(m) <= az) lo = m;
      else hi = m;
    }
    ASN[k] = (int16_t)(z < 0 ? -(lo >> 6) : lo >> 6);
  }
  for (int i = 0; i <= 64; i++) BUMP[i] = (int16_t)((16384 + SIN[(i * 8 + 256) & 1023]) >> 7);
  {
    const int K2 = 10680666;
    int a = 0;
    LG[256] = 0;
    for (int q = 257; q <= QMAX; q++) {
      a += K2 / (2 * q - 1);
      LG[q] = (int16_t)(a >> 16);
    }
    a = 0;
    for (int q = 255; q >= 1; q--) {
      a -= K2 / (2 * q + 1);
      LG[q] = (int16_t)(a >> 16);
    }
    LG[0] = LG[1];
  }
  for (int q = 0; q <= QMAX; q++) {
    const int r = isqrt(q * 256);
    int e = 0;
    if (r > 30) {
      if (r < 100) e = 256 - bell(r, 100, 70);
      else if (r < 170) e = 256;
      else e = bell(r, 170, 100);
    }
    ENV[q] = (int16_t)e;
    EYE[q] = (int16_t)(bell(r, 0, 96) - ((bell(r, 295, 60) * 90) >> 8));
    EYD[q] = (int16_t)bell(r, 0, 34);
    OWN[q] = (int16_t)(r < 240 ? 256 : r >= 330 ? 0 : ((330 - r) * 256) / 90);
  }
  for (int i = 0; i < 1024; i++) {
    const int c = (16384 + SIN[(i + 256) & 1023]) >> 7;
    SPW[i] = (int16_t)(((((c * c) >> 8) * 3) >> 1) - 128);
  }
  for (int q = 0; q <= 256; q++) TOW[q] = (int16_t)(((256 - q) * (256 - q)) >> 8);
  EX[0] = 65536;
  for (int k = 1; k < 512; k++) EX[k] = EX[k - 1] - ((EX[k - 1] * 1016) >> 16);
  for (int i = 0; i < 290; i++) {
    const int L = i * 16 - 256;
    if (L <= -256) LT[i] = 0;
    else if (L < 0) LT[i] = (int16_t)(((L + 256) * 8) >> 8);
    else {
      int k = (L * 275) >> 12;
      if (k > 511) k = 511;
      LT[i] = (int16_t)(8 + ((247 * (65536 - EX[k])) >> 16));
    }
  }
  for (int i = 0; i <= 64; i++) {
    int k = 0;
    while (k + 2 < 5 && i >= LCK[4 * (k + 1)]) k++;
    const int x0 = LCK[4 * k];
    const int x1 = LCK[4 * k + 4];
    int f = ((i - x0) * 256) / (x1 - x0);
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    LCR[i] = (uint8_t)(LCK[4 * k + 1] + (((LCK[4 * k + 5] - LCK[4 * k + 1]) * f) >> 8));
    LCG[i] = (uint8_t)(LCK[4 * k + 2] + (((LCK[4 * k + 6] - LCK[4 * k + 2]) * f) >> 8));
    LCB[i] = (uint8_t)(LCK[4 * k + 3] + (((LCK[4 * k + 7] - LCK[4 * k + 3]) * f) >> 8));
  }
  for (int p = 0; p < 3; p++) {
    const int* K = PALK[p];
    for (int i = 0; i < 64; i++) {
      int k = 0;
      while (k + 2 < 5 && i >= K[4 * (k + 1)]) k++;
      const int x0 = K[4 * k];
      const int x1 = K[4 * k + 4];
      int f = ((i - x0) * 256) / (x1 - x0);
      f = f < 0 ? 0 : f > 256 ? 256 : f;
      for (int c = 0; c < 3; c++) PAL[(p * 64 + i) * 3 + c] = (uint8_t)(K[4 * k + 1 + c] + (((K[4 * k + 5 + c] - K[4 * k + 1 + c]) * f) >> 8));
    }
  }
  for (int i = 0; i <= 512; i++) {
    const int la = i * 4 - 1024;
    int k = 0;
    while (k + 2 < 12 && la >= BLAT[4 * (k + 1)]) k++;
    const int x0 = BLAT[4 * k];
    const int x1 = BLAT[4 * k + 4];
    int f = ((la - x0) * 256) / (x1 - x0);
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    f = (((f * f) >> 8) * (768 - 2 * f)) >> 9;
    BR[i] = (uint8_t)(BLAT[4 * k + 1] + (((BLAT[4 * k + 5] - BLAT[4 * k + 1]) * f) >> 8));
    BG[i] = (uint8_t)(BLAT[4 * k + 2] + (((BLAT[4 * k + 6] - BLAT[4 * k + 2]) * f) >> 8));
    BB[i] = (uint8_t)(BLAT[4 * k + 3] + (((BLAT[4 * k + 7] - BLAT[4 * k + 3]) * f) >> 8));
    const int a = la < 0 ? -la : la;
    BWV[i] = (int8_t)(a > 560 ? 0 : a > 460 ? ((560 - a) * 7) / 100 : 7);
  }
  for (int i = 0; i <= 512; i++) {
    const int la = i * 4 - 1024;
    BWD[i] = (int16_t)(((SIN[(la * 3) & 1023] * 52) >> 14) + ((SIN[(la * 5 + 100) & 1023] * 22) >> 14));
  }
  for (int i = 0; i <= 64; i++) {
    LD[i] = (int16_t)(96 + ((160 * isqrt(i << 10)) >> 8));
    HZ[i] = (int16_t)(i < 12 ? ((12 - i) * (12 - i) * 150) / 144 : 0);
  }
  for (int k = 0; k < 160; k++) GLW[k] = (int16_t)((EX[k * 3 > 511 ? 511 : k * 3] * 150) >> 16);
  for (int i = 0; i <= 512; i++) {
    const int s = i * 8;
    const int c = isqrt(16777216 - s * s);
    int t = c > 0 ? (s * 256) / c : 65535;
    if (t < 10) t = 10;
    TANT[i] = (uint16_t)t;
  }
  for (int j = 0; j < 64; j++) {
    const int dj = 2 * j + 1 - 64;
    int a = 64;
    int b = -1;
    for (int i = 0; i < 64; i++) {
      const int di = 2 * i + 1 - 64;
      if (di * di + dj * dj <= 4356) {
        if (i < a) a = i;
        b = i;
      }
    }
    ROWA[j] = (uint8_t)a;
    ROWB[j] = (uint8_t)b;
  }
  for (int j = 0; j < 64; j++)
    for (int i = 0; i < 64; i++) {
      const int u = (2 * i + 1) * 44 - MAPR;
      const int v = (2 * j + 1) * 44 - MAPR;
      const int t = 16777216 - u * u - v * v;
      WT[j * 64 + i] = (int16_t)(t > 0 ? isqrt(t) : 0);
    }
  for (int q = 0; q <= 4096; q++) {
    const int k = (q * 64) / 74;
    REP[q] = (int16_t)(k > 511 ? 0 : (EX[k] * 6623) >> 16);
    const int ka = (q * 25) >> 2;
    const int kb = q >> 3;
    const int nearv = (ka > 511 ? 65536 : 65536 - EX[ka]) >> 4;
    const int farv = (kb > 511 ? 0 : EX[kb]) >> 4;
    const int p = (nearv * farv) >> 12;
    SWT[q] = (int16_t)(q < 1 ? 1258 : (p * 12882) / (q * 4096));
  }
  tabled = true;
}

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int acc = 0;
static int seedv = 0;
static int k2s = 0, k3s = 0, k4s = 0;
static int nT = 5;
static int th = 0, w1 = 0, w2 = 0, w3 = 0, w4 = 0, w5 = 0;
static int cs[NC], cc[NC], px[NC], py[NC], g[NC], gT[NC], gN[NC], ca[NC];
static int arm[NC], pit[NC], pal[NC], psi[NC], om[NC], psf[NC], omf[NC], fd[NC], tsn[NC];
static int es[NE], ex[NE], ey[NE], ea[NE], ep[NE], eo[NE], et[NE], el[NE];
static int ts[NT], tc[NT], tr0[NT], ta0[NT], th0[NT], trd[NT], tt[NT], tl[NT];
static uint32_t nextTw = 0u, nextEd = 0u, nextNew = 0u, hold = 0u, nextNewKnob = 0u;
static int fsOn[NF], fsK[NF], fsT[NF], fsL[NF];
static uint32_t nextFl = 0u;
static int tcu = 0, tcv = 0;
// per frame
static int sL = 0, cL = 0, ce = 0, se = 0, ca0 = 0, sa0 = 0, s0 = 0, s1 = 0, s2 = 0;
static int rotC = 16384, rotS = 0, rot1024 = 0, swirl = 0;
static int lvcv = 0, azv = 0;
static bool gOk = false;
static int fc = 0;
static bool mapOk = false;
static int gLv = 0, gAz = 0, gRow = 0;
static int BD[513];
static int PBR[32], PBG[32], PBB[32], PBY[32];

void setup() {
  if (!MH) {
    constexpr int NP = W * H;
    uint8_t* blk = (uint8_t*)PFMem::alloc((size_t)4096 * 4 * 2 + 4096 * 2 + (size_t)NQ * 2 * 3 + 4096 * 2 + (size_t)NP * 2 * 5 + (size_t)NP * 2 * 2 + 4096 * 2 + NP);
    if (!blk) return;
    MH = (int32_t*)blk;
    MRG = (uint32_t*)(blk + 4096 * 4);
    MW = (int16_t*)(blk + 4096 * 8);
    SQ = MW + 4096;
    REP = SQ + NQ;
    SWT = REP + NQ;
    WT = SWT + NQ;
    GC = WT + 4096;
    GU = GC + NP;
    GZ = GU + NP;
    GB = GZ + NP;
    GLL = GB + NP;
    GF = (uint16_t*)(GLL + NP);
    GW = GF + NP;
    MI = (uint8_t*)(GW + NP);
    MB = MI + 4096;
    GM = MB + 4096;
  }
  memset(MRG, 0, 4096 * sizeof(uint32_t));
  memset(MB, 0, 4096);
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 40000u + (rnd() & 16383u);
  th = (int)(rnd() & 262143u) * 1024;
  w1 = (int)(rnd() & 262143u) * 1024;
  w2 = (int)(rnd() & 262143u) * 1024;
  w3 = (int)(rnd() & 262143u) * 1024;
  w4 = (int)(rnd() & 262143u) * 1024;
  w5 = (int)(rnd() & 262143u) * 1024;
  first = true;
  tr = 0u;
  acc = 0;
  k2s = k3s = k4s = 0;
  nT = 5;
  gOk = false;
  gLv = gAz = gRow = 0;
  fc = 0;
  mapOk = false;
  for (int i = 0; i < NC; i++) cs[i] = cc[i] = px[i] = py[i] = g[i] = gT[i] = gN[i] = ca[i] = arm[i] = pit[i] = pal[i] = psi[i] = om[i] = psf[i] = omf[i] = fd[i] = tsn[i] = 0;
  for (int e = 0; e < NE; e++) es[e] = ex[e] = ey[e] = ea[e] = ep[e] = eo[e] = et[e] = el[e] = 0;
  for (int k = 0; k < NT; k++) ts[k] = tc[k] = tr0[k] = ta0[k] = th0[k] = trd[k] = tt[k] = tl[k] = 0;
  nextTw = nextEd = nextNew = hold = nextNewKnob = 0u;
  for (int f = 0; f < NF; f++) fsOn[f] = fsK[f] = fsT[f] = fsL[f] = 0;
  nextFl = 0u;
  built = true;
}

static int ringSize(int n, bool polar) { return polar ? 717 - 25 * (n - 5) : 716 - 54 * (n - 5); }

static void dress(int i, bool polar) {
  const uint32_t h = rnd();
  arm[i] = 2 + (int)(h % 2u);
  pit[i] = 72 + (int)((h >> 4) % 32u);
  pal[i] = polar ? 2 : 1 + (int)((h >> 9) % 2u);
  psi[i] = (int)((h >> 12) & 1023u);
  psf[i] = (int)((h >> 22) & 1023u);
  om[i] = 60 + (int)((h >> 3) % 50u);
  omf[i] = 25 + (int)((h >> 15) % 30u);
  const int gg = 3600 + (int)(rnd() % 1100u);
  g[i] = gg;
  gT[i] = gg;
  gN[i] = 0;
}

static int sizeOf(int i, int n, int sw) {
  const int a = (ringSize(n, cc[i] == 1) * (3200 + ((g[i] * 225) >> 10))) >> 12;
  return (((a * (cs[i] == 2 ? 220 : 256)) >> 8) * (256 - ((sw * 72) >> 12))) >> 8;
}

static int freeSlot() {
  for (int i = 0; i < NC; i++)
    if (cs[i] == 0) return i;
  return -1;
}

static void spawnStorm(uint32_t t) {
  const int i = freeSlot();
  if (i < 0) return;
  dress(i, false);
  const int an = (int)(rnd() & 1023u) * 256;
  px[i] = (cosA(an) * 44000) >> 14;
  py[i] = (sinA(an) * 44000) >> 14;
  cs[i] = 2;
  cc[i] = 0;
  fd[i] = 0;
  tsn[i] = 0;
  ca[i] = ringSize(nT, false) >> 1;
  g[i] = 3000 + (int)(rnd() % 900u);
  gT[i] = g[i];
  gN[i] = (int)(t + 12000u);
}

static void spawnEddy(uint32_t t) {
  int e = -1;
  for (int k = 0; k < NE; k++)
    if (es[k] == 0) {
      e = k;
      break;
    }
  if (e < 0) return;
  for (int tries = 0; tries < 4; tries++) {
    const int an = (int)(rnd() & 1023u) * 256;
    const int r = 8000 + (int)(rnd() % 34000u);
    const int x = (cosA(an) * r) >> 14;
    const int y = (sinA(an) * r) >> 14;
    bool ok = true;
    for (int i = 0; i < NC && ok; i++) {
      if (cs[i] == 0) continue;
      const int dx = (x - px[i]) >> 4;
      const int dy = (y - py[i]) >> 4;
      const int lim = (ca[i] * 270) >> 8;
      if (dx * dx + dy * dy < lim * lim) ok = false;
    }
    if (!ok) continue;
    es[e] = 1;
    ex[e] = x;
    ey[e] = y;
    ea[e] = 120 + (int)(rnd() % 110u);
    ep[e] = (int)(rnd() & 1023u);
    eo[e] = 140 + (int)(rnd() % 120u);
    et[e] = (int)t;
    el[e] = 9000 + (int)(rnd() % 14000u);
    return;
  }
}

static void spawnTower(uint32_t t) {
  int k = -1;
  for (int j = 0; j < NT; j++)
    if (ts[j] == 0) {
      k = j;
      break;
    }
  if (k < 0) return;
  int i = (int)(rnd() % (uint32_t)NC);
  int n = 0;
  while (cs[i] != 1 && n < NC) {
    i = (i + 1) % NC;
    n++;
  }
  if (cs[i] != 1) return;
  ts[k] = 1;
  tc[k] = i;
  tr0[k] = 40 + (int)(rnd() % 170u);
  ta0[k] = (int)(rnd() & 1023u);
  th0[k] = 300 + (int)(rnd() % 360u);
  trd[k] = 16 + (int)(rnd() % 12u);
  tt[k] = (int)t;
  tl[k] = 3500 + (int)(rnd() % 4500u);
}

static void init(uint32_t t, int n) {
  for (int i = 0; i < NC; i++) cs[i] = 0;
  dress(0, true);
  cs[0] = 1;
  cc[0] = 1;
  px[0] = ((int)(rnd() & 2047u) - 1024) * 2;
  py[0] = ((int)(rnd() & 2047u) - 1024) * 2;
  fd[0] = 4096;
  g[0] = 4600 + (int)(rnd() % 600u);
  gT[0] = g[0];
  ca[0] = sizeOf(0, n, k4s);
  const int r0 = RING[n - 5];
  const int a0 = (int)(rnd() & 1023u) * 256;
  for (int k = 0; k < n; k++) {
    const int i = k + 1;
    dress(i, false);
    const int an = a0 + (k * 262144) / n + ((int)(rnd() & 4095u) - 2048) * 2;
    px[i] = (cosA(an) * r0) >> 14;
    py[i] = (sinA(an) * r0) >> 14;
    cs[i] = 1;
    cc[i] = 0;
    fd[i] = 4096;
    ca[i] = sizeOf(i, n, k4s);
    gN[i] = (int)(t + 2000u + rnd() % 14000u);
  }
  gN[0] = (int)(t + 5000u);
  for (int e = 0; e < NE; e++) es[e] = 0;
  for (int k = 0; k < NT; k++) ts[k] = 0;
  for (int e = 0; e < 8; e++) spawnEddy(t - rnd() % 9000u);
  for (int k = 0; k < 4; k++) spawnTower(t - rnd() % 4000u);
  nextTw = t + 900u;
  nextEd = t + 700u;
  nextNew = t + 30000u + rnd() % 15000u;
  hold = 0u;
  for (int f = 0; f < NF; f++) fsOn[f] = 0;
  nextFl = t + 1500u;
}

// the storms' motion over one 20 ms step
static void step(int sw) {
  const int swk = 256 + ((sw * 128) >> 12);
  for (int i = 0; i < NC; i++) {
    if (cs[i] == 0) continue;
    int vx = -((px[i] * 66) >> 16);
    int vy = -((py[i] * 66) >> 16);
    for (int j = 0; j < NC; j++) {
      if (j == i || cs[j] == 0) continue;
      const int dx = (px[i] - px[j]) >> 4;
      const int dy = (py[i] - py[j]) >> 4;
      const int q = (dx * dx + dy * dy) >> 14;
      if (q > 4096) continue;
      const int gj = (g[j] * fd[j]) >> 12;
      const int e = (REP[q] * gj) >> 12;
      vx += (dx * e) >> 16;
      vy += (dy * e) >> 16;
      const int s = (((SWT[q] * gj) >> 12) * swk) >> 8;
      vx -= (dy * s) >> 16;
      vy += (dx * s) >> 16;
    }
    if (cs[i] == 3) {
      vx += (px[i] * 110) >> 16;
      vy += (py[i] * 110) >> 16;
    }
    px[i] += vx;
    py[i] += vy;
    if (cc[i] == 0) {
      const int r2 = (px[i] >> 4) * (px[i] >> 4) + (py[i] >> 4) * (py[i] >> 4);
      if (r2 > 12960000) cs[i] = 0;
    }
  }
  for (int e = 0; e < NE; e++) {
    if (es[e] == 0) continue;
    int vx = 0;
    int vy = 0;
    for (int j = 0; j < NC; j++) {
      if (cs[j] == 0) continue;
      const int dx = (ex[e] - px[j]) >> 4;
      const int dy = (ey[e] - py[j]) >> 4;
      const int q = (dx * dx + dy * dy) >> 14;
      if (q > 4096) continue;
      const int gj = (g[j] * fd[j]) >> 12;
      const int s = (((SWT[q] * gj) >> 12) * swk) >> 6;
      vx -= (dy * s) >> 16;
      vy += (dx * s) >> 16;
    }
    ex[e] += vx;
    ey[e] += vy;
  }
}

static void advance(float dt) {
  const float k1 = cycK < 5.0f ? 5.0f : cycK > 9.0f ? 9.0f : cycK;
  const float k2 = sunK < 0.0f ? 0.0f : sunK > 4.0f ? 4.0f : sunK;
  const float k3 = viewK < -1.0f ? -1.0f : viewK > 1.0f ? 1.0f : viewK;
  const float k4 = swirlK < -1.0f ? -1.0f : swirlK > 1.0f ? 1.0f : swirlK;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int nTk = PFMath::ifloor(k1 + 0.5f);
  const int t2 = PFMath::ifloor(k2 * 1024.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    nT = nTk;
    init(t, nTk);
  } else {
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
    nT = nTk;
  }
  const int sw = k4s;
  th = (th + ms * 1032) & 0x0fffffff;
  w1 = (w1 + ms * 1551) & 0x0fffffff;
  w2 = (w2 + ms * 4401) & 0x0fffffff;
  w3 = (w3 + ms * 1272) & 0x0fffffff;
  w4 = (w4 + ms * 3016) & 0x0fffffff;
  w5 = (w5 + ms * 1959) & 0x0fffffff;
  const int lv = 49516 + ((k3s * (k3s < 0 ? 26214 : 16020)) >> 12) + ((sinA(w1 >> 10) * 4369) >> 14) + ((sinA(w2 >> 10) * 1820) >> 14);
  const int lvc = lv > 65536 ? 65536 : lv;
  lvcv = lvc;
  sL = sinA(lvc);
  cL = cosA(lvc);
  const int elv = -4369 + ((k2s * 6554) >> 10) + ((sinA(w5 >> 10) * 2185) >> 14);
  ce = cosA(elv);
  se = sinA(elv);
  const int az = -40050 + ((sinA(w3 >> 10) * 8738) >> 14) + ((sinA(w4 >> 10) * 2913) >> 14);
  azv = az;
  ca0 = cosA(az);
  sa0 = sinA(az);
  s0 = (ce * ca0) >> 14;
  s1 = (ce * sa0) >> 14;
  s2 = se;
  const int rot = ((th >> 10) - az) & 262143;
  rotC = cosA(rot);
  rotS = sinA(rot);
  rot1024 = rot >> 8;
  swirl = sw;

  for (int i = 0; i < NC; i++) {
    if (cs[i] == 0) continue;
    tsn[i] += ms;
    if (due(t, (uint32_t)gN[i])) {
      gT[i] = cc[i] ? 4300 + (int)(rnd() % 1200u) : 3300 + (int)(rnd() % 1600u);
      gN[i] = (int)(t + 9000u + rnd() % 14000u);
    }
    g[i] += ((gT[i] - g[i]) * ms) / 6000;
    const int aT = sizeOf(i, nT, sw);
    ca[i] += ((aT - ca[i]) * ms) / 3000;
    if (cs[i] == 2) {
      fd[i] += ms;
      if (fd[i] > 4096) fd[i] = 4096;
      const int r2 = (px[i] >> 4) * (px[i] >> 4) + (py[i] >> 4) * (py[i] >> 4);
      const int rr = (RING[nT - 5] >> 4) + 300;
      if (tsn[i] > 6000 && r2 < rr * rr) {
        cs[i] = 1;
        tsn[i] = 0;
      }
      if (tsn[i] > 40000) {
        cs[i] = 1;
        tsn[i] = 0;
      }
    } else if (cs[i] == 3) {
      fd[i] -= (ms * 4096) / 14000;
      if (fd[i] <= 0) cs[i] = 0;
    }
    const int spin = 256 + ((sw * 160) >> 12);
    psi[i] = (psi[i] + ((ms * om[i] * spin) >> 8)) & 1048575;
    psf[i] = (psf[i] + ((ms * omf[i] * spin) >> 8)) & 1048575;
  }
  int nRing = 0;
  int nIn = 0;
  int nOut = 0;
  for (int i = 0; i < NC; i++) {
    if (cs[i] == 0 || cc[i]) continue;
    if (cs[i] == 3) nOut++;
    else nRing++;
    if (cs[i] == 2) nIn++;
  }
  if (nRing < nT && nIn == 0 && due(t, nextNewKnob)) {
    spawnStorm(t);
    nextNewKnob = t + 1500u;
  } else if (nRing > nT && nOut == 0 && nIn == 0 && due(t, hold)) {
    int w = -1;
    for (int i = 0; i < NC; i++)
      if (cs[i] == 1 && !cc[i] && (w < 0 || g[i] < g[w])) w = i;
    if (w >= 0) {
      cs[w] = 3;
      tsn[w] = 0;
    }
  }
  if (due(t, nextNew)) {
    if (nRing == nT && nIn == 0 && nOut == 0) {
      spawnStorm(t);
      hold = t + 48000u;
    }
    nextNew = t + 100000u + rnd() % 70000u;
  }
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step(sw);
  }
  for (int e = 0; e < NE; e++) {
    if (es[e] == 0) continue;
    ep[e] = (ep[e] + ms * eo[e]) & 1048575;
    const int age = (int)(t - (uint32_t)et[e]);
    const int r2 = (ex[e] >> 4) * (ex[e] >> 4) + (ey[e] >> 4) * (ey[e] >> 4);
    if (age > el[e] || r2 > 8000000) es[e] = 0;
  }
  if (due(t, nextEd)) {
    spawnEddy(t);
    nextEd = t + 500u + rnd() % (uint32_t)(900 - ((sw * 300) >> 12));
  }
  for (int k = 0; k < NT; k++) {
    if (ts[k] == 0) continue;
    if ((int)(t - (uint32_t)tt[k]) > tl[k] || cs[tc[k]] != 1) ts[k] = 0;
  }
  if (due(t, nextTw)) {
    spawnTower(t);
    nextTw = t + 1100u + rnd() % 1900u;
  }
  // lightning in the towers, seen only where the storm is in night; the swirl makes it come more often
  for (int f = 0; f < NF; f++) {
    if (fsOn[f] == 0) continue;
    if ((int)(t - (uint32_t)fsT[f]) >= fsL[f] || ts[fsK[f]] == 0) fsOn[f] = 0;
  }
  if (due(t, nextFl)) {
    int f = -1;
    for (int j = 0; j < NF; j++)
      if (fsOn[j] == 0) {
        f = j;
        break;
      }
    int k = (int)(rnd() % (uint32_t)NT);
    int n = 0;
    while (ts[k] == 0 && n < NT) {
      k = (k + 1) % NT;
      n++;
    }
    if (f >= 0 && ts[k] != 0) {
      fsOn[f] = 1;
      fsK[f] = k;
      fsT[f] = (int)t;
      fsL[f] = 300 + (int)(rnd() % 260u);
    }
    nextFl = t + 400u + rnd() % (uint32_t)(1700 - ((sw * 700) >> 12));
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &cycK, 5.0f, 9.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &sunK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &viewK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &swirlK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !MH) return;
  advance(dt);
}

// one storm's spiral into the height map
static void drawStorm(int i) {
  const int X = px[i] >> 4;
  const int Y = py[i] >> 4;
  const int U = (X * rotC - Y * rotS) >> 14;
  const int V = (X * rotS + Y * rotC) >> 14;
  const int cu = ((U + MAPR) * 2979) >> 14;
  const int cv = ((V + MAPR) * 2979) >> 14;
  const int ar = (ca[i] * 2979) >> 14;
  if (ar < 8) return;
  const int lim = (ar * 346) >> 8;
  int i0 = (cu - lim) >> 4;
  int i1 = (cu + lim) >> 4;
  int j0 = (cv - lim) >> 4;
  int j1 = (cv + lim) >> 4;
  if (i0 < 0) i0 = 0;
  if (j0 < 0) j0 = 0;
  if (i1 > 63) i1 = 63;
  if (j1 > 63) j1 = 63;
  const int invq = 16777216 / (ar * ar);
  const int sw = swirl;
  const int gf = (g[i] * fd[i]) >> 16;
  const int armA = (gf * (250 + ((sw * 80) >> 12))) >> 8;
  const int eyeA = (gf * (230 + ((sw * 120) >> 12))) >> 8;
  const int eyeD = sw > 0 ? (gf * ((sw * 300) >> 12)) >> 8 : 0;
  const int filA = (gf * (44 - ((sw * 36) >> 12))) >> 8;
  const int bodyA = (gf * 150) >> 8;
  const int pt = (pit[i] * (256 + ((sw * 100) >> 12))) >> 8;
  const int m = arm[i];
  const int ph0 = (psi[i] >> 10) + m * rot1024;
  const int phf = (psf[i] >> 10) + (2 * m + 1) * rot1024;
  const int pl = pal[i];
  const int own = fd[i] >> 4;
  for (int j = j0; j <= j1; j++) {
    const int dv = j * 16 + 8 - cv;
    const int dv2 = dv * dv;
    const int row = j * 64;
    for (int k = i0; k <= i1; k++) {
      const int du = k * 16 + 8 - cu;
      const int q = ((du * du + dv2) * invq) >> 16;
      if (q >= QMAX) continue;
      const int en = ENV[q];
      int h = ((EYE[q] * eyeA) >> 8) - ((EYD[q] * eyeD) >> 8);
      if (en != 0) {
        // the arms, where the envelope reaches; outside it the spiral adds nothing
        const int ang = atan2q(dv, du);
        const int lg = LG[q];
        const int sp = SPW[(m * ang + ((pt * lg) >> 4) - ph0) & 1023];
        const int fl = SIN[((2 * m + 1) * ang + ((pt * lg * 3) >> 5) - phf) & 1023] >> 7;
        h += ((en * (((sp * armA) >> 8) + bodyA)) >> 8) + ((((en * fl) >> 8) * filA) >> 8);
      }
      const int c = row + k;
      MH[c] += h;
      const int w = (OWN[q] * own) >> 8;
      if (w > MW[c]) {
        MW[c] = (int16_t)w;
        MI[c] = (uint8_t)pl;
      }
    }
  }
}

static void drawEddy(int e, uint32_t t) {
  const int X = ex[e] >> 4;
  const int Y = ey[e] >> 4;
  const int U = (X * rotC - Y * rotS) >> 14;
  const int V = (X * rotS + Y * rotC) >> 14;
  const int cu = ((U + MAPR) * 2979) >> 14;
  const int cv = ((V + MAPR) * 2979) >> 14;
  const int ar = (ea[e] * 2979) >> 14;
  if (ar < 6) return;
  const int age = (int)(t - (uint32_t)et[e]);
  const int life = el[e];
  int fx = floorDiv(age * 64, life);
  fx = fx < 0 ? 0 : fx > 64 ? 64 : fx;
  const int env = 256 - BUMP[fx < 32 ? 32 - fx : fx - 32];
  const int amp = (env * (70 + ((-swirl * 30) >> 12))) >> 8;
  const int lim = (ar * 346) >> 8;
  int i0 = (cu - lim) >> 4;
  int i1 = (cu + lim) >> 4;
  int j0 = (cv - lim) >> 4;
  int j1 = (cv + lim) >> 4;
  if (i0 < 0) i0 = 0;
  if (j0 < 0) j0 = 0;
  if (i1 > 63) i1 = 63;
  if (j1 > 63) j1 = 63;
  const int invq = 16777216 / (ar * ar);
  const int ph = (ep[e] >> 10) + 2 * rot1024;
  for (int j = j0; j <= j1; j++) {
    const int dv = j * 16 + 8 - cv;
    for (int k = i0; k <= i1; k++) {
      const int du = k * 16 + 8 - cu;
      const int q = ((du * du + dv * dv) * invq) >> 16;
      if (q >= QMAX || ENV[q] == 0) continue;
      const int ang = atan2q(dv, du);
      const int sp = SPW[(2 * ang + ((40 * LG[q]) >> 4) - ph) & 1023];
      MH[j * 64 + k] += (((ENV[q] * sp) >> 8) * amp) >> 8;
    }
  }
}

// where tower k stands on the map, in sixteenths of a cell: it rides its storm's arms
static void towerCell(int k) {
  const int i = tc[k];
  const int X = px[i] >> 4;
  const int Y = py[i] >> 4;
  const int U = (X * rotC - Y * rotS) >> 14;
  const int V = (X * rotS + Y * rotC) >> 14;
  const int an = (ta0[k] + ((psi[i] >> 10) / arm[i]) + rot1024) & 1023;
  const int rr = (ca[i] * tr0[k]) >> 8;
  const int tu = U + ((SIN[(an + 256) & 1023] * rr) >> 14);
  const int tv = V + ((SIN[an] * rr) >> 14);
  tcu = ((tu + MAPR) * 2979) >> 14;
  tcv = ((tv + MAPR) * 2979) >> 14;
}

static void drawTower(int k, uint32_t t) {
  const int age = (int)(t - (uint32_t)tt[k]);
  const int life = tl[k];
  int f;
  const int rise = life / 6;
  if (age < rise) f = floorDiv(age * 256, rise);
  else f = floorDiv((life - age) * 256, life - rise);
  f = f < 0 ? 0 : f > 256 ? 256 : f;
  f = (f * f) >> 8;
  towerCell(k);
  const int cu = tcu;
  const int cv = tcv;
  const int ar = trd[k];
  const int hh = (th0[k] * f) >> 8;
  const int i0 = (cu - ar) >> 4;
  const int i1 = (cu + ar) >> 4;
  const int j0 = (cv - ar) >> 4;
  const int j1 = (cv + ar) >> 4;
  const int invq = 65536 / (ar * ar);
  for (int j = j0 < 0 ? 0 : j0; j <= (j1 > 63 ? 63 : j1); j++) {
    const int dv = j * 16 + 8 - cv;
    for (int kk = i0 < 0 ? 0 : i0; kk <= (i1 > 63 ? 63 : i1); kk++) {
      const int du = kk * 16 + 8 - cu;
      const int q = ((du * du + dv * dv) * invq) >> 8;
      if (q >= 256) continue;
      MH[j * 64 + kk] += (TOW[q] * hh) >> 8;
    }
  }
}

// rows y0 to y1 of the panel's geometry, at this frame's view and Sun azimuth
static void buildRows(int y0, int y1) {
  for (int y = y0; y < y1; y++) {
    const int dy8 = CY8 - (8 * y + 4);
    const int sy = (dy8 * SXM) >> 10;
    const int sy2 = sy * sy;
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      const int dx8 = 8 * x + 4 - CX8;
      const int sx = (dx8 * SXM) >> 10;
      const int d2 = sx * sx + sy2;
      if (d2 < 16777216) {
        const int sz = SQ[(16777216 - d2) >> 12];
        const int X = sx;
        const int Y = (sy * sL - sz * cL) >> 14;
        const int Z = (sy * cL + sz * sL) >> 14;
        const int U = (X * ca0 + Y * sa0) >> 14;
        const int V = (Y * ca0 - X * sa0) >> 14;
        const int rho2 = U * U + V * V;
        int wm = 0;
        if (Z > 0) {
          if (rho2 <= IN2) wm = 256;
          else if (rho2 < OUT2) wm = (((OUT2 - rho2) >> 6) * 669) >> 16;
        }
        GW[p] = (uint16_t)wm;
        GM[p] = (uint8_t)(sz >> 6);
        GU[p] = (int16_t)U;
        GZ[p] = (int16_t)Z;
        if (wm > 0) {
          const int fu = (((U + MAPR) * 2979) >> 10) - 128;
          const int fv = (((V + MAPR) * 2979) >> 10) - 128;
          int i0 = fu >> 8;
          int j0 = fv >> 8;
          int fx = fu & 255;
          int fy = fv & 255;
          if (i0 < 0) {
            i0 = 0;
            fx = 0;
          } else if (i0 > 62) {
            i0 = 62;
            fx = 255;
          }
          if (j0 < 0) {
            j0 = 0;
            fy = 0;
          } else if (j0 > 62) {
            j0 = 62;
            fy = 255;
          }
          GC[p] = (int16_t)(j0 * 64 + i0);
          GF[p] = (uint16_t)(fx | (fy << 8));
        }
        if (wm < 256) {
          GB[p] = (int16_t)((ASN[(Z >> 3) + 512] + 1024) >> 2);
          GLL[p] = (int16_t)atan2q(Y >> 3, X >> 3);
        }
      } else {
        const int k = (d2 - 16777216) >> 14;
        GM[p] = 255;
        GB[p] = (int16_t)(k < 160 ? k : 160);
        if (k < 160) {
          const int Y = (sy * sL) >> 14;
          GU[p] = (int16_t)((sx * ca0 + Y * sa0) >> 14);
          GZ[p] = (int16_t)((sy * cL) >> 14);
        }
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !MH) {
    PFCanvas::present();
    return;
  }
  if (first) advance(0.0f);
  const uint32_t t = tms;
  // the map takes two frames: the storms are drawn on one and lit on the next
  fc = (int)((uint32_t)fc + 1u);
  const bool both = !mapOk;
  mapOk = true;
  if (both || (fc & 1) == 0) {
    memset(MH, 0, 4096 * sizeof(int32_t));
    memset(MI, 0, 4096);
    memset(MW, 0, 4096 * sizeof(int16_t));
    for (int i = 0; i < NC; i++)
      if (cs[i] != 0) drawStorm(i);
    for (int e = 0; e < NE; e++)
      if (es[e] != 0) drawEddy(e, t);
    for (int k = 0; k < NT; k++)
      if (ts[k] != 0) drawTower(k, t);
  }

  // light the map: Lambert on the slope toward the Sun, and a shadow swept from the Sun's side
  const int jn = (both || (fc & 1) == 1) ? 64 : 0;
  for (int j = 0; j < jn; j++) {
    const int row = j * 64;
    int hor = -100000;
    for (int i = ROWB[j]; i >= ROWA[j]; i--) {
      const int c = row + i;
      const int wz = WT[c];
      const int u = (2 * i + 1) * 44 - MAPR;
      const int sp = (u * ce + wz * se) >> 14;
      const int h = MH[c];
      const int hl = i > 0 ? MH[c - 1] : h;
      const int hr = i < 63 ? MH[c + 1] : h;
      int hidx = (h + 128) >> 3;
      hidx = hidx < 0 ? 0 : hidx > 63 ? 63 : hidx;
      const int pb = (MI[c] * 64 + hidx) * 3;
      int r = 0;
      int gg = 0;
      int b = 0;
      if (sp > 0) {
        const int sl = TANT[sp >> 3 > 512 ? 512 : sp >> 3];
        hor = (hor > hr ? hor : hr) - sl;
        int sh = ((hor - h) * 3) >> 1;
        sh = sh < 0 ? 0 : sh > 256 ? 256 : sh;
        const int L = sp - (((hr - hl) * ce) >> 11);
        const int f = lit(L);
        const int amb = (lit(sp) * 34) >> 8;
        const int lv = ((((f * (256 - sh)) >> 8) * 360) >> 8) + amb;
        const int wi = sp >> 6 > 64 ? 64 : sp >> 6;
        r = (((PAL[pb] * lv) >> 8) * LCR[wi]) >> 8;
        gg = (((PAL[pb + 1] * lv) >> 8) * LCG[wi]) >> 8;
        b = (((PAL[pb + 2] * lv) >> 8) * LCB[wi]) >> 8;
      } else {
        hor = -100000;
        // a tall top still catches the Sun past the terminator
        const int tl2 = sp + ((h * 3) >> 2);
        if (tl2 > 0 && h > 0) {
          const int lv = tl2 > 200 ? 50 : (tl2 * 50) / 200;
          r = (PAL[pb] * lv) >> 8;
          gg = (((PAL[pb + 1] * lv) >> 8) * 150) >> 8;
          b = (((PAL[pb + 2] * lv) >> 8) * 80) >> 8;
        }
      }
      MRG[c] = (uint32_t)(r > 255 ? 255 : r) | ((uint32_t)(gg > 255 ? 255 : gg) << 16);
      MB[c] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the lightning lights the cloud round its tower from inside, where no sunlight reaches
  for (int f = 0; f < (jn ? NF : 0); f++) {
    if (fsOn[f] == 0) continue;
    const int age = (int)(t - (uint32_t)fsT[f]);
    int ix = floorDiv(age * 32, fsL[f]);
    ix = ix < 0 ? 0 : ix > 32 ? 32 : ix;
    const int env = FLP[ix];
    if (env == 0) continue;
    towerCell(fsK[f]);
    const int cu = tcu;
    const int cv = tcv;
    const int j0 = (cv - 80) >> 4;
    const int j1 = (cv + 80) >> 4;
    for (int j = j0 < 0 ? 0 : j0; j <= (j1 > 63 ? 63 : j1); j++) {
      const int dv = j * 16 + 8 - cv;
      const int ia = (cu - 80) >> 4;
      const int ib = (cu + 80) >> 4;
      for (int i = ia < ROWA[j] ? ROWA[j] : ia; i <= (ib > ROWB[j] ? ROWB[j] : ib); i++) {
        const int du = i * 16 + 8 - cu;
        const int q = ((du * du + dv * dv) * 10) >> 8;
        if (q >= 256) continue;
        const int c = j * 64 + i;
        const int sp = (((2 * i + 1) * 44 - MAPR) * ce + WT[c] * se) >> 14;
        if (sp > 60) continue;
        int hidx = (MH[c] + 128) >> 3;
        hidx = hidx < 0 ? 0 : hidx > 63 ? 63 : hidx;
        const int a = (((env * (256 - q)) >> 8) * (64 + PAL[(MI[c] * 64 + hidx) * 3 + 1])) >> 8;
        const uint32_t v = MRG[c];
        const int r = (int)(v & 0xffffu) + ((a * 170) >> 8);
        const int gg = (int)(v >> 16) + ((a * 196) >> 8);
        const int b = MB[c] + a;
        MRG[c] = (uint32_t)(r > 255 ? 255 : r) | ((uint32_t)(gg > 255 ? 255 : gg) << 16);
        MB[c] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }

  // the panel's geometry: eight rows a frame as the probe and the Sun drift, all of it when a knob moves the view
  const int dl = lvcv - gLv;
  const int da = azv - gAz;
  if (!gOk || dl > 182 || dl < -182 || da > 182 || da < -182) {
    buildRows(0, H);
    gOk = true;
    gLv = lvcv;
    gAz = azv;
    gRow = 0;
  } else {
    if (gRow == 0) {
      gLv = lvcv;
      gAz = azv;
    }
    buildRows(gRow, gRow + 8);
    gRow = (gRow + 8) & 127;
  }

  // the zones' drift by latitude this frame
  const int tw = (int)((t >> 6) & 0x3ffffffu);
  for (int i = 0; i <= 512; i++) BD[i] = ((int32_t)((uint32_t)tw * (uint32_t)(int32_t)BWD[i]) >> 8) & 1023;

  const int r1024 = (th >> 18) & 1023;
  int p = 0;
  for (int y = 0; y < H; y++) {
    // a zone's colour is worked out once for each two by two block of LEDs
    if ((y & 1) == 0)
      for (int k = 0; k < 32; k++) PBY[k] = -1;
    int hb = -2;
    int br = 0;
    int bg = 0;
    int bb = 0;
    for (int x = 0; x < W; x++, p++) {
      int r = 0;
      int gg = 0;
      int b = 0;
      const int mu = GM[p];
      if (mu == 255) {
        const int k = GB[p];
        if (k < 160) {
          // the glow just past the limb, lit where the Sun reaches the limb below it
          const int sp = (GU[p] * ce + GZ[p] * se) >> 14;
          const int hl = sp + 200;
          if (hl > 0) {
            const int q = ((hl > 2000 ? 2000 : hl) * GLW[k]) >> 11;
            r = (q * 110) >> 8;
            gg = (q * 140) >> 8;
            b = (q * 200) >> 8;
          }
        }
      } else {
        const int wm = GW[p];
        const int hz = HZ[mu];
        // the Sun's height here, read only by the zones and the limb haze
        const int sp = (wm < 256 || hz > 0) ? (GU[p] * ce + GZ[p] * se) >> 14 : 0;
        if (wm > 0) {
          const int c = GC[p];
          const int fx = GF[p] & 255;
          const int fy = GF[p] >> 8;
          const uint32_t w00 = (uint32_t)(((256 - fx) * (256 - fy)) >> 8);
          const uint32_t w10 = (uint32_t)((fx * (256 - fy)) >> 8);
          const uint32_t w01 = (uint32_t)(((256 - fx) * fy) >> 8);
          const uint32_t w11 = (uint32_t)((fx * fy) >> 8);
          const uint32_t sm = MRG[c] * w00 + MRG[c + 1] * w10 + MRG[c + 64] * w01 + MRG[c + 65] * w11;
          r = (int)((sm & 0xffffu) >> 8);
          gg = (int)(sm >> 24);
          b = (int)((MB[c] * w00 + MB[c + 1] * w10 + MB[c + 64] * w01 + MB[c + 65] * w11) >> 8);
        }
        if (wm < 256) {
          // the zones and belts
          const int pi = x >> 1;
          if ((y & 1) == 1 && PBY[pi] == y - 1) {
            br = PBR[pi];
            bg = PBG[pi];
            bb = PBB[pi];
          } else if ((x & 1) == 0 || hb != x - 1) {
            int bi = GB[p];
            const int lp = (GLL[p] - r1024 - BD[bi]) & 1023;
            const int wv = BWV[bi];
            if (wv > 0) {
              bi += ((SIN[(lp * 5 + bi * 3) & 1023] * wv) >> 14) + ((SIN[(lp * 9 + bi * 7) & 1023] * wv) >> 15);
              bi = bi < 0 ? 0 : bi > 512 ? 512 : bi;
            }
            const int f = lit(sp);
            const int wi = sp >> 6 < 0 ? 0 : sp >> 6 > 64 ? 64 : sp >> 6;
            br = (((BR[bi] * f) >> 8) * LCR[wi]) >> 8;
            bg = (((BG[bi] * f) >> 8) * LCG[wi]) >> 8;
            bb = (((BB[bi] * f) >> 8) * LCB[wi]) >> 8;
            hb = x;
            if ((y & 1) == 0) {
              PBR[pi] = br;
              PBG[pi] = bg;
              PBB[pi] = bb;
              PBY[pi] = y;
            }
          }
          r = (r * wm + br * (256 - wm)) >> 8;
          gg = (gg * wm + bg * (256 - wm)) >> 8;
          b = (b * wm + bb * (256 - wm)) >> 8;
        }
        const int ld = LD[mu];
        r = (r * ld) >> 8;
        gg = (gg * ld) >> 8;
        b = (b * ld) >> 8;
        // the haze over the limb, lit where the Sun reaches it
        if (hz > 0) {
          const int hl = sp + 260;
          if (hl > 0) {
            const int q = ((hl > 2000 ? 2000 : hl) * hz) >> 11;
            r += (q * 120) >> 8;
            gg += (q * 150) >> 8;
            b += (q * 200) >> 8;
          }
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(gg > 255 ? 255 : gg), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}

}  // namespace PolarCrown
