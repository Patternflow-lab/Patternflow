// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Knapping
// Author:  patternflow-lab
// Lineage: original, pattern round 580
// Twin:    incoming/pattern-study/patterns/knapping.js (the JavaScript is the source of truth)
//
// The device's copy of Knapping, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. setup() takes 200 KB from PFMem in one piece: the stone's two faces
// and the two depths where its cortex ends, 16 bits an LED each, seven 8-bit
// layers (the flint's banding, the slope of the face across and down, the
// grain, the flash of a fresh scar, the bruises a hard hammer leaves, the
// pockets of chalk), the frame, the last finished piece in colour while it
// shrinks away, and the row of five small pictures of finished pieces. The
// slopes are worked out again only for the rows a blow has changed. A blow
// walks the box round its flake once, with one square root an LED, and is
// struck once a second or less. A frame shades each LED of the stone from a
// 32 by 32 table of light by slope, rebuilt each tick as the light moves.
// Every number is an integer and the tables are built from integers, so the
// JavaScript builds the same ones and the two agree LED for LED. No libm
// call runs after setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Knapping {
const char* NAME = "Knapping";
const char* const KNOB_LABELS[4] = {"Hammer", "Method", "Flaw", "Thin"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int32_t TICK_US = 33333;
constexpr int MAXF = 28;
constexpr int MAXD = 40;
constexpr int MAXP = 44;
constexpr int32_t TMIN = 16;
constexpr int32_t FLIPN = 14;
constexpr int TW = 14;
constexpr int THH = 28;
constexpr int TN = TW * THH * 4;

// knobs, opening where the Lab opens them
float hammerK = 0.0f;
float methodK = 2.0f;
float flawK = 0.0f;
float thinK = 0.06f;

static int16_t SIN[1024];
static int32_t SQ1[257];
static int32_t NL[1024];
static int32_t H32[257];
static int32_t TRT[64];
static int32_t BUL[64];
static int32_t ENV[128];
static int32_t WID[65];
static int32_t PROF[4 * 65];
static int32_t CL[260];
static int32_t CL2[260];
static uint8_t LD[1024];
static uint8_t LS[1024];

// stone kinds: body, band, light through it, cortex, gloss
static const int32_t KIND[5][13] = {
  {56, 60, 74, 98, 104, 124, 190, 130, 70, 240, 236, 222, 256},
  {150, 160, 178, 192, 200, 214, 226, 236, 255, 232, 178, 68, 230},
  {138, 92, 46, 176, 120, 64, 250, 168, 70, 158, 170, 190, 230},
  {92, 110, 82, 136, 150, 116, 196, 220, 150, 198, 104, 50, 170},
  {140, 48, 36, 178, 74, 54, 240, 100, 60, 80, 72, 68, 200},
};

// what stains the rind: iron, manganese, chalk
static const int32_t STAIN[3][3] = {{170, 82, 36}, {132, 108, 80}, {236, 232, 214}};

static const int32_t BLOW[9][9] = {
  {150, 26, 150, 200, 100, 18, 140, 560, 150},
  {140, 22, 140, 170, 90, 15, 110, 420, 160},
  {205, 34, 105, 120, 70, 12, 70, 260, 200},
  {0, 6, 190, 80, 40, 8, 50, 220, 210},
  {150, 24, 140, 110, 70, 13, 90, 360, 190},
  {232, 70, 80, 110, 40, 10, 60, 300, 215},
  {120, 18, 150, 140, 70, 11, 80, 380, 170},
  {205, 74, 0, 100, 60, 6, 40, 200, 235},
  {0, 0, 0, 110, 20, 4, 26, 130, 220},
};

static const int32_t GOAL[5] = {4, 18, 9, 6, 12};

// everything the size of the frame, from PFMem
struct Big {
  int16_t front[N], back[N], fcor[N], bcor[N];
  int8_t band[N];
  // the slope of the face at each LED, kept from one blow to the next
  int8_t gxs[N], gys[N];
  uint8_t nz[N], flash[N], brz[N], incl[N];
  int16_t out[N * 3];
  // the finished piece as it last looked, shrinking into its place while the next comes in
  uint8_t snap[N * 3];
  // the row of finished pieces along the bottom: four in view and one on its way
  uint8_t thumb[5 * TN];
};
static Big* g = nullptr;

static bool ready = false;
static uint32_t rs = 1, seed = 1;
static int32_t T = 0, acc = 0;
// knobs
static int32_t hb = 0, mth = 2, fl = 0, th = 0;
// the stone
static int32_t kind = 0, ct = 0, scx = 32 << 8, scy = 52 << 8, srx = 20 << 8, sry = 40 << 8, area0 = 1, nod = 0;
// the work
static int32_t mode = 0, cnt = 0, stage = 0, run = 0, ang = 0, xb = 0, side = 0, rowp = 0, cyc = 0, flips = 0, ns = 0;
// the plan for the next blow
static int32_t pp = 0, ppx = 0, ppy = 0, pdx = 0, pdy = 0, pL = 0, pW = 0, pD = 0, pC = 0, pt = 0, pra = 0, pbu = 0, pcr = 0,
               prs = 0, pflip = 0, pfo = 0, prph = 0;
static int32_t kL = 256, kW = 256, kD = 256, kR = 256, kB = 256, kC = 256;
static int32_t sc = 0, pm = -1, sn = 0, mx = 0, my = 0, mT = 0, cf = 0, sy0 = 0, sy1 = 0, fn = 0, fnc = 0, fsx = 0, fsy = 0;
// the hand
static int32_t ph = 0, pt0 = 0, tx = 0, ty = 0, tx0 = 0, ty0 = 0, gap = 0, abr = 0;
// turning over, entering, leaving, resting
static int32_t flip = 0, ox = 0, oy = 0, oxT = 0, oyT = 0, rest = 0, hx0 = 0, hy0 = 0, lxb = -50, lyb = -140;
// the stains on the rind
static int32_t sp1 = 0, sp2 = 0, sbi = 0, stk = 0;
// the row, and the last piece on its way into it; how near the eye the piece is held, Q8
static int32_t shN = 0, shS = 0, shk = 0, sox = 0, soy = 0, smx = 0, smy = 0, szm = 256, zm = 256;
// flashes
static int32_t hit = 0, hx = 0, hy = 0, crack = 0, cy0 = 0, csl = 0;
// the light
static int32_t lx = 0, ly = 0, lz = 256;
// flakes in the air
static int32_t nf = 0;
static int32_t fx[MAXF], fy[MAXF], fvx[MAXF], fvy[MAXF], frd[MAXF], fsp[MAXF], fsv[MAXF], fcl[MAXF], fan[MAXF], fav[MAXF];
// dust
static int32_t nd = 0;
static int32_t dxs[MAXD], dys[MAXD], dvx[MAXD], dl[MAXD];
// the pile
static int32_t PH[W];
static int32_t sweep = 0, npl = 0;
static int32_t plx[MAXP], ply[MAXP], pla[MAXP], plb[MAXP], pln[MAXP], plc[MAXP], plf[MAXP], plg[MAXP];
static int32_t RIM[2];
static int32_t COL[W], ROW[H];
// rows ld0 to ld1 of the slopes are stale
static int32_t ld0 = 0, ld1 = H - 1;
// the box the nodule started in, and how many ticks a fresh scar may still be fading
static int32_t bx0 = 0, bx1 = W - 1, by0 = 0, by1 = H - 1, frc = 0;
// rows a to b of the stone have changed
static inline void dirty(int32_t a, int32_t b) {
  if (a < ld0) ld0 = a;
  if (b > ld1) ld1 = b;
}
static void retire();
static inline int32_t hold(int axis);

static inline uint32_t rnd32() { return esp_random(); }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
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

static void consts() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i <= 256; i++) SQ1[i] = isqrt((256 - i) * 256);
  // h to the 32nd, Q8, for the glint
  for (int32_t h = 0; h <= 256; h++) {
    int32_t v = h;
    for (int p = 0; p < 5; p++) v = (v * v) >> 8;
    H32[h] = v;
  }
  for (int j = 0; j < 32; j++)
    for (int k = 0; k < 32; k++) NL[j * 32 + k] = isqrt((k - 16) * (k - 16) + (j - 16) * (j - 16) + 64);
  for (int i = 0; i < 64; i++) {
    const int32_t f = i < 14 ? 14 - i : 0;
    TRT[i] = (f * f * 255) / 196;
  }
  for (int i = 0; i < 64; i++) {
    const int32_t f = i < 20 ? 20 - i : 0;
    BUL[i] = (f * f * 256) / 400;
  }
  for (int i = 0; i < 128; i++) ENV[i] = (256 * 10) / (10 + i);
  for (int t = 0; t <= 64; t++) {
    const int32_t r = isqrt(t * 1024 + 4096);
    const int32_t w = (r * 256) / 287;
    WID[t] = (w * (256 - ((t * t * 77) >> 12))) >> 8;
  }
  for (int t = 0; t <= 64; t++) {
    const int32_t rise = t < 6 ? 150 + t * 18 : 256;
    const int32_t fall = 256 - ((t * t) >> 4);
    const int32_t feather = (rise * (fall > 0 ? fall : 0)) >> 8;
    PROF[t] = feather;
    int32_t hg = feather;
    if (t > 40) hg = feather - (t - 40) * (t - 40) * 2;
    PROF[65 + t] = hg;
    PROF[130 + t] = t < 34 ? feather : -400;
    PROF[195 + t] = t < 44 ? feather : feather + (t - 44) * (t - 44) * 3;
  }
}

