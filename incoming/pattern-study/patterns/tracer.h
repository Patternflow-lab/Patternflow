// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tracer
// Author:  patternflow-lab
// Lineage: preferential flow in soil, the bypass of water through macropores (Beven and Germann 1982) and the unstable wetting front that breaks into fingers in dry sand (Hill and Parlange 1972; Glass, Steenhuis and Parlange 1989), seen the way soil scientists see it, by dye tracers sprayed on a plot and a trench cut through it afterwards (Flury, Flühler, Jury and Leuenberger 1994); original code, pattern round 504
// Twin:    incoming/pattern-study/patterns/tracer.js (the JavaScript is the source of truth)
//
// The device's copy of Tracer, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 30 a second, rains into the ponds on the surface, soaks them
// in, and passes water down over a 32 by 64 grid, 2048 cells, each reading how
// full it is and how full the cell under it is. The sideways pass takes every
// other row in turn, reads how full each cell of the row is once and reads it
// again only after a move. A move takes its share of the dye through a table of
// 2^24 / w instead of dividing. A frame reads each grid row once into a row of
// LED columns, with fixed quarter and three-quarter weights between cells,
// blends two such rows onto the soil as the lamp shows it dry, and lays the
// dyes over it. The dry soil is drawn again only when a burrow, a crack or a
// knob changes it. setup() builds the tables and allocates the grid, the dry
// soil and the reciprocal table, 70 KB in all, once. Before the first frame the
// soil takes forty seconds of rain. No libm call runs, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Tracer {
const char* NAME = "Tracer";
const char* const KNOB_LABELS[4] = {"Clay", "Burrows", "Storm", "Dip"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t GW = 32;
constexpr int32_t GH = 64;
constexpr int32_t G = GW * GH;
constexpr int32_t TICK = 33333;
constexpr int32_t PRESTEPS = 1200;
constexpr int32_t SURF = 3;
constexpr int32_t NBUR = 10;
constexpr int32_t BLEN = 96;
constexpr int32_t NDROP = 32;
constexpr int32_t WRES = 48;
constexpr int32_t WET = 36;
constexpr int32_t DYEMAX = 30000;
constexpr int32_t PONDMAX = 60000;

constexpr uint8_t AIR = 0;
constexpr uint8_t TURF = 1;
constexpr uint8_t TOP = 2;
constexpr uint8_t LOAM = 3;
constexpr uint8_t SAND = 4;
constexpr uint8_t CLAY = 5;
constexpr uint8_t GRAVEL = 6;
constexpr uint8_t STONE = 7;
constexpr uint8_t CRACK = 8;
constexpr uint8_t BURROW = 9;
constexpr uint8_t BASE = 10;

static const int32_t DYEA[3] = {90, 255, 40};
static const int32_t DYEB[3] = {255, 40, 128};
static const int32_t MATC[11][3] = {
    {3, 2, 9}, {22, 14, 30}, {20, 10, 34}, {34, 18, 56}, {50, 34, 80}, {28, 30, 62},
    {34, 24, 54}, {36, 32, 48}, {8, 4, 14}, {6, 3, 11}, {18, 16, 54},
};

static int32_t KS[256];
static int32_t GLOW[256];
static int16_t NZ1[1024];
static uint8_t YA[H];
static int16_t YW[H];
static int32_t CO[GW * 4];
static int32_t HR[2 * W * 4];
static uint8_t HF[2 * W];
static uint8_t CF[GW];
static int32_t FR[GW];

// the soil
static uint8_t* kind = nullptr;
static uint8_t* basek = nullptr;
static int16_t* capA = nullptr;
static int16_t* icapA = nullptr;
static int16_t* kcA = nullptr;
static uint8_t* entA = nullptr;
static uint8_t* latA = nullptr;
// the water and the two dyes
static int16_t* wA = nullptr;
static int16_t* daA = nullptr;
static int16_t* dbA = nullptr;
static uint8_t* actA = nullptr;
static uint8_t* BG = nullptr;
static int32_t* RECIP = nullptr;  // 2^24 / w, so a move can take its share of the dye without dividing
static uint8_t FB[W * SURF * 2 * 3];  // the rows above the ground

static int32_t pond[GW], pa[GW], pb[GW];
static int32_t bgen[NBUR], blen[NBUR], bful[NBUR];
static int16_t bcell[NBUR * BLEN];
static int32_t ddx[NDROP], ddy[NDROP], ddv[NDROP];

static uint32_t seed = 1;
static uint32_t sseed = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float clayK = 0.0f, burrowsK = 2.0f, stormK = 0.0f, dipK = 0.06f;
static bool inited = false;
static int32_t tacc = 0;
static int32_t steps = 0;
static int32_t bk1 = -99999, bk4 = -99999, nb = -1;
static int32_t bdig = 0, bdigt = 0, worm = 0;
static int32_t crackOpen = 256;
static int32_t rain = 0, rainDye = 0, lastDye = 2, rainX0 = 0, rainX1 = GW, rainRate = 0, rainAcc = 0;
static int32_t dryT = 0, burst = 0;
static bool bgDirty = true;

static bool ready() {
  return kind && basek && capA && icapA && kcA && entA && latA && wA && daA && dbA && actA && BG && RECIP;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

static inline uint32_t hsh(uint32_t x, uint32_t y) {
  uint32_t h = x * 374761393u + y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
static inline int32_t smooth(int32_t f) { return (f * f * (768 - 2 * f)) >> 16; }

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(clayK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(burrowsK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(stormK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(dipK * 4096.0f)));
}

static inline int32_t lerp3(int32_t a, int32_t b, int32_t c, int32_t k) {
  if (k < 0) return b + (((a - b) * -k) >> 12);
  return b + (((c - b) * k) >> 12);
}

// -------- the soil --------

static inline int32_t tilt(int32_t x) { return ((x * 2 - 31) * k4V * 11) >> 9; }

static uint8_t structKind(int32_t x, int32_t y) {
  if (y < SURF) return AIR;
  if (y == SURF) return TURF;
  const uint32_t s = sseed;
  const int32_t t = tilt(x);
  const int32_t y8 = (y << 8) - t;
  const int32_t n1 = NZ1[(x * 9 + (int32_t)(s & 255)) & 1023];
  const int32_t n2 = NZ1[(x * 7 + (int32_t)((s >> 8) & 255) + 300) & 1023];
  const int32_t n3 = NZ1[(x * 5 + (int32_t)((s >> 16) & 255) + 600) & 1023];
  const int32_t topB = (11 << 8) + ((n1 - 128) * 3);
  const int32_t midB = (42 << 8) + ((n2 - 128) * 6);
  const int32_t baseB = (59 << 8) + ((n3 - 128) * 2);
  if (y8 >= baseB) return BASE;
  {
    const int32_t cx = x >> 2;
    const int32_t cy = y >> 2;
    const uint32_t h = hsh((uint32_t)cx + s, (uint32_t)(cy + 911));
    if (((y8 >= midB && (h & 3) == 0) || (h & 31) == 0) && y > SURF + 6) {
      const int32_t sx = (cx << 2) + 1 + (int32_t)((h >> 4) & 1);
      const int32_t sy = (cy << 2) + 1 + (int32_t)((h >> 5) & 1);
      const int32_t r = 1 + (int32_t)((h >> 6) & 1);
      const int32_t ex = x - sx;
      const int32_t ey = y - sy;
      if (ex * ex + ey * ey * 2 <= r * r + 1) return STONE;
    }
  }
  if (y8 >= midB) return GRAVEL;
  if (y8 < topB) return TOP;
  for (int32_t l = 0; l < 3; l++) {
    const uint32_t h = hsh((uint32_t)(l + 31), s);
    const int32_t cx = 4 + (int32_t)(h % 24u);
    const int32_t cy = 18 + (int32_t)((h >> 8) % 20u);
    const int32_t half = 7 + (int32_t)((h >> 16) % 7u);
    const int32_t dx = x - cx;
    if (dx < -half || dx > half) continue;
    const int32_t th = 1 + ((half * half - dx * dx) * 2) / (half * half);
    const int32_t ry = y8 - (cy << 8);
    if (ry >= 0 && ry < (th << 8)) return CLAY;
  }
  for (int32_t l = 0; l < 3; l++) {
    const uint32_t h = hsh((uint32_t)(l + 77), s);
    const int32_t cx = 3 + (int32_t)(h % 26u);
    const int32_t cy = 14 + (int32_t)((h >> 8) % 26u);
    const int32_t half = 5 + (int32_t)((h >> 16) % 6u);
    const int32_t dx = x - cx;
    if (dx < -half || dx > half) continue;
    const int32_t slope = ((int32_t)((h >> 24) & 7) - 3) * 40;
    const int32_t ry = y8 - (cy << 8) - dx * slope;
    if (ry >= 0 && ry < 256) return SAND;
  }
  return LOAM;
}

static void setCell(int32_t i, uint8_t kd) {
  const int32_t k = k1V;
  int32_t cap = 0, kc = 0, ent = 255, lat = 0;
  switch (kd) {
    case TURF:
      cap = 3000;
      kc = lerp3(170, 140, 60, k);
      ent = 10;
      lat = 40;
      break;
    case TOP:
      cap = 3000;
      kc = lerp3(150, 100, 40, k);
      ent = lerp3(40, 60, 90, k);
      lat = lerp3(24, 56, 100, k);
      break;
    case LOAM:
      cap = 2600;
      kc = lerp3(150, 70, 10, k);
      ent = lerp3(80, 110, 160, k);
      lat = lerp3(10, 40, 110, k);
      break;
    case SAND:
      cap = 2400;
      kc = 220;
      ent = 50;
      lat = 8;
      break;
    case CLAY:
      cap = 2000;
      kc = 3;
      ent = 236;
      lat = 120;
      break;
    case GRAVEL:
      cap = 1800;
      kc = 200;
      ent = lerp3(120, 140, 170, k);
      lat = 6;
      break;
    case CRACK:
      cap = 1400;
      kc = (255 * crackOpen) >> 8;
      ent = 255 - ((255 * crackOpen) >> 8);
      lat = 30;
      break;
    case BURROW:
      cap = 1200;
      kc = 255;
      ent = 0;
      lat = 40;
      break;
    case BASE:
      cap = 2800;
      kc = 60;
      ent = 0;
      lat = 80;
      break;
    default:
      break;
  }
  if (kd == LOAM || kd == TOP || kd == GRAVEL) {
    const uint32_t h = hsh((uint32_t)i, sseed + 5);
    ent += ((int32_t)(h & 63) - 32) >> 1;
    kc += (kc * ((int32_t)((h >> 8) & 63) - 32)) >> 6;
    if (ent < 0) ent = 0;
    if (ent > 250) ent = 250;
  }
  kind[i] = kd;
  capA[i] = (int16_t)cap;
  icapA[i] = (int16_t)(cap > 0 ? 16777216 / cap : 0);
  kcA[i] = (int16_t)kc;
  entA[i] = (uint8_t)ent;
  latA[i] = (uint8_t)lat;
  if (wA[i] > cap) wA[i] = (int16_t)cap;
}

static bool crackAt(int32_t x, int32_t y) {
  if (k1V < 1200) return false;
  const int32_t depth = 6 + ((k1V - 1200) * 20) / 2896;
  if (y <= SURF || y > SURF + depth) return false;
  const int32_t span = 7;
  const int32_t c = x / span;
  const uint32_t h = hsh((uint32_t)(c + 400), sseed);
  const int32_t cx = c * span + 1 + (int32_t)(h % 5u) + (((y - SURF) * ((int32_t)((h >> 8) % 3u) - 1)) >> 3);
  return x == cx && ((h >> 12) & 7) != 0;
}

static void layBurrow(int32_t b, int32_t upto) {
  for (int32_t n = 0; n < upto && n < bful[b]; n++) {
    const int32_t i = bcell[b * BLEN + n];
    if (basek[i] != STONE && basek[i] != AIR) setCell(i, BURROW);
  }
}

static void rebuild() {
  for (int32_t y = 0; y < GH; y++)
    for (int32_t x = 0; x < GW; x++) {
      const int32_t i = y * GW + x;
      uint8_t kd = structKind(x, y);
      if (kd != AIR && kd != STONE && crackAt(x, y)) kd = CRACK;
      basek[i] = kd;
      setCell(i, kd);
    }
  for (int32_t b = 0; b < NBUR; b++)
    if (b < nb) layBurrow(b, blen[b]);
  bk1 = k1V;
  bk4 = k4V;
  bgDirty = true;
}

static void planBurrow(int32_t b) {
  const int32_t g = bgen[b];
  uint32_t h = hsh((uint32_t)(b * 131 + g * 7 + 3), sseed ^ 0x5bd1u);
  int32_t x = 2 + (int32_t)(h % 28u);
  int32_t y = SURF;
  const int32_t depth = 18 + (int32_t)((h >> 8) % 34u);
  int32_t n = 0;
  int32_t drift = 0;
  while (y < SURF + depth && n < BLEN - 2) {
    bcell[b * BLEN + n++] = (int16_t)(y * GW + x);
    h = hsh(h, (uint32_t)n);
    if ((h & 7) < 2) {
      drift = ((h >> 3) & 1) ? 1 : -1;
      const int32_t nx = x + drift;
      if (nx >= 1 && nx < GW - 1 && basek[y * GW + nx] != STONE) {
        x = nx;
        bcell[b * BLEN + n++] = (int16_t)(y * GW + x);
      }
    }
    if (basek[(y + 1) * GW + x] == STONE || basek[(y + 1) * GW + x] == BASE) {
      const int32_t nx = x + (drift ? drift : 1);
      if (basek[(y + 1) * GW + x] == BASE || nx < 1 || nx >= GW - 1) break;
      x = nx;
      bcell[b * BLEN + n++] = (int16_t)(y * GW + x);
      continue;
    }
    y++;
  }
  bful[b] = n;
}

static void unlayBurrow(int32_t b) {
  for (int32_t n = 0; n < blen[b]; n++) {
    const int32_t i = bcell[b * BLEN + n];
    setCell(i, basek[i]);
  }
  for (int32_t o = 0; o < nb; o++)
    if (o != b) layBurrow(o, blen[o]);
}

static void setBurrows() {
  const int32_t n = imin(NBUR, (k2V * 10 + 4096) >> 13);
  if (n == nb) return;
  if (n > nb) {
    for (int32_t b = imax(0, nb); b < n; b++) {
      planBurrow(b);
      blen[b] = bful[b];
      layBurrow(b, blen[b]);
    }
  } else {
    const int32_t old = nb;
    nb = n;
    for (int32_t b = n; b < old; b++) {
      for (int32_t k = 0; k < blen[b]; k++) {
        const int32_t i = bcell[b * BLEN + k];
        setCell(i, basek[i]);
      }
      blen[b] = 0;
    }
    for (int32_t o = 0; o < n; o++) layBurrow(o, blen[o]);
    if (bdig >= n) bdig = -1;
  }
  nb = n;
  bgDirty = true;
}

// -------- the water --------

static inline void move(int32_t i, int32_t j, int32_t q) {
  const int32_t wi = wA[i];
  const int32_t part = (q * RECIP[wi]) >> 8;
  const int32_t fa = (daA[i] * part) >> 16;
  const int32_t fb = (dbA[i] * part) >> 16;
  wA[i] = (int16_t)(wi - q);
  wA[j] = (int16_t)(wA[j] + q);
  daA[i] = (int16_t)(daA[i] - fa);
  dbA[i] = (int16_t)(dbA[i] - fb);
  daA[j] = (int16_t)imin(DYEMAX, daA[j] + fa);
  dbA[j] = (int16_t)imin(DYEMAX, dbA[j] + fb);
  const int32_t a = actA[j] + (q >> 3);
  actA[j] = (uint8_t)(a > 255 ? 255 : a);
}

static inline int32_t full(int32_t i) {
  const int32_t s = ((int32_t)wA[i] * (int32_t)icapA[i]) >> 16;
  return s > 255 ? 255 : s;
}

static void newRain(bool big) {
  const int32_t k = k3V;
  rain = lerp3(75, 210, 450, k) + rndInt(lerp3(60, 150, 250, k));
  rainRate = lerp3(56, 140, 300, k);
  if (big) {
    rain = 750 + rndInt(300);
    rainRate = 420;
  }
  int32_t d = 1 + rndInt(2);
  if (d == lastDye) d = 3 - d;
  if (rndInt(5) == 0 && !big) d = 0;
  rainDye = d;
  if (d) lastDye = d;
  if (big || rndInt(3) == 0) {
    rainX0 = 0;
    rainX1 = GW;
  } else {
    const int32_t c = rndInt(GW);
    const int32_t half = 8 + rndInt(10);
    rainX0 = imax(0, c - half);
    rainX1 = imin(GW, c + half);
  }
}

static void step() {
  const int32_t odd = steps & 1;
  const int32_t odd2 = (steps >> 1) & 1;
  steps++;

  // the weather
  if (rain > 0) {
    rain--;
    rainAcc += rainRate * (rainX1 - rainX0);
    while (rainAcc >= 256 * 8) {
      rainAcc -= 256 * 8;
      const int32_t x = rainX0 + rndInt(rainX1 - rainX0);
      const int32_t add = 200;
      pond[x] = imin(PONDMAX, pond[x] + add);
      if (rainDye == 1) pa[x] = imin(DYEMAX, pa[x] + add);
      else if (rainDye == 2) pb[x] = imin(DYEMAX, pb[x] + add);
      const int32_t d = rndInt(NDROP);
      ddx[d] = x * 2 + rndInt(2);
      ddy[d] = 0;
      ddv[d] = 1 + rainDye;
    }
    if (rain == 0) dryT = lerp3(450, 250, 120, k3V) + rndInt(lerp3(450, 300, 150, k3V));
  } else if (--dryT <= 0) newRain(false);
  if (k3V > 1024 && --burst <= 0) {
    burst = 5400 + rndInt(3600);
    newRain(true);
  }
  for (int32_t d = 0; d < NDROP; d++)
    if (ddv[d]) {
      ddy[d] += 4;
      if (ddy[d] > SURF * 2 + 1) ddv[d] = 0;
    }

  // ponds on the surface spread and soak in
  for (int32_t x = 0; x < GW; x++) {
    const int32_t p = pond[x];
    if (p <= 0) continue;
    const int32_t i = SURF * GW + x;
    int32_t q = capA[i] - wA[i];
    const int32_t rate = 80 + (kcA[i] << 3);
    if (q > rate) q = rate;
    if (q > p) q = p;
    if (q > 0) {
      const int32_t fa = (pa[x] * q) / p;
      const int32_t fb = (pb[x] * q) / p;
      pond[x] = p - q;
      pa[x] -= fa;
      pb[x] -= fb;
      wA[i] = (int16_t)(wA[i] + q);
      daA[i] = (int16_t)imin(DYEMAX, daA[i] + fa);
      dbA[i] = (int16_t)imin(DYEMAX, dbA[i] + fb);
      const int32_t a = actA[i] + (q >> 3);
      actA[i] = (uint8_t)(a > 255 ? 255 : a);
    }
  }
  for (int32_t k = 0; k < GW - 1; k++) {
    const int32_t x = odd ? GW - 2 - k : k;
    const int32_t p = pond[x];
    const int32_t r = pond[x + 1];
    const int32_t q = (p - r) >> 2;
    if (q > 0 && p > 0) {
      const int32_t fa = (pa[x] * q) / p;
      const int32_t fb = (pb[x] * q) / p;
      pond[x] -= q;
      pond[x + 1] += q;
      pa[x] -= fa;
      pa[x + 1] += fa;
      pb[x] -= fb;
      pb[x + 1] += fb;
    } else if (q < 0 && r > 0) {
      const int32_t fa = (pa[x + 1] * -q) / r;
      const int32_t fb = (pb[x + 1] * -q) / r;
      pond[x + 1] += q;
      pond[x] -= q;
      pa[x + 1] -= fa;
      pa[x] += fa;
      pb[x + 1] -= fb;
      pb[x] += fb;
    }
  }

  // down, bottom up
  for (int32_t y = GH - 2; y >= SURF; y--) {
    for (int32_t k = 0; k < GW; k++) {
      const int32_t x = odd ? GW - 1 - k : k;
      const int32_t i = y * GW + x;
      if (wA[i] <= WRES) continue;
      const int32_t s = full(i);
      if (s < 16) continue;
      int32_t j = i + GW;
      int32_t moved = 0;
      if (capA[j] > 0) {
        const int32_t sj = full(j);
        if (sj >= WET || s > entA[j]) {
          int32_t q = (kcA[j] * KS[s]) >> 7;
          const int32_t room = capA[j] - wA[j];
          if (q > room) q = room;
          if (q > wA[i] - WRES) q = wA[i] - WRES;
          if (q > 0) {
            move(i, j, q);
            moved = q;
          }
        }
      }
      if (moved < 8 && wA[i] > WRES && s > 96) {
        for (int32_t side = 0; side < 2; side++) {
          const int32_t dxs = (side ^ odd) ? 1 : -1;
          const int32_t nx = x + dxs;
          if (nx < 0 || nx >= GW) continue;
          j = i + GW + dxs;
          if (capA[j] == 0 || capA[i + dxs] == 0) continue;
          const int32_t sj = full(j);
          if (sj >= WET || s > entA[j]) {
            int32_t q = (kcA[j] * KS[s]) >> 9;
            const int32_t room = capA[j] - wA[j];
            if (q > room) q = room;
            if (q > wA[i] - WRES) q = wA[i] - WRES;
            if (q > 0) {
              move(i, j, q);
              break;
            }
          }
        }
      }
    }
  }

  // sideways, by capillarity
  for (int32_t y = SURF + ((SURF ^ odd) & 1); y < GH; y += 2) {
    const int32_t r0 = y * GW;
    for (int32_t x = 0; x < GW; x++) FR[x] = full(r0 + x);
    for (int32_t k = 0; k < GW - 1; k++) {
      const int32_t x = odd2 ? GW - 2 - k : k;
      const int32_t i = r0 + x;
      const int32_t j = i + 1;
      if (capA[i] == 0 || capA[j] == 0) continue;
      if (wA[i] <= WRES && wA[j] <= WRES) continue;
      const int32_t si = FR[x];
      const int32_t sj = FR[x + 1];
      int32_t gi = i, gj = j, sg = si, sr = sj;
      if (sj > si) {
        gi = j;
        gj = i;
        sg = sj;
        sr = si;
      }
      const int32_t d = sg - sr;
      if (d < 12 || wA[gi] <= WRES) continue;
      if (sr < WET && sg <= entA[gj]) continue;
      const int32_t l = latA[gi] < latA[gj] ? latA[gi] : latA[gj];
      const int32_t cm = capA[gi] < capA[gj] ? capA[gi] : capA[gj];
      int32_t q = (d * cm * l) >> 14;
      const int32_t half = (d * cm) >> 10;
      if (q > half) q = half;
      const int32_t room = capA[gj] - wA[gj];
      if (q > room) q = room;
      const int32_t most = (wA[gi] - WRES) >> 2;
      if (q > most) q = most;
      if (q > 0) {
        move(gi, gj, q);
        FR[x] = full(i);
        FR[x + 1] = full(j);
      }
    }
  }

  // the water table drains, the top dries, the lamp bleaches the dye
  for (int32_t i = 0; i < G; i++) {
    const int32_t a = actA[i];
    if (a) actA[i] = (uint8_t)((a * 3) >> 2);
  }
  for (int32_t i = 40 * GW; i < G; i++)
    if (kind[i] == BASE) {
      wA[i] = (int16_t)(wA[i] - (wA[i] >> 6));
      daA[i] = (int16_t)(daA[i] - (daA[i] >> 9));
      dbA[i] = (int16_t)(dbA[i] - (dbA[i] >> 9));
    }
  if ((steps & 7) == 0) {
    const int32_t dir = k4V < 0 ? -1 : 1;
    for (int32_t y = 40; y < GH; y++)
      for (int32_t k = 0; k < GW; k++) {
        const int32_t x = dir > 0 ? GW - 1 - k : k;
        const int32_t i = y * GW + x;
        if (kind[i] != BASE) continue;
        const int32_t fa = daA[i] >> 3;
        const int32_t fb = dbA[i] >> 3;
        daA[i] = (int16_t)(daA[i] - fa);
        dbA[i] = (int16_t)(dbA[i] - fb);
        const int32_t nx = x + dir;
        if (nx < 0 || nx >= GW) continue;
        const int32_t j = i + dir;
        if (kind[j] != BASE) {
          daA[i] = (int16_t)(daA[i] + fa);
          dbA[i] = (int16_t)(dbA[i] + fb);
          continue;
        }
        daA[j] = (int16_t)imin(DYEMAX, daA[j] + fa);
        dbA[j] = (int16_t)imin(DYEMAX, dbA[j] + fb);
      }
  }
  if ((steps & 15) == 0)
    for (int32_t i = 0; i < G; i++) {
      if (daA[i] > 0) daA[i] = (int16_t)(daA[i] - ((daA[i] + 255) >> 8));
      if (dbA[i] > 0) dbA[i] = (int16_t)(dbA[i] - ((dbA[i] + 255) >> 8));
    }
  for (int32_t y = SURF; y < SURF + 3; y++)
    for (int32_t x = 0; x < GW; x++) {
      const int32_t i = y * GW + x;
      wA[i] = (int16_t)(wA[i] - ((wA[i] * (3 - (y - SURF))) >> 10));
    }
  for (int32_t x = 0; x < GW; x++) {
    pond[x] -= (pond[x] + 127) >> 7;
    if (pond[x] < 0) pond[x] = 0;
    if (pa[x] > pond[x]) pa[x] = pond[x];
    if (pb[x] > pond[x]) pb[x] = pond[x];
  }

  // the cracks of a clay
  if ((steps & 7) == 0 && k1V >= 1200) {
    int32_t sum = 0;
    for (int32_t x = 0; x < GW; x++) sum += full((SURF + 1) * GW + x);
    const int32_t want = 256 - imin(256, (sum >> 5) * 3);
    if (want != crackOpen) {
      crackOpen += want > crackOpen ? 1 : -1;
      if ((steps & 127) == 0)
        for (int32_t i = 0; i < G; i++)
          if (kind[i] == CRACK) setCell(i, CRACK);
    }
  }

  // a worm leaves a burrow and digs another
  if (nb > 0) {
    if (bdig >= 0) {
      if (--bdigt <= 0) {
        const int32_t b = bdig;
        bdigt = 10;
        if (blen[b] < bful[b]) {
          const int32_t i = bcell[b * BLEN + blen[b]];
          if (basek[i] != STONE && basek[i] != AIR) setCell(i, BURROW);
          blen[b]++;
          bgDirty = true;
        } else
          bdig = -1;
      }
    } else if (--worm <= 0) {
      worm = 3600 + rndInt(3600);
      const int32_t b = rndInt(nb);
      unlayBurrow(b);
      blen[b] = 0;
      bgen[b]++;
      planBurrow(b);
      bdig = b;
      bdigt = 10;
      bgDirty = true;
    }
  }
}

static void begin() {
  seed = rnd32();
  if (!seed) seed = 1;
  sseed = nextR() & 0xffffffu;
  burst = 5400 + rndInt(3600);
  worm = 3600 + rndInt(3600);
  bdig = -1;
  nb = 0;
  crackOpen = 256;
  steps = 0;
  rain = 0;
  rainAcc = 0;
  dryT = 0;
  for (int32_t i = 0; i < G; i++) {
    wA[i] = 0;
    daA[i] = 0;
    dbA[i] = 0;
    actA[i] = 0;
  }
  for (int32_t x = 0; x < GW; x++) pond[x] = pa[x] = pb[x] = 0;
  for (int32_t b = 0; b < NBUR; b++) bgen[b] = blen[b] = bful[b] = 0;
  for (int32_t d = 0; d < NDROP; d++) ddx[d] = ddy[d] = ddv[d] = 0;
  rebuild();
  setBurrows();
  lastDye = 1 + rndInt(2);
  newRain(false);
  rainDye = lastDye;
  dryT = 0;
}

template <typename T>
static T* grabMem(int32_t count) {
  return (T*)PFMem::alloc(count * (int32_t)sizeof(T));
}

void setup() {
  for (int32_t s = 0; s < 256; s++) KS[s] = (s * s * s) >> 12;
  for (int32_t i = 0; i < 256; i++) {
    const int32_t u = 255 - i;
    GLOW[i] = 255 - (u * u * u) / 65025;
  }
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t k = i >> 4;
    const int32_t f = smooth(((i & 15) << 4) + 8);
    const int32_t a = (int32_t)(hsh((uint32_t)k, 7) & 255);
    const int32_t b = (int32_t)(hsh((uint32_t)((k + 1) & 63), 7) & 255);
    NZ1[i] = (int16_t)(a + (((b - a) * f) >> 8));
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t f = y * 128 - 64;
    YA[y] = (uint8_t)(f < 0 ? 0 : imin(GH - 2, f >> 8));
    YW[y] = (int16_t)(f < 0 ? 0 : (f >> 8) >= GH - 1 ? 256 : f & 255);
  }
  if (!kind) kind = grabMem<uint8_t>(G);
  if (!basek) basek = grabMem<uint8_t>(G);
  if (!capA) capA = grabMem<int16_t>(G);
  if (!icapA) icapA = grabMem<int16_t>(G);
  if (!kcA) kcA = grabMem<int16_t>(G);
  if (!entA) entA = grabMem<uint8_t>(G);
  if (!latA) latA = grabMem<uint8_t>(G);
  if (!wA) wA = grabMem<int16_t>(G);
  if (!daA) daA = grabMem<int16_t>(G);
  if (!dbA) dbA = grabMem<int16_t>(G);
  if (!actA) actA = grabMem<uint8_t>(G);
  if (!BG) BG = grabMem<uint8_t>(N * 3);
  if (!RECIP) RECIP = grabMem<int32_t>(3001);
  if (RECIP) {
    RECIP[0] = 0;
    for (int32_t w = 1; w <= 3000; w++) RECIP[w] = 16777216 / w;
  }
  clayK = 0.0f;
  burrowsK = 2.0f;
  stormK = 0.0f;
  dipK = 0.06f;
  bk1 = bk4 = -99999;
  nb = -1;
  inited = false;
  tacc = 0;
  bgDirty = true;
}

void update(float dtS, const InputFrame& input) {
  PFParams::apply(input, 0, &clayK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &burrowsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &stormK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &dipK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dtS * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
    for (int32_t n = 0; n < PRESTEPS; n++) {
      step();
      if (n == PRESTEPS - 210) {
        rain = 0;
        newRain(false);
        if (rainDye == 0) {
          rainDye = 3 - lastDye;
          lastDye = rainDye;
        }
      }
    }
  }
  if (k1V != bk1 || k4V != bk4) rebuild();
  setBurrows();
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

static void paintSoil() {
  const int32_t lc0 = lerp3(54, 34, 30, k1V);
  const int32_t lc1 = lerp3(40, 18, 32, k1V);
  const int32_t lc2 = lerp3(84, 56, 70, k1V);
  const int32_t tc0 = lerp3(32, 20, 22, k1V);
  const int32_t tc1 = lerp3(22, 10, 22, k1V);
  const int32_t tc2 = lerp3(42, 34, 46, k1V);
  const int32_t spark = k1V < 0 ? -k1V >> 8 : 0;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t i = (y >> 1) * GW + (x >> 1);
      const uint8_t kd = kind[i];
      const uint32_t h = hsh((uint32_t)(x + 1000), (uint32_t)y + sseed);
      int32_t r = MATC[kd][0];
      int32_t g = MATC[kd][1];
      int32_t b = MATC[kd][2];
      if (kd == LOAM) {
        r = lc0;
        g = lc1;
        b = lc2;
      } else if (kd == TOP) {
        r = tc0;
        g = tc1;
        b = tc2;
      }
      int32_t k = 256;
      if (kd == LOAM) k = (int32_t)((h >> 8) & 255) < spark ? 340 : 200 + (int32_t)(h & 127);
      else if (kd == TOP || kd == TURF) k = 200 + (int32_t)(h & 127);
      else if (kd == SAND) k = (h & 7) == 0 ? 420 : 210 + (int32_t)(h & 63);
      else if (kd == GRAVEL) k = 150 + (int32_t)((hsh((uint32_t)(x >> 1), (uint32_t)(y >> 1)) & 255) >> 1) + (int32_t)(h & 31);
      else if (kd == CLAY) k = 236 + (int32_t)(h & 31);
      else if (kd == STONE) {
        const uint8_t up = y > 0 ? kind[((y - 1) >> 1) * GW + (x >> 1)] : STONE;
        const uint8_t dn = y < H - 1 ? kind[((y + 1) >> 1) * GW + (x >> 1)] : STONE;
        k = up != STONE ? 330 : dn != STONE ? 150 : 220 + (int32_t)(h & 31);
      } else if (kd == BURROW || kd == CRACK) k = 200 + (int32_t)(h & 31);
      else if (kd == AIR) k = 160 + y * 14;
      else if (kd == BASE) k = 220 + (int32_t)(h & 63);
      r = (r * k) >> 8;
      g = (g * k) >> 8;
      b = (b * k) >> 8;
      if (y >= SURF * 2 - 3 && y < SURF * 2) {
        const uint32_t gh = hsh((uint32_t)x, sseed + 17);
        const int32_t tall = 1 + (int32_t)(gh % 3u);
        if (y >= SURF * 2 - tall && (gh & 3) != 0) {
          r = 70 + (int32_t)((gh >> 8) & 31);
          g = 6;
          b = 16;
        }
      }
      if (kd == TOP || kd == TURF) {
        const int32_t rh = (int32_t)(hsh((uint32_t)(x >> 1), 300 + sseed) & 255);
        if ((rh & 15) < 2 && ((x + ((y * (rh >> 6)) >> 3)) & 7) == 0 && y < 26) {
          r += 30;
          g += 26;
          b += 40;
        }
      }
      const int32_t o = (y * W + x) * 3;
      BG[o] = (uint8_t)(r > 255 ? 255 : r);
      BG[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      BG[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  bgDirty = false;
}

static void readRow(int32_t gy, int32_t o) {
  for (int32_t cx = 0; cx < GW; cx++) {
    const int32_t i = gy * GW + cx;
    int32_t s = (((int32_t)wA[i] * (int32_t)icapA[i]) >> 16) - 16;
    if (s < 0) s = 0;
    else if (s > 239) s = 239;
    const int32_t c = cx * 4;
    CO[c + 3] = s;
    const uint8_t f = s ? 2 : 0;
    int32_t ga = daA[i] >> 3;
    int32_t gb = dbA[i] >> 3;
    if ((ga | gb) == 0) {
      CO[c] = 0;
      CO[c + 1] = 0;
      CO[c + 2] = 0;
      CF[cx] = f;
      continue;
    }
    if (ga > 255) ga = 255;
    if (gb > 255) gb = 255;
    const int32_t boost = 256 + (actA[i] << 1);
    const int32_t ka = (GLOW[ga] * boost) >> 8;
    const int32_t kb = (GLOW[gb] * boost) >> 8;
    CO[c] = (DYEA[0] * ka + DYEB[0] * kb) >> 8;
    CO[c + 1] = (DYEA[1] * ka + DYEB[1] * kb) >> 8;
    CO[c + 2] = (DYEA[2] * ka + DYEB[2] * kb) >> 8;
    CF[cx] = (uint8_t)(f | 1);
  }
  const int32_t hf = o >> 2;
  for (int32_t k = 0; k < 4; k++) {
    HR[o + k] = CO[k];
    HR[o + 63 * 4 + k] = CO[31 * 4 + k];
  }
  HF[hf] = CF[0];
  HF[hf + 63] = CF[31];
  for (int32_t c = 0; c < GW - 1; c++) {
    const int32_t p = c * 4;
    const int32_t qa = o + (2 * c + 1) * 4;
    const int32_t qb = qa + 4;
    const uint8_t f = CF[c] | CF[c + 1];
    if (f & 2) {
      const int32_t d = CO[p + 7] - CO[p + 3];
      HR[qa + 3] = CO[p + 3] + ((d * 64) >> 8);
      HR[qb + 3] = CO[p + 3] + ((d * 192) >> 8);
    } else {
      HR[qa + 3] = 0;
      HR[qb + 3] = 0;
    }
    if (f & 1) {
      for (int32_t k = 0; k < 3; k++) {
        const int32_t d = CO[p + 4 + k] - CO[p + k];
        HR[qa + k] = CO[p + k] + ((d * 64) >> 8);
        HR[qb + k] = CO[p + k] + ((d * 192) >> 8);
      }
    } else {
      HR[qa] = 0;
      HR[qa + 1] = 0;
      HR[qa + 2] = 0;
      HR[qb] = 0;
      HR[qb + 1] = 0;
      HR[qb + 2] = 0;
    }
    HF[hf + 2 * c + 1] = f;
    HF[hf + 2 * c + 2] = f;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  if (bgDirty) paintSoil();
  int32_t cur = -2;
  int32_t s0 = 0;
  int32_t s1 = W * 4;
  for (int32_t y = 0; y < H; y++) {
    const int32_t ya = YA[y];
    const int32_t yw = YW[y];
    if (ya != cur) {
      if (ya == cur + 1) {
        const int32_t t = s0;
        s0 = s1;
        s1 = t;
      } else
        readRow(ya, s0);
      readRow(ya + 1, s1);
      cur = ya;
    }
    const bool top = y < SURF * 2;
    for (int32_t x = 0; x < W; x++) {
      const int32_t p0 = s0 + x * 4;
      const int32_t p1 = s1 + x * 4;
      const int32_t o = (y * W + x) * 3;
      int32_t r = BG[o];
      int32_t g = BG[o + 1];
      int32_t b = BG[o + 2];
      const int32_t f = HF[(s0 >> 2) + x] | HF[(s1 >> 2) + x];
      if (f) {
        if (f & 2) {
          const int32_t s = HR[p0 + 3] + (((HR[p1 + 3] - HR[p0 + 3]) * yw) >> 8);
          const int32_t dk = 256 - (s >> 2);
          r = (r * dk) >> 8;
          g = (g * dk) >> 8;
          b = (b * dk) >> 8;
        }
        if (f & 1) {
          r += HR[p0] + (((HR[p1] - HR[p0]) * yw) >> 8);
          g += HR[p0 + 1] + (((HR[p1 + 1] - HR[p0 + 1]) * yw) >> 8);
          b += HR[p0 + 2] + (((HR[p1 + 2] - HR[p0 + 2]) * yw) >> 8);
          if (r > 255) r = 255;
          if (g > 255) g = 255;
          if (b > 255) b = 255;
        }
      }
      if (top) {
        FB[o] = (uint8_t)r;
        FB[o + 1] = (uint8_t)g;
        FB[o + 2] = (uint8_t)b;
      } else
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t c = x >> 1;
    const int32_t p = pond[c];
    if (p <= 0) continue;
    const int32_t y = SURF * 2 - 1;
    const int32_t o = (y * W + x) * 3;
    int32_t ga = pa[c] >> 4;
    int32_t gb = pb[c] >> 4;
    ga = ga > 255 ? 255 : ga;
    gb = gb > 255 ? 255 : gb;
    const int32_t sh = p > 2000 ? 255 : p >> 3;
    const int32_t r = FB[o] + ((DYEA[0] * GLOW[ga] + DYEB[0] * GLOW[gb]) >> 8) + (sh >> 3);
    const int32_t g = FB[o + 1] + ((DYEA[1] * GLOW[ga] + DYEB[1] * GLOW[gb]) >> 8) + (sh >> 3);
    const int32_t b = FB[o + 2] + ((DYEA[2] * GLOW[ga] + DYEB[2] * GLOW[gb]) >> 8) + (sh >> 2);
    FB[o] = (uint8_t)(r > 255 ? 255 : r);
    FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
    FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
  }
  for (int32_t d = 0; d < NDROP; d++) {
    if (!ddv[d]) continue;
    const int32_t x = ddx[d];
    const int32_t kd = ddv[d] - 1;
    for (int32_t k = 0; k < 2; k++) {
      const int32_t y = ddy[d] - k;
      if (y < 0 || y >= SURF * 2) continue;
      const int32_t o = (y * W + x) * 3;
      const int32_t v = k == 0 ? 120 : 60;
      const int32_t r = kd == 1 ? (DYEA[0] * v) >> 8 : kd == 2 ? (DYEB[0] * v) >> 8 : v >> 1;
      const int32_t g = kd == 1 ? (DYEA[1] * v) >> 8 : kd == 2 ? (DYEB[1] * v) >> 8 : v >> 1;
      const int32_t b = kd == 1 ? (DYEA[2] * v) >> 8 : kd == 2 ? (DYEB[2] * v) >> 8 : (v * 3) >> 2;
      FB[o] = (uint8_t)imin(255, FB[o] + r);
      FB[o + 1] = (uint8_t)imin(255, FB[o + 1] + g);
      FB[o + 2] = (uint8_t)imin(255, FB[o + 2] + b);
    }
  }
  for (int32_t y = 0; y < SURF * 2; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t k = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  PFCanvas::present();
}

}  // namespace Tracer
