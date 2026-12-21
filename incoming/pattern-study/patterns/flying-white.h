// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Flying White
// Author:  patternflow-lab
// Lineage: feibai, "flying white", the dry-brush streak of Chinese calligraphy that tradition credits to Cai Yong (2nd century); the hairs, the ink they carry and the gestures are original, pattern round 582
// Twin:    incoming/pattern-study/patterns/flying-white.js (the JavaScript is the source of truth)
// Round:   582
//
// The device's copy of Flying White, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a sine of 4096 steps, the
// pull's ease, the paper's colour for 16 levels of tooth and how much ink
// colour each amount of ink lays, all from integers so the JavaScript builds
// the same ones. The paper is a ring of 256 rows of 64 LEDs, the ink on it and
// its tooth a byte each, 32 KB from PFMem in setup(). A new row costs five
// hashes an LED, and rows are made only when the sheet is pulled up. A tick
// moves the brush at most three steps along its path, and at each step every
// clump of hair that still holds ink takes two hashes, one read of the paper
// and lays into four LEDs, or twelve while it is full. A frame reads the ring
// once per LED with two table reads and three multiplies, then draws the seals
// on the panel again, 81 LEDs each and at most four. No libm call runs after
// setup() and nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace FlyingWhite {
const char* NAME = "Flying White";
const char* const KNOB_LABELS[4] = {"Reach", "Hairs", "Load", "Press"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int32_t W = 64;
constexpr int32_t H = 128;
constexpr int32_t RW = 256;
constexpr int32_t TICK = 16667;
constexpr int32_t MAXC = 20;
constexpr int32_t MAXP = 240;
constexpr int32_t MAXS = 8;
constexpr int32_t SPW = 12;
constexpr int32_t WARM = 2400;
constexpr int32_t NCL[5] = {5, 7, 10, 14, 19};
constexpr int32_t WMX[5] = {1280, 2048, 2816, 3840, 5120};
constexpr int32_t WMN[5] = {192, 256, 320, 384, 448};
constexpr int32_t LK[5] = {2100, 2900, 4096, 6200, 9000};
constexpr int32_t PK[5] = {96, 160, 256, 360, 480};
constexpr int32_t GS[5] = {168, 208, 256, 320, 400};
constexpr int32_t KB = 0, KA = 1, KL = 2;
constexpr int32_t E_TAPER = 0, E_SWELL = 1, E_NEEDLE = 2, E_BLUNT = 3, E_BAR = 4, E_DOT = 5, E_LINE = 6;
constexpr int32_t P_WAIT = 0, P_PULL = 1, P_STROKE = 2, P_SEAL = 3;
constexpr int32_t INKR = 12, INKG = 11, INKB = 16;
constexpr int32_t SEALR = 196, SEALG = 44, SEALB = 34, SZ = 9, NSEAL = 4;
constexpr int32_t MARK[8] = {0x038, 0x092, 0x0ba, 0x1c9, 0x127, 0x054, 0x111, 0x097};
constexpr int32_t VB = 210;
constexpr int32_t YTOP = 98;
constexpr int32_t FOLLOW = H - 22;
constexpr int32_t SPENT = 1700;
constexpr int32_t HYS = 240;
constexpr int32_t REBASE = 1 << 20;

float reachK = 0.0f;
float hairsK = 2.0f;
float loadK = 0.0f;
float pressK = 0.06f;

static int16_t SN[4096];
static int32_t SM[65];
static int32_t PAPR[16], PAPG[16], PAPB[16];
static int32_t MIX[256];

static uint8_t* inkA = nullptr;   // the ink on the paper, a ring of RW rows, from PFMem
static uint8_t* tooth = nullptr;  // the paper's tooth under it

static int init = 0;
static int32_t accu = 0;
static uint32_t rs = 1;
static int32_t T = 0;
static int32_t reach = 0, ni = 2, nc = 10, wmx = 2560, wmn = 320, l0 = 4096, pk = 256;
static int32_t top = 0, gen = 0, inkBot = 0, by = 0, low = 0, ng = 0;
static int32_t ph = P_WAIT, waitT = 0, p0 = 0, pd = 0, pt = 0, pdur = 1;
static int32_t gn = 0, gi = 0, gy = 0, gh = 0, gk = 0;
static int32_t spc[MAXS * SPW];
static int32_t pX[MAXP], pY[MAXP], pP[MAXP], pV[MAXP], sL[MAXP], tX[MAXP], tY[MAXP], gX[MAXP], gY[MAXP];
static int32_t pn = 0, pidx = 0, pf = 0, arc = 0, dry = 0, eco = 0;
static int32_t cOff[MAXC], cInk[MAXC], cRate[MAXC], cSeed[MAXC];
static uint8_t cOn[MAXC];
static int32_t conc = 256, dips = 0;
static int32_t gx0 = 0, gx1 = 0, ns = 0;
static int32_t SR[NSEAL], SX[NSEAL], SS[NSEAL];
static uint8_t SU[NSEAL];

static inline uint32_t rnd32() { return esp_random(); }

static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t m) { return (int32_t)(((rnd() >> 16) * (uint32_t)m) >> 16); }