static inline int32_t sinA(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosA(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

static inline uint32_t hash(uint32_t a, uint32_t b) {
  uint32_t h = (a * 0x9e3779b1u) ^ (b * 0x85ebca77u);
  h ^= h >> 15;
  h *= 0x2c1b3c6du;
  h ^= h >> 12;
  return h;
}

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rn(int32_t m) { return (int32_t)((rnd() >> 8) % (uint32_t)m); }

static inline bool solid(int i) { return g->front[i] - g->back[i] > TMIN; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

static void setKnobs() {
  hb = knob256(hammerK, -256, 256);
  const int32_t m = (knob256(methodK, 0, 1024) + 128) >> 8;
  mth = m > 4 ? 4 : m;
  fl = knob256(flawK, -256, 256);
  th = knob256(thinK, -256, 256);
}

// ---------------------------------------------------------------- the nodule

static void makeNodule() {
  nod++;
  kind = nod == 1 ? rn(5) : (kind + 1 + rn(4)) % 5;
  ct = rn(100);
  // and patches on the rind: rust, or dark, or chalk, as much or as little as the ground left
  sp1 = rn(1024);
  sp2 = rn(1024);
  sbi = rn(161) - 110;
  stk = rn(3);
  hx0 = (rn(19) - 9) << 8;
  hy0 = (rn(13) - 6) << 8;
  lxb = -50 + rn(161) - 80;
  lyb = -140 + rn(81) - 40;
  const int32_t cx = (32 << 8) + rn(769) - 384;
  const int32_t cy = (52 << 8) + ((rn(9) - 4) << 8);
  // the first is a big one, so the work on it fills the panel
  const int32_t rx = (nod == 1 ? 21 + rn(3) : 14 + rn(10)) << 8;
  const int32_t ry = (nod == 1 ? 40 + rn(4) : 28 + rn(16)) << 8;
  const int32_t hf = 520 + rn(200);
  const int32_t hk = 460 + rn(160);
  const int32_t a1 = 14 + rn(18);
  const int32_t a2 = 8 + rn(12);
  const int32_t a3 = 6 + rn(10);
  const int32_t p1 = rn(1024);
  const int32_t p2 = rn(1024);
  const int32_t p3 = rn(1024);
  const int32_t p4 = rn(1024);
  const int32_t p5 = rn(1024);
  const int32_t f1 = 9 + rn(8);
  const int32_t f2 = 7 + rn(9);
  const int32_t f3 = 21 + rn(14);
  const int32_t cd = 40 + rn(20);
  const int32_t tl = rn(7283) - 3641;
  const int32_t eg = rn(81) - 40;
  const int32_t ca = cosA(tl), sa = sinA(tl);
  const uint32_t sd = rnd();
  scx = cx;
  scy = cy;
  srx = rx;
  sry = ry;
  int32_t area = 0;
  bx0 = W;
  bx1 = -1;
  by0 = H;
  by1 = -1;
  for (int y = 0; y < H; y++) {
    const int32_t uy = ((int32_t)y << 8) + 128 - cy;
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int32_t ux = ((int32_t)x << 8) + 128 - cx;
      const int32_t dx = (((ux * ca + uy * sa) >> 14) * 256) / rx;
      int32_t dy = (((uy * ca - ux * sa) >> 14) * 256) / ry;
      dy = (dy * (256 + (dy > 0 ? eg : -eg))) >> 8;
      int32_t r2 = (dx * dx + dy * dy) >> 8;
      r2 += (a1 * SIN[(x * f1 + y * 5 + p1) & 1023]) >> 14;
      r2 += (a2 * SIN[(y * f2 - x * 3 + p2) & 1023]) >> 14;
      r2 += (a3 * SIN[(x * 7 + y * f3 + p3) & 1023]) >> 14;
      if (r2 < 0) r2 = 0;
      const int32_t bn = ((int32_t)SIN[(x * 11 + y * 6 + p4) & 1023] + SIN[(y * 13 - x * 9 + p5) & 1023]) >> 9;
      g->band[i] = (int8_t)bn;
      const uint32_t h = hash((uint32_t)i, sd);
      g->nz[i] = (uint8_t)(h & 255);
      g->flash[i] = 0;
      g->brz[i] = 0;
      g->incl[i] = 0;
      if (r2 < 250) {
        const int32_t dome = SQ1[r2];
        const int32_t bump = (int32_t)((h >> 8) & 7) - 3;
        g->front[i] = (int16_t)(((hf * dome) >> 8) + bump + 8);
        g->back[i] = (int16_t)(-((hk * dome) >> 8) - 8);
        const int32_t c = cd + (bn >> 2);
        g->fcor[i] = (int16_t)(g->front[i] - c);
        g->bcor[i] = (int16_t)(g->back[i] + c);
        area++;
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
      } else {
        g->front[i] = 0;
        g->back[i] = 0;
        g->fcor[i] = 0;
        g->bcor[i] = 0;
      }
    }
  }
  area0 = area;
  dirty(0, H - 1);
  // pockets of chalk in the flint, which only a poor stone shows
  const int32_t ni = 10 + rn(8);
  for (int k = 0; k < ni; k++) {
    const int32_t bx = (cx >> 8) - 16 + rn(33);
    const int32_t by = (cy >> 8) - 32 + rn(65);
    const int32_t br = 1 + rn(3);
    for (int32_t j = -br; j <= br; j++) {
      for (int32_t q = -br; q <= br; q++) {
        const int32_t x = bx + q, y = by + j;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const int32_t d = q * q + j * j;
        if (d > br * br + 1) continue;
        const int32_t v = 255 - ((d * 160) / (br * br + 1));
        if (v > g->incl[y * W + x]) g->incl[y * W + x] = (uint8_t)v;
      }
    }
  }
  cnt = 0;
  stage = 0;
  run = -1;
  sc = 0;
  pm = -1;
  ang = rn(65536);
  cyc = 0;
  flips = 0;
  xb = 0;
  side = 0;
  rowp = 0;
  ns = 0;
}

// how far the rim is from the middle along angle a, Q8 LED, and where
static int32_t rimAt(int32_t a) {
  const int32_t c = cosA(a), s = sinA(a);
  int32_t last = -1, lx0 = 0, ly0 = 0;
  for (int32_t r = 0; r < (72 << 8); r += 128) {
    const int32_t x = (scx + ((c * r) >> 14)) >> 8;
    const int32_t y = (scy + ((s * r) >> 14)) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) break;
    if (solid(y * W + x)) {
      last = r;
      lx0 = scx + ((c * r) >> 14);
      ly0 = scy + ((s * r) >> 14);
    }
  }
  RIM[0] = lx0;
  RIM[1] = ly0;
  return last;
}

// the rim along a row from the middle line, to the left (side 0) or the right (side 1)
static int32_t rimRow(int32_t y, int32_t sd) {
  const int32_t cx = scx >> 8;
  int32_t last = -1;
  if (sd == 0) {
    for (int32_t x = cx; x >= 0; x--)
      if (solid(y * W + x)) last = x;
  } else {
    for (int32_t x = cx; x < W; x++)
      if (solid(y * W + x)) last = x;
  }
  RIM[0] = last;
  return last;
}

// the centre and spread of the stone left, and its mean thickness and cortex
static void survey() {
  int32_t n = 0, sx = 0, sy = 0, sT = 0, cort = 0, y0 = H, y1 = 0;
  for (int i = 0; i < N; i++) {
    const int32_t t = g->front[i] - g->back[i];
    if (t <= TMIN) continue;
    n++;
    const int32_t y = i / W;
    sx += i - y * W;
    sy += y;
    sT += t;
    if (g->front[i] > g->fcor[i]) cort++;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  sn = n;
  if (n == 0) return;
  mx = (sx << 8) / n;
  my = (sy << 8) / n;
  mT = sT / n;
  cf = (cort * 256) / n;
  sy0 = y0;
  sy1 = y1;
}

// ---------------------------------------------------------------- one flake

static int32_t flake(int32_t px, int32_t py, int32_t dx, int32_t dy, int32_t L, int32_t w, int32_t D, int32_t C, int32_t term,
                     int32_t ra, int32_t bu, int32_t cr, int32_t rph, int32_t fo) {
  int16_t* F = g->front;
  int16_t* B = g->back;
  const int32_t ex = -dy, ey = dx;
  // the face along the line of the flake, every half LED
  int32_t nk = (L >> 7) + 2;
  if (nk > 256) nk = 256;
  int32_t lastF = 0, have = 0;
  for (int32_t k = 0; k <= nk; k++) {
    const int32_t x = (px + ((dx * (k << 7)) >> 14)) >> 8;
    const int32_t y = (py + ((dy * (k << 7)) >> 14)) >> 8;
    int32_t f = lastF;
    if (x >= 0 && x < W && y >= 0 && y < H) {
      const int i = y * W + x;
      if (F[i] - B[i] > TMIN) {
        f = F[i];
        if (!have) {
          have = 1;
          for (int32_t j = 0; j < k; j++) CL[j] = f;
        }
      }
    }
    lastF = f;
    CL[k] = f;
  }
  for (int32_t k = 0; k <= nk; k++) {
    const int32_t a = k > 1 ? k - 2 : 0, b = k + 2 > nk ? nk : k + 2;
    int32_t t = 0;
    for (int32_t j = a; j <= b; j++) t += CL[j];
    CL2[k] = t / (b - a + 1);
  }
  const int32_t Fa = CL2[3 > nk ? nk : 3];
  const int32_t Fb = CL2[nk - 1 > 0 ? nk - 1 : 0] - 24;
  const int32_t R = (L > w ? L : w) + 768;
  int32_t x0 = (px - R) >> 8, x1 = (px + R) >> 8, y0 = (py - R) >> 8, y1 = (py + R) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  dirty(y0, y1);
  frc = 44;
  const int32_t invL = (64 << 16) / L;
  const int32_t pb = term * 65;
  const int32_t wc = (w * 110) >> 8;
  int32_t n = 0, nc = 0, sx = 0, sy = 0;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t ry = (y << 8) + 128 - py;
    for (int32_t x = x0; x <= x1; x++) {
      const int i = y * W + x;
      if (F[i] - B[i] <= TMIN) continue;
      const int32_t rx = (x << 8) + 128 - px;
      const int32_t u = (rx * dx + ry * dy) >> 14;
      const int32_t v = (rx * ex + ry * ey) >> 14;
      const int32_t dd = u * u + v * v;
      // the platform goes with the flake: a strip of the edge as wide as the flake
      if ((u < cr && (v < 0 ? -v : v) < wc) || dd < ((cr * cr) >> 1)) {
        if (F[i] > g->fcor[i] || B[i] < g->bcor[i]) nc++;
        F[i] = 0;
        B[i] = 0;
        g->flash[i] = 255;
        n++;
        sx += x;
        sy += y;
        continue;
      }
      if (u < 0 || u >= L) continue;
      const int32_t t = (u * invL) >> 16;
      const int32_t ww = (w * WID[t]) >> 8;
      const int32_t av = v < 0 ? -v : v;
      if (av >= ww) continue;
      const int32_t dist = isqrt(dd);
      const int32_t ch = Fa + (((Fb - Fa) * t) >> 6);
      int32_t k = u >> 7;
      if (k > nk) k = nk;
      int32_t S = ch + (((CL2[k] - ch) * fo) >> 8) - ((D * PROF[pb + t]) >> 8);
      const int32_t vv = (av << 8) / ww;
      S += (C * ((vv * vv) >> 8)) >> 8;
      const int32_t dl0 = dist >> 8;
      S -= (ra * (((int32_t)SIN[(((dist * 4) / 3) + rph) & 1023] * ENV[dl0 > 127 ? 127 : dl0]) >> 14)) >> 8;
      const int32_t dq = dist >> 6;
      S -= (bu * BUL[dq > 63 ? 63 : dq]) >> 8;
      // keep a skin of stone under a flake away from the rim
      if (u > 768 && S < B[i] + 48) S = B[i] + 48;
      if (F[i] > S) {
        if (F[i] > g->fcor[i]) nc++;
        F[i] = (int16_t)S;
        g->flash[i] = 255;
        n++;
        sx += x;
        sy += y;
        if (F[i] - B[i] <= TMIN) {
          F[i] = 0;
          B[i] = 0;
        }
      }
    }
  }
  // spurs of stone left standing between scars break off with it
  for (int pass = 0; pass < 2; pass++) {
    for (int32_t y = y0 > 0 ? y0 : 1; y <= (y1 < H - 2 ? y1 : H - 2); y++) {
      for (int32_t x = x0 > 0 ? x0 : 1; x <= (x1 < W - 2 ? x1 : W - 2); x++) {
        const int i = y * W + x;
        if (F[i] - B[i] <= TMIN) continue;
        int32_t c = 0;
        if (F[i - 1] - B[i - 1] > TMIN) c++;
        if (F[i + 1] - B[i + 1] > TMIN) c++;
        if (F[i - W] - B[i - W] > TMIN) c++;
        if (F[i + W] - B[i + W] > TMIN) c++;
        if (c <= 1) {
          F[i] = 0;
          B[i] = 0;
          n++;
        }
      }
    }
  }
  fn = n;
  fnc = nc;
  if (n > 0) {
    fsx = (sx << 8) / n;
    fsy = (sy << 8) / n;
  }
  return n;
}

// how far the stone runs from (px, py) along (dx, dy), Q8 LED
static int32_t across(int32_t px, int32_t py, int32_t dx, int32_t dy) {
  int32_t last = 0, inside = 0;
  for (int32_t r = 0; r < (130 << 8); r += 128) {
    const int32_t x = (px + ((dx * r) >> 14)) >> 8;
    const int32_t y = (py + ((dy * r) >> 14)) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) break;
    if (solid(y * W + x)) {
      last = r;
      inside = 1;
    } else if (inside && r - last > 512)
      break;
  }
  return last;
}

