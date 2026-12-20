// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Snow Load
// Author:  patternflow-lab
// Lineage: original, pattern round 637
// Twin:    incoming/pattern-study/patterns/snow-load.js (the JavaScript is the source of truth)
// Round:   637
//
// The device's copy of Snow Load, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, how much of its
// length a bent bough keeps across, the snow's profile along a bough, and takes
// about 67 KB from the heap in one piece: 240 bough slots, 96 clumps, 160
// sparks, 420 flakes, two copies of the 32 by 64 powder grid and the frame. A
// tick works out each bough's shape, loads it, moves its spring and lets go of
// its snow when it is full, too steep or thrown; moves each clump and tests it
// against the boughs below it on its own tree; moves the sparks; sinks, drifts,
// spreads and thins the powder, passing over the rows of the grid that hold
// none; and moves the flakes. A frame lays the sky by rows, draws each tree's
// core, trunk and boughs column by column, the pile, the powder read from the
// grid with fixed weights where the grid holds any, the clumps, the sparks and
// the flakes. The first update() runs
// 240 ticks before the panel opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SnowLoad {
const char* NAME = "Snow Load";
const char* const KNOB_LABELS[4] = {"Wet", "Trees", "Flurry", "Crown"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 240;     // ticks run before the panel opens
constexpr int32_t GW = 32, GH = 64, NG = GW * GH;  // the powder grid, two LEDs a cell
constexpr int32_t NB = 240;      // bough slots
constexpr int32_t NC = 96;       // clump slots
constexpr int32_t NF = 420;      // flake slots
constexpr int32_t NS = 160;      // spark slots: the glitter thrown off as a bough lets go
constexpr int32_t HZ = 116;      // the horizon row
constexpr int32_t FULL = 65536;  // a bough's fill when it holds all it can

// trees for each count: x of the trunk, base row, height, scale (of 256), depth (0 near, 2 far);
// listed far first, so they are drawn in order
static const int16_t LAY[15][5] = {
    {32, 124, 116, 256, 0},
    {50, 118, 70, 150, 1}, {24, 124, 112, 248, 0},
    {6, 118, 64, 138, 2}, {55, 119, 82, 172, 1}, {27, 124, 114, 252, 0},
    {6, 118, 62, 130, 2}, {40, 117, 52, 110, 2}, {53, 120, 84, 180, 1}, {23, 124, 112, 250, 0},
    {4, 118, 64, 140, 2}, {36, 117, 56, 120, 2}, {61, 117, 50, 110, 2}, {50, 121, 90, 190, 1}, {19, 124, 108, 240, 0},
};
static const int32_t LAYAT[5] = {0, 1, 3, 6, 10};
static const int32_t HAZE[3] = {0, 92, 150};  // how much of the sky each depth takes on

static const int32_t A_WQ[3] = {118, 256, 330};
static const int32_t A_A0[3] = {-150, 26, -12};
static const int32_t A_C0[3] = {28, 124, 40};
static const int32_t A_CAP[3] = {300, 900, 1600};
static const int32_t A_STIFF[3] = {4200, 2300, 1900};
static const int32_t A_PW[3] = {190, 110, 34};
static const int32_t A_CSZ[3] = {260, 900, 2400};
static const int32_t A_BASE[3] = {26, 160, 420};
static const int32_t A_SLIDE[3] = {420, 560, 720};
static const int32_t A_WHIP[3] = {140, 220, 360};
static const int32_t A_FULLSHED[3] = {200, 228, 244};
static const int32_t A_ER[3] = {22, 9, 3};

float wetK = 0.0f, treesK = 2.0f, flurryK = 0.0f, crownK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t COS1[256];
static int16_t P[257];
static int32_t PAV = 1;
static bool tablesBuilt = false;

// state
static uint32_t rs = 1;
static int32_t init = 0, nt = 0, acc = 0, nb = 0;
static uint32_t tk = 0;
static int32_t TX[5], TB[5], TH[5], TS[5], TD[5], T0[5], T1[5];
static int32_t RID[W], G[W];
static int32_t SR[H], SG[H], SB[H];
static int32_t sk = 0;
static int32_t fall = 160, wx = 0, gt = 300, gp = 0, gl = 1, gm = 0, gd = 1, ga = 0, moon = 200;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t *BT = nullptr, *BS, *BF, *BY, *BJ, *BR, *BM, *BD, *BV, *BL, *BA, *BC, *BX, *BP, *BK;
static int32_t *CX, *CY, *CU, *CV, *CM, *CT, *CB;
static uint8_t* CS;
static int32_t *FX, *FY, *FV, *FP;
static int32_t *SX, *SY, *SU, *SV, *SL;
static uint8_t* FZ;
static int32_t *M, *M2;
static uint32_t MR[GH];
static uint8_t* FB;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline uint32_t ihash(int32_t v) {
  uint32_t x = (uint32_t)v;
  x = (x ^ (x >> 16)) * 0x45d9f3bu;
  x = (x ^ (x >> 16)) * 0x45d9f3bu;
  return x ^ (x >> 16);
}
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}
static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

