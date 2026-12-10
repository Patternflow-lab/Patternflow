// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: First Wall
// Author:  patternflow-lab
// Lineage: original, pattern round 392; a tokamak's vacuum vessel seen up its bore from a port, field lines as strands, edge bursts as filaments that strike the wall
// Twin:    incoming/pattern-study/patterns/first-wall.js (the JavaScript is the source of truth)
//
// The device's copy of First Wall, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, and
// for each of the 8192 LEDs the place its ray meets the vessel (found by
// halving a depth interval, ten times), where round the vessel that is, how
// deep, which tile and how bright the tile is. It also builds the sample
// depths a strand is walked along, the colour ramps and the cooling curve of
// a hot tile. A frame walks 36 strands of 72 points, projects each point with
// one 64 bit product and splats the segments between them half an LED apart
// into one map, throws the five filaments of each recent burst into another,
// blurs a 16 by 32 glow once, and then one pass over the panel reads the
// map, the glow, the lit wall and the heat the strikes left in a 64 by 256
// grid of depth against angle. The heat is stamped from the bursts' own
// clocks, so it keeps no state. No libm call runs after setup() and nothing
// is allocated. PFMem gives the 8192 LEDs' tables (16, 16, 8 and 8 KB), the
// two 32 KB maps, the 16 KB heat grid and the 8 KB the glow is read across.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace FirstWall {
const char* NAME = "First Wall";
const char* const KNOB_LABELS[4] = {"Twist", "Squeeze", "Edge", "Spectrum"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPX = W * H;
constexpr int F = 52;
constexpr int F16 = F * 16;
constexpr int PXA16 = 24 * 16;
constexpr int PYA16 = 58 * 16;
constexpr int ROLLI = 412;
constexpr int CXQ = 410;
constexpr int CYQ = 0;
constexpr int KBQ = 36;
constexpr int IB = 602;
constexpr int BB = 1741;
constexpr int NZR = 64;
constexpr int NSM = 56;
constexpr int NST = 36;
constexpr int NEV = 8;
constexpr int NFL = 5;
constexpr int NFS = 10;
constexpr int GW = 16;
constexpr int GH = 32;
constexpr uint32_t CYCLE = 140000u;
constexpr int DLEN = 16000;

// knobs, opening where the Lab opens them
float twistK = 0.0f;
float squeezeK = 2.0f;
float edgeK = 0.0f;
float specK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int RC = 0, RS = 0;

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

static inline int phase(uint32_t t, uint32_t m) {
  return (int)(((t * m) >> 16) & 1023u);
}

static int isqrt(int n) {
  int x = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= x + b) {
      n -= x + b;
      x = (x >> 1) + b;
    } else {
      x >>= 1;
    }
    b >>= 2;
  }
  return x;
}

// the pseudo-angle of a point on the vessel's ellipse, 4096 to a turn
static int psiOf(int xr, int yb) {
  const int a = xr < 0 ? -xr : xr;
  const int b = yb < 0 ? -yb : yb;
  const int r = (b * 1024) / (a + b + 1);
  int psi;
  if (xr >= 0) psi = yb >= 0 ? r : 4096 - r;
  else psi = yb >= 0 ? 2048 - r : 2048 + r;
  return psi & 4095;
}

// brightness of a strand by depth, Q8 of one
static int fzAt(int zq) {
  return 1720320000 / ((zq + 400) * (4096 + ((zq * zq) >> 14)));
}

static int ZS[NSM], RZ[NSM], KZ[NSM], FZ[NSM], GJ[NSM];
static int INV[256];  // 65536 over the number of splats a segment takes
static uint8_t TM[1024];  // the plasma's light rolled off above 160
static int ZG[NZR + 1];

static int zrow(int z) {
  int lo = 0;
  int hi = NZR - 1;
  while (lo < hi) {
    const int m = (lo + hi + 1) >> 1;
    if (ZG[m] <= z) lo = m;
    else hi = m - 1;
  }
  return lo;
}

