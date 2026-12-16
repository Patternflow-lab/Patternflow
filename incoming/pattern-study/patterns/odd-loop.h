// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Odd Loop
// Author:  patternflow-lab
// Lineage: original, pattern round 537; meshing gears turn in alternate directions, so a gear network can only turn when its mesh graph is bipartite (two-colourable), and a closed ring of an odd number of gears locks
// Twin:    incoming/pattern-study/patterns/odd-loop.js (the JavaScript is the source of truth)
//
// The device's copy of Odd Loop, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The board holds at most 38 gears. The mesh
// graph is rebuilt only when a gear lands or leaves: every pair once, then a
// breadth-first walk from each motor that gives every gear its turn and finds
// the first edge joining two gears that turn the same way. A frame turns each
// gear by one integer phase and draws each one inside its own box. An LED's
// angle and distance from a gear's peg come from two tables over every
// half-LED offset within 29 LEDs, built once in setup(), so a gear's outline
// is one table read for the tooth and one compare. No libm call runs after
// setup(), nothing is allocated after it, and the five big buffers (the two
// offset tables, the board, the frame and the mask of LEDs a landed gear
// covers) come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace OddLoop {
const char* NAME = "Odd Loop";
const char* const KNOB_LABELS[4] = {"Pack", "Gears", "Ratio", "Teeth"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int MAXG = 64;
constexpr int MAXE = MAXG * 4;
static const int32_t COUNTS[5] = {6, 11, 18, 26, 36};
static const int32_t RBASE[5] = {200, 150, 122, 98, 80};
constexpr int32_t MOTOR_R = 144;
constexpr int32_t DROP_US = 650000;
constexpr int32_t LIFT_US = 750000;
constexpr int32_t TOL = 10;
constexpr int O = 58;
constexpr int TW = 2 * O + 1;
constexpr int32_t HUB = 34;
constexpr int32_t MHUB = 60;

// knobs, opening where the Lab opens them
float packK = 0.0f;
float gearsK = 2.0f;
float ratioK = 0.0f;
float teethK = 0.06f;

static int32_t SIN[1024];
static uint16_t TP[256];
static uint16_t RIML[21];
constexpr int SQN = 2600;
static uint8_t SQT[SQN];
static uint16_t HALO[33];
static const int32_t COL[8][3] = {
    {255, 156, 32}, {160, 240, 24}, {70, 214, 92}, {64, 122, 255},
    {176, 84, 250}, {44, 210, 222}, {250, 226, 48}, {250, 92, 172},
};
// each acrylic's place on the hue wheel: orange, yellow, lime, green, teal, blue, purple, pink.
// No acrylic is red, so red on the board means a locked ring.
static const int32_t HUEP[8] = {0, 2, 3, 5, 6, 4, 1, 7};
static const int32_t MOTC[3] = {226, 228, 236};
static bool tabled = false;

static uint16_t* ANG = nullptr;
static uint16_t* DIST = nullptr;
static uint8_t* BG = nullptr;
static uint8_t* FB = nullptr;
static uint8_t* MK = nullptr;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)n)) & ~1), res = 0;
  while (bit) {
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

// the angle of (x, y) in Q12 turns, y down: an octant and atan t/8 + 0.0434 t (1 - t)
static int32_t iatan2(int32_t y, int32_t x) {
  const int32_t ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax == 0 && ay == 0) return 0;
  const int32_t mx = ax > ay ? ax : ay, mn = ax > ay ? ay : ax;
  const int32_t t = (mn * 32768) / mx;
  int32_t a = ((t * 512) >> 15) + ((((t * (32768 - t)) >> 15) * 178) >> 15);
  if (ay > ax) a = 1024 - a;
  if (x < 0) a = 2048 - a;
  if (y < 0) a = 4096 - a;
  return a & 4095;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i < 256; i++) {
    const int32_t du = i < 128 ? i : 256 - i;
    if (du < 40) {
      TP[i] = 256;
    } else if (du >= 88) {
      TP[i] = 0;
    } else {
      const int32_t x = ((du - 40) * 256) / 48;
      TP[i] = (uint16_t)(256 - ((x * x * (768 - 2 * x)) >> 16));
    }
  }
  for (int i = 0; i < SQN; i++) SQT[i] = (uint8_t)isqrt(i);
  for (int i = 0; i <= 20; i++) RIML[i] = (uint16_t)(((20 - i) * (20 - i) * 256) / 400);
  for (int i = 0; i <= 32; i++) HALO[i] = (uint16_t)(((32 - i) * (32 - i)) >> 3);
  tabled = true;
}

// floor square roots for the row spans: isqrt(n) >> 3 is SQT[n >> 6]
static inline int32_t sqt(int32_t n) { return SQT[n < SQN * 64 ? n >> 6 : SQN - 1]; }

static void offsets() {
  for (int oy = -O; oy <= O; oy++)
    for (int ox = -O; ox <= O; ox++) {
      const int k = (oy + O) * TW + ox + O;
      ANG[k] = (uint16_t)iatan2(oy, ox);
      DIST[k] = (uint16_t)isqrt((ox * ox + oy * oy) * 64);
    }
}

