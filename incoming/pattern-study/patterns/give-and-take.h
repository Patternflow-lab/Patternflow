// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Give and Take
// Author:  patternflow-lab
// Lineage: the expansion of the square, an exercise in notan, the balance of dark and light (Arthur Wesley Dow, Composition, 1899; Dorr Bothwell and Marlys Mayfield, Notan, 1968); original, pattern round 647
// Twin:    incoming/pattern-study/patterns/give-and-take.js (the JavaScript is the source of truth)
// Round:   647
//
// The device's copy of Give and Take, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine, an arctangent and an
// ease, and takes 104 KB from the heap: three pictures of the panel and four
// bytes an LED. What lies flat is painted into the first picture only when it
// changes, edges lit and all, so a frame starts as one copy of 24 KB. On top
// come the pieces in the air, each a walk over the LEDs it covers with one
// division a row, and the page while one turns. A cut's shape takes sixteen
// samples an LED with a square root in each, so it is worked out once, 90
// LEDs of its half at most in a tick, and kept as a byte an LED. The first
// update() runs 1300 to 3900 ticks to lay the panel. No libm call runs after
// setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace GiveAndTake {
const char* NAME = "Give and Take";
const char* const KNOB_LABELS[4] = {"Blade", "Sheets", "Nest", "Ajar"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 1300;    // ticks run before the panel opens
constexpr int32_t NC = 16;       // cuts at once
constexpr int32_t BUD = 90;      // how much of the cuts' shapes is worked out in a tick, LEDs of half a row
constexpr int32_t NM = 19;       // sheets and the groups they were split from
constexpr int32_t MR = 5;        // how deep cuts nest
constexpr int32_t NQ = 40;       // edges between sheets
constexpr int32_t FV = 110, FC = 120;  // how far off the eye is, LEDs, for a piece and for a page

// the papers, eight sets of six
constexpr int32_t NP = 6, NG = 8;
static const uint8_t PAL[NP * NG * 3] = {
    14, 22, 84, 228, 52, 24, 250, 230, 186, 0, 124, 122, 248, 172, 16, 126, 196, 232,
    20, 52, 190, 250, 118, 158, 252, 216, 50, 74, 8, 60, 250, 238, 214, 236, 66, 40,
    0, 70, 46, 246, 118, 14, 96, 190, 240, 92, 10, 24, 248, 228, 180, 160, 206, 50,
    86, 38, 160, 250, 104, 86, 120, 220, 176, 16, 14, 46, 246, 234, 206, 244, 180, 40,
    20, 16, 26, 214, 24, 32, 246, 240, 226, 0, 160, 168, 246, 150, 160, 214, 140, 30,
    8, 44, 66, 255, 196, 166, 56, 108, 212, 190, 26, 84, 198, 232, 218, 250, 138, 10,
    72, 30, 12, 242, 204, 92, 168, 44, 22, 40, 116, 62, 250, 222, 210, 20, 30, 74,
    34, 12, 66, 184, 226, 44, 238, 62, 142, 0, 112, 200, 236, 232, 250, 252, 112, 40,
};
static const int32_t COUNT[5] = {2, 3, 4, 6, 9};              // sheets at each Sheets
static const int32_t TH[5] = {256, 178, 112, 64, 32};         // where each nested cut runs, of the first
static const int32_t RQ[5] = {0, 214, 180, 140, 100};         // and how far out the ribs of a fan reach
static const int32_t RB[5] = {0, 0, 9000, 13000, 15200};      // and how narrow each nested rib is, Q14
static const int32_t LOBES[8] = {1, 1, 2, 2, 3, 3, 4, 5};

float bladeK = 0.0f, sheetsK = 2.0f, nestK = 0.0f, ajarK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];   // Bhaskara's sine, 4096 to the turn, Q14
static int16_t AT[257];     // the angle, of 4096, whose tangent is r/256
static int16_t EASE[257];   // a turn's ease by 256ths of its time
static int32_t LUM[NP * NG];  // how light each paper is
static uint8_t* mem = nullptr;
static uint8_t *BS, *FB, *OL;       // what lies flat and lit, the frame, and the page being turned away
static uint8_t *HT, *SH, *CD, *FL;  // how high the paper is, whose sheet, whose cut (255 none), how deep in the nest
static bool tablesBuilt = false;

struct Cut {
  int32_t on, ax, m, s0, w, D, sg, lb, rb, ln, tw, am, ai;
  int32_t K, off, j, up, dir, mode, tm, tr, t, T, sig, row, left, shut, ph;
  int32_t x0, y0, x1, y1;
  int32_t A[MR + 1];  // the angle each ring of the piece stands at: 0 home, 2048 turned over
};
static Cut C[NC];
static int32_t nx[NM], ny[NM], nw[NM], nh[NM], nl[NM], nr[NM], nu[NM], nc[NM], na[NM];
static int32_t Q[NQ * 4], nq = 0;  // the edges: 0 across the panel or 1 down it, where, from, to
static int32_t RE[H];              // how deep a shape can go at each step along an edge
static int32_t LC[NM * 3];         // the sheets' papers in the light a piece stands in
static int32_t cn = -1, ch = 0, ct = 0, cT = 1, cx = 0, cy = 0, cw = 0, cg = 0;  // the page that turns
static int32_t pn = -1;  // the node about to turn, waiting for the cuts across its border to shut
static int32_t nt = 200, wait = 1, bud = 0, sc = 0, ss = 1, st4 = 0;
static int32_t init = 0, acc = 0, ns = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, g1 = 0;
static uint32_t tk = 0, rs = 1;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 1024) & 4095]; }

