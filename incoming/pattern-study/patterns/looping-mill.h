// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Looping Mill
// Author:  patternflow-lab
// Lineage: original, pattern round 554; the looping (Belgian) rod mill, constant volume flow through tandem stands, area times speed the same at every stand
// Twin:    incoming/pattern-study/patterns/looping-mill.js (the JavaScript is the source of truth)
//
// The device's copy of Looping Mill, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A tick of the mill finds which stands each
// billet is in, sets every stand's speed and moves every loop's slack: a few
// dozen adds and multiplies. A frame walks the bar a dot every 0.6 LED or
// more, about 520 dots with five stands and 1050 with seven at the heaviest
// draft, each lighting nine LEDs on average from a 512-step profile with one
// divide; a dot on the broad face of a strip lights only its top row, and one
// dot in four adds its light to a 32 x 64 floor grid. A dot more than four
// LEDs off the panel is skipped. Then one pass over the panel mixes the floor
// light and the steel. No libm call runs after setup(), nothing is allocated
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

namespace LoopingMill {
const char* NAME = "Looping Mill";
const char* const KNOB_LABELS[4] = {"Section", "Stands", "Draft", "Surge"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int WARM = 1500;
constexpr int NSM = 7;
constexpr int NPC = 3 * NSM + 1;
constexpr int NB = 3;
constexpr int32_t YT = 40, YB = 88, YS = 64;
constexpr int32_t XL = 8, XR = 56;
constexpr int32_t YIN = -14, YOUT = 142;
constexpr int32_t A0 = 4096;
constexpr int32_t QB = 218453;
constexpr int32_t VB = 360 << 20;
constexpr int GW = 32, GH = 64;

// knobs, opening where the Lab opens them
float sectionK = 0.0f;
float standsK = 2.0f;
float draftK = 0.0f;
float surgeK = 0.06f;

static int32_t SIN[1024];
static int32_t PROF[512];
static int32_t RAD[257];
static uint8_t PAL[256 * 3];
static int32_t TI[256];
static int32_t GK[49], GKO[49], GKW[49];
static int NGK = 0;
static int32_t FPAL[256];
static uint8_t NOISE[1024];
static int32_t RAW[1024], SMO[1024];

static int32_t PLATE[32];
static uint8_t* CORE = nullptr;
static uint8_t* HEAT = nullptr;
static uint16_t* REFL = nullptr;
static int32_t* GL = nullptr;
static int32_t HU[3 * W];

static int init = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, ga = 256, n = 0, akey = -1;
static int32_t AR[NSM + 1], CF[NSM], QS[NSM + 1];
static uint32_t PH1[NSM], PH2[NSM], LSW[NSM], LPH[NSM];
static int32_t LS[NSM], LMAX[NSM];
static int32_t PK[NPC], PX[NPC], PY[NPC], PD[NPC], PL[NPC], PA[NPC], PS[NPC + 1], PJ[NPC], np = 0;
static int32_t SST[NSM];
static int32_t BON[NB], BR[NB], BV[NB], BT[NB], BS[NB], BC1[NB], BC2[NB], BK[NB], BM[NB], IMP[NSM], LF[NSM], LL[NSM], LOWN[NSM], BID[NB], ser = 0;
static int32_t gap = 0, door = 0, R0 = 0, A1 = 0;
static int32_t LE[NSM], LA[NSM], LB[NSM], LW[NSM], LK[NSM], LC[NSM], LIE[NSM], LIC[NSM];
static int32_t ENG[NB], OLD[NSM];
static int32_t PXo = 0, PYo = 0, SF = 256, SG = 256;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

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

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int q = 0; q < 512; q++) PROF[q] = q < 256 ? 255 - ((q * q) >> 9) : q < 400 ? 127 - (((q - 256) * 227) >> 8) : 0;
  for (int i = 0; i <= 256; i++) RAD[i] = 154 + ((256 * isqrt(i << 8)) >> 8);
  {
    static const int32_t K[7][4] = {{0, 70, 4, 0}, {55, 150, 18, 0}, {91, 215, 52, 2}, {128, 255, 102, 12}, {164, 255, 150, 36}, {201, 255, 196, 84}, {255, 255, 236, 170}};
    for (int i = 0; i < 256; i++) {
      int k = 0;
      while (k < 5 && i > K[k + 1][0]) k++;
      const int32_t t = ((i - K[k][0]) * 256) / (K[k + 1][0] - K[k][0]);
      for (int c = 0; c < 3; c++) PAL[i * 3 + c] = (uint8_t)(K[k][c + 1] + (((K[k + 1][c + 1] - K[k][c + 1]) * clampi(t, 0, 256)) >> 8));
    }
  }
  for (int i = 0; i < 256; i++) TI[i] = (i * i) >> 10;
  NGK = 0;
  for (int dy = -3; dy <= 3; dy++)
    for (int dx = -3; dx <= 3; dx++) {
      const int32_t d = dx * dx + dy * dy;
      GK[(dy + 3) * 7 + dx + 3] = d > 10 ? 0 : (256 * (11 - d) * (11 - d)) / 121;
      if (d <= 10) {
        GKO[NGK] = dy * GW + dx;
        GKW[NGK] = GK[(dy + 3) * 7 + dx + 3];
        NGK++;
      }
    }
  for (int i = 0; i < 256; i++) FPAL[i] = clampi(4 + ((i * 230) >> 8), 0, 255) | (clampi(4 + ((i * 96) >> 8), 0, 255) << 8) | (clampi(6 + ((i * 34) >> 8), 0, 255) << 16);
}

