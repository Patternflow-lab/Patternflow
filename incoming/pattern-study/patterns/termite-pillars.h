// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Termite Pillars
// Author:  patternflow-lab
// Lineage: Deneubourg's model of pillar building in termites (1977) and the queen's template for the royal chamber (Bonabeau and others, 1998), years from memory; the agents, the soils, the rain and the drawing original, pattern round 337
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
// bands with their square roots counted out, the light, the cast shadow, the
// clouds' easing, the light under a cloud and on wet soil) and takes from
// PFMem the height (a 64 x 128 int16 field), five 32 x 64 int32 grids (the
// pheromone and its spare, the crowding and its spare, the fresh cement),
// three 32 x 64 byte grids for the template, three 64 x 128 byte fields (the
// workers' marks, the soil's colour, the light on each LED), the colour table
// of 16 soils by 16 heights by 32 lights, and where a worker smells and steps
// for each of 1024 headings. The simulation runs in steps of 1/60 s: each
// worker smells three cells of the pheromone, moves and now and then drops a
// 3 x 3 pellet or comes up elsewhere with a new one; sixteen slump impacts
// (hundreds more under a shower) each read a LED and its four neighbours;
// every fourth step 8 rows of the soil's colour blur; a sixteenth of the rows
// settle by the soil taken from below; 128 rows dry. Every second step the
// fresh cement feeds the two grids and one diffusion pass runs over the
// pheromone grid and two over the crowding grid, 2048 cells each, and every
// sixteenth step the template grid is rebuilt. 80 s of steps, 4800, run ahead
// in the first six updates. A frame rebuilds the light and shadow tables for
// the sky (576 entries), hashes 250 cloud lattice points and eases them into
// 800, shades half the 2048 cloud cells and works out the haze of each
// pheromone cell (2048). It relights a quarter of the rows: a LED there reads
// five heights and carries the sun's line along its row. Then every LED reads
// its light, its cloud, the wet tables while its row is wet, the colour table,
// its haze and its mark. Statics come to about 29 KB. The clocks are integer
// microseconds.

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
int16_t SM[256];    // the clouds' easing between lattice points
constexpr int32_t CLS = 209715;  // a 2 LED cell on the clouds' lattice, where 2^21 is a step of 20 LED
uint8_t CL[CN];     // this frame's cloud shadow by cell, in tenths of 256
uint8_t CLT[18 * 64];  // the light under a cloud, by its shade in tenths of 256 and the light
uint8_t WL[16 * 64], WS[16 * 64];  // wet soil by how wet and the light: the light, and the sheen
uint16_t WT[64];    // this row's wetness by height / 64, as a row of WL and WS
int16_t LV[250];    // this frame's lattice values, the 20 LED octave and the 10 LED one
int16_t RX[800];    // and eased across the panel, row by lattice row
// a worker over the soil, by its mark: none, head, the LED behind, head with a pellet
const int MR[4] = {256, 176, 186, 156};
const int MG[4] = {256, 166, 178, 144};
const int MB[4] = {256, 160, 172, 136};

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
uint8_t* soilf = nullptr; // the soil's colour, 0 grey clay to 255 pale sand
uint8_t* COLf = nullptr;  // colour by soil (16), height (16) and light (32)
uint8_t* lcf = nullptr;   // the light on each LED, renewed a quarter of the rows a frame
int16_t* SOf = nullptr;   // by heading: where a worker smells, across and along, and its step, across and along
uint32_t fc = 0;          // frames drawn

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
int era = 128, nestX = 32, nestY = 64;  // the soil being dug and where the workers come up
uint32_t eA = 0, eB = 0, nA = 0, nB = 0, nC = 0, nD = 0;  // their clocks, in steps
uint32_t clx = 0, cly = 0, cs = 0, sc = 0;  // the clouds' drift, their seed and their cover
int cvx = 0, cvy = 0;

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

// the clouds' noise at a lattice point
inline int lat(uint32_t ix, uint32_t iy, uint32_t s) {
  uint32_t h = (ix * 0x27d4eb2du) ^ (iy * 0x165667b1u) ^ s;
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  return (int)(h >> 24);
}

