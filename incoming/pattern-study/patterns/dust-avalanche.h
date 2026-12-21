// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dust Avalanche
// Author:  patternflow-lab
// Lineage: original, pattern round 463; the debris disk of Beta Pictoris that Bradford Smith and Richard Terrile imaged behind a coronagraph (1984), the dust avalanches Grigorieva, Artymowicz and Thebault modelled in it (2007), and the needles an eccentric parent ring throws, after Eve Lee and Eugene Chiang (2016), from memory
// Twin:    incoming/pattern-study/patterns/dust-avalanche.js (the JavaScript is the source of truth)
//
// The device's copy of Dust Avalanche, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. Every other step moves each live small grain two steps at once: its
// conic is closed, r0 / r is 1 - b (1 - cos theta), so the move reads one
// cosine and turns theta by the circular rate times the square of that, with
// no division. A grain running out through the ring may break more loose,
// once. The ring bodies and the large fragments need no step; their mean
// anomaly is a start plus a fixed turn times the step count, and the eccentric
// orbit comes from a table of the ring's shape, built again only when the
// Eccentricity moves. A frame lays the light of the ring and the fragments, by
// distance from the star and the angle it is sent on through, on a 32 x 64
// grid of 2 x 2-LED cells as soft spots, and each small grain's on the LEDs
// as a spot two LEDs wide, with its share on the grid for the colour; each
// LED outside the mask reads four cells and its own spots, goes through one
// tone table and takes its cell's mix of pearl and cooler white, or the mix of
// the cell's grains alone where they outshine the rest. The grains (46 KB),
// the ring and its fragments (18 KB), the radius tables (58 KB), the shape
// table (24 KB), the ramp (12 KB), the grids (28 KB) and the light on the LEDs
// (32 KB) are allocated once in setup(), which also builds every table; the
// first update runs forty-five seconds of the disk. No libm call runs, and
// nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DustAvalanche {
const char* NAME = "Dust Avalanche";
const char* const KNOB_LABELS[4] = {"Tilt", "Blowout", "Eccentricity", "Stir"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t CX8 = 8064;  // the star, at LED 31.5, 63.5, in 256ths of an LED
constexpr int32_t CY8 = 16256;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 2700;    // steps run before the first frame, 45 seconds
constexpr int NB = 960;          // bodies of the ring, sharing its forced eccentricity
constexpr int NC = 256;          // large fragments of the latest break-ups, shearing round the ring
constexpr int NS = 2048;         // small grains the starlight pushes out
constexpr int NR = 1281;         // radius tables, in eighths of an LED, out to 160 LEDs
constexpr int NQ = 12288;        // r0 / r up to 3, in Q12
constexpr int GW = 32;           // the light is gathered on a grid of 2x2-LED cells
constexpr int GH = 64;
constexpr int32_t MASK = 30;     // the coronagraph's mask, its radius squared in LEDs, 5.5 LEDs
// steps a small grain lasts before it is ground finer than light can see: 30 seconds bound, 40 flying off
constexpr int32_t LIFE_BOUND = 1800;
constexpr int32_t LIFE_FREE = 2400;

float tiltK = 0.0f, blowK = 2.0f, eccK = 0.0f, stirK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t PH[513];
static uint8_t TONE[4096];
static int16_t CXI[W];
static int16_t CXF[W];
static int16_t CYI[H];
static int16_t CYF[H];

static uint32_t* OM = nullptr;   // how far a circular orbit turns in a step, by radius
static int32_t* IR2 = nullptr;   // 1 / r^2, 65536 at 6 LEDs
static int32_t* RQ = nullptr;    // 2^24 / q
static uint8_t* PAL = nullptr;   // 16 mixes x 256 levels x RGB
static int32_t* ORF = nullptr;   // the ring's shape: radius over semi-major axis by mean anomaly
static int16_t* OAT = nullptr;   // and the angle from the nearest point

// the ring
static uint16_t* BK = nullptr;
static uint32_t* BTH = nullptr;
static uint32_t* BOM = nullptr;
static int16_t* BIN = nullptr;
static uint16_t* BND = nullptr;
// the large fragments
static uint16_t* CK = nullptr;
static uint32_t* CTH = nullptr;
static uint32_t* COM = nullptr;
static int16_t* CIN = nullptr;
static uint16_t* CND = nullptr;
static int32_t* CBORN = nullptr;
// the small grains
static int16_t* GK = nullptr;
static uint32_t* GPH = nullptr;
static uint32_t* GTH = nullptr;
static int16_t* GS = nullptr;
static int16_t* GIF = nullptr;
static int16_t* GF = nullptr;
static int16_t* GZ = nullptr;
static int32_t* GAGE = nullptr;
static uint8_t* GGEN = nullptr;
// the light of the ring and the fragments on the grid, and the share the small grains send bluer
static int32_t* LT = nullptr;
static int32_t* LS = nullptr;
static int32_t* LM = nullptr;  // the small grains' light on the grid, for the mix only
static int32_t* LF = nullptr;  // the small grains' light on the LEDs themselves
static uint8_t* MC = nullptr;  // each cell's mix of the two ramps, 0 to 15
static uint8_t* MG = nullptr;  // and the mix of its small grains alone
static int32_t RLO[GH];  // the first and last cell of each grid row with any light
static int32_t RHI[GH];

static int32_t cnxV = 0, gnxV = 0;
static int32_t nV = 0;  // steps so far
static int32_t waitV = 0, trkV = 0, bigV = 0;
static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }
// a draw near a bell curve, standard deviation 4096
static inline int32_t gauss() {
  int32_t g = (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g += (int32_t)(nextR() >> 20);
  g -= 8190;
  return (g * 1773) >> 10;
}

// the floor of a square root, exact
static int64_t isqrt64(int64_t n) {
  if (n <= 0) return 0;
  const uint64_t u = (uint64_t)n;
  uint64_t x = (uint64_t)1 << ((64 - __builtin_clzll(u) + 1) >> 1);
  for (;;) {
    const uint64_t y = (x + u / x) >> 1;
    if (y >= x) return (int64_t)x;
    x = y;
  }
}

static bool ready() {
  return OM && IR2 && RQ && PAL && ORF && OAT && BK && BTH && BOM && BIN && BND && CK && CTH && COM && CIN && CND && CBORN && GK &&
         GPH && GTH && GS && GIF && GF && GZ && GAGE && GGEN && LT && LS && LM && LF && MC && MG;
}

static void ramp(const int16_t st[5][4], int32_t t, int32_t out[3]) {
  for (int k = 0; k < 4; k++) {
    const int16_t* a = st[k];
    const int16_t* b = st[k + 1];
    if (t >= a[0] && t <= b[0]) {
      const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
      out[0] = a[1] + (((b[1] - a[1]) * f) >> 8);
      out[1] = a[2] + (((b[2] - a[2]) * f) >> 8);
      out[2] = a[3] + (((b[3] - a[3]) * f) >> 8);
      return;
    }
  }
  out[0] = out[1] = out[2] = 0;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  {
    // Henyey-Greenstein forward scattering with g = 0.45: (1 + g^2 - 2 g cos) is (384800 - 1125 (i - 256)) / 320000
    const int64_t d0 = 384800;
    const int64_t top = 4096 * d0 * isqrt64(d0 * 65536);
    for (int32_t i = 0; i <= 512; i++) {
      const int64_t d = d0 - 1125 * (int64_t)(i - 256);
      PH[i] = (int32_t)(top / (d * isqrt64(d * 65536)));
    }
  }
  // the tone: the square root of the light over the light plus 3000, less a toe
  for (int64_t i = 0; i < 4096; i++) {
    const int32_t t0 = (int32_t)((255 * isqrt64((i * 16777216) / (i + 750))) >> 12);
    TONE[i] = (uint8_t)(t0 <= 12 ? 0 : ((t0 - 12) * 255) / 243);
  }
  for (int32_t x = 0; x < W; x++) {
    int32_t g = x * 128 - 64;
    if (g < 0) g = 0;
    if (g > (GW - 1) * 256 - 1) g = (GW - 1) * 256 - 1;
    CXI[x] = (int16_t)(g >> 8);
    CXF[x] = (int16_t)(g & 255);
  }
  for (int32_t y = 0; y < H; y++) {
    int32_t g = y * 128 - 64;
    if (g < 0) g = 0;
    if (g > (GH - 1) * 256 - 1) g = (GH - 1) * 256 - 1;
    CYI[y] = (int16_t)(g >> 8);
    CYF[y] = (int16_t)(g & 255);
  }
  if (!OM) {
    OM = (uint32_t*)PFMem::alloc(NR * sizeof(uint32_t));
    IR2 = (int32_t*)PFMem::alloc(NR * sizeof(int32_t));
    RQ = (int32_t*)PFMem::alloc((NQ + 1) * sizeof(int32_t));
    PAL = (uint8_t*)PFMem::alloc(16 * 256 * 3);
    ORF = (int32_t*)PFMem::alloc(4096 * sizeof(int32_t));
    OAT = (int16_t*)PFMem::alloc(4096 * sizeof(int16_t));
    BK = (uint16_t*)PFMem::alloc(NB * sizeof(uint16_t));
    BTH = (uint32_t*)PFMem::alloc(NB * sizeof(uint32_t));
    BOM = (uint32_t*)PFMem::alloc(NB * sizeof(uint32_t));
    BIN = (int16_t*)PFMem::alloc(NB * sizeof(int16_t));
    BND = (uint16_t*)PFMem::alloc(NB * sizeof(uint16_t));
    CK = (uint16_t*)PFMem::alloc(NC * sizeof(uint16_t));
    CTH = (uint32_t*)PFMem::alloc(NC * sizeof(uint32_t));
    COM = (uint32_t*)PFMem::alloc(NC * sizeof(uint32_t));
    CIN = (int16_t*)PFMem::alloc(NC * sizeof(int16_t));
    CND = (uint16_t*)PFMem::alloc(NC * sizeof(uint16_t));
    CBORN = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    GK = (int16_t*)PFMem::alloc(NS * sizeof(int16_t));
    GPH = (uint32_t*)PFMem::alloc(NS * sizeof(uint32_t));
    GTH = (uint32_t*)PFMem::alloc(NS * sizeof(uint32_t));
    GS = (int16_t*)PFMem::alloc(NS * sizeof(int16_t));
    GIF = (int16_t*)PFMem::alloc(NS * sizeof(int16_t));
    GF = (int16_t*)PFMem::alloc(NS * sizeof(int16_t));
    GZ = (int16_t*)PFMem::alloc(NS * sizeof(int16_t));
    GAGE = (int32_t*)PFMem::alloc(NS * sizeof(int32_t));
    GGEN = (uint8_t*)PFMem::alloc(NS);
    LT = (int32_t*)PFMem::alloc(GW * GH * sizeof(int32_t));
    LS = (int32_t*)PFMem::alloc(GW * GH * sizeof(int32_t));
    LM = (int32_t*)PFMem::alloc(GW * GH * sizeof(int32_t));
    LF = (int32_t*)PFMem::alloc(W * H * sizeof(int32_t));
    MC = (uint8_t*)PFMem::alloc(GW * GH);
    MG = (uint8_t*)PFMem::alloc(GW * GH);
  }
  if (!ready()) return;
  // Kepler: a period of 60 seconds at 30 LEDs and r^1.5 about it; and the light a grain catches, 1 / r^2
  for (int32_t k = 0; k < NR; k++) {
    const int64_t kk = k < 16 ? 16 : k;
    OM[k] = (uint32_t)((int64_t)4542191149056LL / (kk * isqrt64(kk * 1048576)));
    IR2[k] = (int32_t)(150994944 / (kk * kk));
  }
  for (int32_t q = 1; q <= NQ; q++) RQ[q] = 16777216 / q;
  RQ[0] = 16777216;
  {
    // one A-type star's light scattered by the dust: pearl from the large grains, a cooler white from the finest
    static const int16_t big[5][4] = {{0, 0, 0, 0}, {24, 20, 20, 22}, {70, 70, 64, 58}, {150, 150, 138, 120}, {255, 205, 190, 168}};
    static const int16_t small[5][4] = {{0, 0, 0, 0}, {24, 16, 20, 28}, {70, 54, 66, 84}, {150, 120, 140, 166}, {255, 170, 190, 215}};
    int32_t p[3];
    int32_t q[3];
    for (int32_t m = 0; m < 16; m++)
      for (int32_t t = 0; t < 256; t++) {
        ramp(big, t, p);
        ramp(small, t, q);
        const int32_t o = (m * 256 + t) * 3;
        PAL[o] = (uint8_t)(p[0] + (((q[0] - p[0]) * m) >> 4));
        PAL[o + 1] = (uint8_t)(p[1] + (((q[1] - p[1]) * m) >> 4));
        PAL[o + 2] = (uint8_t)(p[2] + (((q[2] - p[2]) * m) >> 4));
      }
  }
  for (int i = 0; i < NC; i++) CBORN[i] = -1;
  for (int i = 0; i < NS; i++) GAGE[i] = -1;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(tiltK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(blowK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(eccK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(stirK * 4096.0f)));
}

// how stirred the disk is, 4096 at the opening and twice as much for every 0.6 of the knob
static inline int32_t stirOf() {
  const int32_t e = 4096 + ((k4V * 6827) >> 12);
  const int32_t ip = e >> 12;
  const int32_t f = e & 4095;
  const int32_t fr = 4096 + ((f * (2839 + ((f * (984 + ((f * 273) >> 12))) >> 12))) >> 12);
  return ip >= 0 ? (fr << ip) >> 1 : fr >> (1 - ip);
}
// the push of the light on the finest grain over the star's pull, Q12: 0 at no Blowout, 1 at the opening, 2
static inline int32_t betaOf() { return k2V >> 1; }
// the ring's forced eccentricity, Q12 and signed, up to 0.4
static inline int32_t eccOf() { return -((k3V * 1638) >> 12); }

// the ring's shape for the eccentricity it last had: by mean anomaly, the radius over the semi-major axis (Q12) and
// the angle from the nearest point, to second order in e, built again when the Eccentricity moves
static int32_t TE = 1 << 30;
static void shapeFor(int32_t e) {
  if (e == TE) return;
  TE = e;
  const int32_t ee = (e * e) >> 12;
  for (int32_t m = 0; m < 4096; m++) {
    const int32_t m2 = (m * 2) & 4095;
    ORF[m] = 4096 - ((e * COS(m)) >> 14) + ((ee * (16384 - COS(m2))) >> 15);
    const int32_t da = ((e * SIN[m]) >> 13) + ((((ee * SIN[m2]) >> 14) * 5) >> 2);
    OAT[m] = (int16_t)((m + ((da * 652) >> 12)) & 4095);
  }
}
// where a body of the ring is: radius in 256ths of an LED and angle from the nearest point
static int32_t OR = 0, OA = 0;
static inline void orbitAt(int32_t k, int32_t m) {
  OR = ((k << 5) * ORF[m]) >> 12;
  OA = OAT[m];
}

// a body of the ring at its place: 30 LEDs out, give or take one and a half
static void placeRing(int i) {
  const int32_t k = 240 + ((gauss() * 12) >> 12);
  BK[i] = (uint16_t)k;
  BTH[i] = nextR();
  BOM[i] = OM[k];
  BIN[i] = (int16_t)((gauss() * 500) >> 12);
  BND[i] = (uint16_t)rndInt(4096);
}

// a small grain broken loose at radius k (eighths of an LED), angle ph, height z (Q8), with th of its orbit already
// swept, going fs (Q12) of the square of a circular orbit's speed there
static void spawn(int32_t k, uint32_t ph, uint32_t th, int32_t z, int32_t gen, int32_t fs) {
  const int32_t u = (int32_t)(nextR() >> 20) + 1;
  if (u <= 1024) return;  // big enough to keep its parent's orbit: left to the ring
  const int i = gnxV;
  gnxV = gnxV + 1 == NS ? 0 : gnxV + 1;
  GK[i] = (int16_t)k;
  GPH[i] = ph;
  GTH[i] = th;
  GS[i] = (int16_t)((u * u) >> 12);
  GIF[i] = (int16_t)(16777216 / fs);
  GF[i] = (int16_t)isqrt64((int64_t)fs * 4096);
  GZ[i] = (int16_t)z;
  GAGE[i] = 0;
  GGEN[i] = (uint8_t)gen;
}

// a body of the ring where it is now, and the height and speed a grain it lets go of starts with
static int32_t BKi = 0, BR = 0, BA = 0, BZ = 0, BF = 0;
static uint32_t ringBody(int32_t e) {
  const int i = rndInt(NB);
  const int32_t k = BK[i];
  const uint32_t m = BTH[i] + BOM[i] * (uint32_t)nV;
  orbitAt(k, (int32_t)(m >> 20));
  BKi = i;
  BR = OR;
  BA = OA;
  BZ = (((OR * BIN[i]) >> 14) * SIN[(OA - BND[i]) & 4095]) >> 14;
  BF = 4096 + ((e * COS(OA)) >> 14);
  return m;
}

// a body in the ring shatters: a cloud of large fragments that keep its orbit, and a spray of small grains
static void breakUp(int32_t nc, int32_t ns) {
  const int32_t e = eccOf();
  const uint32_t m = ringBody(e);
  const int i = BKi;
  const int32_t k = BK[i];
  for (int32_t j = 0; j < nc; j++) {
    const int c = cnxV;
    cnxV = cnxV + 1 == NC ? 0 : cnxV + 1;
    int32_t kc = k + ((gauss() * 8) >> 12);
    if (kc < 16) kc = 16;
    CK[c] = (uint16_t)kc;
    COM[c] = OM[kc];
    const int32_t g = gauss();
    CTH[c] = m + (uint32_t)(g * 11000) - OM[kc] * (uint32_t)nV;
    CIN[c] = (int16_t)(BIN[i] + ((gauss() * 160) >> 12));
    CND[c] = BND[i];
    CBORN[c] = nV;
  }
  const int32_t r = BR >> 5;
  const uint32_t ph = (uint32_t)BA << 20;
  const int32_t z = BZ;
  const int32_t fs = BF;
  for (int32_t j = 0; j < ns; j++) {
    const int32_t kc = r + ((gauss() * 6) >> 12);
    const uint32_t p = ph + (uint32_t)(gauss() * 6000);
    const uint32_t th = (nextR() >> 9) & 4194303u;
    spawn(kc, p, th, z, 0, fs);
  }
}

// two steps of every small grain along its closed conic, taken every other step; a grain running out through the ring may break more loose
static void stepGrains() {
  const int32_t bm = betaOf();
  const int32_t e = eccOf();
  const int32_t pc = (stirOf() * 1200) >> 12;
  for (int i = 0; i < NS; i++) {
    int32_t age = GAGE[i];
    if (age < 0) continue;
    const int32_t k0 = GK[i];
    const int32_t be = 4096 - (((4096 - ((GS[i] * bm) >> 12)) * GIF[i]) >> 12);
    const int32_t q = 4096 - ((be * (16384 - COS((int32_t)(GTH[i] >> 20)))) >> 14);
    age += 2;
    if (q * 1120 <= k0 * 4096 || age > (be < 2048 ? LIFE_BOUND : LIFE_FREE)) {
      GAGE[i] = -1;
      continue;
    }
    GAGE[i] = age;
    const int64_t d1 = ((int64_t)OM[k0] * q) / 4096;
    const int64_t d2 = (d1 * q) / 4096;
    GTH[i] += (uint32_t)((d2 * GF[i]) / 2048);
    if (GGEN[i] < 4 && be > 2048 && (GTH[i] >> 31) == 0) {
      const int32_t rk = (k0 * RQ[q]) >> 12;
      const int32_t a = (int32_t)((GPH[i] + GTH[i]) >> 20);
      const int32_t ca = COS(a);
      const int32_t d = rk - ((240 * (4096 - ((e * ca) >> 14))) >> 12);
      if (d > -40 && d < 40) {
        const int32_t dens = 4096 - ((d * d * 41) >> 4);
        if ((int32_t)(nextR() >> 16) < ((pc * dens) >> 12)) {
          const int32_t z = (GZ[i] * RQ[q]) >> 12;
          const int32_t g = GGEN[i] + 1;
          GGEN[i] = (uint8_t)(g + 7);
          const int32_t fs = 4096 + ((e * ca) >> 14);
          for (int32_t f = 0; f < be; f += 2048) {
            const uint32_t p = GPH[i] + GTH[i] + (uint32_t)(gauss() * 3000);
            spawn(rk, p, 0, z, g, fs);
          }
        }
      }
    }
  }
}

// one step of the ring: break-ups at random, a giant one every few minutes, and a steady trickle between them
static void stepRing() {
  const int32_t cr = stirOf();
  waitV -= cr;
  if (waitV <= 0) {
    breakUp(20, 60);
    waitV = (150 + rndInt(450)) * 4096;
  }
  bigV--;
  if (bigV <= 0) {
    breakUp(100, 300);
    bigV = 7200 + rndInt(10800);
  }
  trkV += cr;
  if (trkV >= 65536) {
    const int32_t e = eccOf();
    while (trkV >= 65536) {
      trkV -= 65536;
      ringBody(e);
      spawn(BR >> 5, (uint32_t)BA << 20, 0, BZ, 3, BF);
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &blowK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &eccK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &stirK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  shapeFor(eccOf());
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    for (int i = 0; i < NB; i++) placeRing(i);
    waitV = 4096;
    bigV = 3600 + rndInt(7200);
    for (int32_t k = 0; k < PRE; k++) {
      if ((nV & 1) == 0) stepGrains();
      stepRing();
      nV++;
    }
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    if ((nV & 1) == 0) stepGrains();
    stepRing();
    nV++;
  }
}

// the light l of a body of the ring or a fragment on the grid at X, Y in 256ths of an LED, shared among the four nearest
// cells
static inline void splat(int32_t X, int32_t Y, int32_t l) {
  const int32_t gx = (X - 128) >> 1;
  const int32_t gy = (Y - 128) >> 1;
  const int32_t ix = gx >> 8;
  const int32_t iy = gy >> 8;
  if (ix < -1 || iy < -1 || ix >= GW || iy >= GH) return;
  const int32_t fx = gx & 255;
  const int32_t fy = gy & 255;
  const int32_t wx = 256 - fx;
  const int32_t wy = 256 - fy;
  if (iy >= 0) {
    const int o = iy * GW + ix;
    if (ix >= 0) {
      const int32_t f = wx * wy;
      LT[o] += (l * f) >> 16;
    }
    if (ix + 1 < GW) {
      const int32_t f = fx * wy;
      LT[o + 1] += (l * f) >> 16;
    }
  }
  if (iy + 1 < GH) {
    const int o = (iy + 1) * GW + ix;
    if (ix >= 0) {
      const int32_t f = wx * fy;
      LT[o] += (l * f) >> 16;
    }
    if (ix + 1 < GW) {
      const int32_t f = fx * fy;
      LT[o + 1] += (l * f) >> 16;
    }
  }
}

// a small grain's light l on the LEDs themselves at X, Y in 256ths of an LED, as a spot two LEDs wide: a box of that width
// laid on the three nearest LEDs each way, half on the middle one and the rest by how far off it the grain sits, so it
// never shrinks to a lone LED; and on the grid cell under the spot, with the part b of it sent bluer, for the mix
static inline void speck(int32_t X, int32_t Y, int32_t l, int32_t b) {
  const int32_t ux = X + 128;
  const int32_t uy = Y + 128;
  const int32_t cx = ux >> 9;
  const int32_t cy = uy >> 9;
  if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) return;
  const int32_t c = cy * GW + cx;
  LM[c] += l;
  if (b > 0) LS[c] += b;
  const int32_t ix = ux >> 8;
  const int32_t iy = uy >> 8;
  const int32_t dx = (ux & 255) - 128;
  const int32_t dy = (uy & 255) - 128;
  const int32_t xa = (128 - dx) >> 1;
  const int32_t xc = (128 + dx) >> 1;
  const int32_t ya = (128 - dy) >> 1;
  const int32_t yc = (128 + dy) >> 1;
  if (ix >= 1 && ix <= W - 2 && iy >= 1 && iy <= H - 2) {
    int32_t* p = LF + (iy - 1) * W + ix;
    int32_t r = l * ya;
    p[-1] += (r * xa) >> 16;
    p[0] += r >> 9;
    p[1] += (r * xc) >> 16;
    p += W;
    r = l << 7;
    p[-1] += (r * xa) >> 16;
    p[0] += r >> 9;
    p[1] += (r * xc) >> 16;
    p += W;
    r = l * yc;
    p[-1] += (r * xa) >> 16;
    p[0] += r >> 9;
    p[1] += (r * xc) >> 16;
    return;
  }
  for (int32_t j = -1; j <= 1; j++) {
    const int32_t yy = iy + j;
    if (yy < 0 || yy >= H) continue;
    const int32_t r = l * (j < 0 ? ya : j > 0 ? yc : 128);
    const int32_t o = yy * W + ix;
    if (ix >= 1) LF[o - 1] += (r * xa) >> 16;
    LF[o] += r >> 9;
    if (ix + 1 < W) LF[o + 1] += (r * xc) >> 16;
  }
}

static int32_t sT = 0, cT = 16384;
// a grain at u, v, w (Q8: along the ring, toward us, up) that sends light l, a share blue of it bluer; a body of the ring
// or a fragment (blue below 0) goes on the grid as a soft spot, a small grain on the LEDs as a spot two LEDs wide
static inline void put(int32_t u, int32_t v, int32_t w, int32_t a, int32_t l, int32_t blue) {
  const int32_t X = CX8 + ((v * sT + w * cT) >> 14);
  const int32_t Y = CY8 + u;
  const int32_t c = (SIN[a] * cT) >> 14;
  const int32_t lv = (l * PH[(c + 16384) >> 6]) >> 12;
  if (lv > 0) {
    const int32_t lc = lv > 32767 ? 32767 : lv;
    if (blue < 0) splat(X, Y, lc);
    else speck(X, Y, lc, (lc * blue) >> 12);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < GW * GH; i++) {
    LT[i] = 0;
    LS[i] = 0;
    LM[i] = 0;
  }
  for (int i = 0; i < W * H; i++) LF[i] = 0;
  const int32_t ta = k1V < 0 ? 228 + ((228 * k1V) >> 12) : 228 + ((625 * k1V) >> 12);
  sT = SIN[ta & 4095];
  cT = COS(ta);
  const int32_t sf = stirOf();
  const int32_t bm = betaOf();
  const int32_t e = eccOf();
  shapeFor(e);
  const uint32_t n = (uint32_t)nV;
  for (int i = 0; i < NB; i++) {
    const int32_t m = (int32_t)(((BTH[i] + BOM[i] * n) >> 20) & 4095);
    orbitAt(BK[i], m);
    const int32_t r8 = OR;
    const int32_t a = OA;
    const int32_t w = (((((r8 * BIN[i]) >> 14) * SIN[(a - BND[i]) & 4095]) >> 14) * sf) >> 12;
    put((r8 * COS(a)) >> 14, (r8 * SIN[a]) >> 14, w, a, (IR2[r8 >> 5] * 5) >> 7, -1);
  }
  for (int i = 0; i < NC; i++) {
    if (CBORN[i] < 0) continue;
    const int32_t age = nV - CBORN[i];
    if (age > 14400) {
      CBORN[i] = -1;
      continue;
    }
    const int32_t fade = (age < 60 ? 8192 - age * 68 : 4096) - ((age * 291) >> 10);
    if (fade <= 0) continue;
    orbitAt(CK[i], (int32_t)(((CTH[i] + COM[i] * n) >> 20) & 4095));
    const int32_t r8 = OR;
    const int32_t a = OA;
    const int32_t w = (((((r8 * CIN[i]) >> 14) * SIN[(a - CND[i]) & 4095]) >> 14) * sf) >> 12;
    put((r8 * COS(a)) >> 14, (r8 * SIN[a]) >> 14, w, a, (((IR2[r8 >> 5] * 3) >> 5) * fade) >> 12, -1);
  }
  for (int i = 0; i < NS; i++) {
    const int32_t age = GAGE[i];
    if (age < 0) continue;
    const int32_t k0 = GK[i];
    const int32_t be = 4096 - (((4096 - ((GS[i] * bm) >> 12)) * GIF[i]) >> 12);
    const int32_t q = 4096 - ((be * (16384 - COS((int32_t)(GTH[i] >> 20)))) >> 14);
    if (q * 1120 <= k0 * 4096) continue;
    const int32_t rq = RQ[q];
    const int32_t r8 = ((k0 << 5) * rq) >> 12;
    const int32_t a = (int32_t)(((GPH[i] + GTH[i]) >> 20) & 4095);
    const int32_t fade = (age < 30 && GGEN[i] == 0 ? 4096 + (30 - age) * 400 : 4096) - ((age * 11) >> 4);
    const int32_t l = ((IR2[r8 >> 5] >> 4) * fade * 25) >> 13;
    const int32_t w = (((GZ[i] * rq) >> 12) * sf) >> 12;
    put((r8 * COS(a)) >> 14, (r8 * SIN[a]) >> 14, w, a, l, GS[i]);
  }
  // each cell's mix, once, by the bluer share of its light, and where each row's light starts and ends
  for (int32_t gy = 0; gy < GH; gy++) {
    int32_t lo = GW;
    int32_t hi = -1;
    for (int32_t gx = 0; gx < GW; gx++) {
      const int o = gy * GW + gx;
      const int32_t t = LT[o] + LM[o];
      if (t == 0) {
        MC[o] = 0;
        MG[o] = 0;
        continue;
      }
      const int32_t s = LS[o];
      if (s > 0) {
        const int32_t m = (s * 16) / t;
        MC[o] = (uint8_t)(m > 15 ? 15 : m);
        const int32_t mg = (s * 16) / LM[o];
        MG[o] = (uint8_t)(mg > 15 ? 15 : mg);
      } else {
        MC[o] = 0;
        MG[o] = 0;
      }
      if (lo == GW) lo = gx;
      hi = gx;
    }
    RLO[gy] = lo;
    RHI[gy] = hi;
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t iy = CYI[y];
    const int32_t fy = CYF[y];
    const int32_t dy = 2 * y - 127;
    const int32_t ny = (iy + (fy >> 7)) * GW;
    const int32_t lo = RLO[iy] < RLO[iy + 1] ? RLO[iy] : RLO[iy + 1];
    const int32_t hi = RHI[iy] > RHI[iy + 1] ? RHI[iy] : RHI[iy + 1];
    if (hi < 0) continue;
    const int32_t x0 = lo * 2 - 2 > 0 ? lo * 2 - 2 : 0;
    const int32_t x1 = hi * 2 + 3 < W - 1 ? hi * 2 + 3 : W - 1;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = 2 * x - 63;
      if (dx * dx + dy * dy < MASK * 4) continue;
      const int32_t ix = CXI[x];
      const int32_t fx = CXF[x];
      const int32_t o = iy * GW + ix;
      const int32_t t00 = LT[o];
      const int32_t t01 = LT[o + 1];
      const int32_t t10 = LT[o + GW];
      const int32_t t11 = LT[o + GW + 1];
      const int32_t sp = LF[y * W + x];
      if ((t00 | t01 | t10 | t11 | sp) == 0) continue;
      const int32_t a0 = t00 + (((t01 - t00) * fx) >> 8);
      const int32_t a1 = t10 + (((t11 - t10) * fx) >> 8);
      const int32_t v = a0 + (((a1 - a0) * fy) >> 8) + sp;
      const int32_t t = TONE[v >= 16380 ? 4095 : v >> 2];
      if (t < 6) continue;
      const int32_t c = ny + ix + (fx >> 7);
      const int32_t own = -(int32_t)(sp * 2 > v);  // all ones where the small grains outshine the soft light, without a branch
      const int32_t p = ((((int32_t)MG[c] & own) | ((int32_t)MC[c] & ~own)) * 256 + t) * 3;
      PFCanvas::setPixel(x, y, PAL[p], PAL[p + 1], PAL[p + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace DustAvalanche
