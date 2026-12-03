// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Termite Pillars
// Author:  patternflow-lab
// Lineage: Deneubourg's model of pillar building in termites (Jean-Louis Deneubourg, 1977, year from memory) and the queen's template for the royal chamber (Bonabeau and others, 1998, year from memory); the agents, the rain and the drawing original, pattern round 337
// Twin:    incoming/pattern-study/patterns/termite-pillars.js (the JavaScript is the source of truth)
//
// The device's copy of Termite Pillars, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds the tables (a 1024-step sine from an integer polynomial, the
// drop chances, the pellet and dimple stamps, the queen's ring and the trail
// bands with their square roots counted out, the light, the cast shadow and a
// colour table of 16 heights by 64 lights) and takes from PFMem the soil (a
// 64 x 128 int16 field), five 32 x 64 int32 grids (the pheromone and its
// spare, the crowding and its spare, the fresh cement), three 32 x 64 byte
// grids for the template and a 64 x 128 byte grid where the workers are
// marked. The simulation runs in steps of 1/60 s: each worker smells three
// cells of the pheromone, moves and now and then drops a 3 x 3 pellet or comes
// up elsewhere with a new one; eight raindrop impacts (hundreds under a
// shower) each read a LED and its four neighbours; a sixteenth of the rows
// settle by the soil taken from below; 128 rows dry. Every second step the
// fresh cement feeds the two grids and one diffusion pass runs over the
// pheromone grid and two over the crowding grid, 2048 cells each, and every
// eighth step the template grid is rebuilt. 80 s of steps, 4800, run ahead in
// the first six updates. A frame first rebuilds the light and shadow tables
// for the sky (576 entries) and the haze of each pheromone cell (2048), then
// a LED reads five heights, carries the sun's line along its row, and reads
// the light, shadow and colour tables, its haze and its mark. Statics come to
// about 24 KB. The clocks are integer microseconds.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace TermitePillars {
const char* NAME = "Termite Pillars";
const char* const KNOB_LABELS[4] = {"Template", "Cement", "Workers", "Rain"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int N = FRAME_W * FRAME_H;
constexpr int CW = 32;
constexpr int CH = 64;
constexpr int CN = CW * CH;
constexpr int32_t STEP = 16666;  // us a step
constexpr int PRIME = 4800;      // steps run ahead at the start, 80 s
constexpr int PRIME_STEP = 800;  // of them in each of the first six updates
constexpr int CAP = 480;         // workers at most
constexpr int HMAX = 4000;
constexpr int TALUS = 200;       // the steepest a face of soil stands, units a LED
constexpr int32_t PMAX = 1 << 19;
constexpr int XM = FRAME_W * 256 - 1;
constexpr int YM = FRAME_H * 256 - 1;
constexpr int SD = 1024;  // how far ahead a worker smells, Q8 LED
constexpr int SA = 128;   // and how far to each side, 1024 a turn
constexpr int TURN = 56;
constexpr int SPD = 72;   // Q8 LED a step
constexpr int DQ = 51;    // diffusion a step, Q8 (a fifth)
constexpr int PSH = 4;    // pheromone to the index of the drop table
constexpr int ISH = 4;    // crowding to the index of the base table
constexpr int KI = 5200;  // the crowding's decay a step, 2^-16

// knobs, opening where the Lab opens them
float tplK = 0.0f;
float cementK = 2.0f;
float workersK = 120.0f;
float rainK = 0.06f;

int16_t SIN[1024];  // Q14, 1024 steps a turn
uint16_t DROP[256];
uint16_t BASE[256];
const int KD[9] = {12, 24, 12, 24, 48, 24, 12, 24, 12};
int KP[25];
uint8_t QB[1281], QD[1281], QZ[1281];  // the queen's ring, chamber and haze by squared distance / 16
uint8_t TB[512], TD[512], TZ[512];     // the trails' walls, gallery and haze by squared distance
uint8_t LIT[512];
uint8_t SHD[64];
uint8_t LITF[512];  // the same two under this frame's sky
uint8_t SHDF[64];
uint8_t COL[16 * 64 * 3];

int16_t* hf = nullptr;    // the soil
int32_t* Pf = nullptr;    // the pheromone
int32_t* Qf = nullptr;    // its spare
int32_t* If = nullptr;    // the crowding
int32_t* Jf = nullptr;    // its spare
int32_t* Ff = nullptr;    // fresh cement
uint8_t* TMf = nullptr;   // how readily a pellet is dropped
uint8_t* TPf = nullptr;   // how readily the soil is dug
uint8_t* TZf = nullptr;   // the template's haze
uint8_t* markf = nullptr; // the workers, for the picture

int32_t ax[CAP], ay[CAP], ah[CAP], tw[CAP];
uint8_t carry[CAP];

bool primed = false;
int ahead = PRIME;
int32_t acc = 0;
uint32_t seed = 1;
uint32_t tick = 0;
int nW = 120, mode = 0, kq = 600, emit = 4096, rainGap = 5400, rainImp = 40;
int32_t bg = 0, ibg = 0, debt = 0, cut = 0;
int32_t qx = 32 << 8, qy = 64 << 8, qtx = 32 << 8, qty = 64 << 8, qT = 3000;
int32_t fx[3], fy[3], ftx[3], fty[3], fT = 1800;
int32_t wa = 0, wta = 0, wT = 3000;
int32_t rainT = 3000, rainLeft = 0, rainNow = 0, wet = 0, rainRow = 0, rainV = 0;
int32_t rowWet[FRAME_H];  // how wet each row of the floor is
uint32_t sa = 0x40000000u, sb = 0x9e3779b9u;  // the sun's height
uint8_t HZ[CN];  // this frame's haze by pheromone cell

// xorshift32
inline uint32_t rng() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
// a draw below n
inline int below(int n) { return (int)(((rng() >> 16) * (uint32_t)n) >> 16); }
inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
inline int32_t glide(int32_t v, int32_t to, int32_t sp) { return v + (to > v ? imin(sp, to - v) : -imin(sp, v - to)); }

inline int32_t sense(const int32_t* P, int x, int y, int a) {
  const int sx = (x + ((SIN[(a + 256) & 1023] * SD) >> 14)) & XM;
  const int sy = (y + ((SIN[a & 1023] * SD) >> 14)) & YM;
  return P[(sx >> 9) + ((sy >> 9) << 5)];
}

inline void drop(int lx, int ly) {
  int16_t* h = hf;
  // roll down while the face is steeper than the soil stands
  for (int k = 0; k < 6; k++) {
    const int c = h[ly * FRAME_W + lx];
    const int xl = (lx - 1) & (FRAME_W - 1), xr = (lx + 1) & (FRAME_W - 1);
    const int yu = (ly - 1) & (FRAME_H - 1), yd = (ly + 1) & (FRAME_H - 1);
    int bx = lx, by = ly, bv = c;
    int v = h[ly * FRAME_W + xl];
    if (v < bv) { bv = v; bx = xl; by = ly; }
    v = h[ly * FRAME_W + xr];
    if (v < bv) { bv = v; bx = xr; by = ly; }
    v = h[yu * FRAME_W + lx];
    if (v < bv) { bv = v; bx = lx; by = yu; }
    v = h[yd * FRAME_W + lx];
    if (v < bv) { bv = v; bx = lx; by = yd; }
    if (c - bv <= TALUS) break;
    lx = bx;
    ly = by;
  }
  for (int j = 0; j < 3; j++) {
    const int row = ((ly + j - 1) & (FRAME_H - 1)) * FRAME_W;
    for (int i = 0; i < 3; i++) {
      const int p = row + ((lx + i - 1) & (FRAME_W - 1));
      const int v = h[p] + KD[j * 3 + i];
      h[p] = (int16_t)(v > HMAX ? HMAX : v);
    }
  }
}

inline void pick(int lx, int ly) {
  // out of the open floor the soil comes from below, and the whole floor settles by it a row at a time
  if (TPf[(lx >> 1) + ((ly >> 1) << 5)] <= 64) {
    debt += 192;
    return;
  }
  for (int j = 0; j < 5; j++) {
    const int row = ((ly + j - 2) & (FRAME_H - 1)) * FRAME_W;
    for (int i = 0; i < 5; i++) {
      const int p = row + ((lx + i - 2) & (FRAME_W - 1));
      const int v = hf[p] - KP[j * 5 + i];
      hf[p] = (int16_t)(v < 0 ? 0 : v);
    }
  }
}

// slump: n impacts, each moving (diff - thr) * f / 512 of a LED's soil to its lowest neighbour
// (all over the floor, or with a band centre c0, within 32 rows of it)
inline void slump(int n, int thr, int f, int c0) {
  int16_t* h = hf;
  for (int k = 0; k < n; k++) {
    const uint32_t r = rng();
    const int p = c0 < -999 ? (int)(r & (N - 1)) : (int)(r & 63) | (((((int)((r >> 6) & 63)) + c0 - 32) & (FRAME_H - 1)) << 6);
    const int x = p & (FRAME_W - 1), y = p >> 6;
    const int c = h[p];
    int q = (y << 6) | ((x - 1) & (FRAME_W - 1));
    int b = h[q];
    int o = (y << 6) | ((x + 1) & (FRAME_W - 1));
    if (h[o] < b) { b = h[o]; q = o; }
    o = (((y - 1) & (FRAME_H - 1)) << 6) | x;
    if (h[o] < b) { b = h[o]; q = o; }
    o = (((y + 1) & (FRAME_H - 1)) << 6) | x;
    if (h[o] < b) { b = h[o]; q = o; }
    const int d = c - b - thr;
    if (d > 0) {
      const int m = (d * f) >> 9;
      h[p] = (int16_t)(c - m);
      h[q] = (int16_t)(b + m);
    }
  }
}

// the template on the pheromone grid
inline void templ() {
  if (mode == 1) {
    const int cqx = qx >> 8, cqy = qy >> 8;
    for (int cy = 0; cy < CH; cy++)
      for (int cx = 0; cx < CW; cx++) {
        const int dx = cx * 2 + 1 - cqx, dy = cy * 2 + 1 - cqy;
        int i = (dx * dx + dy * dy) >> 4;
        i = i > 1280 ? 1280 : i;
        const int c = cy * CW + cx;
        TMf[c] = QB[i];
        TPf[c] = QD[i];
        TZf[c] = QZ[i];
      }
  } else if (mode == 3) {
    const int px0[3] = {fx[0] >> 8, fx[1] >> 8, fx[2] >> 8};
    const int py0[3] = {fy[0] >> 8, fy[1] >> 8, fy[2] >> 8};
    for (int cy = 0; cy < CH; cy++)
      for (int cx = 0; cx < CW; cx++) {
        const int px = cx * 2 + 1, py = cy * 2 + 1;
        int best = 1 << 30;
        for (int s = 0; s < 3; s++) {
          const int x0 = px0[s], y0 = py0[s], ex = px0[(s + 1) % 3] - x0, ey = py0[(s + 1) % 3] - y0;
          const int l2 = ex * ex + ey * ey;
          int t = (px - x0) * ex + (py - y0) * ey;
          t = t < 0 ? 0 : t > l2 ? l2 : t;
          const int tq = l2 > 0 ? (t * 256) / l2 : 0;
          const int dx = px - x0 - ((ex * tq) >> 8), dy = py - y0 - ((ey * tq) >> 8);
          const int d2 = dx * dx + dy * dy;
          if (d2 < best) best = d2;
        }
        const int i = best > 511 ? 511 : best;
        const int c = cy * CW + cx;
        TMf[c] = TB[i];
        TPf[c] = TD[i];
        TZf[c] = TZ[i];
      }
  } else {
    for (int c = 0; c < CN; c++) {
      TMf[c] = 255;
      TPf[c] = 64;
      TZf[c] = 0;
    }
  }
}

// one pass of diffusion on the pheromone grid from src into dst
inline int32_t diffuse(const int32_t* src, int32_t* dst, int dq, int k, int axq, int ayq, int sx, int sy) {
  int32_t sum = 0;
  for (int cy = 0; cy < CH; cy++) {
    const int ru = ((cy - 1) & (CH - 1)) << 5, rc = cy << 5, rd = ((cy + 1) & (CH - 1)) << 5;
    const int rw = sy > 0 ? ru : rd;
    for (int cx = 0; cx < CW; cx++) {
      const int xl = (cx - 1) & (CW - 1), xr = (cx + 1) & (CW - 1);
      const int32_t c = src[rc + cx];
      const int32_t s = src[rc + xl] + src[rc + xr] + src[ru + cx] + src[rd + cx];
      int32_t v = c + (((s - 4 * c) * dq) >> 8) - (((c >> 4) * k) >> 12);
      if (axq) v += ((src[rc + (sx > 0 ? xl : xr)] - c) * axq) >> 8;
      if (ayq) v += ((src[rw + cx] - c) * ayq) >> 8;
      v = v < 0 ? 0 : v > PMAX ? PMAX : v;
      dst[rc + cx] = v;
      sum += v;
    }
  }
  return sum;
}

void step() {
  tick++;
  int32_t* P = Pf;

  // the workers
  for (int i = 0; i < nW; i++) {
    const uint32_t r = rng();
    int a = ah[i];
    const int x = ax[i], y = ay[i];
    if (carry[i]) {
      const int32_t pc = sense(P, x, y, a), pl = sense(P, x, y, a - SA), pr = sense(P, x, y, a + SA);
      if (pc < pl || pc < pr) a += pl > pr ? -TURN : TURN;
      a += (int)(r & 63) - 32;
    } else {
      const int32_t pc = sense(P, x, y, a), pl = sense(P, x, y, a - SA), pr = sense(P, x, y, a + SA);
      if (pc > pl || pc > pr) a += pl < pr ? -TURN : TURN;
      a += (int)(r & 127) - 64;
    }
    a &= 1023;
    const int nx = (x + ((SIN[(a + 256) & 1023] * SPD) >> 14)) & XM;
    const int ny = (y + ((SIN[a] * SPD) >> 14)) & YM;
    ax[i] = nx;
    ay[i] = ny;
    ah[i] = a;
    const int lx = nx >> 8, ly = ny >> 8, c = (lx >> 1) + ((ly >> 1) << 5);
    const int32_t ic = If[c];
    int32_t k = (P[c] - ((ic * (mode & 1 ? 96 : 256)) >> 8) - bg) >> PSH;
    k = k < 0 ? 0 : k > 255 ? 255 : k;
    int32_t ib = (ic - ibg) >> ISH;
    ib = ib < 0 ? 0 : ib > 255 ? 255 : ib;
    const int u = (int)(r >> 16);
    if (carry[i]) {
      if (rainLeft == 0 && u < (((int)DROP[k] + (int)BASE[ib]) * TMf[c]) >> 8) {
        drop(lx, ly);
        const int32_t v = Ff[c] + emit;
        Ff[c] = v > PMAX ? PMAX : v;
        carry[i] = 0;
        ah[i] = (a + 512) & 1023;
        tw[i] = 30 + (u & 63);
      }
    } else if (--tw[i] <= 0) {
      // down a gallery for soil and up again somewhere else: of two places, the one the template digs more
      uint32_t p = rng();
      const uint32_t p2 = rng();
      if (TPf[((p2 >> 9) & 31) + (((p2 >> 26) & 63) << 5)] > TPf[((p >> 9) & 31) + (((p >> 26) & 63) << 5)]) p = p2;
      const int ex = (int)(p & XM), ey = (int)((p >> 17) & YM);
      ax[i] = ex;
      ay[i] = ey;
      ah[i] = (int)(((p ^ p2) >> 4) & 1023);
      pick(ex >> 8, ey >> 8);
      carry[i] = 1;
    }
  }

  // the grids move every second step. Fresh cement gives off pheromone and dries
  if ((tick & 1) == 0) {
  for (int c = 0; c < CN; c++) {
    const int32_t f = Ff[c];
    if (f) {
      P[c] += f >> 7;
      If[c] += f >> 7;
      const int32_t g = f - (rainLeft > 0 ? f >> 3 : f >> 8) - 2;
      Ff[c] = g < 0 ? 0 : g;
    }
  }
  // the pheromone: diffusion, decay, the wind; the crowding: wider, slower, no wind
  const int k = kq + (rainLeft > 0 ? 3000 : 0);
  int axq = 0, ayq = 0, sx = 1, sy = 1;
  if (mode == 2) {
    const int wx = SIN[((wa >> 4) + 256) & 1023], wy = SIN[(wa >> 4) & 1023];
    axq = ((wx < 0 ? -wx : wx) * 64) >> 14;
    ayq = ((wy < 0 ? -wy : wy) * 64) >> 14;
    sx = wx < 0 ? -1 : 1;
    sy = wy < 0 ? -1 : 1;
  }
  bg = diffuse(Pf, Qf, mode == 2 ? 36 : DQ, k, axq, ayq, sx, sy) >> 11;
  int32_t* t = Pf;
  Pf = Qf;
  Qf = t;
  diffuse(If, Jf, 60, 0, 0, 0, 1, 1);
  ibg = diffuse(Jf, If, 60, KI + (rainLeft > 0 ? 6000 : 0), 0, 0, 1, 1) >> 11;
  }

  // the soil: faces too steep to stand slump; a shower slumps every slope
  slump(8, TALUS, 256, -1000);
  // the floor settles by the soil taken from below: every LED once in 16 steps
  if ((tick & 15) == 0) {
    cut = debt >> 13;
    debt -= cut << 13;
  }
  if (cut) {
    for (int y = (int)(tick & 15); y < FRAME_H; y += 16)
      for (int p = y * FRAME_W, e = p + FRAME_W; p < e; p++) {
        const int v = hf[p] - cut;
        hf[p] = (int16_t)(v < 0 ? 0 : v);
      }
  }
  // a shower crosses the floor as a band of rows, from the top or from the bottom; the soil dries row by row
  if (rainLeft > 0) {
    rainRow += rainV;
    const int c = rainRow >> 8;
    slump(rainNow, 12, 192, c);
    for (int y = c - 24; y <= c + 24; y++)
      if (y >= 0 && y < FRAME_H) rowWet[y] = rowWet[y] + 3000 > 65535 ? 65535 : rowWet[y] + 3000;
    rainLeft--;
  } else if (--rainT <= 0) {
    rainLeft = 180 + below(240);
    const int up = below(2);
    const int32_t v = ((FRAME_H + 64) << 8) / rainLeft;
    rainRow = up ? (FRAME_H + 32) << 8 : -(32 << 8);
    rainV = up ? -v : v;
    rainNow = rainImp;
    rainT = (rainGap >> 1) + below(rainGap);
  }
  int32_t ws = 0;
  for (int y = 0; y < FRAME_H; y++) {
    const int32_t w = rowWet[y] - (rowWet[y] >> 9) - 20;
    rowWet[y] = w < 0 ? 0 : w;
    ws += rowWet[y];
  }
  wet = ws >> 7;

  // the queen, the food points and the wind move now and then
  if (--qT <= 0) {
    qtx = (12 + below(40)) << 8;
    qty = (22 + below(84)) << 8;
    qT = 2400 + below(2400);
  }
  qx = glide(qx, qtx, 8);
  qy = glide(qy, qty, 8);
  if (--fT <= 0) {
    const int j = below(3);
    ftx[j] = (6 + below(52)) << 8;
    fty[j] = (8 + below(112)) << 8;
    fT = 1500 + below(1500);
  }
  for (int j = 0; j < 3; j++) {
    fx[j] = glide(fx[j], ftx[j], 8);
    fy[j] = glide(fy[j], fty[j], 8);
  }
  if (--wT <= 0) {
    wta = wa + ((below(768) - 384) << 4);
    wT = 2400 + below(2400);
  }
  wa = glide(wa, wta, 6);

  if ((tick & 7) == 0) templ();
}

void prime() {
  seed = esp_random() | 1u;
  // the floor: two long gentle rolls at random phases
  const int pa = below(1024), pb = below(1024);
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++)
      hf[y * FRAME_W + x] = (int16_t)(900 + ((70 * SIN[(x * 11 + y * 7 + pa) & 1023] + 50 * SIN[(y * 13 - x * 9 + pb) & 1023]) >> 14));
  for (int i = 0; i < CAP; i++) {
    ax[i] = (int32_t)(rng() & XM);
    ay[i] = (int32_t)(rng() & YM);
    ah[i] = (int32_t)(rng() & 1023);
    carry[i] = (uint8_t)(i & 1);
    tw[i] = 0;
  }
  qx = qtx = (16 + below(32)) << 8;
  qy = qty = (30 + below(68)) << 8;
  for (int j = 0; j < 3; j++) {
    fx[j] = ftx[j] = (6 + below(52)) << 8;
    fy[j] = fty[j] = (8 + 40 * j + below(32)) << 8;
  }
  wa = wta = below(1024) << 4;
  qT = 2400 + below(2400);
  fT = 1500 + below(1500);
  wT = 2400 + below(2400);
  rainT = 600 + below(rainGap >> 1);
  templ();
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
  for (int i = 0; i < 256; i++) {
    const int64_t i4 = (int64_t)i * i * i * i;
    DROP[i] = (uint16_t)((24000 * i4) / (i4 + 65536));
    BASE[i] = (uint16_t)((500 * 256) / (256 + i4));
  }
  {
    static const int b[5] = {1, 4, 6, 4, 1};
    int sum = 0;
    for (int j = 0; j < 5; j++)
      for (int i = 0; i < 5; i++) {
        KP[j * 5 + i] = (b[j] * b[i] * 3) >> 2;
        sum += KP[j * 5 + i];
      }
    KP[12] += 192 - sum;
  }
  // the queen's template by distance, square roots counted out in quarter LED
  {
    int r = 0;
    for (int i = 0; i <= 1280; i++) {
      const int n = i * 16 * 16;
      while ((r + 1) * (r + 1) <= n) r++;
      const int d = r;
      const int off = d > 68 ? d - 68 : 68 - d;
      int b = off <= 12 ? 255 : off >= 28 ? 18 : 255 - (((off - 12) * 237) >> 4);
      if (d < 44) b = 0;
      QB[i] = (uint8_t)b;
      QD[i] = (uint8_t)(d < 40 ? 255 : d < 52 ? 255 - ((d - 40) * 191) / 12 : 64);
      QZ[i] = (uint8_t)(d < 64 ? (((64 - d) * 70) >> 6) : 0);
    }
  }
  for (int i = 0; i < 512; i++) {
    int r = 0;
    while ((r + 1) * (r + 1) <= i * 16) r++;
    TB[i] = (uint8_t)(r < 11 ? 0 : r <= 32 ? 255 : r >= 48 ? 18 : 255 - (((r - 32) * 237) >> 4));
    TD[i] = (uint8_t)(r < 10 ? 255 : 64);
    TZ[i] = (uint8_t)(r < 12 ? 34 : 0);
  }
  for (int i = 0; i < 512; i++) {
    const int s = i - 256;
    int v = 30 + ((s * 33) >> 7) - ((s * (s < 0 ? -s : s)) >> 12);
    if (s > 0) v = 30 + ((s * 33) >> 7) - ((s * s) >> 11);
    LIT[i] = (uint8_t)(v < 0 ? 0 : v > 63 ? 63 : v);
  }
  for (int i = 0; i < 64; i++) SHD[i] = (uint8_t)(i >= 24 ? 10 : 64 - (i * 54) / 24);
  {
    static const int SH[2][3] = {{70, 46, 46}, {96, 72, 66}};
    static const int MD[2][3] = {{150, 80, 54}, {196, 140, 96}};
    static const int LT[2][3] = {{196, 112, 70}, {250, 222, 168}};
    for (int hb = 0; hb < 16; hb++) {
      const int u = hb < 3 ? 0 : ((hb - 3) * 256) / 12;
      for (int l = 0; l < 64; l++)
        for (int c = 0; c < 3; c++) {
          const int s = SH[0][c] + (((SH[1][c] - SH[0][c]) * u) >> 8);
          const int m = MD[0][c] + (((MD[1][c] - MD[0][c]) * u) >> 8);
          const int t = LT[0][c] + (((LT[1][c] - LT[0][c]) * u) >> 8);
          const int v = l < 32 ? s + (((m - s) * l) >> 5) : m + (((t - m) * (l - 32)) >> 5);
          COL[(hb * 64 + l) * 3 + c] = (uint8_t)v;
        }
    }
  }
  hf = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
  Pf = (int32_t*)PFMem::alloc(CN * sizeof(int32_t));
  Qf = (int32_t*)PFMem::alloc(CN * sizeof(int32_t));
  If = (int32_t*)PFMem::alloc(CN * sizeof(int32_t));
  Jf = (int32_t*)PFMem::alloc(CN * sizeof(int32_t));
  Ff = (int32_t*)PFMem::alloc(CN * sizeof(int32_t));
  TMf = (uint8_t*)PFMem::alloc(CN);
  TPf = (uint8_t*)PFMem::alloc(CN);
  TZf = (uint8_t*)PFMem::alloc(CN);
  markf = (uint8_t*)PFMem::alloc(N);
  if (Pf && Qf && If && Jf && Ff && markf)
    for (int c = 0; c < CN; c++) Pf[c] = Qf[c] = If[c] = Jf[c] = Ff[c] = 0;
  if (markf)
    for (int p = 0; p < N; p++) markf[p] = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &tplK, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &cementK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &workersK, 120.0f, 480.0f, 360.0f / 48.0f);
  PFParams::apply(input, 3, &rainK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!hf || !Pf || !Qf || !If || !Jf || !Ff || !TMf || !TPf || !TZf || !markf) return;

  const float tk = tplK < 0.0f ? 0.0f : tplK > 3.0f ? 3.0f : tplK;
  const float ck = cementK < 0.0f ? 0.0f : cementK > 4.0f ? 4.0f : cementK;
  const float wk = workersK < 120.0f ? 120.0f : workersK > 480.0f ? 480.0f : workersK;
  const float rk = rainK < 0.0f ? 0.0f : rainK > 1.0f ? 1.0f : rainK;

  int md = PFMath::ifloor(tk + 0.5f);
  md = md > 3 ? 3 : md;
  const bool modeChanged = md != mode;
  mode = md;
  // Cement: the pheromone's decay a step from 700 in 2^16 at 0 up to 6200 at 4, each 1/64 of the range x1.035
  const int cq = PFMath::ifloor(ck * 1024.0f);
  int kk = 700 << 4;
  for (int j = 0; j < (cq >> 6); j++) kk = (kk * 1060) >> 10;
  kk += ((((kk * 1060) >> 10) - kk) * (cq & 63)) >> 6;
  kq = kk >> 4;
  emit = 2048 + 2 * cq;
  nW = PFMath::ifloor(wk);
  const int rq = PFMath::ifloor(rk * 1024.0f);
  rainGap = 3000 - ((2600 * rq) >> 10);
  rainImp = 400 + ((1100 * rq) >> 10);

  if (!primed) {
    primed = true;
    prime();
  } else if (modeChanged) {
    templ();
  }
  if (ahead > 0) {
    const int n = ahead < PRIME_STEP ? ahead : PRIME_STEP;
    for (int j = 0; j < n; j++) step();
    ahead -= n;
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us > 200000 ? 200000 : us;
  sa += (uint32_t)us * 116u;
  sb += (uint32_t)us * 73u;
  acc += us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed) {
    PFCanvas::present();
    return;
  }
  const int16_t* h = hf;
  const int32_t* P = Pf;
  // under the rain cloud the sun goes: the light flattens and the shadows fade, and come back as it dries
  const int sun = 255 - (wet >> 9);
  for (int i = 0; i < 512; i++) {
    const int v = 30 + (((LIT[i] - 30) * (160 + ((sun * 96) >> 8))) >> 8);
    LITF[i] = (uint8_t)(v < 0 ? 0 : v > 63 ? 63 : v);
  }
  for (int i = 0; i < 64; i++) SHDF[i] = (uint8_t)(64 - (((64 - SHD[i]) * (160 + ((sun * 96) >> 8))) >> 8));
  // the sun's height wanders on two slow clocks, so the shadows lengthen and shorten
  const int slp = 96 + ((SIN[sa >> 22] * 40) >> 14) + ((SIN[sb >> 22] * 24) >> 14);
  // the haze of each pheromone cell
  for (int c = 0; c < CN; c++) {
    const int z = (int)(P[c] >> 11) + TZf[c];
    HZ[c] = (uint8_t)(z > 60 ? 60 : z);
  }
  // the workers, marked for the pass below: the head (3 with a pellet) and the LED behind it
  // (in a shower they shelter underground)
  for (int i = 0; i < (rainLeft > 0 ? 0 : nW); i++) {
    const int x = ax[i] >> 8, y = ay[i] >> 8, a = ah[i];
    const int bx = (x - ((SIN[(a + 256) & 1023] + 8192) >> 14)) & (FRAME_W - 1);
    const int by = (y - ((SIN[a] + 8192) >> 14)) & (FRAME_H - 1);
    if (!markf[by * FRAME_W + bx]) markf[by * FRAME_W + bx] = 2;
    markf[y * FRAME_W + x] = carry[i] ? 3 : 1;
  }

  for (int y = 0; y < FRAME_H; y++) {
    const int ru = ((y - 1) & (FRAME_H - 1)) * FRAME_W, rc = y * FRAME_W, rd = ((y + 1) & (FRAME_H - 1)) * FRAME_W;
    // the sun's line: from the left, carried in round the edge from the right half of the row
    int hor = 0;
    for (int x = 40; x < FRAME_W; x++) {
      const int v = h[rc + x];
      hor = hor - slp > v ? hor - slp : v;
    }
    const int cr = (y >> 1) << 5;
    const int wetv = rowWet[y] >> 7;  // 0..511
    for (int x = 0; x < FRAME_W; x++) {
      const int v = h[rc + x];
      hor = hor - slp > v ? hor - slp : v;
      const int dx = h[rc + ((x + 1) & (FRAME_W - 1))] - h[rc + ((x - 1) & (FRAME_W - 1))];
      const int dy = h[rd + x] - h[ru + x];
      int s = ((dx * 3 + dy) >> 2) + 256;
      s = s < 0 ? 0 : s > 511 ? 511 : s;
      int l = LITF[s];
      int sh = (hor - v) >> 3;
      sh = sh > 63 ? 63 : sh;
      l = (l * SHDF[sh]) >> 6;
      int hb = v >> 8;
      hb = hb > 15 ? 15 : hb;
      const int k = (hb * 64 + l) * 3;
      int r = COL[k], g = COL[k + 1], b = COL[k + 2];
      // the cement's warm haze
      const int z = HZ[cr + (x >> 1)];
      r += z;
      g += (z * 140) >> 8;
      b += (z * 30) >> 8;
      // wet soil: darker, a sheen on faces to the sun; the tops dry first
      if (wetv > 0) {
        int w = wetv - (v >> 4);
        if (w > 0) {
          w = w > 255 ? 255 : w;
          const int dk = 256 - ((w * 28) >> 8);
          r = (r * dk) >> 8;
          g = (g * dk) >> 8;
          b = (b * dk) >> 8;
          const int sp = l > 40 ? ((l - 40) * w) >> 4 : 0;
          r += (sp * 200) >> 8;
          g += (sp * 190) >> 8;
          b += ((sp * 170) >> 8) + (w >> 4);
        }
      }
      // a worker: its head three quarters of the way to pale, the LED behind it half
      const int mk = markf[rc + x];
      if (mk) {
        const int f = mk == 1 ? 192 : mk == 2 ? 128 : 208;
        r += ((242 - r) * f) >> 8;
        g += ((226 - g) * f) >> 8;
        b += (((mk == 3 ? 150 : 196) - b) * f) >> 8;
        markf[rc + x] = 0;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace TermitePillars
