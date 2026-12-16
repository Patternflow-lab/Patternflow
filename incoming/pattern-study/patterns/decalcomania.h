// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Decalcomania
// Author:  patternflow-lab
// Lineage: original, pattern round 552; decalcomania (Oscar Dominguez, 1936), whose ferns are the viscous fingering of a peeled Hele-Shaw cell (Saffman and Taylor, 1958)
// Twin:    incoming/pattern-study/patterns/decalcomania.js (the JavaScript is the source of truth)
//
// The device's copy of Decalcomania, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A frame reads each LED's thickness and the
// thickness two LEDs to each side, three absorbances through a 512-step table
// of the lamp, and adds the sheet's streak or the gloss: about forty adds and
// multiplies an LED, and bare paper skips all but the sheet. The
// loops run 30 times a second and are light except at two moments: while the
// sheet presses, 2048 cells are squeezed twice a tick and the touched ones
// read back onto the LEDs, and when the peel starts, every LED takes one
// integer square root and one 16-step arctangent to find its place on the
// edge. No libm call runs after setup(), nothing is allocated after it, and
// the paint and the peel's maps come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Decalcomania {
const char* NAME = "Decalcomania";
const char* const KNOB_LABELS[4] = {"Thin", "Blots", "Peel", "Press"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int CW = 32, CH = 64, CN = CW * CH;
constexpr int32_t TICK = 33333;
constexpr int NU = 160;
constexpr int NFG = 64;
constexpr int32_t PEEL_T = 150;
constexpr int32_t REST_T = 270;
constexpr int32_t LAY_T = 36, PRESS_T = 44, DROP_GAP = 9;
enum { DROP = 0, LAY = 1, PRESS = 2, PEELING = 3, REST = 4, WIPE = 5 };

// knobs, opening where the Lab opens them
float thinK = 0.0f;
float blotsK = 2.0f;
float peelK = 0.0f;
float pressK = 0.06f;

static int32_t SIN[1024];
static int32_t EXPT[512];
static int32_t LR[512], LG[512], LB[512];
static int32_t RCP[1024];
static int32_t OPT[256];
static int32_t SM[256];
static int32_t CREST[65];
static int32_t TH[256];
static bool tabled = false;
static const int32_t ATN[16] = {8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0};
static const int32_t PIG[9][3] = {
    {5, 74, 85},   // cadmium red
    {7, 81, 26},   // quinacridone magenta
    {39, 90, 19},  // dioxazine violet
    {74, 51, 9},   // ultramarine
    {81, 22, 8},   // cerulean
    {103, 28, 39}, // phthalo green
    {3, 7, 96},    // cadmium yellow
    {2, 26, 103},  // cadmium orange
    {2, 2, 3},     // titanium white
};
static const int32_t PAPER[3] = {13, 12, 16};

// the paint at every LED, the squeeze's grid, and the peel's maps
static uint8_t* HT = nullptr;
static uint8_t* AR = nullptr;
static uint8_t* AG = nullptr;
static uint8_t* AB = nullptr;
static int32_t* HC = nullptr;
static int32_t* CR = nullptr;
static int32_t* CG = nullptr;
static int32_t* CB = nullptr;
static uint8_t* TC = nullptr;
static uint8_t* SS = nullptr;
static uint8_t* SU = nullptr;
static uint16_t* IDX = nullptr;
static uint16_t* AN = nullptr;
static int32_t SOFF[258], FILL[256];
static int32_t HU[NU], PRO[NU];
static int32_t FC[NFG], FW[NFG], FV[NFG];
static int32_t nf = 0;

static int init = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, kk = -1;
static int32_t phase = DROP, pt = 0, cycle = 0, nb = 4, front = 0, sdone = 0, smax = 0, fs = 0, r0 = 0, sig = 256, layDir = 1, layRow = 0;
static int32_t wet = 0, pal = 0, sinceWipe = 0, it = 2, kp = 24, gap = 120;
static int32_t lam = 2048, film = 40, keep = 156, gloss = 256;
static uint32_t pl1 = 0, pl2 = 0, ps = 0;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  {
    uint32_t v = 65536;
    for (int i = 0; i < 512; i++) {
      EXPT[i] = (int32_t)(v >> 8);
      v = (v * 63519u) >> 16;
    }
  }
  for (int i = 0; i < 512; i++) {
    LR[i] = (246 * EXPT[i]) >> 8;
    LG[i] = (236 * EXPT[i]) >> 8;
    LB[i] = (218 * EXPT[i]) >> 8;
  }
  RCP[0] = 0;
  for (int i = 1; i < 1024; i++) RCP[i] = 65536 / i;
  for (int h = 0; h < 256; h++) {
    const int32_t a = (h * 37) >> 5;
    OPT[h] = 256 - EXPT[a > 511 ? 511 : a];
  }
  for (int i = 0; i < 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;
  for (int i = 0; i <= 64; i++) CREST[i] = SIN[i * 8] >> 6;
  tabled = true;
}

// the angle of (x, y), 65536 a turn
static int32_t atan2q(int32_t y, int32_t x) {
  int32_t a = 0;
  if (x < 0) {
    x = -x;
    y = -y;
    a = 32768;
  }
  for (int i = 0; i < 16; i++) {
    const int32_t xs = x >> i, ys = y >> i;
    if (y > 0) {
      x += ys;
      y -= xs;
      a += ATN[i];
    } else {
      x -= ys;
      y += xs;
      a -= ATN[i];
    }
  }
  return a & 65535;
}

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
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

// the knobs into the paint and the press
static void knobs() {
  const int32_t key = ((k1 + 256) * 1031 + k3 + 256) * 1031 + k4 + 256;
  if (key == kk) return;
  kk = key;
  const int32_t t = k1;
  const int32_t hs = 40 + (((t + 256) * 70) >> 9);
  for (int h = 0; h < 256; h++) TH[h] = h >= hs ? 256 : 150 + (h * 106) / hs;
  lam = 2560 - ((t * 1024) >> 8);
  film = 8 + (((t + 256) * 32) >> 9);
  gloss = 200 + (((t + 256) * 120) >> 9);
  gap = 150 - (((k4 + 256) * 110) >> 9);
  it = 2;
  kp = 40 + (((t + 256) * 40) >> 9);
}

static void blot(int32_t cx, int32_t cy, int32_t r, int p) {
  const int32_t r2 = r * r, inv = 65536 / r2;
  const int32_t pr = PIG[p][0], pg = PIG[p][1], pb = PIG[p][2];
  const int32_t x0 = cx - r < 0 ? 0 : cx - r, x1 = cx + r > W - 1 ? W - 1 : cx + r;
  const int32_t y0 = cy - r < 0 ? 0 : cy - r, y1 = cy + r > H - 1 ? H - 1 : cy + r;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y - cy;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t dx = x - cx, q = ((dx * dx + dy * dy) * inv) >> 8;
      if (q >= 256) continue;
      const int i = y * W + x;
      const int32_t h0 = HT[i];
      const int32_t add = 250 - ((q * q * 250) >> 16);
      const int32_t m = (add * RCP[h0 + add]) >> 8;
      AR[i] = (uint8_t)(AR[i] + (((pr - AR[i]) * m) >> 8));
      AG[i] = (uint8_t)(AG[i] + (((pg - AG[i]) * m) >> 8));
      AB[i] = (uint8_t)(AB[i] + (((pb - AB[i]) * m) >> 8));
      const int32_t h = h0 + add;
      HT[i] = (uint8_t)(h > 255 ? 255 : h);
    }
  }
}