// turn the piece over: the back becomes the front, mirrored left to right
static void turnOver() {
  dirty(0, H - 1);
  const int32_t b0 = bx0;
  bx0 = W - 1 - bx1;
  bx1 = W - 1 - b0;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < 32; x++) {
      const int i = y * W + x, j = y * W + 63 - x;
      const int16_t f1 = g->front[i], b1 = g->back[i], c1 = g->fcor[i], d1 = g->bcor[i];
      g->front[i] = (int16_t)-g->back[j];
      g->back[i] = (int16_t)-g->front[j];
      g->fcor[i] = (int16_t)-g->bcor[j];
      g->bcor[i] = (int16_t)-g->fcor[j];
      g->front[j] = (int16_t)-b1;
      g->back[j] = (int16_t)-f1;
      g->fcor[j] = (int16_t)-d1;
      g->bcor[j] = (int16_t)-c1;
      int8_t tb = g->band[i];
      g->band[i] = g->band[j];
      g->band[j] = tb;
      uint8_t t = g->nz[i];
      g->nz[i] = g->nz[j];
      g->nz[j] = t;
      t = g->flash[i];
      g->flash[i] = g->flash[j];
      g->flash[j] = t;
      t = g->brz[i];
      g->brz[i] = g->brz[j];
      g->brz[j] = t;
      t = g->incl[i];
      g->incl[i] = g->incl[j];
      g->incl[j] = t;
    }
  }
  scx = (64 << 8) - scx;
  mx = (64 << 8) - mx;
  ang = (32768 - ang) & 65535;
  flips++;
}

// ---------------------------------------------------------------- planning a blow

// the piece's own target outline, an almond, a leaf or an oval, along angle a, Q8 LED
static int32_t target(int32_t a) {
  const int32_t c = cosA(a), s = sinA(a);
  int32_t rx = srx, ry = sry;
  const int32_t m = mth;
  if (m == 1) {
    rx = (rx * 220) >> 8;
    ry = (ry * 236) >> 8;
    if (s < 0) rx = (rx * (256 + (s >> 7))) >> 8;
  } else if (m == 2) {
    rx = (rx * 228) >> 8;
    ry = (ry * 214) >> 8;
  } else if (m == 4) {
    rx = (rx * 176) >> 8;
    ry = (ry * 236) >> 8;
    rx = (rx * (256 - ((s < 0 ? -s : s) >> 7))) >> 8;
  } else {
    rx = (rx * 236) >> 8;
    ry = (ry * 236) >> 8;
  }
  const int32_t cx = c >> 6, sy = s >> 6;
  const int32_t den = ((cx * cx) >> 8) * (((ry >> 4) * (ry >> 4)) >> 8) + ((sy * sy) >> 8) * (((rx >> 4) * (rx >> 4)) >> 8);
  if (den <= 0) return rx;
  const int32_t num = ((rx >> 4) * (ry >> 4)) >> 4;
  return ((num * 16) / isqrt(den << 8)) * 16;
}

// the knobs' hand on a flake: Q8 factors
static void hammerScale() {
  const int32_t h = hb;
  kL = 256 + ((h * 120) >> 8);
  kW = 256 - ((h * 60) >> 8);
  kD = 256 - ((h * 120) >> 8);
  kR = 256 - ((h * 150) >> 8);
  kB = 256 - ((h * 200) >> 8);
  kC = 256 - ((h * 80) >> 8);
}

static int32_t termFor() {
  const int32_t f = fl + 256;
  const int32_t r = rn(1024);
  const int32_t hinge = 30 + ((f * 260) >> 9);
  const int32_t step = (f * 90) >> 9;
  const int32_t plunge = hb > 0 ? (hb * 24) >> 8 : 0;
  if (r < step) return 2;
  if (r < step + hinge) return 1;
  if (r < step + hinge + plunge) return 3;
  return 0;
}

static int32_t finishT() { return 420 - (((th + 256) * 230) >> 9); }

// of n angles round the piece, the one where the stone stands furthest past the outline it is meant to have
static int32_t pickExcess(int32_t n) {
  int32_t best = -1000000, ba = ang;
  for (int32_t k = 0; k < n; k++) {
    const int32_t a = (ang + k * (65536 / n) + rn(3000)) & 65535;
    const int32_t r = rimAt(a);
    if (r < 0) continue;
    const int32_t e = r - target(a) + rn(400);
    if (e > best) {
      best = e;
      ba = a;
    }
  }
  ang = (ba + 2000) & 65535;
  return ba;
}

