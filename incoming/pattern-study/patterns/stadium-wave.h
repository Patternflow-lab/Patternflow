// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Stadium Wave
// Author:  patternflow-lab
// Lineage: the Mexican wave in football crowds (Farkas, Helbing and Vicsek measured one in Nature, 2002, year from memory); the front on a ring, the zone table and the drawing original, pattern round 339
// Twin:    incoming/pattern-study/patterns/stadium-wave.js (the JavaScript is the source of truth)
//
// The device's copy of Stadium Wave, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call runs anywhere: the sine comes from an integer
// polynomial and every table is counted out in integers. The state is the
// fronts (up to six: where on the ring each began, how long it has run, how
// much strength it had, how fast it goes) and the clocks, all 32-bit
// integers in microseconds. A frame first gives every seat the murmur of its
// stretch of the stands (32 knots), then runs each live front over the seats
// (a table read for the time it reached the seat, one for the strength it
// still has, a hash for this seat's share in this front, a few multiplies),
// then the floodlight lattice (45 knots, three colours each). Drawing is one
// table read and three lattice blends a LED. Turning Bowl or Rows rebuilds
// the stand, the 8192-cell map and the seats, once per step of the knob: it
// costs about five frames' time, in the one frame where the step lands. Worst
// case is every knob up: 542 seats and up to six live fronts, about 9.2 ms on
// the board. The first frame also runs the 600 steps that bring the fronts
// to where a running panel would have them.
// Buffers from PFMem in setup(), 16 KB: the map of cells. Statics come to
// 26.8 KB: the seats' arrays (1024 of each), the zone tables, the colour
// tables and the lattice. The clocks wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace StadiumWave {
const char* NAME = "Stadium Wave";
const char* const KNOB_LABELS[4] = {"Bowl", "Fever", "Hold", "Rows"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NOSEAT = 1023;       // a cell with no seat in it
constexpr int MAXS = 1024;
constexpr int NB = 256;          // phase bins round the ring
constexpr int NF = 6;            // fronts
constexpr int VB = 60;           // LED a second for a front at the nominal speed
constexpr int32_t RISE = 131072;
constexpr int32_t FALL = 262144;
constexpr int32_t WINMAX = 3600000;
constexpr int32_t TAIL = 3600000;
constexpr int LAPS = 4;
constexpr int LIGHT0 = 90;       // the stands, and 120 on the pitch
constexpr int LIGHTA = 260;
constexpr int PITCH0 = 120;
constexpr int PITCHA = 230;
constexpr int LG = 4;            // log2 of the knot spacing of the floodlight lattice
constexpr int LC = (FRAME_W >> LG) + 1;
constexpr int LRW = (FRAME_H >> LG) + 1;
constexpr int FLASH = 12;        // in 1024: seats whose camera flashes in a given pair of frames

// knobs, opening where the Lab opens them
float bowl = 0.0f;
float fever = 2.0f;
float hold = 0.0f;
float rows = 3.0f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
int16_t SM[65];      // a smooth step over 64 slices, Q8

// the sixteen zones of the ring, clockwise from the top middle: how warm, how fast (Q8, 256 is 60 LED a second),
// and how many seats wear the home and the away colours (Q8)
static const int16_t ZRESP[16] = {235, 200, 120, 90, 85, 130, 215, 245, 255, 225, 120, 20, 25, 110, 200, 235};
static const int16_t ZSPD[16] = {270, 262, 240, 230, 225, 240, 262, 275, 280, 265, 235, 195, 190, 232, 262, 270};
static const int16_t ZHOME[16] = {8, 8, 8, 8, 20, 70, 170, 225, 230, 190, 60, 8, 8, 8, 8, 8};
static const int16_t ZAWAY[16] = {225, 190, 60, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 70, 170, 225};

// shirts: red, white, blue, yellow, then street clothes
static const uint8_t SHIRT[48] = {
    214, 28, 44, 232, 232, 236, 36, 84, 214, 246, 204, 36,
    58, 58, 66, 132, 132, 140, 190, 170, 132, 122, 78, 52, 34, 46, 104, 120, 30, 48, 104, 138, 190, 150, 120, 60,
    40, 84, 92, 160, 104, 116, 34, 34, 40, 170, 100, 52,
};
static const uint8_t HEADC[12] = {238, 194, 164, 206, 152, 112, 150, 100, 70, 74, 52, 42};
static const int FLOOR3[3] = {10, 12, 20};
static const int HANDC[3] = {255, 236, 196};
// concourse, stand floor, light stripe of the pitch, dark stripe, white line
static const uint8_t BGC[15] = {14, 16, 28, 10, 12, 20, 24, 98, 38, 16, 78, 30, 176, 206, 180};

// the colours of a person at each degree of standing (0 seated .. 15 up): head, shoulders, arms, hands
uint8_t HDT[4 * 16 * 3];
uint8_t SHT[16 * 16 * 3];
uint8_t EXT[16 * 16 * 3];
uint8_t HNT[16 * 3];

// the seats' path, scratch
int32_t PX[140], PY[140], PC[140], CM[4];
int NP = 0;

// state
int curKq = -99, curRows = 0, curFq = -1;
uint32_t salt = 0;
int ns = 0;
int32_t lavg4 = 6000, holdUs = 560000, hf = 256;
int32_t TTAB[NB + 1], DAB[NB + 1], ttot = 1, dlap = 1;
int32_t SPD[NB], RESP[NB], HM[NB], AW[NB];
uint8_t SB[MAXS], SJ[MAXS], SP[MAXS];
uint16_t SR[MAXS], SI[MAXS];
int32_t MK[32];
uint8_t POSE[MAXS];
uint16_t LIVE[MAXS];
// fronts: origin bin, nominal time run, nominal time it ends, strength at birth, speed (Q10), alive, serial
int32_t fo[NF], ft[NF], fe[NF], fs[NF], fm[NF], fz[NF];
uint8_t fa[NF];
int32_t serial = 0, timer = 0, fc = 0;
bool rolled = false;
// clocks, 32-bit
uint32_t oG = 0x1b873593u, oI = 0x2545f491u, oB = 0, oM = 0;
int16_t KV[3 * LC * LRW];
int16_t LR[3 * FRAME_H * LC];
// from PFMem: the map of cells, a seat's index and its role, or a kind of ground
uint16_t* MAP = nullptr;

// The JavaScript's Math.random() draws, in the same order, as 32-bit draws.
inline uint32_t rnd32() { return esp_random(); }

inline uint32_t hash(uint32_t n) {
  uint32_t h = (n ^ 0x2c1b3c6du) * 0x9e3779b1u;
  h ^= h >> 15;
  h *= 0x85ebca6bu;
  h ^= h >> 13;
  return h;
}

inline int iabs(int v) { return v < 0 ? -v : v; }

int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// is the point (dx, dy) from the centre, Q4, inside the rounded rectangle of half sides A, B and corner radii Rx, Ry
inline bool inside(int dx, int dy, int A, int B, int Rx, int Ry) {
  if (dx > A || dy > B) return false;
  const int u = dx - (A - Rx);
  const int v = dy - (B - Ry);
  if (u <= 0 || v <= 0) return true;
  return (int64_t)u * u * Ry * Ry + (int64_t)v * v * Rx * Rx <= (int64_t)Rx * Rx * Ry * Ry;
}

void addPt(int x, int y) {
  PX[NP] = x;
  PY[NP] = y;
  if (NP) {
    const int dx = x - PX[NP - 1];
    const int dy = y - PY[NP - 1];
    PC[NP] = PC[NP - 1] + isqrt((dx * dx + dy * dy) << 8);
  } else PC[0] = 0;
  NP++;
}

void arcPts(int ccx, int ccy, int Rx, int Ry, int a0, int j) {
  for (int i = 1; i <= 32; i++) {
    const int a = a0 + i * 8;
    addPt(ccx + ((Rx * SIN[(a + 256) & 1023]) >> 14), ccy + ((Ry * SIN[a & 1023]) >> 14));
    if (i == 16) CM[j] = PC[NP - 1];
  }
}

// the closed path of one row of seats from the top middle, clockwise, in Q4; returns its length in Q8
int buildPath(int A, int B, int Rx, int Ry) {
  const int cx = 512, cy = 1024, sx = A - Rx, sy = B - Ry;
  NP = 0;
  addPt(cx, cy - B);
  addPt(cx + sx, cy - B);
  arcPts(cx + sx, cy - sy, Rx, Ry, 768, 0);
  addPt(cx + A, cy + sy);
  arcPts(cx + sx, cy + sy, Rx, Ry, 0, 1);
  addPt(cx - sx, cy + B);
  arcPts(cx - sx, cy + sy, Rx, Ry, 256, 2);
  addPt(cx - A, cy - sy);
  arcPts(cx - sx, cy - sy, Rx, Ry, 512, 3);
  addPt(cx, cy - B);
  return PC[NP - 1];
}

// the stand: the seats' cells, the pitch and its lines, the concourse
void buildBowl(int kq, int nrows) {
  // the outer edge's corner radii by Bowl: ellipse, oval, rounded rectangle, rectangle (Q4)
  static const int KRX[4] = {496, 496, 288, 112};
  static const int KRY[4] = {1008, 544, 288, 112};
  const int i = ((kq + 8) >> 3) > 2 ? 2 : ((kq + 8) >> 3);
  const int f = kq + 8 - 8 * i;
  const int RX = KRX[i] + (((KRX[i + 1] - KRX[i]) * f) >> 3);
  const int RY = KRY[i] + (((KRY[i + 1] - KRY[i]) * f) >> 3);
  const int gapHalf = kq > 8 ? ((kq - 8) * 144) >> 3 : 0;
  const int A = 496, B = 1008;

  // the pitch: inside the last row and a LED of boards
  const int dF = 48 * nrows + 16;
  const int Af = A - dF, Bf = B - dF;
  const int Rxf = RX - dF < 32 ? 32 : RX - dF, Ryf = RY - dF < 32 ? 32 : RY - dF;
  const int t1 = Af - 32, t2 = Bf - 32;
  const int t1x = Rxf - 32 < 32 ? 32 : Rxf - 32, t1y = Ryf - 32 < 32 ? 32 : Ryf - 32;
  const int u1 = Af - 64, u2 = Bf - 64;
  const int u1x = Rxf - 64 < 32 ? 32 : Rxf - 64, u1y = Ryf - 64 < 32 ? 32 : Ryf - 64;
  const bool touch = Af >= 160;
  const bool half = Af >= 128;
  int rc = (Af >> 4) - 5;
  rc = rc > 14 ? 14 : rc;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int dx = iabs(x * 16 + 8 - 512);
      const int dy = iabs(y * 16 + 8 - 1024);
      int kind, shade = 0;
      if (!inside(dx, dy, A, B, RX, RY)) {
        kind = 0;
        // the nearest corner lamp's glow, 20 LED across
        const int ex = 512 - dx, ey = 1024 - dy;
        const int dd = isqrt((ex * ex + ey * ey) >> 8);
        shade = dd < 20 ? 7 - ((dd * 7) / 20) : 0;
      } else if (!inside(dx, dy, Af, Bf, Rxf, Ryf)) kind = 1;
      else {
        kind = ((y >> 3) & 1) ? 3 : 2;
        const bool inT = inside(dx, dy, t1, t2, t1x, t1y);
        if (touch && inT && !inside(dx, dy, u1, u2, u1x, u1y)) kind = 4;
        if (half && inT && (y == 63 || y == 64)) kind = 4;
        if (rc >= 7) {
          const int d2 = dx * dx + dy * dy;
          if (d2 < rc * rc * 256 && d2 >= (rc - 2) * (rc - 2) * 256) kind = 4;
        }
      }
      MAP[y * FRAME_W + x] = (uint16_t)(NOSEAT | (kind << 10) | (shade << 13));
    }

  // the seats, row by row from the outside in
  int n_s = 0;
  int ltot = 0;
  for (int r = 0; r < nrows; r++) {
    const int d = 24 + 48 * r;
    const int Ar = A - d, Br = B - d;
    const int Rxr = RX - d < 32 ? 32 : RX - d, Ryr = RY - d < 32 ? 32 : RY - d;
    const int L8 = buildPath(Ar, Br, Rxr, Ryr);
    ltot += L8;
    const int n = (L8 + 384) / 768;
    int seg = 0;
    for (int k = 0; k < n; k++) {
      const int dist = (int)(((int64_t)(2 * k + 1) * L8) / (2 * n));
      while (seg < NP - 2 && PC[seg + 1] <= dist) seg++;
      // where the seat sits and which way it faces: the pitch is to the left of the way the path runs
      const int sl = PC[seg + 1] - PC[seg];
      const int dxs = PX[seg + 1] - PX[seg];
      const int dys = PY[seg + 1] - PY[seg];
      const int xq = PX[seg] + (sl ? (dxs * (dist - PC[seg])) / sl : 0);
      const int yq = PY[seg] + (sl ? (dys * (dist - PC[seg])) / sl : 0);
      bool hidden = false;
      if (gapHalf)
        for (int j = 0; j < 4; j++)
          if (iabs(dist - CM[j]) < gapHalf * 16) hidden = true;
      if (hidden) continue;
      const int nx = -dys, ny = dxs;
      int fx = 0, fy = 0;
      if (iabs(nx) > iabs(ny)) fx = nx > 0 ? 1 : -1;
      else fy = ny > 0 ? 1 : -1;
      const int tx = fy, ty = -fx;
      const int bin = ((2 * k + 1) * 128) / n;
      const int s = n_s++;
      // this seat's own draws: delay, hold, shirt, head, murmur phase
      const uint32_t h0 = hash((uint32_t)(k + 1) * 0x9e3779b1u ^ (uint32_t)(r + 1) * 0x85ebca6bu ^ salt);
      const uint32_t h1 = hash(h0 + 0x68e31da4u);
      const int a = (int)(h0 & 1023), b = (int)((h0 >> 10) & 1023);
      SB[s] = (uint8_t)bin;
      SR[s] = (uint16_t)(156 + ((((a * b) >> 10) * 1250) >> 10) + r * 70);
      SJ[s] = (uint8_t)((h0 >> 20) & 255);
      const int r1 = (int)(h1 & 255);
      int pal;
      if (r1 < HM[bin]) pal = (int)((h1 >> 8) & 1);
      else if (r1 < HM[bin] + AW[bin]) pal = 2 + (int)((h1 >> 8) & 1);
      else pal = 4 + (((int)((h1 >> 9) & 1023) * 12) >> 10);
      SP[s] = (uint8_t)(pal | (((h1 >> 20) & 3) << 4));
      SI[s] = (uint16_t)((h1 >> 22) & 1023);
      // the cell: head in the middle, shoulders, torso, and the arms and hands that only show when standing
      const int cx = xq >> 4, cy = yq >> 4;
      for (int v = 0; v < 3; v++)
        for (int u = 0; u < 3; u++) {
          const int role = v == 0 ? (u == 1 ? 2 : 3) : v == 1 ? (u == 1 ? 0 : 1) : u == 1 ? 1 : 2;
          const int wx = cx + (u - 1) * tx + (1 - v) * fx;
          const int wy = cy + (u - 1) * ty + (1 - v) * fy;
          if (wx < 0 || wx >= FRAME_W || wy < 0 || wy >= FRAME_H) continue;
          const int m = MAP[wy * FRAME_W + wx];
          if ((m & 1023) == NOSEAT || ((m >> 10) & 7) > role) MAP[wy * FRAME_W + wx] = (uint16_t)(s | (role << 10));
        }
    }
  }
  ns = n_s;
  lavg4 = ltot / nrows / 16;
}

