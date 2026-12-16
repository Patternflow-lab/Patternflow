// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Direct Carving
// Author:  patternflow-lab
// Lineage: original, pattern round 542; in direct carving there is no model to copy, so the carver reads the form out of the block as the waste comes off, and each tool leaves its own surface until the next one takes it away
// Twin:    incoming/pattern-study/patterns/direct-carving.js (the JavaScript is the source of truth)
//
// The device's copy of Direct Carving, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. Each LED keeps five bytes: how deep the
// chisels have cut, the form's surface, the distance to the hole, the phase
// of the veins and the polish. A new block's form is worked out a few rows a
// tick while the old piece is away. The carvers move 30 times a second; a
// blow is one look along a row or a column for work and one small stamp of
// at most 13 by 13 LEDs. A frame takes the surface at each LED as the less of
// the cut and the form, lights it from its four neighbours through a table,
// and lays the chips and the chisels over it. No libm call runs after
// setup(), nothing is allocated after it, and the per-LED maps come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace DirectCarving {
const char* NAME = "Direct Carving";
const char* const KNOB_LABELS[4] = {"Form", "Blocks", "Bite", "Polish"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int32_t BD = 255;
constexpr int MAXB = 6;
constexpr int MAXP = 160;
constexpr int32_t TQ = 16;
static const int8_t LAYN[5] = {1, 2, 3, 4, 6};
static const int16_t LAYS[5][6][4] = {
    {{0, 0, 64, 128}},
    {{0, 0, 64, 64}, {0, 64, 64, 64}},
    {{0, 0, 64, 64}, {0, 64, 32, 64}, {32, 64, 32, 64}},
    {{0, 0, 32, 64}, {32, 0, 32, 64}, {0, 64, 32, 64}, {32, 64, 32, 64}},
    {{0, 0, 32, 43}, {32, 0, 32, 43}, {0, 43, 32, 42}, {32, 43, 32, 42}, {0, 85, 32, 43}, {32, 85, 32, 43}},
};
static const int32_t STONE[6][9] = {
    {222, 218, 208, 104, 112, 128, 190, 9, 0},
    {204, 124, 106, 242, 214, 196, 170, 7, 0},
    {54, 110, 82, 170, 210, 178, 190, 11, 0},
    {216, 186, 134, 150, 108, 66, 150, 5, 1},
    {190, 132, 78, 228, 178, 118, 140, 4, 1},
    {50, 50, 58, 226, 224, 228, 220, 8, 0},
};
constexpr int32_t NS = 6;
constexpr int STG_FETCH = 0, STG_LOWER = 1, STG_PITCH = 2, STG_CLAWA = 3, STG_CLAWB = 4, STG_FLAT = 5, STG_RUB = 6, STG_SHOW = 7, STG_LIFT = 8;

// knobs, opening where the Lab opens them
float formK = 0.0f;
float blocksK = 2.0f;
float biteK = 0.0f;
float polishK = 0.06f;

static int32_t SIN[1024];
static int32_t SQ1[1025];
static int32_t VT[2][256];
static int32_t SHADE[256], SPEC[256], BEAM[64];
constexpr int32_t SUNT = 9000;
static bool tabled = false;

static uint8_t *RM = nullptr, *TM = nullptr, *HM = nullptr, *PM = nullptr, *FM = nullptr, *GM = nullptr, *TB = nullptr;
static uint8_t *BG = nullptr, *FB = nullptr, *SB = nullptr;
static int16_t* SR = nullptr;
static int8_t* CELL = nullptr;

static int init = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, lay = -1, nb = 0, sunt = 1500, clk = 0, dust = 0;
// the yard, one entry a block
static int32_t cx[MAXB], cy[MAXB], cw[MAXB], ch[MAXB], bx[MAXB], by[MAXB], bw[MAXB], bh[MAXB];
static int32_t fy[MAXB], sy[MAXB], kx0[MAXB], kx1[MAXB];
static int32_t stg[MAXB], tm[MAXB], cd[MAXB], miss[MAXB], gy[MAXB], stone[MAXB], seed[MAXB], kind[MAXB];
static int32_t mx[MAXB * 3], my[MAXB * 3], rx[MAXB * 3], ry[MAXB * 3], lean[MAXB * 3], tp[MAXB * 3], dc[MAXB * 3], nm[MAXB];
static int32_t hx[MAXB], hy[MAXB], hrx[MAXB], hry[MAXB], ph[MAXB], pin[MAXB], vx[MAXB], vy[MAXB], vamp[MAXB];
static int32_t tx[MAXB], ty[MAXB], tage[MAXB], rux[MAXB], ruy[MAXB], rud[MAXB];
// chips and dust
static int8_t ps[MAXP], psz[MAXP];
static int32_t px[MAXP], py[MAXP], pvx[MAXP], pvy[MAXP], pl[MAXP], pland[MAXP];
static uint8_t pr[MAXP], pg[MAXP], pb[MAXP];
static int32_t pn = 0;

static int32_t isqrt(int32_t v) {
  if (v <= 0) return 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)v)) & ~1), res = 0;
  while (bit) {
    if (v >= res + bit) {
      v -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t hsh(int32_t i, int32_t j, int32_t sd) {
  uint32_t h = (uint32_t)i * 374761393u + (uint32_t)j * 668265263u + (uint32_t)sd * 1274126177u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return (int32_t)((h ^ (h >> 16)) & 255u);
}

static int32_t vnoise(int32_t x, int32_t y, int sh, int32_t sd) {
  const int32_t ix = x >> sh, iy = y >> sh, m = (1 << sh) - 1;
  const int32_t wx = ((x & m) << 8) >> sh, wy = ((y & m) << 8) >> sh;
  const int32_t a = hsh(ix, iy, sd), b = hsh(ix + 1, iy, sd), c = hsh(ix, iy + 1, sd), d = hsh(ix + 1, iy + 1, sd);
  const int32_t top = a * 256 + (b - a) * wx, bot = c * 256 + (d - c) * wx;
  return (top * 256 + (bot - top) * wy) >> 16;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int i = 0; i <= 1024; i++) SQ1[i] = isqrt((1024 - i) * 64);
  static const int32_t PK[4][2] = {{30, 9}, {118, 16}, {176, 6}, {214, 11}};
  for (int i = 0; i < 256; i++) {
    int32_t v = 0;
    for (int k = 0; k < 4; k++) {
      int32_t d = i - PK[k][0];
      if (d < 0) d = -d;
      const int32_t e = 256 - (d * 256) / PK[k][1];
      if (e > v) v = e;
    }
    VT[0][i] = v;
    const int32_t sv = (SIN[(i * 8) & 1023] + 16384) >> 7;
    const int32_t bv = ((sv * sv) >> 8) + (v >> 2);
    VT[1][i] = bv > 256 ? 256 : bv;
  }
  for (int i = 0; i < 256; i++) {
    int32_t l = 196 + (((i - 128) * 300) >> 8);
    if (l < 60) l = 60 + ((l - 60) >> 2);
    if (l > 330) l = 330 + ((l - 330) >> 2);
    SHADE[i] = l < 30 ? 30 : l;
    int32_t d = i - 176;
    if (d < 0) d = -d;
    SPEC[i] = d < 40 ? ((40 - d) * (40 - d) * 150) / 1600 : 0;
  }
  for (int k = 0; k < 64; k++) BEAM[k] = SIN[k * 8] >> 6;
  tabled = true;
}

// the surface the carver is cutting towards at one LED, with the Form knob on it
static int32_t tgt(int p) {
  int32_t t = TM[p];
  if (t >= BD) return BD;
  if (k1 < 0) {
    t -= ((t % TQ) * -k1) >> 8;
  } else if (k1 > 0) {
    const int32_t hr = (k1 * 120) >> 8;
    const int32_t h = HM[p];
    if (h < hr) return BD;
    const int32_t e = hr + 28 - h;
    if (e > 0) {
      t += (e * e * hr) >> 11;
      if (t > BD - 1) t = BD - 1;
    }
  }
  return t;
}

static bool bankAt(int32_t x, int32_t y, int32_t x0, int32_t x1, int32_t lw, int32_t th, int32_t syy, int32_t fyy) {
  return y >= syy && y < fyy && x >= x0 && x <= x1 && (y < syy + th || x < x0 + lw || (x > x1 - lw - 2 && x <= x1 - 2));
}

// the wall, the floor and the bankers
static void background() {
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      const int32_t n = vnoise(x, y, 3, 7) + (vnoise(x, y, 1, 9) >> 2) - 160;
      const int32_t l = 256 - x - (y >> 1);
      BG[q] = (uint8_t)(((92 * l) >> 8) + (n >> 4));
      BG[q + 1] = (uint8_t)(((106 * l) >> 8) + (n >> 4));
      BG[q + 2] = (uint8_t)(((118 * l) >> 8) + (n >> 4));
      CELL[y * W + x] = -1;
    }
  for (int b = 0; b < nb; b++) {
    const int32_t c0 = cx[b], c1 = cy[b], cww = cw[b], chh = ch[b];
    const int32_t fl = chh >> 4, sh = chh >> 3;
    const int32_t fyy = c1 + chh - fl, syy = fyy - sh;
    fy[b] = fyy;
    sy[b] = syy;
    for (int y = c1; y < c1 + chh; y++)
      for (int x = c0; x < c0 + cww; x++) CELL[y * W + x] = (int8_t)b;
    // the floor boards
    for (int y = fyy; y < c1 + chh; y++)
      for (int x = c0; x < c0 + cww; x++) {
        const int q = (y * W + x) * 3;
        const int32_t g = ((hsh(x >> 3, y, 3) & 15) - 8) + (y == fyy ? 22 : 0) - ((y - fyy) * 6);
        BG[q] = (uint8_t)(84 + g);
        BG[q + 1] = (uint8_t)(66 + g);
        BG[q + 2] = (uint8_t)(50 + g);
      }
    // the banker: a slab on two legs, and its shadow on the wall
    const int32_t bw0 = (((cww * 170) >> 8) & ~1) + 6;
    const int32_t x0 = c0 + ((cww - bw0) >> 1), x1 = x0 + bw0 - 1;
    kx0[b] = x0;
    kx1[b] = x1;
    const int32_t sd = cww >> 4, lw = 1 + (cww >> 5), th = 2 + (chh >> 6);
    for (int y = syy; y < fyy; y++)
      for (int x = x0; x <= x1 + sd; x++) {
        if (x >= c0 + cww) continue;
        const int q = (y * W + x) * 3;
        if (bankAt(x, y, x0, x1, lw, th, syy, fyy)) {
          const int32_t g = y == syy ? 34 : y < syy + th ? 8 : (x == x0 || x == x1 - lw - 1 ? 10 : -10);
          BG[q] = (uint8_t)(116 + g);
          BG[q + 1] = (uint8_t)(78 + g);
          BG[q + 2] = (uint8_t)(46 + g);
        } else if (bankAt(x - sd, y - sd, x0, x1, lw, th, syy, fyy)) {
          BG[q] = (uint8_t)((BG[q] * 9) >> 4);
          BG[q + 1] = (uint8_t)((BG[q + 1] * 9) >> 4);
          BG[q + 2] = (uint8_t)((BG[q + 2] * 9) >> 4);
        }
      }
  }
}

