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
// of the 128 rows, its depth on the floor or the ceiling and where it meets
// the undersides (seven divisions a row), and for each of the 64 columns walks
// one ray through the 16-cell-wide map of the hall until it meets a pillar or
// a wall (about 30 to 120 steps of two adds and a compare). A LED then costs a
// few compares against those depths and, on the floor or the ceiling, two
// multiplies for its place, four light reads blended with three multiplies and
// a colour read from the row's table. No libm call runs after setup(), nothing
// is allocated, and the statics come to about 18 KB. The clocks are 32-bit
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
constexpr int SPAN = 538;               // half the swing at full Vertigo, Q8 octaves
constexpr int32_t MAXT = 229376;        // fog wall, Q12 cells (56)
constexpr int32_t INF = 1 << 30;
constexpr int32_t BIG = 1 << 18;
constexpr int32_t SPEED = 15;           // Q24 cells a microsecond
constexpr int PROW = 1, OPENL = 2, OPENR = 4, SKY = 8, MID = 16;
static const int SPACING[4] = {2, 3, 3, 4};
static const int OPC[4] = {0, 1, 2, 4};  // chance in 16 a row starts an opening, by the segment's mood
static const int SKC[4] = {1, 1, 3, 2};  // chance in 32 a row starts a skylight
// each segment's stone, added to the floor and ceiling and to the pillars: slate, sand, verdigris, heather
static const int PALF[12] = {0, 0, 0, 34, 14, -16, -12, 20, 8, 22, -6, 26};
static const int PALP[12] = {0, 0, 0, 20, 10, -10, -16, 10, 10, 10, -12, 20};
static const uint8_t PLACES[4][6] = {{3, 12}, {5, 10, 2, 13}, {5, 10, 3, 12, 1, 14}, {5, 10}};
static const int NPLACES[4] = {2, 4, 6, 2};
static const uint8_t MIDS[4] = {4, 11, 2, 13};
static const int OPEN_LIGHT[8] = {255, 236, 190, 140, 96, 60, 34, 16};
constexpr int NFOG = 224;

// colours
static const int FOG0[3] = {84, 92, 150};
static const int FL_A[3] = {64, 68, 116}, FL_B[3] = {34, 38, 80};
static const int COF[3] = {36, 40, 84}, BEAM[3] = {96, 82, 112}, RIB[3] = {60, 58, 98}, SKYC[3] = {255, 204, 132};
static const int F_LIT[3] = {196, 124, 70}, F_FRONT[3] = {128, 110, 152}, F_SHADE[3] = {30, 38, 86};
static const int LAMP[3] = {96, 58, 22};
static const int SOFF[3] = {50, 50, 94};
static const int OUT_LO[3] = {255, 178, 96}, OUT_HI[3] = {228, 118, 124};
static const int WARM0[3] = {220, 128, 50};
static const int FRAME[3] = {255, 216, 152};
static const int TINT[3] = {255, 176, 104};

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
int cnt = 0, seg = 0, sp_ = 3, kk = 0, mood = 0, pal = 0, oL = 0, oR = 0, sk = 0;
uint8_t rowF[NZ];
uint32_t rowR[NZ];
uint8_t MAP[NZ * 16], LIT[NZ * 16], CT[NZ * 16];
uint32_t c1 = 0x9dba3240u, c2 = 0xb2bceb60u, c3 = 0x2b499220u, c4 = 0x381a35e0u, c5 = 0x1f000000u, c6 = 0x9a000000u, c7 = 0x6b000000u, c8 = 0x05000000u, c9 = 0x44000000u;
int32_t fogk = 256;
int FOG[3], WARM[3];
int a8 = 128, drift8 = 0, hor16 = 1024;
int32_t Zr[H], ZA[H * 3], ZT[H], ZL[H];
int16_t OFF[H * 12];  // per row, each stone's tint, fogged
int16_t RC[H * 15];  // per row: floor A, B or coffer, beam, sky, rib (3 each), warm (3)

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
  const int L = layout, b = slot * 16;
  for (int m = 0; m < 16; m++) {
    MAP[b + m] = 0;
    LIT[b + m] = 0;
    CT[b + m] = (fl & PROW) ? 1 : 0;
  }
  const uint8_t* pl = PLACES[L];
  CT[b + pl[0]] |= 2;
  CT[b + pl[1]] |= 2;
  MAP[b] = (fl & OPENL) ? 5 : 2;
  MAP[b + 15] = (fl & OPENR) ? 5 : 2;
  const int lamp = L == 2 ? (int)((r1 >> 18) & 7) : (int)((r1 >> 18) & 15);
  if (fl & PROW) {
    for (int k = 0; k < NPLACES[L]; k++) {
      if (L != 3 && ((r1 >> (k * 3)) & 7) == 0) continue;
      const int m = pl[k];
      MAP[b + m] = lamp == k ? 9 : 1;
      if (lamp == k) {
        addLit(b + m - 1, 150);
        addLit(b + m + 1, 150);
      }
    }
    if (L == 3)
      for (int m = 1; m < 5; m++) MAP[b + m] = MAP[b + 15 - m] = 2;
  } else if (L == 3) {
    MAP[b + 5] = MAP[b + 10] = 4;
    // the bays glow
    for (int m = 1; m < 5; m++) {
      addLit(b + m, 70 + m * 16);
      addLit(b + 15 - m, 70 + m * 16);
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
    if (fl & OPENL) addLit(b + m, v);
    if (fl & OPENR) addLit(b + 15 - m, v);
  }
  if (fl & SKY) {
    for (int m = 6; m < 10; m++) {
      CT[b + m] |= 4;
      addLit(b + m, 210);
    }
    addLit(b + 5, 110);
    addLit(b + 10, 110);
  }
}