// the time a front takes to cross each bin and what it loses there
void buildTables(int fq) {
  TTAB[0] = 0;
  for (int b = 0; b < NB; b++) TTAB[b + 1] = TTAB[b] + (int32_t)(((int64_t)1000000 * lavg4) / (16 * VB * SPD[b]));
  ttot = TTAB[NB];
  int dl = 5600 - 78 * fq;
  dl = dl < 700 ? 700 : dl;
  dlap = dl;
  int wtot = 0;
  for (int b = 0; b < NB; b++) wtot += 320 - RESP[b];
  int wc = 0;
  DAB[0] = 0;
  for (int b = 0; b < NB; b++) {
    wc += 320 - RESP[b];
    DAB[b + 1] = (dl * wc) / wtot;
  }
}

// the warmth, speed and colours of each bin, from the zone table, linearly between zone centres
void buildBins() {
  for (int b = 0; b < NB; b++) {
    const int u = 2 * b - 15 + 32;
    const int z0 = ((u >> 5) - 1) & 15, z1 = (u >> 5) & 15, fr = u & 31;
    RESP[b] = ZRESP[z0] + (((ZRESP[z1] - ZRESP[z0]) * fr) >> 5);
    SPD[b] = ZSPD[z0] + (((ZSPD[z1] - ZSPD[z0]) * fr) >> 5);
    HM[b] = ZHOME[z0] + (((ZHOME[z1] - ZHOME[z0]) * fr) >> 5);
    AW[b] = ZAWAY[z0] + (((ZAWAY[z1] - ZAWAY[z0]) * fr) >> 5);
  }
}