static void dropBlot() {
  int32_t bx = 0, by = 0, best = 1 << 30;
  for (int k = 0; k < 3; k++) {
    const int32_t x = 8 + rndi(48);
    const int32_t y = 10 + rndi(108);
    const int32_t h = HT[y * W + x] + HT[y * W + (x > 4 ? x - 4 : x)] + HT[(y > 6 ? y - 6 : y) * W + x];
    if (h < best) {
      best = h;
      bx = x;
      by = y;
    }
  }
  const int32_t r = 9 + rndi(5) + (nb <= 3 ? 2 : 0);
  int p;
  if (rndi(9) == 0) p = 8;
  else p = (pal + rndi(4)) % 8;
  blot(bx, by, r, p);
}

static void gather() {
  for (int cy = 0; cy < CH; cy++)
    for (int cx = 0; cx < CW; cx++) {
      const int c = cy * CW + cx, i = cy * 2 * W + cx * 2;
      int32_t hs = 0, sr = 0, sg = 0, sb = 0;
      for (int k = 0; k < 4; k++) {
        const int j = i + (k & 1) + (k >> 1) * W;
        const int32_t h = HT[j];
        hs += h;
        sr += h * AR[j];
        sg += h * AG[j];
        sb += h * AB[j];
      }
      HC[c] = hs;
      TC[c] = 0;
      if (hs > 0) {
        CR[c] = sr / hs;
        CG[c] = sg / hs;
        CB[c] = sb / hs;
      }
    }
}