inline int32_t sense(const int32_t* P, int x, int y, int a) {
  const int sx = (x + SOf[a & 1023]) & XM;
  const int sy = (y + SOf[1024 + (a & 1023)]) & YM;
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
      soilf[p] = (uint8_t)(soilf[p] + (((era - soilf[p]) * KD[j * 3 + i]) >> 6));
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
      // the slumped soil mixes its colour into the LED it lands on
      soilf[q] = (uint8_t)(soilf[q] + (((soilf[p] - soilf[q]) * (m > 63 ? 64 : m)) >> 8));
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
  if (!axq && !ayq) {
    // no wind: the same pass with the neighbours walked along the row
    for (int cy = 0; cy < CH; cy++) {
      const int32_t* rU = src + (((cy - 1) & (CH - 1)) << 5);
      const int32_t* rC = src + (cy << 5);
      const int32_t* rD = src + (((cy + 1) & (CH - 1)) << 5);
      int32_t* o = dst + (cy << 5);
      int32_t le = rC[CW - 1], c = rC[0];
      for (int cx = 0; cx < CW; cx++) {
        const int32_t ri = rC[(cx + 1) & (CW - 1)];
        int32_t v = c + (((le + ri + rU[cx] + rD[cx] - 4 * c) * dq) >> 8) - (((c >> 4) * k) >> 12);
        v = v < 0 ? 0 : v > PMAX ? PMAX : v;
        o[cx] = v;
        sum += v;
        le = c;
        c = ri;
      }
    }
    return sum;
  }
  // the wind: a pull from the upwind neighbour across and the one along
  for (int cy = 0; cy < CH; cy++) {
    const int32_t* rU = src + (((cy - 1) & (CH - 1)) << 5);
    const int32_t* rC = src + (cy << 5);
    const int32_t* rD = src + (((cy + 1) & (CH - 1)) << 5);
    const int32_t* rW = sy > 0 ? rU : rD;
    int32_t* o = dst + (cy << 5);
    int32_t le = rC[CW - 1], c = rC[0];
    for (int cx = 0; cx < CW; cx++) {
      const int32_t ri = rC[(cx + 1) & (CW - 1)];
      int32_t v = c + (((le + ri + rU[cx] + rD[cx] - 4 * c) * dq) >> 8) - (((c >> 4) * k) >> 12);
      v += (((sx > 0 ? le : ri) - c) * axq) >> 8;
      v += ((rW[cx] - c) * ayq) >> 8;
      v = v < 0 ? 0 : v > PMAX ? PMAX : v;
      o[cx] = v;
      sum += v;
      le = c;
      c = ri;
    }
  }
  return sum;
}

