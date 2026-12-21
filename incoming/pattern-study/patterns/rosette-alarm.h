// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rosette Alarm
// Author:  patternflow-lab
// Lineage: original, pattern round 643; wound-triggered systemic calcium waves in Arabidopsis (Toyota et al., Science 2018)
// Twin:    incoming/pattern-study/patterns/rosette-alarm.js (the JavaScript is the source of truth)
// Round:   643
//
// The device's copy of Rosette Alarm, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the glow's
// curve and colours, a table of the leaf's own colours by part and edge, and
// takes about 164 KB from the heap in one piece: the state of the 288 leaves
// of twelve plants and their notches, the soil's colour, and for each LED
// which leaf it shows, where on it and its colour.
// A tick works out every leaf's shape, about 288 small sums, and walks the
// caterpillars: an integer square root for each of their seven segments, and
// once in a while a look over every leaf for the next one to eat. A bite that
// fires walks the plant's 24 leaves, and the other plants when the alarm goes
// through the air. A frame draws each leaf as its stalk and its blade, each
// over its own box with row bounds stepped from row to row; it reads the
// leaf's half width from a table made once a frame for every half LED along
// it, tests an LED against a bite only when that half has one near, youngest
// leaf last. Then it colours each LED once from the leaf it ended on, works
// out a wave only on a leaf whose wave has not yet dimmed, and draws the
// caterpillars over boxes of seven by seven LEDs. The first update() runs
// 1800 ticks before the panel opens. work.ts puts a frame at about 12 ms on
// the board when the Lab opens it and 16.6 ms with Larvae at 4.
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