static void tables() {
  if (tablesBuilt) return;
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((16LL * q * 16384) / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t i = 0; i < 256; i++) COS1[i] = (int16_t)((256 * 64 * 16) / isqrt((4096 + i * i) * 256));
  {
    static int32_t raw[257];
    int32_t mx = 0;
    for (int32_t u = 0; u <= 256; u++) {
      int32_t v = u * (256 - u) * (64 + u) / 256;
      if (u < 40) v = v * u / 40;
      raw[u] = v;
      if (v > mx) mx = v;
    }
    int32_t sum = 0;
    for (int32_t u = 0; u <= 256; u++) {
      P[u] = (int16_t)(raw[u] * 256 / mx);
      if (u < 256) sum += P[u];
    }
    PAV = sum >> 8;
  }
  const size_t bytes = (size_t)NB * 4 * 15 + (size_t)NC * 4 * 7 + (size_t)NF * 4 * 4 + (size_t)NS * 4 * 5 + (size_t)NG * 4 * 2 +
                       NC + NF + (size_t)N * 3;
  uint8_t* m = (uint8_t*)PFMem::alloc(bytes);
  if (!m) return;
  int32_t* q = (int32_t*)m;
  int32_t** bough[15] = {&BT, &BS, &BF, &BY, &BJ, &BR, &BM, &BD, &BV, &BL, &BA, &BC, &BX, &BP, &BK};
  for (int32_t i = 0; i < 15; i++) {
    *bough[i] = q;
    q += NB;
  }
  int32_t** clump[7] = {&CX, &CY, &CU, &CV, &CM, &CT, &CB};
  for (int32_t i = 0; i < 7; i++) {
    *clump[i] = q;
    q += NC;
  }
  int32_t** flake[4] = {&FX, &FY, &FV, &FP};
  for (int32_t i = 0; i < 4; i++) {
    *flake[i] = q;
    q += NF;
  }
  int32_t** spark[5] = {&SX, &SY, &SU, &SV, &SL};
  for (int32_t i = 0; i < 5; i++) {
    *spark[i] = q;
    q += NS;
  }
  M = q;
  q += NG;
  M2 = q;
  q += NG;
  uint8_t* u8 = (uint8_t*)q;
  CS = u8;
  u8 += NC;
  FZ = u8;
  u8 += NF;
  FB = u8;
  memset(m, 0, bytes);
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

static void shapeAll() {
  const int32_t wq = at3(A_WQ, k4);
  const int32_t a0 = at3(A_A0, k4);
  const int32_t c0 = at3(A_C0, k4);
  const int32_t capT = at3(A_CAP, k1);
  for (int32_t b = 0; b < nb; b++) {
    const int32_t t = BT[b], f = BF[b];
    int32_t L = 384 + 29 * f;
    L = (L * TS[t]) >> 8;
    L = (L * wq) >> 8;
    L = (L * BJ[b]) >> 8;
    L >>= 8;
    if (L < 1) L = 1;
    BL[b] = L;
    const int32_t d8 = BD[b] >> 4;
    const int32_t A = a0 + (d8 >> 1);
    const int32_t C = ((((c0 * (154 + ((f * 102) >> 8))) >> 8) * (176 + ((BR[b] >> 8) & 127))) >> 8) + (d8 >> 2);
    BA[b] = A;
    BC[b] = C;
    int32_t m = A + C;
    if (m < 0) m = -m;
    m >>= 2;
    if (m > 255) m = 255;
    int32_t lx = (L * COS1[m]) >> 8;
    if (lx < 1) lx = 1;
    BX[b] = lx;
    const int32_t cap = (L * capT * (200 + (BR[b] & 127))) >> 8;
    BK[b] = cap;
    const int32_t mass = ((BM[b] >> 4) * cap) >> 12;
    int32_t tp = mass * 256 / (lx * PAV);
    if (tp > 1900) tp = 1900;
    BP[b] = tp;
  }
}

static int32_t target(int32_t b) {
  const int32_t stiff = at3(A_STIFF, k4);
  const int32_t mass = ((BM[b] >> 4) * BK[b]) >> 12;
  return mass * BL[b] * 16 / stiff;
}

// the row (Q8) of a bough's top, under its snow, at h LEDs out from the trunk
static inline int32_t topAt(int32_t b, int32_t h) { return (BY[b] << 8) + BA[b] * h + BC[b] * h * h / BX[b]; }

static void layout() {
  const int32_t at = LAYAT[nt - 1];
  int32_t n = 0;
  for (int32_t t = 0; t < nt; t++) {
    const int16_t* e = LAY[at + t];
    TX[t] = e[0];
    TB[t] = e[1];
    TH[t] = e[2];
    TS[t] = e[3];
    TD[t] = e[4];
    const int32_t top = e[1] - e[2];
    int32_t tiers = e[2] / 5;
    if (tiers > 22) tiers = 22;
    if (tiers < 6) tiers = 6;
    T0[t] = n;
    for (int32_t i = 0; i < tiers; i++) {
      const int32_t y = top + 3 + (e[2] - 7) * i / (tiers - 1);
      const int32_t f = i * 256 / (tiers - 1);
      for (int32_t side = -1; side <= 1; side += 2) {
        if (n >= NB) break;
        BT[n] = t;
        BS[n] = side;
        BF[n] = f;
        BY[n] = y + (i > 0 && i < tiers - 1 ? rndi(3) - 1 : 0);
        BJ[n] = 176 + rndi(120);
        BR[n] = (int32_t)(rnd() & 0xffffu);
        BM[n] = 16384 + rndi(40000);
        BD[n] = 0;
        BV[n] = 0;
        n++;
      }
    }
    T1[t] = n;
  }
  nb = n;
  for (int32_t c = 0; c < NC; c++) CS[c] = 0;
  for (int32_t i = 0; i < NS; i++) SL[i] = 0;
  for (int32_t i = 0; i < NG; i++) M[i] = 0;
  for (int32_t y = 0; y < GH; y++) MR[y] = 0;
  for (int32_t x = 0; x < W; x++) {
    G[x] = 0;
    RID[x] = 2 + (int32_t)((ihash(x * 7 + 3) >> 29) & 3) + (int32_t)((ihash((x >> 2) + 101) >> 30) & 3);
  }
  shapeAll();
  for (int32_t b = 0; b < nb; b++) BD[b] = target(b);
  shapeAll();
}

static void addMist(int32_t x, int32_t y, int32_t v) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t i = (y >> 1) * GW + (x >> 1);
  const int32_t m = M[i] + v;
  M[i] = m > 60000 ? 60000 : m;
  MR[y >> 1] |= 1u << (x >> 1);
}

