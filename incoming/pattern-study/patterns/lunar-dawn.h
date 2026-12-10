// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lunar Dawn
// Author:  patternflow-lab
// Lineage: Galileo's telescope drawings of the Moon in late 1609, printed in Sidereus Nuncius (1610), where bright points stand in the dark beyond the terminator and he reads them as mountain tops catching the Sun before the plain does (from memory, not checked); the low-Sun pictures of the Lunar Reconnaissance Orbiter Camera, the sunrise on Tycho's central peak of 10 June 2011 among them (from memory); crater depth of a fifth of the diameter for simple bowls, shallower flat floors with terraces and a central peak above about 15 km, the Moon's radius of 1737 km and an orbital speed near 1.6 km/s are from memory and rounded; brightness is the Lommel-Seeliger law, the cosine of incidence over the sum of the cosines of incidence and emission, and a shadow is whatever lies below the highest ray that has crossed the row so far on a sphere; original, pattern round 400
// Twin:    incoming/pattern-study/patterns/lunar-dawn.js (the JavaScript is the source of truth)
//
// The device's copy of Lunar Dawn, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine,
// each row's angle off the optical axis, the reciprocal the Lommel-Seeliger
// ratio divides by, the exposure curve, the albedo of the provinces, five
// crater cross-sections over the square of the radius, and the radius of a
// crater by size class. update() finds where each of the 128 rows meets the
// sphere (one square root and two divides a row, and only when the camera
// has moved), then stamps every crater in view into a height field: a hash
// a cell decides whether a crater is there, and a crater costs one multiply
// and one table read for each LED it covers. draw() makes one pass over the
// panel from the Sun's side, keeping the highest ray so far for the shadow,
// and gives each lit LED one slope, one table read for the brightness and
// one for the exposure. No libm call runs after setup() and nothing is
// allocated. PFMem gives the 48 KB of the height field and the albedo.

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
constexpr int PN = 260;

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
static int16_t PROF[NPT * PN];
static int16_t RTAB[NCLS * 64];
static int32_t IRN[NCLS * 64];
static int32_t* HT = nullptr;  // heights, Q14 km, from PFMem
static int16_t* AL = nullptr;  // what the rays add to the albedo
static bool tabled = false;

// state
static bool built = false;
static bool first = true;
static bool fresh = false;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int u0 = 0, v0 = 0, vacc = 0;
static uint32_t ph1 = 0u, ph2 = 0u, ph3 = 0u, ph4 = 0u, ph5 = 0u;
// per frame
static int pit = 0, alt = 0, e20 = 0, bias = 0, gain = 512, gPit = -1, gAlt = -1, hAlt = -1;
static int ah2 = 0, kc22 = 0, ratio = 0, dip = 0, yH = 0, cov = 256, msLast = 0;
static int32_t Vr[H], SU[H], SV[H], ISU[H], ISV[H], MU[H];
static int32_t PV[9 * 17];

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

