// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pentimento
// Author:  patternflow-lab
// Lineage: original, pattern round 477; flakes are cells of a jittered Voronoi grid, one grid per coat, with their edges bent by two octaves of value noise.
// Twin:    incoming/pattern-study/patterns/pentimento.js (the JavaScript is the source of truth)
//
// The device's copy of Pentimento, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. Every LED keeps a stack of up to eight coat numbers with its count and
// its top coat, and the flake lifting it with how far it lies from that
// flake's edge. A step, 60 a second, tries a few LEDs for a new flake and
// drops the flakes that are done. Then the chips fall and the painter lays a
// row or two. A new flake walks a box round the LED it started on and asks of
// each LED which crack cell it falls in: two octaves of value noise bend the
// point, and the nearest of nine jittered seeds names the cell. A frame shades
// each LED's top coat by one hash of grain and by its height against the LEDs
// up and to the left. The flakes' cracks and rolled rims go over that, and the
// chips go last. setup() builds the sine and allocates the stacks and the
// frame (120 KB) once; the first update() paints the old coats and runs 120 s
// of flaking. No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Pentimento {
const char* NAME = "Pentimento";
const char* const KNOB_LABELS[4] = {"Coats", "Craze", "Damp", "Repair"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t SD = 8;       // stack slots an LED keeps: the plaster and up to seven coats
constexpr int32_t TICK = 16667;  // microseconds a step, 60 steps a second
constexpr int32_t PRE = 7200;    // steps run before the first frame, 120 s
constexpr int MAXF = 32;         // flakes lifting at once
constexpr int MAXC = 48;         // chips falling at once
constexpr int32_t NPAL = 10;

float coatsK = 0.0f, crazeK = 2.0f, dampK = 0.0f, repairK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
// the paints, in the order the house's taste drifts round them
static const int32_t PAL[30] = {
    232, 100, 78,   // coral
    226, 176, 52,   // mustard
    166, 204, 72,   // lime
    52,  168, 112,  // sea green
    30,  150, 146,  // teal
    84,  164, 226,  // sky
    58,  96,  202,  // cobalt
    148, 124, 214,  // lavender
    222, 114, 162,  // rose
    196, 64,  62,   // brick
};
static const int32_t NEUTRAL[6] = {
    238, 220, 168,  // cream
    226, 232, 224,  // off-white
};
static const int32_t PLASTER[3] = {146, 142, 134};

// every LED: its stack of coats (slot 0 the plaster), how many, the top one, the flake lifting it, and that flake's edge
static uint8_t* STK = nullptr;
static uint8_t* NN = nullptr;
static uint8_t* TOP = nullptr;
static uint8_t* FL = nullptr;
static uint8_t* DS = nullptr;
static uint8_t* FB = nullptr;
static int32_t COL[W];  // the coats in each column, summed

// every coat's colour, and the seed of its cracks and its grain
static int32_t CR[256], CG[256], CB[256];
static uint32_t CSEED[256];
// the step it went on, and with what
static int32_t CBIRTH[256];
static uint8_t CKIND[256];  // 0 plaster, 1 rolled, 2 brushed
static int32_t CUSE[256];   // the LEDs that hold it

// the flakes
static int32_t FCOAT[MAXF], FX0[MAXF], FY0[MAXF], FX1[MAXF], FY1[MAXF];
static int32_t FT[MAXF];    // steps since it started; -1 free
static int32_t FCRK[MAXF];  // steps of cracking
static int32_t FLFT[MAXF];  // steps of lifting
static int32_t FCNT[MAXF], FMD[MAXF], FSX[MAXF], FSY[MAXF];

// the chips falling: place and speed in 256ths of an LED, colour, spin
static int32_t KX[MAXC], KY[MAXC], KVX[MAXC], KVY[MAXC];
static int32_t KR[MAXC], KG[MAXC], KB[MAXC], KPH[MAXC], KSP[MAXC], KSZ[MAXC];

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0, t = 0, cap = 4, wear = 0, era = 0, cnext = 1;
static int32_t mode = 0, pend = 0, rest = 0, px0 = 0, px1 = 0, py = 0, py0 = 0, py1 = 0, pcoat = 0, pspeed = 0, prow = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;

static bool ready() { return FB; }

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
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
// the floor of a / b for b above zero, as the JavaScript's Math.floor takes it
static inline int32_t floorDiv(int32_t a, int32_t b) {
  const int32_t q = a / b;
  return (a % b != 0 && a < 0) ? q - 1 : q;
}
// angles are 65536ths of a turn
static inline int32_t sinA(int32_t a) { return SIN[(a >> 4) & 4095]; }

// an integer hash of a seed and a grid cell
static inline uint32_t hash3(uint32_t sd, int32_t i, int32_t j) {
  uint32_t h = sd ^ ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)j * 0x165667b1u);
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h ^= h >> 13;
  h = h * 0xc2b2ae35u;
  h ^= h >> 16;
  return h;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t tt = Q24 - x2 / 72;
      tt = Q24 - ((x2 * tt) / Q24) / 42;
      tt = Q24 - ((x2 * tt) / Q24) / 20;
      tt = Q24 - ((x2 * tt) / Q24) / 6;
      SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  if (!STK) STK = (uint8_t*)PFMem::alloc(N * SD);
  if (!NN) NN = (uint8_t*)PFMem::alloc(N);
  if (!TOP) TOP = (uint8_t*)PFMem::alloc(N);
  if (!FL) FL = (uint8_t*)PFMem::alloc(N);
  if (!DS) DS = (uint8_t*)PFMem::alloc(N);
  if (!FB) FB = (uint8_t*)PFMem::alloc(N * 3);
  if (!STK || !NN || !TOP || !FL || !DS) FB = nullptr;
  inited = false;
  tacc = 0;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(coatsK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(crazeK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(dampK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(repairK * 4096.0f)));
}