static void spawn(int32_t x, int32_t y, int32_t u, int32_t v, int32_t m, int32_t t, int32_t b) {
  for (int32_t c = 0; c < NC; c++) {
    if (CS[c]) continue;
    CS[c] = 1;
    CX[c] = x;
    CY[c] = y;
    CU[c] = u;
    CV[c] = v;
    CM[c] = m;
    CT[c] = t;
    CB[c] = b;
    return;
  }
}

// a bough lets go of part of its load
static void shed(int32_t b, int32_t frac) {
  const int32_t cap = BK[b];
  const int32_t rel = ((((BM[b] * frac) >> 8) >> 4) * cap) >> 12;
  BM[b] -= (BM[b] * frac) >> 8;
  const int32_t pw = at3(A_PW, k1);
  const int32_t csz = at3(A_CSZ, k1);
  const int32_t powder = (rel * pw) >> 8;
  const int32_t cm = rel - powder;
  const int32_t t = BT[b], side = BS[b], lx = BX[b], cx = TX[t];
  // the powder smokes off along the outer part
  const int32_t pe = powder >> 1;
  for (int32_t i = 0; i < 8; i++) {
    const int32_t h = (lx * (60 + rndi(196))) >> 8;
    const int32_t yq = topAt(b, h) - ((BP[b] * P[h * 256 / lx]) >> 8);
    const int32_t x = cx + side * h, y = (yq >> 8) - 1;
    addMist(x, y, pe);
    addMist(x, y + 3, pe >> 1);
    addMist(x + side * 2, y + 1, pe >> 1);
  }
  // and glitters for a moment as it goes
  int32_t ns = 4 + (rel >> 9);
  if (ns > 16) ns = 16;
  for (int32_t i = 0; i < ns; i++) {
    const int32_t h = (lx * (80 + rndi(176))) >> 8;
    const int32_t yq = topAt(b, h) - ((BP[b] * P[h * 256 / lx]) >> 8);
    const int32_t u0 = side * rndi(48);
    const int32_t u1 = rndi(64);
    const int32_t u = u0 + u1 - 32 + (wx >> 1);
    const int32_t v = -16 - rndi(56);
    const int32_t life = 18 + rndi(18);
    const int32_t k = sk;
    sk = k + 1 >= NS ? 0 : k + 1;
    SX[k] = ((cx + side * h) << 8) + 128;
    SY[k] = yq - 128;
    SU[k] = u;
    SV[k] = v;
    SL[k] = life;
  }
  int32_t n = 1 + cm / csz;
  if (n > 5) n = 5;
  if (cm > 120) {
    const int32_t each = cm / n;
    for (int32_t i = 0; i < n; i++) {
      const int32_t h = (lx * (120 + rndi(130))) >> 8;
      const int32_t yq = topAt(b, h) - ((BP[b] * P[h * 256 / lx]) >> 8);
      const int32_t u = side * (8 + rndi(30)) + (wx >> 1);
      const int32_t v = -rndi(40);
      spawn(((cx + side * h) << 8) + 128, yq - 256, u, v, each, t, b);
    }
  }
  // the freed bough whips up past where it rests
  BV[b] -= rel * 3 / ((BL[b] + 4) * 4);
}

