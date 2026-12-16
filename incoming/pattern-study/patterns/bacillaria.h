// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bacillaria
// Author:  patternflow-lab
// Lineage: original, pattern round 557; Bacillaria paxillifer, the carpenter's-rule diatom, whose cells glide along one another so the colony slides out to a ribbon and back, seen under dark-field
// Twin:    incoming/pattern-study/patterns/bacillaria.js (the JavaScript is the source of truth)
//
// The device's copy of Bacillaria, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A tick moves three colonies, four loose
// cells and twelve specks of silt: a few hundred adds. A frame places every
// cell from the stroke table, then fills each one row by row, only over the
// part of the row its box covers, found with four divides; a pixel costs a
// handful of multiplies and two table reads. A sharp cell lights about 90
// LEDs and the softest about 900. Every lit pixel also adds to a 32 x 64 grid
// of scattered light, spread twice by three-wide boxes and laid back over the
// panel in one pass. No libm call runs after setup(), nothing is allocated
// after it, and the five frame buffers come from PFMem.

#pragma once

#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Bacillaria {
const char* NAME = "Bacillaria";
const char* const KNOB_LABELS[4] = {"Lag", "Cells", "Reach", "Focus"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int WARM = 1200;
constexpr int NC = 3;
constexpr int NM = 18;
constexpr int NL = 4;
constexpr int NS = 12;
constexpr int32_t L8 = 6144;
constexpr int32_t HL8 = 2688;
constexpr int32_t R8 = 384;
constexpr int32_t P8 = 832;
constexpr int GW = 32, GH = 64;
constexpr int RW = 224;
constexpr int32_t SOFT = 5;
static const int32_t NCELLS[5] = {4, 6, 8, 11, 14};

// knobs, opening where the Lab opens them
float lagK = 0.0f;
float cellsK = 2.0f;
float reachK = 0.0f;
float focusK = 0.06f;

static int16_t SIN[1025];
static int16_t SL[1024];
static uint16_t SQ[4096];
static uint8_t RIM[16 * RW];
static int32_t CHF[16];
static int16_t CHA[257], CHU[257];
static int16_t TINT[512 * 3];

static uint16_t* AR = nullptr;
static uint16_t* AG = nullptr;
static uint16_t* AB = nullptr;
static int32_t* GL = nullptr;
static int32_t* GT = nullptr;
static uint16_t* SR = nullptr;
static uint16_t* SG = nullptr;
static uint16_t* SB = nullptr;
static bool soft = false;

static int init = 0;
static int32_t acc = 0;
static int32_t k1 = 0, k3 = 0, k4 = 15, ni = 2, reach = 128;
static int32_t CX[NC], CY[NC], VX[NC], VY[NC], CA[NC], AV[NC], CZ[NC], ZV[NC];
static uint32_t PH[NC];
static uint32_t HP[NC * 2];
static int32_t HF[NC * 2];
static int32_t FR[NC], ST[NC], CN[NC], DV[NC];
static int32_t AJ[NC * NM], AC[NC * NM], EJ[NC * NM], CL[NC * 3];
static int32_t LX[NL], LY[NL], LA[NL], LVX[NL], LVY[NL], LAV[NL], LZ[NL], LF[NL], LK[NL];
static int32_t SX[NS], SY[NS], SVX[NS], SVY[NS], SK[NS];
static int32_t OA[NM], OP[NM];

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  uint32_t nn = (uint32_t)v;
  uint32_t bit = 1u << ((31 - __builtin_clz(nn)) & ~1);
  uint32_t res = 0;
  while (bit) {
    if (nn >= res + bit) {
      nn -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return (int32_t)res;
}

static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023, f = a & 63;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 6);
}
static inline int32_t cos16(int32_t a) { return sin16((a + 16384) & 65535); }

