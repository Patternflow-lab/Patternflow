// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Paper Thunder
// Author:  patternflow-lab
// Lineage: the braided strings of small firecrackers set off at the new year and at weddings in China and Korea, lit from the bottom so the fuse climbs the braid; original, pattern round 616
// Twin:    incoming/pattern-study/patterns/paper-thunder.js (the JavaScript is the source of truth)
// Round:   616
//
// The device's copy of Paper Thunder, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds the tables (a Bhaskara sine, a
// tile of value noise, the falloff of a flash's light, the smoke's opacity)
// and takes about 190 KB from the heap in one piece: what each LED is made
// of and the lamp's light on it, the paper's grain, the smoke and its
// scratch copy, this frame's light on every other row, and the frame itself
// in 32-bit channels. The statics come to about 26 KB. The night runs at 30
// ticks a second; a tick moves at most 320 shreds, 48 sparks, 16 loose
// crackers and 40 flashes, lifts and blows the smoke's 2,048 cells, and every
// fourth tick spreads them. The sparks draw from a generator of their own. A
// frame lights a lattice of 561 points from each flash and fuse, spreads it
// to the LEDs, and draws the wall, the smoke in 2 by 2 cells, the strings, the
// shreds, the glows and the sparks over it. The first update() runs the
// night for 2,400 ticks before the panel opens. No libm call runs after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PaperThunder {
const char* NAME = "Paper Thunder";
const char* const KNOB_LABELS[4] = {"Braid", "Strings", "Wind", "Smoke"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t PRE = 2400;    // ticks the night runs before the panel opens: eighty seconds
constexpr int32_t EY = 6;        // the first row under the beam
constexpr int32_t GY = 116;      // the first row of the street
constexpr int32_t NHK = 5;       // hooks
constexpr int32_t NC = 80;       // crackers on a string at most
constexpr int32_t NP = 320;      // paper shreds in the air at most
constexpr int32_t NF = 40;       // flashes at most
constexpr int32_t NL = 16;       // loose crackers at most
constexpr int32_t NK = 48;       // sparks at most
constexpr int32_t SW = 32, SH = 64, SN = SW * SH;  // the smoke, a cell for two by two LEDs
constexpr int32_t LW = 17, LH = 33;                // the light, a lattice point every four LEDs
constexpr uint32_t DG1 = 1611930u, DG2 = 993651u;  // the breeze's two waves: a turn in 89 and in 144 seconds
constexpr uint32_t DPA = 1034437u;                 // the lighter's pace: a turn in 138 seconds
constexpr int32_t SLOPE = 110;   // a cracker hangs down this much a column, of 256
constexpr int32_t CREEP = 70;    // how fast the wind moves the paper along the street
constexpr int32_t FULL = 16384;  // smoke this thick takes no more from below
constexpr int32_t TOPY = EY + 4;  // the row of a string's top cracker
constexpr int32_t PCOV = 256 * 24, PHR = 256 * 20;  // paper that covers the street, and a row of heap

// Braid
constexpr int32_t A_LEN[3] = {8, 5, 3};              // a cracker's length, LEDs
constexpr int32_t A_THK[3] = {3, 3, 2};              // and its thickness
constexpr int32_t A_PIT[3] = {768, 384, 256};        // rows from one cracker to the next, Q8
constexpr int32_t A_CNT[3] = {16, 40, 72};           // crackers on a string, before the spread
constexpr int32_t A_GAP[3] = {2304, 768, 320};       // ticks from one crack to the next, Q8
constexpr int32_t A_FR[3] = {10, 6, 4};              // a flash's radius, LEDs
constexpr int32_t A_FI[3] = {360, 270, 190};         // and its light
constexpr int32_t A_PAP[3] = {6, 3, 1};              // shreds a crack throws
constexpr int32_t A_SPN[3] = {6, 4, 3};              // sparks a crack throws
constexpr int32_t A_PUF[3] = {20000, 11000, 5000};   // smoke a crack makes
// Wind
constexpr int32_t A_WB[3] = {0, 0, 60};     // the steady wind, Q8 LEDs a tick, to the right
constexpr int32_t A_WG[3] = {0, 44, 120};   // the breeze on top of it, either way
constexpr int32_t A_SWA[3] = {0, 80, 300};  // how far a string's end swings, Q8 LEDs
// Smoke
constexpr int32_t A_SK[3] = {60, 400, 900};  // smoke a crack makes, of 256
constexpr int32_t A_SDC[3] = {700, 80, 20};  // how fast it thins, of 65536 a tick
constexpr int32_t VEIL = 160;  // how much of the smoke hangs in front of the strings at Smoke 1, of 256; none below 0.25

constexpr int32_t AMC[3] = {255, 196, 140};  // the lamp's light, of 255 a channel
constexpr int32_t SKC[3] = {70, 96, 170};    // the night sky's, from above
constexpr int32_t FLC[3] = {255, 228, 186};  // a flash's
constexpr int32_t SMA[3] = {176, 168, 158};  // the smoke's colour
// paper: red, a fold of red, gold, buff
constexpr int32_t PCOL[4][3] = {{204, 30, 26}, {140, 18, 16}, {214, 172, 70}, {176, 146, 104}};

static int16_t SIN[1024];   // Q14, 1024 steps a turn
static int32_t SS8[8];      // eased steps between lattice points
static uint8_t NT[4096];    // a 64 by 64 tile of value noise
static uint16_t LT[1281];   // the light of a flash at a distance
static uint8_t FC[256 * 3]; // a flash's own glow by its heat
static int16_t FP[257];     // a flash's glow by its distance
static uint8_t OP[4097];    // how much a cell of smoke hides
static uint8_t PCK[33 * 32]; // which paper lies where on the street
static uint8_t* ALB = nullptr;  // what each LED is made of
static uint8_t* AL = nullptr;   // the lamp's and the sky's light on it
static uint8_t* PTX = nullptr;  // the grain of the paper on the street
static int32_t* SM = nullptr;   // the smoke
static int32_t* S2 = nullptr;   // and its scratch copy
static int32_t* LG = nullptr;   // the light this frame, on the lattice
static int32_t* LI = nullptr;   // and at each LED, on every other row
static int32_t* FB = nullptr;   // the frame
static bool tablesBuilt = false;

float braidK = 0.0f, stringsK = 2.0f, windK = 0.0f, smokeK = 0.06f;  // where the Lab opens them

static int32_t init = 0, acc = 0, tc = 0;
static uint32_t rs = 1, g1 = 0, g2 = 0, pa = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nh = 0, wnd = 0;
// the hooks: where, stage (0 empty, 1 unrolling, 2 hanging, 3 being lit, 4 burning), ticks in
// it and how long it lasts, crackers on the string and left, a cracker's length and thickness,
// rows between crackers and ticks between cracks (Q8), the braid, the fuse's count, the swing's
// phase and its reach at the end, the lighter's side, the braid's turn
static int32_t HX[NHK], HS[NHK], HT[NHK], HD[NHK], HN[NHK], HM[NHK], HL[NHK], HK[NHK], HP[NHK], HG[NHK];
static int32_t HB[NHK], HA[NHK], HW[NHK], HE[NHK], HU[NHK], HZ[NHK];
static uint8_t HC[NHK * NC];  // 1 a cracker, 2 one that will not go off
static int32_t FX[NF], FY[NF], FI[NF], FR[NF], FO[NF];
static int32_t PX[NP], PY[NP], PU[NP], PV[NP];
static int16_t PH[NP], PR[NP], PT[NP], PZ[NP];
static int32_t LX[NL], LY[NL], LU[NL], LV[NL], LS[NL], LTK[NL], LL[NL], LF[NL], LB[NL];
static int32_t PA[W];  // paper on the street in each column, Q8 shreds
static int32_t KX[NK], KY[NK], KU[NK], KV[NK], KL[NK];  // the sparks
static uint32_t ks = 1;  // and their own generator, so they take nothing from the night's

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t c8(int32_t v) { return v > 255 ? 255 : v < 0 ? 0 : v; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }

// a fixed generator for the textures, the same as the JavaScript's
static uint32_t trs = 0x2545f491u;
static uint32_t trnd() {
  uint32_t x = trs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  trs = x;
  return trs;
}

static void tables() {
  if (tablesBuilt) return;
  if (!ALB) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)N * 3 * 2 + N + (size_t)(SN * 2 + LW * LH + N / 2 + N * 3) * 4);
    if (!m) return;
    ALB = m;
    AL = ALB + N * 3;
    PTX = AL + N * 3;
    int32_t* q = (int32_t*)(PTX + N);
    SM = q;
    S2 = SM + SN;
    LG = S2 + SN;
    LI = LG + LW * LH;
    FB = LI + N / 2;
  }
  for (int32_t i = 0; i < 512; i++) {
    const int32_t p = i * (512 - i);
    const int32_t v = (int32_t)((65536LL * p) / (327680 - p));
    SIN[i] = (int16_t)v;
    SIN[i + 512] = (int16_t)-v;
  }
  trs = 0x2545f491u;
  for (int32_t i = 0; i < 8; i++) SS8[i] = (i * i * (24 - 2 * i) * 256) >> 9;
  {
    int32_t L[64];
    for (int32_t i = 0; i < 64; i++) L[i] = (int32_t)(trnd() & 255);
    for (int32_t y = 0; y < 64; y++)
      for (int32_t x = 0; x < 64; x++) {
        const int32_t cx = x >> 3, cy = y >> 3, fx = SS8[x & 7], fy = SS8[y & 7];
        const int32_t a = L[cy * 8 + cx], b = L[cy * 8 + ((cx + 1) & 7)];
        const int32_t c = L[((cy + 1) & 7) * 8 + cx], d = L[((cy + 1) & 7) * 8 + ((cx + 1) & 7)];
        const int32_t t = a + (((b - a) * fx) >> 8), u = c + (((d - c) * fx) >> 8);
        NT[y * 64 + x] = (uint8_t)(t + (((u - t) * fy) >> 8));
      }
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, o = p * 3;
      const int32_t n = NT[(y & 63) * 64 + x], g = NT[((y >> 2) & 63) * 64 + ((x * 5) & 63)];
      int32_t r, gg, b;
      if (y < 2) {
        r = 36;
        gg = 30;
        b = 32;
      } else if (y < EY) {
        // the beam
        const int32_t k = 200 + ((NT[((y * 9) & 63) * 64 + ((x * 2) & 63)] - 128) >> 2);
        r = (110 * k) >> 8;
        gg = (70 * k) >> 8;
        b = (44 * k) >> 8;
        if (y == EY - 1) {
          r = (r * 3) >> 2;
          gg = (gg * 3) >> 2;
          b = (b * 3) >> 2;
        }
      } else if (y < GY - 12) {
        // a dark plastered wall
        const int32_t k = 196 + ((n - 128) >> 2) + ((g - 128) >> 3);
        r = (62 * k) >> 8;
        gg = (68 * k) >> 8;
        b = (74 * k) >> 8;
      } else if (y < GY) {
        // the stone plinth
        const int32_t v = y - (GY - 12), row = v / 6, u = (x + row * 5) % 11;
        if (v % 6 == 5 || u == 0) {
          r = 54;
          gg = 50;
          b = 46;
        } else {
          const int32_t k = 200 + ((n - 128) >> 2);
          r = (128 * k) >> 8;
          gg = (120 * k) >> 8;
          b = (108 * k) >> 8;
        }
        if (v == 0) {
          r = 40;
          gg = 36;
          b = 32;
        }
      } else {
        // the street: setts in staggered rows
        const int32_t v = y - GY, row = v / 4, u = (x + row * 4) % 8;
        if (v % 4 == 3 || u == 0) {
          r = 50;
          gg = 48;
          b = 46;
        } else {
          const int32_t k = 190 + ((n - 128) >> 2) + ((NT[((row * 7) & 63) * 64 + ((((x + row * 4) >> 3) * 9) & 63)] - 128) >> 2);
          r = (118 * k) >> 8;
          gg = (112 * k) >> 8;
          b = (104 * k) >> 8;
        }
      }
      ALB[o] = (uint8_t)c8(r);
      ALB[o + 1] = (uint8_t)c8(gg);
      ALB[o + 2] = (uint8_t)c8(b);
      // a shop window across the street lights the front, most in the middle
      const int32_t dx = x - 30, dy = y - 76;
      const int32_t d2 = dx * dx * 4 + dy * dy;
      const int32_t lamp = 40 + (150 * 4000) / (4000 + (d2 >> 1));
      const int32_t sky = y < EY ? 20 : y < GY ? 40 + ((GY - y) >> 2) : 60;
      for (int32_t c = 0; c < 3; c++) AL[o + c] = (uint8_t)((lamp * AMC[c] + sky * SKC[c]) >> 8);
      PTX[p] = (uint8_t)((NT[((y * 3) & 63) * 64 + ((x * 3 + y) & 63)] + (int32_t)(trnd() & 127)) >> 1);
    }
  // which of the four papers lies where on the street: a shred two LEDs long, every other row moved one along
  for (int32_t i = 0; i < 33 * 32; i++) {
    const uint32_t r = trnd() & 15;
    PCK[i] = (uint8_t)(r < 9 ? 0 : r < 12 ? 1 : r < 14 ? 2 : 3);
  }
  for (int32_t i = 0; i <= 1280; i++) LT[i] = (uint16_t)((256 * 160) / (160 + i * 16));
  for (int32_t e = 0; e < 256; e++) {
    int32_t r, g, b;
    if (e > 170) {
      r = 255;
      g = 238 + (((e - 170) * 17) >> 7);
      b = 150 + (((e - 170) * 90) >> 7);
    } else if (e > 90) {
      r = 255;
      g = 150 + ((e - 90) * 88) / 80;
      b = 40 + ((e - 90) * 110) / 80;
    } else {
      r = (e * 255) / 90;
      g = (e * 150) / 90;
      b = (e * 40) / 90;
    }
    FC[e * 3] = (uint8_t)r;
    FC[e * 3 + 1] = (uint8_t)c8(g);
    FC[e * 3 + 2] = (uint8_t)c8(b);
  }
  // a small hot core and a long orange skirt that comes down to nothing at the radius
  for (int32_t i = 0; i <= 256; i++) FP[i] = (int16_t)((256 * 16) / (16 + i) - (15 * i) / 256);
  for (int32_t i = 0; i <= 4096; i++) OP[i] = (uint8_t)((240 * i) / (i + 100));
  for (int32_t p = 0; p < NP; p++) PT[p] = -1;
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
static inline uint32_t krnd() {
  uint32_t x = ks;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  ks = x;
  return ks;
}