static inline int32_t sinF(int32_t a) { return SN[(a >> 4) & 4095]; }
static inline int32_t cosF(int32_t a) { return SN[((a >> 4) + 1024) & 4095]; }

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

static inline uint32_t hash32(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}
static inline int32_t lat(int32_t a, int32_t b) {
  return (int32_t)(hash32((uint32_t)b * 0x27d4eb2du + (uint32_t)a * 0x165667b1u) & 255u);
}

static void consts() {
  for (int32_t i = 0; i < 2048; i++) {
    const int64_t v = (int64_t)i * (2048 - i);
    const int32_t q = (int32_t)((v * 65536) / (5242880 - v));
    SN[i] = (int16_t)q;
    SN[i + 2048] = (int16_t)(-q);
  }
  for (int32_t i = 0; i <= 64; i++) SM[i] = (i * i * (192 - 2 * i)) / 1024;
  for (int32_t t = 0; t < 16; t++) {
    const int32_t k = 244 + t;
    PAPR[t] = (174 * k) >> 8;
    PAPG[t] = (163 * k) >> 8;
    PAPB[t] = (138 * k) >> 8;
  }
  for (int32_t i = 0; i < 256; i++) MIX[i] = (i * (384 - (i >> 1))) >> 8;
}

// ---- the paper ----

static void genRow(int32_t r) {
  const int32_t o = (r & (RW - 1)) * W;
  const int32_t jy = r >> 2, fy = r & 3;
  for (int32_t x = 0; x < W; x++) {
    const int32_t ix = x >> 2, fx = x & 3;
    const int32_t a = lat(ix, jy), b = lat(ix + 1, jy), c = lat(ix, jy + 1), d = lat(ix + 1, jy + 1);
    const int32_t t0 = a + (((b - a) * fx) >> 2), t1 = c + (((d - c) * fx) >> 2);
    const int32_t m = t0 + (((t1 - t0) * fy) >> 2);
    const int32_t fine = (int32_t)(hash32((uint32_t)r * 64u + (uint32_t)x + 0x5bd1e995u) & 255u);
    tooth[o + x] = (uint8_t)((m * 5 + fine * 3) >> 3);
    inkA[o + x] = 0;
  }
}

static void fillRows() {
  while (gen < top + H + 24) genRow(gen++);
}

// ---- the brush ----

static void dip() {
  dips++;
  const int32_t r = rndi(100);
  const bool pale = r < 22;
  conc = pale ? 104 : 256;
  const int32_t deep = 184 + rndi(176);
  const int32_t l = ((pale ? (l0 * 360) >> 8 : l0) * deep) >> 8;
  for (int32_t j = 0; j < nc; j++) {
    const int32_t base = ((2 * j + 1) * 256) / nc - 256;
    cOff[j] = base + rndi(170 / nc + 1) - 85 / nc;
    const int32_t edge = cOff[j] < 0 ? -cOff[j] : cOff[j];
    cInk[j] = (l * (236 - ((edge * 40) >> 8) + rndi(40))) >> 8;
    cRate[j] = 220 + ((edge * 72) >> 8) + rndi(48);
    cSeed[j] = (int32_t)(rnd() & 0x3fffffffu);
  }
}

static bool spent() {
  int32_t sum = 0;
  for (int32_t j = 0; j < nc; j++) sum += cInk[j] > 0 ? cInk[j] : 0;
  return sum / nc < SPENT;
}

static void splat(int32_t x, int32_t y, int32_t a) {
  if (a <= 0) return;
  const int32_t ix = x >> 8, iy = y >> 8, fx = x & 255, fy = y & 255;
  const int32_t lo = gen - RW;
  for (int32_t k = 0; k < 4; k++) {
    const int32_t px = ix + (k & 1), py = iy + (k >> 1);
    if (px < 0 || px >= W || py < lo || py >= gen) continue;
    const int32_t wx = (k & 1) ? fx : 256 - fx, wy = (k >> 1) ? fy : 256 - fy;
    const int32_t add = (a * ((wx * wy) >> 8)) >> 8;
    if (add <= 0) continue;
    const int32_t o = (py & (RW - 1)) * W + px;
    const int32_t v = inkA[o] + add;
    inkA[o] = (uint8_t)(v > 255 ? 255 : v);
  }
}

