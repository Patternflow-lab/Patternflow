// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hand to Hand
// Author:  patternflow-lab
// Lineage: original, pattern round 588
// Twin:    incoming/pattern-study/patterns/hand-to-hand.js (the JavaScript is the source of truth)
//
// The device's copy of Hand to Hand, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds half a sine of 4096 steps, the
// falloff of a neighbour's flame by squared distance (501 steps), the falloff
// of your own flame on your face and coat (257), the halo (1025), square roots
// for the shoulders and heads (257), the soft knee on light from many flames
// and the soft knee to the panel (1024 each). It takes R, G and B as 16-bit
// buffers and a byte per LED for who drew it from PFMem, 56 KB. The first
// update runs 2400 ticks, forty seconds of the vigil, before the first frame.
// A tick, 60 a second, rebuilds six people's neighbour lists from the 64
// people either side of them in depth order, eases 192 people toward their
// places, moves at most three gusts and two walkers, and steps each taper. A
// frame works out each flame's flicker and the light each person gets from
// six neighbours, sorts the people near to far (they are nearly sorted from
// the frame before), and draws them a column at a time. Each column keeps the
// top row taken so far, so a person behind stops where a nearer one begins
// and each LED is written about once. Inside a column only the rows within
// half a metre of the person's own flame read the falloff table; the rest of
// the run is one colour. The far wall fills what nobody covers, and each lit
// flame adds a halo and a core inside its own box, tested against who drew
// each LED so a flame behind someone stays hidden. The board estimate is 7.3
// ms at the opening and 10.4 ms at the heaviest of eleven settings, Candles at
// 4, where 192 flames burn. Statics are 28.4 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace HandToHand {
const char* NAME = "Hand to Hand";
const char* const KNOB_LABELS[4] = {"Gather", "Candles", "Draft", "Cup"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t TICK = 16667;
constexpr int NP = 192;
constexpr int32_t HOLD[5] = {24, 48, 96, 144, 192};
constexpr int WARM = 2400;
constexpr int NB = 6;
constexpr int32_t REACH2 = 500;
constexpr int NG = 3;
constexpr int32_t LEAN = 30, TOUCH = 50, BACK = 24;
constexpr int32_t F = 80, CAMH = 1536, H0 = -6144;
constexpr int32_t OQ = 256;
constexpr int32_t HQ = 1024;

constexpr uint8_t COATS[8][3] = {
    {80, 44, 40}, {44, 52, 80}, {60, 68, 48}, {112, 88, 64}, {56, 56, 60}, {80, 52, 76}, {40, 72, 76}, {140, 124, 104},
};
constexpr uint8_t HAIR[5][3] = {{30, 22, 18}, {52, 36, 26}, {90, 80, 72}, {104, 48, 30}, {22, 22, 26}};
constexpr uint8_t SKIN[4][3] = {{236, 176, 136}, {210, 148, 108}, {160, 108, 76}, {118, 78, 56}};

// knobs, opening where the Lab opens them
float gatherK = 0.0f;
float candlesK = 2.0f;
float draftK = 0.0f;
float cupK = 0.06f;

static int16_t SN[2048];  // the first half of a sine of 4096 steps; the second half is the first negated
static int16_t LF[REACH2 + 1];
static int16_t OWN[OQ + 1];
static uint16_t HALO[HQ + 1];
static int16_t SQ[257];
static uint8_t LK[1024];
static uint8_t TM[1024];

static uint16_t* R = nullptr;  // the frame's red, from PFMem
static uint16_t* G = nullptr;  // green, from PFMem
static uint16_t* B = nullptr;  // blue, from PFMem
static uint8_t* OW = nullptr;  // the depth rank of whoever stands at each LED, 255 for the hall, from PFMem

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t gv = 0, hg = 9999, ni = 2, dv = 0, cv = 15, nh = 96;
// where each person stands in the pews, the loose crowd and the rings, and which way they face
static int16_t AX[NP], AZ[NP], BX[NP], BZ[NP], BFX[NP], BFZ[NP], CX[NP], CZ[NP], CFX[NP], CFZ[NP];
static int16_t HX[NP], HZ[NP], HFX[NP], HFZ[NP], FX[NP], FZ[NP], PX[NP], PZ[NP], OX[NP], OZ[NP];
static uint8_t RK[NP], ST[NP], TG[NP], CU[NP], COAT[NP], HAIRC[NP], SKC[NP], ORD[NP], TH[NP];
static int16_t FL[NP], CT[NP], TO[NP], BT[NP], RT[NP], SV[NP], KV[NP], WB[NP], LP[NP], AMP[NP];
static uint16_t SP[NP], KP[NP], WP[NP];
static int16_t WV[NP];
static int16_t NBR[NP * NB];
static int32_t nbc = 0;
static int32_t GX[NG], GZ[NG], GR[NG], GS[NG], gt = 300;
static int32_t mx = 0, mt = 0, lit = 0, amb = 0;
static int32_t MV[2] = {-1, -1}, MP[2] = {0, 0}, MD[2] = {0, 0};
static int32_t BD[NB];
static int32_t FP0 = 0, FP1 = 0;
static int32_t CTOP[W];
static uint16_t BG[H * 3];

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
static inline int32_t sinI(int32_t i) {
  const int32_t s = SN[i & 2047];
  return (i & 2048) ? -s : s;
}
static inline int32_t sinF(int32_t a) { return sinI(a >> 4); }
static inline int32_t cosF(int32_t a) { return sinI((a >> 4) + 1024); }
static inline int32_t halfw(int32_t z) { return (z * 2) / 5; }

static void tables() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
  }
  for (int32_t q = 0; q <= REACH2; q++) LF[q] = (int16_t)((260 * 30 * (REACH2 - q)) / ((30 + q) * REACH2));
  for (int32_t q = 0; q <= OQ; q++) OWN[q] = (int16_t)((1100 * 24 * (OQ - q)) / ((24 + q) * OQ));
  for (int32_t q = 0; q <= HQ; q++) {
    const int64_t w = HQ - q;
    HALO[q] = (uint16_t)((256LL * 48 * w * w) / ((int64_t)(48 + q) * HQ * HQ));
  }
  for (int32_t v = 0, r = 0; v <= 256; v++) {
    while ((r + 1) * (r + 1) <= v * 256) r++;
    SQ[v] = (int16_t)r;
  }
  // light from many flames around a person saturates, so a packed hall stays candlelit and the faces stay brightest
  for (int32_t v = 0; v < 1024; v++) LK[v] = (uint8_t)(v < 128 ? v : 128 + (((v - 128) * 128) / v));
  for (int32_t v = 0; v < 1024; v++) TM[v] = (uint8_t)(v < 176 ? v : 176 + (((v - 176) * 79) / (v - 176 + 79)));
}

