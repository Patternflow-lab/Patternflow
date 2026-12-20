// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Yobitsugi
// Author:  patternflow-lab
// Lineage: original, pattern round 631, after yobitsugi, the Japanese mending of broken ware with shards of other pots joined by urushi lacquer and gold
// Twin:    incoming/pattern-study/patterns/yobitsugi.js (the JavaScript is the source of truth)
// Round:   631
//
// The device's copy of Yobitsugi, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the glazes'
// decoration and the glint's falloff, and takes 79.5 KB from the heap in one
// piece: four bytes for each LED (its kind, its piece, its gold and the
// crack writing it), the flood fill's stack, the cracks' paths and the
// frame. A tick moves each running crack head three LEDs, each a test of one
// LED and a mark (three tests and two marks on a diagonal step), and the
// brush a couple of LEDs, each a three-by-three sweep, five-by-five round a
// patch; a crack's end floods its new half once, and a patch sweeps its box
// twice. A frame works out each piece's glaze in the lamp's light, the way
// its decoration runs and its glint once. A glaze LED adds the piece's
// cosine to where the row stands in its pot's decoration (two multiplies
// where the row enters the piece), does two table reads, three multiplies
// for the decoration's colour where the decoration shows, and two more and a
// table read for the glint; a seam LED reads its gold and the glint. The
// first update() runs 2040 ticks before the panel opens. No libm call runs
// after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Yobitsugi {
const char* NAME = "Yobitsugi";
const char* const KNOB_LABELS[4] = {"Craze", "Pots", "Gilt", "Slant"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t NP = 256;      // piece ids; 0 is none
constexpr int32_t NJ = 6;        // jobs at once: cracks, and one patch
constexpr int32_t NH = 4;        // heads a crack can have
constexpr int32_t LMAX = 160;    // the longest a head runs, LEDs
constexpr int32_t PRE = 1800;    // ticks run fast before the panel opens
constexpr int32_t PRE2 = 240;    // and then at the normal pace

// the knobs' anchors at -1, 0 and 1
static const int32_t CIA[3] = {480, 210, 50};   // ticks between cracks, on average
static const int32_t FKA[3] = {0, 8, 30};       // the chance a head forks at a step, of 1000
static const int32_t WDA[3] = {10, 36, 90};     // how far a head's heading wanders a step, of 4096
static const int32_t GWA[3] = {150, 120, 12};   // ticks from a crack's end to the brush
static const int32_t GVA[3] = {80, 100, 190};   // how far the brush goes a tick, Q8 LEDs
static const int32_t SGA[3] = {0, 70, 360};      // how much a piece's tip changes its light, of 256
static const int32_t GMA[3] = {24, 80, 260};    // how tight the glint is
static const int32_t GSA[3] = {80, 130, 210};   // how bright the glint is
static const int32_t KTA[3] = {2, 7, 16};       // how far a piece's tip moves its glint

// the glazes, in the order the Pots knob brings them in: the body and its decoration
static const int32_t GZ[30] = {
    92,  150, 126, 58,  112, 98,   // celadon, and its incised lines
    200, 202, 194, 30,  58,  168,  // blue-and-white porcelain
    132, 46,  20,  82,  26,  12,   // persimmon, and where it pooled
    70,  44,  26,  160, 104, 52,   // tenmoku, and its hare's fur
    122, 100, 80,  222, 212, 190,  // buncheong clay, and its white slip
};
static const int32_t GOLD[3] = {222, 172, 52};
static const int32_t GOLDHI[3] = {255, 226, 130};
static const int32_t URU[3] = {16, 12, 12};  // black lacquer
static const int32_t OPEN[3] = {28, 9, 7};   // an open crack
static const int32_t CLOTH[3] = {7, 9, 24};

float crazeK = 0.0f, potsK = 2.0f, giltK = 0.0f, slantK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint8_t DT[5 * 256];  // the decoration of each glaze, half an LED a step
static uint8_t BWR[256];     // where the blue-and-white bands hold their scrolls, 1 and 2
static uint8_t GLT[256];     // the glint's falloff
static bool tablesBuilt = false;

static uint8_t* KD = nullptr;   // 0 glaze, 1 open crack, 2 finished seam, 3 cloth
static uint8_t* PID = nullptr;  // the piece a glaze LED belongs to
static uint8_t* AU = nullptr;   // how bright the gold of a finished seam still is
static uint8_t* CK = nullptr;   // the crack that is writing an LED, while it runs
static int16_t* STK = nullptr;  // the flood fill's stack
static int16_t* PI = nullptr;   // each step's two-by-two block, by its top left LED
static uint8_t* FB = nullptr;   // the frame

// the pieces
static int32_t PA[NP];   // which way the pot's decoration runs, 4096 to the turn
static int32_t PO[NP];   // and where it sits, Q4 LEDs
static int32_t PV[NP];
static int32_t PG[NP];   // which pot, of 256
static int32_t TX[NP];   // how far it is tipped, -64..64
static int32_t TY[NP];
static int32_t CNT[NP];  // its glaze LEDs
// the jobs
static int32_t JT[NJ];       // 0 free, 1 crack, 2 patch
static int32_t JP[NJ];       // its phase
static int32_t JW[NJ];       // ticks left in it
static int32_t JN[NJ];       // a crack's heads
static int32_t JA[NJ];       // which of them still run, a bit each
static int32_t JC[NJ];       // the piece it cuts
static int32_t JG[NJ];       // how far the brush has gone, Q8
static int32_t JL[NJ];       // how far it has to go, LEDs
static int32_t JV[NJ * 16];  // a patch's corners, x and y, Q4
static int32_t HX[NJ * NH], HY[NJ * NH];  // a head's place, Q8
static int32_t HH[NJ * NH];               // and heading, 4096 to the turn
static int32_t HL[NJ * NH];               // how many LEDs it has run
// per frame
static int32_t GI[NP], OX[NP], OY[NP];
static int16_t CA[NP], SA[NP];  // which way its decoration runs
static int16_t PC[NP * 6];      // its glaze in this light, and how far the decoration moves it

static int32_t init = 0, acc = 0, fast = 0, ct = 40, pt = 200, st = 1500, pa = 0, cur = 1;
static uint32_t rs = 1, tk = 0, wc = 0;
static int32_t p1 = 0, p2 = 0, p3 = 0;  // the lamp's wander, Q8 of 4096 to the turn
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

// the square root of a non-negative integer, rounded down
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static inline int32_t win(int32_t t, int32_t a, int32_t b) { return t >= a && t < b ? 1 : 0; }

static void tables() {
  if (tablesBuilt) return;
  if (!KD) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)N * 4 + (size_t)N * 2 + (size_t)NJ * NH * LMAX * 2 + (size_t)N * 3);
    if (!m) return;
    KD = m;
    PID = KD + N;
    AU = PID + N;
    CK = AU + N;
    STK = (int16_t*)(CK + N);
    PI = STK + N;
    FB = (uint8_t*)(PI + NJ * NH * LMAX);
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t t = i >> 1;  // LEDs across the period of 128
    // celadon: pairs of incised lines
    DT[i] = (uint8_t)((win(t, 8, 10) + win(t, 13, 15) + win(t, 70, 72)) * 150);
    // blue-and-white: two bands that hold a scroll, two lines each side of each, and a line between
    DT[256 + i] = (uint8_t)((win(t, 6, 8) + win(t, 10, 11) + win(t, 30, 31) + win(t, 33, 35) + win(t, 52, 54) +
                             win(t, 70, 72) + win(t, 74, 75) + win(t, 94, 95) + win(t, 97, 99) + win(t, 116, 118)) *
                            255);
    BWR[i] = (uint8_t)(win(t, 12, 29) + 2 * win(t, 76, 93));
    // persimmon: a slow swell where the glaze pooled
    const int32_t s = SIN[(i * 16) & 4095];
    DT[512 + i] = (uint8_t)(s > 0 ? (s * 150) >> 14 : 0);
    // tenmoku: fine streaks, about five LEDs apart
    const int32_t f = SIN[(i * 400) & 4095];
    DT[768 + i] = (uint8_t)(f > 4000 ? (f - 4000) * 230 / 12384 : 0);
    // buncheong: broad brushed bands with soft edges
    const int32_t b = SIN[(i * 48) & 4095] + (SIN[(i * 112 + 700) & 4095] >> 1);
    DT[1024 + i] = (uint8_t)(b > 7000 ? 255 : b > 3000 ? ((b - 3000) * 255) >> 12 : 0);
    // the glint
    const int32_t g = 255 - i;
    GLT[i] = (uint8_t)((g * g) >> 8);
  }
  memset(KD, 0, (size_t)N * 4);
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

