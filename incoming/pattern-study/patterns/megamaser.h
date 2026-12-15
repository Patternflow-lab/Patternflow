// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Megamaser
// Author:  patternflow-lab
// Lineage: original, pattern round 467; the water masers of NGC 4258 as the VLBA maps them, the high-velocity spots on the disk's midline that trace a Keplerian fall of speed with radius and the systemic spots in front of the black hole that drift across it (Miyoshi and others, 1995; Herrnstein and others, 1999), the warp that bends the disk into a shallow bowl and an S on the sky, and the velocity-coherent path that sets a maser's gain, all from memory
// Twin:    incoming/pattern-study/patterns/megamaser.js (the JavaScript is the source of truth)
//
// The device's copy of Megamaser, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step turns each cloud once round its orbit and moves a quarter of
// the clouds' luck. A frame puts each cloud on the panel through its ring's
// turn and lean, a dozen multiplications and four table lookups, reads its
// gain from the tables of path length and e^x, and lays it on the LEDs as a
// box two LEDs wide; the bright ones also lay a bloom of 9 x 9 LEDs. A box
// wholly inside the panel skips the edge tests, and each row remembers the
// first and last LED its light reached, so the pass through the tone table
// and the ramp visits only those. The clouds (30 KB) and the light on the
// LEDs (64 KB) are allocated once in setup(); the first update runs ten
// seconds of orbits. No libm call runs, and nothing is allocated after
// setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Megamaser {
const char* NAME = "Megamaser";
const char* const KNOB_LABELS[4] = {"Warp", "Tilt", "Thickness", "X-rays"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int32_t TICK = 16667;    // microseconds a step, 60 steps a second
constexpr int32_t PRE = 600;       // steps run before the first frame, 10 s
constexpr int32_t CX8 = 32 * 256;  // the black hole on the panel, in 256ths of an LED
constexpr int32_t CY8 = 64 * 256;
constexpr int NC = 1280;           // clouds
constexpr int32_t RIN = 1638;      // the disk's inner edge, 0.4 of its outer, Q12
constexpr int32_t SCL = 14848;     // the outer edge's radius on the panel, 58 LEDs in 256ths

float warpK = 0.0f, tiltK = 2.0f, thickK = 0.0f, xrayK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int32_t VEL[257];
static int32_t EXQ[1024];
static int16_t COH[1025], COHS[1025];
static int16_t EDGE[512];
static int16_t SEED[64];
static uint8_t TONE[4096];
static uint8_t RR[256], RG[256], RB[256], FL[256];
static uint8_t KW[64 * 9];
static uint8_t BLOOM[81];

// the state
static int32_t* CR = nullptr;
static int32_t* CP = nullptr;
static int32_t* CW = nullptr;
static int32_t* CZ = nullptr;
static int32_t* CLK = nullptr;
static int32_t* CTG = nullptr;
static int32_t* LL = nullptr;
static int32_t* LT = nullptr;
static int32_t ZONE[257];
static int16_t XLO[H], XHI[H];  // the LEDs each row's light reached this frame
// each ring of the disk this frame, by r in sixteenths of the Q12 radius
static int16_t RSI[257], RCI[257], RCP[257], RSP[257], RVS[257], REZ[257];
static int32_t zrV = -1;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t nV = 0;
// the radio core behind the black hole: how much it has flared, the flare it is heading for, the steps until the next
static int32_t cfV = 0, cftV = 0, cfwV = 0;
static uint32_t seed = 1;
static int32_t tacc = 0;
static bool inited = false;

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
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }
// division rounding down, as Math.floor of the JavaScript's quotient
static inline int64_t fdiv(int64_t a, int64_t b) {
  int64_t q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
  return q;
}

// the floor of a square root, exact
static int64_t isqrt64(int64_t n) {
  if (n <= 0) return 0;
  const uint64_t u = (uint64_t)n;
  uint64_t x = (uint64_t)1 << ((64 - __builtin_clzll(u) + 1) >> 1);
  for (;;) {
    const uint64_t y = (x + u / x) >> 1;
    if (y >= x) return (int64_t)x;
    x = y;
  }
}

