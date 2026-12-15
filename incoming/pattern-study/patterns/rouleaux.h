// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Rouleaux
// Author:  patternflow-lab
// Lineage: Rouleaux, red cells stacked like coins, and their link to fibrinogen and the sedimentation rate (Robin Fahraeus, 1920s, from memory); the counter-rotating rheoscope whose still middle layer lets one watch cells aggregate and break under shear (Holger Schmid-Schonbein and Roe Wells, around 1969, from memory); Jeffery's tumbling of a rigid body in shear (G. B. Jeffery, 1922, from memory); the cell model, the docking rules and the drawing original, pattern round 336
// Twin:    incoming/pattern-study/patterns/rouleaux.js (the JavaScript is the source of truth)
//
// The device's copy of Rouleaux, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// The cells are a simulation in steps of 20 ms, about one a frame. A step
// labels the clumps and rolls again only when a bond or a cell has come or
// gone, kicks and moves each of up to 150 cells, relaxes each bond once, and
// finds overlaps through a grid of 7 by 15 bins, each pair once, so a cell
// meets about ten others, not 149. Square roots are a table read and one
// Newton step with one division. The first update lays the rolls out from the
// knobs and runs 150 steps, 3 s, so the opening shows them; that one frame
// takes about 0.17 s on the board by the study's ratio at the opening and up
// to about half a second at the knobs' extremes, once. The drawing stamps each cell into a
// density buffer: a flat disc row by row over its own width, a coin over its
// own box with each row stopped at the far side of the outline, at about a
// dozen integer operations and two table reads a LED. Then every LED is read
// once, through a 256-step colour ramp and two vignette tables, or copied
// from the plasma buffer where no cell lies. setup() builds the tables
// (square roots, the coin's width and shading, the flat cell's density, the
// colours, the vignette, the fibrinogen's exponential) and takes the 8 KB
// density buffer and the 24 KB plasma buffer from PFMem. Statics come to
// about 22 KB. The board estimate is about 7.4 ms a frame at the opening and
// 11.8 ms with every knob at its top.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Rouleaux {
const char* NAME = "Rouleaux";
const char* const KNOB_LABELS[4] = {"Fibrinogen", "Shear", "Crowd", "Branch"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NMAX = 150;
constexpr int STEP = 20000;   // us of simulation per step
constexpr int PRIME = 150;    // steps run before the first frame, 3 s
constexpr int XM = 16383;     // x wraps at 64 LED in 1/256 LED
constexpr int YMIN = -512;    // walls 2 LED outside the panel
constexpr int YMAX = 33280;
constexpr int YC = 16384;     // the still row of the shear
constexpr int R = 960;        // a cell's radius, 3.75 LED
constexpr int R2 = 921600;
constexpr int HT = 384;       // half a coin's thickness, so coins sit 3 LED apart
constexpr int LMAX = 16;      // coins in a roll
constexpr int CMAX = 40;      // cells in a joined clump
constexpr int FADE = 8;
constexpr int FLIP = 3;
constexpr int KICK = 26;      // Brownian kick, 1/256 LED a step either way
constexpr int KB = 96;        // share of a bond's error each end takes, /256
constexpr int KR = 64;        // share of a branch's error, /256
constexpr int KBEND = 80;     // share of a bend straightened, /256
constexpr int KREP = 36;      // share of an overlap each side takes, /256
constexpr int DOCKM = 384;    // how close two outlines come before they may dock
constexpr int CONE = 8192;    // cos 60 degrees, Q14
constexpr int A0 = 800;       // a seam's chance to break per step at rest, Q24, before fibrinogen
constexpr int A1 = 400;       // the shear part, per coin, Q24 per unit of (G20^2 >> 12) / 1024

// knobs, opening where the Lab opens them
float fibrinogen = 0.0f;
float shear = 2.0f;
float crowd = 0.0f;
float branch = 0.06f;

// cosine and sine of a cell's tilt, 64 steps from flat to edge-on, Q8
const int16_t CT[65] = {256,256,256,255,255,254,253,252,251,250,248,247,245,243,241,239,237,234,231,229,226,223,220,216,213,209,206,202,198,194,190,185,181,177,172,167,162,157,152,147,142,137,132,126,121,115,109,104,98,92,86,80,74,68,62,56,50,44,38,31,25,19,13,6,0};
const int16_t ST[65] = {0,6,13,19,25,31,38,44,50,56,62,68,74,80,86,92,98,104,109,115,121,126,132,137,142,147,152,157,162,167,172,177,181,185,190,194,198,202,206,209,213,216,220,223,226,229,231,234,237,239,241,243,245,247,248,250,251,252,253,254,255,255,256,256,256};

// the chance, Q16, that a roll laid out at the start goes on by one more coin:
// by fibrinogen in eighths of its range, then the share shear leaves, by eighths of its range
const int32_t QF[9] = {0, 6554, 22938, 39322, 52429, 56361, 58982, 60293, 60948};
const int32_t QS[9] = {65536, 64881, 63570, 60948, 58327, 52429, 45875, 39322, 35389};

int16_t SQS[256];
uint16_t SQT[1024];
int16_t WQ[256];
int16_t FACE[256];
uint8_t PAL[256 * 3];
int16_t VX[FRAME_W];
int16_t VY[FRAME_H];
int16_t EXPG[513];
int16_t EDG[512];
int16_t W30[256];
int16_t LIMD[256];
uint8_t* od = nullptr;  // density, 64 x 128, from PFMem
uint8_t* bg = nullptr;  // the plasma alone, 64 x 128 x 3, from PFMem

bool primed = false;
bool dirty = true;
int acc = 0;
int nCells = 100, g20 = 0, pff = 0, prim = 0, gfib = 1024, q0 = 0, spr = 64, pb = 0;
int32_t px[NMAX], py[NMAX], vx[NMAX], vy[NMAX], ox[NMAX], oy[NMAX], ldx[NMAX], ldy[NMAX];
int16_t f0[NMAX], f1[NMAX], rim[NMAX];
int32_t phi[NMAX], ax[NMAX], ay[NMAX], vis[NMAX], shade[NMAX];
uint8_t live[NMAX], touched[NMAX];
int16_t cl[NMAX], clN[NMAX], sk[NMAX], sOrder[NMAX], sStart[NMAX], sLen[NMAX], cStart[NMAX];
int ns = 0, nClumps = 0;
int32_t rxs[NMAX], rys[NMAX];
int16_t head[105], nxt[NMAX], queue[NMAX];

inline uint32_t rnd32() { return esp_random(); }

inline int isqrt(int v) {
  if (v <= 0) return 0;
  int s;
  if (v < 65536) {
    s = SQS[v >> 8];
    if (s == 0) s = 1;
  } else if (v < 67108864) {
    s = SQT[v >> 16];
  } else {
    s = 8191;
    for (int k = 0; k < 5; k++) s = (s + v / s) >> 1;
  }
  return (s + v / s) >> 1;
}

inline int wd(int d) { return ((d + 8192) & XM) - 8192; }
inline int cl16(int v) { return v < -16383 ? -16383 : v > 16383 ? 16383 : v; }

// a cell's half extent along its axis: its radius when flat, a coin's half thickness edge-on
inline int cext(int i) { return (HT * ST[phi[i]] + R * CT[phi[i]]) >> 8; }

void spawn(int i, int v) {
  const uint32_t r = rnd32();
  const uint32_t r2 = rnd32();
  px[i] = (int)(r & XM);
  py[i] = YMIN + (int)(((r >> 16) * (uint32_t)(YMAX - YMIN)) >> 16);
  vx[i] = 0;
  vy[i] = 0;
  ldx[i] = 0;
  ldy[i] = 0;
  f0[i] = -1;
  f1[i] = -1;
  rim[i] = -1;
  phi[i] = 0;
  ax[i] = 16384;
  ay[i] = 0;
  shade[i] = 216 + (int)(r2 >> 26);
  vis[i] = v;
  live[i] = 1;
  dirty = true;
}

inline void unFace(int i, int j) {
  dirty = true;
  if (f0[i] == j) f0[i] = -1;
  else if (f1[i] == j) f1[i] = -1;
  if (f0[j] == i) f0[j] = -1;
  else if (f1[j] == i) f1[j] = -1;
}
inline void unRim(int s) {
  dirty = true;
  const int b = rim[s];
  rim[s] = -1;
  if (f0[b] == s) f0[b] = -1;
  else if (f1[b] == s) f1[b] = -1;
}
inline void unSlot(int i, int j) {
  if (rim[j] == i) unRim(j);
  else unFace(i, j);
}
inline void freeAll(int i) {
  if (f0[i] >= 0) unSlot(i, f0[i]);
  if (f1[i] >= 0) unSlot(i, f1[i]);
  if (rim[i] >= 0) unRim(i);
}
// a coin that has lost its last face bond is no longer in a roll and lets its branch go
void release() {
  bool changed = true;
  while (changed) {
    changed = false;
    for (int i = 0; i < NMAX; i++)
      if (rim[i] >= 0 && f0[i] < 0 && f1[i] < 0) {
        unRim(i);
        changed = true;
      }
  }
}

// the face-bonded neighbour in slot k, not a branch's rim bond
inline int ffNb(int i, int k) {
  const int j = k ? f1[i] : f0[i];
  return j >= 0 && rim[j] != i ? j : -1;
}

// clumps (all bonds) and rolls (face bonds only)
void label() {
  for (int i = 0; i < NMAX; i++) {
    cl[i] = -1;
    sk[i] = -1;
    touched[i] = 0;
  }
  int nc = 0, qt = 0;
  for (int i = 0; i < NMAX; i++) {
    if (!live[i] || cl[i] >= 0) continue;
    const int q0 = qt;
    int qh = qt;
    queue[qt++] = (int16_t)i;
    cl[i] = (int16_t)nc;
    cStart[nc] = (int16_t)q0;
    while (qh < qt) {
      const int c = queue[qh++];
      const int nb0 = f0[c], nb1 = f1[c], nb2 = rim[c];
      if (nb0 >= 0 && cl[nb0] < 0) {
        cl[nb0] = (int16_t)nc;
        queue[qt++] = (int16_t)nb0;
      }
      if (nb1 >= 0 && cl[nb1] < 0) {
        cl[nb1] = (int16_t)nc;
        queue[qt++] = (int16_t)nb1;
      }
      if (nb2 >= 0 && cl[nb2] < 0) {
        cl[nb2] = (int16_t)nc;
        queue[qt++] = (int16_t)nb2;
      }
    }
    clN[nc++] = (int16_t)(qt - q0);
  }
  nClumps = nc;
  int n = 0, pos = 0;
  for (int i = 0; i < NMAX; i++) {
    if (!live[i] || sk[i] >= 0) continue;
    if (ffNb(i, 0) >= 0 && ffNb(i, 1) >= 0) continue;
    sStart[n] = (int16_t)pos;
    int prev = -1, cur = i, len = 0;
    while (cur >= 0 && len < NMAX) {
      sk[cur] = (int16_t)n;
      sOrder[pos++] = (int16_t)cur;
      len++;
      const int a = ffNb(cur, 0);
      const int b = ffNb(cur, 1);
      const int nx = a >= 0 && a != prev ? a : b >= 0 && b != prev ? b : -1;
      prev = cur;
      cur = nx;
    }
    sLen[n++] = (int16_t)len;
  }
  ns = n;
}

inline int flowAt(int y) { return ((y - YC) * g20 + 524288) >> 20; }

// how far a cell's outline reaches towards unit direction (ux, uy), Q14: its radius,
// less the share of the coin's thinness that the direction's squared cosine takes
inline int radius(int i, int ux, int uy) {
  const int c = cext(i);
  if (c >= R) return R;
  const int dt = (ux * ax[i] + uy * ay[i]) >> 14;
  return R - (((R - c) * ((dt * dt) >> 20)) >> 8);
}

// may cell i offer a face towards unit direction (ux, uy)?
inline bool canFace(int i, int ux, int uy) {
  const bool a = f0[i] >= 0, b = f1[i] >= 0;
  if (!a && !b) return true;
  if (a && b) return false;
  return ((ux * ax[i] + uy * ay[i]) >> 14) > CONE;
}
// may coin j take a branch on its side: a coin inside a roll, with no branch on it or next to it
inline bool hostOK(int j) {
  const int a = ffNb(j, 0), c = ffNb(j, 1);
  return a >= 0 && c >= 0 && rim[j] < 0 && rim[a] < 0 && rim[c] < 0;
}
// may a face dock on cell j's rim from direction (ux, uy)?
inline bool rimOK(int j, int ux, int uy) {
  if (!hostOK(j) || phi[j] < 48) return false;
  const int d = (ux * ax[j] + uy * ay[j]) >> 14;
  return d > -8192 && d < 8192;
}

void tryDock(int i, int j, int ux, int uy) {
  if (i >= nCells || j >= nCells || vis[i] < 256 || vis[j] < 256) return;
  const int ci = cl[i], cj = cl[j];
  if (ci == cj || touched[ci] || touched[cj]) return;
  if (clN[ci] + clN[cj] > CMAX) return;
  const bool fi = canFace(i, ux, uy);
  const bool fj = canFace(j, -ux, -uy);
  if (fi && fj) {
    if (pff > 0 && sLen[sk[i]] + sLen[sk[j]] <= LMAX && (int)(rnd32() >> 16) < pff) {
      if (f0[i] < 0 && f1[i] < 0) {
        ax[i] = -ux;
        ay[i] = -uy;
      }
      if (f0[j] < 0 && f1[j] < 0) {
        ax[j] = ux;
        ay[j] = uy;
      }
      if (f0[i] < 0) f0[i] = (int16_t)j;
      else f1[i] = (int16_t)j;
      if (f0[j] < 0) f0[j] = (int16_t)i;
      else f1[j] = (int16_t)i;
      dirty = true;
      touched[ci] = 1;
      touched[cj] = 1;
    }
    return;
  }
  if (prim <= 0) return;
  // a branch is a roll's free end meeting another roll's side
  int b = -1, s = -1;
  if (fi && (f0[i] >= 0 || f1[i] >= 0) && rimOK(j, ux, uy)) {
    b = i;
    s = j;
  } else if (fj && (f0[j] >= 0 || f1[j] >= 0) && rimOK(i, ux, uy)) {
    b = j;
    s = i;
  }
  if (b < 0) return;
  if ((int)(rnd32() >> 16) < prim) {
    if (f0[b] < 0) f0[b] = (int16_t)s;
    else f1[b] = (int16_t)s;
    rim[s] = (int16_t)b;
    dirty = true;
    touched[ci] = 1;
    touched[cj] = 1;
  }
}

inline void faceCon(int i, int j) {
  const int dx = cl16(wd(px[j] - px[i]));
  const int dy = cl16(py[j] - py[i]);
  const int d = isqrt(dx * dx + dy * dy);
  if (d == 0) return;
  const int corr = ((d - cext(i) - cext(j)) * KB) >> 8;
  const int mx = (dx * corr) / d;
  const int my = (dy * corr) / d;
  px[i] += mx;
  py[i] += my;
  px[j] -= mx;
  py[j] -= my;
}
// a branch coin b held square to the rim of coin s
inline void rimCon(int b, int s) {
  const int nx = -ay[s], ny = ax[s];
  const int dx = cl16(wd(px[b] - px[s]));
  const int dy = cl16(py[b] - py[s]);
  const int L = R + cext(b);
  int tx = (nx * L) >> 14, ty = (ny * L) >> 14;
  if (dx * nx + dy * ny < 0) {
    tx = -tx;
    ty = -ty;
  }
  const int ex = cl16(wd(px[s] + tx - px[b]));
  const int ey = cl16(py[s] + ty - py[b]);
  const int mx = (ex * KR) >> 8, my = (ey * KR) >> 8;
  px[b] += mx;
  py[b] += my;
  px[s] -= mx;
  py[s] -= my;
}
// straighten the bend at i between its two face neighbours, across the line only
inline void bendCon(int i) {
  const int a = f0[i], c = f1[i];
  const int dax = cl16(wd(px[a] - px[i])), day = cl16(py[a] - py[i]);
  const int dcx = cl16(wd(px[c] - px[i])), dcy = cl16(py[c] - py[i]);
  const int tx = dcx - dax, ty = dcy - day;
  const int tl = isqrt(tx * tx + ty * ty);
  if (tl == 0) return;
  const int ux = (tx * 16384) / tl, uy = (ty * 16384) / tl;
  int ex = (dax + dcx) >> 1, ey = (day + dcy) >> 1;
  const int s = (ex * ux + ey * uy) >> 14;
  ex -= (ux * s) >> 14;
  ey -= (uy * s) >> 14;
  const int hx = (ex * KBEND) / 512, hy = (ey * KBEND) / 512;
  px[i] += 2 * hx;
  py[i] += 2 * hy;
  px[a] -= hx;
  py[a] -= hy;
  px[c] -= hx;
  py[c] -= hy;
}

inline bool bonded(int i, int j) { return f0[i] == j || f1[i] == j || rim[i] == j || rim[j] == i; }

// two cells near each other: push their overlap apart (into rxs, rys) and let them try to dock
void pair(int i, int j) {
  int dx = wd(px[j] - px[i]);
  const int dy = py[j] - py[i];
  if (dx > 2240 || dx < -2240 || dy > 2240 || dy < -2240) return;
  const int dd = dx * dx + dy * dy;
  if (dd >= 5017600 || bonded(i, j)) return;
  int d = isqrt(dd);
  if (d == 0) {
    d = 1;
    dx = 1;
  }
  const int ux = (dx * 16384) / d, uy = (dy * 16384) / d;
  const int rs = radius(i, ux, uy) + radius(j, ux, uy);
  if (d < rs) {
    const int v = vis[i] < vis[j] ? vis[i] : vis[j];
    const int push = ((rs - d) * KREP * v) >> 16;
    const int mx = (ux * push) >> 14, my = (uy * push) >> 14;
    rxs[i] -= mx;
    rys[i] -= my;
    rxs[j] += mx;
    rys[j] += my;
  }
  if (d < rs + DOCKM) tryDock(i, j, ux, uy);
}

void step() {
  const int N = nCells;

  // the crowd: cells fade in at random places or fade out where they are
  for (int i = 0; i < NMAX; i++) {
    const bool act = i < N;
    if (act && !live[i]) spawn(i, 0);
    if (!live[i]) continue;
    if (act) {
      if (vis[i] < 256) vis[i] = vis[i] + FADE > 256 ? 256 : vis[i] + FADE;
    } else {
      if (f0[i] >= 0 || f1[i] >= 0 || rim[i] >= 0) freeAll(i);
      vis[i] -= FADE;
      if (vis[i] <= 0) {
        vis[i] = 0;
        live[i] = 0;
        dirty = true;
      }
    }
  }
  release();
  // clumps and rolls are labelled again only when a bond or a cell has come or gone
  if (dirty) {
    dirty = false;
    label();
  }

  // Brownian kicks, a fifth of a second of memory
  for (int i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    const uint32_t r = rnd32();
    vx[i] += (((int)(r & 65535) - 32768) * KICK + 32768) >> 16;
    vx[i] -= vx[i] < 0 ? -((-vx[i]) >> 3) : vx[i] >> 3;
    vy[i] += (((int)(r >> 16) - 32768) * KICK + 32768) >> 16;
    vy[i] -= vy[i] < 0 ? -((-vy[i]) >> 3) : vy[i] >> 3;
    ox[i] = px[i];
    oy[i] = py[i];
  }
  // a clump moves with the flow at its middle; a lone roll turns as Jeffery's body does,
  // a branched clump as a ball does, at half the shear rate
  for (int k = 0; k < nClumps; k++) {
    const int c0 = cStart[k];
    const int len = clN[k];
    const int first = queue[c0];
    if (len == 1) {
      px[first] += vx[first] + flowAt(py[first]);
      py[first] += vy[first];
      continue;
    }
    int sx = 0, sy = 0;
    for (int m = 0; m < len; m++) {
      const int c = queue[c0 + m];
      sx += wd(px[c] - px[first]);
      sy += py[c] - py[first];
    }
    const int cx = sx / len, cy = sy / len;
    const int flow = flowAt(py[first] + cy);
    int w = 0;
    if (g20 > 0) {
      const int sk_ = sk[first];
      int frac = 8192;
      if (sLen[sk_] == len) {
        const int e0 = sOrder[sStart[sk_]], e1 = sOrder[sStart[sk_] + len - 1];
        const int dx = cl16(wd(px[e1] - px[e0])), dy = cl16(py[e1] - py[e0]);
        const int d = isqrt(dx * dx + dy * dy);
        if (d > 0) {
          const int ux = (dx * 16384) / d, uy = (dy * 16384) / d;
          const int L = len * 768;
          int cl_ = ux, sl = uy, r2;
          if (L >= 2 * R) {
            r2 = ((L * L) >> 8) / ((4 * R2) >> 16);
          } else {
            cl_ = -uy;
            sl = ux;
            r2 = ((4 * R2) >> 8) / ((L * L) >> 16);
          }
          const int s2 = (sl * sl) >> 14, c2 = (cl_ * cl_) >> 14;
          frac = (r2 * s2 + 256 * c2) / (r2 + 256);
        }
      }
      w = -((g20 * frac) >> 14);
    }
    for (int m = 0; m < len; m++) {
      const int c = queue[c0 + m];
      const int rx = wd(px[c] - px[first]) - cx, ry = py[c] - py[first] - cy;
      px[c] += vx[c] + flow + ((-ry * w + 524288) >> 20);
      py[c] += vy[c] + ((rx * w + 524288) >> 20);
    }
  }

  // bonds, branches and bends, relaxed once
  for (int i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    const int a = f0[i], c = f1[i];
    if (a >= 0) {
      if (rim[a] == i) rimCon(i, a);
      else if (i < a) faceCon(i, a);
    }
    if (c >= 0) {
      if (rim[c] == i) rimCon(i, c);
      else if (i < c) faceCon(i, c);
    }
    if (a >= 0 && c >= 0) bendCon(i);
  }

  // overlaps and docking, through a grid of 7 by 15 bins of about 9 LED
  for (int b = 0; b < 105; b++) head[b] = -1;
  for (int i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    px[i] &= XM;
    if (py[i] < YMIN) py[i] = YMIN;
    else if (py[i] > YMAX) py[i] = YMAX;
    const int b = (((py[i] - YMIN) * 7) >> 14) * 7 + ((px[i] * 7) >> 14);
    nxt[i] = head[b];
    head[b] = (int16_t)i;
    rxs[i] = 0;
    rys[i] = 0;
  }
  // each pair once: the rest of a cell's own bin, then the bins right, below left, below and below right
  for (int by = 0; by < 15; by++)
    for (int bx = 0; bx < 7; bx++) {
      const int b = by * 7 + bx;
      const int right = by * 7 + (bx + 1) % 7;
      const int down = by < 14 ? (by + 1) * 7 : -1;
      for (int i = head[b]; i >= 0; i = nxt[i]) {
        for (int j = nxt[i]; j >= 0; j = nxt[j]) pair(i, j);
        for (int j = head[right]; j >= 0; j = nxt[j]) pair(i, j);
        if (down < 0) continue;
        for (int j = head[down + (bx + 6) % 7]; j >= 0; j = nxt[j]) pair(i, j);
        for (int j = head[down + bx]; j >= 0; j = nxt[j]) pair(i, j);
        for (int j = head[down + (bx + 1) % 7]; j >= 0; j = nxt[j]) pair(i, j);
      }
    }
  for (int i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    px[i] = (px[i] + rxs[i]) & XM;
    py[i] += rys[i];
    if (py[i] < YMIN) {
      py[i] = YMIN;
      if (vy[i] < 0) vy[i] = 0;
    } else if (py[i] > YMAX) {
      py[i] = YMAX;
      if (vy[i] > 0) vy[i] = 0;
    }
    ldx[i] = wd(px[i] - ox[i]);
    ldy[i] = py[i] - oy[i];
  }

  // seams break at random: shear squared times length speeds it, fibrinogen slows it
  const int perCoin = (A1 * ((g20 * g20) >> 12)) >> 10;
  const int gf = gfib;
  for (int k = 0; k < ns; k++) {
    const int len = sLen[k];
    if (len < 2) continue;
    int p = ((((A0 + perCoin * len) >> 4) * gf) >> 6) * (len - 1);
    if (p > 4194304) p = 4194304;
    if ((int)(rnd32() >> 8) >= p) continue;
    // half the breaks peel an end coin, half fall anywhere
    const uint32_t r2 = rnd32();
    const int seam = (r2 >> 31) ? (((r2 >> 30) & 1) ? len - 2 : 0) : (int)(((r2 & 65535u) * (uint32_t)(len - 1)) >> 16);
    const int a = sOrder[sStart[k] + seam], b = sOrder[sStart[k] + seam + 1];
    if ((f0[a] == b || f1[a] == b) && rim[a] != b && rim[b] != a) unFace(a, b);
  }
  int pr = (((A0 + perCoin * 8) >> 4) * gf) >> 5;
  if (pr > 4194304) pr = 4194304;
  for (int s = 0; s < NMAX; s++) {
    if (rim[s] < 0) continue;
    if ((int)(rnd32() >> 8) < pr) unRim(s);
  }
  release();

  // tilt and axis
  for (int i = 0; i < NMAX; i++) {
    if (!live[i]) continue;
    const int a = f0[i], c = f1[i];
    if (a >= 0 || c >= 0) {
      phi[i] = phi[i] + FLIP > 64 ? 64 : phi[i] + FLIP;
      int dx, dy;
      if (a >= 0 && c >= 0) {
        dx = wd(px[c] - px[a]);
        dy = py[c] - py[a];
      } else {
        const int p = a >= 0 ? a : c;
        dx = wd(px[i] - px[p]);
        dy = py[i] - py[p];
      }
      dx = cl16(dx);
      dy = cl16(dy);
      const int d = isqrt(dx * dx + dy * dy);
      if (d > 0) {
        ax[i] = (dx * 16384) / d;
        ay[i] = (dy * 16384) / d;
      }
    } else {
      phi[i] = phi[i] - FLIP < 0 ? 0 : phi[i] - FLIP;
    }
  }
}

void knobs() {
  const float f = fibrinogen < -1.0f ? -1.0f : fibrinogen > 1.0f ? 1.0f : fibrinogen;
  const float s = shear < 0.0f ? 0.0f : shear > 4.0f ? 4.0f : shear;
  const float c = crowd < -1.0f ? -1.0f : crowd > 1.0f ? 1.0f : crowd;
  const float b = branch < 0.0f ? 0.0f : branch > 1.0f ? 1.0f : branch;
  const int fib8 = PFMath::ifloor(f * 256.0f + 0.5f);
  const int sh8 = PFMath::ifloor(s * 64.0f + 0.5f);
  const int cr8 = PFMath::ifloor(c * 256.0f + 0.5f);
  const int br8 = PFMath::ifloor(b * 256.0f + 0.5f);
  nCells = 100 + ((cr8 * 50) >> 8);
  g20 = (sh8 * 8828 + sh8 * sh8 * 89) >> 10;
  const int a = fib8 + 256;
  // two cells in contact dock less often the faster the flow carries them past each other
  const int s4 = (g20 * g20) >> 12;
  pff = ((((a * a) >> 8) * a) >> 5) * 3072 / (3072 + s4);
  prim = (pff * br8 * br8) >> 16;
  gfib = EXPG[a];
  // how the field is laid out at the start, near where the docking and breaking settle it
  const int ia = a >> 6, ib = sh8 >> 5;
  const int qa = ia >= 8 ? QF[8] : QF[ia] + (((QF[ia + 1] - QF[ia]) * (a & 63)) >> 6);
  const int qb = ib >= 8 ? QS[8] : QS[ib] + (((QS[ib + 1] - QS[ib]) * (sh8 & 31)) >> 5);
  q0 = ((qa >> 2) * (qb >> 2)) >> 12;
  spr = sh8 >= 128 ? 44 : 64 - ((sh8 * 20) >> 7);
  pb = (br8 * br8 * 160) >> 8;
}

// the field at the start: rolls with lengths drawn from a geometric law, laid at random
// places where they do not land on cells already down, lying along the flow as far as shear
// turns them; with Branch up, some start square on the side of a coin already down
void seed() {
  const int n = nCells;
  int i = 0, nc = 0;
  while (i < n) {
    int len = 1;
    while (len < LMAX && i + len < n && (int)(rnd32() >> 16) < q0) len++;
    int cx = 0, cy = 0, ux = 16384, uy = 0, host = -1;
    if (len > 1 && pb > 0 && (int)(rnd32() >> 16) < pb) {
      const uint32_t r = rnd32();
      const int j = (int)(((r & 65535u) * (uint32_t)i) >> 16);
      if (hostOK(j) && clN[cl[j]] + len <= CMAX) {
        host = j;
        ux = (r >> 31) ? ay[j] : -ay[j];
        uy = (r >> 31) ? -ax[j] : ax[j];
        const int o = R + HT + (len - 1) * 384;
        cx = (px[j] + ((ux * o) >> 14)) & XM;
        cy = py[j] + ((uy * o) >> 14);
      }
    }
    if (host < 0)
      for (int t = 0; t < 8; t++) {
        const uint32_t r = rnd32();
        cx = (int)(r & XM);
        cy = (int)(r >> 17);
        ux = 16384;
        uy = 0;
        if (len > 1) {
          const int th = (((((int)(rnd32() & 255)) - 128) * spr) >> 7) & 127;
          ux = th < 64 ? CT[th] * 64 : -ST[th - 64] * 64;
          uy = th < 64 ? ST[th] * 64 : CT[th - 64] * 64;
        }
        bool hit = false;
        for (int m = 0; m < len && !hit; m++) {
          const int o = m * 768 - (len - 1) * 384;
          const int x = (cx + ((ux * o) >> 14)) & XM, y = cy + ((uy * o) >> 14);
          for (int j = 0; j < i; j++) {
            const int dx = wd(px[j] - x), dy = py[j] - y;
            if (dx < 1400 && dx > -1400 && dy < 1400 && dy > -1400) {
              hit = true;
              break;
            }
          }
        }
        if (!hit) break;
      }
    const int id = host >= 0 ? cl[host] : nc++;
    if (host < 0) clN[id] = 0;
    clN[id] = (int16_t)(clN[id] + len);
    for (int m = 0; m < len; m++) {
      const int c = i + m;
      const int o = m * 768 - (len - 1) * 384;
      px[c] = (cx + ((ux * o) >> 14)) & XM;
      py[c] = cy + ((uy * o) >> 14);
      vx[c] = 0;
      vy[c] = 0;
      ldx[c] = 0;
      ldy[c] = 0;
      f0[c] = (int16_t)(m > 0 ? c - 1 : host);
      f1[c] = (int16_t)(m < len - 1 ? c + 1 : -1);
      rim[c] = -1;
      phi[c] = len > 1 || host >= 0 ? 64 : 0;
      ax[c] = ux;
      ay[c] = uy;
      shade[c] = 216 + (int)(rnd32() >> 26);
      vis[c] = 256;
      live[c] = 1;
      cl[c] = (int16_t)id;
    }
    if (host >= 0) rim[host] = (int16_t)i;
    i += len;
  }
  dirty = true;
}

void reset() {
  primed = false;
  dirty = true;
  acc = 0;
  for (int i = 0; i < NMAX; i++) {
    px[i] = py[i] = vx[i] = vy[i] = ox[i] = oy[i] = ldx[i] = ldy[i] = 0;
    f0[i] = f1[i] = rim[i] = -1;
    phi[i] = 0;
    ax[i] = 16384;
    ay[i] = 0;
    vis[i] = 0;
    shade[i] = 0;
    live[i] = 0;
  }
  ns = 0;
  nClumps = 0;
}

void setup() {
  int r = 0;
  for (int k = 0; k < 256; k++) {
    while ((r + 1) * (r + 1) <= k * 256) r++;
    SQS[k] = (int16_t)r;
  }
  r = 0;
  for (int k = 0; k < 1024; k++) {
    while ((r + 1) * (r + 1) <= k * 65536) r++;
    SQT[k] = (uint16_t)r;
  }
  for (int k = 0; k < 256; k++) WQ[k] = (int16_t)(k >= 225 ? 0 : isqrt(((225 - k) * 65536) / 225));
  for (int k = 0; k < 256; k++) {
    const int rho = isqrt((k * 65536) / 225);  // Q8, 256 at the rim
    int t = ((rho - 40) * 256) / 150;
    t = t < 0 ? 0 : t > 256 ? 256 : t;
    const int s = (t * t * (768 - 2 * t)) >> 16;
    int v = 30 + ((84 * s) >> 8);
    if (rho > 200) v += ((rho - 200) * 16) >> 6;
    FACE[k] = (int16_t)v;
  }
  {
    static const int AT[6] = {0, 30, 75, 120, 180, 255};
    static const int K[6][3] = {{166, 134, 70}, {150, 86, 74}, {128, 42, 46}, {100, 18, 30}, {68, 6, 18}, {40, 2, 10}};
    for (int o = 0; o < 256; o++) {
      int a = 0;
      while (a < 4 && o >= AT[a + 1]) a++;
      const int u = ((o - AT[a]) * 256) / (AT[a + 1] - AT[a]);
      for (int c = 0; c < 3; c++) PAL[o * 3 + c] = (uint8_t)(K[a][c] + (((K[a + 1][c] - K[a][c]) * u) >> 8));
    }
  }
  for (int x = 0; x < FRAME_W; x++) {
    const int u = (2 * x + 1 - FRAME_W) * 4;
    VX[x] = (int16_t)(256 - ((((u * u) >> 8) * 34) >> 8));
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int u = (2 * y + 1 - FRAME_H) * 2;
    VY[y] = (int16_t)(256 - ((((u * u) >> 8) * 44) >> 8));
  }
  for (int a = 0; a < 512; a++) {
    int t = (a * 43690) >> 16;  // 43690 = 2^24 / HT
    t = t > 256 ? 256 : t;
    EDG[a] = (int16_t)(70 + ((((t * t * (768 - 2 * t)) >> 16) * 110) >> 8));
  }
  for (int k = 0; k < 256; k++) {
    W30[k] = (int16_t)((30 * WQ[k]) >> 8);
    LIMD[k] = (int16_t)((R * WQ[k]) >> 8);
  }
  EXPG[0] = 16384;
  for (int t = 1; t < 513; t++) EXPG[t] = (int16_t)((EXPG[t - 1] * 64830 + 32768) >> 16);

  od = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  bg = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  if (bg)
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) {
        const int v = VX[x] * VY[y];
        for (int c = 0; c < 3; c++) bg[(y * FRAME_W + x) * 3 + c] = (uint8_t)((PAL[c] * v) >> 16);
      }
  reset();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &fibrinogen, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &shear, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &crowd, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &branch, 0.0f, 1.0f, 1.0f / 48.0f);
  knobs();
  if (!primed) {
    primed = true;
    seed();
    for (int k = 0; k < PRIME; k++) step();
  }
  int us = (int)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  acc += us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

