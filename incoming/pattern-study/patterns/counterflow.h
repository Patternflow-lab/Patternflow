// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Counterflow
// Author:  patternflow-lab
// Lineage: original, pattern round 516; lane formation in pedestrian counterflow, from the social force model of Dirk Helbing and Péter Molnár (1995)
// Twin:    incoming/pattern-study/patterns/counterflow.js (the JavaScript is the source of truth)
//
// The device's copy of Counterflow, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame reads one trail word and the pillar byte at each LED, looks
// the three trail bytes up in colour tables of 256 and adds them. The
// walkers step 20 ms at a time in Q8 integers. Each step they are sorted into
// cells of 4 by 4 LEDs by a counting sort, and counted by crowd, a byte a
// crowd in one word a cell. Every third step (fourth when the hall is packed)
// a walker works out the push from the walkers in its own cell and the eight
// round it, which lie in three runs of the sorted lists, each push a table
// read by squared distance with no branch and no root, and looks at six
// cells ahead of it to choose a side. Every other step the trail words fade,
// two bytes to a multiply, and each walker adds a two by two block. The
// buffers come from PFMem, about 52 KB; the statics come to about 15 KB. No
// libm call runs after setup(), and setup() itself uses none.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Counterflow {
const char* NAME = "Counterflow";
const char* const KNOB_LABELS[4] = {"Crossing", "Crowd", "Hurry", "Pillars"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int32_t WQ = W << 8;
constexpr int32_t HQ = H << 8;
constexpr int STEP = 20;
constexpr int MAXN = 640;
constexpr int PREFILL = 700;
constexpr int32_t R = 820;
constexpr int32_t PR = 900;
constexpr int32_t PREACH = 1280;

// knobs, opening where the Lab opens them
float crossingK = 0.0f;
float crowdK = 2.0f;
float hurryK = 0.0f;
float pillarsK = 0.06f;

static int32_t SIN[1024];
static int32_t FT[512];
static int32_t PT[400];
static int32_t PA[256], PB[256], PC[256];
static int32_t PX[8], PY[8];
static int16_t CS[513];
static int16_t CP[512];
static int32_t EXG[3], EYG[3], RXG[3], RYG[3], LOOK[36];
static int32_t NG[512];

int32_t* X = nullptr;  // where each walker is, Q8
int32_t* Y = nullptr;
int32_t* VX = nullptr; // how it moves, Q8 a step
int32_t* VY = nullptr;
int32_t* V0 = nullptr; // its own walking pace
int32_t* SD = nullptr; // the side it prefers to pass on
int32_t* AL = nullptr; // how much it shows
uint8_t* G = nullptr;  // 0 walks up, 1 walks down or slantwise, 2 crosses
uint8_t* ST = nullptr; // 0 out, 1 walking, 2 a passenger, 3 leaving
int32_t* SFX = nullptr; // the push and the sidestep, worked out every other step
int32_t* SFY = nullptr;
int32_t* OX = nullptr; // the walkers sorted by cell
int32_t* OY = nullptr;
int16_t* CL = nullptr; // each walker's cell
uint32_t* TR = nullptr; // trails, a byte a crowd
uint8_t* PILL = nullptr; // the pillars as they are drawn

static uint32_t rs = 1;
static bool built = false, first = true, filled = false, tabled = false;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t now = 0;
static int32_t k1s = 0, k2s = 2048, k3s = 0, k4s = 0;
static int32_t pc = -1;
static int32_t nb = 0, na = 0, nact = 0, mixv = 0;
static int32_t tclock = 0, tleft = 0, tg = 0;
static int32_t cclock = 0, cleft = 0, cdir = 1, cyv = 0;
static int32_t rr = 0;

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

struct Stop {
  int16_t at, r, g, b;
};

static void ramp(int32_t* out, const Stop* stops, int n) {
  for (int i = 0; i < 256; i++) {
    int k = 0;
    while (k < n - 2 && i > stops[k + 1].at) k++;
    const Stop& a = stops[k];
    const Stop& b = stops[k + 1];
    const int32_t span = (b.at - a.at) ? (b.at - a.at) : 1;
    const int32_t f = ((i - a.at) * 256) / span;
    int32_t c[3];
    const int32_t av[3] = {a.r, a.g, a.b};
    const int32_t bv[3] = {b.r, b.g, b.b};
    for (int q = 0; q < 3; q++) {
      int32_t v = av[q] + ((bv[q] - av[q]) * f) / 256;
      if (v < 0) v = 0;
      if (v > 255) v = 255;
      c[q] = v;
    }
    out[i] = c[0] | (c[1] << 10) | (c[2] << 20);
  }
}

static void tables() {
  // sine in Q14, from Bhaskara's rational approximation in integers
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  // the push between two walkers, and a pillar's, by squared distance in sixteenths of an LED^2
  for (int n = 0; n < 512; n++) {
    const int32_t t = n * 4096 + 2048;
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= t) r++;
    const int32_t d = r < 96 ? 96 : r;
    FT[n] = d >= R ? 0 : ((R - d) * 256) / d;
  }
  for (int n = 0; n < 400; n++) {
    const int32_t t = n * 4096 + 2048;
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= t) r++;
    const int32_t d = r < 128 ? 128 : r;
    PT[n] = d >= PREACH ? 0 : ((PREACH - d) * 256) / d;
  }
  static const Stop SA[5] = {{0, 0, 0, 0}, {24, 40, 4, 0}, {90, 150, 34, 0}, {170, 235, 110, 12}, {255, 255, 206, 120}};
  static const Stop SB[5] = {{0, 0, 0, 0}, {24, 0, 8, 40}, {90, 0, 70, 170}, {170, 40, 170, 250}, {255, 170, 236, 255}};
  static const Stop SC[5] = {{0, 0, 0, 0}, {24, 36, 0, 22}, {90, 160, 16, 90}, {170, 245, 90, 170}, {255, 255, 214, 236}};
  ramp(PA, SA, 5);
  ramp(PB, SB, 5);
  ramp(PC, SC, 5);
  tabled = true;
}

