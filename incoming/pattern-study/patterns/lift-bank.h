// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lift Bank
// Author:  patternflow-lab
// Lineage: elevator group control (nearest car, collective selective, zoning and destination dispatch) and the bunching instability of cars and buses; the simulation and the drawing original, pattern round 353
// Twin:    incoming/pattern-study/patterns/lift-bank.js (the JavaScript is the source of truth)
//
// The device's copy of Lift Bank, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is whole numbers on a 40 steps a second clock: up to 6 cars
// with positions in Q16 floors and speeds in whole notches, a queue of at most
// 16 on each of up to 32 floors, and one random draw a step (two more when
// somebody arrives). A step moves each car by a few compares. Every eighth
// step the dispatcher runs: one pass over the queues, then bit scans on 32-bit
// floor masks for each car (collective dispatch rates every call against every
// car, at most 64 calls and 6 cars; destination dispatch scans the queues once
// for each new arrival). The first update() runs 60 s of steps, 2400, before
// the first frame, and so does a change of Storeys. A frame is one pass over
// the 8192 LEDs of a frame buffer drawn in layers (wall, shafts, queues, then
// each car with its glow), copied out at the end; a glow is up to 40
// rows above and below a car, six LEDs wide. No libm call runs at all: the
// colour ramp of 256 entries is integer arithmetic built in setup(), and the
// frame buffer, 24 KB, comes from PFMem in setup(). The statics come to about
// 3 KB. Every random draw is
// esp_random() where the JavaScript draws Math.random(), in the same order. A
// moving car is carried on between two steps by its speed and the time left
// over, so it moves smoothly at any frame rate.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LiftBank {
const char* NAME = "Lift Bank";
const char* const KNOB_LABELS[4] = {"Policy", "Cars", "Rush", "Storeys"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int MAXC = 6;
constexpr int MAXS = 32;
constexpr int CAP = 8;
constexpr int QMAX = 16;
constexpr int QB = 8;
constexpr int32_t TICK_US = 25000;
constexpr int EPOCH = 8;
constexpr int PRE_TICKS = 2400;
constexpr int MAX_STEPS = 8;
constexpr int A_ROWS = 1638;
constexpr int NSPD = 32;
constexpr int FU = 65536;
constexpr int DOOR_STEP = 32;
constexpr int XCH_T = 6;
constexpr int DWELL_T = 16;
constexpr int FLASH_T = 8;

// knobs, opening where the Lab opens them
float kPolicy = 0.0f;
float kCars = 2.0f;
float kRush = 0.0f;
float kStoreys = 8.0f;

uint8_t RAMP[256 * 3];  // destination colours, cool at the lobby to warm at the top

// the building
bool ready = false;
bool dirty = false;
int S = 0, C = 0, pol = -1;
int rush16 = 0;
int aq = 0;
int32_t acc = 0;
uint32_t tickN = 0;
int wcap = 0;
uint32_t thrBase = 0;
int slab[MAXS + 1];
uint8_t zlo[MAXC], zhi[MAXC], rampIdx[MAXS], shaftOf[MAXC], zoneOf[MAXS], zpark[MAXC];
uint8_t qn[MAXS];
uint8_t qd[MAXS * QMAX];
int8_t qc[MAXS * QMAX];
int waitN = 0;
int bk[MAXC];
int32_t posC[MAXC];
uint8_t spd[MAXC];
int8_t mdir[MAXC], cdir[MAXC];
uint8_t stateC[MAXC];
int16_t tmr[MAXC], dwell[MAXC], doorp[MAXC];
int8_t tgt[MAXC];
uint8_t load[MAXC];
uint8_t rid[MAXC * CAP];
uint32_t cc[MAXC];
uint8_t flashC[MAXC];
uint32_t wmask = 0;
uint32_t m0[MAXC], mUp[MAXC], mDn[MAXC], mAny[MAXC];
int8_t h1[MAXS * 2];
uint8_t* fb = nullptr;  // the frame being built, from PFMem

inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }
inline int iabs(int a) { return a < 0 ? -a : a; }
inline int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }

inline int popc(uint32_t v) { return __builtin_popcount(v); }
inline int highBit(uint32_t m) { return 31 - __builtin_clz(m); }
inline int lowBit(uint32_t m) { return __builtin_ctz(m); }
inline int highBit0(uint32_t m) { return m ? highBit(m) : -1; }
inline int lowBit0(uint32_t m) { return m ? lowBit(m) : -1; }
inline uint32_t above(int f) { return f >= 31 ? 0u : (~0u << (f + 1)); }
inline uint32_t below(int f) { return f <= 0 ? 0u : f >= 32 ? 0xffffffffu : ((1u << f) - 1u); }
inline int lowAbove(uint32_t m, int f) {
  const uint32_t t = m & above(f);
  return t ? lowBit(t) : -1;
}
inline int highBelow(uint32_t m, int f) {
  const uint32_t t = m & below(f);
  return t ? highBit(t) : -1;
}
inline int lowAtLeast(uint32_t m, int f) { return lowAbove(m, f - 1); }
inline int highAtMost(uint32_t m, int f) { return highBelow(m, f + 1); }