static inline int32_t capOf(int32_t k1) { return 2 + (((k1 + 4096) * 4 + 4096) >> 13); }  // coats over the plaster, 2 to 6
static inline int32_t spacingOf(int32_t k2) { return 4 + ((k2 * 18 + 4096) >> 13); }        // the crack grid, 4 to 22 LEDs

// -------- coats --------

static int32_t newCoat(int32_t r, int32_t g, int32_t b, uint8_t kind) {
  int32_t c = cnext;
  for (int k = 0; k < 255; k++) {
    if (CUSE[c] == 0) break;
    c = c == 255 ? 1 : c + 1;
  }
  cnext = c == 255 ? 1 : c + 1;
  CR[c] = r;
  CG[c] = g;
  CB[c] = b;
  CSEED[c] = nextR();
  CBIRTH[c] = t;
  CKIND[c] = kind;
  return c;
}

// a colour off the house's drifting taste, clear of the colour it goes over
static void eraColour(int32_t under, int32_t* out) {
  for (int tries = 0; tries < 4; tries++) {
    era = (era + 256 + rndInt(512)) % (NPAL * 256);
    int32_t r, g, b;
    if (rndInt(10) == 0) {
      const int32_t n = rndInt(2) * 3;
      r = NEUTRAL[n];
      g = NEUTRAL[n + 1];
      b = NEUTRAL[n + 2];
    } else {
      const int32_t a = (era >> 8) * 3;
      const int32_t z = (((era >> 8) + 1) % NPAL) * 3;
      const int32_t f = era & 255;
      r = (PAL[a] * (256 - f) + PAL[z] * f) >> 8;
      g = (PAL[a + 1] * (256 - f) + PAL[z + 1] * f) >> 8;
      b = (PAL[a + 2] * (256 - f) + PAL[z + 2] * f) >> 8;
    }
    if (iabs(r - CR[under]) + iabs(g - CG[under]) + iabs(b - CB[under]) >= 150) {
      out[0] = r;
      out[1] = g;
      out[2] = b;
      return;
    }
  }
  out[0] = 255 - CR[under];
  out[1] = 255 - CG[under];
  out[2] = 255 - CB[under];
}

