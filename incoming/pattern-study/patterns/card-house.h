// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Card House
// Author:  patternflow-lab
// Lineage: original, pattern round 541; a house of cards stands only by friction at the feet of each leaning pair, so a card that slips takes down exactly the cards it was holding up
// Twin:    incoming/pattern-study/patterns/card-house.js (the JavaScript is the source of truth)
//
// The device's copy of Card House, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The house is at most 100 slots and the
// table at most 96 loose cards; they move 30 times a second, and a tick is a
// pass over the slots to see what lost its footing and a pass over the loose
// cards to drop them. The room is drawn once into a background at load. A
// frame copies it, adds the two window panes of daylight inside their boxes
// only, and then lays every card over it as a flat quad: three corners
// projected, U, V and depth stepped linearly across its box, so an LED of card
// is three adds, four compares and a depth test against a 16-bit depth
// buffer. The lying cards go down oldest first, found by a pass over the 96
// each time. No libm call runs after setup(), nothing is allocated after it,
// and the three big buffers come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace CardHouse {
const char* NAME = "Card House";
const char* const KNOB_LABELS[4] = {"Lean", "Storeys", "Grip", "Hand"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 33333;
constexpr int MAXSLOT = 100;
constexpr int MAXF = 96;
constexpr int32_t X0 = 32 * 256;
constexpr int32_t Y0 = 119 * 256;
constexpr int32_t YAW = 56;
constexpr int32_t PITCH = 62;
constexpr int32_t GRAV = 22;
static const int32_t DECK[7][3] = {
    {204, 20, 34}, {24, 58, 210}, {14, 150, 70}, {228, 166, 16}, {128, 36, 200}, {8, 150, 170}, {218, 38, 118},
};
constexpr int32_t ND = 7;

// knobs, opening where the Lab opens them
float leanK = 0.0f;
float storeysK = 2.0f;
float gripK = 0.0f;
float handK = 0.06f;

static int32_t SIN[1024];
static int32_t SPEC[257];
static int32_t CP = 0, SP = 0, CT = 0, ST = 0, VX = 0, VY = 0, VZ = 0;
static int32_t LD[3], HD[3];
static bool tabled = false;

static uint8_t* BG = nullptr;
static uint8_t* FB = nullptr;
static int16_t* ZB = nullptr;

// the slots of the house
static int8_t kind[MAXSLOT], sk[MAXSLOT], sj[MAXSLOT];
static int8_t st[MAXSLOT];  // 0 empty, 1 standing, 2 being set, 3 about to fall
static int16_t tm[MAXSLOT];
static int8_t col[MAXSLOT], face[MAXSLOT];
static int16_t jg[MAXSLOT], jp[MAXSLOT], jx[MAXSLOT];
static int8_t paired[MAXSLOT];
static int32_t ns = 0;
static int32_t hx[MAXSLOT], hy[MAXSLOT], hz[MAXSLOT], hpsi[MAXSLOT], hgam[MAXSLOT];
// loose cards
static int8_t fs[MAXF];  // 0 free, 1 falling, 2 lying, 3 swept, 4 settling
static int8_t fst[MAXF];
static int32_t ftg[MAXF], ftr[MAXF];
static int32_t fx[MAXF], fy[MAXF], fz[MAXF], vx[MAXF], vy[MAXF], vz[MAXF];
static int32_t fpsi[MAXF], fgam[MAXF], frho[MAXF], wpsi[MAXF], wgam[MAXF], wrho[MAXF];
static int32_t fL[MAXF], fS[MAXF], fseq[MAXF], fph[MAXF];
static int8_t fcol[MAXF], fface[MAXF];
static int32_t seq = 0;

static int init = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15, nst = 0, alpha = 57;
static int32_t L = 0, S = 0, P = 0, HS = 0;
static int32_t deck = 0, phase = 0, waitT = 0, slipT = 0, standT = 0, sweepT = 0, busy = 0;
static int32_t sun = 70318080, cq1 = 0, cq2 = 0, cq3 = 0, felt0 = H;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }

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
static inline int32_t tdiv(int64_t a, int64_t b) { return (int32_t)(a / b); }
static inline int32_t shr(int64_t a, int s) { return (int32_t)(a >> s); }