static void board() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int32_t dx = x * 2 - 63, dy = y - 64;
      const int32_t d2 = dx * dx + dy * dy;
      const int32_t l = 4 + (10 * 9000) / (9000 + d2);
      const int k = (y * W + x) * 3;
      BG[k] = (uint8_t)(l + 1);
      BG[k + 1] = (uint8_t)l;
      BG[k + 2] = (uint8_t)(l + 2);
    }
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

// the state
static int init = 0, li = -1;
static int32_t k1 = 0, k3 = 0, k4 = -9999, bk1 = 0, bk3 = 0, pitch = 74, depth = 42, burst = 0;
static uint8_t live[MAXG], mot[MAXG], st[MAXG], col[MAXG];
static int32_t cx[MAXG], cy[MAXG], R[MAXG], N[MAXG], tau[MAXG], tt[MAXG], born[MAXG];
static int32_t nb = 0;
static int8_t comp[MAXG], sg[MAXG], par[MAXG];
static uint8_t ring[MAXG];
static uint8_t adj[MAXG * MAXG];
static uint8_t deg[MAXG], ord[MAXG];
static int nord = 0;
static uint8_t jam[2];
static int32_t em[2], jt[2];
static uint8_t cand[MAXG];
static int ncand = 0;
static int32_t hT = 0, fail = 0;
static int32_t ph1 = 0, ph2 = 0, ph3 = 0;
static int32_t ex[MAXE], ey[MAXE];
static uint8_t ea[MAXE], eb[MAXE];
static int ne = 0;
static int32_t TA[MAXG], TH[MAXG], WS[MAXG], WR[MAXG], WH[MAXG];
static int32_t HL[99];
static int32_t CT[126];

static void reset() {
  init = 0;
  li = -1;
  k1 = 0;
  k3 = 0;
  k4 = -9999;
  bk1 = 0;
  bk3 = 0;
  pitch = 74;
  depth = 42;
  burst = 0;
  memset(live, 0, sizeof(live));
  memset(mot, 0, sizeof(mot));
  memset(st, 0, sizeof(st));
  memset(col, 0, sizeof(col));
  memset(cx, 0, sizeof(cx));
  memset(cy, 0, sizeof(cy));
  memset(R, 0, sizeof(R));
  memset(N, 0, sizeof(N));
  memset(tau, 0, sizeof(tau));
  memset(tt, 0, sizeof(tt));
  memset(born, 0, sizeof(born));
  nb = 0;
  memset(comp, 0, sizeof(comp));
  memset(sg, 0, sizeof(sg));
  memset(par, 0, sizeof(par));
  memset(ring, 0, sizeof(ring));
  memset(adj, 0, sizeof(adj));
  memset(deg, 0, sizeof(deg));
  memset(ord, 0, sizeof(ord));
  nord = 0;
  jam[0] = jam[1] = 0;
  em[0] = em[1] = 0;
  jt[0] = jt[1] = 0;
  memset(cand, 0, sizeof(cand));
  ncand = 0;
  hT = 0;
  fail = 0;
  ph1 = ph2 = ph3 = 0;
  ne = 0;
}

static int32_t teethOf(int32_t r) {
  const int32_t n = (r * 6434 + pitch * 512) / (pitch * 1024);
  return n < 6 ? 6 : n;
}

// the gear's phase that sets a gap of gear c against a tooth of gear a where they touch
static void alignTo(int c, int a) {
  const int32_t b = iatan2(cy[c] - cy[a], cx[c] - cx[a]);
  const int32_t ua = (b * N[a] - (tau[a] >> 4)) & 4095;
  const int32_t want = (2048 - ua) & 4095;
  tau[c] = (((b + 2048) * N[c] - want) & 4095) << 4;
}

static void pitchOf() {
  pitch = 72 + ((k4 * 40) >> 8);
  depth = (pitch * 9) >> 4;
}

static void clearBoard() {
  memset(live, 0, sizeof(live));
  memset(st, 0, sizeof(st));
  memset(mot, 0, sizeof(mot));
  nb = 0;
  static const int32_t mp[2][2] = {{38, 72}, {90, 184}};
  for (int m = 0; m < 2; m++) {
    live[m] = 1;
    mot[m] = 1;
    cx[m] = mp[m][0];
    cy[m] = mp[m][1];
    R[m] = MOTOR_R;
    N[m] = teethOf(MOTOR_R);
    tau[m] = m * 32768;
    col[m] = 8;
    born[m] = 0;
    jam[m] = 0;
    em[m] = 256;
    jt[m] = 0;
  }
}

static inline int32_t d4(int i, int j) {
  const int32_t dx = (cx[i] - cx[j]) * 8, dy = (cy[i] - cy[j]) * 8;
  return isqrt(dx * dx + dy * dy);
}
static inline int32_t outer(int i) { return R[i] + (depth >> 1); }
static inline bool onBoard(int i) { return live[i] && st[i] == 0; }