static int32_t lay(int32_t x, int32_t y, int32_t tx, int32_t ty, int32_t p, int32_t v, int32_t fr) {
  const int32_t pe = (p * pk) >> 8;
  const int32_t pw = pe > 256 ? 256 : pe;
  int32_t wh = (wmn + (((wmx - wmn) * pw) >> 8)) >> 1;
  if (pe > 256) wh = (wh * (256 + (((pe - 256) * 3) >> 2))) >> 8;
  const int32_t nx = -ty, ny = tx;
  const int32_t lead = (wh * (2 * fr - 256)) >> 8;
  const int32_t sp = (v * 3) >> 1;
  const int32_t touch = 128 + (pw >> 1);
  int32_t laid = 0;
  for (int32_t j = 0; j < nc; j++) {
    const int32_t L = cInk[j];
    if (L <= 0) continue;
    const int32_t off = (cOff[j] * wh) >> 8;
    const int32_t bk = (lead * (256 - ((cOff[j] * cOff[j]) >> 8))) >> 8;
    const int32_t cx = x + ((nx * off + tx * bk) >> 12), cy = y + ((ny * off + ty * bk) >> 12);
    const int32_t id = arc / 1536, f = arc - id * 1536;
    const int32_t h0 = (int32_t)(hash32((uint32_t)(cSeed[j] + id)) & 255u);
    const int32_t h1 = (int32_t)(hash32((uint32_t)(cSeed[j] + id + 1)) & 255u);
    const int32_t n1 = h0 + ((h1 - h0) * f) / 1536;
    const int32_t px = cx >> 8, py = cy >> 8;
    const int32_t m = (px >= 0 && px < W && py >= gen - RW && py < gen) ? tooth[(py & (RW - 1)) * W + px] : 128;
    const int32_t g = (n1 * 6 + m * 2) >> 3;
    const int32_t thr = 500 + ((g * 2400) >> 8) + sp;
    if (L <= thr + (cOn[j] ? 0 : HYS)) {
      cOn[j] = 0;
      cInk[j] = L - 2;
      continue;
    }
    cOn[j] = 1;
    int32_t a = ((L - thr) * 4000) >> 12;
    if (a > 70) a = 70;
    a = (a * touch) >> 8;
    const int32_t ink = (a * conc) >> 8;
    splat(cx, cy, ink);
    laid++;
    if (L > 3400) {
      int32_t spr = ((L - 3400) * 40) >> 10;
      if (spr > 150) spr = 150;
      const int32_t ox = (nx * spr) >> 12, oy = (ny * spr) >> 12;
      splat(cx + ox, cy + oy, ink >> 1);
      splat(cx - ox, cy - oy, ink >> 1);
    }
    cInk[j] = L - (((((a * 3) >> 4) * cRate[j]) >> 8) >> eco) - 1;
  }
  return laid;
}

// ---- the strokes ----

static int32_t envP(int32_t e, int32_t f) {
  switch (e) {
    case E_TAPER:
      return f < 16 ? 150 + f * 6 : f < 160 ? 246 - ((f - 16) * 60) / 144 : 186 - ((f - 160) * 170) / 96;
    case E_SWELL:
      return f < 200 ? 50 + (f * 200) / 200 : 250;
    case E_NEEDLE:
      return f < 20 ? 236 : f < 170 ? 236 - ((f - 20) * 36) / 150 : 200 - ((f - 170) * 190) / 86;
    case E_BLUNT:
      return (f < 20 || f > 236) ? 256 : 236;
    case E_BAR:
      return 256;
    case E_DOT:
      return 256 - (f >> 2);
    default:
      return 150 + ((sinF(f * 640) * 60) >> 14);
  }
}
static int32_t envV(int32_t e, int32_t f) {
  switch (e) {
    case E_TAPER:
      return f < 16 ? 80 : f < 200 ? 80 + ((f - 16) * 176) / 184 : 256 + (f - 200) * 2;
    case E_SWELL:
      return f < 180 ? 220 : 220 - (f - 180);
    case E_NEEDLE:
      return f < 30 ? 90 : 90 + ((f - 30) * 210) / 226;
    case E_BLUNT:
      return f < 30 ? 60 + f * 3 : f > 210 ? 150 - (f - 210) * 2 : 150;
    case E_BAR:
      return 90;
    case E_DOT:
      return 50;
    default:
      return 180;
  }
}

