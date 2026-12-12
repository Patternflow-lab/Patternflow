// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: One Cut
// Author:  patternflow-lab
// Lineage: original, pattern round 442; the fold-and-cut problem (Erik Demaine, Martin Demaine and Anna Lubiw, 1998), a flat folding and one straight cut, each layer of the packet found by reflecting a point back through the folds
// Twin:    incoming/pattern-study/patterns/one-cut.js (the JavaScript is the source of truth)
//
// The device's copy of One Cut, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. The sheet is a byte an LED. Folds are lines on a grid of half-LEDs,
// and the layers of the folded packet at a point are found by reflecting the
// point back through the folds, at most five deep, so 32 ends at most. That
// count is kept for every LED in a map (16 KB) and worked out again only
// when the sheet, its plan or the number of folds lying flat changes, about
// four times a round, so a frame reads the map. While a fold turns, the
// straight folds are worked out once a column or once a row and only the
// diagonal ones once an LED. The lamps are summed on every other LED of every
// other row, seven of them, each a distance squared from two small tables and
// one read of a 257-entry falloff, and the LEDs between take the average of
// their neighbours, which a field this soft does not show. Where there is
// paper an LED reads one table (6 KB) that holds, for the gel's tint and the
// tint before it, the light let through n layers, and does three multiplies.
// During the cut an LED also measures its distance to the stroke's cone, with
// an integer square root behind the apex. The sheet (8 KB), the sheet sliding
// out (8 KB), the map (16 KB) and the frame (24 KB) are allocated once in
// setup(). setup() builds the sine, falloff and smoothstep tables; no libm
// call runs after it, and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace OneCut {
const char* NAME = "One Cut";
const char* const KNOB_LABELS[4] = {"Pleat", "Folds", "Stroke", "Paper"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int32_t TICK = 16667;  // microseconds a step, 60 a second
constexpr int MAXF = 5;
constexpr int32_t HOLD = 200;  // steps the open sheet is shown
constexpr int32_t FOLD = 60;   // steps a fold or an unfold turns
constexpr int32_t FPAUSE = 12;
constexpr int32_t UPAUSE = 10;
constexpr int32_t CUTS = 66;  // the cut: 20 to light the seam, 6 held, 40 for the piece to drop
constexpr int32_t SWAP = 120;  // steps for a fresh sheet to slide in
constexpr int WARM = 6;        // rounds of folding and cutting before the first frame
constexpr int NL = 7;          // lamps
constexpr int32_t R2 = 16384;  // a lamp's reach squared, 16ths of an LED squared: 32 LEDs
constexpr int32_t BASE_R = 40;
constexpr int32_t BASE_G = 30;
constexpr int32_t BASE_B = 66;
constexpr int32_t MISS = -100000;  // the apex of a cut that misses

// lamp colours: amber, rose, cyan, violet, green, vermilion, gold, azure
static const int32_t LAMP[24] = {194, 111, 25, 194, 42, 87, 28, 141, 194, 111, 50, 194, 50, 190, 101, 194, 59, 28, 190, 156, 42, 42, 81, 194};
constexpr int NLAMP = 8;
// paper tints: warm white, rose, celadon, straw, blue white
static const int32_t TINT[15] = {255, 236, 206, 255, 212, 220, 214, 240, 222, 255, 230, 160, 222, 230, 255};
constexpr int NTINT = 5;

static int16_t SIN[4097];   // Q15, 4096 steps a turn and one more
static int16_t BUMP[257];   // a lamp's light against distance squared, out of 256
static int16_t EASE[4097];  // smoothstep in Q12

static uint8_t* P = nullptr;    // the sheet: how much paper each LED of it holds
static uint8_t* Q = nullptr;    // the sheet sliding out during a swap
static uint16_t* LM = nullptr;  // layers() at each LED for the folds lying flat
static uint8_t* OUT = nullptr;  // the finished frame

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static bool whole = false;  // layers() counts a sheet with no holes yet
static int32_t sx0 = 0, sy0 = 0, sx1 = 0, sy1 = 0;
static int32_t tint = 0, otint = 0;
static int32_t ft[MAXF], fc[MAXF], fs[MAXF];
static int32_t pnf = 0, pk1 = 0, pk2 = 0, nf = 0, fk = 0, phase = 0, pt = 0, cr = 0, rounds = 0, spent = 0;
static int32_t area0 = 1;
static int32_t ax = 0, ay = 0, ux = 4096, uy = 0, cb = 0, sb = 4096, rr = 0;
static int32_t bx0 = 0, by0 = 0, bx1 = 0, by1 = 0;
static int32_t lpx[NL], lpy[NL], lrx[NL], lry[NL], lcol[NL], lnxt[NL], lph[NL], lsp[NL];
static int32_t LC[NL * 3], lcx[NL], lcy[NL];
static int32_t L[6 * W];  // two rows of the light behind the paper, red, green and blue
static int32_t CQ[W];     // a fold down the width: where each column's flap image lies
static bool CS[W], CF[W];  // and whether the column keeps its own paper or sees the flap
static int32_t DX2[NL * W];
static int32_t tkey = -1;
static uint16_t TT[6 * 513];
static int32_t lmj = -1, lmv = -1, ver = 0;
static int32_t lk1 = 0, lk2 = 0, lk3 = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t BOX[7];
static int32_t NRM[2];

float pleatK = 0.0f, foldsK = 2.0f, strokeK = 0.0f, paperK = 0.06f;  // where the Lab opens them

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
static inline int32_t absI(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
// a / b rounded down, as Math.floor does it
static inline int32_t floorDiv(int32_t a, int32_t b) {
  int32_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

// the sine of a in 65536ths of a turn, Q15
static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  const int32_t f = a & 15;
  return (int32_t)SIN[i] + ((((int32_t)SIN[i + 1] - (int32_t)SIN[i]) * f) >> 4);
}

// the angle of (x, y) in 65536ths of a turn, by halving: sixteen steps of a rotation by the sine table
static int32_t atanQ(int32_t x, int32_t y) {
  int32_t a = 0;
  int32_t lo = 0;
  if (x == 0 && y == 0) return 0;
  for (int q = 0; q < 4; q++) {
    if (x > 0 && y >= 0) break;
    const int32_t t = x;
    x = y;
    y = -t;
    lo += 16384;
  }
  int32_t step = 8192;
  a = 0;
  while (step > 0) {
    const int32_t m = a + step;
    if ((sinQ(m) >> 3) * x <= (sinQ(m + 16384) >> 3) * y) a = m;
    step >>= 1;
  }
  return (a + lo) & 65535;
}

static int32_t isqrt(int32_t v) {
  int32_t r = 0;
  int32_t b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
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
  for (int32_t i = 0; i <= 256; i++) BUMP[i] = (int16_t)(((256 - i) * (256 - i) * (256 - i)) >> 16);
  for (int32_t i = 0; i <= 4096; i++) EASE[i] = (int16_t)((((i * i) >> 12) * (12288 - 2 * i)) >> 12);
  if (!P) {
    P = (uint8_t*)PFMem::alloc(N);
    Q = (uint8_t*)PFMem::alloc(N);
    LM = (uint16_t*)PFMem::alloc(N * 2);
    OUT = (uint8_t*)PFMem::alloc(N * 3);
  }
  for (int p = 0; p < N * 3; p++) OUT[p] = 0;
  inited = false;
  tacc = 0;
  tkey = -1;
  lmj = -1;
  lmv = -1;
  ver = 0;
}

// layers of paper at a point (in half-LEDs, odd for an LED's middle) with the first k folds lying flat, 255 a layer
static int32_t layers(int k, int32_t X, int32_t Y) {
  if (k == 0) {
    const int32_t x = (X - 1) >> 1;
    const int32_t y = (Y - 1) >> 1;
    if (x < 0 || x >= W || y < 0 || y >= H) return 0;
    if (whole) return x >= sx0 && x < sx1 && y >= sy0 && y < sy1 ? 255 : 0;
    return P[y * W + x];
  }
  const int32_t t = ft[k - 1];
  const int32_t C = fc[k - 1];
  int32_t s, rx, ry;
  if (t == 0) {
    s = X - C;
    rx = 2 * C - X;
    ry = Y;
  } else if (t == 1) {
    s = Y - C;
    rx = X;
    ry = 2 * C - Y;
  } else if (t == 2) {
    s = X - Y - C;
    rx = Y + C;
    ry = X - C;
  } else {
    s = X + Y - C;
    rx = C - Y;
    ry = C - X;
  }
  if (s * fs[k - 1] < 0) return 0;
  return layers(k - 1, X, Y) + layers(k - 1, rx, ry);
}

// layers() over every LED with j folds flat, worked out again only when the sheet, its plan or j has changed
static void layerMap(int j) {
  if (lmj == j && lmv == ver) return;
  lmj = j;
  lmv = ver;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) LM[y * W + x] = (uint16_t)layers(j, 2 * x + 1, 2 * y + 1);
}

// layers() from the map at an LED's middle, or worked out where the packet hangs past the frame;
// a fold moves paper at most a quarter of the sheet past its edge, so nothing lies 64 LEDs out
static inline int32_t lay(int j, int32_t X, int32_t Y) {
  const int32_t x = (X - 1) >> 1;
  const int32_t y = (Y - 1) >> 1;
  if (x >= 0 && x < W && y >= 0 && y < H) return LM[y * W + x];
  if (x < -64 || x >= W + 64 || y < -64 || y >= H + 64) return 0;
  return layers(j, X, Y);
}

static inline int32_t side(int j, int32_t X, int32_t Y) {
  const int32_t t = ft[j];
  const int32_t C = fc[j];
  const int32_t s = t == 0 ? X - C : t == 1 ? Y - C : t == 2 ? X - Y - C : X + Y - C;
  return s * fs[j];
}

// the packet with k folds flat, scanned every other LED: its box, LED count and middle
static void scan(int k, int32_t* out) {
  int32_t x0 = W, y0 = H, x1 = -1, y1 = -1, n = 0, sx = 0, sy = 0;
  for (int y = 0; y < H; y += 2)
    for (int x = 0; x < W; x += 2) {
      if (layers(k, 2 * x + 1, 2 * y + 1) > 64) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        n++;
        sx += x;
        sy += y;
      }
    }
  out[0] = x0;
  out[1] = y0;
  out[2] = x1 + 1;
  out[3] = y1 + 1;
  out[4] = n;
  out[5] = n ? (sx * 2) / n + 1 : W;
  out[6] = n ? (sy * 2) / n + 1 : H;
}