static void push(int32_t i, int32_t c) {
  const int32_t base = i * SD;
  while (NN[i] - 1 >= cap) {
    // the oldest coats over the plaster are lost under the others, as many as it takes to keep to Coats
    const int32_t lost = STK[base + 1];
    for (int32_t k = 1; k < NN[i] - 1; k++) STK[base + k] = STK[base + k + 1];
    NN[i]--;
    CUSE[lost]--;
    COL[i & 63]--;
  }
  STK[base + NN[i]] = (uint8_t)c;
  NN[i]++;
  TOP[i] = (uint8_t)c;
  CUSE[c]++;
  COL[i & 63]++;
}

static void pop(int32_t i) {
  CUSE[TOP[i]]--;
  NN[i]--;
  TOP[i] = STK[i * SD + NN[i] - 1];
  COL[i & 63]--;
}

// -------- flakes --------

// which crack cell of coat sd the LED at x, y falls in, as gx * 4096 + gy
static int32_t cellOf(uint32_t sd, int32_t x, int32_t y, int32_t s) {
  // two octaves of value noise bend the cell edges
  int32_t wx = x << 8;
  int32_t wy = y << 8;
  for (int o = 0; o < 2; o++) {
    const int32_t sh = o == 0 ? 3 : 2;
    const int32_t m = (1 << sh) - 1;
    const int32_t cx = x >> sh;
    const int32_t cy = y >> sh;
    const int32_t fx = x & m;
    const int32_t fy = y & m;
    const int32_t gx = m + 1 - fx;
    const int32_t gy = m + 1 - fy;
    const uint32_t s0 = sd ^ (o == 0 ? 0x9e3779b9u : 0x7f4a7c15u);
    const uint32_t h00 = hash3(s0, cx, cy);
    const uint32_t h10 = hash3(s0, cx + 1, cy);
    const uint32_t h01 = hash3(s0, cx, cy + 1);
    const uint32_t h11 = hash3(s0, cx + 1, cy + 1);
    const int32_t ax = ((int32_t)(h00 & 255) - 128) * gx * gy + ((int32_t)(h10 & 255) - 128) * fx * gy +
                       ((int32_t)(h01 & 255) - 128) * gx * fy + ((int32_t)(h11 & 255) - 128) * fx * fy;
    const int32_t ay = ((int32_t)((h00 >> 8) & 255) - 128) * gx * gy + ((int32_t)((h10 >> 8) & 255) - 128) * fx * gy +
                       ((int32_t)((h01 >> 8) & 255) - 128) * gx * fy + ((int32_t)((h11 >> 8) & 255) - 128) * fx * fy;
    // ax / (2^sh)^2 is -128..127; the first octave moves an edge by up to s/3, the second by s/6
    const int32_t amp = o == 0 ? (s << 8) / 3 : (s << 8) / 6;
    wx += ((ax / (1 << (2 * sh))) * amp) / 128;
    wy += ((ay / (1 << (2 * sh))) * amp) / 128;
  }
  const int32_t S8 = s << 8;
  const int32_t gx = floorDiv(wx, S8);
  const int32_t gy = floorDiv(wy, S8);
  int32_t best = 0x7fffffff;
  int32_t key = 0;
  for (int32_t j = gy - 1; j <= gy + 1; j++) {
    for (int32_t i = gx - 1; i <= gx + 1; i++) {
      const uint32_t h = hash3(sd, i, j);
      const int32_t sx = i * S8 + (int32_t)(h & 255) * s;
      const int32_t sy = j * S8 + (int32_t)((h >> 8) & 255) * s;
      const int32_t dx = (wx - sx) >> 2;
      const int32_t dy = (wy - sy) >> 2;
      const int32_t d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        key = (i + 2048) * 4096 + (j + 2048);
      }
    }
  }
  return key;
}

