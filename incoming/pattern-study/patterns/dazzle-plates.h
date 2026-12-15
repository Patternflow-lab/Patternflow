// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dazzle Plates
// Author:  patternflow-lab
// Lineage: dazzle camouflage (Norman Wilkinson, 1917, year from memory); binary space partitioning (Fuchs, Kedem and Naylor, 1980, year from memory); the aperture problem of motion (Hans Wallach, 1935, year from memory); the drawing original, pattern round 334
// Twin:    incoming/pattern-study/patterns/dazzle-plates.js (the JavaScript is the source of truth)
//
// The device's copy of Dazzle Plates, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A LED away from a cut reads its plate from a table of spans: draw()
// walks the fifteen cut lines along each row once, and the LEDs more than half
// a LED from a line take the plate of their side without testing one. The
// stripe phase is then four multiplies for the two coordinates, one for the
// taper, two for the phase and one for the edge ramp, and one read of a table
// that holds every pair of tones at every step of the ramp. The LEDs within
// half a LED of a cut, three to seven in a hundred, test the lines one by one
// and do the phase for the plate across as well, then mix the two. No libm
// call runs after setup(), which builds a 1024-step sine (Q14), a 256-step
// smoothstep, a 6 by 256 table of colours and the clock rates. Once a frame
// update() moves 102 integer clocks and finds each plate's stripe angle,
// width, share and flow, and draw() clips fifteen polygons of at most eight
// corners to place the cut lines. Nothing is allocated, and the statics come
// to about 12 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace DazzlePlates {
const char* NAME = "Dazzle Plates";
const char* const KNOB_LABELS[4] = {"Rake", "Plates", "Offset", "Taper"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr uint32_t SEED = 0x2f6e2b1du;
constexpr int NCLK = 102;
constexpr int WOB = 64;

// knobs, opening where the Lab opens them
float rake = 0.0f;
float plates = 2.0f;
float offset = 0.0f;
float taper = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
uint8_t SMOOTH[256]; // smoothstep 0..255 to 0..15
uint32_t COLT[6 * 256]; // every pair at every ramp step, packed r << 16 | g << 8 | b
int32_t RATE[NCLK];
uint32_t clk[NCLK];

// the six pairs of tones: stripe, ground
const uint8_t TONES[6][2][3] = {
    {{244, 232, 200}, {8, 10, 20}},   // cream on ink
    {{244, 232, 200}, {10, 72, 134}},  // cream on Prussian blue
    {{244, 232, 200}, {232, 64, 28}}, // cream on vermilion
    {{232, 64, 28}, {8, 10, 20}},     // vermilion on ink
    {{232, 64, 28}, {10, 72, 134}},    // vermilion on Prussian blue
    {{10, 72, 134}, {8, 10, 20}},      // Prussian blue on ink
};
const uint8_t PAIR[16] = {1, 4, 2, 5, 0, 2, 3, 1, 3, 0, 4, 2, 4, 3, 0, 5};
const int8_t TS[16] = {1, -1, -1, 1, 1, 1, -1, -1, -1, 1, 1, -1, 1, -1, -1, 1};
const uint8_t LVL[16] = {0, 0, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3};
const int16_t BASEN[16] = {0, 132, 410, 150, 330, 40, 470, 215, 120, 380, 60, 300, 450, 190, 90, 350};

int spread = 128, offA = 256, tauQ = 45;
float depth = 2.0f;
bool ready = false;

int AN[16];
int cx[16], sx[16], fQ[16], Pq[16], sh[16], tq[16], pQ[16];
int LA[16], LB[16], LC[16];
float PX[16 * 8], PY[16 * 8];
int PN[16];

inline uint32_t mix32(uint32_t x) {
  x = (x ^ (x >> 16)) * 0x85ebca6bu;
  x = (x ^ (x >> 13)) * 0xc2b2ae35u;
  return x ^ (x >> 16);
}

inline float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }

void setup() {
  for (int i = 0; i < 1024; i++)
    SIN[i] = (int16_t)PFMath::ifloor(sinf((float)i * (TWO_PI / 1024.0f)) * 16384.0f + 0.5f);
  for (int i = 0; i < 256; i++) SMOOTH[i] = (uint8_t)(((i * i * (765 - 2 * i)) / 65025) >> 4);
  for (int p = 0; p < 6; p++)
    for (int r = 0; r < 256; r++) {
      const int w = SMOOTH[r];
      uint32_t v[3];
      for (int c = 0; c < 3; c++) v[c] = (uint32_t)((TONES[p][1][c] * (15 - w) + TONES[p][0][c] * w) / 15);
      COLT[p * 256 + r] = (v[0] << 16) | (v[1] << 8) | v[2];
    }
  // each clock takes a rate (microsecond steps of a 32-bit turn) no other clock has
  static uint8_t taken[512];
  RATE[96] = 53;
  RATE[97] = 83;
  RATE[98] = 7;
  RATE[99] = 107;
  RATE[100] = 59;
  RATE[101] = 31;
  for (int i = 96; i < NCLK; i++) taken[RATE[i]] = 1;
  for (int i = 1; i < 80; i++) {
    const uint32_t r = mix32((uint32_t)(i + 3) * 0x7f4a7c15u);
    int32_t v = 0;
    if (i <= 15) v = 44 + (int32_t)(r % 66u);
    else if (i >= 17 && i <= 31) v = 61 + (int32_t)(r % 90u);
    else if (i >= 33 && i <= 47) v = 40 + (int32_t)(r % 56u);
    else if (i >= 48 && i <= 63) v = 33 + (int32_t)(r % 50u);
    else if (i >= 64) v = 43 + (int32_t)(r % 60u);
    if (!v) continue;
    while (taken[v]) v++;
    taken[v] = 1;
    RATE[i] = v;
  }
  for (int i = 0; i < NCLK; i++) clk[i] = mix32(((uint32_t)(i + 1) * 0x9e3779b1u) ^ SEED);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &rake, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &plates, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &offset, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &taper, 0.0f, 1.0f, 1.0f / 48.0f);
  spread = PFMath::ifloor((clampf(rake, -1.0f, 1.0f) + 1.0f) * 128.0f);
  offA = PFMath::ifloor(256.0f + clampf(offset, -1.0f, 1.0f) * 256.0f + 0.5f);
  tauQ = PFMath::ifloor(256.0f * (0.1f + 0.55f * clampf(taper, 0.0f, 1.0f)) + 0.5f);

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int i = 0; i < NCLK; i++) clk[i] += us * (uint32_t)RATE[i];

  // the depth of the cutting, breathing a third of a cut either way
  depth = clampf(clampf(plates, 1.0f, 4.0f) + ((float)SIN[clk[99] >> 22] * 0.35f) / 16384.0f, 0.55f, 4.0f);
  int lp = PFMath::ifloor(depth + 0.5f) - 1;
  lp = lp < 0 ? 0 : lp > 3 ? 3 : lp;

  for (int n = 1; n < 16; n++) AN[n] = (BASEN[n] + ((WOB * SIN[clk[n] >> 22]) >> 14)) & 1023;

  const int gA = (60 + ((90 * SIN[clk[96] >> 22]) >> 14) + ((50 * SIN[clk[97] >> 22]) >> 14) + (int)(clk[98] >> 22)) & 1023;
  const float pg = 22.0f - 2.0f * (depth - 1.0f) + (3.5f * (float)SIN[clk[101] >> 22]) / 16384.0f;
  const float vs = 4.0f + (1.5f * (float)SIN[clk[100] >> 22]) / 16384.0f;
  const float spreadK = (float)spread / 256.0f;
  for (int l = 0; l < 16; l++) {
    int rs = 0;
    for (int L = 0; L < 4; L++) {
      const int n = (16 + l) >> (4 - L);
      const int r = SIN[clk[32 + n] >> 22];
      rs += (((16 + l) >> (3 - L)) & 1) ? r : -r;
    }
    const int t = (rs * spread) >> 8;
    const int ang = (gA + ((t * 200) >> 14) + ((offA - 256) >> 1)) & 1023;
    cx[l] = SIN[(ang + 256) & 1023];
    sx[l] = SIN[ang];
    const float P = pg * (1.0f + (0.45f * spreadK * (float)SIN[clk[48 + l] >> 22]) / 16384.0f);
    Pq[l] = PFMath::ifloor(P * 256.0f + 0.5f);
    fQ[l] = PFMath::ifloor(65536.0f / P + 0.5f);
    sh[l] = 128 + ((SIN[clk[64 + l] >> 22] * 60) >> 14);
    tq[l] = TS[l] * tauQ;
    // the flow: along the cut beside the plate, turned by Offset; only the part across the stripes shows
    const int psi = (AN[(16 + l) >> (4 - lp)] + offA) & 1023;
    const int across = SIN[(psi - ang + 256) & 1023];
    const float v = ((vs + (0.8f * (float)SIN[clk[64 + l] >> 22]) / 16384.0f) * (float)across) / 16384.0f;
    int inc = PFMath::ifloor((v / P) * 4294.967296f + 0.5f);
    inc = inc < -2000000 ? -2000000 : inc > 2000000 ? 2000000 : inc;
    clk[80 + l] += us * (uint32_t)inc;
    pQ[l] = (int)(clk[80 + l] >> 16);
  }
  ready = true;
}