// the share of the packet's LEDs (out of 4096) that a candidate fold j would lift
static int32_t flapShare(int k, int j) {
  int32_t n = 0, f = 0;
  for (int y = 0; y < H; y += 2)
    for (int x = 0; x < W; x += 2) {
      const int32_t X = 2 * x + 1;
      const int32_t Y = 2 * y + 1;
      if (layers(k, X, Y) > 64) {
        n++;
        if (side(j, X, Y) < 0) f++;
      }
    }
  return n ? (f * 4096) / n : 0;
}

// lay down fold k (1-based) on the packet of the folds before it; false when the packet is too small to fold
static bool planFold(int k) {
  scan(k - 1, BOX);
  if (BOX[4] == 0) return false;
  const int32_t w = BOX[2] - BOX[0];
  const int32_t h = BOX[3] - BOX[1];
  const int32_t cx = BOX[0] + BOX[2];
  const int32_t cy = BOX[1] + BOX[3];
  const int j = k - 1;
  const int32_t r = rndInt(4096);
  const int32_t k1 = k1V;
  int32_t t;
  const int32_t big = w > h ? w : h;
  const int32_t small = w > h ? h : w;
  const int32_t prev = k >= 2 ? ft[k - 2] : -1;
  if (k1 < 0 && r < -k1 && h >= 10) t = 1;
  else if (k1 > 0 && r < k1 && (big - small) * 3 <= big && small >= 10) t = 2 + rndInt(2);
  else if (prev == 1 && w >= 8 && h * 2 < w * 3) t = 0;
  else if (prev == 0 && h >= 8 && w * 2 < h * 3) t = 1;
  else if (k == 1 && w >= 8 && h >= 8) t = k1 > 0 && r < k1 ? (h >= w ? 1 : 0) : rndInt(2);
  else t = h >= w ? 1 : 0;
  if (t == 1 && h < 8) t = 0;
  if (t == 0 && w < 8) t = h >= 8 ? 1 : -1;
  if (t < 0) return false;
  const int32_t span = t == 0 ? w : t == 1 ? h : (w + h) >> 1;
  const int32_t jit = (rndInt((span >> 2) + 1) - (span >> 3)) * 2;
  ft[j] = t;
  fs[j] = rndInt(2) ? 1 : -1;
  if (t == 0) fc[j] = (cx & ~1) + jit;
  else if (t == 1) fc[j] = (cy & ~1) + jit;
  else if (t == 2) fc[j] = ((cx - cy) & ~1) + jit;
  else fc[j] = ((cx + cy) & ~1) + jit;
  if (t >= 2 && flapShare(k - 1, j) < 600) {
    ft[j] = 5 - t;
    fc[j] = t == 2 ? ((cx + cy) & ~1) + jit : ((cx - cy) & ~1) + jit;
    if (flapShare(k - 1, j) < 600) {
      ft[j] = h >= w ? 1 : 0;
      fc[j] = (ft[j] == 0 ? cx : cy) & ~1;
    }
  }
  return true;
}

