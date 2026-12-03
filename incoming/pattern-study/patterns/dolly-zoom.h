// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dolly Zoom
// Author:  patternflow-lab
// Lineage: the dolly zoom, the camera move Irmin Roberts made for Alfred Hitchcock's Vertigo (1958, year from memory); the endless hall, the ray walk through it and the drawing original, pattern round 337
// Twin:    incoming/pattern-study/patterns/dolly-zoom.js (the JavaScript is the source of truth)
//
// The device's copy of Dolly Zoom, in the form Pattern Lab's C++ export
// writes. Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() builds a 1024-step sine from an integer polynomial, 2^x in
// Q16, the fog, the wash and the pool curves. Each frame works out, for each
// of the 128 rows, its depth on the floor or the ceiling, where it meets the
// undersides (seven divisions a row), and every floor and ceiling fogged to
// that depth; then for each of the 64 columns it walks one ray through the
// 16-cell-wide map of the hall until it meets a pillar or a wall (about 30 to
// 120 steps of two adds and a compare). A LED on the floor or the ceiling
// then costs two multiplies for its place, a read of its bay, a colour from
// its row's table and six multiplies for the light and the bay's cast; the
// floor's four light reads, blended with three multiplies, are made on even
// rows and held for the odd one. No libm call runs after setup(), nothing is
// allocated, and the statics come to about 31 KB. The clocks are 32-bit
// integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DollyZoom {
const char* NAME = "Dolly Zoom";
const char* const KNOB_LABELS[4] = {"Vertigo", "Colonnade", "Drift", "Tilt"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NZ = 128;                 // rows of the hall kept, a ring
constexpr int EYE = 384;                // eye height, Q8 cells (1.5)
static const int CEILS[4] = {1664, 1280, 1024, 1408};  // ceiling by layout
static const int HPART[3] = {947, 666, 870};           // undersides: architrave, arcade, door head
constexpr int PTOP = 927;               // the frame's lintel top
constexpr int PLOW = 845;               // and its underside
constexpr int POST = 307;               // frame posts at x = +-1.2 cells
constexpr int POSTW = 41;               // half a post
constexpr int K = 11;                   // LEDs a cell at the subject
constexpr int D0 = 1203;                // middle distance to the subject, Q8 cells
constexpr int SPAN = 448;               // half the swing at full Vertigo, Q8 octaves
constexpr int CEN = 115;                // how far its middle wanders, Q8 octaves
constexpr int32_t MAXT = 229376;        // fog wall, Q12 cells (56)
constexpr int32_t INF = 1 << 30;
constexpr int32_t BIG = 1 << 18;
constexpr int32_t SPEED = 15;           // Q24 cells a microsecond
constexpr int PROW = 1, OPENL = 2, OPENR = 4, SKY = 8, MID = 16;
static const int SPACING[4] = {2, 3, 3, 4};
static const int STEP[4] = {1, 2, 3, 2};  // how far a floor, ceiling or light moves on from the last
static const int OPC[4] = {0, 1, 3, 16};  // chance in 16 a row starts an opening, by the segment's mood
static const int SKC[4] = {1, 1, 3, 2};   // chance in 32 a row starts a skylight
static const uint8_t PLACES[4][6] = {{3, 12}, {5, 10, 2, 13}, {5, 10, 3, 12, 1, 14}, {5, 10}};
static const int NPLACES[4] = {2, 4, 6, 2};
static const uint8_t MIDS[4] = {4, 11, 2, 13};
static const int OPEN_LIGHT[8] = {255, 236, 190, 140, 96, 60, 34, 16};
constexpr int NFOG = 224;

// colours
static const int FOG0[3] = {84, 92, 150};
// floors, two tiles each, and how much light they give back: slate, pale stone, dark polished, terracotta
static const int FLOORS[4][6] = {{64, 68, 116, 34, 38, 80}, {138, 128, 150, 104, 96, 124}, {44, 52, 84, 30, 36, 64}, {134, 80, 62, 98, 58, 50}};
static const int FGAIN[4] = {256, 120, 300, 210};
// ceilings, field, beam and rib: dark coffers, pale plaster, coffers open to the sky over the aisle, low timber
static const int CEILT[4][9] = {{36, 40, 84, 96, 82, 112, 60, 58, 98}, {104, 100, 136, 136, 126, 152, 90, 86, 120}, {28, 32, 70, 88, 76, 104, 52, 50, 90}, {46, 34, 50, 100, 66, 58, 66, 48, 56}};
static const int CGAIN[4] = {96, 120, 96, 70};
// lights: amber, rose, cold dawn, lilac; the sky through an opening in each; the face each lights
static const int LCOL[4][3] = {{220, 128, 50}, {226, 92, 104}, {110, 150, 226}, {196, 150, 214}};
static const int SKYL[16] = {206, 148, 112, 0, 204, 132, 156, 0, 140, 160, 214, 0, 196, 164, 214, 0};
static const int FLIT[4][3] = {{170, 108, 66}, {170, 86, 96}, {104, 124, 176}, {150, 124, 176}};
static const int PALP[12] = {0, 0, 0, 30, 26, 24, -14, -10, -8, 18, -4, -16};  // the pillars take a little of the floor's stone
static const int F_FRONT[3] = {128, 110, 152}, F_SHADE[3] = {30, 38, 86};
static const int LAMP[3] = {96, 58, 22};
static const int SOFF[3] = {50, 50, 94};
static const int OUT_HI[3] = {228, 118, 124};
static const int FRAME[3] = {255, 216, 152};
static const int TINT[3] = {255, 176, 104};

// which of a bay's floors and ceilings a map column takes: left, nave or right (filled in setup)
int8_t FMSH[32], CTSH[32];
// how a floor is laid: half-cell checker, whole-cell checker, stripes down the hall, wide stripes
static const int32_t LMB[4] = {-1, -1, 0, 0}, LBIT[4] = {32768, 65536, 32768, 65536};

// knobs, opening where the Lab opens them
float vertigo = 0.0f;
float colonnade = 2.0f;
float drift = 0.0f;
float tilt = 0.06f;

int16_t SIN[1024];
int32_t EXP2[256];
int16_t FOGT[NFOG + 1];
int16_t GW[105];
int16_t POOL[513];

int layout = -1;
int32_t cell = 68, frac = 0, gen = 4;
int cnt = 0, seg = 0, sp_ = 3, kk = 0, mood = 0, sgs = 0, oL = 0, oR = 0, sk = 0;
int8_t bt[6];
uint8_t rowF[NZ];
uint16_t rowS[NZ];       // each row's bay: floors (nave, left, right), ceilings (nave, sides), light, floor laying
uint32_t rowR[NZ];
int8_t BT[NZ * 8];       // each bay's own cast over its floor and its ceiling
uint8_t MAP[NZ * 16], LIT[NZ * 32];  // the map keeps each cell's ceiling in its top four bits; light rows carry a copy of each edge cell
uint8_t CTS[16];
uint8_t CL8[1024];  // 0..255 from -256..767: every colour sum here lands inside
uint32_t c1 = 0x9dba3240u, c2 = 0xb2bceb60u, c3 = 0x2b499220u, c4 = 0x381a35e0u, c5 = 0x1f000000u, c6 = 0x9a000000u, c7 = 0x6b000000u, c8 = 0x05000000u, c9 = 0x44000000u, c10 = 0xbb152660u, c11 = 0x33ee1860u;
int32_t fogk = 256;
int FOG[3], WL[16];
int a8 = 128, drift8 = 0, hor16 = 1024;
int32_t Zr[H], ZA[H * 3], ZT[H], ZL[H];
int16_t KG[H * 4], FW[H];
uint8_t SKR[H * 16];  // per row: the sky through the ceiling in each light
uint8_t PR[H];  // per row: whether the pool round the subject's feet can reach it  // per row: the light each floor or ceiling gives back, fogged; the sky's fog; what the fog leaves
int16_t RC[H * 36];               // per row: four floors' two tiles, or four ceilings' field, beam and rib, fogged

inline int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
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

inline int fogAt(int32_t t) {
  const int32_t i = ((t >> 10) * fogk) >> 8;
  return FOGT[i > NFOG ? NFOG : i];
}

inline void addLit(int i, int v) {
  const int s = LIT[i] + v;
  LIT[i] = (uint8_t)(s > 255 ? 255 : s);
}

// cells, light and ceiling of one row for the current layout
void buildRow(int slot) {
  const int fl = rowF[slot];
  const uint32_t r1 = rowR[slot];
  const int L = layout, b = slot * 16, lb = slot * 32 + 1;
  for (int m = 0; m < 16; m++) {
    MAP[b + m] = 0;
    LIT[lb + m] = 0;
    CTS[m] = (fl & PROW) ? 1 : 0;
  }
  const uint8_t* pl = PLACES[L];
  CTS[pl[0]] |= 2;
  CTS[pl[1]] |= 2;
  MAP[b] = (fl & OPENL) ? 5 : 2;
  MAP[b + 15] = (fl & OPENR) ? 5 : 2;
  const int lamp = L == 2 ? (int)((r1 >> 18) & 7) : (int)((r1 >> 18) & 15);
  if (fl & PROW) {
    for (int k = 0; k < NPLACES[L]; k++) {
      if (L != 3 && ((r1 >> (k * 3)) & 7) == 0) continue;
      const int m = pl[k];
      MAP[b + m] = lamp == k ? 9 : 1;
      if (lamp == k) {
        addLit(lb + m - 1, 150);
        addLit(lb + m + 1, 150);
      }
    }
    if (L == 3)
      for (int m = 1; m < 5; m++) MAP[b + m] = MAP[b + 15 - m] = 2;
  } else if (L == 3) {
    MAP[b + 5] = MAP[b + 10] = 4;
    // the bays glow
    for (int m = 1; m < 5; m++) {
      addLit(lb + m, 70 + m * 16);
      addLit(lb + 15 - m, 70 + m * 16);
    }
  } else if (L == 2 && (fl & MID)) {
    for (int k = 0; k < 4; k++)
      if (((r1 >> (k * 3)) & 7) != 0) MAP[b + MIDS[k]] = 1;
  } else if (L == 1) {
    MAP[b + 5] = MAP[b + 10] = 3;
  }
  // light through the openings in the outer walls; in the arcade it stays in its bay
  for (int m = 0; m < 8; m++) {
    const int v = (L == 3 && m > 5) ? OPEN_LIGHT[m] >> 2 : OPEN_LIGHT[m];
    if (fl & OPENL) addLit(lb + m, v);
    if (fl & OPENR) addLit(lb + 15 - m, v);
  }
  if ((fl & SKY) || ((rowS[slot] >> 2) & 3) == 2) {
    for (int m = 6; m < 10; m++) {
      CTS[m] |= 4;
      addLit(lb + m, 150);
    }
    addLit(lb + 5, 80);
    addLit(lb + 10, 80);
  }
  for (int m = 0; m < 16; m++) MAP[b + m] |= CTS[m] << 4;
  LIT[lb - 1] = LIT[lb];
  LIT[lb + 16] = LIT[lb + 15];
}

// one new row of the hall from two random draws, and a third at each new bay: the JavaScript's Math.random() calls, in order
void genRow() {
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  int fl = 0;
  if (cnt <= 0) {
    fl |= PROW;
    seg--;
    if (seg <= 0) {
      sp_ = SPACING[r2 >> 30];
      seg = 2 + (int)((r2 >> 26) & 3);
      mood = (int)((r2 >> 23) & 3);
      // the light, stepped on from the last segment's
      sgs = (sgs & ~48) | ((((sgs >> 4) & 3) + STEP[(r1 >> 26) & 3]) & 3) << 4;
    }
    // and each bay's floors (nave, left, right) and ceilings (nave, sides), each stepped on from the last bay's
    int sg = sgs;
    sg = (sg & ~3) | (((sg & 3) + STEP[(r1 >> 22) & 3]) & 3);
    sg = (sg & ~12) | ((((sg >> 2) & 3) + STEP[(r1 >> 24) & 3]) & 3) << 2;
    sg = (sg & ~192) | ((((sg >> 6) & 3) + STEP[(r1 >> 28) & 3]) & 3) << 6;
    sg = (sg & ~768) | ((((sg >> 8) & 3) + STEP[r1 >> 30]) & 3) << 8;
    sg = (sg & ~3072) | ((((sg >> 10) & 3) + STEP[(r2 >> 5) & 3]) & 3) << 10;
    // and a cast of its own, lighter or darker, warmer or cooler
    const uint32_t r3 = esp_random();
    for (int i = 0; i < 2; i++) {
      const uint32_t q = r3 >> (i * 13);
      const int v = (int)((q & 31) << 1) - 24;
      const int hr = ((int)((q >> 5) & 15) - 8) * 5, hb = ((int)((q >> 9) & 15) - 8) * 5;
      bt[i * 3] = (int8_t)(v + hr);
      bt[i * 3 + 1] = (int8_t)(v + ((hr + hb) >> 2));
      bt[i * 3 + 2] = (int8_t)(v + hb);
    }
    // and how its floor is laid
    sgs = (sg & 4095) | (int)((r3 >> 26) & 3) << 12;
    cnt = sp_;
    kk = 0;
  } else if (++kk == (sp_ >> 1)) {
    fl |= MID;
  }
  cnt--;
  if (oL == 0 && (int)(r2 & 15) < OPC[mood]) oL = 2 + (int)((r2 >> 4) & 1);
  if (oL > 0) {
    fl |= OPENL;
    oL--;
  }
  if (oR == 0 && (int)((r2 >> 8) & 15) < OPC[mood]) oR = 2 + (int)((r2 >> 12) & 1);
  if (oR > 0) {
    fl |= OPENR;
    oR--;
  }
  if (sk == 0 && (int)((r2 >> 16) & 31) < SKC[mood]) sk = 2 + (int)((r2 >> 21) & 1);
  if (sk > 0) {
    fl |= SKY;
    sk--;
  }
  const int slot = gen & (NZ - 1);
  rowF[slot] = (uint8_t)fl;
  rowS[slot] = (uint16_t)sgs;
  rowR[slot] = r1;
  for (int i = 0; i < 6; i++) BT[slot * 8 + i] = bt[i];
  buildRow(slot);
  gen++;
}

inline int lightAt(int32_t wx, int32_t wz) {
  const int32_t sx = wx - 32768, sz = wz - 32768;
  const int i0 = ((sx >> 16) + 9) & 31, i1 = (i0 + 1) & 31;
  const int32_t iz = sz >> 16;
  const int fx = (sx >> 8) & 255, fz = (sz >> 8) & 255;
  const int r0 = ((cell + iz) & (NZ - 1)) << 5, r1 = ((cell + iz + 1) & (NZ - 1)) << 5;
  const int a = LIT[r0 + i0], b = LIT[r0 + i1], c = LIT[r1 + i0], d = LIT[r1 + i1];
  const int top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fz) >> 8);
}