void step() {
  tick++;
  int32_t* P = Pf;
  // the soil being dug, on clocks of 97 and 151 s, and the nest the workers come up round, on 53 and 131 s
  // across and 79 and 167 s along
  eA += 737961u;
  eB += 474055u;
  nA += 1350616u;
  nB += 546437u;
  nC += 906111u;
  nD += 428645u;
  era = 128 + ((SIN[eA >> 22] * 70) >> 14) + ((SIN[eB >> 22] * 57) >> 14);
  nestX = 32 + ((SIN[nA >> 22] * 22) >> 14) + ((SIN[nB >> 22] * 10) >> 14);
  nestY = 64 + ((SIN[nC >> 22] * 40) >> 14) + ((SIN[nD >> 22] * 20) >> 14);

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
    const int nx = (x + SOf[2048 + a]) & XM;
    const int ny = (y + SOf[3072 + a]) & YM;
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
      // down a gallery for soil and up again somewhere else: round the nest, or with a template, of two places
      // the one it digs more
      uint32_t p = rng();
      const uint32_t p2 = rng();
      if (mode & 1) {
        if (TPf[((p2 >> 9) & 31) + (((p2 >> 26) & 63) << 5)] > TPf[((p >> 9) & 31) + (((p >> 26) & 63) << 5)]) p = p2;
      } else {
        const int ux = ((int)((p >> 8) & 63) - nestX + 32) & 63, uy = ((int)((p >> 25) & 127) - nestY + 64) & 127;
        const int vx = ((int)((p2 >> 8) & 63) - nestX + 32) & 63, vy = ((int)((p2 >> 25) & 127) - nestY + 64) & 127;
        if ((vx - 32) * (vx - 32) + (vy - 64) * (vy - 64) < (ux - 32) * (ux - 32) + (uy - 64) * (uy - 64)) p = p2;
      }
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
  // and the old ones weather: a few drops of dew a step on any slope
  slump(8, 60, 64, -1000);
  // the colours of the soil run into each other: every fourth step a sixteenth of the rows
  if ((tick & 3) == 0) {
    for (int y = (int)((tick >> 2) & 15); y < FRAME_H; y += 16) {
      const int ru = ((y - 1) & (FRAME_H - 1)) * FRAME_W, rc = y * FRAME_W, rd = ((y + 1) & (FRAME_H - 1)) * FRAME_W;
      for (int x = 0; x < FRAME_W; x++)
        soilf[rc + x] = (uint8_t)((soilf[rc + x] * 4 + soilf[rc + ((x - 1) & (FRAME_W - 1))] + soilf[rc + ((x + 1) & (FRAME_W - 1))] +
                                   soilf[ru + x] + soilf[rd + x] + 4) >> 3);
    }
  }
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
    slump(rainNow, 64, 192, c);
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

  if ((tick & 15) == 0) templ();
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
  eA = rng();
  eB = rng();
  nA = rng();
  nB = rng();
  nC = rng();
  nD = rng();
  era = 128 + ((SIN[eA >> 22] * 70) >> 14) + ((SIN[eB >> 22] * 57) >> 14);
  const int pc = below(1024), pd = below(1024);
  clx = rng();
  cly = rng();
  cs = rng();
  cvx = below(2) ? 3 : -3;
  cvy = below(2) ? 10 : -10;
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int v = era + ((48 * SIN[(x * 9 + y * 5 + pc) & 1023] + 32 * SIN[(y * 11 - x * 6 + pd) & 1023]) >> 14);
      soilf[y * FRAME_W + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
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
  for (int f = 0; f < 256; f++) SM[f] = (int16_t)((f * f * (768 - 2 * f)) >> 16);
  for (int q = 0; q < 18; q++)
    for (int l = 0; l < 64; l++) CLT[q * 64 + l] = (uint8_t)(12 + (((l - 12) * (256 - q * 10)) >> 8));
  for (int q = 0; q < 16; q++)
    for (int l = 0; l < 64; l++) {
      WL[q * 64 + l] = (uint8_t)(l - ((l * q * 17) >> 10));
      WS[q * 64 + l] = (uint8_t)(((l > 40 ? l - 40 : 0) * q * 17) >> 7);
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
  soilf = (uint8_t*)PFMem::alloc(N);
  COLf = (uint8_t*)PFMem::alloc(16 * 16 * 32 * 3);
  lcf = (uint8_t*)PFMem::alloc(N);
  SOf = (int16_t*)PFMem::alloc(4096 * sizeof(int16_t));
  if (SOf)
    for (int a = 0; a < 1024; a++) {
      SOf[a] = (int16_t)((SIN[(a + 256) & 1023] * SD) >> 14);
      SOf[1024 + a] = (int16_t)((SIN[a] * SD) >> 14);
      SOf[2048 + a] = (int16_t)((SIN[(a + 256) & 1023] * SPD) >> 14);
      SOf[3072 + a] = (int16_t)((SIN[a] * SPD) >> 14);
    }
  // soil colour by the soil's own colour, height and light. Four soils a worker can bring up: grey clay, red
  // laterite, ochre, pale sand. Each lights from a cool brown shadow through its own colour to a warm lit
  // face, and its tops pale
  if (COLf) {
    static const int A[4][3] = {{128, 108, 96}, {172, 74, 48}, {192, 134, 62}, {204, 172, 124}};
    static const int PL[3] = {250, 226, 180};
    for (int si = 0; si < 16; si++) {
      const int t = si * 17;
      const int sg = t < 85 ? 0 : t < 170 ? 1 : 2;
      const int f = ((t - sg * 85) * 256) / 85;
      for (int hb = 0; hb < 16; hb++) {
        const int u = hb < 3 ? 0 : ((hb - 3) * 256) / 12;
        for (int c = 0; c < 3; c++) {
          const int a = A[sg][c] + (((A[sg + 1][c] - A[sg][c]) * f) >> 8);
          const int m = a + (((((PL[c] - a) * 108) >> 8) * u) >> 8);
          const int sh = ((m * 100) >> 8) + (c == 2 ? 14 : c == 1 ? 7 : 5);
          int tl = (a * 304) >> 8;
          tl = tl > 255 ? 255 : tl;
          const int th = m + (((PL[c] - m) * 150) >> 8);
          const int t2 = tl + (((th - tl) * u) >> 8);
          for (int l = 0; l < 32; l++) {
            const int q = l * 2;
            int v = q < 32 ? sh + (((m - sh) * q) >> 5) : m + (((t2 - m) * (q - 32)) >> 5);
            v = v < 0 ? 0 : v > 255 ? 255 : v;
            COLf[(((si << 4) | hb) * 32 + l) * 3 + c] = (uint8_t)v;
          }
        }
      }
    }
  }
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
  if (!hf || !Pf || !Qf || !If || !Jf || !Ff || !TMf || !TPf || !TZf || !markf || !soilf || !COLf || !lcf || !SOf) return;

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
  rainImp = 300 + ((800 * rq) >> 10);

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
  // the clouds drift about 3 LED a second, and how much of the sky they cover turns on a 70 s clock
  sc += (uint32_t)us * 61u;
  clx += (uint32_t)((us * cvx) >> 5);
  cly += (uint32_t)((us * cvy) >> 5);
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
  // the cloud shadows, by 2 x 2 LED cell, two octaves of noise: how far each is from full sun, in tenths of 256
  {
    const uint32_t ix0 = clx >> 21, iy0 = cly >> 21, jx0 = clx >> 20, jy0 = cly >> 20;
    for (int j = 0; j < 9; j++)
      for (int i = 0; i < 10; i++) LV[j * 10 + i] = (int16_t)lat((ix0 + i) & 2047, (iy0 + j) & 2047, cs);
    for (int j = 0; j < 16; j++)
      for (int i = 0; i < 10; i++) LV[90 + j * 10 + i] = (int16_t)lat((jx0 + i) & 4095, (jy0 + j) & 4095, ~cs);
    // eased across each lattice row first, then down between the rows
    for (int cx = 0; cx < CW; cx++) {
      const uint32_t X = clx + (uint32_t)cx * (uint32_t)CLS;
      const int i = (int)(((X >> 21) - ix0) & 2047), sx = SM[(X >> 13) & 255];
      const int q = 90 + (int)(((X >> 20) - jx0) & 4095), tx = SM[(X >> 12) & 255];
      for (int j = 0; j < 9; j++) RX[j * 32 + cx] = (int16_t)(LV[j * 10 + i] + (((LV[j * 10 + i + 1] - LV[j * 10 + i]) * sx) >> 8));
      for (int j = 0; j < 16; j++) RX[288 + j * 32 + cx] = (int16_t)(LV[q + j * 10] + (((LV[q + j * 10 + 1] - LV[q + j * 10]) * tx) >> 8));
    }
    const int co = 126 + ((SIN[sc >> 22] * 14) >> 14);
    // half the rows of cells a frame (all of them on the first)
    for (int cy = fc ? (int)(fc & 1) : 0; cy < CH; cy += fc ? 2 : 1) {
      const uint32_t Y = cly + (uint32_t)cy * (uint32_t)CLS;
      const int j = (int)(((Y >> 21) - iy0) & 2047) * 32, sy = SM[(Y >> 13) & 255];
      const int k = 288 + (int)(((Y >> 20) - jy0) & 4095) * 32, ty = SM[(Y >> 12) & 255];
      for (int cx = 0; cx < CW; cx++) {
        const int v = RX[j + cx] + (((RX[j + 32 + cx] - RX[j + cx]) * sy) >> 8);
        const int v2 = RX[k + cx] + (((RX[k + 32 + cx] - RX[k + cx]) * ty) >> 8);
        const int z = (v + ((v2 - 128) >> 1) - co) * 3;
        CL[(cy << 5) + cx] = (uint8_t)(((z < 0 ? 0 : z > 170 ? 170 : z) * 205) >> 11);
      }
    }
  }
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

  // the light on each LED, a quarter of the rows a frame (all of them on the first)
  {
    int16_t rb[FRAME_W + 2];  // the row's heights with one LED carried in round each edge
    const int y0 = fc ? (int)(fc & 3) : 0, dy0 = fc ? 4 : 1;
    for (int y = y0; y < FRAME_H; y += dy0) {
      const int16_t* hC = h + y * FRAME_W;
      const int16_t* hU = h + ((y - 1) & (FRAME_H - 1)) * FRAME_W;
      const int16_t* hD = h + ((y + 1) & (FRAME_H - 1)) * FRAME_W;
      uint8_t* lc = lcf + y * FRAME_W;
      rb[0] = hC[FRAME_W - 1];
      for (int x = 0; x < FRAME_W; x++) rb[x + 1] = hC[x];
      rb[FRAME_W + 1] = hC[0];
      // the sun's line: from the left, carried in round the edge from the right half of the row
      int hor = 0;
      for (int x = 40; x < FRAME_W; x++) {
        const int v = hC[x];
        hor = hor - slp > v ? hor - slp : v;
      }
      for (int x = 0; x < FRAME_W; x++) {
        const int v = rb[x + 1];
        hor = hor - slp > v ? hor - slp : v;
        int s = ((((rb[x + 2] - rb[x]) * 3 + hD[x] - hU[x]) * 3) >> 3) + 256;
        s = s < 0 ? 0 : s > 511 ? 511 : s;
        int sh = (hor - v) >> 3;
        sh = sh > 63 ? 63 : sh;
        lc[x] = (uint8_t)((LITF[s] * SHDF[sh]) >> 6);
      }
    }
    fc++;
  }

  for (int y = 0; y < FRAME_H; y++) {
    const int16_t* hC = h + y * FRAME_W;
    const uint8_t* lc = lcf + y * FRAME_W;
    const uint8_t* hz = HZ + ((y >> 1) << 5);
    const uint8_t* cl = CL + ((y >> 1) << 5);
    const uint8_t* so = soilf + y * FRAME_W;
    uint8_t* mr = markf + y * FRAME_W;
    const int wetv = rowWet[y] >> 7;  // 0..511
    // how wet each height of this row is, the tops drying first: a row of WL and WS
    if (wetv > 0)
      for (int i = 0; i < 64; i++) {
        int w = wetv - (i << 2);
        w = w < 0 ? 0 : w > 255 ? 255 : w;
        WT[i] = (uint16_t)((w >> 4) << 6);
      }
    for (int x = 0; x < FRAME_W; x++) {
      const int v = hC[x];
      // under a cloud the light goes flat
      int l = CLT[(cl[x >> 1] << 6) + lc[x]];
      // wet soil: darker, a sheen on faces to the sun; the tops dry first
      int sp = 0;
      if (wetv > 0) {
        const int i = WT[v >> 6] + l;
        sp = WS[i];
        l = WL[i];
      }
      int hb = v >> 8;
      hb = hb > 15 ? 15 : hb;
      const uint8_t* cc = COLf + (((so[x] & 240) | hb) * 32 + (l >> 1)) * 3;
      // and the cement's warm haze
      const int z = hz[x >> 1];
      int r = cc[0] + z + sp;
      int g = cc[1] + ((z * 140) >> 8) + sp;
      int b = cc[2] + ((z * 30) >> 8) + sp - (sp >> 3);
      // a worker: dark brown over the soil, its head (darker with a wet pellet) and the LED behind it
      const int mk = mr[x];
      if (mk) {
        r = (r * MR[mk]) >> 8;
        g = (g * MG[mk]) >> 8;
        b = (b * MB[mk]) >> 8;
        mr[x] = 0;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace TermitePillars