static int32_t bn = 0, benv = 0, bpace = 256, boy = 0;
static void put(int32_t x, int32_t y, int32_t f, int32_t pp, bool own) {
  if (bn >= MAXP) return;
  pX[bn] = x;
  pY[bn] = y + boy;
  pP[bn] = own ? pp : envP(benv, f);
  pV[bn] = (((envV(benv, f) * VB) >> 8) * bpace) >> 8;
  bn++;
}
static inline int32_t lerp8(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static inline int32_t dist16(int32_t a, int32_t b, int32_t c, int32_t e) {
  const int32_t dx = (a - c) >> 4, dy = (b - e) >> 4;
  return isqrt(dx * dx + dy * dy);
}

static void build(int32_t k) {
  const int32_t o = k * SPW;
  const int32_t kind = spc[o];
  benv = spc[o + 1];
  bpace = spc[o + 2];
  boy = gy << 8;
  bn = 0;
  if (kind == KB) {
    const int32_t x0 = spc[o + 3], y0 = spc[o + 4], x1 = spc[o + 5], y1 = spc[o + 6];
    const int32_t x2 = spc[o + 7], y2 = spc[o + 8], x3 = spc[o + 9], y3 = spc[o + 10];
    const int32_t est = (dist16(x0, y0, x1, y1) + dist16(x1, y1, x2, y2) + dist16(x2, y2, x3, y3) + dist16(x0, y0, x3, y3)) >> 1;
    int32_t m = (est >> 1) + 2;
    if (m > MAXP - 1) m = MAXP - 1;
    for (int32_t i = 0; i <= m; i++) {
      const int32_t t = (i * 256) / m;
      const int32_t ax = lerp8(x0, x1, t), ay = lerp8(y0, y1, t), bx = lerp8(x1, x2, t), by = lerp8(y1, y2, t);
      const int32_t cx = lerp8(x2, x3, t), cy = lerp8(y2, y3, t);
      const int32_t dx = lerp8(ax, bx, t), dy = lerp8(ay, by, t), ex = lerp8(bx, cx, t), ey = lerp8(by, cy, t);
      put(lerp8(dx, ex, t) << 4, lerp8(dy, ey, t) << 4, t, 0, false);
    }
  } else if (kind == KA) {
    const int32_t cx = spc[o + 3], cy = spc[o + 4], r = spc[o + 5], a0 = spc[o + 6], span = spc[o + 7];
    const int32_t len = (r * (span < 0 ? -span : span)) / 10430;
    int32_t m = (len >> 1) + 2;
    if (m > MAXP - 1) m = MAXP - 1;
    for (int32_t i = 0; i <= m; i++) {
      const int32_t t = (i * 256) / m;
      const int32_t a = a0 + ((span * t) >> 8);
      put((cx << 8) + ((cosF(a) * r) >> 6), (cy << 8) + ((sinF(a) * r) >> 6), t, 0, false);
    }
  } else {
    const int32_t x0 = spc[o + 3], y0 = spc[o + 4], hh = spc[o + 5], r0 = spc[o + 6], pitch = spc[o + 7];
    const int32_t phs = spc[o + 8], sway = spc[o + 9];
    int32_t turns256 = ((hh * 16 - 2 * r0) * 256) / pitch;
    if (turns256 < 256) turns256 = 256;
    int32_t m = (turns256 * 32) >> 8;
    if (m > MAXP - 1) m = MAXP - 1;
    for (int32_t i = 0; i <= m; i++) {
      const int32_t t = (i * 256) / m;
      const int32_t th = (turns256 * 256 * i) / m;
      const int32_t r = r0 + ((sinF(((th >> 3) * 3) + phs) * (r0 >> 2)) >> 14);
      const int32_t cxx = x0 * 16 + ((sinF((th >> 4) + phs * 3) * sway) >> 10);
      const int32_t x = cxx + ((sinF(th + phs) * r) >> 14);
      const int32_t y = y0 * 16 + r0 + (((th >> 8) * pitch) >> 8) - ((cosF(th + phs) * r) >> 14);
      put(x << 4, y << 4, t, 120 + ((sinF(th + phs) * 80) >> 14), true);
    }
  }
  const int32_t n = bn;
  for (int32_t i = 0; i + 1 < n; i++) {
    const int32_t dx = pX[i + 1] - pX[i], dy = pY[i + 1] - pY[i];
    const int32_t qx = dx >> 4, qy = dy >> 4;
    int32_t L = isqrt(qx * qx + qy * qy) << 4;
    if (L < 16) L = 16;
    sL[i] = L;
    gX[i] = (dx * 4096) / L;
    gY[i] = (dy * 4096) / L;
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t a = i > 0 ? i - 1 : 0, b = i < n - 1 ? i : n - 2;
    tX[i] = (gX[a] + gX[b]) >> 1;
    tY[i] = (gY[a] + gY[b]) >> 1;
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t b = (pY[i] >> 8) + (wmx >> 9) + 2;
    if (b > low) low = b;
    const int32_t px = pX[i] >> 8;
    if (px < gx0) gx0 = px;
    if (px > gx1) gx1 = px;
  }
  pn = n;
  pidx = 0;
  pf = 0;
  arc = 0;
  dry = 0;
  for (int32_t j = 0; j < MAXC; j++) cOn[j] = 0;
  eco = kind == KL ? 1 : 0;
}

static bool stroke() {
  const int32_t i = pidx;
  const int32_t L = sL[i];
  const int32_t f = pf;
  int32_t v = pV[i] + ((pV[i + 1] - pV[i]) * f) / L;
  if (v < 24) v = 24;
  int32_t left = v;
  while (left > 0) {
    const int32_t st = left > 128 ? 128 : left;
    left -= st;
    int32_t q = pidx, qf = pf + st;
    while (q + 1 < pn && qf >= sL[q]) {
      qf -= sL[q];
      q++;
    }
    if (q + 1 >= pn) {
      pidx = q;
      return true;
    }
    pidx = q;
    pf = qf;
    arc += st;
    const int32_t sl = sL[q];
    const int32_t x = pX[q] + ((pX[q + 1] - pX[q]) * qf) / sl;
    const int32_t y = pY[q] + ((pY[q + 1] - pY[q]) * qf) / sl;
    const int32_t p = pP[q] + ((pP[q + 1] - pP[q]) * qf) / sl;
    const int32_t tx = tX[q] + ((tX[q + 1] - tX[q]) * qf) / sl;
    const int32_t ty = tY[q] + ((tY[q + 1] - tY[q]) * qf) / sl;
    by = y >> 8;
    if (lay(x, y, tx, ty, p, v, (q * 256 + (qf * 256) / sl) / (pn - 1))) dry = 0;
    else if (++dry > 24) return true;
  }
  return false;
}

// ---- the gestures ----

static void spec(int32_t k, int32_t kind, int32_t env, int32_t pace, int32_t a, int32_t b, int32_t c, int32_t d,
                 int32_t e, int32_t f, int32_t g, int32_t h) {
  int32_t* sp = spc + k * SPW;
  sp[0] = kind;
  sp[1] = env;
  sp[2] = pace;
  sp[3] = a;
  sp[4] = b;
  sp[5] = c;
  sp[6] = d;
  sp[7] = e;
  sp[8] = f;
  sp[9] = g;
  sp[10] = h;
}

static int32_t planBars() {
  const int32_t n = 3 + rndi(4);
  const int32_t hg = 30 + rndi(30);
  for (int32_t k = 0; k < n; k++) {
    const int32_t len = 8 + rndi(11);
    const int32_t cx = 10 + rndi(44);
    const int32_t cy = 4 + rndi(hg - 8);
    const bool up = rndi(100) < 30;
    const int32_t a = up ? 16384 + rndi(4000) - 2000 : rndi(5000) - 3600;
    const int32_t dx = (cosF(a) * len) >> 11, dy = (sinF(a) * len) >> 11;
    spec(k, KB, E_BAR, 256, cx * 16 - dx, cy * 16 - dy, cx * 16 - (dx >> 1), cy * 16 - (dy >> 1), cx * 16 + (dx >> 1),
         cy * 16 + (dy >> 1), cx * 16 + dx, cy * 16 + dy);
  }
  gn = n;
  gk = 0;
  return hg;
}

static inline int32_t flipX(int32_t flip, int32_t x) { return flip ? 64 * 16 - x : x; }

static void seg(int32_t k, int32_t env, int32_t pace, int32_t ax, int32_t ay, int32_t bx, int32_t by_, int32_t ox, int32_t oy) {
  const int32_t dx = bx - ax, dy = by_ - ay;
  spec(k, KB, env, pace, ax * 16, ay * 16, ax * 16 + (dx * 16) / 3 + ox, ay * 16 + (dy * 16) / 3 + oy,
       ax * 16 + (dx * 32) / 3 + ox, ay * 16 + (dy * 32) / 3 + oy, bx * 16, by_ * 16);
}
static void dotAt(int32_t k, int32_t x, int32_t y, int32_t side) {
  const int32_t dx = x < 6 ? 6 : x > 58 ? 58 : x;
  spec(k, KB, E_DOT, 256, dx * 16, y * 16, dx * 16 + 16 * side, y * 16 + 24, dx * 16 + 24 * side, y * 16 + 48,
       dx * 16 + 16 * side, y * 16 + 80);
}
static void add(int32_t env, int32_t pace, int32_t ax, int32_t ay, int32_t bx, int32_t by_, int32_t ox, int32_t oy) {
  if (gn >= MAXS) return;
  seg(gn, env, pace, ax, ay, bx, by_, ox, oy);
  gn++;
}
static void addDot(int32_t x, int32_t y, int32_t side) {
  if (gn >= MAXS) return;
  dotAt(gn, x, y, side);
  gn++;
}
static void addTurn(int32_t ax, int32_t ay, int32_t cx, int32_t cy, int32_t bx, int32_t by_) {
  if (gn >= MAXS) return;
  spec(gn, KB, E_BLUNT, 256, ax * 16, ay * 16, cx * 16, cy * 16, cx * 16, cy * 16, bx * 16, by_ * 16);
  gn++;
}

static void partCross(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  const int32_t w = x1 - x0, h = y1 - y0;
  const int32_t nh = 1 + rndi(3);
  const int32_t vx = x0 + (w >> 2) + rndi((w >> 1) + 1);
  const bool vert = rndi(100) < 75;
  const int32_t fall = rndi(4);
  const int32_t lowY = fall ? y0 + (h * 3) / 5 : y1 - 6;
  for (int32_t i = 0; i < nh; i++) {
    int32_t yy;
    if (nh == 1) yy = y0 + 2 + rndi((h >> 2) + 1);
    else yy = y0 + 2 + ((lowY - y0 - 2) * i) / (nh - 1);
    const int32_t inset = rndi((w >> 3) + 2);
    const int32_t rise = 1 + rndi(3);
    const int32_t env = rndi(2) ? E_BLUNT : E_TAPER;
    const int32_t bow = 16 + rndi(24);
    add(env, 256, x0 + inset, yy + 1, x1 - inset, yy - rise, 0, -bow);
    if (i == 0 && vert) {
      const int32_t bot = fall ? y0 + (h * 4) / 5 : y1 - 2;
      const int32_t env2 = rndi(2) ? E_NEEDLE : E_BLUNT;
      const int32_t lean = rndi(3) - 1;
      const int32_t bw = rndi(25) - 12;
      add(env2, 256, vx, yy - 3, vx + lean, bot, bw, 0);
      if (rndi(100) < 30) add(E_NEEDLE, 300, vx + lean, bot, vx + lean - 6, bot - 5, 0, 8);
    }
  }
  if (fall == 1 || fall == 3) {
    const int32_t lb = 24 + rndi(24);
    add(E_TAPER, 256, vx - 1, lowY + 3, x0, y1 - 2, lb, -8);
  }
  if (fall >= 2) {
    const int32_t rb = 16 + rndi(24);
    add(E_SWELL, 256, vx + 1, lowY + (fall == 3 ? 5 : 3), x1, y1 - 3, -rb, -16);
  }
}
static void partBox(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  const int32_t yt = y0 + 2 + rndi(4);
  const int32_t yb = y1 - 2 - rndi(4);
  const int32_t xl = x0 + 2 + rndi(3);
  const int32_t xr = x1 - 2 - rndi(3);
  const int32_t bw = rndi(13) - 6;
  add(E_BLUNT, 256, xl, yt, xl + 1, yb, bw, 0);
  addTurn(xl, yt - 1, xr, yt - 2, xr - 1, yb);
  if (rndi(100) < 50) add(E_TAPER, 256, xl + 2, (yt + yb) >> 1, xr - 2, ((yt + yb) >> 1) - 1, 0, -12);
  add(E_BLUNT, 256, xl + 1, yb, xr - 1, yb - 1, 0, -8);
}
static void partFalls(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  const int32_t w = x1 - x0, h = y1 - y0;
  const int32_t tx = x0 + (w >> 1) + rndi(7) - 3;
  const int32_t lb = 24 + rndi(24);
  add(E_TAPER, 256, tx + 2, y0 + 2, x0 + 1, y1 - 2, lb, -4);
  const int32_t my = y0 + (h >> 2) + rndi((h >> 2) + 1);
  const int32_t rb = 16 + rndi(24);
  add(E_SWELL, 256, tx - 1, my, x1 - 1, y1 - 3, -rb, -16);
  if (rndi(100) < 40) {
    const int32_t yy = y0 + (h * 2) / 5;
    add(E_TAPER, 256, x0 + (w >> 3), yy, x1 - (w >> 3), yy - 2, 0, -16);
  }
}
static void partDots(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  const int32_t h = y1 - y0;
  const int32_t n = 2 + rndi(2);
  const int32_t xc = (x0 + x1) >> 1;
  for (int32_t k = 0; k < n; k++) {
    const int32_t y = y0 + 3 + ((h - 12) * k) / (n - 1);
    if (k == n - 1 && rndi(2)) {
      add(E_NEEDLE, 300, x0 + 1, y + 6, x1 + 2, y - 2, 0, 8);
    } else {
      const int32_t dx = xc + rndi(5) - 2;
      addDot(dx, y, 1);
    }
  }
}
static void partBody(int32_t x0, int32_t y0, int32_t x1, int32_t y1) {
  const int32_t r = rndi(100);
  if (r < 50) partCross(x0, y0, x1, y1);
  else if (r < 75) partBox(x0, y0, x1, y1);
  else partFalls(x0, y0, x1, y1);
}

static int32_t planGlyph() {
  const int32_t gs = GS[ni];
  int32_t hg = ((44 + rndi(22)) * gs) >> 8;
  if (hg > 112) hg = 112;
  int32_t hw = ((15 + rndi(12)) * gs) >> 8;
  const bool split = rndi(100) < 45;
  const int32_t wide = (21 * gs) >> 8;
  if (split && hw < wide) hw = wide;
  if (hw > 29) hw = 29;
  int32_t cx = 18 + rndi(29);
  if (cx - hw < 3) cx = hw + 3;
  if (cx + hw > 61) cx = 61 - hw;
  const int32_t x0 = cx - hw, x1 = cx + hw;
  gn = 0;
  int32_t topY = 1;
  if (rndi(100) < 30) {
    const int32_t dx = cx + rndi(9) - 4;
    const int32_t side = rndi(2) ? 1 : -1;
    addDot(dx, 1, side);
    topY = 9;
  }
  if (split) {
    const int32_t pc = 28 + rndi(12);
    const int32_t xm = x0 + (hw * 2 * pc) / 100;
    if (rndi(2)) partDots(x0, topY, xm - 2, hg);
    else partCross(x0, topY, xm - 2, hg);
    partBody(xm + 2, topY, x1, hg);
  } else {
    partBody(x0, topY, x1, hg);
  }
  gk = 3;
  return hg;
}

static int32_t planMixed() {
  const int32_t r = rndi(100);
  if (r < 20) {
    const int32_t R = 16 + rndi(13);
    const int32_t cx = R + 4 + rndi(57 - 2 * R);
    const int32_t cw = rndi(2) ? 1 : -1;
    const int32_t span = cw * (46000 + rndi(14000));
    const int32_t a0 = rndi(65536);
    spec(0, KA, E_TAPER, 230, cx, R + 3, R, a0, span, 0, 0, 0);
    gn = 1;
    if (rndi(100) < 30) {
      const int32_t dx = cx + (rndi(2) ? R + 6 : -R - 6);
      const int32_t dy = 4 + rndi(R);
      dotAt(1, dx, dy, 1);
      gn = 2;
    }
    gk = 1;
    return 2 * R + 6;
  }
  if (r < 34) {
    const int32_t hg = 40 + rndi(46);
    const int32_t flip = rndi(2);
    const int32_t x0 = 5 + rndi(10);
    const int32_t y0 = 2 + rndi(hg / 3);
    const int32_t x3 = 49 + rndi(10);
    const int32_t y3 = hg - 2 - rndi(hg / 3);
    const int32_t x1 = 18 + rndi(24);
    const int32_t y1 = rndi(hg);
    const int32_t x2 = 22 + rndi(24);
    const int32_t y2 = rndi(hg);
    const int32_t env = rndi(100) < 62 ? E_TAPER : E_SWELL;
    spec(0, KB, env, 256, flipX(flip, x0 * 16), y0 * 16, flipX(flip, x1 * 16), y1 * 16, flipX(flip, x2 * 16), y2 * 16,
         flipX(flip, x3 * 16), y3 * 16);
    gn = 1;
    if (rndi(100) < 35) {
      const int32_t a0 = 30 + rndi(20);
      const int32_t b0 = 2 + rndi(8);
      const int32_t a3 = 8 + rndi(20);
      const int32_t b3 = hg - 4 - rndi(10);
      spec(1, KB, E_NEEDLE, 280, flipX(flip, a0 * 16), b0 * 16, flipX(flip, (a0 - 4) * 16), (b0 + hg / 3) * 16,
           flipX(flip, (a3 + 6) * 16), (b3 - 8) * 16, flipX(flip, a3 * 16), b3 * 16);
      gn = 2;
    }
    gk = 2;
    return hg;
  }
  return planGlyph();
}

static int32_t planLine() {
  const int32_t hg = 80 + rndi(36);
  const int32_t r0 = 112 + rndi(112);
  const int32_t pitch = 380 + rndi(320);
  const int32_t sway = 3 + rndi(6);
  int32_t room = 27 - ((r0 * 5) >> 6) - sway;
  if (room < 0) room = 0;
  const int32_t x0 = 32 + rndi(2 * room + 1) - room;
  const int32_t phs = rndi(65536);
  spec(0, KL, E_LINE, 256, x0, 2, hg - 4, r0, pitch, phs, sway, 0);
  gn = 1;
  gk = 5;
  return hg;
}

static void gesture() {
  ng++;
  const int32_t r = reach;
  const int32_t wb = r < 0 ? -r : 0, wl = r > 0 ? r : 0, wm = 300 - (r < 0 ? -r : r);
  const int32_t pick = rndi(wb + wl + wm);
  int32_t hg = pick < wb ? planBars() : pick < wb + wm ? planMixed() : planLine();
  if (hg > 118) hg = 118;
  gh = hg;
  gi = 0;
  int32_t ys = H - 4 - hg - rndi(3);
  if (ys < YTOP) ys = YTOP;
  const int32_t gap = 5 + rndi(8);
  gy = inkBot + gap;
  low = gy;
  gx0 = W;
  gx1 = -1;
  const int32_t need = gy - top - ys;
  if (rndi(100) < 94 || spent()) dip();
  if (need > 0) {
    ph = P_PULL;
    p0 = top;
    pd = need;
    pt = 0;
    pdur = 40 + need;
  } else {
    ph = P_WAIT;
    waitT = 10;
  }
}

static void next() {
  if (gi >= gn) {
    gesture();
    return;
  }
  if (gi > 0 && ((gk == 0 && rndi(100) < 40) || spent())) dip();
  build(gi);
  gi++;
  ph = P_STROKE;
}

static void stamp() {
  const int32_t half = (wmx >> 9) + 2;
  const int32_t right = gx1 + half + 2, left = gx0 - half - 2 - SZ;
  const bool canR = right + SZ <= W - 2, canL = left >= 2;
  int32_t row, x;
  if (canR || canL) {
    const bool pickR = canR && (!canL || rndi(2) == 1);
    x = pickR ? right : left;
    row = inkBot - SZ - 6 - rndi(8);
    if (row < top + 2) row = top + 2;
  } else {
    x = rndi(2) ? gx1 - SZ + 1 : gx0;
    if (x < 2) x = 2;
    if (x > W - 2 - SZ) x = W - 2 - SZ;
    row = inkBot - 3;
    inkBot = row + SZ + 2;
  }
  const int32_t k = ns & (NSEAL - 1);
  SR[k] = row;
  SX[k] = x;
  SS[k] = (int32_t)(rnd() & 0xfffu);
  SU[k] = 1;
  ns++;
}

static void rebase() {
  for (int32_t k = 0; k < NSEAL; k++) SR[k] -= REBASE;
  top -= REBASE;
  gen -= REBASE;
  inkBot -= REBASE;
  gy -= REBASE;
  low -= REBASE;
  by -= REBASE;
  p0 -= REBASE;
  for (int32_t i = 0; i < pn; i++) pY[i] -= REBASE << 8;
}

static void tick() {
  T++;
  if (top >= REBASE) rebase();
  if (ph == P_PULL) {
    pt++;
    int32_t i = (pt * 64) / pdur;
    if (i > 64) i = 64;
    const int32_t want = p0 + ((pd * SM[i]) >> 8);
    while (top < want) {
      top++;
      fillRows();
    }
    if (pt >= pdur) {
      ph = P_WAIT;
      waitT = 12 + rndi(20);
    }
  } else if (ph == P_WAIT) {
    if (--waitT <= 0) next();
  } else if (ph == P_SEAL) {
    if (--waitT <= 0) {
      stamp();
      ph = P_WAIT;
      waitT = 40 + rndi(60);
    }
  } else {
    if (stroke()) {
      if (low > inkBot) inkBot = low;
      ph = P_WAIT;
      waitT = gi >= gn ? 50 + rndi(110) : 10 + rndi(26);
      if (gi >= gn && gk == 3 && rndi(100) < 20) {
        ph = P_SEAL;
        waitT = 30 + rndi(30);
      }
    } else {
      const int32_t ex = by - top - FOLLOW;
      if (ex > 0) {
        top += 1 + (ex >> 3);
        fillRows();
      }
    }
  }
}

// ---- the knobs ----

void setup() {
  consts();
  if (!inkA) inkA = (uint8_t*)PFMem::alloc((size_t)RW * W);
  if (!tooth) tooth = (uint8_t*)PFMem::alloc((size_t)RW * W);
  init = 0;
  accu = 0;
  T = 0;
  rs = 1;
  reach = 0;
  ni = 2;
  nc = 10;
  wmx = 2560;
  wmn = 320;
  l0 = 4096;
  pk = 256;
  top = 0;
  gen = 0;
  inkBot = 0;
  by = low = ng = 0;
  ph = P_WAIT;
  waitT = 0;
  p0 = pd = pt = 0;
  pdur = 1;
  gn = gi = gy = gh = gk = 0;
  pn = pidx = pf = arc = dry = eco = 0;
  for (int32_t j = 0; j < MAXC; j++) cOff[j] = cInk[j] = cRate[j] = cSeed[j] = 0;
  conc = 256;
  dips = 0;
  gx0 = gx1 = ns = 0;
  for (int32_t k = 0; k < NSEAL; k++) SR[k] = SX[k] = SS[k] = SU[k] = 0;
}

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &hairsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &loadK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pressK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!inkA || !tooth) return;
  reach = knob256(reachK, -256, 256);
  int32_t n = (knob256(hairsK, 0, 1024) + 128) >> 8;
  if (n > 4) n = 4;
  if (n != ni || !init) {
    ni = n;
    nc = NCL[n];
    wmx = WMX[n];
    wmn = WMN[n];
  }
  const int32_t lv = knob256(loadK, -256, 256) + 256;
  const int32_t li = lv >> 7, lf = lv & 127;
  l0 = li >= 4 ? LK[4] : LK[li] + (((LK[li + 1] - LK[li]) * lf) >> 7);
  const int32_t pv = knob256(pressK, -256, 256) + 256;
  const int32_t qi = pv >> 7, qf = pv & 127;
  pk = qi >= 4 ? PK[4] : PK[qi] + (((PK[qi + 1] - PK[qi]) * qf) >> 7);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    top = 0;
    gen = 0;
    fillRows();
    inkBot = 0;
    dip();
    ph = P_WAIT;
    waitT = 1;
    for (int32_t t = 0; t < WARM; t++) {
      tick();
      if (ng >= 3 && ph == P_STROKE && pidx > 3) break;
    }
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  accu += us;
  while (accu >= TICK) {
    accu -= TICK;
    tick();
  }
}

