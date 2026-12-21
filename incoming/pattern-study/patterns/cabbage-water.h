// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cabbage Water
// Author:  patternflow-lab
// Lineage: original, pattern round 628
// Twin:    incoming/pattern-study/patterns/cabbage-water.js (the JavaScript is the source of truth)
// Round:   628
//
// The device's copy of Cabbage Water, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the cabbage
// colours a sixteenth of a pH apart, the pH table by an integer log and the
// lamp behind the jar, and takes 48 KB from the heap in one piece: two copies
// of the 32 by 64 grid, the lamp and the frame. A tick spreads the grid once,
// 1920 cells of five reads, drags a thread of it up over each working lead,
// lets it back down in eight columns beside the lead and moves 192 bubbles. A
// frame reads two grid rows for each LED, looks the pH up once and lays bubbles
// and rods over it. The first update() runs 1500 ticks before the panel opens.
// No libm call runs after setup().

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

namespace CabbageWater {
const char* NAME = "Cabbage Water";
const char* const KNOB_LABELS[4] = {"Reversal", "Electrodes", "Buffer", "Salt"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t GW = 32, GH = 64, NG = GW * GH;
constexpr int32_t SG = 4;       // the first grid row of juice
constexpr int32_t SURF = 8;     // the surface, LED row
constexpr int32_t TICK = 16667; // 60 ticks a second
constexpr int32_t PRE = 1500;   // ticks run before the panel opens: twenty-five seconds
constexpr int32_t ME = 6;       // most leads
constexpr int32_t NB = 192;     // bubbles

// the knobs' anchors at -1, 0 and 1
static const int32_t FLA[3] = {36000, 1800, 30};  // ticks between turns of the battery, on average
static const int32_t SRA[3] = {120, 400, 1100};   // acid or alkali a lead makes a tick
static const int32_t BRA[3] = {22, 60, 150};      // the chance of an oxygen bubble a tick, of 256; hydrogen twice
static const int32_t UPA[3] = {40, 70, 120};      // how hard the bubbles drag the juice up, of 256
static const int32_t BGA[3] = {70, 140, 255};     // the chance a bubble is a big one, of 256
static const int32_t BFA[3] = {0, 3, 40};         // acid or alkali the buffer swallows in each cell a tick
static const int32_t DCA[3] = {4096, 640, 320};   // and the share of it the juice takes back, one in so many

// red cabbage from pH 0 to 14
static const int32_t KEY[45] = {
    210, 0,  36,  236, 12, 52,  240, 24,  80,  222, 30,  118, 176, 28,  146, 124, 24,  146, 86,  20,  124,
    52,  16, 100, 34,  38, 132, 16,  84,  170, 6,   150, 176, 28,  196, 112, 100, 220, 40,  196, 226, 18,
    244, 214, 8,
};

float reversalK = 0.0f, electrodesK = 2.0f, bufferK = 0.0f, saltK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint8_t CL[225 * 3];
static int16_t PT[1024];  // how far from neutral, sixteenths of a pH, by size
static bool tablesBuilt = false;
static int32_t* EA = nullptr;  // acid plus, alkali minus
static int32_t* EB = nullptr;
static int32_t* E = nullptr;   // the grid now
static int32_t* T = nullptr;   // the grid being written
static uint8_t* BL = nullptr;  // the lamp behind the jar
static uint8_t* FB = nullptr;  // the frame

static int32_t LX[ME], LY[ME];  // the lead's left column and its tip, Q8
static int32_t LS[ME];          // 0 in the juice, 1 going up, 2 going down, 3 out of the jar
static int32_t LO[ME];          // ticks left out of the jar
static int32_t LW[ME];          // the terminal it is clipped to, 1 or -1
static int32_t CX[ME], AX[ME];  // the middle of its sway, Q8, and how far each way, LEDs
static int32_t CY[ME], AY[ME];  // the middle of its depth and how far it rises and sinks, LEDs
static int32_t PX[ME], PY[ME];  // the two phases, Q8 of 4096 to the turn
static int32_t VX[ME], VY[ME];  // and how fast they turn
static int32_t BX[NB], BY[NB], BV[NB];  // a bubble's column, its top, Q8, and how fast it rises
static uint8_t BS[NB], BA[NB];
static int32_t FO[W];  // foam along the surface

static int32_t init = 0, on = 0, acc = 0, ne = 0, sg = 1, fl = 0, mv = 0;
static uint32_t tk = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }

// log2 of a positive integer, Q8, by squaring: the same in integers on both sides
static int32_t ilog2(uint32_t x) {
  int32_t n = 0;
  while ((x >> (n + 1)) != 0) n++;
  uint32_t m = n >= 15 ? x >> (n - 15) : x << (15 - n);
  int32_t r = n << 8;
  for (int32_t b = 128; b > 0; b >>= 1) {
    m = (m * m) >> 15;
    if (m >= 65536u) {
      m >>= 1;
      r += b;
    }
  }
  return r;
}

static void tables() {
  if (tablesBuilt) return;
  if (!EA) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)NG * 4 * 2 + (size_t)N + (size_t)N * 3);
    if (!m) return;
    EA = (int32_t*)m;
    EB = EA + NG;
    BL = m + NG * 8;
    FB = BL + N;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // the colours, a sixteenth of a pH apart
  for (int32_t k = 0; k < 14; k++)
    for (int32_t j = 0; j < 16; j++)
      for (int32_t c = 0; c < 3; c++) {
        const int32_t a = KEY[k * 3 + c], b = KEY[k * 3 + 3 + c];
        CL[(k * 16 + j) * 3 + c] = (uint8_t)(a + (b - a) * j / 16);
      }
  for (int32_t c = 0; c < 3; c++) CL[224 * 3 + c] = (uint8_t)KEY[42 + c];
  // how far a size of acid or alkali sits from neutral, sixteenths of a pH: a log
  {
    const int32_t l0 = ilog2(3), span = ilog2(3 + 1023) - l0;
    for (int32_t i = 0; i < 1024; i++) PT[i] = (int16_t)(112 * (ilog2((uint32_t)(3 + i)) - l0) / span);
  }
  // the lamp behind the jar: brightest a little above the middle
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = 2 * x - 63, dy = y - 44;
      const int32_t g = 255 - ((dx * dx * 14) >> 10) - ((dy * dy * 11) >> 10);
      BL[y * W + x] = (uint8_t)(g < 112 ? 112 : g);
    }
  memset(EA, 0, (size_t)NG * 4 * 2);
  E = EA;
  T = EB;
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