static void layouts() {
  // pews: rows 0.9 m apart, seats 0.55 m apart, an aisle down the middle, everyone facing the camera
  int32_t m = 0;
  for (int32_t z = 768; m < NP; z += 230) {
    const int32_t hw = halfw(z) + 40;
    int32_t k = 0;
    while (115 + k * 141 < hw) k++;
    for (int32_t j = k - 1; j >= 0 && m < NP; j--) {
      AX[m] = (int16_t)(-115 - j * 141);
      AZ[m++] = (int16_t)z;
    }
    for (int32_t j = 0; j < k && m < NP; j++) {
      AX[m] = (int16_t)(115 + j * 141);
      AZ[m++] = (int16_t)z;
    }
  }
  // a loose crowd: rows 0.62 m apart, people 0.6 m apart, shuffled a little, facing the camera give or take
  m = 0;
  for (int32_t r = 0; m < NP; r++) {
    const int32_t z = 742 + r * 159;
    const int32_t hw = halfw(z) + 40;
    for (int32_t x = -hw + (r & 1) * 77; x < hw && m < NP; x += 154) {
      BX[m] = (int16_t)(x + rndi(77) - 38);
      BZ[m] = (int16_t)(z + rndi(77) - 38);
      const int32_t a = 49152 + rndi(14000) - 7000;
      BFX[m] = (int16_t)(cosF(a) >> 6);
      BFZ[m] = (int16_t)(sinF(a) >> 6);
      m++;
    }
  }
  // rings of six to nine, facing in
  m = 0;
  for (int32_t r = 0; m < NP; r++) {
    const int32_t z = 900 + r * 410;
    const int32_t hw = halfw(z);
    for (int32_t x = -hw + 200 + (r & 1) * 220; x < hw - 120 && m < NP; x += 440) {
      const int32_t cx = x + rndi(81) - 40, cz = z + rndi(81) - 40;
      const int32_t c = 6 + rndi(4);
      const int32_t rad = 30 + c * 20;
      const int32_t a0 = rndi(65536);
      for (int32_t j = 0; j < c && m < NP; j++) {
        const int32_t a = a0 + (j * 65536) / c;
        const int32_t fx = cosF(a) >> 6, fz = sinF(a) >> 6;
        CX[m] = (int16_t)(cx + ((fx * rad) >> 8));
        CZ[m] = (int16_t)(cz + ((fz * rad) >> 8));
        CFX[m] = (int16_t)-fx;
        CFZ[m] = (int16_t)-fz;
        m++;
      }
    }
  }
}