// the colonnade: c pillars staggered down the hall
static void placePillars(int32_t c) {
  pc = c;
  for (int j = 0; j < 8; j++) {
    PX[j] = ((j & 1 ? 45 : 19) << 8) + 128;
    PY[j] = c ? ((2 * j + 1) * HQ) / (2 * c) : 0;
  }
  for (int i = 0; i < W * H; i++) PILL[i] = 0;
  const int32_t r2 = (PR >> 4) * (PR >> 4);
  for (int j = 0; j < c; j++) {
    const int32_t cx = PX[j] >> 4;
    const int32_t cy = PY[j] >> 4;
    for (int32_t y = (cy >> 4) - 5; y <= (cy >> 4) + 5; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = (cx >> 4) - 5; x <= (cx >> 4) + 5; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t dx = (x << 4) + 8 - cx;
        const int32_t dy = (y << 4) + 8 - cy;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= r2 + 1600) continue;
        int32_t v = d2 <= r2 - 1200 ? 255 : ((r2 + 1600 - d2) * 255) / 2800;
        if (v > 255) v = 255;
        // the top of the column, lit from the upper left and in shadow on the lower right
        int32_t l = 128 - ((dx + dy) * 72) / 56;
        if (l < 24) l = 24;
        if (l > 230) l = 230;
        v = (v * l) >> 8;
        if (v > PILL[y * W + x]) PILL[y * W + x] = (uint8_t)v;
      }
    }
  }
}

static void spawn(int i, int32_t x, int32_t y, int g, int kind) {
  X[i] = x;
  Y[i] = y;
  VX[i] = 0;
  VY[i] = 0;
  G[i] = (uint8_t)g;
  ST[i] = (uint8_t)kind;
  AL[i] = 0;
  V0[i] = 46 + (int32_t)(rnd() % 20u);
  SD[i] = (rnd() & 1) ? 1 : -1;
}

static int freeSlot() {
  for (int i = 0; i < MAXN; i++)
    if (ST[i] == 0) return i;
  return -1;
}

static bool ready() { return built && X && Y && VX && VY && V0 && SD && AL && G && ST && SFX && SFY && OX && OY && CL && TR && PILL; }