// Pick the next blow. Sets pp: 1 a blow, 2 turn over first, 3 done.
static void plan() {
  hammerScale();
  survey();
  if (sn < (area0 >> 3) || sn < 120) {
    pp = 3;
    return;
  }
  const int32_t m = mth;
  int32_t a = 0, bk = 0;
  int32_t face = 0, useRow = -1;
  const int32_t done = finishT();
  if (pm != m) {
    pm = m;
    stage = 0;
    sc = 0;
    run = -1;
    cyc = 0;
  }
  if (m == 0) {
    if (sc >= 7 + ((th * 3) >> 8)) {
      pp = 3;
      return;
    }
    if (run <= 0) {
      if (run == 0) face = 1;
      run = 1 + rn(2);
    }
    a = 16384 - 9000 + ((sc * 3300) % 18000) + rn(1200);
    bk = 0;
  } else if (m == 1) {
    if (stage == 0 && (cf < 60 || sc > 11)) {
      stage = 1;
      sc = 0;
    }
    if (stage == 1 && (mT < done || sc > 15)) {
      stage = 2;
      sc = 0;
      run = 0;
    }
    if (stage == 2 && sc >= 12) {
      pp = 3;
      return;
    }
    if (run <= 0) {
      if (run == 0) face = 1;
      run = stage == 2 ? 6 : 2 + rn(3);
    }
    if (stage == 0) {
      ang = (ang + 6000 + rn(3000)) & 65535;
      a = ang;
      bk = 1;
    } else if (stage == 1) {
      a = pickExcess(6);
      bk = 2;
    } else {
      ang = (ang + 6000 + rn(900)) & 65535;
      a = ang;
      bk = 3;
    }
  } else if (m == 2) {
    if (run < 0) run = 6 + rn(3);
    if (stage == 0 && run == 0) {
      stage = 1;
      run = 2 + rn(2);
    } else if (stage == 1 && run == 0) {
      stage = 2;
      run = 1;
    }
    if (stage == 3) {
      cyc++;
      if (cyc >= 1 + ((th + 256) >> 8)) {
        pp = 3;
        return;
      }
      stage = 0;
      run = 4 + rn(2);
    }
    if (stage == 0) {
      ang = (ang + 7282 + rn(2000)) & 65535;
      a = ang;
      bk = 4;
    } else if (stage == 1) {
      a = 16384 + rn(9000) - 4500;
      bk = 3;
    } else {
      a = 16384 + rn(1600) - 800;
      bk = 5;
      stage = 3;
      run = 1;
    }
  } else if (m == 3) {
    if (stage == 0 && sc >= 4) {
      stage = 1;
      sc = 0;
      xb = 0;
      run = 8;
    }
    if (stage == 1 && sc >= 16) {
      pp = 3;
      return;
    }
    if (stage == 0) {
      if (run < 0) run = 6;
      a = ((sc & 1) ? 0 : 32768) + (((sc >> 1) * 5000) - 5000) * ((sc & 1) ? 1 : -1);
      bk = 6;
    } else {
      if (run <= 0) {
        face = 1;
        run = 7 + rn(3);
        xb = 0;
      }
      useRow = 1;
      bk = 7;
    }
  } else {
    if (stage == 0 && (cf < 60 || sc > 10)) {
      stage = 1;
      sc = 0;
    }
    if (stage == 1 && (mT < done + 90 || sc > 12)) {
      stage = 2;
      sc = 0;
      rowp = 0;
      side = 0;
      run = 99;
    }
    if (stage < 2) {
      if (run <= 0) {
        if (run == 0) face = 1;
        run = 2 + rn(2);
      }
      if (stage == 0) {
        ang = (ang + 6000 + rn(3000)) & 65535;
        a = ang;
        bk = 1;
      } else {
        a = pickExcess(5);
        bk = 2;
      }
    } else {
      if (side >= 4) {
        pp = 3;
        return;
      }
      if (side == 2 && rowp == 0 && !pflip) {
        pp = 2;
        pflip = 1;
        return;
      }
      useRow = 2;
      bk = 8;
    }
  }
  pflip = 0;
  if (face) {
    pp = 2;
    return;
  }
  run--;
  sc++;
  const int32_t* P = BLOW[bk];
  int32_t px = 0, py = 0, dx = 0, dy = 0, L = 0, w = 0;
  prs = 0;
  if (useRow == 1) {
    int32_t x = (mx >> 8) - 11 + ((xb * 26) >> 3) + rn(2);
    xb++;
    if (x < 1) x = 1;
    if (x > W - 2) x = W - 2;
    int32_t yt = -1;
    for (int32_t y = 0; y < H; y++)
      if (solid(y * W + x)) {
        yt = y;
        break;
      }
    if (yt < 0) {
      run = 0;
      pp = 0;
      return;
    }
    px = (x << 8) + 128;
    py = (yt << 8);
    const int32_t tilt = ((x << 8) - mx) >> 6;
    dx = -tilt * 8;
    dy = 16384;
    const int32_t nn = isqrt(dx * dx + dy * dy);
    dx = (dx << 14) / nn;
    dy = (dy << 14) / nn;
    L = (across(px, py, dx, dy) * P[0]) >> 8;
    w = 640 + rn(160);
  } else if (useRow == 2) {
    const int32_t span = sy1 - sy0;
    const int32_t y = sy0 + 4 + rowp * 3;
    if (y > sy1 - 4) {
      side++;
      rowp = 0;
      pp = 0;
      return;
    }
    rowp++;
    const int32_t sd = side & 1;
    const int32_t xr = rimRow(y, sd);
    if (xr < 0 || span < 10) {
      pp = 0;
      return;
    }
    px = (xr << 8) + 128 + (sd ? 128 : -128);
    py = (y << 8) + 128;
    const int32_t lean = (-hb * 18) >> 8;
    dx = sd ? -16384 : 16384;
    dy = (-lean - 4) << 8;
    const int32_t nn = isqrt(dx * dx + dy * dy);
    dx = (dx << 14) / nn;
    dy = (dy << 14) / nn;
    const int32_t half = (xr << 8) + 128 - mx;
    L = (half < 0 ? -half : half) + 300;
    w = 300 + ((hb + 256) >> 3);
    prs = 1;
  } else {
    const int32_t r = rimAt(a);
    if (r < 1024) {
      pp = 0;
      run = 0;
      return;
    }
    px = RIM[0];
    py = RIM[1];
    const int32_t b = (a + 32768 + rn(2400) - 1200) & 65535;
    dx = cosA(b);
    dy = sinA(b);
    const int32_t ac = across(px, py, dx, dy);
    L = P[0] ? (ac * P[0]) >> 8 : (P[1] << 8) - rn(400);
    if (L > (P[1] << 8)) L = P[1] << 8;
    w = (L * P[2]) >> 8;
    if (bk == 3 && w > 700) w = 700;
  }
  int32_t D = P[3], C = P[4], ra = P[5], bu = P[6], cr = P[7];
  L = (L * kL) >> 8;
  w = (w * kW) >> 8;
  D = (D * kD) >> 8;
  D = (D * (256 + ((th * 90) >> 8))) >> 8;
  C = (C * kC) >> 8;
  ra = (ra * kR) >> 8;
  bu = (bu * kB) >> 8;
  if (!prs) cr = (cr * (256 - (hb >> 2))) >> 8;
  if (L < 512) L = 512;
  if (w < 160) w = 160;
  pp = 1;
  ppx = px;
  ppy = py;
  pdx = dx;
  pdy = dy;
  pL = L;
  pW = w;
  pD = D;
  pC = C;
  if (prs) pt = (fl > 128 && rn(8) == 0) ? 1 : 0;
  else pt = termFor();
  pra = ra;
  pbu = bu;
  pcr = cr;
  pfo = P[8];
  prph = rn(1024);
}

// ---------------------------------------------------------------- the blow lands

static void addFlake(int32_t x, int32_t y, int32_t vx, int32_t vy, int32_t rd, int32_t cl) {
  if (nf >= MAXF) return;
  const int k = nf++;
  fx[k] = x;
  fy[k] = y;
  fvx[k] = vx;
  fvy[k] = vy;
  frd[k] = rd;
  fcl[k] = cl;
  fsp[k] = rn(1024);
  fsv[k] = 30 + rn(70);
  fan[k] = rn(1024);
  fav[k] = rn(41) - 20;
}

static void addDust(int32_t x, int32_t y, int32_t n) {
  for (int32_t k = 0; k < n && nd < MAXD; k++) {
    const int j = nd++;
    const int32_t ax = rn(512);
    dxs[j] = x + ax - 256;
    const int32_t ay = rn(512);
    dys[j] = y + ay - 256;
    dvx[j] = rn(48) - 24;
    dl[j] = 50 + rn(50);
  }
}