// The mesh graph, its clusters from each motor, the turn each gear takes, and every ring that cannot turn.
static bool wire() {
  memset(adj, 0, sizeof(adj));
  memset(deg, 0, sizeof(deg));
  for (int i = 0; i < MAXG; i++) {
    if (!onBoard(i)) continue;
    for (int j = i + 1; j < MAXG; j++) {
      if (!onBoard(j)) continue;
      const int32_t dd = d4(i, j) - R[i] - R[j];
      if (dd <= TOL && dd >= -TOL) {
        adj[i * MAXG + j] = adj[j * MAXG + i] = 1;
        deg[i]++;
        deg[j]++;
      }
    }
  }
  memset(comp, -1, sizeof(comp));
  memset(sg, 0, sizeof(sg));
  memset(par, -1, sizeof(par));
  memset(ring, 0, sizeof(ring));
  uint8_t* q = ord;
  int qn = 0;
  const uint8_t jamWas0 = jam[0], jamWas1 = jam[1];
  jam[0] = 0;
  jam[1] = 0;
  ncand = 0;
  int conflictA = -1, conflictB = -1, conflictM = -1;
  for (int m = 0; m < 2; m++) {
    if (comp[m] >= 0) {
      // the second motor is already in the first one's cluster: it must turn the same way
      if (sg[m] != 1 && conflictM < 0) {
        jam[comp[m]] = 1;
        conflictM = m;
      }
      continue;
    }
    comp[m] = (int8_t)m;
    sg[m] = 1;
    q[qn++] = (uint8_t)m;
    for (int h = qn - 1; h < qn; h++) {
      const int i = q[h];
      for (int j = 0; j < MAXG; j++) {
        if (!adj[i * MAXG + j]) continue;
        if (comp[j] < 0) {
          comp[j] = (int8_t)m;
          sg[j] = (int8_t)-sg[i];
          par[j] = (int8_t)i;
          q[qn++] = (uint8_t)j;
        } else if (sg[j] == sg[i] && j > i) {
          jam[m] = 1;
          if (conflictA < 0) {
            conflictA = i;
            conflictB = j;
          }
        }
      }
    }
  }
  // idle clusters, in an order that still runs parent before child
  for (int r = 0; r < MAXG; r++) {
    if (!onBoard(r) || comp[r] >= 0) continue;
    comp[r] = 2;
    sg[r] = 1;
    q[qn++] = (uint8_t)r;
    for (int h = qn - 1; h < qn; h++) {
      const int i = q[h];
      for (int j = 0; j < MAXG; j++) {
        if (!adj[i * MAXG + j] || comp[j] >= 0) continue;
        comp[j] = 2;
        sg[j] = (int8_t)-sg[i];
        par[j] = (int8_t)i;
        q[qn++] = (uint8_t)j;
      }
    }
    comp[r] = 2;
  }
  for (int h = 0; h < qn; h++)
    if (comp[q[h]] == 2) comp[q[h]] = -1;
  nord = qn;
  // the locked ring: the two paths up from the clashing pair to where they meet, or the path between the motors
  if (conflictA >= 0) {
    for (int i = conflictA; i >= 0; i = par[i]) ring[i] = 2;
    int meet = -1;
    for (int i = conflictB; i >= 0; i = par[i]) {
      if (ring[i] == 2) {
        meet = i;
        break;
      }
      ring[i] = 1;
    }
    for (int i = conflictA; i >= 0 && i != meet; i = par[i]) ring[i] = 1;
    for (int i = 0; i < MAXG; i++)
      if (ring[i] == 2) ring[i] = 0;
    if (meet >= 0) ring[meet] = 1;
  } else if (conflictM >= 0) {
    for (int i = conflictM; i >= 0; i = par[i]) ring[i] |= 1;
  }
  for (int i = 0; i < MAXG; i++)
    if (ring[i] && !mot[i]) cand[ncand++] = (uint8_t)i;
  if (jam[0] && !jamWas0) jt[0] = 0;
  if (jam[1] && !jamWas1) jt[1] = 0;
  // where running gears touch: the meshing pairs
  ne = 0;
  for (int i = 0; i < MAXG; i++) {
    if (!onBoard(i) || comp[i] < 0) continue;
    for (int j = i + 1; j < MAXG; j++) {
      if (!adj[i * MAXG + j] || ne >= MAXE) continue;
      const int k = ne++;
      ea[k] = (uint8_t)i;
      eb[k] = (uint8_t)j;
      const int32_t f = (R[i] << 8) / (R[i] + R[j]);
      ex[k] = cx[i] + (((cx[j] - cx[i]) * f) >> 8);
      ey[k] = cy[i] + (((cy[j] - cy[i]) * f) >> 8);
    }
  }
  return jam[0] || jam[1];
}

