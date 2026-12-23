// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Somewhere Has to Give
// Author:  patternflow-lab
// Lineage: original, pattern round 679
// Twin:    incoming/pattern-study/patterns/somewhere-has-to-give.js (the JavaScript is the source of truth)
// Round:   679
//
// The device's copy of Somewhere Has to Give, in the form Pattern Lab's C++
// export writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 60 KB from the heap: a frame, 256 lines of skin for what is behind the lace,
// the cloth in front and one repeat of the cord. An LED in the gap costs two reads of the skin and a quarter turn from a
// table, one on the cloth a single read. The lace costs only the LEDs under it and its shadow: each line of a run is
// entered where the run is. The lace itself is at most 31 lengths and 16 gaps, 60 times a second. No libm call runs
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

namespace SomewhereHasToGive {
const char* NAME = "Somewhere Has to Give";
const char* const KNOB_LABELS[4] = {"Lacing", "Holes", "Slack", "Lump"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;            // 60 ticks a second
constexpr int32_t MAXR = 16, MAXH = 32;    // rows of holes, runs of lace from one hole to the next
static const int8_t PITCH[5] = {34, 26, 20, 15, 11}, ROWS[5] = {8, 9, 11, 13, 16};  // LEDs from one row of holes to the next, and rows, two of them off either end
static const int16_t HALF[5] = {900, 790, 680, 550, 430}, INSET[5] = {2500, 2200, 1900, 1550, 1250}, RING[5] = {1500, 1330, 1160, 920, 700};  // half the lace, hole to edge, the metal round a hole: 256ths of an LED
constexpr int32_t GAP = 2500, OPEN = 12500;  // half the gap a lace is cut for, and flung wide
constexpr int32_t SUITN = 10, SKINN = 8, KINDS = 7, CLOTHS = 5;
constexpr int32_t FAR = 1 << 20;
// cloth, its second colour, the band the holes are in, its piping, the lace, its fleck, the metal
static const uint32_t SUITS[SUITN][7] = {
    {0x1e50e6, 0x0f2da0, 0x141432, 0xffd200, 0xff5a28, 0xfff5e6, 0xd2dcf0},
    {0xd2143c, 0x960f32, 0x280a1e, 0xffaf28, 0x5af0dc, 0xf5ffff, 0xffc850},
    {0x0a8c6e, 0x06645a, 0xfff0d2, 0xff6428, 0x1e1e5a, 0xff4678, 0xb46432},
    {0x6e28c8, 0x46148c, 0x1e0a3c, 0xff6ec8, 0xc8ff3c, 0x28285a, 0xd2dcf0},
    {0xf56e14, 0xc84b0a, 0x1e1e46, 0xfff0dc, 0x46c8ff, 0xf5fff5, 0xd2dcf0},
    {0x282850, 0x3c3c78, 0xdc1e46, 0xfff0e6, 0xfafafa, 0x1e82ff, 0xffc850},
    {0xffbe1e, 0xeb960a, 0x5a1446, 0xfff0d2, 0xff6eaa, 0xfff5fa, 0xd2dcf0},
    {0xff78a0, 0xe65082, 0xfff0eb, 0x0a5a64, 0x0a7878, 0xffd23c, 0xc8963c},
    {0x14a0c8, 0x0a7396, 0x0f2841, 0xfff5dc, 0xff3c50, 0xfff5f0, 0xd2dcf0},
    {0xebe1cd, 0xcdb99b, 0xa01e32, 0xebe1cd, 0x1e1e32, 0xffc83c, 0xffc850},
};
static const uint32_t SKINS[SKINN][3] = {
    {0xff4696, 0xffe6eb, 0xffc31e},
    {0xffcd1e, 0xf0412d, 0x5a1450},
    {0x28d2be, 0x0a3c78, 0xfffad2},
    {0xff7828, 0xfff0c8, 0xc81e5a},
    {0x7ddc3c, 0x0a5a46, 0xf5ffb4},
    {0xb482ff, 0x3c1482, 0xffd7f5},
    {0xf5f0e1, 0xeb2837, 0x141e50},
    {0x3ca0ff, 0xfafaf0, 0xff5032},
};

float lacingK = 0.0f, holesK = 2.0f, slackK = 0.0f, lumpK = 0.06f;  // where the Lab opens them

static uint32_t *B = nullptr, *LT = nullptr;
static uint8_t *TEX = nullptr, *FT = nullptr;
static int16_t SINE[1024], ASN[129];
static uint32_t BR[256], FR[128];
static uint8_t PROF[256];
static int32_t RY[MAXR], G[MAXR], V[MAXR], PULL[MAXR];
static bool HELD[MAXR];
static uint8_t HA[MAXH], HB[MAXH], HK[MAXH], HS[MAXH];
static int32_t REST[MAXH], LEN[MAXH], TEN[MAXH], AT[MAXH], LO[MAXH], HI[MAXH];
static int32_t FIRST[5], TOTAL[4], CUT[4];
static int32_t EL[H], ER[H], HX[MAXR * 2];
static uint32_t rs = 1, acc = 0;
static int32_t t = 0, k1 = 0, k2 = 2, k3 = 0, k4 = 0;
static int32_t rows = 0, pitch = 1, runs = 0, strands = 0;
static int32_t phase = 0, wait = 0, heave = 0, ran = 0, up = 0, slip = 0, longest = 1;
static int32_t scroll = 0, made = 0, lumpAt = 0, lumpL = 1, lumpA = 0, band = 0, bandEnd = 0, kind = 0, skin = 0, side = 0, suit = 0, cloth = 0;
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t isqrt(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 15; b; b >>= 1)
    if ((int64_t)(r + b) * (r + b) <= v) r += b;
  return r;
}
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 16) % (uint32_t)m);
}
static inline uint32_t mix(uint32_t a, uint32_t b, int32_t k) {
  const uint32_t kb = (uint32_t)k, z = 256u - kb;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * kb) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * kb) >> 8) & 0xff00u);
}
static inline uint32_t dim(uint32_t c, int32_t k) {
  const uint32_t kb = (uint32_t)k;
  return ((((c & 0xff00ffu) * kb) >> 8) & 0xff00ffu) | ((((c & 0xff00u) * kb) >> 8) & 0xff00u);
}
static inline uint32_t lit(uint32_t c, int32_t k) { return k > 256 ? mix(c, 0xffffffu, k - 256) : dim(c, k); }