inline uint32_t rnd32() { return esp_random(); }

void setup() {
  static const int stops[6][4] = {
      {0, 40, 110, 255}, {64, 30, 215, 255}, {118, 90, 255, 190}, {160, 225, 250, 90}, {208, 255, 150, 45}, {255, 255, 50, 125},
  };
  for (int i = 0; i < 256; i++) {
    int k = 0;
    while (k < 4 && i > stops[k + 1][0]) k++;
    const int* a = stops[k];
    const int* b = stops[k + 1];
    const int t = ((i - a[0]) * 256) / (b[0] - a[0]);
    for (int c = 0; c < 3; c++) RAMP[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8));
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  ready = false;
  S = 0;
  C = 0;
  pol = -1;
  acc = 0;
}

// ---- the building ---------------------------------------------------------------------------------

void zones() {
  zoneOf[0] = 0;
  for (int f = 1; f < S; f++) zoneOf[f] = (uint8_t)(((f - 1) * C) / (S - 1));
  for (int k = 0; k < C; k++) {
    int lo = S, hi = 0;
    for (int f = 1; f < S; f++)
      if (zoneOf[f] == k) {
        if (f < lo) lo = f;
        if (f > hi) hi = f;
      }
    zpark[k] = (uint8_t)((lo + hi) >> 1);
    zlo[k] = (uint8_t)lo;
    zhi[k] = (uint8_t)hi;
  }
}

void enqueue(int f, int d, int pc) {
  const int i = qn[f]++;
  qd[f * QMAX + i] = (uint8_t)d;
  qc[f * QMAX + i] = (int8_t)pc;
  waitN++;
  if (pc >= 0) bk[pc]++;
}

// take the passenger at index i of floor f's queue out
void dequeue(int f, int i) {
  const int base = f * QMAX;
  const int pc = qc[base + i];
  if (pc >= 0) bk[pc]--;
  for (int j = i; j < (int)qn[f] - 1; j++) {
    qd[base + j] = qd[base + j + 1];
    qc[base + j] = qc[base + j + 1];
  }
  qn[f]--;
  waitN--;
}

// a car goes dark: its riders walk out where it stands, or back into the queue there
void removeCar(int c) {
  int f = (posC[c] + 32768) >> 16;
  if (f > S - 1) f = S - 1;
  for (int i = 0; i < load[c]; i++) {
    const int d = rid[c * CAP + i];
    if (d == f || qn[f] >= QMAX) {
    } else {
      enqueue(f, d, -1);
    }
  }
  load[c] = 0;
  cc[c] = 0;
  stateC[c] = 0;
  doorp[c] = 0;
  spd[c] = 0;
}

void setCars(int n, bool fresh) {
  if (n < C)
    for (int c = n; c < C; c++) removeCar(c);
  for (int c = C; c < n; c++) {
    posC[c] = (fresh ? ((c * (S - 1)) / n) : 0) * FU;
    spd[c] = 0;
    mdir[c] = 0;
    cdir[c] = 0;
    stateC[c] = 0;
    tmr[c] = 0;
    dwell[c] = 0;
    doorp[c] = 0;
    tgt[c] = -1;
    load[c] = 0;
    cc[c] = 0;
    flashC[c] = 0;
  }
  C = n;
  for (int c = 0; c < n; c++) shaftOf[c] = (uint8_t)(((2 * c + 1) * 6) / (2 * n));
  thrBase = (uint32_t)n * 75161927u;
  zones();
  dirty = true;
}

void reset(int s) {
  S = s;
  aq = (A_ROWS * s) >> 7;
  for (int f = 0; f <= s; f++) slab[f] = (f * 128) / s;
  for (int f = 0; f < s; f++) rampIdx[f] = (uint8_t)((f * 255) / (s - 1));
  for (int f = 0; f < MAXS; f++) qn[f] = 0;
  for (int i = 0; i < MAXS * QMAX; i++) qc[i] = -1;
  waitN = 0;
  for (int c = 0; c < MAXC; c++) bk[c] = 0;
  for (int i = 0; i < MAXS * 2; i++) h1[i] = -1;
  acc = 0;
  tickN = 0;
  wcap = 12 + 2 * s;
  C = 0;
}