void setup() { tables(); }

static inline int32_t crackY(int32_t j, int32_t i) { return TOPY + ((i * HP[j]) >> 8); }
// which way a cracker points round the cord: 0 to the right, 256 toward the viewer
static inline int32_t crackAz(int32_t j, int32_t i) {
  return (i * 397 + HZ[j] + ((SIN[(HW[j] * 3) & 1023] * 60) >> 14)) & 1023;
}
// how far it reaches across the panel, LEDs, signed
static inline int32_t reach(int32_t j, int32_t i) { return (HL[j] * SIN[(crackAz(j, i) + 256) & 1023]) >> 14; }
// how far a string is swung at a row
static inline int32_t swing(int32_t j, int32_t y) { return HE[j] * (y - EY) / ((GY - EY) * 256); }
// how many rows of paper stand above the street in a column
static inline int32_t heap(int32_t x) {
  const int32_t a = PA[x] - PCOV;
  if (a <= 0) return 0;
  const int32_t h = a / PHR;
  return h > 10 ? 10 : h;
}

static void hang(int32_t j) {
  const int32_t v = k1;
  // a hook somewhere in its share of the beam
  const int32_t jit = (W >> 1) / nh - 3;
  HX[j] = ((2 * j + 1) * W) / (2 * nh) + (jit > 0 ? rndi(2 * jit + 1) - jit : 0);
  HB[j] = v;
  HL[j] = at3(A_LEN, v);
  HK[j] = at3(A_THK, v);
  HP[j] = at3(A_PIT, v);
  HG[j] = at3(A_GAP, v);
  const int32_t nmax = ((GY - 22 - TOPY) * 256) / HP[j];
  int32_t n = (at3(A_CNT, v) * (150 + rndi(160))) >> 8;
  if (n > nmax) n = nmax;
  if (n > NC) n = NC;
  if (n < 6) n = 6;
  HN[j] = n;
  HM[j] = n;
  for (int32_t i = 0; i < NC; i++) HC[j * NC + i] = i < n ? (rndi(40) == 0 ? 2 : 1) : 0;
  HS[j] = 1;
  HT[j] = 0;
  HD[j] = 24;
  HA[j] = 0;
  HU[j] = rndi(2);
  HZ[j] = (int32_t)(rnd() & 1023);
}

