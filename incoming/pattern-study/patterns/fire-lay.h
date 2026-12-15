// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Fire Lay
// Author:  patternflow-lab
// Lineage: the radiant feedback between facing fuel surfaces that keeps a fire going (one log alone goes out, two burn, three make a fire), with flames drawn as rising heat particles squeezed round the logs; original code, pattern round 496
// Twin:    incoming/pattern-study/patterns/fire-lay.js (the JavaScript is the source of truth)
//
// The device's copy of Fire Lay, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, moves up to ten logs as Verlet discs with three
// passes of contacts, heats every pair of logs closer than ten LEDs by two
// table reads, and moves up to 768 flame, smoke and steam particles, each
// with two sine-table reads and, near the pile, a test against each log. A
// frame stamps each flame through a baked kernel, sixteen cells for a young
// flame and up to sixty for an old one drawn out upward, which is stamped
// twice along the way it came. It splats each puff of smoke and steam into a
// quarter-size grid and blurs it, blurs a quarter-size copy of the heat for
// the log faces to read, then gives each LED its bed, its log face or the
// dark, and adds the flame palette, the blue roots, the smoke and up to 128
// sparks, reading the quarter grids one row at a time and skipping rows with
// no flame and no smoke. setup() builds the sine, ring, crack, bed and palette
// tables, 22.2 KB of statics with the logs and sparks, and allocates the
// particles (24 KB), the baked kernel (12 KB), the distance table, the heat,
// root and smoke buffers and the frame, 103 KB in all, once.
// Before the first frame the fire burns for twenty-five seconds.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace FireLay {
const char* NAME = "Fire Lay";
const char* const KNOB_LABELS[4] = {"Spacing", "Logs", "Damp", "Draught"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = FRAME_W;
constexpr int32_t H = FRAME_H;
constexpr int32_t N = W * H;
constexpr int32_t TICK = 16667;
constexpr int32_t PRESTEPS = 1500;
constexpr int32_t GROUND = 114;
constexpr int32_t GY = GROUND * 256;
constexpr int32_t ND = 10;
constexpr int32_t NP = 768;
constexpr int32_t NS = 128;
constexpr int32_t BW = 16;
constexpr int32_t BH = 32;

static const int32_t GAPS[11] = {0, 30, 80, 150, 220, 300, 480, 760, 1250, 2000, 3000};
static const int32_t MOIST[11] = {0, 0, 0, 0, 200, 700, 1400, 2200, 3000, 3600, 4096};
static const int32_t POPS[11] = {90, 70, 52, 38, 26, 18, 12, 8, 5, 3, 2};
static const int32_t BUOY[11] = {5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16};
static const int32_t DECAY[11] = {6, 7, 7, 8, 9, 10, 11, 12, 13, 14, 16};
static const int32_t EMIT[11] = {4000, 4500, 5000, 5500, 6200, 6800, 7500, 8200, 8900, 9600, 10300};
static const int32_t BURN[11] = {5, 5, 6, 7, 8, 10, 11, 13, 14, 16, 18};
static const int32_t DRY[11] = {6800, 6200, 5600, 5000, 4500, 4096, 3500, 2900, 2300, 1800, 1400};
static const int32_t BEDT[11] = {1500, 1700, 1900, 2100, 2300, 2500, 2700, 2900, 3100, 3300, 3500};
static const int32_t LOGS[5] = {3, 4, 5, 6, 8};
static const int16_t WOOD[24] = {236, 208, 160, 220, 164, 100, 240, 190, 116, 214, 130, 84, 228, 200, 148, 176, 116, 72, 222, 170, 120, 226, 150, 92};
static const int32_t LOGF[5] = {4096, 4096, 4096, 3500, 2800};

static int16_t SIN[4096];
static int16_t FG[81];
static int16_t FE[81];
static int16_t KER[257];
static int16_t RINGS[256];
static uint8_t CRACK[32 * 32];
static uint8_t BEDC[64 * 14];
static uint8_t BEDL[64 * 14];
static uint8_t EMB[256 * 3];
static uint8_t FIRE[256 * 3];
static uint8_t FIRE_LO[256 * 3];
static uint8_t FIRE_MID[256 * 3];
static uint8_t FIRE_HI[256 * 3];
static uint8_t XA[W];
static int16_t XW[W];
static uint8_t YA[H];
static int16_t YW[H];
static int32_t AX[ND], AY[ND], AR[ND];
static const int32_t KC[4] = {400, 540, 660, 760};
static const int32_t KV[4] = {256, 256, 320, 400};
static const int32_t KK0[4] = {-1, -1, -2, -2};
static const int32_t KK1[4] = {2, 2, 3, 3};
static const int32_t KJ0[4] = {-1, -1, -2, -4};
static const int32_t KJ1[4] = {2, 2, 3, 5};
static uint16_t* KT = nullptr;  // the flame kernel baked: 4 ages x 16 places x 8 x 12 cells
static uint8_t ROWH[H];          // rows a flame was stamped on this frame

static int16_t* DT = nullptr;    // distance from a disc's centre, 49 x 49
static int32_t* BLM = nullptr;   // the blurred heat, quarter size
static int32_t* SMQ = nullptr;   // smoke and steam, quarter size
static int32_t* SMT = nullptr;
static uint16_t* HEAT = nullptr;
static uint16_t* BLU = nullptr;
static uint8_t* FB = nullptr;
static int32_t* PART = nullptr;  // eight rows of NP: x, y, vx, vy, heat, age, kind, phase

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static float spacingK = 0.0f, logsK = 2.0f, dampK = 0.0f, draughtK = 0.06f;
static int32_t choke = 0;
static int32_t lay = 32 * 256;
static int32_t fk4 = -99999, steps = 0, nLogs = 5, full = 1, refuel = 0, bed = 2400, topY = GY;
static int32_t da[ND], dx[ND], dy[ND], dpx[ND], dpy[ND], dr[ND], dt[ND], dm[ND], dc[ND], dl[ND], dsd[ND];
static int32_t pn = 0;
static int32_t *px, *py, *pvx, *pvy, *ph, *pa, *pk, *pp;
static int32_t sn = 0;
static int32_t sx[NS], sy[NS], svx[NS], svy[NS], sl[NS];
static int32_t bh[W];

static bool ready() { return HEAT && BLU && FB && PART && KT && DT && BLM && SMQ && SMT; }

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
static inline int32_t between(int32_t lo, int32_t hi) { return lo + rndInt(hi - lo + 1); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
// angles wrap at 2^32 as the JavaScript's do
static inline int32_t sinT(uint32_t a) { return SIN[(a >> 8) & 4095]; }

static int32_t isqrt(int32_t v) {
  int32_t r = 0;
  int32_t bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else {
      r >>= 1;
    }
    bit >>= 2;
  }
  return r;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(spacingK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(logsK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(dampK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(draughtK * 4096.0f)));
}

static int32_t lerpK(const int32_t* tab, int32_t k) {
  const int32_t q = (k + 4096) * 10;
  const int32_t i = q >> 13;
  const int32_t f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

static inline int32_t countOf() { return LOGS[imin(4, k2V >> 11)]; }

static void slots(int32_t& nb, int32_t& pitch) {
  const int32_t gap = lerpK(GAPS, k1V);
  pitch = 17 * 256 + gap;
  nb = 3 * 17 * 256 + 2 * gap <= 60 * 256 ? 3 : 2;
}

static int32_t addLog(int32_t x, int32_t y, int32_t r16, int32_t t, int32_t m) {
  for (int32_t i = 0; i < ND; i++)
    if (da[i] == 0) {
      da[i] = 1;
      dx[i] = x;
      dy[i] = y;
      dpx[i] = x;
      dpy[i] = y;
      dr[i] = r16;
      dt[i] = t;
      dm[i] = m;
      dc[i] = 0;
      dl[i] = 0;
      dsd[i] = (int32_t)(nextR() >> 8);
      return i;
    }
  return -1;
}

static void burst(int32_t x, int32_t y, int32_t n, int32_t up) {
  for (int32_t k = 0; k < n && sn < NS; k++) {
    const int32_t j = sn++;
    sx[j] = x + between(-512, 512);
    sy[j] = y + between(-256, 256);
    svx[j] = between(-100, 100);
    svy[j] = -between(up >> 1, up);
    sl[j] = between(60, 170);
  }
}

static void step();

static void begin() {
  seed = rnd32() | 1u;
  nLogs = countOf();
  int32_t nb, pitch;
  slots(nb, pitch);
  const int32_t m = lerpK(MOIST, k3V);
  for (int32_t k = 0; k < nb; k++) {
    const int32_t r16 = between(2000, 2400) << 8;
    const int32_t x = lay + (((2 * k - nb + 1) * pitch) >> 1);
    addLog(x, GY - (r16 >> 8), r16, 3000, 0);
  }
  for (int32_t k = nb; k < nLogs; k++) {
    const int32_t r16 = between(1900, 2400) << 8;
    const int32_t xx = lay + between(-2000, 2000);
    const int32_t i = addLog(xx, GY - 5000 - (k - nb) * 4200, r16, 2600, m >> 2);
    if (i >= 0) dc[i] = 200 << 8;
  }
  for (int32_t s = 0; s < PRESTEPS; s++) step();
}

// -------- the logs --------

static void physics() {
  int32_t nb, pitch;
  slots(nb, pitch);
  for (int32_t i = 0; i < ND; i++) {
    if (da[i] == 2) {
      dy[i] -= 160;
      dpy[i] = dy[i];
      if (dy[i] < -6000) da[i] = 0;
      continue;
    }
    if (da[i] != 1) continue;
    const int32_t vx = ((dx[i] - dpx[i]) * 250) >> 8;
    const int32_t vy = ((dy[i] - dpy[i]) * 250) >> 8;
    dpx[i] = dx[i];
    dpy[i] = dy[i];
    dx[i] += vx;
    dy[i] += vy + 6;
  }
  for (int32_t it = 0; it < 3; it++) {
    for (int32_t i = 0; i < ND; i++) {
      if (da[i] != 1) continue;
      const int32_t r = dr[i] >> 8;
      if (dy[i] + r >= GY) {
        dy[i] = GY - r;
        dpx[i] = dx[i] - ((dx[i] - dpx[i]) >> 1);
        int32_t best = 0;
        int32_t bd = 1 << 30;
        for (int32_t k = 0; k < nb; k++) {
          const int32_t sxk = lay + (((2 * k - nb + 1) * pitch) >> 1);
          const int32_t d = iabs(sxk - dx[i]);
          if (d < bd) {
            bd = d;
            best = sxk;
          }
        }
        dx[i] += (best - dx[i]) >> 6;
      }
      if (dx[i] - r < 256) dx[i] = 256 + r;
      if (dx[i] + r > 63 * 256) dx[i] = 63 * 256 - r;
    }
    for (int32_t a = 0; a < ND; a++) {
      if (da[a] != 1) continue;
      const int32_t ra = dr[a] >> 8;
      for (int32_t b = a + 1; b < ND; b++) {
        if (da[b] != 1) continue;
        const int32_t rs = ra + (dr[b] >> 8);
        const int32_t ex = dx[b] - dx[a];
        const int32_t ey = dy[b] - dy[a];
        if (ex >= rs || ex <= -rs || ey >= rs || ey <= -rs) continue;
        const int32_t d2 = ex * ex + ey * ey;
        if (d2 >= rs * rs) continue;
        const int32_t d = imax(1, isqrt(d2));
        const int32_t o = rs - d;
        const int32_t mx = (ex * o) / (2 * d);
        const int32_t my = (ey * o) / (2 * d);
        dx[a] -= mx;
        dy[a] -= my;
        dx[b] += mx;
        dy[b] += my;
      }
    }
  }
}

// -------- the flame --------

static void emit(int32_t x, int32_t y, int32_t tx, int32_t ty, int32_t nx, int32_t ny, int32_t g, int32_t s, int32_t kind) {
  const int32_t rate = kind == 0 ? (((lerpK(EMIT, k4V) * lerpK(DRY, k3V)) >> 12) * LOGF[imin(4, k2V >> 11)]) >> 12 : 2000;
  int32_t cnt = (((s * rate) >> 12) + rndInt(4096)) >> 12;
  const int32_t w = imax(256, g);
  while (cnt-- > 0 && pn < NP) {
    const int32_t j = pn++;
    const int32_t o = 256 + ((g * 3) >> 3) + rndInt(512);
    const int32_t c = rndInt(w) - (w >> 1);
    px[j] = x + ((tx * o + nx * c) >> 8);
    py[j] = y + ((ty * o + ny * c) >> 8);
    pvx[j] = ((tx * 48) >> 8) + between(-24, 24);
    pvy[j] = ((ty * 48) >> 8) - 40;
    ph[j] = kind == 0 ? 1800 + (s >> 1) + rndInt(600) : s;
    pa[j] = 0;
    pk[j] = kind;
    pp[j] = (int32_t)(nextR() >> 12);
  }
}

static void step() {
  steps++;
  lay = 32 * 256 + ((sinT((uint32_t)steps * 53u + 123456u) * 3 + sinT((uint32_t)steps * 23u + 456789u) * 2) >> 6);
  // keep the fire fed: a log laid on top a few seconds after one burns through
  int32_t alive = 0;
  int32_t top = -1;
  for (int32_t i = 0; i < ND; i++)
    if (da[i] == 1) {
      alive++;
      if (top < 0 || dy[i] < dy[top]) top = i;
    }
  if (alive > nLogs && top >= 0) {
    da[top] = 2;
    alive--;
  }
  if (alive >= nLogs) full = 1;
  else {
    if (full) {
      full = 0;
      refuel = between(120, 360);
    }
    if (refuel > 0) refuel--;
    else {
      int32_t cx = 0;
      int32_t c = 0;
      for (int32_t i = 0; i < ND; i++)
        if (da[i] == 1) {
          cx += dx[i];
          c++;
        }
      cx = c ? cx / c : lay;
      const int32_t r16 = between(1900, 2400) << 8;
      const int32_t r = r16 >> 8;
      int32_t x = cx + between(-3000, 3000);
      if (x < r + 256) x = r + 256;
      if (x > 63 * 256 - r) x = 63 * 256 - r;
      const int32_t i = addLog(x, -r - 512, r16, 500, lerpK(MOIST, k3V));
      if (i >= 0) dl[i] = 1;
      refuel = between(30, 60);
    }
  }

  physics();

  const int32_t bedT = (lerpK(BEDT, k4V) * (256 + (sinT((uint32_t)steps * 131u + 700000u) >> 8))) >> 8;
  bed += (bedT - bed) >> 9;
  const int32_t burn = lerpK(BURN, k4V);
  const int32_t pops = lerpK(POPS, k3V);
  const int32_t wetK = k3V > 0 ? k3V : 0;
  topY = GY;
  for (int32_t i = 0; i < ND; i++) {
    if (da[i] != 1) continue;
    const int32_t r = dr[i] >> 8;
    if (dy[i] - r < topY) topY = dy[i] - r;
    if (dl[i] && dy[i] - dpy[i] < 40 && dy[i] > 0) {
      dl[i] = 0;
      burst(dx[i], dy[i] + r, 10, 300);
    }
    if (dy[i] + r >= GY - 128) {
      dt[i] += (bed * 52) >> 12;
      const int32_t s = (120 * imax(0, imin(dt[i], bed + 600) - 1800)) >> 8;
      if (s > 0) {
        int32_t al = 256;
        int32_t ar = 256;
        for (int32_t k = 0; k < ND; k++) {
          if (k == i || da[k] != 1) continue;
          const int32_t rk = dr[k] >> 8;
          if (dy[k] + rk < GY - 128) continue;
          const int32_t ex = dx[k] - dx[i];
          const int32_t g = iabs(ex) - r - rk;
          if (g >= 2560) continue;
          const int32_t e = FE[imax(0, g) >> 5];
          if (ex < 0) al = imin(al, e);
          else ar = imin(ar, e);
        }
        emit(dx[i] - ((r * 13) >> 4), GY - 300, 0, -256, 256, 0, 400, (s * al) >> 8, 0);
        emit(dx[i] + ((r * 13) >> 4), GY - 300, 0, -256, 256, 0, 400, (s * ar) >> 8, 0);
        if (al < 128 && rndInt(4096) < 200) emit(dx[i] - r, GY - 600, 0, -256, 256, 0, 0, 1100, 1);
      }
    }
  }
  // every pair of facing logs
  const int32_t air = FE[imin(80, lerpK(GAPS, k1V) >> 5)];
  choke = imax(0, 176 - air);
  for (int32_t a = 0; a < ND; a++) {
    if (da[a] != 1) continue;
    const int32_t ra = dr[a] >> 8;
    for (int32_t b = a + 1; b < ND; b++) {
      if (da[b] != 1) continue;
      const int32_t rb = dr[b] >> 8;
      const int32_t ex = dx[b] - dx[a];
      const int32_t ey = dy[b] - dy[a];
      const int32_t lim = ra + rb + 2560;
      if (ex >= lim || ex <= -lim || ey >= lim || ey <= -lim) continue;
      const int32_t d = imax(1, isqrt(ex * ex + ey * ey));
      const int32_t g = d - ra - rb;
      if (g >= 2560) continue;
      const int32_t gi = imax(0, g) >> 5;
      const int32_t f = FG[gi];
      const int32_t ta = dt[a];
      const int32_t tb = dt[b];
      dt[a] += (f * tb) >> 14;
      dt[b] += (f * ta) >> 14;
      const int32_t s = ((g <= 0 ? (150 * (40 + air)) >> 8 : (f * FE[gi]) >> 8) * imax(0, imin(ta, tb) - 1800)) >> 8;
      if (s <= 0) continue;
      if (g <= 0 && air < 160 && rndInt(4096) < (160 - air) * 6) emit(dx[a] + (ex * ra) / d, dy[a] + (ey * ra) / d, 0, -256, 256, 0, 0, 1600, 1);
      const int32_t nx = (ex * 256) / d;
      const int32_t ny = (ey * 256) / d;
      const int32_t gx = dx[a] + (((ra + (imax(0, g) >> 1)) * nx) >> 8);
      const int32_t gy = dy[a] + (((ra + (imax(0, g) >> 1)) * ny) >> 8);
      int32_t tx = -ny;
      int32_t ty = nx;
      if (ty > 0) {
        tx = -tx;
        ty = -ty;
      }
      if (ty < -180) emit(gx, gy, tx, ty, nx, ny, imax(0, g), s, 0);
      else {
        emit(gx, gy, tx, ty, nx, ny, imax(0, g), s >> 1, 0);
        emit(gx, gy, -tx, -ty, nx, ny, imax(0, g), s >> 1, 0);
      }
    }
  }
  for (int32_t i = 0; i < ND; i++) {
    if (da[i] != 1) continue;
    const int32_t r = dr[i] >> 8;
    int32_t t = dt[i];
    t -= t >> 6;
    if (dm[i] > 0) {
      if (t > 1500) {
        dm[i] -= (t - 1500) >> 2;
        t = 1500;
      }
      if (dm[i] < 0) dm[i] = 0;
      if (t > 1100 && rndInt(4096) < dm[i] >> 2) {
        const int32_t ex = dx[i] + between(-r >> 1, r >> 1);
        const int32_t ey = dy[i] + between(-r >> 1, r >> 2);
        emit(ex, ey, 0, -256, 256, 0, 0, 1400, 2);
      }
    }
    if (t > 4096) t = 4096;
    dt[i] = t;
    if (t > 1200 && t < 2600 && rndInt(4096) < 300) {
      const int32_t ex = dx[i] + between(-r >> 1, r >> 1);
      emit(ex, dy[i] - r, 0, -256, 256, 0, 0, 900, 1);
    }
    if (t > 2000) {
      dr[i] -= ((t - 2000) * burn) >> 8;
      if (dc[i] >> 8 < imin(r - 400, 640)) dc[i] += ((t - 2000) * burn) >> 6;
      if (rndInt(65536) < ((t - 2000) * pops) >> 6) {
        const int32_t ex = dx[i] + between(-r >> 1, r >> 1);
        burst(ex, dy[i] - (r >> 1), between(2, 6), 360);
      }
      if (wetK && rndInt(4096) < wetK >> 2) {
        const int32_t ex = dx[i] + between(-r >> 1, r >> 1);
        const int32_t ey = dy[i] + between(-r >> 1, r >> 1);
        emit(ex, ey, 0, -256, 256, 0, 0, 1200 + (wetK >> 2), 2);
      }
    }
    if (dr[i] < 900 << 8) {
      da[i] = 0;
      burst(dx[i], dy[i], 34, 420);
      bed += 500;
      const int32_t c = dx[i] >> 8;
      for (int32_t x = imax(0, c - 8); x < imin(W, c + 9); x++) bh[x] += 1600;
    }
  }

  // the particles
  const int32_t buoy = lerpK(BUOY, k4V);
  const int32_t wind = (sinT((uint32_t)steps * 97u) * 3 + sinT((uint32_t)steps * 41u + 300000u) * 2) >> 14;
  const int32_t dec = 256 - lerpK(DECAY, k4V);
  const uint32_t us = (uint32_t)steps;
  const int32_t cx = lay + (sinT(us * 2600u) >> 5);
  const int32_t pile = topY;
  const int32_t soot = k4V < 0 ? -k4V >> 2 : 0;
  int32_t na = 0;
  for (int32_t i = 0; i < ND; i++)
    if (da[i] == 1) {
      AX[na] = dx[i];
      AY[na] = dy[i];
      AR[na] = (dr[i] >> 8) + 64;
      na++;
    }
  for (int32_t j = 0; j < pn;) {
    const int32_t kind = pk[j];
    int32_t x = px[j];
    int32_t y = py[j];
    int32_t vx = pvx[j];
    int32_t vy = pvy[j];
    const int32_t a = pa[j] < 255 ? pa[j] + 1 : 255;
    pa[j] = a;
    const uint32_t p = (uint32_t)pp[j];
    if (kind == 0) {
      vy -= buoy;
      const int32_t tw = a < 32 ? a * 8 : 256;
      vx += (((sinT((uint32_t)y * 3u + us * 9000u + p) * 3 + sinT((uint32_t)y * 7u - us * 23000u + (p << 1)) * 2) >> 13) * tw) >> 8;
      if (y < pile - 1024) vx += ((cx - x) * 5) >> 12;
      vx += wind;
      vx = (vx * 232) >> 8;
      vy = (vy * 246) >> 8;
    } else {
      vy -= 1;
      vx += ((sinT((uint32_t)y * 2u + us * 5000u + p) * 3) >> 14) + (wind >> 1);
      vx = (vx * 240) >> 8;
      vy = (vy * 250) >> 8;
    }
    x += vx;
    y += vy;
    if (kind == 0 && y > pile - 64) {
      for (int32_t q = 0; q < na; q++) {
        const int32_t r = AR[q];
        const int32_t ex = x - AX[q];
        const int32_t ey = y - AY[q];
        if (ex >= r || ex <= -r || ey >= r || ey <= -r) continue;
        const int32_t d2 = ex * ex + ey * ey;
        if (d2 >= r * r) continue;
        const int32_t d = imax(1, isqrt(d2));
        x = AX[q] + (ex * r) / d;
        y = AY[q] + (ey * r) / d;
        vx = (vx * 200) >> 8;
      }
    }
    int32_t h = ph[j];
    h = kind == 0 ? (h * dec) >> 8 : (h * 252) >> 8;
    if (kind == 0 && h < 280 && soot && rndInt(4096) < soot) {
      pk[j] = 1;
      h = 800;
      vy >>= 1;
    }
    if (h < (pk[j] == 0 ? 280 : 60) || y < -2048 || x < -1024 || x > 65 * 256) {
      const int32_t last = --pn;
      px[j] = px[last];
      py[j] = py[last];
      pvx[j] = pvx[last];
      pvy[j] = pvy[last];
      ph[j] = ph[last];
      pa[j] = pa[last];
      pk[j] = pk[last];
      pp[j] = pp[last];
      continue;
    }
    px[j] = x;
    py[j] = y;
    pvx[j] = vx;
    pvy[j] = vy;
    ph[j] = h;
    j++;
  }

  // the sparks
  for (int32_t j = 0; j < sn;) {
    const int32_t l = sl[j] - 1;
    int32_t vx = svx[j] + ((sinT((uint32_t)sy[j] * 5u + us * 7000u + (uint32_t)j * 40000u) * 3) >> 13);
    int32_t vy = svy[j] + (l > 90 ? -3 : 1);
    vx = (vx * 248) >> 8;
    vy = (vy * 250) >> 8;
    const int32_t x = sx[j] + vx;
    const int32_t y = sy[j] + vy;
    if (l <= 0 || y < -512 || y > GY || x < -512 || x > 64 * 256 + 512) {
      const int32_t last = --sn;
      sx[j] = sx[last];
      sy[j] = sy[last];
      svx[j] = svx[last];
      svy[j] = svy[last];
      sl[j] = sl[last];
      continue;
    }
    sx[j] = x;
    sy[j] = y;
    svx[j] = vx;
    svy[j] = vy;
    sl[j] = l;
    j++;
  }

  // the bed by column follows the bed and the logs on it
  if ((steps & 3) == 0) {
    for (int32_t x = 0; x < W; x++) {
      int32_t tg = bed >> 1;
      for (int32_t i = 0; i < ND; i++) {
        if (da[i] != 1) continue;
        const int32_t r = dr[i] >> 8;
        if (dy[i] + r < GY - 256) continue;
        const int32_t d = iabs(x * 256 + 128 - dx[i]);
        if (d < r + 1024) tg += ((dt[i] >> 2) * (r + 1024 - d)) / (r + 1024);
      }
      bh[x] += (tg - bh[x]) >> 4;
    }
  }
}

template <typename T>
static T* grabMem(int32_t count) {
  return (T*)PFMem::alloc(count * (int32_t)sizeof(T));
}

static void ramp(uint8_t* out, const int32_t (*pts)[4], int32_t n) {
  for (int32_t p = 0; p + 1 < n; p++) {
    const int32_t i0 = pts[p][0], r0 = pts[p][1], g0 = pts[p][2], b0 = pts[p][3];
    const int32_t i1 = pts[p + 1][0], r1 = pts[p + 1][1], g1 = pts[p + 1][2], b1 = pts[p + 1][3];
    for (int32_t i = i0; i <= i1; i++) {
      const int32_t f = ((i - i0) * 256) / (i1 - i0);
      out[i * 3] = (uint8_t)(r0 + (((r1 - r0) * f) >> 8));
      out[i * 3 + 1] = (uint8_t)(g0 + (((g1 - g0) * f) >> 8));
      out[i * 3 + 2] = (uint8_t)(b0 + (((b1 - b0) * f) >> 8));
    }
  }
}

static uint32_t tabS = 0x2545f491u;
static inline uint32_t tabNext() {
  tabS ^= tabS << 13;
  tabS ^= tabS >> 17;
  tabS ^= tabS << 5;
  return tabS;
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
  for (int32_t i = 0; i <= 80; i++) {
    FG[i] = (int16_t)((256 * (80 - i)) / 80);
    FE[i] = (int16_t)(i < 24 ? 24 + (232 * i * (48 - i)) / 576 : 256);
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t fx = x * 64 + 32 - 128;
    XA[x] = (uint8_t)(fx < 0 ? 0 : imin(BW - 2, fx >> 8));
    XW[x] = (int16_t)(fx < 0 ? 0 : (fx >> 8) >= BW - 1 ? 256 : fx & 255);
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t fy = y * 64 + 32 - 128;
    YA[y] = (uint8_t)(fy < 0 ? 0 : imin(BH - 2, fy >> 8));
    YW[y] = (int16_t)(fy < 0 ? 0 : (fy >> 8) >= BH - 1 ? 256 : fy & 255);
  }
  for (int32_t q = 0; q <= 256; q++) KER[q] = (int16_t)(((256 - q) * (256 - q)) >> 8);
  if (!DT) DT = grabMem<int16_t>(49 * 49);
  if (!BLM) BLM = grabMem<int32_t>(BW * BH);
  if (!SMQ) SMQ = grabMem<int32_t>(BW * BH);
  if (!SMT) SMT = grabMem<int32_t>(BW * BH);
  if (DT)
    for (int32_t y = -24; y <= 24; y++)
      for (int32_t x = -24; x <= 24; x++) DT[(y + 24) * 49 + x + 24] = (int16_t)isqrt((x * x + y * y) * 256);
  for (int32_t i = 0; i < 256; i++) {
    const int32_t f = i & 63;
    RINGS[i] = (int16_t)(f < 12 ? 120 + f * 6 : f < 52 ? 200 + ((f - 12) * 56) / 40 : 256 - (f - 52) * 12);
  }
  {
    tabS = 0x2545f491u;
    int32_t cxs[36], cys[36];
    for (int32_t j = 0; j < 6; j++)
      for (int32_t i = 0; i < 6; i++) {
        cxs[j * 6 + i] = i * 85 + 10 + (int32_t)((tabNext() >> 16) % 64);
        cys[j * 6 + i] = j * 85 + 10 + (int32_t)((tabNext() >> 16) % 64);
      }
    for (int32_t y = 0; y < 32; y++)
      for (int32_t x = 0; x < 32; x++) {
        int32_t a = 1 << 30;
        int32_t b = 1 << 30;
        for (int32_t k = 0; k < 36; k++) {
          int32_t ddx = iabs(x * 16 + 8 - cxs[k]);
          int32_t ddy = iabs(y * 16 + 8 - cys[k]);
          if (ddx > 256) ddx = 512 - ddx;
          if (ddy > 256) ddy = 512 - ddy;
          const int32_t d = ddx * ddx + ddy * ddy;
          if (d < a) {
            b = a;
            a = d;
          } else if (d < b) b = d;
        }
        const int32_t e = isqrt(b) - isqrt(a);
        CRACK[y * 32 + x] = (uint8_t)(e < 20 ? 255 - e * 12 : 0);
      }
    int32_t lx[64], ly[64], lr[64];
    for (int32_t k = 0; k < 64; k++) {
      lx[k] = (k & 15) * 64 + (int32_t)((tabNext() >> 16) % 48);
      ly[k] = (k >> 4) * 60 + (int32_t)((tabNext() >> 16) % 48);
      lr[k] = 128 + (int32_t)((tabNext() >> 16) % 160);
    }
    for (int32_t y = 0; y < 14; y++)
      for (int32_t x = 0; x < 64; x++) {
        int32_t a = 1 << 30;
        int32_t b = 1 << 30;
        for (int32_t k = 0; k < 64; k++) {
          int32_t ddx = iabs(x * 16 + 8 - lx[k]);
          if (ddx > 512) ddx = 1024 - ddx;
          const int32_t ddy = y * 16 + 8 - ly[k];
          const int32_t d = ((ddx * ddx + ddy * ddy) * 160) / lr[k];
          if (d < a) {
            b = a;
            a = d;
          } else if (d < b) b = d;
        }
        const int32_t e = isqrt(b) - isqrt(a);
        BEDC[y * 64 + x] = (uint8_t)(e < 24 ? 255 - e * 10 : 0);
        BEDL[y * 64 + x] = (uint8_t)imax(0, 255 - isqrt(a));
      }
  }
  {
    static const int32_t E[5][4] = {{0, 0, 0, 0}, {60, 96, 6, 0}, {140, 220, 46, 0}, {210, 255, 128, 18}, {255, 255, 214, 120}};
    static const int32_t L[5][4] = {{0, 0, 0, 0}, {40, 120, 6, 0}, {100, 222, 44, 0}, {170, 255, 110, 8}, {255, 255, 180, 50}};
    static const int32_t M[6][4] = {{0, 0, 0, 0}, {30, 140, 10, 0}, {80, 240, 66, 0}, {150, 255, 156, 18}, {210, 255, 222, 96}, {255, 255, 248, 196}};
    static const int32_t Hh[6][4] = {{0, 0, 0, 0}, {25, 160, 18, 0}, {70, 255, 108, 8}, {130, 255, 198, 56}, {190, 255, 244, 166}, {255, 255, 255, 236}};
    ramp(EMB, E, 5);
    ramp(FIRE_LO, L, 5);
    ramp(FIRE_MID, M, 6);
    ramp(FIRE_HI, Hh, 6);
  }
  if (!HEAT) HEAT = grabMem<uint16_t>(N);
  if (!BLU) BLU = grabMem<uint16_t>(N);
  if (!FB) FB = grabMem<uint8_t>(N * 3);
  if (!PART) PART = grabMem<int32_t>(NP * 8);
  if (!KT) KT = grabMem<uint16_t>(4 * 16 * 96);
  if (KT) {
    for (int32_t c = 0; c < 4; c++) {
      const int32_t R2 = (KC[c] * KC[c]) >> 8;
      const int32_t inv = 16777216 / R2;
      for (int32_t sy = 0; sy < 4; sy++)
        for (int32_t sx = 0; sx < 4; sx++)
          for (int32_t j = 0; j < 12; j++)
            for (int32_t k = 0; k < 8; k++) {
              const int32_t ex = (k - 3) * 256 - (sx * 64 + 32);
              const int32_t ey = (((j - 5) * 256 - (sy * 64 + 32)) * 256) / KV[c];
              const int32_t d2 = ((ey * ey) >> 8) + ((ex * ex) >> 8);
              KT[((c * 4 + sy) * 4 + sx) * 96 + j * 8 + k] = (uint16_t)(d2 >= R2 ? 0 : KER[(d2 * inv) >> 16]);
            }
    }
  }
  if (PART) {
    px = PART;
    py = PART + NP;
    pvx = PART + NP * 2;
    pvy = PART + NP * 3;
    ph = PART + NP * 4;
    pa = PART + NP * 5;
    pk = PART + NP * 6;
    pp = PART + NP * 7;
  }
  for (int32_t i = 0; i < ND; i++) da[i] = 0;
  for (int32_t x = 0; x < W; x++) bh[x] = 0;
  pn = 0;
  sn = 0;
  steps = 0;
  full = 1;
  refuel = 0;
  bed = 2400;
  topY = GY;
  fk4 = -99999;
  choke = 0;
  lay = 32 * 256;
  inited = false;
  tacc = 0;
}

void update(float dtS, const InputFrame& input) {
  PFParams::apply(input, 0, &spacingK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &logsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &dampK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &draughtK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  nLogs = countOf();
  int32_t us = (int32_t)(dtS * 1000000.0f + 0.5f);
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

static void firePalette() {
  if (fk4 == k4V) return;
  fk4 = k4V;
  const int32_t k = k4V;
  const uint8_t* lo = k < 0 ? FIRE_LO : FIRE_MID;
  const uint8_t* hi = k < 0 ? FIRE_MID : FIRE_HI;
  const int32_t f = k < 0 ? (k + 4096) >> 4 : k >> 4;
  for (int32_t i = 0; i < 768; i++) FIRE[i] = (uint8_t)(lo[i] + ((((int32_t)hi[i] - (int32_t)lo[i]) * f) >> 8));
}

static void stampK(uint16_t* buf, int32_t x, int32_t y, int32_t c, int32_t v) {
  const int32_t xs = x - 128;
  const int32_t ys = y - 128;
  const int32_t X0 = xs >> 8;
  const int32_t Y0 = ys >> 8;
  const int32_t base = ((c * 4 + ((ys & 255) >> 6)) * 4 + ((xs & 255) >> 6)) * 96 + 43;
  const int32_t k0 = imax(KK0[c], -X0);
  const int32_t k1 = imin(KK1[c], W - 1 - X0);
  const int32_t j0 = imax(KJ0[c], -Y0);
  const int32_t j1 = imin(KJ1[c], H - 1 - Y0);
  for (int32_t j = j0; j <= j1; j++) {
    const uint16_t* row = KT + base + j * 8;
    ROWH[Y0 + j] = 1;
    uint16_t* o = buf + (Y0 + j) * W + X0;
    for (int32_t k = k0; k <= k1; k++) {
      const int32_t w = row[k];
      if (w) {
        const int32_t add = o[k] + ((v * w) >> 10);
        o[k] = (uint16_t)(add > 65535 ? 65535 : add);
      }
    }
  }
}

static void puff(int32_t x, int32_t y, int32_t v) {
  const int32_t fx = x - 512;
  const int32_t fy = y - 512;
  const int32_t bx = fx >> 10;
  const int32_t by = fy >> 10;
  const int32_t wx = (fx >> 2) & 255;
  const int32_t wy = (fy >> 2) & 255;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t cx = bx + (k & 1);
    const int32_t cy = by + (k >> 1);
    if (cx < 0 || cx >= BW || cy < 0 || cy >= BH) continue;
    const int32_t w = (((k & 1) ? wx : 256 - wx) * ((k >> 1) ? wy : 256 - wy)) >> 8;
    SMQ[cy * BW + cx] += (v * w) >> 8;
  }
}

static void blurQ(int32_t* q) {
  for (int32_t pass = 0; pass < 2; pass++) {
    for (int32_t by = 0; by < BH; by++)
      for (int32_t bx = 0; bx < BW; bx++) {
        const int32_t o = by * BW + bx;
        SMT[o] = (q[bx > 0 ? o - 1 : o] + 2 * q[o] + q[bx < BW - 1 ? o + 1 : o]) >> 2;
      }
    for (int32_t by = 0; by < BH; by++)
      for (int32_t bx = 0; bx < BW; bx++) {
        const int32_t o = by * BW + bx;
        q[o] = (SMT[by > 0 ? o - BW : o] + 2 * SMT[o] + SMT[by < BH - 1 ? o + BW : o]) >> 2;
      }
  }
}

// down first, then across, so a whole row can share the first step (rowQ)
static inline int32_t atQ(const int32_t* q, int32_t x, int32_t y) {
  const int32_t o = YA[y] * BW + XA[x];
  const int32_t wy = YW[y];
  const int32_t a = q[o] + (((q[o + BW] - q[o]) * wy) >> 8);
  const int32_t b = q[o + 1] + (((q[o + BW + 1] - q[o + 1]) * wy) >> 8);
  return a + (((b - a) * XW[x]) >> 8);
}
// one row of a quarter-size buffer taken down to row y, for reading across with atRow
static int32_t SR[BW];
static int32_t BR[BW];
static inline int32_t rowQ(const int32_t* q, int32_t y, int32_t* out) {
  const int32_t o = YA[y] * BW;
  const int32_t wy = YW[y];
  int32_t top = 0;
  for (int32_t bx = 0; bx < BW; bx++) {
    const int32_t v = q[o + bx] + (((q[o + BW + bx] - q[o + bx]) * wy) >> 8);
    out[bx] = v;
    if (v > top) top = v;
  }
  return top;  // nothing read across this row is more
}
static inline int32_t atRow(const int32_t* r, int32_t x) {
  const int32_t a = r[XA[x]];
  return a + (((r[XA[x] + 1] - a) * XW[x]) >> 8);
}

static void spark(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b, int32_t v) {
  const int32_t xs = x - 128;
  const int32_t ys = y - 128;
  const int32_t x0 = xs >> 8;
  const int32_t y0 = ys >> 8;
  const int32_t fx = xs & 255;
  const int32_t fy = ys & 255;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t xx = x0 + (k & 1);
    const int32_t yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const int32_t w = (((((k & 1) ? fx : 256 - fx) * ((k >> 1) ? fy : 256 - fy)) >> 8) * v) >> 8;
    const int32_t o = (yy * W + xx) * 3;
    const int32_t nr = FB[o] + ((r * w) >> 8);
    const int32_t ng = FB[o + 1] + ((g * w) >> 8);
    const int32_t nb = FB[o + 2] + ((b * w) >> 8);
    FB[o] = (uint8_t)(nr > 255 ? 255 : nr);
    FB[o + 1] = (uint8_t)(ng > 255 ? 255 : ng);
    FB[o + 2] = (uint8_t)(nb > 255 ? 255 : nb);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  firePalette();
  const int32_t blueOn = k4V > 0 ? k4V >> 4 : 0;
  int32_t smoky = 0;
  int32_t hiY = GY;
  for (int32_t j = 0; j < pn; j++) {
    if (pk[j] != 0) smoky = 1;
    if (py[j] < hiY) hiY = py[j];
  }
  const int32_t from = imax(0, (hiY - (smoky ? 4096 : 1024)) >> 8) * W;
  memset(HEAT, 0, N * sizeof(uint16_t));
  memset(ROWH, 0, sizeof(ROWH));
  if (blueOn) memset(BLU, 0, N * sizeof(uint16_t));
  if (smoky) memset(SMQ, 0, BW * BH * sizeof(int32_t));
  for (int32_t j = 0; j < pn; j++) {
    const int32_t a = pa[j];
    if (pk[j] == 0) {
      if (a < 32) stampK(HEAT, px[j], py[j], a < 12 ? 0 : 1, ph[j] << 2);
      else {
        // an older flame is drawn along the way it came this frame, so a tongue's tip runs on instead of beading
        const int32_t c = a < 52 ? 2 : 3;
        stampK(HEAT, px[j], py[j], c, (ph[j] * 5) >> 1);
        stampK(HEAT, px[j] - pvx[j] * 2, py[j] - pvy[j] * 2, c, (ph[j] * 5) >> 1);
      }
      if (blueOn && a < 8) stampK(BLU, px[j], py[j], 0, (ph[j] * blueOn) >> 8);
    } else {
      puff(px[j], py[j], ph[j] << 2);
    }
  }
  if (smoky) blurQ(SMQ);
  for (int32_t by = 0; by < BH; by++)
    for (int32_t bx = 0; bx < BW; bx++) {
      int32_t s = 0;
      for (int32_t yy = 0; yy < 4; yy++) {
        const int32_t o = (by * 4 + yy) * W + bx * 4;
        s += HEAT[o] + HEAT[o + 1] + HEAT[o + 2] + HEAT[o + 3];
      }
      BLM[by * BW + bx] = s >> 4;
    }
  blurQ(BLM);
  // the dark, and the bed
  const uint32_t us = (uint32_t)steps;
  memset(FB, 0, GROUND * W * 3);
  for (int32_t y = GROUND; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t i = y * W + x;
      const int32_t t = (y - GROUND) * 64 + x;
      const int32_t breathe = 200 + (sinT((uint32_t)x * 22000u - us * 5200u + (uint32_t)y * 9000u) >> 8);
      const int32_t heat = (bh[x] * breathe) >> 8;
      const int32_t c = BEDC[t];
      const int32_t l = BEDL[t];
      int32_t e = ((heat >> 4) * (36 + ((c * 220) >> 8))) >> 8;
      e = (e * (256 - (y - GROUND) * 10)) >> 8;
      if (e > 255) e = 255;
      const int32_t ash = (((l * 40) >> 8) * (256 - imin(256, heat >> 4))) >> 8;
      const int32_t r = EMB[e * 3] + ash;
      const int32_t g = EMB[e * 3 + 1] + ash;
      const int32_t b = EMB[e * 3 + 2] + ((ash * 15) >> 4);
      FB[i * 3] = (uint8_t)(r > 255 ? 255 : r);
      FB[i * 3 + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[i * 3 + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  // the logs, end-on
  for (int32_t k = 0; k < ND; k++) {
    if (da[k] == 0) continue;
    const int32_t R = dr[k] >> 8;
    const int32_t cxq = dx[k];
    const int32_t cyq = dy[k];
    const int32_t cxi = (cxq + 128) >> 8;
    const int32_t cyi = (cyq + 128) >> 8;
    const int32_t R2 = (R * R) >> 8;
    const int32_t r16 = R >> 4;
    const int32_t ch16 = dc[k] >> 12;
    const int32_t t = dt[k];
    const int32_t glow = t > 1600 ? imin(256, (t - 1600) >> 3) : 0;
    const int32_t sd = dsd[k];
    const int32_t ox = sd & 31;
    const int32_t oy = (sd >> 5) & 31;
    const int32_t ro = (sd >> 10) & 63;
    const int32_t wood = ((sd >> 16) & 7) * 3;
    const int32_t wet = dm[k];
    const int32_t froth = (wet >> 5) + (k3V > 0 ? k3V >> 6 : 0);
    const int32_t x0 = imax(0, (cxq - R) >> 8);
    const int32_t x1 = imin(W - 1, (cxq + R) >> 8);
    const int32_t y0 = imax(0, (cyq - R) >> 8);
    const int32_t y1 = imin(H - 1, (cyq + R) >> 8);
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t ey = y * 256 + 128 - cyq;
      const int32_t ey2 = (ey * ey) >> 8;
      if (ey2 >= R2) continue;
      const int32_t iy = y - cyi;
      for (int32_t x = x0; x <= x1; x++) {
        const int32_t ex = x * 256 + 128 - cxq;
        const int32_t d2 = ey2 + ((ex * ex) >> 8);
        if (d2 >= R2) continue;
        const int32_t i = y * W + x;
        const int32_t inside = ((R2 - d2) << 7) / imax(1, R >> 1);
        const int32_t cov = inside > 256 ? 256 : inside;
        const int32_t ix = x - cxi;
        const int32_t dd = ix >= -24 && ix <= 24 && iy >= -24 && iy <= 24 ? DT[(iy + 24) * 49 + ix + 24] : r16;
        const int32_t rim = r16 - dd;
        const int32_t gl = atQ(BLM, x, y);
        const int32_t lit = 140 + imin(116, gl >> 3);
        int32_t r, g, b;
        if (rim < ch16) {
          const int32_t cr = CRACK[((y + oy) & 31) * 32 + ((x + ox) & 31)];
          const int32_t near = imin(256, 40 + (gl >> 3) + (y >= GROUND - 3 ? 120 : 0) + choke);
          int32_t e = (((cr * glow) >> 8) * (96 + (near >> 1) + (near >> 2))) >> 8;
          if (rim < 24) e = imax(e, (((((glow * (24 - rim) * 11) >> 8) * near) >> 8) * (48 + ((cr * 208) >> 8))) >> 8);
          if (e > 255) e = 255;
          r = 14 + EMB[e * 3];
          g = 11 + EMB[e * 3 + 1];
          b = 10 + EMB[e * 3 + 2];
        } else {
          const int32_t tone = RINGS[(dd * 2 + ro * 4) & 255];
          int32_t wr = (WOOD[wood] * tone) >> 8;
          int32_t wg = (WOOD[wood + 1] * tone) >> 8;
          int32_t wb = (WOOD[wood + 2] * tone) >> 8;
          if (dd < 12) {
            wr = 110;
            wg = 70;
            wb = 40;
          }
          const int32_t sc = rim - ch16;
          if (sc < 24) {
            const int32_t f = 90 + sc * 7;
            wr = (wr * f) >> 8;
            wg = (wg * (f - 20)) >> 8;
            wb = (wb * (f - 30)) >> 8;
          }
          r = (wr * lit) >> 8;
          g = (wg * lit) >> 8;
          b = (wb * lit) >> 8;
          if (froth > 0 && t > 1100 && sc < 40) {
            const uint32_t hh = ((uint32_t)(x * 73 + y * 151 + (int32_t)((steps >> 2) & 65535) * 57 + k * 31) * 2654435761u) >> 24;
            if ((int32_t)hh < froth) {
              r += 120;
              g += 120;
              b += 116;
            }
          }
        }
        const int32_t o = i * 3;
        if (cov < 256) {
          r = FB[o] + (((r - FB[o]) * cov) >> 8);
          g = FB[o + 1] + (((g - FB[o + 1]) * cov) >> 8);
          b = FB[o + 2] + (((b - FB[o + 2]) * cov) >> 8);
        }
        FB[o] = (uint8_t)(r > 255 ? 255 : r);
        FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
  // the flame, its blue roots, the smoke lit by it
  if (!blueOn && !smoky)
    for (int32_t i = from; i < N; i++) {
      if ((i & 63) == 0 && !ROWH[i >> 6]) {
        i += 63;  // nothing was stamped on this row
        continue;
      }
      const int32_t h = HEAT[i];
      if (h <= 240) continue;
      const int32_t e = (h - 240) >> 4 > 255 ? 255 : (h - 240) >> 4;
      const int32_t o = i * 3;
      const int32_t r = FB[o] + FIRE[e * 3];
      const int32_t g = FB[o + 1] + FIRE[e * 3 + 1];
      const int32_t b = FB[o + 2] + FIRE[e * 3 + 2];
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  else {
    bool smRow = false;  // a row whose smoke is all under 8 adds none
    for (int32_t i = from; i < N; i++) {
      const int32_t x = i & 63;
      if (x == 0) {
        if (smoky) {
          smRow = rowQ(SMQ, i >> 6, SR) >= 8;
          if (smRow) rowQ(BLM, i >> 6, BR);
        }
        if (!smRow && !ROWH[i >> 6]) {
          i += 63;  // no flame, root or smoke on this row
          continue;
        }
      }
      const int32_t h = HEAT[i];
      const int32_t bl = blueOn ? BLU[i] : 0;
      const int32_t sm = smRow ? atRow(SR, x) >> 3 : 0;
      if (h <= 240 && !bl && !sm) continue;
      const int32_t o = i * 3;
      int32_t r = FB[o];
      int32_t g = FB[o + 1];
      int32_t b = FB[o + 2];
      if (h > 240) {
        const int32_t e = (h - 240) >> 4 > 255 ? 255 : (h - 240) >> 4;
        r += FIRE[e * 3];
        g += FIRE[e * 3 + 1];
        b += FIRE[e * 3 + 2];
      }
      if (bl) {
        const int32_t e = bl >> 4 > 160 ? 160 : bl >> 4;
        r += e >> 3;
        g += (e * 3) >> 3;
        b += e;
      }
      if (sm) {
        const int32_t e = sm > 120 ? 120 : sm;
        const int32_t w = 80 + imin(176, atRow(BR, x) >> 4);
        r += (e * w) >> 8;
        g += (e * ((w * 15) >> 4)) >> 8;
        b += (e * ((w * 14) >> 4)) >> 8;
      }
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(g > 255 ? 255 : g);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the sparks, each over two LEDs, with a fainter tail
  for (int32_t j = 0; j < sn; j++) {
    const int32_t l = sl[j];
    int32_t cr, cg, cb;
    if (l > 110) {
      cr = 255;
      cg = 226;
      cb = 140;
    } else if (l > 50) {
      cr = 255;
      cg = 120 + (l - 50);
      cb = 30;
    } else {
      cr = 90 + l * 3;
      cg = 20 + l;
      cb = 0;
    }
    spark(sx[j], sy[j], cr, cg, cb, 256);
    spark(sx[j] - svx[j] * 3, sy[j] - svy[j] * 3, cr, cg, cb, 96);
  }
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t k = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  PFCanvas::present();
}
}  // namespace FireLay