// what each LED sees of the wall: where round the vessel, how deep, how bright its tile
static uint16_t* PSI = nullptr;
static uint16_t* ZQ = nullptr;
static uint8_t* ALB = nullptr;
static uint8_t* ZRW = nullptr;
static int32_t* E1 = nullptr;
static int32_t* E2 = nullptr;
static uint8_t* HM = nullptr;  // 64 depth rows by 256 steps round

static int WXI[256], WYI[256];
static int HT[64];
static int FOG[NZR], ZPH[NZR], FGM[NZR];
static uint8_t GAS[4][3][256];
static uint8_t SRR[256], SRG[256], SRB[256];
static uint8_t HRR[256], HRG[256], HRB[256];
static uint8_t FRR[256], FRG[256], FRB[256];
static int PR[256], PG[256], PB[256];
static int WR[256], WG[256], WB[256];
static int LPS[256];
static int GB[GW * GH], GT[GW * GH];
static int32_t* GRW = nullptr;  // the glow across, 32 rows of 64, from PFMem
static int HX0[W], HX1[W], HXF[W];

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

// the ray of one LED meets the vessel where this is a million (1024 squared)
static inline int gAt(int dx, int dy, int z) {
  const int xr = ((dx * z) >> 12) + CXQ + ((((z * z) >> 10) * KBQ) >> 10);
  const int yr = ((dy * z) >> 12) + CYQ;
  const int yb = (yr * IB) >> 10;
  return xr * xr + yb * yb;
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
  for (int n = 1; n < 256; n++) INV[n] = 65536 / n;
  for (int i = 0; i < 1024; i++) TM[i] = (uint8_t)(i <= 160 ? i : 160 + (((i - 160) * 95) / (i - 160 + 95)));
  RC = SIN[(ROLLI + 256) & 1023];
  RS = SIN[ROLLI & 1023];
  {
    int z = 307 * 64;
    for (int j = 0; j < NSM; j++) {
      const int zq = z >> 6;
      ZS[j] = zq;
      RZ[j] = 16777216 / zq;
      KZ[j] = (((zq * zq) >> 10) * KBQ) >> 10;
      FZ[j] = fzAt(zq);
      GJ[j] = (F16 * RZ[j]) >> 8;
      z = (z * 1104) >> 10;
    }
  }
  {
    int z = 307;
    for (int i = 0; i <= NZR; i++) {
      ZG[i] = z;
      z = (z * 1096) >> 10;
    }
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int ax4 = x * 16 + 8 - PXA16;
      const int ay4 = -(y * 16 + 8 - PYA16);
      const int sx4 = (ax4 * RC - ay4 * RS) >> 14;
      const int sy4 = (ax4 * RS + ay4 * RC) >> 14;
      const int dx = (sx4 * 256) / F;
      const int dy = (sy4 * 256) / F;
      int z = 100;
      int zn = z;
      while (zn < 16000) {
        const int stp = (z >> 4) > 12 ? (z >> 4) : 12;
        zn = z + stp;
        if (gAt(dx, dy, zn) >= 1048576) break;
        z = zn;
      }
      int lo = z;
      int hi = zn;
      for (int k = 0; k < 10; k++) {
        const int m = (lo + hi) >> 1;
        if (gAt(dx, dy, m) >= 1048576) hi = m;
        else lo = m;
      }
      const int zh = hi;
      const int xr = ((dx * zh) >> 12) + CXQ + ((((zh * zh) >> 10) * KBQ) >> 10);
      const int yr = ((dy * zh) >> 12) + CYQ;
      const int yb = (yr * IB) >> 10;
      const int psi = psiOf(xr, yb);
      const int i = y * W + x;
      PSI[i] = (uint16_t)psi;
      ZQ[i] = (uint16_t)zh;
      ZRW[i] = (uint8_t)zrow(zh);
      // the tile: 32 round the vessel, 0.4 of a unit long, every other row half a tile along
      const int zt = (zh * 5) >> 1;
      const int row = zt >> 10;
      const int fv = zt & 1023;
      const int u = (psi + (row & 1) * 64) & 4095;
      const int col = u >> 7;
      const int fu = u & 127;
      const int du = fu < 64 ? fu : 128 - fu;
      const int dv = fv < 512 ? fv : 1024 - fv;
      const int gu = du < 8 ? ((8 - du) * 255) >> 3 : 0;
      const int gv = dv < 60 ? ((60 - dv) * 255) / 60 : 0;
      int gr = gu > gv ? gu : gv;
      const int cz = 256 - (zh >> 5);
      gr = (gr * (cz < 0 ? 0 : cz)) >> 8;
      const int base = 150 + (int)(hashv(col, row, 17) & 63u) - 32;
      // each tile catches a little more light along its far lip
      const int bev = ((fv * 44) >> 10) - 22;
      int al = ((base + bev) * (255 - ((gr * 217) >> 8))) >> 8;
      al = al < 0 ? 0 : al > 255 ? 255 : al;
      ALB[i] = (uint8_t)al;
    }
  }
  // the wall's point on the ellipse for each of 256 steps of the pseudo-angle, Q10 of the half widths
  for (int i = 0; i < 256; i++) {
    const int p = i * 16 + 8;
    const int q = p >> 10;
    const int rr = p & 1023;
    const int r = q == 0 ? rr : q == 1 ? 1024 - rr : q == 2 ? rr : 1024 - rr;
    const int den = (1024 - r) * (1024 - r) + r * r;
    const int s = isqrt(den);
    int xi = ((1024 - r) * 1024) / s;
    int yi = (r * 1024) / s;
    if (q == 1 || q == 2) xi = -xi;
    if (q >= 2) yi = -yi;
    WXI[i] = xi;
    WYI[i] = (yi * BB) >> 10;
  }
  // how a tile heated by a strike cools, by 128 ms steps
  for (int x = 0; x < W; x++) {
    const int ux = x * 16 - 24;
    const int gx = ux >> 6;
    HX0[x] = gx < 0 ? 0 : gx;
    HX1[x] = gx + 1 > GW - 1 ? GW - 1 : gx + 1;
    HXF[x] = (ux & 63) >> 2;
  }
  HT[0] = 255;
  for (int i = 1; i < 64; i++) HT[i] = (HT[i - 1] * 61) >> 6;
  // the fog down the bore, by depth row
  for (int i = 0; i < NZR; i++) {
    FOG[i] = 65536 / (256 + ((ZG[i] * ZG[i]) >> 17));
    ZPH[i] = (ZG[i] * 109) >> 10;
  }
  {
    static const int GS[6] = {0, 40, 100, 170, 220, 255};
    static const int A0[6] = {0, 70, 200, 255, 255, 255}, B0[6] = {0, 0, 20, 90, 190, 255}, C0[6] = {0, 60, 110, 170, 230, 255};
    static const int A1[6] = {0, 70, 230, 255, 255, 255}, B1[6] = {0, 40, 130, 210, 240, 255}, C1[6] = {0, 10, 60, 140, 200, 255};
    static const int A2[6] = {0, 80, 230, 255, 255, 255}, B2[6] = {0, 0, 40, 110, 190, 240}, C2[6] = {0, 0, 0, 20, 100, 200};
    static const int A3[6] = {0, 30, 90, 150, 210, 255}, B3[6] = {0, 0, 40, 120, 200, 255}, C3[6] = {0, 90, 255, 255, 255, 255};
    ramp(GAS[0][0], GAS[0][1], GAS[0][2], GS, A0, B0, C0, 6);
    ramp(GAS[1][0], GAS[1][1], GAS[1][2], GS, A1, B1, C1, 6);
    ramp(GAS[2][0], GAS[2][1], GAS[2][2], GS, A2, B2, C2, 6);
    ramp(GAS[3][0], GAS[3][1], GAS[3][2], GS, A3, B3, C3, 6);
    static const int SS[5] = {0, 60, 140, 220, 255};
    static const int SA[5] = {0, 10, 60, 150, 220}, SB[5] = {0, 12, 70, 150, 210}, SC[5] = {0, 22, 100, 190, 230};
    ramp(SRR, SRG, SRB, SS, SA, SB, SC, 5);
    static const int HS[6] = {0, 30, 80, 140, 200, 255};
    static const int HA[6] = {0, 40, 150, 255, 255, 255}, HB[6] = {0, 0, 20, 80, 170, 235}, HC[6] = {0, 0, 0, 0, 40, 160};
    ramp(HRR, HRG, HRB, HS, HA, HB, HC, 6);
    static const int FS[5] = {0, 40, 100, 170, 255};
    static const int FA[5] = {0, 0, 20, 120, 240}, FB[5] = {0, 10, 90, 200, 250}, FC[5] = {0, 60, 255, 255, 255};
    ramp(FRR, FRG, FRB, FS, FA, FB, FC, 5);
  }
  tabled = true;
}