static void squeeze(int cy0, int cy1, int32_t g4) {
  for (int cy = cy0; cy < cy1; cy++) {
    for (int cx = 0; cx < CW; cx++) {
      const int i = cy * CW + cx;
      for (int k = 0; k < 2; k++) {
        if (k == 0 ? cx == CW - 1 : cy == cy1 - 1) continue;
        const int j = k == 0 ? i + 1 : i + CW;
        const int32_t hi = HC[i], hj = HC[j];
        const int32_t ei = hi > g4 ? hi - g4 : 0, ej = hj > g4 ? hj - g4 : 0;
        const int32_t d = ei - ej;
        const int32_t ad = d < 0 ? -d : d;
        if (ad < 8) continue;
        int32_t f = (ad * kp) >> 8;
        const int32_t dh = hi > hj ? hi - hj : hj - hi;
        if (f > (dh >> 2)) f = dh >> 2;
        if (f == 0) continue;
        const int a = d > 0 ? i : j, b = d > 0 ? j : i;
        const int32_t hb = HC[b];
        const int32_t m = (f * RCP[(hb + f) >> 2]) >> 10;
        CR[b] += ((CR[a] - CR[b]) * m) >> 8;
        CG[b] += ((CG[a] - CG[b]) * m) >> 8;
        CB[b] += ((CB[a] - CB[b]) * m) >> 8;
        HC[a] -= f;
        HC[b] = hb + f;
        TC[a] = 1;
        TC[b] = 1;
      }
    }
  }
}

static void spread(int y0, int y1) {
  for (int y = y0; y < y1; y++) {
    const int32_t fy = ((y * 2 + 1) - 2) * 64;
    int32_t c0 = fy >> 8, wy = fy & 255;
    if (fy < 0) {
      c0 = 0;
      wy = 0;
    }
    int32_t c1 = c0 + 1;
    if (c1 >= CH) {
      c1 = CH - 1;
      if (c0 >= CH) c0 = CH - 1;
    }
    for (int x = 0; x < W; x++) {
      const int32_t fx = ((x * 2 + 1) - 2) * 64;
      int32_t d0 = fx >> 8, wx = fx & 255;
      if (fx < 0) {
        d0 = 0;
        wx = 0;
      }
      int32_t d1 = d0 + 1;
      if (d1 >= CW) d1 = CW - 1;
      const int a = c0 * CW + d0, b = c0 * CW + d1, c = c1 * CW + d0, d = c1 * CW + d1;
      if (!(TC[a] | TC[b] | TC[c] | TC[d])) continue;
      const int32_t w00 = ((256 - wx) * (256 - wy)) >> 8, w01 = (wx * (256 - wy)) >> 8, w10 = ((256 - wx) * wy) >> 8, w11 = (wx * wy) >> 8;
      const int i = y * W + x;
      const int32_t h = (HC[a] * w00 + HC[b] * w01 + HC[c] * w10 + HC[d] * w11) >> 10;
      HT[i] = (uint8_t)(h > 255 ? 255 : h);
      AR[i] = (uint8_t)((CR[a] * w00 + CR[b] * w01 + CR[c] * w10 + CR[d] * w11) >> 8);
      AG[i] = (uint8_t)((CG[a] * w00 + CG[b] * w01 + CG[c] * w10 + CG[d] * w11) >> 8);
      AB[i] = (uint8_t)((CB[a] * w00 + CB[b] * w01 + CB[c] * w10 + CB[d] * w11) >> 8);
    }
  }
}

// a finger's width in places along the edge, Q8
static int32_t laneWidth(int32_t sd) {
  const int32_t r = r0 + sd + 1;
  const int32_t ledPer = (sig * r) / NU;
  const int32_t per = ledPer < 16 ? 16 : ledPer;
  return (lam * 256) / per;
}

