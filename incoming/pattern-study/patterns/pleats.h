// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pleats
// Author:  patternflow-lab
// Lineage: original, pattern round 470; the knife pleat of tailoring, pressed flat or left standing, as a fold of the plane traced back layer by layer; from memory
// Twin:    incoming/pattern-study/patterns/pleats.js (the JavaScript is the source of truth)
//
// The device's copy of Pleats, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A frame sets each pleat's normal, its slide and its shadow once. Each
// row is then cut into runs, pleat by pleat, last first: a run is one layer of
// the flat sheet over a stretch of LEDs, and through a pleat its point either
// stays, slides, or lands on the swallowed strip mirrored and stretched. All
// three are affine along the row, so a run keeps its point at its first LED
// and its step, the cuts come from one division each, and no LED walks back
// through the pleats. A run that crosses no band reads the print from two
// tables a quarter LED a step with the light already folded in, one multiply
// a colour. Inside a band its two or three layers are lit together, the light
// through all of them from behind and the top one's face in front; a band
// another pleat cuts is gathered layer by layer in row buffers. The quarter
// sine (2 KB) and the ramp (3 KB) are built in setup(), the print tables
// (4.5 KB) when Print turns and the light tables (3 KB) when Lamp turns. No
// libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Pleats {
const char* NAME = "Pleats";
const char* const KNOB_LABELS[4] = {"Fold", "Pleats", "Lamp", "Print"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t TICK = 16667;
constexpr int NPL = 4;

float foldK = 0.0f, pleatsK = 2.0f, lampK = 0.0f, printK = 0.06f;  // where the Lab opens them

static int16_t SINQ[1025];  // a quarter turn; the rest by symmetry
static int16_t RAMP[1536];
static int16_t LA[768];
static int16_t LB[1536];
static int32_t LK4 = -99999;

static const int32_t BACK[3] = {3620, 3560, 3330};
static const int32_t INK1[3] = {1700, 2300, 3400};
static const int32_t INK2[3] = {3900, 1300, 700};
static const int32_t INK3[3] = {1800, 2400, 3600};
static const int32_t TAU = 3000;
static const int32_t LX = -9000, LY = 7400, LZ = 11500;
static const int32_t GKEY[4][3] = {{4096, 3890, 3480}, {4096, 3200, 2350}, {3650, 2350, 2500}, {2350, 2650, 3500}};

static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
static int32_t rotV = 0;
static int32_t feedV = 0;
static int32_t handV = 1, hvV = 4096, hcntV = 150;
static int32_t angP[NPL], dangP[NPL], offP[NPL], doffP[NPL], wP[NPL], phP[NPL], modeP[NPL], cntP[NPL];

static int32_t NX[NPL], NY[NPL], OFF[NPL], CN[NPL], RC[NPL], LM[NPL], TX[NPL], TY[NPL], TH[NPL * 4], SF[NPL];
static int32_t PC = 16384, PS = 0;
static int16_t LT[768];
static uint16_t LK[768];
static int32_t LK3 = -99999, LKP = -99999, KB = 0, KF = 0;
static int32_t QTR[W], QTG[W], QTB[W], QKEY[W], QIA[W], QIB[W], QPAR[W], QSH[W];
constexpr int RMAX = 96;
constexpr int RF = 12;
static int32_t RUNS[2][RMAX * RF];
static int32_t BL[2 * W];
static int32_t GN[W], GOK[W], GIDX[3 * W];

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
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t SINF(int32_t a) {
  a &= 4095;
  if (a <= 1024) return SINQ[a];
  if (a <= 2048) return SINQ[2048 - a];
  if (a <= 3072) return -SINQ[a - 2048];
  return -SINQ[4096 - a];
}
static inline int32_t COS(int32_t a) { return SINF(a + 1024); }

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SINQ[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
  }
  for (int j = 0; j < 512; j++) {
    const int seg = j >> 7;
    const int f = j & 127;
    for (int c = 0; c < 3; c++) {
      const int32_t a = GKEY[seg][c];
      const int32_t b = GKEY[(seg + 1) & 3][c];
      RAMP[j * 3 + c] = (int16_t)(a + (((b - a) * f) >> 7));
    }
  }
  LK4 = -99999;
  LK3 = -99999;
  LKP = -99999;
  seed = 1;
  k1V = 0;
  k2V = 8192;
  k3V = 0;
  k4V = 245;
  tacc = 0;
  inited = false;
  rotV = 0;
  feedV = 0;
  handV = 1;
  hvV = 4096;
  hcntV = 150;
  for (int i = 0; i < NPL; i++) {
    angP[i] = dangP[i] = offP[i] = doffP[i] = wP[i] = phP[i] = modeP[i] = cntP[i] = 0;
  }
}