static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int twS = 0, sqS = 2048, edS = 0, gsS = 61;
static uint32_t nextEv = 0u;
static int ei = 0, evK = 0;
static int32_t evT[NEV];
static int evTh[NEV], evZ[NEV];
static int stPf = 256, stRps = 1024, stKink = 0, stFlash = 0, stAge = -1, stDk = 0, stEp = 0;

void setup() {
  if (!PSI) PSI = (uint16_t*)PFMem::alloc((size_t)NPX * 2);
  if (!ZQ) ZQ = (uint16_t*)PFMem::alloc((size_t)NPX * 2);
  if (!ALB) ALB = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!ZRW) ZRW = (uint8_t*)PFMem::alloc((size_t)NPX);
  if (!E1) E1 = (int32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!E2) E2 = (int32_t*)PFMem::alloc((size_t)NPX * 4);
  if (!HM) HM = (uint8_t*)PFMem::alloc((size_t)NZR * 256);
  if (!GRW) GRW = (int32_t*)PFMem::alloc((size_t)GH * W * 4);
  if (!PSI || !ZQ || !ALB || !ZRW || !E1 || !E2 || !HM || !GRW) return;
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  for (int i = 0; i < NEV; i++) {
    evT[i] = (int32_t)(tms - 100000u);
    evTh[i] = 0;
    evZ[i] = 0;
  }
  first = true;
  tr = 0u;
  twS = 0;
  sqS = 2048;
  edS = 0;
  gsS = 61;
  nextEv = 0u;
  ei = 0;
  evK = 0;
  stPf = 256;
  stRps = 1024;
  stKink = 0;
  stFlash = 0;
  stAge = -1;
  stDk = 0;
  stEp = 0;
  built = true;
}