static uint32_t rnd32() { return (uint32_t)esp_random(); }
static uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}

static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 18;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  for (int32_t a = 0; a < 4096; a++) {
    const int64_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((16 * q * 16384) / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t r = 0, a = 0; r <= 256; r++) {
    while (a < 512 && sn(a) * 256 < r * cs(a)) a++;
    AT[r] = (int16_t)a;
  }
  // it starts slowly, falls on the far side and settles
  for (int32_t t = 0; t <= 256; t++) {
    if (t < 205) {
      const int32_t u = t * 256 / 205;
      EASE[t] = (int16_t)((((u * u) >> 8) * (563 - ((307 * u) >> 8))) >> 8);
    } else {
      const int32_t b = (t - 205) * 5;
      EASE[t] = (int16_t)(256 - ((b * (255 - b)) >> 12));
    }
  }
  for (int32_t i = 0; i < NP * NG; i++) {
    const int32_t r = PAL[i * 3], g = PAL[i * 3 + 1], b = PAL[i * 3 + 2];
    LUM[i] = (r * 77 + g * 150 + b * 29 + imax(r, imax(g, b)) * 256) >> 9;
  }
  if (!mem) mem = (uint8_t*)PFMem::alloc((size_t)N * 13);
  if (!mem) return;
  BS = mem;
  FB = BS + N * 3;
  OL = FB + N * 3;
  HT = OL + N * 3;
  SH = HT + N;
  CD = SH + N;
  FL = CD + N;
  tablesBuilt = true;
}

// ---- the sheets ----
static int32_t node(int32_t u, int32_t x, int32_t y, int32_t w, int32_t h) {
  int32_t i = 0;
  while (i < NM - 1 && nu[i] != -2) i++;
  nu[i] = u;
  nx[i] = x;
  ny[i] = y;
  nw[i] = w;
  nh[i] = h;
  nl[i] = -1;
  nr[i] = -1;
  return i;
}
static void prune(int32_t i) {
  const int32_t l = nl[i], r = nr[i];
  if (l < 0) return;
  prune(l);
  prune(r);
  nu[l] = -2;
  nu[r] = -2;
  nl[i] = -1;
}
static int32_t leaves(int32_t i) { return nl[i] < 0 ? 1 : leaves(nl[i]) + leaves(nr[i]); }
// split a sheet into k, each about its share
static void split(int32_t i, int32_t k) {
  if (k < 2) return;
  const int32_t x = nx[i], y = ny[i], w = nw[i], h = nh[i];
  int32_t a = k >> 1;
  if (k > 2 && rndi(2)) a = k - a;
  int32_t f = a * 256 / k + (k == 2 ? rndi(81) - 40 : rndi(41) - 20);
  const bool down = w < 40 ? true : h < 40 ? false : h * 2 > w * 3 ? rndi(100) < 78 : rndi(100) < 40;
  if (down) {
    f = (h * f) >> 8;
    nl[i] = node(i, x, y, w, f);
    nr[i] = node(i, x, y + f, w, h - f);
  } else {
    f = (w * f) >> 8;
    nl[i] = node(i, x, y, f, h);
    nr[i] = node(i, x + f, y, w - f, h);
  }
  const int32_t l = nl[i], r = nr[i];
  split(l, a);
  split(r, k - a);
}
// every straight run of edge between sheets
static void edges() {
  int32_t n = 0;
  for (int32_t i = 0; i < NM; i++) {
    if (nu[i] == -2 || nl[i] >= 0) continue;
    for (int32_t ax = 0; ax < 2; ax++) {
      const int32_t m = ax ? nx[i] + nw[i] : ny[i] + nh[i];
      if (m == (ax ? W : H)) continue;
      int32_t l = ax ? ny[i] : nx[i], r = l + (ax ? nh[i] : nw[i]);
      // join it to the runs it touches
      for (int32_t q = 0; q < n * 4;) {
        if (Q[q] == ax && Q[q + 1] == m && Q[q + 2] <= r && Q[q + 3] >= l) {
          l = imin(l, Q[q + 2]);
          r = imax(r, Q[q + 3]);
          n--;
          for (int32_t k = 0; k < 4; k++) Q[q + k] = Q[n * 4 + k];
          q = 0;
        } else
          q += 4;
      }
      const int32_t q = n * 4;
      Q[q] = ax;
      Q[q + 1] = m;
      Q[q + 2] = l;
      Q[q + 3] = r;
      n++;
    }
  }
  nq = n;
}
static bool touch(int32_t i, int32_t j) {
  const int32_t dx = imin(nx[i] + nw[i], nx[j] + nw[j]) - imax(nx[i], nx[j]);
  const int32_t dy = imin(ny[i] + nh[i], ny[j] + nh[j]) - imax(ny[i], ny[j]);
  return (dx == 0 && dy > 0) || (dy == 0 && dx > 0);
}
// a paper for each sheet under a node: far from its neighbours in lightness, and not one of theirs
static void dye(int32_t i) {
  if (nl[i] >= 0) {
    dye(nl[i]);
    dye(nr[i]);
    return;
  }
  const int32_t was = nc[i], b0 = sc * NP;
  int32_t best = b0, bv = -99999;
  for (int32_t c = b0; c < b0 + NP; c++) {
    int32_t v = 110;
    for (int32_t o = 0; o < NM; o++) {
      if (o == i || nu[o] == -2 || nl[o] >= 0 || nc[o] < 0) continue;
      if (touch(i, o)) v = imin(v, iabs(LUM[nc[o]] - LUM[c]));
      if (nc[o] == c) v -= 30;
    }
    if (c == was) v -= 60;
    v += rndi(36);
    if (v > bv) {
      bv = v;
      best = c;
    }
  }
  nc[i] = best;
}
static void own(int32_t i) {
  if (nl[i] >= 0) {
    own(nl[i]);
    own(nr[i]);
    return;
  }
  for (int32_t y = ny[i]; y < ny[i] + nh[i]; y++) memset(SH + y * W + nx[i], (int)i, (size_t)nw[i]);
}
// whether sheet j came from node i
static bool under(int32_t j, int32_t i) {
  while (j >= 0 && j != i) j = nu[j];
  return j == i;
}
// lay a node afresh with as many sheets as before, or as many as asked
static void relay(int32_t i, int32_t k) {
  prune(i);
  if (k > 1) {
    split(i, k);
    for (int32_t j = 0; j < NM; j++)
      if (nu[j] >= 0 && under(j, i)) nc[j] = -1;
  }
  edges();
  if (++st4 >= 4) {
    st4 = 0;
    sc = (sc + ss) % NG;
  }
  dye(i);
  own(i);
  for (int32_t j = 0; j < NM; j++)
    if (nu[j] != -2 && under(j, i)) na[j] = (int32_t)tk;
}