static void buildTables() {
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
  for (int i = 0; i < 1024; i++) TONE[i] = (uint8_t)((255 * i * 1323) / (1023 * (i + 300)));
  for (int p = 0; p < 256; p++) ALBT[p] = (int16_t)(118 + ((138 * ss((p - 64) * 8)) >> 10));
  // crater cross-sections over the square of the radius, 64 steps to one radius squared, in Q14 of the depth
  static int32_t tmp[PN];
  for (int t = 0; t < NPT; t++) {
    for (int i = 0; i < PN; i++) {
      const int rho = isqrt(i * 16384);  // Q10
      int z = 0;
      if (t == 0 || t == 1) {
        // a simple bowl: a parabola from the floor to a rim a fifth of the depth above the plain
        const int rim = t == 0 ? 3277 : 2300;
        z = rho <= 1024 ? i * 256 - 16384 + rim : outerz(rho, rim);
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
        const int q = 1024 - (i * 1024) / 164;
        z = q <= 0 ? 0 : (16384 * ((((q * q) >> 10) * q) >> 10)) >> 10;
      }
      tmp[i] = z;
    }
    const int nb = t == 1 ? 10 : t == 0 ? 2 : 3;
    for (int k = 0; k < nb; k++) {
      int prev = tmp[0];
      for (int i = 0; i < PN - 1; i++) {
        const int cur = tmp[i];
        tmp[i] = (prev + 2 * cur + tmp[i + 1] + 2) >> 2;
        prev = cur;
      }
    }
    for (int i = 0; i < PN; i++) PROF[t * PN + i] = (int16_t)(i >= 164 ? 0 : tmp[i]);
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

// smooth lattice noise in world coordinates, 0 to 255, on a lattice of 2^lg Q6 km
static int vnoise(int u, int v, int lg, int seed) {
  const int i = u >> lg;
  const int j = v >> lg;
  int fu = (u >> (lg - 8)) & 255;
  int fv = (v >> (lg - 8)) & 255;
  fu = (fu * fu * (768 - 2 * fu)) >> 16;
  fv = (fv * fv * (768 - 2 * fv)) >> 16;
  const int a = (int)(hashv((uint32_t)i, (uint32_t)j, (uint32_t)seed) & 255u);
  const int b = (int)(hashv((uint32_t)(i + 1), (uint32_t)j, (uint32_t)seed) & 255u);
  const int c = (int)(hashv((uint32_t)i, (uint32_t)(j + 1), (uint32_t)seed) & 255u);
  const int d = (int)(hashv((uint32_t)(i + 1), (uint32_t)(j + 1), (uint32_t)seed) & 255u);
  const int top = a * 256 + (b - a) * fu;
  const int bot = c * 256 + (d - c) * fu;
  return (top * 256 + (bot - top) * fv) >> 16;
}

// the province under a point: 0 is mare, 255 is highland
static int province(int u, int v) {
  const int n = (vnoise(u, v, 14, seedv + 11) * 5 + vnoise(u, v, 13, seedv + 12) * 3) >> 3;
  const int p = (((n - 128) * 3) >> 1) + 128 + bias;
  return p < 0 ? 0 : p > 255 ? 255 : p;
}

void setup() {
  buildTables();
  if (!HT) HT = (int32_t*)PFMem::alloc((size_t)W * H * 4 + (size_t)W * H * 2);
  if (!HT) return;
  AL = (int16_t*)(HT + W * H);
  const uint32_t r0 = esp_random();
  seedv = (int)(hashv(r0 & 0xffffu, r0 >> 16, 77u) & 0xffffu);
  v0 = (int)(hashv(r0, 1u, 78u) & 0x3ffffffu);
  u0 = (int)(hashv(r0, 2u, 79u) & 0x3ffffffu);
  ph1 = hashv(r0, 3u, 80u);
  ph2 = hashv(r0, 4u, 80u);
  ph3 = hashv(r0, 5u, 80u);
  ph4 = hashv(r0, 6u, 80u);
  ph5 = hashv(r0, 7u, 80u);
  first = true;
  fresh = false;
  tr = 0u;
  tms = 0u;
  vacc = 0;
  gain = 512;
  gPit = gAlt = hAlt = -1;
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
}

// where each row of the panel meets the Moon: distance ahead, km across one LED, and the cosine of emission
static void geom() {
  int yh = H;
  int dPrev = 0;
  for (int y = 0; y < H; y++) {
    const int a = PSI[y] + pit;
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

// one crater or swell into the height field, or one patch into the albedo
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
  const int16_t* prof = PROF + type * PN;
  for (int y = lo; y < H; y++) {
    const int dv = Vr[y] - dV;
    if (dv < -ext) break;
    // a crater thinner than a row is left out, and comes in over the next doubling
    int fade = ((r6 * ISV[y]) >> 12) - 256;
    if (fade <= 0) continue;
    if (fade > 256) fade = 256;
    const int su = SU[y];
    const int isu = ISU[y];
    const int xc = imul(dU, isu) >> 10;  // Q8 LEDs from the middle
    const int hw = (ext * isu) >> 10;
    int x0 = (8064 + xc - hw + 255) >> 8;
    int x1 = (8064 + xc + hw) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (x0 > x1) continue;
    const int dvn = imul(dv * 64, irn) >> 15;
    const int dv2 = dvn * dvn;
    if (dv2 >= LIM) continue;
    int n28 = imul((((2 * x0 - 63) * su) >> 1) - dU * 64, irn);
    const int step = imul(su, irn);
    const int m = (amp * fade) >> 8;
    T* q = buf + y * W + x0;
    for (int x = x0; x <= x1; x++) {
      const int un = n28 >> 15;
      const int r2 = un * un + dv2;
      if (r2 < LIM) {
        const int16_t* pp = prof + (r2 >> 20);
        const int p = pp[0];
        *q = (T)(*q + (((p + (((pp[1] - p) * ((r2 >> 12) & 255)) >> 8)) * m) >> 14));
      }
      n28 = (int)((uint32_t)n28 + (uint32_t)step);
      q++;
    }
  }
}

// a young crater's bright halo and rays, into the albedo
static void rays(uint32_t h, int dU, int dV, int k, int rt) {
  const int q = k * 64 + rt;
  const int r6 = RTAB[q];
  stamp(AL, dU, dV, r6 * 2, IRN[q] >> 1, 4, 150);
  if (k < 3) return;
  const uint32_t hr = hashv(h, (uint32_t)k, 91u);
  const int n = 5 + (int)(hr & 3u);
  const int qb = (k - 1) * 64 + 40;
  const int rb = RTAB[qb];
  int ang = (int)(hr >> 22);
  for (int a = 0; a < n; a++) {
    ang = (ang + 110 + (int)((hr >> (a * 3)) & 127u)) & 1023;
    const int cu = SIN[(ang + 256) & 1023];
    const int cv = SIN[ang];
    const int len = 5 + (int)((hr >> (a * 2 + 8)) & 7u);
    for (int b = 0; b < len; b++) {
      const int d = (r6 * (b * 7 + 14)) >> 3;
      stamp(AL, dU + ((cu * d) >> 14), dV + ((cv * d) >> 14), rb, IRN[qb], 4, 150 - b * 11);
    }
  }
}

// every crater the panel can see, class by class from the largest
static void terrain() {
  if (yH >= H) return;
  for (int k = NCLS - 1; k >= 0; k--) {
    const int lg = 7 + k;
    const int c6 = 1 << lg;
    const int rmax = RTAB[k * 64 + 63];
    // the farthest row where this class is as thick as a row
    int yk = yH;
    while (yk < H && SV[yk] > rmax) yk++;
    if (yk >= H) continue;
    const int ext = (rmax * 205) >> 7;
    const int half = ((32 * SU[yk]) >> 6) + ext;
    const int i0 = (u0 - half) >> lg;
    const int i1 = (u0 + half) >> lg;
    const int j0 = (v0 + Vr[H - 1] - ext) >> lg;
    const int j1 = (v0 + Vr[yk] + ext) >> lg;
    for (int cj = j0; cj <= j1; cj++)
      for (int ci = i0; ci <= i1; ci++) {
        const uint32_t h = hashv((uint32_t)ci, (uint32_t)cj, (uint32_t)(seedv + k * 7919));
        const int uc = ci * c6 + (c6 >> 2) + (((int)((h >> 8) & 63u) * c6) >> 7);
        const int vc = cj * c6 + (c6 >> 2) + (((int)((h >> 14) & 63u) * c6) >> 7);
        const int p = province(uc, vc);
        // highlands are packed at every size; maria keep a few small bowls
        const int dens = k >= 5 ? (p * 170) >> 8 : 14 + ((p * 206) >> 8);
        if ((int)(h & 255u) < dens) {
          const int rt = (int)((h >> 20) & 63u);
          const int age = (int)((h >> 26) & 15u);
          const int r6 = RTAB[k * 64 + rt];
          const int irn = IRN[k * 64 + rt];
          int type;
          int amp;  // the depth in Q14 km
          if (k >= 5) {
            // complex craters: 2.6 km deep at 15 km across, 3.2 at 40, 4 at 80, and shallower with age
            const int dep = k == 5 ? 36000 + r6 * 5 : k == 6 ? 44000 + r6 * 3 : 56000 + r6;
            if (p < 90 && age > 3) {
              type = 3;
              amp = dep >> 2;
            } else {
              type = 2;
              amp = (dep * (40 - age)) >> 5;
            }
          } else if (age < 2) {
            type = 0;
            amp = r6 * 102;  // fresh: 0.4 of the radius
          } else {
            type = 1;
            amp = r6 * (30 + (15 - age) * 4);
          }
          stamp(HT, uc - u0, vc - v0, r6, irn, type, amp);
          if (type == 0 && k >= 2) rays(h, uc - u0, vc - v0, k, rt);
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
            stamp(HT, um - u0, vm - v0, rm, IRN[q] >> 1, 4, (h2 >> 31) ? -am : am);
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
              stamp(HT, ur - u0, vr - v0, rr, IRN[q], 4, ar);
              wig = (wig + 37) & 1023;
              ur += (lean + (SIN[wig] >> 9)) * 2;
              vr += 96;
            }
          }
        }
      }
  }
}

// light the height field row by row from the Sun's side, write the LEDs if asked, and return the sum of the squares of their levels
static int shade(bool show) {
  const int e15 = e20 >> 5;
  const int e2 = (e15 * e15) >> 15;
  const int ce10 = (32768 - (e2 >> 1) + ((e2 * e2) >> 15) / 24) >> 5;
  const int se20 = (e15 - ((e2 * e15) >> 15) / 6 + ((((e2 * e2) >> 15) * e15) >> 15) / 120) << 5;
  int sum = 0;
  for (int y = yH; y < H; y++) {
    const int su = SU[y];
    const int isu = ISU[y];
    const int mu = MU[y];
    const int cv = y == yH ? cov : 256;
    const int dE = (su * 9659) >> 16;  // the Sun sinks this much from one LED to the next, Q20 rad
    int E = e20 + ((63 * dE) >> 1);
    const int dS = (dE * ce10) >> 10;
    int S = se20 + ((63 * dS) >> 1);
    // a shadow's edge is as soft as one LED of the ray's climb
    int soft = ((e20 >> 6) * su) >> 12;
    if (soft < 0) soft = -soft;
    if (soft < 96) soft = 96;
    const int ks = 65536 / soft;
    int zc = 0;
    int M = -BIG;
    const int gy = y >> 3;
    const int fy = y & 7;
    const int32_t* hp = HT + y * W;
    const int16_t* ap = AL + y * W;
    for (int x = 0; x < W; x++) {
      const int h = hp[x];
      const int z = h + zc;
      const int d = M - z;
      int light = 256;
      if (d <= 0) M = z;
      else if (d >= soft) light = 0;
      else light = 256 - ((d * ks) >> 8);
      int v = 0;
      int pv = 0;
      if (light > 0) {
        const int sl = x == 0 ? (hp[1] - h) * 2 : x == W - 1 ? (h - hp[x - 1]) * 2 : hp[x + 1] - hp[x - 1];
        const int slope = (sl * isu) >> 13;  // Q14
        const int mu0 = (S >> 4) + ((slope * ce10) >> 8);  // the cosine of incidence, Q16
        if (mu0 > 0) {
          // the province, read from a coarse grid
          const int gx = x >> 3;
          const int fx = x & 7;
          const int g = gy * 9 + gx;
          const int pa = PV[g] * (8 - fx) + PV[g + 1] * fx;
          const int pb = PV[g + 9] * (8 - fx) + PV[g + 10] * fx;
          pv = (pa * (8 - fy) + pb * fy) >> 6;
          int a = (mu0 >> 6) + mu;
          if (a > 4095) a = 4095;
          int B = (mu0 * RCP[a]) >> 12;  // Lommel-Seeliger, Q14
          B = (B * light) >> 8;
          int al = ALBT[pv] + ap[x];
          if (al > 300) al = 300;
          B = (B * al) >> 8;
          int idx = (B * gain) >> 12;
          if (idx > 1023) idx = 1023;
          v = (TONE[idx] * cv) >> 8;
        }
      }
      zc += ((E >> 6) * su) >> 12;
      E -= dE;
      S -= dS;
      sum += v * v;
      // highlands a warm pale grey, maria cooler
      if (show && v > 0)
        PFCanvas::setPixel(x, y, (uint8_t)((v * (236 + ((pv * 19) >> 8))) >> 8), (uint8_t)((v * (240 + ((pv * 6) >> 8))) >> 8), (uint8_t)((v * (250 - ((pv * 28) >> 8))) >> 8));
    }
  }
  return sum;
}

// the ground under the camera for this frame
static void world() {
  memset(HT, 0, (size_t)W * H * 4 + (size_t)W * H * 2);
  terrain();
  // the province at every eighth LED
  for (int gy = 0; gy < 17; gy++) {
    int y = gy * 8;
    if (y > H - 1) y = H - 1;
    if (y < yH) y = yH;
    for (int gx = 0; gx < 9; gx++) {
      const int x = gx * 8;
      PV[gy * 9 + gx] = yH >= H ? 0 : province(u0 + (((2 * x - 63) * SU[y]) >> 7), v0 + Vr[y]);
    }
  }
}

// the exposure follows the scene's mean square level, so a few bright slopes are not burned out to lift a dark plain
static void meter(int sum2, int ms) {
  const int target = 46137344;  // 22 * 256 * 8192
  int g = gain;
  if (ms >= 1000) {
    int r = sum2 < 4096 ? 262144 : (int)(((int64_t)target * 4096) / sum2);
    if (r > 262144) r = 262144;
    g = (g * isqrt(r * 4096)) >> 12;
  } else {
    int err = (target - sum2) >> 14;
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
  if (!built || !HT) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(sunK * 1024.0f);
  const int t2 = PFMath::ifloor(pitchK * 1024.0f);
  const int t3 = PFMath::ifloor(terrK * 1024.0f);
  const int t4 = PFMath::ifloor(descK * 1024.0f);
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
  // the Sun's height under the orbit, Q20 rad: a third of a degree to fifty degrees, and it breathes
  const int q2 = (t1 * t1) >> 10;
  const int q4 = (q2 * q2) >> 10;
  const int eb = 6816 + ((76337 * q2) >> 10) + ((860567 * q4) >> 10);
  int sw = eb >> 1;
  if (sw > 40000) sw = 40000;
  e20 = eb + (((sw >> 3) * (w1 * 5 + w2 * 3)) >> 14);
  // altitude: 110 km down to 15 km
  const int ab = 960 + ((6080 * (((1024 - t4) * (1024 - t4)) >> 10)) >> 10);
  alt = ab + ((((ab >> 4) * w5) >> 14) >> 1);
  if (alt != hAlt) {
    horizon();
    hAlt = alt;
  }
  // pitch: straight down at 0; at 2 the horizon stands 22.5 degrees above the optical axis
  pit = 65536 - ((t2 * (49152 - dip)) >> 11) + ((w3 * 500 + w4 * 360) >> 14);
  if (pit > 65536) pit = 65536;
  bias = (t3 * 300) >> 10;
  // the orbit: 1.7 km a second at 15 km, and the clock runs up to 2.4 times as fast from higher up
  vacc += ms * (7130 + (((alt - 960) * 1587) >> 10));
  v0 = (int)((uint32_t)v0 + (uint32_t)(vacc >> 16));
  vacc &= 65535;
  if (pit != gPit || alt != gAlt) {
    geom();
    gPit = pit;
    gAlt = alt;
  }
  world();
  if (first) {
    first = false;
    // meter the scene before the first frame
    gain = 700;
    for (int n = 0; n < 5; n++) meter(shade(false), 1000);
  }
  msLast = ms;
  fresh = true;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !HT) {
    PFCanvas::present();
    return;
  }
  const int sum = shade(true);
  // the meter reads the frame it has just shown, once
  if (fresh) {
    fresh = false;
    meter(sum, msLast);
  }
  PFCanvas::present();
}
}  // namespace LunarDawn