// the random tables, drawn in the order the JavaScript draws them
static void tables() {
  int32_t v = 0;
  for (int i = 0; i < 1024; i++) {
    v += (int32_t)(rnd32() >> 24) - 128;
    v -= v >> 4;
    RAW[i] = v;
  }
  int32_t lo = 1 << 30, hi = -(1 << 30);
  for (int i = 0; i < 1024; i++) {
    SMO[i] = (RAW[(i + 1022) & 1023] + 2 * RAW[(i + 1023) & 1023] + 3 * RAW[i] + 2 * RAW[(i + 1) & 1023] + RAW[(i + 2) & 1023]) >> 3;
    if (SMO[i] < lo) lo = SMO[i];
    if (SMO[i] > hi) hi = SMO[i];
  }
  for (int i = 0; i < 1024; i++) NOISE[i] = (uint8_t)(((SMO[i] - lo) * 255) / (hi - lo + 1));
  for (int i = 0; i < 32; i++) PLATE[i] = 150 + (int32_t)(rnd32() >> 26);
}

static void layout() {
  const int32_t sp = ((XR - XL) << 8) / (n - 1);
  const int32_t r0 = sp >> 1;
  const int32_t a1 = ((r0 - 256) * 3) >> 2;
  A1 = a1 < 1280 ? a1 : 1280;
  for (int j = 0; j < n - 1; j++) {
    LMAX[j] = (((54 << 8) - r0 + ((201 * A1) >> 8)) * 462) >> 8;
    LS[j] = 0;
    LOWN[j] = 0;
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      int32_t f = PLATE[(((y + 6) >> 4) * 4 + (x >> 4)) & 31];
      if ((x & 15) == 0 || ((y + 6) & 15) == 0) f = 60;
      else if (((x + y) & 3) == 0 && ((x - y) & 7) == 0) f += 30;
      REFL[y * W + x] = (uint16_t)f;
    }
  const int32_t hw = (sp >> 9) - 1 > 3 ? 3 : (sp >> 9) - 1;
  for (int j = 0; j < n; j++) {
    const int32_t xc = ((XL << 8) + j * sp + 128) >> 8;
    for (int y = YS - 4; y <= YS + 4; y++)
      for (int x = xc - hw - 1; x <= xc + hw + 1; x++) {
        if (x < 0 || x >= W) continue;
        const bool post = x == xc - hw - 1 || x == xc + hw + 1;
        const bool roll = !post && y >= YS - 2 && y <= YS + 2;
        if (!post && !roll) continue;
        REFL[y * W + x] = post ? 230 : (y == YS - 2 || y == YS + 2) ? 620 : 300;
      }
  }
}