static void unit(int32_t x, int32_t y, int32_t z, int32_t* o) {
  const int32_t m = isqrt(x * x + y * y + z * z);
  o[0] = (x * 16384) / m;
  o[1] = (y * 16384) / m;
  o[2] = (z * 16384) / m;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  CP = cosq(YAW);
  SP = sinq(YAW);
  CT = cosq(PITCH);
  ST = sinq(PITCH);
  VX = (SP * CT) >> 14;
  VY = ST;
  VZ = -((CP * CT) >> 14);
  unit(80, 150, -90, LD);
  unit(LD[0] + VX, LD[1] + VY, LD[2] + VZ, HD);
  for (int d = 0; d <= 256; d++) {
    const int32_t e = d - 200;
    SPEC[d] = e > 0 ? (e * e * 90) / 3136 : 0;
  }
  tabled = true;
}

// the room: a dark wall, the lamp's glow at the upper left, and the felt under the lamp
static void background() {
  for (int y = 0; y < H; y++) {
    const int32_t zt = ((Y0 - (y * 256 + 128)) * 16384) / ST;
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      if (zt < 62 * 256 && zt > -60 * 256) {
        const int32_t xr = x * 256 + 128 - X0;
        const int32_t tx = ((xr * CP) >> 14) - ((zt * SP) >> 14);
        const int32_t tz = ((xr * SP) >> 14) + ((zt * CP) >> 14);
        const int32_t dx = (tx + 6 * 256) >> 8, dz = (tz - 4 * 256) >> 8;
        const int32_t d2 = dx * dx + dz * dz;
        const int32_t pool = (256 * 1400) / (1400 + d2);
        const int32_t nz = ((x * 7 + (y >> 1) * 13 + ((x >> 1) * (y >> 1) * 5)) & 7) - 3;
        int32_t r = 10 + ((pool * 30) >> 8) + nz, g = 52 + ((pool * 96) >> 8) + nz * 2, b = 30 + ((pool * 44) >> 8) + nz;
        if (zt > 58 * 256) {
          r = 34;
          g = 20;
          b = 12;
        }
        if (y < felt0) felt0 = y;
        BG[q] = (uint8_t)(r < 0 ? 0 : r);
        BG[q + 1] = (uint8_t)g;
        BG[q + 2] = (uint8_t)(b < 0 ? 0 : b);
      } else {
        const int32_t dx = x + 14, dy = y + 20;
        const int32_t d2 = dx * dx + dy * dy;
        const int32_t glow = (256 * 900) / (900 + d2);
        BG[q] = (uint8_t)(4 + ((glow * 46) >> 8));
        BG[q + 1] = (uint8_t)(3 + ((glow * 30) >> 8));
        BG[q + 2] = (uint8_t)(2 + ((glow * 16) >> 8));
      }
    }
  }
}