static void freeFlake(int f) {
  const uint8_t id = (uint8_t)(f + 1);
  for (int32_t y = FY0[f]; y <= FY1[f]; y++) {
    for (int32_t x = FX0[f]; x <= FX1[f]; x++) {
      const int32_t i = y * W + x;
      if (FL[i] == id) {
        FL[i] = 0;
        DS[i] = 0;
      }
    }
  }
  FT[f] = -1;
}

static void startFlake(int32_t x0, int32_t y0) {
  int f = -1;
  for (int k = 0; k < MAXF; k++) {
    if (FT[k] < 0) {
      f = k;
      break;
    }
  }
  if (f < 0) return;
  const int32_t i0 = y0 * W + x0;
  const int32_t c = TOP[i0];
  const int32_t n0 = NN[i0];
  const uint32_t sd = CSEED[c];
  const int32_t s = spacingOf(k2V);
  const int32_t target = cellOf(sd, x0, y0, s);
  // now and then a whole sheet comes away: the cell and its four neighbours
  const bool sheet = rndInt(40) == 0;
  const int32_t R = sheet ? 3 * s : 2 * s;
  const int32_t xa = imax(0, x0 - R);
  const int32_t xb = imin(W - 1, x0 + R);
  const int32_t ya = imax(0, y0 - R);
  const int32_t yb = imin(H - 1, y0 + R);
  const uint8_t id = (uint8_t)(f + 1);
  const int32_t tgx = target >> 12;
  const int32_t tgy = target & 4095;
  int32_t cnt = 0, mx0 = W, my0 = H, mx1 = -1, my1 = -1, sx = 0, sy = 0;
  for (int32_t y = ya; y <= yb; y++) {
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t i = y * W + x;
      if (FL[i] != 0 || TOP[i] != c || NN[i] != n0) continue;
      const int32_t k = cellOf(sd, x, y, s);
      if (k != target) {
        if (!sheet) continue;
        const int32_t dgx = iabs((k >> 12) - tgx);
        const int32_t dgy = iabs((k & 4095) - tgy);
        if (dgx + dgy > 1) continue;
      }
      FL[i] = id;
      cnt++;
      sx += x;
      sy += y;
      if (x < mx0) mx0 = x;
      if (x > mx1) mx1 = x;
      if (y < my0) my0 = y;
      if (y > my1) my1 = y;
    }
  }
  FX0[f] = mx0;
  FY0[f] = my0;
  FX1[f] = mx1;
  FY1[f] = my1;
  if (cnt < 3) {
    if (cnt > 0) freeFlake(f);
    FT[f] = -1;
    return;
  }
  // how far each LED of the flake lies from its edge, two chamfer passes
  int32_t md = 0;
  for (int32_t y = my0; y <= my1; y++) {
    for (int32_t x = mx0; x <= mx1; x++) {
      const int32_t i = y * W + x;
      if (FL[i] != id) continue;
      int32_t d = 31;
      if (x == 0 || FL[i - 1] != id || x == W - 1 || FL[i + 1] != id || y == 0 || FL[i - W] != id || y == H - 1 || FL[i + W] != id) {
        d = 0;
      } else {
        if (DS[i - 1] + 1 < d) d = DS[i - 1] + 1;
        if (DS[i - W] + 1 < d) d = DS[i - W] + 1;
      }
      DS[i] = (uint8_t)d;
    }
  }
  for (int32_t y = my1; y >= my0; y--) {
    for (int32_t x = mx1; x >= mx0; x--) {
      const int32_t i = y * W + x;
      if (FL[i] != id) continue;
      int32_t d = DS[i];
      if (x < W - 1 && FL[i + 1] == id && DS[i + 1] + 1 < d) d = DS[i + 1] + 1;
      if (y < H - 1 && FL[i + W] == id && DS[i + W] + 1 < d) d = DS[i + W] + 1;
      DS[i] = (uint8_t)d;
      if (d > md) md = d;
    }
  }
  FCOAT[f] = c;
  FT[f] = 0;
  FCRK[f] = 30 + rndInt(60);
  FLFT[f] = (sheet ? 150 : 60) + rndInt(120);
  FCNT[f] = cnt;
  FMD[f] = md;
  FSX[f] = sx;
  FSY[f] = sy;
}