// ---- who gets which car -----------------------------------------------------------------------------

// destination dispatch: the car whose trip the new passenger fits, by where it stands, the floors it
// already serves and how many it is carrying; -1 when every car's backlog is full
int groupCar(int o, int d, bool force) {
  uint32_t am[MAXC];
  for (int k = 0; k < C; k++) am[k] = 0;
  for (int f = 0; f < S; f++)
    for (int i = 0; i < qn[f]; i++) {
      const int pc = qc[f * QMAX + i];
      if (pc >= 0 && pc < C) am[pc] |= 1u << qd[f * QMAX + i];
    }
  int best = -1, bc = 0x7fffffff;
  for (int k = 0; k < C; k++) {
    if (!force && bk[k] >= QB) continue;
    const uint32_t m = am[k] | cc[k];
    const int dist = iabs(((posC[k] + 128) >> 8) - (o << 8)) >> 8;
    int gap = S / 3;
    if (m) {
      gap = 99;
      for (int b = 0; b < S; b++)
        if ((m >> b) & 1u) gap = imin(gap, iabs(b - d));
    }
    const int cost = 2 * dist + 3 * gap + 4 * (load[k] + bk[k]) - (((m >> d) & 1u) ? 8 : 0);
    if (cost < bc) {
      bc = cost;
      best = k;
    }
  }
  return best;
}

int assignPax(int o, int d, bool force) {
  if (pol == 2) return zoneOf[o == 0 ? d : o];
  return groupCar(o, d, force);
}

// the time a car would take to get to a call at floor f (direction up: dirUp), Q8 floors
int eta1(int c, int f, bool dirUp) {
  const int pf = (posC[c] + 128) >> 8;
  const int fq = f << 8;
  const int pen = load[c] >= CAP ? 6144 : 0;
  const uint32_t m = cc[c] | mUp[c] | mDn[c];
  if (m == 0) return iabs(pf - fq) + pen;
  const int topq = imax(highBit(m) << 8, pf);
  const int botq = imin(lowBit(m) << 8, pf);
  int cd = cdir[c];
  if (cd == 0) cd = fq >= pf ? 1 : -1;
  int cost;
  const int lo = imin(pf, fq) >> 8, hi = imax(pf, fq) >> 8;
  const int between = popc(m & above(lo - 1) & below(hi + 1));
  if (cd > 0) {
    if (dirUp) cost = fq >= pf ? fq - pf : topq - pf + (topq - imin(botq, fq)) + (fq - imin(botq, fq));
    else cost = fq <= topq ? topq - pf + (topq - fq) : fq - pf;
  } else {
    if (!dirUp) cost = fq <= pf ? pf - fq : pf - botq + (imax(topq, fq) - botq) + (imax(topq, fq) - fq);
    else cost = fq >= botq ? pf - botq + (fq - botq) : pf - fq;
  }
  return cost + between * 768 + pen + popc(mUp[c] | mDn[c]) * 640;
}

// ---- cars ---------------------------------------------------------------------------------------------

// the floors a car's sweep up and sweep down stop at
inline void sweepMasks(int c, uint32_t& sU, uint32_t& sD, uint32_t& M) {
  if (pol == 1) {
    sU = cc[c] | mUp[c];
    sD = cc[c] | mDn[c];
    M = cc[c] | mUp[c] | mDn[c];
  } else {
    sU = sD = M = cc[c] | mAny[c];
  }
}

// where an idle car at floor f goes next, or -1; settles the direction it commits to
int pickTarget(int c, int f) {
  if (pol == 0) {
    const uint32_t m = cc[c] | m0[c];
    const int u = lowAbove(m, f), d = highBelow(m, f);
    if (u < 0 && d < 0) return -1;
    if (u >= 0 && (d < 0 || u - f <= f - d)) return u;
    return d;
  }
  uint32_t sU, sD, M;
  sweepMasks(c, sU, sD, M);
  const int cd = cdir[c];
  const int u = lowAbove(sU, f), d = highBelow(sD, f);
  const int tu = highBit0(M & above(f)), td = lowBit0(M & below(f));
  int want = cd;
  if (cd == 0) {
    if (u >= 0 && (d < 0 || u - f <= f - d)) want = 1;
    else if (d >= 0) want = -1;
    else want = tu >= 0 ? 1 : td >= 0 ? -1 : 0;
  }
  if (want >= 0) {
    if (u >= 0) { cdir[c] = 1; return u; }
    if (tu >= 0) { cdir[c] = 1; return tu; }
    if (d >= 0) { cdir[c] = -1; return d; }
    if (td >= 0) { cdir[c] = -1; return td; }
  } else {
    if (d >= 0) { cdir[c] = -1; return d; }
    if (td >= 0) { cdir[c] = -1; return td; }
    if (u >= 0) { cdir[c] = 1; return u; }
    if (tu >= 0) { cdir[c] = 1; return tu; }
  }
  cdir[c] = 0;
  return -1;
}

