// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Carom
// Author:  patternflow-lab
// Lineage: original, pattern round 577
// Twin:    incoming/pattern-study/patterns/carom.js (the JavaScript is the source of truth)
//
// The device's copy of Carom, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, a gaussian
// of 160 steps and the tone curve, all from integers so the JavaScript builds
// the same ones. A frame first traces the beams: at most 176 straight runs. The
// mirrors stand in rows down the panel, so a run looks at the rows in its own
// direction and stops at the first row past its reach; in a row, two dot
// products drop the mirrors behind it, past its end or too far to the side,
// and the rest cost two cross products and one division. A reflection is an
// angle sum, 2 x mirror - beam, so it never drifts. The smoke is worked out once
// every four ticks, a value for each 2 x 2 LEDs, from 17 x 33 corners. A beam is
// drawn along its long axis, a column or row a step, and only as far across as
// its light still adds 8 of 4096, a reach found by halving over the profile
// once per run; each LED is a multiply for the distance, a table read and three
// multiply-adds. The light is summed in a 64 x 128 x 3 buffer of 16-bit counts
// from PFMem in setup(), cleared each frame. No libm call runs after setup()
// and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Carom {
const char* NAME = "Carom";
const char* const KNOB_LABELS[4] = {"Notch", "Mirrors", "Haze", "Split"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t PW = W << 8, PH = H << 8;
constexpr int32_t TICK = 16667;
constexpr int NMAX = 68;
constexpr int NE = 4;
constexpr int NSEG = 176;
constexpr int NRAY = 64;
constexpr int32_t DMAX = 12;
constexpr int32_t IMIN = 256;
constexpr int32_t ML = 800;
constexpr int32_t GL = 1408;
constexpr int32_t RM = 926, RG = 1522;
constexpr int NDUST = 40;
constexpr int32_t COUNTS[5] = {16, 26, 38, 52, 68};
constexpr int32_t S17 = 1 << 17;
constexpr int HC = 4;
constexpr int CW = W / HC + 1, CH = H / HC + 1;
constexpr int WARM = 240;

constexpr int32_t EX[NE] = {3200, 13184, 64, PW - 64};
constexpr int32_t EY[NE] = {64, 64, 28160, 24576};
constexpr int32_t EA[NE] = {1024, 1024, 0, 2048};
constexpr int32_t COL[3][3] = {
    {255, 238, 222},
    {255, 128, 18},
    {14, 120, 255},
};

// knobs, opening where the Lab opens them
float notchK = 0.0f;
float mirrorsK = 2.0f;
float hazeK = 0.0f;
float splitK = 0.06f;

static int16_t SN[4096];
static int32_t GA[160];
static uint8_t TONE[1025];
static uint8_t NZ[1024];
static uint8_t NZT[1024];
static int32_t CM[CW * CH];
static int32_t PR[160];

static uint16_t* acc3 = nullptr;  // the light, 64 x 128 x 3, from PFMem
static uint8_t HZ[(W >> 1) * (H >> 1)];  // the smoke, a value every 2 x 2 LEDs

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t n = 38, r = 134, hb = 120, hw = 90, ht = 0, st = 70;

static int32_t MX[NMAX], MY[NMAX], MF[NMAX], MW[NMAX], MS[NMAX], MA[NMAX], ML3[NMAX * 3];
static int32_t EP[NE], EW[NE];
static int32_t SX0[NSEG], SY0[NSEG], SX1[NSEG], SY1[NSEG], SA[NSEG], SI0[NSEG], SI1[NSEG], SC[NSEG], SL[NSEG],
    SH[NSEG];
static int32_t ns = 0;
static int32_t sT = -1, pH = -1;
static int32_t RX[NRAY], RY[NRAY], RA[NRAY], RI[NRAY], RC[NRAY], RK[NRAY], RD[NRAY];
static int32_t DX[NDUST], DY[NDUST], DVX[NDUST], DVY[NDUST], DG[NDUST * 4];
static int32_t pa = -1, px = 0, py = 0, pvx = 0, pn = 0;
static int32_t cols = 2, rows = 1, RY0[NMAX], RY1[NMAX];

static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t sinA(int32_t a) { return SN[a & 4095]; }
static inline int32_t cosA(int32_t a) { return SN[(a + 1024) & 4095]; }

static void consts() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  for (int32_t i = 0; i < 160; i++) {
    int64_t v = 65536 - 4 * i * i;
    if (v < 0) v = 0;
    for (int k = 0; k < 4; k++) v = (v * v) / 65536;
    GA[i] = (int32_t)v;
  }
  for (int32_t v = 0; v <= 1024; v++) TONE[v] = (uint8_t)((255 * v * 1344) / (1024 * (v + 320)));
}