static bool ready() { return CR && CP && CW && CZ && CLK && CTG && LL && LT; }

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  // orbital speed against the inner edge's
  for (int i = 0; i <= 256; i++) VEL[i] = (int32_t)isqrt64(((int64_t)RIN * 16777216) / imax(RIN, i * 16 + 8));
  // e^(k / 128) in Q16
  {
    int64_t e = 65536;
    for (int k = 0; k < 1024; k++) {
      EXQ[k] = (int32_t)e;
      e = (e * 66050) / 65536;
    }
  }
  for (int q = 0; q <= 1024; q++) {
    COH[q] = (int16_t)(((int64_t)4096 * 10816) / (10816 + q * q));
    COHS[q] = (int16_t)(((int64_t)4096 * 4900) / (4900 + q * q));
  }
  for (int d = 0; d < 512; d++) {
    const int32_t t = (int32_t)(((int64_t)4096 * 4900) / (4900 + d * d));
    EDGE[d] = (int16_t)((t * t) >> 12);
  }
  for (int j = 0; j < 64; j++) {
    const int32_t t = (4096 * 64) / (64 + j * j);
    SEED[j] = (int16_t)((t * t) >> 12);
  }
  for (int i = 0; i < 4096; i++) TONE[i] = (uint8_t)((240 * isqrt64(((int64_t)65536 * i) / (i + 110))) / 256);
  {
    static const int16_t st[7][4] = {
        {0, 40, 70, 255}, {50, 50, 150, 255}, {100, 130, 220, 245}, {128, 235, 240, 205},
        {156, 255, 210, 120}, {205, 255, 120, 50}, {255, 255, 40, 35},
    };
    for (int k = 0; k < 6; k++) {
      const int a = st[k][0];
      const int b = st[k + 1][0];
      for (int i = a; i <= b; i++) {
        RR[i] = (uint8_t)(st[k][1] + fdiv((int64_t)(st[k + 1][1] - st[k][1]) * (i - a), b - a));
        RG[i] = (uint8_t)(st[k][2] + fdiv((int64_t)(st[k + 1][2] - st[k][2]) * (i - a), b - a));
        RB[i] = (uint8_t)(st[k][3] + fdiv((int64_t)(st[k + 1][3] - st[k][3]) * (i - a), b - a));
      }
    }
  }
  for (int c = 0; c < 256; c++) {
    const int m = imax(RR[c], imax(RG[c], RB[c]));
    FL[c] = (uint8_t)((5120 + m - 1) / m);
  }
  for (int fy = 0; fy < 8; fy++)
    for (int fx = 0; fx < 8; fx++)
      for (int j = 0; j < 3; j++)
        for (int i = 0; i < 3; i++) {
          const int ox = imax(0, imin(fx + 16, i * 8 + 8) - imax(fx, i * 8));
          const int oy = imax(0, imin(fy + 16, j * 8 + 8) - imax(fy, j * 8));
          KW[(fy * 8 + fx) * 9 + j * 3 + i] = (uint8_t)((ox * oy * 9) >> 4);
        }
  for (int j = 0; j < 9; j++)
    for (int i = 0; i < 9; i++) {
      const int d2 = (i - 4) * (i - 4) + (j - 4) * (j - 4);
      const int32_t t = (4096 * 64) / (64 + d2 * 16);
      BLOOM[j * 9 + i] = (uint8_t)(d2 == 0 ? 0 : ((t * t) >> 12) / 120);
    }
  if (!CR) {
    CR = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    CP = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    CW = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    CZ = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    CLK = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    CTG = (int32_t*)PFMem::alloc(NC * sizeof(int32_t));
    LL = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
    LT = (int32_t*)PFMem::alloc(NPIX * sizeof(int32_t));
  }
  if (!ready()) return;
  for (int i = 0; i < NC; i++) {
    CR[i] = 0;
    CP[i] = 0;
    CW[i] = 0;
    CZ[i] = 0;
    CLK[i] = 0;
    CTG[i] = 0;
  }
  for (int p = 0; p < NPIX; p++) {
    LL[p] = 0;  // and draw() clears it behind itself from then on
    LT[p] = 0;
  }
  for (int k = 0; k <= 256; k++) ZONE[k] = 0;
  for (int y = 0; y < H; y++) {
    XLO[y] = W;
    XHI[y] = -1;
  }
  zrV = -1;
  k1V = 0;
  k2V = 8192;
  k3V = 0;
  k4V = 245;
  nV = 0;
  cfV = 0;
  cftV = 0;
  cfwV = 0;
  seed = 1;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(warpK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(tiltK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(thickK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(xrayK * 4096.0f)));
}

