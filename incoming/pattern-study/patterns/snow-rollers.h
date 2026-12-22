// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Snow Rollers
// Author:  patternflow-lab
// Lineage: snow rollers, the rolls wind makes of a wet layer lying on a crust that will not hold it, from photographs and weather reports; original, pattern round 525
// Twin:    incoming/pattern-study/patterns/snow-rollers.js (the JavaScript is the source of truth)
//
// The device's copy of Snow Rollers, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it
// with firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. The layer is a byte an LED with the
// snowfall count it was last touched at, so the falling snow costs nothing
// until a cell is read. A rolling roll caps the layer under its front half
// with two dot products an LED of a small box. Each 20 ms step shades four
// rows from their neighbours, with one table lookup for the normal and two
// looks towards the sun for the grooves' own shadow, and works out eight rows
// of cloud cover from the bent lattice with two smoothstep lerps. A frame
// reads those caches, adds the drift with two table lerps when it is dry,
// then paints the rolls, their shadows and the flakes over small boxes.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SnowRollers {
const char* NAME = "Snow Rollers";
const char* const KNOB_LABELS[4] = {"Wet", "Rollers", "Veer", "Fall"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int32_t STEP = 20;
constexpr int NR = 16;
constexpr int NF = 36;
constexpr int32_t LMAX = 200;
constexpr int32_t WMIN = 1400;
constexpr int32_t SPAWN = 2400;
constexpr int32_t DIR0 = 16384;
constexpr int PREFILL = 9000;
constexpr int RSTEP = 4;
constexpr int CSTEP = 8;
constexpr int CLX = 8;
constexpr int CLY = 10;
constexpr int32_t TX = CLX << 13;
constexpr int32_t TY = CLY << 13;

// knobs, opening where the Lab opens them
float wetK = 0.0f;
float rollersK = 2.0f;
float veerK = 0.0f;
float fallK = 0.06f;

static int16_t SIN[1024];
static uint16_t INV[4096];
static int16_t SQ1[257];
static uint8_t TONE[2048];
static uint8_t ST1[64];
static uint8_t ST2[256];
static int32_t END[64];
static int16_t SMO[256];
static int16_t WX[TY >> 8], WY[TX >> 8];
static uint8_t S1T[4096], S2T[4096];
static int16_t TSR[256], TSG[256], TSB[256], TKR[256], TKG[256], TKB[256];
static bool tabled = false;

static inline int32_t sinq(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

static uint32_t isqrtu(uint32_t n) {
  uint32_t r = 0;
  uint32_t b = 1u << 30;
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

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < 4096; i++) INV[i] = (uint16_t)(16777216u / isqrtu((uint32_t)(i * 64 + 40000) << 8));
  for (int c = 0; c <= 256; c++) SQ1[c] = (int16_t)isqrtu((uint32_t)(65536 - c * c));
  for (int v = 0; v < 2048; v++) {
    if (v <= 192)
      TONE[v] = (uint8_t)v;
    else {
      const int t = v - 192;
      TONE[v] = (uint8_t)(192 + (63 * t) / (t + 63));
    }
  }
  for (int f = 0; f < 256; f++) SMO[f] = (int16_t)((f * f * (768 - 2 * f)) >> 16);
  for (int k = 0; k < TY >> 8; k++)
    WX[k] = (int16_t)((SIN[((k * 32) / 5) & 1023] * 1280 + SIN[(k * 16 + 300) & 1023] * 768) >> 14);
  for (int k = 0; k < TX >> 8; k++)
    WY[k] = (int16_t)((SIN[(k * 8) & 1023] * 1280 + SIN[(k * 16 + 700) & 1023] * 768) >> 14);
  for (int l = 0; l < 256; l++) {
    int32_t tr8 = 256, tg8 = 256, tb8 = 256;
    if (l < 60) {
      const int32_t m = (l * 256) / 60;
      tr8 = 64 + ((m * 192) >> 8);
      tg8 = 104 + ((m * 152) >> 8);
      tb8 = 180 + ((m * 76) >> 8);
    }
    TSR[l] = (int16_t)((350 * tr8) >> 8);
    TSG[l] = (int16_t)((298 * tg8) >> 8);
    TSB[l] = (int16_t)((180 * tb8) >> 8);
    TKR[l] = (int16_t)((40 * tr8) >> 8);
    TKG[l] = (int16_t)((56 * tg8) >> 8);
    TKB[l] = (int16_t)((100 * tb8) >> 8);
  }
  uint32_t s = 2463534242u;
  int32_t a[64];
  for (int i = 0; i < 64; i++) {
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    a[i] = (int32_t)(s & 255u);
  }
  for (int i = 0; i < 64; i++) {
    const int32_t v = (a[(i + 63) & 63] + 2 * a[i] + a[(i + 1) & 63]) >> 2;
    ST1[i] = (uint8_t)(v > 150 ? (v - 150) * 2 : 0);
  }
  int32_t b[256];
  int32_t c[256];
  for (int i = 0; i < 256; i++) {
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    b[i] = (int32_t)(s & 255u);
  }
  for (int k = 0; k < 3; k++) {
    for (int i = 0; i < 256; i++) c[i] = (b[(i + 255) & 255] + 2 * b[i] + b[(i + 1) & 255]) >> 2;
    for (int i = 0; i < 256; i++) b[i] = c[i];
  }
  for (int i = 0; i < 256; i++) {
    const int32_t v = b[i] > 128 ? ((b[i] - 128) * 2 > 255 ? 255 : (b[i] - 128) * 2) : 0;
    ST2[i] = (uint8_t)v;
  }
  for (int i = 0; i < 64; i++) {
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    END[i] = (int32_t)(s & 127u) - 64;
  }
  for (int i = 0; i < 4096; i++) {
    const int32_t f1 = (i & 63) << 2;
    S1T[i] = (uint8_t)((ST1[i >> 6] * (256 - f1) + ST1[((i >> 6) + 1) & 63] * f1) >> 8);
    const int32_t f2 = (i & 15) << 4;
    S2T[i] = (uint8_t)((ST2[i >> 4] * (256 - f2) + ST2[((i >> 4) + 1) & 255] * f2) >> 8);
  }
  tabled = true;
}

static uint32_t rs = 1;
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rmod(int32_t n) { return (int32_t)(rnd() % (uint32_t)n); }
static inline int32_t wrap16(int32_t a) { return ((a + 32768) & 65535) - 32768; }

uint8_t* Lc = nullptr;   // the layer as it stood when the cell was last touched
uint16_t* Gc = nullptr;  // the snowfall count then
uint8_t* SH = nullptr;   // this frame's roll shadows
int8_t* TT = nullptr;    // the fresh surface's undulation
// eight bytes an LED, column by column: the sun's light in red, green and blue at half scale, the
// groove's own shadow at half scale with the top bit set where the snow is deep enough to drift,
// the sky's light in red, green and blue, the cloud cover
uint8_t* FC = nullptr;
uint8_t* FA = nullptr;   // this frame's flakes

static bool built = false;
static bool first = true;
static bool filled = false;
static uint32_t tr = 0;
static int32_t acc = 0, now = 0;
static int32_t k1s = 0, k2s = 8192, k3s = 0, k4s = 245;
static uint32_t G = 0;
static int32_t norm = 0;

static uint8_t ron[NR], rrush[NR];
static int32_t rx[NR], ry[NR], rdir[NR], rr[NR], rr2[NR], rlen[NR], rphi[NR], rt[NR], rmx[NR], roff[NR], rstill[NR], rj[NR];
static int32_t fx[NF], fy[NF], fage[NF], flife[NF];
static uint8_t CL[CLX * CLY];
static int32_t cox = 0, coy = 0;
static int16_t HBS[(RSTEP + 4) * W];
static int32_t ofx[3], ofy[3];
static int32_t refRow = 0, cref = 0;
// the sun as the last step saw it
static int32_t sunX = 0, sunY = 0, sunZ = 0, sunCa = 0, sunSa = 0, sunCe = 1, sunSe = 1, sunRise = 0, sunTamp = 128;
static void light();
static void refresh(int y0, int n);
static void clouds(int y0, int n);

static int32_t ph1, ph2, ph3, pv1, pv2, wd, wdir;
static int32_t gA, gT, gR, gHo, gF, gDir, nextGust, nextSpawn;
static bool rushOn = false;
static int32_t rushS, rushN, nextRush, drift;
static int32_t shT, shDur, shI, nextShower;
static int32_t ps1, ps2;

struct Kn {
  int32_t rmax, len0, grow, fr, vk, n, va, vf, wob, fall;
};
static Kn kn;

static inline bool ready() { return built && Lc && Gc && SH && TT && FC && FA; }

static inline int32_t layer(int p) {
  const int32_t l = Lc[p];
  if (l >= LMAX) return l;
  const int32_t d = ((int32_t)(G >> 8) - (int32_t)Gc[p]) & 65535;
  const int32_t v = l + d;
  return v > LMAX ? LMAX : v;
}
static inline int32_t touch(int p) {
  const int32_t v = layer(p);
  Lc[p] = (uint8_t)v;
  Gc[p] = (uint16_t)((G >> 8) & 65535u);
  return v;
}

static void knobs() {
  const int32_t wet = k1s;
  const int32_t k3 = k3s;
  const int32_t k4 = k4s;
  kn.rmax = wet < 0 ? 768 + ((wet * 360) >> 12) : 768 + ((wet * 400) >> 12);
  kn.len0 = wet < 0 ? 1536 + ((wet * 512) >> 12) : 1536 + ((wet * 512) >> 12);
  kn.grow = 90 + ((wet * 40) >> 12);
  kn.fr = 244 + ((wet * 10) >> 12);
  kn.vk = 80 - ((wet * 20) >> 12);
  kn.n = (k2s * 11) >> 14;
  kn.va = k3 <= 0 ? 5000 + ((k3 * 4600) >> 12) : 5000 + ((k3 * 10000) >> 12);
  kn.vf = k3 <= 0 ? 0 : (k3 * 6000) >> 12;
  kn.wob = 30 + (((k3 + 4096) * 70) >> 13);
  kn.fall = k4 < 0 ? 13 + ((k4 * 9) >> 12) : 13 + ((k4 * 40) >> 12);
}

static void spawnAt(int k, int32_t x, int32_t y) {
  ron[k] = 1;
  rx[k] = x;
  ry[k] = y;
  roff[k] = rmod(3001) - 1500;
  rdir[k] = (wdir + roff[k]) & 65535;
  const int32_t r0 = 330 + rmod(90);
  rr[k] = r0;
  rr2[k] = (r0 * r0) >> 8;
  rlen[k] = (kn.len0 * (192 + rmod(129))) >> 8;
  rphi[k] = rmod(65536);
  rt[k] = 0;
  rmx[k] = (kn.rmax * (208 + rmod(97))) >> 8;
  rstill[k] = 0;
  rj[k] = rmod(64);
  rrush[k] = 0;
  const int32_t cx = x >> 8;
  const int32_t cy = y >> 8;
  for (int32_t dy = -1; dy <= 1; dy++) {
    for (int32_t dx = -1; dx <= 1; dx++) {
      const int32_t px = cx + dx;
      const int32_t py = cy + dy;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const int p = py * W + px;
      const int32_t v = touch(p);
      Lc[p] = (uint8_t)((v * 64) >> 8);
    }
  }
}

static int freeSlot() {
  for (int k = 0; k < NR; k++)
    if (ron[k] == 0) return k;
  return -1;
}

static int32_t pickCell(bool upwind) {
  int32_t best = -1;
  int32_t bv = -1;
  for (int t = 0; t < 6; t++) {
    const int32_t x = 2 + rmod(W - 4);
    int32_t y = 2 + rmod(H - 4);
    if (upwind && t < 4) y = 2 + rmod((H * 5) >> 3);
    const int32_t v = layer(y * W + x);
    if (v > bv) {
      bv = v;
      best = y * W + x;
    }
  }
  return bv >= 150 ? best : -1;
}

static void rollStep(int k) {
  const int on = ron[k];
  if (on == 1) {
    rt[k] += STEP;
    if (rt[k] >= 300) {
      ron[k] = 2;
      rt[k] = 0;
    }
    return;
  }
  if (on == 3) {
    rt[k] -= STEP;
    if (rt[k] <= 0) {
      ron[k] = 4;
      rt[k] = rmx[k] < 560 ? 600 : 1800;
      rr2[k] = rt[k];
    }
    return;
  }
  if (on == 4) {
    rt[k] -= STEP;
    if (rt[k] <= 0) {
      const int32_t r = rr[k];
      const int32_t cx = rx[k];
      const int32_t cy = ry[k];
      const int32_t R = (r + 256) >> 8;
      const int32_t rq = (r + 256) * (r + 256);
      for (int32_t dy = -R - 1; dy <= R + 1; dy++) {
        for (int32_t dx = -R - 1; dx <= R + 1; dx++) {
          const int32_t px = (cx >> 8) + dx;
          const int32_t py = (cy >> 8) + dy;
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          const int32_t qx = (px << 8) + 128 - cx;
          const int32_t qy = (py << 8) + 128 - cy;
          const int32_t d2 = qx * qx + qy * qy;
          if (d2 >= rq) continue;
          const int p = py * W + px;
          const int32_t v = touch(p);
          const int32_t add = (((rq - d2) >> 8) * 34) / ((rq >> 8) + 1);
          const int32_t nv = v + add;
          Lc[p] = (uint8_t)(nv > 250 ? 250 : nv);
        }
      }
      ron[k] = 0;
    }
    return;
  }
  const int32_t r = rr[k];
  const int32_t dlt = wrap16(((wdir + roff[k]) & 65535) - rdir[k]);
  rdir[k] = (rdir[k] + ((dlt * STEP) / 900) + (((rmod(201) - 100) * kn.wob) >> 6)) & 65535;
  const int32_t cs = cosq(rdir[k]);
  const int32_t sn = sinq(rdir[k]);
  int32_t ds = 0;
  if (wd > WMIN) ds = ((wd - WMIN) * kn.vk) / ((r + 512) * 4);
  if (ds <= 1) {
    rstill[k] += STEP;
    if (rstill[k] > 2500) {
      ron[k] = 3;
      rt[k] = 3000 + rmod(6000);
    }
    return;
  }
  rstill[k] = 0;
  rx[k] += (cs * ds) >> 14;
  ry[k] += (sn * ds) >> 14;
  const int32_t x = rx[k];
  const int32_t y = ry[k];
  const int32_t hl = rlen[k] >> 1;
  const int32_t capF = (LMAX * (256 - kn.fr)) >> 8;
  const int32_t ext = ((r > hl + 128 ? r : hl + 128) + 256) >> 8;
  const int32_t bx = x >> 8;
  const int32_t by = y >> 8;
  const uint16_t g16 = (uint16_t)((G >> 8) & 65535u);
  int32_t got = 0;
  for (int32_t py = by - ext; py <= by + ext; py++) {
    if (py < 0 || py >= H) continue;
    for (int32_t px = bx - ext; px <= bx + ext; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t qx = (px << 8) + 128 - x;
      const int32_t qy = (py << 8) + 128 - y;
      const int32_t u = (qx * cs + qy * sn) >> 14;
      if (u <= 0 || u > r) continue;
      int32_t w = (qy * cs - qx * sn) >> 14;
      if (w < 0) w = -w;
      if (w >= hl + 128) continue;
      int32_t cap = capF;
      if (w > hl - 128) cap += ((LMAX - capF) * (w - hl + 128)) >> 8;
      const int p = py * W + px;
      const int32_t v = layer(p);
      if (v > cap) {
        Lc[p] = (uint8_t)cap;
        Gc[p] = g16;
        got += v - cap;
      }
    }
  }
  rr2[k] += (got * kn.grow) / rlen[k];
  rr[k] = (int32_t)isqrtu((uint32_t)(rr2[k] << 8));
  rlen[k] += (got * 20) >> 12;
  rphi[k] = (rphi[k] + ((ds * 10430) / rr[k])) & 65535;
  const int32_t out = rr[k] + hl + 1024;
  if (x < -out || y < -out || x > (W << 8) + out || y > (H << 8) + out) {
    ron[k] = 0;
    return;
  }
  if (rr[k] >= rmx[k]) {
    ron[k] = 3;
    rt[k] = rmx[k] < 560 ? 300 : 3000 + rmod(6000);
  }
}

static void step() {
  now += STEP;
  knobs();
  ph1 = (ph1 + 37) & 65535;
  ph2 = (ph2 + 23) & 65535;
  ph3 = (ph3 + 59) & 65535;
  int32_t wb = 2300 + ((sinq(ph1) * 700) >> 14) + ((sinq(ph2) * 450) >> 14) + ((sinq(ph3) * 300) >> 14);
  if (gA == 0 && now >= nextGust) {
    gA = 600 + rmod(1500);
    gR = 500 + rmod(400);
    gHo = 800 + rmod(2400);
    gF = 1500 + rmod(1500);
    gT = 0;
    gDir = rmod(6001) - 3000;
  }
  int32_t ge = 0;
  if (gA > 0) {
    gT += STEP;
    const int32_t t = gT;
    if (t < gR)
      ge = (t << 12) / gR;
    else if (t < gR + gHo)
      ge = 4096;
    else if (t < gR + gHo + gF)
      ge = 4096 - (((t - gR - gHo) << 12) / gF);
    else {
      gA = 0;
      nextGust = now + 3000 + rmod(8000);
    }
  }
  wb += (gA * ge) >> 12;
  if (!rushOn && now >= nextRush) {
    rushOn = true;
    rushS = -25600;
    rushN = 3 + (kn.n >> 1);
  }
  int32_t re = 0;
  if (rushOn) {
    rushS += 154;
    re = 4096;
    if (rushS > 110 << 8) {
      rushOn = false;
      nextRush = now + 70000 + rmod(60000);
    }
    wb += 1400;
  }
  wd = wb;
  pv1 = (pv1 + 19) & 65535;
  pv2 = (pv2 + 71) & 65535;
  const int32_t veer = ((sinq(pv1) * kn.va) >> 14) + ((sinq(pv2) * kn.vf) >> 14);
  wdir = (DIR0 + veer + ((gDir * ge) >> 12)) & 65535;
  drift = (drift + 6 + (wd >> 9)) & 65535;
  if (shDur == 0 && now >= nextShower) {
    shDur = 14000 + rmod(16000);
    shT = 0;
  }
  if (shDur > 0) {
    shT += STEP;
    const int32_t t = shT;
    if (t < 3000)
      shI = (t << 12) / 3000;
    else if (t < shDur - 4000)
      shI = 4096;
    else if (t < shDur)
      shI = ((shDur - t) << 12) / 4000;
    else {
      shI = 0;
      shDur = 0;
      nextShower = now + 100000 + rmod(120000);
    }
  }
  const int32_t fall = kn.fall + ((kn.fall * 3 * shI) >> 12);
  G += (uint32_t)fall;
  for (int i = 0; i < 64; i++) {
    const int p = (norm + i) & (N - 1);
    const int32_t l = Lc[p];
    if (l > LMAX) {
      Lc[p] = (uint8_t)(l - 1);
      Gc[p] = (uint16_t)((G >> 8) & 65535u);
    } else
      touch(p);
  }
  norm = (norm + 64) & (N - 1);
  for (int k = 0; k < NR; k++)
    if (ron[k] != 0) rollStep(k);
  int32_t going = 0;
  for (int k = 0; k < NR; k++)
    if ((ron[k] == 1 || ron[k] == 2) && rrush[k] == 0) going++;
  if (going < kn.n && wd > SPAWN && now >= nextSpawn) {
    const int k = freeSlot();
    if (k >= 0) {
      const int32_t p = pickCell(true);
      if (p >= 0) spawnAt(k, ((p & (W - 1)) << 8) + 128, ((p >> 6) << 8) + 128);
    }
    nextSpawn = now + 200 + rmod(1000);
  }
  if (re > 0 && rushN > 0 && rmod(8) == 0) {
    const int k = freeSlot();
    if (k >= 0) {
      const int32_t cs = cosq(wdir);
      const int32_t sn = sinq(wdir);
      const int32_t along = rmod(140 << 8) - (70 << 8);
      const int32_t x = (32 << 8) + ((cs * rushS) >> 14) - ((sn * along) >> 14);
      const int32_t y = (64 << 8) + ((sn * rushS) >> 14) + ((cs * along) >> 14);
      if (x > 512 && y > 512 && x < (W << 8) - 512 && y < (H << 8) - 512) {
        const int p = (y >> 8) * W + (x >> 8);
        if (layer(p) >= 150) {
          spawnAt(k, x, y);
          rrush[k] = 1;
          rushN--;
        }
      }
    }
  }
  for (int f = 0; f < NF; f++) {
    if (flife[f] > 0) {
      fage[f] += STEP;
      fx[f] += (cosq(wdir) * (40 + (wd >> 6))) >> 14;
      fy[f] += (sinq(wdir) * (40 + (wd >> 6))) >> 14;
      if (fage[f] >= flife[f]) flife[f] = 0;
    } else if (shI > 1024 && rmod(4096) < (shI >> 4)) {
      fx[f] = rmod(W << 8);
      fy[f] = rmod(H << 8);
      fage[f] = 0;
      flife[f] = 900 + rmod(1400);
    }
  }
  const int32_t cv = 12 + (wd >> 8);
  cox += (cosq(wdir) * cv) >> 14;
  coy += (sinq(wdir) * cv) >> 14;
  if (cox < 0) cox += TX;
  if (cox >= TX) cox -= TX;
  if (coy < 0) coy += TY;
  if (coy >= TY) coy -= TY;
  {
    int32_t c0 = TX - cox;
    if (c0 >= TX) c0 -= TX;
    c0 >>= 13;
    int32_t r0 = TY - coy;
    if (r0 >= TY) r0 -= TY;
    r0 >>= 13;
    for (int t = 0; t < 4; t++) {
      const int32_t i = rmod(CLX * CLY);
      const int32_t cx = i % CLX;
      const int32_t cy = i / CLX;
      if (((cx - c0 + 1 + CLX) % CLX) > 5 || ((cy - r0 + 1 + CLY) % CLY) > 7) CL[i] = (uint8_t)rmod(256);
    }
  }
  ps1 = (ps1 + 5) & 65535;
  ps2 = (ps2 + 3) & 65535;
  if (filled) {
    light();
    refresh(refRow, RSTEP);
    refRow = (refRow + RSTEP) & (H - 1);
    clouds(cref, CSTEP);
    cref = (cref + CSTEP) & (H - 1);
  }
}

static void prefill() {
  for (int k = 0; k < PREFILL; k++) {
    step();
    if (now >= 90000 && shI == 0) {
      int32_t going = 0;
      for (int j = 0; j < NR; j++)
        if (ron[j] == 2) going++;
      knobs();
      const int32_t want = kn.n < 3 ? kn.n : 3;
      if (going >= want) break;
    }
  }
  light();
  for (int y0 = 0; y0 < H; y0 += RSTEP) refresh(y0, RSTEP);
  clouds(0, H);
  filled = true;
}

void setup() {
  if (!Lc) Lc = (uint8_t*)PFMem::alloc(N);
  if (!Gc) Gc = (uint16_t*)PFMem::alloc(N * sizeof(uint16_t));
  if (!SH) SH = (uint8_t*)PFMem::alloc(N);
  if (!TT) TT = (int8_t*)PFMem::alloc(N);
  if (!FC) FC = (uint8_t*)PFMem::alloc(N * 8);
  if (!FA) FA = (uint8_t*)PFMem::alloc(N);
  if (!Lc || !Gc || !SH || !TT || !FC || !FA) return;
  if (!tabled) tables();
  first = true;
  filled = false;
  tr = 0;
  acc = 0;
  now = 0;
  k1s = 0;
  k2s = 8192;
  k3s = 0;
  k4s = 245;
  G = 0;
  norm = 0;
  for (int k = 0; k < NR; k++) {
    ron[k] = rrush[k] = 0;
    rx[k] = ry[k] = rdir[k] = rr[k] = rr2[k] = rlen[k] = rphi[k] = rt[k] = rmx[k] = roff[k] = rstill[k] = rj[k] = 0;
  }
  for (int f = 0; f < NF; f++) fx[f] = fy[f] = fage[f] = flife[f] = 0;
  cox = coy = 0;
  ph1 = ph2 = ph3 = pv1 = pv2 = 0;
  wd = 0;
  wdir = DIR0;
  gA = gT = 0;
  gR = 1;
  gHo = 0;
  gF = 1;
  gDir = 0;
  nextGust = nextSpawn = 0;
  rushOn = false;
  rushS = rushN = nextRush = drift = 0;
  shT = shDur = shI = nextShower = 0;
  ps1 = ps2 = 0;
  for (int i = 0; i < N; i++) {
    SH[i] = FA[i] = 0;
  }
  for (int i = 0; i < N * 8; i++) FC[i] = 0;
  refRow = 0;
  cref = 0;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  // the fresh surface: soft value noise on a 9 x 17 lattice of 8 LEDs
  static int32_t lat[9 * 17];
  for (int i = 0; i < 9 * 17; i++) lat[i] = rmod(25) - 12;
  for (int y = 0; y < H; y++) {
    const int gy = y >> 3;
    const int fyy = y & 7;
    for (int x = 0; x < W; x++) {
      const int gx = x >> 3;
      const int fxx = x & 7;
      const int32_t a = lat[gy * 9 + gx];
      const int32_t b = lat[gy * 9 + gx + 1];
      const int32_t c = lat[(gy + 1) * 9 + gx];
      const int32_t d = lat[(gy + 1) * 9 + gx + 1];
      const int32_t top = a * (8 - fxx) + b * fxx;
      const int32_t bot = c * (8 - fxx) + d * fxx;
      TT[y * W + x] = (int8_t)((top * (8 - fyy) + bot * fyy) >> 6);
    }
  }
  for (int i = 0; i < N; i++) {
    Lc[i] = LMAX;
    Gc[i] = 0;
  }
  ph1 = rmod(65536);
  ph2 = rmod(65536);
  ph3 = rmod(65536);
  pv1 = rmod(65536);
  pv2 = rmod(65536);
  ps1 = rmod(65536);
  ps2 = rmod(65536);
  nextGust = 1000 + rmod(3000);
  nextRush = 40000 + rmod(40000);
  nextShower = 70000 + rmod(90000);
  drift = rmod(65536);
  for (int i = 0; i < CLX * CLY; i++) CL[i] = (uint8_t)rmod(256);
  built = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = wetK < -1.0f ? -1.0f : wetK > 1.0f ? 1.0f : wetK;
  const float k2 = rollersK < 0.0f ? 0.0f : rollersK > 4.0f ? 4.0f : rollersK;
  const float k3 = veerK < -1.0f ? -1.0f : veerK > 1.0f ? 1.0f : veerK;
  const float k4 = fallK < -1.0f ? -1.0f : fallK > 1.0f ? 1.0f : fallK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 100u) msu = 100u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 4096.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &wetK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rollersK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &veerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &fallK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// the field's light for rows y0 .. y0 + n - 1, from the layer as it stands
// the sun: azimuth round the top left, elevation about 30 degrees
static void light() {
  const int32_t az = (40960 + ((sinq(ps1) * 3600) >> 14) + ((sinq(ps2) * 1800) >> 14)) & 65535;
  const int32_t el = 5460 + ((sinq((ps1 * 3) & 65535) * 400) >> 14);
  const int32_t ca = cosq(az);
  const int32_t sa = sinq(az);
  const int32_t ce = cosq(el);
  const int32_t se = sinq(el);
  sunCa = ca;
  sunSa = sa;
  sunCe = ce;
  sunSe = se;
  sunX = (ca * ce) >> 20;
  sunY = (sa * ce) >> 20;
  sunZ = se >> 6;
  sunRise = (100 * se) / ce;
  for (int k = 1; k <= 2; k++) {
    ofx[k] = (k * ca + 8192) >> 14;
    ofy[k] = (k * sa + 8192) >> 14;
  }
  sunTamp = 128 - ((k1s * 96) >> 12);
}

// the cloud cover for rows y0 .. y0 + n - 1
static void clouds(int y0, int n) {
  for (int y = y0; y < y0 + n; y++) {
    int32_t uy = (y << 8) - coy + TY;
    if (uy >= TY) uy -= TY;
    const int32_t wx = WX[uy >> 8];
    for (int x = 0; x < W; x++) {
      int32_t ux = (x << 8) - cox + TX;
      if (ux >= TX) ux -= TX;
      int32_t vx = ux + wx;
      if (vx < 0)
        vx += TX;
      else if (vx >= TX)
        vx -= TX;
      int32_t vy = uy + WY[ux >> 8];
      if (vy < 0)
        vy += TY;
      else if (vy >= TY)
        vy -= TY;
      const int32_t ci = vx >> 13;
      const int32_t cj = ci == CLX - 1 ? 0 : ci + 1;
      const int32_t fxx = SMO[(vx >> 5) & 255];
      const int32_t r0 = (vy >> 13) * CLX;
      const int32_t r1 = r0 == (CLY - 1) * CLX ? 0 : r0 + CLX;
      const int32_t fyy = SMO[(vy >> 5) & 255];
      const int32_t a = CL[r0 + ci] * (256 - fyy) + CL[r1 + ci] * fyy;
      const int32_t b = CL[r0 + cj] * (256 - fyy) + CL[r1 + cj] * fyy;
      int32_t cl = ((a + (((b - a) * fxx) >> 8)) >> 8) - 130;
      cl = cl <= 0 ? 0 : cl >= 100 ? 150 : (cl * 3) >> 1;
      FC[((x * H + y) << 3) + 7] = (uint8_t)cl;
    }
  }
}

static void refresh(int y0, int n) {
  const int32_t sx = sunX, sy = sunY, sz = sunZ, rise = sunRise, tamp = sunTamp;
  const int32_t g8 = (int32_t)((G >> 8) & 65535u);
  const int ys = y0 - 2 < 0 ? 0 : y0 - 2;
  const int ye = y0 + n + 1 > H ? H : y0 + n + 1;
  for (int yy = ys; yy < ye; yy++) {
    const int o = (yy - y0 + 2) * W;
    for (int x = 0; x < W; x++) {
      const int p = yy * W + x;
      const int32_t l = Lc[p];
      int32_t v = l;
      if (l < LMAX) {
        v = l + ((g8 - (int32_t)Gc[p]) & 65535);
        if (v > LMAX) v = LMAX;
      }
      HBS[o + x] = (int16_t)(v + ((TT[p] * tamp) >> 7));
    }
  }
  for (int y = y0; y < y0 + n; y++) {
    const int ym = y > 0 ? y - 1 : 0;
    const int yp = y < H - 1 ? y + 1 : H - 1;
    const int rc = (y - y0 + 2) * W;
    const int rm = (ym - y0 + 2) * W;
    const int rp = (yp - y0 + 2) * W;
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      const int32_t h = HBS[rc + x];
      const int32_t gx = (HBS[rc + (x < W - 1 ? x + 1 : x)] - HBS[rc + (x > 0 ? x - 1 : 0)]) >> 1;
      const int32_t gy = (HBS[rp + x] - HBS[rm + x]) >> 1;
      int32_t g2 = gx * gx + gy * gy;
      g2 >>= 6;
      if (g2 > 4095) g2 = 4095;
      const int32_t inv = INV[g2];
      int32_t li = ((-gx * sx - gy * sy + 200 * sz) * inv) >> 20;
      if (li < 0) li = 0;
      if (li > 255) li = 255;
      const int32_t nz = (200 * inv) >> 12;
      int32_t sky = 110 + ((nz * 146) >> 8);
      if (sky > 255) sky = 255;
      int32_t occ = 0;
      for (int k = 1; k <= 2; k++) {
        const int32_t qx = x + ofx[k];
        const int32_t qy = y + ofy[k];
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) break;
        const int32_t o = ((HBS[(qy - y0 + 2) * W + qx] - h) >> 1) - k * rise;
        if (o > occ) occ = o;
      }
      int32_t os = occ * 8;
      if (os > 235) os = 235;
      int32_t l = h - ((TT[p] * tamp) >> 7);
      if (l < 0) l = 0;
      if (l > 255) l = 255;
      uint8_t* const c = FC + ((x * H + y) << 3);
      c[0] = (uint8_t)((li * TSR[l]) >> 9);
      c[1] = (uint8_t)((li * TSG[l]) >> 9);
      c[2] = (uint8_t)((li * TSB[l]) >> 9);
      c[3] = (uint8_t)((os >> 1) | (l > 90 ? 128 : 0));
      c[4] = (uint8_t)((sky * TKR[l]) >> 8);
      c[5] = (uint8_t)((sky * TKG[l]) >> 8);
      c[6] = (uint8_t)((sky * TKB[l]) >> 8);
    }
  }
}