static inline int32_t gauss(int32_t d, int32_t sg) {
  const int32_t i = (d * 32) / sg;
  return i < 160 ? GA[i] : 0;
}

static void noise() {
  uint8_t* raw = NZT;
  for (int i = 0; i < 1024; i++) raw[i] = (uint8_t)(rnd() >> 24);
  for (int pass = 0; pass < 3; pass++) {
    if (pass > 0) memcpy(NZT, NZ, 1024);
    for (int y = 0; y < 32; y++)
      for (int x = 0; x < 32; x++) {
        int32_t a = 0;
        for (int dy = -1; dy <= 1; dy++)
          for (int dx = -1; dx <= 1; dx++) a += NZT[((y + dy) & 31) * 32 + ((x + dx) & 31)];
        NZ[y * 32 + x] = (uint8_t)(a / 9);
      }
  }
  int32_t lo = 255, hi = 0;
  for (int i = 0; i < 1024; i++) {
    if (NZ[i] < lo) lo = NZ[i];
    if (NZ[i] > hi) hi = NZ[i];
  }
  const int32_t sp = hi - lo < 1 ? 1 : hi - lo;
  for (int i = 0; i < 1024; i++) NZ[i] = (uint8_t)(((NZ[i] - lo) * 255) / sp);
}

static void lay() {
  int32_t nc = 2;
  while ((nc + 1) * (nc + 1) * 2 <= n) nc++;
  const int32_t nr = (n + nc - 1) / nc;
  const int32_t cw = (PW - 1024) / nc, ch = (PH - 1536) / nr;
  cols = nc;
  rows = nr;
  for (int32_t rr = 0; rr < nr; rr++) {
    RY0[rr] = PH;
    RY1[rr] = 0;
  }
  int32_t k = 0;
  for (int32_t rr = 0; rr < nr && k < n; rr++)
    for (int32_t c = 0; c < nc && k < n; c++) {
      const int32_t off = (rr & 1) ? (cw >> 2) : -(cw >> 2);
      int32_t x = 512 + c * cw + (cw >> 1) + off + (rndi(cw >> 1) - (cw >> 2));
      int32_t y = 768 + rr * ch + (ch >> 1) + (rndi(ch >> 1) - (ch >> 2));
      x = x < 1280 ? 1280 : x > PW - 1280 ? PW - 1280 : x;
      y = y < 768 ? 768 : y > PH - 768 ? PH - 768 : y;
      MX[k] = x;
      MY[k] = y;
      if (y < RY0[rr]) RY0[rr] = y;
      if (y > RY1[rr]) RY1[rr] = y;
      MF[k] = (int32_t)(rnd() >> 12);
      const int32_t w = 234 + rndi(420);
      MW[k] = (rnd() >> 31) ? w : -w;
      MS[k] = (int32_t)(rnd() >> 24);
      k++;
    }
}

