// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Siphonophore
// Author:  patternflow-lab
// Lineage: the anatomy of a physonect siphonophore, a gas float over a swimming stem of paired nectophores over a feeding stem of cormidia (Ernst Haeckel, Report on the Siphonophorae, 1888); the picture original, pattern round 363
// Twin:    incoming/pattern-study/patterns/siphonophore.js (the JavaScript is the source of truth)
//
// The device's copy of Siphonophore, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. The colony is moved in 1/60 s steps, a frame running as many steps as the
// time since the last one holds. A step moves 7 bells, 14 tentacle fronts, 72 flecks
// of snow and up to 12 plankton clouds, a few hundred integer operations. A frame
// clears a 24576 byte colour buffer and draws into it: the stem as 117 short lines,
// 7 bells and 8 zooids as shaded ellipses, 14 tentacles as a line a node with a dab
// a LED along it, and the plankton clouds as soft ellipses shaded two LEDs across
// and two down at a time. Then one pass writes the 8192 LEDs. No libm call runs after
// setup(). Nothing is allocated after it. The colour buffer comes from PFMem in
// setup(), 24 KB, and the statics are 10.5 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Siphonophore {
const char* NAME = "Siphonophore";
const char* const KNOB_LABELS[4] = {"Pulse", "Reach", "Coil", "Stir"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP_US = 16667;  // the colony is moved sixty times a second whatever the frame rate is
constexpr int NB = 7;           // swimming bells
constexpr int NC = 8;           // cormidia, the feeding units
constexpr int NT = 14;          // tentacles, two on each of the first seven cormidia
constexpr int TK = 10;          // a tentacle is drawn through TK + 1 nodes
constexpr int NS = 72;          // flecks of marine snow
constexpr int NSP = 12;         // clouds of glowing plankton alive at most
constexpr int PNY = 8 * 256;    // the float
constexpr int NY0 = 16 * 256;   // the first bell
constexpr int BP = 1536;        // the pitch of the bells, 6 LEDs
constexpr int CY0 = 60 * 256;   // the first cormidium
constexpr int CP = 1280;        // the pitch of the cormidia, 5 LEDs
constexpr int IDLE = -7 * 256;  // a tentacle front that is not running

// knobs, opening where the Lab opens them
float kPulse = 0.0f;
float kReach = 2.0f;
float kCoil = 0.0f;
float kStir = 0.06f;

// ---------------------------------------------------------------- tables
static int16_t SIN[4096];  // Q14, 4096 steps a turn (Bhaskara's rational formula)
static uint8_t RIM[64];    // a bell by the square of its distance from the middle
static uint8_t BLOB[64];   // a round soft blob by the square of its distance
static uint8_t BUMP[64];   // the lamp's pool of light by distance, and the bloom round the stem
static int16_t ENV[130];   // the stem is straight in the swimming section and winds in the feeding section

// ---------------------------------------------------------------- state
static bool inited = false;
static int acc = 0;
static uint32_t xs = 1;
static int stp = 0;
static uint32_t m[12] = {0xf0000000u, 0xe0000000u, 0x70000000u, 0x10000000u, 0x50000000u, 0xa0000000u,
                         0x20000000u, 0x90000000u, 0x60000000u, 0xd0000000u, 0x40000000u, 0x30000000u};
static uint32_t th = 0x2000000u;
static uint32_t tp[NT];
static int32_t WV[4] = {0, 62 * 256, 0, 256};
static int32_t WT[4] = {0, 62 * 256, 0, 256};
static int16_t WR[4] = {200, 300, 400, 500};
static int16_t cc[NB];
static uint8_t cA[NB];
static int16_t cT[NB];
static int pT = 40, esc = -1, evt = 3200, vel = 0;
static int32_t fk[NT];
static int16_t CS[NT];
static int16_t gz[NC];
static int sT = 300, hf = 0;
static int32_t SX[NS], SYv[NS];
static uint8_t SZ[NS];
static int32_t PXs[NSP], PYs[NSP];
static int16_t PAs[NSP], PLs[NSP], PRs[NSP];
static uint8_t PKs[NSP];
static uint16_t PIs[NSP];
static int spH = 0, spA = 0;
static int sway = 0, bob = 0, A = 0, Am = 0, dk = 0, dkm = 0;
static uint32_t psi = 0;
static int ly = 60, liw = 400, sq = 0, tr = 0, px = 0, pz = 0;
static uint8_t* FB = nullptr;
static int pK = 128, rK = 128, uK = 96, qK = 136;  // the knobs this frame, 0..256

static uint32_t rnd() {
  uint32_t x = xs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  xs = x;
  return x;
}

// ---------------------------------------------------------------- the stem
// where the stem is at row yq (Q8): x in px, and the depth in pz (positive is toward the viewer)
static void stemAt(int yq) {
  const uint32_t ph = th + (uint32_t)yq * (uint32_t)dkm;
  const int a = (Am * ENV[yq >> 8]) >> 8;
  px = 8192 + sway + ((a * SIN[ph >> 20]) >> 14);
  pz = (a * SIN[((ph >> 20) + 1024) & 4095]) >> 14;
}

// the colony bobs, and stretches below the float when it jets
static int sy(int yq) {
  return yq + bob + ((yq * sq) >> 8);
}

static int lampF(int yq) {
  int d = (yq >> 8) - ly;
  if (d < 0) d = -d;
  int i = (d * liw) >> 8;
  if (i > 63) i = 63;
  return 96 + ((159 * BUMP[i]) >> 8);
}

// ---------------------------------------------------------------- the sim
static void firePulse(bool all) {
  const int dW = 6 - ((pK * 6) >> 8);
  const int nf = all ? NB : 2 + ((pK * 3) >> 8);
  for (int i = 0; i < nf; i++) cT[i] = (int16_t)(i * dW + 1);
}

static void strike(int j) {
  fk[j] = (TK + 1) * 256;
  CS[j] = 255;
  hf += 70;
  if (hf > 140) hf = 140;
}

static void stepSim() {
  stp++;
  m[0] += 1747000u;
  m[1] += 3110000u;
  m[2] += 1256000u;
  m[3] += 805000u;
  m[4] += 2170000u;
  m[5] += 3630000u;
  m[6] += 1520000u;
  m[7] += 2470000u;
  m[8] += 1130000u;
  m[9] += 2890000u;
  m[10] += 1390000u;
  m[11] += 1010000u;
  th += (uint32_t)(3000000 + ((SIN[m[8] >> 20] * 4296) >> 6));
  for (int t = 0; t < NT; t++) tp[t] += (uint32_t)(2300000 + t * 260000 + ((SIN[m[9] >> 20] * 1953) >> 6));
  // four wanderers that go to a new place now and then and never come back the same way
  for (int w = 0; w < 4; w++) {
    if (--WR[w] <= 0) {
      const uint32_t r = rnd();
      WR[w] = (int16_t)(160 + (int)((r >> 8) % 360u));
      const int f = (int)(r & 255u);
      WT[w] = w == 0 ? (f - 128) * 22 : w == 1 ? (8 + ((f * 112) >> 8)) * 256 : w == 2 ? (f - 128) * 12 : 150 + ((f * 190) >> 8);
    }
    const int d = WT[w] - WV[w];
    WV[w] += (d >> 8) + (d > 0 ? 1 : 0);
  }
  sway = ((SIN[m[0] >> 20] * 1024) >> 14) + ((SIN[m[1] >> 20] * 512) >> 14) + WV[0];
  bob = ((SIN[m[10] >> 20] * 768) >> 14) + WV[2];
  Am = (A * ((((256 + ((SIN[m[2] >> 20] * 60) >> 14)) * WV[3]) >> 8))) >> 8;
  dkm = (dk * (256 + ((SIN[m[11] >> 20] * 40) >> 14))) >> 8;
  psi = (uint32_t)(SIN[m[7] >> 20] * 32768);
  ly = (WV[1] >> 8) + ((SIN[m[4] >> 20] * 12 + SIN[m[5] >> 20] * 8) >> 14);
  liw = 16384 / (38 + ((SIN[m[6] >> 20] * 14) >> 14));

  // the swimming bells
  pT--;
  if (esc < 0 && pT <= 0) {
    firePulse(false);
    const int T = 330 - ((pK * 268) >> 8);
    pT = (T * (160 + (int)(rnd() & 191u))) >> 8;
  }
  evt--;
  if (esc < 0 && evt <= 0) {
    esc = 75;
    evt = 2700 + (int)(rnd() % 4200u);
    for (int j = 0; j < NT; j++) CS[j] = 255;
    hf = 140;
  }
  if (esc >= 0) {
    if (esc == 75 || esc == 53 || esc == 31) firePulse(true);
    if (--esc < 0) esc = -1;
  }
  int kick = 0;
  for (int i = 0; i < NB; i++) {
    if (cT[i] > 0 && --cT[i] == 0) cA[i] = 3;
    const int c0 = cc[i];
    int c = c0;
    if (cA[i] > 0) {
      cA[i]--;
      c += 100;
      if (c > 255) c = 255;
    } else if (c > 0) {
      c -= (c >> 3) + 1;
      if (c < 0) c = 0;
    }
    cc[i] = (int16_t)c;
    if (c > c0) kick += c - c0;
  }
  int v = vel + ((kick * (2 + (pK >> 6))) >> 8);
  v -= v >> 5;
  if (v > 400) v = 400;
  vel = v;
  sq = ((v * 7) >> 5) + ((pK * 14) >> 8);
  tr = v * 16;

  // the tentacles
  sT--;
  if (sT <= 0) {
    const int u2 = 256 - qK;
    const int I = 40 + ((u2 * u2 * 2400) >> 16);
    sT = (I * (160 + (int)(rnd() & 191u))) >> 8;
    const int j = (int)(rnd() % (uint32_t)NT);
    strike(j);
  }
  if (hf > 0) hf -= (hf >> 4) + 1;
  for (int j = 0; j < NT; j++) {
    const int f0 = fk[j];
    if (f0 > IDLE) {
      const int f1 = f0 - 128;
      fk[j] = f1;
      if (f0 > 0 && f1 <= 0) gz[j >> 1] = 255;
    }
    const int c = CS[j];
    if (c > 0) CS[j] = (int16_t)(c - (c >> 6) - 1);
  }
  for (int j = 0; j < NC; j++) {
    const int g = gz[j];
    if (g > 0) gz[j] = (int16_t)(g - (g >> 4) - 1);
  }

  // clouds of plankton the colony stirs up swell and fade blue here and there
  spA += 6 + (qK >> 3) + (v >> 2);
  while (spA >= 256) {
    spA -= 256;
    int i = spH;
    int n = 0;
    while (n < NSP && PAs[i] < PLs[i]) {
      i = i + 1 == NSP ? 0 : i + 1;
      n++;
    }
    if (n == NSP) {
      spA = 255;
      break;
    }
    const uint32_t r = rnd();
    const uint32_t r2 = rnd();
    spH = i + 1 == NSP ? 0 : i + 1;
    PXs[i] = (int32_t)((r >> 4) % (uint32_t)(W * 256));
    PYs[i] = (int32_t)((r2 >> 4) % (uint32_t)(H * 256));
    const int life = 90 + (int)(r & 63u) + (int)((r2 & 63u) << 1);
    PAs[i] = 0;
    PLs[i] = (int16_t)life;
    PKs[i] = (uint8_t)(84 + (int)((r >> 24) & 63u));
    PRs[i] = (int16_t)(1280 + (int)(r2 >> 24) * 12);
    PIs[i] = (uint16_t)(65536 / (life >> 1));
  }
  for (int i = 0; i < NSP; i++) {
    if (PAs[i] < PLs[i]) PAs[i]++;
  }

  // the marine snow falls past while the colony climbs
  for (int i = 0; i < NS; i++) {
    const int z = SZ[i];
    const int dn = z == 0 ? 6 : z == 1 ? 11 : 19;
    const int vk = z == 0 ? 256 : z == 1 ? 384 : 640;
    int y = SYv[i] + dn + ((v * vk) >> 8);
    int x = SX[i] + ((SIN[m[3] >> 20] * (z + 1)) >> 11);
    if (y >= H * 256) {
      y -= H * 256;
      x = (int)((rnd() >> 8) % (uint32_t)W) * 256;
    }
    if (x < 0) x += W * 256;
    if (x >= W * 256) x -= W * 256;
    SX[i] = x;
    SYv[i] = y;
  }
}

// ---------------------------------------------------------------- draw
static inline void add(int i, int r, int g, int b) {
  int v = FB[i] + r;
  FB[i] = (uint8_t)(v > 255 ? 255 : v);
  v = FB[i + 1] + g;
  FB[i + 1] = (uint8_t)(v > 255 ? 255 : v);
  v = FB[i + 2] + b;
  FB[i + 2] = (uint8_t)(v > 255 ? 255 : v);
}

// one anti-aliased dab of colour, a quarter-LED accurate
static void dab(int X, int Y, int r, int g, int b) {
  const int ix = X >> 8, iy = Y >> 8;
  if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) return;
  const int fx = X & 255, fy = Y & 255;
  const int gx = 256 - fx, gy = 256 - fy;
  const int w0 = (gx * gy) >> 8, w1 = (fx * gy) >> 8, w2 = (gx * fy) >> 8, w3 = (fx * fy) >> 8;
  const int i = (iy * W + ix) * 3;
  add(i, (r * w0) >> 8, (g * w0) >> 8, (b * w0) >> 8);
  add(i + 3, (r * w1) >> 8, (g * w1) >> 8, (b * w1) >> 8);
  add(i + W * 3, (r * w2) >> 8, (g * w2) >> 8, (b * w2) >> 8);
  add(i + W * 3 + 3, (r * w3) >> 8, (g * w3) >> 8, (b * w3) >> 8);
}

