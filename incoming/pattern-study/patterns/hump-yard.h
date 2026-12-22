// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hump Yard
// Author:  patternflow-lab
// Lineage: the hump (gravity) classification yard with master retarder, switch ladder and bowl tracks, such as Bailey Yard in Nebraska (1960s, name and year from memory); the drawing and the integer rolling-car simulation original, pattern round 339
// Twin:    incoming/pattern-study/patterns/hump-yard.js (the JavaScript is the source of truth)
//
// The device's copy of Hump Yard, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The yard is all integers and no libm call runs after setup(): the
// sine comes from an integer polynomial and the palette of 219 colours is
// counted out in setup(). A frame sums the pools of the 15 yard lights into
// an 8 KB light map (each pool is at most 45 by 45 LED, one table read and
// one multiply a LED), copies the ground and the light into an 8 KB buffer of
// palette indices (one read and one add a LED), paints the cars, the engines
// and the flashes into it (a car is its width times its length of writes, at
// most a third of the panel), and turns the buffer into colours with one
// palette read a LED. The Ladder is the one knob that rebuilds anything: the
// frame a detent lands on lays the paths and the ground again (8192 gravel
// samples) and rolls the yard for 400 s of panel time in 5000 steps of 80 ms,
// a car list of at most 12 and a track list of at most 16, about 4 ms on a PC
// and one longer frame on the board. Buffers from PFMem in setup(), 24 KB:
// the ground, the light and the frame. Statics come to about 11 KB. The
// clocks are 32-bit integers in microseconds and wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace HumpYard {
const char* NAME = "Hump Yard";
const char* const KNOB_LABELS[4] = {"Ladder", "Grade", "Retarder", "Blocks"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = 8192;
constexpr int Q = 256;            // one LED
constexpr int CAP = 24;           // cars a track holds
constexpr int MAXL = 12;          // cars rolling at once
constexpr int GAPQ = 256;         // coupler gap
constexpr int YCQ = 6 * Q;        // the crest, as the head of a car passes it
constexpr int YTQ = 17 * Q;       // the toe of the slope
constexpr int YR0Q = 20 * Q;      // the retarder
constexpr int YR1Q = 27 * Q;
constexpr int YL0 = 28;           // the first switches
constexpr int YSTOP = 112;        // where the strings end
constexpr int YSTOPQ = YSTOP * Q;
constexpr int VPUSH = 10 * Q;     // LED a second, Q8
constexpr int VW = 12 * Q;        // the speed a car should reach the string at
constexpr int32_t REL_US = 500000;
constexpr int32_t PRE_US = 80000;
constexpr int PRE_N = 5000;
constexpr int LOCO_APP = 24 * Q;
constexpr int LOCO_PULL = 34 * Q;
constexpr int NLAMP = 15;

// the layouts the Ladder knob picks: tracks, pitch, car width, levels of switches, rows of each level
static const int NTRK[5] = {4, 6, 8, 12, 16};
static const int PITCH[5] = {16, 10, 8, 5, 4};
static const int CARW[5] = {14, 8, 6, 3, 2};
static const int DEPTH[5] = {2, 3, 3, 4, 4};
static const int SPANS[20] = {16, 12, 0, 0, 14, 9, 7, 0, 14, 9, 7, 0, 12, 9, 6, 5, 12, 9, 6, 5};
// colour class of a car, drawn from sixteen
static const uint8_t CLSMAP[16] = {0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7};
// the yard lights: x, y
static const int LAMPS[30] = {18, 8, 46, 8, 6, 26, 32, 26, 58, 26, 20, 48, 46, 48, 6, 68, 34, 68, 58, 68, 20, 90, 46, 90, 6, 110, 32, 110, 58, 110};

// palette slots
constexpr int G_BASE = 0;    // gravel, 4 shades x 6 light levels
constexpr int E_BASE = 24;   // the hump's ballast, 3 x 6
constexpr int R_BASE = 42;   // rail, 6
constexpr int B_BASE = 48;   // retarder bars at rest, 6
constexpr int BA_BASE = 54;  // retarder bars gripping, 3
constexpr int F_BASE = 57;   // flash, 4
constexpr int L_BASE = 61;   // engine body, 6
constexpr int A_BASE = 67;   // headlight: 0 lamp, 1..7 beam
constexpr int C_BASE = 75;   // cars: 8 classes x 3 shades x 6 levels

// the light on car, ground and rail: multiplier Q8 and amber added, by level
static const int LM[6] = {190, 222, 256, 296, 342, 396};
static const int LAR[6] = {0, 6, 14, 26, 40, 58};
static const int LAG[6] = {0, 4, 9, 16, 25, 36};
static const int LAB[6] = {0, 1, 2, 4, 7, 10};
static const int GC[12] = {22, 27, 38, 27, 32, 44, 32, 37, 50, 38, 43, 56};
static const int EC[9] = {52, 46, 44, 42, 37, 37, 33, 30, 33};
static const int CC[24] = {158, 56, 40, 210, 150, 48, 34, 164, 152, 88, 118, 172, 236, 226, 188, 52, 70, 62, 84, 56, 44, 40, 54, 104};
static const int SHM[3] = {200, 256, 304};

// knobs, opening where the Lab opens them
float ladder = 0.0f;
float grade = 2.0f;
float retarder = 0.0f;
float blocks = 1.0f;

int16_t SM[257];
int16_t SIN[1024];     // Q14
int16_t BUMP[48];
int16_t LTAB[121];
uint8_t LVT[256];
int32_t LMUL[NLAMP * 3];
uint8_t PAL[256 * 3];

// the yard
int li = -1, N = 0, w = 0, yl1 = 0, lmax = 0;
int gq = 32, retQ = 128, aq = 0, bspan = 16;
uint32_t lph[NLAMP * 3];
uint8_t rt[16 * FRAME_H];
uint8_t pb[16], pt[16];
int32_t cnt[16];
int32_t sy[16 * CAP];
uint8_t scl[16 * CAP], sln[16 * CAP];
uint8_t pend[16], ls[16];
int32_t lpos[16], lvel[16], ltm[16], poff[16];
int32_t sAge[16], sAmp[16], fAge[16], fY[16];
uint8_t fLev[16];
int32_t resv[16], transit[16];
int nl = 0;
uint8_t lt[MAXL], lc[MAXL], ll[MAXL], lq[MAXL], lpl[MAXL];
int32_t ly[MAXL], lsp[MAXL], lvin[MAXL], lvt[MAXL];
int32_t relT = 0;
int bLeft = 0, bCls = 0, bTrk = 0, nxt = 0, nLq = 0, nRq = 0, nWr = 0, grip = 0;
// from PFMem: the ground, the light, the frame
uint8_t* bg = nullptr;
uint8_t* acc = nullptr;
uint8_t* fb = nullptr;

// The JavaScript's Math.random() draws, in the same order, as 32-bit draws.
inline uint32_t rnd32() { return esp_random(); }
inline int32_t rndN(int32_t n) { return (int32_t)(((uint64_t)rnd32() * (uint32_t)n) >> 32); }
inline int32_t mul20(int32_t a, int32_t b) { return (int32_t)(((int64_t)a * (int64_t)b) >> 20); }

inline uint32_t hash2(uint32_t a, uint32_t b) {
  uint32_t h = (a ^ 0x2c1b3c6du) * 0x9e3779b1u ^ (b + 0x7f4a7c15u) * 0x85ebca6bu;
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 13;
  return h;
}

inline int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

inline int lit(int c, int lv, int ch) {
  const int a = ch == 0 ? LAR[lv] : ch == 1 ? LAG[lv] : LAB[lv];
  const int v = ((c * LM[lv]) >> 8) + a;
  return v > 255 ? 255 : v;
}
inline void setPal(int i, int r, int g, int b) {
  PAL[i * 3] = (uint8_t)r;
  PAL[i * 3 + 1] = (uint8_t)g;
  PAL[i * 3 + 2] = (uint8_t)b;
}

// the paths: for every track, the centre of the path at every row, twice the pixel column
void layout(int lo) {
  const int n = NTRK[lo], P = PITCH[lo], cw = CARW[lo], D = DEPTH[lo];
  const int mg = (64 - n * P) >> 1;
  int ys[5] = {YL0, 0, 0, 0, 0};
  for (int d = 0; d < D; d++) ys[d + 1] = ys[d] + SPANS[lo * 4 + d];
  li = lo;
  N = n;
  w = cw;
  yl1 = ys[D];
  lmax = 2 * cw;
  int xs[5] = {0, 0, 0, 0, 0};
  for (int t = 0; t < n; t++) {
    int a = 0, b = n;
    xs[0] = 2 * mg + P * (a + b) - 1;
    for (int d = 0; d < D; d++) {
      const int size = b - a;
      if (size > 1) {
        const int mid = a + (size >> 1);
        if (t < mid) b = mid;
        else a = mid;
      }
      xs[d + 1] = 2 * mg + P * (a + b) - 1;
    }
    for (int y = 0; y < FRAME_H; y++) {
      int x;
      if (y < YL0) {
        x = xs[0];
      } else if (y >= ys[D]) {
        x = xs[D];
      } else {
        int d = 0;
        while (y >= ys[d + 1]) d++;
        const int span = ys[d + 1] - ys[d];
        const int f = (((y - ys[d]) * 2 + 1) * 256) / (2 * span);
        x = xs[d] + (((xs[d + 1] - xs[d]) * SM[f]) >> 8);
      }
      rt[t * FRAME_H + y] = (uint8_t)x;
    }
  }
  // the shade of each column of a car: a flat roof, and a round tank roof
  for (int i = 0; i < cw; i++) {
    pb[i] = (uint8_t)(cw >= 6 && i == 0 ? 2 : i == cw - 1 ? 0 : 1);
    int e = 2 * i - (cw - 1);
    if (e < 0) e = -e;
    pt[i] = (uint8_t)(cw <= 2 ? 1 : e * 100 < cw * 45 ? 2 : e * 100 < cw * 80 ? 1 : 0);
  }
  if (cw == 2) pb[0] = 1;

  // the ground, the rails and the retarder, once for a layout; the light is added by the frame
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int cx = x >> 2, cy = y >> 2, fx = x & 3, fy = y & 3;
      const int ha = (int)(hash2((uint32_t)cx, (uint32_t)cy) & 255u), hb = (int)(hash2((uint32_t)(cx + 1), (uint32_t)cy) & 255u);
      const int hc = (int)(hash2((uint32_t)cx, (uint32_t)(cy + 1)) & 255u), hd = (int)(hash2((uint32_t)(cx + 1), (uint32_t)(cy + 1)) & 255u);
      const int nz = ((ha * (4 - fx) + hb * fx) * (4 - fy) + (hc * (4 - fx) + hd * fx) * fy) >> 4;
      int idx = G_BASE + (nz >> 6) * 6;
      const int ex = (((2 * x - 63) * (2 * x - 63)) * 256) / 3600;
      const int ey = (((2 * y - 14) * (2 * y - 14)) * 256) / 784;
      const int e = ex + ey;
      if (e < 256) {
        int sh = e < 90 ? 0 : e < 180 ? 1 : 2;
        if (y > 10 && sh < 2) sh++;
        idx = E_BASE + sh * 6;
      }
      bg[y * FRAME_W + x] = (uint8_t)idx;
    }
  for (int t = 0; t < n; t++)
    for (int y = 0; y < FRAME_H; y++) {
      const int xa = (rt[t * FRAME_H + y] - cw + 1) >> 1;
      const int xb = (rt[t * FRAME_H + (y < FRAME_H - 1 ? y + 1 : y)] - cw + 1) >> 1;
      const int lo2 = xa < xb ? xa : xb, hi2 = xa < xb ? xb : xa;
      for (int x = lo2; x <= hi2; x++) {
        if (x - 1 >= 0) bg[y * FRAME_W + x - 1] = R_BASE;
        if (x + cw < FRAME_W) bg[y * FRAME_W + x + cw] = R_BASE;
      }
    }
  for (int y = 20; y <= 27; y++) {
    const int x0 = (rt[y] - cw + 1) >> 1;
    for (int k = 0; k < 2; k++) {
      bg[y * FRAME_W + x0 - 3 + k] = B_BASE;
      bg[y * FRAME_W + x0 + cw + 1 + k] = B_BASE;
    }
  }
}

