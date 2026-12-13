// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Glaze Search
// Author:  patternflow-lab
// Lineage: original, pattern round 446; picture approximation by greedy random search over translucent primitives, as in Michael Fogleman's Primitive (2016)
// Twin:    incoming/pattern-study/patterns/glaze-search.js (the JavaScript is the source of truth)
//
// The device's copy of Glaze Search, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A shape is kept as its span on each row it reaches, two bytes a row,
// worked out once when it is thrown, so painting it and weighing it are plain
// runs along rows. A step brings sixteen rows of the hidden picture up to
// date and then does one of two things: it weighs up to six throws, each in
// two runs over the LEDs it covers (the colour and the ink nearest it, then
// the change in squared difference), or it lays the best one and repaints the kept shapes, oldest
// first. The picture (24 KB), the painting (24 KB) and the spans (23 KB) are
// allocated once in setup(); draw() copies the painting out and lights the
// newest shape's edge. No libm call runs after setup(), and nothing is
// allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace GlazeSearch {
const char* NAME = "Glaze Search";
const char* const KNOB_LABELS[4] = {"Shape", "Budget", "Glaze", "Tries"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int KMAX = 90;         // shapes the painting can hold
constexpr int NB = 5;            // blobs of colour in the hidden picture
static const int32_t BR[NB] = {400, 330, 270, 210, 160};  // their sizes, 16ths of an LED
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int EVAL = 6;          // throws weighed in a step
constexpr int AIM = 4;           // LEDs looked at to aim a throw
constexpr int SPOT = 5;          // spots looked at to place a blob
constexpr int WARM = 240;        // steps run before the first frame: 8 s
constexpr uint8_t NONE = 255;    // a row a shape does not reach

// the hidden picture's colours, red, green, blue: amber, rose, azure, lime, violet, gold, teal, coral
static const int32_t PAL[24] = {255, 140, 30, 255, 60, 120, 40, 140, 255, 140, 255, 60, 170, 80, 255, 255, 210, 60, 30, 230, 190, 255, 100, 70};
constexpr int NPAL = 8;
// each ink's length squared, whole and over 256, to find the ink nearest a colour
static int32_t PN[NPAL];
static int32_t PN2[NPAL];
// the shapes kept, the glaze, the throws and the most a throw adds to its 3 LEDs, at nine places on their knobs
static const int32_t BUDGET[9] = {3, 5, 8, 14, 24, 36, 52, 70, 90};
static const int32_t ALPHA[9] = {38, 56, 80, 108, 140, 168, 196, 226, 256};
static const int32_t TRIES[9] = {1, 2, 3, 5, 8, 12, 18, 26, 36};
static const int32_t REACH[9] = {960, 880, 800, 720, 640, 560, 480, 420, 360};
// and the fewest steps between two shapes: a painting of few shapes keeps each about 3 s
static const int32_t PACE[9] = {29, 17, 10, 5, 1, 1, 1, 1, 1};

static int16_t SIN[4097];  // Q15, 4096 steps a turn and one more
static uint8_t GAU[512];

static uint8_t* T = nullptr;   // the hidden picture
static uint8_t* C = nullptr;   // the painting
static uint8_t* SA = nullptr;  // each shape's span on each row
static uint8_t* SB = nullptr;

static int32_t trow = 0;
static int32_t bx[NB], by[NB], ax[NB], ay[NB], p1[NB], p2[NB], r1[NB], r2[NB], br[NB], bc[NB];
static int32_t BX[NB], BY[NB], IR[NB];
static int32_t jumpT = 0;
static int32_t SY0[KMAX], SY1[KMAX], SR[KMAX], SG[KMAX], SBL[KMAX], SAL[KMAX];
static int32_t tail = 0, count = 0;
static uint8_t CA[H], CB[H], BA[H], BB[H];
static int32_t cy0 = 0, cy1 = -1, by0 = 0, by1 = -1;
static int32_t bestD = 0, bestR = 0, bestG = 0, bestB = 0;
static int32_t tries = 0;
static int32_t since = 0;
static bool lay = false;
static int32_t newest = -1, flash = 0;
static int32_t VX[4], VY[4];

static uint32_t seed = 1;
static int32_t tacc = 0;
static bool inited = false;
static int32_t k1V = 4096, k2V = 2048, k3V = 2048, k4V = 2170;

float shapeK = 0.0f, budgetK = 2.0f, glazeK = 0.0f, triesK = 0.06f;  // where the Lab opens them

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t sinP(int32_t p) { return SIN[(p >> 12) & 4095]; }
// division rounded down and up for a divisor above 0, as Math.floor gives it
static inline int32_t fdiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }
static inline int32_t cdiv(int32_t a, int32_t b) { return -fdiv(-a, b); }