static void spawnChip(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, bool big) {
  int k = -1;
  for (int j = 0; j < MAXC; j++) {
    if (KSZ[j] == 0) {
      k = j;
      break;
    }
  }
  if (k < 0) return;
  KX[k] = x << 8;
  KY[k] = y << 8;
  KVX[k] = rndInt(96) - 48;
  KVY[k] = rndInt(64);
  KR[k] = r;
  KG[k] = g;
  KB[k] = b;
  KPH[k] = rndInt(65536);
  KSP[k] = 900 + rndInt(2200);
  KSZ[k] = big ? 3 : 2;
}

static void dropFlake(int f) {
  const uint8_t id = (uint8_t)(f + 1);
  const int32_t c = FCOAT[f];
  for (int32_t y = FY0[f]; y <= FY1[f]; y++) {
    for (int32_t x = FX0[f]; x <= FX1[f]; x++) {
      const int32_t i = y * W + x;
      if (FL[i] != id) continue;
      pop(i);
      FL[i] = 0;
      DS[i] = 0;
    }
  }
  wear += FCNT[f];
  // the flake breaks as it falls
  const int32_t n = imin(4, 1 + FCNT[f] / 40);
  const int32_t cx = FSX[f] / FCNT[f];
  const int32_t cy = FSY[f] / FCNT[f];
  for (int32_t k = 0; k < n; k++) {
    const int32_t x = imax(0, imin(W - 1, cx + rndInt(7) - 3));
    const int32_t y = imax(0, imin(H - 1, cy + rndInt(7) - 3));
    spawnChip(x, y, CR[c], CG[c], CB[c], FCNT[f] > 60);
  }
  FT[f] = -1;
}

// how likely the LED at i is to start a flake this try, in 65536ths
static int32_t hazard(int32_t i, int32_t x, int32_t y) {
  const int32_t c = TOP[i];
  const int32_t n = NN[i];
  // the damp climbs from the floor; above its line the wall flakes a quarter as often
  const int32_t line = H - (((k3V + 4096) * H) >> 13);
  int32_t h = y >= line ? 2400 : 600;
  // fresh paint holds; it takes about a minute to grow brittle
  const int32_t age = t - CBIRTH[c];
  h = (h * (512 + imin(3584, age))) >> 12;
  // an edge already lifting or a hole next to it makes the coat let go far more easily
  bool edge = false;
  if ((x > 1 && NN[i - 2] < n) || (x < W - 2 && NN[i + 2] < n) || (y > 1 && NN[i - 2 * W] < n) || (y < H - 2 && NN[i + 2 * W] < n)) edge = true;
  if ((x > 0 && NN[i - 1] < n) || (x < W - 1 && NN[i + 1] < n) || (y > 0 && NN[i - W] < n) || (y < H - 1 && NN[i + W] < n)) edge = true;
  if (edge) h *= 6;
  // the coat at the bottom of a hole lets go along the hole's wall, so holes go down in terraces
  else if ((x > 0 && NN[i - 1] > n) || (x < W - 1 && NN[i + 1] > n) || (y > 0 && NN[i - W] > n) || (y < H - 1 && NN[i + W] > n)) h *= 3;
  return h;
}

// -------- the painter --------

