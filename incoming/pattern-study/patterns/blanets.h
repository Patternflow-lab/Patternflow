// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Blanets
// Author:  patternflow-lab
// Lineage: original, pattern round 450; blanets, the planets Keiichi Wada, Yusuke Tsukamoto and Eiichiro Kokubo proposed in 2019 could grow in the dusty disks round supermassive black holes
// Twin:    incoming/pattern-study/patterns/blanets.js (the JavaScript is the source of truth)
//
// The device's copy of Blanets, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step moves 1600 grains of dust round the hole at the Kepler rate
// of their radius (one table read), lets each live planet within reach of a
// grain draw it along the orbit, swallow it or push it out of the lane, and
// eats the grains that cross the inner edge. A frame adds each grain twice
// into three 16-bit light buffers, once where it is and once lensed round
// the shadow, each time shared by the four LEDs round it (a sine, a cosine,
// a Doppler table read and four adds a channel). Planets, tearing flashes
// and jet knots are round glows read from tables over their own boxes; the
// photon ring is read from a table on the 22 rows round the hole, and the
// steady jet beam on the rows it reaches. Each LED then goes through one
// 4096-step tone table. The grains (29 KB) and the light (48 KB) are
// allocated once in setup(), which also builds every table. No libm call
// runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Blanets {
const char* NAME = "Blanets";
const char* const KNOB_LABELS[4] = {"Clump", "Tilt", "Hunger", "Spin"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int N = 1600;   // grains of dust
constexpr int NP = 7;     // planets at once, at most
constexpr int NK = 48;    // jet knots in flight
constexpr int NF = 3;     // tearing flashes
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 1800;       // steps run before the first frame: 60 s
constexpr int32_t PH = 1048576;  // a phase turn
constexpr int32_t CX = 32 << 8;  // the hole, in 256ths of an LED
constexpr int32_t CY = 64 << 8;
constexpr int32_t ROUT = 46 << 10;  // the disk's outer edge, radius in 1024ths of an LED
constexpr int32_t RSH = 1178;       // the shadow's radius in 256ths of an LED
constexpr int32_t RSH2 = RSH * RSH;
constexpr int32_t RRING = 1357;  // the photon ring

static int16_t SIN[1024];
static int32_t OM[256];
static int16_t BETA[64];
static int16_t BEAM[320];
static int16_t COLR[64], COLG[64], COLB[64], RADW[64];
static int16_t PSPR[1600];
static int16_t PGLO[1600];
static int16_t KSPR[257];
static int16_t RINGP[160];
static uint8_t TONE[4096];
static int32_t MIGT[81];
static int16_t HILL[256];
static int16_t PULLT[64];

static int32_t* pr = nullptr;   // radius, 1024ths of an LED
static int32_t* pp = nullptr;   // phase
static uint8_t* ps = nullptr;   // 0 dust, 1 streamer, 2+j held by planet j
static int16_t* pw = nullptr;   // its own brightness
static int16_t* pd = nullptr;   // how fast it drifts in a step
static uint16_t* LR = nullptr;  // one frame's light
static uint16_t* LG = nullptr;
static uint16_t* LB = nullptr;

static uint32_t seed = 1;
static int32_t lon[NP], lr[NP], lp[NP], lm[NP], la[NP];
static int32_t ks[NK], kv[NK], kb[NK], kd[NK], kw[NK];
static int32_t fr[NF], fp[NF], fb[NF], fa[NF];
static int32_t feed = 0, emit = 0, fwait = 0, prec = 0, stepn = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t rinV = 6144;
static int32_t tacc = 0;
static bool inited = false;
static int32_t hrA[NP], prA[NP], puA[NP];
static uint8_t ZONE[256];       // which planets' lanes reach each quarter LED of radius
static int16_t RINGI[24 * 22];  // the photon ring's table index round the hole, -1 outside it

float clumpK = 0.0f, tiltK = 2.0f, hungerK = 0.0f, spinK = 0.06f;  // where the Lab opens them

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
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t sinP(int32_t p) { return SIN[(p >> 10) & 1023]; }
static inline int32_t cosP(int32_t p) { return SIN[((p >> 10) + 256) & 1023]; }

static int32_t isqrt(int32_t n) {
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

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 256; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 256;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int16_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 256; j++) SIN[256 + j] = SIN[256 - j];
    for (int j = 1; j < 512; j++) SIN[512 + j] = (int16_t)(-SIN[j]);
  }
  // Kepler: phase a step by radius in quarter LEDs; 28 s a turn at 40 LEDs
  for (int32_t k = 0; k < 256; k++) {
    const int32_t r8 = k * 64 + 32;
    OM[k] = imin(90000, 1290000000 / (r8 * isqrt(r8)));
  }
  for (int32_t k = 0; k < 64; k++) BETA[k] = (int16_t)imin(150, (150 * isqrt(6 * 65536)) / isqrt(imax(1, k) * 65536));
  for (int32_t q = 0; q < 320; q++) {
    const int32_t g = q + 96;
    const int32_t g3 = (((g * g) >> 8) * g) >> 8;
    BEAM[q] = (int16_t)imax(52, imin(640, g3));
  }
  {
    static const int16_t stops[7][4] = {
        {0, 235, 240, 255}, {7, 255, 236, 200}, {12, 255, 196, 110}, {19, 255, 140, 52},
        {28, 255, 84, 40},  {38, 240, 46, 66},  {63, 220, 36, 80},
    };
    for (int32_t k = 0; k < 64; k++) {
      int s = 0;
      while (stops[s + 1][0] < k) s++;
      const int16_t* a = stops[s];
      const int16_t* b = stops[s + 1];
      const int32_t t = ((k - a[0]) * 256) / (b[0] - a[0]);
      COLR[k] = (int16_t)(a[1] + (((b[1] - a[1]) * t) >> 8));
      COLG[k] = (int16_t)(a[2] + (((b[2] - a[2]) * t) >> 8));
      COLB[k] = (int16_t)(a[3] + (((b[3] - a[3]) * t) >> 8));
      // dimmer outwards, and from 26 LEDs out fading to nothing 44 LEDs out
      RADW[k] = (int16_t)((imax(150, 256 - (k * 110) / 44) * (k < 26 ? 256 : (imax(0, 44 - k) * imax(0, 44 - k) * 256) / 324)) >> 8);
    }
  }
  // a planet's light: a flat core an LED across falling to nothing 1.6 LEDs out, and a soft glow 5 LEDs out
  for (int32_t d = 0; d < 1600; d++) {
    PSPR[d] = (int16_t)(d < 64 ? 1024 : d < 160 ? 1024 - ((d - 64) * 1024) / 96 : 0);
    const int32_t q = 1600 - d;
    PGLO[d] = (int16_t)((((q * q) >> 10) * q) >> 12);
  }
  for (int32_t q = 0; q <= 256; q++) {
    const int32_t u = 256 - q;
    KSPR[q] = (int16_t)((u * u) >> 8);
  }
  for (int32_t i = 0; i < 160; i++) {
    const int32_t d = i - 22;
    const int32_t a = iabs(d);
    int32_t v = 0;
    if (a < 24) v = 256 - (a * a * 256) / 576;
    if (i > 22) v = imax(v, (140 * 32) / (i + 10) - 30);
    RINGP[i] = (int16_t)imax(0, v);
  }
  for (int32_t y = 0; y < 22; y++) {
    for (int32_t x = 0; x < 24; x++) {
      const int32_t dx = (x + 20) * 256 + 128 - CX;
      const int32_t dy = (y + 53) * 256 + 128 - CY;
      const int32_t i = (isqrt(dx * dx + dy * dy) >> 3) - (RSH >> 3);
      RINGI[y * 24 + x] = (int16_t)(i < 0 || i >= 160 ? -1 : i);
    }
  }
  for (int64_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)((i * 255 * 4696) / (4096 * (i + 600)));
  {
    int64_t m = 124 * 256;
    for (int x = 0; x <= 80; x++) {
      MIGT[x] = (int32_t)(m >> 8);
      m = (m * 68438) / 65536;
    }
  }
  for (int32_t m = 0; m < 256; m++) {
    int32_t c = 0;
    while ((c + 1) * (c + 1) * (c + 1) <= m * 4096) c++;
    HILL[m] = (int16_t)(600 + (c * 220) / 16);
  }
  for (int32_t k = 0; k < 64; k++) PULLT[k] = (int16_t)(14000 / imax(4, k));
  if (!pr) {
    pr = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    pp = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    ps = (uint8_t*)PFMem::alloc(N);
    pw = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    pd = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    LR = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    LG = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    LB = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
  }
}