// how far a front born at bin o with strength s0 gets, as a nominal time
int32_t endOf(int o, int s0) {
  int dsum = 0;
  int32_t time = 0;
  const int32_t cap = LAPS * ttot;
  for (int step = 0; step < LAPS * NB; step++) {
    const int b = (o + step) & 255;
    const int dd = DAB[b + 1] - DAB[b];
    const int tt = TTAB[b + 1] - TTAB[b];
    if (dsum + dd >= s0) {
      const int32_t e = time + (dd ? (tt * (s0 - dsum)) / dd : 0);
      return e < cap ? e : cap;
    }
    dsum += dd;
    time += tt;
  }
  return cap;
}

void spawn(int fq) {
  const uint32_t rA = rnd32(), rB = rnd32(), rC = rnd32(), rD = rnd32(), rE = rnd32();
  int o;
  if ((rA >> 28) < 9) o = ((((rA >> 20) & 1) ? 128 : 0) + (int)(((uint64_t)rB * 25u) >> 32) - 12) & 255;
  else o = (int)(rB >> 24);
  const int mq = 870 + (int)((((rC >> 22) * 370u) >> 10));
  int s0 = 1300 + 38 * fq + (int)((((rD >> 20) * 900u) >> 12));
  s0 = s0 > 4095 ? 4095 : s0;
  int slot = -1;
  for (int f = 0; f < NF; f++)
    if (!fa[f]) {
      slot = f;
      break;
    }
  if (slot >= 0) {
    fa[slot] = 1;
    fo[slot] = o;
    ft[slot] = 0;
    fm[slot] = mq;
    fs[slot] = s0;
    fe[slot] = endOf(o, s0);
    fz[slot] = ++serial;
  }
  timer = (((1800000 - fq * 19000) >> 4) * (512 + (int32_t)(rE >> 22))) >> 6;
}

