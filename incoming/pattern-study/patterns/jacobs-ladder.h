// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Jacob's Ladder
// Author:  patternflow-lab
// Lineage: original, pattern round 548; the climbing arc of the Jacob's ladder, a high-voltage spark gap whose arc is lifted by its own convection up a pair of diverging electrodes until it is too long to sustain
// Twin:    incoming/pattern-study/patterns/jacobs-ladder.js (the JavaScript is the source of truth)
//
// The device's copy of Jacob's Ladder, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The arcs run 60 ticks a second: up to nine
// arcs of 24 points each rise, kink, short across their loops and are spread
// evenly along their length again (one integer square root a point), and up
// to eight wisps rise and fade. A frame clears a glow buffer and lays each
// stretch of arc, wisp and flash into it: for each LED in the stretch's box,
// six multiplies, one compare and a profile read, kept where it is the
// brightest. Then each LED sums one product of two table reads for each arc
// and flash that lights the wall, blends the wire it may stand on, and adds
// the glow's colour from a 512-entry ramp. No libm call runs after setup(),
// nothing is allocated after it, and the glow buffer and the wire map come
// from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace JacobsLadder {
const char* NAME = "Jacob's Ladder";
const char* const KNOB_LABELS[4] = {"Horns", "Wires", "Current", "Lift"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t TICK = 16667;
constexpr int WARM = 600;
constexpr int M = 16;
constexpr int NG = 9;
constexpr int NW = 8;
constexpr int NF = 8;
constexpr int YT = 6;
constexpr int YB = 122;
constexpr int YS = 119;
constexpr int PN = 256;

// knobs, opening where the Lab opens them
float hornsK = 0.0f;
float wiresK = 2.0f;
float currentK = 0.0f;
float liftK = 0.06f;

static int32_t SIN[1024];
static int32_t OCT[513];
static int16_t PROF[PN];
static uint8_t RR[512], RG[512], RB[512];
static int32_t GT[160];
static int32_t MID[M];
static int32_t COV[64];
static uint8_t HR[256], HG[256], HB[256];
static bool tabled = false;

static uint16_t* GL = nullptr;  // the glow
static uint8_t* RC = nullptr;   // how much of each LED a wire covers
static int8_t* RWI = nullptr;   // and which wire
static int32_t* AM = nullptr;   // the wall light, one for each 2 x 2 LEDs
static uint8_t* WRC = nullptr;  // and the wall's colour there
static uint8_t* WGC = nullptr;
static uint8_t* WBC = nullptr;

static int init = 0;
static int32_t acc = 0, tk = 0;
static uint32_t rng = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, sk1 = 9999, sk2 = -1, nw = 4;
static int32_t F[H + 1];
static int32_t xb[10], xt[10];
static int32_t st[NG], waitT[NG], age[NG], len[NG], lim[NG], hot[NG], pk[NG], fl[NG], flT[NG];
static int32_t ax[NG * M], ay[NG * M];
static int32_t wx[NW * M], wy[NW * M], wl[NW], wb[NW], wa[NW];
static int32_t wn = 0;
static int32_t fx[NF], fy[NF], fl2[NF], fa[NF];
static int32_t fn = 0;
static int16_t heat[10 * H];
static int32_t rf = 0;
static int32_t sp1 = 0, sp2 = 0, ev = 0, evT = 0, evL = 0, evD = 0, sup = 256;
static int32_t tx[M], ty[M], cl[M];
static int32_t SX[NG + NF], SY[NG + NF], SP[NG + NF], SU[NG + NF];
static int32_t GXS[(NG + NF) * 32], GYS[NG + NF], RK[NG + NF];

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t oct(int32_t e) { return OCT[e < -256 ? 0 : e > 256 ? 512 : e + 256]; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd32() >> 16) * (uint32_t)m) >> 16); }

// the arcs' own generator: xorshift32
static inline uint32_t xr() {
  uint32_t x = rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rng = x;
  return x;
}
static inline int32_t xri(int32_t m) { return (int32_t)(((xr() >> 16) * (uint32_t)m) >> 16); }