static void setLayout(int32_t l) {
  lay = l;
  nb = LAYN[l];
  for (int b = 0; b < nb; b++) {
    cx[b] = LAYS[l][b][0];
    cy[b] = LAYS[l][b][1];
    cw[b] = LAYS[l][b][2];
    ch[b] = LAYS[l][b][3];
    stone[b] = -1;
  }
  background();
}

static int32_t newFlip = 1, newW16 = 0, newM = 0;
static void setMass(int i, int32_t mxx, int32_t myy, int32_t rxx, int32_t ryy, int32_t ln, int32_t tpp, int32_t dcc) {
  const int k = newM + i;
  mx[k] = newFlip > 0 ? mxx : newW16 - mxx;
  my[k] = myy;
  rx[k] = rxx;
  ry[k] = ryy;
  lean[k] = ln * newFlip;
  tp[k] = tpp;
  dc[k] = dcc;
}
static inline int32_t jit() { return rndi(33) - 16; }

// a new block for cell b: its size, stone and the form inside it
static void newBlock(int b) {
  const int32_t cww = cw[b], chh = ch[b];
  const int32_t w = (((cww * 168) >> 8) & ~1) - (rndi(3) << 1);
  const int32_t top = chh / 10;
  const int32_t h = sy[b] - cy[b] - top - rndi(1 + (chh >> 4));
  bw[b] = w;
  bh[b] = h;
  bx[b] = cx[b] + ((cww - w) >> 1) + rndi(3) - 1;
  by[b] = sy[b] - h;
  // a stone not standing in the yard already, and not the one just finished here
  int32_t st = rndi(NS);
  for (int k = 0; k < NS; k++) {
    bool used = st == stone[b];
    for (int o = 0; o < nb; o++)
      if (o != b && stone[o] == st) used = true;
    if (!used) break;
    st = (st + 1) % NS;
  }
  stone[b] = st;
  seed[b] = (int32_t)(rnd32() & 65535u);
  // the veins: marbles at any angle and swirled, the layered stones nearly level
  const int32_t banded = STONE[st][8];
  int32_t a;
  if (banded) a = 256 + rndi(60) - 30;
  else a = rndi(1024);
  const int32_t f = banded ? 6 : 2 + rndi(3);
  vx[b] = (SIN[(a + 256) & 1023] * f) >> 12;
  vy[b] = (SIN[a & 1023] * f) >> 12;
  vamp[b] = banded ? 20 + rndi(24) : 40 + rndi(50);
  // the form: a plinth and up to three masses
  int32_t p7 = h / 7;
  if (p7 < 3) p7 = 3;
  ph[b] = p7;
  pin[b] = (w >> 3) + rndi(2);
  const int32_t fh = (h - p7) * 16, w16 = w * 16;
  const int32_t kd = rndi(4);
  kind[b] = kd;
  newFlip = rndi(2) ? -1 : 1;
  newW16 = w16;
  newM = b * 3;
  const int m = b * 3;
  if (kd == 0) {
    // a head: one egg on a short neck
    const int32_t j1 = jit(), j2 = jit(), j3 = jit(), j4 = jit();
    const int32_t ln = rndi(41) - 20;
    const int32_t tpp = (w16 * (20 + rndi(20))) >> 8;
    setMass(0, (w16 >> 1) + ((w16 * j1) >> 9), (fh * (140 + j2)) >> 8, (w16 * (100 + j3)) >> 8, (fh * (112 + j4)) >> 8, ln, tpp, 2);
    setMass(1, w16 >> 1, (fh * 240) >> 8, (w16 * 44) >> 8, (fh * 34) >> 8, 0, 0, 10);
    nm[b] = 2;
    hx[b] = mx[m];
    hy[b] = my[m] + (ry[m] >> 3);
    hrx[b] = (rx[m] * 115) >> 8;
    hry[b] = (ry[m] * 90) >> 8;
  } else if (kd == 1) {
    // a bird: a tall leaning taper with a small head
    const int32_t rxx = (w16 * (52 + jit())) >> 8, ryy = (fh * 120) >> 8;
    const int32_t ln = 40 + rndi(50);
    const int32_t mx0 = (w16 >> 1) - ((ln * ryy) >> 10), my0 = (fh * 134) >> 8;
    setMass(0, mx0, my0, rxx, ryy, ln, (rxx * 150) >> 8, 2);
    // the head sits on the top of the body, a little forward along the lean
    const int32_t hdy = -((ryy * 220) >> 8);
    setMass(1, mx0 + ((ln * hdy) >> 8) - ((w16 * 14) >> 8), my0 + hdy, (w16 * 40) >> 8, (w16 * 28) >> 8, 0, 0, 4);
    nm[b] = 2;
    hx[b] = mx[m] + ((lean[m] * ((ryy * 96) >> 8)) >> 8);
    hy[b] = my[m] + ((ryy * 96) >> 8);
    hrx[b] = (rxx * 110) >> 8;
    hry[b] = (ryy * 90) >> 8;
  } else if (kd == 2) {
    // two masses, the small one leaning on the big one
    const int32_t j1 = jit(), j2 = jit(), j3 = jit();
    setMass(0, (w16 >> 1) + ((w16 * j1) >> 9), (fh * 178) >> 8, (w16 * (106 + j2)) >> 8, (fh * (78 + j3)) >> 8, 0, (w16 * 16) >> 8, 6);
    const int32_t j4 = jit(), j5 = jit(), j6 = jit();
    const int32_t ln = rndi(41) - 20;
    setMass(1, (w16 >> 1) + ((w16 * (30 + j4)) >> 8), (fh * 78) >> 8, (w16 * (64 + j5)) >> 8, (fh * (62 + j6)) >> 8, ln, 0, 2);
    nm[b] = 2;
    hx[b] = mx[m] - ((w16 * 30) >> 8) * newFlip;
    hy[b] = my[m];
    hrx[b] = (rx[m] * 90) >> 8;
    hry[b] = (ry[m] * 110) >> 8;
  } else {
    // a reclining form: hips, a raised knee and a small head
    const int32_t j1 = jit(), j2 = jit();
    setMass(0, (w16 * 82) >> 8, (fh * 184) >> 8, (w16 * (76 + j1)) >> 8, (fh * (66 + j2)) >> 8, 0, 0, 4);
    const int32_t j3 = jit(), j4 = jit();
    const int32_t ln = -(20 + rndi(30));
    setMass(1, (w16 * 180) >> 8, (fh * 150) >> 8, (w16 * (62 + j3)) >> 8, (fh * (100 + j4)) >> 8, ln, (w16 * 10) >> 8, 2);
    setMass(2, (w16 * 66) >> 8, (fh * 92) >> 8, (w16 * 34) >> 8, (w16 * 34) >> 8, 0, 0, 8);
    nm[b] = 3;
    hx[b] = newFlip > 0 ? (w16 * 132) >> 8 : w16 - ((w16 * 132) >> 8);
    hy[b] = (fh * 190) >> 8;
    hrx[b] = (w16 * 34) >> 8;
    hry[b] = (fh * 40) >> 8;
  }
  gy[b] = 0;
}