void stepFronts(int32_t us, int fq) {
  const int32_t gs = 1024 + ((SIN[oG >> 22] * 72) >> 14);
  int adv = 0;
  for (int f = 0; f < NF; f++) {
    if (!fa[f]) continue;
    const int32_t mqe = (fm[f] * gs) >> 10;
    ft[f] += (us * mqe) >> 10;
    if (ft[f] >= fe[f] + TAIL) fa[f] = 0;
    else if (ft[f] < fe[f]) adv++;
  }
  timer -= us;
  if (timer <= 0) {
    const int cap = 1 + ((fq * 3 + 63) >> 6);
    if (adv < cap) spawn(fq);
    else timer = 500000;
  }
  if (adv == 0 && timer > 600000) timer = 600000;
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8;
    const int f = i & 255;
    const int t = ((q & 1) ? 256 - f : f) << 6;
    const int t2 = (t * t) >> 14;
    int s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
    if (s > 16384) s = 16384;
    SIN[i] = (int16_t)(q >= 2 ? -s : s);
  }
  for (int i = 0; i <= 64; i++) SM[i] = (int16_t)((i * i * (192 - 2 * i)) >> 10);
  for (int h = 0; h < 16; h++) {
    const int sh = 112 + ((144 * h) / 15);
    const int ss = 104 + ((152 * h) / 15);
    int e = ((h - 2) * 256) / 8;
    e = e < 0 ? 0 : e > 256 ? 256 : e;
    int g = ((h - 5) * 256) / 6;
    g = g < 0 ? 0 : g > 256 ? 256 : g;
    for (int c = 0; c < 3; c++) {
      for (int v = 0; v < 4; v++) HDT[(v * 16 + h) * 3 + c] = (uint8_t)((HEADC[v * 3 + c] * sh) >> 8);
      for (int p = 0; p < 16; p++) {
        SHT[(p * 16 + h) * 3 + c] = (uint8_t)((SHIRT[p * 3 + c] * ss) >> 8);
        EXT[(p * 16 + h) * 3 + c] = (uint8_t)(FLOOR3[c] + (((((SHIRT[p * 3 + c] * 243) >> 8) - FLOOR3[c]) * e) >> 8));
      }
      HNT[h * 3 + c] = (uint8_t)(FLOOR3[c] + (((HANDC[c] - FLOOR3[c]) * g) >> 8));
    }
  }
  if (!MAP) MAP = (uint16_t*)PFMem::alloc(sizeof(uint16_t) * FRAME_W * FRAME_H);
  if (!MAP) return;

  curKq = -99;
  curRows = 0;
  curFq = -1;
  salt = rnd32();
  ns = 0;
  lavg4 = 6000;
  holdUs = 560000;
  hf = 256;
  ttot = 1;
  dlap = 1;
  for (int i = 0; i <= NB; i++) {
    TTAB[i] = 0;
    DAB[i] = 0;
  }
  for (int i = 0; i < MAXS; i++) {
    SB[i] = 0;
    SJ[i] = 0;
    SP[i] = 0;
    SR[i] = 0;
    SI[i] = 0;
    POSE[i] = 0;
    LIVE[i] = 0;
  }
  for (int i = 0; i < 32; i++) MK[i] = 0;
  for (int f = 0; f < NF; f++) {
    fo[f] = 0;
    ft[f] = 0;
    fe[f] = 0;
    fs[f] = 0;
    fm[f] = 0;
    fz[f] = 0;
    fa[f] = 0;
  }
  serial = 0;
  timer = 0;
  fc = 0;
  rolled = false;
  oG = 0x1b873593u;
  oI = 0x2545f491u;
  oB = 0;
  oM = 0;
  for (int i = 0; i < 3 * LC * LRW; i++) KV[i] = 0;
  for (int i = 0; i < 3 * FRAME_H * LC; i++) LR[i] = 0;
  for (int i = 0; i < FRAME_W * FRAME_H; i++) MAP[i] = (uint16_t)NOSEAT;
  buildBins();
}