static void addFlash(int32_t x, int32_t y, int32_t i, int32_t r) {
  for (int32_t f = 0; f < NF; f++)
    if (FI[f] <= 0) {
      FX[f] = x;
      FY[f] = y;
      FI[f] = i;
      FR[f] = r;
      FO[f] = (int32_t)(rnd() & 4095);
      return;
    }
}
static void addSmoke(int32_t x, int32_t y, int32_t a) {
  const int32_t cx = x >> 1, cy = y >> 1;
  for (int32_t dy = -1; dy <= 1; dy++)
    for (int32_t dx = -1; dx <= 1; dx++) {
      const int32_t u = cx + dx, v = cy + dy;
      if (u < 0 || u >= SW || v < 0 || v >= SH) continue;
      const int32_t w = (dx == 0 ? 2 : 1) * (dy == 0 ? 2 : 1);
      SM[v * SW + u] += (a * w) >> 4;
    }
}
static void addShred(int32_t x, int32_t y, int32_t vx, int32_t vy) {
  for (int32_t p = 0; p < NP; p++)
    if (PT[p] < 0) {
      const int32_t r = rndi(16);
      PT[p] = (int16_t)(r < 9 ? 0 : r < 12 ? 1 : r < 14 ? 2 : 3);
      PX[p] = x;
      PY[p] = y;
      PU[p] = vx;
      PV[p] = vy;
      PH[p] = (int16_t)(rnd() & 1023);
      PR[p] = (int16_t)(18 + rndi(50));
      PZ[p] = (int16_t)rndi(11);
      return;
    }
}
// a crack at an LED: light, smoke and paper
static void bang(int32_t x, int32_t y, int32_t v, int32_t up) {
  addFlash(x, y, at3(A_FI, v), at3(A_FR, v));
  addSmoke(x, y, (at3(A_PUF, v) * at3(A_SK, k4)) >> 8);
  const int32_t n = at3(A_PAP, v);
  for (int32_t k = 0; k < n; k++) {
    int32_t a = (int32_t)(rnd() & 1023);
    if (up && a < 512) a += 512;
    const int32_t sp = 70 + rndi(190);
    addShred(x * 256, y * 256, (SIN[(a + 256) & 1023] * sp) >> 14, ((SIN[a] * sp) >> 14) - 24);
  }
  // and sparks, out in every direction, gone in a few ticks
  const int32_t ns = at3(A_SPN, v);
  for (int32_t k = 0; k < ns; k++) {
    const int32_t a = (int32_t)(krnd() & 1023);
    const int32_t sp = 380 + (int32_t)(((krnd() >> 16) * 420u) >> 16);
    const int32_t life = 3 + (int32_t)(((krnd() >> 16) * 3u) >> 16);
    for (int32_t q = 0; q < NK; q++)
      if (KL[q] <= 0) {
        KX[q] = x * 256;
        KY[q] = y * 256;
        KU[q] = (SIN[(a + 256) & 1023] * sp) >> 14;
        KV[q] = (SIN[a] * sp) >> 14;
        KL[q] = life;
        break;
      }
  }
}
static void loose(int32_t x, int32_t y, int32_t len, int32_t v) {
  for (int32_t l = 0; l < NL; l++)
    if (LS[l] == 0) {
      LS[l] = 1;
      LX[l] = x * 256;
      LY[l] = y * 256;
      LU[l] = rndi(160) - 80;
      LV[l] = -40 - rndi(60);
      LL[l] = len;
      LB[l] = v;
      LF[l] = rndi(2) ? 30 + rndi(150) : -1;
      LTK[l] = 0;
      return;
    }
}