static int32_t sstep(int32_t a, int32_t lo, int32_t hi) {
  if (a <= lo) return 0;
  if (a >= hi) return 256;
  const int32_t q = (a - lo) * 256 / (hi - lo);
  return (q * q * (768 - 2 * q)) >> 16;
}

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  SIN[1024] = SIN[0];
  for (int i = 0; i < 1024; i++) {
    int32_t s1 = (SIN[i] * 294) >> 8;
    s1 = s1 > 16384 ? 16384 : s1 < -16384 ? -16384 : s1;
    const int32_t c3 = (((s1 * s1) >> 14) * s1) >> 14;
    SL[i] = (int16_t)(((3 * s1 - c3) >> 1) >> 6);
  }
  for (int i = 0; i < 4096; i++) SQ[i] = (uint16_t)isqrt(i << 12);
  for (int bl = 0; bl < 16; bl++) {
    const int32_t s16 = 9 + 4 * bl;
    const int32_t wq = (s16 * 9) >> 2;
    const int32_t peak = 200 * 17 / (s16 + 8);
    for (int i = 0; i < RW; i++) {
      RIM[bl * RW + i] = 0;
      const int32_t x = ((i - 64 + 5) * 4096) / wq;
      if (x <= -4096 || x >= 4096) continue;
      const int32_t t = 4096 - ((x * x) >> 12);
      RIM[bl * RW + i] = (uint8_t)((peak * ((((t * t) >> 12) * t) >> 12)) >> 12);
    }
  }
  for (int bl = 0; bl < 16; bl++) CHF[bl] = 256 - bl * 14;
  for (int a = 0; a <= 256; a++) {
    CHA[a] = (int16_t)((sstep(a, 28, 46) * (256 - sstep(a, 198, 218))) >> 8);
    CHU[a] = (int16_t)(256 - sstep(a, 150, 210));
  }
  for (int k = 0; k < 512; k++) {
    const int a = k * 2;
    TINT[k * 3] = (int16_t)((214 * (256 + ((SIN[a & 1023] * 16) >> 14))) >> 8);
    TINT[k * 3 + 1] = (int16_t)((218 * (256 + ((SIN[(a + 341) & 1023] * 16) >> 14))) >> 8);
    TINT[k * 3 + 2] = (int16_t)((228 * (256 + ((SIN[(a + 683) & 1023] * 16) >> 14))) >> 8);
  }
}

// where each cell of colony k lies in the colony's own frame, along its length and across, Q8
static void offsets(int k) {
  const int32_t n = CN[k], b = k * NM;
  const int32_t amp = (L8 * reach) >> 8;
  const int32_t ph = (int32_t)(PH[k] >> 22);
  const int32_t lag = k1 * 4 / n;
  int32_t o = 0, sum = 0;
  OA[0] = 0;
  for (int j = 0; j < n - 1; j++) {
    const int32_t sl = SL[(ph + j * lag + EJ[b + j]) & 1023];
    o += (((amp * AC[b + j]) >> 8) * sl) >> 8;
    OA[j + 1] = o;
  }
  for (int i = 0; i < n; i++) sum += OA[i];
  const int32_t m = sum / n;
  for (int i = 0; i < n; i++) OA[i] -= m;
  const int32_t dv = DV[k];
  OP[0] = 0;
  for (int i = 1; i < n; i++) {
    const int32_t pw = (i == n - 1 && dv > 0) ? (P8 * dv) >> 8 : P8;
    OP[i] = OP[i - 1] + ((P8 + pw) >> 1);
  }
  const int32_t c0 = ((n - 1) * P8) >> 1;
  for (int i = 0; i < n; i++) OP[i] -= c0;
}

static void firstCell(int k, int32_t* fx, int32_t* fy) {
  offsets(k);
  const int32_t a = (CA[k] >> 8) & 65535, ca = cos16(a), sa = sin16(a);
  const int32_t oa = OA[0], op = OP[0];
  *fx = CX[k] + (((oa * ca - op * sa) >> 14) << 8);
  *fy = CY[k] + (((oa * sa + op * ca) >> 14) << 8);
}
static void hold(int k, int32_t bx, int32_t by) {
  int32_t ax, ay;
  firstCell(k, &ax, &ay);
  CX[k] += bx - ax;
  CY[k] += by - ay;
}

static void build(int k) {
  CN[k] = NCELLS[ni];
  DV[k] = 0;
  for (int j = 0; j < NM; j++) AC[k * NM + j] = AJ[k * NM + j];
}