// a hard hammer leaves white rings of crushed stone round the point it hit
static void bruise() {
  const int32_t k = 128 - hb;
  const int32_t r0 = pcr, r1 = pcr + 300 + (k << 1);
  const int32_t cx = ppx >> 8, cy = ppy >> 8, R = (r1 >> 8) + 1;
  for (int32_t j = -R; j <= R; j++) {
    for (int32_t q = -R; q <= R; q++) {
      const int32_t x = cx + q, y = cy + j;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int i = y * W + x;
      if (!solid(i)) continue;
      const int32_t dx = (x << 8) + 128 - ppx, dy = (y << 8) + 128 - ppy;
      const int32_t d = isqrt(dx * dx + dy * dy);
      if (d < r0 || d > r1) continue;
      const int32_t h = (int32_t)(hash((uint32_t)i, (uint32_t)cnt) & 511);
      if (h > k) continue;
      const int32_t v = g->brz[i] + 70 + (h & 63);
      g->brz[i] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

static void snap() {
  const int32_t span = sy1 - sy0;
  if (span < 24) return;
  const int32_t yb = sy0 + ((span * (90 + rn(76))) >> 8);
  const int32_t sl = rn(120) - 60;
  const bool top = yb - sy0 < sy1 - yb;
  dirty(0, H - 1);
  frc = 44;
  int32_t n = 0;
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int i = y * W + x;
      if (!solid(i)) continue;
      const int32_t yl = yb + (((x - (mx >> 8)) * sl) >> 8);
      if (top ? y < yl : y > yl) {
        if ((n & 31) == 0) {
          const int32_t vx = rn(160) - 80;
          int32_t vy = 20;
          if (top) vy = -60 - rn(80);
          const int32_t rd = 600 + rn(800);
          addFlake((x << 8) + 128, (y << 8) + 128, vx, vy, rd, kind + 1);
        }
        g->front[i] = 0;
        g->back[i] = 0;
        n++;
      } else if (y == yl || y == yl + (top ? 0 : -1))
        g->flash[i] = 255;
    }
  }
  crack = 8;
  cy0 = yb;
  csl = sl;
  survey();
  if (sn < (area0 >> 1)) {
    retire();
    return;
  }
  // the hand brings what is left back to the middle
  oyT = (60 << 8) - my;
  oxT = (32 << 8) - mx;
}

static void strike(bool quiet) {
  const int32_t n = flake(ppx, ppy, pdx, pdy, pL, pW, pD, pC, pt, pra, pbu, pcr, prph, pfo);
  cnt++;
  if (hb < 128 && !prs) bruise();
  if (quiet) return;
  hit = 4;
  hx = ppx;
  hy = ppy;
  if (n > 0) {
    int32_t rd = (isqrt(n << 16) * 115) >> 8;
    if (rd > 2300) rd = 2300;
    if (rd < 200) rd = 200;
    const int32_t cl = fnc * 2 > n ? 6 : kind + 1;
    const int32_t sp = prs ? 40 : 60 + rn(80);
    const int32_t vx = ((pdx * sp) >> 14) + rn(64) - 32;
    const int32_t vy = ((pdy * sp) >> 14) - 20 - rn(40);
    addFlake(fsx, fsy, vx, vy, rd, cl);
    if (fnc > 0 || hb < -64) addDust(ppx, ppy, 2 + (fnc > 4 ? 3 : 0));
  }
  // end shock: the piece snaps across
  if (!prs && mode == 1) {
    const int32_t thin = th > 0 ? th : 0;
    const int32_t flw = fl > 0 ? fl : 0;
    int32_t p = 3 + ((flw * 16) >> 8) + (mT < 300 ? (thin * 14) >> 8 : 0);
    if (fl < -128) p = 0;
    if (rn(1000) < p) snap();
  }
}

// ---------------------------------------------------------------- the light

static void light() {
  // the hand tilts the piece a little all the time, each piece is turned to the light its own
  // way, and the light swings from left to right and back over four and a half minutes
  int32_t lx0 = lxb + ((SIN[(T * 3) & 1023] * 40) >> 14) + ((SIN[(T * 7 + 300) & 1023] * 18) >> 14) +
                ((SIN[((T >> 3) + 600) & 1023] * 120) >> 14);
  int32_t ly0 = lyb + ((SIN[(T * 2 + 600) & 1023] * 30) >> 14) + ((SIN[(T * 5 + 100) & 1023] * 14) >> 14) +
                ((SIN[(((T * 5) >> 6) + 300) & 1023] * 50) >> 14);
  // a finished piece is turned in the light, so the glint runs across its scars
  if (mode == 2) lx0 += (((96 - rest) * 320) >> 7) - 120;
  lx0 = lx0 < -180 ? -180 : lx0 > 180 ? 180 : lx0;
  ly0 = ly0 < -180 ? -180 : ly0 > 40 ? 40 : ly0;
  int32_t lz0 = 65536 - lx0 * lx0 - ly0 * ly0;
  lz0 = isqrt(lz0 < 0 ? 0 : lz0);
  lx = lx0;
  ly = ly0;
  lz = lz0;
  // the half vector between the light and the eye
  int32_t qx = lx0, qy = ly0, qz = lz0 + 256;
  const int32_t hn = isqrt(qx * qx + qy * qy + qz * qz);
  qx = (qx * 256) / hn;
  qy = (qy * 256) / hn;
  qz = (qz * 256) / hn;
  for (int32_t j = 0; j < 32; j++) {
    const int32_t sy = j - 16;
    for (int32_t k = 0; k < 32; k++) {
      const int32_t sx = k - 16;
      const int32_t nl = NL[j * 32 + k];
      int32_t d = (-sx * lx0 - sy * ly0 + 8 * lz0) / nl;
      if (d < 0) d = 0;
      if (d > 255) d = 255;
      int32_t h = (-sx * qx - sy * qy + 8 * qz) / nl;
      if (h < 0) h = 0;
      if (h > 256) h = 256;
      h = H32[h];
      LD[j * 32 + k] = (uint8_t)d;
      LS[j * 32 + k] = (uint8_t)(h > 255 ? 255 : h);
    }
  }
}

// ---------------------------------------------------------------- the clock

static void restPoint() {
  const int32_t far = prs ? 1300 : 2600;
  tx0 = ppx - ((pdx * (far >> 4)) >> 10);
  ty0 = ppy - ((pdy * (far >> 4)) >> 10);
}

static void toolTo(int32_t x, int32_t y, int32_t k) {
  tx += ((x - tx) * k) >> 8;
  ty += ((y - ty) * k) >> 8;
}

static void turning() {
  flip++;
  if (flip == (FLIPN >> 1) + 1) {
    turnOver();
    oxT = -oxT;
    ox = -ox;
  }
  if (flip > FLIPN) flip = 0;
}

// The piece is done: lifted ten LEDs and brought to the middle, but kept on the panel once it is
// held near the eye and a quarter bigger.
static void lift() {
  const int32_t cur = (my >> 8) + (oy >> 8) + (hold(1) >> 8);
  const int32_t zh = ((((sy1 - sy0) >> 1) + 1) * 320) >> 8;
  int32_t c = cur - 10;
  if (c < 2 + zh) c = 2 + zh;
  if (c > 99 - zh) c = 99 - zh;
  if (2 + zh > 99 - zh) c = 50;
  oyT += (c - cur) * 256;
  oxT -= hx0;
}

static void work() {
  if (flip) {
    turning();
    toolTo(tx0, ty0 + (2 << 8), 30);
    return;
  }
  // ph: 0 plan, 1 to the rest point, 2 abrade, 3 swing, 4 recoil, 5 wait
  if (ph == 0) {
    plan();
    if (pp == 3) {
      mode = 2;
      rest = 96;
      lift();
      return;
    }
    if (pp == 2) {
      flip = 1;
      ns = 0;
      return;
    }
    if (pp == 0) {
      gap = 2;
      ph = 5;
      return;
    }
    restPoint();
    ph = 1;
    pt0 = prs ? 4 : 7;
    abr = 0;
    if (!prs && ns == 0 && rn(3) == 0) abr = 12;
  }
  if (ph == 1) {
    toolTo(tx0, ty0, 70);
    if (--pt0 <= 0) {
      ph = abr ? 2 : 3;
      pt0 = prs ? 6 : 4;
    }
  } else if (ph == 2) {
    // a few rubs along the rim to strengthen the platform
    const int32_t k = abr;
    const int32_t nearv = 900;
    const int32_t wob = (k & 2) ? 380 : -380;
    const int32_t x = ppx - ((pdx * nearv) >> 14) + ((-pdy * wob) >> 14);
    const int32_t y = ppy - ((pdy * nearv) >> 14) + ((pdx * wob) >> 14);
    toolTo(x, y, 150);
    if ((k & 3) == 0) addDust(ppx, ppy, 1);
    if (--abr <= 0) {
      ph = 3;
      pt0 = 4;
    }
  } else if (ph == 3) {
    // the swing: in to the platform, faster as it goes
    const int32_t reach = prs ? 120 : 220;
    const int32_t cx = ppx - ((pdx * reach) >> 14);
    const int32_t cy = ppy - ((pdy * reach) >> 14);
    toolTo(cx, cy, prs ? 90 : 120 + (4 - pt0) * 30);
    if (--pt0 <= 0) {
      tx = cx;
      ty = cy;
      strike(false);
      ns++;
      ph = 4;
      pt0 = prs ? 3 : 5;
    }
  } else if (ph == 4) {
    toolTo(tx0, ty0, 60);
    if (--pt0 <= 0) {
      ph = 5;
      if (prs)
        gap = 3 + rn(3);
      else if (ns >= 2 + rn(4)) {
        gap = 16 + rn(20);
        ns = 0;
      } else
        gap = 4 + rn(8);
    }
  } else if (ph == 5) {
    if (--gap <= 0) ph = 0;
  }
}

// a flake comes to rest on the pile, lying nearly flat on whatever is under it
static void land(int32_t xq, int32_t rd, int32_t cl, int32_t face, int32_t an) {
  if (sweep) return;
  if (npl >= MAXP) {
    sweep = 1;
    return;
  }
  int32_t a = (rd * 3) >> 2;
  if (a > 1400) a = 1400;
  if (a < 220) a = 220;
  const int32_t b = (a * 100) >> 8;
  int32_t d = an & 511;
  if (d >= 256) d -= 512;
  d = (d * 50) >> 8;
  const int32_t x = xq >> 8, ra = (a >> 8) + 1;
  int32_t top = 0;
  for (int32_t c = x - ra; c <= x + ra; c++)
    if (c >= 0 && c < W && PH[c] > top) top = PH[c];
  const int k = npl++;
  plx[k] = xq;
  ply[k] = (H << 8) - top - b + 40;
  pla[k] = a;
  plb[k] = b;
  pln[k] = d & 1023;
  plc[k] = cl;
  plf[k] = face;
  plg[k] = rn(256);
  for (int32_t c = x - ra; c <= x + ra; c++) {
    if (c < 0 || c >= W) continue;
    const int32_t q = c < x ? x - c : c - x;
    const int32_t h = top + ((b * (400 - ((q * 256) / ra))) >> 8);
    if (h > PH[c]) PH[c] = h;
  }
  // settle: no step steeper than a LED and a half
  for (int pass = 0; pass < 2; pass++) {
    for (int c = 0; c < W - 1; c++) {
      const int32_t e = PH[c] - PH[c + 1];
      if (e > 400) {
        PH[c] -= 100;
        PH[c + 1] += 100;
      } else if (e < -400) {
        PH[c] += 100;
        PH[c + 1] -= 100;
      }
    }
  }
  int32_t mxh = 0;
  for (int c = 0; c < W; c++)
    if (PH[c] > mxh) mxh = PH[c];
  if (mxh > (15 << 8)) sweep = 1;
}

static void flakesStep() {
  int k = 0;
  while (k < nf) {
    fx[k] += fvx[k];
    fy[k] += fvy[k];
    fvy[k] += 18;
    fsp[k] = (fsp[k] + fsv[k]) & 1023;
    fan[k] = (fan[k] + fav[k]) & 1023;
    const int32_t x = fx[k] >> 8, y = fy[k] >> 8;
    bool gone = x < -4 || x > W + 3 || y > H + 4;
    if (!gone && x >= 0 && x < W && y >= H - 1 - (PH[x] >> 8) && fvy[k] > 0) {
      land(fx[k], frd[k], fcl[k], SIN[(fsp[k] + 256) & 1023] >= 0 ? 0 : 1, fan[k]);
      gone = true;
    }
    if (gone) {
      const int j = --nf;
      fx[k] = fx[j];
      fy[k] = fy[j];
      fvx[k] = fvx[j];
      fvy[k] = fvy[j];
      frd[k] = frd[j];
      fsp[k] = fsp[j];
      fsv[k] = fsv[j];
      fcl[k] = fcl[j];
      fan[k] = fan[j];
      fav[k] = fav[j];
    } else
      k++;
  }
}

static void dustStep() {
  int k = 0;
  while (k < nd) {
    dxs[k] += dvx[k];
    dys[k] += 10;
    dvx[k] = (dvx[k] * 230) >> 8;
    if (--dl[k] <= 0) {
      const int j = --nd;
      dxs[k] = dxs[j];
      dys[k] = dys[j];
      dvx[k] = dvx[j];
      dl[k] = dl[j];
    } else
      k++;
  }
}

static void pileStep() {
  if (!sweep) return;
  // a hand brushes the pile off to the left
  sweep += 1 + (sweep >> 3);
  if (sweep > 80) {
    sweep = 0;
    npl = 0;
    for (int c = 0; c < W; c++) PH[c] = 0;
  }
}

// a / b rounded down, for b > 0
static inline int32_t fdiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -(((-a) + b - 1) / b); }