static int pcount = 0;
static void add(int32_t k, int32_t x, int32_t y, int32_t d, int32_t l, int32_t a, int32_t j) {
  PK[pcount] = k;
  PX[pcount] = x;
  PY[pcount] = y;
  PD[pcount] = d;
  PL[pcount] = l;
  PA[pcount] = a;
  PJ[pcount] = j;
  pcount++;
}

static void path() {
  const int32_t sp = ((XR - XL) << 8) / (n - 1);
  const int32_t r0 = sp >> 1;
  const int32_t C = (r0 * 804) >> 8;
  pcount = 0;
  add(0, XL << 8, YIN * 256, 1, (YT - YIN) << 8, AR[0], -1);
  for (int j = 0; j < n; j++) {
    const int32_t x = (XL << 8) + j * sp;
    const bool down = (j & 1) == 0;
    add(0, x, (down ? YT : YB) << 8, down ? 1 : -1, (YS - YT) << 8, AR[j], -1);
    add(0, x, YS << 8, down ? 1 : -1, (YB - YS) << 8, AR[j + 1], -1);
    if (j < n - 1) add(1, x, (down ? YB : YT) << 8, down ? 1 : -1, C + (LS[j] >> 8), AR[j + 1], j);
    else add(0, x, (down ? YB : YT) << 8, down ? 1 : -1, down ? (YOUT - YB) << 8 : (YT - YIN) << 8, AR[j + 1], -1);
  }
  np = pcount;
  PS[0] = 0;
  for (int i = 0; i < np; i++) PS[i + 1] = PS[i] + PA[i] * PL[i];
  for (int j = 0; j < n; j++) SST[j] = PS[2 + 3 * j];
}

static bool areas() {
  const int32_t key = k3 * 8 + n;
  if (key == akey) return false;
  akey = key;
  const int32_t keep = 65536 - 15729 - ((k3 * 10500) >> 8);
  AR[0] = A0;
  for (int j = 0; j < n; j++) AR[j + 1] = (AR[j] * keep) >> 16;
  return true;
}

static void spawn() {
  for (int b = 0; b < NB; b++) {
    if (BON[b]) continue;
    BON[b] = 1;
    BID[b] = ++ser;
    BM[b] = 0;
    BV[b] = VB - rndi(180) * 1048576;
    BR[b] = BV[b];
    BT[b] = 185 + rndi(60);
    BS[b] = 192 + rndi(115);
    BC1[b] = BV[b] / 3 + (int32_t)(rnd32() >> 10);
    BC2[b] = (BV[b] * 2) / 3 + (int32_t)(rnd32() >> 10);
    door = 150;
    return;
  }
}

static void reset() {
  for (int b = 0; b < NB; b++) {
    BON[b] = 0;
    BM[b] = 0;
  }
  for (int j = 0; j < NSM; j++) {
    IMP[j] = 0;
    CF[j] = 0;
  }
  gap = 0;
  layout();
  areas();
  path();
  spawn();
}