static int32_t dS = 0, dWC = 0, dWS = 0, dRush = 0;

// one LED of the field this frame: its cached light under the moving clouds, roll shadows and drift
template <bool DRIFT, bool HAZE>
static inline void fieldT(int p, const uint8_t* c, int32_t al, int32_t ac, int32_t& R, int32_t& Gq, int32_t& B, int32_t& CLq) {
  const int32_t s = SH[p];
  const int32_t f3 = c[3];
  const int32_t o = (f3 & 127) << 1;
  const int32_t shd = o > s ? o : s;
  const int32_t cl = c[7];
  CLq = cl;
  const int32_t att = ((256 - shd) * (256 - cl)) >> 8;
  int32_t r = ((c[0] * att) >> 7) + c[4];
  int32_t g = ((c[1] * att) >> 7) + c[5];
  int32_t b = ((c[2] * att) >> 7) + c[6];
  if (DRIFT && (f3 & 128)) {
    if (dS > 0) {
      const int32_t s1 = S1T[(ac >> 2) & 4095];
      if (s1 > 0) {
        const int32_t s2 = S2T[(((al >> 3) - drift) >> 3) & 4095];
        int32_t q = (s1 * s2) >> 8;
        int32_t d = dS;
        const int32_t fd = al - dRush;
        if (fd > -2048 && fd < 2048) d += 90;
        q = (q * d) >> 8;
        r += q;
        g += q;
        b += q;
      }
    } else if (rushOn) {
      const int32_t fd = al - dRush;
      if (fd > -2048 && fd < 2048) {
        r += 10;
        g += 10;
        b += 10;
      }
    }
  }
  if (HAZE) {
    const int32_t hz = (shI * 90) >> 12;
    r += ((200 - r) * hz) >> 8;
    g += ((206 - g) * hz) >> 8;
    b += ((218 - b) * hz) >> 8;
  }
  R = r;
  Gq = g;
  B = b;
}