static void startRepair(int32_t md) {
  mode = md;
  int32_t rgb[3];
  if (md == 1) {
    // a roller band over the most worn stretch of wall
    const int32_t w = 12 + rndInt(12);
    int32_t best = 0x7fffffff;
    int32_t bx = 0;
    for (int32_t x = 0; x + w <= W; x += 2) {
      int32_t s = 0;
      for (int32_t xx = x; xx < x + w; xx++) s += COL[xx];
      s = (s * 64) / w + rndInt(192);
      if (s < best) {
        best = s;
        bx = x;
      }
    }
    px0 = bx;
    px1 = bx + w - 1;
    // the painter mostly rolls the full height, and now and then only from a little above the damp down to the floor
    const int32_t line = H - (((k3V + 4096) * H) >> 13);
    py0 = (line > H - 24 || rndInt(3) != 0) ? 0 : imax(0, line - 8 - rndInt(24));
    py1 = H - 1;
    const int32_t u = TOP[64 * W + bx + (w >> 1)];
    eraColour(u, rgb);
    pcoat = newCoat(rgb[0], rgb[1], rgb[2], 1);
    pspeed = 176;
  } else if (md == 2) {
    // a brushed patch over the most worn of a dozen spots, close to the colour around it
    int32_t bi = rndInt(N);
    for (int k = 0; k < 11; k++) {
      const int32_t i = rndInt(N);
      if (NN[i] < NN[bi]) bi = i;
    }
    const int32_t cx = bi & 63;
    const int32_t cy = bi >> 6;
    const int32_t w = 12 + rndInt(14);
    const int32_t h = 12 + rndInt(20);
    px0 = imax(0, cx - (w >> 1));
    px1 = imin(W - 1, cx + (w >> 1));
    py0 = imax(0, cy - (h >> 1));
    py1 = imin(H - 1, cy + (h >> 1));
    // match the coat at the patch's least worn corner, and miss a little
    int32_t best = py0 * W + px0;
    if (NN[py0 * W + px1] > NN[best]) best = py0 * W + px1;
    if (NN[py1 * W + px0] > NN[best]) best = py1 * W + px0;
    if (NN[py1 * W + px1] > NN[best]) best = py1 * W + px1;
    const int32_t u = TOP[best];
    const int32_t m = 220 + rndInt(72);
    int32_t r = (CR[u] * m) >> 8;
    int32_t g = (CG[u] * m) >> 8;
    int32_t b = (CB[u] * m) >> 8;
    if (u == 0) {
      eraColour(0, rgb);
      r = rgb[0];
      g = rgb[1];
      b = rgb[2];
    }
    pcoat = newCoat(imin(255, r), imin(255, g), imin(255, b), 2);
    pspeed = 96;
  } else {
    // the whole wall
    px0 = 0;
    px1 = W - 1;
    py0 = 0;
    py1 = H - 1;
    eraColour(TOP[64 * W + 32], rgb);
    pcoat = newCoat(rgb[0], rgb[1], rgb[2], 1);
    pspeed = 112;
  }
  py = py0 << 8;
  prow = py0;
}

static void paintRow(int32_t y) {
  const int32_t c = pcoat;
  const uint32_t sd = CSEED[c];
  // a hand-rolled edge wanders by an LED
  int32_t xa = px0;
  int32_t xb = px1;
  if (mode != 3) {
    const uint32_t h = hash3(sd, y >> 2, 77);
    if (xa > 0) xa += (h & 3) == 0 ? -1 : (h & 3) == 3 ? 1 : 0;
    if (xb < W - 1) xb += ((h >> 2) & 3) == 0 ? -1 : ((h >> 2) & 3) == 3 ? 1 : 0;
  }
  for (int32_t x = xa; x <= xb; x++) {
    const int32_t i = y * W + x;
    if (FL[i] != 0) freeFlake(FL[i] - 1);
    push(i, c);
  }
  wear -= xb - xa + 1;
}