static int32_t rinOf() { return 7680 - ((k4V * 2560) >> 12); }

static void respawn(int i) {
  pr[i] = ROUT - rndInt(5120);
  pp[i] = rndInt(1024) << 10;
  pw[i] = (int16_t)(140 + rndInt(116));
  pd[i] = (int16_t)(6 + rndInt(6));
  ps[i] = 0;
}

static void initWorld() {
  seed = rnd32() | 1u;
  const int32_t rin = rinOf();
  for (int i = 0; i < N; i++) {
    respawn(i);
    pr[i] = rin + rndInt(ROUT - rin);
  }
  fwait = 30 + rndInt(60);
  prec = rndInt(1024) << 10;
}

static int32_t clumpMax() {
  if (k1V < -3600) return 0;
  return imin(NP, 1 + (((k1V + 4096) * 7) >> 13));
}
static inline int32_t massMax() { return 220 - (((k1V + 4096) * 150) >> 13); }
static inline int32_t waitOf() { return 360 - (((k1V + 4096) * 315) >> 13); }

// a new planet where a grain of dust is, away from the others
static void bear() {
  int slot = -1;
  int32_t count = 0;
  for (int j = 0; j < NP; j++) {
    if (lon[j])
      count++;
    else if (slot < 0)
      slot = j;
  }
  if (slot < 0 || count >= clumpMax()) return;
  for (int tries = 0; tries < 8; tries++) {
    const int32_t i = rndInt(N);
    if (ps[i] != 0) continue;
    const int32_t r = pr[i];
    if (r < rinV + 8192 || r > (40 << 10)) continue;
    bool clear = true;
    for (int j = 0; j < NP; j++) {
      if (!lon[j]) continue;
      const int32_t dr = iabs((lr[j] >> 6) - r);
      if (dr < HILL[imin(255, lm[j])] * 4) clear = false;
    }
    if (!clear) continue;
    lon[slot] = 1;
    lr[slot] = r << 6;
    lp[slot] = pp[i];
    lm[slot] = 1;
    la[slot] = 0;
    ps[i] = (uint8_t)(2 + slot);
    return;
  }
}