// every seat's degree of standing, 0..15, from the fronts and the murmur
void poses(int fq) {
  // how lively each stretch of the stands is: knots every 8 bins round the ring, new ones every 2.1 s, blended in time
  const uint32_t slot = oM >> 21;
  const int ftm = (int)((oM >> 13) & 255);
  for (int i = 0; i < 32; i++) {
    const uint32_t k0 = (uint32_t)(i + 1) * 0x85ebca6bu ^ salt;
    const int a = (int)(hash(slot * 0x9e3779b1u ^ k0) >> 24);
    const int b = (int)(hash((slot + 1) * 0x9e3779b1u ^ k0) >> 24);
    MK[i] = a + (((b - a) * ftm) >> 8);
  }
  const int iph = (int)(oI >> 22);
  const int mur = 6 + (fq >> 2);
  for (int s = 0; s < ns; s++) {
    const int bin = SB[s], i0 = bin >> 3;
    const int v = MK[i0] + (((MK[(i0 + 1) & 31] - MK[i0]) * (bin & 7)) >> 3);
    const int h = v > 150 ? (((v - 150) * mur) >> 8) + ((SIN[(iph + SI[s]) & 1023] + 16384) >> 14) - 1 : 0;
    POSE[s] = (uint8_t)(h < 0 ? 0 : h);
    LIVE[s] = (uint16_t)(40 + ((v * 216) >> 8));
  }
  for (int f = 0; f < NF; f++) {
    if (!fa[f]) continue;
    const int o = fo[f];
    const int32_t tau = ft[f], s0 = fs[f];
    const int32_t to = TTAB[o], dofs = DAB[o];
    const int32_t rinv = 1048576 / fm[f];
    const uint32_t zk = (uint32_t)fz[f] * 0x9e3779b1u ^ salt;
    for (int s = 0; s < ns; s++) {
      const int b = SB[s];
      int32_t d = tau - (TTAB[b] - to + (b < o ? ttot : 0));
      if (d < 0) continue;
      int lap = 0;
      while (d >= ttot) {
        d -= ttot;
        lap++;
      }
      if (d >= WINMAX) continue;
      const int32_t sp = s0 - (DAB[b] - dofs + (b < o ? dlap : 0)) - lap * dlap;
      if (sp <= 0) continue;
      const int32_t t = (((d >> 4) * rinv) >> 6) - ((int32_t)SR[s] << 8);
      if (t < 0) continue;
      const int32_t hs = holdUs + (((SJ[s] - 128) * holdUs) >> 9);
      int p8;
      if (t < RISE) p8 = SM[t >> 11];
      else if (t < RISE + hs) p8 = 256;
      else {
        const int32_t u = t - RISE - hs;
        if (u >= FALL) continue;
        p8 = 256 - SM[u >> 12];
      }
      const int pf = (int)(hash((uint32_t)s * 0x85ebca6bu ^ zk) >> 24);
      int amp = ((((sp * 140) >> 10) * ((LIVE[s] * pf * 5) >> 10)) >> 8) * hf >> 8;
      amp = amp > 255 ? 255 : amp;
      const int h = (p8 * amp) >> 12;
      if (h > POSE[s]) POSE[s] = (uint8_t)h;
    }
  }
  // at high Fever the ones standing bounce
  if (fq > 32) {
    const int bq = ((fq - 32) * 3) >> 5;
    const int ph = (int)(oB >> 22);
    for (int s = 0; s < ns; s++) {
      int h = POSE[s];
      if (h >= 8) {
        h += (SIN[(ph + SI[s]) & 1023] * bq) >> 14;
        POSE[s] = (uint8_t)(h < 0 ? 0 : h > 15 ? 15 : h);
      }
    }
  }
  // the hands glitter on the ones standing (bit 16) and cameras flash in the seats (bit 32)
  const uint32_t fr = (uint32_t)(fc >> 1);
  for (int s = 0; s < ns; s++) {
    const uint32_t hh = hash((uint32_t)s * 0x9e3779b1u ^ fr * 0x85ebca6bu);
    if (POSE[s] >= 8 && (hh >> 29) == 0) POSE[s] |= 16;
    if ((int)((hh >> 8) & 1023) < FLASH) POSE[s] |= 32;
  }
}