static void first() {
  rs = rnd32() | 1u;
  rs = rs ^ (rnd32() & 0xffff0000u);
  if (rs == 0) rs = 1;
  noise();
  for (int e = 0; e < NE; e++) {
    EP[e] = (int32_t)(rnd() >> 12);
    EW[e] = 350 + rndi(250);
  }
  for (int d = 0; d < NDUST; d++) {
    DX[d] = rndi(PW);
    DY[d] = rndi(PH);
    DVX[d] = rndi(33) - 16;
    DVY[d] = -rndi(24) - 4;
  }
  pn = 1800 + rndi(3600);
  lay();
}

static inline int32_t notch(int32_t F, int32_t rr) {
  const uint32_t G = (uint32_t)F + (1u << 16);
  const int32_t p = (int32_t)((G & (S17 - 1)) >> 9);
  int32_t g;
  if (rr >= 256)
    g = p;
  else if (p < 256 - rr)
    g = 0;
  else {
    g = ((p - (256 - rr)) << 8) / rr;
    g = (g * g * (768 - 2 * g)) >> 16;
  }
  return ((int32_t)((G >> 17) << 9) + 2 * g - 256) & 4095;
}

static void tick() {
  T++;
  for (int d = 0; d < NDUST; d++) {
    if ((rnd() >> 27) == 0) {
      DVX[d] += rndi(9) - 4;
      DVY[d] += rndi(7) - 3;
      DVX[d] = DVX[d] < -20 ? -20 : DVX[d] > 20 ? 20 : DVX[d];
      DVY[d] = DVY[d] < -26 ? -26 : DVY[d] > -2 ? -2 : DVY[d];
    }
    DX[d] += DVX[d];
    DY[d] += DVY[d];
    if (DX[d] < 0) DX[d] += PW;
    if (DX[d] >= PW) DX[d] -= PW;
    if (DY[d] < 0) {
      DY[d] += PH;
      DX[d] = rndi(PW);
    }
  }
  if (pa >= 0) {
    pa++;
    py -= 22;
    px += pvx;
    if (pa > 3000) pa = -1;
  } else if (--pn <= 0) {
    pa = 0;
    const uint32_t left = rnd() >> 31;
    px = left ? 2048 : PW - 2048;
    py = PH + 1024;
    pvx = left ? 6 + rndi(8) : -6 - rndi(8);
    pn = 3000 + 1800 + rndi(4200);
  }
}