static void readKnobs() {
  k1V = imax(0, imin(4096, PFMath::ifloor(foldK * 4096.0f)));
  k2V = imax(4096, imin(16384, PFMath::ifloor(pleatsK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(lampK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(printK * 4096.0f)));
}

static void relocate(int i) {
  angP[i] = rndInt(65536);
  dangP[i] = rndInt(13) - 6;
  offP[i] = (rndInt(41) - 20) * 256;
  doffP[i] = rndInt(9) - 4;
  wP[i] = 1280 + rndInt(2049);
}

static void step() {
  const int32_t hv = hvV;
  rotV = (rotV + ((102 * hv) >> 12)) & 1048575;
  feedV = ((feedV + 25 * hv + 268435456) & 536870911) - 268435456;
  hvV += ((handV ? 4096 : 0) - hv) >> 4;
  if (--hcntV <= 0) {
    handV ^= 1;
    hcntV = handV ? 100 + rndInt(200) : 70 + rndInt(230);
  }
  for (int i = 0; i < NPL; i++) {
    angP[i] = (angP[i] + ((dangP[i] * hv) >> 12)) & 65535;
    offP[i] += (doffP[i] * hv) >> 12;
    if (offP[i] > 7168 || offP[i] < -7168) doffP[i] = -doffP[i];
    const int32_t m = modeP[i];
    if (m == 0) {
      if (--cntP[i] <= 0) modeP[i] = 1;
    } else if (m == 1) {
      phP[i] += 28;
      if (phP[i] >= 4096) {
        phP[i] = 4096;
        modeP[i] = 2;
        cntP[i] = 120 + rndInt(360);
      }
    } else if (m == 2) {
      if (--cntP[i] <= 0) modeP[i] = 3;
    } else {
      phP[i] -= 28;
      if (phP[i] <= 0) {
        phP[i] = 0;
        modeP[i] = 0;
        relocate(i);
        cntP[i] = 30 + rndInt(150);
      }
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &foldK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &pleatsK, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &printK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    for (int i = 0; i < NPL; i++) relocate(i);
    modeP[0] = 2;
    phP[0] = 4096;
    cntP[0] = 200;
    modeP[1] = 2;
    phP[1] = 4096;
    cntP[1] = 420;
    modeP[2] = 1;
    phP[2] = 2048;
    modeP[3] = 0;
    cntP[3] = 90;
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

static inline int32_t cover(int32_t f, int32_t pd, int32_t pp) {
  const int32_t sd = f < pd ? imin(f, pd - f) : -imin(f - pd, pp - f);
  return imax(0, imin(256, sd + 128));
}
static void buildPrint(int32_t k4) {
  LK4 = k4;
  const int32_t d1 = k4 <= 0 ? 1024 + (((k4 + 4096) * 820) >> 12) : 1844 + ((k4 * 204) >> 12);
  const int32_t pd1 = (2048 * d1) >> 12;
  const int32_t oa = k4 <= 0 ? (k4 + 4096) >> 4 : (4096 - k4) >> 4;
  const int32_t ob = k4 <= 0 ? 0 : k4 >> 4;
  for (int i = 0; i < 256; i++) {
    const int32_t c1 = cover((i * 64) % 2048, pd1, 2048);
    for (int c = 0; c < 3; c++) LA[i * 3 + c] = (int16_t)(4096 - (((4096 - INK1[c]) * c1) >> 8));
  }
  for (int j = 0; j < 512; j++) {
    const int32_t ca = (cover((j * 64) % 8192, 819, 8192) * oa) >> 8;
    const int32_t cb = (cover((j * 64) % 2048, 1024, 2048) * ob) >> 8;
    for (int c = 0; c < 3; c++) {
      const int32_t fa = 4096 - (((4096 - INK2[c]) * ca) >> 8);
      const int32_t fb = 4096 - (((4096 - INK3[c]) * cb) >> 8);
      LB[j * 3 + c] = (int16_t)((((RAMP[j * 3 + c] * fa) >> 12) * fb) >> 12);
    }
  }
}

static void buildLight(int32_t k3) {
  LK3 = k3;
  LKP = LK4;
  const int32_t bk = k3 <= 0 ? ((k3 + 4096) * 2662) >> 12 : 2662 + ((k3 * 1434) >> 12);
  const int32_t fw = 4096 - bk;
  KB = (bk * 252) >> 4;
  KF = (((fw * 3700) >> 12) * 210) >> 4;
  for (int i = 0; i < 768; i++) {
    LT[i] = (int16_t)((LA[i] * TAU) >> 12);
    LK[i] = (uint16_t)((KB * LT[i] + KF * LA[i]) >> 12);
  }
}

static inline int32_t floorDiv(int64_t a, int64_t b) {
  int64_t q;
  if (a >= -2147483647 && a <= 2147483647 && b >= -2147483647 && b <= 2147483647) {
    const int32_t a32 = (int32_t)a, b32 = (int32_t)b;  // a 32-bit division where it fits, the same quotient
    int32_t q32 = a32 / b32;
    if ((a32 % b32 != 0) && ((a32 < 0) != (b32 < 0))) q32--;
    q = q32;
  } else {
    q = a / b;
    if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  }
  return (int32_t)(q > 100000 ? 100000 : q < -100000 ? -100000 : q);
}

static inline void lightTop(int32_t px, int32_t py, int32_t tr, int32_t tg, int32_t tb, int32_t ia, int32_t ib, int32_t par,
                            int32_t tsh) {
  int32_t r = (LA[ia] * LB[ib]) >> 12;
  int32_t g = (LA[ia + 1] * LB[ib + 1]) >> 12;
  int32_t b = (LA[ia + 2] * LB[ib + 2]) >> 12;
  if (par) {
    r = BACK[0] - (((RAMP[ib] - r) * 600) >> 12);
    g = BACK[1] - (((RAMP[ib + 1] - g) * 600) >> 12);
    b = BACK[2] - (((RAMP[ib + 2] - b) * 600) >> 12);
  }
  PFCanvas::setPixel(px, py, (uint8_t)imin(255, (KB * tr + KF * ((r * tsh) >> 12)) >> 20),
                     (uint8_t)imin(255, (KB * tg + KF * ((g * tsh) >> 12)) >> 20),
                     (uint8_t)imin(255, (KB * tb + KF * ((b * tsh) >> 12)) >> 20));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int np = imax(1, imin(NPL, (k2V + 2048) >> 12));
  const int32_t thMax = 2048 - (k1V * 1300) / 4096;
  const int32_t pa = rotV >> 8;
  const int32_t pf = rotV & 255;
  PC = COS(pa) + (((COS(pa + 1) - COS(pa)) * pf) >> 8);
  PS = SINF(pa) + (((SINF(pa + 1) - SINF(pa)) * pf) >> 8);
  if (k4V != LK4) buildPrint(k4V);
  if (k3V != LK3 || LKP != LK4) buildLight(k3V);
  for (int i = 0; i < np; i++) {
    const int32_t p = phP[i];
    const int32_t e = (((p * p) >> 12) * (12288 - 2 * p)) >> 12;
    const int32_t th = (thMax * e) >> 12;
    const int32_t c = COS(th);
    const int32_t sn = SINF(th);
    const int32_t a = angP[i] >> 4;
    const int32_t af = angP[i] & 15;
    NX[i] = COS(a) + (((COS(a + 1) - COS(a)) * af) >> 4);
    NY[i] = SINF(a) + (((SINF(a + 1) - SINF(a)) * af) >> 4);
    OFF[i] = offP[i];
    const int32_t w = wP[i];
    const int32_t xe = (w * c) >> 14;
    const int32_t ds = w - xe;
    RC[i] = (c >= 512 || c <= -512) ? 268435456 / c : 0;
    CN[i] = c < 0 ? -1 : 1;
    const int32_t h = (w * sn) >> 14;
    const int32_t ln = (LX * NX[i] + LY * NY[i]) >> 14;
    const int32_t sw = ln > 0 ? imax(288, (h * ln) / LZ) : 224;
    SF[i] = ln > 0 ? 1700 : 2900;
    const int32_t lm = (-sn * ln + c * LZ) >> 14;
    LM[i] = imax(600, imin(6000, (iabs(lm) * 4096) / LZ));
    TX[i] = (ds * NX[i]) >> 6;
    TY[i] = (ds * NY[i]) >> 6;
    const int32_t lo = imin(0, xe);
    TH[i * 4 + 1] = imin(xe - sw, lo);
    TH[i * 4 + 2] = lo;
    TH[i * 4 + 3] = imax(0, xe) + 1;
  }
  for (int py = 0; py < H; py++) {
    int32_t* cur = RUNS[0];
    int32_t* nxt = RUNS[1];
    int n = 1;
    int nb = 0;
    cur[0] = 0;
    cur[1] = W;
    cur[2] = 0;
    cur[3] = 4096;
    cur[4] = 0;
    cur[5] = 0;
    cur[6] = 1;
    cur[7] = -2064384;
    cur[8] = (127 - 2 * py) * 32768;
    cur[9] = 65536;
    cur[10] = 0;
    cur[11] = -1;
    for (int k = np - 1; k >= 0; k--) {
      const int32_t nx = NX[k];
      const int32_t ny = NY[k];
      const int32_t off = OFF[k];
      const int32_t t1 = TH[k * 4 + 1];
      const int32_t t2 = TH[k * 4 + 2];
      const int32_t t3 = TH[k * 4 + 3];
      int m = 0;
      for (int i = 0; i < n; i++) {
        const int32_t* o = cur + i * RF;
        const int32_t x0 = o[0];
        const int32_t x1 = o[1];
        const int32_t kind = o[2];
        const int32_t sgn = o[6];
        const int32_t dx = o[9];
        const int32_t dy = o[10];
        const int32_t v0 = (int32_t)(((int64_t)o[7] * nx + (int64_t)o[8] * ny) >> 8);
        const int32_t dv = (int32_t)(((int64_t)dx * nx + (int64_t)dy * ny) >> 8);
        const bool full = m + 6 + (n - i - 1) > RMAX;
        const int32_t sa = (v0 >> 14) - off;
        const int32_t sb = ((v0 + (x1 - 1 - x0) * dv) >> 14) - off;
        const int ra = sa < t1 ? 0 : sa < t2 ? 1 : sa < t3 ? 2 : 3;
        const int rb = sb < t1 ? 0 : sb < t2 ? 1 : sb < t3 ? 2 : 3;
        int32_t x = x0;
        int r = ra;
        while (true) {
          int32_t e = x1;
          if (r != rb) {
            if (rb > r) {
              const int32_t t = r == 0 ? t1 : r == 1 ? t2 : t3;
              e = x0 - floorDiv((int64_t)v0 - (int64_t)(t + off) * 16384, dv);
            } else {
              const int32_t t = r == 1 ? t1 : r == 2 ? t2 : t3;
              e = x0 + floorDiv((int64_t)(t + off) * 16384 - v0, dv) + 1;
            }
            if (e > x1) e = x1;
          }
          if (e > x) {
            int32_t* q = nxt + m * RF;
            __builtin_memcpy(q, o, sizeof(int32_t) * RF);
            q[0] = x;
            q[1] = e;
            q[7] += (x - x0) * dx;
            q[8] += (x - x0) * dy;
            const int32_t kb = sgn > 0 ? 0 : 2;
            int rr = r;
            if (rr == 2 && full) rr = 0;
            if (rr == 0) {
              q[4] = q[4] * 3 + kb;
            } else if (rr == 1) {
              q[3] = (q[3] * SF[k]) >> 12;
              q[4] = q[4] * 3 + kb;
            } else if (rr == 3) {
              q[7] += TX[k];
              q[8] += TY[k];
              q[4] = q[4] * 3 + 2 - kb;
            } else {
              if (kind == 0) {
                BL[nb * 2] = x;
                BL[nb * 2 + 1] = e;
                q[11] = nb;
                nb++;
              }
              q[2] = 1;
              const int32_t key = q[4] * 3;
              int made = 0;
              if (CN[k] < 0) {
                q[4] = key + kb;
                m++;
                int32_t* q3 = nxt + m * RF;
                __builtin_memcpy(q3, q, sizeof(int32_t) * RF);
                q3[4] = key + 2 - kb;
                q3[7] += TX[k];
                q3[8] += TY[k];
                made = 2;
              }
              if (RC[k] != 0) {
                int32_t* qm = made ? nxt + (m + 1) * RF : q;
                if (made) {
                  m++;
                  __builtin_memcpy(qm, q, sizeof(int32_t) * RF);
                }
                const int64_t g = RC[k] - 16384;
                const int64_t s16 = ((((int64_t)qm[7] * nx + (int64_t)qm[8] * ny) >> 8) >> 6) - (int64_t)off * 256;
                const int64_t d16 = (s16 * g) >> 14;
                const int64_t dd16 = ((int64_t)dv * g) >> 20;
                qm[7] += (int32_t)((d16 * nx) >> 14);
                qm[8] += (int32_t)((d16 * ny) >> 14);
                qm[9] += (int32_t)((dd16 * nx) >> 14);
                qm[10] += (int32_t)((dd16 * ny) >> 14);
                qm[4] = key + 1;
                qm[3] = (qm[3] * LM[k]) >> 12;
                if (CN[k] < 0) {
                  qm[5] ^= 1;
                  qm[6] = -sgn;
                }
                made++;
              }
              if (made == 0) m--;
            }
            m++;
            x = e;
          }
          if (x >= x1) break;
          r += rb > r ? 1 : -1;
        }
      }
      int32_t* t = cur;
      cur = nxt;
      nxt = t;
      n = m;
    }
    for (int g = 0; g < nb; g++) {
      GN[g] = 0;
      GOK[g] = 1;
    }
    for (int i = 0; i < n; i++) {
      const int32_t* o = cur + i * RF;
      const int32_t g = o[11];
      if (g < 0) continue;
      if (GN[g] < 3) GIDX[g * 3 + GN[g]] = i;
      GN[g]++;
      if (o[0] != BL[g * 2] || o[1] != BL[g * 2 + 1]) GOK[g] = 0;
    }
    for (int i = 0; i < n; i++) {
      const int32_t* o = cur + i * RF;
      if (o[11] >= 0) continue;
      const int32_t x0 = o[0];
      const int32_t x1 = o[1];
      const int32_t sh = o[3];
      const int64_t X = o[7];
      const int64_t Yp = o[8];
      const int64_t dx = o[9];
      const int64_t dy = o[10];
      int32_t A = (int32_t)((X * PC + Yp * PS) >> 8);
      int32_t B = (int32_t)((Yp * PC - X * PS) >> 8) + feedV;
      const int32_t dA = (int32_t)((dx * PC + dy * PS) >> 8);
      const int32_t dB = (int32_t)((dy * PC - dx * PS) >> 8);
      if (sh == 4096) {
        for (int32_t px = x0; px < x1; px++) {
          const int32_t ia = ((A >> 20) & 255) * 3;
          const int32_t ib = ((B >> 20) & 511) * 3;
          PFCanvas::setPixel(px, py, (uint8_t)((LK[ia] * LB[ib]) >> 20), (uint8_t)((LK[ia + 1] * LB[ib + 1]) >> 20),
                             (uint8_t)((LK[ia + 2] * LB[ib + 2]) >> 20));
          A += dA;
          B += dB;
        }
      } else {
        for (int32_t px = x0; px < x1; px++) {
          const int32_t ia = ((A >> 20) & 255) * 3;
          const int32_t ib = ((B >> 20) & 511) * 3;
          const int32_t r = (KB * ((LT[ia] * LB[ib]) >> 12) + KF * ((((LA[ia] * LB[ib]) >> 12) * sh) >> 12)) >> 20;
          const int32_t g = (KB * ((LT[ia + 1] * LB[ib + 1]) >> 12) + KF * ((((LA[ia + 1] * LB[ib + 1]) >> 12) * sh) >> 12)) >> 20;
          const int32_t b = (KB * ((LT[ia + 2] * LB[ib + 2]) >> 12) + KF * ((((LA[ia + 2] * LB[ib + 2]) >> 12) * sh) >> 12)) >> 20;
          PFCanvas::setPixel(px, py, (uint8_t)r, (uint8_t)g, (uint8_t)b);
          A += dA;
          B += dB;
        }
      }
    }
    for (int g = 0; g < nb; g++) {
      const int32_t gx0 = BL[g * 2];
      const int32_t gx1 = BL[g * 2 + 1];
      if (GOK[g] && GN[g] <= 3) {
        const int L = GN[g];
        if (L == 0) {
          for (int32_t px = gx0; px < gx1; px++) PFCanvas::setPixel(px, py, 0, 0, 0);
          continue;
        }
        int32_t GA[3], GB[3], GDA[3], GDB[3];
        int jt = 0;
        int32_t kt = -1;
        for (int j = 0; j < L; j++) {
          const int32_t* o = cur + GIDX[g * 3 + j] * RF;
          const int64_t X = o[7];
          const int64_t Yp = o[8];
          const int64_t dx = o[9];
          const int64_t dy = o[10];
          GA[j] = (int32_t)((X * PC + Yp * PS) >> 8);
          GB[j] = (int32_t)((Yp * PC - X * PS) >> 8) + feedV;
          GDA[j] = (int32_t)((dx * PC + dy * PS) >> 8);
          GDB[j] = (int32_t)((dy * PC - dx * PS) >> 8);
          if (o[4] > kt) {
            kt = o[4];
            jt = j;
          }
        }
        const int32_t* ot = cur + GIDX[g * 3 + jt] * RF;
        const int32_t par = ot[5];
        const int32_t tsh = ot[3];
        for (int32_t px = gx0; px < gx1; px++) {
          int32_t tr = 4096, tg = 4096, tb = 4096, fa = 0, fb = 0;
          for (int j = 0; j < L; j++) {
            const int32_t ia = ((GA[j] >> 20) & 255) * 3;
            const int32_t ib = ((GB[j] >> 20) & 511) * 3;
            tr = (tr * ((LT[ia] * LB[ib]) >> 12)) >> 12;
            tg = (tg * ((LT[ia + 1] * LB[ib + 1]) >> 12)) >> 12;
            tb = (tb * ((LT[ia + 2] * LB[ib + 2]) >> 12)) >> 12;
            if (j == jt) {
              fa = ia;
              fb = ib;
            }
            GA[j] += GDA[j];
            GB[j] += GDB[j];
          }
          lightTop(px, py, tr, tg, tb, fa, fb, par, tsh);
        }
        continue;
      }
      for (int32_t px = gx0; px < gx1; px++) {
        QTR[px] = QTG[px] = QTB[px] = 4096;
        QKEY[px] = -1;
      }
      for (int i = 0; i < n; i++) {
        const int32_t* o = cur + i * RF;
        if (o[11] != g) continue;
        const int32_t sh = o[3];
        const int32_t key = o[4];
        const int32_t par = o[5];
        const int64_t X = o[7];
        const int64_t Yp = o[8];
        const int64_t dx = o[9];
        const int64_t dy = o[10];
        int32_t A = (int32_t)((X * PC + Yp * PS) >> 8);
        int32_t B = (int32_t)((Yp * PC - X * PS) >> 8) + feedV;
        const int32_t dA = (int32_t)((dx * PC + dy * PS) >> 8);
        const int32_t dB = (int32_t)((dy * PC - dx * PS) >> 8);
        for (int32_t px = o[0]; px < o[1]; px++) {
          const int32_t ia = ((A >> 20) & 255) * 3;
          const int32_t ib = ((B >> 20) & 511) * 3;
          QTR[px] = (QTR[px] * ((LT[ia] * LB[ib]) >> 12)) >> 12;
          QTG[px] = (QTG[px] * ((LT[ia + 1] * LB[ib + 1]) >> 12)) >> 12;
          QTB[px] = (QTB[px] * ((LT[ia + 2] * LB[ib + 2]) >> 12)) >> 12;
          if (key > QKEY[px]) {
            QKEY[px] = key;
            QIA[px] = ia;
            QIB[px] = ib;
            QPAR[px] = par;
            QSH[px] = sh;
          }
          A += dA;
          B += dB;
        }
      }
      for (int32_t px = gx0; px < gx1; px++) {
        if (QKEY[px] < 0) PFCanvas::setPixel(px, py, 0, 0, 0);
        else lightTop(px, py, QTR[px], QTG[px], QTB[px], QIA[px], QIB[px], QPAR[px], QSH[px]);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Pleats