// the daylight from two windows on the wall behind, crossing it in 300 seconds half a crossing apart, dimmed by passing clouds
static void daylight() {
  const int32_t f16 = sun / 4578;
  const int32_t py = 16 * 256 + ((sinq(f16 >> 6) * 10 * 256) >> 14);
  int32_t cl = 224 + ((sinq(cq1 >> 16) * 30 + sinq(cq2 >> 16) * 22 + sinq(cq3 >> 16) * 16) >> 14);
  cl = cl < 80 ? 80 : cl > 256 ? 256 : cl;
  for (int w = 0; w < 2; w++) {
    const int32_t fw = (f16 + w * 32768) & 65535;
    const int32_t px = 70 * 256 - (fw >> 1);
    const int32_t ww = (w == 0 ? 24 : 18) * 256, hh = (w == 0 ? 40 : 34) * 256;
    int32_t y0 = py >> 8, y1 = (py + hh) >> 8;
    if (y0 < 0) y0 = 0;
    if (y1 > felt0 - 1) y1 = felt0 - 1;
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t v = y * 256 + 128 - py;
      if (v < 0 || v >= hh) continue;
      const int32_t sk = (v * 102) >> 8;
      for (int32_t x = 0; x < W; x++) {
        const int32_t u = x * 256 + 128 - px - sk;
        if (u < 0 || u >= ww) continue;
        const int32_t du = u - (ww >> 1), dv = v - (hh >> 1);
        int32_t m = du < 0 ? -du : du;
        const int32_t mv = dv < 0 ? -dv : dv;
        if (mv < m) m = mv;
        if (m < 96) continue;
        int32_t e = u;
        if (ww - u < e) e = ww - u;
        if (v < e) e = v;
        if (hh - v < e) e = hh - v;
        if (e > 256) e = 256;
        if (m < 224) e = (e * (m - 96)) >> 7;
        const int32_t fade = 256 - ((v >> 8) * 80 * 256) / hh;
        const int32_t cov = (((e * cl) >> 8) * fade) >> 8;
        const int q = (y * W + x) * 3;
        const int32_t r = FB[q] + ((156 * cov) >> 8), g = FB[q + 1] + ((142 * cov) >> 8), b = FB[q + 2] + ((116 * cov) >> 8);
        FB[q] = (uint8_t)(r > 255 ? 255 : r);
        FB[q + 1] = (uint8_t)(g > 255 ? 255 : g);
        FB[q + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
}

static void pose() {
  const int32_t a = alpha, sa = sinq(a);
  const int32_t half = (L * sa) >> 14;
  for (int i = 0; i < ns; i++) {
    const int32_t k = sk[i], j = sj[i], m = nst - k;
    const int32_t ax = ((2 * j - (m - 1)) * P) >> 1;
    const int32_t by = k * (HS + 40);
    if (kind[i] == 2) {
      hx[i] = ax + jx[i];
      hy[i] = by + HS + 20;
      hz[i] = -(S >> 1);
      hpsi[i] = jp[i];
      hgam[i] = -256 * 64;
    } else {
      const int32_t sg = kind[i] == 0 ? -1 : 1;
      hx[i] = ax + sg * half + jx[i];
      hy[i] = by;
      hz[i] = -(S >> 1);
      hpsi[i] = jp[i];
      hgam[i] = sg * a * 64 + jg[i];
    }
  }
}

// the plan: card size, spacing and every slot's pose, from Lean, Storeys and the hand's errors
static void plan() {
  const int32_t a = alpha, sa = sinq(a), ca = cosq(a);
  const int32_t pr = 2 * sa + 983;
  const int32_t wq = (int32_t)((((int64_t)(nst - 1) * pr + 2 * sa) * CP) >> 14) + ((11633 * SP) >> 14);
  const int32_t hq = (int32_t)(((int64_t)nst * ca * CT) >> 14) + ((11633 * ST) >> 14);
  int32_t l = (62 * 256 * 16384) / wq;
  const int32_t lh = (108 * 256 * 16384) / hq;
  if (lh < l) l = lh;
  if (l > 26 * 256) l = 26 * 256;
  L = l;
  S = (L * 11633) >> 14;
  P = (L * pr) >> 14;
  HS = (L * ca) >> 14;
  int i = 0;
  for (int k = 0; k < nst; k++) {
    const int m = nst - k;
    for (int j = 0; j < m; j++) {
      for (int side = 0; side < 2; side++) {
        kind[i] = (int8_t)side;
        sk[i] = (int8_t)k;
        sj[i] = (int8_t)j;
        i++;
      }
    }
    for (int j = 0; j < m - 1; j++) {
      kind[i] = 2;
      sk[i] = (int8_t)k;
      sj[i] = (int8_t)j;
      i++;
    }
  }
  ns = i;
  pose();
}

// slots are laid storey by storey: pairs (two each), then roofs
static int32_t slot(int32_t kd, int32_t k, int32_t j) {
  int32_t i = 0;
  for (int32_t q = 0; q < k; q++) i += 3 * (nst - q) - 1;
  return kd == 2 ? i + 2 * (nst - k) + j : i + 2 * j + kd;
}
static inline bool up(int32_t i) { return st[i] == 1 || st[i] == 3; }

static bool canSet(int32_t i) {
  const int32_t k = sk[i], j = sj[i];
  if (kind[i] == 2) {
    for (int d = 0; d < 2; d++)
      for (int side = 0; side < 2; side++)
        if (st[slot(side, k, j + d)] != 1) return false;
    return true;
  }
  if (kind[i] == 1 && st[slot(0, k, j)] != 1) return false;
  return k == 0 || st[slot(2, k - 1, j)] == 1;
}

static bool unheld(int32_t i) {
  const int32_t k = sk[i], j = sj[i];
  if (kind[i] == 2) {
    for (int d = 0; d < 2; d++)
      for (int side = 0; side < 2; side++)
        if (!up(slot(side, k, j + d))) return true;
    return false;
  }
  if (paired[i] && !up(slot(1 - kind[i], k, j))) return true;
  return k > 0 && !up(slot(2, k - 1, j));
}

static void doom(int32_t i, int32_t t) {
  if (st[i] == 1) {
    st[i] = 3;
    tm[i] = (int16_t)t;
  }
}

// a slot's card lets go: it becomes a loose card falling from where it stood
static void release(int32_t i) {
  int f = -1;
  for (int q = 0; q < MAXF; q++)
    if (fs[q] == 0) {
      f = q;
      break;
    }
  if (f < 0) {
    int best = -1;
    int32_t bs = 0;
    for (int q = 0; q < MAXF; q++)
      if (fs[q] == 2 && (best < 0 || fseq[q] - bs < 0)) {
        best = q;
        bs = fseq[q];
      }
    f = best < 0 ? 0 : best;
  }
  fs[f] = 1;
  fx[f] = hx[i];
  fy[f] = hy[i];
  fz[f] = hz[i];
  fpsi[f] = hpsi[i];
  fgam[f] = hgam[i];
  frho[f] = 0;
  fL[f] = L;
  fS[f] = S;
  fcol[f] = col[i];
  fface[f] = face[i];
  const int32_t out = hx[i] > 0 ? 1 : hx[i] < 0 ? -1 : ((rnd32() & 1) ? 1 : -1);
  vx[f] = out * (20 + rndi(70));
  vy[f] = 10 + rndi(30);
  vz[f] = -(10 + rndi(60));
  wpsi[f] = rndi(1200) - 600;
  wgam[f] = (kind[i] == 2 ? 1 : out) * (500 + rndi(1300));
  wrho[f] = rndi(1600) - 800;
  fph[f] = rndi(1024);
  st[i] = 0;
  paired[i] = 0;
  const int32_t g = (k3 + 256) >> 1;
  if (kind[i] < 2) {
    for (int d = -1; d <= 1; d += 2) {
      const int32_t j = sj[i] + d;
      if (j < 0 || j >= nst - sk[i]) continue;
      if (rndi(256) < (((256 - g) * (256 - g) * 240) >> 16)) {
        const int32_t side = (int32_t)(rnd32() & 1);
        const int32_t t = 2 + rndi(6);
        doom(slot(side, sk[i], j), t);
      }
    }
  }
}

// the lowest corner of a loose card above the felt, Q8
static int32_t lowest(int f) {
  const int32_t cl = fL[f], cs = fS[f];
  const int32_t gm = fgam[f] >> 6, rh = frho[f] >> 6;
  const int32_t e1y = (cl * cosq(gm)) >> 14;
  const int32_t e2y = (((cs * sinq(rh)) >> 14) * sinq(gm)) >> 14;
  int32_t lo = 0;
  if (e1y < lo) lo = e1y;
  if (e2y < lo) lo = e2y;
  if (e1y + e2y < lo) lo = e1y + e2y;
  return fy[f] + lo;
}

static void tick() {
  const int32_t g = (k3 + 256) >> 1, hand = (k4 + 256) >> 1;
  int pending = 0;
  for (int i = 0; i < ns; i++) {
    if (st[i] == 3) {
      pending = 1;
      if (--tm[i] <= 0) release(i);
    }
  }
  for (int i = 0; i < ns; i++)
    if (st[i] == 1 && unheld(i)) {
      doom(i, 2 + rndi(6));
      pending = 1;
    }
  if (busy >= 0 && busy < ns && st[busy] == 2) {
    if (--tm[busy] <= 0) {
      const int32_t i = busy;
      st[i] = 1;
      const int32_t mate = slot(0, sk[i], sj[i]);
      if (kind[i] == 1 && st[mate] == 1) {
        paired[i] = 1;
        paired[mate] = 1;
      }
      busy = -1;
      waitT = 3 + (kind[i] == 2 ? 5 : 0);
      if (rndi(4096) < (((256 - hand) * 70) >> 8)) {
        const int32_t c = rndi(ns);
        if (st[c] == 1 && kind[c] < 2) doom(c, 6);
      }
    }
  } else
    busy = -1;
  if (pending)
    phase = 1;
  else if (phase == 1) {
    phase = 2;
    waitT = 36 + rndi(30);
    int32_t cnt[7] = {0, 0, 0, 0, 0, 0, 0};
    for (int i = 0; i < ns; i++)
      if (st[i] == 1) cnt[col[i]]++;
    cnt[deck] += 1000;
    const int32_t r0 = rndi(ND);
    int32_t best = 0, bc = 0x7fffffff;
    for (int32_t q = 0; q < ND; q++) {
      const int32_t d = (r0 + q) % ND;
      if (cnt[d] < bc) {
        best = d;
        bc = cnt[d];
      }
    }
    deck = best;
  }
  if (waitT > 0)
    waitT--;
  else if (!pending && busy < 0) {
    int32_t nset = 0;
    for (int i = 0; i < ns; i++)
      if (st[i] == 0 && canSet(i)) nset++;
    int32_t pickN = nset > 0 ? rndi(nset) : -1;
    for (int i = 0; i < ns; i++) {
      if (st[i] == 0 && canSet(i) && pickN-- == 0) {
        st[i] = 2;
        tm[i] = 11;
        busy = i;
        paired[i] = 0;
        col[i] = (int8_t)deck;
        face[i] = (int8_t)rndi(6);
        if (face[i] > 2) face[i] = 0;
        const int32_t sh = 256 - hand;
        jg[i] = (int16_t)(((rndi(2 * 1280 + 1) - 1280) * sh) >> 8);
        jp[i] = (int16_t)(((rndi(2 * 1920 + 1) - 1920) * sh) >> 8);
        jx[i] = (int16_t)(((rndi(2 * 280 + 1) - 280) * sh) >> 8);
        phase = 0;
        pose();
        break;
      }
    }
  }
  int32_t upc = 0;
  for (int i = 0; i < ns; i++)
    if (st[i] == 1) upc++;
  if (upc == ns)
    standT++;
  else
    standT = 0;
  const int32_t rate = ((alpha - 13) * (384 - g)) >> 8;
  const int32_t fill = (upc << 8) / ns;
  const int32_t thr = standT > 0 ? standT * rate * 27 : (fill * fill * rate) >> 7;
  const bool slip = (int32_t)(rnd32() >> 8) < thr;
  const bool first = slipT > 0 && --slipT == 0;
  if (slip || first) {
    const int32_t span = first ? 2 * nst : ns;
    int32_t pick = -1;
    for (int t = 0; t < 2; t++) {
      const int32_t c0 = rndi(span);
      for (int32_t q = 0; q < span; q++) {
        const int32_t c = (c0 + q) % span;
        if (st[c] == 1 && kind[c] < 2) {
          if (pick < 0 || sk[c] < sk[pick]) pick = c;
          break;
        }
      }
    }
    if (pick >= 0) doom(pick, 1);
  }
  for (int f = 0; f < MAXF; f++) {
    if (fs[f] == 1) {
      vy[f] -= GRAV;
      if (vy[f] < -300) vy[f] = -300;
      fph[f] = (fph[f] + 37) & 1023;
      fx[f] += vx[f] + ((sinq(fph[f]) * 24) >> 14);
      fy[f] += vy[f];
      fz[f] += vz[f];
      fpsi[f] += wpsi[f];
      fgam[f] += wgam[f];
      frho[f] += wrho[f];
      if (lowest(f) <= 0) {
        // it touches the felt and settles flat over six ticks, sliding a little
        fs[f] = 4;
        fst[f] = 6;
        const int32_t gm = ((fgam[f] >> 6) + 4096) & 1023;
        int32_t d = ((gm < 512 ? 256 : 768) * 64 - fgam[f]) & 65535;
        if (d >= 32768) d -= 65536;
        ftg[f] = fgam[f] + d;
        const int32_t rh = ((frho[f] >> 6) + 4096) & 1023;
        int32_t e = ((rh < 256 || rh >= 768 ? 0 : 512) * 64 - frho[f]) & 65535;
        if (e >= 32768) e -= 65536;
        ftr[f] = frho[f] + e;
        vx[f] >>= 1;
        vy[f] = 0;
        vz[f] >>= 1;
      }
    } else if (fs[f] == 4) {
      const int32_t n = fst[f];
      fgam[f] += (ftg[f] - fgam[f]) / n;
      frho[f] += (ftr[f] - frho[f]) / n;
      fx[f] += vx[f];
      fz[f] += vz[f];
      fy[f] -= lowest(f);
      if (--fst[f] <= 0) {
        fs[f] = 2;
        fy[f] = 0;
        fseq[f] = seq++;
        vx[f] = 0;
        vz[f] = 0;
      }
    } else if (fs[f] == 3) {
      fz[f] -= 120;
      if (fz[f] < -90 * 256) fs[f] = 0;
    }
  }
  if (--sweepT <= 0) {
    int best = -1, nl = 0;
    int32_t bs = 0;
    for (int f = 0; f < MAXF; f++)
      if (fs[f] == 2) {
        nl++;
        if (best < 0 || fseq[f] - bs < 0) {
          best = f;
          bs = fseq[f];
        }
      }
    if (best >= 0 && nl > 14) fs[best] = 3;
    sweepT = nl > 40 ? 8 : nl > 26 ? 30 : 90;
  }
}

static void startHouse(bool full) {
  for (int i = 0; i < MAXSLOT; i++) {
    st[i] = 0;
    paired[i] = 0;
    jg[i] = 0;
    jp[i] = 0;
    jx[i] = 0;
  }
  plan();
  if (full) {
    const int32_t hand = (k4 + 256) >> 1, sh = 256 - hand;
    for (int i = 0; i < ns; i++) {
      st[i] = 1;
      col[i] = (int8_t)deck;
      face[i] = (int8_t)rndi(6);
      if (face[i] > 2) face[i] = 0;
      jg[i] = (int16_t)(((rndi(2 * 1280 + 1) - 1280) * sh) >> 8);
      jp[i] = (int16_t)(((rndi(2 * 1920 + 1) - 1920) * sh) >> 8);
      jx[i] = (int16_t)(((rndi(2 * 280 + 1) - 280) * sh) >> 8);
      if (kind[i] < 2) paired[i] = 1;
    }
    pose();
  }
  busy = -1;
}

// ---- drawing ----

static inline void proj(int32_t px, int32_t py, int32_t pz, int32_t* o) {
  const int32_t xr = ((px * CP) >> 14) + ((pz * SP) >> 14);
  const int32_t zr = ((pz * CP) >> 14) - ((px * SP) >> 14);
  o[0] = X0 + xr;
  o[1] = Y0 - (((py * CT) >> 14) + ((zr * ST) >> 14));
  o[2] = (((zr * CT) >> 14) - ((py * ST) >> 14)) >> 1;
}

static inline uint8_t lit(int32_t v, int32_t br, int32_t spec) {
  const int32_t o = ((v * br) >> 8) + spec;
  return (uint8_t)(o > 255 ? 255 : o);
}

// one card: foot corner (x, y, z) Q8, angles Q6 of 1024ths, size Q8; colour and face; which pass
static void card(int32_t x, int32_t y, int32_t z, int32_t psi, int32_t gam, int32_t rho, int32_t cl, int32_t cs, int32_t colI, int32_t fc, bool lying, int32_t dim) {
  const int32_t ps = psi >> 6, gm = gam >> 6, rh = rho >> 6;
  const int32_t sp = sinq(ps), cp = cosq(ps), sg = sinq(gm), cg = cosq(gm), sr = sinq(rh), cr = cosq(rh);
  const int32_t ax = -((sg * cp) >> 14), ay = cg, az = (sg * sp) >> 14;
  const int32_t t1 = (sr * cg) >> 14;
  const int32_t bx = ((t1 * cp) >> 14) + ((cr * sp) >> 14), by = (sr * sg) >> 14, bz = -((t1 * sp) >> 14) + ((cr * cp) >> 14);
  const int32_t e1x = (cl * ax) >> 14, e1y = (cl * ay) >> 14, e1z = (cl * az) >> 14;
  const int32_t e2x = (cs * bx) >> 14, e2y = (cs * by) >> 14, e2z = (cs * bz) >> 14;
  int32_t p0[3], p1[3], p2[3];
  proj(x, y, z, p0);
  proj(x + e1x, y + e1y, z + e1z, p1);
  proj(x + e2x, y + e2y, z + e2z, p2);
  const int32_t ox = p0[0] >> 4, oy = p0[1] >> 4;
  const int32_t Ax = (p1[0] >> 4) - ox, Ay = (p1[1] >> 4) - oy, Bx = (p2[0] >> 4) - ox, By = (p2[1] >> 4) - oy;
  const int32_t det = Ax * By - Ay * Bx;
  if (det > -48 && det < 48) return;
  const int32_t Ux = tdiv((int64_t)By * 16 * 4096, det), Uy = tdiv((int64_t)(-Bx) * 16 * 4096, det);
  const int32_t Uc = tdiv(((int64_t)(8 - ox) * By - (int64_t)(8 - oy) * Bx) * 4096, det);
  const int32_t Vx = tdiv((int64_t)(-Ay) * 16 * 4096, det), Vy = tdiv((int64_t)Ax * 16 * 4096, det);
  const int32_t Vc = tdiv(((int64_t)Ax * (8 - oy) - (int64_t)Ay * (8 - ox)) * 4096, det);
  const int32_t d1 = p1[2] - p0[2], d2 = p2[2] - p0[2];
  const int32_t Zx = shr((int64_t)Ux * d1 + (int64_t)Vx * d2, 12), Zy = shr((int64_t)Uy * d1 + (int64_t)Vy * d2, 12);
  const int32_t Zc = p0[2] + shr((int64_t)Uc * d1 + (int64_t)Vc * d2, 12);
  int32_t xa = p0[0], xb = p0[0], ya = p0[1], yb = p0[1];
  const int32_t cx[3] = {p1[0], p2[0], p1[0] + p2[0] - p0[0]};
  const int32_t cy[3] = {p1[1], p2[1], p1[1] + p2[1] - p0[1]};
  for (int q = 0; q < 3; q++) {
    if (cx[q] < xa) xa = cx[q];
    if (cx[q] > xb) xb = cx[q];
    if (cy[q] < ya) ya = cy[q];
    if (cy[q] > yb) yb = cy[q];
  }
  int32_t x0 = xa >> 8, x1 = (xb >> 8) + 1, y0 = ya >> 8, y1 = (yb >> 8) + 1;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 > x1 || y0 > y1) return;
  const int32_t nx = ((ay * bz) >> 14) - ((az * by) >> 14), ny = ((az * bx) >> 14) - ((ax * bz) >> 14), nz = ((ax * by) >> 14) - ((ay * bx) >> 14);
  const int32_t vd = ((nx * VX) >> 14) + ((ny * VY) >> 14) + ((nz * VZ) >> 14);
  const int32_t sd = vd >= 0 ? 1 : -1;
  const int32_t ld = sd * (((nx * LD[0]) >> 14) + ((ny * LD[1]) >> 14) + ((nz * LD[2]) >> 14));
  const int32_t hd = sd * (((nx * HD[0]) >> 14) + ((ny * HD[1]) >> 14) + ((nz * HD[2]) >> 14));
  const int32_t br = ((110 + (ld > 0 ? (ld * 190) >> 14 : 0)) * dim) >> 8;
  const int32_t spec = (SPEC[hd > 0 ? hd >> 6 : 0] * (dim - 160)) / 96;
  const bool showFace = (sd > 0) == (fc > 0);
  int32_t fr, fg, fb, orr, og, ob;
  if (showFace) {
    fr = 236;
    fg = 232;
    fb = 222;
    if (fc == 2) {
      orr = 24;
      og = 22;
      ob = 30;
    } else {
      orr = 214;
      og = 22;
      ob = 36;
    }
  } else {
    fr = DECK[colI][0];
    fg = DECK[colI][1];
    fb = DECK[colI][2];
    orr = (fr * 5 + 765) >> 3;
    og = (fg * 5 + 765) >> 3;
    ob = (fb * 5 + 765) >> 3;
  }
  const uint8_t R0 = lit(240, br, spec), G0 = lit(236, br, spec), B0 = lit(226, br, spec);
  const uint8_t R1 = lit(fr, br, spec), G1 = lit(fg, br, spec), B1 = lit(fb, br, spec);
  const uint8_t R2 = lit(orr, br, spec), G2 = lit(og, br, spec), B2 = lit(ob, br, spec);
  const int32_t ru = (4096 * 180) / cl, rv = (4096 * 180) / cs;
  for (int32_t py = y0; py <= y1; py++) {
    int32_t U = Uc + Uy * py + Ux * x0, V = Vc + Vy * py + Vx * x0, Z = Zc + Zy * py + Zx * x0;
    for (int32_t px = x0; px <= x1; px++, U += Ux, V += Vx, Z += Zx) {
      if (U < 0 || U >= 4096 || V < 0 || V >= 4096) continue;
      const int p = py * W + px;
      if (lying ? Z > ZB[p] + 3 : Z >= ZB[p]) continue;
      ZB[p] = (int16_t)Z;
      const int q = p * 3;
      if (U < ru || U >= 4096 - ru || V < rv || V >= 4096 - rv) {
        FB[q] = R0;
        FB[q + 1] = G0;
        FB[q + 2] = B0;
        continue;
      }
      const int32_t du = (U - 2048) >> 4, dv = (V - 2048) >> 4;
      const bool inner = showFace ? (du < 0 ? -du : du) * 3 + (dv < 0 ? -dv : dv) * 4 < 260 : du * du * 3 + dv * dv * 5 < 5000;
      if (inner) {
        FB[q] = R2;
        FB[q + 1] = G2;
        FB[q + 2] = B2;
      } else {
        FB[q] = R1;
        FB[q + 1] = G1;
        FB[q + 2] = B1;
      }
    }
  }
}

static void reset() {
  init = 0;
  acc = 0;
  k1 = 0;
  k2 = 512;
  k3 = 0;
  k4 = 15;
  nst = 0;
  alpha = 57;
  L = S = P = HS = 0;
  ns = 0;
  seq = 0;
  deck = phase = waitT = slipT = standT = sweepT = busy = 0;
  sun = 70318080;
  cq1 = cq2 = cq3 = 0;
  felt0 = H;
  for (int i = 0; i < MAXSLOT; i++) {
    kind[i] = sk[i] = sj[i] = st[i] = col[i] = face[i] = paired[i] = 0;
    tm[i] = jg[i] = jp[i] = jx[i] = 0;
    hx[i] = hy[i] = hz[i] = hpsi[i] = hgam[i] = 0;
  }
  for (int f = 0; f < MAXF; f++) {
    fs[f] = fcol[f] = fface[f] = fst[f] = 0;
    ftg[f] = ftr[f] = 0;
    fx[f] = fy[f] = fz[f] = vx[f] = vy[f] = vz[f] = 0;
    fpsi[f] = fgam[f] = frho[f] = wpsi[f] = wgam[f] = wrho[f] = 0;
    fL[f] = fS[f] = fseq[f] = fph[f] = 0;
  }
  background();
}

void setup() {
  if (!tabled) tables();
  if (!BG) BG = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  if (!ZB) ZB = (int16_t*)PFMem::alloc(NPX * 2);
  if (BG && FB && ZB) reset();
}

static bool ready() { return BG && FB && ZB; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &leanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &storeysK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &gripK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &handK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(leanK, -256, 256);
  k2 = knob256(storeysK, 0, 1024);
  k3 = knob256(gripK, -256, 256);
  k4 = knob256(handK, -256, 256);
  const int32_t nn = 4 + ((k2 + 128) >> 8);
  const int32_t al = 43 + ((k1 * 20) >> 8);
  if (!init) {
    init = 1;
    nst = nn;
    alpha = al;
    deck = rndi(ND);
    startHouse(true);
    // a few cards from earlier falls lie on the felt
    for (int c = 0; c < 9; c++) {
      const int f = c;
      fs[f] = 2;
      fx[f] = (rndi(60) - 30) * 256;
      fz[f] = -(4 + rndi(26)) * 256;
      fy[f] = 0;
      fpsi[f] = rndi(1024) * 64;
      fgam[f] = 256 * 64;
      frho[f] = (rndi(2) * 512) * 64;
      fL[f] = L;
      fS[f] = S;
      fcol[f] = (int8_t)rndi(ND);
      fface[f] = (int8_t)rndi(6);
      if (fface[f] > 2) fface[f] = 0;
      fseq[f] = seq++;
    }
    // the picture opens on a finished house, and a second and a half later a foot slips
    slipT = 45;
    sweepT = 90;
  }
  if (nn != nst) {
    // a new size: the whole house comes down and the hands start again
    for (int i = 0; i < ns; i++)
      if (st[i] == 1 || st[i] == 3) release(i);
    nst = nn;
    startHouse(false);
    phase = 1;
  }
  if (al != alpha) {
    alpha = al;
    plan();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
  // the daylight crosses in 300 seconds; clouds pass at 13.4, 9.6 and 6.1 seconds
  sun = (sun + us) % 300000000;
  cq1 = (cq1 + us * 5) & 67108863;
  cq2 = (cq2 + us * 7) & 67108863;
  cq3 = (cq3 + us * 11) & 67108863;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < NPX * 3; i++) FB[i] = BG[i];
  daylight();
  for (int i = 0; i < NPX; i++) ZB[i] = 32767;
  // the cards lying on the felt, oldest first so the newer lie on top
  int32_t last = -1;
  for (;;) {
    int best = -1;
    int32_t bs = 0;
    for (int f = 0; f < MAXF; f++) {
      if (fs[f] != 2 && fs[f] != 3) continue;
      if (last >= 0 && fseq[f] - last <= 0) continue;
      if (best < 0 || fseq[f] - bs < 0) {
        best = f;
        bs = fseq[f];
      }
    }
    if (best < 0) break;
    last = bs;
    card(fx[best], 0, fz[best], fpsi[best], fgam[best], frho[best], fL[best], fS[best], fcol[best], fface[best], true, 160);
  }
  // the house, and the card in the hand
  for (int i = 0; i < ns; i++) {
    if (st[i] == 1 || st[i] == 3)
      card(hx[i], hy[i], hz[i], hpsi[i], hgam[i], 0, L, S, col[i], face[i], false, 256);
    else if (st[i] == 2) {
      const int32_t e = tm[i] * 23;
      const int32_t e2 = (e * e) >> 8;
      card(hx[i] + e2 * 8, hy[i] + e2 * 34, hz[i] - e2 * 4, hpsi[i] + e * 8, hgam[i] - e * 20, 0, L, S, col[i], face[i], false, 256);
    }
  }
  for (int f = 0; f < MAXF; f++) {
    if (fs[f] == 1 || fs[f] == 4) {
      const int32_t dim = fs[f] == 4 ? 256 - (6 - fst[f]) * 16 : 256;
      card(fx[f], fy[f], fz[f], fpsi[f], fgam[f], frho[f], fL[f], fS[f], fcol[f], fface[f], false, dim);
    }
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int q = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  PFCanvas::present();
}

}  // namespace CardHouse