// one row of a new block's maps: the form, the hole and the veins
static void genRow(int b, int32_t y) {
  const int32_t w = bw[b], h = bh[b], m = b * 3, p7 = ph[b], pn0 = pin[b], sd = seed[b];
  const int32_t Y = y * 16 + 8;
  for (int32_t x = 0; x < w; x++) {
    const int p = (by[b] + y) * W + bx[b] + x;
    const int32_t X = x * 16 + 8;
    int32_t t = BD;
    if (y >= h - p7 && x >= pn0 && x < w - pn0) t = 8;
    for (int i = 0; i < nm[b]; i++) {
      const int32_t dy = Y - my[m + i], ryy = ry[m + i];
      const int32_t xc = mx[m + i] + ((lean[m + i] * dy) >> 8);
      int32_t rxx = rx[m + i] + (tp[m + i] * dy) / ryy;
      if (rxx < 16) rxx = 16;
      const int32_t du = ((X - xc) << 8) / rxx, dv = (dy << 8) / ryy;
      if (du <= -256 || du >= 256 || dv <= -256 || dv >= 256) continue;
      const int32_t n2 = du * du + dv * dv;
      if (n2 >= 65536) continue;
      const int32_t mr = rxx < ryy ? rxx : ryy;
      const int32_t z = dc[m + i] + ((((mr * 58) >> 8) * (256 - SQ1[n2 >> 6])) >> 8);
      if (z < t) t = z;
    }
    if (t > BD - 1 && t != BD) t = BD - 1;
    TM[p] = (uint8_t)t;
    int32_t hv = 255;
    if (t < BD) {
      const int32_t du = ((X - hx[b]) << 7) / hrx[b], dv = ((Y - hy[b]) << 7) / hry[b];
      const int32_t n2 = du * du + dv * dv;
      hv = n2 >= 65025 ? 255 : isqrt(n2);
    }
    HM[p] = (uint8_t)hv;
    const int32_t turb = vnoise(x, y, 4, sd) + (vnoise(x, y, 3, sd + 1) >> 1);
    PM[p] = (uint8_t)((((x * vx[b] + y * vy[b]) >> 2) + ((turb * vamp[b]) >> 8)) & 255);
    GM[p] = (uint8_t)(hsh(x, y, sd + 3) & 31);
    RM[p] = 0;
    FM[p] = 0;
  }
}