// how far into the cut a point in half-LEDs lies: 0 outside, 256 inside, the edge soft over one LED
static int32_t cutCover(int32_t X, int32_t Y) {
  if (ax == MISS) return 0;
  const int32_t rx = X * 64 - ax;
  const int32_t ry = Y * 64 - ay;
  int32_t a = (rx * ux + ry * uy) >> 12;
  int32_t b = (ry * ux - rx * uy) >> 12;
  if (b < 0) b = -b;
  if (a > 20000) a = 20000;
  if (a < -20000) a = -20000;
  if (b > 20000) b = 20000;
  int32_t e;
  if (a * cb + b * sb < 0) e = isqrt(a * a + b * b);
  else e = (b * cb - a * sb) >> 12;
  const int32_t d = e - rr;
  int32_t c = 128 - 2 * d;
  if (c < 0) c = 0;
  if (c > 256) c = 256;
  return c;
}

// the share of the packet (out of 4096) the planned cut takes
static int32_t cutShare() {
  int32_t n = 0, c = 0;
  for (int y = 0; y < H; y += 2)
    for (int x = 0; x < W; x += 2) {
      const int32_t X = 2 * x + 1;
      const int32_t Y = 2 * y + 1;
      if (layers(nf, X, Y) > 64) {
        n++;
        if (cutCover(X, Y) > 128) c++;
      }
    }
  return n ? (c * 4096) / n : 0;
}