// one new row of the hall from two random draws: the JavaScript's Math.random() calls, in order
void genRow() {
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  int fl = 0;
  if (cnt <= 0) {
    fl |= PROW;
    seg--;
    if (seg <= 0) {
      sp_ = SPACING[r2 >> 30];
      seg = 3 + (int)((r2 >> 26) & 7);
      mood = (int)((r2 >> 23) & 3);
      pal = (int)((r2 >> 13) & 3);
    }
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
  fl |= pal << 5;
  const int slot = gen & (NZ - 1);
  rowF[slot] = (uint8_t)fl;
  rowR[slot] = r1;
  buildRow(slot);
  gen++;
}

inline int lightAt(int32_t wx, int32_t wz) {
  const int32_t sx = wx - 32768, sz = wz - 32768;
  int i0 = (sx >> 16) + 8;
  int i1 = i0 + 1;
  i0 = i0 < 0 ? 0 : i0 > 15 ? 15 : i0;
  i1 = i1 < 0 ? 0 : i1 > 15 ? 15 : i1;
  const int32_t iz = sz >> 16;
  const int fx = (sx >> 8) & 255, fz = (sz >> 8) & 255;
  const int r0 = ((cell + iz) & (NZ - 1)) << 4, r1 = ((cell + iz + 1) & (NZ - 1)) << 4;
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
  const int32_t s14 = (SIN[c1 >> 22] * 11 + SIN[c2 >> 22] * 5) >> 4;
  const int32_t e = (((a8 * s14) >> 14) * SPAN) >> 8;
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
  FOG[0] = FOG0[0] + ((48 * Cc - 22 * Sc) >> 14);
  FOG[1] = FOG0[1] + ((-10 * Cc + 30 * Sc) >> 14);
  FOG[2] = FOG0[2] + ((-34 * Cc + 18 * Sc) >> 14);
  const int32_t Cw = SIN[((c9 >> 22) + 256) & 1023], Sw = SIN[c9 >> 22];
  WARM[0] = WARM0[0] + ((30 * Sw) >> 14);
  WARM[1] = WARM0[1] + ((-34 * Cw + 14 * Sw) >> 14);
  WARM[2] = WARM0[2] + ((40 * Cw - 24 * Sw) >> 14);
  fogk = 256 + ((110 * SIN[c6 >> 22]) >> 14);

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
    const int kp = dy > 0 ? 256 - fa : (256 - fa) >> 1;
    for (int i = 0; i < 12; i++) OFF[r * 12 + i] = (int16_t)((PALF[i] * kp) >> 8);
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
    const int o = r * 15;
    for (int c = 0; c < 3; c++) {
      int a, b2;
      if (dy > 0) {
        const int mid = (FL_A[c] + FL_B[c]) >> 1;
        a = mid + (((FL_A[c] - mid) * w) >> 8);
        b2 = mid + (((FL_B[c] - mid) * w) >> 8);
      } else {
        a = COF[c];
        b2 = COF[c] + (((BEAM[c] - COF[c]) * wb) >> 8);
      }
      RC[o + c] = (int16_t)(a + (((FOG[c] - a) * fa) >> 8));
      RC[o + 3 + c] = (int16_t)(b2 + (((FOG[c] - b2) * fa) >> 8));
      RC[o + 6 + c] = (int16_t)(SKYC[c] + (((FOG[c] - SKYC[c]) * (fa >> 1)) >> 8));
      const int m = COF[c] + (((RIB[c] - COF[c]) * wm) >> 8);
      RC[o + 9 + c] = (int16_t)(m + (((FOG[c] - m) * fa) >> 8));
      RC[o + 12 + c] = (int16_t)((WARM[c] * (256 - fa)) >> 8);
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
    int kind = 0, face = 0, lamp = 0, prevL = 0, hitP = 0;
    int nRun = 0;
    bool inRun = false;
    int curL = LIT[(((B + mapZ) & (NZ - 1)) << 4) + mapX + 8];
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
        hitP = (rowF[(B + mapZ) & (NZ - 1)] >> 5) * 3;
        prevL = curL;
        break;
      }
      if (ty >= 3) {
        if (!inRun && nRun < 3) {
          inRun = true;
          runE[nRun] = t;
          runH[nRun] = ty - 3;
          const int* base = fc == 0 ? F_LIT : fc == 1 ? F_FRONT : F_SHADE;
          const int fa = fogAt(t);
          for (int c = 0; c < 3; c++) {
            const int v = base[c];
            runC[nRun * 6 + c] = v + (((FOG[c] - v) * fa) >> 8);
            const int so = SOFF[c] + ((WARM[c] * curL) >> 9);
            runC[nRun * 6 + 3 + c] = so + (((FOG[c] - so) * fa) >> 8);
          }
        }
      } else if (inRun) {
        if (nRun < 3) runX[nRun++] = t;
        inRun = false;
      }
      curL = LIT[ci];
    }
    if (inRun && nRun < 3) runX[nRun++] = MAXT;

    // the colour of what the ray hit, before the warm wash from below
    int w0 = FOG[0], w1 = FOG[1], w2 = FOG[2], wf0 = 0, wf1 = 0, wf2 = 0;
    int32_t g = 0;
    if (kind > 0) g = (hitT << 8) / f8;
    if (kind == 2) {
      const int* base = face == 0 ? F_LIT : face == 1 ? F_FRONT : F_SHADE;
      const int fa = fogAt(hitT);
      int v0 = base[0] + PALP[hitP], v1 = base[1] + PALP[hitP + 1], v2 = base[2] + PALP[hitP + 2];
      if (lamp) {
        v0 += LAMP[0];
        v1 += LAMP[1];
        v2 += LAMP[2];
      }
      w0 = v0 + (((FOG[0] - v0) * fa) >> 8);
      w1 = v1 + (((FOG[1] - v1) * fa) >> 8);
      w2 = v2 + (((FOG[2] - v2) * fa) >> 8);
      wf0 = (((WARM[0] * (256 - fa)) >> 8) * prevL) >> 8;
      wf1 = (((WARM[1] * (256 - fa)) >> 8) * prevL) >> 8;
      wf2 = (((WARM[2] * (256 - fa)) >> 8) * prevL) >> 8;
    }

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
          const int o = r * 15;
          const int zi = ((B + (wz >> 16)) & (NZ - 1)) << 4;
          const int pp = r * 12 + (rowF[zi >> 4] >> 5) * 3;
          int L, k;
          if (dy > 0) {
            L = lightAt(wx, wz);
            k = (((wx >> 15) ^ (wz >> 15)) & 1) ? o : o + 3;
            const int32_t dx = wx >> 8, dd = (wz - zr16) >> 8;
            if (dx > -1024 && dx < 1024 && dd > -1024 && dd < 1024) {
              L += POOL[(dx * dx + dd * dd) >> 12];
              if (L > 255) L = 255;
            }
          } else {
            // the ceiling takes the light bounced from the floor below each cell; its ribs hide the steps
            int mx = (wx >> 16) + 8;
            mx = mx < 0 ? 0 : mx > 15 ? 15 : mx;
            const int ct = CT[zi + mx];
            const int32_t fz = wz & 65535;
            if ((ct & 2) != 0 || ((ct & 1) != 0 && fz < 26214)) k = o + 3;
            else if (fz < 10486 || (wx & 65535) < 10486) k = o + 9;
            else k = (ct & 4) ? o + 6 : o;
            L = (LIT[zi + mx] * 96) >> 8;
          }
          R = RC[k] + ((RC[o + 12] * L) >> 8) + OFF[pp];
          G = RC[k + 1] + ((RC[o + 13] * L) >> 8) + OFF[pp + 1];
          Bc = RC[k + 2] + ((RC[o + 14] * L) >> 8) + OFF[pp + 2];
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
          R = OUT_LO[0] + (((OUT_HI[0] - OUT_LO[0]) * q) >> 7);
          G = OUT_LO[1] + (((OUT_HI[1] - OUT_LO[1]) * q) >> 7);
          Bc = OUT_LO[2] + (((OUT_HI[2] - OUT_LO[2]) * q) >> 7);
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
      PFCanvas::setPixel(col, r, (uint8_t)(R > 255 ? 255 : R), (uint8_t)(G > 255 ? 255 : G), (uint8_t)(Bc > 255 ? 255 : Bc));
    }
  }
  PFCanvas::present();
}
}  // namespace DollyZoom