// chips and dust
static void spawn(int8_t k, int32_t x, int32_t y, int32_t vx0, int32_t vy0, int32_t life, int32_t land, int32_t r, int32_t g, int32_t b, int8_t sz) {
  int32_t i = pn;
  for (int c0 = 0; c0 < MAXP; c0++) {
    const int32_t c = (pn + c0) % MAXP;
    if (!ps[c]) {
      i = c;
      break;
    }
  }
  pn = (i + 1) % MAXP;
  ps[i] = k;
  px[i] = x;
  py[i] = y;
  pvx[i] = vx0;
  pvy[i] = vy0;
  pl[i] = life;
  pland[i] = land;
  pr[i] = (uint8_t)r;
  pg[i] = (uint8_t)g;
  pb[i] = (uint8_t)b;
  psz[i] = sz;
}

// how deep the carver means to go at this stage
static int32_t goal(int p, int s) {
  const int32_t t = tgt(p);
  if (t >= BD) return BD;
  int32_t g = t;
  if (s == STG_PITCH) g = t - 10 - (((k3 + 256) * 10) >> 9);
  else if (s == STG_CLAWA) g = t - 3;
  else if (s == STG_CLAWB) g = t - 2;
  return g < 0 ? 0 : g;
}

// look along one row or column from a side for the first LED with work left; -1 if none
static int32_t scan(int b, int s) {
  const int32_t w = bw[b], h = bh[b], x0 = bx[b], y0 = by[b];
  const int32_t mode = rndi(4);
  if (mode < 2) {
    const int32_t y = rndi(h);
    for (int32_t k = 0; k < w; k++) {
      const int32_t x = mode ? w - 1 - k : k;
      const int p = (y0 + y) * W + x0 + x;
      if (RM[p] < goal(p, s)) return (mode << 16) | (y << 8) | x;
    }
  } else {
    const int32_t x = rndi(w);
    for (int32_t k = 0; k < h; k++) {
      const int32_t y = mode == 2 ? k : h - 1 - k;
      const int p = (y0 + y) * W + x0 + x;
      if (RM[p] < goal(p, s)) return (mode << 16) | (y << 8) | x;
    }
  }
  return -1;
}

// every LED of the block, for the last of the work
static int32_t sweep(int b, int s) {
  const int32_t w = bw[b], h = bh[b], x0 = bx[b], y0 = by[b];
  for (int32_t y = 0; y < h; y++)
    for (int32_t x = 0; x < w; x++) {
      const int p = (y0 + y) * W + x0 + x;
      if (RM[p] < goal(p, s)) return (4 << 16) | (y << 8) | x;
    }
  return -1;
}

// a point chisel's blow: a flake, deepest in the middle, comes off
static void flake(int b, int32_t x, int32_t y, int32_t mode) {
  const int32_t w = bw[b], h = bh[b], x0 = bx[b], y0 = by[b];
  const int32_t r = 2 + (((k3 + 256) * 3) >> 9) + rndi(2);
  // the blow lands a little inside the edge it found
  const int32_t sh = (r * 2) / 3;
  if (mode == 0) x += sh;
  else if (mode == 1) x -= sh;
  else if (mode == 2) y += sh;
  else if (mode == 3) y -= sh;
  const int32_t r2 = r * r * 256;
  const int32_t sd = (int32_t)(rnd32() & 1023u);
  const int32_t amp = 120 + (((k3 + 256) * 100) >> 9);
  int cut = 0;
  for (int32_t yy = y - r - 1; yy <= y + r + 1; yy++) {
    if (yy < 0 || yy >= h) continue;
    for (int32_t xx = x - r - 1; xx <= x + r + 1; xx++) {
      if (xx < 0 || xx >= w) continue;
      const int32_t dx = xx - x, dy = yy - y;
      const int32_t rr = (r2 * (176 + (hsh(xx >> 1, yy >> 1, sd) >> 1))) >> 8;
      const int32_t d2 = (dx * dx + dy * dy) * 256;
      if (d2 >= rr) continue;
      const int p = (y0 + yy) * W + x0 + xx;
      const int32_t g = goal(p, STG_PITCH);
      const int32_t r0 = RM[p];
      if (r0 >= g) continue;
      int32_t nr = r0 + (amp * (rr - d2)) / rr + 2;
      // the waste comes off whole: what is left behind a deep cut breaks away with it
      if (g >= BD) {
        nr += nr - r0;
        if (nr > 150) nr = BD;
      }
      if (nr > g) nr = g;
      RM[p] = (uint8_t)nr;
      cut++;
    }
  }
  tx[b] = x0 + x;
  ty[b] = y0 + y;
  tage[b] = 0;
  if (cut) {
    // a big flake raises a cloud, a small chip hardly any
    dust += 3 + (((k3 + 256) * 14) >> 9);
    if (dust > 400) dust = 400;
    const int32_t* st = STONE[stone[b]];
    const int32_t wr = (st[0] + 236) >> 1, wg = (st[1] + 232) >> 1, wb = (st[2] + 224) >> 1;
    const int32_t n = 1 + rndi(2 + ((k3 + 256) >> 7));
    int32_t out;
    if (mode == 0) out = -1;
    else if (mode == 1) out = 1;
    else out = rndi(2) ? 1 : -1;
    for (int i = 0; i < n; i++) {
      const int32_t sp = 60 + rndi(80 + ((k3 + 256) >> 1));
      const int32_t v0 = out * sp + rndi(41) - 20;
      const int32_t v1 = -(80 + rndi(160));
      const int32_t ld = rndi(4);
      const int8_t sz = (k3 > 64 && rndi(2)) ? 2 : 1;
      spawn(1, (x0 + x) * 256 + 128, (y0 + y) * 256 + 128, v0, v1, 0, ld, wr, wg, wb, sz);
    }
    const int32_t dn = 1 + rndi(2);
    for (int i = 0; i < dn; i++) {
      const int32_t ax = (x0 + x) * 256 + rndi(512) - 128;
      const int32_t ay = (y0 + y) * 256 + rndi(512) - 128;
      const int32_t v0 = rndi(41) - 20;
      const int32_t v1 = -(10 + rndi(20));
      const int32_t life = 40 + rndi(30);
      spawn(3, ax, ay, v0, v1, life, 0, wr, wg, wb, 1);
    }
  }
}