// where each person heads for: the loose crowd until Gather passes their own threshold, then a pew or a ring
static void homes() {
  const int32_t g = gv;
  if (g == hg) return;
  hg = g;
  for (int i = 0; i < NP; i++) {
    if (g < 0 && -g > TH[i]) {
      HX[i] = AX[i];
      HZ[i] = AZ[i];
      HFX[i] = 0;
      HFZ[i] = -256;
    } else if (g > 0 && g > TH[i]) {
      HX[i] = CX[i];
      HZ[i] = CZ[i];
      HFX[i] = CFX[i];
      HFZ[i] = CFZ[i];
    } else {
      HX[i] = BX[i];
      HZ[i] = BZ[i];
      HFX[i] = BFX[i];
      HFZ[i] = BFZ[i];
    }
  }
}

// the nearest candle holders within reach among the 64 who stand before and after, refreshed a few people a tick
static void neighbours(int32_t count) {
  for (int32_t c = 0; c < count; c++) {
    const int32_t i = nbc;
    nbc = nbc + 1 >= NP ? 0 : nbc + 1;
    int32_t m = 0;
    const int32_t xi = HX[i], zi = HZ[i];
    int16_t* nb = &NBR[i * NB];
    const int32_t j0 = i < 64 ? 0 : i - 64, j1 = i + 64 >= NP ? NP - 1 : i + 64;
    for (int32_t j = j0; j <= j1; j++) {
      if (j == i || RK[j] >= nh) continue;
      const int32_t dx = (HX[j] - xi) >> 4, dz = (HZ[j] - zi) >> 4;
      const int32_t d2 = dx * dx + dz * dz;
      if (d2 >= REACH2) continue;
      int32_t p;
      if (m < NB)
        p = m++;
      else if (d2 < BD[NB - 1])
        p = NB - 1;
      else
        continue;
      while (p > 0 && BD[p - 1] > d2) {
        BD[p] = BD[p - 1];
        nb[p] = nb[p - 1];
        p--;
      }
      BD[p] = d2;
      nb[p] = (int16_t)j;
    }
    for (int32_t p = m; p < NB; p++) nb[p] = -1;
  }
}

static void snuff(int32_t i) {
  ST[i] = 0;
  FL[i] = 0;
  if (TO[i] >= 0) {
    TG[TO[i]] = 0;
    TO[i] = -1;
  }
}

// ticks between gusts at the least: ten seconds at the opening, a minute in still air, two seconds with the door wide
static inline int32_t gap(int32_t d) { return d < 0 ? 600 + (((-d) * 3000) >> 8) : 600 - ((d * 480) >> 8); }