// where the holding hand has wandered to, Q8 LED: each piece is held a little differently, and
// the hand drifts seven LEDs either way over 33 s, eight up and down over 50 s
static inline int32_t hold(int axis) {
  if (axis == 0) return hx0 + ((SIN[((T * 33) >> 5) & 1023] * 7) >> 6);
  return hy0 + ((SIN[((T * 11) >> 4) & 1023] * 8) >> 6);
}

// the colour of the stone at LED i, lit, into SR, SG, SB; scl squeezes the slope across while it turns
static int32_t SR = 0, SG = 0, SB = 0, SGL = 0, SMO = 0;
// the slopes of the rows that changed, and the rows either side of them
static void slopes() {
  if (ld1 < ld0) return;
  const int16_t* F = g->front;
  const int16_t* B = g->back;
  const int32_t a = ld0 - 1 < 1 ? 1 : ld0 - 1, b = ld1 + 1 > H - 2 ? H - 2 : ld1 + 1;
  for (int32_t y = a; y <= b; y++) {
    for (int32_t x = 1; x < W - 1; x++) {
      const int i = y * W + x;
      int32_t gx = (F[i + 1] - F[i - 1]) >> 4;
      int32_t gy = (F[i + W] - F[i - W]) >> 4;
      // the rim falls away steeply
      if (F[i + 1] - B[i + 1] <= TMIN || F[i - 1] - B[i - 1] <= TMIN) gx = gx * 2;
      if (F[i + W] - B[i + W] <= TMIN || F[i - W] - B[i - W] <= TMIN) gy = gy * 2;
      g->gxs[i] = (int8_t)(gx < -128 ? -128 : gx > 127 ? 127 : gx);
      g->gys[i] = (int8_t)(gy < -128 ? -128 : gy > 127 ? 127 : gy);
    }
  }
  ld0 = H;
  ld1 = -1;
}
static void shadeSet() {
  slopes();
  const int32_t* K = KIND[kind];
  // coarse chert is dull, fine flint is glassy
  SGL = (K[12] * (fl < 0 ? 256 - fl : 256 - ((fl * 200) >> 8))) >> 8;
  SMO = fl > 0 ? fl : 0;
}
static inline void shade(int i, int32_t scl) {
  const int16_t* F = g->front;
  const int16_t* B = g->back;
  const int32_t* K = KIND[kind];
  const int32_t mott = SMO;
  const int32_t f = F[i];
  const int32_t Tk = f - B[i];
  int32_t gx = g->gxs[i], gy = g->gys[i];
  if (scl != 256) gx = (gx * 256) / scl;
  gx = gx < -16 ? -16 : gx > 15 ? 15 : gx;
  gy = gy < -16 ? -16 : gy > 15 ? 15 : gy;
  const int32_t li = (gy + 16) * 32 + gx + 16;
  const int32_t dif = LD[li];
  int32_t spe = LS[li];
  int32_t r, gg, b;
  const int32_t nz = g->nz[i];
  if (f > g->fcor[i]) {
    // cortex: chalky and rough, stained a little differently on every nodule
    const int32_t sp = 200 + ((((nz & 63) - 32) * (288 + fl)) >> 8);
    const int32_t lv = 70 + ((dif * 186) >> 8);
    int32_t c0 = K[9] + (((172 - K[9]) * ct) >> 8), c1 = K[10] + (((140 - K[10]) * ct) >> 8),
            c2 = K[11] + (((104 - K[11]) * ct) >> 8);
    const int32_t x = i & (W - 1), y = i >> 6;
    int32_t st = (((int32_t)SIN[(x * 37 + y * 21 + sp1) & 1023] + SIN[(y * 29 - x * 17 + sp2) & 1023]) >> 8) + sbi;
    st = st < 0 ? 0 : st > 80 ? 160 : st * 2;
    if (st) {
      const int32_t* P = STAIN[stk];
      c0 += ((P[0] - c0) * st) >> 8;
      c1 += ((P[1] - c1) * st) >> 8;
      c2 += ((P[2] - c2) * st) >> 8;
    }
    r = (c0 * lv * sp) >> 16;
    gg = (c1 * lv * sp) >> 16;
    b = (c2 * lv * sp) >> 16;
    spe = spe >> 3;
  } else {
    // flint: the band it was cut to, mottled where the stone is poor
    const int32_t depth = g->fcor[i] - f;
    const int32_t bi = ((depth >> 3) + g->band[i]) & 63;
    const int32_t bw = bi < 32 ? bi * 8 : (63 - bi) * 8;
    int32_t br = K[0] + (((K[3] - K[0]) * bw) >> 8);
    int32_t bg = K[1] + (((K[4] - K[1]) * bw) >> 8);
    int32_t bb = K[2] + (((K[5] - K[2]) * bw) >> 8);
    if (mott) {
      // a poor stone: pale and grainy, with pockets of chalk in it
      const int32_t c0 = 164 + (((196 - 164) * bw) >> 8), c1 = 156 + (((186 - 156) * bw) >> 8),
                    c2 = 140 + (((168 - 140) * bw) >> 8);
      br += ((c0 - br) * mott) >> 8;
      bg += ((c1 - bg) * mott) >> 8;
      bb += ((c2 - bb) * mott) >> 8;
      const int32_t m = ((nz >> 3) - 16) * mott;
      br += m >> 8;
      bg += m >> 8;
      bb += m >> 8;
      const int32_t inc = (g->incl[i] * mott) >> 8;
      if (inc) {
        br += ((K[9] - br) * inc) >> 8;
        bg += ((K[10] - bg) * inc) >> 8;
        bb += ((K[11] - bb) * inc) >> 8;
      }
    }
    const int32_t lv = 96 + ((dif * 160) >> 8);
    r = (br * lv) >> 8;
    gg = (bg * lv) >> 8;
    b = (bb * lv) >> 8;
    spe = (spe * SGL) >> 9;
    // a wide glint on a whole facet is dimmer than a sharp one on a ridge
    if (spe > 72) spe = 72 + ((spe - 72) >> 2);
    // the light from behind where the stone is thin
    const int32_t ti = Tk >> 4;
    int32_t tr = TRT[ti > 63 ? 63 : ti];
    if (fl < 0)
      tr = (tr * (256 - fl)) >> 8;
    else
      tr = (tr * (256 - (fl >> 1))) >> 8;
    r += (K[6] * tr) >> 8;
    gg += (K[7] * tr) >> 8;
    b += (K[8] * tr) >> 8;
  }
  const int32_t bz = g->brz[i];
  if (bz) {
    r += (bz * 150) >> 8;
    gg += (bz * 146) >> 8;
    b += (bz * 136) >> 8;
  }
  r += spe;
  gg += (spe * 250) >> 8;
  b += (spe * 236) >> 8;
  const int32_t fr = g->flash[i];
  if (fr) {
    r += fr >> 1;
    gg += fr >> 1;
    b += (fr * 115) >> 8;
  }
  if (scl != 256) {
    r = (r * (100 + (scl >> 1))) >> 8;
    gg = (gg * (100 + (scl >> 1))) >> 8;
    b = (b * (100 + (scl >> 1))) >> 8;
  }
  SR = r;
  SG = gg;
  SB = b;
}