static void weather() {
  const uint32_t t = tk;
  const int32_t base = at3(A_BASE, k3);
  const int32_t band = 256 + ((sn((int32_t)((t * 4513u) >> 16)) * 92 + sn((int32_t)((t * 2777u) >> 16)) * 58) >> 14);
  fall = (base * band) >> 8;
  moon = 196 + ((sn((int32_t)((t * 3301u) >> 16)) * 36 + sn((int32_t)((t * 1999u) >> 16)) * 24) >> 14) - (fall >> 5);
  if (moon > 255) moon = 255;
  // gusts: most of them stir the boughs, a strong one now and then shakes a tree bare
  if (gp > 0) {
    gp--;
    const int32_t ph = gl - gp;
    const int32_t half = gl >> 1;
    ga = ph < half ? gm * ph / half : gm * (gl - ph) / (gl - half);
  } else {
    ga = 0;
    if (--gt <= 0) {
      const bool big = rndi(10) == 0;
      gm = big ? 230 + rndi(26) : 50 + rndi(110);
      gl = 150 + rndi(150);
      gp = gl;
      gd = rndi(2) ? 1 : -1;
      gt = 500 + rndi(2600);
    }
  }
  const int32_t drift = (sn((int32_t)((t * 2203u) >> 16)) * 14 + sn((int32_t)((t * 1301u) >> 16)) * 9) >> 14;
  wx = drift + ((gd * ga) >> 3);
}

static void newFlake(int32_t i, int32_t y) {
  FX[i] = rndi(W << 8);
  FY[i] = y;
  FZ[i] = rndi(3) == 0 ? 1 : 0;
  FV[i] = FZ[i] ? 52 + rndi(30) : 24 + rndi(18);
  FP[i] = rndi(4096);
}