static void tick() {
  if (areas()) {
    for (int j = 0; j < n; j++) OLD[j] = SST[j];
    path();
    for (int b = 0; b < NB; b++)
      if (BON[b]) {
        const int k = BK[b] < n ? BK[b] : n - 1;
        BR[b] += OLD[k] - SST[k];
      }
  }
  path();
  const int32_t sl = 271, kp = 556;
  for (int b = 0; b < NB; b++) {
    ENG[b] = 0;
    if (!BON[b]) continue;
    const int32_t lo = -BR[b], hi = BV[b] - BR[b];
    int32_t m = 0, k = -1;
    for (int j = 0; j < n; j++)
      if (SST[j] >= lo && SST[j] <= hi) {
        m |= 1 << j;
        if (k < 0) k = j;
      }
    if (k < 0) k = hi < SST[0] ? 0 : n;
    const int32_t fresh = m & ~BM[b];
    for (int j = 0; j < n; j++)
      if ((fresh >> j) & 1) IMP[j] = -((6500 * ga) >> 8);
    BM[b] = m;
    ENG[b] = m;
    BK[b] = k;
  }
  for (int j = 0; j < n; j++) {
    PH1[j] += 3600000u + (uint32_t)j * 397000u;
    PH2[j] += 1430000u + (uint32_t)j * 151000u;
    IMP[j] -= IMP[j] >> 7;
    int32_t d = ((((sinq((int32_t)(PH1[j] >> 22)) * 2600 + sinq((int32_t)(PH2[j] >> 22)) * 2200) >> 14) * ga) >> 8) + IMP[j];
    for (int b = 0; b < NB; b++) {
      if (!((ENG[b] >> j) & 1)) continue;
      const int32_t m = BR[b] + SST[j];
      const int32_t c1 = m - BC1[b], c2 = m - BC2[b];
      if ((c1 > -(3 << 20) && c1 < (3 << 20)) || (c2 > -(3 << 20) && c2 < (3 << 20))) d -= (5000 * ga) >> 8;
    }
    QS[j] = QB + (((QB >> 4) * (d + CF[j])) >> 12);
  }
  QS[n] = (QB * 3) >> 1;
  for (int b = 0; b < NB; b++) {
    if (!BON[b]) continue;
    const int32_t head = BV[b] - BR[b];
    int32_t gv = 1 << 30;
    for (int a = 0; a < NB; a++)
      if (a != b && BON[a] && BR[a] < BR[b] && -BR[a] - head < gv) gv = -BR[a] - head;
    if (gv < (8 << 20)) {
      const int f = BM[b] ? 31 - __builtin_clz((uint32_t)BM[b]) : BK[b];
      const int32_t q = QS[f] - (((8 << 20) - gv) >> 4);
      QS[f] = q < (QB >> 1) ? (QB >> 1) : q;
    }
  }
  for (int j = n - 2; j >= 0; j--) {
    int own = 0;
    for (int b = 0; b < NB; b++)
      if (BON[b] && ((ENG[b] >> j) & 3) == 3) own = 1;
    if (!own) continue;
    const int32_t dq = (((LMAX[j] << 8) - LS[j]) >> 8) * AR[j + 1];
    if (QS[j] - QS[j + 1] > dq) QS[j] = QS[j + 1] + dq;
  }
  for (int j = 0; j < n - 1; j++) {
    int owner = -1;
    for (int b = 0; b < NB; b++)
      if (BON[b] && ((ENG[b] >> j) & 3) == 3) owner = b;
    int32_t target = 0;
    if (owner >= 0) {
      if (LOWN[j] != BID[owner]) {
        LOWN[j] = BID[owner];
        LF[j] = 250 + (((rndi(300) - 150) * (ga < 256 ? ga : 256)) >> 8);
        LL[j] = rndi(4097) - 2048;
      }
      const int32_t l0 = LS[j] >> 8;
      LS[j] += ((QS[j] - QS[j + 1]) * 256) / AR[j + 1];
      LS[j] = clampi(LS[j], 0, LMAX[j] << 8);
      const int32_t dv = AR[j + 1] * ((LS[j] >> 8) - l0);
      if (dv)
        for (int b = 0; b < NB; b++)
          if (BON[b] && BK[b] > j) BR[b] -= dv;
      const int32_t lb = (154 * ga) >> 8;
      const int32_t lf = (LF[j] * (256 + ((sinq((int32_t)(LPH[j] >> 22)) * (lb < 230 ? lb : 230)) >> 14))) >> 8;
      int32_t want = 512 + ((((sl * ((LMAX[j] * 218) >> 8)) >> 9) * lf) >> 8);
      if (want > LMAX[j] - 256) want = LMAX[j] - 256;
      const int32_t err = (LS[j] >> 8) - want;
      target = ((kp * err) >> 8) + ((err * (err < 0 ? -err : err)) >> 12);
      target = clampi(target, -30000, 30000);
    } else {
      const int i = 3 * j + 3;
      const int32_t lo = PS[i], hi = PS[i + 1];
      int empty = 1;
      for (int b = 0; b < NB; b++)
        if (BON[b] && -BR[b] < hi && BV[b] - BR[b] > lo) empty = 0;
      if (empty && LS[j]) {
        const int32_t dv = PA[i] * (LS[j] >> 8);
        for (int b = 0; b < NB; b++)
          if (BON[b] && -BR[b] >= hi) BR[b] += dv;
        LS[j] = 0;
      }
    }
    CF[j + 1] += (target - CF[j + 1]) >> 6;
    LSW[j] += 10226000u + (uint32_t)j * 1700000u;
    LPH[j] += 2050000u + (uint32_t)j * 250000u;
  }
  for (int b = 0; b < NB; b++) {
    if (!BON[b]) continue;
    BR[b] -= QS[BK[b]];
    if (-BR[b] > PS[np]) BON[b] = 0;
  }
  int last = -1;
  for (int b = 0; b < NB; b++)
    if (BON[b] && (last < 0 || BR[b] > BR[last])) last = b;
  if (last < 0 || -BR[last] > 0) {
    if (gap == 0) gap = 60 + rndi(150);
    else if (--gap == 0) spawn();
  }
  if (door > 0) door--;
}