// a moving car's next stop: the nearest wanted floor it can still brake for, or the first floor it can
void retargetMoving(int c) {
  const int n = spd[c], md = mdir[c];
  const int brake = (aq * n * (n - 1)) >> 1;
  int fmin;
  if (md > 0) {
    fmin = (posC[c] + brake + 65535) >> 16;
    if (fmin > S - 1) fmin = S - 1;
  } else {
    fmin = (posC[c] - brake) >> 16;
    if (fmin < 0) fmin = 0;
  }
  int t;
  if (pol == 0) {
    const uint32_t m = cc[c] | m0[c];
    t = md > 0 ? lowAtLeast(m, fmin) : highAtMost(m, fmin);
  } else {
    uint32_t sU, sD, M;
    sweepMasks(c, sU, sD, M);
    if (md > 0) {
      t = lowAtLeast(sU, fmin);
      if (t < 0) t = highBit0(M & ~below(fmin));
    } else {
      t = highAtMost(sD, fmin);
      if (t < 0) t = lowBit0(M & (below(fmin) | (1u << fmin)));
    }
  }
  tgt[c] = (int8_t)(t >= 0 ? t : fmin);
}

// the floor an idle car with no work goes and waits at, or -1
int parkFloor(int c) {
  if (pol == 2) return zpark[c];
  if (pol == 1) return (c * (S - 1)) / C;
  if (pol == 3) return 0;
  return -1;
}

// which way a car at floor f takes passengers: the way it is already going, or the way it turns
int boardDir(int c, int f) {
  const uint32_t M = cc[c] | mUp[c] | mDn[c];
  const bool aU = (M & above(f)) != 0, aD = (M & below(f)) != 0;
  const int cd = cdir[c];
  if (cd > 0 && aU) return 1;
  if (cd < 0 && aD) return -1;
  bool wU = false, wD = false;
  for (int i = 0; i < qn[f]; i++) {
    if (qd[f * QMAX + i] > f) wU = true;
    else wD = true;
  }
  if (cd >= 0) {
    if (aU || wU) return 1;
    if (aD || wD) return -1;
  } else {
    if (aD || wD) return -1;
    if (aU || wU) return 1;
  }
  return 0;
}

// the first passenger at floor f this car may take, or -1
int nextBoard(int c, int f) {
  const int n = qn[f];
  if (n == 0) return -1;
  if (pol == 0) return 0;
  if (pol == 1) {
    const int bd = boardDir(c, f);
    for (int i = 0; i < n; i++) {
      const int pd = qd[f * QMAX + i] > f ? 1 : -1;
      if (bd == 0 || pd == bd) return i;
    }
    return -1;
  }
  for (int i = 0; i < n; i++)
    if (qc[f * QMAX + i] == c) return i;
  return -1;
}

// does a car standing at floor f have a rider to put down or a passenger it may take
bool hasAction(int c, int f) {
  if ((cc[c] >> f) & 1u) return true;
  return load[c] < CAP && nextBoard(c, f) >= 0;
}

// one rider out, or else one passenger in
bool exchange(int c, int f) {
  const int base = c * CAP;
  if ((cc[c] >> f) & 1u) {
    int k = 0;
    while (rid[base + k] != f) k++;
    for (int j = k; j < (int)load[c] - 1; j++) rid[base + j] = rid[base + j + 1];
    load[c]--;
    bool still = false;
    for (int j = 0; j < load[c]; j++)
      if (rid[base + j] == f) still = true;
    if (!still) cc[c] &= ~(1u << f);
    flashC[c] = FLASH_T;
    return true;
  }
  if (load[c] < CAP) {
    const int i = nextBoard(c, f);
    if (i >= 0) {
      const int d = qd[f * QMAX + i];
      if (pol == 1 && cdir[c] == 0) cdir[c] = d > f ? 1 : -1;
      rid[base + load[c]++] = (uint8_t)d;
      cc[c] |= 1u << d;
      dequeue(f, i);
      flashC[c] = FLASH_T;
      return true;
    }
  }
  return false;
}