namespace RosetteAlarm {
const char* NAME = "Rosette Alarm";
const char* const KNOB_LABELS[4] = {"Reach", "Larvae", "Spiral", "Age"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 1800;    // ticks run before the panel opens: thirty seconds
constexpr int32_t NP = 12;       // most plants
constexpr int32_t LN = 24;       // the leaves of one plant over its life: two seed leaves, then 22 true ones
constexpr int32_t NLIFE = 22;
constexpr int32_t NL = NP * LN;
constexpr int32_t NBI = 8;   // the notches a leaf can take before it is eaten up
constexpr int32_t NC = 15;   // most caterpillars
static const int32_t NCT[5] = {1, 3, 6, 10, 15};  // caterpillars at Larvae 0..4
constexpr int32_t NS = 7;    // a caterpillar's segments, head first
// a plant's clock, in ticks: the seed leaves alone, a leaf every PL, growing for GRW, living LIFE,
// yellowing for YEL; the seed leaves go once the sixth true leaf is out
constexpr int32_t SPR = 300, PL = 420, GRW = 2100, LIFE = 5460, YEL = 840, COTL = SPR + 6 * PL;
constexpr int32_t DEATH = SPR + (NLIFE - 1) * PL + LIFE + YEL;
constexpr int32_t REFR = 480;  // ticks before a leaf can fire again
// how many ticks the wave takes over a LED, times 256: along a vein, through the blade, through the air
constexpr int32_t KV = 640, KB = 3840, KAIR = 1536, HOP = 20;
constexpr int32_t GT = 400;       // ticks a passing wave glows
constexpr int32_t BRM = 150;      // a notch's full radius, of the leaf's half width
constexpr int32_t JLEAVE = 1200;  // the bitterness that sends a caterpillar off

// the knobs' anchors at -1, 0 and 1
static const int32_t DIVA[3] = {2048, 1565, 1024};   // the angle between leaves, 4096 to the turn
static const int32_t LSA[3] = {90, 256, 420};        // how long the leaves grow, of 256
static const int32_t NPA[3] = {3072, 1536, 640};     // plants, Q8
static const int32_t LRA[3] = {768, 6144, 16384};    // how far the wave goes in the bitten leaf, LEDs Q8
static const int32_t SIGA[3] = {0, 800, 2600};       // the widest angle between leaves that share the alarm
static const int32_t SAKA[3] = {0, 240, 256};        // how strong it arrives there
static const int32_t JWA[3] = {350, 900, 2000};      // the bitterness a wave leaves in the bitten leaf
static const int32_t JSA[3] = {0, 1100, 1600};       // and in the leaves it reaches

// a leaf's half width along its length, of its widest, in 64 steps from base to tip: a stalk to a
// third of the way, then a spoon of a blade widest two thirds of the way out; and a seed leaf's
static const int16_t HT[65] = {0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,
                               0,   0,   0,   33,  56,  75,  91,  106, 120, 132, 144, 156, 166, 176, 186, 195, 203,
                               211, 218, 225, 231, 236, 241, 245, 249, 251, 254, 255, 256, 256, 255, 253, 251, 248,
                               243, 238, 232, 225, 216, 207, 195, 183, 168, 152, 132, 109, 77,  0};
static const int16_t HC[65] = {0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,   0,
                               0,   0,   0,   0,   0,   0,   0,   0,   0,   72,  117, 143, 163, 178, 191, 202, 212,
                               220, 227, 233, 238, 243, 246, 249, 252, 254, 255, 256, 256, 256, 255, 253, 251, 248,
                               245, 241, 236, 231, 224, 217, 208, 198, 187, 173, 156, 134, 103, 0};
// how long each true leaf grows, of the longest: the first ones small, the last ones a little shorter
static const int32_t HB[22] = {120, 140, 165, 188, 208, 224, 236, 246, 252, 256, 256,
                               256, 256, 252, 248, 242, 236, 228, 220, 212, 204, 196};
// 65536 over a half width, in steps of an eighth of a LED, so a LED's nearness to the margin needs no division
static int32_t RT[512];
// a caterpillar's segments, head first: radius, LEDs Q8
static const int32_t RS[NS] = {380, 440, 460, 460, 440, 390, 300};

float reachK = 0.0f, larvaeK = 2.0f, spiralK = 0.0f, ageK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t GC[GT + 1];  // how a passing wave glows, of 256, by the ticks since it passed
static int32_t CLT[1024];  // a leaf's own colour, 0xRRGGBB: blade, midrib, vein, stalk, by the edge
static const int32_t VN[4] = {0, 2, 1, 2};  // how much of the green thread each part keeps, of 64
static int32_t GLO[256];  // the glow's colour by how strong it is, 0xRRGGBB
static bool tablesBuilt = false;

// leaves, a plant's 24 one after the other
static int32_t* JT = nullptr;   // a leaf's own small turn, 4096 to the turn
static int32_t* LV = nullptr;   // and its own length, of 256
static int32_t* NB = nullptr;   // notches
static int32_t* WT = nullptr;   // the tick of the last bite that fired
static int32_t* WF = nullptr;   // where it was, along of 256 and across of the half width
static int32_t* WV = nullptr;
static int32_t* WD = nullptr;   // the ticks the wave took from the wound to the midrib
static int32_t* WR = nullptr;   // how far it goes in the leaf, LEDs Q8
static int32_t* WI = nullptr;   // and 512 << 16 over that
static int32_t* ST = nullptr;   // the tick the wave reaches the leaf's base from elsewhere
static int32_t* SA = nullptr;   // and how strong, of 256
static int32_t* J = nullptr;    // how bitter the leaf is, of 4096
static int32_t* LL = nullptr;   // this tick: length, LEDs Q8, 0 when the leaf is not there
static int32_t* LW = nullptr;   // widest half width
static int32_t* LA = nullptr;   // which way it points
static int32_t* LX = nullptr;   // as a vector, Q14
static int32_t* LY = nullptr;
static int32_t* LYE = nullptr;  // how yellow, of 256
static int32_t* LIV = nullptr;  // 64 << 16 over the length
static int32_t* LPW = nullptr;  // the stalk's half width
static int32_t* LPU = nullptr;  // where the stalk ends, LEDs Q8
static int32_t* LBR = nullptr;  // how bright it shows, of 256
static int32_t* LCA = nullptr;  // this frame: how a leaf's red shows through its violet, brightness and yellow,
static int32_t* LCR = nullptr;  // as red times LCA plus LCR, Q16
static int32_t* LCG = nullptr;
static int32_t* LCB = nullptr;
static int32_t* LGF = nullptr;  // and whether its own wave shows (1), the plant's (2), any glow (4)
static uint8_t* EG = nullptr;   // eaten up or fallen
static int16_t* BU = nullptr;   // a notch's middle, along the leaf of 256 and across it of the half width
static int16_t* BV = nullptr;
static int16_t* BR = nullptr;   // and its radius, of the half width
// the frame
static int32_t* SG = nullptr;   // the soil's colour, 0xRRGGBB
static int32_t* FB = nullptr;   // the colour, 0xRRGGBB
static int16_t* PK = nullptr;   // which leaf a LED shows, -1 the soil
static int16_t* PU = nullptr;   // where on it, LEDs Q8 along and across
static int16_t* PV = nullptr;
static uint8_t* PE = nullptr;   // how near the margin, of 256

// plants
static uint8_t PA[NP];  // growing
static int32_t PX[NP], PY[NP];  // where, LEDs Q8
static int32_t PB[NP];  // the tick it came up
static int32_t PR[NP];  // which way its seed leaves point, 4096 to the turn
static int32_t PS[NP];  // how big it grows, of 256
// caterpillars
static int32_t CX[NC * NS], CY[NC * NS];  // segments, LEDs Q8
static int32_t CK[NC];  // the leaf it is after, -1 none
static int32_t CM[NC];  // 0 crawling, 1 eating
static int32_t CT[NC];  // where on the leaf, along of 256
static int32_t CS[NC];  // and which side, -1 or 1
static int32_t CB[NC];  // the notch it is eating
static int32_t CP[NC];  // the phase of its crawl
static int32_t CG[NC];  // how full its gut is, of 256
static int32_t CW[NC];  // ticks before it looks for a leaf again
static int32_t CTX[NC], CTY[NC];  // where it wanders when it has no leaf

static int32_t init = 0, acc = 0, tk = 0, nc = 0, np = 0, mx = 0, my = 0;
static uint32_t rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t dv = 1565, lf = 4096, lr = 6144, sig = 600, sak = 220, air = 0, jw = 900, js = 1100;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

// the square root of a non-negative integer, rounded down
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

static inline uint32_t hash2(int32_t a, int32_t b) {
  uint32_t h = (uint32_t)a * 374761393u + (uint32_t)b * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}

static void tables() {
  if (tablesBuilt) return;
  if (!JT) {
    const size_t leaf32 = (size_t)NL * 4 * 27, notch = (size_t)NL * NBI * 2 * 3;
    const size_t px = (size_t)N * (4 * 2 + 2 * 3 + 1);
    uint8_t* m = (uint8_t*)PFMem::alloc(leaf32 + notch + px + (size_t)NL);
    if (!m) return;
    int32_t* q = (int32_t*)m;
    int32_t** L32[27] = {&JT, &LV, &NB, &WT, &WF, &WV, &WD, &WR, &WI, &ST, &SA, &J, &LL, &LW,
                         &LA, &LX, &LY, &LYE, &LIV, &LPW, &LPU, &LBR, &LCA, &LCR, &LCG, &LCB, &LGF};
    for (int32_t i = 0; i < 27; i++) {
      *L32[i] = q;
      q += NL;
    }
    SG = q;
    FB = SG + N;
    int16_t* h = (int16_t*)(FB + N);
    BU = h;
    BV = BU + NL * NBI;
    BR = BV + NL * NBI;
    PK = BR + NL * NBI;
    PU = PK + N;
    PV = PU + N;
    PE = (uint8_t*)(PV + N);
    EG = PE + N;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // how a passing wave glows: up in a fifth of a second, then down by a little over a hundredth each tick
  {
    int32_t v = 256 << 16;
    for (int32_t t = 0; t < GT; t++) {
      if (t < 12)
        GC[t] = (int16_t)((t + 1) * 256 / 12);
      else {
        GC[t] = (int16_t)(v >> 16);
        v -= (v * 48) >> 12;
      }
    }
  }
  GC[GT] = 0;
  // a leaf's own colour by what part of it an LED shows and how near its edge
  for (int32_t c = 0; c < 4; c++)
    for (int32_t e = 0; e < 256; e++) {
      int32_t r = 150 - ((e * 92) >> 8), g = 20 - ((e * 12) >> 8), b = 46 - ((e * 22) >> 8);
      if (c == 1) {
        r += 26;
        g += 10;
        b += 16;
      } else if (c == 2) {
        r = (r * 13) >> 4;
        b = (b * 14) >> 4;
      } else if (c == 3) {
        r = 74;
        g = 12;
        b = 30;
      }
      if (e >= 200) {
        const int32_t f = 256 - (e - 200) * 3;
        r = (r * f) >> 8;
        g = (g * f) >> 8;
        b = (b * f) >> 8;
      }
      CLT[(c << 8) | e] = (r << 16) | (g << 8) | b;
    }
  // the glow's colour by how strong it is, green to near white
  for (int32_t g = 0; g < 256; g++) {
    int32_t r, gg, b;
    if (g <= 140) {
      r = 6 * g / 140;
      gg = 200 * g / 140;
      b = 72 * g / 140;
    } else {
      const int32_t q = (g - 140) * 256 / 115;
      r = 6 + ((204 * q) >> 8);
      gg = 200 + ((55 * q) >> 8);
      b = 72 + ((118 * q) >> 8);
    }
    GLO[g] = (r << 16) | (gg << 8) | b;
  }
  for (int32_t j = 0; j < 512; j++) RT[j] = 65536 / ((j << 3) + 4);
  // the soil: a grain a LED from two hashed lattices, and its colour by the grain
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t a = (int32_t)(hash2(x, y) & 255), b = (int32_t)(hash2((x >> 1) + 57, (y >> 1) + 13) & 255);
      const int32_t g = (a * 3 + b * 5) >> 3;
      SG[y * W + x] = ((8 + ((g * 12) >> 8)) << 16) | ((6 + ((g * 8) >> 8)) << 8) | (5 + ((g * 5) >> 8));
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

static void knobs() {
  dv = at3(DIVA, k3);
  lf = (4608 * at3(LSA, k4)) >> 8;
  np = (at3(NPA, k4) + 128) >> 8;
  lr = at3(LRA, k1);
  sig = at3(SIGA, k1);
  sak = at3(SAKA, k1);
  air = k1 > 80 ? (k1 - 80) * 12800 / 176 : 0;
  jw = at3(JWA, k1);
  js = at3(JSA, k1);
  nc = NCT[(k2 + 128) >> 8];
}

// a seedling comes up in the widest gap between the plants growing
static void sprout(int32_t p, int32_t born) {
  PA[p] = 0;
  int32_t bx = 0, by = 0, bs = -1;
  for (int32_t t = 0; t < 20; t++) {
    const int32_t x = (2 + rndi(61)) << 8, y = (2 + rndi(125)) << 8;
    int32_t m = 2 * imin(imin(x, (W << 8) - x), imin(y, (H << 8) - y));
    for (int32_t q = 0; q < NP; q++) {
      if (!PA[q]) continue;
      const int32_t dx = x - PX[q], dy = y - PY[q];
      const int32_t d = isqrt(dx * dx + dy * dy);
      if (d < m) m = d;
    }
    if (m > bs) {
      bs = m;
      bx = x;
      by = y;
    }
  }
  PX[p] = bx;
  PY[p] = by;
  PB[p] = born;
  PR[p] = rndi(4096);
  PS[p] = 216 + rndi(64);
  for (int32_t n = 0; n < LN; n++) {
    const int32_t k = p * LN + n;
    JT[k] = rndi(65) - 32;
    LV[k] = 232 + rndi(49);
    EG[k] = 0;
    NB[k] = 0;
    WT[k] = -100000;
    ST[k] = -100000;
    SA[k] = 0;
    J[k] = 0;
  }
  PA[p] = 1;
}

static void plants() {
  for (int32_t p = 0; p < NP; p++) {
    if (p >= np) {
      PA[p] = 0;
      continue;
    }
    if (!PA[p] || tk - PB[p] >= DEATH) sprout(p, tk);
  }
}

// every leaf's shape this tick
static void shape() {
  for (int32_t p = 0; p < NP; p++)
    for (int32_t n = 0; n < LN; n++) {
      const int32_t k = p * LN + n;
      LL[k] = 0;
      if (!PA[p] || EG[k]) continue;
      int32_t age, f, life, a, grw;
      if (n < 2) {
        age = tk - PB[p];
        f = (lf * 60) >> 8;
        life = COTL;
        grw = 600;
        a = PR[p] + n * 2048;
      } else {
        age = tk - PB[p] - SPR - (n - 2) * PL;
        f = (lf * HB[n - 2]) >> 8;
        life = LIFE;
        grw = GRW;
        a = PR[p] + 1024 + (n - 2) * dv;
      }
      if (age < 0) continue;
      int32_t ye = 0;
      if (age >= life) {
        ye = (age - life) * 256 / YEL;
        if (ye >= 256) {
          EG[k] = 1;
          continue;
        }
      }
      f = (((f * PS[p]) >> 8) * LV[k]) >> 8;
      int32_t gr = 256;
      if (age < grw) {
        const int32_t q = age * 256 / grw;
        gr = (q * (512 - q)) >> 8;
      }
      const int32_t L = (f * gr) >> 8;
      if (L < 96) continue;
      a = (a + JT[k]) & 4095;
      const int32_t wd = (L * (n < 2 ? 120 : 80)) >> 8;
      LL[k] = L;
      LW[k] = wd;
      LA[k] = a;
      LX[k] = COS(a);
      LY[k] = SIN[a];
      LYE[k] = ye;
      LIV[k] = (64 << 16) / L;
      const int32_t pw = (wd * 72) >> 8;
      LPW[k] = pw < 60 ? 60 : pw > 110 ? 110 : pw;
      LPU[k] = (L * (n < 2 ? 102 : 80)) >> 8;
      // the young leaves on top show brighter than the old ones under them
      LBR[k] = 256 - (age < life ? age : life) * 96 / life;
    }
}

// a point on a leaf's margin, along of 256, on side sd, off LEDs Q8 in from the edge, into mx, my
static void margin(int32_t k, int32_t tb, int32_t sd, int32_t off) {
  const int32_t p = k / LN, L = LL[k], wd = LW[k], dx = LX[k], dy = LY[k];
  const int32_t u = (tb * L) >> 8;
  int32_t hw = (((k - p * LN < 2 ? HC : HT)[tb >> 2] * wd) >> 8) - off;
  if (hw < 0) hw = 0;
  const int32_t v = sd * hw;
  mx = PX[p] + ((dx * u - dy * v) >> 14);
  my = PY[p] + ((dy * u + dx * v) >> 14);
}

// a bite at (bu, bv) on leaf k starts a wave
static void fire(int32_t k, int32_t bu, int32_t bv) {
  const int32_t p = k / LN, L = LL[k], wd = LW[k];
  const int32_t av = bv < 0 ? -bv : bv;
  WT[k] = tk;
  WF[k] = bu;
  WV[k] = bv;
  WD[k] = (((av * wd) >> 8) * KB) >> 16;
  WR[k] = lr;
  WI[k] = (512 << 16) / lr;
  const int32_t j0 = J[k] + jw;
  J[k] = j0 > 4096 ? 4096 : j0;
  const int32_t d0 = WD[k] + ((((bu * L) >> 8) * KV) >> 16);
  // on into the leaves that point near the same way, through the veins they share
  if (sig > 0) {
    const int32_t a0 = LA[k];
    for (int32_t n = 0; n < LN; n++) {
      const int32_t j = p * LN + n;
      if (j == k || LL[j] == 0 || tk - ST[j] < REFR) continue;
      int32_t d = (LA[j] - a0) & 4095;
      if (d > 2048) d = 4096 - d;
      if (d >= sig) continue;
      const int32_t a = (((sig - d) << 8) / sig * sak) >> 8;
      if (a < 16) continue;
      ST[j] = tk + d0 + HOP;
      SA[j] = a;
      const int32_t jj = J[j] + ((a * js) >> 8);
      J[j] = jj > 4096 ? 4096 : jj;
    }
  }
  // and through the air to the plants nearby
  if (air > 0)
    for (int32_t q = 0; q < NP; q++) {
      if (q == p || !PA[q]) continue;
      const int32_t dx = PX[q] - PX[p], dy = PY[q] - PY[p];
      const int32_t d = isqrt(dx * dx + dy * dy);
      if (d >= air) continue;
      const int32_t a = (air - d) * 220 / air;
      if (a < 16) continue;
      const int32_t t0 = tk + d0 + HOP + ((d * KAIR) >> 16);
      for (int32_t n = 0; n < LN; n++) {
        const int32_t j = q * LN + n;
        if (LL[j] == 0 || tk - ST[j] < REFR) continue;
        ST[j] = t0;
        SA[j] = a;
        const int32_t jj = J[j] + ((a * js) >> 8);
        J[j] = jj > 4096 ? 4096 : jj;
      }
    }
}

// a caterpillar picks the nearest leaf that is not bitter and not taken
static void choose(int32_t c) {
  const int32_t hx = CX[c * NS], hy = CY[c * NS];
  int32_t best = -1, bc = 0x7fffffff;
  for (int32_t k = 0; k < NL; k++) {
    const int32_t L = LL[k];
    if (L < 640 || LYE[k] > 0 || NB[k] >= NBI) continue;
    const int32_t p = k / LN, u = (L * 150) >> 8;
    const int32_t ex = PX[p] + ((LX[k] * u) >> 14), ey = PY[p] + ((LY[k] * u) >> 14);
    int32_t cost = ((iabs(ex - hx) + iabs(ey - hy)) >> 1) + J[k] * 6 + rndi(4096);
    for (int32_t o = 0; o < nc; o++) {
      const int32_t ko = CK[o];
      if (o != c && ko >= 0) cost += ko == k ? 8192 : ko / LN == p ? 3072 : 0;
    }
    if (cost < bc) {
      bc = cost;
      best = k;
    }
  }
  CK[c] = best;
  CM[c] = 0;
  if (best >= 0) {
    CT[c] = 130 + rndi(100);
    CS[c] = (rnd() & 1) ? 1 : -1;
  } else {
    CTX[c] = (4 + rndi(56)) << 8;
    CTY[c] = (4 + rndi(120)) << 8;
    CW[c] = 90;
  }
}

static void cats() {
  for (int32_t c = 0; c < nc; c++) {
    const int32_t b = c * NS;
    int32_t k = CK[c];
    if (k >= 0 && (LL[k] == 0 || LYE[k] > 0)) {
      k = CK[c] = -1;
      CM[c] = 0;
      CW[c] = 0;
    }
    if (k < 0 && --CW[c] <= 0) {
      choose(c);
      k = CK[c];
    }
    CP[c] = (CP[c] + 70) & 4095;
    int32_t hx = CX[b], hy = CY[b];
    if (CM[c] == 1) {
      // chewing: the notch grows and the head sits in it
      const int32_t bi = k * NBI + CB[c];
      int32_t br = BR[bi];
      if (br < BRM) {
        br = br + 2 > BRM ? BRM : br + 2;
        BR[bi] = (int16_t)br;
      }
      if (CG[c] < 256) CG[c] += 2;
      margin(k, CT[c] + ((SIN[((uint32_t)tk * 300u + (uint32_t)c * 911u) & 4095] * 6) >> 14), CS[c],
             (((br * LW[k]) >> 8) * 200) >> 8);
      hx = mx;
      hy = my;
      if (br >= BRM) {
        if (NB[k] >= NBI) {
          EG[k] = 1;
          CK[c] = -1;
          CM[c] = 0;
          CW[c] = 0;
        } else if (J[k] > JLEAVE && (rnd() & 1))
          choose(c);
        else {
          CT[c] -= 34;
          if (CT[c] < 80) {
            CT[c] = 150 + rndi(90);
            CS[c] = -CS[c];
          }
          CM[c] = 0;
        }
      }
    } else {
      if (CG[c] > 0 && (tk & 7) == 0) CG[c]--;
      int32_t tx, ty;
      if (k >= 0) {
        margin(k, CT[c], CS[c], 64);
        tx = mx < 0 ? 0 : mx > W << 8 ? W << 8 : mx;
        ty = my < 0 ? 0 : my > H << 8 ? H << 8 : my;
      } else {
        tx = CTX[c];
        ty = CTY[c];
      }
      const int32_t dx = tx - hx, dy = ty - hy, d = isqrt(dx * dx + dy * dy);
      if (k >= 0 && d < 128) {
        // a new notch, and the wound fires unless the leaf has just fired
        if (NB[k] < NBI) {
          const int32_t i = NB[k]++, bi = k * NBI + i;
          CB[c] = i;
          BU[bi] = (int16_t)CT[c];
          BV[bi] = (int16_t)(CS[c] * (k - (k / LN) * LN < 2 ? HC : HT)[CT[c] >> 2]);
          BR[bi] = 0;
          CM[c] = 1;
          if (tk - WT[k] >= REFR) fire(k, BU[bi], BV[bi]);
        } else {
          EG[k] = 1;
          CK[c] = -1;
          CW[c] = 0;
        }
      } else if (d > 0) {
        // the head goes in pulses, swaying
        const int32_t sp = (14 * (256 + (SIN[CP[c]] >> 6))) >> 8;
        const int32_t sw = (SIN[(CP[c] * 2 + c * 700) & 4095] * 3) >> 14;
        if (d <= sp) {
          hx = tx;
          hy = ty;
        } else {
          hx += (dx * sp - dy * sw) / d;
          hy += (dy * sp + dx * sw) / d;
        }
      }
    }
    CX[b] = hx < 0 ? 0 : hx > W << 8 ? W << 8 : hx;
    CY[b] = hy < 0 ? 0 : hy > H << 8 ? H << 8 : hy;
    // the body follows the head
    for (int32_t i = 1; i < NS; i++) {
      const int32_t j = b + i;
      const int32_t dx = CX[j] - CX[j - 1], dy = CY[j] - CY[j - 1];
      const int32_t d = isqrt(dx * dx + dy * dy);
      const int32_t g = CM[c] ? 290 : 330 + ((SIN[(CP[c] - i * 585) & 4095] * 46) >> 14);
      if (d > g) {
        CX[j] = CX[j - 1] + dx * g / d;
        CY[j] = CY[j - 1] + dy * g / d;
      }
    }
  }
}

static void tick() {
  plants();
  shape();
  if ((tk & 7) == 0)
    for (int32_t k = 0; k < NL; k++) J[k] -= J[k] >> 8;
  cats();
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &larvaeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &spiralK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &ageK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !JT) return;
  k1 = knob256(reachK, -256, 256);
  k2 = knob256(larvaeK, 0, 1024);
  k3 = knob256(spiralK, -256, 256);
  k4 = knob256(ageK, -256, 256);
  knobs();
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    for (int32_t p = 0; p < np; p++) sprout(p, -(2400 + rndi(10800)));
    // a caterpillar starts by each plant in turn
    for (int32_t c = 0; c < NC; c++) {
      const int32_t p = c % np, a = rndi(4096);
      const int32_t x = PX[p] + ((COS(a) * 2048) >> 14), y = PY[p] + ((SIN[a] * 2048) >> 14);
      for (int32_t i = 0; i < NS; i++) {
        CX[c * NS + i] = x + ((COS(a) * i * 330) >> 14);
        CY[c * NS + i] = y + ((SIN[a] * i * 330) >> 14);
      }
      CK[c] = -1;
      CW[c] = 0;
      CP[c] = rndi(4096);
    }
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// a leaf's half width and 65536 over it, half a LED at a time along it, and which of its bites
// lie within reach of each half, a bit a bite; and how near its midrib an LED can be and still lie
// by one
static int32_t HWS[80], RHS[80], NM[80];
static int32_t NV = 0;
static int32_t NBX[NBI], NBY[NBI], NR2[NBI], NE2[NBI];

// the LEDs of leaf k from u0 to u1 along it, none wider than m: which leaf each shows and where on it
static void span(int32_t k, int32_t u0, int32_t u1, int32_t m) {
  const int32_t p = k / LN, cx = PX[p], cy = PY[p], dx = LX[k], dy = LY[k];
  const int32_t M = (m + 1) << 14;
  // its box, from the four corners
  const int32_t ax = cx + ((dx * u0) >> 14), ay = cy + ((dy * u0) >> 14);
  const int32_t bx = cx + ((dx * u1) >> 14), by = cy + ((dy * u1) >> 14);
  const int32_t ox = ((iabs(dy) * m) >> 14) + 128, oy = ((iabs(dx) * m) >> 14) + 128;
  int32_t x0 = ((ax < bx ? ax : bx) - ox) >> 8, x1 = ((ax > bx ? ax : bx) + ox) >> 8;
  int32_t y0 = ((ay < by ? ay : by) - oy) >> 8, y1 = ((ay > by ? ay : by) + oy) >> 8;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  if (x0 > x1 || y0 > y1) return;
  // a row's LEDs that can fall within the part's length and width: bounds on where they lie from
  // the plant, LEDs Q16, each a start at the top row and a step a row; a leaf within four degrees
  // of upright or level is bounded that way by its box alone
  const int32_t ry0 = (y0 << 8) + 128 - cy;
  const bool uo = dx >= 1024 || dx <= -1024, vo = dy >= 1024 || dy <= -1024;
  int32_t ua = 0, ub = 0, su = 0, va = 0, vb = 0, sv = 0;
  if (uo) {
    ua = (((u0 << 14) - ry0 * dy) / dx) << 8;
    ub = (((u1 << 14) - ry0 * dy) / dx) << 8;
    su = -((dy << 16) / dx);
    if (dx < 0) {
      const int32_t t = ua;
      ua = ub;
      ub = t;
    }
  }
  if (vo) {
    va = ((ry0 * dx - M) / dy) << 8;
    vb = ((ry0 * dx + M) / dy) << 8;
    sv = (dx << 16) / dy;
    if (dy < 0) {
      const int32_t t = va;
      va = vb;
      vb = t;
    }
  }
  const int32_t sdu = dx << 8, sdv = dy << 8;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t ry = (y << 8) + 128 - cy;
    int32_t xa = x0, xb = x1;
    if (uo) {
      const int32_t a = ((ua >> 8) + cx - 130) >> 8, b = ((ub >> 8) + cx - 126) >> 8;
      if (a > xa) xa = a;
      if (b < xb) xb = b;
      ua += su;
      ub += su;
    }
    if (vo) {
      const int32_t a = ((va >> 8) + cx - 130) >> 8, b = ((vb >> 8) + cx - 126) >> 8;
      if (a > xa) xa = a;
      if (b < xb) xb = b;
      va += sv;
      vb += sv;
    }
    const int32_t rx0 = (xa << 8) + 128 - cx;
    int32_t ru = rx0 * dx + ry * dy, rv = ry * dx - rx0 * dy;
    for (int32_t x = xa; x <= xb; x++, ru += sdu, rv -= sdv) {
      const int32_t u = ru >> 14;
      if (u < u0 || u >= u1) continue;
      const int32_t i = u >> 7, hw = HWS[i], v = rv >> 14, av = v < 0 ? -v : v;
      if (av > hw) continue;
      int32_t e = (av * RHS[i]) >> 8;
      bool hole = false;
      uint32_t mk = (uint32_t)NM[i];
      if (mk != 0 && av > NV)
        for (int32_t j = 0; mk != 0; j++, mk >>= 1) {
          if ((mk & 1) == 0) continue;
          const int32_t ex = u - NBX[j], ey = v - NBY[j], d2 = ex * ex + ey * ey;
          if (d2 < NR2[j]) {
            hole = true;
            break;
          }
          if (d2 < NE2[j]) e = 250;
        }
      if (hole) continue;
      const int32_t q = y * W + x;
      PK[q] = (int16_t)k;
      PU[q] = (int16_t)u;
      PV[q] = (int16_t)v;
      PE[q] = (uint8_t)(e > 255 ? 255 : e);
    }
  }
}

// the leaves, oldest first so the young ones lie on top, each as its stalk and its blade
static void raster() {
  memset(PK, 0xff, (size_t)N * 2);
  for (int32_t p = 0; p < NP; p++) {
    if (!PA[p]) continue;
    for (int32_t n = 0; n < LN; n++) {
      const int32_t k = p * LN + n, L = LL[k];
      if (L == 0) continue;
      const int32_t wd = LW[k], iv = LIV[k], pw = LPW[k];
      const int16_t* T = n < 2 ? HC : HT;
      const int32_t pe = n < 2 ? 26 : 20;
      // the stalk, then the blade, each no wider than its widest half LED; the half the stalk
      // ends within counts for both
      const int32_t ni = (L >> 7) + 1, lp = (L * pe) >> 6;
      int32_t m1 = 0, m2 = 0;
      for (int32_t i = 0; i < ni; i++) {
        int32_t tq = (((i << 7) + 64) * iv) >> 14;
        tq = tq > 255 ? 255 : tq;
        const int32_t ti = tq >> 2, fr = tq & 3;
        int32_t hw = ((T[ti] + (((T[ti + 1] - T[ti]) * fr) >> 2)) * wd) >> 8;
        if (hw < pw && (ti < pe || hw > 0)) hw = pw;
        HWS[i] = hw;
        const int32_t hi = hw >> 3;
        RHS[i] = RT[hi > 511 ? 511 : hi];
        NM[i] = 0;
        if ((i << 7) < lp && hw > m1) m1 = hw;
        if (((i + 1) << 7) > lp && hw > m2) m2 = hw;
      }
      const int32_t nb = NB[k];
      NV = 1 << 20;
      for (int32_t j = 0; j < nb; j++) {
        const int32_t bi = k * NBI + j, r = (BR[bi] * wd) >> 8, re = r + 140;
        NBX[j] = (BU[bi] * L) >> 8;
        NBY[j] = (BV[bi] * wd) >> 8;
        NR2[j] = r * r;
        NE2[j] = re * re;
        const int32_t nv = iabs(NBY[j]) - re;
        if (nv < NV) NV = nv;
        int32_t i0 = (NBX[j] - re) >> 7, i1 = (NBX[j] + re) >> 7;
        i0 = i0 < 0 ? 0 : i0;
        i1 = i1 > ni - 1 ? ni - 1 : i1;
        for (int32_t i = i0; i <= i1; i++) NM[i] |= 1 << j;
      }
      span(k, 0, lp, m1);
      span(k, lp, L, m2);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !JT || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  raster();
  // each leaf's red shows through its violet, then its brightness, then its yellow: one sum a channel
  for (int32_t k = 0; k < NL; k++) {
    if (LL[k] == 0) continue;
    int32_t jv = J[k] >> 3;
    jv = jv > 230 ? 230 : jv;
    const int32_t lb = LBR[k], ye = LYE[k], a = ((256 - jv) * lb) >> 8, f = ((jv * lb) >> 8) * (256 - ye), y = ye << 8;
    LCA[k] = a * (256 - ye);
    LCR[k] = 92 * f + 50 * y;
    LCG[k] = 22 * f + 24 * y;
    LCB[k] = 150 * f + 8 * y;
    // a wave shows until its slowest LED has dimmed: the bite's within its reach, the plant's to
    // the leaf's far corner; with neither, only a thread a sixty-fourth of a bitter leaf's J
    const int32_t L = LL[k], wd = LW[k], pw = LPW[k], wt = tk - WT[k], st = tk - ST[k];
    const int32_t wo = (wt < 1280 && wt < GT + WD[k] + ((WR[k] * KB) >> 16) + 1) ? 1 : 0;
    const int32_t so = (st >= 0 && st < 1280 && st < GT + ((L * KV + (wd > pw ? wd : pw) * KB) >> 16) + 1) ? 2 : 0;
    LGF[k] = wo | so | (((wo | so) != 0 || J[k] >= 32) ? 4 : 0);
  }
  // a leaf's numbers, read again only when the next LED shows another leaf
  int32_t kp = -1, L = 0, wd = 0, lpu = 0, liv = 0, ca = 0, cr = 0, cg = 0, cb = 0, yf = 256, jj = 0, fl = 0;
  int32_t wt = 0, wr = 0, wi = 0, s0 = 0, vw = 0, wdl = 0, st = 0, sa = 0;
  for (int32_t q = 0; q < N; q++) {
    const int32_t k = PK[q];
    if (k < 0) {
      FB[q] = SG[q];
      continue;
    }
    if (k != kp) {
      kp = k;
      L = LL[k];
      wd = LW[k];
      lpu = LPU[k];
      liv = LIV[k];
      ca = LCA[k];
      cr = LCR[k];
      cg = LCG[k];
      cb = LCB[k];
      yf = 256 - LYE[k];
      jj = J[k];
      fl = LGF[k];
      wt = tk - WT[k];
      wr = WR[k];
      wi = WI[k];
      s0 = (WF[k] * L) >> 8;
      vw = (WV[k] * wd) >> 8;
      wdl = WD[k];
      st = tk - ST[k];
      sa = SA[k];
    }
    const int32_t u = PU[q], v = PV[q], e = PE[q], av = v < 0 ? -v : v;
    // chlorophyll red, darker to the margin, paler on the stalk and the veins
    const int32_t vt = ((((u - ((av * 5) >> 2)) * liv) >> 14) * 5) & 255;
    const int32_t cl = u < lpu ? 3 : av < 80 ? 1 : (e < 210 && vt < 48) ? 2 : 0;
    const int32_t c0 = CLT[(cl << 8) | e];
    // a bitter leaf blushes violet, an old one is darker, a dying one yellows
    int32_t r = ((c0 >> 16) * ca + cr) >> 16;
    int32_t g = (((c0 >> 8) & 255) * ca + cg) >> 16;
    int32_t b = ((c0 & 255) * ca + cb) >> 16;
    if (fl & 4) {
      // the wave from a bite on this leaf
      int32_t gl = 0;
      if (fl & 1) {
        const int32_t du = iabs(u - s0), dw = iabs(v - vw), dl = du + av;
        const int32_t via = wdl + ((du * KV + av * KB) >> 16);
        const int32_t dr = ((du > dw ? du + (dw >> 1) : dw + (du >> 1)) * KB) >> 16;
        int32_t tau = wt - (via < dr ? via : dr);
        tau = (uint32_t)tau < (uint32_t)GT ? tau : GT;
        int32_t d = wr - dl;
        d = d < 0 ? 0 : d;
        int32_t a = (d * wi) >> 16;
        a = a > 256 ? 256 : a;
        gl = (a * GC[tau]) >> 8;
      }
      // and the wave arriving at its base from the rest of the plant
      if (fl & 2) {
        int32_t tau = st - ((u * KV + av * KB) >> 16);
        tau = (uint32_t)tau < (uint32_t)GT ? tau : GT;
        const int32_t g2 = (sa * GC[tau]) >> 8;
        gl = g2 > gl ? g2 : gl;
      }
      gl = av < 96 ? (gl * 5) >> 2 : gl;
      // and keeps a green thread in its veins
      int32_t jg = (jj * VN[cl]) >> 6;
      jg = jg > 120 ? 120 : jg;
      gl = gl < jg ? jg : gl;
      gl = (gl * yf) >> 8;
      gl = gl > 255 ? 255 : gl;
      if (gl > 0) {
        int32_t kk = 256 - gl * 2;
        kk = kk < 0 ? 0 : kk;
        const int32_t c = GLO[gl];
        r = ((r * kk) >> 8) + (c >> 16);
        g = ((g * kk) >> 8) + ((c >> 8) & 255);
        b = ((b * kk) >> 8) + (c & 255);
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
      }
    }
    FB[q] = (r << 16) | (g << 8) | b;
  }
  // the caterpillars, tail first so the head lies on top: a straw-yellow body lit from the upper
  // left, its gut red with the leaf it has eaten, a dark head
  for (int32_t c = 0; c < nc; c++) {
    const int32_t gut = CG[c];
    for (int32_t i = NS - 1; i >= 0; i--) {
      const int32_t sx = CX[c * NS + i], sy = CY[c * NS + i], R = RS[i], R2 = R * R, R1 = (R - 130) * (R - 130),
                    C2 = (R * 115) >> 8;
      const int32_t iR = (70 << 16) / R, iA = (256 << 16) / (R2 - R1);
      int32_t x0 = (sx - R) >> 8, x1 = (sx + R) >> 8, y0 = (sy - R) >> 8, y1 = (sy + R) >> 8;
      x0 = x0 < 0 ? 0 : x0;
      y0 = y0 < 0 ? 0 : y0;
      x1 = x1 > W - 1 ? W - 1 : x1;
      y1 = y1 > H - 1 ? H - 1 : y1;
      for (int32_t y = y0; y <= y1; y++)
        for (int32_t x = x0; x <= x1; x++) {
          const int32_t ex = (x << 8) + 128 - sx, ey = (y << 8) + 128 - sy, d2 = ex * ex + ey * ey;
          if (d2 >= R2) continue;
          int32_t sh = 200 + (((-ex - ey) * iR) >> 16);
          sh = sh < 110 ? 110 : sh > 290 ? 290 : sh;
          int32_t r, g, b;
          if (i == 0) {
            r = 54;
            g = 36;
            b = 22;
          } else {
            r = 200;
            g = 168;
            b = 64;
            if (i & 1) {
              r = (r * 27) >> 5;
              g = (g * 27) >> 5;
              b = (b * 27) >> 5;
            }
          }
          r = (r * sh) >> 8;
          g = (g * sh) >> 8;
          b = (b * sh) >> 8;
          if (i > 0 && d2 < C2 * C2) {
            const int32_t m = (gut * 200) >> 8;
            r += ((170 - r) * m) >> 8;
            g += ((22 - g) * m) >> 8;
            b += ((36 - b) * m) >> 8;
          }
          r = r > 255 ? 255 : r;
          g = g > 255 ? 255 : g;
          b = b > 255 ? 255 : b;
          const int32_t q = y * W + x;
          if (d2 > R1) {
            const int32_t al = ((R2 - d2) * iA) >> 16, o = FB[q], o1 = o >> 16, o2 = (o >> 8) & 255, o3 = o & 255;
            r = o1 + (((r - o1) * al) >> 8);
            g = o2 + (((g - o2) * al) >> 8);
            b = o3 + (((b - o3) * al) >> 8);
          }
          FB[q] = (r << 16) | (g << 8) | b;
        }
    }
  }
  for (int32_t q = 0; q < N; q++) {
    const int32_t c = FB[q];
    PFCanvas::setPixel(q & 63, q >> 6, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c);
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace RosetteAlarm