void setup() {
  if (!X) X = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!Y) Y = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!VX) VX = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!VY) VY = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!V0) V0 = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!SD) SD = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!AL) AL = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!G) G = (uint8_t*)PFMem::alloc(MAXN);
  if (!ST) ST = (uint8_t*)PFMem::alloc(MAXN);
  if (!SFX) SFX = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!SFY) SFY = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!OX) OX = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!OY) OY = (int32_t*)PFMem::alloc(MAXN * sizeof(int32_t));
  if (!CL) CL = (int16_t*)PFMem::alloc(MAXN * sizeof(int16_t));
  if (!TR) TR = (uint32_t*)PFMem::alloc(W * H * sizeof(uint32_t));
  if (!PILL) PILL = (uint8_t*)PFMem::alloc(W * H);
  if (!X || !Y || !VX || !VY || !V0 || !SD || !AL || !G || !ST || !SFX || !SFY || !OX || !OY || !CL || !TR || !PILL) return;
  if (!tabled) tables();
  for (int i = 0; i < MAXN; i++) {
    X[i] = Y[i] = VX[i] = VY[i] = V0[i] = AL[i] = 0;
    SD[i] = 1;
    G[i] = 0;
    ST[i] = 0;
    SFX[i] = SFY[i] = OX[i] = OY[i] = 0;
    CL[i] = 0;
  }
  for (int i = 0; i < W * H; i++) {
    TR[i] = 0;
    PILL[i] = 0;
  }
  first = true;
  filled = false;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = 0;
  k2s = 2048;
  k3s = 0;
  k4s = 0;
  pc = -1;
  nb = na = nact = mixv = 0;
  tleft = 0;
  tg = 0;
  cleft = 0;
  cdir = 1;
  cyv = 0;
  rr = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  // the opening crowd already stands in lanes of random widths, and the prefill loosens them
  int32_t x0 = 0;
  int g = (int)(rnd() & 1);
  int n = 0;
  while (x0 < W && n < 300) {
    const int32_t wd = 3 + (int32_t)(rnd() % 7u);
    const int32_t cnt = (wd * 300) / W;
    for (int32_t k = 0; k < cnt && n < 300; k++) {
      const int32_t sx = (int32_t)(((uint32_t)(x0 << 8) + rnd() % (uint32_t)(wd << 8)) % (uint32_t)WQ);
      const int32_t sy = (int32_t)(rnd() % (uint32_t)HQ);
      spawn(n, sx, sy, g, 1);
      AL[n] = 255;
      n++;
    }
    x0 += wd;
    g ^= 1;
  }
  tclock = 600 + (int32_t)(rnd() % 900u);
  cclock = 1200 + (int32_t)(rnd() % 1500u);
  built = true;
}