void setup() {
  consts();
  if (!acc3) acc3 = (uint16_t*)PFMem::alloc((size_t)W * H * 3 * sizeof(uint16_t));
  init = 0;
  accu = 0;
  T = 0;
  pa = -1;
  sT = -1;
  pH = -1;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &notchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &mirrorsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &splitK, -1.0f, 1.0f, 2.0f / 48.0f);
  const int32_t u = knob256(notchK, -256, 256) + 256;
  r = 256 - ((u * 244) >> 9);
  int32_t ni = (knob256(mirrorsK, 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const int32_t nn = COUNTS[ni];
  const int32_t h = knob256(hazeK, -256, 256) + 256;
  hb = 30 + ((h * 190) >> 9);
  hw = 50 + ((h * 70) >> 9);
  ht = h;
  const int32_t sv = knob256(splitK, -256, 256) + 256;
  st = (sv * sv) >> 10;
  if (!init) {
    init = 1;
    n = nn;
    first();
    for (int t = 0; t < WARM; t++) tick();
  }
  if (nn != n) {
    n = nn;
    lay();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

static inline void push(int& sp, int32_t x, int32_t y, int32_t a, int32_t I, int32_t c, int32_t k, int32_t d) {
  RX[sp] = x;
  RY[sp] = y;
  RA[sp] = a;
  RI[sp] = I;
  RC[sp] = c;
  RK[sp] = k;
  RD[sp] = d;
  sp++;
}

static void trace() {
  for (int m = 0; m < n; m++) MA[m] = notch((int32_t)(((uint32_t)MF[m] + (uint32_t)MW[m] * (uint32_t)T) & 0xfffffu), r);
  memset(ML3, 0, sizeof(ML3));
  int sp = 0;
  for (int e = NE - 1; e >= 0; e--) {
    const int32_t ph = (int32_t)((((uint32_t)EP[e] + (uint32_t)EW[e] * (uint32_t)T) >> 8) & 4095u);
    const int32_t sw = (sinA(ph) * 9216) >> 10;
    const int32_t F = ((EA[e] << 8) + sw) & 0xfffff;
    push(sp, EX[e], EY[e], notch(F, r), 4096, 0, -1, 0);
  }
  int32_t k = 0;
  while (sp > 0 && k < NSEG) {
    sp--;
    const int32_t x = RX[sp], y = RY[sp], a = RA[sp], I0 = RI[sp], c = RC[sp], sk = RK[sp], dp = RD[sp];
    const int32_t dx = cosA(a), dy = sinA(a);
    int32_t best = 1 << 30, hit = -1;
    if (dx > 0) {
      const int32_t t = ((PW - 1 - x) * 16384) / dx;
      if (t < best) {
        best = t;
        hit = -2;
      }
    } else if (dx < 0) {
      const int32_t t = ((-x) * 16384) / dx;
      if (t < best) {
        best = t;
        hit = -2;
      }
    }
    if (dy > 0) {
      const int32_t t = ((PH - 1 - y) * 16384) / dy;
      if (t < best) {
        best = t;
        hit = -1;
      }
    } else if (dy < 0) {
      const int32_t t = ((-y) * 16384) / dy;
      if (t < best) {
        best = t;
        hit = -4;
      }
    }
    if (best < 0) best = 0;
    for (int32_t i = 0; i < rows; i++) {
      const int32_t r = dy < 0 ? rows - 1 - i : i;
      const int32_t yb = y + ((best * dy) >> 14);
      const int32_t lo = (yb < y ? yb : y) - GL, hi = (yb < y ? y : yb) + GL;
      if (dy < 0 ? RY1[r] < lo : RY0[r] > hi) break;
      if (RY1[r] < lo || RY0[r] > hi) continue;
      for (int32_t j = 0; j < cols; j++) {
        const int32_t m = r * cols + j;
        if (m >= n) break;
        if (m == sk) continue;
        const int32_t wx = MX[m] - x, wy = MY[m] - y;
        const int32_t along = wx * dx + wy * dy;
        if (along < -GL * 16384 || along > (best + GL) * 16384) continue;
        const int32_t nu = wx * dy - wy * dx;
        if (nu > GL * 16384 || nu < -GL * 16384) continue;
        const int32_t ux = cosA(MA[m]), uy = sinA(MA[m]);
        const int32_t den = dx * uy - dy * ux;
        if (den > -1048576 && den < 1048576) continue;
        const int32_t nt = wx * uy - wy * ux;
        const int32_t t = (int32_t)(((int64_t)nt * 4) / (den >> 12));
        if (t <= 8 || t >= best) continue;
        const int64_t an = nu < 0 ? -(int64_t)nu : (int64_t)nu, ad = den < 0 ? -(int64_t)den : (int64_t)den;
        if (an * 16384 > (int64_t)(MS[m] < st ? GL : ML) * ad) continue;
        best = t;
        hit = m;
      }
    }
    const int32_t ex = x + ((best * dx) >> 14), ey = y + ((best * dy) >> 14);
    int32_t lose = (ht * best) >> 13;
    if (lose > 3584) lose = 3584;
    const int32_t I1 = I0 - ((I0 * lose) >> 12);
    SX0[k] = x;
    SY0[k] = y;
    SX1[k] = ex;
    SY1[k] = ey;
    SA[k] = a;
    SI0[k] = I0;
    SI1[k] = I1;
    SC[k] = c;
    SL[k] = best;
    SH[k] = hit;
    k++;
    if (hit == -1 || dp >= DMAX) continue;
    if (hit < -1) {
      const int32_t Ir = (I1 * 204) >> 8;
      if (Ir >= IMIN && sp < NRAY) push(sp, ex, ey, (hit == -2 ? 2048 - a : -a) & 4095, Ir, c, -1, dp + 1);
      continue;
    }
    const int q = hit * 3;
    ML3[q] += (I1 * COL[c][0]) >> 8;
    ML3[q + 1] += (I1 * COL[c][1]) >> 8;
    ML3[q + 2] += (I1 * COL[c][2]) >> 8;
    const int32_t ra = (2 * MA[hit] - a) & 4095;
    if (MS[hit] < st) {
      const int32_t turns = 1 + (MS[hit] & 1), passes = 3 - turns;
      if (c == passes) SH[k - 1] = -3;
      const int32_t Ir = (I1 * 236) >> 8, It = (I1 * 240) >> 8;
      if (c != passes && Ir >= IMIN && sp < NRAY) push(sp, ex, ey, ra, Ir, turns, hit, dp + 1);
      if (c != turns && It >= IMIN && sp < NRAY) push(sp, ex, ey, a, It, passes, hit, dp + 1);
    } else {
      const int32_t Ir = (I1 * 236) >> 8;
      if (Ir >= IMIN && sp < NRAY) push(sp, ex, ey, ra, Ir, c, hit, dp + 1);
    }
  }
  ns = k;
}

static inline int32_t sample(int32_t fx, int32_t fy) {
  const int32_t ix = fx >> 8, iy = fy >> 8, ax = fx & 255, ay = fy & 255;
  const int32_t a = NZ[(iy & 31) * 32 + (ix & 31)], b = NZ[(iy & 31) * 32 + ((ix + 1) & 31)];
  const int32_t c = NZ[((iy + 1) & 31) * 32 + (ix & 31)], d = NZ[((iy + 1) & 31) * 32 + ((ix + 1) & 31)];
  const int32_t top = a + (((b - a) * ax) >> 8), bot = c + (((d - c) * ax) >> 8);
  return top + (((bot - top) * ay) >> 8);
}

static void smoke() {
  const int32_t o1y = (T * 3) >> 3, o1x = (T * 1) >> 4;
  const int32_t o2y = (T * 5) >> 4, o2x = -((T * 3) >> 5);
  for (int cy = 0; cy < CH; cy++)
    for (int cx = 0; cx < CW; cx++) {
      const int32_t l1 = sample((cx << 8) + o1x, (cy << 8) + o1y);
      const int32_t l2 = sample((cx << 7) + o2x + 4096, (cy << 7) + o2y + 4096);
      int32_t v = hb + (((l1 + l2 - 255) * hw) >> 8);
      if (pa >= 0) {
        const int32_t ag = pa;
        const int32_t amp = ag < 240 ? (ag * 255) / 240 : ag > 1800 ? ((3000 - ag) * 255) / 1200 : 255;
        const int32_t rad = 3072 + ag * 3;
        const int32_t ddx = (cx * HC << 8) - px, ddy = (cy * HC << 8) - py;
        int32_t rr2 = (rad >> 4) * (rad >> 4);
        if (rr2 == 0) rr2 = 1;
        const int32_t q = (((ddx >> 4) * (ddx >> 4) + (ddy >> 4) * (ddy >> 4)) * 64) / rr2;
        if (q < 64) {
          const int32_t f = (64 - q) * (64 - q);
          v += (((amp * f) >> 12) * (96 + (l1 >> 1))) >> 8;
        }
      }
      CM[cy * CW + cx] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  for (int cy = 0; cy < CH - 1; cy++)
    for (int cx = 0; cx < CW - 1; cx++) {
      const int32_t a = CM[cy * CW + cx], b = CM[cy * CW + cx + 1], c = CM[(cy + 1) * CW + cx],
                    d = CM[(cy + 1) * CW + cx + 1];
      for (int j = 0; j < 2; j++) {
        const int32_t l = a + (((c - a) * (2 * j + 1)) >> 2), rr = b + (((d - b) * (2 * j + 1)) >> 2);
        uint8_t* row = HZ + (cy * 2 + j) * (W >> 1) + cx * 2;
        for (int i = 0; i < 2; i++) row[i] = (uint8_t)(l + (((rr - l) * (2 * i + 1)) >> 2));
      }
    }
}

static void profile() {
  const int32_t core = 17, hsg = 20 + ((ht * ht * 64) >> 18);
  const int32_t hamp = 16 + ((ht * 144) >> 9);
  for (int32_t i = 0; i < 160; i++) PR[i] = ((gauss(i, core) * 200) >> 16) + ((gauss(i, hsg) * hamp) >> 16);
}

static inline void add3(int p, int32_t v, const int32_t* cc) {
  uint16_t* o = acc3 + p * 3;
  o[0] = (uint16_t)(o[0] + ((v * cc[0]) >> 8));
  o[1] = (uint16_t)(o[1] + ((v * cc[1]) >> 8));
  o[2] = (uint16_t)(o[2] + ((v * cc[2]) >> 8));
}

static void beam(int k) {
  const int32_t x0 = SX0[k], y0 = SY0[k], x1 = SX1[k], y1 = SY1[k], a = SA[k];
  const int32_t I0 = SI0[k], I1 = SI1[k];
  const int32_t* cc = COL[SC[k]];
  const int32_t ca = cosA(a), sa = sinA(a);
  const int32_t ax = ca < 0 ? -ca : ca, ay = sa < 0 ? -sa : sa;
  const int32_t hmin = 40 + ((512 - ht) >> 3);
  if (PR[0] * I0 < 32768) return;
  int32_t lo = 0, hi = 159;
  while (lo < hi) {
    const int32_t mid = (lo + hi + 1) >> 1;
    if (PR[mid] * I0 >= 32768)
      lo = mid;
    else
      hi = mid - 1;
  }
  const int32_t reach = (lo + 1) << 3;
  if (ax >= ay) {
    if (ax == 0) return;
    const int32_t xa = x0 < x1 ? x0 : x1, xb = x0 < x1 ? x1 : x0;
    const int32_t pa0 = (xa + 127) >> 8, pb = (xb - 128) >> 8;
    const int32_t span = x1 - x0;
    const int32_t slope = (sa * 16384) / ca;
    const int32_t dI = span == 0 ? 0 : ((I1 - I0) * 4096) / span;
    const int32_t rm = (reach * 16384) / ax;
    for (int32_t ppx = pa0 < 0 ? 0 : pa0; ppx <= pb && ppx < W; ppx++) {
      const int32_t xc = (ppx << 8) + 128;
      const int32_t yc = y0 + (((xc - x0) * slope) >> 14);
      const int32_t I = I0 + (((xc - x0) * dI) >> 12);
      int32_t qa = (yc - rm + 127) >> 8, qb = (yc + rm - 128) >> 8;
      if (qa < 0) qa = 0;
      if (qb > H - 1) qb = H - 1;
      for (int32_t ppy = qa; ppy <= qb; ppy++) {
        int32_t d = (ppy << 8) + 128 - yc;
        if (d < 0) d = -d;
        d = (d * ax) >> 14;
        if (d >= reach) continue;
        const int32_t w = PR[d >> 3];
        const int p = ppy * W + ppx;
        const int32_t v = (((w * I) >> 12) * (hmin + HZ[(ppy >> 1) * (W >> 1) + (ppx >> 1)])) >> 8;
        add3(p, v, cc);
      }
    }
  } else {
    const int32_t ya = y0 < y1 ? y0 : y1, yb = y0 < y1 ? y1 : y0;
    const int32_t pa0 = (ya + 127) >> 8, pb = (yb - 128) >> 8;
    const int32_t span = y1 - y0;
    const int32_t slope = (ca * 16384) / sa;
    const int32_t dI = span == 0 ? 0 : ((I1 - I0) * 4096) / span;
    const int32_t rm = (reach * 16384) / ay;
    for (int32_t ppy = pa0 < 0 ? 0 : pa0; ppy <= pb && ppy < H; ppy++) {
      const int32_t yc = (ppy << 8) + 128;
      const int32_t xc = x0 + (((yc - y0) * slope) >> 14);
      const int32_t I = I0 + (((yc - y0) * dI) >> 12);
      int32_t qa = (xc - rm + 127) >> 8, qb = (xc + rm - 128) >> 8;
      if (qa < 0) qa = 0;
      if (qb > W - 1) qb = W - 1;
      for (int32_t ppx = qa; ppx <= qb; ppx++) {
        int32_t d = (ppx << 8) + 128 - xc;
        if (d < 0) d = -d;
        d = (d * ay) >> 14;
        if (d >= reach) continue;
        const int32_t w = PR[d >> 3];
        const int p = ppy * W + ppx;
        const int32_t v = (((w * I) >> 12) * (hmin + HZ[(ppy >> 1) * (W >> 1) + (ppx >> 1)])) >> 8;
        add3(p, v, cc);
      }
    }
  }
}

static const int8_t STX[13] = {0, -1, 1, 0, 0, -1, 1, -1, 1, -2, 2, 0, 0};
static const int8_t STY[13] = {0, 0, 0, -1, 1, -1, -1, 1, 1, 0, 0, -2, 2};
static const int16_t STF[13] = {256, 120, 120, 120, 120, 44, 44, 44, 44, 30, 30, 30, 30};

static void star(int32_t x, int32_t y, int32_t cr, int32_t cg, int32_t cb, int32_t v) {
  const int32_t qx = x >> 8, qy = y >> 8;
  for (int k = 0; k < 13; k++) {
    const int32_t X = qx + STX[k], Y = qy + STY[k];
    if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
    const int32_t q = (STF[k] * v) >> 8;
    uint16_t* o = acc3 + (Y * W + X) * 3;
    o[0] = (uint16_t)(o[0] + ((cr * q) >> 8));
    o[1] = (uint16_t)(o[1] + ((cg * q) >> 8));
    o[2] = (uint16_t)(o[2] + ((cb * q) >> 8));
  }
}

static void mirror(int m) {
  const int32_t a = MA[m];
  const int32_t ux = cosA(a), uy = sinA(a);
  const int32_t cx = MX[m], cy = MY[m];
  const int32_t lx = ML3[m * 3], lg = ML3[m * 3 + 1], lb = ML3[m * 3 + 2];
  const int kind = MS[m] < st ? 1 + (MS[m] & 1) : 0;
  const int32_t ml = kind ? GL : ML, rl = kind ? RG : RM;
  const int32_t br = kind == 0 ? 40 : kind == 1 ? 66 : 12;
  const int32_t bgc = kind == 0 ? 42 : kind == 1 ? 36 : 48;
  const int32_t bb = kind == 0 ? 50 : kind == 1 ? 12 : 68;
  const bool xm = (ux < 0 ? -ux : ux) >= (uy < 0 ? -uy : uy);
  const int32_t slope = xm ? (uy * 16384) / ux : (ux * 16384) / uy;
  const int32_t c0 = xm ? cx : cy, c1 = xm ? cy : cx, lim = xm ? W : H, lim1 = xm ? H : W;
  for (int32_t A = (c0 - rl - 128) >> 8, Ab = (c0 + rl - 128) >> 8; A <= Ab; A++) {
    if (A < 0 || A >= lim) continue;
    const int32_t bc = c1 + ((((A << 8) + 128 - c0) * slope) >> 14);
    for (int32_t B = (bc - 200) >> 8, Bb = (bc + 200) >> 8; B <= Bb; B++) {
      if (B < 0 || B >= lim1) continue;
      const int32_t X = xm ? A : B, Y = xm ? B : A;
      const int32_t wx = (X << 8) + 128 - cx, wy = (Y << 8) + 128 - cy;
      int32_t ac = (wx * uy - wy * ux) >> 14;
      if (ac < 0) ac = -ac;
      if (ac > 224) continue;
      int32_t al = (wx * ux + wy * uy) >> 14;
      if (al < 0) al = -al;
      if (al > ml + 96) continue;
      int32_t f = 256 - ac;
      if (al > ml) f = (f * (ml + 96 - al)) / 96;
      if (f <= 0) continue;
      uint16_t* o = acc3 + (Y * W + X) * 3;
      o[0] = (uint16_t)(o[0] + ((f * (br + (lx >> 3))) >> 8));
      o[1] = (uint16_t)(o[1] + ((f * (bgc + (lg >> 3))) >> 8));
      o[2] = (uint16_t)(o[2] + ((f * (bb + (lb >> 3))) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !acc3) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  trace();
  if ((T >> 2) != sT) {
    sT = T >> 2;
    smoke();
  }
  if (ht != pH) {
    pH = ht;
    profile();
  }
  memset(acc3, 0, (size_t)W * H * 3 * sizeof(uint16_t));
  for (int m = 0; m < n; m++) mirror(m);
  for (int k = 0; k < ns; k++) beam(k);
  const int32_t gl = 90 + ((512 - ht) >> 2);
  for (int k = 0; k < ns; k++) {
    if (SH[k] == -1) continue;
    const int32_t* c = COL[SC[k]];
    const int32_t v = SH[k] == -3 ? (SI1[k] * gl) >> 14 : (SI1[k] * gl) >> 12;
    star(SX1[k], SY1[k], (c[0] + 255) >> 1, (c[1] + 255) >> 1, (c[2] + 255) >> 1, v);
  }
  const int32_t sc = 110 + ((512 - ht) >> 2);
  for (int d = 0; d < NDUST; d++) {
    const int32_t X = DX[d] >> 8, Y = DY[d] >> 8;
    const uint16_t* o = acc3 + (Y * W + X) * 3;
    const int32_t er = o[0], eg = o[1], eb = o[2];
    const int32_t m = er > eg ? (er > eb ? er : eb) : eg > eb ? eg : eb;
    DG[d * 4 + 3] = 0;
    if (m < 64) continue;
    DG[d * 4] = (er * 255) / m;
    DG[d * 4 + 1] = (eg * 255) / m;
    DG[d * 4 + 2] = (eb * 255) / m;
    DG[d * 4 + 3] = (sc * (m > 192 ? 128 : m - 64)) >> 7;
  }
  for (int d = 0; d < NDUST; d++) {
    if (DG[d * 4 + 3] == 0) continue;
    star(DX[d], DY[d], DG[d * 4], DG[d * 4 + 1], DG[d * 4 + 2], DG[d * 4 + 3]);
  }
  for (int e = 0; e < NE; e++) {
    const int32_t* c = COL[0];
    const int32_t qx = EX[e] >> 8, qy = EY[e] >> 8;
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        const int32_t X = qx + i, Y = qy + j;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        uint16_t* o = acc3 + (Y * W + X) * 3;
        const int32_t f = (i == 0 && j == 0) ? 256 : 70;
        o[0] = (uint16_t)(o[0] + ((c[0] * f) >> 8));
        o[1] = (uint16_t)(o[1] + ((c[1] * f) >> 8));
        o[2] = (uint16_t)(o[2] + ((c[2] * f) >> 8));
      }
  }
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const uint16_t* o = acc3 + (y * W + x) * 3;
      const int32_t cr = o[0] + 2, cg = o[1] + 2, cb = o[2] + 4;
      PFCanvas::setPixel(x, y, TONE[cr > 1024 ? 1024 : cr], TONE[cg > 1024 ? 1024 : cg], TONE[cb > 1024 ? 1024 : cb]);
    }
  PFCanvas::present();
}
}  // namespace Carom
