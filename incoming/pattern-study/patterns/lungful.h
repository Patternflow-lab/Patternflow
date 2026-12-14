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
// lets the air in or out under the rim, and moves the 41 by 41 cloth twice
// with its neighbours. A frame reads each cell's light from a table by its
// slope, then for each column of LEDs walks the cloth from front to back a
// quarter cell at a time, reading the height, the light and the gore at each
// sample, and fills the rows that sample rises above. setup() builds the
// tables and allocates the cloth (about 34 KB) and the maps (about 52 KB) once;
// the first update() settles 4 s of cloth. No libm call runs, and nothing is
// allocated after setup().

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
constexpr int32_t HMAX = 46 << 10;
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

static const int32_t PAL_SILK[24] = {214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112,
                                     214, 204, 184, 214, 132, 112, 214, 204, 184, 214, 132, 112};
static const int32_t PAL_PLAY[24] = {226, 48, 40, 240, 190, 36, 36, 92, 224, 44, 168, 70,
                                     226, 48, 40, 240, 190, 36, 36, 92, 224, 44, 168, 70};
static const int32_t PAL_WHEEL[24] = {232, 46, 52, 240, 128, 30, 232, 214, 40, 70, 196, 60,
                                      30, 186, 172, 40, 96, 230, 132, 60, 222, 220, 50, 164};

// the cloth, allocated in setup()
static int32_t* HT = nullptr;   // height, 1024ths of a cell
static int32_t* VL = nullptr;   // speed, 1024ths of a cell a step
static int32_t* TV = nullptr;   // the speeds' spread
static uint8_t* SH = nullptr;   // this frame's diffuse
static uint8_t* SP = nullptr;   // and sheen
static uint16_t* RIMANG = nullptr;  // each rim cell's angle, 65536ths of a turn
static int16_t* NEAR = nullptr;     // the rim cell each outside cell copies
static int16_t* LIST = nullptr;     // the rim cells, then the inside cells, then the outside cells
static uint16_t* ANG = nullptr;     // the gore map: each half cell's angle
static uint8_t* RAD = nullptr;      // and its radius in eighths of a cell
static uint8_t* SHD = nullptr;      // the light by slope: diffuse
static uint8_t* SHS = nullptr;      // and sheen
static uint16_t* FD = nullptr;      // the floor's distance from under the middle, 16ths of an LED
static int32_t nR = 0, nI = 0, nO = 0, NIN = 0;

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t nh = 0;
static int32_t hy[16], hv[16], lag[16], ph[16];
static int32_t phi = 0, spin = 0, air = 0, flow = 0, sig = 256;
static int32_t mv = 0, mstep = 0, mlen = 0, mpar = 0, mdir = 1, lastMush = -100000, clk = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;

static bool ready() { return HT && VL && TV && SH && SP && RIMANG && NEAR && LIST && ANG && RAD && SHD && SHS && FD; }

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
    VL = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    TV = (int32_t*)PFMem::alloc(NN * sizeof(int32_t));
    SH = (uint8_t*)PFMem::alloc(NN);
    SP = (uint8_t*)PFMem::alloc(NN);
    RIMANG = (uint16_t*)PFMem::alloc(NN * sizeof(uint16_t));
    NEAR = (int16_t*)PFMem::alloc(NN * sizeof(int16_t));
    LIST = (int16_t*)PFMem::alloc(NN * sizeof(int16_t));
    ANG = (uint16_t*)PFMem::alloc(NM * NM * sizeof(uint16_t));
    RAD = (uint8_t*)PFMem::alloc(NM * NM);
    SHD = (uint8_t*)PFMem::alloc(4096);
    SHS = (uint8_t*)PFMem::alloc(4096);
    FD = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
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
    const int32_t LX = -430, LY = 799, LZ = 471;
    const int32_t HX = -225, HY = 738, HZ = 674;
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
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t xq = (x << 4) + 8 - (W << 3);
      const int32_t zq = ((((y << 8) + 128 - CY8) >> 4) * 256) / SINE;
      FD[y * W + x] = (uint16_t)isqrt(xq * xq + zq * zq);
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