static void reset() {
  for (int k = 0; k < NC; k++) {
    CX[k] = (14 + rndi(36)) << 16;
    CY[k] = (22 + k * 40 + rndi(14)) << 16;
    CA[k] = (int32_t)(rnd32() & 0xffffff);
    AV[k] = rndi(2001) - 1000;
    CZ[k] = rndi(401) - 200;
    ZV[k] = 0;
    VX[k] = 0;
    VY[k] = 0;
    FR[k] = 5900000 + rndi(6000000);
    PH[k] = rnd32();
    ST[k] = 0;
    for (int j = 0; j < NM; j++) {
      AJ[k * NM + j] = 200 + rndi(57);
      EJ[k * NM + j] = rndi(33) - 16;
    }
    CL[k * 3] = 228 + rndi(17);
    CL[k * 3 + 1] = 126 + rndi(21);
    CL[k * 3 + 2] = 22 + rndi(15);
    HP[k * 2] = rnd32();
    HP[k * 2 + 1] = rnd32();
    HF[k * 2] = 358000 + rndi(835000);
    HF[k * 2 + 1] = 358000 + rndi(835000);
    build(k);
  }
  for (int i = 0; i < NL; i++) LF[i] = 0;
  for (int i = 0; i < NS; i++) {
    SX[i] = rndi(64) << 16;
    SY[i] = rndi(128) << 16;
    SVX[i] = 0;
    SVY[i] = 0;
    SK[i] = 1800 + rndi(2200);
  }
}

static void tick() {
  const int32_t tgt = NCELLS[ni];
  for (int k = 0; k < NC; k++) {
    VX[k] += rndi(193) - 96;
    VY[k] += rndi(193) - 96;
    VX[k] -= VX[k] >> 7;
    VY[k] -= VY[k] >> 7;
    HP[k * 2] += (uint32_t)HF[k * 2];
    HP[k * 2 + 1] += (uint32_t)HF[k * 2 + 1];
    const int32_t hx = (32 << 16) + ((20 * sin16((int32_t)(HP[k * 2] >> 16))) << 2);
    const int32_t hy = (64 << 16) + ((44 * sin16((int32_t)(HP[k * 2 + 1] >> 16))) << 2);
    VX[k] += (hx - CX[k]) >> 16;
    VY[k] += (hy - CY[k]) >> 16;
    for (int q = 0; q < NC; q++) {
      if (q == k) continue;
      const int32_t dx = (CX[k] - CX[q]) >> 12, dy = (CY[k] - CY[q]) >> 12;
      if (dx * dx + dy * dy < 720 * 720) {
        VX[k] += dx >> 3;
        VY[k] += dy >> 3;
      }
    }
    CX[k] += VX[k];
    CY[k] += VY[k];
    AV[k] += rndi(241) - 120;
    AV[k] -= AV[k] >> 9;
    CA[k] = (CA[k] + AV[k]) & 0xffffff;
    ZV[k] += rndi(5) - 2;
    ZV[k] -= ZV[k] >> 6;
    if (CZ[k] > 200) ZV[k] -= 2;
    if (CZ[k] < -200) ZV[k] += 2;
    CZ[k] += ZV[k] >> 5;
    if (ST[k] > 0) {
      ST[k]--;
    } else {
      PH[k] = PH[k] + (uint32_t)FR[k];
      if (rndi(2400) == 0) ST[k] = 60 + rndi(150);
    }
    const int32_t b = k * NM;
    for (int j = 0; j < CN[k] - 1; j++)
      if (AC[b + j] < AJ[b + j]) AC[b + j]++;
    if (DV[k] > 0) {
      DV[k]++;
      if (DV[k] >= 512) {
        int32_t bx, by;
        firstCell(k, &bx, &by);
        const int32_t n = CN[k];
        DV[k] = 0;
        CN[k] = n + 1;
        AC[b + n - 1] = 0;
        AJ[b + n - 1] = 200 + rndi(57);
        EJ[b + n - 1] = rndi(33) - 16;
        hold(k, bx, by);
      }
    } else if (CN[k] <= tgt && CN[k] < NM - 1 && rndi(3600) == 0) {
      DV[k] = 257;
    } else if (CN[k] > 2 && rndi(CN[k] > tgt ? 900 : CN[k] == tgt ? 7200 : 30000) == 0) {
      int f = -1;
      for (int i = 0; i < NL; i++)
        if (LF[i] == 0) {
          f = i;
          break;
        }
      if (f >= 0) {
        int32_t bx, by;
        firstCell(k, &bx, &by);
        const int32_t n = CN[k];
        const int32_t a = (CA[k] >> 8) & 65535, ca = cos16(a), sa = sin16(a);
        const int32_t oa = OA[n - 1], op = OP[n - 1];
        LX[f] = CX[k] + (((oa * ca - op * sa) >> 14) << 8);
        LY[f] = CY[k] + (((oa * sa + op * ca) >> 14) << 8);
        LA[f] = CA[k];
        const int32_t dir = oa >= OA[n - 2] ? 1 : -1;
        LVX[f] = VX[k] + ((dir * ca * 80) >> 10);
        LVY[f] = VY[k] + ((dir * sa * 80) >> 10);
        LAV[f] = AV[k] + rndi(4001) - 2000;
        LZ[f] = CZ[k];
        LF[f] = 512;
        LK[f] = k;
        CN[k] = n - 1;
        hold(k, bx, by);
      }
    }
  }
  for (int i = 0; i < NL; i++) {
    if (LF[i] == 0) continue;
    LX[i] += LVX[i];
    LY[i] += LVY[i];
    LVX[i] -= LVX[i] >> 8;
    LVY[i] -= LVY[i] >> 8;
    LA[i] = (LA[i] + LAV[i]) & 0xffffff;
    LZ[i] += LZ[i] >= 0 ? 3 : -3;
    LF[i]--;
  }
  for (int i = 0; i < NS; i++) {
    SVX[i] += rndi(129) - 64;
    SVY[i] += rndi(129) - 64;
    SVX[i] -= SVX[i] >> 5;
    SVY[i] -= SVY[i] >> 5;
    SX[i] = (SX[i] + SVX[i] + (72 << 16)) % (72 << 16);
    SY[i] = (SY[i] + SVY[i] + 400 + (136 << 16)) % (136 << 16);
  }
}