// a soft line, a dab every half LED
static void seg(int x0, int y0, int x1, int y1, int r, int g, int b) {
  const int dx = x1 - x0, dy = y1 - y0;
  const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  int n = (ax > ay ? ax : ay) >> 7;
  if (n < 1) n = 1;
  if (n > 40) n = 40;
  const int sx = dx / n, sy2 = dy / n;
  r >>= 1;
  g >>= 1;
  b >>= 1;
  int x = x0, y = y0;
  for (int k = 0; k <= n; k++) {
    dab(x, y, r, g, b);
    x += sx;
    y += sy2;
  }
}

// a soft line, a dab every LED and half a dab at each end, so the line is as bright as the one above
static void seg1(int x0, int y0, int x1, int y1, int r, int g, int b) {
  const int dx = x1 - x0, dy = y1 - y0;
  const int ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  int n = ((ax > ay ? ax : ay) + 255) >> 8;
  if (n < 1) n = 1;
  if (n > 40) n = 40;
  const int sx = dx / n, sy2 = dy / n;
  const int hr = r >> 1, hg = g >> 1, hb = b >> 1;
  int x = x0, y = y0;
  dab(x, y, hr, hg, hb);
  for (int k = 1; k < n; k++) {
    x += sx;
    y += sy2;
    dab(x, y, r, g, b);
  }
  dab(x1, y1, hr, hg, hb);
}