static void tick() {
  weather();
  shapeAll();
  const int32_t slide = at3(A_SLIDE, k1);  // tip slope (Q8) past which the snow slides
  const int32_t whip = at3(A_WHIP, k1);    // bend speed past which it is thrown off
  const int32_t stiff = at3(A_STIFF, k4);
  for (int32_t b = 0; b < nb; b++) {
    const int32_t L = BL[b];
    // the snow that reaches it, past the bough above
    int32_t ex = L;
    if (b >= 2 && BT[b - 2] == BT[b]) ex = L - ((BL[b - 2] * 3) >> 2);
    if (ex < (L + 2) / 3) ex = (L + 2) / 3;
    BM[b] += ex * fall * 128 / (BK[b] + 64);
    // the spring
    const int32_t mass = ((BM[b] >> 4) * BK[b]) >> 12;
    const int32_t tg = mass * L * 16 / stiff;
    int32_t v = BV[b] + (((tg - BD[b]) * 25) >> 10);
    v -= (v * 12) >> 8;
    // a gust sways each bough on its own beat
    if (ga > 0) {
      const int32_t ph = ((int32_t)(tk * (uint32_t)(61 + (BR[b] & 31))) >> 2) + BR[b];
      v += (sn(ph) * gd * ga * (L + 6)) >> 22;
    }
    BV[b] = v;
    BD[b] += v;
    // letting go
    const int32_t tip = BA[b] + 2 * BC[b];
    if (BM[b] >= FULL) shed(b, at3(A_FULLSHED, k1));
    else if (tip > slide && BM[b] > 16384) shed(b, 216);
    else if (iabs(v) > whip && BM[b] > 22000) shed(b, 150);
  }
  // just after the panel opens the top of the near tree lets go, so the first run comes early
  if (tk == (uint32_t)(PRE + 20)) {
    const int32_t t = nt - 1;
    for (int32_t b = T0[t]; b < T1[t]; b++)
      if (BL[b] >= 7 && BM[b] > 26000) {
        shed(b, 236);
        break;
      }
  }
  // now and then a bough lets go of its own accord
  if ((rnd() & 1023u) < 4u) {
    const int32_t b = rndi(nb);
    if (BM[b] > 30000) shed(b, 160);
  }
  // clumps
  const int32_t er = at3(A_ER, k1);
  for (int32_t c = 0; c < NC; c++) {
    if (!CS[c]) continue;
    int32_t v = CV[c] + 9;
    v -= v >> 5;
    const int32_t u = CU[c] + ((wx - CU[c]) >> 4);
    CU[c] = u;
    CV[c] = v;
    const int32_t y0 = CY[c];
    const int32_t x = CX[c] + u, y = y0 + v;
    CX[c] = x;
    CY[c] = y;
    const int32_t lx = x >> 8, ly = y >> 8;
    int32_t m = CM[c];
    const int32_t e = ((m * er) >> 10) + 1;
    m -= e;
    addMist(lx, ly, e * 3);
    if (m < 40 || lx < -4 || lx > W + 4) {
      CS[c] = 0;
      continue;
    }
    CM[c] = m;
    const int32_t t = CT[c];
    int32_t hit = -1;
    for (int32_t b = CB[c] + 1; b < T1[t]; b++) {
      const int32_t h = ((x - (TX[t] << 8)) * BS[b]) >> 8;
      if (h < 1 || h > BX[b]) continue;
      const int32_t ys = topAt(b, h) - ((BP[b] * P[h * 256 / BX[b]]) >> 8);
      if (y0 < ys && y >= ys) {
        hit = b;
        break;
      }
    }
    if (hit >= 0) {
      const int32_t b = hit;
      const int32_t dep = (m * 3) >> 2;
      BM[b] += ((dep << 8) / (BK[b] + 64)) << 8;
      if (BM[b] > 2 * FULL) BM[b] = 2 * FULL;
      BV[b] += m * 6 / (BL[b] + 4);
      addMist(lx, ly - 1, (m - dep) * 2);
      CS[c] = 0;
      continue;
    }
    const int32_t gy = (TB[t] << 8) - (TD[t] == 0 && lx >= 0 && lx < W ? G[lx] : 0);
    if (y >= gy) {
      if (TD[t] == 0) {
        for (int32_t q = -2; q <= 2; q++) {
          const int32_t xx = lx + q;
          if (xx < 0 || xx >= W) continue;
          G[xx] += (m * (3 - iabs(q))) >> 5;
          if (G[xx] > 2300) G[xx] = 2300;
        }
      }
      addMist(lx, ly - 1, m);
      CS[c] = 0;
    }
  }
  // sparks
  for (int32_t i = 0; i < NS; i++) {
    if (SL[i] <= 0) continue;
    int32_t v = SV[i] + 4;
    v -= v >> 4;
    const int32_t u = SU[i] + ((wx - SU[i]) >> 4);
    SU[i] = u;
    SV[i] = v;
    SX[i] += u;
    SY[i] += v;
    SL[i]--;
    if (SX[i] < 0 || SX[i] >= W << 8 || SY[i] < 0 || SY[i] >= H << 8) SL[i] = 0;
  }
  // the pile under the tree settles
  if ((tk & 7u) == 0)
    for (int32_t x = 0; x < W; x++) G[x] -= (G[x] >> 9) + (G[x] > 0 ? 1 : 0);
  // the powder in the air sinks, drifts with the wind, spreads and thins
  // (a row's bits in MR cover every cell of it that holds any, so clear rows are passed over)
  for (int32_t y = GH - 1; y >= 0; y--) {
    if (MR[y] == 0) continue;
    for (int32_t x = 0; x < GW; x++) {
      const int32_t i = y * GW + x;
      const int32_t m = M[i];
      if (m == 0) continue;
      const int32_t dn = m >> 6;
      M[i] = m - dn;
      if (y < GH - 1 && dn > 0) {
        M[i + GW] += dn;
        MR[y + 1] |= 1u << x;
      }
    }
  }
  const int32_t aw = iabs(wx);
  if (aw > 0) {
    if (wx > 0) {
      for (int32_t y = 0; y < GH; y++) {
        if (MR[y] == 0) continue;
        for (int32_t x = GW - 1; x >= 0; x--) {
          const int32_t i = y * GW + x, mv = (M[i] * aw) >> 8;
          if (mv == 0) continue;
          M[i] -= mv;
          if (x < GW - 1) {
            M[i + 1] += mv;
            MR[y] |= 1u << (x + 1);
          }
        }
      }
    } else {
      for (int32_t y = 0; y < GH; y++) {
        if (MR[y] == 0) continue;
        for (int32_t x = 0; x < GW; x++) {
          const int32_t i = y * GW + x, mv = (M[i] * aw) >> 8;
          if (mv == 0) continue;
          M[i] -= mv;
          if (x > 0) {
            M[i - 1] += mv;
            MR[y] |= 1u << (x - 1);
          }
        }
      }
    }
  }
  if ((tk & 7u) == 0) {
    for (int32_t y = 0; y < GH; y++)
      for (int32_t x = 0; x < GW; x++) {
        const int32_t i = y * GW + x;
        const int32_t l = x > 0 ? M[i - 1] : M[i], r = x < GW - 1 ? M[i + 1] : M[i];
        const int32_t u = y > 0 ? M[i - GW] : M[i], d = y < GH - 1 ? M[i + GW] : M[i];
        M2[i] = (M[i] * 12 + l + r + u + d) >> 4;
      }
    for (int32_t y = 0; y < GH; y++) {
      uint32_t any = 0;
      for (int32_t x = 0; x < GW; x++) {
        const int32_t i = y * GW + x;
        M[i] = M2[i];
        if (M2[i] > 0) any |= 1u << x;
      }
      MR[y] = any;
    }
  }
  // a trace too faint to show is let go, and each row keeps a bit for each cell that still
  // holds any, so a frame passes over the clear air
  for (int32_t y = 0; y < GH; y++) {
    if (MR[y] == 0) continue;
    uint32_t any = 0;
    for (int32_t x = 0; x < GW; x++) {
      const int32_t i = y * GW + x;
      const int32_t m = M[i];
      if (m == 0) continue;
      int32_t k = m - (m >> 7) - (m >> 9) - 1;
      if (k < 6) k = 0;
      M[i] = k;
      if (k > 0) any |= 1u << x;
    }
    MR[y] = any;
  }
  // flakes
  const int32_t nf = 40 + ((fall * 380) >> 9);
  for (int32_t i = 0; i < NF; i++) {
    if (i >= nf) {
      FY[i] = -512;
      continue;
    }
    if (FY[i] < -256) {
      const int32_t y = rndi(H << 8);
      newFlake(i, y);
    } else if (FY[i] >= H << 8) {
      newFlake(i, -256);
    }
    FP[i] = (FP[i] + 37 + (i & 15)) & 4095;
    FX[i] += wx + ((sn(FP[i]) * (FZ[i] ? 9 : 5)) >> 14);
    FY[i] += FV[i];
    if (FX[i] < 0) FX[i] += W << 8;
    if (FX[i] >= W << 8) FX[i] -= W << 8;
  }
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wetK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &treesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &flurryK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &crownK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !BT) return;
  k1 = knob256(wetK, -256, 256);
  k2 = knob256(treesK, 0, 1024);
  k3 = knob256(flurryK, -256, 256);
  k4 = knob256(crownK, -256, 256);
  const int32_t n = 1 + ((k2 + 128) >> 8);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    nt = n;
    layout();
    for (int32_t i = 0; i < NF; i++) {
      const int32_t y = rndi(H << 8);
      newFlake(i, y);
    }
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  if (n != nt) {
    nt = n;
    layout();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  FB[o] = (uint8_t)r;
  FB[o + 1] = (uint8_t)g;
  FB[o + 2] = (uint8_t)b;
}
static inline void mix(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  FB[o] = (uint8_t)(FB[o] + (((r - FB[o]) * a) >> 8));
  FB[o + 1] = (uint8_t)(FB[o + 1] + (((g - FB[o + 1]) * a) >> 8));
  FB[o + 2] = (uint8_t)(FB[o + 2] + (((b - FB[o + 2]) * a) >> 8));
}
static inline void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  const int32_t R = FB[o] + r, Gg = FB[o + 1] + g, B = FB[o + 2] + b;
  FB[o] = (uint8_t)(R > 255 ? 255 : R);
  FB[o + 1] = (uint8_t)(Gg > 255 ? 255 : Gg);
  FB[o + 2] = (uint8_t)(B > 255 ? 255 : B);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !BT || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  int32_t ov = fall * 256 / 420;  // how overcast
  if (ov > 256) ov = 256;
  // the sky, and the snowfield below the horizon
  for (int32_t y = 0; y < H; y++) {
    int32_t r, g, b;
    if (y < HZ) {
      const int32_t f = y * 256 / HZ;
      r = 6 + ((34 * f) >> 8);
      g = 10 + ((44 * f) >> 8);
      b = 32 + ((58 * f) >> 8);
      r += ((40 - r) * ov) >> 9;
      g += ((48 - g) * ov) >> 9;
      b += ((70 - b) * ov) >> 9;
    } else {
      const int32_t f = (y - HZ) * 256 / (H - HZ);
      r = 70 + ((84 * f) >> 8);
      g = 78 + ((90 * f) >> 8);
      b = 104 + ((96 * f) >> 8);
      r = (r * moon) >> 8;
      g = (g * moon) >> 8;
      b = (b * (moon + 16)) >> 8;
    }
    SR[y] = r;
    SG[y] = g;
    SB[y] = b > 255 ? 255 : b;
  }
  for (int32_t y = 0; y < H; y++) {
    const uint8_t r = (uint8_t)SR[y], g = (uint8_t)SG[y], b = (uint8_t)SB[y];
    uint8_t* o = FB + y * W * 3;
    for (int32_t x = 0; x < W; x++, o += 3) {
      o[0] = r;
      o[1] = g;
      o[2] = b;
    }
  }
  // a far line of forest on the horizon
  for (int32_t x = 0; x < W; x++) {
    const int32_t h = RID[x];
    for (int32_t y = HZ - h; y < HZ + 1; y++) mix(x, y, 24, 34, 52, 150);
  }
  const int32_t lit = (moon * 236) >> 8;
  for (int32_t t = 0; t < nt; t++) {
    const int32_t hz = HAZE[TD[t]] + ((ov * TD[t]) >> 3);
    const int32_t cx = TX[t], top = TB[t] - TH[t], base = TB[t];
    const int32_t sc = TS[t];
    // the dark core of the crown and the trunk
    const int32_t wq = at3(A_WQ, k4);
    for (int32_t y = top + 2; y < base; y++) {
      const int32_t f = (y - top) * 256 / TH[t];
      const int32_t hw = (((((384 + 29 * f) * sc) >> 8) * wq >> 8) * 77) >> 16;
      const int32_t yr = SR[y], yg = SG[y], yb = SB[y];
      const int32_t r = 14 + (((yr - 14) * hz) >> 8), g = 34 + (((yg - 34) * hz) >> 8), b = 28 + (((yb - 28) * hz) >> 8);
      for (int32_t x = cx - hw; x <= cx + hw; x++) put(x, y, r, g, b);
    }
    for (int32_t y = top; y < base + 1; y++) {
      const int32_t r = 40 + (((SR[y] - 40) * hz) >> 8), g = 30 + (((SG[y] - 30) * hz) >> 8), b = 28 + (((SB[y] - 28) * hz) >> 8);
      put(cx, y, r, g, b);
    }
    const int32_t nbw = TD[t] == 0 ? 3 : TD[t] == 1 ? 2 : 1;
    for (int32_t b = T0[t]; b < T1[t]; b++) {
      const int32_t side = BS[b], lx = BX[b], tp = BP[b];
      for (int32_t h = 0; h <= lx; h++) {
        const int32_t x = cx + side * h;
        if (x < 0 || x >= W) break;
        const int32_t yq = topAt(b, h);
        const int32_t yt = yq >> 8;
        // needles: a band thinning to the tip, with a ragged fringe hanging under it
        const int32_t nbn = 1 + nbw * (lx - h) / lx;
        const int32_t fr = (int32_t)(ihash(BR[b] + h) >> 30) >> 1;
        for (int32_t j = 0; j < nbn + fr; j++) {
          const int32_t y = yt + j;
          if (y < 0 || y >= H) continue;
          int32_t r = 20, g = 50, bb = 36;
          if (j == 0) {
            r = 34;
            g = 70;
            bb = 54;
          } else if (j >= nbn) {
            r = 12;
            g = 32;
            bb = 26;
          }
          if (hz > 0) {
            r += ((SR[y] - r) * hz) >> 8;
            g += ((SG[y] - g) * hz) >> 8;
            bb += ((SB[y] - bb) * hz) >> 8;
          }
          put(x, y, r, g, bb);
        }
        // snow on top
        const int32_t th = (tp * P[h * 256 / lx]) >> 8;
        if (th < 40) continue;
        const int32_t ys = yq - th;
        const int32_t y0 = ys >> 8;
        const int32_t n = yt - y0;
        for (int32_t j = 0; j < n; j++) {
          const int32_t y = y0 + j;
          if (y < 0 || y >= H) continue;
          // lit on top, blue in its own shade lower down; the side the moon is on brighter
          const int32_t sh = j * 256 / (n + 1);
          const int32_t lb = lit + 14 > 255 ? 255 : lit + 14;
          int32_t r = lit - ((((lit * 116) >> 8) * sh) >> 8);
          int32_t g = lit + 4 - (((((lit + 4) * 104) >> 8) * sh) >> 8);
          int32_t bb = lb - ((((lb * 64) >> 8) * sh) >> 8);
          if (side > 0) {
            r = (r * 222) >> 8;
            g = (g * 222) >> 8;
            bb = (bb * 222) >> 8;
          }
          if (hz > 0) {
            r += ((SR[y] - r) * hz) >> 8;
            g += ((SG[y] - g) * hz) >> 8;
            bb += ((SB[y] - bb) * hz) >> 8;
          }
          if (j == 0) mix(x, y, r, g, bb, 256 - (ys & 255));
          else put(x, y, r, g, bb);
        }
      }
    }
    // the near tree stands in the snow it has dropped
    if (TD[t] == 0) {
      for (int32_t x = 0; x < W; x++) {
        const int32_t g = G[x];
        const int32_t hgt = 1 + (g >> 8);
        for (int32_t j = 0; j < hgt + 1; j++) {
          const int32_t y = base + 1 - hgt + j;
          if (y < HZ || y >= H) continue;
          const int32_t v = j == 0 ? (lit * 200) >> 8 : (lit * 168) >> 8;
          put(x, y, (v * 214) >> 8, (v * 226) >> 8, v > 230 ? 255 : v + 25);
        }
      }
    }
  }
  // the powder in the air, lit by the moon
  const int32_t mr = (moon * 226) >> 8, mg = (moon * 232) >> 8, mb = (moon * 250) >> 8;
  for (int32_t y = 0; y < H; y++) {
    const int32_t gy = y >> 1, gy2 = (y & 1) ? (gy < GH - 1 ? gy + 1 : gy) : gy > 0 ? gy - 1 : gy;
    const int32_t* ra = M + gy * GW;
    const int32_t* rb = M + gy2 * GW;
    const uint32_t mk = MR[gy] | MR[gy2];
    if (mk == 0) continue;
    const uint32_t near = mk | (mk << 1) | (mk >> 1);
    for (int32_t x = 0; x < W; x++) {
      if (((near >> (x >> 1)) & 1u) == 0) continue;
      const int32_t gx = x >> 1, gx2 = (x & 1) ? (gx < GW - 1 ? gx + 1 : gx) : gx > 0 ? gx - 1 : gx;
      const int32_t v = ra[gx] * 9 + ra[gx2] * 3 + rb[gx] * 3 + rb[gx2];
      // thin powder does not show; where it is thick it is white
      int32_t a = (v >> 8) - 20;
      if (a <= 0) continue;
      a *= 2;
      if (a > 230) a = 230;
      mix(x, y, mr, mg, mb, a);
    }
  }
  // the clumps, brighter than the snow still lying
  const int32_t cl = lit + 56 > 255 ? 255 : lit + 56;
  const int32_t cb = cl + 10 > 255 ? 255 : cl + 10;
  for (int32_t c = 0; c < NC; c++) {
    if (!CS[c]) continue;
    const int32_t x = CX[c] >> 8, y = CY[c] >> 8, m = CM[c];
    const int32_t r = m < 400 ? 0 : m < 1600 ? 1 : 2;
    for (int32_t j = -r; j <= r + 1; j++)
      for (int32_t i = -r; i <= r + 1; i++) {
        const int32_t di = i * 2 - 1, dj = j * 2 - 1, d = di * di + dj * dj;
        const int32_t R = (2 * r + 1) * (2 * r + 1);
        if (d > R + 1) continue;
        const int32_t sh = i + j > r ? 196 : 256;
        put(x + i, y + j, (cl * sh) >> 8, (cl * sh) >> 8, (cb * sh) >> 8);
      }
  }
  // the sparks, white while they are fresh and fading out
  for (int32_t i = 0; i < NS; i++) {
    const int32_t l = SL[i];
    if (l <= 0) continue;
    const int32_t w = l * 12 > 255 ? 255 : l * 12;
    add(SX[i] >> 8, SY[i] >> 8, w, w, w);
  }
  // the flakes, each spread over the four LEDs it straddles
  for (int32_t i = 0; i < NF; i++) {
    const int32_t fy = FY[i];
    if (fy < 0) continue;
    const int32_t x = FX[i] >> 8, y = fy >> 8, fx = (FX[i] >> 4) & 15, fz = (fy >> 4) & 15;
    const int32_t br = FZ[i] ? 170 : 84;
    const int32_t w00 = ((16 - fx) * (16 - fz) * br) >> 8, w10 = (fx * (16 - fz) * br) >> 8;
    const int32_t w01 = ((16 - fx) * fz * br) >> 8, w11 = (fx * fz * br) >> 8;
    const int32_t x1 = x + 1 >= W ? 0 : x + 1;
    add(x, y, (w00 * 220) >> 8, (w00 * 228) >> 8, w00);
    add(x1, y, (w10 * 220) >> 8, (w10 * 228) >> 8, w10);
    add(x, y + 1, (w01 * 220) >> 8, (w01 * 228) >> 8, w01);
    add(x1, y + 1, (w11 * 220) >> 8, (w11 * 228) >> 8, w11);
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, FB[o], FB[o + 1], FB[o + 2]);
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace SnowLoad
