// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Ice Belt
// Author:  patternflow-lab
// Lineage: energy balance climate models (Budyko, 1969; Sellers, 1969; North and Coakley, 1979), the sea ice of Wagner and Eisenman (2015), whose stored heat goes below zero as ice and whose surface cools by conduction through it, and the ice belts such models give a planet with an obliquity past about 55 degrees (Rose, Cronin and Bitz, 2017), all from memory and not checked; the planet, its islands, its winds and its colours are made up; the daily mean sunlight of each band is summed over 64 hour angles, the bands share heat through the water by diffusion in the sine of latitude, and the weather is three Legendre shapes whose amplitudes wander as red noise; original, pattern round 426
// Twin:    incoming/pattern-study/patterns/ice-belt.js (the JavaScript is the source of truth)
//
// The device's copy of Ice Belt, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// arc tangent, the sphere's depth by r squared, the latitude by its sine, the
// daily mean sunlight of 48 bands at 65 declinations, the light, the limb and
// the glint, then four textures round the planet from value noise. The first
// update() runs the climate 36 years in long steps and one in short, about ten
// thousand steps of 48 bands; after that a step comes every 80 ms, a few more
// for some seconds after a knob that changes the climate. A frame turns the
// camera, the axis and two meridians by a few multiplies, then shades the
// surface on a grid at every second LED, 33 by 65. A lit grid point takes its
// depth and its latitude from two tables, one arc tangent by a table and a
// multiply, two bilinear texture reads, a lerp of the bands and two row reads
// of cloud. Each LED then takes the mean of its grid neighbours and, near the
// edge, the limb's air. No libm call runs after setup() and nothing is
// allocated. PFMem gives the 48 KB of the textures and the two big tables.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace IceBelt {
const char* NAME = "Ice Belt";
const char* const KNOB_LABELS[4] = {"Tilt", "Flux", "Phase", "Depth"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NB = 48;       // climate bands, equal in the sine of latitude, south to north
constexpr int NDJ = 65;      // sine of the sun's declination, -1 to 1 in steps of 1/32
constexpr int STEPMS = 80;   // one climate step, ms
constexpr int NSY = 1024;    // climate steps a year, so a year is 81.92 s
constexpr int DAYMS = 23170; // one turn of the planet, ms
constexpr int TW = 128;      // texture columns round the planet
constexpr int TH = 64;       // texture rows, pole to pole in equal steps of latitude
constexpr int NZN = 4097;
constexpr int NLAT = 4097;
constexpr int SPINY = 36;    // years the climate runs before the first frame
constexpr int GW = 33;       // the surface grid, every second LED
constexpr int GH = 65;
constexpr uint32_t CP = 48000u; // how long each of the two cloud layers lives, ms

// the climate's constants, W/m2 in Q4 and degrees in Q8 (the JavaScript says what each is)
constexpr int AQ4 = 4050;
constexpr int BQ = 56;
constexpr int DK = 300;
constexpr int KCL = 23406;
constexpr int GQ = 80;
constexpr int LK = 960;
constexpr int FB4 = 64;
constexpr int CW = 174;
constexpr int CI = 104;
constexpr int RP = 2048;
constexpr int KI = 8192;
constexpr int LF = 1725;
static const int KCA[5] = {27306, 12603, 5461, 2340, 1024};

// knobs, opening where the Lab opens them
float tiltK = 0.0f;
float fluxK = 2.0f;
float phaseK = 0.0f;
float depthK = 0.06f;

static int16_t SIN[1024];
static int16_t ATN[257];
static int32_t RCP[520];
static int32_t XJ[NB], CJ[NB], WI[NB + 1], MODE[3 * NB];
static int32_t UW[TH];
static int16_t QT[NB * NDJ];
static int16_t SH[273];
static int16_t LIMB[129];
static int16_t GL[65];
static int16_t* NZ = nullptr;    // from PFMem
static int16_t* LATT = nullptr;  // from PFMem
static uint8_t* TEX = nullptr;   // from PFMem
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

static inline int atan2q(int v, int u) {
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

static inline int smooth14(int f) { return (((f * f) >> 14) * (49152 - 2 * f)) >> 14; }

static int vnoise(int px, int py, int pz, int fq, int seed) {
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
        c[k * 4 + j * 2 + i] = (int)(hashv((uint32_t)(xi + i) + (uint32_t)(zi + k) * 4099u, (uint32_t)(yi + j), (uint32_t)seed) & 255u);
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
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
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
  for (int j = 0; j < NB; j++) {
    XJ[j] = ((2 * j + 1 - NB) * 16384) / NB;
    CJ[j] = isqrt(268435456 - XJ[j] * XJ[j]);
  }
  for (int j = 0; j <= NB; j++) {
    const int xi = ((2 * j - NB) * 16384) / NB;
    WI[j] = 16384 - ((xi * xi) >> 14);
  }
  for (int j = 0; j < NB; j++) {
    const int x = XJ[j];
    const int x2 = (x * x) >> 14;
    const int x3 = (x2 * x) >> 14;
    MODE[j] = x;
    MODE[NB + j] = (3 * x2 - 16384) >> 1;
    MODE[2 * NB + j] = (5 * x3 - 3 * x) >> 1;
  }
  for (int r = 0; r < TH; r++) {
    const int la = ((r * 2 + 1) * 32768) / (TH * 2) - 16384;
    UW[r] = 12 - ((cos16(la * 6) * 58) >> 14);
  }
  for (int d = 0; d < NDJ; d++) {
    const int sd = d * 512 - 16384;
    const int cd = isqrt(268435456 - sd * sd);
    for (int j = 0; j < NB; j++) {
      const int a = (XJ[j] * sd) >> 14;
      const int b = (CJ[j] * cd) >> 14;
      int sum = 0;
      for (int h = 0; h < 64; h++) {
        const int m = a + ((b * SIN[(h * 16 + 256) & 1023]) >> 14);
        if (m > 0) sum += m;
      }
      QT[j * NDJ + d] = (int16_t)(sum >> 6);
    }
  }
  for (int i = 0; i < 273; i++) {
    const int m = i - 16;
    if (m <= -16) SH[i] = 0;
    else if (m <= 0) SH[i] = (int16_t)(((m + 16) * (m + 16)) >> 4);
    else {
      const int s = isqrt((int64_t)m * 65536) >> 4;
      SH[i] = (int16_t)(16 + (((m * 128 + s * 128) * 240) >> 16));
    }
  }
  for (int i = 0; i < 129; i++) {
    const int q = i < 64 ? 0 : ((i - 64) * (i - 64) * (i - 64)) >> 10;
    LIMB[i] = (int16_t)(q > 255 ? 255 : q);
  }
  for (int i = 0; i < 65; i++) {
    int p = i * 4;
    for (int k = 0; k < 4; k++) p = (p * p) >> 8;
    GL[i] = (int16_t)p;
  }
}

static void buildTex(int seed) {
  for (int r = 0; r < TH; r++) {
    const int la = ((r * 2 + 1) * 32768) / (TH * 2) - 16384;
    const int sl = sin16(la);
    const int cl = cos16(la);
    for (int c = 0; c < TW; c++) {
      const int lo = ((c * 2 + 1) * 65536) / (TW * 2);
      const int px = (cl * cos16(lo)) >> 14;
      const int py = (cl * sin16(lo)) >> 14;
      const int pz = sl;
      uint8_t* t = TEX + (r * TW + c) * 4;
      int n = vnoise(px, py, pz, 2, seed) * 128 + vnoise(px, py, pz, 4, seed + 1) * 72 + vnoise(px, py, pz, 8, seed + 2) * 38 + vnoise(px, py, pz, 16, seed + 3) * 18;
      n >>= 8;
      n = 128 + (((n - 128) * 400) >> 8);
      t[0] = (uint8_t)(n < 0 ? 0 : n > 255 ? 255 : n);
      int g = vnoise(px, py, pz, 7, seed + 5) * 120 + vnoise(px, py, pz, 13, seed + 6) * 86 + vnoise(px, py, pz, 21, seed + 7) * 50;
      g >>= 8;
      g = 128 + (((g - 128) * 420) >> 8);
      t[1] = (uint8_t)(g < 0 ? 0 : g > 255 ? 255 : g);
      int d = (vnoise(px, py, pz, 3, seed + 9) * 160 + vnoise(px, py, pz, 6, seed + 10) * 96) >> 8;
      d = 255 - (d > 128 ? d - 128 : 128 - d) * 2;
      t[2] = (uint8_t)(d < 0 ? 0 : d);
      int k = vnoise(px, py, pz, 5, seed + 12) * 130 + vnoise(px, py, pz, 11, seed + 13) * 80 + vnoise(px, py, pz, 23, seed + 14) * 46;
      k >>= 8;
      k = 128 + (((k - 128) * 380) >> 8);
      t[3] = (uint8_t)(k < 0 ? 0 : k > 255 ? 255 : k);
    }
  }
}

static inline int coalbLand(int t8) {
  if (t8 >= 0) return 186;
  if (t8 <= -1024) return 92;
  return 186 + ((t8 * 6016) >> 16);
}

// state
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0, acc = 0, sc = 0, dms = 0;
static int32_t To[NB], TL[NB], Qn[NB], Ts[NB];
static int32_t FI[NB + 1], FL[NB + 1], To8[NB + 1], TL8[NB + 1], Ts8[NB + 1];
static int eps = 12743, sQ4 = 21839, kc = 1672, alpha = 12743, ldq = 210, sea = 176;
static int ff = 0, pe = 0, ps = 0, pk = 0;
static uint32_t ns = 0u;
static int32_t WA[3];
static int32_t OA[TH], OB[TH];
static uint8_t G[GW * GH * 3];
static int wA = 128;
static uint32_t nextEp = 0u, epT = 0u;
static int ep = 0;
static int fe = 0, fr = 0, fz = 464, fy = 1024, fa = 0;
static int te = 0, tr2 = 0, tz = 464, ty = 1024, ta = 0;
static int ce = 0, cr = 0, cz = 464, cy = 1024, ca = 0;

void setup() {
  if (!NZ) NZ = (int16_t*)PFMem::alloc((size_t)(NZN + NLAT) * sizeof(int16_t));
  if (!TEX) TEX = (uint8_t*)PFMem::alloc((size_t)TW * TH * 4);
  if (!NZ || !TEX) return;
  LATT = NZ + NZN;
  if (!tables) {
    buildTables();
    tables = true;
  }
  first = true;
  tr = 0u;
  acc = 0;
  for (int j = 0; j < NB; j++) To[j] = TL[j] = Qn[j] = Ts[j] = 0;
  for (int j = 0; j <= NB; j++) FI[j] = FL[j] = To8[j] = TL8[j] = Ts8[j] = 0;
  eps = 12743;
  sQ4 = 21839;
  kc = 1672;
  alpha = 12743;
  ldq = 210;
  sea = 176;
  ff = pe = ps = pk = 0;
  ns = 0u;
  WA[0] = WA[1] = WA[2] = 0;
  for (int r = 0; r < TH; r++) OA[r] = OB[r] = 0;
  wA = 128;
  nextEp = 0u;
  epT = 0u;
  ep = 0;
  fe = fr = fa = te = tr2 = ta = ce = cr = ca = 0;
  fz = tz = cz = 464;
  fy = ty = cy = 1024;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 20000u + (rnd() & 8191u);
  sc = (int)((940u + (rnd() & 63u)) & 1023u);
  dms = (int)(rnd() % (uint32_t)DAYMS);
  buildTex(seedv);
  built = true;
}

static inline int sinDecl(int s) { return (sin16(eps) * cos16(s * 64)) >> 14; }

// one climate step of m/1024 year at season s
static void climateStep(int s, int m) {
  const int sd = sinDecl(s);
  const int dq = sd + 16384;
  const int d = dq >> 9;
  const int df = dq & 511;
  for (int k = 0; k < 3; k++) {
    const int rr = (int)(hashv(ns, (uint32_t)k, (uint32_t)seedv) & 4095u) - 2048;
    WA[k] += ((rr * 83) >> 12) - (WA[k] >> 7);
  }
  ns += 1u;
  for (int j = 0; j < NB; j++) {
    const int q0 = QT[j * NDJ + d];
    const int q1 = d < NDJ - 1 ? QT[j * NDJ + d + 1] : q0;
    const int q = (sQ4 * (q0 + (((q1 - q0) * df) >> 9))) >> 14;
    Qn[j] = q;
    const int e8 = To[j] >> 8;
    if (e8 >= 0) Ts[j] = e8;
    else {
      const int f = ((CI * q) >> 8) - AQ4;
      if (f >= 0) Ts[j] = 0;
      else {
        const int h8 = (-e8 * LF) / kc;
        Ts[j] = (f * h8) / ((BQ * h8 + KI) >> 8);
      }
    }
  }
  for (int j = 1; j < NB; j++) {
    const int w1 = To[j] > 0 ? To[j] >> 8 : 0;
    const int w0 = To[j - 1] > 0 ? To[j - 1] >> 8 : 0;
    FI[j] = (((WI[j] * (w1 - w0)) >> 12) * DK) >> 8;
    FL[j] = (LK * ((TL[j] >> 8) - (TL[j - 1] >> 8))) >> 8;
  }
  FI[0] = 0;
  FI[NB] = 0;
  FL[0] = 0;
  FL[NB] = 0;
  for (int j = 0; j < NB; j++) {
    const int q = Qn[j];
    const int e8 = To[j] >> 8;
    const int cs = e8 >= 0 ? CW : e8 <= -RP ? CI : CW + ((CW - CI) * e8) / RP;
    const int t8 = Ts[j];
    const int l8 = TL[j] >> 8;
    const int wx = (WA[0] * MODE[j] + WA[1] * MODE[NB + j] + WA[2] * MODE[2 * NB + j]) >> 14;
    const int fs = ((cs * q) >> 8) - AQ4 - ((BQ * t8) >> 8) + FB4 + FI[j + 1] - FI[j] + wx;
    const int fl = ((coalbLand(l8) * q) >> 8) - AQ4 - ((BQ * l8) >> 8) + ((GQ * (t8 - l8)) >> 8) + FL[j + 1] - FL[j] + wx;
    To[j] += ((fs * kc) >> 12) * m;
    TL[j] += ((fl * KCL) >> 12) * m;
  }
}

static void spinUp() {
  for (int j = 0; j < NB; j++) {
    int qs = 0;
    for (int k = 0; k < 32; k++) {
      const int sd = (sin16(eps) * cos16(k * 2048)) >> 14;
      const int dq = sd + 16384;
      const int d = dq >> 9;
      const int df = dq & 511;
      const int q0 = QT[j * NDJ + d];
      const int q1 = d < NDJ - 1 ? QT[j * NDJ + d + 1] : q0;
      qs += q0 + (((q1 - q0) * df) >> 9);
    }
    const int q = (sQ4 * (qs >> 5)) >> 14;
    int t8 = 2560;
    for (int it = 0; it < 6; it++) {
      const int cs = t8 >= 0 ? CW : CI;
      t8 = ((((cs * q) >> 8) - AQ4) * 256) / BQ;
      if (t8 > 12800) t8 = 12800;
      if (t8 < -12800) t8 = -12800;
    }
    To[j] = t8 << 8;
    TL[j] = t8 << 8;
  }
  const int m = kc > 8192 ? 2 : 4;
  int s = sc;
  for (int i = 0; i < (SPINY * NSY) / m; i++) {
    climateStep(s, m);
    s = (s + m) & 1023;
  }
  for (int i = 0; i < NSY; i++) {
    climateStep(s, 1);
    s = (s + 1) & 1023;
  }
}

static void pickEpoch() {
  const uint32_t h = hashv((uint32_t)ep, 77u, (uint32_t)seedv);
  const uint32_t h2 = hashv((uint32_t)ep, 78u, (uint32_t)seedv);
  const int e = 1092 + (((int)(h & 4095u) * 4370) >> 12);
  te = ((h >> 12) & 1u) ? e : -e;
  tr2 = 4551 + ((((int)((h >> 13) & 1023u) - 512) * 2184) >> 9);
  tz = 512 + (((int)((h >> 23) & 511u) * 128) >> 9);
  ty = 1024 + ((((int)(h2 & 511u) - 256) * 192) >> 8);
  ta = (((int)((h2 >> 9) & 1023u) - 512) * 2184) >> 9;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fluxK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &phaseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &depthK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !NZ || !TEX) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(tiltK * 4096.0f);
  const int t2 = PFMath::ifloor(fluxK * 1024.0f);
  const int t3 = PFMath::ifloor(phaseK * 4096.0f);
  const int t4 = PFMath::ifloor(depthK * 4096.0f);
  eps = 12743 + (t1 < 0 ? (t1 * 10558) >> 12 : (t1 * 3641) >> 12);
  sQ4 = 21840 + (((t2 - 2048) * 1638) >> 10);
  {
    const int u = t4 + 4096;
    const int seg = u >= 8192 ? 3 : u >> 11;
    const int f = u - seg * 2048;
    kc = KCA[seg] + (((KCA[seg + 1] - KCA[seg]) * f) >> 11);
  }
  alpha = 9102 + (t3 < 0 ? (t3 * 8192) >> 12 : (t3 * 11833) >> 12);
  sea = 176 + ((t4 * 64) >> 12);
  if (first) {
    first = false;
    spinUp();
    pe = eps;
    ps = sQ4;
    pk = kc;
    nextEp = t + 15000u;
    pickEpoch();
    fe = ce = te;
    fr = cr = tr2;
    fz = cz = tz;
    fy = cy = ty;
    fa = ca = ta;
    epT = t;
  }
  // a knob that changes the climate sends the years by quickly until it settles
  if (eps != pe || sQ4 != ps || kc != pk) {
    pe = eps;
    ps = sQ4;
    pk = kc;
    ff = 4096;
  }
  if (ff > 0) {
    int n = (ff * ms) >> 12;
    if (n < 1) n = 1;
    if (n > ff) n = ff;
    ff -= n;
    for (int i = 0; i < n; i++) {
      climateStep(sc, 1);
      sc = (sc + 1) & 1023;
    }
  }
  acc += ms;
  while (acc >= STEPMS) {
    acc -= STEPMS;
    climateStep(sc, 1);
    sc = (sc + 1) & 1023;
  }
  dms = (dms + ms) % DAYMS;
  ldq = 206 + ((sin16(((int)(t % 37000u) * 1771) >> 10) * 14 + sin16(((int)(t % 59000u) * 1137) >> 10) * 9) >> 14);
  {
    const uint32_t aA = t % CP;
    const uint32_t aB = (t + CP / 2u) % CP;
    const int bA = (int)(hashv(t / CP, 91u, (uint32_t)seedv) & 32767u);
    const int bB = (int)(hashv((t + CP / 2u) / CP, 92u, (uint32_t)seedv) & 32767u);
    for (int r = 0; r < TH; r++) {
      OA[r] = (bA + ((UW[r] * (int)aA) >> 8)) & 32767;
      OB[r] = (bB + ((UW[r] * (int)aB) >> 8)) & 32767;
    }
    const int h2 = ((int)aA * 512) / (int)CP;
    wA = h2 < 256 ? h2 : 511 - h2;
  }
  if ((int32_t)(t - nextEp) >= 0) {
    ep++;
    fe = ce;
    fr = cr;
    fz = cz;
    fy = cy;
    fa = ca;
    pickEpoch();
    epT = t;
    nextEp = t + 14000u + (hashv((uint32_t)ep, 79u, (uint32_t)seedv) % 9000u);
  }
  {
    int p = ((int32_t)(t - epT) * 16384) / 6000;
    if (p > 16384) p = 16384;
    if (p < 0) p = 0;
    const int s = smooth14(p);
    ce = fe + (((te - fe) * s) >> 14);
    cr = fr + (((tr2 - fr) * s) >> 14);
    cz = fz + (((tz - fz) * s) >> 14);
    cy = fy + (((ty - fy) * s) >> 14);
    ca = fa + (((ta - fa) * s) >> 14);
  }
}

static inline void toC(const int* w, const int* X, const int* Y, const int* V, int* o) {
  o[0] = (w[0] * X[0] + w[1] * X[1] + w[2] * X[2]) >> 14;
  o[1] = (w[0] * Y[0] + w[1] * Y[1] + w[2] * Y[2]) >> 14;
  o[2] = (w[0] * V[0] + w[1] * V[1] + w[2] * V[2]) >> 14;
}

static inline int cloudRow(int r, int lc, const int32_t* O) {
  const int xa = (lc + O[r]) & 32767;
  const int c = xa >> 8;
  const int k0 = TEX[((r * TW + c) << 2) + 3];
  const int k1 = TEX[((r * TW + ((c + 1) & 127)) << 2) + 3];
  return k0 + (((k1 - k0) * (xa & 255)) >> 8);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !NZ || !TEX) {
    PFCanvas::present();
    return;
  }
  // the camera in the frame of the orbit: o1 toward the sun, o3 the orbit's pole
  const int al = alpha + ca;
  const int sa = sin16(al);
  const int cA = cos16(al);
  const int se = sin16(ce);
  const int cE0 = cos16(ce);
  const int sr = sin16(cr);
  const int cR = cos16(cr);
  const int X0[3] = {-sa, cA, 0};
  const int Y0[3] = {(se * cA) >> 14, (se * sa) >> 14, -cE0};
  const int V[3] = {(cE0 * cA) >> 14, (cE0 * sa) >> 14, se};
  const int X[3] = {(cR * X0[0] - sr * Y0[0]) >> 14, (cR * X0[1] - sr * Y0[1]) >> 14, (cR * X0[2] - sr * Y0[2]) >> 14};
  const int Y[3] = {(sr * X0[0] + cR * Y0[0]) >> 14, (sr * X0[1] + cR * Y0[1]) >> 14, (sr * X0[2] + cR * Y0[2]) >> 14};
  // the planet's axis and two meridians
  const int lam = sc * 64 + (acc * 4) / 5;
  const int sl = sin16(lam);
  const int cl = cos16(lam);
  const int sE = sin16(eps);
  const int cE = cos16(eps);
  const int A0[3] = {(sE * cl) >> 14, (sE * sl) >> 14, cE};
  const int B0[3] = {(cE * cl) >> 14, (cE * sl) >> 14, -sE};
  const int C0[3] = {-sl, cl, 0};
  const int th = (dms * 2896) >> 10;
  const int sth = sin16(th);
  const int cth = cos16(th);
  const int M1[3] = {(cth * B0[0] + sth * C0[0]) >> 14, (cth * B0[1] + sth * C0[1]) >> 14, (cth * B0[2] + sth * C0[2]) >> 14};
  const int M2[3] = {(cth * C0[0] - sth * B0[0]) >> 14, (cth * C0[1] - sth * B0[1]) >> 14, (cth * C0[2] - sth * B0[2]) >> 14};
  int a[3], m1[3], m2[3], s[3];
  toC(A0, X, Y, V, a);
  toC(M1, X, Y, V, m1);
  toC(M2, X, Y, V, m2);
  const int S0[3] = {16384, 0, 0};
  toC(S0, X, Y, V, s);
  // half way between the sun and you, for the glint
  int hx = s[0];
  int hy = s[1];
  int hz = s[2] + 16384;
  {
    int hn = isqrt((int64_t)hx * hx + (int64_t)hy * hy + (int64_t)hz * hz);
    if (hn < 1) hn = 1;
    hx = (hx << 14) / hn;
    hy = (hy << 14) / hn;
    hz = (hz << 14) / hn;
  }
  for (int j = 0; j < NB; j++) {
    To8[j] = To[j] >> 8;
    TL8[j] = TL[j] >> 8;
    Ts8[j] = Ts[j];
  }
  To8[NB] = To8[NB - 1];
  TL8[NB] = TL8[NB - 1];
  Ts8[NB] = Ts8[NB - 1];
  const int IR = 67108864 / cz;
  const int cx16 = 512;
  const int cy16 = cy;
  const int wB = 255 - wA;
  // the surface on a grid at every second LED, 33 by 65, lit and with the
  // glint in it; the LEDs between take the mean of their neighbours
  for (int gy = 0; gy < GH; gy++) {
    const int v0 = ((gy * 32 + 8 - cy16) * IR) >> 12;
    for (int gx = 0; gx < GW; gx++) {
      uint8_t* gp = G + (gy * GW + gx) * 3;
      const int u0 = ((gx * 32 + 8 - cx16) * IR) >> 12;
      const int r2 = u0 * u0 + v0 * v0;
      // no LED inside the disc reads a point more than an LED's diagonal past the edge
      if (r2 >= 293000000) {
        gp[0] = gp[1] = gp[2] = 0;
        continue;
      }
      int u = u0;
      int v = v0;
      int nz = 0;
      if (r2 >= 268435456) {
        // just past the edge: the point on the limb, for the LEDs inside that lean on it
        const int rr = isqrt((int64_t)r2);
        u = (u0 * 16380) / rr;
        v = (v0 * 16380) / rr;
      } else {
        const int ri = r2 >> 16;
        nz = NZ[ri] + (((NZ[ri + 1] - NZ[ri]) * (r2 & 65535)) >> 16);
      }
      const int mu = (u * s[0] + v * s[1] + nz * s[2]) >> 14;
      if (mu < -768) {
        gp[0] = gp[1] = gp[2] = 0;
        continue;
      }
      const int pz = (u * a[0] + v * a[1] + nz * a[2]) >> 14;
      const int px = (u * m1[0] + v * m1[1] + nz * m1[2]) >> 14;
      const int py = (u * m2[0] + v * m2[1] + nz * m2[2]) >> 14;
      const int lon = atan2q(py >> 5, px >> 5);
      int pzi = pz + 16384;
      pzi = pzi < 0 ? 0 : pzi > 32767 ? 32767 : pzi;
      const int lq = LATT[pzi >> 3];
      const int c0 = lon >> 3;
      const int c1 = (c0 + 1) & (TW - 1);
      const int fx = lon & 7;
      const int r0 = lq >> 8;
      const int r1 = r0 < TH - 1 ? r0 + 1 : r0;
      const int fyq = lq & 255;
      const uint8_t* t00 = TEX + (r0 * TW + c0) * 4;
      const uint8_t* t01 = TEX + (r0 * TW + c1) * 4;
      const uint8_t* t10 = TEX + (r1 * TW + c0) * 4;
      const uint8_t* t11 = TEX + (r1 * TW + c1) * 4;
      const int h0 = t00[0] + (((t01[0] - t00[0]) * fx) >> 3);
      const int h1 = t10[0] + (((t11[0] - t10[0]) * fx) >> 3);
      const int hgt = h0 + (((h1 - h0) * fyq) >> 8);
      const int g0 = t00[1] + (((t01[1] - t00[1]) * fx) >> 3);
      const int g1 = t10[1] + (((t11[1] - t10[1]) * fx) >> 3);
      const int grn = g0 + (((g1 - g0) * fyq) >> 8);
      int bq = ((pzi * NB * 8) >> 10) - 128;
      bq = bq < 0 ? 0 : bq > (NB - 1) * 256 ? (NB - 1) * 256 : bq;
      const int bj = bq >> 8;
      const int bf = bq & 255;
      int r, g, b;
      int wo = 0;
      int tw;  // the warmth the clouds read
      const int land = hgt - sea;
      if (land > 0) {
        const int tl = TL8[bj] + (((TL8[bj + 1] - TL8[bj]) * bf) >> 8);
        tw = tl;
        const int tg = tl - land * 40;
        int sn = ((-tg + (grn - 128) * 20) * 5) >> 4;
        sn = sn < 0 ? 0 : sn > 255 ? 255 : sn;
        const int hl = land > 60 ? 60 : land;
        const int lr = 50 + (hl >> 1);
        const int lg = 54 + (hl >> 2);
        const int lb = 44 + (hl >> 3);
        const int wr = 226 - (hl >> 2);
        r = lr + (((wr - 18 - lr) * sn) >> 8);
        g = lg + (((wr - lg) * sn) >> 8);
        b = lb + (((wr + 14 - lb) * sn) >> 8);
        const int coast = land < 6 ? 6 - land : 0;
        r -= coast * 4;
        g -= coast * 3;
      } else {
        const int to = To8[bj] + (((To8[bj + 1] - To8[bj]) * bf) >> 8);
        const int ts = Ts8[bj] + (((Ts8[bj + 1] - Ts8[bj]) * bf) >> 8);
        tw = ts;
        const int frz = -to + (grn - 128) * 10;
        int ice = frz;
        ice = ice < 0 ? 0 : ice > 255 ? 255 : ice;
        int thk = frz >> 3;
        thk = thk < 0 ? 0 : thk > 255 ? 255 : thk;
        // open water is deep blue, and paler green-blue over the shelves round the islands
        const int sh = -land > 24 ? 0 : 24 + land;
        const int sr0 = 10 + ((sh * 3) >> 2);
        const int sg0 = 34 + sh * 2;
        const int sb0 = 86 + sh;
        const int gs = (grn - 128) >> 3;
        int ir = 96 + ((thk * 132) >> 8) + gs;
        int ig = 122 + ((thk * 116) >> 8) + gs;
        int ib = 150 + ((thk * 98) >> 8) + (gs >> 1);
        int wet = (ts + 640) >> 1;
        if (wet > 0) {
          wet = wet > 150 ? 150 : wet;
          ir += ((66 - ir) * wet) >> 8;
          ig += ((108 - ig) * wet) >> 8;
          ib += ((150 - ib) * wet) >> 8;
        }
        if (thk > 0) {
          const int l0 = t00[2] + (((t01[2] - t00[2]) * fx) >> 3);
          const int l1 = t10[2] + (((t11[2] - t10[2]) * fx) >> 3);
          int ld = ((l0 + (((l1 - l0) * fyq) >> 8)) - ldq) * 5;
          if (ld > 0) {
            ld = ld > 200 ? 200 : ld;
            ld = (ld * thk) >> 8;
            ir += ((24 - ir) * ld) >> 8;
            ig += ((48 - ig) * ld) >> 8;
            ib += ((86 - ib) * ld) >> 8;
          }
        }
        r = sr0 + (((ir - sr0) * ice) >> 8);
        g = sg0 + (((ig - sg0) * ice) >> 8);
        b = sb0 + (((ib - sb0) * ice) >> 8);
        wo = 255 - ice;
      }
      // clouds: two layers, each row shifted by its own wind, read from the
      // nearer row, more over warm water than over ice
      {
        const int lc = lon * 32;
        const int rw = fyq < 128 ? r0 : r1;
        const int na = cloudRow(rw, lc, OA);
        const int nb = cloudRow(rw, lc, OB);
        const int n = (na * wA + nb * wB) >> 8;
        int wm = tw >> 6;
        wm = wm < -24 ? -24 : wm > 48 ? 48 : wm;
        int cv = (n - 160 + wm) * 3;
        if (cv > 0) {
          cv = cv > 210 ? 210 : cv;
          r += ((224 - r) * cv) >> 8;
          g += ((230 - g) * cv) >> 8;
          b += ((240 - b) * cv) >> 8;
          wo = (wo * (256 - cv)) >> 8;
        }
      }
      // the light, and the sun's glint off what water shows
      if (wo > 0 && mu > 0) {
        const int nh = (u * hx + v * hy + nz * hz) >> 14;
        if (nh > 15360) {
          const int k = (nh - 15360) >> 4;
          const int gl = (GL[k > 64 ? 64 : k] * wo) >> 8;
          r += (gl * 230) >> 8;
          g += (gl * 220) >> 8;
          b += (gl * 190) >> 8;
        }
      }
      int li = (mu >> 6) + 16;
      li = li < 0 ? 0 : li > 272 ? 272 : li;
      const int L = SH[li];
      r = r < 0 ? 0 : (r * L) >> 8;
      g = g < 0 ? 0 : (g * L) >> 8;
      b = b < 0 ? 0 : (b * L) >> 8;
      gp[0] = (uint8_t)(r > 255 ? 255 : r);
      gp[1] = (uint8_t)(g > 255 ? 255 : g);
      gp[2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the LEDs: the surface from the grid, and the limb's air each
  for (int y = 0; y < H; y++) {
    const int v = ((y * 16 + 8 - cy16) * IR) >> 12;
    if (v <= -18022 || v >= 18022) {
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
      continue;
    }
    const int v2 = v * v;
    const uint8_t* grow = G + (y >> 1) * GW * 3;
    const int oy = y & 1;
    for (int x = 0; x < W; x++) {
      const int u = ((x * 16 + 8 - cx16) * IR) >> 12;
      if (u <= -18022 || u >= 18022) {
        PFCanvas::setPixel(x, y, 0, 0, 0);
        continue;
      }
      const int r2 = u * u + v2;
      if (r2 >= 268435456) {
        // the thin air beyond the edge, on the lit side
        const int o = (r2 - 268435456) >> 18;
        int r = 0, g = 0, b = 0;
        if (o < 96) {
          const int lm = (((u * s[0] + v * s[1]) >> 14) + 6000) >> 6;
          if (lm > 0) {
            const int k = ((((96 - o) * (96 - o)) >> 5) * (lm > 255 ? 255 : lm)) >> 8;
            r = (k * 40) >> 8;
            g = (k * 92) >> 8;
            b = (k * 190) >> 8;
          }
        }
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
        continue;
      }
      const uint8_t* p0 = grow + (x >> 1) * 3;
      int r, g, b;
      if (x & 1) {
        if (oy) {
          const uint8_t* p2 = p0 + GW * 3;
          r = (p0[0] + p0[3] + p2[0] + p2[3]) >> 2;
          g = (p0[1] + p0[4] + p2[1] + p2[4]) >> 2;
          b = (p0[2] + p0[5] + p2[2] + p2[5]) >> 2;
        } else {
          r = (p0[0] + p0[3]) >> 1;
          g = (p0[1] + p0[4]) >> 1;
          b = (p0[2] + p0[5]) >> 1;
        }
      } else if (oy) {
        const uint8_t* p2 = p0 + GW * 3;
        r = (p0[0] + p2[0]) >> 1;
        g = (p0[1] + p2[1]) >> 1;
        b = (p0[2] + p2[2]) >> 1;
      } else {
        r = p0[0];
        g = p0[1];
        b = p0[2];
      }
      // the limb's air, from seven eighths of the way out
      const int ri = r2 >> 16;
      const int nz = NZ[ri] + (((NZ[ri + 1] - NZ[ri]) * (r2 & 65535)) >> 16);
      if (nz < 8192) {
        const int mu = (u * s[0] + v * s[1] + nz * s[2]) >> 14;
        int lk = (mu + 3000) >> 6;
        if (lk > 0) {
          lk = lk > 255 ? 255 : lk;
          const int k = (LIMB[(16384 - nz) >> 7] * lk) >> 8;
          r += (k * 34) >> 8;
          g += (k * 80) >> 8;
          b += (k * 170) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace IceBelt