// the part of polygon src on one side of the line, into dst
inline void clip(int src, int dst, float nx, float ny, float m, float sgn) {
  const int cnt = PN[src];
  int out = 0;
  for (int i = 0; i < cnt; i++) {
    const int j = i + 1 == cnt ? 0 : i + 1;
    const float xi = PX[src * 8 + i], yi = PY[src * 8 + i], xj = PX[src * 8 + j], yj = PY[src * 8 + j];
    const float di = sgn * (m - (nx * xi + ny * yi));
    const float dj = sgn * (m - (nx * xj + ny * yj));
    if (di >= 0.0f) {
      PX[dst * 8 + out] = xi;
      PY[dst * 8 + out] = yi;
      out++;
    }
    if ((di >= 0.0f) != (dj >= 0.0f)) {
      const float f = di / (di - dj);
      PX[dst * 8 + out] = xi + (xj - xi) * f;
      PY[dst * 8 + out] = yi + (yj - yi) * f;
      out++;
    }
  }
  PN[dst] = out;
}

// the fifteen cut lines for this frame, as integer line tests
inline void lines() {
  PN[1] = 4;
  PX[8] = -32.0f; PY[8] = -64.0f;
  PX[9] = 32.0f; PY[9] = -64.0f;
  PX[10] = 32.0f; PY[10] = 64.0f;
  PX[11] = -32.0f; PY[11] = 64.0f;
  for (int n = 1; n < 16; n++) {
    const int a = AN[n];
    const float nx = (float)SIN[(a + 256) & 1023] / 16384.0f, ny = (float)SIN[a] / 16384.0f;
    const int cnt = PN[n];
    float m0 = 1e9f, m1 = -1e9f;
    for (int i = 0; i < cnt; i++) {
      const float d = nx * PX[n * 8 + i] + ny * PY[n * 8 + i];
      if (d < m0) m0 = d;
      if (d > m1) m1 = d;
    }
    if (cnt < 3) m0 = m1 = 0.0f;
    const float fq = 0.5f + (0.28f * (float)SIN[clk[16 + n] >> 22]) / 16384.0f;
    const float al = clampf(depth - (float)LVL[n], 0.0f, 1.0f);
    // an uncut plate has its positive side empty; the cut slides in from that edge
    const float m = m0 + (1.0f - al * (1.0f - fq)) * (m1 - m0);
    const int a8 = PFMath::ifloor(nx * 256.0f + 0.5f), b8 = PFMath::ifloor(ny * 256.0f + 0.5f);
    LA[n] = a8;
    LB[n] = b8;
    LC[n] = PFMath::ifloor(m * 256.0f + 31.5f * (float)a8 + 63.5f * (float)b8 + 0.5f);
    if (n < 8) {
      clip(n, 2 * n, nx, ny, m, 1.0f);
      clip(n, 2 * n + 1, nx, ny, m, -1.0f);
    }
  }
}

// one LED of leaf l: the colour packed as r << 16 | g << 8 | b
inline uint32_t shade(int l, int X, int Y) {
  const int aq = (X * cx[l] + Y * sx[l]) >> 6;
  const int bq = (Y * cx[l] - X * sx[l]) >> 6;
  const int den = 256 + ((bq * tq[l]) >> 14);
  const int u = (((((aq * fQ[l]) >> 8) * den) >> 8) + pQ[l]) & 0xffff;
  const int tv = (u < 32768 ? u : 65535 - u) >> 7;
  int r = 128 + (((tv - sh[l]) * Pq[l]) >> 9);
  r = r < 0 ? 0 : r > 255 ? 255 : r;
  return COLT[((int)PAIR[l] << 8) | r];
}

