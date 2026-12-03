// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Spalted Maple
// Author:  patternflow-lab
// Lineage: spalting and the zone lines between competing decay fungi (Sara Robinson's spalting studies, about 2011, year from memory); Eden's cluster growth (Murray Eden, 1961, year from memory); the board, the matching, the light and the drawing original, pattern round 338
// Twin:    incoming/pattern-study/patterns/spalted-maple.js (the JavaScript is the source of truth)
//
// The device's copy of Spalted Maple, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds a 1024-step sine from an integer polynomial and takes from
// PFMem the board, a 32 x 100 grid of owners and zone lines (bytes) and of
// bleach and two stains (16-bit), and the drawing's caches: the bare wood of
// each cell under the frame, each cell's colour and line packed two channels
// to a word, and each cell row spread over the 64 columns, about 81 KB in all.
// The figure's tables (curl, quilt, grain, 1024 steps each) and the line's
// darkness (256) are rebuilt only when Figure or Moisture moves. The
// simulation runs in steps of 1/60 s: 140 to 380 Eden attempts, each one
// random draw, a cell read and a neighbour read, and a spore now and then.
// Every fourth step a pass over the 3200 cells smooths borders, marks the zone
// lines, bleaches and stains, and when a colony dies one more pass opens its
// cells. Two steps after it the 2112 cells under the frame are coloured and
// their line blurred, and the rows spread over the columns with two channels
// a multiply, so the two heavy jobs never share a step; in wet wood a stain's
// seep (two sweeps that skip clear rows) rides on the colour step. Every
// 2.1 s the board moves up a cell row (memmoves and one row of bare wood).
// A frame builds per row and column tables for the slab matching, the figure
// phases and the light; a LED then blends two spread rows with four
// multiplies, reads two to four figure tables and the line curve, and shades
// with three more. 90 s of steps run in the first update, once. The statics
// come to about 20 KB; the clocks are integer microseconds.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SpaltedMaple {
const char* NAME = "Spalted Maple";
const char* const KNOB_LABELS[4] = {"Match", "Colonies", "Moisture", "Figure"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int CW = 32;
constexpr int CH = 100;  // cell rows: 66 under the frame and 34 below it where fresh wood comes in unseen
constexpr int VH = 66;
constexpr int NC = CW * CH;
constexpr int VN = CW * VH;
constexpr int32_t STEP = 16666;  // us a step
constexpr int FEED = 4;          // travel a step, 1/256 LED
constexpr int PRIME = 5400;      // 90 s run ahead in the first update
constexpr int LMIN = 600;        // colony life in layer passes: 40 to 120 s
constexpr int LSPAN = 1200;
constexpr int ZUP = 4;
constexpr int GREY = 140;
constexpr int BMAX = 65280;

constexpr int CREAM[3] = {226, 206, 160};
constexpr int HONEY[3] = {200, 148, 86};
constexpr int PALE[3] = {246, 240, 222};
constexpr int TEAL[3] = {40, 150, 140};
constexpr int SALMON[3] = {220, 130, 110};
constexpr int LINE[3] = {34, 30, 28};

// knobs, opening where the Lab opens them
float matchK = 0.0f;
float coloniesK = 2.0f;
float moistureK = 0.0f;
float figureK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
int16_t SHC[1024], SHQ[1024], GR[1024];
int16_t LC[256];
uint8_t alive[256], dead[256], kind[256], blr[256];
int32_t cnt[256], life[256], cap[256], rp[256];
int32_t RI0[FRAME_H], RFY[FRAME_H], RPC[FRAME_H], RWB[FRAME_H], RG[FRAME_H], RQA[FRAME_H], RQB[FRAME_H], RLY[FRAME_H], RFL[FRAME_H];
int32_t CX0[FRAME_W], CFX[FRAME_W], CWB[FRAME_W], CGX[FRAME_W], CQA[FRAME_W], CQB[FRAME_W], CLX[FRAME_W], CFL[FRAME_W];

// the board, from PFMem
uint8_t* own = nullptr;
uint8_t* Zf = nullptr;
uint16_t* Bf = nullptr;
uint16_t* Tf = nullptr;
uint16_t* Pf = nullptr;
uint8_t* BASEf = nullptr;  // the bare wood's colour of each cell under the frame, kept as the board moves
uint32_t* CPa = nullptr;   // each cell under the frame: red | blue << 16
uint32_t* CPb = nullptr;   // green | line << 16
uint32_t* H2f = nullptr;   // each cell row spread over the 64 columns, packed the same way, so a LED blends two rows only

bool primed = false;
uint32_t seed = 1;
int32_t acc = 0;
uint32_t tick = 0;
int nextId = 1, pos = 8, rows = 0;
uint32_t wood = 0;
int32_t sporeAcc = 0;
int mode = 0, att = 150, spr = 0, reseed = 0, capB = 90, fight = 0, weakCap = 0, bgain = 0, pTeal = 0, pSal = 0, sgain = 0, spread = 0;
int wqBuilt = -1, fqBuilt = -1;
bool quilt = false;  // SHQ holds anything
bool dirty = true;   // the cells are due a fresh colour
int hMode = -1;      // the matching the spread rows were built for
uint32_t oA = 0x2545f491u, oB = 0x9e3779b9u, oD = 0x7f4a7c15u;

inline uint32_t rng() {
  seed ^= seed << 13;
  seed ^= seed >> 17;
  seed ^= seed << 5;
  return seed;
}

// no living colony two cells away, so a spore never lands in a crack between colonies
inline bool clear(int c, bool dying) {
  const int x = c & 31;
  int j;
  if (x > 1 && (j = own[c - 2]) && !(dying && dead[j])) return false;
  if (x < CW - 2 && (j = own[c + 2]) && !(dying && dead[j])) return false;
  if (c >= 2 * CW && (j = own[c - 2 * CW]) && !(dying && dead[j])) return false;
  if (c < NC - 2 * CW && (j = own[c + 2 * CW]) && !(dying && dead[j])) return false;
  return true;
}

// a new colony on open cell c, if an id is free
inline void spore(int c) {
  int id = nextId;
  for (int n = 0; n < 255 && alive[id]; n++) id = id == 255 ? 1 : id + 1;
  if (alive[id]) return;
  nextId = id == 255 ? 1 : id + 1;
  const uint32_t r = rng();
  alive[id] = 1;
  cnt[id] = 1;
  own[c] = (uint8_t)id;
  const int p = (int)(r & 255);
  kind[id] = (uint8_t)(p < pTeal ? 1 : p < pTeal + pSal ? 2 : 0);
  blr[id] = (uint8_t)(64 + ((((r >> 8) & 255) * 192) >> 8));
  life[id] = LMIN + (int32_t)(((r >> 16) * (uint32_t)LSPAN) >> 16);
  // how far it spreads: half to four and a half times the Colonies knob's size, most of them small, pigment fungi half that
  const int u = (int)(rng() >> 24);
  cap[id] = ((capB >> 1) + ((capB * u * u) >> 14)) >> (kind[id] ? 1 : 0);
}

// one Eden attempt: a random cell, if owned, reaches one neighbour, along the grain five times in eight
inline void grow() {
  const uint32_t r = rng();
  const int c = (int)(((r >> 16) * (uint32_t)NC) >> 16);
  const int k = own[c];
  if (!k) return;
  const bool full = cnt[k] >= cap[k];
  const int d = (int)(r & 15);
  int n;
  if (d < 5) {
    if (c < CW) return;
    n = c - CW;
  } else if (d < 10) {
    if (c >= NC - CW) return;
    n = c + CW;
  } else if (d < 13) {
    if ((c & 31) == 0) return;
    n = c - 1;
  } else {
    if ((c & 31) == 31) return;
    n = c + 1;
  }
  const int j = own[n];
  if (j == 0) {
    // a colony at its size still closes cracks: a cell with another owned side
    if (full) {
      const int x = n & 31;
      int sides = 0;
      if (x > 0 && own[n - 1]) sides++;
      if (x < CW - 1 && own[n + 1]) sides++;
      if (n >= CW && own[n - CW]) sides++;
      if (n < NC - CW && own[n + CW]) sides++;
      if (sides < 2) return;
    }
    own[n] = (uint8_t)k;
    cnt[k]++;
  } else if (j != k) {
    // wet wood lets a border move
    if ((int)((r >> 4) & 255) < fight) {
      own[n] = (uint8_t)k;
      cnt[k]++;
      if (--cnt[j] == 0) alive[j] = 0;
    }
  }
}

// the bare wood: cream or honey by slanting streaks fixed in the board
inline void baseRow(int y) {
  const int ra = rows + y;
  const int hy = SIN[(ra * 3 + 77) & 1023] * 60;
  uint8_t* o = BASEf + y * CW * 3;
  for (int x = 0; x < CW; x++, o += 3) {
    int h = 60 + ((SIN[(x * 21 + ra * 4 + 300) & 1023] * 100 + SIN[(x * 47 - ra * 7) & 1023] * 70 + hy) >> 14);
    h = h < 0 ? 0 : h > 230 ? 230 : h;
    o[0] = (uint8_t)(CREAM[0] + (((HONEY[0] - CREAM[0]) * h) >> 8));
    o[1] = (uint8_t)(CREAM[1] + (((HONEY[1] - CREAM[1]) * h) >> 8));
    o[2] = (uint8_t)(CREAM[2] + (((HONEY[2] - CREAM[2]) * h) >> 8));
  }
}

// the board moves up a cell: the top row leaves, fresh wood comes in below
inline void shift() {
  pos -= 512;
  rows++;
  dirty = true;
  for (int c = 0; c < CW; c++) {
    const int k = own[c];
    if (k && --cnt[k] == 0) alive[k] = 0;
  }
  memmove(own, own + CW, (size_t)(NC - CW));
  memmove(Zf, Zf + CW, (size_t)(NC - CW));
  memmove(Bf, Bf + CW, (size_t)(NC - CW) * sizeof(uint16_t));
  memmove(Tf, Tf + CW, (size_t)(NC - CW) * sizeof(uint16_t));
  memmove(Pf, Pf + CW, (size_t)(NC - CW) * sizeof(uint16_t));
  for (int c = NC - CW; c < NC; c++) {
    own[c] = 0;
    Zf[c] = 0;
    Bf[c] = 0;
    Tf[c] = 0;
    Pf[c] = 0;
  }
  memmove(BASEf, BASEf + CW * 3, (size_t)(VN - CW) * 3);
  baseRow(VH - 1);
}

// stains seep into the cells round them in wet wood: a sweep down and right, then one up and left, each cell taking
// the most of its own stain and a share of its neighbours'. A row that is clear, below a clear row, stays clear
inline void seep(uint16_t* L) {
  const int sp = spread;
  bool nzPrev = false;
  for (int y = 0; y < CH; y++) {
    uint16_t* R = L + y * CW;
    int any = 0;
    for (int x = 0; x < CW; x++) any |= R[x];
    if (!any && !nzPrev) continue;
    const uint16_t* U = R - CW;
    int left = 0, nz = 0;
    for (int x = 0; x < CW; x++) {
      int v = R[x];
      const int a = (left * sp) >> 8;
      if (a > v) v = a;
      if (y > 0) {
        const int u = (U[x] * sp) >> 8;
        if (u > v) v = u;
      }
      R[x] = (uint16_t)v;
      left = v;
      nz |= v;
    }
    nzPrev = nz != 0;
  }
  nzPrev = false;
  for (int y = CH - 1; y >= 0; y--) {
    uint16_t* R = L + y * CW;
    int any = 0;
    for (int x = 0; x < CW; x++) any |= R[x];
    if (!any && !nzPrev) continue;
    const uint16_t* D = R + CW;
    int right = 0, nz = 0;
    for (int x = CW - 1; x >= 0; x--) {
      int v = R[x];
      const int a = (right * sp) >> 8;
      if (a > v) v = a;
      if (y < CH - 1) {
        const int d = (D[x] * sp) >> 8;
        if (d > v) v = d;
      }
      R[x] = (uint16_t)v;
      right = v;
      nz |= v;
    }
    nzPrev = nz != 0;
  }
}

// fifteen times a second: ages and deaths, zone lines, bleach and stain
inline void layers() {
  // a colony grown to its size along the bottom edge would leave a flat end there: it dies within 4 to 8 s, out of sight
  for (int c = NC - CW; c < NC; c++) {
    const int k = own[c];
    if (k && cnt[k] >= cap[k] && life[k] > 120) life[k] = 60 + (k & 63);
  }
  bool died = false;
  for (int k = 1; k < 256; k++)
    if (alive[k] && --life[k] <= 0) {
      dead[k] = 1;
      died = true;
      // about one new spore in the territory it leaves, wherever it lands clear of the neighbours
      rp[k] = cnt[k] > 0 ? reseed / cnt[k] : 0;
    }
  if (died) {
    for (int c = 0; c < NC; c++) {
      const int k = own[c];
      if (k && dead[k]) {
        own[c] = 0;
        if ((int32_t)(rng() >> 16) < rp[k] && clear(c, true)) spore(c);
      }
    }
    for (int k = 1; k < 256; k++)
      if (dead[k]) {
        dead[k] = 0;
        alive[k] = 0;
        cnt[k] = 0;
      }
  }
  // a cell with three sides in one other colony goes over to it, so borders stay smooth curves, not Eden's ragged
  // fingers. At an edge the missing neighbour reads as the cell itself
  for (int y = 0; y < CH; y++) {
    uint8_t* C = own + y * CW;
    const uint8_t* U = y > 0 ? C - CW : C;
    const uint8_t* D = y < CH - 1 ? C + CW : C;
    for (int x = 0; x < CW; x++) {
      const int k = C[x];
      if (!k) continue;
      const int a = C[x > 0 ? x - 1 : x], b = C[x < CW - 1 ? x + 1 : x];
      if (a == k && b == k) continue;
      const int u = U[x], d = D[x];
      int j = 0;
      if (a != k && a && (a == b ? 1 : 0) + (a == u ? 1 : 0) + (a == d ? 1 : 0) >= 2) j = a;
      else if (b != k && b && b == u && b == d) j = b;
      if (j) {
        C[x] = (uint8_t)j;
        cnt[j]++;
        if (--cnt[k] == 0) alive[k] = 0;
      }
    }
  }
  const int wcap = weakCap, bg = bgain, sg = sgain;
  const int fade = (tick & 7) == 0 ? 1 : 0;
  int16_t binc[256];
  uint8_t kd[256];
  for (int k = 1; k < 256; k++) {
    binc[k] = (int16_t)((blr[k] * bg) >> 8);
    kd[k] = kind[k];
  }
  for (int y = 0, c = 0; y < CH; y++) {
    const uint8_t* C = own + y * CW;
    // a missing row reads as this one: its corner cell is then a side already counted
    const uint8_t* U = y > 0 ? C - CW : C;
    const uint8_t* D = y < CH - 1 ? C + CW : C;
    for (int x = 0; x < CW; x++, c++) {
      const int k = C[x];
      int z = Zf[c];
      if (k) {
        // a border is drawn on the cell left of it or above it, the corner below right included; wet wood draws the other side too
        const int xl = x > 0 ? x - 1 : x, xr = x < CW - 1 ? x + 1 : x;
        const int r = C[xr], d = D[x], dr = D[xr];
        const bool hi = (r != k && r) || (d != k && d) || (dr != k && dr);
        if (hi) z = z + ZUP > 255 ? 255 : z + ZUP;
        else {
          const int l = C[xl], u = U[x], ul = U[xl];
          const bool lo = (l != k && l) || (u != k && u) || (ul != k && ul);
          if (lo) {
            if (z < wcap) z = z + ZUP > wcap ? wcap : z + ZUP;
            else if (z > wcap) z -= z > GREY ? 2 : fade;
          } else if (z) z -= z > GREY ? 2 : fade;
        }
        const int bl = Bf[c] + binc[k];
        Bf[c] = (uint16_t)(bl > BMAX ? BMAX : bl);
        const int kk = kd[k];
        if (kk == 1) {
          const int t = Tf[c] + sg;
          Tf[c] = (uint16_t)(t > BMAX ? BMAX : t);
        } else if (kk == 2) {
          const int t = Pf[c] + sg;
          Pf[c] = (uint16_t)(t > BMAX ? BMAX : t);
        }
      } else if (z) z -= z > GREY ? 2 : fade;
      Zf[c] = (uint8_t)z;
      // a stain left behind fades, half gone in about 12 s
      const int t = Tf[c], p = Pf[c];
      if (t) Tf[c] = (uint16_t)(t - (t >> 8));
      if (p) Pf[c] = (uint16_t)(p - (p >> 8));
    }
  }
}

inline void step() {
  tick++;
  pos += FEED;
  wood += FEED;
  if (pos >= 512) shift();
  for (int a = 0; a < att; a++) grow();
  sporeAcc += spr;
  while (sporeAcc >= 65536) {
    sporeAcc -= 65536;
    const int c = (int)(((rng() >> 16) * (uint32_t)NC) >> 16);
    if (!own[c] && clear(c, false)) spore(c);
  }
  if ((tick & 3) == 0) layers();
  else if ((tick & 3) == 2) {
    // the cells are coloured afresh halfway between two layer passes, and when the board moves a row, which starts
    // 8/256 LED along so that falls on one of these steps too; in wet wood a stain seeps out on one of them
    dirty = true;
    if (spread) {
      if ((tick & 31) == 2) seep(Tf);
      else if ((tick & 31) == 18) seep(Pf);
    }
  }
}

// the line's darkness by the blurred line field: crisp and narrow dry, wide with a halo wet
inline void lineCurve(int wq) {
  const int lo = wq <= 512 ? 152 - ((wq * 12) >> 9) : 140 - (((wq - 512) * 24) >> 9);
  const int hi = lo + 22 + ((wq * 16) >> 10);
  const int halo = 6 + ((wq * 30) >> 10);
  const int h0 = lo - 64;
  for (int z = 0; z < 256; z++) {
    int d;
    if (z < h0) d = 0;
    else if (z < lo) d = ((z - h0) * halo) >> 6;
    else if (z < hi) d = halo + ((z - lo) * (232 - halo)) / (hi - lo);
    else d = 232;
    LC[z] = (int16_t)d;
  }
}

// the figure's tables: grain, curl stripes and quilt pillows, each with its shimmer
inline void figureTables(int fq) {
  int ac;
  if (fq < 64) ac = (fq * 28) >> 6;
  else if (fq < 320) ac = 28 + (((fq - 64) * 52) >> 8);
  else if (fq < 576) ac = 80;
  else ac = 80 - ((fq - 576) * 40) / 448;
  const int aq = fq < 512 ? 0 : ((fq - 512) * 156) >> 9;
  quilt = aq != 0;
  const int ag = 10 - ((fq * 4) >> 10);
  for (int i = 0; i < 1024; i++) {
    const int v = SIN[(i + 256) & 1023];
    const int sharp = (v + ((v * (v < 0 ? -v : v)) >> 14)) >> 1;
    SHC[i] = (int16_t)((sharp * ac) >> 14);
    SHQ[i] = (int16_t)(v > 0 ? (v * aq) >> 15 : (v * aq) >> 14);
    GR[i] = (int16_t)(((SIN[i] * ag) >> 14) + ((SIN[(i * 3 + 200) & 1023] * ag) >> 15));
  }
}

inline void derive(int cq, int wq, int fq) {
  // spores a step in 2^16: 0.4 a second at 0, doubling each unit; a dead colony leaves 1.5 to 2.3 tries at new ones
  int s = 437 << (cq >> 8);
  s += (s * (cq & 255)) >> 8;
  spr = s;
  reseed = 98304 + cq * 48;
  // a colony's size in cells: 360 at 0, halving each unit to 90 at the opening, then down to 40 at 4
  int cb;
  if (cq <= 512) {
    cb = 360 >> (cq >> 8);
    cb -= (cb * (cq & 255)) >> 9;
  } else {
    cb = 90 - (((cq - 512) * 50) >> 9);
  }
  capB = cb;
  att = wq <= 512 ? 140 + ((wq * 85) >> 9) : 225 + (((wq - 512) * 155) >> 9);
  fight = wq <= 512 ? 0 : ((wq - 512) * 6) >> 9;
  weakCap = wq <= 512 ? 0 : ((wq - 512) * 255) >> 9;
  bgain = 16 + ((wq * 170) >> 10);
  pTeal = 6 + ((wq * 26) >> 10);
  pSal = 5 + ((wq * 22) >> 10);
  sgain = 30 + ((wq * 140) >> 10);
  spread = wq < 640 ? 0 : 150 + (((wq - 640) * 90) >> 10);
  if (wq != wqBuilt) {
    wqBuilt = wq;
    lineCurve(wq);
  }
  if (fq != fqBuilt) {
    fqBuilt = fq;
    figureTables(fq);
  }
}

inline void prime() {
  seed = esp_random() | 1u;
  for (int y = 0; y < VH; y++) baseRow(y);
  for (int i = 0; i < PRIME; i++) step();
}

void setup() {
  // sine in Q14 from an integer Taylor polynomial on the first quarter
  for (int i = 0; i <= 256; i++) {
    const int x = (i * 25736) >> 8;
    const int x2 = (x * x) >> 14;
    int t = x, s = x;
    for (int k = 2; k <= 8; k += 2) {
      t = -(((t * x2) >> 14) / (k * (k + 1)));
      s += t;
    }
    s = s > 16384 ? 16384 : s < 0 ? 0 : s;
    SIN[i] = (int16_t)s;
    SIN[512 - i] = (int16_t)s;
    SIN[(512 + i) & 1023] = (int16_t)-s;
    SIN[(1024 - i) & 1023] = (int16_t)-s;
  }
  if (!own) {
    own = (uint8_t*)PFMem::alloc(NC);
    Zf = (uint8_t*)PFMem::alloc(NC);
    Bf = (uint16_t*)PFMem::alloc(NC * sizeof(uint16_t));
    Tf = (uint16_t*)PFMem::alloc(NC * sizeof(uint16_t));
    Pf = (uint16_t*)PFMem::alloc(NC * sizeof(uint16_t));
    BASEf = (uint8_t*)PFMem::alloc(VN * 3);
    CPa = (uint32_t*)PFMem::alloc(VN * sizeof(uint32_t));
    CPb = (uint32_t*)PFMem::alloc(VN * sizeof(uint32_t));
    H2f = (uint32_t*)PFMem::alloc(VH * FRAME_W * 2 * sizeof(uint32_t));
  }
  if (!own || !Zf || !Bf || !Tf || !Pf || !BASEf || !CPa || !CPb || !H2f) {
    own = nullptr;
    return;
  }
  for (int c = 0; c < NC; c++) {
    own[c] = 0;
    Zf[c] = 0;
    Bf[c] = 0;
    Tf[c] = 0;
    Pf[c] = 0;
  }
  for (int k = 0; k < 256; k++) {
    alive[k] = dead[k] = kind[k] = blr[k] = 0;
    cnt[k] = life[k] = cap[k] = rp[k] = 0;
  }
  primed = false;
  seed = 1;
  acc = 0;
  tick = 0;
  nextId = 1;
  pos = 8;
  rows = 0;
  wood = 0;
  sporeAcc = 0;
  wqBuilt = -1;
  fqBuilt = -1;
  dirty = true;
  hMode = -1;
  oA = 0x2545f491u;
  oB = 0x9e3779b9u;
  oD = 0x7f4a7c15u;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &matchK, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &coloniesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &moistureK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &figureK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!own) return;
  const float k1 = matchK < 0.0f ? 0.0f : matchK > 3.0f ? 3.0f : matchK;
  const float k2 = coloniesK < 0.0f ? 0.0f : coloniesK > 4.0f ? 4.0f : coloniesK;
  const float k3 = moistureK < -1.0f ? -1.0f : moistureK > 1.0f ? 1.0f : moistureK;
  const float k4 = figureK < 0.0f ? 0.0f : figureK > 1.0f ? 1.0f : figureK;
  const int md = PFMath::ifloor(k1 + 0.5f);
  mode = md > 3 ? 3 : md;
  derive(PFMath::ifloor(k2 * 256.0f), PFMath::ifloor((k3 + 1.0f) * 512.0f), PFMath::ifloor(k4 * 1024.0f));
  if (!primed) {
    primed = true;
    prime();
  }
  uint32_t us = dt > 0.0f ? (uint32_t)(dt * 1000000.0f + 0.5f) : 0u;
  if (us > 200000u) us = 200000u;
  oA += us * 147u;
  oB += us * 91u;
  oD += us * 61u;
  acc += (int32_t)us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

// each cell's colour: bare wood, then bleach, then stain; and the line field, blurred. Every fourth step, halfway
// between two layer passes, and when the board moves a row: other frames reuse it
inline void colourCells() {
  const uint8_t* Z = Zf;
  const uint8_t* bs = BASEf;
  for (int y = 0, c = 0; y < VH; y++) {
    const int up = y > 0 ? -CW : 0, dn = CW;
    for (int x = 0; x < CW; x++, c++, bs += 3) {
      int r = bs[0], g = bs[1], b = bs[2];
      const int wb = ((Bf[c] >> 8) * 150) >> 8;
      if (wb) {
        r += ((PALE[0] - r) * wb) >> 8;
        g += ((PALE[1] - g) * wb) >> 8;
        b += ((PALE[2] - b) * wb) >> 8;
      }
      const int wt = ((Tf[c] >> 8) * 220) >> 8;
      if (wt) {
        r += ((TEAL[0] - r) * wt) >> 8;
        g += ((TEAL[1] - g) * wt) >> 8;
        b += ((TEAL[2] - b) * wt) >> 8;
      }
      const int wp = ((Pf[c] >> 8) * 210) >> 8;
      if (wp) {
        r += ((SALMON[0] - r) * wp) >> 8;
        g += ((SALMON[1] - g) * wp) >> 8;
        b += ((SALMON[2] - b) * wp) >> 8;
      }
      CPa[c] = (uint32_t)r | ((uint32_t)b << 16);
      // a 3 x 3 blur at one and a half times its weight, never above the darkest cell round it
      const int lf = x > 0 ? -1 : 0, rt = x < CW - 1 ? 1 : 0;
      const int z0 = Z[c], zl = Z[c + lf], zr = Z[c + rt], zu = Z[c + up], zd = Z[c + dn];
      const int z1 = Z[c + up + lf], z2 = Z[c + up + rt], z3 = Z[c + dn + lf], z4 = Z[c + dn + rt];
      int m = z0 > zl ? z0 : zl;
      if (zr > m) m = zr;
      if (zu > m) m = zu;
      if (zd > m) m = zd;
      if (z1 > m) m = z1;
      if (z2 > m) m = z2;
      if (z3 > m) m = z3;
      if (z4 > m) m = z4;
      int l = 0;
      if (m) {
        l = ((z0 * 4 + (zl + zr + zu + zd) * 2 + z1 + z2 + z3 + z4) * 3) >> 5;
        if (l > m) l = m;
      }
      CPb[c] = (uint32_t)g | ((uint32_t)l << 16);
    }
  }
}

// each cell row spread over the frame's 64 columns, again when the matching changes.
// a + ((b - a) * f >> 8) is (a * (256 - f) + b * f) >> 8, so two channels blend in one word without a carry
inline void spreadRows() {
  for (int y = 0; y < VH; y++) {
    const int c0 = y * CW;
    uint32_t* o = H2f + y * FRAME_W * 2;
    for (int x = 0; x < FRAME_W; x++, o += 2) {
      const int a = c0 + CX0[x];
      const uint32_t fx = (uint32_t)CFX[x], gx = 256u - fx;
      o[0] = ((CPa[a] * gx + CPa[a + 1] * fx) >> 8) & 0x00FF00FFu;
      o[1] = ((CPb[a] * gx + CPb[a + 1] * fx) >> 8) & 0x00FF00FFu;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!own || !primed) {
    PFCanvas::present();
    return;
  }

  // the light: its phase rolls the figure, mirrored panels take it backwards; a soft gradient follows it
  const int sA = SIN[oA >> 22], sB = SIN[oB >> 22], sD = SIN[oD >> 22];
  const int phi = ((sA * 300) >> 14) + ((sB * 240) >> 14);
  const int PH[2] = {phi & 1023, -phi & 1023};
  const int gx = (sA * 40) >> 14, gy = (sD * 36) >> 14;
  const bool seamed = mode != 0;

  for (int x = 0; x < FRAME_W; x++) {
    int sx = x, fl = 0;
    if (mode == 1 || mode == 3) {
      if (x >= 32) {
        sx = 63 - x;
        fl = 1;
      }
    } else if (mode == 2) {
      sx = x & 31;
    }
    const int u = sx * 128 - 64;
    int i = u >> 8, f = u & 255;
    if (u < 0) {
      i = 0;
      f = 0;
    }
    if (i > CW - 2) {
      i = CW - 2;
      f = 255;
    }
    CX0[x] = i;
    CFX[x] = f;
    CFL[x] = fl;
    CWB[x] = sx * 24;
    CGX[x] = sx * 190 + ((SIN[(sx * 37) & 1023] * 300) >> 14);
    CQA[x] = sx * 43;
    CQB[x] = -sx * 29;
    CLX[x] = (((x - 32) * gx) >> 5) + (seamed && (x == 31 || x == 32) ? -44 : 0);
  }
  if (dirty) {
    dirty = false;
    colourCells();
    hMode = -1;
  }
  if (hMode != mode) {
    hMode = mode;
    spreadRows();
  }
  for (int y = 0; y < FRAME_H; y++) {
    int sy = y, fl = 0;
    if (mode == 3) {
      if (y < 64) {
        sy = y + 64;
      } else {
        sy = 191 - y;
        fl = 1;
      }
    }
    const int wy = sy * 256 + 128 + pos;
    const int u = (wy - 256) >> 1;
    int i = u >> 8, f = u & 255;
    if (u < 0) {
      i = 0;
      f = 0;
    }
    RI0[y] = i * FRAME_W * 2;
    RFY[y] = f;
    RFL[y] = fl;
    const uint32_t wq = wood + (uint32_t)(sy * 256 + 128);
    RPC[y] = (int32_t)(((wq * 150u) >> 8) + (uint32_t)((SIN[((wq * 22u) >> 8) & 1023] * 300) >> 14) + (uint32_t)((SIN[((wq * 9u) >> 8) & 1023] * 260) >> 14)) & 1023;
    RWB[y] = (int32_t)(((wq * 3u) >> 8) & 1023);
    RG[y] = (SIN[((wq * 7u) >> 8) & 1023] * 150) >> 14;
    RQA[y] = (int32_t)(((wq * 31u) >> 8) & 1023);
    RQB[y] = (int32_t)(((wq * 47u) >> 8) & 1023);
    RLY[y] = (((y - 64) * gy) >> 6) + (mode == 3 && (y == 63 || y == 64) ? -44 : 0);
  }

  const bool q4 = quilt;
  for (int y = 0; y < FRAME_H; y++) {
    const uint32_t* pa = H2f + RI0[y];
    const uint32_t* pb = pa + FRAME_W * 2;
    const uint32_t fb = (uint32_t)RFY[y], fa = 256u - fb;
    const int rfl = RFL[y];
    const int pcR = RPC[y], wbR = RWB[y], gR = RG[y], qaR = RQA[y], qbR = RQB[y], lyR = 256 + RLY[y];
    for (int x = 0; x < FRAME_W; x++, pa += 2, pb += 2) {
      const uint32_t rb = (pa[0] * fa + pb[0] * fb) >> 8;
      const uint32_t gl = (pa[1] * fa + pb[1] * fb) >> 8;
      int rr = (int)(rb & 255u), bb = (int)(rb >> 16);
      int gg = (int)(gl & 255u);
      const int ll = (int)(gl >> 16);
      const int ph = PH[CFL[x] ^ rfl];
      const int wv = SIN[(CWB[x] + wbR) & 1023];
      const int pc = (pcR + ((wv * 220) >> 14)) & 1023;
      int s = lyR + CLX[x] + GR[(CGX[x] + gR) & 1023] + SHC[(pc + ph) & 1023];
      if (q4) {
        const int ww = (wv * 240) >> 14;
        const int q = (((SIN[(CQA[x] + qaR + ww) & 1023] + SIN[(CQB[x] + qbR - ww) & 1023]) * 230) >> 14) & 1023;
        s += SHQ[(q + ph) & 1023];
      }
      if (s < 0) s = 0;
      rr = (rr * s) >> 8;
      gg = (gg * s) >> 8;
      bb = (bb * s) >> 8;
      if (rr > 255) rr = 255;
      if (gg > 255) gg = 255;
      if (bb > 255) bb = 255;
      const int d = LC[ll];
      if (d) {
        rr += ((LINE[0] - rr) * d) >> 8;
        gg += ((LINE[1] - gg) * d) >> 8;
        bb += ((LINE[2] - bb) * d) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)rr, (uint8_t)gg, (uint8_t)bb);
    }
  }
  PFCanvas::present();
}
}  // namespace SpaltedMaple
