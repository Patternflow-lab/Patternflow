// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Paper Shadowbox
// Author:  patternflow-lab
// Lineage: original, pattern round 333, after the layered paper-cut light box
// Twin:    incoming/pattern-study/patterns/paper-shadowbox.js (the JavaScript is the source of truth)
//
// The device's copy of Paper Shadowbox, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A cut field is three waves, so a sheet's byte plane costs three table
// reads and three adds a LED, and the stack has at most seven planes (56 KB
// from PFMem in setup()). The box moves slowly, so a frame builds a third of
// the planes and refreshes a third of the picture's bands: the sheet in view,
// the shadow and the colour of each LED, kept in a 24 KB buffer that the other
// two thirds are drawn from. Only a change of Layers (and the first frame)
// redoes everything. The cut levels are found by counting 512 sample points a
// sheet, so no pass runs over a whole plane twice. The statics are about 22
// KB. No libm call runs after setup(), nothing is allocated, and every clock
// is a 32-bit microsecond integer that wraps by itself.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace PaperShadowbox {
const char* NAME = "Paper Shadowbox";
const char* const KNOB_LABELS[4] = {"Layers", "Cuts", "Gap", "Edge"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NPX = FRAME_W * FRAME_H;
constexpr int MAXL = 8;
constexpr int FW = 2;        // frame width, LED
constexpr int BREATH = 80;   // how far the share a sheet shows breathes (Q8 of itself)
constexpr int LEVELS = 24;   // shadow depth steps
constexpr int FRAMETAP = 6;  // the frame's shadow
constexpr int TURN[3] = {10000, -12800, 8000};   // how far Edge slides each wave (Q16 phase)
constexpr int TAPS[3] = {0, 9, 6};   // how much shadow one tap of a sheet d levels above gives; none from further up

// knobs, opening where the Lab opens them
float layers = 3.0f;
float cuts = 2.0f;
float gap = 0.0f;
float edge = 0.06f;

// the sheet colours, back to front, and the sheets each stack uses
static const uint8_t PAL[8][3] = {
  {24, 20, 78}, {12, 118, 128}, {66, 62, 168}, {126, 66, 176},
  {214, 72, 132}, {250, 112, 84}, {255, 192, 92}, {252, 234, 200},
};
static const uint8_t PICK[9][8] = {
  {0}, {0}, {0},
  {0, 4, 7}, {0, 1, 5, 7}, {0, 1, 3, 5, 7}, {0, 1, 3, 4, 5, 7}, {0, 1, 2, 3, 4, 5, 7}, {0, 1, 2, 3, 4, 5, 6, 7},
};
static const int SHADE[3] = {88, 46, 98};   // what a shadow multiplies each channel by (Q8): a tinted dark, not a grey
static const uint8_t FRAME_RGB[3] = {9, 6, 24};
// the share of the panel each sheet shows, back to front (percent)
static const uint8_t SHARE[9][8] = {
  {0}, {0}, {0},
  {34, 30, 36}, {28, 20, 24, 28}, {24, 16, 18, 20, 22}, {22, 14, 14, 16, 16, 18},
  {20, 13, 12, 12, 14, 14, 15}, {19, 12, 11, 11, 11, 12, 11, 13},
};

int16_t SIN[1024];       // Q14, 1024 steps a turn
int8_t SINW[1024];       // a sine of amplitude 34 ...
int8_t TRIW[1024];       // ... and a triangle of amplitude 42, blended by Edge
int16_t wv[1024], wo[1024];   // the blend; wo has the field's middle, 128, added
int KX[8 * 3], KY[8 * 3];     // each wave's direction and wave number (Q16 phase a LED at Cuts 1)
int RATE[32];

uint32_t ph[32];         // clocks: 21 waves, 7 breaths, 4 for the sway of the stack
int L = 0, cutsQ = 0, gapQ = 0, edgeQ = 0;
int builtWave = -1, builtL = 0, pL = 0, sl = 0;

uint8_t* pl = nullptr;   // one byte plane a sheet from the second up
uint8_t* vp = nullptr;   // the sheet in view at each LED
uint8_t* rgbc = nullptr; // the colour each LED had when its band last came round
int thr[8];
int sxs[24], sys[24], bs[24];
int hist[256];
int pool[512];
int want[8];
int oax[9], oay[9], obx[9], oby[9];
uint8_t col[16 * 8 * LEVELS * 3];
uint8_t rim[16 * 8 * 3];

void buildWave(int e) {
  for (int i = 0; i < 1024; i++) {
    const int v = (SINW[i] * (256 - e) + TRIW[i] * e + 128) >> 8;
    wv[i] = (int16_t)v;
    wo[i] = (int16_t)(v + 128);
  }
}

void buildColours(int nL) {
  const uint8_t* pick = PICK[nL];
  for (int band = 0; band < 16; band++) {
    const int gain = 270 - (band * 40) / 15;   // lighter at the top
    for (int j = 0; j < nL; j++) {
      const uint8_t* pc = PAL[pick[j]];
      for (int c = 0; c < 3; c++) {
        int b = (pc[c] * gain) >> 8;
        if (b > 255) b = 255;
        const int d = (b * SHADE[c]) >> 8;
        for (int s = 0; s < LEVELS; s++) col[(((band * 8 + j) * LEVELS) + s) * 3 + c] = (uint8_t)(b + (((d - b) * s) / 23));
        rim[(band * 8 + j) * 3 + c] = (uint8_t)(b + (((255 - b) * 150) >> 8));
      }
    }
  }
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const float a = (float)i * (TWO_PI / 1024.0f);
    SIN[i] = (int16_t)PFMath::ifloor(sinf(a) * 16384.0f + 0.5f);
    SINW[i] = (int8_t)PFMath::ifloor(sinf(a) * 34.0f + 0.5f);
    const int t = i < 256 ? i : i < 768 ? 512 - i : i - 1024;
    TRIW[i] = (int8_t)((t * 42 + (t >= 0 ? 128 : -128)) / 256);
  }
  for (int j = 1; j < MAXL; j++) {
    for (int k = 0; k < 3; k++) {
      int th, kk;
      if (k == 0) { th = 100; kk = 1010; }
      else if (k == 1) { th = 400; kk = 1337; }
      else { th = (j * 377 + 211) & 1023; kk = 1150 + ((j * 5) % 7) * 90; }
      KX[j * 3 + k] = (SIN[(th + 256) & 1023] * kk) >> 14;
      KY[j * 3 + k] = (SIN[th] * kk) >> 14;
      int r;
      if (k == 0) r = 92 + (((j * 5) % 7) - 3) * 4;
      else if (k == 1) r = -(75 + (((j * 3) % 5) - 2) * 4);
      else r = (j & 1 ? 1 : -1) * (100 + ((j * 11) % 17));
      RATE[(j - 1) * 3 + k] = r;
    }
    RATE[21 + j - 1] = 70 + ((j * 13) % 19);
  }
  RATE[28] = 105; RATE[29] = 66; RATE[30] = 83; RATE[31] = 48;
  for (int i = 0; i < 32; i++) ph[i] = (uint32_t)(i + 1) * 0x9e3779b1u;
  for (int j = 1; j < MAXL; j++) {
    ph[(j - 1) * 3] = 0x2545f491u + (uint32_t)j * 0x0c000000u;
    ph[(j - 1) * 3 + 1] = 0x6a09e667u + (uint32_t)j * 0x0d000000u;
  }
  pl = (uint8_t*)PFMem::alloc((size_t)(MAXL - 1) * NPX);
  vp = (uint8_t*)PFMem::alloc(NPX);
  rgbc = (uint8_t*)PFMem::alloc((size_t)NPX * 3);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &layers, 3.0f, 8.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &cuts, 0.6f, 3.0f, 2.4f / 48.0f);
  PFParams::apply(input, 2, &gap, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &edge, 0.0f, 1.0f, 1.0f / 48.0f);
  int n = PFMath::ifloor(layers + 0.5f);
  L = n < 3 ? 3 : n > MAXL ? MAXL : n;
  const float cu = cuts < 0.6f ? 0.6f : cuts > 3.0f ? 3.0f : cuts;
  cutsQ = (int)(cu * 256.0f);
  gapQ = (int)(gap * 256.0f);
  edgeQ = (int)(edge * 256.0f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < 32; i++) ph[i] += us * (uint32_t)RATE[i];
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (L == 0 || !pl || !vp || !rgbc) {
    PFCanvas::present();
    return;
  }
  if (builtWave != edgeQ) {
    buildWave(edgeQ);
    builtWave = edgeQ;
  }
  if (builtL != L) {
    buildColours(L);
    builtL = L;
  }

  // Nothing moves faster than about 2 LED a second (the front sheet at Gap 1), so a frame refreshes a third of the
  // work and reuses the rest: sheet j's plane every third frame, and of the 16 bands of eight rows the third that
  // comes round (the sheet in view, the shadows, the colours). A change of Layers redoes it all at once.
  const bool full = pL != L;
  pL = L;
  const int sln = sl;
  sl = sln == 2 ? 0 : sln + 1;

  // the sway of the whole stack, in LED (Q8) for the sheet nearest the eye
  const int cx = (SIN[ph[28] >> 22] * 5 + SIN[ph[29] >> 22] * 3) >> 3;
  const int cy = (SIN[ph[30] >> 22] * 5 + SIN[ph[31] >> 22] * 3) >> 3;
  const int amp = 768 + ((gapQ * 2816) >> 8);
  const int swayX = (cx * amp) >> 14;
  const int swayY = (cy * amp) >> 14;

  for (int j = 1; j < L; j++) {
    const int zq = (j * 256) / (L - 1);   // 0 at the back, 256 at the front
    const int persp = 256 + ((gapQ * (128 - zq)) >> 9);
    const int scale = (cutsQ * persp) >> 8;
    const int shX = (swayX * zq) >> 8;
    const int shY = (swayY * zq) >> 8;
    for (int k = 0; k < 3; k++) {
      const int t = j * 3 + k;
      const int stx = (KX[t] * scale) >> 8;
      const int sty = (KY[t] * scale) >> 8;
      sxs[t] = stx;
      sys[t] = sty;
      bs[t] = (int)(ph[(j - 1) * 3 + k] >> 16) - ((stx * shX + sty * shY) >> 8) - stx * 32 - sty * 64 + ((edgeQ * TURN[k]) >> 8);
    }
  }

  // each sheet's cut field, in a byte plane. Only every other LED of every other row is worked out from the
  // waves; the ones between are the mean of their neighbours, which the smooth field cannot tell apart
  for (int j = 1; j < L; j++) {
    if (!full && (j + sln) % 3) continue;
    const int t = j * 3;
    const int sx0 = sxs[t] * 2, sx1 = sxs[t + 1] * 2, sx2 = sxs[t + 2] * 2;
    const int sy0 = sys[t] * 2, sy1 = sys[t + 1] * 2, sy2 = sys[t + 2] * 2;
    int r0 = bs[t], r1 = bs[t + 1], r2 = bs[t + 2];
    uint8_t* o = pl + (j - 1) * NPX;
    for (int y = 0; y < FRAME_H; y += 2) {
      int p0 = r0, p1 = r1, p2 = r2;
      uint8_t* q = o + y * FRAME_W;
      for (int x = 0; x < FRAME_W; x += 2) {
        q[x] = (uint8_t)(wo[(p0 >> 6) & 1023] + wv[(p1 >> 6) & 1023] + wv[(p2 >> 6) & 1023]);
        p0 += sx0; p1 += sx1; p2 += sx2;
      }
      for (int x = 1; x < FRAME_W - 1; x += 2) q[x] = (uint8_t)((q[x - 1] + q[x + 1] + 1) >> 1);
      q[FRAME_W - 1] = q[FRAME_W - 2];
      r0 += sy0; r1 += sy1; r2 += sy2;
    }
    for (int y = 1; y < FRAME_H - 1; y += 2) {
      uint8_t* q = o + y * FRAME_W;
      for (int x = 0; x < FRAME_W; x++) q[x] = (uint8_t)((q[x - FRAME_W] + q[x + FRAME_W] + 1) >> 1);
    }
    for (int x = 0; x < FRAME_W; x++) o[(FRAME_H - 1) * FRAME_W + x] = o[(FRAME_H - 2) * FRAME_W + x];
  }

  // each sheet's cut level. From the top down, a sheet is cut at the field value that makes it show the share it
  // is due (breathing) of 512 sample points, out of the ones the sheets above leave free
  {
    int total = 0;
    for (int j = 0; j < L; j++) {
      const int sh = SHARE[L][j];
      want[j] = sh + ((sh * ((SIN[ph[21 + (j > 0 ? j - 1 : 0)] >> 22] * BREATH) >> 14)) >> 8);
      total += want[j];
    }
    int nfree = 512;
    for (int i = 0; i < 512; i++) pool[i] = (2 + 4 * (i >> 4)) * FRAME_W + 2 + 4 * (i & 15);
    for (int j = L - 1; j >= 1; j--) {
      int n = (want[j] * 512) / total;
      n = n < 1 ? 1 : n;
      const uint8_t* o = pl + (j - 1) * NPX;
      for (int i = 0; i < 256; i++) hist[i] = 0;
      for (int i = 0; i < nfree; i++) hist[o[pool[i]]]++;
      int cum = 0;
      int b = 0;
      while (b < 255 && cum + hist[b] < n) cum += hist[b++];
      thr[j] = b + 1;
      int m = 0;
      for (int i = 0; i < nfree; i++)
        if (o[pool[i]] > b) pool[m++] = pool[i];
      nfree = m;
    }
  }

  // the sheet in view at every LED: the top-most one that is closed there. It is looked for at every other LED of
  // every other row; the ones between take the sheet their neighbours share, and look for it only where those differ
  {
    const uint8_t* top = pl + (L - 2) * NPX;
    auto scan = [&](int i) -> uint8_t {
      const uint8_t* c = top + i;
      for (int j = L - 1; j >= 1; j--, c -= NPX)
        if (*c < thr[j]) return (uint8_t)j;
      return 0;
    };
    for (int b = 0; b < 16; b++) {
      if (!full && b % 3 != sln) continue;
      for (int y = b * 8; y < b * 8 + 8; y += 2)
        for (int x = 0; x < FRAME_W; x += 2) vp[y * FRAME_W + x] = scan(y * FRAME_W + x);
    }
    for (int b = 0; b < 16; b++) {
      if (!full && b % 3 != sln) continue;
      for (int y = b * 8; y < b * 8 + 8; y++) {
        const bool oddRow = y & 1;
        for (int x = oddRow ? 0 : 1; x < FRAME_W; x += oddRow ? 1 : 2) {
          const int i = y * FRAME_W + x;
          uint8_t v;
          if (oddRow) {
            if (y == FRAME_H - 1) v = scan(i);
            else if (!(x & 1)) v = vp[i - FRAME_W] == vp[i + FRAME_W] ? vp[i - FRAME_W] : scan(i);
            else if (x == FRAME_W - 1) v = scan(i);
            else {
              const uint8_t u = vp[i - FRAME_W - 1];
              v = (u == vp[i - FRAME_W + 1] && u == vp[i + FRAME_W - 1] && u == vp[i + FRAME_W + 1]) ? u : scan(i);
            }
          } else if (x == FRAME_W - 1) {
            v = scan(i);
          } else {
            v = vp[i - 1] == vp[i + 1] ? vp[i - 1] : scan(i);
          }
          vp[i] = v;
        }
      }
    }
  }

  // where the shadow of a sheet d levels up lands: two taps, toward the light, which is the upper left
  const int gp = 486 + ((gapQ * 538) >> 8);
  for (int d = 1; d <= 8; d++) {
    const int ax = (d * gp * 140) >> 8;
    const int ay = (d * gp * 213) >> 8;
    oax[d] = (ax * 179 + 32768) >> 16;
    oay[d] = (ay * 179 + 32768) >> 16;
    obx[d] = (ax * 333 + 32768) >> 16;
    oby[d] = (ay * 333 + 32768) >> 16;
  }

  // away from the top and left edges the taps need no clamping and are one offset each
  const int la1 = oay[1] * FRAME_W + oax[1], lb1 = oby[1] * FRAME_W + obx[1];
  const int la2 = oay[2] * FRAME_W + oax[2], lb2 = oby[2] * FRAME_W + obx[2];
  const int xin = obx[2], yin = oby[2];   // the longest of them, in x and in y
  int fax[9], fay[9], fbx[9], fby[9];     // where the frame's shadow ends, for a sheet d levels below it
  for (int d = 1; d <= 8; d++) {
    fax[d] = oax[d] + FW;
    fay[d] = oay[d] + FW;
    fbx[d] = obx[d] + FW;
    fby[d] = oby[d] + FW;
  }

  const int zx = fbx[L], zy = fby[L];     // right of and below these the frame shades nothing, whatever the sheet

  // the colour of every LED inside the frame, for the bands that come round this frame
  for (int b = 0; b < 16; b++) {
    if (!full && b % 3 != sln) continue;
    const int y0 = b * 8 < FW ? FW : b * 8;
    const int y1 = b * 8 + 8 > FRAME_H - FW ? FRAME_H - FW : b * 8 + 8;
    for (int y = y0; y < y1; y++) {
      uint8_t* out = rgbc + (y * FRAME_W + FW) * 3;
      for (int x = FW; x < FRAME_W - FW; x++, out += 3) {
        const int idx = y * FRAME_W + x;
        const int v = vp[idx];
        // the shadow: where a sheet d levels above is closed a step toward the light, d steps long
        int s = 0;
        if (x >= xin && y >= yin) {
          if (v + 1 < L) {
            s += TAPS[1] * ((vp[idx - la1] > v ? 1 : 0) + (vp[idx - lb1] > v ? 1 : 0));
            if (v + 2 < L) s += TAPS[2] * ((vp[idx - la2] > v + 1 ? 1 : 0) + (vp[idx - lb2] > v + 1 ? 1 : 0));
          }
        } else {
          for (int d = 1; d <= 2 && v + d < L; d++) {
            int ax = x - oax[d], ay = y - oay[d];
            ax = ax < 0 ? 0 : ax;
            ay = ay < 0 ? 0 : ay;
            int bx = x - obx[d], by = y - oby[d];
            bx = bx < 0 ? 0 : bx;
            by = by < 0 ? 0 : by;
            const int top = v + d;
            s += TAPS[d] * ((vp[ay * FRAME_W + ax] >= top ? 1 : 0) + (vp[by * FRAME_W + bx] >= top ? 1 : 0));
          }
        }
        if (x < zx || y < zy) {
          const int d = L - v;
          if (x < fax[d] || y < fay[d]) s += FRAMETAP;
          if (x < fbx[d] || y < fby[d]) s += FRAMETAP;
        }
        s = s > 23 ? 23 : s;
        const uint8_t* c;
        if (s == 0 && (vp[idx - 1] < v || vp[idx - FRAME_W] < v)) c = rim + (b * 8 + v) * 3;
        else c = col + (((b * 8 + v) * LEVELS) + s) * 3;
        out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
      }
    }
  }

  for (int y = 0; y < FRAME_H; y++) {
    if (y < FW || y >= FRAME_H - FW) {
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, FRAME_RGB[0], FRAME_RGB[1], FRAME_RGB[2]);
      continue;
    }
    for (int x = 0; x < FW; x++) PFCanvas::setPixel(x, y, FRAME_RGB[0], FRAME_RGB[1], FRAME_RGB[2]);
    const uint8_t* c = rgbc + (y * FRAME_W + FW) * 3;
    for (int x = FW; x < FRAME_W - FW; x++, c += 3) PFCanvas::setPixel(x, y, c[0], c[1], c[2]);
    for (int x = FRAME_W - FW; x < FRAME_W; x++) PFCanvas::setPixel(x, y, FRAME_RGB[0], FRAME_RGB[1], FRAME_RGB[2]);
  }
  PFCanvas::present();
}
}  // namespace PaperShadowbox