// A place for a new gear that meshes with one or two on the board, or -1.
static int place() {
  const int32_t packP = k1 < 0 ? ((k1 + 256) * 96) >> 8 : 96 + ((k1 * 104) >> 8);
  const int32_t rej = k1 < 0 ? 256 : 128 - (k1 >> 1);
  const int32_t sp = (k3 + 256) >> 1;
  const int32_t rb = RBASE[li];
  int slot = -1;
  for (int i = 2; i < MAXG; i++)
    if (!live[i]) {
      slot = i;
      break;
    }
  if (slot < 0) return -1;
  // the board's gears to grow from
  uint8_t* pool = cand;  // borrowed as scratch: wire() refills it
  int np = 0;
  for (int i = 0; i < MAXG; i++)
    if (onBoard(i)) pool[np++] = (uint8_t)i;
  if (!np) return -1;
  int found = 0, bestC = 999, bA = 0;
  int32_t bx0 = 0, by0 = 0, bR = 0;
  for (int tr = 0; tr < 24; tr++) {
    const int32_t r8 = rndi(256);
    const int32_t f = r8 < 128 ? 256 - ((sp * (128 - r8) * 150) >> 15) : 256 + ((sp * (r8 - 128) * 210) >> 15);
    int32_t r = (rb * f) >> 8;
    r = r < 60 ? 60 : r > 320 ? 320 : r;
    const bool two = rndi(256) < packP;
    int a = pool[rndi(np)];
    if (k1 < -64 && deg[a] >= 2 && rndi(256) < -k1) a = pool[rndi(np)];
    int32_t px, py;  // Q4
    const int32_t ax = cx[a] * 8, ay = cy[a] * 8;
    if (two) {
      const int b = pool[rndi(np)];
      if (b == a) continue;
      const int32_t bx = cx[b] * 8, by = cy[b] * 8;
      const int32_t dx = bx - ax, dy = by - ay;
      const int32_t d = isqrt(dx * dx + dy * dy);
      const int32_t ra = R[a] + r, rbb = R[b] + r;
      if (d < 16 || d >= ra + rbb || d <= (ra > rbb ? ra - rbb : rbb - ra)) continue;
      const int32_t x = (d * d + ra * ra - rbb * rbb) / (2 * d);
      const int32_t hh = ra * ra - x * x;
      if (hh <= 0) continue;
      const int32_t hgt = isqrt(hh);
      const int32_t side = rndi(2) ? 1 : -1;
      px = ax + (dx * x - side * dy * hgt) / d;
      py = ay + (dy * x + side * dx * hgt) / d;
    } else {
      const int32_t al = rndi(1024);
      px = ax + (((R[a] + r) * cosq(al)) >> 14);
      py = ay + (((R[a] + r) * sinq(al)) >> 14);
    }
    const int32_t gx = (px + 4) >> 3, gy = (py + 4) >> 3;
    // its pitch radius from where it sits against the gear it grows from
    {
      const int32_t dx = (gx - cx[a]) * 8, dy = (gy - cy[a]) * 8;
      r = isqrt(dx * dx + dy * dy) - R[a];
    }
    if (r < 56) continue;
    const int32_t ro = r + (depth >> 1);
    if (gx * 8 < ro - 8 || gx * 8 > W * 16 - ro + 8 || gy * 8 < ro - 8 || gy * 8 > H * 16 - ro + 8) continue;
    bool ok = true;
    int meshes = 0;
    for (int j = 0; j < MAXG && ok; j++) {
      if (!live[j]) continue;
      const int32_t dx = (gx - cx[j]) * 8, dy = (gy - cy[j]) * 8;
      const int32_t dd = isqrt(dx * dx + dy * dy);
      if (st[j] == 0 && dd - r - R[j] <= TOL && dd - r - R[j] >= -TOL) {
        meshes++;
        continue;
      }
      if (dd < ro + outer(j) + 8) ok = false;
    }
    if (!ok) continue;
    if (!two && meshes > 1 && rndi(256) < rej) continue;
    // how crowded the spot is: the hand keeps the best of three
    int crowd = 0;
    for (int j = 0; j < MAXG; j++) {
      if (!live[j]) continue;
      const int32_t dx = (gx - cx[j]) * 8, dy = (gy - cy[j]) * 8;
      const int32_t reach = r + R[j] + 176;
      if (dx * dx + dy * dy < reach * reach) crowd++;
    }
    if (crowd < bestC) {
      bestC = crowd;
      bx0 = gx;
      by0 = gy;
      bR = r;
      bA = a;
    }
    if (++found == 3) break;
  }
  if (!found) return -1;
  // set it down
  live[slot] = 1;
  mot[slot] = 0;
  st[slot] = 1;
  tt[slot] = 0;
  cx[slot] = bx0;
  cy[slot] = by0;
  R[slot] = bR;
  N[slot] = teethOf(bR);
  // its colour: one no gear it touches has, nor next to one on the hue wheel while the box has such a colour, each free one as likely
  int32_t c = -1;
  for (int pass = 0; pass < 2 && c < 0; pass++) {
    int mask = 0, nf = 0;
    for (int cc = 0; cc < 8; cc++) {
      bool free = true;
      for (int j = 0; j < MAXG && free; j++) {
        if (j == slot || !live[j] || mot[j] || st[j] == 2) continue;
        const int32_t reach = bR + R[j] + depth + 72;
        const int32_t dx = (bx0 - cx[j]) * 8, dy = (by0 - cy[j]) * 8;
        if (dx * dx + dy * dy >= reach * reach) continue;
        int32_t dh = HUEP[cc] - HUEP[col[j]];
        if (dh < 0) dh = -dh;
        if (dh > 4) dh = 8 - dh;
        if (dh <= 1 - pass) free = false;
      }
      if (free) {
        mask |= 1 << cc;
        nf++;
      }
    }
    if (nf) {
      int k = rndi(nf);
      for (int cc = 0; cc < 8; cc++)
        if ((mask & (1 << cc)) && k-- == 0) {
          c = cc;
          break;
        }
    }
  }
  if (c < 0) c = rndi(8);
  col[slot] = (uint8_t)c;
  born[slot] = ++nb;
  alignTo(slot, bA);
  return slot;
}

