// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dewetting
// Author:  patternflow-lab
// Lineage: original, pattern round 566; the dewetting of thin liquid films (Gunter Reiter, 1992): holes nucleate, grow behind a rim of the liquid they clear, meet in a polygon network of ridges, and the ridges decay into drops by the Rayleigh-Plateau instability
// Twin:    incoming/pattern-study/patterns/dewetting.js (the JavaScript is the source of truth)
//
// The device's copy of Dewetting, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The plate runs 30 ticks a second and keeps
// only a ring of 256 holes and a ring of 512 rows, each row remembering when it
// was laid and how thick. A frame works out a quarter of the rows, a third or
// a half when the plate runs fast, and keeps the rest from the frames before.
// In each row it works out, every open hole is stamped into the two nearest by
// power distance along the chord its rim reaches, and each LED takes its
// thickness from those two. The old film at the top is gathered into at most
// 320 drops, and every colour is looked up in a 1024-entry interference table.
// Opening frame 7.5 ms on the board by study.ts, 9.4 ms at the dearest of the
// knob extremes, Dust at 4. No libm call runs
// after setup(), nothing is allocated after it, and the per-LED and per-hole
// arrays come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Dewetting {
const char* NAME = "Dewetting";
const char* const KNOB_LABELS[4] = {"Film", "Dust", "Draw", "Slip"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int WARM = 1200;
constexpr int NH = 256;
constexpr int NR = 512;
constexpr int32_t INF = 0x7fffffff;
constexpr int ND = 320;
constexpr int32_t RB = 393216;

static const int32_t P2[33] = {64, 70, 76, 83, 91, 99, 108, 117, 128, 140, 152, 166, 181, 197, 215, 235, 256, 279, 304, 332, 362, 395, 431, 470, 512, 558, 609, 664, 724, 790, 861, 939, 1024};
static const int32_t WL[11] = {420, 445, 470, 495, 520, 545, 570, 595, 620, 645, 670};
static const int32_t CR[11] = {8, 4, 0, 0, 0, 20, 60, 95, 100, 70, 35};
static const int32_t CGr[11] = {0, 2, 20, 60, 100, 100, 80, 45, 15, 2, 0};
static const int32_t CB[11] = {60, 100, 90, 40, 10, 0, 0, 0, 0, 0, 0};
static const int32_t MEN[7] = {300, 210, 140, 85, 45, 18, 5};
static const int32_t SKX[5] = {61, -44, 13, -70, 37};
static const int32_t SKY[5] = {38, 57, -72, -9, -64};
static const int32_t DTHR[5] = {0, 32, 64, 128, 192};
static const int32_t CAPB[5] = {304, 304, 224, 160, 112};

float filmK = 0.0f;
float dustK = 2.0f;
float drawK = 0.0f;
float slipK = 0.06f;

static int32_t SIN[1024];
static int16_t SQR[1024];
static uint8_t COL[1024 * 3];
static int16_t LT[1024];
static int16_t RUP[257];
static int16_t RDN[513];
static int16_t RX[257];
static int16_t SQB[257];
static int16_t CH[257];
static bool tabled = false;

static uint16_t* T = nullptr;
static uint16_t* L = nullptr;
static uint16_t* DM = nullptr;
static uint16_t* DT = nullptr;
// the holes: where on the plate, when laid, delay, growth, rank, largest size; and each frame on the panel
static int32_t* hx = nullptr;
static int32_t* hp = nullptr;
static int32_t* hc = nullptr;
static int32_t* hd = nullptr;
static int32_t* hg = nullptr;
static int32_t* hrk = nullptr;
static int32_t* hcf = nullptr;
static uint8_t* alive = nullptr;
static int32_t* hcx = nullptr;
static int32_t* hcy = nullptr;
static int32_t* rr = nullptr;
static int32_t* ww = nullptr;
static int32_t* hh = nullptr;
static int32_t* qk = nullptr;
static int32_t* hr2 = nullptr;
static int32_t* lm = nullptr;
static int32_t* fkk = nullptr;
static int32_t* hro = nullptr;
static int32_t* iro = nullptr;
static int32_t* bx0 = nullptr;
static int32_t* bx1 = nullptr;
static int32_t* by0 = nullptr;
static int32_t* by1 = nullptr;
static uint8_t* act = nullptr;
static uint8_t* dl = nullptr;
static int32_t* DX = nullptr;
static int32_t* DY = nullptr;
static int32_t* DR = nullptr;
static int32_t* DH = nullptr;

static int32_t coatT[NR];
static int32_t rowK[NR];
static int32_t BT[H];
static int32_t RF[H];
static uint8_t DRW[H];
static int32_t R1[W], R2[W], RN[W], rc[11], FR[W], CVR[W / 2], SPR[W / 2 + 1];
static int32_t PK[64], PQ[64], PH[64];
static int32_t fsa = 0, na = 0, ndl = 0, fc = 0, lastNow = 0, drawn = 0, ndp = 0;
static int32_t init = 0, acc = 0, now = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t pl = 0, v = 34, nextRow = H, stall = 256, stT = 0, stOn = 0;
static int32_t grT = 0, suT = 0, suOn = 0, suK = 256, suG = 256;
static uint32_t hn = 0;

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }
// the same digits as the JavaScript's isqrt, taken without a branch on each
static inline int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    const int32_t t = r + b;
    const int32_t ge = -(int32_t)(n >= t);
    n -= t & ge;
    r = (r >> 1) + (b & ge);
    b >>= 2;
  }
  return r;
}
// 256 times two to the power x / 256, for x from -512 to 512
static inline int32_t pow2(int32_t x) {
  int32_t e = x + 512;
  e = e < 0 ? 0 : e > 1024 ? 1024 : e;
  const int32_t i = e >> 5, f = e & 31;
  return i >= 32 ? P2[32] : P2[i] + (((P2[i + 1] - P2[i]) * f) >> 5);
}
static inline uint32_t hsh(uint32_t a, uint32_t b) {
  uint32_t h = ((a ^ 0x2545f491u) * 0x9e3779b1u) ^ b;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t q0 = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)q0 * 262144) / (1310720 - 4 * q0));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int r = 0; r < 1024; r++) SQR[r] = (int16_t)isqrt(r * 16);
  // the colour light reflected from a film takes from its thickness: eleven wavelengths, each
  // reflected as sin squared of pi times the optical path 2 n h over the wavelength, n = 1.45
  for (int h = 0; h < 1024; h++) {
    int32_t r = 0, g = 0, b = 0;
    for (int k = 0; k < 11; k++) {
      const int32_t s = SIN[((14848 * h) / (10 * WL[k])) & 1023];
      const int32_t rf = (s * s) >> 14;
      r += rf * CR[k];
      g += rf * CGr[k];
      b += rf * CB[k];
    }
    r = ((r / 392) * 230) / 16384;
    g = ((g / 424) * 230) / 16384;
    b = ((b / 300) * 230) / 16384;
    COL[h * 3] = (uint8_t)(r > 255 ? 255 : r);
    COL[h * 3 + 1] = (uint8_t)(g > 255 ? 255 : g);
    COL[h * 3 + 2] = (uint8_t)(b > 255 ? 255 : b);
  }
  for (int h = 0; h < 1024; h++) {
    const int32_t r = COL[h * 3], g = COL[h * 3 + 1], b = COL[h * 3 + 2];
    const int32_t m = r > g ? (r > b ? r : b) : (g > b ? g : b);
    LT[h] = (int16_t)(h < 24 || m == 0 ? 512 : 2559 / m + 1);
  }
  for (int q = 0; q <= 256; q++) RUP[q] = (int16_t)(q >= 80 ? 256 : isqrt((q * 65536) / 80));
  for (int z = 0; z <= 512; z++) RDN[z] = (int16_t)(z >> 1);
  for (int q = 0; q <= 256; q++) {
    const int32_t e = q < 150 ? 0 : q - 150;
    RX[q] = (int16_t)(256 - (e * e * 256) / (106 * 106));
  }
  for (int b = 0; b <= 256; b++) SQB[b] = (int16_t)isqrt(b * 256);
  for (int t = 0; t <= 256; t++) CH[t] = (int16_t)(isqrt(65536 - t * t) + 1);
  tabled = true;
}