static void startPeel() {
  const int32_t t = 256 - k3;
  const int32_t sh = t >> 7, D = (80 << sh) + (((80 << sh) * (t & 127)) >> 7);
  const int32_t phi = rndi(1024);
  const int32_t px = (32 << 2) + ((cosq(phi) * D) >> 12), py = (64 << 2) + ((sinq(phi) * D) >> 12);
  const int32_t toward = atan2q(-sinq(phi), -cosq(phi));
  uint16_t* RR = IDX;
  int32_t rmin = 1 << 30, amin = 1 << 30, amax = -(1 << 30);
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int32_t dx = (x << 2) + 2 - px, dy = (y << 2) + 2 - py;
      const int32_t r = isqrt(dx * dx + dy * dy);
      const int32_t a = ((atan2q(dy, dx) - toward + 32768) & 65535) - 32768;
      const int i = y * W + x;
      RR[i] = (uint16_t)r;
      AN[i] = (uint16_t)(a + 32768);
      if (r < rmin) rmin = r;
      if (a < amin) amin = a;
      if (a > amax) amax = a;
    }
  const int32_t span = amax - amin + 1;
  int32_t sm = 0;
  for (int i = 0; i < N; i++) {
    int32_t sv = (RR[i] - rmin) >> 2;
    if (sv > 255) sv = 255;
    SS[i] = (uint8_t)sv;
    if (sv > sm) sm = sv;
    SU[i] = (uint8_t)(((AN[i] - 32768 - amin) * (NU - 1)) / span);
  }
  for (int k = 0; k < 258; k++) SOFF[k] = 0;
  for (int k = 0; k < 256; k++) FILL[k] = 0;
  for (int i = 0; i < N; i++) SOFF[SS[i] + 1]++;
  for (int k = 0; k < 256; k++) SOFF[k + 1] += SOFF[k];
  for (int i = 0; i < N; i++) {
    const int k = SS[i];
    IDX[SOFF[k] + FILL[k]] = (uint16_t)i;
    FILL[k]++;
  }
  smax = sm;
  r0 = rmin >> 2;
  front = 0;
  sdone = 0;
  fs = ((sm + 2) << 8) / PEEL_T;
  sig = (span * 1608) / 65536;
  nf = 0;
  const int32_t w0 = laneWidth(0);
  for (int32_t u = w0 >> 1; u < (NU << 8) && nf < NFG; u += w0) {
    FC[nf] = u + rndi(w0 >> 2);
    FW[nf] = w0 >> 3;
    FV[nf] = 0;
    nf++;
  }
}

static inline void shiftUp(int from, int n) {
  for (int g = n; g > from; g--) {
    FC[g] = FC[g - 1];
    FW[g] = FW[g - 1];
    FV[g] = FV[g - 1];
  }
}

