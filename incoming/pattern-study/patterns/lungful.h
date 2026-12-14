// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lungful
// Author:  patternflow-lab
// Lineage: the play parachute, its swell and its "mushroom", where the cloth is brought down to the floor behind a lift and the trapped air holds it up; original code, pattern round 480.
// Twin:    incoming/pattern-study/patterns/lungful.js (the JavaScript is the source of truth)
//
// The device's copy of Lungful, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves the hands, sets the rim's cells from them,
// lets the air in or out under the rim, and moves the cloth's 1,041 inside
// cells twice, each half step one pass that reads the old heights and speeds
// and writes the new ones into a second pair of buffers. A frame reads each
// cell's light from a table by its slope, works out the clouds' shade at the
// corners of 8 by 8 LED blocks every fourth step, and then for each column of
// LEDs fills short tables down the cloth's rows (height, light, sheen and the
// clouds' shade) and walks the cloth from front to back three quarters of a
// cell at a time, filling the rows each sample rises above; the lawn takes the
// rest of the column. setup() builds the tables and allocates about 67 KB once;
// the first update() settles 4 s of cloth. No libm call runs, and nothing is
// allocated after setup(). work.ts puts the opening at about 7.6 ms on the board.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Lungful {
const char* NAME = "Lungful";
const char* const KNOB_LABELS[4] = {"Hands", "Lift", "Slack", "Palette"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = 41;           // the cloth's grid
constexpr int32_t C = 20;           // its middle
constexpr int32_t NN = N * N;
constexpr int32_t RG2 = 380;        // the cloth's radius squared, cells (19.5)
constexpr int32_t RIM2 = 332;       // past this radius squared a cell is rim (18.2)
constexpr int32_t RGQ = 19968;      // the radius, 1024ths of a cell
constexpr int32_t TICK = 16667;     // microseconds a step, 60 a second
constexpr int32_t H0 = 6 << 10;     // the waist, 1024ths of a cell
constexpr int32_t HMAX = 78 << 10;
constexpr int32_t PRE = 240;        // steps settled before the first frame
constexpr int32_t NM = 81;          // the gore map, half cells
constexpr int32_t G = 8;            // gores
constexpr int32_t S8 = 407;         // LEDs a cell, 256ths
constexpr int32_t SINE = 169;       // the view's elevation, sine and cosine, 256ths
constexpr int32_t COSE = 192;
constexpr int32_t CY8 = 100 << 8;   // the row the cloth's middle stands on, 256ths
constexpr int32_t KY = (S8 * COSE) >> 8;  // LEDs up for a cell of height, 256ths

float handsK = 0.0f, liftK = 2.0f, slackK = 0.0f, paletteK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t ATN[257];    // the arctangent of t/256, 4096ths of a turn
static int16_t SMO[257];    // smoothstep, 256ths in and out
static int32_t SEAMT[256];  // half a seam's width, as a share of a gore in 65536ths, by the radius in eighths
static int32_t GC[G * 3];
static int32_t TOP[W];
// the ground in sun and in full shade: sand under the silk, a lawn under the play colours, dry summer grass under the wheel
static const int32_t GND_SAND[6] = {100, 88, 60, 34, 34, 40};
static const int32_t GND_LAWN[6] = {42, 70, 28, 12, 22, 22};
static const int32_t GND_DRY[6] = {76, 70, 30, 24, 26, 22};
static int32_t GD[6];
static int32_t LAWN[64 * 3];  // this frame's ground from full sun to full shade, by the shade in quarters
constexpr int32_t TS = 343;   // how far back a cell of height throws its shadow, 256ths (the sun's depth over its height)
constexpr int32_t CW = 9;     // the clouds' shade at the corners of 8 x 8 LED blocks
constexpr int32_t CHT = 17;
static int32_t CG[CW * CHT];
static int32_t CS[CHT];       // this column's shade at the blocks' rows, 64ths
static int32_t ZF[H];         // how far back each row's patch of lawn lies, 1024ths of a cell
static int32_t HC[N];         // this column's heights down the cloth's rows
static int32_t DC[N];         // its light, 1024ths
static int32_t PC[N];         // and its sheen
static int32_t QC[H];         // the clouds' shade down this column, 0 sun to 255 shade
static int8_t RLO[N], RHI[N];  // the cells the picture reads a light from, row by row

static const int32_t PAL_SILK[24] = {214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112,
                                     214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112};
static const int32_t PAL_PLAY[24] = {226, 48, 40, 36, 92, 224, 240, 190, 36, 128, 58, 196,
                                     44, 168, 70, 236, 92, 150, 244, 124, 30, 30, 168, 178};
static const int32_t PAL_WHEEL[24] = {232, 46, 52, 240, 128, 30, 232, 214, 40, 70, 196, 60,
                                      30, 186, 172, 40, 96, 230, 132, 60, 222, 220, 50, 164};

// the cloth, allocated in setup()
static int32_t* HT = nullptr;   // height, 1024ths of a cell
static int32_t* HN = nullptr;   // and the next half step's
static int32_t* VL = nullptr;   // speed, 1024ths of a cell a step
static int32_t* VN = nullptr;   // and the next half step's
static uint8_t* SH = nullptr;   // this frame's diffuse
static uint8_t* SP = nullptr;   // and sheen
static uint16_t* RIMANG = nullptr;  // each rim cell's angle, 65536ths of a turn
static int16_t* NEAR = nullptr;     // the rim cell each outside cell copies
static int16_t* LIST = nullptr;     // the rim cells, then the inside cells, then the outside cells
static uint16_t* ANG = nullptr;     // the gore map: each half cell's angle
static uint8_t* RAD = nullptr;      // and its radius in eighths of a cell
static uint8_t* SHD = nullptr;      // the light by slope: diffuse
static uint8_t* SHS = nullptr;      // and sheen
static int32_t nR = 0, nI = 0, nO = 0, NIN = 0;

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t nh = 0;
static int32_t hy[16], hv[16], lag[16], ph[16];
static int32_t phi = 0, spin = 0, air = 0, flow = 0, sig = 256;
static int32_t wdir = 1, pf = 0;  // which way the circle walks round, and how far toward its next 65536th
static int32_t prm = -1;  // the rim's mean height a step ago
static int32_t vin = 0;   // the inside cells' heights, summed
static int32_t mv = 0, mstep = 0, mlen = 0, mpar = 0, mdir = 1, lastMush = -100000, clk = 0;
static int32_t wd = 0;                              // the wind's heading, 65536ths of a turn
static int32_t oaU = 0, oaV = 0, obU = 0, obV = 0;  // the two cloud layers' drift, 16ths of 256ths of an LED
static uint32_t cs = 0;                             // the clouds' seed
static int32_t cgAt = -1;                           // the step count, in fours, the clouds' corners were last worked out at
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;

static bool ready() { return HT && HN && VL && VN && SH && SP && RIMANG && NEAR && LIST && ANG && RAD && SHD && SHS; }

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
static inline int32_t sinA(int32_t a) { return SIN[(a >> 4) & 4095]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 4) + 1024) & 4095]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t lo = 0;
  int32_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int32_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

