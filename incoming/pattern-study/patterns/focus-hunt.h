// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Focus Hunt
// Author:  patternflow-lab
// Lineage: contrast-detection autofocus, a hill climb on image sharpness that reverses on a drop and hunts about the peak (camera practice, from memory); bokeh discs in the shape of the iris, and focus breathing, the angle of view shifting with focus (optics, from memory); automatic exposure holding a mean level (camera practice, from memory); the lights, the loop's constants and the drawing original, pattern round 342
// Twin:    incoming/pattern-study/patterns/focus-hunt.js (the JavaScript is the source of truth)
//
// The device's copy of Focus Hunt, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A frame is thirty lights, each drawn as a splat over its own bounding
// box into one row of 64 accumulators at a time, so no frame buffer exists. A
// light costs a table read for the shape, a table read for the profile and
// three multiply-adds a LED it covers. Counted on the JavaScript twin, the
// boxes come to 11,600 LEDs a frame at the opening (29,500 at the worst
// frame) and 17,000 to 19,000 with Spread up (45,000 at the worst), more than
// the 8192 LEDs because they overlap. On top of that sit 8192 tone-table
// reads, three interpolations a LED and a haze and veil pass of about 25,000
// integer steps on a 16 by 32 grid. The shape tables (the polygon's distance field on two grids and the
// round one), the tone curve and that grid come from PFMem, 24 KB, built once
// in setup(); the polygon is built again when Blades changes, 130,000 integer
// steps at 16 blades, and the profile and the amplitudes when Rim does, about
// 2500. No libm call runs after setup(), nothing is allocated, the statics
// come to about 23 KB, and the loop that hunts for focus, the lights' clocks,
// the exposure and every division are integers, so the autofocus makes the
// same decisions as the JavaScript.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FocusHunt {
const char* NAME = "Focus Hunt";
const char* const KNOB_LABELS[4] = {"Blades", "Reflex", "Spread", "Rim"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NS = 30;
constexpr int RQN = 360;
constexpr int R0 = 640;
constexpr int GB = 8192;
constexpr int RMAX = 5632;
constexpr int FLO = 2600;
constexpr int FHI = 62900;
constexpr int K0 = 10;
constexpr int AET = 88;  // the exposure aims at this mean level
constexpr int AEL = 90;
constexpr int AEH = 640;
constexpr int LOCKSTEP = 700;
constexpr int MINSTEP = 420;
constexpr int CXQ = 8064;
constexpr int CYQ = 16256;
constexpr int LBIG = 371;
constexpr int LSML = 768;
// each light also leaks a veil of its own colour that no focusing takes away, on a grid of 4 LED cells
constexpr int GW = 16;
constexpr int GH = 32;
constexpr int GLG = 260;  // Q8

// knobs, opening where the Lab opens them
float blades = 5.0f;
float reflex = 2.0f;
float spread = 0.0f;
float rim = 0.06f;

int16_t SIN[2048];  // Q14, 2048 steps a turn

static const uint8_t PAL[5][3] = {{255, 140, 26}, {255, 218, 160}, {112, 170, 255}, {255, 72, 128}, {255, 96, 16}};
static const uint8_t PICK[30] = {0, 2, 3, 0, 1, 2, 4, 0, 3, 2, 0, 3, 2, 0, 4, 3, 2, 0, 1, 3, 2, 0, 4, 3, 1, 2, 0, 3, 0, 2};
static const int16_t LAYER[5] = {-23000, -11500, 0, 11500, 23000};
static const int32_t A_COARSE[5] = {2000, 3600, 6200, 10400, 16000};
static const int32_t A_TICK[5] = {640000, 440000, 300000, 200000, 140000};
static const int32_t A_SHRINK[5] = {128, 160, 184, 214, 245};
static const int32_t A_EPS[5] = {30, 22, 14, 8, 3};
static const int32_t A_TRIG[5] = {112, 80, 56, 38, 24};
static const int32_t A_HOLD[5] = {3500000, 2400000, 1600000, 900000, 500000};
static const int16_t SWN[8] = {15, 23, 33, 49, 72, 107, 159, 230};
static const int16_t HALO[8] = {0, 0, 0, 0, 12, 20, 28, 34};
// three wide patches of haze behind the lights: indigo, umber, teal, each on slow clocks of its own
static const uint8_t HZC[3][3] = {{28, 24, 73}, {63, 28, 25}, {11, 49, 60}};
static const uint8_t HZW[9] = {43, 30, 53, 37, 59, 27, 50, 34, 66};
static const int16_t RHO[8] = {0, 0, 0, 0, 60, 140, 220, 256};

int32_t SPT[65];
int16_t BUMP[64];
uint8_t SC[RQN];
uint16_t INVQ[RQN];
int16_t BOXQ[RQN];
int32_t INVA[RQN];
int32_t AMPT[RQN];
uint16_t PR[8 * 256];
uint16_t HB[256];
uint16_t HR[4][256];
uint8_t* SHB = nullptr;   // the polygon's distance field on the -1.45..1.45 grid, 64 by 64, from PFMem
uint8_t* SHS = nullptr;   // and on the -3..3 grid
uint8_t* SHR = nullptr;   // the round disc of the same area on the wide grid
uint8_t* TONE = nullptr;  // the tone curve, 4096 steps
int builtNb = 0;
int builtRim = 99999;
int apoth = 16384;

// the lights
int32_t x0[NS], y0[NS], ax[NS], ay[NS], br[NS], bd[NS], thr[NS];
uint8_t col[NS];
uint32_t pD[NS], pX[NS], pY[NS], pO[NS];
int32_t wD[NS], wX[NS], wY[NS], wO[NS];
int32_t ul[NS], lv[NS], sx[NS], sy[NS];
uint32_t g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0;
uint32_t hp[9];
int32_t ae = 256, aeMean = AET * 256;
// the lens and its loop
int32_t f0 = 0, tgt = 0, tk = 0, tickLen = 300000, glide = 200000;
int mode = 0, dir = 1;
int32_t step = 6000, hold = 0, age = 0;
int64_t co = 0, cref = 0;
uint32_t rng = 1;
int rr = 32, sp15 = 21300;
bool ready = false;

// the lights on show this frame
int32_t aYA[NS], aYB[NS], aXA[NS], aXB[NS], aCX[NS], aCY[NS], aIV[NS], aSC[NS], aKR[NS], aKG[NS], aKB[NS];
int32_t hCX[3], hCY[3], hR[3], hG[3], hB[3], hX[3 * GW];
int32_t* GR = nullptr;  // three grids and a scratch one, from PFMem
int32_t gU[3][2 * W];
int16_t gC0[W], gC1[W], gFX[W];
int32_t rowR[W], rowG[W], rowB[W];

inline uint32_t rnd() {
  uint32_t x = rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng = x;
  return x;
}

inline int isqrt(int n) {
  int res = 0;
  int bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit != 0) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

inline int lerp5(const int32_t* a, int r) {
  const int i = (r >> 4) > 3 ? 3 : (r >> 4);
  return a[i] + (((a[i + 1] - a[i]) * (r - (i << 4))) >> 4);
}

// the polygon's distance field on two grids and the round one: how far each cell is from the
// middle in units of the way to the edge, 64 to the edge
void buildShape(int nb) {
  const int half = (1024 + (nb >> 1)) / nb;
  apoth = SIN[(half + 512) & 2047];
  int cs[16], sn[16];
  for (int k = 0; k < nb; k++) {
    const int a = 512 + (2048 * k + (nb >> 1)) / nb;
    cs[k] = SIN[(a + 512) & 2047];
    sn[k] = SIN[a & 2047];
  }
  for (int tb = 0; tb < 2; tb++) {
    const int L8 = tb ? LSML : LBIG;
    const int den = 256 * apoth;
    uint8_t* tab = tb ? SHS : SHB;
    if (tb == 0) memset(HB, 0, sizeof(HB));
    for (int cj = 0; cj < 64; cj++) {
      const int oy = 2 * cj - 63;
      for (int ci = 0; ci < 64; ci++) {
        const int ox = 2 * ci - 63;
        int m = -1000000000;
        for (int k = 0; k < nb; k++) {
          const int v = ox * cs[k] + oy * sn[k];
          if (v > m) m = v;
        }
        int t = (L8 * m + (den >> 1)) / den;
        t = t < 0 ? 0 : t > 255 ? 255 : t;
        tab[(cj << 6) + ci] = (uint8_t)t;
        if (tb == 0) HB[t]++;
      }
    }
  }
  // the round disc with the polygon's area: pi r^2 = N/2 sin(2 pi / N)
  const int cN = (nb * SIN[(2048 + (nb >> 1)) / nb]) >> 1;
  const int rho = isqrt(cN * 5215);
  for (int cj = 0; cj < 64; cj++) {
    const int oy = 2 * cj - 63;
    for (int ci = 0; ci < 64; ci++) {
      const int ox = 2 * ci - 63;
      const int q = isqrt((ox * ox + oy * oy) << 10);
      const int t = (q * 1536 + (rho >> 1)) / rho;
      SHR[(cj << 6) + ci] = (uint8_t)(t > 255 ? 255 : t);
    }
  }
  // each rounded class's own histogram
  for (int s = 4; s < 8; s++) {
    uint16_t* h = HR[s - 4];
    memset(h, 0, 256 * sizeof(uint16_t));
    for (int i = 0; i < 4096; i++) {
      const int tp = SHS[i];
      h[tp + (((SHR[i] - tp) * RHO[s]) >> 8)]++;
    }
  }
  builtNb = nb;
}

// the cross-section of a disc for each edge class: the profile Rim sets, times a soft edge; and the
// amplitude that spreads a light's energy over the disc it makes
void buildProfile(int rimq) {
  for (int s = 0; s < 8; s++) {
    const int swT = (SWN[s] * 16384) / apoth;
    const int lo = 256 - swT;
    const int hi = 256 + swT;
    for (int t8 = 0; t8 < 256; t8++) {
      const int tq = t8 * 4;
      int e;
      if (tq <= lo) {
        e = 256;
      } else if (tq >= hi) {
        e = 0;
      } else {
        const int x = ((tq - lo) * 256) / (2 * swT);
        e = 256 - ((x * x * (768 - 2 * x)) >> 16);
      }
      const int tc = tq > 256 ? 256 : tq;
      int I;
      if (rimq >= 0) {
        int x = ((tc - 77) * 256) / 179;
        x = x < 0 ? 0 : x > 256 ? 256 : x;
        const int ring = 31 + ((((x * x * (768 - 2 * x)) >> 16) * 225) >> 8);
        I = ((256 - rimq) * 256 + rimq * ring) >> 8;
      } else {
        const int m = -rimq;
        const int c = 256 - ((tc * tc) >> 8);
        const int blob = (c * c) >> 8;
        I = ((256 - m) * 256 + m * blob) >> 8;
      }
      // a thin bright edge, as a real iris leaves, which a centre-bright profile loses
      int dd = tq - (256 - swT);
      if (dd < 0) dd = -dd;
      int bump = s < 4 ? 256 - (dd * 256) / (2 * swT + (swT >> 1)) : 0;
      bump = bump < 0 ? 0 : bump;
      I = (I * (256 + ((bump * (rimq < 0 ? (90 * (256 + rimq)) >> 8 : 90)) >> 8))) >> 8;
      int w = (I * e) >> 8;
      // the small ones glow: a faint halo past the edge, the glare of a light in focus
      if (HALO[s] > 0 && tq > lo) {
        const int u = ((tq - lo) * 256) / 480;
        if (u < 256) w += (HALO[s] * (256 - u) * (256 - u)) >> 16;
      }
      PR[s * 256 + t8] = (uint16_t)w;
    }
  }
  int64_t aeq[8];
  for (int s = 0; s < 8; s++) {
    const int L8 = s >= 4 ? LSML : LBIG;
    const uint16_t* h = s >= 4 ? HR[s - 4] : HB;
    int64_t sum = 0;
    for (int t8 = 0; t8 < 256; t8++) sum += (int64_t)h[t8] * PR[s * 256 + t8];
    aeq[s] = (sum * ((L8 * L8) >> 6)) / 256;
    if (aeq[s] < 1) aeq[s] = 1;
  }
  for (int rq = 1; rq < RQN; rq++) {
    const int s = SC[rq];
    int a = (int)(((int64_t)K0 * 67108864 * ((int64_t)rq * isqrt(rq << 12))) / (aeq[s] * rq * rq));
    // a light in focus is blown out: up to twice as bright inside 3 LED
    if (rq < 48) a += (a * (48 - rq)) / 8;
    AMPT[rq] = a;
  }
  builtRim = rimq;
}

// where each light stands in depth and how bright it is now, from its clocks
inline void depths() {
  const int uC = 32768 + ((SIN[g1 >> 21] * 11000) >> 14) + ((SIN[g2 >> 21] * 6500) >> 14);
  for (int i = 0; i < NS; i++) {
    const int off = bd[i] + ((SIN[pD[i] >> 21] * 7800) >> 14);
    int u = uC + ((off * sp15) >> 15);
    u = u < 0 ? 0 : u > 65535 ? 65535 : u;
    ul[i] = u;
    const int a = SIN[pO[i] >> 21];
    if (thr[i] == -32768) {
      lv[i] = 192 + ((a * 64) >> 14);
    } else {
      const int l = ((a - thr[i]) * 3) >> 6;
      lv[i] = l < 0 ? 0 : l > 256 ? 256 : l;
    }
  }
}

inline void places() {
  const int gx = ((SIN[g3 >> 21] * 500) >> 14) + ((SIN[g4 >> 21] * 300) >> 14);
  const int gy = ((SIN[g5 >> 21] * 700) >> 14) + ((SIN[g6 >> 21] * 400) >> 14);
  for (int i = 0; i < NS; i++) {
    sx[i] = x0[i] + ((SIN[pX[i] >> 21] * ax[i]) >> 14) + gx;
    sy[i] = y0[i] + ((SIN[pY[i] >> 21] * ay[i]) >> 14) + gy;
  }
}

// the sharpness the loop reads: each lit light's brightness squared over its disc's area, summed
inline int64_t contrast(int f) {
  depths();
  int64_t c = 0;
  for (int i = 0; i < NS; i++) {
    const int l = lv[i];
    if (l < 16) continue;
    const int b = (br[i] * l) >> 8;
    int d = ul[i] - f;
    if (d < 0) d = -d;
    int r = R0 + ((d * GB) >> 16);
    if (r > RMAX) r = RMAX;
    c += (int64_t)(b * b) * INVA[r >> 4];
  }
  return c;
}

inline void startSearch(int64_t cn) {
  mode = 0;
  dir = (rnd() & 1) ? 1 : -1;
  step = (lerp5(A_COARSE, rr) * (192 + (int)(rnd() & 127))) >> 8;
  co = cn;
}

void afTick() {
  f0 = tgt;
  const int64_t cn = contrast(f0);
  const int eps = lerp5(A_EPS, rr);
  if (mode == 0) {
    if (cn * 256 > co * (256 + eps)) {
      // sharper: on in the same direction
    } else if (cn * 256 < co * (256 - eps)) {
      dir = -dir;
      step = (step * lerp5(A_SHRINK, rr)) >> 8;
      if (step < MINSTEP) step = MINSTEP;
    } else {
      step = (step * lerp5(A_SHRINK, rr)) >> 8;
      if (step < MINSTEP) step = MINSTEP;
    }
    co = cn;
    if (step <= LOCKSTEP) {
      mode = 1;
      cref = cn;
      age = 0;
      hold = (lerp5(A_HOLD, rr) * (192 + (int)(rnd() & 127))) >> 8;
    }
  } else {
    age += tickLen;
    hold -= tickLen;
    if (cn > cref) cref = cn;
    else cref -= cref >> 8;
    if ((hold <= 0 && cn * 256 < cref * (256 - lerp5(A_TRIG, rr))) || age > lerp5(A_HOLD, rr) * 4) startSearch(cn);
  }
  int t = f0;
  if (mode == 0) {
    t = f0 + dir * step;
    if (t < FLO || t > FHI) {
      t = t < FLO ? FLO : FHI;
      if (t == f0) {
        dir = -dir;
        t = f0 + dir * step;
      }
    }
  }
  tgt = t;
  tickLen = (lerp5(A_TICK, rr) * (218 + (int)(rnd() & 79))) >> 8;
  glide = (tickLen * 166) >> 8;
}

inline void advance(int us) {
  g1 += (uint32_t)us * 127u;
  g2 += (uint32_t)us * 71u;
  g3 += (uint32_t)us * 120u;
  g4 += (uint32_t)us * 186u;
  g5 += (uint32_t)us * 95u;
  g6 += (uint32_t)us * 155u;
  for (int k = 0; k < 9; k++) hp[k] += (uint32_t)us * (uint32_t)HZW[k];
  for (int i = 0; i < NS; i++) {
    pD[i] += (uint32_t)us * (uint32_t)wD[i];
    pX[i] += (uint32_t)us * (uint32_t)wX[i];
    pY[i] += (uint32_t)us * (uint32_t)wY[i];
    pO[i] += (uint32_t)us * (uint32_t)wO[i];
  }
  tk += us;
  while (tk >= tickLen) {
    tk -= tickLen;
    afTick();
  }
}

inline int lens() {
  int s = (tk * 256) / glide;
  s = s > 256 ? 256 : s;
  const int e = (s * s * (768 - 2 * s)) >> 16;
  return f0 + (((tgt - f0) * e) >> 8);
}

void prime() {
  rng = esp_random() | 1u;
  for (int i = 0; i < NS; i++) {
    const int gx = i % 5;
    const int gy = i / 5;
    x0[i] = ((gx * 2 + 1) * 64 * 256) / 10;
    x0[i] += (int)(rnd() & 1791) - 896;
    y0[i] = ((gy * 2 + 1) * 128 * 256) / 12;
    y0[i] += (int)(rnd() & 3071) - 1536;
    ax[i] = 1500 + (int)(rnd() & 2047);
    ay[i] = 1800 + (int)(rnd() & 2303);
    br[i] = 140 + (int)(rnd() % 245u);
    col[i] = PICK[i];
    bd[i] = LAYER[rnd() % 5u] + (int)(rnd() % 5001u) - 2500;
    // three lights in five put themselves out for part of a slow cycle
    thr[i] = rnd() % 5u < 3u ? (int)(rnd() % 11468u) - 4096 : -32768;
    pD[i] = rnd();
    pX[i] = rnd();
    pY[i] = rnd();
    pO[i] = rnd();
    wD[i] = 40 + (int)(rnd() % 101u);
    wX[i] = 50 + (int)(rnd() % 121u);
    wY[i] = 55 + (int)(rnd() % 126u);
    wO[i] = 60 + (int)(rnd() % 181u);
  }
  // deal the colours out at random, the same thirty each time
  for (int i = NS - 1; i > 0; i--) {
    const int j = (int)(rnd() % (uint32_t)(i + 1));
    const uint8_t c = col[i];
    col[i] = col[j];
    col[j] = c;
  }
  g1 = rnd();
  g2 = rnd();
  g3 = rnd();
  g4 = rnd();
  g5 = rnd();
  g6 = rnd();
  for (int k = 0; k < 9; k++) hp[k] = rnd();
  ae = 256;
  aeMean = AET * 256;
  f0 = 14000;
  tgt = 14000;
  tk = 0;
  co = contrast(f0);
  startSearch(co);
  dir = 1;
  tickLen = lerp5(A_TICK, rr);
  glide = (tickLen * 166) >> 8;
  tgt = f0 + step;
  ready = true;
  // thirty seconds of the loop, so the picture opens mid-hunt
  for (int i = 0; i < 900; i++) advance(33333);
}

void setup() {
  // sine, a fifth-order series in integers
  for (int i = 0; i <= 512; i++) {
    const int x = (i * 51472) >> 9;
    const int x2 = (x * (x >> 4)) >> 11;
    int t = 32768;
    t = 32768 - (x2 * (t >> 3)) / (72 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (42 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (20 * 4096);
    t = 32768 - (x2 * (t >> 3)) / (6 * 4096);
    int v = (x * t) >> 16;
    if (i == 512) v = 16384;
    SIN[i] = (int16_t)v;
    SIN[1024 - i] = (int16_t)v;
    SIN[1024 + i] = (int16_t)-v;
    if (i > 0) SIN[2048 - i] = (int16_t)-v;
  }
  for (int i = 0; i < 64; i++) BUMP[i] = (int16_t)(((64 - i) * (64 - i)) >> 4);
  for (int i = 0; i <= 64; i++) SPT[i] = i < 32 ? 5900 + (((21300 - 5900) * i) >> 5) : 21300 + (((32768 - 21300) * (i - 32)) >> 5);
  for (int rq = 1; rq < RQN; rq++) {
    const int want = (2867 / rq) + 13;
    int s = 0;
    while (s < 7 && SWN[s] * 6 < want * 5) s++;
    SC[rq] = (uint8_t)s;
    const int L8 = s >= 4 ? LSML : LBIG;
    int ext = (L8 * rq) >> 4;
    ext -= (ext >> 6) + 2;
    BOXQ[rq] = (int16_t)ext;
    INVQ[rq] = (uint16_t)(536870912 / (L8 * rq));
    INVA[rq] = 268435456 / (rq * rq);
  }
  SHB = (uint8_t*)PFMem::alloc(4096);
  SHS = (uint8_t*)PFMem::alloc(4096);
  SHR = (uint8_t*)PFMem::alloc(4096);
  TONE = (uint8_t*)PFMem::alloc(4096);
  GR = (int32_t*)PFMem::alloc(4 * GW * GH * (int)sizeof(int32_t));
  for (int x = 0; x < W; x++) {
    const int u = x * 64 - 96;
    const int i0 = u >> 8;
    gC0[x] = (int16_t)(i0 < 0 ? 0 : i0);
    gC1[x] = (int16_t)(i0 + 1 > GW - 1 ? GW - 1 : i0 + 1);
    gFX[x] = (int16_t)(u & 255);
  }
  if (TONE) {
    // linear to half, then a soft shoulder to white
    for (int i = 0; i < 4096; i++) {
      if (i < 128) {
        TONE[i] = (uint8_t)((i * 255) >> 8);
      } else {
        const int z = 2 * i - 256;
        TONE[i] = (uint8_t)(127 + (128 * z) / (256 + z));
      }
    }
  }
}

// three passes of 1-2-1 along x and then y, nothing coming in from outside the grid
void blurGrid(int32_t* a) {
  int32_t* t = GR + 3 * GW * GH;
  for (int pass = 0; pass < 3; pass++) {
    for (int j = 0; j < GH; j++)
      for (int i = 0; i < GW; i++) {
        const int k = j * GW + i;
        t[k] = ((i > 0 ? a[k - 1] : 0) + 2 * a[k] + (i < GW - 1 ? a[k + 1] : 0)) >> 2;
      }
    for (int j = 0; j < GH; j++)
      for (int i = 0; i < GW; i++) {
        const int k = j * GW + i;
        a[k] = ((j > 0 ? t[k - GW] : 0) + 2 * t[k] + (j < GH - 1 ? t[k + GW] : 0)) >> 2;
      }
  }
}

inline void upRow(const int32_t* a, int j, int32_t* out) {
  const int32_t* b = a + j * GW;
  for (int x = 0; x < W; x++) {
    const int c0 = b[gC0[x]];
    out[x] = c0 + (((b[gC1[x]] - c0) * gFX[x]) >> 8);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &blades, 5.0f, 16.0f, 11.0f / 48.0f);
  PFParams::apply(input, 1, &reflex, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &spread, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rim, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!SHB || !SHS || !SHR || !TONE || !GR) return;
  int nb = PFMath::ifloor(blades + 0.5f);
  nb = nb < 3 ? 3 : nb > 16 ? 16 : nb;
  int r16 = PFMath::ifloor(reflex * 16.0f + 0.5f);
  r16 = r16 < 0 ? 0 : r16 > 64 ? 64 : r16;
  int si = PFMath::ifloor(spread * 32.0f + 0.5f) + 32;
  si = si < 0 ? 0 : si > 64 ? 64 : si;
  int rimq = PFMath::ifloor(rim * 256.0f + 0.5f);
  rimq = rimq < -256 ? -256 : rimq > 256 ? 256 : rimq;
  rr = r16;
  sp15 = SPT[si];
  if (nb != builtNb) {
    buildShape(nb);
    buildProfile(rimq);
  } else if (rimq != builtRim) {
    buildProfile(rimq);
  }
  if (!ready) prime();
  int us = (int)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  advance(us);
  int err = AET * 256 - aeMean;
  err = err < -16000 ? -16000 : err > 16000 ? 16000 : err;
  const int g = ae + ((err * us) >> 26);
  ae = g < AEL ? AEL : g > AEH ? AEH : g;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !SHB || !GR) {
    PFCanvas::present();
    return;
  }
  depths();
  places();
  const int f = lens();
  const int sc = 4096 + (((f - 32768) * 286) >> 16);
  int n = 0;
  for (int k = 0; k < 3 * GW * GH; k++) GR[k] = 0;
  for (int i = 0; i < NS; i++) {
    const int l = lv[i];
    if (l < 6) continue;
    int d = ul[i] - f;
    if (d < 0) d = -d;
    int r = R0 + ((d * GB) >> 16);
    if (r > RMAX) r = RMAX;
    r = (r * sc) >> 12;
    int rq = r >> 4;
    rq = rq >= RQN ? RQN - 1 : rq;
    const int amp = (((br[i] * l) >> 8) * AMPT[rq]) >> 10;
    const int cx = CXQ + (((sx[i] - CXQ) * sc) >> 12);
    const int cy = CYQ + (((sy[i] - CYQ) * sc) >> 12);
    const int ext = BOXQ[rq];
    int xa = (cx - ext + 255) >> 8;
    int xb = (cx + ext - 1) >> 8;
    int ya = (cy - ext + 255) >> 8;
    int yb = (cy + ext - 1) >> 8;
    xa = xa < 0 ? 0 : xa;
    xb = xb > W - 1 ? W - 1 : xb;
    ya = ya < 0 ? 0 : ya;
    yb = yb > H - 1 ? H - 1 : yb;
    if (xb < xa || yb < ya) continue;
    const uint8_t* p = PAL[col[i]];
    const int gv = (br[i] * l) >> 8;
    const int gu = (cx >> 2) - 128;
    const int gw = (cy >> 2) - 128;
    const int gi0 = gu >> 8;
    const int gfx = gu & 255;
    const int gj0 = gw >> 8;
    const int gfy = gw & 255;
    for (int dj = 0; dj < 2; dj++)
      for (int di = 0; di < 2; di++) {
        const int gi = gi0 + di;
        const int gj = gj0 + dj;
        if (gi < 0 || gi >= GW || gj < 0 || gj >= GH) continue;
        const int wq = ((di ? gfx : 256 - gfx) * (dj ? gfy : 256 - gfy)) >> 8;
        const int k = gj * GW + gi;
        GR[k] += (((p[0] * gv) >> 4) * wq) >> 8;
        GR[GW * GH + k] += (((p[1] * gv) >> 4) * wq) >> 8;
        GR[2 * GW * GH + k] += (((p[2] * gv) >> 4) * wq) >> 8;
      }
    aYA[n] = ya;
    aYB[n] = yb;
    aXA[n] = xa;
    aXB[n] = xb;
    aCX[n] = cx;
    aCY[n] = cy;
    aIV[n] = INVQ[rq];
    aSC[n] = SC[rq];
    // a wide disc leans towards white, so a dim warm one is peach and not brown
    const int tint = (rq >> 2) > 90 ? 90 : (rq >> 2);
    aKR[n] = ((p[0] + (((255 - p[0]) * tint) >> 8)) * amp * 257) >> 16;
    aKG[n] = ((p[1] + (((255 - p[1]) * tint) >> 8)) * amp * 257) >> 16;
    aKB[n] = ((p[2] + (((255 - p[2]) * tint) >> 8)) * amp * 257) >> 16;
    n++;
  }
  // the haze: where each patch stands, how strong, and its profile across the grid's columns for this frame
  for (int k = 0; k < 3; k++) {
    hCX[k] = 8192 + ((SIN[hp[3 * k] >> 21] * 6000) >> 14);
    hCY[k] = 16384 + ((SIN[hp[3 * k + 1] >> 21] * 12000) >> 14);
    const int a = 136 + ((SIN[hp[3 * k + 2] >> 21] * 120) >> 14);
    hR[k] = (HZC[k][0] * a) >> 8;
    hG[k] = (HZC[k][1] * a) >> 8;
    hB[k] = (HZC[k][2] * a) >> 8;
    for (int i = 0; i < GW; i++) {
      int d = i * 1024 + 512 - hCX[k];
      d = d < 0 ? -d : d;
      const int q = (d * 481) >> 16;
      hX[k * GW + i] = q > 63 ? 4096 : q * q;
    }
  }
  // the glow gets its blur and its gain, the haze is laid in on the same grid, and the lens never sees either
  for (int c = 0; c < 3; c++) {
    int32_t* a = GR + c * GW * GH;
    blurGrid(a);
    for (int k = 0; k < GW * GH; k++) a[k] = (a[k] * GLG) >> 8;
  }
  for (int k = 0; k < 3; k++)
    for (int j = 0; j < GH; j++) {
      int d = j * 1024 + 512 - hCY[k];
      d = d < 0 ? -d : d;
      const int q = (d * 315) >> 16;
      if (q > 63) continue;
      const int v2 = q * q;
      for (int i = 0; i < GW; i++) {
        const int t = hX[k * GW + i] + v2;
        if (t >= 4096) continue;
        const int w = BUMP[t >> 6];
        const int m = j * GW + i;
        GR[m] += (w * hR[k]) >> 4;
        GR[GW * GH + m] += (w * hG[k]) >> 4;
        GR[2 * GW * GH + m] += (w * hB[k]) >> 4;
      }
    }
  int gKey = -99;
  const int ae0 = ae;
  int msum = 0;
  for (int y = 0; y < H; y++) {
    const int gv0 = y * 64 - 96;
    const int gj = gv0 >> 8;
    const int gfy = gv0 & 255;
    if (gj != gKey) {
      gKey = gj;
      const int ra = gj < 0 ? 0 : gj;
      const int rb = gj + 1 > GH - 1 ? GH - 1 : gj + 1;
      for (int c = 0; c < 3; c++) {
        upRow(GR + c * GW * GH, ra, gU[c]);
        upRow(GR + c * GW * GH, rb, gU[c] + W);
      }
    }
    for (int x = 0; x < W; x++) {
      const int v0 = gU[0][x], v1 = gU[1][x], v2 = gU[2][x];
      rowR[x] = 6 + ((v0 + (((gU[0][W + x] - v0) * gfy) >> 8)) >> 4);
      rowG[x] = 6 + ((v1 + (((gU[1][W + x] - v1) * gfy) >> 8)) >> 4);
      rowB[x] = 10 + ((v2 + (((gU[2][W + x] - v2) * gfy) >> 8)) >> 4);
    }
    for (int j = 0; j < n; j++) {
      if (y < aYA[j] || y > aYB[j]) continue;
      const int iv = aIV[j];
      const int s = aSC[j];
      const uint8_t* sh = s >= 4 ? SHS : SHB;
      const int row = (((((y << 8) - aCY[j]) * iv) >> 8 >> 12) + 32) << 6;
      int tx = (((aXA[j] << 8) - aCX[j]) * iv) >> 8;
      const uint16_t* pr = PR + (s << 8);
      const int kr = aKR[j], kg = aKG[j], kb = aKB[j];
      const int rho = RHO[s];
      const int xb = aXB[j];
      if (rho == 0) {
        for (int x = aXA[j]; x <= xb; x++) {
          const int w = pr[sh[row + (tx >> 12) + 32]];
          tx += iv;
          if (w == 0) continue;
          rowR[x] += (w * kr) >> 8;
          rowG[x] += (w * kg) >> 8;
          rowB[x] += (w * kb) >> 8;
        }
      } else {
        for (int x = aXA[j]; x <= xb; x++) {
          const int k = row + (tx >> 12) + 32;
          tx += iv;
          const int tp = sh[k];
          const int w = pr[tp + (((SHR[k] - tp) * rho) >> 8)];
          if (w == 0) continue;
          rowR[x] += (w * kr) >> 8;
          rowG[x] += (w * kg) >> 8;
          rowB[x] += (w * kb) >> 8;
        }
      }
    }
    for (int x = 0; x < W; x++) {
      const int r0 = (rowR[x] * ae0) >> 8;
      const int g0 = (rowG[x] * ae0) >> 8;
      const int b0 = (rowB[x] * ae0) >> 8;
      const int tr = TONE[r0 > 4095 ? 4095 : r0];
      const int tg = TONE[g0 > 4095 ? 4095 : g0];
      const int tb = TONE[b0 > 4095 ? 4095 : b0];
      PFCanvas::setPixel(x, y, (uint8_t)tr, (uint8_t)tg, (uint8_t)tb);
      msum += tr > tg ? (tr > tb ? tr : tb) : tg > tb ? tg : tb;
    }
  }
  aeMean = msum >> 5;
  PFCanvas::present();
}
}  // namespace FocusHunt