static int countOn() {
  int n = 0;
  for (int i = 2; i < MAXG; i++)
    if (live[i] && st[i] != 2) n++;
  return n;
}

// the gear the hand takes when the board is full: a standing gear first, else the oldest
static int victim() {
  int best = -1;
  int32_t bb = 0x7fffffff;
  for (int i = 2; i < MAXG; i++)
    if (onBoard(i) && comp[i] < 0 && born[i] < bb) {
      bb = born[i];
      best = i;
    }
  if (best >= 0) return best;
  for (int i = 2; i < MAXG; i++)
    if (onBoard(i) && born[i] < bb) {
      bb = born[i];
      best = i;
    }
  return best;
}

static void lift(int i) {
  st[i] = 2;
  tt[i] = 0;
  wire();
}

// Fill the board at once, as the hand would have left it: a gear that locks a ring is taken straight back out.
static void refill() {
  clearBoard();
  const int target = COUNTS[li];
  wire();
  for (int tries = 0; tries < target * 4 && countOn() < target; tries++) {
    const int g = place();
    if (g < 0) continue;
    st[g] = 0;
    if (wire()) {
      const int v = ncand ? cand[rndi(ncand)] : g;
      live[v] = 0;
      wire();
    }
  }
  em[0] = 256;
  em[1] = 256;
  hT = 1500000 + rndi(1500) * 1000;
  burst = 0;
}

static void retooth() {
  for (int i = 0; i < MAXG; i++)
    if (live[i]) N[i] = teethOf(R[i]);
  for (int h = 0; h < nord; h++) {
    const int i = ord[h];
    if (par[i] >= 0) alignTo(i, par[i]);
  }
}

static void hand() {
  const int target = COUNTS[li];
  const int n = countOn();
  if (jam[0] || jam[1]) {
    // the hand frees the ring
    // the hand frees the ring by its oldest gear
    int v = -1;
    int32_t bb = 0x7fffffff;
    for (int k = 0; k < ncand; k++)
      if (born[cand[k]] < bb) {
        bb = born[cand[k]];
        v = cand[k];
      }
    if (v < 0) v = victim();
    if (v >= 0) lift(v);
    hT = 900000 + rndi(600) * 1000;
    return;
  }
  if (n < target && fail < 2) {
    const int g = place();
    if (burst > 0) burst--;
    hT = burst > 0 || n < target - 1 ? 450000 + rndi(200) * 1000 : 1900000 + rndi(1300) * 1000;
    if (g < 0) {
      fail++;
      hT = 300000;
    } else {
      fail = 0;
    }
  } else {
    // a full board, or no room left for the gear in the hand: it takes one off first
    fail = 0;
    const int v = victim();
    if (v >= 0) lift(v);
    hT = burst > 0 ? 250000 : 600000 + rndi(400) * 1000;
  }
}

static void step(int32_t us) {
  // the clocks: the motors' drift (91 s), the strain's shudder (6.3 Hz) and its glow (1.7 Hz)
  ph1 = (ph1 + us * 11) % 1000000000;
  ph2 = (ph2 + us * 6300) % 1000000000;
  ph3 = (ph3 + us * 1700) % 1000000000;
  const int32_t drift = sinq(ph1 / 976563);
  const int32_t rate = 104858 + ((drift * 26) >> 10);
  const int32_t dT = (rate * (us >> 4)) / 62500;
  // the motors take up and lose their drive
  for (int m = 0; m < 2; m++) {
    if (jam[m]) {
      em[m] -= (us * 256) / 120000;
      if (em[m] < 0) em[m] = 0;
      jt[m] += us;
    } else {
      em[m] += (us * 256) / 700000;
      if (em[m] > 256) em[m] = 256;
    }
  }
  for (int i = 0; i < MAXG; i++) {
    if (!onBoard(i)) continue;
    const int c = comp[i];
    if (c < 0) continue;
    int32_t e = em[c];
    if (c == 0 && comp[1] == 0 && em[1] < e) e = em[1];
    const int32_t turn = (dT * e) >> 8;
    int32_t tv = tau[i] + (sg[i] > 0 ? turn : -turn);
    const int32_t per = N[i] * 65536;
    while (tv >= per) tv -= per;
    while (tv < 0) tv += per;
    tau[i] = tv;
  }
  // gears coming down and going up
  bool changed = false;
  for (int i = 2; i < MAXG; i++) {
    if (!live[i] || st[i] == 0) continue;
    tt[i] += us;
    if (st[i] == 1 && tt[i] >= DROP_US) {
      st[i] = 0;
      changed = true;
    } else if (st[i] == 2 && tt[i] >= LIFT_US) {
      live[i] = 0;
      st[i] = 0;
    }
  }
  if (changed) {
    const bool was = jam[0] || jam[1];
    if (wire() && !was) hT = 1000000 + rndi(1500) * 1000;
  }
  // the hand
  hT -= us;
  if (hT <= 0) hand();
}

