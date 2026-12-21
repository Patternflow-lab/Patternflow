// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Parasol Tide
// Author:  patternflow-lab
// Lineage: original, pattern round 638
// Twin:    incoming/pattern-study/patterns/parasol-tide.js (the JavaScript is the source of truth)
// Round:   638
//
// The device's copy of Parasol Tide, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the shoreline's
// cusps, the swash profile, the sea's colour by depth, a 64 by 64 tile of sand
// grain and foam lace, and takes the 24 KB frame from the heap. A tick moves
// the tide and the wave-set phases, starts a wave now and then, works out per
// column how far the swash has run (at most six waves) and the wet line, and
// moves the crowd: a sitting bather looks at the water once every twelve ticks,
// and only one who has to move searches for a free spot against the other 63.
// A bather out swimming reads the six waves each tick to be carried in.
// A frame lays the sea, swash and sand column by column (each sea LED reads the
// breakers of at most six waves), then the swimmers, the towels, the shadows,
// the canopies in their bounding boxes and the walkers. The first update() runs 420 ticks of
// sea and 60 with the crowd before the panel opens. No libm call runs after
// setup().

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

namespace ParasolTide {
const char* NAME = "Parasol Tide";
const char* const KNOB_LABELS[4] = {"Nerve", "Crowd", "Surf", "Sun"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 420;     // ticks of sea before the crowd sits down
constexpr int32_t NP = 64;       // parasol slots
constexpr int32_t NW = 6;        // wave slots
constexpr int32_t BR = 200, UP = 80, DN = 220, LIFE = BR + UP + DN;
constexpr int32_t YMAX = 121;    // the furthest back a parasol stands
constexpr int32_t MASK = 0x0fffffff;
static const int32_t COUNT[5] = {8, 16, 26, 38, 52};

static const uint8_t CAN[10][3] = {
    {228, 38, 44}, {32, 82, 214}, {246, 202, 34}, {28, 158, 84},   {244, 124, 26},
    {234, 68, 140}, {22, 168, 190}, {242, 240, 232}, {30, 44, 116}, {150, 208, 44},
};
static const uint8_t TOW[6][3] = {{244, 94, 150}, {250, 214, 60}, {54, 128, 230},
                                  {238, 238, 232}, {236, 90, 60}, {70, 190, 170}};
static const uint8_t SKIN[3] = {214, 160, 120};
static const uint8_t RING[5][3] = {{250, 214, 40}, {246, 96, 160}, {250, 130, 30}, {236, 40, 40}, {160, 220, 40}};
static const int32_t TRY_X[7] = {0, -6, 6, -12, 12, -18, 18};
constexpr int32_t NTRY = 7;

enum : uint8_t { OFF = 0, SIT = 1, CLOSE = 2, WALK = 3, OPEN = 4, LEAVE = 5, FADEIN = 6, FADEOUT = 7 };
enum : uint8_t { ASHORE = 0, GOING = 1, SWIM = 2, BACK = 3 };

static int16_t SIN[4096];
static int32_t CUSP[W], WOB[W];
static int32_t PRF[UP + DN];
static int32_t SEA[48 * 3];
static uint8_t NOISE[64 * 64];
static bool tablesBuilt = false;
static uint8_t* FB = nullptr;

static uint32_t rs = 1;
static int32_t init = 0, acc = 0;
static int32_t tk = 0;
static int32_t tp = 0, sp = 0, e1 = 0, e2 = 0;
static int32_t yw = 44 << 8;
static int32_t nextw = 60, rogue = 9000, turn = 900;
static int32_t WT[NW], WH[NW], WO[NW];
static uint8_t WA[NW];
static int32_t S[W], WET[W], YS[W];
static int32_t PX[NP], PY[NP], TX[NP], TY[NP], PO[NP], PN[NP];
static uint8_t PS[NP], PR[NP], PA[NP], PB[NP], PP[NP], PT[NP], PF[NP];
static int32_t BX[NP], BY[NP], BT[NP];
static uint8_t BW[NP], BD[NP], BC[NP], BS[NP];
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

float nerveK = 0.0f, crowdK = 2.0f, surfK = 0.0f, sunK = 0.06f;  // where the Lab opens them

static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline uint32_t ihash(uint32_t x) {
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
    } else
      r >>= 1;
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
    const int32_t v = (int32_t)(((int64_t)16 * q * 16384) / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t x = 0; x < W; x++)
    CUSP[x] = (288 * sn(x * 4096 / 22) + 224 * sn(x * 4096 / 53 + 700)) >> 14;
  for (int32_t i = 0; i < UP; i++) PRF[i] = (sn(i * 1024 / UP) * 256) >> 14;
  for (int32_t j = 0; j < DN; j++) {
    const int32_t u = j * 256 / DN;
    PRF[UP + j] = 256 - ((u * u * (768 - 2 * u)) >> 16);
  }
  static const int32_t K[3][3] = {{74, 196, 188}, {26, 142, 176}, {10, 72, 136}};
  for (int32_t d = 0; d < 48; d++) {
    const int32_t a = d < 16 ? 0 : 1, f = d < 16 ? d * 256 / 16 : (d - 16) * 256 / 32;
    for (int32_t c = 0; c < 3; c++) SEA[d * 3 + c] = K[a][c] + (((K[a + 1][c] - K[a][c]) * f) >> 8);
  }
  for (int32_t i = 0; i < 64 * 64; i++) NOISE[i] = (uint8_t)(ihash((uint32_t)(i * 7919 + 13)) >> 24);
  for (int32_t x = 0; x < W; x++) WOB[x] = (sn(x * 4096 / 37) * 90) >> 14;
  FB = (uint8_t*)PFMem::alloc(N * 3);
  if (!FB) return;
  memset(FB, 0, N * 3);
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

static void dress(int32_t i) {
  PR[i] = rndi(3) == 0 ? 4 : 3;
  PA[i] = (uint8_t)rndi(10);
  int32_t b = rndi(10);
  if (b == PA[i]) b = (b + 3) % 10;
  PB[i] = (uint8_t)b;
  { const int32_t a = rndi(5); PP[i] = (uint8_t)(a | (rndi(8) << 3)); }
  { const int32_t a = rndi(6); PT[i] = (uint8_t)(a | (rndi(2) << 3)); }
  PN[i] = rndi(256);
  PF[i] = 0;
  BW[i] = ASHORE;
  BD[i] = (uint8_t)(2 + rndi(12));
  BC[i] = (uint8_t)rndi(8);
  BS[i] = (uint8_t)rndi(4);
}

static inline int32_t margin(int32_t i) { return 2560 - k1 * 9 + ((PN[i] * 1536) >> 8); }
static inline int32_t bold() { return ((k1 + 256) * 168) >> 9; }

static bool isFree(int32_t i, int32_t x, int32_t y, int32_t slack) {
  for (int32_t j = 0; j < NP; j++) {
    if (j == i) continue;
    const uint8_t st = PS[j];
    if (st == OFF || st == LEAVE || st == FADEOUT) continue;
    const bool going = st == WALK || st == CLOSE;
    const int32_t jx = going ? TX[j] : PX[j];
    const int32_t jy = going ? TY[j] : PY[j];
    const int32_t d = (PR[i] + PR[j] + 2 - slack) << 8;
    const int32_t dx = jx - x, dy = jy - y;
    if (dx * dx + dy * dy < d * d) return false;
  }
  return true;
}

static void choose(int32_t i, int32_t x0, int32_t want) {
  int32_t w = want;
  if (w > YMAX << 8) w = YMAX << 8;
  for (int32_t slack = 0; slack < 3; slack++)
    for (int32_t k = 0; k < 10; k++) {
      int32_t y = w + ((k * 4) << 8);
      if (y > YMAX << 8) {
        if (k > 0 && w + (((k - 1) * 4) << 8) >= YMAX << 8) break;
        y = YMAX << 8;
      }
      for (int32_t m = 0; m < NTRY; m++) {
        int32_t x = x0 + (TRY_X[m] << 8);
        if (x < 5 << 8) x = 5 << 8;
        if (x > 58 << 8) x = 58 << 8;
        if (isFree(i, x, y, slack)) {
          TX[i] = x;
          TY[i] = y;
          return;
        }
      }
    }
  // the back of the beach is full: closer to the water than they like, but clear of the wet sand
  for (int32_t k = 1; k < 13; k++) {
    const int32_t y = w - ((k * 4) << 8);
    for (int32_t m = 0; m < NTRY; m++) {
      int32_t x = x0 + (TRY_X[m] << 8);
      if (x < 5 << 8) x = 5 << 8;
      if (x > 58 << 8) x = 58 << 8;
      const int32_t fx = x >> 8;
      const int32_t lim = (WET[fx] > S[fx] ? WET[fx] : S[fx]) + 512 + (PR[i] << 8);
      if (y < lim) continue;
      if (isFree(i, x, y, 2)) {
        TX[i] = x;
        TY[i] = y;
        return;
      }
    }
  }
  TX[i] = x0;
  TY[i] = YMAX << 8;
}

static void seaTick() {
  const int32_t surf = k3 + 256;
  const int32_t rb = 1024 + ((surf * 4608) >> 9);
  for (int32_t x = 0; x < W; x++) {
    const int32_t base = yw + CUSP[x];
    int32_t up = 0;
    for (int32_t w = 0; w < NW; w++) {
      if (!WA[w]) continue;
      const int32_t p = tk - WT[w] - ((WO[w] * (x - 32)) >> 5) - BR;
      if (p < 0 || p >= UP + DN) continue;
      int32_t r = (WH[w] * rb) >> 8;
      if (r > 3072) r = 3072 + ((r - 3072) >> 1);
      r = (r * PRF[p]) >> 8;
      if (r > up) up = r;
    }
    YS[x] = base;
    S[x] = base + up;
    const int32_t wt = WET[x] - 1 - ((WET[x] - S[x]) >> 11);
    WET[x] = wt > S[x] ? wt : S[x];
  }
}

static void waves() {
  tp = (tp + 26318) & MASK;
  sp = (sp + 7298) & MASK;
  e1 = (e1 + 84405) & MASK;
  e2 = (e2 + 34143) & MASK;
  const int32_t amp = 4352 + ((1024 * sn(sp >> 16)) >> 14);
  yw = (44 << 8) + ((amp * sn(tp >> 16)) >> 14);
  if (rogue > 0) rogue--;
  if (--nextw <= 0) {
    int32_t w = 0;
    while (w < NW && WA[w]) w++;
    if (w < NW) {
      const int32_t env = 256 + ((sn(e1 >> 16) * 80) >> 14) + ((sn(e2 >> 16) * 56) >> 14);
      int32_t h = (env * (176 + rndi(96))) >> 8;
      if (rogue == 0) {
        h = (h * 480) >> 8;
        rogue = 8400 + rndi(7200);
      }
      WA[w] = 1;
      WT[w] = tk;
      WH[w] = h;
      WO[w] = rndi(97) - 48;
    }
    nextw = 380 + rndi(180);
  }
  for (int32_t w = 0; w < NW; w++)
    if (WA[w] && tk - WT[w] > LIFE + 120) WA[w] = 0;
}

static void swim(int32_t i) {
  int32_t bx = BX[i] >> 8;
  if (bx < 0) bx = 0;
  if (bx > W - 1) bx = W - 1;
  const int32_t ys = YS[bx];
  const uint8_t w = BW[i];
  if (w == GOING) {
    BY[i] -= 14;
    if (BY[i] <= ys) {
      BW[i] = SWIM;
      BT[i] = 900 + rndi(2400);
    }
  } else if (w == SWIM) {
    int32_t d = ys - (BD[i] << 8) - BY[i];
    if (d > 5) d = 5;
    else if (d < -5) d = -5;
    BY[i] += d;
    BX[i] += (sn(tk * 5 + i * 517) * 6) >> 14;
    if (BX[i] < 2 << 8) BX[i] = 2 << 8;
    if (BX[i] > 61 << 8) BX[i] = 61 << 8;
    const int32_t reach = 2048 + (((k3 + 256) * 3072) >> 9);
    for (int32_t k = 0; k < NW; k++) {
      if (!WA[k]) continue;
      const int32_t p = tk - WT[k] - ((WO[k] * (bx - 32)) >> 5);
      if (p < 0 || p >= BR) continue;
      const int32_t dist = (reach * WH[k]) >> 8;
      const int32_t e = BY[i] - ys + dist * (BR - p) / BR;
      if (e > -384 && e < 384) BY[i] += dist / (2 * BR);
    }
    if (BY[i] > S[bx]) BY[i] = S[bx];
    if (--BT[i] <= 0) BW[i] = BACK;
  } else {
    const int32_t dx = PX[i] - BX[i], dy = PY[i] - (PR[i] << 8) - BY[i];
    const int32_t dd = isqrt(dx * dx + dy * dy);
    const int32_t v = BY[i] < ys ? 6 : PF[i] ? 28 : 14;
    if (dd <= v) {
      BW[i] = ASHORE;
      PF[i] = 0;
      return;
    }
    BX[i] += dx * v / dd;
    BY[i] += dy * v / dd;
  }
  if (w != BACK && (tk + i) % 12 == 0) {
    const int32_t x = PX[i] >> 8;
    if (S[x] + 256 >= PY[i] - (PR[i] << 8)) {
      BW[i] = BACK;
      PF[i] = 1;
    }
  }
}

static void crowd() {
  const int32_t want = COUNT[(k2 + 128) >> 8];
  int32_t n = 0;
  for (int32_t i = 0; i < NP; i++) {
    const uint8_t st = PS[i];
    if (st != OFF && st != FADEOUT) n++;
  }
  for (int32_t i = 0; i < NP && n < want; i++) {
    if (PS[i] != OFF) continue;
    dress(i);
    const int32_t x = (5 + rndi(54)) << 8;
    choose(i, x, WET[x >> 8] + margin(i));
    PX[i] = TX[i];
    PY[i] = TY[i];
    PS[i] = FADEIN;
    PO[i] = 0;
    n++;
  }
  for (int32_t i = NP - 1; i >= 0 && n > want; i--) {
    const uint8_t st = PS[i];
    if (st == OFF || st == FADEOUT) continue;
    PS[i] = FADEOUT;
    BW[i] = ASHORE;
    n--;
  }
  if (--turn <= 0) {
    turn = 700 + rndi(1100);
    const int32_t i = rndi(NP);
    if (PS[i] == SIT && BW[i] == ASHORE) {
      PS[i] = LEAVE;
      TX[i] = PX[i];
      TY[i] = (H + 6) << 8;
    }
  }
  for (int32_t i = 0; i < NP; i++) {
    const uint8_t st = PS[i];
    if (st == OFF) continue;
    if (st == SIT) {
      if (BW[i] != ASHORE) {
        swim(i);
        continue;
      }
      if ((tk + i) % 12 != 0) continue;
      const int32_t x = PX[i] >> 8, y = PY[i];
      const int32_t reach = S[x];
      const int32_t mine = margin(i);
      if (reach + 256 >= y - (PR[i] << 8)) {
        const int32_t back = (WET[x] > reach ? WET[x] : reach) + mine + 1536;
        choose(i, PX[i], back);
        PF[i] = 1;
        PS[i] = CLOSE;
      } else if (y < WET[x] + mine - 768) {
        const int32_t ox = TX[i], oy = TY[i];
        choose(i, PX[i], WET[x] + mine);
        if (TY[i] > y + 512) {
          PF[i] = 0;
          PS[i] = CLOSE;
        } else {
          TX[i] = ox;
          TY[i] = oy;
        }
      } else if (y > WET[x] + mine + 1536 && rndi(y > WET[x] + mine + 3072 ? 4 : 16) == 0) {
        const int32_t ox = TX[i], oy = TY[i];
        choose(i, PX[i], WET[x] + mine);
        if (TY[i] < y - 1024) {
          PF[i] = 0;
          PS[i] = CLOSE;
        } else {
          TX[i] = ox;
          TY[i] = oy;
        }
      } else if (PN[i] < bold() && rndi(40) == 0) {
        BW[i] = GOING;
        BX[i] = PX[i];
        BY[i] = y - (PR[i] << 8);
      }
    } else if (st == CLOSE) {
      PO[i] -= PF[i] ? 32 : 16;
      if (PO[i] <= 0) {
        PO[i] = 0;
        PS[i] = WALK;
      }
    } else if (st == WALK || st == LEAVE) {
      if (st == LEAVE && PO[i] > 0) {
        PO[i] -= 16;
        if (PO[i] < 0) PO[i] = 0;
        continue;
      }
      const int32_t dx = TX[i] - PX[i], dy = TY[i] - PY[i];
      const int32_t d = isqrt(dx * dx + dy * dy);
      const int32_t v = PF[i] ? 28 : 16;
      if (d <= v) {
        PX[i] = TX[i];
        PY[i] = TY[i];
        if (st == LEAVE) {
          dress(i);
          PX[i] = (6 + rndi(52)) << 8;
          PY[i] = (H + 4) << 8;
          choose(i, PX[i], WET[PX[i] >> 8] + margin(i));
          PS[i] = WALK;
        } else if (isFree(i, PX[i], PY[i], 2) || PY[i] >= YMAX << 8) {
          PS[i] = OPEN;
          PF[i] = 0;
        } else
          choose(i, PX[i], PY[i]);
      } else {
        PX[i] += dx * v / d;
        PY[i] += dy * v / d;
      }
    } else if (st == OPEN || st == FADEIN) {
      PO[i] += 12;
      if (PO[i] >= 256) {
        PO[i] = 256;
        PS[i] = SIT;
      }
    } else if (st == FADEOUT) {
      PO[i] -= 12;
      if (PO[i] <= 0) {
        PO[i] = 0;
        PS[i] = OFF;
      }
    }
  }
}

static void tick() {
  waves();
  seaTick();
  crowd();
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &nerveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crowdK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &surfK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sunK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(nerveK, -256, 256);
  k2 = knob256(crowdK, 0, 1024);
  k3 = knob256(surfK, -256, 256);
  k4 = knob256(sunK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    tp = rndi(4096) << 16;
    sp = rndi(4096) << 16;
    e1 = rndi(4096) << 16;
    e2 = rndi(4096) << 16;
    for (int32_t x = 0; x < W; x++) WET[x] = 44 << 8;
    for (int32_t t = 0; t < PRE; t++) {
      waves();
      seaTick();
      tk++;
    }
    const int32_t want = COUNT[(k2 + 128) >> 8];
    for (int32_t i = 0; i < want; i++) {
      dress(i);
      const int32_t x = (5 + rndi(54)) << 8;
      choose(i, x, WET[x >> 8] + margin(i));
      PX[i] = TX[i];
      PY[i] = TY[i];
      PS[i] = SIT;
      PO[i] = 256;
      if (PN[i] < bold() && BS[i] != 0) {
        BW[i] = SWIM;
        BX[i] = PX[i];
        BY[i] = YS[PX[i] >> 8] - (BD[i] << 8);
        BT[i] = 300 + BS[i] * 600 + PN[i] * 4;
      }
    }
    init = 1;
    for (int32_t t = 0; t < 60; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline int32_t sector(int32_t dx, int32_t dy) {
  const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  if (dx >= 0 && dy < 0) return ay > ax ? 0 : 1;
  if (dx > 0 && dy >= 0) return ax > ay ? 2 : 3;
  if (dx <= 0 && dy > 0) return ay > ax ? 4 : 5;
  return ax > ay ? 6 : 7;
}
static inline uint8_t cl8(int32_t v) { return (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  uint8_t* F = FB;
  const int32_t sun = k4 + 256;
  const int32_t LR = 256, LG = 252 - ((sun * 40) >> 9), LB = 246 - ((sun * 92) >> 9);
  const int32_t sl = 512 + ((sun * 1792) >> 9);
  const int32_t sdx = (sl * 205) >> 8, sdy = (sl * 154) >> 8;
  const int32_t t = tk;
  const int32_t surf = k3 + 256;
  const int32_t bdist = 2048 + ((surf * 3072) >> 9);
  const int32_t swa = 20 + ((surf * 44) >> 9);
  for (int32_t x = 0; x < W; x++) {
    const int32_t ys = YS[x], sw = S[x], wet = WET[x];
    // the breakers at this column, worked out once: crest row, foam, half width, and whether the
    // wave has broken; the sea LEDs below then read only these, with no division
    int32_t nb = 0;
    int32_t byb[NW], bfa[NW], bhf[NW], bpost[NW];
    for (int32_t w = 0; w < NW; w++) {
      if (!WA[w]) continue;
      const int32_t p = t - WT[w] - ((WO[w] * (x - 32)) >> 5);
      if (p < 0 || p >= BR + 40) continue;
      const int32_t dist = (bdist * WH[w]) >> 8;
      const int32_t pp = p < BR ? p : BR;
      byb[nb] = ys - dist * (BR - pp) / BR;
      bfa[nb] = p < BR ? pp * 256 / BR : 256 - (p - BR) * 6;
      bhf[nb] = 256 + bfa[nb];
      bpost[nb] = p >= BR;
      nb++;
    }
    const uint32_t ph1 = (uint32_t)WOB[x] - (uint32_t)t * 9u, ph2 = (uint32_t)(x * 72) - (uint32_t)t * 15u;
    for (int32_t y = 0; y < H; y++) {
      const int32_t yq = y << 8;
      const int32_t o = (y * W + x) * 3;
      const int32_t nz = NOISE[((y & 63) << 6) | x];
      int32_t r, g, b;
      if (yq < ys) {
        int32_t d = (ys - yq) >> 8;
        if (d > 47) d = 47;
        const int32_t a1 = SIN[((uint32_t)(y * 150) + ph1) & 4095u];
        int32_t sw2 = (a1 * 8) >> 14;
        if (a1 > 13926) {
          const int32_t a2 = SIN[((uint32_t)(y * 236) + ph2) & 4095u];
          sw2 += ((((a1 - 13926) * (16384 + (a2 >> 1))) >> 15) * swa) >> 10;
        }
        r = SEA[d * 3] + sw2;
        g = SEA[d * 3 + 1] + sw2;
        b = SEA[d * 3 + 2] + sw2;
        int32_t fo = 0;
        for (int32_t k = 0; k < nb; k++) {
          const int32_t fa = bfa[k], half = bhf[k];
          const int32_t dy = yq - byb[k];
          int32_t a = 0;
          if (dy > -half && dy < half)
            a = fa;
          else if (dy <= -half && dy > -half - fa * 6)
            a = (fa * (nz > 150 ? 200 : 40)) >> 8;
          else if (dy >= half && dy < half + 512 && bpost[k])
            a = (fa * (nz > 120 ? 220 : 60)) >> 8;
          if (a > fo) fo = a;
        }
        if (fo > 0) {
          r += ((240 - r) * fo) >> 8;
          g += ((246 - g) * fo) >> 8;
          b += ((246 - b) * fo) >> 8;
        }
      } else if (yq < sw) {
        const int32_t edge = sw - yq;
        r = 150;
        g = 196;
        b = 196;
        if (edge < 512) {
          const int32_t a = edge < 256 ? 230 : nz > 110 ? 200 : 90;
          r += ((242 - r) * a) >> 8;
          g += ((246 - g) * a) >> 8;
          b += ((244 - b) * a) >> 8;
        } else if (nz > 236) {
          r = 228;
          g = 236;
          b = 236;
        }
      } else if (yq < wet) {
        const int32_t gr = (nz >> 5) - 4;
        int32_t f = ((wet - yq) * 21) >> 8;
        if (f > 256) f = 256;
        r = 218 + gr + (((150 - 218) * f) >> 8);
        g = 214 + gr + (((148 - 214) * f) >> 8);
        b = 204 + gr + (((140 - 204) * f) >> 8);
        const int32_t e = yq - sw;
        if (e < 768) {
          const int32_t a = (768 - e) >> 3;
          r += ((176 - r) * a) >> 8;
          g += ((202 - g) * a) >> 8;
          b += ((208 - b) * a) >> 8;
        }
      } else {
        const int32_t gr = (nz >> 4) - 8;
        r = 218 + gr;
        g = 214 + gr;
        b = 204 + gr;
      }
      F[o] = (uint8_t)((cl8(r) * LR) >> 8);
      F[o + 1] = (uint8_t)((cl8(g) * LG) >> 8);
      F[o + 2] = (uint8_t)((cl8(b) * LB) >> 8);
    }
  }
  // bathers in the sea, in a ring or swimming; going down or coming back they carry the ring
  for (int32_t i = 0; i < NP; i++) {
    if (PS[i] != SIT || BW[i] == ASHORE) continue;
    const int32_t cx = BX[i] >> 8, cy = BY[i] >> 8;
    const int32_t bx = cx < 0 ? 0 : cx > W - 1 ? W - 1 : cx;
    const uint8_t* ring = BC[i] < 5 ? RING[BC[i]] : nullptr;
    if (BY[i] >= YS[bx] + 128) {
      for (int32_t j = -1; j <= 1; j++)
        for (int32_t k = 0; k < 2; k++) {
          const int32_t x = cx + k, y = cy + j;
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const uint8_t* c = j < 0 && ring ? ring : SKIN;
          const int32_t o = (y * W + x) * 3;
          F[o] = (uint8_t)((c[0] * LR) >> 8);
          F[o + 1] = (uint8_t)((c[1] * LG) >> 8);
          F[o + 2] = (uint8_t)((c[2] * LB) >> 8);
        }
      continue;
    }
    if (ring) {
      for (int32_t dy = -2; dy <= 2; dy++)
        for (int32_t dx = -2; dx <= 2; dx++) {
          const int32_t d2 = dx * dx + dy * dy;
          if (d2 < 2 || d2 > 5) continue;
          const int32_t x = cx + dx, y = cy + dy;
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const uint8_t* c = BC[i] == 3 && ((dx + dy) & 1) ? CAN[7] : ring;
          const int32_t sh = 256 - (dx + dy) * 14;
          const int32_t o = (y * W + x) * 3;
          const int32_t R = (c[0] * sh) >> 8, G = (c[1] * sh) >> 8, Bc = (c[2] * sh) >> 8;
          F[o] = (uint8_t)(((R > 255 ? 255 : R) * LR) >> 8);
          F[o + 1] = (uint8_t)(((G > 255 ? 255 : G) * LG) >> 8);
          F[o + 2] = (uint8_t)(((Bc > 255 ? 255 : Bc) * LB) >> 8);
        }
    } else {
      const int32_t x = cx + ((((t >> 3) + i) & 1) ? 1 : -1);
      if (x >= 0 && x < W && cy >= 0 && cy < H) {
        const int32_t o = (cy * W + x) * 3;
        F[o] = (uint8_t)((236 * LR) >> 8);
        F[o + 1] = (uint8_t)((244 * LG) >> 8);
        F[o + 2] = (uint8_t)((244 * LB) >> 8);
      }
    }
    if (cx >= 0 && cx < W && cy >= 0 && cy < H) {
      const int32_t o = (cy * W + cx) * 3;
      F[o] = (uint8_t)((SKIN[0] * LR) >> 8);
      F[o + 1] = (uint8_t)((SKIN[1] * LG) >> 8);
      F[o + 2] = (uint8_t)((SKIN[2] * LB) >> 8);
    }
  }
  // towels
  for (int32_t i = 0; i < NP; i++) {
    const uint8_t st = PS[i];
    if (st != SIT && st != OPEN && st != CLOSE && st != FADEIN && st != FADEOUT) continue;
    if (PO[i] < 128) continue;
    const int32_t cx = PX[i] >> 8, cy = PY[i] >> 8;
    const uint8_t* tw = TOW[PT[i] & 7];
    const int32_t x0 = cx + ((PT[i] >> 3) ? 1 : -3), y0 = cy + 1;
    for (int32_t j = 0; j < 5; j++)
      for (int32_t k = 0; k < 3; k++) {
        const int32_t x = x0 + k, y = y0 + j;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int32_t o = (y * W + x) * 3;
        const int32_t st2 = j == 1 ? 240 : 256;
        F[o] = (uint8_t)(((((j == 1 ? 246 : tw[0]) * st2) >> 8) * LR) >> 8);
        F[o + 1] = (uint8_t)(((((j == 1 ? 244 : tw[1]) * st2) >> 8) * LG) >> 8);
        F[o + 2] = (uint8_t)(((((j == 1 ? 238 : tw[2]) * st2) >> 8) * LB) >> 8);
      }
  }
  // shadows
  for (int32_t i = 0; i < NP; i++) {
    const uint8_t st = PS[i];
    if (st == OFF || st == WALK || PO[i] == 0) continue;
    const int32_t cx = PX[i] >> 8, cy = PY[i] >> 8;
    const int32_t ro = PR[i] * PO[i];
    const int32_t lim = ro * ro + ro * 128;
    const int32_t r = PR[i];
    const int32_t ax = sdx >> 1, ay = sdy >> 1;
    for (int32_t y = cy - r; y <= cy + r + (sdy >> 8) + 1; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = cx - r; x <= cx + r + (sdx >> 8) + 1; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t ux = ((x - cx) << 8) - sdx, uy = ((y - cy) << 8) - sdy;
        const int32_t vx = ((x - cx) << 8) - ax, vy = ((y - cy) << 8) - ay;
        if (ux * ux + uy * uy > lim && vx * vx + vy * vy > lim) continue;
        const int32_t o = (y * W + x) * 3;
        F[o] = (uint8_t)((F[o] * 92) >> 8);
        F[o + 1] = (uint8_t)((F[o + 1] * 98) >> 8);
        F[o + 2] = (uint8_t)((F[o + 2] * 128) >> 8);
      }
    }
  }
  // canopies
  for (int32_t i = 0; i < NP; i++) {
    const uint8_t st = PS[i];
    if (st == OFF || st == WALK || PO[i] == 0) continue;
    const int32_t cx = PX[i] >> 8, cy = PY[i] >> 8;
    const int32_t r = PR[i];
    const int32_t ro = r * PO[i];
    const int32_t lim = ro * ro + ro * 128;
    const uint8_t* A = CAN[PA[i]];
    const uint8_t* B = CAN[PB[i]];
    const uint8_t* WHc = CAN[7];
    const int32_t pat = PP[i] & 7, rot = PP[i] >> 3;
    for (int32_t dy = -r; dy <= r; dy++) {
      const int32_t y = cy + dy;
      if (y < 0 || y >= H) continue;
      for (int32_t dx = -r; dx <= r; dx++) {
        const int32_t x = cx + dx;
        if (x < 0 || x >= W) continue;
        const int32_t d2 = dx * dx + dy * dy;
        if ((d2 << 16) > lim) continue;
        const int32_t sc = (sector(dx, dy) + rot) & 7;
        const uint8_t* c = A;
        if (pat == 1)
          c = (sc & 1) ? WHc : A;
        else if (pat == 2)
          c = (sc & 1) ? B : A;
        else if (pat == 3)
          c = ((sc >> 1) & 1) ? B : A;
        else if (pat == 4)
          c = d2 <= (r - 2) * (r - 2) ? B : A;
        if (d2 == 0 && pat != 4) c = WHc;
        int32_t sh = 236 - (dx + dy) * 16;
        if (d2 > (r - 1) * (r - 1) + r - 1) sh -= 50;
        const int32_t o = (y * W + x) * 3;
        const int32_t R = (c[0] * sh) >> 8, G = (c[1] * sh) >> 8, Bc = (c[2] * sh) >> 8;
        F[o] = (uint8_t)(((R > 255 ? 255 : R) * LR) >> 8);
        F[o + 1] = (uint8_t)(((G > 255 ? 255 : G) * LG) >> 8);
        F[o + 2] = (uint8_t)(((Bc > 255 ? 255 : Bc) * LB) >> 8);
      }
    }
  }
  // bathers on the move
  for (int32_t i = 0; i < NP; i++) {
    const uint8_t st = PS[i];
    if (st != WALK && !(st == LEAVE && PO[i] == 0)) continue;
    const int32_t cx = PX[i] >> 8, cy = PY[i] >> 8;
    const uint8_t* A = CAN[PA[i]];
    for (int32_t j = -1; j <= 1; j++)
      for (int32_t k = 0; k < 2; k++) {
        const int32_t x = cx + k, y = cy + j;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int32_t o = (y * W + x) * 3;
        const uint8_t* c = j < 0 ? A : SKIN;
        F[o] = (uint8_t)((c[0] * LR) >> 8);
        F[o + 1] = (uint8_t)((c[1] * LG) >> 8);
        F[o + 2] = (uint8_t)((c[2] * LB) >> 8);
      }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
  PFCanvas::present();
}

void setup() { tables(); }
}  // namespace ParasolTide