static void peelStep(int32_t sd) {
  const int32_t a = SOFF[sd], b = SOFF[sd + 1];
  int32_t* CU = PRO;
  for (int u = 0; u < NU; u++) {
    HU[u] = 0;
    CU[u] = 0;
  }
  for (int32_t k = a; k < b; k++) {
    const int i = IDX[k], u = SU[i];
    HU[u] += HT[i];
    CU[u]++;
  }
  int32_t last = 0;
  for (int u = 0; u < NU; u++) {
    if (CU[u]) {
      HU[u] = HU[u] / CU[u];
      last = HU[u];
    } else {
      HU[u] = last;
    }
  }
  const int32_t lane = laneWidth(sd);
  int n = nf;
  for (int f = 0; f < n; f++) {
    const int u = clampi(FC[f] >> 8, 0, NU - 1);
    const int32_t target = ((lane * (64 + HU[u])) >> 8) >> 2;
    const int32_t nbw = ((f > 0 ? FW[f - 1] : FW[f]) + (f + 1 < n ? FW[f + 1] : FW[f])) >> 1;
    const int32_t q = (target >> 3) + 1;
    FV[f] += (rndi(97) - 48) - (FV[f] >> 4);
    FC[f] += FV[f] >> 1;
    const int32_t grow = ((FW[f] - nbw) >> 3) + ((target - FW[f]) >> 5);
    FW[f] += grow + rndi(q * 2 + 1) - q;
    if (FW[f] < 48) FW[f] = 48;
  }
  int m = 0;
  for (int f = 0; f < n; f++) {
    if (FC[f] + FW[f] < 0 || FC[f] - FW[f] >= (NU << 8)) continue;
    FC[m] = FC[f];
    FW[m] = FW[f];
    FV[m] = FV[f];
    m++;
  }
  n = m;
  for (int f = n - 1; f >= 0; f--) {
    const int u = clampi(FC[f] >> 8, 0, NU - 1);
    const int32_t target = ((lane * (64 + HU[u])) >> 8) >> 2;
    if (FW[f] > target * 2 && n < NFG) {
      shiftUp(f + 1, n);
      const int32_t hw = FW[f] >> 1;
      FC[f + 1] = FC[f] + hw;
      FW[f + 1] = (hw * 3) >> 2;
      FV[f + 1] = FV[f] + 192;
      FC[f] -= hw;
      FW[f] = (hw * 3) >> 2;
      FV[f] -= 192;
      n++;
    }
  }
  for (int f = 0; f + 1 < n; f++) {
    const int32_t gp = (FC[f + 1] - FW[f + 1]) - (FC[f] + FW[f]);
    if (gp < 64 || FW[f] <= 48 || FW[f + 1] <= 48) {
      const int kill = FW[f] < FW[f + 1] ? f : f + 1;
      const int kp2 = kill == f ? f + 1 : f;
      FW[kp2] += FW[kill] >> 2;
      for (int g = kill; g + 1 < n; g++) {
        FC[g] = FC[g + 1];
        FW[g] = FW[g + 1];
        FV[g] = FV[g + 1];
      }
      n--;
      f--;
    }
  }
  for (int f = 0; f + 1 < n && n < NFG; f++) {
    const int32_t gp = (FC[f + 1] - FW[f + 1]) - (FC[f] + FW[f]);
    if (gp > lane) {
      shiftUp(f + 1, n);
      FC[f + 1] = FC[f] + FW[f] + (gp >> 1);
      FW[f + 1] = (FW[f] + FW[f + 2]) >> 2;
      FV[f + 1] = rndi(33) - 16;
      n++;
      f++;
    }
  }
  if (n < NFG && n > 0 && FC[0] - FW[0] > lane) {
    shiftUp(0, n);
    FC[0] = FC[1] - FW[1] - (lane >> 1);
    FW[0] = FW[1] >> 1;
    FV[0] = 0;
    n++;
  }
  if (n < NFG && n > 0 && (NU << 8) - (FC[n - 1] + FW[n - 1]) > lane) {
    FC[n] = FC[n - 1] + FW[n - 1] + (lane >> 1);
    FW[n] = FW[n - 1] >> 1;
    FV[n] = 0;
    n++;
  }
  nf = n;
  for (int u = 0; u < NU; u++) PRO[u] = -1;
  for (int f = 0; f < n; f++) {
    const int32_t lo = (FC[f] - FW[f]) >> 8, hi = (FC[f] + FW[f]) >> 8;
    for (int32_t u = lo < 0 ? 0 : lo; u <= hi && u < NU; u++) PRO[u] = film;
  }
  for (int f = 0; f <= n; f++) {
    const int32_t lo = f == 0 ? 0 : ((FC[f - 1] + FW[f - 1]) >> 8) + 1;
    const int32_t hi = f == n ? NU - 1 : ((FC[f] - FW[f]) >> 8) - 1;
    if (hi < lo) continue;
    const int32_t width = hi - lo + 1;
    const int32_t pushed = (f > 0 ? FW[f - 1] : 0) + (f < n ? FW[f] : 0);
    const int32_t heap = 256 + (((pushed >> 8) + 1) * (256 - film)) / (width + 1);
    const int32_t step = (64 << 8) / (width + 1);
    int32_t ph = step;
    for (int32_t u = lo; u <= hi; u++, ph += step) {
      const int32_t c = CREST[(ph >> 8) > 64 ? 64 : (ph >> 8)];
      PRO[u] = film + (((heap - film) * (160 + ((c * 150) >> 8))) >> 8);
    }
  }
  for (int u = 0; u < NU; u++)
    if (PRO[u] < 0) PRO[u] = film;
  for (int32_t k = a; k < b; k++) {
    const int i = IDX[k];
    const int32_t h = (((HT[i] * PRO[SU[i]]) >> 8) * keep) >> 8;
    HT[i] = (uint8_t)(h > 255 ? 255 : h);
  }
}

