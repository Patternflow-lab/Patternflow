// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Starquake
// Author:  patternflow-lab
// Lineage: original, pattern round 451; a dipole field line is r = L sin^2(theta), and only the twisted lines carry the current that lights a magnetar's magnetosphere, after the twisted magnetospheres of Christopher Thompson, Maxim Lyutikov and Shrinivas Kulkarni (2002) and the untwisting current bundles of Andrei Beloborodov (2009); the loops swelling past breaking, the expanding shell and the fireball pulsing with the spin follow the giant flare of SGR 1806-20 on 27 December 2004
// Twin:    incoming/pattern-study/patterns/starquake.js (the JavaScript is the source of truth)
//
// The device's copy of Starquake, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step drains or winds each bundle's twist, pours beads out of the
// feet of the bundles that want more, moves every bead one table read along
// its field line, and on a line past the light cylinder places the beads on
// their way out to see whether they have crossed it. A frame builds one 3x3
// rotation from the spin, and places each bead: the angle along its line, a
// sine and a cosine of it, the radius as L sin^2, the azimuth leaned by the
// twist, a sine and a cosine of that, and nine multiplies into the sky; then
// it adds the bead into three 16-bit light buffers shared by the four LEDs
// round it, coloured by a table read on its distance from the star. The
// star, quake flashes, the giant flare and the fireball are round glows read
// from tables over their own boxes. Each lit LED then goes through one
// 4096-step tone table. The beads (34 KB) and the light (48 KB) are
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