static void addHole(int32_t x16, int32_t p16, int32_t delay, int32_t cap, int32_t rank) {
  const int k = (int)(hn & (NH - 1));
  hn++;
  hx[k] = x16;
  hp[k] = p16;
  hc[k] = now;
  hd[k] = delay;
  hg[k] = 200 + rndi(112);
  hrk[k] = rank;
  hcf[k] = cap;
  alive[k] = 1;
}

// lay one row of fresh film at the bottom of the plate
static void coat() {
  const int32_t row = nextRow;
  coatT[row & (NR - 1)] = now;
  rowK[row & (NR - 1)] = suK;
  for (int t = 0; t < 2; t++) {
    if (rndi(256) < 112) {
      const int32_t x16 = rndi(1024);
      const int32_t p16 = row * 16 + rndi(16);
      const int32_t delay = rndi(256);
      const int32_t cap = 200 + rndi(130);
      const int32_t rank = rndi(256);
      addHole(x16, p16, delay, cap, rank);
    }
  }
  nextRow = row + 1;
}

static void tick() {
  now++;
  // the plate is drawn up; now and then the drive stalls for a few seconds
  if (stT > 0) stT--;
  else {
    stOn ^= 1;
    stT = stOn ? 180 + rndi(180) : 1800 + rndi(2400);
  }
  if (stOn) { if (stall > 0) stall -= 8; } else if (stall < 256) stall += 8;
  if (stall < 0) stall = 0;
  if (stall > 256) stall = 256;
  v = (((34 * pow2((k3 * 307) >> 8)) >> 8) * stall) >> 8;
  pl += v;
  // the coater's feed surges now and then, laying a band thicker
  if (suT > 0) suT--;
  else {
    suOn ^= 1;
    suT = suOn ? 60 + rndi(120) : 900 + rndi(900);
    if (suOn) suG = 290 + rndi(3) * 40;
  }
  const int32_t tgt = suOn ? suG : 256;
  if (suK > tgt) suK -= 2; else if (suK < tgt) suK += 2;
  while (nextRow <= (pl >> 8) + H) coat();
  // a grain of dust on the plate opens one hole early and lets it grow large
  if (grT > 0) grT--;
  else {
    grT = 750 + rndi(750);
    addHole(96 + rndi(832), nextRow * 16 - 8, 0, 460, -1);
  }
  if (pl >= 0x40000000) {
    pl -= RB * 256;
    nextRow -= RB;
    for (int k = 0; k < NH; k++) hp[k] -= RB * 16;
  }
  // holes carried off the top are forgotten
  const int32_t top = (pl >> 4) - 60 * 16;
  for (int k = 0; k < NH; k++) if (alive[k] && hp[k] < top) alive[k] = 0;
}

