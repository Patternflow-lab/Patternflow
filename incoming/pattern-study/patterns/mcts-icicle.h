// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: MCTS Icicle
// Author:  patternflow-lab
// Lineage: Monte Carlo tree search with the UCT rule (Levente Kocsis and Csaba Szepesvari, 2006, year from memory; Remi Coulom named Monte Carlo tree search the same year, from memory); the icicle plot of a hierarchy (Joseph Kruskal and James Landwehr, 1983, year from memory); the hidden game and the drawing original, pattern round 333
// Twin:    incoming/pattern-study/patterns/mcts-icicle.js (the JavaScript is the source of truth)
//
// The device's copy of MCTS Icicle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Nothing after setup() is a float or a libm call. setup() builds four
// tables by integer steps (ln N in Q12 and square roots for 0..1023, the 49
// exploration constants, a 256-step colour ramp) and takes 42 KB from PFMem
// for the node pool of 2048. A playout is a walk of at most eight levels, at
// each level ln N from the table and, per child, one table reciprocal square
// root and one multiply; 450 a second run by an integer accumulator of dt,
// 7 or 8 a frame at 60 fps. Each frame walks only the nodes four LEDs wide or
// more (a few hundred at most) into a list of bands per level, paints each
// level once into a 64-LED line, and a LED is then a line read, one shade
// multiply per channel and a test against the gold edge. The first frame runs
// 600 playouts so the tree is grown when it is first drawn, and the next three
// 200 more each; a Branch turn adds 200 a frame for six frames; a commit walks
// the pool once.
// Statics come to about 22 KB. The clocks count microseconds.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MctsIcicle {
const char* NAME = "MCTS Icicle";
const char* const KNOB_LABELS[4] = {"Explore", "Branch", "Prune", "Noise"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int QW = (FRAME_W + 1) * 256;  // the width the bands share in 1/256 LED; the last gap falls off the panel
constexpr int NMAX = 2048;               // node pool, node 0 is the root
constexpr int DMAX = 8;                  // levels the panel can show
constexpr int32_t US_PER_PLAYOUT = 2222; // 450 playouts a second
constexpr int32_t TRANS_US = 800000;     // a commit opens over 0.8 s
constexpr int32_t EASE_US = 500000;      // rows ease to their shares
constexpr int EXPAND_N = 2;
constexpr int MINW = 4 * 256;            // a band narrower than this is dust
constexpr int ENTRY_CAP = 96;
constexpr int CGAIN = 40;
constexpr int DUST = 112;
constexpr int RGAIN = 6;
constexpr int ROOTW = 8 * 256, BANDW = 16 * 256, FOGW = 3 * 256, EMPTYW = 128;
constexpr int NE = (DMAX + 1) * ENTRY_CAP;
constexpr int LN2 = 2839;
constexpr uint8_t GOLD_R = 255, GOLD_G = 186, GOLD_B = 36;

// knobs, opening where the Lab opens them
float kExplore = 0.0f;
float kBranch = 2.0f;
float kPrune = 0.0f;
float kNoise = 0.06f;

uint16_t LN[1024];   // ln i in Q12
uint16_t SQ[1024];   // sqrt(i) in Q4
uint16_t RS[1024];   // 2^15 / sqrt(i)
int32_t CEXP[49];    // the exploration constant in Q12
uint8_t RAMP[256 * 3];

// the node pool: visits, reward sums and means (Q12), hashes, child block, subtree height, free list
int32_t* nv = nullptr;
int32_t* sv = nullptr;
int32_t* mm = nullptr;
uint32_t* hh = nullptr;
int16_t* chb = nullptr;
uint8_t* ht = nullptr;
int16_t* fnext = nullptr;
bool memOk = false;
int fhead = -1;

int nB = 0, nD = 0, c12 = 0, nzAmp = 0, budget = 0;
int32_t acc = 0, since = 0, pend = 0;
uint32_t ctr = 0;
bool full = false, trans = false;
int32_t tus = 0;
int pick = 0, ease = 0, ref = 2048;
int16_t path[16], stk[256], walk[256], lev[256];

// this frame's bands: per level, left to right
int16_t ex0[NE], ex1[NE];
uint8_t eci[NE], ekd[NE], ebr[NE];
int ecount[DMAX + 1], chainNode[DMAX + 1], wq[DMAX + 1];
int32_t dstk[64 * 5 * 2];
// last frame's edges in LEDs and colours, per entry
int8_t hx0[NE], hx1[NE];
uint8_t hci[NE];
int hcount[DMAX + 1];
int cx0[DMAX + 1], cx1[DMAX + 1], cf[DMAX + 1], yb[DMAX + 2];
uint8_t line[(DMAX + 1) * FRAME_W * 3];

inline uint32_t mix(uint32_t h, uint32_t k) {
  uint32_t x = h ^ ((k + 1u) * 0x9e3779b9u);
  x = (x ^ (x >> 16)) * 0x85ebca6bu;
  x = (x ^ (x >> 13)) * 0xc2b2ae35u;
  return x ^ (x >> 16);
}

// what a move adds to the quality it inherits: mostly small, now and then a jackpot or a trap
inline int delta(uint32_t h) {
  const uint32_t t = h & 63u;
  if (t == 0) return 2600;
  if (t == 1) return -2600;
  return ((int)((h >> 8) & 0xffffu) - 32768) >> 5;
}

inline int rsq(int n) {
  if (n < 1024) return RS[n];
  const int s = (23 - __builtin_clz((uint32_t)n)) >> 1;
  return RS[n >> (2 * s)] >> s;
}

// ln N and the square root of x for any size: shifted into the tables by their bit length
inline int lnq(int n) {
  if (n < 1024) return LN[n];
  const int s = 22 - __builtin_clz((uint32_t)n);
  return LN[n >> s] + s * LN2;
}

inline int sqrtq(int x) {
  if (x < 1024) return SQ[x] >> 4;
  const int s = (23 - __builtin_clz((uint32_t)x)) >> 1;
  return ((int)SQ[x >> (2 * s)] << s) >> 4;
}

void restart(int b_) {
  nB = b_;
  const int nb = (NMAX - 1) / nB;
  for (int b = 0; b < nb; b++) fnext[b] = (int16_t)(b + 1 < nb ? b + 1 : -1);
  fhead = 0;
  nv[0] = 0;
  sv[0] = 0;
  mm[0] = 0;
  hh[0] = esp_random();
  chb[0] = -1;
  ht[0] = 0;
  since = 0;
  full = false;
  trans = false;
}

// the children of node i, all at once, from the free list
bool expand(int i, int L) {
  if (fhead < 0) {
    full = true;
    return false;
  }
  const int b = fhead;
  fhead = fnext[b];
  chb[i] = (int16_t)b;
  const int base = 1 + b * nB;
  for (int k = 0; k < nB; k++) {
    const int j = base + k;
    nv[j] = 0;
    sv[j] = 0;
    mm[j] = 0;
    hh[j] = mix(hh[i], (uint32_t)k);
    chb[j] = -1;
    ht[j] = 0;
  }
  for (int d = 0; d <= L; d++) {
    const int p = path[d];
    if (ht[p] < L + 1 - d) ht[p] = (uint8_t)(L + 1 - d);
  }
  return true;
}

void freeSubtree(int i) {
  int sp = 0;
  stk[sp++] = (int16_t)i;
  while (sp > 0) {
    const int n = stk[--sp];
    const int b = chb[n];
    if (b < 0) continue;
    const int base = 1 + b * nB;
    for (int k = 0; k < nB; k++)
      if (chb[base + k] >= 0) stk[sp++] = (int16_t)(base + k);
    chb[n] = -1;
    fnext[b] = (int16_t)fhead;
    fhead = b;
  }
}

// one playout: select by UCT, grow a leaf, play the game out, back the reward up
void playout() {
  const int HZ = nD + 2;
  int node = 0, L = 0, sum = 0, q = 0;
  path[0] = 0;
  while (L < nD - 1) {
    if (chb[node] < 0 && !(nv[node] >= EXPAND_N && expand(node, L))) break;
    const int base = 1 + chb[node] * nB;
    // UCT: mean + c sqrt(ln N) / sqrt(n), the first factor once a level, the second from a table
    const int cs = (c12 * sqrtq(lnq(nv[node]) << 12)) >> 12;
    int best = base, bestU = -2147483647;
    for (int k = 0; k < nB; k++) {
      const int j = base + k, n = nv[j];
      if (n == 0) {
        best = j;
        break;
      }
      const int u = mm[j] + ((cs * rsq(n)) >> 15);
      if (u > bestU) {
        bestU = u;
        best = j;
      }
    }
    node = best;
    L++;
    path[L] = (int16_t)node;
    q = ((3 * q) >> 2) + delta(hh[node]);
    sum += q;
    if (nv[node] == 0) break;
  }
  uint32_t h = hh[node], r = mix(h, ctr);
  for (int l = L + 1; l <= HZ; l++) {
    r = mix(r, (uint32_t)l);
    h = mix(h, ((r >> 16) * (uint32_t)nB) >> 16);
    q = ((3 * q) >> 2) + delta(h);
    sum += q;
  }
  const uint32_t r32 = esp_random();
  const int tri = (int)(r32 & 0xffffu) + (int)(r32 >> 16) - 65535;
  int reward = 2048 + (sum * RGAIN) / (HZ * 16) + ((tri * nzAmp) >> 16);
  reward = reward < 0 ? 0 : reward > 4095 ? 4095 : reward;
  for (int d = 0; d <= L; d++) {
    const int p = path[d];
    nv[p]++;
    sv[p] += reward;
    mm[p] = sv[p] / nv[p];
  }
  since++;
  ctr++;
}

// the most visited child of node i, the first of equals
int mostVisited(int i) {
  if (chb[i] < 0) return -1;
  const int base = 1 + chb[i] * nB;
  int best = -1, bn = 0;
  for (int k = 0; k < nB; k++)
    if (nv[base + k] > bn) {
      bn = nv[base + k];
      best = base + k;
    }
  return best;
}

// the child of n the gold chain goes through: the most visited, unless the one it
// went through last frame trails it by no more than one visit and a sixteenth, so
// two near-equal siblings do not trade the gold from frame to frame
int chainChild(int n, int prev) {
  const int best = mostVisited(n);
  if (best < 0 || prev <= 0) return best;
  const int base = 1 + chb[n] * nB;
  if (prev >= base && prev < base + nB && nv[prev] + 2 + (nv[best] >> 4) > nv[best]) return prev;
  return best;
}

// the search commits to child c: its subtree becomes the tree and the rows move up one
void reroot(int c) {
  const int b0 = chb[0], base = 1 + b0 * nB;
  for (int k = 0; k < nB; k++)
    if (base + k != c) freeSubtree(base + k);
  nv[0] = nv[c];
  sv[0] = sv[c];
  mm[0] = mm[c];
  hh[0] = hh[c];
  chb[0] = chb[c];
  ht[0] = ht[c];
  fnext[b0] = (int16_t)fhead;
  fhead = b0;
  const int HZ = nD + 2;
  int f = 4096, tot = 0;
  for (int l = 0; l < HZ; l++) {
    tot += f;
    f = (3 * f) >> 2;
  }
  const int off = (((delta(hh[0]) * tot) >> 12) * RGAIN) / (HZ * 16);
  int sp = 0;
  stk[sp++] = 0;
  while (sp > 0) {
    const int n = stk[--sp];
    const int v = nv[n];
    if (v > 0) {
      int m = (sv[n] - v * off) / v;
      m = m < 0 ? 0 : m;
      const int v2 = (v + 1) >> 1;
      nv[n] = v2;
      sv[n] = m * v2;
      mm[n] = m;
    }
    const int b = chb[n];
    if (b >= 0)
      for (int k = 0; k < nB; k++) stk[sp++] = (int16_t)(1 + b * nB + k);
  }
  wq[0] = ROOTW;
  for (int L = 1; L < nD - 1; L++) wq[L] = wq[L + 1];
  wq[nD - 1] = EMPTYW;
  since = 0;
  full = false;
}

// the levels below a new, smaller depth go back to the pool
void prune() {
  int sp = 0;
  walk[sp] = 0;
  lev[sp++] = 0;
  while (sp > 0) {
    sp--;
    const int n = walk[sp], L = lev[sp], b = chb[n];
    if (b < 0) continue;
    if (L >= nD - 1) {
      freeSubtree(n);
      ht[n] = 0;
      continue;
    }
    if (ht[n] > nD - 1 - L) ht[n] = (uint8_t)(nD - 1 - L);
    for (int k = 0; k < nB; k++) {
      walk[sp] = (int16_t)(1 + b * nB + k);
      lev[sp++] = (int16_t)(L + 1);
    }
  }
}

// count playouts; a commit waits for its band to open unless instant
void search(int count, bool instant) {
  for (int i = 0; i < count; i++) {
    if (trans) return;
    playout();
    if (since >= budget || full) {
      const int c = chainChild(0, chainNode[1]);
      if (c < 0) {
        since = 0;
        full = false;
      } else if (instant) {
        reroot(c);
      } else {
        pick = c;
        trans = true;
        tus = 0;
      }
    }
  }
}

// an edge at r (1/256 LED) drawn last frame at LED p stays there while r is
// within 200/256 of it
inline int stick(int r, int p) {
  const int d = r - p * 256;
  return d > -200 && d < 200 ? p : (r + 128) >> 8;
}

// walk the tree once, left to right, into a list of bands per level, and say
// how tall each level's row wants to be. kind 0 dust, 1 band, 2 band on the
// chain, +4 outside the band a commit opens
void layout(int us, bool snap) {
  int e = 0;
  if (trans) {
    int s = (tus * 256) / TRANS_US;
    s = s > 256 ? 256 : s;
    e = (s * s * (768 - 2 * s)) >> 16;
  }
  ease = e;
  int rf = nv[0] > 0 ? mm[0] : 2048;
  if (trans && nv[pick] > 0) rf += ((mm[pick] - rf) * e) >> 8;
  ref = rf;

  int n = 0;
  for (int L = 0; L < nD; L++) {
    chainNode[L] = n;
    ecount[L] = 0;
    n = n >= 0 ? chainChild(n, chainNode[L + 1]) : -1;
  }
  const int pk = trans ? pick : -1;
  dstk[0] = 0;
  dstk[1] = 0;
  dstk[2] = QW;
  dstk[3] = 0;
  dstk[4] = trans ? 4 : 0;
  int sp = 5;
  while (sp > 0) {
    sp -= 5;
    const int i = dstk[sp], a = dstk[sp + 1], w = dstk[sp + 2], L = dstk[sp + 3], out = dstk[sp + 4];
    const int mean = nv[i] > 0 ? mm[i] : rf;
    int ci = 128 + (((mean - rf) * CGAIN) >> 6);
    ci = ci < 0 ? 0 : ci > 255 ? 255 : ci;
    if (w >= MINW) {
      if (ecount[L] < ENTRY_CAP) {
        const int k = L * ENTRY_CAP + ecount[L]++;
        ex0[k] = (int16_t)a;
        ex1[k] = (int16_t)(a + w);
        eci[k] = (uint8_t)ci;
        ekd[k] = (uint8_t)((i == chainNode[L] ? 2 : 1) | out);
      }
      const int b = chb[i];
      if (b < 0 || L >= nD - 1) continue;
      const int base = 1 + b * nB;
      int T = 0;
      for (int k = 0; k < nB; k++) T += nv[base + k];
      int cum = T;
      for (int k = nB - 1; k >= 0 && T > 0; k--) {
        const int j = base + k, c0 = cum - nv[j];
        if (nv[j] > 0) {
          const int x0 = a + (w * c0) / T;
          dstk[sp] = j;
          dstk[sp + 1] = x0;
          dstk[sp + 2] = a + (w * cum) / T - x0;
          dstk[sp + 3] = L + 1;
          dstk[sp + 4] = L == 0 && trans ? (j == pk ? 0 : 4) : out;
          sp += 5;
        }
        cum = c0;
      }
    } else if (nv[i] > 0) {
      // dust: a faint run on this level and the two below as far as its subtree
      // reaches, half as bright a level down, merged with dust of a like colour beside it
      int Lend = L + ht[i];
      if (Lend > L + 2) Lend = L + 2;
      if (Lend > nD - 1) Lend = nD - 1;
      int br = DUST;
      for (int M = L; M <= Lend; M++) {
        const int c = ecount[M];
        const int last = M * ENTRY_CAP + c - 1;
        const int d = c > 0 ? (int)eci[last] - ci : 0;
        if (c > 0 && ekd[last] == out && ebr[last] == br && ex1[last] >= a - 8 && d < 64 && d > -64) {
          ex1[last] = (int16_t)(a + w);
        } else if (c < ENTRY_CAP) {
          const int k = M * ENTRY_CAP + ecount[M]++;
          ex0[k] = (int16_t)a;
          ex1[k] = (int16_t)(a + w);
          ekd[k] = (uint8_t)out;
          eci[k] = (uint8_t)ci;
          ebr[k] = (uint8_t)br;
        }
        br >>= 1;
      }
    }
  }

  // an edge steps to the next LED only once its share has gone most of the way
  // there, and a colour only once it has moved three steps, so a band whose edge
  // sits on half an LED does not shimmer from one frame to the next
  for (int L = 0; L < nD; L++) {
    const int c = ecount[L], hc = snap || trans ? 0 : hcount[L];
    hcount[L] = trans ? 0 : c;
    if (trans) continue;
    int lastRaw = -1, lastPix = 0;
    for (int q = 0; q < c; q++) {
      const int k = L * ENTRY_CAP + q;
      const int r0 = ex0[k], r1 = ex1[k];
      const int p0 = r0 == lastRaw ? lastPix : stick(r0, q < hc ? hx0[k] : -100);
      const int p1 = stick(r1, q < hc ? hx1[k] : -100);
      lastRaw = r1;
      lastPix = p1;
      hx0[k] = (int8_t)p0;
      hx1[k] = (int8_t)p1;
      ex0[k] = (int16_t)(p0 * 256);
      ex1[k] = (int16_t)(p1 * 256);
      const int d = (int)eci[k] - (int)hci[k];
      if (q < hc && d < 3 && d > -3) eci[k] = hci[k];
      hci[k] = eci[k];
    }
  }

  // each row grows toward its share: tall where there are bands, thin where only dust
  if (trans) return;
  const int k8 = (us * 256) / EASE_US;
  for (int L = 0; L < nD; L++) {
    int tgt = EMPTYW;
    if (L == 0) {
      tgt = ROOTW;
    } else {
      for (int q = 0; q < ecount[L]; q++) {
        if (ekd[L * ENTRY_CAP + q] & 3) {
          tgt = BANDW;
          break;
        }
        tgt = FOGW;
      }
    }
    wq[L] = snap ? tgt : wq[L] + (((tgt - wq[L]) * k8) >> 8);
  }
}

void setup() {
  // ln and square-root tables by integer steps, the same numbers the JavaScript builds
  LN[0] = 0;
  for (int i = 1; i < 1024; i++) {
    int e = 0;
    while (i >> (e + 1)) e++;
    uint32_t y = ((uint32_t)i << 15) >> e;
    int f = 0;
    for (int b = 0; b < 12; b++) {
      y = (y * y) >> 15;
      f <<= 1;
      if (y >= 65536u) {
        y >>= 1;
        f |= 1;
      }
    }
    LN[i] = (uint16_t)((((e << 12) + f) * LN2) / 4096);
  }
  int r = 0;
  for (int i = 0; i < 1024; i++) {
    while ((r + 1) * (r + 1) <= i * 256) r++;
    SQ[i] = (uint16_t)r;
  }
  RS[0] = 32768;
  r = 0;
  for (int n = 1; n < 1024; n++) {
    while ((r + 1) * (r + 1) <= n * 65536) r++;
    RS[n] = (uint16_t)(8388608 / r);
  }
  CEXP[24] = 3686;
  for (int i = 23; i >= 0; i--) CEXP[i] = (CEXP[i + 1] * 59802) >> 16;
  for (int i = 25; i <= 48; i++) CEXP[i] = (CEXP[i - 1] * 68386) >> 16;
  // value ramp: deep indigo, blue, teal, mint, cream, amber, near white
  static const int STOPS[9][4] = {
      {0, 26, 10, 72},     {56, 46, 30, 150},  {100, 18, 96, 172},   {135, 0, 150, 156},  {165, 56, 200, 150},
      {188, 232, 214, 120}, {212, 255, 160, 30}, {238, 255, 214, 140}, {255, 255, 244, 224},
  };
  for (int s = 0; s < 8; s++) {
    const int* a = STOPS[s];
    const int* b = STOPS[s + 1];
    for (int i = a[0]; i <= b[0]; i++) {
      const int t = ((i - a[0]) * 256) / (b[0] - a[0]);
      for (int c = 0; c < 3; c++) RAMP[i * 3 + c] = (uint8_t)(a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8));
    }
  }
  if (!nv) {
    nv = (int32_t*)PFMem::alloc(NMAX * sizeof(int32_t));
    sv = (int32_t*)PFMem::alloc(NMAX * sizeof(int32_t));
    mm = (int32_t*)PFMem::alloc(NMAX * sizeof(int32_t));
    hh = (uint32_t*)PFMem::alloc(NMAX * sizeof(uint32_t));
    chb = (int16_t*)PFMem::alloc(NMAX * sizeof(int16_t));
    ht = (uint8_t*)PFMem::alloc(NMAX);
    fnext = (int16_t*)PFMem::alloc(NMAX * sizeof(int16_t));
  }
  memOk = nv && sv && mm && hh && chb && ht && fnext;
  nB = 0;
  nD = 0;
  acc = 0;
  pend = 0;
  ctr = 0;
  trans = false;
  for (int L = 0; L <= DMAX; L++) chainNode[L] = hcount[L] = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kExplore, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kBranch, 2.0f, 5.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &kPrune, 0.0f, 5.0f, 5.0f / 48.0f);
  PFParams::apply(input, 3, &kNoise, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!memOk) return;
  const float ex = PFMath::clamp(kExplore, -1.0f, 1.0f);
  int b = PFMath::ifloor(kBranch + 0.5f);
  b = b < 2 ? 2 : b > 5 ? 5 : b;
  int d = DMAX - PFMath::ifloor(kPrune + 0.5f);
  d = d < 3 ? 3 : d > DMAX ? DMAX : d;
  const float nz = PFMath::clamp01(kNoise);
  c12 = CEXP[PFMath::ifloor((ex + 1.0f) * 24.0f + 0.5f)];
  nzAmp = PFMath::ifloor(nz * 48.0f + 0.5f) * 85;
  const bool first = nB == 0;
  bool snap = false;
  if (d != nD) {
    nD = d;
    budget = 500 + 220 * d;
    snap = true;
    if (!first) {
      trans = false;
      prune();
    }
  }
  // a new branching starts a new game: 600 playouts at once on the first frame and
  // 600 more over the next three, and after a turn 1200 more than the clock gives, 200 a frame
  if (b != nB) {
    restart(b);
    pend = first ? 600 : 1200;
    if (first) search(600, true);
    snap = true;
  }
  if (pend > 0) {
    const int n = pend < 200 ? pend : 200;
    pend -= n;
    search(n, true);
    snap = true;
  }

  int us = (int)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  if (trans) {
    tus += us;
    if (tus >= TRANS_US) {
      trans = false;
      reroot(pick);
    }
  } else {
    acc += us;
    const int n = acc / US_PER_PLAYOUT;
    acc -= n * US_PER_PLAYOUT;
    search(n, false);
  }
  layout(us, snap);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!memOk || nB == 0) {
    PFCanvas::present();
    return;
  }
  const int e = ease;

  // the commit's zoom: the chosen band [ca, ca + cw) opens to the full width
  int A = 0, sc = 4096;
  if (trans) {
    const int base = 1 + chb[0] * nB;
    int T = 0, cum = 0;
    for (int k = 0; k < nB; k++) T += nv[base + k];
    for (int k = 0; base + k < pick; k++) cum += nv[base + k];
    const int ca = (QW * cum) / T;
    const int cw = (QW * (cum + nv[pick])) / T - ca;
    A = (ca * e) >> 8;
    sc = (QW << 12) / (QW + (((cw - QW) * e) >> 8));
  }
  const int fade = 256 - e;

  // each level's bands into one line of LEDs; the last LED of a band is its gap, dust has none
  for (int L = 0; L < nD; L++) {
    uint8_t* lb = line + L * FRAME_W * 3;
    cx0[L] = cx1[L] = 0;
    for (int x = 0; x < FRAME_W * 3; x++) lb[x] = 0;
    for (int q = 0; q < ecount[L]; q++) {
      const int k = L * ENTRY_CAP + q;
      int x0 = ex0[k], x1 = ex1[k];
      if (trans) {
        x0 = ((x0 - A) * sc) >> 12;
        x1 = ((x1 - A) * sc) >> 12;
      }
      const int kd = ekd[k] & 3;
      int p0 = (x0 + 128) >> 8, p1 = (x1 + 128) >> 8;
      if (kd) p1--;
      if (p1 - p0 < (kd ? 1 : 2)) continue;
      p0 = p0 < 0 ? 0 : p0;
      p1 = p1 > FRAME_W ? FRAME_W : p1;
      if (p1 <= p0) continue;
      int f = (ekd[k] & 4) ? fade : 256;
      if (!kd) f = (f * ebr[k]) >> 8;
      const int ci = (kd ? eci[k] : 40 + (eci[k] >> 1)) * 3;
      const uint8_t r = (uint8_t)((RAMP[ci] * f) >> 8), g = (uint8_t)((RAMP[ci + 1] * f) >> 8), bl = (uint8_t)((RAMP[ci + 2] * f) >> 8);
      for (int x = p0; x < p1; x++) {
        lb[x * 3] = r;
        lb[x * 3 + 1] = g;
        lb[x * 3 + 2] = bl;
      }
      if (kd == 2) {
        cx0[L] = p0;
        cx1[L] = p1;
        cf[L] = f;
      }
    }
  }

  // the rows by their shares; as a commit opens, the root's row closes, the chosen
  // child's shrinks to a root's and a new empty row comes in at the foot
  int total = 0;
  for (int L = 0; L <= nD; L++) {
    int w = L < nD ? wq[L] : 0;
    if (trans) {
      if (L == 0) w = (w * fade) >> 8;
      else if (L == 1) w += ((ROOTW - w) * e) >> 8;
      else if (L == nD) w = (EMPTYW * e) >> 8;
    }
    yb[L] = total;
    total += w;
  }
  for (int L = 0; L <= nD; L++) yb[L] = ((FRAME_H + 1) * yb[L]) / total;
  yb[nD + 1] = FRAME_H + 1;

  int L = 0;
  for (int y = 0; y < FRAME_H; y++) {
    while (L <= nD && y >= yb[L + 1]) L++;
    const int top = yb[L], bot = yb[L + 1];
    if (L >= nD || y >= bot - 1) {
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
      continue;
    }
    const uint8_t* lb = line + L * FRAME_W * 3;
    const int g = 256 - ((y - top) * 70) / (bot - top);
    // the chain's band: a gold edge, and a dark ring inside it where the band is big enough
    const int c0 = cx0[L], c1 = cx1[L], f = cf[L];
    const bool edge = y == top || y == bot - 2;
    const bool mat = bot - top >= 7 && (y == top + 1 || y == bot - 3);
    const bool wide = c1 - c0 >= 6;
    const uint8_t gr = (uint8_t)((GOLD_R * f) >> 8), gg = (uint8_t)((GOLD_G * f) >> 8), gb = (uint8_t)((GOLD_B * f) >> 8);
    for (int x = 0; x < FRAME_W; x++) {
      const uint8_t* p = lb + x * 3;
      if (x >= c0 && x < c1) {
        if (edge || x == c0 || x == c1 - 1) {
          PFCanvas::setPixel(x, y, gr, gg, gb);
          continue;
        }
        if (mat || (wide && (x == c0 + 1 || x == c1 - 2))) {
          PFCanvas::setPixel(x, y, (uint8_t)((p[0] * g) >> 10), (uint8_t)((p[1] * g) >> 10), (uint8_t)((p[2] * g) >> 10));
          continue;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)((p[0] * g) >> 8), (uint8_t)((p[1] * g) >> 8), (uint8_t)((p[2] * g) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace MctsIcicle