// an ellipse shaded by a table of the squared distance, hw and hh half its width and height, Q8
static void ell(int X, int Y, int hw, int hh, const uint8_t* tbl, int asym, int r, int g, int b) {
  const int rf = asym ? 300 : 290;  // the bell table is empty past 1.15 radii, and the blob is under 20 of 255 past 1.1
  const int rx = (hw * rf) >> 8, ry = (hh * rf) >> 8;
  int x0 = (X - rx) >> 8, x1 = (X + rx) >> 8, y0 = (Y - ry) >> 8, y1 = (Y + ry) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const int iw = 16777216 / hw, ih = 16777216 / hh;
  for (int y = y0; y <= y1; y++) {
    const int v = (((y << 8) - Y) * ih) >> 16;
    const int v2 = v * v;
    const int k = (asym && v < 0) ? 256 + ((-v * asym) >> 8) : 256;
    for (int x = x0; x <= x1; x++) {
      int u = (((x << 8) - X) * iw) >> 16;
      if (k != 256) u = (u * k) >> 8;
      const int idx = (u * u + v2) >> 11;
      if (idx > 63) continue;
      int t = tbl[idx];
      if (t == 0) continue;
      if (asym && v > 0) {
        t = (t * (256 + (v >> 2))) >> 8;
        if (t > 255) t = 255;
      }
      add((y * W + x) * 3, (r * t) >> 8, (g * t) >> 8, (b * t) >> 8);
    }
  }
}