// The finished piece a third the size, for the row along the bottom: each LED of the picture is
// the mean of three by three LEDs of the stone, and how many of them were stone.
static void bake(int slot) {
  shadeSet();
  const int32_t cx = mx >> 8, cy = my >> 8;
  uint8_t* TH = g->thumb + slot * TN;
  for (int32_t v = 0; v < THH; v++) {
    for (int32_t u = 0; u < TW; u++) {
      int32_t r = 0, gg = 0, b = 0, n = 0;
      for (int32_t j = 0; j < 3; j++) {
        for (int32_t k = 0; k < 3; k++) {
          const int32_t y = cy + (v - 14) * 3 + j - 1, x = cx + (u - 7) * 3 + k - 1;
          if (x < 1 || x > W - 2 || y < 1 || y > H - 2) continue;
          const int i = y * W + x;
          if (g->front[i] - g->back[i] <= TMIN) continue;
          shade(i, 256);
          r += SR;
          gg += SG;
          b += SB;
          n++;
        }
      }
      const int32_t q = (v * TW + u) * 4;
      r = r / 9;
      gg = gg / 9;
      b = b / 9;
      TH[q] = (uint8_t)(r > 255 ? 255 : r);
      TH[q + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      TH[q + 2] = (uint8_t)(b > 255 ? 255 : b);
      TH[q + 3] = (uint8_t)n;
    }
  }
}

// The piece is done: its picture is taken for the row along the bottom, and when the row is
// full the oldest goes off to the left and the others move along.
static void retire() {
  survey();
  bake(4);
  if (shN == 4) {
    for (int q = 0; q < 3 * TN; q++) g->thumb[q] = g->thumb[TN + q];
    shN = 3;
    shS = 16;
  }
  // its picture at full size, which shrinks down into the row
  uint8_t* SN = g->snap;
  for (int i = 0; i < N * 3; i++) SN[i] = 0;
  for (int y = 1; y < H - 1; y++) {
    for (int x = 1; x < W - 1; x++) {
      const int i = y * W + x;
      if (g->front[i] - g->back[i] <= TMIN) continue;
      shade(i, 256);
      SN[i * 3] = (uint8_t)(SR > 255 ? 255 : SR);
      SN[i * 3 + 1] = (uint8_t)(SG > 255 ? 255 : SG);
      SN[i * 3 + 2] = (uint8_t)(SB > 255 ? 255 : SB);
      if (!SN[i * 3]) SN[i * 3] = 1;
    }
  }
  smx = mx >> 8;
  smy = my >> 8;
  sox = smx + ((ox + hold(0)) >> 8);
  soy = smy + ((oy + hold(1)) >> 8);
  szm = zm;
  zm = 256;
  shk = 1;
  // and the next nodule comes in from the right
  makeNodule();
  ox = 72 << 8;
  oy = 0;
  oxT = 0;
  oyT = 0;
  mode = 0;
}
static void shelve() {
  const int dst = shN * TN;
  for (int q = 0; q < TN; q++) g->thumb[dst + q] = g->thumb[4 * TN + q];
  shN++;
}

static void step() {
  T++;
  light();
  // fresh scars fade, and are gone in 44 ticks
  if (frc > 0) frc--;
  if (frc > 0 && (T & 1) == 0) {
    uint8_t* FR = g->flash;
    for (int i = 0; i < N; i++)
      if (FR[i]) FR[i] = (uint8_t)((FR[i] * 200) >> 8);
  }
  if (hit > 0) hit--;
  if (crack > 0) crack--;
  // the piece slides back to the middle after a snap
  if (mode == 1 || mode == 2) {
    if (ox < oxT)
      ox += 32;
    else if (ox > oxT)
      ox -= 32;
    if (oy < oyT)
      oy += 32;
    else if (oy > oyT)
      oy -= 32;
    if ((ox - oxT < 0 ? oxT - ox : ox - oxT) < 32) ox = oxT;
    if ((oy - oyT < 0 ? oyT - oy : oy - oyT) < 32) oy = oyT;
  }
  if (mode == 0) {
    // a new nodule comes in from the right
    ox -= ((ox * 50) >> 8) + 40;
    if (ox <= 0) {
      ox = 0;
      mode = 1;
      ph = 0;
      gap = 10;
    }
    toolTo(70 << 8, 110 << 8, 40);
  } else if (mode == 1) {
    work();
  } else if (mode == 2) {
    // lifted up to the eye and turned in the light, then put away
    rest--;
    zm += (320 - zm) >> 3;
    toolTo(72 << 8, 118 << 8, 20);
    if (rest <= 0) retire();
  }
  // the last piece shrinks down into its place in the row
  if (shk > 0) {
    shk++;
    if (shk > 16) {
      shelve();
      shk = 0;
    }
  }
  if (shS > 0) shS -= 1;
  flakesStep();
  dustStep();
  pileStep();
}

// ---------------------------------------------------------------- start

static void first() {
  seed = rnd32();
  rs = seed | 1u;
  makeNodule();
  light();
  // the opening: the piece is already part worked, and a few flakes lie below
  const int32_t goal = (GOAL[mth] * (256 + ((th * 100) >> 8))) >> 8;
  int guard = 0;
  while (cnt < goal && guard < 200) {
    guard++;
    plan();
    if (pp == 3) break;
    if (pp == 2) {
      turnOver();
      continue;
    }
    if (pp == 0) continue;
    strike(true);
  }
  for (int i = 0; i < N; i++) g->flash[i] = 0;
  for (int k = 0; k < 16; k++) {
    const int32_t xq = (4 + rn(56)) << 8;
    const int32_t rd = 500 + rn(1100);
    const int32_t cl = k % 4 == 0 ? 6 : kind + 1;
    const int32_t face = rn(2);
    const int32_t an = rn(1024);
    land(xq, rd, cl, face, an);
  }
  sweep = 0;
  mode = 1;
  ph = 0;
  gap = 12;
  ns = 0;
  tx = 70 << 8;
  ty = 100 << 8;
  survey();
  ready = true;
}

void setup() {
  if (!g) g = (Big*)PFMem::alloc(sizeof(Big));
  if (!g) return;
  consts();
  // everything as a fresh start leaves it
  ready = false;
  rs = 1;
  seed = 1;
  T = acc = 0;
  hb = fl = th = 0;
  mth = 2;
  kind = ct = 0;
  scx = 32 << 8;
  scy = 52 << 8;
  srx = 20 << 8;
  sry = 40 << 8;
  area0 = 1;
  nod = 0;
  mode = cnt = stage = run = ang = xb = side = rowp = cyc = flips = ns = 0;
  pp = ppx = ppy = pdx = pdy = pL = pW = pD = pC = pt = pra = pbu = pcr = prs = pflip = pfo = prph = 0;
  kL = kW = kD = kR = kB = kC = 256;
  sc = sn = mx = my = mT = cf = sy0 = sy1 = fn = fnc = fsx = fsy = 0;
  pm = -1;
  ph = pt0 = tx = ty = tx0 = ty0 = gap = abr = 0;
  flip = ox = oy = oxT = oyT = rest = hx0 = hy0 = 0;
  lxb = -50;
  lyb = -140;
  sp1 = sp2 = sbi = stk = 0;
  shN = shS = shk = sox = soy = smx = smy = 0;
  szm = zm = 256;
  ld0 = 0;
  ld1 = H - 1;
  bx0 = by0 = frc = 0;
  bx1 = W - 1;
  by1 = H - 1;
  hit = hx = hy = crack = cy0 = csl = 0;
  lx = ly = 0;
  lz = 256;
  nf = nd = npl = sweep = 0;
  for (int c = 0; c < W; c++) PH[c] = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hammerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &methodK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &flawK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &thinK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!g) return;
  setKnobs();
  if (!ready) first();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK_US) {
    acc -= TICK_US;
    step();
  }
}

// ---------------------------------------------------------------- drawing

static inline void put(int32_t x, int32_t y, int32_t r, int32_t gg, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  int16_t* o = g->out + (y * W + x) * 3;
  o[0] = (int16_t)(o[0] + r);
  o[1] = (int16_t)(o[1] + gg);
  o[2] = (int16_t)(o[2] + b);
}

// a soft round thing, radius rd Q8, at (x, y) Q8
static void blob(int32_t x, int32_t y, int32_t rd, int32_t r, int32_t gg, int32_t b) {
  const int32_t R = (rd >> 8) + 1;
  const int32_t cx = x >> 8, cy = y >> 8;
  for (int32_t j = -R; j <= R; j++) {
    for (int32_t k = -R; k <= R; k++) {
      const int32_t dx = ((cx + k) << 8) + 128 - x, dy = ((cy + j) << 8) + 128 - y;
      const int32_t d = isqrt(dx * dx + dy * dy);
      int32_t c = rd + 128 - d;
      if (c <= 0) continue;
      if (c > 256) c = 256;
      put(cx + k, cy + j, (r * c) >> 8, (gg * c) >> 8, (b * c) >> 8);
    }
  }
}

// a thin flake seen at an angle: an ellipse, half length a and half width b in Q8, turned by an
static void shard(int32_t x, int32_t y, int32_t a, int32_t b, int32_t an, int32_t r, int32_t gg, int32_t bl) {
  if (b < 90) b = 90;
  const int32_t R = (a >> 8) + 1;
  const int32_t cx = x >> 8, cy = y >> 8;
  const int32_t c = SIN[(an + 256) & 1023], s = SIN[an & 1023];
  const int32_t ia = (256 << 8) / a, ib = (256 << 8) / b;
  for (int32_t j = -R; j <= R; j++) {
    for (int32_t q = -R; q <= R; q++) {
      const int32_t dx = ((cx + q) << 8) + 128 - x, dy = ((cy + j) << 8) + 128 - y;
      const int32_t u = (dx * c + dy * s) >> 14, v = (dy * c - dx * s) >> 14;
      const int32_t uu = (u * ia) >> 8, vv = (v * ib) >> 8;
      const int32_t d = ((uu * uu) >> 8) + ((vv * vv) >> 8);
      if (d >= 256) continue;
      const int32_t e = d > 160 ? (256 - d) * 2 + 64 : 256;
      const int32_t hl = 200 + ((256 - (vv < 0 ? -vv : vv)) >> 2);
      const int32_t px = cx + q, py = cy + j;
      if (px < 0 || px >= W || py < 0 || py >= H) continue;
      int16_t* o = g->out + (py * W + px) * 3;
      o[0] = (int16_t)(o[0] + (((((r * hl) >> 8) - o[0]) * e) >> 8));
      o[1] = (int16_t)(o[1] + (((((gg * hl) >> 8) - o[1]) * e) >> 8));
      o[2] = (int16_t)(o[2] + (((((bl * hl) >> 8) - o[2]) * e) >> 8));
    }
  }
}

