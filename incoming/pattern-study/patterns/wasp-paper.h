// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wasp Paper
// Author:  patternflow-lab
// Lineage: original, pattern round 506; each strip is a parabola hung from the lowest point of the edge under it and fills the hollow above, column by column as the wasp walks it, and a wasp lands where it lands and walks to the shortest part of the edge within its strip's length and ten LEDs either side
// Twin:    incoming/pattern-study/patterns/wasp-paper.js (the JavaScript is the source of truth)
//
// The device's copy of Wasp Paper, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The paper is kept as five bytes a LED (which load, depth in the
// strip, share of the strip, wetness, fibre), so a frame is one pass over
// the panel with a handful of multiplies per LED, and the wasps are a few
// dozen pixels on top. A strip touches only the columns its wasp walks past.
// When the edge has grown a row the five planes move up a row by memmove.
// No libm call runs after setup(); setup() takes 40 KB from PFMem for the
// five planes, and the statics come to about 4 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace WaspPaper {
const char* NAME = "Wasp Paper";
const char* const KNOB_LABELS[4] = {"Sweep", "Woods", "Habit", "Loft"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NW = 12;
constexpr int EDGE_AT = 100;
constexpr int CW = 8;
constexpr int CH = 14;
constexpr int VF = 10;
constexpr int VL = 3;
constexpr int VO = 11;
constexpr int NPIX = FRAME_W * FRAME_H;
static const int NSRC[5] = {1, 2, 3, 4, 6};
static const int PAL[18] = {150, 148, 140, 212, 184, 122, 176, 100, 62, 226, 220, 204, 118, 94, 74, 100, 128, 176};

// knobs, opening where the Lab opens them
float sweep = 0.0f;
float woods = 2.0f;
float habitK = 0.0f;
float loft = 0.06f;

int16_t SIN[1024];
uint8_t COMB[CW * CH];
uint8_t FADE[32];  // how much of the comb shows, by rows under the paper's edge

uint8_t* LOT = nullptr;  // which load the paper came from, 0 for none
uint8_t* DEP = nullptr;  // how far below the top of its strip, sixteenths
uint8_t* FR = nullptr;   // the same as a share of the strip's depth there
uint8_t* WET = nullptr;
uint8_t* NZ = nullptr;   // the fibres

uint32_t rs = 1u;
int seedv = 0;
bool built = false, first = true, filled = false;
uint32_t tr = 0u, tms = 0u;
int k1s = 0, k3s = 0, k4s = 0;
int nsrc = 3;
int E[FRAME_W];
int scrollv = 0, sc14 = 0, strips = 0, fav = 1, favT = 0, dacc = 0;
int ws[NW], wx[NW], wy[NW], wt[NW], wl[NW], wL[NW], wT[NW], wc[NW], wd[NW], wq[NW], wn[NW], wv[NW], wo[NW], wb[NW];

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

// a wasp lands somewhere and walks to the shortest part of the edge near it
static int pick(int L) {
  const int c = (int)(rnd() & 63u);
  int best = c;
  int be = E[c];
  for (int k = -L - 10; k <= L + 10; k++) {
    const int x = (c + k) & 63;
    if (E[x] < be) {
      be = E[x];
      best = x;
    }
  }
  return best;
}

static int habit() {
  const int g = k3s;
  return g < 0 ? 2662 + ((g * 2662) >> 12) : 2662 + ((g * 1434) >> 12);
}

static void forage() {
  if (favT > 0) return;
  fav = 1 + (int)(rnd() % 255u);
  const int gp = k3s > 0 ? k3s : 0;
  const int base = 9000 + ((gp * 21000) >> 12);
  favT += (base * (128 + (int)(rnd() % 256u))) >> 8;
}

static int load() {
  return (int)(rnd() & 4095u) < habit() ? fav : 1 + (int)(rnd() % 255u);
}

// a strip's half length in LEDs and its thickness in sixteenths
static void strip(int i) {
  const int g = k1s;
  const int L16 = g < 0 ? 96 + ((g * 40) >> 12) : 96 + ((g * 256) >> 12);
  int L = (((L16 * (205 + (int)(rnd() % 103u))) >> 8) + 8) >> 4;
  if (L < 2) L = 2;
  wL[i] = L;
  wT[i] = ((g < 0 ? 88 - ((g * 24) >> 12) : 88 - ((g * 16) >> 12)) * (220 + (int)(rnd() % 72u))) >> 8;
}

// one column of a crescent: the strip hangs from the shortest point of the
// edge in a parabola and fills whatever lies between that and the edge
static void deposit(int c, int xc, int L, int T16, int base, int lot, int wet) {
  const int x = c & 63;
  const int u = c - xc;
  const int LL = L * L;
  int nw = base + (T16 * (LL - u * u)) / LL;
  const int old = E[x];
  if (nw <= old) return;
  if (nw > (FRAME_H - 1) * 16) nw = (FRAME_H - 1) * 16;
  const int add = nw - old;
  const int r0 = (old + 7) >> 4;
  const int r1 = (nw + 7) >> 4;
  for (int r = r0; r < r1; r++) {
    const int i = r * FRAME_W + x;
    const int d = r * 16 + 8 - old;
    LOT[i] = (uint8_t)lot;
    DEP[i] = (uint8_t)(d > 255 ? 255 : d);
    const int f = (d * 255) / add;
    FR[i] = (uint8_t)(f > 255 ? 255 : f);
    WET[i] = (uint8_t)wet;
    NZ[i] = (uint8_t)(hashv(x, r + scrollv, strips) & 15u);
  }
  E[x] = nw;
}

// the panel follows the edge down a row at a time
static void follow() {
  for (;;) {
    int sum = 0;
    for (int x = 0; x < FRAME_W; x++) sum += E[x];
    if (sum <= EDGE_AT * 16 * FRAME_W) return;
    const size_t keep = (size_t)(FRAME_H - 1) * FRAME_W;
    memmove(LOT, LOT + FRAME_W, keep);
    memmove(DEP, DEP + FRAME_W, keep);
    memmove(FR, FR + FRAME_W, keep);
    memmove(WET, WET + FRAME_W, keep);
    memmove(NZ, NZ + FRAME_W, keep);
    memset(LOT + keep, 0, FRAME_W);
    memset(DEP + keep, 0, FRAME_W);
    memset(FR + keep, 0, FRAME_W);
    memset(WET + keep, 0, FRAME_W);
    memset(NZ + keep, 0, FRAME_W);
    for (int x = 0; x < FRAME_W; x++) E[x] = E[x] > 16 ? E[x] - 16 : 0;
    for (int i = 0; i < NW; i++) wy[i] -= 256;
    scrollv++;
    sc14 = sc14 == CH - 1 ? 0 : sc14 + 1;
  }
}

// a wasp sets off back to the nest with a load
static void depart(int i) {
  wl[i] = load();
  strip(i);
  const int site = pick(wL[i]);
  const int d = (rnd() & 1u) ? 1 : -1;
  wd[i] = d;
  wc[i] = site - d * wL[i];
  wq[i] = 0;
  wn[i] = 0;
  wx[i] = (wc[i] & 63) * 256 + 128 + ((int)(rnd() % 41u) - 20) * 256;
  wy[i] = (FRAME_H + 4) * 256;
  wo[i] = (int)(rnd() & 1023u);
  ws[i] = 1;
  strips++;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  // comb cells behind the paper: the walls are where two cells' centres are nearly as close
  static const int cx[7] = {0, 16, 0, 16, 8, -8, 24};
  static const int cy[7] = {0, 0, 28, 28, 14, 14, 14};
  for (int y = 0; y < CH; y++)
    for (int x = 0; x < CW; x++) {
      const int px = 2 * x + 1;
      const int py = 2 * y + 1;
      int d1 = 1 << 30;
      int d2 = 1 << 30;
      for (int k = 0; k < 7; k++) {
        const int d = (px - cx[k]) * (px - cx[k]) + (py - cy[k]) * (py - cy[k]);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) {
          d2 = d;
        }
      }
      const int e = d2 - d1;
      COMB[y * CW + x] = (uint8_t)(e < 40 ? 255 - e * 3 : e < 120 ? 90 - ((e - 40) >> 1) : 50);
    }
  for (int i = 0; i < 32; i++) FADE[i] = (uint8_t)(i < 4 ? (i + 1) * 51 : i < 7 ? 255 : 255 - (i - 6) * 9);
}