// the inward normal of fold j's line, Q12, towards the side that stays
static void inward(int j, int32_t* out) {
  const int32_t t = ft[j];
  const int32_t f = fs[j];
  if (t == 0) {
    out[0] = 4096 * f;
    out[1] = 0;
  } else if (t == 1) {
    out[0] = 0;
    out[1] = 4096 * f;
  } else if (t == 2) {
    out[0] = 2896 * f;
    out[1] = -2896 * f;
  } else {
    out[0] = 2896 * f;
    out[1] = 2896 * f;
  }
}

// the stroke's shape from Stroke: a cone's half-angle and a round end, for a notch reach half-LEDs deep
static void shapeCut(int32_t reach) {
  const int32_t k3 = k3V;
  int32_t beta;
  int32_t r = 0;
  if (k3 <= 0) beta = 5100 - ((11284 * k3) >> 12);
  else {
    beta = 5100 - ((5100 * k3) >> 12);
    r = (reach * 64 * ((1720 * k3) >> 12)) >> 12;
  }
  beta += rndInt(2049) - 1024;
  cb = sinQ(beta + 16384) >> 3;
  sb = sinQ(beta) >> 3;
  rr = r;
}

// a notch across one of the creases: a point on a fold's line where the packet stops, the stroke coming in across it
static bool creaseCut() {
  const int32_t x0 = bx0 * 2;
  const int32_t y0 = by0 * 2;
  const int32_t x1 = bx1 * 2;
  const int32_t y1 = by1 * 2;
  for (int tries = 0; tries < 16; tries++) {
    const int j = rndInt(nf);
    const int32_t t = ft[j];
    const int32_t C = fc[j];
    int32_t X, Y;
    if (t == 0) {
      X = C;
      Y = y0 + rndInt(y1 - y0 + 1);
    } else if (t == 1) {
      Y = C;
      X = x0 + rndInt(x1 - x0 + 1);
    } else if (t == 2) {
      X = x0 + rndInt(x1 - x0 + 1);
      Y = X - C;
    } else {
      X = x0 + rndInt(x1 - x0 + 1);
      Y = C - X;
    }
    inward(j, NRM);
    const int32_t nx = NRM[0];
    const int32_t ny = NRM[1];
    const int32_t iX = (X + ((nx * 4) >> 12)) | 1;
    const int32_t iY = (Y + ((ny * 4) >> 12)) | 1;
    const int32_t oX = (X - ((nx * 4) >> 12)) | 1;
    const int32_t oY = (Y - ((ny * 4) >> 12)) | 1;
    if (layers(nf, iX, iY) <= 64 || layers(nf, oX, oY) > 64) continue;
    int32_t deep = 0;
    for (int32_t i = 1; i <= 20; i++) {
      const int32_t sX = (X + ((nx * 2 * i) >> 12)) | 1;
      const int32_t sY = (Y + ((ny * 2 * i) >> 12)) | 1;
      if (layers(nf, sX, sY) <= 64) break;
      deep = i;
    }
    if (deep < 3) continue;
    const int32_t depth = 3 + (((deep - 2) * (1200 + rndInt(1300))) >> 12);
    bool fresh = true;
    const int32_t half = (depth * 3) >> 2;
    for (int32_t i = 0; i < 5 && fresh; i++) {
      const int32_t a = i < 2 ? depth * (i + 1) : (depth * 3) >> 1;
      const int32_t b = i < 2 ? 0 : (i - 3) * (half + 4);
      const int32_t fX = (X + ((nx * a - ny * b) >> 12)) | 1;
      const int32_t fY = (Y + ((ny * a + nx * b) >> 12)) | 1;
      const int32_t have = layers(nf, fX, fY);
      whole = true;
      const int32_t full = layers(nf, fX, fY);
      whole = false;
      if (have * 8 < full * 7) fresh = false;
    }
    if (!fresh) continue;
    const int32_t phi = (atanQ(-nx, -ny) + (((rndInt(8193) - 4096) * 7000) >> 12)) & 65535;
    ux = sinQ(phi + 16384) >> 3;
    uy = sinQ(phi) >> 3;
    ax = X * 64 + ((nx * depth * 128) >> 12);
    ay = Y * 64 + ((ny * depth * 128) >> 12);
    shapeCut(depth * 2);
    return true;
  }
  return false;
}