// a tooth or flat chisel's stroke: it planes a short band, the tooth chisel leaving grooves
static void stroke(int b, int32_t x, int32_t y, int s) {
  const int32_t w = bw[b], h = bh[b], x0 = bx[b], y0 = by[b];
  const bool flat = s == STG_FLAT;
  // the tooth chisel runs down-right on its first pass and up-right across it; the flat one level
  const int32_t dy = flat ? 0 : s == STG_CLAWA ? 1 : -1;
  const int32_t len = 3 + ((k3 + 256) >> 8) + rndi(2), wid = flat ? 2 : 1 + ((k3 + 256) >> 8);
  const int32_t ox = x + (flat ? 0 : 1), oy = y + (flat ? 0 : dy);
  for (int32_t yy = oy - len - wid; yy <= oy + len + wid; yy++) {
    if (yy < 0 || yy >= h) continue;
    for (int32_t xx = ox - len - wid; xx <= ox + len + wid; xx++) {
      if (xx < 0 || xx >= w) continue;
      const int32_t ex = xx - ox, ey = yy - oy;
      int32_t a, c;
      if (flat) {
        a = ex;
        c = ey;
      } else {
        a = ex + ey * dy;
        c = ey - ex * dy;
      }
      if (a < 0) a = -a;
      if (c < 0) c = -c;
      if (a > len * (flat ? 1 : 2) || c > wid * (flat ? 1 : 2)) continue;
      const int p = (y0 + yy) * W + x0 + xx;
      const int32_t t = tgt(p);
      int32_t g = goal(p, s);
      if (t >= BD) continue;
      // the teeth: every third diagonal is cut a step deeper
      if (!flat) {
        const int32_t gv = dy > 0 ? (xx + x0) - (yy + y0) : (xx + x0) + (yy + y0);
        const int32_t sp = 3 + ((k3 + 256) >> 8);
        if (((gv % sp) + sp) % sp == 0) g += 2;
        if (g > t) g = t;
      }
      if (RM[p] < g) RM[p] = (uint8_t)g;
    }
  }
  tx[b] = x0 + x;
  ty[b] = y0 + y;
  tage[b] = 0;
  const int32_t* st = STONE[stone[b]];
  if (rndi(3) == 0) {
    const int32_t v0 = rndi(31) - 15;
    const int32_t v1 = -(8 + rndi(16));
    const int32_t life = 30 + rndi(20);
    spawn(3, (x0 + x) * 256 + 128, (y0 + y) * 256 + 128, v0, v1, life, 0, (st[0] + 236) >> 1, (st[1] + 232) >> 1, (st[2] + 224) >> 1, 1);
  }
  if (!flat && rndi(2) == 0) {
    const int32_t v0 = rndi(121) - 60;
    const int32_t v1 = -(40 + rndi(80));
    const int32_t ld = rndi(4);
    spawn(1, (x0 + x) * 256 + 128, (y0 + y) * 256 + 128, v0, v1, 0, ld, (st[0] + 236) >> 1, (st[1] + 232) >> 1, (st[2] + 224) >> 1, 1);
  }
}

// the end of the finishing, by the Polish knob
static int lastStage() { return k4 < -128 ? STG_CLAWB : k4 < -32 ? STG_FLAT : STG_RUB; }

