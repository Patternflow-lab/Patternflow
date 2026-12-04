// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Pen Plotter
// Author:  patternflow-lab
// Lineage: pen plotters and plotter art (HP 7470 desk plotter, year from memory), the nested twisted polygons, serpentine hatching with holes, overlapped hatched discs and two-centre moire arcs are classic plotter subjects; the dynamics, the drawings' generators and the drawing are original, pattern round 348
// Twin:    incoming/pattern-study/patterns/pen-plotter.js (the JavaScript is the source of truth)
//
// The device's copy of Pen Plotter, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers ticked 120 times a second from a microsecond
// clock: a ghost head walking the stroke list and a pen on a spring and damper
// pulled after it, a stamp of at most 7 by 7 LED for each tick the pen is down,
// and a sweep of 8 rows of wetness per tick. The paper is two 8 KB buffers from
// PFMem (a pen and coverage byte, a wetness byte) used as a ring of 128 rows, so
// a feed moves nothing and clears at most 56 rows over 1.2 s. A drawing is made
// a stroke at a time from its parameters, so no list is longer than one ring or
// one hatch line (at most 130 points). A LED costs two byte reads and, if inked,
// one 3072 byte colour table read, one glint read and three multiplies; the rest
// of the frame is a bar of 4 rows and a few small sprites. The start runs the
// machine ahead 500 ticks an update, 13 to 25 updates, before the first frame.
// The sine is built in setup() as an integer series, so no libm call runs at
// all; nothing is allocated after setup() and the statics come to about 18 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace PenPlotter {
const char* NAME = "Pen Plotter";
const char* const KNOB_LABELS[4] = {"Whirl", "Hatch", "Inertia", "Pens"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int TICK_US = 8333;
constexpr int MAX_STEPS = 10;
constexpr int PX0 = 3, PW = 58, PH = 50, PITCH = 54, PY_CUR = 77;
constexpr int FEED_TICKS = 144, FEED_WAIT = 24;
constexpr int WET_STEP = 14;
constexpr int SLOWV = 7000;
constexpr int VMIN = 600;
constexpr int DOCK_TICKS = 40;
constexpr int NCOV = 832;
enum { A_NEST = 0, A_HATCH = 1, A_DISC = 2, A_MOIRE = 3 };
enum { M_TRAVEL = 0, M_DRAW = 1, M_SWAPA = 2, M_DWELLA = 3, M_SWAPB = 4, M_DWELLB = 5, M_FEED = 6 };
enum {
  L_CX = 0, L_CY = 1, L_A = 2, L_N = 3, L_R = 4, L_CNT = 5, L_U = 6, L_U1 = 7, L_HV = 8, L_AMP = 9, L_F1 = 10,
  L_PH1 = 11, L_F2 = 12, L_PH2 = 13, L_FM = 14, L_PHM = 15, L_DM = 16, L_SUB = 17, L_SPAN = 18, L_SPM = 19,
  L_R2 = 20, L_SGN = 21
};

// knobs, opening where the Lab opens them
float whirl = 0.0f;
float hatch = 2.0f;
float inertia = 0.0f;
float pens = 1.0f;

static const int COSPN[9] = {0, 0, 0, 8192, 11585, 13255, 14189, 14762, 15137};
static const int TANPN[9] = {0, 0, 0, 443, 256, 186, 148, 123, 106};
static const int DRY[12] = {214, 172, 78, 150, 160, 178, 214, 102, 130, 34, 170, 162};
static const int WETC[12] = {255, 236, 150, 226, 236, 252, 255, 176, 196, 120, 255, 236};
static const int BAR[4][3] = {{180, 192, 208}, {140, 152, 168}, {100, 110, 126}, {60, 68, 82}};
static const int PAPER[3] = {14, 13, 17};

int16_t SIN[1024];     // Q14, 1024 steps a turn
int16_t SS[257];       // smoothstep, Q8 in and out
uint8_t COV[4 * NCOV]; // a stamp's coverage by squared distance, four pen radii
uint8_t INK[4 * 16 * 16 * 3];  // colour by pen, coverage and wetness
int16_t GAIN[H];       // a row's brightness, dimmer toward the top
int16_t GLINT[512];    // the band of light crossing the dry ink
uint8_t* paper = nullptr;  // pen << 4 | coverage, a ring of 128 rows
uint8_t* wetb = nullptr;   // wetness 0..255

// the machine
bool ready = false;
int stage = 0, secT = 0;
int acc = 0, tk = 0, scroll = 0, sweep = 0, fed = 0, fp = 0, gl = 0;
int w16 = 0, s8 = 1434, P = 1, KP = 0, KD = 0, vdraw = 0;
int oy = 0, alg = 0, layer = -1, pen = 0, lastPen = 0, carried = 0, RXL = 0, RXR = 0, RYT = 0, RYB = 0;
int nh = 0;
int HX[4], HY[4], HR2[4];
int LP[24];
int VX[160], VY[160];
int RX[256], RY[256], nPts = 0, RS[16], RL[16], nRuns = 0, runPos = 0;
bool openRun = false;
int SX[256], SY[256], SC[256], sN = 0;
int TX[2], TY[2], TC[2];
int* pX = nullptr;
int* pY = nullptr;
int* pC = nullptr;
int pN = 0, gseg = 0, gs = 0, gv = 0, gvmax = 0, gacc = 0, gx = 0, gy = 0;
bool gdone = true;
int px = 0, py = 0, ux = 0, uy = 0, dwell = 0, wait = 0, mode = M_TRAVEL;
bool down = false;
int HIX[8], HIY[8], hi = 0;
int hx = 0, hy = 0, qx = 0, qy = 0;

// ---- helpers ------------------------------------------------------------------

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int iabs(int a) { return a < 0 ? -a : a; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int mulsh(int a, int b, int s) { return (int)(((int64_t)a * (int64_t)b) >> s); }
static inline int rndn(int n) { return (int)(esp_random() % (uint32_t)n); }

static uint32_t isqrt(uint32_t n) {
  uint32_t x = n, r = 0, bit = 0x40000000u;
  while (bit > x) bit >>= 2;
  while (bit) {
    if (x >= r + bit) {
      x -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

// ---- the paper ----------------------------------------------------------------

static void stamp(int x8, int y8, int pn, int ri, int wetv) {
  const int ix = x8 >> 8, iy = y8 >> 8;
  const int base = ri * NCOV;
  for (int yy = iy - 3; yy <= iy + 3; yy++) {
    if (yy < 0 || yy >= H) continue;
    const int row = ((yy + scroll) & 127) * 64;
    const int dy = yy * 256 + 128 - y8;
    const int dy2 = dy * dy;
    for (int xx = ix - 3; xx <= ix + 3; xx++) {
      if (xx < 0 || xx >= W) continue;
      const int dx = xx * 256 + 128 - x8;
      const int idx = (dx * dx + dy2) >> 10;
      if (idx >= NCOV) continue;
      const int c = COV[base + idx];
      if (c == 0) continue;
      const int p = row + xx;
      if (c >= (paper[p] & 15)) {
        paper[p] = (uint8_t)((pn << 4) | c);
        wetb[p] = (uint8_t)wetv;
      }
    }
  }
}

static void sweepWet() {
  const int r0 = sweep;
  sweep = (r0 + 8) & 127;
  for (int i = r0 * 64; i < (r0 + 8) * 64; i++) {
    const int w = wetb[i];
    if (w) wetb[i] = (uint8_t)(w > WET_STEP ? w - WET_STEP : 0);
  }
}

static void clearRow(int r) {
  for (int i = r * 64; i < r * 64 + 64; i++) {
    paper[i] = 0;
    wetb[i] = 0;
  }
}

// ---- the plan: clipped runs of points -------------------------------------------

static inline bool inRect(int x, int y) { return x >= RXL && x <= RXR && y >= RYT && y <= RYB; }

static void startRun() {
  if (nRuns < 16) {
    RS[nRuns] = nPts;
    RL[nRuns] = 0;
    nRuns++;
  }
}

static void pushPt(int x, int y) {
  if (nPts < 256 && nRuns > 0) {
    RX[nPts] = x;
    RY[nPts] = y;
    nPts++;
    RL[nRuns - 1]++;
  }
}

// one segment, clipped to the plate; joins the run being built when it continues it
static void addSeg(int x0, int y0, int x1, int y1) {
  int t0 = 0, t1 = 65536;
  const int dx = x1 - x0, dy = y1 - y0;
  bool ok = true;
  for (int k = 0; k < 4 && ok; k++) {
    int p, q;
    if (k == 0) {
      p = -dx;
      q = x0 - RXL;
    } else if (k == 1) {
      p = dx;
      q = RXR - x0;
    } else if (k == 2) {
      p = -dy;
      q = y0 - RYT;
    } else {
      p = dy;
      q = RYB - y0;
    }
    if (p == 0) {
      if (q < 0) ok = false;
    } else {
      const int t = (int)(((int64_t)q * 65536) / p);
      if (p < 0) {
        if (t > t1) ok = false;
        else if (t > t0) t0 = t;
      } else {
        if (t < t0) ok = false;
        else if (t < t1) t1 = t;
      }
    }
  }
  if (!ok || t0 >= t1) {
    openRun = false;
    return;
  }
  if (!(openRun && t0 == 0)) {
    startRun();
    pushPt(x0 + mulsh(dx, t0, 16), y0 + mulsh(dy, t0, 16));
  }
  pushPt(x0 + mulsh(dx, t1, 16), y0 + mulsh(dy, t1, 16));
  openRun = (t1 == 65536);
}

// a closed ring of n corners in VX, VY (VX[n] = VX[0]): start at an outside corner, else the corner nearest the pen
static void emitClosed(int n) {
  int s0 = -1;
  for (int i = 0; i < n; i++)
    if (!inRect(VX[i], VY[i])) {
      s0 = i;
      break;
    }
  if (s0 < 0) {
    int best = 0x7fffffff;
    s0 = 0;
    for (int i = 0; i < n; i++) {
      const int dx = VX[i] - hx, dy = VY[i] - hy;
      const int d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        s0 = i;
      }
    }
  }
  openRun = false;
  for (int e = 0; e < n; e++) {
    const int i = (s0 + e) % n;
    const int j = i + 1 == n ? 0 : i + 1;
    addSeg(VX[i], VY[i], VX[j], VY[j]);
  }
}

// a run of the plan into the stroke arrays, the end nearest the pen first
static bool popRun() {
  const int r = runPos++;
  const int s = RS[r], n = RL[r];
  if (n < 2) return false;
  int dx = RX[s] - hx, dy = RY[s] - hy;
  const int d0 = dx * dx + dy * dy;
  dx = RX[s + n - 1] - hx;
  dy = RY[s + n - 1] - hy;
  const bool rev = dx * dx + dy * dy < d0;
  for (int i = 0; i < n; i++) {
    const int k = s + (rev ? n - 1 - i : i);
    SX[i] = RX[k];
    SY[i] = RY[k];
  }
  SC[0] = 0;
  for (int i = 1; i < n; i++) {
    const int ex = SX[i] - SX[i - 1], ey = SY[i] - SY[i - 1];
    SC[i] = SC[i - 1] + (int)isqrt((uint32_t)(ex * ex + ey * ey));
  }
  sN = n;
  return SC[n - 1] >= 256;
}

static int spacingOf() {
  const int m = alg == A_NEST ? 10 + 6 * (P - 1) : alg == A_HATCH ? 10 + 5 * (P - 1) : alg == A_DISC ? 12 + 4 * (P - 1) : 13 + 4 * (P - 1);
  return (s8 * m) / 10;
}

// ---- the drawings ---------------------------------------------------------------

static void beginSection(int y0) {
  oy = y0;
  secT = 0;
  RXL = (PX0 + 1) * 256;
  RXR = (PX0 + PW - 1) * 256;
  RYT = y0 * 256 + 384;
  RYB = (y0 + PH) * 256 - 384;
  alg = (alg + 1 + rndn(3)) & 3;
  layer = -1;
  nRuns = 0;
  runPos = 0;
  nPts = 0;
  nh = 0;
  if (alg == A_HATCH) {
    nh = 2 + rndn(2) + (w16 > 150 ? 1 : 0);
    for (int h = 0; h < nh; h++) {
      HX[h] = (PX0 + 8 + rndn(PW - 16)) * 256;
      HY[h] = (y0 + 8 + rndn(PH - 16)) * 256;
      const int r = (6 + rndn(8)) * 256;
      HR2[h] = r * r;
    }
  }
}

static int layersWanted() {
  if (alg == A_NEST || alg == A_HATCH) return P;
  return imax(P, alg == A_DISC ? 3 : 2);
}

// the warp shared by the lines of one hatch layer
static void warpInit() {
  LP[L_F1] = 22 + rndn(14);
  LP[L_PH1] = rndn(1024);
  LP[L_F2] = 40 + rndn(24);
  LP[L_PH2] = rndn(1024);
  LP[L_FM] = 10 + rndn(12);
  LP[L_PHM] = rndn(1024);
  LP[L_DM] = 40 + rndn(88);
  LP[L_AMP] = 0;
}

static bool startLayer() {
  if (layer + 1 >= layersWanted()) return false;
  layer++;
  const int k = layer;
  pen = P == 1 ? 0 : (lastPen + 1) % P;
  lastPen = pen;
  LP[L_CNT] = 0;
  LP[L_SUB] = 0;
  if (alg == A_NEST) {
    LP[L_CX] = (PX0 + 14) * 256 + rndn((PW - 28) * 256 + 1);
    LP[L_CY] = (oy + 12) * 256 + rndn((PH - 24) * 256 + 1);
    LP[L_N] = clampi(8 - ((w16 * 5) >> 8) + rndn(2), 3, 8);
    LP[L_A] = rndn(1024);
    LP[L_R] = (3 + rndn(5)) * 256;
  } else if (alg == A_HATCH) {
    if (k == 0) {
      LP[L_A] = rndn(512);
    } else {
      LP[L_A] = (LP[L_A] + 100 + rndn(140)) % 512;
    }
    warpInit();
    LP[L_CX] = (PX0 + PW / 2) * 256;
    LP[L_CY] = (oy + PH / 2) * 256;
    const int ca = iabs(SIN[(LP[L_A] + 256) & 1023]);
    const int sa = iabs(SIN[LP[L_A] & 1023]);
    const int hu = (((PW / 2) * ca + (PH / 2) * sa) * 256) >> 14;
    const int hv = (((PW / 2) * sa + (PH / 2) * ca) * 256) >> 14;
    LP[L_U] = -(hu + 8 * 256) + rndn(spacingOf());
    LP[L_U1] = hu + 8 * 256;
    LP[L_HV] = hv + 8 * 256;
  } else if (alg == A_DISC) {
    const int R = (11 + rndn(9)) * 256;
    if (k == 0) {
      LP[L_CX] = (PX0 + 16) * 256 + rndn(24 * 256 + 1);
      LP[L_CY] = (oy + 14) * 256 + rndn(22 * 256 + 1);
    } else {
      const int a = rndn(1024);
      const int d = (LP[L_R] * (160 + rndn(100))) / 256;
      LP[L_CX] = clampi(LP[L_CX] + ((d * SIN[(a + 256) & 1023]) >> 14), (PX0 + 12) * 256, (PX0 + PW - 12) * 256);
      LP[L_CY] = clampi(LP[L_CY] + ((d * SIN[a]) >> 14), (oy + 12) * 256, (oy + PH - 12) * 256);
    }
    LP[L_R] = R;
    LP[L_R2] = R * R;
    LP[L_A] = rndn(512);
    warpInit();
    LP[L_U] = -R;
    LP[L_U1] = R;
    LP[L_HV] = R + 256;
  } else {
    if (k == 0) {
      LP[L_CX] = (PX0 + 16) * 256 + rndn(24 * 256 + 1);
      LP[L_CY] = (oy + 14) * 256 + rndn(22 * 256 + 1);
    } else {
      const int a = rndn(1024);
      const int d = (6 + rndn(7)) * 256;
      LP[L_CX] = clampi(LP[L_CX] + ((d * SIN[(a + 256) & 1023]) >> 14), (PX0 + 10) * 256, (PX0 + PW - 10) * 256);
      LP[L_CY] = clampi(LP[L_CY] + ((d * SIN[a]) >> 14), (oy + 10) * 256, (oy + PH - 10) * 256);
    }
    LP[L_A] = rndn(1024);
    LP[L_SPAN] = clampi(960 - ((w16 * 400) >> 8) + rndn(100) - 50, 400, 1000);
    LP[L_SPM] = 256 + rndn(3) * 20;
    LP[L_R] = (2 + rndn(6)) * 256;
    LP[L_SGN] = k & 1;
  }
  return true;
}

static bool genNest() {
  const int N = LP[L_N];
  const int R = LP[L_R];
  if (((R * COSPN[N]) >> 14) > 80 * 256 || LP[L_CNT] > 40) return false;
  const int rot = LP[L_A];
  for (int i = 0; i < N; i++) {
    const int a = (rot + (i * 1024) / N) & 1023;
    VX[i] = LP[L_CX] + ((R * SIN[(a + 256) & 1023]) >> 14);
    VY[i] = LP[L_CY] + ((R * SIN[a]) >> 14);
  }
  VX[N] = VX[0];
  VY[N] = VY[0];
  emitClosed(N);
  const int sL = spacingOf();
  LP[L_R] = R + (sL * 16384) / COSPN[N];
  int tau = (w16 * 49 * sL) / (R * TANPN[N]);
  if (tau > 40) tau = 40;
  LP[L_A] = (rot + tau) & 1023;
  LP[L_CNT]++;
  return true;
}

// a point of a hatch line: u across the lines, v along them
static void linePt(int u, int v) {
  const int A = LP[L_A];
  const int m = 256 + ((LP[L_DM] * (SIN[(((v * LP[L_FM]) >> 8) + LP[L_PHM]) & 1023] + 16384)) >> 15);
  const int D = ((LP[L_AMP] * SIN[(((v * LP[L_F1]) >> 8) + LP[L_PH1]) & 1023]) >> 14) + (((LP[L_AMP] >> 1) * SIN[(((v * LP[L_F2]) >> 8) + LP[L_PH2]) & 1023]) >> 14);
  const int uu = ((u * m) >> 8) + D;
  const int ca = SIN[(A + 256) & 1023];
  const int sa = SIN[A & 1023];
  qx = LP[L_CX] + ((uu * ca - v * sa) >> 14);
  qy = LP[L_CY] + ((uu * sa + v * ca) >> 14);
}

static bool maskIn(int x, int y) {
  if (!inRect(x, y)) return false;
  if (alg == A_HATCH) {
    for (int h = 0; h < nh; h++) {
      const int dx = x - HX[h], dy = y - HY[h];
      if (dx * dx + dy * dy < HR2[h]) return false;
    }
    return true;
  }
  const int dx = x - LP[L_CX], dy = y - LP[L_CY];
  return dx * dx + dy * dy <= LP[L_R2];
}

// between a v that is inside and one that is not: the inside end after six halvings
static int bisect(int u, int vin, int vout) {
  for (int i = 0; i < 6; i++) {
    const int vm = (vin + vout) >> 1;
    linePt(u, vm);
    if (maskIn(qx, qy)) vin = vm;
    else vout = vm;
  }
  return vin;
}

static bool genHatch() {
  const int u = LP[L_U];
  if (u > LP[L_U1]) return false;
  const int sL = spacingOf();
  LP[L_U] = u + sL;
  // the warp follows Whirl, slewed so a turn of the knob never lays two lines on top of each other
  const int target = (w16 * sL * 140) >> 16;
  LP[L_AMP] += clampi(target - LP[L_AMP], -128, 128);
  const int hv = LP[L_HV];
  const int n = (2 * hv + 767) / 768;
  bool prevIn = false;
  int vprev = 0;
  openRun = false;
  for (int i = 0; i <= n; i++) {
    const int v = -hv + (2 * hv * i) / n;
    linePt(u, v);
    const bool inside = maskIn(qx, qy);
    if (inside) {
      if (!prevIn) {
        startRun();
        if (i > 0) {
          const int vb = bisect(u, v, vprev);
          linePt(u, vb);
          pushPt(qx, qy);
          linePt(u, v);
        }
      }
      pushPt(qx, qy);
    } else if (prevIn) {
      const int vb = bisect(u, vprev, v);
      linePt(u, vb);
      pushPt(qx, qy);
    }
    prevIn = inside;
    vprev = v;
  }
  return true;
}

static bool genDisc() {
  if (LP[L_SUB] == 0) {
    LP[L_SUB] = 1;
    const int R = LP[L_R];
    const int n = imax(16, (R * 536) >> 16);
    for (int i = 0; i < n; i++) {
      const int a = (i * 1024) / n;
      VX[i] = LP[L_CX] + ((R * SIN[(a + 256) & 1023]) >> 14);
      VY[i] = LP[L_CY] + ((R * SIN[a]) >> 14);
    }
    VX[n] = VX[0];
    VY[n] = VY[0];
    emitClosed(n);
    return true;
  }
  return genHatch();
}

static bool genMoire() {
  const int r = LP[L_R];
  if (r > 78 * 256 || LP[L_CNT] > 36) return false;
  const int span = LP[L_SPAN];
  const int a0 = LP[L_A];
  const int steps = clampi((span * r) / 125000, 4, 120);
  openRun = false;
  int ox = 0, oyy = 0;
  for (int i = 0; i <= steps; i++) {
    const int a = (a0 + (span * i) / steps) & 1023;
    const int x = LP[L_CX] + ((r * SIN[(a + 256) & 1023]) >> 14);
    const int y = LP[L_CY] + ((r * SIN[a]) >> 14);
    if (i > 0) addSeg(ox, oyy, x, y);
    ox = x;
    oyy = y;
  }
  const int sL = (spacingOf() * LP[L_SPM]) / 256;
  LP[L_R] = r + sL;
  const int tau = (w16 * 36) >> 8;
  LP[L_A] = (a0 + (LP[L_SGN] ? 1024 - tau : tau)) & 1023;
  LP[L_CNT]++;
  return true;
}

static bool gen() {
  nRuns = 0;
  runPos = 0;
  nPts = 0;
  openRun = false;
  if (alg == A_NEST) return genNest();
  if (alg == A_HATCH) return genHatch();
  if (alg == A_DISC) return genDisc();
  return genMoire();
}

// the next stroke into SX, SY, SC: 1 got one, 2 the new layer needs another pen first, 0 the drawing is done
static int nextStroke() {
  for (;;) {
    if (runPos < nRuns) {
      if (popRun()) return 1;
      continue;
    }
    if (layer >= 0 && gen()) continue;
    if (!startLayer()) return 0;
    if (pen != carried) return 2;
  }
}

// ---- the carriage ------------------------------------------------------------------

static void setPath(int* X, int* Y, int* C, int n, int vmax, int a) {
  pX = X;
  pY = Y;
  pC = C;
  pN = n;
  gseg = 0;
  gs = 0;
  gv = 0;
  gvmax = vmax;
  gacc = a;
  gdone = false;
  wait = 0;
}

static void moveGhost() {
  if (gdone) return;
  const int n = pN;
  const int* C = pC;
  const int total = C[n - 1] * 256;
  const int rem = total - gs;
  const int dec = (int)(((int64_t)gv * gv) / (2 * gacc));
  if (rem <= dec) {
    gv -= gacc;
    if (gv < VMIN) gv = VMIN;
  } else if (gv < gvmax) {
    gv += gacc;
    if (gv > gvmax) gv = gvmax;
  }
  gs += gv;
  if (gs >= total) {
    gs = total;
    gdone = true;
    gv = 0;
    gx = pX[n - 1] * 256;
    gy = pY[n - 1] * 256;
    return;
  }
  while (gseg < n - 2 && gs >= C[gseg + 1] * 256) gseg++;
  const int sl = C[gseg + 1] - C[gseg];
  if (sl <= 0) {
    gx = pX[gseg + 1] * 256;
    gy = pY[gseg + 1] * 256;
  } else {
    const int f = (int)(((int64_t)(gs - C[gseg] * 256) * 256) / sl);
    gx = pX[gseg] * 256 + mulsh(pX[gseg + 1] - pX[gseg], f, 8);
    gy = pY[gseg] * 256 + mulsh(pY[gseg + 1] - pY[gseg], f, 8);
  }
}

static void follow() {
  ux += mulsh(gx - px, KP, 16) - mulsh(ux, KD, 16);
  uy += mulsh(gy - py, KP, 16) - mulsh(uy, KD, 16);
  px += ux;
  py += uy;
}

static inline int slotX(int k) { return 46 + 5 * k; }

static void beginTravel(int x8, int y8, int md) {
  TX[0] = gx >> 8;
  TY[0] = gy >> 8;
  TX[1] = x8;
  TY[1] = y8;
  const int dx = x8 - TX[0], dy = y8 - TY[0];
  TC[0] = 0;
  TC[1] = (int)isqrt((uint32_t)(dx * dx + dy * dy));
  mode = md;
  setPath(TX, TY, TC, 2, 43690, 3000);
  if (TC[1] < 128) {
    gdone = true;
    gx = x8 * 256;
    gy = y8 * 256;
  }
}

static void startDraw() {
  down = true;
  dwell = 0;
  mode = M_DRAW;
  const int sf = alg == A_NEST ? 205 + ((w16 * 51) >> 8) : alg == A_HATCH ? 174 : alg == A_DISC ? 205 : 256 - ((w16 * 70) >> 8);
  setPath(SX, SY, SC, sN, (((vdraw * sf) >> 8) * (256 + 50 * (P - 1))) >> 8, 2500);
}

static void fetchNext() {
  hx = gx >> 8;
  hy = gy >> 8;
  const int r = nextStroke();
  if (r == 1) {
    beginTravel(SX[0], SY[0], M_TRAVEL);
  } else if (r == 2) {
    beginTravel(slotX(carried) * 256, hy, M_SWAPA);
  } else {
    mode = M_FEED;
    fp = -FEED_WAIT;
  }
}

static void tick() {
  tk++;
  secT++;
  gl = (gl + 11) & 0xffff;
  sweepWet();
  const bool nearp = iabs(px - gx) < 98304 && iabs(py - gy) < 98304;
  switch (mode) {
    case M_TRAVEL:
      moveGhost();
      if (gdone) {
        wait++;
        if ((nearp && wait >= 3) || wait > 50) startDraw();
      }
      break;
    case M_DRAW:
      moveGhost();
      if (gdone) {
        wait++;
        const bool end = iabs(px - gx) < 78643 && iabs(py - gy) < 78643 && iabs(ux) + iabs(uy) < 3000;
        if ((end && wait >= 2) || wait > 50) {
          down = false;
          fetchNext();
        }
      }
      break;
    case M_SWAPA:
    case M_SWAPB:
      moveGhost();
      if (gdone) {
        wait++;
        if ((nearp && wait >= 3) || wait > 50) {
          mode = mode == M_SWAPA ? M_DWELLA : M_DWELLB;
          wait = 0;
        }
      }
      break;
    case M_DWELLA:
      wait++;
      if (wait >= DOCK_TICKS) {
        carried = -1;
        beginTravel(slotX(pen) * 256, gy >> 8, M_SWAPB);
      }
      break;
    case M_DWELLB:
      wait++;
      if (wait >= DOCK_TICKS) {
        carried = pen;
        fetchNext();
      }
      break;
    default: {
      if (stage < 3) fp = FEED_TICKS;
      else fp++;
      if (fp > 0) {
        const int e = SS[imin(256, (fp * 256) / FEED_TICKS)];
        const int rows = (PITCH * e) >> 8;
        while (fed < rows) {
          clearRow(scroll & 127);
          scroll++;
          fed++;
        }
      }
      if (fp >= FEED_TICKS) {
        fed = 0;
        if (stage < 2) stage++;
        beginSection(PY_CUR);
        fetchNext();
      }
    }
  }
  follow();
  if ((tk & 1) == 0) {
    HIX[hi] = px;
    HIY[hi] = py;
    hi = (hi + 1) & 7;
  }
  if (down) {
    const int sp = iabs(ux) + iabs(uy);
    if (sp < SLOWV) {
      if (dwell < 255) dwell++;
    } else {
      dwell = 0;
    }
    if (stage > 0 || py >= 104 * 65536) stamp(px >> 8, py >> 8, pen, clampi((dwell - 5) >> 2, 0, 3), 255);
  }
}

// ---- the opening: the machine run ahead ---------------------------------------------

static void runAhead() {
  for (int i = 0; i < 500; i++) {
    tick();
    if (stage == 2 && down && mode == M_DRAW && !gdone) {
      const bool inBand = py >= (PY_CUR + 4) * 65536 && py <= (PY_CUR + 40) * 65536;
      if (secT >= 1380 && (inBand || secT >= 1800)) {
        stage = 3;
        return;
      }
    }
  }
}

static void begin() {
  ready = true;
  for (int i = 0; i < W * 128; i++) {
    paper[i] = 0;
    wetb[i] = 0;
  }
  scroll = 0;
  sweep = 0;
  alg = rndn(4);
  lastPen = 0;
  carried = 0;
  pen = 0;
  stage = 0;
  acc = 0;
  gx = (PX0 + PW / 2) * 65536;
  gy = (PY_CUR + PH - 6) * 65536;
  px = gx;
  py = gy;
  down = false;
  beginSection(PY_CUR);
  fetchNext();
}

void setup() {
  for (int i = 0; i <= 256; i++) {
    const int x = (i * 6588397) / 1024;
    const int x2 = mulsh(x, x, 20);
    int t = x, s = x;
    for (int k = 3; k <= 13; k += 2) {
      t = mulsh(t, x2, 20) / (k * (k - 1));
      s += (k & 2) ? -t : t;
    }
    SIN[i] = (int16_t)((s + 32) >> 6);
  }
  for (int i = 257; i < 512; i++) SIN[i] = SIN[512 - i];
  for (int i = 512; i < 1024; i++) SIN[i] = (int16_t)-SIN[i - 512];
  for (int i = 0; i <= 256; i++) SS[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  static const int RAD8[4] = {256, 333, 410, 486};
  for (int ri = 0; ri < 4; ri++)
    for (int i = 0; i < NCOV; i++) {
      const int d8 = (int)isqrt((uint32_t)(i * 1024 + 512));
      const int x8 = clampi(RAD8[ri] + 128 - d8, 0, 256);
      COV[ri * NCOV + i] = (uint8_t)((x8 * 15 + 128) >> 8);
    }
  for (int p = 0; p < 4; p++)
    for (int c = 0; c < 16; c++)
      for (int w = 0; w < 16; w++) {
        const int f = (w * w * 256) / 225;
        for (int k = 0; k < 3; k++) {
          const int d = DRY[p * 3 + k];
          const int v = d + (((WETC[p * 3 + k] - d) * f) >> 8);
          INK[((p * 16 + c) * 16 + w) * 3 + k] = (uint8_t)((v * c * 273) >> 12);
        }
      }
  for (int y = 0; y < H; y++) {
    if (y >= 72) {
      GAIN[y] = 256;
    } else {
      const int t = ((72 - y) * 256) / 72;
      GAIN[y] = (int16_t)(256 - (((((t * t * (768 - 2 * t)) >> 16) * 150) >> 8)));
    }
  }
  for (int i = 0; i < 512; i++) GLINT[i] = 256;
  for (int i = 0; i < 120; i++) GLINT[i] = (int16_t)(256 + ((110 * ((16384 + SIN[(((i * 1024) / 120) + 256) & 1023]) >> 7)) >> 8));
  if (!paper) paper = (uint8_t*)PFMem::alloc(W * 128);
  if (!wetb) wetb = (uint8_t*)PFMem::alloc(W * 128);
  ready = false;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &whirl, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &hatch, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &inertia, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &pens, 1.0f, 4.0f, 3.0f / 48.0f);
  w16 = clampi(PFMath::ifloor(whirl * 256.0f + 0.5f), 0, 256);
  const int hq = clampi(PFMath::ifloor(hatch * 64.0f + 0.5f), 0, 256);
  const int iq = clampi(PFMath::ifloor(inertia * 65536.0f), 0, 65536);
  s8 = imax(2048 - ((hq * 4915) >> 10), 819 + ((iq * 560) >> 16));
  P = clampi(PFMath::ifloor(pens + 0.5f), 1, 4);
  const int om = 9728 - ((iq * 7000) >> 16);
  const int ze = 256 - ((iq * 140) >> 16);
  KP = (om * om) / 14400;
  KD = (ze * om) / 60;
  const int f8 = clampi(((2048 - s8) * 256) / 1229, 0, 256);
  vdraw = ((3584 + 18 * f8) * 256) / 120;
  if (!ready) begin();
  if (stage < 3) {
    runAhead();
    return;
  }
  acc += (int)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= TICK_US && steps < MAX_STEPS) {
    acc -= TICK_US;
    tick();
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

// ---- the picture ----------------------------------------------------------------------

static int CR = 0, CG = 0, CB = 0;

// the colour of the paper at one LED
static void baseColor(int x, int y) {
  const int row = ((y + scroll) & 127) * 64;
  const int b = paper[row + x];
  if (b == 0) {
    CR = PAPER[0];
    CG = PAPER[1];
    CB = PAPER[2];
    return;
  }
  const int k = (((b >> 4) * 16 + (b & 15)) * 16 + (wetb[row + x] >> 4)) * 3;
  const int g = (GLINT[(((x * 2 + y * 3) * 32 - gl) >> 5) & 511] * GAIN[y]) >> 8;
  CR = imin(255, (INK[k] * g) >> 8);
  CG = imin(255, (INK[k + 1] * g) >> 8);
  CB = imin(255, (INK[k + 2] * g) >> 8);
}

static inline void put(int x, int y, int r, int g, int b) {
  if (x >= 0 && x < W && y >= 0 && y < H) PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
}

static void drawMachine() {
  const int tx = (px + 32768) >> 16;
  const int ty = py >> 16;
  const int pn = carried;
  // the faint trail of a lifted pen
  if (!down && mode == M_TRAVEL && pn >= 0) {
    for (int i = 1; i <= 6; i++) {
      const int hxx = (HIX[(hi - i) & 7] + 32768) >> 16;
      const int hyy = HIY[(hi - i) & 7] >> 16;
      if (hxx < 0 || hxx >= W || hyy < 0 || hyy >= H) continue;
      baseColor(hxx, hyy);
      const int a = 70 - i * 10;
      put(hxx, hyy, imin(255, CR + ((DRY[pn * 3] * a) >> 8)), imin(255, CG + ((DRY[pn * 3 + 1] * a) >> 8)), imin(255, CB + ((DRY[pn * 3 + 2] * a) >> 8)));
    }
  }
  // the halo of a pen that is down
  if (down && pn >= 0) {
    const int px8 = px >> 8, py8 = py >> 8;
    for (int yy = ty - 3; yy <= ty + 3; yy++)
      for (int xx = tx - 3; xx <= tx + 3; xx++) {
        if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
        const int dx = xx * 256 + 128 - px8;
        const int dy = yy * 256 + 128 - py8;
        const int g = 256 - ((dx * dx + dy * dy) >> 11);
        if (g <= 0) continue;
        baseColor(xx, yy);
        put(xx, yy, imin(255, CR + ((WETC[pn * 3] * g * 60) >> 16)), imin(255, CG + ((WETC[pn * 3 + 1] * g * 60) >> 16)), imin(255, CB + ((WETC[pn * 3 + 2] * g * 60) >> 16)));
      }
  }
  // the gantry bar, with the pen rack at its right end
  for (int r = 0; r < 4; r++) {
    const int y = ty - 9 + r;
    if (y < 0 || y >= H) continue;
    for (int x = 0; x < W; x++) {
      if (x >= 44) put(x, y, (BAR[r][0] * 5) >> 3, (BAR[r][1] * 5) >> 3, (BAR[r][2] * 5) >> 3);
      else put(x, y, BAR[r][0], BAR[r][1], BAR[r][2]);
    }
  }
  for (int k = 0; k < 4; k++) {
    const int sx = slotX(k);
    for (int r = 0; r < 2; r++)
      for (int c = -1; c <= 1; c++) {
        if (carried == k) {
          put(sx + c, ty - 8 + r, 26, 30, 40);
        } else {
          const int s = k < P ? 256 : 70;
          put(sx + c, ty - 8 + r, (WETC[k * 3] * s) >> 8, (WETC[k * 3 + 1] * s) >> 8, (WETC[k * 3 + 2] * s) >> 8);
        }
      }
  }
  // the carriage and the pen
  for (int r = 0; r < 7; r++)
    for (int c = -3; c <= 3; c++) {
      if (r == 0) put(tx + c, ty - 10, 120, 134, 154);
      else put(tx + c, ty - 10 + r, 46, 54, 70);
    }
  if (pn >= 0) {
    for (int r = 0; r < 2; r++)
      for (int c = -1; c <= 1; c++) put(tx + c, ty - 8 + r, WETC[pn * 3], WETC[pn * 3 + 1], WETC[pn * 3 + 2]);
    const int top = down ? ty - 3 : ty - 4;
    const int bot = down ? ty - 1 : ty - 2;
    for (int y = top; y <= bot; y++)
      for (int c = -1; c <= 0; c++) put(tx + c, y, DRY[pn * 3] + ((255 - DRY[pn * 3]) >> 1), DRY[pn * 3 + 1] + ((255 - DRY[pn * 3 + 1]) >> 1), DRY[pn * 3 + 2] + ((255 - DRY[pn * 3 + 2]) >> 1));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  const int sc = scroll;
  for (int y = 0; y < FRAME_H; y++) {
    const int row = ((y + sc) & 127) * 64;
    const int g = GAIN[y];
    for (int x = 0; x < FRAME_W; x++) {
      const int b = paper[row + x];
      if (b == 0) {
        PFCanvas::setPixel(x, y, PAPER[0], PAPER[1], PAPER[2]);
        continue;
      }
      const int k = (((b >> 4) * 16 + (b & 15)) * 16 + (wetb[row + x] >> 4)) * 3;
      const int f = (GLINT[(((x * 2 + y * 3) * 32 - gl) >> 5) & 511] * g) >> 8;
      PFCanvas::setPixel(x, y, (uint8_t)imin(255, (INK[k] * f) >> 8), (uint8_t)imin(255, (INK[k + 1] * f) >> 8), (uint8_t)imin(255, (INK[k + 2] * f) >> 8));
    }
  }
  if (stage >= 3) drawMachine();
  PFCanvas::present();
}
}  // namespace PenPlotter
