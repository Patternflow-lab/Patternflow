// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bubble Net
// Author:  patternflow-lab
// Lineage: bubble-net feeding by humpback whales, from drone footage and field descriptions; original, pattern round 528
// Twin:    incoming/pattern-study/patterns/bubble-net.js (the JavaScript is the source of truth)
//
// The device's copy of Bubble Net, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and
// draw(). Paste it into Pattern Lab's To hardware and Apply, or build it
// with firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. The froth, the pale water and the slick are
// a byte an LED each; every fourth 20 ms step fades all three in one pass,
// and the wind's drift moves them a whole LED at a time with a memmove. A
// bubble column is a few words and touches a handful of LEDs while it
// boils. Whales, the lunge, gulls and blows are drawn into four byte
// overlays over small boxes. A frame then reads the three swell sines from
// a 1024-entry table, the lace from a table built at setup, and blends.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BubbleNet {
const char* NAME = "Bubble Net";
const char* const KNOB_LABELS[4] = {"Spiral", "Whales", "Dive", "Froth"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int32_t STEP = 20;
constexpr int NW = 4;
constexpr int NT = 2;
constexpr int NB = 480;
constexpr int NF = 48;
constexpr int NG = 3;
constexpr int NBL = 6;
constexpr int NPT = 65;
constexpr int32_t WL = 3584;
constexpr int PREFILL = 6000;

// knobs, opening where the Lab opens them
float spiralK = 0.0f;
float whalesK = 2.0f;
float diveK = 0.0f;
float frothK = 0.06f;

static int16_t SIN[1024];
static int32_t HW[65];
static uint8_t TONE[512];
static int32_t DST[256];
static const int32_t FDQ[17] = {520, 317, 193, 118, 72, 44, 27, 16, 10, 8, 7, 5, 4, 4, 3, 3, 2};
static bool tabled = false;

static inline int32_t sinq(int32_t a) { return SIN[(a >> 6) & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[((a >> 6) + 256) & 1023]; }

static int32_t isqrt(int32_t nn) {
  uint32_t n = (uint32_t)nn;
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
  return (int32_t)r;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i <= 64; i++) {
    int32_t v;
    if (i < 6)
      v = 60 + i * 30;
    else if (i < 22)
      v = 240 + (((i - 6) * 220) >> 4);
    else if (i < 30)
      v = 460;
    else
      v = 460 - (((i - 30) * 380) / 34);
    HW[i] = v;
  }
  for (int i = 0; i < 256; i++) DST[i] = isqrt((((i >> 4) * (i >> 4) + (i & 15) * (i & 15)) << 16));
  for (int v = 0; v < 512; v++) {
    if (v <= 200)
      TONE[v] = (uint8_t)v;
    else {
      const int32_t t = v - 200;
      TONE[v] = (uint8_t)(200 + (55 * t) / (t + 55));
    }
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
static inline uint32_t hsh(uint32_t a) {
  uint32_t x = a;
  x = (x ^ (x >> 15)) * 0x2c1b3c6du;
  x = (x ^ (x >> 12)) * 0x297a2d39u;
  return x ^ (x >> 15);
}

// a unit vector in Q14 from (dx, dy), into UX, UY
static int32_t UX = 16384, UY = 0;
static int32_t unit(int32_t dx, int32_t dy) {
  int32_t ax = dx < 0 ? -dx : dx;
  int32_t ay = dy < 0 ? -dy : dy;
  int sh = 0;
  while (ax > 16384 || ay > 16384) {
    ax >>= 1;
    ay >>= 1;
    dx >>= 1;
    dy >>= 1;
    sh++;
  }
  const int32_t m = isqrt(dx * dx + dy * dy);
  if (m == 0) return 0;
  UX = (dx * 16384) / m;
  UY = (dy * 16384) / m;
  return m << sh;
}

uint8_t* FO = nullptr;    // froth
uint8_t* UP = nullptr;    // pale upwelled water
uint8_t* SL = nullptr;    // the smooth slick a diving whale leaves
uint8_t* WK = nullptr;    // this frame: what of a whale is at each LED
uint8_t* WA = nullptr;    // and how much
uint8_t* LT = nullptr;    // light from fish and bubbles
uint8_t* OG = nullptr;    // white from gulls, blows and white water
uint8_t* LACE = nullptr;  // the froth's lace

static bool built = false;
static bool first = true;
static bool filled = false;
static uint32_t tr = 0;
static int32_t acc = 0, now = 0;
static int32_t k1s = 0, k2s = 8192, k3s = 0, k4s = 245;

struct Kn {
  int32_t theta, tight, plen, n, rise, spread, fdq, dep, cap, boil, fsp, keep;
};
static Kn kn;

static int32_t fq = 0, dq = 0, dx16 = 0, dy16 = 0, lox = 0, loy = 0, wnd = 0, sw = 0, ph1 = 0, ph2 = 0, ph3 = 0;
// groups
static uint8_t ts[NT];
static int32_t tt[NT], tcx[NT], tcy[NT], tq[NT], tem[NT], tdur[NT], tlead[NT], tpl[NT], tlast[NT], tlx[NT], tly[NT], tmill[NT];
static int32_t PX[NT * NPT], PY[NT * NPT];
// schools
static int32_t scx[NT], scy[NT], sgx[NT], sgy[NT], srad[NT], sdep[NT], spause[NT];
static int32_t fx[NT * NF], fy[NT * NF], fvx[NT * NF], fvy[NT * NF], fang[NT * NF], frad[NT * NF], fdead[NT * NF];
// whales
static uint8_t ws[NW], wlv[NW];
static int32_t wx[NW], wy[NW], wcx[NW], wcy[NW], wdep[NW], went[NW], wt[NW], wph[NW], wbend[NW], wang[NW], wlx[NW], wly[NW], wblow[NW];
// bubble columns
static uint8_t bon[NB];
static int32_t bx[NB], by[NB], bage[NB], brise[NB], bboil[NB], bsp[NB];
// gulls
static uint8_t gs[NT * NG];
static int32_t gx[NT * NG], gy[NT * NG], gvx[NT * NG], gvy[NT * NG], gang[NT * NG], grad[NT * NG], gt[NT * NG], gtx[NT * NG], gty[NT * NG];
// blows
static uint8_t blon[NBL];
static int32_t blx[NBL], bly[NBL], blage[NBL];

static inline bool ready() { return built && FO && UP && SL && WK && WA && LT && OG && LACE; }

static void knobs() {
  const int32_t k1 = k1s;
  const int32_t k3 = k3s;
  const int32_t k4 = k4s;
  kn.theta = k1 < 0 ? 75000 + ((k1 * 75000) >> 12) : 75000 + ((k1 * 95000) >> 12);
  kn.tight = k1 <= 0 ? 64 : 64 + ((k1 * 256) >> 12);
  kn.plen = k1 < 0 ? 23040 + ((k1 * 11776) >> 12) : 23040 + ((k1 * 12800) >> 12);
  kn.n = (k2s + 2048) >> 12;
  kn.rise = k3 < 0 ? 2400 + ((k3 * 1800) >> 12) : 2400 + ((k3 * 3600) >> 12);
  kn.spread = k3 < 0 ? 256 + ((k3 * 160) >> 12) : 256 + ((k3 * 600) >> 12);
  const int32_t u = (k4 + 4096) >> 1;
  const int32_t i = u >> 8;
  const int32_t f = u & 255;
  kn.fdq = i >= 16 ? FDQ[16] : (FDQ[i] * (256 - f) + FDQ[i + 1] * f) >> 8;
  kn.dep = 70 + (((k4 + 4096) * 45) >> 12);
  kn.cap = 120 + (((k4 + 4096) * 110) >> 13);
  kn.boil = k4 < 0 ? 256 + ((k4 * 156) >> 12) : 256 + ((k4 * 256) >> 12);
  kn.fsp = k4 > 0 ? (k4 * 220) >> 12 : 0;
  kn.keep = k4 > 0 ? (k4 * 235) >> 12 : 0;
}

static inline int32_t bandLo(int t) {
  if (t == 1) return 66;
  return kn.n >= 3 ? 6 : 10;
}
static inline int32_t bandHi(int t) {
  if (t == 1) return 122;
  return kn.n >= 3 ? 62 : 118;
}

// ---- the fields ----

static void addFroth(int32_t x, int32_t y, int32_t r, int32_t v) {
  const int32_t cap = kn.cap;
  const int32_t cx = x >> 8;
  const int32_t cy = y >> 8;
  const int32_t R = (r >> 8) + 1;
  const int32_t rq = r * r;
  for (int32_t py = cy - R; py <= cy + R; py++) {
    if (py < 0 || py >= H) continue;
    for (int32_t px = cx - R; px <= cx + R; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t dx = (px << 8) + 128 - x;
      const int32_t dy = (py << 8) + 128 - y;
      const int32_t d = dx * dx + dy * dy;
      if (d >= rq) continue;
      const int p = py * W + px;
      const int32_t a = d > rq >> 1 ? v >> 1 : v;
      const int32_t s = FO[p] + a;
      if (s > cap) {
        if (FO[p] < cap) FO[p] = (uint8_t)cap;
      } else
        FO[p] = (uint8_t)s;
    }
  }
}

static void addField(uint8_t* F, int32_t x, int32_t y, int32_t r, int32_t v) {
  const int32_t cx = x >> 8;
  const int32_t cy = y >> 8;
  const int32_t R = (r >> 8) + 1;
  const int32_t rq = (r * r) >> 8;
  if (rq <= 0) return;
  for (int32_t py = cy - R; py <= cy + R; py++) {
    if (py < 0 || py >= H) continue;
    for (int32_t px = cx - R; px <= cx + R; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t dx = (px << 8) + 128 - x;
      const int32_t dy = (py << 8) + 128 - y;
      const int32_t d = (dx * dx + dy * dy) >> 8;
      if (d >= rq) continue;
      const int32_t a = v - ((((d << 8) / rq) * v) >> 8);
      const int p = py * W + px;
      if (a > F[p]) F[p] = (uint8_t)a;
    }
  }
}

static void shiftField(uint8_t* F, int sx, int sy) {
  if (sx != 0) {
    for (int y = 0; y < H; y++) {
      uint8_t* o = F + y * W;
      if (sx > 0) {
        memmove(o + 1, o, W - 1);
        o[0] = 0;
      } else {
        memmove(o, o + 1, W - 1);
        o[W - 1] = 0;
      }
    }
  }
  if (sy > 0) {
    memmove(F + W, F, N - W);
    memset(F, 0, W);
  } else if (sy < 0) {
    memmove(F, F + W, N - W);
    memset(F + N - W, 0, W);
  }
}

static void fields() {
  wnd = (wnd + 7) & 65535;
  const int32_t wa = 9000 + ((sinq(wnd) * 6000) >> 14);
  dx16 += (cosq(wa) * 340) >> 14;
  dy16 += (sinq(wa) * 340) >> 14;
  int sx = 0;
  int sy = 0;
  if (dx16 >= 65536) {
    dx16 -= 65536;
    sx = 1;
  } else if (dx16 <= -65536) {
    dx16 += 65536;
    sx = -1;
  }
  if (dy16 >= 65536) {
    dy16 -= 65536;
    sy = 1;
  } else if (dy16 <= -65536) {
    dy16 += 65536;
    sy = -1;
  }
  if (sx != 0 || sy != 0) {
    const int32_t keep = kn.keep;
    if (keep > 0) memcpy(LT, FO, N);
    shiftField(FO, sx, sy);
    if (keep > 0) {
      for (int p = 0; p < N; p++) {
        const int32_t k = (LT[p] * keep) >> 8;
        if (k > FO[p]) FO[p] = (uint8_t)k;
      }
    }
    shiftField(UP, sx, sy);
    shiftField(SL, sx, sy);
    lox = (lox - sx) & 63;
    loy = (loy - sy) & 127;
  }
  if ((now / STEP) % 4 == 0) {
    fq += kn.fdq * 4;
    const int32_t df = fq >> 8;
    fq &= 255;
    dq += 4;
    const bool du = dq >= 3;
    if (du) dq -= 3;
    for (int p = 0; p < N; p++) {
      const int32_t f = FO[p];
      if (f != 0) FO[p] = (uint8_t)(f > df ? f - df : 0);
      const uint8_t u = UP[p];
      if (u != 0) UP[p] = u - 1;
      if (du) {
        const uint8_t s = SL[p];
        if (s != 0) SL[p] = s - 1;
      }
    }
  }
}

// ---- bubbles ----

static int32_t emit(int32_t x, int32_t y, int32_t q) {
  for (int b = 0; b < NB; b++) {
    if (bon[b] != 0) continue;
    bon[b] = 1;
    bx[b] = x + rmod(129) - 64;
    by[b] = y + rmod(129) - 64;
    bage[b] = 0;
    const int32_t r = (kn.rise * (256 - (((q >> 8) * 115) >> 8))) >> 8;
    brise[b] = r + rmod(1 + (r >> 3));
    bboil[b] = ((1400 + rmod(1200)) * kn.boil) >> 8;
    bsp[b] = (kn.spread * (r + 600)) / (kn.rise + 600);
    return brise[b];
  }
  return 0;
}

static void bubbles() {
  for (int b = 0; b < NB; b++) {
    if (bon[b] == 0) continue;
    const int32_t age = bage[b] + STEP;
    bage[b] = age;
    const int32_t rise = brise[b];
    if (age < rise) continue;
    const int32_t sp = bsp[b];
    if (age - STEP < rise) {
      addField(UP, bx[b], by[b], 400 + sp + (sp >> 1), 190);
      addFroth(bx[b], by[b], 200 + (sp >> 1), kn.dep);
    }
    if (age >= rise + bboil[b]) {
      bon[b] = 0;
      continue;
    }
    if (((age / STEP) + b) & 1) continue;
    const int32_t sq = sp + kn.fsp;
    const int32_t ox = rmod(2 * sq + 1) - sq;
    const int32_t oy = rmod(2 * sq + 1) - sq;
    addFroth(bx[b] + ox, by[b] + oy, 150, kn.dep >> 2);
  }
}

// ---- nets ----

static void buildNet(int t) {
  const int o = t * NPT;
  const int32_t spin = rmod(2) == 0 ? 1 : -1;
  const int32_t seg = kn.plen / 64;
  int32_t h = 0, x = 0, y = 0, sx = 0, sy = 0;
  PX[o] = 0;
  PY[o] = 0;
  for (int i = 0; i < 64; i++) {
    const int32_t dh = ((kn.theta >> 6) * (128 + ((kn.tight * (2 * i + 1 - 64)) >> 8))) >> 7;
    const int32_t hm = h + (dh >> 1) * spin;
    x += (cosq(hm) * seg) >> 14;
    y += (sinq(hm) * seg) >> 14;
    h += dh * spin;
    PX[o + i + 1] = x;
    PY[o + i + 1] = y;
  }
  for (int i = 0; i < NPT; i++) {
    sx += PX[o + i];
    sy += PY[o + i];
  }
  sx = sx / NPT;
  sy = sy / NPT;
  const int32_t lw = tlead[t];
  const int32_t cx = tcx[t];
  const int32_t cy = tcy[t];
  int32_t ax = 16384, ay = 0;
  if (lw >= 0 && unit(wx[lw] - cx, wy[lw] - cy) > 0) {
    ax = UX;
    ay = UY;
  }
  int32_t bxx = 16384, byy = 0;
  if (unit(PX[o] - sx, PY[o] - sy) > 0) {
    bxx = UX;
    byy = UY;
  }
  const int32_t c = (ax * bxx + ay * byy) >> 14;
  const int32_t s = (ay * bxx - ax * byy) >> 14;
  for (int i = 0; i < NPT; i++) {
    const int32_t px = PX[o + i] - sx;
    const int32_t py = PY[o + i] - sy;
    PX[o + i] = cx + ((px * c - py * s) >> 14);
    PY[o + i] = cy + ((px * s + py * c) >> 14);
  }
  tq[t] = 0;
  tem[t] = 0;
  tpl[t] = kn.plen;
  tdur[t] = (kn.plen >> 8) * 130;
  tlast[t] = 0;
}

// ---- whales ----

static int32_t steer(int w, int32_t tx, int32_t ty, int32_t spd, int32_t turn) {
  const int32_t dx = tx - wx[w];
  const int32_t dy = ty - wy[w];
  const int32_t d = unit(dx, dy);
  if (d == 0) return 0;
  int32_t cx = (wcx[w] * (256 - turn) + UX * turn) >> 8;
  int32_t cy = (wcy[w] * (256 - turn) + UY * turn) >> 8;
  const int32_t ox = wcx[w];
  const int32_t oy = wcy[w];
  if (unit(cx, cy) > 0) {
    cx = UX;
    cy = UY;
  } else {
    cx = ox;
    cy = oy;
  }
  wcx[w] = cx;
  wcy[w] = cy;
  const int32_t tn = (ox * cy - oy * cx) >> 14;
  wbend[w] += (tn * 2 - wbend[w]) >> 3;
  if (wbend[w] > 4000) wbend[w] = 4000;
  if (wbend[w] < -4000) wbend[w] = -4000;
  int32_t v = spd;
  if (d < spd * 6) v = d / 6;
  wx[w] += (cx * v) >> 14;
  wy[w] += (cy * v) >> 14;
  wph[w] = (wph[w] + 300 + v * 4) & 65535;
  return d;
}

static void depthTo(int w, int32_t d, int32_t r) {
  const int32_t e = d - wdep[w];
  if (e > r)
    wdep[w] += r;
  else if (e < -r)
    wdep[w] -= r;
  else
    wdep[w] = d;
}

static int32_t EX = 0, EY = 0;
static void edgePoint() {
  const int32_t s = rmod(4);
  if (s == 0) {
    EX = -2560;
    EY = rmod(H) << 8;
  } else if (s == 1) {
    EX = (W + 10) << 8;
    EY = rmod(H) << 8;
  } else if (s == 2) {
    EX = rmod(W) << 8;
    EY = -2560;
  } else {
    EX = rmod(W) << 8;
    EY = (H + 10) << 8;
  }
}

static inline int teamOf(int w) { return w < 2 ? 0 : 1; }

static void eat(int t, int32_t x, int32_t y) {
  for (int i = 0; i < NF; i++) {
    const int f = t * NF + i;
    if (fdead[f] > 0) continue;
    const int32_t dx = (fx[f] - x) >> 4;
    const int32_t dy = (fy[f] - y) >> 4;
    if (dx * dx + dy * dy < 1900 && rmod(4) != 0) fdead[f] = 6000 + rmod(9000);
  }
}

static void blow(int32_t x, int32_t y) {
  for (int b = 0; b < NBL; b++) {
    if (blon[b] != 0) continue;
    blon[b] = 1;
    blx[b] = x;
    bly[b] = y;
    blage[b] = 0;
    return;
  }
}

static void whales() {
  for (int w = 0; w < NW; w++) {
    const bool want = w < kn.n;
    const int t = teamOf(w);
    if (ws[w] == 0) {
      if (!want) continue;
      ws[w] = 1;
      wlv[w] = 0;
      went[w] = 0;
      wdep[w] = 256;
      const int32_t a = rmod(65536);
      wx[w] = scx[t] + ((cosq(a) * 3072) >> 14);
      wy[w] = scy[t] + ((sinq(a) * 3072) >> 14);
      wcx[w] = -sinq(a);
      wcy[w] = cosq(a);
      wang[w] = a;
      wbend[w] = 0;
      wt[w] = 0;
      continue;
    }
    if (!want)
      wlv[w] = 1;
    else if (ws[w] != 5)
      wlv[w] = 0;
    if (wlv[w] != 0 && ws[w] != 5) {
      went[w] -= 7;
      depthTo(w, 256, 6);
      steer(w, wx[w] + (wcx[w] >> 4), wy[w] + (wcy[w] >> 4), 60, 8);
      if (went[w] <= 0) {
        ws[w] = 0;
        went[w] = 0;
        if (tlead[t] == w) tlead[t] = -1;
      }
      continue;
    }
    if (went[w] < 256) went[w] = went[w] + 9 > 256 ? 256 : went[w] + 9;
    const uint8_t s = ws[w];
    const uint8_t tst = ts[t];
    if (s == 1) {
      wang[w] = (wang[w] + 90 + w * 13) & 65535;
      if (tst == 1 || tst == 2) {
        const int32_t r = tst == 1 ? 1280 : 512;
        steer(w, tcx[t] + ((cosq(wang[w]) * r) >> 14), tcy[t] + ((sinq(wang[w]) * r) >> 14), 70, 22);
        depthTo(w, 215, 3);
      } else {
        const int32_t r = 3072;
        steer(w, scx[t] + ((cosq(wang[w]) * r) >> 14), scy[t] + ((sinq(wang[w]) * r) >> 14), 60, 18);
        depthTo(w, 165, 2);
      }
    } else if (s == 2) {
      const int o = t * NPT;
      const int32_t d = steer(w, PX[o], PY[o], 90, 40);
      depthTo(w, 200, 4);
      if (d < 200) ws[w] = 3;
    } else if (s == 3) {
      const int o = t * NPT;
      const int32_t dqq = (65536 * STEP) / tdur[t];
      int32_t q = tq[t] + dqq;
      if (q > 65535) q = 65535;
      tq[t] = q;
      const int i = q >> 10;
      const int32_t f = q & 1023;
      const int32_t tx = PX[o + i] + (((PX[o + i + 1] - PX[o + i]) * f) >> 10);
      const int32_t ty = PY[o + i] + (((PY[o + i + 1] - PY[o + i]) * f) >> 10);
      const int32_t ox = wx[w];
      const int32_t oy = wy[w];
      wx[w] = tx;
      wy[w] = ty;
      if (unit(tx - ox, ty - oy) > 0) {
        const int32_t pcx = wcx[w];
        const int32_t pcy = wcy[w];
        wcx[w] = (pcx * 3 + UX) >> 2;
        wcy[w] = (pcy * 3 + UY) >> 2;
        if (unit(wcx[w], wcy[w]) > 0) {
          wcx[w] = UX;
          wcy[w] = UY;
        }
        const int32_t tn = (pcx * wcy[w] - pcy * wcx[w]) >> 14;
        wbend[w] += (tn * 3 - wbend[w]) >> 3;
        if (wbend[w] > 4000) wbend[w] = 4000;
        if (wbend[w] < -4000) wbend[w] = -4000;
      }
      wph[w] = (wph[w] + 700) & 65535;
      const int32_t d0 = 200 - (((q >> 8) * 90) >> 8);
      depthTo(w, d0, 4);
      tem[t] += dqq;
      const int32_t eq = (65536 * 141) / tpl[t];
      while (tem[t] >= eq) {
        tem[t] -= eq;
        const int32_t r = emit(tx, ty, q);
        if (now + r > tlast[t]) tlast[t] = now + r;
      }
      if (q >= 65535) {
        ws[w] = 1;
        wang[w] = rmod(65536);
      }
    } else if (s == 5) {
      wt[w] += STEP;
      const int32_t u = wt[w];
      if (u < 0)
        wdep[w] = 256;
      else if (u < 900)
        wdep[w] = 256 - ((u * 256) / 900);
      else
        wdep[w] = 0;
      if (u >= 900 && u - STEP < 900) eat(t, wlx[w], wly[w]);
      if (u >= 1900 && u - STEP < 1900) {
        addFroth(wlx[w], wly[w], 1300, 250);
        addField(UP, wlx[w], wly[w], 2000, 230);
      }
      if (u >= 3600) {
        ws[w] = 6;
        wt[w] = 0;
        wdep[w] = 40;
        const int32_t a = rmod(65536);
        wcx[w] = cosq(a);
        wcy[w] = sinq(a);
        wx[w] = wlx[w] - ((cosq(a) * 1024) >> 14);
        wy[w] = wly[w] - ((sinq(a) * 1024) >> 14);
        wblow[w] = 300 + rmod(500);
      }
    } else if (s == 6) {
      wt[w] += STEP;
      depthTo(w, 0, 4);
      steer(w, wx[w] + (wcx[w] >> 3), wy[w] + (wcy[w] >> 3), 18, 2);
      wblow[w] -= STEP;
      if (wblow[w] <= 0) {
        blow(wx[w] + ((wcx[w] * 1280) >> 14), wy[w] + ((wcy[w] * 1280) >> 14));
        wblow[w] = 2600 + rmod(1400);
      }
      if (wt[w] >= 4200 + w * 600) {
        ws[w] = 7;
        wt[w] = 0;
      }
    } else if (s == 7) {
      wt[w] += STEP;
      steer(w, wx[w] + (wcx[w] >> 3), wy[w] + (wcy[w] >> 3), 40, 2);
      if (wt[w] < 900)
        depthTo(w, 110, 4);
      else
        depthTo(w, 230, 8);
      if (wt[w] >= 900 && wt[w] - STEP < 900) {
        addField(SL, wx[w] - ((wcx[w] * 1536) >> 14), wy[w] - ((wcy[w] * 1536) >> 14), 1000, 220);
      }
      if (wt[w] >= 1800) {
        ws[w] = 1;
        wang[w] = rmod(65536);
      }
    }
  }
}

// ---- groups ----

static void groups() {
  for (int t = 0; t < NT; t++) {
    tt[t] += STEP;
    int32_t n = 0;
    int32_t lead = -1;
    for (int w = t * 2; w < t * 2 + 2; w++) {
      if (ws[w] == 0 || wlv[w] != 0) continue;
      n++;
      if (lead < 0) lead = w;
    }
    const uint8_t s = ts[t];
    const int32_t lo = bandLo(t);
    const int32_t hi = bandHi(t);
    if (s == 0) {
      tmill[t] = (tmill[t] + 24) & 65535;
      const int32_t dx = sgx[t] - scx[t];
      const int32_t dy = sgy[t] - scy[t];
      const int32_t d = unit(dx, dy);
      const bool there = d <= 768;
      if (!there) {
        scx[t] += (UX * 11) >> 14;
        scy[t] += (UY * 11) >> 14;
      } else {
        spause[t] -= STEP;
        if (spause[t] <= 0) {
          sgx[t] = (16 + rmod(33)) << 8;
          sgy[t] = (lo + 12 + rmod(hi - lo - 23)) << 8;
          spause[t] = 2000 + rmod(3000);
        }
      }
      if (srad[t] > 2304)
        srad[t] -= 6;
      else
        srad[t] += 2;
      if (t == 1 && kn.n < 3) {
        if (sdep[t] < 256) sdep[t] += 2;
      } else if (sdep[t] < 200)
        sdep[t] += 1;
      else if (sdep[t] > 200)
        sdep[t] -= 2;
      if (n > 0 && tt[t] >= 6000 && (there || tt[t] >= 14000)) {
        bool near = true;
        for (int w = t * 2; w < t * 2 + 2; w++) {
          if (ws[w] != 1 || wlv[w] != 0) continue;
          const int32_t ex = (wx[w] - scx[t]) >> 8;
          const int32_t ey = (wy[w] - scy[t]) >> 8;
          if (ex * ex + ey * ey > 400) near = false;
        }
        if (near) {
          int32_t cx = scx[t];
          int32_t cy = scy[t];
          if (cx < 4096) cx = 4096;
          if (cx > 12288) cx = 12288;
          if (cy < (lo + 13) << 8) cy = (lo + 13) << 8;
          if (cy > (hi - 13) << 8) cy = (hi - 13) << 8;
          tcx[t] = cx;
          tcy[t] = cy;
          tlead[t] = lead;
          buildNet(t);
          ws[lead] = 2;
          ts[t] = 1;
          tt[t] = 0;
        }
      }
    } else if (s == 1) {
      tmill[t] = (tmill[t] + 60) & 65535;
      scx[t] += (tcx[t] - scx[t]) >> 5;
      scy[t] += (tcy[t] - scy[t]) >> 5;
      if (srad[t] > 1536) srad[t] -= 3;
      if (sdep[t] > 90) sdep[t] -= 1;
      const int32_t lw = tlead[t];
      const bool going = lw >= 0 && (ws[lw] == 2 || ws[lw] == 3) && wlv[lw] == 0;
      if (!going) {
        ts[t] = 2;
        tt[t] = 0;
      }
    } else if (s == 2) {
      tmill[t] = (tmill[t] + 110) & 65535;
      scx[t] += (tcx[t] - scx[t]) >> 4;
      scy[t] += (tcy[t] - scy[t]) >> 4;
      if (srad[t] > 900) srad[t] -= 8;
      if (sdep[t] > 20) sdep[t] -= 2;
      if (now >= tlast[t] + 1200 && tt[t] >= 1500) {
        if (n == 0) {
          ts[t] = 4;
          tt[t] = 0;
        } else {
          const int32_t a = rmod(65536);
          tlx[t] = cosq(a);
          tly[t] = sinq(a);
          int32_t k = 0;
          for (int w = t * 2; w < t * 2 + 2; w++) {
            if (ws[w] == 0 || wlv[w] != 0) continue;
            const int32_t off = n == 1 ? 0 : k == 0 ? -860 : 860;
            wlx[w] = tcx[t] + ((tlx[t] * off) >> 14);
            wly[w] = tcy[t] + ((tly[t] * off) >> 14);
            wx[w] = wlx[w];
            wy[w] = wly[w];
            ws[w] = 5;
            wt[w] = -k * 260;
            k++;
          }
          ts[t] = 3;
          tt[t] = 0;
        }
      }
    } else if (s == 3) {
      if (tt[t] > 1200 && srad[t] < 3072) srad[t] += 40;
      if (sdep[t] < 120) sdep[t] += 2;
      bool busy = false;
      for (int w = t * 2; w < t * 2 + 2; w++)
        if (ws[w] == 5 || ws[w] == 6 || ws[w] == 7) busy = true;
      if (!busy) {
        ts[t] = 4;
        tt[t] = 0;
      }
    } else {
      if (sdep[t] < 200) sdep[t] += 2;
      if (srad[t] > 2304) srad[t] -= 10;
      if (tt[t] >= 600) {
        int32_t gxx = 16 + rmod(33);
        int32_t gyy = lo + 12 + rmod(hi - lo - 23);
        for (int k = 0; k < 4; k++) {
          const int32_t ex = gxx - (tcx[t] >> 8);
          const int32_t ey = gyy - (tcy[t] >> 8);
          if (ex * ex + ey * ey >= 700) break;
          gxx = 16 + rmod(33);
          gyy = lo + 12 + rmod(hi - lo - 23);
        }
        sgx[t] = gxx << 8;
        sgy[t] = gyy << 8;
        spause[t] = 1500;
        ts[t] = 0;
        tt[t] = rmod(2500);
      }
    }
    const int32_t sl = (lo + 6) << 8;
    const int32_t sh = (hi - 6) << 8;
    if (scy[t] < sl) scy[t] += 16;
    if (scy[t] > sh) scy[t] -= 16;
  }
}

// ---- fish ----

static void fish() {
  for (int t = 0; t < NT; t++) {
    const int32_t cx = scx[t];
    const int32_t cy = scy[t];
    const int32_t R = srad[t];
    const int32_t mill = tmill[t];
    for (int i = 0; i < NF; i++) {
      const int f = t * NF + i;
      if (fdead[f] > 0) {
        if (fdead[f] > STEP)
          fdead[f] -= STEP;
        else if (ts[t] == 0) {
          fdead[f] = 0;
          fx[f] = cx + rmod(2049) - 1024;
          fy[f] = cy + rmod(2049) - 1024;
          fvx[f] = 0;
          fvy[f] = 0;
        }
        continue;
      }
      const int32_t a = (fang[f] + mill) & 65535;
      const int32_t r = (R * frad[f]) >> 8;
      const int32_t tx = cx + ((cosq(a) * r) >> 14);
      const int32_t ty = cy + ((sinq(a) * r) >> 14);
      int32_t vx = fvx[f];
      int32_t vy = fvy[f];
      vx += (tx - fx[f]) >> 5;
      vy += (ty - fy[f]) >> 5;
      vx -= vx >> 2;
      vy -= vy >> 2;
      const uint32_t h = rnd();
      if ((h & 63) == 0) {
        vx += (int32_t)((h >> 8) & 127) - 64;
        vy += (int32_t)((h >> 16) & 127) - 64;
      }
      fvx[f] = vx;
      fvy[f] = vy;
      fx[f] += vx;
      fy[f] += vy;
    }
  }
}

// ---- gulls ----

static void leave(int g) {
  gs[g] = 5;
  edgePoint();
  gtx[g] = EX;
  gty[g] = EY;
}

static void gulls() {
  for (int t = 0; t < NT; t++) {
    const uint8_t s = ts[t];
    for (int i = 0; i < NG; i++) {
      const int g = t * NG + i;
      const uint8_t gst = gs[g];
      if (gst == 0) {
        if (((s == 1 && tq[t] > 26000) || s == 2) && rmod(90) == 0) {
          edgePoint();
          gs[g] = 1;
          gx[g] = EX;
          gy[g] = EY;
          gvx[g] = 0;
          gvy[g] = 0;
          gang[g] = rmod(65536);
          grad[g] = 1800 + rmod(1100);
          gt[g] = 0;
        }
        continue;
      }
      gt[g] += STEP;
      int32_t tx = tcx[t];
      int32_t ty = tcy[t];
      int32_t sp = 54;
      if (gst == 1) {
        gang[g] = (gang[g] + ((i & 1) != 0 ? 150 : -150)) & 65535;
        tx += (cosq(gang[g]) * grad[g]) >> 14;
        ty += (sinq(gang[g]) * grad[g]) >> 14;
        if (s == 3) {
          gs[g] = 3;
          gtx[g] = tcx[t] + rmod(1025) - 512;
          gty[g] = tcy[t] + rmod(1025) - 512;
          gt[g] = 0;
        } else if (s == 0 || s == 4)
          leave(g);
      } else if (gst == 3) {
        tx = gtx[g];
        ty = gty[g];
        sp = 80;
        if (gt[g] > 1600) {
          gs[g] = 4;
          gt[g] = 0;
        }
      } else if (gst == 4) {
        tx = gtx[g];
        ty = gty[g];
        sp = 0;
        if (gt[g] > 1500 + i * 700) leave(g);
      }
      if (gs[g] == 5) {
        tx = gtx[g];
        ty = gty[g];
        sp = 60;
        const int32_t x = gx[g] >> 8;
        const int32_t y = gy[g] >> 8;
        if (x < -6 || x > W + 6 || y < -6 || y > H + 6) {
          gs[g] = 0;
          continue;
        }
      }
      if (unit(tx - gx[g], ty - gy[g]) > 0) {
        gvx[g] += (((UX * sp) >> 14) - gvx[g]) >> 3;
        gvy[g] += (((UY * sp) >> 14) - gvy[g]) >> 3;
      }
      gx[g] += gvx[g];
      gy[g] += gvy[g];
    }
  }
}

static void step() {
  now += STEP;
  knobs();
  groups();
  whales();
  bubbles();
  fish();
  gulls();
  for (int b = 0; b < NBL; b++) {
    if (blon[b] == 0) continue;
    blage[b] += STEP;
    blx[b] += 4;
    bly[b] += 6;
    if (blage[b] >= 3200) blon[b] = 0;
  }
  fields();
  sw = (sw + 1) & 65535;
  ph1 = (ph1 + 47 + ((sinq(sw * 3) * 14) >> 14)) & 16383;
  ph2 = (ph2 + 67 + ((sinq(sw * 5 + 20000) * 22) >> 14)) & 16383;
  ph3 = (ph3 + 141 + ((sinq(sw * 2 + 41000) * 40) >> 14)) & 16383;
}

static void prefill() {
  for (int k = 0; k < PREFILL; k++) {
    step();
    if (now >= 30000) {
      if (kn.n == 0 && now >= 40000) break;
      if (ts[0] == 1 && tq[0] > 22000 && now >= 40000) break;
    }
  }
  filled = true;
}

void setup() {
  if (!FO) FO = (uint8_t*)PFMem::alloc(N);
  if (!UP) UP = (uint8_t*)PFMem::alloc(N);
  if (!SL) SL = (uint8_t*)PFMem::alloc(N);
  if (!WK) WK = (uint8_t*)PFMem::alloc(N);
  if (!WA) WA = (uint8_t*)PFMem::alloc(N);
  if (!LT) LT = (uint8_t*)PFMem::alloc(N);
  if (!OG) OG = (uint8_t*)PFMem::alloc(N);
  if (!LACE) LACE = (uint8_t*)PFMem::alloc(N);
  if (!FO || !UP || !SL || !WK || !WA || !LT || !OG || !LACE) return;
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
  fq = dq = dx16 = dy16 = lox = loy = wnd = sw = ph1 = ph2 = ph3 = 0;
  for (int p = 0; p < N; p++) FO[p] = UP[p] = SL[p] = WK[p] = WA[p] = LT[p] = OG[p] = 0;
  for (int t = 0; t < NT; t++) {
    ts[t] = 0;
    tt[t] = tcx[t] = tcy[t] = tq[t] = tem[t] = tdur[t] = tpl[t] = tlast[t] = tlx[t] = tly[t] = tmill[t] = 0;
    tlead[t] = 0;
    scx[t] = scy[t] = sgx[t] = sgy[t] = srad[t] = sdep[t] = spause[t] = 0;
  }
  for (int i = 0; i < NT * NPT; i++) PX[i] = PY[i] = 0;
  for (int f = 0; f < NT * NF; f++) fx[f] = fy[f] = fvx[f] = fvy[f] = fang[f] = frad[f] = fdead[f] = 0;
  for (int w = 0; w < NW; w++) {
    ws[w] = wlv[w] = 0;
    wx[w] = wy[w] = wcx[w] = wcy[w] = wdep[w] = went[w] = wt[w] = wph[w] = wbend[w] = wang[w] = wlx[w] = wly[w] = wblow[w] = 0;
  }
  for (int b = 0; b < NB; b++) {
    bon[b] = 0;
    bx[b] = by[b] = bage[b] = brise[b] = bboil[b] = bsp[b] = 0;
  }
  for (int g = 0; g < NT * NG; g++) {
    gs[g] = 0;
    gx[g] = gy[g] = gvx[g] = gvy[g] = gang[g] = grad[g] = gt[g] = gtx[g] = gty[g] = 0;
  }
  for (int b = 0; b < NBL; b++) {
    blon[b] = 0;
    blx[b] = bly[b] = blage[b] = 0;
  }
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  // the lace: one point in each cell of a 10 x 20 grid (6.4 LEDs a side), jittered, on a torus
  // (512 points are drawn and 200 used, so the timeline matches the 4 x 4 lace it replaced)
  static int32_t cpx[16 * 32], cpy[16 * 32];
  for (int i = 0; i < 16 * 32; i++) {
    cpx[i] = 40 + rmod(944);
    cpy[i] = 40 + rmod(944);
  }
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      // LED centre in cell units, Q10: 80 per half LED
      const int32_t ux = (x * 2 + 1) * 80;
      const int32_t uy = (y * 2 + 1) * 80;
      const int gxx = ux >> 10;
      const int gyy = uy >> 10;
      const int32_t px = ux & 1023;
      const int32_t py = uy & 1023;
      int32_t d1 = 1 << 30;
      int32_t d2 = 1 << 30;
      for (int oy = -1; oy <= 1; oy++) {
        for (int ox = -1; ox <= 1; ox++) {
          const int c = ((gyy + oy + 20) % 20) * 10 + ((gxx + ox + 10) % 10);
          const int32_t dx = (ox << 10) + cpx[c] - px;
          const int32_t dy = (oy << 10) + cpy[c] - py;
          const int32_t d = ((dx * dx) >> 8) + ((dy * dy) >> 8);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2)
            d2 = d;
        }
      }
      // F2 - F1 of the distances, near 0 on the edges between cells; 80 is one LED off the edge
      const int32_t e = isqrt(d2 << 8) - isqrt(d1 << 8);
      LACE[y * W + x] = (uint8_t)(e > 1020 ? 255 : e >> 2);
    }
  }
  for (int t = 0; t < NT; t++) {
    scx[t] = (16 + rmod(32)) << 8;
    scy[t] = (t == 0 ? 20 + rmod(40) : 70 + rmod(40)) << 8;
    sgx[t] = scx[t];
    sgy[t] = scy[t];
    srad[t] = 2304;
    sdep[t] = 200;
    spause[t] = 0;
    tt[t] = 0;
    tlead[t] = -1;
    for (int i = 0; i < NF; i++) {
      const int f = t * NF + i;
      fang[f] = rmod(65536);
      frad[f] = 40 + rmod(217);
      fx[f] = scx[t] + rmod(2049) - 1024;
      fy[f] = scy[t] + rmod(2049) - 1024;
    }
  }
  wnd = rmod(65536);
  sw = rmod(65536);
  ph1 = rmod(16384);
  ph2 = rmod(16384);
  ph3 = rmod(16384);
  built = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = spiralK < -1.0f ? -1.0f : spiralK > 1.0f ? 1.0f : spiralK;
  const float k2 = whalesK < 0.0f ? 0.0f : whalesK > 4.0f ? 4.0f : whalesK;
  const float k3 = diveK < -1.0f ? -1.0f : diveK > 1.0f ? 1.0f : diveK;
  const float k4 = frothK < -1.0f ? -1.0f : frothK > 1.0f ? 1.0f : frothK;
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
  PFParams::apply(input, 0, &spiralK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &whalesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &diveK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &frothK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// ---- drawing ----

static int32_t CR = 0, CG = 0, CB = 0;
static inline void COL(int32_t k) {
  if (k == 1) {
    CR = 6;
    CG = 14;
    CB = 22;
  } else if (k == 2) {
    CR = 150;
    CG = 225;
    CB = 210;
  } else if (k == 3) {
    CR = 220;
    CG = 225;
    CB = 225;
  } else if (k == 4) {
    CR = 200;
    CG = 120;
    CB = 128;
  } else if (k == 5) {
    CR = 120;
    CG = 96;
    CB = 104;
  } else if (k == 6) {
    CR = 225;
    CG = 190;
    CB = 190;
  } else {
    CR = 34;
    CG = 34;
    CB = 38;
  }
}

static void drawWhale(int w, int32_t a0, int32_t top) {
  const int32_t x = wx[w];
  const int32_t y = wy[w];
  const int32_t cs = wcx[w];
  const int32_t sn = wcy[w];
  const int32_t bend = wbend[w];
  const int32_t flap = sinq(wph[w]);
  const bool fl = ws[w] == 7;
  const int32_t fu = fl ? (wt[w] < 900 ? 256 + ((wt[w] * 90) / 900) : 346) : 256 + (flap >> 7);
  int32_t fa1 = 256;
  int32_t fa3 = 256;
  if (fl) {
    const int32_t t = wt[w];
    fa1 = t < 700 ? 256 - ((t * 200) / 700) : 56;
    fa3 = t < 900 ? 256 : t < 1500 ? 256 - (((t - 900) * 256) / 600) : 0;
  }
  const int32_t bxx = x >> 8;
  const int32_t byy = y >> 8;
  const int32_t fa = 10500 + (flap >> 4);
  const int32_t fdu = -cosq(fa);
  const int32_t fdw = sinq(fa);
  for (int32_t py = byy - 9; py <= byy + 9; py++) {
    if (py < 0 || py >= H) continue;
    for (int32_t px = bxx - 9; px <= bxx + 9; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t qx = (px << 8) + 128 - x;
      const int32_t qy = (py << 8) + 128 - y;
      const int32_t u = (qx * cs + qy * sn) >> 14;
      int32_t v = (qy * cs - qx * sn) >> 14;
      v -= (bend * ((u * u) >> 8)) >> 14;
      const int32_t s = ((WL / 2 - u) * 64) / WL;
      int32_t e = -1024;
      int32_t kind = 1;
      const int32_t av = v < 0 ? -v : v;
      if (s >= 0 && s <= 56) e = HW[s] - av;
      if (s > 50 && s < 72) {
        const int32_t sp = (av * 256) / fu;
        const int32_t lead = 54 + ((sp * 5) >> 8);
        const int32_t trail = 58 + ((sp * 6) >> 8);
        if (s >= lead && s <= trail && sp <= 720) {
          const int32_t ef = sp <= 640 ? 128 : (720 - sp) << 1;
          if (ef > e) {
            e = ef;
            kind = fl ? 3 : 1;
          }
        }
      }
      if (!fl) {
        for (int32_t sd = -1; sd <= 1; sd += 2) {
          const int32_t rx = u - 1100;
          const int32_t ry = v - sd * 380;
          const int32_t t = (rx * fdu + ry * fdw * sd) >> 14;
          const int32_t p = (ry * sd * fdu - rx * fdw) >> 14;
          const int32_t ap = p < 0 ? -p : p;
          if (t > 0 && t < 1250) {
            const int32_t wd = 130 - ((t * 70) / 1250);
            const int32_t ef = wd - ap;
            if (ef > -128 && ef + 30 > e) {
              e = ef + 30;
              kind = 2;
            }
          }
        }
      }
      if (e <= -128) continue;
      int32_t a = e >= 128 ? 256 : e + 128;
      a = (a * (kind == 3 ? fa3 : fa1)) >> 8;
      a = (a * a0) >> 8;
      if (a <= 0) continue;
      const int p = py * W + px;
      if (a > WA[p] || kind == 2) {
        WA[p] = (uint8_t)(a > 255 ? 255 : a);
        WK[p] = (uint8_t)(kind | (kind == 3 ? 8 : top));
      }
    }
  }
}

static inline int32_t ell(int32_t f, int32_t g, int32_t f0, int32_t fa, int32_t ga) {
  const int32_t q = ((f - f0) * 256) / fa;
  const int32_t r = (g * 256) / ga;
  const int32_t n = q * q + r * r;
  if (n > 200704) return -1024;
  const int32_t d = isqrt(n);
  return ((256 - d) * (fa < ga ? fa : ga)) >> 8;
}

static void drawLunge(int w) {
  const int t = teamOf(w);
  const int32_t u = wt[w];
  if (u < 0) return;
  const int32_t x = wlx[w];
  const int32_t y = wly[w];
  const int32_t sd = (w & 1) != 0 ? -1 : 1;
  const int32_t hx = -tly[t] * sd;
  const int32_t hy = tlx[t] * sd;
  const int32_t bxx = x >> 8;
  const int32_t byy = y >> 8;
  int32_t rw = 0;
  int32_t aw = 0;
  if (u > 400) {
    rw = 500 + (((u - 400) * 1800) / 3200);
    aw = u < 1000 ? ((u - 400) * 255) / 600 : 255 - (((u - 1000) * 235) / 2600);
  }
  const int32_t lift = u < 900 ? 0 : u < 2600 ? 256 : u < 3400 ? 256 - (((u - 2600) * 256) / 800) : 0;
  for (int32_t py = byy - 9; py <= byy + 9; py++) {
    if (py < 0 || py >= H) continue;
    for (int32_t px = bxx - 9; px <= bxx + 9; px++) {
      if (px < 0 || px >= W) continue;
      const int32_t qx = (px << 8) + 128 - x;
      const int32_t qy = (py << 8) + 128 - y;
      const int p = py * W + px;
      if (aw > 0) {
        const int32_t ax = px - bxx < 0 ? bxx - px : px - bxx;
        const int32_t ay = py - byy < 0 ? byy - py : py - byy;
        const int32_t e = DST[(ay << 4) + ax] - rw;
        int32_t a = 0;
        if (e < 0)
          a = (aw * (384 + (e < -768 ? -256 : e / 3))) >> 9;
        else if (e < 384)
          a = (aw * (384 - e)) / 384;
        const uint32_t h = hsh((uint32_t)(p * 131 + (u >> 6)));
        if (e < 0 && (h & 7) == 0) a += 80;
        if (a > 255) a = 255;
        if (a > OG[p]) OG[p] = (uint8_t)a;
      }
      const int32_t f = (qx * hx + qy * hy) >> 14;
      const int32_t g = (qy * hx - qx * hy) >> 14;
      int32_t a = 0;
      int32_t k = 0;
      if (u < 900) {
        const int32_t e = ell(f, g, 0, 700 + ((u * 560) / 900), 420 + ((u * 280) / 900));
        if (e > -128) {
          a = ((e >= 128 ? 256 : e + 128) * (60 + ((u * 180) / 900))) >> 8;
          k = 1;
        }
      } else if (u < 1900) {
        const int32_t lo = ell(f, g, -220, 1180, 840);
        const int32_t mo = ell(f, g, 80, 840, 640);
        const int32_t up = ell(f, g, 760, 1180, 420);
        if (lo > -128) {
          a = lo >= 128 ? 256 : lo + 128;
          k = 9;
        }
        if (mo > -128) {
          const int32_t b = mo >= 128 ? 256 : mo + 128;
          if (k == 0 || b > 128) {
            a = k == 0 ? b : 256;
            k = 12;
          }
        }
        if (up > -128) {
          const int32_t b = up >= 128 ? 256 : up + 128;
          if (k == 0 || b > 128) {
            a = k == 0 ? b : 256;
            k = 9;
          }
        }
      } else if (u < 3400) {
        const int32_t th = ell(f, g, -280, 1400, 1060);
        const int32_t up = ell(f, g, 840, 1060, 390);
        if (th > -128) {
          a = th >= 128 ? 256 : th + 128;
          const int32_t ag = g < 0 ? -g : g;
          k = (((ag + 64) >> 8) & 1) ? 13 : 14;
        }
        if (up > -128) {
          const int32_t b = up >= 128 ? 256 : up + 128;
          if (k == 0 || b > 128) {
            a = k == 0 ? b : 256;
            k = 9;
          }
        }
        a = (a * (lift + 40 > 256 ? 256 : lift + 40)) >> 8;
      }
      if (k != 0 && a > 0) {
        if (a > 255) a = 255;
        if (a > WA[p] || (k & 8) != 0) {
          WA[p] = (uint8_t)a;
          WK[p] = (uint8_t)k;
        }
      }
    }
  }
}

static inline void putG(int32_t px, int32_t py, int32_t a, int32_t k) {
  if (px < 0 || py < 0 || px >= W || py >= H) return;
  const int p = py * W + px;
  if (k == 0) {
    if (a > OG[p]) OG[p] = (uint8_t)a;
  } else {
    WA[p] = (uint8_t)a;
    WK[p] = (uint8_t)k;
    OG[p] = 0;
  }
}

static void drawGull(int g) {
  const int32_t x = gx[g];
  const int32_t y = gy[g];
  const bool sitting = gs[g] == 4;
  if (unit(gvx[g], gvy[g]) == 0) {
    UX = 16384;
    UY = 0;
  }
  const int32_t dx = UX;
  const int32_t dy = UY;
  putG(x >> 8, y >> 8, 250, 0);
  if (sitting) {
    putG((x - (dx >> 6)) >> 8, (y - (dy >> 6)) >> 8, 160, 0);
    return;
  }
  const int32_t fl = sinq(((gt[g] * 70) & 65535) + g * 9000);
  const int32_t span = 320 + ((fl + 16384) >> 6);
  for (int32_t sd = -1; sd <= 1; sd += 2) {
    for (int32_t k = 1; k <= 2; k++) {
      const int32_t r = (span * k) >> 1;
      const int32_t bk = k == 2 ? 110 : 40;
      const int32_t px = (x + ((-dy * sd * r) >> 14) - ((dx * bk) >> 14)) >> 8;
      const int32_t py = (y + ((dx * sd * r) >> 14) - ((dy * bk) >> 14)) >> 8;
      if (k == 2)
        putG(px, py, 200, 15);
      else
        putG(px, py, 220, 0);
    }
  }
}

// any field or overlay touching the eight LEDs from p on (p a multiple of eight)
static inline uint32_t touched(int p) {
  const uint32_t* const a = (const uint32_t*)(SL + p);
  const uint32_t* const b = (const uint32_t*)(UP + p);
  const uint32_t* const c = (const uint32_t*)(WA + p);
  const uint32_t* const d = (const uint32_t*)(LT + p);
  const uint32_t* const e = (const uint32_t*)(FO + p);
  const uint32_t* const f = (const uint32_t*)(OG + p);
  return a[0] | a[1] | b[0] | b[1] | c[0] | c[1] | d[0] | d[1] | e[0] | e[1] | f[0] | f[1];
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  {
    uint32_t* const a = (uint32_t*)WK;
    uint32_t* const b = (uint32_t*)WA;
    uint32_t* const c = (uint32_t*)LT;
    uint32_t* const d = (uint32_t*)OG;
    for (int i = 0; i < N / 4; i++) a[i] = b[i] = c[i] = d[i] = 0;
  }
  for (int w = 0; w < NW; w++) {
    const uint8_t s = ws[w];
    if (s == 0) continue;
    if (s == 5) {
      drawLunge(w);
      continue;
    }
    const int32_t d = wdep[w];
    const int32_t a = ((256 - ((d * 110) >> 8)) * went[w]) >> 8;
    drawWhale(w, a, d < 64 ? 8 : 0);
  }
  for (int t = 0; t < NT; t++) {
    const int32_t base = ((256 - sdep[t]) * 200) >> 8;
    if (base <= 4) continue;
    for (int i = 0; i < NF; i++) {
      const int f = t * NF + i;
      if (fdead[f] > 0) continue;
      const int32_t px = fx[f] >> 8;
      const int32_t py = fy[f] >> 8;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      const uint32_t h = hsh((uint32_t)(f * 7919 + (now >> 7)));
      int32_t a = base + ((((int32_t)(h & 63) - 32) * base) >> 7);
      if (((h >> 8) & 15) == 0) a += base >> 1;
      if (a <= 6) continue;
      if (a > 255) a = 255;
      const int p = py * W + px;
      if (a > LT[p]) LT[p] = (uint8_t)a;
    }
  }
  for (int b = 0; b < NB; b++) {
    if (bon[b] == 0) continue;
    const int32_t age = bage[b];
    const int32_t rise = brise[b];
    int32_t px = bx[b] >> 8;
    int32_t py = by[b] >> 8;
    if (age < rise) {
      const int32_t f = (age << 8) / rise;
      const int32_t a = 16 + ((f * f * 120) >> 16);
      if (px >= 0 && py >= 0 && px < W && py < H) {
        const int p = py * W + px;
        if (a > LT[p]) LT[p] = (uint8_t)a;
      }
    } else {
      const int32_t sp = bsp[b] + 128;
      const uint32_t h = hsh((uint32_t)(b * 2654435 + (now >> 6)));
      px = (bx[b] + ((int32_t)((h & 1023) * sp) >> 9) - sp) >> 8;
      py = (by[b] + ((int32_t)(((h >> 10) & 1023) * sp) >> 9) - sp) >> 8;
      if (px >= 0 && py >= 0 && px < W && py < H) {
        const int p = py * W + px;
        if (200 > OG[p]) OG[p] = 200;
      }
    }
  }
  for (int b = 0; b < NBL; b++) {
    if (blon[b] == 0) continue;
    const int32_t age = blage[b];
    const int32_t r = 200 + ((age * 900) / 3200);
    const int32_t a0 = 230 - ((age * 230) / 3200);
    const int32_t x = blx[b];
    const int32_t y = bly[b];
    const int32_t R = (r >> 8) + 1;
    for (int32_t py = (y >> 8) - R; py <= (y >> 8) + R; py++) {
      if (py < 0 || py >= H) continue;
      for (int32_t px = (x >> 8) - R; px <= (x >> 8) + R; px++) {
        if (px < 0 || px >= W) continue;
        const int32_t dx = (px << 8) + 128 - x;
        const int32_t dy = (py << 8) + 128 - y;
        const int32_t d = isqrt(dx * dx + dy * dy);
        if (d >= r) continue;
        const int32_t a = (a0 * (r - d)) / r;
        const int p = py * W + px;
        if (a > OG[p]) OG[p] = (uint8_t)a;
      }
    }
  }
  for (int g = 0; g < NT * NG; g++)
    if (gs[g] != 0) drawGull(g);

  // the sea, row by row, so the eight byte fields are read in the order they lie in memory
  const int32_t tg = now >> 8;
  const int32_t p1 = ph1 >> 4;
  const int32_t p2 = (ph2 >> 4) - 300;
  const int32_t p3 = ph3 >> 4;
  for (int y = 0; y < H; y++) {
    const uint8_t* const lace = LACE + (((y + loy) & 127) << 6);
    uint32_t busy = 0;
    for (int x = 0; x < W; x++) {
      const int p = y * W + x;
      // eight LEDs at a time: where no field and no overlay touches them, the sea is only the swell
      if ((x & 7) == 0) busy = touched(p);
      const int32_t s1 = SIN[(x * 5 + y * 13 - p1) & 1023];
      const int32_t s2 = SIN[(x * -11 + y * 7 - p2) & 1023];
      const int32_t s3 = SIN[(x * 29 + y * 23 - p3) & 1023];
      int32_t v = (s1 * 3 + s2 * 2 + s3) >> 10;
      const int32_t sl = busy != 0 ? SL[p] : 0;
      if (sl != 0) v = (v * (256 - sl)) >> 8;
      int32_t r = 12 + (v >> 4);
      int32_t g = 64 + ((v * 3) >> 4);
      int32_t b = 86 + ((v * 7) >> 5);
      // sun glints on the crests: two by two LEDs at a time, each lit as far as the crest is high
      if (sl == 0 && v > 66) {
        const uint32_t h = hsh((uint32_t)((((y >> 1) << 5) + (x >> 1)) * 977 + tg));
        if ((h & 255) < 3) {
          const int32_t k = (v - 66) << 3;
          r += (150 * k) >> 8;
          g += (140 * k) >> 8;
          b += (120 * k) >> 8;
        }
      }
      if (busy != 0) {
        const int32_t up = UP[p];
        if (up != 0) {
          const int32_t a = (up * 190) >> 8;
          r += ((50 - r) * a) >> 8;
          g += ((190 - g) * a) >> 8;
          b += ((150 - b) * a) >> 8;
        }
        const int32_t wa = WA[p];
        const int32_t wk = WK[p];
        if (wa != 0 && (wk & 8) == 0) {
          COL(wk & 7);
          r += ((CR - r) * wa) >> 8;
          g += ((CG - g) * wa) >> 8;
          b += ((CB - b) * wa) >> 8;
        }
        const int32_t lt = LT[p];
        if (lt != 0) {
          r += ((200 - r) * lt) >> 8;
          g += ((225 - g) * lt) >> 8;
          b += ((235 - b) * lt) >> 8;
        }
        const int32_t fo = FO[p];
        if (fo != 0) {
          const int32_t l = lace[(x + lox) & 63];
          // the holes open as the froth thins, but a strand never gets narrower than two LEDs;
          // past that the strands only fade
          int32_t h = 72 + ((fo * fo * fo) >> 16);
          if (h > 176) h = 176;
          int32_t a = fo >> 4;
          if (l < h) {
            int32_t e = (h - l) << 2;
            if (e > 255) e = 255;
            a += (e * (fo > 63 ? 255 : fo << 2)) >> 8;
          }
          if (a > 0) {
            if (a > 255) a = 255;
            r += ((245 - r) * a) >> 8;
            g += ((250 - g) * a) >> 8;
            b += ((248 - b) * a) >> 8;
          }
        }
        const int32_t og = OG[p];
        if (og != 0) {
          r += ((255 - r) * og) >> 8;
          g += ((255 - g) * og) >> 8;
          b += ((252 - b) * og) >> 8;
        }
        if (wa != 0 && (wk & 8) != 0) {
          COL(wk & 7);
          r += ((CR - r) * wa) >> 8;
          g += ((CG - g) * wa) >> 8;
          b += ((CB - b) * wa) >> 8;
        }
      }
      // every channel stays inside 0..255: the swell keeps v within -96..96, a glint lifts it
      // below 230, and each layer after that only moves a channel toward a colour of 0..255
      PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
  PFCanvas::present();
}

}  // namespace BubbleNet