static void painter() {
  if (mode == 0) {
    if (rest > 0) {
      rest--;
      return;
    }
    if (pend == 0) {
      if (wear < 1100) return;
      // which way the painter mends this time
      const int32_t k4 = k4V;
      const int32_t pp = k4 <= 0 ? 600 + ((-k4 * 3300) >> 12) : imax(0, 600 - ((k4 * 600) >> 12));
      // the whole wall only when the knob asks for it: it grows with the square of the turn
      const int32_t pf = k4 > 0 ? (((k4 * k4) >> 12) * 3000) >> 12 : 0;
      const int32_t u = rndInt(4096);
      pend = u < pp ? 2 : u < pp + pf ? 3 : 1;
    }
    if (pend == 3 && wear < 2600) return;
    startRepair(pend);
    pend = 0;
    return;
  }
  py += pspeed;
  while (prow <= py1 && prow <= (py >> 8)) {
    paintRow(prow);
    prow++;
  }
  if (prow > py1) {
    const bool brush = mode == 2;
    mode = 0;
    if (wear < 0) wear = 0;
    // the painter rests between jobs, longer after a bigger one, so a wet wall can get ahead of the rolling;
    // with a brush in hand there is hardly a pause between patches
    rest = brush ? 30 + rndInt(90) : 120 + imin(480, ((px1 - px0 + 1) * (py1 - py0 + 1)) >> 4) + rndInt(240);
  }
}

// -------- a step --------

static void step() {
  t++;
  cap = capOf(k1V);
  // tries at starting a flake
  const int32_t tries = 2 + ((k3V + 4096) >> 11);
  const int32_t scale = k3V < -2048 ? 1 : 2;
  for (int32_t q = 0; q < tries; q++) {
    const int32_t i = rndInt(N);
    const int32_t r = rndInt(65536);
    if (FL[i] != 0 || NN[i] <= 1) continue;
    const int32_t x = i & 63;
    const int32_t y = i >> 6;
    if (r * scale < hazard(i, x, y)) startFlake(x, y);
  }
  for (int f = 0; f < MAXF; f++) {
    if (FT[f] < 0) continue;
    FT[f]++;
    if (FT[f] >= FCRK[f] + FLFT[f]) dropFlake(f);
  }
  for (int k = 0; k < MAXC; k++) {
    if (KSZ[k] == 0) continue;
    KVY[k] += 3;
    KVY[k] -= KVY[k] >> 5;
    KX[k] += KVX[k] + (sinA(KPH[k] >> 1) >> 9);
    KY[k] += KVY[k];
    KPH[k] = (KPH[k] + KSP[k]) & 65535;
    if (KY[k] >= (H + 3) << 8 || KX[k] < -(4 << 8) || KX[k] >= (W + 4) << 8) KSZ[k] = 0;
  }
  painter();
}

