// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Shadow Transit
// Author:  patternflow-lab
// Lineage: the triple shadow transit of Io, Europa and Callisto that Hubble took on 24 January 2015 and the Voyager and Cassini approach films of the turning planet (from memory, not checked); belt and zone latitudes, the jet speeds, the Red Spot, Oval BA, the string of pearls and the festoons are from memory and rounded, the winds sped up twelvefold against the spin so the jets show; moons at three times their size, their orbits and periods from memory, umbra and penumbra from the Sun's half-degree-tenth at Jupiter; the flattening 0.065; the methane band at 889 nm where the high haze over the Red Spot and the poles shines and the limb brightens; original, pattern round 404
// Twin:    incoming/pattern-study/patterns/shadow-transit.js (the JavaScript is the source of truth)
//
// The device's copy of Shadow Transit, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. setup() builds the tables once: the sine, the
// depth of the sphere, the latitude row by the sine of latitude, the arc
// tangent and the reciprocals it divides by, the colour ramps, the shading and
// the limb brightening, and the cloud map, 96 rows of latitude by 128 columns
// round the planet, with its belts, the Red Spot, the ovals and the festoons.
// A frame turns each row by its own wind, moves the four moons, mixes the
// visible and methane ramps and the weather into one table, then makes one pass
// over the panel. A LED on the disc finds its latitude by a table and its
// longitude by one arc tangent, reads four taps of the cloud map, and is
// shaded by the Sun's height; a LED near a shadow measures its distance from
// the shadow's axis. No libm call runs after setup() and nothing is allocated.
// PFMem gives the 20 KB the cloud map and the reciprocals take.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace ShadowTransit {
const char* NAME = "Shadow Transit";
const char* const KNOB_LABELS[4] = {"Sun", "Tilt", "Methane", "Unrest"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NLAT = 96;   // cloud map rows, pole to pole
constexpr int NLON = 128;  // cloud map columns round the planet
constexpr int RE8 = 226;   // the equatorial radius in eighths of an LED at the middle of the drift
constexpr int NCLS = 8;
constexpr int NMOON = 4;
constexpr int HRATE = 720;  // Jupiter milliseconds a real millisecond
constexpr int EXAG = 12;    // the winds against the spin, sped up
constexpr int NRCP = 2112;
constexpr int KROT = 30773;

// knobs, opening where the Lab opens them
float sunK = 0.0f;
float tiltK = 2.0f;
float methK = 0.0f;
float unrestK = 0.06f;

static int16_t SIN[1024];
static int16_t ZT[1024];
static int16_t ASN[2049];
static int16_t ATN[1026];
static int16_t SM[257];
static uint8_t MTC[256 * 3];
static uint8_t RVR[NCLS * 64 * 3];
static uint8_t RMR[NCLS * 64];
static int16_t SHV[1025], SHM[1025], LBM[1025];
static int16_t SHD[257];
static int32_t* RCP = nullptr;  // from PFMem
static uint8_t* TEX = nullptr;  // the cloud map, from PFMem
static bool tabled = false;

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
  int64_t x = 1;
  while (x * x <= n && x < 46341) x <<= 1;
  int64_t lo = x >> 1;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return (int)lo;
}