// a flat cell: a disc with a pale middle, each row only as wide as the disc there
void disc(int xd, int yd, int sv) {
  int y0 = (yd - R - 160) >> 8, y1 = (yd + R + 160) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 256 + 128 - yd;
    const int aq = dy < 0 ? -dy : dy;
    if (aq >= R + 128) continue;
    const int k = (aq * aq) >> 12;
    const int lim = LIMD[k > 255 ? 255 : k];
    int cq = R + 128 - aq;
    if (cq > 256) cq = 256;
    const int q2 = dy * dy;
    const int row = y * FRAME_W;
    const int x1 = (xd + lim + 256) >> 8;
    for (int x = (xd - lim - 256) >> 8; x <= x1; x++) {
      const int dx = x * 256 + 128 - xd;
      const int ap = dx < 0 ? -dx : dx;
      int cp = lim + 128 - ap;
      if (cp <= 0) continue;
      if (cp > 256) cp = 256;
      int kk = (dx * dx + q2) >> 12;
      if (kk > 255) kk = 255;
      const int idx = row + (x & 63);
      const int v = od[idx] + ((((FACE[kk] * ((cp * cq) >> 8)) >> 8) * sv) >> 8);
      od[idx] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

// a coin edge-on, along the axis (p) and across it (q), stepped exactly one LED at a time;
// ph is its tilt, 64 for a coin standing fully edge-on, less while it tips over
void coin(int xd, int yd, int axi, int ayi, int ph, int sv) {
  const int Cc = CT[ph], Ss = ST[ph];
  const int ext = (HT * Ss + R * Cc) >> 8;
  const int lw = (R * Cc) >> 8;
  const int invA = (R << 12) / ext;
  const int invE = (1 << 24) / ext;
  const int aax = axi < 0 ? -axi : axi, aay = ayi < 0 ? -ayi : ayi;
  const int bx = ((aax * ext + aay * R) >> 14) + 160;
  const int by = ((aay * ext + aax * R) >> 14) + 160;
  const int x0 = (xd - bx) >> 8, x1 = (xd + bx) >> 8;
  int y0 = (yd - by) >> 8, y1 = (yd + by) >> 8;
  if (y0 < 0) y0 = 0;
  if (y1 > FRAME_H - 1) y1 = FRAME_H - 1;
  const int sP = axi * 256, sQ = -ayi * 256;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 256 + 128 - yd;
    const int dx0 = x0 * 256 + 128 - xd;
    const int row = y * FRAME_W;
    int P = dx0 * axi + dy * ayi - sP;
    int Q = dy * axi - dx0 * ayi - sQ;
    // the outline is convex, so a row crosses it once: stop at the far side
    bool inside = false;
    for (int x = x0; x <= x1; x++) {
      P += sP;
      Q += sQ;
      const int q = Q >> 14;
      const int aq = q < 0 ? -q : q;
      if (aq >= R + 128) {
        if (inside) break;
        continue;
      }
      const int p = P >> 14;
      const int ap = p < 0 ? -p : p;
      const int k = (aq * aq) >> 12;
      const int kc = k > 255 ? 255 : k;
      int o, cp;
      if (ph == 64) {
        cp = HT + 128 - ap;
        if (cp <= 0) {
          if (inside) break;
          continue;
        }
        // darker towards each face, smoothly, so the seam between two coins is a soft dark line
        o = EDG[ap] + W30[kc];
      } else {
        const int wq = WQ[kc];
        cp = ((HT * Ss) >> 8) + ((lw * wq) >> 8) + 128 - ap;
        if (cp <= 0) {
          if (inside) break;
          continue;
        }
        o = 0;
        if (Ss < 256) {
          const int pn = (p * invA) >> 12;
          int kk = (pn * pn + q * q) >> 12;
          if (kk > 255) kk = 255;
          o = FACE[kk] * (256 - Ss);
        }
        int t = (ap * invE) >> 16;
        t = t > 256 ? 256 : t;
        o += (70 + ((30 * wq) >> 8) + ((((t * t * (768 - 2 * t)) >> 16) * 110) >> 8)) * Ss;
        o >>= 8;
      }
      inside = true;
      if (cp > 256) cp = 256;
      int cq = R + 128 - aq;
      if (cq > 256) cq = 256;
      const int idx = row + (x & 63);
      const int v = od[idx] + ((((o * ((cp * cq) >> 8)) >> 8) * sv) >> 8);
      od[idx] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed || !od || !bg) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < FRAME_W * FRAME_H; i++) od[i] = 0;
  for (int i = 0; i < NMAX; i++) {
    if (!live[i] || vis[i] <= 0) continue;
    const int xd = px[i] + (ldx[i] * acc) / STEP;
    const int yd = py[i] + (ldy[i] * acc) / STEP;
    const int sv = (shade[i] * vis[i]) >> 8;
    if (phi[i] == 0) disc(xd, yd, sv);
    else coin(xd, yd, ax[i], ay[i], phi[i], sv);
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int vyy = VY[y];
    for (int x = 0; x < FRAME_W; x++) {
      const int k = y * FRAME_W + x;
      const int o = od[k] * 3;
      if (o == 0) {
        PFCanvas::setPixel(x, y, bg[k * 3], bg[k * 3 + 1], bg[k * 3 + 2]);
      } else {
        const int v = VX[x] * vyy;
        PFCanvas::setPixel(x, y, (uint8_t)((PAL[o] * v) >> 16), (uint8_t)((PAL[o + 1] * v) >> 16), (uint8_t)((PAL[o + 2] * v) >> 16));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Rouleaux
