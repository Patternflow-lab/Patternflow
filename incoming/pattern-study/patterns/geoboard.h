// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Geoboard
// Author:  patternflow-lab
// Lineage: Caleb Gattegno's geoboard (1950s), rubber bands on a grid of nails; a band let go of one peg contracts to the shortest loop around the pegs left, the convex chain of the pegs inside the swept triangle; original code, pattern round 485.
// Twin:    incoming/pattern-study/patterns/geoboard.js (the JavaScript is the source of truth)
//
// The device's copy of Geoboard, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves the finger and at most twelve bands; a hook
// or a release tests the band's sides against each other, and a release finds
// the hull of the pegs inside one triangle, both only when the finger acts. A
// frame copies the board, and for each side of each band walks the LEDs within
// two LEDs of it along its long axis, keeping the nearest distance in one byte
// per LED; a ringing side is six short sides, and the arc round each peg one
// or two more. Each band is then laid over the frame from the list of LEDs it
// touched, through a profile table, and the peg heads go on last. setup()
// builds the tables and allocates the board, the frame, the distance and the
// touched list, 72 KB, once. No libm call runs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Geoboard {
const char* NAME = "Geoboard";
const char* const KNOB_LABELS[4] = {"Pegs", "Bands", "Span", "Pinch"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int32_t MAXB = 12;     // bands at most
constexpr int32_t VMAX = 12;     // corners a band may hold
constexpr int32_t PRE = 1200;    // steps run before the first frame
constexpr int32_t RQ = 20;       // a band's half width, 16ths of an LED
constexpr int32_t ROUT = 28;     // the distance its cover reaches
constexpr int32_t SNAPN = 14;
constexpr int32_t LAYN = 12;
constexpr int32_t LIFTN = 10;
constexpr int32_t NPAL = 8;
constexpr int32_t MAXP = 320;    // pegs a triangle may hold, and its corners

float pegsK = 0.0f, bandsK = 2.0f, spanK = 0.0f, pinchK = 0.06f;  // where the Lab opens them

static const int32_t SPACINGS[7] = {12, 10, 9, 8, 7, 6, 5};
static const int32_t COUNTS[9] = {2, 3, 4, 5, 6, 7, 8, 10, 12};
static const int32_t SPANF[5] = {49, 140, 400, 820, 1500};
static const int32_t PAL[NPAL][3] = {
    {232, 60, 40}, {250, 122, 18}, {96, 196, 60}, {20, 178, 160},
    {46, 104, 236}, {142, 70, 222}, {238, 78, 140}, {228, 212, 40},
};
static const int32_t HALF[7] = {0, 2048, 3547, 4096, 3547, 2048, 0};
static const int32_t HEAD[16] = {0, 120, 120, 0, 120, 256, 230, 120, 120, 230, 200, 120, 0, 120, 120, 0};

static int16_t SIN[4096];
static uint8_t SQ[ROUT * ROUT + 1];
static int32_t PA[ROUT + 1];
static int32_t PS[ROUT + 1];
static int32_t EASE[33];

static uint8_t* BG = nullptr;     // the board under the lamp
static uint8_t* FB = nullptr;     // this frame
static uint8_t* DIST = nullptr;   // nearest side of the band being drawn, 16ths of an LED
static uint16_t* TOUCH = nullptr; // the LEDs it touched
static int32_t ntouch = 0;

struct Band {
  int32_t st, tm, cool, n;
  int32_t vc[VMAX + 2], vr[VMAX + 2];
  int32_t col, amp, rt;
  int32_t e, gx, gy, qc, qr, dur, mv;
  int32_t i, fx, fy, fvx, fvy, tx, ty, chn;
  int32_t chc[16], chr[16];
  int32_t bs, bu, blen, be;
};
static Band bands[MAXB];
static int32_t ord[MAXB];

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t sp = 8, cols = 8, rows = 16, x0 = 4, y0 = 4, gi = -1;
static int32_t waitF = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
// scratch for the hull and the band tests
static int32_t XS[MAXP], YS[MAXP], IDX[MAXP], HULL[2 * MAXP + 2];
static int32_t OC[64], OR[64];
static int32_t TC[VMAX + 4], TR[VMAX + 4];
static int32_t PX[VMAX + 4], PY[VMAX + 4];
static int32_t UX[VMAX + 4], UY[VMAX + 4], FF[VMAX + 4];
static const int32_t RWRAP = 28;

static bool ready() { return BG && FB && DIST && TOUCH; }

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t m) { return (int32_t)(((nextR() >> 16) * (uint32_t)m) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sgn(int32_t v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }
static inline int32_t cross(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t cx, int32_t cy) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n;
  int32_t y = (x + 1) / 2;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2;
  }
  return x;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(pegsK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(bandsK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(spanK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(pinchK * 4096.0f)));
}

static inline int32_t gridIndex() { return ((k1V + 4096) * 6 + 4096) >> 13; }
static inline int32_t countOf() { return COUNTS[(k2V + 512) >> 10]; }
static int32_t spanFrac() {
  const int32_t u = k3V + 4096;
  const int32_t j = u >> 11;
  if (j >= 4) return SPANF[4];
  return SPANF[j] + ((SPANF[j + 1] - SPANF[j]) * (u & 2047)) / 2048;
}
static inline int32_t reachOf() { return 10 + (((k3V + 4096) * 36) >> 13); }
static inline int32_t pinchOf() { return k4V < 0 ? (((k4V + 4096) * 585) >> 12) : 585 + ((k4V * 2000) >> 12); }
static inline int32_t breakBase() { return k3V < 0 ? 0 : (k3V * 160) >> 12; }

static void setGrid(int32_t g) {
  const int32_t s = SPACINGS[g];
  gi = g;
  sp = s;
  cols = (W - 6) / s + 1;
  rows = (H - 6) / s + 1;
  x0 = (W - (cols - 1) * s) >> 1;
  y0 = (H - (rows - 1) * s) >> 1;
}

static inline int32_t pegX(int32_t c) { return (x0 + c * sp) << 4; }
static inline int32_t pegY(int32_t r) { return (y0 + r * sp) << 4; }

static int32_t area2(const Band& b) {
  int32_t s = 0;
  const int32_t n = b.n;
  for (int32_t i = 0; i < n; i++) {
    const int32_t j = i + 1 == n ? 0 : i + 1;
    s += b.vc[i] * b.vr[j] - b.vc[j] * b.vr[i];
  }
  return s;
}

static inline bool onSeg(int32_t px, int32_t py, int32_t qx, int32_t qy, int32_t rx, int32_t ry) {
  return imin(px, qx) <= rx && rx <= imax(px, qx) && imin(py, qy) <= ry && ry <= imax(py, qy);
}

static bool meets(int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t cx, int32_t cy, int32_t dx, int32_t dy) {
  const int32_t d1 = sgn(cross(ax, ay, bx, by, cx, cy));
  const int32_t d2 = sgn(cross(ax, ay, bx, by, dx, dy));
  const int32_t d3 = sgn(cross(cx, cy, dx, dy, ax, ay));
  const int32_t d4 = sgn(cross(cx, cy, dx, dy, bx, by));
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  if (d1 == 0 && onSeg(ax, ay, bx, by, cx, cy)) return true;
  if (d2 == 0 && onSeg(ax, ay, bx, by, dx, dy)) return true;
  if (d3 == 0 && onSeg(cx, cy, dx, dy, ax, ay)) return true;
  if (d4 == 0 && onSeg(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

static bool tangled(const int32_t* c, const int32_t* r, int32_t n) {
  for (int32_t i = 0; i < n; i++) {
    const int32_t i2 = i + 1 == n ? 0 : i + 1;
    for (int32_t j = i + 1; j < n; j++) {
      const int32_t j2 = j + 1 == n ? 0 : j + 1;
      if (j == i2 || i == j2) continue;
      if (meets(c[i], r[i], c[i2], r[i2], c[j], r[j], c[j2], r[j2])) return true;
    }
  }
  for (int32_t i = 0; i < n; i++)
    for (int32_t j = i + 1; j < n; j++)
      if (c[i] == c[j] && r[i] == r[j]) return true;
  return false;
}

static bool inside(const Band& b, int32_t qc, int32_t qr) {
  int32_t k = 0;
  const int32_t n = b.n;
  for (int32_t i = 0; i < n; i++) {
    const int32_t j = i + 1 == n ? 0 : i + 1;
    const int32_t ac = b.vc[i], ar = b.vr[i], bc = b.vc[j], br = b.vr[j];
    if ((ar > qr) != (br > qr)) {
      const int32_t s = cross(ac, ar, bc, br, qc, qr);
      if (br > ar ? s > 0 : s < 0) k++;
    }
  }
  return (k & 1) == 1;
}

static int32_t crowd(int32_t skip, int32_t qc, int32_t qr) {
  int32_t s = 0;
  for (int32_t k = 0; k < MAXB; k++) {
    const Band& b = bands[k];
    if (k == skip || b.st == 0 || b.st == 4 || b.st == 6) continue;
    for (int32_t i = 0; i < b.n; i++) {
      const int32_t dc = iabs(b.vc[i] - qc);
      const int32_t dr = iabs(b.vr[i] - qr);
      const int32_t m = dc > dr ? dc : dr;
      if (m <= 2) s += 3 - m;
    }
    if (inside(b, qc, qr)) s += 4;
  }
  return s;
}

static void toTop(int32_t k) {
  int32_t j = 0;
  for (int32_t i = 0; i < MAXB; i++)
    if (ord[i] != k) ord[j++] = ord[i];
  ord[MAXB - 1] = k;
}

static inline void ring(Band& b, int32_t a) {
  if (a > b.amp) b.amp = a;
  b.rt = 0;
}

static inline int32_t areaLed(const Band& b) { return (iabs(area2(b)) * sp * sp) >> 1; }
static inline int32_t glen(int32_t dc, int32_t dr) { return isqrt((dc * dc + dr * dr) * 256); }
static int32_t perimeter(const Band& b) {
  int32_t s = 0;
  for (int32_t i = 0; i < b.n; i++) {
    const int32_t j = i + 1 == b.n ? 0 : i + 1;
    const int32_t dx = (b.vc[j] - b.vc[i]) * sp * 16;
    const int32_t dy = (b.vr[j] - b.vr[i]) * sp * 16;
    s += isqrt(dx * dx + dy * dy);
  }
  return s;
}

static int32_t leastColour() {
  int32_t used[NPAL] = {0, 0, 0, 0, 0, 0, 0, 0};
  for (int32_t k = 0; k < MAXB; k++)
    if (bands[k].st != 0) used[bands[k].col]++;
  int32_t best = rndInt(NPAL);
  for (int32_t j = 0; j < NPAL; j++) {
    const int32_t c = (best + j) % NPAL;
    if (used[c] < used[best]) best = c;
  }
  return best;
}

static void lay(int32_t k, bool instant) {
  Band& b = bands[k];
  int32_t bc = 0, br = 0, bs = 1 << 30;
  for (int32_t t = 0; t < 8; t++) {
    const int32_t c = rndInt(cols - 1);
    const int32_t r = rndInt(rows - 1);
    const int32_t s = crowd(k, c, r) + crowd(k, c + 1, r + 1);
    if (s < bs) {
      bs = s;
      bc = c;
      br = r;
    }
  }
  const int32_t tri = rndInt(3);
  b.n = tri == 0 ? 3 : 4;
  b.vc[0] = bc;
  b.vr[0] = br;
  b.vc[1] = bc + 1;
  b.vr[1] = br;
  b.vc[2] = bc + 1;
  b.vr[2] = br + 1;
  b.vc[3] = bc;
  b.vr[3] = br + 1;
  b.col = leastColour();
  b.amp = 0;
  b.rt = 0;
  b.tm = 0;
  b.st = instant ? 1 : 5;
  toTop(k);
}

// the chain of pegs a band catches on when corner i lets go, into OC and OR
static int32_t chainFor(const Band& b, int32_t i) {
  const int32_t n = b.n;
  const int32_t ia = i == 0 ? n - 1 : i - 1;
  const int32_t ib = i + 1 == n ? 0 : i + 1;
  const int32_t ac = b.vc[ia], ar = b.vr[ia], pc = b.vc[i], pr = b.vr[i], bc = b.vc[ib], br = b.vr[ib];
  const int32_t s0 = sgn(cross(ac, ar, pc, pr, bc, br));
  if (s0 == 0) return 0;
  int32_t m = 2;
  XS[0] = ac;
  YS[0] = ar;
  XS[1] = bc;
  YS[1] = br;
  const int32_t c0 = imin(ac, imin(pc, bc)), c1 = imax(ac, imax(pc, bc));
  const int32_t r0 = imin(ar, imin(pr, br)), r1 = imax(ar, imax(pr, br));
  for (int32_t r = r0; r <= r1; r++) {
    for (int32_t c = c0; c <= c1; c++) {
      const int32_t a1 = sgn(cross(ac, ar, pc, pr, c, r));
      const int32_t a2 = sgn(cross(pc, pr, bc, br, c, r));
      const int32_t a3 = sgn(cross(bc, br, ac, ar, c, r));
      if (a1 == s0 && a2 == s0 && a3 == s0 && m < MAXP) {
        XS[m] = c;
        YS[m] = r;
        m++;
      }
    }
  }
  if (m == 2) return 0;
  for (int32_t j = 0; j < m; j++) IDX[j] = j;
  for (int32_t a = 1; a < m; a++) {
    const int32_t v = IDX[a];
    int32_t b2 = a - 1;
    while (b2 >= 0 && (YS[IDX[b2]] > YS[v] || (YS[IDX[b2]] == YS[v] && XS[IDX[b2]] > XS[v]))) {
      IDX[b2 + 1] = IDX[b2];
      b2--;
    }
    IDX[b2 + 1] = v;
  }
  int32_t h = 0;
  for (int32_t a = 0; a < m; a++) {
    const int32_t v = IDX[a];
    while (h >= 2 && cross(XS[HULL[h - 2]], YS[HULL[h - 2]], XS[HULL[h - 1]], YS[HULL[h - 1]], XS[v], YS[v]) <= 0) h--;
    HULL[h++] = v;
  }
  const int32_t lo = h + 1;
  for (int32_t a = m - 2; a >= 0; a--) {
    const int32_t v = IDX[a];
    while (h >= lo && cross(XS[HULL[h - 2]], YS[HULL[h - 2]], XS[HULL[h - 1]], YS[HULL[h - 1]], XS[v], YS[v]) <= 0) h--;
    HULL[h++] = v;
  }
  h--;
  const int32_t side = sgn(cross(ac, ar, bc, br, pc, pr));
  int32_t at = 0;
  while (HULL[at] != 0) at++;
  int32_t k = 0;
  const int32_t stepDir = side > 0 ? h - 1 : 1;
  int32_t j = (at + stepDir) % h;
  while (HULL[j] != 1 && k < 60) {
    OC[k] = XS[HULL[j]];
    OR[k] = YS[HULL[j]];
    k++;
    j = (j + stepDir) % h;
  }
  return k;
}

static bool tryRelease(int32_t k, int32_t i) {
  Band& b = bands[k];
  const int32_t m = chainFor(b, i);
  for (int32_t q = 0; q < m && q < 16; q++) {
    b.chc[q] = OC[q];
    b.chr[q] = OR[q];
  }
  const int32_t n2 = b.n - 1 + m;
  if (n2 < 3 || n2 > VMAX) return false;
  int32_t j = 0;
  for (int32_t a = 0; a < b.n; a++) {
    if (a == i) {
      for (int32_t q = 0; q < m; q++) {
        TC[j] = b.chc[q];
        TR[j] = b.chr[q];
        j++;
      }
    } else {
      TC[j] = b.vc[a];
      TR[j] = b.vr[a];
      j++;
    }
  }
  if (tangled(TC, TR, n2)) return false;
  const int32_t n = b.n;
  const int32_t ia = i == 0 ? n - 1 : i - 1;
  const int32_t ib = i + 1 == n ? 0 : i + 1;
  int32_t tx = (pegX(b.vc[ia]) + pegX(b.vc[ib])) >> 1;
  int32_t ty = (pegY(b.vr[ia]) + pegY(b.vr[ib])) >> 1;
  int32_t best = -1;
  for (int32_t q = 0; q < m; q++) {
    const int32_t d = iabs(cross(b.vc[ia], b.vr[ia], b.vc[ib], b.vr[ib], b.chc[q], b.chr[q]));
    if (d > best) {
      best = d;
      tx = pegX(b.chc[q]);
      ty = pegY(b.chr[q]);
    }
  }
  b.chn = m;
  b.i = i;
  b.fx = pegX(b.vc[i]);
  b.fy = pegY(b.vr[i]);
  b.fvx = 0;
  b.fvy = 0;
  b.tx = tx;
  b.ty = ty;
  b.st = 3;
  b.tm = 0;
  toTop(k);
  return true;
}

// a corner the band runs straight through holds nothing: it goes
static void tidy(Band& b) {
  int32_t i = 0;
  while (i < b.n && b.n > 3) {
    const int32_t h = i == 0 ? b.n - 1 : i - 1;
    const int32_t j = i + 1 == b.n ? 0 : i + 1;
    const int32_t z = cross(b.vc[h], b.vr[h], b.vc[i], b.vr[i], b.vc[j], b.vr[j]);
    const int32_t dot = (b.vc[i] - b.vc[h]) * (b.vc[j] - b.vc[i]) + (b.vr[i] - b.vr[h]) * (b.vr[j] - b.vr[i]);
    if (z == 0 && dot > 0) {
      for (int32_t a = i; a < b.n - 1; a++) {
        b.vc[a] = b.vc[a + 1];
        b.vr[a] = b.vr[a + 1];
      }
      b.n--;
    } else
      i++;
  }
}

static void finishRelease(Band& b) {
  const int32_t i = b.i;
  const int32_t m = b.chn;
  const int32_t n2 = b.n - 1 + m;
  int32_t j = 0;
  for (int32_t a = 0; a < b.n; a++) {
    if (a == i) {
      for (int32_t q = 0; q < m; q++) {
        TC[j] = b.chc[q];
        TR[j] = b.chr[q];
        j++;
      }
    } else {
      TC[j] = b.vc[a];
      TR[j] = b.vr[a];
      j++;
    }
  }
  for (int32_t a = 0; a < n2; a++) {
    b.vc[a] = TC[a];
    b.vr[a] = TR[a];
  }
  b.n = n2;
  tidy(b);
  const int32_t dx = b.fx - b.tx;
  const int32_t dy = b.fy - b.ty;
  int32_t a = (isqrt(dx * dx + dy * dy) * 16) / 3;
  a += 300;
  if (a > 900) a = 900;
  ring(b, a);
  b.st = 1;
}

static bool tryHook(int32_t k) {
  Band& b = bands[k];
  const int32_t n = b.n;
  if (n >= VMAX) return false;
  const int32_t ar = area2(b);
  const int32_t o = ar > 0 ? 1 : -1;
  const bool inward = rndInt(4096) < pinchOf();
  int32_t e = rndInt(n);
  {
    const int32_t e2 = rndInt(n);
    const int32_t q2a = e2 + 1 == n ? 0 : e2 + 1;
    const int32_t q2b = e + 1 == n ? 0 : e + 1;
    const int32_t la = (b.vc[q2a] - b.vc[e2]) * (b.vc[q2a] - b.vc[e2]) + (b.vr[q2a] - b.vr[e2]) * (b.vr[q2a] - b.vr[e2]);
    const int32_t lb = (b.vc[q2b] - b.vc[e]) * (b.vc[q2b] - b.vc[e]) + (b.vr[q2b] - b.vr[e]) * (b.vr[q2b] - b.vr[e]);
    if (la > lb) e = e2;
  }
  const int32_t e1 = e + 1 == n ? 0 : e + 1;
  const int32_t ac = b.vc[e], arr = b.vr[e], bc = b.vc[e1], br = b.vr[e1];
  const int32_t u = 1024 + rndInt(2048);
  const int32_t gc = (ac << 12) + (bc - ac) * u;
  const int32_t gr = (arr << 12) + (br - arr) * u;
  const int32_t dc = bc - ac;
  const int32_t dr = br - arr;
  int32_t ln = isqrt(dc * dc + dr * dr);
  if (ln == 0) ln = 1;
  int32_t nx = (dr * 4096) / ln;
  int32_t ny = (-dc * 4096) / ln;
  if (o < 0) {
    nx = -nx;
    ny = -ny;
  }
  if (inward) {
    nx = -nx;
    ny = -ny;
  }
  const int32_t tx = (dc * 4096) / ln;
  const int32_t ty = (dr * 4096) / ln;
  const int32_t reachSteps = imax(1, (reachOf() + (sp >> 1)) / sp);
  int32_t qc = -1, qr = -1, bs = 1 << 30;
  for (int32_t t = 0; t < 6; t++) {
    const int32_t rr = 1 + rndInt(inward ? imax(1, reachSteps >> 1) : reachSteps);
    const int32_t lat = rndInt(3) - 1;
    const int32_t cc = (gc + nx * rr + tx * lat + 2048) >> 12;
    const int32_t cr = (gr + ny * rr + ty * lat + 2048) >> 12;
    if (cc < 0 || cr < 0 || cc >= cols || cr >= rows) continue;
    bool dup = false;
    for (int32_t a = 0; a < n; a++)
      if (b.vc[a] == cc && b.vr[a] == cr) dup = true;
    if (dup) continue;
    const int32_t side = sgn(cross(ac, arr, bc, br, cc, cr));
    const int32_t want = inward ? o : -o;
    if (side != want) continue;
    const bool ins = inside(b, cc, cr);
    if (ins != inward) continue;
    for (int32_t a = 0, j = 0; a < n; a++) {
      TC[j] = b.vc[a];
      TR[j] = b.vr[a];
      j++;
      if (a == e) {
        TC[j] = cc;
        TR[j] = cr;
        j++;
      }
    }
    if (tangled(TC, TR, n + 1)) continue;
    const int32_t s = crowd(k, cc, cr) * 4 + rndInt(4);
    if (s < bs) {
      bs = s;
      qc = cc;
      qr = cr;
    }
  }
  if (qc < 0) return false;
  b.e = e;
  b.gx = ((gc * sp) >> 8) + (x0 << 4);
  b.gy = ((gr * sp) >> 8) + (y0 << 4);
  b.qc = qc;
  b.qr = qr;
  const int32_t ddx = (pegX(qc) - b.gx) >> 4;
  const int32_t ddy = (pegY(qr) - b.gy) >> 4;
  b.dur = 20 + ((isqrt(ddx * ddx + ddy * ddy) * 3) >> 2);
  if (b.dur > 54) b.dur = 54;
  b.mv = 0;
  b.tm = 0;
  b.st = 2;
  toTop(k);
  return true;
}

// the finger lifts a corner off its peg and stretches it out to a farther one:
// the band grows and keeps as many corners
static bool tryMove(int32_t k) {
  Band& b = bands[k];
  const int32_t n = b.n;
  const int32_t ar = area2(b);
  const int32_t o = ar > 0 ? 1 : -1;
  const int32_t e = rndInt(n);
  const int32_t h = e == 0 ? n - 1 : e - 1;
  const int32_t j = e + 1 == n ? 0 : e + 1;
  const int32_t vc = b.vc[e], vr = b.vr[e];
  int32_t dc = vc * 2 - b.vc[h] - b.vc[j];
  int32_t dr = vr * 2 - b.vr[h] - b.vr[j];
  if (sgn(cross(b.vc[h], b.vr[h], vc, vr, b.vc[j], b.vr[j])) != o) {
    dc = -dc;
    dr = -dr;
  }
  const int32_t ln = isqrt(dc * dc + dr * dr);
  if (ln == 0) return false;
  const int32_t nx = (dc * 4096) / ln;
  const int32_t ny = (dr * 4096) / ln;
  const int32_t reachSteps = imax(1, (reachOf() + (sp >> 1)) / sp);
  int32_t qc = -1, qr = -1, bs = 1 << 30;
  for (int32_t t = 0; t < 6; t++) {
    const int32_t rr = 1 + rndInt(reachSteps);
    const int32_t lat = rndInt(3) - 1;
    const int32_t cc = ((vc << 12) + nx * rr - ny * lat + 2048) >> 12;
    const int32_t cr = ((vr << 12) + ny * rr + nx * lat + 2048) >> 12;
    if (cc < 0 || cr < 0 || cc >= cols || cr >= rows) continue;
    bool dup = false;
    for (int32_t a = 0; a < n; a++)
      if (b.vc[a] == cc && b.vr[a] == cr) dup = true;
    if (dup) continue;
    for (int32_t a = 0; a < n; a++) {
      TC[a] = a == e ? cc : b.vc[a];
      TR[a] = a == e ? cr : b.vr[a];
    }
    int32_t s2 = 0;
    for (int32_t a = 0; a < n; a++) {
      const int32_t q = a + 1 == n ? 0 : a + 1;
      s2 += TC[a] * TR[q] - TC[q] * TR[a];
    }
    if (s2 * o <= ar * o) continue;
    if (tangled(TC, TR, n)) continue;
    const int32_t s = crowd(k, cc, cr) * 4 + rndInt(4);
    if (s < bs) {
      bs = s;
      qc = cc;
      qr = cr;
    }
  }
  if (qc < 0) return false;
  b.e = e;
  b.mv = 1;
  b.gx = pegX(vc);
  b.gy = pegY(vr);
  b.qc = qc;
  b.qr = qr;
  const int32_t ddx = (pegX(qc) - b.gx) >> 4;
  const int32_t ddy = (pegY(qr) - b.gy) >> 4;
  b.dur = 20 + ((isqrt(ddx * ddx + ddy * ddy) * 3) >> 2);
  if (b.dur > 54) b.dur = 54;
  b.tm = 0;
  b.st = 2;
  toTop(k);
  return true;
}

static void startBreak(Band& b) {
  int32_t best = -1, bs = 0;
  for (int32_t i = 0; i < b.n; i++) {
    const int32_t j = i + 1 == b.n ? 0 : i + 1;
    const int32_t dc = b.vc[j] - b.vc[i];
    const int32_t dr = b.vr[j] - b.vr[i];
    const int32_t l = dc * dc + dr * dr;
    if (l > best) {
      best = l;
      bs = i;
    }
  }
  b.bs = bs;
  b.bu = 1024 + rndInt(2048);
  b.blen = perimeter(b);
  b.be = 0;
  b.st = 4;
  b.tm = 0;
}

static void finishHook(Band& b) {
  const int32_t n = b.n;
  if (b.mv) {
    b.vc[b.e] = b.qc;
    b.vr[b.e] = b.qr;
    b.mv = 0;
  } else {
    for (int32_t a = n; a > b.e + 1; a--) {
      b.vc[a] = b.vc[a - 1];
      b.vr[a] = b.vr[a - 1];
    }
    b.vc[b.e + 1] = b.qc;
    b.vr[b.e + 1] = b.qr;
    b.n = n + 1;
  }
  ring(b, 200);
  b.st = 1;
  const int32_t p = perimeter(b) >> 4;
  const int32_t ch = breakBase() + (p > 260 ? ((p - 260) * 4096) / 600 : 0);
  if (rndInt(4096) < ch) startBreak(b);
}

static void act() {
  const int32_t tgt = countOf();
  int32_t live = 0, empty = -1;
  for (int32_t k = 0; k < MAXB; k++) {
    const Band& b = bands[k];
    if (b.st == 1 || b.st == 2 || b.st == 3 || b.st == 5) live++;
    else if (b.st == 0 && b.cool == 0 && empty < 0) empty = k;
  }
  if (live < tgt && empty >= 0) {
    lay(empty, false);
    waitF = 8 + rndInt(10);
    return;
  }
  if (live > tgt) {
    for (int32_t i = 0; i < MAXB; i++) {
      Band& b = bands[ord[i]];
      if (b.st == 1) {
        b.st = 6;
        b.tm = 0;
        break;
      }
    }
    waitF = 6 + rndInt(8);
    return;
  }
  // now and then the band left alone longest comes off, and a new one goes on where the board is emptiest
  if (rndInt(28) == 0) {
    for (int32_t i = 0; i < MAXB; i++) {
      Band& b = bands[ord[i]];
      if (b.st == 1) {
        b.st = 6;
        b.tm = 0;
        break;
      }
    }
    waitF = 6 + rndInt(8);
    return;
  }
  const int32_t want = (spanFrac() * ((cols - 1) * sp) * ((rows - 1) * sp)) >> 12;
  // and how long it may grow, in LEDs: about five sides of a square that size,
  // a little more when the finger pinches, so no band reaches across the board on thin arms
  const int32_t pmax = (isqrt(want) * (20 + ((pinchOf() * 10) >> 12))) >> 2;
  // and how many corners: a geoboard band reads best with few, more when it pinches
  const int32_t ncap = 6 + ((pinchOf() * 3) >> 12);
  int32_t rest = 0;
  for (int32_t k = 0; k < MAXB; k++)
    if (bands[k].st == 1) rest++;
  int32_t pick = -1, far = -1;
  for (int32_t t = 0; t < 2 && rest > 0; t++) {
    int32_t q = rndInt(rest);
    for (int32_t kk = 0; kk < MAXB; kk++) {
      if (bands[kk].st != 1) continue;
      if (q-- > 0) continue;
      const int32_t a = areaLed(bands[kk]) + 1;
      int32_t f = a > want ? (a * 16) / (want + 1) : (want * 16) / a;
      const int32_t pk = perimeter(bands[kk]) >> 4;
      if (pk > pmax && (pk * 32) / pmax > f) f = (pk * 32) / pmax;
      if (f > far) {
        far = f;
        pick = kk;
      }
      break;
    }
  }
  if (pick < 0) {
    waitF = 10;
    return;
  }
  Band& b = bands[pick];
  const int32_t a = areaLed(b);
  const int32_t p = perimeter(b) >> 4;
  int32_t mode;
  const int32_t r = rndInt(100);
  if (b.n <= 3) mode = r < 90 ? 0 : 2;
  else if (b.n >= VMAX) mode = r < 90 ? 1 : 2;
  else if (p > pmax) mode = r < 88 ? 1 : 2;
  else if (b.n >= ncap) mode = a * 10 < want * 7 ? (r < 80 ? 3 : r < 90 ? 1 : 2) : r < 85 ? 1 : 2;
  else if (a * 10 < want * 7) mode = r < 55 ? 0 : r < 80 ? 3 : r < 90 ? 1 : 2;
  else if (a * 100 > want * 145) mode = r < 85 ? 1 : r < 92 ? 0 : 2;
  else mode = r < 40 ? 0 : r < 52 ? 3 : r < 88 ? 1 : 2;
  bool done = false;
  if (mode == 0) done = tryHook(pick);
  else if (mode == 3) done = tryMove(pick);
  else if (mode == 1) {
    const int32_t n = b.n;
    int32_t start = rndInt(n);
    if (p > pmax) {
      int32_t fd = -1;
      for (int32_t i = 0; i < n; i++) {
        const int32_t h = i == 0 ? n - 1 : i - 1;
        const int32_t j = i + 1 == n ? 0 : i + 1;
        const int32_t d = glen(b.vc[i] - b.vc[h], b.vr[i] - b.vr[h]) + glen(b.vc[j] - b.vc[i], b.vr[j] - b.vr[i]) - glen(b.vc[j] - b.vc[h], b.vr[j] - b.vr[h]);
        if (d > fd) {
          fd = d;
          start = i;
        }
      }
    } else if (b.n >= ncap) {
      int32_t fm = 1 << 30;
      const int32_t s0 = start;
      for (int32_t q = 0; q < n; q++) {
        const int32_t i = (s0 + q) % n;
        const int32_t m = chainFor(b, i);
        if (m < fm) {
          fm = m;
          start = i;
        }
      }
    } else if (a * 100 <= want * 145) {
      int32_t fc = -1;
      const int32_t s0 = start;
      for (int32_t q = 0; q < n; q++) {
        const int32_t i = (s0 + q) % n;
        const int32_t c = crowd(pick, b.vc[i], b.vr[i]);
        if (c > fc) {
          fc = c;
          start = i;
        }
      }
    } else {
      int32_t cx = 0, cy = 0;
      for (int32_t i = 0; i < n; i++) {
        cx += b.vc[i];
        cy += b.vr[i];
      }
      int32_t fd = -1;
      for (int32_t i = 0; i < n; i++) {
        const int32_t dx = b.vc[i] * n - cx;
        const int32_t dy = b.vr[i] * n - cy;
        const int32_t d = dx * dx + dy * dy;
        if (d > fd) {
          fd = d;
          start = i;
        }
      }
    }
    for (int32_t j = 0; j < n && !done; j++) done = tryRelease(pick, (start + j) % n);
  }
  if (!done) {
    ring(b, 380 + rndInt(260));
    b.rt = 0;
  }
  waitF = rndInt(9) == 0 ? 100 + rndInt(160) : 8 + rndInt(26);
}

static void regrid(int32_t g) {
  const int32_t ox = x0, oy = y0, os = sp;
  for (int32_t k = 0; k < MAXB; k++) {
    Band& b = bands[k];
    if (b.st == 3) finishRelease(b);
    if (b.st == 2) {
      b.st = 1;
      b.mv = 0;
    }
  }
  setGrid(g);
  for (int32_t k = 0; k < MAXB; k++) {
    Band& b = bands[k];
    if (b.st == 0) continue;
    int32_t m = 0;
    for (int32_t i = 0; i < b.n; i++) {
      const int32_t x = ox + b.vc[i] * os;
      const int32_t y = oy + b.vr[i] * os;
      int32_t c = ((x - x0) * 2 + sp) / (2 * sp);
      int32_t r = ((y - y0) * 2 + sp) / (2 * sp);
      if (x < x0) c = 0;
      if (y < y0) r = 0;
      if (c > cols - 1) c = cols - 1;
      if (r > rows - 1) r = rows - 1;
      if (m > 0 && b.vc[m - 1] == c && b.vr[m - 1] == r) continue;
      b.vc[m] = c;
      b.vr[m] = r;
      m++;
    }
    while (m > 1 && b.vc[m - 1] == b.vc[0] && b.vr[m - 1] == b.vr[0]) m--;
    b.n = m;
    if (m < 3 || tangled(b.vc, b.vr, m) || area2(b) == 0) {
      if (b.st == 4 || b.st == 6) b.st = 0;
      else lay(k, true);
    }
    ring(b, 420);
  }
}

static void step() {
  const int32_t g = gridIndex();
  if (g != gi) regrid(g);
  bool busy = false;
  for (int32_t k = 0; k < MAXB; k++) {
    Band& b = bands[k];
    if (b.cool > 0) b.cool--;
    if (b.amp > 0) {
      b.amp -= (b.amp * 22) >> 10;
      if (b.amp < 12) b.amp = 0;
      b.rt++;
    }
    switch (b.st) {
      case 2:
        busy = true;
        if (++b.tm >= b.dur) finishHook(b);
        break;
      case 3:
        busy = true;
        b.fvx += (((b.tx - b.fx) * 60) >> 8) - ((b.fvx * 70) >> 8);
        b.fvy += (((b.ty - b.fy) * 60) >> 8) - ((b.fvy * 70) >> 8);
        b.fx += b.fvx;
        b.fy += b.fvy;
        if (++b.tm >= SNAPN) finishRelease(b);
        break;
      case 4:
        b.be += 96;
        if (b.be * 2 >= b.blen) {
          b.st = 0;
          b.cool = 90 + rndInt(90);
        }
        break;
      case 5:
        busy = true;
        if (++b.tm >= LAYN) {
          b.st = 1;
          ring(b, 520);
        }
        break;
      case 6:
        busy = true;
        if (++b.tm >= LIFTN) {
          b.st = 0;
          b.cool = 20;
        }
        break;
      default:
        break;
    }
  }
  if (waitF > 0) waitF--;
  else if (!busy) act();
}

static void begin() {
  seed = rnd32() | 1u;
  for (int32_t i = 0; i < MAXB; i++) {
    ord[i] = i;
    bands[i].st = 0;
    bands[i].tm = 0;
    bands[i].cool = 0;
    bands[i].n = 0;
    bands[i].amp = 0;
    bands[i].rt = 0;
  }
  waitF = 0;
  setGrid(gridIndex());
  const int32_t tgt = countOf();
  for (int32_t k = 0; k < tgt; k++) lay(k, true);
  for (int32_t s = 0; s < PRE; s++) step();
}

static void makeBoard() {
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = x - 18;
      const int32_t dy = y - 34;
      int32_t g = 256 - ((dx * dx + dy * dy) * 256) / 9000;
      if (g < 0) g = 0;
      const int32_t k = (y * W + x) * 3;
      BG[k] = (uint8_t)(7 + ((g * 13) >> 8));
      BG[k + 1] = (uint8_t)(8 + ((g * 15) >> 8));
      BG[k + 2] = (uint8_t)(10 + ((g * 17) >> 8));
    }
  }
}

void setup() {
  {
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t tt = Q24 - x2 / 72;
      tt = Q24 - ((x2 * tt) / Q24) / 42;
      tt = Q24 - ((x2 * tt) / Q24) / 20;
      tt = Q24 - ((x2 * tt) / Q24) / 6;
      SIN[i] = (int16_t)((((x * tt) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int32_t i = 0; i <= ROUT * ROUT; i++) SQ[i] = (uint8_t)isqrt(i);
  for (int32_t d = 0; d <= ROUT; d++) {
    int32_t a = (ROUT - d) * 40;
    if (a > 240) a = 240;
    PA[d] = a;
    int32_t s = 256 - (d * d * 100) / (RQ * RQ);
    if (d > 18) s = ((256 - (18 * 18 * 100) / (RQ * RQ)) * (25 - d)) / 7;
    if (s < 0) s = 0;
    PS[d] = s;
  }
  for (int32_t i = 0; i <= 32; i++) EASE[i] = (i * i * (96 - 2 * i)) * 4096 / 32768;
  if (!BG) BG = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!DIST) DIST = (uint8_t*)PFMem::alloc(W * H);
  if (!TOUCH) TOUCH = (uint16_t*)PFMem::alloc(W * H * 2);
  if (!ready()) return;
  memset(DIST, 255, W * H);
  ntouch = 0;
  makeBoard();
  inited = false;
  tacc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pegsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bandsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &spanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pinchK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    begin();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// -------- drawing --------

static inline void plot(int32_t x, int32_t y, int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t ux, int32_t uy, int32_t L) {
  const int32_t px = (x << 4) + 8;
  const int32_t py = (y << 4) + 8;
  const int32_t rx = px - ax;
  const int32_t ry = py - ay;
  const int32_t t = (rx * ux + ry * uy) >> 12;
  int32_t d;
  if (t < 0) {
    const int32_t d2 = rx * rx + ry * ry;
    if (d2 > ROUT * ROUT) return;
    d = SQ[d2];
  } else if (t > L) {
    const int32_t ex = px - bx;
    const int32_t ey = py - by;
    const int32_t d2 = ex * ex + ey * ey;
    if (d2 > ROUT * ROUT) return;
    d = SQ[d2];
  } else {
    d = (rx * uy - ry * ux) >> 12;
    if (d < 0) d = -d;
    if (d > ROUT) return;
  }
  const int32_t i = y * W + x;
  const int32_t was = DIST[i];
  if (was == 255) TOUCH[ntouch++] = (uint16_t)i;
  if (d < was) DIST[i] = (uint8_t)d;
}

static void capsule(int32_t ax, int32_t ay, int32_t bx, int32_t by) {
  const int32_t dx = bx - ax;
  const int32_t dy = by - ay;
  const int32_t L = isqrt(dx * dx + dy * dy);
  const int32_t ux = L > 0 ? (dx * 4096) / L : 4096;
  const int32_t uy = L > 0 ? (dy * 4096) / L : 0;
  const int32_t adx = iabs(dx), ady = iabs(dy);
  const bool steep = ady >= adx;
  const int32_t half = L > 0 ? (ROUT * L) / (steep ? ady : adx) : ROUT;
  if (steep) {
    int32_t ya = (imin(ay, by) - ROUT - 10) >> 4;
    int32_t yb = (imax(ay, by) + ROUT - 6) >> 4;
    if (ya < 0) ya = 0;
    if (yb > H - 1) yb = H - 1;
    const int32_t ylo = imin(ay, by), yhi = imax(ay, by);
    for (int32_t y = ya; y <= yb; y++) {
      int32_t py = (y << 4) + 8;
      if (py < ylo) py = ylo;
      if (py > yhi) py = yhi;
      const int32_t xl = dy != 0 ? ax + ((py - ay) * dx) / dy : ax;
      int32_t xa = (xl - half - 10) >> 4;
      int32_t xb = (xl + half - 6) >> 4;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      for (int32_t x = xa; x <= xb; x++) plot(x, y, ax, ay, bx, by, ux, uy, L);
    }
  } else {
    int32_t xa = (imin(ax, bx) - ROUT - 10) >> 4;
    int32_t xb = (imax(ax, bx) + ROUT - 6) >> 4;
    if (xa < 0) xa = 0;
    if (xb > W - 1) xb = W - 1;
    const int32_t xlo = imin(ax, bx), xhi = imax(ax, bx);
    for (int32_t x = xa; x <= xb; x++) {
      int32_t px = (x << 4) + 8;
      if (px < xlo) px = xlo;
      if (px > xhi) px = xhi;
      const int32_t yl = ay + ((px - ax) * dy) / dx;
      int32_t ya = (yl - half - 10) >> 4;
      int32_t yb = (yl + half - 6) >> 4;
      if (ya < 0) ya = 0;
      if (yb > H - 1) yb = H - 1;
      for (int32_t y = ya; y <= yb; y++) plot(x, y, ax, ay, bx, by, ux, uy, L);
    }
  }
}

static void side(const Band& b, int32_t ax, int32_t ay, int32_t bx, int32_t by, int32_t j) {
  if (b.amp < 48) {
    capsule(ax, ay, bx, by);
    return;
  }
  const int32_t dx = bx - ax;
  const int32_t dy = by - ay;
  const int32_t L = isqrt(dx * dx + dy * dy);
  if (L < 32) {
    capsule(ax, ay, bx, by);
    return;
  }
  const int32_t len = L >> 4;
  int32_t w = 3800 / len;
  if (w < 80) w = 80;
  if (w > 600) w = 600;
  const int32_t c = SIN[(b.rt * w + j * 1100 + 1024) & 4095];
  int32_t am = len >= 32 ? b.amp : (b.amp * len) >> 5;
  am = (am * c) >> 14;
  const int32_t nx = -((dy * 4096) / L);
  const int32_t ny = (dx * 4096) / L;
  int32_t lx = ax, ly = ay;
  for (int32_t k = 1; k <= 6; k++) {
    const int32_t off = ((am * HALF[k]) >> 12) >> 4;
    const int32_t qx = ax + (dx * k) / 6 + ((off * nx) >> 12);
    const int32_t qy = ay + (dy * k) / 6 + ((off * ny) >> 12);
    capsule(lx, ly, qx, qy);
    lx = qx;
    ly = qy;
  }
}

static void composite(const Band& b) {
  const int32_t pr = PAL[b.col][0], pg = PAL[b.col][1], pb = PAL[b.col][2];
  uint8_t* const fb = FB;
  uint8_t* const dist = DIST;
  const uint16_t* const touch = TOUCH;
  const int32_t nt = ntouch;
  for (int32_t t = 0; t < nt; t++) {
    const int32_t i = touch[t];
    const int32_t d = dist[i];
    dist[i] = 255;
    const int32_t a = PA[d];
    if (a == 0) continue;
    const int32_t s = PS[d];
    uint8_t* px = fb + i * 3;
    const int32_t cr = (pr * s) >> 8;
    const int32_t cg = (pg * s) >> 8;
    const int32_t cb = (pb * s) >> 8;
    px[0] = (uint8_t)(px[0] + (((cr - px[0]) * a) >> 8));
    px[1] = (uint8_t)(px[1] + (((cg - px[1]) * a) >> 8));
    px[2] = (uint8_t)(px[2] + (((cb - px[2]) * a) >> 8));
  }
  ntouch = 0;
}

// a band goes round the outside of each peg it bends on, never through it:
// the peg sits on the inner side of the bend, so each side is moved off its
// line by the bend at either end, and each corner gets a short arc round its peg
static void wrap(const Band& b, int32_t n, int32_t rw) {
  for (int32_t i = 0; i < n; i++) {
    const int32_t j = i + 1 == n ? 0 : i + 1;
    const int32_t dx = PX[j] - PX[i];
    const int32_t dy = PY[j] - PY[i];
    const int32_t L = isqrt(dx * dx + dy * dy);
    UX[i] = L > 0 ? (dx * 4096) / L : 0;
    UY[i] = L > 0 ? (dy * 4096) / L : 0;
  }
  for (int32_t v = 0; v < n; v++) {
    const int32_t i = v == 0 ? n - 1 : v - 1;
    const int32_t z = (UX[i] * UY[v] - UY[i] * UX[v]) >> 12;
    const int32_t dot = (UX[i] * UX[v] + UY[i] * UY[v]) >> 12;
    int32_t f = z * 4;
    if (dot < 0) f = z >= 0 ? 4096 : -4096;
    if (f > 4096) f = 4096;
    if (f < -4096) f = -4096;
    FF[v] = (f * rw) >> 12;
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t j = i + 1 == n ? 0 : i + 1;
    const int32_t ux = UX[i];
    const int32_t uy = UY[i];
    side(b, PX[i] + ((FF[i] * uy) >> 12), PY[i] + ((FF[i] * -ux) >> 12), PX[j] + ((FF[j] * uy) >> 12), PY[j] + ((FF[j] * -ux) >> 12), i);
    const int32_t f = FF[j];
    if (f == 0) continue;
    const int32_t vx = UX[j];
    const int32_t vy = UY[j];
    if (ux * vx + uy * vy >= 0) {
      capsule(PX[j] + ((f * uy) >> 12), PY[j] + ((f * -ux) >> 12), PX[j] + ((f * vy) >> 12), PY[j] + ((f * -vx) >> 12));
      continue;
    }
    const int32_t sx = uy + vy;
    const int32_t sy = -ux - vx;
    const int32_t sl = isqrt(sx * sx + sy * sy);
    int32_t mx, my;
    if (sl >= 1024) {
      mx = PX[j] + ((f * ((sx * 4096) / sl)) >> 12);
      my = PY[j] + ((f * ((sy * 4096) / sl)) >> 12);
    } else {
      const int32_t fa = f < 0 ? -f : f;
      mx = PX[j] + ((fa * ux) >> 12);
      my = PY[j] + ((fa * uy) >> 12);
    }
    capsule(PX[j] + ((f * uy) >> 12), PY[j] + ((f * -ux) >> 12), mx, my);
    capsule(mx, my, PX[j] + ((f * vy) >> 12), PY[j] + ((f * -vx) >> 12));
  }
}

static void drawBand(const Band& b) {
  int32_t n = 0;
  if (b.st == 4) {
    const int32_t m = b.n;
    int32_t xs[VMAX + 4], ys[VMAX + 4];
    const int32_t i0 = b.bs;
    const int32_t i1 = i0 + 1 == m ? 0 : i0 + 1;
    xs[0] = pegX(b.vc[i0]) + (((pegX(b.vc[i1]) - pegX(b.vc[i0])) * b.bu) >> 12);
    ys[0] = pegY(b.vr[i0]) + (((pegY(b.vr[i1]) - pegY(b.vr[i0])) * b.bu) >> 12);
    for (int32_t j = 0; j < m; j++) {
      const int32_t q = (i1 + j) % m;
      xs[j + 1] = pegX(b.vc[q]);
      ys[j + 1] = pegY(b.vr[q]);
    }
    xs[m + 1] = xs[0];
    ys[m + 1] = ys[0];
    const int32_t s0 = b.be;
    const int32_t s1 = b.blen - b.be;
    int32_t s = 0;
    for (int32_t j = 0; j <= m; j++) {
      const int32_t dx = xs[j + 1] - xs[j];
      const int32_t dy = ys[j + 1] - ys[j];
      const int32_t l = isqrt(dx * dx + dy * dy);
      const int32_t a = s0 > s ? s0 - s : 0;
      const int32_t z = s1 < s + l ? s1 - s : l;
      if (l > 0 && z > a) capsule(xs[j] + (dx * a) / l, ys[j] + (dy * a) / l, xs[j] + (dx * z) / l, ys[j] + (dy * z) / l);
      s += l;
    }
    composite(b);
    return;
  }
  for (int32_t i = 0; i < b.n; i++) {
    if (b.st == 3 && i == b.i) {
      PX[n] = b.fx;
      PY[n] = b.fy;
      n++;
    } else if (b.st != 2 || b.mv == 0 || i != b.e) {
      PX[n] = pegX(b.vc[i]);
      PY[n] = pegY(b.vr[i]);
      n++;
    }
    if (b.st == 2 && i == b.e) {
      int32_t q = b.dur > 0 ? (b.tm * 32) / b.dur : 32;
      const int32_t f = EASE[q > 32 ? 32 : q];
      PX[n] = b.gx + (((pegX(b.qc) - b.gx) * f) >> 12);
      PY[n] = b.gy + (((pegY(b.qr) - b.gy) * f) >> 12);
      n++;
    }
  }
  int32_t rw = RWRAP;
  if (b.st == 5 || b.st == 6) {
    int32_t cx = 0, cy = 0;
    for (int32_t i = 0; i < n; i++) {
      cx += PX[i];
      cy += PY[i];
    }
    cx = cx / n;
    cy = cy / n;
    const int32_t s = b.st == 5 ? 256 + ((LAYN - b.tm) * 256) / LAYN : ((LIFTN - b.tm) * 256) / LIFTN;
    for (int32_t i = 0; i < n; i++) {
      PX[i] = cx + (((PX[i] - cx) * s) >> 8);
      PY[i] = cy + (((PY[i] - cy) * s) >> 8);
    }
    if (s < 256) rw = (RWRAP * s) >> 8;
  }
  wrap(b, n, rw);
  composite(b);
}

static void pegs() {
  for (int32_t r = 0; r < rows; r++) {
    const int32_t cy = y0 + r * sp;
    for (int32_t c = 0; c < cols; c++) {
      const int32_t cx = x0 + c * sp;
      for (int32_t j = 0; j < 4; j++) {
        const int32_t y = cy - 2 + j;
        if (y < 0 || y >= H) continue;
        for (int32_t i = 0; i < 4; i++) {
          const int32_t x = cx - 2 + i;
          if (x < 0 || x >= W) continue;
          const int32_t a = HEAD[j * 4 + i];
          if (a == 0) continue;
          uint8_t* px = FB + (y * W + x) * 3;
          const int32_t v = a == 256 ? 150 : a == 230 ? 112 : 84;
          const int32_t vg = (v * 220) >> 8;
          const int32_t vb = (v * 170) >> 8;
          px[0] = (uint8_t)(px[0] + (((v - px[0]) * a) >> 8));
          px[1] = (uint8_t)(px[1] + (((vg - px[1]) * a) >> 8));
          px[2] = (uint8_t)(px[2] + (((vb - px[2]) * a) >> 8));
        }
      }
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  memcpy(FB, BG, W * H * 3);
  for (int32_t i = 0; i < MAXB; i++) {
    const Band& b = bands[ord[i]];
    if (b.st != 0) drawBand(b);
  }
  pegs();
  const uint8_t* px = FB;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, px += 3) PFCanvas::setPixel(x, y, px[0], px[1], px[2]);
  PFCanvas::present();
}

}  // namespace Geoboard