// a cut at the far edge or corner of the packet in a random direction
static bool edgeCut(int32_t cx, int32_t cy) {
  for (int tries = 0; tries < 6; tries++) {
    int32_t phi = rndInt(65536);
    if (k3V < 0) {
      const int32_t c = rndInt(4);
      const int32_t tx = ((c & 1) ? bx1 : bx0) * 2 - cx;
      const int32_t ty = ((c & 2) ? by1 : by0) * 2 - cy;
      phi = (atanQ(tx, ty) + rndInt(4096) - 2048) & 65535;
    }
    ux = sinQ(phi + 16384) >> 3;
    uy = sinQ(phi) >> 3;
    int32_t last = 0;
    int32_t miss = 0;
    for (int32_t i = 1; i < 160 && miss < 2; i++) {
      const int32_t X = cx + ((ux * 2 * i) >> 12);
      const int32_t Y = cy + ((uy * 2 * i) >> 12);
      if (layers(nf, X | 1, Y | 1) > 64) {
        last = i;
        miss = 0;
      } else
        miss++;
    }
    const int32_t D = last * 2;
    if (D < 6) continue;
    const int32_t reach = k3V < 0 ? (D * (600 + rndInt(700) + (((k3V + 4096) * 300) >> 12))) >> 12 : (D * (1000 + rndInt(500))) >> 12;
    const int32_t back = D - reach;
    ax = cx * 64 + ((ux * back * 64) >> 12);
    ay = cy * 64 + ((uy * back * 64) >> 12);
    shapeCut(reach);
    return true;
  }
  return false;
}

static bool planCut() {
  scan(nf, BOX);
  bx0 = BOX[0];
  by0 = BOX[1];
  bx1 = BOX[2];
  by1 = BOX[3];
  const int32_t pc = k3V < 0 ? ((k3V + 4096) * 3) >> 2 : 3072;
  const int32_t thin = bx1 - bx0 < 20 || by1 - by0 < 20 ? 300 : 0;
  for (int k = 0; k < 4; k++) {
    const bool ok = (nf > 0 && rndInt(4096) < pc) ? creaseCut() : edgeCut(BOX[5], BOX[6]);
    if (!ok) continue;
    const int32_t share = cutShare();
    if (share >= 80 && share <= (k3V < 0 ? 300 - ((k3V * 200) >> 12) : 300) + thin) return true;
  }
  ax = MISS;
  ay = MISS;
  rr = 0;
  return false;
}

static void applyCut() {
  if (ax == MISS) return;
  ver++;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      if (P[i] == 0) continue;
      int32_t X = 2 * x + 1;
      int32_t Y = 2 * y + 1;
      for (int j = 0; j < nf; j++) {
        if (side(j, X, Y) < 0) {
          const int32_t t = ft[j];
          const int32_t C = fc[j];
          int32_t nx, ny;
          if (t == 0) {
            nx = 2 * C - X;
            ny = Y;
          } else if (t == 1) {
            nx = X;
            ny = 2 * C - Y;
          } else if (t == 2) {
            nx = Y + C;
            ny = X - C;
          } else {
            nx = C - Y;
            ny = C - X;
          }
          X = nx;
          Y = ny;
        }
      }
      const int32_t c = cutCover(X, Y);
      if (c) P[i] = (uint8_t)(((int32_t)P[i] * (256 - c)) >> 8);
    }
}

// a new sheet: the first one fills the frame, each after it is cut from the pad a little smaller or shorter
static void freshSheet(bool first) {
  for (int i = 0; i < N; i++) P[i] = 0;
  const int32_t sw = first ? 60 : 60 - 4 * rndInt(4);
  const int32_t sh = first ? 114 : 114 - 2 * rndInt(18);
  const int32_t x0 = 32 - (sw >> 1);
  const int32_t y0 = 7 + rndInt(115 - sh);
  sx0 = x0;
  sy0 = y0;
  sx1 = x0 + sw;
  sy1 = y0 + sh;
  int32_t a = 0;
  for (int32_t y = y0; y < y0 + sh; y++)
    for (int32_t x = x0; x < x0 + sw; x++) {
      P[y * W + x] = 255;
      a++;
    }
  area0 = a * 255;
  rounds = 0;
  spent = 0;
  ver++;
}

static int32_t paperArea() {
  int32_t a = 0;
  for (int i = 0; i < N; i++) a += P[i];
  return a;
}

// the folds this sheet gets: Folds give or take three quarters of a fold, settled by the sheet's coin
static int32_t wantFolds() {
  const int32_t v = k2V + (((cr - 2048) * 3) >> 1);
  const int32_t n = (v + 2048) >> 12;
  return n > MAXF ? MAXF : n < 1 ? 1 : n;
}

// how this sheet is folded, every round the same, as a paper snowflake is: made on the whole sheet
static void planSheet() {
  cr = rndInt(4096);
  const int32_t want = wantFolds();
  whole = true;
  pnf = 0;
  for (int k = 1; k <= want; k++) {
    if (!planFold(k)) break;
    pnf = k;
  }
  whole = false;
  pk1 = k1V;
  pk2 = k2V;
  ver++;
}

static void startRound() {
  if (absI(k1V - pk1) > 600 || absI(k2V - pk2) > 600) planSheet();
  nf = 0;
  lk1 = k1V;
  lk2 = k2V;
  lk3 = k3V;
}

// a gel no lamp is showing
static int32_t freeLamp() {
  for (;;) {
    const int32_t c = rndInt(NLAMP);
    bool used = false;
    for (int i = 0; i < NL; i++)
      if (lcol[i] == c) used = true;
    if (!used) return c;
  }
}