// ---- the cuts ----
// how many rings deep a point of the box is: u across, -256 to 256, v off the edge, 0 to 256
static int32_t depth(const Cut& c, int32_t u, int32_t v, int32_t kr, int32_t kc) {
  u -= (((c.ln * (60 + ((kc * 5) >> 2))) >> 8) * ((v * v) >> 8)) >> 8;
  const int32_t au = iabs(u), rd = au + v, rc = isqrt(u * u + v * v), r = rd + (((rc - rd) * kr) >> 8);
  if (r >= 256) return 0;
  int32_t ph = au >= v ? (au == 0 ? 0 : AT[v * 256 / au]) : 1024 - AT[au * 256 / v];
  if (u < 0) ph = 2048 - ph;
  ph += (((c.tw * kc) >> 8) * r) >> 8;
  const int32_t an = (ph - 1024) * 2, wa = an * c.lb, cwv = cs(wa), tr = iabs((wa & 4095) - 2048) * 16 - 16384;
  const int32_t wv = tr + (((cwv - tr) * kr) >> 8);
  const int32_t dip = 16384 - wv, R = 256 - ((((c.am * (320 - (kr >> 2))) >> 8) * dip) >> 15), q = r << 8;
  if (q >= 256 * R) return 0;
  if (c.rb) {
    const int32_t b = cs(an * c.rb);
    int32_t n = 1;
    while (n < c.K && q < RQ[n] * R && b > RB[n] && q > 26 * R) n++;
    return n;
  }
  const int32_t I = 256 - ((c.ai * dip) >> 15);
  int32_t n = 1;
  while (n < c.K && q < TH[n] * I) n++;
  return n;
}
// work out one row of a cut, on both sides of the edge
static void bake(const Cut& c, int32_t d) {
  const int32_t kr = k1 < 0 ? 256 + k1 : 256, kc = k1 > 0 ? k1 : 0;
  const int32_t w = c.w, D = c.D, st = c.ax ? W : 1;
  const int32_t e0 = c.m + d, e1 = c.m - 1 - d;
  int32_t p = c.ax ? (c.s0 - w) * W + e0 : e0 * W + c.s0 - w, q = c.ax ? (c.s0 - w) * W + e1 : e1 * W + c.s0 - w;
  int32_t V[4];
  for (int32_t k = 0; k < 4; k++) V[k] = (d * 8 + 2 * k + 1) * 32 / D;
  for (int32_t a = 0; a < 2 * w; a++, p += st, q += st) {
    int32_t t = 0;
    for (int32_t k = 0; k < 4; k++) {
      const int32_t u = ((a - w) * 8 + 2 * k + 1) * 32 / w;
      for (int32_t j = 0; j < 4; j++) t += depth(c, u, V[j], kr, kc);
    }
    FL[p] = FL[q] = (uint8_t)(t * 2);
  }
}
// the sheets under a box and what lies flat on them, and the light on every edge of paper there
static void paint(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  // an edge shades or lights the LED to its lower right, so the box takes one more row and column
  x1 = imin(W, x1 + 1);
  y1 = imin(H, y1 + 1);
  int32_t PH[13], last = -1;
  const Cut* c = C;
  for (int32_t y = y0; y < y1; y++)
    for (int32_t x = x0; x < x1; x++) {
      const int32_t p = y * W + x, i = CD[p];
      const uint8_t* a = PAL + nc[SH[p]] * 3;
      uint8_t* o3 = BS + p * 3;
      int32_t h = 1;
      if (i != 255) {
        if (i != last) {
          last = i;
          c = &C[i];
          // a ring's height at home and turned over: odd where the piece lies, even where the paper under it shows
          PH[0] = 3;
          PH[6] = 2;
          for (int32_t n = 1; n <= MR; n++) {
            PH[n] = c->A[n] == 0 ? 3 : 0;
            PH[6 + n] = c->A[n] == 2048 ? 5 : 2;
          }
          PH[MR + 1 + 6] = 2;
        }
        const int32_t f = FL[p], r = f & 31, g = (c->ax ? x : y) - c->m;
        const int32_t o = ((g >= 0 ? 1 : -1) == c->sg ? 0 : 6) + (f >> 5), u = PH[o], v = PH[o + (r ? 1 : 0)];
        h = (r > 16 ? v : u) >> 1;
        // what is the piece's is its own sheet's colour, and the rest is the sheet over the edge
        const uint8_t* b = PAL + nc[SH[c->ax ? p - 2 * g - 1 : p - (2 * g + 1) * W]] * 3;
        const bool mine = o < 6;
        const uint8_t *A = mine ? a : b, *B = mine ? b : a, *j = u & 1 ? A : B, *k = v & 1 ? A : B;
        if (j != k) {
          o3[0] = (uint8_t)(j[0] + (((k[0] - j[0]) * r) >> 5));
          o3[1] = (uint8_t)(j[1] + (((k[1] - j[1]) * r) >> 5));
          o3[2] = (uint8_t)(j[2] + (((k[2] - j[2]) * r) >> 5));
          HT[p] = (uint8_t)h;
          continue;
        }
        a = j;
      }
      o3[0] = a[0];
      o3[1] = a[1];
      o3[2] = a[2];
      HT[p] = (uint8_t)h;
    }
  // a step up in the paper catches the lamp on its upper left, and shades what is under its lower right
  for (int32_t y = imax(1, y0); y < y1; y++)
    for (int32_t x = imax(1, x0); x < x1; x++) {
      const int32_t p = y * W + x, a = HT[p - W - 1], b = HT[p];
      if (a == b) continue;
      const int32_t m = a > b ? 158 : 300;
      uint8_t* q = BS + p * 3;
      q[0] = (uint8_t)imin(255, (q[0] * m) >> 8);
      q[1] = (uint8_t)imin(255, (q[1] * m) >> 8);
      q[2] = (uint8_t)imin(255, (q[2] * m) >> 8);
    }
}
static void drop(Cut& c) {
  c.on = 0;
  for (int32_t y = c.y0; y < c.y1; y++) memset(CD + y * W + c.x0, 255, (size_t)(c.x1 - c.x0));
  paint(c.x0, c.y0, c.x1, c.y1);
}
static bool meets(const Cut& c, int32_t x, int32_t y, int32_t w, int32_t h) {
  return c.x0 < x + w && c.x1 > x && c.y0 < y + h && c.y1 > y;
}