// ---- the lace ---------------------------------------------------------------
// A hole is row * 2 + side. A run goes from hole a to hole b: kind 0 out of a, over
// its edge, across, and in under the other side; 1 across on top; 2 across underneath;
// 3 down the back of one side; 4 down the front of one side.
static void hop(int32_t a, int32_t b, int32_t what) {
  HA[runs] = (uint8_t)a;
  HB[runs] = (uint8_t)b;
  HK[runs] = (uint8_t)what;
  HS[runs] = (uint8_t)(strands - 1);
  runs++;
}
static void thread() {
  const int32_t n = rows, w = k1;
  runs = strands = 0;
  if (w == 0 || w == 4) {
    for (int32_t st = 0; st < 2; st++) {
      int32_t sd = st;
      FIRST[strands++] = runs;
      for (int32_t i = 0; i < n - 1; i++) {
        if (w == 4 && (i & 1)) {
          hop(i * 2 + sd, i * 2 + 2 + sd, 4);
        } else {
          hop(i * 2 + sd, i * 2 + 3 - sd, 0);
          sd = 1 - sd;
        }
      }
    }
  } else if (w == 3) {
    for (int32_t st = 0; st < 4; st++) {
      int32_t sd = st & 1;
      FIRST[strands++] = runs;
      for (int32_t i = st >> 1; i + 2 < n; i += 2) {
        hop(i * 2 + sd, i * 2 + 5 - sd, 0);
        sd = 1 - sd;
      }
    }
  } else {
    int32_t sd = 0;
    FIRST[strands++] = runs;
    for (int32_t i = 0; i < n; i++) {
      hop(i * 2 + sd, i * 2 + 1 - sd, 1);
      sd = 1 - sd;
      if (i == n - 1) break;
      if (w == 1) {
        hop(i * 2 + sd, i * 2 + 2 + sd, 3);
      } else {
        hop(i * 2 + sd, i * 2 + 3 - sd, 2);
        sd = 1 - sd;
      }
    }
  }
  FIRST[strands] = runs;
}
// how long each run is as things stand, 16ths of an LED, and where along its strand it starts
static void measure() {
  const int32_t e = INSET[k2];
  int32_t p = 0;
  longest = 1;
  for (int32_t h = 0; h < runs; h++) {
    const int32_t a = HA[h], b = HB[h], i = a >> 1, j = b >> 1;
    const int32_t dx = ((a ^ b) & 1 ? G[i] + G[j] + 2 * e : G[i] - G[j]) >> 4, dy = (RY[j] - RY[i]) >> 4;
    LEN[h] = imax(isqrt(dx * dx + dy * dy), 1);
    if (h == FIRST[HS[h]]) p = 0;
    AT[h] = p;
    p += LEN[h];
    if (p > longest) longest = p;
  }
}
// what there is of each strand: enough for the same gap all the way up
static void cutToLength() {
  const int32_t g = GAP + (k3 < 0 ? (k3 * 1850) >> 8 : (k3 * 2300) >> 8), e = INSET[k2];
  for (int32_t k = 0; k < strands; k++) {
    int32_t sum = 0;
    for (int32_t h = FIRST[k]; h < FIRST[k + 1]; h++) {
      const int32_t a = HA[h], b = HB[h], dx = (a ^ b) & 1 ? (g + e) >> 3 : 0, dy = (RY[b >> 1] - RY[a >> 1]) >> 4;
      sum += isqrt(dx * dx + dy * dy);
    }
    TOTAL[k] = sum;
  }
}
// share a strand's length out over its runs in proportion to where they are
static void shareOut() {
  for (int32_t k = 0; k < strands; k++) {
    int32_t sum = 0, had = 0;
    for (int32_t h = FIRST[k]; h < FIRST[k + 1]; h++) sum += LEN[h];
    for (int32_t h = FIRST[k]; h < FIRST[k + 1]; h++) had += REST[h] = LEN[h] * TOTAL[k] / sum;
    REST[FIRST[k]] += TOTAL[k] - had;
  }
}
static void hold() {
  phase = 0;
  heave = 0;
  wait = 1500 + rnd(1100);
}
static void lay() {
  const int32_t on = rows, D0 = pitch, y0 = RY[0];
  int32_t old[MAXR];
  for (int32_t i = 0; i < MAXR; i++) old[i] = G[i];
  rows = ROWS[k2];
  pitch = PITCH[k2] * 256;
  for (int32_t i = 0; i < rows; i++) {
    RY[i] = 16384 + (((2 * i - rows + 1) * pitch) >> 1);
    G[i] = on ? imin(old[clip((RY[i] - y0 + (D0 >> 1)) / D0, 0, on - 1)], 5200) : GAP;
    V[i] = 0;
  }
  thread();
  cutToLength();
  measure();
  shareOut();
  if (phase) hold();
}
// ---- what is behind it ------------------------------------------------------
// half its width at a line of the body, 256ths of an LED
static int32_t wide0 = 2900, wide1 = 4000;
static inline int32_t girth(int32_t v) { return wide0 + ((PROF[v & 255] * wide1) >> 8); }
// one more line of the body comes up from below: how fat it is, and what is on its skin
static void bodyline() {
  const int32_t v = made++;
  if (v >= lumpAt + lumpL) {
    lumpAt = v + 12 + rnd(34);
    lumpL = 34 + rnd(40);
    lumpA = 140 + rnd(116);
  }
  int32_t q = 0;
  if (v >= lumpAt) {
    const int32_t a = SINE[(v - lumpAt) * 512 / lumpL];
    q = (((a * a) >> 14) * lumpA) >> 14;
  }
  PROF[v & 255] = (uint8_t)q;
  if (v >= bandEnd) {
    band = v;
    bandEnd = v + 60 + rnd(60);
    kind = (kind + 1 + rnd(KINDS - 1)) % KINDS;
    skin = (skin + 1 + rnd(SKINN - 1)) % SKINN;
    side ^= 128;
    const uint32_t* p = SKINS[skin];
    for (int32_t i = 0; i < 64; i++) {
      BR[side + i] = mix(p[0], p[1], i * 4 + (i >> 4));
      BR[side + 64 + i] = mix(p[1], p[2], i * 4 + (i >> 4));
    }
  }
  const int32_t w = v - band;
  uint8_t* T = TEX + (v & 255) * 64;
  for (int32_t u = 0; u < 64; u++) {  // 64 round it; about one and a half to an LED
    int32_t o = 0;
    if (w < 3) {
      o = 127;
    } else if (kind == 0) {  // dots with a middle
      const int32_t x = ((u + ((w / 20) & 1) * 16) & 31) - 16, y = (w % 20) - 10, d = x * x * 122 + y * y * 256;
      o = clip((13500 - d) >> 6, 0, 63) + clip((3000 - d) >> 5, 0, 64);
    } else if (kind == 1) {  // rings
      const int32_t y = w % 24;
      o = clip(imin(y - 4, 19 - y) * 40, 0, 63) + clip(imin(y - 9, 14 - y) * 40, 0, 64);
    } else if (kind == 2) {  // chevrons
      const int32_t y = (w + ((iabs(((u + 16) & 31) - 16) * 11) >> 3)) % 24;
      o = clip(imin(y - 3, 17 - y) * 32, 0, 63) + clip(imin(y - 8, 13 - y) * 32, 0, 64);
    } else if (kind == 3) {  // checks
      const int32_t a = (u >> 4) & 1, b = w % 24 < 12 ? 1 : 0;
      o = a + b == 1 ? 63 : a ? 127 : 0;
    } else if (kind == 4) {  // lengthways
      const int32_t x = (u + ((SINE[(w * 18) & 1023] * 5) >> 14)) & 15;
      o = clip(imin(x - 1, 9 - x) * 32, 0, 63);
    } else if (kind == 5) {  // scales
      const int32_t x = ((u + ((w / 9) & 1) * 8) & 15) - 8, y = w % 9, d = x * x + ((y * y * 5) >> 2);
      o = clip((86 - d) * 3, 0, 63) + clip((26 - d) * 6, 0, 64);
    } else {  // diamonds
      const int32_t x = iabs((u & 31) - 16), y = iabs((w % 28) - 14), d = x * 7 + y * 8;
      o = clip((118 - d) * 3, 0, 63) + clip((56 - d) * 3, 0, 64);
    }
    T[u] = (uint8_t)(o | side);
  }
}
// ---- what is in front -------------------------------------------------------
static void dress() {
  const uint32_t* p = SUITS[suit];
  const int32_t tw = (INSET[k2] * 2 + 128) >> 8, m = cloth;
  for (int32_t i = 0; i < 64; i++) {
    FR[i] = mix(p[0], p[1], i * 4);
    FR[64 + i] = mix(p[2], p[3], i * 4);
  }
  for (int32_t y = 0; y < 128; y++)
    for (int32_t u = 0; u < 64; u++) {
      int32_t o;
      if (u < tw) {
        o = u >= tw - 2 ? 127 : 64;
      } else if (m == 0) {  // slanting, so the two sides make chevrons
        o = clip(imin((y + u) & 15, 11 - ((y + u) & 15)) * 24, 0, 63);
      } else if (m == 1) {  // hoops
        o = (y >> 3) & 1 ? 63 : 0;
      } else if (m == 2) {  // quilted
        const int32_t a = (y + u) & 15, b = (y - u) & 15;
        o = clip(63 - imin(imin(a, 16 - a), imin(b, 16 - b)) * 22, 0, 63);
      } else if (m == 3) {  // pinstripes
        o = ((u - tw) & 7) < 3 ? 63 : 0;
      } else {  // spots
        const int32_t x = ((u + ((y >> 3) & 1) * 8) & 15) - 8, z = (y & 7) - 4;
        o = clip((14 - x * x - z * z) * 6, 0, 63);
      }
      FT[y * 64 + u] = (uint8_t)o;
    }
  for (int32_t i = 0; i < 64; i++)  // twisted cord: 64 steps to a repeat, 16 across
    for (int32_t d = 0; d < 16; d++) {
      const int32_t w = (i + d * 2) & 63, e = d - 6;
      LT[i * 16 + d] = dim(w < 40 ? p[4] : p[5], clip(262 - e * e * 2, 90, 256));
    }
}
// ---- time -------------------------------------------------------------------
static void tick() {
  t++;
  const int32_t n = rows, e = INSET[k2], ph = phase;
  scroll += 34 + ((SINE[(t >> 1) & 1023] * 22) >> 14) + ((SINE[((int32_t)((uint32_t)t * 13u) >> 4) & 1023] * 18) >> 14);
  while (made * 256 < scroll + 35840) bodyline();
  measure();
  for (int32_t i = 0; i < n; i++) {
    PULL[i] = 0;
    HELD[i] = false;
  }
  for (int32_t h = 0; h < runs; h++) {
    // how much of this run is there
    int32_t lo = FAR, hi = FAR;
    if (ph == 2) {
      const int32_t c = CUT[HS[h]] - AT[h];
      lo = c - ran;
      hi = c + ran;
    } else if (ph == 3) {
      lo = -FAR;
    } else if (ph == 4) {
      if (up) {
        lo = -FAR;
        hi = longest - ran - AT[h];
      } else {
        lo = ran - AT[h];
      }
    }
    LO[h] = lo;
    HI[h] = hi;
    if (lo < LEN[h] && hi > 0) {
      TEN[h] = 0;
      REST[h] = LEN[h];
      continue;
    }
    const int32_t a = HA[h], b = HB[h], i = a >> 1, j = b >> 1, T = TEN[h] = imax(LEN[h] - REST[h], -40) * 4;
    HELD[i] = HELD[j] = true;
    if (T > 0 && ((a ^ b) & 1)) {
      const int32_t f = T * ((G[i] + G[j] + 2 * e) >> 4) / LEN[h];
      PULL[i] += f;
      PULL[j] += f;
    }
  }
  if (ph < 2) {
    for (int32_t k = 0; k < strands; k++) {  // a new lace is longer than it should be until it is drawn up
      int32_t sum = 0;
      for (int32_t h = FIRST[k]; h < FIRST[k + 1]; h++) sum += REST[h];
      const int32_t h = up ? FIRST[k] : FIRST[k + 1] - 1, f = clip(sum - TOTAL[k], -24, REST[h] * 2 > LEN[h] ? 24 : 0);
      REST[h] -= f;
      TEN[h] += f * 4;
    }
    for (int32_t j = 0; j < 3; j++)  // the lace slips through the holes to whichever side pulls harder
      for (int32_t h = 1; h < runs; h++) {
        if (HS[h] != HS[h - 1]) continue;
        const int32_t d = TEN[h] - TEN[h - 1];
        if (iabs(d) < 13) continue;
        const int32_t f = d / 14;
        REST[h] += f;
        REST[h - 1] -= f;
        TEN[h] -= f * 4;
        TEN[h - 1] += f * 4;
      }
  }
  const int32_t v0 = scroll >> 8;
  int32_t shut = OPEN;
  for (int32_t i = 0; i < n; i++) {
    int32_t R = girth(v0 + clip(RY[i] >> 8, -6, 134));
    R += (R * heave) >> 8;
    int32_t F = -PULL[i] + ((G[imax(i - 1, 0)] + G[imin(i + 1, n - 1)] - 2 * G[i]) >> 5);
    if (ph == 2 && !HELD[i]) F += (OPEN + 1500 - G[i]) >> 4;
    else if (ph == 3) F += (OPEN - G[i]) >> 3;
    else if (ph == 4 && !HELD[i]) F += (GAP + 1300 - G[i]) >> 5;
    else F += (R - G[i]) >> 3;
    if (ph == 1) F += ((rnd(513) - 256) * heave) >> 8;
    V[i] = ((V[i] * 226) >> 8) + (F >> 3);
  }
  for (int32_t i = 0; i < n; i++) {
    G[i] += V[i];
    if (G[i] < 200 || G[i] > OPEN) {
      G[i] = clip(G[i], 200, OPEN);
      V[i] = 0;
    }
    if (G[i] < shut) shut = G[i];
  }
  // and what comes next
  wait--;
  if (ph == 0) {
    if (wait < 0 && (PROF[(v0 + 64) & 255] > 130 || wait < -600)) {
      phase = 1;
      wait = 130;
    }
  } else if (ph == 1) {
    heave = imin(heave + 2, 256);
    if (wait < 0) {  // it goes where the gap is widest
      int32_t w = -1, y = 64;
      for (int32_t h = 0; h < runs; h++) {
        const int32_t m = (RY[HA[h] >> 1] + RY[HB[h] >> 1]) >> 9, o = G[HA[h] >> 1] + G[HB[h] >> 1];
        if (m > 16 && m < 112 && o > w) {
          w = o;
          y = m;
        }
      }
      for (int32_t h = runs - 1, best = 999; h >= 0; h--) {
        const int32_t m = iabs(((RY[HA[h] >> 1] + RY[HB[h] >> 1]) >> 9) - y), k = HS[h];
        if (h == FIRST[k + 1] - 1) best = 999;
        if (m < best) {
          best = m;
          CUT[k] = AT[h] + (LEN[h] >> 1);
        }
      }
      phase = 2;
      ran = 16;
      wait = 240;
    }
  } else if (ph == 2) {
    ran += 60;
    heave = imax(heave - 4, 0);
    if (shut >= OPEN - 600 || wait < 0) {
      phase = 3;
      wait = 50 + rnd(50);
      suit = (suit + 1 + rnd(SUITN - 1)) % SUITN;
      cloth = (cloth + 1 + rnd(CLOTHS - 1)) % CLOTHS;
      up = rnd(2);
      dress();
    }
  } else if (ph == 3) {
    heave = 0;
    if (wait < 0) {
      phase = 4;
      ran = -(longest * 60 / 130);  // once the sides have come in
    }
  } else {
    ran += longest / 130 + 1;
    slip = -ran;
    if (ran > longest + 32) hold();
  }
}