// the yard lights of this frame: the sum of their pools, 0..255, in every LED
void lights() {
  memset(acc, 0, NPX);
  for (int k = 0; k < NLAMP; k++) {
    const int cx = LAMPS[2 * k] + ((18 * SIN[lph[3 * k] >> 22]) >> 14);
    const int cy = LAMPS[2 * k + 1] + ((18 * SIN[lph[3 * k + 1] >> 22]) >> 14);
    const int gain = 30 + ((226 * (SIN[lph[3 * k + 2] >> 22] + 16384)) >> 15);
    const int y0 = cy < 22 ? 0 : cy - 22, y1 = cy > 105 ? 127 : cy + 22;
    const int x0 = cx < 22 ? 0 : cx - 22, x1 = cx > 41 ? 63 : cx + 22;
    for (int y = y0; y <= y1; y++) {
      const int dy = y - cy;
      for (int x = x0; x <= x1; x++) {
        const int dx = x - cx;
        const int d2 = dx * dx + dy * dy;
        if (d2 < 484) {
          const int p = y * FRAME_W + x;
          const int a = acc[p] + ((LTAB[d2 >> 2] * gain) >> 8);
          acc[p] = (uint8_t)(a > 255 ? 255 : a);
        }
      }
    }
  }
}

void clearYard() {
  for (int t = 0; t < 16; t++) {
    cnt[t] = 0;
    pend[t] = 0;
    ls[t] = 0;
    poff[t] = 0;
    sAge[t] = 2000000;
    fAge[t] = 2000000;
  }
  nl = 0;
  relT = 0;
  bLeft = 0;
  nxt = 0;
  grip = 0;
}