static void tick() {
  homes();
  neighbours(6);
  // now and then someone shuffles a step from their spot, so the crowd never stands the same way twice
  if (rndi(65536) < 3500) {
    const int32_t i = rndi(NP);
    const int32_t ox = rndi(161) - 80, oz = rndi(161) - 80;
    if (i != MV[0] && i != MV[1]) {
      OX[i] = (int16_t)ox;
      OZ[i] = (int16_t)oz;
    }
  }
  // now and then someone walks off to the side with their candle, and a newcomer with an unlit taper walks back into the spot
  for (int k = 0; k < 2; k++) {
    const int32_t i = MV[k];
    if (i < 0) {
      if (rndi(65536) < 300) {
        const int32_t j = rndi(NP);
        if (j != MV[1 - k]) {
          MV[k] = j;
          MP[k] = 1;
          MD[k] = HX[j] < 0 ? -5 : 5;
        }
      }
    } else if (MP[k] == 1) {
      OX[i] = (int16_t)(OX[i] + MD[k]);
      if (OX[i] > 640 || OX[i] < -640) {
        snuff(i);
        CU[i] = (uint8_t)rndi(256);
        COAT[i] = (uint8_t)rndi(8);
        HAIRC[i] = (uint8_t)rndi(5);
        SKC[i] = (uint8_t)rndi(4);
        MP[k] = 2;
      }
    } else {
      OX[i] = (int16_t)(OX[i] - MD[k]);
      if (OX[i] < 32 && OX[i] > -32) MV[k] = -1;
    }
  }
  for (int i = 0; i < NP; i++) {
    PX[i] = (int16_t)(PX[i] + ((HX[i] + OX[i] - PX[i]) >> 5));
    PZ[i] = (int16_t)(PZ[i] + ((HZ[i] + OZ[i] - PZ[i]) >> 5));
    FX[i] = (int16_t)(FX[i] + ((HFX[i] - FX[i]) >> 4));
    FZ[i] = (int16_t)(FZ[i] + ((HFZ[i] - FZ[i]) >> 4));
    SP[i] = (uint16_t)((SP[i] + SV[i]) & 65535);
    KP[i] = (uint16_t)((KP[i] + KV[i]) & 65535);
    WP[i] = (uint16_t)((WP[i] + WV[i]) & 65535);
  }
  // a side door lets a gust in, and it crosses the hall as a widening arc
  if (--gt <= 0) {
    for (int g = 0; g < NG; g++) {
      if (GS[g] <= 0) {
        const int32_t z = 1000 + rndi(2400);
        GZ[g] = z;
        GX[g] = rndi(2) ? halfw(z) + 256 : -halfw(z) - 256;
        GR[g] = 0;
        GS[g] = 160 + ((dv + 256) >> 2) + rndi(60);
        break;
      }
    }
    const int32_t lo = gap(dv);
    gt = lo + rndi(lo);
  }
  for (int g = 0; g < NG; g++) {
    if (GS[g] <= 0) continue;
    GR[g] += 16;
    if (GR[g] > 5120) GS[g] = 0;
  }
  const int32_t cupLevel = ((cv + 256) * 3) >> 3;
  int32_t n = 0;
  for (int32_t i = 0; i < NP; i++) {
    int32_t push = 0, dir = 0;
    for (int g = 0; g < NG; g++) {
      if (GS[g] <= 0) continue;
      const int32_t dx = (PX[i] - GX[g]) >> 4, dz = (PZ[i] - GZ[g]) >> 4;
      const int32_t d2 = dx * dx + dz * dz;
      const int32_t r = GR[g] >> 4;
      const int32_t lo = r > 12 ? (r - 12) * (r - 12) : 0, hi = (r + 12) * (r + 12);
      if (d2 > lo && d2 < hi) {
        const int32_t f = GS[g] - (GR[g] >> 6);
        if (f > push) {
          push = f;
          dir = GX[g] > 0 ? -1 : 1;
        }
      }
    }
    const bool cupped = CU[i] < cupLevel;
    WB[i] = (int16_t)(WB[i] + (((dir * push * (cupped ? 1 : 3)) - WB[i]) >> 3));
    const int32_t st = ST[i];
    if (st == 2) {
      n++;
      if (push > 0 && rndi(4096) < (cupped ? push >> 4 : push)) {
        snuff(i);
        continue;
      }
      if (rndi(65536) < 16) {
        snuff(i);
        continue;
      }
      if (TO[i] >= 0) {
        const int32_t j = TO[i];
        BT[i]++;
        if (BT[i] == LEAN + 10 && ST[j] == 0) {
          ST[j] = 1;
          CT[j] = 0;
        }
        if (BT[i] >= LEAN + TOUCH + BACK) {
          TG[j] = 0;
          TO[i] = -1;
          RT[i] = (int16_t)(60 + rndi(240));
          if (rndi(4) == 0) {
            ST[i] = 0;
            FL[i] = 0;
          }
        }
      } else if (RT[i] > 0) {
        RT[i]--;
      } else {
        for (int k = 0; k < NB; k++) {
          const int32_t j = NBR[i * NB + k];
          if (j < 0) break;
          if (ST[j] == 0 && !TG[j] && RK[j] < nh) {
            TO[i] = (int16_t)j;
            BT[i] = 0;
            TG[j] = 1;
            break;
          }
        }
        if (TO[i] < 0) RT[i] = (int16_t)(30 + rndi(60));
      }
    } else if (st == 1) {
      CT[i]++;
      FL[i] = (int16_t)(CT[i] * 256 / 70);
      if (CT[i] >= 70) {
        ST[i] = 2;
        FL[i] = 256;
        RT[i] = (int16_t)(40 + rndi(160));
      }
    }
  }
  lit = n;
  // when the hall is mostly dark, someone strikes a match
  if (mt > 0) {
    mt--;
    if (mt == 0) {
      const int32_t i = mx;
      if (RK[i] < nh && ST[i] == 0) {
        ST[i] = 1;
        CT[i] = 0;
      }
    }
  } else {
    const int32_t dark = nh - n;
    const int32_t p = (dark * dark * 300) / (nh * nh);
    if (rndi(65536) < p) {
      const int32_t i = rndi(NP);
      if (RK[i] < nh && ST[i] == 0 && !TG[i]) {
        mx = i;
        mt = 50;
      }
    }
  }
  amb += ((n << 8) - amb) >> 6;
}