void setup() {
  if (!LOT) LOT = (uint8_t*)PFMem::alloc(NPIX);
  if (!DEP) DEP = (uint8_t*)PFMem::alloc(NPIX);
  if (!FR) FR = (uint8_t*)PFMem::alloc(NPIX);
  if (!WET) WET = (uint8_t*)PFMem::alloc(NPIX);
  if (!NZ) NZ = (uint8_t*)PFMem::alloc(NPIX);
  if (!LOT || !DEP || !FR || !WET || !NZ) return;
  memset(LOT, 0, NPIX);
  memset(DEP, 0, NPIX);
  memset(FR, 0, NPIX);
  memset(WET, 0, NPIX);
  memset(NZ, 0, NPIX);
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = rnd() & 0xffffu;
  buildTables();
  for (int x = 0; x < FRAME_W; x++) E[x] = 0;
  for (int i = 0; i < NW; i++) {
    ws[i] = wx[i] = wy[i] = wt[i] = wl[i] = wL[i] = wT[i] = wc[i] = wd[i] = wq[i] = wn[i] = wv[i] = wo[i] = wb[i] = 0;
  }
  scrollv = sc14 = strips = 0;
  fav = 1;
  favT = 0;
  dacc = 0;
  nsrc = 3;
  first = true;
  filled = false;
  tr = 0u;
  k1s = k3s = k4s = 0;
  built = true;
}