static void nextCycle() {
  cycle++;
  sinceWipe++;
  if (cycle % 3 == 0) pal = (pal + 1 + rndi(2)) % 8;
  if (sinceWipe > 4 && rndi(4) == 0) {
    phase = WIPE;
    sinceWipe = 0;
  } else {
    phase = DROP;
  }
  pt = 0;
}

static void tick() {
  pl1 += 1960891u;
  pl2 += 1092708u;
  ps += 6507796u;
  pt++;
  if (phase == WIPE) {
    const int32_t y0 = ((pt - 1) * H) / 30, y1 = (pt * H) / 30;
    for (int32_t y = y0; y < y1 && y < H; y++)
      for (int x = 0; x < W; x++) {
        const int i = y * W + x;
        HT[i] = (uint8_t)((HT[i] * 36) >> 8);
      }
    if (pt >= 30) {
      phase = DROP;
      pt = 0;
    }
  } else if (phase == DROP) {
    nb = 2 + ((k2 + 128) >> 8);
    if (pt % DROP_GAP == 1 && (pt / DROP_GAP) < nb) dropBlot();
    if (pt >= nb * DROP_GAP + 8) {
      phase = LAY;
      pt = 0;
      layDir = rndi(2);
      gather();
      wet = 256;
    }
  } else if (phase == LAY) {
    const int32_t rows = (pt * CH) / LAY_T;
    const int32_t cy0 = layDir ? 0 : CH - rows, cy1 = layDir ? rows : CH;
    const int32_t lg = gap > 200 ? gap : 200;
    for (int k = 0; k < it; k++) squeeze(cy0, cy1, lg << 2);
    spread(cy0 * 2, cy1 * 2);
    layRow = layDir ? rows * 2 : H - rows * 2;
    if (pt >= LAY_T) {
      phase = PRESS;
      pt = 0;
    }
  } else if (phase == PRESS) {
    const int32_t lg = gap > 200 ? gap : 200;
    const int32_t q = pt * 3 >= PRESS_T * 2 ? 256 : (pt * 384) / PRESS_T;
    const int32_t g = lg - (((lg - gap) * SM[q > 255 ? 255 : q]) >> 8);
    for (int k = 0; k < it; k++) squeeze(0, CH, g << 2);
    spread(0, H);
    if (pt >= PRESS_T) {
      phase = PEELING;
      pt = 0;
      startPeel();
    }
  } else if (phase == PEELING) {
    front += fs;
    const int32_t to = front >> 8;
    while (sdone <= to && sdone <= smax) {
      peelStep(sdone);
      sdone++;
    }
    if (sdone > smax) {
      phase = REST;
      pt = 0;
    }
  } else if (phase == REST) {
    wet -= wet >> 6;
    if (pt >= REST_T) nextCycle();
  }
}

static bool ready() { return HT && AR && AG && AB && HC && CR && CG && CB && TC && SS && SU && IDX && AN; }

static void reset() {
  init = 0;
  acc = 0;
  kk = -1;
  phase = DROP;
  pt = 0;
  cycle = 0;
  nb = 4;
  front = 0;
  sdone = 0;
  smax = 0;
  fs = 0;
  r0 = 0;
  sig = 256;
  layDir = 1;
  layRow = 0;
  wet = 0;
  pal = 0;
  sinceWipe = 0;
  nf = 0;
  if (ready()) {
    for (int i = 0; i < N; i++) {
      HT[i] = AR[i] = AG[i] = AB[i] = SS[i] = SU[i] = 0;
      IDX[i] = AN[i] = 0;
    }
    for (int c = 0; c < CN; c++) {
      HC[c] = CR[c] = CG[c] = CB[c] = 0;
      TC[c] = 0;
    }
  }
}