void setup() {
  consts();
  if (!AR) AR = (uint16_t*)PFMem::alloc(NPX * 2);
  if (!AG) AG = (uint16_t*)PFMem::alloc(NPX * 2);
  if (!AB) AB = (uint16_t*)PFMem::alloc(NPX * 2);
  if (!GL) GL = (int32_t*)PFMem::alloc(GW * GH * 4);
  if (!GT) GT = (int32_t*)PFMem::alloc(GW * GH * 4);
  if (!SR) SR = (uint16_t*)PFMem::alloc(GW * GH * 2);
  if (!SG) SG = (uint16_t*)PFMem::alloc(GW * GH * 2);
  if (!SB) SB = (uint16_t*)PFMem::alloc(GW * GH * 2);
  if (SR) memset(SR, 0, GW * GH * 2);
  if (SG) memset(SG, 0, GW * GH * 2);
  if (SB) memset(SB, 0, GW * GH * 2);
  soft = false;
  if (AR) memset(AR, 0, NPX * 2);
  if (AG) memset(AG, 0, NPX * 2);
  if (AB) memset(AB, 0, NPX * 2);
  init = 0;
  acc = 0;
}

static bool ready() { return AR && AG && AB && GL && GT && SR && SG && SB; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lagK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &cellsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &focusK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(lagK, 0, 256);
  const int32_t k2 = knob256(cellsK, 0, 1024);
  k3 = knob256(reachK, -256, 256);
  k4 = knob256(focusK, -256, 256);
  reach = k3 <= 0 ? 128 + ((k3 * 92) >> 8) : 128 + ((k3 * 108) >> 8);
  const int32_t nn = (k2 + 128) >> 8;
  if (!init) {
    init = 1;
    ni = nn;
    reset();
    for (int t = 0; t < WARM; t++) tick();
  } else if (nn != ni) {
    ni = nn;
    for (int k = 0; k < NC; k++) build(k);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// how soft a cell is drawn by its distance from the focal plane
static inline int32_t blur(int32_t z) {
  const int32_t a = z < 0 ? -z : z;
  if (a <= 64) return 0;
  const int32_t b = (a - 64) >> 5;
  return b > 15 ? 15 : b;
}

// one cell: a capsule whose silica edge glows, gold plates inside. A soft cell (SH 1) has nothing
// finer than two LEDs in it, so it is sampled once for every four LEDs, on the half-size layer.
template <int SH>
static void cellT(int32_t cx, int32_t cy, int32_t ca, int32_t sa, int32_t bl, int32_t gain, int32_t ti, int32_t cr, int32_t cg, int32_t cb) {
  constexpr int32_t q = 8 + SH, off = SH ? 128 : 0, one = (1 << q) - 1;
  constexpr int32_t gw = W >> SH, gh = H >> SH;
  const int32_t wq = ((9 + 4 * bl) * 9) >> 2;
  const int32_t ro = R8 + ((wq - 5) << 4);
  const int32_t aca = ca < 0 ? -ca : ca, asa = sa < 0 ? -sa : sa;
  const int32_t ex = ((HL8 * aca) >> 14) + ro, ey = ((HL8 * asa) >> 14) + ro;
  int32_t x0 = (cx - ex - off + one) >> q, x1 = (cx + ex - off) >> q, y0 = (cy - ey - off + one) >> q, y1 = (cy + ey - off) >> q;
  if (x0 < 0) x0 = 0;
  if (x1 > gw - 1) x1 = gw - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > gh - 1) y1 = gh - 1;
  if (x0 > x1 || y0 > y1) return;
  uint16_t* PR = SH ? SR : AR;
  uint16_t* PG = SH ? SG : AG;
  uint16_t* PB = SH ? SB : AB;
  const int32_t chf = CHF[bl];
  const int32_t tr = (TINT[ti * 3] * gain) >> 8, tg = (TINT[ti * 3 + 1] * gain) >> 8, tb = (TINT[ti * 3 + 2] * gain) >> 8;
  const int32_t gr = (cr * gain) >> 8, gg = (cg * gain) >> 8, gb = (cb * gain) >> 8;
  const int32_t br = (2400 * gain) >> 8, bg = (2560 * gain) >> 8, bb = (2880 * gain) >> 8;
  const uint8_t* rimrow = RIM + bl * RW;
  const int32_t lim = HL8 + ro, ro2 = ro * ro, rq = ro << 14;
  const int32_t dx0 = (x0 << q) + off - cx, dx1 = (x1 << q) + off - cx;
  const int32_t st = ca << q, su = sa << q;
  const int32_t lq = lim << 14;
  constexpr int gs = SH ? 6 : 8;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y << q) + off - cy;
    int32_t lo = dx0, hi = dx1;
    const int32_t uc = dy * ca, tc = dy * sa;
    if (asa >= 256) {
      int32_t a = (uc - rq) / sa, b = (uc + rq) / sa;
      if (a > b) {
        const int32_t t = a;
        a = b;
        b = t;
      }
      if (a > lo) lo = a;
      if (b < hi) hi = b;
    }
    if (aca >= 256) {
      int32_t a = (-lq - tc) / ca, b = (lq - tc) / ca;
      if (a > b) {
        const int32_t t = a;
        a = b;
        b = t;
      }
      if (a > lo) lo = a;
      if (b < hi) hi = b;
    }
    int32_t xa = ((cx + lo - off) >> q) - 1, xb = ((cx + hi - off) >> q) + 1;
    if (xa < x0) xa = x0;
    if (xb > x1) xb = x1;
    if (xa > xb) continue;
    const int32_t ex0 = (xa << q) + off - cx;
    int32_t tq = ex0 * ca + tc, uq = uc - ex0 * sa;
    const int32_t row = y * gw, grow = SH ? y * GW : (y >> 1) * GW;
    for (int32_t x = xa; x <= xb; x++, tq += st, uq -= su) {
      if (uq > rq || uq < -rq) continue;
      const int32_t t = tq >> 14;
      const int32_t at = t < 0 ? -t : t;
      if (at > lim) continue;
      const int32_t u = uq >> 14;
      const int32_t au = u < 0 ? -u : u;
      int32_t d;
      if (at <= HL8) {
        d = au;
      } else {
        const int32_t e = at - HL8, dd = e * e + au * au;
        if (dd >= ro2) continue;
        d = SQ[dd >> 12];
      }
      int32_t i = ((d - R8) >> 4) + 64;
      if (i < 0) i = 0;
      const int32_t rim = rimrow[i];
      const int32_t p = row + x;
      int32_t vr, vg, vb;
      if (d < R8) {
        int32_t an = (at * 6241) >> 16, un = (au * 43690) >> 16;
        if (an > 256) an = 256;
        if (un > 256) un = 256;
        const int32_t cc = (((CHA[an] * CHU[un]) >> 8) * chf) >> 8;
        vr = (rim * tr + cc * gr + br) >> 8;
        vg = (rim * tg + cc * gg + bg) >> 8;
        vb = (rim * tb + cc * gb + bb) >> 8;
      } else {
        vr = (rim * tr) >> 8;
        vg = (rim * tg) >> 8;
        vb = (rim * tb) >> 8;
      }
      if (vr > PR[p]) PR[p] = (uint16_t)vr;
      if (vg > PG[p]) PG[p] = (uint16_t)vg;
      if (vb > PB[p]) PB[p] = (uint16_t)vb;
      GL[grow + (SH ? x : x >> 1)] += (rim * gain) >> gs;
    }
  }
}