// how many LEDs round a glow reaches at a width: the smallest r with r * r * sc >= 4096
static inline int32_t reach(int32_t sc) {
  int32_t r = 1;
  while (r < 6 && r * r * sc < 4096) r++;
  return r;
}

static int32_t isqrt(int32_t v) {
  int32_t r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b != 0) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  {
    int32_t v = 2048 * 256;
    for (int i = 0; i <= 512; i++) {
      OCT[i] = v >> 8;
      v = (int32_t)(((int64_t)v * 65713) >> 16);
    }
  }
  for (int d = 0; d < PN; d++) {
    const int32_t core = d < 28 ? ((28 - d) * 255) / 28 : 0;
    PROF[d] = (int16_t)(core + ((150 * (256 - d) * (256 - d)) >> 16));
  }
  for (int i = 0; i < 512; i++) {
    int32_t r, g, b;
    if (i < 128) {
      r = (i * 40) / 128;
      g = (i * 14) / 128;
      b = (i * 170) / 128;
    } else if (i < 256) {
      r = 40 + ((i - 128) * 110) / 128;
      g = 14 + ((i - 128) * 96) / 128;
      b = 170 + ((i - 128) * 85) / 128;
    } else {
      r = 150 + ((i - 256) * 85) / 128;
      g = 110 + ((i - 256) * 125) / 128;
      b = 255;
    }
    RR[i] = (uint8_t)(r > 255 ? 255 : r);
    RG[i] = (uint8_t)(g > 255 ? 255 : g);
    RB[i] = (uint8_t)b;
  }
  for (int d = 0; d < 160; d++) {
    const int32_t q = (256 * 256) / (256 + d * d);
    GT[d] = (q * q) >> 8;
  }
  for (int i = 0; i < M; i++) MID[i] = (4 * i * (M - 1 - i) * 256) / ((M - 1) * (M - 1));
  for (int b = 0; b < 16; b++) {
    const int32_t f = b * 16 + 8;
    for (int i = 0; i < 4; i++) {
      const int32_t lo = (i - 1) * 256 - f, hi = lo + 256;
      const int32_t ov = (hi < 282 ? hi : 282) - (lo > -282 ? lo : -282);
      COV[b * 4 + i] = ov <= 0 ? 0 : ov > 255 ? 255 : ov;
    }
  }
  for (int i = 0; i < 256; i++) {
    HR[i] = (uint8_t)(i < 128 ? (i * 200) / 128 : 200 + ((i - 128) * 55) / 128);
    HG[i] = (uint8_t)(i < 96 ? (i * 20) / 96 : 20 + ((i - 96) * 150) / 160);
    HB[i] = (uint8_t)(i < 192 ? 0 : ((i - 192) * 60) / 64);
  }
  tabled = true;
}

// a wire's x at a height in Q8, Q8
static int32_t wireX(int32_t i, int32_t yq) {
  int32_t y = yq >> 8;
  y = y < 0 ? 0 : y >= H ? H - 1 : y;
  const int32_t fr = yq - (y << 8);
  const int32_t f = F[y] + (((F[y + 1] - F[y]) * (fr < 0 ? 0 : fr > 255 ? 255 : fr)) >> 8);
  return xb[i] + (((xt[i] - xb[i]) * f) >> 12);
}