// cut a row of shapes along an edge, wherever two of them leave the most room
static void program() {
  if (nq == 0) return;
  int32_t best = 0, w = 0, D = 0, n = 0, x0 = 0, ax = 0, m = 0;
  for (int32_t e = 0; e < 2; e++) {
    const int32_t q = rndi(nq) * 4, x = Q[q], m1 = Q[q + 1], l0 = Q[q + 2], L = Q[q + 3] - l0, st = x ? 1 : W;
    // how deep a shape can go at each step along it
    for (int32_t z = 0; z < L; z++) {
      const int32_t p = x ? (l0 + z) * W + m1 : m1 * W + l0 + z, a = SH[p], b = SH[p - st];
      int32_t d = 0;
      while (d < 40) {
        const int32_t h1 = m1 + d, h0 = m1 - 1 - d;
        if (h0 < 0 || h1 >= (x ? W : H)) break;
        const int32_t u = p + d * st, v = p - (d + 1) * st;
        if (SH[u] != a || SH[v] != b || CD[u] != 255 || CD[v] != 255) break;
        d++;
      }
      if (pn >= 0 && under(a, pn) != under(b, pn)) d = 0;
      RE[z] = d;
    }
    for (int32_t t = 0; t < 10; t++) {
      const int32_t nr1 = rndi(100), n1 = nr1 < 50 ? 1 : nr1 < 76 ? 2 : nr1 < 90 ? 3 : 4;
      const int32_t wm = imin(31, (L - 1 - n1) / (2 * n1));
      if (wm < 7) continue;
      const int32_t w1 = 7 + rndi(wm - 6), sp = n1 * (2 * w1 + 1) + 1, z0 = rndi(L - sp + 1);
      int32_t d = 40;
      for (int32_t z = z0; z < z0 + sp; z++)
        if (RE[z] < d) d = RE[z];
      d = imin(d - 1, (w1 * 7) >> 2);
      if (d < 7 || d * 2 < w1) continue;
      const int32_t v = n1 * w1 * d;
      if (v > best) {
        best = v;
        w = w1;
        D = d;
        n = n1;
        x0 = l0 + z0 + 1;
        ax = x;
        m = m1;
      }
    }
  }
  int32_t fr = 0;
  for (int32_t i = 0; i < NC; i++)
    if (!C[i].on) fr++;
  // a small gap is mostly left as it is
  if (n == 0 || fr < n || rndi(320) > best) return;
  int32_t lb = LOBES[rndi(8)];
  if (lb * 4 > w) lb = imax(1, w >> 2);
  // the cut inside keeps the outline, deepens it, or rounds off a shallow one
  const int32_t it = rndi(100), am = it < 30 ? 30 + rndi(45) : lb == 1 ? 20 + rndi(90) : 70 + rndi(90);
  const int32_t ai = it < 30 ? am >> 3 : it < 72 ? am : am + 50;
  const int32_t rb = w >= 11 && D >= 11 && rndi(100) < 32 ? 3 + rndi(5) : 0;
  int32_t sg = rndi(2) ? 1 : -1, ln = 90 + rndi(160);
  if (rndi(2)) ln = -ln;
  const int32_t tw = 500 + rndi(500);
  const bool alt = rndi(100) < 45;
  const bool mir = rndi(100) < 50;
  const int32_t off = rndi(229) - 128;
  for (int32_t k = 0, i = 0; k < n; k++) {
    while (C[i].on) i++;
    Cut& c = C[i];
    c.on = 1;
    c.ax = ax;
    c.m = m;
    c.w = w;
    c.D = D;
    c.s0 = x0 + w + k * (2 * w + 1);
    c.sg = sg;
    c.lb = lb;
    c.rb = rb;
    c.am = am;
    c.ai = ai;
    c.ln = ln;
    c.tw = ln < 0 ? -tw : tw;
    c.K = imin(MR, imax(1, imin(w, D) / 4));
    c.off = off;
    c.j = 0;
    c.dir = 1;
    c.mode = 3;
    c.tm = k * 16;
    c.row = 0;
    c.left = D;
    c.shut = 0;
    c.sig = 0;
    c.ph = rndi(4096);
    memset(c.A, 0, sizeof c.A);
    c.x0 = ax ? m - D : c.s0 - w;
    c.x1 = ax ? m + D : c.s0 + w;
    c.y0 = ax ? c.s0 - w : m - D;
    c.y1 = ax ? c.s0 + w : m + D;
    // the place is taken at once, and the shape is worked out row by row
    for (int32_t y = c.y0; y < c.y1; y++) {
      memset(CD + y * W + c.x0, (int)i, (size_t)(c.x1 - c.x0));
      memset(FL + y * W + c.x0, 0, (size_t)(c.x1 - c.x0));
    }
    if (alt) sg = -sg;
    if (mir) ln = -ln;
  }
}
// where a ring lies once it has been turned f times
static inline int32_t rest(int32_t f, int32_t lift) { return f == 0 ? 0 : f & 1 ? 2048 - lift : lift; }

