// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Canal Lock
// Author:  patternflow-lab
// Lineage: the canal staircase lock, as at Bingley Five Rise and Foxton (English narrow canals, 1770s to 1810s, from memory); Torricelli's law for the flow through a paddle (Evangelista Torricelli, 1643, year from memory); the keeper's rules and the drawing original, pattern round 347
// Twin:    incoming/pattern-study/patterns/canal-lock.js (the JavaScript is the source of truth)
//
// The device's copy of Canal Lock, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers and runs at 50 ticks a second from a microsecond
// accumulator: two ticks in a frame at the Lab's 30 fps, three at 60. A tick
// walks at most 12 boats a handful of times (the queue rank is the one nested
// walk, 12 by 12) and moves the water of at most four chambers, so it is a few
// thousand integer operations. The first update runs 1000 ticks, and up to
// 3000 more until a boat is in a chamber while a paddle runs; a turn of Flight
// does it again. The picture is painted into a 24 KB frame from PFMem, in the
// JavaScript's order, and copied out: the sky, hills and sun, five clouds of
// three ellipses, then one pass over each column for grass, earth, coping, brick
// and water, glints, the gates, the cottage, the jets, the boats. A LED costs a
// few table reads and one multiply for the strata, and no libm call runs after
// setup(): sinf runs 1024 times there, the square root is a table of integer
// roots, and a jet's arc takes an integer root once a jet. Nothing is allocated
// after setup() and the statics come to about 6 KB. The clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CanalLock {
const char* NAME = "Canal Lock";
const char* const KNOB_LABELS[4] = {"Flight", "Gauge", "Fall", "Cutting"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int P = 65536;       // one chamber and its gate, in the boats' own units
constexpr int TICK_US = 20000;  // 50 model ticks a second
constexpr int GW = 2;          // a gate, in LED
constexpr int D = 9;           // depth of a chamber below its lowest water
constexpr int HB = 3;          // wall above the full water
constexpr int MB = 12;
constexpr int QMAX = 3;
constexpr int CAP = 3;
constexpr int PRE = 1000;
constexpr int PRE_MAX = 4000;
constexpr int FULL = P - 8;
constexpr int EMPTY = 8;
constexpr int GATE_RATE = 9;

const int CWLO[5] = {0, 14, 10, 9, 9};
const int CWHI[5] = {0, 38, 28, 18, 13};
const int SLO[5] = {0, 36, 24, 18, 14};
const int SHI[5] = {0, 70, 40, 30, 22};

// knobs, opening where the Lab opens them
float flight = 0.0f;
float gauge = 2.0f;
float fall = 0.0f;
float cutting = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
uint16_t SQ[1024];   // 64 times the root of i, by integers
uint8_t SKY[H * 3];
uint8_t WTR[32 * 3];
uint8_t* fb = nullptr;  // the frame being built, from PFMem

const uint8_t BRK[15] = {184, 84, 54, 198, 96, 62, 170, 76, 50, 190, 90, 68, 100, 50, 40};
const uint8_t EAR[12] = {132, 92, 60, 112, 78, 52, 140, 100, 66, 100, 72, 48};
const uint8_t HUL[12] = {218, 44, 44, 30, 150, 70, 244, 226, 160, 36, 56, 150};
const uint8_t CAB[12] = {248, 238, 200, 248, 238, 200, 46, 80, 160, 250, 246, 230};
const uint8_t ROF[12] = {40, 40, 60, 200, 50, 40, 200, 50, 40, 230, 170, 40};
const int CLY[5] = {10, 28, 47, 66, 88};
const int CLE[60] = {
  0, 0, 9, 3, -7, 1, 5, 2, 7, 1, 6, 2,
  0, 0, 7, 3, -5, 1, 4, 2, 6, 0, 5, 2,
  0, 0, 10, 3, -8, 1, 5, 2, 8, 1, 6, 2,
  0, 0, 6, 2, -4, 1, 4, 2, 5, 1, 4, 2,
  0, 0, 8, 3, -6, 1, 5, 2, 7, 0, 5, 2,
};

struct St {
  int n, cw, s, hc, per, xA, yT, g0, hl, ov, vs, spg, qg, tol, fl, lb, sOffL, sOffR;
  uint8_t colKind[W], colIdx[W];
  int u[6], opn[6], jet[6];
  uint8_t pad[6], req[6], gn[6];
  int lvl[6], turb[6], bank[W];
  int tm[2];
  int seq, mode, served;
  uint8_t bAct[MB];
  int8_t bDir[MB];
  uint8_t bSt[MB], bKind[MB], bMv[MB];
  int bS[MB], bSeq[MB], bNd[MB], bRk[MB];
  int acc, tick;
  uint32_t oC[5], oR1, oR2, oL, oS;
};
St st;

inline int mn(int a, int b) { return a < b ? a : b; }
inline int mx(int a, int b) { return a > b ? a : b; }
inline int ab(int a) { return a < 0 ? -a : a; }

inline uint32_t rnd32() { return esp_random(); }

static int isqrt(int n) {
  int v = n, r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static void initState() {
  memset(&st, 0, sizeof(st));
  st.oC[0] = 0x2545f491u;
  st.oC[1] = 0x4a7c1597u;
  st.oC[2] = 0x6d2b79f5u;
  st.oC[3] = 0x1b873593u;
  st.oC[4] = 0x85ebca6bu;
  st.oR1 = 0x3c6ef372u;
  st.oR2 = 0x510e527fu;
  st.oL = 0x1f83d9abu;
  st.oS = 0x6a09e667u;
}

// ---- the geometry ----------------------------------------------------------

static void layout(int n, int gq, int fq, int hq) {
  const int cw = CWLO[n] + (((CWHI[n] - CWLO[n]) * gq + 128) >> 8);
  const int s = SLO[n] + (((SHI[n] - SLO[n]) * fq + 128) >> 8);
  const int per = cw + GW;
  st.n = n;
  st.cw = cw;
  st.s = s;
  st.hc = (hq * 40) >> 8;
  st.per = per;
  st.lb = cw - 3;
  st.xA = (W - (GW * (n + 1) + n * cw)) >> 1;
  st.yT = 119 - D - n * s;
  st.g0 = st.xA * 16 + GW * 8;
  st.hl = ((cw - 3) * (P >> 1)) / per;
  st.ov = (7 * P) / (4 * per);
  st.vs = 8192 / per;
  st.spg = (13 * P) / (4 * per);
  st.qg = (2 * P) / per;
  st.tol = 19661 / s;
  st.fl = (53000 + ((cw * s) >> 1)) / (cw * s);
  const int lb = st.lb;
  st.sOffL = (((-(lb * 8) - 16) - st.g0) * P) / (per * 16);
  st.sOffR = (((W * 16 + lb * 8 + 16) - st.g0) * P) / (per * 16);
  for (int x = 0; x < W; x++) {
    int kd, ix = 0;
    if (x < st.xA) {
      kd = 0;
    } else {
      const int r = x - st.xA, k = r / per, q = r - k * per;
      if (k > n) kd = 3;
      else if (q < GW) { kd = 2; ix = k; }
      else if (k < n) { kd = 1; ix = k + 1; }
      else kd = 3;
    }
    st.colKind[x] = (uint8_t)kd;
    st.colIdx[x] = (uint8_t)ix;
  }
}

// where the boat at the head of an end's queue waits (rank 0), and the ones behind it
static int spot(int e, int rank) {
  const int d = st.spg + st.hl + rank * (2 * st.hl + st.qg);
  return e == 0 ? -d : st.n * P + d;
}

// ---- the keeper ------------------------------------------------------------

static int nodeOf(int s) { return s < 0 ? 0 : s >= st.n * P ? st.n + 1 : (s >> 16) + 1; }

static bool chamberFree(int c) {
  for (int b = 0; b < MB; b++)
    if (st.bAct[b] && st.bSt[b] == 1 && st.bNd[b] == c) return false;
  return true;
}

// a gate may open only when the water on its two sides is level
static bool levelled(int k) {
  const int n = st.n;
  const int d = k == 0 ? P - st.u[1] : k == n ? st.u[n] : P + st.u[k] - st.u[k + 1];
  return d <= st.tol;
}

static bool lively() {
  bool boat = false, pad = false;
  for (int b = 0; b < MB; b++)
    if (st.bAct[b] && st.bSt[b] == 1) boat = true;
  for (int k = 0; k <= st.n; k++)
    if (st.pad[k]) pad = true;
  return boat && pad;
}

static void step() {
  const int n = st.n, hl = st.hl, ov = st.ov, vs = st.vs, S = st.s;
  int* u = st.u;
  int* opn = st.opn;
  int* bS = st.bS;
  int8_t* bDir = st.bDir;
  uint8_t* bSt = st.bSt;
  int* bNd = st.bNd;
  int* bRk = st.bRk;
  uint8_t* gn = st.gn;
  uint8_t* req = st.req;
  st.tick++;

  // boats arrive at the two ends
  for (int e = 0; e < 2; e++) {
    if (st.tm[e] > 0) {
      st.tm[e]--;
      continue;
    }
    int len = 0, slot = -1;
    for (int b = 0; b < MB; b++) {
      if (!st.bAct[b]) {
        if (slot < 0) slot = b;
        continue;
      }
      if (bSt[b] == 0 && (bDir[b] > 0) == (e == 0)) len++;
    }
    if (len < QMAX && slot >= 0) {
      const int kind = (int)(rnd32() >> 30);
      const int sp = spot(e, len);
      st.bAct[slot] = 1;
      bDir[slot] = e == 0 ? 1 : -1;
      bSt[slot] = 0;
      st.bKind[slot] = (uint8_t)kind;
      st.bSeq[slot] = ++st.seq;
      st.bMv[slot] = 0;
      bS[slot] = e == 0 ? mn(sp, st.sOffL) : mx(sp, st.sOffR);
    }
    st.tm[e] = ((3200 - 400 * n) * (2048 + (int)(rnd32() >> 20))) >> 12;
  }

  // where each boat is, its place in its queue, and who is at the head
  int head0 = -1, head1 = -1;
  bool busy = false;
  for (int b = 0; b < MB; b++) {
    if (!st.bAct[b]) continue;
    bNd[b] = nodeOf(bS[b]);
    if (bSt[b] == 1) busy = true;
    if (bSt[b] != 0) continue;
    int r = 0;
    for (int c = 0; c < MB; c++)
      if (c != b && st.bAct[c] && bSt[c] == 0 && bDir[c] == bDir[b] && st.bSeq[c] < st.bSeq[b]) r++;
    bRk[b] = r;
    if (r == 0) {
      if (bDir[b] > 0) head0 = b;
      else head1 = b;
    }
  }
  const bool w0 = head0 >= 0 && ab(bS[head0] - spot(0, 0)) <= vs;
  const bool w1 = head1 >= 0 && ab(bS[head1] - spot(1, 0)) <= vs;

  // the flight runs one way at a time, and turns round when it is empty
  if (!busy) {
    const int cur = st.mode;
    int nm = cur;
    if (cur > 0) {
      if (!w0 || (st.served >= CAP && w1)) nm = w1 ? -1 : cur;
    } else if (cur < 0) {
      if (!w1 || (st.served >= CAP && w0)) nm = w0 ? 1 : cur;
    } else {
      nm = w0 ? 1 : w1 ? -1 : 0;
    }
    if (nm != cur) {
      st.mode = nm;
      st.served = 0;
    }
  }
  const bool el0 = w0 && st.mode > 0 && chamberFree(1) && (st.served < CAP || !w1);
  const bool el1 = w1 && st.mode < 0 && chamberFree(n) && (st.served < CAP || !w0);

  // which gates somebody wants open
  for (int k = 0; k < 6; k++) gn[k] = 0;
  if (el0) gn[0] = 1;
  if (el1) gn[n] = 1;
  for (int b = 0; b < MB; b++) {
    if (!st.bAct[b] || bSt[b] != 1) continue;
    const int m = bNd[b], dr = bDir[b];
    const int a = dr > 0 ? (m <= n ? m : -1) : m >= 1 ? m - 1 : -1;
    if (a < 0) continue;
    if (m == 0 || m == n + 1) {
      gn[a] = 1;
      continue;
    }
    const int c = ((2 * m - 1) * P) >> 1;
    if (ab(bS[b] - c) <= vs) {
      const bool fr = dr > 0 ? (m == n || chamberFree(m + 1)) : (m == 1 || chamberFree(m - 1));
      if (fr) gn[a] = 1;
    } else if (opn[a] >= 255) {
      gn[a] = 1;
    }
  }
  for (int k = 0; k <= n; k++) {
    bool nb = false;
    for (int b = 0; b < MB; b++)
      if (st.bAct[b] && ab(bS[b] - k * P) < hl + ov) nb = true;
    const bool want = levelled(k) && (gn[k] || nb);
    opn[k] = want ? mn(255, opn[k] + GATE_RATE) : mx(0, opn[k] - GATE_RATE);
  }
  if (el0 && opn[0] >= 255) {
    bSt[head0] = 1;
    st.served++;
  }
  if (el1 && opn[n] >= 255) {
    bSt[head1] = 1;
    st.served++;
  }

  // what the water has to do for the boats at rest and the boats at the gate
  for (int k = 0; k < 6; k++) req[k] = 0;
  for (int b = 0; b < MB; b++) {
    if (!st.bAct[b] || bSt[b] != 1) continue;
    const int m = bNd[b];
    if (m < 1 || m > n) continue;
    if (ab(bS[b] - (((2 * m - 1) * P) >> 1)) > vs) continue;
    if (bDir[b] > 0) req[m] = 1;
    else req[m - 1] = 1;
  }
  if (el0 && u[1] <= FULL) req[0] = 1;
  if (el1 && u[n] > EMPTY) req[n] = 1;
  for (int it = 0; it <= n + 1; it++)
    for (int k = 0; k <= n; k++) {
      if (!req[k]) continue;
      if (k >= 1 && k < n && u[k] < FULL) req[k - 1] = 1;
      if (k < n && !(k == 0 ? u[1] <= FULL : u[k + 1] <= EMPTY)) req[k + 1] = 1;
    }

  // the paddles: a swap between two chambers, the fill at the top and the drain at the bottom
  for (int k = 0; k <= n; k++) {
    int target = 0;
    if (!st.pad[k] && req[k]) {
      const bool pre = k == 0 ? u[1] <= FULL : k == n ? u[n] > EMPTY : (u[k] >= FULL && u[k + 1] <= EMPTY);
      bool settled = opn[k] == 0;
      if (k >= 1 && opn[k - 1] != 0) settled = false;
      if (k < n && opn[k + 1] != 0) settled = false;
      if ((k >= 1 && st.pad[k - 1]) || (k < n && st.pad[k + 1])) settled = false;
      if (pre && settled) st.pad[k] = 1;
    }
    if (st.pad[k]) {
      const int d = k == 0 ? P - u[1] : k == n ? u[n] : P + u[k] - u[k + 1];
      int i = (S * d) >> 14;
      if (i > 1023) i = 1023;
      int x = (SQ[i] * st.fl) >> 8;
      if (x < 40) x = 40;
      target = SQ[i] >> 3;
      if (k == 0) {
        if (x >= d - 24) {
          u[1] = P;
          st.pad[k] = 0;
        } else {
          u[1] += x;
        }
      } else if (k == n) {
        if (x >= d - 24) {
          u[n] = 0;
          st.pad[k] = 0;
        } else {
          u[n] -= x;
        }
      } else if (x * 2 >= d - 48) {
        const int c = u[k] + u[k + 1];
        u[k] = (c - P) >> 1;
        u[k + 1] = c - u[k];
        st.pad[k] = 0;
      } else {
        u[k] -= x;
        u[k + 1] += x;
      }
    }
    const int j = st.jet[k];
    if (target > j) st.jet[k] = j + ((target - j + 3) >> 2);
    else st.jet[k] = j > 3 ? j - ((j + 3) >> 2) : 0;
  }

  // the boats
  for (int b = 0; b < MB; b++) {
    if (!st.bAct[b]) continue;
    const int s = bS[b], dr = bDir[b], sg = bSt[b], m = bNd[b];
    int goal;
    if (sg == 0) {
      goal = spot(dr > 0 ? 0 : 1, bRk[b]);
    } else if (sg == 2 || (dr > 0 ? m > n : m < 1)) {
      goal = dr > 0 ? st.sOffR : st.sOffL;
    } else {
      const int chm = m < 1 ? 1 : m > n ? n : m;
      const int a = dr > 0 ? m : m - 1;
      if (m >= 1 && m <= n && opn[a] >= 255)
        goal = dr > 0 ? (m < n ? ((2 * m + 1) * P) >> 1 : st.sOffR) : m > 1 ? ((2 * m - 3) * P) >> 1 : st.sOffL;
      else
        goal = ((2 * chm - 1) * P) >> 1;
    }
    int move = dr > 0 ? goal - s : s - goal;
    if (move < 0) move = 0;
    if (move > vs) move = vs;
    if (dr > 0) {
      const int c = s < 0 ? 0 : (s >> 16) + 1;
      if (c <= n && opn[c] < 255) {
        const int room = c * P - ov - hl - s;
        if (move > room) move = room > 0 ? room : 0;
      }
      bS[b] = s + move;
    } else {
      const int c = s > n * P ? n : s >> 16;
      if (c >= 0 && opn[c] < 255) {
        const int room = s - (c * P + ov + hl);
        if (move > room) move = room > 0 ? room : 0;
      }
      bS[b] = s - move;
    }
    st.bMv[b] = move > 0 ? 1 : 0;
    if (sg == 1) {
      if (dr > 0 ? bS[b] - hl > n * P + ov : bS[b] + hl < -ov) bSt[b] = 2;
    } else if (sg == 2) {
      if (dr > 0 ? bS[b] >= st.sOffR : bS[b] <= st.sOffL) st.bAct[b] = 0;
    }
  }
}

static void reset() {
  const int n = st.n;
  for (int k = 0; k < 6; k++) {
    st.u[k] = 0;
    st.opn[k] = 0;
    st.jet[k] = 0;
    st.pad[k] = 0;
  }
  for (int k = 1; k <= n; k++) st.u[k] = (rnd32() >> 31) ? P : 0;
  for (int b = 0; b < MB; b++) st.bAct[b] = 0;
  st.seq = 0;
  st.mode = 0;
  st.served = 0;
  st.tm[0] = 40 + (int)(rnd32() >> 25) * 4;
  st.tm[1] = 40 + (int)(rnd32() >> 25) * 4;
  for (int i = 0; i < PRE; i++) step();
  for (int i = PRE; i < PRE_MAX && !lively(); i++) step();
  st.acc = 0;
}

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  {
    int r = 0;
    for (int i = 0; i < 1024; i++) {
      const int m = i * 4096;
      while ((r + 1) * (r + 1) <= m) r++;
      SQ[i] = (uint16_t)r;
    }
  }
  {
    static const int a[3] = {58, 128, 232}, b[3] = {118, 190, 246}, c[3] = {190, 226, 250};
    for (int y = 0; y < H; y++) {
      const int t = y * 255;
      for (int k = 0; k < 3; k++)
        SKY[y * 3 + k] = (uint8_t)(t < 16256 ? a[k] + ((b[k] - a[k]) * t) / 16256 : b[k] + ((c[k] - b[k]) * (t - 16256)) / 16129);
    }
  }
  {
    static const int s0[3] = {176, 246, 238}, s1[3] = {100, 224, 222}, a[3] = {36, 196, 192}, z[3] = {10, 104, 146};
    for (int i = 0; i < 32; i++)
      for (int k = 0; k < 3; k++) {
        if (i == 0) WTR[k] = (uint8_t)s0[k];
        else if (i == 1) WTR[3 + k] = (uint8_t)s1[k];
        else WTR[i * 3 + k] = (uint8_t)(a[k] + ((z[k] - a[k]) * (i - 2)) / 29);
      }
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  initState();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &flight, -1.0f, 2.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &gauge, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fall, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cutting, -1.0f, 1.0f, 2.0f / 48.0f);
  const float fl = flight < -1.0f ? -1.0f : flight > 2.0f ? 2.0f : flight;
  const int n = 2 + PFMath::ifloor(fl + 0.5f);
  const int gq = PFMath::ifloor((gauge < 0.0f ? 0.0f : gauge > 4.0f ? 4.0f : gauge) * 64.0f + 0.5f);
  const int fq = PFMath::ifloor(((fall < -1.0f ? -1.0f : fall > 1.0f ? 1.0f : fall) + 1.0f) * 128.0f + 0.5f);
  const int hq = PFMath::ifloor(((cutting < -1.0f ? -1.0f : cutting > 1.0f ? 1.0f : cutting) + 1.0f) * 128.0f + 0.5f);
  const bool fresh = n != st.n;
  layout(n, gq, fq, hq);
  if (fresh) reset();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  st.oC[0] += us * 83u;
  st.oC[1] += us * 61u;
  st.oC[2] += us * 97u;
  st.oC[3] += us * 53u;
  st.oC[4] += us * 71u;
  st.oR1 += us * 1718u;
  st.oR2 -= us * 1093u;
  st.oL += us * 716u;
  st.oS += us * 613u;
  st.acc += (int)us;
  while (st.acc >= TICK_US) {
    st.acc -= TICK_US;
    step();
  }
}

// ---- the picture -----------------------------------------------------------

static inline int hash3(int a, int b, int c) {
  return (int)((((uint32_t)a * 0x9e3779b1u) ^ ((uint32_t)b * 0x85ebca6bu) ^ ((uint32_t)c * 0xc2b2ae35u)) >> 29);
}

static inline void put(int x, int y, int r, int g, int b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  uint8_t* p = fb + (y * W + x) * 3;
  p[0] = (uint8_t)r;
  p[1] = (uint8_t)g;
  p[2] = (uint8_t)b;
}

static void box(int x0, int x1, int y0, int y1, int r, int g, int b) {
  for (int y = y0; y <= y1; y++)
    for (int x = x0; x <= x1; x++) put(x, y, r, g, b);
}

// a patch of foam, in 2 by 2 LED cells so it reads as foam and not as noise
static void foam(int x0, int x1, int y0, int y1, int dense) {
  const int t = st.tick >> 2;
  for (int y = y0; y <= y1; y++)
    for (int x = x0; x <= x1; x++) {
      const int h = hash3(x >> 1, y >> 1, t);
      if (h < dense) put(x, y, 246, 252, 250);
      else if (h < dense + 2) put(x, y, 150, 236, 236);
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!st.n) {
    PFCanvas::present();
    return;
  }
  const int n = st.n, S = st.s, cw = st.cw, per = st.per, xA = st.xA, yT = st.yT;
  int* lvl = st.lvl;
  int* turb = st.turb;
  int* jet = st.jet;

  // the level of every stretch of water, in sixteenths of a LED
  lvl[0] = yT * 16;
  for (int m = 1; m <= n; m++) lvl[m] = (yT + m * S) * 16 - (((st.u[m] * S) * 16) >> 16);
  lvl[n + 1] = (yT + n * S) * 16;
  turb[0] = 0;
  for (int m = 1; m <= n; m++) turb[m] = mx(jet[m - 1], jet[m]);
  turb[n + 1] = jet[n];
  const int ph1 = (int)(st.oR1 >> 22), ph2 = (int)(st.oR2 >> 22), phl = (int)(st.oL >> 27);

  // sky, hills and clouds
  for (int y = 0; y < H; y++) {
    const int r = SKY[y * 3], g = SKY[y * 3 + 1], b = SKY[y * 3 + 2];
    for (int x = 0; x < W; x++) put(x, y, r, g, b);
  }
  for (int x = 0; x < W; x++) {
    const int h2 = 66 + ((SIN[(x * 11 + 100) & 1023] * 5) >> 14) + ((SIN[(x * 4 + 640) & 1023] * 4) >> 14);
    const int h1 = 80 + ((SIN[(x * 13) & 1023] * 6) >> 14) + ((SIN[(x * 5 + 300) & 1023] * 5) >> 14);
    for (int y = h2; y < H; y++) put(x, y, 150, 206, 196);
    for (int y = h1; y < H; y++) put(x, y, 92, 176, 104);
  }
  for (int y = -7; y <= 7; y++)
    for (int x = -7; x <= 7; x++) {
      const int d2 = x * x + y * y;
      if (d2 <= 25) put(51 + x, 15 + y, 255, 208, 58);
      else if (d2 <= 50) put(51 + x, 15 + y, 255, 240, 160);
    }
  for (int c = 0; c < 5; c++) {
    const int cx = (int)((((st.oC[c] >> 16) * (uint32_t)(W + 48)) >> 16)) - 24;
    for (int pass = 0; pass < 2; pass++)
      for (int e = 0; e < 3; e++) {
        const int q = (c * 3 + e) * 4;
        int rx = CLE[q + 2], ry = CLE[q + 3];
        const int ex = cx + CLE[q], ey = CLY[c] + CLE[q + 1] - pass;
        if (pass) {
          rx -= 1;
          ry = ry > 2 ? ry - 1 : ry;
        }
        const int rx2 = rx * rx, ry2 = ry * ry;
        for (int y = -ry; y <= ry; y++)
          for (int x = -rx; x <= rx; x++)
            if (x * x * ry2 + y * y * rx2 <= rx2 * ry2) {
              if (pass) put(ex + x, ey + y, 250, 252, 255);
              else put(ex + x, ey + y, 200, 218, 244);
            }
      }
  }

  // the cut: grass, earth, coping, the far wall, the water, the gates, and brick and earth under it all
  const int bw = 12 * per, inv = (1 << 20) / bw, kb = 64 * S;
  int* bank = st.bank;
  for (int x = 0; x < W; x++) {
    const int kd = st.colKind[x], ix = st.colIdx[x];
    const int yc = kd == 0 ? yT - HB : kd == 3 ? yT + n * S - HB : ix == 0 ? yT - HB : yT + (ix - 1) * S - HB;
    const int room = yc - (x < 14 ? 24 : 8);
    bank[x] = yc - (st.hc < room ? st.hc : room > 0 ? room : 0);
  }
  for (int x = 0; x < W; x++) {
    const int kd = st.colKind[x], ix = st.colIdx[x];
    int node, ycop, yfl;
    if (kd == 0) { node = 0; ycop = yT - HB; yfl = yT + D; }
    else if (kd == 3) { node = n + 1; ycop = yT + n * S - HB; yfl = yT + n * S + D; }
    else if (kd == 1) { node = ix; ycop = yT + (ix - 1) * S - HB; yfl = yT + ix * S + D; }
    else { node = ix; ycop = ix == 0 ? yT - HB : yT + (ix - 1) * S - HB; yfl = ix == 0 ? yT + D : yT + ix * S + D; }
    const int A1 = 3 + ((turb[node] * 13) >> 8), A2 = 2 + ((turb[node] * 9) >> 8);
    const int rip = ((SIN[(x * 53 + ph1) & 1023] * A1) >> 14) + ((SIN[(x * 29 - ph2) & 1023] * A2) >> 14);
    const int ysf = (lvl[node] + rip + 7) >> 4;
    int slab = 9999;
    if (kd == 2) slab = ycop + 2 + (((yfl - 2 - (ycop + 2)) * st.opn[ix]) >> 8);
    const int gx = kd == 2 ? x - (xA + ix * per) : 0;
    const int gtop = bank[x] - 3 - (((x * 7 + (x >> 2) * 3) % 5) == 0 ? 1 : 0);
    for (int y = gtop; y < H; y++) {
      int r, g, b;
      if (y < bank[x]) {
        if (y == gtop) { r = 110; g = 210; b = 70; }
        else if (y == gtop + 1) { r = 70; g = 176; b = 56; }
        else { r = 52; g = 140; b = 48; }
      } else if (y < ycop) {
        const int band = (((y * per - x * S + kb) * inv) >> 20) & 3;
        r = EAR[band * 3]; g = EAR[band * 3 + 1]; b = EAR[band * 3 + 2];
      } else if (y < ycop + 2) {
        if (y == ycop) { r = 232; g = 220; b = 188; }
        else { r = 176; g = 164; b = 140; }
      } else if (y >= slab && y < yfl) {
        if (y < slab + 2) { r = 214; g = 158; b = 82; }
        else if (gx == 0) { r = 176; g = 116; b = 54; }
        else { r = 112; g = 68; b = 30; }
      } else if (y >= ysf && y < yfl) {
        int dd = y - ysf;
        if (dd > 31) dd = 31;
        r = WTR[dd * 3]; g = WTR[dd * 3 + 1]; b = WTR[dd * 3 + 2];
        if (dd >= 2 && ((x * 3 + y * 2 + phl) & 31) < 3) { r += 14; g += 18; b += 16; }
        if (yfl - y <= 2) { r = (r * 190) >> 8; g = (g * 190) >> 8; b = (b * 190) >> 8; }
      } else if (y >= yfl && y >= yfl + 3 && kd != 2) {
        // earth in bands that run down the slope of the flight
        const int band = (((y * per - x * S + kb) * inv) >> 20) & 3;
        const int f = 256 - mn(96, (y - yfl) * 3);
        r = (EAR[band * 3] * f) >> 8; g = (EAR[band * 3 + 1] * f) >> 8; b = (EAR[band * 3 + 2] * f) >> 8;
      } else {
        // masonry: the far wall above the water, the lining under the floor
        const int yy = y + 3, c = yy / 6, rr = yy - c * 6;
        const int xo = x + (c & 1) * 5, jx = xo % 10;
        int q = 12;
        if (rr >= 2 && jx >= 2) q = ((c * 5 + (xo / 10) * 3 + (c >> 1)) & 3) * 3;
        r = BRK[q]; g = BRK[q + 1]; b = BRK[q + 2];
        if (y >= yfl) { r = (r * 200) >> 8; g = (g * 200) >> 8; b = (b * 200) >> 8; }
        else if (ysf - y <= 3) { r = (r * 190) >> 8; g = (g * 190) >> 8; b = (b * 190) >> 8; }
      }
      put(x, y, r, g, b);
    }
  }

  // surface glints
  for (int x = 0; x < W; x++) {
    const int kd = st.colKind[x], ix = st.colIdx[x];
    if (kd == 2) continue;
    const int node = kd == 0 ? 0 : kd == 3 ? n + 1 : ix;
    if (((x * 5 + ph1 * 3 + (x >> 3) * 11) & 15) < 2) {
      const int A1 = 3 + ((turb[node] * 13) >> 8), A2 = 2 + ((turb[node] * 9) >> 8);
      const int rip = ((SIN[(x * 53 + ph1) & 1023] * A1) >> 14) + ((SIN[(x * 29 - ph2) & 1023] * A2) >> 14);
      put(x, (lvl[node] + rip + 7) >> 4, 238, 252, 248);
    }
  }

  // the gates' posts and balance beams
  for (int k = 0; k <= n; k++) {
    const int xg = xA + k * per;
    const int yc = k == 0 ? yT - HB : yT + (k - 1) * S - HB;
    const int len = 8 - ((st.opn[k] * 5) >> 8);
    box(xg, xg, yc - 6, yc - 1, 176, 116, 54);
    box(xg + 1, xg + 1, yc - 6, yc - 1, 112, 68, 30);
    for (int j = 0; j < len; j++) {
      const bool tip = j >= len - 2;
      box(xg + 2 + j, xg + 2 + j, yc - 6, yc - 5, tip ? 40 : 250, tip ? 38 : 248, tip ? 46 : 238);
    }
  }

  // the lock-keeper's cottage, its smoke, and a bollard on the towpath
  {
    const int yc = st.bank[6];
    box(1, 12, yc - 9, yc - 1, 238, 224, 178);
    for (int r = 0; r < 6; r++) box(r, 13 - r, yc - 10 - r, yc - 10 - r, 190, 70, 46);
    box(9, 10, yc - 18, yc - 13, 128, 72, 54);
    box(2, 4, yc - 7, yc - 5, 255, 198, 86);
    box(9, 11, yc - 7, yc - 5, 255, 198, 86);
    box(6, 7, yc - 5, yc - 1, 112, 62, 30);
    for (int i = 0; i < 3; i++) {
      const int f = (int)(((st.oS >> 16) + (uint32_t)(i * 21845)) & 65535u);
      const int sz = 2 + ((f * 3) >> 16);
      const int px = 8 + ((f * 9) >> 16) + ((SIN[(f >> 5) & 1023] * 2) >> 14);
      const int py = yc - 19 - ((f * 16) >> 16);
      box(px, px + sz - 1, py, py + sz - 1, 236, 240, 248);
    }
    if (xA >= 5) {
      const int yk = st.bank[xA - 3];
      box(xA - 4, xA - 3, yk - 4, yk - 1, 52, 50, 62);
      box(xA - 4, xA - 3, yk - 4, yk - 4, 150, 150, 164);
    }
    // a tree on the far bank
    const int xr = xA + n * per + GW;
    if (W - xr >= 8) {
      const int tx = (xr + W) >> 1, yb = st.bank[tx];
      box(tx - 1, tx, yb - 5, yb - 1, 112, 70, 34);
      for (int y = -4; y <= 4; y++)
        for (int x = -4; x <= 4; x++)
          if (x * x + y * y <= 17) put(tx + x, yb - 9 + y, y < -1 ? 96 : 52, y < -1 ? 196 : 150, y < -1 ? 62 : 48);
    }
  }

  // the water through the paddles: a jet that falls as a parabola, and the foam where it lands
  for (int k = 0; k <= n; k++) {
    const int J = jet[k];
    if (J < 14) continue;
    const int xr = xA + k * per + GW;
    const int yo = (k == 0 ? yT + D : yT + k * S + D) - 2;
    const int yu = lvl[k] >> 4, yl = (lvl[k + 1] + 8) >> 4;
    int h = yo - yu;
    if (h < 3) h = 3;
    const int dy = yl - yo;
    int len = dy > 0 ? 2 * isqrt(h * dy) : 3 + 2 * isqrt(h);
    const int lim = k < n ? cw - 1 : 20;
    if (len > lim) len = lim;
    if (len < 3) len = 3;
    const int th = 2 + (J >> 7);
    for (int j = 0; j < len; j++) {
      const int yy = yo + (dy > 0 ? (j * j) / (4 * h) : (j * j) / (8 * h));
      const bool lit = ((j + (st.tick >> 1)) & 3) < 2;
      box(xr + j, xr + j, yy - 1, yy - 2 + th, lit ? 240 : 150, lit ? 255 : 236, lit ? 255 : 240);
    }
    const int xe = dy > 0 ? xr + len : xr + (len >> 1), fw = 2 + (J >> 6);
    foam(xe - fw, xe + fw, yl - 1, yl + 1, 5);
    foam(xr, xr + 3, yl - 1, yl + 1, 3);
  }

  // the boats, queued ones first so a boat passing in front of one is drawn over it
  const int dr2 = 1 + (D >> 2);
  for (int pass = 0; pass < 2; pass++)
    for (int b = 0; b < MB; b++) {
      if (!st.bAct[b] || (st.bSt[b] == 0) != (pass == 0)) continue;
      const int dr = st.bDir[b], lb = st.lb, kind = st.bKind[b];
      const int nd = nodeOf(st.bS[b]);
      const int x16 = st.g0 + ((st.bS[b] * per * 16) >> 16);
      const int x0 = (x16 - lb * 8 + 8) >> 4;
      const int yl = (lvl[nd] + 8) >> 4;
      const int hf = 2 + (lb >> 3), ch = 2 + (lb >> 3);
      const int j1 = lb - 1 - ((lb + 3) >> 2);
      for (int j = 0; j < lb; j++) {
        const int x = dr > 0 ? x0 + j : x0 + lb - 1 - j;
        const int top = j == lb - 1 ? yl - hf + 1 : yl - hf;
        box(x, x, top, yl - 1, HUL[kind * 3], HUL[kind * 3 + 1], HUL[kind * 3 + 2]);
        const int bot = (j == lb - 1 || j == 0) ? yl + dr2 - 1 : yl + dr2;
        for (int y = yl; y < bot; y++) {
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          uint8_t* p = fb + (y * W + x) * 3;
          p[0] = (uint8_t)((p[0] + HUL[kind * 3]) >> 1);
          p[1] = (uint8_t)((p[1] + HUL[kind * 3 + 1]) >> 1);
          p[2] = (uint8_t)((p[2] + HUL[kind * 3 + 2]) >> 1);
        }
        if (j >= 1 && j <= j1) {
          box(x, x, yl - hf - ch, yl - hf - ch, ROF[kind * 3], ROF[kind * 3 + 1], ROF[kind * 3 + 2]);
          box(x, x, yl - hf - ch + 1, yl - hf - 1, CAB[kind * 3], CAB[kind * 3 + 1], CAB[kind * 3 + 2]);
        }
      }
      if (lb >= 9) {
        const int x = dr > 0 ? x0 + 3 : x0 + lb - 5;
        box(x, x + 1, yl - hf - ch - 2, yl - hf - ch - 1, 50, 50, 58);
      }
      if (st.bMv[b]) {
        const int bx = dr > 0 ? x0 + lb : x0 - 2;
        foam(bx, bx + 1, yl - 1, yl, 6);
      }
    }

  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* p = fb + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
    }
  PFCanvas::present();
}
}  // namespace CanalLock