static void cell(int32_t cx, int32_t cy, int32_t ca, int32_t sa, int32_t bl, int32_t gain, int32_t ti, int32_t cr, int32_t cg, int32_t cb) {
  if (bl >= SOFT) {
    soft = true;
    cellT<1>(cx, cy, ca, sa, bl, gain, ti, cr, cg, cb);
  } else {
    cellT<0>(cx, cy, ca, sa, bl, gain, ti, cr, cg, cb);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  memset(GL, 0, GW * GH * 4);
  const int32_t F = 3 * k4;
  for (int k = 0; k < NC; k++) {
    offsets(k);
    const int32_t a = (CA[k] >> 8) & 65535, ca = cos16(a), sa = sin16(a);
    const int32_t bl = blur(CZ[k] - F);
    const int32_t n = CN[k], cx = CX[k] >> 8, cy = CY[k] >> 8, t0 = (CA[k] >> 14) & 511;
    const int32_t cr = CL[k * 3], cg = CL[k * 3 + 1], cb = CL[k * 3 + 2];
    for (int i = 0; i < n; i++) {
      const int32_t oa = OA[i], op = OP[i];
      const int32_t ti = (t0 + i * 9) & 511;
      if (i == n - 1 && DV[k] > 0) {
        const int32_t h = ((DV[k] - 256) * P8) >> 9, g = 256;
        for (int q = -1; q <= 1; q += 2) {
          const int32_t pp = op + q * h;
          cell(cx + ((oa * ca - pp * sa) >> 14), cy + ((oa * sa + pp * ca) >> 14), ca, sa, bl, g, ti, cr, cg, cb);
        }
      } else {
        cell(cx + ((oa * ca - op * sa) >> 14), cy + ((oa * sa + op * ca) >> 14), ca, sa, bl, 256, ti, cr, cg, cb);
      }
    }
  }
  for (int i = 0; i < NL; i++) {
    if (LF[i] == 0) continue;
    const int32_t a = (LA[i] >> 8) & 65535, ca = cos16(a), sa = sin16(a);
    const int32_t bl = blur(LZ[i] - F);
    const int32_t k = LK[i];
    cell(LX[i] >> 8, LY[i] >> 8, ca, sa, bl, LF[i] >> 1, (LA[i] >> 14) & 511, CL[k * 3], CL[k * 3 + 1], CL[k * 3 + 2]);
  }
  for (int i = 0; i < NS; i++) {
    const int32_t gx = (SX[i] >> 17) - 4, gy = (SY[i] >> 17) - 4;
    if (gx < 0 || gx >= GW || gy < 0 || gy >= GH) continue;
    GL[gy * GW + gx] += SK[i];
  }
  for (int pass = 0; pass < 2; pass++) {
    for (int gy = 0; gy < GH; gy++) {
      const int32_t* g = GL + gy * GW;
      int32_t* t = GT + gy * GW;
      t[0] = ((2 * g[0] + g[1]) * 85) >> 8;
      for (int gx = 1; gx < GW - 1; gx++) t[gx] = ((g[gx - 1] + g[gx] + g[gx + 1]) * 85) >> 8;
      t[GW - 1] = ((g[GW - 2] + 2 * g[GW - 1]) * 85) >> 8;
    }
    for (int gy = 0; gy < GH; gy++) {
      const int r = gy * GW, ru = gy > 0 ? r - GW : r, rd = gy < GH - 1 ? r + GW : r;
      const int32_t *a = GT + ru, *c = GT + r, *d = GT + rd;
      int32_t* g = GL + r;
      for (int gx = 0; gx < GW; gx++) g[gx] = ((a[gx] + c[gx] + d[gx]) * 85) >> 8;
    }
  }
  // the scattered light and the soft cells, each LED between its four nearest grid cells; the
  // frame buffers are cleared here as they are read, ready for the next frame
  static int32_t V[GW], VR[GW], VG[GW], VB[GW];
  static int32_t HR[W], HG[W], HB[W];
  for (int y = 0; y < H; y++) {
    const int gy = y >> 1;
    const int gy2 = (y & 1) ? (gy < GH - 1 ? gy + 1 : gy) : (gy > 0 ? gy - 1 : gy);
    const int32_t *ga = GL + gy * GW, *gb = GL + gy2 * GW;
    for (int gx = 0; gx < GW; gx++) V[gx] = 3 * ga[gx] + gb[gx];
    HR[0] = (((4 * V[0]) >> 4) * 21) >> 8;
    for (int gx = 1; gx < GW; gx++) {
      HR[2 * gx - 1] = (((3 * V[gx - 1] + V[gx]) >> 4) * 21) >> 8;
      HR[2 * gx] = (((3 * V[gx] + V[gx - 1]) >> 4) * 21) >> 8;
    }
    HR[W - 1] = (((4 * V[GW - 1]) >> 4) * 21) >> 8;
    uint16_t *pr = AR + y * W, *pg = AG + y * W, *pb = AB + y * W;
    if (soft) {
      const uint16_t *ra = SR + gy * GW, *rb = SR + gy2 * GW;
      const uint16_t *ia = SG + gy * GW, *ib = SG + gy2 * GW;
      const uint16_t *la = SB + gy * GW, *lb = SB + gy2 * GW;
      for (int gx = 0; gx < GW; gx++) {
        VR[gx] = 3 * ra[gx] + rb[gx];
        VG[gx] = 3 * ia[gx] + ib[gx];
        VB[gx] = 3 * la[gx] + lb[gx];
      }
      HG[0] = HR[0] + ((4 * VG[0]) >> 4);
      HB[0] = HR[0] + ((4 * VB[0]) >> 4);
      const int32_t h0 = HR[0], hl = HR[W - 1];
      HR[0] = h0 + ((4 * VR[0]) >> 4);
      for (int gx = 1; gx < GW; gx++) {
        const int32_t ho = HR[2 * gx - 1], he = HR[2 * gx];
        HR[2 * gx - 1] = ho + ((3 * VR[gx - 1] + VR[gx]) >> 4);
        HG[2 * gx - 1] = ho + ((3 * VG[gx - 1] + VG[gx]) >> 4);
        HB[2 * gx - 1] = ho + ((3 * VB[gx - 1] + VB[gx]) >> 4);
        HR[2 * gx] = he + ((3 * VR[gx] + VR[gx - 1]) >> 4);
        HG[2 * gx] = he + ((3 * VG[gx] + VG[gx - 1]) >> 4);
        HB[2 * gx] = he + ((3 * VB[gx] + VB[gx - 1]) >> 4);
      }
      HR[W - 1] = hl + ((4 * VR[GW - 1]) >> 4);
      HG[W - 1] = hl + ((4 * VG[GW - 1]) >> 4);
      HB[W - 1] = hl + ((4 * VB[GW - 1]) >> 4);
      for (int x = 0; x < W; x++) {
        const int32_t r = pr[x] + HR[x], g = pg[x] + HG[x], b = pb[x] + HB[x];
        pr[x] = 0;
        pg[x] = 0;
        pb[x] = 0;
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
      }
    } else {
      for (int x = 0; x < W; x++) {
        const int32_t h = HR[x];
        const int32_t r = pr[x] + h, g = pg[x] + h, b = pb[x] + h;
        pr[x] = 0;
        pg[x] = 0;
        pb[x] = 0;
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
      }
    }
  }
  if (soft) {
    memset(SR, 0, GW * GH * 2);
    memset(SG, 0, GW * GH * 2);
    memset(SB, 0, GW * GH * 2);
    soft = false;
  }
  PFCanvas::present();
}

}  // namespace Bacillaria
