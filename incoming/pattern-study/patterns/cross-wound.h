// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cross Wound
// Author:  patternflow-lab
// Lineage: random cross winding of yarn packages, where a drum drives the package by its surface and a cam drives the traverse, so the wind ratio falls as the package grows and ribbons form wherever it passes a simple fraction; original code, pattern round 478.
// Twin:    incoming/pattern-study/patterns/cross-wound.js (the JavaScript is the source of truth)
//
// The device's copy of Cross Wound, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step, 60 a second, turns the spool by the drum's speed over the
// radius, moves the guide, and stamps the thread's disc into the surface map,
// at most three rows by thirteen cells. A frame smooths the rows' radii, then
// for each LED on the package reads its angle and its light from tables by its
// offset from the axis over the row's radius, reads the map there and its four
// neighbours, and adds a sheen read from a table. setup() builds the tables and
// allocates the map (58 KB) and the face tables (16 KB) once; the first
// update() winds 100 s of thread. No libm call runs, and nothing is allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace CrossWound {
const char* NAME = "Cross Wound";
const char* const KNOB_LABELS[4] = {"Turns", "Stroke", "Taper", "Breaker"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t TICK = 16667;       // microseconds a step, 60 steps a second
constexpr int32_t NU = 256;           // cells round the package
constexpr int32_t PY0 = 6;            // the first row of the package
constexpr int32_t NR = 116;           // rows of the package
constexpr int32_t RC8 = 9 << 8;       // the tube's radius, 256ths of an LED
constexpr int32_t RMAX8 = 27 << 8;    // the package is doffed at this radius
constexpr int32_t V8 = 192;           // the drum's surface speed, 256ths of an LED a step
constexpr int32_t RADT = 2670177;     // a radian in 2^24ths of a turn
constexpr int32_t TR2 = 282 * 282;    // the thread's half width squared, 256ths of an LED
constexpr int32_t GROW = 3;           // 256ths of an LED of radius for each cell a run reaches
constexpr int32_t MIDR = 58;          // the row the drum reads the radius at
constexpr int32_t PRE = 6000;         // steps wound before the first frame, 100 s
constexpr int32_t BFR = 254;          // the breaker's step, 65536ths of its cycle (4.3 s)
constexpr int32_t NLOT = 6;

float turnsK = 0.0f, strokeK = 2.0f, taperK = 0.0f, breakerK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t AI[1025];    // the arcsine of s in 1024ths, as 4096ths of a turn
static int16_t SPEC[257];   // the sheen along a thread, (1 - x^2)^12
static int32_t AGE[48];     // how a layer darkens with the runs laid over it, 256ths
static const int32_t PROF[4] = {256, 236, 196, 132};
constexpr int32_t DRATE = 357;  // how fast the colour runs along the thread: a step of the dye ring in 3 s
static const int32_t LOTS[NLOT][12] = {
    {240, 96, 72, 244, 180, 60, 246, 150, 110, 226, 90, 130},
    {32, 176, 160, 80, 166, 236, 128, 128, 230, 110, 214, 160},
    {140, 70, 190, 220, 70, 160, 244, 130, 60, 190, 50, 80},
    {160, 210, 60, 70, 170, 80, 40, 190, 180, 230, 220, 90},
    {236, 226, 200, 214, 186, 140, 170, 170, 170, 210, 214, 226},
    {70, 80, 200, 60, 130, 230, 60, 200, 230, 190, 220, 250},
};
static int32_t PAL[48];     // the sixteen steps of this package's lot

static uint8_t* MC = nullptr;  // the dye step (bits 0-3), the direction (bit 4), how far from the middle (bits 5-6), 128 bare
static uint8_t* MP = nullptr;  // the run that laid it, mod 64 (bits 0-5), and the pile of thread on its own track (bits 6-7)
// the package's face, by s, an LED's offset from the axis over the radius in 1024ths, from -1024 at index 0:
// the angle round from the front (65536ths of a turn), the normal's depth (Q14), the key's diffuse and the light with the ambient
static int16_t* FTH = nullptr;
static int16_t* FNZ = nullptr;
static int16_t* FDIF = nullptr;
static int16_t* FLIT = nullptr;
static int32_t AMT[NR];
static int32_t RS[NR];
static int32_t INVR[NR];
static int32_t TP[NR];  // the cone's offset
static int32_t DX[W];

static uint32_t seed = 1;
static bool inited = false;
static int32_t tacc = 0;
static int32_t phi = 0, tp = 0, half = 0, pass = 0, bph = 0, lot = 0, dye = 0, dye0 = 0;
static int32_t sp = 256, mode = 0, timer = 0, yoff = 0, yg = 64 << 8;
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;

// the light: a key from the upper left, Q14, and the half vector for the sheen
constexpr int32_t LX = -9011;
constexpr int32_t LZ = 13107;
constexpr int32_t HX = -4891;
constexpr int32_t HY = 4001;
constexpr int32_t HZ = 15116;
constexpr int32_t AMB = 4915;

static bool ready() { return MC && MP && FTH; }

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
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t sinA(int32_t a) { return SIN[(a >> 4) & 4095]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t lo = 0;
  int32_t hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const int32_t m = (lo + hi) / 2;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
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
  {
    int32_t i = 0;
    for (int32_t s = 0; s <= 1024; s++) {
      const int32_t t = s << 4;
      while (i < 1024 && SIN[i] < t) i++;
      AI[s] = (int16_t)i;
    }
  }
  for (int32_t j = 0; j <= 256; j++) {
    const int32_t b = 4096 - ((j * j) >> 4);
    int32_t r = 4096;
    for (int k = 0; k < 12; k++) r = (r * b) >> 12;
    SPEC[j] = (int16_t)((r * 255) >> 12);
  }
  {
    int32_t g = 32768;
    for (int a = 0; a < 48; a++) {
      AGE[a] = 60 + ((196 * g) >> 15);
      g = (g * 28836) >> 15;
    }
  }
  for (int x = 0; x < W; x++) DX[x] = (x << 8) + 128 - (32 << 8);
  if (!MC) {
    MC = (uint8_t*)PFMem::alloc(NR * NU);
    MP = (uint8_t*)PFMem::alloc(NR * NU);
    FTH = (int16_t*)PFMem::alloc(4 * 2049 * sizeof(int16_t));
  }
  if (!ready()) return;
  FNZ = FTH + 2049;
  FDIF = FTH + 2 * 2049;
  FLIT = FTH + 3 * 2049;
  for (int32_t k = 0; k <= 2048; k++) {
    const int32_t s = k - 1024;
    const int32_t i = AI[s < 0 ? -s : s];
    const int32_t nz = SIN[1024 - i];
    int32_t dif = ((s << 4) * LX + nz * LZ) >> 14;
    if (dif < 0) dif = 0;
    FTH[k] = (int16_t)(s < 0 ? -(i << 4) : i << 4);
    FNZ[k] = (int16_t)nz;
    FDIF[k] = (int16_t)dif;
    FLIT[k] = (int16_t)(AMB + ((dif * 200) >> 8));
  }
  inited = false;
  tacc = 0;
}

static void readKnobs() {
  k1V = imax(-4096, imin(4096, PFMath::ifloor(turnsK * 4096.0f)));
  k2V = imax(0, imin(8192, PFMath::ifloor(strokeK * 2048.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(taperK * 4096.0f)));
  k4V = imax(-4096, imin(4096, PFMath::ifloor(breakerK * 4096.0f)));
}

// steps for one run up and back
static inline int32_t tsteps() { return 196 + (((k1V + 4096) * 468) >> 13); }

static void resetMap() {
  memset(MC, 128, NR * NU);
  memset(MP, (pass + 32) & 63, NR * NU);
  for (int r = 0; r < NR; r++) AMT[r] = 0;
}

static void setLot(int32_t l) {
  lot = l;
  const int32_t* c = LOTS[l];
  for (int k = 0; k < 16; k++) {
    const int a = k >> 2;
    const int b = (a + 1) & 3;
    const int f = k & 3;
    for (int j = 0; j < 3; j++) PAL[k * 3 + j] = (c[a * 3 + j] * (4 - f) + c[b * 3 + j] * f) >> 2;
  }
}

static inline int32_t radiusMid() { return RC8 + AMT[MIDR] * GROW; }
// how much wider than the middle the cone is at row r, 256ths of an LED, from Taper
static inline int32_t tapOf(int32_t r) { return ((r - MIDR) * k3V * 24) >> 12; }
// and at its wider end
static inline int32_t tapEnd() { return (MIDR * (k3V < 0 ? -k3V : k3V) * 24) >> 12; }

// lay the thread at u (65536ths of a cell) and row y (256ths) of the map
static void stamp(int32_t u, int32_t y, int32_t cb) {
  const int32_t ry = y >> 8;
  const int32_t cw = ((radiusMid() + tapOf(ry)) * 25736) >> 16;  // a cell's width, 4096ths of an LED
  const int32_t fy = y & 255;
  const int32_t ui = u >> 16;
  const int32_t fu = (u >> 8) & 255;
  for (int32_t dy = -1; dy <= 1; dy++) {
    const int32_t r = ry + dy;
    if (r < 0 || r >= NR) continue;
    const int32_t ddy = (dy << 8) + 128 - fy;
    const int32_t y2 = ddy * ddy;
    if (y2 >= TR2) continue;
    for (int32_t du = -6; du <= 6; du++) {
      const int32_t ddu = ((((du << 8) + 128 - fu) * cw) >> 12);
      const int32_t d2 = y2 + ddu * ddu;
      if (d2 >= TR2) continue;
      // how far from the thread's middle, in quarters of its half width squared
      const int32_t q = ((d2 * 4) / TR2) << 5;
      const int32_t i = r * NU + ((ui + du) & 255);
      const int32_t m = MP[i];
      if ((m & 63) != pass) {
        // laid on its own track, the same way, within the last four runs: the pile grows
        const int32_t c0 = MC[i];
        int32_t pl = m >> 6;
        if (c0 != 128 && ((pass - m) & 63) <= 4 && (c0 & 16) == (cb & 16)) {
          if (pl < 3) pl++;
        } else {
          pl = 0;
        }
        MP[i] = (uint8_t)(pass | (pl << 6));
        AMT[r]++;
        MC[i] = (uint8_t)(cb | q);
      } else if ((MC[i] & 96) > q || (MC[i] & 31) != cb) {
        MC[i] = (uint8_t)(cb | (q < (MC[i] & 96) ? q : MC[i] & 96));
      }
    }
  }
}

static int32_t strokeRows(int32_t rm) {
  const int32_t d = 8192 - k2V;
  const int32_t s8 = 28672 - ((((d * d) >> 12) * 82) >> 6);
  return s8 - (((s8 * 77) >> 8) * (rm - RC8)) / (RMAX8 - RC8);
}

static void wind() {
  const int32_t rm = radiusMid();
  phi = (phi + (((V8 * RADT) / rm * sp) >> 8)) & 0xffffff;
  int32_t dtp = 16777216 / tsteps();
  bph = (bph + BFR) & 65535;
  const int32_t amp = ((k4V + 4096) * 700) >> 13;
  dtp += (dtp * ((amp * sinA(bph)) >> 14)) >> 12;
  dtp = (dtp * sp) >> 8;
  tp = (tp + dtp) & 0xffffff;
  const int32_t p = tp >> 8;
  const int32_t h = p >> 15;
  if (h != half) {
    half = h;
    pass = (pass + 1) & 63;
    // every 16 runs, cells laid more than 40 runs ago are held at 40, so the count never wraps onto them
    if ((pass & 15) == 0) {
      const int32_t old = (pass - 40) & 63;
      for (int32_t i = 0; i < NR * NU; i++)
        if (((pass - MP[i]) & 63) > 40) MP[i] = (uint8_t)((MP[i] & 192) | old);
    }
  }
  const int32_t t16 = half ? (65536 - p) << 1 : p << 1;
  const int32_t s8 = strokeRows(rm);
  const int32_t y8 = (64 << 8) - (s8 >> 1) - (PY0 << 8) + ((s8 * t16) >> 16);
  yg = y8 + (PY0 << 8);
  if (sp <= 0) return;
  dye = (dye + ((DRATE * sp) >> 8)) & 0xfffff;
  stamp((phi + (64 << 16)) & 0xffffff, y8, (dye >> 16) | ((1 - half) << 4));
}

static void newPackage() {
  setLot((lot + 1 + rndInt(NLOT - 1)) % NLOT);
  dye = rndInt(16) << 16;
  dye0 = dye >> 16;
  resetMap();
}

static void doff() {
  const int32_t t = ++timer;
  if (t <= 45) sp = 256 - (t * 256) / 45;
  else if (t < 60) sp = 0;
  else if (t <= 150) yoff = (t - 60) * (t - 60) * 4;
  if (t == 150) {
    newPackage();
    yoff = -(130 << 8);
  }
  if (t > 150 && t <= 210) yoff = -(((210 - t) * (210 - t) * 2367) >> 8);
  if (t > 240 && t <= 285) sp = ((t - 240) * 256) / 45;
  if (t >= 285) {
    sp = 256;
    mode = 0;
    timer = 0;
  }
}

static void step() {
  if (mode == 0 && radiusMid() + tapEnd() >= RMAX8) {
    mode = 1;
    timer = 0;
  }
  if (mode == 1) doff();
  wind();
}

static void begin() {
  seed = rnd32() | 1u;
  setLot(rndInt(NLOT));
  phi = (int32_t)(nextR() & 0xffffff);
  tp = (int32_t)(nextR() & 0xffffff);
  half = tp >> 23;
  bph = rndInt(65536);
  dye = rndInt(16) << 16;
  dye0 = dye >> 16;
  resetMap();
  for (int32_t k = 0; k < PRE; k++) wind();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &turnsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &strokeK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &taperK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &breakerK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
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

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  const int32_t yo = yoff >> 8;
  // the rows' radii, smoothed over five rows
  for (int32_t r = 0; r < NR; r++) {
    const int32_t a = AMT[r < 2 ? 0 : r - 2] + 2 * AMT[r < 1 ? 0 : r - 1] + 2 * AMT[r] +
                      2 * AMT[r > NR - 2 ? NR - 1 : r + 1] + AMT[r > NR - 3 ? NR - 1 : r + 2];
    TP[r] = tapOf(r);
    RS[r] = RC8 + TP[r] + ((a * GROW) >> 3);
    INVR[r] = 67108864 / RS[r];
  }
  // the sheen's terms for this helix angle
  const int32_t rm = radiusMid();
  const int32_t gq = (strokeRows(rm) * 32) / tsteps();
  const int32_t len = isqrt(gq * gq + 3072 * 3072);
  const int32_t cps = (3072 * 16384) / len;
  const int32_t sps = (gq * 16384) / len;
  const int32_t SA = (cps * HX) >> 14;
  const int32_t SB = -((cps * HZ) >> 14);
  const int32_t SC = (sps * HY) >> 14;
  const int32_t ph = phi >> 8;
  const int32_t ygr = yg >> 8;
  for (int32_t y = 0; y < H; y++) {
    const int32_t r = y - yo - PY0;
    const bool inMap = r >= 0 && r < NR;
    const bool inTube = r >= -3 && r < NR + 3;
    const int32_t ir = inMap ? INVR[r] : 67108864 / (RC8 + tapOf(r < 0 ? 0 : NR - 1));
    const int32_t bgr = 5 + (y >> 5);
    const int32_t bgg = 4 + (y >> 6);
    const int32_t bgb = 9 - (y >> 5);
    for (int32_t x = 0; x < W; x++) {
      int32_t cr = bgr;
      int32_t cg = bgg;
      int32_t cb = bgb;
      const int32_t s = inTube ? (DX[x] * ir) >> 16 : 4096;
      if (s > -1024 && s < 1024) {
        const int32_t k = s + 1024;
        const int32_t nz = FNZ[k];
        const int32_t s14 = s << 4;
        const int32_t dif = FDIF[k];
        const int32_t lit = FLIT[k];
        int32_t c = 128;
        int32_t idx = 0;
        if (inMap) {
          const int32_t u = ((ph + FTH[k] + 65536) >> 8) & 255;
          idx = r * NU + u;
          c = MC[idx];
        }
        if (c == 128 && (!inMap || RS[r] - TP[r] < RC8 + 384)) {
          // the bare tube, grey plastic with a darker lip at each end
          const int32_t lip = r == -3 || r == NR + 2 ? 150 : 256;
          const int32_t sh = (lit * lip) >> 14;
          cr = (84 * sh) >> 8;
          cg = (88 * sh) >> 8;
          cb = (100 * sh) >> 8;
        } else if (c == 128) {
          // thread laid before any run this map remembers: deep and dark, in the colour the lot began with
          const int32_t d = dye0;
          const int32_t sh = (lit * AGE[47]) >> 14;
          cr = (PAL[d * 3] * sh) >> 8;
          cg = (PAL[d * 3 + 1] * sh) >> 8;
          cb = (PAL[d * 3 + 2] * sh) >> 8;
        } else {
          const int32_t d = c & 15;
          const int32_t up = (c >> 4) & 1;
          const int32_t mp = MP[idx];
          int32_t a = (pass - mp) & 63;
          if (a > 47) a = 47;
          const int32_t pl = mp >> 6;
          const int32_t ro = r * NU;
          const int32_t u = idx - ro;
          int32_t al = (pass - MP[ro + ((u + 255) & 255)]) & 63;
          int32_t ar = (pass - MP[ro + ((u + 1) & 255)]) & 63;
          int32_t au = r > 0 ? (pass - MP[idx - NU]) & 63 : a;
          int32_t ad = r < NR - 1 ? (pass - MP[idx + NU]) & 63 : a;
          if (al > 12) al = 12;
          if (ar > 12) ar = 12;
          if (au > 12) au = 12;
          if (ad > 12) ad = 12;
          const int32_t sl = (al - ar + au - ad) * 9;
          // a pile of thread on its own track stands up into the light
          int32_t f = ((AGE[a] * PROF[(c >> 5) & 3]) >> 8) + sl + ((pl * AGE[a] * 12) >> 6);
          if (f < 40) f = 40;
          const int32_t sh = (lit * f) >> 14;
          const int32_t pr = PAL[d * 3];
          const int32_t pg = PAL[d * 3 + 1];
          const int32_t pb = PAL[d * 3 + 2];
          cr = (pr * sh) >> 8;
          cg = (pg * sh) >> 8;
          cb = (pb * sh) >> 8;
          int32_t td = ((SA * nz + SB * s14) >> 14) + (up ? SC : -SC);
          if (td < 0) td = -td;
          td >>= 6;
          if (td > 256) td = 256;
          const int32_t spc = (((((SPEC[td] * dif) >> 14) * AGE[a]) >> 8) * (4 + 2 * pl)) >> 2;
          cr += (spc * (pr + 120)) >> 10;
          cg += (spc * (pg + 120)) >> 10;
          cb += (spc * (pb + 120)) >> 10;
        }
      } else if (x == 31 || x == 32) {
        // the spindle
        cr = x == 31 ? 92 : 46;
        cg = x == 31 ? 94 : 48;
        cb = x == 31 ? 104 : 56;
      }
      if (x == 62) {
        cr = 34;
        cg = 34;
        cb = 40;
      }
      if (cr > 255) cr = 255;
      if (cg > 255) cg = 255;
      if (cb > 255) cb = 255;
      PFCanvas::setPixel(x, y, (uint8_t)cr, (uint8_t)cg, (uint8_t)cb);
    }
  }
  // the guide and the thread it feeds
  if (mode == 0 || timer < 45) {
    const int32_t r = ygr - PY0;
    const int32_t re = r >= 0 && r < NR ? RS[r] : RC8 + tapOf(r < 0 ? 0 : NR - 1);
    const int32_t x0 = 32 + ((re + 255) >> 8);
    const int32_t d = dye >> 16;
    for (int32_t x = x0; x < 61; x++) PFCanvas::setPixel(x, ygr, (uint8_t)PAL[d * 3], (uint8_t)PAL[d * 3 + 1], (uint8_t)PAL[d * 3 + 2]);
  }
  for (int32_t dy = 0; dy < 2; dy++) {
    const int32_t yy = ygr + dy;
    if (yy >= 0 && yy < H) {
      PFCanvas::setPixel(61, yy, 220, 222, 214);
      PFCanvas::setPixel(62, yy, 150, 152, 150);
    }
  }
  PFCanvas::present();
}
}  // namespace CrossWound
