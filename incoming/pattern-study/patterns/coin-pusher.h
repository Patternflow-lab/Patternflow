// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Coin Pusher
// Author:  patternflow-lab
// Lineage: the arcade coin pusher and penny falls machines (arcades of the 1970s, year from memory); the soft-disc solver on a spatial hash, the shelf as a one-way carrier and the drawing original, pattern round 348
// Twin:    incoming/pattern-study/patterns/coin-pusher.js (the JavaScript is the source of truth)
//
// The device's copy of Coin Pusher, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers, 120 steps a second (two a frame at 60 fps): a
// counting sort of up to 144 coins into 91 cells of 10 LED, one scan of the
// cells that keeps the pairs of coins close enough to touch (about 200 of
// them), then two passes of speeds handed down the chain of touching coins and
// two of pushes apart over that short list, and a few compares a coin for the
// shelf, the rails and the lip. A coin is drawn by testing the LEDs in its
// bounding box against its radius, about 80 a coin with its shadow, and one
// multiply for the shading of each LED it covers. The picture is built in a
// 24 KB frame from PFMem and copied out. setup() builds a cosine, a friction
// table, a neon chase and the rows of the deck from integers. No libm call
// runs at all, nothing is allocated after setup(), and the statics come to
// about 19 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CoinPusher {
const char* NAME = "Coin Pusher";
const char* const KNOB_LABELS[4] = {"Stroke", "Slick", "Pour", "Cant"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP_US = 8333;  // 120 model steps a second
constexpr int MAXSTEP = 10;
constexpr int MAXC = 144;
constexpr int MAXF = 10;
constexpr int MAXQ = 16;
constexpr int NCELL = 91;  // 7 by 13 cells of 10 LED
constexpr int GX = 7;
constexpr int GY = 13;
constexpr int CAPC = 12;  // most coins one coin reads from one cell
constexpr int PAIRMAX = 1400;  // most pairs of coins a step keeps
constexpr int PMARG = 512;      // a pair is kept when its centres are closer than the radii plus this, 2 LED in Q8
constexpr int ITER = 2;
constexpr int XMIN = 4 << 16;
constexpr int XMAX = 60 << 16;
constexpr int YMIN = 15 << 16;
constexpr int YLIP = 110 << 16;
constexpr int E0 = 27 << 16;
constexpr int LEAD = 98304;  // 1.5 LED
constexpr int STIFF = 224;
constexpr int MAXCORR = 128;  // most a coin is moved by one touch, Q8
constexpr int LOSSK = 12;     // what one touch costs a pushed speed, in quarters of the deck's friction
constexpr int VMAX = 32000;   // fastest coin, Q16 a step
constexpr int VEMAX = 44000;  // fastest shelf, Q16 a step
constexpr int PRE_UPDATES = 32;
constexpr int PRE_STEPS = 6;
constexpr int REL_STEPS = 11;
constexpr int FALL_STEPS = 30;
constexpr int PAY_FALL = 40;
constexpr int PAY_GLOW = 30;
constexpr uint32_t SHELF_K = 1853u;  // the shelf's turn is 2^32 / 1853 microseconds, 2.32 s
static const int SLOTX[3] = {15, 32, 49};

static const int RAD8[6] = {640, 768, 896, 768, 896, 1152};  // radius in Q8 LED: gold 5, 6 and 7, silver 6 and 7, green token 9 LED across
static const int KIND[6] = {0, 0, 0, 1, 1, 2};
static const int BASE[9] = {232, 172, 40, 208, 216, 232, 40, 208, 112};
static const int ALB[5] = {196, 226, 300, 140, 262};  // a coin's face from the centre out: dimple, field, ring, groove, rim
static const int DKZ[5] = {16, 28, 96, 36, 136};
static const int HKZ[5] = {0, 0, 34, 0, 150};
static const int BRASS[9] = {255, 226, 130, 218, 164, 56, 156, 106, 30};
static const int OVH[4] = {140, 176, 208, 236};

// A quarter of the cosine table in Q14, rounded from the double cosine the JavaScript uses. cosf rounds
// six of the 1024 entries the other way on the board and on a PC, so the table is written out.
static const int16_t QCOS[257] = {
  16384, 16384, 16383, 16381, 16379, 16376, 16373, 16369, 16364, 16359, 16353, 16347, 16340, 16332, 16324, 16315,
  16305, 16295, 16284, 16273, 16261, 16248, 16235, 16221, 16207, 16192, 16176, 16160, 16143, 16125, 16107, 16088,
  16069, 16049, 16029, 16008, 15986, 15964, 15941, 15917, 15893, 15868, 15843, 15817, 15791, 15763, 15736, 15707,
  15679, 15649, 15619, 15588, 15557, 15525, 15493, 15460, 15426, 15392, 15357, 15322, 15286, 15250, 15213, 15175,
  15137, 15098, 15059, 15019, 14978, 14937, 14896, 14854, 14811, 14768, 14724, 14680, 14635, 14589, 14543, 14497,
  14449, 14402, 14354, 14305, 14256, 14206, 14155, 14104, 14053, 14001, 13949, 13896, 13842, 13788, 13733, 13678,
  13623, 13567, 13510, 13453, 13395, 13337, 13279, 13219, 13160, 13100, 13039, 12978, 12916, 12854, 12792, 12729,
  12665, 12601, 12537, 12472, 12406, 12340, 12274, 12207, 12140, 12072, 12004, 11935, 11866, 11797, 11727, 11656,
  11585, 11514, 11442, 11370, 11297, 11224, 11151, 11077, 11003, 10928, 10853, 10778, 10702, 10625, 10549, 10471,
  10394, 10316, 10238, 10159, 10080, 10001, 9921, 9841, 9760, 9679, 9598, 9516, 9434, 9352, 9269, 9186,
  9102, 9019, 8935, 8850, 8765, 8680, 8595, 8509, 8423, 8337, 8250, 8163, 8076, 7988, 7900, 7812,
  7723, 7635, 7545, 7456, 7366, 7276, 7186, 7096, 7005, 6914, 6823, 6731, 6639, 6547, 6455, 6363,
  6270, 6177, 6084, 5990, 5897, 5803, 5708, 5614, 5520, 5425, 5330, 5235, 5139, 5044, 4948, 4852,
  4756, 4660, 4563, 4467, 4370, 4273, 4176, 4078, 3981, 3883, 3786, 3688, 3590, 3492, 3393, 3295,
  3196, 3098, 2999, 2900, 2801, 2702, 2603, 2503, 2404, 2305, 2205, 2105, 2006, 1906, 1806, 1706,
  1606, 1506, 1406, 1306, 1205, 1105, 1005, 904, 804, 704, 603, 503, 402, 302, 201, 101,
  0
};

// knobs, opening where the Lab opens them
float stroke = 0.0f;
float slick = 2.0f;
float pour = 0.0f;
float cant = 0.06f;

int16_t RV[256];   // each coin is a little bigger or smaller than its class
int16_t COS[1024];  // Q14, 1024 steps a turn
int32_t MU[49];    // deck friction a step in Q16, from sticky to slick
uint8_t ZN[65];    // zone of a coin's face by (d/r)^2 in steps of 4 of 256
uint8_t NEON[768];
uint8_t FLK[1024];
uint8_t BOX[H * 3];
uint8_t DECK[H * 3];
uint8_t SHELF[H * 3];
uint8_t TRAY[H * 3];
int16_t XA[W];
int16_t XV[W];
uint8_t* fb = nullptr;  // the frame being built, from PFMem

// the model
bool ready = false;
int acc = 0, pre = 0;
int S8 = 8192, muIdx = 24, nq = 896, tilt16 = 0;
int n = 0;
int32_t cx[MAXC], cy[MAXC], cvx[MAXC], cvy[MAXC], px[MAXC], py[MAXC];
uint8_t cls[MAXC], cv[MAXC], cf[MAXC];
int cell[NCELL + 1], fillp[NCELL], ord[MAXC], cc[MAXC];
int16_t rad[MAXC];
int np = 0;
uint8_t pa[PAIRMAX], pb[PAIRMAX];
int16_t pr[PAIRMAX];
int nf = 0;
int32_t fx[MAXF], fy[MAXF];
int ft[MAXF], fd[MAXF];
uint8_t fcls[MAXF], fcv[MAXF];
int nqp = 0;
int32_t qx[MAXQ], qy[MAXQ], qvx[MAXQ], qvy[MAXQ];
int qt[MAXQ];
uint8_t qcls[MAXQ], qcv[MAXQ];
int sg[3];
uint32_t shPh = 0;
int e16 = E0, owed = 0, thr = 0, pacc = 0, pend = 0, relT = 0;
uint32_t nL = 0, nR = 0x55555555u, nB = 0x2aaaaaaau, nF = 0;

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline uint32_t rnd32() { return esp_random(); }

static inline int isqrt(int v) {
  int r = 0;
  for (int b = 2048; b > 0; b >>= 1) {
    const int t = r + b;
    if (t * t <= v) r = t;
  }
  return r;
}

static inline int classOf(int k) {
  return k < 56 ? 0 : (k < 140 ? 1 : (k < 214 ? 2 : (k < 226 ? 3 : (k < 244 ? 4 : (k < 255 ? 2 : 5)))));
}

// the shelf's edge for its turn and stroke, Q16
static inline int shelfAt() {
  return E0 + (((S8 * (16384 - COS[shPh >> 22])) >> 15) * 256);
}

// how many coins the deck holds: the feed stops at this many, more for a bigger Pour
static inline int nmaxOf(int q) {
  return 84 + (((q - 256) * 26) >> 10);
}

void setup() {
  for (int i = 0; i < 256; i++) RV[i] = (int16_t)(((i & 31) - 16) * 2);
  for (int i = 0; i < 1024; i++) COS[i] = i < 256 ? QCOS[i] : (i <= 512 ? -QCOS[512 - i] : (i <= 768 ? -QCOS[i - 512] : QCOS[1024 - i]));
  {
    int m = 2731;
    for (int i = 0; i < 49; i++) {
      MU[i] = m;
      m = (m * 58750) >> 16;
    }
  }
  for (int i = 0; i < 65; i++) {
    const int t = i * 4;
    ZN[i] = (uint8_t)(t < 6 ? 0 : (t < 48 ? 1 : (t < 96 ? 2 : (t < 150 ? 3 : 4))));
  }
  for (int j = 0; j < 256; j++) {
    const int m = j < 128 ? j * 2 : (255 - j) * 2;
    const int bump = (16384 + COS[(j * 8) & 1023]) >> 7;
    const int k = 96 + ((((bump * bump) >> 8) * 160) >> 8);
    NEON[j * 3] = (uint8_t)((((255 * (256 - m) + 28 * m) >> 8) * k) >> 8);
    NEON[j * 3 + 1] = (uint8_t)((((36 * (256 - m) + 224 * m) >> 8) * k) >> 8);
    NEON[j * 3 + 2] = (uint8_t)((((190 * (256 - m) + 255 * m) >> 8) * k) >> 8);
  }
  for (int i = 0; i < 1024; i++) FLK[i] = (uint8_t)(220 + ((COS[(i * 3) & 1023] * 22) >> 14) + ((COS[(i * 8 + 99) & 1023] * 8) >> 14));

  for (int y = 0; y < 15; y++) {
    int r, g, b;
    if (y == 0) {
      r = 74; g = 86; b = 118;
    } else if (y == 1) {
      r = 40; g = 46; b = 70;
    } else if (y < 11) {
      r = 14 + ((y - 2) >> 2); g = 14 + ((y - 2) >> 2); b = 36 + (y - 2);
    } else if (y < 13) {
      r = 10; g = 10; b = 26;
    } else if (y == 13) {
      r = 5; g = 6; b = 14;
    } else {
      r = 3; g = 4; b = 9;
    }
    BOX[y * 3] = (uint8_t)r;
    BOX[y * 3 + 1] = (uint8_t)g;
    BOX[y * 3 + 2] = (uint8_t)b;
  }
  for (int y = 15; y < 110; y++) {
    const int t = ((y - 15) * 256) / 95;
    int dr = 11 + ((9 * t) >> 8), dg = 25 + ((15 * t) >> 8), db = 45 + ((19 * t) >> 8);
    int sr = 44 + ((12 * t) >> 8), sg2 = 70 + ((18 * t) >> 8), sb = 98 + ((20 * t) >> 8);
    if (y < 19) {
      dr = (dr * OVH[y - 15]) >> 8;
      dg = (dg * OVH[y - 15]) >> 8;
      db = (db * OVH[y - 15]) >> 8;
      sr = (sr * OVH[y - 15]) >> 8;
      sg2 = (sg2 * OVH[y - 15]) >> 8;
      sb = (sb * OVH[y - 15]) >> 8;
    }
    if (y == 108) {
      dr = 150; dg = 168; db = 196;
    }
    if (y == 109) {
      dr = 84; dg = 98; db = 124;
    }
    if (y >= 108) {
      sr = dr; sg2 = dg; sb = db;
    }
    DECK[y * 3] = (uint8_t)dr;
    DECK[y * 3 + 1] = (uint8_t)dg;
    DECK[y * 3 + 2] = (uint8_t)db;
    SHELF[y * 3] = (uint8_t)sr;
    SHELF[y * 3 + 1] = (uint8_t)sg2;
    SHELF[y * 3 + 2] = (uint8_t)sb;
  }
  for (int y = 110; y < H; y++) {
    int r, g, b;
    if (y < 116) {
      r = 3; g = 4; b = 8;
    } else if (y == 116) {
      r = 236; g = 142; b = 36;
    } else if (y == 117) {
      r = 156; g = 90; b = 20;
    } else {
      const int t = ((y - 118) * 256) / 9;
      r = 64 + ((60 * t) >> 8); g = 34 + ((30 * t) >> 8); b = 6 + ((6 * t) >> 8);
    }
    TRAY[y * 3] = (uint8_t)r;
    TRAY[y * 3 + 1] = (uint8_t)g;
    TRAY[y * 3 + 2] = (uint8_t)b;
  }
  for (int x = 0; x < W; x++) {
    const int k = (x - 4) & 7;
    XA[x] = (int16_t)((x < 4 || x > 59) ? 0 : (x == 4 ? -6 : (x == 5 ? -3 : ((k == 3 || k == 4) ? 5 : 0))));
    const int d = 2 * x - 63 < 0 ? 63 - 2 * x : 2 * x - 63;
    XV[x] = (int16_t)(256 - ((d * d * 106) >> 12));
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  ready = false;
  acc = 0;
}

// seed the deck with a pile, denser toward the front
void begin() {
  n = 0;
  nf = 0;
  nqp = 0;
  pend = 0;
  relT = 0;
  owed = 0;
  thr = nq * 256;
  pacc = 0;
  shPh = 0x2a000000u;
  e16 = shelfAt();
  sg[0] = sg[1] = sg[2] = 0;
  const int seeds = nmaxOf(nq) - 8;
  for (int i = 0; i < seeds; i++) {
    const int k = (int)(rnd32() >> 24);
    const int c = classOf(k);
    const int cvv = (int)(rnd32() >> 24);
    const int r8 = RAD8[c] + RV[cvv];
    const int rad = r8 * 256;
    int x = 0, y = 0;
    for (int t = 0; t < 4; t++) {
      const uint32_t q = rnd32();
      x = XMIN + rad + (int)(((int)(q & 0xffffu) * ((XMAX - XMIN - 2 * rad) >> 12)) >> 4);
      const int w = (65535 - (int)(q >> 16)) >> 4;
      const int f = 65535 - ((w * w) >> 8);
      y = (30 << 16) + f * 76;
      bool freeSpot = true;
      for (int j = 0; j < n && freeSpot; j++) {
        const int dx = (x - cx[j]) >> 8, dy = (y - cy[j]) >> 8;
        const int rs = ((r8 + RAD8[cls[j]] + RV[cv[j]]) * 217) >> 8;
        if (dx * dx + dy * dy < rs * rs) freeSpot = false;
      }
      if (freeSpot) break;
    }
    const int m = n++;
    cx[m] = x;
    cy[m] = y;
    cvx[m] = 0;
    cvy[m] = 0;
    cls[m] = (uint8_t)c;
    cv[m] = (uint8_t)cvv;
    cf[m] = 0;
  }
  ready = true;
  pre = PRE_UPDATES;
}

// the cell of each coin, and the coins of each cell in index order
void build() {
  for (int c = 0; c <= NCELL; c++) cell[c] = 0;
  for (int i = 0; i < n; i++) {
    const int gx = clampi((cx[i] >> 16) / 10, 0, GX - 1);
    const int gy = clampi((cy[i] >> 16) / 10, 0, GY - 1);
    const int c = gy * GX + gx;
    cc[i] = c;
    cell[c + 1]++;
  }
  for (int c = 0; c < NCELL; c++) {
    cell[c + 1] += cell[c];
    fillp[c] = cell[c];
  }
  for (int i = 0; i < n; i++) ord[fillp[cc[i]]++] = i;
  for (int i = 0; i < n; i++) rad[i] = (int16_t)(RAD8[cls[i]] + RV[cv[i]]);
}

// keep a pair of coins for this step's passes when their centres are near enough to touch before it ends
static inline void keep(int a, int b) {
  if (np >= PAIRMAX) return;
  const int dx = (cx[a] - cx[b]) >> 8, dy = (cy[a] - cy[b]) >> 8;
  const int rs = rad[a] + rad[b];
  const int lim = rs + PMARG;
  if (dx >= lim || dx <= -lim || dy >= lim || dy <= -lim) return;
  if (dx * dx + dy * dy >= lim * lim) return;
  pa[np] = (uint8_t)a;
  pb[np] = (uint8_t)b;
  pr[np] = (int16_t)rs;
  np++;
}

static inline void keepScan(int a, int c) {
  const int a0 = cell[c];
  int a1 = cell[c + 1];
  if (a1 - a0 > CAPC) a1 = a0 + CAPC;
  for (int ib = a0; ib < a1; ib++) keep(a, ord[ib]);
}

// the pairs in the order the cells are scanned: each coin with the later ones of its cell and the cells ahead of it
void pairs() {
  np = 0;
  for (int c = 0; c < NCELL; c++) {
    const int a0 = cell[c], a1 = cell[c + 1];
    if (a0 == a1) continue;
    const int gx = c % GX, gy = c / GX;
    for (int ia = a0; ia < a1; ia++) {
      const int a = ord[ia];
      int m = ia + 1 + CAPC;
      if (m > a1) m = a1;
      for (int ib = ia + 1; ib < m; ib++) keep(a, ord[ib]);
      if (gx < GX - 1) keepScan(a, c + 1);
      if (gy < GY - 1) {
        if (gx > 0) keepScan(a, c + GX - 1);
        keepScan(a, c + GX);
        if (gx < GX - 1) keepScan(a, c + GX + 1);
      }
    }
  }
}

// push two coins that overlap apart along the line of their centres
static inline void pairPush(int k) {
  const int a = pa[k], b = pb[k], rs = pr[k];
  const int dx = (cx[a] - cx[b]) >> 8, dy = (cy[a] - cy[b]) >> 8;
  if (dx >= rs || dx <= -rs || dy >= rs || dy <= -rs) return;
  const int d2 = dx * dx + dy * dy;
  if (d2 >= rs * rs) return;
  // a gap of two Q8 or less moves nothing: (2 * STIFF) >> 9 is 0
  if (d2 >= (rs - 2) * (rs - 2)) return;
  int ux = dx, uy = dy, dist;
  if (d2 == 0) {
    ux = a > b ? 1 : -1;
    uy = 0;
    dist = 1;
  } else {
    dist = isqrt(d2);
  }
  int corr = ((rs - dist) * STIFF) >> 9;
  if (corr > MAXCORR) corr = MAXCORR;
  const int mx = (ux * corr) / dist, my = (uy * corr) / dist;
  cx[a] += mx * 256;
  cx[b] -= mx * 256;
  cy[a] += my * 256;
  cy[b] -= my * 256;
}

void solve() {
  const int m = np;
  for (int k = 0; k < m; k++) pairPush(k);
}

// a coin that is moving into a touching coin hands it the speed along the line of centres, less what the deck's friction takes in one touch
static inline void pushv(int k, int loss) {
  const int a = pa[k], b = pb[k];
  const int dx = (cx[a] - cx[b]) >> 8, dy = (cy[a] - cy[b]) >> 8;
  const int rs = pr[k] + 40;
  if (dx >= rs || dx <= -rs || dy >= rs || dy <= -rs) return;
  const int d2 = dx * dx + dy * dy;
  if (d2 >= rs * rs || d2 == 0) return;
  // truncating division keeps the order of the two speeds, so a pair that is not closing needs no root
  const int da = cvx[a] * dx + cvy[a] * dy, db = cvx[b] * dx + cvy[b] * dy;
  if (db <= da) return;
  const int dist = isqrt(d2);
  const int va = da / dist, vb = db / dist;
  const int s = vb - va;
  if (s <= loss) return;
  const int g = s - loss;
  if (vb + va > 0) {
    cvx[a] += (g * dx) / dist;
    cvy[a] += (g * dy) / dist;
  } else {
    cvx[b] -= (g * dx) / dist;
    cvy[b] -= (g * dy) / dist;
  }
}

void propagate(int loss) {
  const int m = np;
  for (int k = 0; k < m; k++) pushv(k, loss);
}

void walls() {
  for (int i = 0; i < n; i++) {
    const int r = rad[i] * 256;
    if (cx[i] < XMIN + r) cx[i] = XMIN + r;
    else if (cx[i] > XMAX - r) cx[i] = XMAX - r;
    if (cy[i] < YMIN + r) cy[i] = YMIN + r;
  }
}

// a coin from the slot, falling onto the back of the shelf
void release() {
  const uint32_t r1 = rnd32(), r2 = rnd32();
  const int slot = (int)(((r1 & 0xffffu) * 3u) >> 16);
  const int u = (int)((r1 >> 16) & 255u);
  const int c = classOf((int)(r1 >> 24));
  const int cvv = (int)((r2 >> 8) & 255u);
  const int rad = (RAD8[c] + RV[cvv]) * 256;
  int x = SLOTX[slot] * 65536 + u * 2816 - 360448;
  x = clampi(x, XMIN + rad, XMAX - rad);
  int y = (19 + (int)(r2 & 7u)) << 16;
  if (y < YMIN + rad) y = YMIN + rad;
  const int f = nf++;
  fx[f] = x;
  fy[f] = y;
  fd[f] = FALL_STEPS + (int)((r2 >> 16) & 7u);
  ft[f] = fd[f];
  fcls[f] = (uint8_t)c;
  fcv[f] = (uint8_t)cvv;
  sg[slot] = 255;
}

void step() {
  const int mu = MU[muIdx], tilt = tilt16;
  // the shelf follows its cosine, at no more than VEMAX a step
  shPh += (uint32_t)STEP_US * SHELF_K;
  int d = shelfAt() - e16;
  d = d > VEMAX ? VEMAX : (d < -VEMAX ? -VEMAX : d);
  e16 += d;
  const int ve = d, e = e16;

  const int cnt = n;
  build();
  pairs();
  for (int i = 0; i < cnt; i++) {
    int ax = cvx[i] + tilt, ay = cvy[i];
    ax = ax > mu ? ax - mu : (ax < -mu ? ax + mu : 0);
    ay = ay > mu ? ay - mu : (ay < -mu ? ay + mu : 0);
    ax -= ax / 64;
    ay -= ay / 64;
    if (ve > 0 && cy[i] < e + LEAD && ay < ve) ay = ve;
    cvx[i] = ax;
    cvy[i] = ay;
  }
  const int loss = (mu * LOSSK) >> 2;
  propagate(loss);
  propagate(loss);
  for (int i = 0; i < cnt; i++) {
    const int ax = cvx[i] > VMAX ? VMAX : (cvx[i] < -VMAX ? -VMAX : cvx[i]);
    const int ay = cvy[i] > VMAX ? VMAX : (cvy[i] < -VMAX ? -VMAX : cvy[i]);
    px[i] = cx[i];
    py[i] = cy[i];
    cx[i] += ax;
    cy[i] += ay;
  }
  for (int it = 0; it < ITER; it++) {
    solve();
    walls();
  }
  for (int i = 0; i < cnt; i++) {
    int wx = ((cx[i] - px[i]) * 240) / 256, wy = ((cy[i] - py[i]) * 240) / 256;
    wx = wx > VMAX ? VMAX : (wx < -VMAX ? -VMAX : wx);
    wy = wy > VMAX ? VMAX : (wy < -VMAX ? -VMAX : wy);
    cvx[i] = wx;
    cvy[i] = wy;
    cf[i] = (uint8_t)(cf[i] > 10 ? cf[i] - 10 : 0);
  }

  // coins whose centre has passed the lip fall into the gap
  int w = 0;
  for (int i = 0; i < cnt; i++) {
    if (cy[i] >= YLIP && nqp < MAXQ) {
      const int q = nqp++;
      qx[q] = cx[i];
      qy[q] = cy[i];
      qvx[q] = cvx[i] >> 1;
      qvy[q] = cvy[i] > 3000 ? cvy[i] : 3000;
      qt[q] = 0;
      qcls[q] = cls[i];
      qcv[q] = cv[i];
      continue;
    }
    if (w != i) {
      cx[w] = cx[i];
      cy[w] = cy[i];
      cvx[w] = cvx[i];
      cvy[w] = cvy[i];
      cls[w] = cls[i];
      cv[w] = cv[i];
      cf[w] = cf[i];
    }
    w++;
  }
  n = w;

  // coins that have fallen from the slots land on the shelf
  for (int f = 0; f < nf;) {
    ft[f]--;
    if (ft[f] <= 0 && n < MAXC) {
      const int i = n++;
      cx[i] = fx[f];
      cy[i] = fy[f];
      cvx[i] = 0;
      cvy[i] = 0;
      cls[i] = fcls[f];
      cv[i] = fcv[f];
      cf[i] = 255;
      for (int g = f; g < nf - 1; g++) {
        fx[g] = fx[g + 1];
        fy[g] = fy[g + 1];
        ft[g] = ft[g + 1];
        fd[g] = fd[g + 1];
        fcls[g] = fcls[g + 1];
        fcv[g] = fcv[g + 1];
      }
      nf--;
    } else {
      f++;
    }
  }

  // coins in the gap and in the tray
  for (int q = 0; q < nqp;) {
    qt[q]++;
    if (qt[q] <= PAY_FALL) {
      qx[q] += qvx[q];
      qy[q] += qvy[q];
      qvy[q] += 700;
    }
    if (qt[q] >= PAY_FALL + PAY_GLOW) {
      for (int g = q; g < nqp - 1; g++) {
        qx[g] = qx[g + 1];
        qy[g] = qy[g + 1];
        qvx[g] = qvx[g + 1];
        qvy[g] = qvy[g + 1];
        qt[g] = qt[g + 1];
        qcls[g] = qcls[g + 1];
        qcv[g] = qcv[g + 1];
      }
      nqp--;
    } else {
      q++;
    }
  }
  for (int k = 0; k < 3; k++) sg[k] = sg[k] > 14 ? sg[k] - 14 : 0;

  // the feed: coins are owed at a rate that falls as the deck fills
  const int total = n + nf + pend;
  const int nmax = nmaxOf(nq);
  int fr = (nmax - total) * 80;
  fr = fr < 0 ? 0 : (fr > 4369 ? 4369 : fr);
  owed += fr;
  if (owed >= thr) {
    owed -= thr;
    pacc += nq;
    pend += pacc >> 8;
    pacc &= 255;
    thr = nq * (192 + (int)(rnd32() & 127u));
  }
  if (relT > 0) relT--;
  if (pend > 0 && relT == 0 && nf < MAXF && n + nf < MAXC - 4) {
    release();
    pend--;
    relT = REL_STEPS;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &stroke, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &slick, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &pour, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &cant, -1.0f, 1.0f, 2.0f / 48.0f);
  S8 = 1536 + PFMath::ifloor((stroke + 1.0f) * 6656.0f);
  muIdx = PFMath::ifloor(slick * 12.0f + 0.5f);
  nq = 256 + PFMath::ifloor((pour + 1.0f) * 640.0f);
  const int c16 = (int)(cant * 4096.0f);
  const int lean = (c16 < 0 ? -c16 : c16) - 410;
  tilt16 = lean <= 0 ? 0 : (c16 < 0 ? -1 : 1) * ((lean * 1085) >> 10);
  if (!ready) begin();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  nL += us * 939u;
  nR -= us * 553u;
  nB += us * 805u;
  nF += us * 629u;

  acc += (int)us;
  int steps = 0;
  while (acc >= STEP_US && steps < MAXSTEP) {
    acc -= STEP_US;
    step();
    steps++;
  }
  if (acc >= STEP_US) acc = 0;
  if (pre > 0) {
    for (int k = 0; k < PRE_STEPS; k++) step();
    pre--;
  }
}

// ---- the picture -----------------------------------------------------------------------------

// add light to LEDs round a point, a soft disc of radius r8 (Q8 LED) at strength amt of 256
static void glow(int cx8, int cy8, int r8, int cr, int cg, int cb, int amt) {
  const int r2 = r8 * r8;
  const int xa = clampi((cx8 - r8) >> 8, 0, W - 1), xb = clampi((cx8 + r8) >> 8, 0, W - 1);
  const int ya = clampi((cy8 - r8) >> 8, 0, H - 1), yb = clampi((cy8 + r8) >> 8, 0, H - 1);
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 256 + 128 - cy8;
    for (int x = xa; x <= xb; x++) {
      const int dx = x * 256 + 128 - cx8;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      int a = ((r2 - d2) * 256) / r2;
      a = (a * a) >> 8;
      a = (a * amt) >> 8;
      const int p = (y * W + x) * 3;
      const int r = fb[p] + ((cr * a) >> 8), g = fb[p + 1] + ((cg * a) >> 8), b = fb[p + 2] + ((cb * a) >> 8);
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

// one coin: centre and radius in Q8 LED, colour kind, variation, flash, dimming; with shad a shadow down and to the right
static void drawCoin(int cx8, int cy8, int r8, int kind, int cvar, int fl, int dim, bool shad) {
  const int AA = 48;
  const int ro = r8 + AA, ri = r8 - AA;
  const int ro2 = ro * ro, ri2 = ri * ri, span = ro2 - ri2;
  const int inv = (256 * 65536) / span;
  const int r2 = r8 * r8;
  const int lr = (181 * 65536) / r8;
  const int ir = (1 << 30) / r2;
  const int ext = shad ? 256 : 0;
  const int xa = clampi((cx8 - ro - 128) >> 8, 0, W - 1), xb = clampi((cx8 + ro + ext) >> 8, 0, W - 1);
  const int ya = clampi((cy8 - ro - 128) >> 8, 0, H - 1), yb = clampi((cy8 + ro + ext) >> 8, 0, H - 1);
  const int o = kind * 3;
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 256 + 128 - cy8;
    const int dy2 = dy * dy;
    const int sdy = dy - 256;
    const int sdy2 = sdy * sdy;
    for (int x = xa; x <= xb; x++) {
      const int dx = x * 256 + 128 - cx8;
      const int d2 = dx * dx + dy2;
      const int p = (y * W + x) * 3;
      int cov = 0;
      if (d2 < ro2) cov = d2 <= ri2 ? 256 : (((ro2 - d2) * inv) >> 16);
      if (shad && cov < 256) {
        const int sdx = dx - 256;
        const int sd2 = sdx * sdx + sdy2;
        if (sd2 < ro2) {
          const int sc = sd2 <= ri2 ? 256 : (((ro2 - sd2) * inv) >> 16);
          const int a = (((sc * 140) >> 8) * (256 - cov)) >> 8;
          const int m = 256 - a;
          fb[p] = (uint8_t)((fb[p] * m) >> 8);
          fb[p + 1] = (uint8_t)((fb[p + 1] * m) >> 8);
          fb[p + 2] = (uint8_t)((fb[p + 2] * m) >> 8);
        }
      }
      if (cov == 0) continue;
      const int tq = d2 >= r2 ? 256 : ((d2 * ir) >> 22);
      const int nqv = ((-(dx + dy)) * lr) >> 16;
      const int z = ZN[tq >> 2];
      int k = (ALB[z] * (256 + ((nqv * DKZ[z]) >> 8))) >> 8;
      k = (k * (224 + (cvar >> 3))) >> 8;
      int r = (BASE[o] * k) >> 8, g = (BASE[o + 1] * k) >> 8, b = (BASE[o + 2] * k) >> 8;
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      const int hl = nqv - 110;
      if (hl > 0 && HKZ[z] > 0) {
        const int h = (hl * HKZ[z]) >> 8;
        r += ((255 - r) * h) >> 8;
        g += ((255 - g) * h) >> 8;
        b += ((255 - b) * h) >> 8;
      }
      if (fl > 0) {
        r += ((255 - r) * fl) >> 8;
        g += ((255 - g) * fl) >> 8;
        b += ((255 - b) * fl) >> 8;
      }
      if (dim < 256) {
        r = (r * dim) >> 8;
        g = (g * dim) >> 8;
        b = (b * dim) >> 8;
      }
      fb[p] = (uint8_t)(fb[p] + (((r - fb[p]) * cov) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] + (((g - fb[p + 1]) * cov) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] + (((b - fb[p + 2]) * cov) >> 8));
    }
  }
}

// the neon tube's colour at a chase step, with the flicker of its lamp
static inline void tube(int pos, int fk, int* out) {
  const int j = (pos & 255) * 3;
  out[0] = (NEON[j] * fk) >> 8;
  out[1] = (NEON[j + 1] * fk) >> 8;
  out[2] = (NEON[j + 2] * fk) >> 8;
}

static inline void lit(int q, int r, int g, int b) {
  fb[q] = (uint8_t)(r > 255 ? 255 : r);
  fb[q + 1] = (uint8_t)(g > 255 ? 255 : g);
  fb[q + 2] = (uint8_t)(b > 255 ? 255 : b);
}

static void paint() {
  const int e8 = e16 >> 8;
  const int fi = (int)(nF >> 22);
  for (int y = 0; y < H; y++) {
    int p = y * W * 3;
    if (y < 15) {
      const uint8_t r = BOX[y * 3], g = BOX[y * 3 + 1], b = BOX[y * 3 + 2];
      for (int x = 0; x < W; x++, p += 3) {
        fb[p] = r;
        fb[p + 1] = g;
        fb[p + 2] = b;
      }
    } else if (y < 110) {
      const int o = e8 - (y * 256 + 128);
      const int dr = DECK[y * 3], dg = DECK[y * 3 + 1], db = DECK[y * 3 + 2];
      const int sr = SHELF[y * 3], sgc = SHELF[y * 3 + 1], sb = SHELF[y * 3 + 2];
      int r, g, b, lift = 1;
      bool brass = false;
      if (o >= 768 && y < 108) {
        const int gv = o % 3072 < 512 ? 214 : 256;
        r = (sr * gv) >> 8;
        g = (sgc * gv) >> 8;
        b = (sb * gv) >> 8;
        lift = 2;
      } else if (o > 0 && y < 108) {
        const int kb = (768 - o) >> 8;
        r = BRASS[kb * 3];
        g = BRASS[kb * 3 + 1];
        b = BRASS[kb * 3 + 2];
        brass = true;
      } else if (o > -256 && y < 108) {
        const int wgt = o + 256;
        r = (((dr * 150) >> 8) * (256 - wgt) + BRASS[6] * wgt) >> 8;
        g = (((dg * 150) >> 8) * (256 - wgt) + BRASS[7] * wgt) >> 8;
        b = (((db * 150) >> 8) * (256 - wgt) + BRASS[8] * wgt) >> 8;
        brass = true;
      } else {
        int sh = 256;
        if (o > -1280 && y < 108) sh = 150 + (((-o - 256) * 106) >> 10);
        r = (dr * sh) >> 8;
        g = (dg * sh) >> 8;
        b = (db * sh) >> 8;
      }
      p += 12;
      for (int x = 4; x < 60; x++, p += 3) {
        const int a = brass ? 0 : lift * XA[x];
        fb[p] = (uint8_t)(r + a);
        fb[p + 1] = (uint8_t)(g + a);
        fb[p + 2] = (uint8_t)(b + a);
      }
    } else {
      const int r = y < 116 ? 3 : TRAY[y * 3], g = y < 116 ? 4 : TRAY[y * 3 + 1], b = y < 116 ? 8 : TRAY[y * 3 + 2];
      for (int x = 0; x < W; x++, p += 3) {
        fb[p] = (uint8_t)((r * XV[x]) >> 8);
        fb[p + 1] = (uint8_t)((g * XV[x]) >> 8);
        fb[p + 2] = (uint8_t)((b * XV[x]) >> 8);
      }
    }
  }

  // the rails, each with a neon tube that chases along it
  const int oL = (int)(nL >> 24), oR = (int)(nR >> 24), oB = (int)(nB >> 24);
  for (int y = 0; y < 110; y++) {
    const int lamp = y >> 4;
    int tl[3], tr[3];
    tube(y * 4 + oL, FLK[(fi + lamp * 131) & 1023], tl);
    tube(y * 4 + oR, FLK[(fi + lamp * 131 + 477) & 1023], tr);
    const int p = y * W * 3;
    lit(p, 52 + ((tl[0] * 40) >> 8), 64 + ((tl[1] * 40) >> 8), 92 + ((tl[2] * 40) >> 8));
    lit(p + 3, tl[0], tl[1], tl[2]);
    lit(p + 6, tl[0], tl[1], tl[2]);
    lit(p + 9, 14 + ((tl[0] * 50) >> 8), 20 + ((tl[1] * 50) >> 8), 34 + ((tl[2] * 50) >> 8));
    lit(p + 12, fb[p + 12] + ((tl[0] * 24) >> 8), fb[p + 13] + ((tl[1] * 24) >> 8), fb[p + 14] + ((tl[2] * 24) >> 8));
    const int q = p + 59 * 3;
    lit(q, fb[q] + ((tr[0] * 24) >> 8), fb[q + 1] + ((tr[1] * 24) >> 8), fb[q + 2] + ((tr[2] * 24) >> 8));
    lit(q + 3, 50 + ((tr[0] * 50) >> 8), 66 + ((tr[1] * 50) >> 8), 96 + ((tr[2] * 50) >> 8));
    lit(q + 6, tr[0], tr[1], tr[2]);
    lit(q + 9, tr[0], tr[1], tr[2]);
    lit(q + 12, 9 + ((tr[0] * 30) >> 8), 12 + ((tr[1] * 30) >> 8), 22 + ((tr[2] * 30) >> 8));
  }

  // the neon strip across the foot of the back box, rows 11 and 12
  for (int x = 4; x < 60; x++) {
    int tb[3];
    tube(x * 4 + oB, FLK[(fi + (x >> 4) * 97 + 211) & 1023], tb);
    for (int y = 11; y < 13; y++) {
      const int q = (y * W + x) * 3;
      fb[q] = (uint8_t)tb[0];
      fb[q + 1] = (uint8_t)tb[1];
      fb[q + 2] = (uint8_t)tb[2];
    }
    for (int y = 10; y < 14; y += 3) {
      const int q = (y * W + x) * 3;
      lit(q, fb[q] + ((tb[0] * 44) >> 8), fb[q + 1] + ((tb[1] * 44) >> 8), fb[q + 2] + ((tb[2] * 44) >> 8));
    }
  }

  // the three drop slots
  for (int s = 0; s < 3; s++) {
    const int g = sg[s];
    for (int y = 4; y < 10; y++)
      for (int x = SLOTX[s] - 6; x < SLOTX[s] + 6; x++) {
        const int q = (y * W + x) * 3;
        const int a = (g * (y + 2)) >> 4;
        lit(q, 2 + ((255 * a) >> 9), 2 + ((170 * a) >> 9), 6 + ((60 * a) >> 9));
      }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }
  paint();

  // light in the tray and at the lip where coins have gone over
  for (int q = 0; q < nqp; q++) {
    const int t = qt[q];
    const int x8 = qx[q] >> 8;
    if (t < 12) glow(x8, 110 * 256, 1100, 255, 220, 140, (12 - t) * 20);
    if (t >= PAY_FALL) {
      const int u = t - PAY_FALL;
      glow(x8, 121 * 256, 2200, 255, 150, 30, 256 - ((u * 256) / PAY_GLOW));
    }
  }

  // the coins on the deck, the newest on top
  for (int i = 0; i < n; i++) {
    const int c = cls[i];
    drawCoin(cx[i] >> 8, cy[i] >> 8, RAD8[c] + RV[cv[i]], KIND[c], cv[i], cf[i], 256, true);
  }

  // coins falling from the slot, large at first
  for (int f = 0; f < nf; f++) {
    const int u = 256 - ((ft[f] * 256) / fd[f]);
    const int y8 = 7 * 256 + ((((fy[f] >> 8) - 7 * 256) * ((u * u) >> 8)) >> 8);
    const int c = fcls[f];
    const int r8 = ((RAD8[c] + RV[fcv[f]]) * (340 - ((84 * u) >> 8))) >> 8;
    drawCoin(fx[f] >> 8, y8, r8, KIND[c], fcv[f], 0, 256, false);
  }

  // coins in the gap, shrinking into the dark, and in the tray
  for (int q = 0; q < nqp; q++) {
    const int t = qt[q];
    const int c = qcls[q];
    if (t < PAY_FALL) {
      const int u = (t * 256) / PAY_FALL;
      drawCoin(qx[q] >> 8, qy[q] >> 8, ((RAD8[c] + RV[qcv[q]]) * (256 - ((90 * u) >> 8))) >> 8, KIND[c], qcv[q], 0, 256 - ((190 * u) >> 8), false);
    } else if (t < PAY_FALL + 14) {
      const int u = t - PAY_FALL;
      drawCoin(qx[q] >> 8, qy[q] >> 8, ((RAD8[c] + RV[qcv[q]]) * 166) >> 8, KIND[c], qcv[q], 200 - u * 14, 256 - ((u * 256) / 14), false);
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    int p = y * W * 3;
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
  PFCanvas::present();
}
}  // namespace CoinPusher
