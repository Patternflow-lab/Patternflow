// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sunless
// Author:  patternflow-lab
// Lineage: free-floating planets that keep warm under hydrogen (Stevenson, 1999, from memory) and the moons a planet can carry out of its system with it; Io's tidal heating, kept up by an orbit Europa forces eccentric (Peale, Cassen and Reynolds, 1979, from memory), its lava fountains and the lava lake of Loki Patera that founders and brightens every year or so (from memory); the spot Io's field line lights in Jupiter's aurora (Connerney and others, 1993, from memory) and the torus of gas Io leaves along its orbit (Voyager, 1979, from memory); a point lamp's light falling as the cosine over the distance squared, which leaves a cap of half-angle acos(R/d) lit; Ganymede's bright grooved ice and dark old regions for the ground (from memory); the planet, its moon and their numbers are invented: the moon 0.165 of the planet across at 1.4 to 2.9 radii, an orbit pressed into 26 seconds at 2 radii, the moon's crust near 1300 K, a field 14 degrees off the spin axis, and the gas glowing in oxygen's red line because no sun lights it; original, pattern round 421
// Twin:    incoming/pattern-study/patterns/sunless.js (the JavaScript is the source of truth)
//
// The device's copy of Sunless, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once and carves the
// ice: 70 caps, lanes and craters, each a dot product against the 8192 texels
// of a 128 by 64 map, then the slopes. The map's heights need 32 KB for that
// one pass, and they borrow the block the globe's LEDs are about to fill.
// A frame moves the moon by the equation of the centre, ages six lakes and
// four fountains, folds the gas the moon loses into five harmonics, and works
// out the field's pole, the oval and the two footprints by a few dozen
// multiplies. A LED on the globe then takes one table read for its height,
// two dot products and a table read for the lamp, three for the bumps, one
// for the oval with two complex powers, and a distance against each
// footprint; a LED in the rows the gas ring can reach adds a ray to the
// ring's plane and its five harmonics, about forty multiplies. A LED past the
// limb and the haze is one compare, and setFrame() has already cleared it.
// No libm call runs at all. The globe's 3,262 LEDs (82 KB) and the map
// (24 KB) come from PFMem in setup(), and the static tables come to about
// 25 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Sunless {
const char* NAME = "Sunless";
const char* const KNOB_LABELS[4] = {"Reach", "Incline", "Tides", "Haze"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int CX = 512;    // the globe's centre in 16ths of an LED
constexpr int CY = 1024;
constexpr int RQ = 416;    // its radius, 26 LEDs in 16ths
constexpr int OUTR = 5079; // the haze ring runs out to 1.24 radii (Q12)
constexpr int RM = 676;    // the moon's radius, 0.165 of the planet's (Q12)
constexpr uint32_t KROT = 28444u;  // the planet turns in 151 s (2^32 / ms)
constexpr uint32_t KOM = 20355u;   // the moon's orbit turns its long axis round in 211 s
constexpr uint32_t KWOB = 44278u;  // the orbit's tilt wobbles over 97 s
constexpr uint32_t KSWY = 24826u;  // and its line sways over 173 s
static const uint32_t KBR[3] = {184332u, 102999u, 63253u};  // the moon's crust breathes over 23.3, 41.7 and 67.9 s
constexpr int NL = 6;  // lava lakes on the moon
constexpr int NE = 4;  // fountains at once
constexpr int NSP = NL + NE;
static const uint32_t KAG[3] = {33554u, 21474u, 13421u};  // the airglow's patches drift over 128, 200 and 320 s
// the spin axis and the equator's two directions in screen space (x right, y up, z toward you), Q12
static const int AX[3] = {-825, 3711, 1526};
static const int E1[3] = {4012, 763, 314};
static const int E2[3] = {0, 1557, -3788};
// the planet's field: its north pole 14 degrees off the spin axis, cos and sin, Q12
constexpr int CB = 3974;
constexpr int SB = 991;
constexpr uint32_t KC3 = 116080u;  // the aurora's rays drift round one way over 37 s
constexpr uint32_t KC5 = 72796u;   // and the finer ones the other way over 59 s
// CORDIC: atan(2^-i) in 1/262144 of a turn
static const int ATN[16] = {32768, 19344, 10221, 5188, 2604, 1303, 652, 326, 163, 81, 41, 20, 10, 5, 3, 1};
constexpr int TW_ = 128;  // the ground's map: 128 longitudes
constexpr int TH_ = 64;   // and 64 rows even in the sine of latitude
constexpr int NQS = (2 * RM) >> 2;

// knobs, opening where the Lab opens them
float reachK = 0.0f;
float inclK = 2.0f;
float tidesK = 0.0f;
float hazeK = 0.06f;

static int16_t SIN[1024];   // Q14, 1024 steps a turn
static int16_t ZT[2048];    // the globe's height z (Q12) by radius squared (Q24 >> 13)
static int16_t SMOOTH[257];
static int16_t TI3[2048], TI1[2048];  // one over the distance, cubed and plain, Q12 capped at 8
static int16_t QS[NQS + 1], VS[NQS + 1];
static uint8_t TM[1024];
static int16_t HGT[257];
static int16_t GLW[512];
static uint8_t TCR[64], TCG[64], TCB[64];
static int16_t TLU[64];
static int16_t GAU[256];
static int16_t SPT[512];
static int16_t AUG[64], AUR[64];
static int16_t GXT[W], GYT[H];
static int16_t WI[257];
static int16_t RIB[257];
static uint8_t ALR[256], ALG[256], ALB[256];
static int16_t CRP[81];
static bool tabled = false;

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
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

// the sine of an angle in 1/262144 of a turn, interpolated, Q14
static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }
static int s12(int a8) { return sinA(a8) >> 2; }
static int c12(int a8) { return sinA(a8 + 65536) >> 2; }
static int ph(uint32_t t, uint32_t k) { return (int)((uint32_t)(t * k) >> 14); }

// the angle of (x, y) in 1/262144 of a turn, by CORDIC in integers
static int atan2i(int y, int x) {
  int X = x * 256;
  int Y = y * 256;
  int z = 0;
  if (X < 0) {
    X = -X;
    Y = -Y;
    z = 131072;
  }
  for (int i = 0; i < 16; i++) {
    const int nx = Y > 0 ? X + (Y >> i) : X - (Y >> i);
    const int ny = Y > 0 ? Y - (X >> i) : Y + (X >> i);
    z += Y > 0 ? ATN[i] : -ATN[i];
    X = nx;
    Y = ny;
  }
  return z & 262143;
}

// a unit vector from the sine of its latitude and its longitude, Q12
static void unitVec(int s, int lon, int* out) {
  const int c = isqrt(16777216 - s * s);
  out[0] = (c * c12(lon)) >> 12;
  out[1] = (c * s12(lon)) >> 12;
  out[2] = s;
}

// exp(-u) by 1 / (1 + u + u^2 / 2 + u^3 / 6) for u up to 2 or so, Q12 in and out
static int expn(int u) {
  const int u2 = (u * u) >> 12;
  const int u3 = (u2 * u) >> 12;
  return 16777216 / (4096 + u + (u2 >> 1) + ((u3 * 683) >> 12));
}