void setup() {
  tables();
  if (!OW) OW = (uint8_t*)PFMem::alloc((size_t)W * H);
  if (!R) R = (uint16_t*)PFMem::alloc((size_t)W * H * sizeof(uint16_t));
  if (!G) G = (uint16_t*)PFMem::alloc((size_t)W * H * sizeof(uint16_t));
  if (!B) B = (uint16_t*)PFMem::alloc((size_t)W * H * sizeof(uint16_t));
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gatherK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &candlesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &draftK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cupK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!R || !G || !B || !OW) return;
  gv = knob256(gatherK, -256, 256);
  int32_t nk = (knob256(candlesK, 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  const int32_t nd = knob256(draftK, -256, 256);
  // opening the door wider brings the next gust within its new gap, not the one the old setting drew
  if (nd != dv && init) {
    const int32_t lo = gap(nd);
    if (gt > lo * 2) gt = lo + rndi(lo);
  }
  dv = nd;
  cv = knob256(cupK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    layouts();
    for (int i = 0; i < NP; i++) RK[i] = (uint8_t)i;
    for (int32_t i = NP - 1; i > 0; i--) {
      const int32_t j = rndi(i + 1);
      const uint8_t t = RK[i];
      RK[i] = RK[j];
      RK[j] = t;
    }
    for (int i = 0; i < NP; i++) {
      CU[i] = (uint8_t)rndi(256);
      COAT[i] = (uint8_t)rndi(8);
      HAIRC[i] = (uint8_t)rndi(5);
      SKC[i] = (uint8_t)rndi(4);
      SP[i] = (uint16_t)rndi(65536);
      SV[i] = (int16_t)(30 + rndi(40));
      KP[i] = (uint16_t)rndi(65536);
      KV[i] = (int16_t)(500 + rndi(700));
      WP[i] = (uint16_t)rndi(65536);
      WV[i] = (int16_t)(25 + rndi(45));
      TH[i] = (uint8_t)(8 + rndi(240));
      TO[i] = -1;
      ORD[i] = (uint8_t)i;
    }
    ni = nk;
    nh = HOLD[nk];
    homes();
    for (int i = 0; i < NP; i++) {
      PX[i] = HX[i];
      PZ[i] = HZ[i];
      FX[i] = HFX[i];
      FZ[i] = HFZ[i];
    }
    neighbours(NP);
    // the vigil is under way: every taper starts lit, and the drafts of the warm-up leave their gaps in it
    for (int i = 0; i < NP; i++) {
      if (RK[i] < nh) {
        ST[i] = 2;
        FL[i] = 256;
      }
    }
    for (int t = 0; t < WARM; t++) {
      // no gust in the last twenty seconds before the opening, so the piece opens on a lit hall and the first draft comes after
      if (t == WARM - 1200) {
        const int32_t lo = gap(dv) >> 1;
        gt = 1200 + lo + rndi(lo);
      }
      tick();
    }
  }
  if (nk != ni) {
    ni = nk;
    nh = HOLD[nk];
    for (int32_t i = 0; i < NP; i++) {
      if (RK[i] >= nh) {
        snuff(i);
        TG[i] = 0;
      }
    }
    for (int i = 0; i < NP; i++)
      if (TO[i] >= 0 && RK[TO[i]] >= nh) TO[i] = -1;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// additive glow, centre and radius in 1/256 LED, on whatever stands at depth rank a or farther
static void glow(int32_t cx, int32_t cy, int32_t rad, int32_t amp, int32_t cr, int32_t cg, int32_t cb, int32_t a) {
  if (amp <= 0 || rad < 64) return;
  const int32_t ri = (rad >> 8) + 1;
  int32_t x0 = (cx >> 8) - ri, x1 = (cx >> 8) + ri, y0 = (cy >> 8) - ri, y1 = (cy >> 8) + ri;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const int32_t rr = rad >> 4;
  const int32_t ir = (1 << 20) / (rr * rr);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = (y * 256 + 128 - cy) >> 4, dy2 = dy * dy;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t p = y * W + x;
      if (OW[p] < a) continue;
      const int32_t dx = (x * 256 + 128 - cx) >> 4;
      const int32_t q = ((dx * dx + dy2) * ir) >> 10;
      if (q >= HQ) continue;
      const int32_t v = (HALO[q] * amp) >> 8;
      R[p] = (uint16_t)(R[p] + ((cr * v) >> 8));
      G[p] = (uint16_t)(G[p] + ((cg * v) >> 8));
      B[p] = (uint16_t)(B[p] + ((cb * v) >> 8));
    }
  }
}

static void flamePos(int32_t i) {
  const int32_t sw = sinF(SP[i]) >> 10;
  int32_t fx = PX[i] + sw + ((FX[i] * 64) >> 8), fz = PZ[i] + ((FZ[i] * 64) >> 8);
  if (TO[i] >= 0) {
    const int32_t j = TO[i], bt = BT[i];
    const int32_t tx = PX[j] + ((FX[j] * 64) >> 8), tz = PZ[j] + ((FZ[j] * 64) >> 8);
    const int32_t kk = bt < LEAN ? (bt * 200) / LEAN : bt < LEAN + TOUCH ? 200 : ((LEAN + TOUCH + BACK - bt) * 200) / BACK;
    fx += ((tx - fx) * kk) >> 8;
    fz += ((tz - fz) * kk) >> 8;
  }
  FP0 = fx;
  FP1 = fz;
}

// what run() needs of the person and the column it is drawing
static int32_t rX = 0, rLp = 0, rAmp = 0, rDxf2 = 0, rFy = 0, rIk = 0;
static uint8_t rOw = 0;

// one run of a column in one colour: lit by the neighbours' flames, and by the person's own inside the band it reaches
static inline void run(int32_t y0, int32_t y1, const uint8_t* c, int32_t sh, int32_t lb0, int32_t lb1) {
  if (y0 > y1) return;
  const int32_t c0 = c[0], c1 = c[1], c2 = c[2], lp = rLp, amp = rAmp;
  const uint16_t r0 = (uint16_t)((c0 * lp) >> 8), g0 = (uint16_t)((c1 * lp) >> 8), b0 = (uint16_t)((c2 * lp) >> 8);
  int32_t a0 = lb0 > y0 ? lb0 : y0, a1 = lb1 < y1 ? lb1 : y1;
  if (amp <= 0 || a0 > a1) {
    a0 = y1 + 1;
    a1 = y1;
  }
  const uint8_t ow = rOw;
  int32_t y = y0, p = y0 * W + rX;
  for (; y < a0; y++, p += W) {
    R[p] = r0;
    G[p] = g0;
    B[p] = b0;
    OW[p] = ow;
  }
  if (y <= a1) {
    const int32_t dxf2 = rDxf2, fy = rFy, ik = rIk;
    for (; y <= a1; y++, p += W) {
      const int32_t dyf = (y * 256 + 128 - fy) >> 4;
      const int32_t q = ((dxf2 + dyf * dyf) * ik) >> 10;
      // a candle's light is warm: its green comes to 3/4 of its red and its blue to half
      const int32_t o = q < OQ ? (OWN[q] * amp) >> sh : 0;
      R[p] = (uint16_t)((c0 * (lp + o)) >> 8);
      G[p] = (uint16_t)((c1 * (lp + ((o * 3) >> 2))) >> 8);
      B[p] = (uint16_t)((c2 * (lp + (o >> 1))) >> 8);
      OW[p] = ow;
    }
  }
  for (; y <= y1; y++, p += W) {
    R[p] = r0;
    G[p] = g0;
    B[p] = b0;
    OW[p] = ow;
  }
}

// a person drawn nearest first, a column at a time. Each column keeps the top row taken so far, and
// every coat runs down to the bottom of the frame, so what a farther person shows is the run above it
static void person(int32_t i, int32_t a) {
  const int32_t z = PZ[i];
  const int32_t k = (F * 65536) / z;
  const int32_t sw = sinF(SP[i]) >> 10;
  const int32_t hx = 8192 + ((F * 256) * (PX[i] + sw)) / z;
  const int32_t hy = H0 + ((F * 256) * (CAMH - 410)) / z;
  const int32_t rx = (28 * k) >> 8, ry = (34 * k) >> 8;
  const int32_t sy = hy + ((70 * k) >> 8), shw = (60 * k) >> 8, shh = (36 * k) >> 8;
  int32_t x0 = (hx - shw - 128 + 255) >> 8, x1 = (hx + shw - 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (x0 > x1) return;
  const uint8_t* coat = COATS[COAT[i]];
  const uint8_t* hair = HAIR[HAIRC[i]];
  const uint8_t* skin = SKIN[SKC[i]];
  const bool face = -FZ[i] > 60;
  const int32_t chin = hy - (ry >> 2);
  const int32_t foot = (hy + ((300 * k) >> 8) - 128) >> 8;
  const int32_t chinRow = (chin - 128) >> 8;
  flamePos(i);
  // the flame lights its holder from where it is, seen at the holder's own depth: a hand's width below the chin
  const int32_t fx = 8192 + ((F * 256) * FP0) / z, fy = H0 + ((F * 256) * (CAMH - 358)) / z;
  const int32_t amp = AMP[i], lp = LP[i];
  const int32_t k4 = k >> 4;
  const int32_t ik = (1 << 20) / (k4 * k4 + 1);
  const int32_t irx = (1 << 20) / ((rx >> 4) * (rx >> 4) + 1), isx = (1 << 20) / ((shw >> 4) * (shw >> 4) + 1);
  // the rows the person's own flame reaches: half a metre and an LED either side of it on the head, a quarter on the coat
  const int32_t rl = (k >> 1) + 256, rc = (k >> 2) + 256;
  const int32_t lb0 = (fy - rl - 128 + 255) >> 8, lb1 = (fy + rl - 128) >> 8;
  const int32_t lc0 = (fy - rc - 128 + 255) >> 8, lc1 = (fy + rc - 128) >> 8;
  rLp = lp;
  rAmp = amp;
  rFy = fy;
  rIk = ik;
  rOw = (uint8_t)a;
  for (int32_t x = x0; x <= x1; x++) {
    const int32_t ct = CTOP[x];
    if (ct == 0) continue;
    const int32_t dx = (x * 256 + 128 - hx) >> 4;
    const int32_t es = (dx * dx * isx) >> 12;
    if (es >= 256) continue;
    // the shoulder's top on this column, and the head's top and bottom if it reaches it
    const int32_t st = (sy - ((shh * SQ[256 - es]) >> 8) - 128 + 255) >> 8;
    int32_t ht = st, hb = st - 1;
    const int32_t eh = (dx * dx * irx) >> 12;
    if (eh < 256) {
      const int32_t half = (ry * SQ[256 - eh]) >> 8;
      ht = (hy - half - 128 + 255) >> 8;
      hb = (hy + half - 128) >> 8;
      if (ht > st) ht = st;
    }
    const int32_t top = ht < 0 ? 0 : ht;
    const int32_t end = ct - 1;
    if (top > end) continue;
    CTOP[x] = top;
    const int32_t dxf = (x * 256 + 128 - fx) >> 4;
    rX = x;
    rDxf2 = dxf * dxf;
    // down the column: hair, the face below the hairline, the coat, and below where the body ends, a coat in the dark
    const int32_t hl = hb < end ? hb : end, fl = foot < end ? foot : end;
    if (face) {
      const int32_t cr = chinRow < hl ? chinRow : hl;
      run(top, cr, hair, 10, lb0, lb1);
      run(cr + 1 > top ? cr + 1 : top, hl, skin, 9, lb0, lb1);
    } else {
      run(top, hl, hair, 10, lb0, lb1);
    }
    run(hl + 1 > top ? hl + 1 : top, fl, coat, 10, lc0, lc1);
    for (int32_t y = fl + 1 > top ? fl + 1 : top, p = y * W + x; y <= end; y++, p += W) {
      R[p] = 0;
      G[p] = 0;
      B[p] = 0;
      OW[p] = (uint8_t)a;
    }
  }
}

static void flame(int32_t i, int32_t a) {
  const int32_t amp = AMP[i];
  if (amp <= 0) return;
  flamePos(i);
  const int32_t fzw = FP1;
  const int32_t k = (F * 65536) / fzw;
  const int32_t fx = 8192 + ((F * 256) * FP0) / fzw + ((WB[i] * k) >> 13);
  const int32_t fy = H0 + ((F * 256) * (CAMH - 358)) / fzw;
  const bool cupped = CU[i] < (((cv + 256) * 3) >> 3);
  glow(fx, fy, (52 * k) >> 8, cupped ? amp >> 2 : amp >> 1, 255, 140, 50, a);
  int32_t cr = (10 * k) >> 8;
  if (cr < 200) cr = 200;
  if (cupped)
    glow(fx, fy + (cr >> 1), cr * 2, amp, 255, 80, 40, a);
  else
    glow(fx, fy - (cr >> 1), cr, amp * 8, 255, 220, 150, a);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !R || !G || !B || !OW) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t am = amb >> 8;
  // flicker, and what each person gets from the flames beside them
  // a flame shrinks while the draft bends it
  // still air holds a flame steady; with the door open every flame flutters
  const int32_t fd = 4 + (((dv + 256) * 28) >> 9);
  for (int i = 0; i < NP; i++) {
    const int32_t wb = WB[i] < 0 ? -WB[i] : WB[i];
    const int32_t f = (FL[i] * (232 + ((sinF(KP[i]) * fd) >> 14))) >> 8;
    AMP[i] = (int16_t)((((f * (256 + (sinF(WP[i]) >> 9))) >> 8) * (256 - (wb > 768 ? 192 : wb >> 2))) >> 8);
  }
  if (mt > 0) AMP[mx] = (int16_t)(mt > 40 ? (50 - mt) * 40 : 140 + mt);
  for (int i = 0; i < NP; i++) {
    int32_t l = am >> 3;
    const int16_t* nb = &NBR[i * NB];
    for (int k = 0; k < NB; k++) {
      const int32_t j = nb[k];
      if (j < 0) break;
      if (AMP[j] <= 0) continue;
      const int32_t dx = (PX[j] - PX[i]) >> 4, dz = (PZ[j] - PZ[i]) >> 4;
      const int32_t q = dx * dx + dz * dz;
      if (q < REACH2) l += (LF[q] * AMP[j]) >> 8;
    }
    // and your own candle fills the front of you, so a lit figure stands out from the unlit ones whole
    LP[i] = (int16_t)(LK[l > 1023 ? 1023 : l] + (AMP[i] > 0 ? AMP[i] >> 2 : 0));
  }
  // near to far, then each flame on what it is not hidden behind; a flame held away from the camera hides behind its own holder
  for (int32_t a = 1; a < NP; a++) {
    const uint8_t v = ORD[a];
    const int32_t zv = PZ[v];
    int32_t b = a - 1;
    while (b >= 0 && PZ[ORD[b]] > zv) {
      ORD[b + 1] = ORD[b];
      b--;
    }
    ORD[b + 1] = v;
  }
  for (int x = 0; x < W; x++) CTOP[x] = H;
  for (int32_t a = 0; a < NP; a++) person(ORD[a], a);
  // the hall above them: a dark floor and a far wall that warms as candles burn
  int32_t lo = H;
  for (int x = 0; x < W; x++)
    if (CTOP[x] < lo) lo = CTOP[x];
  for (int32_t y = lo; y < H; y++) {
    const int32_t t = y < 8 ? 10 + y * 3 : 42 - (y >> 2);
    const int32_t v = (t * am) >> 8;
    BG[y * 3] = (uint16_t)(6 + v);
    BG[y * 3 + 1] = (uint16_t)(4 + ((v * 150) >> 8));
    BG[y * 3 + 2] = (uint16_t)(4 + ((v * 80) >> 8));
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t ct = CTOP[x];
    for (int32_t y = 0, p = x; y < ct; y++, p += W) {
      R[p] = BG[y * 3];
      G[p] = BG[y * 3 + 1];
      B[p] = BG[y * 3 + 2];
      OW[p] = 255;
    }
  }
  for (int32_t a = 0; a < NP; a++) {
    const int32_t i = ORD[a];
    flame(i, FZ[i] > 0 ? a + 1 : a);
  }
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x;
      const int32_t r = R[p], g = G[p], b = B[p];
      PFCanvas::setPixel(x, y, TM[r > 1023 ? 1023 : r], TM[g > 1023 ? 1023 : g], TM[b > 1023 ? 1023 : b]);
    }
  }
  PFCanvas::present();
}
}  // namespace HandToHand