void setup() {
  if (!tabled) tables();
  if (!ANG) ANG = (uint16_t*)PFMem::alloc(TW * TW * sizeof(uint16_t));
  if (!DIST) DIST = (uint16_t*)PFMem::alloc(TW * TW * sizeof(uint16_t));
  if (ANG && DIST) offsets();
  if (!BG) {
    BG = (uint8_t*)PFMem::alloc(NPX * 3);
    if (BG) board();
  }
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!MK) MK = (uint8_t*)PFMem::alloc(NPX);
  reset();
}

static bool ready() { return ANG && DIST && BG && FB && MK; }

static int32_t knob256(float v) { return v < -1.0f ? -256 : v > 1.0f ? 256 : PFMath::ifloor(v * 256.0f); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &packK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &gearsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &ratioK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &teethK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  const int32_t n1 = knob256(packK), n3 = knob256(ratioK), n4 = knob256(teethK);
  int l = PFMath::ifloor(gearsK + 0.5f);
  l = l < 0 ? 0 : l > 4 ? 4 : l;
  k1 = n1;
  k3 = n3;
  if (n4 != k4) {
    k4 = n4;
    pitchOf();
    if (init) retooth();
  }
  if (!init || l != li) {
    li = l;
    init = 1;
    bk1 = n1;
    bk3 = n3;
    refill();
  }
  const int32_t dk1 = n1 - bk1, dk3 = n3 - bk3;
  if (dk1 > 48 || dk1 < -48 || dk3 > 48 || dk3 < -48) {
    bk1 = n1;
    bk3 = n3;
    burst = COUNTS[l];
    hT = 0;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(us);
}

static inline uint8_t c8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v); }