// ---- the picture ----

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !inkA) {
    for (int y = 0; y < FRAME_H; y++)
      for (int x = 0; x < FRAME_W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t o = ((top + y) & (RW - 1)) * W;
    for (int32_t x = 0; x < W; x++) {
      const int32_t t = tooth[o + x] >> 4, m = MIX[inkA[o + x]];
      const int32_t pr = PAPR[t], pg = PAPG[t], pb = PAPB[t];
      PFCanvas::setPixel(x, y, pr + (((INKR - pr) * m) >> 8), pg + (((INKG - pg) * m) >> 8), pb + (((INKB - pb) * m) >> 8));
    }
  }
  // the seals, drawn again over the paper they were pressed on
  for (int32_t k = 0; k < NSEAL; k++) {
    if (!SU[k]) continue;
    const int32_t y0 = SR[k] - top;
    if (y0 <= -SZ || y0 >= H) continue;
    for (int32_t v = 0; v < SZ; v++) {
      const int32_t y = y0 + v;
      if (y < 0 || y >= H) continue;
      const int32_t o = ((top + y) & (RW - 1)) * W;
      for (int32_t u = 0; u < SZ; u++) {
        const int32_t x = SX[k] + u;
        int32_t cut = 0;
        if (u > 0 && v > 0 && u < SZ - 1 && v < SZ - 1 && u != 4 && v != 4) {
          const int32_t iu = u < 4 ? u - 1 : u - 5, iv = v < 4 ? v - 1 : v - 5;
          const int32_t q = (v > 4 ? 2 : 0) + (u > 4 ? 1 : 0);
          const int32_t mk = MARK[(SS[k] >> (3 * q)) & 7];
          cut = (mk >> (iv * 3 + iu)) & 1;
        }
        const int32_t tt = tooth[o + x], t = tt >> 4, m = MIX[inkA[o + x]];
        int32_t pr = PAPR[t], pg = PAPG[t], pb = PAPB[t];
        if (!cut) {
          const int32_t w = 192 + (tt >> 2);
          pr += ((SEALR - pr) * w) >> 8;
          pg += ((SEALG - pg) * w) >> 8;
          pb += ((SEALB - pb) * w) >> 8;
        }
        PFCanvas::setPixel(x, y, pr + (((INKR - pr) * m) >> 8), pg + (((INKG - pg) * m) >> 8), pb + (((INKB - pb) * m) >> 8));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace FlyingWhite