static bool ready() {
  return T && L && DM && DT && hx && hp && hc && hd && hg && hrk && hcf && alive && hcx && hcy && rr && ww && hh && qk && hr2 && lm && fkk && hro && iro && bx0 && bx1 && by0 && by1 && act && dl && DX && DY && DR && DH;
}

static void reset() {
  for (int i = 0; i < NPX; i++) { T[i] = 0; L[i] = 0; DM[i] = 0; DT[i] = 0; }
  for (int k = 0; k < NH; k++) {
    hx[k] = 0; hp[k] = 0; hc[k] = 0; hd[k] = 0; hg[k] = 0; hrk[k] = 0; hcf[k] = 0; alive[k] = 0;
    hcx[k] = 0; hcy[k] = 0; rr[k] = 0; ww[k] = 0; hh[k] = 0; qk[k] = 0; hr2[k] = 0; lm[k] = 0; fkk[k] = 0;
    hro[k] = 0; iro[k] = 0; bx0[k] = 0; bx1[k] = 0; by0[k] = 0; by1[k] = 0; act[k] = 0; dl[k] = 0;
  }
  for (int d = 0; d < ND; d++) { DX[d] = 0; DY[d] = 0; DR[d] = 0; DH[d] = 0; }
  for (int r = 0; r < NR; r++) { coatT[r] = 0; rowK[r] = 0; }
  for (int y = 0; y < H; y++) { BT[y] = 0; RF[y] = 0; DRW[y] = 0; }
  for (int x = 0; x < W; x++) { R1[x] = 0; R2[x] = 0; RN[x] = 0; FR[x] = 0; }
  for (int j = 0; j < W / 2; j++) CVR[j] = 0;
  for (int j = 0; j <= W / 2; j++) SPR[j] = 0;
  for (int j = 0; j < 11; j++) rc[j] = 0;
  init = 0; acc = 0; now = 0;
  pl = 0; v = 34; nextRow = H; stall = 256; stT = 0; stOn = 0;
  grT = 0; suT = 0; suOn = 0; suK = 256; suG = 256; hn = 0;
  for (int j = 0; j < 64; j++) { PK[j] = -1; PQ[j] = 0; PH[j] = 0; }
  fsa = 0; na = 0; ndl = 0; fc = 0; lastNow = 0; drawn = 0; ndp = 0;
}