// a car at rest: doors if somebody gets out or in, else on to its next stop
void evalIdle(int c) {
  const int f = posC[c] >> 16;
  if (hasAction(c, f)) {
    stateC[c] = 2;
    return;
  }
  int t = pickTarget(c, f);
  if (t < 0) {
    t = parkFloor(c);
    if (t == f) t = -1;
  }
  if (t < 0) return;
  stateC[c] = 1;
  tgt[c] = (int8_t)t;
  mdir[c] = t > f ? 1 : -1;
  spd[c] = 0;
}

void dispatch() {
  if (dirty) {
    dirty = false;
    for (int i = 0; i < MAXS * 2; i++) h1[i] = -1;
    for (int k = 0; k < MAXC; k++) bk[k] = 0;
    for (int f = 0; f < S; f++)
      for (int i = 0; i < qn[f]; i++) qc[f * QMAX + i] = -1;
  }
  wmask = 0;
  for (int f = 0; f < S; f++)
    if (qn[f] > 0) wmask |= 1u << f;
  for (int c = 0; c < MAXC; c++) m0[c] = mUp[c] = mDn[c] = mAny[c] = 0;
  if (pol == 0) {
    // no allocation: every car with room goes for the nearest floor with somebody waiting
    for (int c = 0; c < C; c++)
      if (load[c] < CAP) m0[c] = wmask;
  } else if (pol == 1) {
    for (int f = 0; f < S; f++) {
      bool up = false, dn = false;
      for (int i = 0; i < qn[f]; i++) {
        if (qd[f * QMAX + i] > f) up = true;
        else dn = true;
      }
      for (int dir = 0; dir < 2; dir++) {
        const int idx = f * 2 + dir;
        if (!(dir == 0 ? up : dn)) {
          h1[idx] = -1;
          continue;
        }
        int best = -1, bc = 0x7fffffff;
        for (int c = 0; c < C; c++) {
          const int e = eta1(c, f, dir == 0);
          if (e < bc) {
            bc = e;
            best = c;
          }
        }
        const int cur = h1[idx];
        if (cur >= 0 && cur < C && eta1(cur, f, dir == 0) <= bc + 512) best = cur;
        h1[idx] = (int8_t)best;
        if (dir == 0) mUp[best] |= 1u << f;
        else mDn[best] |= 1u << f;
      }
    }
  } else {
    for (int f = 0; f < S; f++)
      for (int i = 0; i < qn[f]; i++) {
        int pc = qc[f * QMAX + i];
        if (pc < 0 || pc >= C) {
          pc = assignPax(f, qd[f * QMAX + i], true);
          qc[f * QMAX + i] = (int8_t)pc;
          bk[pc]++;
        }
        mAny[pc] |= 1u << f;
      }
  }
  for (int c = 0; c < C; c++) {
    if (stateC[c] == 0) evalIdle(c);
    else if (stateC[c] == 1) retargetMoving(c);
  }
}

void move(int c) {
  const int a = aq, n = spd[c], md = mdir[c];
  const int T = tgt[c] * FU;
  const int rem = md > 0 ? T - posC[c] : posC[c] - T;
  int n2 = n + 1 > NSPD ? NSPD : n + 1;
  while (n2 > 0 && n2 >= n && ((a * n2 * (n2 + 1)) >> 1) > rem) n2--;
  if (n2 < 0) n2 = 0;
  const int dist = n2 * a;
  if (n2 == 0 || dist >= rem) {
    posC[c] = T;
    spd[c] = 0;
    mdir[c] = 0;
    stateC[c] = 0;
    evalIdle(c);
  } else {
    posC[c] += md * dist;
    spd[c] = (uint8_t)n2;
  }
}

void carStep(int c) {
  if (flashC[c] > 0) flashC[c]--;
  const int f = posC[c] >> 16;
  switch (stateC[c]) {
    case 1:
      move(c);
      break;
    case 2:
      doorp[c] += DOOR_STEP;
      if (doorp[c] >= 256) {
        doorp[c] = 256;
        stateC[c] = 3;
        tmr[c] = 0;
        dwell[c] = DWELL_T;
      }
      break;
    case 3:
      if (tmr[c] > 0) {
        tmr[c]--;
      } else if (exchange(c, f)) {
        tmr[c] = XCH_T;
        dwell[c] = DWELL_T;
      } else if (dwell[c] > 0) {
        dwell[c]--;
      } else {
        stateC[c] = 4;
      }
      break;
    case 4:
      if (load[c] < CAP && nextBoard(c, f) >= 0) {
        stateC[c] = 3;
        dwell[c] = DWELL_T;
        break;
      }
      doorp[c] -= DOOR_STEP;
      if (doorp[c] <= 0) {
        doorp[c] = 0;
        stateC[c] = 0;
        evalIdle(c);
      }
      break;
    default:
      break;
  }
}