static void fire(uint32_t t) {
  const int e = ei;
  ei = e + 1 == NEV ? 0 : e + 1;
  const uint32_t h = hashv(evK, 77, seedv);
  evT[e] = (int32_t)t;
  evTh[e] = (int)(h & 1023u);
  evZ[e] = 900 + (int)((h >> 10) & 1023u) * 2;
  evK++;
}

static void splat(int x4, int y4, int a, int32_t* e) {
  const int ux = x4 - 8;
  const int uy = y4 - 8;
  const int ix = ux >> 4;
  const int iy = uy >> 4;
  const int fx = ux & 15;
  const int fy = uy & 15;
  const int w11 = fx * fy;
  const int w10 = fx * 16 - w11;
  const int w01 = fy * 16 - w11;
  const int w00 = 256 - fx * 16 - fy * 16 + w11;
  if (ix >= 0 && ix < W - 1 && iy >= 0 && iy < H - 1) {
    const int o = iy * W + ix;
    e[o] += (a * w00) >> 8;
    e[o + 1] += (a * w10) >> 8;
    e[o + W] += (a * w01) >> 8;
    e[o + W + 1] += (a * w11) >> 8;
    return;
  }
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  if (ix >= 0 && iy >= 0) e[iy * W + ix] += (a * w00) >> 8;
  if (ix + 1 < W && iy >= 0) e[iy * W + ix + 1] += (a * w10) >> 8;
  if (ix >= 0 && iy + 1 < H) e[(iy + 1) * W + ix] += (a * w01) >> 8;
  if (ix + 1 < W && iy + 1 < H) e[(iy + 1) * W + ix + 1] += (a * w11) >> 8;
}