// a free piece id, or 0
static int32_t freeId() {
  for (int32_t i = 0; i < NP - 1; i++) {
    const int32_t c = 1 + ((cur + i) % (NP - 1));
    if (CNT[c] == 0) {
      cur = c;
      return c;
    }
  }
  return 0;
}

// a new pot's shard
static void newPiece(int32_t c) {
  PA[c] = rndi(4096);
  PO[c] = rndi(2048);
  PV[c] = rndi(2048);
  PG[c] = rndi(256);
  TX[c] = rndi(97) - 48;
  TY[c] = rndi(97) - 48;
}

static int32_t freeJob() {
  for (int32_t j = 0; j < NJ; j++)
    if (JT[j] == 0) return j;
  return -1;
}

// a crack with nh heads from a point inside a piece
static int32_t startCrack(int32_t nh) {
  const int32_t j = freeJob();
  if (j < 0) return 0;
  int32_t p = -1;
  for (int32_t t = 0; t < 8 && p < 0; t++) {
    const int32_t x = rndi(W);
    const int32_t y = rndi(H);
    if (KD[y * W + x] == 0) p = y * W + x;
  }
  if (p < 0) return 0;
  const int32_t h0 = rndi(4096);
  for (int32_t h = 0; h < nh; h++) {
    int32_t jt = 0;
    if (nh > 2) jt = rndi(401) - 200;
    const int32_t e = j * NH + h;
    HX[e] = ((p & 63) << 8) + 128;
    HY[e] = ((p >> 6) << 8) + 128;
    HH[e] = (h0 + h * 4096 / nh + jt) & 4095;
    HL[e] = 0;
  }
  JT[j] = 1;
  JP[j] = 0;
  JN[j] = nh;
  JA[j] = (1 << nh) - 1;
  JC[j] = PID[p];
  JG[j] = p;  // where it started, while the heads run
  CNT[PID[p]]--;
  KD[p] = 1;
  AU[p] = 0;
  CK[p] = (uint8_t)(j + 1);
  return 1;
}