// a car joins the string, in order of height
inline void stand(int t, int ytop, int cls, int len) {
  int pos = cnt[t];
  const int b = t * CAP;
  while (pos > 0 && sy[b + pos - 1] < ytop) {
    sy[b + pos] = sy[b + pos - 1];
    scl[b + pos] = scl[b + pos - 1];
    sln[b + pos] = sln[b + pos - 1];
    pos--;
  }
  sy[b + pos] = ytop;
  scl[b + pos] = (uint8_t)cls;
  sln[b + pos] = (uint8_t)len;
  cnt[t]++;
  if (ytop - yl1 * Q < (lmax + 1) * Q) pend[t] = 1;
}

// the retarder's plan for the car i as its head reaches it
inline void plan(int i) {
  const int t = lt[i], len = ll[i], rq = lq[i];
  const int v = lsp[i];
  const int top = cnt[t] > 0 ? sy[t * CAP + cnt[t] - 1] - GAPQ : YSTOPQ;
  int d = top - (yl1 + len) * Q;
  if (d < 0) d = 0;
  const int fr = 1400 + 240 * rq;
  const int vp = isqrt(VW * VW + 2 * fr * d);
  lvin[i] = v;
  lvt[i] = v > vp ? v - (((v - vp) * retQ) >> 8) : v;
  lpl[i] = 1;
}