static inline void field(int p, const uint8_t* c, int32_t al, int32_t ac, int32_t& R, int32_t& Gq, int32_t& B, int32_t& CLq) {
  const bool d = dS > 0 || rushOn;
  if (d) {
    if (shI > 0)
      fieldT<true, true>(p, c, al, ac, R, Gq, B, CLq);
    else
      fieldT<true, false>(p, c, al, ac, R, Gq, B, CLq);
  } else {
    if (shI > 0)
      fieldT<false, true>(p, c, al, ac, R, Gq, B, CLq);
    else
      fieldT<false, false>(p, c, al, ac, R, Gq, B, CLq);
  }
}

template <bool FLK>
static inline void putT(int p, int x, int y, int32_t r, int32_t g, int32_t b) {
  if (FLK) {
    const int32_t a = FA[p];
    if (a > 0) {
      r += ((250 - r) * a) >> 8;
      g += ((252 - g) * a) >> 8;
      b += ((255 - b) * a) >> 8;
    }
  }
  PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
}

// the whole field, column by column, so the rotated panel is written in the order it lies in memory
template <bool DRIFT, bool HAZE, bool FLK>
static void fieldAll() {
  int32_t fr, fg, fb, fcl;
  for (int x = 0; x < W; x++) {
    // along and across the wind, stepped an LED at a time
    int32_t al = x * dWC;
    int32_t ac = -x * dWS;
    const uint8_t* c = FC + ((x * H) << 3);
    for (int y = 0; y < H; y++, c += 8) {
      const int p = y * W + x;
      fieldT<DRIFT, HAZE>(p, c, al, ac, fr, fg, fb, fcl);
      putT<FLK>(p, x, y, fr, fg, fb);
      al += dWS;
      ac += dWC;
    }
  }
}