// one LED's step of head e of crack j; true when the head stops
static bool headStep(int32_t j, int32_t e) {
  const int32_t me = j + 1;
  int32_t h = HH[e];
  const int32_t wd = at3(WDA, k1);
  h = (h + rndi(2 * wd + 1) - wd) & 4095;
  HH[e] = h;
  const int32_t nx = HX[e] + (COS(h) >> 6), ny = HY[e] + (SIN[h] >> 6);
  if (nx < 0 || nx >= W << 8 || ny < 0 || ny >= H << 8) return true;
  const int32_t ox = HX[e] >> 8, oy = HY[e] >> 8, cx = nx >> 8, cy = ny >> 8;
  HX[e] = nx;
  HY[e] = ny;
  if (cx == ox && cy == oy) return false;  // still in the same LED
  const int32_t q = cy * W + cx;
  int32_t hit = KD[q] != 0 && CK[q] != me ? 1 : 0;
  if (cx != ox && cy != oy) {
    // a diagonal step: an older seam may pass between the two corners, and the crack turns
    // through one of them so that it stays a line of LEDs that touch side to side
    const int32_t a = oy * W + cx, b = cy * W + ox;
    if (KD[a] != 0 && CK[a] != me) hit = 1;
    if (KD[b] != 0 && CK[b] != me) hit = 1;
    if (KD[a] == 0) {
      CNT[PID[a]]--;
      KD[a] = 1;
      AU[a] = 0;
      CK[a] = (uint8_t)me;
    }
    PI[e * LMAX + HL[e]] = (int16_t)a;
    HL[e]++;
  }
  if (KD[q] == 0) {
    CNT[PID[q]]--;
    KD[q] = 1;
    AU[q] = 0;
    CK[q] = (uint8_t)me;
  }
  PI[e * LMAX + HL[e]] = (int16_t)q;
  HL[e]++;
  if (hit || HL[e] >= LMAX - 1) return true;
  // now and then a fork, sharing the crack's mark
  const int32_t fk = at3(FKA, k1);
  const int32_t roll = rndi(1000);
  if (roll < fk && HL[e] > 5 && JN[j] < NH) {
    const int32_t f = j * NH + JN[j];
    const int32_t turn = 500 + rndi(500);
    const int32_t side = rndi(2);
    HX[f] = nx;
    HY[f] = ny;
    HH[f] = (h + (side ? turn : -turn)) & 4095;
    HL[f] = 0;
    JA[j] |= 1 << JN[j];
    JN[j]++;
  }
  return false;
}