namespace Starquake {
const char* NAME = "Starquake";
const char* const KNOB_LABELS[4] = {"Twist", "Lean", "Reach", "Spin"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int N = 1800;  // beads of light
constexpr int NB = 6;    // current bundles
constexpr int NS = 5;    // strands a bundle, at most
constexpr int NST = NB * NS;
constexpr int NQ = 4;            // quake flashes
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 1350;       // steps run before the first frame: 45 s
constexpr int32_t PH = 1048576;  // a phase turn
constexpr int32_t HALF = PH >> 1;
constexpr int32_t RAD = 166886;  // a radian in phase
constexpr int32_t TWC = 2 * RAD; // the twist past which a bundle swells and breaks
constexpr int32_t CX = 32 << 8;  // the star, in 256ths of an LED
constexpr int32_t CY = 64 << 8;
constexpr int32_t RS = 512;  // its radius, 2 LEDs
constexpr int32_t RS2 = RS * RS;
constexpr uint8_t FREE = 255;
constexpr uint8_t FLY = 254;

static int16_t SIN[4096];
static int32_t TH0[128];
static int16_t DUT[128];
static int16_t COLR[64], COLG[64], COLB[64], RADW[64];
static int16_t GLO[1600];
static int16_t CORE[1600];
static uint8_t TONE[4096];

static uint8_t* es = nullptr;   // strand, FREE or FLY
static int32_t* eu = nullptr;   // along the line in 65536ths, or x when flying
static int32_t* ey = nullptr;   // y when flying
static int16_t* ew = nullptr;   // brightness
static int32_t* ej = nullptr;   // azimuth jitter, or vx when flying
static int32_t* ek = nullptr;   // radius jitter, or vy when flying
static uint16_t* LR = nullptr;  // one frame's light
static uint16_t* LG = nullptr;
static uint16_t* LB = nullptr;

static uint32_t seed = 1;
static int32_t bon[NB], btw[NB], bsg[NB], bdir[NB], binf[NB], bwant[NB], bhave[NB], bphi[NB], bns[NB], bgrow[NB], bcap[NB], bage[NB];
static int32_t sL[NST], sp[NST];
static uint8_t OPEN[NST];
static int32_t qL[NQ], qp[NQ], qb[NQ];
static int32_t flashV = 0, fbV = 0, fphi = 0, beta = 0, pa = 0, pb = 0, qwait = 0, cursor = 0;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;
static int32_t M[9];
static int32_t Px = 0, Py = 0, Pz = 0, Pr = 0;

float twistK = 0.0f, leanK = 2.0f, reachK = 0.0f, spinK = 0.06f;  // where the Lab opens them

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
static int32_t clampI(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline int32_t sinP(int32_t p) { return SIN[(p >> 8) & 4095]; }
static inline int32_t cosP(int32_t p) { return SIN[((p >> 8) + 1024) & 4095]; }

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
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      SIN[i] = (int16_t)((((x * t) / ONE) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  // where a field line of equatorial radius L LEDs leaves the star: sin^2 of it is RS / L
  for (int32_t q = 0; q < 128; q++) {
    if (q < 3) {
      TH0[q] = PH >> 3;
      continue;
    }
    const int32_t target = 536870912 / q;
    int32_t i = 0;
    while (i < 1024 && (int32_t)SIN[i] * SIN[i] < target) i++;
    TH0[q] = i << 8;
  }
  // a bead's step along a line of radius L LEDs, in 65536ths of the line
  for (int32_t q = 0; q < 128; q++) DUT[q] = (int16_t)(17644 / imax(6, q));
  {
    // the light's colour and brightness by distance from the star in LEDs
    static const int16_t stops[7][4] = {
        {0, 250, 248, 255}, {5, 220, 236, 255}, {12, 150, 200, 255}, {22, 95, 150, 255}, {34, 80, 100, 255}, {48, 110, 80, 250}, {63, 120, 70, 240},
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
      RADW[k] = (int16_t)imax(90, 256 - (k * 166) / 60);
    }
  }
  for (int32_t d = 0; d < 1600; d++) {
    const int32_t q = 1600 - d;
    GLO[d] = (int16_t)((((q * q) >> 10) * q) >> 12);
    CORE[d] = (int16_t)(d < 100 ? 1024 : d < 220 ? 1024 - ((d - 100) * 1024) / 120 : 0);
  }
  for (int64_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)((i * 255 * 4496) / (4096 * (i + 400)));
  if (!es) {
    es = (uint8_t*)PFMem::alloc(N);
    eu = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    ey = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    ew = (int16_t*)PFMem::alloc(N * sizeof(int16_t));
    ej = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    ek = (int32_t*)PFMem::alloc(N * sizeof(int32_t));
    LR = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    LG = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
    LB = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
  }
}

static void initWorld() {
  seed = rnd32() | 1u;
  for (int i = 0; i < N; i++) es[i] = FREE;
  beta = rndInt(1024) << 10;
  pa = rndInt(1024) << 10;
  pb = rndInt(1024) << 10;
  qwait = 20;
}

static void readKnobs() {
  k1V = clampI(PFMath::ifloor(twistK * 4096.0f), -4096, 4096);
  k2V = clampI(PFMath::ifloor(leanK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(reachK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(spinK * 4096.0f), 0, 4096);
}

// the smallest distance between two azimuths, 0..HALF
static int32_t adist(int32_t a, int32_t b) {
  const int32_t d = (a - b) & (PH - 1);
  return d > HALF ? PH - d : d;
}

// a quake twists the field lines rooted in one patch of crust into a new bundle
static void quake() {
  int b = -1;
  for (int j = 0; j < NB; j++)
    if (!bon[j]) {
      b = j;
      break;
    }
  if (b < 0) return;
  int32_t best = 0;
  int32_t bestD = -1;
  for (int c = 0; c < 3; c++) {
    const int32_t p = rndInt(1024) << 10;
    int32_t d = HALF;
    for (int j = 0; j < NB; j++)
      if (bon[j]) d = imin(d, adist(p, bphi[j]));
    if (d > bestD) {
      bestD = d;
      best = p;
    }
  }
  const int32_t k1 = k1V + 4096;
  const int32_t k3 = k3V + 4096;
  const int32_t base = 33000 + (k1 * 200000) / 8192;
  int32_t tw = base + ((base * (rndInt(256) - 102)) >> 8);
  const int32_t pOver = ((k1 * k1) >> 19) + (k1 > 2048 ? 10 : 0);
  const int32_t grow = rndInt(256) < pOver ? 1 : 0;
  if (grow) tw = imax(tw, (TWC * 3) >> 2);
  bon[b] = 1;
  btw[b] = tw;
  bsg[b] = rndInt(2) ? 1 : -1;
  bdir[b] = rndInt(2) ? 1 : -1;
  binf[b] = 256;
  bhave[b] = 0;
  bwant[b] = 0;
  bphi[b] = best;
  bgrow[b] = grow;
  bage[b] = 0;
  const int32_t ns = 3 + rndInt(3);
  bns[b] = ns;
  // the loops' sizes by where the quake struck: the smallest 8 LEDs at -1, 19 at 0 and 30 at 1, the rest 3.5 to 6.5 LEDs apart
  // most quakes are small and a few are large, as the crust's are: the loops grow 0.9 to 2.7 times, past 1.5 one quake in seven
  const int32_t mag = 176 + 12288 / (24 + rndInt(232));
  const int32_t L1 = (((8 << 8) + (k3 * 11) / 16 + rndInt(6 << 8)) * mag) >> 8;
  const int32_t gap = ((896 + (k3 * 3) / 32) * mag) >> 8;
  int32_t cap = 0;
  for (int k = 0; k < NS; k++) {
    const int s = b * NS + k;
    sL[s] = imin(120 << 8, L1 + k * gap + rndInt(2 << 8));
    sp[s] = (best + (rndInt(512) << 8) - (256 << 8)) & (PH - 1);
    if (k < ns) cap += (sL[s] * 5) >> 9;
  }
  bcap[b] = cap;
  int q = 0;
  for (int k = 1; k < NQ; k++)
    if (qb[k] < qb[q]) q = k;
  qL[q] = sL[b * NS];
  qp[q] = sp[b * NS];
  qb[q] = 900;
}

// the rotation from the magnetic frame to the sky, Q14, with the slow precession of the spin axis
static void frame() {
  const int32_t al = k2V << 4;
  const int32_t ca = cosP(al);
  const int32_t sa = sinP(al);
  const int32_t cb = cosP(beta);
  const int32_t sb = sinP(beta);
  const int32_t io = 75734 + ((sinP(pb) * 46603) >> 14);
  const int32_t ci = cosP(io);
  const int32_t si = sinP(io);
  const int32_t ps = (sinP(pa) * 100132) >> 14;
  const int32_t cp = cosP(ps);
  const int32_t sw = sinP(ps);
  const int32_t cbca = (cb * ca) >> 14;
  const int32_t cbsa = (cb * sa) >> 14;
  const int32_t a0 = -((si * sb) >> 14);
  const int32_t a1 = -((si * cbca) >> 14) + ((ci * sa) >> 14);
  const int32_t a2 = ((si * cbsa) >> 14) + ((ci * ca) >> 14);
  const int32_t b0 = cb;
  const int32_t b1 = -((sb * ca) >> 14);
  const int32_t b2 = (sb * sa) >> 14;
  M[0] = (cp * a0 - sw * b0) >> 14;
  M[1] = (cp * a1 - sw * b1) >> 14;
  M[2] = (cp * a2 - sw * b2) >> 14;
  M[3] = (sw * a0 + cp * b0) >> 14;
  M[4] = (sw * a1 + cp * b1) >> 14;
  M[5] = (sw * a2 + cp * b2) >> 14;
  M[6] = (ci * sb) >> 14;
  M[7] = ((ci * cbca) >> 14) + ((si * sa) >> 14);
  M[8] = -((ci * cbsa) >> 14) + ((si * ca) >> 14);
}

// where a bead is: on strand s of bundle b, u along it
static void place(int b, int s, int32_t u, int32_t jp, int32_t jl) {
  const int32_t leff = ((sL[s] * binf[b]) >> 8) + jl;
  const int32_t th0 = TH0[imin(127, imax(0, leff >> 8))];
  const int32_t span = HALF - 2 * th0;
  const int32_t uu = bdir[b] > 0 ? u : 65535 - u;
  const int32_t th = th0 + (((uu >> 4) * (span >> 7)) >> 5);
  const int32_t s1 = sinP(th);
  const int32_t c1 = cosP(th);
  const int32_t r = (((leff * s1) >> 14) * s1) >> 14;
  const int32_t tw = btw[b] >> 2;
  const int32_t phi = sp[s] + jp + bsg[b] * ((tw * ((uu >> 8) - 128)) >> 6);
  const int32_t rho = (r * s1) >> 14;
  const int32_t mx = (rho * cosP(phi)) >> 14;
  const int32_t my = (rho * sinP(phi)) >> 14;
  const int32_t mz = (r * c1) >> 14;
  Px = CX + ((M[0] * mx + M[1] * my + M[2] * mz) >> 14);
  Py = CY - ((M[3] * mx + M[4] * my + M[5] * mz) >> 14);
  Pz = (M[6] * mx + M[7] * my + M[8] * mz) >> 14;
  Pr = r;
}

// a bead leaves its line and flies straight out from the star across the panel
static void launch(int i, int32_t x, int32_t y, int32_t spd) {
  const int32_t dx = x - CX;
  const int32_t dy = y - CY;
  const int32_t n = imax(64, isqrt(dx * dx + dy * dy));
  es[i] = FLY;
  eu[i] = x;
  ey[i] = y;
  ej[i] = (dx * spd) / n;
  ek[i] = (dy * spd) / n;
}

// the bundle swelled past breaking: its beads blow off as a shell, a flare at the star, and a fireball stays
static void snap(int b) {
  frame();
  for (int i = 0; i < N; i++) {
    const int s = es[i];
    if (s >= FLY || s / NS != b) continue;
    place(b, s, eu[i], ej[i], ek[i]);
    launch(i, Px, Py, 200 + rndInt(200));
    ew[i] = (int16_t)imin(255, ew[i] + 80);
  }
  bon[b] = 0;
  bhave[b] = 0;
  flashV = 1000;
  fbV = 1000;
  fphi = bphi[b];
}

static void step() {
  // the star turns: 16 s a turn at 0, 2 s at 1
  const int32_t per = 480 - ((k4V * 420) >> 12);
  beta = (beta + PH / per) & (PH - 1);
  pa = (pa + 360) & (PH - 1);
  pb = (pb + 231) & (PH - 1);
  int lit = 0;
  for (int b = 0; b < NB; b++)
    if (bon[b] && btw[b] >= (RAD >> 3)) lit++;
  // quakes: one every few seconds, sooner when fewer than three bundles are lit
  if (lit < 3 && qwait > 30 + lit * 30) qwait = 30 + lit * 30;
  if (--qwait <= 0) {
    quake();
    qwait = 120 + rndInt(240);
  }
  for (int b = 0; b < NB; b++) {
    if (!bon[b]) continue;
    bage[b]++;
    int32_t tw = btw[b];
    tw -= (tw >> 9) + 16;
    if (bgrow[b]) tw += TWC / 300;
    if (tw < 0) tw = 0;
    btw[b] = tw;
    if (bon[b] == 1 && tw > TWC) bon[b] = 2;
    if (bon[b] == 2) {
      binf[b] += 6;
      if (binf[b] >= 512) {
        snap(b);
        continue;
      }
    } else {
      const int32_t q = imin(256, (tw * 256) / TWC);
      binf[b] = 256 + ((q * q) >> 10);
    }
    bwant[b] = tw < (RAD >> 3) ? 0 : bcap[b];
    if (bwant[b] == 0 && bhave[b] == 0) {
      bon[b] = 0;
      continue;
    }
    // beads pour out of the first foot
    int emit = 10;
    int scan = 0;
    while (bhave[b] < bwant[b] && emit > 0 && scan < N) {
      const int i = cursor;
      cursor = cursor + 1 >= N ? 0 : cursor + 1;
      scan++;
      if (es[i] != FREE) continue;
      es[i] = (uint8_t)(b * NS + rndInt(bns[b]));
      eu[i] = rndInt(2048);
      ew[i] = (int16_t)(120 + rndInt(136));
      ej[i] = (rndInt(256) - 128) << 6;
      ek[i] = rndInt(160) - 80;
      bhave[b]++;
      emit--;
    }
  }
  // the light cylinder: a loop reaching past it is torn open
  const int32_t rlc = per * 68;
  int open = 0;
  for (int s = 0; s < NST; s++) {
    const int b = s / NS;
    OPEN[s] = (bon[b] && ((sL[s] * binf[b]) >> 8) > rlc) ? 1 : 0;
    open |= OPEN[s];
  }
  if (open) frame();
  // beads run along their lines and fly when loose
  for (int i = 0; i < N; i++) {
    const int s = es[i];
    if (s == FREE) continue;
    if (s == FLY) {
      const int32_t x = (eu[i] += ej[i]);
      const int32_t y = (ey[i] += ek[i]);
      ew[i] = (int16_t)(ew[i] - ((ew[i] >> 5) + 2));
      if (ew[i] <= 0 || x < -1024 || x > ((W + 4) << 8) || y < -1024 || y > ((H + 4) << 8)) es[i] = FREE;
      continue;
    }
    const int b = s / NS;
    int32_t u = eu[i] + DUT[imin(127, sL[s] >> 8)];
    if (u >= 65536) {
      if (bhave[b] > bwant[b]) {
        es[i] = FREE;
        bhave[b]--;
        continue;
      }
      u -= 65536;
      es[i] = (uint8_t)(b * NS + rndInt(bns[b]));
      ej[i] = (rndInt(256) - 128) << 6;
      ek[i] = rndInt(160) - 80;
    }
    eu[i] = u;
    // on an open line a bead on its way out leaves at the light cylinder as wind
    const int s2 = es[i];
    if (OPEN[s2] && u < 32768) {
      place(b, s2, u, ej[i], ek[i]);
      if (Pr > rlc) {
        launch(i, Px, Py, 260);
        bhave[b]--;
      }
    }
  }
  for (int q = 0; q < NQ; q++)
    if (qb[q] > 0) qb[q] -= (qb[q] >> 3) + 4;
  if (flashV > 0) flashV -= (flashV >> 4) + 4;
  if (fbV > 0) fbV -= (fbV >> 8) + 1;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &twistK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &leanK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &reachK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &spinK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!es || !eu || !ey || !ew || !ej || !ek || !LR || !LG || !LB) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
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

// a round glow from a profile table by squared distance in 64ths of an LED squared, times sz/256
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
  if (!es || !LR || !inited) {
    PFCanvas::present();
    return;
  }
  memset(LR, 0, NPIX * sizeof(uint16_t));
  memset(LG, 0, NPIX * sizeof(uint16_t));
  memset(LB, 0, NPIX * sizeof(uint16_t));
  frame();
  int32_t bb[NB];
  int32_t cur = 0;
  for (int b = 0; b < NB; b++) {
    bb[b] = 0;
    if (!bon[b]) continue;
    const int32_t q = imin(320, (btw[b] * 256) / TWC);
    bb[b] = 150 + q + (q >> 1) + (bon[b] == 2 ? (binf[b] - 256) * 3 : 0);
    cur += q;
  }
  for (int i = 0; i < N; i++) {
    const int s = es[i];
    if (s == FREE) continue;
    if (s == FLY) {
      const int32_t w = ew[i] * 3;
      splat(eu[i], ey[i], (200 * w) >> 8, (225 * w) >> 8, (255 * w) >> 8);
      continue;
    }
    const int b = s / NS;
    place(b, s, eu[i], ej[i], ek[i]);
    if (Pz < 0) {
      const int32_t dx = Px - CX;
      const int32_t dy = Py - CY;
      if (dx * dx + dy * dy < RS2) continue;
    }
    const int32_t rk = imin(63, Pr >> 8);
    // where every bundle's feet cross in front of the star, each bead gives less
    const int32_t ddx = (Px - CX) >> 4;
    const int32_t ddy = (Py - CY) >> 4;
    const int32_t d2 = ddx * ddx + ddy * ddy;
    const int32_t gm = d2 >= 12544 ? 256 : 40 + (d2 * 216) / 12544;
    const int32_t w = (((((ew[i] * RADW[rk]) >> 8) * bb[b]) >> 6) * gm) >> 8;
    splat(Px, Py, (COLR[rk] * w) >> 8, (COLG[rk] * w) >> 8, (COLB[rk] * w) >> 8);
  }
  // the star: a white core in a pale halo that brightens with the current
  sprite(GLO, CX, CY, 1280, 300 + (cur >> 1), 170, 205, 255, 256);
  sprite(CORE, CX, CY, 512, 1000, 255, 255, 255, 256);
  // quake flashes at the feet of new bundles
  for (int q = 0; q < NQ; q++) {
    if (qb[q] <= 0) continue;
    const int32_t L = qL[q];
    const int32_t th0 = TH0[imin(127, L >> 8)];
    const int32_t s1 = sinP(th0 + 4096);
    const int32_t r = (((L * s1) >> 14) * s1) >> 14;
    const int32_t rho = (r * s1) >> 14;
    const int32_t mx = (rho * cosP(qp[q])) >> 14;
    const int32_t my = (rho * sinP(qp[q])) >> 14;
    const int32_t mz = (r * cosP(th0 + 4096)) >> 14;
    const int32_t x = CX + ((M[0] * mx + M[1] * my + M[2] * mz) >> 14);
    const int32_t y = CY - ((M[3] * mx + M[4] * my + M[5] * mz) >> 14);
    sprite(GLO, x, y, 1280, qb[q], 255, 250, 240, 384);
  }
  // the giant flare and the fireball it leaves, brighter on the side toward you
  if (flashV > 0) sprite(GLO, CX, CY, 2560, flashV, 230, 240, 255, 64);
  if (fbV > 0) {
    const int32_t r = 5 << 8;
    const int32_t mx = (r * cosP(fphi)) >> 14;
    const int32_t my = (r * sinP(fphi)) >> 14;
    const int32_t x = CX + ((M[0] * mx + M[1] * my) >> 14);
    const int32_t y = CY - ((M[3] * mx + M[4] * my) >> 14);
    const int32_t z = (M[6] * mx + M[7] * my) >> 14;
    const int32_t vis = imax(40, imin(256, 148 + (z >> 3)));
    sprite(GLO, x, y, 1600, (fbV * vis) >> 8, 255, 236, 220, 180);
  }
  // most of the panel is black sky, so only lit LEDs are written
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
}  // namespace Starquake