// the wires' shape: Horns bends every wire the same way, row by row
static void shape() {
  for (int y = 0; y <= H; y++) {
    const int32_t u = y >= YB ? 0 : y <= YT ? 4096 : ((YB - y) * 4096) / (YB - YT);
    const int32_t v = 4096 - u, v2 = (v * v) >> 12, v4 = (v2 * v2) >> 12;
    const int32_t fA = 4096 - v4;
    const int32_t u2 = (u * u) >> 12, fB = (u2 * u) >> 12;
    F[y] = k1 < 0 ? u + (((fA - u) * -k1) >> 8) : u + (((fB - u) * k1) >> 8);
  }
  const int32_t spread = k1 < 0 ? 56 * 256 - ((-k1 * 26 * 256) >> 8) : 56 * 256 + ((k1 * 4 * 256) >> 8);
  for (int i = 0; i < nw; i++) {
    const int32_t c2 = 2 * i - (nw - 1);
    xb[i] = 32 * 256 + c2 * 512;
    xt[i] = 32 * 256 + (c2 * (spread >> 1)) / (nw - 1);
  }
  memset(RC, 0, NPX);
  memset(RWI, -1, NPX);
  memset(heat + nw * H, 0, (10 - nw) * H * sizeof(int16_t));
  for (int i = 0; i < nw; i++)
    for (int y = YT; y < YB + 2; y++) {
      const int32_t xc = wireX(i, y * 256 + 128);
      const int32_t base = (xc >> 8) - 1, t = ((xc & 255) >> 4) * 4;
      for (int k = 0; k < 4; k++) {
        const int32_t x = base + k;
        if (x < 0 || x >= W) continue;
        const int32_t c = COV[t + k];
        const int32_t p = y * W + x;
        if (c > RC[p]) {
          RC[p] = (uint8_t)c;
          RWI[p] = (int8_t)i;
        }
      }
    }
  sk1 = k1;
  sk2 = k2;
}

static void flash(int32_t x, int32_t y, int32_t a, int32_t life) {
  const int32_t k = fn;
  fn = (fn + 1) % NF;
  fx[k] = x;
  fy[k] = y;
  fa[k] = a;
  fl2[k] = life;
}

static void strike(int32_t g) {
  const int32_t y0 = YS * 256 + xri(512);
  const int32_t x0 = wireX(g, y0), x1 = wireX(g + 1, y0);
  for (int i = 0; i < M; i++) {
    ax[g * M + i] = x0 + ((x1 - x0) * i) / (M - 1);
    ay[g * M + i] = y0;
  }
  st[g] = 1;
  age[g] = 0;
  lim[g] = 205 + xri(102);
  hot[g] = 180 + xri(153);
  pk[g] = 128 + xri(256);
  fl[g] = 256;
  flT[g] = 256;
  flash((x0 + x1) >> 1, y0, 300, 10);
}

// an arc that lets go floats on as a wisp, torn where it broke
static void release(int32_t g) {
  const int32_t k = wn;
  wn = (wn + 1) % NW;
  for (int i = 0; i < M; i++) {
    wx[k * M + i] = ax[g * M + i];
    wy[k * M + i] = ay[g * M + i];
  }
  wl[k] = 160;
  wb[k] = xri(3);
  wa[k] = (fl[g] * sup) >> 8;
  st[g] = 0;
  waitT[g] = 4 + xri(30 + ((256 - k3) >> 3));
}

// spread an arc's points evenly along it again, and return its length, Q8
static int32_t resample(int32_t g, int32_t n) {
  const int32_t o = g * M;
  cl[0] = 0;
  for (int i = 1; i < n; i++) {
    const int32_t dx = tx[i] - tx[i - 1], dy = ty[i] - ty[i - 1];
    cl[i] = cl[i - 1] + isqrt(dx * dx + dy * dy);
  }
  const int32_t tot = cl[n - 1];
  int32_t j = 0;
  for (int i = 0; i < M; i++) {
    const int32_t t = (tot * i) / (M - 1);
    while (j < n - 2 && cl[j + 1] < t) j++;
    const int32_t sg = cl[j + 1] - cl[j];
    int32_t f = sg > 0 ? ((t - cl[j]) * 256) / sg : 0;
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    ax[o + i] = tx[j] + (((tx[j + 1] - tx[j]) * f) >> 8);
    ay[o + i] = ty[j] + (((ty[j + 1] - ty[j]) * f) >> 8);
  }
  return tot;
}