// the crack has stopped: its LEDs lose the mark, and the half on one side of it becomes a piece of its own
static void crackDone(int32_t j) {
  const int32_t me = j + 1;
  for (int32_t h = 0; h < JN[j]; h++) {
    const int32_t e = j * NH + h;
    for (int32_t k = 0; k < HL[e]; k++) {
      const int32_t q = PI[e * LMAX + k];
      if (CK[q] == me) CK[q] = 0;
    }
  }
  if (CK[JG[j]] == me) CK[JG[j]] = 0;
  const int32_t c = JC[j];
  if (CNT[c] <= 0) return;
  // a seed beside the first head's path, two LEDs off to its left
  const int32_t e = j * NH;
  int32_t seed = -1;
  for (int32_t k = 1; k < HL[e] && seed < 0; k++) {
    const int32_t q = PI[e * LMAX + k];
    const int32_t h = HH[e];
    const int32_t x = (q & 63) + ((SIN[h] * -2) >> 14), y = (q >> 6) + ((COS(h) * 2) >> 14);
    if (x >= 0 && x < W && y >= 0 && y < H) {
      const int32_t r = y * W + x;
      if (KD[r] == 0 && PID[r] == c) seed = r;
    }
  }
  if (seed < 0) return;
  const int32_t nid = freeId();
  if (nid == 0) return;
  PA[nid] = PA[c];
  PO[nid] = PO[c];
  PV[nid] = PV[c];
  PG[nid] = PG[c];
  const int32_t tx = TX[c] + rndi(41) - 20;
  const int32_t ty = TY[c] + rndi(41) - 20;
  TX[nid] = tx < -64 ? -64 : tx > 64 ? 64 : tx;
  TY[nid] = ty < -64 ? -64 : ty > 64 ? 64 : ty;
  int32_t sp = 0, n = 0;
  PID[seed] = (uint8_t)nid;
  STK[sp++] = (int16_t)seed;
  while (sp > 0) {
    const int32_t r = STK[--sp];
    n++;
    const int32_t x = r & 63, y = r >> 6;
    if (x > 0 && KD[r - 1] == 0 && PID[r - 1] == c) {
      PID[r - 1] = (uint8_t)nid;
      STK[sp++] = (int16_t)(r - 1);
    }
    if (x < W - 1 && KD[r + 1] == 0 && PID[r + 1] == c) {
      PID[r + 1] = (uint8_t)nid;
      STK[sp++] = (int16_t)(r + 1);
    }
    if (y > 0 && KD[r - W] == 0 && PID[r - W] == c) {
      PID[r - W] = (uint8_t)nid;
      STK[sp++] = (int16_t)(r - W);
    }
    if (y < H - 1 && KD[r + W] == 0 && PID[r + W] == c) {
      PID[r + W] = (uint8_t)nid;
      STK[sp++] = (int16_t)(r + W);
    }
  }
  CNT[c] -= n;
  CNT[nid] = n;
}

// the brush at one spot: open cracks within reach become finished seam
static void gildAt(int32_t x, int32_t y, int32_t rad) {
  const int32_t x0 = x - rad < 0 ? 0 : x - rad, x1 = x + rad > W - 1 ? W - 1 : x + rad;
  const int32_t y0 = y - rad < 0 ? 0 : y - rad, y1 = y + rad > H - 1 ? H - 1 : y + rad;
  for (int32_t yy = y0; yy <= y1; yy++)
    for (int32_t xx = x0; xx <= x1; xx++) {
      const int32_t r = yy * W + xx;
      if (KD[r] == 1) {
        KD[r] = 2;
        AU[r] = 255;
      }
    }
}

// where the brush is, LED i along crack j: the second head backwards to the start, then the first
// head, then any forks
static int32_t crackPoint(int32_t j, int32_t i) {
  static const int32_t order[4] = {1, 0, 2, 3};
  const int32_t n = JN[j];
  for (int32_t o = 0; o < 4; o++) {
    const int32_t h = n == 1 ? (o == 0 ? 0 : 9) : order[o];
    if (h >= n) continue;
    const int32_t e = j * NH + h, l = HL[e];
    if (i < l) return PI[e * LMAX + (o == 0 && n > 1 ? l - 1 - i : i)];
    i -= l;
  }
  return -1;
}

// where the brush is, LED i round patch j's corners: x and y, Q0, packed
static int32_t patchPoint(int32_t j, int32_t i) {
  const int32_t nv = JN[j];
  for (int32_t v = 0; v < nv; v++) {
    const int32_t ax = JV[j * 16 + v * 2], ay = JV[j * 16 + v * 2 + 1];
    const int32_t w = (v + 1) % nv;
    const int32_t bx = JV[j * 16 + w * 2], by = JV[j * 16 + w * 2 + 1];
    const int32_t dx = bx - ax, dy = by - ay;
    const int32_t l = isqrt(dx * dx + dy * dy) >> 4;
    if (i <= l || v == nv - 1) {
      const int32_t t = l > 0 ? i * 256 / l : 0;
      const int32_t t2 = t > 256 ? 256 : t;
      const int32_t x = (ax + ((dx * t2) >> 8)) >> 4, y = (ay + ((dy * t2) >> 8)) >> 4;
      return y * W + x;
    }
    i -= l + 1;
  }
  return -1;
}