static void blockTick(int b) {
  const int s = stg[b];
  tage[b]++;
  if (s == STG_FETCH) {
    const int32_t rows = 2 + (bh[b] >> 4);
    for (int32_t k = 0; k < rows && gy[b] < bh[b]; k++) genRow(b, gy[b]++);
    if (gy[b] >= bh[b]) {
      stg[b] = STG_LOWER;
      tm[b] = 30;
    }
    return;
  }
  if (s == STG_LOWER) {
    if (--tm[b] <= 0) {
      stg[b] = STG_PITCH;
      cd[b] = 6;
      miss[b] = 0;
    }
    return;
  }
  if (s == STG_SHOW) {
    if (--tm[b] <= 0) {
      stg[b] = STG_LIFT;
      tm[b] = 30;
    }
    return;
  }
  if (s == STG_LIFT) {
    if (--tm[b] <= 0) {
      newBlock(b);
      stg[b] = STG_FETCH;
    }
    return;
  }
  if (s == STG_RUB) {
    // the rubbing stone goes along the rows of the form, two LEDs a tick
    const int32_t w = bw[b], h = bh[b], x0 = bx[b], y0 = by[b];
    for (int k = 0; k < 2; k++) {
      // skip ahead over what is not stone
      int32_t guard = w * 2;
      while (guard-- > 0) {
        const int p = (y0 + ruy[b]) * W + x0 + rux[b];
        if (tgt(p) < BD) break;
        rux[b] += rud[b];
        if (rux[b] < 0 || rux[b] >= w) {
          rud[b] = -rud[b];
          rux[b] += rud[b];
          ruy[b] += 3;
          if (ruy[b] >= h) break;
        }
      }
      if (ruy[b] >= h) {
        stg[b] = STG_SHOW;
        tm[b] = 150 + rndi(150);
        return;
      }
      const int32_t rxx = rux[b], ryy = ruy[b];
      for (int32_t yy = ryy - 2; yy <= ryy + 2; yy++) {
        if (yy < 0 || yy >= h) continue;
        for (int32_t xx = rxx - 2; xx <= rxx + 2; xx++) {
          if (xx < 0 || xx >= w) continue;
          const int32_t dx = xx - rxx, dy = yy - ryy;
          if (dx * dx + dy * dy > 6) continue;
          const int p = (y0 + yy) * W + x0 + xx;
          const int32_t t = tgt(p);
          if (t >= BD) continue;
          if (RM[p] < t) RM[p] = (uint8_t)t;
          const int32_t f = FM[p] + 48;
          FM[p] = (uint8_t)(f > 255 ? 255 : f);
        }
      }
      rux[b] += rud[b];
      if (rux[b] < 0 || rux[b] >= w) {
        rud[b] = -rud[b];
        rux[b] += rud[b];
        ruy[b] += 3;
      }
    }
    tx[b] = x0 + rux[b];
    ty[b] = y0 + (ruy[b] < h ? ruy[b] : h - 1);
    return;
  }
  // the chisels
  if (cd[b] > 0) {
    cd[b]--;
    return;
  }
  int32_t hit = -1;
  for (int k = 0; k < 3 && hit < 0; k++) hit = scan(b, s);
  if (hit < 0) {
    miss[b]++;
    if (miss[b] < 8) return;
    hit = sweep(b, s);
    if (hit < 0) {
      // this stage is done
      const int last = lastStage();
      if (s >= last) {
        stg[b] = STG_SHOW;
        tm[b] = 150 + rndi(150);
        return;
      }
      stg[b] = s + 1;
      miss[b] = 0;
      cd[b] = 8;
      if (s + 1 == STG_RUB) {
        rux[b] = 0;
        ruy[b] = 1;
        rud[b] = 1;
      }
      return;
    }
    miss[b] = 4;
  } else {
    miss[b] = 0;
  }
  const int32_t mode = hit >> 16, y = (hit >> 8) & 255, x = hit & 255;
  // where a lot is left the point chisel comes back, whatever the stage
  const int p = (by[b] + y) * W + bx[b] + x;
  if (s == STG_PITCH || goal(p, STG_PITCH) - RM[p] > 6) {
    flake(b, x, y, mode);
    cd[b] = 4 + rndi(4);
  } else {
    stroke(b, x, y, s);
    cd[b] = 2 + rndi(3);
  }
}

static void partTick() {
  for (int i = 0; i < MAXP; i++) {
    const int k = ps[i];
    if (!k) continue;
    if (k == 1) {
      const int32_t oy = py[i] >> 8;
      px[i] += pvx[i];
      py[i] += pvy[i];
      pvy[i] += 26;
      const int32_t x = px[i] >> 8, y = py[i] >> 8;
      if (x < 0 || x >= W || y >= H) {
        ps[i] = 0;
        continue;
      }
      // it lands on the banker or on the floor of its cell
      const int c = y >= 0 ? CELL[y * W + x] : -1;
      if (c >= 0 && pvy[i] > 0) {
        const int32_t syy = sy[c], fyy = fy[c];
        const bool onBank = x >= kx0[c] && x <= kx1[c] && oy < syy && y >= syy - 1;
        const int32_t fl = fyy + (pland[i] & 3);
        if (onBank || y >= fl) {
          ps[i] = 2;
          pl[i] = 400 + rndi(500);
          py[i] = (onBank ? syy - 1 : fl < H ? fl : H - 1) * 256;
        }
      }
    } else if (k == 2) {
      if (--pl[i] <= 0) ps[i] = 0;
    } else {
      px[i] += pvx[i];
      py[i] += pvy[i];
      if (--pl[i] <= 0) ps[i] = 0;
    }
  }
}

static void tick() {
  for (int b = 0; b < nb; b++) blockTick(b);
  partTick();
  dust -= dust >> 6;
  sunt = (sunt + 1) % SUNT;
  clk = (clk + 1) & 1048575;
}

static void reset() {
  init = 0;
  acc = 0;
  k1 = 0;
  k2 = 512;
  k3 = 0;
  k4 = 15;
  lay = -1;
  nb = 0;
  pn = 0;
  sunt = 1500;
  clk = 0;
  dust = 0;
  for (int b = 0; b < MAXB; b++) {
    cx[b] = cy[b] = cw[b] = ch[b] = bx[b] = by[b] = bw[b] = bh[b] = 0;
    fy[b] = sy[b] = kx0[b] = kx1[b] = 0;
    stg[b] = tm[b] = cd[b] = miss[b] = gy[b] = stone[b] = seed[b] = kind[b] = 0;
    nm[b] = hx[b] = hy[b] = hrx[b] = hry[b] = ph[b] = pin[b] = vx[b] = vy[b] = vamp[b] = 0;
    tx[b] = ty[b] = tage[b] = rux[b] = ruy[b] = rud[b] = 0;
  }
  for (int i = 0; i < MAXB * 3; i++) mx[i] = my[i] = rx[i] = ry[i] = lean[i] = tp[i] = dc[i] = 0;
  for (int i = 0; i < MAXP; i++) {
    ps[i] = psz[i] = 0;
    px[i] = py[i] = pvx[i] = pvy[i] = pl[i] = pland[i] = 0;
    pr[i] = pg[i] = pb[i] = 0;
  }
  for (int i = 0; i < NPX; i++) {
    RM[i] = TM[i] = HM[i] = PM[i] = FM[i] = GM[i] = TB[i] = 0;
    SB[i] = 0;
    SR[i] = 0;
    CELL[i] = 0;
  }
}

static bool ready() { return RM && TM && HM && PM && FM && GM && TB && BG && FB && SB && SR && CELL; }

void setup() {
  if (!tabled) tables();
  if (!RM) RM = (uint8_t*)PFMem::alloc(NPX);
  if (!TM) TM = (uint8_t*)PFMem::alloc(NPX);
  if (!HM) HM = (uint8_t*)PFMem::alloc(NPX);
  if (!PM) PM = (uint8_t*)PFMem::alloc(NPX);
  if (!FM) FM = (uint8_t*)PFMem::alloc(NPX);
  if (!GM) GM = (uint8_t*)PFMem::alloc(NPX);
  if (!TB) TB = (uint8_t*)PFMem::alloc(NPX);
  if (!BG) BG = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!SB) SB = (uint8_t*)PFMem::alloc(NPX);
  if (!SR) SR = (int16_t*)PFMem::alloc(NPX * 2);
  if (!CELL) CELL = (int8_t*)PFMem::alloc(NPX);
  if (ready()) reset();
}