void setup() {
  if (!tabled) tables();
  if (!HT) HT = (uint8_t*)PFMem::alloc(N);
  if (!AR) AR = (uint8_t*)PFMem::alloc(N);
  if (!AG) AG = (uint8_t*)PFMem::alloc(N);
  if (!AB) AB = (uint8_t*)PFMem::alloc(N);
  if (!HC) HC = (int32_t*)PFMem::alloc(CN * 4);
  if (!CR) CR = (int32_t*)PFMem::alloc(CN * 4);
  if (!CG) CG = (int32_t*)PFMem::alloc(CN * 4);
  if (!CB) CB = (int32_t*)PFMem::alloc(CN * 4);
  if (!TC) TC = (uint8_t*)PFMem::alloc(CN);
  if (!SS) SS = (uint8_t*)PFMem::alloc(N);
  if (!SU) SU = (uint8_t*)PFMem::alloc(N);
  if (!IDX) IDX = (uint16_t*)PFMem::alloc(N * 2);
  if (!AN) AN = (uint16_t*)PFMem::alloc(N * 2);
  reset();
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &thinK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &blotsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &peelK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pressK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(thinK, -256, 256);
  k2 = knob256(blotsK, 0, 1024);
  k3 = knob256(peelK, -256, 256);
  k4 = knob256(pressK, -256, 256);
  knobs();
  if (!init) {
    init = 1;
    pl1 = rnd32();
    pl2 = rnd32();
    ps = rnd32();
    pal = rndi(8);
    int guard = 0;
    while (!(cycle == 1 && phase == PEELING && sdone * 3 > smax) && guard < 4000) {
      tick();
      guard++;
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  const int32_t P0 = PAPER[0], P1 = PAPER[1], P2 = PAPER[2];
  const int32_t la = 160 + ((sinq((int32_t)(pl1 >> 22)) * 70) >> 14) + ((sinq((int32_t)(pl2 >> 22)) * 40) >> 14);
  const int32_t LX = cosq(la) >> 6, LY = sinq(la) >> 6;
  const int32_t wetG = (wet * gloss) >> 8;
  const int sheet = phase == PRESS ? 1 : phase == LAY ? 2 : phase == PEELING ? 3 : 0;
  const int32_t layQ = layRow << 8, fq = front;
  const int32_t sx = (sinq((int32_t)(ps >> 22)) * 40) >> 14;
  const uint8_t* ht = HT;
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    const int u2 = (y > 1 ? y - 2 : 0) * W, d2 = (y < H - 2 ? y + 2 : H - 1) * W;
    for (int x = 0; x < W; x++) {
      const int i = row + x;
      const int32_t h = ht[i];
      int32_t r = P0, g = P1, b = P2, dot = 0;
      if (h > 0) {
        const int32_t gx = ht[row + (x < W - 2 ? x + 2 : W - 1)] - ht[row + (x > 1 ? x - 2 : 0)];
        const int32_t gy = ht[d2 + x] - ht[u2 + x];
        dot = ((gx * LX + gy * LY) * 3) >> 2;
        int32_t sh = 256 - (dot >> 7);
        sh = sh < 150 ? 150 : sh > 360 ? 360 : sh;
        const int32_t t = TH[h], op = OPT[h];
        r += ((((LR[(AR[i] * t) >> 8] * sh) >> 8) - P0) * op) >> 8;
        g += ((((LG[(AG[i] * t) >> 8] * sh) >> 8) - P1) * op) >> 8;
        b += ((((LB[(AB[i] * t) >> 8] * sh) >> 8) - P2) * op) >> 8;
        if (wetG > 0 && op > 64 && -dot > 6000) {
          int32_t gl = (((-dot - 6000) >> 8) * wetG) >> 8;
          if (gl > 48) gl = 48;
          r += gl;
          g += gl;
          b += (gl * 7) >> 3;
        }
      }
      if (sheet) {
        const int32_t d = sheet == 1 ? (1 << 20) : sheet == 2 ? (layDir ? layQ - (y << 8) - 128 : (y << 8) + 128 - layQ) : (SS[i] << 8) + 128 - fq;
        if (d > 0) {
          const int32_t v = (x - 32 - sx) * 2 + (y - 64);
          const int32_t band = 32 - ((v * v) >> 1);
          if (band > 0) {
            r += band;
            g += band;
            b += band + 2;
          }
        }
        const int32_t e = d < 0 ? -d : d;
        if (e < 768) {
          const int32_t l = ((768 - e) * 56) >> 10;
          r += l;
          g += l;
          b += l + 4;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r), (uint8_t)(g > 255 ? 255 : g < 0 ? 0 : g), (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b));
    }
  }
  PFCanvas::present();
}

}  // namespace Decalcomania
