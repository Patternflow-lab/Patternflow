// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bubble Memory
// Author:  patternflow-lab
// Lineage: Magnetic bubble memory (Andrew Bobeck, Bell Labs, 1967; chips sold through the 1970s, years from memory); the chip layout, the strip-domain walk and the drawing original, pattern round 337
// Twin:    incoming/pattern-study/patterns/bubble-memory.js (the JavaScript is the source of truth)
//
// The device's copy of Bubble Memory, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds a table of square roots counted out in integers, a 6 x 6
// strip-cell disc, the domain colour ramp, the film colours, and the film
// grain (value noise from an integer hash) into an 8 KB buffer from PFMem;
// two more 8 KB buffers hold the chip map (film grain or element class, pole
// and level a LED, redrawn only when Track or Loops turns) and the domain
// coverage of the frame. A frame clears the coverage, stamps each bubble
// (at most 104 discs of at most 7 x 7 LED, a square root read per LED) and
// each strip cell (a 6 x 6 table max), then gives every LED one map read,
// one palette read and, under a domain, three multiplies to blend. The
// palette's 128 element colours are rebuilt each frame for the field's glow.
// The model moves in quarter turns of the field (80 ms) and strip steps
// (50 ms); 8 s of both run ahead in the first update. Statics come to about
// 17 KB. The clocks are microsecond integers.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BubbleMemory {
const char* NAME = "Bubble Memory";
const char* const KNOB_LABELS[4] = {"Bias", "Track", "Data", "Loops"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int N = FRAME_W * FRAME_H;
constexpr int32_t QUARTER_US = 80000;  // a quarter turn of the in-plane field
constexpr int32_t SSTEP_US = 50000;    // a step of the strip domains
constexpr int32_t PRIME_US = 8000000;  // run ahead before the first frame
constexpr int MAXSLOT = 128;
constexpr int MAXTRACK = 16;
constexpr int MAXGATE = 12;
constexpr int MAXS = 48;    // strip domains at most
constexpr int MAXSEG = 48;  // cells a strip at most
constexpr int GW = 32;
constexpr int GH = 64;
constexpr int RS = 384;  // a strip's half width, Q8 LED

// knobs, opening where the Lab opens them
float bias = 0.0f;
float track = 2.0f;
float data = 0.0f;
float loops = 3.0f;

// directions of travel, and the left of travel (into a minor loop)
const int DX[4] = {1, 0, -1, 0};
const int DY[4] = {0, 1, 0, -1};
const int LX[4] = {0, 1, 0, -1};
const int LY[4] = {-1, 0, 1, 0};
const int D8X[8] = {1, 1, 0, -1, -1, -1, 0, 1};
const int D8Y[8] = {0, 1, 1, 1, 0, -1, -1, -1};
const uint8_t DIR8[9] = {5, 6, 7, 4, 0, 0, 3, 2, 1};

// elements, 8 LED along the travel by 7 across (top row outside the loop, bottom row inside);
// a digit is the pole it belongs to, a letter the same pole drawn softer
const char* const SPR[4][7] = {
    {"........", "0022.33.", "0022.33.", ".11.....", ".11.....", ".bb.....", "........"},  // T-bar and I-bar
    {".00.....", "..11....", "...22...", "....33..", "...22...", "..11....", ".00....."},  // chevron
    {"..1122..", ".011223.", "00....33", "00....33", ".011223.", "..1122..", "........"},  // contiguous disk
    {".....22.", "....22..", "000111..", "000111..", "....33..", ".....33.", "........"},  // Y-bar
};
const char* const GEN[7] = {"........", ".gGGg...", "gGGGGg..", "gGGGGg..", ".gGGg...", "........", "........"};
const char* const DET[7] = {"........", "DDddDDdd", "DDddDDdd", "DDddDDdd", "DDddDDdd", "DDddDDdd", "........"};
// where a bubble sits under each of the four poles, (along, across) in 1/16 LED
const int POLES[4][8] = {
    {8, -24, 24, 24, 48, -24, 88, -24},
    {16, 0, 48, 0, 80, 0, 112, 0},
    {-8, -32, 24, -48, 56, -56, 88, -48},
    {16, -8, 56, -8, 88, -40, 88, 24},
};
const int CLO[24] = {150, 104, 30, 150, 104, 30, 150, 104, 30, 150, 104, 30, 160, 72, 34, 176, 80, 38, 150, 112, 44, 140, 62, 30};
const int CHI[24] = {235, 178, 64, 235, 178, 64, 235, 178, 64, 235, 178, 64, 255, 160, 96, 255, 224, 176, 150, 255, 236, 140, 62, 30};

int16_t SQ[1024];  // 64 sqrt(i): the distance in Q8 LED for 16 d^2
uint8_t STRIPE[36];
uint8_t BR[256], BG[256], BB[256], BA[256];
uint8_t FILM[128 * 3];
uint8_t pal[256 * 3];

uint8_t* tex = nullptr;   // the film grain, from PFMem
uint8_t* chip = nullptr;  // the chip map, from PFMem
uint8_t* dom = nullptr;   // the frame's domain coverage, from PFMem

bool primed = false;
int ctype = -1, cn = -1, nb = 0;
int ns = 0, nt = 0, ng = 0;
int16_t ax[MAXSLOT], ay[MAXSLOT];
uint8_t sdirn[MAXSLOT];
int16_t pos[MAXSLOT * 10];
uint8_t bits[MAXSLOT];
int16_t xfer[MAXSLOT];
int16_t tStart[MAXTRACK], tLen[MAXTRACK];
uint8_t tOpen[MAXTRACK];
int16_t gTop[MAXGATE], gMaj[MAXGATE];
int16_t bMaj[4], bG0[4], bGn[4], burst[4], sel[4];
uint8_t prev[4];
int q = 0;
int32_t qacc = 0, sacc = 0;
int gen = 0, fired = 0, det = 0;
uint32_t c1 = 0x2545f491u, c2 = 0x9e3779b9u;  // the slow drift of what is written, 41 s and 67 s
int wob = 0;
int p16 = 0, stay16 = 0, mode = 0, ps16 = 0, pc16 = 0, lmax = 0, rq8 = 475, s16v = 0;

uint8_t son[MAXS];
int16_t sst[MAXS], slen[MAXS];
uint8_t sfwd[MAXS], sdir[MAXS];
int16_t stf[MAXS], slife[MAXS];
uint16_t sfirst[MAXS];
int16_t scell[MAXS * MAXSEG];
uint8_t occ[GW * GH];
uint16_t oseq[GW * GH];

inline uint32_t rnd32() { return esp_random(); }

inline int hash(int x, int y) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int)((h ^ (h >> 16)) & 255u);
}
inline int vnoise(int x, int y, int c, int o) {
  const int gx = x / c, gy = y / c;
  const int fx = ((x - gx * c) * 256) / c, fy = ((y - gy * c) * 256) / c;
  const int a = hash(gx + o, gy), b = hash(gx + 1 + o, gy), cc = hash(gx + o, gy + 1), d = hash(gx + 1 + o, gy + 1);
  const int t = a + (((b - a) * fx) >> 8), u = cc + (((d - cc) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

// knobs to the model, all integer
void derive(int bq, int dq) {
  const int B1 = 21299, B2 = 44237;  // bias -0.35 and 0.35
  const int s16 = bq < B1 ? ((B1 - bq) * 65536) / B1 : 0;
  const int c16 = bq > B2 ? ((bq - B2) * 65536) / (65536 - B2) : 0;
  lmax = s16 ? 4 + ((s16 * 44) >> 16) : 0;
  ps16 = s16 ? 1500 + ((s16 * 18000) >> 16) : 0;
  const int cc = ((c16 >> 1) * (c16 >> 1)) >> 14;
  pc16 = c16 ? 300 + ((cc * 2700) >> 16) : 0;
  s16v = s16;
  if (bq <= B1) rq8 = 620 - (bq * 60) / B1;
  else if (bq <= B2) rq8 = 560 - ((bq - B1) * 120) / (B2 - B1);
  else rq8 = 440 - ((bq - B2) * 150) / (65536 - B2);
  mode = dq < 21846 ? 0 : dq < 43691 ? 1 : 2;
  if (mode == 0) p16 = 6554 + (dq * 16384) / 21846;
  else if (mode == 1) p16 = 29491 + ((dq - 21846) * 16384) / 21845;
  else p16 = 39322 + ((dq - 43691) * 19661) / 21845;
  stay16 = mode == 2 ? 49152 + ((dq - 43691) * 11141) / 21845 : 0;
}

inline void addSlot(int x, int y, int d) {
  const int s = ns++;
  ax[s] = (int16_t)x;
  ay[s] = (int16_t)y;
  sdirn[s] = (uint8_t)d;
}

void stampSprite(const char* const* spr, int x, int y, int d) {
  for (int v = -3; v <= 3; v++) {
    const char* row = spr[v + 3];
    for (int u = 0; u < 8; u++) {
      const int ch = row[u];
      if (ch == 46) continue;  // '.'
      int cls, lvl;
      if (ch >= 48 && ch <= 51) { cls = ch - 48; lvl = 15; }
      else if (ch >= 97 && ch <= 100) { cls = ch - 97; lvl = 9; }
      else if (ch == 71) { cls = 5; lvl = 15; }
      else if (ch == 103) { cls = 5; lvl = 9; }
      else if (ch == 68) { cls = 6; lvl = 15; }
      else { cls = 6; lvl = 9; }
      const int px = x + u * DX[d] + v * LX[d], py = y + u * DY[d] + v * LY[d];
      if (px < 0 || px >= FRAME_W || py < 0 || py >= FRAME_H) continue;
      chip[py * FRAME_W + px] = (uint8_t)(128 | (cls << 4) | lvl);
    }
  }
}

// the chip for one element shape and one number of minor loops
void build(int type, int n) {
  ctype = type;
  cn = n;
  nb = (n + 2) / 3;
  for (int i = 0; i < N; i++) chip[i] = tex[i];
  ns = 0;
  nt = 0;
  ng = 0;
  for (int b = 0; b < nb; b++) {
    const int yb = (b * FRAME_H) / nb, hb = ((b + 1) * FRAME_H) / nb - yb;
    const int cnt = n / nb + (b < n % nb ? 1 : 0);
    const int m = (hb - 16) / 8;
    bMaj[b] = (int16_t)ns;
    tStart[nt] = (int16_t)ns;
    tOpen[nt] = 1;
    for (int k = 0; k < 8; k++) addSlot(8 * k, yb + 3, 0);
    tLen[nt] = (int16_t)(ns - tStart[nt]);
    nt++;
    bG0[b] = (int16_t)ng;
    bGn[b] = (int16_t)cnt;
    for (int i = 0; i < cnt; i++) {
      const int cx = ((2 * i + 1) * FRAME_W) / (2 * cnt), xl = cx - 4, xr = cx + 4, y0 = yb + 12;
      tStart[nt] = (int16_t)ns;
      tOpen[nt] = 0;
      for (int j = 0; j < m; j++) addSlot(xl, y0 + 8 * j, 1);
      addSlot(xl, y0 + 8 * m, 0);
      for (int j = 0; j < m; j++) addSlot(xr, y0 + 8 * m - 8 * j, 3);
      addSlot(xr, y0, 2);
      tLen[nt] = (int16_t)(ns - tStart[nt]);
      nt++;
      int k = cx >> 3;
      k = k < 1 ? 1 : k > 6 ? 6 : k;
      gTop[ng] = (int16_t)(ns - 1);
      gMaj[ng] = (int16_t)(bMaj[b] + k);
      ng++;
      // the gate's conductor, across the gap between the major track and the loop
      for (int y = yb + 7; y <= yb + 8; y++)
        for (int x = xl - 1; x <= xr + 1; x++)
          chip[y * FRAME_W + x] = (uint8_t)(128 | (4 << 4) | (x == xl - 1 || x == xr + 1 ? 9 : 15));
    }
  }
  const int* P = POLES[type];
  for (int t = 0; t < nt; t++) {
    const int s0 = tStart[t], L = tLen[t], open = tOpen[t];
    for (int k = 0; k < L; k++) {
      const int s = s0 + k, d = sdirn[s], bx = ax[s] * 16 + 8, by = ay[s] * 16 + 8;
      for (int qq = 0; qq < 4; qq++) {
        pos[s * 10 + qq * 2] = (int16_t)(bx + P[qq * 2] * DX[d] + P[qq * 2 + 1] * LX[d]);
        pos[s * 10 + qq * 2 + 1] = (int16_t)(by + P[qq * 2] * DY[d] + P[qq * 2 + 1] * LY[d]);
      }
      stampSprite(open && k == 0 ? GEN : open && k == L - 1 ? DET : SPR[type], ax[s], ay[s], d);
    }
    for (int k = 0; k < L; k++) {
      const int s = s0 + k;
      if (open && k == L - 1) {
        const int d = sdirn[s];
        pos[s * 10 + 8] = (int16_t)(pos[s * 10] + 128 * DX[d]);
        pos[s * 10 + 9] = (int16_t)(pos[s * 10 + 1] + 128 * DY[d]);
      } else {
        const int nx = k == L - 1 ? s0 : s + 1;
        pos[s * 10 + 8] = pos[nx * 10];
        pos[s * 10 + 9] = pos[nx * 10 + 1];
      }
    }
  }
  // the new chip opens already holding data
  int run = 0;
  for (int s = 0; s < ns; s++) {
    const uint32_t r = rnd32();
    run = (int)(r >> 16) < stay16 ? run : (int)(r & 0xffffu) < p16 ? 1 : 0;
    bits[s] = run ? 255 : 0;
    xfer[s] = 0;
  }
  for (int b = 0; b < 4; b++) {
    burst[b] = 0;
    sel[b] = 0;
    prev[b] = 0;
  }
}

// a strip domain may step onto a cell when no other domain, and no part of itself but its neck, lies within two cells
bool freeCell(int gx, int gy, int id) {
  if (gx < 2 || gx >= GW - 2 || gy < 2 || gy >= GH - 2) return false;
  const int len = slen[id], fwd = sfwd[id], first = sfirst[id];
  for (int dy = -2; dy <= 2; dy++)
    for (int dx = -2; dx <= 2; dx++) {
      if ((dx == 2 || dx == -2) && (dy == 2 || dy == -2)) continue;
      const int c = (gy + dy) * GW + gx + dx;
      const int o = occ[c];
      if (!o) continue;
      if (o != id + 1) return false;
      const int k = (oseq[c] - first) & 0xffff;
      if (fwd ? k + 4 < len : k > 3) return false;
    }
  return true;
}

void pushHead(int i, int c) {
  const int base = i * MAXSEG;
  if (sfwd[i]) {
    scell[base + ((sst[i] + slen[i]) % MAXSEG)] = (int16_t)c;
    oseq[c] = (uint16_t)((sfirst[i] + slen[i]) & 0xffff);
  } else {
    sst[i] = (int16_t)((sst[i] + MAXSEG - 1) % MAXSEG);
    scell[base + sst[i]] = (int16_t)c;
    sfirst[i] = (uint16_t)((sfirst[i] + 0xffff) & 0xffff);
    oseq[c] = sfirst[i];
  }
  occ[c] = (uint8_t)(i + 1);
  slen[i]++;
}

void popTail(int i) {
  const int base = i * MAXSEG;
  int c;
  if (sfwd[i]) {
    c = scell[base + sst[i]];
    sst[i] = (int16_t)((sst[i] + 1) % MAXSEG);
    sfirst[i] = (uint16_t)((sfirst[i] + 1) & 0xffff);
  } else {
    c = scell[base + ((sst[i] + slen[i] - 1) % MAXSEG)];
  }
  occ[c] = 0;
  slen[i]--;
}

// a bubble runs out into a strip at cell (gx, gy), if a strip is free and the cell is clear
bool spawn(int gx, int gy) {
  int i = 0;
  while (i < MAXS && son[i]) i++;
  if (i == MAXS) return false;
  slen[i] = 0;
  sfwd[i] = 1;
  sfirst[i] = 0;
  sst[i] = 0;
  if (!freeCell(gx, gy, i)) return false;
  const uint32_t r = rnd32();
  son[i] = 1;
  pushHead(i, gy * GW + gx);
  sdir[i] = (uint8_t)(r & 7u);
  stf[i] = (int16_t)(128 + ((r >> 3) & 127u));
  slife[i] = (int16_t)(100 + (((r >> 16) * 220u) >> 16));
  return true;
}

void stripStep() {
  // at low bias the film also breaks into strips of its own accord, wherever there is room
  if (s16v) {
    const uint32_t r = rnd32();
    if ((int)(r >> 16) < (s16v >> 2)) spawn(2 + (int)(((r & 255u) * 28u) >> 8), 2 + (int)((((r >> 8) & 255u) * 60u) >> 8));
  }
  for (int i = 0; i < MAXS; i++) {
    if (!son[i]) continue;
    if (slife[i] > 0) slife[i]--;
    const int tgt = slife[i] > 0 ? (lmax * stf[i]) >> 8 : 0;
    if (slen[i] > tgt) {
      popTail(i);
      if (slen[i] > tgt + 6) popTail(i);
      if (slen[i] == 0) son[i] = 0;
      continue;
    }
    const int base = i * MAXSEG, len = slen[i];
    const int hc = sfwd[i] ? scell[base + ((sst[i] + len - 1) % MAXSEG)] : scell[base + sst[i]];
    const int hx = hc & (GW - 1), hy = hc >> 5;
    const uint32_t r = rnd32();
    const int t = (int)(r >> 30);
    const int d = (sdir[i] + (t == 2 ? 1 : t == 3 ? 7 : 0)) & 7;
    const int sg = ((r >> 29) & 1u) ? 1 : 7;
    bool ok = false;
    for (int j = 0; j < 5; j++) {
      const int off = j == 0 ? 0 : j == 1 ? sg : j == 2 ? 8 - sg : j == 3 ? (2 * sg) & 7 : (16 - 2 * sg) & 7;
      const int dd = (d + off) & 7;
      const int nx = hx + D8X[dd], ny = hy + D8Y[dd];
      if (freeCell(nx, ny, i)) {
        pushHead(i, ny * GW + nx);
        sdir[i] = (uint8_t)dd;
        if (slen[i] > tgt) popTail(i);
        ok = true;
        break;
      }
    }
    if (!ok) {
      // stuck: turn round and lead with the other end
      sfwd[i] ^= 1;
      const int l2 = slen[i];
      if (l2 > 1) {
        const int a = sfwd[i] ? scell[base + ((sst[i] + l2 - 1) % MAXSEG)] : scell[base + sst[i]];
        const int b = sfwd[i] ? scell[base + ((sst[i] + l2 - 2) % MAXSEG)] : scell[base + ((sst[i] + 1) % MAXSEG)];
        int ddx = (a & (GW - 1)) - (b & (GW - 1)), ddy = (a >> 5) - (b >> 5);
        ddx = ddx < -1 ? -1 : ddx > 1 ? 1 : ddx;
        ddy = ddy < -1 ? -1 : ddy > 1 ? 1 : ddy;
        sdir[i] = DIR8[(ddy + 1) * 3 + ddx + 1];
      } else {
        sdir[i] = (uint8_t)((sdir[i] + 4) & 7);
      }
    }
  }
}

inline void fire(int g) {
  const int a = gTop[g], b = gMaj[g];
  const uint8_t t = bits[a];
  bits[a] = bits[b];
  bits[b] = t;
  xfer[a] = (int16_t)(b + 1);
  xfer[b] = (int16_t)(a + 1);
  fired = 1;
}

// a full turn of the field: every bubble one period on, the generators write, the gates swap
void step() {
  for (int s = 0; s < ns; s++) xfer[s] = 0;
  gen = 0;
  fired = 0;
  det = 0;
  for (int t = 0; t < nt; t++) {
    const int s0 = tStart[t], L = tLen[t];
    const uint8_t last = bits[s0 + L - 1];
    for (int k = L - 1; k > 0; k--) bits[s0 + k] = bits[s0 + k - 1];
    bits[s0] = tOpen[t] ? 0 : last;
  }
  for (int b = 0; b < nb; b++) {
    const int m0 = bMaj[b];
    const uint32_t r = rnd32();
    const int bit = (int)(r >> 16) < stay16 ? prev[b] : (int)(r & 0xffffu) < p16 + wob ? 1 : 0;
    prev[b] = (uint8_t)bit;
    if (bit) {
      bits[m0] = 255;
      gen = 1;
    }
    if (bits[m0 + 7]) det = 1;
    const int g0 = bG0[b], gn = bGn[b];
    if (mode == 0) {
      for (int g = g0; g < g0 + gn; g++)
        if ((int)(rnd32() >> 16) < 19661) fire(g);
    } else if (mode == 1) {
      if (burst[b] > 0) {
        burst[b]--;
        for (int g = g0; g < g0 + gn; g++) fire(g);
      } else if ((int)(rnd32() >> 16) < 13107) {
        burst[b] = 3;
        for (int g = g0; g < g0 + gn; g++) fire(g);
      }
    } else {
      if (burst[b] > 0) {
        burst[b]--;
        fire(g0 + sel[b]);
      } else {
        const uint32_t r2 = rnd32();
        if ((int)(r2 >> 16) < 16384) {
          sel[b] = (int16_t)(((r2 & 0xffffu) * (uint32_t)gn) >> 16);
          burst[b] = (int16_t)(7 + ((r2 >> 16) & 7u));
          fire(g0 + sel[b]);
        }
      }
    }
  }
}

// a quarter turn: bubbles collapse at high bias or run out into strips at low bias
void phaseTick() {
  q = (q + 1) & 3;
  if (q == 0) step();
  for (int s = 0; s < ns; s++) {
    const int v = bits[s];
    if (!v) continue;
    if (v < 255) {
      bits[s] = (uint8_t)(v - 1);
      continue;
    }
    if (pc16) {
      if ((int)(rnd32() >> 16) < pc16) bits[s] = 4;
    } else if (ps16) {
      if ((int)(rnd32() >> 16) < ps16 && spawn(pos[s * 10 + q * 2] >> 5, pos[s * 10 + q * 2 + 1] >> 5)) bits[s] = 0;
    }
  }
}

void advance(int32_t us) {
  // what the generators write drifts denser and sparser on two slow clocks, 41 s and 67 s
  c1 += (uint32_t)us * 105u;
  c2 += (uint32_t)us * 64u;
  const int t1 = (int)(c1 >> 16), t2 = (int)(c2 >> 16);
  wob = ((t1 < 32768 ? t1 : 65535 - t1) + (t2 < 32768 ? t2 : 65535 - t2) - 32767) >> 2;
  qacc += us;
  sacc += us;
  for (;;) {
    const bool qd = qacc >= QUARTER_US, sd = sacc >= SSTEP_US;
    if (!qd && !sd) break;
    if (qd && (!sd || qacc - QUARTER_US >= sacc - SSTEP_US)) {
      qacc -= QUARTER_US;
      phaseTick();
    } else {
      sacc -= SSTEP_US;
      stripStep();
    }
  }
}

void setup() {
  int r = 0;
  for (int i = 0; i < 1024; i++) {
    while ((r + 1) * (r + 1) <= i * 4096) r++;
    SQ[i] = (int16_t)r;
  }
  for (int j = 0; j < 6; j++)
    for (int a = 0; a < 6; a++) {
      const int dx = (a - 2) * 16 - 8, dy = (j - 2) * 16 - 8;
      const int v = ((RS + 128 - SQ[(dx * dx + dy * dy) >> 4]) * 213) >> 8;
      STRIPE[j * 6 + a] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  for (int v = 0; v < 256; v++) {
    BR[v] = (uint8_t)(20 + (((225 - 20) * v) >> 8));
    BG[v] = (uint8_t)(175 + (((255 - 175) * v) >> 8));
    BB[v] = (uint8_t)(215 + (((252 - 215) * v) >> 8));
    BA[v] = (uint8_t)(v < 128 ? v * 2 : 255);
  }
  for (int t = 0; t < 128; t++) {
    FILM[t * 3] = (uint8_t)(60 + ((t * 30) >> 7));
    FILM[t * 3 + 1] = (uint8_t)(10 + ((t * 10) >> 7));
    FILM[t * 3 + 2] = (uint8_t)(26 + ((t * 18) >> 7));
  }
  for (int i = 0; i < 128 * 3; i++) pal[i] = FILM[i];
  tex = (uint8_t*)PFMem::alloc(N);
  chip = (uint8_t*)PFMem::alloc(N);
  dom = (uint8_t*)PFMem::alloc(N);
  if (tex)
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) tex[y * FRAME_W + x] = (uint8_t)((vnoise(x, y, 8, 0) * 3 + vnoise(x, y, 3, 97)) >> 3);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bias, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &track, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &data, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &loops, 3.0f, 12.0f, 9.0f / 48.0f);
  if (!tex || !chip || !dom) return;
  const float bk = bias < -1.0f ? -1.0f : bias > 1.0f ? 1.0f : bias;
  const float tk = track < 0.0f ? 0.0f : track > 3.0f ? 3.0f : track;
  const float dk = data < -1.0f ? -1.0f : data > 1.0f ? 1.0f : data;
  const float lk = loops < 3.0f ? 3.0f : loops > 12.0f ? 12.0f : loops;
  derive(PFMath::ifloor((bk + 1.0f) * 32768.0f), PFMath::ifloor((dk + 1.0f) * 32768.0f));
  int type = PFMath::ifloor(tk + 0.5f);
  type = type > 3 ? 3 : type;
  int n = PFMath::ifloor(lk + 0.5f);
  n = n > 12 ? 12 : n;
  if (type != ctype || n != cn) build(type, n);
  if (!primed) {
    primed = true;
    advance(PRIME_US);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us > 200000 ? 200000 : us < 0 ? 0 : us;
  advance(us);
}

// a bubble: a soft disc of radius r (Q8 LED) at (cx, cy) in 1/16 LED
void stamp(int cx, int cy, int r) {
  if (r <= 0) return;
  const int reach = (r + 383) >> 8;
  const int xc = cx >> 4, yc = cy >> 4;
  const int x0 = xc - reach < 0 ? 0 : xc - reach, x1 = xc + reach > FRAME_W - 1 ? FRAME_W - 1 : xc + reach;
  const int y0 = yc - reach < 0 ? 0 : yc - reach, y1 = yc + reach > FRAME_H - 1 ? FRAME_H - 1 : yc + reach;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 16 + 8 - cy, dy2 = dy * dy;
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 16 + 8 - cx;
      const int i2 = (dx * dx + dy2) >> 4;
      if (i2 >= 1024) continue;
      int v = ((r + 128 - SQ[i2]) * 213) >> 8;
      if (v <= 0) continue;
      if (v > 255) v = 255;
      const int i = y * FRAME_W + x;
      if (v > dom[i]) dom[i] = (uint8_t)v;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed || !dom) {
    PFCanvas::present();
    return;
  }
  const int f = (qacc * 256) / QUARTER_US;
  const int e = (f * f * (768 - 2 * f)) >> 16;
  const int ph = q * 256 + f;

  // this quarter's palette: the pole holding the bubbles and the next one share the glow
  int glow[8] = {0, 0, 0, 0, fired ? (1024 - ph) >> 2 : 0, gen ? (1024 - ph) >> 2 : 0, det ? 256 - (ph >> 3) : 0, 0};
  glow[q] = 256 - e;
  glow[(q + 1) & 3] = e;
  for (int c = 0; c < 8; c++) {
    const int g = glow[c];
    for (int ch = 0; ch < 3; ch++) {
      const int lo = CLO[c * 3 + ch];
      const int col = lo + (((CHI[c * 3 + ch] - lo) * g) >> 8);
      for (int l = 0; l < 16; l++) pal[(128 + c * 16 + l) * 3 + ch] = (uint8_t)((col * l * 17) >> 8);
    }
  }

  for (int i = 0; i < N; i++) dom[i] = 0;
  // bubbles, eased from pole to pole; one that came through a gate this turn eases across from the other track
  for (int t = 0; t < nt; t++) {
    const int s0 = tStart[t], L = tLen[t], open = tOpen[t];
    for (int k = 0; k < L; k++) {
      const int s = s0 + k, v = bits[s];
      if (!v) continue;
      int sc = v < 255 ? (v - 1) * 256 + 256 - f : 1024;
      if (open && k == 0) sc = (sc * (384 + ((ph * 5) >> 3))) >> 10;
      else if (open && k == L - 1) sc = (sc * (1024 - ph)) >> 10;
      const int p = s * 10 + q * 2;
      int bx = pos[p], by = pos[p + 1];
      if (q == 0 && xfer[s]) {
        const int o = (xfer[s] - 1) * 10;
        bx = pos[o];
        by = pos[o + 1];
      }
      stamp(bx + (((pos[p + 2] - bx) * e) >> 8), by + (((pos[p + 3] - by) * e) >> 8), (rq8 * sc) >> 10);
    }
  }
  // strip domains, a soft disc on every cell
  for (int i = 0; i < MAXS; i++) {
    if (!son[i]) continue;
    const int base = i * MAXSEG, len = slen[i], s0 = sst[i];
    for (int k = 0; k < len; k++) {
      const int c = scell[base + ((s0 + k) % MAXSEG)];
      const int x0 = (c & (GW - 1)) * 2 - 2, y0 = (c >> 5) * 2 - 2;
      for (int j = 0; j < 6; j++) {
        uint8_t* row = dom + (y0 + j) * FRAME_W + x0;
        const uint8_t* sp = STRIPE + j * 6;
        for (int a = 0; a < 6; a++)
          if (sp[a] > row[a]) row[a] = sp[a];
      }
    }
  }

  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int i = y * FRAME_W + x, k = chip[i] * 3, v = dom[i];
      int r = pal[k], g = pal[k + 1], b = pal[k + 2];
      if (v) {
        const int a = BA[v];
        r += ((BR[v] - r) * a) >> 8;
        g += ((BG[v] - g) * a) >> 8;
        b += ((BB[v] - b) * a) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  PFCanvas::present();
}
}  // namespace BubbleMemory