static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &formK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &blocksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &biteK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &polishK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(formK, -256, 256);
  k2 = knob256(blocksK, 0, 1024);
  k3 = knob256(biteK, -256, 256);
  k4 = knob256(polishK, -256, 256);
  const int32_t ly = (k2 + 128) >> 8;
  if (!init) {
    init = 1;
    setLayout(ly);
    for (int b = 0; b < nb; b++) {
      newBlock(b);
      for (int32_t y = 0; y < bh[b]; y++) genRow(b, y);
      stg[b] = STG_PITCH;
      cd[b] = 0;
    }
    // the yard has been at work a while: each block part-way through
    int32_t pre[MAXB];
    for (int b = 0; b < MAXB; b++) pre[b] = 0;
    for (int b = 0; b < nb; b++) pre[b] = b == 0 ? 900 : 200 + rndi(1600);
    int32_t most = 0;
    for (int b = 0; b < nb; b++)
      if (pre[b] > most) most = pre[b];
    for (int32_t t = 0; t < most; t++) {
      for (int b = 0; b < nb; b++)
        if (t >= most - pre[b]) blockTick(b);
      dust -= dust >> 6;
      if (t == most - 60)
        for (int i = 0; i < MAXP; i++) ps[i] = 0;
      if (t >= most - 60) partTick();
    }
  }
  if (ly != lay) {
    // another yard: the pieces are cleared and new blocks come in
    setLayout(ly);
    for (int i = 0; i < MAXP; i++) ps[i] = 0;
    for (int b = 0; b < nb; b++) {
      newBlock(b);
      stg[b] = STG_FETCH;
      gy[b] = 0;
    }
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// how far a block hangs above its banker, in LEDs, as it is lowered or lifted
static int32_t liftOf(int b) {
  if (stg[b] == STG_LOWER) {
    const int32_t t = tm[b];
    return ((t * t) * (bh[b] + 8)) / 900;
  }
  if (stg[b] == STG_LIFT) {
    const int32_t t = 30 - tm[b];
    return ((t * t) * (bh[b] + 8)) / 900;
  }
  return 0;
}

static inline uint8_t clamp8(int32_t v) { return (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  memcpy(FB, BG, NPX * 3);
  memset(SB, BD, NPX);
  // where the stone is: the surface depth seen at each LED
  for (int b = 0; b < nb; b++) {
    if (stg[b] == STG_FETCH) continue;
    const int32_t up = liftOf(b);
    const int32_t x0 = bx[b], y0 = by[b], w = bw[b], h = bh[b], top = cy[b];
    // the shadow falls down and to the right, on the wall and the banker of the cell
    const int32_t o = cw[b] >> 4, xr = cx[b] + cw[b], fyb = fy[b];
    for (int32_t y = 0; y < h; y++) {
      const int32_t yy = y0 + y - up;
      if (yy < top) continue;
      for (int32_t x = 0; x < w; x++) {
        const int p = (y0 + y) * W + x0 + x;
        const int32_t t = tgt(p), r = RM[p];
        const int32_t d = r < t ? r : t;
        if (d >= BD) continue;
        const int q = yy * W + x0 + x;
        SB[q] = (uint8_t)d;
        SR[q] = (int16_t)p;
        TB[q] = (uint8_t)t;
        if (x0 + x + o < xr && yy + o < fyb) {
          const int k = (q + o * W + o) * 3;
          FB[k] = (uint8_t)((FB[k] * 9) >> 4);
          FB[k + 1] = (uint8_t)((FB[k + 1] * 9) >> 4);
          FB[k + 2] = (uint8_t)((FB[k + 2] * 9) >> 4);
        }
      }
    }
    // the ropes while it hangs
    if (up > 0) {
      for (int32_t y = top; y < y0 - up; y++)
        for (int k = 0; k < 2; k++) {
          const int32_t x = k ? x0 + w - 3 : x0 + 2;
          const int q = (y * W + x) * 3;
          FB[q] = 168;
          FB[q + 1] = 146;
          FB[q + 2] = 104;
        }
    }
  }
  // the stone, lit from the window at the upper left
  const int32_t gloss = (k4 + 256) >> 1;
  for (int b = 0; b < nb; b++) {
    if (stg[b] == STG_FETCH) continue;
    const int32_t up = liftOf(b), x0 = bx[b], w = bw[b];
    int32_t y0 = by[b] - up;
    if (y0 < cy[b]) y0 = cy[b];
    const int32_t y1 = by[b] + bh[b] - up;
    const int32_t* st = STONE[stone[b]];
    const int32_t* vt = VT[st[8]];
    for (int32_t y = y0; y < y1; y++)
      for (int32_t x = x0; x < x0 + w; x++) {
        const int q = y * W + x;
        const int32_t d = SB[q];
        if (d >= BD) continue;
        const int32_t e = d + 12;
        const int32_t l = x > 0 && SB[q - 1] < BD ? SB[q - 1] : e;
        const int32_t r = x < W - 1 && SB[q + 1] < BD ? SB[q + 1] : e;
        const int32_t u = y > 0 && SB[q - W] < BD ? SB[q - W] : e;
        const int32_t dn = y < H - 1 && SB[q + W] < BD ? SB[q + W] : e;
        int32_t idx = 128 - (((r - l) + (dn - u)) * 5);
        idx = idx < 0 ? 0 : idx > 255 ? 255 : idx;
        const int p = SR[q];
        const int32_t t = TB[q];
        // the body and the veins, sliding as the surface goes deeper
        const int32_t v = (vt[(PM[p] + ((d * st[7]) >> 3)) & 255] * st[6]) >> 8;
        int32_t cr = st[0] + (((st[3] - st[0]) * v) >> 8), cg = st[1] + (((st[4] - st[1]) * v) >> 8), cb = st[2] + (((st[5] - st[2]) * v) >> 8);
        const int32_t fm = FM[p];
        const int32_t f = (fm * gloss) >> 8;
        // grain, which the rubbing takes down
        const int32_t gr = ((GM[p] - 16) * (300 - f)) >> 8;
        cr += gr;
        cg += gr;
        cb += gr;
        // stone dust and bruising where the tool has been and the surface is not yet down
        int32_t rough = RM[p] > 0 && d < t ? 60 + (t - d) * 8 : 0;
        if (rough > 150) rough = 150;
        const int32_t dust = rough + ((256 - fm) >> 3);
        cr += ((236 - cr) * dust) >> 8;
        cg += ((232 - cg) * dust) >> 8;
        cb += ((226 - cb) * dust) >> 8;
        // polish deepens the colour
        const int32_t m = ((cr + cg + cb) * 85) >> 8;
        cr += ((cr - m) * f) >> 8;
        cg += ((cg - m) * f) >> 8;
        cb += ((cb - m) * f) >> 8;
        const int32_t lt = (SHADE[idx] * (256 - (d >> 2))) >> 8;
        const int32_t sp = (SPEC[idx] * f) >> 8;
        const int k = q * 3;
        FB[k] = clamp8(((cr * lt) >> 8) + sp);
        FB[k + 1] = clamp8(((cg * lt) >> 8) + sp);
        FB[k + 2] = clamp8(((cb * lt) >> 8) + sp);
      }
  }
  // the sun's beams from two high windows, brighter for the stone dust in the air
  {
    int32_t cloud = 200 + (SIN[((clk * 3) >> 2) & 1023] >> 8) + (SIN[((clk * 5) >> 3) & 1023] >> 9);
    if (cloud > 256) cloud = 256;
    const int32_t A = (cloud * (64 + dust)) >> 8;
    const int32_t o0 = -364 + (sunt * 584) / SUNT;
    // the second window is narrower and further along, so the two beams never trade places
    for (int j = 0; j < 2; j++) {
      int32_t o4 = o0 - j * 250;
      if (o4 < -364) o4 += 584;
      const int32_t wb = j ? 40 : 64, Aj = j ? (A * 180) >> 8 : A;
      for (int32_t y = 0; y < H; y++) {
        int32_t xa = (((o4 << 6) + 147 * y) / 210) - 1, xb = ((((o4 + wb) << 6) + 147 * y) / 210) + 1;
        if (xa < 0) xa = 0;
        if (xb > W - 1) xb = W - 1;
        for (int32_t x = xa; x <= xb; x++) {
          const int32_t k = ((210 * x - 147 * y) >> 6) - o4;
          if (k < 0 || k >= wb) continue;
          const int32_t add = (Aj * BEAM[j ? (k * 205) >> 7 : k]) >> 10;
          const int q = (y * W + x) * 3;
          const int32_t r = FB[q] + add, g = FB[q + 1] + ((add * 200) >> 8), bl = FB[q + 2] + ((add * 110) >> 8);
          FB[q] = (uint8_t)(r > 255 ? 255 : r);
          FB[q + 1] = (uint8_t)(g > 255 ? 255 : g);
          FB[q + 2] = (uint8_t)(bl > 255 ? 255 : bl);
        }
      }
    }
  }
  // chips lying, chips flying, dust
  for (int i = 0; i < MAXP; i++) {
    const int k = ps[i];
    if (!k) continue;
    const int32_t x = px[i] >> 8, y = py[i] >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const int q = (y * W + x) * 3;
    if (k == 1 || k == 2) {
      const int32_t lit = k == 2 ? 170 : 256;
      FB[q] = (uint8_t)((pr[i] * lit) >> 8);
      FB[q + 1] = (uint8_t)((pg[i] * lit) >> 8);
      FB[q + 2] = (uint8_t)((pb[i] * lit) >> 8);
      if (psz[i] > 1 && x + 1 < W) {
        FB[q + 3] = (uint8_t)((pr[i] * lit) >> 9);
        FB[q + 4] = (uint8_t)((pg[i] * lit) >> 9);
        FB[q + 5] = (uint8_t)((pb[i] * lit) >> 9);
      }
    } else {
      const int32_t a = pl[i] > 20 ? 70 : pl[i] * 3;
      FB[q] = (uint8_t)(FB[q] + (((pr[i] - FB[q]) * a) >> 8));
      FB[q + 1] = (uint8_t)(FB[q + 1] + (((pg[i] - FB[q + 1]) * a) >> 8));
      FB[q + 2] = (uint8_t)(FB[q + 2] + (((pb[i] - FB[q + 2]) * a) >> 8));
    }
  }
  // the chisels and the rubbing stone
  for (int b = 0; b < nb; b++) {
    const int s = stg[b];
    if (s < STG_PITCH || s > STG_RUB) continue;
    const int32_t x0 = tx[b], y0 = ty[b];
    if (s == STG_RUB) {
      for (int32_t dy = -1; dy <= 0; dy++)
        for (int32_t dx = -1; dx <= 1; dx++) {
          const int32_t x = x0 + dx + 1, y = y0 + dy + 1;
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const int q = (y * W + x) * 3;
          FB[q] = (uint8_t)(96 + dx * 10);
          FB[q + 1] = (uint8_t)(104 + dx * 10);
          FB[q + 2] = (uint8_t)(98 + dx * 10);
        }
      continue;
    }
    // the chisel comes in from the lower right, pulled back for a tick after each blow
    const int32_t back = tage[b] < 2 ? 0 : 1;
    for (int32_t i = 1; i <= 7; i++) {
      const int32_t x = x0 + (((i + back) * 9) >> 4) + 1, y = y0 + (((i + back) * 13) >> 4) + 1;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int q = (y * W + x) * 3;
      if (i <= 4) {
        const int32_t g = i == 1 ? 210 : 150 + (i & 1) * 30;
        FB[q] = (uint8_t)g;
        FB[q + 1] = (uint8_t)(g + 6);
        FB[q + 2] = (uint8_t)(g + 16);
      } else {
        FB[q] = 120;
        FB[q + 1] = 84;
        FB[q + 2] = 52;
      }
    }
    if (tage[b] < 3) {
      const int32_t a = (3 - tage[b]) * 70;
      if (x0 >= 0 && x0 < W && y0 >= 0 && y0 < H) {
        const int q = (y0 * W + x0) * 3;
        FB[q] = (uint8_t)(FB[q] + (((255 - FB[q]) * a) >> 8));
        FB[q + 1] = (uint8_t)(FB[q + 1] + (((244 - FB[q + 1]) * a) >> 8));
        FB[q + 2] = (uint8_t)(FB[q + 2] + (((210 - FB[q + 2]) * a) >> 8));
      }
    }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  PFCanvas::present();
}

}  // namespace DirectCarving