// a slow path for lead i: a hand sways it from side to side about a middle and lowers and
// raises it, each at its own pace. The jar is first set up with lead i in lane i, plus and
// minus by turns; after that a lead goes back anywhere clear of the others' sway, clipped to
// either terminal so long as both still have a lead.
static void place(int32_t i, bool fr) {
  const int32_t ax = 1 + rndi(28 / ne - 2);
  if (!fr) {
    const int32_t lw = (56 << 8) / ne;
    CX[i] = (4 << 8) + lw * (2 * i + 1) / 2;
    AX[i] = ax;
    LW[i] = (i & 1) ? -1 : 1;
  } else {
    bool ok = false;
    for (int32_t t = 0; t < 16 && !ok; t++) {
      const int32_t c = 4 + ax + rndi(55 - 2 * ax);
      ok = true;
      for (int32_t j = 0; j < ne; j++)
        if (j != i && iabs((CX[j] >> 8) - c) < ax + AX[j] + 5) ok = false;
      if (ok) {
        CX[i] = c << 8;
        AX[i] = ax;
      }
    }
    int32_t pos = 0, neg = 0;
    for (int32_t j = 0; j < ne; j++)
      if (j != i) {
        if (LW[j] > 0) pos++;
        else neg++;
      }
    LW[i] = pos == 0 ? 1 : neg == 0 ? -1 : (rndi(2) ? 1 : -1);
  }
  CY[i] = 64 + rndi(34);
  AY[i] = 12 + rndi(14);
  PX[i] = rndi(4096) << 8;
  PY[i] = rndi(4096) << 8;
  VX[i] = 100 + rndi(200);
  VY[i] = 200 + rndi(300);
}
static inline int32_t pathX(int32_t i) { return CX[i] + AX[i] * (SIN[PX[i] >> 8] >> 6); }
static inline int32_t pathY(int32_t i) { return (CY[i] << 8) + AY[i] * (SIN[PY[i] >> 8] >> 6); }