static void* grab(size_t bytes) { return PFMem::alloc(bytes); }

void setup() {
  if (!T) T = (uint16_t*)grab(NPX * sizeof(uint16_t));
  if (!L) L = (uint16_t*)grab(NPX * sizeof(uint16_t));
  if (!DM) DM = (uint16_t*)grab(NPX * sizeof(uint16_t));
  if (!DT) DT = (uint16_t*)grab(NPX * sizeof(uint16_t));
  int32_t** holes[] = {&hx, &hp, &hc, &hd, &hg, &hrk, &hcf, &hcx, &hcy, &rr, &ww, &hh, &qk, &hr2, &lm, &fkk, &hro, &iro, &bx0, &bx1, &by0, &by1};
  for (int32_t** a : holes) if (!*a) *a = (int32_t*)grab(NH * sizeof(int32_t));
  if (!alive) alive = (uint8_t*)grab(NH);
  if (!act) act = (uint8_t*)grab(NH);
  if (!dl) dl = (uint8_t*)grab(NH);
  int32_t** drops[] = {&DX, &DY, &DR, &DH};
  for (int32_t** a : drops) if (!*a) *a = (int32_t*)grab(ND * sizeof(int32_t));
  if (!ready()) return;
  if (!tabled) tables();
  reset();
}