// a planet past the inner edge is torn into a streamer along its orbit
static void tear(int j) {
  const int32_t r = lr[j] >> 6;
  const int32_t p = lp[j];
  for (int i = 0; i < N; i++) {
    if (ps[i] != 2 + j) continue;
    ps[i] = 1;
    pr[i] = r - 1536 + rndInt(3072);
    pp[i] = (p - 8192 + (rndInt(1024) << 4)) & (PH - 1);
    pd[i] = (int16_t)(40 + rndInt(40));
  }
  int f = 0;
  for (int k = 1; k < NF; k++)
    if (fb[k] < fb[f]) f = k;
  fr[f] = r;
  fp[f] = p;
  fb[f] = 1000;
  fa[f] = 0;
  feed += 24;
  lon[j] = 0;
}

static void step() {
  const int32_t rin = rinV = rinOf();
  const int32_t mig = MIGT[((k3V + 4096) * 80) >> 13];
  const int32_t mmax = massMax();
  // planets: round at their own Kepler rate, drift in, tear at the inner edge
  for (int j = 0; j < NP; j++) {
    if (!lon[j]) continue;
    const int32_t r = lr[j] >> 6;
    lp[j] = (lp[j] + OM[imin(255, r >> 8)]) & (PH - 1);
    lr[j] -= mig;
    la[j]++;
    if ((lr[j] >> 6) < rin + 5120) tear(j);
  }
  if (--fwait <= 0) {
    bear();
    fwait = waitOf() + rndInt(waitOf());
  }
  // the reach of each planet, its lane, and how hard it pushes
  memset(ZONE, 0, sizeof(ZONE));
  for (int j = 0; j < NP; j++) {
    hrA[j] = 0;
    prA[j] = 0;
    puA[j] = 0;
    if (!lon[j]) continue;
    hrA[j] = HILL[imin(255, lm[j])];
    prA[j] = lr[j] >> 6;
    puA[j] = 6 + (lm[j] >> 4);
    // the quarter LEDs of radius its lane reaches, and two more either side for the pushes on the way
    const int32_t b0 = imax(0, ((prA[j] - 3 * hrA[j]) >> 8) - 2);
    const int32_t b1 = imin(255, ((prA[j] + 3 * hrA[j]) >> 8) + 2);
    for (int32_t b = b0; b <= b1; b++) ZONE[b] |= (uint8_t)(1 << j);
  }
  int32_t eaten = 0;
  for (int i = 0; i < N; i++) {
    const int32_t s = ps[i];
    if (s > 1) continue;
    int32_t r = pr[i];
    int32_t p = (pp[i] + OM[imin(255, r >> 8)]) & (PH - 1);
    r -= pd[i];
    // each grain meets the planets every other step, half the grains on each, and moves twice as far
    const int32_t zone = (s == 0 && ((i ^ stepn) & 1) == 0) ? ZONE[imin(255, r >> 8)] : 0;
    if (zone) {
      for (int j = 0; j < NP; j++) {
        if (!((zone >> j) & 1)) continue;
        const int32_t dr = r - prA[j];
        const int32_t h = hrA[j];
        if (dr > 3 * h || dr < -3 * h) continue;
        const int32_t adr = iabs(dr);
        if (lm[j] < mmax && adr < (3 * h) >> 1) {
          // a growing planet draws in its lane: along the orbit, then onto it
          const int32_t dp = ((p - lp[j] + (PH >> 1)) & (PH - 1)) - (PH >> 1);
          const int32_t ad = iabs(dp);
          const int32_t arc = ad < (PH >> 3) ? ((((ad >> 4) * (prA[j] >> 6)) >> 7) * 804) >> 10 : (1 << 20);
          if (adr < h && arc < h) {
            ps[i] = (uint8_t)(2 + j);
            lm[j]++;
            r = -1;
            break;
          }
          const int32_t pull = PULLT[imin(63, r >> 10)] * 2;
          if (ad <= pull)
            p = lp[j];
          else
            p = (p + (dp > 0 ? -pull : pull)) & (PH - 1);
          if (arc < 3 * h) r -= adr < 48 ? dr : dr > 0 ? 48 : -48;
        } else
          r += dr >= 0 ? puA[j] * 2 : -puA[j] * 2;
      }
      if (r < 0) continue;
    }
    if (r < rin) {
      eaten += s == 1 ? 3 : 1;
      respawn(i);
      continue;
    }
    if (r > ROUT + 3072) r = ROUT + 3072;
    pr[i] = r;
    pp[i] = p;
  }
  // what the hole eats lights the ring and fires the jets
  feed = feed - (feed >> 5) + eaten;
  emit += feed * (24 + ((k4V * 48) >> 12));
  while (emit >= 6000) {
    emit -= 6000;
    for (int d = 0; d < 2; d++) {
      int k = 0;
      for (int q = 1; q < NK; q++)
        if (kb[q] < kb[k]) k = q;
      ks[k] = RSH;
      kv[k] = 150 + rndInt(130);
      kb[k] = 360 + imin(feed, 160) * 4;
      kd[k] = d;
      kw[k] = rndInt(1024) << 10;
    }
  }
  for (int k = 0; k < NK; k++) {
    if (kb[k] <= 0) continue;
    ks[k] += kv[k];
    kb[k] -= (kb[k] >> 6) + 1;
    if (ks[k] > (80 << 8)) kb[k] = 0;
  }
  for (int f = 0; f < NF; f++) {
    if (fb[f] <= 0) continue;
    fp[f] = (fp[f] + OM[imin(255, fr[f] >> 8)]) & (PH - 1);
    fb[f] -= (fb[f] >> 4) + 1;
    fa[f]++;
  }
  prec = (prec + 1311) & (PH - 1);
  stepn = (stepn + 1) & 1;
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(clumpK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(tiltK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(hungerK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(spinK * 4096.0f), 0, 4096);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &clumpK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tiltK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hungerK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &spinK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!pr || !pp || !ps || !pw || !pd || !LR || !LG || !LB) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
    // the first frame opens two seconds after the innermost planet tore
    int jn = -1;
    for (int j = 0; j < NP; j++)
      if (lon[j] && (jn < 0 || lr[j] < lr[jn])) jn = j;
    if (jn >= 0) tear(jn);
    for (int k = 0; k < 60; k++) step();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

// add light at (x, y) in 256ths of an LED, shared by the four LEDs round it
static void splat(int32_t x, int32_t y, int32_t cr, int32_t cg, int32_t cb) {
  const int32_t u = x - 128;
  const int32_t v = y - 128;
  const int32_t ix = u >> 8;
  const int32_t iy = v >> 8;
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  const int32_t fx = u & 255;
  const int32_t fy = v & 255;
  const int32_t w00 = ((256 - fx) * (256 - fy)) >> 8;
  const int32_t w10 = (fx * (256 - fy)) >> 8;
  const int32_t w01 = ((256 - fx) * fy) >> 8;
  const int32_t w11 = (fx * fy) >> 8;
  if (iy >= 0) {
    const int32_t o = iy * W + ix;
    if (ix >= 0) {
      LR[o] += (uint16_t)((cr * w00) >> 8);
      LG[o] += (uint16_t)((cg * w00) >> 8);
      LB[o] += (uint16_t)((cb * w00) >> 8);
    }
    if (ix + 1 < W) {
      LR[o + 1] += (uint16_t)((cr * w10) >> 8);
      LG[o + 1] += (uint16_t)((cg * w10) >> 8);
      LB[o + 1] += (uint16_t)((cb * w10) >> 8);
    }
  }
  if (iy + 1 < H) {
    const int32_t o = (iy + 1) * W + ix;
    if (ix >= 0) {
      LR[o] += (uint16_t)((cr * w01) >> 8);
      LG[o] += (uint16_t)((cg * w01) >> 8);
      LB[o] += (uint16_t)((cb * w01) >> 8);
    }
    if (ix + 1 < W) {
      LR[o + 1] += (uint16_t)((cr * w11) >> 8);
      LG[o + 1] += (uint16_t)((cg * w11) >> 8);
      LB[o + 1] += (uint16_t)((cb * w11) >> 8);
    }
  }
}

// a round glow from a profile table indexed by squared distance in 64ths of an LED squared, times sz/256: past 256 the glow is smaller
static void sprite(const int16_t* T, int32_t x, int32_t y, int32_t rad, int32_t b, int32_t cr, int32_t cg, int32_t cb, int32_t sz) {
  const int32_t x0 = imax(0, (x - rad) >> 8);
  const int32_t x1 = imin(W - 1, (x + rad) >> 8);
  const int32_t y0 = imax(0, (y - rad) >> 8);
  const int32_t y1 = imin(H - 1, (y + rad) >> 8);
  for (int32_t yy = y0; yy <= y1; yy++) {
    const int32_t dy = (yy * 256 + 128 - y) >> 5;
    for (int32_t xx = x0; xx <= x1; xx++) {
      const int32_t dx = (xx * 256 + 128 - x) >> 5;
      const int32_t d = ((dx * dx + dy * dy) * sz) >> 8;
      if (d >= 1600) continue;
      const int32_t v = (T[d] * b) >> 10;
      const int32_t o = yy * W + xx;
      LR[o] += (uint16_t)((cr * v) >> 8);
      LG[o] += (uint16_t)((cg * v) >> 8);
      LB[o] += (uint16_t)((cb * v) >> 8);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!pr || !LR || !inited) {
    PFCanvas::present();
    return;
  }
  memset(LR, 0, NPIX * sizeof(uint16_t));
  memset(LG, 0, NPIX * sizeof(uint16_t));
  memset(LB, 0, NPIX * sizeof(uint16_t));
  // the view: tipped by Tilt, face on at 0, 58 degrees at 2 and 88 at 4
  const int32_t ip = k2V < 8192 ? (k2V * 168950) / 8192 : 168950 + ((k2V - 8192) * 87381) / 8192;
  const int32_t SI = sinP(ip);
  const int32_t CI = cosP(ip);
  const int32_t lensK = 14 + ((SI * 48) >> 14);
  const int32_t lensW = 60 + ((SI * 160) >> 14);
  const int32_t rin = rinV;
  const int32_t spin = k4V;
  const int32_t hot = 256 + (spin >> 4);
  // dust and streamers, each once where it is and once lensed round the shadow
  for (int i = 0; i < N; i++) {
    const int32_t s = ps[i];
    if (s > 1) continue;
    const int32_t p = pp[i];
    int32_t r = pr[i];
    if (s == 0) {
      // each grain's orbit is a little oval, a different one for each grain
      const uint32_t h = (uint32_t)i * 0x9e3779b1u;
      const int32_t amp = (r * (int32_t)((h >> 8) & 255)) >> 11;
      r += (amp * cosP(p - (int32_t)((h >> 16) << 4))) >> 14;
    }
    const int32_t c = cosP(p);
    const int32_t sn = sinP(p);
    const int32_t rk = imin(63, r >> 10);
    if (RADW[rk] == 0) continue;
    int32_t w = (pw[i] * RADW[rk]) >> 8;
    if (rk < 12) w = (w * hot) >> 8;
    int32_t cr = COLR[rk];
    int32_t cg = COLG[rk];
    int32_t cb = COLB[rk];
    if (s == 1) {
      w = (w * 400) >> 8;
      cr = 210;
      cg = 228;
      cb = 255;
    }
    // Doppler: the side coming towards you is brighter and whiter, the side going away dimmer and redder
    const int32_t dop = (-c * SI) >> 14;
    const int32_t g = 256 + ((dop * BETA[rk]) >> 14);
    const int32_t bm = BEAM[g - 96];
    if (g > 256) {
      const int32_t t = imin(256, (g - 256) * 2);
      cr += ((200 - cr) * t) >> 8;
      cg += ((220 - cg) * t) >> 8;
      cb += ((255 - cb) * t) >> 8;
    } else {
      const int32_t t = imin(256, ((256 - g) * 3) >> 1);
      cg -= (cg * t) >> 9;
      cb -= (cb * t) >> 9;
    }
    const int32_t lw = (w * bm * 33) >> 11;
    const int32_t R = (cr * lw) >> 8;
    const int32_t G = (cg * lw) >> 8;
    const int32_t B = (cb * lw) >> 8;
    const int32_t xq = CX + ((r * c) >> 16);
    const int32_t yd = (r * sn) >> 16;
    const int32_t yq = CY - ((yd * CI) >> 14);
    bool hidden = false;
    if (sn > 0) {
      const int32_t dx = xq - CX;
      const int32_t dy = yq - CY;
      if (dx * dx + dy * dy < RSH2) hidden = true;
    }
    if (!hidden) splat(xq, yq, R, G, B);
    // lensed: the far side bent up over the shadow, the near side's underside a thinner arc below; packed close, so one LED each
    const int32_t rho = RRING + ((((r - rin) >> 2) * lensK) >> 8);
    const int32_t x2 = CX + ((rho * c) >> 14);
    const int32_t y2 = CY - ((rho * sn) >> 14);
    const int32_t k = sn > 0 ? lensW : (lensW * 110) >> 8;
    const int32_t lx = x2 >> 8;
    const int32_t ly = y2 >> 8;
    if (lx >= 0 && lx < W && ly >= 0 && ly < H) {
      const int32_t o = ly * W + lx;
      LR[o] += (uint16_t)((R * k) >> 8);
      LG[o] += (uint16_t)((G * k) >> 8);
      LB[o] += (uint16_t)((B * k) >> 8);
    }
  }
  // planets: a hard bright core in a soft glow, brighter as they gather dust
  for (int j = 0; j < NP; j++) {
    if (!lon[j]) continue;
    const int32_t r = lr[j] >> 6;
    const int32_t p = lp[j];
    const int32_t c = cosP(p);
    const int32_t sn = sinP(p);
    const int32_t xq = CX + ((r * c) >> 16);
    const int32_t yq = CY - ((((r * sn) >> 16) * CI) >> 14);
    const int32_t m = imin(255, lm[j]);
    // small and dim when born, a white core in a wide gold glow once it has swept its lane
    const int32_t b = 900 + m * 8;
    const int32_t sz = 600 - (imin(m, 220) * 330) / 220;
    bool hidden = false;
    if (sn > 0) {
      const int32_t dx = xq - CX;
      const int32_t dy = yq - CY;
      if (dx * dx + dy * dy < RSH2) hidden = true;
    }
    const int32_t halo = 400 + m * 4;
    if (!hidden) {
      sprite(PGLO, xq, yq, 1280, halo, 255, 136, 40, sz);
      sprite(PSPR, xq, yq, 512, b, 255, 248, 232, sz);
    }
    const int32_t rho = RRING + ((((r - rin) >> 2) * lensK) >> 8);
    const int32_t k = sn > 0 ? lensW : (lensW * 110) >> 8;
    sprite(PSPR, CX + ((rho * c) >> 14), CY - ((rho * sn) >> 14), 512, (b * k) >> 9, 255, 222, 160, sz + 256);
  }
  // where a planet tore, a flash that swells and fades as it goes round
  for (int f = 0; f < NF; f++) {
    if (fb[f] <= 0) continue;
    const int32_t r = fr[f];
    const int32_t p = fp[f];
    const int32_t c = cosP(p);
    const int32_t sn = sinP(p);
    const int32_t xq = CX + ((r * c) >> 16);
    const int32_t yq = CY - ((((r * sn) >> 16) * CI) >> 14);
    sprite(PGLO, xq, yq, 1280, fb[f], 150, 190, 255, 256);
    sprite(PSPR, xq, yq, 512, fb[f], 240, 246, 255, 256);
  }
  // the jets: knots flying up and down the spin axis, swinging slowly round it
  for (int k = 0; k < NK; k++) {
    if (kb[k] <= 0) continue;
    const int32_t s = ks[k];
    // a knot lights up over its first twelve LEDs, as it climbs clear of the disk
    const int32_t b = (kb[k] * imin(256, ((s - RSH) * 21) >> 8)) >> 8;
    if (b <= 0) continue;
    const int32_t sp = (s * SI) >> 14;
    if (sp < RSH) continue;
    const int32_t y = kd[k] ? CY + sp : CY - sp;
    const int32_t sw = (sinP(prec + s * 40) * (s >> 5)) >> 14;
    const int32_t x = CX + sw;
    const int32_t rad = 300 + (s >> 6);
    const int32_t rr = (rad * rad) >> 8;
    const int32_t len = (rad * 5) >> 1;
    const int32_t x0 = imax(0, (x - rad) >> 8);
    const int32_t x1 = imin(W - 1, (x + rad) >> 8);
    const int32_t y0 = imax(0, (y - len) >> 8);
    const int32_t y1 = imin(H - 1, (y + len) >> 8);
    const int32_t wt = imin(256, b >> 2);
    const int32_t cr = 110 + ((145 * wt) >> 8);
    const int32_t cg = 120 + ((135 * wt) >> 8);
    const int32_t cb = 255;
    for (int32_t yy = y0; yy <= y1; yy++) {
      const int32_t dy = ((yy * 256 + 128 - y) * 2) / 5;
      const int32_t dy2 = (dy * dy) >> 8;
      for (int32_t xx = x0; xx <= x1; xx++) {
        const int32_t dx = xx * 256 + 128 - x;
        const int32_t d2 = dy2 + ((dx * dx) >> 8);
        if (d2 >= rr) continue;
        const int32_t q = (d2 * 256) / rr;
        const int32_t vv = (KSPR[q] * b) >> 8;
        const int32_t o = yy * W + xx;
        LR[o] += (uint16_t)((cr * vv) >> 8);
        LG[o] += (uint16_t)((cg * vv) >> 8);
        LB[o] += (uint16_t)((cb * vv) >> 8);
      }
    }
  }
  // the ring of light round the shadow, flaring when the hole eats; and with spin, a steady beam up each jet
  const int32_t rb = 70 + imin(700, feed * 3);
  const int32_t beam = ((((spin * spin) >> 12) * 160) >> 12) + imin(240, feed * 2);
  const int32_t rlen = (66 * SI) >> 14;
  for (int32_t y = 0; y < H; y++) {
    const int32_t dy = y * 256 + 128 - CY;
    const int32_t ady = iabs(dy);
    const int32_t o = y * W;
    if (y >= 53 && y < 75) {
      const int32_t ro = (y - 53) * 24 - 20;
      for (int32_t x = 20; x < 44; x++) {
        const int32_t i = RINGI[ro + x];
        if (i < 0) continue;
        const int32_t vv = (RINGP[i] * rb) >> 8;
        LR[o + x] += (uint16_t)((255 * vv) >> 8);
        LG[o + x] += (uint16_t)((226 * vv) >> 8);
        LB[o + x] += (uint16_t)((196 * vv) >> 8);
      }
    }
    if (beam > 0 && ady > RSH && (ady >> 8) < rlen) {
      // fading out towards the jet's end, and in over the ten LEDs above the shadow where the disk lies
      const int32_t fall = (imin(256, ((ady - RSH) * 26) >> 8) * (256 - ((ady >> 8) * 256) / imax(1, rlen))) >> 8;
      const int32_t s = (ady * 16384) / imax(1, SI);
      const int32_t sw = (sinP(prec + s * 40) * (s >> 5)) >> 14;
      const int32_t xc = CX + sw;
      const int32_t ix = (xc - 128) >> 8;
      const int32_t fx = (xc - 128) & 255;
      const int32_t bv = (beam * fall) >> 8;
      for (int32_t d = -2; d <= 3; d++) {
        const int32_t xx = ix + d;
        if (xx < 0 || xx >= W) continue;
        const int32_t dd = d * 256 - fx;
        const int32_t a = iabs(dd);
        if (a >= 640) continue;
        const int32_t vv = (bv * imin(256, 640 - a)) >> 8;
        LR[o + xx] += (uint16_t)((150 * vv) >> 8);
        LG[o + xx] += (uint16_t)((150 * vv) >> 8);
        LB[o + xx] += (uint16_t)((255 * vv) >> 8);
      }
    }
  }
  // most of the panel is black sky, so clear it once and write only the lit LEDs
  PFCanvas::clear();
  for (int32_t y = 0; y < H; y++) {
    const int32_t o = y * W;
    for (int32_t x = 0; x < W; x++) {
      if ((LR[o + x] | LG[o + x] | LB[o + x]) == 0) continue;
      const int32_t r = imin(4095, LR[o + x]);
      const int32_t g = imin(4095, LG[o + x]);
      const int32_t b = imin(4095, LB[o + x]);
      PFCanvas::setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
  PFCanvas::present();
}
}  // namespace Blanets