// the hammerstone, the antler billet or the pressure flaker, lying along the line of the blow
static void drawTool(int32_t oxl, int32_t oyl) {
  const bool soft = hb > 0;
  const bool pr = prs != 0;
  const int32_t txl = tx + (oxl << 8), tyl = ty + (oyl << 8);
  const int32_t dx = pdx, dy = pdy;
  int32_t a, bw;
  if (pr) {
    a = 2600;
    bw = 380;
  } else if (soft) {
    a = 2800;
    bw = 620;
  } else {
    a = 1500;
    bw = 1150;
  }
  const int32_t R = (a >> 8) + 2;
  const int32_t cx = txl - ((dx * a) >> 14), cy = tyl - ((dy * a) >> 14);
  const int32_t x0 = (cx >> 8) - R, y0 = (cy >> 8) - R;
  const int32_t ia = (256 << 8) / a, ib = (256 << 8) / bw;
  for (int32_t y = y0; y <= y0 + 2 * R; y++) {
    if (y < 0 || y >= H) continue;
    for (int32_t x = x0; x <= x0 + 2 * R; x++) {
      if (x < 0 || x >= W) continue;
      const int32_t rx = (x << 8) + 128 - cx, ry = (y << 8) + 128 - cy;
      const int32_t u = (rx * dx + ry * dy) >> 14;
      const int32_t v = (rx * -dy + ry * dx) >> 14;
      int32_t uu = (u * ia) >> 8, vv = (v * ib) >> 8;
      if ((soft || pr) && u > 0) vv = (vv * (256 + ((u * 300) / a))) >> 8;
      const int32_t r2 = ((uu * uu) >> 8) + ((vv * vv) >> 8);
      if (r2 >= 256) continue;
      const int32_t z = SQ1[r2];
      const int32_t lit = 80 + ((z * 100 - ((vv * dx) >> 14) * 40 - ((uu * dy) >> 14) * 40) >> 8);
      int32_t r, gg, b;
      if (soft || pr) {
        r = 214;
        gg = 198;
        b = 164;
        if (u > (a >> 1)) {
          r = 170;
          gg = 150;
          b = 118;
        }
      } else {
        r = 150;
        gg = 140;
        b = 124;
        const int32_t sp = (int32_t)(hash((uint32_t)(x * 7 + ((u >> 8) * 31)), (uint32_t)((v >> 8) + 99)) & 31);
        r += sp - 16;
        gg += sp - 16;
        b += sp - 16;
      }
      const int32_t edge = r2 > 200 ? (256 - r2) * 4 : 224;
      const int32_t lv = (lit * edge) >> 8;
      int16_t* o = g->out + (y * W + x) * 3;
      o[0] = (int16_t)((r * lv) >> 8);
      o[1] = (int16_t)((gg * lv) >> 8);
      o[2] = (int16_t)((b * lv) >> 8);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!g || !ready) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  int16_t* out = g->out;
  memset(out, 0, sizeof(g->out));
  const int16_t* F = g->front;
  const int16_t* B = g->back;
  shadeSet();
  // turning over squeezes the piece across
  int32_t scl = 256;
  if (flip) {
    const int32_t an = (flip * 512) / FLIPN;
    scl = SIN[(an + 256) & 1023] >> 6;
    if (scl < 0) scl = -scl;
    // never quite edge on: a turned piece still shows its thickness
    if (scl < 160) scl = 160;
  }
  // the hand that holds the piece drifts about while it works
  const int32_t oxl = (ox + hold(0)) >> 8, oyl = (oy + hold(1)) >> 8;
  // which column and row of the stone each LED shows, turned and drawn near about the middle
  // of the piece
  const int32_t zcx = mx >> 8, zcy = my >> 8;
  for (int32_t x = 0; x < W; x++) COL[x] = zcx + fdiv((x - zcx - oxl) * 256 + 128, (scl * zm) >> 8);
  for (int32_t y = 0; y < H; y++) ROW[y] = zcy + fdiv((y - zcy - oyl) * 256 + 128, zm);
  // only the columns and rows that show the box the nodule started in
  const int32_t cx0 = bx0 < 1 ? 1 : bx0, cx1 = bx1 > W - 2 ? W - 2 : bx1;
  const int32_t cy0b = by0 < 1 ? 1 : by0, cy1b = by1 > H - 2 ? H - 2 : by1;
  int32_t xa = 0, xb = W - 1;
  while (xa < W && COL[xa] < cx0) xa++;
  while (xb >= 0 && COL[xb] > cx1) xb--;
  for (int32_t y = 0; y < H; y++) {
    const int32_t yy = ROW[y];
    if (yy < cy0b || yy > cy1b) continue;
    for (int32_t x = xa; x <= xb; x++) {
      const int i = yy * W + COL[x];
      if (F[i] - B[i] <= TMIN) continue;
      shade(i, scl);
      int16_t* o = out + (y * W + x) * 3;
      o[0] = (int16_t)SR;
      o[1] = (int16_t)SG;
      o[2] = (int16_t)SB;
    }
  }
  // the crack of a snap
  if (crack > 0) {
    const int32_t e = crack * 30;
    for (int32_t x = 0; x < W; x++) {
      const int32_t y = cy0 + (((x - (mx >> 8)) * csl) >> 8) + oyl;
      const int32_t sx = x + oxl;
      if (sx < 0 || sx >= W || y < 0 || y >= H) continue;
      const int32_t yy = y - oyl;
      if (yy < 1 || yy > H - 2) continue;
      if (F[yy * W + x] - B[yy * W + x] <= TMIN && F[(yy + 1) * W + x] - B[(yy + 1) * W + x] <= TMIN &&
          F[(yy - 1) * W + x] - B[(yy - 1) * W + x] <= TMIN)
        continue;
      put(sx, y, e, e, (e * 220) >> 8);
    }
  }
  // the pile: each flake shows the face it landed on, and glints when the light comes round to it
  const int32_t sw = sweep << 8;
  const int32_t lph = (T >> 2) & 255;
  for (int k = 0; k < npl; k++) {
    const int32_t* kk = KIND[plc[k] == 6 ? kind : plc[k] - 1];
    int32_t r, gg, b;
    if (plf[k] == 0) {
      if (plc[k] == 6) {
        r = kk[9];
        gg = kk[10];
        b = kk[11];
      } else {
        r = kk[3];
        gg = kk[4];
        b = kk[5];
      }
    } else {
      r = (kk[0] + kk[6]) >> 1;
      gg = (kk[1] + kk[7]) >> 1;
      b = (kk[2] + kk[8]) >> 1;
    }
    int32_t lv = 120 + ((plg[k] & 63) >> 1);
    const int32_t da = (plg[k] - lph) & 255;
    if (da < 8 || da > 248) lv += 110;
    shard(plx[k] - sw, ply[k], pla[k], plb[k], pln[k], (r * lv) >> 8, (gg * lv) >> 8, (b * lv) >> 8);
  }
  // the row of finished pieces, standing on the pile
  for (int k = 0; k < shN; k++) {
    const int32_t x0 = 1 + k * 16 + shS;
    const uint8_t* TH = g->thumb + k * TN;
    for (int32_t v = 0; v < THH; v++) {
      const int32_t y = H - THH + v;
      for (int32_t u = 0; u < TW; u++) {
        const int32_t x = x0 + u;
        if (x >= W) continue;
        const uint8_t* q = TH + (v * TW + u) * 4;
        const int32_t n = q[3];
        if (!n) continue;
        const int32_t a = (n * 256) / 9;
        int16_t* o = out + (y * W + x) * 3;
        o[0] = (int16_t)(((o[0] * (256 - a)) >> 8) + q[0]);
        o[1] = (int16_t)(((o[1] * (256 - a)) >> 8) + q[1]);
        o[2] = (int16_t)(((o[2] * (256 - a)) >> 8) + q[2]);
      }
    }
  }
  // the last piece on its way down into the row: the screen point (px, py) shows the point
  // (smx, smy) of its picture, at z screen LEDs to the picture's LED (Q8)
  if (shk > 0) {
    const int32_t k = shk - 1;
    const int32_t z = szm - (((szm - 85) * k) >> 4);
    const int32_t tx1 = 1 + shN * 16 + shS + 7, ty1 = H - THH + 14;
    const int32_t px = sox + (((tx1 - sox) * k) >> 4), py = soy + (((ty1 - soy) * k) >> 4);
    for (int32_t x = 0; x < W; x++) COL[x] = smx + fdiv((x - px) * 256 + 128, z);
    for (int32_t y = 0; y < H; y++) ROW[y] = smy + fdiv((y - py) * 256 + 128, z);
    const uint8_t* SN = g->snap;
    for (int32_t y = 0; y < H; y++) {
      const int32_t yy = ROW[y];
      if (yy < 1 || yy > H - 2) continue;
      for (int32_t x = 0; x < W; x++) {
        const int32_t sx = COL[x];
        if (sx < 1 || sx > W - 2) continue;
        const uint8_t* q = SN + (yy * W + sx) * 3;
        if (!q[0]) continue;
        int16_t* o = out + (y * W + x) * 3;
        o[0] = q[0];
        o[1] = q[1];
        o[2] = q[2];
      }
    }
  }
  // flakes and fragments in the air, tumbling
  for (int k = 0; k < nf; k++) {
    const int32_t cl = fcl[k];
    const int32_t c = SIN[(fsp[k] + 256) & 1023];
    const int32_t* kk = KIND[cl == 6 ? kind : cl - 1];
    int32_t r, gg, b;
    if (c >= 0) {
      if (cl == 6) {
        r = kk[9];
        gg = kk[10];
        b = kk[11];
      } else {
        r = kk[3];
        gg = kk[4];
        b = kk[5];
      }
    } else {
      r = (kk[0] + kk[6]) >> 1;
      gg = (kk[1] + kk[7]) >> 1;
      b = (kk[2] + kk[8]) >> 1;
    }
    const int32_t ac = c < 0 ? -c : c;
    const int32_t lv = 110 + ((ac * 146) >> 14);
    const int32_t a = frd[k];
    const int32_t bw = (a * (30 + ((ac * 110) >> 14))) >> 8;
    shard(fx[k] + (oxl << 8), fy[k] + (oyl << 8), a, bw, fan[k], (r * lv) >> 8, (gg * lv) >> 8, (b * lv) >> 8);
  }
  // dust
  for (int k = 0; k < nd; k++) {
    const int32_t e = dl[k] > 30 ? 60 : dl[k] * 2;
    blob(dxs[k] + (oxl << 8), dys[k] + (oyl << 8), 150, e, e, (e * 230) >> 8);
  }
  // the spark of the blow
  if (hit > 0) {
    const int32_t e = hit * 60;
    blob(hx + (oxl << 8), hy + (oyl << 8), 160 + hit * 40, e, (e * 236) >> 8, (e * 190) >> 8);
  }
  drawTool(oxl, oyl);
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int16_t* o = out + (y * W + x) * 3;
      const int32_t r = o[0], gg = o[1], b = o[2];
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r < 0 ? 0 : r), (uint8_t)(gg > 255 ? 255 : gg < 0 ? 0 : gg),
                         (uint8_t)(b > 255 ? 255 : b < 0 ? 0 : b));
    }
  }
  PFCanvas::present();
}

}  // namespace Knapping