static void step() {
  // once in 40 to 100 s the core flares: it rises in half a second and fades over four
  cfwV--;
  if (cfwV <= 0) {
    cftV = 16384 + rndInt(16384);
    cfwV = 2400 + rndInt(3600);
  }
  cfV += (cftV - cfV) >> 5;
  cftV -= cftV >> 8;
  for (int i = 0; i < NC; i++) CP[i] = (CP[i] + CW[i]) & 16777215;
  // each cloud's luck follows its target in half a second; the target sinks back to the quiet level over four
  // seconds, and now and then a flare kicks it up. A quarter of the clouds a step
  for (int i = nV & 3; i < NC; i += 4) {
    int32_t t = CTG[i];
    t -= (t - 1434) >> 6;
    if (rndInt(200) == 0) t += 6144;
    CTG[i] = t;
    CLK[i] += ((t - CLK[i]) >> 3) + rndInt(33) - 16;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &warpK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &tiltK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &thickK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &xrayK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    for (int i = 0; i < NC; i++) {
      const int32_t r = RIN + rndInt(4096 - RIN);
      CR[i] = r;
      CP[i] = (int32_t)((nextR() >> 8) & 16777215u);
      const int32_t v = VEL[r >> 4];
      // Kepler: a turn in 40 s at the inner edge, (RIN / r)^1.5 of that farther out
      CW[i] = (6990 * ((((v * v) >> 12) * v) >> 12)) >> 12;
      CZ[i] = rndInt(8193) - 4096;
      CLK[i] = 1434;
      CTG[i] = 1434;
    }
    cfwV = 900 + rndInt(1800);
    for (int32_t k = 0; k < PRE; k++) {
      step();
      nV = (nV + 1) % 262144;
    }
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
    nV = (nV + 1) % 262144;
  }
}