static void step(Cut& c) {
  if (c.left > 0) {
    // a few rows of the shape, as many as this tick still has time for
    while (c.left > 0 && bud > 0) {
      bud -= c.w;
      bake(c, c.row);
      c.row = c.row + 1 == c.D ? 0 : c.row + 1;
      c.left--;
    }
    if (c.left == 0 && c.mode != 3) c.sig = -1;
    if (c.mode == 3) {
      if (c.left == 0) c.mode = 0;
      return;
    }
  }
  int32_t goal = 1 + (((k3 + 256) * 2 + c.off) >> 8);
  goal = goal < 1 ? 1 : goal > c.K ? c.K : goal;
  if (c.shut || c.dir < 0) goal = 0;
  const int32_t lf = k4 > 24 ? (k4 - 24) * 900 / 232 : 0;
  int32_t e = 0;
  if (c.mode == 0) {
    if (c.tm > 0 && !c.shut) c.tm--;
    if (c.j < goal) {
      if (c.tm <= 0) {
        c.j++;
        c.mode = 1;
        c.tr = 0;
      }
    } else if (c.j > goal) {
      if (c.tm <= 0 || goal > 0 || c.shut) {
        c.mode = 2;
        c.dir = goal > 0 ? 1 : -1;
        c.up = 0;
        c.t = 0;
        c.T = 60 + 2 * c.D;
      }
    } else if (goal == 0) {
      drop(c);
      return;
    } else if (c.tm <= 0) {
      c.dir = -1;
      c.tm = 0;
    }
  } else if (c.mode == 1) {
    c.tr += 56;
    if (c.tr >= 2048) {
      c.mode = 2;
      c.up = 1;
      c.t = 0;
      c.T = 60 + 2 * c.D;
    }
  } else {
    c.t += c.shut ? 2 : 1;
    e = EASE[imin(256, c.t * 256 / c.T)];
    if (c.t >= c.T) {
      c.mode = 0;
      if (!c.up) c.j--;
      c.tm = c.up && c.j == goal ? 170 + rndi(360) : 6 + rndi(20);
    }
  }
  // where each ring stands
  int32_t sig = 0;
  for (int32_t n = 1; n <= MR; n++) {
    const int32_t o = imin(n, c.j);
    const int32_t li = lf == 0 ? 0 : (lf * (220 + ((sn((int32_t)(tk * (uint32_t)(23 + (o & 1) * 6) + (uint32_t)(c.ph + o * 700))) * 44) >> 14))) >> 8;
    int32_t a;
    if (n >= c.j && c.mode == 2) {
      const int32_t a0 = rest(c.up ? c.j - 1 : c.j, li), a1 = rest(c.up ? c.j : c.j - 1, li);
      a = a0 + (((a1 - a0) * e) >> 8);
    } else
      a = rest(n < c.j ? n : c.mode == 1 ? c.j - 1 : c.j, li);
    c.A[n] = a;
    sig = sig * 3 + (a == 0 ? 0 : a == 2048 ? 1 : 2);
  }
  if (sig != c.sig) {
    c.sig = sig;
    paint(c.x0, c.y0, c.x1, c.y1);
  }
}