static void step() {
  now++;
  int32_t c4 = (k4s * 2 + 512) >> 10;
  if (c4 != pc) placePillars(c4 > 8 ? 8 : c4);
  const int32_t a1 = k1s * 4;
  const int32_t bx = sinA(a1) >> 2;
  const int32_t by = cosA(a1) >> 2;
  const int32_t k3 = k3s;
  const int32_t pace = 256 + ((k3 * (k3 > 0 ? 180 : 100)) >> 12);
  const int32_t wander = 2 + ((4096 - k3) >> 8);
  const int32_t want = 60 + ((k2s * 380) >> 12);
  const int32_t per = nact > 400 ? 4 : 3;
  const int32_t mix =
      (sinA((int32_t)((uint32_t)now * 27u) & 0x7ffffff) * 26 + sinA(((int32_t)((uint32_t)now * 17u) + 21000) & 0x7ffffff) * 18) >> 14;
  mixv = mix;

  EXG[0] = 0;
  EYG[0] = -4096;
  EXG[1] = bx;
  EYG[1] = by;
  EXG[2] = cdir * 4096;
  EYG[2] = 0;
  // but it meets the other crowd along the difference of the two headings, so that is the way it
  // looks and the line it steps off: straight on when they walk head on, half the angle off its own
  // heading when they cross; the party crossing the hall looks where it goes
  const int32_t ha = a1 >> 1;
  RXG[0] = sinA(32768 + ha) >> 2;
  RYG[0] = cosA(32768 + ha) >> 2;
  RXG[1] = sinA(ha) >> 2;
  RYG[1] = cosA(ha) >> 2;
  RXG[2] = cdir * 4096;
  RYG[2] = 0;
  for (int gg = 0; gg < 3; gg++) {
    const int32_t ex = RXG[gg];
    const int32_t ey = RYG[gg];
    for (int d = 0; d < 2; d++) {
      const int32_t far = d ? 9 * 256 : 4 * 256;
      for (int l = 0; l < 3; l++) {
        const int32_t lat = (l - 1) * 1024;
        const int k = gg * 12 + d * 6 + l * 2;
        LOOK[k] = (ex * far + -ey * lat) >> 12;
        LOOK[k + 1] = (ey * far + ex * lat) >> 12;
      }
    }
  }

  for (int c = 0; c < 513; c++) CS[c] = 0;
  for (int c = 0; c < 512; c++) NG[c] = 0;
  for (int i = 0; i < MAXN; i++) {
    if (ST[i] == 0) continue;
    const int c = ((Y[i] >> 10) << 4) | (X[i] >> 10);
    CL[i] = (int16_t)c;
    CS[c + 1]++;
    NG[c] += 1 << (G[i] << 3);
  }
  for (int c = 0; c < 512; c++) {
    CS[c + 1] = (int16_t)(CS[c + 1] + CS[c]);
    CP[c] = CS[c];
  }
  for (int i = 0; i < MAXN; i++) {
    if (ST[i] == 0) continue;
    const int k = CP[CL[i]]++;
    OX[k] = X[i];
    OY[k] = Y[i];
  }

  for (int i = 0; i < MAXN; i++) {
    if (ST[i] == 0) continue;
    const int g = G[i];
    const int32_t ex = EXG[g];
    const int32_t ey = EYG[g];
    const int32_t v0 = (V0[i] * pace) >> 8;
    int32_t fx = ((((ex * v0) >> 12) - VX[i]) * 30) >> 8;
    int32_t fy = ((((ey * v0) >> 12) - VY[i]) * 30) >> 8;
    const int32_t xi = X[i];
    const int32_t yi = Y[i];
    if ((i + now) % per == 0) {
      int32_t px = 0;
      int32_t py = 0;
      const int32_t cx = xi >> 10;
      const int32_t cy = yi >> 10;
      for (int oy = -1; oy <= 1; oy++) {
        const int ry = ((cy + oy) & 31) << 4;
        for (int run = 0; run < 2; run++) {
          int k0, k1;
          if (cx == 0) {
            k0 = run ? CS[ry | 15] : CS[ry];
            k1 = run ? CS[ry + 16] : CS[ry + 2];
          } else if (cx == 15) {
            k0 = run ? CS[ry] : CS[ry + 14];
            k1 = run ? CS[ry + 1] : CS[ry + 16];
          } else {
            if (run) break;
            k0 = CS[ry + cx - 1];
            k1 = CS[ry + cx + 2];
          }
          for (int k = k0; k < k1; k++) {
            const int32_t dx = ((xi - OX[k] + 8192) & 16383) - 8192;
            const int32_t dy = ((yi - OY[k] + 16384) & 32767) - 16384;
            int32_t n = (dx * dx + dy * dy) >> 12;
            if (n > 511) n = 511;
            const int32_t f = FT[n];
            px += dx * f;
            py += dy * f;
          }
        }
      }
      const int sh = g << 3;
      const int lk = g * 12;
      int32_t sc0 = 0, sc2 = 0, oc = 0;
      for (int d = 0; d < 2; d++) {
        const int32_t wgt = 2 - d;
        for (int l = 0; l < 3; l++) {
          const int k = lk + d * 6 + l * 2;
          const int32_t sx = (xi + LOOK[k]) & (WQ - 1);
          const int32_t sy = (yi + LOOK[k + 1]) & (HQ - 1);
          const int32_t p = NG[((sy >> 10) << 4) | (sx >> 10)];
          const int32_t same = (p >> sh) & 255;
          const int32_t opp = (p & 255) + ((p >> 8) & 255) + (p >> 16) - same;
          const int32_t v = (3 * opp - same) * wgt;
          if (l == 0) sc0 += v;
          else if (l == 1) oc += opp * wgt;
          else sc2 += v;
        }
      }
      int32_t side = (sc0 - sc2) * 48;
      if (oc) side += (sc0 > sc2 ? 1 : sc0 < sc2 ? -1 : SD[i]) * oc * 48;
      if (side > 4096) side = 4096;
      else if (side < -4096) side = -4096;
      // the sidestep is across the line it meets the others along
      SFX[i] = (px >> 12) + ((-RYG[g] * side) >> 18);
      SFY[i] = (py >> 12) + ((RXG[g] * side) >> 18);
    }
    fx += SFX[i];
    fy += SFY[i];
    for (int p = 0; p < pc; p++) {
      const int32_t dx = xi - PX[p];
      const int32_t dy = yi - PY[p];
      if (dx >= PREACH || dx <= -PREACH || dy >= PREACH || dy <= -PREACH) continue;
      const int32_t n = (dx * dx + dy * dy) >> 12;
      if (n < 400) {
        const int32_t f = PT[n];
        fx += (dx * f) >> 10;
        fy += (dy * f) >> 10;
        const int32_t lat = (dx * -ey + dy * ex) >> 12;
        const int32_t s = lat >= 0 ? 6 : -6;
        fx += (-ey * s) >> 12;
        fy += (ex * s) >> 12;
      }
    }
    fx += (int32_t)(rnd() % (uint32_t)(2 * wander + 1)) - wander;
    fy += (int32_t)(rnd() % (uint32_t)(2 * wander + 1)) - wander;
    int32_t vx = VX[i] + fx;
    int32_t vy = VY[i] + fy;
    const int32_t lim = (v0 * 7) >> 2;
    const int32_t m = (vx < 0 ? -vx : vx) + (vy < 0 ? -vy : vy);
    if (m > lim) {
      vx = (vx * lim) / m;
      vy = (vy * lim) / m;
    }
    VX[i] = vx;
    VY[i] = vy;
  }

  int32_t cb = 0;
  int32_t ca = 0;
  int32_t cn = 0;
  for (int i = 0; i < MAXN; i++) {
    const int s = ST[i];
    if (s == 0) continue;
    cn++;
    int32_t x = X[i] + VX[i];
    int32_t y = Y[i] + VY[i];
    int gate = 0;
    if (x < 0) {
      x += WQ;
      gate = 2;
    } else if (x >= WQ) {
      x -= WQ;
      gate = 2;
    }
    if (y < 0) {
      y += HQ;
      gate = 1;
    } else if (y >= HQ) {
      y -= HQ;
      gate = 1;
    }
    X[i] = x;
    Y[i] = y;
    if (s == 3) {
      AL[i] -= 26;
      if (AL[i] <= 0) {
        AL[i] = 0;
        ST[i] = 0;
      }
      continue;
    }
    if (AL[i] < 255) AL[i] = AL[i] + 20 > 255 ? 255 : AL[i] + 20;
    if (gate && s == 2) {
      ST[i] = 0;
      AL[i] = 0;
      continue;
    }
    if (gate == 1 && G[i] != 2) {
      const int up = G[i] == 0 ? 1 : 0;
      const int32_t p = 128 + (up ? -mix : mix);
      if ((int32_t)(rnd() & 255) < p) {
        G[i] = up ? 1 : 0;
        // they come in at the end this one left by, walking back, through any of the doors along it,
        // already at their own pace and lighting up as they come, so the end of the hall does not glow
        Y[i] = y < (HQ >> 1) ? HQ - 256 - (y & 255) : 256 + (y & 255);
        X[i] = (int32_t)(rnd() % (uint32_t)WQ);
        const int32_t v0 = (V0[i] * pace) >> 8;
        VX[i] = (EXG[G[i]] * v0) >> 12;
        VY[i] = (EYG[G[i]] * v0) >> 12;
        AL[i] = 0;
      }
    }
    if (ST[i] == 1) {
      cb++;
      if (G[i] == 0) ca++;
    }
  }
  nb = cb;
  na = ca;
  nact = cn;

  if (cb < want) {
    for (int k = 0; k < 2 && cb < want; k++) {
      const int i = freeSlot();
      if (i < 0) break;
      const int up = (int32_t)(rnd() & 255) < 128 + mix ? 1 : 0;
      const int32_t sx = (int32_t)(rnd() % (uint32_t)WQ);
      const int32_t sy = (int32_t)(rnd() & 255);
      spawn(i, sx, up ? HQ - 256 - sy : 256 + sy, up ? 0 : 1, 1);
      cb++;
    }
  } else if (cb > want + 4) {
    for (int k = 0; k < 3; k++) {
      rr = (rr + 1) % MAXN;
      const int i = rr;
      if (ST[i] == 1 && G[i] != 2) ST[i] = 3;
    }
  }

  tclock--;
  if (tclock <= 0 && tleft == 0) {
    tleft = 110 + (int32_t)(rnd() % 50u);
    tg = (int32_t)(rnd() & 1);
    tclock = 1100 + (int32_t)(rnd() % 1300u);
  }
  if (tleft > 0) {
    tleft--;
    const int batch = (tleft & 1) ? 2 : 1;
    for (int k = 0; k < batch; k++) {
      const int i = freeSlot();
      if (i < 0) break;
      const int32_t sx = (int32_t)(rnd() % (uint32_t)WQ);
      const int32_t sy = (int32_t)(rnd() % (uint32_t)HQ);
      const int32_t se = (int32_t)(rnd() & 511);
      if (tg == 0) spawn(i, sx, HQ - 128 - se, 0, 2);
      else if (by >= (bx < 0 ? -bx : bx)) spawn(i, sx, 128 + se, 1, 2);
      else spawn(i, bx > 0 ? 128 + se : WQ - 128 - se, sy, 1, 2);
      V0[i] += 6;
    }
  }

  cclock--;
  if (cclock <= 0 && cleft == 0) {
    cleft = 16 + (int32_t)(rnd() % 9u);
    cdir = (rnd() & 1) ? 1 : -1;
    cyv = (12 << 8) + (int32_t)(rnd() % (uint32_t)(HQ - (24 << 8)));
    cclock = 1100 + (int32_t)(rnd() % 1300u);
  }
  // they come in bunched, two at a time, so the hall sees a party and not a few strays
  if (cleft > 0 && (now & 1) == 0) {
    for (int k = 0; k < 2 && cleft > 0; k++) {
      cleft--;
      const int i = freeSlot();
      if (i < 0) break;
      const int32_t sy = cyv + (int32_t)(rnd() % 1536u) - 768;
      const int32_t sx = (int32_t)(rnd() & 511u);
      spawn(i, cdir > 0 ? 64 + sx : WQ - 64 - sx, sy, 2, 2);
      V0[i] = 52 + (int32_t)(rnd() % 10u);
    }
  }

  if ((now & 1) == 0) {
    for (int i = 0; i < W * H; i++) {
      const uint32_t p = TR[i];
      const uint32_t lo = (((p & 0x00ff00ffu) * 228u) >> 8) & 0x00ff00ffu;
      const uint32_t hi = (((p >> 8) & 255u) * 228u) >> 8;
      TR[i] = lo | (hi << 8);
    }
  }
  for (int i = 0; i < MAXN; i++) {
    if (ST[i] == 0) continue;
    const int32_t a = AL[i] >> 1;
    const int sh = G[i] << 3;
    const int32_t x0 = (X[i] - 128) >> 8;
    const int32_t y0 = (Y[i] - 128) >> 8;
    for (int oy = 0; oy < 2; oy++) {
      const int32_t yy = (y0 + oy + H) & 127;
      for (int ox = 0; ox < 2; ox++) {
        const int32_t k = (yy << 6) | ((x0 + ox + W) & 63);
        const uint32_t p = TR[k];
        const int32_t v = (int32_t)((p >> sh) & 255u) + a;
        TR[k] = (p & ~(255u << sh)) | ((uint32_t)(v > 255 ? 255 : v) << sh);
      }
    }
  }
}