static void tick() {
  tc++;
  // the wind and the lighter's pace
  g1 += DG1;
  g2 += DG2;
  pa += DPA;
  // the breeze turns: two slow waves, either way along the street
  const int32_t g = SIN[g1 >> 22] + (SIN[g2 >> 22] >> 1);
  wnd = at3(A_WB, k3) + ((at3(A_WG, k3) * g) >> 14);
  const int32_t pace = 256 + ((SIN[pa >> 22] * 120) >> 14);
  // hooks: as many as the knob says, spread along the beam
  const int32_t nk = 1 + ((k2 + 128) >> 8);
  if (nk != nh) {
    for (int32_t j = nh; j < nk; j++) {
      HS[j] = 0;
      HT[j] = 0;
      HD[j] = 20 + rndi(60);
    }
    nh = nk;
  }
  // now and then everyone waiting is lit at once
  int32_t all = 0;
  if (rndi(3600) == 0) all = 1;
  // when nothing is going off, the lighter goes to the first string that has hung a little while
  int32_t quiet = 1;
  for (int32_t j = 0; j < nh; j++)
    if (HS[j] >= 3) quiet = 0;
  for (int32_t j = 0; j < nh; j++) {
    // the swing: the wind leans the string and it sways on top
    HW[j] = (HW[j] + 9 + j * 2) & 1023;
    HE[j] = wnd * 4 + ((SIN[HW[j]] * at3(A_SWA, k3)) >> 14);
    const int32_t st = HS[j];
    HT[j]++;
    if (st == 0) {
      if (HT[j] >= HD[j]) hang(j);
    } else if (st == 1) {
      if (HT[j] >= HD[j]) {
        HS[j] = 2;
        HT[j] = 0;
        HD[j] = ((30 + rndi(90)) * pace) >> 8;
      }
    } else if (st == 2) {
      if (HT[j] >= HD[j] || all || (quiet && HT[j] >= 20)) {
        quiet = 0;
        HS[j] = 3;
        HT[j] = 0;
        HD[j] = 44;
      }
    } else if (st == 3) {
      // the punk reaches the fuse and it spits
      if (HT[j] > 30 && (tc & 3) == 0) {
        const int32_t y = crackY(j, HM[j] - 1) + 3;
        addFlash(HX[j] + swing(j, y), y, 40, 2);
      }
      if (HT[j] >= HD[j]) {
        HS[j] = 4;
        HT[j] = 0;
        HA[j] = 0;
      }
    } else {
      HA[j] += 256;
      int32_t gap = HG[j];
      while (HM[j] > 0 && HA[j] >= gap) {
        HA[j] -= gap;
        const int32_t i = HM[j] - 1;
        const int32_t y = crackY(j, i);
        const int32_t rc = reach(j, i);
        const int32_t x = HX[j] + swing(j, y) + (rc >> 1) + (rc < 0 ? -1 : 1);
        const int32_t yy = y + ((HL[j] * SLOPE) >> 9);
        if (HC[j * NC + i] == 2) loose(x, yy, HL[j], HB[j]);
        else bang(x, yy, HB[j], 0);
        HC[j * NC + i] = 0;
        HM[j]--;
        gap = (HG[j] * (176 + rndi(160))) >> 8;
      }
      if (HM[j] == 0) {
        HS[j] = 0;
        HT[j] = 0;
        HD[j] = 20 + rndi(40);
      }
    }
  }
  // sparks fly out, slow and drop
  for (int32_t q = 0; q < NK; q++)
    if (KL[q] > 0) {
      KX[q] += KU[q];
      KY[q] += KV[q];
      KU[q] = (KU[q] * 200) >> 8;
      KV[q] = ((KV[q] * 200) >> 8) + 18;
      KL[q]--;
    }
  // flashes die fast
  for (int32_t f = 0; f < NF; f++)
    if (FI[f] > 0) {
      FI[f] = (FI[f] * 90) >> 8;
      if (FI[f] < 10) FI[f] = 0;
    }
  // loose crackers fall to the street, and some of them go off where they lie
  for (int32_t l = 0; l < NL; l++) {
    if (LS[l] == 0) continue;
    LTK[l]++;
    if (LS[l] == 1) {
      LV[l] += 14;
      LX[l] += LU[l];
      LY[l] += LV[l];
      const int32_t xi = LX[l] >> 8;
      if (xi < 0 || xi >= W) {
        LS[l] = 0;
        continue;
      }
      if ((LY[l] >> 8) >= GY + 3 - heap(xi)) {
        LY[l] = (GY + 3 - heap(xi)) * 256;
        LS[l] = 2;
        LTK[l] = 0;
      }
    } else {
      if (LF[l] >= 0 && LTK[l] >= LF[l]) {
        const int32_t xi = LX[l] >> 8, yi = LY[l] >> 8;
        bang(xi, yi - 1, LB[l], 1);
        // the crack blows the paper round it into the air
        for (int32_t d = -3; d <= 3; d++) {
          const int32_t x = xi + d;
          if (x < 0 || x >= W) continue;
          int32_t k = 2;
          while (k-- > 0 && PA[x] > 256) {
            PA[x] -= 256;
            // one draw after the other, as the JavaScript makes them
            const int32_t vx = d * 40 + rndi(60) - 30;
            const int32_t vy = -120 - rndi(160);
            addShred(x * 256, (GY + 2) * 256, vx, vy);
          }
        }
        LS[l] = 0;
      } else if (LTK[l] > 1500)
        LS[l] = 0;
    }
  }
  // the shreds: drag, wind, a flutter and a slow fall
  for (int32_t p = 0; p < NP; p++) {
    if (PT[p] < 0) continue;
    PH[p] = (int16_t)((PH[p] + PR[p]) & 1023);
    const int32_t face = iabs(SIN[PH[p]]);
    const int32_t fall = 46 + (((16384 - face) * 54) >> 14);
    PU[p] += ((wnd - PU[p]) * 22) >> 8;
    PV[p] += ((fall - PV[p]) * 20) >> 8;
    PX[p] += PU[p] + ((SIN[(PH[p] + 256) & 1023] * 24) >> 14);
    PY[p] += PV[p];
    const int32_t xi = PX[p] >> 8;
    if (xi < -2 || xi > W + 1) {
      PT[p] = -1;
      continue;
    }
    if (PY[p] < EY * 256) {
      PY[p] = EY * 256;
      if (PV[p] < 0) PV[p] = 0;
    }
    if (xi >= 0 && xi < W && (PY[p] >> 8) >= GY + PZ[p] - heap(xi)) {
      PA[xi] += 256;
      PT[p] = -1;
    }
  }
  // the paper on the street slumps where it is piled steep, and slowly thins
  for (int32_t x = 0; x < W - 1; x++) {
    const int32_t d = PA[x] - PA[x + 1];
    if (d > 1536) {
      const int32_t m = (d - 1536) >> 3;
      PA[x] -= m;
      PA[x + 1] += m;
    } else if (d < -1536) {
      const int32_t m = (-d - 1536) >> 3;
      PA[x] += m;
      PA[x + 1] -= m;
    }
  }
  for (int32_t x = 0; x < W; x++) {
    PA[x] -= PA[x] >> 12;
    if (PA[x] > 65535) PA[x] = 65535;
  }
  // the wind pushes it along the street and off the panel
  const int32_t aw = iabs(wnd);
  if (wnd > 0)
    for (int32_t x = W - 1; x >= 0; x--) {
      const int32_t m = (PA[x] * aw * CREEP) >> 16;
      PA[x] -= m;
      if (x + 1 < W) PA[x + 1] += m;
    }
  else if (wnd < 0)
    for (int32_t x = 0; x < W; x++) {
      const int32_t m = (PA[x] * aw * CREEP) >> 16;
      PA[x] -= m;
      if (x > 0) PA[x - 1] += m;
    }
  // and a strong gust lifts some of it
  if (aw > 50) {
    int32_t n = (aw - 50) >> 4;
    while (n-- > 0) {
      const int32_t x = rndi(W);
      if (PA[x] > 512) {
        PA[x] -= 256;
        const int32_t y = GY + rndi(8);
        const int32_t vy = -60 - rndi(120);
        addShred(x * 256, y * 256, wnd * 2, vy);
      }
    }
  }
  // the smoke rises, blows with the wind, gathers under the beam and thins
  {
    const int32_t ry = 12;  // of 256 a cell a tick
    int32_t ux = wnd >> 1;  // of 256 a cell a tick
    if (ux > 200) ux = 200;
    if (ux < -200) ux = -200;
    const int32_t dec = at3(A_SDC, k4);
    const int32_t spread = (tc & 3) == 0;
    for (int32_t cy = 0; cy < SH; cy++)
      for (int32_t cx = 0; cx < SW; cx++) {
        const int32_t c = cy * SW + cx;
        int32_t v = SM[c];
        // up: what leaves this cell for the one above, and what comes from below; smoke rises
        // more slowly into smoke, so the layer under the beam fills and deepens
        const int32_t rm = SM[c] >= FULL ? 0 : FULL - SM[c];
        if (cy > 0) {
          const int32_t a = SM[c - SW];
          v -= (((SM[c] * ry) >> 8) * (a >= FULL ? 0 : FULL - a)) >> 14;
        }
        if (cy + 1 < SH) v += (((SM[c + SW] * ry) >> 8) * rm) >> 14;
        // across
        if (ux > 0)
          v += (((cx > 0 ? SM[c - 1] : SM[c]) - SM[c]) * ux) >> 8;
        else
          v += (((cx < SW - 1 ? SM[c + 1] : SM[c]) - SM[c]) * -ux) >> 8;
        if (!spread) {
          v -= (v * dec) >> 16;
          v = v < 0 ? 0 : v > 65535 ? 65535 : v;
        }
        S2[c] = v;
      }
    if (!spread) {
      // the scratch copy is the smoke now
      int32_t* t = SM;
      SM = S2;
      S2 = t;
    } else {
      // every fourth tick it spreads, more under the beam
      for (int32_t cy = 0; cy < SH; cy++)
        for (int32_t cx = 0; cx < SW; cx++) {
          const int32_t c = cy * SW + cx;
          const int32_t l = cx > 0 ? S2[c - 1] : S2[c], r = cx < SW - 1 ? S2[c + 1] : S2[c];
          const int32_t u = cy > 0 ? S2[c - SW] : S2[c], d = cy < SH - 1 ? S2[c + SW] : S2[c];
          int32_t v = (S2[c] * 4 + l + r + u + d) >> 3;
          if (cy < 3) v = (v * 2 + l + r) >> 2;
          v -= (v * dec) >> 16;
          SM[c] = v < 0 ? 0 : v > 65535 ? 65535 : v;
        }
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &braidK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &stringsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &windK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &smokeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !ALB) return;
  k1 = knob256(braidK, -256, 256);
  k2 = knob256(stringsK, 0, 1024);
  k3 = knob256(windK, -256, 256);
  k4 = knob256(smokeK, -256, 256);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ks = rs ^ 0x6d2b79f5u;
    if (ks == 0) ks = 1;
    g1 = rnd();
    g2 = rnd();
    pa = rnd();
    nh = 0;
    for (int32_t t = 0; t < PRE; t++) tick();
    // the panel opens on a string burning: if none is, the longest hanging one is lit
    int32_t burning = 0, best = -1;
    for (int32_t j = 0; j < nh; j++) {
      if (HS[j] == 4) burning = 1;
      if (HS[j] >= 1 && HS[j] <= 3 && (best < 0 || HM[j] > HM[best])) best = j;
    }
    if (!burning) {
      if (best < 0) {
        best = 0;
        hang(0);
      }
      HS[best] = 4;
      HT[best] = 0;
      HA[best] = 0;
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

// a sprite pixel lit by the light where it sits
static inline void put(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t p = y * W + x, o = p * 3;
  const int32_t l = LI[(y >> 1) * W + x];
  FB[o] = (r * (AL[o] + ((l * FLC[0]) >> 8))) >> 8;
  FB[o + 1] = (g * (AL[o + 1] + ((l * FLC[1]) >> 8))) >> 8;
  FB[o + 2] = (b * (AL[o + 2] + ((l * FLC[2]) >> 8))) >> 8;
}
static inline void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  FB[o] += r;
  FB[o + 1] += g;
  FB[o + 2] += b;
}
// a sprite pixel greyed by the smoke in front of it, vl of 256
static inline void pv(int32_t vl, int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (vl > 0) {
    r += ((SMA[0] - r) * vl) >> 8;
    g += ((SMA[1] - g) * vl) >> 8;
    b += ((SMA[2] - b) * vl) >> 8;
  }
  put(x, y, r, g, b);
}
// how much smoke hangs in front of an LED on a string, of 256
static inline int32_t veil(int32_t x, int32_t y, int32_t k) {
  if (k <= 0) return 0;
  int32_t cx = x >> 1, cy = y >> 1;
  cx = cx < 0 ? 0 : cx >= SW ? SW - 1 : cx;
  cy = cy < 0 ? 0 : cy >= SH ? SH - 1 : cy;
  int32_t v = SM[cy * SW + cx] >> 4;
  if (v > 4096) v = 4096;
  return (OP[v] * k) >> 8;
}
// a cracker on the braid: rc LEDs across (signed), toward the viewer as dz is above 0 (Q14)
static void braided(int32_t cx, int32_t y, int32_t rc, int32_t thk, int32_t dz, int32_t vl) {
  const int32_t side = rc < 0 ? -1 : 1, r = rc < 0 ? -rc : rc;
  const int32_t k8 = 196 + ((dz * 60) >> 14);
  if (r < 2) {
    // end on: its plug when it points at the viewer, a little red when it points away
    const int32_t x = cx + side;
    for (int32_t t = 0; t < thk; t++)
      for (int32_t u = 0; u < thk; u++) {
        const bool edge = t == 0 || u == 0 || t == thk - 1 || u == thk - 1;
        if (dz > 0 && (!edge || (thk == 2 && t == 0 && u == 0)))
          pv(vl, x + side * u, y + t, (176 * k8) >> 8, (150 * k8) >> 8, (112 * k8) >> 8);
        else
          pv(vl, x + side * u, y + t, (190 * k8) >> 8, (30 * k8) >> 8, (24 * k8) >> 8);
      }
    return;
  }
  for (int32_t k = 0; k < r; k++) {
    const int32_t x = cx + side * (1 + k), yk = y + ((k * SLOPE) >> 8);
    for (int32_t t = 0; t < thk; t++) {
      if (k == r - 1 && dz > 0)
        pv(vl, x, yk + t, (176 * k8) >> 8, (150 * k8) >> 8, (112 * k8) >> 8);
      else if (t == 0)
        pv(vl, x, yk, (226 * k8) >> 8, (52 * k8) >> 8, (36 * k8) >> 8);
      else if (t == thk - 1)
        pv(vl, x, yk + t, (120 * k8) >> 8, (16 * k8) >> 8, (14 * k8) >> 8);
      else
        pv(vl, x, yk + t, (184 * k8) >> 8, (30 * k8) >> 8, (24 * k8) >> 8);
    }
  }
}
// a cracker on its side or hanging: len along, thk across, side the way it points
static void cracker(int32_t x0, int32_t y0, int32_t len, int32_t thk, int32_t side, int32_t slope) {
  for (int32_t k = 0; k < len; k++) {
    const int32_t x = x0 + side * k, yk = y0 + ((k * slope) >> 8);
    for (int32_t t = 0; t < thk; t++) {
      if (k == len - 1)
        put(x, yk + t, 176, 150, 112);
      else if (t == 0)
        put(x, yk, 226, 52, 36);
      else if (t == thk - 1)
        put(x, yk + t, 120, 16, 14);
      else
        put(x, yk + t, 184, 30, 24);
    }
  }
}
// the fuse's flicker, from the tick count so drawing takes nothing from the generator
static inline uint32_t rnd32f() {
  uint32_t x = (uint32_t)tc * 0x9e3779b1u;
  x ^= x >> 15;
  return x;
}
// a light on the lattice
static void light(int32_t lx, int32_t ly, int32_t li) {
  for (int32_t gy = 0; gy < LH; gy++) {
    const int32_t dy = gy * 4 - ly, dy2 = dy * dy;
    for (int32_t gx = 0; gx < LW; gx++) {
      const int32_t dx = gx * 4 - lx;
      int32_t i = (dx * dx + dy2) >> 4;
      if (i > 1280) i = 1280;
      LG[gy * LW + gx] += (li * LT[i]) >> 8;
    }
  }
}

// the smoke over one LED: v its density there, sr, sg, sb its colour
static inline void smoke(int32_t o, int32_t v, int32_t nz, int32_t sr, int32_t sg, int32_t sb) {
  if (v < 64) return;
  v >>= 4;
  if (v > 4096) v = 4096;
  const int32_t op = (OP[v] * nz) >> 8;
  FB[o] += ((sr - FB[o]) * op) >> 8;
  FB[o + 1] += ((sg - FB[o + 1]) * op) >> 8;
  FB[o + 2] += ((sb - FB[o + 2]) * op) >> 8;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !ALB) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the light of the flashes, the burning fuses and the punks, on a lattice four LEDs apart
  for (int32_t i = 0; i < LW * LH; i++) LG[i] = 0;
  for (int32_t f = 0; f < NF; f++)
    if (FI[f] > 0) light(FX[f], FY[f], FI[f]);
  for (int32_t j = 0; j < nh; j++)
    if (HS[j] == 4 && HM[j] > 0) {
      const int32_t y = crackY(j, HM[j] - 1) + 3;
      light(HX[j] + swing(j, y), y, 26);
    }
  // the light at each LED, from the lattice: on every other row, and the row under it shares it
  for (int32_t yh = 0; yh < H / 2; yh++) {
    const int32_t gy = yh >> 1, fy = (yh & 1) * 2;
    for (int32_t gx = 0; gx < LW - 1; gx++) {
      const int32_t a = LG[gy * LW + gx], b = LG[gy * LW + gx + 1];
      const int32_t c = LG[(gy + 1) * LW + gx], d = LG[(gy + 1) * LW + gx + 1];
      const int32_t l = a * 4 + (c - a) * fy, r = b * 4 + (d - b) * fy;
      for (int32_t fx = 0; fx < 4; fx++) LI[yh * W + gx * 4 + fx] = (l * 4 + (r - l) * fx) >> 4;
    }
  }
  // the shop front and the beam: what each LED is made of, in the lamp's light and the flashes'
  for (int32_t y = 0; y < GY - 10; y++) {
    const int32_t* lr = LI + (y >> 1) * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3, l = lr[x];
      FB[o] = (ALB[o] * (AL[o] + ((l * FLC[0]) >> 8))) >> 8;
      FB[o + 1] = (ALB[o + 1] * (AL[o + 1] + ((l * FLC[1]) >> 8))) >> 8;
      FB[o + 2] = (ALB[o + 2] * (AL[o + 2] + ((l * FLC[2]) >> 8))) >> 8;
    }
  }
  // the plinth and the street, with the paper on them
  for (int32_t y = GY - 10; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, o = p * 3;
      int32_t r = ALB[o], g = ALB[o + 1], b = ALB[o + 2];
      const int32_t a = PA[x];
      int32_t paper = 0;
      if (y >= GY) {
        const int32_t cov = a >= PCOV ? 256 : (a * 256) / PCOV;
        paper = PTX[p] < cov ? 1 : 0;
      } else if (y >= GY - heap(x))
        paper = 1;
      if (paper) {
        const int32_t c = PCK[(y & 31) * 33 + ((x + (y & 1)) >> 1)];
        r = PCOL[c][0];
        g = PCOL[c][1];
        b = PCOL[c][2];
      }
      const int32_t l = LI[(y >> 1) * W + x];
      FB[o] = (r * (AL[o] + ((l * FLC[0]) >> 8))) >> 8;
      FB[o + 1] = (g * (AL[o + 1] + ((l * FLC[1]) >> 8))) >> 8;
      FB[o + 2] = (b * (AL[o + 2] + ((l * FLC[2]) >> 8))) >> 8;
    }
  // loose crackers, falling or lying in the street
  for (int32_t l = 0; l < NL; l++) {
    if (LS[l] == 0) continue;
    const int32_t x = LX[l] >> 8, y = LY[l] >> 8;
    if (LS[l] == 1)
      cracker(x, y - (LL[l] >> 1), 2, LL[l] > 6 ? 3 : 2, 1, 256 * 3);
    else
      cracker(x - (LL[l] >> 1), y - 1, LL[l], 2, 1, 0);
  }
  // the smoke, lit by the lamp and the flashes, over the wall and the street
  {
    const int32_t tx = (tc >> 2) & 63, ty = (tc >> 3) & 63;
    for (int32_t cy = 0; cy < SH; cy++) {
      const int32_t cy1 = cy + 1 < SH ? cy + 1 : cy;
      for (int32_t cx = 0; cx < SW; cx++) {
        const int32_t cx1 = cx + 1 < SW ? cx + 1 : cx;
        const int32_t a = SM[cy * SW + cx], b = SM[cy * SW + cx1], c = SM[cy1 * SW + cx], d = SM[cy1 * SW + cx1];
        if (a < 64 && b < 64 && c < 64 && d < 64) continue;
        // a cell's four LEDs share the smoke's colour, lit where the first of them is
        const int32_t p0 = cy * 2 * W + cx * 2, o0 = p0 * 3, l = LI[cy * W + cx * 2];
        const int32_t sr = (SMA[0] * (AL[o0] + ((l * FLC[0]) >> 8))) >> 8;
        const int32_t sg = (SMA[1] * (AL[o0 + 1] + ((l * FLC[1]) >> 8))) >> 8;
        const int32_t sb = (SMA[2] * (AL[o0 + 2] + ((l * FLC[2]) >> 8))) >> 8;
        // and its grain
        const int32_t nz = 128 + (NT[((cy * 2 + ty) & 63) * 64 + ((cx * 2 + tx) & 63)] >> 1);
        smoke(o0, a, nz, sr, sg, sb);
        smoke(o0 + 3, (a + b) >> 1, nz, sr, sg, sb);
        smoke(o0 + W * 3, (a + c) >> 1, nz, sr, sg, sb);
        smoke(o0 + W * 3 + 3, (a + b + c + d) >> 2, nz, sr, sg, sb);
      }
    }
  }
  // the hooks and the strings, in front of most of the smoke
  const int32_t vk = k4 > 64 ? (k4 - 64) * VEIL / 192 : 0;
  for (int32_t j = 0; j < nh; j++) {
    const int32_t hx = HX[j];
    put(hx, EY, 150, 140, 120);
    put(hx, EY + 1, 110, 100, 90);
    const int32_t st = HS[j];
    if (st == 0) continue;
    const int32_t n = HM[j];
    if (n <= 0) continue;
    const int32_t vis = st == 1 ? TOPY + HT[j] * (crackY(j, HN[j] - 1) + 4 - TOPY) / HD[j] : H;
    const int32_t len = HL[j], thk = HK[j];
    const int32_t yb = crackY(j, n - 1) + 2;
    // the crackers behind the cord, the cord, then the ones in front
    for (int32_t pass = 0; pass < 2; pass++) {
      if (pass == 1)
        for (int32_t y = EY + 2; y <= yb && y < vis; y++) {
          const int32_t x = hx + swing(j, y), vl = veil(x, y, vk);
          pv(vl, x, y, 96, 40, 30);
          if (thk > 2) pv(vl, x + 1, y, 70, 30, 24);
        }
      for (int32_t i = 0; i < n; i++) {
        const int32_t y = crackY(j, i);
        if (y >= vis) break;
        if (!HC[j * NC + i]) continue;
        const int32_t az = crackAz(j, i), dz = SIN[az];
        if ((dz >= 0) != (pass == 1)) continue;
        const int32_t rc = (len * SIN[(az + 256) & 1023]) >> 14;
        const int32_t x = hx + swing(j, y);
        braided(x, y, rc, thk, dz, veil(x, y, vk));
      }
    }
  }
  // the shreds: a red, gold or buff glint as they turn
  for (int32_t p = 0; p < NP; p++) {
    if (PT[p] < 0) continue;
    const int32_t x = PX[p] >> 8, y = PY[p] >> 8;
    const int32_t face = iabs(SIN[PH[p]]) >> 6;
    const int32_t k = 150 + ((face * 106) >> 8);
    const int32_t* C = PCOL[PT[p]];
    const int32_t r = (C[0] * k) >> 8, g = (C[1] * k) >> 8, b = (C[2] * k) >> 8;
    put(x, y, r, g, b);
    if (face > 128)
      put(x + 1, y, r, g, b);
    else
      put(x, y + 1, (r * 3) >> 2, (g * 3) >> 2, (b * 3) >> 2);
  }
  // the flashes' own glow
  for (int32_t f = 0; f < NF; f++) {
    const int32_t fi = FI[f];
    if (fi <= 0) continue;
    const int32_t fx = FX[f], fy = FY[f], R = FR[f];
    const int32_t R2 = R * R, ox = FO[f] & 63, oy = FO[f] >> 6;
    for (int32_t dy = -R; dy <= R; dy++) {
      const int32_t y = fy + dy;
      if (y < 0 || y >= H) continue;
      for (int32_t dx = -R; dx <= R; dx++) {
        const int32_t x = fx + dx;
        if (x < 0 || x >= W) continue;
        int32_t d2 = dx * dx + dy * dy;
        d2 = (d2 * (128 + NT[((dy + oy) & 63) * 64 + ((dx + ox) & 63)])) >> 8;
        if (d2 >= R2) continue;
        int32_t e = (fi * FP[(d2 * 256) / R2]) >> 8;
        if (e <= 0) continue;
        if (e > 255) e = 255;
        const int32_t o = (y * W + x) * 3;
        FB[o] += FC[e * 3];
        FB[o + 1] += FC[e * 3 + 1];
        FB[o + 2] += FC[e * 3 + 2];
      }
    }
  }
  // the sparks: a white head and an orange tail back along the way they came
  for (int32_t q = 0; q < NK; q++) {
    if (KL[q] <= 0) continue;
    const int32_t k = KL[q] > 1 ? 256 : 150;
    const int32_t hx = KX[q], hy = KY[q], u = KU[q], v = KV[q];
    add(hx >> 8, hy >> 8, (255 * k) >> 8, (226 * k) >> 8, (140 * k) >> 8);
    add((hx - (u >> 1)) >> 8, (hy - (v >> 1)) >> 8, (230 * k) >> 8, (130 * k) >> 8, (40 * k) >> 8);
    add((hx - u) >> 8, (hy - v) >> 8, (130 * k) >> 8, (50 * k) >> 8, (10 * k) >> 8);
  }
  // the fuses burning up the braids, and the punks bringing the light
  for (int32_t j = 0; j < nh; j++) {
    const int32_t st = HS[j];
    if (st == 4 && HM[j] > 0) {
      const int32_t y = crackY(j, HM[j] - 1) + 3, x = HX[j] + swing(j, y);
      const int32_t fl = 180 + (int32_t)(rnd32f() & 63);
      add(x, y, fl, (fl * 3) >> 2, fl >> 2);
      add(x, y + 1, fl >> 1, fl >> 2, 10);
    } else if (st == 3) {
      const int32_t y = crackY(j, HM[j] - 1) + 4, x = HX[j] + swing(j, y);
      // the punk comes in from low on one side and goes back out
      const int32_t t = HT[j], rch = t < 30 ? t : t < 44 ? 30 : 30 - (t - 44);
      const int32_t sx = HU[j] ? W + 4 : -5, sy = GY - 2;
      const int32_t tx = sx + (x - sx) * rch / 30, ty = sy + (y + 1 - sy) * rch / 30;
      for (int32_t k = 1; k < 16; k++) {
        const int32_t px = tx + (sx - tx) * k / 24, py = ty + (sy - ty) * k / 24;
        put(px, py, 90, 70, 50);
      }
      const int32_t gl = 200 + ((SIN[((uint32_t)tc * 37u) & 1023u] * 40) >> 14);
      add(tx, ty, gl, gl >> 1, gl >> 3);
      add(tx + (HU[j] ? 1 : -1), ty, gl >> 2, gl >> 3, 0);
      if (t >= 30 && t < 44 && (tc & 1)) add(x + ((tc & 2) ? 1 : -1), y - 1, 255, 220, 120);
    }
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, (uint8_t)c8(FB[o]), (uint8_t)c8(FB[o + 1]), (uint8_t)c8(FB[o + 2]));
    }
  PFCanvas::present();
}
}  // namespace PaperThunder