// how much of the lamp a paper turned by an angle catches, Q8: sg is the side it hangs on
static int32_t light(int32_t co, int32_t s, int32_t sg) {
  int32_t v = (8192 * sg * s + 14189 * co) >> 14;
  if (co < 0) v = -v;
  return 110 + ((imax(0, v) * 168) >> 14);
}

// the blade going round a shape before it turns
static void trace(const Cut& c) {
  const int32_t lv = c.j * 32 - 16, st = c.ax ? W : 1, sd = c.ax ? 1 : W;
  const int32_t g = (c.j & 1 ? 1 : -1) * c.sg;
  for (int32_t d = 0; d < c.D; d++) {
    const int32_t y = g > 0 ? c.m + d : c.m - 1 - d;
    int32_t p = c.ax ? (c.s0 - c.w) * W + y : y * W + c.s0 - c.w;
    for (int32_t a = -c.w; a < c.w; a++, p += st) {
      if (FL[p] < lv) continue;
      if (a > -c.w && a < c.w - 1 && d < c.D - 1 && FL[p - st] >= lv && FL[p + st] >= lv && FL[p + g * sd] >= lv) continue;
      const int32_t u = 2 * a + 1, au = iabs(u), v = 2 * d + 1;
      int32_t an = au >= v ? AT[v * 256 / au] : 1024 - AT[au * 256 / v];
      if (u > 0) an = 2048 - an;
      if (an > c.tr) continue;
      uint8_t* q = FB + p * 3;
      if (an > c.tr - 130)
        q[0] = q[1] = q[2] = 255;
      else {
        q[0] = (uint8_t)((q[0] * 90) >> 8);
        q[1] = (uint8_t)((q[1] * 90) >> 8);
        q[2] = (uint8_t)((q[2] * 90) >> 8);
      }
    }
  }
}
// the rings of a piece from n to `to`, which stand at one angle, or their shadow
template <bool SHADE>
static void flap(const Cut& c, int32_t n, int32_t to) {
  const int32_t a = c.A[n], co = cs(a), s = sn(a), D = c.D, w = c.w, hi = 32 * to, lo = 32 * n - 32;
  const int32_t st = c.ax ? W : 1, sd = c.ax ? 1 : W, top = c.ax ? W : H, sid = c.ax ? H : W;
  if (!SHADE) {
    const int32_t br = light(co, s, c.sg);
    for (int32_t i = 0; i < NM; i++)
      if (nu[i] != -2 && nl[i] < 0)
        for (int32_t k = 0; k < 3; k++) LC[i * 3 + k] = imin(255, (PAL[nc[i] * 3 + k] * br) >> 8);
  }
  const int32_t dk = 140 - (s >> 8), ld = 9011 * c.sg;
  // from the edge out to the tip, one row of LEDs at a time
  const int32_t fw = SHADE ? co + ((s * ld) >> 14) : co, dir = fw >= 0 ? 1 : -1;
  for (int32_t k = 0; k < 2 * D; k++) {
    const int32_t t = dir * (k * 256 + 128);  // toward home, LEDs Q8
    int32_t d, z, sh = 0;
    if (SHADE) {
      if (iabs(fw) < 256) return;
      d = (t * 64) / (fw >> 8);
      if (d >= D << 8) return;
      z = 16384;
      sh = (((d * s) >> 14) * 115) >> 8;
    } else {
      const int32_t den = (co * FV + ((t * s) >> 8)) >> 8;
      if (den == 0 || (den > 0) != (dir > 0)) return;
      d = t * FV * 64 / den;
      if (d >= D << 8 || d < 0) return;
      z = 16384 - ((d * s) >> 8) / FV;
    }
    const int32_t o = dir * k + (dir < 0 ? -1 : 0), y = c.sg > 0 ? c.m + o : c.m - 1 - o;
    if (y < 0 || y >= top) return;
    const int32_t di = d >> 8, sy = c.sg > 0 ? c.m + di : c.m - 1 - di;
    // the span of LEDs the row covers
    const int32_t hw = (w << 14) / z + 2;
    int32_t q0 = imax(-hw, -c.s0) + (sh >> 8) - (sh ? 1 : 0);
    const int32_t q1 = imin(hw + (sh >> 8) + 1, sid - c.s0);
    if (q0 < -c.s0) q0 = -c.s0;
    int32_t e = (((2 * q0 + 1) * z) >> 1) - sh * 64;
    uint8_t* p = FB + (c.ax ? (c.s0 + q0) * W + y : y * W + c.s0 + q0) * 3;
    const int32_t src = c.ax ? c.s0 * W + sy : sy * W + c.s0;
    for (int32_t q = q0; q < q1; q++, e += z, p += st * 3) {
      const int32_t si = e >> 14;
      if (si < -w || si >= w) continue;
      const int32_t f = FL[src + si * st];
      if (f <= lo) continue;
      const int32_t al = (f >= lo + 32 ? 32 : f - lo) - (f <= hi ? 0 : f >= hi + 32 ? 32 : f - hi);
      if (al <= 0) continue;
      if (SHADE) {
        const int32_t m = 256 - ((dk * al) >> 5);
        p[0] = (uint8_t)((p[0] * m) >> 8);
        p[1] = (uint8_t)((p[1] * m) >> 8);
        p[2] = (uint8_t)((p[2] * m) >> 8);
      } else {
        const int32_t* l = LC + SH[src + si * st] * 3;
        p[0] = (uint8_t)(p[0] + (((l[0] - p[0]) * al) >> 5));
        p[1] = (uint8_t)(p[1] + (((l[1] - p[1]) * al) >> 5));
        p[2] = (uint8_t)(p[2] + (((l[2] - p[2]) * al) >> 5));
      }
    }
  }
  (void)sd;
}
// the page on its way over the side of the panel, and its shadow on what it uncovers
static void page() {
  const int32_t o = ch, ax = o < 2 ? 1 : 0, far = o & 1, X = cx, Y = cy;
  const int32_t u = ct * 256 / cT, a = (u * (64 + ((192 * u) >> 8))) >> 6;  // 0 to 1024
  const int32_t co = cs(a), s = sn(a), br = light(co, s, 1);
  const int32_t ext = ax ? cw : cg, hc = (ax ? cg : cw) << 7, c0 = ((ax ? Y : X) << 8) + hc, m = ax ? X : Y;
  const int32_t sid = ax ? H : W, st = ax ? W : 1, sd = ax ? 1 : W, l0 = (c0 - hc) >> 8, l1 = (c0 + hc) >> 8;
  const int32_t reach = (ext * (far ? co : co + ((s * 9011) >> 14))) >> 6;
  for (int32_t k = 0; k < ext; k++) {
    const int32_t y = far ? m + ext - 1 - k : m + k, t = k * 256 + 128;
    // the shadow
    int32_t q = imin(imax(reach - t + 256, 0), 512);
    if (q > 0) {
      q = 256 - ((q * (60 + (co >> 8))) >> 9);
      uint8_t* p = FB + (l0 * st + y * sd) * 3;
      for (int32_t x = l0; x < l1; x++, p += st * 3) {
        p[0] = (uint8_t)((p[0] * q) >> 8);
        p[1] = (uint8_t)((p[1] * q) >> 8);
        p[2] = (uint8_t)((p[2] * q) >> 8);
      }
    }
    const int32_t den = (co * FC + ((t * s) >> 8)) >> 8;
    if (den <= 0) continue;
    const int32_t d = t * FC * 32 / den * 2, ea = imin(256, (ext << 8) - d + 128);
    if (ea <= 0) continue;
    const int32_t di = imin(ext - 1, d >> 8), sy = (far ? m + ext - 1 - di : m + di) * sd;
    const int32_t z = 16384 - ((d * s) >> 8) / FC, ez = z >> 6;
    int32_t e = c0 + ((((128 - c0) >> 2) * z) >> 12);
    uint8_t* p = FB + y * sd * 3;
    for (int32_t x = 0; x < sid; x++, e += ez, p += st * 3) {
      int32_t al = imin(e - c0 + hc, c0 + hc - e) + 128;
      if (al <= 0) continue;
      al = imin(al, ea);
      const int32_t v = imin(l1 - 1, imax(l0, e >> 8));
      const uint8_t* w = OL + (v * st + sy) * 3;
      p[0] = (uint8_t)(p[0] + (((imin(255, (w[0] * br) >> 8) - p[0]) * al) >> 8));
      p[1] = (uint8_t)(p[1] + (((imin(255, (w[1] * br) >> 8) - p[1]) * al) >> 8));
      p[2] = (uint8_t)(p[2] + (((imin(255, (w[2] * br) >> 8) - p[2]) * al) >> 8));
    }
  }
}