void setup() {
  // sine in Q14 from an integer Taylor polynomial on the first quarter
  for (int i = 0; i <= 256; i++) {
    const int32_t x = (i * 25736) >> 8;
    const int32_t x2 = (x * x) >> 14;
    int32_t t = x, s = x;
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
  int64_t e = 65536;
  for (int i = 0; i < 256; i++) {
    EXP2[i] = (int32_t)e;
    e = (e * 1051419 + 524288) >> 20;
  }
  for (int i = 0; i <= NFOG; i++) {
    const int q = NFOG - i;
    FOGT[i] = (int16_t)(255 - (255 * q * q) / (NFOG * NFOG));
  }
  for (int i = 0; i <= 104; i++) GW[i] = (int16_t)(255 - (i * i * 195) / 10816);
  for (int i = 0; i <= 512; i++) {
    const int q = 64 - i;
    POOL[i] = (int16_t)(q > 0 ? (120 * q * q) / 4096 : 0);
  }
  for (int i = 0; i < 1024; i++) CL8[i] = (uint8_t)(i < 256 ? 0 : i > 511 ? 255 : i - 256);
  for (int i = 0; i < 32; i++) {
    const int x = i < 27 ? i : i - 32;
    FMSH[i] = (int8_t)(x < 5 ? 6 : x > 10 ? 8 : 0);
    CTSH[i] = (int8_t)((x < 5 || x > 10) ? 10 : 2);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &vertigo, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &colonnade, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &drift, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &tilt, -1.0f, 1.0f, 2.0f / 48.0f);
  const float vert = vertigo < -1.0f ? -1.0f : vertigo > 1.0f ? 1.0f : vertigo;
  int lay = PFMath::ifloor(colonnade + 0.5f);
  lay = lay < 1 ? 1 : lay > 4 ? 4 : lay;
  const float dr = drift < 0.0f ? 0.0f : drift > 1.0f ? 1.0f : drift;
  const float tl = tilt < -1.0f ? -1.0f : tilt > 1.0f ? 1.0f : tilt;
  a8 = PFMath::ifloor((vert + 1.0f) * 128.0f);
  drift8 = PFMath::ifloor(dr * 256.0f);
  hor16 = PFMath::ifloor((64.0f - tl * 44.0f) * 16.0f);
  if (lay - 1 != layout) {
    layout = lay - 1;
    for (int s = 0; s < NZ; s++) buildRow(s);
  }

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  c1 += us * 230u;
  c2 += us * 89u;
  c3 += us * 139u;
  c4 += us * 53u;
  c5 += us * 13u;
  c6 += us * 29u;
  c7 += us * 91u;
  c8 += us * 59u;
  c9 += us * 56u;
  c10 += us * 33u;
  c11 += us * 81u;
  frac += (int32_t)us * SPEED;
  while (frac >= 16777216) {
    frac -= 16777216;
    cell++;
  }
  while (gen <= cell + 60) genRow();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (layout < 0) {
    PFCanvas::present();
    return;
  }
  const int32_t B = cell;

  // the swing: distance to the subject in octaves about the middle, and the lens that follows it
  // its reach breathes over 53 s and its middle wanders over 130 s, so the same lens comes back among other surroundings
  const int32_t s14 = (SIN[c1 >> 22] * 11 + SIN[c2 >> 22] * 5) >> 4;
  const int32_t reach = 192 + ((64 * SIN[c11 >> 22]) >> 14);
  const int32_t e = (((((a8 * s14) >> 14) * SPAN) >> 8) * reach >> 8) + ((a8 * ((CEN * SIN[c10 >> 22]) >> 14)) >> 8);
  const int32_t sh = e >> 8;
  int32_t D8 = (D0 * EXP2[e & 255]) >> 16;
  D8 = sh >= 0 ? D8 << sh : D8 >> -sh;
  const int32_t f8 = K * D8;
  // the sway: the camera steps aside and turns to keep the subject in the middle
  const int32_t sd14 = (SIN[c3 >> 22] * 10 + SIN[c4 >> 22] * 6) >> 4;
  int32_t ox8 = (((drift8 * sd14) >> 14) * 320) >> 8;
  const int32_t lim = (D8 * 27) >> 6;
  ox8 = ox8 > lim ? lim : ox8 < -lim ? -lim : ox8;
  const int32_t dz8 = isqrt(D8 * D8 - ox8 * ox8);
  const int32_t sp = (-ox8 * 16384) / D8;
  const int32_t cp = (dz8 * 16384) / D8;
  const int32_t zr16 = frac >> 8;
  const int32_t cx16 = ox8 * 256;
  const int32_t cz16 = zr16 - dz8 * 256;
  const int32_t CEIL = CEILS[layout];
  // the camera's pitch wanders a little about where Tilt puts the horizon
  const int32_t hor16 = DollyZoom::hor16 + ((224 * ((SIN[c7 >> 22] * 10 + SIN[c8 >> 22] * 6) >> 4)) >> 14);
  // the dusk drifts: the haze goes round a circle of colours in 330 s, the warm light round its own in 77 s, and the haze thickens and thins
  const int32_t Cc = SIN[((c5 >> 22) + 256) & 1023], Sc = SIN[c5 >> 22];
  const int32_t Cw = SIN[((c9 >> 22) + 256) & 1023], Sw = SIN[c9 >> 22];
  FOG[0] = FOG0[0] + ((48 * Cc - 22 * Sc + 22 * Cw - 14 * Sw) >> 14);
  FOG[1] = FOG0[1] + ((-10 * Cc + 30 * Sc + 16 * Cw + 12 * Sw) >> 14);
  FOG[2] = FOG0[2] + ((-34 * Cc + 18 * Sc - 10 * Cw + 24 * Sw) >> 14);
  for (int i = 0; i < 4; i++) {
    WL[i * 4] = LCOL[i][0] + ((30 * Sw) >> 14);
    WL[i * 4 + 1] = LCOL[i][1] + ((-34 * Cw + 14 * Sw) >> 14);
    WL[i * 4 + 2] = LCOL[i][2] + ((40 * Cw - 24 * Sw) >> 14);
  }
  // and the dusk light over everything but the frame turns on both circles at once
  const int TT[3] = {(22 * Cc - 10 * Sc + 14 * Cw - 8 * Sw) >> 14, (-6 * Cc + 14 * Sc + 10 * Cw + 12 * Sw) >> 14, (-18 * Cc + 8 * Sc - 12 * Cw + 16 * Sw) >> 14};
  fogk = 256 + ((110 * SIN[c6 >> 22]) >> 14);
  // the rays' reach along the hall at the two edges, so a row the pool cannot touch skips it
  const int32_t kz0 = (((f8 * cp) >> 14) - ((-63 * 128 * sp) >> 14)) * 4096 / f8;
  const int32_t kz1 = (((f8 * cp) >> 14) - ((63 * 128 * sp) >> 14)) * 4096 / f8;
  const int32_t kzlo = kz0 < kz1 ? kz0 : kz1, kzhi = kz0 < kz1 ? kz1 : kz0, dzc = dz8 << 8;

  // each row: its depth on the floor or the ceiling, where it meets the undersides, and its colours
  for (int r = 0; r < H; r++) {
    const int32_t dy = r * 16 + 8 - hor16;
    int32_t z;
    if (dy > 0) {
      z = (f8 * EYE) / dy;
    } else if (dy < 0) {
      z = (f8 * (CEIL - EYE)) / -dy;
      for (int k = 0; k < 3; k++) ZA[k * H + r] = (f8 * (HPART[k] - EYE)) / -dy;
      ZT[r] = (f8 * (PTOP - EYE)) / -dy;
      ZL[r] = (f8 * (PLOW - EYE)) / -dy;
    } else {
      z = MAXT;
      for (int k = 0; k < 3; k++) ZA[k * H + r] = INF;
      ZT[r] = INF;
      ZL[r] = INF;
    }
    if (z > MAXT) z = MAXT;
    Zr[r] = z;
    const int fa = fogAt(z);
    for (int i = 0; i < 4; i++) KG[r * 4 + i] = (int16_t)(((256 - fa) * (dy > 0 ? FGAIN[i] : CGAIN[i])) >> 8);
    if (dy < 0)
      for (int i = 0; i < 16; i++) {
        const int c = i & 3, s = SKYL[i];
        SKR[r * 16 + i] = (uint8_t)(c == 3 ? 0 : s + (((FOG[c] - s) * (fa >> 1)) >> 8) + TT[c]);
      }
    PR[r] = (dy > 0 && (((z >> 4) * kzhi) >> 4) >= dzc - 130816 && (((z >> 4) * kzlo) >> 4) < dzc + 131072) ? 1 : 0;
    FW[r] = (int16_t)(256 - fa);
    // how many cells one LED spans here, across and along, and how much pattern survives it
    const int32_t hs = (z << 8) / f8;
    const int32_t ady = dy < 0 ? -dy : dy;
    const int32_t vs = ady > 0 ? (z * 16) / ady : INF;
    int32_t s = hs > vs ? hs : vs;
    if (s > 65536) s = 65536;
    int32_t w = (1024 - s) * 256 / 640;
    w = w < 0 ? 0 : w > 256 ? 256 : w;
    int32_t wb = (820 - s) * 256 / 410;
    wb = wb < 0 ? 0 : wb > 256 ? 256 : wb;
    int32_t wm = (410 - s) * 256 / 164;
    wm = wm < 0 ? 0 : wm > 256 ? 256 : wm;
    const int o = r * 36;
    for (int i = 0; i < 4; i++)
      for (int c = 0; c < 3; c++) {
        if (dy > 0) {
          const int* F = FLOORS[i];
          const int mid = (F[c] + F[3 + c]) >> 1;
          const int a = mid + (((F[c] - mid) * w) >> 8);
          const int b2 = mid + (((F[3 + c] - mid) * w) >> 8);
          RC[o + i * 6 + c] = (int16_t)(a + (((FOG[c] - a) * fa) >> 8) + TT[c]);
          RC[o + i * 6 + 3 + c] = (int16_t)(b2 + (((FOG[c] - b2) * fa) >> 8) + TT[c]);
        } else {
          const int* T = CEILT[i];
          const int f0 = T[c];
          const int bm = f0 + (((T[3 + c] - f0) * wb) >> 8);
          const int rb = f0 + (((T[6 + c] - f0) * wm) >> 8);
          RC[o + i * 9 + c] = (int16_t)(f0 + (((FOG[c] - f0) * fa) >> 8) + TT[c]);
          RC[o + i * 9 + 3 + c] = (int16_t)(bm + (((FOG[c] - bm) * fa) >> 8) + TT[c]);
          RC[o + i * 9 + 6 + c] = (int16_t)(rb + (((FOG[c] - rb) * fa) >> 8) + TT[c]);
        }
      }
  }

  int32_t runE[3], runX[3];
  int runH[3], runC[18];
  for (int col = 0; col < W; col++) {
    const int32_t u8 = (2 * col + 1 - W) * 128;
    const int32_t rx = ((f8 * sp) >> 14) + ((u8 * cp) >> 14);
    const int32_t rz = ((f8 * cp) >> 14) - ((u8 * sp) >> 14);
    const int32_t kx = (rx * 4096) / f8;
    const int32_t kz = (rz * 4096) / f8;

    // walk the ray through the cells
    const int32_t arx = rx < 0 ? -rx : rx, arz = rz < 0 ? -rz : rz;
    int32_t dX = arx > 0 ? (f8 * 4096) / arx : BIG;
    int32_t dZ = arz > 0 ? (f8 * 4096) / arz : BIG;
    if (dX > BIG) dX = BIG;
    if (dZ > BIG) dZ = BIG;
    const int stepX = rx < 0 ? -1 : 1, stepZ = rz < 0 ? -1 : 1;
    int32_t mapX = cx16 >> 16, mapZ = cz16 >> 16;
    const int32_t fx12 = (cx16 & 65535) >> 4, fz12 = (cz16 & 65535) >> 4;
    int32_t sideX = ((rx < 0 ? fx12 : 4096 - fx12) * dX) >> 12;
    int32_t sideZ = ((rz < 0 ? fz12 : 4096 - fz12) * dZ) >> 12;
    int32_t hitT = MAXT;
    int kind = 0, face = 0, lamp = 0, prevL = 0, hitS = 0, hitZ = 0;
    int nRun = 0;
    bool inRun = false;
    int curL = LIT[(((B + mapZ) & (NZ - 1)) << 5) + mapX + 9];
    for (;;) {
      int32_t t;
      bool zf;
      if (sideX < sideZ) {
        t = sideX;
        sideX += dX;
        mapX += stepX;
        zf = false;
      } else {
        t = sideZ;
        sideZ += dZ;
        mapZ += stepZ;
        zf = true;
      }
      if (t >= MAXT) break;
      const int mx = mapX + 8;
      if (mx < 0 || mx > 15) {
        if (inRun && nRun < 3) runX[nRun++] = t;
        inRun = false;
        hitT = t;
        kind = 1;
        hitS = rowS[(B + mapZ) & (NZ - 1)];
        break;
      }
      const int ci = (((B + mapZ) & (NZ - 1)) << 4) + mx;
      const int cl = MAP[ci];
      const int ty = cl & 7;
      const int fc = zf ? (stepZ > 0 ? 1 : 2) : (stepX > 0 ? 0 : 2);
      if (ty == 1 || ty == 2) {
        if (inRun && nRun < 3) runX[nRun++] = t;
        inRun = false;
        hitT = t;
        kind = 2;
        face = fc;
        lamp = cl & 8;
        hitZ = (B + mapZ) & (NZ - 1);
        hitS = rowS[hitZ];
        prevL = curL;
        break;
      }
      if (ty >= 3) {
        if (!inRun && nRun < 3) {
          inRun = true;
          runE[nRun] = t;
          runH[nRun] = ty - 3;
          const int lc = (rowS[(B + mapZ) & (NZ - 1)] >> 4) & 3;
          const int* base = fc == 0 ? FLIT[lc] : fc == 1 ? F_FRONT : F_SHADE;
          const int fa = fogAt(t);
          for (int c = 0; c < 3; c++) {
            const int v = base[c];
            const int x = v + (((FOG[c] - v) * fa) >> 8) + TT[c];
            runC[nRun * 6 + c] = x < 0 ? 0 : x;
            const int so = SOFF[c] + ((WL[lc * 4 + c] * curL) >> 9);
            const int y = so + (((FOG[c] - so) * fa) >> 8) + TT[c];
            runC[nRun * 6 + 3 + c] = y < 0 ? 0 : y;
          }
        }
      } else if (inRun) {
        if (nRun < 3) runX[nRun++] = t;
        inRun = false;
      }
      curL = LIT[(ci << 1) - mx + 1];
    }
    if (inRun && nRun < 3) runX[nRun++] = MAXT;

    // the colour of what the ray hit, before the warm wash from below
    int w0 = FOG[0], w1 = FOG[1], w2 = FOG[2], wf0 = 0, wf1 = 0, wf2 = 0;
    int32_t g = 0;
    if (kind > 0) g = (hitT << 8) / f8;
    if (kind == 2) {
      const int lc = (hitS >> 4) & 3, hitP = (hitS & 3) * 3;
      const int* base = face == 0 ? FLIT[lc] : face == 1 ? F_FRONT : F_SHADE;
      const int fa = fogAt(hitT);
      const int bw = hitZ * 8 + 3;
      int v0 = base[0] + PALP[hitP] + BT[bw], v1 = base[1] + PALP[hitP + 1] + BT[bw + 1], v2 = base[2] + PALP[hitP + 2] + BT[bw + 2];
      if (lamp) {
        v0 += LAMP[0];
        v1 += LAMP[1];
        v2 += LAMP[2];
      }
      w0 = v0 + (((FOG[0] - v0) * fa) >> 8);
      w1 = v1 + (((FOG[1] - v1) * fa) >> 8);
      w2 = v2 + (((FOG[2] - v2) * fa) >> 8);
      wf0 = (((WL[lc * 4] * (256 - fa)) >> 8) * prevL) >> 8;
      wf1 = (((WL[lc * 4 + 1] * (256 - fa)) >> 8) * prevL) >> 8;
      wf2 = (((WL[lc * 4 + 2] * (256 - fa)) >> 8) * prevL) >> 8;
    }
    // the dusk light over everything but the frame
    w0 += TT[0];
    w1 += TT[1];
    w2 += TT[2];
    w0 = w0 < 0 ? 0 : w0;
    w1 = w1 < 0 ? 0 : w1;
    w2 = w2 < 0 ? 0 : w2;

    // the subject: a flat frame across the aisle at the rig, two posts and a lintel
    int32_t pT = INF;
    bool pPost = false, pLin = false, pIn = false;
    if (kz > 0) {
      pT = (dz8 * 65536) / kz;
      const int32_t xp = ox8 + (dz8 * kx) / kz;
      const int32_t ax = xp < 0 ? -xp : xp;
      pPost = ax > POST - POSTW && ax < POST + POSTW;
      pLin = ax < POST + POSTW;
      pIn = ax <= POST - POSTW;
    }
    const int pfa = fogAt(pT > MAXT ? MAXT : pT) >> 1;
    const int fr0 = FRAME[0] + (((FOG[0] - FRAME[0]) * pfa) >> 8);
    const int fr1 = FRAME[1] + (((FOG[1] - FRAME[1]) * pfa) >> 8);
    const int fr2 = FRAME[2] + (((FOG[2] - FRAME[2]) * pfa) >> 8);

    int litR = -2, litL = 0;  // the floor's light is read on even rows and held for the odd row below
    for (int r = 0; r < H; r++) {
      const int32_t dy = r * 16 + 8 - hor16;
      const int32_t z = Zr[r];
      int R, G, Bc;
      bool tint = false;
      if (pLin && (dy > 0 ? (pPost && z >= pT) : (ZT[r] >= pT && (pPost || ZL[r] < pT)))) {
        R = fr0;
        G = fr1;
        Bc = fr2;
      } else {
        if (pIn && (dy > 0 ? z >= pT : ZL[r] >= pT)) tint = true;
        int run = -1;
        if (dy <= 0) {
          for (int i = 0; i < nRun; i++) {
            if (z >= runE[i] && ZA[runH[i] * H + r] <= runX[i]) {
              run = i;
              break;
            }
          }
        }
        if (run >= 0) {
          const int o = run * 6 + (ZA[runH[run] * H + r] <= runE[run] ? 0 : 3);
          R = runC[o];
          G = runC[o + 1];
          Bc = runC[o + 2];
        } else if (z < hitT) {
          // floor or ceiling
          const int32_t z8 = z >> 4;
          const int32_t wx = cx16 + ((z8 * kx) >> 4);
          const int32_t wz = cz16 + ((z8 * kz) >> 4);
          const int zi = ((B + (wz >> 16)) & (NZ - 1)) << 4;
          const int sg = rowS[zi >> 4], lc = (sg >> 2) & 12;
          const int zx = (wx >> 16) + 8;
          int L, k = -1, kg;
          if (dy > 0) {
            const int fm = (sg >> FMSH[zx & 31]) & 3;
            if ((r & 1) != 0 && litR == r - 1) {
              L = litL;
            } else {
              L = lightAt(wx, wz);
              if (PR[r]) {
                const int32_t dx = wx >> 8, dd = (wz - zr16) >> 8;
                if (dx > -512 && dx < 512 && dd > -512 && dd < 512) {
                  L += POOL[(dx * dx + dd * dd) >> 12];
                  if (L > 255) L = 255;
                }
              }
              litL = L;
              litR = r;
            }
            const int lay = sg >> 12;
            k = r * 36 + fm * 6 + (((wx ^ (wz & LMB[lay])) & LBIT[lay]) != 0 ? 0 : 3);
            kg = KG[r * 4 + fm];
          } else {
            // the ceiling takes the light bounced from the floor below each cell; its ribs hide the steps
            const int ty = (sg >> CTSH[zx & 31]) & 3;
            int mx = zx;
            mx = mx < 0 ? 0 : mx > 15 ? 15 : mx;
            const int ct = MAP[zi + mx] >> 4;
            const int32_t fz = wz & 65535;
            const int o = r * 36 + ty * 9;
            if ((ct & 2) != 0 || ((ct & 1) != 0 && fz < 26214)) k = o + 3;
            else if (fz < 10486 || (wx & 65535) < 10486) k = o + 6;
            else if (!(ct & 4)) k = o;
            L = LIT[(zi << 1) + mx + 1];
            kg = KG[r * 4 + ty];
          }
          if (k >= 0) {
            const int Lk = (L * kg) >> 8, fw = FW[r], bi = (zi >> 1) + (dy > 0 ? 0 : 3);
            R = RC[k] + ((WL[lc] * Lk + BT[bi] * fw) >> 8);
            G = RC[k + 1] + ((WL[lc + 1] * Lk + BT[bi + 1] * fw) >> 8);
            Bc = RC[k + 2] + ((WL[lc + 2] * Lk + BT[bi + 2] * fw) >> 8);
          } else {
            // open to the sky
            const int s = r * 16 + lc;
            R = SKR[s];
            G = SKR[s + 1];
            Bc = SKR[s + 2];
          }
        } else if (kind == 2) {
          int32_t h = EYE - ((dy * g) >> 8);
          h = h < 0 ? 0 : h > CEIL ? CEIL : h;
          const int gw = GW[h >> 4];
          R = w0 + ((wf0 * gw) >> 8);
          G = w1 + ((wf1 * gw) >> 8);
          Bc = w2 + ((wf2 * gw) >> 8);
        } else if (kind == 1) {
          int32_t h = EYE - ((dy * g) >> 8);
          h = h < 0 ? 0 : h > CEIL ? CEIL : h;
          const int q = ((h * 25) >> 8) > 128 ? 128 : (int)((h * 25) >> 8);
          const int lo = (hitS >> 2) & 12;
          R = SKYL[lo] + (((OUT_HI[0] - SKYL[lo]) * q) >> 7) + TT[0];
          G = SKYL[lo + 1] + (((OUT_HI[1] - SKYL[lo + 1]) * q) >> 7) + TT[1];
          Bc = SKYL[lo + 2] + (((OUT_HI[2] - SKYL[lo + 2]) * q) >> 7) + TT[2];
        } else {
          R = w0;
          G = w1;
          Bc = w2;
        }
        if (tint) {
          R += (TINT[0] - R) >> 2;
          G += (TINT[1] - G) >> 2;
          Bc += (TINT[2] - Bc) >> 2;
        }
      }
      PFCanvas::setPixel(col, r, CL8[R + 256], CL8[G + 256], CL8[Bc + 256]);
    }
  }
  PFCanvas::present();
}
}  // namespace DollyZoom