// A gear's body, and when it is landed the glow its cut edge throws on the board round it, in one pass:
// the glow goes only where no gear's body is yet, and a body drawn later covers it, as if every glow came first.
static void drawGear(int i, bool land) {
  const int32_t r0 = R[i], n = N[i], dep = depth;
  const int32_t root = r0 - (dep >> 1);
  const bool isMot = mot[i] != 0;
  int32_t sc = 256, al = 256;
  if (st[i] == 1) {
    const int32_t u = ((tt[i] >> 8) * 256) / (DROP_US >> 8);
    sc = 256 + (((256 - u) * 52) >> 8);
    al = u;
  } else if (st[i] == 2) {
    const int32_t u = ((tt[i] >> 8) * 256) / (LIFT_US >> 8);
    sc = 256 + ((u * 52) >> 8);
    al = 256 - u;
  }
  const int32_t inv = 65536 / sc;
  const int32_t box = land ? ((root + dep + 25) >> 4) + 1 : ((((r0 + (dep >> 1)) * sc) >> 8) >> 4) + 1;
  const int32_t cx2 = cx[i], cy2 = cy[i];
  int32_t x0 = (cx2 >> 1) - box, x1 = (cx2 >> 1) + box, y0 = (cy2 >> 1) - box, y1 = (cy2 >> 1) + box;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  const int32_t tau12 = TA[i], th12 = TH[i];
  const int32_t S = WS[i], rw = WR[i], rh = WH[i];
  const int32_t RS = S ? 16384 / S : 0, IRH = S ? 65536 / (2 * rh) : 0;
  const int32_t hb0 = rw - rh - 20, hb1 = rw + rh + 20, rh2 = rh * rh;
  const int32_t hub = isMot ? MHUB : HUB;
  int32_t cr, cg, cb, lvF;
  const int c = col[i];
  if (isMot) {
    cr = MOTC[0];
    cg = MOTC[1];
    cb = MOTC[2];
    lvF = 118;
  } else {
    cr = COL[c][0];
    cg = COL[c][1];
    cb = COL[c][2];
    lvF = 128;
  }
  // the glow reaches 1.5 LEDs past the outline
  if (land)
    for (int e = 0; e <= 24; e++) {
      const int32_t h = HALO[(e * 4) / 3];
      HL[e * 3] = (cr * h) >> 9;
      HL[e * 3 + 1] = (cg * h) >> 9;
      HL[e * 3 + 2] = (cb * h) >> 9;
    }
  // standing gears: a little dimmer; the gears of a locked ring: hot
  const int cp = comp[i];
  int32_t hot = 0;
  if (cp >= 0 && jam[cp] && st[i] == 0) {
    const int32_t pulse = (sinq(ph3 / 976563) + 16384) >> 7;
    hot = ring[i] && !isMot ? 200 + ((pulse * 56) >> 8) : 0;
  }
  if (cp < 0 && st[i] == 0 && !isMot) lvF = (lvF * 200) >> 8;
  if (hot) {
    cr = cr + (((255 - cr) * hot) >> 8);
    cg = cg + (((36 - cg) * hot) >> 8);
    cb = cb + (((28 - cb) * hot) >> 8);
  }
  // the body's colour by distance to the nearest cut edge, up to 20; the second half for the rim round the peg
  for (int t = 0; t < 42; t++) {
    const int ct = t < 21 ? t : t - 21;
    const int32_t rim = ct < 20 ? RIML[ct] : 0;
    const int32_t l = (t < 21 ? lvF : 70) + ((rim * 150) >> 8), wv = (rim * 40) >> 8;
    CT[t * 3] = c8(((cr * l) >> 8) + wv);
    CT[t * 3 + 1] = c8(((cg * l) >> 8) + wv);
    CT[t * 3 + 2] = c8(((cb * l) >> 8) + wv);
  }
  const int32_t om = land ? root + dep + 25 : root + dep + 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t oy = 2 * y + 1 - cy2;
    if (oy < -O || oy > O) continue;
    const int32_t row = (oy + O) * TW + O;
    // only the columns the offset tables reach
    int32_t xa = (cx2 - O) >> 1, xb = (cx2 - 1 + O) >> 1;
    if (xa < x0) xa = x0;
    if (xb > x1) xb = x1;
    if (sc == 256) {
      // a landed gear: only the LEDs its tooth tips and their glow reach
      const int32_t rem = om * om - oy * oy * 64;
      if (rem <= 0) continue;
      const int32_t hw = sqt(rem);
      const int32_t lo = (cx2 - hw) >> 1, hi = (cx2 - 1 + hw) >> 1;
      if (lo > xa) xa = lo;
      if (hi < xb) xb = hi;
    }
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t ox = 2 * x + 1 - cx2;
      const int32_t k = row + ox;
      const int32_t d = (DIST[k] * inv) >> 8;
      const int32_t a = ANG[k];
      int32_t e = 20;  // deep inside the teeth the rim light is gone whatever the tooth
      if (d + 20 > root) {
        if (land && d > root + dep + 15 && MK[y * W + x]) continue;  // past the tips and the seam, over another gear: nothing to add
        const int32_t u = (a * n - tau12) & 4095;
        e = root + ((dep * TP[u >> 4]) >> 8) - d;
        if (e < 0) {
          // past the outline: the glow hugs the teeth, on the board where no gear lies
          if (land && e >= -24) {
            const int q = y * W + x;
            if (!MK[q]) {
              const int p = q * 3, h3 = -e * 3;
              FB[p] = c8(FB[p] + HL[h3]);
              FB[p + 1] = c8(FB[p + 1] + HL[h3 + 1]);
              FB[p + 2] = c8(FB[p + 2] + HL[h3 + 2]);
            } else if (e > -16) {
              // over a gear set down earlier: a dark seam along the outline, so two meshing gears stay two
              const int p = q * 3;
              const int32_t f = 24 + e * e;
              FB[p] = (uint8_t)((FB[p] * f) >> 8);
              FB[p + 1] = (uint8_t)((FB[p + 1] * f) >> 8);
              FB[p + 2] = (uint8_t)((FB[p + 2] * f) >> 8);
            }
          }
          continue;
        }
      }
      int32_t lt = 0, cut = e;
      bool dark = false;
      if (d < hub) {
        // the peg in its hole
        const int32_t ed = hub - d;
        if (isMot) {
          const int32_t run = jam[i] ? ((ph3 / 500000000) & 1) : 1;
          const int p = (y * W + x) * 3;
          const int32_t g = d < 30 ? 256 : ((60 - d) * 256) / 30;
          int32_t lr, lg, lb;
          if (jam[i]) {
            lr = run ? 255 : 90;
            lg = run ? 40 : 12;
            lb = run ? 30 : 10;
          } else {
            lr = 255;
            lg = 172;
            lb = 60;
          }
          const int32_t v = ed < 12 ? 70 + ed * 10 : 190;
          const int32_t rr = (lr * g) >> 8, gg = (lg * g) >> 8, bb = (lb * g) >> 8;
          const int32_t fr = rr > v ? rr : (v * 200) >> 8, fg = gg > v ? gg : (v * 160) >> 8,
                        fbb = bb > v ? bb : (v * 90) >> 8;
          if (al >= 256) {
            FB[p] = c8(fr);
            FB[p + 1] = c8(fg);
            FB[p + 2] = c8(fbb);
            MK[y * W + x] = 1;
          } else {
            FB[p] = (uint8_t)(FB[p] + (((fr - (int32_t)FB[p]) * al) >> 8));
            FB[p + 1] = (uint8_t)(FB[p + 1] + (((fg - (int32_t)FB[p + 1]) * al) >> 8));
            FB[p + 2] = (uint8_t)(FB[p + 2] + (((fbb - (int32_t)FB[p + 2]) * al) >> 8));
          }
          continue;
        }
        if (d < 14) {
          dark = true;
        } else {
          cut = ed < cut ? ed : cut;
          lt = 63;
        }
      } else if (S && d > hb0 && d < hb1) {
        // a round hole on the ring rw: the distance to its edge from d^2 + rw^2 - 2 d rw cos, the board through it
        const int32_t dl = ((a * S - th12 * S + 2048) & 4095) - 2048;
        const int32_t cq = cosq((dl * RS) >> 16);
        const int32_t q2 = d * d + rw * rw - ((((d * rw) >> 5) * cq) >> 8);
        const int32_t eh = ((q2 - rh2) * IRH) >> 16;
        if (eh < 0) {
          const int32_t m = -eh - 1;
          if (m >= 16)
            dark = true;
          else
            cut = -(m + 1);
        } else if (eh < cut) {
          cut = eh;
        }
      }
      if (dark) continue;
      const int p = (y * W + x) * 3;
      int32_t r, g, b;
      if (cut < 0) {
        // inside a hole, near its edge: the edge's glow falls on the board
        const int32_t m = -cut - 1;
        const int32_t hl = HALO[m * 2 > 32 ? 32 : m * 2];
        r = FB[p] + ((cr * hl) >> 9);
        g = FB[p + 1] + ((cg * hl) >> 9);
        b = FB[p + 2] + ((cb * hl) >> 9);
        r = r > 255 ? 255 : r;
        g = g > 255 ? 255 : g;
        b = b > 255 ? 255 : b;
      } else {
        const int t = lt + (cut < 20 ? cut : 20) * 3;
        r = CT[t];
        g = CT[t + 1];
        b = CT[t + 2];
      }
      if (al >= 256) {
        FB[p] = (uint8_t)r;
        FB[p + 1] = (uint8_t)g;
        FB[p + 2] = (uint8_t)b;
        if (cut >= 0) MK[y * W + x] = 1;
      } else {
        FB[p] = (uint8_t)(FB[p] + (((r - (int32_t)FB[p]) * al) >> 8));
        FB[p + 1] = (uint8_t)(FB[p + 1] + (((g - (int32_t)FB[p + 1]) * al) >> 8));
        FB[p + 2] = (uint8_t)(FB[p + 2] + (((b - (int32_t)FB[p + 2]) * al) >> 8));
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  memcpy(FB, BG, NPX * 3);
  // each gear's phase this frame, with the strain's shudder on a locked cluster
  const int32_t shud = sinq(ph2 / 976563);
  for (int i = 0; i < MAXG; i++) {
    if (!live[i]) continue;
    int32_t tv = tau[i];
    const int c = comp[i];
    if (c >= 0 && jam[c] && st[i] == 0) {
      const int32_t env = jt[c] > 1200000 ? 90 : 256 - (((jt[c] >> 10) * 166) / 1172);
      const int32_t amp = (9175 * env) >> 8;
      const int32_t off = (shud * amp) >> 14;
      tv += sg[i] > 0 ? off : -off;
    }
    TA[i] = (tv >> 4) & 4095;
    TH[i] = (tau[i] / N[i]) >> 4;
    // the lightening holes: three to five on a ring halfway out, none on a gear too small to hold one 3 LEDs across
    int32_t S = 0, rw = 0, rh = 0;
    const int32_t r = R[i];
    if (r >= 136 && !mot[i]) {
      S = r < 180 ? 3 : r < 240 ? 4 : 5;
      const int32_t root = r - (depth >> 1);
      rw = (HUB + root) >> 1;
      const int32_t a1 = ((root - HUB) >> 1) - 14, a2 = (rw * 3217) / (S * 1024) - 12;
      rh = a1 < a2 ? a1 : a2;
      if (rh < 22) S = 0;
    }
    WS[i] = S;
    WR[i] = rw;
    WH[i] = rh;
  }
  memset(MK, 0, NPX);
  for (int i = 0; i < MAXG; i++)
    if (live[i] && st[i] == 0) drawGear(i, true);
  // glints where running gears mesh, one pulse a tooth
  for (int k = 0; k < ne; k++) {
    const int a = ea[k], b = eb[k];
    const int c = comp[a];
    if (c < 0) continue;
    const bool rg = jam[c] && ring[a] && ring[b];
    const int32_t be = iatan2(cy[b] - cy[a], cx[b] - cx[a]);
    const int32_t u = (be * N[a] - TA[a]) & 4095;
    const int32_t g = rg ? 150 + ((sinq(ph3 / 976563) + 16384) >> 8) : ((TP[((u + 1024) >> 4) & 255] * em[c]) >> 9);
    if (g <= 4) continue;
    const int32_t gx = ex[k] >> 1, gy = ey[k] >> 1;
    for (int dy = -1; dy <= 1; dy++)
      for (int dx = -1; dx <= 1; dx++) {
        const int32_t x = gx + dx, y = gy + dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int32_t wgt = (dx == 0 ? 2 : 1) * (dy == 0 ? 2 : 1);
        const int32_t v = (g * wgt) >> 2;
        const int p = (y * W + x) * 3;
        FB[p] = c8(FB[p] + v);
        FB[p + 1] = c8(FB[p + 1] + (rg ? v >> 2 : v));
        FB[p + 2] = c8(FB[p + 2] + (rg ? v >> 3 : (v * 200) >> 8));
      }
  }
  // gears in the hand, above the board
  for (int i = 0; i < MAXG; i++)
    if (live[i] && st[i] != 0) drawGear(i, false);
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
  PFCanvas::present();
}
}  // namespace OddLoop
