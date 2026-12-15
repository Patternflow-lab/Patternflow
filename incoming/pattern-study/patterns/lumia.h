// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Lumia
// Author:  patternflow-lab
// Lineage: Thomas Wilfred's lumia, light composed on a screen by a lamp, colour wheels and turning reflectors in his Clavilux (1919 onward); original, pattern round 530
// Twin:    incoming/pattern-study/patterns/lumia.js (the JavaScript is the source of truth)
//
// The device's copy of Lumia, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. A strip is 65 samples; between two samples
// the frame takes as many steps as keep each step about one LED long, and
// at each step lays the slice across the strip as points about one LED
// apart, each a bilinear splat into a 64 x 128 grid of 16-bit light. Only
// the box a strip touched is coloured into the three sums and cleared. The
// lamp's size is up to four in-place [1 2 1] passes over the sums, and a
// table shapes the light.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Lumia {
const char* NAME = "Lumia";
const char* const KNOB_LABELS[4] = {"Bend", "Forms", "Twist", "Iris"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int SW = 32;
constexpr int SH = 64;
constexpr int SN = SW * SH;
constexpr int32_t STEP = 20;
constexpr int NF = 5;
constexpr int NU = 64;
constexpr int NVMAX = 64;
constexpr int MMAX = 32;
constexpr int32_t TURN = 160;
constexpr int32_t FADE = 27;
constexpr uint32_t M8 = (255u << 22) | (255u << 11) | 255u;
constexpr int NPV = ((NVMAX + 1) * (NVMAX + 2)) / 2;
constexpr int32_t EBASE = 6000;

// knobs, opening where the Lab opens them
float bendK = 0.0f;
float formsK = 2.0f;
float twistK = 0.0f;
float irisK = 0.06f;

static const int32_t GR[6] = {40, 150, 255, 255, 48, 16};
static const int32_t GG[6] = {56, 40, 52, 164, 230, 180};
static const int32_t GB[6] = {255, 255, 140, 30, 116, 240};
static const int32_t HXS[NF] = {32, 17, 47, 24, 40};
static const int32_t HYS[NF] = {72, 44, 92, 100, 28};
static const int32_t ABASE[NF] = {256, 184, 332, 214, 300};

static int16_t SIN[1024];
static int32_t RCP[2 * MMAX + 1];
static int32_t POFF[NVMAX + 1];
static int16_t PV[NPV];
static int16_t PU[NPV];
static int16_t PU2[NPV];
static int32_t AQ[NU];
static uint8_t TONE[8192];
static uint8_t WHT[4096];
static bool tabled = false;

// division rounding down, as Math.floor does
static inline int32_t fdiv(int32_t a, int32_t b) {
  int32_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  RCP[0] = 0;
  for (int k = 1; k <= 2 * MMAX; k++) RCP[k] = 65536 / k;
  int o = 0;
  for (int nv = 1; nv <= NVMAX; nv++) {
    POFF[nv] = o;
    if (nv == 1) {
      PV[o] = 4096;
      PU[o] = 0;
      PU2[o] = 0;
      o++;
      continue;
    }
    const int32_t n1 = nv - 1;
    int32_t sum = 0;
    for (int j = 0; j < nv; j++) {
      const int32_t a = 2 * j - n1;
      sum += n1 * n1 + (4 * a * a * a * a) / (n1 * n1);
    }
    int32_t given = 0;
    for (int j = 0; j < nv; j++) {
      const int32_t a = 2 * j - n1;
      const int32_t w = ((n1 * n1 + (4 * a * a * a * a) / (n1 * n1)) * 4096) / sum;
      PV[o + j] = (int16_t)w;
      given += w;
      const int32_t u = fdiv(a * 4096, n1);
      PU[o + j] = (int16_t)u;
      PU2[o + j] = (int16_t)((u * u) >> 12);
    }
    PV[o + (nv >> 1)] = (int16_t)(PV[o + (nv >> 1)] + 4096 - given);
    o += nv;
  }
  for (int i = 0; i < NU; i++) AQ[i] = (2 * i + 1 - NU) * (4096 / NU);
  for (int x = 0; x < 8192; x++) {
    const int64_t xx = (int64_t)x * x;
    const int64_t t = (290 * xx) / (xx + 1500 * 1500);
    TONE[x] = (uint8_t)(t > 255 ? 255 : t);
  }
  for (int x = 0; x < 4096; x++) {
    const int32_t l = 2 * x;
    int32_t w = l > 3500 ? ((l - 3500) * 96) / 4500 : 0;
    if (w > 96) w = 96;
    WHT[x] = (uint8_t)w;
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
static inline int32_t rin(int32_t a, int32_t b) { return a + (int32_t)(rnd() % (uint32_t)(b - a + 1)); }
static inline int32_t sgn() { return (rnd() & 1u) ? 1 : -1; }
static inline int32_t RATE(int32_t mt) { return mt * 85899; }

struct Form {
  int32_t hx, hy, dx, dy, len;
  int32_t kb1, kb2, ks, kc, kr, as;
  int32_t swing, base, goff, aoff;
  int32_t vis, life, lifeDir, turn, tdir;
  uint32_t ph[9];
  int32_t rt[9];
};

// the state
static bool built = false;
static bool first = true;
static uint32_t tr = 0;
static int32_t acc = 0;
static int32_t k1s = 0, k2s = 0, k3s = 0, k4s = 0;
static uint32_t wheel = 0;
static int32_t tov = 0;
static int32_t rfm = 0;
static int refIdx = -1;
static Form fm[NF];
static int32_t* fb = nullptr;
static int32_t* R = nullptr;
static int32_t* G = nullptr;
static int32_t* B = nullptr;
static uint32_t* P = nullptr;
static uint32_t* Q = nullptr;
static uint32_t row[SW];
static int32_t qx[NU + 1], qy[NU + 1], rx[NU + 1], ry[NU + 1], kx[NU + 1], ky[NU + 1];
static int bx0 = 0, by0 = 0, bx1 = 0, by1 = 0;

static inline bool ready() { return built && fb && R && G && B && P && Q; }

static void newForm(int f) {
  Form& o = fm[f];
  o.hx = (HXS[f] << 8) + rin(-1024, 1024);
  o.hy = (HYS[f] << 8) + rin(-2048, 2048);
  o.dx = rin(6 << 8, 12 << 8);
  o.dy = rin(8 << 8, 18 << 8);
  o.len = rin(78 << 8, 104 << 8);
  o.kb1 = rin(150, 330);
  o.kb2 = rin(380, 640);
  o.ks = rin(300, 560);
  o.kc = rin(300, 520);
  o.kr = rin(1300, 1900);
  o.as = (4096 * 256 * 1000) / (6283 * o.ks);
  o.swing = rin(36, 84);
  o.base = ABASE[f] + rin(-20, 20);
  o.goff = (((f * 65536 * 2) / 5) + rin(0, 6000)) & 65535;
  static const int32_t LO[9] = {9, 14, 6, 25, 300, 7, 5, 4, 10};
  static const int32_t HI[9] = {18, 28, 15, 45, 480, 12, 10, 9, 22};
  for (int j = 0; j < 9; j++) {
    const int32_t s = sgn();
    o.rt[j] = s * RATE(rin(LO[j], HI[j]));
  }
  for (int j = 0; j < 9; j++) o.ph[j] = rnd();
}

static inline int countOf() { return 1 + ((k2s + 512) >> 10); }

static void step() {
  const int n = countOf();
  wheel += 204000u;
  for (int f = 0; f < NF; f++) {
    Form& o = fm[f];
    for (int j = 0; j < 9; j++) o.ph[j] += (uint32_t)o.rt[j];
    const int32_t want = f < n ? 4096 : 0;
    int32_t d = want - o.vis;
    if (d > 82) d = 82;
    if (d < -82) d = -82;
    o.vis += d;
    if (o.turn >= 0) {
      o.turn++;
      if (o.turn >= TURN) {
        o.turn = -1;
        o.aoff = (o.aoff + 512 * o.tdir) & 1023;
      }
    }
  }
  // a strip fades out, is bent a new way, and comes back
  if (refIdx >= 0) {
    Form& o = fm[refIdx];
    if (o.lifeDir < 0) {
      o.life -= FADE;
      if (o.life <= 0) {
        o.life = 0;
        const int32_t keep = o.aoff;
        newForm(refIdx);
        o.aoff = keep;
        o.lifeDir = 1;
      }
    } else {
      o.life += FADE;
      if (o.life >= 4096) {
        o.life = 4096;
        refIdx = -1;
      }
    }
  } else if (--rfm <= 0) {
    rfm = rin(4500, 10500);
    const int f = (int)(rnd() % (uint32_t)n);
    if (fm[f].turn < 0) {
      refIdx = f;
      fm[f].lifeDir = -1;
    }
  }
  // a strip swings right round on its shaft
  if (--tov <= 0) {
    tov = rin(1500, 4500);
    const int f = (int)(rnd() % (uint32_t)n);
    Form& o = fm[f];
    if (o.turn < 0 && refIdx != f) {
      o.turn = 0;
      o.tdir = sgn();
    }
  }
}

void setup() {
  if (!fb) fb = (int32_t*)PFMem::alloc(SN * sizeof(int32_t));
  if (!R) R = (int32_t*)PFMem::alloc(SN * sizeof(int32_t));
  if (!G) G = (int32_t*)PFMem::alloc(SN * sizeof(int32_t));
  if (!B) B = (int32_t*)PFMem::alloc(SN * sizeof(int32_t));
  if (!P) P = (uint32_t*)PFMem::alloc(SN * sizeof(uint32_t));
  if (!Q) Q = (uint32_t*)PFMem::alloc(SN * sizeof(uint32_t));
  if (!fb || !R || !G || !B || !P || !Q) return;
  if (!tabled) tables();
  first = true;
  tr = 0;
  acc = 0;
  k1s = k2s = k3s = k4s = 0;
  for (int i = 0; i < SN; i++) {
    fb[i] = R[i] = G[i] = B[i] = 0;
    P[i] = Q[i] = 0;
  }
  for (int f = 0; f < NF; f++) {
    Form& o = fm[f];
    o.aoff = 0;
    o.vis = 0;
    o.life = 4096;
    o.lifeDir = 0;
    o.turn = -1;
    o.tdir = 1;
  }
  refIdx = -1;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int f = 0; f < NF; f++) newForm(f);
  wheel = rnd();
  tov = rin(900, 2400);
  rfm = rin(3000, 6000);
  built = true;
}

static void advance(float dt) {
  if (!ready()) return;
  const float k1 = bendK < -1.0f ? -1.0f : bendK > 1.0f ? 1.0f : bendK;
  const float k2 = formsK < 0.0f ? 0.0f : formsK > 4.0f ? 4.0f : formsK;
  const float k3 = twistK < -1.0f ? -1.0f : twistK > 1.0f ? 1.0f : twistK;
  const float k4 = irisK < -1.0f ? -1.0f : irisK > 1.0f ? 1.0f : irisK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  const int32_t ms = (int32_t)msu;
  const int32_t t1 = PFMath::ifloor(k1 * 4096.0f);
  const int32_t t2 = PFMath::ifloor(k2 * 1024.0f);
  const int32_t t3 = PFMath::ifloor(k3 * 4096.0f);
  const int32_t t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    const int n = countOf();
    for (int f = 0; f < NF; f++) fm[f].vis = f < n ? 4096 : 0;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s = t2;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  acc += ms;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bendK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &formsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &irisK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// ---- drawing ----------------------------------------------------------------

static inline int32_t lerp3(int32_t k, int32_t a, int32_t b, int32_t c) {
  return k < 0 ? b + (((b - a) * k) >> 12) : b + (((c - b) * k) >> 12);
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

// one point of light, bilinearly, into the grid; px, py in Q8 cells
static inline void splat(int32_t px, int32_t py, int32_t w) {
  const int32_t gx = px - 128;
  const int32_t gy = py - 128;
  if (gx < 0 || gy < 0) return;
  const int ix = gx >> 8;
  const int iy = gy >> 8;
  if (ix >= SW - 1 || iy >= SH - 1) return;
  const int32_t ax = gx & 255;
  const int32_t ay = gy & 255;
  const int j = iy * SW + ix;
  const int32_t wa = (w * (256 - ay)) >> 8;
  const int32_t wb = (w * ay) >> 8;
  fb[j] += (wa * (256 - ax)) >> 8;
  fb[j + 1] += (wa * ax) >> 8;
  fb[j + SW] += (wb * (256 - ax)) >> 8;
  fb[j + SW + 1] += (wb * ax) >> 8;
}

// one strip's light into fb; the cells it can reach go to bx0..by1
static void throwStrip(const Form& o, int32_t energy, int32_t fold, int32_t bend, int32_t bulge, int32_t twist, int32_t turnIn, int32_t width, int32_t invReach) {
  const uint32_t* ph = o.ph;
  int32_t ang = o.base + o.aoff + ((o.swing * SIN[ph[7] >> 22]) >> 14);
  if (o.turn >= 0) {
    const int32_t t = (o.turn << 12) / TURN;
    const int32_t e = (((t * t) >> 12) * (12288 - 2 * t)) >> 12;
    ang += ((e * 512) >> 12) * o.tdir;
  }
  ang &= 1023;
  const int32_t ca = SIN[(ang + 256) & 1023];
  const int32_t sa = SIN[ang];
  const int32_t ax = (o.len * ca) >> 14;
  const int32_t ay = (o.len * sa) >> 14;
  const int32_t cx = o.hx + ((o.dx * SIN[ph[5] >> 22]) >> 14);
  const int32_t cy = o.hy + ((o.dy * SIN[((ph[6] >> 22) + 256) & 1023]) >> 14);
  const int32_t p0 = (int32_t)(ph[0] >> 22);
  const int32_t p1 = (int32_t)(ph[1] >> 22);
  const int32_t p2 = (int32_t)(ph[2] >> 22);
  const int32_t p3 = (int32_t)(ph[3] >> 22);
  const int32_t p4 = (int32_t)(ph[4] >> 22);
  const int32_t p8 = (int32_t)(ph[8] >> 22);
  const int32_t foldAmp = (fold * o.as) >> 12;
  int32_t x0 = 1 << 20, y0 = 1 << 20, x1 = -(1 << 20), y1 = -(1 << 20);
  for (int i = 0; i <= NU; i++) {
    const int32_t u = (i << 12) / NU;
    const int32_t aS = p2 + ((o.ks * u) >> 10);
    const int32_t aR = p4 + ((o.kr * u) >> 10);
    const int32_t su = u - 2048 + ((foldAmp * SIN[aS & 1023]) >> 14) + ((fold * SIN[aR & 1023]) >> 20);
    const int32_t a1 = p0 + ((o.kb1 * u) >> 10);
    const int32_t a2 = p1 + ((o.kb2 * u) >> 10);
    const int32_t lat = (bend * (3 * SIN[a1 & 1023] + 2 * SIN[a2 & 1023])) >> 17;
    const int32_t latc = (o.len * lat) >> 12;
    const int32_t px = (cx + ((ax * su) >> 12) - ((sa * latc) >> 14)) >> 1;
    const int32_t py = (cy + ((ay * su) >> 12) + ((ca * latc) >> 14)) >> 1;
    qx[i] = px;
    qy[i] = py;
    const int32_t th = (p3 + ((twist * u) >> 14)) & 1023;
    const int32_t wv = (width * SIN[(th + 256) & 1023]) >> 14;
    const int32_t ws = (((width * SIN[th]) >> 14) * turnIn) >> 12;
    const int32_t hx = (((-sa * wv) >> 14) + ((ca * ws) >> 14)) >> 1;
    const int32_t hy = (((ca * wv) >> 14) + ((sa * ws) >> 14)) >> 1;
    rx[i] = hx;
    ry[i] = hy;
    const int32_t kb = (bulge * SIN[(p8 + ((o.kc * u) >> 10)) & 1023]) >> 14;
    const int32_t bx = (ca * kb) >> 15;
    const int32_t by = (sa * kb) >> 15;
    kx[i] = bx;
    ky[i] = by;
    const int32_t ex = iabs(hx) + iabs(bx);
    const int32_t ey = iabs(hy) + iabs(by);
    if (px - ex < x0) x0 = px - ex;
    if (px + ex > x1) x1 = px + ex;
    if (py - ey < y0) y0 = py - ey;
    if (py + ey > y1) y1 = py + ey;
  }
  x0 = (x0 - 128) >> 8;
  y0 = (y0 - 128) >> 8;
  x1 = ((x1 - 128) >> 8) + 1;
  y1 = ((y1 - 128) >> 8) + 1;
  bx0 = x0 < 0 ? 0 : x0;
  by0 = y0 < 0 ? 0 : y0;
  bx1 = x1 > SW - 1 ? SW - 1 : x1;
  by1 = y1 > SH - 1 ? SH - 1 : y1;
  if (bx0 > bx1 || by0 > by1) return;
  for (int i = 0; i < NU; i++) {
    int32_t a = (AQ[i] * invReach) >> 12;
    if (a < 0) a = -a;
    if (a >= 4096) continue;
    const int32_t a2 = (a * a) >> 12;
    const int32_t lit = 4096 - ((a2 * a2) >> 12);
    const int32_t q0x = qx[i];
    const int32_t q0y = qy[i];
    const int32_t r0x = rx[i];
    const int32_t r0y = ry[i];
    const int32_t k0x = kx[i];
    const int32_t k0y = ky[i];
    const int32_t dqx = qx[i + 1] - q0x;
    const int32_t dqy = qy[i + 1] - q0y;
    const int32_t drx = rx[i + 1] - r0x;
    const int32_t dry = ry[i + 1] - r0y;
    const int32_t dkx = kx[i + 1] - k0x;
    const int32_t dky = ky[i + 1] - k0y;
    // steps enough that the slice's middle and both its ends move at most a cell a step
    const int32_t ex = dqx + dkx;
    const int32_t ey = dqy + dky;
    int32_t d = imax(iabs(dqx), iabs(dqy));
    int32_t d2 = imax(iabs(ex + drx), iabs(ey + dry));
    if (d2 > d) d = d2;
    d2 = imax(iabs(ex - drx), iabs(ey - dry));
    if (d2 > d) d = d2;
    int32_t m = (d + 255) >> 8;
    if (m < 1) m = 1;
    if (m > MMAX) m = MMAX;
    const int32_t e = ((energy * lit) >> 12) / m;
    if (e <= 0) continue;
    const int32_t r2 = RCP[2 * m];
    for (int32_t s = 0; s < m; s++) {
      const int32_t tq = (2 * s + 1) * r2;
      const int32_t cxs = q0x + ((dqx * tq) >> 16);
      const int32_t cys = q0y + ((dqy * tq) >> 16);
      const int32_t hx = r0x + ((drx * tq) >> 16);
      const int32_t hy = r0y + ((dry * tq) >> 16);
      const int32_t bx = k0x + ((dkx * tq) >> 16);
      const int32_t by = k0y + ((dky * tq) >> 16);
      const int32_t l = (imax(iabs(hx), iabs(hy)) << 1) + imax(iabs(bx), iabs(by));
      int32_t nv = 1 + ((l + 255) >> 8);
      if (nv < 2) nv = 2;
      if (nv > NVMAX) nv = NVMAX;
      const int base = POFF[nv];
      for (int32_t j = 0; j < nv; j++) {
        const int32_t v = PU[base + j];
        const int32_t v2 = PU2[base + j];
        splat(cxs + ((hx * v) >> 12) + ((bx * v2) >> 12), cys + ((hy * v) >> 12) + ((by * v2) >> 12), (e * PV[base + j]) >> 12);
      }
    }
  }
}

// one in-place pass of [1 2 1] / 4 across and down over the three bytes of each word at once
static void blurPacked() {
  for (int y = 0; y < SH; y++) {
    const int o = y * SW;
    uint32_t prev = P[o];
    for (int x = 0; x < SW - 1; x++) {
      const uint32_t cur = P[o + x];
      P[o + x] = ((prev + 2u * cur + P[o + x + 1]) >> 2) & M8;
      prev = cur;
    }
    const uint32_t cur = P[o + SW - 1];
    P[o + SW - 1] = ((prev + 3u * cur) >> 2) & M8;
  }
  for (int x = 0; x < SW; x++) row[x] = P[x];
  for (int y = 0; y < SH; y++) {
    const int o = y * SW;
    const int on = y < SH - 1 ? o + SW : o;
    for (int x = 0; x < SW; x++) {
      const uint32_t cur = P[o + x];
      P[o + x] = ((row[x] + 2u * cur + P[on + x]) >> 2) & M8;
      row[x] = cur;
    }
  }
}

void draw() {
  // a 64x128 frame on the 128x64 panel is rotated, and setFrame clears it
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready()) {
    PFCanvas::present();
    return;
  }
  for (int i = 0; i < SN; i++) R[i] = G[i] = B[i] = 0;
  const int32_t fold = lerp3(k1s, 1200, 2600, 5200);
  const int32_t bend = lerp3(k1s, 500, 1000, 1600);
  const int32_t bulge = lerp3(k1s, 3 << 8, 9 << 8, 20 << 8);
  const int32_t twist = lerp3(k3s, 500, 2900, 9000);
  const int32_t turnIn = lerp3(k3s, 400, 1400, 3300);
  const int32_t width = lerp3(k3s, 20 << 8, 11 << 8, 7 << 8);
  const int32_t light = lerp3(k4s, 3400, 4096, 6400);
  const int32_t reach = lerp3(k4s, 1300, 4096, 4096);
  const int32_t invReach = 16777216 / reach;
  for (int f = 0; f < NF; f++) {
    const Form& o = fm[f];
    const int32_t energy = (((((EBASE * o.vis) >> 12) * o.life) >> 12) * light) >> 12;
    if (energy <= 0) continue;
    throwStrip(o, energy, fold, bend, bulge, twist, turnIn, width, invReach);
    if (bx0 > bx1 || by0 > by1) continue;
    const uint32_t p = (((wheel >> 16) + (uint32_t)o.goff) & 65535u) * 6u;
    const int g0 = (int)((p >> 16) % 6u);
    const int g1 = (g0 + 1) % 6;
    const int32_t fr = (int32_t)(p & 65535u);
    const int32_t t = fr > 45875 ? ((fr - 45875) * 256) / 19661 : 0;
    const int32_t cr = GR[g0] + (((GR[g1] - GR[g0]) * t) >> 8);
    const int32_t cg = GG[g0] + (((GG[g1] - GG[g0]) * t) >> 8);
    const int32_t cb = GB[g0] + (((GB[g1] - GB[g0]) * t) >> 8);
    for (int y = by0; y <= by1; y++) {
      const int o2 = y * SW;
      for (int x = bx0; x <= bx1; x++) {
        const int c = o2 + x;
        const int32_t v = fb[c];
        if (v) {
          fb[c] = 0;
          R[c] += (v * cr) >> 8;
          G[c] += (v * cg) >> 8;
          B[c] += (v * cb) >> 8;
        }
      }
    }
  }
  // the light curve, a cell at a time, into three bytes of a word
  for (int c = 0; c < SN; c++) {
    int32_t r = R[c];
    int32_t g = G[c];
    int32_t b = B[c];
    if (r > 8191) r = 8191;
    if (g > 8191) g = 8191;
    if (b > 8191) b = 8191;
    const int32_t m = r > g ? (r > b ? r : b) : g > b ? g : b;
    const int32_t wh = WHT[m >> 1];
    int32_t ro = TONE[r] + wh;
    int32_t go = TONE[g] + wh;
    int32_t bo = TONE[b] + wh;
    if (ro > 255) ro = 255;
    if (go > 255) go = 255;
    if (bo > 255) bo = 255;
    P[c] = ((uint32_t)ro << 22) | ((uint32_t)go << 11) | (uint32_t)bo;
  }
  // the lamp's size: whole passes, then quarters of one more
  const int32_t lv = lerp3(k4s, 0, 0, 512);
  for (int k = 0; k < (lv >> 7); k++) blurPacked();
  const uint32_t part = (uint32_t)((lv >> 5) & 3);
  if (part) {
    for (int c = 0; c < SN; c++) Q[c] = P[c];
    blurPacked();
    for (int c = 0; c < SN; c++) P[c] = (((4u - part) * Q[c] + part * P[c]) >> 2) & M8;
  }
  // up to the panel: each LED a quarter of the way between two cells, down and across
  for (int y = 0; y < H; y++) {
    const int j = y >> 1;
    const int ja = j * SW;
    const int jb = (y & 1) ? (j < SH - 1 ? j + 1 : j) * SW : (j > 0 ? j - 1 : j) * SW;
    for (int i = 0; i < SW; i++) row[i] = ((3u * P[ja + i] + P[jb + i]) >> 2) & M8;
    uint32_t a = row[0];
    uint32_t c = a;
    for (int i = 0; i < SW; i++) {
      const uint32_t d = i < SW - 1 ? row[i + 1] : c;
      const uint32_t v0 = ((3u * c + a) >> 2) & M8;
      const uint32_t v1 = ((3u * c + d) >> 2) & M8;
      a = c;
      c = d;
      PFCanvas::setPixel(2 * i, y, (uint8_t)(v0 >> 22), (uint8_t)((v0 >> 11) & 255u), (uint8_t)(v0 & 255u));
      PFCanvas::setPixel(2 * i + 1, y, (uint8_t)(v1 >> 22), (uint8_t)((v1 >> 11) & 255u), (uint8_t)(v1 & 255u));
    }
  }
  PFCanvas::present();
}

}  // namespace Lumia
