// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Culm
// Author:  patternflow-lab
// Lineage: damped bending of a standing stem under a gust front, one oscillator per culm; painter's order with aerial perspective; the drawing original, pattern round 369
// Twin:    incoming/pattern-study/patterns/culm.js (the JavaScript is the source of truth)
//
// The device's copy of Culm, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() places the stems from one 32-bit random draw, builds the
// sine, bend, joint, reciprocal, glare and beam tables, takes two 24 KB
// pictures from PFMem and runs the wind for a few seconds, all integers. A
// frame refreshes a quarter of the rows for the near stems and a sixteenth for
// the haze and the far ranks, and the panel gets the whole picture every frame
// from the two pictures. A refreshed row is a haze read per LED (one glare
// read, two beam reads, one palette entry), then each stem that reaches the
// row paints a few band colours it mixed once. No libm call runs, nothing is
// allocated after setup(), and the statics come to about 18 KB. The oscillators
// step in fixed 8 ms steps of integer arithmetic and the clocks are 32-bit
// integers in microseconds that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Culm {
const char* NAME = "Culm";
const char* const KNOB_LABELS[4] = {"Grove", "Gust", "Haze", "Sun"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NL = 6;
constexpr int NC = 64;
constexpr int STEP_US = 8000;

// knobs, opening where the Lab opens them
float groveK = 0.0f;
float gustK = 2.0f;
float hazeK = 0.0f;
float sunK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn

static const int LN[NL] = {22, 16, 11, 7, 5, 3};
static const int LW[NL] = {30, 44, 62, 86, 118, 172};
static const int LS[NL] = {8, 10, 14, 20, 28, 48};
static const int LA[NL] = {90, 140, 205, 282, 384, 560};
static const int LF[NL] = {110, 84, 58, 36, 20, 8};
static const int LSH[NL] = {40, 34, 24, 12, 4, 0};
int SOFT[NL];
int IS[NL];
static const int LIT[NL][3] = {{40, 86, 46}, {30, 70, 34}, {20, 52, 24}, {13, 36, 16}, {8, 24, 10}, {4, 12, 6}};
static const int SHD[NL][3] = {{12, 30, 18}, {9, 22, 13}, {6, 16, 9}, {4, 11, 6}, {2, 7, 4}, {1, 3, 2}};

int16_t BX[NC];
int16_t WQ[NC];
uint8_t LY[NC];
uint8_t RK[NC];
int16_t LEAN[NC];
int16_t CUR[NC];
uint16_t CPH[NC];
uint8_t CFQ[NC];
uint32_t NODEM[NC * 4];
int32_t W2[NC];
int32_t CZ[NC];
uint16_t TPH[NC];
int32_t D[NC];
int32_t V[NC];
int16_t P[NC];
int32_t TIP[NC];

int16_t BEND[FRAME_H];
int16_t TAPER[FRAME_H];
int32_t RCP[256];
int32_t RHW[1024];
uint8_t GLT[1024];
uint8_t BEAM[256];
uint8_t LEAFT[1024];
uint8_t BEAM2[256];
int32_t GP[81];
int32_t NV[9];
uint32_t MA[81], MB[81], PA0[81], PB0[81];
uint32_t mc = 0u;
int PM = 0;
constexpr int NLF = 10;
int32_t LX[NLF], LR[NLF], LP[NLF];
uint32_t lf = 0xf1f00000u;
uint8_t HR[256];
uint8_t HG[256];
uint8_t HB[256];
int32_t DX2[FRAME_W];
int32_t ROW[FRAME_W * 3];
int32_t COL[12];
int32_t FOG[NL];
static uint8_t* FB = nullptr;    // what the panel gets every frame, from PFMem
static uint8_t* BGFB = nullptr;  // the haze and the far ranks, a row at a time, from PFMem

static const int LTB[4] = {34, 92, 160, 232};
static const int RIMT[4] = {24, 0, 0, 200};
constexpr int NF = 49;

int LJX = 0;
int SX = 0, SY = 0, GK = 0, BK = 0, BP1 = 0, BP2 = 0, RDY2 = 0, RRCP = 0, RRB = 0, ST_HZK = 0;

static const int HAZE[3][7][4] = {
  {{0, 3, 7, 4}, {50, 12, 28, 12}, {100, 52, 70, 28}, {150, 128, 128, 52}, {200, 208, 184, 96}, {235, 250, 228, 160}, {255, 255, 250, 222}},
  {{0, 3, 9, 8}, {50, 10, 32, 24}, {100, 40, 84, 40}, {150, 104, 138, 52}, {200, 190, 200, 96}, {235, 248, 240, 170}, {255, 255, 252, 232}},
  {{0, 3, 10, 12}, {50, 9, 38, 34}, {100, 30, 96, 64}, {150, 84, 152, 80}, {200, 168, 214, 130}, {235, 230, 246, 196}, {255, 255, 255, 242}},
};

// the state: clocks in microseconds as 32-bit integers, the knobs as integers
uint32_t sun1 = 0x20000000u, sun2 = 0x70000000u, hz1 = 0x10000000u, hz2 = 0x90000000u;
uint32_t g0 = 0x30000000u, g1 = 0x80000000u, g2 = 0xc0000000u, e0 = 0x10000000u, e1 = 0x60000000u, e2 = 0xa0000000u;
uint32_t tbClk = 0u, bm1 = 0u, bm2 = 0x40000000u;
int acc = 0, pal = -1, fr = 0;
bool primed = false;
int grove = 256, gust = 128, haze = 128, sunI = 15;
bool built = false;

uint32_t rs = 1;
inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

inline int lerp(int a, int b, int t) { return a + (((b - a) * t) >> 8); }

int tr = 0, tg = 0, tbl = 0;
void stopAt(const int (*stops)[4], int n, int i) {
  int s = 0;
  while (s < n - 2 && i > stops[s + 1][0]) s++;
  const int* a = stops[s];
  const int* b = stops[s + 1];
  const int span = b[0] - a[0];
  const int t = span > 0 ? ((i - a[0]) * 256) / span : 0;
  tr = lerp(a[1], b[1], t);
  tg = lerp(a[2], b[2], t);
  tbl = lerp(a[3], b[3], t);
}

int vdc(int k) {
  int r = 0, f = 128;
  while (k > 0) {
    if (k & 1) r += f;
    k >>= 1;
    f >>= 1;
  }
  return r;
}

void build(uint32_t seed) {
  rs = seed | 1u;
  for (int i = 0; i < 8; i++) rnd();
  int c = 0;
  for (int l = 0; l < NL; l++) {
    const int n = LN[l];
    const int gap = 1216 / n;
    for (int k = 0; k < n; k++) {
      LY[c] = (uint8_t)l;
      const int jm = (gap * 7) / 10;
      const int jit = (int)(rnd() % (uint32_t)jm) - (jm >> 1);
      BX[c] = (int16_t)(-40 + k * gap + (gap >> 1) + jit);
      WQ[c] = (int16_t)(LW[l] + (int)(rnd() % (uint32_t)(LW[l] >> 2)) - (LW[l] >> 3));
      RK[c] = (uint8_t)(vdc(k) + (l * 29) % 31);
      LEAN[c] = (int16_t)((int)(rnd() % 120u) - 60);
      CUR[c] = (int16_t)(4 + (int)(rnd() % (uint32_t)(6 + l * 2)));
      CPH[c] = (uint16_t)(rnd() & 1023u);
      CFQ[c] = (uint8_t)(3 + (int)(rnd() % 4u));
      const int sp = 11 + l * 2 + (int)(rnd() % 9u);
      const int off = (int)(rnd() % 30u);
      for (int y = 0; y < FRAME_H; y++)
        if ((off + y) % sp < 1 + (l >> 1)) NODEM[c * 4 + (y >> 5)] |= 1u << (y & 31);
      const int fi = (int)(rnd() % 16u);
      W2[c] = 2048 + fi * 280;
      CZ[c] = 170 + fi * 9;
      TPH[c] = (uint16_t)(rnd() & 1023u);
      D[c] = 0;
      V[c] = 0;
      c++;
    }
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int u = (127 - y) * 256;
    const int q = u / 127;
    BEND[y] = (int16_t)((q * q) >> 8);
    TAPER[y] = (int16_t)(232 + ((y * 48) >> 7));
  }
  for (int i = 0; i < 256; i++) RCP[i] = i > 0 ? 65536 / i : 65536;
  for (int i = 1; i < 1024; i++) RHW[i] = 65536 / i;
  RHW[0] = 65536;
  for (int i = 0; i < 1024; i++) {
    const int r2 = i * 16;
    const int halo = (255 * 700) / (700 + r2);
    const int k = (255 * 30) / (30 + r2);
    const int core = (k * k) >> 8;
    const int g = ((halo * 170) >> 8) + core;
    GLT[i] = (uint8_t)(g > 255 ? 255 : g);
  }
  for (int t = 0; t < 2; t++) {
    const int n = t == 0 ? 24 : 9;
    int pts[24];
    for (int i = 0; i < n; i++) pts[i] = (int)(rnd() & 255u);
    uint8_t* tbl2 = t == 0 ? BEAM : BEAM2;
    for (int i = 0; i < 256; i++) {
      const int f = i * n;
      const int i0 = (f >> 8) % n, i1 = (i0 + 1) % n, fr = f & 255;
      const int a = pts[i0], b = pts[i1];
      const int s = (fr * fr * (768 - 2 * fr)) >> 16;
      const int v = a + (((b - a) * s) >> 8);
      tbl2[i] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
  for (int i = 0; i < 1024; i++) LEAFT[i] = (uint8_t)(rnd() & 255u);
  for (int pass = 0; pass < 2; pass++) {
    uint8_t tmp[1024];
    for (int y = 0; y < 32; y++)
      for (int x = 0; x < 32; x++) {
        int sum = 0;
        for (int dy = -1; dy <= 1; dy++)
          for (int dx = -1; dx <= 1; dx++) sum += LEAFT[((y + dy) & 31) * 32 + ((x + dx) & 31)];
        tmp[y * 32 + x] = (uint8_t)(sum / 9);
      }
    for (int i = 0; i < 1024; i++) LEAFT[i] = tmp[i];
  }
  for (int i = 0; i < 1024; i++) {
    const int v = 128 + (LEAFT[i] - 128) * 5;
    LEAFT[i] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
  }
  for (int i = 0; i < 81; i++) {
    MA[i] = 90u + (rnd() % 230u);
    MB[i] = 50u + (rnd() % 130u);
    PA0[i] = (rnd() & 1023u) << 22;
    PB0[i] = (rnd() & 1023u) << 22;
  }
  for (int i = 0; i < NLF; i++) {
    LX[i] = 4 + (int)(rnd() % 56u);
    LR[i] = i * 120 + (int)(rnd() % 90u);
    LP[i] = (int)(rnd() & 1023u);
  }
}

// one physics step of 8 ms: the wind at each stem, then its oscillator
void step() {
  const int gk = gust;
  const int a0 = 64 + (((SIN[e0 >> 22] + 16384) * 192) >> 15);
  const int a1 = 64 + (((SIN[e1 >> 22] + 16384) * 192) >> 15);
  const int a2 = 64 + (((SIN[e2 >> 22] + 16384) * 192) >> 15);
  const int x0 = -24 + (int)((((g0 >> 16) * 300u)) >> 16);
  const int x1 = -24 + (int)((((g1 >> 16) * 300u)) >> 16);
  const int x2 = -24 + (int)((((g2 >> 16) * 300u)) >> 16);
  const int tb = (int)(tbClk >> 22);
  for (int c = 0; c < NC; c++) {
    const int cx = BX[c] >> 4;
    int g = 0;
    int dx = cx - x0;
    int b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a0) >> 8;
    dx = cx - x1;
    b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a1) >> 8;
    dx = cx - x2;
    b = dx > 0 ? 256 - dx * 40 : 256 + (dx * 9);
    if (b > 0) g += (b * a2) >> 8;
    const int breath = 30 + ((SIN[(tb + TPH[c]) & 1023] * 18) >> 14);
    const int wind = ((g * 3) >> 3) + breath;
    const int target = (gk * wind) >> 5;
    const int force = (W2[c] * target) >> 8;
    const int a = force - ((W2[c] * D[c]) >> 8) - ((CZ[c] * V[c]) >> 8);
    V[c] += (a * 131) >> 14;
    D[c] += (V[c] * 131) >> 14;
  }
}

void setup() {
  // Bhaskara's rational sine in integers, so the table matches the browser's bit for bit
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  if (!FB) FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  if (!BGFB) BGFB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  build(esp_random());
  built = true;
  // the stems start already swaying: the wind is run for a few seconds before the first frame
  gust = 128;
  for (int i = 0; i < 500; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &groveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &gustK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sunK, 0.0f, 1.0f, 1.0f / 48.0f);
  grove = PFMath::ifloor(70.0f + (groveK + 1.0f) * 120.0f);
  gust = PFMath::ifloor(gustK * 64.0f);
  haze = PFMath::ifloor((hazeK + 1.0f) * 128.0f);
  sunI = PFMath::ifloor(sunK * 256.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  sun1 += us * 19u;
  sun2 += us * 29u;
  hz1 += us * 23u;
  hz2 += us * 41u;
  g0 += us * 71u;
  g1 += us * 53u;
  g2 += us * 37u;
  e0 += us * 13u;
  e1 += us * 17u;
  e2 += us * 11u;
  tbClk += us * 211u;
  bm1 += us * 7u;
  bm2 -= us * 5u;
  mc += us;
  lf += us * 29u;

  fr++;
  acc += (int)us;
  if (acc > 8 * STEP_US) acc = 8 * STEP_US;
  while (acc >= STEP_US) {
    step();
    acc -= STEP_US;
  }
}

int lumAt(int x) {
  int gi = (DX2[x] + RDY2) >> 4;
  gi = gi > 1023 ? 1023 : gi;
  const int gl = (GLT[gi] * GK) >> 8;
  const int rc = (((x - SX) * RRCP) >> 7) & 255;
  const int bm = (BEAM[(rc + BP1) & 255] + BEAM2[(rc * 3 + BP2) & 255]) >> 1;
  const int bmv = ((bm - 96) * BK * (gl + 40)) >> 16;
  const int fx = x & 7;
  const int pv = (NV[x >> 3] * (8 - fx) + NV[(x >> 3) + 1] * fx) >> 3;
  const int lum = RRB + gl + (bmv > 0 ? bmv : bmv >> 1) + ((pv * PM) >> 14);
  return lum < 0 ? 0 : lum > 255 ? 255 : lum;
}

void rowSetup(int y) {
  const int ky = y >> 4, fy = y & 15;
  for (int g = 0; g < 9; g++) NV[g] = (GP[ky * 9 + g] * (16 - fy) + GP[ky * 9 + 9 + g] * fy) >> 4;
  const int dy = y - SY;
  RDY2 = dy * dy;
  const int ady = (dy < 0 ? -dy : dy) + 16;
  RRCP = RCP[ady > 255 ? 255 : ady];
  int b = 128 - ((y * 56) >> 7) + ((ST_HZK * 36) >> 8);
  const int m = y - 108;
  if (m > -20 && m < 20) b += 20 - (m < 0 ? -m : m);
  if (y > 116) b -= (y - 116) * 4;
  RRB = b;
}

int leafAt(int lum, int x, int y) {
  const int v = LEAFT[(((y * 7) >> 3) & 31) * 32 + ((((x * 7) >> 3) + LJX) & 31)];
  int cov = (v - (120 + ((y * 5) >> 1))) * 5;
  if (cov <= 0) return lum;
  cov = cov > 255 ? 255 : cov;
  return lum - ((lum * cov) >> 9) - (cov >> 3);
}

void paintStems(int y, int c0, int c1) {
  for (int c = c0; c < c1; c++) {
    const int p = P[c];
    if (p == 0) continue;
    const int l = LY[c];
    const int node = (int)((NODEM[c * 4 + (y >> 5)] >> (y & 31)) & 1u);
    const int cx = BX[c] + ((LEAN[c] * (127 - y)) >> 7) + ((CUR[c] * SIN[(y * CFQ[c] + CPH[c]) & 1023]) >> 14) + ((TIP[c] * BEND[y]) >> 8);
    int hw = (WQ[c] * TAPER[y]) >> 9;
    hw = (hw * (192 + (p >> 2))) >> 8;
    if (node) hw += 3 + l;
    const int soft = SOFT[l];
    int x0 = (cx - hw - soft) >> 4;
    int x1 = (cx + hw + soft) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > FRAME_W - 1) x1 = FRAME_W - 1;
    if (x1 < x0) continue;
    const int lum = lumAt(cx < 0 ? 0 : cx > 1023 ? 63 : cx >> 4);
    const int hr = HR[lum], hg = HG[lum], hb = HB[lum];
    const int rimK = (lum + 40 > 255 ? 255 : lum + 40);
    const int fog = FOG[l];
    const int* lit = LIT[l];
    const int* shd = SHD[l];
    int sw = 128 + (SX * 16 - cx) * 2;
    sw = sw < 0 ? 0 : sw > 256 ? 256 : sw;
    for (int k = 0; k < 4; k++) {
      const int lt = LTB[3 - k] + (((LTB[k] - LTB[3 - k]) * sw) >> 8);
      int r = shd[0] + (((lit[0] - shd[0]) * lt) >> 8);
      int g = shd[1] + (((lit[1] - shd[1]) * lt) >> 8);
      int b = shd[2] + (((lit[2] - shd[2]) * lt) >> 8);
      if (node) {
        r += 16;
        g += 22;
        b += 6;
      }
      const int rim = (((RIMT[k] * sw + RIMT[3 - k] * (256 - sw)) >> 8) * rimK) >> 8;
      r += ((hr - r) * rim) >> 8;
      g += ((hg - g) * rim) >> 8;
      b += ((hb - b) * rim) >> 8;
      COL[k * 3] = r + (((hr - r) * fog) >> 8);
      COL[k * 3 + 1] = g + (((hg - g) * fog) >> 8);
      COL[k * 3 + 2] = b + (((hb - b) * fog) >> 8);
    }
    const int ihw = RHW[hw > 1023 ? 1023 : hw];
    const int is = IS[l];
    const int edge = hw - soft;
    for (int x = x0; x <= x1; x++) {
      const int d = (x << 4) + 8 - cx;
      const int ad = d < 0 ? -d : d;
      int a;
      if (ad <= edge) a = p;
      else {
        a = ((hw + soft - ad) * is) >> 8;
        if (a <= 0) continue;
        a = ((a > 255 ? 255 : a) * p) >> 8;
      }
      int t = ((d + hw) * ihw) >> 9;
      t = t < 0 ? 0 : t > 255 ? 255 : t;
      const int o = x * 3, q = (t >> 6) * 3;
      if (a >= 255) {
        ROW[o] = COL[q];
        ROW[o + 1] = COL[q + 1];
        ROW[o + 2] = COL[q + 2];
      } else {
        ROW[o] += ((COL[q] - ROW[o]) * a) >> 8;
        ROW[o + 1] += ((COL[q + 1] - ROW[o + 1]) * a) >> 8;
        ROW[o + 2] += ((COL[q + 2] - ROW[o + 2]) * a) >> 8;
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !FB || !BGFB) {
    PFCanvas::present();
    return;
  }
  const int sunH = sunI;
  SX = 32 + ((SIN[sun1 >> 22] * 10) >> 14) + ((SIN[sun2 >> 22] * 6) >> 14);
  SY = 62 - ((150 * sunH) >> 8);
  const int hzr = haze + ((SIN[hz1 >> 22] * 22) >> 14) + ((SIN[hz2 >> 22] * 14) >> 14);
  const int hzk = hzr < 0 ? 0 : hzr > 256 ? 256 : hzr;
  ST_HZK = hzk;
  const int fogScale = 40 + ((hzk * 420) >> 8);
  for (int l = 0; l < NL; l++) {
    const int f = (LF[l] * fogScale) >> 8;
    FOG[l] = f > 240 ? 240 : f;
    SOFT[l] = LS[l] + ((hzk * LSH[l]) >> 8);
    IS[l] = 32768 / SOFT[l];
  }
  GK = 70 + ((hzk * 190) >> 8);
  BK = 10 + ((hzk * 290) >> 8);
  LJX = (SIN[tbClk >> 22] * gust) >> 17;
  PM = 34 + ((hzk * 90) >> 8);
  for (int i = 0; i < 81; i++) {
    const int a = SIN[(uint32_t)(mc * MA[i] + PA0[i]) >> 22];
    const int b = SIN[(uint32_t)(mc * MB[i] + PB0[i]) >> 22];
    GP[i] = (a + b) >> 1;
  }
  BP1 = (int)(bm1 >> 22);
  BP2 = (int)(bm2 >> 22);

  if (pal != sunH) {
    pal = sunH;
    const int s = sunH < 128 ? sunH * 2 : (sunH - 128) * 2;
    const int ss = s > 255 ? 255 : s;
    const int a = sunH < 128 ? 0 : 1;
    for (int i = 0; i < 256; i++) {
      stopAt(HAZE[a], 7, i);
      const int ar = tr, ag = tg, ab = tbl;
      stopAt(HAZE[a + 1], 7, i);
      HR[i] = (uint8_t)lerp(ar, tr, ss);
      HG[i] = (uint8_t)lerp(ag, tg, ss);
      HB[i] = (uint8_t)lerp(ab, tbl, ss);
    }
  }
  for (int x = 0; x < FRAME_W; x++) {
    const int d = x - SX;
    DX2[x] = d * d;
  }
  for (int c = 0; c < NC; c++) {
    int p = (grove - RK[c]) * 4;
    p = p < 0 ? 0 : p > 255 ? 255 : p;
    P[c] = (int16_t)p;
    TIP[c] = (D[c] * LA[LY[c]]) >> 12;
  }

  const bool all = !primed;
  const int fp = fr & 15, np = fr & 3;
  for (int y = 0; y < FRAME_H; y++) {
    const bool doFar = all || (y & 15) == fp;
    const bool doNear = all || (y & 3) == np;
    if (!doFar && !doNear) continue;
    rowSetup(y);
    const int ro = y * FRAME_W * 3;
    if (doFar) {
      for (int x = 0; x < FRAME_W; x++) {
        int lum = lumAt(x);
        if (y < 50) lum = leafAt(lum < 0 ? 0 : lum, x, y);
        lum = lum < 0 ? 0 : lum;
        ROW[x * 3] = HR[lum];
        ROW[x * 3 + 1] = HG[lum];
        ROW[x * 3 + 2] = HB[lum];
      }
      paintStems(y, 0, NF);
      for (int i = 0; i < FRAME_W * 3; i++) BGFB[ro + i] = (uint8_t)(ROW[i] > 255 ? 255 : ROW[i] < 0 ? 0 : ROW[i]);
    }
    if (doNear) {
      if (!doFar)
        for (int i = 0; i < FRAME_W * 3; i++) ROW[i] = BGFB[ro + i];
      paintStems(y, NF, NC);
      for (int i = 0; i < FRAME_W * 3; i++) FB[ro + i] = (uint8_t)(ROW[i] > 255 ? 255 : ROW[i] < 0 ? 0 : ROW[i]);
    }
  }
  primed = true;
  for (int y = 0; y < FRAME_H; y++) {
    int f = y * FRAME_W * 3;
    for (int x = 0; x < FRAME_W; x++, f += 3) PFCanvas::setPixel(x, y, FB[f], FB[f + 1], FB[f + 2]);
  }
  const int u = (int)(lf >> 18);
  for (int i = 0; i < NLF; i++) {
    const int a = (u - LR[i]) & 16383;
    if (a >= 1500) continue;
    const int ly = (a * 85) >> 10;
    const int lx = LX[i] + ((SIN[(a * 3 + LP[i]) & 1023] * (4 + (i & 3))) >> 14) + ((a * gust) >> 14);
    const int wide = (a >> 5) & 1;
    const int lw = wide ? 3 : 2, lh = wide ? 2 : 3;
    for (int dy = 0; dy < lh; dy++)
      for (int dx = 0; dx < lw; dx++) {
        const int px = lx + dx, py = ly + dy;
        if (px < 0 || px >= FRAME_W || py < 0 || py >= FRAME_H) continue;
        if (dx == lw - 1 && dy == lh - 1) continue;
        const int f = (py * FRAME_W + px) * 3;
        if (dx == 0 && dy == 0) {
          const int r = (FB[f] >> 1) + 70, g = (FB[f + 1] >> 1) + 80, b = (FB[f + 2] >> 1) + 10;
          PFCanvas::setPixel(px, py, r > 255 ? 255 : r, g > 255 ? 255 : g, b);
        } else {
          PFCanvas::setPixel(px, py, FB[f] >> 2, FB[f + 1] >> 2, FB[f + 2] >> 2);
        }
      }
  }
  PFCanvas::present();
}
}  // namespace Culm
