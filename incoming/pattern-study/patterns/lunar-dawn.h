// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lunar Dawn
// Author:  patternflow-lab
// Lineage: Galileo's telescope drawings of the Moon in late 1609, printed in Sidereus Nuncius (1610), where bright points stand in the dark beyond the terminator and he reads them as mountain tops catching the Sun before the plain does (from memory, not checked); the low-Sun pictures of the Lunar Reconnaissance Orbiter Camera, the sunrise on Tycho's central peak of 10 June 2011 among them (from memory); crater depth of a fifth of the diameter for simple bowls, shallower flat floors with terraces and a central peak above about 15 km, the Moon's radius of 1737 km and an orbital speed near 1.6 km/s are from memory and rounded; brightness is the Lommel-Seeliger law, the cosine of incidence over the sum of the cosines of incidence and emission, and a shadow is whatever lies below the highest ray that has crossed the row so far on a sphere; the Earth over the Moon's edge is Earthrise, the photograph William Anders took from Apollo 8 on 24 December 1968 (from memory), drawn at its size for this lens, 1.9 degrees across from a radius of 6371 km at 384,400 km (from memory), and half lit because an orbit that rides the terminator sees the Earth at quarter phase; a real orbit shows it once in about two hours, and here the part of the turn that hides it is cut to 49 degrees; original, pattern round 400
// Twin:    incoming/pattern-study/patterns/lunar-dawn.js (the JavaScript is the source of truth)
//
// The device's copy of Lunar Dawn, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine,
// each row's angle off the optical axis, the reciprocal the Lommel-Seeliger
// ratio divides by, the exposure curve, the albedo and tint of the provinces,
// five crater cross-sections over the square of the radius, and the radius of
// a crater by size class. The ground is not drawn every frame. It is kept as
// two snapshots of heights, one row of the nearest ground apart, and the
// frame shown lies between them; a third is made a little each frame and is
// ready when the camera reaches the second. Making one finds where each of
// the 128 rows meets the sphere (a square root and two divides a row), asks a
// hash for each cell of each size class whether a crater is there, and stamps
// it with one multiply and one table read for each LED it covers. draw()
// makes one pass over the panel from the Sun's side, keeping the highest ray
// so far for the shadow; a LED in shadow costs a few adds, a lit one a slope,
// a table read for the brightness and one for the exposure. No libm call runs
// after setup() and nothing is allocated. PFMem gives 171 KB: the three
// snapshots take 144 KB, and the crater cross-sections the rest, since each
// of the four with a rim is kept at four more widths for rows taller than
// the rim is thick.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LunarDawn {
const char* NAME = "Lunar Dawn";
const char* const KNOB_LABELS[4] = {"Sun", "Pitch", "Terrain", "Descent"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int RM = 1737;  // the Moon's radius, km
constexpr int RM6 = RM * 64;
constexpr int F2 = 220;  // twice the focal length in LEDs
constexpr int NCLS = 8;  // crater size classes, cells of 2 km to 256 km
constexpr int LIM = 171798691;  // 2.56 in Q26: a crater's stamp ends at 1.6 radii
constexpr int BIG = 1 << 29;
constexpr int NPT = 5;
constexpr int PN = 660;
constexpr int NPX = W * H;

// knobs, opening where the Lab opens them
float sunK = 0.0f;
float pitchK = 2.0f;
float terrK = 0.0f;
float descK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static int32_t PSI[H];
static int16_t NINV[H];
static uint16_t RCP[4096];
static uint8_t TONE[1024];
static int16_t ALBT[256];
static uint8_t TR[256], TG[256], TB[256];
static int16_t* PROF = nullptr;  // (NPT + 16) * PN, from PFMem behind the snapshots
static int16_t RTAB[NCLS * 64];
static int32_t IRN[NCLS * 64];
static bool tabled = false;

// three snapshots of the ground, from PFMem: two to show between, one being made
static int32_t* MEM = nullptr;
static int32_t* HA = nullptr;
static int32_t* HB = nullptr;
static int32_t* HC = nullptr;
static int16_t* LA = nullptr;
static int16_t* LB = nullptr;
static int16_t* LC = nullptr;
static int vA = 0, vB = 0, ready = 0, f8 = 0;
// the snapshot being made
static int32_t* bH = nullptr;
static int16_t* bL = nullptr;
static int bV = 0, bk = -1, bci = 0, bcj = 0, bi0 = 0, bi1 = 0, bj0 = 0, bj1 = 0, work = 0, wTot = 0;
static bool bDone = true;

// state
static bool built = false;
static bool first = true;
static bool fresh = false;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int u0 = 0, v0 = 0, vacc = 0;
static uint32_t ph1 = 0u, ph2 = 0u, ph3 = 0u, ph4 = 0u, ph5 = 0u;
// the camera asked for this frame, and the one the rows were last laid out for
static int alt = 0, e20 = 0, bias = 0, gain = 512, msLast = 0, t2k = 0;
static int sPit = -1, sAlt = -1, sBias = 0, hAlt = -1;
static int ah2 = 0, kc22 = 0, ratio = 0, dip = 0, yH = 0, cov = 256, dl = 64;
static int32_t Vr[H], SU[H], SV[H], ISU[H], ISV[H], MU[H];
static int32_t PV[9 * 17];
static int pvn = 0;
static int32_t LK[512];
static uint8_t LV[512];
// the Earth: how far its centre stands above the Moon's edge, its column, and what the ground drew on the edge's own row
static int eh = 0, ehAcc = 0, ex = 0;
static int32_t limb[W];
// how far the Moon's edge droops at each column, in 256ths of a row
static int32_t DR[W];

// the sine of an angle in 1/262144 of a turn, interpolated
static inline int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static inline int cosA(int a8) {
  return sinA(a8 + 65536);
}

static inline uint32_t hashv(uint32_t x, uint32_t y, uint32_t s) {
  uint32_t h = x * 0x27d4eb2du ^ y * 0x165667b1u ^ s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

// a product kept to its low 32 bits
static inline int imul(int a, int b) {
  return (int)((uint32_t)a * (uint32_t)b);
}

// floor of the square root, n below 2^30
static int isqrt(int n) {
  if (n <= 0) return 0;
  int r = 0;
  int b = 1 << 28;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

// smoothstep in Q10
static int ss(int t) {
  if (t <= 0) return 0;
  if (t >= 1024) return 1024;
  return (t * t * (3072 - 2 * t)) >> 20;
}

// the blanket of ejecta: the rim's height falling as the cube of the distance, gone by 1.6 radii
static int outerz(int rho, int rim) {
  const int c = (int)(((int64_t)rim * 1073741824) / ((int64_t)rho * rho * rho));
  return (c * (1024 - ss(((rho - 1230) * 1024) / 370))) >> 10;
}

// tmp is PN words of scratch
static void buildTables(int32_t* tmp) {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  // each row's angle off the optical axis, and one over the length of its ray in LEDs
  for (int y = 0; y < H; y++) {
    const int j2 = 2 * y - 127;
    int lo = -65535;
    int hi = 65535;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sinA(m) * F2 - cosA(m) * j2 <= 0) lo = m;
      else hi = m;
    }
    PSI[y] = lo;
    const int nh8 = isqrt((F2 * F2 + j2 * j2) * 4096) * 4;
    NINV[y] = (int16_t)(134217728 / nh8);
  }
  for (int a = 0; a < 4096; a++) RCP[a] = (uint16_t)(a < 17 ? 65535 : 1048576 / a);
  // the exposure curve: a soft shoulder up to 171, then 26 levels for each doubling in steps of eight
  for (int i = 0; i < 1024; i++) {
    if (i < 512) TONE[i] = (uint8_t)(((int64_t)255 * i * 4907) / (4607 * (i + 300)));
    else {
      const int v = 511 + (i - 511) * 8;
      const int e = v < 1022 ? 0 : v < 2044 ? 1 : v < 4088 ? 2 : 3;
      const int lg = e * 256 + ((v - (511 << e)) * 256) / (511 << e);
      TONE[i] = (uint8_t)(171 + (84 * lg) / 800);
    }
  }
  for (int p = 0; p < 256; p++) {
    ALBT[p] = (int16_t)(118 + ((138 * ss((p - 64) * 8)) >> 10));
    TR[p] = (uint8_t)(236 + ((p * 19) >> 8));
    TG[p] = (uint8_t)(240 + ((p * 6) >> 8));
    TB[p] = (uint8_t)(250 - ((p * 28) >> 8));
  }
  // crater cross-sections over the square of the radius, 256 steps to one radius squared, in Q14 of the depth
  for (int t = 0; t < NPT; t++) {
    for (int i = 0; i < PN; i++) {
      const int rho = isqrt(i * 4096);  // Q10
      int z = 0;
      if (t == 0 || t == 1) {
        // a simple bowl: a parabola from the floor to a rim a fifth of the depth above the plain
        const int rim = t == 0 ? 3277 : 2300;
        z = rho <= 1024 ? i * 64 - 16384 + rim : outerz(rho, rim);
      } else if (t == 2) {
        // a complex crater: flat floor, a wall with one terrace, a central peak
        const int rim = 5200;
        if (rho <= 1024) {
          const int u = rho < 512 ? 0 : (rho - 512) * 2;
          int g;
          if (u < 370) g = (u * 430) / 370;
          else if (u < 610) g = 430 + ((u - 370) * 100) / 240;
          else g = 530 + ((u - 610) * 494) / 414;
          z = -16384 + rim + g * 16;
          if (rho < 170) {
            const int q = 1024 - (rho * rho * 1024) / 28900;
            z += (5200 * ((q * q) >> 10)) >> 10;
          }
        } else
          z = outerz(rho, rim);
      } else if (t == 3) {
        // a flooded crater: lava to near the brim, a low ring left standing
        const int rim = 8192;
        if (rho <= 1024) z = rho < 800 ? -8192 : -8192 + ((rho - 800) * 16384) / 224;
        else z = outerz(rho, rim);
      } else {
        // a swell: a peak with no pit
        const int q = 1024 - (i * 1024) / 656;
        z = q <= 0 ? 0 : (16384 * ((((q * q) >> 10) * q) >> 10)) >> 10;
      }
      tmp[i] = z;
    }
    const int nb = t == 1 ? 160 : t == 0 ? 32 : 48;
    for (int k = 0; k < nb; k++) {
      int prev = tmp[0];
      for (int i = 0; i < PN - 1; i++) {
        const int cur = tmp[i];
        tmp[i] = (prev + 2 * cur + tmp[i + 1] + 2) >> 2;
        prev = cur;
      }
    }
    for (int i = 0; i < PN; i++) PROF[t * PN + i] = (int16_t)(i >= 656 ? 0 : tmp[i]);
  }
  // the four crater cross-sections again, each with its high ground spread over the height of a row at four widths:
  // a rim thinner than a row is read from these, so its crest stands in every row it touches and does not drop
  // into the shadow each time it lies across two
  static const int PBW[4] = {24, 48, 96, 200};
  for (int t = 0; t < 4; t++)
    for (int L = 0; L < 4; L++) {
      const int b = PBW[L];
      for (int i = 0; i < PN; i++) {
        int lo = i - b;
        int hi = i + b;
        if (lo < 0) lo = 0;
        if (hi > PN - 1) hi = PN - 1;
        int z = -32768;
        for (int j = lo; j <= hi; j++)
          if (PROF[t * PN + j] > z) z = PROF[t * PN + j];
        // and let go of the plain by the stamp's edge
        PROF[(NPT + L * 4 + t) * PN + i] = (int16_t)(i >= 656 ? 0 : (z * (1024 - ss((i - 556) * 10))) >> 10);
      }
    }
  // the radius of a crater by class and a six-bit draw, Q6 km, and 2^22 over it
  for (int k = 0; k < NCLS; k++)
    for (int t = 0; t < 64; t++) {
      const int c6 = 128 << k;
      const int r = (c6 * (34 + ((46 * t * t) >> 12))) >> 8;
      RTAB[k * 64 + t] = (int16_t)r;
      IRN[k * 64 + t] = 4194304 / r;
    }
  tabled = true;
}

// one value of the province lattice; a few dozen are asked for thousands of times a snapshot, so they are kept
static inline int lat(int i, int j, int s) {
  const int q = (i & 15) | ((j & 15) << 4) | (s << 8);
  const int key = (int)((uint32_t)i + ((uint32_t)j << 14));
  if (LK[q] == key) return LV[q];
  const int v = (int)(hashv((uint32_t)i, (uint32_t)j, (uint32_t)(seedv + 11 + s)) & 255u);
  LK[q] = key;
  LV[q] = (uint8_t)v;
  return v;
}

// smooth lattice noise in world coordinates, 0 to 255, on a lattice of 2^lg Q6 km
static int vnoise(int u, int v, int lg, int s) {
  const int i = u >> lg;
  const int j = v >> lg;
  int fu = (u >> (lg - 8)) & 255;
  int fv = (v >> (lg - 8)) & 255;
  fu = (fu * fu * (768 - 2 * fu)) >> 16;
  fv = (fv * fv * (768 - 2 * fv)) >> 16;
  const int a = lat(i, j, s);
  const int b = lat(i + 1, j, s);
  const int c = lat(i, j + 1, s);
  const int d = lat(i + 1, j + 1, s);
  const int top = a * 256 + (b - a) * fu;
  const int bot = c * 256 + (d - c) * fu;
  return (top * 256 + (bot - top) * fv) >> 16;
}

// the province under a point: 0 is mare, 255 is highland
static int province(int u, int v) {
  const int n = (vnoise(u, v, 13, 0) * 5 + vnoise(u, v, 12, 1) * 3) >> 3;
  const int p = (((n - 128) * 3) >> 1) + 128 + bias;
  return p < 0 ? 0 : p > 255 ? 255 : p;
}

void setup() {
  if (!MEM) MEM = (int32_t*)PFMem::alloc((size_t)NPX * 4 * 3 + (size_t)NPX * 2 * 3 + (size_t)(NPT + 16) * PN * 2);
  if (!MEM) return;
  HA = MEM;
  HB = HA + NPX;
  HC = HB + NPX;
  LA = (int16_t*)(HC + NPX);
  LB = LA + NPX;
  LC = LB + NPX;
  PROF = LC + NPX;
  buildTables(HA);
  for (int i = 0; i < 512; i++) {
    LK[i] = 0x7fffffff;
    LV[i] = 0;
  }
  const uint32_t r0 = esp_random();
  seedv = (int)(hashv(r0 & 0xffffu, r0 >> 16, 77u) & 0xffffu);
  v0 = (int)(hashv(r0, 1u, 78u) & 0x3ffffffu);
  u0 = (int)(hashv(r0, 2u, 79u) & 0x3ffffffu);
  ph1 = hashv(r0, 3u, 80u);
  ph2 = hashv(r0, 4u, 80u);
  ph3 = hashv(r0, 5u, 80u);
  ph4 = hashv(r0, 6u, 80u);
  ph5 = hashv(r0, 7u, 80u);
  ex = (int)(10u + (hashv(r0, 8u, 81u) % 25u)) << 8;
  eh = (int)(hashv(r0, 9u, 82u) % 36000u) - 28000;
  ehAcc = 0;
  first = true;
  fresh = false;
  tr = 0u;
  tms = 0u;
  vacc = 0;
  gain = 512;
  sPit = sAlt = hAlt = -1;
  sBias = 0;
  ready = 0;
  f8 = 0;
  bDone = true;
  work = wTot = 0;
  pvn = 0;
  msLast = 0;
  built = true;
}

// the horizon from this altitude: its dip, and the constants the rows need
static void horizon() {
  const int64_t RH = RM6 + alt;
  const int64_t K = (int64_t)(2 * RM6 + alt) * alt;  // Q12 km^2
  const int64_t RH2 = RH * RH;
  // the squared sine of the horizon's dip, Q28, by long division
  const int64_t q1 = (K * 16384) / RH2;
  const int64_t r1 = K * 16384 - q1 * RH2;
  ah2 = (int)(q1 * 16384 + (r1 * 16384) / RH2);
  kc22 = (int)((K * 65536) / RH);
  ratio = (int)((RH * 16384) / RM6);
  int lo = 0;
  int hi = 65536;
  while (hi - lo > 1) {
    const int m = (lo + hi) >> 1;
    const int sm = sinA(m);
    if (sm * sm < ah2) lo = m;
    else hi = m;
  }
  dip = hi;
  // a sphere's edge is not straight through this lens: it falls away from the middle column by the square of the
  // distance, times the tangent of the dip, over twice the focal length
  const int tq = (sinA(hi) << 10) / cosA(hi);
  for (int x = 0; x < W; x++) DR[x] = ((2 * x - 63) * (2 * x - 63) * tq * 298) >> 20;
}

// pitch: straight down at 0; at 2 the horizon stands 22.5 degrees above the optical axis
static int aim(int w3, int w4) {
  const int p = 65536 - ((t2k * (49152 - dip)) >> 11) + ((w3 * 500 + w4 * 360) >> 14);
  return p > 65536 ? 65536 : p;
}

// where each row of the panel meets the Moon: distance ahead, km across one LED, and the cosine of emission
static void geom() {
  int yh = H;
  int dPrev = 0;
  for (int y = 0; y < H; y++) {
    const int a = PSI[y] + sPit;
    const int sa = sinA(a);
    const int ca = cosA(a);
    const int D = sa * sa - ah2;
    if (a <= 0 || sa <= 0 || D <= 0) {
      SU[y] = 0;
      dPrev = a <= 0 || sa <= 0 ? -ah2 : D;
      continue;
    }
    if (yh == H) {
      yh = y;
      // how much of its row the Moon's edge covers
      cov = y == 0 ? 256 : (int)(((int64_t)D * 256) / (D - dPrev));
    }
    const int root = isqrt(D);
    const int t8 = kc22 / (sa + root);  // the ray's length to the ground, Q8 km
    int su = (t8 * NINV[y]) >> 14;
    if (su > 30000) su = 30000;
    if (su < 64) su = 64;
    SU[y] = su;
    Vr[y] = ((t8 >> 2) * ca) >> 14;
    const int sb = (ca * ratio) >> 14;
    const int m2 = 268435456 - sb * sb;
    // the cosine of emission, held off the floor so the far ground does not burn out
    const int mu = m2 <= 0 ? 0 : isqrt(m2) >> 4;
    MU[y] = 420 + ((mu * 604) >> 10);
    ISU[y] = 16777216 / su;
  }
  yH = yh;
  for (int y = yH; y < H; y++) {
    int sv = y > yH ? Vr[y - 1] - Vr[y] : Vr[y] - Vr[y + 1 < H ? y + 1 : y];
    if (y == yH) sv *= 2;
    if (sv < 8) sv = 8;
    SV[y] = sv;
    ISV[y] = 1048576 / sv;
  }
}

// lay the rows out for the camera as it is asked for now, and say how far apart two snapshots stand:
// one row of the nearest ground, or the ground a sixth of a second covers if that is more
static void layout(int w3, int w4) {
  if (alt != hAlt) {
    horizon();
    hAlt = alt;
  }
  const int p = aim(w3, w4);
  if (p != sPit || alt != sAlt) {
    sPit = p;
    sAlt = alt;
    geom();
  }
  sBias = bias;
  int d = yH >= H ? 64 : SV[H - 1];
  const int far = ((7130 + (((alt - 1920) * 1884) >> 10)) * 166) >> 16;
  if (d < far) d = far;
  if (d < 2) d = 2;
  dl = d;
}

// one crater or swell into a snapshot's heights, or one patch into its albedo
template <typename T>
static void stamp(T* buf, int dU, int dV, int r6, int irn, int type, int amp) {
  const int ext = (r6 * 205) >> 7;  // 1.6 radii
  if (dV + ext < Vr[H - 1] || dV - ext > Vr[yH]) return;
  // rows whose ground line crosses the stamp; the distance falls as y grows
  int lo = yH;
  int hi = H - 1;
  const int top = dV + ext;
  while (lo < hi) {
    const int m = (lo + hi) >> 1;
    if (Vr[m] > top) lo = m + 1;
    else hi = m;
  }
  int wk = 0;
  for (int y = lo; y < H; y++) {
    const int dv = Vr[y] - dV;
    if (dv < -ext) break;
    // a crater thinner than a row is left out, and comes in over the next doubling
    const int rr = (r6 * ISV[y]) >> 12;  // the radius in rows, Q8
    int fade = rr - 256;
    if (fade <= 0) continue;
    if (fade > 256) fade = 256;
    const int dvn = imul(dv * 64, irn) >> 15;
    const int dv2 = dvn * dvn;
    if (dv2 >= LIM) continue;
    // where the rim crosses this row, the row is this many 512ths of a radius squared tall: the cross-section
    // spread that wide, or the next one up, is the one to read
    const int16_t* prof = PROF + type * PN;
    if (type < 4) {
      const int dq = (dvn < 0 ? -dvn : dvn) * 4;
      if (dq >= rr * 6) prof = PROF + (NPT + (dq >= rr * 48 ? 12 : dq >= rr * 24 ? 8 : dq >= rr * 12 ? 4 : 0) + type) * PN;
    }
    const int su = SU[y];
    const int isu = ISU[y];
    const int xc = imul(dU, isu) >> 10;  // Q8 LEDs from the middle
    const int hw = (ext * isu) >> 10;
    int x0 = (8064 + xc - hw + 255) >> 8;
    int x1 = (8064 + xc + hw) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (x0 > x1) continue;
    // the square of the distance from the crater's middle, in radii, stepped along the row
    const int sq = (int)(((int64_t)su * irn) >> 15);  // Q13 a LED
    const int un = ((x0 * 256 - 8064 - xc) * sq) >> 8;
    int r2 = un * un + dv2;
    int d1 = 2 * un * sq + sq * sq;
    const int d2 = 2 * sq * sq;
    const int m = (amp * fade) >> 8;
    T* q = buf + y * W + x0;
    for (int x = x0; x <= x1; x++) {
      if (r2 < LIM) *q = (T)(*q + ((prof[r2 >> 18] * m) >> 14));
      r2 += d1;
      d1 += d2;
      q++;
    }
    wk += 10 + x1 - x0;
  }
  work += wk;
}

// a young crater's bright halo and rays, into the albedo
static void rays(uint32_t h, int dU, int dV, int k, int rt, int age) {
  const int q = k * 64 + rt;
  const int r6 = RTAB[q];
  stamp(bL, dU, dV, r6 * 2, IRN[q] >> 1, 4, 170);
  // only the youngest of the larger ones still have their rays
  if (k < 3 || age > 0) return;
  const uint32_t hx = hashv(h, (uint32_t)k, 91u);
  const int n = 5 + (int)(hx & 3u);
  const int qb = (k - 1) * 64 + 40;
  const int rb = RTAB[qb];
  int ang = (int)(hx >> 22);
  for (int a = 0; a < n; a++) {
    ang = (ang + 110 + (int)((hx >> (a * 3)) & 127u)) & 1023;
    const int cu = SIN[(ang + 256) & 1023];
    const int cv = SIN[ang];
    const int len = 3 + (int)((hx >> (a * 2 + 8)) & 3u);
    for (int b = 0; b < len; b++) {
      const int d = (r6 * (b * 7 + 14)) >> 3;
      stamp(bL, dU + ((cu * d) >> 14), dV + ((cv * d) >> 14), rb, IRN[qb], 4, 190 - b * 12);
    }
  }
}

// what one cell of one size class holds, into the snapshot being made
static void cell(int k, int ci, int cj) {
  const int lg = 7 + k;
  const int c6 = 1 << lg;
  const uint32_t h = hashv((uint32_t)ci, (uint32_t)cj, (uint32_t)(seedv + k * 7919));
  const int uc = ci * c6 + (c6 >> 2) + (((int)((h >> 8) & 63u) * c6) >> 7);
  const int vc = cj * c6 + (c6 >> 2) + (((int)((h >> 14) & 63u) * c6) >> 7);
  const int p = province(uc, vc);
  work += 24;
  // highlands are packed at every size; maria keep one small bowl in eight cells and one large crater in five
  int dens = k >= 5 ? (p * 170) >> 8 : 30 + ((p * 190) >> 8);
  if (k >= 5 && dens < 56) dens = 56;
  if ((int)(h & 255u) < dens) {
    const int rt = (int)((h >> 20) & 63u);
    const int age = (int)((h >> 26) & 15u);
    const int r6 = RTAB[k * 64 + rt];
    const int irn = IRN[k * 64 + rt];
    // on the maria a crater older than the lava is drowned to a low ring
    const bool drowned = p < 90 && age > 5 && k >= 3;
    int type;
    int amp;  // the depth in Q14 km
    if (k >= 5) {
      // complex craters: 2.6 km deep at 15 km across, 3.2 at 40, 4 at 80, and shallower with age
      const int dep = k == 5 ? 36000 + r6 * 5 : k == 6 ? 44000 + r6 * 3 : 56000 + r6;
      if (drowned) {
        type = 3;
        amp = dep >> 2;
      } else {
        type = 2;
        amp = (dep * (40 - age)) >> 5;
      }
    } else if (drowned) {
      type = 3;
      amp = r6 * 24;
    } else if (age < 2) {
      type = 0;
      amp = r6 * 102;  // fresh: 0.4 of the radius
    } else {
      type = 1;
      amp = r6 * (30 + (15 - age) * 4);
    }
    stamp(bH, uc - u0, vc - bV, r6, irn, type, amp);
    if (type == 0 && k >= 2) rays(h, uc - u0, vc - bV, k, rt, age);
  }
  if (k >= 3 && k <= 5) {
    // the highlands roll: swells and hollows a class wide
    const uint32_t h2 = hashv((uint32_t)ci, (uint32_t)cj, (uint32_t)(seedv + 501 + k));
    if ((int)(h2 & 255u) < ((p * 200) >> 8)) {
      const int um = ci * c6 + (((int)((h2 >> 8) & 127u) * c6) >> 7);
      const int vm = cj * c6 + (((int)((h2 >> 15) & 127u) * c6) >> 7);
      const int q = k * 64 + 32 + (int)((h2 >> 22) & 31u);
      const int rm = RTAB[q] * 2;
      const int am = rm * (5 + (int)((h2 >> 27) & 7u));
      stamp(bH, um - u0, vm - bV, rm, IRN[q] >> 1, 4, (h2 >> 31) ? -am : am);
    }
  }
  if (k == 5 && p < 70) {
    // a wrinkle ridge on the mare: a low sinuous welt, a string of small swells
    const uint32_t h3 = hashv((uint32_t)ci, (uint32_t)cj, (uint32_t)(seedv + 777));
    if ((int)(h3 & 255u) < 170) {
      int ur = ci * c6 + (((int)((h3 >> 8) & 127u) * c6) >> 7);
      int vr = cj * c6 + (((int)((h3 >> 15) & 63u) * c6) >> 7);
      const int lean = (int)((h3 >> 21) & 63u) - 32;
      const int q = 2 * 64 + 20 + (int)((h3 >> 27) & 31u);
      const int rr = RTAB[q];
      const int ar = rr * 20;
      const int n = 22 + (int)((h3 >> 4) & 15u);
      int wig = (int)((h3 >> 12) & 1023u);
      for (int b = 0; b < n; b++) {
        stamp(bH, ur - u0, vr - bV, rr, IRN[q], 4, ar);
        wig = (wig + 37) & 1023;
        ur += (lean + (SIN[wig] >> 9)) * 2;
        vr += 96;
      }
    }
  }
}

// step to the next size class that shows at all, and the cells of it the panel can see
static void nextClass() {
  for (;;) {
    bk--;
    if (bk < 0 || yH >= H) {
      bDone = true;
      return;
    }
    const int lg = 7 + bk;
    const int rmax = RTAB[bk * 64 + 63];
    // the farthest row where this class is as thick as a row
    int yk = yH;
    while (yk < H && SV[yk] > rmax) yk++;
    if (yk >= H) continue;
    const int ext = (rmax * 205) >> 7;
    const int half = ((32 * SU[yk]) >> 6) + ext;
    bi0 = (u0 - half) >> lg;
    bi1 = (u0 + half) >> lg;
    bj0 = (bV + Vr[H - 1] - ext) >> lg;
    bj1 = (bV + Vr[yk] + ext) >> lg;
    bci = bi0;
    bcj = bj0;
    return;
  }
}

// start a snapshot of the ground as it lies when the camera is at v
static void begin(int32_t* hb, int16_t* lb, int v) {
  memset(hb, 0, (size_t)NPX * 4);
  memset(lb, 0, (size_t)NPX * 2);
  bH = hb;
  bL = lb;
  bV = v;
  bk = NCLS;
  bDone = false;
  work = 0;
  nextClass();
}

// carry the snapshot on, class by class from the largest, until this much of its work is done
static void carry(int need) {
  while (!bDone && work < need) {
    cell(bk, bci, bcj);
    if (++bci > bi1) {
      bci = bi0;
      if (++bcj > bj1) nextClass();
    }
  }
  if (bDone) wTot = work;
}

// the province along one row of the coarse grid the shading reads
static void pvRow(int gy) {
  int y = gy * 8;
  if (y > H - 1) y = H - 1;
  if (y < yH) y = yH;
  for (int gx = 0; gx < 9; gx++) {
    const int x = gx * 8;
    PV[gy * 9 + gx] = yH >= H ? 0 : province(u0 + (((2 * x - 63) * SU[y]) >> 7), v0 + Vr[y]);
  }
}

// light the ground row by row from the Sun's side, write the LEDs if asked, and return the mean square level of the lit ones
static int shade(bool show) {
  const int e15 = e20 >> 5;
  const int e2 = (e15 * e15) >> 15;
  const int ce10 = (32768 - (e2 >> 1) + ((e2 * e2) >> 15) / 24) >> 5;
  const int se20 = (e15 - ((e2 * e15) >> 15) / 6 + ((((e2 * e2) >> 15) * e15) >> 15) / 120) << 5;
  const bool two = ready == 2;
  const int f = two ? f8 : 0;
  const int g = gain;
  const int32_t* const hA = HA;
  const int32_t* const hB = two ? HB : HA;
  const int16_t* const lA = LA;
  const int16_t* const lB = two ? LB : LA;
  int32_t rowA[W + 2];
  int32_t rowB[W + 2];
  int32_t* row = rowA;
  int32_t* rup = rowB;
  int sum = 0;
  int lit = 0;
  for (int y = yH; y < H; y++) {
    const int su = SU[y];
    const int isu = ISU[y];
    const int mu = MU[y];
    // the top three rows of ground are the ones the drooping edge cuts
    const bool edge = yH > 0 && y - yH < 3;
    const int cb = (y - yH) * 256 + cov;
    const int dE = (su * 9659) >> 16;  // the Sun sinks this much from one LED to the next, Q20 rad
    const int E0 = e20 + ((63 * dE) >> 1);
    const int dS = (dE * ce10) >> 10;
    const int S0 = se20 + ((63 * dS) >> 1);
    // a shadow's edge is as soft as one LED of the ray's climb
    int soft = ((e20 >> 6) * su) >> 12;
    if (soft < 96) soft = 96;
    const int ks = 65536 / soft;
    // how far the ray climbs from one LED to the next, Q6, and how much less each time as the ground curves away
    int zi = ((E0 >> 6) * su) >> 6;
    const int dzi = (dE * su) >> 12;
    int zc = 0;
    int M = -BIG;
    const int32_t* ha = hA + y * W;
    const int32_t* hb = hB + y * W;
    const int16_t* la = lA + y * W;
    const int16_t* lb = lB + y * W;
    const int isv = ISV[y] >> 6;
    // the row above is kept for the slope toward the camera
    int32_t* const t = rup;
    rup = row;
    row = t;
    // the ground of this row, between the two snapshots, with one LED more at each end so every LED has two neighbours
    for (int x = 0; x < W; x++) {
      const int a = ha[x];
      row[x + 1] = a + (((hb[x] - a) * f) >> 8);
    }
    row[0] = 2 * row[1] - row[2];
    row[W + 1] = 2 * row[W] - row[W - 1];
    if (y == yH) {
      for (int x = 0; x < W + 2; x++) rup[x] = row[x];
      for (int x = 0; x < W; x++) limb[x] = 0;
    }
    const int gy = (y >> 3) * 9;
    const int fy = y & 7;
    int p1 = (PV[gy] * (8 - fy) + PV[gy + 9] * fy) >> 3;
    int x = 0;
    for (int gx = 0; gx < 8; gx++) {
      // the province across these eight LEDs: its albedo runs from one end to the other, its tint is the middle's
      const int p0 = p1;
      p1 = (PV[gy + gx + 1] * (8 - fy) + PV[gy + gx + 10] * fy) >> 3;
      const int a0 = ALBT[p0];
      const int da = ALBT[p1] - a0;
      const int pm = (p0 + p1) >> 1;
      const int tr = TR[pm];
      const int tg = TG[pm];
      const int tb = TB[pm];
      for (int fx = 0; fx < 8; fx++, x++) {
        const int z = row[x + 1] + (zc >> 6);
        zc += zi;
        zi -= dzi;
        const int d = M - z;
        int light = 256;
        if (d <= 0) M = z;
        else if (d >= soft) continue;
        else light = 256 - ((d * ks) >> 8);
        const int slope = ((row[x + 2] - row[x]) * isu) >> 13;  // Q14
        const int mu0 = ((S0 - x * dS) >> 4) + ((slope * ce10) >> 8);  // the cosine of incidence, Q16
        if (mu0 <= 0) continue;
        int a = (mu0 >> 6) + mu;
        if (a > 4095) a = 4095;
        const int B = (((mu0 * RCP[a]) >> 12) * light) >> 8;  // Lommel-Seeliger, Q14
        const int l0 = la[x];
        // steep ground is fresher and up to twice as bright: under a high Sun every wall is a bright ring
        const int sy = ((rup[x + 1] - row[x + 1]) * isv) >> 8;
        int steep = (((slope < 0 ? -slope : slope) + (sy < 0 ? -sy : sy)) * 6) >> 8;
        if (steep > 240) steep = 240;
        int al = a0 + ((da * fx) >> 3) + l0 + (((lb[x] - l0) * f) >> 8) + steep;
        if (al > 560) al = 560;
        int idx = (((B * al) >> 8) * g) >> 12;
        if (idx > 511) {
          idx = 511 + ((idx - 511) >> 3);
          if (idx > 1023) idx = 1023;
        }
        int v = TONE[idx];
        bool part = false;
        if (edge) {
          const int c = cb - DR[x];
          if (c < 256) {
            if (c <= 0) continue;
            v = (v * c) >> 8;
            part = true;
          }
        }
        if (v > 0) {
          sum += v * v;
          lit++;
          const int r = (v * tr) >> 8;
          const int g = (v * tg) >> 8;
          const int b = (v * tb) >> 8;
          // the Moon's edge shares its row with the sky, and the Earth may stand in the rest of it
          if (part) limb[x] = (r << 16) | (g << 8) | b;
          if (show) PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
        }
      }
    }
  }
  // what the exposure follows. With most of the panel lit it is the mean square level of the lit LEDs, so a plain
  // under a high Sun is as bright as a wall at dawn. With between a fifth and two fifths lit, which is the dawn
  // view, it is the light of the whole panel: as shadows come and go the lit ground gives a little and the panel
  // keeps its level. Below that the lit ground is held at half as much again, and no more
  int n;
  if (lit < 1834) n = (lit * 3) >> 1;
  else if (lit <= 3500) n = 2750;
  else if (lit < 6000) n = 2750 + (((lit - 3500) * 333) >> 8);
  else n = lit;
  if (n < 384) n = 384;
  return sum / n;
}

// the exposure follows the mean square level of the lit LEDs: a few bright slopes are not burned out to lift a dark plain.
// A high Sun is metered lower, as a camera stops down at noon: from four degrees up the level falls, to two thirds at twenty-five,
// so a plain under a high Sun is a grey with room above it for rings and rays
static void meter(int sq, int ms) {
  const int target = 22528 - ((12400 * ss((((e20 - 73000) >> 10) * 23) >> 3)) >> 10);
  int g = gain;
  if (ms >= 1000) {
    int r = sq < 1 ? 262144 : (target * 4096) / sq;
    if (r > 262144) r = 262144;
    g = (g * isqrt(r * 4096)) >> 12;
  } else {
    int err = (target - sq) >> 3;
    if (err < -2816) err = -2816;
    g += (((g * err) >> 8) * ms) >> 14;
  }
  gain = g < 24 ? 24 : g > 6000 ? 6000 : g;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sunK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &pitchK, 0.0f, 2.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &terrK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &descK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !HA) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(sunK * 1024.0f);
  const int t3 = PFMath::ifloor(terrK * 1024.0f);
  const int t4 = PFMath::ifloor(descK * 1024.0f);
  t2k = PFMath::ifloor(pitchK * 1024.0f);
  // slow drifts on clocks that do not divide one another
  ph1 += msu * 91382u;  // 47 s
  ph2 += msu * 38009u;  // 113 s
  ph3 += msu * 70409u;  // 61 s
  ph4 += msu * 44278u;  // 97 s
  ph5 += msu * 30899u;  // 139 s
  const int w1 = sinA((int)(ph1 >> 14));
  const int w2 = sinA((int)(ph2 >> 14));
  const int w3 = sinA((int)(ph3 >> 14));
  const int w4 = sinA((int)(ph4 >> 14));
  const int w5 = sinA((int)(ph5 >> 14));
  // the Sun's height under the orbit, Q20 rad: 0.4 of a degree to twenty-five degrees, a like step for each quarter turn, and it breathes
  const int q2 = (t1 * t1) >> 10;
  const int q4 = (q2 * q2) >> 10;
  const int eb = 6816 + ((111328 * q2) >> 10) + ((318080 * q4) >> 10);
  int sw = eb >> 1;
  if (sw > 40000) sw = 40000;
  e20 = eb + (((sw >> 3) * (w1 * 5 + w2 * 3)) >> 14);
  // altitude: 110 km down to 30 km
  const int ab = 1920 + ((5120 * (((1024 - t4) * (1024 - t4)) >> 10)) >> 10);
  alt = ab + ((((ab >> 4) * w5) >> 14) >> 1);
  // the knob leans the provinces toward mare or highland, gently near the middle so each quarter turn is another ground
  bias = (t3 * (t3 < 0 ? -t3 : t3)) >> 12;
  // the orbit: 1.7 km a second at 30 km, and the clock runs up to 2.4 times as fast from higher up
  const int vr = 7130 + (((alt - 1920) * 1884) >> 10);
  vacc += ms * vr;
  v0 = (int)((uint32_t)v0 + (uint32_t)(vacc >> 16));
  vacc &= 65535;
  // the Earth lies ahead in the plane of the orbit and climbs as fast as the orbit turns; of the turn that hides it only 49 degrees are flown
  ehAcc += ms * ((vr * 41722) / (RM6 + alt));
  eh += ehAcc >> 16;
  ehAcc &= 65535;
  if (eh >= 8000) eh -= 36000;
  // a knob has moved the camera or the ground: the snapshots are of another view, and one is made at once
  bool jump = ready == 0 || bias != sBias;
  if (!jump) {
    const int dp = aim(w3, w4) - sPit;
    const int da = alt - sAlt;
    jump = dp > 256 || dp < -256 || da > (sAlt >> 6) || -da > (sAlt >> 6);
  }
  if (jump) {
    layout(w3, w4);
    vA = v0;
    begin(HA, LA, vA);
    carry(BIG);
    ready = 1;
    f8 = 0;
    for (int gy = 0; gy < 17; gy++) pvRow(gy);
  } else {
    if (ready == 1) {
      // the second snapshot, one step ahead, and the third begun
      layout(w3, w4);
      vB = (int)((uint32_t)vA + (uint32_t)dl);
      begin(HB, LB, vB);
      carry(BIG);
      ready = 2;
      begin(HC, LC, (int)((uint32_t)vB + (uint32_t)dl));
    }
    while ((int)((uint32_t)v0 - (uint32_t)vB) >= 0) {
      // the camera has reached the far snapshot: the one being made takes its place
      carry(BIG);
      int32_t* h = HA;
      int16_t* l = LA;
      HA = HB;
      LA = LB;
      HB = HC;
      LB = LC;
      HC = h;
      LC = l;
      vA = vB;
      vB = bV;
      layout(w3, w4);
      begin(HC, LC, (int)((uint32_t)vB + (uint32_t)dl));
    }
    // how far the camera is between the two, and the snapshot being made keeps ahead of that
    const int span = (int)((uint32_t)vB - (uint32_t)vA);
    int f = (int)((uint32_t)v0 - (uint32_t)vA) * 65536 + vacc;
    f = f / (span * 256);
    if (f > 255) f = 255;
    f8 = f;
    carry((wTot * (f + 24 > 256 ? 256 : f + 24)) >> 8);
    pvn = pvn + 1 == 17 ? 0 : pvn + 1;
    pvRow(pvn);
  }
  if (first) {
    first = false;
    // meter the scene before the first frame
    gain = 700;
    for (int n = 0; n < 5; n++) meter(shade(false), 1000);
  }
  msLast = ms;
  fresh = true;
}