// the envelope as it stood when the panel was turned on, laid with the knobs it opens at
static void prefill() {
  favT = 0;
  int guard = 0;
  while (scrollv < 30 && guard < 6000) {
    guard++;
    favT -= 300;
    forage();
    const int lot = load();
    strip(0);
    const int L = wL[0];
    const int site = pick(L);
    const int T16 = wT[0];
    const int d = (rnd() & 1u) ? 1 : -1;
    const int c0 = site - d * L;
    const int base = E[site];
    for (int k = 0; k <= 2 * L; k++) deposit(c0 + d * k, site, L, T16, base, lot, 0);
    strips++;
    follow();
  }
  // the last of it still wet
  for (int x = 0; x < FRAME_W; x++)
    for (int y = 0; y < FRAME_H; y++) {
      const int i = y * FRAME_W + x;
      if (!LOT[i]) continue;
      const int w = 255 - ((E[x] - (y * 16 + 8)) >> 4) * 24;
      WET[i] = (uint8_t)(w < 0 ? 0 : w);
    }
  for (int i = 0; i < NW; i++) {
    ws[i] = 0;
    wt[i] = (int)(rnd() % 3000u);
  }
  filled = true;
}

static void advance(float dt) {
  if (!built || !LOT) return;
  const float k1 = sweep < -1.0f ? -1.0f : sweep > 1.0f ? 1.0f : sweep;
  const float k2 = woods < 0.0f ? 0.0f : woods > 4.0f ? 4.0f : woods;
  const float k3 = habitK < -1.0f ? -1.0f : habitK > 1.0f ? 1.0f : habitK;
  const float k4 = loft < -1.0f ? -1.0f : loft > 1.0f ? 1.0f : loft;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  nsrc = NSRC[PFMath::ifloor(k2 + 0.5f)];
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();

  favT -= ms;
  forage();

  // the paper dries
  dacc += ms;
  const int dd = dacc / 40;
  if (dd > 0) {
    dacc -= dd * 40;
    for (int i = 0; i < NPIX; i++) {
      const int v = WET[i];
      if (v) WET[i] = (uint8_t)(v > dd ? v - dd : 0);
    }
  }

  for (int i = 0; i < NW; i++) {
    const int s = ws[i];
    if (s == 0) {
      wt[i] -= ms;
      if (wt[i] <= 0) depart(i);
    } else if (s == 1) {
      const int c0 = wc[i] & 63;
      const int tx = c0 * 256 + 128;
      const int ty = E[c0] * 16;
      const int dx = tx - wx[i];
      const int dy = ty - wy[i];
      const int ax = dx < 0 ? -dx : dx;
      const int ay = dy < 0 ? -dy : dy;
      const int m = ax > ay ? ax : ay;
      const int step = VF * ms;
      if (m <= step) {
        wx[i] = tx;
        wy[i] = ty;
        ws[i] = 2;
        // the strip hangs from the lowest point of the edge it will cover
        int b = 1 << 30;
        for (int k = 0; k <= 2 * wL[i]; k++) {
          const int e = E[(wc[i] + k * wd[i]) & 63];
          if (e < b) b = e;
        }
        wb[i] = b;
      } else {
        wx[i] += (dx * step) / m;
        wy[i] += (dy * step) / m;
      }
    } else if (s == 2) {
      const int L = wL[i];
      const int d = wd[i];
      const int c0 = wc[i];
      wq[i] += VL * ms;
      int pos = wq[i] >> 8;
      if (pos > 2 * L) pos = 2 * L;
      while (wn[i] <= pos) {
        deposit(c0 + d * wn[i], c0 + d * L, L, wT[i], wb[i], wl[i], 255);
        wn[i]++;
      }
      const int cx = (c0 + d * pos) & 63;
      wx[i] = cx * 256 + 128;
      wy[i] = E[cx] * 16;
      if (wn[i] > 2 * L) {
        ws[i] = 3;
        wv[i] = (int)(rnd() % 9u) - 4;
      }
    } else {
      wx[i] += wv[i] * ms;
      wy[i] += VO * ms;
      if (wy[i] > (FRAME_H + 4) * 256) {
        ws[i] = 0;
        wt[i] = 200 + (int)(rnd() % 1600u);
      }
    }
  }
  follow();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sweep, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &woods, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &habitK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &loft, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

static inline void put(int x, int y, int r, int g, int b) {
  if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H) return;
  PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !LOT) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const int n = nsrc;
  const int g4 = k4s + 4096;
  const int range = 90 + ((k4s * 50) >> 12);
  const int gap = (g4 * 14) >> 12;
  const int seam = 200 - ((g4 * 85) >> 12);
  for (int y = 0; y < FRAME_H; y++) {
    const int cy = (y + sc14) % CH;
    for (int x = 0; x < FRAME_W; x++) {
      const int i = y * FRAME_W + x;
      const int lot = LOT[i];
      if (lot) {
        const int src = ((lot - 1) * n) >> 8;
        const int fr = FR[i];
        int s = 256 - range + ((fr * range) >> 8);
        if (DEP[i] < gap && fr < 160) s = (s * seam) >> 8;
        s += NZ[i] - 8 + (((lot * 37) >> 2) & 15) - 8;
        s = (s * (256 - ((WET[i] * 140) >> 8))) >> 8;
        if (s < 0) s = 0;
        const int r = (PAL[src * 3] * s) >> 8;
        const int g = (PAL[src * 3 + 1] * s) >> 8;
        const int b = (PAL[src * 3 + 2] * s) >> 8;
        PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
      } else {
        // the comb, in the paper's shadow just under the edge and fading into the dark further in
        int cv = COMB[cy * CW + (x & 7)];
        const int dy = y - ((E[x] + 7) >> 4);
        cv = (cv * FADE[dy < 31 ? dy : 31]) >> 8;
        PFCanvas::setPixel(x, y, (uint8_t)((cv * 100) >> 8), (uint8_t)((cv * 66) >> 8), (uint8_t)((cv * 28) >> 8));
      }
    }
  }

  // the wasps
  static const int HEAD[3] = {128, 84, 22};
  static const int YEL[3] = {255, 204, 36};
  static const int BAND[3] = {96, 62, 14};
  const int wing = (int)((tms >> 6) & 1u);
  for (int i = 0; i < NW; i++) {
    const int s = ws[i];
    if (s == 0) continue;
    if (s == 2) {
      const int d = wd[i];
      const int hx = wx[i] >> 8;
      const int hy = (wy[i] >> 8) - 1;
      for (int k = 0; k < 4; k++) {
        const int x = (hx - d * k) & 63;
        const int* top = k < 2 ? HEAD : k == 2 ? YEL : BAND;
        const int* bot = k == 0 ? HEAD : k == 1 ? YEL : k == 2 ? BAND : YEL;
        put(x, hy, top[0], top[1], top[2]);
        put(x, hy + 1, bot[0], bot[1], bot[2]);
      }
      put((hx - d * 2) & 63, hy - 1, 150, 156, 170);
    } else {
      const int wob = (SIN[((tms >> 1) + (uint32_t)wo[i]) & 1023u] * 3) >> 15;
      const int x0 = (wx[i] >> 8) + wob;
      const int y0 = wy[i] >> 8;
      const int up = s == 1 ? 1 : -1;
      // head first: head, thorax, then the striped abdomen
      for (int k = 0; k < 4; k++) {
        const int y = y0 + up * k;
        const int* c = k == 0 ? HEAD : k == 2 ? BAND : YEL;
        put(x0, y, c[0], c[1], c[2]);
        put(x0 + 1, y, c[0], c[1], c[2]);
      }
      const int wlv = wing ? 190 : 110;
      put(x0 - 1, y0 + up, wlv, wlv, wlv + 14);
      put(x0 + 2, y0 + up, wlv, wlv, wlv + 14);
      if (s == 1) {
        const int src = ((wl[i] - 1) * n) >> 8;
        put(x0, y0 - 1, (PAL[src * 3] * 150) >> 8, (PAL[src * 3 + 1] * 150) >> 8, (PAL[src * 3 + 2] * 150) >> 8);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace WaspPaper