// the floodlights' unevenness: a lattice of knots 16 LED apart that change every 4.2 s, three of them (red, green, blue) at each, a row of the picture at a time
void lights() {
  const uint32_t slot = oM >> 22;
  const int ftm = (int)((oM >> 14) & 255);
  for (int j = 0; j < LRW; j++)
    for (int i = 0; i < LC; i++)
      for (int c = 0; c < 3; c++) {
        const uint32_t k0 = (uint32_t)((j * LC + i) * 3 + c + 1) * 0x85ebca6bu ^ 0x3c6ef372u ^ salt;
        const int a = (int)(hash(slot * 0x9e3779b1u ^ k0) >> 24);
        const int b = (int)(hash((slot + 1) * 0x9e3779b1u ^ k0) >> 24);
        KV[(j * LC + i) * 3 + c] = (int16_t)(a + (((b - a) * ftm) >> 8));
      }
  const int L3 = LC * 3;
  for (int y = 0; y < FRAME_H; y++) {
    const int g = (y >> LG) * L3, fy = y & ((1 << LG) - 1);
    for (int i = 0; i < L3; i++) LR[y * L3 + i] = (int16_t)(KV[g + i] + (((KV[g + L3 + i] - KV[g + i]) * fy) >> LG));
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bowl, -1.0f, 2.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &fever, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hold, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &rows, 3.0f, 8.0f, 5.0f / 48.0f);
  if (!MAP) return;
  int kq = PFMath::ifloor(bowl * 8.0f + 0.5f);
  kq = kq < -8 ? -8 : kq > 16 ? 16 : kq;
  int fq = PFMath::ifloor(fever * 16.0f + 0.5f);
  fq = fq < 0 ? 0 : fq > 64 ? 64 : fq;
  int hq = PFMath::ifloor(hold * 8.0f + 0.5f);
  hq = hq < -8 ? -8 : hq > 8 ? 8 : hq;
  int rw = PFMath::ifloor(rows + 0.5f);
  rw = rw < 3 ? 3 : rw > 8 ? 8 : rw;
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  bool tabs = false;
  if (kq != curKq || rw != curRows) {
    curKq = kq;
    curRows = rw;
    buildBowl(kq, rw);
    tabs = true;
  }
  if (tabs || fq != curFq) {
    curFq = fq;
    buildTables(fq);
  }
  holdUs = 1000000 + hq * 120000;
  hf = 77 + (hq + 8) * 22;

  oG += (uint32_t)us * 330u;
  oI += (uint32_t)us * 2260u;
  oB += (uint32_t)us * 15032u;
  oM += (uint32_t)us;
  if (!rolled) {
    rolled = true;
    for (int i = 0; i < 600; i++) stepFronts(33333, fq);
  }
  stepFronts(us, fq);
  fc++;
  poses(fq);
  lights();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!MAP || curKq == -99) {
    PFCanvas::present();
    return;
  }
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int m = MAP[y * FRAME_W + x];
      const int q = (y * LC + (x >> LG)) * 3, fx = x & ((1 << LG) - 1);
      const int nr = LR[q] + (((LR[q + 3] - LR[q]) * fx) >> LG);
      const int ng = LR[q + 1] + (((LR[q + 4] - LR[q + 1]) * fx) >> LG);
      const int nb = LR[q + 2] + (((LR[q + 5] - LR[q + 2]) * fx) >> LG);
      const bool pit = (m & 1023) == NOSEAT && ((m >> 10) & 7) >= 2;
      const int nr2 = pit ? (nr * 3 + ng) >> 2 : nr, nb2 = pit ? (nb * 3 + ng) >> 2 : nb;
      const int l0 = pit ? PITCH0 : LIGHT0, la = pit ? PITCHA : LIGHTA;
      const int lr = l0 + ((nr2 * la) >> 8), lg = l0 + ((ng * la) >> 8), lb = l0 + ((nb2 * la) >> 8);
      const int seat = m & 1023;
      int r, g, b;
      if (seat == NOSEAT) {
        const int kind = (m >> 10) & 7;
        const int o = kind * 3;
        r = BGC[o];
        g = BGC[o + 1];
        b = BGC[o + 2];
        if (kind == 0) {
          const int sh = m >> 13;
          r += sh * 5;
          g += sh * 5;
          b += sh * 4;
        }
      } else {
        const int role = (m >> 10) & 7;
        const int pv = POSE[seat];
        const int h = pv & 15;
        const int sp = SP[seat];
        int o;
        if ((pv & 32) && role < 2) {
          r = 255;
          g = 250;
          b = 232;
        } else if (role == 0) {
          o = (((sp >> 4) * 16) + h) * 3;
          r = HDT[o];
          g = HDT[o + 1];
          b = HDT[o + 2];
        } else if (role == 1) {
          o = (((sp & 15) * 16) + h) * 3;
          r = SHT[o];
          g = SHT[o + 1];
          b = SHT[o + 2];
        } else if (role == 2) {
          o = (((sp & 15) * 16) + h) * 3;
          r = EXT[o];
          g = EXT[o + 1];
          b = EXT[o + 2];
        } else {
          int hh = h + ((pv & 16) ? 4 : 0);
          hh = hh > 15 ? 15 : hh;
          o = hh * 3;
          r = HNT[o];
          g = HNT[o + 1];
          b = HNT[o + 2];
        }
      }
      r = (r * lr) >> 8;
      g = (g * lg) >> 8;
      b = (b * lb) >> 8;
      PFCanvas::setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  PFCanvas::present();
}
}  // namespace StadiumWave