// ---- the crowd --------------------------------------------------------------------------------------

void arrival() {
  const uint32_t r1 = rnd32();
  const uint32_t thr = waitN >= wcap ? 0u : (uint32_t)(((uint64_t)thrBase * (uint32_t)(wcap - waitN)) / (uint32_t)wcap);
  if (r1 >= thr) return;
  const uint32_t r2 = rnd32();
  const uint32_t r3 = rnd32();
  const int rush = rush16;
  const uint32_t pInter = (uint32_t)(rush <= 32768 ? 2 * rush : 2 * (65536 - rush));
  const int cls = (r2 >> 16) < pInter ? 1 : rush <= 32768 ? 0 : 2;
  const int x = (int)(((r3 & 0xffffu) * (uint32_t)(S - 1)) >> 16);
  int o, d;
  if (cls == 0) {
    o = 0;
    d = 1 + x;
  } else if (cls == 2) {
    o = 1 + x;
    d = 0;
  } else {
    o = (int)(((r3 & 0xffffu) * (uint32_t)S) >> 16);
    d = (int)(((r3 >> 16) * (uint32_t)(S - 1)) >> 16);
    if (d >= o) d++;
  }
  if (qn[o] >= QMAX) return;
  int pc = -1;
  if (pol >= 2) {
    pc = assignPax(o, d, false);
    if (pc < 0 || bk[pc] >= QB) return;
  }
  enqueue(o, d, pc);
}

void tick() {
  arrival();
  if (tickN % EPOCH == 0) dispatch();
  for (int c = 0; c < C; c++) carStep(c);
  tickN++;
}