// the sheets, what lies on them, what is in the air and the page that turns
static void compose() {
  memcpy(FB, BS, (size_t)N * 3);
  for (int32_t i = 0; i < NC; i++)
    if (C[i].on && C[i].mode == 1) trace(C[i]);
  for (int32_t e = 1; e >= 0; e--)
    for (int32_t i = 0; i < NC; i++) {
      const Cut& c = C[i];
      if (!c.on) continue;
      for (int32_t n = 1, m; n <= MR; n = m + 1) {
        m = n;
        while (m < MR && c.A[m + 1] == c.A[n]) m++;
        if (c.A[n] == 0 || c.A[n] == 2048) continue;
        if (e) flap<true>(c, n, m);
        else flap<false>(c, n, m);
      }
    }
  if (cn >= 0) page();
}

// a node's page turns away over the side of the panel, and what it covered is already laid afresh
static void turn(int32_t i, int32_t k) {
  compose();
  memcpy(OL, FB, (size_t)N * 3);
  const int32_t x = nx[i], y = ny[i], w = nw[i], h = nh[i];
  for (int32_t q = 0; q < NC; q++)
    if (C[q].on && meets(C[q], x, y, w, h)) C[q].on = 0;
  for (int32_t r = y; r < y + h; r++) memset(CD + r * W + x, 255, (size_t)w);
  // it hangs on a side of the panel, the one it swings over quickest
  const int32_t f = rndi(2);
  int32_t b = 999;
  for (int32_t q = 0; q < 4; q++) {
    const int32_t o = q ^ f, d = o < 2 ? w : h;
    if ((o == 0 ? x == 0 : o == 1 ? x + w == W : o == 2 ? y == 0 : y + h == H) && d < b) {
      b = d;
      ch = o;
    }
  }
  cn = 0;
  cx = x;
  cy = y;
  cw = w;
  cg = h;
  ct = 0;
  cT = 50 + b;
  relay(i, k);
  paint(x, y, x + w, y + h);
}
static void tick() {
  tk++;
  bud = BUD;
  for (int32_t k = 0; k < NC; k++) {
    const int32_t i = (int32_t)((tk + (uint32_t)k) & (uint32_t)(NC - 1));
    if (C[i].on) step(C[i]);
  }
  if (cn >= 0) {
    if (++ct >= cT) cn = -1;
  } else if (pn >= 0) {
    const int32_t i = pn, x = nx[i], y = ny[i], w = nw[i], h = nh[i];
    bool busy = false;
    for (int32_t k = 0; k < NC; k++) {
      Cut& c = C[k];
      if (c.on && meets(c, x, y, w, h) && (c.x0 < x || c.y0 < y || c.x1 > x + w || c.y1 > y + h)) {
        c.shut = 1;
        busy = true;
      }
    }
    if (!busy) {
      turn(i, leaves(i));
      pn = -1;
      nt = 60 + rndi(160);
    }
  } else if (--nt <= 0) {
    // the sheet that has lain longest turns, often together with the one it was split from
    int32_t i = -1;
    for (int32_t j = 0; j < NM; j++)
      if (nu[j] != -2 && nl[j] < 0 && (i < 0 || na[j] < na[i])) i = j;
    const int32_t t = rndi(100);
    if (t < 9) i = 0;
    else if (t < 60 && nu[i] > 0) i = nu[i];
    while (nx[i] > 0 && ny[i] > 0 && nx[i] + nw[i] < W && ny[i] + nh[i] < H) i = nu[i];
    pn = i;
  }
  if (--wait <= 0) {
    wait = 5 + rndi(10);
    program();
  }
}

