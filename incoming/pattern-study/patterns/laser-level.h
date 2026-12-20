// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Laser Level
// Author:  patternflow-lab
// Lineage: original, pattern round 623
// Twin:    incoming/pattern-study/patterns/laser-level.js (the JavaScript is the source of truth)
// Round:   623
//
// The device's copy of Laser Level, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, a table of
// e^-x, the sheets' colours and the soft dots the drops are drawn with, and
// takes about 78 KB from the heap in one piece: the frame before it is
// clipped, and each drop's place, height, speed, wire, the height it had
// while the lattice is laid again and the quarter LED it was last drawn at.
// A tick works out the one or two figures the score is playing and moves
// every drop's winch toward them. A frame projects every drop, finds the
// sheet it hangs deepest in, and stamps one soft dot.
// The first update() runs 600 ticks before the panel opens. No libm call runs
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace LaserLevel {
const char* NAME = "Laser Level";
const char* const KNOB_LABELS[4] = {"Relief", "Drops", "Planes", "Band"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 600;     // ticks the winches have been playing before the panel opens: ten seconds
constexpr int32_t HC = 20480;    // the eye's height over the drops' level, Q12 m: 5 m
constexpr int32_t CT = 8192, ST = 14189;  // the eye looks down 60 degrees, Q14
constexpr int32_t FQ = 2000;     // the lens: 125 LEDs to the metre at a metre's distance, Q4
constexpr int32_t XS = 14746;    // the field's width, Q12 m: 3.6 m
constexpr int32_t Z0 = 2048, ZS = 25395;  // its near edge and its depth, Q12 m: 0.5 m out, 6.2 m deep
constexpr int32_t ZC = Z0 + (ZS >> 1);    // its middle
constexpr int32_t ND = 24 * 40;  // drops at most
constexpr int32_t HM = 85197;    // how far above and below the level the sheets reach, Q16 m: 1.3 m
constexpr int32_t PS = 39322;    // the heights the colours run over, Q16 m: 0.6 m either way
constexpr int32_t RDQ = 2621;    // a drop's radius, Q16 m, when nineteen hang to a row: 4 cm
constexpr int32_t VMX = 655;     // the fastest a winch moves, Q16 m a tick: 0.6 m/s
constexpr int32_t TR = 300;      // ticks the score takes to move from one figure to the next

// the knobs' anchors at -1, 0 and 1
static const int32_t NXA[5] = {9, 13, 19, 22, 24};  // drops to a row
static const int32_t RAA[3] = {13107, 32768, 60293};  // how far the winches throw, Q16 m
static const int32_t DNA[3] = {183, 853, 2327};      // sheets to the metre, Q8
static const int32_t BDA[3] = {786, 2949, 13107};    // a sheet's half thickness, Q16 m

// the score's figures
constexpr int32_t F_DOME = 0, F_PAIR = 1, F_SADDLE = 2, F_RIPPLE = 3, F_ROLL = 4, F_TILT = 5, F_LEVEL = 6;
constexpr int32_t NP = 16;  // a figure's numbers: type, age, length, then its own

float reliefK = 0.0f, dropsK = 2.0f, planesK = 0.0f, bandK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t G[512];
static uint8_t PAL[64 * 3];
static int16_t KB[16 * 25], KS[16 * 25], KT[16 * 25], KG[16 * 49];
static bool tablesBuilt = false;

static uint16_t* BF = nullptr;  // the frame
static int32_t* DU = nullptr;   // each drop across from the middle, Q12 m
static int32_t* DW = nullptr;   // and out
static int32_t* Y = nullptr;    // its height, Q16 m
static int32_t* V = nullptr;    // how fast it moves, Q16 m a tick
static int32_t* JT = nullptr;   // how far its wire is off, Q16 m
static int32_t* OY = nullptr;   // the heights while the lattice is laid again
static int32_t* QX = nullptr;   // the quarter LED each drop was last drawn at
static int32_t* QY = nullptr;
static int32_t qok = 0;         // whether they hold

static int32_t init = 0, acc = 0, tc = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t nx = 0, nz = 0, nd = 0, dxs = 0;
static int32_t FA[NP], FB[NP];  // the figure playing and the next
static int32_t FX[2 * 12];      // each figure's numbers this tick
static int32_t bt = -1;         // ticks into the move to the next figure, -1 while one figure plays
static int32_t ls = 1;          // which side of the level the last levelling went to
static int32_t pc1 = 0, pc2 = 0;  // the level's drift
static int32_t PX[3];

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t fdiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }
static inline int32_t gau(int32_t q) { return q < 512 ? G[q] : 0; }

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a hash of two lattice points and a salt, -127..127
static int32_t hsh(int32_t i, int32_t j, int32_t s) {
  uint32_t h = ((uint32_t)i * 0x27d4eb2du) ^ ((uint32_t)j * 0x165667b1u) ^ ((uint32_t)s * 0x9e3779b9u);
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  h = h ^ (h >> 15);
  return (int32_t)(h % 255u) - 127;
}

static void tables() {
  if (tablesBuilt) return;
  if (!BF) {
    const size_t sz = (size_t)N * 3 * 2 + (size_t)ND * 4 * 8;
    uint8_t* m = (uint8_t*)PFMem::alloc(sz);
    if (!m) return;
    DU = (int32_t*)m;
    DW = DU + ND;
    Y = DW + ND;
    V = Y + ND;
    JT = V + ND;
    OY = JT + ND;
    QX = OY + ND;
    QY = QX + ND;
    BF = (uint16_t*)(QY + ND);
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // e^-x at x = q / 64, Q12
  G[0] = 4096;
  for (int32_t q = 1; q < 512; q++) G[q] = (int16_t)((G[q - 1] * 64519) >> 16);
  // the sheets' colours by height, low to high: deep red, orange, yellow, green, cyan, blue, violet
  {
    static const int32_t A[7][4] = {
        {0, 255, 24, 8}, {11, 255, 92, 0}, {21, 255, 190, 0}, {32, 60, 255, 40},
        {42, 0, 220, 230}, {53, 40, 90, 255}, {63, 170, 40, 255},
    };
    for (int32_t t = 0; t < 64; t++) {
      int32_t k = 0;
      while (k < 7 - 2 && t > A[k + 1][0]) k++;
      const int32_t f = (t - A[k][0]) * 256 / (A[k + 1][0] - A[k][0]);
      for (int32_t c = 0; c < 3; c++) PAL[t * 3 + c] = (uint8_t)(A[k][c + 1] + (((A[k + 1][c + 1] - A[k][c + 1]) * f) >> 8));
    }
  }
  // soft dots at four sub-LED places a side, 5x5: big, small and tiny; and 7x7, large
  for (int32_t sy = 0; sy < 4; sy++)
    for (int32_t sx = 0; sx < 4; sx++)
      for (int32_t j = 0; j < 5; j++)
        for (int32_t i = 0; i < 5; i++) {
          const int32_t dx = (i - 2) * 16 + 8 - (sx * 4 + 2), dy = (j - 2) * 16 + 8 - (sy * 4 + 2);
          const int32_t d2 = dx * dx + dy * dy;
          const int32_t o = (sy * 4 + sx) * 25 + j * 5 + i;
          int32_t a = 256 - d2 * 256 / 784;
          KB[o] = (int16_t)(a > 0 ? (a * a) >> 8 : 0);
          a = 256 - d2 * 256 / 400;
          KS[o] = (int16_t)(a > 0 ? (a * a) >> 8 : 0);
          a = 256 - d2 * 256 / 225;
          KT[o] = (int16_t)(a > 0 ? (a * a) >> 8 : 0);
        }
  // and a large one, 7x7
  for (int32_t sy = 0; sy < 4; sy++)
    for (int32_t sx = 0; sx < 4; sx++)
      for (int32_t j = 0; j < 7; j++)
        for (int32_t i = 0; i < 7; i++) {
          const int32_t dx = (i - 3) * 16 + 8 - (sx * 4 + 2), dy = (j - 3) * 16 + 8 - (sy * 4 + 2);
          const int32_t a = 256 - (dx * dx + dy * dy) * 256 / 1731;
          KG[(sy * 4 + sx) * 49 + j * 7 + i] = (int16_t)(a > 0 ? (a * a) >> 8 : 0);
        }
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

// lay the lattice for this many drops to a row
static void lattice(int32_t n) {
  nx = n;
  dxs = XS / (nx - 1);
  nz = 1 + ZS / dxs;
  nd = nx * nz;
  qok = 0;
  for (int32_t j = 0; j < nz; j++)
    for (int32_t i = 0; i < nx; i++) {
      const int32_t d = j * nx + i;
      DU[d] = -(XS >> 1) + i * dxs;
      DW[d] = Z0 + j * dxs - ZC;
      JT[d] = hsh(i, j, 7) * 4;  // up to half a centimetre
    }
}

// the sheets: how far apart they stand, Q16 m, and where the middle one is
static inline int32_t sheetGap() { return 16777216 / at3(DNA, k3); }
static int32_t sheetMid() {
  const int32_t ra = at3(RAA, k1);
  int32_t g = sheetGap() >> 1;
  g = g < 7864 ? g : 7864;
  g = g < ra >> 2 ? g : ra >> 2;
  return g + ((((SIN[pc1 >> 8] * 6554 + SIN[pc2 >> 8] * 2621) >> 14) * ra) >> 15);
}
// a sheet's colour by its height, Q16 m
static inline int32_t palAt(int32_t h) {
  const int32_t c = (h + PS) * 63 / (PS * 2);
  return c < 0 ? 0 : c > 63 ? 63 : c;
}

// a new figure, never the type just played
static void pick(int32_t* F, int32_t prev) {
  int32_t t = rndi(6);
  if (t == prev) t = (t + 1 + rndi(5)) % 6;
  if (prev != F_LEVEL && rndi(9) == 0) t = F_LEVEL;  // now and then, the field comes level
  for (int32_t k = 0; k < NP; k++) F[k] = 0;
  F[0] = t;
  F[1] = 0;
  F[2] = t == F_LEVEL ? 240 + rndi(120) : 720 + rndi(720);
  for (int32_t k = 3; k < NP; k++) F[k] = rndi(4096);
  // frequencies, Q8 angle units a tick: periods between 14 and 40 seconds
  F[4] = 440 + rndi(800);
  F[5] = 440 + rndi(800);
  F[6] = 440 + rndi(800);
  F[7] = rndi(2) ? 1 : -1;
  if (t == F_LEVEL) {
    // the sheet to bring the drops to: 15 to 60 cm from the level, the other side from last time
    ls = -ls;
    const int32_t gap = sheetGap();
    F[3] = fdiv(ls * (9830 + rndi(29491)) - sheetMid() + (gap >> 1), gap);
  }
}

// this tick's numbers for a figure, into FX at slot k
static void prep(const int32_t* F, int32_t k) {
  int32_t* X = FX + k * 12;
  const int32_t a = F[1];
  const int32_t p1 = (F[3] + ((F[4] * a) >> 8)) & 4095;
  const int32_t p2 = (F[8] + ((F[5] * a) >> 8)) & 4095;
  const int32_t p3 = (F[9] + ((F[6] * a) >> 8)) & 4095;
  switch (F[0]) {
    case F_DOME: {
      X[0] = (SIN[p1] * 3686) >> 14;
      X[1] = (SIN[p2] * 6554) >> 14;
      X[2] = (SIN[p3] * 5) >> 4;
      X[2] += 1200;
      const int32_t sg = 4096 + (F[10] >> 1);
      X[3] = (sg * sg) >> 18;
      break;
    }
    case F_PAIR: {
      const int32_t th = (F[3] + F[7] * ((F[4] * a) >> 8)) & 4095;
      const int32_t r0 = 3277 + (F[10] >> 2);
      X[0] = (COS(th) * r0) >> 14;
      X[1] = (SIN[th] * r0) >> 14;
      X[1] = (X[1] * 3) >> 1;
      const int32_t sg = 3277 + (F[11] >> 2);
      X[3] = (sg * sg) >> 18;
      X[2] = 4096 + (SIN[p2] >> 4);
      break;
    }
    case F_SADDLE: {
      const int32_t th = (F[3] + F[7] * ((F[4] * a) >> 9)) & 4095;
      X[0] = COS(th);
      X[1] = SIN[th];
      X[2] = SIN[p2] >> 2;
      X[3] = 1 + (((6554 + (F[10] >> 2)) * (6554 + (F[10] >> 2))) >> 12);
      break;
    }
    case F_RIPPLE: {
      X[0] = (SIN[p1] * 2458) >> 14;
      X[1] = (SIN[p2] * 4915) >> 14;
      X[2] = (F[7] * F[6] * a) >> 7;
      X[3] = 2731 + (F[10] >> 2);
      X[4] = 4096 - (SIN[p3] >> 3);
      break;
    }
    case F_ROLL: {
      const int32_t t1 = F[3], t2 = (F[3] + 1024 + (F[10] >> 2)) & 4095;
      const int32_t ka = 2276 + (F[11] >> 2), kb = 1638 + (F[12] >> 2);
      X[0] = (COS(t1) * ka) >> 14;
      X[1] = (SIN[t1] * ka) >> 14;
      X[2] = (COS(t2) * kb) >> 14;
      X[3] = (SIN[t2] * kb) >> 14;
      X[4] = (F[4] * a) >> 7;
      X[5] = (F[7] * F[5] * a) >> 8;
      break;
    }
    case F_TILT: {
      const int32_t th = (F[3] + F[7] * ((F[4] * a) >> 9)) & 4095;
      X[0] = COS(th);
      X[1] = SIN[th];
      X[2] = (SIN[p2] >> 2) + (F[7] * 1024);
      break;
    }
    default:
      break;
  }
}

// a figure's height at one drop, Q12 of the throw; u across, w out from the middle, Q12 m
static int32_t shape(const int32_t* F, int32_t k, int32_t u, int32_t w) {
  const int32_t* X = FX + k * 12;
  switch (F[0]) {
    case F_DOME: {
      const int32_t du = u - X[0], dw = w - X[1];
      const int32_t q = (du * du + dw * dw) / (X[3] << 12);
      return (X[2] * gau(q)) >> 12;
    }
    case F_PAIR: {
      int32_t du = u - X[0], dw = w - X[1];
      const int32_t qa = (du * du + dw * dw) / (X[3] << 12);
      du = u + X[0];
      dw = w + X[1];
      const int32_t qb = (du * du + dw * dw) / (X[3] << 12);
      return (X[2] * (gau(qa) - gau(qb))) >> 12;
    }
    case F_SADDLE: {
      const int32_t su = (u * X[0] - w * X[1]) >> 14, sw = (u * X[1] + w * X[0]) >> 14;
      int32_t f = (su * su - sw * sw) / X[3];
      f = f > 6144 ? 6144 : f < -6144 ? -6144 : f;
      return (f * X[2]) >> 12;
    }
    case F_RIPPLE: {
      const int32_t du = u - X[0], dw = w - X[1];
      const int32_t d2 = du * du + dw * dw;
      const int32_t r = isqrt(d2);
      const int32_t ph = (((r * X[3]) >> 12) - X[2]) & 4095;
      const int32_t env = gau(d2 / 1638400);
      return (((SIN[ph] * env) >> 14) * X[4]) >> 12;
    }
    case F_ROLL: {
      const int32_t a1 = (((u * X[0] + w * X[1]) >> 12) - X[4]) & 4095;
      const int32_t a2 = (((u * X[2] + w * X[3]) >> 12) - X[5]) & 4095;
      return (SIN[a1] * 2 + SIN[a2]) >> 4;
    }
    case F_TILT: {
      const int32_t d = (u * X[0] + w * X[1]) >> 14;
      return ((d * 1638 / 4096) * X[2]) >> 12;
    }
    default:
      return 0;
  }
}

static void tick() {
  tc++;
  pc1 = (pc1 + 173) & 1048575;
  pc2 = (pc2 + 311) & 1048575;
  FA[1]++;
  if (bt < 0 && FA[1] >= FA[2]) {
    pick(FB, FA[0]);
    bt = 0;
  }
  if (bt >= 0) FB[1]++;
  prep(FA, 0);
  if (bt >= 0) prep(FB, 1);
  const int32_t ra = at3(RAA, k1);
  const int32_t mid = sheetMid();
  const int32_t gap = sheetGap();
  // the sheet a levelling figure brings the drops to
  const int32_t hla = mid + FA[3] * gap, hlb = mid + FB[3] * gap;
  const int32_t b1 = (tc * 3) & 4095, b2 = (tc * 5 + 1000) & 4095;
  const int32_t w = bt < 0 ? 0 : bt * 256 / TR;
  const int32_t wa = 256 - w;
  for (int32_t d = 0; d < nd; d++) {
    const int32_t u = DU[d], v = DW[d];
    int32_t swell = (SIN[(((u * 5) >> 4) + ((v * 3) >> 5) - b1) & 4095] * 5898 + SIN[(((v * 9) >> 5) - ((u * 3) >> 5) + b2) & 4095] * 4588) >> 14;
    swell = (swell * ra) >> 15;
    int32_t ta = FA[0] == F_LEVEL ? hla + (swell >> 2) : ((ra * shape(FA, 0, u, v)) >> 12) + swell;
    if (bt >= 0) {
      const int32_t tb = FB[0] == F_LEVEL ? hlb + (swell >> 2) : ((ra * shape(FB, 1, u, v)) >> 12) + swell;
      ta = (ta * wa + tb * w) >> 8;
    }
    int32_t tg = ta + JT[d];
    tg = tg > 85197 ? 85197 : tg < -85197 ? -85197 : tg;
    const int32_t e = tg - Y[d];
    int32_t vv = V[d] + ((e * 16) >> 10) - ((V[d] * 35) >> 8);
    vv = vv > VMX ? VMX : vv < -VMX ? -VMX : vv;
    V[d] = vv;
    Y[d] += vv;
  }
  if (bt >= 0) {
    bt++;
    if (bt >= TR) {
      for (int32_t k = 0; k < NP; k++) FA[k] = FB[k];
      bt = -1;
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reliefK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dropsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &planesK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &bandK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !BF) return;
  k1 = knob256(reliefK, -256, 256);
  k2 = knob256(dropsK, 0, 1024);
  k3 = knob256(planesK, -256, 256);
  k4 = knob256(bandK, -256, 256);
  const int32_t nn = NXA[(k2 + 128) >> 8];
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    lattice(nn);
    pc1 = rndi(4096) << 8;
    pc2 = rndi(4096) << 8;
    pick(FA, F_LEVEL);
    FA[0] = F_DOME;  // the panel opens on a breathing dome, near its top
    FA[2] = 900 + rndi(300);
    FA[9] = (900 - ((FA[6] * PRE) >> 8)) & 4095;
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  if (nn != nx) {
    // a new lattice: every drop starts where its old neighbour hung
    const int32_t onx = nx, onz = nz;
    for (int32_t d = 0; d < ND; d++) OY[d] = Y[d];
    lattice(nn);
    for (int32_t j = 0; j < nz; j++)
      for (int32_t i = 0; i < nx; i++) {
        const int32_t oi = (i * (onx - 1) + ((nx - 1) >> 1)) / (nx - 1), oj = (j * (onz - 1) + ((nz - 1) >> 1)) / (nz - 1);
        Y[j * nx + i] = OY[oj * onx + oi];
        V[j * nx + i] = 0;
      }
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// the panel: a point in the hall, Q12 m, to Q4 LEDs; false behind the eye
static bool proj(int32_t x, int32_t y, int32_t z) {
  const int32_t dy = y - HC;
  const int32_t zc = (z * CT - dy * ST) >> 14;
  if (zc < 1024) return false;
  const int32_t yc = (dy * CT + z * ST) >> 14;
  PX[0] = 512 + FQ * x / zc;
  PX[1] = 1024 - FQ * yc / zc;
  PX[2] = zc;
  return true;
}

// a soft dot at (x, y), Q4, colour (r, g, b) at strength k of 256, from a kernel w LEDs a side
static void dot(const int16_t* K, int32_t w, int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t k) {
  const int32_t bx = (x >> 4) - (w >> 1), by = (y >> 4) - (w >> 1);
  const int32_t ko = (((y & 15) >> 2) * 4 + ((x & 15) >> 2)) * w * w;
  const int32_t rk = (r * k) >> 8, gk = (g * k) >> 8, bk = (b * k) >> 8;
  for (int32_t j = 0; j < w; j++) {
    const int32_t yy = by + j;
    if (yy < 0 || yy >= H) continue;
    for (int32_t i = 0; i < w; i++) {
      const int32_t xx = bx + i;
      if (xx < 0 || xx >= W) continue;
      const int32_t a = K[ko + j * w + i];
      if (a == 0) continue;
      const int32_t o = (yy * W + xx) * 3;
      BF[o] += (rk * a) >> 8;
      BF[o + 1] += (gk * a) >> 8;
      BF[o + 2] += (bk * a) >> 8;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !BF) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  memset(BF, 0, (size_t)N * 3 * 2);
  const int32_t mid = sheetMid();
  const int32_t gap = sheetGap();
  const int32_t bd = at3(BDA, k4);
  const int32_t rd = dxs * RDQ / 819;  // the drops' radius goes with their spacing
  const int32_t rch = bd + rd;
  // the drops
  for (int32_t j = nz - 1; j >= 0; j--)
    for (int32_t i = 0; i < nx; i++) {
      const int32_t d = j * nx + i;
      const int32_t u = DU[d], z = DW[d] + ZC, yq = Y[d];
      if (!proj(u, yq >> 4, z)) continue;
      const int32_t sx = PX[0], sy = PX[1], zc = PX[2];
      // the quarter LED to draw at only moves when the drop has gone half a quarter past it
      int32_t qx = QX[d], qy = QY[d];
      if (!qok) {
        qx = sx >> 2;
        qy = sy >> 2;
      } else {
        if (sx >= (qx << 2) + 6) qx = (sx - 2) >> 2;
        else if (sx < (qx << 2) - 2) qx = (sx + 2) >> 2;
        if (sy >= (qy << 2) + 6) qy = (sy - 2) >> 2;
        else if (sy < (qy << 2) - 2) qy = (sy + 2) >> 2;
      }
      QX[d] = qx;
      QY[d] = qy;
      // the copper in the dark, a little brighter the higher it hangs
      int32_t am = 150 + (yq >> 9);
      am = am < 40 ? 40 : am > 300 ? 300 : am;
      int32_t r = (80 * am) >> 8, g = (52 * am) >> 8, b = (34 * am) >> 8;
      // and the sheet it hangs deepest in: where thick sheets overlap, the nearer middle wins
      const int32_t nn = fdiv(yq - mid, gap);
      int32_t lit = 0, hb = 0;
      for (int32_t n = nn - 1; n <= nn + 2; n++) {
        const int32_t h = mid + n * gap;
        if (h < -HM || h > HM) continue;
        const int32_t e = iabs(yq - h);
        if (e >= rch) continue;
        int32_t p = e <= bd ? 256 : 256 - (e - bd) * 256 / rd;
        p = (p * p) >> 8;
        if (p > lit) {
          lit = p;
          hb = h;
        }
      }
      if (lit > 0) {
        const int32_t ci = palAt(hb);
        r += (PAL[ci * 3] * lit) >> 8;
        g += (PAL[ci * 3 + 1] * lit) >> 8;
        b += (PAL[ci * 3 + 2] * lit) >> 8;
        if (lit > 160) {
          const int32_t c = (lit - 160) >> 1;
          r += c;
          g += c;
          b += c;
        }
      }
      // the kernel by how big the drop looks: as far as a 4 cm drop would be to look the same
      const int32_t ze = zc * RDQ / rd;
      if (ze < 14746) dot(KG, 7, (qx << 2) + 2, (qy << 2) + 2, r, g, b, 256);
      else dot(ze < 21299 ? KB : ze < 26624 ? KS : KT, 5, (qx << 2) + 2, (qy << 2) + 2, r, g, b, 256);
    }
  qok = 1;
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    const int32_t r = BF[o], g = BF[o + 1], b = BF[o + 2];
    PFCanvas::setPixel(p & 63, p >> 6, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
  }
  PFCanvas::present();
}
}  // namespace LaserLevel