static int32_t isqrt(int32_t n) {
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static inline int32_t lerp9(const int32_t* tab, int32_t t) {
  const int32_t p = t * 8;
  const int32_t i = p >> 12;
  if (i >= 8) return tab[8];
  return tab[i] + (((tab[i + 1] - tab[i]) * (p & 4095)) >> 12);
}

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  {
    // a blob's light against its distance² over its radius², 128ths: 256 e^-(i/128), less what is left at 4
    int32_t g = 256 * 256;
    for (int i = 0; i < 512; i++) {
      const int32_t v = (g >> 8) - 5;
      GAU[i] = (uint8_t)(v > 0 ? v : 0);
      g = (int32_t)(((int64_t)g * 65026) / 65536);
    }
  }
  for (int i = 0; i < NPAL; i++) {
    PN[i] = PAL[i * 3] * PAL[i * 3] + PAL[i * 3 + 1] * PAL[i * 3 + 1] + PAL[i * 3 + 2] * PAL[i * 3 + 2];
    PN2[i] = PN[i] >> 8;
  }
  if (!T) {
    T = (uint8_t*)PFMem::alloc(N * 3);
    C = (uint8_t*)PFMem::alloc(N * 3);
    SA = (uint8_t*)PFMem::alloc(KMAX * H);
    SB = (uint8_t*)PFMem::alloc(KMAX * H);
  }
  inited = false;
  tacc = 0;
  trow = 0;
}

// ---- the hidden picture ----

static void blob(int j) {
  // it goes where the others are not: the farthest of a few spots from the middles of the others
  int32_t far = -1;
  for (int t = 0; t < SPOT; t++) {
    const int32_t x = 160 + rndInt(705);
    const int32_t y = 240 + rndInt(1569);
    int32_t m = 0x7fffffff;
    for (int i = 0; i < NB; i++) {
      if (i == j || bc[i] < 0) continue;
      const int32_t dx = x - bx[i];
      const int32_t dy = y - by[i];
      const int32_t d = dx * dx + dy * dy;
      if (d < m) m = d;
    }
    if (m > far) {
      far = m;
      bx[j] = x;
      by[j] = y;
    }
  }
  ax[j] = 160 + rndInt(321);  // it wanders 10 to 30 LEDs either way across, 15 to 45 up and down
  ay[j] = 240 + rndInt(481);
  // but its middle stays on the panel
  if (ax[j] > bx[j]) ax[j] = bx[j];
  if (ax[j] > 1024 - bx[j]) ax[j] = 1024 - bx[j];
  if (ay[j] > by[j]) ay[j] = by[j];
  if (ay[j] > 2048 - by[j]) ay[j] = 2048 - by[j];
  p1[j] = rndInt(65536) << 8;
  p2[j] = rndInt(65536) << 8;
  r1[j] = 3000 + rndInt(6000);  // across and back in 1 to 3 minutes
  r2[j] = 2400 + rndInt(4800);
  // each place in the picture keeps one size, 25 LEDs to 10 across its middle, so the picture holds the same light whichever blobs it has
  br[j] = BR[j];
  int32_t c = rndInt(NPAL);
  for (int i = 0; i < NB; i++)
    if (i != j && bc[i] == c) c = (c + 1 + rndInt(NPAL - 1)) % NPAL;
  bc[j] = c;
  IR[j] = 8388608 / ((br[j] * br[j]) >> 4);
}

static void moveBlobs() {
  for (int j = 0; j < NB; j++) {
    p1[j] = (p1[j] + r1[j]) & 0xffffff;
    p2[j] = (p2[j] + r2[j]) & 0xffffff;
    BX[j] = bx[j] + ((sinP(p1[j]) * ax[j]) >> 15);
    BY[j] = by[j] + ((sinP(p2[j]) * ay[j]) >> 15);
  }
}