inline void removeCar(int i) {
  for (int j = i; j < nl - 1; j++) {
    lt[j] = lt[j + 1];
    lc[j] = lc[j + 1];
    ll[j] = ll[j + 1];
    lq[j] = lq[j + 1];
    ly[j] = ly[j + 1];
    lsp[j] = lsp[j + 1];
    lpl[j] = lpl[j + 1];
    lvin[j] = lvin[j + 1];
    lvt[j] = lvt[j + 1];
  }
  nl--;
}

inline bool openTrack(int k, int need) {
  const int top = cnt[k] > 0 ? sy[k * CAP + cnt[k] - 1] : YSTOPQ;
  return ls[k] == 0 && !pend[k] && top - yl1 * Q - resv[k] >= need;
}

void step(int32_t us) {
  const int yl1q = yl1 * Q;
  for (int t = 0; t < N; t++) {
    if (sAge[t] < 2000000) sAge[t] += us;
    if (fAge[t] < 2000000) fAge[t] += us;
    transit[t] = 0;
    resv[t] = 0;
  }
  for (int i = 0; i < nl; i++) {
    transit[lt[i]]++;
    resv[lt[i]] += (ll[i] + 1) * Q;
  }

  // the cars rolling, oldest first so that a leader has moved before its follower
  int gr = 0;
  for (int i = 0; i < nl; i++) {
    const int t = lt[i], len = ll[i], rq = lq[i];
    int y = ly[i], v = lsp[i];
    bool stopped = false;
    if (y < YCQ) {
      v = VPUSH;
    } else if (y < YTQ) {
      v += mul20((aq * (288 - 12 * rq)) >> 8, us);
    } else if (y < YR0Q) {
      // coasting
    } else if (y <= YR1Q) {
      if (!lpl[i]) plan(i);
      const int f = ((y - YR0Q) * 256) / (YR1Q - YR0Q);
      v = lvin[i] + (((lvt[i] - lvin[i]) * f) >> 8);
    } else {
      if (lpl[i] == 1) {
        v = lvt[i];
        lpl[i] = 2;
      }
      if (y - len * Q >= yl1q) {
        v -= mul20(1400 + 240 * rq, us);
        if (v <= 0) {
          v = 0;
          stopped = true;
        }
      }
    }
    // the nearest car ahead on this track decides if the head may go on
    int lim = YSTOPQ, lead = -1;
    const int b = t * CAP;
    for (int k = cnt[t] - 1; k >= 0; k--)
      if (sy[b + k] >= y) {
        lim = sy[b + k] - GAPQ;
        break;
      }
    for (int j = 0; j < i; j++)
      if (lt[j] == t) {
        const int l2 = ly[j] - ll[j] * Q - GAPQ;
        if (l2 < lim && ly[j] > y) {
          lim = l2;
          lead = j;
        }
      }
    if (!stopped) y += mul20(v, us);
    bool joined = stopped;
    if (!stopped && y >= lim) {
      y = lim;
      if (lead >= 0) {
        if (v > lsp[lead]) v = lsp[lead];
      } else {
        const int amp = ((v - 2048) * 26) >> 8;
        sAmp[t] = amp < 0 ? 0 : amp > 1024 ? 1024 : amp;
        sAge[t] = 0;
        fLev[t] = (uint8_t)(1 + ((v >> 12) > 3 ? 3 : (v >> 12)));
        fAge[t] = 0;
        fY[t] = lim;
        joined = true;
      }
    }
    if (joined) {
      stand(t, y - len * Q, lc[i], len);
      removeCar(i);
      i--;
      continue;
    }
    ly[i] = y;
    lsp[i] = v;
    if (lpl[i] && lvin[i] > lvt[i] && y >= YR0Q && y - len * Q <= YR1Q) {
      int g = 1 + ((lvin[i] - lvt[i]) >> 10);
      if (g > 3) g = 3;
      if (g > gr) gr = g;
    }
  }
  grip = gr;

  // the shunting engines
  for (int t = 0; t < N; t++) {
    const int s = ls[t];
    if (s == 0) {
      if (pend[t] && transit[t] == 0 && cnt[t] > 0) {
        ls[t] = 1;
        lpos[t] = 132 * Q;
        lvel[t] = LOCO_APP;
      }
    } else if (s == 1) {
      const int tgt = sy[t * CAP] + sln[t * CAP] * Q + GAPQ;
      lpos[t] -= mul20(lvel[t], us);
      if (lpos[t] <= tgt) {
        lpos[t] = tgt;
        ls[t] = 2;
        ltm[t] = 0;
        fLev[t] = 3;
        fAge[t] = 0;
        fY[t] = tgt;
      }
    } else if (s == 2) {
      ltm[t] += us;
      if (ltm[t] >= 350000) {
        ls[t] = 3;
        lvel[t] = 8 * Q;
      }
    } else {
      if (lvel[t] < LOCO_PULL) lvel[t] += mul20(60 * Q, us);
      const int d = mul20(lvel[t], us);
      lpos[t] += d;
      poff[t] += d;
      if (sy[t * CAP + cnt[t] - 1] + poff[t] >= FRAME_H * Q) {
        cnt[t] = 0;
        poff[t] = 0;
        pend[t] = 0;
        ls[t] = 0;
        sAge[t] = 2000000;
      }
    }
  }

  // the next car over the hump
  relT += us;
  if (relT > 4000000) relT = 4000000;
  if (relT < REL_US || nl >= MAXL) return;
  if (nl > 0 && ly[nl - 1] - ll[nl - 1] * Q < (YL0 + 4) * Q) return;
  if (!nxt) {
    if (bLeft == 0) {
      const uint32_t r = rnd32() >> 16;
      bLeft = 1 + (int)((r * (uint32_t)bspan) >> 20);
      bCls = CLSMAP[rndN(16)];
      bTrk = rndN(N);
    }
    nLq = rndN(9);
    nRq = rndN(8);
    nWr = rndN(3);
    nxt = 1;
  }
  const int len = (w * (24 + nLq)) >> 4;
  const int need = (len + 1) * Q;
  int t = bTrk;
  if (!openTrack(t, need)) {
    int n = 0;
    for (int k = 0; k < N; k++)
      if (openTrack(k, need)) n++;
    if (n == 0) return;
    int r = rndN(n);
    for (int k = 0; k < N; k++)
      if (openTrack(k, need)) {
        if (r == 0) {
          t = k;
          break;
        }
        r--;
      }
    bTrk = t;
  }
  const int i = nl++;
  lt[i] = (uint8_t)t;
  lc[i] = (uint8_t)(bCls | (nWr << 3));
  ll[i] = (uint8_t)len;
  lq[i] = (uint8_t)nRq;
  ly[i] = 0;
  lsp[i] = VPUSH;
  lpl[i] = 0;
  bLeft--;
  nxt = 0;
  relT = 0;
}