// a big soft ellipse shaded two LEDs across and two down at a time, for the plankton
static void ell2(int X, int Y, int hw, int hh, const uint8_t* tbl, int r, int g, int b) {
  const int rx = (hw * 290) >> 8, ry = (hh * 290) >> 8;
  int x0 = ((X - rx) >> 8) & ~1, x1 = ((X + rx) >> 8) | 1, y0 = ((Y - ry) >> 8) & ~1, y1 = ((Y + ry) >> 8) | 1;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const int iw = 16777216 / hw, ih = 16777216 / hh;
  for (int y = y0; y < y1; y += 2) {
    const int v = ((((y << 8) + 128) - Y) * ih) >> 16;
    const int v2 = v * v;
    for (int x = x0; x < x1; x += 2) {
      const int u = ((((x << 8) + 128) - X) * iw) >> 16;
      const int idx = (u * u + v2) >> 11;
      if (idx > 63) continue;
      const int t = tbl[idx];
      if (t == 0) continue;
      const int cr = (r * t) >> 8, cg = (g * t) >> 8, cb = (b * t) >> 8;
      const int i = (y * W + x) * 3;
      add(i, cr, cg, cb);
      add(i + 3, cr, cg, cb);
      add(i + W * 3, cr, cg, cb);
      add(i + W * 3 + 3, cr, cg, cb);
    }
  }
}