static int32_t knob256(float x, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(x * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &filmK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &dustK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &drawK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slipK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(filmK, -256, 256);
  k2 = knob256(dustK, 0, 1024);
  k3 = knob256(drawK, -256, 256);
  k4 = knob256(slipK, -256, 256);
  if (!init) {
    init = 1;
    for (int r = 0; r < NR; r++) { coatT[r] = -9999; rowK[r] = 256; }
    stOn = 0;
    stT = 1500 + rndi(1500);
    grT = 300 + rndi(300);
    suT = 300 + rndi(600);
    // the plate starts full: rows already laid above the coater, aged as if drawn up at the opening speed
    for (int y = 0; y < H; y++) {
      nextRow = y;
      now = -(((H - y) * 256) / 34);
      coat();
    }
    now = 0;
    nextRow = H;
    for (int t = 0; t < WARM; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// what the film at panel row y needs, into rc: the streaks' phases, how far its breakup has
// gone, its thickness as laid, the breakup waves' phases and the rims' noise phases
static void rowCtx(int32_t y, int32_t h0, int32_t sp1) {
  const int32_t pq = (y << 8) + pl;
  const int32_t row = pq >> 8;
  const int32_t rw = row & 1023, fr = pq & 255;
  const int32_t age = now - coatT[row & (NR - 1)];
  int32_t A = age > sp1 ? ((age - sp1) * 256) / 360 : 0;
  if (A > 600) A = 600;
  rc[0] = (rw * 23 + ((23 * fr) >> 8)) & 1023;
  rc[1] = (rw * 9 + ((9 * fr) >> 8)) & 1023;
  rc[2] = A;
  rc[3] = (h0 * rowK[row & (NR - 1)]) >> 8;
  for (int j = 0; j < 5; j++) rc[4 + j] = SKY[j] * rw + ((SKY[j] * fr) >> 8) + j * 211;
  rc[9] = (rw * 95 + ((95 * fr) >> 8)) & 1023;
  rc[10] = (rw * 160 + ((160 * fr) >> 8)) & 1023;
}

// the film's breakup waves at an even x, Q8, about -256..256
static inline int32_t spinAt(int32_t x) {
  int32_t n = 0;
  for (int j = 0; j < 5; j++) n += SIN[(SKX[j] * x + rc[4 + j]) & 1023];
  return (n * 51) >> 14;
}

// the film as laid at x: the coater's band, two slow streaks and, on old film, its own breakup;
// all of them so broad that they are worked out at even x, the odd x between them halfway
static inline int32_t filmAt(int32_t x) {
  const int32_t xe = x & ~1;
  const int32_t cv = (SIN[(xe * 7 + rc[0]) & 1023] * 20 + SIN[(xe * 19 - rc[1] + 200) & 1023] * 12) >> 14;
  int32_t f = (rc[3] * (256 + cv)) >> 8;
  const int32_t A = rc[2];
  if (A > 0) {
    const int32_t n = x == xe ? spinAt(x) : (spinAt(x - 1) + spinAt(x + 1)) >> 1;
    f = (f * (256 + ((A * n) >> 8))) >> 8;
    if (f < 0) f = 0;
  }
  return f;
}

// fingering noise for the rims' edges, -64..64
static inline int32_t noiseAt(int32_t x) { return (SIN[(x * 170 + rc[9]) & 1023] + SIN[(rc[10] - x * 120 + 300) & 1023]) >> 9; }

// the liquid at an LED from its nearest two holes and the film: thickness times 512 plus cover
static inline __attribute__((always_inline)) int32_t liquid(int32_t e1, int32_t e2, int32_t f) {
  if (e1 == INF) return f * 512 + 256;
  const int32_t a = e1 & 255, p1 = e1 >> 8;
  int32_t h, l = 256;
  if (p1 >= 0) {
    // outside the nearest hole: the film rises over its rim, and over the next one's
    const int32_t q = (int32_t)(((int64_t)p1 * qk[a]) >> 24);
    if (q < 256) { h = f + hh[a]; l = RUP[q]; }
    else h = f + ((hh[a] * RDN[q > 768 ? 0 : 768 - q]) >> 8);
    if (e2 != INF) {
      const int32_t q2 = (int32_t)(((int64_t)(e2 >> 8) * qk[e2 & 255]) >> 24);
      if (q2 < 256) l = (l * RUP[q2]) >> 8;
      else if (q2 < 768) h += (hh[e2 & 255] * RDN[768 - q2]) >> 8;
    }
  } else if (e2 != INF && e2 < 0) {
    // inside two holes: the ridge they left where they met, its width over the distance between them
    const int32_t b = e2 & 255;
    const int32_t lo = a < b ? a : b, hi = a < b ? b : a;
    const int32_t pk = lo * 256 + hi, slot = (lo * 31 + hi) & 63;
    if (PK[slot] != pk) {
      PK[slot] = pk;
      const int32_t dcx = hcx[b] - hcx[a], dcy = hcy[b] - hcy[a];
      const int32_t d12 = isqrt(dcx * dcx + dcy * dcy) + 1;
      const int32_t wr = ((ww[a] + ww[b]) * 120) >> 8;
      PQ[slot] = (int32_t)(4294967296LL / (2 * d12 * (wr + 1)));
      PH[slot] = hh[a] + hh[b];
    }
    const int32_t qq = (int32_t)(((int64_t)((e2 >> 8) - p1) * PQ[slot]) >> 24);
    h = ((PH[slot] + f) * 180) >> 8;
    l = qq < 256 ? RX[qq] : 0;
  } else return 0;
  return h * 512 + l;
}

// the liquid at one LED of a drained row, where only the drops need it: its thickness times its cover
static int32_t pointAt(int32_t x, int32_t y, int32_t h0, int32_t sp1) {
  rowCtx(y, h0, sp1);
  const int32_t nz = fsa > 0 ? noiseAt(x) : 0;
  int32_t e1 = INF, e2 = INF;
  for (int j = 0; j < ndl; j++) {
    const int k = dl[j];
    if (((uint32_t)(y - by0[k]) > (uint32_t)(by1[k] - by0[k])) | ((uint32_t)(x - bx0[k]) > (uint32_t)(bx1[k] - bx0[k]))) continue;
    const int32_t dx = x * 16 + 8 - hcx[k], dy = y * 16 + 8 - hcy[k];
    const int32_t p = dx * dx + dy * dy - hr2[k];
    if (p > lm[k]) continue;
    const int32_t key = (p + ((fkk[k] * nz) >> 6)) * 256 + k;
    if (key < e1) { e2 = e1; e1 = key; } else if (key < e2) e2 = key;
  }
  const int32_t lv = liquid(e1, e2, filmAt(x));
  int32_t h = (lv >> 9) + (H - 1 - y < 7 ? MEN[H - 1 - y] : 0);
  if (h > 1023) h = 1023;
  return (h * (lv & 511)) >> 8;
}

// an LED of liquid h thick covering l of it; bare glass, and liquid too dim to light, stay dark
static inline void put(int x, int y, int32_t h, int32_t l) {
  if (l < LT[h]) return;
  const int c = h * 3;
  PFCanvas::setPixel(x, y, (uint8_t)((COL[c] * l) >> 8), (uint8_t)((COL[c + 1] * l) >> 8), (uint8_t)((COL[c + 2] * l) >> 8));
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // Film: thickness in nanometres, and how soon and how fast holes open and how wide their rims are
  const int32_t h0 = k1 < 0 ? 230 + ((k1 * 25) >> 8) : 230 + ((k1 * 190) >> 8);
  const int32_t fs = pow2((k1 * 180) >> 8);
  const int32_t db = (150 * fs) >> 8, ds = (210 * fs) >> 8;
  const int32_t slip = k4;
  const int32_t gq = (164 * pow2((slip * 150) >> 8)) / fs;
  const int32_t dk = (k2 + 128) >> 8;
  const int32_t dthr = DTHR[dk], capb = CAPB[dk];
  const int32_t wk = 120 + ((k1 * 30) >> 8) - ((slip * 50) >> 8);
  const int32_t sa = slip > 26 ? ((slip - 26) * 150) >> 8 : 0;
  const int32_t hk = 256 - ((slip * 90) >> 8);
  const int32_t plq = pl >> 4;
  const int32_t hmax = (h0 * 230) >> 8;
  // each open hole: its centre on the panel, radius, rim width and rim height, and the box its rim reaches
  na = 0;
  for (int k = 0; k < NH; k++) {
    if (!alive[k] || (hrk[k] >= 0 && hrk[k] >= dthr)) continue;
    const int32_t tn = hc[k] + db + ((hd[k] * ds) >> 8);
    if (now <= tn) continue;
    int32_t r = ((((now - tn) * gq) >> 8) * hg[k]) >> 8;
    const int32_t cap = (capb * hcf[k]) >> 8;
    if (r > cap) r = cap;
    if (r < 4) continue;
    const int32_t cx = hx[k], cy = hp[k] - plq;
    const int32_t sq = SQR[r > 1023 ? 1023 : r];
    const int32_t w = 14 + ((sq * wk) >> 8);
    const int32_t rh = (((h0 * (64 + ((sq * 80) >> 6))) >> 8) * hk) >> 8;
    const int32_t lim = 3 * (2 * r + w) * w;
    const int32_t ro = isqrt(lim + r * r) + 1;
    int32_t y0 = (cy - ro) >> 4, y1 = (cy + ro) >> 4, x0 = (cx - ro) >> 4, x1 = (cx + ro) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (y0 > y1) continue;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    hcx[k] = cx; hcy[k] = cy; rr[k] = r; ww[k] = w; hh[k] = rh > hmax ? hmax : rh;
    qk[k] = (int32_t)(4294967296LL / ((2 * r + w) * w));
    hr2[k] = r * r;
    lm[k] = lim;
    fkk[k] = (r * r * sa) >> 8;
    hro[k] = ro;
    iro[k] = 65536 / ro;
    bx0[k] = x0; bx1[k] = x1; by0[k] = y0; by1[k] = y1;
    act[na++] = (uint8_t)k;
  }
  fsa = sa;
  for (int j = 0; j < 64; j++) PK[j] = -1;
  // how far each row has drained into drops
  const int32_t sp0 = k2 < 128 ? 240 : 660;
  const int32_t sp1 = (sp0 * fs) >> 8;
  const int32_t bt0 = (600 * fs) >> 8, bt1 = 240;
  for (int y = 0; y < H; y++) {
    const int32_t age = now - coatT[(((y << 8) + pl) >> 8) & (NR - 1)];
    const int32_t bt = age > bt0 ? ((age - bt0) * 256) / bt1 : 0;
    BT[y] = bt > 256 ? 256 : bt;
  }
  // the holes that reach the drained rows at the top, all that a drop there can meet
  int32_t yd = 0;
  while (yd < H && BT[yd] >= 256) yd++;
  ndl = 0;
  for (int j = 0; j < na; j++) if (by0[act[j]] < yd) dl[ndl++] = act[j];
  // the liquid, a row in four each frame, in three or two as the plate runs faster, so that no row
  // lags the plate by half an LED; all of it after a jump, and any row left older than its turn
  const int32_t nph = v > 48 ? 2 : v > 40 ? 3 : 4;
  fc++;
  const bool full = !drawn || now - lastNow > 4;
  drawn = 1;
  lastNow = now;
  for (int y = 0; y < H; y++) {
    if (BT[y] >= 256) continue;
    if (!full && (y + fc) % nph != 0 && fc - RF[y] < nph) continue;
    RF[y] = fc;
    rowCtx(y, h0, sp1);
    for (int x = 0; x < W; x++) { R1[x] = INF; R2[x] = INF; }
    if (sa > 0) for (int x = 0; x < W; x++) RN[x] = noiseAt(x);
    // the film along the row, as filmAt gives it, its broad parts once for each even x
    const int32_t A = rc[2];
    for (int j = 0; j < W / 2; j++) {
      const int32_t xe = j * 2;
      CVR[j] = (SIN[(xe * 7 + rc[0]) & 1023] * 20 + SIN[(xe * 19 - rc[1] + 200) & 1023] * 12) >> 14;
    }
    if (A > 0) for (int j = 0; j <= W / 2; j++) SPR[j] = spinAt(j * 2);
    for (int x = 0; x < W; x++) {
      int32_t f = (rc[3] * (256 + CVR[x >> 1])) >> 8;
      if (A > 0) {
        const int32_t n = (x & 1) ? (SPR[x >> 1] + SPR[(x >> 1) + 1]) >> 1 : SPR[x >> 1];
        f = (f * (256 + ((A * n) >> 8))) >> 8;
        if (f < 0) f = 0;
      }
      FR[x] = f;
    }
    const int32_t yc = y * 16 + 8;
    for (int j = 0; j < na; j++) {
      const int k = act[j];
      if (y < by0[k] || y > by1[k]) continue;
      const int32_t cx = hcx[k], dy = yc - hcy[k];
      const int32_t dyr = dy * dy - hr2[k], lim = lm[k], fk = fkk[k];
      // only the circle's chord across this row, a little wide
      int32_t t = ((dy < 0 ? -dy : dy) * iro[k]) >> 8;
      if (t > 256) t = 256;
      const int32_t half = ((hro[k] * CH[t]) >> 8) + 16;
      int x0 = (cx - 8 - half) >> 4, x1 = (cx - 8 + half) >> 4;
      if (x0 < bx0[k]) x0 = bx0[k];
      if (x1 > bx1[k]) x1 = bx1[k];
      int32_t dx = x0 * 16 + 8 - cx;
      int32_t p = dx * dx + dyr, st = 32 * dx + 256;
      if (fk == 0) {
        for (int x = x0; x <= x1; x++) {
          const int32_t key = p > lim ? INF : p * 256 + k;
          p += st;
          st += 512;
          const int32_t b1 = R1[x], b2 = R2[x];
          const int32_t lo = key < b1 ? key : b1, hi = key < b1 ? b1 : key;
          R1[x] = lo;
          R2[x] = hi < b2 ? hi : b2;
        }
      } else {
        for (int x = x0; x <= x1; x++) {
          const int32_t kp = (p + ((fk * RN[x]) >> 6)) * 256 + k;
          const int32_t key = p > lim ? INF : kp;
          p += st;
          st += 512;
          const int32_t b1 = R1[x], b2 = R2[x];
          const int32_t lo = key < b1 ? key : b1, hi = key < b1 ? b1 : key;
          R1[x] = lo;
          R2[x] = hi < b2 ? hi : b2;
        }
      }
    }
    const int32_t men = H - 1 - y < 7 ? MEN[H - 1 - y] : 0;
    for (int x = 0, i = y * W; x < W; x++, i++) {
      const int32_t lv = liquid(R1[x], R2[x], FR[x]);
      const int32_t h = (lv >> 9) + men;
      T[i] = (uint16_t)(h > 1023 ? 1023 : h);
      L[i] = (uint16_t)(lv & 511);
    }
  }
  // last frame's drops leave the drop layer, which is clear outside them
  for (int d = 0; d < ndp; d++) {
    const int32_t cx = DX[d], cy = DY[d], rd = DR[d];
    int y0 = (cy - rd) >> 4, y1 = (cy + rd) >> 4, x0 = (cx - rd) >> 4, x1 = (cx + rd) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) DM[y * W + x] = 0;
  }
  // the drops: on old film every 6 x 6 LED cell of the plate gathers what liquid lies at the
  // thicker of two points in it into one round drop, and the film around it drains away
  int nd = 0;
  const int32_t c0 = (plq - 96) / 96, c1 = (plq + H * 16) / 96;
  for (int32_t cr = c0 > 0 ? c0 : 0; cr <= c1; cr++) {
    for (int cc = 0; cc < 11 && nd < ND; cc++) {
      const uint32_t hv = hsh((uint32_t)cc, (uint32_t)(cr & 65535));
      int32_t best = -1, bx = 0, by = 0;
      for (int j = 0; j < 2; j++) {
        const int sh = j * 16;
        const int32_t x16 = cc * 96 + (((int32_t)((hv >> sh) & 255) * 96) >> 8);
        const int32_t y16 = cr * 96 + (((int32_t)((hv >> (sh + 8)) & 255) * 96) >> 8) - plq;
        const int32_t x = x16 >> 4, y = y16 >> 4;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int32_t t = BT[y] >= 256 ? pointAt(x, y, h0, sp1) : ((int32_t)T[y * W + x] * (int32_t)L[y * W + x]) >> 8;
        if (t > best) { best = t; bx = x16; by = y16; }
      }
      if (best < 140) continue;
      const int32_t bt = BT[by >> 4];
      if (bt == 0) continue;
      const int32_t rd = ((16 + ((best * 5) >> 6)) * SQB[bt]) >> 8;
      if (rd < 12) continue;
      const int32_t dh = 210 + ((best * 3) >> 2) + (int32_t)((hv >> 24) & 127) - 64;
      DX[nd] = bx; DY[nd] = by; DR[nd] = rd; DH[nd] = dh > 1023 ? 1023 : dh;
      nd++;
    }
  }
  ndp = nd;
  for (int y = 0; y < H; y++) DRW[y] = 0;
  for (int d = 0; d < nd; d++) {
    const int32_t cx = DX[d], cy = DY[d], rd = DR[d], hdr = DH[d];
    const int32_t r2 = rd * rd, inv = 16777216 / r2;
    int y0 = (cy - rd) >> 4, y1 = (cy + rd) >> 4, x0 = (cx - rd) >> 4, x1 = (cx + rd) >> 4;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (int y = y0; y <= y1; y++) {
      const int32_t dy = y * 16 + 8 - cy;
      DRW[y] = 1;
      for (int x = x0; x <= x1; x++) {
        const int32_t dx = x * 16 + 8 - cx;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const int32_t t = RX[(d2 * inv) >> 16];
        const int i = y * W + x;
        if (t > DM[i]) { DM[i] = (uint16_t)t; DT[i] = (uint16_t)hdr; }
      }
    }
  }
  // the film drains from old rows, and a drop stands where it covers more than the film left
  for (int y = 0; y < H; y++) {
    const int32_t m = 256 - BT[y];
    if (m == 0) {
      for (int x = 0, i = y * W; x < W; x++, i++) if (DM[i] != 0) put(x, y, DT[i], DM[i]);
      continue;
    }
    if (m == 256 && !DRW[y]) {
      for (int x = 0, i = y * W; x < W; x++, i++) put(x, y, T[i], L[i]);
      continue;
    }
    for (int x = 0, i = y * W; x < W; x++, i++) {
      const int32_t l = ((int32_t)L[i] * m) >> 8, dm = DM[i];
      const bool dp = dm > l;
      put(x, y, dp ? (int32_t)DT[i] : (int32_t)T[i], dp ? dm : l);
    }
  }
  PFCanvas::present();
}

}  // namespace Dewetting