static void glow(int x4, int y4, int a) {
  const int ux = x4 - 32;
  const int uy = y4 - 32;
  const int ix = ux >> 6;
  const int iy = uy >> 6;
  if (ix < -1 || ix >= GW || iy < -1 || iy >= GH) return;
  const int fx = (ux & 63) >> 2;
  const int fy = (uy & 63) >> 2;
  const int w00 = (16 - fx) * (16 - fy);
  const int w10 = fx * (16 - fy);
  const int w01 = (16 - fx) * fy;
  const int w11 = fx * fy;
  if (ix >= 0 && iy >= 0) GB[iy * GW + ix] += (a * w00) >> 8;
  if (ix + 1 < GW && iy >= 0) GB[iy * GW + ix + 1] += (a * w10) >> 8;
  if (ix >= 0 && iy + 1 < GH) GB[(iy + 1) * GW + ix] += (a * w01) >> 8;
  if (ix + 1 < GW && iy + 1 < GH) GB[(iy + 1) * GW + ix + 1] += (a * w11) >> 8;
}

// a stamp of heat on the wall, 3 rows deep by 5 round, age in ms since the strike
static void heat(int th, int zq, int age) {
  if (age < 0) return;
  const int ai = age >> 7;
  if (ai > 63) return;
  const int hv = HT[ai];
  const int xi = SIN[(th + 256) & 1023] >> 4;
  const int yi = SIN[th & 1023] >> 4;
  const int pi = psiOf(xi, yi) >> 4;
  const int zi = zrow(zq);
  for (int dz = -1; dz <= 1; dz++) {
    const int r = zi + dz;
    if (r < 0 || r >= NZR) continue;
    for (int dp = -2; dp <= 2; dp++) {
      const int w = dz == 0 ? (dp == 0 ? 256 : (dp == 1 || dp == -1) ? 200 : 110) : dp == 0 ? 160 : (dp == 1 || dp == -1) ? 100 : 40;
      const int c = r * 256 + ((pi + dp) & 255);
      const int v = (int)HM[c] + ((hv * w) >> 8);
      HM[c] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &squeezeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &edgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &specK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !PSI) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int ttw = PFMath::ifloor(twistK * 1024.0f);
  const int tsq = PFMath::ifloor(squeezeK * 1024.0f);
  const int ted = PFMath::ifloor(edgeK * 1024.0f);
  const int tgs = PFMath::ifloor(specK * 1024.0f);
  if (first) {
    first = false;
    twS = ttw;
    sqS = tsq;
    edS = ted;
    gsS = tgs;
    nextEv = t + 1500u;
    fire(t - 2200u);
    fire(t - 5200u);
  } else {
    const int a = ms > 256 ? 256 : ms;
    twS += ((ttw - twS) * a) >> 10;
    sqS += ((tsq - sqS) * a) >> 10;
    edS += ((ted - edS) * a) >> 10;
    gsS += ((tgs - gsS) * a) >> 10;
  }
  // edge bursts
  if ((int)(t - nextEv) >= 0) {
    fire(t);
    const int ed = edS;
    const int base = 1200 + (((1024 - ed) * (1024 - ed)) >> 8);
    const int jit = (int)(hashv(evK, 5, seedv) & 1023u);
    nextEv = t + (uint32_t)((base * (614 + (jit >> 1))) >> 10);
  }
  // the disruption: once every two or three minutes the plasma kinks, flashes and goes out, and comes back
  const uint32_t k = t / CYCLE;
  int ds = -1;
  int dk = 0;
  for (uint32_t q = (k > 0u ? k - 1u : 0u); q <= k; q++) {
    const uint32_t s0 = q * CYCLE + 60000u + (hashv((int)q, 41, seedv) % 60000u);
    const int a = (int)(t - s0);
    if (a >= 0 && a < DLEN) {
      ds = a;
      dk = (int)q;
    }
  }
  stAge = ds;
  stDk = dk;
  int pf = 256;
  int rps = 1024;
  int kink = 0;
  int flash = 0;
  if (ds >= 0) {
    if (ds < 3500) {
      kink = (ds * 120) / 3500;
      pf = 256 + ((ds * 90) / 3500);
    } else if (ds < 3800) {
      flash = 256;
      pf = 346 - (((ds - 3500) * 256) / 300);
      kink = 120;
      rps = 1024 - (((ds - 3500) * 560) / 300);
    } else if (ds < 5000) {
      flash = ds < 4200 ? 256 - (((ds - 3800) * 256) / 400) : 0;
      pf = 90;
      rps = 464;
      kink = 120 - (((ds - 3800) * 120) / 1200);
    } else {
      const int u = ((ds - 5000) * 256) / 11000;
      const int e = (u * (512 - u)) >> 8;
      pf = 90 + ((e * 166) >> 8);
      rps = 464 + ((e * 560) >> 8);
    }
  }
  stEp = ds >= 3650 ? dk + 1 : dk;
  stPf = pf;
  stRps = rps;
  stKink = kink;
  stFlash = flash;
}

// one segment of a strand or a filament, a splat to every LED along it; the wall hides it where its end is behind the wall
static void segment(int px4, int py4, int pa, int x4, int y4, int a, int z, int32_t* e) {
  const int ax = x4 - px4;
  const int ay = y4 - py4;
  const int d = (ax < 0 ? -ax : ax) + (ay < 0 ? -ay : ay);
  if (d >= 4000) return;
  const int cx = (x4 - 8) >> 4;
  const int cy = (y4 - 8) >> 4;
  const int ccx = cx < 0 ? 0 : cx > W - 1 ? W - 1 : cx;
  const int ccy = cy < 0 ? 0 : cy > H - 1 ? H - 1 : cy;
  if (z > (int)ZQ[ccy * W + ccx] + 150) return;
  const int n = (d >> 4) + 1;
  const int inv = INV[n];
  for (int q = 0; q < n; q++) {
    const int f = ((q * 2 + 1) * inv) >> 9;
    splat(px4 + ((ax * f) >> 8), py4 + ((ay * f) >> 8), pa + (((a - pa) * f) >> 8), e);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !PSI) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  for (int i = 0; i < NPX; i++) {
    E1[i] = 0;
    E2[i] = 0;
  }
  for (int i = 0; i < GW * GH; i++) GB[i] = 0;
  for (int i = 0; i < NZR * 256; i++) HM[i] = 0;
  {
    int p = gsS * 3 + ((SIN[phase(t, 157)] * 300) >> 14);
    if (p < 0) p = 0;
    if (p > 3071) p = 3071;
    int lo = p >> 10;
    if (lo > 2) lo = 2;
    const int fr = (p - (lo << 10)) >> 2;
    for (int i = 0; i < 256; i++) {
      const int r = (int)GAS[lo][0][i] + ((((int)GAS[lo + 1][0][i] - (int)GAS[lo][0][i]) * fr) >> 8);
      const int g = (int)GAS[lo][1][i] + ((((int)GAS[lo + 1][1][i] - (int)GAS[lo][1][i]) * fr) >> 8);
      const int b = (int)GAS[lo][2][i] + ((((int)GAS[lo + 1][2][i] - (int)GAS[lo][2][i]) * fr) >> 8);
      PR[i] = r;
      PG[i] = g;
      PB[i] = b;
      WR[i] = (r * 70 + (int)SRR[i] * 186) >> 8;
      WG[i] = (g * 70 + (int)SRG[i] * 186) >> 8;
      WB[i] = (b * 70 + (int)SRB[i] * 186) >> 8;
    }
  }
  const int pf = stPf;
  const int wob = (SIN[phase(t, 211)] >> 6) + (SIN[phase(t, 331)] >> 7);
  const int rp = ((((205 + ((sqS * 150) >> 10)) * stRps) >> 10) * (1024 + wob)) >> 10;
  const int twi = 142 + ((twS * 118) >> 10) + ((SIN[phase(t, 477)] * 50) >> 14) + ((SIN[phase(t, 191)] * 30) >> 14);
  const int pcx = ((SIN[phase(t, 1100)] * 200) >> 14) + ((SIN[phase(t, 733)] * 130) >> 14);
  const int pcy = ((SIN[phase(t, 1500)] * 260) >> 14) + ((SIN[phase(t, 619)] * 160) >> 14);
  const int rip = ((edS + 1024) * 60) >> 11;
  const int kink = stKink;
  // the strikes of the bursts, as heat on the wall
  for (int e = 0; e < NEV; e++) {
    const int age = (int)(t - (uint32_t)evT[e]);
    if (age >= 380) {
      for (int f = 0; f < NFL; f++) heat((evTh[e] + f * 23) & 1023, evZ[e] + (f - 2) * 90, age - 380 - f * 30);
    }
  }
  if (stAge >= 3500) {
    for (int q = 0; q < 28; q++) {
      const uint32_t h = hashv(q, stDk, 311);
      heat((int)(h & 1023u), 700 + (int)((h >> 10) % 4800u), stAge - 3500 - (int)((h >> 20) & 511u));
    }
  }
  // the strands
  const int ph900 = phase(t, 900);
  const int ph713 = SIN[phase(t, 713)] >> 8;
  for (int k = 0; k < NST; k++) {
    const uint32_t h = hashv(k, 3, seedv + stEp * 7919);
    const int th0 = ((int)(h & 1023u) + phase(t, 1700u + ((h >> 12) & 2047u)) + ph713) & 1023;
    const int fr = 230 + (int)((h >> 10) & 281u);
    const int rho = (rp * fr) >> 9;
    const int amp = ((70 + (int)((h >> 20) & 127u)) * (230 + (SIN[phase(t, 1100u + (uint32_t)k * 37u)] >> 10)) * pf) >> 16;
    if (amp <= 0) continue;
    const int tw = twi + (int)((h >> 5) & 31u) - 16;
    const int ph29 = phase(t, 1700u + (uint32_t)k * 29u);
    int px4 = 0, py4 = 0, pa = 0;
    for (int j = 0; j < NSM; j++) {
      const int z = ZS[j];
      const int th = (th0 + ((tw * z) >> 10) + (kink != 0 ? (kink * SIN[(z * 3 + k * 61 + ph900) & 1023]) >> 14 : 0) + ((rip * SIN[((z >> 1) + k * 97 + ph29) & 1023]) >> 14)) & 1023;
      const int ux = ((rho * SIN[(th + 256) & 1023]) >> 14) + pcx;
      const int uy = ((((rho * SIN[th]) >> 14) * BB) >> 10) + pcy + ((kink * 3) >> 1);
      const int xr = ux - CXQ - KZ[j];
      const int yr = uy - CYQ;
      const int sxo = (xr * GJ[j]) >> 16;
      const int syo = (yr * GJ[j]) >> 16;
      const int x4 = PXA16 + ((sxo * RC + syo * RS) >> 14);
      const int y4 = PYA16 - ((syo * RC - sxo * RS) >> 14);
      const int a = (amp * FZ[j]) >> 7;
      if (j > 0) segment(px4, py4, pa, x4, y4, a, z, E1);
      if ((j & 1) == 0) glow(x4, y4, a >> 2);
      px4 = x4;
      py4 = y4;
      pa = a;
    }
  }
  // the filaments of the bursts, thrown out to the wall
  for (int e = 0; e < NEV; e++) {
    const int age = (int)(t - (uint32_t)evT[e]);
    if (age < 0 || age > 1700) continue;
    const int grow = age < 380 ? age : 380;
    const int rad = rp + (((1024 - rp) * grow) / 380);
    int br = age < 80 ? age * 3 : age < 380 ? 240 : 240 - (((age - 380) * 240) / 1100);
    if (br <= 0) continue;
    br = (br * (pf > 256 ? 256 : pf)) >> 8;
    for (int f = 0; f < NFL; f++) {
      const int th0 = (evTh[e] + f * 23) & 1023;
      const int zc = evZ[e] + (f - 2) * 90;
      int px4 = 0, py4 = 0, pa = 0;
      for (int i = 0; i < NFS; i++) {
        const int z = zc + (i - 5) * 82;
        const int arch = 1024 - (i - 5) * (i - 5) * 20;
        const int th = (th0 + ((twi * (z - zc)) >> 10)) & 1023;
        const int r = (rad * arch) >> 10;
        const int ux = (r * SIN[(th + 256) & 1023]) >> 14;
        const int uy = (((r * SIN[th]) >> 14) * BB) >> 10;
        const int gj = (F16 * (16777216 / z)) >> 8;
        const int kz = (((z * z) >> 10) * KBQ) >> 10;
        const int xr = ux - CXQ - kz;
        const int yr = uy - CYQ;
        const int sxo = (xr * gj) >> 16;
        const int syo = (yr * gj) >> 16;
        const int x4 = PXA16 + ((sxo * RC + syo * RS) >> 14);
        const int y4 = PYA16 - ((syo * RC - sxo * RS) >> 14);
        const int a = (br * fzAt(z)) >> 9;
        if (i > 0) segment(px4, py4, pa, x4, y4, a, z, E2);
        px4 = x4;
        py4 = y4;
        pa = a;
      }
    }
  }
  // the glow, blurred once and read back with a bilinear tap
  for (int gy = 0; gy < GH; gy++) {
    for (int gx = 0; gx < GW; gx++) {
      const int l = gx > 0 ? GB[gy * GW + gx - 1] : 0;
      const int r = gx < GW - 1 ? GB[gy * GW + gx + 1] : 0;
      GT[gy * GW + gx] = (GB[gy * GW + gx] * 2 + l + r) >> 2;
    }
  }
  for (int gy = 0; gy < GH; gy++) {
    for (int gx = 0; gx < GW; gx++) {
      const int u = gy > 0 ? GT[(gy - 1) * GW + gx] : 0;
      const int d = gy < GH - 1 ? GT[(gy + 1) * GW + gx] : 0;
      GB[gy * GW + gx] = (GT[gy * GW + gx] * 2 + u + d) >> 2;
    }
  }
  // the light the plasma throws on the wall, round the vessel and down the bore
  const int lk = (((200 + (rp >> 3)) * pf) >> 8) + ((stFlash * 700) >> 8);
  for (int i = 0; i < 256; i++) {
    const int dx = WXI[i] - pcx;
    const int dy = WYI[i] - pcy;
    const int u = (dx * dx + dy * dy) >> 12;
    LPS[i] = (lk * 150) / (150 + u);
  }
  const int mode = phase(t, 1900);
  for (int i = 0; i < NZR; i++) {
    const int m = 256 + ((SIN[(ZPH[i] * 2 - mode) & 1023] * 70) >> 14);
    FGM[i] = (FOG[i] * m) >> 8;
  }
  for (int gy = 0; gy < GH; gy++) {
    const int o = gy * GW;
    for (int x = 0; x < W; x++) {
      const int a0 = GB[o + HX0[x]];
      GRW[gy * W + x] = a0 + (((GB[o + HX1[x]] - a0) * HXF[x]) >> 4);
    }
  }
  const int flash3 = (stFlash * 300) >> 8;
  for (int y = 0; y < H; y++) {
    const int uy = y * 16 - 24;
    const int gy = uy >> 6;
    const int fy = (uy & 63) >> 2;
    const int g0 = (gy < 0 ? 0 : gy) * W;
    const int g1 = (gy + 1 > GH - 1 ? GH - 1 : gy + 1) * W;
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int ga = GRW[g0 + x];
      const int gl = ga + (((GRW[g1 + x] - ga) * fy) >> 4);
      int eiv = (E1[i] + gl + flash3) >> 2;
      eiv = TM[eiv > 1023 ? 1023 : eiv];
      const int e2 = E2[i] >> 2;
      const int fi = e2 > 255 ? 255 : e2;
      const int pi = (int)PSI[i] >> 4;
      const int zr = (int)ZRW[i];
      const int alb = (int)ALB[i];
      int wi = (((alb * LPS[pi]) >> 8) * FGM[zr]) >> 8;
      wi = wi + 10 + (alb >> 5);
      wi = wi > 255 ? 255 : wi;
      const int hi = (int)HM[zr * 256 + pi];
      int r = PR[eiv] + WR[wi];
      int g = PG[eiv] + WG[wi];
      int b = PB[eiv] + WB[wi];
      if (fi != 0) {
        r += (int)FRR[fi];
        g += (int)FRG[fi];
        b += (int)FRB[fi];
      }
      if (hi != 0) {
        const int al = alb + 40;
        r += ((int)HRR[hi] * al) >> 8;
        g += ((int)HRG[hi] * al) >> 8;
        b += ((int)HRB[hi] * al) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace FirstWall
