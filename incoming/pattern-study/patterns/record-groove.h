// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Record Groove
// Author:  patternflow-lab
// Lineage: microscope photographs of record grooves; variable-pitch disc cutting, the Westrex 45/45 stereo cut (1957) and Edison's hill-and-dale Diamond Disc (1912), names and years from memory; the drawing original, pattern round 339
// Twin:    incoming/pattern-study/patterns/record-groove.js (the JavaScript is the source of truth)
//
// The device's copy of Record Groove, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. No libm call runs anywhere: the sine comes from an integer
// polynomial, and the kick, hat, snare and lead shapes, the arc and the
// palettes are counted out in integers in setup(). The knobs rebuild small
// tables when they move: the limiter curve and the mastered level of every
// section level (Loudness), the groove's cross-section (Lathe, Wear). A
// frame first sums the lathe's spacing over the 449 blocks of 32 LED behind
// the cutter (two table reads and an add a block). Dust and scratches go
// into an 8 KB shade buffer next, so most frames at low Wear skip it. Then
// the music: it is worked out at the 32 even columns and one past the edge,
// once for each turn crossing the column (7 to 23 turns, about six table
// reads and a dozen multiplies each, limited through the table), and kept.
// The columns are then drawn one by one: an odd column takes the mean of
// its neighbours' swings, each wall LED takes one to four reads of the
// cross-section table and each land LED one read of the sheen. Worst case is
// Lathe 0, Pitch 0, Loudness -1: 23 turns, about 9.5 ms on the board.
// Buffers from PFMem in setup(), 27.5 KB: the shade buffer (8 KB), the
// limiter (4 KB), the swings at the even columns (5.2 KB), the spacing
// tables (5.4 KB) and the dust (5 KB). Statics come to 17.3 KB. The clocks
// are 32-bit integers in microseconds and groove position (1/256 LED), and
// they wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RecordGroove {
const char* NAME = "Record Groove";
const char* const KNOB_LABELS[4] = {"Lathe", "Pitch", "Loudness", "Wear"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t LQ = 131072;   // one turn of the spiral: 512 LED of groove, Q8
constexpr int32_t BQ = 8192;     // a pitch block: 32 LED of groove, Q8, sixteen to a turn
constexpr int NB = 1024;         // block ring
constexpr int NS = 128;          // section ring
constexpr int NT = 8;            // song ring
constexpr int ND = 512;          // dust ring
constexpr int JMAX = 448;        // blocks behind the cutter a frame reads, 28 turns
constexpr int XC = 80;           // the cutter's column, right of the panel
constexpr int32_t YC = 134 * 256;  // its turn's centre, below the panel, Q8
constexpr int GAP = 0, INTRO = 1, VERSE = 2, BUILD = 3, CHORUS = 4, BREAK = 5, OUTRO = 6;

// knobs, opening where the Lab opens them
float lathe = 0.0f;
float pitch = 2.0f;
float loudness = 0.0f;
float wear = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
int16_t KICK[256];   // Q12, quarter-LED steps
int16_t HAT[128];
int16_t SNR[128];
int16_t LENV[64];    // Q8, whole LED steps
int16_t ARC[FRAME_W];
static const int16_t RAT[7] = {256, 341, 384, 307, 288, 320, 171};
static const int16_t PAD2[4] = {320, 384, 307, 341};
static const int16_t PENT[5] = {256, 288, 320, 384, 427};
static const uint16_t KX[4] = {0, 0x0400, 0x0020, 0x0402};
// palettes from shade 0..255, by Lathe: stops of shade, red, green, blue
static const uint8_t PSTOPS[4][28] = {
    {0, 0, 0, 0, 14, 5, 6, 11, 34, 14, 17, 28, 70, 44, 50, 70, 130, 120, 122, 136, 200, 214, 208, 204, 255, 255, 250, 238},
    {0, 0, 0, 0, 14, 3, 6, 12, 34, 8, 18, 34, 70, 26, 58, 84, 130, 76, 140, 172, 200, 170, 220, 240, 255, 236, 252, 255},
    {0, 0, 0, 0, 14, 6, 5, 12, 34, 16, 13, 30, 70, 50, 40, 78, 130, 128, 104, 170, 200, 210, 186, 240, 255, 250, 238, 255},
    {0, 1, 0, 0, 14, 10, 4, 1, 34, 24, 10, 3, 70, 66, 30, 10, 130, 150, 80, 30, 200, 226, 158, 82, 255, 255, 224, 166},
};

// state
int curMode = -1, curWq = -1, curLq = -1, pq = 1024;
uint32_t sc = 28u * (uint32_t)LQ, acc = 0, genEnd = 0;
int nSec = 0, nTrk = 0, nDust = 0, trk = 0, kind = OUTRO, left = 0;
uint32_t cS1 = 0x243f6a88u, cS2 = 0x85a308d3u;
// songs: bar length Q8, bass per bar, pad, lead motif, hat density
int32_t TBL[NT], TBF[NT * 4], TPF1[NT], TPF2[NT], TLF[NT * 8], THD[NT], TRB[NT];
// sections: start Q8, kind, song, masks of sixteenths and amplitudes Q12
int32_t SS0[NS];
uint8_t SKIND[NS], STRK[NS];
uint16_t SKM[NS], SSM[NS], SHM[NS];
int16_t SKA[NS], SSA[NS], SHA[NS], SBA[NS], SPA[NS], SLA[NS];
// scratches, two a section: anchor Q8, threshold, turns crossed, LED along per turn
int32_t CS[NS * 2], CTH[NS * 2];
int8_t CNR[NS * 2], CDX[NS * 2];
// blocks: section, level 0..255, gap
uint8_t BSEC[NB], BLV[NB], BGAP[NB];
// tables the knobs build
int16_t CMP[256], ENV[256];
int32_t drv = 4096;
uint8_t UP[256], LO[256], PAL[768];
int16_t UP4[256], LO4[256];
int32_t SHX[FRAME_W], SHY[FRAME_H];
// from PFMem: dust (place Q8, place between turns, threshold, brightness), per-frame block tables, the limiter, the frame
int32_t* DS = nullptr;
int32_t* DTH = nullptr;
uint8_t* DF = nullptr;
uint8_t* DBR = nullptr;
int32_t* E = nullptr;   // JMAX + 17
int32_t* P = nullptr;   // JMAX + 1
int32_t* G = nullptr;   // JMAX + 1
int16_t* SOFT = nullptr;  // 2049
uint8_t* FB = nullptr;    // FRAME_W * FRAME_H
int16_t* DLA = nullptr;   // the mastered swing of both walls at every other column, 33 x 40
int16_t* DRA = nullptr;
int NK[33];
int32_t mL = 0, mR = 0, dL = 0, dR = 0;

// The JavaScript's Math.random() draws, in the same order, as 32-bit draws.
inline uint32_t rnd32() { return esp_random(); }
inline int32_t rndN(int32_t n) { return (int32_t)(((uint64_t)rnd32() * (uint32_t)n) >> 32); }

inline uint32_t hash(uint32_t n) {
  uint32_t h = (n ^ 0x2c1b3c6du) * 0x9e3779b1u;
  h ^= h >> 15;
  h *= 0x85ebca6bu;
  h ^= h >> 13;
  return h;
}

// smooth noise riding on the groove, -128..127: knots every 2 LED (snare) or every LED (hiss, wear)
inline int noise2(uint32_t s) {
  const uint32_t n = s >> 9;
  const int a = (int)(hash(n) & 255) - 128;
  const int b = (int)(hash(n + 1) & 255) - 128;
  return a + (((b - a) * (int)((s >> 1) & 255)) >> 8);
}
// two at once for the two walls, from the low and the next byte of the same knots
int nzT = 0, nzB = 0;
inline void noise1(uint32_t s) {
  const uint32_t n = s >> 8;
  const int f = (int)(s & 255);
  const uint32_t h0 = hash(n ^ 0x51edu), h1 = hash((n + 1) ^ 0x51edu);
  const int a = (int)(h0 & 255) - 128, b = (int)(h1 & 255) - 128;
  const int c = (int)((h0 >> 8) & 255) - 128, d = (int)((h1 >> 8) & 255) - 128;
  nzT = a + (((b - a) * f) >> 8);
  nzB = c + (((d - c) * f) >> 8);
}

inline int isqrt(int n) {
  int r = 0;
  int b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

inline int nextKind() {
  const uint32_t r = rnd32() >> 16;
  const int k = kind;
  if (k == GAP) return INTRO;
  if (k == INTRO) return r < 52429u ? VERSE : BUILD;
  if (k == VERSE) return r < 26214u ? BUILD : CHORUS;
  if (k == BUILD) return CHORUS;
  if (k == CHORUS) {
    if (left <= 0) return OUTRO;
    return r < 26214u ? VERSE : r < 45875u ? BREAK : r < 55705u ? CHORUS : BUILD;
  }
  if (k == BREAK) return r < 32768u ? BUILD : CHORUS;
  return GAP;
}

inline void newSong() {
  const int t = nTrk & (NT - 1);
  nTrk++;
  trk = t;
  const int beat = 20 + rndN(15);
  const int fine = rndN(512);
  TBL[t] = beat * 1024 + fine;
  TRB[t] = 16777216 / TBL[t];
  const int root = 18 + rndN(12);
  TBF[t * 4] = 65536 / root;
  for (int i = 1; i < 4; i++) {
    const int r = RAT[rndN(7)];
    TBF[t * 4 + i] = (r << 8) / root;
  }
  const int pad = 7 + rndN(5);
  TPF1[t] = 65536 / pad;
  const int p2 = PAD2[rndN(4)];
  TPF2[t] = (TPF1[t] * p2) >> 8;
  const int lead = 8 + rndN(3);
  for (int i = 0; i < 8; i++) {
    const int r = PENT[rndN(5)];
    TLF[t * 8 + i] = (r << 8) / lead;
  }
  THD[t] = rndN(2);
  left = 7 + rndN(5);
}

inline int vary(int a) {
  const int r = rndN(64);
  return (a * (224 + r)) >> 8;
}

inline void genSection() {
  const int k = nextKind();
  if (k == INTRO) newSong();
  kind = k;
  left--;
  const int t = trk;
  const int j = nSec & (NS - 1);
  nSec++;
  int bars = 0, l0 = 0, l1 = 0, km = 0, sm = 0, hm = 0, ka = 0, sa = 0, ha = 0, ba = 0, pa = 0, la = 0, blocks = 0;
  if (k == GAP) {
    blocks = 6 + rndN(5);
  } else if (k == INTRO) {
    bars = 2 + rndN(3);
    l0 = 40;
    l1 = 110;
    pa = vary(2200);
    if (rnd32() >> 31) ba = vary(800);
    if (rnd32() >> 31) hm = 0x1111;
    ha = vary(500);
  } else if (k == VERSE) {
    bars = 4 << rndN(2);
    l0 = 150 + rndN(30);
    l1 = l0;
    km = 0x0101 | KX[rndN(4)];
    sm = 0x1010;
    hm = 0x5555;
    ka = vary(2300);
    sa = vary(900);
    ha = vary(450);
    ba = vary(1000);
    pa = vary(500);
  } else if (k == BUILD) {
    bars = 2 + rndN(3);
    l0 = 150;
    l1 = 235;
    km = 0x1111;
    sm = 0x1010;
    if (rnd32() >> 31) sm = 0x1414;
    hm = 0xffff;
    ka = vary(1900);
    sa = vary(800);
    ha = vary(500);
    ba = vary(900);
    pa = vary(800);
  } else if (k == CHORUS) {
    bars = 4 << rndN(2);
    l0 = 235 + rndN(21);
    l1 = l0;
    km = 0x1111;
    if (rnd32() >> 31) km = 0x1511;
    sm = 0x1010;
    hm = THD[t] ? 0xffff : 0x5555;
    ka = vary(2400);
    sa = vary(1000);
    ha = vary(500);
    ba = vary(1100);
    pa = vary(600);
    la = vary(800);
  } else if (k == BREAK) {
    bars = 2 + rndN(3);
    l0 = 90 + rndN(40);
    l1 = l0;
    if (rnd32() >> 31) km = 0x0001;
    ka = vary(2000);
    ba = vary(1300);
    pa = vary(1400);
    if (rnd32() >> 31) la = vary(600);
  } else {
    bars = 2 + rndN(3);
    l0 = 150;
    l1 = 16;
    km = 0x0101;
    sm = 0x1010;
    hm = 0x5555;
    ka = vary(2000);
    sa = vary(800);
    ha = vary(450);
    ba = vary(1000);
    pa = vary(700);
  }
  if (k != GAP) {
    blocks = (bars * TBL[t] + 4096) >> 13;
    if (blocks < 5) blocks = 5;
  }
  SS0[j] = (int32_t)genEnd;
  SKIND[j] = (uint8_t)k;
  STRK[j] = (uint8_t)t;
  SKM[j] = (uint16_t)km;
  SSM[j] = (uint16_t)sm;
  SHM[j] = (uint16_t)hm;
  SKA[j] = (int16_t)ka;
  SSA[j] = (int16_t)sa;
  SHA[j] = (int16_t)ha;
  SBA[j] = (int16_t)ba;
  SPA[j] = (int16_t)pa;
  SLA[j] = (int16_t)la;
  const uint32_t b0 = genEnd >> 13;
  for (int i = 0; i < blocks; i++) {
    const int slot = (int)((b0 + (uint32_t)i) & (NB - 1));
    BSEC[slot] = (uint8_t)j;
    BLV[slot] = (uint8_t)(l0 + ((l1 - l0) * i) / blocks);
    BGAP[slot] = k == GAP ? 1 : 0;
  }
  // dust settles on the new groove, one mote to every 64 LED, each with the Wear it shows from
  const int span = blocks * BQ;
  const int nd = blocks >> 1;
  for (int i = 0; i < nd; i++) {
    const int d = nDust & (ND - 1);
    nDust++;
    DS[d] = (int32_t)(genEnd + (uint32_t)rndN(span));
    DF[d] = (uint8_t)rndN(256);
    DTH[d] = rndN(65536);
    DBR[d] = (uint8_t)(190 + rndN(66));
  }
  // two scratches that may cross it
  for (int i = 0; i < 2; i++) {
    const int c = j * 2 + i;
    CS[c] = (int32_t)(genEnd + (uint32_t)rndN(span));
    const int th = rndN(65536);
    CTH[c] = k == GAP ? 65536 : th;
    CNR[c] = (int8_t)(2 + rndN(4));
    const uint32_t back = rnd32() >> 31;
    const int along = 6 + rndN(10);
    CDX[c] = (int8_t)(back ? -along : along);
  }
  genEnd += (uint32_t)span;
}

inline void fill() {
  const uint32_t need = sc + (uint32_t)LQ + 2u * (uint32_t)BQ;
  while ((int32_t)(genEnd - need) < 0) genSection();
}

// mastering: the soft limiter, the level each section is mastered to, and the excursion that sets the spacing
inline void buildMaster() {
  const int lq = curLq;
  const int A = 700 + lq * 6;
  drv = lq <= 16 ? 1700 + lq * 150 : 4100 + (lq - 16) * 325;
  for (int i = 0; i <= 2048; i++) {
    const int xq = i - 1024;
    const int x2 = (xq * xq) >> 10;
    const int poly = (xq * (3072 - x2)) >> 11;
    SOFT[i] = (int16_t)((A * poly) >> 10);
  }
  for (int lv = 0; lv < 256; lv++) {
    int c;
    if (lq <= 16) c = lv + ((((lv * lv) >> 8) - lv) * (16 - lq)) / 16;
    else c = lv == 0 ? 0 : lv + (((256 - lv) * (lq - 16) * 14) >> 8);
    CMP[lv] = (int16_t)c;
    int ix = (((3300 * c) >> 8) * drv) >> 14;
    if (ix > 1024) ix = 1024;
    ENV[lv] = SOFT[1024 + ix];
  }
}

// a groove's cross-section by distance from its edges in 1/32 LED steps: the dim upper rim and the lit lower wall
inline void buildProfile() {
  const int m = curMode, wq = curWq;
  const int scale = ((m == 3 ? 384 : 256) * (256 + wq * 2)) >> 8;
  const int pk = 255 - wq;
  const int fl = 3 + (wq >> 2);
  for (int i = 0; i < 256; i++) {
    const int dd = (i * 256) / scale;
    int u;
    if (dd < 40) u = 150 - (90 * dd) / 40;
    else if (dd < 64) u = 60 - ((60 - fl) * (dd - 40)) / 24;
    else u = fl;
    u = (u * pk) >> 8;
    UP[i] = (uint8_t)(u < fl ? fl : u);
    int v = fl;
    if (dd < 76) {
      const int t = (dd * 256) / 76;
      v = fl + (((pk - fl) * (65536 - ((t * t * t) >> 8))) >> 16);
    }
    LO[i] = (uint8_t)v;
  }
  // the four samples of a LED, one table read when they all fall on one wall
  for (int i = 0; i < 256; i++) {
    int u = 0, v = 0;
    for (int m = 0; m < 32; m += 8) {
      const int k = i + m > 255 ? 255 : i + m;
      u += UP[k];
      v += LO[k];
    }
    UP4[i] = (int16_t)u;
    LO4[i] = (int16_t)v;
  }
}

inline void buildPalette() {
  const uint8_t* S = PSTOPS[curMode];
  for (int v = 0; v < 256; v++) {
    int k = 0;
    while (k < 5 && v > S[(k + 1) * 4]) k++;
    const int a = k * 4, b = a + 4;
    const int span = S[b] - S[a];
    const int f = ((v - S[a]) * 256) / span;
    for (int c = 0; c < 3; c++) PAL[v * 3 + c] = (uint8_t)(S[a + 1 + c] + (((S[b + 1 + c] - S[a + 1 + c]) * f) >> 8));
  }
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
  for (int i = 0; i < 256; i++) {
    const int ph = (i * 1024 * (640 - i)) / 51200;
    int env = i < 200 ? ((200 - i) * (200 - i) * 256) / 40000 : 0;
    if (i < 6) env = (env * i) / 6;
    KICK[i] = (int16_t)((SIN[ph & 1023] * env) >> 10);
  }
  for (int i = 0; i < 128; i++) {
    const int ph = (i * 1024) / 18;
    int env = i < 36 ? ((36 - i) * (36 - i) * 256) / 1296 : 0;
    if (i < 2) env = (env * (i + 1)) >> 2;
    HAT[i] = (int16_t)((SIN[ph & 1023] * env) >> 10);
  }
  for (int i = 0; i < 128; i++) SNR[i] = (int16_t)(i < 56 ? ((56 - i) * (56 - i) * 4096) / 3136 : 0);
  for (int i = 0; i < 64; i++) {
    int v = i < 40 ? ((40 - i) * (40 - i) * 256) / 1600 : 0;
    if (i < 2) v = (v * (i + 1)) >> 2;
    LENV[i] = (int16_t)v;
  }
  for (int x = 0; x < FRAME_W; x++) ARC[x] = (int16_t)(((2 * x - 63) * (2 * x - 63) * 64) / 360);

  if (!FB) {
    DS = (int32_t*)PFMem::alloc(sizeof(int32_t) * ND);
    DTH = (int32_t*)PFMem::alloc(sizeof(int32_t) * ND);
    DF = (uint8_t*)PFMem::alloc(ND);
    DBR = (uint8_t*)PFMem::alloc(ND);
    E = (int32_t*)PFMem::alloc(sizeof(int32_t) * (JMAX + 17));
    P = (int32_t*)PFMem::alloc(sizeof(int32_t) * (JMAX + 1));
    G = (int32_t*)PFMem::alloc(sizeof(int32_t) * (JMAX + 1));
    SOFT = (int16_t*)PFMem::alloc(sizeof(int16_t) * 2049);
    FB = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
    DLA = (int16_t*)PFMem::alloc(sizeof(int16_t) * 33 * 40);
    DRA = (int16_t*)PFMem::alloc(sizeof(int16_t) * 33 * 40);
  }
  if (!FB || !DS || !DTH || !DF || !DBR || !E || !P || !G || !SOFT || !DLA || !DRA) return;
  for (int i = 0; i < ND; i++) {
    DS[i] = 0;
    DTH[i] = 0;
    DF[i] = 0;
    DBR[i] = 0;
  }
  for (int i = 0; i < NS * 2; i++) {
    CS[i] = 0;
    CTH[i] = 0;
    CNR[i] = 0;
    CDX[i] = 0;
  }
  for (int i = 0; i < NB; i++) {
    BSEC[i] = 0;
    BLV[i] = 0;
    BGAP[i] = 0;
  }
  curMode = -1;
  curWq = -1;
  curLq = -1;
  pq = 1024;
  sc = 28u * (uint32_t)LQ;
  acc = 0;
  genEnd = 0;
  nSec = 0;
  nTrk = 0;
  nDust = 0;
  trk = 0;
  kind = OUTRO;
  left = 0;
  cS1 = 0x243f6a88u;
  cS2 = 0x85a308d3u;
  fill();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &lathe, 0.0f, 3.2f, 3.2f / 48.0f);
  PFParams::apply(input, 1, &pitch, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &loudness, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &wear, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!FB) return;
  int mode = PFMath::ifloor(lathe + 0.5f);
  mode = mode < 0 ? 0 : mode > 3 ? 3 : mode;
  int p = PFMath::ifloor(pitch * 512.0f);
  pq = p < 0 ? 0 : p > 2048 ? 2048 : p;
  int lq = PFMath::ifloor((loudness + 1.0f) * 16.0f + 0.5f);
  lq = lq < 0 ? 0 : lq > 32 ? 32 : lq;
  int wq = PFMath::ifloor(wear * 64.0f + 0.5f);
  wq = wq < 0 ? 0 : wq > 64 ? 64 : wq;
  if (mode != curMode) {
    curMode = mode;
    curWq = wq;
    buildProfile();
    buildPalette();
  } else if (wq != curWq) {
    curWq = wq;
    buildProfile();
  }
  if (lq != curLq) {
    curLq = lq;
    buildMaster();
  }

  uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  if (us > 250000u) us = 250000u;
  acc += us * (mode == 3 ? 738u : 503u);
  sc += acc >> 16;
  acc &= 0xffffu;
  cS1 += us * 116u;
  cS2 += us * 81u;
  fill();
}

// where the last hit of a mask of sixteenths stands before pb, Q8 LED, or -1
inline int since(uint32_t mask, int i16, int pb, int BL) {
  if (!mask) return -1;
  const uint32_t m = mask & ((2u << i16) - 1u);
  if (m) return pb - (((31 - __builtin_clz(m)) * BL) >> 4);
  return pb + BL - (((31 - __builtin_clz(mask)) * BL) >> 4);
}

// the two channels of the music at groove place s in section j, Q12
inline void music(uint32_t s, int j) {
  const int t = STRK[j];
  const int BL = TBL[t];
  const int rel = (int32_t)(s - (uint32_t)SS0[j]);
  // the bar from a reciprocal, never more than one short
  int nb = ((rel >> 8) * TRB[t]) >> 16;
  int pb = rel - nb * BL;
  if (pb >= BL) {
    nb++;
    pb -= BL;
  }
  const int i16 = (pb << 4) / BL;
  int L = 0, R = 0;
  const int ka = SKA[j];
  if (ka) {
    const int d = since(SKM[j], i16, pb, BL);
    if (d >= 0 && d < 16384) {
      const int v = (ka * KICK[d >> 6]) >> 12;
      L += v;
      R += v;
    }
  }
  const int sa = SSA[j];
  if (sa) {
    const int d = since(SSM[j], i16, pb, BL);
    if (d >= 0 && d < 8192) {
      const int v = (sa * ((SNR[d >> 6] * noise2(s)) >> 7)) >> 12;
      L += v;
      R += v;
    }
  }
  const int ha = SHA[j];
  const uint32_t hm = SHM[j];
  if (ha && hm) {
    const uint32_t m = hm & ((2u << i16) - 1u);
    int h, d;
    if (m) {
      h = 31 - __builtin_clz(m);
      d = pb - ((h * BL) >> 4);
    } else {
      h = 31 - __builtin_clz(hm);
      d = pb + BL - ((h * BL) >> 4);
    }
    if (d >= 0 && d < 8192) {
      const int v = (ha * HAT[d >> 6]) >> 12;
      // hats go left and right in turn
      if ((h >> 1) & 1) {
        L += v >> 1;
        R += v;
      } else {
        L += v;
        R += v >> 1;
      }
    }
  }
  const int ba = SBA[j];
  if (ba) {
    const int F = TBF[t * 4 + (nb & 3)];
    const int ph = ((pb >> 8) * F + (((pb & 255) * F) >> 8)) & 65535;
    const int v = (ba * SIN[ph >> 6]) >> 14;
    L += v;
    R += v;
  }
  const int pa = SPA[j];
  if (pa) {
    const int F1 = TPF1[t], F2 = TPF2[t];
    const int r8 = rel >> 8, rf = rel & 255;
    const int p1 = (pa * SIN[((r8 * F1 + ((rf * F1) >> 8)) & 65535) >> 6]) >> 14;
    const int p2 = (pa * SIN[((r8 * F2 + ((rf * F2) >> 8)) & 65535) >> 6]) >> 14;
    L += p1 + (p2 >> 2);
    R += (p1 >> 2) + p2;
  }
  const int la = SLA[j];
  if (la) {
    const int e8 = i16 >> 1;
    const int F = TLF[t * 8 + e8];
    const int pn = pb - ((e8 * BL) >> 3);
    const int ph = ((pn >> 8) * F + (((pn & 255) * F) >> 8)) & 65535;
    const int e = pn >> 8;
    const int v = (la * ((SIN[ph >> 6] * LENV[e > 63 ? 63 : e]) >> 8)) >> 14;
    L += v;
    R += v >> 1;
  }
  mL = L;
  mR = R;
}

// the music at groove place s, mastered: how far each wall swings, Q8 LED
inline void swing(uint32_t s) {
  const int slot = (int)((s >> 13) & (NB - 1));
  const int lv = BLV[slot];
  if (!lv) {
    dL = 0;
    dR = 0;
    return;
  }
  music(s, BSEC[slot]);
  const int c = CMP[lv];
  int iL = (((mL * c) >> 8) * drv) >> 14;
  int iR = (((mR * c) >> 8) * drv) >> 14;
  iL = iL < -1024 ? -1024 : iL > 1024 ? 1024 : iL;
  iR = iR < -1024 ? -1024 : iR > 1024 ? 1024 : iR;
  dL = SOFT[iL + 1024];
  dR = SOFT[iR + 1024];
}

// the place of groove s on the panel through the spacing table: y in Q8, or a large negative past the table
inline int32_t yOf(uint32_t s, int x, uint32_t bc) {
  const uint32_t jb = (bc - (s >> 13)) & 0x7ffffu;
  if (jb > (uint32_t)JMAX) return -(1 << 20);
  return YC - ((G[jb] - ((int32_t)(s & 8191) * P[jb] >> 13)) >> 4) + ARC[x < 0 ? 0 : x > 63 ? 63 : x];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!FB || curMode < 0) {
    PFCanvas::present();
    return;
  }
  const int mode = curMode, wq = curWq;
  const uint32_t bc = sc >> 13;

  // the lathe's spacing a block: the base pitch, this turn's loudness and the next turn's in, wider between songs
  int base = 1408 + pq;
  int xs = 192, gx = 1536;
  if (mode == 3) {
    base = (base * 410) >> 8;
    xs = 260;
    gx = 2304;
  }
  for (int j = -16; j <= JMAX; j++) E[j + 16] = ENV[BLV[(bc - (uint32_t)j) & (NB - 1)]];
  for (int j = 0; j <= JMAX; j++) {
    const int slot = (int)((bc - (uint32_t)j) & (NB - 1));
    P[j] = base + (((E[j + 16] + E[j]) * xs) >> 8) + (BGAP[slot] ? gx : 0);
  }
  G[0] = ((int32_t)(sc & 8191) * P[0]) >> 13;
  for (int j = 1; j <= JMAX; j++) G[j] = G[j - 1] + P[j];

  // the land's sheen, drifting
  const int cy = 64 * 256 + ((SIN[cS1 >> 22] * 60) >> 6);
  const int cx = 32 * 256 + ((SIN[cS2 >> 22] * 40) >> 6);
  for (int y = 0; y < FRAME_H; y++) {
    int d = (y * 256 + 128 - cy) >> 8;
    d = d < 0 ? -d : d;
    const int t = d > 90 ? 0 : 90 - d;
    SHY[y] = (t * t) >> 5;
  }
  for (int x = 0; x < FRAME_W; x++) {
    int d = (x * 256 + 128 - cx) >> 8;
    d = d < 0 ? -d : d;
    const int t = d > 64 ? 0 : 64 - d;
    SHX[x] = 128 + ((t * t) >> 5);
  }

  // dust and scratches first, into an overlay the columns take the brighter of
  if (wq > 0) {
    memset(FB, 0, FRAME_W * FRAME_H);
    const int thr = wq * 1024;
    // dust riding on the disc: 2 by 2 LED specks
    for (int d = 0; d < ND; d++) {
      if (DTH[d] >= thr) continue;
      const uint32_t s = (uint32_t)DS[d];
      const int32_t o = (int32_t)(sc - s);
      if (o < 0 || o > JMAX * BQ) continue;
      const int xq = XC * 256 - (o & (LQ - 1));
      if (xq < -256 || xq >= FRAME_W * 256 + 256) continue;
      const int xi = xq >> 8;
      const int32_t y0 = yOf(s, xi, bc);
      const int32_t y1 = yOf(s - (uint32_t)LQ, xi, bc);
      if (y1 < -(1 << 19)) continue;
      const int32_t yq = y0 + (((y1 - y0) * DF[d]) >> 8);
      if (yq < -512 || yq >= FRAME_H * 256 + 512) continue;
      const int br = DBR[d];
      const int ax = xq - 256, ay = yq - 256;
      const int fx = ax & 255, fy = ay & 255;
      const int ix = ax >> 8, iy = ay >> 8;
      for (int v = 0; v < 3; v++) {
        const int py = iy + v;
        if (py < 0 || py >= FRAME_H) continue;
        const int wy = v == 0 ? 256 - fy : v == 1 ? 256 : fy;
        for (int u = 0; u < 3; u++) {
          const int px = ix + u;
          if (px < 0 || px >= FRAME_W) continue;
          const int wx = u == 0 ? 256 - fx : u == 1 ? 256 : fx;
          const int val = (br * ((wx * wy) >> 8)) >> 8;
          const int pi = py * FRAME_W + px;
          if (val > FB[pi]) FB[pi] = (uint8_t)val;
        }
      }
    }
    // scratches: straight streaks 2 LED wide across several turns
    const int cthr = wq > 12 ? (wq - 12) * 630 : 0;
    for (int c = 0; c < NS * 2; c++) {
      if (CTH[c] >= cthr) continue;
      const uint32_t s0 = (uint32_t)CS[c];
      const int32_t o = (int32_t)(sc - s0);
      const int nr = CNR[c], dxr = CDX[c];
      if (o < 0 || o + nr * LQ > JMAX * BQ) continue;
      const int x0 = XC * 256 - (o & (LQ - 1));
      const int x1 = x0 + nr * dxr * 256;
      const int xa = x0 < x1 ? x0 : x1, xb = x0 < x1 ? x1 : x0;
      if (xb < -512 || xa >= FRAME_W * 256 + 512) continue;
      const uint32_t s1 = s0 - (uint32_t)(nr * LQ) + (uint32_t)(nr * dxr * 256);
      const int32_t y0 = yOf(s0, x0 >> 8, bc);
      const int32_t y1 = yOf(s1, x1 >> 8, bc);
      const int ddx = x1 - x0, ddy = y1 - y0;
      const int adx = (ddx < 0 ? -ddx : ddx) >> 4, ady = (ddy < 0 ? -ddy : ddy) >> 4;
      const int len = isqrt((ddx >> 4) * (ddx >> 4) + (ddy >> 4) * (ddy >> 4));
      if (len == 0) continue;
      const int cosq = (adx * 256) / len;
      const int reach = ((ady * 16) / adx) * 16 + 512;
      int c0 = xa >> 8, c1 = xb >> 8;
      if (c0 < 0) c0 = 0;
      if (c1 > FRAME_W - 1) c1 = FRAME_W - 1;
      for (int px = c0; px <= c1; px++) {
        const int yl = y0 + ((ddy >> 4) * ((px * 256 + 128 - x0) >> 4)) / (nr * dxr);
        int r0 = (yl - reach) >> 8, r1 = (yl + reach) >> 8;
        if (r0 < 0) r0 = 0;
        if (r1 > FRAME_H - 1) r1 = FRAME_H - 1;
        for (int py = r0; py <= r1; py++) {
          int dist = py * 256 + 128 - yl;
          dist = ((dist < 0 ? -dist : dist) * cosq) >> 8;
          if (dist >= 320) continue;
          const int val = dist <= 154 ? 190 : (190 * (320 - dist)) / 166;
          const int pi = py * FRAME_W + px;
          if (val > FB[pi]) FB[pi] = (uint8_t)val;
        }
      }
    }
  }

  const int w0 = mode == 3 ? 2048 : mode == 2 ? 1408 : 1280;
  const int hw = w0 >> 1;
  const int fuzz = (mode == 3 ? 90 : 0) + (wq > 8 ? (wq - 8) * 3 : 0);
  const bool ov = wq > 0;

  // the music at the even columns and one past the edge, a little beyond the turns the columns draw
  for (int c2 = 0; c2 <= 32; c2++) {
    const int x = c2 * 2;
    uint32_t s = sc - (uint32_t)((XC - x) * 256);
    int n = 0;
    for (int k = 0; k < 40; k++, s -= (uint32_t)LQ) {
      const uint32_t jb = (bc - (s >> 13)) & 0x7ffffu;
      if (jb > (uint32_t)JMAX) break;
      const int32_t yc = YC - ((G[jb] - (((int32_t)(s & 8191) * P[jb]) >> 13)) >> 4) + ARC[x > 63 ? 63 : x];
      if (yc < -6144) break;
      swing(s);
      DLA[c2 * 40 + k] = (int16_t)dL;
      DRA[c2 * 40 + k] = (int16_t)dR;
      n = k + 1;
    }
    NK[c2] = n;
  }

  // column by column, newest turn at the bottom: land up to each groove, then the groove
  for (int x = 0; x < FRAME_W; x++) {
    const int shx = SHX[x];
    int yCur = FRAME_H - 1;
    uint32_t s = sc - (uint32_t)((XC - x) * 256);
    for (int k = 0; k < 40; k++, s -= (uint32_t)LQ) {
      const uint32_t jb = (bc - (s >> 13)) & 0x7ffffu;
      if (jb > (uint32_t)JMAX) break;
      const int32_t yc = YC - ((G[jb] - (((int32_t)(s & 8191) * P[jb]) >> 13)) >> 4) + ARC[x];
      if (yc < -4096) break;
      if (yc > 36352) continue;
      const int a2 = x >> 1;
      if (!(x & 1) && k < NK[a2]) {
        dL = DLA[a2 * 40 + k];
        dR = DRA[a2 * 40 + k];
      } else if ((x & 1) && k < NK[a2] && k < NK[a2 + 1]) {
        dL = (DLA[a2 * 40 + k] + DLA[a2 * 40 + 40 + k]) >> 1;
        dR = (DRA[a2 * 40 + k] + DRA[a2 * 40 + 40 + k]) >> 1;
      } else {
        swing(s);
      }
      int yT, yB;
      if (mode == 0) {
        const int m = (dL + dR) >> 1;
        yT = yc - hw + m;
        yB = yT + w0;
      } else if (mode == 1) {
        // the upper wall carries the left channel, the lower wall the right
        yT = yc - hw + dL;
        yB = yc + hw + dR;
        if (yB - yT < 640) {
          const int mid = (yT + yB) >> 1;
          yT = mid - 320;
          yB = mid + 320;
        }
      } else if (mode == 2) {
        // the cutter moves up and down: deeper is wider
        const int m = (dL + dR) >> 1;
        int d = m > 0 ? (m * 3) >> 2 : (m * 3) >> 3;
        if (d < -(w0 - 640) >> 1) d = -(w0 - 640) >> 1;
        yT = yc - hw - d;
        yB = yc + hw + d;
      } else {
        const int m = (((dL + dR) >> 1) * 346) >> 8;
        yT = yc - hw + m;
        yB = yT + w0;
      }
      if (fuzz) {
        noise1(s);
        yT += (nzT * fuzz) >> 7;
        yB += (nzB * fuzz) >> 7;
        if (yB - yT < 512) yB = yT + 512;
      }
      int p0 = yT >> 8, p1 = (yB - 1) >> 8;
      if (p0 < 0) p0 = 0;
      if (p1 > yCur) p1 = yCur;
      if (p1 < -1) p1 = -1;
      // the land below this groove
      for (int y = yCur; y > p1; y--) {
        int v = 12 + ((SHY[y] * shx) >> 11);
        if (ov && FB[y * FRAME_W + x] > v) v = FB[y * FRAME_W + x];
        PFCanvas::setPixel(x, y, PAL[v * 3], PAL[v * 3 + 1], PAL[v * 3 + 2]);
      }
      // the trough: four samples a LED of the cross-section at their distance from the edges
      for (int py = p1; py >= p0; py--) {
        const int top = py * 256;
        const int pB = top - yT, qB = yB - top;
        int v;
        if (pB >= 0 && qB >= 256 && pB + 224 < qB - 224) {
          const int i = (pB + 32) >> 3;
          v = UP4[i > 255 ? 255 : i] >> 2;
        } else if (pB >= 0 && qB >= 256 && pB + 32 >= qB - 32) {
          const int i = (qB - 224) >> 3;
          v = LO4[i > 255 ? 255 : i] >> 2;
        } else {
          const int land = 12 + ((SHY[py] * shx) >> 11);
          int a = 0;
          for (int o = 32; o < 256; o += 64) {
            const int Y = top + o;
            if (Y < yT || Y >= yB) {
              a += land;
            } else {
              const int pp = Y - yT, q = yB - Y;
              a += pp < q ? UP[pp >> 3 > 255 ? 255 : pp >> 3] : LO[q >> 3 > 255 ? 255 : q >> 3];
            }
          }
          v = a >> 2;
        }
        if (ov && FB[py * FRAME_W + x] > v) v = FB[py * FRAME_W + x];
        PFCanvas::setPixel(x, py, PAL[v * 3], PAL[v * 3 + 1], PAL[v * 3 + 2]);
      }
      if (p0 - 1 < yCur) yCur = p0 - 1;
    }
    // the land above the last groove
    for (int y = yCur; y >= 0; y--) {
      int v = 12 + ((SHY[y] * shx) >> 11);
      if (ov && FB[y * FRAME_W + x] > v) v = FB[y * FRAME_W + x];
      PFCanvas::setPixel(x, y, PAL[v * 3], PAL[v * 3 + 1], PAL[v * 3 + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace RecordGroove