static inline int32_t handsOf() { return 3 + (((k1V + 4096) * 10 + 4096) >> 13); }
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
    mdir = rndInt(2) ? 1 : -1;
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
    const int32_t hold = 50;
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
  } else want = (SIN[(clk * 3) & 4095] * 5) >> 14;
  spin += (want - spin) >> 4;
  phi = (phi + spin) & 65535;
  // the rim from the hands, hanging between them
  const int32_t slack = k3V + 4096;  // 0 to 8192
  const int32_t droop = (15006 * (4 + ((slack * 5) >> 13))) / (n * n);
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
    VL[k] = 0;
    rimSum += y;
  }
  const int32_t rimMean = rimSum / nR;
  // the air: through the gap under the rim with some momentum, and slowly through the weave
  int32_t vol = rimSum;
  const int16_t* ins = LIST + nR;
  for (int32_t q = 0; q < nI; q++) vol += HT[ins[q]];
  const int32_t mean = vol / NIN;
  const int32_t gap = rimMean > 3072 ? 3072 : rimMean;
  const int32_t open = (gap * 3800) >> 12;  // 65536ths a step
  flow = ((flow * 236) >> 8) + (((mean - air) * open) >> 16);
  air += flow;
  // pressed air seeps out through the weave
  if (air > mean) air -= (air - mean) >> 9;
  if (air < 0) air = 0;
  int32_t press = ((air - mean) * 90) >> 10;
  if (press < -40) press = -40;
  if (press > 60) press = 60;
  // the cloth, two half steps a step
  const int32_t c2 = 77 - ((slack * 46) >> 13);
  const int32_t fall = ((9 + ((slack * 6) >> 13)) >> 1) - (press >> 1);
  for (int sub = 0; sub < 2; sub++) {
    for (int32_t q = 0; q < nI; q++) {
      const int32_t k = ins[q];
      const int32_t lap = HT[k - 1] + HT[k + 1] + HT[k - N] + HT[k + N] - 4 * HT[k];
      const int32_t v = VL[k] + ((lap * c2) >> 8) - fall;
      VL[k] = (v * 252) >> 8;
    }
    // the cloth's stiffness against bending: neighbouring speeds share, so rings closing on the middle do not spike it
    for (int32_t q = 0; q < nI; q++) {
      const int32_t k = ins[q];
      TV[k] = VL[k - 1] + VL[k + 1] + VL[k - N] + VL[k + N] - 4 * VL[k];
    }
    for (int32_t q = 0; q < nI; q++) {
      const int32_t k = ins[q];
      VL[k] += (TV[k] * 22) >> 8;
    }
    for (int32_t q = 0; q < nI; q++) {
      const int32_t k = ins[q];
      int32_t h = HT[k] + VL[k];
      if (h < 0) {
        h = 0;
        VL[k] = 0;
      } else if (h > HMAX) {
        h = HMAX;
        VL[k] = 0;
      }
      HT[k] = h;
    }
  }
  const int16_t* outs = LIST + nR + nI;
  for (int32_t q = 0; q < nO; q++) HT[outs[q]] = HT[NEAR[outs[q]]];
  // the cloth does not stretch: the farther the middle stands from the rim, the more the rim is drawn in
  int32_t b = HT[C * N + C] - rimMean;
  if (b < 0) b = -b;
  int32_t q = (b * 256) / RGQ;
  if (q > 210) q = 210;
  const int32_t sg = isqrt(65536 - q * q);
  sig += (sg - sig) >> 3;
}

static void begin() {
  seed = rnd32() | 1u;
  phi = (int32_t)(nextR() & 65535);
  for (int32_t k = 0; k < NN; k++) {
    HT[k] = H0 - 2048;
    VL[k] = 0;
  }
  air = H0 - 2048;
  flow = 0;
  setHands();
  choose(REST);
  mlen = PRE + 20;
  for (int32_t k = 0; k < PRE; k++) step();
  choose(SWELL);
  mpar = 2;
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
}