static void layout() {
  for (int32_t i = 0; i < ne; i++) {
    place(i, false);
    LX[i] = pathX(i);
    LY[i] = pathY(i);
    LS[i] = 0;
  }
}

static bool spare(int32_t i) {
  for (int32_t j = 0; j < ne; j++)
    if (j != i && LW[j] == LW[i]) return true;
  return false;
}

static void tick() {
  // the battery
  const int32_t I = at3(FLA, k1);
  if (fl > I + (I >> 1)) fl = rndi(I);
  if (fl > 0) fl--;
  else {
    sg = -sg;
    fl = (I >> 1) + rndi(I);
  }
  // now and then a lead is lifted out and dipped again elsewhere
  if (mv > 0) mv--;
  else {
    bool busy = false;
    for (int32_t i = 0; i < ne; i++)
      if (LS[i] != 0) busy = true;
    if (!busy) {
      // the hand takes a lead whose terminal keeps another in the juice, when there is one
      int32_t n = 0;
      for (int32_t i = 0; i < ne; i++)
        if (spare(i)) n++;
      int32_t k = rndi(n > 0 ? n : ne);
      for (int32_t i = 0; i < ne; i++)
        if (n == 0 || spare(i)) {
          if (k == 0) {
            LS[i] = 1;
            break;
          }
          k--;
        }
    }
    mv = 900 + rndi(1500);
  }
  const int32_t S = at3(SRA, k4), br = at3(BRA, k4), up = at3(UPA, k4), big = at3(BGA, k4);
  const int32_t bf = at3(BFA, k3), dec = at3(DCA, k3);
  for (int32_t i = 0; i < ne; i++) {
    PX[i] = (PX[i] + VX[i]) & 0xfffff;
    PY[i] = (PY[i] + VY[i]) & 0xfffff;
    if (LS[i] == 1) {
      LY[i] -= 150;
      if (LY[i] < -512) {
        LS[i] = 3;
        LO[i] = 240 + rndi(900);
      }
    } else if (LS[i] == 3) {
      if (--LO[i] <= 0) {
        place(i, true);
        LX[i] = pathX(i);
        LS[i] = 2;
      }
    } else {
      const int32_t py = pathY(i);
      LX[i] = pathX(i);
      if (LS[i] == 0) LY[i] = py;
      else {
        LY[i] += 120;
        if (LY[i] >= py) {
          LY[i] = py;
          LS[i] = 0;
        }
      }
    }
  }
  // the current runs only while both terminals have a lead in the juice
  int32_t pos = 0, neg = 0;
  for (int32_t i = 0; i < ne; i++)
    if ((LY[i] >> 8) >= SURF + 3) {
      if (LW[i] > 0) pos++;
      else neg++;
    }
  on = pos > 0 && neg > 0 ? 1 : 0;
  for (int32_t i = 0; i < ne && on; i++) {
    const int32_t ty = LY[i] >> 8, lx = LX[i] >> 8;
    if (ty < SURF + 3) continue;
    const int32_t q = LW[i] * sg;  // 1 makes acid and oxygen, -1 alkali and hydrogen
    const int32_t gx = (lx + 1) >> 1, gy = ty >> 1;
    E[gy * GW + gx] += q * S;
    E[(gy - 1) * GW + gx] += q * (S >> 1);
    // bubbles off the bare tip
    int32_t r = q < 0 ? br * 2 : br;
    while (r > 0) {
      if (rndi(256) < r) {
        int32_t b = -1;
        for (int32_t k = 0; k < NB; k++)
          if (!BA[k]) {
            b = k;
            break;
          }
        if (b >= 0) {
          BA[b] = 1;
          BS[b] = rndi(256) < big ? 1 : 0;
          const int32_t sd = rndi(2);
          BX[b] = BS[b] ? (sd ? lx + 2 : lx - 2) : sd ? lx + 2 : lx - 1;
          BY[b] = (ty - rndi(3)) << 8;
          BV[b] = 60 + rndi(60);
          if (BS[b]) BV[b] += 30;
        }
      }
      r -= 256;
    }
  }
  // spread to the neighbours, faster along the surface, and fade back to neutral
  for (int32_t gy = SG; gy < GH; gy++)
    for (int32_t gx = 0; gx < GW; gx++) {
      const int32_t i = gy * GW + gx, c = E[i];
      const int32_t l = gx > 0 ? E[i - 1] : c, rr = gx < GW - 1 ? E[i + 1] : c;
      const int32_t u = gy > SG ? E[i - GW] : c, d = gy < GH - 1 ? E[i + GW] : c;
      int32_t n = c + (l + rr + u + d - 4 * c) / 16;
      if (gy <= SG + 1) n += (l + rr - 2 * c) / 4;
      n -= n / dec;
      T[i] = n > bf ? n - bf : n < -bf ? n + bf : 0;
    }
  int32_t* sw = E;
  E = T;
  T = sw;
  // the bubbles drag a thread of juice up from each working tip
  for (int32_t i = 0; i < ne && on; i++) {
    const int32_t ty = LY[i] >> 8;
    if (ty < SURF + 3) continue;
    const int32_t gx = ((LX[i] >> 8) + 1) >> 1, gt = (ty >> 1) - 1;
    for (int32_t c = -1; c <= 1; c++) {
      const int32_t x = gx + c;
      if (x < 0 || x >= GW) continue;
      const int32_t a = c == 0 ? up : up >> 1;
      for (int32_t gy = SG; gy < gt; gy++) {
        const int32_t k = gy * GW + x;
        E[k] += (E[k + GW] - E[k]) * a / 256;
      }
    }
  }
  // and it comes back down a little way out on either side
  for (int32_t i = 0; i < ne && on; i++) {
    if ((LY[i] >> 8) < SURF + 3) continue;
    const int32_t gx = ((LX[i] >> 8) + 1) >> 1, dn = up >> 2;
    for (int32_t c = 3; c <= 6; c++)
      for (int32_t sd = -1; sd <= 1; sd += 2) {
        const int32_t x = gx + sd * c;
        if (x < 0 || x >= GW) continue;
        for (int32_t gy = GH - 1; gy > SG; gy--) {
          const int32_t k = gy * GW + x;
          E[k] += (E[k - GW] - E[k]) * dn / 256;
        }
      }
  }
  // bubbles rise and burst into foam
  for (int32_t b = 0; b < NB; b++) {
    if (!BA[b]) continue;
    BY[b] -= BV[b];
    if (BY[b] < (SURF << 8)) {
      BA[b] = 0;
      const int32_t x = BX[b];
      if (x >= 0 && x < W) FO[x] = FO[x] + 26 > 255 ? 255 : FO[x] + 26;
    }
  }
  for (int32_t x = 0; x < W; x++)
    if (FO[x] > 0) FO[x] -= (FO[x] >> 7) + 1;
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reversalK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &electrodesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bufferK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &saltK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !EA) return;
  k1 = knob256(reversalK, -256, 256);
  k2 = knob256(electrodesK, 0, 1024);
  k3 = knob256(bufferK, -256, 256);
  k4 = knob256(saltK, -256, 256);
  const int32_t n = 2 + ((k2 + 128) >> 8);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ne = n;
    layout();
    const int32_t I = at3(FLA, k1);
    fl = (I >> 1) + rndi(I);
    mv = PRE + 600 + rndi(1800);
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  if (n != ne) {
    ne = n;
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

// a grid row read at panel column x, four times over: a quarter of the way to the neighbour
static inline int32_t wide(int32_t r, int32_t x) {
  const int32_t k = x >> 1, c = E[r + k];
  if (x & 1) return 3 * c + (k < GW - 1 ? E[r + k + 1] : c);
  return (k > 0 ? E[r + k - 1] : c) + 3 * c;
}

// add white light to a bubble in column x, one LED wide or two, its top at y, Q8; it is
// shared between the two rows it straddles so it rises smoothly, and stays in its column
static void pearl(int32_t x, int32_t y, int32_t v, int32_t wd) {
  const int32_t iy = y >> 8, fy = y & 255;
  for (int32_t j = 0; j < 2; j++) {
    const int32_t yy = iy + j;
    if (yy < SURF || yy >= H) continue;
    const int32_t w = ((j ? fy : 256 - fy) * v) >> 8;
    for (int32_t i = 0; i < wd; i++) {
      const int32_t xx = x + i;
      if (xx < 0 || xx >= W) continue;
      const int32_t o = (yy * W + xx) * 3;
      const int32_t r = FB[o] + w, g = FB[o + 1] + w, bb = FB[o + 2] + w + (w >> 4);
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !EA || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the air over the jar
  for (int32_t y = 0; y < SURF; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      FB[o] = 7;
      FB[o + 1] = 6;
      FB[o + 2] = 11;
    }
  // the juice, its colour by pH, lit from behind
  for (int32_t y = SURF; y < H; y++) {
    const int32_t half = (2 * y - 1) >> 2;
    const int32_t g0 = half < SG ? SG : half;
    const int32_t g1 = half + 1 > GH - 1 ? GH - 1 : half + 1 < SG ? SG : half + 1;
    const int32_t w1 = (y & 1) ? 1 : 3, w0 = 4 - w1;
    const int32_t r0 = g0 * GW, r1 = g1 * GW;
    for (int32_t x = 0; x < W; x++) {
      const int32_t v = w0 * wide(r0, x) + w1 * wide(r1, x);
      int32_t a = iabs(v) >> 8;
      if (a > 1023) a = 1023;
      const int32_t ph = v > 0 ? 112 - PT[a] : 112 + PT[a];
      const int32_t p = y * W + x, o = p * 3, c = ph * 3, l = BL[p];
      int32_t rr = (CL[c] * l) >> 8, gg = (CL[c + 1] * l) >> 8, bb = (CL[c + 2] * l) >> 8;
      if (y == SURF) {
        rr += 40;
        gg += 40;
        bb += 46;
      }
      FB[o] = (uint8_t)(rr > 255 ? 255 : rr);
      FB[o + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      FB[o + 2] = (uint8_t)(bb > 255 ? 255 : bb);
    }
  }
  // foam on the surface
  for (int32_t x = 0; x < W; x++) {
    const int32_t f = FO[x];
    if (f == 0) continue;
    int32_t o = ((SURF - 1) * W + x) * 3;
    FB[o] = (uint8_t)(7 + ((f * 190) >> 8));
    FB[o + 1] = (uint8_t)(6 + ((f * 190) >> 8));
    FB[o + 2] = (uint8_t)(11 + ((f * 200) >> 8));
    if (f > 140) {
      o = ((SURF - 2) * W + x) * 3;
      const int32_t g = f - 140;
      FB[o] = (uint8_t)(7 + ((g * 170) >> 8));
      FB[o + 1] = (uint8_t)(6 + ((g * 170) >> 8));
      FB[o + 2] = (uint8_t)(11 + ((g * 180) >> 8));
    }
  }
  // bubbles
  for (int32_t b = 0; b < NB; b++) {
    if (!BA[b]) continue;
    if (BS[b]) pearl(BX[b], BY[b], 210, 2);
    else pearl(BX[b], BY[b], 190, 1);
  }
  // the leads, graphite rods with the juice in front of them below the surface
  for (int32_t i = 0; i < ne; i++) {
    const int32_t ty = LY[i] >> 8, x = LX[i] >> 8;
    for (int32_t y = 0; y <= ty && y < H; y++) {
      for (int32_t c = 0; c < 2; c++) {
        if (y >= ty - 1 && c == 1) continue;
        const int32_t o = (y * W + x + c) * 3;
        const int32_t base = c ? 54 : 24;
        if (y < SURF) {
          FB[o] = (uint8_t)base;
          FB[o + 1] = (uint8_t)base;
          FB[o + 2] = (uint8_t)(base + 6);
        } else {
          FB[o] = (uint8_t)(base + (FB[o] >> 2));
          FB[o + 1] = (uint8_t)(base + (FB[o + 1] >> 2));
          FB[o + 2] = (uint8_t)(base + 6 + (FB[o + 2] >> 2));
        }
      }
    }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, FB[o], FB[o + 1], FB[o + 2]);
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace CabbageWater