static inline int32_t hsh(int32_t i, int32_t j, uint32_t sd) {
  uint32_t h = (uint32_t)i * 374761393u + (uint32_t)j * 668265263u + sd;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int32_t)((h ^ (h >> 16)) & 255u);
}

// value noise at (u, v), 256ths of an LED, on a lattice 2^sh apart, 0 to 255
static int32_t vnoise(int32_t u, int32_t v, int32_t sh, uint32_t sd) {
  const int32_t i = u >> sh;
  const int32_t j = v >> sh;
  const int32_t fu = SMO[(u >> (sh - 8)) & 255];
  const int32_t fv = SMO[(v >> (sh - 8)) & 255];
  const int32_t h00 = hsh(i & 1023, j & 1023, sd);
  const int32_t h10 = hsh((i + 1) & 1023, j & 1023, sd);
  const int32_t h01 = hsh(i & 1023, (j + 1) & 1023, sd);
  const int32_t h11 = hsh((i + 1) & 1023, (j + 1) & 1023, sd);
  const int32_t a = (h00 << 8) + (h10 - h00) * fu;
  const int32_t b = (h01 << 8) + (h11 - h01) * fu;
  return ((a << 8) + (b - a) * fv) >> 16;
}

// the angle of (x, z) in 65536ths of a turn, counted from +x toward +z
static int32_t iatan2(int32_t z, int32_t x) {
  const int32_t ax = x < 0 ? -x : x;
  const int32_t az = z < 0 ? -z : z;
  if (ax == 0 && az == 0) return 0;
  int32_t a;
  if (ax >= az) a = ATN[(az * 256) / ax] << 4;
  else a = 16384 - (ATN[(ax * 256) / az] << 4);
  if (x < 0) a = 32768 - a;
  if (z < 0) a = -a;
  return a & 65535;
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
  {
    int32_t k = 0;
    for (int32_t t = 0; t <= 256; t++) {
      while (k < 512 && SIN[k] * 256 < t * SIN[1024 - k]) k++;
      ATN[t] = (int16_t)k;
    }
  }
  for (int32_t i = 0; i <= 256; i++) SMO[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int32_t r = 0; r < 256; r++) SEAMT[r] = r < 4 ? 65536 : (12517 * G) / r;
  if (!HT) {
    HT = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    HN = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    VL = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    VN = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    SH = (uint8_t*)PFMem::alloc(NN);
    SP = (uint8_t*)PFMem::alloc(NN);
    RIMANG = (uint16_t*)PFMem::alloc(NN * sizeof(uint16_t));
    NEAR = (int16_t*)PFMem::alloc(NN * sizeof(int16_t));
    LIST = (int16_t*)PFMem::alloc(NN * sizeof(int16_t));
    ANG = (uint16_t*)PFMem::alloc(NM * NM * sizeof(uint16_t));
    RAD = (uint8_t*)PFMem::alloc(NM * NM);
    SHD = (uint8_t*)PFMem::alloc(4096);
    SHS = (uint8_t*)PFMem::alloc(4096);
  }
  if (!ready()) return;
  // the cloth's cells: the rim, the inside, and outside the cells that copy the nearest rim cell
  nR = 0;
  nI = 0;
  nO = 0;
  for (int32_t k = 0; k < NN; k++) {
    const int32_t dx = k % N - C;
    const int32_t dz = k / N - C;
    const int32_t r2 = dx * dx + dz * dz;
    RIMANG[k] = (uint16_t)iatan2(dz, dx);
    NEAR[k] = 0;
    if (r2 <= RG2 && r2 > RIM2) LIST[nR++] = (int16_t)k;
  }
  for (int32_t k = 0; k < NN; k++) {
    const int32_t dx = k % N - C;
    const int32_t dz = k / N - C;
    if (dx * dx + dz * dz <= RIM2) LIST[nR + nI++] = (int16_t)k;
  }
  // within a cell and a half of the cloth's edge
  for (int32_t j = 0; j < N; j++) {
    RLO[j] = N;
    RHI[j] = -1;
    if (j == 0 || j == N - 1) continue;
    for (int32_t i = 1; i < N - 1; i++) {
      if ((i - C) * (i - C) + (j - C) * (j - C) > 441) continue;
      if (i < RLO[j]) RLO[j] = (int8_t)i;
      if (i > RHI[j]) RHI[j] = (int8_t)i;
    }
  }
  for (int32_t k = 0; k < NN; k++) {
    const int32_t i = k % N;
    const int32_t j = k / N;
    const int32_t dx = i - C;
    const int32_t dz = j - C;
    if (dx * dx + dz * dz <= RG2) continue;
    int32_t best = LIST[0];
    int32_t bd = 1 << 30;
    for (int32_t q = 0; q < nR; q++) {
      const int32_t c = LIST[q];
      const int32_t di = c % N - i;
      const int32_t dj = c / N - j;
      const int32_t d = di * di + dj * dj;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    NEAR[k] = (int16_t)best;
    LIST[nR + nI + nO++] = (int16_t)k;
  }
  NIN = nI + nR;
  for (int32_t j = 0; j < NM; j++) {
    for (int32_t i = 0; i < NM; i++) {
      const int32_t x = (i << 1) + 1 - 80;
      const int32_t z = (j << 1) + 1 - 80;
      ANG[j * NM + i] = (uint16_t)iatan2(z, x);
      const int32_t r = isqrt((x * x + z * z) * 4);
      RAD[j * NM + i] = (uint8_t)(r > 255 ? 255 : r);
    }
  }
  {
    // the sun: low, behind us and well to the left
    const int32_t LX = -563, LY = 512, LZ = 686;
    const int32_t HX = -294, HY = 621, HZ = 760;
    for (int32_t b = 0; b < 64; b++) {
      for (int32_t a = 0; a < 64; a++) {
        const int32_t gx = (a - 32) << 7;
        const int32_t gz = (b - 32) << 7;
        const int32_t len = isqrt(1048576 + gx * gx + gz * gz);
        const int32_t nx = (-gx * 1024) / len;
        const int32_t ny = 1048576 / len;
        const int32_t nz = (-gz * 1024) / len;
        int32_t d = (nx * LX + ny * LY + nz * LZ) >> 10;
        if (d < 0) d = 0;
        if (d > 1024) d = 1024;
        SHD[b * 64 + a] = (uint8_t)((d * 255) >> 10);
        int32_t s = (nx * HX + ny * HY + nz * HZ) >> 10;
        if (s < 0) s = 0;
        if (s > 1024) s = 1024;
        for (int q = 0; q < 5; q++) s = (s * s) >> 10;
        SHS[b * 64 + a] = (uint8_t)((s * 255) >> 10);
      }
    }
  }
  inited = false;
  tacc = 0;
  nh = 0;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(handsK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(liftK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(slackK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(paletteK * 4096.0f)));
}

static inline int32_t handsOf() { return 2 + (((k1V + 4096) * 12 + 4096) >> 13); }
static inline int32_t liftOf() { return 2048 + k2V * 3; }  // 1024ths of a cell

static void setHands() {
  const int32_t n = handsOf();
  if (n == nh) return;
  // the new hands take the rim's height where they stand
  const int32_t old = nh;
  int32_t ys[16];
  for (int32_t a = 0; a < n; a++) {
    if (old == 0) ys[a] = H0;
    else {
      const int32_t u = (a * old * 65536) / n;
      const int32_t a0 = u >> 16;
      const int32_t f = u & 65535;
      ys[a] = hy[a0] + (((hy[(a0 + 1) % old] - hy[a0]) * (f >> 4)) >> 12);
    }
  }
  for (int32_t a = 0; a < 16; a++) {
    hy[a] = a < n ? ys[a] : 0;
    hv[a] = 0;
  }
  nh = n;
}

// the next thing the hands do
constexpr int32_t REST = 0;
constexpr int32_t SWELL = 1;
constexpr int32_t WAVE = 2;
constexpr int32_t MUSH = 3;
constexpr int32_t CHOP = 4;
constexpr int32_t TURN = 5;

static void choose(int32_t forced) {
  int32_t m = forced;
  if (m < 0) {
    const int32_t r = rndInt(100);
    m = r < 18 ? REST : r < 50 ? SWELL : r < 66 ? WAVE : r < 80 ? MUSH : r < 90 ? CHOP : TURN;
    if (m == MUSH && clk - lastMush < 1800) m = SWELL;
    if (m == mv && m != SWELL) m = SWELL;
  }
  mv = m;
  mstep = 0;
  if (m == REST) mlen = 90 + rndInt(150);
  else if (m == SWELL) {
    mpar = rndInt(3);  // 0 slow down, 1 even, 2 fast down
    mlen = 160 + rndInt(60);
  } else if (m == WAVE) {
    mpar = 2 + rndInt(2);
    mdir = rndInt(2) ? 1 : -1;
    mlen = 360 + rndInt(180);
  } else if (m == MUSH) {
    mlen = 86 + 480 + rndInt(360) + 90;
    mpar = mlen - 90;
    lastMush = clk;
  } else if (m == CHOP) mlen = 120 + rndInt(120);
  else {
    mlen = 240 + rndInt(240);
    mdir = wdir;
  }
  for (int32_t a = 0; a < 16; a++) {
    lag[a] = rndInt(m == WAVE ? 4 : 12);
    ph[a] = rndInt(4096);
  }
}

// where hand a aims, 1024ths of a cell
static int32_t target(int32_t a) {
  const int32_t L = liftOf();
  const int32_t p = mstep - lag[a];
  const int32_t m = mv;
  if (m == SWELL) {
    const int32_t up = 40;
    const int32_t hold = mpar == 3 ? 150 : 50;  // the first lift is held
    const int32_t down = mpar == 0 ? 70 : mpar == 1 ? 44 : 22;
    if (p < 0) return H0;
    if (p < up) return H0 + ((L * SMO[(p * 256) / up]) >> 8);
    if (p < up + hold) return H0 + L;
    if (p < up + hold + down) return H0 + ((L * (256 - SMO[((p - up - hold) * 256) / down])) >> 8);
    return H0;
  }
  if (m == WAVE) {
    const int32_t pw = ((mstep * mpar * 4096) / mlen) * mdir - (a * 4096) / nh;
    const int32_t c = (SIN[(pw + 1024) & 4095] + 16384) >> 1;  // Q14, 0 to 1
    int32_t env = 256;
    if (mstep < 50) env = SMO[(mstep * 256) / 50];
    else if (mstep > mlen - 50) env = SMO[((mlen - mstep) * 256) / 50];
    return H0 + ((((L * 3) >> 2) * ((c * env) >> 8)) >> 14);
  }
  if (m == MUSH) {
    const int32_t up = 44;
    const int32_t hold = 20;
    const int32_t down = 22;
    const int32_t Lm = (L * 5) >> 2;
    if (p < 0) return H0;
    if (p < up) return H0 + ((Lm * SMO[(p * 256) / up]) >> 8);
    if (p < up + hold) return H0 + Lm;
    const int32_t pd = p - up - hold;
    if (pd < down) return H0 + Lm - (((H0 + Lm - 64) * SMO[(pd * 256) / down]) >> 8);
    if (mstep < mpar) return 64;
    return 64 + (((H0 - 64) * SMO[((mstep - mpar) * 256) / 90]) >> 8);
  }
  if (m == CHOP) {
    int32_t env = 256;
    if (mstep < 30) env = SMO[(mstep * 256) / 30];
    else if (mstep > mlen - 30) env = SMO[((mlen - mstep) * 256) / 30];
    const int32_t s = SIN[(mstep * 171 + ph[a]) & 4095];
    return H0 + 512 + ((((s * 1800) >> 14) * env) >> 8);
  }
  if (m == TURN) {
    int32_t env = 256;
    if (mstep < 60) env = SMO[(mstep * 256) / 60];
    else if (mstep > mlen - 60) env = SMO[((mlen - mstep) * 256) / 60];
    const int32_t s = SIN[(mstep * 140 + ph[a]) & 4095];
    return H0 + ((((L >> 2) + ((s * 420) >> 14)) * env) >> 8);
  }
  // rest: breathing a little
  return H0 + ((SIN[(clk * 23 + ph[a]) & 4095] * 260) >> 14);
}

static void step() {
  clk++;
  mstep++;
  if (mstep >= mlen) choose(-1);
  setHands();
  const int32_t n = nh;
  // the hands
  for (int32_t a = 0; a < n; a++) {
    const int32_t tg = target(a);
    hv[a] += ((tg - hy[a]) * 14 - hv[a] * 112) >> 8;
    hy[a] += hv[a];
    if (hy[a] < 0) hy[a] = 0;
  }
  // the turn: walking round, or a slow shuffle
  int32_t want = 0;
  if (mv == TURN) {
    int32_t env = 256;
    if (mstep < 60) env = SMO[(mstep * 256) / 60];
    else if (mstep > mlen - 60) env = SMO[((mlen - mstep) * 256) / 60];
    want = (mdir * 40 * env) >> 8;
  }
  spin += (want - spin) >> 4;
  // and all the while the circle shuffles round one way, a turn in eight minutes
  pf += 582;
  phi = (phi + spin + wdir * (pf >> 8)) & 65535;
  pf &= 255;
  // the wind, wandering a little about its heading, carries the clouds over
  const int32_t wdn = wd + ((SIN[clk & 4095] * 6000) >> 14);
  oaU = (oaU + ((cosA(wdn) * 240) >> 14)) & 0x7ffffff;
  oaV = (oaV + ((sinA(wdn) * 240) >> 14)) & 0x7ffffff;
  obU = (obU + ((cosA(wdn + 12000) * 300) >> 14)) & 0x7ffffff;
  obV = (obV + ((sinA(wdn + 12000) * 300) >> 14)) & 0x7ffffff;
  // the rim from the hands, hanging between them
  const int32_t slack = k3V + 4096;  // 0 to 8192
  // a slack circle lets the cloth hang between the hands, down to the grass at the end of the knob
  const int32_t droop = (15006 * (2 + ((((slack * slack) >> 13) * 80) >> 13))) / (n * n);
  int32_t rimSum = 0;
  for (int32_t q = 0; q < nR; q++) {
    const int32_t k = LIST[q];
    const int32_t u = ((RIMANG[k] - phi) & 65535) * n;
    const int32_t a0 = u >> 16;
    const int32_t f = u & 65535;
    const int32_t a1 = a0 + 1 >= n ? 0 : a0 + 1;
    int32_t y = hy[a0] + (((hy[a1] - hy[a0]) * (f >> 4)) >> 12);
    y -= (droop * SIN[f >> 5]) >> 14;
    if (y < 0) y = 0;
    HT[k] = y;
    HN[k] = y;
    VL[k] = 0;
    rimSum += y;
  }
  const int32_t rimMean = rimSum / nR;
  // the air: through the gap under the rim with some momentum, and slowly through the weave
  const int16_t* ins = LIST + nR;
  const int32_t vol = rimSum + vin;
  const int32_t mean = vol / NIN;
  // the gap under the rim lets air through, more the higher the rim, and none once the rim is on the grass
  const int32_t gap = rimMean > 8192 ? 8192 : rimMean;
  const int32_t open = (gap * 700) >> 12;  // 65536ths a step
  // a rim going up draws air in behind it, more than the room it makes
  const int32_t rise = prm < 0 ? 0 : rimMean - prm;
  prm = rimMean;
  flow = ((((flow * 208) >> 8) * (gap >> 1)) >> 12) + (((mean - air) * open) >> 16) + (rise > 0 ? (rise * 90) >> 8 : 0);
  air += flow;
  int32_t press = ((air - mean) * 110) >> 10;
  if (press < -40) press = -40;
  if (press > 240) press = 240;
  // pressed air seeps out through the weave
  if (press > 0) air -= press >> 1;
  if (air < 0) air = 0;
  // the cloth holds a dome about three quarters of its radius above the rim, less held taut and more let slack,
  // and the air past that blows out under the rim
  const int32_t am = rimMean + 5120 + ((slack * 6144) >> 13);
  if (air > am) air = am;
  // the cloth, two half steps a step
  const int32_t c2 = 77 - ((slack * 46) >> 13);
  const int32_t fall = ((9 + ((slack * 6) >> 13)) >> 1) - (press >> 1);
  for (int sub = 0; sub < 2; sub++) {
    int32_t sum = 0;
    for (int32_t q = 0; q < nI; q++) {
      const int32_t k = ins[q];
      const int32_t hk = HT[k];
      const int32_t vk = VL[k];
      const int32_t lap = HT[k - 1] + HT[k + 1] + HT[k - N] + HT[k + N] - 4 * hk;
      // the cloth's stiffness against bending: neighbouring speeds share, so rings closing on the middle do not spike it
      const int32_t sp = VL[k - 1] + VL[k + 1] + VL[k - N] + VL[k + N] - 4 * vk;
      int32_t v = vk + ((lap * c2) >> 8) - fall;
      v = ((v * 252) >> 8) + ((sp * 22) >> 8);
      int32_t h = hk + v;
      if (h < 0) {
        h = 0;
        v = 0;
      } else if (h > HMAX) {
        h = HMAX;
        v = 0;
      }
      VN[k] = v;
      HN[k] = h;
      sum += h;
    }
    vin = sum;
    int32_t* const tv = VL;
    VL = VN;
    VN = tv;
    int32_t* const th = HT;
    HT = HN;
    HN = th;
  }
  // the cloth does not stretch: the farther the middle stands from the rim, the more the rim is drawn in
  int32_t b = HT[C * N + C] - rimMean;
  if (b < 0) b = -b;
  int32_t q = (b * 256) / RGQ;
  if (q > 210) q = 210;
  const int32_t sg = isqrt(65536 - q * q);
  // and the slacker the circle, the further in toward the middle the hands stand
  const int32_t sm = 256 - ((slack * 40) >> 13);
  sig += ((sg < sm ? sg : sm) - sig) >> 3;
}

static void begin() {
  seed = rnd32() | 1u;
  nh = 0;
  for (int32_t a = 0; a < 16; a++) {
    hy[a] = 0;
    hv[a] = 0;
  }
  spin = 0;
  pf = 0;
  sig = 256;
  mv = 0;
  mstep = 0;
  mlen = 0;
  mpar = 0;
  mdir = 1;
  lastMush = -100000;
  clk = 0;
  phi = (int32_t)(nextR() & 65535);
  wd = (int32_t)(nextR() & 65535);
  oaU = (int32_t)(nextR() & 0x7ffffff);
  oaV = (int32_t)(nextR() & 0x7ffffff);
  obU = (int32_t)(nextR() & 0x7ffffff);
  obV = (int32_t)(nextR() & 0x7ffffff);
  cs = nextR();
  wdir = (nextR() & 1) ? 1 : -1;
  for (int32_t k = 0; k < NN; k++) {
    HT[k] = H0 - 2048;
    HN[k] = H0 - 2048;
    SH[k] = SHD[2080];
    SP[k] = SHS[2080];
    VL[k] = 0;
    VN[k] = 0;
  }
  vin = nI * (H0 - 2048);
  air = H0 - 2048;
  flow = 0;
  prm = -1;
  cgAt = -1;
  setHands();
  choose(REST);
  mlen = PRE + 20;
  for (int32_t k = 0; k < PRE; k++) step();
  choose(SWELL);
  mpar = 3;
  mstep = -50;
  mlen = 300;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &handsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &liftK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &slackK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &paletteK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

static void palette() {
  const int32_t p = k4V;
  for (int32_t i = 0; i < G * 3; i++) {
    int32_t c;
    if (p < 0) {
      const int32_t w = p + 4096;  // 0 silk .. 4096 play
      c = PAL_SILK[i] + (((PAL_PLAY[i] - PAL_SILK[i]) * w) >> 12);
    } else c = PAL_PLAY[i] + (((PAL_WHEEL[i] - PAL_PLAY[i]) * p) >> 12);
    GC[i] = c;
  }
  for (int32_t i = 0; i < 6; i++) GD[i] = p < 0 ? GND_SAND[i] + (((GND_LAWN[i] - GND_SAND[i]) * (p + 4096)) >> 12) : GND_LAWN[i] + (((GND_DRY[i] - GND_LAWN[i]) * p) >> 12);
  for (int32_t i = 0; i < 64; i++)
    for (int32_t c = 0; c < 3; c++) LAWN[i * 3 + c] = GD[c] + (((GD[3 + c] - GD[c]) * i) >> 6);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  palette();
  // outside the cloth, each cell copies the nearest rim cell, for the light and the edge
  const int16_t* outs = LIST + nR + nI;
  for (int32_t q = 0; q < nO; q++) HT[outs[q]] = HT[NEAR[outs[q]]];
  const int32_t invSig = 65536 / sig;  // 256ths
  const int32_t ss = (S8 * sig) >> 8;  // LEDs a cell across, 256ths
  const int32_t kz = (ss * SINE) >> 8; // LEDs down a cell toward us, 256ths
  // the light on every cell from its slope, the slope widened by the drawn-in rim
  for (int32_t j = 1; j < N - 1; j++) {
    for (int32_t i = RLO[j]; i <= RHI[j]; i++) {
      const int32_t k = j * N + i;
      int32_t gx = ((((HT[k + 1] - HT[k - 1]) >> 1) * invSig) >> 8 >> 7) + 32;
      int32_t gz = ((((HT[k + N] - HT[k - N]) >> 1) * invSig) >> 8 >> 7) + 32;
      if (gx < 0) gx = 0;
      if (gx > 63) gx = 63;
      if (gz < 0) gz = 0;
      if (gz > 63) gz = 63;
      SH[k] = SHD[gz * 64 + gx];
      SP[k] = SHS[gz * 64 + gx];
    }
  }
  // the clouds' shade at the corners of the blocks, every fourth step, then on every LED
  int32_t gy0 = 0;
  if ((clk >> 2) != cgAt) cgAt = clk >> 2;
  else gy0 = CHT;
  for (int32_t gy = gy0; gy < CHT; gy++) {
    const int32_t v = gy * 3102;  // eight rows of lawn, stretched back by the view
    for (int32_t gx = 0; gx < CW; gx++) {
      const int32_t u = gx << 11;
      const int32_t na = vnoise((u + (oaU >> 4)) & 0x7fffff, (v + (oaV >> 4)) & 0x7fffff, 13, cs);
      const int32_t nb = vnoise((u + (obU >> 4)) & 0x7fffff, (v + (obV >> 4)) & 0x7fffff, 12, cs ^ 0x5bd1e995u);
      int32_t c = (((na * 170 + nb * 86) >> 8) - 124) * 6;
      if (c < 0) c = 0;
      if (c > 255) c = 255;
      CG[gy * CW + gx] = c;
    }
  }
  for (int32_t y = 0; y < H; y++) ZF[y] = (((y << 8) + 128 - CY8) * 1024) / kz;
  const int32_t phiG = phi;
  const int32_t ng = nh;  // a gore between each two hands: the handles are sewn on at the seams
  for (int32_t x = 0; x < W; x++) {
    const int32_t xo = ((x << 1) + 1 - W) * 512;  // 1024ths of an LED from the middle
    const int32_t xm = (xo * 256) / ss;           // 1024ths of a cell on the cloth
    // the clouds' shade down this column, 0 sun to 255 shade, at the blocks' rows
    const int32_t bx = x >> 3;
    const int32_t px = x & 7;
    for (int32_t gy = 0; gy < CHT; gy++) CS[gy] = (CG[gy * CW + bx] << 3) + (CG[gy * CW + bx + 1] - CG[gy * CW + bx]) * px;
    for (int32_t b = 0; b < 16; b++) {
      const int32_t d = CS[b + 1] - CS[b];
      int32_t s = CS[b] << 3;
      for (int32_t y = b << 3; y < (b << 3) + 8; y++, s += d) QC[y] = s >> 6;
    }
    int32_t top = H;
    int32_t zs0 = 1 << 30;  // the cloth's shadow on the lawn behind it, from zs0 to zs1
    int32_t zs1 = -(1 << 30);
    int32_t under = H;  // the first row below the cloth, where the lawn under its front rim shows
    if (xm > -RGQ && xm < RGQ) {
      const int32_t zr = isqrt(RGQ * RGQ - xm * xm);
      const int32_t gx = xm + (C << 10);
      const int32_t i0 = gx >> 10;
      const int32_t fx = gx & 1023;
      const int32_t mi = gx >> 9;
      const int32_t jlo = ((C << 10) - zr) >> 10;
      const int32_t jhi = (((C << 10) + zr) >> 10) + 1;
      for (int32_t j = jlo; j <= jhi; j++) {
        const int32_t k = j * N + i0;
        HC[j] = (HT[k] * (1024 - fx) + HT[k + 1] * fx) >> 10;
        DC[j] = SH[k] * (1024 - fx) + SH[k + 1] * fx;
        PC[j] = SP[k] * (1024 - fx) + SP[k + 1] * fx;
      }
      bool first = true;
      for (int32_t zm = zr; zm >= -zr; zm -= 768) {
        const int32_t gz = zm + (C << 10);
        const int32_t j0 = gz >> 10;
        const int32_t fz = gz & 1023;
        const int32_t h = (HC[j0] * (1024 - fz) + HC[j0 + 1] * fz) >> 10;
        const int32_t zs = zm - ((h * TS) >> 8);
        if (zs < zs0) zs0 = zs;
        if (zs > zs1) zs1 = zs;
        const int32_t sy = (CY8 + ((zm * kz) >> 10) - ((h * KY) >> 10)) >> 8;
        if (!first && sy >= top) continue;
        const int32_t dif = (DC[j0] * (1024 - fz) + DC[j0 + 1] * fz) >> 20;
        int32_t spc = (PC[j0] * (1024 - fz) + PC[j0 + 1] * fz) >> 20;
        const int32_t pm = (gz >> 9) * NM + mi;
        const int32_t rq = RAD[pm];
        const int32_t yc = sy < 0 ? 0 : sy >= H ? H - 1 : sy;
        const int32_t cl = QC[yc];
        int32_t cr;
        int32_t cg;
        int32_t cb;
        if (rq < 9) {
          // the vent in the middle, the shaded lawn through it
          cr = GD[3];
          cg = GD[4];
          cb = GD[5];
        } else {
          const int32_t u = ((ANG[pm] - phiG) & 65535) * ng;
          const int32_t g = (u >> 16) & 7;
          const int32_t fr = u & 65535;
          const int32_t th = (SEAMT[rq] * ng) >> 3;
          int32_t lum = 130 + ((dif * 220) >> 8);
          if (fr < th || fr > 65535 - th) lum = (lum * 150) >> 8;
          if (rq >= 150) lum = (lum * 218) >> 8;
          lum = (lum * (256 - ((cl * 150) >> 8))) >> 8;
          spc = (spc * (256 - cl)) >> 8;
          cr = ((GC[g * 3] * lum) >> 8) + ((spc * 170) >> 8);
          cg = ((GC[g * 3 + 1] * lum) >> 8) + ((spc * 170) >> 8);
          cb = ((GC[g * 3 + 2] * lum) >> 8) + ((spc * 176) >> 8);
          if (cr > 255) cr = 255;
          if (cg > 255) cg = 255;
          if (cb > 255) cb = 255;
        }
        if (first) {
          first = false;
          if (sy >= 0 && sy < H) PFCanvas::setPixel(x, sy, (uint8_t)cr, (uint8_t)cg, (uint8_t)cb);
          top = sy;
          under = sy + 1;
          continue;
        }
        for (int32_t y = sy < 0 ? 0 : sy; y < top && y < H; y++) PFCanvas::setPixel(x, y, (uint8_t)cr, (uint8_t)cg, (uint8_t)cb);
        top = sy;
      }
    } else top = H;
    TOP[x] = top;
    // the lawn round the cloth and under its lifted rim, in the clouds' shade and the cloth's own shadow
    const int32_t ta = top < 0 ? 0 : top > H ? H : top;
    const int32_t ua = under < 0 ? 0 : under > H ? H : under;
    for (int32_t r = 0; r < 2; r++) {
      const int32_t y1 = r ? H : ta;
      for (int32_t y = r ? ua : 0; y < y1; y++) {
        int32_t q = QC[y];
        const int32_t z = ZF[y];
        if (z <= zs1) {
          const int32_t e = z - zs0 + 2048;  // a soft edge two cells wide at its far end
          if (e > 0) {
            const int32_t t = e >= 2048 ? 255 : e >> 3;
            if (t > q) q = t;
          }
        }
        q >>= 2;
        PFCanvas::setPixel(x, y, (uint8_t)LAWN[q * 3], (uint8_t)LAWN[q * 3 + 1], (uint8_t)LAWN[q * 3 + 2]);
      }
    }
  }
  // the loops the hands hold
  for (int32_t a = 0; a < nh; a++) {
    const int32_t ang = (phi + (a * 65536) / nh) & 65535;
    const int32_t xw = (cosA(ang) * ((RGQ * ss) >> 10)) >> 14;  // 256ths of an LED
    const int32_t zw = (sinA(ang) * RGQ) >> 14;                  // 1024ths of a cell
    const int32_t hx = ((W << 7) + xw) >> 8;
    const int32_t hyy = (CY8 + ((zw * kz) >> 10) - ((hy[a] * KY) >> 10)) >> 8;
    for (int32_t dy = -1; dy <= 0; dy++) {
      for (int32_t dx = 0; dx <= 1; dx++) {
        const int32_t px = hx + dx;
        const int32_t py = hyy + dy;
        if (px < 0 || px >= W || py < 0 || py >= H) continue;
        if (zw < 0 && py > TOP[px]) continue;
        PFCanvas::setPixel(px, py, 236, 230, 214);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Lungful