static void prefill() {
  for (int i = 0; i < PREFILL; i++) step();
  filled = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = crossingK < -1.0f ? -1.0f : crossingK > 1.0f ? 1.0f : crossingK;
  const float k2 = crowdK < 0.0f ? 0.0f : crowdK > 4.0f ? 4.0f : crowdK;
  const float k3 = hurryK < -1.0f ? -1.0f : hurryK > 1.0f ? 1.0f : hurryK;
  const float k4 = pillarsK < 0.0f ? 0.0f : pillarsK > 4.0f ? 4.0f : pillarsK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 1024.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &crossingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &crowdK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hurryK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pillarsK, 0.0f, 4.0f, 4.0f / 48.0f);
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y << 6) | x;
      const uint32_t t = TR[i];
      const int32_t s = PA[t & 255u] + PB[(t >> 8) & 255u] + PC[t >> 16];
      int32_t r = s & 1023;
      int32_t g = (s >> 10) & 1023;
      int32_t bl = s >> 20;
      const int32_t p = PILL[i];
      if (p) {
        // a pale stone column; a walker brushing past still shows over it
        const int32_t sr = (p * 160) >> 8;
        const int32_t sg = (p * 150) >> 8;
        const int32_t sb = (p * 156) >> 8;
        if (sr > r) r = sr;
        if (sg > g) g = sg;
        if (sb > bl) bl = sb;
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bl > 255) bl = 255;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)bl);
    }
  }
  PFCanvas::present();
}
}  // namespace Counterflow