static void tick() {
  if (rf > 0) rf--;
  tk = (tk + 1) & 1048575;
  const int32_t n = nw;
  // the supply: two slow swells, and now and then a surge or a sag
  sp1 = (sp1 + 26) & 65535;
  sp2 = (sp2 + 16) & 65535;
  int32_t s = 256 + ((sinq(sp1 >> 6) + sinq(sp2 >> 6)) >> 10);
  if (ev == 0) {
    if (--evT <= 0) {
      ev = xri(3) == 0 ? 2 : 1;
      evL = 0;
      evD = 150 + xri(120);
    }
  } else {
    evL++;
    const int32_t e = evL, d = evD;
    const int32_t env = e < 30 ? (e * 256) / 30 : e > d - 40 ? ((d - e) * 256) / 40 : 256;
    s = ev == 1 ? s + ((env * 150) >> 8) : s - ((env * 90) >> 8);
    if (e >= d) {
      ev = 0;
      evT = 3000 + xri(4800);
    }
  }
  sup = s;
  const int32_t lmax = ((((((20 * 256 * oct((k3 * 128) >> 8)) >> 12) * oct(k4)) >> 12) * s) >> 8);
  const int32_t lift = oct((k4 * 300) >> 8);
  const int32_t peak = 150 + ((k4 * 100) >> 8);
  const int32_t t = tk;
  for (int g = 0; g < NG; g++) {
    if (g >= n - 1) {
      st[g] = 0;
      continue;
    }
    if (st[g] == 0) {
      // the supply feeds one fresh strike at a time
      if (--waitT[g] <= 0 && rf <= 0) {
        strike(g);
        rf = nw > 6 ? 200 / (nw - 1) : 40;
      }
      continue;
    }
    const int32_t o = g * M;
    const int32_t a = ++age[g];
    // the flutter of the arc's brightness
    if ((t + g * 7) % 5 == 0) flT[g] = 200 + xri(112);
    fl[g] += (flT[g] - fl[g]) >> 2;
    // the hot air rises faster the longer the arc has burned
    const int32_t rise = ((((60 + ((a < 160 ? a : 160) >> 1)) * lift) >> 12) * hot[g]) >> 8;
    for (int i = 0; i < M; i++) {
      tx[i] = ax[o + i];
      ty[i] = ay[o + i];
    }
    for (int i = 1; i < M - 1; i++) {
      const int32_t x = tx[i], y = ty[i];
      const int32_t pg0 = (peak * pk[g]) >> 8, pg = pg0 > 250 ? 250 : pg0;
      const int32_t up = (rise * (256 - pg + ((pg * MID[i]) >> 8))) >> 8;
      // eddies in the rising air, and the crackle of the arc
      const int32_t ex = (sinq(((y * 3) >> 8) + (t * 5) + g * 211) + sinq(((x * 5 + y * 2) >> 8) - t * 3 + g * 97)) >> 10;
      const int32_t ey = sinq(((x * 4) >> 8) + t * 4 + g * 157) >> 10;
      tx[i] = x + ((ex * (40 + (a < 60 ? a : 60))) >> 6) + xri(97) - 48;
      ty[i] = y - up + ey + xri(65) - 32;
    }
    // tension pulls the kinks straighter
    for (int p = 0; p < 2; p++)
      for (int i = 1; i < M - 1; i++) {
        tx[i] += (tx[i - 1] + tx[i + 1] - 2 * tx[i]) >> 2;
        ty[i] += (ty[i - 1] + ty[i + 1] - 2 * ty[i]) >> 2;
      }
    // the roots slide up their wires after the arc, now and then in a hop
    for (int e = 0; e < 2; e++) {
      const int i = e == 0 ? 0 : M - 1, nb = e == 0 ? 1 : M - 2;
      int32_t y = ty[i];
      if (ty[nb] < y) y += (ty[nb] - y) >> 2;
      if (xri(24) == 0) y -= 128 + xri(512);
      if (y > YS * 256 + 511) y = YS * 256 + 511;
      ty[i] = y;
      tx[i] = wireX(g + e, y);
    }
    // where two parts of the arc touch, it jumps across and drops the loop
    int cut = 0, nn = M;
    for (int i = 0; i < M - 5 && !cut; i++)
      for (int j = i + 5; j < M; j++) {
        const int32_t dx = tx[j] - tx[i], dy = ty[j] - ty[i];
        if (iabs(dx) + iabs(dy) < 300) {
          flash(tx[i], ty[i], 230, 5);
          for (int k = 0; k < M - j; k++) {
            tx[i + 1 + k] = tx[j + k];
            ty[i + 1 + k] = ty[j + k];
          }
          nn = M - (j - i - 1);
          cut = 1;
          break;
        }
      }
    const int32_t L = resample(g, nn);
    len[g] = L;
    // heat where the roots are
    for (int e = 0; e < 2; e++) {
      const int32_t ry = ay[o + (e == 0 ? 0 : M - 1)] >> 8;
      if (ry > 0 && ry < H - 1) {
        const int32_t q = (g + e) * H + ry, add = (s * (k3 + 320)) >> 12;
        heat[q] = (int16_t)(heat[q] + add);
        heat[q - 1] = (int16_t)(heat[q - 1] + (add >> 1));
        heat[q + 1] = (int16_t)(heat[q + 1] + (add >> 1));
      }
    }
    // too long to hold, or off the tips
    const int32_t top = (YT + 1) * 256;
    if (L > ((lmax * lim[g]) >> 8) || ay[o] < top || ay[o + M - 1] < top || ay[o + (M >> 1)] < -512) release(g);
  }
  // wisps rise, spread and fade
  for (int k = 0; k < NW; k++) {
    if (wl[k] <= 0) continue;
    wl[k]--;
    const int32_t o = k * M;
    int32_t cx = 0;
    for (int i = 0; i < M; i++) cx += wx[o + i];
    cx = cx / M;
    for (int i = 0; i < M; i++) {
      wx[o + i] += ((wx[o + i] - cx) >> 9) + (sinq((wy[o + i] >> 6) + t * 6) >> 10);
      wy[o + i] -= 25 + ((MID[i] * 20) >> 8);
    }
  }
  for (int k = 0; k < NF; k++)
    if (fl2[k] > 0) fl2[k]--;
  // the wires cool
  for (int q = 0; q < nw * H; q++) {
    const int32_t h = heat[q];
    heat[q] = (int16_t)(h > 2000 ? 2000 : (h * 252) >> 8);
  }
}