void setup() {
  consts();
  if (!CORE) CORE = (uint8_t*)PFMem::alloc(NPX);
  if (!HEAT) HEAT = (uint8_t*)PFMem::alloc(NPX);
  if (!REFL) REFL = (uint16_t*)PFMem::alloc(NPX * 2);
  if (!GL) GL = (int32_t*)PFMem::alloc(GW * GH * 4);
  init = 0;
  acc = 0;
  akey = -1;
}

static bool ready() { return CORE && HEAT && REFL && GL; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sectionK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &standsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &draftK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &surgeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(sectionK, -256, 256);
  k2 = knob256(standsK, 0, 1024);
  k3 = knob256(draftK, -256, 256);
  k4 = knob256(surgeK, -256, 256);
  ga = k4 <= 15 ? 26 + (k4 + 256) * 230 / 271 : 256 + (k4 - 15) * 384 / 241;
  const int32_t nn = 3 + ((k2 + 128) >> 8);
  if (!init) {
    init = 1;
    tables();
    for (int j = 0; j < NSM; j++) {
      PH1[j] = rnd32();
      PH2[j] = rnd32();
      LSW[j] = rnd32();
      LPH[j] = rnd32();
    }
    n = nn;
    reset();
    for (int t = 0; t < WARM; t++) tick();
  } else if (nn != n) {
    n = nn;
    akey = -1;
    reset();
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static void shapes() {
  const int32_t sp = ((XR - XL) << 8) / (n - 1);
  const int32_t r0 = sp >> 1;
  const int32_t C = (r0 * 804) >> 8;
  R0 = r0;
  for (int j = 0; j < n - 1; j++) {
    const int32_t l = LS[j] >> 8;
    const int32_t wa = (l * 46) >> 8;
    const int32_t a = r0 + (wa < A1 ? wa : A1), b = r0 + (l >> 2);
    const int32_t arc = (804 * (a + b)) >> 9;
    LA[j] = a;
    LB[j] = b;
    LC[j] = arc;
    LE[j] = (C + l - arc) >> 1;
    if (LE[j] < 0) LE[j] = 0;
    const int32_t sw = (l / 10 * ga) >> 8;
    int32_t w = (sinq((int32_t)(LSW[j] >> 22)) * (sw < 512 ? sw : 512)) >> 14;
    w += (((LL[j] * ga) >> 8) * (l < 4096 ? l : 4096)) >> 12;
    const int32_t xc = (XL << 8) + j * sp + r0;
    int32_t wlo = (2 << 8) - (xc - a), whi = (61 << 8) - (xc + a);
    const int32_t D = LE[j] + b;
    if (j >= 2) {
      const int32_t D2 = LE[j - 2] + LB[j - 2], dm = D < D2 ? D : D2;
      const int32_t X = (XL << 8) + (j - 2) * sp + r0 + LA[j - 2] + ((LK[j - 2] * dm) >> 8) + 768 - (xc - a);
      const int32_t e2 = (X * D) / dm;
      if (e2 > wlo) wlo = e2;
    }
    if (j == 1) {
      const int32_t e2 = (XL << 8) + 768 - (xc - a);
      if (e2 > wlo) wlo = e2;
    }
    if (j == n - 3) {
      const int32_t e2 = (XL << 8) + (n - 1) * sp - 640 - (xc + a);
      if (e2 < whi) whi = e2;
    }
    LW[j] = wlo > whi ? (wlo + whi) >> 1 : w < wlo ? wlo : w > whi ? whi : w;
    LK[j] = (LW[j] * 256) / D;
    LIE[j] = LE[j] > 0 ? 65536 / LE[j] : 0;
    LIC[j] = (512 << 14) / arc;
  }
}

static void point(int i, int32_t u) {
  if (PK[i] == 0) {
    PXo = PX[i];
    PYo = PY[i] + PD[i] * u;
    return;
  }
  const int j = PJ[i];
  const int32_t sg = PD[i];
  const int32_t x0 = PX[i], y0 = PY[i];
  const int32_t e = LE[j], a = LA[j], b = LB[j], k = LK[j], C = LC[j];
  const int32_t r0 = R0;
  const int32_t xc = x0 + r0;
  if (u < e) {
    const int32_t f = (u * LIE[j]) >> 8;
    const int32_t g = (f * f * (768 - 2 * f)) >> 16;
    PXo = x0 + (((r0 - a) * g) >> 8) + ((k * u) >> 8);
    PYo = y0 + sg * u;
  } else if (u < e + C) {
    const int32_t t = ((u - e) * LIC[j]) >> 14;
    const int32_t dep = e + ((b * sinq(t)) >> 14);
    PXo = xc - ((a * cosq(t)) >> 14) + ((k * dep) >> 8);
    PYo = y0 + sg * dep;
  } else {
    const int32_t v = clampi(u - e - C, 0, e);
    const int32_t f = 256 - ((v * LIE[j]) >> 8);
    const int32_t g = (f * f * (768 - 2 * f)) >> 16;
    PXo = x0 + 2 * r0 + (((a - r0) * g) >> 8) + ((k * (e - v)) >> 8);
    PYo = y0 + sg * (e - v);
  }
}

static void dot(int32_t x, int32_t y, int32_t r, int32_t br, int32_t ht, bool glow, bool core) {
  if (r < 150) r = 150;
  const int32_t r2 = (r * r) >> 8, lim = r2 + ((r2 * 9) >> 4);
  const int32_t inv = (1 << 24) / r2;
  const int32_t reach = (r * 320) >> 8;
  int32_t x0 = (x - reach + 128) >> 8, x1 = (x + reach - 128) >> 8, y0 = (y - reach + 128) >> 8, y1 = (y + reach - 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  if (!core) y1 = y0 - 1;
  for (int32_t py = y0; py <= y1; py++) {
    const int32_t dy = (py << 8) + 128 - y;
    const int32_t dy2 = (dy * dy) >> 8;
    if (dy2 >= lim) continue;
    const int32_t row = py * W;
    for (int32_t px = x0; px <= x1; px++) {
      const int32_t dx = (px << 8) + 128 - x;
      const int32_t d2 = ((dx * dx) >> 8) + dy2;
      if (d2 >= lim) continue;
      const int32_t q = (d2 * inv) >> 16;
      const int32_t v = (PROF[q] * br) >> 8;
      if (v > CORE[row + px]) {
        CORE[row + px] = (uint8_t)v;
        HEAT[row + px] = (uint8_t)ht;
      }
    }
  }
  if (glow) {
    const int32_t gx = x >> 9, gy = y >> 9;
    const int32_t g = (TI[ht] * br * 33) >> 10;
    if (gx >= 3 && gx < GW - 3 && gy >= 3 && gy < GH - 3) {
      int32_t* base = GL + gy * GW + gx;
      for (int t = 0; t < NGK; t++) base[GKO[t]] += (g * GKW[t]) >> 8;
    } else {
      for (int dy = -3; dy <= 3; dy++) {
        const int32_t yy = gy + dy;
        if (yy < 0 || yy >= GH) continue;
        for (int dx = -3; dx <= 3; dx++) {
          const int32_t xx = gx + dx;
          if (xx < 0 || xx >= GW) continue;
          GL[yy * GW + xx] += (g * GK[(dy + 3) * 7 + dx + 3]) >> 8;
        }
      }
    }
  }
}

static void section(int32_t kk1, int32_t j, int32_t m) {
  if (j == 0) {
    SF = 256 + ((kk1 * 90) >> 8);
    SG = 256;
    return;
  }
  const int32_t ov = j == 0 ? 256 : (j & 1) ? 350 : 200, og = j == 0 ? 256 : (j & 1) ? 205 : 256;
  const int32_t c = cosq((m >> 14) & 1023);
  int32_t ac = c < 0 ? -c : c;
  ac = ac > 10923 ? 16384 : (ac * 3) >> 1;
  const int32_t ff = 50 + ((ac * 370) >> 14), fg = 255 - ((ac * 80) >> 14);
  if (kk1 <= 0) {
    const int32_t t = kk1 + 256;
    SF = 210 + (((ov - 210) * t) >> 8);
    SG = 340 + (((og - 340) * t) >> 8);
  } else {
    SF = ov + (((ff - ov) * kk1) >> 8);
    SG = og + (((fg - og) * kk1) >> 8);
  }
}

// one grid row of floor light spread across the panel's width
static void hrow(int k, int o) {
  const int gr = k * GW;
  int32_t left = GL[gr], cur = GL[gr];
  for (int gx = 0; gx < GW; gx++) {
    const int32_t right = gx + 1 < GW ? GL[gr + gx + 1] : cur;
    HU[o + 2 * gx] = 3 * cur + left;
    HU[o + 2 * gx + 1] = 3 * cur + right;
    left = cur;
    cur = right;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  path();
  shapes();
  memset(CORE, 0, NPX);
  memset(GL, 0, GW * GH * 4);
  const int32_t CR = k1 <= 0 ? 1792 + ((k1 * 1024) >> 8) : 1792 + ((k1 * 3328) >> 8);
  const int32_t TS = ((((XR - XL) << 8) / (n - 1) + (24 << 8)) << 8) / (36 << 8);
  for (int b = 0; b < NB; b++) {
    if (!BON[b]) continue;
    const int32_t R = BR[b], V = BV[b];
    const int32_t rdk = (20 << 16) / (V >> 12);
    const int32_t lo = -R, hi = V - R;
    for (int i = 0; i < np; i++) {
      const int32_t S0 = PS[i], S1 = PS[i + 1];
      if (S1 <= lo || S0 >= hi) continue;
      const int32_t A = PA[i];
      const int32_t ua = lo > S0 ? (lo - S0) / A : 0;
      const int32_t ub = hi < S1 ? (hi - S0) / A : PL[i];
      const int32_t j = i == 0 ? -1 : (i - 1) / 3 + ((i - 1) % 3 == 0 ? -1 : 0);
      const int32_t pass = j + 1;
      const int32_t rad = (((RAD[A >> 4] * BS[b]) >> 8) * TS) >> 8;
      const int32_t cool = ((pass * CR) >> 8) + ((4096 - A) >> 8);
      const int32_t step = clampi((rad * 230) >> 8, 154, 256);
      int32_t u = ((ua + step - 1) / step) * step;
      for (; u <= ub; u += step) {
        point(i, u);
        if (PYo < -(4 << 8) || PYo > ((H + 4) << 8)) continue;
        const int32_t m = R + S0 + A * u;
        const int32_t nz = m >> 21;
        const int32_t sc = NOISE[nz & 1023] + (((NOISE[(nz + 1) & 1023] - NOISE[nz & 1023]) * ((m >> 13) & 255)) >> 8);
        int32_t br = 150 + ((sc * 105) >> 8);
        int32_t ht = BT[b] - cool - ((((V - m) >> 12) * rdk) >> 16);
        if (sc < 80) {
          br -= ((80 - sc) * 5) >> 2;
          ht -= (80 - sc) >> 2;
        }
        const int32_t c1 = m - BC1[b], c2 = m - BC2[b];
        const int32_t a1 = c1 < 0 ? -c1 : c1, a2 = c2 < 0 ? -c2 : c2;
        const int32_t cb = a1 < a2 ? a1 : a2;
        if (cb < (3 << 20)) ht -= 26 - ((cb >> 17) * 26) / 24;
        const int32_t tail = m, head = V - m;
        const int32_t end = tail < head ? tail : head;
        int32_t rr = rad;
        if (end < (3 << 20)) {
          const int32_t f = end >> 12;
          ht -= (768 - f) >> 4;
          rr = (rr * (192 + (f >> 4))) >> 8;
        }
        section(k1, pass, m);
        rr = (rr * SF) >> 8;
        br = (br * SG) >> 8;
        const int32_t k = rr / step;
        dot(PXo, PYo, rr, clampi(br, 0, 255), clampi(ht, 0, 255), u / 1024 != (u - step) / 1024, k <= 1 || (u / step) % k == 0);
      }
    }
  }
  {
    const int32_t g = 900 + door * 18;
    const int32_t gx = XL >> 1;
    for (int dy = 0; dy <= 3; dy++)
      for (int dx = -3; dx <= 3; dx++) {
        const int32_t xx = gx + dx;
        if (xx < 0 || xx >= GW) continue;
        GL[dy * GW + xx] += (g * GK[(dy + 3) * 7 + dx + 3]) >> 8;
      }
  }
  int ra = 0, rb = W, rc = 2 * W;
  hrow(0, ra);
  hrow(0, rb);
  hrow(1, rc);
  for (int y = 0; y < H; y++) {
    const int k = y >> 1;
    if (y > 1 && (y & 1) == 0) {
      const int t = ra;
      ra = rb;
      rb = rc;
      rc = t;
      hrow(k + 1 < GH ? k + 1 : k, rc);
    }
    const int o2 = (y & 1) ? rc : ra;
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = row + x;
      const int32_t rf = REFL[p];
      int32_t q = ((3 * HU[rb + x] + HU[o2 + x]) * rf) >> 14;
      if (q > 255) q = 255;
      const int32_t fl = FPAL[q];
      int32_t r = fl & 255, gg = (fl >> 8) & 255, bb = fl >> 16;
      const int32_t c = rf >= 300 ? 0 : CORE[p];
      if (c) {
        const int h = HEAT[p] * 3;
        r += (PAL[h] * c) >> 8;
        gg += (PAL[h + 1] * c) >> 8;
        bb += (PAL[h + 2] * c) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(gg > 255 ? 255 : gg), (uint8_t)(bb > 255 ? 255 : bb));
    }
  }
  PFCanvas::present();
}

}  // namespace LoopingMill
