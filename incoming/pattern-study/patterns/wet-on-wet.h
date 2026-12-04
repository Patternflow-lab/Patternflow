// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wet-on-Wet
// Author:  patternflow-lab
// Lineage: wet-on-wet watercolour: washes, edge darkening and backruns on cold-press paper (painting practice); the cell model and the drawing original, pattern round 343
// Twin:    incoming/pattern-study/patterns/wet-on-wet.js (the JavaScript is the source of truth)
//
// The device's copy of Wet-on-Wet, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The paint lives on a 32 by 64 grid of cells, two LED each way, and all
// of it is integer arithmetic: water, four pigments (paint that can move and
// stain that cannot) and a step of 33.3 ms that tests the edges between cells,
// most of them an early return on dry paper. Once a step the cells are turned
// into the light each takes from the paper, in red, green and blue, with a
// 1024-entry table. A LED then reads four cells at weights that setup() and
// the knob bake into a table (the grain of the paper bends where it reads),
// and costs about thirty multiplies, or three where the four cells under it
// hold no paint and it is only paper. No library call runs after setup(). The
// tables and the grid are 104 KB in PFMem, nothing is allocated after setup(),
// and the statics come to about 12 KB. The clocks are 32-bit integers that
// wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WetOnWet {
const char* NAME = "Wet-on-Wet";
const char* const KNOB_LABELS[4] = {"Wetness", "Blooms", "Tilt", "Tooth"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int GW = 32;
constexpr int GH = 64;
constexpr int NC = GW * GH;
constexpr int32_t TICK_US = 33333;
constexpr int MAXT = 8;
constexpr int PRE = 480;
constexpr int PMAX = 16383;
// water and pigment
constexpr int KW = 60;     // Q8 of a gap that crosses a wet edge in one step
constexpr int D0 = 3;      // the gap a dry edge ignores, before the grain adds to it
constexpr int DW = 1;      // and a wet one
constexpr int WC = 10;     // the film that runs downhill
constexpr int PCARRY = 236;  // Q8 of the pigment that rides a flow
constexpr int KD = 40;     // mixing between wet neighbours
constexpr int LIFT = 72;   // Q8 of a dry stain that new water takes back up
constexpr int WETD = 36;   // Q8 of density that wet paper adds
constexpr int SP = 150;    // brush speed, Q8 cells a step

// knobs, opening where the Lab opens them pulled into their ranges
float wetness = 0.0f;
float blooms = 2.0f;
float tilt = 0.0f;
float tooth = 0.06f;

int16_t SIN[256];   // Q14, 256 steps a turn
uint16_t RC[256];   // 65535 / w
uint16_t ABSB[1024];   // the share of light a glaze takes, Q12, for a density in 256ths up to 4
uint8_t nz[NC];     // 1 where a cell holds any glaze
uint8_t TC[NC];     // the grain at cell scale
uint8_t* TL = nullptr;   // the grain a LED sees
int8_t* TGX = nullptr;   // where it tilts
int8_t* TGY = nullptr;
// what each pigment absorbs in red, green, blue (Q8 of density a 1024 load makes)
const int AB[12] = {
  50, 400, 190,    // quinacridone rose
  420, 130, 70,    // phthalo blue-green
  110, 280, 520,   // burnt sienna
  330, 300, 160,   // indigo
};
const int PAPER[3] = {168, 150, 118};
// the most light a glaze can take: a deep glaze is dark, not black
const int CAP[3] = {158, 141, 111};

// the sheet
uint8_t w[NC];
uint8_t w0[NC];
uint16_t* Mo = nullptr;   // mobile pigment, four to a cell
uint16_t* Fx = nullptr;   // stain, four to a cell
int16_t* cd = nullptr;    // four values a cell, for the frame
uint32_t* WP = nullptr;   // where each LED reads the cell field: the cell and the sixteenths across it
int ampB = -1;
bool dirty = true;

bool ready = false;
int32_t acc = 0;
int now = 0, tickc = 0;
int wet16 = 512, bloom16 = 512, tilt16 = 0, tooth16 = 542;
int wT = 142, bR = 672, ld = 300, gateT = 0, gateS = 128, dT = 36, rdQ = 640, wd = 190, gq = 0, gx = 0, gy = 0;
int bOn = 0, bX = 0, bY = 0, bAng = 0, bCurv = 0, bLeft = 0, bK = 0, bP1 = 0, bP2 = 0, bMix = 0, bLoad = 0, bStep = 0;
uint8_t pathX[64], pathY[64];
int pN = 0;
int32_t pDue[8];
uint8_t pX[8], pY[8];
int nextStroke = 4, nextSponge = 240;
uint32_t tA = 0x2545f491u, tB = 0x9e3779b9u, tL = 0x51ed270bu, tM = 0xb5297a4du;
int tot = 0, totAcc = 0;

inline int hash2(int x, int y) {
  uint32_t h = (uint32_t)(x + 1013) * 0x27d4eb2du ^ (uint32_t)(y + 7919) * 0x165667b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return (int)((h ^ (h >> 16)) >> 24);
}

inline int total(int i) {
  const int j = i * 4;
  return Mo[j] + Mo[j + 1] + Mo[j + 2] + Mo[j + 3] + Fx[j] + Fx[j + 1] + Fx[j + 2] + Fx[j + 3];
}

// new water on dry paper takes back a share of what has stained it
inline void wake(int i, int lift) {
  const int j = i * 4;
  for (int k = 0; k < 4; k++) {
    const int l = (Fx[j + k] * lift) >> 8;
    Fx[j + k] -= (uint16_t)l;
    const int m = Mo[j + k] + l;
    Mo[j + k] = (uint16_t)(m > PMAX ? PMAX : m);
  }
}

// a cell with no water leaves its pigment where it is
inline void fix(int i) {
  const int j = i * 4;
  for (int k = 0; k < 4; k++) {
    if (Mo[j + k]) {
      const int f = Fx[j + k] + Mo[j + k];
      Fx[j + k] = (uint16_t)(f > PMAX ? PMAX : f);
      Mo[j + k] = 0;
    }
  }
}

inline void wetTo(int i, int v) {
  if (w[i] >= v) return;
  if (w[i] == 0) wake(i, LIFT);
  w[i] = (uint8_t)v;
}

// water and pigment across the edge between cell a and the cell b after it; g is the push of the slope along it, Q8
inline void edge(int a, int b, int g) {
  const int wa = w[a], wb = w[b];
  if ((wa | wb) == 0) return;
  const int diff = wa - wb;
  const int ad = diff < 0 ? -diff : diff;
  const int D = (wa && wb) ? DW : D0 + (((TC[a] + TC[b]) * dT) >> 9);
  int f = 0;
  if (ad > D) {
    const int t = ((ad - D) * KW) >> 8;
    f = diff < 0 ? -t : t;
  }
  if (g > 0) {
    const int ex = wa - WC;
    if (ex > 0) f += (ex * g) >> 8;
  } else if (g < 0) {
    const int ex = wb - WC;
    if (ex > 0) f -= (ex * -g) >> 8;
  }
  if (f != 0) {
    int src, dst;
    if (f > 0) {
      if (f > wa) f = wa;
      if (f > 255 - wb) f = 255 - wb;
      src = a;
      dst = b;
    } else {
      f = -f;
      if (f > wb) f = wb;
      if (f > 255 - wa) f = 255 - wa;
      src = b;
      dst = a;
    }
    if (f > 0) {
      const int ws = w[src];
      const int phi = (f * RC[ws] * PCARRY) >> 8;
      if (w[dst] == 0) wake(dst, LIFT);
      w[src] = (uint8_t)(ws - f);
      w[dst] = (uint8_t)(w[dst] + f);
      const int sj = src * 4, dj = dst * 4;
      for (int k = 0; k < 4; k++) {
        int mv = (Mo[sj + k] * phi) >> 16;
        if (mv) {
          const int room = PMAX - Mo[dj + k];
          if (mv > room) mv = room;
          Mo[sj + k] -= (uint16_t)mv;
          Mo[dj + k] += (uint16_t)mv;
        }
      }
      if (w[src] == 0) fix(src);
    }
  }
  const int wa2 = w[a], wb2 = w[b];
  if (wa2 && wb2) {
    const int mw = wa2 < wb2 ? wa2 : wb2;
    const int aj = a * 4, bj = b * 4;
    for (int k = 0; k < 4; k++) {
      const int d = (int)Mo[aj + k] - (int)Mo[bj + k];
      if (d) {
        const int t = ((d < 0 ? -d : d) * mw * KD) >> 16;
        if (t) {
          if (d > 0) {
            Mo[aj + k] -= (uint16_t)t;
            Mo[bj + k] += (uint16_t)t;
          } else {
            Mo[aj + k] += (uint16_t)t;
            Mo[bj + k] -= (uint16_t)t;
          }
        }
      }
    }
  }
}

inline void flow(int rev) {
  if (!rev) {
    for (int y = 0; y < GH; y++) for (int x = 0; x < GW - 1; x++) edge(y * GW + x, y * GW + x + 1, gx);
    for (int y = 0; y < GH - 1; y++) for (int x = 0; x < GW; x++) edge(y * GW + x, y * GW + x + GW, gy);
  } else {
    for (int y = GH - 1; y >= 0; y--) for (int x = GW - 2; x >= 0; x--) edge(y * GW + x, y * GW + x + 1, gx);
    for (int y = GH - 2; y >= 0; y--) for (int x = GW - 1; x >= 0; x--) edge(y * GW + x, y * GW + x + GW, gy);
  }
}

// water leaves the paper, faster at the rim of a wash; each cell reads its neighbours as the step found them
inline void dry(int tc) {
  for (int i = 0; i < NC; i++) w0[i] = w[i];
  for (int y = 0; y < GH; y++)
    for (int x = 0; x < GW; x++) {
      const int i = y * GW + x;
      const int wi = w0[i];
      if (wi == 0) continue;
      int nd = 0;
      if (x > 0 && w0[i - 1] == 0) nd++;
      if (x < GW - 1 && w0[i + 1] == 0) nd++;
      if (y > 0 && w0[i - GW] == 0) nd++;
      if (y < GH - 1 && w0[i + GW] == 0) nd++;
      const int e = (tc % 3 == 0 ? 1 : 0) + (nd > 0 ? 1 + (tc & 1) + (nd >> 1) : 0);
      if (wi <= e) {
        w[i] = 0;
        fix(i);
      } else w[i] = (uint8_t)(wi - e);
    }
}

// one eighth of the sheet a step loses a trace of its stain and is weighed
inline void wash(int slice) {
  int sum = slice == 0 ? 0 : totAcc;
  for (int y = slice; y < GH; y += 8)
    for (int i = y * GW; i < y * GW + GW; i++) {
      const int j = i * 4;
      for (int k = 0; k < 4; k++) {
        int v = Fx[j + k];
        if (v) {
          v -= (v >> 9) + 1;
          Fx[j + k] = (uint16_t)v;
        }
        sum += v + Mo[j + k];
      }
    }
  totAcc = sum;
  if (slice == 7) tot = sum;
}

inline void brushCell(int i, int fall) {
  int a = (bLoad * fall) >> 8;
  if (gateT > 0) {
    const int t = 128 + (((TC[i] - 128) * gateS) >> 8);
    int g = (t - gateT) * 6;
    g = g < 0 ? 0 : g > 256 ? 256 : g;
    a = (a * g) >> 8;
  }
  wetTo(i, (wT * fall) >> 8);
  if (a > 0) {
    const int j = i * 4;
    const int a2 = (a * bMix) >> 8;
    int m = Mo[j + bP1] + a - a2;
    Mo[j + bP1] = (uint16_t)(m > PMAX ? PMAX : m);
    if (a2) {
      m = Mo[j + bP2] + a2;
      Mo[j + bP2] = (uint16_t)(m > PMAX ? PMAX : m);
    }
  }
}

inline void bloomCell(int i, int fall) {
  wetTo(i, (wd * fall) >> 8);
  if (fall > 96) {
    const int j = i * 4;
    for (int k = 0; k < 4; k++) {
      const int l = (Fx[j + k] * 150) >> 8;
      Fx[j + k] -= (uint16_t)l;
      const int m = Mo[j + k] + l;
      Mo[j + k] = (uint16_t)(m > PMAX ? PMAX : m);
    }
  }
}

inline void liftCell(int i, int fall) {
  const int keep = 256 - ((fall * 190) >> 8);
  const int j = i * 4;
  for (int k = 0; k < 4; k++) {
    Fx[j + k] = (uint16_t)((Fx[j + k] * keep) >> 8);
    Mo[j + k] = (uint16_t)((Mo[j + k] * keep) >> 8);
  }
  const int wk = 256 - ((fall * 150) >> 8);
  w[i] = (uint8_t)((w[i] * wk) >> 8);
}

// the cells under a round dab at (bx, by), Q8 cells, radius rr, Q8 cells, with their falloff 0..256; mode 0 brush, 1 drop, 2 sponge
inline void disc(int bx, int by, int rr, int mode) {
  const int cx = bx >> 8, cy = by >> 8, fx = bx & 255, fy = by & 255;
  const int rr2 = rr * rr;
  const int inv = 16777216 / rr2;
  const int R = (rr >> 8) + 1;
  for (int oy = -R; oy <= R; oy++) {
    const int y = cy + oy;
    if (y < 0 || y >= GH) continue;
    const int ey = (oy << 8) - fy;
    const int ey2 = ey * ey;
    if (ey2 >= rr2) continue;
    for (int ox = -R; ox <= R; ox++) {
      const int x = cx + ox;
      if (x < 0 || x >= GW) continue;
      const int ex = (ox << 8) - fx;
      const int d2 = ex * ex + ey2;
      if (d2 >= rr2) continue;
      const int fall = 256 - ((d2 * inv) >> 16);
      if (mode == 0) brushCell(y * GW + x, fall);
      else if (mode == 1) bloomCell(y * GW + x, fall);
      else liftCell(y * GW + x, fall);
    }
  }
}

inline void begin() {
  int bx = 0, by = 0, bt = 0x7fffffff;
  for (int c = 0; c < 3; c++) {
    const int x = (int)(esp_random() >> 27);
    const int y = (int)(esp_random() >> 26);
    const int t = total(y * GW + x);
    if (t < bt) {
      bt = t;
      bx = x;
      by = y;
    }
  }
  bX = (bx << 8) + (int)(esp_random() >> 24);
  bY = (by << 8) + (int)(esp_random() >> 24);
  bAng = (int)(esp_random() >> 16);
  bCurv = (int)(esp_random() >> 23) - 256;
  bLeft = 16 + (int)(esp_random() >> 27);
  bP1 = (int)(esp_random() >> 30);
  const uint32_t r = esp_random();
  if ((r >> 24) < 90u) {
    bP2 = (bP1 + 1 + (int)((r >> 8) % 3u)) & 3;
    bMix = 96 + (int)((r >> 16) & 127u);
  } else {
    bP2 = bP1;
    bMix = 0;
  }
  bLoad = (ld * (192 + (int)(esp_random() >> 25))) >> 8;
  bStep = (bLoad * 150) / (bLeft * 256);
  bK = 0;
  bOn = 1;
}

// the stroke is done: a clear drop or two will land on it while the paint is half dry, and the hand rests longer the heavier the sheet
inline void finish() {
  bOn = 0;
  const int n = (bloom16 * 2 + (int)(esp_random() >> 22)) >> 10;
  for (int k = 0; k < n; k++) {
    const int q = (int)(esp_random() % (uint32_t)(bK > 0 ? bK : 1));
    const int due = now + 70 + (int)(esp_random() >> 25);
    if (pN < 8) {
      pDue[pN] = due;
      pX[pN] = pathX[q];
      pY[pN] = pathY[q];
      pN++;
    }
  }
  const int pm = tot >> 11;
  const int heavy = pm > 190 ? (pm - 190) * 4 : 0;
  nextStroke = now + 14 + (int)(esp_random() >> 26) + heavy;
}

inline void stroke() {
  bAng = (bAng + bCurv) & 0xffff;
  const int ix = bAng >> 8;
  bX += (SIN[(ix + 64) & 255] * SP) >> 14;
  bY += (SIN[ix] * SP) >> 14;
  disc(bX, bY, bR, 0);
  if (bK < 64) {
    const int x = bX >> 8, y = bY >> 8;
    pathX[bK] = (uint8_t)(x < 0 ? 0 : x >= GW ? GW - 1 : x);
    pathY[bK] = (uint8_t)(y < 0 ? 0 : y >= GH ? GH - 1 : y);
    bK++;
  }
  bLoad -= bStep;
  if (bLoad < 0) bLoad = 0;
  bLeft--;
  const bool out = bX < -1536 || bX > (GW + 6) * 256 || bY < -1536 || bY > (GH + 6) * 256;
  if (bLeft <= 0 || out) finish();
}

inline void sponge() {
  int bx = 0, by = 0, bt = -1;
  for (int c = 0; c < 3; c++) {
    const int x = (int)(esp_random() >> 27);
    const int y = (int)(esp_random() >> 26);
    const int t = total(y * GW + x);
    if (t > bt) {
      bt = t;
      bx = x;
      by = y;
    }
  }
  const int rr = 768 + ((int)(esp_random() >> 27) << 5);
  disc((bx << 8) + 128, (by << 8) + 128, rr, 2);
  const int pm = tot >> 11;
  const int heavy = pm > 190 ? (pm - 190) : 0;
  nextSponge = now + 120 + (int)(esp_random() >> 24) - (heavy > 100 ? 100 : heavy);
}

inline void tick() {
  const int tc = tickc;
  tickc = tc + 1;
  now = tc;
  tA += 91u * (uint32_t)TICK_US;
  tB += 53u * (uint32_t)TICK_US;
  tL += 71u * (uint32_t)TICK_US;
  tM += 29u * (uint32_t)TICK_US;
  // the slope: mostly down the panel, swaying a little either side
  const int sway = (SIN[tA >> 24] * 3 + SIN[tB >> 24] * 2) >> 2;
  gx = (gq * ((sway * 11) >> 4)) >> 14;
  gy = (gq * 13000) >> 14;

  if (bOn) stroke();
  else if (tc >= nextStroke) begin();
  for (int n = 0; n < pN;) {
    if (tc >= pDue[n]) {
      disc(((int)pX[n] << 8) + 128, ((int)pY[n] << 8) + 128, rdQ, 1);
      pN--;
      pDue[n] = pDue[pN];
      pX[n] = pX[pN];
      pY[n] = pY[pN];
    } else n++;
  }
  if (tc >= nextSponge) sponge();
  flow(tc & 1);
  dry(tc);
  wash(tc & 7);
  dirty = true;
}

inline void readKnobs() {
  wet16 = (int)((wetness + 1.0f) * 512.0f);
  bloom16 = (int)(blooms * 256.0f);
  tilt16 = (int)(tilt * 1024.0f);
  tooth16 = (int)((tooth + 1.0f) * 512.0f);
  wT = 30 + ((wet16 * 225) >> 10);
  bR = 256 + wet16;
  ld = wet16 < 512 ? 700 - ((wet16 * 400) >> 9) : 300 - (((wet16 - 512) * 140) >> 9);
  gateT = wet16 < 400 ? ((400 - wet16) * 100) / 400 : 0;
  gateS = 192 + (tooth16 >> 3);
  dT = 2 + ((tooth16 * 40) >> 10);
  rdQ = 448 + ((bloom16 * 768) >> 10);
  wd = 170 + ((bloom16 * 85) >> 10);
  gq = (tilt16 * 250) >> 10;
}

void setup() {
  // sine in Q14, 256 steps a turn: Bhaskara's rational sine, integers only
  for (int i = 0; i < 256; i++) {
    const int h = i & 127;
    const int u = h * (128 - h);
    const int s = (16384 * 16 * u) / (81920 - 4 * u);
    SIN[i] = (int16_t)(i < 128 ? s : -s);
  }
  RC[0] = 0;
  for (int i = 1; i < 256; i++) RC[i] = (uint16_t)(65535 / i);
  for (int i = 0; i < 1024; i++) ABSB[i] = (uint16_t)((1.0f - expf(-(float)i / 256.0f)) * 4096.0f + 0.5f);

  TL = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  TGX = (int8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  TGY = (int8_t*)PFMem::alloc(FRAME_W * FRAME_H);
  Mo = (uint16_t*)PFMem::alloc(NC * 4 * sizeof(uint16_t));
  Fx = (uint16_t*)PFMem::alloc(NC * 4 * sizeof(uint16_t));
  cd = (int16_t*)PFMem::alloc(NC * 4 * sizeof(int16_t));
  WP = (uint32_t*)PFMem::alloc(FRAME_W * FRAME_H * sizeof(uint32_t));
  for (int i = 0; i < NC * 4; i++) {
    Mo[i] = 0;
    Fx[i] = 0;
  }
  for (int i = 0; i < NC; i++) {
    w[i] = 0;
    w0[i] = 0;
  }

  // the paper's grain: one hashed value for each LED, blurred, with a coarse swell under it
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int fine = (hash2(x, y) * 2 + hash2(x - 1, y) + hash2(x + 1, y) + hash2(x, y - 1) + hash2(x, y + 1)) / 6;
      const int gx4 = x >> 2, gy4 = y >> 2, fx = x & 3, fy = y & 3;
      const int a = hash2(gx4, gy4 + 600), b = hash2(gx4 + 1, gy4 + 600), c = hash2(gx4, gy4 + 601), d = hash2(gx4 + 1, gy4 + 601);
      const int coarse = ((a * (4 - fx) + b * fx) * (4 - fy) + (c * (4 - fx) + d * fx) * fy) >> 4;
      const int t = (fine * 3 + coarse) >> 2;
      const int v = 128 + (((t - 128) * 7) >> 2);
      TL[y * FRAME_W + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
  // where the grain tilts: edges of paint bend to follow it
  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int xl = x > 0 ? x - 1 : x, xr = x < FRAME_W - 1 ? x + 1 : x, yu = y > 0 ? y - 1 : y, yd = y < FRAME_H - 1 ? y + 1 : y;
      TGX[y * FRAME_W + x] = (int8_t)((TL[y * FRAME_W + xr] - TL[y * FRAME_W + xl]) >> 1);
      TGY[y * FRAME_W + x] = (int8_t)((TL[yd * FRAME_W + x] - TL[yu * FRAME_W + x]) >> 1);
    }
  for (int y = 0; y < GH; y++)
    for (int x = 0; x < GW; x++) {
      const int i = y * 2 * FRAME_W + x * 2;
      const int t = (TL[i] + TL[i + 1] + TL[i + FRAME_W] + TL[i + FRAME_W + 1]) >> 2;
      const int v = 128 + ((t - 128) * 2);
      TC[y * GW + x] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
    }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wetness, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &blooms, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tilt, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &tooth, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  if (!ready) {
    ready = true;
    for (int i = 0; i < PRE; i++) tick();
  }
  acc += (int32_t)(dt * 1000000.0f + 0.5f);
  int n = 0;
  while (acc >= TICK_US && n < MAXT) {
    acc -= TICK_US;
    tick();
    n++;
  }
  if (acc > TICK_US) acc = TICK_US;
}

// each cell's glaze as the light it takes from the paper in red, green and blue (Q4), and the share of it the granulating pigments take, Q8
inline void cells() {
  for (int i = 0; i < NC; i++) {
    const int j = i * 4, o = i * 4;
    const int c0 = Mo[j] + Fx[j], c1 = Mo[j + 1] + Fx[j + 1], c2 = Mo[j + 2] + Fx[j + 2], c3 = Mo[j + 3] + Fx[j + 3];
    const int wdn = (w[i] * WETD) >> 8;
    int d = (((c0 * AB[0] + c1 * AB[3]) + (c2 * AB[6] + c3 * AB[9])) >> 10) + wdn;
    const int a0 = (PAPER[0] * ABSB[d > 1023 ? 1023 : d]) >> 8;
    d = (((c0 * AB[1] + c1 * AB[4]) + (c2 * AB[7] + c3 * AB[10])) >> 10) + wdn;
    const int a1 = (PAPER[1] * ABSB[d > 1023 ? 1023 : d]) >> 8;
    d = (((c0 * AB[2] + c1 * AB[5]) + (c2 * AB[8] + c3 * AB[11])) >> 10) + wdn;
    const int a2 = (PAPER[2] * ABSB[d > 1023 ? 1023 : d]) >> 8;
    const int gr = c2 + c3, all = c0 + c1 + gr;
    cd[o] = (int16_t)a0;
    cd[o + 1] = (int16_t)a1;
    cd[o + 2] = (int16_t)a2;
    cd[o + 3] = (int16_t)(all ? (gr << 8) / all : 0);
    nz[i] = (a0 | a1 | a2) ? 1 : 0;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  // the glazes change only when a step has run
  if (dirty) {
    cells();
    dirty = false;
  }
  const int aG = (tooth16 * 4) >> 4;
  const int aS = tooth16 >> 4;
  const int pS = tooth16 >> 3;
  const int amp = 4 + (tooth16 >> 4);
  const int pR = tooth16 >> 2;
  // a lamp low over the sheet turns slowly round it, so the relief of the paper catches light on one side and then another
  const int la = (int)((tL >> 24) + (uint32_t)((SIN[tM >> 24] * 24) >> 14)) & 255;
  const int kx = ((SIN[(la + 64) & 255] >> 6) * pR) >> 8, ky = ((SIN[la] >> 6) * pR) >> 8;
  const int R4 = GW * 4;
  if (ampB != amp) {
    // where each LED reads the cell field, bent by the grain: the cell and the sixteenths across it, rebuilt when Tooth turns
    ampB = amp;
    const int XM = (GW - 1) * 16, YM = (GH - 1) * 16;
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) {
        const int t = y * FRAME_W + x;
        int u = (x << 3) - 4 + ((TGX[t] * amp) >> 8);
        int v = (y << 3) - 4 + ((TGY[t] * amp) >> 8);
        u = u < 0 ? 0 : u > XM ? XM : u;
        v = v < 0 ? 0 : v > YM ? YM : v;
        int cx = u >> 4, cy = v >> 4;
        int fx = u & 15, fy = v & 15;
        if (cx == GW - 1) { cx--; fx = 16; }
        if (cy == GH - 1) { cy--; fy = 16; }
        WP[t] = (uint32_t)((cy * GW + cx) | (fx << 11) | (fy << 16));
      }
  }
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      const int t = y * FRAME_W + x;
      const uint32_t pk = WP[t];
      const int fx = (int)((pk >> 11) & 31u), fy = (int)((pk >> 16) & 31u);
      const int ci = (int)(pk & 2047u);
      const int tl = TL[t];
      const int shade = 256 + (((tl - 128) * pS + TGX[t] * kx + TGY[t] * ky) >> 8);
      if (!(nz[ci] | nz[ci + 1] | nz[ci + GW] | nz[ci + GW + 1])) {
        PFCanvas::setPixel(x, y, (uint8_t)((PAPER[0] * shade) >> 8), (uint8_t)((PAPER[1] * shade) >> 8), (uint8_t)((PAPER[2] * shade) >> 8));
        continue;
      }
      const int16_t* q = cd + ci * 4;
      const int gx16 = 16 - fx, gy16 = 16 - fy;
      const int w00 = gx16 * gy16, w10 = fx * gy16, w01 = gx16 * fy, w11 = fx * fy;
      const int aR = (q[0] * w00 + q[4] * w10 + q[R4] * w01 + q[R4 + 4] * w11) >> 8;
      const int aGr = (q[1] * w00 + q[5] * w10 + q[R4 + 1] * w01 + q[R4 + 5] * w11) >> 8;
      const int aB = (q[2] * w00 + q[6] * w10 + q[R4 + 2] * w01 + q[R4 + 6] * w11) >> 8;
      const int phi = (q[3] * w00 + q[7] * w10 + q[R4 + 3] * w01 + q[R4 + 7] * w11) >> 8;
      // the grain deepens a glaze in the hollows and thins it on the peaks, most for the granulating share
      int mod = 256 + (((tl - 128) * (aS + (((aG - aS) * phi) >> 8))) >> 7);
      mod = mod < 0 ? 0 : mod;
      int tr = (aR * mod) >> 12, tg = (aGr * mod) >> 12, tb = (aB * mod) >> 12;
      tr = tr > CAP[0] ? CAP[0] : tr;
      tg = tg > CAP[1] ? CAP[1] : tg;
      tb = tb > CAP[2] ? CAP[2] : tb;
      PFCanvas::setPixel(x, y, (uint8_t)(((PAPER[0] - tr) * shade) >> 8), (uint8_t)(((PAPER[1] - tg) * shade) >> 8), (uint8_t)(((PAPER[2] - tb) * shade) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace WetOnWet