// bring rows y0..y1 of the hidden picture up to date
static void pictureRows(int y0, int y1) {
  for (int y = y0; y <= y1; y++) {
    const int32_t Y = y * 16 + 8;
    // a dark ground, navy at the top easing to plum at the foot
    const int32_t gr = 4 + ((y * 14) >> 7);
    const int32_t gg = 3;
    const int32_t gb = 18 - ((y * 6) >> 7);
    for (int x = 0; x < W; x++) {
      const int32_t X = x * 16 + 8;
      int32_t r = gr;
      int32_t g = gg;
      int32_t b = gb;
      for (int j = 0; j < NB; j++) {
        const int32_t R2 = br[j] << 1;
        const int32_t dx = X - BX[j];
        const int32_t dy = Y - BY[j];
        if (dx >= R2 || dx <= -R2 || dy >= R2 || dy <= -R2) continue;
        const int32_t i = (((dx * dx + dy * dy) >> 4) * IR[j]) >> 16;
        if (i >= 512) continue;
        // flat-topped: the light falls as e^-((d/r)^4 / 2), a full colour with a short fringe
        const int32_t i2 = (i * i) >> 8;
        if (i2 >= 512) continue;
        const int32_t w = GAU[i2];
        const int c = bc[j] * 3;
        r += (PAL[c] * w) >> 8;
        g += (PAL[c + 1] * w) >> 8;
        b += (PAL[c + 2] * w) >> 8;
      }
      const int q = (y * W + x) * 3;
      T[q] = (uint8_t)(r > 255 ? 255 : r);
      T[q + 1] = (uint8_t)(g > 255 ? 255 : g);
      T[q + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

// ---- throws ----

// the span of a convex polygon of n corners on every row, into A and B; false if it misses the panel
static bool polySpans(int n, uint8_t* A, uint8_t* B) {
  int32_t ymin = VY[0];
  int32_t ymax = VY[0];
  for (int k = 1; k < n; k++) {
    if (VY[k] < ymin) ymin = VY[k];
    if (VY[k] > ymax) ymax = VY[k];
  }
  int32_t y0 = cdiv(ymin - 8, 16);
  int32_t y1 = fdiv(ymax - 8, 16);
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  cy0 = y0;
  cy1 = y1;
  bool any = false;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t Y = y * 16 + 8;
    int32_t xmin = 1 << 20;
    int32_t xmax = -(1 << 20);
    for (int k = 0; k < n; k++) {
      int32_t xa = VX[k];
      int32_t ya = VY[k];
      int32_t xb = VX[(k + 1) % n];
      int32_t yb = VY[(k + 1) % n];
      if (ya == yb) continue;
      if (ya > yb) {
        int32_t t = xa;
        xa = xb;
        xb = t;
        t = ya;
        ya = yb;
        yb = t;
      }
      if (Y < ya || Y > yb) continue;
      const int32_t X = xa + fdiv((Y - ya) * (xb - xa), yb - ya);
      if (X < xmin) xmin = X;
      if (X > xmax) xmax = X;
    }
    int32_t xs = cdiv(xmin - 8, 16);
    int32_t xe = fdiv(xmax - 8, 16);
    if (xs < 0) xs = 0;
    if (xe > W - 1) xe = W - 1;
    if (xmin > xmax || xs > xe) {
      A[y] = NONE;
      B[y] = 0;
    } else {
      A[y] = (uint8_t)xs;
      B[y] = (uint8_t)xe;
      any = true;
    }
  }
  return any;
}

// the span of an ellipse on every row
static bool ellipseSpans(int32_t cx, int32_t cy, int32_t rx, int32_t ry, uint8_t* A, uint8_t* B) {
  int32_t y0 = cdiv(cy - ry - 8, 16);
  int32_t y1 = fdiv(cy + ry - 8, 16);
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  cy0 = y0;
  cy1 = y1;
  bool any = false;
  const int32_t ry2 = ry * ry;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 16 + 8 - cy;
    const int32_t e = ry2 - dy * dy;
    if (e < 0) {
      A[y] = NONE;
      B[y] = 0;
      continue;
    }
    const int32_t hw = fdiv(rx * isqrt(e), ry);
    int32_t xs = cdiv(cx - hw - 8, 16);
    int32_t xe = fdiv(cx + hw - 8, 16);
    if (xs < 0) xs = 0;
    if (xe > W - 1) xe = W - 1;
    if (xs > xe) {
      A[y] = NONE;
      B[y] = 0;
    } else {
      A[y] = (uint8_t)xs;
      B[y] = (uint8_t)xe;
      any = true;
    }
  }
  return any;
}

// throw one shape of the kind Shape gives, into CA and CB
static bool throwShape() {
  const int32_t p = k1V;
  const int32_t s0 = p >> 12;
  int32_t kind = s0 >= 3 ? 3 : s0;
  if (s0 < 3 && rndInt(4096) < (p & 4095)) kind = s0 + 1;
  // it is thrown at the worst of a few LEDs picked at random: where the painting is furthest from the picture
  int32_t cx = 0;
  int32_t cy = 0;
  int32_t worst = -1;
  for (int s = 0; s < AIM; s++) {
    const int32_t x = rndInt(W);
    const int32_t y = rndInt(H);
    const int q = (y * W + x) * 3;
    const int32_t d0 = (int32_t)C[q] - T[q];
    const int32_t d1 = (int32_t)C[q + 1] - T[q + 1];
    const int32_t d2 = (int32_t)C[q + 2] - T[q + 2];
    const int32_t e = (d0 < 0 ? -d0 : d0) + (d1 < 0 ? -d1 : d1) + (d2 < 0 ? -d2 : d2);
    if (e > worst) {
      worst = e;
      cx = x * 16 + 8;
      cy = y * 16 + 8;
    }
  }
  // sizes run from 3 LEDs to 43 at the opening budget, most of them small
  const int32_t u1 = rndInt(256);
  const int32_t u2 = rndInt(256);
  const int32_t sz = 48 + ((u1 * u2 * lerp9(REACH, k2V)) >> 16);
  if (kind == 0) {
    const int32_t hx = 8 + ((sz * rndInt(257)) >> 8);
    const int32_t hy = 8 + ((((sz * 3) >> 1) * rndInt(257)) >> 8);
    VX[0] = cx - hx;
    VY[0] = cy - hy;
    VX[1] = cx + hx;
    VY[1] = cy - hy;
    VX[2] = cx + hx;
    VY[2] = cy + hy;
    VX[3] = cx - hx;
    VY[3] = cy + hy;
    return polySpans(4, CA, CB);
  }
  if (kind == 1) {
    const int32_t rx = 12 + ((sz * rndInt(257)) >> 8);
    const int32_t ry = 12 + ((((sz * 3) >> 1) * rndInt(257)) >> 8);
    return ellipseSpans(cx, cy, rx, ry, CA, CB);
  }
  if (kind == 2) {
    for (int k = 0; k < 3; k++) {
      VX[k] = cx + (((rndInt(513) - 256) * sz * 2) >> 8);
      VY[k] = cy + (((rndInt(513) - 256) * sz * 3) >> 8);
    }
    return polySpans(3, CA, CB);
  }
  // a stroke: a long thin quad at any angle
  const int32_t a = rndInt(2048);
  const int32_t c = SIN[(a + 1024) & 4095];
  const int32_t s = SIN[a & 4095];
  const int32_t L = sz + (sz >> 1);
  const int32_t w = 10 + rndInt(20);
  const int32_t lx = (c * L) >> 15;
  const int32_t ly = (s * L) >> 15;
  const int32_t nx = (-s * w) >> 15;
  const int32_t ny = (c * w) >> 15;
  VX[0] = cx - lx + nx;
  VY[0] = cy - ly + ny;
  VX[1] = cx + lx + nx;
  VY[1] = cy + ly + ny;
  VX[2] = cx + lx - nx;
  VY[2] = cy + ly - ny;
  VX[3] = cx - lx - nx;
  VY[3] = cy - ly - ny;
  return polySpans(4, CA, CB);
}

// weigh the throw in CA, CB at glaze a: the ink that brings the painting nearest the picture under it,
// and how much nearer, as the change in squared difference (below 0 is better)
static void weigh(int32_t a) {
  int32_t n = 0;
  int32_t sr = 0;
  int32_t sg = 0;
  int32_t sb = 0;
  const int32_t ka = 256 - a;
  for (int32_t y = cy0; y <= cy1; y++) {
    const int32_t xa = CA[y];
    if (xa == NONE) continue;
    const int32_t xb = CB[y];
    int q = (y * W + xa) * 3;
    for (int32_t x = xa; x <= xb; x++, q += 3) {
      sr += ((int32_t)T[q] << 8) - ka * C[q];
      sg += ((int32_t)T[q + 1] << 8) - ka * C[q + 1];
      sb += ((int32_t)T[q + 2] << 8) - ka * C[q + 2];
      n++;
    }
  }
  if (n == 0) return;
  const int32_t na = n * a;
  int32_t fr = sr <= 0 ? 0 : fdiv(sr, na);
  if (fr > 255) fr = 255;
  int32_t fg = sg <= 0 ? 0 : fdiv(sg, na);
  if (fg > 255) fg = 255;
  int32_t fb = sb <= 0 ? 0 : fdiv(sb, na);
  if (fb > 255) fb = 255;
  // the shape takes the ink nearest that colour, at the strength nearest it: the difference grows
  // with the square of the distance from that colour, so the nearest ink is also the best one
  int32_t bi = -1;
  int32_t bs = 0;
  int32_t bd = 0;
  for (int32_t i = 0; i < NPAL; i++) {
    const int32_t dt = fr * PAL[i * 3] + fg * PAL[i * 3 + 1] + fb * PAL[i * 3 + 2];
    const int32_t dd = dt >> 4;
    const int32_t s = (dd * dd) / PN2[i];
    if (s > bs) {
      bs = s;
      bi = i;
      bd = dt;
    }
  }
  int32_t cr = 0;
  int32_t cg = 0;
  int32_t cb = 0;
  if (bi >= 0) {
    cr = (PAL[bi * 3] * bd) / PN[bi];
    if (cr > 255) cr = 255;
    cg = (PAL[bi * 3 + 1] * bd) / PN[bi];
    if (cg > 255) cg = 255;
    cb = (PAL[bi * 3 + 2] * bd) / PN[bi];
    if (cb > 255) cb = 255;
  }
  int32_t d = 0;
  for (int32_t y = cy0; y <= cy1; y++) {
    const int32_t xa = CA[y];
    if (xa == NONE) continue;
    const int32_t xb = CB[y];
    int q = (y * W + xa) * 3;
    for (int32_t x = xa; x <= xb; x++, q += 3) {
      int32_t c = C[q];
      int32_t t = T[q];
      int32_t e1 = c + (((cr - c) * a) >> 8) - t;
      int32_t e0 = c - t;
      d += (e1 * e1 - e0 * e0) >> 4;
      c = C[q + 1];
      t = T[q + 1];
      e1 = c + (((cg - c) * a) >> 8) - t;
      e0 = c - t;
      d += (e1 * e1 - e0 * e0) >> 4;
      c = C[q + 2];
      t = T[q + 2];
      e1 = c + (((cb - c) * a) >> 8) - t;
      e0 = c - t;
      d += (e1 * e1 - e0 * e0) >> 4;
    }
  }
  if (bestD <= d) return;
  bestD = d;
  bestR = cr;
  bestG = cg;
  bestB = cb;
  by0 = cy0;
  by1 = cy1;
  for (int32_t y = cy0; y <= cy1; y++) {
    BA[y] = CA[y];
    BB[y] = CB[y];
  }
}

// paint every shape kept, oldest first, over the bare ground
static void repaint() {
  for (int q = 0; q < N * 3; q += 3) {
    C[q] = 2;
    C[q + 1] = 2;
    C[q + 2] = 6;
  }
  for (int32_t m = 0; m < count; m++) {
    const int k = (tail + m) % KMAX;
    const int32_t a = SAL[k];
    const int32_t r = SR[k];
    const int32_t g = SG[k];
    const int32_t b = SBL[k];
    const int o = k * H;
    for (int32_t y = SY0[k]; y <= SY1[k]; y++) {
      const int32_t xa = SA[o + y];
      if (xa == NONE) continue;
      const int32_t xb = SB[o + y];
      int q = (y * W + xa) * 3;
      for (int32_t x = xa; x <= xb; x++, q += 3) {
        C[q] = (uint8_t)(C[q] + (((r - C[q]) * a) >> 8));
        C[q + 1] = (uint8_t)(C[q + 1] + (((g - C[q + 1]) * a) >> 8));
        C[q + 2] = (uint8_t)(C[q + 2] + (((b - C[q + 2]) * a) >> 8));
      }
    }
  }
}

static void initWorld() {
  uint32_t s = rnd32();
  if (s == 0) s = 0x9e3779b9u;
  seed = s;
  for (int j = 0; j < NB; j++) bc[j] = -1;
  for (int j = 0; j < NB; j++) blob(j);
  jumpT = 450 + rndInt(450);
  moveBlobs();
  pictureRows(0, H - 1);
  tail = 0;
  count = 0;
  tries = 0;
  since = 0;
  bestD = 0;
  lay = false;
  newest = -1;
  flash = 0;
  repaint();
}

static void step() {
  const int32_t budget = lerp9(BUDGET, k2V);
  const int32_t a = lerp9(ALPHA, k3V);
  const int32_t ntries = lerp9(TRIES, k4V);
  const int32_t pace = lerp9(PACE, k2V);
  if (since < 1000) since++;
  // the hidden picture drifts, and now and then a blob of it goes and another comes somewhere else
  if (--jumpT <= 0) {
    jumpT = 450 + rndInt(450);
    blob(rndInt(NB));
  }
  moveBlobs();
  pictureRows(trow, trow + 15);
  trow = (trow + 16) & (H - 1);
  if (flash > 0) flash--;
  if (lay) {
    // lay the best throw over the others, lift the oldest away if the painting is full, and repaint
    while (count >= budget) {
      tail = (tail + 1) % KMAX;
      count--;
    }
    const int k = (tail + count) % KMAX;
    count++;
    SY0[k] = by0;
    SY1[k] = by1;
    const int o = k * H;
    for (int32_t y = by0; y <= by1; y++) {
      SA[o + y] = BA[y];
      SB[o + y] = BB[y];
    }
    SR[k] = bestR;
    SG[k] = bestG;
    SBL[k] = bestB;
    SAL[k] = a;
    newest = k;
    flash = 8;
    lay = false;
    tries = 0;
    since = 0;
    bestD = 0;
    repaint();
    return;
  }
  // a painting holding more than the budget lets go of its oldest shapes, one a step
  if (count > budget) {
    tail = (tail + 1) % KMAX;
    count--;
    if (count == 0) newest = -1;
    repaint();
    return;
  }
  for (int e = 0; e < EVAL && tries < ntries; e++) {
    tries++;
    if (throwShape()) weigh(a);
  }
  if (tries >= ntries) {
    // a shape only goes on if it brings the painting nearer, and not before its time
    if (bestD >= 0)
      tries = 0;
    else if (since >= pace)
      lay = true;
  }
}

static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }

static void readKnobs() {
  k1V = clampI(PFMath::ifloor((shapeK + 1.0f) * 4096.0f), 0, 12288);
  k2V = clampI(PFMath::ifloor(budgetK * 1024.0f), 0, 4096);
  k3V = clampI(PFMath::ifloor((glazeK + 1.0f) * 2048.0f), 0, 4096);
  k4V = clampI(PFMath::ifloor((triesK + 1.0f) * 2048.0f), 0, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &shapeK, -1.0f, 2.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &budgetK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &glazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &triesK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int q = (row + x) * 3;
      PFCanvas::setPixel(x, y, C[q], C[q + 1], C[q + 2]);
    }
  }
  // the newest shape's edge glints as it lands
  if (newest >= 0 && flash > 0) {
    const int k = newest;
    const int o = k * H;
    const int32_t f = flash * 14;
    for (int32_t y = SY0[k]; y <= SY1[k]; y++) {
      const int32_t xa = SA[o + y];
      if (xa == NONE) continue;
      const int32_t xb = SB[o + y];
      const bool edge = y == SY0[k] || y == SY1[k] || SA[o + y - 1] == NONE || SA[o + y + 1] == NONE;
      for (int32_t x = xa; x <= xb; x++) {
        if (!edge && x != xa && x != xb) continue;
        const int q = (y * W + x) * 3;
        PFCanvas::setPixel(x, y, (uint8_t)(C[q] + (((255 - C[q]) * f) >> 8)), (uint8_t)(C[q + 1] + (((255 - C[q + 1]) * f) >> 8)),
                           (uint8_t)(C[q + 2] + (((255 - C[q + 2]) * f) >> 8)));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace GlazeSearch