// how much lies turned over and will lie for a second yet
static int32_t lying() {
  int32_t a = 0;
  for (int32_t i = 0; i < NC; i++)
    if (C[i].on && C[i].mode == 0 && C[i].tm > 90 && !C[i].shut) a += C[i].w * C[i].D;
  return a;
}

void setup() { tables(); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bladeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sheetsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &nestK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &ajarK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(bladeK, -256, 256);
  k2 = knob256(sheetsK, 0, 1024);
  k3 = knob256(nestK, -256, 256);
  k4 = knob256(ajarK, 0, 256);
  const int32_t want = COUNT[(k2 + 128) >> 8];
  if (!init) {
    rs = rnd32() | 1u;
    g1 = k1;
    sc = rndi(NG);
    ss = 1 + 2 * rndi(4);
    memset(CD, 255, (size_t)N);
    for (int32_t i = 0; i < NM; i++) {
      nc[i] = -1;
      nu[i] = -2;
    }
    node(-1, 0, 0, W, H);
    relay(0, want);
    paint(0, 0, W, H);
    ns = want;
    init = 1;
    // and it opens on a moment when enough has just been given and taken
    for (int32_t k = 0; k < PRE || (k < 3 * PRE && lying() < 700); k++) tick();
  }
  if (want != ns) {
    // the whole panel is one page, and under it lies the new count
    ns = want;
    pn = -1;
    if (cn < 0 || cw < W || cg < H || ct > 30) turn(0, want);
    else {
      for (int32_t i = 0; i < NC; i++) C[i].on = 0;
      memset(CD, 255, (size_t)N);
      relay(0, want);
      paint(0, 0, W, H);
    }
  }
  if (k1 != g1) {
    g1 = k1;
    for (int32_t i = 0; i < NC; i++)
      if (C[i].on) C[i].left = C[i].D;
  }
  int32_t us = PFMath::ifloor(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  compose();
  const uint8_t* q = FB;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, q += 3) PFCanvas::setPixel(x, y, q[0], q[1], q[2]);
  PFCanvas::present();
}
}  // namespace GiveAndTake