static inline void splat(int32_t X8, int32_t Y8, int32_t l, int32_t c) {
  const int32_t cx = (X8 >> 8) - 1;
  const int32_t cy = (Y8 >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const uint8_t* kw = KW + (((Y8 >> 5) & 7) * 8 + ((X8 >> 5) & 7)) * 9;
  if (cx >= 0 && cx + 2 < W && cy >= 0 && cy + 2 < H) {
    // inside the panel: no edges to test
    int32_t* pl = LL + cy * W + cx;
    int32_t* pt = LT + cy * W + cx;
    for (int jy = 0; jy < 3; jy++, pl += W, pt += W, kw += 3) {
      const int32_t y = cy + jy;
      if (cx < XLO[y]) XLO[y] = (int16_t)cx;
      if (cx + 2 > XHI[y]) XHI[y] = (int16_t)(cx + 2);
      for (int jx = 0; jx < 3; jx++) {
        const int32_t e = (l * kw[jx]) >> 8;
        pl[jx] += e;
        pt[jx] += e * c;
      }
    }
    return;
  }
  for (int jy = 0; jy < 3; jy++) {
    const int32_t y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (int jx = 0; jx < 3; jx++) {
      const int32_t x = cx + jx;
      if (x < 0 || x >= W) continue;
      const int32_t e = (l * kw[jy * 3 + jx]) >> 8;
      if (e == 0) continue;
      LL[y * W + x] += e;
      LT[y * W + x] += e * c;
      if (x < XLO[y]) XLO[y] = (int16_t)x;
      if (x > XHI[y]) XHI[y] = (int16_t)x;
    }
  }
}

static inline void bloom(int32_t X8, int32_t Y8, int32_t l, int32_t c) {
  const int32_t cx = (X8 >> 8) - 4;
  const int32_t cy = (Y8 >> 8) - 4;
  for (int j = 0; j < 9; j++) {
    const int32_t y = cy + j;
    if (y < 0 || y >= H) continue;
    for (int i = 0; i < 9; i++) {
      const int32_t x = cx + i;
      if (x < 0 || x >= W) continue;
      const int32_t e = (l * BLOOM[j * 9 + i]) >> 8;
      if (e == 0) continue;
      LL[y * W + x] += e;
      LT[y * W + x] += e * c;
      if (x < XLO[y]) XLO[y] = (int16_t)x;
      if (x > XHI[y]) XHI[y] = (int16_t)x;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // the warp: 0 to 4096 of the full bend
  const int32_t wq = (k1V + 4096) >> 1;
  const int32_t psl = (wq * 1304) >> 12;  // the turn on the sky per unit of radius, 4096ths of a turn
  const int32_t isl = (wq * 600) >> 12;   // the lean per unit of radius
  const int32_t ti = ((k2V - 8192) * 182) >> 13;  // our line of sight, up to 16 degrees either way
  // the disk's half thickness, Q12 of the outer radius, and how far from edge-on a ring may lean and still mase
  const int32_t hz = 64 + (k3V < 0 ? (k3V * 52) >> 12 : (k3V * 384) >> 12);
  const int32_t rec = 4194304 / hz;
  // the X-rays from the middle: the molecules survive, and the water glows and mases, only outside a radius that
  // moves out the harder they shine. Inside it the light dies off within 0.04 of the radius
  const int32_t rz = 2253 + (k4V < 0 ? (k4V * 1229) >> 12 : (k4V * 1740) >> 12);
  if (rz != zrV) {
    zrV = rz;
    for (int k = 0; k <= 256; k++) {
      const int64_t d = k * 16 + 8 - rz;
      const int32_t t = d < 0 ? (int32_t)(((int64_t)4096 * 26896) / (26896 + d * d)) : 4096;
      ZONE[k] = (t * t) >> 12;
    }
  }
  // the rings: each turned on the sky by ps and leaning to us by inc
  for (int k = 0; k <= 256; k++) {
    const int32_t r = k * 16 + 8;
    const int32_t ps = (psl * (r - 2867)) >> 12;
    const int32_t inc = 1024 + ti + ((isl * (r - 2458)) >> 12);
    const int32_t si = SIN[inc & 4095];
    RSI[k] = (int16_t)si;
    RCI[k] = (int16_t)COS(inc);
    RCP[k] = (int16_t)COS(ps & 4095);
    RSP[k] = (int16_t)SIN[ps & 4095];
    RVS[k] = (int16_t)((VEL[k] * si) >> 14);
    // the path at one speed runs long only through a ring near edge-on
    int32_t di = inc - 1024;
    if (di < 0) di = -di;
    di = (di * rec) >> 16;
    REZ[k] = (int16_t)((EDGE[di > 511 ? 511 : di] * ZONE[k]) >> 12);
  }
  for (int i = 0; i < NC; i++) {
    const int32_t r = CR[i];
    const int32_t k = r >> 4;
    const int32_t a = CP[i] >> 12;
    const int32_t ca = COS(a);
    const int32_t sa = SIN[a];
    const int32_t si = RSI[k];
    const int32_t ci = RCI[k];
    const int32_t rl = (r * SCL) >> 12;
    const int32_t A8 = (rl * ca) >> 14;
    const int32_t B8 = (rl * sa) >> 14;
    const int32_t Z8 = (((CZ[i] * hz) >> 12) * SCL) >> 12;
    const int32_t X8 = ((B8 * ci) >> 14) - ((Z8 * si) >> 14);
    const int32_t cp = RCP[k];
    const int32_t sp = RSP[k];
    const int32_t Xs = ((X8 * cp) >> 14) - ((A8 * sp) >> 14);
    const int32_t Ys = ((X8 * sp) >> 14) + ((A8 * cp) >> 14);
    // its speed toward us: the near half of the orbit at the top comes toward us
    const int32_t vl = (RVS[k] * ca) >> 14;
    int32_t c = 128 - ((vl * 127) >> 12);
    c = c < 0 ? 0 : c > 255 ? 255 : c;
    // the path at one speed: long on the midline, and in front of the middle where the bowl turns along our sight
    int32_t cm = COH[(sa < 0 ? -sa : sa) >> 4];
    int32_t sd = 0;
    if (sa > 0) {
      const int32_t cs = COHS[(ca < 0 ? -ca : ca) >> 4];
      if (cs > cm) cm = cs;
      const int32_t j = ((Xs < 0 ? -Xs : Xs) >> 7) + ((Ys < 0 ? -Ys : Ys) >> 7);
      sd = SEED[j > 63 ? 63 : j];
    }
    const int32_t len = (REZ[k] * cm) >> 12;
    int32_t tq = (len * CLK[i]) >> 13;  // optical depth, Q8, 8 at the most on a path of one
    tq >>= 1;
    if (tq > 1023) tq = 1023;
    const int64_t amp = ((int64_t)(EXQ[tq] - 65536) * (4096 + (((20480 + cfV) * sd) >> 12))) / 4096;
    const int32_t lm = (int32_t)((32000 * amp) / (amp + 10485760));
    const int32_t px = CX8 + Xs;
    const int32_t py = CY8 - Ys;
    splat(px, py, ((96 * ZONE[k]) >> 12) + lm, c);
    // a bright maser blooms over the LEDs round it
    if (lm > 1500) bloom(px, py, lm, c);
  }
  // the radio core, faint
  splat(CX8, CY8, 160 + (cfV >> 6), 128);
  // only the LEDs each row's light reached, cleared behind for the next frame
  for (int y = 0; y < H; y++) {
    const int32_t x1 = XHI[y];
    if (x1 < 0) continue;
    const int32_t x0 = XLO[y];
    XLO[y] = W;
    XHI[y] = -1;
    int32_t* pl = LL + y * W;
    int32_t* pt = LT + y * W;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t v = pl[x];
      const int32_t tt = pt[x];
      pl[x] = 0;
      pt[x] = 0;
      if (v <= 0) continue;
      const int32_t t0 = TONE[v >= 16380 ? 4095 : v >> 2];
      if (t0 < 8) continue;
      const int32_t q = tt / v;
      const int32_t c = q < 255 ? q : 255;
      const int32_t fl = FL[c];
      if (t0 < (fl >> 1)) continue;
      const int32_t t = t0 < fl ? fl : t0;
      PFCanvas::setPixel(x, y, (RR[c] * t) >> 8, (RG[c] * t) >> 8, (RB[c] * t) >> 8);
    }
  }
  PFCanvas::present();
}
}  // namespace Megamaser