static void initWorld() {
  uint32_t s = rnd32();
  if (s == 0) s = 0x9e3779b9u;
  seed = s;
  for (int i = 0; i < NL; i++) {
    lcol[i] = -1;
    lnxt[i] = -1;
  }
  for (int i = 0; i < NL; i++) {
    lcol[i] = freeLamp();
    lnxt[i] = freeLamp();
    lph[i] = rndInt(65536);
    lsp[i] = 78 + rndInt(59);
    lpx[i] = rndInt(65536) << 8;
    lpy[i] = rndInt(65536) << 8;
    lrx[i] = 4000 + rndInt(5000);
    lry[i] = 3000 + rndInt(4000);
  }
  tint = rndInt(NTINT);
  otint = 0;
  phase = 0;
  pt = 0;
  fk = 0;
  freshSheet(true);
  planSheet();
  for (int w = 0; w < WARM; w++) {
    startRound();
    nf = pnf;
    planCut();
    applyCut();
    rounds++;
  }
  nf = 0;
  phase = 0;
  pt = 0;
}

static void stepLamps() {
  for (int i = 0; i < NL; i++) {
    lpx[i] = (lpx[i] + lrx[i]) & 0xffffff;
    lpy[i] = (lpy[i] + lry[i]) & 0xffffff;
    lph[i] += lsp[i];
    if (lph[i] >= 65536) {
      lph[i] -= 65536;
      lcol[i] = lnxt[i];
      lnxt[i] = freeLamp();
    }
  }
}

// a fresh sheet is folded quickly, the first few times
static inline int32_t fdur() { return rounds < 4 ? 32 : FOLD; }