void setup() {
  if (!B) B = (uint32_t*)PFMem::alloc(N * sizeof(uint32_t));
  if (!LT) LT = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  if (!TEX) TEX = (uint8_t*)PFMem::alloc(256 * 64);
  if (!FT) FT = (uint8_t*)PFMem::alloc(128 * 64);
  if (!B || !LT || !TEX || !FT) return;
  for (int32_t a = 0; a < 1024; a++) {  // Bhaskara's sine, 1024 to the turn, Q14
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t i = 0, a = 0; i <= 128; i++) {  // how far round a cylinder a point i/128 of the way out sits, 256 to the quarter turn
    while (a < 256 && SINE[a] < i * 128) a++;
    ASN[i] = (int16_t)a;
  }
}

static inline int32_t knob256(float v) { return clip(PFMath::ifloor(v * 256.0f), -256, 256); }

void update(float dt, const InputFrame& input) {
  if (!B || !LT || !TEX || !FT) return;
  PFParams::apply(input, 0, &lacingK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &holesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &slackK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lumpK, -1.0f, 1.0f, 2.0f / 48.0f);
  const int32_t n1 = clip(PFMath::ifloor(lacingK + 0.5f), 0, 4), n2 = clip(PFMath::ifloor(holesK + 0.5f), 0, 4), n3 = knob256(slackK);
  const bool other = n1 != k1 || n2 != k2, holes = n2 != k2, slack = n3 != k3;
  k1 = n1;
  k2 = n2;
  k3 = n3;
  k4 = knob256(lumpK);
  wide0 = 2900 - ((k4 * (k4 < 0 ? 1300 : 1700)) >> 8);
  wide1 = 4000 + ((k4 * (k4 < 0 ? 3900 : 2700)) >> 8);
  if (!init) {
    init = true;
    rs = esp_random();
    if (!rs) rs = 1;
    suit = rnd(SUITN);
    cloth = rnd(CLOTHS);
    skin = rnd(SKINN);
    kind = rnd(KINDS);
    lay();
    dress();
    hold();
    for (int32_t i = 0; i < 300 || (PROF[((scroll >> 8) + 60) & 255] < 200 && i < 1200); i++) tick();  // until there is a lump to look at
  } else if (other) {
    lay();
    if (holes) dress();
  } else if (slack) {
    cutToLength();
    if (phase < 2) shareOut();
  }
  acc += (uint32_t)clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= (uint32_t)TICK) {
    acc -= TICK;
    tick();
  }
}