static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  for (int i = 0; i < 2048; i++) ZT[i] = (int16_t)isqrt((2048 - i) * 8192 - 4096);
  for (int i = 0; i <= 256; i++) SMOOTH[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i < 2048; i++) {
    const int l2 = i * 32 + 16;
    const int l = isqrt(l2 * 4096);
    const int l3 = (((l * l) >> 12) * l) >> 12;
    int v = 16777216 / l3;
    TI3[i] = (int16_t)(v > 32767 ? 32767 : v);
    v = 16777216 / l;
    TI1[i] = (int16_t)(v > 32767 ? 32767 : v);
  }
  for (int k = 0; k <= NQS; k++) {
    const int m = k * 4;
    QS[k] = (int16_t)((m * m) / (4 * RM));
    VS[k] = SMOOTH[(k * 256) / NQS];
  }
  for (int i = 0; i < 1024; i++) {
    const int v = (i * 300) / (i + 60);
    TM[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  {
    const int den0 = 5335;
    const int r0 = isqrt(den0 * 4096);
    const int d0 = (den0 * r0) >> 12;
    for (int i = 0; i <= 256; i++) {
      const int c = i * 32 - 4096;
      const int den = den0 - ((4506 * c) >> 12);
      const int rt = isqrt(den * 4096);
      const int d15 = (den * rt) >> 12;
      HGT[i] = (int16_t)((d0 * 256) / d15);
    }
  }
  for (int i = 0; i < 512; i++) {
    const int q = (256 * 16) / (16 + i);
    const int v = (q * q) >> 8;
    const int cut = i > 256 ? ((512 - i) * 256) / 256 : 256;
    GLW[i] = (int16_t)((v * cut) >> 8);
  }
  {
    static const uint8_t TA[8][3] = {{255, 72, 8},    {255, 92, 14},   {255, 112, 24},  {255, 130, 40},
                                     {255, 148, 62},  {255, 165, 86},  {255, 182, 112}, {255, 198, 140}};
    static const int LUA[8] = {2090, 2990, 4096, 5370, 6770, 8360, 10120, 12040};
    for (int i = 0; i < 64; i++) {
      const int j = i / 10;
      const int f = i - j * 10;
      const int j1 = j < 7 ? j + 1 : 7;
      TCR[i] = (uint8_t)((TA[j][0] * (10 - f) + TA[j1][0] * f) / 10);
      TCG[i] = (uint8_t)((TA[j][1] * (10 - f) + TA[j1][1] * f) / 10);
      TCB[i] = (uint8_t)((TA[j][2] * (10 - f) + TA[j1][2] * f) / 10);
      TLU[i] = (int16_t)((LUA[j] * (10 - f) + LUA[j1] * f) / 10);
    }
  }
  for (int i = 0; i < 256; i++) {
    const int e1 = expn((i * i) >> 3);
    const int e2 = (e1 * e1) >> 12;
    GAU[i] = (int16_t)((((e2 * e2) >> 12) * 256) >> 12);
  }
  for (int i = 0; i < 512; i++) {
    const int e1 = expn((i * 29) >> 2);
    const int core = (e1 * e1) >> 12;
    const int q = 16777216 / (4096 + i * 42);
    const int halo = (q * q) >> 12;
    const int v = (core * 200 + halo * 56) >> 12;
    SPT[i] = (int16_t)(i > 384 ? (v * (512 - i)) >> 7 : v);
  }
  for (int i = 0; i < 64; i++) {
    const int h = i * 16 + 8;
    const int ug = h < 240 ? 4096 - ((h * 4096) / 240) : 0;
    const int ur = h < 520 ? 4096 - ((h * 4096) / 520) : 0;
    AUG[i] = (int16_t)((((ug * ug) >> 12) * 256) >> 12);
    AUR[i] = (int16_t)((ur * 256) >> 12);
  }
  for (int x = 0; x < W; x++) GXT[x] = (int16_t)((((x * 16 + 8) - CX) * 4096) / RQ);
  for (int y = 0; y < H; y++) GYT[y] = (int16_t)(((CY - (y * 16 + 8)) * 4096) / RQ);
  for (int i = 0; i <= 256; i++) {
    const int w = i < 32 ? 4096 : i * 128;
    WI[i] = (int16_t)(16777216 / isqrt(w * 4096));
  }
  for (int i = 0; i <= 256; i++) {
    const int h = i * 16;
    const int h2 = (h * h) >> 12;
    const int h3 = (h2 * h) >> 12;
    RIB[i] = (int16_t)((h3 * h3) >> 12);
  }
  for (int i = 0; i < 256; i++) {
    if (i < 128) {
      ALR[i] = (uint8_t)(64 + (((150 - 64) * i) >> 7));
      ALG[i] = (uint8_t)(48 + (((146 - 48) * i) >> 7));
      ALB[i] = (uint8_t)(42 + (((150 - 42) * i) >> 7));
    } else {
      const int k = i - 128;
      ALR[i] = (uint8_t)(150 + (((236 - 150) * k) >> 7));
      ALG[i] = (uint8_t)(146 + (((240 - 146) * k) >> 7));
      ALB[i] = (uint8_t)(150 + (((255 - 150) * k) >> 7));
    }
  }
  for (int i = 0; i <= 80; i++) {
    const int q = i * 128;
    int h;
    if (q < 4096) h = -1024 + ((((q * q) >> 12) * 1300) >> 12);
    else if (q < 6144) {
      const int u = q - 4096;
      const int w = 2048 - u;
      h = (((w * w) >> 11) * 276) >> 11;
    } else h = 0;
    CRP[i] = (int16_t)h;
  }
  tabled = true;
}

// state
static bool built = false;
static bool first = true;
static bool place = false;
static uint32_t tms = 0u;
static uint32_t tr = 0u;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static uint32_t mph = 0u;  // the moon's mean anomaly, 2^32 a turn
static int om0 = 0, wob0 = 0, swy0 = 0;
static int br0[3], ag0[3];
// the ground, from PFMem
static uint8_t* GBLK = nullptr;
static uint8_t* TT = nullptr;
static int8_t* GE = nullptr;
static int8_t* GN = nullptr;
// the LEDs of the globe and its haze, row by row, from PFMem
static int16_t SX0[H], SX1[H];
static int BASE[H];
static int nLed = 0;
static uint8_t* LBLK = nullptr;
static int16_t *LNX = nullptr, *LNY = nullptr, *LNZ = nullptr, *LEX = nullptr, *LEY = nullptr, *LEZ = nullptr;
static int16_t *LTX = nullptr, *LTY = nullptr, *LTZ = nullptr;
static uint16_t* LU0 = nullptr;
static uint8_t *LKIND = nullptr, *LVV = nullptr, *LSL = nullptr, *LAG = nullptr, *LAZ = nullptr;
static int16_t PAT[256];  // the airglow round the limb this frame, out of 256
// the aurora
static int mlon = 0, sub = 0, nextSub = 0, subDly = 0, c30 = 0, c50 = 0;
static int mp[3], m1[3], m2[3];
static int acg = 0, acr = 0, gk = 0, rk = 0, aG = 0, aR = 0, isn = 0, cs3 = 0, sn3 = 0, cs5 = 0, sn5 = 0;
static int fN[3], fS[3], fA = 0;
// the gas ring
static int hc[5], hs[5];
static int RAT[256];  // how bright the ring is by its angle this frame: its clouds and the moon's side, Q12
static uint8_t* RANG = nullptr;  // the angle round the ring by where you are in its plane, first quarter, from PFMem
static int gU0 = 0, gU1 = 0, gV2 = 0, iNz = 0, ga2 = 0, giha = 0, gia = 0, gcot = 0, gisig = 0, gcut = 0, gAmp = 0;
static int ringY0 = 0, ringY1 = 0;
static int NXG[W], UXG[W], VXG[W];
static int gNy = 0, gUy = 0, gVy = 0;
// the haze, by knob
static int hzk = -99999;
static int hzAmt = 0, hzH = 0, hzDip = 0, bumpK = 256;
static int16_t TRN[64], HZV[64], HZR[64];
// the lakes and fountains, in the moon's own frame (x toward the planet, z along its orbit's pole), Q12
static int lx[NL], ly[NL], lz[NL], lT[NL], lE[NL], lD[NL];
static uint8_t eOn[NE];
static int eAge[NE], eLife[NE], eAmp[NE], fx[NE], fy[NE], fz[NE];
static int nextE = 0;
// the frame
static int mx = 0, my = 0, mz = 0, mm = 0;
static int Lr = 0, Lg = 0, Lb = 0;
static int rot = 0;
static int mpx = 0, mpy = 0, mq = 0, invq = 0;
static int haloS = 0, hR = 0, hG = 0, hB = 0;
static int cR = 0, cG = 0, cB = 0;
static int scx[NSP], scy[NSP], scz[NSP], scos[NSP], sinv[NSP], sR[NSP], sG[NSP], sB[NSP];
static int U[3], V[3];
static int16_t* RG = nullptr;  // the gas ring on every other row, worked out before the rows are drawn, from PFMem

static void countLeds() {
  int n = 0;
  const int r2o = OUTR * OUTR;
  for (int y = 0; y < H; y++) {
    int x0 = W;
    int x1 = -1;
    const int gy = ((CY - (y * 16 + 8)) * 4096) / RQ;
    for (int x = 0; x < W; x++) {
      const int gx = (((x * 16 + 8) - CX) * 4096) / RQ;
      if (gx * gx + gy * gy < r2o) {
        if (x < x0) x0 = x;
        x1 = x;
      }
    }
    SX0[y] = (int16_t)x0;
    SX1[y] = (int16_t)x1;
    BASE[y] = n;
    if (x1 >= x0) n += x1 - x0 + 1;
  }
  nLed = n;
}

static void buildGround(int32_t* hgt) {
  int CU[TW_], SU[TW_], CVR[TH_], SVR[TH_];
  for (int u = 0; u < TW_; u++) {
    CU[u] = c12((u * 2 + 1) * 1024);
    SU[u] = s12((u * 2 + 1) * 1024);
  }
  for (int v = 0; v < TH_; v++) {
    SVR[v] = ((v * 2 + 1) * 4096) / TH_ - 4096;
    CVR[v] = isqrt(16777216 - SVR[v] * SVR[v]);
  }
  for (int i = 0; i < TW_ * TH_; i++) {
    hgt[i] = 0;
    TT[i] = 128;
  }
  // old dark terrain in wide patches, the rest pale: each patch a cap 30 to 55 degrees across with a ragged edge
  for (int g = 0; g < 6; g++) {
    int cv[3];
    const int la = (int)(rnd() & 8191u) - 4096;
    const int lo = (int)(rnd() & 262143u);
    unitVec(la, lo, cv);
    const uint32_t h = rnd();
    const int cr = 3300 + (int)(h & 511u);
    const int rg = (int)((h >> 9) & 262143u);
    for (int v = 0; v < TH_; v++) {
      const int p2 = SVR[v];
      for (int u = 0; u < TW_; u++) {
        const int p0 = (CVR[v] * CU[u]) >> 12;
        const int p1 = (CVR[v] * SU[u]) >> 12;
        const int i = v * TW_ + u;
        const int dt = (p0 * cv[0] + p1 * cv[1] + p2 * cv[2]) >> 12;
        if (dt < cr - 500) continue;
        const int wob = (sinA(p0 * 9 + rg) + sinA(p1 * 13 - rg) + sinA(p2 * 11 + (rg >> 1))) >> 6;
        const int e = dt - cr + (wob >> 2);
        if (e <= -120) continue;
        const int tv = e >= 120 ? 30 : 128 - (((e + 120) * 98) / 240);
        if (tv < TT[i]) TT[i] = (uint8_t)tv;
      }
    }
  }
  // broad lanes of young grooved ice along small circles, each scored with parallel ridges
  for (int g = 0; g < 4; g++) {
    int gv[3];
    const int la = (int)(rnd() & 8191u) - 4096;
    const int lo = (int)(rnd() & 262143u);
    unitVec(la, lo, gv);
    const int off = (int)(rnd() & 2047u) - 1024;
    const int hw = 420 + (int)(rnd() & 511u);
    const int fr = 30 + (int)(rnd() & 15u);
    const int amp = 500 + (int)(rnd() & 511u);
    for (int v = 0; v < TH_; v++) {
      const int p2 = SVR[v];
      for (int u = 0; u < TW_; u++) {
        const int p0 = (CVR[v] * CU[u]) >> 12;
        const int p1 = (CVR[v] * SU[u]) >> 12;
        const int i = v * TW_ + u;
        const int d = ((p0 * gv[0] + p1 * gv[1] + p2 * gv[2]) >> 12) - off;
        const int ad = d < 0 ? -d : d;
        if (ad >= hw + 120) continue;
        const int tp = ad <= hw ? 256 : 256 - (((ad - hw) * 256) / 120);
        const int rid = sinA(d * fr * 8);
        hgt[i] += (((rid * amp) >> 14) * tp) >> 8;
        const int tv = 150 + (((rid + 16384) * 50) >> 15);
        const int t0 = TT[i];
        const int nt = t0 + (((tv - t0) * tp) >> 8);
        if (nt > t0) TT[i] = (uint8_t)nt;
      }
    }
  }
  // craters: a few old wide ones, many small; a third fresh, ringed with bright ejecta
  for (int c = 0; c < 60; c++) {
    int cv[3];
    const int la = (int)(rnd() & 8191u) - 4096;
    const int lo = (int)(rnd() & 262143u);
    unitVec(la, lo, cv);
    const uint32_t h = rnd();
    const bool big = c < 7;
    const int rad = big ? 600 + (int)(h & 511u) : 250 + (int)(h & 255u);
    const int dep = big ? 1400 + (int)((h >> 8) & 1023u) : 1000 + (int)((h >> 8) & 767u);
    const bool fresh = !big && ((h >> 20) % 3u) == 0u;
    const int r25 = (rad * 5) >> 1;
    const int rf = fresh ? rad * 4 : r25;
    const int lim = 2 * 4096 - ((rf * rf) >> 12);
    const int sp = (int)((h >> 24) & 63u);
    for (int v = 0; v < TH_; v++) {
      const int p2 = SVR[v];
      for (int u = 0; u < TW_; u++) {
        const int p0 = (CVR[v] * CU[u]) >> 12;
        const int p1 = (CVR[v] * SU[u]) >> 12;
        const int i = v * TW_ + u;
        const int dt = (p0 * cv[0] + p1 * cv[1] + p2 * cv[2]) >> 12;
        if (dt * 2 <= lim) continue;
        const int ch = isqrt((4096 - dt) * 8192);
        const int q = (ch * 4096) / rad;
        if (q < 10240) hgt[i] += (CRP[q >> 7] * dep) >> 10;
        if (q < 4096 && TT[i] < 120) TT[i] = 120;
        if (fresh && q < 16384) {
          const int ex = p0 - cv[0];
          const int ey = p1 - cv[1];
          const int ez = p2 - cv[2];
          const int az = atan2i(ex + ez, ey - ez);
          const int ray = sinA((az * 7) + sp * 4096) + sinA((az * 13) + sp * 9000);
          const int fall = q < 4096 ? 256 : 256 - (((q - 4096) * 256) / 12288);
          int b = q < 5000 ? 230 : 120 + (((ray > 0 ? ray : 0) * 130) >> 15);
          b = 40 + (((b - 40) * fall) >> 8);
          if (b > TT[i]) TT[i] = (uint8_t)(b > 255 ? 255 : b);
        }
      }
    }
  }
  // the slopes east and north, Q7, from differences two texels apart
  for (int v = 0; v < TH_; v++) {
    const int sv = SVR[v];
    int cl = isqrt(16777216 - sv * sv);
    if (cl < 400) cl = 400;
    for (int u = 0; u < TW_; u++) {
      const int i = v * TW_ + u;
      const int de = hgt[v * TW_ + ((u + 1) & 127)] - hgt[v * TW_ + ((u + 127) & 127)];
      const int vn = v < TH_ - 1 ? v + 1 : v;
      const int vs = v > 0 ? v - 1 : v;
      const int dn = ((hgt[vn * TW_ + u] - hgt[vs * TW_ + u]) * 2) / (vn - vs);
      int ge = (de * 163) / (cl * 2);
      int gn = (dn * cl) >> 17;
      ge = ge > 127 ? 127 : ge < -127 ? -127 : ge;
      gn = gn > 127 ? 127 : gn < -127 ? -127 : gn;
      GE[i] = (int8_t)ge;
      GN[i] = (int8_t)gn;
    }
  }
}

static void buildGlobe() {
  for (int y = 0; y < H; y++) {
    const int gy = ((CY - (y * 16 + 8)) * 4096) / RQ;
    for (int x = SX0[y]; x <= SX1[y]; x++) {
      const int k = BASE[y] + x - SX0[y];
      const int gx = (((x * 16 + 8) - CX) * 4096) / RQ;
      const int r2 = gx * gx + gy * gy;
      LKIND[k] = 0;
      LNX[k] = LNY[k] = LNZ[k] = LEX[k] = LEY[k] = LEZ[k] = LTX[k] = LTY[k] = LTZ[k] = 0;
      LU0[k] = 0;
      LVV[k] = LSL[k] = LAG[k] = LAZ[k] = 0;
      // the airglow: a layer 0.015 radii up, seen edge on as a line round the limb about 1.4 LEDs wide
      {
        const int rr = isqrt(r2);
        int d = rr - 4158;
        d = d < 0 ? -d : d;
        const int w = 300;
        if (d < w) {
          const int u = 4096 - ((d * d * 4096) / (w * w));
          LAG[k] = (uint8_t)((((u * u) >> 12) * 255) >> 12);
        }
        LAZ[k] = (uint8_t)(atan2i(gy, gx) >> 10);
      }
      if (r2 < 16777216) {
        LKIND[k] = 1;
        const int nz = ZT[r2 >> 13];
        LNX[k] = (int16_t)gx;
        LNY[k] = (int16_t)gy;
        LNZ[k] = (int16_t)nz;
        const int sl = (gx * AX[0] + gy * AX[1] + nz * AX[2]) >> 12;
        const int p = (gx * E1[0] + gy * E1[1] + nz * E1[2]) >> 12;
        const int q = (gx * E2[0] + gy * E2[1] + nz * E2[2]) >> 12;
        const int vi = ((sl + 4096) * TH_) >> 13;
        LVV[k] = (uint8_t)(vi < 0 ? 0 : vi > TH_ - 1 ? TH_ - 1 : vi);
        LU0[k] = (uint16_t)(atan2i(q, p) >> 3);
        int ex = (AX[1] * nz - AX[2] * gy) >> 12;
        int ey = (AX[2] * gx - AX[0] * nz) >> 12;
        int ez = (AX[0] * gy - AX[1] * gx) >> 12;
        int el = isqrt(ex * ex + ey * ey + ez * ez);
        if (el < 64) {
          ex = E1[0];
          ey = E1[1];
          ez = E1[2];
          el = 4096;
        }
        ex = (ex * 4096) / el;
        ey = (ey * 4096) / el;
        ez = (ez * 4096) / el;
        LEX[k] = (int16_t)ex;
        LEY[k] = (int16_t)ey;
        LEZ[k] = (int16_t)ez;
        LTX[k] = (int16_t)((gy * ez - nz * ey) >> 12);
        LTY[k] = (int16_t)((nz * ex - gx * ez) >> 12);
        LTZ[k] = (int16_t)((gx * ey - gy * ex) >> 12);
        int sli = nz < 520 ? 63 : (4096 * 8) / nz;
        if (sli > 63) sli = 63;
        LSL[k] = (uint8_t)sli;
      } else {
        LKIND[k] = 2;
        const int r = isqrt(r2);
        LNX[k] = (int16_t)((gx * 4096) / r);
        LNY[k] = (int16_t)((gy * 4096) / r);
        const int h = r - 4096;
        LNZ[k] = (int16_t)h;
        const int ih = 16777216 / r;
        LEX[k] = (int16_t)isqrt(16777216 - ih * ih);
        LSL[k] = (uint8_t)((h >> 4) > 63 ? 63 : h >> 4);
      }
    }
  }
}

static void buildHaze(int k4) {
  const int f = k4 + 4096;
  hzAmt = k4 <= -4096 ? 0 : k4 < 0 ? (f * 1434) >> 12 : 1434 + ((k4 * 5734) >> 12);
  const int tau = k4 < 0 ? (f * 819) >> 12 : 819 + ((k4 * 2458) >> 12);
  hzH = 80 + ((f * 290) >> 13);
  hzDip = isqrt(hzH * 2 * 4096);
  bumpK = 256 - ((f * 150) >> 13);
  for (int i = 0; i < 64; i++) {
    const int sl = i < 8 ? 8 : i;
    int x = (tau * sl) >> 3;
    if (x > 16384) x = 16384;
    const int x2 = (x * x) >> 12;
    const int x3 = (x2 * x) >> 12;
    const int den = 4096 + x + (x2 >> 1) + ((x3 * 683) >> 12);
    const int e = 16777216 / den;
    TRN[i] = (int16_t)((e * 256) >> 12);
    HZV[i] = (int16_t)(256 - TRN[i]);
  }
  const int top = 290 + ((f * 500) >> 13);
  const int dmax = tau < 2400 ? 64 + ((tau * 180) / 2400) : 244;
  for (int i = 0; i < 64; i++) {
    const int h = i * 16 + 8;
    if (h >= top) {
      HZR[i] = 0;
      continue;
    }
    const int u = 4096 - ((h * 4096) / top);
    HZR[i] = (int16_t)((((u * u) >> 12) * dmax) >> 12);
  }
  hzk = k4;
}

static void spawnFountain(int i, bool great) {
  int v3[3];
  // fountains break out more often on the side that faces the planet, where the kneading is hardest
  const int sv = (int)(rnd() & 8191u) - 4096;
  const int lon = (int)(rnd() & 262143u);
  unitVec(sv, lon, v3);
  if (v3[0] < 0 && (rnd() & 3u) != 0u) v3[0] = -v3[0];
  fx[i] = v3[0];
  fy[i] = v3[1];
  fz[i] = v3[2];
  eOn[i] = 1;
  eAge[i] = 0;
  const uint32_t h = rnd();
  eLife[i] = great ? 6000 + (int)(h % 3000u) : 1800 + (int)(h % 2600u);
  eAmp[i] = great ? 3400 + (int)((h >> 12) & 1023u) : 900 + (int)((h >> 12) & 1023u);
}

void setup() {
  buildTables();
  countLeds();
  if (!LBLK) {
    int bytes = nLed * 25;
    if (bytes < TW_ * TH_ * 4) bytes = TW_ * TH_ * 4;
    LBLK = (uint8_t*)PFMem::alloc((size_t)bytes);
  }
  if (!GBLK) GBLK = (uint8_t*)PFMem::alloc((size_t)(TW_ * TH_ * 3 + 4096 + (H >> 1) * W * 2));
  built = false;
  if (!LBLK || !GBLK) return;
  {
    const int n = nLed;
    int16_t* p = (int16_t*)LBLK;
    LNX = p;
    LNY = p + n;
    LNZ = p + 2 * n;
    LEX = p + 3 * n;
    LEY = p + 4 * n;
    LEZ = p + 5 * n;
    LTX = p + 6 * n;
    LTY = p + 7 * n;
    LTZ = p + 8 * n;
    LU0 = (uint16_t*)(p + 9 * n);
    uint8_t* b = (uint8_t*)(p + 10 * n);
    LKIND = b;
    LVV = b + n;
    LSL = b + 2 * n;
    LAG = b + 3 * n;
    LAZ = b + 4 * n;
    TT = GBLK;
    GE = (int8_t*)(GBLK + TW_ * TH_);
    GN = (int8_t*)(GBLK + 2 * TW_ * TH_);
    RANG = GBLK + 3 * TW_ * TH_;
    RG = (int16_t*)(GBLK + 3 * TW_ * TH_ + 4096);
    for (int i = 0; i < 64; i++)
      for (int j = 0; j < 64; j++) RANG[i * 64 + j] = (uint8_t)(atan2i(j * 128 + 64, i * 128 + 64) >> 10);
  }
  // everything back to where a fresh start has it
  first = true;
  place = false;
  tr = 0u;
  k1s = k2s = k3s = k4s = 0;
  mph = 0u;
  sub = 0;
  subDly = 0;
  for (int i = 0; i < 5; i++) hc[i] = hs[i] = 0;
  for (int i = 0; i < 256; i++) RAT[i] = 0;
  for (int i = 0; i < NE; i++) {
    eOn[i] = 0;
    eAge[i] = eLife[i] = eAmp[i] = fx[i] = fy[i] = fz[i] = 0;
  }
  hzk = -99999;
  hzAmt = hzH = hzDip = 0;
  bumpK = 256;
  mx = my = mz = mm = 0;
  Lr = Lg = Lb = 0;
  rot = 0;
  mpx = mpy = mq = invq = 0;
  haloS = hR = hG = hB = 0;
  cR = cG = cB = 0;
  gU0 = gU1 = gV2 = iNz = ga2 = giha = gia = gcot = gisig = gcut = gAmp = 0;
  ringY0 = ringY1 = 0;
  gNy = gUy = gVy = 0;

  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tms = 30000u + (rnd() & 8191u);
  buildGround((int32_t*)LBLK);
  buildGlobe();
  om0 = (int)(rnd() & 262143u);
  wob0 = (int)(rnd() & 262143u);
  swy0 = (int)(rnd() & 262143u);
  for (int i = 0; i < 3; i++) br0[i] = (int)(rnd() & 262143u);
  for (int i = 0; i < 3; i++) ag0[i] = (int)(rnd() & 262143u);
  mlon = (int)(rnd() & 32767u);
  c30 = (int)(rnd() & 262143u);
  c50 = (int)(rnd() & 262143u);
  nextSub = 9000 + (int)(rnd() & 16383u);
  for (int i = 0; i < NL; i++) {
    int v3[3];
    const int la = (int)(rnd() & 8191u) - 4096;
    const int lo = (int)(rnd() & 262143u);
    unitVec(la, lo, v3);
    lx[i] = v3[0];
    ly[i] = v3[1];
    lz[i] = v3[2];
    lT[i] = 2000 + (int)(rnd() % 20000u);
    lE[i] = -1;
    lD[i] = 0;
  }
  // one fountain already up, so the moon opens alive
  spawnFountain(0, false);
  eAge[0] = 400;
  eLife[0] = 4200;
  nextE = 2500 + (int)(rnd() & 4095u);
  built = true;
}

// where the moon is at time t with the knobs as they stand; fills U, V and o: x, y, z, r, theta, e, a
static void orbit(uint32_t t, uint32_t mphv, int* o) {
  const int a = 8192 + (k1s < 0 ? (k1s * 2458) >> 12 : (k1s * 3686) >> 12);
  int emax = 4096 - ((5571 * 4096) / a);
  if (emax > 1229) emax = 1229;
  if (emax < 0) emax = 0;
  const int fe = k3s < 0 ? ((k3s + 4096) * 1638) >> 12 : 1638 + ((k3s * 2458) >> 12);
  const int e = (emax * fe) >> 12;
  const int mu = (int)(mphv >> 14);
  const int nu = mu + ((((e * 83443) >> 12) * sinA(mu)) >> 14) +
                 ((((((e * e) >> 12) * 52152) >> 12) * sinA(mu * 2)) >> 14);
  const int r = (a * (4096 - ((e * e) >> 12))) / (4096 + ((e * cosA(nu)) >> 14));
  const int om = ph(t, KOM) + om0;
  const int th = (nu + om) & 262143;
  const int inc = 16020 + ((4369 * sinA(ph(t, KWOB) + wob0)) >> 14);
  const int psi = (((k2s - 2048) * 18204) >> 10) + ((8738 * sinA(ph(t, KSWY) + swy0)) >> 14);
  const int sp = s12(psi);
  const int cp = c12(psi);
  const int si = s12(inc);
  const int ci = c12(inc);
  U[0] = -sp;
  U[1] = cp;
  U[2] = 0;
  V[0] = (si * cp) >> 12;
  V[1] = (si * sp) >> 12;
  V[2] = ci;
  const int ct = c12(th);
  const int stt = s12(th);
  o[0] = (r * ((ct * U[0] + stt * V[0]) >> 12)) >> 12;
  o[1] = (r * ((ct * U[1] + stt * V[1]) >> 12)) >> 12;
  o[2] = (r * ((ct * U[2] + stt * V[2]) >> 12)) >> 12;
  o[3] = r;
  o[4] = th;
  o[5] = e;
  o[6] = a;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &inclK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tidesK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &hazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(reachK * 4096.0f);
  const int t2 = PFMath::ifloor(inclK * 1024.0f);
  const int t3 = PFMath::ifloor(tidesK * 4096.0f);
  const int t4 = PFMath::ifloor(hazeK * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    place = true;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (hzk != k4s) buildHaze(k4s);

  // the moon's period by its orbit's size, 26 s at 2 radii, as (a/2)^1.5
  const int a0 = 8192 + (k1s < 0 ? (k1s * 2458) >> 12 : (k1s * 3686) >> 12);
  const int xa = a0 >> 1;
  const int x15 = (xa * isqrt(xa * 4096)) >> 12;
  const int kp = 676622336 / x15;
  if (place) {
    // the moon opens up and to the right in front of the globe, two and a half seconds in
    place = false;
    const uint32_t t25 = t + 2500u;
    const int j1 = (int)(rnd() & 16383u) - 8192;
    const int l1 = (int)(rnd() & 1u) << 17;
    swy0 = (j1 + l1 - ph(t25, KSWY)) & 262143;
    const int j2 = (int)(rnd() & 16383u) - 8192;
    const int l2 = (int)(rnd() & 1u) << 17;
    wob0 = (j2 + l2 - ph(t25, KWOB)) & 262143;
    om0 = (32768 - ph(t25, KOM)) & 262143;
    mph = 0u - (uint32_t)2500u * (uint32_t)kp;
  }
  mph += (uint32_t)ms * (uint32_t)kp;
  int o[7];
  orbit(t, mph, o);
  mx = o[0];
  my = o[1];
  mz = o[2];
  const int r = o[3];
  const int e = o[5];
  mm = (mx * mx + my * my + mz * mz) >> 12;
  rot = (int)(((uint32_t)(t * KROT) >> 17) & 32767u);

  // the moon's frame: x toward the planet, z its orbit's pole
  const int bx[3] = {-((mx * 4096) / r), -((my * 4096) / r), -((mz * 4096) / r)};
  const int bz[3] = {(U[1] * V[2] - U[2] * V[1]) >> 12, (U[2] * V[0] - U[0] * V[2]) >> 12,
                     (U[0] * V[1] - U[1] * V[0]) >> 12};
  const int by[3] = {(bz[1] * bx[2] - bz[2] * bx[1]) >> 12, (bz[2] * bx[0] - bz[0] * bx[2]) >> 12,
                     (bz[0] * bx[1] - bz[1] * bx[0]) >> 12};

  // how hot: tidal heat goes as e^2 and as the distance to the -7.5
  int heat = ((((e * e) >> 12) * 4096) / 369) + 205;
  {
    const int y = 33554432 / o[6];
    const int y2 = (y * y) >> 12;
    const int y4 = (y2 * y2) >> 12;
    const int y7 = (((y4 * y2) >> 12) * y) >> 12;
    const int g = (y7 * isqrt(y * 4096)) >> 12;
    heat = ((heat >> 2) * g) >> 10;
  }
  if (heat > 4096) heat = 4096;
  const int nearP = cosA((int)(mph >> 14));
  const int br = sinA(ph(t, KBR[0]) + br0[0]) + (sinA(ph(t, KBR[1]) + br0[1]) >> 1) +
                 (sinA(ph(t, KBR[2]) + br0[2]) >> 1);
  int ti = 4 + ((heat * 32) >> 12) + ((br * 3) >> 15) + ((((nearP * e) >> 14) * 10) >> 12);
  ti = ti < 0 ? 0 : ti > 40 ? 40 : ti;
  // fountains: more of them with more heat, and near the close pass
  nextE -= ms + (((((nearP > 0 ? nearP : 0) * e) >> 14) * ms) >> 11);
  if (nextE <= 0) {
    int slot = -1;
    int oldest = -1;
    for (int i = 0; i < NE; i++) {
      if (!eOn[i]) {
        slot = i;
        break;
      }
      if (eAge[i] > oldest) {
        oldest = eAge[i];
        slot = i;
      }
    }
    const bool great = (rnd() % 5u) == 0u;
    spawnFountain(slot, great);
    if (great && subDly <= 0) subDly = 2500 + (int)(rnd() & 2047u);
    const int base = 14000 - ((heat * 10000) >> 12);
    nextE = ((base * (300 + (int)(rnd() & 1023u))) >> 10) + 600;
  }
  for (int i = 0; i < NE; i++) {
    if (!eOn[i]) continue;
    eAge[i] += ms;
    if (eAge[i] >= eLife[i]) eOn[i] = 0;
  }
  // the gas the moon loses into its ring
  {
    int dep = ((200 + (heat >> 3)) * ms) >> 8;
    for (int i = 0; i < NE; i++) {
      if (!eOn[i]) continue;
      const int ag = eAge[i];
      const int u = 4096 - ((ag * 4096) / eLife[i]);
      const int fo = (eAmp[i] * u) >> 12;
      dep += (fo * ms) / 375;
    }
    const int psi = (o[4] - (rot << 3)) & 262143;
    for (int k = 0; k < 5; k++) {
      const int tau = k == 0 ? 20000 : 18000 - k * 2500;
      hc[k] -= (hc[k] * ms) / tau;
      hs[k] -= (hs[k] * ms) / tau;
      const int pk = (psi * k) & 262143;
      hc[k] += (dep * c12(pk)) >> 12;
      hs[k] += (dep * s12(pk)) >> 12;
    }
    // drawn with Fejer's weights, so one cloud stays a single smooth hump, round the ring by angle; brighter beside
    // the moon
    int rA[5] = {0, 0, 0, 0, 0};
    int rB[5] = {0, 0, 0, 0, 0};
    for (int k = 1; k < 5; k++) {
      const int fk = 2 * (5 - k);
      rA[k] = ((hc[k] >> 4) * fk) / 5;
      rB[k] = ((hs[k] >> 4) * fk) / 5;
    }
    const int h0 = hc[0] >> 4;
    const int ps = (rot << 3) & 262143;
    for (int j = 0; j < 256; j++) {
      const int an = j * 1024;
      int sum = 0;
      for (int k = 1; k < 5; k++) {
        const int pk = (k * (an - ps)) & 262143;
        sum += rA[k] * c12(pk) + rB[k] * s12(pk);
      }
      int h = h0 + (sum >> 12);
      if (h < 0) h = 0;
      const int cm = c12(an - o[4]);
      RAT[j] = 1229 + h + ((RIB[(cm + 4096) >> 5] * 3072) >> 12);
    }
  }

  // light: the crust, the lakes, the fountains
  const int cl = (TLU[ti] * 2867) >> 12;
  int lr = (cl * TCR[ti]) >> 8;
  int lg = (cl * TCG[ti]) >> 8;
  int lb = (cl * TCB[ti]) >> 8;
  int Vl = cl;
  const int tl = ti + 12;
  cR = TCR[ti];
  cG = (TCG[ti] * 230) >> 8;
  cB = (TCB[ti] * 160) >> 8;
  int lsum = 0;
  int lvis = 0;
  for (int i = 0; i < NL; i++) {
    if (lE[i] >= 0) {
      lE[i] += ms;
      if (lE[i] >= lD[i]) lE[i] = -1;
    } else {
      lT[i] -= ms;
      if (lT[i] <= 0) {
        lE[i] = 0;
        lD[i] = 4000 + (int)(rnd() % 5000u);
        lT[i] = 6000 + (int)(rnd() % 18000u);
      }
    }
    const int le = lE[i];
    int env = 0;
    if (le >= 0) {
      if (le < 700) env = (le * 4096) / 700;
      else {
        const int u = 4096 - (((le - 700) * 4096) / (lD[i] - 700));
        env = (u * u) >> 12;
      }
    }
    const int wl = 410 + ((env * 2867) >> 12);
    const int wp = lx[i] < -819 ? 0 : ((lx[i] + 819) * 3413) >> 12;
    lsum += (wl * wp) >> 12;
    const int j = i;
    scx[j] = (lx[i] * bx[0] + ly[i] * by[0] + lz[i] * bz[0]) >> 12;
    scy[j] = (lx[i] * bx[1] + ly[i] * by[1] + lz[i] * bz[1]) >> 12;
    scz[j] = (lx[i] * bx[2] + ly[i] * by[2] + lz[i] * bz[2]) >> 12;
    const int wv = scz[j] < -819 ? 0 : ((scz[j] + 819) * 3413) >> 12;
    lvis += (wl * wv) >> 12;
    scos[j] = 400 + ((env * 300) >> 12);
    const int th = tl + ((env * 10) >> 12);
    sR[j] = TCR[th];
    sG[j] = (TCG[th] * (400 + ((env * 100) >> 12))) >> 8;
    sB[j] = (TCB[th] * 400) >> 8;
  }
  const int ll = (((TLU[tl] * lsum) >> 12) * 4915) >> 12;
  lr += (ll * TCR[tl]) >> 8;
  lg += (ll * TCG[tl]) >> 8;
  lb += (ll * TCB[tl]) >> 8;
  Vl += (((TLU[tl] * lvis) >> 12) * 4915) >> 12;
  const int te = ti + 35 > 63 ? 63 : ti + 35;
  for (int i = 0; i < NE; i++) {
    const int j = NL + i;
    if (!eOn[i]) {
      scos[j] = 0;
      continue;
    }
    const int ag = eAge[i];
    int env;
    if (ag < 250) env = (ag * 4096) / 250;
    else {
      const int u = 4096 - (((ag - 250) * 4096) / (eLife[i] - 250));
      env = (u * u) >> 12;
    }
    const int amp = (eAmp[i] * env) >> 12;
    const int wp = fx[i] < -819 ? 0 : ((fx[i] + 819) * 3413) >> 12;
    const int lu = (((TLU[te] * amp) >> 12) * wp) >> 12;
    lr += (lu * TCR[te]) >> 8;
    lg += (lu * TCG[te]) >> 8;
    lb += (lu * TCB[te]) >> 8;
    scx[j] = (fx[i] * bx[0] + fy[i] * by[0] + fz[i] * bz[0]) >> 12;
    scy[j] = (fx[i] * bx[1] + fy[i] * by[1] + fz[i] * bz[1]) >> 12;
    scz[j] = (fx[i] * bx[2] + fy[i] * by[2] + fz[i] * bz[2]) >> 12;
    scos[j] = 200 + ((amp * 200) >> 12);
    sR[j] = 255;
    sG[j] = 150 + ((amp * 90) >> 12) > 250 ? 250 : 150 + ((amp * 90) >> 12);
    sB[j] = 60 + ((amp * 110) >> 12) > 220 ? 220 : 60 + ((amp * 110) >> 12);
    const int wv = scz[j] < -819 ? 0 : ((scz[j] + 819) * 3413) >> 12;
    Vl += (((TLU[te] * amp) >> 12) * wv) >> 12;
  }
  for (int j = 0; j < NSP; j++) sinv[j] = scos[j] > 0 ? 16777216 / scos[j] : 0;
  Lr = lr > 32767 ? 32767 : lr;
  Lg = lg > 32767 ? 32767 : lg;
  Lb = lb > 32767 ? 32767 : lb;

  // the airglow's patches round the limb, drifting on their own clocks: 0.45 to 1
  {
    const int p0 = ph(t, KAG[0]) + ag0[0];
    const int p1 = ag0[1] - ph(t, KAG[1]);
    const int p2 = ph(t, KAG[2]) + ag0[2];
    for (int i = 0; i < 256; i++) {
      const int az = i * 1024;
      const int w = sinA(az * 2 + p0) + ((sinA(az * 3 + p1) * 3) >> 2) + (sinA(az * 5 + p2) >> 1);
      PAT[i] = (int16_t)(166 + ((w * 40) >> 14));
    }
  }
  // the aurora. The field is a dipole tilted 14 degrees off the spin axis and turning with the planet
  {
    const int pha = ((mlon - rot) & 32767) << 3;
    const int cph = c12(pha);
    const int sph = s12(pha);
    for (int i = 0; i < 3; i++) {
      const int qd = (cph * E1[i] + sph * E2[i]) >> 12;
      mp[i] = (CB * AX[i] + SB * qd) >> 12;
      m1[i] = (CB * qd - SB * AX[i]) >> 12;
      m2[i] = (cph * E2[i] - sph * E1[i]) >> 12;
    }
    sub -= (sub * ms + 4999) / 5000;
    if (sub < 0) sub = 0;
    bool onset = false;
    nextSub -= ms;
    if (nextSub <= 0) {
      onset = true;
      nextSub = 30000 + (int)(rnd() % 45000u);
    }
    if (subDly > 0) {
      subDly -= ms;
      if (subDly <= 0) onset = true;
    }
    if (onset) {
      sub += 3000 + (int)(rnd() & 2047u);
      if (sub > 6144) sub = 6144;
    }
    const int ex = sub > 4096 ? 4096 : sub;
    const int thg = 16020 + ((ex * 5825) >> 12);
    acg = c12(thg);
    acr = c12(thg - 3641);
    isn = 16777216 / s12(thg);
    gk = 262144 / (70 + ((ex * 50) >> 12));
    rk = 1638;
    aG = 1229 + ((heat * 819) >> 12) + ((sub * 3) >> 2);
    aR = (aG * 1434) >> 12;
    const int p3 = ph(t, KC3) + c30;
    const int p5 = c50 - ph(t, KC5);
    cs3 = c12(p3);
    sn3 = s12(p3);
    cs5 = c12(p5);
    sn5 = s12(p5);
    // the moon's footprint, where its field line comes down
    const int mh[3] = {-bx[0], -bx[1], -bx[2]};
    const int mc = (mh[0] * mp[0] + mh[1] * mp[1] + mh[2] * mp[2]) >> 12;
    const int qv[3] = {mh[0] - ((mc * mp[0]) >> 12), mh[1] - ((mc * mp[1]) >> 12), mh[2] - ((mc * mp[2]) >> 12)};
    const int ql = isqrt(qv[0] * qv[0] + qv[1] * qv[1] + qv[2] * qv[2]);
    int qh[3];
    for (int i = 0; i < 3; i++) qh[i] = ql < 64 ? m1[i] : (qv[i] * 4096) / ql;
    const int sir = isqrt((16777216 / r) * 4096);
    int sf = (ql * sir) >> 12;
    if (sf > 4096) sf = 4096;
    const int cf = isqrt(16777216 - sf * sf);
    for (int i = 0; i < 3; i++) {
      fN[i] = (cf * mp[i] + sf * qh[i]) >> 12;
      fS[i] = (sf * qh[i] - cf * mp[i]) >> 12;
    }
    fA = 2048 + (heat >> 1) + (sub >> 2);
  }
  // the gas ring, a circle of the orbit's size in its plane, 0.06 of that thick
  {
    const int a = o[6];
    const int Nx = (U[1] * V[2] - U[2] * V[1]) >> 12;
    const int Ny = (U[2] * V[0] - U[0] * V[2]) >> 12;
    const int Nz = (U[0] * V[1] - U[1] * V[0]) >> 12;
    const int aNz = Nz < 0 ? -Nz : Nz;
    iNz = 16777216 / Nz;
    gU0 = U[0];
    gU1 = U[1];
    gV2 = V[2];
    ga2 = (a * a) >> 12;
    giha = 16777216 / (2 * a);
    gia = 16777216 / a;
    gcot = (V[2] * V[2]) / ((Nz * Nz) >> 12);
    const int sig = (a * 246) >> 12;
    gisig = 262144 / sig;
    gcut = ((2 * a) >> 6) * ((sig * 4 * 3) >> 6);
    gAmp = (((3300 * 1024) / aNz) * 8192) / a;
    for (int x = 0; x < W; x++) {
      NXG[x] = Nx * GXT[x];
      UXG[x] = U[0] * GXT[x];
      VXG[x] = V[0] * GXT[x];
    }
    gNy = Ny;
    gUy = U[1];
    gVy = V[1];
    const int ext = (a * isqrt(U[1] * U[1] + V[1] * V[1])) >> 12;
    const int pad = sig * 6;
    ringY0 = (CY - (((ext + pad) * RQ) >> 12)) >> 4;
    ringY1 = ((CY + (((ext + pad) * RQ) >> 12)) >> 4) + 1;
  }
  // the moon on the panel, with a touch of perspective
  const int pz = 4096 + ((mz * 205) >> 12);
  mpx = CX + ((((mx * RQ) >> 12) * pz) >> 12);
  mpy = CY - ((((my * RQ) >> 12) * pz) >> 12);
  mq = (((RM * RQ) >> 12) * pz) >> 12;
  invq = 268435456 / mq;
  haloS = Vl * 3;
  hR = TCR[ti];
  hG = TCG[ti];
  hB = TCB[ti];
}

// the aurora's oval where the cosine from the field's pole is c, on the point n: green in the high 16 bits and red in
// the low, each out of 256 before slant; the rays run round the oval as the third and fifth harmonics of its longitude
static int auroraAt(int c, int nx, int ny, int nz) {
  const int ac = c < 0 ? -c : c;
  int dg = ac - acg;
  dg = dg < 0 ? -dg : dg;
  int dr = ac - acr;
  dr = dr < 0 ? -dr : dr;
  const int ig = (dg * gk) >> 12;
  const int ir = (dr * rk) >> 12;
  if (ig > 255 && ir > 255) return 0;
  int a = (nx * m1[0] + ny * m1[1] + nz * m1[2]) >> 12;
  int b = (nx * m2[0] + ny * m2[1] + nz * m2[2]) >> 12;
  a = (a * isn) >> 12;
  b = (b * isn) >> 12;
  a = a > 6144 ? 6144 : a < -6144 ? -6144 : a;
  b = b > 6144 ? 6144 : b < -6144 ? -6144 : b;
  const int re2 = (a * a - b * b) >> 12;
  const int im2 = (2 * a * b) >> 12;
  const int re3 = (re2 * a - im2 * b) >> 12;
  const int im3 = (re2 * b + im2 * a) >> 12;
  const int re5 = (re3 * re2 - im3 * im2) >> 12;
  const int im5 = (re3 * im2 + im3 * re2) >> 12;
  int c3 = (im3 * cs3 + re3 * sn3) >> 12;
  int c5 = (im5 * cs5 + re5 * sn5) >> 12;
  c3 = c3 > 4096 ? 4096 : c3 < -4096 ? -4096 : c3;
  c5 = c5 > 4096 ? 4096 : c5 < -4096 ? -4096 : c5;
  const int cur = 4096 + ((c3 * 1843 + c5 * 1229) >> 12);
  const int g = ig > 255 ? 0 : (((GAU[ig] * aG) >> 12) * cur) >> 12;
  const int rr = ir > 255 ? 0 : (((GAU[ir] * aR) >> 12) * (4096 + (cur >> 1))) >> 13;
  return ((g > 4095 ? 4095 : g) << 16) | (rr > 4095 ? 4095 : rr);
}

// the gas ring's glow on column x of a row, out of 256 and more, as if the globe were not there
static int ringAt(int x, int rowN, int rowU, int rowV) {
  const int z0 = ((-((NXG[x] + rowN) >> 12)) * iNz) >> 12;
  const int cu = (UXG[x] + rowU) >> 12;
  if (cu > 16384 || cu < -16384) return 0;
  const int cv = (VXG[x] + rowV + gV2 * z0) >> 12;
  if (cv > 16384 || cv < -16384) return 0;
  const int dq = ((cu * cu + cv * cv) >> 12) - ga2;
  if (dq >= gcut || dq <= -gcut) return 0;
  const int d = (dq * giha) >> 12;
  const int u = (cv * gia) >> 12;
  const int w = 4096 + ((((u * u) >> 12) * gcot) >> 12);
  int wi = w >> 7;
  wi = wi > 256 ? 256 : wi;
  const int ad = d < 0 ? -d : d;
  const int idx = (((ad * gisig) >> 12) * WI[wi]) >> 12;
  if (idx > 255) return 0;
  // where round the ring: its clouds turning with the planet, and brighter beside the moon
  const int ua = (cu * gia) >> 12;
  const int au = ua < 0 ? -ua : ua;
  const int av = u < 0 ? -u : u;
  int an = RANG[(au > 8191 ? 63 : au >> 7) * 64 + (av > 8191 ? 63 : av >> 7)];
  if (ua < 0) an = 128 - an;
  if (u < 0) an = 256 - an;
  const int v = (((((GAU[idx] * WI[wi]) >> 12) * gAmp) >> 12) * RAT[an & 255]) >> 12;
  return v > 32767 ? 32767 : v;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const bool behind = mz < 0;
  const int hr = (Lr * 255) >> 8;
  const int hg = (Lg * 228) >> 8;
  const int hb = (Lb * 205) >> 8;
  const int gx0 = (mpx - 160) >> 4;
  const int gx1 = (mpx + 160) >> 4;
  const int gy0 = (mpy - 160) >> 4;
  const int gy1 = (mpy + 160) >> 4;
  const int mp0 = mp[0];
  const int mp1 = mp[1];
  const int mp2 = mp[2];
  const bool showN = fN[2] > -400;
  const bool showS = fS[2] > -400;
  const int ry0 = ringY0 < 0 ? 0 : ringY0;
  const int ry1 = ringY1 > H - 1 ? H - 1 : ringY1;
  // the ring is soft, so every other row and column is enough: the even rows here, the odd ones take the mean of
  // the two beside them as they are drawn, and the odd columns the mean of theirs
  if (ry0 <= ry1) {
    const int g1 = (ry1 + 1) >> 1 > (H >> 1) - 1 ? (H >> 1) - 1 : (ry1 + 1) >> 1;
    for (int gi = ry0 >> 1; gi <= g1; gi++) {
      const int gyy = GYT[gi * 2];
      const int rowN = gNy * gyy;
      const int rowU = gUy * gyy;
      const int rowV = gVy * gyy;
      int16_t* o = RG + gi * W;
      for (int x = 0; x < W; x += 2) o[x] = (int16_t)ringAt(x, rowN, rowU, rowV);
      o[W - 1] = (int16_t)ringAt(W - 1, rowN, rowU, rowV);
      for (int x = 1; x < W - 1; x += 2) o[x] = (int16_t)((o[x - 1] + o[x + 1]) >> 1);
    }
  }
  for (int y = 0; y < H; y++) {
    const int sx0 = SX0[y];
    const int sx1 = SX1[y];
    const bool inG = y >= gy0 && y <= gy1;
    int xa = sx1 >= sx0 ? sx0 : W;
    int xb = sx1 >= sx0 ? sx1 : -1;
    if (inG) {
      if (gx0 < xa) xa = gx0 < 0 ? 0 : gx0;
      if (gx1 > xb) xb = gx1 > W - 1 ? W - 1 : gx1;
    }
    const bool inR = y >= ry0 && y <= ry1;
    if (inR) {
      xa = 0;
      xb = W - 1;
    }
    const int rowN = gNy * GYT[y];
    // the ring's rows in the grid: the row itself, or the two beside it
    const int16_t* ra = RG + (y >> 1) * W;
    const int16_t* rb = (y & 1) && y < H - 1 ? ra + W : ra;
    for (int x = xa; x <= xb; x++) {
      if ((x < sx0 || x > sx1) && !(inG && x >= gx0 && x <= gx1)) {
        // off the globe and its haze and away from the moon: only the ring
        const int gr = (ra[x] + rb[x]) >> 1;
        if (gr > 0) {
          const int gg = (gr * 40) >> 8;
          const int gb = (gr * 56) >> 8;
          PFCanvas::setPixel(x, y, (uint8_t)(gr > 255 ? 255 : gr), (uint8_t)(gg > 255 ? 255 : gg), (uint8_t)(gb > 255 ? 255 : gb));
        }
        continue;
      }
      int vr = 0;
      int vg = 0;
      int vb = 0;
      bool disc = false;
      int agl = 0;
      int zs = -99999;
      int ag = 0;
      int ar = 0;
      int af = 0;
      if (x >= sx0 && x <= sx1) {
        const int k = BASE[y] + x - sx0;
        if (LAG[k] > 0) agl = (LAG[k] * PAT[LAZ[k]]) >> 8;
        if (LKIND[k] == 1) {
          disc = true;
          const int nx = LNX[k];
          const int ny = LNY[k];
          const int nz = LNZ[k];
          zs = nz;
          const int ad = (nx * mx + ny * my + nz * mz) >> 12;
          const int ndl = ad - 4096;
          const int l2 = mm - 2 * ad + 4096;
          int li = l2 >> 5;
          li = li < 0 ? 0 : li > 2047 ? 2047 : li;
          if (ndl > -RM) {
            const int qi = (ndl + RM) >> 2;
            const int q = qi >= NQS ? ndl : QS[qi];
            const int vis = qi >= NQS ? 256 : VS[qi];
            const int u = (LU0[k] + rot) & 32767;
            const int iu = u >> 8;
            const int f = u & 255;
            const int row = LVV[k] * TW_;
            const int t0 = row + iu;
            const int t1 = row + ((iu + 1) & 127);
            const int ter = (TT[t0] * (256 - f) + TT[t1] * f) >> 8;
            const int ge = (GE[t0] * (256 - f) + GE[t1] * f) >> 8;
            const int gn = (GN[t0] * (256 - f) + GN[t1] * f) >> 8;
            const int edl = (LEX[k] * mx + LEY[k] * my + LEZ[k] * mz) >> 12;
            const int tdl = (LTX[k] * mx + LTY[k] * my + LTZ[k] * mz) >> 12;
            const int bump = (((ge * edl + gn * tdl) >> 6) * bumpK) >> 8;
            int sh = q - ((bump * vis) >> 8);
            if (sh < 0) sh = 0;
            int eg = (sh * TI3[li]) >> 12;
            eg = (eg * TRN[LSL[k]]) >> 8;
            vr = (((eg * Lr) >> 12) * ALR[ter]) >> 8;
            vg = (((eg * Lg) >> 12) * ALG[ter]) >> 8;
            vb = (((eg * Lb) >> 12) * ALB[ter]) >> 8;
          }
          if (hzAmt > 0) {
            const int il = TI1[li];
            const int se = ((ndl - hzH) * il) >> 12;
            const int xx = se + hzDip;
            if (xx > 0) {
              const int tw = xx >= 512 ? 256 : SMOOTH[xx >> 1];
              int ci = (((nz - mz) * il) >> 17) + 128;
              ci = ci < 0 ? 0 : ci > 256 ? 256 : ci;
              const int il2 = (il * il) >> 12;
              int gl = (((((tw * HGT[ci]) >> 8) * HZV[LSL[k]]) >> 8) * ((il2 * hzAmt) >> 12)) >> 12;
              gl = gl > 65535 ? 65535 : gl;
              vr += (gl * (hr >> 4)) >> 4;
              vg += (gl * (hg >> 4)) >> 4;
              vb += (gl * (hb >> 4)) >> 4;
            }
          }
          // the aurora on the disc, brighter toward the limb where you look along its curtains
          const int c = (nx * mp0 + ny * mp1 + nz * mp2) >> 12;
          const int w = auroraAt(c, nx, ny, nz);
          if (w > 0) {
            int sl = LSL[k];
            sl = sl > 32 ? 32 : sl;
            ag = ((w >> 16) * sl) >> 3;
            ar = ((w & 65535) * sl) >> 3;
          }
          if (showN) {
            const int dx = nx - fN[0];
            const int dy = ny - fN[1];
            const int dz = nz - fN[2];
            const int e2 = (dx * dx + dy * dy + dz * dz) >> 10;
            if (e2 < 512) af += SPT[e2];
          }
          if (showS) {
            const int dx = nx - fS[0];
            const int dy = ny - fS[1];
            const int dz = nz - fS[2];
            const int e2 = (dx * dx + dy * dy + dz * dz) >> 10;
            if (e2 < 512) af += SPT[e2];
          }
          if (af > 0) af = (af * fA) >> 12;
        } else {
          // the aurora standing above the limb
          const int ux = LNX[k];
          const int uy = LNY[k];
          const int hi = LSL[k];
          if (AUR[hi] > 0) {
            const int c = (ux * mp0 + uy * mp1) >> 12;
            const int w = auroraAt(c, ux, uy, 0);
            if (w > 0) {
              ag = ((w >> 16) * AUG[hi]) >> 6;
              ar = ((w & 65535) * AUR[hi]) >> 6;
            }
          }
        }
        if (LKIND[k] == 2 && hzAmt > 0) {
          // the haze ring past the limb
          const int ux = LNX[k];
          const int uy = LNY[k];
          const int h = LNZ[k];
          const int um = (ux * mx + uy * my) >> 12;
          const int hp = 4096 + h;
          const int l2 = mm - 2 * ((um * hp) >> 12) + ((hp * hp) >> 12);
          int li = l2 >> 5;
          li = li < 0 ? 0 : li > 2047 ? 2047 : li;
          const int il = TI1[li];
          const int se = ((um - hp) * il) >> 12;
          const int xx = se + LEX[k];
          const int dens = HZR[LSL[k]];
          if (xx > 0 && dens > 0) {
            const int tw = xx >= 512 ? 256 : SMOOTH[xx >> 1];
            int ci = ((-mz * il) >> 17) + 128;
            ci = ci < 0 ? 0 : ci > 256 ? 256 : ci;
            const int il2 = (il * il) >> 12;
            int gl = (((((tw * HGT[ci]) >> 8) * dens) >> 8) * ((il2 * hzAmt) >> 12)) >> 12;
            gl = gl > 65535 ? 65535 : gl;
            vr = (gl * (hr >> 4)) >> 4;
            vg = (gl * (hg >> 4)) >> 4;
            vb = (gl * (hb >> 4)) >> 4;
          }
        }
      }
      int r = 0;
      int g = 0;
      int b = 0;
      if (vr > 0 || vg > 0 || vb > 0) {
        r = TM[(vr >> 4) > 1023 ? 1023 : vr >> 4];
        g = TM[(vg >> 4) > 1023 ? 1023 : vg >> 4];
        b = TM[(vb >> 4) > 1023 ? 1023 : vb >> 4];
      }
      if (agl > 0) {
        // the airglow, green from oxygen knocked off the ice
        r += (agl * 22) >> 8;
        g += (agl * 92) >> 8;
        b += (agl * 52) >> 8;
      }
      if (ag > 0 || ar > 0 || af > 0) {
        r += ((ag * 50) >> 8) + ar + ((af * 190) >> 8);
        g += ag + ((ar * 40) >> 8) + af;
        b += ((ag * 110) >> 8) + ((ar * 60) >> 8) + ((af * 220) >> 8);
      }
      if (inR) {
        int gr = (ra[x] + rb[x]) >> 1;
        if (gr > 0 && disc) {
          // hidden where the globe stands in front of it
          const int z0 = ((-((NXG[x] + rowN) >> 12)) * iNz) >> 12;
          if (z0 < zs) gr = 0;
        }
        if (gr > 0) {
          // oxygen's red line, from the gas the moon has lost
          r += gr;
          g += (gr * 40) >> 8;
          b += (gr * 56) >> 8;
        }
      }
      if (inG && x >= gx0 && x <= gx1 && !(behind && disc)) {
        const int dx = x * 16 + 8 - mpx;
        const int dy = y * 16 + 8 - mpy;
        const int d2 = (dx * dx + dy * dy) >> 6;
        if (d2 < 512) {
          const int gw = (GLW[d2] * haloS) >> 12;
          r += (gw * hR) >> 8;
          g += (gw * hG) >> 8;
          b += (gw * hB) >> 8;
          // the moon itself
          const int ox = (dx * invq) >> 16;
          const int oy = (-dy * invq) >> 16;
          const int e2 = ox * ox + oy * oy;
          if (e2 < 16777216) {
            const int oz = ZT[e2 >> 13];
            const int lf = 1600 + ((oz * 2496) >> 12);
            int kr = (cR * lf) >> 12;
            int kg = (cG * lf) >> 12;
            int kb = (cB * lf) >> 12;
            for (int j = 0; j < NSP; j++) {
              const int sc = scos[j];
              if (sc == 0) continue;
              const int dd = 4096 - ((ox * scx[j] + oy * scy[j] + oz * scz[j]) >> 12);
              if (dd >= sc) continue;
              const int ww = 256 - ((dd * sinv[j]) >> 16);
              const int w2 = (ww * ww) >> 8;
              kr += (sR[j] * w2) >> 8;
              kg += (sG[j] * w2) >> 8;
              kb += (sB[j] * w2) >> 8;
            }
            r = kr;
            g = kg;
            b = kb;
          }
        }
      }
      if (r > 0 || g > 0 || b > 0)
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace Sunless