static int32_t patchLength(int32_t j) {
  const int32_t nv = JN[j];
  int32_t t = 0;
  for (int32_t v = 0; v < nv; v++) {
    const int32_t w = (v + 1) % nv;
    const int32_t dx = JV[j * 16 + w * 2] - JV[j * 16 + v * 2], dy = JV[j * 16 + w * 2 + 1] - JV[j * 16 + v * 2 + 1];
    t += (isqrt(dx * dx + dy * dy) >> 4) + 1;
  }
  return t;
}

// is LED x, y (its middle) inside patch j's polygon: an even-odd count of crossings, Q4
static int32_t inside(int32_t j, int32_t x, int32_t y) {
  const int32_t px = (x << 4) + 8, py = (y << 4) + 8;
  const int32_t nv = JN[j];
  int32_t c = 0;
  for (int32_t v = 0, w = nv - 1; v < nv; w = v++) {
    const int32_t vx = JV[j * 16 + v * 2], vy = JV[j * 16 + v * 2 + 1];
    const int32_t wx = JV[j * 16 + w * 2], wy = JV[j * 16 + w * 2 + 1];
    if ((vy > py) != (wy > py)) {
      const int32_t xc = vx + (wx - vx) * (py - vy) / (wy - vy);
      if (px < xc) c ^= 1;
    }
  }
  return c;
}

// lift out the most crowded of four spots under a polygon
static int32_t startPatch() {
  const int32_t j = freeJob();
  if (j < 0) return 0;
  int32_t bx = 32, by = 64, best = -1;
  for (int32_t t = 0; t < 4; t++) {
    const int32_t x = 6 + rndi(52);
    const int32_t y = 6 + rndi(116);
    int32_t n = 0;
    for (int32_t yy = y - 7; yy <= y + 7; yy++) {
      if (yy < 0 || yy >= H) continue;
      for (int32_t xx = x - 7; xx <= x + 7; xx++)
        if (xx >= 0 && xx < W && KD[yy * W + xx] != 0) n++;
    }
    if (n > best) {
      best = n;
      bx = x;
      by = y;
    }
  }
  const int32_t nv = 4 + rndi(4);
  const int32_t a0 = rndi(4096);
  const int32_t rad = 16 + rndi(12);
  for (int32_t v = 0; v < nv; v++) {
    const int32_t a = (a0 + v * 4096 / nv + rndi(401) - 200) & 4095;
    const int32_t r = (rad * (128 + rndi(129))) >> 4;  // Q4, from half the radius to all of it
    JV[j * 16 + v * 2] = (bx << 4) + ((COS(a) * r) >> 14);
    JV[j * 16 + v * 2 + 1] = (by << 4) + ((SIN[a] * r) >> 14);
  }
  JT[j] = 2;
  JP[j] = 0;
  JN[j] = nv;
  JC[j] = (bx << 8) | by;
  JW[j] = fast ? 2 : 30;
  // the pieces come away and show the cloth
  const int32_t r2 = rad + 2;
  for (int32_t y = by - r2; y <= by + r2; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = bx - r2; x <= bx + r2; x++) {
      if (x < 0 || x >= W || !inside(j, x, y)) continue;
      const int32_t r = y * W + x;
      if (KD[r] == 0) CNT[PID[r]]--;
      KD[r] = 3;
      CK[r] = 0;
    }
  }
  return 1;
}

// set the new shard in, with a lacquered join round it
static void setPatch(int32_t j) {
  const int32_t bx = JC[j] >> 8, by = JC[j] & 255;
  const int32_t nid = freeId();
  const int32_t r2 = 24;
  const int32_t x0 = bx - r2 < 0 ? 0 : bx - r2, x1 = bx + r2 > W - 1 ? W - 1 : bx + r2;
  const int32_t y0 = by - r2 < 0 ? 0 : by - r2, y1 = by + r2 > H - 1 ? H - 1 : by + r2;
  if (nid) newPiece(nid);
  int32_t n = 0;
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t r = y * W + x;
      if (KD[r] != 3) continue;
      // a join where the cloth touches the edge of the hole, even at a corner
      int32_t edge = 0;
      for (int32_t dy = -1; dy <= 1 && !edge; dy++) {
        const int32_t yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (int32_t dx = -1; dx <= 1; dx++) {
          const int32_t xx = x + dx;
          if (xx >= 0 && xx < W && KD[yy * W + xx] < 3) {
            edge = 1;
            break;
          }
        }
      }
      if (edge || nid == 0) {
        KD[r] = 4;  // a join for now, so the rest of the hole still reads as hole
      } else {
        KD[r] = 5;
        PID[r] = (uint8_t)nid;
        n++;
      }
    }
  for (int32_t y = y0; y <= y1; y++)
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t r = y * W + x;
      if (KD[r] == 4) {
        KD[r] = 1;
        AU[r] = 0;
      } else if (KD[r] == 5)
        KD[r] = 0;
    }
  if (nid) CNT[nid] = n;
}