// the Earth over the Moon's edge: a disc 1.9 degrees across, half of it lit from the Sun's side, cut by the edge it rises behind.
// Sixteen points to an LED, so it climbs without stepping
static void earth() {
  if (eh < -900 || eh > 7600) return;
  const int target = dip - eh - sPit;
  int yc;
  if (target < PSI[0]) {
    yc = -(((PSI[0] - target) << 8) / (PSI[1] - PSI[0]));
    if (yc < -1024) return;
  } else {
    int y0 = 0;
    while (y0 < H - 2 && PSI[y0 + 1] <= target) y0++;
    yc = (y0 << 8) + (((target - PSI[y0]) << 8) / (PSI[y0 + 1] - PSI[y0]));
  }
  yc += 128;
  const int xc = ex;
  const int yr = yc < 0 ? 0 : (yc >> 8) > H - 1 ? H - 1 : yc >> 8;
  // 0.0166 rad of radius, in LEDs across and, a little more, in LEDs up the panel
  const int rx = 1112000 / NINV[yr];
  const int ry = (rx * 2383) / NINV[yr];
  const int irx = 262144 / rx;
  const int iry = 262144 / ry;
  // the lit half leans up as the Sun climbs
  const int tau = ((e20 >> 4) * 2608) >> 12;
  const int cT = cosA(tau);
  const int sT = sinA(tau);
  const int line = (yH << 8) + 128 - cov;
  int ya = (yc - ry - 128) >> 8;
  int yb = (yc + ry + 128) >> 8;
  int xa = (xc - rx - 128) >> 8;
  int xb = (xc + rx + 128) >> 8;
  if (ya < 0) ya = 0;
  if (yb > yH + 2) yb = yH + 2;
  if (yb > H - 1) yb = H - 1;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  for (int y = ya; y <= yb; y++) {
    for (int x = xa; x <= xb; x++) {
      int acc = 0;
      const int lx = line + DR[x];
      for (int j = 0; j < 4; j++) {
        const int yy = (y << 8) + j * 64 - 96;
        if (yy >= lx) break;
        const int py = ((yy - yc) * iry) >> 8;
        for (int i = 0; i < 4; i++) {
          const int px = (((x << 8) + i * 64 - 96 - xc) * irx) >> 8;
          if (px * px + py * py >= 1048576) continue;
          int q = ((-px * cT - py * sT) >> 14) * 8;
          if (q <= 0) continue;
          if (q > 1024) q = 1024;
          acc += q;
        }
      }
      if (acc == 0) continue;
      const int v = (acc * 235) >> 14;
      int r = (v * 176) >> 8;
      int g = (v * 212) >> 8;
      int b = v;
      if ((y << 8) + 128 > lx) {
        const int c = limb[x];
        r += c >> 16;
        g += (c >> 8) & 255;
        b += c & 255;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !HA) {
    PFCanvas::present();
    return;
  }
  const int sq = shade(true);
  earth();
  // the meter reads the frame it has just shown, once
  if (fresh) {
    fresh = false;
    meter(sq, msLast);
  }
  PFCanvas::present();
}
}  // namespace LunarDawn