static void step() {
  stepLamps();
  pt++;
  const int32_t ph = phase;
  if (ph == 0) {
    const bool moved = absI(k1V - lk1) > 600 || absI(k2V - lk2) > 600 || absI(k3V - lk3) > 600;
    if (moved && pt < HOLD - 30) pt = HOLD - 30;
    const int32_t hold = rounds < 8 ? HOLD - 160 + rounds * 20 : HOLD;
    if (pt >= hold) {
      startRound();
      pt = 0;
      if (pnf > 0) {
        phase = 1;
        fk = 1;
      }
    }
  } else if (ph == 1) {
    if (pt >= fdur() + FPAUSE) {
      nf = fk;
      pt = 0;
      if (fk < pnf) fk++;
      else {
        if (planCut()) phase = 2;
        else {
          spent = 1;
          phase = 3;
          fk = nf;
        }
      }
    }
  } else if (ph == 2) {
    if (pt >= CUTS) {
      applyCut();
      phase = 3;
      fk = nf;
      pt = 0;
    }
  } else if (ph == 3) {
    if (pt >= fdur() + UPAUSE) {
      pt = 0;
      fk--;
      nf = fk;
      if (fk == 0) {
        rounds++;
        if (spent || paperArea() * 100 < area0 * 50 || rounds >= 14) {
          for (int i = 0; i < N; i++) Q[i] = P[i];
          otint = tint;
          tint = (tint + 1 + rndInt(NTINT - 1)) % NTINT;
          freshSheet(false);
          planSheet();
          phase = 4;
        } else
          phase = 0;
      } else
        nf = fk - 1;
    }
  } else if (pt >= SWAP) {
    phase = 0;
    pt = 0;
  }
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(pleatK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(foldsK * 4096.0f), 4096, 20480);
  k3V = clampI(PFMath::ifloor(strokeK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(paperK * 4096.0f), -4096, 4096);
}

// light through e16/16 layers of each sheet's paper, red, green and blue, Q16: the new sheet's, then the old one's
static void transTable() {
  const int32_t k4 = k4V;
  const int32_t t8 = k4 > 0 ? 128 - ((k4 * 92) >> 12) : 128 - ((k4 * 80) >> 12);
  const int32_t key = t8 * 64 + tint * 8 + otint;
  if (key == tkey) return;
  tkey = key;
  int32_t p = 65536;
  for (int n = 0; n < 32; n++) {
    const int32_t q = (p * t8) >> 8;
    for (int c = 0; c < 6; c++) {
      const int32_t tn = TINT[(c < 3 ? tint : otint) * 3 + (c % 3)];
      for (int f = 0; f < 16; f++) TT[c * 513 + n * 16 + f] = (uint16_t)(((p + (((q - p) * f) >> 4)) * tn) >> 8);
    }
    p = q;
  }
  for (int c = 0; c < 6; c++) TT[c * 513 + 512] = (uint16_t)((p * TINT[(c < 3 ? tint : otint) * 3 + (c % 3)]) >> 8);
}

// the light behind the paper along row y, each lamp that reaches it adding its share, into half k of L:
// worked out on even columns, odd columns halfway between their neighbours
static void lightRow(int y, int k) {
  int32_t* o = L + k * 3 * W;
  for (int x = 0; x < W; x += 2) {
    o[x] = BASE_R;
    o[W + x] = BASE_G;
    o[2 * W + x] = BASE_B;
  }
  for (int i = 0; i < NL; i++) {
    const int32_t dy = y * 16 + 8 - lcy[i];
    const int32_t ey = (dy * dy) >> 4;
    if (ey >= R2) continue;
    const int32_t lr = LC[i * 3];
    const int32_t lg = LC[i * 3 + 1];
    const int32_t lb = LC[i * 3 + 2];
    const int32_t* dx2 = DX2 + i * W;
    for (int x = 0; x < W; x += 2) {
      const int32_t q = dx2[x] + ey;
      if (q < R2) {
        const int32_t w = BUMP[q >> 6];
        o[x] += (lr * w) >> 8;
        o[W + x] += (lg * w) >> 8;
        o[2 * W + x] += (lb * w) >> 8;
      }
    }
  }
  for (int c = 0; c < 3 * W; c += W) {
    for (int x = 1; x < W - 1; x += 2) o[c + x] = (o[c + x - 1] + o[c + x + 1]) >> 1;
    o[c + W - 1] = o[c + W - 2];
  }
}

// one frame into OUT
static void render() {
  transTable();
  const int32_t ph = phase;
  for (int i = 0; i < NL; i++) {
    const int32_t e = EASE[lph[i] >> 4];
    const int32_t a = lcol[i] * 3;
    const int32_t b = lnxt[i] * 3;
    for (int c = 0; c < 3; c++) LC[i * 3 + c] = LAMP[a + c] + (((LAMP[b + c] - LAMP[a + c]) * e) >> 12);
    lcx[i] = 512 + ((sinQ(lpx[i] >> 8) * 352) >> 15);
    lcy[i] = 1024 + ((sinQ(lpy[i] >> 8) * 704) >> 15);
    for (int x = 0; x < W; x++) {
      const int32_t d = x * 16 + 8 - lcx[i];
      DX2[i * W + x] = (d * d) >> 4;
    }
  }
  // the turning fold: 4096 over its cosine, signed
  int k = 0;
  int32_t invc = 0, inva = 0;
  if (ph == 1 || ph == 3) {
    k = fk;
    layerMap(k - 1);
    const int32_t fd = fdur();
    int32_t u = pt > fd ? 4096 : (pt * 4096) / fd;
    if (ph == 3) u = 4096 - u;
    const int32_t th = EASE[u] * 8;
    int32_t c = sinQ(th + 16384) >> 3;
    if (c > -100 && c < 100) c = c < 0 ? -100 : 100;
    invc = floorDiv(16777216, c);
    inva = invc < 0 ? -invc : invc;
    if (inva > 65536) inva = 65536;
  }
  // the cut: how bright the seam is and how far the piece has dropped (16ths of an LED)
  int32_t seam = 0, drop = -1, palpha = 0;
  if (ph == 2) {
    layerMap(nf);
    if (pt < 20) seam = (pt * 256) / 20;
    else if (pt < 26) seam = 256;
    else {
      seam = 256 - (pt - 26) * 8;
      if (seam < 0) seam = 0;
    }
    if (pt >= 26) {
      const int32_t t = pt - 26;
      drop = (t * t * 3) >> 2;
      palpha = 256 - t * 6;
      if (palpha < 0) palpha = 0;
    }
  }
  // the swap: how far both sheets have slid down, rows
  int32_t offO = 0, offN = 0;
  if (ph == 4) {
    const int32_t u = pt >= SWAP ? 4096 : (pt * 4096) / SWAP;
    offO = (EASE[u] * 134) >> 12;
    offN = offO - 134;
  }
  // a fold down the width or across the height, worked out once a column or once a row
  int kt = -1;
  int kj = 0;
  if (ph == 1 || ph == 3) {
    kj = k - 1;
    if (ft[kj] == 0 || ft[kj] == 1) kt = ft[kj];
    if (kt == 0) {
      const int32_t C = fc[kj];
      for (int x = 0; x < W; x++) {
        const int32_t s = 2 * x + 1 - C;
        const int32_t qx = ((C + ((s * invc) >> 12)) & ~1) | 1;
        CS[x] = s * fs[kj] >= 0;
        CQ[x] = qx;
        CF[x] = (qx - C) * fs[kj] < 0;
      }
    }
  }
  int cur = 0;
  lightRow(0, 0);
  for (int y = 0; y < H; y++) {
    const int32_t Y = 2 * y + 1;
    bool rowS = false, rowF = false;
    int32_t rowQ = 0;
    if (kt == 1) {
      const int32_t C = fc[kj];
      const int32_t s = Y - C;
      rowQ = ((C + ((s * invc) >> 12)) & ~1) | 1;
      rowS = s * fs[kj] >= 0;
      rowF = (rowQ - C) * fs[kj] < 0;
    }
    // the light behind the paper: worked out on even rows, odd rows halfway between their neighbours
    const int odd = y & 1;
    int oa = cur;
    int ob = cur;
    if (odd && y + 1 < H) {
      ob = cur ^ 1;
      lightRow(y + 1, ob);
    }
    const int32_t* la = L + oa * 3 * W;
    const int32_t* lb = L + ob * 3 * W;
    for (int x = 0; x < W; x++) {
      const int32_t X = 2 * x + 1;
      int32_t br = odd ? (la[x] + lb[x]) >> 1 : la[x];
      int32_t bg = odd ? (la[W + x] + lb[W + x]) >> 1 : la[W + x];
      int32_t bb = odd ? (la[2 * W + x] + lb[2 * W + x]) >> 1 : la[2 * W + x];
      if (br > 255) br = 255;
      if (bg > 255) bg = 255;
      if (bb > 255) bb = 255;
      // the paper in front of it, 255 a layer, and the layers seen edge-on counted again for their slant
      int32_t n = 0;
      int32_t ti = 0;
      int32_t glow = 0;
      if (ph == 0)
        n = P[y * W + x];
      else if (kt == 0) {
        // a fold down the width: the stay and the flap's image depend only on the column
        if (CS[x]) n = LM[y * W + x];
        if (CF[x]) {
          const int32_t f = lay(kj, CQ[x], Y);
          if (f) n += (f * inva) >> 12;
        }
      } else if (kt == 1) {
        // a fold across the height: on the row
        if (rowS) n = LM[y * W + x];
        if (rowF) {
          const int32_t f = lay(kj, X, rowQ);
          if (f) n += (f * inva) >> 12;
        }
      } else if (ph == 1 || ph == 3) {
        const int j = k - 1;
        const int32_t t = ft[j];
        const int32_t C = fc[j];
        int32_t s, qx = X, qy = Y;
        if (t == 0) {
          s = X - C;
          qx = C + ((s * invc) >> 12);
        } else if (t == 1) {
          s = Y - C;
          qy = C + ((s * invc) >> 12);
        } else if (t == 2) {
          s = X - Y - C;
          const int32_t d = ((invc - 4096) * s) >> 13;
          qx = X + d;
          qy = Y - d;
        } else {
          s = X + Y - C;
          const int32_t d = ((invc - 4096) * s) >> 13;
          qx = X + d;
          qy = Y + d;
        }
        if (s * fs[j] >= 0) n = lay(j, X, Y);
        qx = (qx & ~1) | 1;
        qy = (qy & ~1) | 1;
        if (side(j, qx, qy) < 0) {
          const int32_t f = lay(j, qx, qy);
          if (f) n += (f * inva) >> 12;
        }
      } else if (ph == 2) {
        const int32_t l = lay(nf, X, Y);
        if (l) {
          const int32_t c = cutCover(X, Y);
          n = (l * (256 - c)) >> 8;
          if (seam) {
            const int32_t g = 256 - (c > 128 ? c - 128 : 128 - c) * 2;
            if (g > 0) glow = (g * seam) >> 8;
          }
        }
        if (drop >= 0 && palpha) {
          const int32_t yy = y * 16 - drop;
          if (yy >= 0) {
            const int32_t Y2 = 2 * (yy >> 4) + 1;
            const int32_t l2 = lay(nf, X, Y2);
            if (l2) {
              const int32_t c2v = cutCover(X, Y2);
              n += (((l2 * c2v) >> 8) * palpha) >> 8;
            }
          }
        }
      } else {
        // two sheets sliding down, the old one out and the new one in
        const int32_t yo = y - offO;
        const int32_t yn = y - offN;
        if (yo >= 0 && yo < H) {
          n = Q[yo * W + x];
          ti = 3 * 513;
        }
        if (yn >= 0 && yn < H) {
          const int32_t m = P[yn * W + x];
          if (m) {
            n += m;
            ti = 0;
          }
        }
      }
      const int p = (y * W + x) * 3;
      if (n == 0 && glow == 0) {
        OUT[p] = (uint8_t)br;
        OUT[p + 1] = (uint8_t)bg;
        OUT[p + 2] = (uint8_t)bb;
        continue;
      }
      int32_t e16 = (n * 257) >> 12;
      if (e16 > 512) e16 = 512;
      // backlit paper: the light through the paper's tint and its layers
      int32_t r = (br * TT[ti + e16]) >> 16;
      int32_t g = (bg * TT[ti + 513 + e16]) >> 16;
      int32_t b = (bb * TT[ti + 1026 + e16]) >> 16;
      if (glow) {
        r += ((255 - r) * glow) >> 8;
        g += ((255 - g) * glow) >> 8;
        b += ((255 - b) * glow) >> 8;
      }
      OUT[p] = (uint8_t)r;
      OUT[p + 1] = (uint8_t)g;
      OUT[p + 2] = (uint8_t)b;
    }
    if (odd && y + 1 < H) cur ^= 1;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &pleatK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &foldsK, 1.0f, 5.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &strokeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &paperK, -1.0f, 1.0f, 2.0f / 48.0f);
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
  render();
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = (row + x) * 3;
      PFCanvas::setPixel(x, y, OUT[p], OUT[p + 1], OUT[p + 2]);
    }
  }
  PFCanvas::present();
}
}  // namespace OneCut