static void runJob(int32_t j) {
  const int32_t t = JT[j];
  if (t == 1) {
    if (JP[j] == 0) {
      // the heads run three LEDs a tick
      for (int32_t step = 0; step < 3; step++)
        for (int32_t h = 0; h < JN[j]; h++) {
          if (!(JA[j] & (1 << h))) continue;
          if (headStep(j, j * NH + h)) JA[j] &= ~(1 << h);
        }
      if (JA[j] == 0) {
        crackDone(j);
        JP[j] = 1;
        JW[j] = fast ? 4 : at3(GWA, k3);
      }
    } else if (JP[j] == 1) {
      if (--JW[j] <= 0) {
        int32_t l = 0;
        for (int32_t h = 0; h < JN[j]; h++) l += HL[j * NH + h];
        JL[j] = l;
        JG[j] = 0;
        JP[j] = 2;
      }
    } else {
      const int32_t a = JG[j] >> 8;
      JG[j] += fast ? 1024 : at3(GVA, k3);
      int32_t b = JG[j] >> 8;
      if (b > JL[j]) b = JL[j];
      for (int32_t i = a; i < b; i++) {
        const int32_t q = crackPoint(j, i);
        if (q >= 0) gildAt(q & 63, q >> 6, 1);
      }
      if (b >= JL[j]) JT[j] = 0;
    }
  } else if (t == 2) {
    if (JP[j] == 0) {
      if (--JW[j] <= 0) {
        setPatch(j);
        JP[j] = 1;
        JW[j] = fast ? 4 : at3(GWA, k3);
      }
    } else if (JP[j] == 1) {
      if (--JW[j] <= 0) {
        JL[j] = patchLength(j);
        JG[j] = 0;
        JP[j] = 2;
      }
    } else {
      const int32_t a = JG[j] >> 8;
      JG[j] += fast ? 1024 : at3(GVA, k3);
      int32_t b = JG[j] >> 8;
      if (b > JL[j]) b = JL[j];
      for (int32_t i = a; i < b; i++) {
        const int32_t q = patchPoint(j, i);
        if (q >= 0) gildAt(q & 63, q >> 6, 2);
      }
      if (b >= JL[j]) {
        JT[j] = 0;
        pa = -1;
      }
    }
  }
}

