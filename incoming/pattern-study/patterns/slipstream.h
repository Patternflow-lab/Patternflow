// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Slipstream
// Author:  patternflow-lab
// Lineage: original, pattern round 685; the flow is the vorticity form of the Navier-Stokes equations on 40 by 72 cells with Arakawa's Jacobian and a penalized round body (Angot, Bruneau, Fabrie), and the bands are a sheet of 80 by 134 LEDs carried along backward with Catmull-Rom weights
// Twin:    incoming/pattern-study/patterns/slipstream.js (the JavaScript is the source of truth)
//
// The device's copy of Slipstream, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, thirteen a second, moves the spin of 40
// x 72 cells of water, nine reads and eleven multiplies a cell, and goes over
// the flow four times, six reads and a multiply a cell. It then carries 80 x
// 134 LEDs of the sheet: four reads and three multiplies each where the sheet
// lies open, twelve reads and fourteen multiplies in the one of seven where it
// is drawn thin. What each LED looks like is worked out with that and kept in
// one word. The flow is done in the frame a tick falls in and the sheet over
// the frames that follow it, so no frame does it all. A frame then mixes two
// words for each LED between the edges of the light, two multiplies and one
// table. setup() builds the tables and runs 240 ticks, about two
// seconds. The statics hold the water, 31 KB, so that it stays in fast memory;
// PFMem gives 43 KB for the sheet, 96 KB for what it looks like and 16 KB for
// the colours. No libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Slipstream {
const char* NAME = "Slipstream";
const char* const KNOB_LABELS[4] = {"Part", "Curl", "Veil", "Lining"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t X = 40, Y = 72;            // the water, in cells of two LEDs
constexpr int32_t DW = 80, DH = 134, OX = 8; // the sheet, in LEDs: eight more than the panel on either side, six more below
constexpr int32_t UP = 3, DN = DH + UP + 2;  // and three rows above it where the water comes in, and two below
constexpr int32_t TOP = 16384, MID = 8192;   // from one side of the sheet to the other, and the line it parts on
constexpr int32_t TICK = 75000;              // microseconds, 13 ticks a second, drawn as a straight line from one to the next
constexpr int32_t LEVELS = 16;
constexpr int32_t SOFT = 699;                // of the sheet from one LED to the next
constexpr int32_t FULL = 32000;
static const uint32_t WARM[5] = {0x000000, 0x2e1e06, 0x7c560e, 0xd2a432, 0xfff0b4};
static const uint32_t COOL[5] = {0x000000, 0x062622, 0x0e5e50, 0x3caa8c, 0x86dcb8};
static const uint32_t RATE[6] = {5800000, 13400000, 3800000, 2600000, 4600000, 3400000};  // the slow clocks, 2^32 to a turn
static const uint8_t SPREAD[LEVELS] = {1, 2, 3, 4, 6, 8, 10, 13, 17, 22, 29, 38, 50, 66, 90, 128};  // half of how much of the sheet one LED takes in, 256ths

float partK = 0.0f, curlK = 2.0f, veilK = 0.0f, liningK = 0.06f;  // where the Lab opens them

static int16_t C0[64], C1[64], C2[64], C3[64];  // the four weights of a smooth curve through four neighbours, by how far past the second one, in 64ths, Q12
static uint8_t NEAR[129];
static int16_t w[X * Y], past[X * Y];  // the spin of the water, and how fast it changed a tick ago
static int32_t p[X * Y];            // the flow that goes with it
static int16_t *store = nullptr, *d[2];  // which part of the sheet has come to each LED, now and next
static uint32_t *shown = nullptr, *see[3];  // and what that looks like, a tick ago, now and next
static uint32_t* LUT = nullptr;          // the colour across the sheet, ever more evened out
static uint8_t ends[10][DN], *L[2], *R[2], *l[3], *r[3];  // from where to where there is any of the sheet in each row, and any light
static int32_t T[2][X], U[3][X], V[3][X], CU[2][X], CV[2][X], SU[X], SV[X], G[2][X];
static uint32_t ph[6];
static int32_t acc, bx, by, mx, rad, part, nu, drag, dark, dim, rise, surge, run_, fast, apart, veil, lining, done;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int16_t held16(int32_t v) { return (int16_t)clip(v, -FULL, FULL); }
// the sine of a slow clock, Q14, Bhaskara's
static int32_t wave(int32_t i) {
  const int32_t a = (int32_t)(ph[i] >> 16), h = a & 32767, v = (h >> 6) * (512 - (h >> 6)), q = (int32_t)(((int64_t)v * 16384) / (81920 - (v >> 2)));
  return a & 32768 ? -q : q;
}
static int32_t one(int32_t u, const uint32_t* P, int32_t c) {
  const int32_t l = clip(u, 0, 1023), k = l >> 8, f = l & 255, a = (P[k] >> c) & 255, b = (P[k + 1] >> c) & 255;
  return a * 256 + (b - a) * f;
}

// what the knobs decide
static void turned(int32_t k1, int32_t k2, int32_t k3, int32_t k4) {
  part = 920 + ((k1 * (k1 < 0 ? 620 : 300)) >> 8);  // Q8 cells
  nu = 196 + 552960 / (128 + k2 + ((k2 * k2) >> 7));
  drag = k2 < 512 ? ((512 - k2) * (512 - k2)) >> 6 : 0;  // and at the low end the spin dies away
  if (k1 == apart && k3 == veil && k4 == lining) return;
  apart = k1;
  lining = k4;
  veil = k3;
  const int32_t lit = 204 + ((k3 * (k3 < 0 ? 114 : 52)) >> 8), gap = imax(3, 10 + ((lit * 15) >> 8) + ((k1 * (k1 < 0 ? 19 : 31)) >> 8));  // of 256, how much of the sheet is lit and how wide it parts
  const int32_t edge = imax(2, (lit - gap) / 5);  // and how softly it comes up beside the parting
  dark = imax(0, (256 - lit) * 32 - 256);  // nothing of the sheet is seen nearer its sides than this
  k4 = k4 > 24 ? k4 - 24 : k4 < -24 ? k4 + 24 : 0;
  // one colour across the sheet, 256 steps, and then the mean of it over ever more of the sheet
  static int32_t sum[257][3];
  for (int32_t i = 0; i < 256; i++) {
    const int32_t m = mag(2 * i - 255), u = clip(((m - gap - edge) * 1024) / (lit - gap - edge), 0, 1024);  // 1 at the middle, 255 at the rim; from the parting to the rim
    const uint32_t* P = i < 128 ? WARM : COOL;
    int32_t l;
    if (k4 >= 0) {  // the light lies along the parting and goes out toward the rim, once or in folds
      l = 1023 - (((u * (256 + ((k4 * 330) >> 8))) >> 8) & 1023);
    } else {  // or its brightest line moves out to the rim
      const int32_t top = (-k4 * 960) >> 8;
      l = u < top ? (u * 1023) / top : ((1024 - u) * 1023) / (1024 - top);
    }
    l = m < gap ? 0 : imin(l, imin(((m - gap) * 1023) / edge, (1024 - u) * 6));
    for (int32_t c = 0; c < 3; c++) sum[i + 1][c] = sum[i][c] + one(l, P, 16 - 8 * c);
  }
  for (int32_t j = 0; j < LEVELS; j++)
    for (int32_t i = 0; i < 256; i++) {
      const int32_t a = imax(0, i - SPREAD[j]), b = imin(256, i + SPREAD[j]), n = 512 * SPREAD[j];
      uint32_t v = 0;
      for (int32_t c = 0; c < 3; c++) v = v << 8 | (uint32_t)imin(255, (sum[b][c] - sum[a][c]) / n);
      LUT[j * 256 + i] = v;
    }
}
// where the hidden thing is, 256 to an LED of the sheet, and how big: it drifts and breathes over a minute or two
static void place() {
  mx = 10112 + ((wave(0) * 2200 + wave(1) * 900) >> 14);
  bx = mx + ((wave(4) * 500) >> 14);
  rad = part + ((((wave(5) * 280) >> 14) * part) >> 10);  // Q8 cells
  by = imax(4600 + ((wave(2) * 2600) >> 14), 2 * rad - 256);  // two and a half cells clear of where the water comes in, or it has nowhere to go but the walls
}
static void put(int32_t j) {
  const int32_t* t = T[j & 1];
  int16_t *a = w + j * X, *b = past + j * X;
  for (int32_t i = 1; i < X - 1; i++) {
    a[i] = held16(a[i] + ((3 * t[i] - b[i] + 8) >> 4));
    b[i] = (int16_t)t[i];
  }
}
static void flow() {
  for (int32_t i = 0; i < 6; i++) ph[i] += RATE[i];
  const int32_t x0 = bx, y0 = by;
  place();
  // how fast it all comes down, cells a tick, Q18. A change of pace is a change everywhere at once.
  const int32_t pace = fast ? 80000 : 57000 + ((wave(3) * 9000) >> 14), more = pace - run_;
  for (int32_t j = 0, c = 0; j < Y; j++)
    for (int32_t i = 0; i < X; i++, c++) p[c] -= more * i;
  run_ = pace;
  // The hidden thing: the water in it goes where it goes. What that takes from the flow turns up as spin along its rim.
  const int32_t hx = bx >> 1, hy = (by >> 1) + 768, us = (bx - x0) * 512, vs = (by - y0) * 512, rr = rad * rad;
  const int32_t inv = 2097152 / rad, i0 = (hx - rad) >> 8, i1 = ((hx + rad) >> 8) + 1, j0 = (hy - rad) >> 8, j1 = ((hy + rad) >> 8) + 1;
  for (int32_t j = j0; j <= j1; j++)
    for (int32_t i = i0; i <= i1; i++) {
      const int32_t c = j * X + i, dx = i * 256 - hx, dy = j * 256 - hy;
      int32_t q = clip((((rr - (dx + 128) * (dx + 128) - dy * dy) >> 8) * inv >> 14) + 128, 0, 256);
      if (q) {
        const int32_t e = (((p[c] - p[c + 1] - vs) >> 3) * q) >> 8;
        w[c] = held16(w[c] - e);
        w[c + 1] = held16(w[c + 1] + e);
      }
      q = clip((((rr - dx * dx - (dy + 128) * (dy + 128)) >> 8) * inv >> 14) + 128, 0, 256);
      if (q) {
        const int32_t e = (((p[c + X] - p[c] - us) >> 3) * q) >> 8;
        w[c] = held16(w[c] + e);
        w[c + X] = held16(w[c + X] - e);
      }
    }
  // The water carries its own spin along (Arakawa's sum, which neither makes nor loses any) and the spin spreads.
  for (int32_t j = 1; j < Y - 1; j++) {
    int32_t* t = T[j & 1];
    const int32_t* q = p + j * X;
    const int16_t* v = w + j * X;
    int32_t b = q[-X] >> 7, pn = q[1 - X] >> 7, pw = q[0] >> 7, pc = q[1] >> 7, m = q[X] >> 7, ps = q[X + 1] >> 7;  // the flow round this cell
    int32_t wb = v[-X], wn = v[1 - X], ww = v[0], wc = v[1], wm = v[X], ws = v[X + 1];                                // and its spin
    int32_t down = ps - pn, west = m - b + down;
    for (int32_t i = 1; i < X - 1; i++) {
      const int32_t e = q[i + 1 - X] >> 7, pe = q[i + 1] >> 7, a = q[i + 1 + X] >> 7, wr = v[i + 1 - X], we = v[i + 1], wa = v[i + 1 + X];
      const int32_t next = a - e, east = down + next, over = pe - pw;
      const int32_t s = we * east - ww * west - ws * (a - m + over) + wn * (e - b + over) + wa * (ps - pe) - wb * (pw - pn) - wm * (ps - pw) + wr * (pe - pn);
      t[i] = clip((((wn + ws + we + ww - 4 * wc) * nu) >> 13) - (((s >> 9) * 683) >> 12) - ((wc * drag) >> 13), -FULL, FULL);
      down = next;
      west = east;
      b = pn;
      pn = e;
      pw = pc;
      pc = pe;
      m = ps;
      ps = a;
      wb = wn;
      wn = wr;
      ww = wc;
      wc = we;
      wm = ws;
      ws = wa;
    }
    if (j > 1) put(j - 1);
  }
  put(Y - 2);
  memcpy(w + (Y - 1) * X, w + (Y - 2) * X, X * sizeof(int16_t));
  // and the flow that goes with that spin, a few steps nearer each tick, every other cell and then the ones between
  for (int32_t k = 0; k < 4; k++) {
    for (int32_t odd = 0; odd < 2; odd++)
      for (int32_t j = 1; j < Y - 1; j++) {
        int32_t* q = p + j * X;
        const int16_t* v = w + j * X;
        for (int32_t i = 1 + ((j + odd) & 1); i < X - 1; i += 2) q[i] += ((q[i - 1] + q[i + 1] + q[i - X] + q[i + X] - 4 * q[i] + v[i] * 8) * 460 + 512) >> 10;
      }
    memcpy(p + (Y - 1) * X + 1, p + (Y - 2) * X + 1, (X - 2) * sizeof(int32_t));
  }
}
// one row of cells: how far the water goes in a tick, 4096 to an LED
static void row(int32_t j) {
  const int32_t* q = p + j * X;
  int32_t *u = U[j % 3], *v = V[j % 3];
  const int32_t dn = j < Y - 1 ? X : 0;
  for (int32_t i = 1; i < X - 1; i++) {
    u[i] = (q[i + dn] - q[i - X]) >> 6;
    v[i] = (q[i - 1] - q[i + 1]) >> 6;
  }
  u[0] = u[X - 1] = 0;
  v[0] = v[1];
  v[X - 1] = v[X - 2];
}
// and less half of what it turns on the way
static void bent(int32_t j) {
  const int32_t *u = U[j % 3], *v = V[j % 3], *un = U[(j + 2) % 3], *us = U[(j + 1) % 3], *vn = V[(j + 2) % 3], *vs = V[(j + 1) % 3];
  int32_t *a = CU[j & 1], *b = CV[j & 1];
  for (int32_t i = 1; i < X - 1; i++) {
    a[i] = clip(u[i] - ((u[i] * (u[i + 1] - u[i - 1]) + v[i] * (us[i] - un[i])) >> 15), -8191, 8191);
    b[i] = clip(v[i] - ((u[i] * (v[i + 1] - v[i - 1]) + v[i] * (vs[i] - vn[i])) >> 15), -4095, 8191);
  }
  a[0] = a[X - 1] = 0;
  b[0] = b[1];
  b[X - 1] = b[X - 2];
}
// The rows above the sheet, where the water comes in with the parting over the middle of the drift, and the last one twice more below.
static void edges(int32_t k) {
  int16_t *to = d[k], *last = to + (DN - 3) * DW;
  int32_t a = DW, b = 0;
  for (int32_t x = 0; x < DW; x++) {
    const int32_t q = clip((x * 256 - mx + 3840) * 32 / 15, 0, TOP);
    to[x] = to[x + DW] = to[x + 2 * DW] = (int16_t)q;
    if (q != 0 && x < a) a = x;
    if (q != TOP) b = x;
  }
  memset(L[k], a, UP);
  memset(R[k], b, UP);
  for (int32_t y = DN - 2; y < DN; y++) {
    L[k][y] = L[k][DN - 3];
    R[k][y] = R[k][DN - 3];
    memcpy(to + y * DW, last, DW * sizeof(int16_t));
  }
}
// the sheet as it was so far from an LED, 4096 to an LED
static inline int16_t take(const int16_t* n1, int32_t u, int32_t v) {
  n1 += (v >> 12) * DW + (u >> 12);
  const int16_t* n2 = n1 + DW;
  const int32_t a = n1[0], b = n1[1], c = n2[0], f = n2[1], ab = b - a, cf = f - c, ac = c - a, fx = (u >> 6) & 63, fy = (v >> 6) & 63;
  if ((uint32_t)(ab + SOFT) <= 2 * SOFT && (uint32_t)(cf + SOFT) <= 2 * SOFT && (uint32_t)(ac + SOFT) <= 2 * SOFT) {  // where the sheet lies wide open, between the four nearest will do
    const int32_t h = ab * fx, k = cf * fx;
    return (int16_t)((a * 4096 + h * 64 + (ac * 64 + k - h) * fy) >> 12);
  }
  // where it is drawn thin, a smooth curve through four rows, and through four LEDs of the two nearest
  const int16_t *n0 = n1 - DW, *n3 = n2 + DW;
  const int32_t c0 = C0[fx], c1 = C1[fx], c2 = C2[fx], c3 = C3[fx];
  const int32_t h0 = (n0[0] * 64 + (n0[1] - n0[0]) * fx) >> 6, h3 = (n3[0] * 64 + (n3[1] - n3[0]) * fx) >> 6;
  const int32_t h1 = (c0 * n1[-1] + c1 * a + c2 * b + c3 * n1[2]) >> 12, h2 = (c0 * n2[-1] + c1 * c + c2 * f + c3 * n2[2]) >> 12;
  return (int16_t)clip((C0[fy] * h0 + C1[fy] * h1 + C2[fy] * h2 + C3[fy] * h3 + 2048) >> 12, imin(imin(a, b), imin(c, f)), imax(imax(a, b), imax(c, f)));
}
// How bright a row of cells is. The light is in the water that hurries on: where it hangs back or turns up again, it is dark.
// Past 176 it climbs at half the rate, so the fastest keeps its colour.
static void glow(int32_t j) {
  const int32_t *q = p + j * X, much = 230 + ((230 * surge) >> 8);
  int32_t* to = G[j & 1];
  for (int32_t i = 1; i < X - 1; i++) {
    const int32_t f = imax(0, (((q[i - 1] - q[i + 1]) >> 6) * much >> 10) - 60);
    to[i] = imin(250, f <= 176 ? f : 88 + (f >> 1));
  }
}
// What a row looks like: which colour, 256 across the sheet; how much of the sheet each LED takes in, 16 steps; and how bright, 0 to 250.
static void look(int32_t y) {
  const int32_t j = (y >> 1) + 3, near = imin(256, 8 + y * 6), bright = TOP - dim;  // it comes up out of the dark at the top
  if (!y) glow(3);
  if (y & 1) glow(j + 1);
  const int32_t *A = G[j & 1], *B = y & 1 ? G[(j + 1) & 1] : A;
  for (int32_t i = 3; i < X - 3; i++) SU[i] = A[i] + B[i];
  const int16_t *q = d[1] + (y + UP) * DW, *up = y ? q - DW : q, *dn = q + DW;
  int32_t first = OX, last = OX + W - 1;
  while (first < last && q[first] < dim) first++;
  while (last > first && q[last] > bright) last--;
  first = imax(OX, first - 1);
  last = imin(OX + W - 1, last + 1);
  l[2][y] = (uint8_t)first;
  r[2][y] = (uint8_t)last;
  uint32_t* to = see[2] + y * W - OX;
  memset(to + OX, 0, (size_t)(first - OX) * sizeof(uint32_t));
  for (int32_t x = last + 1; x < OX + W; x++) to[x] = 255;
  int32_t left = mag(q[first] - q[first - 1]);
  for (int32_t x = first; x <= last; x++) {
    const int32_t m = q[x], right = mag(q[x + 1] - m), wide = imin(128, ((imax(left, right) + imax(mag(m - up[x]), mag(m - dn[x]))) * 9) >> 10);
    left = right;
    to[x] = (uint32_t)imin(255, m >> 6) | (uint32_t)NEAR[wide] << 11 | (uint32_t)(((SU[x >> 1] + SU[(x + 1) >> 1]) * near) >> 10) << 18;
  }
}
// The sheet a tick on: each LED looks back along the water to where its bit of the sheet has come from. As far as this row, and
// the rest in the frames to come.
static void carry(int32_t until) {
  const int32_t rr = rad * 2 + 300, r2 = rr * rr;
  const uint8_t *a1 = L[0], *b1 = R[0];
  if (!done) {
    row(2);
    row(3);
    row(4);
    bent(3);
  }
  for (; done < until; done++) {
    const int32_t y = done, j = (y >> 1) + 3, e = y + UP;
    if (y & 1) {
      row(j + 2);
      bent(j + 1);
    }
    const int32_t from = imax(4, (imin(imin(a1[e - 2], a1[e - 1]), imin(a1[e], a1[e + 1])) - 2) & ~1), upto = imin(DW - 5, (imax(imax(b1[e - 2], b1[e - 1]), imax(b1[e], b1[e + 1])) + 2) | 1);
    const int32_t *A = CU[j & 1], *B = CV[j & 1], *A2 = y & 1 ? CU[(j + 1) & 1] : A, *B2 = y & 1 ? CV[(j + 1) & 1] : B;
    for (int32_t i = 0; i < X; i++) {
      SU[i] = A[i] + A2[i];
      SV[i] = B[i] + B2[i];
    }
    const int16_t* was = d[0] + e * DW;
    int16_t* to = d[1] + e * DW;
    memset(to, 0, (size_t)from * sizeof(int16_t));
    int32_t u = SU[from >> 1], v = SV[from >> 1];
    for (int32_t x = from; x < upto; x += 2) {
      const int32_t u2 = SU[(x >> 1) + 1], v2 = SV[(x >> 1) + 1];
      to[x] = take(was + x, -(u >> 1), -(v >> 1));
      to[x + 1] = take(was + x + 1, -((u + u2) >> 2), -((v + v2) >> 2));
      u = u2;
      v = v2;
    }
    for (int32_t x = upto + 1; x < DW; x++) to[x] = TOP;
    // under the hidden thing it is always the parting
    const int32_t dy = y * 256 - by, room = r2 - dy * dy;
    if (room > 0)
      for (int32_t x = (bx - rr) >> 8; x <= (bx + rr) >> 8; x++)
        if ((x * 256 - bx) * (x * 256 - bx) < room) to[x] = MID;
    int32_t first = from, last = upto;
    while (first < upto && to[first] == 0) first++;
    while (last > from && to[last] == TOP) last--;
    L[1][e] = (uint8_t)first;
    R[1][e] = (uint8_t)last;
    if (y > 0 && y <= H && !fast) look(y - 1);
  }
  if (done == DH) {
    edges(1);
    done++;
  }
}
template <typename P, int32_t N>
static inline void turn(P (&a)[N]) {
  P was = a[0];
  for (int32_t i = 1; i < N; i++) a[i - 1] = a[i];
  a[N - 1] = was;
}
static void step() {
  carry(DH);
  turn(d);
  turn(see);
  turn(L);
  turn(R);
  turn(l);
  turn(r);
  if (rise > 0) {
    rise--;
    surge += (288 - surge) >> 2;
  } else {
    surge -= (surge + 31) >> 5;
  }
  flow();
  dim = dark;
  done = 0;
}

void setup() {
  if (!store) store = (int16_t*)PFMem::alloc(2 * DW * DN * sizeof(int16_t));
  if (!shown) shown = (uint32_t*)PFMem::alloc(3 * W * H * sizeof(uint32_t));
  if (!LUT) LUT = (uint32_t*)PFMem::alloc(LEVELS * 256 * sizeof(uint32_t));
  if (!store || !shown || !LUT) return;
  for (int32_t i = 0; i < 2; i++) {
    d[i] = store + i * DW * DN;
    L[i] = ends[i];
    R[i] = ends[2 + i];
  }
  for (int32_t i = 0; i < 3; i++) {
    see[i] = shown + i * W * H;
    l[i] = ends[4 + i];
    r[i] = ends[7 + i];
  }
  for (int32_t i = 0; i < 64; i++) {
    C0[i] = (int16_t)((128 * i * i - i * i * i - 4096 * i) >> 7);
    C2[i] = (int16_t)((4096 * i + 256 * i * i - 3 * i * i * i) >> 7);
    C3[i] = (int16_t)((i * i * i - 64 * i * i) >> 7);
    C1[i] = (int16_t)(4096 - C0[i] - C2[i] - C3[i]);
  }
  for (int32_t i = 0, l = 0; i <= 128; i++) {
    while (l < LEVELS - 1 && SPREAD[l] < i) l++;
    NEAR[i] = (uint8_t)l;
  }
  memset(w, 0, sizeof(w));
  memset(past, 0, sizeof(past));
  memset(p, 0, sizeof(p));
  acc = bx = by = rise = surge = run_ = 0;
  apart = veil = lining = 999;
  turned(0, 512, 0, 15);  // where the Lab opens the knobs
  // It has been running for a while, at 1.4 times the pace: in water that much thicker it is the same flow in fewer ticks. A little
  // spin to one side of the hidden thing starts the swinging.
  for (int32_t i = 0; i < 6; i++) ph[i] = esp_random();
  for (int32_t j = 22; j < 34; j++)
    for (int32_t i = 21; i < 27; i++) w[j * X + i] = 4000;
  fast = 1;
  nu = (nu * 359) >> 8;
  place();
  for (int32_t i = 0; i < 75; i++) flow();
  edges(1);
  memset(L[1], L[1][0], DN);
  memset(R[1], R[1][0], DN);
  for (int32_t y = UP; y < DN; y++) memcpy(d[1] + y * DW, d[1], DW * sizeof(int16_t));
  done = DH + 1;
  for (int32_t i = 0; i < 165; i++) step();
  carry(DH);
  // and back to its own pace
  for (int32_t i = 0; i < X * Y; i++) {
    w[i] = (int16_t)((w[i] * 182) >> 8);
    past[i] = (int16_t)((past[i] * 130) >> 8);
    p[i] = (p[i] * 182) >> 8;
  }
  fast = 0;
  run_ = (run_ * 182) >> 8;
  turned(0, 512, 0, 15);
  for (int32_t i = 0; i < 3; i++) step();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &partK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &curlK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &veilK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &liningK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!store || !shown || !LUT) return;
  turned(clip(PFMath::ifloor(partK * 256.0f), -256, 256), clip(PFMath::ifloor(curlK * 256.0f), 0, 1024), clip(PFMath::ifloor(veilK * 256.0f), -256, 256), clip(PFMath::ifloor(liningK * 256.0f), -256, 256));
  if (input.btnPressed[0]) rise = 20;
  acc += (clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * (256 + surge)) >> 8;  // hurried, the water runs its clock faster
  while (acc >= TICK) {
    acc -= TICK;
    step();
  }
  carry(imin(DH, acc / 420));  // all of it by three quarters of the way to the next tick
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!store || !shown || !LUT) {
    PFCanvas::present();
    return;
  }
  const uint32_t f = (uint32_t)((acc * 8) / TICK), e = 8 - f;
  for (int32_t y = 0; y < H; y++) {
    const uint32_t *a = see[0] + y * W, *b = see[1] + y * W;
    const int32_t to = imax(r[0][y], r[1][y]) - OX;
    for (int32_t x = imin(l[0][y], l[1][y]) - OX; x <= to; x++) {
      const uint32_t m = a[x] * e + b[x] * f, c = LUT[((m >> 6) & 0xf00) | ((m >> 3) & 255)], k = m >> 22;  // all three at once, between a tick ago and now
      if (!c || !k) continue;
      const uint32_t rb = (c & 0xff00ff) * k, gg = ((c >> 8) & 255) * k;
      PFCanvas::setPixel(x, y, (uint8_t)imin(255, (int32_t)(rb >> 23)), (uint8_t)imin(255, (int32_t)(gg >> 7)), (uint8_t)imin(255, (int32_t)((rb & 65535) >> 7)));
    }
  }
  PFCanvas::present();
}
}  // namespace Slipstream