void setup() {
  if (!tabled) tables();
  if (!GL) GL = (uint16_t*)PFMem::alloc(NPX * 2);
  if (!RC) RC = (uint8_t*)PFMem::alloc(NPX);
  if (!RWI) RWI = (int8_t*)PFMem::alloc(NPX);
  if (!AM) AM = (int32_t*)PFMem::alloc(NPX);
  if (!WRC) WRC = (uint8_t*)PFMem::alloc(NPX / 4);
  if (!WGC) WGC = (uint8_t*)PFMem::alloc(NPX / 4);
  if (!WBC) WBC = (uint8_t*)PFMem::alloc(NPX / 4);
}

static bool ready() { return GL && RC && RWI && AM && WRC && WGC && WBC; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &hornsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &wiresK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &currentK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &liftK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(hornsK, -256, 256);
  k2 = knob256(wiresK, 0, 1024);
  k3 = knob256(currentK, -256, 256);
  k4 = knob256(liftK, -256, 256);
  nw = 2 + (((k2 + 128) >> 8) << 1);
  if (k1 != sk1 || k2 != sk2) shape();
  if (!init) {
    init = 1;
    rng = rnd32() | 1u;
    for (int g = 0; g < NG; g++) waitT[g] = 1 + rndi(90);
    sp1 = rndi(65536);
    sp2 = rndi(65536);
    evT = 1800 + rndi(4800);
    for (int i = 0; i < WARM; i++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// one stretch of glow from (x0, y0) to (x1, y1), Q8, kept where it is the brightest
static void seg(int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t a, int32_t sc, int32_t rw) {
  int32_t bx0 = ((x0 < x1 ? x0 : x1) >> 8) - rw, bx1 = ((x0 > x1 ? x0 : x1) >> 8) + rw;
  int32_t by0 = ((y0 < y1 ? y0 : y1) >> 8) - rw, by1 = ((y0 > y1 ? y0 : y1) >> 8) + rw;
  if (bx0 < 0) bx0 = 0;
  if (bx1 > W - 1) bx1 = W - 1;
  if (by0 < 0) by0 = 0;
  if (by1 > H - 1) by1 = H - 1;
  if (bx0 > bx1 || by0 > by1) return;
  const int32_t dx = x1 - x0, dy = y1 - y0;
  const int32_t l2 = (dx * dx + dy * dy) >> 8;
  const int32_t inv = l2 > 0 ? 16777216 / l2 : 0;
  const int32_t rx0 = bx0 * 256 + 128 - x0, sdx = dx * 256;
  for (int32_t y = by0; y <= by1; y++) {
    const int32_t ry = y * 256 + 128 - y0;
    uint16_t* row = GL + y * W;
    int32_t rx = rx0, sum = rx0 * dx + ry * dy;
    for (int32_t x = bx0; x <= bx1; x++, rx += 256, sum += sdx) {
      // the nearest point of the stroke, as a fraction of it in Q8
      int32_t dot = sum >> 8;
      dot = dot < 0 ? 0 : dot > l2 ? l2 : dot;
      const int32_t tq = (dot * inv) >> 16;
      const int32_t ex = rx - ((tq * dx) >> 8), ey = ry - ((tq * dy) >> 8);
      int32_t d = (((ex * ex + ey * ey) >> 12) * sc) >> 8;
      d = d > PN - 1 ? PN - 1 : d;
      const int32_t v = (a * PROF[d]) >> 8;
      const int32_t o = row[x];
      row[x] = (uint16_t)(v > o ? v : o);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  memset(GL, 0, NPX * 2);
  const int32_t s = sup;
  const int32_t wide = oct((k3 * 200) >> 8);
  const int32_t sc0 = (256 * 4096) / ((wide * (s < 128 ? 128 : s)) >> 8);
  const int32_t a0 = (200 * oct(k3)) >> 12;
  const int32_t lmax = (((20 * 256 * oct((k3 * 128) >> 8)) >> 12) * oct(k4)) >> 12;
  // the light thrown on the wall: each arc and flash, a soft round spot
  int ns = 0;
  // the hot air carries an arc's glow up the wall, further the harder it lifts
  const int32_t plume = (256 * 4096) / oct(k4);
  for (int g = 0; g < NG; g++) {
    if (!st[g]) continue;
    const int32_t o = g * M;
    // a longer arc burns thinner and dimmer
    int32_t sth = (len[g] * 160) / lmax;
    sth = sth > 200 ? 200 : sth;
    const int32_t a = ((((((a0 * fl[g]) >> 8) * (300 - sth)) >> 8) * (s > 400 ? 400 : s)) >> 8);
    const int32_t sc0s = (sc0 * (256 + sth)) >> 8, sc = sc0s < 460 ? 460 : sc0s, rw = reach(sc);
    // drawn through every other point: eight strokes of three or four LEDs
    for (int i = 0; i < M - 1; i += 2) {
      const int j = i + 2 < M ? i + 2 : M - 1;
      seg(ax[o + i], ay[o + i], ax[o + j], ay[o + j], a, sc, rw);
    }
    // where it stands on the metal, a white-hot spot
    for (int e = 0; e < 2; e++) {
      const int32_t p = o + (e == 0 ? 0 : M - 1);
      seg(ax[p], ay[p], ax[p], ay[p], (a * 3) >> 1, 1100, 2);
    }
    SX[ns] = ax[o + (M >> 1)] >> 8;
    SY[ns] = ay[o + (M >> 1)] >> 8;
    SU[ns] = plume;
    SP[ns++] = (a * (len[g] < 16384 ? len[g] : 16384)) >> 14;
  }
  for (int k = 0; k < NW; k++) {
    const int32_t l = wl[k];
    if (l <= 0) continue;
    const int32_t o = k * M;
    const int32_t a = (((wa[k] * a0) >> 8) * l * 3) >> 9;
    const int32_t sc0s = (sc0 * (100 + l)) >> 8, sc = sc0s < 460 ? 460 : sc0s, rw = reach(sc);
    // a wisp is drawn in three strokes, every fifth point, with one left out where it tore
    for (int i = 0; i < 3; i++)
      if (i != wb[k]) seg(wx[o + i * 5], wy[o + i * 5], wx[o + i * 5 + 5], wy[o + i * 5 + 5], a, sc, rw);
  }
  for (int k = 0; k < NF; k++) {
    const int32_t l = fl2[k];
    if (l <= 0) continue;
    const int32_t a = (fa[k] * l) / 10;
    seg(fx[k], fy[k], fx[k], fy[k], a, 128, 6);
    SX[ns] = fx[k] >> 8;
    SY[ns] = fy[k] >> 8;
    SU[ns] = 256;
    SP[ns++] = a >> 2;
  }
  // the wall light is soft, so it is summed once for each 2 x 2 LEDs:
  // each source's light across the columns, then one product a source
  for (int k = 0; k < ns; k++)
    for (int x = 0; x < W / 2; x++) {
      const int32_t ad = iabs(2 * x - SX[k]);
      GXS[k * 32 + x] = (SP[k] * GT[ad > 159 ? 159 : ad]) >> 8;
    }
  for (int y = 0; y < H / 2; y++) {
    int nr = 0;
    for (int k = 0; k < ns; k++) {
      const int32_t d = 2 * y - SY[k], ad = d < 0 ? (-d * SU[k]) >> 8 : d;
      const int32_t gy = d < 0 ? (GT[ad > 159 ? 159 : ad] * (65536 / SU[k])) >> 8 : GT[ad > 159 ? 159 : ad];
      if (gy > 1) {
        RK[nr] = k;
        GYS[nr++] = gy;
      }
    }
    int32_t* am = AM + y * 32;
    for (int x = 0; x < W / 2; x++) am[x] = 0;
    for (int j = 0; j < nr; j++) {
      const int32_t* gx = GXS + RK[j] * 32;
      const int32_t gy = GYS[j];
      for (int x = 0; x < W / 2; x++) am[x] += (gx[x] * gy) >> 8;
    }
    for (int x = 0; x < W / 2; x++) {
      const int32_t amb = am[x];
      const int c = y * 32 + x;
      // the wall, black where nothing lights it and violet round the arcs
      const int32_t wr = 3 + ((amb * 70) >> 8), wg = 3 + ((amb * 40) >> 8), wbv = 6 + ((amb * 150) >> 8);
      WRC[c] = (uint8_t)(wr > 255 ? 255 : wr);
      WGC[c] = (uint8_t)(wg > 255 ? 255 : wg);
      WBC[c] = (uint8_t)(wbv > 255 ? 255 : wbv);
    }
  }
  for (int y = 0; y < FRAME_H; y++) {
    const int cr = (y >> 1) * 32;
    const uint16_t* gl = GL + y * W;
    const uint8_t* rc = RC + y * W;
    const int8_t* rwi = RWI + y * W;
    const bool base = y >= YB + 1;
    const int32_t lip = y == YB + 1 ? 34 : 0;
    for (int x = 0; x < FRAME_W; x++) {
      const int ci = cr + (x >> 1);
      const int32_t c = rc[x], gv = gl[x];
      if (!base && (c | gv) == 0) {
        PFCanvas::setPixel(x, y, WRC[ci], WGC[ci], WBC[ci]);
        continue;
      }
      const int32_t amb = AM[ci];
      int32_t r, g, b;
      if (base) {
        // the base: dark bakelite with a lit lip
        r = 22 + lip + (amb >> 3);
        g = 18 + lip + (amb >> 4);
        b = 16 + lip + (amb >> 2);
      } else {
        r = WRC[ci];
        g = WGC[ci];
        b = WBC[ci];
      }
      if (c > 0) {
        const int32_t hv = heat[rwi[x] * H + y] >> 2;
        const int32_t hh = hv > 255 ? 255 : hv;
        const int32_t lit = amb > 300 ? 300 : amb;
        const int32_t wr = 62 + ((lit * 180) >> 8) + HR[hh], wg = 36 + ((lit * 130) >> 8) + HG[hh], wbv = 26 + ((lit * 200) >> 8) + HB[hh];
        r += ((wr - r) * c) >> 8;
        g += ((wg - g) * c) >> 8;
        b += ((wbv - b) * c) >> 8;
      }
      if (gv > 0) {
        const int32_t v = gv > 511 ? 511 : gv;
        r += RR[v];
        g += RG[v];
        b += RB[v];
      }
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace JacobsLadder