void roll() {
  clearYard();
  for (int k = 0; k < PRE_N; k++) step(PRE_US);
}

void setup() {
  for (int i = 0; i <= 256; i++) SM[i] = (int16_t)((i + ((i * i * (768 - 2 * i)) >> 16)) >> 1);
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8;
    const int f = i & 255;
    const int t = ((q & 1) ? 256 - f : f) << 6;
    const int t2 = (t * t) >> 14;
    int s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
    if (s > 16384) s = 16384;
    SIN[i] = (int16_t)(q >= 2 ? -s : s);
  }
  for (int i = 0; i < 48; i++) BUMP[i] = (int16_t)(i < 20 ? (SIN[(i * 1024) / 20] * (((48 - i) * (48 - i) * 256) / 2304)) >> 14 : 0);
  for (int i = 0; i < 121; i++) LTAB[i] = (int16_t)(((484 - 4 * i) * (484 - 4 * i) * 150) / 234256);
  for (int i = 0; i < 256; i++) LVT[i] = (uint8_t)(i >= 235 ? 5 : i >= 160 ? 4 : i >= 95 ? 3 : i >= 45 ? 2 : i >= 15 ? 1 : 0);
  for (int k = 0; k < NLAMP * 3; k++) {
    LMUL[k] = 40 + (int32_t)(hash2((uint32_t)k, 5u) % 110u);
    lph[k] = hash2((uint32_t)k, 9u);
  }
  for (int lv = 0; lv < 6; lv++) {
    for (int g = 0; g < 4; g++) setPal(G_BASE + g * 6 + lv, lit(GC[g * 3], lv, 0), lit(GC[g * 3 + 1], lv, 1), lit(GC[g * 3 + 2], lv, 2));
    for (int e = 0; e < 3; e++) setPal(E_BASE + e * 6 + lv, lit(EC[e * 3], lv, 0), lit(EC[e * 3 + 1], lv, 1), lit(EC[e * 3 + 2], lv, 2));
    setPal(R_BASE + lv, lit(112, lv, 0), lit(120, lv, 1), lit(132, lv, 2));
    setPal(L_BASE + lv, lit(54, lv, 0), lit(62, lv, 1), lit(78, lv, 2));
    setPal(B_BASE + lv, lit(64, lv, 0), lit(70, lv, 1), lit(82, lv, 2));
    for (int c = 0; c < 8; c++)
      for (int s = 0; s < 3; s++) {
        const int k = C_BASE + (c * 3 + s) * 6 + lv;
        setPal(k, lit((CC[c * 3] * SHM[s]) >> 8, lv, 0), lit((CC[c * 3 + 1] * SHM[s]) >> 8, lv, 1), lit((CC[c * 3 + 2] * SHM[s]) >> 8, lv, 2));
      }
  }
  setPal(BA_BASE, 176, 100, 26);
  setPal(BA_BASE + 1, 232, 142, 36);
  setPal(BA_BASE + 2, 255, 192, 72);
  setPal(F_BASE, 170, 160, 130);
  setPal(F_BASE + 1, 210, 200, 170);
  setPal(F_BASE + 2, 240, 236, 215);
  setPal(F_BASE + 3, 255, 255, 245);
  setPal(A_BASE, 255, 222, 130);
  for (int k = 1; k < 8; k++) setPal(A_BASE + k, (255 * (9 - k) + 24 * k) >> 3, (176 * (9 - k) + 20 * k) >> 3, (64 * (9 - k)) >> 3);

  if (!bg) {
    bg = (uint8_t*)PFMem::alloc(NPX);
    acc = (uint8_t*)PFMem::alloc(NPX);
    fb = (uint8_t*)PFMem::alloc(NPX);
  }
  li = -1;
  N = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &ladder, -2.0f, 2.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &grade, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &retarder, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &blocks, 1.0f, 12.0f, 11.0f / 48.0f);
  if (!bg || !acc || !fb) return;
  int lo = PFMath::ifloor(ladder + 2.5f);
  lo = lo < 0 ? 0 : lo > 4 ? 4 : lo;
  int g = PFMath::ifloor(grade * 16.0f + 0.5f);
  gq = g < 0 ? 0 : g > 64 ? 64 : g;
  int s = PFMath::ifloor((retarder + 1.0f) * 128.0f + 0.5f);
  retQ = s < 0 ? 0 : s > 256 ? 256 : s;
  int bq = PFMath::ifloor(blocks * 16.0f + 0.5f);
  bq = bq < 16 ? 16 : bq > 192 ? 192 : bq;
  aq = 1920 + ((2560 * gq * gq) >> 8);
  bspan = 2 * bq - 16;
  if (lo != li) {
    layout(lo);
    roll();
  }
  uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000u) us = 100000u;
  for (int k = 0; k < NLAMP * 3; k++) lph[k] += us * (uint32_t)LMUL[k];
  step((int32_t)us);
}