static void tick() {
  const int32_t f = fast ? 4 : 1;
  ct -= f;
  if (ct <= 0) {
    if (startCrack(2)) {
      const int32_t m = at3(CIA, k1);
      ct = (m >> 1) + rndi(m + 1);
    } else
      ct = 6;
  }
  pt -= f * 2 - 1;
  if (pt <= 0) {
    if (pa < 0) {
      const int32_t j = freeJob();
      if (j >= 0 && startPatch()) pa = j;
    }
    pt = 180 + rndi(240);
  }
  st -= f;
  if (st <= 0) {
    // a knock: a star of cracks from one point
    startCrack(3 + rndi(2));
    st = 2400 + rndi(2400);
  }
  for (int32_t j = 0; j < NJ; j++)
    if (JT[j]) runJob(j);
  // the gold dulls: a slice of the panel a tick, a step every half minute or so
  const int32_t w0 = (int32_t)(wc & 63) * 128;
  if ((wc >> 6) % 28 == 0)
    for (int32_t r = w0; r < w0 + 128; r++)
      if (KD[r] == 2 && AU[r] > 120) AU[r]--;
  wc++;
  p1 = (p1 + 437) & 1048575;
  p2 = (p2 + 301) & 1048575;
  p3 = (p3 + 211) & 1048575;
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &crazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &potsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &giltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slantK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !KD) return;
  k1 = knob256(crazeK, -256, 256);
  k2 = knob256(potsK, 0, 1024);
  k3 = knob256(giltK, -256, 256);
  k4 = knob256(slantK, -256, 256);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    // one plain shard to start from
    newPiece(1);
    memset(PID, 1, (size_t)N);
    CNT[1] = N;
    pa = -1;
    p1 = rndi(4096) << 8;
    p2 = rndi(4096) << 8;
    p3 = rndi(4096) << 8;
    fast = 1;
    pt = 0;
    for (int32_t t = 0; t < PRE; t++) tick();
    fast = 0;
    for (int32_t t = 0; t < PRE2; t++) tick();
    ct = 20;
    init = 1;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline uint8_t clamp8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !KD || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  const int32_t np = 1 + ((k2 + 128) >> 8);
  const int32_t sg = at3(SGA, k4), gm = at3(GMA, k4), gs = at3(GSA, k4), kt = at3(KTA, k4);
  // the lamp wanders; its highlight on the plate, and which way its light comes from
  const int32_t hx = 32 + ((SIN[p1 >> 8] * 22) >> 14), hy = 64 + ((SIN[p2 >> 8] * 50) >> 14);
  const int32_t la = p3 >> 8, lx = COS(la) >> 7, ly = SIN[la] >> 7;  // Q7
  for (int32_t c = 1; c < NP; c++) {
    if (CNT[c] <= 0) continue;
    const int32_t gi = (PG[c] * np) >> 8, z = gi * 6, sh = 256 + ((((TX[c] * lx + TY[c] * ly) >> 6) * sg) >> 8);
    GI[c] = gi;
    OX[c] = (TX[c] * kt) >> 4;
    OY[c] = (TY[c] * kt) >> 4;
    CA[c] = (int16_t)COS(PA[c]);
    SA[c] = (int16_t)SIN[PA[c]];
    for (int32_t i = 0; i < 3; i++) {
      const int32_t a = (GZ[z + i] * sh) >> 8, d = (GZ[z + 3 + i] * sh) >> 8;
      PC[c * 6 + i] = (int16_t)a;
      PC[c * 6 + 3 + i] = (int16_t)(d - a);
    }
  }
  // the gold's finish: lacquer to gold over the low half of Gilt, broad over the high half
  const int32_t gf = k3 < 0 ? k3 + 256 : 256;
  const int32_t thick = k3 > 0 ? k3 : 0;
  // a lamp lower than a quarter of the way down: the seams stand a little proud, catch the light on
  // one flank and throw a shadow on the glaze beside the other
  const int32_t ss = k4 > 64 ? ((k4 - 64) * 213) >> 8 : 0;
  const int32_t sx = lx > 48 ? 1 : lx < -48 ? -1 : 0, sy = ly > 48 ? 1 : ly < -48 ? -1 : 0;
  const int32_t shade = ss > 0 && (sx != 0 || sy != 0);
  for (int32_t y = 0; y < H; y++) {
    const int32_t dy0 = y - hy;
    // where the row stands in the last piece's decoration, Q10, and that piece
    int32_t lc = 0, lx = -2, uq = 0;
    for (int32_t x = 0; x < W; x++) {
      const int32_t p = y * W + x, o = p * 3;
      const int32_t k = KD[p];
      int32_t r, g, b;
      if (k == 0) {
        const int32_t c = PID[p], gi = GI[c];
        // one LED on in the same piece moves its decoration by the cosine; elsewhere work it out
        if (c == lc && x == lx + 1) uq += CA[c];
        else uq = x * CA[c] + y * SA[c] + (PO[c] << 10);
        lc = c;
        lx = x;
        const int32_t u = uq >> 10;
        const int32_t ui = (u >> 3) & 255;
        int32_t m = DT[gi * 256 + ui];
        if (gi == 1 && BWR[ui]) {
          // the scroll in the porcelain's band
          const int32_t v = ((y * CA[c] - x * SA[c]) >> 10) + PV[c];
          const int32_t wv = (SIN[(v * 21) & 4095] * 64) >> 14;
          const int32_t d = (u & 2047) - (BWR[ui] == 1 ? 328 : 1352) - wv;  // Q4 off the middle of the band, 20.5 or 84.5 LEDs down
          const int32_t ad = d < 0 ? -d : d;
          if (ad < 26) m = 255;
        }
        const int16_t* pc = PC + c * 6;
        r = pc[0];
        g = pc[1];
        b = pc[2];
        if (m) {
          r += (pc[3] * m) >> 8;
          g += (pc[4] * m) >> 8;
          b += (pc[5] * m) >> 8;
        }
        if (shade) {
          const int32_t xn = x + sx, yn = y + sy;
          if (xn >= 0 && xn < W && yn >= 0 && yn < H && (KD[yn * W + xn] == 1 || KD[yn * W + xn] == 2)) {
            r = (r * (256 - ss)) >> 8;
            g = (g * (256 - ss)) >> 8;
            b = (b * (256 - ss)) >> 8;
          }
        }
        // the glint, moved by the piece's tip
        const int32_t dx = x - hx + OX[c], dy = dy0 + OY[c];
        const int32_t gi2 = ((dx * dx + dy * dy) * gm) >> 8;
        if (gi2 < 256) {
          const int32_t e = (GLT[gi2] * gs) >> 8;
          r += (e * 250) >> 8;
          g += (e * 246) >> 8;
          b += (e * 232) >> 8;
        }
        // broad gold spills over the broken edge
        if (thick > 0) {
          int32_t near = 0;
          if (x > 0 && KD[p - 1] == 2) near = 1;
          else if (x < W - 1 && KD[p + 1] == 2) near = 1;
          else if (y > 0 && KD[p - W] == 2) near = 1;
          else if (y < H - 1 && KD[p + W] == 2) near = 1;
          if (near) {
            const int32_t a = (thick * gf) >> 8;
            r += ((GOLD[0] - r) * a) >> 8;
            g += ((GOLD[1] - g) * a) >> 8;
            b += ((GOLD[2] - b) * a) >> 8;
          }
        }
      } else if (k == 2) {
        const int32_t au = AU[p];
        const int32_t dx = x - hx;
        const int32_t gi2 = ((dx * dx + dy0 * dy0) * gm) >> 10;
        const int32_t e = gi2 < 256 ? GLT[gi2] : 0;
        const int32_t gr = (GOLD[0] * au) >> 8, gg = (GOLD[1] * au) >> 8, gb = (GOLD[2] * au) >> 8;
        const int32_t hr = gr + (((GOLDHI[0] - gr) * e) >> 8), hg = gg + (((GOLDHI[1] - gg) * e) >> 8),
                      hb = gb + (((GOLDHI[2] - gb) * e) >> 8);
        if (gf == 256) {
          r = hr;
          g = hg;
          b = hb;
        } else {
          const int32_t ur = URU[0] + ((e * 60) >> 8), ug = URU[1] + ((e * 58) >> 8), ub = URU[2] + ((e * 62) >> 8);
          r = ur + (((hr - ur) * gf) >> 8);
          g = ug + (((hg - ug) * gf) >> 8);
          b = ub + (((hb - ub) * gf) >> 8);
        }
        if (shade) {
          // the seam stands proud: its flank toward the lamp catches the light, the far one is in shade
          const int32_t xa = x + sx, ya = y + sy, xb = x - sx, yb = y - sy;
          if (xa >= 0 && xa < W && ya >= 0 && ya < H && KD[ya * W + xa] == 0) {
            r += ((GOLDHI[0] - r) * ss) >> 8;
            g += ((GOLDHI[1] - g) * ss) >> 8;
            b += ((GOLDHI[2] - b) * ss) >> 8;
          } else if (xb >= 0 && xb < W && yb >= 0 && yb < H && KD[yb * W + xb] == 0) {
            r = (r * (256 - ss)) >> 8;
            g = (g * (256 - ss)) >> 8;
            b = (b * (256 - ss)) >> 8;
          }
        }
      } else if (k == 1) {
        r = OPEN[0];
        g = OPEN[1];
        b = OPEN[2];
      } else {
        r = CLOTH[0];
        g = CLOTH[1];
        b = CLOTH[2];
      }
      FB[o] = clamp8(r);
      FB[o + 1] = clamp8(g);
      FB[o + 2] = clamp8(b);
    }
  }
  // the brush's tip, a warm spark where it lays the gold
  for (int32_t j = 0; j < NJ; j++) {
    if (!JT[j] || JP[j] != 2) continue;
    const int32_t i = JG[j] >> 8;
    if (i >= JL[j]) continue;
    const int32_t q = JT[j] == 1 ? crackPoint(j, i) : patchPoint(j, i);
    if (q < 0) continue;
    const int32_t cx = q & 63, cy = q >> 6;
    for (int32_t y = cy - 3; y <= cy + 3; y++) {
      if (y < 0 || y >= H) continue;
      for (int32_t x = cx - 3; x <= cx + 3; x++) {
        if (x < 0 || x >= W) continue;
        const int32_t d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 > 10) continue;
        const int32_t a = ((10 - d2) * gf * 22) >> 8;
        const int32_t o = (y * W + x) * 3;
        const int32_t r = FB[o] + a, g = FB[o + 1] + ((a * 200) >> 8), b = FB[o + 2] + ((a * 90) >> 8);
        FB[o] = (uint8_t)(r > 255 ? 255 : r);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, FB[o], FB[o + 1], FB[o + 2]);
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace Yobitsugi