static void begin() {
  seed = rnd32() | 1u;
  t = 0;
  wear = 0;
  mode = 0;
  pend = 0;
  rest = 0;
  cnext = 1;
  era = rndInt(NPAL * 256);
  cap = capOf(k1V);
  for (int c = 0; c < 256; c++) CUSE[c] = 0;
  CR[0] = PLASTER[0];
  CG[0] = PLASTER[1];
  CB[0] = PLASTER[2];
  CSEED[0] = nextR();
  CBIRTH[0] = 0;
  CKIND[0] = 0;
  for (int x = 0; x < W; x++) COL[x] = 0;
  for (int32_t i = 0; i < N; i++) {
    STK[i * SD] = 0;
    NN[i] = 1;
    TOP[i] = 0;
    FL[i] = 0;
    DS[i] = 0;
    COL[i & 63]++;
  }
  CUSE[0] = N;
  for (int f = 0; f < MAXF; f++) FT[f] = -1;
  for (int k = 0; k < MAXC; k++) KSZ[k] = 0;
  // the wall as it was painted, coat after whole coat, long ago
  int32_t rgb[3];
  for (int32_t k = 0; k < cap; k++) {
    eraColour(TOP[0], rgb);
    const int32_t c = newCoat(rgb[0], rgb[1], rgb[2], 1);
    CBIRTH[c] = -20000;
    for (int32_t i = 0; i < N; i++) push(i, c);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &coatsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crazeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dampK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &repairK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
    for (int32_t k = 0; k < PRE; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t i = y * W + x;
      const int32_t c = TOP[i];
      const int32_t n = NN[i];
      int32_t r = CR[c];
      int32_t g = CG[c];
      int32_t b = CB[c];
      // the paint's own grain: a roller's stipple, a brush's streaks, the plaster's sand
      const uint8_t kind = CKIND[c];
      const uint32_t th = kind == 1 ? hash3(CSEED[c], x, y >> 1) : kind == 2 ? hash3(CSEED[c], x >> 2, y) : hash3(CSEED[c], x, y);
      int32_t m = 256 + ((int32_t)(th >> 27) - 16) * (kind == 0 ? 3 : 1);
      // light from the upper left: a raised edge catches it, the step below a coat lies in its shadow
      const int32_t nu = (x > 0 && y > 0) ? NN[i - W - 1] : n;
      const int32_t nu2 = (x > 1 && y > 1) ? NN[i - 2 * W - 2] : nu;
      if (nu > n) m = (m * 128) >> 8;
      else if (nu2 > n) m = (m * 196) >> 8;
      else if (n > nu) m = (m * 330) >> 8;
      // and the wall dims a little away from it
      m = (m * (276 - ((x + y) >> 2))) >> 8;
      const int32_t fl = FL[i];
      if (fl != 0) {
        const int f = fl - 1;
        const int32_t tt = FT[f];
        const int32_t d = DS[i];
        if (tt < FCRK[f]) {
          // the crack opens round the flake, a few LEDs at a time
          if (d == 0 && ((int32_t)(hash3(CSEED[c], x, y) & 255) * FCRK[f]) >> 8 < tt) m = (m * 100) >> 8;
        } else {
          // the rim rolls up from the edge inward: behind the roll the coat below shows, in the roll's shadow next to it,
          // and the roll shows the pale back of the paint, caught by the light
          const int32_t u = ((tt - FCRK[f]) * 4096) / FLFT[f];
          const int32_t roll = (u * (FMD[f] + 1)) >> 12;
          if (d < roll) {
            const int32_t uc = STK[i * SD + n - 2];
            r = CR[uc];
            g = CG[uc];
            b = CB[uc];
            m = d == roll - 1 ? (m * 120) >> 8 : (m * 236) >> 8;
          } else if (d == roll) {
            r = 214;
            g = 204;
            b = 186;
            m = (m * 300) >> 8;
          }
        }
      }
      const int32_t rr = (r * m) >> 8;
      const int32_t gg = (g * m) >> 8;
      const int32_t bb = (b * m) >> 8;
      uint8_t* px = FB + i * 3;
      px[0] = (uint8_t)(rr > 255 ? 255 : rr);
      px[1] = (uint8_t)(gg > 255 ? 255 : gg);
      px[2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
  // the chips, tumbling: the painted face, then the pale back, edge on between
  for (int k = 0; k < MAXC; k++) {
    const int32_t sz = KSZ[k];
    if (sz == 0) continue;
    const int32_t s = sinA(KPH[k]);
    const int32_t a = s < 0 ? -s : s;
    const int32_t lum = 70 + ((a * 186) >> 14);
    int32_t r, g, b;
    if (s >= 0) {
      r = (KR[k] * lum) >> 8;
      g = (KG[k] * lum) >> 8;
      b = (KB[k] * lum) >> 8;
    } else {
      r = (214 * lum) >> 8;
      g = (204 * lum) >> 8;
      b = (186 * lum) >> 8;
    }
    const int32_t x0 = KX[k] >> 8;
    const int32_t y0 = KY[k] >> 8;
    // edge on, the chip is one LED tall
    const int32_t hgt = a < 5000 ? 1 : sz;
    for (int32_t dy = 0; dy < hgt; dy++) {
      for (int32_t dx = 0; dx < sz; dx++) {
        const int32_t x = x0 + dx;
        const int32_t y = y0 + dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        uint8_t* px = FB + (y * W + x) * 3;
        px[0] = (uint8_t)r;
        px[1] = (uint8_t)g;
        px[2] = (uint8_t)b;
      }
    }
  }
  for (int32_t y = 0; y < FRAME_H; y++) {
    const uint8_t* px = FB + y * W * 3;
    for (int32_t x = 0; x < FRAME_W; x++) {
      PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
      px += 3;
    }
  }
  PFCanvas::present();
}
}  // namespace Pentimento