// the floor: dark, a little lighter round the cloth and darker just outside its rim
static inline void floorAt(int32_t x, int32_t y, int32_t rim4) {
  const int32_t d = FD[y * W + x];
  int32_t l = 0;
  if (d < rim4 * 2) l = 26 - (d * 13) / rim4;
  const int32_t nr = d - rim4;
  if (nr > 0 && nr < 64) l -= 8 - (nr >> 3);
  if (l < 0) l = 0;
  PFCanvas::setPixel(x, y, (uint8_t)(10 + l), (uint8_t)(11 + l), (uint8_t)(16 + l));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  palette();
  const int32_t invSig = 65536 / sig;  // 256ths
  const int32_t ss = (S8 * sig) >> 8;  // LEDs a cell across, 256ths
  const int32_t kz = (ss * SINE) >> 8; // LEDs down a cell toward us, 256ths
  // the light on every cell from its slope, the slope widened by the drawn-in rim
  for (int32_t j = 0; j < N; j++) {
    for (int32_t i = 0; i < N; i++) {
      const int32_t k = j * N + i;
      const int32_t xl = i > 0 ? HT[k - 1] : HT[k];
      const int32_t xr = i < N - 1 ? HT[k + 1] : HT[k];
      const int32_t zu = j > 0 ? HT[k - N] : HT[k];
      const int32_t zd = j < N - 1 ? HT[k + N] : HT[k];
      int32_t gx = ((((xr - xl) >> 1) * invSig) >> 8 >> 7) + 32;
      int32_t gz = ((((zd - zu) >> 1) * invSig) >> 8 >> 7) + 32;
      if (gx < 0) gx = 0;
      if (gx > 63) gx = 63;
      if (gz < 0) gz = 0;
      if (gz > 63) gz = 63;
      SH[k] = SHD[gz * 64 + gx];
      SP[k] = SHS[gz * 64 + gx];
    }
  }
  const int32_t phiG = phi;
  const int32_t rim4 = (RGQ * ss) >> 14;  // the rim's distance across, 16ths of an LED
  for (int32_t x = 0; x < W; x++) {
    const int32_t xo = ((x << 1) + 1 - W) << 9;  // 1024ths of an LED from the middle
    const int32_t xm = (xo * 256) / ss;          // 1024ths of a cell on the cloth
    int32_t top = H;
    if (xm > -RGQ && xm < RGQ) {
      const int32_t zr = isqrt(RGQ * RGQ - xm * xm);
      const int32_t gx = xm + (C << 10);
      const int32_t i0 = gx >> 10;
      const int32_t fx = gx & 1023;
      const int32_t mi = gx >> 9;
      bool first = true;
      for (int32_t zm = zr; zm >= -zr; zm -= 256) {
        const int32_t gz = zm + (C << 10);
        const int32_t j0 = gz >> 10;
        const int32_t fz = gz & 1023;
        const int32_t k = j0 * N + i0;
        const int32_t r0 = (HT[k] * (1024 - fx) + HT[k + 1] * fx) >> 10;
        const int32_t r1 = (HT[k + N] * (1024 - fx) + HT[k + N + 1] * fx) >> 10;
        const int32_t h = (r0 * (1024 - fz) + r1 * fz) >> 10;
        const int32_t d0 = SH[k] * (1024 - fx) + SH[k + 1] * fx;
        const int32_t d1 = SH[k + N] * (1024 - fx) + SH[k + N + 1] * fx;
        const int32_t dif = (d0 * (1024 - fz) + d1 * fz) >> 20;
        const int32_t s0 = SP[k] * (1024 - fx) + SP[k + 1] * fx;
        const int32_t s1 = SP[k + N] * (1024 - fx) + SP[k + N + 1] * fx;
        const int32_t spc = (s0 * (1024 - fz) + s1 * fz) >> 20;
        const int32_t sy = (CY8 + ((zm * kz) >> 10) - ((h * KY) >> 10)) >> 8;
        const int32_t pm = (gz >> 9) * NM + mi;
        const int32_t rq = RAD[pm];
        int32_t cr;
        int32_t cg;
        int32_t cb;
        if (rq < 9) {
          // the vent in the middle
          cr = 10;
          cg = 10;
          cb = 14;
        } else {
          const int32_t u = ((ANG[pm] - phiG) & 65535) * G;
          const int32_t g = (u >> 16) % G;
          const int32_t fr = u & 65535;
          const int32_t th = SEAMT[rq];
          int32_t lum = 92 + ((dif * 186) >> 8);
          if (fr < th || fr > 65535 - th) lum = (lum * 150) >> 8;
          if (rq >= 150) lum = (lum * 218) >> 8;
          cr = ((GC[g * 3] * lum) >> 8) + ((spc * 170) >> 8);
          cg = ((GC[g * 3 + 1] * lum) >> 8) + ((spc * 170) >> 8);
          cb = ((GC[g * 3 + 2] * lum) >> 8) + ((spc * 176) >> 8);
          if (cr > 255) cr = 255;
          if (cg > 255) cg = 255;
          if (cb > 255) cb = 255;
        }
        if (first) {
          first = false;
          // under the front rim: the floor, lit through the cloth
          const int32_t yg = (CY8 + ((zm * kz) >> 10)) >> 8;
          for (int32_t y = sy + 1 < 0 ? 0 : sy + 1; y <= yg && y < H; y++) {
            const int32_t zf = ((((y << 8) + 128 - CY8) << 10)) / kz;  // 1024ths of a cell on the cloth
            const int32_t gzf = zf + (C << 10);
            int32_t rr = 10;
            int32_t gg = 11;
            int32_t bb = 16;
            if (gzf > 0 && gzf < (N - 1) << 10) {
              const int32_t pf = (gzf >> 9) * NM + mi;
              if (RAD[pf] >= 9 && RAD[pf] < 156) {
                const int32_t uf = ((ANG[pf] - phiG) & 65535) * G;
                const int32_t gf = (uf >> 16) % G;
                rr += (GC[gf * 3] * 46) >> 8;
                gg += (GC[gf * 3 + 1] * 46) >> 8;
                bb += (GC[gf * 3 + 2] * 46) >> 8;
              }
            }
            PFCanvas::setPixel(x, y, (uint8_t)rr, (uint8_t)gg, (uint8_t)bb);
          }
          if (sy >= 0 && sy < H) PFCanvas::setPixel(x, sy, (uint8_t)cr, (uint8_t)cg, (uint8_t)cb);
          top = sy;
          continue;
        }
        if (sy < top) {
          for (int32_t y = sy < 0 ? 0 : sy; y < top && y < H; y++) PFCanvas::setPixel(x, y, (uint8_t)cr, (uint8_t)cg, (uint8_t)cb);
          top = sy;
        }
      }
      // the floor in front of the cloth
      const int32_t yf = ((CY8 + ((zr * kz) >> 10)) >> 8) + 1;
      for (int32_t y = yf; y < H; y++) floorAt(x, y, rim4);
    } else {
      for (int32_t y = top; y < H; y++) floorAt(x, y, rim4);
    }
    TOP[x] = top;
    // behind the cloth
    for (int32_t y = 0; y < top && y < H; y++) floorAt(x, y, rim4);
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