// one car's roof, row by row along its path
inline void paintCar(int t, int ytop, int len, int kind) {
  const int cls = kind & 7, wear = (kind >> 3) - 1;
  const uint8_t* prof = cls >= 5 ? pt : pb;
  for (int y = ytop; y < ytop + len; y++) {
    if (y < 0 || y >= FRAME_H) continue;
    const int x0 = (rt[t * FRAME_H + y] - w + 1) >> 1;
    for (int i = 0; i < w; i++) {
      const int p = y * FRAME_W + x0 + i;
      int lv = LVT[acc[p]] + wear;
      lv = lv < 0 ? 0 : lv > 5 ? 5 : lv;
      fb[p] = (uint8_t)(C_BASE + (cls * 3 + prof[i]) * 6 + lv);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (N == 0 || !bg || !acc || !fb) {
    PFCanvas::present();
    return;
  }
  lights();
  for (int p = 0; p < NPX; p++) fb[p] = (uint8_t)(bg[p] + LVT[acc[p]]);
  if (grip) {
    for (int y = 20; y <= 27; y++) {
      const int x0 = (rt[y] - w + 1) >> 1;
      for (int k = 0; k < 2; k++) {
        fb[y * FRAME_W + x0 - 3 + k] = (uint8_t)(BA_BASE + grip - 1);
        fb[y * FRAME_W + x0 + w + 1 + k] = (uint8_t)(BA_BASE + grip - 1);
      }
    }
  }
  const int el = (w * 28) >> 4;
  // headlights of the engines first, the cars paint over them
  for (int t = 0; t < N; t++) {
    const int s = ls[t];
    if (s == 0) continue;
    const bool down = s == 3;
    const int nose = down ? ((lpos[t] + el * Q) >> 8) : (lpos[t] >> 8);
    for (int k = 1; k <= 8; k++) {
      const int y = down ? nose + k - 1 : nose - k;
      if (y < 0 || y >= FRAME_H) continue;
      const int x0 = (rt[t * FRAME_H + y] - w + 1) >> 1;
      for (int i = 0; i < w; i++) {
        const int edge = w >= 6 && (i == 0 || i == w - 1) ? 2 : 0;
        const int kk = k + edge;
        fb[y * FRAME_W + x0 + i] = (uint8_t)(A_BASE + (kk > 7 ? 7 : kk));
      }
    }
  }
  // the strings
  for (int t = 0; t < N; t++) {
    const int n = cnt[t];
    const int b = t * CAP;
    const int age = sAge[t];
    for (int i = 0; i < n; i++) {
      int off = poff[t];
      if (ls[t] != 3 && age < 1000000) {
        const int d = n - 1 - i;
        const int tau = age - d * 45000;
        const int a = sAmp[t] - d * 96;
        if (tau >= 0 && tau < 480000 && a > 0) {
          int o = (a * BUMP[tau / 10000]) >> 8;
          const int room = YSTOPQ - (sy[b + i] + sln[b + i] * Q);
          if (o > room) o = room < 0 ? 0 : room;
          off += o;
        }
      }
      paintCar(t, (sy[b + i] + off + 128) >> 8, sln[b + i], scl[b + i]);
    }
  }
  // the cars rolling
  for (int i = 0; i < nl; i++) paintCar(lt[i], ((ly[i] - ll[i] * Q) + 128) >> 8, ll[i], lc[i]);
  // the engines
  for (int t = 0; t < N; t++) {
    const int s = ls[t];
    if (s == 0) continue;
    const bool down = s == 3;
    const int top = (lpos[t] + 128) >> 8;
    for (int y = top; y < top + el; y++) {
      if (y < 0 || y >= FRAME_H) continue;
      const int x0 = (rt[t * FRAME_H + y] - w + 1) >> 1;
      for (int i = 0; i < w; i++) {
        const int p = y * FRAME_W + x0 + i;
        fb[p] = (uint8_t)(L_BASE + LVT[acc[p]]);
      }
    }
    // two lamps on the end that leads
    const int ny = down ? top + el - 2 : top;
    for (int y = ny; y < ny + 2; y++) {
      if (y < 0 || y >= FRAME_H) continue;
      const int x0 = (rt[t * FRAME_H + y] - w + 1) >> 1;
      if (w >= 6) {
        fb[y * FRAME_W + x0] = A_BASE;
        fb[y * FRAME_W + x0 + 1] = A_BASE;
        fb[y * FRAME_W + x0 + w - 1] = A_BASE;
        fb[y * FRAME_W + x0 + w - 2] = A_BASE;
      } else {
        for (int i = 0; i < w; i++) fb[y * FRAME_W + x0 + i] = A_BASE;
      }
    }
  }
  // the flash where a car meets the string
  for (int t = 0; t < N; t++) {
    const int a = fAge[t];
    if (a >= 190000) continue;
    const int lev = fLev[t] - 1 - (a >= 50000 ? 1 : 0) - (a >= 110000 ? 1 : 0) - (a >= 160000 ? 1 : 0);
    if (lev < 0) continue;
    const int fy = (fY[t] + 128) >> 8;
    for (int y = fy - 1; y <= fy; y++) {
      if (y < 0 || y >= FRAME_H) continue;
      const int x0 = (rt[t * FRAME_H + y] - w + 1) >> 1;
      for (int i = 0; i < w; i++) fb[y * FRAME_W + x0 + i] = (uint8_t)(F_BASE + lev);
    }
  }
  for (int p = 0; p < NPX; p++) {
    const int k = fb[p] * 3;
    PFCanvas::setPixel(p & 63, p >> 6, PAL[k], PAL[k + 1], PAL[k + 2]);
  }
  PFCanvas::present();
}
}  // namespace HumpYard