// Row spans. For row y a cut's test is s = LA * x - T, in 1/256 LED. Walking the
// tree on the row finds where each cut crosses it, so the LEDs on either side of
// the cut, more than half a LED away, take the leaf of that side without testing
// any line; lf holds that leaf, or 255 for the LEDs in the band by a cut, which
// are tested one by one. Float is used only to find the band's ends, which are
// widened by one LED, so a rounding there never changes a LED.
int T[16];
float INV[16];
uint8_t lf[FRAME_W];

void spans(int n, int x0, int x1) {
  if (x0 >= x1) return;
  if (n >= 16) {
    for (int x = x0; x < x1; x++) lf[x] = (uint8_t)(n - 16);
    return;
  }
  const int a = LA[n];
  if (a == 0) {
    const int s = -T[n];
    if (s > -128 && s < 128) {
      for (int x = x0; x < x1; x++) lf[x] = 255;
    } else {
      spans(2 * n + (s > 0 ? 1 : 0), x0, x1);
    }
    return;
  }
  const float p = (float)(T[n] - 128) * INV[n], q = (float)(T[n] + 128) * INV[n];
  int b0, b1, lo, hi;
  if (a > 0) {
    b0 = PFMath::ifloor(p);
    b1 = PFMath::ifloor(q) + 1;
    lo = 2 * n;
    hi = 2 * n + 1;
  } else {
    b0 = PFMath::ifloor(q);
    b1 = PFMath::ifloor(p) + 1;
    lo = 2 * n + 1;
    hi = 2 * n;
  }
  const int e0 = b0 < x1 ? b0 : x1;
  const int s1 = b1 + 1 > x0 ? b1 + 1 : x0;
  spans(lo, x0, e0);
  for (int x = (b0 > x0 ? b0 : x0); x < (b1 + 1 < x1 ? b1 + 1 : x1); x++) lf[x] = 255;
  spans(hi, s1, x1);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  lines();
  for (int n = 1; n < 16; n++) INV[n] = LA[n] != 0 ? 1.0f / (float)LA[n] : 0.0f;
  for (int y = 0; y < FRAME_H; y++) {
    const int Y = y - 63;
    for (int n = 1; n < 16; n++) T[n] = LC[n] - LB[n] * y;
    spans(1, 0, FRAME_W);
    for (int x = 0; x < FRAME_W; x++) {
      const int X = x - 31;
      const int leaf = lf[x];
      uint32_t col;
      if (leaf < 16) {
        col = shade(leaf, X, Y);
      } else {
        // within half an LED of a cut: find the nearest one on the way down, and mix in the plate on its other side
        int m = 1, best = 128, bn = 0, bb = 0, bl = 0;
        for (int L = 0; L < 4; L++) {
          const int s = LA[m] * x - T[m];
          const int as = s < 0 ? -s : s;
          const int bit = s > 0 ? 1 : 0;
          if (as < best) {
            best = as;
            bn = m;
            bb = bit;
            bl = L;
          }
          m = 2 * m + bit;
        }
        col = shade(m - 16, X, Y);
        if (bn) {
          int k = 2 * bn + (1 - bb);
          for (int L = bl + 1; L < 4; L++) k = 2 * k + (LA[k] * x - T[k] > 0 ? 1 : 0);
          const uint32_t alt = shade(k - 16, X, Y);
          const int wa = 128 - best, wo = 256 - wa;
          const int r = ((int)(col >> 16) * wo + (int)(alt >> 16) * wa) >> 8;
          const int g = ((int)((col >> 8) & 255) * wo + (int)((alt >> 8) & 255) * wa) >> 8;
          const int b = ((int)(col & 255) * wo + (int)(alt & 255) * wa) >> 8;
          col = ((uint32_t)r << 16) | ((uint32_t)g << 8) | (uint32_t)b;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(col >> 16), (uint8_t)((col >> 8) & 255), (uint8_t)(col & 255));
    }
  }
  PFCanvas::present();
}
}  // namespace DazzlePlates