// each bell, zooid and tentacle has its own slow swell of light, 100 to 255 of 255
static inline int swell(uint32_t ph) {
  return 178 + ((SIN[ph >> 20] * 77) >> 14);
}

// the near side of the helix is bright, the far side dim
static inline int depthF(int z) {
  const int v = 180 + ((z * 12) >> 10);
  return v < 100 ? 100 : v > 255 ? 255 : v;
}

void setup() {
  for (int i = 0; i < 2048; i++) {
    const int q = i * (2048 - i);
    const int v = (int)(((int64_t)262144 * q) / (20971520 - 4 * q));
    SIN[i] = (int16_t)v;
    SIN[i + 2048] = (int16_t)(-v);
  }
  for (int i = 0; i < 64; i++) {
    const int d = i * 8;
    int v;
    if (d <= 120) v = 52 + ((d * 20) >> 8);
    else if (d <= 232) v = 61 + ((d - 120) * 194) / 112;
    else if (d <= 340) v = 255 - ((d - 232) * 255) / 108;
    else v = 0;
    RIM[i] = (uint8_t)v;
    const int t = 256 - i * 4;
    const int bv = (t * t) >> 8;
    BLOB[i] = (uint8_t)(bv > 255 ? 255 : bv);
    const int tb = 64 - i;
    BUMP[i] = (uint8_t)((tb * tb * 255) >> 12);
  }
  for (int y = 0; y < 130; y++) {
    const int v = y <= 16 ? 36 : 36 + (((y - 16) * 7) >> 1);
    ENV[y] = (int16_t)(v > 256 ? 256 : v);
  }

  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (FB) memset(FB, 0, W * H * 3);
  inited = false;
  acc = 0;
  stp = 0;
  static const uint32_t M0[12] = {0xf0000000u, 0xe0000000u, 0x70000000u, 0x10000000u, 0x50000000u, 0xa0000000u,
                                  0x20000000u, 0x90000000u, 0x60000000u, 0xd0000000u, 0x40000000u, 0x30000000u};
  for (int i = 0; i < 12; i++) m[i] = M0[i];
  th = 0x2000000u;
  WV[0] = 0; WV[1] = 62 * 256; WV[2] = 0; WV[3] = 256;
  WT[0] = 0; WT[1] = 62 * 256; WT[2] = 0; WT[3] = 256;
  WR[0] = 200; WR[1] = 300; WR[2] = 400; WR[3] = 500;
  for (int i = 0; i < NB; i++) { cc[i] = 0; cA[i] = 0; cT[i] = 0; }
  pT = 40; esc = -1; evt = 3200; vel = 0;
  for (int j = 0; j < NT; j++) { fk[j] = IDLE; CS[j] = 0; }
  for (int j = 0; j < NC; j++) gz[j] = 0;
  sT = 300; hf = 0;
  for (int i = 0; i < NSP; i++) { PXs[i] = 0; PYs[i] = 0; PAs[i] = 0; PLs[i] = 0; PKs[i] = 0; PRs[i] = 0; PIs[i] = 0; }
  spH = 0; spA = 0;
  sway = 0; bob = 0; A = 0; Am = 0; dk = 0; dkm = 0; psi = 0;
  ly = 60; liw = 400; sq = 0; tr = 0; px = 0; pz = 0;
  pK = 128; rK = 128; uK = 96; qK = 136;
  xs = esp_random() | 1u;
  for (int t = 0; t < NT; t++) tp[t] = rnd();
  for (int i = 0; i < NS; i++) {
    const uint32_t r1 = rnd();
    const uint32_t r2 = rnd();
    SX[i] = (int)((r1 >> 8) % (uint32_t)W) * 256;
    SYv[i] = (int)((r2 >> 8) % (uint32_t)H) * 256;
    SZ[i] = (uint8_t)((r1 & 255u) % 3u);
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kPulse, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &kReach, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &kCoil, -1.5f, 2.5f, 4.0f / 48.0f);
  PFParams::apply(input, 3, &kStir, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!FB) return;

  pK = PFMath::ifloor((kPulse + 1.0f) * 128.0f + 0.5f);  // pulse, 0..256
  rK = PFMath::ifloor(kReach * 64.0f + 0.5f);            // reach, 0..256
  uK = PFMath::ifloor((kCoil + 1.5f) * 64.0f + 0.5f);    // coil, 0..256
  qK = PFMath::ifloor((kStir + 1.0f) * 128.0f + 0.5f);   // stir, 0..256
  A = 512 + ((uK * 2560) >> 8);
  const int lam = 15872 - 20 * uK;
  dk = (int)(4294967296ULL / (uint64_t)lam);

  const int us = (int)(dt * 1000000.0f + 0.5f);
  acc += us;
  int steps = 0;
  if (!inited) {
    inited = true;
    steps = 150;  // the colony is already swimming when the panel wakes
    acc = 0;
  }
  while (acc >= STEP_US && steps < 6) {
    acc -= STEP_US;
    steps++;
  }
  if (acc > STEP_US * 4) acc = 0;
  for (int k = 0; k < steps; k++) stepSim();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !FB) {
    PFCanvas::present();
    return;
  }
  memset(FB, 0, W * H * 3);
  const int stir = qK;

  // the bloom: a blue glow round the stem that the stirred colony gives off
  {
    const int hs = ((stir * stir) >> 8) + (stir >> 1) + hf;
    if (hs > 0) {
      const int hwid = 8 + (stir >> 5);
      const int hiw = 16384 / hwid;
      for (int y = 6; y < H; y += 2) {
        const int yq = y * 256;
        stemAt(yq);
        const int xc = (px + 128) >> 8;
        const int s = (hs * lampF(yq)) >> 8;
        int x0 = xc - hwid, x1 = xc + hwid;
        if (x0 < 0) x0 = 0;
        if (x1 > W - 1) x1 = W - 1;
        for (int x = x0; x <= x1; x++) {
          int d = x - xc;
          if (d < 0) d = -d;
          int i = (d * hiw) >> 8;
          if (i > 63) i = 63;
          const int a = (BUMP[i] * s) >> 8;
          const int o = (y * W + x) * 3;
          add(o, a >> 3, (a * 5) >> 3, a);
          add(o + W * 3, a >> 3, (a * 5) >> 3, a);
        }
      }
    }
  }

  // marine snow, streaked when the colony is moving
  for (int i = 0; i < NS; i++) {
    const int z = SZ[i];
    const int b = z == 0 ? 26 : z == 1 ? 44 : 70;
    const int vk = z == 0 ? 256 : z == 1 ? 384 : 640;
    const int len = (vel * vk) >> 6;
    if (len > 256) seg(SX[i], SYv[i] - len, SX[i], SYv[i], (b * 3) >> 2, b, (b * 5) >> 2);
    else dab(SX[i], SYv[i], (b * 3) >> 2, b, (b * 5) >> 2);
  }

  // the plankton clouds
  for (int i = 0; i < NSP; i++) {
    const int a = PAs[i], l = PLs[i];
    if (a >= l) continue;
    const int e = a < l - a ? a : l - a;
    const int amp = (((e * PIs[i]) >> 8) * PKs[i]) >> 8;
    if (amp > 0) ell2(PXs[i], PYs[i], PRs[i], PRs[i], BLOB, (amp * 30) >> 8, (amp * 120) >> 8, (amp * 230) >> 8);
  }

  // the stem
  {
    int xp = 0, yp = 0;
    for (int k = 0; k < 117; k++) {
      const int yq = (10 + k) * 256;
      stemAt(yq);
      const int ys = sy(yq);
      const int s = (depthF(pz) * lampF(yq)) >> 8;
      if (k > 0) seg(xp, yp, px, ys, (46 * s) >> 8, (118 * s) >> 8, (196 * s) >> 8);
      xp = px;
      yp = ys;
    }
  }

  // the float
  {
    const int yq = PNY;
    stemAt(yq);
    const int lf = lampF(yq);
    ell(px, sy(yq), 3 * 256, 3 * 256, BLOB, 0, (255 * lf) >> 8, (170 * lf) >> 8, (205 * lf) >> 8);
    dab(px, sy(yq) - 3 * 256, (255 * lf) >> 8, (120 * lf) >> 8, 20);
  }

  // the swimming bells, a pair of rows that swing round the stem
  for (int i = 0; i < NB; i++) {
    const int yq = NY0 + i * BP;
    stemAt(yq);
    const int c = cc[i];
    const uint32_t phi = (i & 1 ? 0x80000000u : 0u) + psi;
    const int R = 1536 + (((256 - c) * 3) >> 2);
    const int xb = px + ((R * SIN[((phi >> 20) + 1024) & 4095]) >> 14);
    const int zb = pz + ((R * SIN[phi >> 20]) >> 14);
    const int yb = sy(yq);
    const int s = (((depthF(zb) * lampF(yq)) >> 8) * swell(tp[i])) >> 8;
    const int hw = (1792 * (256 - ((c * 115) >> 8))) >> 8;
    const int hh = (2048 * (256 - ((c * 90) >> 8))) >> 8;
    int sr = (s * (256 + ((c * 40) >> 8))) >> 8;
    if (sr > 255) sr = 255;
    ell(xb, yb, hw, hh, RIM, 46, (112 * sr) >> 8, (214 * sr) >> 8, (255 * sr) >> 8);
    // the nectosac and a glint on the glass
    const int sc = (s * (200 + ((c * 56) >> 8))) >> 8;
    ell(xb, yb + (hh >> 2), 800, 800, BLOB, 0, (255 * sc) >> 8, (90 * sc) >> 8, (150 * sc) >> 8);
    dab(xb - (hw >> 1), yb - (hh >> 1), (190 * sr) >> 8, (230 * sr) >> 8, (255 * sr) >> 8);
  }

  // the feeding zooids, a bract beside each
  const int sb0 = (stir * 90) >> 8;
  for (int j = 0; j < NC; j++) {
    const int yq = CY0 + j * CP;
    stemAt(yq);
    const uint32_t phi = (j & 1 ? 0x80000000u : 0u) + psi;
    const int cx = SIN[((phi >> 20) + 1024) & 4095], cz = SIN[phi >> 20];
    const int xg = px + ((900 * cx) >> 14);
    const int zg = pz + ((900 * cz) >> 14);
    const int yg = sy(yq);
    const int lf = lampF(yq);
    const int s = (((depthF(zg) * lf) >> 8) * swell(tp[j] + 0x55555555u)) >> 8;
    int g = gz[j];
    if (g < sb0) g = sb0;
    ell(xg, yg, 800, 800, BLOB, 0, (255 * s) >> 8, ((56 + ((g * 100) >> 8)) * s) >> 8, ((14 + ((g * 70) >> 8)) * s) >> 8);
    ell(xg, yg, 360, 360, BLOB, 0, (255 * s) >> 8, ((150 + ((g * 80) >> 8)) * s) >> 8, ((50 + ((g * 120) >> 8)) * s) >> 8);
    // the bract
    const int xr = px - ((1500 * cx) >> 14);
    const int zr = pz - ((1500 * cz) >> 14);
    const int sb = (depthF(zr) * lf) >> 8;
    ell(xr, yg - 128, 800, 1200, RIM, 46, (100 * sb) >> 8, (205 * sb) >> 8, (255 * sb) >> 8);
  }

  // the tentacles, a fan of beaded lines
  const int L = 512 + rK * 72;
  const int SxU = 256 + ((rK * 768) >> 8);
  const int cb = (stir * 110) >> 8;
  for (int t = 0; t < NT; t++) {
    const int j = t >> 1;
    const int yq = CY0 + j * CP;
    stemAt(yq);
    const uint32_t phi = (j & 1 ? 0x80000000u : 0u) + psi;
    const int cx = SIN[((phi >> 20) + 1024) & 4095];
    const int xa = px + ((900 * cx) >> 14);
    const int ya = sy(yq);
    const int fan = (t & 1 ? 1 : -1) * (2 + ((t * 7) & 3));
    int cs = CS[t];
    if (cs < cb) cs = cb;
    const int len = (L * (256 - ((cs * 150) >> 8))) >> 8;
    const int fs = len >= 9728 ? 256 : 80 + (len * 176) / 9728;  // a short tentacle glows and beads dimmer
    const int swA = (len * 26) >> 8;
    const int swC = swA + cs * 6;
    const uint32_t tj = tp[t];
    const int sw = 128 + (swell(tj + 0xaaaaaaaau) >> 1);
    int xp = 0, yp = 0;
    for (int k = 0; k <= TK; k++) {
      const int tq = k * 25;  // 0..250
      const int x0 = xa + fan * ((((SxU * tq) >> 8) * tq) >> 8);
      const uint32_t ph = tj + (uint32_t)k * 0x1c000000u;
      int x = x0 + ((((swC * tq) >> 8) * SIN[ph >> 20]) >> 14);
      const int y = ya + ((len * tq) >> 8) + ((tr * tq) >> 8);
      if (x < 768) x = 768;
      if (x > 62 * 256 - 768) x = 62 * 256 - 768;
      const int lf = (((144 + (lampF(y) >> 1)) * sw) >> 8);
      // the flash: bright at the front, a trail behind it out to the tip
      const int kq = k * 256;
      int fl = 0;
      const int f = fk[t];
      if (f > IDLE && kq >= f) {
        fl = 255 - ((kq - f) * 255) / 1536;
        if (fl < 0) fl = 0;
      }
      if (k > 0) {
        const int sl = (((lf * (256 - ((tq * 80) >> 8))) >> 8) * (96 + tq)) >> 8;
        const int lr = ((70 * sl) >> 8) + ((70 * fl) >> 8), lg = ((165 * sl) >> 8) + ((190 * fl) >> 8), lb = ((255 * sl) >> 8) + ((255 * fl) >> 8);
        seg1(xp, yp, x, y, lr * 2, lg * 2, lb * 2);
      }
      if (k == 3 || k == 7) {
        const int gl = (((lf * fs) >> 8) * (256 - ((tq * 80) >> 8))) >> 8;
        ell(x, y, 1024, 1024, BLOB, 0, (gl * 22) >> 8, (gl * 64) >> 8, (gl * 112) >> 8);
      }
      if (k > 1 && (k & 1) == 1) {
        const int bl = (((lf * fs) >> 8) * (225 + ((SIN[(ph + 0x40000000u) >> 20] * 30) >> 14))) >> 8;
        dab(x, y, (255 * bl) >> 8, (110 * bl) >> 8, (22 * bl) >> 8);
        dab(x, y + 128, (255 * bl) >> 9, (110 * bl) >> 9, (22 * bl) >> 9);
        if (fl > 0) dab(x, y, (140 * fl) >> 8, (225 * fl) >> 8, (255 * fl) >> 8);
      }
      xp = x;
      yp = y;
    }
  }

  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace Siphonophore