// The knobs, as whole numbers the sim reads
void retune() {
  const int p = clampi(PFMath::ifloor(kPolicy), 0, 3);
  const int cars = clampi(PFMath::ifloor(kCars + 0.5f), 1, MAXC);
  const float rush = kRush < 0.0f ? 0.0f : kRush > 1.0f ? 1.0f : kRush;
  const int s = clampi(PFMath::ifloor(kStoreys + 0.5f), 8, MAXS);
  rush16 = PFMath::ifloor(rush * 65536.0f);
  bool fresh = false;
  if (s != S) {
    reset(s);
    setCars(cars, true);
    fresh = true;
  } else if (cars != C) {
    setCars(cars, false);
  }
  if (p != pol) {
    pol = p;
    dirty = true;
  }
  if (!ready || fresh) {
    ready = true;
    dispatch();
    for (int k = 0; k < PRE_TICKS; k++) tick();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kPolicy, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &kCars, 1.0f, 6.0f, 5.0f / 48.0f);
  PFParams::apply(input, 2, &kRush, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &kStoreys, 8.0f, 32.0f, 24.0f / 48.0f);
  retune();
  acc += (int32_t)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= TICK_US && steps < MAX_STEPS) {
    acc -= TICK_US;
    tick();
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

// ---- the picture ----------------------------------------------------------------------------------

constexpr int SH0 = 15;  // first shaft's left rail
constexpr int PITCH = 8;  // a shaft: rail, six LED of car, rail
const int WALL[3] = {11, 16, 36};
const int LOBBY[3] = {22, 28, 54};
const int SLAB[3] = {30, 38, 68};
const int LANE[3] = {4, 6, 13};
const int RAIL[3] = {18, 40, 68};
const int TICKC[3] = {54, 100, 150};
const int BODY[3] = {214, 132, 28};
const int BODY_HOT[3] = {255, 190, 70};
const int INTR[3] = {112, 68, 13};
const int DOOR[3] = {170, 104, 20};
const int OPEN[3] = {255, 246, 212};

inline void put(int x, int y, int r, int g, int b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int p = (y * W + x) * 3;
  fb[p] = (uint8_t)r;
  fb[p + 1] = (uint8_t)g;
  fb[p + 2] = (uint8_t)b;
}
// colour r, g, b over the LED with weight a of 256
inline void over(int x, int y, int r, int g, int b, int a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int p = (y * W + x) * 3;
  fb[p] = (uint8_t)(fb[p] + (((r - fb[p]) * a) >> 8));
  fb[p + 1] = (uint8_t)(fb[p + 1] + (((g - fb[p + 1]) * a) >> 8));
  fb[p + 2] = (uint8_t)(fb[p + 2] + (((b - fb[p + 2]) * a) >> 8));
}
inline void plus(int x, int y, int r, int g, int b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int p = (y * W + x) * 3;
  fb[p] = (uint8_t)imin(255, fb[p] + r);
  fb[p + 1] = (uint8_t)imin(255, fb[p + 1] + g);
  fb[p + 2] = (uint8_t)imin(255, fb[p + 2] + b);
}
// the dot a passenger or rider makes: 2 by 2 LED in the colour of its destination floor
void dot(int x, int y, int d) {
  const int k = rampIdx[d] * 3;
  const int r = RAMP[k], g = RAMP[k + 1], b = RAMP[k + 2];
  for (int j = 0; j < 2; j++)
    for (int i = 0; i < 2; i++) put(x + i, y + j, r, g, b);
}

void drawBuilding() {
  bool used[6] = {false, false, false, false, false, false};
  for (int c = 0; c < C; c++) used[shaftOf[c]] = true;
  // wall, lobby, slabs
  for (int f = 0; f < S; f++) {
    for (int r = slab[f]; r < slab[f + 1]; r++) {
      const int y = 127 - r;
      const int* wc = f == 0 ? LOBBY : WALL;
      const bool line = r == slab[f];
      for (int x = 0; x < W; x++) {
        if (line) put(x, y, f == 0 ? 70 : SLAB[0], f == 0 ? 50 : SLAB[1], f == 0 ? 38 : SLAB[2]);
        else put(x, y, wc[0], wc[1], wc[2]);
      }
    }
  }
  // shafts
  for (int j = 0; j < 6; j++) {
    const int x0 = SH0 + PITCH * j;
    const int k = used[j] ? 256 : 96;
    for (int f = 0; f < S; f++)
      for (int r = slab[f]; r < slab[f + 1]; r++) {
        const int y = 127 - r;
        const bool tk = r == slab[f];
        for (int x = 1; x <= 6; x++) put(x0 + x, y, LANE[0], LANE[1], LANE[2]);
        const int* rc = tk ? TICKC : RAIL;
        over(x0, y, rc[0], rc[1], rc[2], k);
        over(x0 + 7, y, rc[0], rc[1], rc[2], k);
      }
  }
  // zoned: each car's band of floors tinted in its shaft
  if (pol == 2)
    for (int c = 0; c < C; c++) {
      const int x0 = SH0 + PITCH * shaftOf[c] + 1;
      const int k = rampIdx[(zlo[c] + zhi[c]) >> 1] * 3;
      for (int r = slab[zlo[c]] + 1; r < slab[zhi[c] + 1]; r++)
        for (int col = 0; col < 6; col++) over(x0 + col, 127 - r, RAMP[k], RAMP[k + 1], RAMP[k + 2], 40);
    }
  // the waiting strip
  for (int f = 0; f < S; f++) {
    const int n = qn[f];
    const int fh = slab[f + 1] - slab[f];
    const int tint = imin(255, (n * 255) / QMAX);
    if (n > 0) {
      for (int r = slab[f] + 1; r < slab[f + 1]; r++)
        for (int x = 0; x < 12; x++) plus(x, 127 - r, (tint * 70) >> 8, (tint * 26) >> 8, 0);
      // the call lamp
      const int lh = fh >= 7 ? 3 : 2;
      for (int j = 0; j < lh; j++)
        for (int i = 0; i < 2; i++) put(12 + i, 127 - (slab[f] + 1 + j), 255, 150, 30);
    }
    const bool wide = fh >= 7;
    const int ncol = wide ? 4 : 6;
    const int rows = wide ? (fh - 1) / 3 : 1;
    const int slots = imin(n, ncol * rows);
    for (int s = 0; s < slots; s++) {
      const int col = s % ncol, row = s / ncol;
      const int x = wide ? 10 - 3 * col : 10 - 2 * col;
      const int r = slab[f] + 1 + 3 * row;
      dot(x, 127 - (r + 1), qd[f * QMAX + s]);
    }
  }
}

void drawCar(int c) {
  // between two ticks a moving car is carried on by its speed
  int pos = posC[c];
  if (stateC[c] == 1 && spd[c] > 0) {
    const int ext = (spd[c] * aq * acc) / TICK_US;
    const int T = tgt[c] * FU;
    pos += mdir[c] * ext;
    if (mdir[c] > 0 ? pos > T : pos < T) pos = T;
  }
  const int i = pos >> 16, frac = pos & 0xffff;
  const int r8 = slab[i] * 256 + (((slab[i + 1] - slab[i]) * 256 * frac) >> 16);
  const int botQ = r8 + 256;
  const int carH = imax(3, (128 / S) - 1);
  const int B = botQ >> 8, fr = botQ & 255;
  const int x0 = SH0 + PITCH * shaftOf[c] + 1;
  const int dp = doorp[c];
  const bool hot = flashC[c] > 0;
  const int* bc = hot ? BODY_HOT : BODY;
  const int ir0 = carH >= 5 ? 1 : 0, ir1 = carH - 2;
  const int nrows = ir1 - ir0 + 1;
  const int R = imax(1, (nrows + 1) / 3);
  const int ns = imin(CAP, 2 * R);
  const int ld = load[c];
  // the car lights its shaft: a soft glow above and below
  const int G = imin(40, 12 + 2 * carH);
  int gr = 170, gg = 100, gb = 20;
  if (ld > 0) {
    int sr = 0, sg = 0, sb = 0;
    for (int q = 0; q < ld; q++) {
      const int k = rampIdx[rid[c * CAP + q]] * 3;
      sr += RAMP[k];
      sg += RAMP[k + 1];
      sb += RAMP[k + 2];
    }
    const int w = ld * 20;  // how far the glow takes the colour of the load, of 256
    gr += (((sr / ld) - gr) * w) >> 8;
    gg += (((sg / ld) - gg) * w) >> 8;
    gb += (((sb / ld) - gb) * w) >> 8;
  }
  for (int k = 1; k <= G; k++) {
    const int t = G - k + 1;
    const int a = (t * t * 150) / (G * G);
    const int y0 = B - k, y1 = B + carH - 1 + k;
    for (int col = 0; col < 6; col++) {
      over(x0 + col, 127 - y0, gr, gg, gb, a);
      over(x0 + col, 127 - y1, gr, gg, gb, a);
    }
  }
  // a wake behind a car that is moving fast
  const int wl = spd[c] >> 2;
  for (int k = 1; k <= wl; k++) {
    const int y = 127 - (mdir[c] > 0 ? B - k : B + carH - 1 + k);
    const int a = ((wl - k + 1) * 64) / (wl + 1);
    for (int col = 0; col < 6; col++) over(x0 + col, y, 190, 112, 22, a);
  }
  for (int j = 0; j <= carH; j++) {
    const int cov = j == 0 ? 256 - fr : j == carH ? fr : 256;
    if (cov <= 0) continue;
    const int br = imin(j, carH - 1);
    const int y = 127 - (B + j);
    const bool frame = carH >= 5 ? (br == 0 || br == carH - 1) : br == carH - 1;
    for (int col = 0; col < 6; col++) {
      int r, g, b;
      if (frame) {
        r = bc[0];
        g = bc[1];
        b = bc[2];
      } else if (col < 2) {
        r = DOOR[0] + (((OPEN[0] - DOOR[0]) * dp) >> 8);
        g = DOOR[1] + (((OPEN[1] - DOOR[1]) * dp) >> 8);
        b = DOOR[2] + (((OPEN[2] - DOOR[2]) * dp) >> 8);
      } else {
        r = INTR[0];
        g = INTR[1];
        b = INTR[2];
        // the dots of the riders: two columns, rows from the floor up
        const int rel = br - ir0;
        if (rel >= 0 && rel % 3 < 2 && (rel / 3) < R) {
          const int s = ((rel / 3) << 1) | (col >= 4 ? 1 : 0);
          const int idx = (s * CAP) / (2 * R);
          if (s < ns && idx < ld) {
            const int k = rampIdx[rid[c * CAP + idx]] * 3;
            r = RAMP[k];
            g = RAMP[k + 1];
            b = RAMP[k + 2];
          }
        }
      }
      over(x0 + col, y, r, g, b, cov);
    }
  }
  // light from the open doors on the rail beside the car
  if (dp > 0)
    for (int j = 1; j < carH - 1; j++) plus(x0 - 1, 127 - (B + j), (dp * 70) >> 8, (dp * 56) >> 8, (dp * 28) >> 8);
}

void drawIdleShafts() {
  bool used[6] = {false, false, false, false, false, false};
  for (int c = 0; c < C; c++) used[shaftOf[c]] = true;
  const int carH = imax(3, (128 / S) - 1);
  for (int j = 0; j < 6; j++) {
    if (used[j]) continue;
    for (int q = 0; q < carH; q++)
      for (int col = 1; col <= 6; col++) put(SH0 + PITCH * j + col, 127 - (1 + q), 34, 22, 9);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!fb || !ready) {
    PFCanvas::present();
    return;
  }
  drawBuilding();
  drawIdleShafts();
  for (int c = 0; c < C; c++) drawCar(c);
  for (int y = 0; y < FRAME_H; y++) {
    int p = y * W * 3;
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
  PFCanvas::present();
}
}  // namespace LiftBank