static int sinA(int a8) {
  const int i = (a8 >> 8) & 1023;
  const int f = a8 & 255;
  const int s0 = SIN[i];
  const int s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
static int cosA(int a8) { return sinA(a8 + 65536); }

// the angle of (x, y) in 1/65536 of a turn
static int atan2q(int y, int x) {
  const int ax = x < 0 ? -x : x;
  const int ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  int a;
  if (ay <= ax) {
    const int r = (ay * RCP[(ax >> 3) + 1]) >> 11;
    const int q = r >> 6;
    a = ATN[q] + (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  } else {
    const int r = (ax * RCP[(ay >> 3) + 1]) >> 11;
    const int q = r >> 6;
    a = 16384 - ATN[q] - (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

// the colour classes of the latitudes
constexpr int POLAR = 0, TEMP = 1, NEB = 2, EZ = 3, SEB = 4, GRS = 5, STB = 6, PEARL = 7;

// bands north to south: top and bottom latitude in tenths of a degree, base level, class, texture strength
static const int BANDS[] = {
  900, 540, 105, POLAR, 46,
  540, 470, 140, TEMP, 30,
  470, 420, 168, TEMP, 20,
  420, 380, 96, TEMP, 30,
  380, 310, 190, TEMP, 18,
  310, 245, 104, TEMP, 30,
  245, 185, 200, TEMP, 14,
  185, 80, 70, NEB, 40,
  80, 0, 206, EZ, 16,
  0, -70, 214, EZ, 14,
  -70, -105, 94, SEB, 36,
  -105, -135, 142, SEB, 36,
  -135, -175, 84, SEB, 40,
  -175, -265, 206, GRS, 14,
  -265, -330, 108, STB, 30,
  -330, -385, 194, STB, 16,
  -385, -430, 120, PEARL, 24,
  -430, -520, 150, TEMP, 26,
  -520, -900, 105, POLAR, 46,
};
constexpr int NBANDS = (int)(sizeof(BANDS) / sizeof(BANDS[0]));
// winds by latitude band, m/s eastward against the spin: top latitude (tenths) and speed
static const int WINDS[] = {
  900, 0, 540, 15, 470, -10, 420, 25, 380, -15, 310, 40, 260, 150, 215, -25, 185, 15, 100, 105,
  0, 70, -70, 25, -150, -3, -300, 30, -370, -15, -450, 20, -520, 0,
};
constexpr int NWINDS = (int)(sizeof(WINDS) / sizeof(WINDS[0]));

// colour ramps, visible: knots of level and r, g, b per class
static const int RV0[] = {0, 40, 44, 58, 100, 92, 96, 112, 170, 150, 150, 160, 255, 205, 205, 210};
static const int RV1[] = {0, 70, 48, 34, 90, 130, 95, 68, 170, 205, 180, 140, 255, 240, 228, 200};
static const int RV2[] = {0, 60, 30, 22, 70, 120, 64, 40, 140, 175, 120, 80, 200, 225, 200, 165, 255, 245, 238, 222};
static const int RV3[] = {0, 50, 62, 86, 90, 110, 120, 135, 170, 220, 190, 140, 215, 242, 230, 200, 255, 250, 246, 232};
static const int RV4[] = {0, 60, 34, 24, 85, 130, 82, 55, 150, 190, 150, 110, 210, 235, 220, 190, 255, 245, 238, 220};
static const int RV5[] = {0, 70, 44, 30, 110, 150, 110, 80, 175, 238, 226, 200, 205, 240, 215, 180, 235, 228, 140, 90, 255, 215, 95, 60};
static const int RV6[] = {0, 66, 44, 32, 110, 140, 105, 78, 190, 232, 220, 196, 255, 230, 150, 105};
static const int RV7[] = {0, 60, 52, 48, 120, 150, 135, 120, 200, 225, 220, 210, 255, 252, 252, 250};
static const int* const RV[NCLS] = {RV0, RV1, RV2, RV3, RV4, RV5, RV6, RV7};
static const int RVN[NCLS] = {16, 16, 20, 20, 20, 24, 16, 16};
// methane band: knots of level and brightness per class
static const int RM0[] = {0, 110, 255, 170};
static const int RM1[] = {0, 18, 255, 70};
static const int RM2[] = {0, 10, 255, 55};
static const int RM3[] = {0, 30, 255, 105};
static const int RM4[] = {0, 12, 255, 55};
static const int RM5[] = {0, 15, 175, 60, 205, 120, 255, 250};
static const int RM6[] = {0, 15, 190, 65, 255, 160};
static const int RM7[] = {0, 25, 255, 110};
static const int* const RM[NCLS] = {RM0, RM1, RM2, RM3, RM4, RM5, RM6, RM7};
static const int RMN[NCLS] = {4, 4, 4, 4, 4, 8, 6, 4};

static int knot(const int* arr, int len, int stride, int v, int c) {
  int k = 0;
  while (k + stride < len && arr[k + stride] <= v) k += stride;
  if (k + stride >= len) return arr[k + c];
  const int v0 = arr[k];
  const int v1 = arr[k + stride];
  return arr[k + c] + (((arr[k + stride + c] - arr[k + c]) * (v - v0)) / (v1 - v0));
}
// the methane picture's colour by its level
static const int MTK[] = {0, 0, 0, 0, 60, 28, 32, 72, 120, 86, 96, 150, 185, 178, 184, 226, 255, 255, 252, 255};

// unrest per class: gain (Q8) and shift at -1, then at +1
static const int UNR[] = {
  200, 12, 300, -16,
  130, 42, 430, -42,
  140, 62, 480, -64,
  130, 22, 520, -64,
  48, 150, 500, -72,
  256, 0, 290, -12,
  150, 42, 440, -42,
  200, 16, 360, -18,
};

// the spacecraft's drift: Sun, tilt, roll, exposure and size; then the weather per class
static const uint32_t DK[5] = {12937u, 8659u, 17318u, 26188u, 9502u};
static const int DA[5] = {7000, 5120, 9600, 24, 128};
static const int DPH[5] = {768, 0, 0, 0, 0};
static const uint32_t WKK[NCLS] = {34637u, 30246u, 25873u, 17896u, 13094u, 8874u, 8556u, 12707u};
static const int LONG[] = {1, 20, 1, 30, 2, 26, 3, 18, 1, 40, 1, 0, 1, 36, 2, 20};
static const int WA[NCLS] = {21, 36, 45, 30, 48, 12, 39, 27};

// the moons: orbit radius (Q10 of Jupiter's radius), turns per Jupiter ms (Q32, Q8), radius x3 (Q14), penumbra half-width (Q14), colour
static const int MA[NMOON] = {6047, 9622, 15350, 27003};
static const int MK[NMOON] = {7193, 3583, 1779, 763};
static const int MR[NMOON] = {1253, 1077, 1809, 1657};
static const int MP[NMOON] = {214, 367, 612, 1111};
static const int MC[NMOON * 3] = {240, 208, 110, 232, 226, 214, 176, 164, 150, 118, 106, 96};

static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < 1024; i++) ZT[i] = (int16_t)isqrt((2047 - 2 * i) * 131072);
  for (int j = 0; j <= 2048; j++) {
    const int s = j * 16 - 16384;
    int lo = -65536;
    int hi = 65536;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sinA(m) <= s) lo = m;
      else hi = m;
    }
    int r = (((lo + 65536) * 768) >> 12) - 128;
    if (r < 0) r = 0;
    if (r > (NLAT - 1) * 256) r = (NLAT - 1) * 256;
    ASN[j] = (int16_t)r;
  }
  for (int q = 0; q <= 1025; q++) {
    int lo = 0;
    int hi = 32768;
    while (hi - lo > 1) {
      const int m = (lo + hi) >> 1;
      if (sinA(m) * 1024 <= q * cosA(m)) lo = m;
      else hi = m;
    }
    ATN[q] = (int16_t)(lo >> 2);
  }
  for (int i = 0; i <= 256; i++) SM[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int i = 0; i < 256; i++)
    for (int ch = 0; ch < 3; ch++) MTC[i * 3 + ch] = (uint8_t)knot(MTK, 20, 4, i, ch + 1);
  for (int c = 0; c < NCLS; c++)
    for (int i = 0; i < 64; i++) {
      const int v = i * 4 + 2;
      for (int ch = 0; ch < 3; ch++) RVR[(c * 64 + i) * 3 + ch] = (uint8_t)knot(RV[c], RVN[c], 4, v, ch + 1);
      RMR[c * 64 + i] = (uint8_t)knot(RM[c], RMN[c], 2, v, 1);
    }
  for (int i = 0; i <= 1024; i++) {
    const int mu = i;
    const int sq = isqrt(mu * 1024);
    SHV[i] = (int16_t)((((mu * 230 + ((mu * mu) >> 10) * 26) >> 10) * 255) >> 8);
    SHM[i] = (int16_t)((sq * 255) >> 10);
  }
  for (int i = 0; i <= 1024; i++) {
    const int s2 = isqrt((i > 16 ? i : 16) * 1024);
    const int s4 = isqrt(s2 * 1024);
    const int pr = (s2 * s4) >> 10;
    const int v = (192 * 1024) / pr;
    LBM[i] = (int16_t)(v > 666 ? 666 : v < 192 ? 192 : v);
  }
  for (int i = 0; i <= 256; i++) SHD[i] = (int16_t)(256 - SM[i]);
  tabled = true;
}

// a smooth lattice noise round the planet: column cell cc (divides 128), row cell cr
static int vn(int c, int r, int cc, int cr, int s) {
  const int nc = NLON / cc;
  const int gc = c / cc;
  const int fc = ((c - gc * cc) * 256) / cc;
  const int gr = r / cr;
  const int fr = ((r - gr * cr) * 256) / cr;
  const int c1 = (gc + 1) % nc;
  const int a = (int)(hashv(gc, gr, s) & 255u);
  const int b = (int)(hashv(c1, gr, s) & 255u);
  const int d = (int)(hashv(gc, gr + 1, s) & 255u);
  const int e = (int)(hashv(c1, gr + 1, s) & 255u);
  const int wc = SM[fc];
  const int wr = SM[fr];
  const int top = a + (((b - a) * wc) >> 8);
  const int bot = d + (((e - d) * wc) >> 8);
  return top + (((bot - top) * wr) >> 8);
}
// a soft oval in columns and tenths of a degree: 0 at the middle, 256 at its edge
static int oval(int dc8, int dl, int ac8, int al) {
  return (dc8 * dc8) / ((ac8 * ac8) >> 8) + (dl * dl * 256) / (al * al);
}
static int wrapc(int d) { return (((d + 64 * 256) % (128 * 256)) + 128 * 256) % (128 * 256) - 64 * 256; }

// state
static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u, t0 = 0u;
static int seedv = 0;
static int k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static uint8_t cls[NLAT];
static int16_t rmean[NLAT];
static int32_t krow[NLAT];
static uint32_t acc[NLAT];
static int32_t offr[NLAT];
static uint32_t mth[NMOON];
static int wD[NCLS];
// per frame, from update
static int re8 = RE8, ex = 256;
static int cb = 16384, sb = 0, sx = 16384, sy = 0, cr = 16384, sr = 0, invb = 16384;
static const int cx8 = 256, cy8 = 512;
static int m8 = 0;
static uint8_t ramp[NCLS * 64 * 3];
static int gainc[NCLS], shiftc[NCLS];
static int mU[NMOON], mV[NMOON], mD[NMOON], mvis[NMOON];
static int shOn[NMOON], shE[NMOON], shU2[NMOON], shP2[NMOON], shInv[NMOON];
static int shX0[NMOON], shX1[NMOON], shY0[NMOON], shY1[NMOON];
static int e1x = 0, e1y = 16384, ssx = 0, ssy = 0, ssz = 16384;

static int bandOf(int l10) {
  int k = 0;
  while (k + 5 < NBANDS && BANDS[k + 1] >= l10) k += 5;
  return k;
}
// the base level at a latitude (tenths), blended across 1.9 degrees at band edges
static int baseAt(int l) {
  const int k = bandOf(l);
  int base = BANDS[k + 2];
  const int bot = BANDS[k + 1];
  const int top = BANDS[k];
  if (l - bot < 19 && k + 5 < NBANDS) base += ((BANDS[k + 7] - base) * (((19 - (l - bot)) * 128) / 19)) >> 8;
  if (top - l < 19 && k >= 5) base += ((BANDS[k - 3] - base) * (((19 - (top - l)) * 128) / 19)) >> 8;
  return base;
}

static void buildTexture() {
  const int s = seedv;
  int lat[NLAT];
  for (int r = 0; r < NLAT; r++) lat[r] = (r * 1875 + 937) / 100 - 900;
  for (int r = 0; r < NLAT; r++) cls[r] = (uint8_t)BANDS[bandOf(lat[r]) + 3];
  const int grsC = (int)(hashv(1, 1, s) & 127u) * 256;
  const int baC = (int)(hashv(1, 2, s) & 127u) * 256;
  for (int r = 0; r < NLAT; r++) {
    const int l = lat[r];
    const int k = bandOf(l);
    const int amp = BANDS[k + 4];
    const int cl = BANDS[k + 3];
    int sum = 0;
    for (int c = 0; c < NLON; c++) {
      const int lw = l + (((vn(c, r, 16, 6, s + 31) - 128) * 30) >> 7) + (((vn(c, r, 4, 2, s + 32) - 128) * 12) >> 7);
      const int lk = LONG[cl * 2];
      const int base = baseAt(lw) + ((SIN[(c * lk * 8 + (int)(hashv(k, 7, s) & 1023u)) & 1023] * LONG[cl * 2 + 1]) >> 14);
      int v;
      if (cl == POLAR) {
        v = base + (((vn(c, r, 8, 2, s + 11) - 128) * amp) >> 7) + (((vn(c, r, 4, 1, s + 12) - 128) * amp) >> 8);
      } else {
        v = base + (((vn(c, r, 16, 2, s + 13) - 128) * amp * 3) >> 8) + (((vn(c, r, 8, 1, s + 14) - 128) * amp) >> 7) + (((vn(c, r, 4, 1, s + 15) - 128) * amp) >> 7);
      }
      const int c8 = c * 256;
      // the Red Spot and its pale hollow
      if (l < -140 && l > -300) {
        const int q = oval(wrapc(c8 - grsC), l + 222, 921, 58);
        if (q < 256) v = 222 + ((32 * (256 - q)) >> 8);
        else if (q < 520) {
          const int w = q < 330 ? 256 : ((520 - q) * 256) / 190;
          const int hv = 188;
          if (v < hv) v += ((hv - v) * w) >> 8;
        }
        const int dw = wrapc(grsC - c8);
        if (l > -180 && l < -70 && dw > 0 && dw < 30 * 256) {
          const int fade = 256 - dw / 30;
          v += ((vn(c, r, 4, 1, s + 21) - 128) * fade) >> 7;
        }
      }
      // Oval BA
      if (l < -290 && l > -370) {
        const int q = oval(wrapc(c8 - baC), l + 330, 435, 22);
        if (q < 256) v = 214 + ((18 * (256 - q)) >> 8);
        else if (q < 400) v += ((188 - v) * ((400 - q) * 256 / 144)) >> 9;
      }
      // the string of pearls
      if (l < -385 && l > -425) {
        for (int p = 0; p < 8; p++) {
          const int pc = ((p * 16 + (int)(hashv(p, 3, s) & 3u)) * 256 + (int)(hashv(1, 3, s) & 4095u)) % (128 * 256);
          const int q = oval(wrapc(c8 - pc), l + 405, 256, 13);
          if (q < 256) v += ((250 - v) * (256 - q)) >> 8;
        }
      }
      // barges
      if (l > 140 && l < 190) {
        for (int p = 0; p < 4; p++) {
          const int pc = (int)(hashv(p, 4, s) & 32767u) % (128 * 256);
          const int q = oval(wrapc(c8 - pc), l - 165, 2 * 256, 15);
          if (q < 256) v -= ((v - 22) * (256 - q)) >> 8;
        }
      }
      // white rifts
      if (l > 95 && l < 170) {
        for (int p = 0; p < 3; p++) {
          const int pc = (int)(hashv(p, 5, s) & 32767u) % (128 * 256);
          const int q = oval(wrapc(c8 - pc) + (l - 130) * 40, l - 130, 6 * 256, 11);
          if (q < 256) v += ((200 - v) * (256 - q)) >> 8;
        }
      }
      // festoons and their hot spots
      if (l > -20 && l < 100) {
        for (int p = 0; p < 11; p++) {
          const int pc = (p * 128 * 256) / 11 + (int)(hashv(p, 6, s) & 1023u);
          const int down = 90 - l;
          const int fc = pc - down * 20 - ((down * down) >> 4);
          const int d = wrapc(c8 - fc);
          const int wd = 300 + down * 2;
          if (d > -3 * wd && d < 3 * wd) {
            const int ad = d < 0 ? -d : d;
            const int w = ad < wd ? 256 - (ad * ad) / ((wd * wd) >> 8) : 0;
            const int fade = down < 0 ? 256 + down * 12 : 256 - (down * 256) / 115;
            if (w > 0 && fade > 0) v -= (((150 * w) >> 8) * fade) >> 8;
          }
          const int q = oval(wrapc(c8 - pc), l - 75, 2 * 256, 13);
          if (q < 256) v -= (150 * (256 - q)) >> 8;
        }
      }
      // the ribbon
      if (l > 205 && l < 290) {
        const int lc = 245 + ((SIN[(c * 7 * 8 + (s & 1023)) & 1023] * 12) >> 14);
        const int dl = l - lc;
        const int adl = dl < 0 ? -dl : dl;
        if (adl < 10) v -= (80 * (10 - adl)) / 10;
      }
      if (v < 0) v = 0;
      if (v > 255) v = 255;
      TEX[r * NLON + c] = (uint8_t)v;
      sum += v;
    }
    rmean[r] = (int16_t)(sum / NLON);
  }
  for (int r = 0; r < NLAT; r++) {
    const int l = lat[r];
    int k = 0;
    while (k + 2 < NWINDS && WINDS[k + 2] >= l) k += 2;
    const int u = WINDS[k + 1];
    const int a8 = (l * 262144) / 3600;
    int cl = cosA(a8);
    if (cl < 2000) cl = 2000;
    const int dk = (u * EXAG * KROT) / 12600;
    krow[r] = KROT + (int)(((int64_t)dk * 16384) / cl);
  }
}

void setup() {
  buildTables();
  if (!TEX) TEX = (uint8_t*)PFMem::alloc((size_t)NLAT * NLON + (size_t)NRCP * 4);
  if (!TEX) return;
  RCP = (int32_t*)(TEX + NLAT * NLON);
  RCP[0] = 0;
  for (int i = 1; i < NRCP; i++) RCP[i] = 16777216 / i;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  buildTexture();
  const int grsC = (int)(hashv(1, 1, seedv) & 127u) * 256;
  const uint32_t rot0 = (uint32_t)((-5097 - grsC * 2) & 65535) * 65536u + (rnd() & 4095u);
  for (int r = 0; r < NLAT; r++) acc[r] = rot0;
  mth[0] = 53687091u;
  mth[1] = 107374182u;
  mth[2] = rnd();
  mth[3] = rnd();
  tms = 20000u + (rnd() & 8191u);
  tr = 0u;
  t0 = 0u;
  first = true;
  k1s = k2s = k3s = k4s = 0;
  re8 = RE8;
  ex = 256;
  for (int c = 0; c < NCLS; c++) wD[c] = 0;
  for (int m = 0; m < NMOON; m++) mU[m] = mV[m] = mD[m] = mvis[m] = shOn[m] = 0;
  built = true;
}

static int wv(int j, uint32_t dt0) {
  return (SIN[(((DK[j] * dt0) >> 20) + DPH[j]) & 1023] * DA[j]) >> 14;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sunK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &tiltK, -60.0f, 60.0f, 120.0f / 48.0f);
  PFParams::apply(input, 2, &methK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &unrestK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!built || !TEX) return;
  const float k1 = sunK < 0.0f ? 0.0f : sunK > 1.0f ? 1.0f : sunK;
  const float k2 = tiltK < -60.0f ? -60.0f : tiltK > 60.0f ? 60.0f : tiltK;
  const float k3 = methK < 0.0f ? 0.0f : methK > 1.0f ? 1.0f : methK;
  const float k4 = unrestK < -1.0f ? -1.0f : unrestK > 1.0f ? 1.0f : unrestK;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 64.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    t0 = t;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  // the spacecraft drifts, and the belts darken and fade
  const uint32_t dt0 = t - t0;
  const int dS = wv(0, dt0) + DA[0];
  const int dT = wv(1, dt0);
  const int dR = wv(2, dt0);
  for (int c = 0; c < NCLS; c++) wD[c] = (SIN[(((WKK[c] * dt0) >> 20) + c * 131) & 1023] * WA[c]) >> 10;
  // the Sun
  int aS = 8738 + ((k1s * 93207) >> 12) + dS;
  if (aS < 2200) aS = 2200;
  if (aS > 109000) aS = 109000;
  sx = cosA(aS);
  sy = sinA(aS);
  e1x = -sy;
  e1y = sx;
  // your latitude above the equator
  int aT = ((k2s * 728) >> 6) + dT;
  if (aT > 51000) aT = 51000;
  if (aT < -51000) aT = -51000;
  cb = cosA(aT);
  sb = sinA(aT);
  const int c2 = (cb * cb) >> 14;
  invb = (16384 * 16384) / (16384 - ((c2 * 1063) >> 14));
  cr = cosA(dR);
  sr = sinA(dR);
  ex = 256 + wv(3, dt0);
  re8 = RE8 + (wv(4, dt0) >> 4);
  ssx = sy;
  ssy = -((sx * sb) >> 14);
  ssz = (sx * cb) >> 14;
  m8 = k3s >> 4;
  const int u = k4s;
  for (int c = 0; c < NCLS; c++) {
    const int j = c * 4 + (u < 0 ? 0 : 2);
    const int au = u < 0 ? -u : u;
    gainc[c] = 256 + (((UNR[j] - 256) * au) >> 12);
    shiftc[c] = ((UNR[j + 1] * au) >> 12) + (wD[c] >> 4);
  }
  for (int i = 0; i < NCLS * 64; i++) {
    const int lm = RMR[i];
    for (int ch = 0; ch < 3; ch++) {
      const int vv = RVR[i * 3 + ch];
      const int mm = MTC[lm * 3 + ch];
      ramp[i * 3 + ch] = (uint8_t)((vv * (256 - m8) + mm * m8) >> 8);
    }
  }
  // the clock: each row turns with the spin and its wind, each moon on its orbit
  const int jms = ms * HRATE;
  for (int r = 0; r < NLAT; r++) {
    const int k = krow[r];
    acc[r] += (uint32_t)(jms * (k >> 8) + ((jms * (k & 255)) >> 8));
    offr[r] = (int)(acc[r] >> 16);
  }
  for (int m = 0; m < NMOON; m++) {
    const int k = MK[m];
    mth[m] += (uint32_t)(jms * (k >> 8) + ((jms * (k & 255)) >> 8));
    const int th = (int)(mth[m] >> 14);
    const int mx = (MA[m] * cosA(th)) >> 14;
    const int my = (MA[m] * sinA(th)) >> 14;
    mU[m] = my * 16;
    mV[m] = -((mx * sb) >> 14) * 16;
    mD[m] = (mx * cb) >> 14;
    const int ms2 = (mx * sx + my * sy) >> 14;
    const int mp = (mx * e1x + my * e1y) >> 14;
    const int amp = mp < 0 ? -mp : mp;
    int lit = 256;
    if (ms2 < 0) {
      const int edge = (MR[m] >> 4) + 16;
      if (amp < 1024 - edge) lit = 0;
      else if (amp < 1024 + edge) lit = ((amp - (1024 - edge)) * 256) / (2 * edge);
    }
    mvis[m] = lit;
    shOn[m] = 0;
    if (ms2 > 0 && amp < 1024 + (MP[m] >> 4) + (MR[m] >> 4) + 16) {
      shOn[m] = 1;
      shE[m] = mp * 16;
      const int ru = MR[m] - MP[m];
      const int rp = MR[m] + MP[m];
      shU2[m] = ru > 0 ? ru * ru : 0;
      shP2[m] = rp * rp;
      shInv[m] = 16777216 / ((shP2[m] - shU2[m]) >> 8);
      const int pe = mp * 16;
      const int ape = pe < 0 ? -pe : pe;
      const int ps = ape < 16384 ? isqrt(268435456 - pe * pe) : 0;
      const int px = (pe * e1x + ps * sx) >> 14;
      const int py = (pe * e1y + ps * sy) >> 14;
      const int su = py;
      const int sv = -((px * sb) >> 14);
      const int dx8 = (((su * cr - sv * sr) >> 14) * re8) >> 14;
      const int dy8 = (((su * sr + sv * cr) >> 14) * re8) >> 14;
      const int exs = cx8 + dx8;
      const int eys = cy8 - dy8;
      const int mu0 = ps;
      int half = ((rp * re8) >> 14) * 3;
      if (mu0 < 8000) half = ((half * 16384) / (mu0 < 2000 ? 2000 : mu0)) >> 1;
      half += 24;
      shX0[m] = (exs - half) >> 3;
      shX1[m] = (exs + half) >> 3;
      shY0[m] = (eys - half) >> 3;
      shY1[m] = (eys + half) >> 3;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !TEX) {
    PFCanvas::present();
    return;
  }
  // the moons anywhere near, and a box round each on the panel
  int nearm[NMOON];
  int bx0[NMOON], bx1[NMOON], by0[NMOON], by1[NMOON];
  int nn = 0;
  for (int m = 0; m < NMOON; m++) {
    const int mu = mU[m];
    const int mv = mV[m];
    if (mu > -22000 && mu < 22000 && mv > -40000 && mv < 40000 && mvis[m] > 0) {
      nearm[nn++] = m;
      const int ex8 = cx8 + ((((mu * cr - mv * sr) >> 14) * re8) >> 14);
      const int ey8 = cy8 - ((((mu * sr + mv * cr) >> 14) * re8) >> 14);
      const int h8 = (((MR[m] + 282) * re8) >> 14) + 12;
      bx0[m] = (ex8 - h8) >> 3;
      bx1[m] = (ex8 + h8) >> 3;
      by0[m] = (ey8 - h8) >> 3;
      by1[m] = (ey8 + h8) >> 3;
    }
  }
  // the disc reaches no farther than its soft edge and a LED more
  const int rb8 = ((re8 * 1042) >> 10) + 8;
  const int step = (8 * 64 * 16384) / re8;
  const int du = (step * cr) >> 14;
  const int dv = -((step * sr) >> 14);
  for (int y = 0; y < H; y++) {
    const int dyc = y * 8 + 4 - cy8;
    int lo = W;
    int hi = -1;
    if (dyc > -rb8 && dyc < rb8) {
      const int hw = isqrt(rb8 * rb8 - dyc * dyc);
      lo = ((cx8 - hw) >> 3) - 1;
      hi = ((cx8 + hw) >> 3) + 1;
    }
    int mRow = 0;
    for (int n = 0; n < nn; n++) {
      const int m = nearm[n];
      if (y < by0[m] || y > by1[m]) continue;
      mRow |= 1 << m;
      if (bx0[m] < lo) lo = bx0[m];
      if (bx1[m] > hi) hi = bx1[m];
    }
    if (lo < 0) lo = 0;
    if (hi > W - 1) hi = W - 1;
    if (hi < lo) continue;
    const int dy8 = -dyc;
    const int dx80 = 4 - cx8;
    int U = (((dx80 * cr + dy8 * sr) >> 8) * 16384) / re8 + lo * du;
    int V = (((-dx80 * sr + dy8 * cr) >> 8) * 16384) / re8 + lo * dv;
    int shRow = 0;
    for (int m = 0; m < NMOON; m++)
      if (shOn[m] && y >= shY0[m] && y <= shY1[m]) shRow |= 1 << m;
    for (int x = lo; x <= hi; x++, U += du, V += dv) {
      const int u = U >> 6;
      const int v0 = V >> 6;
      const int v = (v0 * invb) >> 14;
      const int ri = u > 20000 || u < -20000 || v > 20000 || v < -20000 ? 2048 : (u * u + v * v) >> 18;
      int r = 0, g = 0, b = 0;
      int planet = 0;
      if (ri < 1060) {
        planet = ri < 990 ? 256 : ((1060 - ri) * 256) / 70;
        const int z = ri < 1024 ? ZT[ri] : 0;
        const int px = (z * cb - v * sb) >> 14;
        const int pz = (v * cb + z * sb) >> 14;
        const int mu0 = (px * sx + u * sy) >> 14;
        if (mu0 > 0) {
          const int pzc = pz < -16384 ? -16384 : pz > 16384 ? 16384 : pz;
          const int lq = ASN[(pzc + 16384) >> 4];
          const int lon = atan2q(u, px);
          const int r0 = lq >> 8;
          const int fr = lq & 255;
          const int r1 = r0 + 1 < NLAT ? r0 + 1 : r0;
          const int la = (lon - offr[r0]) & 65535;
          const int lb = (lon - offr[r1]) & 65535;
          const int ca = la >> 9, fa = (la >> 1) & 255;
          const int cbb = lb >> 9, fb = (lb >> 1) & 255;
          const int ta0 = TEX[r0 * NLON + ca], ta1 = TEX[r0 * NLON + ((ca + 1) & 127)];
          const int tb0 = TEX[r1 * NLON + cbb], tb1 = TEX[r1 * NLON + ((cbb + 1) & 127)];
          const int va = ta0 + (((ta1 - ta0) * fa) >> 8);
          const int vb = tb0 + (((tb1 - tb0) * fb) >> 8);
          int tv = va + (((vb - va) * fr) >> 8);
          const int rn = fr < 128 ? r0 : r1;
          const int cl = cls[rn];
          const int mean = rmean[rn];
          tv = mean + (((tv - mean) * gainc[cl]) >> 8) + shiftc[cl];
          tv = tv < 0 ? 0 : tv > 255 ? 255 : tv;
          const int mi = mu0 >= 16384 ? 1024 : mu0 >> 4;
          const int shade = (SHV[mi] * (256 - m8) + ((SHM[mi] * LBM[z >> 4]) >> 8) * m8) >> 8;
          int f = (((shade * planet) >> 8) * ex) >> 8;
          if (shRow) {
            for (int m = 0; m < NMOON; m++) {
              if (!(shRow & (1 << m)) || x < shX0[m] || x > shX1[m]) continue;
              const int pe = (px * e1x + u * e1y) >> 14;
              const int dx = pe - shE[m];
              const int d2 = dx * dx + pz * pz;
              if (d2 >= shP2[m]) continue;
              int q = d2 <= shU2[m] ? 0 : (((d2 - shU2[m]) >> 8) * shInv[m]) >> 16;
              if (q > 256) q = 256;
              f = (f * (256 - SHD[q])) >> 8;
            }
          }
          const int ri3 = (cl * 64 + (tv >> 2)) * 3;
          r = (ramp[ri3] * f) >> 8;
          g = (ramp[ri3 + 1] * f) >> 8;
          b = (ramp[ri3 + 2] * f) >> 8;
        }
      }
      // the moons
      for (int n = 0; mRow && n < nn; n++) {
        const int m = nearm[n];
        if (!(mRow & (1 << m))) continue;
        const int dxm = u - mU[m];
        const int dym = v0 - mV[m];
        const int rr = MR[m];
        if (dxm <= -rr - 600 || dxm >= rr + 600 || dym <= -rr - 600 || dym >= rr + 600) continue;
        if (mD[m] < 0 && planet >= 256) continue;
        const int d2 = dxm * dxm + dym * dym;
        const int rpad = rr + 282;
        if (d2 >= rpad * rpad) continue;
        const int dd = isqrt(d2);
        int cov = ((rr + 282 - dd) * 256) / 565;
        cov = cov > 256 ? 256 : cov;
        if (mD[m] < 0) cov = (cov * (256 - planet)) >> 8;
        if (cov <= 0) continue;
        const int nx = (dxm * 256) / rr;
        const int ny = (dym * 256) / rr;
        int n2 = 65536 - nx * nx - ny * ny;
        if (n2 < 0) n2 = 0;
        const int nz = isqrt(n2);
        int mu0 = (nx * ssx + ny * ssy + nz * ssz) >> 14;
        if (mu0 < 0) mu0 = 0;
        const int lit = (mu0 * mvis[m]) >> 8;
        const int al = (lit * 230 + 26 * 256) >> 8;
        const int k = (al * ex) >> 8;
        int mr = (MC[m * 3] * k) >> 8, mg = (MC[m * 3 + 1] * k) >> 8, mb = (MC[m * 3 + 2] * k) >> 8;
        if (m8 > 0) {
          const int lum = (mr * 77 + mg * 150 + mb * 29) >> 8;
          const int li = (lum > 255 ? 255 : lum) * 3;
          mr += ((MTC[li] - mr) * m8) >> 8;
          mg += ((MTC[li + 1] - mg) * m8) >> 8;
          mb += ((MTC[li + 2] - mb) * m8) >> 8;
        }
        r += ((mr - r) * cov) >> 8;
        g += ((mg - g) * cov) >> 8;
        b += ((mb - b) * cov) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r), (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g), (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace ShadowTransit