static inline void put(int p, int x, int y, int32_t r, int32_t g, int32_t b, bool flk) {
  if (flk) {
    const int32_t a = FA[p];
    if (a > 0) {
      r += ((250 - r) * a) >> 8;
      g += ((252 - g) * a) >> 8;
      b += ((255 - b) * a) >> 8;
    }
  }
  PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const int32_t wet = k1s;
  const int32_t ca = sunCa, sa = sunSa, ce = sunCe, se = sunSe;
  const int32_t sx = sunX, sy = sunY, sz = sunZ;
  {
    uint32_t* const s32 = (uint32_t*)SH;
    for (int i = 0; i < N / 4; i++) s32[i] = 0;
  }
  // the rolls' shadows, each a hexagon: its footprint swept away from the sun
  const int32_t mx = (-sa) >> 6;
  const int32_t my = ca >> 6;
  for (int k = 0; k < NR; k++) {
    const int on = ron[k];
    if (on == 0) continue;
    int32_t r = rr[k];
    const int32_t hl = rlen[k] >> 1;
    if (on == 4) {
      const int32_t f = (rt[k] << 8) / rr2[k];
      r = (r * (64 + ((f * 192) >> 8))) >> 8;
    }
    const int32_t cs = cosq(rdir[k]);
    const int32_t sn = sinq(rdir[k]);
    const int32_t vl = (r * ce) / se;
    const int32_t vx = -((ca * vl) >> 14);
    const int32_t vy = -((sa * vl) >> 14);
    const int32_t ccx = rx[k] + (vx >> 1);
    const int32_t ccy = ry[k] + (vy >> 1);
    const int32_t vu = (vx * cs + vy * sn) >> 14;
    const int32_t vw = (vy * cs - vx * sn) >> 14;
    const int32_t h1 = r + ((vu < 0 ? -vu : vu) >> 1);
    const int32_t h2 = hl + ((vw < 0 ? -vw : vw) >> 1);
    const int32_t mdu = (mx * cs + my * sn) >> 14;
    const int32_t mdw = (my * cs - mx * sn) >> 14;
    const int32_t h3 = (((mdu < 0 ? -mdu : mdu) * r) >> 8) + (((mdw < 0 ? -mdw : mdw) * hl) >> 8);
    const int32_t ext = ((h1 > h2 ? h1 : h2) + ((vl >> 1) > 0 ? vl >> 1 : 0)) >> 8;
    const int32_t bx = ccx >> 8;
    const int32_t by = ccy >> 8;
    for (int32_t py = by - ext - 1; py <= by + ext + 1; py++) {
      if (py < 0 || py >= H) continue;
      for (int32_t px = bx - ext - 1; px <= bx + ext + 1; px++) {
        if (px < 0 || px >= W) continue;
        const int32_t qx = (px << 8) + 128 - ccx;
        const int32_t qy = (py << 8) + 128 - ccy;
        int32_t u = (qx * cs + qy * sn) >> 14;
        int32_t w = (qy * cs - qx * sn) >> 14;
        int32_t m = (qx * mx + qy * my) >> 8;
        if (u < 0) u = -u;
        if (w < 0) w = -w;
        if (m < 0) m = -m;
        int32_t e = h1 - u;
        if (h2 - w < e) e = h2 - w;
        if (h3 - m < e) e = h3 - m;
        e += 128;
        if (e <= 0) continue;
        const int32_t a = e >= 256 ? 210 : (e * 210) >> 8;
        const int p = py * W + px;
        if (a > SH[p]) SH[p] = (uint8_t)a;
      }
    }
  }
  // flakes in a shower
  const bool flk = shI > 0;
  if (flk) {
    uint32_t* const f32 = (uint32_t*)FA;
    for (int i = 0; i < N / 4; i++) f32[i] = 0;
    for (int f = 0; f < NF; f++) {
      if (flife[f] <= 0) continue;
      const int32_t t = fage[f];
      int32_t a = t < 300 ? (t * 256) / 300 : flife[f] - t < 300 ? ((flife[f] - t) * 256) / 300 : 256;
      a = (a * shI) >> 12;
      const int32_t x0 = (fx[f] - 128) >> 8;
      const int32_t y0 = (fy[f] - 128) >> 8;
      const int32_t ax = (fx[f] - 128) & 255;
      const int32_t ay = (fy[f] - 128) & 255;
      for (int dy = 0; dy < 2; dy++) {
        const int32_t py = (y0 + dy) & (H - 1);
        const int32_t wy = dy == 0 ? 256 - ay : ay;
        for (int dx = 0; dx < 2; dx++) {
          const int32_t px = (x0 + dx) & (W - 1);
          const int32_t wx = dx == 0 ? 256 - ax : ax;
          const int32_t ww = (((wx * wy) >> 8) * a) >> 8;
          const int p = py * W + px;
          const int32_t v = FA[p] + (((256 - FA[p]) * ww) >> 8);
          FA[p] = (uint8_t)(v > 255 ? 255 : v);
        }
      }
    }
  }
  // the drift streams along the wind, where the snow is dry enough to blow
  dWC = cosq(wdir) >> 6;
  dWS = sinq(wdir) >> 6;
  int32_t dstr = (wd - 1800) >> 3;
  if (dstr < 0) dstr = 0;
  dS = wet < 0 ? (dstr * ((-wet * 280) >> 12)) >> 8 : 0;
  dRush = rushOn ? rushS : -100000;
  {
    const bool d = dS > 0 || rushOn;
    const bool hz = shI > 0;
    if (d) {
      if (hz) {
        if (flk) fieldAll<true, true, true>(); else fieldAll<true, true, false>();
      } else {
        if (flk) fieldAll<true, false, true>(); else fieldAll<true, false, false>();
      }
    } else {
      if (hz) {
        if (flk) fieldAll<false, true, true>(); else fieldAll<false, true, false>();
      } else {
        if (flk) fieldAll<false, false, true>(); else fieldAll<false, false, false>();
      }
    }
  }
  int32_t fr, fg, fb, fcl;
  // the rolls over the field
  constexpr int32_t sunR = 350, sunG = 298, sunB = 180;
  constexpr int32_t skyR = 40, skyG = 56, skyB = 100;
  for (int k = 0; k < NR; k++) {
    const int on = ron[k];
    if (on == 0) continue;
    int32_t r = rr[k];
    const int32_t hl = rlen[k] >> 1;
    if (on == 1) {
      const int32_t f = (rt[k] << 8) / 300;
      r = (r * (128 + (f >> 1))) >> 8;
    }
    if (on == 4) {
      const int32_t f = (rt[k] << 8) / rr2[k];
      r = (r * (64 + ((f * 192) >> 8))) >> 8;
    }
    const int32_t cs = cosq(rdir[k]);
    const int32_t sn = sinq(rdir[k]);
    const int32_t ds8 = (cs * sx + sn * sy) >> 14;
    const int32_t cph = cosq(rphi[k]);
    const int32_t sph = sinq(rphi[k]);
    const int32_t seam = (r * sph) >> 14;
    const int32_t ext = ((r > hl ? r : hl) >> 8) + 2;
    const int32_t bx = rx[k] >> 8;
    const int32_t by = ry[k] >> 8;
    const int32_t j = rj[k];
    for (int32_t py = by - ext; py <= by + ext; py++) {
      if (py < 0 || py >= H) continue;
      for (int32_t px = bx - ext; px <= bx + ext; px++) {
        if (px < 0 || px >= W) continue;
        const int32_t qx = (px << 8) + 128 - rx[k];
        const int32_t qy = (py << 8) + 128 - ry[k];
        const int32_t u = (qx * cs + qy * sn) >> 14;
        int32_t w = (qy * cs - qx * sn) >> 14;
        const int32_t au = u < 0 ? -u : u;
        if (au >= r + 128) continue;
        if (w < 0) w = -w;
        const int32_t he = hl + END[(j + ((u + 4096) >> 8)) & 63] - (((au * au) / (r + 1)) >> 3);
        if (w >= he + 128) continue;
        int32_t cov = r + 128 - au;
        if (he + 128 - w < cov) cov = he + 128 - w;
        if (cov > 256) cov = 256;
        int32_t c = (u * 256) / (r + 1);
        if (c > 256) c = 256;
        if (c < -256) c = -256;
        const int32_t nzc = SQ1[c < 0 ? -c : c];
        int32_t li = ((c * ds8) >> 8) + ((nzc * sz) >> 8);
        if (li < 0) li = 0;
        if (cph > 0) {
          const int32_t dd = u - seam;
          if (dd > -160 && dd < 160) li = (li * (150 + (((dd < 0 ? -dd : dd) * 106) / 160))) >> 8;
        }
        if (w > he - 256) {
          const int32_t e = ((he - w) * 76) >> 8;
          li = (li * (180 + (e > 0 ? e : 0))) >> 8;
        }
        const int32_t sky = 96 + ((nzc * 150) >> 8);
        const int p = py * W + px;
        field(p, FC + ((px * H + py) << 3), px * dWC + py * dWS, py * dWC - px * dWS, fr, fg, fb, fcl);
        li = (li * (256 - fcl)) >> 8;
        const int32_t rr8 = ((li * sunR + sky * skyR) >> 8) + 6;
        const int32_t gg8 = ((li * sunG + sky * skyG) >> 8) + 6;
        const int32_t bb8 = ((li * sunB + sky * skyB) >> 8) + 6;
        put(p, px, py, fr + (((rr8 - fr) * cov) >> 8), fg + (((gg8 - fg) * cov) >> 8), fb + (((bb8 - fb) * cov) >> 8), flk);
      }
    }
  }
  PFCanvas::present();
}

}  // namespace SnowRollers
