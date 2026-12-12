// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dropped Stitch
// Author:  patternflow-lab
// Lineage: original, pattern round 434; the colours are what knitters call colour pooling of a hand-dyed yarn
// Twin:    incoming/pattern-study/patterns/dropped-stitch.js (the JavaScript is the source of truth)
//
// The device's copy of Dropped Stitch, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. The cloth is the last 32 rows of 11 stitches, each stitch three bytes
// of yarn colour and a byte of flags; a stitch is knitted, a run frees one and
// the hook latches one by a few operations. A frame works out each stitch of
// an LED row once, what it is and its colours, and then gives its six LEDs
// three multiplies for the stitch's picture from an 8 by 6 table of coverage
// and light, three more on a lifeline's row and three more where the tip of
// the V above reaches down. For a fifth of a second after each row the cloth
// drops, and each LED row is then two of the cloth's mixed. About 6 ms a frame
// on the board; no libm call runs at all, and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DroppedStitch {
const char* NAME = "Dropped Stitch";
const char* const KNOB_LABELS[4] = {"Stitch", "Snags", "Lifeline", "Repeat"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int SW = 6;              // a stitch is six LEDs wide
constexpr int RH = 5;              // and a row five LEDs high
constexpr int EXT = 3;             // a V's tip reaches three LEDs into the row below
constexpr int N = 11;              // stitches in a row: 66 LEDs, one cut at each side
constexpr int RING = 32;           // rows kept
constexpr int32_t STITCH = 72727;  // microseconds a stitch: eleven in 0.8 s
constexpr int32_t DROP = 200000;   // then the cloth drops a row in 0.2 s
constexpr int TOP = 2;             // the needle takes the top two LEDs
constexpr int32_t RUN = 60000;     // a run frees a stitch every 60 ms
constexpr int32_t MEND = 170000;   // the hook latches one every 170 ms
constexpr int32_t HOLD = 900000;   // a caught ladder shows for at least 0.9 s before the hook comes
constexpr int MAXL = 16;           // ladders at once
constexpr int WARM = 1200;         // steps of 1/30 s run before the first frame
constexpr int32_t BACK = 40;       // the dim between the legs, out of 256 of the yarn

// a V, a purl bump, a ladder's rung and the lifeline, 8 rows of 6: coverage A and lit share M, out of 255
static const uint8_t KA[48] = {248, 255, 113, 113, 255, 248, 205, 255, 163, 163, 255, 205, 156, 255, 205, 205, 255, 156, 106, 255, 255, 255, 255, 106, 64, 255, 255, 255, 255, 64, 14, 255, 255, 255, 255, 14, 0, 227, 255, 255, 227, 0, 0, 177, 255, 255, 177, 0};
static const uint8_t KM[48] = {183, 211, 70, 63, 189, 164, 146, 215, 111, 100, 193, 132, 93, 232, 134, 120, 209, 84, 67, 212, 193, 173, 191, 60, 34, 200, 207, 187, 180, 30, 5, 202, 203, 184, 182, 4, 0, 143, 208, 187, 129, 0, 0, 76, 154, 139, 68, 0};
static const uint8_t PA[48] = {0, 21, 85, 85, 21, 0, 163, 255, 255, 255, 255, 163, 255, 255, 255, 255, 255, 255, 241, 255, 78, 78, 255, 241, 92, 255, 42, 42, 255, 92, 28, 85, 14, 14, 85, 28, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static const uint8_t PM[48] = {0, 9, 40, 45, 9, 0, 103, 175, 204, 188, 177, 108, 207, 203, 182, 194, 204, 192, 143, 106, 31, 32, 100, 155, 29, 81, 13, 13, 81, 29, 8, 27, 4, 4, 27, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static const uint8_t RA[48] = {0, 0, 0, 0, 0, 0, 205, 142, 106, 106, 142, 205, 227, 255, 255, 255, 255, 227, 0, 35, 78, 78, 35, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static const uint8_t RM[48] = {0, 0, 0, 0, 0, 0, 168, 98, 75, 68, 109, 152, 169, 221, 217, 221, 210, 185, 0, 18, 46, 49, 18, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static const uint8_t TA[48] = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 85, 85, 85, 85, 85, 85, 255, 255, 255, 255, 255, 255, 42, 42, 42, 42, 42, 42, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static const uint8_t TM[48] = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 63, 63, 63, 63, 63, 63, 239, 239, 239, 239, 239, 239, 23, 23, 23, 23, 23, 23, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static const int32_t THREAD[3] = {236, 228, 214};  // the lifeline's cotton
// a live loop of the row below, hanging on the needle until it is knitted, 5 rows of 6
static const uint8_t LA[30] = {40, 200, 255, 255, 200, 40, 120, 255, 120, 120, 255, 120, 60, 255, 30, 30, 255, 60, 40, 255, 0, 0, 255, 40, 60, 255, 20, 20, 255, 60};
static const uint8_t LM[30] = {20, 150, 230, 230, 150, 20, 60, 190, 70, 70, 190, 60, 30, 170, 15, 15, 170, 30, 20, 160, 0, 0, 160, 20, 30, 170, 10, 10, 170, 30};

// skeins: a dark, a middle, a light and an accent, in that order along the repeat, evened so that
// each averages about the same brightness on the cloth; the dark and the light are far apart, so the
// pooled figure still reads where the stitches blur
constexpr int CWAYS = 7;
static const uint8_t CW[CWAYS][12] = {
    {12, 100, 124, 60, 170, 150, 250, 238, 210, 255, 104, 80},  // harbour
    {100, 22, 110, 210, 70, 130, 255, 214, 200, 255, 190, 50},  // plum
    {106, 16, 24, 220, 90, 30, 255, 206, 110, 250, 236, 214},  // ember
    {40, 122, 60, 130, 180, 50, 250, 220, 90, 120, 200, 250},  // moss
    {18, 26, 104, 40, 104, 220, 220, 240, 255, 160, 90, 250},  // ink
    {104, 12, 50, 240, 100, 100, 255, 222, 210, 110, 230, 180},  // rose
    {110, 56, 16, 235, 160, 25, 255, 240, 180, 40, 90, 230},  // sunflower
};
static const int32_t SEG[3] = {27525, 36700, 58982};  // where the four dyes meet in a repeat, Q16: a long dark run and a long light one
constexpr int32_t BLEND = 2300;                       // how far a dye bleeds into the next, Q16
// Repeat: the yarn's colour repeat over two rows' worth of stitches, Q12, at nine points of the knob
static const int32_t RATIO[9] = {1229, 1720, 2376, 3277, 4424, 5734, 7578, 9830, 12288};

constexpr uint8_t KNITTED = 1;
constexpr uint8_t PURL = 2;
constexpr uint8_t DROPPED = 4;
constexpr uint8_t HOT = 8;  // the rung a run has just freed

// knobs, opening where the Lab opens them
float stitchK = 0.0f;
float snagsK = 2.0f;
float lifelineK = 0.0f;
float repeatK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn

static uint8_t col[RING * N * 3];
static uint8_t typ[RING * N];
static uint8_t life[RING];
static int32_t kact = 64, cst = 0, tin = 0, td = -1;
static uint32_t clk = 0;
static int32_t ys = 0, rep = 5632;
static int32_t seg[3];
static int cw = 0;
static int32_t skein = 0, snagT = 0;
static int32_t hookT = 0;  // the hook's pause before it takes up the next ladder
static int32_t ten = 0, tgt = 0, tleft = 0;  // the hand's tension, where it drifts to, and for how many rows
static int32_t lsince = 0, lj = 256;  // rows since the last lifeline, and how late the next one comes, Q8
static int32_t lw[MAXL], ltop[MAXL], lfront[MAXL], lstate[MAXL], ltim[MAXL];
static int nl = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static bool warm = false;
static int32_t RR[W], GG[W], BB[W], R2[W], G2[W], B2[W];

static inline uint32_t rnd32() { return esp_random(); }
// 0..n-1, n up to 65536
static inline int32_t rndInt(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

static inline bool alive(int32_t k) { return k <= kact && k > kact - RING; }

static void newRepeat() {
  for (int i = 0; i < 3; i++) seg[i] = SEG[i] - 5000 + rndInt(10000);
}

static int32_t ratioOf(int32_t k4) {
  const int32_t t = k4 + 4096;
  int i = t >> 10;
  if (i > 7) i = 7;
  const int32_t f = t - (i << 10);
  return RATIO[i] + (((RATIO[i + 1] - RATIO[i]) * f) >> 10);
}

static void startRow() {
  const int slot = kact % RING;
  for (int w = 0; w < N; w++) typ[slot * N + w] = 0;
  // the hand loosens and tightens every 6 to 17 rows, by up to a sixth of a stitch's yarn, and the
  // pooling bends with it: a steady argyle turns to stripes and back
  if (--tleft <= 0) {
    tgt = rndInt(81) - 40;
    tleft = 6 + rndInt(12);
  }
  ten += (tgt - ten) >> 2;
  // a lifeline every sp rows or so, a little sooner or later each time
  int32_t sp = 0;
  if (k3V >= -3686) sp = 4 + (((4096 - k3V) * 16) >> 13);
  lsince++;
  if (sp > 0 && lsince * 256 >= sp * lj) {
    life[slot] = 1;
    lsince = 0;
    lj = 192 + rndInt(129);
  } else {
    life[slot] = 0;
  }
  skein--;
  if (skein <= 0) {
    cw = (cw + 1 + rndInt(CWAYS - 1)) % CWAYS;
    skein = 60 + rndInt(60);
  }
  rep = ((2 * N * 256) * ratioOf(k4V)) >> 12;
}

static uint8_t stitchType(int w) {
  if (k1V == 1) return (w & 3) < 2 ? 0 : PURL;
  if (k1V == 2) return (w & 1) ? PURL : 0;
  if (k1V == 3) return (kact & 1) ? PURL : 0;
  return 0;
}

static void knitStitch() {
  const int slot = kact % RING;
  const int w = (kact & 1) ? N - 1 - cst : cst;
  const int i = slot * N + w;
  // the dye at this point of the repeat
  const int32_t f = (int32_t)(((int64_t)ys * 65536) / rep);
  const int k = f < seg[0] ? 0 : f < seg[1] ? 1 : f < seg[2] ? 2 : 3;
  const int32_t start = k == 0 ? 0 : seg[k - 1];
  const int p = k == 0 ? 3 : k - 1;
  const int32_t d = f - start;
  const int32_t heather = 236 + rndInt(20);
  for (int ch = 0; ch < 3; ch++) {
    int32_t v = CW[cw][k * 3 + ch];
    if (d < BLEND) {
      const int32_t m = ((BLEND - d) * 128) / BLEND;  // up to half the last dye at the seam
      v = (v * (256 - m) + (int32_t)CW[cw][p * 3 + ch] * m) >> 8;
    }
    col[i * 3 + ch] = (uint8_t)((v * heather) >> 8);
  }
  typ[i] = KNITTED | stitchType(w);
  // the yarn moves on by one stitch, more or less by the hand's tension and a small wobble in it
  const int a = (int)((clk >> 15) & 1023u);
  const int b = (int)((((clk >> 14) * 3u) >> 2) & 1023u);
  const int32_t len = 256 + ten + (((int32_t)SIN[a] * 6 + (int32_t)SIN[b] * 4) >> 14);
  ys += len;
  if (ys >= rep) {
    ys -= rep;
    if (ys >= rep) ys = 0;
    newRepeat();
  }
  cst++;
  if (cst == N) {
    cst = 0;
    kact++;
    td = 0;
    startRow();
  }
}

static void snag() {
  if (nl >= MAXL) return;
  // a stitch slips in the last few rows under the needle, and runs down from there
  const int32_t k = kact - 1 - rndInt(6);
  const int w = rndInt(N);
  const int slot = k % RING;
  const int i = slot * N + w;
  if (life[slot] || !(typ[i] & KNITTED) || (typ[i] & DROPPED)) return;
  typ[i] |= DROPPED | HOT;
  const int j = nl++;
  lw[j] = w;
  ltop[j] = k;
  lfront[j] = k;
  lstate[j] = 1;
  ltim[j] = 0;
}

static void removeLadder(int j) {
  const int last = nl - 1;
  lw[j] = lw[last];
  ltop[j] = ltop[last];
  lfront[j] = lfront[last];
  lstate[j] = lstate[last];
  ltim[j] = ltim[last];
  nl--;
}

static void newState() {
  memset(col, 0, sizeof(col));
  memset(typ, 0, sizeof(typ));
  memset(life, 0, sizeof(life));
  kact = 64;
  cst = 0;
  tin = 0;
  td = -1;
  clk = 0;
  ys = 0;
  rep = 5632;
  nl = 0;
  hookT = 0;
  ten = 0;
  tgt = 0;
  tleft = 0;
  lsince = 0;
  lj = 256;
  cw = rndInt(CWAYS);
  skein = 60 + rndInt(60);
  ys = rndInt(5632);
  newRepeat();
  snagT = 1000000 + rndInt(2000) * 1000;
  startRow();
}

static void step(int32_t us) {
  clk += (uint32_t)us;
  int32_t rem = us;
  while (rem > 0) {
    if (td >= 0) {
      const int32_t d = rem < DROP - td ? rem : DROP - td;
      td += d;
      rem -= d;
      if (td >= DROP) td = -1;
    } else {
      const int32_t d = rem < STITCH - tin ? rem : STITCH - tin;
      tin += d;
      rem -= d;
      if (tin >= STITCH) {
        tin = 0;
        knitStitch();
      }
    }
  }
  // slips
  snagT -= us;
  if (snagT <= 0) {
    if (k2V > 0) {
      snag();
      // a mean wait of 9.6 s over Snags squared, spread from a quarter to 1.75 of it
      const int32_t q = k2V >> 4;
      int32_t mean = 629145600 / (q * q + 1);  // ms
      if (mean > 600000) mean = 600000;
      snagT += ((mean * (256 + rndInt(1536))) >> 10) * 1000;
    } else {
      snagT = 500000;
    }
    if (snagT < 50000) snagT = 50000;
  }
  // ladders
  for (int j = 0; j < nl; j++) {
    const int w = lw[j];
    if (!alive(ltop[j])) {
      removeLadder(j);
      j--;
      continue;
    }
    if (lstate[j] == 1) {
      ltim[j] += us;
      while (ltim[j] >= RUN && lstate[j] == 1) {
        ltim[j] -= RUN;
        const int32_t next = lfront[j] - 1;
        const int fi = (lfront[j] % RING) * N + w;
        const int ni = (next % RING) * N + w;
        if (!alive(next) || life[next % RING] || (typ[ni] & DROPPED) || !(typ[ni] & KNITTED)) {
          typ[fi] &= (uint8_t)~HOT;
          lstate[j] = 2;
          ltim[j] = 0;
        } else {
          typ[fi] &= (uint8_t)~HOT;
          typ[ni] |= DROPPED | HOT;
          lfront[j] = next;
        }
      }
    } else if (lstate[j] == 2) {
      ltim[j] += us;
    } else {
      ltim[j] += us;
      while (ltim[j] >= MEND && lstate[j] == 3) {
        ltim[j] -= MEND;
        const int32_t k = lfront[j];
        if (alive(k)) typ[(k % RING) * N + w] &= (uint8_t)~(DROPPED | HOT);
        lfront[j] = k + 1;
        if (lfront[j] > ltop[j]) lstate[j] = 0;
      }
      if (lstate[j] == 0) {
        removeLadder(j);
        j--;
        hookT = 300000 + rndInt(700) * 1000;
      }
    }
  }
  // one hook: it latches one ladder at a time, the one that has waited longest, so when the
  // snags come faster than it mends them, the ladders stay open
  hookT -= us;
  if (hookT < 0) hookT = 0;
  bool busy = false;
  int pick = -1;
  for (int j = 0; j < nl; j++) {
    if (lstate[j] == 3) busy = true;
    else if (lstate[j] == 2 && ltim[j] >= HOLD && (pick < 0 || ltim[j] > ltim[pick])) pick = j;
  }
  if (!busy && pick >= 0 && hookT == 0) {
    lstate[pick] = 3;
    ltim[pick] = 0;
    if (!alive(lfront[pick])) lfront[pick] = kact - RING + 1;
  }
}

static void readKnobs() {
  int32_t k1 = PFMath::ifloor(stitchK * 4096.0f);
  if (k1 < 0) k1 = 0;
  if (k1 > 12288) k1 = 12288;
  k1V = (k1 + 2048) >> 12;
  int32_t k2 = PFMath::ifloor(snagsK * 4096.0f);
  k2V = k2 < 0 ? 0 : k2 > 16384 ? 16384 : k2;
  int32_t k3 = PFMath::ifloor(lifelineK * 4096.0f);
  k3V = k3 < -4096 ? -4096 : k3 > 4096 ? 4096 : k3;
  int32_t k4 = PFMath::ifloor(repeatK * 4096.0f);
  k4V = k4 < -4096 ? -4096 : k4 > 4096 ? 4096 : k4;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;  // pi/2 in Q24
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int16_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = (int16_t)(-SIN[j]);
  }
  stitchK = 0.0f;
  snagsK = 2.0f;
  lifelineK = 0.0f;
  repeatK = 0.06f;
  warm = false;
  newState();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &stitchK, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &snagsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lifelineK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &repeatK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 50000) us = 50000;
  if (!warm) {
    warm = true;
    for (int k = 0; k < WARM; k++) step(33333);
  }
  step(us);
}

// one LED row of the cloth, cloth row zi, into RR, GG, BB
static void fabricRow(int32_t zi) {
  const int32_t k = zi / RH;
  const int v = (int)((k + 1) * RH - 1 - zi);
  const bool has = alive(k);
  const int slot = (int)(k % RING);
  const bool up = v < EXT && alive(k + 1);
  const int uslot = (int)((k + 1) % RING);
  const bool lifeRow = has && life[slot];
  const bool needle = k == kact;
  const int dslot = (int)((k + RING - 1) % RING);
  const int ov = v * SW;
  const int ou = (v + RH) * SW;
  // stitch by stitch: what a stitch is and its colours once, then its six LEDs
  for (int w = 0; w < N; w++) {
    const int x0 = w * SW - 1;  // the stitches sit one LED left, so the edge cuts one on each side
    const int ua = x0 < 0 ? -x0 : 0;
    const int ub = x0 + SW > W ? W - x0 : SW;
    bool own = false;
    const uint8_t* A = KA;
    const uint8_t* M = KM;
    int32_t cr = 0, cg = 0, cb = 0, br = 0, bg = 0, bb = 0;
    if (has) {
      const int i = slot * N + w;
      const uint8_t t = typ[i];
      if (needle && !(t & KNITTED)) {
        // not knitted yet: the loop of the stitch below still on the needle
        const int i3 = dslot * N + w;
        if ((typ[i3] & (KNITTED | DROPPED)) == KNITTED) {
          own = true;
          A = LA;
          M = LM;
          cr = col[i3 * 3];
          cg = col[i3 * 3 + 1];
          cb = col[i3 * 3 + 2];
        }
      } else if (t & KNITTED) {
        own = true;
        cr = col[i * 3];
        cg = col[i * 3 + 1];
        cb = col[i * 3 + 2];
        if (t & DROPPED) {
          A = RA;
          M = RM;
          if (t & HOT) {
            cr = 255 - (((255 - cr) * 96) >> 8);
            cg = 255 - (((255 - cg) * 96) >> 8);
            cb = 255 - (((255 - cb) * 96) >> 8);
          }
        } else {
          br = (cr * BACK) >> 8;
          bg = (cg * BACK) >> 8;
          bb = (cb * BACK) >> 8;
          if (t & PURL) {
            A = PA;
            M = PM;
          }
          if (needle) {
            // a stitch flashes pale as it comes off the needle's point
            const int ord = (kact & 1) ? N - 1 - w : w;
            const int32_t age = (cst - 1 - ord) * STITCH + tin;
            if (age < 300000) {
              const int32_t lift = (300000 - age) >> 11;  // up to 146
              cr += ((255 - cr) * lift) >> 8;
              cg += ((255 - cg) * lift) >> 8;
              cb += ((255 - cb) * lift) >> 8;
            }
          }
        }
      }
    }
    // the tip of the V above, if the stitch above is a plain knit one
    bool tip = false;
    int32_t tr = 0, tg = 0, tb = 0;
    if (up) {
      const int i2 = uslot * N + w;
      if ((typ[i2] & (KNITTED | PURL | DROPPED)) == KNITTED) {
        tip = true;
        tr = col[i2 * 3];
        tg = col[i2 * 3 + 1];
        tb = col[i2 * 3 + 2];
      }
    }
    for (int u = ua; u < ub; u++) {
      int32_t r = 0, g = 0, b = 0;
      if (own) {
        const int o = ov + u;
        const int32_t a = A[o], m = M[o];
        r = (cr * m + br * (255 - a)) >> 8;
        g = (cg * m + bg * (255 - a)) >> 8;
        b = (cb * m + bb * (255 - a)) >> 8;
        if (lifeRow) {
          const int32_t ta = TA[o], tm = TM[o];
          r = (THREAD[0] * tm + r * (255 - ta)) >> 8;
          g = (THREAD[1] * tm + g * (255 - ta)) >> 8;
          b = (THREAD[2] * tm + b * (255 - ta)) >> 8;
        }
      }
      if (tip) {
        const int32_t a2 = KA[ou + u], m2 = KM[ou + u];
        r = (tr * m2 + r * (255 - a2)) >> 8;
        g = (tg * m2 + g * (255 - a2)) >> 8;
        b = (tb * m2 + b * (255 - a2)) >> 8;
      }
      RR[x0 + u] = r;
      GG[x0 + u] = g;
      BB[x0 + u] = b;
    }
  }
}

static inline uint8_t clamp8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v < 0 ? 0 : v); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  // where the top of the panel is in the cloth, 1/256 LED: the needle row hangs just under the
  // needle, and after a row the cloth eases down by one row
  int32_t ptop = (kact + 1) * RH * 256 + TOP * 256;
  if (td >= 0) {
    const int32_t e = (td * 256) / DROP;
    const int32_t sm = (e * e * (768 - 2 * e)) >> 16;
    ptop -= RH * 256 - ((RH * 256 * sm) >> 8);
  }
  for (int y = TOP; y < H; y++) {
    const int32_t zq = ptop - y * 256 - 256;
    const int32_t za = zq >> 8;
    const int32_t fr = zq & 255;
    fabricRow(za);
    if (fr) {
      // while the cloth drops, each LED row lies between two of the cloth's
      for (int x = 0; x < W; x++) {
        R2[x] = RR[x];
        G2[x] = GG[x];
        B2[x] = BB[x];
      }
      fabricRow(za + 1);
      for (int x = 0; x < W; x++) {
        RR[x] = (R2[x] * (256 - fr) + RR[x] * fr) >> 8;
        GG[x] = (G2[x] * (256 - fr) + GG[x] * fr) >> 8;
        BB[x] = (B2[x] * (256 - fr) + BB[x] * fr) >> 8;
      }
    }
    for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, clamp8(RR[x]), clamp8(GG[x]), clamp8(BB[x]));
  }
  // the needle, steel, brightest where the next stitch is being made
  const int wn = td >= 0 ? -1 : ((kact & 1) ? N - 1 - cst : cst);
  const int xn = wn * SW + 2;
  for (int x = 0; x < W; x++) {
    int d = x - xn;
    if (d < 0) d = -d;
    const int32_t glint = (wn < 0 || d > 7) ? 0 : (7 - d) * 12;
    PFCanvas::setPixel(x, 0, clamp8(96 + glint), clamp8(100 + glint), clamp8(112 + glint));
    PFCanvas::setPixel(x, 1, clamp8(168 + glint), clamp8(174 + glint), clamp8(186 + glint));
  }
  // the hook, silver, its tip in the stitch it is latching
  for (int j = 0; j < nl; j++) {
    if (lstate[j] != 3) continue;
    const int32_t k = lfront[j];
    const int32_t yt = ((ptop - (k + 1) * RH * 256) >> 8) + 2;
    const int x0 = lw[j] * SW + 1;
    for (int d = 0; d < 11; d++) {
      const int32_t y = yt - d;
      if (y < 0 || y >= H) continue;
      const int32_t shade = d == 0 ? 255 : 220 - d * 8;
      if (x0 >= 0 && x0 < W) PFCanvas::setPixel(x0, (int)y, (uint8_t)((shade * 210) >> 8), (uint8_t)((shade * 214) >> 8), (uint8_t)((shade * 224) >> 8));
      if (d > 0 && x0 + 1 < W) PFCanvas::setPixel(x0 + 1, (int)y, (uint8_t)((shade * 150) >> 8), (uint8_t)((shade * 156) >> 8), (uint8_t)((shade * 170) >> 8));
    }
    if (yt + 1 < H && yt + 1 >= 0 && x0 + 1 < W) PFCanvas::setPixel(x0 + 1, (int)(yt + 1), 230, 234, 244);
  }
  PFCanvas::present();
}
}  // namespace DroppedStitch