// ---- light ------------------------------------------------------------------
static inline int32_t mid(int32_t y) {
  return 8192 + ((SINE[(((y * 5) >> 2) + (t >> 1)) & 1023] * 700) >> 14) + ((SINE[(y * 3 - ((int32_t)((uint32_t)t * 5u) >> 3)) & 1023] * 420) >> 14);
}

static void drawRun(int32_t h) {
  const int32_t a = HA[h], b = HB[h], k = HK[h], hw = HALF[k2], lo = LO[h] * 16, hi = HI[h] * 16;
  if (lo <= 0 && hi >= LEN[h] * 16) return;
  const int32_t x0 = HX[a], y0 = RY[a >> 1], x1 = HX[b], y1 = RY[b >> 1];
  const int32_t dx = (x1 - x0) >> 4, dy = (y1 - y0) >> 4, L = imax(isqrt(dx * dx + dy * dy), 1), end = L * 16;
  const int32_t ux = dx * 4096 / L, uy = dy * 4096 / L;
  int32_t ph = slip;
  for (int32_t q = FIRST[HS[h]]; q < h; q++) ph += REST[q];
  const int32_t step = 64 * 65536 / (hw * 5), across = 8 * 65536 / hw, cap = 32768 / hw, hw2 = hw * hw, r = hw + 900;
  const int32_t X0 = clip((imin(x0, x1) - r) >> 8, 0, W), X1 = clip((imax(x0, x1) + r) >> 8, 0, W);
  const int32_t Y0 = clip((imin(y0, y1) - r) >> 8, 0, H), Y1 = clip((imax(y0, y1) + r) >> 8, 0, H);
  const int32_t sa = (200 * ux + 420 * uy) >> 12, sd = (420 * ux - 200 * uy) >> 12;  // where its shadow falls
  const int32_t before = (ph + (phase == 2 ? ran : 0)) * 16, after = (ph + (phase == 2 ? -ran : 0)) * 16;
  // how far from its middle line anything of it is seen, and the part of a line that is nearer than that
  const int32_t reach = hw + 351 + iabs(sd) + 2, uya = iabs(uy);
  const float inv = uya > 64 ? 1.0f / (float)(uya * 256) : 0.0f;
  const int32_t half = uya > 64 ? (int32_t)((float)reach * 4096.0f * inv) + 2 : W;
  const int32_t stepA = ux * 256, stepD = uy * 256;
  for (int32_t y = Y0; y < Y1; y++) {
    const int32_t qy = y * 256 + 128 - y0;
    int32_t xa = X0, xb = X1;
    if (uya > 64) {
      const int32_t c = (x0 >> 8) + (int32_t)((float)(uy < 0 ? -qy * ux : qy * ux) * inv);
      xa = imax(xa, c - half);
      xb = imin(xb, c + half + 1);
    }
    const int32_t el = EL[y], er = ER[y];
    const int32_t qx0 = xa * 256 + 128 - x0;
    int32_t na = qx0 * ux + qy * uy, nd = qy * ux - qx0 * uy;
    uint32_t* p = B + y * W + xa;
    for (int32_t x = xa; x < xb; x++, p++, na += stepA, nd -= stepD) {
      const int32_t al = na >> 12, d = nd >> 12;
      if (al > lo && al < hi) continue;
      const int32_t a2 = al - sa, o2 = a2 < 0 ? -a2 : a2 > end ? a2 - end : 0, m = clip(hw + 350 - iabs(d - sd) - o2, 0, 500);
      int32_t c = hw - iabs(d) + 128;
      if (!m && c <= 0) continue;
      const int32_t px = x * 256 + 128;
      int32_t in1 = 9999, cov = 256;  // how far inside the edge that covers it
      if (k == 0) in1 = b & 1 ? er - px : px - el;
      else if (k == 2) in1 = imin(er - px, px - el);
      if (in1 < 128) {
        cov = in1 + 128;
        if (cov <= 0) continue;
      }
      if (m) *p = dim(*p, 256 - ((((m * 66) >> 8) * cov) >> 8));
      const int32_t over = al < 0 ? -al : al > end ? al - end : 0;
      if (c <= 0 || over > hw + 128) continue;
      if (over) c = ((((hw2 - d * d - over * over) >> 4) * cap) >> 12) + 128;
      c = imin(c, 256);
      if (c <= 0) continue;
      uint32_t v = LT[((((al + (al <= lo ? before : after)) >> 2) * step >> 14) & 63) * 16 + clip(((d + hw) * across) >> 16, 0, 15)];
      if (in1 < 700) v = dim(v, 150 + ((imax(in1, 0) * 38) >> 8));
      if (k == 2) v = dim(v, 190);
      *p = c * cov >= 65536 ? v : mix(*p, v, (c * cov) >> 8);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!B || !LT || !TEX || !FT) {
    PFCanvas::present();
    return;
  }
  const int32_t n = rows, e = INSET[k2], bf = scroll & 255, sv = scroll >> 8, tw = (e * 2 + 128) >> 8;
  for (int32_t q = 0; q < n * 2; q++) HX[q] = mid(RY[q >> 1] >> 8) + (q & 1 ? G[q >> 1] + e : -G[q >> 1] - e);
  const int32_t rec = 16777216 / pitch;
  for (int32_t y = 0; y < H; y++) {
    const int32_t Y = y * 256 + 128 - RY[0], i = clip(Y / pitch, 0, n - 2), f = ((Y - i * pitch) * rec) >> 16, ff = (f * f * (768 - 2 * f)) >> 16, bv = sv + y;
    const int32_t Ry = (girth(bv) * (256 - bf) + girth(bv + 1) * bf) >> 8;
    int32_t g = (G[i] * (256 - ff) + G[i + 1] * ff) >> 8;
    g += (imax(Ry - g, 0) * ((f * (256 - f)) >> 6) * 56) >> 16;  // it bellies out between the holes
    const int32_t cx = mid(y), el = EL[y] = cx - g, er = ER[y] = cx + g;
    uint32_t* p = B + y * W;
    // LEDs with any of the gap in them
    const int32_t xa = clip((el - 128) >> 8, 0, W), xb = clip((er + 383) >> 8, xa, W);
    if (xa < xb) {
      const int32_t wide = imin(g, 8600), Re = imax(Ry, wide + (wide >> 3) + 200), rc = 8388608 / Re, um = imax(Re * 31 / 5200, 31);
      const int32_t shade = 250 + clip((girth(bv + 3) - girth(bv - 3)) >> 4, -70, 70);
      const uint8_t *T0 = TEX + (bv & 255) * 64, *T1 = TEX + ((bv + 1) & 255) * 64;
      for (int32_t x = xa; x < xb; x++) {
        const int32_t px = x * 256 + 128, q = px - cx, tt = imin((iabs(q) * rc) >> 16, 128), a = (ASN[tt] * um) >> 8, u = (q < 0 ? 31 - a : 32 + a) & 63;
        const int32_t o0 = T0[u], o1 = T1[u], o = (o0 ^ o1) & 128 ? o0 : (o0 * (256 - bf) + o1 * bf) >> 8;
        const int32_t lip = imin(px - el, er - px), k = shade - ((tt * tt * 100) >> 14) + (q > 0 ? -((tt * 50) >> 7) : (tt * 20) >> 7);
        p[x] = lit(BR[o], (clip(k, 60, 310) * clip(120 + (lip >> 3), 120, 256)) >> 8);
      }
    }
    // the cloth is drawn into folds at the holes that are pulled
    const int32_t near = f < 128 ? 128 - f : f - 128, pl = imin(PULL[f < 128 ? i : i + 1] >> 1, 256), fold = ((near - 64) * pl) >> 8;
    const uint8_t* F = FT + y * 64;
    for (int32_t sd = 0; sd < 2; sd++) {
      const int32_t x0 = sd ? clip((er - 256) >> 8, 0, W) : 0, x1 = sd ? W : clip((el + 512) >> 8, 0, W);
      for (int32_t x = x0; x < x1; x++) {
        const int32_t px = x * 256 + 128, d = sd ? px - er : el - px, cf = d + 128;
        if (cf <= 0) continue;
        const int32_t u = clip(d >> 8, 0, 63);
        int32_t k = d < 260 ? 150 + (d >> 1) : d < 700 ? 280 - ((d - 260) >> 3) : 236;
        if (u >= tw) k += (fold * imax(64 - (u - tw) * 3, 0)) >> 6;
        const uint32_t v = lit(FR[F[u]], k);
        p[x] = cf >= 256 ? v : mix(p[x], v, cf);
      }
    }
  }
  const int32_t rr = RING[k2], ir = (rr * 9) >> 4, cap = 32768 / rr, cap2 = 32768 / ir, shine = 65536 * 75 / rr;
  const uint32_t metal = SUITS[suit][6];
  for (int32_t q = 0; q < n * 2; q++) {
    const int32_t x0 = HX[q], y0 = RY[q >> 1], xa = clip((x0 - rr) >> 8, 0, W), xb = clip((x0 + rr + 256) >> 8, 0, W), yb = clip((y0 + rr + 256) >> 8, 0, H);
    for (int32_t y = clip((y0 - rr) >> 8, 0, H); y < yb; y++)
      for (int32_t x = xa; x < xb; x++) {
        const int32_t X = x * 256 + 128 - x0, Y = y * 256 + 128 - y0, d = X * X + Y * Y, c = clip(((((rr * rr - d) >> 4) * cap) >> 12) + 128, 0, 256);
        if (!c) continue;
        const int32_t hole = clip(((((ir * ir - d) >> 4) * cap2) >> 12) + 128, 0, 256);
        uint32_t* p = B + y * W + x;
        *p = mix(*p, mix(dim(metal, clip(190 - (((X + Y) * shine) >> 16), 90, 256)), 0x0a0a14u, hole), c);
      }
  }
  // the lace: what goes underneath, then every other run, then the runs that cross over them
  for (int32_t o = 0; o < 3; o++)
    for (int32_t h = 0; h < runs; h++) {
      const int32_t k = HK[h];
      if (k != 3 && (k == 2 ? 0 : 1 + (((HA[h] >> 1) + HA[h]) & 1)) == o) drawRun(h);
    }
  const uint32_t* p = B;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const uint32_t v = *p++;
      PFCanvas::setPixel(x, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
    }
  PFCanvas::present();
}
}  // namespace SomewhereHasToGive
